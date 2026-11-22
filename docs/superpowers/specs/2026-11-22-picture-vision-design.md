# Picture vision: select, cut out, relight, surfaces, erase — design

Date: 2026-11-22. Status: approved.

## Intent

Depth detection (spec `2026-11-22-depth-detection-design.md`) gave every picture a depth map. The user now wants the
rest of the photo toolkit built on it, for **all sorts of designs** (no single use case; general-purpose, commercial use
possible). Five features:

1. **Click to select an object** — click a thing in a photo, get its exact mask.
2. **Background removal** — one click, the main subject cut out.
3. **Normal map and relighting** — light the photo with a new light, and light lettering to match the photo.
4. **Text that lies on surfaces** — click a wall / floor / sign and the text sits on it in true perspective.
5. **Remove what is already there** — paint over (or click) an object or old text and it is filled in as if never there.

The user picked **one shared picture engine** (approach A below). Letter suggestions ("draw a few, get the rest") are
set aside for a separate, later design.

## Goals

- One engine that runs every model, loads each once, keeps its files offline in IndexedDB, reports progress, can be
  cancelled, and has a stub for tests. Depth moves onto it unchanged in behaviour.
- One **layer mask** that every feature writes into, so results combine: select the subject, subtract a depth band, put
  text behind it. Non-destructive and editable later.
- Everything computed once per picture file is stored per media id (as depth is) and carried inside project files.
- Works in the browser route and the desktop program (`file://`), no build step, no server.
- Every model's licence allows commercial use.

## Non-goals (this round)

- Videos and animated GIFs (stills only, as depth).
- Letter suggestions (separate design).
- A paint brush for refining masks. Refining is by clicks (add / remove points, a box) and the mask's grow / feather
  sliders. A refine brush can come later on the same mask.
- Curved surfaces (bottles, cloth). Surfaces are flat planes.
- Automatic finding of existing text (OCR). Erasing old text is done by painting or clicking it.
- Generative fill (diffusion). Erase fills from surroundings only.
- Python / server backend (the engine leaves room for one).

## Anti-goals

- No cloud call per picture; nothing leaves the machine.
- No change to `brushes.js`, `helpers.js` or brush locks.
- No new tool in the toolbar. Features live in the picture's existing controls; the two that need the canvas (picking
  points, painting what to erase) are short on-canvas steps that end with Enter / Esc (see memory: one tool, not modes).
- Never block drawing: heavy inference runs off the main thread or asynchronously, with progress and cancel.
- Never change the original picture file. Erase makes a new file; undo returns the old one.
- No UI clutter: icon buttons with tooltips, 11 px type, tight rows (memory: ultra compact UI).

## Approaches considered

- **A. One shared picture engine (chosen by the user).** Generalise the depth loader into an engine with a small model
  list; every result is stored per picture; every feature outputs the same layer mask (erase outputs a new picture).
  More groundwork first; each later model is small, and features combine.
- **B. One module per feature, copying `depth.js`.** First feature sooner, but five loaders / caches, and masks that do
  not combine. Rejected.
- **C. Heavy models in a local Python server via `autoupdate.py`.** Best quality, but a multi-GB install and only with the
  watcher running. Rejected as default; may be added later as a second backend behind the engine.

## Design

### 1. Engine: `vision.js` (new root file, before `depth.js` in `index.html`)

Exposes `TGVision`. Takes over from `depth.js` everything that is not depth maths: the transformers.js import (pinned,
jsDelivr — currently 3.8.1), the IndexedDB model cache (`typegen-models`, the existing `idbCache`), device choice
(WebGPU → WASM fallback), the progress figure over several files, abort, and the test modes.

- `TGVision.run(task, input, { onProgress, signal })` → Promise. Tasks: `depth`, `selectEmbed`, `selectMask`,
  `cutout`, `erase`.
- A model table, one row per task: model id, licence, dtype per device, approximate download size (shown in the first-use
  tooltip), and a `run` function.
