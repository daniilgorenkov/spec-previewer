import { parseDocument, stringify } from 'yaml';

export const ARCHITECTURE_PATH = 'architecture/architecture.yaml';
export type Origin = 'declared' | 'discovered' | 'proposed';
export type Evidence = {path:string; startLine?:number; endLine?:number};
export type Provenance = {origin:Origin; evidence:Evidence[]};
export type SpecificationBinding = {format:string; path:string; anchor?:string};
export type ImplementationBinding = {path:string; kind:'file'|'directory'};
export type ArchitectureComponent = Provenance & {
  id:string; name:string; parentId?:string; description?:string;
  specs:SpecificationBinding[]; implementation:ImplementationBinding[];
};
export const RELATION_TYPES = ['depends_on','calls','reads_from','writes_to','publishes_to','subscribes_to','reference','affects'] as const;
export type RelationType = typeof RELATION_TYPES[number];
export type ArchitectureRelation = Provenance & {
  id:string; source:string; target:string; type:RelationType; description?:string;
};
export type ArchitectureContract = {version:1; modules:ArchitectureComponent[]; relations:ArchitectureRelation[]};

type Obj=Record<string,unknown>;
function fail(at:string,message:string):never {throw new Error(at+': '+message);}
function object(value:unknown,at:string,keys:readonly string[]):Obj {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail(at,'expected object');
  const obj=value as Obj;
  for(const key of Object.keys(obj))if(!keys.includes(key))fail(at,'unknown field '+key);
  return obj;
}
function array<T>(value:unknown,at:string,read:(v:unknown,at:string)=>T):T[]{
  if(!Array.isArray(value))fail(at,'expected array');
  return value.map((v,i)=>read(v,at+'['+i+']'));
}
function str(value:unknown,at:string):string {
  if(typeof value!=='string'||!value.trim()||value.trim()!==value)fail(at,'expected nonempty trimmed string');
  return value;
}
function optional(value:unknown,at:string):string|undefined{return value===undefined?undefined:str(value,at);}
function id(value:unknown,at:string):string{
  const s=str(value,at);
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(s))fail(at,'invalid stable ID');
  return s;
}
function path(value:unknown,at:string):string{
  const s=str(value,at);
  if(/[\\\\:\x00-\x1f\x7f]/.test(s)||s.split('/').some(p=>!p||p==='.'||p==='..'))fail(at,'expected repository-relative POSIX path without traversal or trailing slash');
  return s;
}
function choice<T extends string>(value:unknown,at:string,values:readonly T[]):T{
  if(typeof value!=='string'||!values.includes(value as T))fail(at,'expected one of '+values.join(', '));
  return value as T;
}
function line(value:unknown,at:string):number{
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1)fail(at,'expected positive line number');
  return value;
}
function evidence(value:unknown,at:string):Evidence{
  const o=object(value,at,['path','startLine','endLine']);
  const p=path(o.path,at+'.path');
  if(o.startLine===undefined&&o.endLine===undefined)return {path:p};
  const startLine=line(o.startLine,at+'.startLine'),endLine=line(o.endLine,at+'.endLine');
  if(endLine<startLine)fail(at,'reversed line range');
  return {path:p,startLine,endLine};
}
function provenance(o:Obj,at:string):Provenance{
  const origin=choice(o.origin,at+'.origin',['declared','discovered','proposed'] as const);
  const refs=array(o.evidence,at+'.evidence',evidence);
  if(origin==='discovered'&&!refs.length)fail(at,'discovered records require evidence');
  return {origin,evidence:refs};
}
function unique<T>(items:T[],key:(item:T)=>string,at:string):void{
  const seen=new Set<string>();
  for(const item of items){const k=key(item);if(seen.has(k))fail(at,'duplicate '+k);seen.add(k);}
}
function moduleRecord(value:unknown,at:string):ArchitectureComponent{
  const o=object(value,at,['id','name','parentId','description','origin','evidence','specs','implementation']);
  const specs=array(o.specs,at+'.specs',(v,a)=>{
    const s=object(v,a,['format','path','anchor']);
    return {format:str(s.format,a+'.format'),path:path(s.path,a+'.path'),anchor:optional(s.anchor,a+'.anchor')};
  });
  const implementation=array(o.implementation,at+'.implementation',(v,a)=>{
    const s=object(v,a,['path','kind']);
    return {path:path(s.path,a+'.path'),kind:choice(s.kind,a+'.kind',['file','directory'] as const)};
  });
  unique(specs,s=>JSON.stringify([s.format,s.path,s.anchor]),at+'.specs');
  unique(implementation,s=>s.path,at+'.implementation');
  return {id:id(o.id,at+'.id'),name:str(o.name,at+'.name'),
    parentId:o.parentId===undefined?undefined:id(o.parentId,at+'.parentId'),
    description:optional(o.description,at+'.description'),...provenance(o,at),specs,implementation};
}
function relationRecord(value:unknown,at:string):ArchitectureRelation{
  const o=object(value,at,['id','source','target','type','description','origin','evidence']);
  return {id:id(o.id,at+'.id'),source:id(o.source,at+'.source'),target:id(o.target,at+'.target'),
    type:choice(o.type,at+'.type',RELATION_TYPES),description:optional(o.description,at+'.description'),...provenance(o,at)};
}
/** Validates untrusted decoded data, not the truth of architectural claims. No filesystem access. */
export function validateArchitecture(value:unknown):ArchitectureContract{
  const o=object(value,'architecture',['version','modules','relations']);
  if(o.version!==1)fail('architecture.version','unsupported version');
  const modules=array(o.modules,'modules',moduleRecord),relations=array(o.relations,'relations',relationRecord);
  unique(modules,m=>m.id,'modules');unique(relations,r=>r.id,'relations');
  const byId=new Map(modules.map(m=>[m.id,m]));
  for(const m of modules)if(m.parentId&&!byId.has(m.parentId))fail(m.id,'unknown parent '+m.parentId);
  const done=new Set<string>();
  for(const m of modules){
    const chain=new Set<string>();let cursor:string|undefined=m.id;
    while(cursor&&!done.has(cursor)){
      if(chain.has(cursor))fail(m.id,'containment cycle');
      chain.add(cursor);cursor=byId.get(cursor)!.parentId;
    }
    for(const n of chain)done.add(n);
  }
  for(const r of relations){
    if(!byId.has(r.source)||!byId.has(r.target))fail(r.id,'unknown relation endpoint');
    if(r.source===r.target)fail(r.id,'self relation');
  }
  unique(relations,r=>JSON.stringify([r.source,r.target,r.type]),'relations');
  return {version:1,modules,relations};
}
function decodeArchitectureYaml(text:string):unknown {
  if(text.length>2_000_000)fail('architecture','YAML exceeds size limit');
  const doc=parseDocument(text,{schema:'core',uniqueKeys:true,strict:true});
  if(doc.errors.length||doc.warnings.length)fail('YAML',[...doc.errors,...doc.warnings].map(e=>e.message).join('; '));
  return doc.toJS({maxAliasCount:0});
}
export function parseArchitecture(text:string):ArchitectureContract{
  return validateArchitecture(decodeArchitectureYaml(text));
}

