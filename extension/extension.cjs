const vscode = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const architecture = require('./generated/architecture-contract.cjs');
const {manifestPath,snapshotWorkspace} = require('./workspace-snapshot.cjs');
const {relativePath,resolveWorkspacePath,readWorkspaceFile,writeNewWorkspaceFile,evidenceRange} = require('./workspace-files.cjs');

const {createOpenSpecAdapter,runOpenSpec} = require('./openspec-cli.cjs');
const {createPromptTemplateStorage} = require('./prompt-template.cjs');
const {createPromptBuilder} = require('./prompt-builder.cjs');
const {checkConnection,generateArtifact} = require('./vllm-client.cjs');
const {resolveVllmSettings} = require('./vllm-settings.cjs');
const {changeDirectory,createArtifactStore} = require('./prompt-artifact.cjs');
const {prepareApplySession} = require('./openspec-apply.cjs');
const {createPlanDrafter} = require('./prompt-plan.cjs');
const {prepareAgentHandoff} = require('./agent-handoff.cjs');

const applyTerminals = new Map();

async function open(context) {
  if (!vscode.workspace.isTrusted) return vscode.window.showWarningMessage('Spec Previewer requires a trusted workspace.');
  const folders = (vscode.workspace.workspaceFolders ?? []).filter(folder=>folder.uri.scheme==='file');
  if (!folders.length) return vscode.window.showInformationMessage('Open a local project folder first.');
  const folder = folders.length === 1 ? folders[0] : await vscode.window.showWorkspaceFolderPick();
  if (!folder || folder.uri.scheme !== 'file') return;
  const root = await fs.realpath(folder.uri.fsPath);
  function modelSettings(overrides) {
    const settings = vscode.workspace.getConfiguration('specPreviewer');
    return resolveVllmSettings(root,{
      baseUrl:settings.get('vllmBaseUrl'),
      model:settings.get('vllmModel').trim(),
      apiKey:process.env.VLLM_API_KEY,
    },overrides);
  }
  const readSetting = key=>vscode.workspace.getConfiguration('specPreviewer').get(key);
  const openSpecPath = ()=>readSetting('openSpecPath');
  const adapter = createOpenSpecAdapter(root,args=>runOpenSpec(root,args,openSpecPath()));
  const artifacts = createArtifactStore(root);

  async function openAgent(task) {
    const session = await prepareAgentHandoff({...task,readSetting,openSpecPath:openSpecPath()});
    if (!session.args.length) await vscode.env.clipboard.writeText(session.task);
    const terminal = vscode.window.createTerminal({
      name:session.name+' · '+task.change,cwd:root,shellPath:session.program,shellArgs:session.args,env:session.env,
    });
    terminal.show();
    return {message:session.args.length
      ? (task.stage==='apply' ? 'Apply' : 'Drafting')+' task sent to Codex. Follow its progress in the terminal.'
      : 'Task copied. Paste and submit it in the '+session.name+' terminal.'};
  }

  async function applyChange({change,connection,template,provider='api'}) {
    const instructions = await adapter.getApply(change);
    if (instructions.state==='blocked') {
      const missing = instructions.missingArtifacts?.join(', ');
      throw new Error('OpenSpec apply is blocked.'+(missing?' Missing artifacts: '+missing+'.':' '+instructions.instruction));
    }
    if (instructions.state==='all_done') return {message:'All OpenSpec tasks are complete. The change can be archived.'};
    const rules = typeof template==='string' && template.trim() && template.length<=architecture.MAX_PROMPT_INPUT
      ? template : architecture.DEFAULT_ARCHITECTURE_TEMPLATE;
    if (provider!=='api') return openAgent({change,provider,stage:'apply',rules});
    const key = JSON.stringify([root,change]);
    const existing = applyTerminals.get(key);
    if (existing) {
      existing.show();
      return {message:'Opened the running OpenCode session for '+change+'.'};
    }
    const session = await prepareApplySession(root,{
      change,instructions,rules,settings:await modelSettings(connection),openSpecPath:openSpecPath(),readSetting,
    });
    try {
      const terminal = vscode.window.createTerminal({
        name:'OpenSpec Apply · '+change,cwd:root,shellPath:session.program,shellArgs:session.args,env:session.env,
      });
      applyTerminals.set(key,terminal);
      const closed = vscode.window.onDidCloseTerminal(async closedTerminal=>{
        if (closedTerminal!==terminal) return;
        closed.dispose();
        applyTerminals.delete(key);
        await fs.rm(session.configuration,{force:true,recursive:true}).catch(()=>{});
      });
      terminal.show();
    } catch (error) {
      await fs.rm(session.configuration,{force:true,recursive:true}).catch(()=>{});
      throw error;
    }
    return {message:'OpenCode is applying '+change+'. Follow its progress in the terminal.'};
  }

  async function archiveChange(change) {
    const status = await adapter.getStatus(change);
    const apply = await adapter.getApply(change);
    const incomplete = status.artifacts.filter(artifact=>!['done','skipped'].includes(artifact.status)).map(artifact=>artifact.id);
    const remaining = apply.progress?.remaining ?? 0;
    const notes = [];
    if (incomplete.length) notes.push('Incomplete artifacts: '+incomplete.join(', ')+'.');
    if (remaining) notes.push(remaining+' incomplete task'+(remaining===1?'':'s')+'.');
    if (apply.state!=='all_done' && applyTerminals.has(JSON.stringify([root,change]))) {
      notes.push('An OpenCode apply session is still open. Finish or stop it before confirming.');
    }
    const hasSpecs = !!status.artifactPaths?.specs?.existingOutputPaths?.length;
    const sync = 'Sync Specs and Archive';
    const without = hasSpecs ? 'Archive Without Sync' : 'Archive Change';
    const chosen = await vscode.window.showWarningMessage('Archive OpenSpec change '+change+'?',{
      modal:true,detail:[...notes,
        hasSpecs ? 'Sync applies the delta specs to the current specs. The change directory will move to the archive.'
          : 'The change directory will move to the archive.',
      ].join(' '),
    },...(hasSpecs?[sync,without]:[without]));
    if (!chosen) return {canceled:true};
    const syncSpecs = chosen===sync;
    if (syncSpecs) {
      const preview = await snapshotWorkspace(root,architecture,change);
      if (preview.manifestError || (preview.architectureChanges?.includes(change) && !preview.previewApplied)) {
        throw new Error(preview.manifestError || preview.diagnostics?.join('\n') || 'The proposed architecture is invalid.');
      }
    }
    const result = await adapter.archive(change,syncSpecs);
    const specs = syncSpecs ? result.specsUpdated ? ' Current specs updated.' : ' No current spec updates were reported.' : '';
    return {change,message:'Archived '+change+' to openspec/changes/archive/'+result.archivedAs+'.'+specs};
  }

  async function removeChange(change) {
    const relative = changeDirectory(change);
    const location = await resolveWorkspacePath(root,relative,'directory');
    if (path.basename(location)!==change || change.toLowerCase()==='archive') {
      throw new Error('Invalid OpenSpec change ID.');
    }
    const original = await fs.stat(location);
    const move = 'Move to Trash';
    const chosen = await vscode.window.showWarningMessage('Remove OpenSpec change '+change+'?',{
      modal:true,detail:'The folder '+relative+' and its contents will move to the system Trash.',
    },move);
    if (chosen!==move || !vscode.workspace.isTrusted) return {canceled:true};

    const verified = await resolveWorkspacePath(root,relative,'directory');
    const currentFolder = await fs.stat(verified);
    if (verified!==location || currentFolder.dev!==original.dev || currentFolder.ino!==original.ino) {
      throw new Error('The change folder was replaced. Refresh Changes and try again.');
    }
    await vscode.workspace.fs.delete(vscode.Uri.file(verified),{recursive:true,useTrash:true});
    if (previewChange===change) previewChange = undefined;
    return {change,message:'Moved '+change+' to Trash.'};
  }

  const generate = async (text,overrides,signal)=>generateArtifact(text,{...await modelSettings(overrides),signal});
  const prompt = createPromptBuilder({
    adapter,
    draftPlan:createPlanDrafter(root,adapter,generate,architecture.composePrompt),
    templates:createPromptTemplateStorage(context.globalState,architecture.DEFAULT_ARCHITECTURE_TEMPLATE,architecture.MAX_PROMPT_INPUT),
    buildArchitectureContext:architecture.buildArchitectureContext,
    maxInput:architecture.MAX_PROMPT_INPUT,
    writeClipboard:text=>vscode.env.clipboard.writeText(text),
    artifacts,applyChange,archiveChange,removeChange,openAgent,
    checkConnection:async overrides=>checkConnection(await modelSettings(overrides)),
  });
  const assets = vscode.Uri.joinPath(context.extensionUri,'webview');
  const panel = vscode.window.createWebviewPanel('specPreviewer','Spec Previewer · '+folder.name,vscode.ViewColumn.Active,{enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[assets]});
  const nonce = crypto.randomBytes(24).toString('base64');
  const js = panel.webview.asWebviewUri(vscode.Uri.joinPath(assets,'app.js'));
  const css = panel.webview.asWebviewUri(vscode.Uri.joinPath(assets,'style.css'));
  let current, revision = 0, generation = 0, timer, disposed = false;
  let previewChange;
  const subscriptions = [];

  async function refresh() {
    const request = ++generation;
    try {
      const snapshot = await snapshotWorkspace(root,architecture,previewChange);
      if (disposed || request !== generation) return;
      current = snapshot;
      revision++;
      const {sources,evidence,currentContract,...view} = snapshot;
      const canCreateArchitecture = !currentContract && !view.manifestError;
      await panel.webview.postMessage({type:'snapshot',...view,revision,canCreateArchitecture});
    } catch (error) {
      if (disposed || request !== generation) return;
      current = undefined;
      await panel.webview.postMessage({type:'error',message:error.message});
    }
  }

  function queue() {
    clearTimeout(timer);
    timer = setTimeout(()=>void refresh(),250);
  }
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder,'**/*'));
  function changed(uri) {
    const relative = path.relative(folder.uri.fsPath,uri.fsPath).split(path.sep).join('/');
    if (relative === manifestPath || /^openspec\/.*\.md$/.test(relative) ||
        current?.documents && Object.hasOwn(current.documents,relative)) queue();
  }
  subscriptions.push(watcher, watcher.onDidCreate(changed), watcher.onDidChange(changed), watcher.onDidDelete(changed));
  subscriptions.push(panel.webview.onDidReceiveMessage(async message => {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ready' || message.type === 'refresh') { await refresh(); return; }
    if (message.type === 'createArchitecture' && vscode.workspace.isTrusted) {
      try {
        const snapshot = await snapshotWorkspace(root,architecture);
        if (snapshot.manifestError) throw new Error(snapshot.manifestError);
        if (snapshot.currentContract) throw new Error('This project already has current architecture.');
        await fs.mkdir(path.join(root,path.dirname(manifestPath)),{recursive:true});
        const starter = '# Add reviewed modules and explicit relationships below.\n'+
          architecture.serializeArchitecture({version:1,modules:[],relations:[]});
        const location = await writeNewWorkspaceFile(root,manifestPath,starter);
        await refresh();
        await vscode.window.showTextDocument(vscode.Uri.file(location),{viewColumn:vscode.ViewColumn.Beside});
        if (!disposed) await panel.webview.postMessage({type:'createArchitectureResult'});
      } catch (error) {
        if (!disposed) await panel.webview.postMessage({type:'createArchitectureResult',error:error.message});
      }
      return;
    }
    if (message.type === 'openPlanFile' && vscode.workspace.isTrusted) {
      try {
        const {location} = await artifacts.open(message.change,message.path);
        const document = await vscode.workspace.openTextDocument(vscode.Uri.file(location));
        await vscode.window.showTextDocument(document,{viewColumn:vscode.ViewColumn.Beside,preserveFocus:true});
      } catch (error) { vscode.window.showWarningMessage(error.message); }
      return;
    }
    if (message.type === 'cancelPlan' && Number.isSafeInteger(message.requestId)) {
      await prompt({action:'cancelPlan',requestId:message.requestId});
      return;
    }
    if (message.type === 'prompt' && Number.isSafeInteger(message.requestId)) {
      if (!vscode.workspace.isTrusted) return;
      const reply = {type:'promptResult',requestId:message.requestId,action:message.action};
      try {
        reply.value = await prompt(message,current,progress=>{
          if (!disposed) void panel.webview.postMessage({type:'planProgress',requestId:message.requestId,...progress});
        });
      }
      catch (error) { reply.error = error.message; }
      if (!disposed) {
        await panel.webview.postMessage(reply);
        if (['createChange','generatePlan','archiveChange'].includes(message.action) ||
            (message.action==='removeChange' && reply.value?.change)) await refresh();
      }
      return;
    }
    if (message.type === 'previewArchitecture' && typeof message.change === 'string') {
      previewChange = message.change || undefined;
      await refresh();
      return;
    }
    if (!current || message.revision !== revision) return;
    const snapshot = current;
    const requestedRevision = revision;
    try {
      if (message.type === 'evidence') {
        const ref = message.ref;
        if (!ref || !snapshot.evidence?.has(JSON.stringify([ref.path,ref.startLine,ref.endLine]))) return;
        const {text} = await readWorkspaceFile(root,ref.path);
        const range = evidenceRange(text,ref.startLine,ref.endLine);
        if (snapshot === current) await panel.webview.postMessage({type:'evidence',key:message.key,revision:requestedRevision,text:text.slice(range.start,range.end).slice(0,16000)});
      } else if (message.type === 'reveal' || message.type === 'revealEvidence') {
        const {source} = message;
        if (!source) return;
        const relative = relativePath(source.path);
        let range = source;
        let expected;
        if (message.type === 'revealEvidence') {
          if (!snapshot.evidence?.has(JSON.stringify([source.path,source.startLine,source.endLine]))) return;
        } else {
          const loaded = snapshot.sources?.get(relative);
          if (!loaded || !Number.isSafeInteger(source.start) || !Number.isSafeInteger(source.end) ||
              source.start < 0 || source.end < source.start || source.end > loaded.text.length) return;
          expected = loaded.text;
        }
        const {text,location} = await readWorkspaceFile(root,relative);
        if (message.type === 'revealEvidence') range = evidenceRange(text,source.startLine,source.endLine);
        if (snapshot !== current) return;
        if (expected !== undefined && text !== expected) throw new Error('Source changed. Refresh Spec Previewer before revealing.');
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(location));
        if (doc.getText() !== text) throw new Error('Source changed. Save it and refresh Spec Previewer before revealing.');
        if (snapshot !== current) return;
        const editor = await vscode.window.showTextDocument(doc,{viewColumn:vscode.ViewColumn.Beside,preserveFocus:true});
        const selection = new vscode.Range(doc.positionAt(range.start),doc.positionAt(range.end));
        editor.selection = new vscode.Selection(selection.start,selection.end);
        editor.revealRange(selection,vscode.TextEditorRevealType.InCenter);
      }
    } catch (error) {
      if (message.type === 'evidence' && snapshot === current) {
        await panel.webview.postMessage({type:'evidence',key:message.key,revision:requestedRevision,error:error.message});
      } else vscode.window.showWarningMessage(error.message);
    }
  }));
  panel.onDidDispose(()=>{disposed=true;void prompt({action:'cancelPlan'});clearTimeout(timer);for(const d of subscriptions)d.dispose();});
  panel.webview.html='<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src '+panel.webview.cspSource+' \'unsafe-inline\'; script-src \'nonce-'+nonce+'\';"><link rel="stylesheet" href="'+css+'"></head><body><div id="root"></div><script type="module" nonce="'+nonce+'" src="'+js+'"></script></body></html>';
}

function activate(context) {
  context.subscriptions.push(vscode.commands.registerCommand('specPreviewer.open',()=>open(context).catch(error=>vscode.window.showErrorMessage('Spec Previewer — '+error.message))));
}
module.exports = {activate};
