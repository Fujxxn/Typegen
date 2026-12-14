# Tatreez brush (first build) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Tatreez brush in Typegen's brush list that stitches on one cell grid per layer, places library motifs that
clear room in tiled fills and sit on their rhythm, builds motifs by symmetry, stitches typed text, and exports a
stitch chart PDF / PNG.

**Architecture:** Pure maths and data in `tatreez.js` (a factory, no DOM) + `tatreez-motifs.js`; the piece is composed
**app-side** from all Tatreez strokes of a layer (`TGTatreez.compose`), because the engine runs one stroke at a time.
`buildContours` (app.js) takes Tatreez strokes out of the engine's batch and puts the composed cells' ink in their
place, so every ink consumer (SVG, bounds, pick, raster) sees the real piece; the coloured Chart look is painted by
`app-tatreez.js` as the Wildstyle look is. A minimal brush node draws one stroke's own cells for previews.

**Tech Stack:** plain browser JS (classic scripts, one shared scope), Node's `node:test`, headless Edge UI scenes
(`_test/regress/ui.js` + `rig.js`), `TGPdf` (pdfwrite.js) for the PDF.

**Spec:** `docs/superpowers/specs/2026-12-14-tatreez-brush-design.md` (read it first; this plan argues from it).

## Global Constraints

- Never edit `brushes.js` or `helpers.js` (lock-hashed). All new code in new files + the small hooks named below.
- App files share one scope: every new top-level name starts with `tz` / `TZ` (or `TGTatreez`).
- Brush id: `tatreez`. Save mark for old projects: `tatreezBrush: 1` (add-only, as `wildBrush`).
- Cell `(i, j)` covers `[i·w, (i+1)·w) × [j·w, (j+1)·w)`, `w` = the layer's **first** Tatreez stroke's `w`.
- "If the screen shows it, the chart counts it": nothing between cells, no overlaps, half crosses only as `/` `\`.
- Motif record fields exactly as the spec's *Data › Motif*; stroke data exactly `st.tz` as the spec's *Data › Stroke*,
  plus `st.tz.m` (the motif copy) and `st.tz.cells` (text) per *Where the piece is made*.
- Later strokes win a cell; clearing and linking act only on earlier strokes.
- Moves snap to whole cells; Ctrl T on Tatreez strokes: 90° turns and flips only; layer turn / warp refused.
- Fabric counts offered: 11, 14, 16, 18 per inch; 28 and 32 linen over two. Bold line every 10 cells. Chart pages
  overlap by 3 cells.
- No presets / themed palettes; built-in motifs carry `reviewed: false`; no invented regions or meanings.
- UI copy: plain names, 11 px compact (memory: *UI ultra compact*); keep the existing Switcher behaviour unchanged.
- After any root `.js` / `.css` edit made by script, run `node _test/tools/bump-version.js --changed`.
- Commits: other sessions share the git index; commit through a private index (memory: *Commit via a private
  index*): `GIT_INDEX_FILE` from HEAD, add only this task's files, `commit-tree`, `update-ref main <new> <old>`,
  then `git reset -q -- <files>` so the shared index matches. Message ends with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A click with no motif in hand** (a 1-point stroke): must stitch exactly the one cell under it, not nothing
   (finishStroke keeps `n < 4` strokes as raw points). Test in Task 5.
2. **Cells at negative indices** (stitching above / left of the layer origin): floor, not truncation, so `-0.2·w` is
   cell `-1`. Test in Task 1.
3. **A place whose stored motif copy is the only copy** (the library motif deleted, project reopened): it still
   draws identically. Test in Task 5.
4. **A large fill** (a closed stroke 200 × 200 cells): compose stays under 100 ms and the fill is cached per layer,
   not redone per paint. Test in Task 2 (timing) and Task 5 (cache hit).
5. **Two threads with nearly the same colour** placed from different motifs: one thread in the key, not two
   (`tzMatchThread` within ΔE-ish distance 12 in RGB). Test in Task 5.

---

### Task 1: Grid maths, motif transforms and symmetry (`tatreez.js`)

**Files:**
- Create: `tatreez.js`
- Create: `_test/tatreez.test.js`

**Interfaces:**
- Produces (on `TGTatreez = TGTatreezFactory()`, also `TGTatreezFactory` global for the worker):
  - `cellOf(x: number, y: number, w: number) → [i, j]` (floor)
  - `lineCells(a: [i,j], b: [i,j]) → [[i,j]…]` supercover line, no diagonal gaps, ends included, no repeats
  - `motifCells(m: Motif, rot: 0|90|180|270, flip: boolean) → { w, h, cells: [[i,j,t,s]], back: [[i0,j0,i1,j1,t]] }`
    (rotation about the motif's box, result re-based to 0,0; `/` and `\` swap under a single turn or flip)
  - `symComplete(cells: [[i,j,t,s]], size: [w,h], sym: 'none'|'mirrorX'|'mirrorY'|'four'|'eight') → cells` (unique)
  - `symWedge(i, j, size, sym) → boolean` (is this cell in the wedge you draw in: left half / top half / top-left
    quarter / the eighth above the diagonal of the top-left quarter)
  - `cleanMotif(o) → Motif | null` (fills defaults: `s` 'x', `sym` 'none', `repeat` `[w+1, h+1, 0]`; drops cells
    outside the box; `reviewed` kept)
  - `key(i, j) → 'i,j'`

- [ ] **Step 1: Write the failing tests** in `_test/tatreez.test.js` (load the file into a `vm` context, as
  `_test/wildstyle.test.js` does):
  - `cellOf(-0.2, 0.5, 1)` → `[-1, 0]`; `cellOf(2.99, 3, 1)` → `[2, 3]`.
  - `lineCells([0,0],[3,1])` contains every cell a pen would cross and each consecutive pair shares an edge.
  - `motifCells` of an L of three cells turned 90 four times returns the original; a flip twice returns the original;
    a `'/'` cell becomes `'\'` after one flip.
  - `symComplete([[0,0,0,'x']], [5,5], 'four')` → the four corners; `'eight'` on `[[1,0,…]]` → 8 cells;
    `'mirrorX'` on an odd width keeps the centre column once.
  - `cleanMotif({ w: 3, h: 3, cells: [[5,5,0]] })` drops the cell; repeat defaults to `[4,4,0]`.
