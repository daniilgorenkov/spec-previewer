import { validateGraph, type SpecGraph, type SpecEdge, type SourceRef } from './graph';

export type ArchitectureModule = {
  id: string;
  title: string;
  source: SourceRef;
  requirementCount: number;
  scenarioCount: number;
};
export type ArchitectureEdge = {
  id: string;
  source: string;
  target: string;
  kind: Exclude<SpecEdge['kind'], 'affects'>;
  evidence: SourceRef[];
  /** Original canonical edges for drill-down and traceability. */
  edgeIds: string[];
};
export type ArchitectureProjection = {
  modules: ArchitectureModule[];
  edges: ArchitectureEdge[];
};

/**
 * Current architecture only. Proposed changes and synthetic pending modules
 * are intentionally excluded; a separate overlay will consume those.
 * A source-backed module is current when it is outside a change/delta subtree.
 * This is the documented architecture, not proof of implementation.
 */
export function projectArchitecture(graph: SpecGraph): ArchitectureProjection {
  validateGraph(graph);
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const owner = new Map<string, string | null>();
  const proposed = new Map<string, boolean>();
  const modules = new Map<string, ArchitectureModule>();

  // Resolve ancestry iteratively, so depth does not depend on the JS stack.
  for (const node of graph.nodes) {
    const chain: string[] = [];
    let cursor: string | null = node.id;
    while (cursor !== null && !owner.has(cursor)) {
      chain.push(cursor);
      cursor = byId.get(cursor)!.parentId;
    }
    let parentOwner = cursor === null ? null : owner.get(cursor)!;
    let inChange = cursor === null ? false : proposed.get(cursor)!;
    for (const id of chain.reverse()) {
      const n = byId.get(id)!;
      inChange = inChange || n.kind === 'change' || n.kind === 'delta';
      if (inChange) parentOwner = null;
      else if (n.kind === 'module') {
        parentOwner = n.source ? n.id : null;
        if (n.source) modules.set(n.id, {
          id: n.id, title: n.title, source: {...n.source},
          requirementCount: 0, scenarioCount: 0,
        });
      }
      owner.set(id, parentOwner);
      proposed.set(id, inChange);
    }
  }

  for (const node of graph.nodes) {
    const moduleId = owner.get(node.id);
    const module = moduleId ? modules.get(moduleId) : undefined;
    if (!module) continue;
    if (node.kind === 'requirement') module.requirementCount++;
    if (node.kind === 'scenario') module.scenarioCount++;
  }

  const edges = new Map<string, ArchitectureEdge>();
  const seenEvidence = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    if (edge.kind === 'affects') continue;
    const source = owner.get(edge.source), target = owner.get(edge.target);
    if (!source || !target || source === target) continue;
    const id = JSON.stringify([edge.kind, source, target]);
    let projected = edges.get(id);
    if (!projected) {
      projected = {id, source, target, kind: edge.kind, evidence: [], edgeIds: []};
      edges.set(id, projected);
      seenEvidence.set(id, new Set());
    }
    projected.edgeIds.push(edge.id);
    const seen = seenEvidence.get(id)!;
    for (const ref of edge.evidence) {
      const key = JSON.stringify([ref.path, ref.start, ref.end, ref.anchor ?? null]);
      if (seen.has(key)) continue;
      seen.add(key);
      projected.evidence.push({...ref});
    }
  }
  return {
    modules: [...modules.values()].sort((a,b) => a.id.localeCompare(b.id)),
    edges: [...edges.values()].sort((a,b) => a.id.localeCompare(b.id)),
  };
}
