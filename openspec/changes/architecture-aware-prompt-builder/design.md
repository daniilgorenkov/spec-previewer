## Proposed architectural changes

This change affects architecture, behavior, and implementation. The existing `ide-host` exposes the prompt actions through its workspace message channel and the `ide-webview` adds a composer alongside the canvas. A local adapter exposes change discovery, artifact discovery, and instruction retrieval to the host. The adapter executes the OpenSpec CLI with fixed subcommands and validated argument tokens. It uses structured output, runs in the selected workspace, and opts out of CLI telemetry and update checks.

The prompt composer accepts structured instruction data and optional rendered architecture context. It preserves OpenSpec instructions, templates, rules, context, dependencies, and additional metadata. An architecture context provider reads the applied contract from `workspace-snapshot` and uses relationship types from `architecture-contract`. The current graph remains available when the canvas displays a change preview. Locally persisted templates use extension global state and are shared across workspaces on the same editor installation. Copy uses the editor clipboard API.

The host reports recoverable CLI and storage errors through the composer. The canvas remains usable independently of the local CLI. The generated prompt is text for review and manual transfer into a coding agent.

The host accepts an optional machine-scoped OpenSpec executable path for editor sessions launched without a shell-managed Node installation on PATH. The adapter resolves the executable from that setting or the editor PATH and gives the configured executable’s directory precedence in the child PATH.

## Create a change from the composer

The composer can create a change through an explicit user action. The existing CLI adapter uses OpenSpec’s native new-change command and saves the request as the change README. The host checks that the target belongs to the selected local OpenSpec workspace and refreshes the canvas after creation. The workspace snapshot and OpenSpec project model recognize the README as an artifact so the draft appears on the canvas before a proposal exists. Other editor navigation continues to be read-only.

## Generate a draft with local vLLM

This adds an implementation and behavior change and a host-side adapter module. On explicit regeneration, the host sends the composed prompt to a configured loopback or private-network vLLM endpoint. The adapter uses the OpenAI-compatible chat-completions API and discovers the model when one model is available. The UI shows the model response and keeps the composed prompt available for review and copying if inference fails. The user can review the output before applying it as an artifact.

## Apply and commit a reviewed draft

An explicit Apply and Commit Draft action writes the reviewed model output to one selected OpenSpec artifact in the current Git workspace and creates a commit scoped to that path. The commit helper validates the artifact path, checks for pre-existing edits, rejects symlinks, and leaves unrelated staged changes out of the commit. The user identifies the capability for spec artifacts. Failure to commit preserves the draft for recovery.

## Workspace vLLM configuration

Before generating, the extension host reads `BASE_URL` and `MODEL_NAME` from the selected workspace’s `.env` using the existing bounded file reader. These values take precedence over editor defaults when present. The host parses assignments as text, passes only the selected values to the vLLM client, and keeps the file out of webview snapshots and composed prompts.

## Check a vLLM connection

The composer accepts a base URL and model override for the open panel. Blank fields use the workspace and editor defaults. An explicit connection check makes a bounded GET request for model IDs and reports whether the selected model is available. The check sends no workspace content. The model endpoint policy for generation applies independently.

The vLLM client accepts private IPv4 addresses for inference so a trusted workstation can use a self-hosted server on its LAN. The composer accepts an optional bearer token for the selected local-network server and keeps it in the current panel session. For non-local addresses the model-list check remains anonymous.

## Draft the complete OpenSpec plan

The planner reads the native OpenSpec status dependency graph and instructions for the standard proposal workflow. It drafts missing artifacts in dependency order, feeding completed artifacts and reviewed-in-memory dependencies into subsequent requests. The composer reviews the resulting file set and applies it in a single scoped Git commit. Existing native artifacts are reused. The additional architecture.md explains the proposed architecture and references the delta specs where machine-readable declarations belong. The workspace model exposes the architecture document for inspection.

## Plan-first workspace

Connection settings live on the workspace front page and are shared with the composer for the panel session. The composer exposes one plan-generation action. The host reports the files being drafted, cancels in-flight vLLM requests on demand, and enforces a two-minute total deadline. It drafts independent artifacts in pairs when the OpenSpec dependency graph allows it. Model requests use a bounded output budget and disable Qwen thinking mode for concise artifact drafts.

## Save, apply, and archive changes

Plan generation writes each completed draft into the selected active change. The artifact store uses exclusive file creation and validates workspace paths. Existing patches, the Git index, and commit history stay outside this flow. The UI can re-read the saved files and open them in the editor.

Apply checks OpenSpec's native apply state and launches the installed apply skill in an interactive OpenCode terminal. The launched session uses the selected self-hosted vLLM model and receives the architecture rules. Archive asks for confirmation, then runs the native OpenSpec archive command with the selected spec-sync option. The workspace refreshes on filesystem changes and after archiving.

## Choose a workflow provider

This changes architecture, behavior, and implementation. The IDE webview groups Codex, Claude Code, OpenCode, and API in one selector above the workspace. Drafting and applying use the selected provider. API is the default and exposes the existing local OpenAI-compatible connection settings. API drafting and the API-backed OpenCode implementation session use that connection.

The host validates the change with the OpenSpec CLI and checks native apply readiness before implementation. The existing handoff module resolves each supported coding CLI and prepares a stage-specific task. The host opens the chosen CLI in the workspace with no initial prompt and copies the task for the user to paste and submit. Each CLI manages its own authentication, model, and approvals.

## Find applied architecture modules

The canvas keeps its hierarchy when OpenSpec moves a change to the archive. Module search includes nested records from the current composed graph and opens the selected match in its parent scope. This provides a direct route from an applied module name or stable ID to its block and bindings.

## Prompt Builder sidebar

The IDE webview hosts the composer alongside the architecture canvas in a right-hand sidebar. It opens by default and a persistent bookmark toggles its visibility. Both views stay mounted while the sidebar is hidden so the canvas selection and composer state survive toggling. The provider selector and the selected API connection settings sit above the shared workspace.

## Pin the API address and model

The IDE host resolves and normalizes the effective API address when the user confirms it. The webview enables entry of a panel token after confirmation and carries the confirmed address with it in memory. All API actions check the address binding before contacting the server. An address mismatch clears the panel token and asks for confirmation again. Plan generation creates one inference session for the entire run, including model discovery.

## Verify the selected change before syncing

The IDE host takes the expected delta paths from the native status response. The workspace snapshot reads the current specs and only the selected change for Sync, recording file-specific failures. It reports incomplete input, composition errors, and a complete change without declarations independently. Archive Without Sync follows the existing confirmed native path.

## Project the result of native spec sync

The snapshot uses the OpenSpec CLI adapter to run the native archive and spec merge against a disposable project assembled from bounded local source reads. The adapter verifies the temporary planning root before invoking archive. Preview and Sync verification use the same projected Markdown. The spec architecture composer validates all surviving declarations against the original manifest and retains source locations and proposed provenance. If the installed CLI cannot project the change, Sync is blocked and the preview shows the diagnostic.
