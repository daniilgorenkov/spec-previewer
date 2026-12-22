## 1. Implement OpenCode prompt delivery

- [ ] 1.1 Confirm the supported OpenCode CLI accepts the interactive `--prompt` option. Update `extension/agent-handoff.cjs` to pass the complete eligible task as one prompt value for draft, regenerate, and apply. Reuse the existing argument limit and embedded NUL checks.
- [ ] 1.2 Update the host handoff message in `extension/extension.cjs` to name the resolved provider. Reuse the clipboard and paste instructions for ineligible prompts and preserve the apply readiness and architecture gates.

## 2. Verify the handoff

- [ ] 2.1 Update `tests/prompt-builder.test.mjs` to cover the full OpenCode draft, regenerate, and apply arguments, including multiline Unicode and shell metacharacters. Cover the oversized and embedded NUL fallbacks and retain the Codex and Claude Code assertions.
- [ ] 2.2 Extend the local IDE workflow harness to verify the OpenCode terminal arguments, provider feedback, and exact clipboard contents on fallback. Verify that blocked or unverified apply requests produce no handoff. Smoke-test prompt delivery with a disposable change in the supported local OpenCode CLI.
- [ ] 2.3 Reconcile the pending provider requirement during integration so it agrees with the OpenCode delivery behavior. Preserve its Architecture Contract v1 declarations and carry this delta's `affects` fence into the applied requirement when it is synced. Refresh architecture implementation bindings and evidence if affected.
- [ ] 2.4 Run `npm run validate:architecture`, the focused handoff tests, `npm test`, `npm run build`, and `npm run test:ide` after the build.
