## 1. Canvas controls

- [x] 1.1 Place the shell-owned `+` launcher inside the active graph viewport at the top right. Preserve the workspace fallback, inspector overlay positioning, and keyboard focus behavior across canvas views.
- [x] 1.2 Move the manifest inspector visibility control beside `+` and retain its expanded state and current selection behavior.
- [x] 1.3 Render the manifest minimap whenever the graph renders and remove its toggle and visibility state. Keep its pan and zoom interactions.

## 2. API provider settings

- [x] 2.1 Render the connection fields and **Check Connection** inline when API is selected. Preserve edited values across provider switches and keep the existing connection validation and feedback.

## 3. Verification and specification sync

- [x] 3.1 Update the local Chromium Webview harness to verify the launcher and inspector control positions, viewport anchoring during pan and zoom, the initially visible minimap in overview and subsystem views, and the absence of its toggle. Cover inspector and Prompt Builder focus, narrow layout, and the workspace fallback.
- [x] 3.2 Update provider coverage to check immediate field visibility, value retention across provider switches, and **Check Connection** feedback. Remove interactions with the retired disclosure.
- [x] 3.3 Update the workspace guide's minimap instructions and refresh affected architecture evidence references. During specification sync, apply the preceding graph navigation requirement before this modification and retain the architecture fences with the applied requirements.
- [x] 3.4 Run `npm run validate:architecture`, the affected tests, `npm test`, and `npm run build`. Run `npm run test:ide` against the built Webview.
