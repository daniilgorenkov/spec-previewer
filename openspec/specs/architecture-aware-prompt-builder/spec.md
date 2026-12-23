# architecture-aware-prompt-builder Specification

## Purpose
Generate prompts for external coding agents that preserve OpenSpec artifact requirements and explain the current project architecture.
## Requirements
### Requirement: Generate a prompt from local OpenSpec instructions

The workspace SHALL discover active changes and available artifacts through the local OpenSpec CLI. It SHALL preserve the native artifact instructions and metadata and combine them with the user’s request. It SHALL provide a plan preview and allow copying a reviewed draft.

#### Scenario: Retrieve and copy instructions

- **WHEN** a user selects an active change and artifact, enters a request, and generates a prompt
- **THEN** the preview includes the original artifact instructions and the request
- **AND** the user can copy the generated text.

#### Scenario: OpenSpec is installed outside the editor PATH

- **WHEN** the user configures an absolute path to the OpenSpec executable in their editor settings
- **THEN** the builder uses it to discover changes and retrieve instructions.

#### Scenario: OpenSpec is installed through NVM

- **WHEN** a desktop editor on Linux or macOS starts without the shell's NVM path
- **THEN** the host can use the installed NVM OpenSpec CLI and its adjacent Node runtime to create the first change in an initialized project
- **AND** CLI workflow terminals can use the same OpenSpec installation.

#### Scenario: OpenSpec is unavailable

- **WHEN** the local CLI fails or returns unsupported output
- **THEN** the composer reports the problem and the architecture canvas remains available.

### Requirement: Create an OpenSpec change from a request

The composer SHALL let the user name a new OpenSpec change and save their multiline request as its description through the local CLI. The explicit creation action SHALL select the new change and allow prompt generation with its native artifacts.

#### Scenario: Start with no active changes

- **WHEN** a user enters an unused change name and a description and selects Create Change
- **THEN** the CLI creates the change with the description in its README
- **AND** the composer selects it and shows its artifacts
- **AND** the workspace canvas displays the change before a proposal exists.

#### Scenario: Avoid replacing an existing change

- **WHEN** a user enters a change name that already exists
- **THEN** the composer reports the conflict and preserves the existing files.

### Requirement: Generate an artifact draft with local vLLM

The builder SHALL submit the composed prompt to a local vLLM endpoint when the user generates a plan and display the resulting draft for review. If generation fails, it SHALL show a diagnostic and preserve the plan files already saved.

#### Scenario: Regenerate an artifact draft

- **WHEN** the user selects Generate Plan and a local model is available
- **THEN** the builder sends the composed prompt to that model and displays its response.

#### Scenario: Use the selected workspace model settings

- **WHEN** a workspace defines BASE_URL and MODEL_NAME in its root .env file
- **THEN** the builder uses those values for vLLM subject to the endpoint policy
- **AND** the file itself stays out of the prompt.

#### Scenario: Check an endpoint and model from the composer

- **WHEN** a user enters a base URL and model name and selects Check Connection
- **THEN** the builder queries the endpoint’s model list and reports whether the model is advertised
- **AND** the request carries no workspace content.

#### Scenario: Use a private-network model server

- **WHEN** the user configures a self-hosted vLLM server with a private-network IP address
- **THEN** the builder can check the model list and send the composed prompt when the user regenerates
- **AND** an optional bearer token from the composer authenticates requests for the current panel session.

#### Scenario: The local model is unavailable

- **WHEN** the configured endpoint cannot generate a completion
- **THEN** the builder shows the error and keeps completed plan files available to review.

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

### Requirement: Save and review generated plan artifacts

The builder SHALL save each completed draft inside the active change and allow users to preview or open it in the editor. Ordinary draft generation SHALL preserve any existing file at the target path. The builder SHALL leave Git staging and commit decisions to the user.

#### Scenario: Review drafts on disk

- **WHEN** generation completes an artifact
- **THEN** the builder saves it under the active change and offers it for review
- **AND** files completed before a later cancellation remain available.

### Requirement: Apply and archive an OpenSpec change

