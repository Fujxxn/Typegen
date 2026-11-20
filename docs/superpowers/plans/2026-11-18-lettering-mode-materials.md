# Lettering Mode with Materials Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Lettering mode to Typegen (type a word, kern, draw over guide letters, move/scale/rotate each letter) with Chrome, Liquid and Plastic materials and PNG export.

**Architecture:** Two new pure modules hold everything that needs no DOM: `lettering.js` (piece data, layout, transforms, sanitising) and `material.js` (mask → height → normals → shading over pixel arrays). `app.js` gains a mode flag and branches in `G()`, `gpos`, `draw()`, pointer handling and export; in Lettering mode `G()` returns the active letter so the existing tool code runs on it unchanged.

**Tech Stack:** Plain browser JavaScript, Canvas 2D, no build step, no new dependency. Pure modules are tested with `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-18-lettering-mode-materials-design.md`

## Global Constraints

- Font mode behaves exactly as before; existing projects load, render and export identically.
- No new dependency, no build step. New files are plain scripts loaded by `index.html` before `app.js`.
- Both new modules end with `if (typeof module !== 'undefined') module.exports = X; else window.X = X;` so node can test them.
- Units are grid units everywhere; material radii are in grid units; 1× export is 30 px per unit.
- A material must read as a lit rounded object: height follows local thickness, no flat top with rounded rim.
- Materials exist only in Lettering mode. Pixel-grid tools (pencil, rect, fill) are unavailable there.
- The folder is not a git repository: there are no commit steps.
- Never use `st.kind`/brush data from a file without the same sanitising glyph strokes get.

## Review Focus

- Empty word, or a word of only spaces: canvas shows nothing, export says "Draw something before exporting", no exception.
- Characters outside the basic plane (emoji) in the word: laid out as one letter each (iterate by code point), never split.
- A letter scaled to zero or flipped by dragging a handle through its centre: scale is clamped to ±0.05 minimum magnitude, inverse mapping never divides by zero.
- Material on a very large piece (4× export of a long word): pixel count capped at 16 MP by lowering the scale, with a toast saying so.
- Opening a project saved in Lettering mode with a malformed `piece` (wrong types, NaN): loads as an empty piece, Font data intact.

---

### Task 1: `lettering.js` — piece data, layout, transforms

**Files:**
- Create: `lettering.js`
- Test: `_test/lettering.test.js`

**Interfaces — Produces** (`TGLettering`):
- `newPiece() -> { text: '', family: 'sans', spacing: 0, showGuides: true, letters: [], material: { type: 'none', depth: 0.6, gloss: 0.6, light: -0.8, tint: '#c8d2dc' } }`
- `newLetter(ch, w) -> { ch, x: 0, y: 0, rot: 0, sx: 1, sy: 1, kern: 0, w, placed: false, strokes: [], paths: [] }`
- `retext(piece, text, widthOf)`: sets `piece.text`; rebuilds `piece.letters` for the non-space code points of `text`, reusing old letters matched by longest common subsequence on `ch`; `widthOf(ch) -> number` gives `w` for new letters. Returns the removed letters that had ink.
- `layout(piece, spaceW)`: for every letter with `placed === false`, sets `x` to the running pen position and `y = 0`; pen advances by `w + piece.spacing + kern`; a space in `text` advances by `spaceW + piece.spacing`. Placed letters still advance the pen.
- `toLocal(L, x, y) -> [x, y]` and `toPiece(L, x, y) -> [x, y]`: inverse pair. Local origin is the letter's baseline-left; rotation and scale pivot on `pivot(L, m) = [w / 2, -m.cap / 2]` in local space; `toPiece` needs `L.px, L.py` set by `setPivot(L, cap)`.
- `matrix(L) -> [a, b, c, d, e, f]` for `ctx.transform`, equal to `toPiece`.
- `clampScale(v) -> number`: magnitude at least 0.05, sign kept (0 → 0.05).
- `sanitizePiece(o, sanitizeStrokes, sanitizePaths) -> piece`: always returns a valid piece; bad input gives `newPiece()`. Numbers clamped: `x, y` ±2000, `sx, sy` via `clampScale` and ≤ 50, `kern` ±40, `w` 0.5–60, `spacing` -5–20, `depth, gloss` 0–1, `light` any finite, `tint` `/^#[0-9a-f]{6}$/i`, `type` one of none/chrome/liquid/plastic, `family` one of sans/serif/mono/narrow, `text` ≤ 40 code points, `ch` exactly one code point.

