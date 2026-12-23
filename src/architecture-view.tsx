import React,{useEffect,useMemo,useState} from 'react';
import {ReactFlow,Background,Controls,MarkerType,Position,type Node,type Edge} from '@xyflow/react';
import {adaptOpenSpec} from './unified-adapter';
import {buildOverlay} from './change-overlay';
import {NODE_WIDTH,NODE_HEIGHT} from './architecture-layout';
import {useArchitectureLayout} from './use-architecture-layout';
import {NestedExplorer,type InspectorProps} from './nested-explorer';
import type {SourceRef} from './graph';
import type {ProjectFiles} from './openspec';

export function ArchitectureView({files,onReveal,inspectorProps,launcher}:{files:ProjectFiles;inspectorProps?:InspectorProps;launcher?:React.ReactNode;onReveal?:(s:SourceRef)=>void}){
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
  const {layout,error:layoutError}=useArchitectureLayout(all);
  const positions=layout?.positions;
  const nodes:Node[]=overlay.nodes.map(n=>{
    const impact=overlay.impacts.filter(i=>i.moduleId===n.id);
    const ops=[...new Set(impact.flatMap(i=>i.operations.map(o=>o.operation)))];
    const color=n.kind==='change'?'#dca354':n.kind==='pending'?'#ad96ed':'#659acb';
    const outline=ops.includes('REMOVED')?'#e77d85':ops.includes('MODIFIED')?'#dca354':ops.includes('RENAMED')?'#c5a5ee':ops.includes('ADDED')?'#ad96ed':'#dca354';
    return {id:n.id,position:positions?.get(n.id)??{x:0,y:0},data:{label:<div><small>{n.kind==='current'?'CURRENT SPEC':n.kind==='pending'?'NO CURRENT SPEC':'PROPOSED CHANGE'}</small><div>{n.title}</div>{impact.length>0&&<small>{ops.join(' / ')||'AFFECTED'} · {impact.length} change(s)</small>}</div>},sourcePosition:Position.Bottom,targetPosition:Position.Top,className:'architecture-node architecture-'+n.kind,style:{width:NODE_WIDTH,height:NODE_HEIGHT,borderColor:color,borderWidth:impact.length?2:1,boxShadow:impact.length&&n.kind==='current'?'0 0 0 2px '+outline:'none',opacity:query&&!n.title.toLowerCase().includes(query.toLowerCase())?.35:1},selected:n.id===selected,connectable:false};
  });
  const edges:Edge[]=overlay.edges.map(e=>({id:e.id,source:e.source,target:e.target,type:'smoothstep',label:e.kind,labelStyle:{fill:'#cbd5e1',fontSize:10},labelBgStyle:{fill:'#161d28'},markerEnd:{type:MarkerType.ArrowClosed,color:e.proposed?'#dca354':'#659acb'},style:{stroke:e.proposed?'#dca354':'#659acb',strokeWidth:1.6,strokeDasharray:e.proposed?'5 4':undefined},selected:e.id===selectedEdge}));
  const detail=overlay.nodes.find(n=>n.id===selected);
  const relation=overlay.edges.find(e=>e.id===selectedEdge);
  useEffect(()=>{if(focus&&!graph.nodes.some(n=>n.id===focus))setFocus(null);},[graph,focus]);
  if(focus&&graph.nodes.some(n=>n.id===focus))return <section className="nested-workspace"><div className="nested-breadcrumbs"><button onClick={()=>setFocus(null)}>Back to architecture</button></div><NestedExplorer inspectorProps={inspectorProps} launcher={launcher} key={focus} files={files} initialFocus={focus} onReveal={onReveal}/></section>;
  return <section className="nested-workspace">
    <div className="architecture-toolbar"><strong>Architecture</strong><label><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> Show changes</label><input aria-label="Find module" placeholder="Find module…" value={query} onChange={e=>setQuery(e.target.value)}/><span className="architecture-legend"><i style={{background:"#659acb"}}/>Current <i style={{background:"#dca354"}}/>Change <i style={{background:"#ad96ed"}}/>Pending <i style={{background:"#e77d85"}}/>Removed requirement</span></div>
    {show&&changes.length>0&&<details className="architecture-filters"><summary>Active changes ({changes.length-excluded.filter(id=>changes.some(c=>c.id===id)).length}/{changes.length})</summary><div className="architecture-toolbar">{changes.map(c=><label key={c.id}><input type="checkbox" checked={!excluded.includes(c.id)} onChange={e=>setExcluded(old=>e.target.checked?old.filter(id=>id!==c.id):[...old,c.id])}/>{c.title}</label>)}</div></details>}
    <div className="nested-grid"><div className="nested-canvas">
      {launcher && <div className={'canvas-controls'+(layout && !layoutError?' canvas-controls-viewport':'')}>{launcher}</div>}
      {layoutError?<p role="alert" className="warning">{layoutError}</p>:!layout?<p className="warning">Arranging architecture…</p>:<ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{padding:.12,maxZoom:1}} minZoom={.05} maxZoom={2} nodesConnectable={false} nodesDraggable={false} onNodeClick={(_,n)=>{setSelected(n.id);setSelectedEdge('');}} onNodeDoubleClick={(_,n)=>setFocus(n.id)} onEdgeClick={(_,e)=>{setSelectedEdge(e.id);setSelected('');}} colorMode="dark"><Background/><Controls showInteractive={false}/></ReactFlow>}
    </div><aside className="nested-inspector" {...inspectorProps}>
      {detail?<><small>{detail.kind}</small><h2>{detail.title}</h2><button onClick={()=>setFocus(detail.id)}>Open block</button>{detail.module&&<p>{detail.module.requirementCount} requirements · {detail.module.scenarioCount} scenarios · {layout?.score.get(detail.id)??0} reachable modules</p>}
      {overlay.impacts.filter(i=>i.moduleId===detail.id||i.changeId===detail.id).map(i=><div key={i.deltaId}><h3>{graph.nodes.find(n=>n.id===i.changeId)?.title} → {graph.nodes.find(n=>n.id===i.moduleId)?.title}</h3>{i.operations.map(o=><button className="connection" key={o.id} onClick={()=>setFocus(o.id)}>{o.operation}: {o.title}</button>)}{onReveal&&<button onClick={()=>onReveal(i.source)}>Open delta source</button>}</div>)}
      <h3>Connections</h3>{overlay.edges.filter(e=>e.source===detail.id||e.target===detail.id).map(e=><button className="connection" key={e.id} onClick={()=>{setSelectedEdge(e.id);setSelected('');}}>{e.kind}: {overlay.nodes.find(n=>n.id===(e.source===detail.id?e.target:e.source))?.title}</button>)}
      {detail.source&&onReveal&&<button onClick={()=>onReveal(detail.source!)}>Open in editor</button>}</>:relation?<><h2>{relation.kind}</h2><p>{overlay.nodes.find(n=>n.id===relation.source)?.title} → {overlay.nodes.find(n=>n.id===relation.target)?.title}</p>{relation.evidence.map((s,i)=><div key={i}><small>{s.path}</small><pre>{files[s.path]?.slice(s.start,s.end)}</pre>{onReveal&&<button onClick={()=>onReveal(s)}>Open evidence</button>}</div>)}</>:<><h2>Architecture overview</h2><p>Select a module or connection to inspect its evidence. Double-click to drill down.</p><p>Blue: current spec · Amber: proposed change · Purple: no current spec. Colored outlines indicate requirement operations, not removal of whole modules.</p><p>{layout?.components.length??0} current components · hierarchy follows documented relations; reference reach is not verified impact.</p><p>Only documented relations are shown. A missing edge does not establish independence.</p><p>{overlay.nodes.length} blocks · {overlay.edges.length} connections</p></>}
    </aside></div>
  </section>;
}
