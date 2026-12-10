import { buildOpenSpec, OVERVIEW, type ProjectFiles } from './openspec';
import { parseSpec, type Section } from './parser';
import { validateGraph, type SpecGraph, type SpecNode, type SpecEdge, type SourceRef, type RuleKind, type ScenarioContent } from './graph';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';

export function adaptOpenSpec(files: ProjectFiles): SpecGraph {
  const project = buildOpenSpec(files);
  const graph: SpecGraph = {schemaVersion:1, rootId:'project', nodes:[], edges:[], diagnostics:[]};
  const nodes = new Map<string, SpecNode>();
  const add = (s: Section, parentId = s.parentId) => {
    const source: SourceRef | null = s.path && files[s.path] !== undefined
      ? {path:s.path,start:s.headingStart ?? s.start,end:s.depth===0?files[s.path].length:s.end,anchor:s.anchor||undefined} : null;
    const node: SpecNode = {id:s.id,kind:s.kind==='capability'?'module':s.kind??'section',title:s.title,parentId,body:source && s.depth===0 ? parseSpec(files[source.path],source.path).sections[0].body : s.body,source,metadata:{scope:s.scope,operation:s.operation}};
    if(source && s.depth>0) {
      node.bodySource={...source,start:s.start};
      const clauses: ScenarioContent['clauses']=[];
      const ast=unified().use(remarkParse).parse(s.body);
      visit(ast,'paragraph',p=>{
        const start=p.position?.start.offset, end=p.position?.end.offset;
        if(start===undefined||end===undefined)return;
        const raw=s.body.slice(start,end);
        // Only explicit markers; never infer permission from scenario outcomes.
        const match=/^(?:\*\*)?(GIVEN|WHEN|THEN|AND)(?:\*\*)?\s*:?[ \t]+([\s\S]+)$/i.exec(raw);
        if(s.kind==='scenario' && match){
          clauses.push({role:match[1].toLowerCase() as 'given'|'when'|'then'|'and',text:match[2],source:{path:source.path,start:s.start+start,end:s.start+end}});
        }
        // Conservative classification of explicit normative paragraphs only.
        if(s.kind==='requirement' || s.kind==='scenario'){
          const normative=/^(?:The system|The application|Users?|The user)\s+(SHALL NOT|MUST NOT|SHALL|MUST|MAY)\b/i.exec(raw);
          if(normative){
            const modal=normative[1].toUpperCase();
            const kind:RuleKind=modal.endsWith(' NOT')?'prohibition':modal==='MAY'?'permission':'obligation';
            const id=s.id+':rule:'+encodeURIComponent(raw)+':'+[...nodes.values()].filter(n=>n.parentId===s.id&&n.kind==='rule'&&n.body===raw).length;
            nodes.set(id,{id,kind:'rule',title:raw,body:raw,parentId:s.id,source:{path:source.path,start:s.start+start,end:s.start+end},rule:{kind,text:raw}});
          }
        }
      });
      if(s.kind==='scenario')node.scenario={clauses};
    }
    nodes.set(node.id,node);
  };
  const overview=project.views.get(OVERVIEW)!.graph;
  for(const s of overview.sections)add(s);
  for(const [scope,view] of project.views){
    if(scope===OVERVIEW)continue;
    for(const s of view.graph.sections){
      const existing=nodes.get(s.id);
      add(s,existing?.parentId??s.parentId);
    }
    for(const unresolved of view.graph.unresolved){
      graph.diagnostics.push({code:'unresolved-reference',message:unresolved.url,source:nodes.get(unresolved.source)?.source??undefined});
    }
  }
  const edgeIds=new Set<string>();
  const addEdge=(source:string,target:string,kind:SpecEdge['kind'],evidence:SourceRef[])=>{
    const id=JSON.stringify([kind,source,target]);
    if(edgeIds.has(id)||!nodes.has(source)||!nodes.has(target)||!evidence.length)return;
    edgeIds.add(id);graph.edges.push({id,source,target,kind,evidence});
  };
  // Reparse source AST for exact link occurrence evidence, including reference-style links.
  for(const [path,content] of Object.entries(files)){
    const sections=parseSpec(content,path).sections;
    const byAnchor=new Map([...nodes.values()].filter(n=>n.source?.path===path&&n.kind!=='rule').map(n=>[n.source?.anchor??'',n]));
    const ast=unified().use(remarkParse).parse(content);
    const definitions=new Map<string,string>();
    visit(ast,'definition',n=>{if(!definitions.has(n.identifier))definitions.set(n.identifier,n.url);});
    const capture=(url:string,start:number|undefined,end:number|undefined)=>{
      if(start===undefined||end===undefined)return;
      const section=sections.find(s=>start>=(s.headingStart??s.start)&&start<s.end);
      const from=section&&byAnchor.get(section.anchor);
      if(!from)return;
      let target:string|undefined;
      if(url.startsWith('#')){
        try{target=byAnchor.get(decodeURIComponent(url.slice(1)))?.id;}catch{return;}
      }else target=project.links.find(l=>l.source===from.id&&l.url===url)?.target;
      if(target)addEdge(from.id,target,'reference',[{path,start,end}]);
    };
    visit(ast,'link',n=>capture(n.url,n.position?.start.offset,n.position?.end.offset));
    visit(ast,'linkReference',n=>{const url=definitions.get(n.identifier);if(url)capture(url,n.position?.start.offset,n.position?.end.offset);});
  }
  for(const edge of overview.relations.filter(e=>e.kind==='affects')){
    const delta=[...nodes.values()].find(n=>n.parentId===edge.source&&n.kind==='delta'&&n.source?.path.endsWith('/specs/'+(nodes.get(edge.target)?.title??'')+'/spec.md'));
    if(delta?.source)addEdge(edge.source,edge.target,'affects',[delta.source]);
  }
  graph.nodes=[...nodes.values()];
  validateGraph(graph);
  return graph;
}
