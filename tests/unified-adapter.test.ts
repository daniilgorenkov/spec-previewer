import { describe, it, expect } from 'vitest';
import { adaptOpenSpec } from '../src/unified-adapter';
import { projectGraph } from '../src/graph';

const path='specs/registration/spec.md';
const source='# Registration\r\n\r\n## Requirements\r\n\r\n### Requirement: Create account\r\n\r\nThe system SHALL NOT create duplicate accounts.\r\n\r\nUsers MAY register.\r\n\r\n#### Scenario: Duplicate email\r\n\r\n- **GIVEN** an existing email\r\n- **WHEN** the form is submitted\r\n- **THEN** the system rejects the request\r\n\r\n[Requirement](#requirement-create-account)\r\n';

describe('unified OpenSpec adapter',()=>{
  it('retains a single module, nested scenarios and explicit rules',()=>{
    const graph=adaptOpenSpec({[path]:source});
    expect(graph.nodes.filter(n=>n.kind==='module')).toHaveLength(1);
    const requirement=graph.nodes.find(n=>n.kind==='requirement')!;
    const scenario=graph.nodes.find(n=>n.kind==='scenario')!;
    expect(projectGraph(graph,requirement.id).children.map(n=>n.kind)).toContain('scenario');
    expect(graph.nodes.filter(n=>n.kind==='rule').map(n=>n.rule?.kind)).toEqual(['prohibition','permission']);
    expect(scenario.scenario?.clauses.map(c=>c.role)).toEqual(['given','when','then']);
    expect(scenario.parentId).toBe(requirement.id);
    expect(source.slice(requirement.source!.start,requirement.source!.end)).toMatch(/^### Requirement:/);
    for(const n of graph.nodes.filter(n=>n.kind==='rule'))expect(source.slice(n.source!.start,n.source!.end)).toBe(n.body);
    expect(graph.edges.some(e=>e.source===scenario.id&&e.target===requirement.id&&source.slice(e.evidence[0].start,e.evidence[0].end).startsWith('[Requirement]'))).toBe(true);
  });
  it('does not classify a rejected outcome as a prohibition',()=>{
    const graph=adaptOpenSpec({[path]:source.replace('The system SHALL NOT create duplicate accounts.','')});
    expect(graph.nodes.filter(n=>n.rule?.kind==='prohibition')).toHaveLength(0);
  });
  it('supports empty workspaces',()=>{
    const graph=adaptOpenSpec({});
    expect(projectGraph(graph,graph.rootId).children.length).toBeGreaterThan(0);
  });
});
