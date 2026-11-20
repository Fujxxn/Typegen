# Brush Locks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every brush, and every Cyber sigil / Ribcage style, can be locked to a frozen copy of the brush engine, so editing the code can never change a locked brush. Claude can still read, test, fork and edit the frozen copies on disk.

**Architecture:**
- **Phase 1 (Tasks 1–7)** moves every brush-specific drawing rule from `app.js` into `brushes.js`, behind one entry point, `engine.drawGlyph`. A pixel-exact regression rig guards the move.
- **Phase 2 (Tasks 8–13)** snapshots the engine (`TGBrush.toString()`, the helper sources and the seed data). A locked stroke draws through an engine instance built from its snapshot. Snapshots are stored in IndexedDB, mirrored to `engines/` on disk by `autoupdate.py`, and embedded in exported projects.

**Tech Stack:**
- Plain browser JS, run from `file://`: no build step, no dependencies.
- Node `node:test` for engine tests (`_test/*.test.js`, loaded the way `_test/sigil-load.js` does).
- Headless Edge (`msedge --headless=new --dump-dom`) for whole-app regression.
- Python 3 standard library for `autoupdate.py`.

**Spec:** `docs/superpowers/specs/2026-11-20-brush-locks-design.md`

## Global Constraints

- **Not a git repo.** Each task's last step backs up every file it changed to `backups/<name>.pre-<task-slug>-2026-11-20.<ext>`, and does it *before* editing. There is no commit.
- **After every edit to `brushes.js`, bump the `?v=` tag** on its `<script>` in `index.html` (currently `brushes.js?v=20261120-arcends`).
- **Another session may be editing `brushes.js` / `app.js` in this folder.** Re-read a region right before editing it, never edit from a stale read, and run the regression rig at the start of every task.
- **The plug between app and engine:** `ENGINE_API = 1`. The plug only ever grows; nothing gets renamed or removed. An older plug version is kept working with an adapter in `app.js`.
- **Lock keys:**
  - Brushes without styles: `brushId`.
  - Cyber sigil: `cybersigil|<style>`, where style is `parseSigilSty(st.sty).style`, else `precise` if `st.pc`, else `blade`.
  - Ribcage: `ribcage|<style>`, with style one of `claws`, `bands`, `spines`, `mixed`, taken from the first segment of `st.sty`. With no `st.sty`, use the default `ui.ribStyle` value from `app.js` line ~165.
  - A brush with styles is any brush with a `flow` node (sigil styles) or a `ribs` node (rib styles).
- **A new lock key is locked to the current engine on sight.** That includes a project with no `locks` field.
- **Exact text for the unlock confirm box:** `"<Brush or style name> will switch to the latest brush code. It may look different. Continue?"`. Buttons: `Use updated code` / `Keep locked`.
- **Disk endpoint:** `http://127.0.0.1:47321`, served by `autoupdate.py`. Bind to localhost only.
- **Disk files:**
  - `engines/<id>.js` defines `window.TGEngines['<id>'] = function (h) {...}`.
  - `engines/<dataId>.data.js` defines `window.TGEngineData['<dataId>'] = {...}`.
  - `engines/locks.json` holds the lock table.
  - `engines/forks.js` defines `window.TG_FORKS = { '<lockKey>': { from, to } }`.
- **Never lose a drawing.** If a frozen engine is missing or throws, draw that stroke with the live engine and set the padlock warning.

## Review Focus

1. **An old project with no `locks` field opens looking identical.** Migration locks everything to the current engine. Test in Task 9.
2. **Python isn't running.** The app still locks and draws from IndexedDB and shows "not synced to disk". Test in Task 11.
3. **A frozen engine is missing everywhere** (a new browser profile with only an autosave). The stroke draws with the live engine and gets the warning, never blank. Test in Task 10.
4. **Export, then import into a fresh profile, keeps the locked look.** Test in Task 9.
5. **Drawing stays smooth with 2–3 engines in one glyph.** `quick` is passed to every engine, and each engine instance is built only once. Test in Task 10.

---

## Phase 1 — every brush carries its own rules

### Task 1: Regression rig

**Files:**
- Create: `_test/regress/rig.js` (runs inside the app), `_test/regress/cases.js` (stroke fixtures), `_test/regress/run.js` (Node driver), `_test/regress/baseline.json` (generated)
- Modify: `index.html`, to load `_test/regress/cases.js` and `rig.js` only when `location.search` contains `regress`
- Modify: `app.js`, to expose `buildContours` on `window.typegen`

