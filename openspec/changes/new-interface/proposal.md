## Why

Prompt Builder takes up its own column in the IDE workspace. A `+` button on the canvas gives users direct access to the existing builder while keeping more space available for architecture review.

## What Changes

- Add a `+` button labeled **Open Prompt Builder** for assistive technology in the workspace canvas controls.
- Start with Prompt Builder closed. Open the full existing builder in a dismissible panel over the inspector area and replace the old sidebar and bookmark.
- Preserve the builder's working state and the underlying canvas and inspector state across close and reopen.

## Capabilities

### New Capabilities

### Modified Capabilities

- `architecture-aware-prompt-builder` — Open the existing Prompt Builder from the canvas and show it over the inspector.

## Impact

The IDE Webview shell, canvas presentation, and local Chromium Webview coverage are affected. This changes user-visible behavior and the shell's composition responsibility. The existing Prompt Builder workflow, provider settings, and host message protocol continue to serve the panel.
