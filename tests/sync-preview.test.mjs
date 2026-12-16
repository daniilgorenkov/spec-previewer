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
  const preview = ()=>workspace.snapshotWorkspace(root,architecture,'chosen',{expectedDeltaPaths:[chosen],selectedOnly:true,
    projectSpecs:async files=>({'specs/demo/spec.md':files[relative.slice('openspec/'.length)]})});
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

test('validates surviving declarations together and separates unavailable projection from no declarations',async()=>{
  const root = await mkdtemp(join(tmpdir(),'spec-sync-'));
  const currentPath = 'specs/demo/spec.md';
  const deltaPath = 'changes/chosen/specs/demo/spec.md';
  const declaration = name=>'~~~yaml architecture\nversion: 1\nmodules: [{id: same, name: '+name+'}]\n~~~';
  const original = '### Requirement: Original\n\n'+declaration('Original');
  const extra = '### Requirement: Extra\n\n'+declaration('Updated');
  const baseline = '## Requirements\n\n'+original;
  const preview = projectSpecs=>workspace.snapshotWorkspace(root,architecture,'chosen',{projectSpecs});
  try {
    await mkdir(dirname(join(root,relative)),{recursive:true});
    await mkdir(dirname(join(root,'openspec',currentPath)),{recursive:true});
    await writeFile(join(root,'openspec',currentPath),baseline);
    await writeFile(join(root,relative),'## ADDED Requirements\n\n'+extra);
    const duplicate = await preview(async()=>({[currentPath]:baseline+'\n\n'+extra}));
    expect(duplicate.previewApplied).toBe(false);
    expect(()=>workspace.assertSyncPreview(duplicate)).toThrow('conflicting operations for same');
    expect((await preview()).previewStatus.kind).toBe('unavailable');

    await writeFile(join(root,relative),'## MODIFIED Requirements\n\n'+extra.replace('Extra','Original'));
    const modified = await preview(async files=>({
      [currentPath]:files[deltaPath].replace('MODIFIED Requirements','Requirements'),
    }));
    expect(modified.previewApplied).toBe(true);
    expect(modified.contract.modules).toMatchObject([{id:'same',name:'Updated',origin:'proposed',
      specs:[{path:'openspec/'+deltaPath}]}]);
    expect(modified.currentContract.modules).toMatchObject([{id:'same',name:'Original',origin:'declared'}]);

    await writeFile(join(root,relative),'## REMOVED Requirements\n\n### Requirement: Original');
    const removed = await preview(async()=>({[currentPath]:'## Requirements\n'}));
    expect(removed.previewApplied).toBe(true);
    expect(removed.contract).toBeUndefined();
    expect(removed.currentContract.modules).toHaveLength(1);
  } finally { await rm(root,{force:true,recursive:true}); }
});

test('rejects a surviving reference to a module removed from the projected specs',async()=>{
  const root = await mkdtemp(join(tmpdir(),'spec-sync-'));
  const currentPath = 'specs/demo/spec.md';
  const relatedPath = 'specs/related/spec.md';
  const surviving = '~~~yaml architecture\nversion: 1\naffects: [same]\n~~~';
  try {
    await mkdir(dirname(join(root,relative)),{recursive:true});
    await writeFile(join(root,relative),'## REMOVED Requirements\n\n### Requirement: Original');
    await mkdir(dirname(join(root,'openspec',currentPath)),{recursive:true});
    await writeFile(join(root,'openspec',currentPath),'~~~yaml architecture\nversion: 1\nmodules: [{id: same, name: Original}]\n~~~');
    await mkdir(dirname(join(root,'openspec',relatedPath)),{recursive:true});
    await writeFile(join(root,'openspec',relatedPath),surviving);
    const preview = await workspace.snapshotWorkspace(root,architecture,'chosen',{
      projectSpecs:async()=>({[currentPath]:'## Requirements', [relatedPath]:surviving}),
    });
    expect(()=>workspace.assertSyncPreview(preview)).toThrow('affects unknown module same');
    expect(preview.currentContract.modules).toHaveLength(1);
  } finally { await rm(root,{force:true,recursive:true}); }
});

test.runIf(process.env.SPEC_PREVIEWER_TEST_NATIVE_OPENSPEC==='1')(
  'matches a fresh read of a temporary project after native ADDED, MODIFIED, REMOVED and RENAMED operations',async()=>{
    const {default:cli} = await import('../extension/openspec-cli.cjs');
    const root = await mkdtemp(join(tmpdir(),'spec-native-sync-'));
    const currentPath = 'openspec/specs/demo/spec.md';
    const fence = yaml=>'~~~yaml architecture\nversion: 1\n'+yaml+'\n~~~\n';
    const requirement = (name,architectureText='')=>'### Requirement: '+name+
      '\nThe project SHALL support this workflow.\n\n#### Scenario: Example\n- **WHEN** a user starts the workflow\n'+
      '- **THEN** the system SHALL process it.\n\n'+architectureText;
    const original = '## Purpose\nThe capability provides test cases for the OpenSpec spec synchronization workflow.\n\n## Requirements\n\n'+
      requirement('Original',fence('modules: [{id: same, name: Original}]'))+'\n'+
      requirement('Retain',fence('modules: [{id: anchor, name: Anchor}]'))+'\n'+requirement('Plain');
    const preview = ()=>workspace.snapshotWorkspace(root,architecture,'chosen',{
      projectSpecs:(files,change)=>cli.projectOpenSpec(root,files,change),
    });
    const mapPath = path=>path.replace('openspec/changes/chosen/specs/','openspec/specs/');
    const surface = contract=>({
      modules:contract.modules.map(({id,name,specs})=>({id,name,paths:specs.map(({path})=>mapPath(path)).sort()})).sort((a,b)=>a.id.localeCompare(b.id)),
      relations:contract.relations.map(({id,source,target,type})=>({id,source,target,type})),
    });
    try {
      await mkdir(dirname(join(root,currentPath)),{recursive:true});
      await writeFile(join(root,currentPath),original);
      await mkdir(dirname(join(root,relative)),{recursive:true});
      await writeFile(join(root,relative),'## ADDED Requirements\n\n'+
        requirement('Extra',fence('modules: [{id: same, name: Duplicate}]')));
      const duplicate = await preview();
      expect(()=>workspace.assertSyncPreview(duplicate)).toThrow('conflicting operations for same');
      await writeFile(join(root,relative),'## MODIFIED Requirements\n\n'+requirement('Original',fence(
        'modules: [{id: same, name: Updated}]\nrelations: [{id: related, source: same, target: anchor, type: calls}]'))+
        '\n## REMOVED Requirements\n\n### Requirement: Plain\n\n## RENAMED Requirements\n\n'+
        '- FROM: `### Requirement: Retain`\n- TO: `### Requirement: Retained`\n\n'+
        '## ADDED Requirements\n\n'+requirement('Extra'));
      const projected = await preview();
      workspace.assertSyncPreview(projected);
      expect(projected.contract.modules.find(({id})=>id==='same').origin).toBe('proposed');
      await cli.createOpenSpecAdapter(root).archive('chosen',true);
      const synced = await workspace.snapshotWorkspace(root,architecture);
      expect(surface(projected.contract)).toEqual(surface(synced.contract));
      const text = synced.sources.get(currentPath).text;
      expect(text).toContain('### Requirement: Retained');
      expect(text).toContain('### Requirement: Extra');
      expect(text).not.toContain('### Requirement: Plain');
    } finally { await rm(root,{force:true,recursive:true}); }
  });
