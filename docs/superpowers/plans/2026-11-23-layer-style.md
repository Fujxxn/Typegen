# Layer Style Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Photoshop-style Layer Style window holding element fx, layer fx, Typegen's own effects and the brush Processor, opened by spatially scoped keys and drawn on the GPU with a CPU fallback.

**Architecture:** A pure module (`layerfx.js`, `TGLayerFx`) owns the style data (defaults, cleaning, migration, stacking) and the CPU renderer that turns a plain RGBA picture into the styled one. `layerfx-gpu.js` (`TGLayerFxGpu`) renders the same job in WebGL2 and returns `null` whenever it can't, so the CPU path draws. `app-fx.js` hooks rendering into `paintLayer` / `drawDesignLayers` / glyph drawing, keeps a cache, and holds the window, the keys and the Brush group.

**Tech Stack:** Vanilla JS classic scripts (no build step), Canvas 2D, WebGL2, `node:test`, headless Edge UI scenes (`_test/regress/ui.js`).

**Spec:** `docs/superpowers/specs/2026-11-23-layer-style-design.md`

## Global Constraints

- Never edit `brushes.js` or `helpers.js` (lock-hashed). The Brush group uses `BR.processorOf` / `BR.setProcessor` / `BR.procSlot` / `BR.paramsOf` / `BR.NODE_MENU` / `BR.NODE_DEFS` as they are.
- Classic scripts share one scope: no new top-level name may clash with one in any `app*.js` (check with `grep -n "^const NAME\|^function NAME\|^let NAME" *.js`). Code run at load calls only its own file or earlier ones.
- Script order in `index.html`: `layerfx.js` and `layerfx-gpu.js` after `layout-grid.js` (line ~441), before `app.js`; `app-fx.js` after `app-growth.js`, before `app-boot.js`.
- `?v=` tags: the Edit/Write hook bumps them; after any scripted edit run `node _test/tools/bump-version.js --changed`.
- A layer with no fx draws through today's `paintLayer` path, untouched (zero added cost).
- Held keys stay as they are: hold B, Tab / Shift+Tab, hold `` ` ``, and `HOLD_KEYS` (held F = body).
- UI: 11 px type, tight rows, no badges or hint text beyond what the spec lists.
- Units: every length is in canvas units (1 unit = `Z100` = 30 px at 100 %), shown with `pxOf`. Angles in degrees, Photoshop convention (0 = light from the right, 90 = from above).
- Exports (PNG, SVG, Copy as SVG) always use the CPU renderer.
- GPU switches: `?fxgpu=off|on`, `localStorage['typegen.fx.gpu']`; off under `?regress` unless `?fxgpu=on`.
- Headless Edge checks run one at a time.
- Commit after each task, label "Typegen <typegen@localhost>", message ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Huge content** (a 12 MP photo, or a whole typeface run, with a 40 px Outer Glow): must not freeze or run out of memory; the GPU path falls back on texture-size limits and the CPU path caps the working size. Test in Task 6 (`gpu: oversize job returns null`) and Task 3 (`render caps work size`).
2. **Empty or not-yet-loaded content** (empty text, a picture still loading, an ink layer with no strokes) with fx on: draws nothing, no throw. Test in Task 5 (`fxPaint: empty content draws nothing`).
3. **WebGL context lost mid-session**: the next frame draws through the CPU silently and `TGLayerFxGpu.info().state` reports `lost`. Test in Task 6.
4. **Zoom changes**: fx results are re-made at the new device scale, never a stale blurry bitmap stretched. Test in Task 5 (`cache key includes zoom bucket`).
5. **Cancel after switching scope**: Cancel restores both scopes and the Brush group to how they were when the window opened, in one step; OK makes exactly one undo step. Test in Task 7 (`fxwin` scene).

---

## File structure

| File | Responsibility |
|---|---|
| `layerfx.js` (new) | `TGLayerFx`: `TYPES`, `DEFAULTS`, `ORDER`, `clean`, `fromOld`, `reach`, `isPlain`, CPU maths (`edt`, `blur`, `blend`), `render`. No DOM. Node + browser (`module.exports`). |
| `layerfx-gpu.js` (new) | `TGLayerFxGpu`: `render(job)` → canvas or `null`, `info()`. |
| `app-fx.js` (new) | `fxPaint`, cache, Typegen-item adapters, the window, scopes, OK/Cancel/Preview, on-canvas shadow drag, Brush group, keys, palette entries, row marks. |
| `index.html` | three `<script>` tags; the window's `<dialog id="fxDlg">` markup; remove `#p-processor` panel; help card keys. |
| `styles.css` | `.fxdlg*` rules. |
| `app.js` | `cleanLook` reads `l.fx`; old `shadow` / `outline` migrate; `font.fx`, `font.design.light` saved and cleaned; `LOOK_KEYS` gains `fx`. |
| `app-design.js` | `paintLayer` / `drawDesignLayers` call `fxPaint` when a layer or clip has fx; `New artboard` kbd. |
| `app-layers.js` | Effects section removed from Properties (`LY_SECTIONS` `'proc'`, `processorRows`, `procAddButton`); `procSettings` kept and exported for the window; layer row fx mark + right-click entry. |
| `app-ui.js` | `TOOL_KEYS` (`f` removed), Shift+V → board, tap-F / Shift+F / Shift+N routing, toolbar tooltip. |
| `app-dock.js` | `processor` gone from `PANEL_RANK`, `WINDOW_KEYS`, presets; `#procBtn` sync. |
| `processor.js` | builds its UI into a host element given by the window instead of `#p-processor`. |
| `app-commands.js` | palette entries. |
| `app-canvas.js`, `app-glyph.js`, `app-lettering.js`, `app-text.js` | typeface fx hooks. |
| `app-svg.js` | vector fast path; fx → PNG `<image>`. |
| `_test/layerfx.test.js` (new), `_test/rigs/layerfx-gpu.js` (new), `_test/regress/ui.js` + `rig.js` | tests. |
| `CLAUDE.md` | rows for the three new files. |

