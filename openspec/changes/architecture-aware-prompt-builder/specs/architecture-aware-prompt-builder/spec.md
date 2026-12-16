## Purpose

Generate prompts for external coding agents that preserve OpenSpec artifact requirements and explain the current project architecture.

## ADDED Requirements

### Requirement: Generate a prompt from local OpenSpec instructions

The workspace SHALL discover active changes and available artifacts through the local OpenSpec CLI. It SHALL preserve the native artifact instructions and metadata and combine them with the user’s request. It SHALL provide a plan preview and allow copying a reviewed draft.

#### Scenario: Retrieve and copy instructions

- **WHEN** a user selects an active change and artifact, enters a request, and generates a prompt
- **THEN** the preview includes the original artifact instructions and the request
- **AND** the user can copy the generated text.

#### Scenario: OpenSpec is installed outside the editor PATH

- **WHEN** the user configures an absolute path to the OpenSpec executable in their editor settings
- **THEN** the builder uses it to discover changes and retrieve instructions.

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

### Requirement: Bind the API token and pin the plan model

The IDE SHALL display the normalized effective API address before accepting a panel token. Check Connection, Generate Plan, and API Apply SHALL reject a token whose confirmed address differs from the effective address and SHALL clear it in the panel. Each plan SHALL resolve its address and model once. The existing network scope and environment-token rules SHALL apply.

#### Scenario: Settings change after confirmation

- **WHEN** the effective API address changes after the user enters a panel token
- **THEN** the panel clears the token and shows the new address for confirmation before an authorized request.

#### Scenario: Settings change during plan generation

- **WHEN** the effective settings change while a plan is drafting
- **THEN** every model request in that plan uses the address and model resolved at the start.

```yaml architecture
version: 1
affects: [vllm-client, ide-host, ide-webview, openspec-plan]
```

### Requirement: Keep the composer beside the canvas

The workspace SHALL open Prompt Builder in a right-hand sidebar alongside the architecture canvas by default. A bookmark control SHALL hide and reopen the sidebar while preserving the composer state.

#### Scenario: Temporarily hide the composer

- **WHEN** a user hides and reopens Prompt Builder with the bookmark
- **THEN** the architecture canvas stays available and the composer retains its request and selected change.

### Requirement: Save and review generated plan artifacts

The builder SHALL save each completed draft inside the active change and allow users to preview or open it in the editor. It SHALL preserve an existing file at the target path and leave Git staging and commit decisions to the user.

#### Scenario: Review drafts on disk

- **WHEN** generation completes an artifact
- **THEN** the builder saves it under the active change and offers it for review
- **AND** files completed before a later cancellation remain available.

### Requirement: Apply and archive an OpenSpec change

The builder SHALL let the user launch the OpenSpec apply skill after native apply checks and supply the architecture rules to the implementation session. It SHALL offer a confirmed archive action that uses the native archive workflow and the user's spec-sync choice.

#### Scenario: Apply a reviewed change

- **WHEN** the user applies a change whose native status permits implementation
- **THEN** an interactive session runs the installed apply skill with the workspace architecture instructions.

#### Scenario: Archive with spec sync

- **WHEN** the user confirms archiving with spec sync
- **THEN** OpenSpec updates the current specs and moves the active change to the archive.

### Requirement: Verify complete delta input before Sync

Before Sync, the IDE SHALL verify that every selected delta reported by native OpenSpec status was read successfully. It SHALL distinguish incomplete input, composition errors, and complete input without declarations. The Archive Without Sync option and cancel action SHALL remain available.

#### Scenario: An expected file cannot be read

- **WHEN** a selected delta exceeds the read limit or cannot be opened
- **THEN** the IDE reports the file and cause and blocks Sync.

#### Scenario: A different change cannot be read

- **WHEN** the selected change has readable deltas and another active change cannot be read
- **THEN** the other change does not prevent verification of the selected change.

```yaml architecture
version: 1
affects: [workspace-snapshot, ide-host, openspec-cli]
```

### Requirement: Preview the native spec sync result

Preview and Sync verification SHALL compose the requirements produced by a native merge in an isolated temporary OpenSpec project. They SHALL validate all surviving declarations together against the applied manifest. Preview SHALL preserve original evidence and proposed provenance alongside an independent current contract. The IDE SHALL block Sync if the exact projection is unavailable.

#### Scenario: An added requirement duplicates a current declaration

- **WHEN** an ADDED requirement and a surviving current requirement declare the same module
- **THEN** Preview reports the conflict and Sync is blocked.

#### Scenario: A modified, removed, or renamed requirement changes declaration ownership

- **WHEN** native merge replaces, removes, or renames a requirement
- **THEN** Preview uses the resulting requirements and validates references to surviving modules and relations.

```yaml architecture
version: 1
affects: [spec-architecture, workspace-snapshot, openspec-cli, ide-host]
relations:
  - {id: workspace-snapshot-to-openspec-cli, source: workspace-snapshot, target: openspec-cli, type: calls}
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

The IDE workspace SHALL offer Codex, Claude Code, OpenCode, and API in one provider selector. Plan and apply actions SHALL use the selected provider. API SHALL be the default and SHALL expose the local OpenAI-compatible connection settings.

#### Scenario: Draft a plan with a coding CLI

- **WHEN** the user drafts a plan with Codex, Claude Code, or OpenCode selected for a valid change
- **THEN** the host opens the selected installed CLI in the workspace with no initial prompt
- **AND** the copied task directs the CLI to read the change brief if present and draft the missing artifacts using native OpenSpec instructions
- **AND** the task includes the typed request when supplied and the architecture template when enabled
- **AND** the user can load the resulting files using **Refresh Plan Files**.

#### Scenario: Apply a reviewed change

- **WHEN** the user applies a change and native OpenSpec instructions report that it is ready
- **THEN** a selected coding CLI receives a task through the clipboard for manual submission, or API uses the configured local model in the OpenCode apply session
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
