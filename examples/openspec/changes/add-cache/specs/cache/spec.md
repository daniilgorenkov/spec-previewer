## ADDED Requirements

### Requirement: Cache retrieved fragments
The cache SHALL store fragments keyed by query and index version.

#### Scenario: Index updated
- **WHEN** the index version changes
- **THEN** previous cached results SHALL NOT be reused.
