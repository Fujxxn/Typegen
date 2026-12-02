# Rendered look + chrome lettering + chrome vortex — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fourth 3D shading look, Rendered, built the way EEVEE builds a frame (HDR, world probes, screen-traced reflections, AO, bloom, AgX), used by 3D frames, by chrome Volume lettering (all in one shared scene) and by a generated chrome vortex.

**Architecture:** New pure modules (`render3d.js` worlds / tone / BRDF maths, `hdrimage.js` HDRI files, `vortex.js` blade geometry) are tested in Node. `render3d.js` also owns the WebGL2 passes; `gl3d.js` hands it a scene when `scene.look === 'rendered'`. App files add the frame's Properties sections (`app-render3d.js`), the shared Volume scene (`app-volrender.js`) and the vortex plugin (`app-vortex.js`).

**Tech Stack:** plain browser JS (no build), WebGL2 + `EXT_color_buffer_float`, Node `node:test`, headless Edge UI scenes (SwiftShader), Blender 5.2 for fixtures and the reference render.

**Spec:** `docs/superpowers/specs/2026-12-02-rendered-look-design.md` (approved 2026-12-02). Read it before any task; decisions 1–6 at its end override the sections above them.

## Global Constraints

- No build step: each new root `.js` gets a `<script>` tag in `index.html` in load order (`render3d.js`, `hdrimage.js`, `vortex.js` right after `gl3d.js`; `app-render3d.js`, `app-volrender.js`, `app-vortex.js` between `app-frame3d-*.js` / `app-volume.js` and `app-boot.js`), and a `?v=` tag (the Edit/Write hook bumps it; after script edits run `node _test/tools/bump-version.js --changed`).
- App files share one scope: every new top-level name is unique across `app*.js` (prefixes: `r3` in app-render3d.js, `rv` in app-volrender.js, `vx` in app-vortex.js).
- Do not touch `brushes.js` or `helpers.js`.
- Solid, Wireframe, Material Preview and a Volume without `render: 'rendered'` must look exactly as before: `node _test/regress/ui.js gallery` and the existing `volume*`, `frame3d*`, `mode3d`, `depthmod*` scenes pass unchanged.
- Where `TGRender.available()` is false (no WebGL2 or no `EXT_color_buffer_float`), Rendered draws as Material Preview, silently.
- HDR everywhere: half-float targets, nothing clamped before the tone map; panels and emission may exceed 1.0.
- Exports render all `samples` synchronously and equal the settled screen.
- Nothing ever blocks input: accumulation runs one sample per `requestAnimationFrame`, within a frame budget.
- New UI scenes that need WebGL go in the SwiftShader list in `_test/regress/ui.js` (the `spawnSync` line), as `frame3d` scenes do.
- Each task ends with `node _test/check.js` passing, `node _test/tools/map.js`, and a commit of only that task's files through a private `GIT_INDEX_FILE` (other sessions share the index), message ending with the attribution line in use in this repo.

## Review Focus

1. **WebGL context lost mid-render** (GPU reset, tab in background): the next paint must rebuild everything and draw, never throw; a frame shows Material Preview until it can. → Task 4 test `rendered-context-lost`.
2. **An export bigger than the card's largest render target** (a 20 000 px print board): tiles, or the largest size and a scaled copy with a toast, never a blank picture. → Task 6 test `rendered-export-huge`.
3. **A huge HDRI** (8k × 4k EXR, ~400 MB as float): read in rows into a half-float texture at most 4096 wide, never a page-freezing whole-file float copy; an unreadable one gives a toast naming the compression. → Task 2 test `exr-big-rows` + Task 7 scene step.
4. **A layer deleted, hidden or undone while the shared Volume scene is settling**: the next paint drops it from `RVS` and restarts accumulation; no stale pixels of it remain. → Task 9 test `volrender-undo`.
5. **An old project** (`scene.look: 'material'`, Volume without `render`) opened after this work: draws and saves byte-identical. → Task 4 test `rendered-old-project`, Task 9 test `volume-old`.

