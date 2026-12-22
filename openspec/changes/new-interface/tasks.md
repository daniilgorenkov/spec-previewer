## 1. Webview composition

- [x] 1.1 Add the accessible canvas `+` launcher and replace the sidebar and bookmark with one initially hidden Prompt Builder panel. Keep its component instance mounted and preserve the existing provider settings and message wiring.
- [x] 1.2 Position the panel over the inspector in both canvas variants, with a bounded fallback when the inspector is hidden or unavailable. Verify that opening and closing preserves canvas dimensions and inspector selection.
- [x] 1.3 Add the close control, Escape handling, focus transfer and restoration, and input shielding for the covered inspector. Keep panel contents scrollable and the close control reachable at narrow widths.

## 2. Architecture and verification

- [x] 2.1 Update the manifest description, affected specification bindings, and code and test evidence as described in architecture.md. Keep the Contract v1 fence with the modified requirement when syncing the spec.
- [x] 2.2 Update the local Chromium Webview harness to exercise the `+` launcher and existing workflows. Cover initial visibility, keyboard dismissal and focus return, retained composer and inspector state, a reply arriving while closed, stable graph geometry, and narrow, fallback, and fresh workspace views.
- [x] 2.3 Run `npm run validate:architecture`, the affected tests, `npm test`, and `npm run build`. Run `npm run test:ide` against the resulting Webview bundle.
