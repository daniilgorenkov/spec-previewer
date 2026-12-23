## ADDED Requirements

### Requirement: Trace a focused neighborhood

The manifest architecture canvas SHALL offer one-hop and two-hop navigation over explicit relationships in the current scope without moving or deleting unrelated cards.

#### Scenario: Focus on a module

- **WHEN** a module or visible proposed change is selected in one-hop mode
- **THEN** its incident edges and their endpoints remain emphasized, unrelated cards are dimmed, and selecting a dimmed card remains possible.

#### Scenario: Expand the neighborhood

- **WHEN** a reviewer selects two-hop mode
- **THEN** existing relationships within the selected two-hop neighborhood are displayed, hidden change edges are excluded, and no inferred edges are generated.

#### Scenario: Fit the selected neighborhood

- **WHEN** a reviewer activates Fit focus
- **THEN** the viewport frames the highlighted cards without changing their positions or selection.

#### Scenario: Restore overview

- **WHEN** all relationships are displayed or selection is cleared
- **THEN** neighborhood dimming is removed without repositioning the cards.

```yaml architecture
version: 1
affects: [architecture-canvas, manifest-workspace]
```

### Requirement: Navigate large architecture views

The manifest architecture canvas SHALL provide a toggleable minimap and preserve the existing centered subsystem layout while offering a layered subsystem layout.

#### Scenario: Navigate with the minimap

- **WHEN** a reviewer enables the minimap
- **THEN** it shows the current graph and viewport and supports panning and zooming the canvas.

#### Scenario: Switch subsystem layout

- **WHEN** a reviewer switches between centered and layered layouts inside a subsystem
- **THEN** the focused parent and its immediate children remain visible and selection, specification bindings and projected relationships are preserved.

```yaml architecture
version: 1
affects: [architecture-canvas, architecture-layout]
```
