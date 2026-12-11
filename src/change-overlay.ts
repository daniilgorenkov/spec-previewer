import { projectArchitecture, type ArchitectureModule } from './architecture';
import type { SpecGraph, SpecEdge, SourceRef } from './graph';

export type Operation = 'ADDED'|'MODIFIED'|'REMOVED'|'RENAMED'|'UNSPECIFIED';
export type Impact = {changeId:string;moduleId:string;deltaId:string;source:SourceRef;operations:{id:string;title:string;operation:Operation;source:SourceRef|null}[]};
export type OverlayNode = {id:string;title:string;kind:'current'|'pending'|'change';source:SourceRef|null;module?:ArchitectureModule};
export type OverlayEdge = {id:string;source:string;target:string;kind:SpecEdge['kind'];evidence:SourceRef[];edgeIds:string[];proposed:boolean};
export function buildOverlay(graph:SpecGraph, selected?:ReadonlySet<string>){
  const base=projectArchitecture(graph);
  const byId=new Map(graph.nodes.map(n=>[n.id,n]));
  const nodes=new Map<string,OverlayNode>(base.modules.map(m=>[m.id,{id:m.id,title:m.title,kind:'current',source:m.source,module:m}]));
  const impacts:Impact[]=[];
  const edges=new Map<string,OverlayEdge>(base.edges.map(e=>[e.id,{...e,proposed:false}]));
  const owners=new Map<string,string>();
  const changeOwners=new Map<string,string>();
  for(const n of graph.nodes){
    let p:typeof n|undefined=n;
    while(p){
      if(p.kind==='change'){changeOwners.set(n.id,p.id);break;}
      p=p.parentId?byId.get(p.parentId):undefined;
    }
  }
  const enabled=(id:string)=>!selected||selected.has(id);
  for(const n of graph.nodes.filter(n=>n.kind==='change'&&enabled(n.id)))nodes.set(n.id,{id:n.id,title:n.title,kind:'change',source:n.source});
  const addEdge=(source:string,target:string,kind:SpecEdge['kind'],evidence:SourceRef[],original:string)=>{
    if(source===target||!nodes.has(source)||!nodes.has(target)||!evidence.length)return;
    const id=JSON.stringify(['proposal',kind,source,target]);
    const old=edges.get(id);
    if(old){old.edgeIds.push(original);old.evidence.push(...evidence.map(e=>({...e})));}else edges.set(id,{id,source,target,kind,evidence:evidence.map(e=>({...e})),edgeIds:[original],proposed:true});
  };
  for(const e of graph.edges.filter(e=>e.kind==='affects'&&enabled(e.source))){
    const target=byId.get(e.target);
    if(!target||target.kind!=='module'||!nodes.has(e.source))continue;
    const delta=graph.nodes.find(n=>n.kind==='delta'&&n.parentId===e.source&&n.source&&e.evidence.some(s=>s.path===n.source!.path));
    if(!delta?.source)continue;
    if(!nodes.has(target.id))nodes.set(target.id,{id:target.id,title:target.title,kind:'pending',source:null});
    const operations:Impact['operations']=[];
    for(const n of graph.nodes){
      let p:typeof n|undefined=n;
      while(p&&p.id!==delta.id)p=p.parentId?byId.get(p.parentId):undefined;
      if(!p)continue;
      owners.set(n.id,target.id);
      if(n.kind==='requirement'){
        const raw=n.metadata?.operation;
        const operation:Operation=raw==='ADDED'||raw==='MODIFIED'||raw==='REMOVED'||raw==='RENAMED'?raw:'UNSPECIFIED';
        operations.push({id:n.id,title:n.title,operation,source:n.source});
      }
    }
    impacts.push({changeId:e.source,moduleId:e.target,deltaId:delta.id,source:delta.source,operations});
    addEdge(e.source,e.target,'affects',e.evidence,e.id);
  }
  function owner(id:string):string|undefined{
    const change=changeOwners.get(id);
    if(change&&!enabled(change))return;
    if(owners.has(id))return owners.get(id);
    let p=byId.get(id);
    while(p){if(nodes.has(p.id))return p.id;p=p.parentId?byId.get(p.parentId):undefined;}
  }
  for(const e of graph.edges){
    if(e.kind==='affects'||(!changeOwners.has(e.source)&&!changeOwners.has(e.target)))continue;
    const a=owner(e.source),b=owner(e.target);
    if(a&&b)addEdge(a,b,e.kind,e.evidence,e.id);
  }
  return {nodes:[...nodes.values()],edges:[...edges.values()],impacts};
}
