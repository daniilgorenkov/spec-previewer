# Architecture plan

This change updates the IDE presentation architecture and the behavior of the Prompt Builder entry point. The [delta requirement](specs/architecture-aware-prompt-builder/spec.md#requirement-keep-the-composer-beside-the-canvas) binds the three affected modules through `affects`.

| Existing module | Proposed responsibility | Implementation and evidence |
| --- | --- | --- |
| `ide-webview` | Own the canvas `+` control, overlay visibility, keyboard focus, and the lifetime of the existing builder instance. | `src/ide-webview.tsx`, `src/style.css`, `tests/ide-browser.mjs` |
| `architecture-canvas` | Provide the inspector area used to position the overlay in the manifest and OpenSpec-only views. Keep canvas and inspector state mounted while the overlay is visible. | `src/manifest-view.tsx`, `src/architecture-view.tsx`, `src/style.css` as needed, with coverage in `tests/ide-browser.mjs` |
| `prompt-builder` | Supply the existing workflow UI and continue to own its request, selection, and progress state across overlay dismissal. | `src/prompt-builder.tsx` and existing workflow coverage, exercised through the new entry point in `tests/ide-browser.mjs` |

Both `architecture-canvas` and `prompt-builder` retain `ide-webview` as their containment parent. The shell still renders the canvas via `ide-webview-to-architecture-canvas` (`calls`). The composer still sends workflow requests via `prompt-builder-to-ide-host` (`publishes_to`). Use the shell to coordinate placement and visibility. Containment and placement carry no additional relationship operations.

The Contract v1 projection adds requirement bindings to the existing records. At implementation time, revise the manifest description of `ide-webview` to describe the canvas-launched inspector overlay, and update relevant code and test evidence for the affected records. Bind the modified requirement by its existing anchor in the applied specification and retain the declaration in the requirement when syncing it.
