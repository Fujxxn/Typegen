# Depth Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every still picture layer can get a stored, reusable depth map (Depth Anything V2 Small, in the browser), shown and used by a first feature, Split by depth.

**Architecture:** A new engine module `depth.js` (`TGDepth`: model loading, pure-math upsample/mask/pack, works in Node for tests) and a new app part `app-depth.js` (storage per media id, project embed, `mediaFrame` hook, Properties section, Split). Masking happens inside `mediaFrame`, so every draw path (canvas, warp, thumbnails, export) gets it for free.

**Tech Stack:** plain JS classic scripts (no build), `@huggingface/transformers` via dynamic `import()` from jsDelivr, onnxruntime-web (WebGPU → WASM), IndexedDB, `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-22-depth-detection-design.md`

## Global Constraints

- Model: `onnx-community/depth-anything-v2-small`. Library: `https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.2` (exact version pinned; must be ≥ 2 weeks old).
- WebGPU → `dtype: 'fp16'`; otherwise `device: 'wasm', dtype: 'q8'`.
- `DepthMap = { w, h, data: Float32Array }`, 0..1, **1 = nearest**.
- Stored record: IndexedDB `typegen-media`, store `files`, key `depth:<mediaId>`, value `{ w, h, data: Uint16Array }`.
- Model files cached in IndexedDB `typegen-models` (transformers.js `env.useCustomCache = true; env.customCache = <IDB cache>`).
- `?regress` → real model off; `?depth=stub` → deterministic stub backend (vertical gradient, near at the bottom).
- Stills only (`media.type === 'image'`). No edits to `brushes.js` / `helpers.js`. No new tool. UI type 11 px, tight rows, icon + tooltip.
- New top-level names must not clash across app files (one shared scope); prefix with `depth`.
- After script edits: `node _test/tools/bump-version.js --changed`. Final: `node _test/check.js` passes.

## Review Focus

1. A picture the size of a phone photo (4000×3000): upsample and mask must stay under ~300 ms and not freeze the canvas. Test: `upsample` 4000×3000 from 518×388 finishes < 1500 ms in Node (Task 1).
2. Two layers sharing one picture file (duplicate): one map, one detection; a Split copy reuses it. Test in UI scene (Task 4): duplicate → no second detection call.
3. No internet / model download fails: the button shows an error toast and stays usable; nothing is stored. Test: stub with `?depth=fail` rejects → toast, no record (Task 4).
4. Project saved with depth and opened in a fresh profile: the mask draws without detection. Test: embed/import round trip (Task 3) + scene save→reopen (Task 4).
5. Flipped / turned / warped picture with a depth mask: the mask follows the picture, because it is applied to the source frame before the transform. Test: scene sets `flipX` + `rot` on the split layer and the screenshot's kept area moves with it (Task 4).

---

### Task 1: `depth.js` maths (no model)

**Files:**
- Create: `depth.js`
- Test: `_test/depth.test.js`

**Interfaces:**
- Produces (on `TGDepth`, `module.exports` in Node / `window.TGDepth` in the browser, same IIFE pattern as `material.js`):
  - `normalize(raw: Float32Array|number[], w, h) → DepthMap` (min→0, max→1; flat input → all 0.5)
  - `upsample(map: DepthMap, guide: {data: Uint8ClampedArray RGBA, w, h}, W, H) → DepthMap` (joint bilateral: bilinear base, then a 5×5 tap on the low-res grid weighted by guide colour distance, σ_color ≈ 0.1 of 255; guide sampled at W×H; for W·H > 4 MP, work at half size and bilinear up)
  - `mask(map: DepthMap, { near: 0..1, far: 0..1, feather: 0..0.5 }) → Uint8ClampedArray` (alpha per pixel, rule below)
  - `pack(map) → {w,h,data: Uint16Array}`, `unpack(rec) → DepthMap`
  - `toPng16(map) → ImageData-like {w,h,rgba}` (high byte → R, low byte → G, B = R, A = 255), `fromPng16(rgba, w, h) → DepthMap`

  Mask band: `keep` is the band `[lo, hi]` with `lo = min(near, far)`, `hi = max(near, far)` in depth units (1 = nearest); alpha = 255 inside, ramps linearly to 0 over `feather` outside each edge (no ramp above 1 or below 0).

