# 3D interface in Design mode's style — short design

Date: 2026-11-24. Status: for approval. Builds on `2026-11-23-3d-mode-design.md`.

## Intent

Make the 3D interface (the 3D mode and a 3D frame worked inside on the design) more minimal, and laid out and drawn the
way Design mode is, while keeping Blender's icons, menus and keys. Decided with the user:

- **Same places as Design.** In the 3D mode, Blender's menus (Object Mode ▾ · View · Select · Add · Object) sit in the
  options bar under the menu bar, where Design shows a tool's options; the tools (select, cursor | move, rotate, scale)
  are Design's left tool stack, in the same spot, size and look. Inside a frame on the design, the same pieces become
  one slim row along the frame's top edge.
- **Flat, no glass.** The frosted glass and blue glow from the last round go: solid panels as in Design, the active tool
  a plain blue fill.

## Approaches considered

1. **Same places as Design (chosen):** menus into the options bar, tools into Design's stack; one slim row in frames.
   Reads as one app; frees the view of floating chips.
2. **Keep the floating layout, restyle only:** cheaper, but the 3D mode would still have its own chrome in its own places.

## The design

**3D mode**
- Options bar shown in the mode (today it is hidden there), holding a 3D group: a label "3D" with the cube icon (as
  `#optTool` names a tool), then the Object Mode / Edit Mode button, a divider, and View · Select · Add · Object as the
  options bar's text buttons. The view starts under it.
- Tools: the same 30 px buttons in a column with 1 px dark seams, rounded ends per group, `rgba(48,48,48,.92)`, active
  `var(--accent-fill)` — Design's `#toolbar` look — placed exactly where `#toolbar` sits in Design (which stays hidden
  in the mode). Two groups: select, cursor | move, rotate, scale.
- Axis ball: no backing disc; same place (top-right of the view).

**A frame worked inside (Design mode)**
- One slim row (24 px) at the frame's top edge, inside it: mode button | View Select Add Object | the five tools as
  icon buttons. Solid `var(--panel)`, `var(--border)`, radius 6, no shadow beyond Design's chips. The axis ball stays
  top-right without a backing. When the frame is too small for the row, the row hides (as the header does today).

**Both**
- Inter on the app's type scale (`--fs-small` / `--fs-main`), `--text` / `--muted`; Blender's icons unchanged; axis
  colours unchanged; the dark view backdrop and Typegen-blue Edit Mode stay (last round).
- No glass, no glow anywhere in the 3D interface (header, tools, ball, keys / full-screen chips).

## Constraints

- `F3D.ui.hdr`, `F3D.ui.shelf`, `F3D.ui.nav`, `F3D.ui.toolBtns` stay as names (plugins and UI scenes use them, e.g. the
  Edit Mode button `.f3d-mode` lives in `hdr`).
- Frames' behaviour unchanged; all frame UI scenes and `mode3d` keep passing (part G's look checks are rewritten to this
  design).

## Left to the builder

Exact spacing, the label's wording, how the frame row trims when narrow, where the full-screen label sits.
