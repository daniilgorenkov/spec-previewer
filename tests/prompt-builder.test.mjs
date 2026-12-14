import { expect,test,vi } from 'vitest';
import { mkdtemp,mkdir,rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as architecture from '../src/architecture-host';
import { parseArchitectureDeclaration } from '../src/architecture-contract';
import snapshotModule from '../extension/workspace-snapshot.cjs';
import storageModule from '../extension/prompt-template.cjs';
import promptModule from '../extension/prompt-builder.cjs';

const {buildArchitectureContext,composePrompt,DEFAULT_ARCHITECTURE_TEMPLATE,MAX_PROMPT_INPUT} = architecture;
const original = {
  instruction:'  Original text with whitespace.\n\n```\nArtifact requirements\n```\n',
  template:'  Native template\n', context:'  Native context\n',rules:['Line one\nLine two','Extra rule'],
  dependencies:[{path:'proposal.md',done:true}],taskNote:'native artifact metadata',
};

test('composes deterministically and preserves OpenSpec instructions and metadata',()=>{
  const options = {context:'Applied graph',template:'Project rules'};
  const prompt = composePrompt(original,'  User request\n',options);
  expect(prompt).toBe(composePrompt(original,'  User request\n',options));
  expect(prompt).toContain('follow the artifact requirement and report the conflict');
  for (const text of [original.instruction,original.template,original.context,...original.rules,
    'proposal.md','native artifact metadata','  User request\n','Applied graph','Project rules']) {
    expect(prompt).toContain(text);
  }
  const disabled = composePrompt(original,'  User request\n');
  expect(disabled).toContain(original.instruction);
  expect(disabled).toContain(original.context);
  expect(disabled).not.toMatch(/Applied graph|Project rules|Spec Previewer architecture rules/);
});

test('the default template example passes the real declaration parser',()=>{
  const yaml = DEFAULT_ARCHITECTURE_TEMPLATE.split('```yaml architecture\n')[1].split('\n```')[0];
  const result = parseArchitectureDeclaration(yaml,{path:'openspec/specs/search/spec.md'},'declared');
  expect(result.affects).toEqual(['storage']);
  expect(result.relations[0].type).toBe('reads_from');
});

test('persists custom templates across sessions and restores the default',async()=>{
  const data = new Map();
  const state = {get:key=>data.get(key),update:async(key,value)=>value===undefined?data.delete(key):data.set(key,value)};
  const open = ()=>storageModule.createPromptTemplateStorage(state,DEFAULT_ARCHITECTURE_TEMPLATE,MAX_PROMPT_INPUT);
  expect(open().read()).toBe(DEFAULT_ARCHITECTURE_TEMPLATE);
  await open().save('Custom rules');
  expect(open().read()).toBe('Custom rules');
  expect(await open().reset()).toBe(DEFAULT_ARCHITECTURE_TEMPLATE);
  expect(open().read()).toBe(DEFAULT_ARCHITECTURE_TEMPLATE);
});

test('uses applied declarations without a manifest even when a proposal is on the canvas',async()=>{
  const root = await mkdtemp(join(tmpdir(),'spec-previewer-prompt-'));
  try {
    await mkdir(join(root,'openspec/specs/example'),{recursive:true});
    await mkdir(join(root,'openspec/changes/demo/specs/example'),{recursive:true});
    await writeFile(join(root,'openspec/specs/example/spec.md'),`~~~yaml architecture
version: 1
modules: [{id: parent, name: Parent}, {id: child, name: Child, parentId: parent, description: Applied description}]
relations: [{id: reads, source: child, target: parent, type: reads_from}]
~~~`);
    await writeFile(join(root,'openspec/changes/demo/specs/example/spec.md'),
      '~~~yaml architecture\nversion: 1\nmodules: [{id: child, name: Draft child}]\n~~~');
    const snapshot = await snapshotModule.snapshotWorkspace(root,architecture,'demo');
    expect(snapshot.contract.modules.find(module=>module.id==='child').name).toBe('Draft child');
    const writeClipboard = vi.fn();
    const getInstructions = vi.fn(async()=>original);
    const handle = promptModule.createPromptBuilder({
      adapter:{getInstructions},composePrompt,buildArchitectureContext,maxInput:MAX_PROMPT_INPUT,writeClipboard,
      generateArtifact:async()=>({text:'Model draft',truncated:false}),
    });
    const input = {action:'generate',change:'demo',artifact:'specs',request:'Add search',includeArchitecture:true,template:'Custom rules'};
    const {prompt,response} = await handle(input,snapshot);
    expect(response).toBe('Model draft');
    for (const text of ['Applied description','"parentId": "parent"','openspec/specs/example/spec.md',
      '"type": "reads_from"','removeModules','Custom rules']) expect(prompt).toContain(text);
    expect(prompt).not.toContain('Draft child');
    await handle({action:'copy'},snapshot);
    expect(writeClipboard).toHaveBeenCalledWith(prompt);
    const {prompt:disabled} = await handle({...input,includeArchitecture:false},snapshot);
    expect(disabled).toContain(original.context);
    expect(disabled).not.toMatch(/Applied description|Custom rules/);
    expect(getInstructions).toHaveBeenCalledTimes(2);
  } finally {
    await rm(root,{recursive:true,force:true});
  }
});

test('reports a missing or invalid applied architecture and describes the declaration format',()=>{
  expect(buildArchitectureContext()).toContain('no applied architecture declarations');
  expect(buildArchitectureContext(undefined,'Invalid declaration')).toContain('Invalid declaration');
  expect(buildArchitectureContext()).toContain('publishes_to');
});
