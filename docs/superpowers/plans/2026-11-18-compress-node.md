# Compress node Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `compress` shape-effect node that redraws ink as a low-resolution picture blown back up.

**Architecture:** One function `compressInk(ink, p, w)` in `brushes.js` beside `dotScreen`, using the same canvas
rasterising and `isoLoops` tracing; one `NODE_DEFS.compress` entry; one `NODE_MENU` entry. The Processor picks it
up through `procSlot`.

**Tech Stack:** Plain JS, 2D canvas. No build step, no dependency.

**Spec:** `docs/superpowers/specs/2026-11-18-compress-node-design.md`

## Global Constraints
- No change to existing node types, saved brush format, or `processor.js`.
- Runs only where `document` exists; without it the ink is returned unchanged.

## Review Focus
- Empty or zero-size ink: returned unchanged.
- Very large shape with a tiny `pixel`: grid is capped, never hangs.
- Threshold removes everything (strong negative bleed on a hairline): the node returns no ink, not the original.
- Two strokes side by side: their pixel grids coincide (grid origin snapped to the page).
- Holes (counters) keep the right winding so they stay open.

---

### Task 1: `compressInk` and the node

**Files:** Modify `brushes.js` (new function after `dotScreen`; `NODE_DEFS.compress` after `dots`; `NODE_MENU` Shape effects).

**Interfaces:** `compressInk(ink: Contour[], p: {pixel, stretch, soften, bleed, blocks}, w: number) -> Contour[] | null`
(null = nothing to work on).

- [ ] Implement `compressInk`.
- [ ] Add `compress: { name: 'Compress', in: 'shape', out: 'shape', params: { pixel: num(0.35, 0.05, 2, 0.01), stretch: num(1, 0.25, 4, 0.05), soften: num(0.6, 0, 1, 0.05), bleed: num(0, -1, 1, 0.05), blocks: num(0.25, 0, 1, 0.05) } }`.
- [ ] Add `'compress'` to Shape effects in `NODE_MENU`.

### Task 2: Check in the app
- [ ] Node appears in the node editor palette and in the Processor's Add menu.
- [ ] On a drawn letter: stair-steps at soften 0, blobs at 1, gaps close with bleed up, counters stay open, no console errors.
- [ ] Review Focus cases above, by evaluating `compressInk` in the page.
