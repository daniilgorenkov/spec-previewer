import ELK from 'elkjs/lib/elk.bundled.js';
import { MarkerType, Position, type Node, type Edge } from '@xyflow/react';
import type { Spec } from './parser';
const elk = new ELK();
export async function layoutSpec(spec: Spec): Promise<{ nodes: Node[]; edges: Edge[] }> {
  const result = await elk.layout({ id: 'root', layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': 'DOWN', 'elk.spacing.nodeNode': '32', 'elk.layered.spacing.nodeNodeBetweenLayers': '72' }, children: spec.sections.map(s => ({ id: s.id, width: 210, height: 66 })), edges: spec.relations.filter(r => r.kind === 'hierarchy').map(r => ({ id: r.id, sources: [r.source], targets: [r.target] })) });
  const positions = new Map(result.children?.map(n => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }]));
  return {
    nodes: spec.sections.map(s => ({ id: s.id, position: positions.get(s.id) ?? { x: 0, y: 0 }, data: { label: s.title }, sourcePosition: Position.Bottom, targetPosition: Position.Top, style: { width: 210, height: 66, display: 'flex', alignItems: 'center', justifyContent: 'center' }, className: s.depth === 0 ? 'doc-node' : 'heading-node level-' + s.depth, connectable: false })),
    edges: spec.relations.map(r => ({ id: r.id, source: r.source, target: r.target, type: 'smoothstep', style: r.kind === 'reference' ? { stroke: '#4f9cf9', strokeWidth: 2, strokeDasharray: '6 4' } : { stroke: '#8492a7', strokeWidth: 1.5 }, markerEnd: r.kind === 'reference' ? { type: MarkerType.ArrowClosed, color: '#4f9cf9' } : undefined }))
  };
}
