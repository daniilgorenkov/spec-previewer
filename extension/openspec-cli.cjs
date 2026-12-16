const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {access,lstat,stat,mkdtemp,mkdir,realpath,rm,writeFile} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {constants} = require('node:fs');
const path = require('node:path');
const {resolveWorkspacePath,relativePath,readWorkspaceFile} = require('./workspace-files.cjs');

const exec = promisify(execFile);
const token = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const reserved = new Set(['apply','archive']);
const creating = new Set();

async function findOnPath(relative, mode) {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute)) {
    const file = path.join(dir,relative);
    try {
      await access(file,mode);
      if ((await stat(file)).isFile()) return file;
    } catch (error) {
      if (!['ENOENT','EACCES','EPERM','ENOTDIR'].includes(error.code)) throw error;
    }
  }
}

async function runOpenSpec(root,args,configuredPath = '') {
  const windows = process.platform === 'win32';
  let command;
  let childPath = process.env.PATH ?? '';
  if (configuredPath) {
    if (typeof configuredPath !== 'string' || !path.isAbsolute(configuredPath) ||
        (windows && path.extname(configuredPath).toLowerCase() !== '.exe')) {
      throw new Error('Set specPreviewer.openSpecPath to an absolute executable path'+(windows?' ending in .exe.':'.'));
    }
    try {
      await access(configuredPath,constants.X_OK);
      if (!(await stat(configuredPath)).isFile()) throw new Error('Expected a file.');
    } catch {
      throw new Error('OpenSpec executable is unavailable at the path in specPreviewer.openSpecPath.');
    }
    command = configuredPath;
    // Keep an NVM-managed executable and its neighboring Node runtime together.
    childPath = [path.dirname(command),childPath].filter(Boolean).join(path.delimiter);
  } else {
    command = await findOnPath(windows ? 'openspec.exe' : 'openspec',constants.X_OK);
  }
  if (!command && windows) {
    // npm's .cmd shim requires a shell. Invoke the installed JS entry point with Node instead.
    const script = await findOnPath('node_modules/@fission-ai/openspec/bin/openspec.js',constants.R_OK);
    if (script) {
      command = await findOnPath('node.exe',constants.X_OK);
      args = [script,...args];
    }
  }
  if (!command) throw new Error('OpenSpec CLI was not found on the editor’s PATH. Set Spec Previewer: Open Spec Path to the absolute path of your OpenSpec executable.');
  try {
    const {stdout} = await exec(command,args,{
      cwd:root, windowsHide:true, timeout:15000, maxBuffer:2*1024*1024,
      env:{...process.env,PATH:childPath,OPENSPEC_TELEMETRY:'0',DO_NOT_TRACK:'1'},
    });
    return stdout;
  } catch (error) {
    let detail = error.stderr?.trim().slice(0,2000);
    if (!detail && error.stdout) {
      try {
        const diagnostic = JSON.parse(error.stdout).status?.find(item=>typeof item?.message==='string');
        detail = diagnostic?.message.slice(0,2000);
      } catch {}
    }
    if (error.code === 'ENOENT') throw new Error('OpenSpec CLI could not start. Check the installation and the editor’s PATH.');
    if (detail && /unknown (?:command|option)|invalid option/i.test(detail)) {
      throw new Error('This OpenSpec CLI does not support the required JSON commands. Update OpenSpec. '+detail);
    }
    if (error.killed) throw new Error('OpenSpec CLI timed out.');
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw new Error('OpenSpec CLI output exceeded the size limit.');
    throw new Error('OpenSpec CLI '+args.find(arg=>['list','status','instructions','new','archive'].includes(arg))+' failed.'+(detail?' '+detail:''));
  }
}

