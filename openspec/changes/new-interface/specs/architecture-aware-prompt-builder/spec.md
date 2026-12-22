## MODIFIED Requirements

### Requirement: Keep the composer beside the canvas

The IDE workspace SHALL show a `+` button in the canvas controls with the accessible name **Open Prompt Builder**. Prompt Builder SHALL start closed and SHALL open as a dismissible panel over the inspector area. The panel SHALL provide the full existing Prompt Builder workflow. The canvas SHALL remain visible and interactive without resizing when the panel opens or closes.

#### Scenario: Open Prompt Builder from the canvas

- **WHEN** a user opens the IDE workspace and activates the `+` button by pointer or keyboard
- **THEN** the full Prompt Builder opens over the inspector and keyboard focus moves into the panel
- **AND** opening it leaves workflow actions for the user to initiate.

#### Scenario: Dismiss and reopen Prompt Builder

- **WHEN** a user dismisses the panel using its close control or Escape while focus is inside the panel
- **THEN** focus returns to the `+` button and the inspector resumes its prior visibility and selection
- **AND** reopening restores the builder's working state, including the current request, selected change, and any plan results.

#### Scenario: Open without a visible inspector

- **WHEN** a user activates the `+` button with the inspector hidden or before an architecture has been set up
- **THEN** the builder opens over the area where the inspector would appear and closing it preserves the prior canvas state.

#### Scenario: Use Prompt Builder in a narrow Webview

- **WHEN** the user opens the panel at a narrow Webview width
- **THEN** the panel fits within the Webview and the user can scroll its contents and reach the close control.

```yaml architecture
version: 1
affects: [ide-webview, architecture-canvas, prompt-builder]
```
