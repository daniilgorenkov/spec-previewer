## MODIFIED Requirements

### Requirement: Navigate large architecture views

The manifest architecture canvas SHALL show a minimap whenever the architecture graph is displayed. The minimap SHALL show the current graph and viewport and support panning and zooming the canvas. The canvas SHALL provide the inspector visibility control beside **Open Prompt Builder** in the top-right corner of the viewport. The canvas SHALL preserve the centered subsystem layout while offering a layered subsystem layout.

#### Scenario: Navigate with the minimap

- **WHEN** a reviewer opens the manifest graph in the overview or inside a subsystem
- **THEN** the minimap is visible without user action, displays the current graph and viewport, and supports panning and zooming
- **AND** the canvas offers no minimap visibility toggle.

#### Scenario: Show or hide the inspector from the canvas

- **WHEN** a reviewer activates the inspector control next to the `+` button
- **THEN** the inspector changes visibility and the control remains accessible in the top-right corner of the graph viewport.

#### Scenario: Switch subsystem layout

- **WHEN** a reviewer switches between centered and layered layouts inside a subsystem
- **THEN** the focused parent and its immediate children remain visible and selection, specification bindings and projected relationships are preserved.

```yaml architecture
version: 1
affects: [architecture-canvas, architecture-layout, ide-webview]
```
