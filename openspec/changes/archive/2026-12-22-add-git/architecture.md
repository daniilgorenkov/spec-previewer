# Architecture plan

This change adds a Git CLI adapter (`git-cli`) inside the VS Code workspace host (`ide-host`). The adapter owns repository discovery, initialization, and scoped commits against the locally installed Git executable.

- `ide-host` coordinates Git preparation and the confirmed archive. Its existing call to `openspec-cli` still performs native OpenSpec operations.
- `prompt-builder` and `ide-webview` continue to route user actions and display setup and archive results.
- `openspec-apply-runner` remains bound to the apply scenario. The archive commit runs in the host after native archive returns.
- `workspace-files` continues to provide the existing workspace path boundary.

The `git-cli` module's `parentId` records containment. The new `ide-host-to-git-cli` relationship, of type `calls`, records the host invoking the adapter for preparation and archive. The preparation requirement owns both declarations. The archive requirement binds the adapter through `affects`, and the existing OpenSpec relationship keeps its stable ID. Both requirement fences carry forward into the applied specifications on sync.

Bind the adapter to `extension/git-cli.cjs` when implemented. Verify the proposed projection and update implementation references and evidence for the affected host and UI modules. Use local temporary repositories to verify Git behavior and the IDE harness to verify the workflow.