---

## Part A — the Rendered look

### Task 1: `render3d.js` pure maths (worlds, tone, BRDF table)

**Files:**
- Create: `render3d.js` (pure part, works in Node: `module.exports` / `window.TGRender`)
- Create: `_test/tools/make-agx-fixture.py` (Blender 5.2: samples its OCIO AgX view on a grey ramp + colours, each look, writes `_test/regress/fixtures/agx.json`)
- Test: `_test/render3d.test.js`

**Interfaces:**
- Produces:
  - `TGRender.WORLDS` — `{ studio, dark, neon, prism, overcast }`, each a world object.
  - `TGRender.cleanWorld(w) -> world` — world = `{ preset, color: '#rrggbb', strength: 0..100, hdri: null | { id, rot: deg, strength, blur: 0..1 }, panels: [{ dir: [x,y,z] unit, size: [w,h] radians, color, strength: 0..1000, spin: deg }] }` (max 32 panels; unknown preset → `studio`).
  - `TGRender.worldAt(world, d: [x,y,z]) -> [r,g,b]` — linear HDR radiance seen in direction d (Z up), panels included, HDRI excluded (sampled on the GPU).
  - `TGRender.agx(rgbLinear: [r,g,b], look: 'base'|'punchy'|'high'|'veryhigh', exposure: stops) -> [r,g,b]` display sRGB 0..1.
  - `TGRender.brdfLut(n) -> Float32Array(n*n*2)` — split-sum scale / bias, x = N·V, y = roughness.
  - `TGRender.cleanRender(r) -> { samples: 1..128 (16), bloom: { on, threshold (1), knee (0.5), radius (6.5), intensity (0.05) }, ao: { on, distance (0.2) }, rt: { on, maxRough (0.5), thickness (0.2) }, dof: { on, fstop (2.8), focus (null: auto) }, look: 'punchy', exposure: 0 }`.

- [ ] **Step 1:** Write `_test/tools/make-agx-fixture.py` and run `blender -b -P _test/tools/make-agx-fixture.py`. Expected: `_test/regress/fixtures/agx.json` with ≥ 64 samples per look.
- [ ] **Step 2: Write the failing tests** in `_test/render3d.test.js`:
  - `cleanWorld keeps presets and bounds` — `cleanWorld({ preset: 'nope' }).preset === 'studio'`; 40 panels in → 32 out; a panel `dir` is normalised; `strength` clamped to 1000.
  - `dark studio is black between panels` — `worldAt(WORLDS.dark, [0, 0, -1])` every channel `< 0.002`; the direction of its blue strip has `b > 2 * r` and `b > 1`.
  - `dark studio matches the study` — its panels are the study's nine (`_test/rigs/chrome-vortex.py` softbox list: five + four overhead), same colours and strengths.
  - `prism has a spectral strip above white` — sampling along its strip gives hues spanning red→violet with peak `> 3`.
  - `agx matches Blender` — every fixture sample within `2/255` per channel, per look.
  - `brdf lut is split-sum` — `brdfLut(32)` at N·V = 1, rough 0: scale + bias within 0.02 of 1; all values in [0, 1].