- [ ] **Step 1: Write failing tests** in `_test/lettering.test.js` (`node:test`, `node:assert`):
  - `retext keeps drawings`: piece with text `BANANA`, give letters[1] a stroke, `retext(p, 'BANANAS', () => 6)` → 7 letters, letters[1] still has the stroke, letters[6].ch === 'S'; then `retext(p, 'BNANAS', …)` returns one removed letter with ink.
  - `retext counts code points`: `retext(p, 'A😀B', …)` → 3 letters.
  - `layout`: widths 6, spacing 1, text `AB C`, spaceW 4 → x = 0, 7, 19; set letters[0].kern = 2 → 0, 9, 21; mark letters[1] placed with x = 100 → stays 100, letters[2].x still 21.
  - `transform round trip`: letter with x 5, y -2, rot 0.7, sx 1.5, sy -0.8 after `setPivot(L, 10)`: `toLocal(L, ...toPiece(L, 3, -4))` within 1e-9 of `[3, -4]`; `matrix(L)` applied to `[3, -4]` equals `toPiece`.
  - `clampScale`: `0 → 0.05`, `-0.001 → -0.05`, `2 → 2`.
  - `sanitizePiece`: `null`, `{letters: 'x'}`, `{letters:[{ch:'AB', x:NaN}]}` all return valid pieces; the last drops the bad letter.
- [ ] **Step 2:** Run `node --test _test/lettering.test.js`. Expected: fails, module not found.
- [ ] **Step 3:** Implement `lettering.js`.
- [ ] **Step 4:** Run again. Expected: all pass.

### Task 2: `material.js` — shading

**Files:**
- Create: `material.js`
- Test: `_test/material.test.js`

**Interfaces — Produces** (`TGMaterial`):
- `heightField(alpha: Uint8ClampedArray|Float32Array, w, h, opts: { blur: number }) -> Float32Array` (0..1 per local dome): inflate by relaxing `laplacian(H) = -1` inside the mask (H = 0 outside), multigrid or coarse-to-fine so it converges in bounded time, then `sqrt(H)`, then divide by a blurred local maximum so that every stroke reaches about the same peak at its centre line regardless of width. `opts.blur` (pixels) blurs and re-thresholds the mask first (Liquid pooling).
- `shade(alpha, w, h, pxPerUnit, material) -> Uint8ClampedArray` RGBA, straight alpha. `material` is the piece's `material` object. Output alpha equals input alpha (except Liquid, whose pooled mask replaces it). `type: 'none'` returns `#111` ink.
- Shading rules: normal from height gradient scaled by `depth`; light direction from `light` (angle, radians) elevated 50°.
  - chrome: reflect the view vector, look up a built-in procedural environment: sky gradient light blue-white → white at horizon, hard dark horizon band just below, warm dark ground lightening downward, two soft strip lights. Contrast curve, `tint` multiplied at 35%.
  - liquid: mask blurred by `0.18 * pxPerUnit` and re-thresholded; colour = tint darkened with thickness; fresnel rim; two tight specular highlights (`gloss` sets exponent 40–400); faint inner caustic on the side opposite the light.
  - plastic: tint × (ambient 0.35 + diffuse); one specular (exponent 20–200 by `gloss`); crease darkening where height is low inside the mask.

- [ ] **Step 1: Write failing tests** in `_test/material.test.js`, using a synthetic mask: 200×120, a horizontal bar 16 px thick and a bar 60 px thick, 255 inside:
  - `domes fully`: across the 60 px bar, height at the centre line ≥ 0.9 and strictly greater than at 10 px from the edge (no flat plateau: `H(centre) - H(10px in) > 0.1`).
  - `thin strokes reach similar peak`: centre of 16 px bar ≥ 0.75.
  - `zero outside`: height 0 where alpha is 0.
  - `alpha preserved` for chrome and plastic: output alpha === input alpha at every pixel.
  - `chrome has range`: luminance over the thick bar spans > 150 of 255 (banded, not flat).
  - `plastic keeps hue`: tint `#ff0000` → mean R > 2 × mean G inside the mask.
  - `liquid pools`: two 16 px bars 6 px apart → output alpha > 128 in the gap's middle.
  - `none is flat ink`: every inside pixel is `17,17,17`.
  - `speed`: `shade` on 1200×400 completes in under 1500 ms in node.
- [ ] **Step 2:** Run `node --test _test/material.test.js`. Expected: fails, module not found.
- [ ] **Step 3:** Implement `material.js`.
- [ ] **Step 4:** Run again. Expected: all pass.
- [ ] **Step 5:** Render a look check: `_test/material-look.html` draws the word "Typegen" with a thick round canvas stroke font plus thin strokes, shaded with each material on a mid-grey and a white background. Open it and judge by eye against the anti-goal; adjust environment and curves until each material is recognisable without its label.

### Task 3: Piece state, save/load, mode switch

