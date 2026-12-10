const vscode = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

function supported(relative) {
  return !relative.startsWith('changes/archive/') &&
    (/^specs\/(.+)\/spec\.md$/.test(relative) ||
     /^changes\/[^/]+\/specs\/(.+)\/spec\.md$/.test(relative) ||
     /^changes\/[^/]+\/(proposal|design|tasks)\.md$/.test(relative));
}
async function scan(root) {
  const files = Object.create(null);
  const locations = new Map();
  let total = 0;
  async function walk(directory, relative) {
    let entries;
    try { entries = await fs.readdir(directory, {withFileTypes:true}); }
    catch (e) { if (e.code === 'ENOENT') return; throw e; }
    for (const entry of entries) {
      const key = relative + '/' + entry.name;
      if (key === 'changes/archive' || entry.isSymbolicLink()) continue;
      const location = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(location,key);
      else if (entry.isFile() && supported(key)) {
        const stat = await fs.stat(location);
        if (stat.size > 2*1024*1024 || total+stat.size > 20*1024*1024 || locations.size>=2000)
          throw new Error('Specification size limit exceeded (2 MiB per file, 20 MiB total, 2000 files).');
        const text = await fs.readFile(location,'utf8');
        total += Buffer.byteLength(text,'utf8');
        files[key] = text;
        locations.set(key,location);
      }
    }
  }
  for (const name of ['specs','changes']) {
    const directory=path.join(root,name);
    try { if ((await fs.lstat(directory)).isDirectory()) await walk(directory,name); }
    catch(e){if(e.code!=='ENOENT')throw e;}
  }
  return {files,locations};
}

async function open(context) {
  if (!vscode.workspace.isTrusted) return vscode.window.showWarningMessage('Spec Previewer requires a trusted workspace.');
  const folders=(vscode.workspace.workspaceFolders||[]).filter(f=>f.uri.scheme==='file');
  if (!folders.length) return vscode.window.showInformationMessage('Open a local project folder first.');
  const folder=folders.length===1?folders[0]:await vscode.window.showWorkspaceFolderPick();
  if (!folder || folder.uri.scheme!=='file') return;
  const root=path.join(folder.uri.fsPath,'openspec');
  const assets=vscode.Uri.joinPath(context.extensionUri,'webview');
  const panel=vscode.window.createWebviewPanel('specPreviewer','Spec Previewer · '+folder.name,vscode.ViewColumn.Active,{enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[assets]});
  const nonce=crypto.randomBytes(24).toString('base64');
  const js=panel.webview.asWebviewUri(vscode.Uri.joinPath(assets,'app.js'));
  const css=panel.webview.asWebviewUri(vscode.Uri.joinPath(assets,'style.css'));
  let current=null, revision=0, generation=0, timer, disposed=false;
  async function refresh(){
    const request=++generation;
    try {
      let snapshot;
      try {
        if(!(await fs.lstat(root)).isDirectory())throw new Error('openspec must be a real directory, not a symlink.');
        snapshot=await scan(root);
      } catch(e) { if(e.code==='ENOENT')snapshot={files:{},locations:new Map()};else throw e; }
      if(disposed||request!==generation)return;
      current=snapshot; revision++;
      await panel.webview.postMessage({type:'snapshot',files:snapshot.files,revision});
    } catch(e) {
      if(!disposed&&request===generation){current=null;await panel.webview.postMessage({type:'error',message:String(e.message||e)});}
    }
  }
  function queue(){clearTimeout(timer);timer=setTimeout(()=>void refresh(),250);}
  const watcher=vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder,'openspec/**/*.md'));
  const subscriptions=[watcher,watcher.onDidCreate(queue),watcher.onDidChange(queue),watcher.onDidDelete(queue)];
  subscriptions.push(panel.webview.onDidReceiveMessage(async m=>{
    if(!m||typeof m!=='object')return;
    if(m.type==='ready'||m.type==='refresh'){await refresh();return;}
    if(m.type!=='reveal'||!current||m.revision!==revision)return;
    const s=m.source;
    if(!s||typeof s.path!=='string'||!current.locations.has(s.path)||!Number.isSafeInteger(s.start)||!Number.isSafeInteger(s.end)||s.start<0||s.end<s.start||s.end>current.files[s.path].length)return;
    try{
      const location=current.locations.get(s.path);
      const real=await fs.realpath(location);
      const realRoot=await fs.realpath(root);
      const relative=path.relative(realRoot,real);
      if(relative.startsWith('..'+path.sep)||relative==='..'||path.isAbsolute(relative))throw new Error('Source is outside the specification directory.');
      const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(real));
      if(doc.getText()!==current.files[s.path]){vscode.window.showWarningMessage('Source changed. Save it and refresh Spec Previewer before revealing.');return;}
      const editor=await vscode.window.showTextDocument(doc,{viewColumn:vscode.ViewColumn.Beside,preserveFocus:true});
      const range=new vscode.Range(doc.positionAt(s.start),doc.positionAt(s.end));
      editor.selection=new vscode.Selection(range.start,range.end);
      editor.revealRange(range,vscode.TextEditorRevealType.InCenter);
    }catch(e){vscode.window.showWarningMessage('Cannot reveal source: '+String(e.message||e));}
  }));
  panel.onDidDispose(()=>{disposed=true;clearTimeout(timer);for(const d of subscriptions)d.dispose();});
  panel.webview.html='<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src '+panel.webview.cspSource+' \'unsafe-inline\'; script-src \'nonce-'+nonce+'\';"><link rel="stylesheet" href="'+css+'"></head><body><div id="root"></div><script type="module" nonce="'+nonce+'" src="'+js+'"></script></body></html>';
}
function activate(context){context.subscriptions.push(vscode.commands.registerCommand('specPreviewer.open',()=>open(context)));}
module.exports={activate};
