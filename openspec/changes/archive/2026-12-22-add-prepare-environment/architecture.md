# Architecture plan

This change extends the existing IDE workflow and makes architecture verification part of the shipped host. The [IDE workspace delta](specs/ide-workspace/spec.md) owns the Architecture Contract v1 declarations.

## Affected modules

| Existing module IDs | Proposed responsibility |
| --- | --- |
| `ide-host`, `ide-webview`, `prompt-builder` | Dispatch preparation and verification for the selected local root and change. Show readiness and diagnostics. Gate implementation and spec sync in the host. |
| `openspec-cli`, `workspace-files` | Resolve and run the installed OpenSpec CLI, create bounded local setup paths, and retain native readiness and validation checks. |
| `codex-handoff`, `openspec-apply-runner`, `vllm-client` | Reuse existing provider executable, apply skill, and model configuration checks for their respective workflows. |
| `architecture-validation`, `workspace-snapshot`, `spec-architecture`, `architecture-contract` | Share applied and selected-change verification across the IDE and CLI. Reuse snapshot loading, architecture composition, and contract validation. |

## Containment and relationships

Retain the existing containment, including `architecture-validation` under `delivery` and `prompt-builder` under `ide-webview`. The verifier stays in the existing validation module because the IDE and repository CLI use the same rules.

The verification requirement declares `ide-host-to-architecture-validation` with type `calls`. The host invokes the packaged verifier at the manual, pre-implementation, and pre-sync checkpoints. Setup and status requests reuse the existing Prompt Builder, host, and OpenSpec adapter routes. Existing validation relationships to the contract, snapshot, workspace files, and Markdown parser are reused. The plan requires no module, relationship, or containment removals.

## Verification and traceability

Verify the applied graph, the selected proposal, and the prospective graph produced by applying the selected requirement operations. Check graph structure, filesystem references, and spec anchors. Preserve the plan's proposed status until native synchronization. The [implementation tasks](tasks.md) cover parser and projection regressions, host workflow checks, and packaged IDE verification. When applying the change, carry the delta fences into the current requirement and update the verifier's implementation bindings and source evidence to match the shipped entry points.
