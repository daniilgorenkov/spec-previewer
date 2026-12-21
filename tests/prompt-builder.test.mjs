import { expect,test,vi } from 'vitest';
import { mkdtemp,mkdir,rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as architecture from '../src/architecture-host';
import { parseArchitectureDeclaration } from '../src/architecture-contract';
import snapshotModule from '../extension/workspace-snapshot.cjs';
import storageModule from '../extension/prompt-template.cjs';
import promptModule from '../extension/prompt-builder.cjs';
import agentModule from '../extension/agent-handoff.cjs';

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
    const proposal = {path:'openspec/changes/demo/proposal.md',text:'Model draft'};
    const artifacts = {save:vi.fn(),list:async()=>[proposal],open:async()=>proposal};
    const draftPlan = vi.fn(async ({onDraft})=>onDraft(proposal));
    const handle = promptModule.createPromptBuilder({
      draftPlan,artifacts,buildArchitectureContext,maxInput:MAX_PROMPT_INPUT,writeClipboard,
    });
    const input = {action:'generatePlan',change:'demo',request:'Add search',includeArchitecture:true,template:'Custom rules'};
    const [draft] = await handle(input,snapshot);
    const {architecture:options} = draftPlan.mock.calls[0][0];
    for (const text of ['Applied description','"parentId": "parent"','openspec/specs/example/spec.md',
      '"type": "reads_from"','removeModules']) expect(options.context).toContain(text);
    expect(options.context).not.toContain('Draft child');
    expect(options.template).toBe('Custom rules');
    await handle({action:'copyDraft',change:'demo',path:draft.path},snapshot);
    expect(writeClipboard).toHaveBeenCalledWith('Model draft');
    expect(artifacts.save).toHaveBeenCalledWith('demo',proposal);
    await handle({...input,includeArchitecture:false},snapshot);
    expect(draftPlan.mock.calls[1][0].architecture).toBeUndefined();
  } finally {
    await rm(root,{recursive:true,force:true});
  }
});

test('reports a missing or invalid applied architecture and describes the declaration format',()=>{
  expect(buildArchitectureContext()).toContain('no applied architecture declarations');
  expect(buildArchitectureContext(undefined,'Invalid declaration')).toContain('Invalid declaration');
  expect(buildArchitectureContext()).toContain('publishes_to');
});


test('cancels a stalled plan and lets the user retry',async()=>{
  const draftPlan = vi.fn(({signal,onProgress})=>new Promise((resolve,reject)=>{
    onProgress({phase:'drafting',files:['proposal.md'],completed:0});
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  }));
  const handle = promptModule.createPromptBuilder({draftPlan,artifacts:{list:async()=>[]},maxInput:MAX_PROMPT_INPUT});
  const input = {action:'generatePlan',requestId:1,change:'demo',request:'Add search',includeArchitecture:false};
  const progress = vi.fn();
  const running = handle(input,undefined,progress);
  const canceled = expect(running).rejects.toThrow('Plan generation canceled');
  await handle({action:'cancelPlan',requestId:1});
  await canceled;
  expect(progress).toHaveBeenCalledWith({phase:'drafting',files:['proposal.md'],completed:0});
  expect(draftPlan.mock.calls[0][0].signal.aborted).toBe(true);
  draftPlan.mockResolvedValueOnce([]);
  await expect(handle({...input,requestId:2})).resolves.toEqual([]);
});

test('enforces a total deadline even if an adapter never settles',async()=>{
  vi.useFakeTimers();
  try {
    const draftPlan = vi.fn(()=>new Promise(()=>{}));
    const handle = promptModule.createPromptBuilder({draftPlan,maxInput:MAX_PROMPT_INPUT,planTimeout:120000});
    const running = handle({action:'generatePlan',change:'demo',request:'Add search',includeArchitecture:false});
    const timeout = expect(running).rejects.toThrow('two-minute time limit');
    await vi.advanceTimersByTimeAsync(120000);
    await timeout;
    expect(draftPlan.mock.calls[0][0].signal.aborted).toBe(true);
  } finally { vi.useRealTimers(); }
});

