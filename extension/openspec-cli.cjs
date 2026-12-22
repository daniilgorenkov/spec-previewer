const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {access,lstat,mkdir,mkdtemp,readdir,realpath,rm,stat,writeFile} = require('node:fs/promises');
const {constants} = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {resolveWorkspacePath,relativePath,writeNewWorkspaceFile,readWorkspaceFile} = require('./workspace-files.cjs');

const exec = promisify(execFile);
const token = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const reserved = new Set(['apply','archive']);
const creating = new Set();
const preparing = new Map();
const scaffold = [
  ['openspec','directory'],['openspec/specs','directory'],['openspec/changes','directory'],
  ['openspec/changes/archive','directory'],['openspec/config.yaml','file'],['openspec/config.yml','file'],
];

function archiveDestination(change, date = new Date()) {
  const day = [date.getFullYear(),date.getMonth()+1,date.getDate()].map(part=>String(part).padStart(2,'0')).join('-');
  return 'openspec/changes/archive/'+(/^\d{4}-\d{2}-\d{2}-/.test(change) ? change : day+'-'+change);
}

async function exists(root,relative,kind) {
  try { await resolveWorkspacePath(root,relative,kind); return true; }
  catch (error) { if (error.code!=='ENOENT') throw error; return false; }
}

async function prepareScaffold(root,run,checkCli) {
  const prior = new Map();
  for (const [relative,kind] of scaffold) prior.set(relative,await exists(root,relative,kind));
  const results = [...prior].filter(([,found])=>found).map(([relative])=>'Found '+relative);
  try {
    await checkCli();
    if (!prior.get('openspec')) {
      // Native init runs in isolation so version-specific setup cannot rewrite
      // agent files in the selected workspace.
      const scratch = await realpath(await mkdtemp(path.join(os.tmpdir(),'spec-previewer-init-')));
      try {
        await run(['init','--tools','none','--no-animation'],scratch);
        const config = await readWorkspaceFile(scratch,'openspec/config.yaml');
        await mkdir(path.join(root,'openspec'));
        results.push('Created openspec');
        await writeNewWorkspaceFile(root,'openspec/config.yaml',config.text);
        results.push('Created openspec/config.yaml');
      } finally { await rm(scratch,{recursive:true,force:true}); }
    }
    for (const [relative,kind] of scaffold) {
      if (kind!=='directory' || await exists(root,relative,kind)) continue;
      const parent = await resolveWorkspacePath(root,path.posix.dirname(relative),'directory');
      await mkdir(path.join(parent,path.posix.basename(relative)));
      results.push('Created '+relative);
    }
    if (!await exists(root,'openspec/config.yaml','file') && !await exists(root,'openspec/config.yml','file')) {
      await writeNewWorkspaceFile(root,'openspec/config.yaml','schema: spec-driven\n');
      results.push('Created openspec/config.yaml');
    }
    return results;
  } catch (error) {
    error.scaffold = results;
    throw error;
  }
}

async function findOnPath(relative, mode, directories = (process.env.PATH ?? '').split(path.delimiter)) {
  for (const dir of directories.filter(path.isAbsolute)) {
    const file = path.join(dir,relative);
    try {
      await access(file,mode);
      if ((await stat(file)).isFile()) return file;
    } catch (error) {
      if (!['ENOENT','EACCES','EPERM','ENOTDIR'].includes(error.code)) throw error;
    }
  }
}

async function findInNvm() {
  const active = await findOnPath('openspec',constants.X_OK,[process.env.NVM_BIN ?? '']);
  if (active) return active;
  const nvm = process.env.NVM_DIR || path.join(os.homedir(),'.nvm');
  if (!path.isAbsolute(nvm)) return;
  const versions = path.join(nvm,'versions','node');
  let entries;
  try { entries = await readdir(versions,{withFileTypes:true}); }
  catch (error) {
    if (['ENOENT','EACCES','EPERM','ENOTDIR'].includes(error.code)) return;
    throw error;
  }
  const bins = entries.filter(entry=>entry.isDirectory() && /^v\d+\.\d+\.\d+$/.test(entry.name))
    .map(entry=>entry.name)
    .sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))
    .map(version=>path.join(versions,version,'bin'));
  return findOnPath('openspec',constants.X_OK,bins);
}

