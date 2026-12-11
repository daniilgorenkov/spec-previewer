import { describe, it, expect } from 'vitest';
import { projectArchitecture } from '../src/architecture';
import { adaptOpenSpec } from '../src/unified-adapter';
import type { SpecGraph } from '../src/graph';

const files={
  'specs/a/spec.md':'# A\n\n## Requirements\n\n### Requirement: Search\n\nSee [B](../b/spec.md#requirement-store).\n\n#### Scenario: Example\n\nSee [B](../b/spec.md).\n',
  'specs/b/spec.md':'# B\n\n## Requirements\n\n### Requirement: Store\n\nThe system SHALL store records.\n',
  'specs/isolated/spec.md':'# Isolated\n',
  'changes/update/specs/a/spec.md':'## MODIFIED Requirements\n\n### Requirement: Search\n\nSee [B](../../../../specs/b/spec.md).\n',
  'changes/update/specs/new/spec.md':'## ADDED Requirements\n\n### Requirement: Export\n',
};

describe('architecture projection',()=>{
  it('keeps current modules including isolated modules, without root or proposed nodes',()=>{
    const result=projectArchitecture(adaptOpenSpec(files));
    expect(result.modules.map(m=>m.title)).toEqual(['a','b','isolated']);
    expect(result.modules[0]).toMatchObject({requirementCount:1,scenarioCount:1});
    expect(result.edges).toHaveLength(1);
  });
  it('aggregates descendant links and retains exact evidence and original edge IDs',()=>{
    const graph=adaptOpenSpec(files);
    const edge=projectArchitecture(graph).edges[0];
    expect(edge).toMatchObject({source:'capability:a',target:'capability:b',kind:'reference'});
    expect(edge.edgeIds).toHaveLength(2);
    expect(edge.evidence.map(e=>files['specs/a/spec.md'].slice(e.start,e.end))).toEqual(['[B](../b/spec.md#requirement-store)','[B](../b/spec.md)']);
  });
  it('preserves direction and relation kind without adding containment edges',()=>{
    const graph=adaptOpenSpec(files);
    const evidence=[{path:'specs/b/spec.md',start:0,end:3}];
    graph.edges.push({id:'reverse',source:'capability:b',target:'capability:a',kind:'reference',evidence});
    graph.edges.push({id:'dependency',source:'capability:a',target:'capability:b',kind:'depends_on',evidence});
    graph.edges.push({id:'internal',source:'capability:a',target:'capability:a',kind:'reference',evidence});
    const result=projectArchitecture(graph);
    expect(result.edges).toHaveLength(3);
    expect(result.edges.some(e=>e.source==='capability:b'&&e.target==='capability:a')).toBe(true);
    expect(result.edges.some(e=>e.kind==='depends_on')).toBe(true);
  });
  it('does not mutate the canonical graph',()=>{
    const graph=adaptOpenSpec(files),before=JSON.stringify(graph);
    const result=projectArchitecture(graph);
    result.modules[0].source.start=999;
    result.edges[0].evidence[0].start=999;
    expect(JSON.stringify(graph)).toBe(before);
  });
  it('handles empty and 50-module graphs without invented edges',()=>{
    expect(projectArchitecture(adaptOpenSpec({}))).toEqual({modules:[],edges:[]});
    const large=Object.fromEntries(Array.from({length:50},(_,i)=>['specs/module-'+i+'/spec.md','# Module '+i+'\n']));
    const result=projectArchitecture(adaptOpenSpec(large));
    expect(result.modules).toHaveLength(50);
    expect(result.edges).toEqual([]);
  });
  it('rejects invalid canonical graphs',()=>{
    const graph:SpecGraph=adaptOpenSpec(files);
    graph.nodes.find(n=>n.id==='capability:a')!.parentId='missing';
    expect(()=>projectArchitecture(graph)).toThrow('Missing parent');
  });
});