- [ ] **Step 2: Run** `node --test _test/tatreez.test.js` → FAIL (file missing).
- [ ] **Step 3: Implement** the functions above in `tatreez.js` as `function TGTatreezFactory() { … return {…} }`
  then `var TGTatreez = TGTatreezFactory();` (worker-safe: no DOM, no outer references).
- [ ] **Step 4: Run** `node --test _test/tatreez.test.js` → PASS.
- [ ] **Step 5: Commit** `tatreez.js`, `_test/tatreez.test.js`: "Tatreez: grid, motif turns and symmetry".

### Task 2: Compose a piece from strokes (`tatreez.js`)

**Files:**
- Modify: `tatreez.js`, `_test/tatreez.test.js`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `compose(strokes: [{ pts: number[] /*flat x,y*/, w, tz }], w: number) → { cells: Map<'i,j', { t, s, from }>,
    fills: [{ from, origin:[i,j], step:[dx,dy,ox], copies: [{ at:[i,j], keys:[…] }] }] }`
    `from` = the stroke's index. Ops per the spec table: `stitch` (lineCells through the points' cells; 1 point = 1
    cell), `erase`, `place` (the stroke's last point's cell = the motif's centre cell, `tz.m` turned by `rot` /
    `flip`, threads via `tz.thread` map), `fill` (copies of `tz.m` on its `repeat` from the fill's origin = the cell
    of its first point; a copy's cells kept only where the cell centre is inside the stroke's polygon), `text`
    (`tz.cells` offset to the first point's cell; then `tz.edits`).
  - Rhythm: a `place` whose cell is inside an earlier fill moves to that fill's nearest copy position, unless
    `tz.free` is true (Shift held).
  - Clearing: a `place` / `text` removes from earlier fills **whole copies** whose cells come within `tz.gap ?? 1`
    cells (Chebyshev) of its cells.
  - `inkOf(cells: Map, w: number) → contours` in the engine's contour format (copy `toContour` / `cw` from
    `wildstyle.js`): per cell an X of two bars inset 12 % of `w`, each bar `0.18·w` wide; `/` `\` one bar.
- [ ] **Step 1: Failing tests**: stitch of 2 points 3 cells apart → 4 cells; a 1-point stitch → 1 cell; erase after
  stitch clears; later stitch over an earlier one changes `t`; a fill of a 2×2 motif with repeat `[3,3]` in a
  10×10-cell square → only whole-cell, inside cells, copies at 3-cell steps; a place inside it snaps to the nearest
  copy position and removes every copy within 1 cell, keeping the rest whole; `tz.free` keeps the place where
  clicked; the same strokes composed twice (and after `JSON.parse(JSON.stringify())`) → identical maps; a 200×200
  cell fill composes in < 100 ms.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `compose`, `inkOf` (point-in-polygon at cell centres, even-odd).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit**: "Tatreez: compose a piece, fills, rhythm and clearing".

### Task 3: Built-in motifs (`tatreez-motifs.js`)

**Files:**
- Create: `tatreez-motifs.js` (`var TZ_MOTIFS = [Motif…]`, also `TGTatreez.MOTIFS` reads it when present)
- Create: `_test/rigs/tatreez-sheet.js` (contact sheet → `passes/tatreez/motifs.png`, via the save server)
- Modify: `_test/tatreez.test.js`

**Interfaces:**
- Produces: `TZ_MOTIFS`: about 20 motifs, `source: 'traditional'`, `reviewed: false`, ids `tz-<slug>`, a `cat` field
  (`stars`, `trees`, `birds`, `borders`, `fillers`), one thread (madder red `#a3201d`) unless the form needs two,
  odd sizes so there is a centre cell, `repeat` on all, `sym` as built. The set: eight-pointed star, Moon of
  Bethlehem, cypress tree, old man's teeth, feathers, chicken feet, tents, amulet triangle, heart, wheat ear, rose,
  S-hook border, cross-band border, dot filler, little star filler, diamond filler (+ up to 4 more simple fillers /
  borders). Names only; `region` / `meaning` blank unless widely recorded. Charted fresh, never copied from a book.
