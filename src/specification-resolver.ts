import { parseSpec } from './parser';
import type { SpecificationBinding } from './architecture-contract';
import type { SourceRef, SpecGraph } from './graph';

export type BoundDocument = { text: string } | { error: string };
export function resolveSpecification(binding: SpecificationBinding, document?: BoundDocument, graph?: SpecGraph) {
  if (!document || 'error' in document) return {error:document?.error ?? 'Document was not loaded.'};
  const text = document.text;
  const sections = binding.anchor === undefined ? [] : parseSpec(text,binding.path).sections;
  const section = sections.find(section => section.depth > 0 && section.anchor === binding.anchor);
  if (binding.anchor !== undefined && !section) return {error:'Heading anchor was not found: #' + binding.anchor};
  const start = section?.headingStart ?? section?.start ?? 0;
  const next = section && sections.find(candidate => (candidate.headingStart ?? candidate.start) > start && candidate.depth <= section.depth);
  const end = next ? next.headingStart ?? next.start : text.length;
  const source: SourceRef = {path:binding.path,start,end,anchor:binding.anchor};
  const graphPath = binding.path.startsWith('openspec/') ? binding.path.slice('openspec/'.length) : undefined;
  const focus = binding.format === 'openspec' && graphPath ?
    graph?.nodes.find(node => node.source?.path === graphPath && (binding.anchor ? node.source.anchor === binding.anchor : node.source.start === 0 && !node.source.anchor))?.id :
    undefined;
  return {text:text.slice(start,end),source,focus};
}
