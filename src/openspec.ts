import { parseSpec, type Section, type Spec, type DeltaOperation, type SectionKind } from './parser';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';
import { toString } from 'mdast-util-to-string';

export type ProjectFiles = Record<string, string>;
export type View = { title: string; graph: Spec };
export type ProjectReference = { source: string; target: string; sourceScope: string; targetScope: string; url: string };
export type OpenSpecProject = { links: ProjectReference[]; views: Map<string, View>; capabilityCount: number; changeCount: number };
export const OVERVIEW = 'overview';

const canonicalPattern = /^specs\/(.+)\/spec\.md$/;
const deltaPattern = /^changes\/([^/]+)\/specs\/(.+)\/spec\.md$/;
const artifactPattern = /^changes\/([^/]+)\/(proposal|design|tasks|architecture|README)\.md$/;

function validPath(path: string) {
  return !path.split('/').some(part => !part || part === '.' || part === '..');
}
export function supportedPath(path: string) {
  if (!validPath(path) || path.startsWith('changes/archive/')) return false;
  return canonicalPattern.test(path) || deltaPattern.test(path) || artifactPattern.test(path);
}

/** Browser directory picker paths -> paths relative to one OpenSpec directory. */
export function selectOpenSpecFiles(paths: string[]): { inputPath: string; path: string }[] {
  const candidates = paths.map(inputPath => {
    const parts = inputPath.split('/');
    const index = parts.findIndex((part, i) => part === 'openspec' && ['specs','changes'].includes(parts[i + 1]));
    if (index >= 0) return { inputPath, root: parts.slice(0,index + 1).join('/'), path: parts.slice(index + 1).join('/') };
    const fallback = parts[0] === 'specs' || parts[0] === 'changes' ? 0 :
      parts[1] === 'specs' || parts[1] === 'changes' ? 1 : -1;
    if (fallback >= 0) return { inputPath, root: parts.slice(0,fallback).join('/'), path: parts.slice(fallback).join('/') };
    return null;
  }).filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null && supportedPath(candidate.path));
  const roots = new Set(candidates.map(c => c.root));
  if (roots.size > 1) throw new Error('Multiple OpenSpec roots found. Select one openspec directory.');
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate.path)) throw new Error('Duplicate file path: ' + candidate.path);
    seen.add(candidate.path);
  }
  return candidates.map(({inputPath, path}) => ({inputPath,path})).sort((a,b) => a.path.localeCompare(b.path));
}

export function countTasks(source: string) {
  let total = 0, completed = 0;
  visit(unified().use(remarkParse).parse(source), 'listItem', item => {
    const first = item.children[0];
    if (first?.type !== 'paragraph') return;
    const match = /^\[([ xX])\](?:\s|$)/.exec(toString(first));
    if (match) { total++; if (match[1].toLowerCase() === 'x') completed++; }
  });
  return { total, completed };
}

const empty = (): Spec => ({sections:[],relations:[],unresolved:[]});
function virtual(id: string, title: string, kind: SectionKind, parentId: string | null, body = '', scope?: string): Section {
  return {id,title,kind,parentId,body,scope,anchor:'',depth:0,start:0,end:0};
}
function add(graph: Spec, section: Section) {
  graph.sections.push(section);
  if (section.parentId) graph.relations.push({id:'tree:'+section.id,source:section.parentId,target:section.id,kind:'hierarchy'});
}
function merge(graph: Spec, child: Spec) {
  graph.sections.push(...child.sections);
  graph.relations.push(...child.relations);
  graph.unresolved.push(...child.unresolved);
  (graph.crossReferences??=[]).push(...(child.crossReferences??[]));
}
const capabilityId = (name:string) => 'capability:'+name;
const changeId = (name:string) => 'change:'+name;
const pendingId = (name:string) => 'pending:'+name;
const requirementName = (title:string) => /^Requirement:\s*(.+)$/i.exec(title)?.[1].trim().replace(/\s+/g,' ');
const operationHeading = (title:string) => /^(ADDED|MODIFIED|REMOVED|RENAMED) Requirements$/i.exec(title.trim())?.[1].toUpperCase() as DeltaOperation | undefined;