**Interfaces:**
- Produces: `window.regressRun(caseIds?: string[]) -> { [caseId]: { n: number, hash: string } }`. It renders each case's glyph through `buildContours`. Coordinates are rounded to 1e-4 and hashed with a 64-bit cyrb53 (hex). When done it writes `JSON.stringify(result)` into `<pre id="regress-out">`.
- Produces: `node _test/regress/run.js [--write] [--only id,id]`. It launches `msedge --headless=new --disable-gpu --allow-file-access-from-files --dump-dom "file:///…/index.html?regress"`, parses `#regress-out` and compares against `baseline.json`. With `--write` it saves the result as the new baseline instead. It prints `OK <n> cases` or one line per changed case, then exits 1.
- Produces: `cases.js` exports `REGRESS_CASES: [{ id, brushes?: string[], strokes: [...] }]`. Strokes use the stored stroke format (`pts` flat, `w`, `seed`, `brush`, `sty`, `pc`, `kind`, `neg`). Cases to include:
  - every default brush id on a 3-stroke letter
  - `cybersigil` × `blade`, `precise`, `bramble`, `spire`, `marble`, `snap`, `thorn|spike`, `scroll|hook`, `web|lobes`
  - `ribcage` × `claws`, `bands`, `spines`, `mixed`
  - mixed letters: Liquid touching Cyber sigil blade, Marble with Bramble, Ironwork with a knot ornament, Circuit with a pad and a via, Wing blades sharing a hub with a Cut
- Settled: the rig sets `drag = null` and a fixed `font.metrics`, and runs `regressRun` twice in one load. The two results must match.

- [ ] **Step 1:** Write `cases.js` and `rig.js`. The rig throws `nondeterministic: <id>` if its two passes differ.
- [ ] **Step 2:** Run `node _test/regress/run.js`. Expected: fails with `no baseline`.
- [ ] **Step 3:** Run `node _test/regress/run.js --write`, then `node _test/regress/run.js`. Expected: `OK <n> cases`, with n ≥ 30.
- [ ] **Step 4:** Edit the `round` node's `size` default by hand in a scratch copy of the engine, served via `?regress&engine=scratch`, or simply test-edit and then revert. Run the rig. Expected: only the cases whose brushes use `round` are reported. Revert.
- [ ] **Step 5:** Back up the changed `index.html` and `app.js`.

### Task 2: `drawGlyph` skeleton with temporary hooks

**Files:**
- Modify: `brushes.js`. Add `const ENGINE_API = 1` and `function drawGlyph(input)`, and export both.
- Modify: `app.js`, in the stroke section of `buildContours` (currently ~lines 575–700, from `BR.setQuick` to `stamp(-1)`), so it calls `BR.drawGlyph`.

**Interfaces:**
- Produces: `drawGlyph(input) -> { pieces: [{ order: number, contours }], cuts: [{ at, crisp, cut }], drilled: boolean }`.
  - `input = { strokes, mine: boolean[], brushes, metrics, quick, brain, drag, ui: { ironParams, circuitParams }, hooks }`.
  - `pieces` are the contours tagged with drawing order (the current `ord` / `stamp` values).
  - `cuts` merges today's `cuts` and `carves`.
  - The carve and `carveInk` application stays in `app.js`.
- `hooks` temporarily carries the app functions that Tasks 3–6 will move in: `{ sigilKids, ironPlans, ironInk, circuitSkel, circuitTouch, wingOf, isWing, flowOf, circuitOf }`. Each later task deletes its hooks.
- Moved into the engine here:
  - the per-stroke evaluation loop
  - `linkStrokes` and `prepareHeels`
  - the loose grown pieces
  - the web, carve and extra strokes
  - the melt, metaball and rim merge (`meltContours`, `metaContours`, `rimContours`)
- `mine[i] === false` means: use stroke i for links and structure, but draw nothing for it.

- [ ] **Step 1:** Run the rig. Expected: `OK`.
- [ ] **Step 2:** Move the code. `app.js` calls `BR.drawGlyph({ …, mine: strokes.map(() => true), hooks })` and stacks the pieces by `order`.
- [ ] **Step 3:** Run the rig. Expected: `OK` with no changed cases. Any diff is a bug in the move: fix it, don't re-baseline.
- [ ] **Step 4:** Bump the `?v=` tag, then back up.

### Task 3: Move Cyber sigil growth, roles, Marble and Snap gathering

