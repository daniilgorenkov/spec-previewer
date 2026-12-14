# Spec Previewer

Explore architecture and its associated specifications from a trusted local VS Code or VSCodium workspace. Run **Spec Previewer: Open Workspace** from the Command Palette.

The extension opens `architecture/architecture.yaml` when present. Select a module to inspect its specifications, relationships, implementation bindings, and evidence. Choose **Open subsystem** to drill down. Use the editor buttons to open the original source at the cited range.

OpenSpec-only workspaces use the capability and change canvas. In architecture workspaces, changes map to modules through bound current OpenSpec files. Unmapped changes appear with an explanation.

The workspace canvas loads saved files. Prompt generation works locally without an AI provider.

## Prompt Builder

Use **New Change** to start from a request. Enter a kebab-case name such as `add-search`, describe the change in **Your request**, and choose **Create Change**. OpenSpec saves the request in the new change’s README. The builder selects the new change and its proposal artifact when available, ready to generate a prompt. The change and README can also be inspected on the workspace canvas.

Open **Prompt Builder** in the Spec Previewer workspace. Select an active OpenSpec change and artifact, enter your request, then choose **Regenerate Prompt**. Review the result and use **Copy Prompt** to paste it into Codex, OpenCode, or another coding agent.

Install OpenSpec where the editor can find it on its PATH. If you installed OpenSpec through NVM and launch your editor from the desktop, set **Spec Previewer: Open Spec Path** in User Settings to the absolute path returned by `command -v openspec` in your shell. On Windows the override accepts an executable ending in `.exe`. Then use **Refresh Changes**. The builder uses the CLI’s JSON commands for change discovery, artifact status, and instructions. It has been verified with OpenSpec 1.7.0. Use **Refresh Changes** after creating or archiving a change outside the builder.

OpenSpec’s own instructions, project context, rules, templates, and dependencies are included in the prompt. Turn off **Include architecture instructions** to omit Spec Previewer’s additions. The architecture context comes from the current manifest and applied declarations. Edit the template for the current prompt, use **Save Template** to keep it across sessions on this editor installation, or use **Reset to Default** to restore the built-in rules. Prompt generation and clipboard transfer take place locally.

### Generate and commit a model draft

**Regenerate Prompt** sends the composed prompt to a local vLLM server. The default **Spec Previewer: Vllm Base Url** is `http://127.0.0.1:8000/v1`. Set **Spec Previewer: Vllm Model** if the server advertises multiple model IDs. If your server uses authentication, launch the editor with `VLLM_API_KEY` in its environment.

Review the model draft, then use **Apply and Commit Draft** to save and commit the selected artifact. For specs, enter the capability path before regenerating. The editor displays the exact target and keeps other staged files out of the commit. If Git signing fails, the draft remains staged. You can retry the same draft after fixing signing or choose **Skip GPG signing for this commit**.
