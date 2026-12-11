# Architecture workspace

Architecture Contract v1 uses `depends_on` for several kinds of dependency. The dogfooding manifest describes type-only and build dependencies in relation descriptions and cites their imports or build entries. Test coverage is supported by test evidence and the delivery module. The contract has no dependency phase field.

OpenSpec bindings under `openspec/specs` refer to current requirements. Bindings under `openspec/changes` refer to proposal deltas. Markdown bindings refer to contracts or design documents. The format and repository path preserve these distinctions for review. The schema has no lifecycle field for a specification binding.

Evidence records support the reported relationship at the cited code locations. Architecture validation checks references and graph invariants. It cannot verify behavior or determine whether the graph exhaustively reflects code.

## Local workflow

Open the repository folder in a trusted VS Code or VSCodium workspace and run **Spec Previewer: Open Workspace**. Select a module to inspect its bindings and choose **Open subsystem** to enter it. Select a typed edge to inspect the original endpoints and provenance. Use **Read evidence** to load an excerpt on demand, or **Open evidence in editor** to reveal the cited range.

A valid manifest works without an OpenSpec folder. Without a manifest, the older OpenSpec canvas remains available. A malformed manifest displays the validation error. Use the root coverage view to find missing or unresolved bindings. Supported Markdown anchors are heading slugs without a leading hash. OpenSpec drill-down uses supported files within the workspace's top-level `openspec/` folder.

The change overlay maps active OpenSpec deltas to modules that bind the corresponding current specification path. Multiple bindings and changes can share a module. Unmapped changes appear with a reason. The overlay displays specification operations and leaves the manifest untouched.

Run `npm run validate:architecture` from the checkout. Structural failures and invalid references fail CI. Unbound modules are informational. The workspace host enforces trusted, bounded file access and blocks symlinks in repository-relative paths. Diagnostic excerpts and source navigation stay local.
