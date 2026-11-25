# Typegen led by the user's Photoshop files: design (2026-11-24)

## Intent

The user asked to use their Photoshop files as the reference, to arrange the project so it holds all of Typegen's own
features, and to find, add and fix the basic design features Typegen lacks. They picked approach A: one registry for kinds
of layer, then a reader for PSD files, then gaps closed in the order their files need, each measured against the picture
Photoshop stored in the file. "My Photoshop files" was taken to mean their own PSDs and what ships with Photoshop 2026;
they were told so and did not correct it.

**Success:** their own PSDs open in Typegen and look the same, stay editable where Typegen has the feature, and say plainly
where it does not. Nothing Typegen does today gets worse.

## What their files hold (measured 2026-11-24)

137 PSDs, 23.9 GB, median 101 MB, 35 over 250 MB, largest 1.4 GB. 131 have layers (4,672 layer records). All 137 carry a
real merged picture (resource 1057 says so), raw or RLE, so every file can be scored.

| Uses | Files (of 131) | Detail |
|---|---|---|
| Smart objects | 103 | 702; 241 of them, in 39 files, are copies sharing one source; 259 have a custom warp |
| Masks | 92 | 511 |
| Fill layers and shape fills | 90 | 274 solid, 6 gradient, 1 pattern |
| Text | 86 | 901 layers; 104 (37 files) mix styles; all caps 212; boxes 275; 154 fonts by PostScript name |
| Groups | 78 | 520 |
| 16-bit / CMYK | 64 / 29 | one 32-bit |
| Vector shapes | 58 | 822; 751 have a stroke on; rectangles 596, others free paths |
| Clipping | 54 | 197 |
| Layer styles | 45 | Stroke, Bevel, Drop Shadow, Pattern, a few others |
| Smart filters | 27 | Levels, Add Noise, Displace, Hue/Saturation, Gaussian, Box Blur, Perspective Warp |
| Blend modes Typegen lacks | 26 | Linear Burn 27 layers, Vivid Light 10, Dissolve 6, others 1-2 |
| Adjustments | 25 | Curves, Hue/Sat, Brightness, Levels, Invert, Posterize, Threshold: Typegen has all of these |
| Artboards | 18 | 50 |
| Blend If | 2 | 7 layers |

Method: a read-only Python scan of the record headers and descriptors. Some counts are of marker strings in descriptors
(warps, text styles), so treat them as a ranking, not as exact.

## Goals

1. One place that says what each kind of layer is, so a new kind or feature is not patched into ~270 checks
   (`l.kind === …`, in 24+ app files; 58 in `app-design.js`).
2. PSD files open, scored against their stored picture.
3. The gaps their files show, then the basic Photoshop commands Typegen lacks.
4. Layered PSDs saved, that Photoshop opens.
5. The repository in a state where an ordinary commit is safe and the checks pass.

## Non-goals