function createOpenSpecAdapter(root, run = args=>runOpenSpec(root,args)) {
  async function json(args) {
    const stdout = await run(args);
    let response;
    try { response = JSON.parse(stdout); }
    catch { throw new Error('OpenSpec '+args[0]+' returned invalid JSON. Verify that your CLI supports --json.'); }
    if (!object(response)) throw new Error('OpenSpec '+args[0]+' returned an unsupported response.');
    const reportedRoots = [response.root?.path,response.planningHome?.root].filter(value=>value!==undefined);
    if (reportedRoots.some(value=>typeof value!=='string' || !path.isAbsolute(value) || path.relative(root,value)!=='')) {
      throw new Error('OpenSpec resolved a project outside the selected workspace.');
    }
    return response;
  }

  async function checkChange(change) {
    if (!token(change) || change === 'archive') throw new Error('Invalid OpenSpec change ID.');
    await resolveWorkspacePath(root,'openspec/changes/'+change,'directory');
  }

  async function getStatus(change) {
    await checkChange(change);
    const response = await json(['status','--change',change,'--json']);
    if (response.changeName !== change || !Array.isArray(response.artifacts) ||
        response.artifacts.some(artifact=>!token(artifact?.id))) {
      throw new Error('OpenSpec status response is missing valid artifact IDs for '+change+'.');
    }
    return response;
  }

  return {
    async createChange(change,description) {
      if (typeof change !== 'string' || change.length>128 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(change) || change==='archive') {
        throw new Error('Use a lowercase change name such as add-search.');
      }
      if (typeof description !== 'string' || !description.trim() || description.includes('\0')) {
        throw new Error('Enter a description for the new OpenSpec change.');
      }
      try {
        await resolveWorkspacePath(root,'openspec','directory');
      } catch (error) {
        if (error.code==='ENOENT') throw new Error('Initialize OpenSpec in this workspace before creating a change.');
        throw error;
      }
      // The native command may complete missing directories in the local OpenSpec scaffold.
      for (const [relative,kind] of [
        ['changes','directory'],['changes/archive','directory'],['specs','directory'],
        ['config.yaml','file'],['config.yml','file'],
      ]) {
        try { await resolveWorkspacePath(root,'openspec/'+relative,kind); }
        catch (error) { if (error.code!=='ENOENT') throw error; }
      }
      const relative = 'openspec/changes/'+change;
      const location = path.join(root,relative);
      if (creating.has(location)) throw new Error('This change is already being created.');
      creating.add(location);
      try {
        const exists = await lstat(location).catch(error=>{ if (error.code!=='ENOENT') throw error; });
        if (exists) throw new Error('OpenSpec change '+change+' already exists.');
        // Verify the CLI selected this workspace before issuing a write command.
        await json(['list','--changes','--json']);
        const response = await json(['new','change',change,'--description='+description,'--json']);
        if (response.change?.id!==change) throw new Error('OpenSpec returned an unsupported creation response. Refresh Changes to check whether the change was created.');
        await resolveWorkspacePath(root,relative,'directory');
        return change;
      } finally {
        creating.delete(location);
      }
    },

    async listChanges() {
      try {
        await resolveWorkspacePath(root,'openspec','directory');
        await resolveWorkspacePath(root,'openspec/changes','directory');
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
      }
      const {changes} = await json(['list','--changes','--json']);
      if (!Array.isArray(changes) || changes.some(change=>!token(change?.name))) {
        throw new Error('OpenSpec list response is missing valid change IDs.');
      }
      return [...new Set(changes.map(change=>change.name))].filter(id=>id!=='archive');
    },

    getStatus,

    async listArtifacts(change) {
      const response = await getStatus(change);
      return [...new Set(response.artifacts.map(artifact=>artifact.id))].filter(id=>!reserved.has(id));
    },

    async getApply(change) {
      await checkChange(change);
      const response = await json(['instructions','apply','--change',change,'--json']);
      if (response.changeName!==change || !['ready','blocked','all_done'].includes(response.state) ||
          typeof response.instruction!=='string') {
        throw new Error('OpenSpec returned unsupported apply instructions.');
      }
      return response;
    },

    async archive(change,syncSpecs) {
      const status = await getStatus(change);
      const archive = 'openspec/changes/archive';
      async function checkOptional(relative,kind) {
        try { await resolveWorkspacePath(root,relative,kind); }
        catch (error) { if (error.code!=='ENOENT') throw error; }
      }
      await checkOptional(archive,'directory');
      if (syncSpecs) {
        await checkOptional('openspec/specs','directory');
        const prefix = 'openspec/changes/'+change+'/specs/';
        for (const file of status.artifactPaths?.specs?.existingOutputPaths ?? []) {
          const relative = path.relative(root,file).split(path.sep).join('/');
          if (!relative.startsWith(prefix) || !relative.endsWith('/spec.md')) {
            throw new Error('OpenSpec reported a delta spec outside the selected change.');
          }
          await resolveWorkspacePath(root,relative);
          await checkOptional('openspec/specs/'+relative.slice(prefix.length),'file');
        }
      }
      const response = await json(['archive',change,'--yes','--json',...(syncSpecs?[]:['--skip-specs'])]);
      const result = response.archive;
      if (result?.change!==change || typeof result.archivedAs!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,255}$/.test(result.archivedAs)) {
        throw new Error('OpenSpec returned an unsupported archive response. Refresh Changes to check the workspace.');
      }
      await resolveWorkspacePath(root,archive+'/'+result.archivedAs,'directory');
      return result;
    },

    async getInstructions(change,artifact) {
      if (!token(artifact) || reserved.has(artifact)) throw new Error('Invalid OpenSpec artifact ID.');
      await checkChange(change);
      const response = await json(['instructions',artifact,'--change',change,'--json']);
      const {changeName,artifactId,instruction,template,context,rules,dependencies} = response;
      if (changeName !== change || artifactId !== artifact || typeof instruction !== 'string' || !instruction.trim() ||
          typeof template !== 'string' || (context !== undefined && typeof context !== 'string') ||
          (rules !== undefined && (!Array.isArray(rules) || rules.some(rule=>typeof rule!=='string'))) ||
          !Array.isArray(dependencies)) {
        throw new Error('OpenSpec returned unsupported artifact instructions for '+change+'/'+artifact+'.');
      }
      return response;
    },
  };
}

