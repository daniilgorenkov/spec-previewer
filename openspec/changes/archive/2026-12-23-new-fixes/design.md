## Context

The IDE shell keeps one Prompt Builder mounted, positions it over the active inspector, and manages focus and provider state. The manifest graph owns inspector visibility and currently gates the minimap behind separate state. The OpenSpec-only graph and nested review can supply a viewport for the launcher, while loading and empty workspace states need a fallback location.

## Goals

Keep the controls anchored during graph navigation and preserve the existing focus, sizing, and connection behavior through the layout changes.

## Decisions

- Let the Webview render and own the launcher and give each canvas viewport a place to render it. Anchor the controls to the viewport surface outside the transformed graph layer. Keep a single active launcher in the workspace fallback until a graph viewport is available. The manifest graph supplies its existing inspector toggle alongside the launcher and retains inspector visibility state.
- Keep the panel anchored to the inspector element or its existing fallback area. Preserve focus transfer and focus restoration to the current launcher when the graph view changes, as well as inertness for the covered inspector. Keep the viewport controls reachable when the layout stacks at narrow widths.
- Render the existing pannable and zoomable minimap whenever the manifest graph renders. Drop the visibility state and the toggle. This applies to the root and subsystem views that share the manifest minimap.
- Render the existing connection form in a regular container below the provider selector. Keep the values owned by the Webview and reuse its validation request and status rendering. Allow the fields to wrap at narrow widths while keeping the canvas controls reachable.

## Specification sequencing

The current minimap requirement lives in the completed `architecture-graph-navigation` delta. Sync that requirement into the baseline before syncing the `new-fixes` modification. Carry each `yaml architecture` declaration into its applied requirement. Refresh the affected implementation and Chromium evidence references if the cited ranges move.