- 16-bit, 32-bit or CMYK **editing**. Those files open converted to 8-bit RGB (with the file's own colour profile) and
  say so once. Their original bits are not kept.
- Photoshop's cloud and generative tools, Camera Raw, Liquify, Vanishing Point, video timeline, Photoshop 3D,
  scripts/plug-ins, PSB writing.
- Keeping a PSD's unknown blocks so that a file saved back is byte-for-byte the same.
- Blend If editing (2 files): read and drawn only if cheap, otherwise reported.
- Pixel selections, bucket, rasterize, stroke transform: built by other sessions the same day (commits 4f14f39, 8d6a072).

## Anti-goals

- A slower canvas for designs with no PSD in them (check: `_test/tools/perf.js many` and `heavy`, before and after).
- A changed look in any existing project (check: existing UI scenes and the 35 letters stay pixel-exact).
- Copying Adobe code. Names, keys, file format and behaviour only; PSD is read from Adobe's published format document
  and from the files themselves.
- A big move of code between files while other sessions edit them. Same rule as the mode registry: concern by concern,
  each commit leaving behaviour unchanged.
- Brush engines, `brushes.js`, `helpers.js` and locks: not touched.

## Approaches

| | What | Trade-off |
|---|---|---|
| **A (picked)** | Registry, then PSD reader as the measure, then gaps in file order | Slower start; every later step has a number to beat |
| B | Add missing features by list | Faster at first; nothing to measure, PSDs still do not open |
| C | New drawing core in 16-bit / CMYK | True bit depth; puts every custom feature at risk |

Checked on top of the table: 898 of 901 text layers and 697 of 702 smart objects store their finished pixels; 172 of 822
shapes and 88 fill layers do not and have to be drawn; 95 of 131 files have layers running past the document's edge; no
group in any file has styles, fill opacity or clipping of its own, and no layer but a shape has a vector mask; 76
adjustment layers, 30 of them in 9 CMYK files.

## The key decision: stored look, live data

Photoshop stores finished pixels for nearly every layer, including text, shapes and smart objects (warped and filtered).
So an imported layer carries two things:

- **the stored look**: those pixels, as a picture, drawn until the user edits the layer;
- **the live data**: what Photoshop knows about it (text and its styles, path and stroke, the smart object's source).
  It is kept in the media store (`psd:<id>`), and the layer holds only `l.psd = { type, id }`, because the layer's JSON is
  written again for every undo step and autosave. Project files embed it beside the pictures.

A layer opens right on day one even if Typegen cannot edit it yet. Later phases only widen what can become live: no project
has to be imported again. Rules, for every phase:
- Moving, scaling, turning, warping, masks, styles, blend, opacity and adjustments leave `l.psd` in place (its geometry is
  the layer's own, so a conversion later lands where the picture stands). Anything that changes the pixels (retouch, crop,
  eraser, bucket, rasterize, merge) drops it.
- *Make editable* (right-click, and double-click on such a layer) replaces the picture by a live layer when the current
  phase can, after saying what will change (a missing font, an unsupported setting); when it cannot, it says so. One undo
  step.
- Phase 1 can make editable: text with one style, no warp, its font installed (point and box text).

## Phases

This is several projects. Each gets its own plan, and from phase 2 on its own short spec first; each ends committed, with
its checks passing. Phases 0 and 1 are specified here in full; the others are set out far enough to fix scope and order.

### Phase 0: the ground

**Repository.**
- First, the uncommitted work of other sessions (about 20 app and test files against HEAD: `app-text.js`, `app-vision.js`,
  `vision-math.js`, `app-layermods.js`, `app-design.js` …). The registry edits most of these files, so nothing else in
  phase 0 starts before they are committed. Each hunk is traced to its session; a running session commits its own; hunks of
  sessions that have ended are committed as they are, by subject, after `check.js` and their scenes pass, **if the user
  agrees** (asked with this document). Anything failing is left out and reported, and the files it touches wait.
- The shared git index holds old copies: files in HEAD (`app-groups.js`, `adjust.js`, …) are staged as deleted. Once no
  session is mid-commit, refresh it to HEAD without touching the working files (`git read-tree HEAD`), after checking that
  nothing staged exists only there (every staged blob is in HEAD's history or equals the working file); anything that is
  only there is written out first.
- `.merge_file_NvLlda` is `CLAUDE.md` as of commit a92b216 (checked): delete it. Ignore `.claude/worktrees/`.
- Scenes reported failing before this work (`distort`, `menubar`, `relight`, `fxreview`, `a11y`): run each alone, find the
  cause, fix the app or the scene. A scene is only changed when the app is right. Any that cannot be fixed is listed with
  its cause.
- Commits: private index, only this work's hunks (the project's standing rule).

**Picture baseline.** The UI scenes print facts and save screenshots but compare them with nothing; only the 35 letters are
compared. So before the registry: a `gallery` scene (a design holding each kind of layer with each look that applies, masks,
groups, clipping, blends, adjustments, an artboard) and `ui.js gallery --write` / compare, hashing canvas pixels the way
`run.js` does, on the CPU paths (`?regress`). It must be stable over ten runs before it counts.

**Kind registry**, `app-kinds.js`, loaded before `app.js`, the same shape as `app-modes.js`.
- `defineKind(id, hooks)` merges from any file; `kindOf(l)`; `kindHook(name, l, …args)`; `KIND_HOOKS` (each required or with
  a fallback); `kindsCheck()` at boot throws for a required hook a kind lacks; an unknown kind throws.
- Loading never throws: a layer with no kind loads as ink, as today; one with a kind this version does not know is kept as
  it is (kind `unknown`, its JSON untouched, drawn as nothing, named in Layers) and saved back unchanged. Only code that asks
  a hook of a kind that does not exist throws.
- Groups are not a kind. They are in the look registry (`kinds` may name `group`), for mask, blend and opacity.
- Kinds: `ink`, `text`, `media`, `shape`, `wild`, `frame3d`; and `adjust`, which stays data on an ink layer in the file but
  is a kind of its own to `kindOf`, so "a drawing layer that is not an adjustment" needs no second test.
- Hooks, by concern: data (`clean`, `copy`, `defaultName`, `noun`, `icon`), box (`box` yes/no, `bounds`, `hit`, `resize`),
  paint (`paint`, `texture` for warped boxes, `thumb`, `moving`), shape (`outline`, for growth, bake, volume, 3D, bucket),
  look (`fill` colour read/write, which looks apply), editing (`enter` on double-click, `menu` rows, `status`, `handles`),
  output (`svg`, `rasterize` name and rule). The plan fixes the exact list from the sites found.
- Left alone: a check inside a kind's own file, and a check whose question really is "is this a picture file"
  (retouching, picture vision). Target: from ~270 checks to under 90, none of them an `else` that treats an unknown kind as
  another.
- A **look registry** beside it: `defineLook(key, { clean, kinds, carry })` for each layer property now in `cleanLook`
  (colour, blend, fx, mask, userMask, growth, material, relight, plane, behind, …). The lists that copy or keep such
  properties (`RASTER_KEEP` / `RASTER_LIVE`, `lmCarry`, `plainInk`, duplicate, merge) are read from it. This is where
  Typegen's own features hang, and what makes a new one survive rasterize, copy, merge and save without more edits.
- Check: UI scene `kinds` (missing hook, unknown kind, every kind made / drawn / copied / saved / reopened), all existing
  scenes' facts unchanged, `gallery` and the 35 letters pixel-exact.

**Pinned artboards.** `adoptLayers` gives each layer the artboard under the middle of its bounds after every change, which
would take layers off their board in most PSDs. A layer may carry `pin: true`: its `board` then stays until it is moved
on its board so far that it no longer touches it (one that never did stays), the board is deleted, or the user unpins it (the layer menu's *Keep on*). A
group with a pinned layer is on that layer's board. The rest of `adoptLayers` is as today.

**Project file.** Pictures are saved today as base64 inside one JSON string, which fails at a few hundred MB (a string
limit). Projects with more than 50 MB of media save as a container instead: a zip (stored, not deflated) with
`project.json` and the media files. Extension `.typegen`. The old `.typegen.json` still opens, and small projects still
save as it. Written with a streaming writer where the browser offers `showSaveFilePicker`, else as a Blob built from parts.

### Phase 1: open a PSD

**`psd.js` (`TGPsd`)**, no DOM, also run in a worker:
- `open(source)` where source reads byte ranges (`File.slice`), so a 1.4 GB file is never read whole.
- Header, resources (resolution, guides, ICC profile, merged-data flag, global light), layer records, channel pixels (raw, RLE, zip,
  zip with prediction), 8 / 16 / 32-bit, RGB / CMYK / Gray, PSD and PSB, `Lr16` / `Lr32`, group markers, masks
  (pixel, vector, both), clipping, blend, opacity, fill, blend ranges, locks, colour label, artboards, adjustment
  blocks, layer effects (`lfx2` / `lmfx` descriptors), descriptors in general, text (`TySh` + EngineData, `Txt2`),
  vector (`vmsk`, `vsms`, `vscg`, `vstk`, `vogk`), smart objects (`SoLd` / `PlLd`, `lnk2` / `lnk3` / `lnkE`), patterns.
- `toRgba8(channels, depth, mode, profile)`: matrix and table (`A2B`) ICC profiles; without a usable profile, sRGB or the
  plain CMYK formula, and the report says so.
- Unknown blocks are skipped and counted, never an error. A broken file fails with what and where. Sizes and counts from
  the file are checked against the file's length before any allocation.

**`app-psd.js`**, the app side: File › Open, File › Place, and dropping a `.psd` / `.psb`.
- *Open* starts a new design (asks first if the current one has unsaved changes); *Place* and drop add it to the current
  design as one group.
- Document → one artboard of the document's size, or the file's artboards, every layer pinned to its board. 1 PSD pixel = 1 px at 100% (`1 / Z100` unit).
  The document's background is an ordinary bottom layer, locked as in Photoshop.
- Pixels → a lossless picture in the media store (PNG), cropped to the layer's bounds; layers with equal pixels share one.
- Place and drop: one group at the pointer (or view centre), inside it one group per PSD artboard, each cut by a layer mask of
  the document's (artboard's) rectangle, no new artboards; guides not imported.
- Global light angles are resolved into each style at import, so the design's own light is not changed.
- Layers with no stored pixels are drawn at import: solid, gradient (linear, radial, angle, reflected, diamond) and pattern
  fills, and shapes (path with its subpath operations, fill, stroke with alignment and dashes). They keep their live data.
- Groups, clipping, opacity, fill, blend, visibility, lock, names, guides, adjustments, Layer Style → Typegen's own. Masks →
  `userMask`: a pixel mask becomes an `m` op with its density and feather; a vector mask is drawn to pixels first (its
  holes and operations included), and with both, the two are drawn together into one, their density and feather in it.
  What has no counterpart (group styles, per-colour Hue/Saturation, curves on C, M, Y or K) is reported. CMYK files'
  adjustments: composite curves and levels as they are, C / M / Y channels as R / G / B turned over, K left out, and the
  report says it is an approximation.
- Text, shapes, smart objects → a picture layer with the stored look and `l.psd = { type, … }` live data (a look-registry
  property, cleaned on load). Smart objects keep their embedded source in the media store, one per source.
- A blend mode Typegen lacks is kept by name and drawn as the nearest one until phase 4.
- A progress bar with Cancel; decoding in a worker; a cancelled or failed import changes nothing and deletes every record it
  stored.
- Storage: nothing deletes records from `typegen-media` today. Records an import makes are marked `from: 'psd'`; at start-up
  (no undo yet) marked records older than 7 days that neither the project, its autosave nor any snapshot names are deleted.
  Unmarked records are never touched. Sources are copied in (the browser cannot refer to a file by path).
- Fonts: `autoupdate.py`'s list gains each face's PostScript name, so missing fonts can be named and text made editable.
- After import a short report (Help › PSD report, and a toast with the count): what is live, what is a stored picture, what
  differs and why, missing fonts. One undo step.
- Limits: a layer wider or taller than 16,384 px, or over 100 million pixels, is brought down to fit and reported. Memory:
  pictures decode on demand, only those in view.

**The measure**, `_test/measure/psd.js`:
- opens each PSD in the app headless, draws the artboard at 1,024 px on its longest side, and compares with the file's stored
  picture (converted by the same `toRgba8`, composited on white);
- per file: mean difference (0-255, RGB), share of 32 px tiles over 12, layers live / stored / dropped; a ranked list of the
  layers that cause the worst tiles (by hiding layers one at a time in the worst tile);
- writes `passes/psd/score.json`, `score.md` and side-by-side pictures. The list of files is
  `training-data/psd/files.txt` (not versioned: these are private files; nothing from them is committed or sent out).
- default set: 24 files chosen to cover every row of the table above, none over 150 MB; `--all` for every file.
- **Target for phase 1:** every file in the default set opens; mean difference ≤ 3 and ≤ 2% of tiles over 12 for at least
  18 of 24. Files that miss are listed with their cause and the phase that answers it. Each later phase states the score
  it must reach before it starts.
- Unit tests use small PSDs made by a script in the repository (`_test/tools/make-psd.js`), not the user's files.

### Phase 2: smart objects

One source, many copies that follow it: `font.design.sources[id]` (a picture or a nested design). Make from selected layers, double-click
opens the source as its own design with a way back, Replace contents, New via copy, Relink to a file, Export contents,
Rasterize. Any Typegen layer, brush drawings and 3D frames included, can be inside. PSD smart objects become live, with
their transform and warp (`warpCustom` → the 4 × 4 mesh). This is how the mockup files are used: replace the artwork, every
copy updates.

### Phase 3: shapes and fills

Free paths (several subpaths, add / subtract / intersect / exclude), pen tools on them, stroke (width, inside / centre /
outside, dashes, caps, joins), and one fill type for every place that takes a colour: solid, gradient, pattern. Solid,
gradient and pattern fill layers. The gradient tool. PSD shapes and fill layers become live.

### Phase 4: blending

Photoshop's remaining modes (Dissolve, Linear Burn, Darker Colour, Linear Dodge, Lighter Colour, Vivid, Linear and Pin Light,
Hard Mix, Subtract, Divide) in layers, groups, clipping, Layer Style and the bucket; Fill opacity's special behaviour for the
eight modes that have it; Layer Style with several of one effect, pattern overlay and texture from the file, scale of
effects, knockout if the score asks for it. Per-colour ranges in Hue/Saturation and gradient-map stops.

### Phase 5: text

Style per run of letters (font, size, colour, weight, tracking, kerning pairs and metrics / optical, baseline shift, horizontal /
vertical scale, caps and small caps, super / subscript, underline, strikethrough, faux bold / italic, OpenType features);
anti-aliasing is not matched. Paragraph styles per paragraph. A missing font asks for a replacement before text becomes live. Text warp styles. Typegen's Dynamic Text,
Growth and Material keep working on mixed-style text.

### Phase 6: filters

Photoshop's filters as modifiers of the existing Effects stack, which already is a list of live, reorderable effects (so a
smart filter and a Typegen modifier are one thing), and a Filter menu that adds them. First those in the files: Levels,
Hue/Saturation, Add Noise, Gaussian / Box blur, Displace; then Motion, Radial, Surface blur, Unsharp mask, Smart sharpen,
High pass, Median, Minimum / Maximum, Offset, Mosaic, Emboss, Ripple, Twirl, Polar. Each with blend, opacity and a mask.
PSD smart filters become live.