---

### Task 1: Style data — defaults, cleaning, migration, stacking

**Files:**
- Create: `layerfx.js`
- Test: `_test/layerfx.test.js`

**Interfaces:**
- Produces:
  - `TGLayerFx.TYPES`: `['bevel','stroke','innerShadow','innerGlow','satin','colorOverlay','gradientOverlay','patternOverlay','outerGlow','dropShadow']`
  - `TGLayerFx.MULTI`: `Set(['stroke','innerShadow','colorOverlay','gradientOverlay','dropShadow'])`
  - `TGLayerFx.DEFAULTS[type]` → settings object (below)
  - `TGLayerFx.make(type) → { type, on: true, ...DEFAULTS[type] }`
  - `TGLayerFx.clean(list: any) → style[]` (unknown types dropped, numbers clamped, colours checked, at most 8 of a MULTI type, 1 of others)
  - `TGLayerFx.fromOld(shadow, outline) → style[]` (old `l.shadow` / `l.outline` → `dropShadow` / `stroke`)
  - `TGLayerFx.ORDER(list) → style[]` sorted bottom → top for drawing
  - `TGLayerFx.reach(list) → number` (units the result reaches past the content)
  - `TGLayerFx.isPlain(list) → boolean` (true when every `on` style is a `dropShadow` with blend `normal`, spread 0, or a `stroke` with position `outside`, fill `color`, blend `normal`, opacity 1)
  - `TGLayerFx.cleanLight(v) → { angle, altitude }` (defaults `{ angle: 120, altitude: 30 }`)

Defaults (sizes in units; 1 unit = 30 px):

```js
bevel:   { style:'inner', technique:'smooth', depth:1, dir:'up', size:0.17, soften:0, angle:120, altitude:30, global:true,
           gloss:'linear', hiBlend:'screen', hiColor:'#ffffff', hiOpacity:0.75, shBlend:'multiply', shColor:'#000000', shOpacity:0.75,
           contour:null /* or { curve:'linear', range:0.5 } */, texture:null /* or { pattern:'', scale:1, depth:1, invert:false } */ }
stroke:  { size:0.1, position:'outside', blend:'normal', opacity:1, fill:'color', color:'#000000', gradient:null }
innerShadow: { blend:'multiply', color:'#000000', opacity:0.75, angle:120, global:true, distance:0.17, choke:0, size:0.17 }
innerGlow:   { blend:'screen', opacity:0.75, color:'#ffffbe', gradient:null, source:'edge', choke:0, size:0.17 }
satin:       { blend:'multiply', color:'#000000', opacity:0.5, angle:19, distance:0.37, size:0.47, invert:true }
colorOverlay:    { blend:'normal', color:'#ff0000', opacity:1 }
gradientOverlay: { blend:'normal', opacity:1, gradient:{ stops:[[0,'#000000'],[1,'#ffffff']] }, style:'linear', angle:90, scale:1, reverse:false }
patternOverlay:  { blend:'normal', opacity:1, pattern:'grid', scale:1 }
outerGlow:   { blend:'screen', opacity:0.75, color:'#ffffbe', gradient:null, spread:0, size:0.17 }
dropShadow:  { blend:'multiply', color:'#000000', opacity:0.75, angle:120, global:true, distance:0.17, spread:0, size:0.17 }
```

