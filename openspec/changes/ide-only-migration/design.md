## Context

The baseline is main at merge commit `67c2453` after PR #20. The IDE already uses the manifest graph when available and the OpenSpec projection otherwise. The standalone app shares the Markdown parser and Nested Explorer with the IDE but owns its editing operations and classic layout.

## Architecture changes

Remove the `browser-preview`, `classic-layout`, and `markdown-editor` modules and the eight explicit relationships incident to them. Remove their implementation bindings and evidence. Keep the existing IDs and explicit relationships of surviving modules.

Update `nested-explorer` evidence to follow the two IDE review paths and the Webview regression harness. Update `delivery` to describe the Webview and Host build, Chromium verification, and VSIX publication. Rebind the relevant `openspec-project` and `change-overlay` requirements to the current Markdown preview specification. Keep the Architecture Contract, Graph Contract, parser, adapter, projections, layout, and routing.

## Delivery and verification

On the first open of a trusted project with no current architecture, the IDE Webview offers **Create Architecture**. The Extension Host rechecks the workspace, creates a version 1 starter manifest using exclusive creation, refreshes the canvas, and opens the file for editing. Projects with an existing manifest or applied architecture declarations continue to use their current architecture. Setup does not infer modules or relationships.

Make `build` the canonical IDE build and retain `build:ide` as an alias. Package in CI before testing the packaged Webview assets. Use synthetic workspaces for focused IDE checks and retain the repository manifest as a separate test case.

Keep the original standalone proposals and deltas in OpenSpec history. Archive the superseded workspace design and the incomplete sorting request as historical inputs, without treating either as an applied change. Keep the migration artifacts available for review.
