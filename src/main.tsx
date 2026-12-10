import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Background, Controls, MiniMap, ReactFlow, useNodesState, type ReactFlowInstance, type Node, type Edge, type Connection } from '@xyflow/react';
import ReactMarkdown from 'react-markdown';
import { NestedExplorer } from './nested-explorer';
import { parseSpec } from './parser';
import { layoutSpec } from './layout';
import { buildOpenSpec, selectOpenSpecFiles, OVERVIEW, resolveRelativeReference, type ProjectFiles } from './openspec';
import { addChild, addReference, collapseGraph, createCapability, replaceBody, type Location } from './editor';
import type { Section } from './parser';
import example from '../examples/spec.md?raw';
import '@xyflow/react/dist/style.css';
import './style.css';

const demo: ProjectFiles = Object.fromEntries(Object.entries(import.meta.glob<string>('../examples/openspec/**/*.md', {eager:true,query:'?raw',import:'default'})).map(([path,source])=>[path.replace('../examples/openspec/',''),source]));

function App() {
  const [source,setSource]=useState(example);
  const [nested,setNested]=useState(false);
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
  const [collapsed,setCollapsed]=useState<Set<string>>(new Set());
  const [draft,setDraft]=useState<string|null>(null);
  const [newTitle,setNewTitle]=useState('');
  const [linkTarget,setLinkTarget]=useState('');
  const [dirty,setDirty]=useState<Set<string>>(new Set());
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
  const displayed=useMemo(()=>collapseGraph(spec,collapsed),[spec,collapsed]);
  const hasChildren=spec.sections.some(s=>s.parentId===section.id);
  const editableHeading=editableSource!==undefined && section.depth>0;
  const allTargets=project ? Array.from(project.views).filter(([id])=>id!==OVERVIEW).flatMap(([,v])=>v.graph.sections.filter(s=>s.path)) : spec.sections;
  const sectionLocation=(s:Section):Location|null => project ? (s.path?{path:s.path,anchor:s.depth===0?null:s.anchor}:null) : {path:name,anchor:s.depth===0?null:s.anchor};
  const linkOptions=allTargets.filter(s=>s.id!==section.id && sectionLocation(s) && !(sectionLocation(s)?.path===editablePath&&s.depth===0));
  const visibleEdges=useMemo(()=>showRefs?edges:edges.filter(e=>!e.id.startsWith('ref:')&&!e.id.startsWith('affects:')),[showRefs,edges]);

  useEffect(()=>{directoryInput.current?.setAttribute('webkitdirectory','');},[]);
  useEffect(()=>{
    if(!dirty.size)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  useEffect(()=>{
    let cancelled=false;
    layoutSpec(displayed).then(result=>{
      if(cancelled)return;
      setLayoutError('');setNodes(result.nodes);setEdges(result.edges);
      requestAnimationFrame(()=>{if(!cancelled)void flow.current?.fitView({padding:0.18});});
    }).catch(e=>{if(!cancelled)setLayoutError('Layout failed: '+String(e));});
    return()=>{cancelled=true;};
  },[displayed,setNodes]);
  useEffect(()=>{if(!spec.sections.some(s=>s.id===selected))setSelected(spec.sections[0].id);},[spec,selected]);

  useEffect(()=>{setDraft(null);setNewTitle('');setLinkTarget('');},[section.id,scope]);
  function resetViewState(){setCollapsed(new Set());setDraft(null);setNewTitle('');setLinkTarget('');}
  function canDiscard(){return !dirty.size||window.confirm('Discard in-memory edits and open another document? Export changed files first if needed.');}
  async function loadFile(file:File){
    if(!canDiscard())return;
    try{const text=await file.text();resetViewState();setDirty(new Set());setSource(text);setName(file.name);setProjectFiles(null);setSelected('document');setMode('preview');setError('');}
    catch(e){setError('Could not read file: '+String(e));}
  }
  async function loadDirectory(files:File[]){
    if(!files.length||!canDiscard())return;
    setLoading(true);
    try{
      const byPath=new Map(files.map(f=>[f.webkitRelativePath,f]));
      const selectedFiles=selectOpenSpecFiles([...byPath.keys()]);
      if(!selectedFiles.length)throw new Error('No supported OpenSpec files found. Select the openspec directory containing specs/ or changes/.');
      const entries=await Promise.all(selectedFiles.map(async f=>[f.path,await byPath.get(f.inputPath)!.text()] as const));
      resetViewState();setDirty(new Set());setProjectFiles(Object.fromEntries(entries));setScope(OVERVIEW);setSelected('project');setMode('preview');setError('');
    }catch(e){setError(String(e));}finally{setLoading(false);}
  }
  function changeView(next:string,target?:string){
    const targetView=project?.views.get(next);
    if(!targetView)return;
    resetViewState();setScope(next);setSelected(target??targetView.graph.sections[0].id);setMode('preview');
  }
  function updateSource(path:string,value:string){
    if(projectFiles)setProjectFiles(previous=>previous?{...previous,[path]:value}:previous);
    else setSource(value);
    setDirty(previous=>new Set(previous).add(path));
  }
  function edit(value:string){if(editablePath)updateSource(editablePath,value);}
  function perform(action:()=>void){try{action();setError('');}catch(e){setError(e instanceof Error?e.message:String(e));}}
  function toggleCollapsed(id:string){setCollapsed(previous=>{const next=new Set(previous);if(next.has(id))next.delete(id);else next.add(id);return next;});}
  function addSection(){perform(()=>{
    if(projectFiles && section.id==='group:specs'){
      const created=createCapability(projectFiles,newTitle);
      updateSource(created.path,created.source);
      setScope('capability:'+newTitle.trim());setSelected('capability:'+newTitle.trim());setMode('preview');
    }else{
      if(editableSource===undefined||!editablePath)throw new Error('Select a source document.');
      const created=addChild(editableSource,section.depth===0?null:section.anchor,newTitle);
      edit(created.source);
      setCollapsed(previous=>{const next=new Set(previous);next.delete(section.id);return next;});
      if(project&&section.scope&&section.scope!==scope)setScope(section.scope);
      setSelected(project?'section:'+JSON.stringify([editablePath,created.anchor]):'heading:'+created.anchor);
    }
    setNewTitle('');
  });}
  function connectSections(from:Section,to:Section){perform(()=>{
    const a=sectionLocation(from),b=sectionLocation(to);
    if(!a||!b)throw new Error('Connect two Markdown-backed nodes.');
    const text=projectFiles?projectFiles[a.path]:source;
    if(text===undefined)throw new Error('Source file not found.');
    updateSource(a.path,addReference(text,a,b,to.title));
    setLinkTarget('');
  });}
  function onConnect(connection:Connection){
    const from=spec.sections.find(s=>s.id===connection.source);
    const to=spec.sections.find(s=>s.id===connection.target);
    if(from&&to)connectSections(from,to);
  }
  function download(){
    if(editableSource===undefined||!editablePath)return;
    const url=URL.createObjectURL(new Blob([editableSource],{type:'text/markdown;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=editablePath.split('/').pop()!;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function jump(id:string){
    setSelected(id);setMode('preview');
    const parents=new Set<string>();let p=spec.sections.find(s=>s.id===id)?.parentId;
    while(p){parents.add(p);p=spec.sections.find(s=>s.id===p)?.parentId;}
    if([...parents].some(id=>collapsed.has(id)))setCollapsed(previous=>new Set([...previous].filter(id=>!parents.has(id))));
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
        <button disabled={!projectFiles} onClick={()=>setNested(v=>!v)}>{nested?'Classic view':'Nested explorer'}</button>
        <button disabled={nested||editableSource===undefined} onClick={download}>Export .md</button>
      </div>
    </header>
    {(error||layoutError)&&<div role="alert" className="warning">{error||layoutError}</div>}
    {nested&&projectFiles?<NestedExplorer files={projectFiles}/>:<section className="workspace">
      <div className="graph" onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();}} onDrop={e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();const file=e.dataTransfer.files[0];if(/\.md$|\.markdown$/i.test(file.name))void loadFile(file);else setError('Use Open OpenSpec folder to import a directory.');}}>
        <div className="graphbar">
          {project?<><select aria-label="Graph view" value={view?scope:OVERVIEW} onChange={e=>changeView(e.target.value)}>{Array.from(project.views,([id,v])=><option key={id} value={id}>{v.title}</option>)}</select><span>{project.capabilityCount} capabilities · {project.changeCount} active changes</span></>:<strong>{name}</strong>}
          <label><input type="checkbox" checked={showRefs} onChange={e=>setShowRefs(e.target.checked)}/> Relationships</label>
        </div>
        <ReactFlow<Node, Edge> nodes={nodes.map(n=>({...n,selected:n.id===section.id}))} edges={visibleEdges} onNodesChange={onNodesChange} onNodeClick={(_,n)=>{setSelected(n.id);setMode('preview');}} onNodeDoubleClick={(_,n)=>{const s=spec.sections.find(s=>s.id===n.id);if(s?.scope&&s.scope!==scope)changeView(s.scope);}} onInit={instance=>{flow.current=instance;}} onConnect={onConnect} nodesConnectable={true} deleteKeyCode={null} fitView minZoom={0.05} maxZoom={2} colorMode="dark">
          <Background gap={24}/><Controls showInteractive={false}/><MiniMap pannable zoomable/>
        </ReactFlow>
        <div className="legend"><button disabled={!collapsed.size} onClick={()=>setCollapsed(new Set())}>Expand all</button><span>━━ Hierarchy</span><span className="reference">┄┄ Internal link</span>{project&&<span className="affects">┄┄ Affected capability</span>}{project&&scope===OVERVIEW&&<span>Double-click a capability or change to explore</span>}</div>
      </div>
      <aside>
        <div className="tabs"><button className={mode==='preview'?'active':''} onClick={()=>setMode('preview')}>Section preview</button><button disabled={editableSource===undefined} className={mode==='source'?'active':''} onClick={()=>setMode('source')}>Markdown source</button></div>
        {mode==='source'&&editableSource!==undefined?<><div className="file-path">{editablePath}</div><textarea aria-label="Markdown source" className="source" spellCheck={false} value={editableSource} onChange={e=>edit(e.target.value)}/></>:<div className="detail">
          <div className="eyebrow">{section.kind??(section.depth===0?'Document':'Heading H'+section.depth)}{section.operation?' · '+section.operation:''}</div>
          <h2>{section.title}</h2>
          {section.path&&<div className="file-path">{section.path}</div>}
          {project&&section.scope&&section.scope!==scope&&<button className="connection primary" onClick={()=>changeView(section.scope!)}>Open detailed graph</button>}
          {section.targetScope&&<button className="connection" onClick={()=>changeView(section.targetScope!,section.targetId)}>{section.targetId?'View matching current requirement':'View current capability'}</button>}
          <div className="node-tools">
            {hasChildren&&<button onClick={()=>toggleCollapsed(section.id)}>{collapsed.has(section.id)?'Expand children':'Collapse children'}</button>}
            {editableHeading&&<button onClick={()=>setDraft(section.body.trim())}>Edit section</button>}
          </div>
          {draft!==null&&editableHeading?<div className="edit-form">
            <label htmlFor="section-body">Section Markdown</label>
            <textarea id="section-body" rows={6} value={draft} onChange={e=>setDraft(e.target.value)}/>
            <div className="node-tools"><button className="primary" onClick={()=>perform(()=>{edit(replaceBody(editableSource!,section.anchor,draft));setDraft(null);})}>Save section</button><button onClick={()=>setDraft(null)}>Cancel</button></div>
          </div>:<ReactMarkdown components={{a:({href,children})=>{
            if(href?.startsWith('#')){
              let anchor=href.slice(1);try{anchor=decodeURIComponent(anchor);}catch{/* malformed anchor */}
              const target=spec.sections.find(s=>s.depth>0&&s.anchor===anchor&&s.path===section.path);
              return <a href={href} onClick={e=>{e.preventDefault();if(target)jump(target.id);}}>{children}</a>;
            }
            if(project&&section.path&&href){
              const location=resolveRelativeReference(section.path,href);
              if(location){
                const target=allTargets.find(s=>s.path===location.path&&(s.depth===0?null:s.anchor)===location.anchor);
                if(target?.scope)return <a href={href} onClick={e=>{e.preventDefault();if(target.scope===scope)jump(target.id);else changeView(target.scope!,target.id);}}>{children}</a>;
              }
            }
            return <span>{children}</span>;
          },img:({alt})=><span>[Image: {alt}]</span>}}>{section.body.trim()||'*No direct section content.*'}</ReactMarkdown>}
          {(editableSource!==undefined&&section.depth<6||project&&section.id==='group:specs')&&<div className="edit-form">
            <label htmlFor="new-title">{section.id==='group:specs'?'New capability (draft)':'New child section'}</label>
            <div className="node-tools"><input id="new-title" value={newTitle} onChange={e=>setNewTitle(e.target.value)} placeholder={section.id==='group:specs'?'my-capability':'Heading title'}/><button disabled={!newTitle.trim()} onClick={addSection}>{section.id==='group:specs'?'Create capability':'Add child'}</button></div>
          </div>}
          {editableSource!==undefined&&linkOptions.length>0&&<div className="edit-form">
            <label htmlFor="link-target">Link to node</label>
            <select id="link-target" value={linkTarget} onChange={e=>setLinkTarget(e.target.value)}><option value="">Select a target…</option>{linkOptions.map(s=><option key={s.id} value={s.id}>{s.path?s.path+' · ':''}{s.title}</option>)}</select>
            <button disabled={!linkTarget} onClick={()=>{const target=linkOptions.find(s=>s.id===linkTarget);if(target)connectSections(section,target);}}>Add Markdown link</button>
          </div>}
          <h3>Connections</h3>
          {spec.relations.filter(r=>r.source===section.id||r.target===section.id).map(r=>{
            const target=spec.sections.find(s=>s.id===(r.source===section.id?r.target:r.source));
            return target&&<button className="connection" key={r.id} onClick={()=>jump(target.id)}><small>{r.kind==='hierarchy'?(r.source===section.id?'Child':'Parent'):r.kind==='affects'?(r.source===section.id?'Affects':'Affected by'):(r.source===section.id?'Links to':'Linked from')}</small>{target.title}</button>;
          })}
          {project?.links.filter(r=>r.sourceScope!==r.targetScope&&(r.source===section.id||r.target===section.id)).map(r=>{
            const outgoing=r.source===section.id, next=outgoing?r.targetScope:r.sourceScope, id=outgoing?r.target:r.source;
            const target=project.views.get(next)?.graph.sections.find(s=>s.id===id);
            return target&&<button className="connection" key={r.source+'→'+r.target} onClick={()=>changeView(next,id)}><small>{outgoing?'Links to (other view)':'Linked from (other view)'}</small>{target.title}</button>;
          })}
          {!!spec.unresolved.filter(r=>r.source===section.id).length&&<div className="warning">Unresolved links: {spec.unresolved.filter(r=>r.source===section.id).map(r=>r.url).join(', ')}</div>}
        </div>}
      </aside>
    </section>}
    <footer>{dirty.size>0&&<strong className="dirty">{dirty.size} edited file(s) in memory · </strong>}Local browser session · No document upload · Export selected file to save edits{project?' · Archived changes excluded':''}</footer>
  </main>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
