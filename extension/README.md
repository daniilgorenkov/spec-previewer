# Spec Previewer

Explore architecture and its associated specifications from a trusted local VS Code or VSCodium workspace. Run **Spec Previewer: Open Workspace** from the Command Palette.

The extension opens `architecture/architecture.yaml` when present. Select a module to inspect its specifications, relationships, implementation bindings, and evidence. Choose **Open subsystem** to drill down. Use the editor buttons to open the original source at the cited range.

OpenSpec-only workspaces use the capability and change canvas. In architecture workspaces, changes map to modules through bound current OpenSpec files. Unmapped changes appear with an explanation.

The workspace canvas loads saved files. Prompt composition uses the local OpenSpec CLI. Draft generation uses self-hosted vLLM.

## Prompt Builder

Use **New Change** to start from a request. Enter a kebab-case name such as `add-search`, describe the change in **Your request**, and choose **Create Change**. OpenSpec saves the request in the new change’s README. The builder selects the new change and its proposal artifact when available, ready to generate a prompt. The change and README can also be inspected on the workspace canvas.

Install OpenSpec where the editor can find it on its PATH. For an NVM installation, set **Spec Previewer: Open Spec Path** in User Settings to the absolute path returned by `command -v openspec`. The builder was verified with OpenSpec 1.7.0.

### Configure vLLM

Open **vLLM connection** on the workspace front page. Enter the base URL and model name, then use **Check Connection** to query the advertised models. Blank fields use the workspace `.env` values `BASE_URL` and `MODEL_NAME`, then editor defaults. The default base URL is `http://127.0.0.1:8000/v1`.

Draft generation supports loopback and private IPv4 addresses. An optional bearer token stays in the current panel and is cleared when you change the base URL. A loopback server can also use `VLLM_API_KEY` from the editor environment.

### Draft the complete change

Use the **Prompt Builder** sidebar beside the architecture canvas. The bookmark on the right hides or reopens it without losing your request or drafts. Select a change, enter your request, and choose **Generate Plan**. The builder follows OpenSpec’s artifact dependencies to draft missing proposal, design, delta specs, and tasks files. With architecture guidance enabled it also adds `architecture.md`. Machine-readable declarations belong in the delta specs so they can be carried into the applied requirements.

The composer shows which files are being drafted. Use **Cancel Generation** to stop the run. The whole plan has a two-minute deadline.

Each draft is saved inside the change as soon as its generation finishes. Review the saved files in **Plan file** or use **Open File in Editor** to inspect and edit them. A canceled run keeps the files already saved, and another run drafts the missing artifacts.

Choose **Apply Change** after reviewing the plan. Spec Previewer checks OpenSpec’s apply state and starts the installed `openspec-apply-change` skill in an interactive OpenCode terminal with the selected vLLM model and architecture rules. Install OpenCode and the apply skill in the workspace before using this action.

Choose **Archive Change** to move an active change into the OpenSpec archive. When delta specs exist, the confirmation offers to sync them into current specs so the architecture declarations carry forward. Staging and committing remain separate Git actions.
