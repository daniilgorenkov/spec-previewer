# Spec Previewer — Product vision

## Problem
Reviewing agent-generated specifications across many Markdown files is difficult. Readers need to understand the system at multiple levels, not merely render individual documents.

## Product
Spec Previewer is a local-first extension for VS Code and VSCodium. Reviewers explore software behavior through nested specification graphs in the IDE. OpenSpec is the first supported specification format. Local review works without an OpenSpec CLI or a running server.

## MVP user journey
1. Open a workspace containing specifications.
2. Open Spec Previewer and see functional modules.
3. Enter a module (e.g. Registration) and inspect its requirements.
4. Enter a requirement and inspect its scenarios, preconditions, actions, outcomes, permissions, prohibitions and constraints when explicitly documented.
5. Navigate back through breadcrumbs or open the exact Markdown source.
6. See updated content after editing the source files.

## Acceptance criteria
- Installable VSIX; works offline without an API key or backend.
- OpenSpec fixture with multiple modules, requirements and success/failure scenarios.
- Nested drill-down, breadcrumb navigation, pan/zoom and source navigation.
- Preserve original requirement/scenario text and source path/range.
- Distinguish documented rules from unknown or unspecified behavior. Never invent dependencies, permissions or prohibitions.
- Graph adapts to file changes; malformed or unsupported content produces actionable diagnostics.
- Architecture and specification review are read-only. Source navigation opens the original document in the editor. Prompt Builder workflows that write files run on explicit user action.

## Architecture direction
Separate format adapters, a format-neutral graph model and editor UI. Nodes have stable identities, typed content, containment and source references. Edges represent explicit relationships; provenance is mandatory for semantic edges. Hierarchy is not fixed-depth. Prefer deterministic parsing. Reuse existing code where practical; audit repository before selecting new dependencies.

## Architecture-first direction
The primary workspace will represent logical architecture independently of specification coverage. An optional versioned YAML manifest is the source of declared modules and relations; specs and implementation paths are bindings, not the architecture itself. Existing spec-only projects retain the current fallback. Repository discovery can propose a manifest for human review, never silently accept inferred claims. Agent integration is optional and provider-neutral; local review must work without an agent. The initial contract is described in [ARCHITECTURE_CONTRACT.md](ARCHITECTURE_CONTRACT.md).

## Next iterations
Visual edits with source diffs and explicit confirmation; user-defined relationships; validation and impact analysis; additional specification formats. AI-assisted analysis is optional, not required for MVP.

## Pilot
Distribute a VSIX to an opt-in reviewer using non-sensitive or authorized local specifications. Observe whether the graph helps answer concrete questions about behavior faster than reading Markdown. Collect feedback on navigation, clarity, missing information and repeat usage. Do not collect or transmit workspace content.

## Delivery sequence
1. Verify the Graph Contract and OpenSpec adapter with unit tests.
2. Verify IDE navigation, workspace refresh, and Prompt Builder in the Chromium Webview harness.
3. Package the VSIX and smoke test local workspaces in VS Code and VSCodium.
4. Pilot and prioritize fixes based on observed usage.

Implementation language, UI libraries and exact dates remain subject to technical audit.
