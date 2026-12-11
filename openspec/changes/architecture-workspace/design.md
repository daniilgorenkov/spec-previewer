## Proposed architectural changes

Use the repository manifest as the architecture source when present. Keep the existing OpenSpec projection as the compatibility path. An invalid manifest must produce diagnostics.

Add a manifest adapter that keeps containment and typed relations independent. Share hierarchical layout across both sources. Resolve Markdown and OpenSpec bindings separately from architecture. Map active OpenSpec deltas through bound current specification paths and retain unmapped changes.

Keep workspace reads and editor reveal in the trusted extension host. Share path and reference validation with a local CI command. Render only bounded specification snapshots and request evidence from the host on demand.
