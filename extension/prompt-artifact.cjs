const fs = require('node:fs/promises');
const path = require('node:path');
const {constants} = require('node:fs');
const {readWorkspaceFile,resolveWorkspacePath} = require('./workspace-files.cjs');

const changeId = /^(?!archive$)[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const capabilityPath = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
const artifactName = /^(?:proposal\.md|design\.md|tasks\.md|architecture\.md|specs(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)+\/spec\.md)$/;

function changeDirectory(change) {
  if (typeof change!=='string' || !changeId.test(change)) throw new Error('Invalid OpenSpec change ID.');
  return 'openspec/changes/'+change;
}

function artifactPath(change,artifact,capability,outputPath) {
  if (typeof change!=='string' || !changeId.test(change)) return;
  const relative = changeDirectory(change)+'/';
  if (['proposal','design','tasks'].includes(artifact) && outputPath===artifact+'.md') {
    return relative+outputPath;
  }
  if (artifact==='specs' && outputPath==='specs/**/*.md' &&
      typeof capability==='string' && capabilityPath.test(capability) && capability.length<=160) {
    return relative+'specs/'+capability+'/spec.md';
  }
}

function markdownDraft(text) {
  const match = /^(\x60{3,}|~{3,})(?:markdown|md)[ \t]*\r?\n([\s\S]*?)\r?\n\1[ \t]*$/i.exec(text.trim());
  return (match ? match[2] : text).trimEnd()+'\n';
}

function createArtifactStore(root) {
  function checkPath(change,relative) {
    const prefix = changeDirectory(change)+'/';
    if (typeof relative!=='string' || !relative.startsWith(prefix) || !artifactName.test(relative.slice(prefix.length))) {
      throw new Error('Expected an OpenSpec artifact inside the selected change.');
    }
  }

  return {
    async save(change,draft) {
      const {path:relative,text} = draft;
      checkPath(change,relative);
      const parts = relative.split('/');
      await resolveWorkspacePath(root,changeDirectory(change),'directory');
      for (let index=3;index<parts.length-1;index++) {
        const dir = parts.slice(0,index+1).join('/');
        try { await fs.mkdir(path.join(root,dir)); }
        catch (error) { if (error.code!=='EEXIST') throw error; }
        await resolveWorkspacePath(root,dir,'directory');
      }
      const location = path.join(root,relative);
      const flags = constants.O_NOFOLLOW | constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL;
      let handle;
      try { handle = await fs.open(location,flags); }
      catch (error) {
        if (error.code==='EEXIST') throw new Error('A file already exists at '+relative+'. Refresh Files to review it.');
        throw error;
      }
      try { await handle.writeFile(text,'utf8'); }
      catch (error) {
        const written = await handle.stat();
        const current = await fs.lstat(location).catch(()=>null);
        if (current?.ino===written.ino && current.dev===written.dev) await fs.unlink(location);
        throw error;
      } finally { await handle.close(); }
      return draft;
    },

    async open(change,relative) {
      checkPath(change,relative);
      return readWorkspaceFile(root,relative);
    },

    async list(change) {
      const base = changeDirectory(change);
      await resolveWorkspacePath(root,base,'directory');
      const files = [];
      const budget = {count:0,bytes:0};
      async function load(relative) {
        try {
          const {text} = await readWorkspaceFile(root,relative,budget);
          files.push({path:relative,text});
        } catch (error) { if (error.code!=='ENOENT') throw error; }
      }
      async function walkSpecs(relative) {
        let directory;
        try { directory = await resolveWorkspacePath(root,relative,'directory'); }
        catch (error) { if (error.code==='ENOENT') return; throw error; }
        const entries = await fs.readdir(directory,{withFileTypes:true});
        for (const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))) {
          const child = relative+'/'+entry.name;
          if (entry.isDirectory()) await walkSpecs(child);
          else if (artifactName.test(child.slice(base.length+1))) await load(child);
        }
      }
      await load(base+'/proposal.md');
      await walkSpecs(base+'/specs');
      for (const artifact of ['design','tasks','architecture']) await load(base+'/'+artifact+'.md');
      return files;
    },
  };
}

module.exports = {artifactPath,changeDirectory,createArtifactStore,markdownDraft};