**Files:**
- Modify: `index.html` (script tags for `lettering.js`, `material.js` before `app.js`; mode switch in `#chipLeft`; word field chip `#wordChip`; Material button `#matBtn` in the toolbar)
- Modify: `styles.css`
- Modify: `app.js` (`newFont`, `serialize`, `deserialize`, `afterLoad`, `setTool`, toolbar wiring, `window.typegen`)

**Interfaces:**
- Consumes: `TGLettering.newPiece`, `sanitizePiece`.
- Produces: `font.piece`, `font.mode: 'font' | 'lettering'`; `const lettering = () => font.mode === 'lettering'`; `setMode(mode)`; `body.lettering` class toggled by `setMode`; stroke and path sanitising pulled out of `deserialize` into `cleanStrokes(arr)` and `cleanPaths(arr)` and reused for letters.

- [ ] **Step 1:** Extract `cleanStrokes` / `cleanPaths` from `deserialize` with no behaviour change. Verify: load `Sigil.json`, `serialize()` output is byte-identical to before the change (compare in the console against a copy taken first).
- [ ] **Step 2:** Add `piece` and `mode` to `newFont`, `serialize`, `deserialize` (through `sanitizePiece`). `mode` is saved but undo/redo keep the current mode: `undo`/`redo` restore `font.mode` to the value before the swap.
- [ ] **Step 3:** Add the switch and `setMode`. In Lettering mode hide `#glyphChip`, the grid tool slot, `#styleBtn`, `#previewBtn` and the glyph/style/preview panels; show `#wordChip` and `#matBtn`; if the current tool is pencil/rect/fill switch to brush. Canvas backdrop in Lettering mode is `#f4f4f2`.
- [ ] **Step 4:** Verify in the browser: switch modes and back, Font mode looks and behaves as before; reload keeps the mode; a project file with `"piece": 5` loads without error.

### Task 4: Word, guides, layout, kerning

**Files:** Modify `app.js`, `index.html`, `styles.css`.

**Interfaces:**
- Consumes: `retext`, `layout`, `setPivot`, `matrix`.
- Produces: `guideWidth(ch, family) -> number` (measured like `traceGlyph`: font sized so cap height = `metrics.cap`, advance width in units); `relayout Piece()` = `layout` + `setPivot` on every letter + redraw; `drawPiece(ctx, opts: { guides: boolean, ink: string })` draws all letters in piece space (caller sets the view transform); `letterBox(L) -> [x0, y0, x1, y1]` local box: `0..w` by `-cap..0` expanded to the ink bounds.

- [ ] **Step 1:** `#wordIn` text input (max 40) calls `retext` then relayout; removed letters with ink trigger `confirm('Remove the drawing on “X”?')` and the edit is reverted when declined. A Spacing range (-2..8, step 0.25) and a guide-font select (the four `TRACE_FONTS` keys) and a "Guides" checkbox sit in the same chip.
- [ ] **Step 2:** `draw()` branches on `lettering()`: backdrop, faint baseline and cap line across the view, then `drawPiece`. Guides are the letter filled with `rgba(13,153,255,0.16)` in the letter's transform. `fitView` in Lettering mode fits the bounds of all letters.
- [ ] **Step 3:** Kerning with the Move tool: between neighbouring unplaced letters draw a 1 px handle at mid-gap, hit distance 6 px; dragging sets `kern` of the left letter. `Alt + ←/→` changes `kern` of the selected letter by 0.25.
- [ ] **Step 4:** Verify: type `BANANA`, change spacing, kern one gap, edit to `BANANAS`; an emoji is one letter; clearing the field leaves an empty canvas with no error.

### Task 5: Drawing on letters

**Files:** Modify `app.js`.

**Interfaces:**
- Consumes: `toLocal`, `letterBox`.
- Produces: `active` (the letter receiving edits, or null); `pickLetter(x, y) -> letter | null` in piece space: ink hit first (point in any contour of the letter), then guide box, then nearest box within 3 units, the selected letter winning ties; `G()` returns `active` when `lettering()` (letters carry `cells: new Set()` and `adv = w` at run time, not saved); `gpos(e)` returns local coordinates of `active` when `lettering()`, plus `px, py` piece coordinates; contour cache keyed by letter object (`WeakMap`) beside the code-point cache, invalidated by `glyphChanged` when `lettering()`.

