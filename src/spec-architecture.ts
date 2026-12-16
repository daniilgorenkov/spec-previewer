import { unified } from 'unified';
import remarkParse from 'remark-parse';
import {
  parseArchitectureDeclaration, validateArchitecture,
  type ArchitectureContract, type Evidence,
} from './architecture-contract.ts';

const markdown = unified().use(remarkParse);
const currentSpec = /^specs\/.+\/spec\.md$/;
const deltaSpec = /^changes\/(?!archive\/)([^/]+)\/specs\/.+\/spec\.md$/;
const marker = /(?:`{3,}|~{3,})[ \t]*yaml[ \t]+architecture\b/;

type Fence = {text:string; ref:Evidence; error?:string; origin?:'declared'|'proposed'};
type ArchitectureInputs = {current:Fence[]; changes:Map<string,Fence[]>};

export function readSpecArchitecture(files:Record<string,string>):ArchitectureInputs {
  const current:Fence[] = [];
  const changes = new Map<string,Fence[]>();
  for (const [path, source] of Object.entries(files).sort(([a],[b])=>a.localeCompare(b))) {
    const change = deltaSpec.exec(path)?.[1];
    if ((!change && !currentSpec.test(path)) || !marker.test(source)) continue;
    const lines = source.split(/\r\n|\n|\r/);
    for (const node of markdown.parse(source).children) {
      if (node.type !== 'code' || node.lang !== 'yaml' || node.meta?.trim().split(/\s+/)[0] !== 'architecture' || !node.position) continue;
      const {start,end} = node.position;
      const ref = {path:'openspec/'+path,startLine:start.line,endLine:end.line};
      const opener = /^ {0,3}(`{3,}|~{3,})/.exec(lines[start.line-1])?.[1];
      const closer = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lines[end.line-1])?.[1];
      let error;
      if (node.meta.trim() !== 'architecture') error = 'Expected fence info string yaml architecture';
      else if (!opener || !closer?.startsWith(opener) || start.line === end.line) error = 'Unclosed architecture fence';
      const fence = {text:node.value,ref,error};
      if (change) {
        const list = changes.get(change) ?? [];
        list.push(fence);
        changes.set(change,list);
      } else current.push(fence);
    }
  }
  return {current,changes};
}

export function composeSpecArchitecture(base:ArchitectureContract|undefined, fences:Fence[],
  origin:'declared'|'proposed'):ArchitectureContract|undefined {
  if (!fences.length) return base;
  const modules = new Map(base?.modules.map(record=>[record.id,record]));
  const relations = new Map(base?.relations.map(record=>[record.id,record]));
  const moduleOperations = new Map<string,string>();
  const relationOperations = new Map<string,string>();
  const bindings:{id:string; path:string; location:string}[] = [];

  function edit<T extends {id:string}>(records:Map<string,T>, operations:Map<string,string>,
    additions:T[], removals:string[], location:string) {
    for (const id of [...additions.map(record=>record.id),...removals]) {
      const previous = operations.get(id);
      if (previous) throw new Error('conflicting operations for '+id+' (also declared at '+previous+')');
      operations.set(id,location);
    }
    for (const id of removals) {
      // A tombstone can outlive a removed legacy manifest entry.
      records.delete(id);
    }
    for (const record of additions) records.set(record.id,record);
  }

  for (const {text,ref,error,origin:fenceOrigin} of fences) {
    const location = ref.path+':'+ref.startLine;
    try {
      if (error) throw new Error(error);
      const declaration = parseArchitectureDeclaration(text,ref,fenceOrigin ?? origin);
      edit(modules,moduleOperations,declaration.modules,declaration.removeModules,location);
      edit(relations,relationOperations,declaration.relations,declaration.removeRelations,location);
      for (const id of declaration.affects) bindings.push({id,path:ref.path,location});
    } catch (error) {
      throw new Error(location+' — '+(error as Error).message);
    }
  }

  for (const {id,path,location} of bindings) {
    const module = modules.get(id);
    if (!module) throw new Error(location+' — affects unknown module '+id);
    if (!module.specs.some(spec=>spec.format==='openspec' && spec.path===path && !spec.anchor)) {
      modules.set(id,{...module,specs:[...module.specs,{format:'openspec',path}]});
    }
  }
  try {
    return validateArchitecture({version:1,modules:[...modules.values()],relations:[...relations.values()]});
  } catch (error) {
    const owners = [...new Set(fences.map(({ref})=>ref.path+':'+ref.startLine))];
    throw new Error(owners.join(', ')+' — '+(error as Error).message);
  }
}


export function composeProjectedArchitecture(base:ArchitectureContract|undefined,inputs:ArchitectureInputs,
  change:string,projectedFiles:Record<string,string>) {
  const previous = new Map(inputs.current.map(fence=>[fenceKey(fence.ref.path,fence),fence]));
  const prefix = 'openspec/changes/'+change+'/';
  const proposed = new Map(inputs.changes.get(change)?.map(fence=>[
    fenceKey('openspec/'+fence.ref.path.slice(prefix.length),fence),fence,
  ]));
  const fences = readSpecArchitecture(projectedFiles).current.map((projected):Fence=>{
    const key = fenceKey(projected.ref.path,projected);
    const existing = previous.get(key);
    if (existing) return existing;
    const source = proposed.get(key);
    if (source) return {...source,origin:'proposed'};
    throw new Error(projected.ref.path+':'+projected.ref.startLine+' — Cannot trace a projected architecture fence to its source.');
  });
  return {contract:composeSpecArchitecture(base,fences,'declared'),hasDeclarations:fences.length>0};
}

function fenceKey(path:string,{text,error}:Fence) {
  return JSON.stringify([path,text,error]);
}
