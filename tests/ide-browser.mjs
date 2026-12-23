import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {testPackagedWorkflow} from './ide-workflow.mjs';
import {readFile,mkdir} from 'node:fs/promises';
const js=await readFile('extension/webview/app.js','utf8');
const css=await readFile('extension/webview/style.css','utf8');
const promptPanel=page=>page.locator('#prompt-panel');
const promptLauncher=page=>page.getByRole('button',{name:'Open Prompt Builder',exact:true});
const promptClose=page=>page.getByRole('button',{name:'Close Prompt Builder',exact:true});
const graphGeometry=page=>page.locator('.react-flow').evaluate(graph=>({
 bounds:graph.getBoundingClientRect().toJSON(),
 transform:graph.querySelector('.react-flow__viewport').style.transform,
}));
async function assertViewportControls(page,inspectorToggle) {
 const launcher=promptLauncher(page);
 const viewport=page.locator('.nested-canvas').filter({has:page.locator('.react-flow')});
 const controls=viewport.locator('.canvas-controls');
 await controls.getByRole('button',{name:'Open Prompt Builder'}).waitFor();
 assert.equal(await launcher.count(),1);
 const graph=await viewport.locator('.react-flow').boundingBox();
 const button=await launcher.boundingBox();
 assert.ok(Math.abs((await controls.boundingBox()).y-graph.y-8)<1);
 assert.ok(Math.abs(graph.x+graph.width-button.x-button.width-8)<1);
 if (inspectorToggle) {
  const toggle=await controls.getByRole('button',{name:/^(Hide|Show) inspector$/}).boundingBox();
  assert.ok(Math.abs(toggle.x+toggle.width+6-button.x)<1);
  assert.ok(Math.abs(toggle.y+toggle.height/2-button.y-button.height/2)<1);
 }
 return button;
}
async function assertInspectorOverlay(page,inspector) {
 const panel=promptPanel(page);
 await panel.waitFor();
 const actual=await panel.boundingBox();
 const expected=await inspector.boundingBox();
 for (const key of ['x','y','width','height']) assert.ok(Math.abs(actual[key]-expected[key])<1,key+' matches the inspector (panel '+actual[key]+', inspector '+expected[key]+')');
 assert.equal(await inspector.evaluate(el=>el.inert),true);
 assert.equal(await inspector.evaluate(el=>{
  const target=el.querySelector('button');
  target.focus();
  return el.contains(document.activeElement);
 }),false);
 assert.equal(await inspector.evaluate(el=>{
  const {x,y,width,height}=el.getBoundingClientRect();
  return el.contains(document.elementFromPoint(x+width/2,y+height/2));
 }),false);
}
const registrationPath='specs/registration/spec.md';
const scenarioTitle='Scenario: Duplicate email';
const scenarioRule='The system SHALL NOT create a second account for the existing email.';
const fixture=await readFile('examples/openspec/'+registrationPath,'utf8');
const registration=fixture.replace('### Requirement: Validate password',scenarioRule+'\n\n### Requirement: Validate password').replaceAll('\n','\r\n');
const deltaPath='changes/improve/specs/b/spec.md';
const modifiedStore='### Requirement: Store\n\nThe system SHALL store records.\n';
const files={
 'specs/a/spec.md':'# A\n\n### Requirement: Search\n\nSee [B](../b/spec.md).\n',
 'specs/b/spec.md':'# B\n\n### Requirement: Store\n\nSee [C](../c/spec.md).\n',
 'specs/c/spec.md':'# C\n',
 'specs/isolated/spec.md':'# Isolated\n',
 [registrationPath]:registration,
 [deltaPath]:'## MODIFIED Requirements\n\n'+modifiedStore,
 'changes/improve/specs/new/spec.md':'## ADDED Requirements\n\n### Requirement: Export\n',
 'changes/improve/tasks.md':'## 1. Tasks\n\n- [x] 1.1 Complete one task\n- [ ] 1.2 Complete another task\n',
 'changes/archive/2026-01-01-retired/specs/old/spec.md':'## ADDED Requirements\n\n### Requirement: Archived only\n',
};
const {default:architecture}=await import('../extension/generated/architecture-contract.cjs');
const {default:{createPromptBuilder}}=await import('../extension/prompt-builder.cjs');
const {default:{createPromptTemplateStorage}}=await import('../extension/prompt-template.cjs');
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const state=new Map();
 let clipboard='';
 const originalPlan={path:'openspec/changes/improve/proposal.md',text:'# vLLM proposal'};
 const filesSaved=[originalPlan,{path:'openspec/changes/discard/proposal.md',text:'# Discarded draft'}];
 let removeRequests=0;
 const {promise:planRelease,resolve:releasePlan}=Promise.withResolvers();
 const prompt=createPromptBuilder({
  adapter:{
   listChanges:async()=>['improve','discard'],
   getStatus:async change=>{assert.equal(change,'improve');},
   createChange:async (change,request)=>{
    assert.equal(request,'Describe the next feature.');
    return change;
   },
  },
  templates:createPromptTemplateStorage({
   get:key=>state.get(key),update:async(key,value)=>state.set(key,value),
  },architecture.DEFAULT_ARCHITECTURE_TEMPLATE,architecture.MAX_PROMPT_INPUT),
  buildArchitectureContext:architecture.buildArchitectureContext,
  maxInput:architecture.MAX_PROMPT_INPUT,writeClipboard:async text=>{clipboard=text;},
  checkConnection:async connection=>{
   assert.deepEqual(connection,{baseUrl:'http://10.81.6.40:7002/v1',model:'fixture-model',token:'fixture-token'});
   return {models:['fixture-model'],model:'fixture-model',available:true,local:true};
  },
  draftPlan:async ({change,request,connection,signal,onProgress,onDraft})=>{
   assert.equal(connection.model,'fixture-model');
   assert.equal(connection.token,'fixture-token');
   onProgress({phase:'drafting',files:['proposal.md'],completed:0});
   if (request==='Cancel this plan.') {
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
   }
   assert.equal(change,'add-next-feature');
   await planRelease;
   assert.equal(request,'Describe the next feature.');
   for (const name of ['design.md','architecture.md']) {
    await onDraft({path:'openspec/changes/'+change+'/'+name,text:'# '+name});
   }
  },
  artifacts:{
   save:async (change,draft)=>{assert.equal(change,'add-next-feature');filesSaved.push(draft);},
   list:async change=>filesSaved.filter(file=>file.path.includes('/'+change+'/')),
   open:async (_,path)=>filesSaved.find(file=>file.path===path),
  },
  openAgent:async ({change,provider,stage,request,regenerate})=>{
   assert.equal(change,'improve');
   assert.equal(provider,'codex');
   assert.equal(stage,'plan');
   assert.equal(request,regenerate?'Simplify the design.':'');
   if(regenerate) filesSaved[0]={path:originalPlan.path,text:'# Codex proposal'};
   return {message:'Drafting task sent to Codex. Follow its progress in the terminal.'};
  },
  applyChange:async ({change,template,provider,connection})=>{
   assert.equal(change,'add-next-feature');
   assert.match(template,/Follow Architecture Contract v1/);
   if (provider!=='api') {
    assert.ok(['claude','opencode','codex'].includes(provider));
    assert.equal(connection,undefined);
    return {message:provider==='codex'?'Apply task sent to Codex. Follow its progress in the terminal.':'Task copied for '+provider+'.'};
   }
   assert.equal(connection.model,'fixture-model');
   return {message:'OpenCode is applying '+change+'.'};
  },
  archiveChange:async change=>({change,message:'Archived '+change+'.'}),
  removeChange:async change=>{
   assert.equal(change,'discard');
   return ++removeRequests===1 ? {canceled:true} : {change,message:'Moved '+change+' to Trash.'};
  },
 });
 await page.exposeFunction('requestPrompt',async message=>{
  if(message.type==='cancelPlan') {
   await prompt({action:'cancelPlan',requestId:message.requestId});
   return null;
  }
  const reply={type:'promptResult',requestId:message.requestId,action:message.action};
  try {
   reply.value=await prompt(message,undefined,progress=>{
    void page.evaluate(payload=>window.postMessage(payload,'*'),{type:'planProgress',requestId:message.requestId,...progress});
   });
  }
  catch (error) {reply.error=error.message;}
  return reply;
 });
 await page.route('http://preview.test/**',async route=>{
  const url=route.request().url();
  if(url.endsWith('/app.js'))return route.fulfill({contentType:'text/javascript',body:js});
  if(url.endsWith('/style.css'))return route.fulfill({contentType:'text/css',body:css});
  return route.fulfill({contentType:'text/html',body:'<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-test\'; style-src \'self\' \'unsafe-inline\';"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" nonce="test" src="/app.js"></script>'});
 });
 await page.addInitScript(snapshot=>{
  window.sent=[];
  window.files=snapshot;
  let revision=0;
  window.acquireVsCodeApi=()=>({postMessage:m=>{
   window.sent.push(m);
   if(m.type==='ready'||m.type==='refresh')window.postMessage({
    type:'snapshot',files:window.files,revision:++revision,canCreateArchitecture:true,
   },'*');
   if(m.type==='createArchitecture') {
    window.postMessage({type:'snapshot',revision:++revision,files:window.files,
     contract:{version:1,modules:[],relations:[]},canCreateArchitecture:false},'*');
    window.postMessage({type:'createArchitectureResult'},'*');
   }
   if(m.type==='prompt'||m.type==='cancelPlan')void window.requestPrompt(m).then(reply=>{if(reply)window.postMessage(reply,'*');});
  }});
 },files);
 await page.goto('http://preview.test/');
 const nodes=page.locator('.react-flow__node');
 const fallbackInspector=page.locator('.nested-inspector');
 const fallbackNode=id=>nodes.and(page.locator('[data-id="'+id+'"]'));
 const backToArchitecture=page.getByRole('button',{name:'Back to architecture',exact:true});
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node').length===7);
 await assertViewportControls(page);
 assert.equal(await fallbackNode('pending:new').count(),1);
 assert.equal(await fallbackNode('change:2026-01-01-retired').count(),0);
 await fallbackNode('change:improve').click();
 await page.setViewportSize({width:360,height:720});
 await promptLauncher(page).click();
 await assertInspectorOverlay(page,fallbackInspector);
 await promptClose(page).click();
 await page.setViewportSize({width:1440,height:900});
 await fallbackInspector.getByRole('button',{name:'Open block',exact:true}).click();
 await fallbackInspector.getByText('1 / 2 tasks completed').waitFor();
 await backToArchitecture.click();
 await fallbackNode('change:improve').click();
 await fallbackInspector.getByRole('button',{name:'MODIFIED: Requirement: Store',exact:true}).click();
 await fallbackInspector.getByRole('heading',{name:'Requirement: Store',exact:true}).waitFor();
 await fallbackInspector.getByText('The system SHALL store records.',{exact:true}).first().waitFor();
 await fallbackInspector.getByRole('button',{name:'Open in editor',exact:true}).click();
 await page.waitForFunction(path=>window.sent.some(m=>m.type==='reveal'&&m.source.path===path),'openspec/'+deltaPath);
 const revealFor=path=>page.evaluate(path=>window.sent.findLast(m=>m.type==='reveal'&&m.source.path==='openspec/'+path),path);
 const deltaReveal=await revealFor(deltaPath);
 assert.equal(deltaReveal.revision,1);
 assert.equal(files[deltaPath].slice(deltaReveal.source.start,deltaReveal.source.end),modifiedStore);
 await backToArchitecture.click();
 await fallbackNode('change:improve').click();
 await fallbackInspector.getByRole('button',{name:'ADDED: Requirement: Export',exact:true}).click();
 await fallbackInspector.getByRole('heading',{name:'Requirement: Export',exact:true}).waitFor();
 await backToArchitecture.click();

 await fallbackNode('capability:registration').click();
 await fallbackInspector.getByRole('button',{name:'Open block',exact:true}).click();
 for(const name of ['Registration','Requirements','Requirement: Create account',scenarioTitle]) {
  await fallbackInspector.getByRole('button',{name,exact:true}).click();
 }
 await fallbackInspector.getByRole('heading',{name:'Scenario clauses',exact:true}).waitFor();
 await fallbackInspector.getByText('the system rejects the request',{exact:false}).first().waitFor();
 const scenarioStart=registration.indexOf('#### '+scenarioTitle);
 const scenarioEnd=registration.indexOf('### Requirement: Validate password');
 await fallbackInspector.getByText('Original source · '+registrationPath+':'+scenarioStart+'–'+scenarioEnd,{exact:true}).click();
 assert.equal(await fallbackInspector.locator('pre').textContent(),registration.slice(scenarioStart,scenarioEnd));
 await fallbackInspector.getByRole('button',{name:scenarioRule,exact:true}).click();
 await fallbackInspector.getByRole('heading',{name:scenarioRule,exact:true}).waitFor();
 await fallbackInspector.getByText('rule · prohibition',{exact:true}).waitFor();
 await fallbackInspector.getByRole('button',{name:'Open in editor',exact:true}).click();
 await page.waitForFunction(path=>window.sent.some(m=>m.type==='reveal'&&m.source.path===path),'openspec/'+registrationPath);
 const ruleReveal=await revealFor(registrationPath);
 assert.equal(ruleReveal.revision,1);
 assert.equal(ruleReveal.source.start,registration.indexOf(scenarioRule));
 assert.equal(registration.slice(ruleReveal.source.start,ruleReveal.source.end),scenarioRule);
 const breadcrumbs=page.getByRole('navigation',{name:'Specification breadcrumbs'});
 await breadcrumbs.getByRole('button',{name:scenarioTitle,exact:true}).click();
 await fallbackInspector.getByRole('heading',{name:scenarioTitle,exact:true}).waitFor();
 await breadcrumbs.getByRole('button',{name:'Requirement: Create account',exact:true}).click();
 await fallbackInspector.getByRole('heading',{name:'Requirement: Create account',exact:true}).waitFor();
 await backToArchitecture.click();
 await page.locator('.react-flow__node[data-id="capability:b"]').click();
 await page.getByRole('heading',{name:'b',exact:true}).waitFor();
 await mkdir('artifacts',{recursive:true});
 await page.screenshot({path:'artifacts/11-architecture-overlay.png'});
 const currentPosition=await page.locator('.react-flow__node[data-id="capability:b"]').evaluate(el=>el.style.transform);
 await page.getByLabel('Show changes').uncheck();
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node').length===5);
 assert.equal(await page.locator('.react-flow__node[data-id="capability:b"]').evaluate(el=>el.style.transform),currentPosition);
 await page.screenshot({path:'artifacts/12-architecture-baseline.png'});
 await page.getByRole('button',{name:'Open block',exact:true}).click();
 await page.getByRole('button',{name:'Back to architecture',exact:true}).waitFor();
 await page.getByRole('button',{name:'Open in editor',exact:true}).click();
 await page.waitForFunction(()=>window.sent.some(m=>m.type==='reveal'&&m.source.path==='openspec/specs/b/spec.md'));
 await fallbackInspector.getByRole('button',{name:'B',exact:true}).click();
 await fallbackInspector.getByRole('button',{name:'reference: c',exact:true}).click();
 await fallbackInspector.getByRole('heading',{name:'c',exact:true}).waitFor();
 await page.evaluate(()=>{window.files['specs/c/spec.md']='# C\n\nRefreshed specification.\n';});
 await page.getByRole('button',{name:'Refresh',exact:true}).click();
 await fallbackInspector.getByRole('heading',{name:'c',exact:true}).waitFor();
 await fallbackInspector.getByRole('button',{name:'C',exact:true}).click();
 await fallbackInspector.getByText('Refreshed specification.',{exact:true}).waitFor();
 await fallbackInspector.getByRole('button',{name:'Open in editor',exact:true}).click();
 await page.waitForFunction(()=>window.sent.some(m=>m.type==='reveal'&&m.revision===2&&m.source.path==='openspec/specs/c/spec.md'));
 const baseUrl=page.getByLabel('Base URL');
 const modelName=page.getByLabel('Model name');
 const token=page.getByLabel('API token');
 const checkConnection=page.getByRole('button',{name:'Check Connection'});
 const connectionStatus=page.getByRole('status').filter({hasText:'Server reachable. Model fixture-model is available.'});
 assert.equal(await page.getByRole('button',{name:'API',exact:true}).getAttribute('aria-pressed'),'true');
 for (const control of [baseUrl,modelName,token,checkConnection]) await control.waitFor();
 assert.equal(await page.locator('.workspace-connection summary').count(),0);
 await baseUrl.fill('http://10.81.6.40:7002/v1');
 await modelName.fill('fixture-model');
 await token.fill('fixture-token');
 await checkConnection.click();
 await connectionStatus.waitFor();
 const composer=page.getByRole('region',{name:'Prompt Builder'});
 const canvas=page.getByRole('region',{name:'Architecture workspace'});
 const launcher=promptLauncher(page);
 await assertViewportControls(page);
 await composer.waitFor({state:'hidden'});
 assert.equal(await promptPanel(page).getAttribute('hidden'),'');
 assert.equal(await launcher.getAttribute('aria-expanded'),'false');
 const selectedHeading=await fallbackInspector.locator('h2').textContent();
 const originalGraph=await graphGeometry(page);
 const workflowCalls=await page.evaluate(()=>window.sent.filter(m=>m.type==='prompt').length);
 await launcher.press('Enter');
 await assertInspectorOverlay(page,fallbackInspector);
 assert.equal(await launcher.getAttribute('aria-expanded'),'true');
 assert.ok(await promptClose(page).evaluate(el=>el===document.activeElement));
 assert.deepEqual(await graphGeometry(page),originalGraph);
 assert.equal(await page.evaluate(()=>window.sent.filter(m=>m.type==='prompt').length),workflowCalls);
 await page.getByLabel('OpenSpec change').selectOption('improve');
 await page.getByRole('button',{name:'Codex',exact:true}).click();
 for (const control of [baseUrl,modelName,token,checkConnection]) await control.waitFor({state:'detached'});
 await page.getByRole('button',{name:'Draft Plan',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Drafting task sent to Codex.'}).waitFor();
 const draft = page.getByRole('textbox',{name:'Plan draft',exact:true});
 await draft.waitFor();
 assert.equal(await draft.inputValue(),'# vLLM proposal');
 await page.getByLabel('Your request').fill('Simplify the design.');
 await page.getByRole('button',{name:'Regenerate Plan',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Drafting task sent to Codex.'}).waitFor();
 await page.getByRole('button',{name:'Refresh Plan Files'}).click();
 await page.waitForFunction(()=>document.querySelector('[aria-label="Plan draft"]')?.value==='# Codex proposal');
 assert.equal(await draft.inputValue(),'# Codex proposal');
 await page.getByRole('button',{name:'API',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Regenerate Plan',exact:true}).count(),0);
 for (const control of [baseUrl,modelName,token,checkConnection]) await control.waitFor();
 assert.equal(await baseUrl.inputValue(),'http://10.81.6.40:7002/v1');
 assert.equal(await modelName.inputValue(),'fixture-model');
 assert.equal(await token.inputValue(),'fixture-token');
 await connectionStatus.waitFor();
 await page.getByText('Architecture instruction template',{exact:true}).click();
 await page.getByLabel('Architecture rules').fill('Use custom architecture guidance.');
 await page.getByRole('button',{name:'Save Template'}).click();
 await page.getByRole('status').filter({hasText:'Architecture template saved.'}).waitFor();
 await page.getByLabel('Your request').fill('Cancel this plan.');
 await page.getByRole('button',{name:'Generate Plan'}).click();
 await page.getByRole('status').filter({hasText:'Drafting proposal.md'}).waitFor();
 const pendingGraph=await graphGeometry(page);
 await page.getByRole('button',{name:'Cancel Generation'}).press('Escape');
 await composer.waitFor({state:'hidden'});
 assert.ok(await launcher.evaluate(el=>el===document.activeElement));
 assert.equal(await fallbackInspector.locator('h2').textContent(),selectedHeading);
 assert.equal(await fallbackInspector.evaluate(el=>el.inert),false);
 assert.deepEqual(await graphGeometry(page),pendingGraph);
 await canvas.getByRole('button',{name:'Back to architecture',exact:true}).waitFor();
 await launcher.click();
 await composer.waitFor();
 assert.equal(await page.getByLabel('Your request').inputValue(),'Cancel this plan.');
 assert.equal(await page.getByLabel('OpenSpec change').inputValue(),'improve');
 await page.getByRole('status').filter({hasText:'Drafting proposal.md'}).waitFor();
 await page.getByRole('button',{name:'Cancel Generation'}).click();
 await page.getByRole('alert').getByText('Plan generation canceled.').waitFor();
 await page.getByRole('button',{name:'Reset to Default'}).click();
 await page.getByRole('status').filter({hasText:'Default architecture template restored.'}).waitFor();
 assert.match(await page.getByLabel('Architecture rules').inputValue(),/Follow Architecture Contract v1/);
 await page.getByRole('button',{name:'New Change',exact:true}).click();
 await page.getByLabel('Change name').fill('add-next-feature');
 await page.getByLabel('Your request').fill('Describe the next feature.');
 await page.getByRole('button',{name:'Create Change',exact:true}).click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('select')).some(select=>select.value==='add-next-feature'));
 await page.getByRole('button',{name:'Generate Plan'}).click();
 await page.getByRole('status').filter({hasText:'Drafting proposal.md'}).waitFor();
 await promptClose(page).click();
 assert.ok(await launcher.evaluate(el=>el===document.activeElement));
 releasePlan();
 await page.waitForFunction(()=>document.querySelector('#prompt-panel[hidden]')?.textContent.includes('Plan files ready for review.'));
 await launcher.click();
 await page.getByRole('status').filter({hasText:'Plan files ready for review.'}).waitFor();
 await page.getByLabel('Plan file').selectOption({label:'architecture.md'});
 assert.equal(await page.getByRole('textbox',{name:'Plan draft'}).inputValue(),'# architecture.md');
 await page.getByRole('button',{name:'Copy Draft'}).click();
 await page.getByRole('status').filter({hasText:'Draft copied.'}).waitFor();
 assert.equal(clipboard,'# architecture.md');
 assert.equal(filesSaved.filter(file=>file.path.includes('/add-next-feature/')).length,2);
 await page.getByRole('button',{name:'Open File in Editor'}).click();
 await page.waitForFunction(()=>window.sent.some(message=>message.type==='openPlanFile'&&message.path.endsWith('/architecture.md')));
 await page.getByRole('button',{name:'Apply Change'}).click();
 await page.getByRole('status').filter({hasText:'OpenCode is applying add-next-feature.'}).waitFor();
 for (const [provider,name] of [['claude','Claude Code'],['opencode','OpenCode'],['codex','Codex']]) {
  const button = page.getByRole('button',{name,exact:true});
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Apply Change',exact:true}).click();
  await page.getByRole('status').filter({hasText:provider==='codex'?'Apply task sent to Codex.':'Task copied for '+provider+'.'}).waitFor();
 }
 await page.getByRole('button',{name:'Archive Change'}).click();
 await page.getByRole('status').filter({hasText:'Archived add-next-feature.'}).waitFor();

 const trash=page.getByRole('button',{name:'Remove Change',exact:true});
 const changePicker=page.getByLabel('OpenSpec change');
 assert.ok(await trash.isDisabled());
 await changePicker.selectOption('discard');
 await page.waitForFunction(()=>document.querySelector('[aria-label="Plan draft"]')?.value==='# Discarded draft');
 await trash.click();
 await page.waitForFunction(()=>!document.querySelector('button[aria-label="Remove Change"]').disabled);
 assert.equal(await changePicker.inputValue(),'discard');
 assert.equal(await draft.inputValue(),'# Discarded draft');
 await trash.click();
 await page.getByRole('status').getByText('Moved discard to Trash.').waitFor();
 assert.equal(await changePicker.inputValue(),'');
 assert.equal(await changePicker.getByRole('option',{name:'discard',exact:true}).count(),0);
 assert.equal(await changePicker.getByRole('option',{name:'improve',exact:true}).count(),1);
 await draft.waitFor({state:'detached'});

 await canvas.getByRole('button',{name:'Back to architecture',exact:true}).waitFor();
 const createArchitecture=canvas.getByRole('button',{name:'Create Architecture',exact:true});
 await createArchitecture.click();
 await page.waitForFunction(()=>window.sent.some(message=>message.type==='createArchitecture'));
 await createArchitecture.waitFor({state:'detached'});
 console.log('PASS: Prompt Builder, generation, Codex handoff, apply, archive, and confirmed removal');
 assert.deepEqual(errors,[]);
 console.log('PASS: OpenSpec-only review, nested rules, exact source ranges, references and change deltas');
 await testPackagedWorkflow(browser);
}finally{await browser.close();}

const {snapshotWorkspace}=await import('../extension/workspace-snapshot.cjs');
const snapshot=await snapshotWorkspace(process.cwd(),architecture);
const changeId='spec-driven-architecture';
const proposal=await snapshotWorkspace(process.cwd(),architecture,changeId);
const view=({contract,files,documents,architectureChanges,previewChange,previewApplied},revision)=>
 ({contract,files,documents,architectureChanges,previewChange,previewApplied,revision});
const dogfood=view(snapshot,2);
const mappedChange='ide-review-fixture';
const unmappedChange='unmapped-review-fixture';
dogfood.files={...dogfood.files,
 ['changes/'+mappedChange+'/specs/markdown-preview/spec.md']:'## ADDED Requirements\n\n### Requirement: Inspect Markdown evidence\n',
 ['changes/'+unmappedChange+'/proposal.md']:'# Unmapped review fixture\n',
};
const proposed=view(proposal,6);
assert.ok(proposed.previewApplied,'Dogfooding proposal is available');
assert.ok(dogfood.contract,'Dogfooding contract is available');
const manifestBrowser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
try {
 const page=await manifestBrowser.newPage({viewport:{width:1600,height:1000}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('http://preview.test/**',async route=>{
  const url=route.request().url();
  if(url.endsWith('/app.js'))return route.fulfill({contentType:'text/javascript',body:js});
  if(url.endsWith('/style.css'))return route.fulfill({contentType:'text/css',body:css});
  return route.fulfill({contentType:'text/html',body:'<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-test\'; style-src \'self\' \'unsafe-inline\';"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" nonce="test" src="/app.js"></script>'});
 });
 const evidence=await readFile('src/parser.ts','utf8');
 await page.addInitScript(({dogfood,proposed,evidence})=>{
  window.sent=[];
  window.snapshot=dogfood;
  window.deliver=()=>window.postMessage({type:'snapshot',...window.snapshot},'*');
  window.acquireVsCodeApi=()=>({postMessage:m=>{
   window.sent.push(m);
   if(m.type==='ready'||m.type==='refresh') window.deliver();
   if(m.type==='previewArchitecture') {
    window.snapshot=m.change?proposed:dogfood;
    window.deliver();
   }
   if(m.type==='evidence') window.postMessage({type:'evidence',key:m.key,revision:m.revision,text:evidence.slice(0,1600)},'*');
  }});
 },{dogfood,proposed,evidence});
 await page.goto('http://preview.test/');
 const save=name=>page.screenshot({path:'artifacts/'+name+'.png'});
 const node=id=>page.locator('.react-flow__node[data-id="'+id+'"]');
 const inspector=page.locator('.nested-inspector');
 await node('markdown-parser').waitFor();
 const minimap=page.locator('.react-flow__minimap');
 await minimap.waitFor();
 await assertViewportControls(page,true);
 assert.equal(await page.getByRole('button',{name:'Minimap',exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Create Architecture',exact:true}).count(),0);
 const architectureView=page.getByLabel('Architecture view');
 await architectureView.selectOption(changeId);
 await page.getByRole('status').getByText('Proposed architecture · '+changeId).waitFor();
 await architectureView.selectOption('');
 await page.getByRole('status').getByText('Proposed architecture · '+changeId).waitFor({state:'detached'});

 await page.getByText('0 unresolved bindings').waitFor();
 const canvasEdges=page.locator('.react-flow__edge');
 assert.equal(await canvasEdges.count(),0);
 await page.getByLabel('Show all relationships').check();
 await canvasEdges.first().waitFor();
 const totalEdges=await canvasEdges.count();
 await page.getByLabel('Show all relationships').uncheck();
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__edge').length===0);
 await save('13-manifest-overview');
 await node('markdown-parser').click();
 await inspector.getByRole('heading',{name:'Markdown parser',exact:true}).waitFor();
 const manifestGraph=await graphGeometry(page);
 await promptLauncher(page).click();
 await assertInspectorOverlay(page,inspector);
 assert.deepEqual(await graphGeometry(page),manifestGraph);
 await promptClose(page).click();
 assert.equal(await inspector.getByRole('heading',{name:'Markdown parser',exact:true}).count(),1);
 assert.deepEqual(await graphGeometry(page),manifestGraph);
 const wideViewport=page.viewportSize();
 await page.setViewportSize({width:360,height:720});
 await assertViewportControls(page,true);
 await promptLauncher(page).click();
 await assertInspectorOverlay(page,inspector);
 const narrowPanel=await promptPanel(page).boundingBox();
 const narrowGraph=await page.locator('.react-flow').boundingBox();
 assert.ok(narrowPanel.y>=narrowGraph.y+narrowGraph.height-1);
 assert.ok(narrowPanel.x>=0 && narrowPanel.x+narrowPanel.width<=360 && narrowPanel.y+narrowPanel.height<=720);
 const scroller=promptPanel(page).locator('.prompt-builder');
 assert.ok(await scroller.evaluate(el=>{
  el.scrollTop=el.scrollHeight;
  return el.scrollTop>0 && el.scrollWidth===el.clientWidth;
 }));
 await promptClose(page).click();
 await page.setViewportSize(wideViewport);

 await canvasEdges.first().waitFor();
 assert.ok(await canvasEdges.count()<totalEdges);
 assert.ok(await canvasEdges.evaluateAll(edges=>edges.every(edge=>edge.getAttribute('aria-label')?.includes('Markdown parser'))));
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__edge-path').length===document.querySelectorAll('.react-flow__edge').length);
 const directEdges=await canvasEdges.count();
 const focusCoordinates=await node('markdown-parser').evaluate(el=>el.style.transform);
 const muted=page.locator('.react-flow__node.architecture-muted');
 assert.ok(await muted.count()>0,'Direct focus dims unrelated cards');
 await page.getByLabel('Neighborhood').selectOption('2');
 await page.waitForFunction(count=>document.querySelectorAll('.react-flow__edge').length>count,directEdges);
 assert.equal(await node('markdown-parser').evaluate(el=>el.style.transform),focusCoordinates);
 await page.getByLabel('Show all relationships').check();
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node.architecture-muted').length===0);
 assert.ok(await page.getByLabel('Neighborhood').isDisabled());
 await page.getByLabel('Show all relationships').uncheck();
 await page.getByLabel('Neighborhood').selectOption('1');
 await page.locator('.react-flow__minimap-node').first().waitFor();
 assert.equal(await page.locator('.react-flow__minimap-node').count(),await page.locator('.react-flow__node').count());
 const transform=()=>page.locator('.react-flow__viewport').evaluate(el=>el.style.transform);
 const beforeFocus=await transform();
 await page.getByRole('button',{name:'Fit focus',exact:true}).click();
 await page.waitForFunction(previous=>document.querySelector('.react-flow__viewport').style.transform!==previous,beforeFocus);
 await page.waitForTimeout(250);
 await save('21-architecture-minimap');
 const anchored=await assertViewportControls(page,true);
 const map=await minimap.boundingBox();
 const mapX=map.x+map.width/2;
 const mapY=map.y+map.height/2;
 const beforePan=await transform();
 await page.mouse.move(mapX,mapY);
 await page.mouse.down();
 await page.mouse.move(mapX+20,mapY+12,{steps:5});
 await page.mouse.up();
 await page.waitForFunction(previous=>document.querySelector('.react-flow__viewport').style.transform!==previous,beforePan);
 assert.deepEqual(await assertViewportControls(page,true),anchored);
 const scale=()=>page.locator('.react-flow__viewport').evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a);
 const beforeZoom=await scale();
 await page.mouse.wheel(0,-120);
 await page.waitForFunction(previous=>new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a!==previous,beforeZoom);
 assert.deepEqual(await assertViewportControls(page,true),anchored);
 await page.locator('.react-flow__controls-fitview').click();
 assert.equal(await page.locator('.react-flow__edge-text').count(),0);
 const incomingPath=canvasEdges.filter({has:page.locator('title').filter({hasText:'OpenSpec project model to Markdown parser'})}).locator('.react-flow__edge-path');
 assert.equal(await incomingPath.evaluate(path=>path.style.stroke),'rgb(246, 179, 107)');

 assert.ok(await page.evaluate(()=>{
  const cards=[...document.querySelectorAll('.react-flow__node-architecture')].map(card=>card.getBoundingClientRect());
  return [...document.querySelectorAll('.react-flow__edge-path')].every(path=>{
   const matrix=path.getScreenCTM();
   const values=[...path.getAttribute('d').matchAll(/[ML] (-?[\d.]+) (-?[\d.]+)/g)];
   if(!matrix||values.length<2)return false;
   const points=values.map(([,x,y])=>new DOMPoint(Number(x),Number(y)).matrixTransform(matrix));
   return points.slice(1).every((point,i)=>{
    const previous=points[i];
    return cards.every(card=>!(Math.min(previous.x,point.x)<card.right-3&&Math.max(previous.x,point.x)>card.left+3&&
     Math.min(previous.y,point.y)<card.bottom-3&&Math.max(previous.y,point.y)>card.top+3));
   });
  });
 }));

 await save('14-manifest-module');
 const binding=inspector.locator('summary').filter({hasText:'requirement-build-a-graph'});
 await binding.click();
 await inspector.getByRole('button',{name:'Open specification in editor'}).click();
 await page.waitForFunction(()=>window.sent.some(m=>m.type==='reveal'&&m.revision===2&&m.source.path==='openspec/specs/markdown-preview/spec.md'&&m.source.start>0));
 await save('15-specification-bindings');
 await inspector.getByRole('button',{name:'Explore requirements'}).click();
 await inspector.getByRole('button',{name:'Scenario: Heading and reference',exact:true}).waitFor();
 await assertViewportControls(page);
 await promptLauncher(page).press('Enter');
 await assertInspectorOverlay(page,inspector);
 await page.getByRole('button',{name:'Back to architecture'}).click();
 await node('markdown-parser').waitFor();
 await assertViewportControls(page,true);
 await assertInspectorOverlay(page,inspector);
 await promptClose(page).press('Escape');
 assert.ok(await promptLauncher(page).evaluate(el=>el===document.activeElement));
 await node('markdown-parser').click();
 await page.evaluate(()=>{window.snapshot={...window.snapshot,revision:3};window.deliver();});
 await inspector.getByRole('heading',{name:'Markdown parser',exact:true}).waitFor();
 await inspector.getByRole('button',{name:/OpenSpec project model → Markdown parser/}).click();
 await inspector.getByRole('button',{name:'Read evidence'}).first().click();
 await inspector.locator('pre').first().waitFor();
 await save('16-relationship-evidence');
 const coordinate=await node('markdown-parser').evaluate(el=>el.style.transform);
 await page.getByLabel('Show changes').uncheck();
 await node('change:'+mappedChange).waitFor({state:'detached'});
 assert.equal(await node('markdown-parser').evaluate(el=>el.style.transform),coordinate);
 await page.getByLabel('Show changes').check();
 await node('change:'+mappedChange).click();
 await inspector.getByRole('heading',{name:mappedChange,exact:true}).waitFor();
 const outgoingPath=canvasEdges.filter({has:page.locator('title').filter({hasText:'change:'+mappedChange+' to'})}).locator('.react-flow__edge-path').first();
 await outgoingPath.waitFor();
 assert.equal(await outgoingPath.evaluate(path=>path.style.stroke),'rgb(111, 221, 209)');

 await inspector.getByRole('button',{name:'ADDED: Requirement: Inspect Markdown evidence',exact:true}).first().click();
 await inspector.getByRole('heading',{name:'Requirement: Inspect Markdown evidence',exact:true}).waitFor();
 await page.getByRole('button',{name:'Back to architecture',exact:true}).click();
 await node('change:'+mappedChange).click();
 await save('17-manifest-changes');
 await node('change:'+unmappedChange).click();
 await inspector.getByText('Unmapped · No supported capability delta found.').waitFor();
 await node('workspace-files').waitFor({state:'detached'});
 const findModule=page.getByLabel('Find module');
 await findModule.fill('workspace-files');
 const matches=page.getByRole('navigation',{name:'Module search results'});
 await matches.getByRole('button',{name:/Workspace file access/}).click();
 await node('workspace-files').waitFor();
 await minimap.waitFor();
 await assertViewportControls(page,true);
 await inspector.getByRole('heading',{name:'Workspace file access',exact:true}).waitFor();
 await node('ide-host').getByText('Parent subsystem').waitFor();
 await node('ide-host').click();
 const centers=await Promise.all(['ide-host','workspace-files','workspace-snapshot','ide-webview'].map(async id=>{
  const bounds=await node(id).boundingBox();
  assert.ok(bounds);
  return bounds.x+bounds.width/2;
 }));
 assert.ok(centers.slice(1).some(x=>x<centers[0])&&centers.slice(1).some(x=>x>centers[0]));
 const twoWay = canvasEdges.filter({has:page.locator('path[marker-start][marker-end]')});
 await twoWay.waitFor();
 assert.equal(await twoWay.count(),1);
 const reciprocal = twoWay.locator('path[marker-start][marker-end]');
 assert.notEqual(await reciprocal.getAttribute('marker-start'),await reciprocal.getAttribute('marker-end'));

 await save('20-subsystem-overview');
 await page.getByLabel('Subsystem layout').selectOption('layered');
 await node('ide-host').getByText('Parent subsystem').waitFor();
 await inspector.getByRole('heading',{name:'VS Code workspace host',exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node').length>1);
 await twoWay.waitFor();
 await save('22-layered-subsystem');
 await page.getByLabel('Subsystem layout').selectOption('centered');
 await node('ide-host').getByText('Parent subsystem').waitFor();

 await page.evaluate(()=>{window.snapshot={revision:4,files:{},contract:{version:1,relations:[],modules:[
  {id:'root',name:'Architecture only',origin:'declared',specs:[],implementation:[],evidence:[]},
  {id:'subsystem',name:'Nested component',parentId:'root',origin:'declared',specs:[],implementation:[],evidence:[]},
 ]}};window.deliver();});
 await node('root').waitFor();
 await save('18-architecture-only');
 await node('root').click();
 await inspector.getByRole('button',{name:'Open subsystem',exact:true}).click();
 await node('subsystem').waitFor();
 await node('root').getByText('Parent subsystem').waitFor();
 assert.equal(await canvasEdges.count(),0);
 await page.getByRole('button',{name:'Hide inspector'}).click();
 await inspector.waitFor({state:'detached'});
 const showInspector=page.getByRole('button',{name:'Show inspector',exact:true});
 assert.equal(await showInspector.getAttribute('aria-expanded'),'false');
 assert.ok(await showInspector.evaluate(el=>el===document.activeElement));
 const hiddenInspectorGraph=await graphGeometry(page);
 await promptLauncher(page).click();
 const fallback=await promptPanel(page).boundingBox();
 const available=await page.locator('.ide-workbench').boundingBox();
 assert.ok(fallback.x>available.x && fallback.x+fallback.width<=available.x+available.width);
 assert.ok(fallback.y>=available.y && fallback.y+fallback.height<=available.y+available.height);
 assert.deepEqual(await graphGeometry(page),hiddenInspectorGraph);
 await promptClose(page).press('Escape');
 assert.ok(await promptLauncher(page).evaluate(el=>el===document.activeElement));
 assert.equal(await inspector.count(),0);
 assert.deepEqual(await graphGeometry(page),hiddenInspectorGraph);
 await showInspector.press('Enter');
 await inspector.getByRole('heading',{name:'Architecture only',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Hide inspector'}).getAttribute('aria-expanded'),'true');

 await page.evaluate(()=>{window.snapshot={revision:5,manifestError:'architecture/architecture.yaml — architecture.version: unsupported version'};window.deliver();});
 await page.getByRole('alert').getByText(/unsupported version/).waitFor();
 assert.equal(await page.locator('.react-flow__node').count(),0);
 await page.getByRole('region',{name:'Architecture workspace'}).getByRole('button',{name:'Open Prompt Builder'}).waitFor();
 await save('19-validation-diagnostics');
 assert.deepEqual(errors,[]);
 console.log('PASS: manifest dogfooding, bindings, relationships, evidence, refresh, deltas, and architecture-only diagnostics');
} finally { await manifestBrowser.close(); }
