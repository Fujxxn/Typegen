# Brush node editor redesign — short design

Approved 2026-11-18.

## Intent
Make the brush node editor quick to work in: find any of the 43 node types by typing, see a brush's
graph without a wall of sliders, and move around the graph easily.

## Goals
- Any node reachable in a few keystrokes.
- A graph readable at a glance; controls shown only where the user is working.
- Zoom, fit, jump-to-node, selection with keyboard actions.

## Non-goals
- No change to how brushes run (`brushes.js`), to node types, or to the saved brush format.
- No multi-select / marquee, no minimap, no node groups.

## Anti-goals
- Existing saved brushes must load and render identically.
- No extra permanent chrome: new features are summoned (palette, menu), not docked.

## Approaches
1. **Summoned search palette + collapsed nodes (picked).** Keeps the canvas clear, scales with node count,
   matches what node tools users already know (Tab search).
2. Docked node library sidebar. Always visible and browsable, but adds permanent clutter to a 780px panel —
   against the brief.
3. Keep the right-click list, add submenus. Cheapest, but no typing and still slow with 43 nodes.

## Design
**Palette** — opens at the cursor on Tab, double-click or right-click on empty canvas, and from the
"Add node" button. Text field, four category chips, result rows (name, one-line hint, in→out colour dots).
Filter matches name, hint and category; ranked name-prefix > name-substring > hint. Empty query shows
recently used first (kept in localStorage), then all by category. Arrows + Enter place, Esc closes.

**Wire-first** — releasing a dragged wire on empty space opens the palette limited to nodes whose input
matches; the picked node is created there and connected. Dragging a node onto a wire inserts it when its
types fit. A node added from the palette while another is selected is wired after the selection when types fit.

**Nodes** — collapsed by default: title plus a one-line summary of parameter values. The selected node
expands to show its controls. (My call: one extra click before a slider; buys a readable graph.)

**Header** — brush selector, a "…" brush menu (rename, new, duplicate, delete), Add node, close.
The name field and three icon buttons go away; rename is inline from the menu.

**Navigation** — wheel zooms about the cursor (0.3–2×); `F` fits the graph; `Ctrl+F` opens the palette in
"jump to" mode listing nodes in this graph; click selects; `Delete` removes and `Ctrl+D` duplicates the
selection (Stroke and Output stay fixed). Keys act only while the pointer is over the node panel.

## Files
`nodes-ui.js`, `styles.css`, the `#p-brush` markup and help text in `index.html`. `app.js` only if a hook
is missing from the `TGNodeUI` api.

## Left to the builder
Exact sizes, colours within the existing variables, summary formatting, ranking details.
