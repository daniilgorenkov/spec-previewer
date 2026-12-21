## ADDED Requirements

### Requirement: Collapse graph subtrees
The application SHALL allow hiding descendants without changing Markdown.

#### Scenario: Collapse a module
- **WHEN** a parent node is collapsed
- **THEN** its descendants and their incident edges are hidden.

### Requirement: Edit a section
The application SHALL preserve unrelated sections when editing a heading body.

#### Scenario: Save section
- **WHEN** a user saves a valid section body
- **THEN** only that body and its boundary whitespace are changed.

### Requirement: Create headings and draft capabilities
The application SHALL allow adding a child heading or creating an explicitly unvalidated capability scaffold.

#### Scenario: Add child
- **WHEN** a unique child heading is created
- **THEN** the heading is inserted inside the selected subtree.

### Requirement: Create references
The application SHALL persist graph-created references as standard Markdown links.

#### Scenario: Connect two documents
- **WHEN** two imported Markdown-backed nodes are connected
- **THEN** a relative Markdown reference is inserted into the source document.
