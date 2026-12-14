## Proposed architectural changes

Extend the architecture contract with a specification declaration parser and a composition stage. The composition stage uses a valid manifest as an optional starting point. Current requirements can add, replace or remove records by stable ID and explicitly bind affected modules to the containing specification. A declaration cites its fence as evidence. Validate the composed graph atomically using the existing manifest contract.

The workspace snapshot loader composes the current graph from applied requirements. The IDE can request a preview of one active change at a time. A preview is a separate projection with proposed origins on new and replaced records. If a preview is invalid, report the error and keep the current graph available. Applying an OpenSpec change carries its declaration into the current spec through the usual requirement merge. The IDE continues to read workspace files locally.

The existing file watcher refreshes the projection after relevant saves. The architecture validation command verifies the same applied graph and continues checking evidence and binding paths.
