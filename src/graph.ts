export type NodeKind = 'project' | 'group' | 'module' | 'requirement' | 'scenario' | 'rule' | 'section' | 'change' | 'artifact' | 'delta' | 'task';
export type SourceRef = { path: string; start: number; end: number; anchor?: string };
export type RuleKind = 'obligation' | 'permission' | 'prohibition' | 'constraint' | 'unspecified';
export type ScenarioContent = { clauses: { role: 'given' | 'when' | 'then' | 'and' | 'other'; text: string; source: SourceRef }[] };
export type SpecNode = {
  id: string;
  kind: NodeKind;
  title: string;
  parentId: string | null;
  body: string;
  source: SourceRef | null;
  bodySource?: SourceRef;
  scenario?: ScenarioContent;
  rule?: { kind: RuleKind; text: string };
  metadata?: Record<string, unknown>;
};
export type SpecEdge = {
  id: string;
  source: string;
  target: string;
  kind: 'reference' | 'affects' | 'depends_on' | 'conflicts_with' | 'implements';
  evidence: SourceRef[];
};
export type SpecGraph = {
  schemaVersion: 1;
  rootId: string;
  nodes: SpecNode[];
  edges: SpecEdge[];
  diagnostics: { code: string; message: string; source?: SourceRef }[];
};

function validSource(ref: SourceRef): boolean {
  return !!ref.path && !ref.path.includes('\\') && !/^[a-zA-Z]:/.test(ref.path)
    && !ref.path.split('/').some(part => !part || part === '.' || part === '..')
    && Number.isSafeInteger(ref.start) && Number.isSafeInteger(ref.end)
    && ref.start >= 0 && ref.end >= ref.start;
}

/** Validate structural invariants, not the semantic truth of the underlying text. */
export function validateGraph(graph: SpecGraph): void {
  if (graph.schemaVersion !== 1) throw new Error('Unsupported graph version');
  const nodes = new Map<string, SpecNode>();
  for (const node of graph.nodes) {
    if (!node.id || nodes.has(node.id)) throw new Error('Duplicate or empty node ID: ' + node.id);
    nodes.set(node.id, node);
    if (node.source && !validSource(node.source)) throw new Error('Invalid source: ' + node.id);
    if (node.bodySource && (!validSource(node.bodySource) || !node.source
      || node.source.path !== node.bodySource.path || node.bodySource.start < node.source.start
      || node.bodySource.end > node.source.end)) throw new Error('Invalid body source: ' + node.id);
    for (const clause of node.scenario?.clauses ?? []) {
      if (!validSource(clause.source)) throw new Error('Invalid clause source: ' + node.id);
    }
  }
  if (!nodes.has(graph.rootId) || nodes.get(graph.rootId)?.parentId !== null) throw new Error('Invalid root');
  for (const node of graph.nodes) {
    if (node.id !== graph.rootId && (node.parentId === null || !nodes.has(node.parentId)))
      throw new Error('Missing parent: ' + node.id);
  }
  const done = new Set<string>();
  for (const node of graph.nodes) {
    const chain = new Set<string>();
    let cursor: string | null = node.id;
    while (cursor !== null && !done.has(cursor)) {
      if (chain.has(cursor)) throw new Error('Containment cycle: ' + cursor);
      chain.add(cursor);
      cursor = nodes.get(cursor)!.parentId;
    }
    for (const id of chain) done.add(id);
  }
  const edgeIds = new Set<string>();
  for (const edge of graph.edges) {
    if (!edge.id || edgeIds.has(edge.id)) throw new Error('Duplicate or empty edge ID: ' + edge.id);
    edgeIds.add(edge.id);
    if (!nodes.has(edge.source) || !nodes.has(edge.target)) throw new Error('Missing edge endpoint: ' + edge.id);
    if (!edge.evidence.length || !edge.evidence.every(validSource)) throw new Error('Missing or invalid edge evidence: ' + edge.id);
  }
  for (const diagnostic of graph.diagnostics) {
    if (diagnostic.source && !validSource(diagnostic.source)) throw new Error('Invalid diagnostic source');
  }
}

export type GraphProjection = {
  focus: SpecNode;
  breadcrumbs: SpecNode[];
  children: SpecNode[];
  edges: SpecEdge[];
  externalEdges: SpecEdge[];
};

/** A read-only view over the focus node and its immediate children. */
export function projectGraph(graph: SpecGraph, focusId: string): GraphProjection {
  validateGraph(graph);
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const focus = byId.get(focusId);
  if (!focus) throw new Error('Unknown focus: ' + focusId);
  const breadcrumbs: SpecNode[] = [];
  let cursor: SpecNode | undefined = focus;
  while (cursor) {
    breadcrumbs.push(cursor);
    cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId);
  }
  breadcrumbs.reverse();
  const children = graph.nodes.filter(node => node.parentId === focus.id);
  const visible = new Set([focus.id, ...children.map(node => node.id)]);
  return {
    focus, breadcrumbs, children,
    edges: graph.edges.filter(edge => visible.has(edge.source) && visible.has(edge.target)),
    externalEdges: graph.edges.filter(edge => visible.has(edge.source) !== visible.has(edge.target)),
  };
}

/** Retain focus after a refresh, otherwise use the closest surviving ancestor. */
export function restoreFocus(previous: SpecGraph, next: SpecGraph, focusId: string): string {
  validateGraph(previous);
  validateGraph(next);
  const nextIds = new Set(next.nodes.map(node => node.id));
  const oldNodes = new Map(previous.nodes.map(node => [node.id, node]));
  let cursor: string | null = focusId;
  while (cursor !== null) {
    if (nextIds.has(cursor)) return cursor;
    cursor = oldNodes.get(cursor)?.parentId ?? null;
  }
  return next.rootId;
}
