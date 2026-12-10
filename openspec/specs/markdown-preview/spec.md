# Markdown preview

## Requirements

### Requirement: Import local Markdown
The application SHALL read one Markdown file in the browser without uploading its contents.

#### Scenario: Open a file
- **WHEN** a user selects a Markdown file
- **THEN** the application renders its structure and content.

### Requirement: Build a graph
The application SHALL represent top-level Markdown headings as nodes, with hierarchy edges to their nearest shallower heading or virtual document root. Internal anchor links SHALL become separate reference edges.

#### Scenario: Heading and reference
- **WHEN** a document contains nested headings and links between headings
- **THEN** hierarchy and reference edges are visually distinguishable.

### Requirement: Inspect sections
The application SHALL display the selected heading's direct Markdown content and connected nodes.

#### Scenario: Select a node
- **WHEN** the user selects a node
- **THEN** its content appears in the preview panel.

### Requirement: Edit source and export
The application SHALL allow editing full Markdown source and exporting it without silently overwriting the original file.

#### Scenario: Edit a heading
- **WHEN** the source heading changes
- **THEN** the graph updates and the updated Markdown can be downloaded.
