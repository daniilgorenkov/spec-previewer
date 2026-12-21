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
