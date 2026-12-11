import {describe,it,expect} from 'vitest';
import {analyzeArchitecture,layoutArchitecture,NODE_WIDTH,NODE_HEIGHT} from '../src/architecture-layout';
import type {OverlayNode,OverlayEdge} from '../src/change-overlay';
const node=(id:string,kind:OverlayNode['kind']='current'):OverlayNode=>({id,title:id,kind,source:null});
const edge=(source:string,target:string,kind:OverlayEdge['kind']='reference',proposed=false):OverlayEdge=>({id:source+target+kind,source,target,kind,proposed,evidence:[],edgeIds:[]});
const input={nodes:['a','b','c','d','e','isolated'].map(id=>node(id)),edges:[edge('a','b'),edge('b','c'),edge('e','d','depends_on')]};
describe('architecture layout',()=>{
 it('ranks reach and separates disconnected components',()=>{
  const a=analyzeArchitecture(input);
  expect(a.components).toEqual([['a','b','c'],['d','e'],['isolated']]);
  expect(a.score.get('a')).toBe(2);
  expect(a.score.get('d')).toBe(1);
 });
 it('places documented direction top to bottom, including reversed dependency influence',async()=>{
  const {positions:p}=await layoutArchitecture(input);
  expect(p.get('a')!.y).toBeLessThan(p.get('b')!.y);
  expect(p.get('b')!.y).toBeLessThan(p.get('c')!.y);
  expect(p.get('d')!.y).toBeLessThan(p.get('e')!.y);
 });
 it('condenses cycles without losing nodes',async()=>{
  const g={nodes:[node('a'),node('b'),node('c')],edges:[edge('a','b'),edge('b','a'),edge('b','c')]};
  const a=analyzeArchitecture(g);
  expect(a.sccs).toEqual([['a','b'],['c']]);
  const {positions:p}=await layoutArchitecture(g);
  expect(p.get('a')!.y).toBe(p.get('b')!.y);
  expect(p.get('c')!.y).toBeGreaterThan(p.get('a')!.y);
 });
 it('packs a large cycle into multiple rows without overlap',async()=>{
  const ids = Array.from({length:10},(_,i)=>'module-'+i);
  const {positions} = await layoutArchitecture({nodes:ids.map(id=>node(id)),edges:ids.map((id,i)=>edge(id,ids[(i+1)%ids.length]))});
  expect(new Set([...positions.values()].map(point=>point.y)).size).toBeGreaterThan(1);
  expect(new Set([...positions.values()].map(point=>point.x+':'+point.y)).size).toBe(ids.length);
 });
 it('keeps current coordinates stable and places changes nearby without overlaps',async()=>{
  const base=await layoutArchitecture(input);
  const extended={nodes:[...input.nodes,node('change','change'),node('new','pending')],edges:[...input.edges,edge('change','a','affects',true),edge('change','new','affects',true)]};
  const result=await layoutArchitecture(extended);
  for(const [id,p] of base.positions)expect(result.positions.get(id)).toEqual(p);
  const a=result.positions.get('a')!,c=result.positions.get('change')!;
  expect(Math.hypot(a.x-c.x,a.y-c.y)).toBeLessThan(800);
  const points=[...result.positions.values()];
  for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)expect(Math.abs(points[i].x-points[j].x)>=NODE_WIDTH||Math.abs(points[i].y-points[j].y)>=NODE_HEIGHT).toBe(true);
  expect([...(await layoutArchitecture(extended)).positions]).toEqual([...result.positions]);
 });
 it('handles 100 isolated nodes without fabricating edges',async()=>{
  const result=await layoutArchitecture({nodes:Array.from({length:100},(_,i)=>node('n'+i)),edges:[]});
  expect(result.positions.size).toBe(100);
  expect(result.components).toHaveLength(100);
 },20000);
});
