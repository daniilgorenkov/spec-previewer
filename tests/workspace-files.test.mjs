import { afterEach, expect, test } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { parseArchitecture } from '../src/architecture-contract';

const require = createRequire(import.meta.url);
const {readWorkspaceFile,evidenceRange} = require('../extension/workspace-files.cjs');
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
  expect((await snapshotWorkspace(root,parseArchitecture)).files['specs/example/spec.md']).toBe('# Example');
  const manifestOnly = await workspace();
  await mkdir(join(manifestOnly,'architecture'));
  await writeFile(join(manifestOnly,'architecture/architecture.yaml'),valid);
  const snapshot = await snapshotWorkspace(manifestOnly,parseArchitecture);
  expect(snapshot.contract.version).toBe(1);
  expect(Object.keys(snapshot.files)).toEqual([]);
  await mkdir(join(root,'architecture'));
  await writeFile(join(root,'architecture/architecture.yaml'),'version: 99');
  expect(await snapshotWorkspace(root,parseArchitecture)).toEqual({manifestError:expect.stringContaining('unsupported version')});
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