test.each([
  ['codex','Codex','codexPath'],
  ['claude','Claude Code','claudeCodePath'],
  ['opencode','OpenCode','openCodePath'],
])('prepares tasks for %s and uses its executable override',async(provider,name,setting)=>{
  const {prepareAgentHandoff} = agentModule;
  const readSetting = vi.fn(()=>process.execPath);
  const options = {change:'sorting',provider,readSetting};
  const plan = await prepareAgentHandoff({...options,stage:'plan',request:'Improve layout',rules:'Preserve IDs'});
  expect(readSetting).toHaveBeenCalledWith(setting);
  expect(plan.name).toBe(name);
  expect(plan.program).toBe(process.execPath);
  expect(plan.task).toContain('openspec/changes/sorting');
  expect(plan.task).toContain('openspec status --change sorting --json');
  expect(plan.task).toContain('Improve layout');
  expect(plan.task).toContain('Preserve IDs');
  expect(plan.args).toEqual(provider==='codex' ? ['--',plan.task] : []);
  expect(JSON.stringify(plan.env)).not.toContain('Improve layout');
  const apply = await prepareAgentHandoff({...options,stage:'apply',rules:'Preserve IDs'});
  expect(apply.args).toEqual(provider==='codex' ? ['--',apply.task] : []);
  expect(apply.task).toContain('openspec/changes/sorting');
  expect(apply.task).toContain('openspec instructions apply --change sorting --json');
  expect(apply.task).toContain('Preserve IDs');
  expect(apply.task).toContain('Leave archiving and Git commits to the user');
  await expect(prepareAgentHandoff({...options,readSetting:()=> 'relative'})).rejects.toThrow('absolute executable path');
});

test('passes the entire Codex draft prompt as one argument and keeps long tasks available to copy',async()=>{
  const {prepareAgentHandoff} = agentModule;
  const request = 'First line with "quotes" and $HOME.\r\nSecond line with \u03bb and \u0060code\u0060.';
  const rules = 'Preserve stable IDs.\nKeep source ranges.';
  const options = {change:'draft-plan',provider:'codex',stage:'plan',readSetting:()=>process.execPath,rules};
  const session = await prepareAgentHandoff({...options,request});
  expect(session.args).toEqual(['--',session.task]);
  expect(session.task).toContain('## User request\n\n'+request+'\n\n');
  expect(session.task).toContain('## Architecture rules\n\n'+rules);

  const longRequest = '\u6f22'.repeat(32000);
  const longRules = '\u5b57'.repeat(32000);
  const oversized = await prepareAgentHandoff({...options,request:longRequest,rules:longRules});
  expect(oversized.args).toEqual([]);
  expect(oversized.task).toContain(longRequest);
  expect(oversized.task).toContain(longRules);
});

test('validates the selected change before handing off a README-only plan',async()=>{
  const getStatus = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Invalid OpenSpec change ID.'));
  const openAgent = vi.fn();
  const handle = promptModule.createPromptBuilder({adapter:{getStatus},openAgent,maxInput:MAX_PROMPT_INPUT});
  const action = {action:'draftWithAgent',provider:'codex',change:'sorting',request:'',includeArchitecture:false};
  await handle(action);
  expect(openAgent).toHaveBeenCalledWith({change:'sorting',provider:'codex',stage:'plan',request:'',rules:undefined,regenerate:false});
  await expect(handle({...action,change:'../sorting'})).rejects.toThrow('Invalid OpenSpec change ID');
  expect(openAgent).toHaveBeenCalledTimes(1);
});

test('regenerates a completed plan in place using the selected CLI and optional feedback',async()=>{
  const proposal = {path:'openspec/changes/demo/proposal.md',text:'# First draft'};
  const getStatus = vi.fn().mockResolvedValue({artifacts:[{id:'proposal',status:'done'}]});
  const list = vi.fn().mockResolvedValueOnce([proposal]).mockResolvedValueOnce([]);
  const openAgent = vi.fn(task=>agentModule.prepareAgentHandoff({...task,readSetting:()=>process.execPath}));
  const handle = promptModule.createPromptBuilder({adapter:{getStatus},artifacts:{list},openAgent,maxInput:MAX_PROMPT_INPUT});
  const message = {action:'draftWithAgent',provider:'codex',change:'demo',request:'Simplify the design.',
    includeArchitecture:true,template:'Preserve stable IDs.',regenerate:true};

  const session = await handle(message);
  expect(getStatus).toHaveBeenCalledWith('demo');
  expect(list).toHaveBeenCalledWith('demo');
  expect(session.args).toEqual(['--',session.task]);
  expect(session.task).toContain('Regenerate the existing OpenSpec plan for');
  expect(session.task).toContain('openspec/changes/demo');
  expect(session.task).toContain('Rework existing drafts even if OpenSpec marks them as done.');
  expect(session.task).toContain('Simplify the design.');
  expect(session.task).toContain('Preserve stable IDs.');
  await expect(handle(message)).rejects.toThrow('No existing plan files found');
  expect(openAgent).toHaveBeenCalledTimes(1);
});