- [ ] **Step 3:** Run `node --test _test/render3d.test.js`. Expected: FAIL (`render3d.js` missing).
- [ ] **Step 4:** Implement the pure part of `render3d.js` (AgX as Blender's: its inset / outset matrices, log2 range −12.47393..4.026069, sigmoid fitted to the fixture; panels as soft-edged rectangles on the sphere).
- [ ] **Step 5:** Run the test. Expected: PASS.
- [ ] **Step 6:** `<script src="render3d.js?v=1">` after `gl3d.js` in `index.html`; `node _test/check.js`; commit.

### Task 2: `hdrimage.js` — HDRI files

**Files:**
- Create: `hdrimage.js` (`TGHdr`, Node + browser)
- Create: `_test/tools/make-hdr-fixtures.py` (Blender: writes small `.hdr` and `.exr` (NONE, ZIP, ZIPS, PIZ) with known pixel values to `_test/regress/fixtures/hdr/`)
- Test: `_test/hdrimage.test.js`

**Interfaces:**
- Produces: `TGHdr.read(bytes: Uint8Array, name: string, { maxW = 4096 } = {}) -> Promise<{ w, h, data: Uint16Array (half floats, RGB) } >` — throws `Error` whose `message` names the unsupported part (e.g. `"EXR compression PXR24 is not supported"`). Downscales by whole rows while reading when wider than `maxW`. Inflate via `DecompressionStream('deflate')` in the browser, `zlib` in Node.

- [ ] **Step 1:** Write and run the fixture script. Expected: 5 files, each ≤ 64 × 32.
- [ ] **Step 2: Write the failing tests:** `rgbe reads known pixels` (within 1 %), `exr none / zip / zips / piz read known pixels` (within half-float precision), `exr unsupported compression names it`, `exr-big-rows`: a synthetic 8192 × 16 EXR (made in the test) read with `maxW: 4096` gives `w === 4096` and never allocates a full-size float array (assert via a counting allocator hook `TGHdr._alloc`).
- [ ] **Step 3:** Run `node --test _test/hdrimage.test.js`. Expected: FAIL.
- [ ] **Step 4:** Implement. PIZ: wavelet + Huffman from the OpenEXR spec; if it exceeds ~300 lines, ship without PIZ and make the test assert the clear error instead (record the choice in the commit message).
- [ ] **Step 5:** Run. Expected: PASS. Script tag, check, commit.

### Task 3: GPU world — environment cube, roughness mips, irradiance

**Files:**
- Modify: `render3d.js` (GPU part: `TGRender.gpu(gl)` sets up once per context)
- Modify: `_test/regress/rig.js` (+ scene `rendered-world`), `_test/regress/ui.js` (SCENES + SwiftShader list)

**Interfaces:**
- Consumes: `cleanWorld`, `worldAt` maths (ported to GLSL as `R3_WORLD_GLSL`), `TGHdr` output.
- Produces: `TGRender.envFor(gl, world, hdriPixels | null) -> { cube: WebGLTexture (RGBA16F, 256², 6 mips by roughness), sh: Float32Array(27) }`, cached by a signature of the world + HDRI id; rebuilding takes one call (< 2 ms on the user's card).

- [ ] **Step 1: Failing scene `rendered-world`:** draws `envFor` for `WORLDS.dark` into a debug equirect and reads pixels; asserts the bottom row is black (< 1/255), the blue strip's place is blue, and mip 5 (roughest) is a smooth average (neighbour pixel difference < 4/255).
- [ ] **Step 2:** Run `node _test/regress/ui.js rendered-world`. Expected: FAIL.
- [ ] **Step 3:** Implement: world drawn into a cube face by face; GGX importance-sampled pre-filter per mip (64 samples, roughness = mip / 5); SH9 irradiance projected on the GPU by a 16 × 16 reduction.
- [ ] **Step 4:** Run. Expected: PASS. Check, commit.

### Task 4: Deferred Rendered pipeline in gl3d (G-buffer, lights, shadows, tone)

**Files:**
- Modify: `render3d.js` (`TGRender.frame`), `gl3d.js` (`render` branches to it), `app-frame3d.js` (`f3dClean`: `look` may be `'rendered'`; `world`, `render` kept via `cleanWorld` / `cleanRender`), `app-frame3d-edit.js` (`f3dShadingItems`, `f3dLook`: Rendered; Z pie order Wireframe, Solid, Material Preview, Rendered)
- Test: `_test/regress/rig.js` scenes `rendered`, `rendered-context-lost`, `rendered-old-project`

**Interfaces:**
- Consumes: `envFor`, `brdfLut`, gl3d's `gpuMesh`, `gpuTex`, `modelMatrix`, `SHADOW_GLSL`, `shadowPasses`.
- Produces: `TGRender.frame(G, scene, cam, w, h, opts) -> canvas` where `G` is gl3d's `{ gl, cv, meshes, … }` plus `G.r3` (TGRender's own programs / targets); opts as `TGGL3D.render`'s plus `{ moving: bool, sample: int, ids: Map<objectId, int> | null }`. Targets: `RGBA16F` colour, normal+rough (`RGBA16F`), base+metal (`RGBA8`), emission (`RGBA16F`), id (`R32UI`), depth (`DEPTH_COMPONENT32F`).

- [ ] **Step 1: Failing scenes:** `rendered` — a frame with a chrome sphere (metal 1, rough 0.08) and a red emissive cube under `WORLDS.dark`: switching to Rendered changes the picture; the sphere's lower half is near black, a blue highlight exists on its left; Solid and Material Preview hashes equal those before the switch. `rendered-context-lost` — `WEBGL_lose_context.loseContext()` then `restoreContext()` between two paints: no exception logged, second paint not blank. `rendered-old-project` — `projects/` sample with `scene.look: 'material'` loads, draws and re-saves byte-identical.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement the G-buffer pass (same material inputs as gl3d's main shader), the lighting pass (world by split-sum + SH, sun with gl3d's soft shadow, panels as LTC rectangles: the LTC table from Heitz et al.'s published fit, generated into `render3d.js` as a 64² half-float table by a Node tool `_test/tools/make-ltc.js`), AgX tone map, overlays on top. One sample, no post passes yet.
- [ ] **Step 4:** Run. Expected: PASS; gallery unchanged. Check, commit.