### Phase 7: remaining tools and commands

Image size, Canvas size, Rotate and Flip canvas, Trim; dodge / burn / sponge, blur / sharpen / smudge; partial locks
(transparency, pixels, position); layer colour labels, search, linked layers, layer comps; Fill, Paste in place and Paste
into; adjustments applied straight to a picture by their keys (Ctrl L, M, U, B, Ctrl Shift U); Auto Tone / Contrast / Colour;
Info and colour samplers; Actions (record, play, batch). Keys follow Photoshop where free; Typegen's own keys win a clash,
and the clash is listed. The phase starts by going through `Default Keyboard Shortcuts.kys` (195 entries), the menus and
the tools again and marking each: there, missing, or not for Typegen with a reason.

### Phase 8: save a PSD

Layers with pixels, masks, groups, clipping, opacity, fill, blend, artboards, guides, adjustment layers, Layer Style where
it maps; shapes as vector layers, text as text layers where simple. Typegen's own effects (brushes, growth, materials, 3D,
depth) go in as pixels, under the layer's name. Smart objects with their source. Checked by reading the file back with
`TGPsd`, by `psd-tools` or ImageMagick where installed, and by opening it in the installed Photoshop by hand once.

## What their custom features get

Every Typegen feature keeps its file and its data. Brushes, Growth, Material, Volume, 3D Model, depth, relight, wildstyle,
3D frames, Dynamic Text and the modifiers become entries in the two registries. From phase 2 they can sit inside a smart
object; from phase 6 they mix with filters in one list; all of them work on layers opened from a PSD.

