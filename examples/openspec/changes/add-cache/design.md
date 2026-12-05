## Context
Retrieval currently searches on every request.

## Decisions

### Cache key
Use a normalized query and index version.

### Invalidation
Expire results on index updates.
