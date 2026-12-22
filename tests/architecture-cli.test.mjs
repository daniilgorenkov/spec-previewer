import { expect,test } from 'vitest';
import { mkdir,mkdtemp,rm,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { checkArchitecture } from '../scripts/validate-architecture.mjs';

test('architecture command distinguishes structural errors, unresolved references, and unbound modules',async()=>{
  const root = await mkdtemp(join(tmpdir(),'spec-previewer-cli-'));
  try {
    await mkdir(join(root,'architecture'));
    const manifest = join(root,'architecture/architecture.yaml');
    const module = '  - {id: a, name: A, origin: declared, evidence: [], specs: [], implementation: []}\n';
    await writeFile(manifest,'version: 1\nmodules:\n'+module+'relations: []\n');
    expect(await checkArchitecture(root)).toMatchObject({structural:[],errors:[],coverage:{unbound:1}});
    await writeFile(manifest,'version: 1\nmodules:\n'+module.replace('specs: []','specs: [{format: markdown, path: absent.md}]')+'relations: []\n');
    expect(await checkArchitecture(root)).toMatchObject({structural:[],errors:[expect.stringContaining('absent.md')],unresolved:[expect.stringContaining('absent.md')]});
    await writeFile(manifest,'version: 0');
    expect(await checkArchitecture(root)).toMatchObject({structural:[expect.stringContaining('unsupported version')]});
  } finally { await rm(root,{recursive:true,force:true}); }
});

import architecture from '../extension/architecture-verifier.cjs';
import * as host from '../src/architecture-host.ts';

const requirement = (name, declaration) =>
  '### Requirement: '+name+'\n\nThe system SHALL verify the operation.\n\n'+
  '#### Scenario: Check the result\n\n- **WHEN** requested\n- **THEN** the system checks the result\n'+
  (declaration ? '\n```yaml architecture\nversion: 1\n'+declaration+'\n```\n' : '');
const mainSpec = content=>'# Demo specification\n\n## Purpose\n\nDocument this capability.\n\n## Requirements\n\n'+content;

test('checks selected and projected declarations and distinguishes pending implementation from invalid references',async()=>{
  const root = await mkdtemp(join(tmpdir(),'spec-previewer-verifier-'));
  const currentPath = 'specs/demo/spec.md';
  const deltaPath = 'changes/demo/specs/demo/spec.md';
  const write = async (path,text)=>{
    await mkdir(join(root,path,'..'),{recursive:true});
    await writeFile(join(root,path),text);
  };
  const existing = requirement('Original','modules: [{id: original, name: Original}]');
  let candidate;
  const adapter = {projectSpecs:async(change,files)=>{
    expect(change).toBe('demo');
    expect(Object.keys(files).some(path=>path.startsWith('changes/unrelated/'))).toBe(false);
    return {...files,[currentPath]:candidate};
  }};
  const verify = (phase='implementation')=>architecture.verifyArchitecture(root,host,{change:'demo',phase,adapter});
  const replacement = async declaration=>{
    const changed = requirement('Original',declaration);
    await write('openspec/'+deltaPath,'## MODIFIED Requirements\n\n'+changed);
    candidate = mainSpec(changed);
  };
  try {
    await write('openspec/'+currentPath,mainSpec(existing));
    await write('openspec/changes/unrelated/specs/demo/spec.md','```yaml architecture\ninvalid');
    await replacement('modules: [{id: newer, name: New, implementation: [{path: src/new.ts, kind: file}]}]');
    expect(await verify()).toMatchObject({status:'passed',declarationCount:1,
      diagnostics:[{severity:'pending',id:'newer',path:'src/new.ts'}]});
    expect(await verify('sync')).toMatchObject({status:'failed',diagnostics:[{severity:'error',path:'src/new.ts'}]});
    await mkdir(join(root,'src/new.ts'),{recursive:true});
    expect(await verify()).toMatchObject({status:'failed',diagnostics:[{severity:'error',message:expect.stringContaining('Expected file')}]});
    await rm(join(root,'src/new.ts'),{recursive:true});
    await write('src/new.ts','export {};\n');
    expect(await verify('sync')).toMatchObject({status:'passed',diagnostics:[]});
    candidate = mainSpec(requirement('Original'));
    expect(await verify()).toMatchObject({status:'failed',
      diagnostics:[{path:'openspec/'+deltaPath,message:expect.stringContaining('would omit this architecture fence')}]});

    await replacement('modules: [{id: newer, name: New, implementation: [{path: ../outside, kind: file}]}]');
    expect(await verify()).toMatchObject({status:'failed',diagnostics:[{severity:'error',path:'openspec/'+deltaPath}]});
    await replacement('affects: [original]');
    expect(await verify()).toMatchObject({status:'failed',diagnostics:[{message:expect.stringContaining('unknown module original')}]});
    await replacement('modules: [{id: newer, name: New}]\nremoveModules: [newer]');
    expect(await verify()).toMatchObject({status:'failed',diagnostics:[{message:expect.stringContaining('conflicting operations')}]});

    await write('openspec/'+currentPath,mainSpec(existing+'\n'+
      requirement('Surviving','modules: [{id: child, name: Child, parentId: original}]')));
    await write('openspec/'+deltaPath,'## REMOVED Requirements\n\n### Requirement: Original\n');
    candidate = mainSpec(requirement('Surviving','modules: [{id: child, name: Child, parentId: original}]'));
    expect(await verify()).toMatchObject({status:'failed',declarationCount:0,
      diagnostics:[{message:expect.stringContaining('unknown parent')}]});

    await write('openspec/'+currentPath,mainSpec(requirement('Original')));
    await write('architecture/architecture.yaml',`version: 1
modules:
  - id: original
    name: Original
    origin: declared
    implementation: [{path: missing.ts, kind: file}]
    evidence: [{path: src/new.ts, startLine: 3, endLine: 3}]
    specs: [{format: openspec, path: openspec/${currentPath}, anchor: missing}]
relations: []
`);
    const invalid = await verify();
    expect(invalid.status).toBe('failed');
    expect(invalid.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({severity:'error',phase:'current',path:'missing.ts'}),
      expect.objectContaining({severity:'error',phase:'current',message:expect.stringContaining('Markdown heading anchor does not exist')}),
      expect.objectContaining({severity:'error',phase:'current',message:expect.stringContaining('Evidence range is outside')}),
    ]));
  } finally { await rm(root,{recursive:true,force:true}); }
});
