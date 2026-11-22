# Depth detection for pictures — design

Date: 2026-11-22. Status: waiting for approval.

## Intent

Give every picture on the design canvas a **depth map** (how near or far each pixel is) that any feature can use, now
and later. The user wants a foundation, not one effect: "I need to be able to do anything long term." So the work is
mainly one shared depth service with a clear API. One first use comes with it, so the foundation is checked in the real
app from day one.

## Goals

- Detect depth for any still picture layer (`kind: 'media'`, `media.type === 'image'`) with one click.
- Keep the result: compute it once per picture file. Store it next to the file, carry it inside saved project files,
  and never compute it again for the same file.
- One API that every later feature reads (masks, text behind a subject, depth-of-field blur, parallax, fog, relighting,
  depth-aware brushes).
- Works in the browser route and in the desktop program, with no build step.
- First use: **Split by depth**. It copies the picture as a new layer above the original and keeps only its near part,
  so text placed between the two layers sits behind the subject.

## Non-goals (for now)

- Depth for videos and animated GIFs: the API takes a frame, so this can come later. The first version handles stills only.
- Depth-of-field, parallax, 3D, relighting: later features built on the same API.
- Metric depth (real metres). The model gives *relative* depth, which is all these effects need.

## Anti-goals

- No server or cloud call per picture. Everything runs on this machine.
- No change to brushes, `brushes.js`, `helpers.js` or brush locks.
- No new tool or mode. The controls go in the existing Picture properties (see memory: one tool, not modes; ultra-compact UI).
- Never block drawing. Detection runs in the background with a progress bar, and can be cancelled.

## Approaches considered

1. **Classical math only** (shape-from-shading, defocus/blur cues, edge and position priors). Instant and tiny, but it is
   unreliable on single photos: depth is often inverted or flat. Too weak to build "anything" on. Rejected.
2. **Local Python server** (`autoupdate.py` endpoint running PyTorch Depth Anything / MiDaS). Best quality and any model
   size, but it needs a multi-GB Python install and doesn't work with the watcher off. Rejected as the default; the
   engine interface below leaves room to add it later as a second backend.
3. **In-browser neural model (chosen)**: **Depth Anything V2 Small** (`onnx-community/depth-anything-v2-small`, Apache-2.0)
   through **transformers.js** (`@huggingface/transformers`, onnxruntime-web). It runs on the graphics card (WebGPU) and
   falls back to the processor (WASM). The model is about 25 MB (q8/fp16), downloaded once. The user handed over the
   how, so this is my call: it is the best quality available with no install and no build step.

The math still has a job: the model works at about 518 px, and an **edge-aware upsample** guided by the picture
(joint bilateral) brings its map up to full size with edges that follow the photo. The masks also use maths: thresholds,
feathering and hole filling.

## Design

### Module: `depth.js` (new root file, before `app.js` in `index.html`)

Engine side, no UI. It exposes `TGDepth`:

- `TGDepth.estimate(source, { onProgress, signal }) → Promise<DepthMap>`. `source` is an image, canvas or ImageBitmap.
  It loads transformers.js on first use with a dynamic `import()` from jsDelivr, pinned to an exact version.
  It picks WebGPU (fp16) when available, otherwise WASM (q8).
- `DepthMap = { w, h, data: Float32Array }`, normalised to 0..1 with **1 = nearest**, at model resolution.
- `TGDepth.upsample(map, guideImage, W, H) → DepthMap`: joint-bilateral upsample (pure JS, unit-testable in Node).
- `TGDepth.mask(map, { near, far, feather, fill }) → Uint8ClampedArray`: depth band → alpha (pure JS, unit-testable).
- Backends sit behind one internal `engine.run(rgba, w, h)`, so a Python or other backend can be added later without touching callers.
- Model cache: transformers.js `env.useCustomCache` with an IndexedDB cache (`typegen-models`). That works in both the
  browser and Electron's `file://`, where the Cache API is unreliable. After the first download it works offline.
- Off under `?regress`. A stub backend (`?depth=stub`, a deterministic gradient) is for tests and UI scenes, so checks
  never download a model.

### App side: `app-media.js` (+ small hooks)

- Storage: depth is kept per **media id** (one picture file → one map, shared by every layer that uses it) in the
  existing `typegen-media` IndexedDB as record `depth:<id>`: `{ w, h, data: Uint16Array }` (16-bit, smaller than float).
- `depthOf(mediaId) → Promise<DepthMap | null>` (memory cache → IndexedDB), `detectDepth(layer)` (runs the model,
  stores the map, announces when it is done).
- Helpers for features: `depthAt(layer, x, y)` (canvas coords → 0..1, honouring the layer's position, size, flip,
  turn and warp) and `depthCanvas(layer, mode)` (`'gray'` view or a mask canvas the size of the picture).
- Project files: `mediaPrepareEmbed` / `mediaEmbed` / `mediaImport` also carry `depth` per media id (a PNG data URL
  holding the 16-bit values as two 8-bit channels), so a project opened elsewhere needs no recompute.
- Layer data: no depth pixels in the layer itself. A layer only names its settings, for example
  `l.depthMask = { near, far, feather }`, which the serializer in `app.js` reads and writes.

### First use: Split by depth

- Properties → picture row: one **Depth** button (icon only, with a tooltip). If there is no map yet, clicking it detects
  one, with progress shown in the button. Once a map exists, the click opens a small popover:
  - **Show depth**: view the layer as its grayscale map (a toggle; the view only, never saved into exports).
  - **Near / Far / Feather** sliders with a live preview of the kept part.
  - **Split**: adds a copy of the layer directly above it with `depthMask` set, named "<name> (near)". It is one undo step.
- Drawing: where a layer has `depthMask`, `drawLayer` (`app-layers.js`) draws it through the mask canvas, cached per
  layer and settings.

### Checks

- Node unit test `_test/depth.test.js`: `upsample` keeps edges (a step image stays a step), `mask` band and feather,
  16-bit pack/unpack round trip, and project embed/import round trip.
- UI scene `depth` in `_test/regress/ui.js` using the stub backend: detect → show → split → save → reopen.
- A manual check on a real photo with the real model in the app (screenshot of the split with text between the layers).
- `node _test/check.js` passes.

## Left to the builder

- Exact transformers.js version, and the q8 vs fp16 file names on the model card.
- Bilateral kernel size and sigmas (aim for under 300 ms on a 4000 px photo; a downscaled guide is fine).
- Popover styling within the existing Properties look (11 px type, tight rows).
- Whether Electron needs any `desktop/main.js` change for WebGPU (it shouldn't; verify with `smoke.js`).
