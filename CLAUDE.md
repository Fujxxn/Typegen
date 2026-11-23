# Typegen — project map

Browser app for drawing lettering with brushes. No build step: `index.html` loads the root `*.js` files directly.
Run: `Typegen.bat` (opens the app + starts `autoupdate.py`), or the `typegen` server in `.claude/launch.json` (port 5173).

## Desktop program

`desktop/` wraps the same root files in an Electron window. Installed copy: `%LOCALAPPDATA%\Programs	ypegen\Typegen.exe` (Start menu + desktop entry); its storage is `%APPDATA%\Typegen`, separate from the browser's. The installed program runs **this working folder live** (`desktop/live-root.json`, written at build time) and falls back to the copy packed into it if the folder is gone, so app edits need no rebuild. Rebuild only after changing `desktop/` itself.

- Run from source: `cd desktop; npm start`. Build installer + portable `.exe` into `desktop/dist/`: `npm run dist` (`-- --frozen` for a build that only runs its packed copy).
- Check (from PowerShell): `node desktop/tools/smoke.js [--exe <Typegen.exe>]` starts it on a throwaway profile, draws, saves, reopens, exports.
- Electron has no `prompt()`; `desktop/preload.js` supplies one. Downloads (`download()` in `app-glyph.js`) become native Save dialogs; file inputs are native Open dialogs already.
- Flags: `--import-browser` (run the browser hand-over again; it replaces the program's stored work), `--root=<folder>`, `--profile=<folder>`, `--no-watcher`, `--ui-scale=<n|system>`.
- The program ignores Windows' display scaling and forces the device scale in `desktop/settings.json` (`{ "uiScale": 1.2 }`, read at every start: change it and restart the program, no rebuild): sizes in `styles.css` are Photoshop's real pixel sizes, drawn 20% larger. `1` gives one CSS px per screen px; `--ui-scale=` overrides the file for one run. In the browser route Windows' display scaling (150% on this machine) still enlarges everything.

## Finding code: use the map, not the big files

`brushes.js` (9.4k lines) is too big to read, and the app is spread over 11 `app*.js` files (300–800 lines each). **Don't read files top to bottom.** Use the code map in `docs/map/` instead:

1. `docs/map/README.md`: every file, plus the section line ranges of each file. Read this first.
2. `docs/map/<file>.md`: every top-level function and table in a file, with its line and the comment above it. Functions over 150 lines (e.g. `sigilShape`, ~1,000) also list their inner helpers and inner markers. Grep these pages by meaning: `grep -ri "thorn\|spike" docs/map/`.
3. `docs/map/registries.md`: brush nodes (`NODE_DEFS`), preset brushes, Cyber sigil styles, TGBrush exports, menu items, key bindings.
4. Then read only the section you need: `sed -n START,ENDp file`, about 50–150 lines. Line numbers are as of the last commit, so confirm them with `grep -n "name" file`.

The map comes from `_test/tools/map.js`. The pre-commit hook (`.githooks/pre-commit`, turned on by `git config core.hooksPath .githooks`) rewrites it on every commit. During a session you can refresh it with `node _test/tools/map.js`. Never hand-edit `docs/map/`. Sections come from marker comments: `/* ---------------- title ---------------- */` for a section and `/* ----- title ----- */` for a sub-section. Add markers freely in the app files. In `brushes.js`, add a landmark to `LANDMARKS` in `map.js` instead, because its bytes are lock-hashed (sections tagged *(map landmark)* come from there).

## Where things live

| Folder | What goes here | Add new things as |
|---|---|---|
| *(root)* | The running app. Every file `index.html` loads stays at root. | new module → root `.js` + a `<script>` tag in `index.html` |
| `desktop/` | The desktop program (Electron shell): `main.js` (window, native Save dialogs, `prompt()`, starts the watcher, browser hand-over), `migrate.html` (the hand-over page), `tools/` (`build.js`, `smoke.js`, `make-icon.js`). It loads the root `index.html` unchanged from `file://`. `node_modules/` and `dist/` are not versioned. | shell-only code; never app features |
| `assets/` | Images the **app itself** loads at runtime (`assets/sigil-ref.png`). | |
| `vendor/` | Third-party libraries: opentype.js; heic-to 1.6.7 (`heic-to.iife.js`, libheif in WebAssembly, LGPL-3, loaded only when a HEIC arrives). | |
| `engines/` | Brush-lock mirror written by `autoupdate.py`. 16-hex `*.js` / `*.data.js` are frozen engine copies: **never edit**. `fork-*.js` are hand-editable forks. | |
| `references/<topic>/` | Reference images a brush/style is matched against. `sigil/` (vine, spire, crescent, sword, needles, ring, marble, snap), `iron/`, `rib/`, `wing/`, `misc/`. | `references/<brush-or-style>/` |
| `passes/<topic>/` | Review-round renders: close-ups, overlays, before/after, score sheets. `passes/renders/` is the default output of the `_test` render scripts and of `_test/savesrv.py` (`POST /save/<name>.png`). | `passes/<brush-or-style>/` |
| `training-data/<topic>/` | Data pipelines + their inputs/outputs: `snap-brain/` (Snap brain weights, tune set, training logs), `ribseeds/` (Ribcage seed extraction), `seeds/` (F-055 outline seeds), `shapes/` (shape-tool fitting: gestures, ref masks), `iron/` (gate trace). | `training-data/<topic>/` |
| `_test/` | Test + harness scripts (Node tests, browser rigs, `regress/`, `tools/`). Scripts only — outputs go to `passes/`, data to `training-data/`. Its own `CLAUDE.md` sorts every script by kind. | |
| `projects/` | Saved `.typegen.json` / sample project files. | |
| `docs/` | `map/` (generated code map, start here), `superpowers/` specs & plans, `handoff/`, `logs/` (brush-match log, reorg move log). | |
| `backups/` | Pre-change copies `<file>.pre-<task>-<date>.<ext>` and snapshot folders `pre-<feature>-<date>/`. | |

## The app files (root)

| File | Lines | Role |
|---|---|---|
| `brushes.js` | ~9.4k | All brush/style engines (`TGBrush` factory). Sections: `grep -n "^/\* -------" brushes.js` |
| `app.js` | ~650 | The app, part 1: state, history & persistence (`serialize` / `deserialize`, the `brushVersion` loader), geometry, change notifications. Its header explains the split |
| `app-canvas.js` | ~300 | glyph overview panel, editor canvas, `draw()` |
| `app-pointer.js` | ~680 | pointer tools: pen, thickness, magnetic tracing, Snap brain, `finishStroke`, canvas pointer down / move |
| `app-finish.js` | ~650 | what a stroke becomes when let go (circuit / iron / wing), Shape / Sweep & fill / Paint tools, `endDrag`, zoom |
| `app-glyph.js` | ~230 | glyph actions, preview strip, export |
| `app-ui.js` | ~780 | toolbar, popup, menu bar (`menuItems`), panels, project files, font import, keyboard |
| `app-panels.js` | ~760 | circuit / ironwork / wing panels, brush status strip, how-to thumbnails |
| `app-prefs.js` | ~280 | brush locks UI, Edit › Preferences, node editor + processor wiring |
| `app-lettering.js` | ~530 | lettering mode |
| `app-hud.js` | ~770 | switchers: wing tooltips, hold Tab / Shift+Tab, hold B brush picker |
| `app-commands.js` | ~230 | command palette (Ctrl P), tool pie (hold `` ` ``, flick to pick), Shift \ maximize, keys scoped by pointer (Ctrl D, Del over Layers), glyph tile menu. Check: `node _test/regress/ui.js reach` |
| `app-fonts.js` | ~190 | installed fonts for text layers: the list (from the watcher's `GET /fonts`, re-read every second, so a newly installed font shows without a restart; `queryLocalFonts()` when the watcher is off), faces loaded from their bytes, the searchable font menu (`fontPicker`). A layer names one as `family: 'sys:<Family>'` + optional `style`. Checks: `?regress` turns it off, `?fontsrv=<port>` points it at a test copy of the endpoint |
| `app-text.js` | ~420 | text layers: point text, paragraph boxes (justify, indents, paragraph spacing, hyphenation, hanging punctuation, vertical align, overflow mark), Dynamic Text (`fit` = Block, `shape` = circle / arch / bow / wave / spiral / stair, and `warp`: letters stretched to fill an outline, `textWarpLayout`), typing on the canvas, the text options bar. Controls are in Properties › Type (`sectionRows` in `app-layers.js`). Check: `node _test/regress/ui.js textbox` |
| `app-depth.js` | ~190 | depth for still pictures: one map per picture file (`DEPTH`, IndexedDB `typegen-media` key `depth:<id>`, carried in project files), read by any feature through `depthOf` / `depthFull` / `depthAt` / `depthSource`; a layer's `depthMask = { near, far, feather }` is applied inside `mediaFrame`; `depthSplit` (Split by depth). Controls: Properties › Depth (`sectionRows` in `app-layers.js`). Checks: `node _test/regress/ui.js depth` and `depth-fail` |
| `app-transform.js` | ~230 | transform modes for pictures and text boxes (Move tool), only after Ctrl T (`tfActive` / `boxHandles`: before it a selection shows its outline and size and just moves; a text box keeps its frame handles under the Text tool or while typed in; Enter applies, Esc undoes back to Ctrl T, `tfEnd`): Free transform by modifiers (corner proportional, Shift free, Alt from centre; side one way; Ctrl corner distort, Ctrl Alt perspective, Ctrl side skew; just outside a corner turns), and modes picked by Ctrl T or right-click › Transform (Rotate, Skew, Distort, Perspective, Warp). Warp is a 4 × 4 Bézier grid saved as `l.mesh` (32 offsets in box fractions), drawn through `paintWarped`. On text, Free / Rotate / Skew stay live; Distort, Perspective, Warp (and Ctrl corner gestures) ask to rasterize it first (`rasterThen` / `rasterizeText`: a picture layer in its place, same look). Ctrl T again steps through the modes. Hovering a handle for 250 ms shows a frosted-glass shortcut card (`.tf-hint`), its row lit by the held keys. A round turn icon sits out from the top-right corner (`drawRotBadges`, `ROT_BADGE.corner`). The size / angle pill (`drawSelLabel`, app-design.js) sits under the outline at rest and rides beside the pointer while dragging, kept in view. Checks: `node _test/regress/ui.js tfmodes`, `tfhint`, `tflabel`, `tftext` |
| `app-svg.js` | ~185 | SVG export in every mode (File › Export SVG, the Export button's menu, right-click on the canvas or an artboard): ink as vector paths (outline, shadow as `feDropShadow`, opacity, blend, clipping as a `clipPath`, artboard cuts); text, pictures and ink with a material or adjustments go in as PNG `<image>`s cropped to their pixels. Lettering: the word; font mode: the preview text or one glyph. *Copy as SVG* (canvas and layer menus, `copySVG`) puts one layer (with its clip group) or the drawing on the clipboard for pasting into Illustrator / Figma |
| `app-seethru.js` | ~130 | see-through background removal (glass, plastic, film): the glass icon on a picture's options bar or *Remove backdrop (see-through)* in its right-click menus makes a new picture layer above (original hidden), with Solid / Tolerance sliders. The result keeps `l.seeThru = { src, tol, solid }` (saved), so its sliders work again later from the original picture. The work runs in a worker built from `TGSeeThruFactory`'s source (pixels read, result and PNG made there with OffscreenCanvas): ~0.8 s for a 12 MP photo, the page stays live. Maths in `seethru.js` |
| `app-vision.js` | ~1.1k | picture vision: one layer mask per picture (`l.mask = { parts, grow, feather, invert }`; parts `depth` / `cutout` / `select`, `MASK_PART_KINDS`), the Picture tools button and menu (`picButton`, `picMenu`, rows via `picAddRow`), the three endings (`maskEnding`: mask / cut out / put text behind), Remove background (`CUT`, `cut:<id>`), Select object (picking step `SEL`, `sel:<id>`), Relight (`l.relight`, Light from picture `l.lightFrom`), Put text on a surface (`surfacePlace`, `l.occlude`), Erase (`ERASE`, LaMa, a new picture file), Detect again; project-file embedding of cutouts and selections. Checks: `node _test/regress/ui.js mask,cutout,cutout-fail,select,relight,surface,surface-curved,erase` |
| `app-guides.js` | ~330 | guides, snapping and layout grids in design mode: guides dragged out of the rulers (`font.design.guides`, saved), moved / deleted with Move, right-click to type a place; snapping of strokes, pen points, line ends, pictures, text and artboards to guides, layouts, artboard and layer edges (and the grid with View › Snap to grid; Alt: off); an artboard's layout grid (`board.layout`, View › Layout grid…); *Extract layout grid* on a picture: Tesseract.js text recognition (pinned, jsDelivr; off under `?regress` unless `?ocr=on`) + `layout-grid.js`, mapped onto the picture, an artboard or a new one as guides, layout grid and text boxes. Keys: Ctrl ; / Ctrl Alt ; / Ctrl Shift ; |
| `app-growth.js` | ~400 | Growth on ink and text layers and the lettering word: parts grown from the shape's skeleton (`growth.js`) join the layer's shape in paint, outline, shadow, bounds and the material mask (`growResult`, `growFill`, `growOpsPx`; cached by shape content, rendered 80 ms after a change, never mid-drag). The Processor's Growth settings (`growthSettings`, looks `GROW_LOOKS`, parts `GROW_PARTS`), Bake (`growBake`: parts become `l.paths` with a `grow` tag that keeps them ink and keeps their shading; text bakes to a drawing layer above), the word's growth (`pieceGrowth`, `growBakePiece`, rows in the Material window via `syncMatGrowth`), SVG's hidden group of grown paths (`growSvgGroup`). Checks: `node _test/regress/ui.js growth,growth-ui,growth-bake,growth-letter`; look review `growth-look,growth-look-gel --shots` |
| `app-fx.js` | ~520 | Layer Style (Photoshop's fx): drawing a layer through its styles (`fxPaint`, cache keyed by content, styles and zoom; element styles, then layer styles, a clip group's base over the whole group; a plain shadow + flat outside stroke keep the old canvas path), the window (`openFx` / `closeFx`, `#fxDlg`: Styles, Typegen's own effects from `PROC_ITEMS`, the Brush group = the Processor; OK one undo step, Cancel restores, Preview), keys (tap F: what is under the pointer, `fxTargetAt`; Shift F its layer; Shift N the Brush group), typeface styles (`font.fx`, `typefaceFxPaint`: editor, preview strip, Lettering, text in family `'own'`), export room (`fxReachAll`). Speed: while a value field is dragged, its draws wait for the next frame (`drawDefer`) and a layer's styles are worked out on fewer pixels (`fxLive`, fitted to ~20 ms a paint), full size on release; each pass's result is kept per layer (`FX_CHAIN`), so a change to one modifier redoes only it and those after it. Data: `l.fx = { element, layer }`, `font.fx`, `font.design.light`, `l.fill`. Checks: `node _test/regress/ui.js fxold,fxdraw,fxgpu,fxwin,fxkeys,fxtype,fxsvg` |
| `app-stack.js` | ~300 | the modifier stack (Blender's), Properties › Effects: cards first applied at the top (Typegen's own effects and the Layer Style window's styles first, fixed, edited in that window; then `l.fx.stack`: any Layer Style effect, Colour & blur, Material or Growth, any number of times, each drawn over the result above it, one renderer pass each via `fxLists`; Typegen's own effects keep their settings under a / m / g, cleaned by `cleanStackList` in app.js and drawn by `stkLookPass`, Material and Growth kept by what they were given); a big Material on screen is shaded in a worker built from `TGMaterialFactory`, a quick one shown meanwhile (`stkMatLater`; off under `?regress` unless `?matworker=on`)). *Add modifier* opens a wide menu, one column per kind with an icon per effect (Blender's), searchable; a card's name opens its controls beside Properties (Esc, a click elsewhere, the card again or × closes it); drag the grip or Alt ↑/↓ to reorder, right-click to duplicate / move / remove. The Layer Style window is unchanged. Check: `node _test/regress/ui.js stack` |
| `app-shapes.js` | ~430 | shape layers (`kind: 'shape'`, a box layer: `l.shape = { n, v, hole, notch, tail }`, `l.color`): the Shape layer tool (its own toolbar button, U in design mode: drag a box, Shift square, click: 160 px); four handles with icons on the selected upright shape (`shpHandles`: Corners in rounder / out pointier, Sides left / right, Tail out, Hole out; Shift no stops); a click on a handle opens the panel (`#shpPanel`, frosted glass, styles in `styles.css`): sixteen ready-made shapes (`TGLiveShape.PRESETS`), then a row per setting (Corners, Sides, Edge: wave / zigzag / scallop, Tail, Hole, Notch, Colour), a row's extra choices shown only on the row in focus; paint (`shpPaint`), SVG path (`shpSvgD`). Spec: `docs/superpowers/specs/2026-11-23-shape-layers-design.md`. Check: `node _test/regress/ui.js shapes` |
| `app-essentials.js` | ~320 | everyday essentials: unsaved dot in the title + leave-page warning, Save project as (Ctrl Shift S), Ctrl O / Ctrl Alt N / Ctrl E, export JPEG / WebP, Copy picture (Ctrl Shift C), Print, Full screen (F11), snapshots (Ctrl Alt S, File › Restore snapshot; IndexedDB `typegen-snapshots`, auto backup every 5 min), Edit › History, font mode Go to character (Ctrl G) / Duplicate glyph to / Centre glyph / glyph sheet PNG, Help › Project statistics. Wraps `checkpoint` / `undo` / `redo` / `download` / `toast`; menus splice in `essentialsMenu(name)`. Check: `node _test/regress/ui.js essentials` |
| `app-frame3d.js` | ~410 | 3D frames: a box layer `kind: 'frame3d'` with `scene = { objects, camera, background }` (cleaned by `f3dClean`), File › New 3D frame (`newFrame3d`), drawn through `f3dImage` (cached by scene + size) into the box like a picture, so every box-layer feature works on it. Double-click or Enter works inside it (`f3dEnter` / `f3dLeave`, state `F3D`): an overlay on the frame with the cam3d camera, Shift A add, click / Shift click select, A / Alt A, G R S with X Y Z (twice: local) and typed numbers, Shift D, X / Delete, Ctrl Z / Y, right-click menu. Keys never reach the design while inside. Check: `node _test/regress/ui.js frame3d` |
| `app-frame3d-edit.js` | ~500 | working inside a 3D frame, built from a study of Blender's transform source (own code, no GPL): G / R / S with Shift (fine: 1/10, rotate 1/30), Ctrl (snap: grid step, 5°, 0.1), X Y Z axis (twice: local; the object stays under the pointer along the axis), Shift X Y Z plane, typed numbers with Tab; the N sidebar (Item: location, rotation, scale, dimensions, extrude, material; Scene: background, light, 3D cursor; View; object list); H / Alt H / Shift H; 3D cursor (Shift right-click, Shift C); Z / Shift Z wireframe; Ctrl C / Ctrl V; Shade smooth / flat; Shift A › From layer (a drawing or text layer extruded, `o.src` keeps its outline and depth), Import model (.obj/.mtl, .glb, .gltf), Export .glb. Checks: `node _test/regress/ui.js frame3d,frame3d-tools` |
| `app-wild.js` | ~120 | wildstyle pieces in design mode: a box layer `kind: 'wild'`, `l.wild = { text, seed, palette, off, lean, width, depth, angle }` (`wildClean`), built by `wildstyle.js` and fitted whole into its box (`wildPiece` keeps the piece per layer until its settings change, `wildPaint` vector, `wildImage` for warped boxes, `wildSvg`). File › New wildstyle piece… (`newWildLayer`); its right-click rows (`wildMenu`): Edit word, New variation, Colours, Parts, Lean, Thickness, Block depth / direction, Save wildstyle SVG. Check: `node _test/regress/ui.js wild` |
| `app-boot.js` | ~30 | boot + `window.typegen` (test hook). Always last |
| `a11y.js` | | Accessibility: keyboard reach (F6 parts, `kbdNav(e)`, arrows in a group, focus kept after a redraw), `announce()`, and names / states kept in step by a MutationObserver (`.on` → `aria-pressed`, tooltip → `aria-label`). A new control needs only a `title` and the `on` class. Check: `node _test/regress/ui.js a11y` |
| `nodes-ui.js` | | Node/brush editor UI |
| `locks.js` | | Brush locks (frozen engines, forks) |
| `depth.js` | | `TGDepth`: Depth Anything V2 Small via transformers.js (jsDelivr, pinned; WebGPU, WASM fallback; model files kept in IndexedDB `typegen-models`) and the maths (edge-aware upsample, depth-band mask, 16-bit pack). Off under `?regress`; `?depth=stub` / `fail` / `model` pick a backend. Test: `node --test _test/depth.test.js` |
| `layout-grid.js` | | `TGLayout`: layout lines (columns, rows, margins, baseline) and reading a design picture's grid: backdrop, ink mask, glyph pieces → text lines → paragraph blocks → margins, column count + gutter, row guides, baseline. No DOM. Test: `node --test _test/layout-grid.test.js` |
| `growth.js` | | `TGGrowth`: a mask's skeleton (distance field, thinning, pruned graph of branches and joints, edge loops with normals) and parts grown on it as Typegen vector paths with height profiles: blades, thorns, bones, ribs, rim cord, holes (`grow`, seeded); the looks `PRESETS` (bone, gelBlades) with their `PRESET_MATERIAL`; `outline` (a mask traced to paths, for text Bake). Shading is in `material.js` (`heightWithParts`, creases, `gel`, `bone`, stipple). No DOM. Tests: `node --test _test/growth.test.js _test/material.test.js` |
| `wildstyle.js` | | `TGWild`: wildstyle graffiti pieces from modular parts. `build(text, opts)` runs `PIPELINE` stages (skeleton from `GLYPHS` → blades → flares → slabs → extrude → hatch → cuts → halo → swoosh), each with its own seeded stream and options (`opts.<stage>`, `opts.off`), new ones via `stage(name, fn, { after })`; `paint(piece, palette)` turns it into draw ops through `PASSES` with a palette of roles (`PALETTES`: ink, acid, chrome); `draw(ctx, ops, m)` / `svg(ops)`. No DOM. Test: `node --test _test/wildstyle.test.js`; look: `_test/rigs/wildstyle.html?w=WORD&seed=N` (opens from file://) |
| `liveshape.js` | | `TGLiveShape`: live shape geometry (polygon / star, true-arc rounding on to an oval, wavy / zigzag / scalloped edges, hole, side notch, tail spliced in), ready-made `PRESETS`, the dot's place, names (Pill, Badge burst, Speech bubble, …), stops, `clean`, `svgPath`. No DOM. Test: `node --test _test/liveshape.test.js` |
| `seethru.js` | | `TGSeeThru`: the backdrop of a photo found from its border (robust quadratic fit, flood from the edge, push-pull fill) and each pixel unmixed into colour + cover against it (`I = aF + (1-a)B`, smallest `a`), so glass keeps its see-through-ness. No model, no DOM. Test: `node --test _test/seethru.test.js` |
| `ios-media.js` | | `TGIos`: iPhone files made readable at import (`addMediaFiles`, trace image): HEIC/HEIF → JPEG (PNG if see-through) via `vendor/heic-to.iife.js`; ProRAW DNG → its largest JPEG preview, turned by its orientation; TIFF (plain / PackBits); MOV played as MP4; HEVC video that won't play gets its reason; a Portrait photo's own depth map becomes its depth (`photoDepth` → `depthAdopt` in `app-depth.js`, no model run); .AAE skipped, a Live Photo's .MOV left out beside its photo. Storage and project files keep the converted file. Tests: `node --test _test/ios-media.test.js`, `node _test/regress/ui.js ios`, `ios-depth` |
| `vision.js` | | Picture models in the browser (`TGVision.run(task, input, { onProgress, signal })`): depth (Depth Anything V2 Small), select (SlimSAM), cutout (BiRefNet lite 512), erase (LaMa via onnxruntime-web). transformers.js 3.8.1 / onnxruntime-web 1.22.0 from jsDelivr; model files in IndexedDB `typegen-models`; processor runs go to the runtime's worker. Test flags `?vision=stub[-plane\|-plane-blob\|-sphere]\|fail\|model` (`?depth=` is the old name); under `?regress` with no flag the models are off. Check: `node --test _test/vision.test.js` |
| `vision-math.js` | | Pure maths for pictures (`TGVisionMath`): masks (combine, grow, feather, holes), normals from depth, light estimate, plane fit and `planeQuad`. Check: `node --test _test/vision-math.test.js` |
| `depth.js` | | Depth maps (`TGDepth`): normalise, edge-aware upsample, depth-band mask, 16-bit pack; `estimate` runs through `TGVision`. App side: `app-depth.js` (one map per picture file, `depth:<id>`) |
| `rib-gpu.js` | | Ribcage on the graphics card (WebGL2): fills `ribInk`'s field grid through the engine's `setRibField` hook (wired in `locks.js` `build` / `live`); CPU loop is the fallback. Off with `localStorage['typegen.rib.gpu'] = 'off'` or `?ribgpu=off`; always off under `?regress`. Compare both: `node _test/rigs/ribgpu.js` (PowerShell) |
| `seedlib.js` | | Seed library (`SEED_LIBS`, dealing) |
| `helpers.js` | | Shared helpers (`TGHelpers`, part of the lock hash) |
| `cam3d.js` | | `TGCam3D`: the 3D frame's camera, written from how Blender's viewport behaves (not its code: no GPL). Orbit (turntable, trackball), pan, zoom, Alt snap, numpad views, framing, smooth moves; `attach(el, cam, opts)` puts it on an element, and a window capture router (this file loads first among the UI scripts) keeps a focused frame's keys and wheel away from the design. Test: `node --test _test/cam3d.test.js` (compares with the installed Blender's view matrices when Blender 5.2 is there) |
| `gl3d.js` | | `TGGL3D`: the 3D frame's renderer: shapes at Blender's default sizes (cube, UV sphere, cylinder, cone, torus, plane; Z up), object matrices, picking by ray, bounds, and a WebGL2 drawing (studio light, selection outlines, floor grid while editing). Test: `node --test _test/gl3d.test.js` |
| `mesh3d.js` | | `TGMesh3D`: outlines to solid meshes the way Blender's curve / text objects do: `extrude(rings, { extrude, bevelDepth, bevelResolution, offset })`, `triangulate`, `flattenPaths`. Test: `node --test _test/mesh3d.test.js` (area, volume and vertex count against the installed Blender) |
| `model-io.js` | | `TGModelIO`: `parseOBJ` (+ .mtl), `parseGLB` / `parseGLTF`, `writeGLB`, with Blender's axis conversions (Y up in files, Z up inside). Test: `node --test _test/model-io.test.js` (round trips through the installed Blender) |
| `layerfx.js` | | `TGLayerFx`: the Layer Style styles as data (`DEFAULTS`, `clean`, `fromOld` for old shadow / outline, `ORDER`, `reach`, `isPlain`) and the CPU renderer (`render`: exact distance field, three-box blur, the 16 blend modes, every style). No DOM. Test: `node --test _test/layerfx.test.js` |
| `layerfx-gpu.js` | | `TGLayerFxGpu`: the same job in WebGL2 (jump-flooding distance, same blurs and formulas), `null` whenever it can't (the CPU draws). `?fxgpu=off\|on`, `localStorage['typegen.fx.gpu']`; off under `?regress`. Exports never use it. Check: `node _test/regress/ui.js fxgpu` |
| `processor.js`, `lettering.js`, `material.js` | | Brush processor (the Layer Style window's Brush group: controls made in `api.host`), lettering, material look |
| `shapes-core.js`, `shapetool.js`, `sweepfill.js`, `paintshape.js`, `sweephud.js` | | Shape tool + sweep/paint HUD |
| `outline-seeds.js`, `rib-seeds.js`, `sigil-seeds.js`, `snap-brain-data.js` | | Generated data (one long line each — don't grep-print them; regenerate via `training-data/*`) |
| `styles.css`, `index.html` | | Styles, script order |
| `autoupdate.py` / `autoupdate.js` / `version.js` | | Live reload + lock disk mirror |

## Rules that save time

- **`brushes.js` and `helpers.js` bytes are hashed into brush-lock engine ids.** Any edit (even a comment) makes a new engine id. That is fine for real brush work; don't touch them for cosmetic reasons. Their comments still name old paths (`_test/sigil-refs/…`, `_test/rib-out/…`, `_test/ribseeds/…`) — see the mapping below.
- **Previews and pictures are kept between sessions** in IndexedDB (`typegen-cache`, one record, max 6 MB): the Switcher previews and the hold-B brush pictures, keyed by engine + data id, brush graph, style / variation / growth, guides, Snap brain and a hash of the drawing code, so they never go stale by themselves. New ones are worked out by one queue in idle time (`warmQueue` in `app-hud.js`): after 600 ms without input, 2 s for a job that was slow last time or never ran (Ribcage's picture and Marble's preview take over a second). The node editor's live sample is kept in memory (`sampleInkKept`, `app-prefs.js`). **When you edit by script, not the Edit tool, run `node _test/tools/bump-version.js --changed`** (the hook only sees Edit/Write).
- **The app files share one scope.** `app.js` and `app-*.js` are classic scripts: a top-level `const`/`function` in one is visible in all the others. Code that runs at load can only call functions from its own file or an earlier one. Event handlers can call anything. Boot is in `app-boot.js`, which loads last. A new top-level name must not clash with one in another app file (that's a SyntaxError at load).
- `?v=` tags in `index.html`: a project hook (`.claude/settings.json`, PostToolUse on Edit/Write) bumps the tag of any root `.js`/`.css` that Claude edits. For edits made some other way, run `node _test/tools/bump-version.js --changed`. `node _test/check.js` fails when a changed file still has its old tag.
- `sigil-seeds.js` `refs` still say `_test/sigil-refs/…` (it is lock data); `seedlib.js` remaps that to `references/sigil/` when loading.
- Before a risky edit, copy the file to `backups/<name>.pre-<task>-<date>.<ext>`.
- `.ignore` hides `backups/` and frozen `engines/` copies from search (Grep/Glob/rg). To search them, pass the path explicitly or use `rg --no-ignore`.
- Render scripts that `fetch('/save/…')` need the save server: launch config `typegen-rib` (`_test/savesrv.py`, port 5211).

## Version history (git, local only)

- The repo is local: no remote, no GitHub. Commit label is "Typegen <typegen@localhost>" (repo-local config).
- Commit after each finished piece of work with a short plain note. `backups/`, `passes/`, `training-data/` and `.superpowers/` are not versioned (`.gitignore`), and neither are app-written state files (`version.js`, `engines/token.js`, `engines/locks.json`, `engines/forks-applied.json`).
- Prefer `git diff` / `git restore` over `backups/` copies for undo and review. `backups/` remains for pre-git history.

## Checks

**Start with `node _test/check.js`.** It runs syntax, `?v=` tags, map freshness, the unit tests (without the slow one) and the plug test in about 10 s. `--unit` adds the slow test and Python, `--render` runs the 35-letter regression, `--ui` runs every UI scene, and `--full` runs all of it plus lock routing. Headless Edge checks run one at a time, because two at once can time out.

| Command | What it checks | Time |
|---|---|---|
| `node _test/check.js [--unit\|--render\|--ui\|--full] [-v]` | the tiers above, one summary line per check, exit 1 on failure | 10 s / 3 min / 1 min / 4 min / ~8 min |
| `node --test _test/locks.test.js _test/regress/plug.test.js` | lock logic; app talks to the engine only through the plug | seconds |
| `node --test _test/*.test.js` | all Node unit tests (`sigil-growth` is the slow one) | ~2.5 min |
| `python -W ignore -m unittest _test/test_autoupdate.py` | watcher, endpoint, `--fork`, `--snapshot` | ~10 s |
| `node _test/regress/run.js` | 35 letters, pixel-exact vs `baseline.json` (live code) | ~1 min |
| `node _test/regress/run.js --locks` / `--fork` | lock routing, isolation, forks | ~2 min |
| `node _test/regress/run.js --as-locked [--write]` | the user's REAL locks/forks from `engines/` vs `baseline-locked.json` | ~1 min |
| `node _test/regress/ui.js <scene>` | headless UI scenes (menubar, prefs, nopadlocks, toast, …), screenshots in `_test/regress/ui-shots/` | ~30 s each |
| `node _test/tools/perf.js [ui|switcher|nodeopen|jobs|many] [--profile]` | real-clock timings in headless Edge over DevTools, each scenario three ways (first session, after idle, second session): `ui` startup + every panel's first/second open, `switcher` open / scroll steps, `jobs` each background picture job, `many` a 3000-layer, 150-artboard design (paint, pan, Layers panel, undo), `--profile` adds the functions that took the most time. `--root <dir>` measures another copy, e.g. an old commit | ~1–2 min |
| `node _test/tools/map.js --check` | `docs/map/` matches the code (exit 1 if stale; plain run rewrites it) | <1 s |

## Brush locks: how to change a brush

- Every brush / style is locked to a frozen engine copy (spec: `docs/superpowers/specs/2026-11-20-brush-locks-design.md`). Lock controls live only in Edit › Preferences › Brush locks.
- One-brush change: `python autoupdate.py --fork 'cybersigil|spire'` (quote the key), run `--as-locked --write`, edit the printed `engines/fork-*.js`, run `--as-locked` — only that key's cases may change. Never ask the user to unlock.
- Before editing `brushes.js` itself: `python autoupdate.py --snapshot`. Plain `run.js` tests live code only.
- Never reshape a preset through a `brushVersion` migration in `app.js` (it overwrites locked graphs).

## Recipes: what to touch for common jobs

Anchors are names, not line numbers. Find each one in `docs/map/` or with `grep -n`. Any edit to `brushes.js` or `helpers.js` needs `python autoupdate.py --snapshot` first and a `?v=` bump afterwards (see Brush locks above).

| Job | Touch these, in order | Then check |
|---|---|---|
| **Change how one existing brush or style looks** | Don't touch `brushes.js`. Fork it: `python autoupdate.py --fork '<key>'` and edit the printed `engines/fork-*.js` (see Brush locks) | `run.js --as-locked`: only that key's cases may change |
| **Add a brush node** (one new effect) | `brushes.js`: an entry in `NODE_DEFS`, in the right `/* ----- group ----- */` (`in`/`out` type, `params` built with `num()`/`opt()`, `fn`) → its id in `NODE_MENU` so the Add menu shows it. Thumbnails in `nodes-ui.js` are automatic; add a `THUMB_CTX` entry only if it needs join context | `node --test _test/*.test.js`, `run.js` (unchanged cases must stay pixel-exact) |
| **Add a preset brush** | `defaultBrushes()` in `brushes.js` → for old projects, an **add-only** step in the `brushVersion` block of the app.js project loader (`if (!f.brushes.some(x => x.id === id)) push`; never replace an existing preset) and raise `brushVersion` in the save object (`app: 'typegen'`) → `DEFAULT_IDS` + `BW` in `_test/regress/cases.js` | `run.js --only brush-<id> --write` for the new case only, then `run.js` |
| **Add a Cyber sigil style** | Engine: `SIGIL_STYLES` (+ `sigilWhole` / `parseSigilSty` if it is drawn whole) in `brushes.js`. UI: `SIGIL_STYLE_LIST` (+ `SIGIL_VARIANTS` for variations) in `app-hud.js`. Seeds: an `L(...)` row in `SEED_LIBS`. References: `references/sigil/`. Cases: the "Cyber sigil styles" block in `cases.js` | `run.js`; compare renders with the reference (no code-review agent for brush looks) |
| **Add a seed library / deck** | One `L(brush, style, id, title, …)` row in `SEED_LIBS` (`brushes.js`). `seedlib.js` lists it with no change | open Window › Seed library |
| **Add a menu item** | `menuItems()` in `app-ui.js` (`{ label, kbd, run, checked, disabled }`) | `node _test/regress/ui.js menubar` |
| **Add a keyboard shortcut** | The `keyboard` section of `app-ui.js` (`document.addEventListener('keydown'`). Lettering mode handles its keys first, in `letteringKey` (`app-lettering.js`); the switchers have their own in `app-hud.js`. Add it to the `#help` card in `index.html` and to the menu's `kbd` if it has one. Check `registries.md` › Keyboard for clashes first | try it in the app |
| **Add a Preferences page** | `index.html`: a `data-page` button + `<section class="pf-page" data-page=…>` in `#prefsDlg`. `app-prefs.js`: the Preferences section (`openPrefs`, `PREFS_TIPS`) | `node _test/regress/ui.js prefs` |
| **Add a UI regression scene** | `SCENES` in `_test/regress/ui.js` + a `scene === '<name>'` branch in `_test/regress/rig.js` | `node _test/regress/ui.js <name>` |
| **Add a root module** | new root `.js` + a `<script>` tag in `index.html` in load order (engine before `locks.js`, UI modules before `app.js`; a new app part goes between `app.js` and `app-boot.js`). The map picks it up on the next run | `node _test/tools/map.js` |
| **Add a review render script** | `_test/rigs/<topic>.js` (in-app rig) or `_test/measure/<topic>.js` (compares with a reference). It writes to `passes/<topic>/` via the save server (launch config `typegen-rib`) and never to `_test/` | — |

## Working style

- Small UI changes: build directly and run the relevant checks once at the end; no per-step reviewer. Builder + reviewer is for brush-engine and lock work.
- One session per file at a time; check `git status` before starting.

## Old path → new path (2026-11-20 reorg; full move list in `docs/logs/reorg-2026-11-20.txt`)

Old docs (`docs/logs/`, `docs/superpowers/`) and comments in `brushes.js` / seed data keep the old paths. Read them through this table.

| Old | New |
|---|---|
| `_test/sigil-refs/*.png/webp` | `references/sigil/` |
| `_test/sigil-refs/samples/` | `passes/sigil-samples/` |
| `_test/iron-ref-*`, `_test/rib-ref-*`, `_test/wing-ref-*`, `_test/ref.png` | `references/iron/`, `references/rib/`, `references/wing/`, `references/misc/` |
| `_test/rib-out/` (renders) | `passes/renders/` |
| `_test/rib-out/snap-brain*`, `snap-tune-set.json`, `*.out`, `old-brains/` | `training-data/snap-brain/` |
| `_test/ribseeds/`, `_test/seeds/`, `_test/shapes/` | `training-data/ribseeds/`, `training-data/seeds/`, `training-data/shapes/` |
| `_test/iron-scroll-gate-trace.json` / `.png` | `training-data/iron/` / `passes/iron/` |
| root review PNGs (`snap-*`, `cyber-sigil-*`, `joint-*`, …) | `passes/<topic>/` |
| `Sigil.json`, `*.typegen.json` | `projects/` |
| `handoff/`, `brush-match-log.md` | `docs/handoff/`, `docs/logs/` |
| `_test/<rig>.js` (circuit, iron, wing, ribcage, sigil-styles, snap, fork, demofit, …) | `_test/rigs/` |
| `_test/<x>-closeup.js`, `*-measure.js`, `sigil-recreate.js`, `blade-seeds.js`, `side.py`, `iron_trace.py` | `_test/measure/` |
| `_test/sigil-stress.js`, `ribstress.js`, `snap-finish-stress.js`, `snap-wobble.js` | `_test/stress/` |
| `_test/snap-brain-*.js` | `_test/snap-brain/` |
| `app.js` (one 5.6k-line file) | `app.js` + `app-*.js` (11 files, same code, split by section) |
