## Why

The Prompt Builder launcher and inspector control sit above the graph, and reviewers have to enable the minimap before using it. API users also have to expand a disclosure before they can enter their connection settings.

## What Changes

- Place the `+` launcher and the existing inspector visibility control together in the top-right corner of the architecture canvas. Keep the inspector panel and Prompt Builder overlay in their existing positions.
- Keep the minimap visible whenever the manifest architecture graph is displayed and remove its toggle.
- Show the connection fields and **Check Connection** directly below the provider selector whenever API is selected.

## Capabilities

### New Capabilities

### Modified Capabilities

- `architecture-aware-prompt-builder` moves the launcher into the graph viewport and makes API settings immediately available.
- `architecture-graph-navigation` relocates the manifest inspector control and keeps the minimap visible by default throughout graph navigation.

## Impact

This changes Webview behavior and its presentation. It affects `ide-webview`, `architecture-canvas`, and their local Chromium coverage. The existing Prompt Builder panel remains owned by `ide-webview`. The applied module hierarchy and typed relationships need no edits.

The implemented `architecture-graph-navigation` change still holds the minimap requirement in its delta. Apply that requirement to the baseline before syncing the `new-fixes` modification.
