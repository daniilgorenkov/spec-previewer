import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkNode } from 'elkjs/lib/elk-api';
export type Point={x:number;y:number};
export const NODE_WIDTH=240, NODE_HEIGHT=88;
type LayoutNode = {id:string; kind:'current'|'pending'|'change'};
type LayoutEdge = {source:string; target:string; kind:string; proposed:boolean};
export type LayoutInput = {nodes:LayoutNode[]; edges:LayoutEdge[]};
export function analyzeArchitecture(input:LayoutInput){
  const ids=input.nodes.filter(n=>n.kind==='current').map(n=>n.id).sort();
  const next=new Map(ids.map(id=>[id,new Set<string>()]));
  const weak=new Map(ids.map(id=>[id,new Set<string>()]));
  for(const e of input.edges){
    if(e.proposed||!next.has(e.source)||!next.has(e.target))continue;
    if(e.kind==='conflicts_with')continue;
    const [a,b]=e.kind==='depends_on'?[e.target,e.source]:[e.source,e.target];
    next.get(a)!.add(b);weak.get(a)!.add(b);weak.get(b)!.add(a);
  }
  function reach(start:string,links:Map<string,Set<string>>){
    const seen=new Set<string>(),queue=[start];
    while(queue.length){const id=queue.pop()!;if(seen.has(id))continue;seen.add(id);for(const n of links.get(id)??[])queue.push(n);}
    return seen;
  }
  const reachable=new Map(ids.map(id=>[id,reach(id,next)]));
  const score=new Map(ids.map(id=>[id,reachable.get(id)!.size-1]));
  const visited=new Set<string>(),components:string[][]=[];
  for(const id of ids){if(visited.has(id))continue;const group=[...reach(id,weak)].sort();group.forEach(n=>visited.add(n));components.push(group);}
  const sccs:string[][]=[],assigned=new Set<string>();
  for(const id of ids){if(assigned.has(id))continue;const group=[...reachable.get(id)!].filter(n=>reachable.get(n)!.has(id)).sort();group.forEach(n=>assigned.add(n));sccs.push(group);}
  const sccById=new Map<string,number>();sccs.forEach((g,i)=>g.forEach(n=>sccById.set(n,i)));
  const arcs=new Map<number,Set<number>>(sccs.map((_,i)=>[i,new Set()]));
  for(const [a,targets] of next)for(const b of targets){const x=sccById.get(a)!,y=sccById.get(b)!;if(x!==y)arcs.get(x)!.add(y);}
  const indegree=new Map(sccs.map((_,i)=>[i,0]));
  for(const targets of arcs.values())for(const t of targets)indegree.set(t,indegree.get(t)!+1);
  const rank=new Map<number,number>(sccs.map((_,i)=>[i,0]));
  const queue=[...indegree].filter(([,n])=>n===0).map(([i])=>i);
  while(queue.length){const i=queue.shift()!;for(const j of arcs.get(i)!){rank.set(j,Math.max(rank.get(j)!,rank.get(i)!+1));indegree.set(j,indegree.get(j)!-1);if(indegree.get(j)===0)queue.push(j);}}
  const order=(a:string,b:string)=>score.get(b)!-score.get(a)!||a.localeCompare(b);
  components.sort((a,b)=>Math.max(...b.map(n=>score.get(n)!))-Math.max(...a.map(n=>score.get(n)!))||a[0].localeCompare(b[0]));
  return {components,sccs,sccById,arcs,score,rank,order};
}
export async function layoutArchitecture(input:LayoutInput):Promise<{positions:Map<string,Point>;score:Map<string,number>;components:string[][]}>{
  const analysis=analyzeArchitecture(input);
  const {components,sccs,sccById,arcs,score,order}=analysis;
  const elk=new ELK();
  const positions=new Map<string,Point>();
  let x=0,y=0,rowHeight=0;
  for(const component of components){
    const groups=[...new Set(component.map(id=>sccById.get(id)!))].sort((a,b)=>order(sccs[a][0],sccs[b][0]));
    const groupSet=new Set(groups);
    const columns = (length:number) => Math.ceil(Math.sqrt(length*1.6));
    const gap = 96;
    const boxes = groups.map(i=>{
      const length = sccs[i].length;
      const cols = Math.min(length,columns(length));
      const rows = Math.ceil(length/cols);
      return {id:String(i),width:cols*(NODE_WIDTH+gap)-gap,height:rows*(NODE_HEIGHT+gap)-gap};
    });
    const result: ElkNode = await elk.layout({
      id:'component',
      layoutOptions:{'elk.algorithm':'layered','elk.direction':'DOWN','elk.edgeRouting':'ORTHOGONAL','elk.spacing.nodeNode':'116','elk.layered.spacing.nodeNodeBetweenLayers':'100','elk.layered.considerModelOrder.strategy':'NODES_AND_EDGES'},
      children:boxes,
      edges:groups.flatMap(i=>[...arcs.get(i)!].filter(j=>groupSet.has(j)).map(j=>({id:i+':'+j,sources:[String(i)],targets:[String(j)]}))),
    });
    const width=result.width??NODE_WIDTH,height=result.height??NODE_HEIGHT;
    if(x>0&&x+width>2050){x=0;y+=rowHeight+150;rowHeight=0;}
    for(const n of result.children??[]) {
      const members = sccs[Number(n.id)];
      const cols = columns(members.length);
      members.forEach((id,i)=>positions.set(id,{
        x:x+(n.x??0)+(i%cols)*(NODE_WIDTH+gap),
        y:y+(n.y??0)+Math.floor(i/cols)*(NODE_HEIGHT+gap),
      }));
    }
    x+=width+130;rowHeight=Math.max(rowHeight,height);
  }
  const occupied=(p:Point)=>[...positions.values()].some(q=>Math.abs(p.x-q.x)<NODE_WIDTH+84&&Math.abs(p.y-q.y)<NODE_HEIGHT+74);
  function place(id:string,anchor?:Point){
    const origin=anchor??{x:0,y:y+rowHeight+180};
    for(let ring=1;;ring++){
      const candidates=[{x:origin.x+(NODE_WIDTH+100)*ring,y:origin.y},{x:origin.x-(NODE_WIDTH+100)*ring,y:origin.y},{x:origin.x,y:origin.y-(NODE_HEIGHT+90)*ring},{x:origin.x,y:origin.y+(NODE_HEIGHT+90)*ring}];
      const p=candidates.find(p=>!occupied(p));if(p){positions.set(id,p);return;}
    }
  }
  for(const n of input.nodes.filter(n=>n.kind==='change').sort((a,b)=>a.id.localeCompare(b.id))){
    const targets=input.edges.filter(e=>e.source===n.id&&e.kind==='affects'&&positions.has(e.target)).map(e=>e.target).sort(order);
    place(n.id,positions.get(targets[0]));
  }
  for(const n of input.nodes.filter(n=>n.kind==='pending').sort((a,b)=>a.id.localeCompare(b.id))){
    const source=input.edges.filter(e=>e.target===n.id&&e.kind==='affects').map(e=>e.source).sort().find(id=>positions.has(id));
    place(n.id,source?positions.get(source):undefined);
  }
  return {positions,score,components};
}

