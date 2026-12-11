# Spec Previewer — Product vision

## Problem
Reviewing agent-generated specifications across many Markdown files is difficult. Readers need to understand the system at multiple levels, not merely render individual documents.

## Product
A local-first VS Code/VSCodium extension for exploring and reviewing software behavior through interactive, nested specification graphs. OpenSpec is the first adapter and test fixture, not a product dependency or exclusive format.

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
- Read-only MVP: never rewrite source files.

## Architecture direction
Separate format adapters, a format-neutral graph model and editor UI. Nodes have stable identities, typed content, containment and source references. Edges represent explicit relationships; provenance is mandatory for semantic edges. Hierarchy is not fixed-depth. Prefer deterministic parsing. Reuse existing code where practical; audit repository before selecting new dependencies.

## Architecture-first direction
The primary workspace will represent logical architecture independently of specification coverage. An optional versioned YAML manifest is the source of declared modules and relations; specs and implementation paths are bindings, not the architecture itself. Existing spec-only projects retain the current fallback. Repository discovery can propose a manifest for human review, never silently accept inferred claims. Agent integration is optional and provider-neutral; local review must work without an agent. The initial contract is described in [ARCHITECTURE_CONTRACT.md](ARCHITECTURE_CONTRACT.md).

## Next iterations
Visual edits with source diffs and explicit confirmation; user-defined relationships; validation and impact analysis; additional specification formats. AI-assisted analysis is optional, not required for MVP.

## Pilot
Distribute a VSIX to an opt-in reviewer using non-sensitive or authorized local specifications. Observe whether the graph helps answer concrete questions about behavior faster than reading Markdown. Collect feedback on navigation, clarity, missing information and repeat usage. Do not collect or transmit workspace content.

## Delivery sequence
1. Audit existing implementation and define graph contract.
2. Build or extend OpenSpec adapter and synthetic registration fixture with tests.
3. Implement nested explorer and source navigation.
4. Integrate with VS Code/VSCodium, package VSIX and smoke test.
5. Pilot and prioritize fixes based on observed usage.

Implementation language, UI libraries and exact dates remain subject to technical audit.
