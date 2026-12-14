## Proposed architectural changes

This change affects architecture, behavior, and implementation. The existing `ide-host` exposes the prompt actions through its workspace message channel and the `ide-webview` adds a composer alongside the canvas. A local adapter exposes change discovery, artifact discovery, and instruction retrieval to the host. The adapter executes the OpenSpec CLI with fixed subcommands and validated argument tokens. It uses structured output, runs in the selected workspace, and opts out of CLI telemetry and update checks.

The prompt composer accepts structured instruction data and optional rendered architecture context. It preserves OpenSpec instructions, templates, rules, context, dependencies, and additional metadata. An architecture context provider reads the applied contract from `workspace-snapshot` and uses relationship types from `architecture-contract`. The current graph remains available when the canvas displays a change preview. Locally persisted templates use extension global state and are shared across workspaces on the same editor installation. Copy uses the editor clipboard API.

The host reports recoverable CLI and storage errors through the composer. The canvas remains usable independently of the local CLI. The generated prompt is text for review and manual transfer into a coding agent.

The host accepts an optional machine-scoped OpenSpec executable path for editor sessions launched without a shell-managed Node installation on PATH. The adapter resolves the executable from that setting or the editor PATH and gives the configured executable’s directory precedence in the child PATH.

## Create a change from the composer

The composer can create a change through an explicit user action. The existing CLI adapter uses OpenSpec’s native new-change command and saves the request as the change README. The host checks that the target belongs to the selected local OpenSpec workspace and refreshes the canvas after creation. The workspace snapshot and OpenSpec project model recognize the README as an artifact so the draft appears on the canvas before a proposal exists. Other editor navigation continues to be read-only.

## Generate a draft with local vLLM

This adds an implementation and behavior change and a host-side adapter module. On explicit regeneration, the host sends the composed prompt to a machine-configured loopback vLLM endpoint. The adapter uses the OpenAI-compatible chat-completions API and discovers the model when one model is available. The UI shows the model response and keeps the composed prompt available for review and copying if inference fails. The user can review the output before applying it as an artifact.

## Apply and commit a reviewed draft

An explicit Apply and Commit Draft action writes the reviewed model output to one selected OpenSpec artifact in the current Git workspace and creates a commit scoped to that path. The commit helper validates the artifact path, checks for pre-existing edits, rejects symlinks, and leaves unrelated staged changes out of the commit. The user identifies the capability for spec artifacts. Failure to commit preserves the draft for recovery.
