# Architecture workspace

Architecture Contract v1 uses `depends_on` for several kinds of dependency. The dogfooding manifest describes type-only and build dependencies in relation descriptions and cites their imports or build entries. Test coverage is supported by test evidence and the delivery module. The contract has no dependency phase field.

OpenSpec bindings under `openspec/specs` refer to current requirements. Bindings under `openspec/changes` refer to proposal deltas. Markdown bindings refer to contracts or design documents. The format and repository path preserve these distinctions for review. The schema has no lifecycle field for a specification binding.

Evidence records support the reported relationship at the cited code locations. Architecture validation checks references and graph invariants. It cannot verify behavior or determine whether the graph exhaustively reflects code.
