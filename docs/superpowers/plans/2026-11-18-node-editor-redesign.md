# Brush Node Editor Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Search palette, collapsed nodes, wire-first adding and canvas navigation for the brush node editor.

**Architecture:** Everything stays inside `window.TGNodeUI` in `nodes-ui.js`; the palette is one fixed-position element the module creates itself. The graph layer gets a `translate + scale` view. No change to `brushes.js` or to saved data.

**Tech Stack:** Plain browser JS, DOM + SVG, existing CSS variables. No build step, no dependencies.

**Spec:** `docs/superpowers/specs/2026-11-18-node-editor-redesign-design.md`

## Global Constraints

- Saved brushes load and render identically; `brush.nodes` / `brush.links` shapes unchanged.
- No new permanent chrome beyond one muted hint line in the canvas corner.
- Zoom range 0.3–2×. Stroke and Output nodes cannot be deleted or duplicated.
- Editor keys act only while the pointer is over `#p-brush` and focus is not in a text field; they must not reach `app.js` shortcuts (Tab = glyph peek, Delete, F).
- Every structural change is one undo step (`api.checkpoint()` once, then `api.commit()`).

## Review Focus

- Wire dragged from a shape (purple) node into empty space: nothing but Output accepts it — connect to Output, never show an empty palette.
- Panel opened while hidden has zero size: fit must wait until the canvas has a size.
- Undo/redo re-renders the graph: a selected node that no longer exists must clear the selection.
- Query with no match: palette shows "No nodes match", Enter does nothing.
- Dragging a slider inside an expanded node must not move the node, pan, or deselect.

---

### Task 1: Markup, styles, view transform, selection, collapsed nodes

**Files:** Modify `index.html` (`#p-brush`, help row for N), `styles.css` (brush node editor block), `nodes-ui.js`.

**Interfaces — produces:** `view = {x, y, k}`; `toLayer(e) -> [x, y]`; `setSel(id|null)`; `fit()`; `centerOn(node)`; `summary(node) -> string`.

- [ ] Header: `#brushSel`, hidden `#brushName` (shown only while renaming), `#brushMenu` ("…": Rename, New brush, Duplicate, Delete, Fit view), `#nodeAdd`, close. Remove `#brushNew/#brushDup/#brushDel`.
- [ ] Each node renders a `.gn-sum` summary line and a `.gn-body`; `.gnode.sel` shows the body, others the summary. Selecting toggles classes (no re-render, so a drag started by the same press survives).
- [ ] Wheel zooms about the cursor; node drag deltas divide by `view.k`; a press on empty canvas that does not move clears the selection.
- [ ] `fit()` on brush change and on first non-zero size.
- [ ] Verify in the browser: Liquid shows 13 compact nodes fully in view; clicking one expands it; wheel zooms; undo still works.

### Task 2: Search palette

**Files:** Modify `nodes-ui.js`, `styles.css`.

**Interfaces — produces:** `openPalette({ clientX, clientY, at, need, from, mode })` where `need` is `'path' | 'shape' | null`, `from` a node to wire from, `mode` `'add' | 'jump'`; `rank(query, name, hint, group) -> number` (0 = no match).

- [ ] Ranking: name prefix 100, word prefix 80, name substring 60, all tokens in hint/group 20, name subsequence 10.
- [ ] Empty query: "Recent" (max 5, `localStorage['typegen.nodeRecent']`) then groups with headings; chips All + groups filter.
- [ ] Keys: Up/Down, Enter, Esc, Tab cycles chips. Opens on Tab, double-click, right-click on empty canvas and from Add node. `Ctrl+F` opens jump mode over `brush.nodes`.
- [ ] Verify: Tab → type "liq" → Enter adds Metaball; "zzz" shows the empty state.

### Task 3: Wire-first adding, insert on wire, keyboard actions

**Files:** Modify `nodes-ui.js`, `styles.css`, help text in `index.html`.

- [ ] Wire released on empty space opens the palette with `need` = the source's output type and connects the pick; a shape wire connects straight to Output.
- [ ] A node with no links dragged over a compatible wire highlights it (`.wire.hot`) and splices in on release, in the same undo step as the move.
- [ ] A palette-added node is wired after the selected node when types fit, then becomes the selection.
- [ ] `Delete`/`Backspace`, `Ctrl+D`, `F` on the hovered panel.
- [ ] Verify each in the browser; confirm no console errors and that a reload restores the same brushes.
