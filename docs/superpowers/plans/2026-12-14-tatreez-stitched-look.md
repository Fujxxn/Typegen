# Tatreez Stitched Look Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A second look for Tatreez layers in which every stitch reads as real embroidery floss on real cloth.

**Architecture:** Thread pictures (a full cross, `/`, `\`) are drawn once per thread colour, screen cell size and
variant into small canvases (strands, plies, sheen, shading, crossing shadow, tucked ends, drop shadow), then stamped
per cell with `drawImage`; the cloth is a cached pattern tile aligned to the cell grid. `tzPaint` hands over to the
stitched paint when the layer's look is Stitched. Settings are one layer look `tzLook`.

**Tech Stack:** plain browser JS (classic scripts, one shared scope), 2D canvas, Node `--test`, headless Edge scenes.

**Spec:** `docs/superpowers/specs/2026-12-14-tatreez-stitched-look-design.md` (and the brush's spec,
`docs/superpowers/specs/2026-12-14-tatreez-brush-design.md` › Stitch look).

## Global Constraints

- The cell map, the chart export and the Chart look are unchanged; the Stitched look draws exactly the cells
  `tzPiece(l)` holds, each inside its own cell (nothing between cells, nothing counted differently).
- Holes of the cloth sit on the cell grid: cell (i, j) spans `[i*w, (i+1)*w] × [j*w, (j+1)*w]` in layer units.
- Crossing order: bottom leg `/` (bottom-left to top-right), top leg `\` over it.
- Per-cell variation is seeded by the cell's indices (and the layer id), so a redraw never changes it.
- No presets: settings are look, cloth (linen / aida), cloth colour, strands (1–3), sheen, light angle, margin.
- Speed: a 200 × 200 piece's stitched paint at a zoom where a cell is 12 screen px takes under 40 ms (best of 3) in
  headless Edge; pictures rebuild only when the screen cell size crosses a step.
- Under 4 screen px a cell: a textured square in the thread colour on the cloth colour (no per-strand drawing).
- New app names start with `tz` / `TZ`; never edit `brushes.js` / `helpers.js`; UI compact (memory *UI: ultra
  compact*).

## Review Focus

- A cloth colour close to a thread colour (black thread on black cloth): the stitch must still read by its sheen and
  shadow, not vanish.
- Export at a scale much larger than the screen (PNG at 4×): pictures are rebuilt at the export's cell size, capped,
  never a blurred upscale of the screen ones.
- A layer with Tatreez strokes and other brushes' strokes: the plain ink still draws on top.
- Zooming in and out quickly: no frame draws with pictures of the wrong size for long, no unbounded cache growth.
- Switching back to Chart restores exactly the Chart look as before (pixel-equal).

---

### Task 1: The look setting and its controls

**Files:**
- Modify: `app.js` (one `defineLook('tzLook', …)` beside the others), `app-tatreez.js` (`tzLookOf(l)`, canvas menu rows
  in `tzMenuRows`, a hand-over in `tzPaint`), `app-layers.js` (Properties rows for a Tatreez layer)
- Create: `app-tatreez-stitch.js` (stub `tzStitchPaint(c, l, look)` that paints the Chart look for now), `<script>` in
  `index.html` after `app-tatreez.js`
- Test: `_test/regress/rig.js` + `_test/regress/ui.js` scene `tatreez-stitched`

**Interfaces:**
- Produces: `TZ_LOOK0 = { look: 'chart', cloth: 'linen', clothColor: '#efe6d2', strands: 2, sheen: 0.5, light: 135, margin: 2 }`;
  `tzLookOf(l) → TZ_LOOK0 merged with l.tzLook`; `tzLookClean(v) → cleaned object | undefined` (look in the two names,
  cloth in the two names, clothColor hex, strands 1–3 integer, sheen 0–1, light 0–359 integer, margin 0–20 integer);
  `tzStitchPaint(c, l, look)`.

- [ ] Scene step: a Tatreez layer; canvas menu › *Stitched* sets `l.tzLook.look === 'stitched'` as one undo step; save
      and reopen keep it; *Chart* puts it back; a layer duplicate keeps it.
- [ ] Implement the look (`defineLook('tzLook', { clean: tzLookClean, raster: 'bake' })`), the two menu rows (checked by
      the current look) and Properties rows (look, cloth, cloth colour, strands, sheen, light, margin) shown only for
      `tzOn(l)`; `tzPaint` calls `tzStitchPaint` when the look is stitched.
- [ ] Run `node _test/regress/ui.js tatreez-stitched`, then `tatreez`; commit.

### Task 2: The thread pictures

**Files:**
- Modify: `app-tatreez-stitch.js`
- Create: `_test/rigs/tatreez-stitch-sheet.js` (Node driver over `_test/tools/live.js`: a close-up sheet of thread
  pictures, colours madder red, black, indigo, gold, white, green, at cell sizes 12, 24, 48, 96 px, strands 1/2/3, both
  cloths, into `passes/tatreez/stitched/threads.png`)

**Interfaces:**
- Produces: `tzThreadPic(color, px, kind, opts, variant) → canvas` where kind is `'x' | '/' | '\\'`, px the cell size in
  device pixels, opts `{ strands, sheen, light }`; drawn with a margin so the drop shadow fits (canvas is `ceil(px * 1.5)`
  square, the cell centred); cached by `color|px|kind|strands|sheen|light|variant`, at most 600 entries (oldest
  dropped). `TZ_VARIANTS = 6`.

- [ ] Rig: renders the sheet; first run with the stub shows flat squares (record it).
- [ ] Implement: each leg a band from corner hole to corner hole, about 0.42 of the cell wide for 2 strands (0.3 for
      1, 0.5 for 3); each strand a cylinder shaded across its width (dark edges, lit middle by the light angle), plies
      as slanted twist bands along it with their own shading; sheen a soft specular streak along the thread modulated
      by the twist; leg ends narrowed and darkened into the hole; the top leg's shadow on the bottom leg; a soft drop
      shadow under both; variants change twist phase, a little width, angle (≤ 2°) and tension sag.
- [ ] Look at the sheet against the references (see Task 5's reference step if they are in) and fix what reads flat;
      commit with the sheet path in the message.

### Task 3: The cloth

**Files:**
- Modify: `app-tatreez-stitch.js`; extend the sheet rig with cloth swatches

**Interfaces:**
- Produces: `tzClothTile(cloth, color, px) → canvas` (a repeat of whole cells: linen 8 × 8 cells, aida 4 × 4, cached by
  its arguments, at most 40 entries); linen: evenweave threads two per cell each way, slubs, slight colour variation,
  holes where four threads part at cell corners; aida: square blocks per cell with holes at the corners, a soft weave
  on each block.

- [ ] Rig swatches: linen and aida in cream, black, indigo, white at 12, 24, 48 px a cell, with a 3 × 3 of crosses on
      each, holes lined up with the crosses' ends.
- [ ] Implement; check the alignment numerically in the rig (a cross's end pixels fall in a hole: the cloth's
      darkest 10 % of pixels near each corner).
- [ ] Commit.

### Task 4: The stitched paint

**Files:**
- Modify: `app-tatreez-stitch.js` (`tzStitchPaint`), `_test/regress/rig.js` scene `tatreez-stitched`

**Interfaces:**
- Consumes: `tzPiece(l)` (cells, bounds, w), `tzThreads(l)`, `tzLookOf(l)`, `tzThreadPic`, `tzClothTile`.

- [ ] Scene steps: switching Stitched → Chart gives pixels equal to the Chart look before; a 200 × 200 fill at 12 screen
      px a cell paints under 40 ms (best of 3); every cell of a small piece has thread pixels inside its own cell and
      none in another cell's middle; PNG export at 4× builds pictures at the export cell size (cache key seen) and
      stays sharp; other brushes' strokes still drawn on top.
- [ ] Implement: cloth under the piece's bounds grown by `margin` cells (pattern anchored at the layer origin so holes
      stay on the grid); only cells inside the visible part of the canvas; device cell size from the transform, rounded
      to steps (each step about 1.25× the last) for the picture cache; per cell a seeded variant and a jitter under 3 %
      of a cell; below 4 px a cell the textured-square fallback; then other brushes' strokes as `tzPaint` draws them.
- [ ] Run `ui.js tatreez-stitched`, `tatreez`, `tatreez-chart`, `node _test/check.js`; commit.

### Task 5: Realism round, motif sheet, notes

**Files:**
- Create: `references/tatreez/` (reference photos: the user's, or downloaded with the user's OK — the controller
  handles this), `_test/rigs/tatreez-stitched-motifs.js` (all 19 motifs stitched on linen, cream and black, into
  `passes/tatreez/stitched/motifs.png`)
- Modify: `app-tatreez-stitch.js` (tuning), root `CLAUDE.md` and `_test/CLAUDE.md` rows, the map

- [ ] Side-by-side sheet: a render of a close-up and a mid-distance view beside each reference, in
      `passes/tatreez/stitched/compare-<n>.png`; list ten differences (memory *Review rounds: 10 differences*) and fix
      them; repeat until the list is only small things.
- [ ] Stitched motif sheet.
- [ ] `node _test/tools/map.js`, `node _test/tools/bump-version.js --changed`, `node _test/check.js`, `run.js`
      (pixel-exact; the Chart look and every old case unchanged); notes in CLAUDE.md; commit.
