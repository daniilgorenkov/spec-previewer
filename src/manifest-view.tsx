import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { ReactFlow, Background, Controls, MarkerType, Position, type Node } from '@xyflow/react';
import { NODE_WIDTH, NODE_HEIGHT } from './architecture-layout';
import { useArchitectureLayout } from './use-architecture-layout';
import { NestedExplorer } from './nested-explorer';
import type { Evidence, ArchitectureRelation } from './architecture-contract';
import type { ManifestWorkspace } from './manifest-workspace';
import type { ProjectFiles } from './openspec';
import type { SourceRef } from './graph';

export type EvidenceReply = {text?:string;error?:string};
type Props = {
  model:ManifestWorkspace;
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

export function ManifestView(props:Props) {
  const {model,files,onReveal} = props;
  const [focus,setFocus] = useState<string>();
  const [selected,setSelected] = useState<string>();
  const [edgeIds,setEdgeIds] = useState<string[]>([]);
  const [selectedChange,setSelectedChange] = useState<string>();
  const [nested,setNested] = useState<string>();
  const [show,setShow] = useState(true);
  const [excluded,setExcluded] = useState<string[]>([]);
  const [inspector,setInspector] = useState(true);
  const [query,setQuery] = useState('');
  const activeFocus = focus && model.modules.has(focus) ? focus : undefined;
  const scope = useMemo(()=>model.scope(activeFocus),[model,activeFocus]);
  const {layout,error} = useArchitectureLayout(scope.layout);
  const active = show ? model.changes.filter(change=>!excluded.includes(change.id)) : [];
  const visibleChanges = new Set(active.map(change=>change.canvasId));
  const detail = selected ? model.modules.get(selected) : undefined;
  const changeDetail = active.find(change=>change.id===selectedChange);
  const relationships = model.relations.filter(relation=>edgeIds.includes(relation.id));
  const names = (id:string) => model.modules.get(id)?.name ?? id;
  const enter = (id:string) => { setFocus(id); selectModule(id); };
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
    return {id,position:layout?.positions.get(id) ?? {x:0,y:0},
      data:{label:<div><small>{caption}</small>{title}{operations.length>0&&<small>{operations.join(' / ')}</small>}</div>},
      sourcePosition:Position.Bottom,targetPosition:Position.Top,
      className:'architecture-node architecture-'+kind,
      selected:id===selected || id===changeDetail?.canvasId,
      style:{width:NODE_WIDTH,height:NODE_HEIGHT,borderColor:kind==='change'?'#dca354':kind==='pending'?'#ad96ed':'#659acb',
        boxShadow:operations.length?'0 0 0 2px '+outline:undefined,
        opacity:query&&!title.toLowerCase().includes(query.toLowerCase())?.35:1}};
  }
  const nodes = [...scope.visible.map(module=>{
    const bindingCount = module.specs.length;
    const caption = module.origin + ' · ' + (bindingCount ? bindingCount+' spec'+(bindingCount===1?'':'s') : 'No specs');
    const operations = [...new Set(active.flatMap(change=>change.mappings
      .filter(mapping=>scope.owners.get(mapping.moduleId)===module.id)
      .flatMap(mapping=>mapping.impact.operations.map(operation=>operation.operation))))];
    return node(module.id,module.name,caption,module.origin==='proposed'?'pending':'current',operations);
  }),...active.map(change=>node(change.canvasId,change.title,'Specification change','change'))];
  const edges = [...scope.edges.map(edge=>({...edge,proposed:edge.originals.every(relation=>relation.origin==='proposed')})),
    ...scope.changeEdges.filter(edge=>visibleChanges.has(edge.source))].map(edge=>({
    id:edge.id,source:edge.source,target:edge.target,label:edge.kind,type:'smoothstep',
    labelStyle:{fill:'#cbd5e1',fontSize:10},labelBgStyle:{fill:'#161d28'},
    markerEnd:{type:MarkerType.ArrowClosed,color:edge.proposed?'#dca354':'#659acb'},
    style:{stroke:edge.proposed?'#dca354':'#659acb',strokeDasharray:edge.proposed?'5 4':undefined},
  }));

  if (nested) return <section className="nested-workspace"><nav className="nested-breadcrumbs">
    <button onClick={()=>setNested(undefined)}>Back to architecture</button>
  </nav><NestedExplorer files={files} initialFocus={nested} onReveal={source=>onReveal({...source,path:'openspec/'+source.path})}/></section>;

  const coverage = model.coverage;
  return <section className="nested-workspace">
    <div className="architecture-toolbar">
      <strong>Architecture</strong>
      <label><input type="checkbox" checked={show} onChange={event=>setShow(event.target.checked)}/> Show changes</label>
      <input aria-label="Find module" placeholder="Find module…" value={query} onChange={event=>setQuery(event.target.value)}/>
      <button aria-expanded={inspector} onClick={()=>setInspector(value=>!value)}>{inspector?'Hide inspector':'Show inspector'}</button>
    </div>
    <nav className="nested-breadcrumbs" aria-label="Architecture hierarchy">
      <button onClick={()=>setFocus(undefined)}>All modules</button>
      {activeFocus && model.ancestry(activeFocus).map(module=><button key={module.id} onClick={()=>enter(module.id)}>{module.name}</button>)}
    </nav>
    {show && model.changes.length>0 && <details className="architecture-filters">
      <summary>Active changes ({active.length}/{model.changes.length})</summary>
      <div className="architecture-toolbar">{model.changes.map(change=><label key={change.id}><input type="checkbox"
        checked={!excluded.includes(change.id)}
        onChange={event=>setExcluded(old=>event.target.checked?old.filter(id=>id!==change.id):[...old,change.id])}/>{change.title}</label>)}</div>
    </details>}
    <div className={'nested-grid'+(inspector?'':' architecture-inspector-hidden')}>
      <div className="nested-canvas">
        {error ? <p role="alert">{error}</p> : !layout ? <p>Arranging architecture…</p> :
          nodes.length===0 ? <p>No components in this view.</p> :
          <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{padding:.15,maxZoom:1}} minZoom={.05}
            nodesConnectable={false} nodesDraggable={false} zoomOnDoubleClick={false} colorMode="dark"
            onNodeClick={(_,target)=>{const change=active.find(item=>item.canvasId===target.id);if(change)selectChange(change.id);else selectModule(target.id);}}
            onNodeDoubleClick={(_,target)=>{if(model.children.get(target.id)?.length)enter(target.id);}}
            onEdgeClick={(_,target)=>{
              const edge=scope.edges.find(edge=>edge.id===target.id);
              if(edge)selectRelations(edge.originals);
              else {const change=active.find(change=>change.canvasId===target.source);if(change)selectChange(change.id);}
            }}><Background/><Controls showInteractive={false}/></ReactFlow>}
      </div>
      {inspector && <aside className="nested-inspector">
        {detail ? <>
          <small>{detail.origin}</small><h2>{detail.name}</h2><p>{detail.description}</p>
          <p>{layout?.score.get(detail.id)??0} connected modules reachable in this view</p>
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
            {model.children.get(detail.id)?.map(child=><button className="connection" key={child.id} onClick={()=>selectModule(child.id)}>{child.name}</button>)}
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
