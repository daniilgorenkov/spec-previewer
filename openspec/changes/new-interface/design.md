## Context

The IDE shell currently starts with a mounted Prompt Builder in a collapsible sidebar. The manifest canvas can hide its inspector. The OpenSpec-only fallback has its own inspector, and a fresh workspace can start without either view. Prompt Builder stores the request, selection, and host replies in component state.

## Goals / Non-Goals

Keep one composer instance available from every canvas state that supports the existing workflow. Preserve independent geometry and state for the canvas and composer. The design is scoped to Webview composition and reuses the existing provider selector, connection settings, and workflow protocol.

## Decisions

- Put the launcher in the shared canvas controls owned by the IDE shell. Canvas-specific toolbars were considered. A shared launcher also works on the initial setup and diagnostic views and keeps one focus-return target.
- Use one shell-controlled, non-modal panel above the inspector footprint. Use the same responsive placement as the shown inspector, including the stacked layout, and anchor a bounded panel to the inspector side of the canvas when the inspector is hidden or unavailable. Keep the panel outside graph transforms so pan and zoom leave its position stable. A modal dialog was considered. The inspector-area panel leaves the visible graph available for reference.
- Keep the existing builder mounted and hide its wrapper while closed. Conditional mounting was considered. Retaining the component instance preserves the draft and lets outstanding progress and replies resolve while the panel is closed.
- Move focus to the panel's close control when opening and restore it to the launcher on dismissal. Exclude covered inspector controls from pointer and keyboard interaction while the panel overlaps them. Keep the canvas and its inspector mounted to preserve navigation and selection.

Module ownership and requirement bindings are described in [architecture.md](architecture.md).

## Risks / Trade-offs

- Separate inspector layouts can cause the panel to overlap graph controls at narrow widths. Test the panel position and access to its close control in both canvas variants and with the inspector hidden.
- A hidden builder can receive results. Check that closing and reopening during an outstanding request preserves the result when it arrives.

## Migration Plan

Ship the launcher and overlay with the next IDE build. The change requires no migration of settings or saved plan files. Reverting the Webview layout and corresponding specification restores the sidebar.
