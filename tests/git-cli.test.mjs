import {afterEach,expect,it} from 'vitest';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import adapter from '../extension/git-cli.cjs';

const roots = [];
const active = 'openspec/changes/example';
const destination = 'openspec/changes/archive/2026-12-22-example';
const spec = 'openspec/specs/demo/spec.md';
const artifacts = new Set(['proposal.md','README.md']);

async function temporary() {
  const root = await mkdtemp(join(tmpdir(),'spec-previewer-git-'));
  roots.push(root);
  return root;
}

function git(cwd,...args) {
  return execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
}

async function repository(root) {
  git(root,'init','--initial-branch=review');
  git(root,'config','user.name','Spec Previewer test');
  git(root,'config','user.email','test@example.invalid');
  git(root,'config','commit.gpgsign','false');
  git(root,'config','core.hooksPath',join(root,'.git','hooks'));
  const excludes = join(root,'.git','test-global-ignore');
  await writeFile(excludes,'proposal.md\nspec.md\n*.local\n');
  git(root,'config','core.excludesFile',excludes);
}

async function write(root,file,text,options) {
  const location = join(root,file);
  await mkdir(join(location,'..'),{recursive:true});
  await writeFile(location,text,options);
}

async function plan(repo,options={}) {
  const specs = options.specs ?? [];
  const head = await repo.ready();
  const confirmedIgnored = await repo.archiveIgnores(destination,artifacts,specs.map(item=>item.path));
  return repo.plan({head,active,destination,artifacts,specs,confirmedIgnored,...options});
}

async function move(root,to=destination) {
  await mkdir(join(root,to,'..'),{recursive:true});
  await rename(join(root,active),join(root,to));
}

afterEach(async()=>{
  await Promise.all(roots.splice(0).map(root=>rm(root,{recursive:true,force:true})));
});

it('reports missing Git and initializes only a standalone workspace',async()=>{
  const root = await temporary();
  const savedPath = process.env.PATH;
  try {
    process.env.PATH = root;
    await expect(adapter.createGitAdapter(root).prepare()).rejects.toThrow(/Install Git/);
  } finally { process.env.PATH = savedPath; }
  const standalone = adapter.createGitAdapter(root);
  await expect(standalone.prepare()).resolves.toContain('Initialized');
  await expect(standalone.prepare()).resolves.toContain('Using Git worktree');
  const nested = join(root,'nested');
  await mkdir(nested);
  await expect(adapter.createGitAdapter(nested).prepare()).resolves.toContain(root);
  await expect(readFile(join(nested,'.git'))).rejects.toMatchObject({code:'ENOENT'});
  const linked = join(await temporary(),'linked');
  git(root,'-c','commit.gpgsign=false','-c','user.name=Test','-c','user.email=test@example.invalid',
    'commit','--allow-empty','-m','Initial');
  git(root,'worktree','add','-b','linked',linked);
  await expect(adapter.createGitAdapter(linked).prepare()).resolves.toContain(linked);
  expect(git(linked,'branch','--show-current')).toBe('linked');
});

it('creates the first scoped commit and includes only confirmed ignored artifacts',async()=>{
  const root = await temporary();
  await repository(root);
  await write(root,active+'/proposal.md','reviewed');
  await write(root,active+'/private.local','excluded');
  await write(root,active+'/notes [local].txt','eligible');
  await write(root,'unrelated','staged');
  git(root,'add','unrelated');
  const repo = await adapter.createGitAdapter(root).repository();
  const archive = await plan(repo);
  expect(archive.confirmedIgnored).toEqual([destination+'/proposal.md']);
  await move(root);
  expect(await repo.commit(archive,destination,'example',()=>{})).toEqual({oid:git(root,'rev-parse','HEAD')});
  expect(git(root,'log','-1','--format=%s')).toBe('example');
  expect(git(root,'ls-tree','-r','--name-only','HEAD').split('\n')).toEqual([
    destination+'/notes [local].txt',destination+'/proposal.md',
  ]);
  expect(git(root,'diff','--cached','--name-only')).toBe('unrelated');
});

