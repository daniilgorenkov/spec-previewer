# Architecture-first overview — stage 1

Pilot feedback: the main canvas should communicate documented system architecture rather than the file hierarchy. Current specifications form the baseline; active changes will be a separately toggleable overlay on the same canvas. Drill-down and source navigation remain available.

## Implemented contract
- projectArchitecture(graph) returns current source-backed module nodes and explicit directed inter-module edges.
- Exclude synthetic pending modules and change/delta descendants from the baseline.
- Project descendant edges to their owning modules; group by relation kind and ordered module endpoints. Retain canonical edge IDs and distinct source references.
- Keep disconnected modules. Do not synthesize root edges, dependencies or inferred implementation status.
- Preserve canonical graph and its internal relations for drill-down.

A Markdown reference is not necessarily a runtime dependency. Current means present in the current specification, not verified against code.

## Next stages
1. Changes overlay: map delta operations to baseline and proposed modules, preserve evidence and distinguish simultaneous changes.
2. Architecture canvas: layout, status styling, filters and search.
3. Module drill-down with change context and source reveal.
4. Regression tests, large workspace visual tests, VSIX and manual IDE pilot.

Stage 1 is a pure projection, not yet connected to the UI.
