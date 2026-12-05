import ELK from 'elkjs/lib/elk.bundled.js';
import { MarkerType, Position, type Node, type Edge } from '@xyflow/react';
import type { Spec } from './parser';
const elk = new ELK();
export async function layoutSpec(spec: Spec): Promise<{ nodes: Node[]; edges: Edge[] }> {
  const result = await elk.layout({ id: 'root', layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': 'DOWN', 'elk.spacing.nodeNode': '32', 'elk.layered.spacing.nodeNodeBetweenLayers': '72' }, children: spec.sections.map(s => ({ id: s.id, width: 210, height: 66 })), edges: spec.relations.filter(r => r.kind === 'hierarchy').map(r => ({ id: r.id, sources: [r.source], targets: [r.target] })) });
  const positions = new Map(result.children?.map(n => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }]));
  return {
    nodes: spec.sections.map(s => ({ id: s.id, position: positions.get(s.id) ?? { x: 0, y: 0 }, data: { label: (s.operation && s.kind === 'requirement' ? s.operation + ' · ' : '') + (s.title.length > 52 ? s.title.slice(0,49) + '…' : s.title) + (s.hiddenCount ? ' · +' + s.hiddenCount : '') }, sourcePosition: Position.Bottom, targetPosition: Position.Top, style: { width: 210, height: 66, display: 'flex', alignItems: 'center', justifyContent: 'center' }, className: (s.depth === 0 ? 'doc-node' : 'heading-node level-' + s.depth) + (s.kind ? ' kind-' + s.kind : '') + (s.operation ? ' op-' + s.operation.toLowerCase() : ''), connectable: !!s.path || !s.kind })),
    edges: spec.relations.map(r => ({ id: r.id, source: r.source, target: r.target, type: 'smoothstep', label: r.label, labelStyle: {fill:'#e8edf5'}, labelBgStyle:{fill:'#263446'}, style: r.kind === 'affects' ? {stroke:'#c89b52',strokeWidth:2,strokeDasharray:'6 4'} : r.kind === 'reference' ? { stroke: '#4f9cf9', strokeWidth: 2, strokeDasharray: '6 4' } : { stroke: '#8492a7', strokeWidth: 1.5 }, markerEnd: r.kind !== 'hierarchy' ? { type: MarkerType.ArrowClosed, color: r.kind === 'affects' ? '#c89b52' : '#4f9cf9' } : undefined }))
  };
}