- `TGVision.ready(task)`, `TGVision.backend(task)`.
- Test modes: `?vision=stub` (deterministic outputs per task, no downloads), `?vision=fail`, `?vision=model`. Under
  `?regress` without a flag the models are off. The existing `?depth=` flags keep working (alias).
- `depth.js` keeps its maths (`normalize`, `upsample`, `resize`, `mask`, `pack` …) and its `TGDepth.estimate` becomes a
  thin call to `TGVision.run('depth', …)`. Behaviour, flags and tests unchanged.
- Heavy WASM inference (LaMa especially, and any model on the WASM fallback) runs in a **Web Worker** so the canvas stays
  responsive. WebGPU runs may stay on the main thread (they are async). The worker must work from `file://` in the
  desktop program (e.g. a blob-URL worker importing the pinned library).

Models (licence must allow commercial use; the builder confirms exact repo names and file names on the model cards):

| Task | Model | Licence | Download (approx.) |
|---|---|---|---|
| depth | Depth Anything V2 Small (`onnx-community/depth-anything-v2-small`), as now | Apache-2.0 | 25 MB |
| select | SlimSAM (`Xenova/slimsam-77-uniform`) through transformers.js `SamModel` | Apache-2.0 | ~15 MB |
| cutout | BiRefNet lite (an ONNX export on the Hub) | MIT | ~100 MB (fp16) |
| erase | LaMa (`Carve/LaMa-ONNX`, 512×512 input) through onnxruntime-web | Apache-2.0 | ~200 MB |

Not allowed: RMBG-1.4 / 2.0 (non-commercial). If BiRefNet lite proves too slow on WASM, MODNet (Apache-2.0, ~25 MB,
portraits) is the fallback for the cutout task; that choice is the builder's after measuring.

### 2. Pure maths: `vision-math.js` (new root file, Node-testable, no DOM)

`TGVisionMath`:

- **Masks**: `combine(a, b, op)` (`add` / `subtract` / `intersect`), `grow(mask, w, h, px)` (negative shrinks),
  `feather(mask, w, h, px)`, `fillHoles`, `bbox`.
- **Normals from depth**: `normals(depthFull)` → per-pixel unit normals (smoothed finite differences on the
  edge-aware depth, with a strength factor because depth is relative).
- **Light**: `shadeLambert(normals, light)`; `estimateLight(normals, luminance, mask?)` → a light direction and ambient
  by least squares over Lambertian shading (I ≈ ambient + k·max(0, n·L)), ignoring very dark / very bright pixels.
