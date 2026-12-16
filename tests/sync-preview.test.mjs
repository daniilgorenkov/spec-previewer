import {expect,test} from 'vitest';
import {mkdtemp,mkdir,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import * as architecture from '../src/architecture-host';
import workspace from '../extension/workspace-snapshot.cjs';

const relative = 'openspec/changes/chosen/specs/demo/spec.md';

test('Sync verification distinguishes incomplete input from a readable declaration-free delta',async()=>{
  const root = await mkdtemp(join(tmpdir(),'spec-sync-'));
  const chosen = join(root,relative);
  const other = join(root,'openspec/changes/broken/specs/demo/spec.md');
  const preview = ()=>workspace.snapshotWorkspace(root,architecture,'chosen',{expectedDeltaPaths:[chosen],selectedOnly:true});
  try {
    await mkdir(dirname(chosen),{recursive:true});
    await mkdir(dirname(other),{recursive:true});
    await writeFile(other,Buffer.alloc(2*1024*1024+1));
    await writeFile(chosen,Buffer.alloc(2*1024*1024+1));
    let state = await preview();
    expect(state.previewStatus).toMatchObject({kind:'incomplete',message:expect.stringContaining(relative)});
    expect(()=>workspace.assertSyncPreview(state)).toThrow(/limit/);
    await rm(chosen);
    await symlink(join(root,'missing.md'),chosen);
    state = await preview();
    expect(()=>workspace.assertSyncPreview(state)).toThrow(/symbolic link/i);
    await rm(chosen);
    await writeFile(chosen,'## ADDED Requirements\n\n### Requirement: Demo\nThe app SHALL show a demo.');
    state = await preview();
    expect(state.previewStatus.kind).toBe('no-declarations');
    expect(()=>workspace.assertSyncPreview(state)).not.toThrow();
    expect(state.diagnostics).toEqual([]);
  } finally { await rm(root,{force:true,recursive:true}); }
});
