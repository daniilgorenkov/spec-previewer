## Context
The existing parser transforms a Markdown file into sections and relations.

## Decisions
- Keep the existing Markdown parser; namespace node identifiers per document.
- Build an overview from default OpenSpec paths, not AI-inferred semantics.
- Separate project overview from detailed capability/change graphs.
- Keep edits in browser memory and export the selected source file.
- Exclude archives and unknown schema artifacts initially.
