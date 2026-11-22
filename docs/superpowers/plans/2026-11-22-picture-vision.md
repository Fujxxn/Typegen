# Picture vision Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Select object, background removal, relighting, text on surfaces and erase for picture layers, all on one shared in-browser model engine and one combinable layer mask.

**Architecture:** `vision.js` (TGVision) takes over model loading from `depth.js` and runs every task; `vision-math.js` (TGVisionMath) holds the pure, Node-tested maths; `app-vision.js` holds the app side (layer mask, picture tools popover, each feature's UI). Results are stored per media id in IndexedDB `typegen-media` and carried in project files, exactly as depth is now.

**Tech Stack:** plain browser JS (classic scripts, one shared app scope, no build), transformers.js 3.8.1 from jsDelivr, onnxruntime-web (for LaMa), IndexedDB, Canvas 2D, Node `node:test`, headless Edge UI scenes.

**Spec:** `docs/superpowers/specs/2026-11-22-picture-vision-design.md` — read it first; this plan does not repeat its reasoning.

## Global Constraints

- Read the project `CLAUDE.md` first: app files share one global scope (no top-level name clashes; load-time code may only call earlier files); use `docs/map/` to find code, never read big files top to bottom.
- Never touch `brushes.js`, `helpers.js`, brush locks or `engines/`.
- Every model's licence must allow commercial use. RMBG-1.4 / 2.0 are not allowed.
- transformers.js pinned: `https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js` (as `depth.js` has now). onnxruntime-web pinned to the exact version that transformers.js 3.8.1 bundles.
- Model files cached in IndexedDB `typegen-models` (the existing `idbCache`); works from `file://` in the desktop program.
- Test modes: `?vision=stub|fail|model`; `?depth=` keeps working as an alias; under `?regress` with no flag every model is off. UI scenes never download a model.
- Never block drawing: progress + cancel for every model run; WASM inference for `erase` (and any WASM-fallback run over ~1 s) in a Web Worker.
- Never change an original picture file; erase writes a new media record.
- UI: no new toolbar tool; icon buttons with tooltips; 11 px type, tight rows; reuse `openPop` (app-ui.js) for popovers.
- After each edit made by script (not Edit/Write), run `node _test/tools/bump-version.js --changed`. New root files get a `<script>` tag with a `?v=` tag in `index.html`.
- Each task ends with `node _test/check.js` green and a commit (label "Typegen <typegen@localhost>", short plain message, ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`).
- Headless Edge checks run one at a time.

## Review Focus

1. **A picture still loading, or a project opened without the models** — masks, cutouts and select results that the project carries must draw without any model run; a missing stored map must draw the plain picture (never a blank or a thrown error). Test in Task 4 (project round trip with the model off).
2. **Very large photos (6000 px and up) and very small ones (under 64 px)** — masks and relight are worked out at ≤1024 px and stretched; the picture keeps full resolution; tiny pictures don't divide by zero. Test in Task 3 (`maskSource` keeps 2400×1800, and a 40×30 picture works).
3. **Flipped, turned or warped picture layers** — clicks for select / surface / erase map through position, size, flip and turn; a warped picture uses its unwarped box (as `depthAt` does) and says so in the status bar. Test in Task 5 (a flipped picture: a click on the left selects the thing drawn on the left).
4. **Cancel and switch layers mid-run** — cancelling, pressing Esc, picking another layer or deleting the picture during a model run stores nothing, leaves no overlay, and leaves undo clean. Test in Task 4 (cancel cutout) and Task 8 (Esc during erase).
5. **Undo across every feature** — each ending (mask, cut out, put behind, surface place, erase) is exactly one undo step, and undo returns the exact previous state, including the media id after an erase. Tests in Tasks 4, 7 and 8.

---

### Task 1: Shared engine `vision.js`, with depth moved onto it

**Files:**
- Create: `vision.js` (root, loaded right before `depth.js`)
- Modify: `depth.js` (the `model` section, lines ~106–213: move loader/cache/device/progress/abort/modes out; keep the maths and `TGDepth` API)
- Modify: `index.html` (script tag), `_test/regress/ui.js` (new scenes get `&vision=stub`)
- Test: `_test/vision.test.js`

**Interfaces:**
- Produces: `window.TGVision` (and `module.exports` under Node):
  - `run(task: 'depth'|'selectEmbed'|'selectMask'|'cutout'|'erase', input, { onProgress?: (p:0..1)=>void, signal?: AbortSignal }) → Promise`
  - `ready(task) → boolean`, `backend(task) → 'webgpu'|'wasm'|'stub'|'fail'|'off'|'model'`, `mode → string`, `MODELS` (the table: `{ task: { id, licence, sizeMB, dtype: { webgpu, wasm }, worker: boolean } }`)
  - `lib() → Promise<transformersModule>` (the shared import), `cache` (the idbCache)
  - Inputs/outputs per task (stub shapes are fixed below because UI scenes depend on them):
    - `depth`: input image/canvas → `{ w, h, data: Float32Array }` raw model output; `TGDepth.estimate` normalises as now. Stub: unchanged (64×48, near at the bottom).
    - `cutout`: input image/canvas → `{ w, h, data: Uint8ClampedArray }` alpha. Stub: 64×48, 255 inside the centred ellipse with radii 0.3 w × 0.35 h, else 0.
    - `selectEmbed`: input image/canvas → opaque handle `{ w, h, ... }` (picture size it was made for). Stub: `{ w, h, stub: true }`.
    - `selectMask`: input `{ embed, points: [{ x, y, on: boolean }] (0..1 picture coords), box?: [x0,y0,x1,y1] (0..1) }` → alpha `{ w, h, data }` at ≤1024 px long side. Stub: 128×(128·h/w), union of discs radius 0.15·w round `on` points, minus discs round off points; a box alone fills the box.
    - `erase`: input `{ image: ImageData (512×512), mask: Uint8ClampedArray (512×512, 255 = remove) }` → `ImageData` 512×512. Stub: masked pixels set to the mean colour of the unmasked pixels.

- [ ] **Step 1: Write `_test/vision.test.js`**: `require('../vision.js')` in Node and assert: `MODELS` has the four tasks with a `licence` in `['Apache-2.0','MIT']` and none whose id contains `RMBG`; with a stubbed `location.search = '?vision=stub'` (set `global.location` before requiring, fresh `require` cache) `run('cutout', fakeImage64x48)` resolves to alpha with `data[24*64+32] === 255` and `data[0] === 0`; `run('selectMask', { embed: { w: 100, h: 50, stub: true }, points: [{ x: 0.5, y: 0.5, on: true }] })` gives 255 at the centre and 0 at a corner; `run('erase', …)` fills a masked square with the mean of a two-colour unmasked area; `?vision=fail` rejects; `?regress` alone → `run('depth', …)` rejects with "off"; `?depth=stub` → `mode === 'stub'`.
- [ ] **Step 2: Run** `node --test _test/vision.test.js` — expected FAIL (no vision.js).
- [ ] **Step 3: Write `vision.js`** as an IIFE like `depth.js`; move `modelDb`, `modelStore`, `idbCache`, `onLoadProgress`, device choice and `aborted` from `depth.js` unchanged; `loadPipe` becomes per task (a map task → Promise). Leave `cutout`, `select*`, `erase` model rows present with `run` throwing "not built yet" for `model` mode (filled in Tasks 4, 5, 8); stubs work now. Stub and fail runs wait 300 ms with progress ticks (the depth scene's cancel test relies on this) and honour `signal`.
- [ ] **Step 4: Make `TGDepth.estimate` call `TGVision.run('depth', …)`** keeping the 1024 px pre-shrink, `normalize`, and `window.__depthCalls`. `TGDepth.backend` / `ready` delegate. `depth.js` under Node still exports the maths (guard the TGVision use so `require('../depth.js')` works without it).
- [ ] **Step 5: Run** `node --test _test/vision.test.js _test/depth.test.js` — PASS; `node _test/regress/ui.js depth` then `node _test/regress/ui.js depth-fail` — both PASS unchanged.
- [ ] **Step 6: Manual** — open the app (launch config `typegen`), drop a photo, detect depth with the real model; it works as before (model already cached → no download). Screenshot to `passes/vision/task1-depth.png`.
- [ ] **Step 7:** `node _test/check.js` green; commit "Vision engine: model loading moved out of depth.js into vision.js (TGVision); depth unchanged".

### Task 2: Pure maths `vision-math.js`

**Files:**
- Create: `vision-math.js` (root, after `vision.js`, before `depth.js`)
- Modify: `index.html`
- Test: `_test/vision-math.test.js`

**Interfaces:**
- Produces `TGVisionMath` (Node + window). Masks are `{ w, h, data: Uint8ClampedArray }`; depth maps `{ w, h, data: Float32Array }` (1 = nearest).
  - `resizeMask(m, w, h)`, `combine(a, b, op: 'add'|'subtract'|'intersect') → mask` (b resized to a's size first; add = max, subtract = a·(1−b), intersect = min)
  - `grow(m, px)` (px < 0 shrinks; distance-based, not repeated 3×3), `feather(m, px)` (box-blur ×3 ≈ gaussian), `fillHoles(m)`, `invert(m)`, `bbox(m) → {x0,y0,x1,y1}|null`
  - `normals(depth, strength = 4) → { w, h, data: Float32Array (xyz per pixel) }`
  - `shadeLambert(n, light: { x, y, z }, ambient) → Float32Array` (0..1+)
  - `lightDir(angle, height) → {x,y,z}` (angle radians in image plane, 0 = from the right, y down; height radians above the picture plane)
  - `estimateLight(n, lum: Float32Array, mask?) → { angle, height, ambient, fit }` (least squares on I ≈ a + k·max(0,n·L), ignoring lum < 0.05 or > 0.95; `fit` 0..1 = R²)
  - `fitPlane(depth, x, y, opts?) → { a, b, c, region: mask, confidence } | null` (x, y in 0..1; disparity d = a·u + b·v + c in 0..1 picture coords)
  - `planeQuad(plane, cx, cy, w, h, focal = 1) → [[x,y]×4]` in 0..1 coords, TL, TR, BR, BL, a w×h rectangle (in units of the picture's width at the centre point) lying on the plane, centred at (cx, cy), upright on the plane (its "up" is the plane's direction closest to image up)
  - `planeDepthAt(plane, u, v) → number`

- [ ] **Step 1: Write the tests**:
  - `combine`: add of two half masks = full; subtract a from itself = 0; intersect of disjoint = 0; different sizes resize.
  - `grow(+2)` of a 1 px dot on 16×16 covers a radius-2 disc (13 px ±2); `grow(-1)` of a 3×3 block leaves the centre only.
  - `feather(4)` of a hard edge gives a monotonic ramp across ~8 px; `fillHoles` fills a ring's centre; `bbox` of empty is null.
  - `normals` of a flat map are (0,0,1); of a ramp increasing to the right (nearer on the right) tilt with x < 0 (facing left), consistent sign documented in a comment.
  - `estimateLight`: render a sphere's depth (64×64), shade with `lightDir(0.8, 0.6)` + ambient 0.1, recover angle within 0.1 rad and height within 0.15 rad, `fit > 0.9`.
  - `fitPlane`: a synthetic plane d = 0.3u + 0.5v + 0.1 with 2% noise and a near disc blob at the side; click in the plane → a, b within 0.05, region excludes the blob, confidence > 0.7; click on a sphere → confidence < 0.5 or null.
  - `planeQuad` of a frontal plane (a = b = 0) is an axis-aligned rectangle of the requested size; of a plane receding upward (b > 0 means nearer at the bottom) the top edge is shorter than the bottom edge.
- [ ] **Step 2: Run** `node --test _test/vision-math.test.js` — FAIL.
- [ ] **Step 3: Implement.** `fitPlane`: sample a ~0.15-wide window round the click, RANSAC (200 tries, 3 points, inlier |residual| < 0.01) then least squares on inliers, then flood-fill the region of pixels within the inlier threshold connected to the click; confidence = inlier share in the window. `planeQuad`: the plane's vanishing line is a·u + b·v + c = 0 in disparity space; build the homography from a frontal rectangle with focal `focal` (in picture widths); document the derivation in a comment.
- [ ] **Step 4: Run** — PASS; `node --test _test/*.test.js` still green.
- [ ] **Step 5:** check + commit "Vision maths: masks, normals from depth, light estimate, plane fit (vision-math.js)".

### Task 3: Layer mask, migration, Picture tools popover

**Files:**
- Create: `app-vision.js` (after `app-depth.js` in `index.html`; section markers `/* ---------------- … ---------------- */`)
- Modify: `app-depth.js` (`depthSource` → only the depth view and a `depthMaskPart(l, part) → mask` helper; `depthSplit` / `depthMenu` rows move into the new popover), `app-media.js:113` (call `maskSource`), `app.js` (`LOOK_KEYS` and the clamp block near line 206: `mask` in, `depthMask` read as migration), `app-design.js:728` (duplicate copies `mask` deeply), `app-layers.js:239,529` and `app-design.js:774` (Picture tools button / menu entry), `_test/regress/rig.js` + `ui.js` (update `depth` scene; new scene `mask`)
- Test: UI scene `mask` (the layer reader in `app.js` is browser-bound, so migration is tested in the scene)

**Interfaces:**
- Consumes: `TGVisionMath.combine/grow/feather/invert/resizeMask`, `depthFull(id)`, `TGDepth.mask`.
- Produces (app scope):
  - layer data `l.mask = { parts: [ {kind:'depth', near, far, feather, op} | {kind:'cutout', op} | {kind:'select', id, points, box, op} ], grow, feather, invert }`; serializer clamps: near/far 0..1, feather 0..0.5, grow −50..50 px, feather 0..50 px, op ∈ add|subtract|intersect, points ≤ 64 items in 0..1, `id` matches `/^[\w-]{1,40}$/`.
  - `MASK_PART_KINDS = { depth: { alpha(l, part) }, … }` — a registry: each kind gives `alpha(l, part) → mask | null (still loading) | false (no data: skip)`. Tasks 4 and 5 register `cutout` and `select`.
  - `maskAlpha(l) → mask|null` (combined, cached per layer + JSON of `l.mask`), `maskSource(l, src, forExport) → canvas|src|null` (depth view first, then relight hook `relightSource` if defined, then mask; full picture resolution).
  - `maskEnding(l, part, ending: 'mask'|'layer'|'behind') → layer` — one `checkpoint()`; `'layer'` = copy right above (as `depthSplit`), name "<name> (cut out)"; `'behind'` = `'layer'` then move the previously selected text/ink layer (else the nearest text/ink layer above the picture) to between the two.
  - `picButton(l)` (class `pic-btn`, replaces `depthButton` in the options bar), `picOpen(l, x, y)`, `picMenu(l, x, y)`; rows per spec §4. Rows for later tasks are added by those tasks through `PIC_ROWS` (an array of `l => item|null`) so this task ships with Depth + mask rows only.

- [ ] **Step 1: Migration assertions in scene `mask`** (`T.deserialize` of a JSON project): an old layer `{ depthMask: { near: 1, far: 0.4, feather: 0.1 } }` loads as `mask.parts[0] = { kind: 'depth', near: 1, far: 0.4, feather: 0.1, op: 'add' }` with no `depthMask` left; out-of-range values clamp; unknown part kinds are dropped.
- [ ] **Step 2: Scene `mask`** (stub depth): picture 2400×1800 → Picture tools → Depth → Keep only the near part → `l.mask.parts[0].kind === 'depth'`; `mediaFrame(l)` is 2400×1800 with alpha 0 at top, 255 at bottom; Grow +20 then Invert flips it; Clear removes `l.mask`; a 40×30 picture masks without error; a saved project re-opened keeps `mask`; a project JSON with old `depthMask` opens masked; Ctrl Z after each ending returns the exact layer list. Update scene `depth` to the new button (`.pic-btn`) and words.
- [ ] **Step 3: Run** `node _test/regress/ui.js mask` — FAIL.
- [ ] **Step 4: Implement** per Interfaces. Remove the old `depthMasked` cache in favour of `maskAlpha`'s.
- [ ] **Step 5: Run** scenes `mask`, `depth`, `depth-fail` — PASS (one at a time).
- [ ] **Step 6:** check + commit "Layer masks for pictures (depth part first), Picture tools popover; old depth masks load as mask parts".

### Task 4: Background removal

**Files:**
- Modify: `vision.js` (cutout model `run`), `app-vision.js` (section "cutout"), `app-media.js:222-243` (embed / import generalised), `app-depth.js` (`depthPrepareEmbed` / `depthImport` folded into the general functions)
- Test: UI scene `cutout`; `_test/vision.test.js` (model row)

**Interfaces:**
- Consumes: `TGVision.run('cutout')`, `MASK_PART_KINDS`, `maskEnding`, `PIC_ROWS`.
- Produces: `CUT` (media id → `{ status, map, p, checked, url }`, like `DEPTH`), `cutoutOf(id) → Promise<mask|null>`, `detectCutout(l) → Promise<boolean>`, storage record `cut:<id>` (`{ w, h, data: Uint8Array }`); `visionPrepareEmbed(layers)`, `visionEmbedFor(id) → { depth?, cut? }`, `visionImport(id, m)`; select rasters are embedded per layer in Task 5 through the same functions (`sel` key).

- [ ] **Step 1: Scene `cutout`** (stub): Picture tools → Remove background → button shows % and cancels on click (cancel stores nothing, no toast) → run again → popover offers the three endings → "Mask this layer" adds `{kind:'cutout'}`, centre alpha 255, corner 0 → "Put behind" with a text layer selected moves that text between the picture and the cut-out copy → save project, clear IndexedDB `typegen-media` `cut:*`, reopen with `?vision=off`-equivalent (regress, no flag) → the cut-out still draws (from the project). Failure mode (`&vision=fail`): toast "Background removal failed: …", nothing stored.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement the model `run`**: BiRefNet lite ONNX via transformers.js `AutoModel` + `AutoProcessor` (or `pipeline('background-removal')` if 3.8.1 supports that model), output sigmoid → alpha at model size (1024). Measure WASM time on a 12 MP photo; if over ~8 s, switch the row to MODNet and note it in the commit. Record `licence` and `sizeMB` from the model card.
- [ ] **Step 4: Implement app side**; first-use tooltip names the download size from `TGVision.MODELS.cutout.sizeMB`.
- [ ] **Step 5: Run** `cutout`, `mask`, `depth` — PASS. Manual: real photo (person, product, animal) with the real model — screenshot before/after to `passes/vision/task4-*.png`.
- [ ] **Step 6:** check + commit "Background removal (BiRefNet lite in the browser): cutout per picture file, kept in IndexedDB and project files; mask / cut out / put behind".

### Task 5: Select object

**Files:**
- Modify: `vision.js` (SlimSAM rows), `app-vision.js` (section "select"), canvas pointer hook (find the design-mode pointer-down path with `grep -n "pointerdown" app-pointer.js app-design.js`; the picking step takes pointer events first while active, like text editing does)
- Test: UI scene `select`

**Interfaces:**
- Consumes: `TGVision.run('selectEmbed'|'selectMask')`, `maskEnding`, `MASK_PART_KINDS`, `depthAt`-style mapping.
- Produces: `SEL` (the active step: `{ layer, embed, points, box, alpha } | null`), `selStart(l)`, `selEnd(ending | null)`, `picPoint(l, cx, cy) → {u, v} | null` (canvas → 0..1 picture coords honouring position, size, flip, turn; warped → unwarped box), select raster storage `sel:<partId>` and `visionEmbedFor` extended with `sel` per part.

- [ ] **Step 1: Scene `select`** (stub): Select object… → overlay present; click at picture (0.3, 0.5) → mask covers a disc there; Alt+click inside it → hole; drag a box → box mask; Undo point removes the last; Enter → `{kind:'select', points, op:'add'}` part, stored `sel:<id>`; flipped picture (`flipX`): a click on the left half yields a mask on the left half of what is drawn; Esc during the step leaves no part, no overlay, and undo history unchanged; "Put behind" ending works from the bar.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement the model runs**: transformers.js `SamModel` + `AutoProcessor` with `Xenova/slimsam-77-uniform`; embed once per media id per session (memory only); `selectMask` picks the best of the three output masks by IoU score; upscale the low-res mask to ≤1024 px with `TGVisionMath.resizeMask` then threshold at 128 and `feather(1)`.
- [ ] **Step 4: Implement the step UI**: overlay tint (semi-transparent accent colour), green/red dots 6 px, slim bar at the top of the canvas with endings + Undo point + ✓ ✕; Enter = mask, Esc = cancel; clicking outside the picture ends the step.
- [ ] **Step 5: Run** `select`, `mask`, `cutout` — PASS. Manual on real photos (a cup on a table, one of several people) — screenshots to `passes/vision/task5-*.png`.
- [ ] **Step 6:** check + commit "Select object (SlimSAM): click / Alt-click / box on the picture, mask parts kept per layer".

### Task 6: Relight

**Files:**
- Modify: `app-vision.js` (section "relight"), `material.js:240` (light height), `lettering.js:12,84` (`lightH` in `newMaterial` and its reader), `app.js` (serializer: `relight`, `lightFrom`), `app-layers.js` (Effects toggle "Light from picture" for text/ink layers), `app-design.js` (shadow offset from the found light when `lightFrom`)
- Test: `_test/material.test.js` (create if absent) for `lightH`; UI scene `relight`

**Interfaces:**
- Consumes: `depthFull(id)`, `TGVisionMath.normals/shadeLambert/lightDir/estimateLight`.
- Produces:
  - layer data `l.relight = { on, type: 'sun'|'point', angle (rad), height (rad), x, y (0..1, point light), strength 0..2, colour '#rrggbb', ambient 0..1, found?: { angle, height } }`
  - `normalsOf(id)` (memory cache per media id), `relightSource(l, src) → canvas` (called by `maskSource`), `findLight(l) → Promise<{angle,height}|null>`
  - `pictureLightBelow(layer) → { angle, height } | null` (nearest picture layer below on the same artboard with `relight.on` or `relight.found`)
  - `material.lightH` (radians, default `50 * Math.PI / 180`); `layer.lightFrom = true`
- [ ] **Step 1: Tests**: `material.test.js` — `shade` with `lightH` omitted equals today's output (pixel-identical on a fixed alpha); `lightH` = 80° gives a brighter top face than 20°. Scene `relight` (stub depth): Relight… → on → the picture's centre pixel changes; Find light sets `relight.found`; type point shows a canvas handle, dragging it changes `x, y`; a text layer above with a material gets "Light from picture" enabled, and turning it on makes its `material.light` follow the picture's angle (change the angle → text redraws with the new one); without material and shadow the toggle is disabled with the tooltip; drop shadow offset points away from the light, keeping its length; relight never changes the media blob; `relight` survives save / reopen.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Picture light: shading S = ambient + strength·max(0, n·L) (point light: L per pixel from (x,y, height) to the pixel), output = picture × mix(1, S·colour, strength) using `multiply`, and `screen` for the part of S above 1; computed at ≤1024 px, cached per layer + JSON of `relight`, stretched to full size.
- [ ] **Step 4: Run** `relight`, `mask`, regress render `node _test/regress/run.js` (materials must stay pixel-exact) — PASS. Manual: relight a portrait from the side, and lettering with chrome over it lit to match — screenshot `passes/vision/task6-*.png`.
- [ ] **Step 5:** check + commit "Relight: normals from depth, find the photo's light, sun / point light on pictures; lettering lit from the picture below (material light height)".

### Task 7: Text on a surface

**Files:**
- Modify: `app-vision.js` (section "surface"), `app-design.js` (occlusion where a layer is painted — find the per-layer paint with `grep -n "paintWarped" app-design.js`; apply the occlusion mask after the text is painted, before effects composite), `app-text.js` (Transform rows: "Put on a surface"), `app.js` (serializer: `occlude`)
- Test: UI scene `surface`

**Interfaces:**
- Consumes: `TGVisionMath.fitPlane/planeQuad/planeDepthAt`, `depthFull`, `picPoint`, `warpOf` / `boxQuad` (`app-design.js`).
- Produces: `surfaceStart(textLayer|null)`, `surfacePlace(pic, u, v) → boolean`, `l.occlude = { layer: picId, plane: { a, b, c } }` (plane in the picture's 0..1 coords), `occludeAlpha(l) → mask|null`.
- [ ] **Step 1: Scene `surface`** with a stub depth that is a plane (add `?vision=stub-plane` stub variant to `vision.js`: depth = 0.2 + 0.6·v, a floor receding upward): Put text on a surface → click the picture → the selected text layer's `warp` is set, its top edge shorter than its bottom edge, centred at the click; one undo step restores the old warp and position; with the default stub (a vertical gradient is also a plane) it works; with a stub sphere (`stub-sphere`) the status bar says no flat surface and nothing changes; Hide behind nearer things with a nearer blob (`stub-plane` plus a near disc) hides the text over the disc only; moving the picture moves the hidden area with it; deleting the picture turns occlusion off with no error; save / reopen keeps `occlude`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** (flash the found region as an outline for ~1 s; picture coords → canvas through the picture's box; set the text's position and `warp` so its box quad matches `planeQuad` mapped to canvas, keeping its current width).
- [ ] **Step 4: Run** `surface`, `transform`, `distort`, `textbox` — PASS. Manual: a street wall and a floor photo with the real depth model — screenshots `passes/vision/task7-*.png`.
- [ ] **Step 5:** check + commit "Text on a surface: plane found from depth sets the text's perspective corners; hide behind nearer things".

### Task 8: Erase

**Files:**
- Create: `vision-worker.js` (root; the worker script, loaded as a blob from its text so it works from `file://`; not a `<script>` in `index.html` — `vision.js` fetches or embeds it; choose one and note why in its header)
- Modify: `vision.js` (erase row: LaMa via onnxruntime-web in the worker), `app-vision.js` (section "erase"), `app-media.js` (a helper `mediaAddBlob(blob, name) → id` if none exists, used to store the new picture)
- Test: UI scene `erase`; `node desktop/tools/smoke.js` (worker from `file://`)

**Interfaces:**
- Consumes: `TGVision.run('erase')`, `SEL`/select model (click an object), `picPoint`, `CUT`/`DEPTH` stores.
- Produces: `eraseStart(l)`, `eraseRun() → Promise<boolean>`, `eraseCancel()`; the layer's `media.id` switches to the new id in one undo step; `depth:<new>` and `cut:<new>` are copies of the old records; a **Detect again** row (via `PIC_ROWS`) recomputes depth / cutout for the new pixels.
- [ ] **Step 1: Scene `erase`** (stub): Erase… → paint a stroke over a red square on a white picture → Enter → `l.media.id` changed, the square's pixels are now near the white mean, pixels far from the stroke are byte-identical to the original; `depth:<new>` exists when the old had one; the layer's mask parts are unchanged; Ctrl Z returns the old id and the old picture; Esc during the run stores nothing and leaves no overlay; `[` / `]` change the brush size; Alt paints back; "click an object" mode erases the stub select disc; after an erase the popover shows Detect again, and using it replaces `depth:<new>`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement**: crop = bbox of the stroke mask grown by 25% (min 64 px), scaled to 512×512; run; scale back; paste through `feather(mask, 4)` into a full-size copy; PNG blob → new media record. LaMa model `Carve/LaMa-ONNX` (confirm Apache-2.0 and file name; fp32 ~200 MB); inputs image 1×3×512×512 in 0..1 and mask 1×1×512×512 — confirm on the card.
- [ ] **Step 4: Run** `erase`, `select`, `mask` — PASS; `node desktop/tools/smoke.js` — PASS. Manual: remove a sign's text and a stray object from real photos — screenshots `passes/vision/task8-*.png`.
- [ ] **Step 5:** check + commit "Erase: paint or click what should go, LaMa fills it in a worker; a new picture file, maps carried over, one undo step".

### Task 9: Whole-feature check

- [ ] **Step 1:** `node _test/check.js --full` — green (report any failure with its output).
- [ ] **Step 2:** In the real app with real models, one design using every feature: photo → remove background → put text behind → relight → lettering lit from the picture → second text on a wall surface → erase a distraction; save, reopen, export PNG. Screenshot `passes/vision/task9-all.png`.
- [ ] **Step 3:** Desktop program: `node desktop/tools/smoke.js`, then the same flow briefly in the installed program (WebGPU or WASM — note which ran).
- [ ] **Step 4:** Add the new files to the project `CLAUDE.md` app-files table (`vision.js`, `vision-math.js`, `app-vision.js`, `vision-worker.js`) with one line each and their checks; refresh the map (`node _test/tools/map.js`); commit "Picture vision: docs and map".
