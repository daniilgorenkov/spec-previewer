## Why

Large architecture graphs contain many unrelated cards and relationships. Reviewers need to trace a small neighborhood and navigate the existing graph without losing access to specifications or the wider system.

## What Changes

- Highlight the selected module or change and its documented relationship neighborhood, with one- and two-hop modes.
- Add focus framing, an optional navigable minimap and a layered layout for subsystem views, alongside the existing centered layout.
- Keep documented evidence, change filters, specification drill-down, and Prompt Builder intact.

## Capabilities

- `architecture-graph-navigation`: focus and viewport controls for the manifest architecture canvas.

## Impact

Behavior and implementation changes to the existing architecture-canvas and manifest-workspace modules. No changes to the Architecture Contract, adapters, storage, or relationship semantics.
