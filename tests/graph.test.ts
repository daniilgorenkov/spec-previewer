import { describe, it, expect } from 'vitest';
import { projectGraph, restoreFocus, validateGraph, type SpecGraph } from '../src/graph';

const source = { path: 'specs/registration/spec.md', start: 0, end: 10 };
function fixture(): SpecGraph {
  return {
    schemaVersion: 1, rootId: 'project', diagnostics: [],
    nodes: [
      { id: 'project', kind: 'project', title: 'Project', parentId: null, body: '', source: null },
      { id: 'registration', kind: 'module', title: 'Registration', parentId: 'project', body: '', source },
      { id: 'account', kind: 'requirement', title: 'Create account', parentId: 'registration', body: '', source },
      { id: 'duplicate', kind: 'scenario', title: 'Existing email', parentId: 'account', body: '', source },
      { id: 'reject', kind: 'rule', title: 'Reject duplicate', parentId: 'duplicate', body: 'MUST NOT create account', source, rule: { kind: 'prohibition', text: 'MUST NOT create account' } },
    ],
    edges: [{ id: 'ref', source: 'account', target: 'reject', kind: 'reference', evidence: [source] }],
  };
}

describe('unified graph', () => {
  it('navigates arbitrary depth with breadcrumbs and preserves the canonical graph', () => {
    const graph = fixture();
    const before = JSON.stringify(graph);
    const view = projectGraph(graph, 'duplicate');
    expect(view.breadcrumbs.map(n => n.id)).toEqual(['project', 'registration', 'account', 'duplicate']);
    expect(view.children.map(n => n.id)).toEqual(['reject']);
    expect(view.externalEdges.map(e => e.id)).toEqual(['ref']);
    expect(projectGraph(graph, 'reject').children).toEqual([]);
    expect(JSON.stringify(graph)).toBe(before);
  });
  it('rejects duplicate IDs, missing parents and cycles', () => {
    const graph = fixture();
    graph.nodes.push(graph.nodes[0]);
    expect(() => validateGraph(graph)).toThrow('Duplicate');
    graph.nodes.pop();
    graph.nodes[1].parentId = 'absent';
    expect(() => validateGraph(graph)).toThrow('Missing parent');
    graph.nodes[1].parentId = 'reject';
    expect(() => validateGraph(graph)).toThrow('Containment cycle');
  });
  it('rejects absent edge evidence and unsafe source paths', () => {
    const graph = fixture();
    graph.edges[0].evidence = [];
    expect(() => validateGraph(graph)).toThrow('evidence');
    graph.edges[0].evidence = [source];
    graph.nodes[1].source = { ...source, path: '../private.md' };
    expect(() => validateGraph(graph)).toThrow('Invalid source');
  });
  it('restores focus to a surviving ancestor after a refresh', () => {
    const previous = fixture();
    const next = fixture();
    next.nodes = next.nodes.filter(n => n.id !== 'duplicate' && n.id !== 'reject');
    next.edges = [];
    expect(restoreFocus(previous, next, 'reject')).toBe('account');
    expect(restoreFocus(previous, next, 'registration')).toBe('registration');
  });
  it('keeps visible semantic edges separate from external edges', () => {
    const graph = fixture();
    graph.edges.push({ id: 'local', source: 'account', target: 'duplicate', kind: 'reference', evidence: [source] });
    const view = projectGraph(graph, 'account');
    expect(view.edges.map(e => e.id)).toEqual(['local']);
    expect(view.externalEdges.map(e => e.id)).toEqual(['ref']);
  });
});
