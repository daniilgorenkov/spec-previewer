# IDE workspace

## Purpose

Package Spec Previewer for local architecture and specification review in VS Code and VSCodium.
## Requirements
### Requirement: Deliver the IDE extension

Spec Previewer SHALL be delivered as a VSIX that bundles the IDE Webview and Extension Host for VS Code and VSCodium.

#### Scenario: Open a local workspace

- **WHEN** a reviewer opens Spec Previewer in a trusted local workspace with the extension installed
- **THEN** the extension loads its packaged Webview without a development server or a model connection.

#### Scenario: Verify the packaged Webview

- **WHEN** CI builds and packages the extension
- **THEN** Chromium exercises the bundled Webview and the release workflow can publish the VSIX.

```yaml architecture
version: 1
affects: [delivery, ide-host, ide-webview]
```

### Requirement: Review local architecture and specifications

The IDE SHALL provide read-only architecture and nested specification review for manifest-based and OpenSpec-only workspaces.

#### Scenario: Drill into documented behavior

- **WHEN** a reviewer opens a module and navigates to a requirement, scenario, or explicit rule
- **THEN** breadcrumbs and the original source are available and editor navigation selects the exact source range.

#### Scenario: Review architecture and changes

- **WHEN** a reviewer opens a workspace with architecture or active OpenSpec changes
- **THEN** the IDE presents the supported architecture view, explicit relationships, and delta operations and refreshes the view as workspace files change.

#### Scenario: Initialize architecture on first open

- **WHEN** a reviewer opens a trusted local project without a manifest or applied architecture declarations
- **THEN** the IDE offers to create a starter Architecture Contract v1 manifest
- **AND** choosing **Create Architecture** creates and opens `architecture/architecture.yaml` for editing, with empty module and relationship lists
- **AND** the host preserves any manifest that already exists.

```yaml architecture
version: 1
affects: [architecture-canvas, nested-explorer, openspec-project, change-overlay, ide-webview, ide-host, workspace-files]
```

### Requirement: Prepare a local development environment

The extension SHALL offer an explicit **Prepare Environment** action for the trusted local workspace. It SHALL create missing project-local OpenSpec scaffolding, verify the dependencies of the selected workflow, check local Git readiness, and report actionable setup results before the corresponding workflow action runs.

#### Scenario: Prepare a fresh workspace

- **WHEN** a user prepares a trusted local folder with a compatible OpenSpec CLI and no local OpenSpec scaffold
- **THEN** the extension creates the workspace-local OpenSpec configuration and directories needed to create changes and read native artifact instructions
- **AND** the extension offers the existing starter-architecture action if the workspace has no manifest or applied declarations
- **AND** the user can create the first change from the refreshed workspace.

#### Scenario: Prepare an existing or partial workspace

- **WHEN** preparation is repeated or some setup files already exist
- **THEN** the extension creates only missing scaffold entries, preserves existing configuration, specifications, changes, agent files, and architecture, and reports what it found or created
- **AND** an unsafe path or wrong file type blocks writes to that location and is reported with the affected path.

#### Scenario: Initialize Git in a standalone workspace

- **WHEN** a user prepares a trusted local folder outside any Git repository and Git is available
- **THEN** the extension initializes a local repository at the workspace root and reports the result.

#### Scenario: Reuse an existing Git worktree

- **WHEN** the workspace is already in a Git worktree, including a linked worktree or a folder inside a repository
- **THEN** preparation reports the existing repository and preserves its history, branch, and configuration without creating a nested repository.

#### Scenario: Resolve missing Git

- **WHEN** preparation cannot find a usable Git executable
- **THEN** it reports how to install Git or make it available to the IDE and allows preparation to be retried
- **AND** review and setup checks that can run independently remain available.

#### Scenario: Resolve missing workflow dependencies

- **WHEN** the selected action requires an unavailable or incompatible OpenSpec CLI, provider executable, apply skill, or local model configuration
- **THEN** the extension identifies the unmet prerequisite and how to configure or install it, and holds that action until it can proceed
- **AND** the workspace remains available for review and preparation can be retried after setup
- **AND** preparation leaves global software, credentials, and provider settings under the user's control.

#### Scenario: Keep workspace opening read-only

- **WHEN** the workspace is opened or refreshed, or setup is requested in an untrusted workspace
- **THEN** the extension makes no setup writes and launches no setup commands.

```yaml architecture
version: 1
affects: [ide-host, ide-webview, prompt-builder, openspec-cli, workspace-files, codex-handoff, openspec-apply-runner, vllm-client]
modules:
  - id: git-cli
    name: Git CLI adapter
    parentId: ide-host
    description: Checks local Git readiness, initializes workspace repositories, and creates scoped archive commits.
    implementation:
      - { path: extension/git-cli.cjs, kind: file }
relations:
  - id: ide-host-to-git-cli
    source: ide-host
    target: git-cli
    type: calls
    description: Check or initialize Git during preparation and record the selected archive on the current branch.
```

### Requirement: Verify architecture at development checkpoints

The extension SHALL offer **Verify Architecture** for the current workspace or a selected change. It SHALL run deterministic local Architecture Contract v1 and repository reference checks. The host SHALL repeat the relevant checks before launching implementation or syncing specifications.

#### Scenario: Verify the current workspace

- **WHEN** the user verifies the current workspace
- **THEN** the extension composes the optional manifest with applied declarations and checks the graph, implementation targets, specification paths and anchors, and evidence ranges
- **AND** it reports whether validation passed, failed, or found no architecture, with source locations for failures where available.

#### Scenario: Verify a selected plan

- **WHEN** the user verifies a selected change or requests implementation through the extension
- **THEN** the extension verifies the current architecture and the selected change's declarations, including their placement, operation conflicts, stable ID references, containment, and typed relationships
- **AND** it checks the architecture that would result from syncing the selected requirements and reports explicitly when the change contains no architecture declarations
- **AND** it reports a missing implementation target introduced by the selected proposal as pending at this checkpoint, provided the target path is safe; missing current bindings and other invalid references fail verification
- **AND** a verification failure prevents the extension from launching implementation and leaves the plan available to correct and recheck.

#### Scenario: Verify before syncing specs

- **WHEN** the user confirms an archive action that syncs specs
- **THEN** the extension verifies the prospective applied graph again using the saved files and requires proposed implementation targets to exist with their declared kinds
- **AND** invalid declarations, conflicting operations, or invalid references block synchronization and leave the change active.

#### Scenario: Verify an OpenSpec-only workspace

- **WHEN** neither the applied workspace nor the selected change declares architecture
- **THEN** the extension reports that there is no architecture to verify and the workflow can continue subject to native OpenSpec checks.

```yaml architecture
version: 1
affects: [ide-host, ide-webview, prompt-builder, architecture-validation, workspace-snapshot, spec-architecture, architecture-contract, workspace-files, openspec-cli]
relations:
  - id: ide-host-to-architecture-validation
    source: ide-host
    target: architecture-validation
    type: calls
    description: Verify the applied architecture and selected change locally before implementation or specification sync.
```

