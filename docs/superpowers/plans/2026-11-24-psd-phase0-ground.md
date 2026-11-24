# PSD phase 0: the ground. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A safe repository, passing checks, one registry of layer kinds and one of layer looks, artboard pins, and project files of any size, with no change to any existing picture.

**Architecture:** `app-kinds.js` is to layers what `app-modes.js` is to modes: `defineKind(id, hooks)` merged from any file, `kindHook(l, name, …)`, a boot check. A second table, `LOOKS`, names every layer property with who may have it and how it is carried. Call sites move concern by concern; a pixel-hash scene (`gallery`) holds the picture still. Large projects save as a stored zip written as a Blob of parts.

**Tech Stack:** classic scripts, Canvas 2D, Node 20+ `node --test`, headless Edge through `_test/regress/ui.js`.

**Spec:** `docs/superpowers/specs/2026-11-24-psd-led-design.md`

## Global Constraints

- No build step; new root `.js` + `<script>` tag in load order; new top-level names must not clash.
- `brushes.js`, `helpers.js`, locks and frozen engines are not touched.
- No existing look changes: `gallery` and the 35 letters pixel-exact; other scenes' facts unchanged.
- Loading never throws on a layer; kinds it does not know are kept untouched and saved back.
- Projects with more than 50 MB of media save as a container (`.typegen`, zip, stored); smaller ones as `.typegen.json` as today; both open.
- Commits through a private index, only this work's hunks, short plain notes.
- `node _test/check.js` passes before each commit; headless Edge one at a time.

## Review Focus

1. A project from before layers, or with a layer of no `kind`: opens as ink, as today (Task 4).
2. A project saved by a newer Typegen with a kind this one lacks: opens, shows the layer's name, saves it back unchanged (Task 4).
3. A layer duplicated, pasted, undone or restored from a snapshot keeps its pin and its looks, and shares no object with the original (Tasks 6, 7).
4. A container file cut short, or a zip that is not a project: refused with a message, the open project untouched (Task 8).
5. A 60 MB project saved and reopened on a fresh profile: every picture and its depth, cut-out and selection data are there (Task 8).

---

### Task 1: The repository

**Files:** git only, `CLAUDE.md` (restore the `app-stack-thumbs.js` row HEAD has and the working copy lost), `.gitignore` (`.claude/worktrees/`).

- [x] Index backed up to `backups/pre-psd-phase0-2026-11-24/`, checked (43 staged blobs in history, 6 older than the working files), refreshed with `git read-tree HEAD`; `.merge_file_NvLlda` moved to the backup.
- [ ] Run every UI scene on the working files; keep the output as the facts baseline.
- [ ] Commit the finished sessions' work by subject: relight "Remove old light" and its sharp / quick pass (`vision-math.js`, `app-vision.js`, `app-depthfx.js`, `app.js`, its tests); snap kinds and labels + Mirror on a line (`app-design.js`, `app-guides.js`, `app-layermods.js`, `app-fx.js`); typing on the canvas (`app-text.js`, `app-finish.js`, `app-layers.js`, `app-transform.js`, `styles.css`); brush size without a limit (`app-panels.js`, `app-ui.js`, `app-finish.js`, `app-pointer.js`); exports of a selected artboard (`app-boards.js`, `app-essentials.js`, `app-lettering.js`, `app-svg.js`). A subject whose scene fails is left out and reported.
- [ ] Untracked `engines/*.js`: version the one `locks.json` names (9d08e62e468945b5); leave the others on disk.
- [ ] Verify: `git status --short` shows only map files and this work; a clean checkout of HEAD passes `node _test/check.js`.

### Task 2: Scenes that fail

**Files:** whatever the cause is; `_test/regress/rig.js` only where the app is right.

- [ ] For each failing scene of Task 1's run: cause first (superpowers:systematic-debugging), then the smallest fix, then the scene alone, then its neighbours. Commit per cause.
- [ ] Verify: all scenes pass, or the ones that do not are listed in `docs/handoff/known-failing-scenes.md` with their cause.

### Task 3: The picture baseline

**Files:** Modify `_test/regress/rig.js`, `_test/regress/ui.js`; create `_test/regress/gallery-baseline.json`.

**Interfaces:** Produces scene `gallery`; `node _test/regress/ui.js gallery [--write]`, exit 1 on a difference, naming the tiles.

