import { useMemo, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import { ReactFlow, Background, Controls, MiniMap, Handle, BaseEdge, MarkerType, Position, type Node, type Edge, type EdgeProps, type ReactFlowInstance } from '@xyflow/react';
import { arrangeSubsystem, NODE_WIDTH, NODE_HEIGHT, type Point } from './architecture-layout';
import { routeArchitectureEdge, type CardBounds } from './architecture-routing';
import { useArchitectureLayout } from './use-architecture-layout';
import { NestedExplorer, type InspectorProps } from './nested-explorer';
import type { Evidence, ArchitectureRelation } from './architecture-contract';
import { architectureNeighborhood, type ManifestWorkspace } from './manifest-workspace';
import type { ProjectFiles } from './openspec';
import type { SourceRef } from './graph';

export type EvidenceReply = {text?:string;error?:string};
type Props = {
  model:ManifestWorkspace;
  inspectorProps?:InspectorProps;
  launcher?:ReactNode;
  files:ProjectFiles;
  onReveal:(source:SourceRef)=>void;
  onEvidence:(ref:Evidence)=>void;
  onRevealEvidence:(ref:Evidence)=>void;
  evidence:Record<string,EvidenceReply>;
};
export const evidenceKey = (ref:Evidence) => JSON.stringify([ref.path,ref.startLine,ref.endLine]);

function EvidenceList({items,props}:{items:Evidence[];props:Props}) {
  if (!items.length) return null;
  return <section><h3>Evidence</h3>{items.map((ref,index)=>{
    const key = evidenceKey(ref);
    const result = props.evidence[key];
    return <article key={key+index}>
      <div>{ref.path}{ref.startLine && `:${ref.startLine}–${ref.endLine}`}</div>
      <button onClick={()=>props.onEvidence(ref)}>Read evidence</button>{' '}
      <button onClick={()=>props.onRevealEvidence(ref)}>Open evidence in editor</button>
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.text !== undefined && <pre>{result.text}</pre>}
    </article>;
  })}</section>;
}

const incomingColor = '#f6b36b';
const outgoingColor = '#6fddd1';
const sides = [Position.Top, Position.Right, Position.Bottom, Position.Left];
function ArchitectureCard({data}:{data:{label:React.ReactNode}}) {
  return <>{sides.map(position=>{
    const offset = position === Position.Top || position === Position.Bottom ? 'left' : 'top';
    return <span key={position}>
      <Handle id={'out-'+position} type="source" position={position} style={{[offset]:'42%'}}/>
      <Handle id={'in-'+position} type="target" position={position} style={{[offset]:'58%'}}/>
    </span>;
  })}{data.label}</>;
}
const nodeTypes = {architecture:ArchitectureCard};

