## Why

Spec Previewer is delivered as a VS Code and VSCodium extension. The standalone Markdown editor and preview duplicate parts of the review experience and require a second production build and test path.

## What Changes

- Remove the standalone entry point, classic graph layout, in-memory Markdown editing and export, and standalone browser tests.
- Build and package the IDE Webview and Extension Host as the only product. Keep the Chromium Webview harness and VSIX release workflow.
- Carry forward regression coverage for OpenSpec inspection, exact source ranges, and delta navigation. Preserve manifest graph navigation, offline review, and all Prompt Builder providers.
- Retire superseded and incomplete legacy changes without synchronizing their deltas into current specifications.

## Capabilities

### New Capabilities

- `ide-workspace` defines IDE-only delivery and the local workspace review flow.

### Modified Capabilities

- `markdown-preview` retains Markdown parsing and section inspection in the IDE, brings forward the applicable OpenSpec project and delta requirements, and drops browser import, editing, and export.

## Impact

The change affects the architecture manifest, OpenSpec history, IDE verification, npm scripts, CI, and product documentation. The Architecture Contract and Graph Contract schemas and existing extension entry points remain compatible.
