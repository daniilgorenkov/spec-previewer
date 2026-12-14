const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const {constants} = require('node:fs');
const {resolveWorkspacePath} = require('./workspace-files.cjs');

const exec = promisify(execFile);
const specPath = 'specs/<capability>/spec.md';

function artifactPath(change,artifact,capability,outputPath) {
  if (typeof change!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(change) || change==='archive') return;
  const relative = 'openspec/changes/'+change+'/';
  if (['proposal','design','tasks'].includes(artifact) && outputPath===artifact+'.md') {
    return relative+outputPath;
  }
  if (artifact==='specs' && outputPath==='specs/**/*.md' &&
      typeof capability==='string' && /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(capability) &&
      capability.length<=160) {
    return relative+specPath.replace('<capability>',capability);
  }
}

function markdownDraft(text) {
  const match = /^(\x60{3,}|~{3,})(?:markdown|md)[ \t]*\r?\n([\s\S]*?)\r?\n\1[ \t]*$/i.exec(text.trim());
  return (match ? match[2] : text).trimEnd()+'\n';
}

function createArtifactCommitter(root,runGit=async args=>(await exec('git',args,{
  cwd:root,timeout:30000,maxBuffer:1024*1024,env:{...process.env,GIT_TERMINAL_PROMPT:'0'},
})).stdout) {
  let retry;
  return async function commit(relative,text,skipSigning=false) {
    const top = (await runGit(['rev-parse','--show-toplevel'])).trim();
    if (path.relative(root,top)!=='') throw new Error('Open the Git repository root before committing an artifact.');
    const parts = relative.split('/');
    const changeDir = parts.slice(0,3).join('/');
    await resolveWorkspacePath(root,changeDir,'directory');
    const gitPath = ':(literal)'+relative;
    const contents = markdownDraft(text);
    const location = path.join(root,relative);
    const before = await runGit(['status','--porcelain','--untracked-files=all','--',gitPath]);
    const retrying = retry?.path===relative && retry.contents===contents &&
      await resolveWorkspacePath(root,relative) &&
      await fs.readFile(location,'utf8')===contents &&
      await runGit(['show',':'+relative]).catch(()=>null)===contents;
    if (before && !retrying) throw new Error('The target artifact has local edits. Commit or move them before applying this draft.');
    for (let index=3;index<parts.length-1;index++) {
      const dir = parts.slice(0,index+1).join('/');
      try { await fs.mkdir(path.join(root,dir)); }
      catch (error) { if (error.code!=='EEXIST') throw error; }
      await resolveWorkspacePath(root,dir,'directory');
    }
    if (!retrying) {
      const tracked = !!(await runGit(['ls-files','--',gitPath])).trim();
      if (tracked) await resolveWorkspacePath(root,relative);
      const flags = constants.O_NOFOLLOW | constants.O_WRONLY |
        (tracked ? 0 : constants.O_CREAT | constants.O_EXCL);
      const handle = await fs.open(location,flags);
      try {
        await handle.writeFile(contents,'utf8');
        if (tracked) await handle.truncate(Buffer.byteLength(contents));
      } finally { await handle.close(); }
    }
    try {
      await runGit(['add','--force','--',gitPath]);
      await runGit(['commit','--only',...(skipSigning?['--no-gpg-sign']:[]),'-m','Update OpenSpec artifact for '+parts[2],'--',gitPath]);
    } catch (error) {
      retry = {path:relative,contents};
      const detail = error.stderr?.trim().slice(0,1000);
      throw new Error('Draft saved to '+relative+', but Git could not commit it.'+(detail?' '+detail:' '+error.message));
    }
    retry = undefined;
    return {path:relative,commit:(await runGit(['rev-parse','--short','HEAD'])).trim()};
  };
}

module.exports = {artifactPath,createArtifactCommitter};
