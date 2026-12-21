import { afterEach, expect, test } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import * as architecture from '../src/architecture-host';

const require = createRequire(import.meta.url);
const {readWorkspaceFile,writeNewWorkspaceFile,evidenceRange} = require('../extension/workspace-files.cjs');
const {snapshotWorkspace} = require('../extension/workspace-snapshot.cjs');
const roots = [];
async function workspace() {
  const root = await mkdtemp(join(tmpdir(),'spec-previewer-'));
  roots.push(root);
  return root;
}
afterEach(async()=>Promise.all(roots.splice(0).map(root=>rm(root,{recursive:true,force:true}))));
const valid = 'version: 1\nmodules: []\nrelations: []\n';

test('selects manifest-only, OpenSpec fallback and invalid manifest without fallback',async()=>{
  const root = await workspace();
  await mkdir(join(root,'openspec/specs/example'),{recursive:true});
  await writeFile(join(root,'openspec/specs/example/spec.md'),'# Example');
  expect((await snapshotWorkspace(root,architecture)).files['specs/example/spec.md']).toBe('# Example');
  const manifestOnly = await workspace();
  await mkdir(join(manifestOnly,'architecture'));
  await writeFile(join(manifestOnly,'architecture/architecture.yaml'),valid);
  const snapshot = await snapshotWorkspace(manifestOnly,architecture);
  expect(snapshot.contract.version).toBe(1);
  expect(Object.keys(snapshot.files)).toEqual([]);
  await mkdir(join(root,'architecture'));
  await writeFile(join(root,'architecture/architecture.yaml'),'version: 99');
  expect(await snapshotWorkspace(root,architecture)).toEqual({manifestError:expect.stringContaining('unsupported version')});
});

test('refreshes current and proposed graphs from saved specs without a manifest',async()=>{
  const root = await workspace();
  const currentPath = 'openspec/specs/example/spec.md';
  const deltaPath = 'openspec/changes/rename/specs/example/spec.md';
  await mkdir(join(root,'openspec/specs/example'),{recursive:true});
  await mkdir(join(root,'openspec/changes/rename/specs/example'),{recursive:true});
  const declaration = name => '~~~yaml architecture\nversion: 1\nmodules: [{id: a, name: '+name+'}]\n~~~';
  await writeFile(join(root,currentPath),declaration('Original'));
  await writeFile(join(root,deltaPath),declaration('Updated'));
  const baseline = await snapshotWorkspace(root,architecture);
  expect(baseline.architectureChanges).toEqual(['rename']);
  expect(baseline.contract.modules[0]).toMatchObject({name:'Original',origin:'declared'});
  expect(baseline.documents[currentPath].text).toBe(declaration('Original'));
  expect(baseline.evidence.has(JSON.stringify([currentPath,1,4]))).toBe(true);
  const preview = await snapshotWorkspace(root,architecture,'rename');
  expect(preview.previewApplied).toBe(true);
  expect(preview.contract.modules[0]).toMatchObject({name:'Updated',origin:'proposed'});
  await writeFile(join(root,deltaPath),'~~~yaml architecture\nversion: 99\n~~~');
  const rejected = await snapshotWorkspace(root,architecture,'rename');
  expect(rejected.previewApplied).toBe(false);
  expect(rejected.diagnostics).toEqual([expect.stringContaining(deltaPath+':1')]);
  expect(rejected.contract).toEqual(baseline.contract);
  await writeFile(join(root,currentPath),declaration('Updated'));
  await rm(join(root,deltaPath));
  const applied = await snapshotWorkspace(root,architecture,'rename');
  expect(applied.architectureChanges).toEqual([]);
  expect(applied.contract.modules[0]).toMatchObject({name:'Updated',origin:'declared'});
});

test('rejects traversal, directory symlinks, and oversize files',async()=>{
  const root = await workspace();
  const external = await workspace();
  await writeFile(join(external,'notes.md'),'# Outside');
  await symlink(external,join(root,'external'),'dir');
  await expect(readWorkspaceFile(root,'../notes.md')).rejects.toThrow('workspace-relative');
  await expect(readWorkspaceFile(root,'external/notes.md')).rejects.toThrow('Symbolic links');
  await symlink(join(external,'notes.md'),join(root,'notes.md'));
  await expect(readWorkspaceFile(root,'notes.md')).rejects.toThrow('Symbolic links');
  await writeFile(join(root,'large.md'),Buffer.alloc(2*1024*1024+1));
  await expect(readWorkspaceFile(root,'large.md')).rejects.toThrow('size limit');
  expect(evidenceRange('a\r\nb\r\n',2,2)).toEqual({start:3,end:6});
  expect(()=>evidenceRange('a\n',2,2)).toThrow('outside');
});

test('creates a new manifest exclusively inside the workspace',async()=>{
  const root = await workspace();
  const relative = 'architecture/architecture.yaml';
  await mkdir(join(root,'architecture'));
  const candidates = [valid,'replacement'];
  const attempts = await Promise.allSettled(candidates.map(text=>writeNewWorkspaceFile(root,relative,text)));
  expect(attempts.filter(result=>result.status==='fulfilled')).toHaveLength(1);
  expect(attempts.find(result=>result.status==='rejected').reason).toMatchObject({code:'EEXIST'});
  const contents = await readFile(join(root,relative),'utf8');
  expect(contents).toBe(candidates[attempts.findIndex(result=>result.status==='fulfilled')]);
  await expect(writeNewWorkspaceFile(root,relative,'overwrite')).rejects.toMatchObject({code:'EEXIST'});
  expect(await readFile(join(root,relative),'utf8')).toBe(contents);

  const aliased = await workspace();
  const outside = await workspace();
  await symlink(outside,join(aliased,'architecture'),'dir');
  await expect(writeNewWorkspaceFile(aliased,relative,valid)).rejects.toThrow('Symbolic links');
  await expect(readFile(join(outside,'architecture.yaml'),'utf8')).rejects.toMatchObject({code:'ENOENT'});
});
