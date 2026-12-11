import {describe,it,expect} from 'vitest';
import {adaptOpenSpec} from '../src/unified-adapter';
import {buildOverlay} from '../src/change-overlay';
const files={
 'specs/a/spec.md':'# A\n\n### Requirement: Existing\n\nSee [B](../b/spec.md).\n',
 'specs/b/spec.md':'# B\n',
 'changes/one/specs/a/spec.md':'## MODIFIED Requirements\n\n### Requirement: Existing\n\nSee [B](../../../../specs/b/spec.md).\n\n## REMOVED Requirements\n\n### Requirement: Old\n',
 'changes/two/specs/a/spec.md':'## RENAMED Requirements\n\n### Requirement: Other\n',
 'changes/two/specs/new/spec.md':'## ADDED Requirements\n\n### Requirement: New\n',
};
describe('changes overlay',()=>{
 it('keeps current modules and adds pending modules and active changes without root edges',()=>{
  const graph=adaptOpenSpec(files),before=JSON.stringify(graph),view=buildOverlay(graph);
  expect(view.nodes.filter(n=>n.kind==='current').map(n=>n.title)).toEqual(['a','b']);
  expect(view.nodes.filter(n=>n.kind==='pending').map(n=>n.title)).toEqual(['new']);
  expect(view.nodes.filter(n=>n.kind==='change')).toHaveLength(2);
  expect(view.impacts.filter(i=>i.moduleId==='capability:a')).toHaveLength(2);
  expect(view.impacts.flatMap(i=>i.operations.map(o=>o.operation)).sort()).toEqual(['ADDED','MODIFIED','REMOVED','RENAMED']);
  expect(view.edges.filter(e=>e.kind==='affects')).toHaveLength(3);
  expect(view.edges.some(e=>e.proposed&&e.kind==='reference'&&e.source==='capability:a'&&e.target==='capability:b')).toBe(true);
  expect(JSON.stringify(graph)).toBe(before);
 });
 it('hides all proposals without changing current architecture',()=>{
  const view=buildOverlay(adaptOpenSpec(files),new Set());
  expect(view.nodes.map(n=>n.title)).toEqual(['a','b']);
  expect(view.impacts).toEqual([]);
  expect(view.edges).toHaveLength(1);
  expect(view.edges[0].proposed).toBe(false);
 });
 it('filters individual changes and their pending modules and relations',()=>{
  const view=buildOverlay(adaptOpenSpec(files),new Set(['change:one']));
  expect(view.nodes.some(n=>n.title==='new'||n.title==='two')).toBe(false);
  expect(view.impacts).toHaveLength(1);
  expect(view.edges.filter(e=>e.kind==='affects')).toHaveLength(1);
 });
});
