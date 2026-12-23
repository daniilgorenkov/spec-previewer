## MODIFIED Requirements

### Requirement: Keep the composer beside the canvas

The IDE workspace SHALL place the `+` button with the accessible name **Open Prompt Builder** inside the top-right corner of the architecture graph viewport. The button SHALL stay anchored to that corner as the graph pans or zooms. Prompt Builder SHALL start closed and SHALL open as a dismissible panel over the inspector area. The panel SHALL provide the full existing Prompt Builder workflow. The canvas SHALL remain visible and interactive without resizing when the panel opens or closes.

#### Scenario: Locate the launcher on the canvas

- **WHEN** a user views or navigates a manifest-based or OpenSpec-only architecture graph
- **THEN** the launcher is visible in the top-right corner of the graph viewport and stays there during panning and zooming.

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

#### Scenario: Locate the launcher before a graph is available

- **WHEN** the workspace has no graph viewport yet
- **THEN** the launcher is available within the architecture workspace.

#### Scenario: Use Prompt Builder in a narrow Webview

- **WHEN** the user opens the panel at a narrow Webview width
- **THEN** the panel fits within the Webview and the user can scroll its contents and reach the close control.

```yaml architecture
version: 1
affects: [ide-webview, architecture-canvas, prompt-builder]
```

### Requirement: Choose an OpenSpec workflow provider

The IDE workspace SHALL offer Codex, Claude Code, OpenCode, and API in one provider selector. Plan and apply actions SHALL use the selected provider. API SHALL be the default. While API is selected, the IDE workspace SHALL display the local OpenAI-compatible connection settings inline below the provider selector without a disclosure control.

#### Scenario: Show API connection settings

- **WHEN** the workspace opens with API selected by default or the user selects API
- **THEN** the Base URL, Model name, optional API token, and **Check Connection** are immediately visible.

#### Scenario: Switch away from API

- **WHEN** the user selects Codex, Claude Code, or OpenCode
- **THEN** the connection settings are hidden
- **AND** selecting API again shows the settings with the values entered earlier in the session.

#### Scenario: Draft a plan with a coding CLI

- **WHEN** the user drafts a plan with Codex, Claude Code, or OpenCode selected for a valid change
- **THEN** the host opens the selected installed CLI in the workspace
- **AND** the task directs the CLI to read the change brief if present and draft the missing artifacts using native OpenSpec instructions
- **AND** the task includes the typed request when supplied and the architecture template when enabled
- **AND** the user can load the resulting files using **Refresh Plan Files**.

#### Scenario: Start Codex with the drafting task

- **WHEN** the user selects Codex and clicks **Draft Plan**
- **THEN** Codex receives the full task as its initial prompt
- **AND** the host copies the task for manual submission if it exceeds the platform's argument limits or includes data that cannot be passed as an argument.

#### Scenario: Draft with Claude Code or OpenCode

- **WHEN** the user selects Claude Code or OpenCode and clicks **Draft Plan**
- **THEN** the host copies the task for manual submission in the terminal.

#### Scenario: Regenerate an existing plan with a coding CLI

- **WHEN** a user selects a change with existing plan files, chooses a coding CLI, and clicks **Regenerate Plan**
- **THEN** the builder asks the selected CLI to revise those files in the same change, including artifacts that OpenSpec marks as done
- **AND** the task incorporates the optional updated request and architecture instructions, preserves the original brief and completed task records, and stops at review
- **AND** the user can load the revised files using **Refresh Plan Files**.

#### Scenario: Apply a reviewed change with Codex

- **WHEN** the user applies a change with Codex selected and native OpenSpec instructions report that it is ready
- **THEN** Codex receives the apply task as its initial prompt, including the selected change ID and its native OpenSpec apply command
- **AND** the host copies the task for manual submission if it cannot be passed as an argument
- **AND** the workflow leaves archival and committing to the user.

#### Scenario: Apply a reviewed change with another provider

- **WHEN** the user applies a ready change with Claude Code, OpenCode, or API selected
- **THEN** the host copies the task for Claude Code or OpenCode, or starts the API-backed OpenCode session with the configured model
- **AND** the workflow leaves archival and committing to the user.

#### Scenario: Apply a change that is not ready

- **WHEN** native OpenSpec instructions report that the change is blocked or complete
- **THEN** the builder reports the apply state in place of starting a session.

#### Scenario: Configure a coding CLI executable

- **WHEN** the editor cannot find a selected CLI
- **THEN** the builder reports the missing CLI and its machine-scoped path setting.

```yaml architecture
version: 1
affects: [ide-host, ide-webview, prompt-builder, openspec-cli, openspec-apply-runner, vllm-client]
modules:
  - id: codex-handoff
    name: Coding CLI handoff
    parentId: ide-host
    description: Resolves Codex, Claude Code, and OpenCode and prepares tasks for planning and applying an OpenSpec change.
    implementation:
      - {path: extension/agent-handoff.cjs, kind: file}
relations:
  - {id: ide-host-to-codex-handoff, source: ide-host, target: codex-handoff, type: calls}
  - {id: openspec-apply-runner-to-codex-handoff, source: openspec-apply-runner, target: codex-handoff, type: calls}
```
