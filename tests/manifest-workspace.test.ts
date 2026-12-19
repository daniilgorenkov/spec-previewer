import { expect, test } from 'vitest';
import { parseArchitecture } from '../src/architecture-contract';
import { adaptArchitecture } from '../src/architecture-adapter';
import { architectureNeighborhood, buildManifestWorkspace } from '../src/manifest-workspace';

const contract = parseArchitecture(`
version: 1
modules:
  - {id: a, name: A, origin: declared, evidence: [], specs: [], implementation: []}
  - id: child
    name: Child
    parentId: a
    origin: discovered
    evidence: [{path: notes.md}]
    specs:
      - {format: openspec, path: openspec/specs/current/spec.md, anchor: requirement-search}
      - {format: markdown, path: notes.md}
      - {format: markdown, path: missing.md}
    implementation: []
  - {id: b, name: B, origin: declared, evidence: [], specs: [], implementation: []}
  - {id: p, name: Proposed, origin: proposed, evidence: [], specs: [], implementation: []}
relations:
  - {id: child-b, source: child, target: b, type: calls, origin: discovered, evidence: [{path: notes.md}]}
  - {id: b-child, source: b, target: child, type: depends_on, origin: declared, evidence: []}
`);
const current = '# Current\n\n### Requirement: Search\n\n#### Scenario: Example\n\n**WHEN** needed\n';
const bound = {'openspec/specs/current/spec.md':{text:current},'notes.md':{text:'# Notes'}};

test('preserves independent roots, nested IDs and cyclic semantic edges with original provenance',()=>{
  const graph = adaptArchitecture(contract);
  expect(graph.view().visible.map(node=>node.id)).toEqual(['a','b','p']);
  expect(graph.view('a').visible.map(node=>node.id)).toEqual(['child']);
  expect(graph.ancestry('child').map(node=>node.id)).toEqual(['a','child']);
  expect(graph.view().edges.map(edge=>[edge.source,edge.target,edge.kind])).toEqual([['a','b','calls'],['b','a','depends_on']]);
  expect(graph.view().edges[0].originals[0]).toMatchObject({source:'child',origin:'discovered',evidence:[{path:'notes.md'}]});
  expect(graph.view('a').edges).toEqual([]);
});

test('projects explicit parent connections without turning containment into a relation',()=>{
  const graph = adaptArchitecture({...contract,relations:[...contract.relations,
    {id:'parent-child',source:'a',target:'child',type:'calls',origin:'declared',evidence:[]},
  ]});
  expect(graph.view('a').edges.map(edge=>[edge.source,edge.target,edge.kind])).toEqual([['a','child','calls']]);
  expect(graph.view().edges.map(edge=>edge.originals[0].id)).not.toContain('parent-child');
});

test('resolves multiple documents and anchors independently, including unresolved bindings',()=>{
  const workspace = buildManifestWorkspace(contract,bound,{'specs/current/spec.md':current});
  const specs = workspace.specifications.get('child')!;
  expect(specs[0].result).toMatchObject({text:expect.stringContaining('Scenario: Example'),focus:expect.stringContaining('requirement-search')});
  expect(specs[1].result).toMatchObject({text:'# Notes'});
  expect(specs[2].result).toHaveProperty('error');
  expect(workspace.coverage).toMatchObject({total:3,bound:1,unbound:2});
  expect(workspace.unresolved).toBe(1);
});

test('maps active deltas through bound current paths and retains unmapped changes',()=>{
  const workspace = buildManifestWorkspace(contract,bound,{
    'specs/current/spec.md':current,
    'changes/one/specs/current/spec.md':'## REMOVED Requirements\n\n### Requirement: Search\n',
    'changes/two/specs/current/spec.md':'## MODIFIED Requirements\n\n### Requirement: Search\n',
    'changes/unmapped/specs/new/spec.md':'## ADDED Requirements\n\n### Requirement: Export\n',
  });
  expect(workspace.changes.map(change=>change.id)).toEqual(['change:one','change:two','change:unmapped']);
  expect(workspace.changes[0].mappings[0]).toMatchObject({moduleId:'child',impact:{operations:[{operation:'REMOVED'}]}});
  expect(workspace.changes[2].unmapped).toEqual(['No module binds openspec/specs/new/spec.md']);
  expect(workspace.scope().changeEdges.map(edge=>edge.target)).toEqual(['a','a']);
  expect(workspace.scope('a').changeEdges.map(edge=>edge.target)).toEqual(['child','child']);
  expect(workspace.modules.has('new')).toBe(false);
});

test('focus traverses explicit relationships in both directions for at most two hops',()=>{
  const edges = [
    {source:'b',target:'a'}, {source:'b',target:'c'},
    {source:'a',target:'d'}, {source:'e',target:'d'},
    {source:'c',target:'f'}, {source:'d',target:'a'},
    {source:'unrelated',target:'elsewhere'},
  ];
  expect([...architectureNeighborhood(edges,'a',1)].sort()).toEqual(['a','b','d']);
  expect([...architectureNeighborhood(edges,'a',2)].sort()).toEqual(['a','b','c','d','e']);
  expect([...architectureNeighborhood(edges,'isolated',2)]).toEqual(['isolated']);
  expect(edges).toHaveLength(7);
});
