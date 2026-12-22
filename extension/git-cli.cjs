const {execFile} = require('node:child_process');
const {createHash} = require('node:crypto');
const {createReadStream,constants} = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const {relativePath,resolveWorkspacePath,readWorkspaceFile} = require('./workspace-files.cjs');

const archiving = new Set();
const gitOverrides = [
  'GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_NAMESPACE','GIT_PREFIX','GIT_QUARANTINE_PATH',
  'GIT_LITERAL_PATHSPECS','GIT_GLOB_PATHSPECS','GIT_NOGLOB_PATHSPECS','GIT_ICASE_PATHSPECS',
];
const nul = text=>text.split('\0').filter(Boolean);
const posix = value=>value.split(path.sep).join('/');
const same = (left,right)=>JSON.stringify(left)===JSON.stringify(right);

function runGit(cwd,args,{input,accept=[0]} = {}) {
  const env = {...process.env,LC_ALL:'C',GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',
    GIT_NO_LAZY_FETCH:'1',GIT_DISCOVERY_ACROSS_FILESYSTEM:'1'};
  for (const key of gitOverrides) delete env[key];
  delete env.GIT_CEILING_DIRECTORIES;
  return new Promise((resolve,reject)=>{
    const child = execFile('git',args,{cwd,env,windowsHide:true,timeout:60000,maxBuffer:8*1024*1024},(error,stdout,stderr)=>{
      if (!error || accept.includes(error.code)) return resolve({stdout,stderr,code:error?.code ?? 0});
      if (error.code==='ENOENT') return reject(new Error('Git is unavailable. Install Git, make it available on the editor’s PATH, and retry.'));
      const command = args[0]==='--literal-pathspecs' ? args[1] : args[0];
      reject(new Error('Git '+command+' failed. '+(stderr.trim().slice(0,2000) || error.code || 'Check the repository and retry.')));
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(input);
  });
}

async function optional(run) {
  try { return await run(); }
  catch (error) { if (error.code!=='ENOENT') throw error; }
}

async function discover(root,run) {
  const probe = await run(root,['rev-parse','--show-toplevel'],{accept:[0,128]});
  if (probe.code===0) return fs.realpath(probe.stdout.replace(/\r?\n$/,''));
  if (!/^fatal: not a git repository \(or any of the parent directories\): \.git\s*$/.test(probe.stderr)) {
    throw new Error('Git could not discover a worktree. Check repository access and configuration. '+probe.stderr.trim());
  }
  if (await optional(()=>fs.lstat(path.join(root,'.git')))) {
    throw new Error('Git could not open the workspace’s .git metadata. Check repository access and configuration.');
  }
}

async function archiveFiles(root,directory) {
  const files = [];
  async function walk(relative) {
    const location = await resolveWorkspacePath(root,relative,'directory');
    for (const entry of (await fs.readdir(location,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)) {
      const file = relative+'/'+entry.name;
      if (entry.name.toLowerCase()==='.git') throw new Error('Nested Git metadata in the archive scope: '+file);
      if (entry.isDirectory()) await walk(file);
      else {
        const location = await resolveWorkspacePath(root,file);
        const info = await fs.stat(location);
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(location,{flags:constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK})) hash.update(chunk);
        files.push([file.slice(directory.length+1),info.mode & 0o111,hash.digest('hex')]);
      }
    }
  }
  await walk(directory);
  return files;
}

function createGitAdapter(root,run=runGit) {
  async function prepare() {
    await run(root,['--version']);
    const existing = await discover(root,run);
    if (existing) return 'Using Git worktree '+existing+'.';
    await run(root,['init']);
    return 'Initialized Git repository in '+root+'.';
  }

  async function repository() {
    await run(root,['--version']);
    const worktree = await discover(root,run);
    if (!worktree) throw new Error('No Git worktree found. Run Prepare Environment before archiving.');
    const git = (args,options)=>run(worktree,args,options);
    const localPath = relative=>{
      const absolute = path.join(root,relativePath(relative));
      return relativePath(posix(path.relative(worktree,absolute)));
    };
    const literal = (args,paths,options)=>git(['--literal-pathspecs',...args,'--',...paths],options);
    const staged = async (paths,intentToAdd=false)=>paths.length ? nul((await literal(
      ['diff','--cached',intentToAdd?'--ita-visible-in-index':'--ita-invisible-in-index','--name-only','--no-renames','-z'],paths)).stdout) : [];
    const tracked = async paths=>paths.length ? nul((await literal(['ls-files','-z','--cached'],paths)).stdout) : [];
    const ignored = async paths=>paths.length ? new Set(nul((await git(
      ['check-ignore','--stdin','-z'],{input:paths.join('\0')+'\0',accept:[0,1]})).stdout)) : new Set();
    const gitPath = async name=>path.resolve(worktree,(await git(['rev-parse','--git-path',name])).stdout.replace(/\r?\n$/,''));

    async function state() {
      const head = await git(['symbolic-ref','--quiet','HEAD'],{accept:[0,1]});
      const ref = head.stdout.trim();
      if (!ref.startsWith('refs/heads/')) throw new Error('Git HEAD is detached. Check out a named branch before archiving.');
      const oid = await git(['rev-parse','--verify','--quiet',ref],{accept:[0,1]});
      return {ref,branch:ref.slice('refs/heads/'.length),oid:oid.stdout.trim()};
    }

    async function ready() {
      if (await discover(root,run)!==worktree) throw new Error('The Git worktree changed. Prepare the workspace and confirm again.');
      const head = await state();
      const markers = ['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-apply','rebase-merge','sequencer',
        'BISECT_START','index.lock','HEAD.lock',head.ref+'.lock','packed-refs.lock'];
      for (const marker of markers) {
        if (await optional(()=>gitPath(marker).then(file=>fs.lstat(file)))) {
          throw new Error('Git has an operation or lock in progress ('+marker+'). Finish it before archiving.');
        }
      }
      const index = await gitPath('index');
      try {
        await fs.access(path.dirname(index),constants.W_OK);
        if (await optional(()=>fs.stat(index))) await fs.access(index,constants.W_OK);
        const objects = await gitPath('objects');
        await fs.access(objects,constants.W_OK);
        let refs = path.dirname(await gitPath(head.ref));
        while (!(await optional(()=>fs.stat(refs)))) refs = path.dirname(refs);
        await fs.access(refs,constants.W_OK);
      } catch {
        throw new Error('Git repository is not writable. Check access to the index, objects, and branch ref before archiving.');
      }
      for (const identity of ['GIT_AUTHOR_IDENT','GIT_COMMITTER_IDENT']) {
        await git(['var',identity]).catch(()=>{
          throw new Error('Git identity is unavailable. Configure user.name and user.email for this repository before archiving.');
        });
      }
      return head;
    }

    async function checkScope(active,archive,specs,registered=[]) {
      const paths = [active,archive,...specs];
      const overlap = await staged(paths);
      const unexpected = (await staged(paths,true)).filter(file=>!registered.includes(file));
      const changes = [...new Set([...overlap,...unexpected])];
      if (changes.length) throw new Error('Resolve staged changes in the archive scope before archiving. '+changes.join(', '));
      const flags = nul((await literal(['ls-files','-v','-z'],paths)).stdout);
      const hidden = flags.filter(entry=>/^[a-zS] /.test(entry));
      if (hidden.length) throw new Error('Clear Git assume-unchanged or skip-worktree flags in the archive scope. '+hidden.map(entry=>entry.slice(2)).join(', '));
    }

    async function checkSpecs(specs,specPaths) {
      if (!specPaths.length) return;
      const changes = await literal(['status','--porcelain=v1','--no-renames','--untracked-files=all','--ignored=matching','-z'],specPaths);
      const indexed = new Set(await tracked(specPaths));
      const dirty = specs.filter((spec,index)=>spec.before!==undefined && !indexed.has(specPaths[index]));
      for (const spec of specs) {
        const content = await optional(async ()=>(await readWorkspaceFile(root,spec.path)).text);
        if (content!==spec.before) dirty.push(spec);
        if (spec.delta && (await readWorkspaceFile(root,spec.delta.path)).text!==spec.delta.text) {
          throw new Error('A delta spec changed after verification. Confirm the archive again. '+spec.delta.path);
        }
      }
      if (changes.stdout || dirty.length) {
        throw new Error('Resolve existing changes to the specs OpenSpec will sync before archiving. '+specPaths.join(', '));
      }
    }

    async function archiveIgnores(destination,artifacts,specPaths) {
      const target = localPath(destination);
      return [...await ignored([...Array.from(artifacts,file=>target+'/'+file),...specPaths.map(localPath)])];
    }

    async function plan({head,active,destination,artifacts,specs,confirmedIgnored}) {
      const original = localPath(active);
      const target = localPath(destination);
      const specPaths = specs.map(spec=>localPath(spec.path));
      if (!same(await ready(),head)) throw new Error('The Git branch or its tip changed. Confirm the archive again.');
      await checkScope(original,target,specPaths);
      await checkSpecs(specs,specPaths);
      if (await optional(()=>resolveWorkspacePath(root,destination,'directory')) || (await tracked([target])).length) {
        throw new Error('The archive destination already exists. Resolve '+destination+' before archiving.');
      }
      const files = await archiveFiles(root,active);
      const removals = await tracked([original]);
      const recognized = files.map(([file])=>file).filter(file=>artifacts.has(file));
      const ignoredAtTarget = await archiveIgnores(destination,recognized,specs.map(spec=>spec.path));
      if (ignoredAtTarget.some(file=>!confirmedIgnored.includes(file))) {
        throw new Error('Git ignore rules or artifact paths changed. Confirm the archive again.');
      }
      if (!same(await ready(),head)) throw new Error('The Git branch or its tip changed. Confirm the archive again.');
      return {head,active,destination,original,target,specs,specPaths,files,removals,recognized,
        confirmedIgnored};
    }

    async function commit(plan,actual,subject,checkTrust) {
      const destination = localPath(actual);
      const archived = plan.files.map(([file])=>destination+'/'+file);
      const affected = [...new Set([...plan.removals,...archived,...plan.specPaths])];
      let paths;
      try {
        checkTrust();
        if (!same(await ready(),plan.head)) throw new Error('The Git branch or its tip changed during archive.');
        await checkScope(plan.original,destination,plan.specPaths);

        async function verifyFiles() {
          if (await optional(()=>resolveWorkspacePath(root,plan.active,'directory')) ||
              !same(await tracked([plan.original]),plan.removals) ||
              !same(await archiveFiles(root,actual),plan.files)) {
            throw new Error('The active or archived change files changed during archive.');
          }
          for (const spec of plan.specs) {
            const content = await optional(async ()=>(await readWorkspaceFile(root,spec.path)).text);
            if (content!==spec.after) throw new Error('A synced spec differs from the verified projection. '+spec.path);
          }
        }
        await verifyFiles();
        if ((await tracked([destination])).length) throw new Error('Git already tracks paths at the archive destination.');
        const changedSpecs = plan.specPaths.filter((_,index)=>plan.specs[index].before!==plan.specs[index].after);
        const ignoredPaths = await ignored([...archived,...changedSpecs]);
        const allowed = new Set([
          ...plan.recognized.filter(file=>plan.confirmedIgnored.includes(plan.target+'/'+file)).map(file=>destination+'/'+file),
          ...plan.confirmedIgnored.filter(file=>plan.specPaths.includes(file)),
        ]);
        const newIgnores = [...plan.recognized.map(file=>destination+'/'+file),...changedSpecs]
          .filter(file=>ignoredPaths.has(file) && !allowed.has(file));
        if (newIgnores.length) throw new Error('Git ignore rules match paths that were not confirmed. '+newIgnores.join(', '));
        const additions = archived.filter(file=>!ignoredPaths.has(file) || allowed.has(file));
        paths = [...new Set([...plan.removals,...additions,...changedSpecs])];
        if (!paths.length) throw new Error('No committable archive paths remain.');

        const indexed = new Set(await tracked(paths));
        const untracked = [...additions,...changedSpecs].filter(file=>!indexed.has(file));
        async function pathCommand(args,files) {
          if (files.length) await git(['--literal-pathspecs',...args,'--pathspec-from-file=-','--pathspec-file-nul'],
            {input:files.join('\0')+'\0'});
        }
        // Intent-to-add lets a path-limited commit include new files without staging their contents.
        await pathCommand(['add','--intent-to-add'],untracked.filter(file=>!ignoredPaths.has(file)));
        await pathCommand(['add','--intent-to-add','--force'],untracked.filter(file=>ignoredPaths.has(file)));
        checkTrust();
        await verifyFiles();
        await checkScope(plan.original,destination,plan.specPaths,untracked);
        if (!same(await state(),plan.head)) throw new Error('The Git branch or its tip changed before commit.');
        checkTrust();
        await pathCommand(['commit','--only','-m',subject],paths);
        const head = await state();
        if (head.ref!==plan.head.ref || !head.oid || head.oid===plan.head.oid) {
          throw new Error('Git reported success, but the expected branch update could not be verified. Inspect Git history before retrying.');
        }
        return {oid:head.oid};
      } catch (error) {
        const scopes = [plan.original,destination,...plan.specPaths];
        const stagedPaths = await staged(scopes).catch(()=>undefined);
        const intentPaths = await literal(['status','--porcelain=v1','--no-renames','-z'],scopes)
          .then(result=>nul(result.stdout).filter(item=>item.startsWith(' A ')).map(item=>item.slice(3))).catch(()=>[]);
        return {error:error.message,paths:paths ?? affected,stagedPaths,intentPaths};
      }
    }

    async function withArchive(runArchive) {
      if (archiving.has(worktree)) throw new Error('An archive is already running in this Git worktree.');
      archiving.add(worktree);
      try { return await runArchive(); }
      finally { archiving.delete(worktree); }
    }

    return {ready,archiveIgnores,plan,commit,withArchive};
  }

  return {prepare,repository};
}

module.exports = {createGitAdapter};