type RoutedRelationship = Edge<{cards:CardBounds[]; title:string; start:Point; end:Point}, 'architectureRelationship'>;
function ArchitectureRelationship({data, id, sourcePosition, targetPosition, markerStart, markerEnd, style}:EdgeProps<RoutedRelationship>) {
  const path = useMemo(() => data ? routeArchitectureEdge(
    data.start,sourcePosition,data.end,targetPosition,data.cards,
  ) : [],[data,sourcePosition,targetPosition]);
  if (!path.length) return null;
  const svgPath = path.map(({x,y}, index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
  return <g>
    <title>{data?.title}</title>
    <BaseEdge id={id} path={svgPath} markerStart={markerStart} markerEnd={markerEnd} style={style}/>
    {!markerStart && <circle cx={path[0].x} cy={path[0].y} r={3.5} fill={style?.stroke}/>}
  </g>;
}
function cardAnchor(card:Point, side:Position, offset:number):Point {
  if (side === Position.Left || side === Position.Right) {
    return {x:card.x + (side === Position.Right ? NODE_WIDTH : 0),y:card.y + NODE_HEIGHT * offset};
  }
  return {x:card.x + NODE_WIDTH * offset,y:card.y + (side === Position.Bottom ? NODE_HEIGHT : 0)};
}
const edgeTypes = {architectureRelationship:ArchitectureRelationship};

function facing(source:Point, target:Point) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  if (Math.abs(dx) / NODE_WIDTH > Math.abs(dy) / NODE_HEIGHT) {
    return dx > 0 ? [Position.Right, Position.Left] : [Position.Left, Position.Right];
  }
  return dy > 0 ? [Position.Bottom, Position.Top] : [Position.Top, Position.Bottom];
}

export function ManifestView(props:Props) {
  const {model,files,onReveal,inspectorProps,launcher} = props;
  const [focus,setFocus] = useState<string>();
  const [selected,setSelected] = useState<string>();
  const [edgeIds,setEdgeIds] = useState<string[]>([]);
  const [selectedChange,setSelectedChange] = useState<string>();
  const [nested,setNested] = useState<string>();
  const [show,setShow] = useState(true);
  const [excluded,setExcluded] = useState<string[]>([]);
  const [inspector,setInspector] = useState(true);
  const [query,setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const matches = useMemo(()=>search ? [...model.modules.values()].filter(module=>
    module.name.toLowerCase().includes(search) || module.id.toLowerCase().includes(search),
  ) : [],[model,search]);
  const [showAllEdges,setShowAllEdges] = useState(false);
  const [neighborhoodDepth,setNeighborhoodDepth] = useState<1|2>(1);
  const [subsystemLayout,setSubsystemLayout] = useState<'centered'|'layered'>('centered');
  const graphViewport = useRef<ReactFlowInstance<Node,RoutedRelationship>|null>(null);
  const activeFocus = focus && model.modules.has(focus) ? focus : undefined;
  const scope = useMemo(()=>model.scope(activeFocus),[model,activeFocus]);
  const parent = activeFocus ? model.modules.get(activeFocus) : undefined;
  const layoutInput = useMemo(() => parent && subsystemLayout==='layered' ? {
    nodes:[...scope.layout.nodes,{id:parent.id,kind:parent.origin==='proposed'?'pending' as const:'current' as const}],
    edges:scope.layout.edges,
  } : scope.layout,[scope,parent,subsystemLayout]);
  const {layout,error} = useArchitectureLayout(layoutInput);
  const positions = useMemo(() => {
    if (!layout || !activeFocus || subsystemLayout==='layered') return layout?.positions;
    return arrangeSubsystem(activeFocus, scope.visible.map(module => module.id), layout.positions);
  }, [layout, activeFocus, scope, subsystemLayout]);
  const active = show ? scope.visibleChanges.filter(change=>!excluded.includes(change.id)) : [];
  const visibleChanges = useMemo(() => new Set(show
    ? scope.visibleChanges.filter(change=>!excluded.includes(change.id)).map(change=>change.canvasId)
    : []),[scope,show,excluded]);
  const cards = useMemo(() => {
    const inScope = [parent?.id,...scope.visible.map(module=>module.id),...visibleChanges];
    return inScope.flatMap(id=>{
      const position = id ? positions?.get(id) : undefined;
      return position ? [{...position,width:NODE_WIDTH,height:NODE_HEIGHT}] : [];
    });
  },[parent,scope,positions,visibleChanges]);
  const detail = selected ? model.modules.get(selected) : undefined;
  const changeDetail = active.find(change=>change.id===selectedChange);
  const relationships = model.relations.filter(relation=>edgeIds.includes(relation.id));
  const selectedNode = detail && (detail.id===parent?.id || scope.visible.some(module=>module.id===detail.id))
    ? detail.id : changeDetail?.canvasId;
  const visibleChangeEdges = scope.changeEdges.filter(edge=>visibleChanges.has(edge.source));
  const neighborhood = selectedNode && !showAllEdges ? architectureNeighborhood(
    [...scope.edges,...visibleChangeEdges], selectedNode, neighborhoodDepth,
  ) : undefined;
  const selectedEndpoints = !showAllEdges && edgeIds.length ? new Set(scope.edges
    .filter(edge=>edge.originals.some(relation=>edgeIds.includes(relation.id)))
    .flatMap(edge=>[edge.source,edge.target])) : undefined;
  const highlighted = neighborhood ?? (selectedEndpoints?.size ? selectedEndpoints : undefined);
  function showEdge(edge:{source:string;target:string}) {
    if (showAllEdges) return true;
    if (!selectedNode || !neighborhood) return false;
    return neighborhoodDepth===1 ? edge.source===selectedNode || edge.target===selectedNode :
      neighborhood.has(edge.source) && neighborhood.has(edge.target);
  }
  const names = (id:string) => model.modules.get(id)?.name ?? id;
  const enter = (id:string) => { setFocus(id); selectModule(id); };
  function locateModule(id:string) {
    setFocus(model.modules.get(id)?.parentId);
    selectModule(id);
    setQuery('');
  }
  function clearSelection() {
    setSelected(undefined); setEdgeIds([]); setSelectedChange(undefined);
  }
  function selectModule(id:string) {
    setSelected(id); setEdgeIds([]); setSelectedChange(undefined); setInspector(true);
  }
  function selectRelations(relations:ArchitectureRelation[]) {
    setEdgeIds(relations.map(relation=>relation.id)); setSelected(undefined); setSelectedChange(undefined); setInspector(true);
  }
  function selectChange(id:string) {
    setSelectedChange(id); setSelected(undefined); setEdgeIds([]); setInspector(true);
  }
  function node(id:string,title:string,caption:string,kind:string,operations:string[] = []):Node {
    const outline = operations.includes('REMOVED')?'#e77d85':operations.includes('MODIFIED')?'#dca354':operations.includes('RENAMED')?'#c5a5ee':'#ad96ed';
    return {id,type:"architecture",position:positions?.get(id) ?? {x:0,y:0},width:NODE_WIDTH,height:NODE_HEIGHT,
      data:{label:<div className="architecture-card-content" title={title+' · '+caption}><small className="architecture-card-caption">{caption}</small><div className="architecture-card-title">{title}</div>{operations.length>0&&<small className="architecture-card-operations">{operations.join(' / ')}</small>}</div>},
      className:'architecture-node architecture-'+kind+(highlighted && !highlighted.has(id)?' architecture-muted':''),
      selected:id===selected || id===changeDetail?.canvasId,
      style:{width:NODE_WIDTH,height:NODE_HEIGHT,borderColor:kind==='change'?'#dca354':kind==='pending'?'#ad96ed':kind==='parent'?'#aadfda':'#659acb',
        boxShadow:operations.length?'0 0 0 2px '+outline:undefined,
        opacity:highlighted && !highlighted.has(id) ? .28 :
          search && !title.toLowerCase().includes(search) && !id.toLowerCase().includes(search) ? .35 : 1}};
  }
  const nodes = [...(parent ? [node(parent.id,parent.name,'Parent subsystem','parent')] : []),...scope.visible.map(module=>{
    const bindingCount = module.specs.length;
    const childCount = model.children.get(module.id)?.length ?? 0;
    const caption = module.origin + ' · ' + (bindingCount ? bindingCount+' spec'+(bindingCount===1?'':'s') : 'No specs') + (childCount ? ' · '+childCount+' nested' : '');
    const operations = [...new Set(active.flatMap(change=>change.mappings
      .filter(mapping=>scope.owners.get(mapping.moduleId)===module.id)
      .flatMap(mapping=>mapping.impact.operations.map(operation=>operation.operation))))];
    return node(module.id,module.name,caption,module.origin==='proposed'?'pending':'current',operations);
  }),...active.map(change=>node(change.canvasId,change.title,'Specification change','change'))];
  const edgeGroups = new Map<string, {source:string; target:string; originals:ArchitectureRelation[]; kinds:Set<string>; change:boolean}>();
  for (const edge of scope.edges) {
    if (!showEdge(edge) &&
        !edge.originals.some(relation=>edgeIds.includes(relation.id))) continue;
    const id = JSON.stringify([edge.source,edge.target]);
    const group = edgeGroups.get(id) ?? {source:edge.source,target:edge.target,originals:[],kinds:new Set<string>(),change:false};
    group.originals.push(...edge.originals);
    group.kinds.add(edge.kind);
    edgeGroups.set(id,group);
  }
  for (const edge of visibleChangeEdges) {
    if (!showEdge(edge)) continue;
    edgeGroups.set(edge.id,{source:edge.source,target:edge.target,originals:[],kinds:new Set([edge.kind]),change:true});
  }
  function reverseGroup(edge:{source:string;target:string;change:boolean}) {
    return edge.change ? undefined : edgeGroups.get(JSON.stringify([edge.target,edge.source]));
  }
  const edges: RoutedRelationship[] = [...edgeGroups].flatMap(([id,edge])=>{
    const source = positions?.get(edge.source);
    const target = positions?.get(edge.target);
    const reverse = reverseGroup(edge);
    if (!source || !target || (reverse && edge.source > edge.target)) return [];
    const originals = [...edge.originals,...reverse?.originals ?? []];
    const kinds = new Set([...edge.kinds,...reverse?.kinds ?? []]);
    const [sourceSide,targetSide] = facing(source,target);
    const proposed = edge.change || originals.every(relation=>relation.origin==='proposed');
    const neutral = proposed ? '#d8b894' : '#8cc8fa';
    const directionColor = edge.target===selectedNode ? incomingColor : edge.source===selectedNode ? outgoingColor : undefined;
    const color = !reverse && directionColor ? directionColor : neutral;
    const label = kinds.size===1 ? [...kinds][0] : originals.length+' relationships';
    const marker = {type:MarkerType.ArrowClosed,color:directionColor??neutral,width:20,height:20};
    const title = names(edge.source)+(reverse?' and ':' to ')+names(edge.target)+' · '+label.replaceAll('_',' ')+(reverse?' in both directions':'');
    return [{id,source:edge.source,target:edge.target,sourceHandle:'out-'+sourceSide,targetHandle:'in-'+targetSide,
      type:'architectureRelationship',ariaLabel:title,data:{cards,title,start:cardAnchor(source,sourceSide,.42),end:cardAnchor(target,targetSide,.58)},
      markerStart:reverse?{...marker,color:directionColor===incomingColor?outgoingColor:directionColor===outgoingColor?incomingColor:neutral}:undefined,markerEnd:marker,
      style:{stroke:color,strokeWidth:2,strokeDasharray:proposed?'5 4':undefined}}];
  });

  if (nested) return <section className="nested-workspace"><nav className="nested-breadcrumbs">
    <button onClick={()=>setNested(undefined)}>Back to architecture</button>
  </nav><NestedExplorer inspectorProps={inspectorProps} launcher={launcher} files={files} initialFocus={nested} onReveal={source=>onReveal({...source,path:'openspec/'+source.path})}/></section>;

  const coverage = model.coverage;
  return <section className="nested-workspace">
    <div className="architecture-toolbar">
      <strong>Architecture</strong>
      <label><input type="checkbox" checked={show} onChange={event=>setShow(event.target.checked)}/> Show changes</label>
      <label><input type="checkbox" checked={showAllEdges} onChange={event=>setShowAllEdges(event.target.checked)}/> Show all relationships</label>
      <label>Neighborhood <select aria-label="Neighborhood" value={neighborhoodDepth}
        disabled={showAllEdges} onChange={event=>setNeighborhoodDepth(event.target.value==='2'?2:1)}>
        <option value="1">Direct</option><option value="2">Two hops</option>
      </select></label>
      {parent && <label>Subsystem layout <select value={subsystemLayout}
        onChange={event=>setSubsystemLayout(event.target.value==='layered'?'layered':'centered')}>
        <option value="centered">Centered</option><option value="layered">Layered</option>
      </select></label>}
      {selectedNode && <span className="architecture-legend" aria-label="Relationship direction">
        <i style={{background:incomingColor}}/> Incoming <i style={{background:outgoingColor}}/> Outgoing
      </span>}
      <input aria-label="Find module" placeholder="Find module…" value={query} onChange={event=>setQuery(event.target.value)}
        onKeyDown={event=>{
          if (event.key==='Enter' && matches.length===1) locateModule(matches[0].id);
          if (event.key==='Escape') setQuery('');
        }}/>
      <button disabled={!layout || !highlighted?.size} onClick={()=>void graphViewport.current?.fitView({
        nodes:nodes.filter(node=>highlighted?.has(node.id)),padding:.2,maxZoom:1,duration:180,
      })}>Fit focus</button>
    </div>
    {search && <nav aria-label="Module search results" className="module-search-results">
      {matches.length ? matches.map(module=>{
        const ancestors = model.ancestry(module.id).slice(0,-1).map(item=>item.name);
        return <button key={module.id} onClick={()=>locateModule(module.id)}>
          {module.name}
          {ancestors.length>0 && <small>{ancestors.join(' / ')}</small>}
        </button>;
      }) : <span role="status">No modules match.</span>}
    </nav>}
    <nav className="nested-breadcrumbs" aria-label="Architecture hierarchy">
      <button onClick={()=>{setFocus(undefined);clearSelection();}}>All modules</button>
      {activeFocus && model.ancestry(activeFocus).map(module=><button key={module.id} onClick={()=>enter(module.id)}>{module.name}</button>)}
    </nav>
    {show && scope.visibleChanges.length>0 && <details className="architecture-filters">
      <summary>Active changes ({active.length}/{scope.visibleChanges.length})</summary>
      <div className="architecture-toolbar">{scope.visibleChanges.map(change=><label key={change.id}><input type="checkbox"
        checked={!excluded.includes(change.id)}
        onChange={event=>setExcluded(old=>event.target.checked?old.filter(id=>id!==change.id):[...old,change.id])}/>{change.title}</label>)}</div>
    </details>}
    <div className={'nested-grid'+(inspector?'':' architecture-inspector-hidden')}>
      <div className="nested-canvas">
        <div className={'canvas-controls'+(!error && layout && nodes.length?' canvas-controls-viewport':'')}>
          <button type="button" aria-expanded={inspector} onClick={()=>setInspector(value=>!value)}>{inspector?'Hide inspector':'Show inspector'}</button>
          {launcher}
        </div>
        {error ? <p role="alert">{error}</p> : !layout ? <p>Arranging architecture…</p> :
          nodes.length===0 ? <p>No components in this view.</p> :
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={instance=>{graphViewport.current=instance;}} onPaneClick={clearSelection} fitView fitViewOptions={{padding:.15,maxZoom:1}} minZoom={.05}
            nodesConnectable={false} nodesDraggable={false} zoomOnDoubleClick={false} colorMode="dark"
            onNodeClick={(_,target)=>{const change=active.find(item=>item.canvasId===target.id);if(change)selectChange(change.id);else selectModule(target.id);}}
            onNodeDoubleClick={(_,target)=>{if(model.children.get(target.id)?.length)enter(target.id);}}
            onEdgeClick={(_,target)=>{
              const edge=edgeGroups.get(target.id);
              if(edge?.originals.length)selectRelations([...edge.originals,...reverseGroup(edge)?.originals ?? []]);
              else {const change=active.find(change=>change.canvasId===target.source);if(change)selectChange(change.id);}
            }}><Background/><Controls showInteractive={false}/>
            <MiniMap ariaLabel="Architecture minimap" pannable zoomable
              nodeColor={node=>node.style?.borderColor?.toString() ?? '#659acb'}
              nodeStrokeColor={node=>node.selected?'#e7edf5':'transparent'}
              nodeStrokeWidth={3} nodeBorderRadius={5} maskColor="rgba(16, 21, 30, .65)" maskStrokeColor="#82b5e5"
              className="architecture-minimap"/>
          </ReactFlow>}
      </div>
      {inspector && <aside className="nested-inspector" {...inspectorProps}>
        {detail ? <>
          <small>{detail.origin}</small><h2>{detail.name}</h2><p>{detail.description}</p>
          {detail.id!==parent?.id && <p>{layout?.score.get(detail.id)??0} connected modules reachable in this view</p>}
          <h3>Specifications</h3>
          {!detail.specs.length && <p>No specification bindings.</p>}
          {model.specifications.get(detail.id)?.map(({binding,result},index)=><details key={index}>
            <summary>{binding.path}{binding.anchor?'#'+binding.anchor:''} · {result.error?'Unresolved':binding.format}</summary>
            {result.error ? <p role="alert">{result.error}</p> : <>
              <button onClick={()=>onReveal(result.source!)}>Open specification in editor</button>{' '}
              {result.focus && <button onClick={()=>setNested(result.focus)}>Explore requirements</button>}
              <ReactMarkdown components={{img:({alt})=><span>{alt}</span>,a:({children})=><span>{children}</span>}}>{result.text}</ReactMarkdown>
            </>}
          </details>)}
          {!!model.children.get(detail.id)?.length && <><h3>Nested components</h3>
            <button onClick={()=>enter(detail.id)}>Open subsystem</button>
            {model.children.get(detail.id)?.map(child=><button className="connection" key={child.id} onClick={()=>locateModule(child.id)}>{child.name}</button>)}
          </>}
          <h3>Relationships</h3>
          {model.relations.filter(relation=>relation.source===detail.id||relation.target===detail.id).map(relation=>
            <button className="connection" key={relation.id} onClick={()=>selectRelations([relation])}>
              {names(relation.source)} → {names(relation.target)} · {relation.type}
            </button>)}
          <h3>Implementation</h3>
          {detail.implementation.length ? <ul>{detail.implementation.map(binding=><li key={binding.path}>{binding.path} ({binding.kind})</li>)}</ul> : <p>No implementation bindings.</p>}
          <EvidenceList items={detail.evidence} props={props}/>
          {active.some(change=>change.mappings.some(mapping=>mapping.moduleId===detail.id)) && <h3>Active changes</h3>}
          {active.filter(change=>change.mappings.some(mapping=>mapping.moduleId===detail.id)).map(change=><button key={change.id} onClick={()=>selectChange(change.id)}>{change.title}</button>)}
        </> : relationships.length ? <>
          <h2>Relationships</h2>{relationships.map(relation=><section key={relation.id}>
            <h3>{names(relation.source)} → {names(relation.target)}</h3>
            <p>{relation.type} · {relation.origin}</p><p>{relation.description}</p>
            <EvidenceList items={relation.evidence} props={props}/>
          </section>)}
        </> : changeDetail ? <>
          <small>Specification change</small><h2>{changeDetail.title}</h2>
          <button onClick={()=>setNested(changeDetail.id)}>Explore change documents</button>
          {changeDetail.mappings.map(({moduleId,impact})=><section key={moduleId+impact.deltaId}>
            <h3>{names(moduleId)}</h3>
            <button onClick={()=>onReveal({...impact.source,path:'openspec/'+impact.source.path})}>Open delta source</button>
            <ul>{impact.operations.map(operation=><li key={operation.id}><button onClick={()=>setNested(operation.id)}>{operation.operation}: {operation.title}</button></li>)}</ul>
          </section>)}
          {changeDetail.unmapped.map(reason=><p key={reason}>Unmapped · {reason}</p>)}
        </> : <>
          <h2>Architecture overview</h2>
          <p>Select a module or change to trace its relationships.</p>
          <h3>Specification binding coverage</h3>
          <p>{coverage.total} non-proposed modules · {coverage.bound} with bindings · {coverage.unbound} without bindings</p>
          <p>{model.unresolved} unresolved bindings</p>
          <p>Binding coverage measures document associations. Behavioral verification and implementation correctness require separate evidence.</p>
          {active.filter(change=>change.unmapped.length>0).map(change=><button className="connection" key={change.id} onClick={()=>selectChange(change.id)}>Unmapped: {change.title}</button>)}
        </>}
      </aside>}
    </div>
  </section>;
}