Blend values are the names `normal, multiply, screen, overlay, darken, lighten, color-dodge, color-burn, hard-light, soft-light, difference, exclusion, hue, saturation, color, luminosity` (`normal` ↔ the app's `source-over`). Drawing order bottom → top: `dropShadow, outerGlow, [content], patternOverlay, gradientOverlay, colorOverlay, satin, innerGlow, innerShadow, stroke, bevel`; within a MULTI type, list order.

`fromOld` mapping: `shadow {on,color,opacity,blur,x,y}` → `dropShadow {on, color, opacity, blend:'normal', angle: atan2(-y, x) in degrees, global:false, distance: hypot(x,y), spread:0, size: blur}`; `outline {on,color,width}` → `stroke {on, color, size: width, position:'outside', blend:'normal', opacity:1, fill:'color'}`. Missing / non-object → nothing.

- [ ] **Step 1: Write failing tests** in `_test/layerfx.test.js` (`const F = require('../layerfx.js')`):
  - `make gives defaults`: `F.make('dropShadow')` deep-equals `{ type:'dropShadow', on:true, ...F.DEFAULTS.dropShadow }`.
  - `clean drops junk`: `F.clean([{type:'nope'}, {type:'stroke', size:999, color:'red'}, 5])` → one stroke with `size === 5` (clamp 0–5) and `color === '#000000'`.
  - `clean caps multiples`: 10 dropShadows → 8; 2 satins → 1.
  - `fromOld shadow`: `fromOld({on:true,color:'#112233',opacity:0.35,blur:0.5,x:0.2,y:0.3}, null)` → one dropShadow, `distance ≈ 0.3606`, `angle ≈ -56.31`, `size === 0.5`, `blend === 'normal'`, `global === false`.
  - `fromOld outline`: `fromOld(null, {on:false,color:'#0d99ff',width:0.3})` → one stroke, `on === false`, `size === 0.3`, `position === 'outside'`.
  - `ORDER puts shadow first, bevel last`.
  - `reach`: `[make('outerGlow')]` with `size 0.5, spread 0` → `≥ 0.5`; dropShadow distance 1 size 0.5 → `≥ 1.5`; off styles ignored → `0`.
  - `isPlain`: fromOld output → true; adding an `outerGlow` → false; a stroke with `position:'inside'` → false.
- [ ] **Step 2: Run** `node --test _test/layerfx.test.js` — expect FAIL (`Cannot find module`).
- [ ] **Step 3: Implement** the Task 1 surface of `layerfx.js` as `function TGLayerFxFactory() { … return {…} }`, `const TGLayerFx = TGLayerFxFactory(); if (typeof module !== 'undefined') module.exports = TGLayerFx;` (the `seethru.js` pattern, so a worker can be built from its source later). Clamp ranges: sizes / distance 0–5 units, opacity 0–1, angle −180–180, altitude 0–90, depth 0.01–10, choke / spread / soften 0–1 as fraction (store 0–1), range 0–1, scale 0.1–10.
- [ ] **Step 4: Run** `node --test _test/layerfx.test.js` — expect PASS.
- [ ] **Step 5: Commit** `layerfx.js`, `_test/layerfx.test.js`: "Layer Style: style data, cleaning, old shadow/outline migration".

### Task 2: CPU maths — distance field, blur, blend modes

**Files:**
- Modify: `layerfx.js`
- Test: `_test/layerfx.test.js`

**Interfaces:**
- Produces:
  - `TGLayerFx.edt(alpha: Float32Array, w, h, inside: boolean) → Float32Array` exact Euclidean distance (px) from each pixel to the nearest pixel with alpha ≥ 0.5 (`inside=false`) or < 0.5 (`inside=true`); Felzenszwalb–Huttenlocher 1-D passes, rows then columns.
  - `TGLayerFx.blur(a: Float32Array, w, h, sigmaPx) → Float32Array` Gaussian approximated by three box passes (each axis), edges clamped; `sigmaPx ≤ 0` returns a copy.
  - `TGLayerFx.blendPx(mode, base: [r,g,b], top: [r,g,b]) → [r,g,b]` in 0–1, W3C compositing formulas for all 16 modes.
- [ ] **Step 1: Failing tests:** `edt` on a 21×21 single set pixel at (10,10): value at (13,14) is exactly 5; at (10,10) is 0; `inside=true` on a filled 11×11 square gives 0 outside and 6 at the centre of a 11×11 (edge distance). `blur` keeps the sum of a 64×64 impulse within 1e-3 and `sigma 0` is identity. `blendPx('multiply',[1,.5,.2],[.5,.5,.5])` = `[.5,.25,.1]`; `screen` of `.5/.5` = `.75`; `luminosity` keeps top's luminance (check `0.3r+0.59g+0.11b` equal within 1e-6).
- [ ] **Step 2: Run** `node --test _test/layerfx.test.js` — FAIL on the new tests.
- [ ] **Step 3: Implement** the three functions in `layerfx.js`.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit**: "Layer Style: distance field, blur, blend modes (CPU)".

### Task 3: CPU renderer — every style

**Files:**
- Modify: `layerfx.js`
- Test: `_test/layerfx.test.js`
- Create: `references/layer-style/` (Photoshop reference renders the user supplies; until then, the tests below are the gate)

**Interfaces:**
- Consumes: Task 1 (`ORDER`, `reach`, `DEFAULTS`), Task 2 maths.
- Produces: `TGLayerFx.render(job) → { data: Uint8ClampedArray, w, h, ox, oy } | null`, where
  `job = { data: Uint8ClampedArray /* plain RGBA, premultiplied: no */, w, h, k /* device px per unit */, styles: style[], light: {angle, altitude}, fill: 0..1 /* fill opacity */, patterns: { [id]: { data, w, h } }, maxPx: 16e6 }`.
  Output is padded by `ceil(reach(styles) * k) + 2` px each side; `ox, oy` = that padding (draw the result at content origin minus `ox, oy`). Returns `null` when `w*h` after padding exceeds `maxPx` (caller draws plain).
  `TGLayerFx.PATTERNS`: built-in ids `grid, dots, lines, checker, noise` (64×64 RGBA, made by code).

Methods per style (`a` = content alpha 0–1, `d_out = edt(a, …, false)`, `d_in = edt(a, …, true)`, `size/distance` in px = units × k):
- dropShadow: mask = `a` shifted by distance along the angle (light angle when `global`), spread s: `m = clamp(blurInput / (1 - s))` where the blurred input is `blur(a, size·(1−s)/2)` — Photoshop "spread hardens the edge"; drawn under the content, knocked out by nothing (Photoshop's *layer knocks out drop shadow* is on: multiply result by `1 − a` only where fill < 1).
- outerGlow: `m = 1 − smoothstep(0, size, d_out − spread·size)` then blurred by `size·(1−spread)/4`; colour or gradient sampled by `m`.
- stroke: outside `cov = clamp(size − d_out + 0.5)`; inside `clamp(size − d_in + 0.5)` within `a`; centre half each way; fill colour or gradient along the stroke's normal distance.
- innerShadow: as dropShadow on `1 − a`, kept inside `a`; choke as spread.
- innerGlow: edge source `1 − smoothstep(0, size, d_in − choke·size)`; centre source `smoothstep(…)`; kept inside `a`.
- satin: two copies of `a` offset ±distance along angle, blurred by size/2, `|m1 − m2|`, inverted when `invert`, kept inside `a`.
- colorOverlay / gradientOverlay / patternOverlay: colour per pixel inside `a` (gradient styles linear/radial/angle/reflected/diamond over the content's bounding box, scaled about its centre; pattern tiled at `scale`), blended with `blendPx` and opacity.
- bevel: height `h = smoothstep(0, size, d_in)` for inner bevel, `smoothstep(0, size, size − d_out)` outside for outer, both for emboss, inner-up/outer-down for pillow, the stroke band for stroke emboss; `technique` smooth = blur the height by `soften·size`, chisel hard = linear `d/size` no blur, chisel soft = linear then blur by `size/8`; contour (`linear, cone, cove, ring, gaussian, half-round` lookup curves) applied to `h`, `range` narrows it; texture adds `pattern luminance × depth`; normal from central differences of `h × depth × size`; light vector from angle/altitude; `L = n·l`; highlight where `L > l_z` with `(L − l_z)/(1 − l_z)` × hiOpacity blended `hiBlend`, shadow where `L < l_z` likewise; `dir:'down'` flips the height.
- Content drawn with alpha × `fill`; stacking per `ORDER`; source-over composite between stages.

- [ ] **Step 1: Failing tests** (content = a 40×40 opaque black disc radius 12 centred in a 40×40 job, `k = 30`):
  - `render pads by reach`: one outerGlow size 0.5 → `ox === ceil(0.5*30)+2 === 17`, `w === 40 + 34`.
  - `dropShadow falls along the angle`: angle 90 global false, distance 0.2, size 0, colour `#ff0000` blend normal → a pixel 6 px below the disc's bottom edge (inside the shifted disc, outside the original) is red with alpha ≈ 0.75 ± 0.02; the same distance above is transparent.
  - `stroke outside covers a ring`: size 0.1 (3 px): pixel 2 px outside the edge has alpha 1, colour `#000000`; 5 px outside is transparent; centre stays the content.
  - `stroke inside stays inside`: no alpha outside the disc's own coverage.
  - `colorOverlay recolours only the content`: `#00ff00` opacity 1 → centre pixel `[0,255,0,255]`, corner transparent.
  - `innerShadow and innerGlow never paint outside`: alpha outside the disc equals the plain content's.
  - `bevel lights the top-left`: inner bevel, angle 135, altitude 30 → the upper-left rim pixel is lighter than the lower-right rim pixel.
  - `fill 0 hides content but keeps stroke`: fill 0 + outside stroke → centre alpha 0, ring alpha 1.
  - `render caps work size`: `maxPx: 1000` → `null`.
  - `off styles are skipped`: all styles `on:false` → output equals the plain content (padding 2).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `render` and `PATTERNS` in `layerfx.js`.
- [ ] **Step 4: Run** `node --test _test/layerfx.test.js` — PASS.
- [ ] **Step 5: Commit**: "Layer Style: CPU renderer for all styles".

### Task 4: Project data — fx on layers, typeface, global light; old projects

**Files:**
- Modify: `app.js` (`cleanLook` ~line 228, `LOOK_KEYS` line 75, the project save object and loader for `font.fx` / `font.design.light`)
- Modify: `index.html` (add `<script src="layerfx.js">` after `layout-grid.js`)
- Modify: `app-design.js:874` (the copy-style key list) to include `fx`
- Test: `_test/regress/ui.js` + `rig.js` scene `fxold`

**Interfaces:**
- Consumes: `TGLayerFx.clean`, `fromOld`, `cleanLight`.
- Produces (data shapes later tasks read):
  - `l.fx = { element: style[], layer: style[] }` on any layer (absent when both empty).
  - `font.fx: style[]` (typeface fx; absent when empty).
  - `font.design.light = { angle, altitude }`.
  - On load, a layer with old `shadow` / `outline` and no `fx` gets `fx.layer = fromOld(shadow, outline)` and loses `shadow` / `outline`. Saves write only `fx`.
  - `layerFx(l) → { element: style[], layer: style[] }` (global helper in `app.js`, empty arrays when absent).
- [ ] **Step 1: Add scene `fxold`** to `SCENES` in `_test/regress/ui.js` and a `scene === 'fxold'` branch in `_test/regress/rig.js`: load `_test/regress/old-project.typegen.json` (add an ink layer with `shadow` + `outline` and a text layer with `shadow` to it via `make-old-project.js`), screenshot, and assert in-page that `layers[i].fx.layer` holds a `dropShadow` and a `stroke` and that `layers[i].shadow === undefined`.
- [ ] **Step 2: Run** `node _test/regress/ui.js fxold` — FAIL (no `fx`).
- [ ] **Step 3: Implement** loader migration, `cleanLook` (`if (l.fx) out.fx = { element: TGLayerFx.clean(l.fx.element), layer: TGLayerFx.clean(l.fx.layer) }`), `font.fx`, `font.design.light`, `LOOK_KEYS`, copy-style list, `layerFx`. Keep `SHADOW_DEF` / `OUTLINE_DEF` for the Colours panel's targets, retargeted in Task 7.
- [ ] **Step 4: Run** `node _test/regress/ui.js fxold` and `node _test/check.js` — PASS.
- [ ] **Step 5: Commit**: "Layer Style: fx saved on layers and typeface; old shadow and outline carried over".

### Task 5: Drawing hook and cache (CPU)

**Files:**
- Create: `app-fx.js` (rendering half), `<script>` tag before `app-boot.js`
- Modify: `app-design.js` `paintLayer` (~263) and `drawDesignLayers` (~460)
- Test: `_test/regress/ui.js` + `rig.js` scene `fxdraw`; `node _test/regress/run.js`

**Interfaces:**
- Consumes: Task 3 `render`, Task 4 `layerFx`, `font.design.light`.
- Produces:
  - `fxPaint(c: CanvasRenderingContext2D, l, forExport: boolean, scope: 'element'|'layer', paintPlain: (g) => void) → boolean` — draws `paintPlain` onto an offscreen canvas at device scale `k`, runs the renderer (GPU first unless `forExport`, Task 6), draws the result onto `c` at the content's place; returns `moving` from `paintPlain`. Draws nothing and returns false when the plain picture is empty.
  - `fxCacheKey(l, scope, k) → string`: layer id, scope, `fxRev` (one global counter, bumped in `scheduleSave()` and on every live slider `input` / stroke change that calls `draw()` with edited content — find the edit entry points with `grep -n "function scheduleSave\|function glyphChanged\|function changed" app*.js`), JSON of the styles, light, and the zoom bucket `Math.round(Math.log2(k) * 4)`. Picture layers add their media frame time when `mediaMoves(l)`.
  - `FX_PLAIN_FAST`: when `TGLayerFx.isPlain(list)` the layer draws through today's `shadowOn` / outline code reading values from the fx list (pixel-identical to before for migrated projects).
- Order inside `drawDesignLayers` for a base with clips: each clip layer `paintLayer` → its element fx → its layer fx, then `source-atop` onto the group scratch; the base's element fx apply to the base alone, the base's layer fx to the finished group (spec: Clipped layers).
- [ ] **Step 1: Scene `fxdraw`:** a text layer + ink layer + picture; give each an outerGlow and an innerShadow; one clip group with layer fx on the base; one layer with fx but empty text. Assert in-page: no console errors, a pixel just outside each glyph is tinted by the glow, the empty-text layer drew nothing; zoom 100 % → 200 % changes `fxCacheKey` (zoom bucket) and the glow edge stays sharp (pixel 1 px outside the content at 200 % has alpha within 0.1 of the 100 % value at 0.5 px).
- [ ] **Step 2: Run** `node _test/regress/ui.js fxdraw` — FAIL.
- [ ] **Step 3: Implement** `app-fx.js` rendering half and the two hooks. Layers without fx keep the old path byte-for-byte (`if (!fxOn(l)) { …today… }`).
- [ ] **Step 4: Run** `node _test/regress/ui.js fxdraw`, `node _test/regress/ui.js fxold`, `node _test/regress/run.js` (35 letters unchanged), `node _test/check.js` — all PASS.
- [ ] **Step 5: Commit**: "Layer Style: element and layer fx drawn on the canvas (CPU), with cache".

### Task 6: GPU renderer with CPU fallback

**Files:**
- Create: `layerfx-gpu.js` (+ `<script>` after `layerfx.js`)
- Modify: `app-fx.js` (`fxPaint` tries GPU first when not exporting)
- Create: `_test/rigs/layerfx-gpu.js`

**Interfaces:**
- Consumes: the `job` shape of Task 3.
- Produces: `TGLayerFxGpu.render(job) → HTMLCanvasElement|OffscreenCanvas|null` (same padding and placement as the CPU result; `null` = not handled), `TGLayerFxGpu.info() → { mode: 'on'|'off', state: 'ready'|'none'|'lost'|'error', gpu: n, cpu: n, last: { ms } }`.
- Distance field by jump flooding (log2 passes, RG32F seeds), blur as separable Gaussian, styles as one fragment shader per stage, ping-pong float textures; returns `null` on: no WebGL2, no `EXT_color_buffer_float`, a software renderer (unless `on`), padded size over `MAX_TEXTURE_SIZE`, any GL error, lost context. Mirrors `rib-gpu.js` switches and silence.
- [ ] **Step 1: Rig** `_test/rigs/layerfx-gpu.js` (runs from PowerShell like `_test/rigs/ribgpu.js`): renders each of the 10 styles plus a 3-style stack on the disc job and on a text job both ways in headless Edge with `?fxgpu=on`, prints max per-channel difference; passes when every case ≤ 4/255 at the 99.9th percentile. Includes `gpu: oversize job returns null` (a job larger than `MAX_TEXTURE_SIZE`) and `lost context → CPU` (calls `WEBGL_lose_context.loseContext()`, next render returns `null`, `info().state === 'lost'`).
- [ ] **Step 2: Run** `node _test/rigs/layerfx-gpu.js` — FAIL (no module).
- [ ] **Step 3: Implement** `layerfx-gpu.js`; wire into `fxPaint`.
- [ ] **Step 4: Run** the rig — PASS; `node _test/check.js --ui` — PASS (GPU off under `?regress`).
- [ ] **Step 5: Commit**: "Layer Style: GPU renderer (WebGL2) with silent CPU fallback".

### Task 7: The Layer Style window

**Files:**
- Modify: `index.html` (`<dialog id="fxDlg" class="fxdlg">` with list, settings pane, OK / Cancel / Preview, scope switch), `styles.css` (`.fxdlg*`)
- Modify: `app-fx.js` (window half)
- Modify: `app-layers.js` (remove `'proc'` from `LY_SECTIONS`, delete `processorRows` / `procAddButton` / `procOpen`; keep `PROC_ITEMS` + `procSettings` for the TYPEGEN group)
- Modify: `app-colours.js` (`colourTarget` 'shadow' / 'outline' write into the first `dropShadow` / `stroke` of the open scope)
- Test: scene `fxwin` in `_test/regress/ui.js` + `rig.js`

**Interfaces:**
- Consumes: Tasks 1, 4, 5; `pSlider`, `pColor`, `pSelect`, `pToggle`, `procSettings`, `PROC_ITEMS` from `app-layers.js`; `checkpoint()`, `undo()`.
- Produces:
  - `openFx(target: { kind: 'element'|'layer'|'typeface'|'brush', layer?: layer }, focusType?: string)`
  - `closeFx(keep: boolean)` — keep → one `checkpoint` already taken at open stays as the undo step; not keep → restore the snapshot (both scopes, `font.fx`, light, and `BR.processorOf(brushId)`).
  - `fxScope` state `{ target, snapshot, shown: type, preview: true }`.
- Window rows exactly as the spec's sketch: STYLES (Blending Options; Bevel & Emboss with Contour, Texture sub-rows; Stroke+; Inner Shadow+; Inner Glow; Satin; Colour Overlay+; Gradient Overlay+; Pattern Overlay; Outer Glow; Drop Shadow+), TYPEGEN (Material, Colour & blur, Background, Light from picture, Growth — each shown only when its `PROC_ITEMS.only(l)` allows; settings from `procSettings(key, l)`), BRUSH (Task 8). Blending Options edits `l.blend`, `l.opacity`, and `l.fill` (0–1, new, cleaned in `cleanLook`, passed as `job.fill`).
- Scope switch `Element ⇄ Layer` shown for element / layer targets; Typeface target shows only `Typeface · <font name>`.
- Pattern picker (Pattern Overlay, Bevel Texture): `TGLayerFx.PATTERNS` plus every picture file in the project (id `media:<id>`); `app-fx.js` fills `job.patterns` from the media frame, scaled to at most 256 px.
- `+` beside a MULTI type adds another (`TGLayerFx.make`), listed under the first; each has its own tick box and a remove item in its right-click menu.
- Global light: angle / altitude fields shown in any style with `global`; editing them edits `font.design.light`.
- On-canvas drag: while a Drop Shadow or Inner Shadow is shown, dragging on the canvas (Move tool not required) sets its angle and distance from the drag vector (clears `global`).
- Esc = Cancel, Enter = OK; position remembered in `localStorage['typegen.fxdlg']`.
- [ ] **Step 1: Scene `fxwin`:** open by `openFx({kind:'layer', layer})`; tick Outer Glow → canvas changes; switch to Element, add Stroke; Cancel → `JSON.stringify(layerFx(l))` equals the value before opening and the undo stack length is unchanged; reopen, add Drop Shadow, OK → one more undo entry, Ctrl Z removes it; Preview off → canvas equals the pre-open render; Properties has no Effects section; screenshot to `_test/regress/ui-shots/`.
- [ ] **Step 2: Run** `node _test/regress/ui.js fxwin` — FAIL.
- [ ] **Step 3: Implement** markup, styles, window code, Properties removal, Colours retarget.
- [ ] **Step 4: Run** `node _test/regress/ui.js fxwin`, `prefs`, `a11y`, `menubar` — PASS.
- [ ] **Step 5: Commit**: "Layer Style window: styles, Typegen effects, scopes, OK/Cancel/Preview; Effects leaves Properties".

### Task 8: Brush group (the Processor moves in)

**Files:**
- Modify: `processor.js` (render into a host element passed in `api.host` instead of `#p-processor`; same behaviour)
- Modify: `app-prefs.js:323` (pass `host`), `app-fx.js` (BRUSH group shows the Processor UI in the settings pane)
- Modify: `index.html` (remove the `#p-processor` panel), `app-dock.js` (`processor` out of `PANEL_RANK`, `WINDOW_KEYS`, `LAYOUT_PRESETS` Font / Lettering / Photoshop; `#procBtn` lit when the brush in hand has processor nodes), `app-ui.js:506` (`#procBtn` → `openFx({kind:'brush'})`)
- Test: scene `fxwin` (extend), `node --test _test/locks.test.js _test/regress/plug.test.js`

**Interfaces:**
- Consumes: `TGProcessor(api)` with new `api.host: HTMLElement`; `openFx`.
- Produces: `processor.sync` unchanged for `procSync`.
- [ ] **Step 1: Extend `fxwin`:** `openFx({kind:'brush'})` shows "Brush processor"; add a Taper node → `BR.processorOf(id).length === 1` and a stroke drawn after differs from before; Cancel → length 0; a saved project contains no processor data; `#p-processor` does not exist; a saved layout naming `processor` loads without error.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node _test/regress/ui.js fxwin`, `node --test _test/locks.test.js _test/regress/plug.test.js`, `node _test/regress/run.js --locks` — PASS.
- [ ] **Step 5: Commit**: "Layer Style window: Brush group replaces the Processor window".

### Task 9: Keys and ways in

**Files:**
- Modify: `app-ui.js` (`TOOL_KEYS` drops `f`; Shift+V → `setTool('board')` before `TOOL_KEYS`; toolbar tooltip at ~42 says Shift+V; tap-F on keyup when `kindKey` for `f` drew nothing; Shift+F; Shift+N → `openFx({kind:'brush'})`), `app-design.js:947` (`kbd: 'Shift+V'`), `index.html` `#help` card, `app-commands.js` (palette entries "Layer Style: <Style>…" for the current layer; uses `cmdAt` hit-test), `app-layers.js` (row right-click *Layer Style…*; `fx` mark on rows whose `layerFx(l).layer` has an `on` style), `app-fx.js` (`fxTargetAt(clientX, clientY) → target|null` using the existing canvas hit-tests for text / picture / ink and glyph tiles; faint outline on hover for elements with element fx)
- Test: scene `fxkeys`; `node _test/regress/ui.js reach`

**Interfaces:**
- Consumes: `openFx`, `cmdAt`, `kindKey`.
- Produces: `fxTargetAt`. Routing table exactly as the spec's Keys table (Lettering: tap F → typeface, Shift+F nothing).
- [ ] **Step 1: Scene `fxkeys`:** pointer over a text layer, tap F → window target element of that layer; Shift+F → layer; over a Layers row, F → that layer; over empty canvas → current layer; Shift+N → brush; Shift+V → tool `board`; hold F and draw a stroke in Font mode with a Cyber sigil brush → stroke kind `body` and no window; palette lists "Layer Style: Outer Glow…".
- [ ] **Step 2: Run** `node _test/regress/ui.js fxkeys` — FAIL.
- [ ] **Step 3: Implement.** Update `docs/map` via `node _test/tools/map.js` (registries list the keys).
- [ ] **Step 4: Run** `fxkeys`, `reach`, `menubar` — PASS.
- [ ] **Step 5: Commit**: "Layer Style: F / Shift+F / Shift+N, Artboard to Shift+V, palette and row entries".

### Task 10: Typeface fx

**Files:**
- Modify: `app-fx.js` (`typefaceFxPaint(c, paintRun, opts)`), `app-canvas.js` (`draw()`: glyph editor, gated by `ui.fxEdit !== false`; View › *Show effects while editing* in `menuItems`), `app-glyph.js` (`drawPreview`, overview tiles: each glyph its own run), `app-lettering.js` (`drawLettering` word = one run; `exportPNG`), `app-text.js` (family `'own'`: the text run gets typeface fx before its own element fx)
- Test: scene `fxtype`

**Interfaces:**
- Consumes: `font.fx`, `fxPaint` machinery (Task 5), `openFx({kind:'typeface'})`.
- Produces: `typefaceFxPaint(c: CanvasRenderingContext2D, paintRun: (g) => void, forExport: boolean) → void`.
- [ ] **Step 1: Scene `fxtype`:** set `font.fx = [colorOverlay #ff0000]`; assert red pixels in the preview strip, a glyph tile, the editor canvas (and none after toggling View › Show effects while editing off), Lettering, and a text layer with family `'own'`; a text layer in Inter stays black.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node _test/regress/ui.js fxtype`, `node _test/regress/run.js` — PASS.
- [ ] **Step 5: Commit**: "Layer Style: typeface fx in the editor, preview, overview, Lettering and own-font text".

### Task 11: Exports

**Files:**
- Modify: `app-svg.js` (`one(l)` ~88 and the clip group ~107: `TGLayerFx.isPlain(layerFx(l).layer) && !layerFx(l).element.length` → today's vector path reading values from the fx list; otherwise `raster(g => paintLayer(g, l, true), l)`), `app-lettering.js` `exportPNG`, design PNG export (CPU path via `forExport`)
- Test: scene `fxsvg`

- [ ] **Step 1: Scene `fxsvg`:** migrated old ink layer (shadow + outline) → SVG contains `feDropShadow` and outline `<path>`, no `<image>`; same layer plus Outer Glow → one `<image>`; PNG export of a glow layer equals the CPU render (GPU forced on) within 0 difference.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node _test/regress/ui.js fxsvg` — PASS.
- [ ] **Step 5: Commit**: "Layer Style: SVG keeps vectors for plain shadow/stroke; fx export as pictures".

### Task 12: Finish

**Files:**
- Modify: `CLAUDE.md` (rows for `layerfx.js`, `layerfx-gpu.js`, `app-fx.js`; the `app-layers.js` row loses Effects; Artboard key), `docs/map` (regenerate)

- [ ] **Step 1:** `node _test/tools/map.js` then `node _test/check.js --full` — PASS (paste the summary lines in the commit body).
- [ ] **Step 2:** Render each style on the word "Typegen" to `passes/layer-style/` and compare by eye with `references/layer-style/` (if the user has supplied references); note differences for the user.
- [ ] **Step 3: Commit**: "Layer Style: docs and map".
