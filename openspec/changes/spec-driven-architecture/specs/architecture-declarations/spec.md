## ADDED Requirements

### Requirement: Declare architecture in specifications

The workspace SHALL accept explicit versioned architecture declarations in OpenSpec specification Markdown. A declaration SHALL identify stable module IDs for bindings and record additions, replacements, or removals. Typed relationships SHALL have explicit endpoints. The workspace SHALL retain the declaring document and line range as evidence for added and replaced records.

#### Scenario: Apply a declaration without a manifest

- **WHEN** an applied specification declares valid modules and relationships
- **THEN** the workspace shows the declared architecture on the canvas.

#### Scenario: Correct a manifest record

- **WHEN** an applied declaration replaces a manifest record by stable ID or explicitly removes a record
- **THEN** the workspace validates and displays the corrected architecture.

### Requirement: Preview architecture changes locally

The workspace SHALL let users preview one active change against the current architecture. The workspace SHALL identify the result as a proposal and refresh it after relevant files are saved.

#### Scenario: Preview before applying

- **WHEN** a user selects an active change with an architecture declaration
- **THEN** the workspace displays the proposed graph.
- **AND** the current view continues to use applied declarations.

#### Scenario: Reject an inconsistent declaration

- **WHEN** a declaration is malformed or produces an invalid graph
- **THEN** the workspace reports a diagnostic and rejects that projection.

```yaml architecture
version: 1
affects: [architecture-contract, workspace-snapshot, architecture-canvas]
```