/** Keep the focused component in view, with immediate children on either side. */
export function arrangeSubsystem(parent: string, children: string[], overview: ReadonlyMap<string, Point>) {
  const positions = new Map<string, Point>([[parent, {x: 0, y: 0}]]);
  const columnGap = NODE_WIDTH + 155;
  const rowGap = NODE_HEIGHT + 78;
  const ordered = [...children].sort((a, b) => {
    const first = overview.get(a);
    const second = overview.get(b);
    return (first?.y ?? 0) - (second?.y ?? 0) || (first?.x ?? 0) - (second?.x ?? 0) || a.localeCompare(b);
  });
  const columns = [ordered.filter((_, i) => i % 2 === 0), ordered.filter((_, i) => i % 2 === 1)];
  columns.forEach((column, side) => column.forEach((id, row) => {
    positions.set(id, {x: (side === 0 ? 1 : -1) * columnGap, y: (row - (column.length - 1) / 2) * rowGap});
  }));
  const changes = [...overview.keys()].filter(id => !positions.has(id));
  const below = Math.max(0, ...[...positions.values()].map(point => point.y)) + rowGap * 1.5;
  changes.forEach((id, i) => {
    const row = Math.floor(i / 3);
    const count = Math.min(3, changes.length - row * 3);
    positions.set(id, {x: (i % 3 - (count - 1) / 2) * columnGap, y: below + row * rowGap});
  });
  return positions;
}
