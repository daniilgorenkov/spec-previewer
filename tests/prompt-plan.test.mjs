import {expect,test,vi} from 'vitest';
import {mkdtemp,mkdir,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import planModule from '../extension/prompt-plan.cjs';
import {composePrompt} from '../src/prompt-composer';

const {createPlanDrafter,artifactOrder,proposalCapabilities}=planModule;
const prefix='openspec/changes/demo/';
const proposal='## Why\n\nSearch is missing.\n\n## Capabilities\n\n### New Capabilities\n- `search`: Find documents\n\n### Modified Capabilities\n- `storage`: Support filters\n\n## Impact\n- Search and storage\n';

function nativeStatus() {
  return {
    applyRequires:['tasks'],
    artifacts:[
      {id:'tasks',status:'blocked',requires:['specs','design']},
      {id:'design',status:'blocked',requires:['proposal']},
      {id:'specs',status:'blocked',requires:['proposal']},
      {id:'proposal',status:'ready',requires:[]},
    ],
  };
}

function instructions(_,id) {
  return {instruction:'Native instruction for '+id,template:'Native template',
    dependencies:[],outputPath:id==='specs'?'specs/**/*.md':id+'.md'};
}
const architecture={context:'Current architecture context',template:'Architecture rules'};
const request={change:'demo',request:'Add search',architecture,connection:{model:'fixture'}};

test('drafts each capability in dependency order and adds a separate architecture document',async()=>{
  const root=await mkdtemp(join(tmpdir(),'spec-previewer-plan-'));
  try {
    const adapter={getStatus:vi.fn(async()=>nativeStatus()),getInstructions:vi.fn(instructions)};
    const generate=vi.fn(async prompt=>({text:prompt.includes('Draft target\n'+prefix+'proposal.md')?proposal:'# Draft'}));
    const files=await createPlanDrafter(root,adapter,generate,composePrompt)(request);
    expect(files.map(file=>file.path)).toEqual([
      'proposal.md','specs/search/spec.md','specs/storage/spec.md','design.md','tasks.md','architecture.md',
    ].map(file=>prefix+file));
    expect(adapter.getInstructions.mock.calls.map(([,id])=>id)).toEqual(['proposal','specs','design','tasks']);
    expect(generate.mock.calls.find(([prompt])=>prompt.includes('Draft target\n'+prefix+'specs/search/spec.md'))[0]).toContain(proposal.trim());
    expect(generate.mock.calls.some(([prompt])=>prompt.includes('do not duplicate them here'))).toBe(true);
    expect(generate.mock.calls.every(([,settings])=>settings.model==='fixture')).toBe(true);
    await expect(readFile(join(root,prefix,'proposal.md'))).rejects.toMatchObject({code:'ENOENT'});
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('reuses saved artifacts and fills a capability missing from an already populated specs directory',async()=>{
  const root=await mkdtemp(join(tmpdir(),'spec-previewer-plan-'));
  try {
    await mkdir(join(root,prefix,'specs/search'),{recursive:true});
    const proposalPath=join(root,prefix,'proposal.md');
    const specPath=join(root,prefix,'specs/search/spec.md');
    await writeFile(proposalPath,proposal);
    await writeFile(specPath,'# Existing spec');
    const status=nativeStatus();
    status.artifacts.find(artifact=>artifact.id==='proposal').status='done';
    status.artifacts.find(artifact=>artifact.id==='specs').status='done';
    status.artifactPaths={proposal:{existingOutputPaths:[proposalPath]},specs:{existingOutputPaths:[specPath]}};
    const generate=vi.fn(async()=>({text:'# Draft'}));
    const adapter={getStatus:async()=>status,getInstructions:vi.fn(instructions)};
    const files=await createPlanDrafter(root,adapter,generate,composePrompt)({...request,architecture:undefined});
    expect(files.map(file=>file.path)).toEqual(['specs/storage/spec.md','design.md','tasks.md'].map(file=>prefix+file));
    expect(generate.mock.calls.find(([prompt])=>prompt.includes('Draft target\n'+prefix+'specs/storage/spec.md'))[0]).toContain('# Existing spec');
    expect(await readFile(specPath,'utf8')).toBe('# Existing spec');
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('respects skipped specs and rejects cyclic status',async()=>{
  const status=nativeStatus();
  status.artifacts.find(artifact=>artifact.id==='specs').status='skipped';
  const adapter={getStatus:async()=>status,getInstructions:vi.fn(instructions)};
  const generate=vi.fn(async()=>({text:'# Draft'}));
  const files=await createPlanDrafter(tmpdir(),adapter,generate,composePrompt)({...request,architecture:undefined});
  expect(files.map(file=>file.path)).toEqual(['proposal.md','design.md','tasks.md'].map(file=>prefix+file));
  expect(artifactOrder(status).map(artifact=>artifact.id)).toEqual(['proposal','specs','design','tasks']);
  status.artifacts.at(-1).requires=['tasks'];
  expect(()=>artifactOrder(status)).toThrow('cycle');
  expect(proposalCapabilities('## Why\n- `ignored`: example')).toEqual([]);
});


test('drafts specs and design in parallel and waits for both before tasks',async()=>{
  const status=nativeStatus();
  const adapter={getStatus:async()=>status,getInstructions:vi.fn(instructions)};
  let started;
  const concurrent=new Promise(resolve=>{started=resolve;});
  let finishSpecs;
  const specifications=new Promise(resolve=>{finishSpecs=resolve;});
  const generate=vi.fn(async prompt=>{
    if (prompt.includes('Draft target\n'+prefix+'proposal.md')) {
      return {text:'## Capabilities\n- `search`: Find documents'};
    }
    if (prompt.includes('Draft target\n'+prefix+'specs/search/spec.md')) return specifications;
    if (prompt.includes('Draft target\n'+prefix+'design.md')) started();
    return {text:'# Draft'};
  });
  const result=createPlanDrafter(tmpdir(),adapter,generate,composePrompt)({...request,architecture:undefined});
  await concurrent;
  expect(generate.mock.calls.some(([prompt])=>prompt.includes('Draft target\n'+prefix+'tasks.md'))).toBe(false);
  finishSpecs({text:'# Spec draft'});
  expect((await result).at(-1).path).toBe(prefix+'tasks.md');
});
