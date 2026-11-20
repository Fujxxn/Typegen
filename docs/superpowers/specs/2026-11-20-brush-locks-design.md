# Brush locks — design

2026-11-20

## Why

Brushes in Typegen share code. Most of it is in `brushes.js`: node types like Smooth and Pressure are used by five brushes, helpers like `meltContours` are shared, there is one `TUNE` table, and Spire runs on Bramble's branches inside `sigilShape`. A change made to tune one brush can quietly change others. The user wants to edit one brush, or have Claude edit it, knowing that **nothing else moves**.

## What we're building

A **lock** on every brush, and on every style of a brush that has styles.

- **Locked** (the default): the brush draws with a **frozen copy of the brush engine**, taken when it was locked. Later edits to `brushes.js` can't reach it.
- **Unlocked:** the brush draws with the current engine, the same as today.
- **Unlocking asks first.** A confirm box ("Liquid will switch to the latest brush code. It may look different. Continue?") appears before the brush moves to the current engine.
- **Locking again** freezes the brush to the engine as it is at that moment.
- The lock covers **code only**. The user's own edits to a locked brush still apply: sliders, wiring, adding or removing nodes. They run on the frozen code.

### What gets a lock

- **Brushes without styles** get one lock each: Liquid, Sign script, Circuit lines, Ironwork, Wing blade, Outline sketch, Pencil, Dot matrix, and any brush the user builds.
- **Brushes with styles on the Switcher** get **one lock per style**, as the user asked:
  - Cyber sigil: Blade, Precise, Bramble, Spire, Marble, Snap, plus the retired Thorn, Scroll and Web, which still draw in old files.
  - Ribcage: its Tab styles, such as claws.
