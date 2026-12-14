## Why

Coding agents need the original OpenSpec artifact instructions and the project’s architecture conventions to draft changes that remain traceable when applied.

## What Changes

- Add a Prompt Builder to the existing Spec Previewer workspace.
- Create changes from a request and discover active changes and artifacts using the local OpenSpec CLI.
- Combine original artifact instructions and the user’s request with optional architecture context and rules.
- Save custom templates locally and copy the generated prompt to the clipboard.
- Generate a draft with local vLLM and apply and commit the reviewed artifact.

## Capabilities

- `architecture-aware-prompt-builder` provides local prompt composition for an active OpenSpec change and artifact.

## Impact

The workspace host and webview gain a prompt request and reply protocol. The prompt composer consumes the current workspace architecture snapshot. The existing canvas and OpenSpec files remain available through their existing workflows.
