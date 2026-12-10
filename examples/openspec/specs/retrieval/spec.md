# Retrieval

## Purpose
Find relevant evidence for the answer generator.

## Requirements

### Requirement: Retrieve evidence
The system SHALL retrieve relevant document fragments.

#### Scenario: Query with matching documents
- **WHEN** a query matches indexed documents
- **THEN** return relevant fragments.

### Requirement: Rank evidence
The system SHALL rank retrieved evidence.