## Constraints

- No build step, classic scripts sharing one scope, root `.js` + `<script>` in load order; workers built from a factory's source.
- Canvas 2D is 8-bit sRGB. WebGL2 may speed screen drawing; exports never depend on it.
- Several sessions share this checkout: check `git status` and running sessions before each task; small commits. A task
  that would touch a file another session is editing waits or goes to other work.
- UI: compact, Photoshop's names and real pixel sizes, no extra hints or badges; frosted-glass cards where a card is needed.
- Headless Edge checks run one at a time.
- `node _test/check.js` passes before each commit; the phase's own scenes and the whole `--ui` run at the end of a phase.

## Calls made here, not by the user

- Stored look + live data; scoring thresholds; the 24-file set; the zip project file at 50 MB; drop = Place.
- Order of phases 2-8 (smart objects first: 103 of 131 files).
- Pinned artboards, live data in the media store, the 7-day cleanup of import records, Place as a masked group, the
  approximation of CMYK adjustments, single-style text editable already in phase 1.
- The work happens in a worktree (branch `psd-led`), merged into `main` at the end of each phase: on 2026-11-24 three other
  sessions were editing the same files in the main folder.
- `adjust` as a kind of its own in the registry only, with no change to saved files.

## Left to the builder

Hook names and signatures, file splits inside a phase, worker layout, zip code, how the report looks, unit-test fixtures.
