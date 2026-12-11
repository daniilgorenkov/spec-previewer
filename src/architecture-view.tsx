import React,{useEffect,useMemo,useState} from 'react';
import {ReactFlow,Background,Controls,MarkerType,Position,type Node,type Edge} from '@xyflow/react';
import {adaptOpenSpec} from './unified-adapter';
import {buildOverlay} from './change-overlay';
import {NestedExplorer} from './nested-explorer';
import type {SourceRef} from './graph';
import type {ProjectFiles} from './openspec';

export function ArchitectureView({files,onReveal}:{files:ProjectFiles;onReveal?:(s:SourceRef)=>void}){
  const graph=useMemo(()=>adaptOpenSpec(files),[files]);
  const [show,setShow]=useState(true);
  const [excluded,setExcluded]=useState<string[]>([]);
  const [query,setQuery]=useState('');
  const [selected,setSelected]=useState('');
  const [selectedEdge,setSelectedEdge]=useState('');
  const [focus,setFocus]=useState<string|null>(null);
  const changes=graph.nodes.filter(n=>n.kind==='change');
  const overlay=useMemo(()=>buildOverlay(graph,new Set(show?graph.nodes.filter(n=>n.kind==='change'&&!excluded.includes(n.id)).map(n=>n.id):[])),[graph,show,excluded]);
  const all=useMemo(()=>buildOverlay(graph),[graph]);
  const positions=useMemo(()=>{
    const map=new Map<string,{x:number;y:number}>();
    // Keep baseline positions stable when toggling overlays. Use a wide grid,
    // with changes in their own lane on the same canvas.
    const modules=all.nodes.filter(n=>n.kind!=='change');
    const columns=Math.max(1,Math.ceil(Math.sqrt(modules.length*1.6)));
    modules.forEach((n,i)=>map.set(n.id,{x:(i%columns)*260,y:Math.floor(i/columns)*145}));
    all.nodes.filter(n=>n.kind==='change').forEach((n,i)=>map.set(n.id,{x:(i%columns)*260,y:-150-Math.floor(i/columns)*125}));
    return map;
  },[all]);
  const nodes:Node[]=overlay.nodes.map(n=>{
    const impact=overlay.impacts.filter(i=>i.moduleId===n.id);
    const ops=[...new Set(impact.flatMap(i=>i.operations.map(o=>o.operation)))];
    const color=n.kind==='change'?'#dca354':n.kind==='pending'?'#ad96ed':'#659acb';
    return {id:n.id,position:positions.get(n.id)??{x:0,y:0},data:{label:<div><small>{n.kind==='current'?'CURRENT SPEC':n.kind==='pending'?'NO CURRENT SPEC':'PROPOSED CHANGE'}</small><div>{n.title}</div>{impact.length>0&&<small>{ops.join(' / ')||'AFFECTED'} · {impact.length} change(s)</small>}</div>},sourcePosition:Position.Right,targetPosition:Position.Left,style:{width:230,minHeight:72,borderColor:color,borderWidth:impact.length?2:1,boxShadow:impact.length&&n.kind==='current'?'0 0 0 2px #dca354':'none',opacity:query&&!n.title.toLowerCase().includes(query.toLowerCase())?.35:1},selected:n.id===selected,connectable:false};
  });
  const edges:Edge[]=overlay.edges.map(e=>({id:e.id,source:e.source,target:e.target,label:e.kind,markerEnd:{type:MarkerType.ArrowClosed,color:e.proposed?'#dca354':'#659acb'},style:{stroke:e.proposed?'#dca354':'#659acb',strokeWidth:1.6,strokeDasharray:e.proposed?'5 4':undefined},selected:e.id===selectedEdge}));
  const detail=overlay.nodes.find(n=>n.id===selected);
  const relation=overlay.edges.find(e=>e.id===selectedEdge);
  useEffect(()=>{if(focus&&!graph.nodes.some(n=>n.id===focus))setFocus(null);},[graph,focus]);
  if(focus&&graph.nodes.some(n=>n.id===focus))return <section className="nested-workspace"><div className="nested-breadcrumbs"><button onClick={()=>setFocus(null)}>Back to architecture</button></div><NestedExplorer key={focus} files={files} initialFocus={focus} onReveal={onReveal}/></section>;
  return <section className="nested-workspace">
    <div className="architecture-toolbar"><strong>Architecture</strong><label><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> Show changes</label><input aria-label="Find module" placeholder="Find module…" value={query} onChange={e=>setQuery(e.target.value)}/><span>Current specifications · proposed changes</span></div>
    {show&&changes.length>0&&<div className="architecture-toolbar">{changes.map(c=><label key={c.id}><input type="checkbox" checked={!excluded.includes(c.id)} onChange={e=>setExcluded(old=>e.target.checked?old.filter(id=>id!==c.id):[...old,c.id])}/>{c.title}</label>)}</div>}
    <div className="nested-grid"><div className="nested-canvas">
      <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{padding:.12,maxZoom:1}} minZoom={.05} maxZoom={2} nodesConnectable={false} nodesDraggable={false} onNodeClick={(_,n)=>{setSelected(n.id);setSelectedEdge('');}} onNodeDoubleClick={(_,n)=>setFocus(n.id)} onEdgeClick={(_,e)=>{setSelectedEdge(e.id);setSelected('');}} colorMode="dark"><Background/><Controls showInteractive={false}/></ReactFlow>
    </div><aside className="nested-inspector">
      {detail?<><small>{detail.kind}</small><h2>{detail.title}</h2><button onClick={()=>setFocus(detail.id)}>Open block</button>{detail.module&&<p>{detail.module.requirementCount} requirements · {detail.module.scenarioCount} scenarios</p>}
      {overlay.impacts.filter(i=>i.moduleId===detail.id||i.changeId===detail.id).map(i=><div key={i.deltaId}><h3>{graph.nodes.find(n=>n.id===i.changeId)?.title} → {graph.nodes.find(n=>n.id===i.moduleId)?.title}</h3>{i.operations.map(o=><button className="connection" key={o.id} onClick={()=>setFocus(o.id)}>{o.operation}: {o.title}</button>)}{onReveal&&<button onClick={()=>onReveal(i.source)}>Open delta source</button>}</div>)}
      <h3>Connections</h3>{overlay.edges.filter(e=>e.source===detail.id||e.target===detail.id).map(e=><button className="connection" key={e.id} onClick={()=>{setSelectedEdge(e.id);setSelected('');}}>{e.kind}: {overlay.nodes.find(n=>n.id===(e.source===detail.id?e.target:e.source))?.title}</button>)}
      {detail.source&&onReveal&&<button onClick={()=>onReveal(detail.source!)}>Open in editor</button>}</>:relation?<><h2>{relation.kind}</h2><p>{overlay.nodes.find(n=>n.id===relation.source)?.title} → {overlay.nodes.find(n=>n.id===relation.target)?.title}</p>{relation.evidence.map((s,i)=><div key={i}><small>{s.path}</small><pre>{files[s.path]?.slice(s.start,s.end)}</pre>{onReveal&&<button onClick={()=>onReveal(s)}>Open evidence</button>}</div>)}</>:<><h2>Architecture overview</h2><p>Select a module or connection to inspect its evidence. Double-click to drill down.</p><p>Blue: current spec · Amber: proposed change / affected outline · Purple: no current spec.</p><p>Only documented relations are shown. A missing edge does not establish independence.</p><p>{overlay.nodes.length} blocks · {overlay.edges.length} connections</p></>}
    </aside></div>
  </section>;
}
