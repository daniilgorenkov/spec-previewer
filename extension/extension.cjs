const vscode = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const architecture = require('./generated/architecture-contract.cjs');
const {snapshotWorkspace} = require('./workspace-snapshot.cjs');
const {relativePath,readWorkspaceFile,evidenceRange} = require('./workspace-files.cjs');

const {createOpenSpecAdapter,runOpenSpec} = require('./openspec-cli.cjs');
const {createPromptTemplateStorage} = require('./prompt-template.cjs');
const {createPromptBuilder} = require('./prompt-builder.cjs');
const {generateArtifact} = require('./vllm-client.cjs');
const {createArtifactCommitter} = require('./prompt-artifact.cjs');

async function open(context) {
  if (!vscode.workspace.isTrusted) return vscode.window.showWarningMessage('Spec Previewer requires a trusted workspace.');
  const folders = (vscode.workspace.workspaceFolders ?? []).filter(folder=>folder.uri.scheme==='file');
  if (!folders.length) return vscode.window.showInformationMessage('Open a local project folder first.');
  const folder = folders.length === 1 ? folders[0] : await vscode.window.showWorkspaceFolderPick();
  if (!folder || folder.uri.scheme !== 'file') return;
  const root = await fs.realpath(folder.uri.fsPath);
  const prompt = createPromptBuilder({
    adapter:createOpenSpecAdapter(root,args=>runOpenSpec(root,args,vscode.workspace.getConfiguration('specPreviewer').get('openSpecPath'))),
    templates:createPromptTemplateStorage(context.globalState,architecture.DEFAULT_ARCHITECTURE_TEMPLATE,architecture.MAX_PROMPT_INPUT),
    composePrompt:architecture.composePrompt,
    buildArchitectureContext:architecture.buildArchitectureContext,
    maxInput:architecture.MAX_PROMPT_INPUT,
    writeClipboard:text=>vscode.env.clipboard.writeText(text),
    commitArtifact:createArtifactCommitter(root),
    generateArtifact:text=>{
      const settings = vscode.workspace.getConfiguration('specPreviewer');
      return generateArtifact(text,{
        baseUrl:settings.get('vllmBaseUrl'),
        model:settings.get('vllmModel').trim(),
        apiKey:process.env.VLLM_API_KEY,
      });
    },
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
      await panel.webview.postMessage({type:'snapshot',...view,revision});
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
    if (relative === 'architecture/architecture.yaml' || /^openspec\/.*\.md$/.test(relative) ||
        current?.documents && Object.hasOwn(current.documents,relative)) queue();
  }
  subscriptions.push(watcher, watcher.onDidCreate(changed), watcher.onDidChange(changed), watcher.onDidDelete(changed));
  subscriptions.push(panel.webview.onDidReceiveMessage(async message => {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ready' || message.type === 'refresh') { await refresh(); return; }
    if (message.type === 'prompt' && Number.isSafeInteger(message.requestId)) {
      if (!vscode.workspace.isTrusted) return;
      const reply = {type:'promptResult',requestId:message.requestId,action:message.action};
      try { reply.value = await prompt(message,current); }
      catch (error) { reply.error = error.message; }
      if (!disposed) {
        await panel.webview.postMessage(reply);
        if (['createChange','commitDraft'].includes(message.action) && !reply.error) await refresh();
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
  panel.onDidDispose(()=>{disposed=true;clearTimeout(timer);for(const d of subscriptions)d.dispose();});
  panel.webview.html='<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src '+panel.webview.cspSource+' \'unsafe-inline\'; script-src \'nonce-'+nonce+'\';"><link rel="stylesheet" href="'+css+'"></head><body><div id="root"></div><script type="module" nonce="'+nonce+'" src="'+js+'"></script></body></html>';
}

function activate(context) {
  context.subscriptions.push(vscode.commands.registerCommand('specPreviewer.open',()=>open(context).catch(error=>vscode.window.showErrorMessage('Spec Previewer — '+error.message))));
}
module.exports = {activate};