**Files:** `app.js`: `sigilKids`, `SIGIL_NONE`, the growth cache, the `roles` / `spirePlaced` logic, and the Marble / Snap selection blocks. All of it goes into `brushes.js`, inside `drawGlyph`.

**Interfaces:** Removes the `sigilKids` and `flowOf` hooks. The engine finds the flow brush from `input.brushes`. The Snap brain arrives as `input.brain`.

- [ ] **Step 1:** Move the code and delete the hooks.
- [ ] **Step 2:** Run the rig. Expected: `OK`.
- [ ] **Step 3:** Bump the tag, then back up.

### Task 4: Move Ironwork plans

**Files:** `app.js` `ironPlans` (~line 236) and the `ironInk` WeakMap go into `brushes.js`. Plan and ink caches become per-instance state of the engine.

**Interfaces:** Removes the `ironPlans` and `ironInk` hooks. `input.ui.ironParams(brushId)` stays a live UI input.

- [ ] **Step 1:** Move the code.
- [ ] **Step 2:** Run the rig, plus `node --test _test/` for the iron tests in `_test/iron*.js` that are wired into `node:test`. Expected: `OK` / pass.
- [ ] **Step 3:** Bump the tag, then back up.

### Task 5: Move Wing blade layout glue

**Files:** `app.js`: `wingOf`, `isWing`, the `wingList` / `wingLayout` block, and Cut handling. All of it goes into `brushes.js`.

**Interfaces:** Removes the `wingOf` and `isWing` hooks. `app.js` keeps its own copy of `isWing` for UI-only uses: the onion skin, and the drag filter at the top of `buildContours`.

- [ ] **Step 1:** Move the code.
- [ ] **Step 2:** Run the rig. Expected: `OK`.
- [ ] **Step 3:** Bump the tag, then back up.

### Task 6: Move Circuit skeleton and pad joins

**Files:** `app.js`: `circuitSkel`, `circuitTouch` and the `CIRCUIT_EXTRA` use in drawing go into `brushes.js`.

**Interfaces:** Removes the last hooks. `input.ui.circuitParams(brushId)` stays live. The `hooks` field is deleted from the plug.

- [ ] **Step 1:** Move the code.
- [ ] **Step 2:** Run the rig. Expected: `OK`.
- [ ] **Step 3:** Bump the tag, then back up.

### Task 7: Route previews through `drawGlyph` and seal the plug

**Files:** `app.js`: the demo brush (~line 4004), the brush thumbnails (~4818), the sigil Switcher samples (~4885), the element samples (~5156), and `ribPreview` (~4804). All call `BR.drawGlyph`. `brushes.js` gains a comment block above `drawGlyph` documenting the plug (input and output fields, `ENGINE_API`, the grow-only rule).

**Interfaces:** Produces `_test/regress/plug.test.js` (node). It greps `app.js` for `BR\.` drawing calls. Only this allow-list may appear:
`drawGlyph, paramsOf, wingNode, ironNode, circuitNode, defaultBrushes, blankBrush, sanitizeBrush, NODE_DEFS, NODE_MENU, SIGIL_STYLES, parseSigilSty, wingStyleOf, setProcessor, processorOf, clearProcessors, processed, procSlot, carveInk, snapToInk, fitToInk, inkTaken, inkDepth, traceField, fieldFromImage, ENGINE_API`

- [ ] **Step 1:** Write `plug.test.js`. Run `node --test _test/regress/plug.test.js`. Expected: FAIL, listing the preview calls.
- [ ] **Step 2:** Route the previews and add the plug comment.
- [ ] **Step 3:** Run `plug.test.js` and the rig. Expected: pass / `OK`. Open the app (preview tools, `file://`), hold Tab on Cyber sigil and Ribcage, and check that the samples draw.
- [ ] **Step 4:** Bump the tag, then back up.

## Phase 2 — the locks

### Task 8: Snapshots and frozen engine instances

**Files:**
- Create: `locks.js`, loaded after `brushes.js` and before `app.js`. It owns snapshotting, hashing and engine building.
- Modify: `brushes.js`. Every `window.OUTLINE_SEEDS` / `window.RIB_SEEDS` read becomes a read from `const DATA = h.data || window` (seed-library globals too, if the engine reads any).
- Modify: `app.js` line ~16, to create `BR` through `Locks.live()`.
- Test: `_test/locks.test.js`

