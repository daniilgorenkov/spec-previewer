import { afterEach,beforeEach,expect,test,vi } from 'vitest';
import { mkdtemp,mkdir,readFile,rm,symlink,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import adapterModule from '../extension/openspec-cli.cjs';

const {createOpenSpecAdapter,resolveOpenSpec,runOpenSpec} = adapterModule;
let root;

beforeEach(async()=>{
  root = await mkdtemp(join(tmpdir(),'spec-previewer-cli-'));
  await mkdir(join(root,'openspec/changes/demo'),{recursive:true});
});
afterEach(async()=>{
  vi.unstubAllEnvs();
  await rm(root,{recursive:true,force:true});
});

const original = {
  changeName:'demo',artifactId:'specs',schemaName:'custom',instruction:' Original\nInstructions ',
  template:'## Requirement\nOriginal template\n',context:'Native project context',rules:['Keep every scenario.'],
  dependencies:[{id:'proposal',path:'proposal.md',done:true}],unlocks:['tasks'],
};

test('discovers changes and schema artifacts and preserves the complete native response',async()=>{
  const run = vi.fn()
    .mockResolvedValueOnce(JSON.stringify({changes:[{name:'demo'}],root:{path:root}}))
    .mockResolvedValueOnce(JSON.stringify({changeName:'demo',artifacts:[
      ...['proposal','specs','design','tasks','custom-doc'].map(id=>({id})),
    ]}))
    .mockResolvedValueOnce(JSON.stringify(original));
  const adapter = createOpenSpecAdapter(root,run);
  expect(await adapter.listChanges()).toEqual(['demo']);
  expect(await adapter.listArtifacts('demo')).toEqual(['proposal','specs','design','tasks','custom-doc']);
  expect(await adapter.getInstructions('demo','specs')).toEqual(original);
  expect(run.mock.calls).toEqual([
    [['list','--changes','--json']],
    [['status','--change','demo','--json']],
    [['instructions','specs','--change','demo','--json']],
  ]);
});

test.each([
  ['not JSON','invalid JSON'],
  ['[]','unsupported response'],
  [JSON.stringify({...original,artifactId:'tasks'}),'unsupported artifact instructions'],
  [JSON.stringify({...original,rules:42}),'unsupported artifact instructions'],
  [JSON.stringify({...original,planningHome:{root:'/different-workspace'}}),'outside the selected workspace'],
])('rejects invalid instruction response',async(output,diagnostic)=>{
  const adapter = createOpenSpecAdapter(root,async()=>output);
  await expect(adapter.getInstructions('demo','specs')).rejects.toThrow(diagnostic);
});

test('rejects options, paths, special instructions, and symlinked changes before executing',async()=>{
  const run = vi.fn();
  const adapter = createOpenSpecAdapter(root,run);
  await symlink(join(root,'openspec/changes/demo'),join(root,'openspec/changes/link'),'junction');
  await expect(adapter.listArtifacts('--json')).rejects.toThrow('Invalid OpenSpec change ID');
  await expect(adapter.listArtifacts('link')).rejects.toThrow('Symbolic links');
  for (const artifact of ['../../specs','specs; ls','apply','archive']) {
    await expect(adapter.getInstructions('demo',artifact)).rejects.toThrow('Invalid OpenSpec artifact ID');
  }
  expect(run).not.toHaveBeenCalled();
});

test('reports a missing CLI on the editor PATH',async()=>{
  vi.stubEnv('PATH',root);
  vi.stubEnv('NVM_BIN',undefined);
  vi.stubEnv('NVM_DIR',join(root,'missing-nvm'));
  await expect(createOpenSpecAdapter(root).listChanges()).rejects.toThrow('OpenSpec CLI was not found');
});

test.skipIf(process.platform==='win32')('runs an executable without a shell in the selected workspace with telemetry disabled',async()=>{
  await writeFile(join(root,'openspec-bin'),
    '#!/bin/sh\nprintf "%s\\n" "$PWD" "$OPENSPEC_TELEMETRY" "$DO_NOT_TRACK" "$@"\n',{mode:0o755});
  await mkdir(join(root,'bin'));
  await symlink(join(root,'openspec-bin'),join(root,'bin/openspec'));
  vi.stubEnv('PATH',join(root,'bin'));
  const output = await runOpenSpec(root,['instructions','specs','--change','demo','--json']);
  expect(output.trimEnd().split('\n')).toEqual([root,'0','1','instructions','specs','--change','demo','--json']);
  await writeFile(join(root,'openspec-bin'),'#!/bin/sh\necho "unknown option --json" >&2\nexit 1\n');
  await expect(runOpenSpec(root,['instructions','specs','--json'])).rejects.toThrow('Update OpenSpec');
});

test.skipIf(process.platform==='win32')('uses the configured CLI and its adjacent Node when the editor PATH omits both',async()=>{
  const bin = join(root,'nvm-bin');
  const cli = join(bin,'openspec');
  await mkdir(bin);
  await writeFile(join(bin,'node'),'#!/bin/sh\nprintf "%s %s\\n" "$2" "$3"\n',{mode:0o755});
  await writeFile(cli,'#!/usr/bin/env node\n',{mode:0o755});
  vi.stubEnv('PATH',root);
  await expect(runOpenSpec(root,['list','--json'],cli)).resolves.toBe('list --json\n');
  await expect(runOpenSpec(root,['list','--json'],'bin/openspec')).rejects.toThrow('absolute executable path');
  await expect(runOpenSpec(root,['list','--json'],join(bin,'missing'))).rejects.toThrow('OpenSpec executable is unavailable');
});

test.skipIf(process.platform==='win32')('creates the first change with NVM when the desktop editor PATH omits Node and OpenSpec',async()=>{
  const project = join(root,'fresh-project');
  await mkdir(join(project,'openspec/changes/archive'),{recursive:true});
  await writeFile(join(project,'openspec/config.yaml'),'schema: spec-driven\n');
  const nvm = join(root,'nvm');
  const bin = join(nvm,'versions/node/v22.10.0/bin');
  const olderBin = join(nvm,'versions/node/v22.2.0/bin');
  await mkdir(bin,{recursive:true});
  await mkdir(olderBin,{recursive:true});
  await mkdir(join(nvm,'versions/node/v24.0.0/bin'),{recursive:true});
  const cli = join(bin,'openspec');
  await writeFile(join(olderBin,'openspec'),'#!/bin/sh\nexit 1\n',{mode:0o755});
  await writeFile(cli,'#!/usr/bin/env node\n',{mode:0o755});
  await writeFile(join(bin,'node'),[
    '#!/bin/sh',
    'shift',
    'case "$1" in',
    '  list) printf \'{"changes":[]}\\n\' ;;',
    '  new)',
    '    /bin/mkdir "openspec/changes/$3" || exit 1',
    '    printf "%s" "${4#--description=}" > "openspec/changes/$3/README.md"',
    '    printf \'{"change":{"id":"%s"}}\\n\' "$3" ;;',
    '  *) exit 1 ;;',
    'esac',
  ].join('\n'),{mode:0o755});
  vi.stubEnv('PATH',root);
  vi.stubEnv('NVM_BIN',undefined);
  vi.stubEnv('NVM_DIR',nvm);

  const adapter = createOpenSpecAdapter(project);
  expect(await resolveOpenSpec()).toMatchObject({command:cli,pathOverride:cli});
  await expect(adapter.listChanges()).resolves.toEqual([]);
  await expect(adapter.createChange('first-change','Describe the change.')).resolves.toBe('first-change');
  expect(await readFile(join(project,'openspec/changes/first-change/README.md'),'utf8')).toBe('Describe the change.');
});

test('creates a new change with multiline description and rejects duplicates and unsafe names',async()=>{
  const description = '--draft\nDescribe the feature; include `markdown`.';
  const run = vi.fn(async args=>{
    if (args[0]==='list') return JSON.stringify({root:{path:root},changes:[{name:'demo'}]});
    await mkdir(join(root,'openspec/changes/add-search'));
    return JSON.stringify({change:{id:'add-search'},root:{path:root}});
  });
  const adapter = createOpenSpecAdapter(root,run);
  await expect(adapter.createChange('add-search',description)).resolves.toBe('add-search');
  expect(run.mock.calls).toEqual([
    [['list','--changes','--json']],
    [['new','change','add-search','--description='+description,'--json']],
  ]);
  await expect(adapter.createChange('add-search','Different text')).rejects.toThrow('already exists');
  await expect(adapter.createChange('../outside',description)).rejects.toThrow('lowercase change name');
  await expect(adapter.createChange('archive',description)).rejects.toThrow('lowercase change name');
  expect(run).toHaveBeenCalledTimes(2);
});

test('rejects a CLI root that differs from the selected workspace before creating',async()=>{
  const run = vi.fn(async()=>JSON.stringify({root:{path:tmpdir()},changes:[]}));
  await expect(createOpenSpecAdapter(root,run).createChange('add-search','Request')).rejects.toThrow('outside the selected workspace');
  expect(run.mock.calls).toEqual([[['list','--changes','--json']]]);
});

test('retrieves native apply state and archives with the requested spec behavior',async()=>{
  await mkdir(join(root,'openspec/changes/archive/2026-01-01-demo'),{recursive:true});
  const run = vi.fn(async args=>{
    if (args[0]==='instructions') return JSON.stringify({changeName:'demo',state:'ready',
      instruction:'Implement the pending tasks',progress:{remaining:1}});
    if (args[0]==='status') return JSON.stringify({changeName:'demo',artifacts:[]});
    return JSON.stringify({archive:{change:'demo',archivedAs:'2026-01-01-demo',specsUpdated:false}});
  });
  const adapter = createOpenSpecAdapter(root,run);
  await expect(adapter.getApply('demo')).resolves.toMatchObject({state:'ready',progress:{remaining:1}});
  await expect(adapter.archive('demo',false)).resolves.toMatchObject({archivedAs:'2026-01-01-demo'});
  expect(run.mock.calls).toEqual([
    [['instructions','apply','--change','demo','--json']],
    [['status','--change','demo','--json']],
    [['archive','demo','--yes','--json','--skip-specs']],
  ]);
});

test('prepares fresh and partial workspaces concurrently, preserving existing files on retries',async()=>{
  const fresh = join(root,'fresh');
  await mkdir(fresh);
  await writeFile(join(fresh,'AGENTS.md'),'Keep me');
  const run = vi.fn(async (args,cwd)=>{
    const [command] = args;
    expect(cwd).not.toBe(fresh);
    if (command==='list') return JSON.stringify({root:{path:cwd},changes:[]});
    if (args.includes('--help')) return '--description --json --change --type --yes';
    expect(command).toBe('init');
    await mkdir(join(cwd,'openspec'));
    await writeFile(join(cwd,'openspec/config.yaml'),'schema: spec-driven\n');
  });
  const first = createOpenSpecAdapter(fresh,run);
  const second = createOpenSpecAdapter(fresh,run);
  const [results,concurrent] = await Promise.all([first.prepareEnvironment(),second.prepareEnvironment()]);
  expect(results).toEqual(concurrent);
  expect(results).toContain('Created openspec/changes/archive');
  expect(run.mock.calls.filter(([args])=>args[0]==='init')).toHaveLength(1);
  expect(await readFile(join(fresh,'AGENTS.md'),'utf8')).toBe('Keep me');
  expect(await first.prepareEnvironment()).toContain('Found openspec/config.yaml');

  await writeFile(join(root,'openspec/config.yml'),'schema: custom\n');
  await writeFile(join(root,'openspec/changes/demo/tasks.md'),'- [x] Keep me');
  expect(await createOpenSpecAdapter(root,run).prepareEnvironment()).toContain('Created openspec/specs');
  expect(await readFile(join(root,'openspec/config.yml'),'utf8')).toBe('schema: custom\n');
  expect(await readFile(join(root,'openspec/changes/demo/tasks.md'),'utf8')).toBe('- [x] Keep me');
  await expect(readFile(join(root,'openspec/config.yaml'))).rejects.toMatchObject({code:'ENOENT'});
});

test.each(['link','wrong type'])('preflights every scaffold path before writes for %s',async(kind)=>{
  const config = join(root,'openspec/config.yaml');
  if (kind==='link') await symlink(root,config,'junction');
  else await mkdir(config);
  const run = vi.fn();
  await expect(createOpenSpecAdapter(root,run).prepareEnvironment()).rejects.toThrow(/openspec\/config.yaml/);
  expect(run).not.toHaveBeenCalled();
  await expect(readFile(join(root,'openspec/specs'))).rejects.toMatchObject({code:'ENOENT'});
});

test('rejects missing and incompatible OpenSpec CLIs before changing the scaffold',async()=>{
  await expect(createOpenSpecAdapter(root,()=>Promise.reject(new Error('OpenSpec CLI was not found')))
    .prepareEnvironment()).rejects.toThrow('was not found');
  const run = async ([command])=>command==='list' ? '{"changes":[]}' : 'Usage: openspec new change';
  await expect(createOpenSpecAdapter(root,run).prepareEnvironment()).rejects.toThrow('Update OpenSpec');
  await expect(readFile(join(root,'openspec/config.yaml'))).rejects.toMatchObject({code:'ENOENT'});
});
