# Development guide

- Read the relevant modules in `architecture/architecture.yaml` before implementing changes. Identify affected module IDs and inspect their associated specifications and requirements.
- Classify the task as an architecture change, behavior change, implementation change, or a combination. For architecture changes, describe the proposed modifications in the relevant OpenSpec change documentation before applying them. Use prose until an Architecture Delta Contract exists.
- The architecture manifest records declared project architecture and the provenance of each entry. Specifications state expected behavior. Source code is the actual implementation. Tests provide verification evidence.
- Preserve stable module IDs. Keep architecture and specification changes traceable to code. Update implementation bindings and evidence when affected.
- Preserve original Markdown and distinguish containment from explicit relationships. Never infer dependencies from prose or silently accept discovered or proposed architecture as current.
- Keep parsing, layout, and UI separate. Keep IDE workspace review and the Chromium Webview harness local. Do not send user documents to external services.
- Add parser tests for edge cases. Run `npm run validate:architecture`, affected tests, `npm test`, and `npm run build` before submitting changes. Run `npm run test:ide` after building changes that affect the IDE.
- Prefer small feature branches and pull requests.
- In new OpenSpec capability specs, declare the modules the spec affects and any explicit relationships in a `yaml architecture` fence. Include architecture edits in the relevant change requirement and carry the declarations into the final spec when applying the change. See [the architecture workspace guide](docs/ARCHITECTURE_WORKSPACE.md#declare-architecture-in-an-openspec-requirement).