The builder SHALL let the user launch the OpenSpec apply skill after native apply checks and supply the architecture rules to the implementation session. It SHALL offer a confirmed archive action that uses the native archive workflow and the user's spec-sync choice, then records the archive in one local Git commit on the branch checked out for that operation.

#### Scenario: Apply a reviewed change

- **WHEN** the user applies a change whose native status permits implementation
- **THEN** an interactive session runs the installed apply skill with the workspace architecture instructions.

#### Scenario: Archive with spec sync

- **WHEN** the user confirms archiving with spec sync
- **THEN** OpenSpec updates the current specs and moves the active change to the archive
- **AND** the extension commits the archive move and the current spec changes made by that operation, with the original OpenSpec change ID as the commit subject
- **AND** the extension reports the archive location, branch, and commit ID.

#### Scenario: Archive without spec sync

- **WHEN** the user confirms archiving without spec sync or the change has no delta specs
- **THEN** the extension commits only the archive move on the current branch using the same subject convention
- **AND** unrelated staged and working-tree changes are preserved in either archive mode.

#### Scenario: Archive artifacts match Git ignore rules

- **WHEN** a Git ignore rule matches an OpenSpec planning artifact in the selected archive or a current spec updated by sync
- **THEN** the confirmation identifies the otherwise ignored OpenSpec paths that will be included
- **AND** other ignored files remain outside the commit.

#### Scenario: Cancel archiving

- **WHEN** the user dismisses the confirmation, which identifies the target branch and the planned commit
- **THEN** neither the archive nor the Git commit runs.

#### Scenario: Block archiving when Git cannot proceed

- **WHEN** Git or a writable working repository is unavailable, HEAD is detached, author identity is missing, a conflicting Git operation is in progress, or existing changes overlap the intended commit in a way that prevents isolating it
- **THEN** the extension reports how to resolve the blocker before it runs native archive
- **AND** the change stays active and the branch and user changes are preserved.

#### Scenario: Git fails after OpenSpec archives the change

- **WHEN** native archive succeeds but the Git commit fails or the checked-out branch changes before the commit
- **THEN** the extension reports that the change was archived without a commit, with the archive path, intended branch, affected paths, and recovery guidance
- **AND** the archived files, synced specs, and unrelated user changes remain available.

```yaml architecture
version: 1
affects: [ide-host, ide-webview, prompt-builder, openspec-cli, openspec-apply-runner, git-cli]
```

### Requirement: Remove an OpenSpec change

The Prompt Builder SHALL offer a trash control for the selected active OpenSpec change.

#### Scenario: Confirm removal

- **WHEN** the user confirms moving the named change to Trash
- **THEN** the host moves only that change folder to the system Trash and refreshes the change selector, draft preview, and architecture canvas
- **AND** the current specs and archived changes remain intact.

#### Scenario: Cancel removal or Trash is unavailable

- **WHEN** the user cancels or the system Trash cannot accept the folder
- **THEN** the active change remains available and the host reports any failure.

```yaml architecture
version: 1
affects: [ide-host, prompt-builder, workspace-files]
```

### Requirement: Draft the complete OpenSpec plan

For the spec-driven workflow, the builder SHALL draft missing native artifacts in dependency order and produce an architecture.md document when architecture guidance is enabled. It SHALL retain the existing artifacts as inputs and present the saved files for review before starting implementation.

#### Scenario: Draft a new change plan

- **WHEN** a user generates a plan for a new change
- **THEN** the builder drafts proposal.md, design.md, tasks.md, and a delta spec for each proposed capability
- **AND** the additional architecture.md describes the affected modules and links to the delta specs that contain architecture declarations.

#### Scenario: Stop a stalled plan

- **WHEN** generation is active
- **THEN** the builder shows which files are being drafted and allows the user to cancel
- **AND** generation stops at the plan deadline if the server does not finish in time.

#### Scenario: Configure the model from the workspace

- **WHEN** a user configures vLLM on the workspace front page
- **THEN** the composer uses those connection settings to generate the plan.

#### Scenario: Extend a partially drafted change

- **WHEN** a native artifact has already been completed or skipped by OpenSpec
- **THEN** the builder respects that status while drafting the remaining files.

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

### Requirement: Find nested architecture modules

The workspace SHALL search architecture modules by name or stable ID across all levels and open a selected result in its parent scope.