export const DECLARATION_FIELDS = {
  root:['version','modules','relations','affects','removeModules','removeRelations'],
  module:['id','name','parentId','description','implementation'],
  relation:['id','source','target','type','description'],
} as const;

export function parseArchitectureDeclaration(text:string, ref:Evidence, origin:'declared'|'proposed') {
  const declaration=object(decodeArchitectureYaml(text),'declaration',DECLARATION_FIELDS.root);
  if(declaration.version!==1)fail('declaration.version','unsupported version');
  const binding={format:'openspec',path:ref.path};
  const modules=array(optionalList(declaration,'modules'),'modules',(value,at)=>{
    const fields=object(value,at,DECLARATION_FIELDS.module);
    return moduleRecord({...fields,implementation:optionalList(fields,'implementation'),
      origin,evidence:[ref],specs:[binding]},at);
  });
  const relations=array(optionalList(declaration,'relations'),'relations',(value,at)=>{
    const fields=object(value,at,DECLARATION_FIELDS.relation);
    return relationRecord({...fields,origin,evidence:[ref]},at);
  });
  const affects=array(optionalList(declaration,'affects'),'affects',id);
  const removeModules=array(optionalList(declaration,'removeModules'),'removeModules',id);
  const removeRelations=array(optionalList(declaration,'removeRelations'),'removeRelations',id);
  unique(affects,value=>value,'affects');
  if(![modules,relations,affects,removeModules,removeRelations].some(list=>list.length)) {
    fail('declaration','expected at least one operation');
  }
  return {modules,relations,affects,removeModules,removeRelations};
}

function optionalList(fields:Obj,key:string):unknown {
  return fields[key]===undefined ? [] : fields[key];
}
export function serializeArchitecture(value:ArchitectureContract):string{
  return stringify(validateArchitecture(value),{lineWidth:0});
}
/** Binding coverage is not verification of behavior or implementation. */
export function specificationCoverage(value:ArchitectureContract){
  const modules=validateArchitecture(value).modules.filter(m=>m.origin!=='proposed');
  const bound=modules.filter(m=>m.specs.length>0).length;
  return {total:modules.length,bound,unbound:modules.length-bound,ratio:modules.length?bound/modules.length:null};
}