**Interfaces:**
- Produces, on `window.Locks`:
  - `hash(str) -> string`: 64-bit cyrb53 over UTF-16 code units, 16 hex chars.
  - `takeSnapshot() -> { engine: { id, src }, helpers: { src }, data: { id, json } }`.
    - `src = TGBrush.toString()`.
    - `helpers.src` is one self-contained function-source bundle of `clamp`, `circleContour`, `roundStroke`, `polyArea`, `smoothLoop`, plus anything they call. These move from `app.js` into a new `helpers.js`, which `app.js` then uses too. That way one source serves both.
    - `data.json` holds `OUTLINE_SEEDS`, `RIB_SEEDS` and `SNAP_BRAIN_TRAINED`.
    - The engine's `id` is `hash(src + helpers.src)`. The data `id` is `hash(data.json)`.
  - `build({ engineSrc, helpersSrc, data }) -> engine`: `new Function('return ' + src)()` with `{ ...helpers, data }`.
  - `live() -> engine`: the instance of the current page's `TGBrush`.

- [ ] **Step 1:** Write the tests in `_test/locks.test.js`:
  - `hash('abc')` is stable and 16 hex chars, and `hash('abd')` differs from it.
  - `build(takeSnapshot())` returns an engine whose `ENGINE_API === 1`.
  - For the sigil-growth fixtures, `plain(engine.sigilGrowth(S, engine.linkStrokes(S)))` deep-equals the live engine's result.
  - An engine built from `src.replace("size: num(1, 0.05, 4, 0.05)", "size: num(2, 0.05, 4, 0.05)")` changes `paramsOf` for `round` while the original engine doesn't.
- [ ] **Step 2:** Run `node --test _test/locks.test.js`. Expected: FAIL, because `Locks` isn't defined.
- [ ] **Step 3:** Implement `locks.js` and `helpers.js`, and the `DATA` indirection in `brushes.js`.
- [ ] **Step 4:** Run the tests and the rig. Expected: pass / `OK`.
- [ ] **Step 5:** Bump the tags, then back up.

### Task 9: Lock table, storage, migration, export

**Files:** `locks.js`; `app.js` (`serialize` ~line 48, the loader ~lines 110–155, `saveProject` ~line 2613, import).

**Interfaces:**
- Produces, on `Locks`:
  - `keyOf(st, brushes) -> string`, following the lock-key rule in Global Constraints.
  - `allKeys(brushes) -> string[]`.
  - `put(snap) / get(id) -> Promise`: IndexedDB database `typegen-engines`, with stores `engines` and `data`.
  - `engineFor(id, dataId) -> engine | null`, cached in a Map.
  - `lockAll(font)`: locks every missing key to the current snapshot.
- The font gains `font.locks = { [key]: { engine, data } }`.
  - Autosave writes `locks` only.
  - `saveProject` adds `engines: { [id]: src }`, `helpers: { [id]: src }` and `data: { [id]: json }` for the ids in use.
  - The loader puts any embedded ones into IndexedDB.
  - A project with no `locks` field calls `lockAll` after load.

- [ ] **Step 1:** Rig cases in `rig.js`, mode `?regress&locks`:
  - `migrate`: load `_test/regress/old-project.typegen.json` (no `locks`). Every key from `allKeys` is locked, and the output matches the baseline.
  - `roundtrip`: lock, export, clear IndexedDB, import. The engines are present and the output matches the baseline.
- [ ] **Step 2:** Run the rig in locks mode. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the rig in both modes. Expected: `OK`.
- [ ] **Step 5:** Back up.

### Task 10: Draw each stroke with its own engine

**Files:** `app.js` (`buildContours` and the previews from Task 7); `processor.js` (send the stack to the engine in use); `nodes-ui.js` (grey out unknown nodes); `app.js` loader (store brush params raw, without clamping).

**Interfaces:**
- Consumes: `Locks.keyOf`, `Locks.engineFor`, `engine.drawGlyph`.
- Group `g.strokes` by engine. Call each engine's `drawGlyph` with all strokes and its own `mine`, the same `quick`, and `brain` from its own data. Then merge the pieces by `order`.
- If `engineFor` returns null, or `drawGlyph` throws, use the live engine and add the key to `Locks.warnings`.

- [ ] **Step 1:** Rig cases in locks mode:
  - `isolation`: lock everything. Then swap the live engine for one built from `src` with the `round` default changed. Every locked case is unchanged.
  - `isolation-unlocked`: also unlock `liquid`. Only the Liquid cases change.
  - `missing`: lock to a nonexistent id. The output matches the live engine and `Locks.warnings` contains the key.
  - `perf`: a glyph using three engines, built 20 times with `quick: true`. Each engine is built only once, and the average time is ≤ 1.5× the single-engine average.
