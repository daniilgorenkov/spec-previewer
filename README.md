# Spec Previewer

Local-first visual OpenSpec and Markdown explorer. No backend, account, AI model or document upload.

## Run locally

Requires Node.js 22+ and npm.

~~~sh
npm install
npm run dev
~~~

Open the local URL printed by Vite. An example OpenSpec project loads on startup.

1. Click **Open OpenSpec folder** and select your project's openspec directory. A project folder containing exactly one openspec root also works, but selecting openspec directly is faster and avoids enumerating unrelated files.
2. Inspect current capabilities, active changes and their affected-capability edges.
3. Double-click a capability or change, use the graph-view selector, or use **Open detailed graph** to inspect its requirements, scenarios and artifacts.
4. Select a node to preview its content or use **Markdown source** to edit that file.
5. Export the selected file and replace the corresponding local file yourself if desired. Changes are in-memory only; the browser never silently overwrites your repository.

**Open Markdown** retains the original single-file graph mode.

~~~sh
npm test
npm run build
~~~

## OpenSpec input contract

Supports the default spec-driven workflow's Markdown artifacts:

~~~text
openspec/
├── specs/<capability>/spec.md
└── changes/<change>/
    ├── proposal.md
    ├── design.md
    ├── tasks.md
    └── specs/<capability>/spec.md
~~~

Capability paths may be nested. Missing artifacts are allowed. Archive folders, YAML, arbitrary custom-schema artifacts and remote stores are not imported.

The overview shows containment edges and change-to-capability edges inferred **only** from delta file paths. A delta without a corresponding current spec is displayed under "No current spec"; this does not assert that the capability is valid or new. The detailed view uses Markdown headings and distinguishes Requirement/Scenario headings and ADDED/MODIFIED/REMOVED/RENAMED groups. For modified/removed requirements, a unique current requirement with the same case-sensitive name after whitespace normalization can be opened from the delta. RENAMED is displayed but not resolved. Task counts come from Markdown list items beginning with checkbox markers (not fenced examples).

Explicit same-file Markdown links are directed reference edges; identical anchors in different files are distinct. Relative cross-file links, schema evaluation, OpenSpec validation and delta application are not implemented. Graph hierarchy is document structure, not inferred software dependencies. No remote images are loaded.

## Scope

Read-only graph structure with editable Markdown source and per-file export. Node positions are not persisted. Later: graph-driven editing, module extraction, cross-file references, architecture diffs and OpenSpec validation.