async function resolveOpenSpec(configuredPath = '') {
  const windows = process.platform === 'win32';
  let command;
  let pathOverride;
  const argumentPrefix = [];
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
    command = pathOverride = configuredPath;
  } else {
    command = await findOnPath(windows ? 'openspec.exe' : 'openspec',constants.X_OK);
  }
  if (!command && windows) {
    // npm's .cmd shim requires a shell. Invoke the installed JS entry point with Node instead.
    const script = await findOnPath('node_modules/@fission-ai/openspec/bin/openspec.js',constants.R_OK);
    if (script) {
      command = await findOnPath('node.exe',constants.X_OK);
      argumentPrefix.push(script);
    }
  }
  if (!command && !windows) command = pathOverride = await findInNvm();
  if (!command) throw new Error('OpenSpec CLI was not found on the editor’s PATH'+(windows?'':' or in NVM')+'. Set Spec Previewer: Open Spec Path to the absolute path of your OpenSpec executable.');
  return {command,pathOverride,argumentPrefix};
}

async function runOpenSpec(root,args,configuredPath = '') {
  const {command,pathOverride,argumentPrefix} = await resolveOpenSpec(configuredPath);
  // Keep the CLI and its neighboring Node runtime together when found outside PATH.
  const childPath = [pathOverride && path.dirname(pathOverride),process.env.PATH].filter(Boolean).join(path.delimiter);
  try {
    const {stdout} = await exec(command,[...argumentPrefix,...args],{
      cwd:root, windowsHide:true, timeout:15000, maxBuffer:2*1024*1024,
      env:{...process.env,PATH:childPath,OPENSPEC_TELEMETRY:'0',DO_NOT_TRACK:'1'},
    });
    return stdout;
  } catch (error) {
    let detail = error.stderr?.trim().slice(0,2000);
    if (!detail && error.stdout) {
      try {
        const response = JSON.parse(error.stdout);
        const diagnostic = response.status?.find(item=>typeof item?.message==='string');
        detail = (diagnostic?.message ?? response.items?.flatMap(item=>item.issues?.map(issue=>issue.path+' — '+issue.message) ?? []).join('\n'))?.slice(0,2000);
      } catch {}
    }
    if (error.code === 'ENOENT') throw new Error('OpenSpec CLI could not start. Check the installation and the editor’s PATH.');
    if (detail && /unknown (?:command|option)|invalid option/i.test(detail)) {
      throw new Error('This OpenSpec CLI does not support the required JSON commands. Update OpenSpec. '+detail);
    }
    if (error.killed) throw new Error('OpenSpec CLI timed out.');
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw new Error('OpenSpec CLI output exceeded the size limit.');
    throw new Error('OpenSpec CLI '+args.find(arg=>['list','status','instructions','new','archive','init','validate'].includes(arg))+' failed.'+(detail?' '+detail:''));
  }
}