/** A document's Markdown AST graph, with IDs namespaced by its relative path. */
function documentGraph(path:string, source:string, rootId:string, title:string, kind:SectionKind, scope:string, parentId:string|null): Spec {
  const original = parseSpec(source,path);
  const names = new Map(original.sections.map(s=>[s.id,s.depth===0 ? rootId : 'section:'+JSON.stringify([path,s.anchor])]));
  const operations = new Map<string,DeltaOperation>();
  const graph = empty();
  for (const s of original.sections) {
    const id = names.get(s.id)!;
    const inherited = s.parentId ? operations.get(s.parentId) : undefined;
    const operation = kind === 'delta' ? operationHeading(s.title) ?? inherited : undefined;
    if (operation) operations.set(s.id,operation);
    const sectionKind:SectionKind = s.depth===0 ? kind : requirementName(s.title) ? 'requirement' : /^Scenario:\s*/i.test(s.title) ? 'scenario' : 'section';
    graph.sections.push({...s,id,title:s.depth===0?title:s.title,kind:sectionKind,path,scope,operation,body:s.depth===0?source:s.body,parentId:s.depth===0?parentId:names.get(s.parentId!)!});
  }
  for(const r of original.relations) {
    const source=names.get(r.source)!,target=names.get(r.target)!;
    graph.relations.push({...r,source,target,id:(r.kind==='hierarchy'?'tree:':'ref:')+JSON.stringify([source,target])});
  }
  if(parentId) graph.relations.push({id:'tree:'+rootId,source:parentId,target:rootId,kind:'hierarchy'});
  graph.unresolved=original.unresolved.map(r=>({...r,source:names.get(r.source)!}));
  graph.crossReferences=original.crossReferences?.map(r=>({...r,source:names.get(r.source)!}));
  return graph;
}

