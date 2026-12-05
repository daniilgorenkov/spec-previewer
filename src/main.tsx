import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Background, Controls, MiniMap, ReactFlow, useNodesState, type ReactFlowInstance, type Node, type Edge } from '@xyflow/react';
import ReactMarkdown from 'react-markdown';
import { parseSpec } from './parser';
import { layoutSpec } from './layout';
import { buildOpenSpec, selectOpenSpecFiles, OVERVIEW, type ProjectFiles } from './openspec';
import example from '../examples/spec.md?raw';
import '@xyflow/react/dist/style.css';
import './style.css';

const demo: ProjectFiles = Object.fromEntries(Object.entries(import.meta.glob<string>('../examples/openspec/**/*.md', {eager:true,query:'?raw',import:'default'})).map(([path,source])=>[path.replace('../examples/openspec/',''),source]));

function App() {
  const [source,setSource]=useState(example);
  const [name,setName]=useState('spec.md');
  const [projectFiles,setProjectFiles]=useState<ProjectFiles|null>(demo);
  const [scope,setScope]=useState(OVERVIEW);
  const [selected,setSelected]=useState('project');
  const [mode,setMode]=useState<'preview'|'source'>('preview');
  const [nodes,setNodes,onNodesChange]=useNodesState<Node>([]);
  const [edges,setEdges]=useState<Edge[]>([]);
  const [showRefs,setShowRefs]=useState(true);
  const [error,setError]=useState('');
  const [layoutError,setLayoutError]=useState('');
  const [loading,setLoading]=useState(false);
  const fileInput=useRef<HTMLInputElement>(null);
  const directoryInput=useRef<HTMLInputElement>(null);
  const flow=useRef<ReactFlowInstance<Node,Edge>|null>(null);
  const project=useMemo(()=>projectFiles ? buildOpenSpec(projectFiles) : null,[projectFiles]);
  const view=project?.views.get(scope)??project?.views.get(OVERVIEW);
  const markdown=useMemo(()=>parseSpec(source,name),[source,name]);
  const spec=view?.graph??markdown;
  const section=spec.sections.find(s=>s.id===selected)??spec.sections[0];
  const editablePath=project?section.path:name;
  const editableSource=projectFiles ? (editablePath ? projectFiles[editablePath] : undefined) : source;
  const visibleEdges=useMemo(()=>showRefs?edges:edges.filter(e=>!e.id.startsWith('ref:')&&!e.id.startsWith('affects:')),[showRefs,edges]);

  useEffect(()=>{directoryInput.current?.setAttribute('webkitdirectory','');},[]);
  useEffect(()=>{
    let cancelled=false;
    layoutSpec(spec).then(result=>{
      if(cancelled)return;
      setLayoutError('');setNodes(result.nodes);setEdges(result.edges);
      requestAnimationFrame(()=>{if(!cancelled)void flow.current?.fitView({padding:0.18});});
    }).catch(e=>{if(!cancelled)setLayoutError('Layout failed: '+String(e));});
    return()=>{cancelled=true;};
  },[spec,setNodes]);
  useEffect(()=>{if(!spec.sections.some(s=>s.id===selected))setSelected(spec.sections[0].id);},[spec,selected]);

  async function loadFile(file:File){
    try{const text=await file.text();setSource(text);setName(file.name);setProjectFiles(null);setSelected('document');setMode('preview');setError('');}
    catch(e){setError('Could not read file: '+String(e));}
  }
  async function loadDirectory(files:File[]){
    if(!files.length)return;
    setLoading(true);
    try{
      const byPath=new Map(files.map(f=>[f.webkitRelativePath,f]));
      const selectedFiles=selectOpenSpecFiles([...byPath.keys()]);
      if(!selectedFiles.length)throw new Error('No supported OpenSpec files found. Select the openspec directory containing specs/ or changes/.');
      const entries=await Promise.all(selectedFiles.map(async f=>[f.path,await byPath.get(f.inputPath)!.text()] as const));
      setProjectFiles(Object.fromEntries(entries));setScope(OVERVIEW);setSelected('project');setMode('preview');setError('');
    }catch(e){setError(String(e));}finally{setLoading(false);}
  }
  function changeView(next:string,target?:string){
    const targetView=project?.views.get(next);
    if(!targetView)return;
    setScope(next);setSelected(target??targetView.graph.sections[0].id);setMode('preview');
  }
  function edit(value:string){
    if(projectFiles && editablePath)setProjectFiles(previous=>previous?{...previous,[editablePath]:value}:previous);
    else if(!projectFiles)setSource(value);
  }
  function download(){
    if(editableSource===undefined||!editablePath)return;
    const url=URL.createObjectURL(new Blob([editableSource],{type:'text/markdown;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=editablePath.split('/').pop()!;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function jump(id:string){
    setSelected(id);setMode('preview');
    const n=flow.current?.getNode(id);
    if(n)void flow.current?.setCenter(n.position.x+105,n.position.y+33,{zoom:1,duration:250});
  }
  return <main className="app">
    <header>
      <div><h1>Spec Previewer</h1><p>OpenSpec · Markdown graph explorer</p></div>
      <div className="actions">
        <input ref={directoryInput} type="file" multiple hidden onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';void loadDirectory(files);}}/>
        <input ref={fileInput} type="file" accept=".md,.markdown,text/markdown,text/plain" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void loadFile(f);e.target.value='';}}/>
        <button className="primary" disabled={loading} onClick={()=>directoryInput.current?.click()}>{loading?'Reading…':'Open OpenSpec folder'}</button>
        <button disabled={loading} onClick={()=>fileInput.current?.click()}>Open Markdown</button>
        <button disabled={editableSource===undefined} onClick={download}>Export .md</button>
      </div>
    </header>
    {(error||layoutError)&&<div role="alert" className="warning">{error||layoutError}</div>}
    <section className="workspace">
      <div className="graph" onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();}} onDrop={e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();const file=e.dataTransfer.files[0];if(/\.md$|\.markdown$/i.test(file.name))void loadFile(file);else setError('Use Open OpenSpec folder to import a directory.');}}>
        <div className="graphbar">
          {project?<><select aria-label="Graph view" value={view?scope:OVERVIEW} onChange={e=>changeView(e.target.value)}>{Array.from(project.views,([id,v])=><option key={id} value={id}>{v.title}</option>)}</select><span>{project.capabilityCount} capabilities · {project.changeCount} active changes</span></>:<strong>{name}</strong>}
          <label><input type="checkbox" checked={showRefs} onChange={e=>setShowRefs(e.target.checked)}/> Relationships</label>
        </div>
        <ReactFlow<Node, Edge> nodes={nodes.map(n=>({...n,selected:n.id===section.id}))} edges={visibleEdges} onNodesChange={onNodesChange} onNodeClick={(_,n)=>{setSelected(n.id);setMode('preview');}} onNodeDoubleClick={(_,n)=>{const s=spec.sections.find(s=>s.id===n.id);if(s?.scope&&s.scope!==scope)changeView(s.scope);}} onInit={instance=>{flow.current=instance;}} nodesConnectable={false} deleteKeyCode={null} fitView minZoom={0.05} maxZoom={2} colorMode="dark">
          <Background gap={24}/><Controls showInteractive={false}/><MiniMap pannable zoomable/>
        </ReactFlow>
        <div className="legend"><span>━━ Hierarchy</span><span className="reference">┄┄ Internal link</span>{project&&<span className="affects">┄┄ Affected capability</span>}{project&&scope===OVERVIEW&&<span>Double-click a capability or change to explore</span>}</div>
      </div>
      <aside>
        <div className="tabs"><button className={mode==='preview'?'active':''} onClick={()=>setMode('preview')}>Section preview</button><button disabled={editableSource===undefined} className={mode==='source'?'active':''} onClick={()=>setMode('source')}>Markdown source</button></div>
        {mode==='source'&&editableSource!==undefined?<><div className="file-path">{editablePath}</div><textarea aria-label="Markdown source" className="source" spellCheck={false} value={editableSource} onChange={e=>edit(e.target.value)}/></>:<div className="detail">
          <div className="eyebrow">{section.kind??(section.depth===0?'Document':'Heading H'+section.depth)}{section.operation?' · '+section.operation:''}</div>
          <h2>{section.title}</h2>
          {section.path&&<div className="file-path">{section.path}</div>}
          {project&&section.scope&&section.scope!==scope&&<button className="connection primary" onClick={()=>changeView(section.scope!)}>Open detailed graph</button>}
          {section.targetScope&&<button className="connection" onClick={()=>changeView(section.targetScope!,section.targetId)}>{section.targetId?'View matching current requirement':'View current capability'}</button>}
          <ReactMarkdown components={{a:({href,children})=>{
            if(href?.startsWith('#')){
              let anchor=href.slice(1);try{anchor=decodeURIComponent(anchor);}catch{/* malformed anchor */}
              const target=spec.sections.find(s=>s.depth>0&&s.anchor===anchor&&s.path===section.path);
              return <a href={href} onClick={e=>{e.preventDefault();if(target)jump(target.id);}}>{children}</a>;
            }
            return <span>{children}</span>;
          },img:({alt})=><span>[Image: {alt}]</span>}}>{section.body.trim()||'*No direct section content.*'}</ReactMarkdown>
          <h3>Connections</h3>
          {spec.relations.filter(r=>r.source===section.id||r.target===section.id).map(r=>{
            const target=spec.sections.find(s=>s.id===(r.source===section.id?r.target:r.source));
            return target&&<button className="connection" key={r.id} onClick={()=>jump(target.id)}><small>{r.kind==='hierarchy'?(r.source===section.id?'Child':'Parent'):r.kind==='affects'?(r.source===section.id?'Affects':'Affected by'):(r.source===section.id?'Links to':'Linked from')}</small>{target.title}</button>;
          })}
          {!!spec.unresolved.filter(r=>r.source===section.id).length&&<div className="warning">Unresolved links: {spec.unresolved.filter(r=>r.source===section.id).map(r=>r.url).join(', ')}</div>}
        </div>}
      </aside>
    </section>
    <footer>Local browser session · No document upload · Export selected file to save edits{project?' · Archived changes excluded':''}</footer>
  </main>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
