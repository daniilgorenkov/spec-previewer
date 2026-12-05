# Spec Previewer

Local-first visual Markdown specification explorer. One file, two views: an interactive graph and the original specification.

## Run locally

Requires Node.js 22+ and npm.

~~~sh
npm install
npm run dev
~~~

Open the local URL printed by Vite. Open or drop a Markdown file, click a graph node to preview its direct content, or edit the full source and export it. The bundled RAG example loads on startup.

~~~sh
npm test
npm run build
~~~

## Graph semantics

- A virtual document node is the root. Top-level Markdown headings become nodes; their nearest lower-level preceding heading is the parent.
- Solid edges are document containment, not software dependencies.
- Dashed directed edges are explicit same-document Markdown links. Duplicate heading anchors follow GitHub slug conventions; unresolved links are reported.
- Fenced code blocks do not introduce headings or relationships. No semantic inference is performed.
- Markdown remains the source of truth. Full-source edits regenerate the graph. The file is not overwritten; export saves a new download. Documents are processed in the browser, with remote images disabled.

## Scope

v0.1: single-file graph, section preview, full-source editing, export. Later: graph-driven editing, module extraction, multi-file links, OpenSpec integration, architecture diffs. Node positions are not persisted. No backend or AI service.
