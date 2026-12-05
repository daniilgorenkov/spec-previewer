import {describe,it,expect} from 'vitest';
import {addChild,addReference,collapseGraph,createCapability,replaceBody} from '../src/editor';
import {parseSpec} from '../src/parser';
import {buildOpenSpec,resolveRelativeReference,OVERVIEW} from '../src/openspec';

describe('graph editing',()=>{
  it('edits a direct body without changing neighboring headings or CRLF',()=>{
    const source='# A\r\nold\r\n## Child\r\nkeep\r\n# B\r\nkeep too\r\n';
    const result=replaceBody(source,'a','new\nbody');
    expect(result).toBe('# A\r\n\r\nnew\r\nbody\r\n\r\n## Child\r\nkeep\r\n# B\r\nkeep too\r\n');
    expect(()=>replaceBody(source,'a','# New heading')).toThrow();
    expect(()=>replaceBody(source,'a','~~~')).toThrow();
  });
  it('inserts a child after the subtree, not after its next sibling',()=>{
    const src='# A\n## Existing\ntext\n# B\ntext';
    const result=addChild(src,'a','New module');
    expect(parseSpec(result.source).sections.map(s=>[s.title,s.parentId])).toEqual([['spec.md',null],['A','document'],['Existing','heading:a'],['New module','heading:a'],['B','document']]);
    expect(()=>addChild(src,'a','Existing')).toThrow();
  });
  it('adds an explicit same-file anchor reference and rejects duplicate links',()=>{
    const src='# A\ntext\n# B\ntext';
    const from={path:'spec.md',anchor:'a'},to={path:'spec.md',anchor:'b'};
    const next=addReference(src,from,to,'B');
    expect(next).toContain('[B](#b)');
    expect(parseSpec(next).relations.some(r=>r.kind==='reference'&&r.source==='heading:a'&&r.target==='heading:b')).toBe(true);
    expect(()=>addReference(next,from,to,'B')).toThrow();
  });
  it('resolves cross-file links and projects cross-view edges',()=>{
    const a='specs/a/spec.md', b='specs/b/spec.md';
    const source=addReference('# A\ntext',{path:a,anchor:'a'},{path:b,anchor:'b'},'B');
    expect(source).toContain('[B](../b/spec.md#b)');
    const project=buildOpenSpec({[a]:source,[b]:'# B\ntext'});
    expect(project.links).toHaveLength(1);
    expect(project.views.get(OVERVIEW)!.graph.relations.some(r=>r.kind==='reference'&&r.source==='capability:a'&&r.target==='capability:b')).toBe(true);
    expect(resolveRelativeReference(a,'../../../outside.md')).toBeNull();
    expect(buildOpenSpec({[a]:source}).views.get('capability:a')!.graph.unresolved).toHaveLength(1);
  });
  it('encodes paths with unbalanced parentheses and Unicode',()=>{
    const a='specs/a/spec.md', b='specs/модуль(/spec.md';
    const source=addReference('# A',{path:a,anchor:'a'},{path:b,anchor:'b'},'B');
    expect(source).toContain('%28/spec.md#b');
    expect(buildOpenSpec({[a]:source,[b]:'# B'}).links).toHaveLength(1);
  });
  it('resolves same-view links across change artifacts',()=>{
    const a='changes/c/proposal.md',b='changes/c/design.md';
    const source=addReference('# Why',{path:a,anchor:'why'},{path:b,anchor:'decisions'},'Decisions');
    const project=buildOpenSpec({[a]:source,[b]:'# Decisions'});
    expect(project.views.get('change:c')!.graph.relations.filter(r=>r.kind==='reference')).toHaveLength(1);
  });
  it('collapses descendants and hides edges without modifying source graph',()=>{
    const s=parseSpec('# A\n## B\n### C\n# D\n[link](#c)');
    const collapsed=collapseGraph(s,new Set(['heading:a']));
    expect(collapsed.sections.map(s=>s.title)).toEqual(['spec.md','A','D']);
    expect(collapsed.sections[1].hiddenCount).toBe(2);
    expect(collapsed.relations.every(r=>r.source!=='heading:c'&&r.target!=='heading:c')).toBe(true);
    expect(s.sections).toHaveLength(5);
  });
  it('creates only a validly named draft capability path without overwriting',()=>{
    const created=createCapability({},'new-module');
    expect(created.path).toBe('specs/new-module/spec.md');
    expect(created.source).toContain('## Requirements');
    expect(()=>createCapability({[created.path]:created.source},'new-module')).toThrow();
    expect(()=>createCapability({},'../bad')).toThrow();
  });
});
