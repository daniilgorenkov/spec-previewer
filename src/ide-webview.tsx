import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArchitectureView } from './architecture-view';
import { PromptBuilder } from './prompt-builder';
import { ManifestView, evidenceKey, type EvidenceReply } from './manifest-view';
import { buildManifestWorkspace } from './manifest-workspace';
import type { ArchitectureContract, Evidence } from './architecture-contract';
import type { BoundDocument } from './specification-resolver';
import type { ProjectFiles } from './openspec';
import type { SourceRef } from './graph';
import '@xyflow/react/dist/style.css';
import './style.css';

declare function acquireVsCodeApi(): {postMessage(message:unknown):void};
const vscode = acquireVsCodeApi();
const postPromptMessage = (message:unknown)=>vscode.postMessage(message);
type Snapshot = {revision:number; files?:ProjectFiles; contract?:ArchitectureContract; documents?:Record<string,BoundDocument>; diagnostics?:string[]; manifestError?:string; architectureChanges?:string[]; previewChange?:string; previewApplied?:boolean};

function App() {
  const [showPrompt,setShowPrompt] = useState(false);
  const [promptOpened,setPromptOpened] = useState(false);
  const [snapshot,setSnapshot] = useState<Snapshot>();
  const [error,setError] = useState('');
  const [evidence,setEvidence] = useState<Record<string,EvidenceReply & {revision:number}>>({});
  useEffect(()=>{
    const receive = (event:MessageEvent)=>{
      const message = event.data;
      if (message?.type==='snapshot') {setSnapshot(message);setEvidence({});setError('');}
      if (message?.type==='error') setError(message.message);
      if (message?.type==='evidence') setEvidence(previous=>({...previous,[message.key]:message}));
    };
    window.addEventListener('message',receive);
    vscode.postMessage({type:'ready'});
    return ()=>window.removeEventListener('message',receive);
  },[]);
  const result = useMemo(()=>{
    if (!snapshot?.contract) return undefined;
    try { return {model:buildManifestWorkspace(snapshot.contract,snapshot.documents??{},snapshot.files??{})}; }
    catch (error) { return {error:String(error)}; }
  },[snapshot]);
  const send = (type:string, fields:object = {})=>vscode.postMessage({type,revision:snapshot?.revision,...fields});
  const reveal = (source:SourceRef)=>send('reveal',{source});
  const diagnostic = snapshot?.manifestError ?? result?.error;
  const notes = snapshot?.diagnostics ?? [];
  const openSpecDiagnostic = result?.model?.diagnostic;
  const currentEvidence = Object.fromEntries(Object.entries(evidence).filter(([,entry])=>entry.revision===snapshot?.revision));
  return <main className="app">
    <header>
      <div><h1>Spec Previewer</h1><p>Local workspace</p></div>
      <div className="actions">
        <button onClick={()=>{setShowPrompt(!showPrompt);setPromptOpened(true);}}>
          {showPrompt?'Back to workspace':'Prompt Builder'}
        </button>
        {!showPrompt && <button onClick={()=>send('refresh')}>Refresh</button>}
      </div>
    </header>
    {promptOpened && <div className="ide-view" hidden={!showPrompt}><PromptBuilder postMessage={postPromptMessage}/></div>}
    <div className="ide-view" hidden={showPrompt}>
      {!!snapshot?.architectureChanges?.length && <div className="architecture-toolbar">
        <label>Architecture view <select value={snapshot.previewChange ?? ''}
          onChange={event=>send('previewArchitecture',{change:event.target.value})}>
          <option value="">Current architecture</option>
          {snapshot.architectureChanges.map(change=><option key={change} value={change}>Preview {change}</option>)}
        </select></label>
        {snapshot.previewApplied && <span role="status">Proposed architecture · {snapshot.previewChange}</span>}
      </div>}
      {(error || diagnostic) && <div role="alert" className="warning">{error || diagnostic}</div>}
      {(openSpecDiagnostic ? [...notes,openSpecDiagnostic] : notes).map(message=><div role="alert" className="warning" key={message}>{message}</div>)}
      {diagnostic ? null : result?.model ? <ManifestView model={result.model} files={snapshot?.files??{}} onReveal={reveal}
        onEvidence={(ref:Evidence)=>send('evidence',{ref,key:evidenceKey(ref)})} onRevealEvidence={source=>send('revealEvidence',{source})}
        evidence={currentEvidence}/> : snapshot?.files && Object.keys(snapshot.files).length ?
        <ArchitectureView files={snapshot.files} onReveal={source=>reveal({...source,path:'openspec/'+source.path})}/> :
        <p className="warning">{snapshot?'No architecture manifest or supported OpenSpec files found.':'Reading workspace…'}</p>}
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