export function buildOpenSpec(files: ProjectFiles): OpenSpecProject {
  const canonical = new Map<string,{path:string; source:string; graph:Spec}>();
  const changes = new Map<string,{artifacts:Map<string,string>; deltas:Map<string,string>}>();
  for(const path of Object.keys(files).sort()) {
    if(!supportedPath(path)) continue;
    const current=canonicalPattern.exec(path);
    if(current) {
      const name=current[1],id=capabilityId(name);
      canonical.set(name,{path,source:files[path],graph:documentGraph(path,files[path],id,name,'capability',id,null)});
      continue;
    }
    const delta=deltaPattern.exec(path),artifact=artifactPattern.exec(path);
    const match=delta??artifact;
    if(!match) continue;
    const change=changes.get(match[1])??{artifacts:new Map<string,string>(),deltas:new Map<string,string>()};
    if(delta) change.deltas.set(delta[2],path);
    else if(artifact) change.artifacts.set(artifact[2],path);
    changes.set(match[1],change);
  }

  const views=new Map<string,View>();
  const overview=empty();
  views.set(OVERVIEW,{title:'Project overview',graph:overview});
  add(overview,virtual('project','OpenSpec project','project',null,canonical.size+' current capabilities · '+changes.size+' active changes.\n\nSelect a capability or change and open its detailed graph.'));
  add(overview,virtual('group:specs','Current specs','group','project'));
  add(overview,virtual('group:changes','Active changes','group','project'));
  for(const [name,doc] of canonical) {
    const id=capabilityId(name);
    views.set(id,{title:'Capability · '+name,graph:doc.graph});
    const requirements=doc.graph.sections.filter(s=>s.kind==='requirement').length;
    add(overview,{...virtual(id,name,'capability','group:specs',requirements+' requirements\n\nSource: '+doc.path,id),path:doc.path});
  }

  const pending=new Set<string>();
  for(const [name,change] of changes) {
    const id=changeId(name), detail=empty();
    const tasksPath=change.artifacts.get('tasks');
    const tasks=tasksPath?countTasks(files[tasksPath]):null;
    const summary=change.deltas.size+' affected capabilities\n\n'+(tasks?tasks.completed+' / '+tasks.total+' tasks completed':'No tasks.md');
    add(overview,virtual(id,name,'change','group:changes',summary,id));
    add(detail,virtual(id,name,'change',null,summary,id));
    views.set(id,{title:'Change · '+name,graph:detail});
    for(const artifact of ['proposal','design','tasks','architecture','README']) {
      const path=change.artifacts.get(artifact);
      if(path) merge(detail,documentGraph(path,files[path],'file:'+path,artifact+'.md','artifact',id,id));
    }
    for(const [capability,path] of change.deltas) {
      const current=canonical.get(capability);
      const target=current?capabilityId(capability):pendingId(capability);
      if(!current && !pending.has(capability)) {
        if(pending.size===0) add(overview,virtual('group:pending','No current spec','group','project','These capabilities occur in deltas but have no current spec file.'));
        pending.add(capability);
        add(overview,virtual(target,capability,'capability','group:pending','Referenced by an active delta; no current spec file.'));
      }
      overview.relations.push({id:'affects:'+JSON.stringify([id,target]),source:id,target,kind:'affects',label:'affects'});
      const delta=documentGraph(path,files[path],'file:'+path,capability+' · delta','delta',id,id);
      if(current) {
        delta.sections[0].targetScope=target;
        for(const section of delta.sections) {
          if(section.kind!=='requirement'||!['MODIFIED','REMOVED'].includes(section.operation??'')) continue;
          const matches=current.graph.sections.filter(s=>s.kind==='requirement' && requirementName(s.title)===requirementName(section.title));
          if(matches.length===1) {section.targetScope=target;section.targetId=matches[0].id;}
        }
      }
      merge(detail,delta);
    }
  }
  // Resolve only explicit relative Markdown references against imported files.
  const allSections = new Map<string,Section>();
  const byLocation = new Map<string,Section>();
  const locationKey=(path:string,anchor:string|null)=>JSON.stringify([path,anchor]);
  for(const [scope,view] of views){
    if(scope===OVERVIEW)continue;
    for(const s of view.graph.sections){
      if(!s.path)continue;
      allSections.set(s.id,s);
      byLocation.set(locationKey(s.path,s.depth===0?null:s.anchor),s);
    }
  }
  const links:ProjectReference[]=[];
  const seen=new Set<string>();
  const overviewSeen=new Set<string>();
  for(const [scope,view] of views){
    if(scope===OVERVIEW)continue;
    for(const ref of view.graph.crossReferences??[]){
      const source=allSections.get(ref.source);
      if(!source?.path)continue;
      const location=resolveRelativeReference(source.path,ref.url);
      const target=location?byLocation.get(locationKey(location.path,location.anchor)):undefined;
      if(!target?.scope){view.graph.unresolved.push(ref);continue;}
      const key=JSON.stringify([source.id,target.id]);
      if(seen.has(key))continue;
      seen.add(key);
      links.push({source:source.id,target:target.id,sourceScope:scope,targetScope:target.scope,url:ref.url});
      if(scope===target.scope){
        view.graph.relations.push({id:'ref:'+key,source:source.id,target:target.id,kind:'reference'});
      }else{
        const overviewKey=JSON.stringify([scope,target.scope]);
        if(!overviewSeen.has(overviewKey)){
          overviewSeen.add(overviewKey);
          overview.relations.push({id:'ref:'+overviewKey,source:scope,target:target.scope,kind:'reference',label:'references'});
        }
      }
    }
  }
  return {views,links,capabilityCount:canonical.size,changeCount:changes.size};
}

export function resolveRelativeReference(from:string,url:string):{path:string;anchor:string|null}|null {
  const index=url.indexOf('#'), rawPath=index===-1?url:url.slice(0,index);
  try {
    if(!rawPath||rawPath.startsWith('/')||/^[a-z][a-z0-9+.-]*:/i.test(rawPath))return null;
    const parts=from.split('/').slice(0,-1);
    for(const encoded of rawPath.split('/')){
      const part=decodeURIComponent(encoded);
      if(part.includes('/')||part.includes('\\'))return null;
      if(!part||part==='.')continue;
      if(part==='..'){if(!parts.length)return null;parts.pop();}
      else parts.push(part);
    }
    return {path:parts.join('/'),anchor:index===-1?null:decodeURIComponent(url.slice(index+1))};
  }catch{return null;}
}
