import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createRequire,Module} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const require = createRequire(import.meta.url);
const disposable = ()=>({dispose() {}});
const origin = 'http://workflow.test';
const name = 'first-change';
const changePath = 'openspec/changes/'+name;
const delta = changePath+'/specs/demo/spec.md';
const requirement = declaration=>`### Requirement: Review an example

The system SHALL review the example.

#### Scenario: An example is available

- **WHEN** requested
- **THEN** the example is reviewed
${declaration ? '\n```yaml architecture\nversion: 1\n'+declaration+'\n```\n' : ''}`;

export async function testPackagedWorkflow(browser) {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const root = await mkdtemp(join(tmpdir(),'spec-previewer-ide-workflow-'));
  const cli = process.env.SPEC_PREVIEWER_TEST_NATIVE_OPENSPEC;
  const settings = {openSpecPath:cli ?? '',vllmBaseUrl:'invalid-url',vllmModel:''};
  const terminals = [];
  const clipboard = [];
  const starts = [];
  let receive,openWorkspace,disposePanel;
  let beforeArchive, chooseArchive, confirmation;
  const git = (...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const archive = 'openspec/changes/archive';
  const panel = {
    onDidDispose:callback=>{disposePanel=callback;},
    webview:{
      asWebviewUri:uri=>uri,
      onDidReceiveMessage:callback=>{receive=callback;return disposable();},
      postMessage:message=>page.evaluate(payload=>window.postMessage(payload,'*'),message),
    },
  };
  const editor = {
    Uri:{joinPath:(base,...parts)=>base+'/'+parts.join('/')},
    ViewColumn:{Active:1},
    RelativePattern:class {},
    workspace:{
      isTrusted:false,
      workspaceFolders:[{name:'Workflow test',uri:{scheme:'file',fsPath:root}}],
      getConfiguration:()=>({get:key=>settings[key]}),
      createFileSystemWatcher:()=>({
        ...disposable(),onDidCreate:disposable,onDidChange:disposable,onDidDelete:disposable,
      }),
    },
    window:{
      createWebviewPanel:()=>panel,
      showWarningMessage:async (_message,options,...choices)=>{
        confirmation = options?.detail;
        if (beforeArchive) await beforeArchive();
        return chooseArchive ? chooseArchive(choices) : choices[0];
      },
      showErrorMessage:message=>{throw new Error(message);},
      createTerminal:options=>{terminals.push(options);return {show(){}};},
    },
    env:{clipboard:{writeText:async text=>{clipboard.push(text);}}},
    commands:{registerCommand:(_id,open)=>{openWorkspace=open;return disposable();}},
  };
  async function write(relative,text,mode) {
    await mkdir(join(root,relative,'..'),{recursive:true});
    await writeFile(join(root,relative),text,{mode});
  }

  // With a native executable supplied the same scenario also exercises the
  // installed CLI. The CI fixture implements the native responses this test uses.
  async function fixtureCli(cwd,args) {
    starts.push({cwd,args});
    if (args.includes('--help')) return '--description --json --change --type --yes';
    if (args[0]==='init') {
      await mkdir(join(cwd,'openspec'));
      await writeFile(join(cwd,'openspec/config.yaml'),'schema: spec-driven\n');
      return '';
    }
    const rootInfo = {path:cwd};
    if (args[0]==='list') {
      const changes = (await readdir(join(cwd,'openspec/changes'))).filter(id=>id!=='archive');
      return JSON.stringify({root:rootInfo,changes:changes.map(id=>({name:id}))});
    }
    if (args[0]==='new') {
      await write(changePath+'/README.md',args[3].slice('--description='.length));
      return JSON.stringify({root:rootInfo,change:{id:name}});
    }
    if (args[0]==='instructions') return JSON.stringify({
      root:rootInfo,changeName:name,state:'ready',instruction:'Implement the example.',progress:{remaining:1},
    });
    if (args[0]==='status') return JSON.stringify({
      root:rootInfo,changeName:name,artifacts:[{id:'specs',status:'done'}],
      artifactPaths:{specs:{existingOutputPaths:[join(cwd,delta)]}},
    });
    if (args[0]==='validate') return JSON.stringify({
      root:rootInfo,items:[{id:name,valid:true}],summary:{totals:{failed:0}},
    });
    if (args[0]==='archive') {
      if (!args.includes('--skip-specs')) {
        const body = await readFile(join(cwd,delta),'utf8');
        await mkdir(join(cwd,'openspec/specs/demo'),{recursive:true});
        await writeFile(join(cwd,'openspec/specs/demo/spec.md'),
          '# Demo\n\n## Purpose\n\nReview the example.\n\n'+body.replace('## ADDED Requirements','## Requirements'));
      }
      const date = new Date();
      const day = [date.getFullYear(),date.getMonth()+1,date.getDate()].map(part=>String(part).padStart(2,'0')).join('-');
      const archivedAs = day+'-'+name;
      await mkdir(join(cwd,archive),{recursive:true});
      await rename(join(cwd,changePath),join(cwd,archive,archivedAs));
      return JSON.stringify({root:rootInfo,archive:{change:name,archivedAs}});
    }
    throw new Error('Unexpected OpenSpec command '+args.join(' '));
  }

  const originalLoad = Module._load;
  try {
    Module._load = function(id,parent,...options) {
      if (id==='vscode') return editor;
      if (id==='./openspec-cli.cjs' && !cli) return {...originalLoad.call(this,id,parent,...options),
        runOpenSpec:fixtureCli,resolveOpenSpec:async()=>({}),
      };
      return originalLoad.call(this,id,parent,...options);
    };
    require('../extension/extension.cjs').activate({extensionUri:origin,subscriptions:[],globalState:{get(){}}});
  } finally { Module._load = originalLoad; }

  try {
    await openWorkspace();
    assert.equal(receive,undefined);
    assert.deepEqual(await readdir(root),[]);
    editor.workspace.isTrusted = true;
    await openWorkspace();
    await page.route(origin+'/**',async route=>{
      const path = new URL(route.request().url()).pathname;
      if (path==='/') return route.fulfill({contentType:'text/html',body:panel.webview.html});
      return route.fulfill({path:'extension'+path});
    });
    await page.exposeFunction('sendToHost',message=>receive(message));
    await page.addInitScript(()=>{window.acquireVsCodeApi=()=>({postMessage:m=>void window.sendToHost(m)});});
    await page.goto(origin+'/');
    const launcher = page.getByRole('button',{name:'Open Prompt Builder'});
    const overlay = page.locator('#prompt-panel');
    await launcher.waitFor();
    assert.equal(await page.getByRole('region',{name:'Architecture workspace'}).getByRole('button',{name:'Open Prompt Builder'}).count(),1);
    assert.equal(await overlay.isVisible(),false);
    assert.equal(await page.locator('.react-flow').count(),0);
    await launcher.click();
    await page.getByText('No active OpenSpec changes found in this workspace.').waitFor();
    const bounds = await overlay.boundingBox();
    const workspace = await page.locator('.ide-workbench').boundingBox();
    assert.ok(bounds.x>=workspace.x && bounds.x+bounds.width<=workspace.x+workspace.width);
    assert.ok(bounds.y>=workspace.y && bounds.y+bounds.height<=workspace.y+workspace.height);
    await page.getByRole('button',{name:'Close Prompt Builder'}).press('Escape');
    assert.ok(await launcher.evaluate(el=>el===document.activeElement));
    await launcher.click();
    assert.deepEqual(await readdir(root),[]);

    settings.openCodePath = join(root,'missing-opencode');
    await page.getByRole('button',{name:'Prepare Environment'}).click();
    const readiness = page.getByRole('status',{name:'Environment readiness'});
    await readiness.getByText('Created openspec/config.yaml').waitFor();
    await readiness.getByText(/Initialized Git repository/).waitFor();
    git('symbolic-ref','HEAD','refs/heads/workflow-test');
    git('config','user.name','Spec Previewer test');
    git('config','user.email','test@example.invalid');
    git('config','commit.gpgsign','false');
    git('config','core.hooksPath',join(root,'.git','hooks'));
    const excludes = join(root,'.git','test-global-ignore');
    await writeFile(excludes,'README.md\nspec.md\n*.local\n');
    git('config','core.excludesFile',excludes);
    await readiness.getByText(/OpenCode is unavailable/).waitFor();
    await readiness.getByText(/openspec-apply-change/).waitFor();
    await readiness.getByText(/Enter a vLLM base URL/).waitFor();
    await page.getByRole('button',{name:'Create Architecture',exact:true}).waitFor();

    await page.getByRole('button',{name:'New Change',exact:true}).click();
    await page.getByLabel('Change name').fill(name);
    await page.getByLabel('Your request').fill('Review the example.');
    await page.getByRole('button',{name:'Create Change',exact:true}).click();
    await page.getByText('Change created. Generate its plan when ready.').waitFor();
    assert.equal(await page.getByLabel('OpenSpec change').inputValue(),name);
    assert.match(await readFile(join(root,changePath,'README.md'),'utf8'),/Review the example/);
    await write(changePath+'/proposal.md','# Proposal\n\n## Why\n\nThe example needs review.\n\n## What Changes\n\n- Review the example.\n');
    await write(changePath+'/design.md','# Design\n');
    await write(changePath+'/tasks.md','## 1. Review\n\n- [ ] 1.1 Review the example.\n');
    await write(delta,'## ADDED Requirements\n\n'+requirement('affects: [missing]'));

    const verify = page.getByRole('button',{name:'Verify Architecture'});
    await verify.click();
    await page.getByRole('status',{name:'Architecture verification'}).getByText(/unknown module missing/).waitFor();
    for (const provider of ['API','Codex','Claude Code','OpenCode']) {
      await page.getByRole('button',{name:provider,exact:true}).click();
      await page.getByRole('button',{name:'Apply Change',exact:true}).click();
      await page.getByRole('alert').filter({hasText:'Architecture verification failed.'}).waitFor();
    }
    assert.equal(terminals.length,0);
    assert.equal(clipboard.length,0);

    const valid = '## ADDED Requirements\n\n'+requirement();
    await write(delta,valid);
    beforeArchive = ()=>write(delta,'## ADDED Requirements\n\n'+requirement('affects: [late-edit]'));
    await page.getByRole('button',{name:'Archive Change',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'unknown module late-edit'}).waitFor();
    assert.equal(await readFile(join(root,delta),'utf8').then(text=>text.includes('late-edit')),true);
    assert.deepEqual(await readdir(join(root,'openspec/specs')),[]);

    await write(delta,valid);
    await verify.click();
    await page.getByRole('status',{name:'Architecture verification'}).getByText('No architecture to verify.').waitFor();
    settings.codexPath = process.execPath;
    await page.getByRole('button',{name:'Codex',exact:true}).click();
    await page.getByRole('button',{name:'Apply Change',exact:true}).click();
    await page.getByText(/Apply task sent to Codex/).waitFor();
    assert.equal(terminals.length,1);
    assert.equal(terminals[0].cwd,root);
    assert.match(terminals[0].shellArgs.join(' '),/Implement the reviewed OpenSpec change `first-change`/);
    if (cli) {
      const current = 'openspec/specs/demo/spec.md';
      const original = requirement('modules: [{id: older, name: Older}]');
      const child = requirement('modules: [{id: child, name: Child, parentId: older}]')
        .replace('Review an example','Keep the child');
      const main = '# Demo\n\n## Purpose\n\nReview the example.\n\n## Requirements\n\n';
      await write(current,main+original);
      await write(delta,'## MODIFIED Requirements\n\n'+requirement('modules: [{id: replacement, name: Replacement}]'));
      await verify.click();
      await page.getByText('Architecture verification passed.').waitFor();
      assert.equal(await readFile(join(root,current),'utf8'),main+original);

      await write(current,main+original+'\n'+child);
      await write(delta,'## REMOVED Requirements\n\n### Requirement: Review an example\n');
      await verify.click();
      await page.getByRole('status',{name:'Architecture verification'}).getByText(/unknown parent older/).waitFor();

      await write(delta,'## RENAMED Requirements\n\n- FROM: `### Requirement: Review an example`\n'+
        '- TO: `### Requirement: Review a renamed example`\n');
      await verify.click();
      await page.getByText('Architecture verification passed.').waitFor();
    }
    assert.ok(starts.every(({cwd,args})=>args[0]!=='archive' || cwd!==root));
    if (cli) await rm(join(root,'openspec/specs/demo/spec.md'));
    await write(delta,valid);
    await write(changePath+'/hidden.local','exclude this');
    await write('unrelated.txt','keep staged');
    git('add','unrelated.txt');
    beforeArchive = undefined;
    const archiveButton = page.getByRole('button',{name:'Archive Change',exact:true});
    chooseArchive = ()=>undefined;
    await archiveButton.click();
    await page.getByText('Working…',{exact:true}).waitFor({state:'hidden'});
    assert.match(confirmation,/Commit subject "first-change" on branch "workflow-test"/);
    assert.match(confirmation,/Include ignored archive artifacts:.*README.md/);
    assert.match(confirmation,/ignored spec paths.*openspec\/specs\/demo\/spec.md/);
    assert.deepEqual(await readdir(join(root,archive)),[]);
    assert.equal(git('diff','--cached','--name-only'),'unrelated.txt');

    chooseArchive = choices=>choices[1];
    await write('.git/hooks/pre-commit','#!/bin/sh\necho simulated-hook-failure >&2\nexit 1\n',0o755);
    await archiveButton.click();
    const recovery = page.getByRole('alert').filter({hasText:'simulated-hook-failure'});
    await recovery.waitFor();
    const recoveryText = await recovery.textContent();
    assert.match(recoveryText,/was not confirmed/);
    assert.match(recoveryText,/Affected paths.*README.md/s);
    assert.match(recoveryText,/commit --only/);
    assert.deepEqual(await readdir(join(root,'openspec/specs/demo')).catch(error=>{
      if (error.code==='ENOENT') return [];
      throw error;
    }),[]);
    const [archivedAs] = await readdir(join(root,archive));
    assert.equal(await page.getByLabel('OpenSpec change').inputValue(),'');

    // Reset the disposable fixture to exercise a separate confirmed sync.
    git('rm','--cached','-rf','--',archive);
    await rename(join(root,archive,archivedAs),join(root,changePath));
    await rm(join(root,'.git/hooks/pre-commit'));
    await receive({type:'refresh'});
    await page.getByRole('button',{name:'Refresh Changes',exact:true}).click();
    await page.getByLabel('OpenSpec change').selectOption(name);
    chooseArchive = choices=>choices[0];
    await archiveButton.click();
    const success = page.getByText(/and committed [0-9a-f]+ on workflow-test/);
    await success.or(page.getByRole('alert')).first().waitFor();
    assert.equal(await success.isVisible(),true,await page.getByRole('alert').allTextContents());
    assert.equal(git('log','-1','--format=%s'),name);
    const files = git('ls-tree','-r','--name-only','HEAD').split('\n');
    assert.ok(files.includes(archive+'/'+archivedAs+'/README.md'));
    assert.ok(files.includes('openspec/specs/demo/spec.md'));
    assert.ok(files.every(file=>!file.endsWith('hidden.local')));
    assert.equal(git('diff','--cached','--name-only'),'unrelated.txt');
    console.log('PASS: Packaged IDE preparation, blocked apply and sync, archive cancellation, commit recovery, and scoped sync commit');
  } finally {
    disposePanel?.();
    await page.close();
    await rm(root,{recursive:true,force:true});
  }
}