function createOpenSpecAdapter(root, run = (args,cwd=root)=>runOpenSpec(cwd,args)) {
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

  async function archiveInputs(change,status) {
    const active = 'openspec/changes/'+change;
    const artifacts = new Set();
    const specs = new Map();
    for (const artifact of status.artifacts) {
      for (const file of status.artifactPaths?.[artifact.id]?.existingOutputPaths ?? []) {
        if (typeof file!=='string' || !path.isAbsolute(file)) throw new Error('OpenSpec reported an invalid artifact path.');
        const relative = path.relative(root,file).split(path.sep).join('/');
        if (!relative.startsWith(active+'/')) throw new Error('OpenSpec reported an artifact outside the selected change.');
        await resolveWorkspacePath(root,relative);
        const name = relative.slice(active.length+1);
        artifacts.add(name);
        if (artifact.id==='specs') {
          if (!/^specs\/.+\/spec\.md$/.test(name)) throw new Error('OpenSpec reported an invalid delta spec path.');
          const target = 'openspec/'+name;
          await exists(root,target,'file');
          specs.set(target,name);
        }
      }
    }
    for (const name of ['README.md','architecture.md','.openspec.yaml']) {
      if (await exists(root,active+'/'+name,'file')) artifacts.add(name);
    }
    return {active,destination:archiveDestination(change),artifacts,specs};
  }

  async function checkCli() {
    // List supports JSON even in an empty local project on compatible CLIs.
    const response = await json(['list','--changes','--json']);
    if (!Array.isArray(response.changes)) throw new Error('OpenSpec list response is unsupported. Update OpenSpec.');
    const commands = [
      {args:['new','change'], flags:['--json','--description']},
      {args:['instructions'], flags:['--json','--change']},
      {args:['validate'], flags:['--json','--type']},
      {args:['archive'], flags:['--json','--yes']},
    ];
    await Promise.all(commands.map(async ({args,flags})=>{
      const help = await run([...args,'--help']);
      if (flags.some(flag=>!help.includes(flag))) {
        throw new Error('This OpenSpec CLI does not support the required '+args.join(' ')+' options. Update OpenSpec.');
      }
    }));
  }

  return {
    checkCli,
    prepareEnvironment() {
      if (!preparing.has(root)) {
        const operation = prepareScaffold(root,run,async()=>{
          // An uninitialized folder can resolve a parent OpenSpec project.
          const scratch = await realpath(await mkdtemp(path.join(os.tmpdir(),'spec-previewer-check-')));
          try {
            await mkdir(path.join(scratch,'openspec','changes'),{recursive:true});
            await createOpenSpecAdapter(scratch,args=>run(args,scratch)).checkCli();
          } finally { await rm(scratch,{recursive:true,force:true}); }
        }).finally(()=>preparing.delete(root));
        preparing.set(root,operation);
      }
      return preparing.get(root);
    },
    async validateChange(change) {
      await checkChange(change);
      const response = await json(['validate',change,'--type','change','--json']);
      if (response.summary?.totals?.failed!==0 || !response.items?.some(item=>item.id===change && item.valid===true)) {
        const details = response.items?.flatMap(item=>item.issues?.map(issue=>issue.path+' — '+issue.message) ?? []);
        throw new Error('OpenSpec validation failed for '+change+'.'+(details?.length?'\n'+details.join('\n'):''));
      }
    },
    async projectSpecs(change,files) {
      await checkChange(change);
      const prefix = 'changes/'+change+'/';
      const deltas = Object.keys(files).filter(key=>key.startsWith(prefix+'specs/') && key.endsWith('/spec.md'));
      if (!deltas.length) return files;
      // Use native sync on a disposable snapshot to preserve its requirement
      // operations, Markdown reconstruction, and validation across CLI versions.
      const scratch = await realpath(await mkdtemp(path.join(os.tmpdir(),'spec-previewer-projection-')));
      try {
        for (const [key,content] of Object.entries(files)) {
          if (!key.startsWith('specs/') && !key.startsWith(prefix)) continue;
          const destination = path.join(scratch,'openspec',relativePath(key));
          await mkdir(path.dirname(destination),{recursive:true});
          await writeFile(destination,content,{flag:'wx'});
        }
        await createOpenSpecAdapter(scratch,args=>run(args,scratch)).archive(change,true);
        const projected = {...files};
        for (const key of deltas) {
          const target = key.slice(prefix.length);
          // Both verification and native sync must resolve the same bounded target.
          await exists(root,'openspec/'+target,'file');
          projected[target] = (await readWorkspaceFile(scratch,'openspec/'+target)).text;
        }
        return projected;
      } finally { await rm(scratch,{recursive:true,force:true}); }
    },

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
      for (const [relative,kind] of scaffold.slice(1)) await exists(root,relative,kind);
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

    archiveInputs,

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

module.exports = {createOpenSpecAdapter,resolveOpenSpec,runOpenSpec};
