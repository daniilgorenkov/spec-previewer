## 1. Git adapter and environment preparation

- [x] 1.1 Add the local Git adapter for executable detection, worktree discovery, and explicit repository initialization. Verify missing Git, a standalone folder, repeat setup, a nested workspace folder, and a linked worktree.
- [x] 1.2 Wire Git readiness into the trusted **Prepare Environment** action and show the initialization result or installation guidance alongside the existing setup checks.

## 2. Archive and commit

- [x] 2.1 Update archive confirmation to show the current branch and commit subject. Add preflight checks for trust, Git and identity, branch state, conflicting operations, and overlapping staged or spec edits while preserving the existing archive modes and verification.
- [x] 2.2 Create the scoped commit from the native archive result and any specs updated by sync. Preserve unrelated staged, unstaged, and untracked files. Report the archive path, branch, and commit ID on success.
- [x] 2.3 Refresh the workspace and report affected paths and commit recovery steps if Git fails after archive. Recheck the branch and path state before committing and keep native archive out of the recovery flow.
- [x] 2.4 Exercise both archive modes, cancellation, preflight blockers, the first commit on a named branch, tracked and untracked change files, global ignore rules affecting artifacts, unrelated edits in the workspace or containing worktree, and failures after a successful archive using disposable local repositories and the IDE harness.

## 3. Architecture traceability and verification

- [x] 3.1 Verify the selected change's Architecture Contract v1 projection with the implemented adapter and update affected implementation bindings and evidence. Preserve both requirement fences when the deltas are applied.
- [x] 3.2 Run `npm run validate:architecture`, the affected tests, `npm test`, and `npm run build`, then run `npm run test:ide` against the built extension.
