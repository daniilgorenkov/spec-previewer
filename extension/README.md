# Spec Previewer

Explore architecture and its associated specifications from a trusted local VS Code or VSCodium workspace. Run **Spec Previewer: Open Workspace** from the Command Palette.

The extension opens `architecture/architecture.yaml` when present. Select a module to inspect its specifications, relationships, implementation bindings, and evidence. Choose **Open subsystem** to drill down. Use the editor buttons to open the original source at the cited range.

OpenSpec-only workspaces use the capability and change canvas. In architecture workspaces, changes map to modules through bound current OpenSpec files. Unmapped changes appear with an explanation.

Only saved files are loaded. The extension is read-only and works offline without an AI provider.
