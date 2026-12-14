import {describe,expect,it} from 'vitest';
import {buildOpenSpec,selectOpenSpecFiles,countTasks,OVERVIEW} from '../src/openspec';

const files={
  'specs/auth/session/spec.md':'# Session\n## Requirements\n### Requirement: Timeout\nThe system SHALL expire sessions.\n#### Scenario: Idle\n- WHEN idle\n- THEN expire',
  'specs/search/spec.md':'# Search\n## Requirements\n### Requirement: Timeout\nSearch timeout differs.',
  'changes/change-timeout/proposal.md':'# Why\nIncrease session timeout.',
  'changes/change-timeout/design.md':'# Design\n## Decisions\nUse config.',
  'changes/change-timeout/tasks.md':'## Implementation\n- [x] Config\n- [ ] Tests',
  'changes/change-timeout/specs/auth/session/spec.md':'## MODIFIED Requirements\n### Requirement: Timeout\nUse a new timeout.\n#### Scenario: Idle\n- WHEN idle\n- THEN expire\n## ADDED Requirements\n### Requirement: Refresh\nRefresh session.',
  'changes/change-timeout/specs/cache/spec.md':'## ADDED Requirements\n### Requirement: Cache\nCache sessions.',
  'changes/archive/2026-01-01-old/proposal.md':'# Old'
};
describe('OpenSpec project',()=>{
  it('creates overview and detail views with explicit capability edges',()=>{
    const p=buildOpenSpec(files);
    expect(p.capabilityCount).toBe(2);expect(p.changeCount).toBe(1);
    const graph=p.views.get(OVERVIEW)!.graph;
    expect(graph.relations.filter(r=>r.kind==='affects').map(r=>r.target)).toEqual(['capability:auth/session','pending:cache']);
    expect(graph.sections.some(s=>s.id.includes('archive'))).toBe(false);
    expect(p.views.get('capability:auth/session')!.graph.sections.some(s=>s.kind==='scenario')).toBe(true);
    const change=p.views.get('change:change-timeout')!.graph;
    expect(change.sections.filter(s=>s.kind==='artifact').map(s=>s.title)).toEqual(['proposal.md','design.md','tasks.md']);
    expect(change.sections[0].body).toContain('1 / 2 tasks');
    const modified=change.sections.find(s=>s.kind==='requirement'&&s.operation==='MODIFIED')!;
    expect(modified.targetScope).toBe('capability:auth/session');
    expect(modified.targetId).toBe(p.views.get('capability:auth/session')!.graph.sections.find(s=>s.kind==='requirement')!.id);
    expect(change.sections.find(s=>s.kind==='requirement'&&s.operation==='ADDED')?.targetId).toBeUndefined();
  });
  it('namespaces anchors per document and never connects identical names across files',()=>{
    const p=buildOpenSpec({'changes/c/proposal.md':'# Intro\n[link](#intro)','changes/c/design.md':'# Intro\n[link](#intro)'});
    const g=p.views.get('change:c')!.graph;
    const refs=g.relations.filter(r=>r.kind==='reference');
    expect(refs).toHaveLength(2);expect(refs[0].source).not.toBe(refs[1].source);
    expect(refs.every(r=>r.source===r.target)).toBe(true);
  });
  it('reads one root, excludes archives and supports nested capability paths',()=>{
    expect(selectOpenSpecFiles(['repo/openspec/specs/auth/session/spec.md','repo/openspec/changes/archive/old/proposal.md','repo/src/README.md']).map(f=>f.path)).toEqual(['specs/auth/session/spec.md']);
    expect(selectOpenSpecFiles(['openspec/changes/c/tasks.md']).map(f=>f.path)).toEqual(['changes/c/tasks.md']);
    expect(()=>selectOpenSpecFiles(['a/openspec/specs/a/spec.md','b/openspec/specs/b/spec.md'])).toThrow('Multiple');
  });
  it('counts Markdown checklist items without treating fenced examples as tasks',()=>{
    expect(countTasks('- [x] done\n- [ ] todo\n  - [X] nested\n\n~~~md\n- [ ] example\n~~~')).toEqual({total:3,completed:2});
  });
  it('handles incomplete changes without missing-file errors',()=>{
    const p=buildOpenSpec({'changes/new/proposal.md':'# Why\nNew project.'});
    expect(p.changeCount).toBe(1);expect(p.views.get('change:new')!.graph.sections[0].body).toContain('No tasks.md');
  });
});

it('includes a newly created change with only a README and does not infer a capability impact',()=>{
  const request = '# Add search\n\nList matching documents.';
  const project = buildOpenSpec({'changes/add-search/README.md':request});
  expect(project.changeCount).toBe(1);
  expect(project.views.get('change:add-search')?.graph.sections).toContainEqual(
    expect.objectContaining({kind:'artifact',title:'README.md',body:request}));
  expect(project.views.get(OVERVIEW)?.graph.relations.some(relation=>relation.kind==='affects')).toBe(false);
});