- [ ] **Step 2:** Run the rig. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the rig in both modes and `node --test _test/`. Expected: all pass.
- [ ] **Step 5:** Back up.

### Task 11: Disk mirror and endpoint

**Files:** `autoupdate.py` (snapshot on change, the `--snapshot` flag, HTTP endpoint thread); `locks.js` (`syncToDisk()`, and loading `engines/<id>.js` by `<script>` first); `index.html` (load `engines/forks.js` if present); `_test/test_autoupdate.py`; `_test/locks.test.js`.

**Interfaces:**
- `python autoupdate.py --snapshot` writes the current `engines/<id>.js` and `<dataId>.data.js` if missing, prints the ids, and exits. Python reproduces `Locks.hash` and the `takeSnapshot` source slicing.
- Endpoint routes:
  - `POST /locks {locks}` writes `engines/locks.json`.
  - `POST /engine {id, src, helpersSrc, dataId, json}` writes the files if missing.
  - `GET /ping` returns `ok`.
- CORS: `Access-Control-Allow-Origin: *` and `Access-Control-Allow-Private-Network: true`.
- `Locks.diskStatus: 'synced' | 'not synced to disk'`.

- [ ] **Step 1:** Write the tests:
  - `_test/locks.test.js`: the JS `hash(TGBrush.toString() + helpers)` equals the stdout of `python autoupdate.py --print-id`.
  - `_test/test_autoupdate.py`: the endpoint writes `locks.json`, refuses non-localhost binds, and `--snapshot` is idempotent.
- [ ] **Step 2:** Run `node --test _test/locks.test.js` and `python -m unittest _test/test_autoupdate.py`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: pass. Rig case `nopython`: with the endpoint stopped, locking still works and `diskStatus === 'not synced to disk'`.
- [ ] **Step 5:** Back up.

### Task 12: Forks

**Files:** `autoupdate.py` (`--fork <lockKey>`); `locks.js` (apply `TG_FORKS` on load); `_test/regress/run.js` (render with the lock table from `engines/locks.json`).

**Interfaces:**
- `--fork cybersigil|spire` does three things:
  1. Copies that key's engine file to `engines/fork-cybersigil-spire-<n>.js`, with the id changed inside the file.
  2. Adds `{ from, to }` to `engines/forks.js`.
  3. Prints the new path.
- On load, `locks.js` sets `locks[key] = to` only where `locks[key].engine === from`.
- `python autoupdate.py --diff <lockKey>` prints a unified diff of that key's engine file against the current `brushes.js` engine source, which is what an unlock would change.

- [ ] **Step 1:** Rig case `fork`:
  1. Lock everything and fork `cybersigil|spire`.
  2. Change the fork's `sigilShape` by one constant.
  3. Check that only the Spire cases differ, and that the Bramble cases are unchanged.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run it. Expected: `OK`.
- [ ] **Step 5:** Back up.

### Task 13: Padlock UI

**Files:**
- `app.js`: the brush list, plus the Switcher style cards (Cyber sigil ~line 4829, Ribcage ~line 4804).
- `nodes-ui.js`: the node editor header.
- `styles.css`.

**Interfaces:**
- Consumes: `Locks.lock(key)`, `Locks.unlock(key)` (both persist and `syncToDisk`), `Locks.differs(key)`, `Locks.warnings`, `Locks.diskStatus`.
- The padlock looks like this:
  - closed = locked; open = live
  - a dot when `differs(key)`
  - ⚠ when the key is in `warnings`
  - its tooltip shows `diskStatus`
- A styled brush's header padlock reads "n of m locked" and toggles all its keys together, behind one confirm box.
- Unlocking uses the exact confirm text and buttons from Global Constraints.

- [ ] **Step 1:** Implement, matching the existing icon style.
- [ ] **Step 2:** Verify in the app (preview tools, `file://…/index.html`):
  - toggle Liquid; the confirm box appears with the exact text
  - hold Tab on Cyber sigil; each style card has a padlock
  - unlock Spire only, and Bramble stays closed
  - the header reads "8 of 9 locked"
  - take a screenshot
- [ ] **Step 3:** Run the full rig and `node --test _test/`. Expected: all pass.
- [ ] **Step 4:** Back up. Update memory `brush-edits-stay-isolated.md` with the workflow: unlock, or fork with `python autoupdate.py --fork <key>`; run `node _test/regress/run.js` after any brush edit.
