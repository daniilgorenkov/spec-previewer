## Why

OpenSpec changes and the architecture canvas currently require separate edits. A specification needs a way to declare the modules and relationships it affects and to carry those declarations into the current architecture when its requirements are applied.

## What changes

- Add a versioned YAML declaration for OpenSpec requirements.
- Build the current canvas from applied declarations and any existing manifest.
- Preview a selected active change against the current graph with an explicit proposal indicator.
- Refresh the local canvas after source saves and surface invalid declarations with their file and line.
