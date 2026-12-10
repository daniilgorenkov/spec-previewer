## MODIFIED Requirements

### Requirement: Retrieve evidence
The system SHALL return cached fragments for an identical query and index version when available.

#### Scenario: Cache hit
- **WHEN** a matching cached result exists
- **THEN** return the cached fragments.
