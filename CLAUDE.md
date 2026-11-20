# Typegen — project map

Browser app for drawing lettering with brushes. No build step: `index.html` loads the root `*.js` files directly.
Run: `Typegen.bat` (opens the app + starts `autoupdate.py`), or the `typegen` server in `.claude/launch.json` (port 5173).

## Finding code: use the map, not the big files

`brushes.js` (9.4k lines) and `app.js` (5.6k) are too big to read. **Don't read them top to bottom.** Use the code map in `docs/map/` instead:

1. `docs/map/README.md`: every file, plus the section line ranges of each big file. Read this first.
2. `docs/map/<file>.md`: every top-level function and table in a file, with its line and the comment above it. Grep these pages by meaning: `grep -ri "thorn\|spike" docs/map/`.
3. `docs/map/registries.md`: brush nodes (`NODE_DEFS`), preset brushes, Cyber sigil styles, TGBrush exports, menu items, key bindings.
4. Then read only the section you need: `sed -n START,ENDp file`, about 50–150 lines. Line numbers are as of the last commit, so confirm them with `grep -n "name" file`.

The map comes from `_test/tools/map.js`. The pre-commit hook (`.githooks/pre-commit`, turned on by `git config core.hooksPath .githooks`) rewrites it on every commit. During a session you can refresh it with `node _test/tools/map.js`. Never hand-edit `docs/map/`. If a big file has an unmarked stretch, add a landmark to `LANDMARKS` in `map.js`, not a marker comment in `brushes.js`, because its bytes are lock-hashed.

## Where things live

