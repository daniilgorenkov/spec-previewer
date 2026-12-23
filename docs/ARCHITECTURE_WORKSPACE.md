# Architecture workspace

Architecture Contract v1 uses `depends_on` for several kinds of dependency. The dogfooding manifest describes type-only and build dependencies in relation descriptions and cites their imports or build entries. Test coverage is supported by test evidence and the delivery module. The contract has no dependency phase field.

OpenSpec bindings under `openspec/specs` refer to current requirements. Bindings under `openspec/changes` refer to proposal deltas. Markdown bindings refer to contracts or design documents. The format and repository path preserve these distinctions for review. The schema has no lifecycle field for a specification binding.

Evidence records support the reported relationship at the cited code locations. Architecture validation checks references and graph invariants. It cannot verify behavior or determine whether the graph exhaustively reflects code.

## Local workflow

For a project with no current architecture, choose **Create Architecture** on the workspace canvas. Spec Previewer opens a starter `architecture/architecture.yaml` with empty module and relationship lists. Add the project's modules and explicit relationships, then save the file to refresh the canvas.

Open the repository folder in a trusted VS Code or VSCodium workspace and run **Spec Previewer: Open Workspace**. Select a module to inspect its bindings and choose **Open subsystem** to enter it. **Find module** searches names and stable IDs at every depth. Selecting a result opens its parent scope and highlights its block. Select a typed edge to inspect the original endpoints and provenance. Use **Read evidence** to load an excerpt on demand, or **Open evidence in editor** to reveal the cited range.

A valid manifest works without an OpenSpec folder. Without a manifest or applied declarations, the older OpenSpec canvas remains available. A malformed manifest displays the validation error. Use the root coverage view to find missing or unresolved bindings. Supported Markdown anchors are heading slugs without a leading hash. OpenSpec drill-down uses supported files within the workspace's top-level `openspec/` folder.

The change overlay maps active OpenSpec deltas to modules that bind the corresponding current specification path. Multiple bindings and changes can share a module. Unmapped changes appear with a reason. The overlay displays specification operations and leaves the manifest untouched.

Run `npm run validate:architecture` from the checkout. Structural failures and invalid references fail CI. Unbound modules are informational. The workspace host enforces trusted, bounded file access and blocks symlinks in repository-relative paths. Diagnostic excerpts and source navigation stay local.

In the manifest canvas, select a module or change to trace its incoming and outgoing arrows. **Show all relationships** reveals the full set. Relationships between the same two modules share a line, with arrowheads showing the directions, and the inspector lists the original relations. When you open a subsystem, its parent stays in the center with immediate children alongside it.

Arrows route around cards. Hover an arrow for its summary or select it to read the relationship types and original endpoints in the inspector.

Relative to the selected card, incoming arrows are amber and outgoing arrows are teal. Two-way connections use both colors at their arrowheads. Dashed lines identify proposed relationships and specification changes.

## Declare architecture in an OpenSpec requirement

When a change introduces, links, or affects a component, put a top-level fenced block with the info string `yaml architecture` in the relevant requirement under `openspec/changes/<change>/specs/<capability>/spec.md`. Keep that block with the requirement when applying it to `openspec/specs/<capability>/spec.md`. For a modified requirement, carry forward its existing declarations that still apply.

```yaml architecture
version: 1
affects: [storage]
modules:
  - id: search
    name: Search
    implementation:
      - {path: src/search.ts, kind: file}
relations:
  - id: search-reads-storage
    source: search
    target: storage
    type: reads_from
```

- `affects` binds this spec to existing modules. In the example, `storage` already exists. Use a typed relation to draw an arrow between modules.
- `modules` and `relations` replace records with the same stable ID or create them. Module records accept `id`, `name`, optional `parentId`, `description`, and `implementation`. Relation records accept `id`, `source`, `target`, `type`, and optional `description`. The workspace supplies the declaring spec binding, evidence, and origin. A replacement has the bindings and metadata declared by the new record.
- Use `removeModules` and `removeRelations` with lists of stable IDs to hide records inherited from the manifest. Remove or redirect a deleted module’s relationships and children in the same projection. To delete a spec-owned record, remove its original declaration when applying the change. Keep a removal entry if the manifest still supplies that ID.
- Each module or relation may have one add, replace, or remove operation across the applied specs. Multiple specs can bind the same module through `affects`. References resolve against the entire composed graph, so declaration order is irrelevant.

In VS Code, choose **Architecture view** to preview a change that contains a declaration. The preview shows additions, replacements, and removals together. Save a spec file to refresh the canvas. Switch to **Current architecture** to see the applied graph. Applying the OpenSpec change takes place in the normal OpenSpec workflow, including moving the declaration into the final requirement. Workspaces with applied declarations can render a canvas without a manifest file.

`npm run validate:architecture` checks the applied graph and its file references. Invalid applied declarations report their source locations. An invalid preview shows its diagnostic alongside the current graph.

## Generate OpenSpec prompts

Use **Prompt Builder** in the extension to prepare an artifact prompt for a coding agent. It combines the selected change and artifact’s original OpenSpec instructions with your request. Architecture guidance uses the applied graph even while the workspace canvas previews a proposal. It includes stable module IDs, containment, explicit relationships, and specification bindings. The prompt also explains the declaration fields and supported relationship types from Architecture Contract v1.

You can turn the architecture guidance off, edit it for one prompt, or save your template locally. See the [extension workflow](../extension/README.md#prompt-builder) for CLI setup and clipboard use.

## Navigate large graphs

Select a module or visible change to emphasize its explicit relationships. **Neighborhood** defaults to **Direct** and can expand to **Two hops**. Unrelated cards are dimmed, not hidden; their positions and click targets are preserved. **Show all relationships** restores the full graph. Neighborhood traversal works in either direction and indicates structural proximity, not verified change impact. Hidden changes do not participate.

Use **Fit focus** to frame the highlighted neighborhood without moving cards, or the canvas fit control to return to the overview. The minimap is visible in the overview and inside subsystems. Drag on the minimap to pan, or scroll over it to zoom. The inspector visibility control sits beside **Open Prompt Builder** (`+`) in the top-right corner of the viewport. Inside a subsystem, **Subsystem layout** switches between the centered-parent view and a layered dependency layout that includes the parent.