- [ ] **Step 1:** On `pointerdown` with brush, line, pen, width, node or eraser in Lettering mode: set `active = pickLetter(...)` before the tool switch runs (an open `penPath` keeps its letter); with no letter, do nothing. Skip the frame-edge, metric-guide and `inFrame` logic.
- [ ] **Step 2:** `glyphChanged` / `fontChanged` in Lettering mode skip tiles and preview and only invalidate, redraw and save. Overlays (`drawVectorOverlay`, `drawStrokeLines`, brush cursor, kind label) draw inside the active letter's transform; cursor radius uses the letter's mean scale.
- [ ] **Step 3:** Verify with a rig `_test/lettering-rig.js` (pattern of `_test/wing.js`): `letteringTest()` sets the word `AB`, draws one Ink stroke on A and one Ironwork stroke on B through pointer events, and returns stroke counts per letter and each letter's contour count. Expected: `{ A: 1, B: 1 }`, both contour counts > 0. Then switch to Font mode and confirm glyph A is untouched.
- [ ] **Step 4:** Verify undo/redo across three strokes, and that the eraser, width and node tools act on the letter under the pointer.

### Task 6: Move, scale, rotate letters

**Files:** Modify `app.js`, `styles.css` (cursors), `index.html` (help text).

**Interfaces:**
- Consumes: `pickLetter`, `toLocal`, `toPiece`, `clampScale`, `letterBox`.
- Produces: `selL` (selected letter); drag kinds `lmove`, `lscale`, `lrot`, `kern`; `copyDrawing(from, to)` deep-copies strokes and paths.

- [ ] **Step 1:** Move tool in Lettering mode: click selects; selection box drawn from `letterBox` through the letter transform, 4 corner handles and one rotate handle 22 px above the top edge; hit distance 7 px. Drag inside moves (`placed = true`); corner drags scale about the pivot, uniform unless Shift, through `clampScale`; rotate handle sets `rot`, Shift snaps to 15°. Arrow keys nudge by 0.25 (Shift 1). Delete clears the letter's ink. Each gesture calls `checkpoint()` once at its start.
- [ ] **Step 2:** Right-click a letter: Flip horizontal (`sx = -sx`), Flip vertical, Reset placement (`placed = false`, rot 0, scale 1, relayout), Clear drawing, Copy drawing, Paste drawing, "Copy this drawing to every X" (shown when another letter has the same `ch`).
- [ ] **Step 3:** Verify: rotate a letter 90°, draw on it, the stroke lands under the pointer; drag a corner through the centre, the letter flips and never vanishes; "Copy to every A" then editing one A leaves the others unchanged; Reset placement returns the letter to the line.

### Task 7: Material panel, live render, PNG export

**Files:** Modify `app.js`, `index.html` (panel `#p-material`), `styles.css`.

**Interfaces:**
- Consumes: `TGMaterial.shade`, `drawPiece`.
- Produces: `renderPiece(pxPerUnit, pad) -> { canvas, x0, y0 } | null` (null when there is no ink): draws all letter ink to an offscreen mask cropped to ink bounds plus `pad` units, runs `shade`, returns the canvas and its piece-space origin; `exportPNG(scale)`.

- [ ] **Step 1:** Panel with a 4-way segment (None, Chrome, Liquid, Plastic), ranges Depth and Gloss (0..1), Light (-π..π), colour input Tint, and a Shadow checkbox. Opened by `#matBtn`; uses the existing panel system (`layout`, `togglePanel`).
- [ ] **Step 2:** In `draw()`, when the material is not None and no drag is in progress, draw the cached `renderPiece(view.z * dpr, …)` image in place of flat ink; the cache is dropped by any ink, transform, material or zoom change and rebuilt in a `requestAnimationFrame` so input never blocks. During a drag draw flat ink. While a material slider is being dragged render at half resolution; full on release. The optional shadow is the mask blurred and offset away from the light, drawn under the piece at 25% black.
- [ ] **Step 3:** In Lettering mode `#exportBtn` and the menu item read "Export PNG" and open a popup with 1×, 2×, 4×. `exportPNG(scale)` renders at `30 * scale` px per unit with 1 unit of margin, lowers the scale so the canvas stays ≤ 16 MP (toast: "Exported at N× to stay within size limits"), and downloads `<name>.png` via `canvas.toBlob`. With no ink: toast "Draw something before exporting".
- [ ] **Step 4:** Verify: each material shows on canvas after a stroke; sliders respond; exported PNG has a transparent background and matches the canvas; an empty piece and a spaces-only word give the toast; 4× on a long word gives the size toast.

### Task 8: Whole-feature check

- [ ] **Step 1:** `node --test _test/` passes.
- [ ] **Step 2:** Font mode regression: `Sigil.json` and `cyber-sigil-recreation.typegen.json` render the same as before (screenshot compare of glyph view and Preview panel) and `.otf` export still downloads.
- [ ] **Step 3:** Full run in Lettering mode: type a word, draw two letters with two brushes, rotate one, kern, set Chrome, save project, reload the page, reopen, undo several steps, export PNG at 2×.
- [ ] **Step 4:** Update the help overlay text with the Lettering-mode gestures.
