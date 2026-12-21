## ADDED Requirements

### Requirement: Open a local OpenSpec workspace

The extension SHALL read supported current specifications and active change artifacts from the trusted local workspace, without uploading them for review.

#### Scenario: Open an OpenSpec project

- **WHEN** a workspace contains current specifications or active change artifacts
- **THEN** the IDE displays the supported architecture or OpenSpec view and excludes archived changes.

### Requirement: Show affected capabilities

The extension SHALL connect active changes to capability paths found in their delta specifications.

#### Scenario: Delta without current specification

- **WHEN** a delta capability has no corresponding current specification
- **THEN** the IDE shows it as pending in the OpenSpec view without asserting that the delta is valid.

### Requirement: Inspect scoped graphs

The extension SHALL provide capability and change views with file-scoped Markdown identifiers and delta-operation metadata.

#### Scenario: Review a modified requirement

- **WHEN** a change contains a modified requirement
- **THEN** the reviewer can inspect its operation and open the original delta source while the current requirement remains available in its capability.

## MODIFIED Requirements

### Requirement: Build a graph

The Markdown parser SHALL represent headings with source ranges and containment by the nearest shallower heading or virtual document root. Internal anchor links SHALL produce separate reference edges.

#### Scenario: Heading and reference

- **WHEN** a document contains nested headings and links between headings
- **THEN** the graph preserves their hierarchy, explicit references, and original source ranges.

### Requirement: Inspect sections

The IDE SHALL display the selected heading's direct Markdown content and offer editor navigation to its original source.

#### Scenario: Select a node

- **WHEN** the reviewer selects a source-backed node
- **THEN** its direct content appears in the inspector and the original source range can be revealed in the editor.

## REMOVED Requirements

### Requirement: Import local Markdown

**Reason**: The standalone file picker is retired.
**Migration**: Open the local project as a trusted editor workspace.

### Requirement: Edit source and export

**Reason**: The standalone Markdown editor and download workflow are retired.
**Migration**: Use source navigation and edit the original file in the editor.
