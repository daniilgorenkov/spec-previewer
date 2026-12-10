# Development guide

- Markdown is the source of truth. Preserve original text and distinguish hierarchy from explicit links.
- Keep parsing, layout, and UI separate. Do not infer semantic dependencies from text.
- Keep the browser development harness and read-only IDE pilot local; do not send user documents to external services.
- Add parser tests for edge cases. Run npm test and npm run build before submitting changes.
- Prefer small feature branches and pull requests.
