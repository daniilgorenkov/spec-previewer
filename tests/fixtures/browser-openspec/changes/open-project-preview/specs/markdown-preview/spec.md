## ADDED Requirements

### Requirement: Import OpenSpec project
The application SHALL import supported Markdown files from a selected local OpenSpec directory without uploading their contents.

#### Scenario: Open a project
- **WHEN** a directory contains current specs or active change artifacts
- **THEN** the application renders a project overview and excludes archived changes.

### Requirement: Show affected capabilities
The application SHALL connect active changes to capability paths found in their delta specifications.

#### Scenario: Delta without current specification
- **WHEN** a delta capability has no corresponding current spec
- **THEN** show the capability separately without asserting that the delta is valid.

### Requirement: Inspect scoped graphs
The application SHALL provide detailed capability and change views with file-scoped Markdown identifiers and delta-operation metadata.

#### Scenario: Review modified requirement
- **WHEN** a modified requirement has a unique current requirement with the same normalized name
- **THEN** allow navigation to that requirement.

### Requirement: Export selected source file
The application SHALL allow editing and downloading the selected Markdown file without automatically overwriting the original.

#### Scenario: Edit imported specification
- **WHEN** the source is edited in the browser
- **THEN** update the graph and allow export of that file.