- [ ] Scene: one design, 0-24 tiles on a grid, each drawn through `drawDesignLayers` into its own 160 × 160 canvas, `forExport` true, hashed (FNV-1a over RGBA). Tiles: ink, text (point, box, arch, warp), picture, shape, wildstyle, adjustment, group (pass through, multiply at 50%), clip group with a multiply layer, layer mask (brush, area, gradient), material (chrome on ink, text), growth, fill 40% + drop shadow + stroke, bevel, gradient overlay, colour and blur, distort, mesh warp, flip, artboard cut. No 3D frame (software GL differs between machines): it is covered by facts in `frame3d`.
- [ ] `res.tiles = { name: hash }`; `ui.js` compares with the baseline file and prints each tile that differs. With no baseline: fails and says to use `--write`.
- [ ] Run ten times: identical each time. A tile that moves is fixed or taken out with a comment.
- [ ] Prove it can fail: change one blend in `app-design.js`, see the tile named, put it back. Commit.

### Task 4: The kind registry and the data hooks

**Files:** Create `app-kinds.js` (script tag before `app.js`); modify `app.js` (`serialize`, `cleanDesign`), `app-design.js` (`isBox`, `boxOf`, `duplicateLayer`), `app-shapes.js`, `app-wild.js`, `app-frame3d.js`, `app-media.js`, `app-text.js`, `app-boot.js`, `index.html`; test in `rig.js` scene `kinds`.

**Interfaces, produced:**
- `defineKind(id, hooks) → kind`; throws on an unknown hook name.
- `kindId(l) → string`: `'adjust'` for an ink layer with `adjust`, else `l.kind`; `'unknown'` if not defined.
- `kindOf(l) → kind`, throws on a kind not defined. `kindHook(l, name, ...args)`, `kindHas(l, name)`.
- `kindsMissing() → ['id.hook']`, `kindsCheck()` (throws; called from `app-boot.js` after `modesCheck`).
- Field hooks (values, not functions): `noun`, `name`, `idLetter`, `box` (bool).
- `read(l, h) → own fields or null` (h: `{ num, txt }`), `write(l) → own fields`, `copy(l) → own fields a copy must not share`.
- `isInk(l)`: a drawing layer that can be drawn on (`ink`, not `adjust`).

- [ ] Scene `kinds`, failing first: a hook missing throws from `kindsCheck`; `defineKind('x', { nope })` throws; every kind is made, serialized, read back equal (deep compare of `serialize()` before and after `deserialize`); a layer with no kind reads as ink; `{ kind: 'hologram', name: 'H', foo: [1] }` survives open → save with `foo` intact, is drawn as nothing, can be renamed, moved in the stack, deleted and undone; duplicate of each kind shares no nested object (`copy.shape !== l.shape`, `scene`, `wild`, `strokes`, `paths`, `media`).
- [ ] Implement; `serialize` becomes `{ id, kind, name, visible, locked, opacity, ...kindHook(l,'write') }` + looks, **in the same key order as today** (undo compares strings).
- [ ] `kind: 'unknown'` keeps `{ raw }`; `write` gives `raw` back with name, visibility, lock, order changed.
- [ ] Verify: `kinds`, `undokeep`, `layers`, `layerops`, `groups`, `essentials`, `gallery`; commit.

### Task 5: Paint, shape and editing hooks

**Files:** `app-design.js`, `app-layers.js`, `app-fx.js`, `app-growth.js`, `app-status.js`, `app-raster.js`, `app-svg.js`, `app-bucket.js`, `app-colours.js`, `app-groups.js`, `app-layermods.js`, `app-volume.js`, and each kind's own file.

