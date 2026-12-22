## 1. Workspace preparation

- [x] 1.1 Add trusted, root-scoped preparation to the IDE host and OpenSpec adapter. Cover fresh and partial scaffolds, repeated and concurrent requests, preservation of existing files, and invalid path or file type errors.
- [x] 1.2 Reuse the tool and provider resolvers to report readiness for each workflow action. Check missing or incompatible CLI, provider executable, apply skill, and model configuration cases.

## 2. Shared architecture verification

- [x] 2.1 Extract the repository checks into the shared verifier and expose it in the packaged host. Preserve the behavior of `npm run validate:architecture` for applied architecture.
- [x] 2.2 Verify the selected change and prospective applied graph with native requirement operation semantics. Add parser and projection tests for misplaced and unclosed fences, unknown IDs, conflicting operations, replacements, removals with surviving references, and exclusion of unrelated changes.
- [x] 2.3 Classify absent proposed implementation paths as pending before implementation and as errors before sync. Test existing and proposed path checks, wrong kinds, unsafe paths, unresolved specification anchors, and invalid evidence ranges.

## 3. IDE workflow integration

- [x] 3.1 Surface **Prepare Environment** and **Verify Architecture** and show path-specific results in the IDE. Refresh workspace readiness after setup and reuse the existing starter-manifest action.
- [x] 3.2 Gate all extension apply providers and spec-sync archive through the shared verifier, alongside native OpenSpec checks. Test correct routing, rejection of invalid input before side effects, retry after edits, and compatibility with OpenSpec-only workspaces.

## 4. Verification and traceability

- [x] 4.1 Update the extension workflow documentation and affected architecture implementation bindings and evidence. Preserve the requirement declarations when syncing the delta to the current spec through OpenSpec.
- [x] 4.2 Run `npm run validate:architecture`, the affected tests, `npm test`, and `npm run build`, then `npm run test:ide`. Exercise first-change creation and a blocked verification flow in the local packaged IDE harness.