- A stroke's lock key is `brushId` for brushes without styles. For styled brushes it is `brushId|style`, where the style is the first part of `st.sty`, or `precise` when `st.pc`, or `blade` otherwise.
- *(My call: Wing blade's "looks" are settings on its node, not separate code paths, so Wing blade gets one lock. Easy to change.)*

## Goals / non-goals

- **Goal:** while a brush or style is locked, editing `brushes.js` can't change how it looks.
- **Goal:** existing projects open looking exactly as they do today. On first load of this build, every brush and style is locked to the engine as it is then.
- **Goal (strict promise):** a locked brush or style never changes while it stays locked, no matter how much `app.js` changes later. *(User's choice, once the brush-specific rules move into the engine; see Phase 1.)*
- **Goal:** every brush carries all of its own drawing rules. `app.js` only hands strokes to an engine and puts together what comes back.
- **Non-goal:** freezing the tools that change the stroke you draw (snapping to a picture with `snapToInk` / `fitToInk`, guides, magnet). They shape your input, not how a brush draws it, so they stay live.
- **Anti-goal:** the lock must never lose a drawing. If a frozen copy is missing or fails to load, the brush falls back to the current engine and shows a warning on its padlock. It never draws nothing.

## Approaches considered

0. **Strict promise or best effort** when `app.js` changes under an old snapshot. The user chose **strict**, made realistic by moving every brush-specific rule into the engine first (Phase 1), so the plug between app and engine stays small.
1. **Frozen engine copy** (picked). `brushes.js` is a single factory function (`window.TGBrush = function (h) {...}`), so `TGBrush.toString()` gives its full source. This works on `file://` with no server. Each lock keeps that source text, and a locked brush runs on its own instance (`new Function('return ' + src)()(helpers)`). This is the only approach that makes "can't be touched" true, helpers and `TUNE` included. The cost is about 700 KB per distinct engine version, de-duplicated by hash.
2. **Numbered node versions** (`smooth v1`, `smooth v2`), with locked brushes pinned to old versions. Small, but it depends on Claude versioning every change, the shared helpers underneath would still leak, and sigil styles would need hand gating. Rejected.
3. **Snapshot files on disk.** Not possible: the app runs from `file://` and can't write files.

## Phase 1 — move the brush rules into the engine (before any lock work)

Today some brush-specific drawing rules live in `app.js` (around lines 180–700): Ironwork plans (`ironPlans`), wing hubs and the `wingLayout` glue, the circuit skeleton and pad joins (`circuitSkel`, `circuitTouch`), Cyber sigil growth and roles (`sigilKids`, the `sigilRoles` / `sigilShape` calls), the Marble and Snap gathering, heel prep, the per-stroke evaluation loop, and the glyph-wide melt / metaball / outline merge. All of this moves into `brushes.js` behind **one entry point**:

```
engine.drawGlyph({ strokes, mine, metrics, quick, brain, drag }) ->
  { pieces: [{ order, contours }], cuts: [{ at, crisp, cut }], holes: [...] }
```

- `strokes` is every stroke on the letter (so the engine can see what touches what). `mine` marks the strokes this engine draws.
- The engine works out links, growth, layouts and joins itself, draws its own strokes, and melts and merges its own ink.
- `app.js` keeps only the generic steps: splitting strokes by lock, calling each engine's `drawGlyph`, stacking the pieces in drawing order, and applying carves and cuts.
- **The move must not change a single pixel.** Before starting, a test script renders a fixed set of letters with every brush and style and saves the outlines. After the move it renders them again, and they must match exactly. The same script becomes the regression guard for later brush work.

### The plug between app and engine
- `drawGlyph`'s inputs and outputs are the **plug**. It carries a version number (`ENGINE_API = 1`), and each snapshot records the version it was made with.
- **Strict promise rule:** the plug only ever grows. New optional inputs are fine; renaming or removing anything is not. If a change ever truly needs a new plug, `app.js` keeps an adapter for every older version, so old snapshots still draw the same.
- Non-drawing calls (the Switcher's lists, `paramsOf`, `wingNode`, `defaultBrushes`, menu labels) use the live engine. Previews and thumbnails go through `drawGlyph` on the right engine.

## How it works

### Snapshots
- **Taking one:** `src = TGBrush.toString()`, plus a copy of the data the engine reads from `window`: `OUTLINE_SEEDS`, `RIB_SEEDS`, and the Snap brain data if the engine reads it. `hash = sha-256(src + data)`.
- **Store:** IndexedDB (`typegen-engines`, keyed by hash). localStorage is too small at about 5 MB.
- **Engine cache:** an in-memory `Map(hash -> engine instance)`, built on first use.
- **Which engine a stroke uses:** `engineFor(st)` returns `font.locks[key] ? engines.get(hash) : BR`.

### Project data
- `font.locks = { [lockKey]: hash }`. A key that is missing means unlocked.
- **Autosave** (localStorage) stores only `locks`, never the engine source.
- **Exported `.typegen.json`** embeds `engines: { [hash]: { src, data } }` for every hash in use, so a project keeps its locks on another machine. Importing writes them into IndexedDB.
- **Migration:** a project with no `locks` field gets every brush and every style key locked to the current engine on load.

### Rendering (app.js)
After Phase 1, drawing a letter works like this:

1. Group the letter's strokes by engine, using `engineFor(st)` on each stroke's lock key.
2. Call `drawGlyph` once per engine in use, usually one to three times. Every call gets all the strokes, with `mine` marking that engine's own.
3. Stack the returned pieces by drawing order, then apply cuts and carves, as today.

- **Merging ink across the letter:** each engine melts and merges its own ink. *Accepted trade-off: a locked brush's soft ink no longer melts into the ink of strokes on other engines next to it. Strokes on the same engine still melt together.*
- **Previews** (Switcher samples, the demo brush, brush thumbnails) also use the right engine, so a preview matches what gets drawn.
- **Node editor:** a locked brush shows the node list and slider ranges from its frozen engine's `NODE_DEFS`, and saves sanitized against those (`engine.sanitizeBrush`).

### UI
- A **padlock toggle** on each brush in the brush list and node editor header, and on each style card in the Switcher (hold Tab) for Cyber sigil and Ribcage.
- **Closed padlock:** locked. Clicking it unlocks, after the confirm box. **Open padlock:** live; clicking it locks to the current engine.
- A **dot on the padlock** when the brush's frozen engine differs from the current one, meaning updated code is waiting.
- Choices in the confirm box: "Use updated code" and "Keep locked". *(Possible later addition: a before/after preview in the box.)*

### Claude can reach locked brushes (user's request at approval)
The user wants Claude to be able to read, test and edit locked brushes while working on the code. Browser storage is out of Claude's reach, so frozen copies also live **on disk**:

- **`engines/<hash>.js`** is one file per frozen copy: `TGEngines['<hash>'] = function (h) { ... }`. It's a plain script, so `file://` pages can load it with a `<script>` tag. The data snapshot sits next to it as `engines/<hash>.data.js`.
- **Who writes them:**
  - `autoupdate.py`, which already watches the folder, writes a copy every time `brushes.js` changes.
  - A script, `tools/snapshot-engine.js`, which Claude runs before every edit to `brushes.js`. The copy you'd lock to therefore always exists on disk before the code moves on.
- **Lock table on disk:** `autoupdate.py` gains a tiny endpoint, `127.0.0.1` only. The app sends it the lock table (`engines/locks.json`, mapping lock keys to hashes) and any frozen copy the disk doesn't have yet. Claude can then see which brush is locked to which copy.
  - Fallback: if the endpoint isn't running (no Python) or the browser blocks it, the app keeps working from IndexedDB as before, and the padlock panel says "not synced to disk".
- **Where the app loads a copy from:** the disk file first, then IndexedDB, then the project file.
- **What Claude can do with a locked brush:**
  - **Read it:** see the exact code a locked brush draws with.
  - **Test it:** the regression script renders every brush and style with the engine it's actually locked to, so Claude sees exactly what you see.
  - **Edit it without unlocking**, when you ask for a change to a locked brush that should stay locked. Claude never edits a shared copy in place, because several brushes can share one. Claude first **forks** it: copies it to a new file just for that lock key, edits the fork, and records the switch in `engines/forks.js` (`{ 'cybersigil|spire': { from, to } }`). The app reads that file on load and moves only that lock key to the fork. Every other brush on the old copy is untouched, and the regression script checks this.
  - **Compare:** diff a locked copy against current `brushes.js`, to show what an unlock would change.

### How Claude works with it
- **The default (user, 2026-11-20): "I want you to be able to edit without me unlocking."** When the user asks for a change to a brush or style, Claude edits **that key's own fork**. If the key has no fork yet, Claude forks it first. The change shows up on the next reload (`autoupdate.py` reloads the app when `engines/` changes), with the brush still locked. The user never has to unlock anything, and every other brush stays put.
- Claude edits the current `brushes.js` only for work that isn't one brush's look: new features, the plug, fixes the user wants everywhere. Brushes pick those up only when the user unlocks them.

*Status: approved by the user 2026-11-20, with the disk-access addition above.*

## Settled after the builder check

- **New lock keys start locked.** A lock key seen for the first time gets locked to the current engine on sight, and so does every key in a project that has no `locks` field. That covers a brush the user builds, a preset added by a migration, a new style, and an imported brush. *(This follows from "every brush when saved gets locked".)*
- **Helpers are frozen too.** The snapshot also holds the source of the helpers passed in from app.js (`clamp`, `circleContour`, `roundStroke`, `polyArea`, `smoothLoop`, via `toString()`), and a frozen engine is built with those copies. The Snap brain (`window.SNAP_BRAIN_TRAINED`, read in app.js and passed in through `brainUse()`) is part of the snapshot for Snap locks. `ironParams` and `circuitParams` are UI settings and stay live. *(My call, following the goal.)*
- **Brush padlock vs. style padlocks.** Cyber sigil and Ribcage also have a padlock in the brush list and node editor header. It shows "n of m locked", and clicking it locks or unlocks all their styles at once, with one confirm box. The node graph is stored raw: unknown or out-of-range params are kept, not clamped. Each stroke sanitizes params against its own engine at draw time. The node editor shows the live engine's node list, and a node its engine doesn't know is drawn greyed. *(My call.)*
- **Processor:** the stack is sent to whichever engine draws the stroke (`setProcessor` on that engine). A Processor node type the frozen engine doesn't have is skipped, and the padlock shows a warning. *(My call.)*
- **Export size:** seed data (`OUTLINE_SEEDS`, `RIB_SEEDS`, the Snap brain) is hashed and stored separately from engine source. So `engines: { [hash]: src }` and `data: { [hash]: json }`, and a lock records `{ engine, data }` hashes. *(My call.)*

## Left to the builder
- Check that IndexedDB works for the `file://` origin in Edge and Chrome. If it doesn't, fall back to storing engines in localStorage, with a size warning.
- The exact padlock icon and its placement in each panel. Use the existing icon style.
- Performance: building an engine instance takes a one-time parse of about 700 KB per hash. Build lazily and keep instances.
- Check that a frozen engine doesn't hold DOM or canvas state that conflicts with the live one. Each instance already gets its own closure state (`CUR`, caches, canvases).
- Keep the `brushes.js?v=` tag bump habit. It has nothing to do with locks.
