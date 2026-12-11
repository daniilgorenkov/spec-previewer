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

Explicit same-file Markdown links are directed reference edges; identical anchors in different files are distinct. Relative Markdown links to imported files are resolved; cross-view references are shown at overview level and in the inspector. Schema evaluation, OpenSpec validation and delta application are not implemented. Graph hierarchy is document structure, not inferred software dependencies. No remote images are loaded.

## Scope

### Visual editor (v0.2)

- Select a parent and collapse/expand its children; this only changes the view. Hidden nodes and their incident edges are omitted. Expand all restores them.
- Edit a heading's direct body with **Edit section**. Existing descendants and unrelated sections remain intact.
- Use **Add child** to insert a heading under a selected node, or select **Current specs** in overview to create a draft capability file. A new capability is an unvalidated current-spec scaffold, not an OpenSpec proposal.
- Drag a connection from a node's handle to another Markdown-backed node, or use the **Link to node** selector (which can target other views). The source receives a standard Markdown link. These are references, not inferred dependencies.
- Export each edited file and save it under the path shown in the inspector. In-memory edits remain marked until you reload; exporting does not prove they were saved. Opening another document prompts before discarding edited files.

Positions and collapsed state are session-only. Direct file writes, moving/deleting headings, automatic link rewriting on rename, undo history, and OpenSpec validation remain future work.

## VS Code / VSCodium pilot

Run `mkdir -p artifacts && npm run package:ide` after installing dependencies. Install the resulting VSIX using `code --install-extension artifacts/spec-previewer-0.2.1.vsix` or `codium --install-extension artifacts/spec-previewer-0.2.1.vsix`. Open a trusted local project containing `openspec/`, then run **Spec Previewer: Open Workspace** in the Command Palette. Select and open blocks, inspect scenarios and rules, and click Open in editor to reveal their source. Saved Markdown changes trigger refresh; unsaved buffers are not indexed. The pilot supports one local workspace folder per panel and does not modify files. Browser functionality remains separate.

### Architecture overview (IDE v0.2.0)

The IDE opens a shared canvas of current capabilities and active changes. Toggle all changes or individual changes; search highlights matching blocks. Click a connection to inspect its evidence, or double-click a block to drill down. Pending capabilities are not verified additions; requirement operations do not imply deletion of an entire module. Layout is a stable wide grid in this iteration. No inferred dependencies or delta application.

### Hierarchical layout (IDE v0.2.1)

Connected current components use ELK layered coordinates with cycle condensation. Isolated modules remain isolated. Reference reach is a structural proxy, not proven influence; explicit dependency direction is reversed only for placement. Changes and pending modules are placed near targets without altering baseline coordinates. React Flow smoothstep edges approximate orthogonal routing; obstacle avoidance is not guaranteed. Filters are collapsed by default.
