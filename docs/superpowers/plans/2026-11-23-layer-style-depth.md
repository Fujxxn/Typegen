# Layer Style: Depth Map and Picture tools — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every picture / depth setting lives in the Layer Style window: a Depth Map category whose header opens Nearest / Farthest / Soft edge, items Relight, Plane Projection, Behind Subject, Light from Picture, and a Picture category; text stays on a surface through edits.

**Architecture:** A new root module `app-depthfx.js` (after `app-vision.js`, before `app-fx.js` in `index.html`) owns the two new behaviours (`l.plane` attachment, `l.behind` cut) and the panes the window shows for them. `app-fx.js` gains two categories built with its existing `cat()` / `row()` helpers and a new `shown.kind`, `'depth'` / `'pic'`. The Picture tools popup (`picMenu`) is retired; its rows become window rows.

**Tech Stack:** Plain browser JS (classic scripts sharing one scope), headless-Edge UI scenes (`_test/regress/rig.js` + `ui.js`), `node --test` for pure maths.

**Spec:** `docs/superpowers/specs/2026-11-23-layer-style-depth-design.md`

## Global Constraints

- Root app files share one scope: no new top-level name may clash with any in another app file (grep before adding).
- Edits through the Edit tool get their `?v=` bumped by the hook; any scripted edit → `node _test/tools/bump-version.js --changed`.
- Never touch `brushes.js` / `helpers.js`.
- Old projects draw the same: `l.warp` + `l._surf`, `l.occlude`, `l.mask`, `l.relight`, `l.lightFrom`, copy-layer setups load and render unchanged; nothing converts silently.
- Window keeps OK = one undo step, Cancel = everything back, Preview.
- UI type 11 px, tight rows, no tags/badges/hints beyond `title` (memory: ultra compact).
- Before each task: `git status` — other sessions commit in this folder (`app-fx.js` was rewritten by 8b1b245; a "Selection tools" session may touch `app-vision.js`'s Select object). Rebase your reading on HEAD.
- Headless Edge checks one at a time.

## Review Focus

- **Text attached to a plane, then retyped longer** → corners recomputed, still on the plane, no NaN warp. (Task 1 scene step)
- **The photo the text is attached to / behind is deleted or hidden** → text draws plain, no throw, attachment kept until saved-and-reloaded without the photo (then dropped on load). (Tasks 1, 2)
- **Depth not detected yet when Depth Map header is clicked** → detection starts with progress in the pane, sliders appear when ready; a failed detection shows its reason, not an empty pane. (Task 3)
- **Behind Subject on text with a Layer Style (drop shadow)** → the cut applies before styles, so the shadow follows the visible letters. (Task 2)
- **Cancel after moving a depth slider** → band and `l.behind` back as they were, no undo step left. (Task 3)

---

### Task 1: Plane Projection keeps a layer attached to its surface

**Files:**
- Create: `app-depthfx.js` (section `/* ---------------- plane projection ---------------- */`)
- Modify: `index.html` (script tag after `app-vision.js`), `app-vision.js` `surfacePlace` (set `l.plane`, accept any box layer), `app-design.js` `paintLayer` (call `planeSync(l)` first), `app-transform.js` (detach on a transform gesture), `app.js` project loader (drop `plane` whose photo is missing)
- Test: `_test/regress/rig.js` new scene `plane`, `_test/regress/ui.js` `SCENES` + `VISION_STUB.plane = 'stub-plane-blob'`

**Interfaces:**
- Produces: `l.plane = { layer: <picture id>, plane: { a, b, c }, occlude: bool }`; `planeSync(l) -> boolean` (true when it set `l.warp`); `planeDetach(l)` (deletes `l.plane`, keeps current `l.warp`); `planePic(l) -> picture layer | null`.
- Consumes: `boxOf`, `picPoint(pic, x, y, clamp) -> { u, v }`, `TGVisionMath.planeQuad(p, cx, cy, w, h, focal, aspect)`, `picToDesign(pic, u, v)`.

Rule (decided): the layer's box centre *is* its place on the surface. `planeSync`: `{u,v} = picPoint(pic, box centre)`; `q = planeQuad(plane, u, v, b.w / pic.w, b.h / pic.w, 1, pic.h / pic.w)`; corners `picToDesign`; `l.warp` = corners − box corners (same layout as `surfacePlace` today). No quad (off the plane) → leave `l.warp` as it was. Photo missing or hidden → return false, layer draws with its last warp. `occlude` replaces `l.occlude` for attached layers (`occludeCut` reads `l.plane.occlude ? { layer, plane } : l.occlude`).

- [ ] **Step 1: Write scene `plane`** in `rig.js` (copy the `surface` scene's setup: 1000×750 photo, stub-plane-blob, text "MMMMMMMM"). Assertions:
  - after clicking the floor: `t.plane && t.plane.layer === l.id`, `t.warp.length === 8`
  - `t.text += 'MMMM'; T.refresh()` → top edge / bottom edge length ratio of the drawn quad equals the ratio before (±2 %), and no `NaN` in `t.warp`
  - move: `t.y -= l.h * 0.2; T.refresh()` → quad's top/bottom ratio is smaller than before (further away = narrower)
  - picture: a second 200×100 picture layer above, Plane Projection on it → `p2.plane` set, `p2.warp` set
  - hide the photo → `paintLayer` throws nothing; delete the photo, save + reopen project → `t.plane` gone, `t.warp` kept
  - Ctrl T Distort drag on `t` → `t.plane` gone, warp kept (detach)
- [ ] **Step 2:** `node _test/regress/ui.js plane` → FAIL (`t.plane` undefined)
- [ ] **Step 3:** Implement `planeSync`, `planeDetach`, `planePic` in `app-depthfx.js`; `surfacePlace` sets `t.plane = { layer: pic.id, plane, occlude: !!t.occlude }` and `delete t._surf; delete t.occlude`; `surfaceStart(pic, target)` accepts a picture layer as target; `paintLayer` calls `if (l.plane) planeSync(l)` before the warp check; transform gesture start on `l.plane` → `planeDetach(l)` + `toast('Detached from the surface')`; loader drops `plane` with a missing photo.
- [ ] **Step 4:** `node _test/regress/ui.js plane,surface,surface-curved,tfmodes,tftext` → all ok
- [ ] **Step 5:** Commit: `Plane Projection: text and pictures stay attached to the surface through retyping, resizing and moving; ui scene plane`

### Task 2: Behind Subject cuts a layer where the photo is nearer

**Files:**
- Modify: `app-depthfx.js` (section `behind subject`), `app-design.js` `paintLayer`, `app-vision.js` (`occludeCut` / `nearMask` shared transform code → one helper `picMaskCut(g, pic, maskCanvas)` in `app-depthfx.js`), `app.js` loader (clean `behind`)
- Test: `rig.js` scene `behind`, `ui.js` `SCENES` + `VISION_STUB.behind = 'stub-plane-blob'`

**Interfaces:**
- Produces: `l.behind = { layer: <picture id>, near: 1, far: 0.5, feather: 0.05, on: true }` (defaults = `DEPTH_PART_DEF`); `BEHIND_DEF`; `behindPic(l) -> picture | null` (its `layer`, else nearest visible picture below); `behindAdd(l) -> l.behind`; `picMaskCut(g, pic, canvas)` (draws `canvas`, in the picture's 0..1 frame, with `destination-out` through the picture's transform and flips).
- Consumes: `TGDepth.mask(f, { near, far, feather })`, `depthFull(id)`, `depthOf(id)`.

Decided: the cut happens on the layer's plain paint, **before** Layer Style (styles follow the visible letters). In `paintLayer`, when `l.behind && l.behind.on && behindPic(l)` and not `plain`: paint the layer (the existing path, including warped) into a scratch canvas the size of `c` with `c`'s transform, `picMaskCut` it, draw the scratch onto `c`. Mask canvases cached per picture id + band (like `nearKept`, max 8).

- [ ] **Step 1: Write scene `behind`**: photo + black text over the near disc at (0.75, 0.5) and over the floor. Assertions: with `behind` on, canvas pixel at the disc centre is the photo's colour, pixel on text over the floor is black; set `far` to 0 → the floor pixel shows the photo too (whole band cut); hide photo → text fully drawn; drop shadow added → shadow pixel next to a hidden letter is absent; save/reopen keeps `behind`.
- [ ] **Step 2:** `node _test/regress/ui.js behind` → FAIL
- [ ] **Step 3:** Implement as above; move `occludeCut`'s transform code into `picMaskCut` and call it from both.
- [ ] **Step 4:** `node _test/regress/ui.js behind,surface,fxdraw,fxold` → ok
- [ ] **Step 5:** Commit: `Behind Subject: a layer hides where the photo is nearer, no copy layer; ui scene behind`

### Task 3: Depth Map and Picture categories in the Layer Style window

**Files:**
- Modify: `app-fx.js` (`fxRender`: categories after Blending; `shown.kind` `'depth' | 'pic'`; `FX_WORDS`; Light from Picture leaves `FX_ITEM_CATS` 'look'), `app-depthfx.js` (panes), `styles.css` (header name button), `app-vision.js` (export pane builders from the old popups: `relightRows(l)`, `maskRows(l)`, `cutRows(l)`, `selRows(l)`, `eraseRows(l)` returning control elements, built with the same `pSlider` / button helpers `procSettings` uses)
- Test: `rig.js` scene `fxdepth`, `ui.js` `SCENES` (+ `VISION_STUB.fxdepth = 'stub-plane-blob'`)

**Interfaces:**
- Produces: `fxDepthPane(pane, l)` (header pane), `fxDepthRows(cat, row, sh, l)` and `fxPicRows(cat, row, sh, l)` called from `fxRender`; `FX_DEPTH_ITEMS = [{ key: 'relight', name: 'Relight', only: l => photo }, { key: 'plane', name: 'Plane Projection' }, { key: 'behind', name: 'Behind Subject' }, { key: 'lightFrom', name: 'Light from Picture' }]`.
- Consumes: Task 1 `planePic`, `planeDetach`, `surfaceStart`; Task 2 `behindAdd`, `behindPic`, `BEHIND_DEF`; existing `detectDepth`, `depthReady`, `maskAddPart`, `DEPTH_PART_DEF`.

Decided:
- Shown when `l` is a photo, or a text / ink / picture with a picture below it. Visible on **both** Element and Layer tabs (the PROC_ITEMS categories too: picking one of their rows sets `fxWin.scope = 'layer'`).
- Depth Map header: caret button folds (as other categories); the **name** button sets `fxWin.shown = { kind: 'depth' }`. Its row count = items on.
- Header pane, top to bottom: (not ready) progress bar + Cancel, or the failure reason + Try again; (ready) **Nearest / Farthest / Soft edge** sliders (0–100 %, 0–100 %, 0–50 %), Show depth map checkbox, Detect again button, source line ("Depth: model" / "Depth: iPhone Portrait"). On a photo the sliders edit its mask's depth part (added on first move via `maskAddPart(l, { ...DEPTH_PART_DEF })`); on any other layer they edit `l.behind` (`behindAdd` on first move), plus a Picture menu of pictures below.
- Picture category (photos): Remove background, Select object, Mask (rows from `maskRows`), Erase, and buttons Mask this layer / Cut out to a new layer / Put text behind.
- Pane changes go through `fxTouch()` so Cancel restores; extend `FX_SNAP_KEYS` with `mask`, `relight`, `behind`, `plane`, `lightFrom` if absent.

- [ ] **Step 1: Write scene `fxdepth`**: photo + text above. Assertions: open window on text: on both the Layer and Element tabs it lists `Plane Projection`, `Behind Subject`, `Light from Picture` and no `Relight` (photo only); on the photo it lists `Relight` and the Picture category; clicking the "Depth Map" name shows pane `h4` "Depth Map" with three range inputs; moving Farthest creates `t.behind` with `far` set; Cancel → `t.behind` undefined and `hist.length` unchanged; OK after a move → one undo step; search "depth" shows the Depth Map rows; on the photo the pane's sliders write `l.mask.parts[0].kind === 'depth'`; `depth=fail` variant (scene `fxdepth-fail`, `VISION_STUB 'fail'`) shows a reason, no sliders.
- [ ] **Step 2:** `node _test/regress/ui.js fxdepth` → FAIL
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `node _test/regress/ui.js fxdepth,fxdepth-fail,fxwin,fxkeys,growth-ui` → ok
- [ ] **Step 5:** Commit: `Layer Style: Depth Map category (its name opens Nearest / Farthest / Soft edge), Relight, Plane Projection, Behind Subject, Light from Picture; Picture category; ui scenes fxdepth, fxdepth-fail`

### Task 4: Ways in, click steps from the window, popup retired

**Files:**
- Modify: `app-vision.js` (`picButton`: labelled "Picture", click → `openFx({ kind: 'layer', layer: l }, 'depth')`; remove `picMenu`, `depthMenu`, `relightMenu` popups and `PIC_ROWS` once nothing uses them; `maskEnding('behind')` → `behindAdd(text)` + open window on it instead of a copy layer), `app-fx.js` (`openFx` focus `'depth'` / `'pic'`; `fxAway()` / return), `app-layers.js` `layerMenu` and `app-design.js` canvas menu (replace "Picture tools…", "Put on a surface…", "Hide behind nearer things" with **Layer Style… (F)** for pictures and text), `styles.css` (`.pic-btn` label)
- Test: update scenes `depth`, `depth-fail`, `mask`, `cutout`, `cutout-fail`, `select`, `relight`, `surface`, `surface-curved`, `erase` to go through the window instead of `$('#tfBar .pic-btn')` → `#pop` rows; `reach` and `a11y` must still pass

**Interfaces:**
- Produces: `fxAway()` (hides `#fxDlg`, keeps `fxWin`, sets `fxWin.away = true`); `fxBack()` (shows it again on the same pane); `draw()` end: `if (fxWin && fxWin.away && !SEL && !ERASE && !SURF) fxBack()`.
- Consumes: Task 3 panes; `selStart`, `eraseStart`, `surfaceStart`.

Decided: a click step started from the window calls `fxAway()` first; `fxHold` stays true, so the step's own `checkpoint()` is held and OK still makes one undo step (Cancel undoes the step too). Esc during a step cancels the step only.

- [ ] **Step 1:** Change the listed scenes to open the window (`T.openFx({kind:'layer', layer:l}, 'depth' | 'pic')`) and click pane buttons; add to `surface`: window hidden during the click step, back on the Plane Projection pane after; OK → exactly one undo step.
- [ ] **Step 2:** `node _test/regress/ui.js surface` → FAIL
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `node _test/check.js --ui` → all scenes ok
- [ ] **Step 5:** Commit: `Picture tools live in the Layer Style window: labelled Picture button, Layer Style… in the right-click menus, click steps step out of the window and return; Put text behind uses Behind Subject`

### Task 5: Docs and full check

**Files:** `CLAUDE.md` (rows for `app-depthfx.js`, `app-vision.js`, `app-fx.js` updated; Checks lists new scenes), `docs/map/` via `node _test/tools/map.js`

- [ ] **Step 1:** Update `CLAUDE.md` rows.
- [ ] **Step 2:** `node _test/check.js` → all ok; `node _test/regress/run.js` → 35 letters pixel-exact.
- [ ] **Step 3:** Commit: `Docs: Depth Map in the Layer Style window`