- [ ] **Step 1: Write the failing tests** in `_test/depth.test.js`:
  - `normalize`: `[2,4,6,8]` → `[0, 1/3, 2/3, 1]`; flat `[5,5]` → `[0.5,0.5]`.
  - `upsample keeps a step edge`: low-res 8×8 map, left half 0 right half 1; guide 64×64 with a hard colour edge at x=32. Assert `d(30,32) < 0.1` and `d(34,32) > 0.9` (bilinear alone would give ~0.5 there — assert that too, as a comparison, using a uniform guide).
  - `upsample is fast`: 518×388 → 4000×3000, `< 1500` ms.
  - `mask band`: map row `[0, .25, .5, .75, 1]`, `{near: 1, far: .5, feather: 0}` → `[0,0,255,255,255]`; on a 9-step row (0, .125 … 1) with `feather: .25`: d=.25 → 0, d=.375 → 128 ±2, d=.5 → 255.
  - `pack round trip`: max error ≤ 1/65535; `png16 round trip`: same.
- [ ] **Step 2:** `node --test _test/depth.test.js` → fails (`Cannot find module '../depth.js'`).
- [ ] **Step 3:** Implement the functions above in `depth.js` with a section marker `/* ---------------- depth maths ---------------- */`. Leave a second marker `/* ---------------- model ---------------- */` with `estimate` throwing `'not loaded'` for now.
- [ ] **Step 4:** `node --test _test/depth.test.js` → all pass.
- [ ] **Step 5:** Commit: `git add depth.js _test/depth.test.js && git commit -m "Depth: maths for depth maps (normalise, edge-aware upsample, depth-band mask, 16-bit pack)"`

### Task 2: `depth.js` model backends

**Files:**
- Modify: `depth.js` (model section)
- Modify: `index.html` (add `<script src="depth.js?v=…">` right before `app.js`)

**Interfaces:**
- Consumes: Task 1 `normalize`.
- Produces: `TGDepth.estimate(source: CanvasImageSource, { onProgress?: (0..1)=>void, signal?: AbortSignal }) → Promise<DepthMap>` at model resolution; `TGDepth.backend() → 'webgpu'|'wasm'|'stub'|'off'`; `TGDepth.ready → boolean`.

- [ ] **Step 1:** Backend choice: `?depth=stub` → stub (map 64×48, `d = y/(h-1)`), `?depth=fail` → rejects `Error('depth: stub failure')`, `?regress` (without `depth=`) → `'off'` (estimate rejects `Error('depth: off in test mode')`).
- [ ] **Step 2:** Real backend: on first `estimate`, `await import(LIB_URL)`; set `env.allowLocalModels = false`, `env.useCustomCache = true`, `env.customCache = idbCache` where `idbCache` implements `match(key) → Response|undefined` and `put(key, Response)` over IndexedDB `typegen-models` (store `files`, value = ArrayBuffer + content-type). Create `pipeline('depth-estimation', MODEL, { device, dtype, progress_callback })`; map the callback's `progress` (0..100 per file, aggregate by bytes) to `onProgress`. Keep the pipeline promise in a module variable (load once). Draw `source` to a canvas → `RawImage.fromCanvas`; `result.predicted_depth` (Tensor, dims `[h, w]`) → `normalize`. Respect `signal` (check before and after the run; throw `AbortError`).
- [ ] **Step 3:** Manual check in the app (launch config `typegen`, no `?regress`): DevTools console `await TGDepth.estimate(document.images[0] || some <img>)` returns `{w:~518,h,…}`; the second call is fast and makes no network request for model files (Network panel / `read_network_requests`).
- [ ] **Step 4:** `node --test _test/depth.test.js` still passes (Node path never imports the library). `node _test/tools/bump-version.js --changed`; `node _test/check.js`.
- [ ] **Step 5:** Commit: `"Depth: Depth Anything V2 Small in the browser (WebGPU, WASM fallback), model kept in IndexedDB; stub backend for tests"`

