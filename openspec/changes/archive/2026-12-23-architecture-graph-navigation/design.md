## Design

- Keep the existing layout and relationship projection as the source of truth. A pure neighborhood traversal operates only on projected explicit edges and visible change edges, in either direction. A two-hop neighborhood displays existing edges between its members; it never creates inferred relationships.
- In the default one-hop view, retain the existing incident-edge behavior. Dim out-of-neighborhood cards rather than removing them, preserving their coordinates and click targets. The full relationship mode restores all cards and edges. A selected relationship continues to display its explicit evidence.
- Add a collapsible React Flow minimap and a Fit focus action that adjusts only the viewport to frame the selected neighborhood. No additional dependencies are needed.
- In a nested subsystem only, allow switching from the current centered-parent arrangement to the existing ELK layered algorithm. Include the focused parent in that layout input, preserving all projected edges and stable IDs. The root overview remains layered.
- Keep focus, selected IDs, filters, evidence, and specification navigation independent of the chosen layout. No document is changed by these controls.