| Folder | What goes here | Add new things as |
|---|---|---|
| *(root)* | The running app. Every file `index.html` loads stays at root. | new module → root `.js` + a `<script>` tag in `index.html` |
| `assets/` | Images the **app itself** loads at runtime (`assets/sigil-ref.png`). | |
| `vendor/` | Third-party libraries (opentype.js). | |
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
| `app.js` | ~5.5k | UI, canvas, tools, export, Switcher |
| `nodes-ui.js` | | Node/brush editor UI |
| `locks.js` | | Brush locks (frozen engines, forks) |
| `seedlib.js` | | Seed library (`SEED_LIBS`, dealing) |
| `helpers.js` | | Shared helpers (`TGHelpers`, part of the lock hash) |
| `processor.js`, `lettering.js`, `material.js` | | Post-processing, lettering, material look |
| `shapes-core.js`, `shapetool.js`, `sweepfill.js`, `paintshape.js`, `sweephud.js` | | Shape tool + sweep/paint HUD |
| `outline-seeds.js`, `rib-seeds.js`, `sigil-seeds.js`, `snap-brain-data.js` | | Generated data (one long line each — don't grep-print them; regenerate via `training-data/*`) |
| `styles.css`, `index.html` | | Styles, script order |
| `autoupdate.py` / `autoupdate.js` / `version.js` | | Live reload + lock disk mirror |

## Rules that save time

- **`brushes.js` and `helpers.js` bytes are hashed into brush-lock engine ids.** Any edit (even a comment) makes a new engine id. That is fine for real brush work; don't touch them for cosmetic reasons. Their comments still name old paths (`_test/sigil-refs/…`, `_test/rib-out/…`, `_test/ribseeds/…`) — see the mapping below.
- After editing a root `.js`/`.css`, bump its `?v=` tag in `index.html`.
- `sigil-seeds.js` `refs` still say `_test/sigil-refs/…` (it is lock data); `seedlib.js` remaps that to `references/sigil/` when loading.
- Before a risky edit, copy the file to `backups/<name>.pre-<task>-<date>.<ext>`.
- `.ignore` hides `backups/` and frozen `engines/` copies from search (Grep/Glob/rg). To search them, pass the path explicitly or use `rg --no-ignore`.
- Render scripts that `fetch('/save/…')` need the save server: launch config `typegen-rib` (`_test/savesrv.py`, port 5211).

## Version history (git, local only)

- The repo is local: no remote, no GitHub. Commit label is "Typegen <typegen@localhost>" (repo-local config).
- Commit after each finished piece of work with a short plain note. `backups/`, `passes/`, `training-data/` and `.superpowers/` are not versioned (`.gitignore`), and neither are app-written state files (`version.js`, `engines/token.js`, `engines/locks.json`, `engines/forks-applied.json`).
- Prefer `git diff` / `git restore` over `backups/` copies for undo and review. `backups/` remains for pre-git history.

## Checks

| Command | What it checks | Time |
|---|---|---|
| `node --test _test/locks.test.js _test/regress/plug.test.js` | lock logic; app talks to the engine only through the plug | seconds |
| `node --test _test/*.test.js` | all Node unit tests (`sigil-growth` is the slow one) | ~2.5 min |
| `python -W ignore -m unittest _test/test_autoupdate.py` | watcher, endpoint, `--fork`, `--snapshot` | ~10 s |
| `node _test/regress/run.js` | 35 letters, pixel-exact vs `baseline.json` (live code) | ~1 min |
| `node _test/regress/run.js --locks` / `--fork` | lock routing, isolation, forks | ~2 min |
| `node _test/regress/run.js --as-locked [--write]` | the user's REAL locks/forks from `engines/` vs `baseline-locked.json` | ~1 min |
| `node _test/regress/ui.js <scene>` | headless UI scenes (menubar, prefs, nopadlocks, toast, …), screenshots in `_test/regress/ui-shots/` | ~30 s each |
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
| **Add a Cyber sigil style** | Engine: `SIGIL_STYLES` (+ `sigilWhole` / `parseSigilSty` if it is drawn whole) in `brushes.js`. UI: `SIGIL_STYLE_LIST` (+ `SIGIL_VARIANTS` for variations) in `app.js`. Seeds: an `L(...)` row in `SEED_LIBS`. References: `references/sigil/`. Cases: the "Cyber sigil styles" block in `cases.js` | `run.js`; compare renders with the reference (no code-review agent for brush looks) |
| **Add a seed library / deck** | One `L(brush, style, id, title, …)` row in `SEED_LIBS` (`brushes.js`). `seedlib.js` lists it with no change | open Window › Seed library |
| **Add a menu item** | `menuItems()` in `app.js` (`{ label, kbd, run, checked, disabled }`) | `node _test/regress/ui.js menubar` |
| **Add a keyboard shortcut** | The `keyboard` section of `app.js` (`document.addEventListener('keydown'`). Lettering mode handles its keys first, in `letteringKey`. Add it to the `#help` card in `index.html` and to the menu's `kbd` if it has one. Check `registries.md` › Keyboard for clashes first | try it in the app |
| **Add a Preferences page** | `index.html`: a `data-page` button + `<section class="pf-page" data-page=…>` in `#prefsDlg`. `app.js`: the Preferences section (`openPrefs`, `PREFS_TIPS`) | `node _test/regress/ui.js prefs` |
| **Add a UI regression scene** | `SCENES` in `_test/regress/ui.js` + a `scene === '<name>'` branch in `_test/regress/rig.js` | `node _test/regress/ui.js <name>` |
| **Add a root module** | new root `.js` + a `<script>` tag in `index.html` in load order (engine before `locks.js`, UI before `app.js`). The map picks it up on the next run | `node _test/tools/map.js` |
| **Add a review render script** | `_test/<topic>.js`. It writes to `passes/<topic>/` via the save server (launch config `typegen-rib`) and never to `_test/` | — |

## Working style

- Small UI changes: build directly and run the relevant checks once at the end; no per-step reviewer. Builder + reviewer is for brush-engine and lock work.
- One session per file at a time; check `git status` before starting.

## Old path → new path (2026-11-20 reorg; full move list in `docs/logs/reorg-2026-11-20.txt`)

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
