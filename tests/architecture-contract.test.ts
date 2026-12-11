import {describe,it,expect} from 'vitest';
import {parseArchitecture,serializeArchitecture,validateArchitecture,specificationCoverage,type ArchitectureContract} from '../src/architecture-contract';
const base:ArchitectureContract={version:1,modules:[
 {id:'search',name:'Search',origin:'declared',evidence:[],specs:[{format:'openspec',path:'openspec/specs/search/spec.md'},{format:'markdown',path:'docs/filter.md'}],implementation:[{path:'src/search',kind:'directory'}]},
 {id:'rank',name:'Ranking',parentId:'search',origin:'discovered',evidence:[{path:'src/rank.py',startLine:1,endLine:12}],specs:[],implementation:[{path:'src/rank.py',kind:'file'}]},
 {id:'cache',name:'Cache',origin:'proposed',evidence:[],specs:[],implementation:[]}
],relations:[
 {id:'search-rank',source:'search',target:'rank',type:'calls',origin:'declared',evidence:[]},
 {id:'rank-search',source:'rank',target:'search',type:'reference',origin:'declared',evidence:[]}
]};
const copy=()=>structuredClone(base);
describe('architecture contract v1',()=>{
 it('round trips YAML with independent modules, nested components and cyclic relations',()=>{
  expect(parseArchitecture(serializeArchitecture(base))).toEqual(validateArchitecture(base));
 });
 it('allows an empty greenfield model',()=>{
  expect(parseArchitecture('version: 1\nmodules: []\nrelations: []\n')).toEqual({version:1,modules:[],relations:[]});
 });
 it('reports binding coverage excluding proposals',()=>{
  expect(specificationCoverage(base)).toEqual({total:2,bound:1,unbound:1,ratio:.5});
  expect(specificationCoverage({version:1,modules:[],relations:[]})).toEqual({total:0,bound:0,unbound:0,ratio:null});
 });
 it('rejects unknown versions and fields',()=>{
  expect(()=>validateArchitecture({...base,version:2})).toThrow('unsupported version');
  expect(()=>validateArchitecture({...base,extra:true})).toThrow('unknown field');
 });
 it('rejects duplicate IDs, missing parents and containment cycles',()=>{
  const a=copy();a.modules.push(a.modules[0]);expect(()=>validateArchitecture(a)).toThrow('duplicate');
  const b=copy();b.modules[0].parentId='missing';expect(()=>validateArchitecture(b)).toThrow('unknown parent');
  const c=copy();c.modules[0].parentId='rank';expect(()=>validateArchitecture(c)).toThrow('containment cycle');
 });
 it('rejects dangling and duplicate semantic relations',()=>{
  const a=copy();a.relations[0].target='missing';expect(()=>validateArchitecture(a)).toThrow('unknown relation endpoint');
  const b=copy();b.relations.push({...b.relations[0],id:'another'});expect(()=>validateArchitecture(b)).toThrow('duplicate');
 });
 it('rejects unsafe paths',()=>{
  for(const path of ['../secret','/etc/passwd','C:/secret','src//a','src/./a','src/../a','src\\a','https://example.com']){
   const a=copy();a.modules[0].implementation[0].path=path;
   expect(()=>validateArchitecture(a)).toThrow('repository-relative');
  }
 });
 it('requires evidence for discovered assertions and valid line ranges',()=>{
  const a=copy();a.modules[1].evidence=[];expect(()=>validateArchitecture(a)).toThrow('require evidence');
  const b=copy();b.modules[1].evidence[0].endLine=0;expect(()=>validateArchitecture(b)).toThrow('positive line');
 });
 it('rejects duplicate YAML keys, aliases and multiple documents',()=>{
  for(const input of ['version: 1\nversion: 1\nmodules: []\nrelations: []','version: 1\nmodules: &a []\nrelations: *a','version: 1\nmodules: []\nrelations: []\n---\nversion: 1']){
   expect(()=>parseArchitecture(input)).toThrow();
  }
 });
 it('does not mutate callers and supports deep nesting',()=>{
  const a:ArchitectureContract={version:1,modules:Array.from({length:500},(_,i)=>({id:'m'+i,name:'Module '+i,parentId:i?'m'+(i-1):undefined,origin:'declared',evidence:[],specs:[],implementation:[]})),relations:[]};
  const before=JSON.stringify(a);expect(validateArchitecture(a).modules).toHaveLength(500);expect(JSON.stringify(a)).toBe(before);
 });
});