**Interfaces, produced** (added to `KIND_HOOKS`):
- `paint(c, l, o) → moving` (o: `{ forExport, plain, k, sh, shadowOn, shadowOff, noLayerFx }`), required; `texture(l, k, forExport) → { tex, tw, th, u0, v0, u1, v1, fx, fy, moving, blend? } | null`, fallback null; `thumb(g, l, o)`; `fxKey(l) → string[]`, fallback `[]`; `reachPad(l, bb) → units`, fallback 0.
- `outline(l) → { key, fill(g) } | null`: what growth, volume and bake trace; fallback null.
- `fill`: bool, whether `l.color` paints it; `scale(l, k, s)`: what else grows with it (text's size and spacing).
- `status(l) → string`, `title(l)`, `menu(l, sub) → rows`, `enter(l, p)`, `rasterName(l)`, `svg(l) → { d, rule } | null`.

- [ ] Move one hook at a time, in that order; after each: `gallery` and the kind's own scene.
- [ ] Checks left outside a kind's own file are only: "is this a picture file" (retouch, vision, depth, see-through, photo match), "is this a drawing to draw on" (`isInk`), and text-only editing code.
- [ ] Verify: `grep -c` of `.kind [!=]== '…'` over `app*.js` under 90, listed by file in the commit note; no `else` that takes an unknown kind as another; all scenes; commit per hook group (paint / shape / editing).

### Task 6: The look registry

**Files:** `app-kinds.js`, `app.js` (`cleanLook`, `LOOK_KEYS`), `app-design.js` (`duplicateLayer`), `app-raster.js`, `app-groups.js` (`plainInk`), `app-media.js`.

**Interfaces, produced:** `defineLook(key, { clean(v, n, l) → value | undefined, raster: 'keep' | 'live' | 'bake', plain(v) → bool, group })`; `LOOK_KEYS` derived from it; `lookClean(l, out)`, `lookCopy(l, to)`, `lookKeys(raster)`, `lookPlain(l)` (nothing on it that a plain drawing could not hold).

- [ ] In scene `kinds`: a look added with `defineLook('testLook', …)` survives serialize → deserialize, duplicate, copy and paste, merge of one layer, and is cleaned on load, with no other edit.
- [ ] Move `cleanLook`'s parts into `defineLook` calls **in the same order**, so saved JSON is unchanged; `cleanLook(l, out)` stays as a wrapper for its other callers.
- [ ] `RASTER_KEEP`, `RASTER_LIVE`, the list in `duplicateLayer` and `plainInk` read the table.
- [ ] Verify: `kinds`, `raster`, `layerops`, `undokeep`, `growth-bake`, `gallery`; commit.

### Task 7: Pinned artboards

**Files:** `app-boards.js` (`adoptLayers`, board drag, *Move to artboard*), `app-kinds.js` (look `pin`), `app-groups.js` (`groupBoardOf`: a root group's `pin`), `app-layers.js` (row drag onto a board).

- [ ] Scene `artboard`, added: a pinned layer whose middle is outside its board keeps `board` after `adoptLayers`, is cut by it and is in its export; dragged by the Move tool within reach of its board it stays; dropped with its middle over another board it takes that one, still pinned; dragged out of every board it loses board and pin; a deleted board unpins; undo, duplicate and paste keep the pin; a root group's pin holds for its layers.
- [ ] Verify: `artboard`, `boardfocus`, `boardcolor`, `groups`, `gallery`; commit.

### Task 8: Project files of any size

**Files:** Create `zipfile.js` (`TGZip`, no DOM); modify `app-media.js` (`mediaPrepareEmbed`, `mediaImport`, drop), `app-glyph.js` (`saveProject`, `download`), `app-ui.js` (open), `app-essentials.js` (Save as), `app-vision.js` (`visionPrepareEmbed`, `visionImport`), `index.html` (accept), `desktop/main.js` only if its Save dialog needs the extension; test `_test/zipfile.test.js`, scene `bigproject`.

**Interfaces, produced:** `TGZip.write(entries: [{ name, blob }]) → Promise<Blob>` (stored, CRC-32, ZIP64 when past 4 GB, parts not joined in memory); `TGZip.open(blob) → Promise<{ names, blob(name) }>` (range reads; `Error` with a plain message on a bad file); `saveProject()` picks the form; `openProjectFile(file)` handles both.
- Container: `project.json` (as `serialize(true)` without `media` urls: `media: { id: { file, name, … } }`), `media/<id>`, and the data vision embeds as files.

- [ ] Unit tests: write → open gives the same bytes for 0, 1, 70,000-byte and UTF-8-named entries; CRC checked; a cut file, a zip with no `project.json`, a wrong CRC and a name with `..` are refused; ZIP64 records read (a made header, not 4 GB of data); Windows' `tar -tf` lists it.
- [ ] Scene `bigproject`: with the limit lowered for the test, save → clear the media store → open → every picture draws, depth and selection data are back; a bad file leaves the open project as it was.
- [ ] Verify: both, `essentials`, desktop smoke test; commit.

### Task 9: Close the phase

- [ ] `CLAUDE.md`: rows for `app-kinds.js`, `zipfile.js`, the `gallery` check, recipe "Add a kind of layer" and "Add a look"; `docs/map` refreshed; `registries.md` lists kinds and looks (`_test/tools/map.js`).
- [ ] `node _test/check.js --full`, all UI scenes, `perf.js many` and `heavy` against HEAD before the phase (no step slower by more than 10%).
- [ ] One fresh reviewer over the phase's whole diff; fix what is real.
- [ ] Spec for what phase 1 needs changed, if anything was learned; report.