- [ ] **Step 1: Failing test**: every `TZ_MOTIFS` entry passes `cleanMotif` unchanged in cells; ids unique; each with
  `sym` 'four' / 'eight' equals `symComplete` of itself; every `cat` is one of the five.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Chart the motifs** cell by cell (build each from its wedge with `symComplete` in a scratch script,
  then paste the full cell lists).
- [ ] **Step 4: Run** → PASS; run the rig (`typegen-rib` save server) and look at `passes/tatreez/motifs.png`: every
  motif reads as its form, symmetric where claimed.
- [ ] **Step 5: Commit** (not `passes/`): "Tatreez: first set of built-in motifs (unreviewed)".

### Task 4: The brush in every engine and in new / old projects

**Files:**
- Modify: `tatreez.js` (node + `install` + `BRUSHES`), `locks.js` (`wire`), `app-pvwork.js` (`init` + message),
  `index.html` (scripts: `tatreez.js` and `tatreez-motifs.js` after `wildstyle.js`, before `locks.js`), `app.js`
  (new-project brushes, save object, add-only load step), `_test/regress/cases.js` (`DEFAULT_IDS`, `BW`)
- Test: `_test/tatreez.test.js`, `node _test/regress/ui.js wild` (unchanged), new scene in Task 5

**Interfaces:**
- Produces: node type `tzStitch` (`in: 'path'`, `out: 'shape'`, params `{}`): `fn(paths, p, w)` → `{ contours:
  inkOf(compose([{ pts, w, tz: { op: 'stitch' } }], w).cells, w), blobs: [] }` (a stroke's own cells: previews only).
  `NODE_MENU`: `['Draw the line', ['tzStitch']]`. `BRUSHES = [{ id: 'tatreez', name: 'Tatreez', nodes: [path in →
  tzStitch → output], links }]` shaped like `TGWild.BRUSHES`. `install(e)` as `TGWild.install`.
  App: `tzBrushes()` in app.js beside `wildBrushes()`; save object gains `tatreezBrush: 1`; load: `if
  (!o.tatreezBrush) for (const b of tzBrushes()) if (!f.brushes.some(x => x.id === b.id)) f.brushes.push(b)`.
- [ ] **Step 1: Failing test**: an engine-shaped stub `{ NODE_DEFS: {}, NODE_MENU: [] }` gets `tzStitch` from
  `install`; a second `install` is a no-op; `BRUSHES[0].id === 'tatreez'`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**, wire `locks.js` (one `try` line beside TGWild's), the worker
  (`m.tatreez = TGTatreezFactory.toString()` and `self.TGTatreez = …` beside `m.wild`), app.js, index.html, cases.js.
- [ ] **Step 4: Run** `node --test _test/tatreez.test.js`, `node _test/check.js`, `node _test/regress/run.js` (old
  cases pixel-exact), then `run.js --only brush-tatreez --write` for the new case only.
- [ ] **Step 5: Commit**: "Tatreez: the brush in the brush list, every engine and the worker".

### Task 5: The piece on a layer: strokes, ink, threads, Chart look

**Files:**
- Create: `app-tatreez.js` (script tag after `app-wild.js`)
- Modify: `app.js` (`buildContours`, `cleanStrokes` keeps `st.tz`), `app-design.js` (ink `paint`, `inkBounds`),
  `_test/regress/ui.js` (`['tatreez', '']`), `_test/regress/rig.js` (`scene === 'tatreez'`)

**Interfaces:**
- Consumes: `compose`, `inkOf`, `cellOf` (Tasks 1–2).
- Produces:
  - `TZ = { motif: Motif|null, rot: 0, flip: false, thread: 0 }` (what is in hand; not saved).
  - `tzIs(st) → boolean` (`st.brush === 'tatreez'`); `tzOn(l) → boolean` (ink layer with a Tatreez stroke).
  - `tzGrid(g) → w | 0` (first Tatreez stroke's `w`).
  - `tzPiece(g) → { cells, fills, ink }` kept in a `WeakMap` per layer / glyph by a key of its Tatreez strokes +
    `l.tzThreads`.
  - `tzThreads(l) → [{ color, code?, name? }]` (creates `[{ color: '#a3201d' }]`); `tzMatchThread(l, color) → t`
    (same within RGB distance 12, else appended).
  - `tzFinish(st, raw)`: called from `finishStroke` first thing when `tzIs(st)`: `st.pts` = the raw points (rounded,
    no smoothing / magnetize), `st.tz` from `TZ` and the gesture: closed (ends within 1.5 cells, ≥ 3 cells long) +
    motif → `fill`; motif → `place` with `m` a `cleanMotif` copy, `rot`, `flip`, `thread` map via `tzMatchThread`,
    `free` = Shift; Alt → `erase`; else `stitch` with `thread: TZ.thread`. Returns true (finishStroke returns early).
  - `buildContours`: if `g.strokes.some(tzIs)`, call `engineDraw` with the others only and push `tzPiece(g).ink`
    in drawing order (before `stackInk`).
  - `tzPaint(c, l)` (Chart look): each cell a square of its thread colour inset by 0.5 px on screen, thin grid lines
    when a cell is ≥ 6 screen px, bold every 10; other brushes' strokes plain ink on top (as `wildLookPaint`).
    Hook: in the ink kind's `paint`, `if (tzOn(l)) tzPaint(c, l); else if (wildLookOn(l)) …`.
  - `inkBounds`: `tzOn(l)` → the cell map's extent in design units.
- [ ] **Step 1: Failing scene** `tatreez` in rig.js: open a project with an empty ink layer; push strokes as data (a
  stitch line, a 1-point stitch, a fill of `TZ_MOTIFS` diamond filler, a place of the star inside it); check: the
  1-point stroke made one cell; the place cleared whole copies only; `buildContours` ink count = 2 × cells (+ halves);
  undo of the place brings the copies back; save → reopen with the star's library entry removed → same cell map;
  two near-same reds from two motifs → one thread; a second paint hits the cache (`tzPiece` called once per change);
  `inkBounds` matches the cells. Screenshot.
- [ ] **Step 2: Run** `node _test/regress/ui.js tatreez` → FAIL.
- [ ] **Step 3: Implement** app-tatreez.js and the hooks.
- [ ] **Step 4: Run** the scene → PASS; `node _test/regress/ui.js wildbrush,gallery,layer-ink` unchanged.
- [ ] **Step 5: Commit**: "Tatreez: the piece composed on a layer, its threads and the Chart look".

### Task 6: Cursor, motif in hand and the Switcher

**Files:**
- Modify: `app-tatreez.js`, `app-cursors.js` (`canvasCursor`: `tzIs`-brush in hand → `'none'` over the canvas),
  `app-hud.js` (Tab branch before Ribcage's), `_test/regress/rig.js` (extend `tatreez`)

**Interfaces:**
- Produces:
  - `tzCv`: an overlay canvas made like `cueCv` (app-cues.js), drawn by `tzCursorDraw(p)` on pointer move: the cell
    square under the pointer (or the motif's cells outline, turned as `TZ.rot` / `TZ.flip`), a small cross at the
    pointer; below 4 screen px per cell, nothing (the plain dot cursor shows instead).
  - Keys while the Tatreez brush is in hand (capture listener, only then): R → `TZ.rot += 90`, Shift R → flip, Esc →
    `TZ.motif = null`. Check `docs/map/registries.md` › Keyboard first.
  - `tzLibrary() → Motif[]`: `TZ_MOTIFS` + the user's (IndexedDB `typegen-tatreez`, store `motifs`, loaded at boot) +
    the open project's `font.tatreez.motifs`, by id, user's first.
  - `tzHudOpen(sub: boolean) → boolean`: a `wingHud` like `ribHudOpen`: Tab → categories (`TZ_CATS = [['stars',
    'Stars'], ['trees', 'Trees and plants'], ['birds', 'Birds'], ['borders', 'Borders'], ['fillers', 'Fillers'],
    ['mine', 'Mine'], ['none', 'Plain stitch']]`), Shift Tab → that category's motifs (preview: the motif's cells,
    title = name, text = region), `pick` puts it in `TZ.motif`. The brush status strip shows motif name + thread.
  - Threads: the status strip's thread chip opens `#tzThreads`, a compact list of `tzThreads(l)` rows (swatch → the
    app's colour picker, code and name fields, + to add); a click on a row sets `TZ.thread`; changing a thread's
    colour is one undo step and recolours every cell in it.
- [ ] **Step 1: Failing scene steps**: with the brush in hand, `tzHudOpen(false)` lists the 7 categories; picking
  `stars` then the star sets `TZ.motif.id === 'tz-eight-pointed-star'`; R twice → `TZ.rot === 180`; Esc clears;
  `canvasCursor` returns `'none'`; adding a thread with code "321" and stitching with it puts that code in
  `tzThreads(l)`; changing its colour is one undo step; the Sigil / Ribcage / Wing Switchers still open for their brushes (`ui.js
  switchskin` unchanged).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `ui.js tatreez,switchskin,cursors` → PASS.
- [ ] **Step 5: Commit**: "Tatreez: cell cursor, motif in hand, the Switcher's motif library".

### Task 7: Symmetry builder

**Files:**
- Modify: `app-tatreez.js`, `_test/regress/rig.js` (scene `tatreez-build`, added to `ui.js`)

**Interfaces:**
- Produces:
  - `TZB = { box: [i0, j0, w, h], sym, layer, stroke } | null`; canvas menu (design mode, Tatreez brush) › *Build
    motif…* → `tzBuildStart(size = 15, sym = 'four')`: frames an empty spot right of the piece, zooms to it.
  - While `TZB`: a stitch stroke inside the box is replaced at `tzFinish` by a `place` stroke owned by the builder
    (`st.tz.op = 'place'`, `m` updated with `symComplete` of the drawn cells); cells outside the wedge are shaded on
    `tzCv`. A compact bar (`#tzBuildBar`): size (odd, 5–41), symmetry choice, *Save to library*, *Done*.
  - `tzBuildSave(name, extra = { region, meaning, note })`: `cleanMotif` with `source: 'user'`, `cat: 'mine'`, id
    `tz-u-<time36>`, stored in IndexedDB and `font.tatreez.motifs`; `tzBuildOpen(st)` reopens a placed motif.
- [ ] **Step 1: Failing scene**: start the builder (15, four), stitch 3 cells in the top-left quarter → 12 cells
  shown; switch to eight → more; save as "Test" → in `tzLibrary()` under `mine`; one undo step per stroke; Done
  leaves one `place` stroke.
- [ ] **Steps 2–4:** run → FAIL, implement, run `ui.js tatreez-build,tatreez` → PASS.
- [ ] **Step 5: Commit**: "Tatreez: the symmetry builder".

### Task 8: Typed letters

**Files:**
- Modify: `tatreez.js` (`textCells`), `app-tatreez.js`, `_test/tatreez.test.js`, rig scene `tatreez-text`

**Interfaces:**
- Produces:
  - `TGTatreez.textCells(mask: { w, h, data: Uint8ClampedArray /*alpha*/ }, cols, rows) → [[i,j]]`: a cell is on when
    > 50 % of its pixels are covered; then single-cell spurs (one neighbour or none, 4-connected) and single-cell
    holes are cleaned.
  - Canvas menu › *Stitch text…* → `tzStitchText({ s, family, style, rows = 9, outline = false, fillMotif = false
    })`: draws the string with `fontPicker`'s family into an offscreen mask at `rows × 8` px per cell, calls
    `textCells`, stores a `text` stroke at the view's centre (`tz.cells`, `tz.text`, outline cells in thread 1 when
    `outline`; with `fillMotif`, inside cells come from `TZ.motif` tiled and clipped to the letters). Later hand
    stitches over it are `edits` on that stroke when they fall inside its box.
- [ ] **Step 1: Failing tests**: `textCells` of a filled square mask → a solid block; a 1-pixel spur dropped; a
  1-cell hole filled. Scene: "TATREEZ" at 9 rows makes 7 separate letter blobs 9 cells tall; reopen → same cells.
- [ ] **Steps 2–4:** FAIL → implement → `node --test _test/tatreez.test.js`, `ui.js tatreez-text` PASS.
- [ ] **Step 5: Commit**: "Tatreez: typed text as stitches".

### Task 9: Countable transforms and Change stitch size

**Files:**
- Modify: `app-tatreez.js` (wraps), rig scene `tatreez` (extend)

**Interfaces:**
- Produces (wraps defined in app-tatreez.js after the originals exist, on `DOMContentLoaded` as app-select.js does):
  - Move of a layer / strokes with `tzOn`: the offset rounded to whole cells on release.
  - `app-stroketf.js` on Tatreez strokes: only *Rotate 90° / 180° / Flip* rows; a drag on its box shows the toast
    "Stitches move in whole cells and turn in quarter turns" and does nothing.
  - Layer free transform / warp / distort on `tzOn` layers: refused with the same toast.
  - Canvas menu › *Change stitch size…* → `tzResize(l, w2)`: every Tatreez stroke's `w` = `w2` and its points scaled
    by `w2 / w` about the origin; one undo step.
- [ ] **Step 1: Failing scene steps**: move by 2.4 cells → lands 2 cells; Ctrl T scale on Tatreez strokes → nothing
  changes + toast; rotate 90 keeps the cell count; `tzResize` doubles the bounds, same cell count.
- [ ] **Steps 2–4:** FAIL → implement → `ui.js tatreez,stroketf,transform` PASS.
- [ ] **Step 5: Commit**: "Tatreez: moves in whole cells, quarter turns, change stitch size".

### Task 10: Stitch chart export

**Files:**
- Create: `app-tatreez-chart.js` (after `app-tatreez.js`), `_test/tatreez-chart.test.js` (pure parts)
- Modify: menus: File › Export and the Export button (`fileExports` / `exportItems` of the design mode, where
  `pdfMenuRows` are added), the layer and artboard right-click menus; `_test/regress/ui.js` + rig scene `tatreez-chart`

**Interfaces:**
- Produces:
  - `TZ_SYMBOLS`: 40 distinct shapes as SVG path data in a unit square (filled / outlined geometric marks, letters
    as paths, no font needed).
  - `tzChartModel(layers: Layer[]) → { cells: Map, threads, size: [cols, rows], origin, motifs: [{ name, region,
    source }] } | { error }` (several layers: same cell size required, threads merged by `tzMatchThread`).
  - `tzChartPages(model, o = { fabric: 14, overTwo: false, symbols: true, colour: true, page: [w, h] /*pt*/ }) →
    string[]` (SVG text per page): grid pages split with 3-cell overlap, bold every 10 + numbers, centre arrows,
    page labels "Page 2 of 6 (rows 41–83, columns 1–58)"; last page: key (symbol, swatch, code / name, stitches,
    skeins = stitches × fabric-dependent thread length per stitch ÷ 8 m per skein, rounded up), stitch count,
    finished size `cols / fabric` in → cm and in, motifs used with source.
  - `exportStitchChart(target: Layer | Board, o)`: dialog (fabric count, symbols / colour, page = the artboard's print
    size else A4) → `TGPdf` via `svgToPage` per page → download `<name>-chart.pdf`. `exportStitchChartPng(target)`:
    the grid at 20 px per cell with symbols.
- [ ] **Step 1: Failing tests** (`tatreez-chart.test.js`, pure): a 58 × 83 model at 14 ct → 4.14 × 5.93 in; pages at
  A4 split with 3-cell overlap cover every cell; every thread gets a distinct symbol; key stitch counts sum to the
  cell count. Scene: export a fill + text piece → the PDF (read back with PyMuPDF in the rig or by `TGPdf` page
  count) has the expected pages and the key lists each thread.
- [ ] **Steps 2–4:** FAIL → implement → `node --test _test/tatreez-chart.test.js`, `ui.js tatreez-chart,boardpdf` PASS.
- [ ] **Step 5: Commit**: "Tatreez: stitch chart PDF and PNG".

### Task 11: Wrap up: checks, map, project notes

**Files:**
- Modify: `CLAUDE.md` (rows for `tatreez.js`, `tatreez-motifs.js`, `app-tatreez.js`, `app-tatreez-chart.js` in the
  app files table, in its style), `_test/check.js` only if new unit tests need listing
- [ ] **Step 1: Run** `node _test/tools/map.js`, `node _test/tools/bump-version.js --changed`, then
  `node _test/check.js --ui` → all pass; `node _test/regress/run.js` → old cases pixel-exact.
- [ ] **Step 2: Look**: `_test/rigs/tatreez-sheet.js` and a screenshot of a piece (star placed in a diamond fill +
  "TATREEZ" text) for the user, with the list of motifs awaiting review.
- [ ] **Step 3: Commit**: "Tatreez: project notes and map".