### Task 5: EEVEE's post passes — Screen-Trace, Fast GI, AO, bloom, DOF, thin film, dispersion, transparency

**Files:**
- Modify: `render3d.js`
- Test: rig scenes `rendered-reflect`, `rendered-glow`, `rendered-film`

**Interfaces:**
- Consumes: Task 4 targets; `cleanRender` settings.
- Produces: `opts.history` (the previous lit frame, reprojected) read by Screen-Trace; per-object `o.film = { nm: 0..2000, ior }`, `o.dispersion: 0..1` cleaned in `f3dClean`.

- [ ] **Step 1: Failing scenes:** `rendered-reflect` — two chrome cubes side by side under `WORLDS.dark`: the inner face of the left cube shows the right cube (mean colour of a strip on it differs from the same strip with the right cube hidden by > 8/255); with `rt.on = false` it does not. `rendered-glow` — the red emissive cube with bloom on spills red ≥ 4 px past its edge; bloom off: none. `rendered-film` — a chrome sphere with `film.nm = 500` has a hue spread across its rim > 60°; `nm = 0` equal to plain chrome.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement as EEVEE: Hi-Z pyramid; Screen-Trace for rough ≤ `rt.maxRough` (rays from GGX VNDF, previous frame's lit colour reprojected, miss → env cube), Fast GI (horizon scan, also the AO term) above it; bloom (EEVEE legacy: threshold/knee, 13-tap down/up chain on HDR); DOF (scatter-free gather, CoC from `fstop`, focus = auto: depth under the frame's centre); thin film (Airy interference in the BSDF's Fresnel, 3-wavelength); dispersion (per-channel IOR, see-through objects only); see-through objects forward after the deferred pass, farthest first.
- [ ] **Step 4:** Run. Expected: PASS. Check, commit.

### Task 6: Progressive settling, moving mode, cache, exports, speed

**Files:**
- Modify: `render3d.js` (accumulation), `app-frame3d.js` (`f3dImage`: keeps the settled picture; asks for frames while short), `app-mode3d.js` (same for the 3D mode), `app-frame3d-edit.js` (drags / orbit set moving), `_test/tools/perf.js` (scenario `rendered`)
- Test: rig scenes `rendered-settle`, `rendered-export-huge`

**Interfaces:**
- Produces: `TGRender.settle(key) -> { sample, done }` per frame key (layer id + size + scene signature); `r3Moving(on)` in app-frame3d.js marks moving for 150 ms after the last input; exports call `TGGL3D.render(..., { exportFull: true })` which loops all samples.

- [ ] **Step 1: Failing scenes:** `rendered-settle` — after a change, sample count rises 1 → 16 over successive animation frames, each frame's `render` call < 30 ms in SwiftShader at 512² (budget), and the settled export's pixels equal the settled screen (max diff ≤ 2/255). `rendered-export-huge` — export of a frame 20 000 × 12 000: non-blank, made in tiles of the card's max render size, no exception.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement: jitter (Halton 2,3), per-sample rotation of Screen-Trace / AO / soft-shadow noise, float accumulation target; moving = 1 sample, Screen-Trace and AO at half size; `f3dImage` keeps the settled canvas, re-requests a paint while `!done`; exports tile at `MAX_RENDERBUFFER_SIZE`.
- [ ] **Step 4:** Add `rendered` to `perf.js`: the vortex scene (Task 10's builder; until then a 78-cube stand-in) at 1920 × 1080, orbit 60 frames moving, then time to settle. Run `node _test/tools/perf.js rendered`. Expected on the user's NVIDIA card: moving frame median ≤ 8 ms, settle ≤ 0.5 s. Record numbers in the commit message.
- [ ] **Step 5:** Run scenes. Expected: PASS. Check, commit.

### Task 7: Properties — World, Render, material presets, HDRI drop

**Files:**
- Create: `app-render3d.js` (a frame plugin: `props(l, kit)` sections **World** and **Render**; also exported builders `r3WorldRows(world, touch, redo)` and `r3RenderRows(render, …)` reused by Task 9)
- Modify: `app-frame3d-props.js` (Object section: Thin film nm / IOR, Dispersion; preset chips Chrome, Dark chrome, Silver, Gold, Neon, Glossy plastic — values in the spec §3), `app-frame3d-edit.js` (drop of `.hdr` / `.exr` onto a frame sets its world HDRI), `index.html`
- Test: rig scene `rendered-props`

**Interfaces:**
- Consumes: `cleanWorld`, `cleanRender`, `TGHdr.read`, media store (`putMedia` as pictures do).
- Produces: `r3WorldRows(world, touch, redo) -> HTMLElement[]`, `r3RenderRows(render, touch, redo) -> HTMLElement[]`, `r3SetHdri(world, file) -> Promise<void>` (stores bytes as a media record `hdri:<id>`, toasts the error message on failure).

- [ ] **Step 1: Failing scene `rendered-props`:** World preset menu switches to Dark studio (scene.world.preset changes, one undo step); *Add panel* adds one, its colour field recolours the reflection; dropping `fixtures/hdr/zip.exr` sets `world.hdri.id` and the project round-trips it; dropping a PXR24 EXR toasts "EXR compression PXR24 is not supported"; Chrome chip sets metal 1 / rough 0.08 / colour `#0a0a0d`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement with Properties' own `pSlider` / `pRow` / `pToggle` / `pColor` controls (as `volRows`); every edit live (`fxRev++`-style redraw), one checkpoint per gesture.
- [ ] **Step 4:** Run. Expected: PASS. Check, commit.

## Part B — chrome lettering

### Task 8: Volume settings for Rendered

**Files:**
- Modify: `volume.js` (`clean`: `render: 'rendered' | absent`, `surface: 'chrome'|'darkchrome'|'silver'|'gold'|'neon'|'plastic'|'paint'`), `app-volume.js` (`volRows`: a **Rendered** switch first, surface chips under it; Shine hidden while on; light angle/height labelled as the sun)
- Test: `_test/volume.test.js` (add), rig scene `volume-old`

**Interfaces:**
- Produces: `TGVolume.clean(v).render`, `.surface`; `VOL_SURFACES` (app-volume.js) = name → `{ color, metal, rough, emissive?, useFace }` (`paint` keeps the layer's own pixels as base colour).

- [ ] **Step 1: Failing tests:** `clean keeps render and surface; drops unknowns`; scene `volume-old`: a project with an old Volume layer draws pixel-identical to its stored hash and re-saves byte-identical.
- [ ] **Step 2–4:** run (FAIL), implement, run (PASS). Check, commit.

### Task 9: The shared scene for Rendered Volumes (`RVS`)

**Files:**
- Create: `app-volrender.js`
- Modify: `app-volume.js` (`volPass`: when `v.render === 'rendered'`, ask `rvPixels(l, s, data, w, h, k)` instead of `TGVolume.render`), `app-fx.js` (`typefaceFxPaint`: each run registers as one group), `app-canvas.js` / `app-design.js` (`draw()`: `rvBegin()` before layers are painted, `rvEnd()` after), `app.js` (`font.design.world` through `cleanWorld`, saved)
- Test: rig scenes `volrender`, `volrender-undo`, `volrender-type`

**Interfaces:**
- Consumes: `TGRender.frame` with `opts.ids`; `TGRender.settle`; `r3WorldRows` (Properties › World for `font.design.world`, shown when the current layer has a Rendered Volume).
- Produces: `rvBegin()`; `rvPixels(l, s, data, w, h, k) -> { canvas, ox, oy, k }` (same shape `TGVolume.render` returns, so the stack is unchanged); `rvEnd()` (if the scene changed: renders the shared frame once — objects from every registered pass, placed by their layer box and view — then fills each pass's result from the id target; if short of samples, requests the next paint). Exports: `rvExport(scale)` renders the whole design's Rendered Volumes at export size with all samples.
- Order note: a paint first collects (`rvPixels` returns last settled pixels or, for a new object, a one-sample render of the shared scene made at once), so layer order and the stack are untouched.

- [ ] **Step 1: Failing scenes:** `volrender` — two text layers "A" and "B", Rendered chrome, side by side under Dark studio: a strip of A's right bevel differs (> 8/255) from the same strip with B hidden (A reflects B); a Drop Shadow on A still follows A only. `volrender-undo` — while settling, delete B, then undo: no pixels of B remain on A after the delete; after undo A reflects B again. `volrender-type` — typeface Volume Rendered, the Lettering word "AB": A reflects B; the preview strip settles at 4 samples.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Camera: the design's view as an orthographic camera looking down −Z; each object at its layer's place, its Volume turn and perspective applied as the object's own transform (perspective per object as the Volume's `persp` today). World fixed to the screen.
- [ ] **Step 4:** Run, plus `volume`, `volume-type`, `volume-gizmo`, `gallery`. Expected: PASS. Check, commit.

## Part C — chrome vortex

### Task 10: `vortex.js` — blade and sigil geometry

**Files:**
- Create: `vortex.js` (`TGVortex`, Node + browser; uses `TGMesh3D.extrude`)
- Test: `_test/vortex.test.js`

**Interfaces:**
- Produces: `TGVortex.DEF` (the spec's defaults: seed 7, count 78, length [3, 6.5], width [0.28, 0.58], curl [0.7, 1.5], thorns [1, 4], rib true, spread [1.6, 4.8], height [-2.2, 1.6], sigil true); `TGVortex.clean(v)`; `TGVortex.crescent(L, W, bend, bias, n = 48, inset = 0) -> [[x,y], …]` (width `W·sin(π t^0.72)^0.85`, as the study); `TGVortex.build(v) -> [{ key: 'b12'|'b12.rib'|'b12.t0'|'sigil.ring0'…, mesh: { pos, nrm, idx }, pos, rot, scale, mat: 'chrome'|'rib'|'neon' }]` deterministic per seed, keys stable per blade index.

- [ ] **Step 1: Failing tests:** `same seed same pieces` (deep-equal); `crescent is pointed at both ends` (width at t = 0 and t = 1 < 1e-3, max near t ≈ 0.38); `count and keys` (78 blades → keys `b0..b77`, each with `.rib`); `sigil tubes are closed rings` (ring meshes watertight: every edge shared by two triangles); `extrude depth` (a blade's z extent ≈ 2 × 0.22 W).
- [ ] **Step 2–4:** run (FAIL), implement, run (PASS). Script tag, check, commit.

### Task 11: `app-vortex.js` — the plugin

**Files:**
- Create: `app-vortex.js`
- Modify: `app-ui.js` (File › New chrome vortex), `index.html`
- Test: rig scene `vortex`

**Interfaces:**
- Consumes: `TGVortex.build`, `newFrame3d`, `F3D_PLUGINS` hooks (`clean`, `menu`, `props`), `TGRender.WORLDS.dark`.
- Produces: `vxNew()`; plugin `clean(raw, out)`: keeps `scene.vortex = { …settings, edits: { [key]: { pos?, rot?, scale?, mat?, color?, deleted? } } }` and **drops tagged objects** (`o.vortex` key) from what is saved; `vxRebuild(scene)` on load / Regenerate: objects from `build` with `edits` applied; object moves / material changes on a tagged object write into `edits[key]`; `vxDetach(l)` bakes them into plain mesh objects and deletes `scene.vortex`.

- [ ] **Step 1: Failing scene `vortex`:** File › New chrome vortex makes a frame with `look 'rendered'`, world `dark`, 78 blades; saved JSON has no blade meshes (size < 20 kB); move blade `b3` and recolour `b5`, save, reload: both edits there; Regenerate with seed 8 keeps `b3`'s edit; a user-added cube survives Regenerate; Detach then save: meshes saved, `scene.vortex` gone; each step one undo step.
- [ ] **Step 2–4:** run (FAIL), implement (Properties › Vortex section: seed with a dice button, count, length, width, curl, thorns, rib, spread, height, sigil; edits live with 120 ms debounce so sliders stay smooth), run (PASS). Check, commit.

### Task 12: Look review, tone check, docs

**Files:**
- Create: `_test/rigs/rendered.js` (Node driver over `_test/tools/live.js`: renders the vortex at seed 7 in the app at 1080², writes `passes/rendered/vortex-typegen.png` beside `passes/chrome-vortex/vortex.png` and an EEVEE render)
- Modify: `_test/rigs/chrome-vortex.py` (`--engine eevee` flag → `vortex-eevee.png`), `_test/measure/` new `tone.py` (share of pixels < 4 % luminance, > 90 %, bloom radius, colour saturation of highlights; for the three references in `references/chrome/` and the renders), `CLAUDE.md` (rows for every new file), `_test/CLAUDE.md` (the rig and measure)
- Copy the user's three reference pictures (this conversation's attachments) into `references/chrome/ref1.webp`, `ref2.webp`, `ref3.webp`.

- [ ] **Step 1:** Run `blender -b -P _test/rigs/chrome-vortex.py -- --engine eevee`. Expected: `passes/chrome-vortex/vortex-eevee.png`.
- [ ] **Step 2:** Run `node _test/rigs/rendered.js` then `python _test/measure/tone.py`. Expected: a sheet `passes/rendered/tone.png` and a table; Typegen's shares within ±25 % of the EEVEE render's. List the ten largest visible differences against ref 1 (user's review style) in the commit message.
- [ ] **Step 3:** `node _test/check.js --ui` (all scenes), `node _test/tools/map.js`, commit.

---

## Self-review notes

- Spec coverage: §1 → Tasks 3–6; §2 worlds → 1, 3, 7; §3 choosing → 4, 7; §4 + decisions 2–4 → 8, 9; §5 + decision 5 → 10, 11; §6 checks → every task + 12; decision 1 (DOF, multi-bounce via history) → 5; decision 6 (HDR, HDRI, worlds, AgX looks, dispersion, tone check) → 1, 2, 3, 5, 7, 12.
- Names used across tasks: `TGRender.{WORLDS, cleanWorld, worldAt, agx, brdfLut, cleanRender, envFor, frame, settle, available}`, `TGHdr.read`, `TGVortex.{DEF, clean, crescent, build}`, `r3WorldRows`, `r3RenderRows`, `r3SetHdri`, `rvBegin`, `rvPixels`, `rvEnd`, `rvExport`, `vxNew`, `vxRebuild`, `vxDetach`, `VOL_SURFACES`.