### Task 3: `app-depth.js` storage, project files, drawing hook

**Files:**
- Create: `app-depth.js` (after `app-media.js` in `index.html`)
- Modify: `app-media.js` `mediaFrame` (one line), `mediaPrepareEmbed` / `mediaEmbed` / `mediaImport` (carry depth)
- Modify: `app.js` `LOOK_KEYS` (+`'depthMask'`) and `cleanLook` (validate it)
- Test: extend `_test/depth.test.js` only for pure parts; the rest is covered in Task 4's scene

**Interfaces:**
- Consumes: `TGDepth.*` (Tasks 1–2), `mediaStore`, `MEDIA`, `draw`, `toast`, `announce`.
- Produces:
  - `DEPTH: Map<mediaId, { status: 'none'|'busy'|'ready'|'error', map?: DepthMap, full?: DepthMap, p?: number }>`
  - `depthOf(mediaId) → Promise<DepthMap|null>` (memory → IDB `depth:<id>` → null)
  - `detectDepth(l) → Promise<boolean>` (skips if busy/ready; stores `pack(map)`; sets status; `draw()`; `renderLayers()`; toast on failure)
  - `depthFull(l) → DepthMap|null` (upsampled to the picture's natural size, cached in `DEPTH` entry)
  - `depthAt(l, x, y) → number|null` (canvas coords; inverse of the layer's box, flip, turn; warp may return null)
  - `depthSource(l, src) → CanvasImageSource` (returns `src` unchanged unless `l._depthView` (grey view, not saved) or `l.depthMask` (masked canvas, cached by `mediaId + JSON(l.depthMask)`))
  - Layer field `l.depthMask = { near, far, feather }` (numbers 0..1 / 0..0.5), saved via `LOOK_KEYS`
  - Project file: `o.media[id].depth = '<png data URL>'` (from `toPng16`)

- [ ] **Step 1:** `mediaFrame`: for `e.type === 'image'` return `depthSource(l, e.img)` (only images; anim/video untouched).
- [ ] **Step 2:** `cleanLook`: `depthMask` kept only as `{ near: n(.,0,1,1), far: n(.,0,1,0.5), feather: n(.,0,0.5,0.05) }`.
- [ ] **Step 3:** Embed: in `mediaPrepareEmbed`, for each image media id with a stored depth, keep `e.depthUrl` (PNG via an offscreen canvas of `toPng16`); `mediaEmbed` adds `depth: e.depthUrl`; `mediaImport` decodes `m.depth` (must start with `data:image/png`) with `fromPng16` → `pack` → `mediaPut('depth:' + id, …)` → `DEPTH.delete(id)`.
- [ ] **Step 4:** Duplicate layers already share `media.id`, so they share the map; nothing to add (verified in Task 4).
- [ ] **Step 5:** `node _test/tools/bump-version.js --changed`; `node _test/check.js` (syntax, map, unit) passes.
- [ ] **Step 6:** Commit: `"Depth: maps kept per picture file (IndexedDB) and inside project files; mediaFrame draws a picture through its depth mask or as its depth view"`

### Task 4: UI — Depth section, Split by depth, UI scene

**Files:**
- Modify: `app-layers.js` — `LY_SECTIONS` (+`['depth', 'Depth: detect how near each part of the picture is, view it, split the near part off']`), `renderProps` (show `depth` only for `media.type === 'image'`), `sectionRows` (`key === 'depth'` branch), `PI.depth` icon (16×16, three stacked planes)
- Modify: `app-depth.js` — `depthSplit(l)`
- Modify: `_test/regress/ui.js` `SCENES` (+`['depth', '']`), `_test/regress/rig.js` (`scene === 'depth'` branch); the scene's URL adds `&depth=stub` (or `&depth=fail` for the failure step via a second scene `depth-fail`)
- Modify: `index.html` `#help` — not needed (no shortcut)

**Interfaces:**
- Consumes: Task 3 API.
- Produces: `depthSplit(l) → layer` (one `checkpoint()`; copy like `duplicateLayer` but same x/y, `depthMask = { near: 1, far: 0.5, feather: 0.05 }`, name `l.name + ' (near)'`, inserted directly above; selects it).

Change from the spec (builder's call, allowed by "popover styling" being left open): the controls live in a Properties section, not a popover, because Properties already has sliders, toggles and undo (`pSlider` / `pToggle` / `pAction`), so this adds no new widget.

Section rows (Photoshop-like, existing helpers only):
- No map: one `pAction('depth', 'Detect depth (first time downloads a 25 MB model, then works offline)', () => detectDepth(l))`; while busy, the row shows `Detecting… NN%` (re-render on progress, at most every 150 ms).
- Map ready: `pToggle('eye', 'Show depth (view only)', () => !!l._depthView, v => …, false, false)`; if `l.depthMask`: `pSlider` Near (0–100 %), Far (0–100 %), Feather (0–50 %) bound to `l.depthMask`; `pAction('split', 'Split by depth: copy the near part to a layer above', () => depthSplit(l))`; `pAction('reset', 'Remove depth mask', …)` when `l.depthMask`.

- [ ] **Step 1: Write the scene** (`rig.js`, stub backend): place a 640×480 test picture (canvas → PNG blob → `addMediaFiles`); assert Depth section exists; click Detect; wait for status `ready`; toggle Show depth → screenshot `depth-view.png` (top dark, bottom light); untoggle; Split → assert 2 layers, the new one has `depthMask` and is above; sample the canvas at the picture's top (alpha 0 on the split layer alone) and bottom (opaque); set `flipX` + `rot: 30` on the split layer → screenshot `depth-flip.png`; duplicate the original → assert `TGDepth` stub was called once (count calls via a `window.__depthCalls` counter the stub keeps); save the project JSON (`projectJSON()` with embed after `mediaPrepareEmbed`), clear `typegen-media`, open it → split layer draws without a new estimate call. Scene `depth-fail`: Detect → toast text contains `Depth` and no `depth:` record exists.
- [ ] **Step 2:** `node _test/regress/ui.js depth` → fails (no section).
- [ ] **Step 3:** Implement the section, `depthSplit`, the icon.
- [ ] **Step 4:** `node _test/regress/ui.js depth` and `node _test/regress/ui.js depth-fail` pass; look at both screenshots.
- [ ] **Step 5:** Real check: app without `?regress`, drop a real photo (a person or object in front of a background), Detect (real model), Split, add a text layer between the two → screenshot for the user. Also `node desktop/tools/smoke.js` (desktop program still starts, draws, saves).
- [ ] **Step 6:** `node _test/tools/bump-version.js --changed`; `node _test/check.js --ui` passes; `node _test/tools/map.js`.
- [ ] **Step 7:** Commit: `"Depth: Properties > Depth for pictures (detect, show depth, near/far/feather, Split by depth); depth and depth-fail UI scenes"`

### Task 5: Project docs

**Files:**
- Modify: `CLAUDE.md` — add `depth.js` and `app-depth.js` rows to "The app files" table (role, the `?depth=stub|fail` flags, check command `node _test/regress/ui.js depth`).

- [ ] **Step 1:** Add the rows. **Step 2:** `node _test/check.js`. **Step 3:** Commit `"CLAUDE.md: depth modules"`.
