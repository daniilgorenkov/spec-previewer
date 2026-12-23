import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArchitectureView } from './architecture-view';
import { PromptBuilder, type WorkflowProvider } from './prompt-builder';
import { VllmConnection, type ModelConnection } from './vllm-connection';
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
const providers = {codex:'Codex',claude:'Claude Code',opencode:'OpenCode',api:'API'} as const;
type Snapshot = {revision:number; files?:ProjectFiles; contract?:ArchitectureContract; documents?:Record<string,BoundDocument>; diagnostics?:string[]; manifestError?:string; architectureChanges?:string[]; previewChange?:string; previewApplied?:boolean; canCreateArchitecture?:boolean};

function App() {
  const [showPrompt,setShowPrompt] = useState(false);
  const [inspector,setInspector] = useState<HTMLElement|null>(null);
  const workbench = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const inspectorProps = {ref:setInspector,inert:showPrompt};

  useLayoutEffect(()=>{
    const surface = workbench.current;
    const overlay = panel.current;
    if (!showPrompt || !surface || !overlay) return;

    const position = ()=>{
      const bounds = surface.getBoundingClientRect();
      const target = inspector?.getBoundingClientRect();
      overlay.style.inset = target && target.height >= 48
        ? `${target.top-bounds.top}px ${bounds.right-target.right}px ${bounds.bottom-target.bottom}px ${target.left-bounds.left}px`
        : '';
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(surface);
    if (inspector) {
      observer.observe(inspector);
      const grid = inspector.parentElement;
      if (grid) observer.observe(grid);
    }
    return ()=>observer.disconnect();
  },[showPrompt,inspector]);

  useLayoutEffect(()=>{
    if (showPrompt) closeButton.current?.focus({preventScroll:true});
  },[showPrompt]);

  const closePrompt = ()=>{
    setShowPrompt(false);
    launcher.current?.focus();
  };
  const [provider,setProvider] = useState<WorkflowProvider>('api');
  const [connection,setConnection] = useState<ModelConnection>({baseUrl:'',model:'',token:''});
  const [connectionResult,setConnectionResult] = useState<{message:string;error?:boolean}>();
  const [checking,setChecking] = useState(false);
  const connectionRequest = useRef(0);
  const [snapshot,setSnapshot] = useState<Snapshot>();
  const [error,setError] = useState('');
  const [creatingArchitecture,setCreatingArchitecture] = useState(false);
  const [evidence,setEvidence] = useState<Record<string,EvidenceReply & {revision:number}>>({});
  useEffect(()=>{
    const receive = (event:MessageEvent)=>{
      const message = event.data;
      if (message?.type==='promptResult' && message.action==='checkConnection' && message.requestId===connectionRequest.current) {
        setChecking(false);
        if (message.error) setConnectionResult({message:message.error,error:true});
        else {
          const {available,model,models,local} = message.value;
          const listed = models.slice(0,8).join(', ');
          const summary = model
            ? available ? 'Model '+model+' is available.' : 'The server does not advertise '+model+'.'
            : models.length ? 'Available models: '+listed+(models.length>8?'…':'.') : 'The server advertises no models.';
          const hint = local ? '' : ' Draft generation requires a loopback or private-network IP address.';
          setConnectionResult({message:'Server reachable. '+summary+hint,error:!available});
        }
      }
      if (message?.type==='snapshot') {setSnapshot(message);setEvidence({});setError('');}
      if (message?.type==='error') setError(message.message);
      if (message?.type==='createArchitectureResult') {
        setCreatingArchitecture(false);
        if (message.error) setError(message.error);
      }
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
  const promptLauncher = <button ref={launcher} type="button" className="prompt-launcher"
    aria-label="Open Prompt Builder" aria-controls="prompt-panel" aria-expanded={showPrompt}
    onClick={()=>showPrompt ? closeButton.current?.focus() : setShowPrompt(true)}>+</button>;
  const files = snapshot?.files ?? {};
  const hasOpenSpecFiles = Object.keys(files).length>0;
  const hasCanvas = !diagnostic && (result?.model || hasOpenSpecFiles);
  return <main className="app">
    <header>
      <div><h1>Spec Previewer</h1><p>Local workspace</p></div>
      <button onClick={()=>send('refresh')}>Refresh</button>
    </header>
    <div className="workflow-providers" role="group" aria-label="Workflow provider">
      <span>Workflow provider</span>
      {(Object.keys(providers) as WorkflowProvider[]).map(id=><button type="button" key={id}
        aria-pressed={id===provider} onClick={()=>setProvider(id)}>{providers[id]}</button>)}
    </div>
    {provider==='api' && <VllmConnection connection={connection} checking={checking} result={connectionResult}
      onChange={value=>{setConnection(value);setConnectionResult(undefined);}}
      onCheck={()=>{
        setChecking(true);
        setConnectionResult(undefined);
        postPromptMessage({type:'prompt',action:'checkConnection',requestId:--connectionRequest.current,connection});
      }}/>}
    <section className="ide-canvas" aria-label="Architecture workspace">
      {!hasCanvas && <div className="canvas-controls">{promptLauncher}</div>}
      <div className="ide-workbench" ref={workbench}>
        {snapshot?.canCreateArchitecture && <div className="architecture-toolbar">
          <button type="button" className="primary" disabled={creatingArchitecture} onClick={()=>{
            setCreatingArchitecture(true);
            setError('');
            send('createArchitecture');
          }}>{creatingArchitecture?'Creating Architecture…':'Create Architecture'}</button>
          <span>Start with a local manifest for this project.</span>
        </div>}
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
        {diagnostic ? null : result?.model ? <ManifestView model={result.model} files={files} onReveal={reveal}
          onEvidence={(ref:Evidence)=>send('evidence',{ref,key:evidenceKey(ref)})} onRevealEvidence={source=>send('revealEvidence',{source})}
          evidence={currentEvidence} inspectorProps={inspectorProps} launcher={promptLauncher}/> : hasOpenSpecFiles ?
          <ArchitectureView inspectorProps={inspectorProps} launcher={promptLauncher} files={files}
            onReveal={source=>reveal({...source,path:'openspec/'+source.path})}/> :
          snapshot?.canCreateArchitecture ? null :
          <p className="warning">{snapshot?'No architecture manifest or supported OpenSpec files found.':'Reading workspace…'}</p>}
        <aside className="prompt-panel" id="prompt-panel" ref={panel} hidden={!showPrompt}
          onKeyDown={event=>{
            if (event.key==='Escape' && !event.defaultPrevented) {
              event.preventDefault();
              closePrompt();
            }
          }}>
          <div className="prompt-panel-controls">
            <button type="button" ref={closeButton} aria-label="Close Prompt Builder" onClick={closePrompt}>×</button>
          </div>
          <PromptBuilder postMessage={postPromptMessage} connection={connection} provider={provider}/>
        </aside>
      </div>
    </section>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
