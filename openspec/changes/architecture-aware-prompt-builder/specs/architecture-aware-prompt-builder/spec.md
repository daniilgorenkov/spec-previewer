## Purpose

Generate prompts for external coding agents that preserve OpenSpec artifact requirements and explain the current project architecture.

## ADDED Requirements

### Requirement: Generate a prompt from local OpenSpec instructions

The workspace SHALL discover active changes and available artifacts through the local OpenSpec CLI. It SHALL preserve the native artifact instructions and metadata and combine them with the user’s request. It SHALL provide a preview, regeneration, and clipboard copy.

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

The builder SHALL submit the composed prompt to a local vLLM endpoint when the user regenerates and display the resulting draft for review. It SHALL retain the composed prompt and show an actionable diagnostic if generation fails.

#### Scenario: Regenerate an artifact draft

- **WHEN** the user selects Regenerate Prompt and a local model is available
- **THEN** the builder sends the composed prompt to that model and displays its response.

#### Scenario: The local model is unavailable

- **WHEN** the configured endpoint cannot generate a completion
- **THEN** the builder shows the error and keeps the original prompt available to copy.

### Requirement: Apply and commit a reviewed artifact

The builder SHALL write a reviewed vLLM draft to the selected OpenSpec artifact and commit that file on explicit user action. The builder SHALL preserve unrelated staged changes and refuse to replace local edits.

#### Scenario: Apply an artifact draft

- **WHEN** a user reviews a model draft and selects Apply and Commit Draft
- **THEN** the builder saves and commits only the selected artifact in the current repository.

#### Scenario: The target has local edits

- **WHEN** the target artifact has staged or unstaged local edits
- **THEN** the builder reports the conflict and preserves those edits.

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
affects: [ide-host, ide-webview, workspace-snapshot, architecture-contract, spec-architecture, openspec-project]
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
  - {id: prompt-artifact-commit, name: Reviewed artifact commit, parentId: ide-host, implementation: [{path: extension/prompt-artifact.cjs, kind: file}]}
relations:
  - {id: prompt-builder-to-ide-host, source: prompt-builder, target: ide-host, type: publishes_to}
  - {id: ide-host-to-prompt-artifact-commit, source: ide-host, target: prompt-artifact-commit, type: calls}
  - {id: ide-host-to-vllm-client, source: ide-host, target: vllm-client, type: calls}
  - {id: ide-host-to-openspec-cli, source: ide-host, target: openspec-cli, type: calls}
  - {id: ide-host-to-prompt-composer, source: ide-host, target: prompt-composer, type: calls}
  - {id: ide-host-to-prompt-template-storage, source: ide-host, target: prompt-template-storage, type: calls}
  - {id: prompt-architecture-context-to-architecture-contract, source: prompt-architecture-context, target: architecture-contract, type: depends_on}
  - {id: ide-host-to-prompt-architecture-context, source: ide-host, target: prompt-architecture-context, type: calls}
  - {id: openspec-cli-to-workspace-files, source: openspec-cli, target: workspace-files, type: calls}
```
