import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { toString } from 'mdast-util-to-string';
import GithubSlugger from 'github-slugger';
import { visit } from 'unist-util-visit';
import type { RootContent } from 'mdast';

export type SectionKind = 'project' | 'group' | 'capability' | 'change' | 'artifact' | 'delta' | 'requirement' | 'scenario' | 'section';
export type DeltaOperation = 'ADDED' | 'MODIFIED' | 'REMOVED' | 'RENAMED';
export type Section = { kind?: SectionKind; path?: string; scope?: string; targetScope?: string; targetId?: string; operation?: DeltaOperation; hiddenCount?: number; id: string; anchor: string; title: string; depth: number; parentId: string | null; body: string; headingStart?: number; start: number; end: number };
export type Relation = { id: string; source: string; target: string; kind: 'hierarchy' | 'reference' | 'affects'; label?: string };
export type MarkdownReference = { source: string; url: string };
export type Spec = { crossReferences?: MarkdownReference[]; sections: Section[]; relations: Relation[]; unresolved: { source: string; url: string }[] };

export function parseSpec(source: string, fileName = 'spec.md'): Spec {
  const ast = unified().use(remarkParse).parse(source);
  const slugger = new GithubSlugger();
  const root: Section = { id: 'document', anchor: '', title: fileName, depth: 0, parentId: null, body: '', start: 0, end: source.length };
  const sections = [root];
  const stack = [root];
  const relations: Relation[] = [];
  const unresolved: Spec['unresolved'] = [];
  const refs: MarkdownReference[] = [];
  const crossReferences: MarkdownReference[] = [];
  function collectReference(id: string, url: string) {
    if (url.startsWith('#')) refs.push({source:id,url});
    else if (!/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(url) && /\.md(?:#.*)?$/i.test(url)) crossReferences.push({source:id,url});
  }
  const definitions = new Map<string, string>();
  visit(ast, 'definition', n => { if (!definitions.has(n.identifier)) definitions.set(n.identifier, n.url); });
  let current = root;
  function collectLinks(node: RootContent, id: string) {
    visit(node, 'link', n => { collectReference(id,n.url); });
    visit(node, 'linkReference', n => { const url = definitions.get(n.identifier); if (url) collectReference(id,url); });
  }
  for (const node of ast.children) {
    if (node.type === 'heading') {
      const start = node.position?.start.offset ?? 0;
      current.end = start;
      current.body = source.slice(current.start, current.end);
      while (stack.length > 1 && stack[stack.length - 1].depth >= node.depth) stack.pop();
      const parent = stack[stack.length - 1];
      const title = toString(node);
      const anchor = slugger.slug(title);
      const id = 'heading:' + anchor;
      current = { id, anchor, title, depth: node.depth, parentId: parent.id, body: '', headingStart: start, start: node.position?.end.offset ?? start, end: source.length };
      sections.push(current);
      stack.push(current);
      relations.push({ id: 'tree:' + id, source: parent.id, target: id, kind: 'hierarchy' });
    }
    collectLinks(node, current.id);
  }
  current.body = source.slice(current.start, current.end);
  const anchors = new Map(sections.slice(1).map(s => [s.anchor, s.id]));
  const seen = new Set<string>();
  for (const ref of refs) {
    let anchor: string;
    try { anchor = decodeURIComponent(ref.url.slice(1)); } catch { unresolved.push(ref); continue; }
    const target = anchors.get(anchor);
    if (!target) { unresolved.push(ref); continue; }
    const id = JSON.stringify([ref.source, target]);
    if (seen.has(id)) continue;
    seen.add(id);
    relations.push({ id: 'ref:' + id, source: ref.source, target, kind: 'reference' });
  }
  return { sections, relations, unresolved, crossReferences };
}
