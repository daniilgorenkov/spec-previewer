import { describe, expect, it } from 'vitest';
import { parseSpec } from '../src/parser';

describe('parseSpec', () => {
  it('builds hierarchy and separates direct section content', () => {
    const s = parseSpec('Intro\n# Root\nRoot body\n### Child\nChild body\n## Sibling\nSibling body');
    expect(s.sections.map(n => [n.title,n.parentId])).toEqual([['spec.md',null],['Root','document'],['Child','heading:root'],['Sibling','heading:root']]);
    expect(s.sections[1].body.trim()).toBe('Root body');
    expect(s.sections[0].body.trim()).toBe('Intro');
  });
  it('ignores fenced headings and links, resolves duplicate anchors and reference links', () => {
    const s = parseSpec('# Foo\n~~~md\n# Fake\n[Fake](#fake)\n~~~\n# Foo\n[one](#foo) [two][r] [again](#foo)\n\n[r]: #foo-1');
    expect(s.sections.map(n => n.anchor)).toEqual(['','foo','foo-1']);
    expect(s.relations.filter(r => r.kind === 'reference').map(r => r.target)).toEqual(['heading:foo','heading:foo-1']);
    expect(s.unresolved).toEqual([]);
  });
  it('supports percent-encoded Unicode anchors and reports missing links', () => {
    const s = parseSpec('# Привет\n# A\n[ok](#%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82) [bad](#missing)');
    expect(s.relations.find(r => r.kind === 'reference')?.target).toBe('heading:привет');
    expect(s.unresolved).toEqual([{source:'heading:a',url:'#missing'}]);
  });
  it('supports empty and heading-free documents', () => {
    expect(parseSpec('').sections).toHaveLength(1);
    expect(parseSpec('Hello').sections[0].body).toBe('Hello');
  });
});