#### Scenario: Find an applied module after archiving

- **WHEN** a module remains in the current architecture under a parent subsystem after a change is archived
- **THEN** the user can find it from the overview and open its canvas block and specification bindings.

### Requirement: Customize architecture guidance

The workspace SHALL optionally include the applied project architecture and an editable rules template. It SHALL persist a saved template locally and restore the built-in template on reset.

#### Scenario: Generate without architecture guidance

- **WHEN** architecture guidance is disabled
- **THEN** the output contains the OpenSpec instructions and user request with no injected architecture context or rules.

#### Scenario: Generate from applied declarations

- **WHEN** applied specifications declare the architecture and the manifest is absent
- **THEN** the generated context includes the applied modules, containment, explicit relationships, and specification bindings.

```yaml architecture
version: 1
affects: [ide-host, ide-webview, workspace-snapshot, architecture-contract, spec-architecture, openspec-project, architecture-canvas]
modules:
  - id: prompt-builder
    name: Prompt Builder
    parentId: ide-webview
    description: Collects an artifact request, edits a template, and previews and copies the generated prompt.
    implementation:
      - {path: src/prompt-builder.tsx, kind: file}
  - id: openspec-cli
    name: OpenSpec CLI adapter
    parentId: ide-host
    description: Discovers local changes and schema artifacts and reads native JSON instructions through bounded CLI calls.
    implementation:
      - {path: extension/openspec-cli.cjs, kind: file}
  - id: prompt-composer
    name: Prompt composer
    parentId: ide-host
    description: Combines original artifact instructions and the user request with optional architecture context and rules.
    implementation:
      - {path: src/prompt-composer.ts, kind: file}
  - id: prompt-architecture-context
    name: Prompt architecture context
    parentId: prompt-composer
    description: Renders applied module and relationship records, specification bindings, and the declaration format.
    implementation:
      - {path: src/prompt-architecture-context.ts, kind: file}
  - id: prompt-template-storage
    name: Prompt template storage
    parentId: ide-host
    description: Loads, saves, and resets the architecture instruction template in local extension storage.
    implementation:
      - {path: extension/prompt-template.cjs, kind: file}
  - {id: vllm-client, name: Local vLLM client, parentId: ide-host, implementation: [{path: extension/vllm-client.cjs, kind: file}]}
  - {id: prompt-artifact-commit, name: OpenSpec artifact storage, parentId: ide-host, implementation: [{path: extension/prompt-artifact.cjs, kind: file}]}
  - {id: openspec-plan, name: OpenSpec plan drafting, parentId: ide-host, implementation: [{path: extension/prompt-plan.cjs, kind: file}]}
  - {id: openspec-apply-runner, name: OpenSpec apply runner, parentId: ide-host, implementation: [{path: extension/openspec-apply.cjs, kind: file}]}
relations:
  - {id: prompt-builder-to-ide-host, source: prompt-builder, target: ide-host, type: publishes_to}
  - {id: ide-host-to-openspec-apply-runner, source: ide-host, target: openspec-apply-runner, type: calls}
  - {id: ide-host-to-prompt-artifact-commit, source: ide-host, target: prompt-artifact-commit, type: calls}
  - {id: ide-host-to-openspec-plan, source: ide-host, target: openspec-plan, type: calls}
  - {id: ide-host-to-vllm-client, source: ide-host, target: vllm-client, type: calls}
  - {id: vllm-client-to-workspace-files, source: vllm-client, target: workspace-files, type: calls}
  - {id: ide-host-to-openspec-cli, source: ide-host, target: openspec-cli, type: calls}
  - {id: ide-host-to-prompt-composer, source: ide-host, target: prompt-composer, type: calls}
  - {id: ide-host-to-prompt-template-storage, source: ide-host, target: prompt-template-storage, type: calls}
  - {id: prompt-architecture-context-to-architecture-contract, source: prompt-architecture-context, target: architecture-contract, type: depends_on}
  - {id: ide-host-to-prompt-architecture-context, source: ide-host, target: prompt-architecture-context, type: calls}
  - {id: openspec-cli-to-workspace-files, source: openspec-cli, target: workspace-files, type: calls}
```

