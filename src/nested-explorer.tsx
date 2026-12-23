import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { ReactFlow, Background, Controls, type Node, type Edge, Position } from '@xyflow/react';
import { adaptOpenSpec } from './unified-adapter';
import { projectGraph, restoreFocus, type SpecGraph, type SpecNode, type SourceRef } from './graph';
import type { ProjectFiles } from './openspec';

export type InspectorProps = Pick<React.ComponentPropsWithRef<'aside'>,'ref'|'inert'>;
type ExplorerProps = {files:ProjectFiles;onReveal?:(source:SourceRef)=>void;initialFocus?:string;inspectorProps?:InspectorProps;launcher?:React.ReactNode};

function Explorer({graph,files,onReveal,initialFocus,inspectorProps,launcher}:ExplorerProps & {graph:SpecGraph}) {
  const previous=useRef(graph);
  const [focus,setFocus]=useState(initialFocus&&graph.nodes.some(n=>n.id===initialFocus)?initialFocus:graph.rootId);
  const [selected,setSelected]=useState<string|null>(null);
  const actualFocus=graph.nodes.some(n=>n.id===focus)?focus:restoreFocus(previous.current,graph,focus);
  useEffect(()=>{previous.current=graph;setFocus(actualFocus);},[graph,actualFocus]);
  const projection=useMemo(()=>projectGraph(graph,actualFocus),[graph,actualFocus]);
  const detail=projection.children.find(n=>n.id===selected)??projection.focus;
  const hasChildren=(id:string)=>graph.nodes.some(n=>n.parentId===id);
  const enter=(id:string)=>{setFocus(id);setSelected(null);};
  const label=(n:SpecNode)=>n.kind==='rule'?(n.rule?.kind??'rule')+' · '+n.title:n.title;
  const nodes:Node[]=[{id:projection.focus.id,position:{x:0,y:0},data:{label:label(projection.focus)},sourcePosition:Position.Bottom,className:'nested-focus',draggable:false,connectable:false},...projection.children.map((n,i)=>({id:n.id,position:{x:(i%3)*240-240,y:130+Math.floor(i/3)*130},data:{label:label(n)+(hasChildren(n.id)?'  ↳':'')},targetPosition:Position.Top,sourcePosition:Position.Bottom,className:'nested-'+n.kind,draggable:false,connectable:false,style:{width:210,minHeight:65}}))];
  const edges:Edge[]=[...projection.children.map(n=>({id:'tree:'+n.id,source:projection.focus.id,target:n.id})),...projection.edges.map(e=>({id:e.id,source:e.source,target:e.target,label:e.kind,style:{stroke:'#77aaff',strokeDasharray:'5 4'}}))];
  return <section className="nested-workspace">
    <nav aria-label="Specification breadcrumbs" className="nested-breadcrumbs">{projection.breadcrumbs.map((n,i)=><React.Fragment key={n.id}>{i>0&&<span> / </span>}<button onClick={()=>enter(n.id)}>{n.title}</button></React.Fragment>)}</nav>
    <div className="nested-grid">
      <div className="nested-canvas">
        {launcher && <div className="canvas-controls canvas-controls-viewport">{launcher}</div>}
        <ReactFlow key={actualFocus} nodes={nodes} edges={edges} fitView minZoom={0.05} maxZoom={2} nodesConnectable={false} nodesDraggable={false} onNodeClick={(_,n)=>setSelected(n.id)} onNodeDoubleClick={(_,n)=>{if(n.id!==actualFocus)enter(n.id);}} colorMode="dark"><Background/><Controls showInteractive={false}/></ReactFlow>
      </div>
      <aside className="nested-inspector" {...inspectorProps}>
        <small>{detail.kind}{detail.rule?' · '+detail.rule.kind:''}</small>
        <h2>{detail.title}</h2>
        {detail.id!==actualFocus&&<button className="primary" onClick={()=>enter(detail.id)}>Open block</button>}
        <ReactMarkdown components={{img:({alt})=><span>[Image: {alt}]</span>,a:({children})=><span>{children}</span>}}>{detail.body||'*No direct content.*'}</ReactMarkdown>
        {!!detail.scenario?.clauses.length&&<div><h3>Scenario clauses</h3>{detail.scenario.clauses.map((c,i)=><p key={i}><strong>{c.role.toUpperCase()}</strong> {c.text}</p>)}</div>}
        {hasChildren(detail.id)&&<div><h3>Inside this block</h3>{graph.nodes.filter(n=>n.parentId===detail.id).map(n=><button key={n.id} className="connection" onClick={()=>enter(n.id)}>{n.title}</button>)}</div>}
        {!!projection.externalEdges.length&&<div><h3>External connections</h3>{projection.externalEdges.map(e=>{const visible=new Set([projection.focus.id,...projection.children.map(n=>n.id)]);const target=graph.nodes.find(n=>n.id===(visible.has(e.source)?e.target:e.source));return target&&<button key={e.id} className="connection" onClick={()=>enter(target.id)}>{e.kind}: {target.title}</button>;})}</div>}
        {detail.source&&onReveal&&<button onClick={()=>onReveal(detail.source!)}>Open in editor</button>}
        {detail.source&&<details><summary>Original source · {detail.source.path}:{detail.source.start}–{detail.source.end}</summary><pre>{files[detail.source.path]?.slice(detail.source.start,detail.source.end)}</pre></details>}
        {!!graph.diagnostics.length&&<details><summary>Diagnostics ({graph.diagnostics.length})</summary>{graph.diagnostics.map((d,i)=><p key={i}>{d.code}: {d.message}</p>)}</details>}
      </aside>
    </div>
  </section>;
}
export function NestedExplorer({files,...props}:ExplorerProps) {
  const result=useMemo(()=>{try{return {graph:adaptOpenSpec(files),error:null};}catch(e){return {graph:null,error:String(e)};}},[files]);
  return result.graph?<Explorer graph={result.graph} files={files} {...props}/>:<>
    {props.launcher && <div className="canvas-controls">{props.launcher}</div>}
    <div role="alert" className="warning">{result.error}</div>
  </>;
}