- **Planes**: `fitPlane(depthFull, x, y)` → grows a region of similar normals around the clicked point, fits
  disparity `d = a·x + b·y + c` robustly (RANSAC then least squares; Depth Anything output is relative inverse depth, in
  which a flat surface is affine in image coordinates) and returns the plane, its region, and a confidence.
  `planeQuad(plane, centre, w, h, focal)` → the four image corners of a w×h rectangle lying on that plane (via the plane's
  vanishing line and an assumed focal length, default ~ the picture's diagonal).

### 3. Layer mask (app side, `app-vision.js`, new app file after `app-depth.js`)

A picture layer may carry `l.mask`:

```
l.mask = {
  parts: [ { kind: 'depth', near, far, feather, op } |
           { kind: 'cutout', op } |
           { kind: 'select', id, points, box, op } ],
  grow: 0, feather: 0, invert: false,
}
```

- Parts are applied in order with their `op` (first part's op is `add`). `select` parts keep their result raster (an
  8-bit alpha, at most 1024 px on the long side) in `typegen-media` as `sel:<id>` and inside project files, plus the
  clicks that made it (so they can be re-edited when the model is at hand). `cutout` reads the stored per-picture cutout
  (`cut:<mediaId>`, computed once per file). `depth` reads the depth map as now.
- The combined mask is cached per layer and settings (like today's `depthMasked`), stretched smoothly to the picture's
  size and applied with `source-in`, so full photo resolution is kept.
- **Old projects**: a layer's `depthMask` loads as `mask.parts = [{ kind: 'depth', … }]`; saving writes `mask`. The
  serializer in `app.js` (`LOOK_KEYS`, the clamp block) learns `mask`. Duplicating a layer copies it.
- `depthSource` in `app-depth.js` is generalised into one `maskSource(l, src, forExport)`; "Show depth map" stays a
  view toggle.

### 4. The picture controls: one button, one popover

The existing **Depth** button in the transform bar (`depthButton`) and the layer menu entry become one **Picture tools**
button (same place, icon + tooltip). Its popover, compact rows:

- **Select object…** — starts the on-canvas picking step (§5).
- **Remove background** — runs cutout (first time: download with progress in the button), then offers the result.
- **Depth…** — today's depth rows (near / far / soft edge, show depth map), now writing a `depth` mask part.
- **Relight…** — §6.
- **Put text on a surface** — §7.
- **Erase…** — §8.
- Mask rows when the layer has a mask: its parts listed (icon, op, delete), **Grow**, **Soft edge**, **Invert**, **Clear**.

Every mask-producing result offers the same three endings, in the popover or the picking step's bar:

- **Mask this layer** (adds the part to `l.mask`).
- **Cut out to new layer** (a copy right above with only that part as its mask, like `depthSplit`; one undo step).
- **Put behind** — cut out to new layer, then move the text / drawing layer that was selected before (or the nearest
  one above) between the picture and the cut-out, so it reads as behind the subject.

### 5. Select object: the picking step

- Starting it computes the picture's SAM embedding (about a second, kept in memory per media id for the session).
- On the canvas: click adds a point, **Alt+click** removes (a minus point), drag draws a box. The mask shows live as a
  tinted overlay with the points drawn as small green / red dots. A slim bar at the top of the canvas shows the three
  endings, **Undo point**, and ✓ / ✕.
- Enter = Mask this layer (the default ending), Esc = cancel. Clicks outside the picture end the step.
- Points are in picture coordinates (honouring position, size, flip, turn; a warped picture falls back to its unwarped
  box, as `depthAt` does).

### 6. Relight

- **Normal map**: `normals()` from the full-size depth, computed when first needed, cached per media id (not stored:
  cheap to remake).
- **Picture light**: `l.relight = { on, type: 'sun' | 'point', angle, height, x, y, strength, colour, ambient }`. The
  picture is drawn multiplied by shading from normals · light (and screen-blended for a lighter-than-photo light). Cached
  per layer + settings at mask resolution and stretched, like masks.
  - **Find light** button: `estimateLight` sets angle / height from the photo itself (the starting point for matching).
  - A point light has a handle on the canvas while the Relight rows are open; drag to move it.
- **Lettering lit by the photo**: text and drawing layers above a picture get, in Effects, **Light from picture**, a
  toggle (`l.lightFrom = true`). *(Builder-check call:)* it is a **live link**, not a copy. At draw time it looks for the
  nearest picture layer below on the same artboard that has a light (set or found). No layer id is stored, so reordering
  just picks the new nearest one. Changing that picture's light redraws the linked layers. It drives:
  - the material's light angle (`material.light`);
  - a new **light height**: `TGMaterial.shade` takes a height in place of its fixed 50°. This is a small change to
    `material.js`, which is allowed; the default stays 50° so existing drawings look the same;
  - the drop shadow's x / y offset, worked out from the angle, keeping the shadow's current distance.

  It lights only what the layer already has. A layer with no material and no shadow shows the toggle disabled, with a
  tooltip saying to add one first. So lettering, its highlights and its shadow agree with the photo.
- Off by default; changing relight never changes the picture file.

### 7. Text on a surface

- **Put text on a surface** (from the picture popover, or a text layer's Transform rows) asks for a click on the picture.
  `fitPlane` finds the flat surface there; its region is flashed as an outline so the user sees what was found.
- The selected text layer (or a new "Text" layer if none is selected) is moved to the click and its existing perspective
  corners (`l.warp`, `warpOf` / `squareToQuad` in `app-design.js`) are set from `planeQuad`, keeping the text's width.
  After that it is ordinary warp: the user can drag corners as now. One undo step.
- Option **Hide behind nearer things** (`l.occlude = { layer: <picture layer id>, plane }`): the text is not drawn where
  the photo is nearer than the plane at that pixel (e.g. a pole in front of the wall), with a small soft edge.
  *(Builder-check call:)* it follows **the picture layer**, not the file. The plane is stored in that picture's own 0..1
  coordinates, so moving or scaling the photo carries the occlusion with it. Moving the text later keeps the original
  plane; clicking *Put text on a surface* again fits a new one. If the picture layer is deleted or hidden, the occlusion
  switches off quietly. Erasing keeps the same layer, so occlusion survives it.
- Low confidence (no flat region found): say so in the status bar and leave the text unchanged.

### 8. Erase

- **Erase…** starts a painting step on the picture: paint over what should go (red overlay), `[` / `]` change the size,
  Alt paints back; or **click an object** to use the select model's mask (grown a little). A bar shows ✓ / ✕; Enter runs it.
- The engine runs LaMa on a crop around the painted area (scaled to 512×512, with margin), and the result is pasted back
  into the full-size picture through the feathered mask, so the rest keeps every original pixel.
- The result is a **new picture file** (new media id, stored like any dropped picture; PNG) and the layer is switched to
  it. One undo step; the old file is kept so undo works.
- *(Builder-check call:)* the old file's stored maps are **copied to the new file**, because erasing changes only the
  painted area and the maps stay nearly right. That means the depth map and the cutout (as `depth:<new>` and `cut:<new>`);
  `select` rasters belong to the layer and need no change. The layer's `l.mask` parts carry on unchanged, so a masked
  layer stays masked, with no model run and no download, and it still opens on a machine without the models. A
  *Detect again* row in the picture popover recomputes depth or cutout for the new pixels when the user wants it. Undo
  switches back to the old media id, whose maps were never touched.

### 9. Storage and project files

- Per media id in `typegen-media`: `depth:<id>` (as now), `cut:<id>` (cutout alpha, 8-bit PNG). Per select part:
  `sel:<id>`. Erased pictures are ordinary media records.
- Project files carry cutouts and select rasters the way they carry depth now (`depthPrepareEmbed` / `depthImport` pattern,
  generalised), so a project opened elsewhere needs no recompute and no model.

### 10. Checks

- `_test/vision-math.test.js`: combine / grow / feather / fillHoles; normals of a synthetic ramp and sphere; `estimateLight`
  recovers a known light from a rendered sphere; `fitPlane` recovers a synthetic plane (with noise and a foreground blob);
  `planeQuad` of a frontal plane is a rectangle.
- `_test/depth.test.js` still passes untouched (depth behaviour unchanged after the move).
- Project round trip: a layer with `mask` (all three part kinds) and an old `depthMask` project both load.
- UI scenes (stub backend) in `_test/regress/ui.js` + `rig.js`: `select` (points → mask → put behind), `cutout`, `relight`
  (find light, point light handle), `surface` (click → warp set), `erase` (paint → new media id → undo). Existing `depth`
  and `depth-fail` scenes keep passing.
- Manual check with the real models on real photos in the app, each feature, with screenshots; and `node desktop/tools/smoke.js`
  for the desktop program (worker + `file://`).
- `node _test/check.js` passes.

### Build order

1. Engine move (`vision.js`), depth on it, all checks green — no visible change.
2. `vision-math.js` + layer mask (`l.mask`, migration from `depthMask`), picture tools popover.
3. Background removal.
4. Select object.
5. Relight (normals, find light, picture light, light from picture for lettering).
6. Text on a surface (plane fit, warp, occlusion).
7. Erase (worker, LaMa, new media file).

Each step ends with its checks and a commit.

## Left to the builder

- Exact model repos, file names and dtypes; confirm each licence on its card.
- Worker structure and how it loads from `file://`.
- Kernel sizes, RANSAC thresholds, normal strength, default focal length — tuned on real photos.
- Overlay colours and the picking bar's exact look, within the existing style.
- Whether BiRefNet lite or MODNet is the cutout default after measuring speed on WASM.
