## Decisions
- Markdown is the source of truth; graph operations produce deterministic text edits.
- Preserve unaffected source ranges and reject section edits that change heading structure.
- Separate view-only collapse state from document changes.
- Resolve relative references only within imported files; project cross-view links onto overview scopes.
- Draft capabilities are explicit, unvalidated current-spec scaffolds. No automatic delta application or on-disk write.