it('records tracked removals and synced specs while preserving edits in a containing worktree',async()=>{
  const parent = await temporary();
  await repository(parent);
  const root = join(parent,'nested');
  await write(root,active+'/README.md','reviewed');
  await write(root,active+'/proposal.md','new');
  await write(parent,'outside','old');
  git(parent,'add','.');
  git(parent,'commit','-m','Initial');
  await write(parent,'outside','staged');
  git(parent,'add','outside');
  await write(parent,'outside','working tree');
  await write(root,'draft','untracked');
  const repo = await adapter.createGitAdapter(root).repository();
  const archive = await plan(repo,{specs:[{path:spec,after:'synced'}]});
  await move(root);
  await write(root,spec,'synced');
  const result = await repo.commit(archive,destination,'example',()=>{});
  expect(result).toHaveProperty('oid');
  expect(git(parent,'diff','--name-only','--no-renames','HEAD^','HEAD').split('\n')).toEqual([
    'nested/'+destination+'/README.md','nested/'+destination+'/proposal.md','nested/'+active+'/README.md','nested/'+spec,
  ]);
  expect(git(parent,'show',':outside')).toBe('staged');
  expect(await readFile(join(parent,'outside'),'utf8')).toBe('working tree');
  expect(await readFile(join(root,'draft'),'utf8')).toBe('untracked');
});

it('blocks staged overlap, dirty specs, conflicting Git operations and detached HEAD',async()=>{
  const root = await temporary();
  await repository(root);
  await write(root,active+'/README.md','reviewed');
  await write(root,spec,'original');
  git(root,'add','--force',active+'/README.md',spec);
  git(root,'commit','-m','Initial');
  const repo = await adapter.createGitAdapter(root).repository();
  await write(root,active+'/README.md','staged');
  git(root,'add',active+'/README.md');
  await expect(plan(repo)).rejects.toThrow(/Resolve staged changes/);
  git(root,'restore','--staged',active+'/README.md');
  await write(root,active+'/intent.txt','registered by user');
  git(root,'add','--intent-to-add',active+'/intent.txt');
  await expect(plan(repo)).rejects.toThrow(/Resolve staged changes.*intent.txt/);
  git(root,'restore','--staged',active+'/intent.txt');
  git(root,'config','user.name','');
  await expect(repo.ready()).rejects.toThrow(/identity is unavailable/);
  git(root,'config','user.name','Spec Previewer test');
  await write(root,spec,'edited');
  await expect(plan(repo,{specs:[{path:spec,before:'edited',after:'synced'}]})).rejects.toThrow(/Resolve existing changes/);
  await write(root,'.git/MERGE_HEAD',git(root,'rev-parse','HEAD'));
  await expect(repo.ready()).rejects.toThrow(/operation or lock/);
  await rm(join(root,'.git/MERGE_HEAD'));
  git(root,'switch','--detach');
  await expect(repo.ready()).rejects.toThrow(/detached/);
});

it('reports paths after a commit hook failure and preserves the archive and other staging',async()=>{
  const root = await temporary();
  await repository(root);
  await write(root,active+'/README.md','reviewed');
  await write(root,'unrelated','staged');
  git(root,'add','unrelated');
  await write(root,'.git/hooks/pre-commit','#!/bin/sh\necho blocked-by-hook >&2\nexit 1\n',{mode:0o755});
  const repo = await adapter.createGitAdapter(root).repository();
  const archive = await plan(repo);
  await move(root);
  const result = await repo.commit(archive,destination,'example',()=>{});
  expect(result.error).toContain('blocked-by-hook');
  expect(result.paths).toEqual([destination+'/README.md']);
  expect(result.intentPaths).toEqual(result.paths);
  expect(await readFile(join(root,destination,'README.md'),'utf8')).toBe('reviewed');
  expect(git(root,'diff','--cached','--name-only')).toBe('unrelated');
});

it('stops after archive if the branch, file contents, or destination ignore rules changed',async()=>{
  for (const change of ['branch','content','ignore']) {
    const root = await temporary();
    await repository(root);
    await write(root,active+'/README.md','reviewed');
    const repo = await adapter.createGitAdapter(root).repository();
    const archive = await plan(repo);
    const actual = change==='ignore' ? destination+'-different' : destination;
    if (change==='ignore') await write(root,'.gitignore',actual+'/README.md\n');
    await move(root,actual);
    if (change==='branch') git(root,'symbolic-ref','HEAD','refs/heads/another');
    if (change==='content') await write(root,actual+'/README.md','external edit');
    const result = await repo.commit(archive,actual,'example',()=>{});
    expect(result.error).toMatch({branch:/branch or its tip/,content:/files changed/,ignore:/ignore rules/}[change]);
    expect(result.paths).toEqual([actual+'/README.md']);
  }
});
