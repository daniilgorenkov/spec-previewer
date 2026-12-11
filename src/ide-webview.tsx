import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArchitectureView } from './architecture-view';
import type { ProjectFiles } from './openspec';
import '@xyflow/react/dist/style.css';
import './style.css';

declare function acquireVsCodeApi(): {postMessage(message:unknown):void};
const vscode=acquireVsCodeApi();
function App(){
  const [files,setFiles]=useState<ProjectFiles|null>(null);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const receive=(event:MessageEvent)=>{
      const m=event.data;
      if(m?.type==='snapshot'){setFiles(m.files);setRevision(m.revision);setError('');}
      if(m?.type==='error')setError(m.message);
    };
    window.addEventListener('message',receive);
    vscode.postMessage({type:'ready'});
    return ()=>window.removeEventListener('message',receive);
  },[]);
  return <main className="app"><header><div><h1>Spec Previewer</h1><p>Local workspace · Read-only</p></div><button onClick={()=>vscode.postMessage({type:'refresh'})}>Refresh</button></header>
    {error&&<div role="alert" className="warning">{error}</div>}
    {files&&Object.keys(files).length?<ArchitectureView files={files} onReveal={source=>vscode.postMessage({type:'reveal',source,revision})}/>:<p className="warning">{files?'No supported OpenSpec files found.':'Reading workspace…'}</p>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