async function projectOpenSpec(root,files,change,configuredPath) {
  if (!token(change) || change==='archive') throw new Error('Invalid OpenSpec change ID.');
  const directory = 'changes/'+change+'/';
  const targets = new Set();
  const projected = Object.create(null);
  const temporary = await realpath(await mkdtemp(path.join(tmpdir(),'spec-previewer-sync-')));
  try {
    async function copy(relative,text) {
      const file = path.join(temporary,relativePath(relative));
      await mkdir(path.dirname(file),{recursive:true});
      await writeFile(file,text);
    }
    for (const [file,text] of Object.entries(files)) {
      if (file.startsWith('specs/')) projected[file] = text;
      else if (!file.startsWith(directory)) continue;
      if (file.startsWith(directory+'specs/')) targets.add(file.slice(directory.length));
      await copy('openspec/'+file,text);
    }
    for (const file of ['openspec/config.yaml','openspec/config.yml','openspec/'+directory+'.openspec.yaml']) {
      const source = await readWorkspaceFile(root,file).catch(error=>{ if (error.code!=='ENOENT') throw error; });
      if (source) await copy(file,source.text);
    }
    const adapter = createOpenSpecAdapter(temporary,args=>runOpenSpec(temporary,args,configuredPath));
    const status = await adapter.getStatus(change);
    if (path.relative(temporary,status.root?.path ?? status.planningHome?.root ?? root)!=='') {
      throw new Error('OpenSpec did not confirm the temporary project root.');
    }
    const expected = status.artifactPaths?.specs?.existingOutputPaths;
    if (!Array.isArray(expected) || expected.length!==targets.size || expected.some(file=>
      typeof file!=='string' || !targets.has(path.relative(path.join(temporary,'openspec',directory),file).split(path.sep).join('/')))) {
      throw new Error('OpenSpec did not recognize all copied delta specs.');
    }
    await adapter.archive(change,true);
    const budget = {count:0,bytes:0};
    for (const file of targets) projected[file] = (await readWorkspaceFile(temporary,'openspec/'+file,budget)).text;
    return projected;
  } finally { await rm(temporary,{recursive:true,force:true}); }
}

module.exports = {createOpenSpecAdapter,runOpenSpec,projectOpenSpec};
