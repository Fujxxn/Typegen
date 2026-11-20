# Typegen — project map

Browser app for drawing lettering with brushes. No build step: `index.html` loads the root `*.js` files directly.
Run: `Typegen.bat` (opens the app + starts `autoupdate.py`), or the `typegen` server in `.claude/launch.json` (port 5173).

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
| `_test/` | Test + harness scripts (Node tests, browser rigs, `regress/`). Scripts only — outputs go to `passes/`, data to `training-data/`. | |
| `projects/` | Saved `.typegen.json` / sample project files. | |
| `docs/` | `superpowers/` specs & plans, `handoff/`, `logs/` (brush-match log, reorg move log). | |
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
| `node --test _test/*.test.js` | all Node unit tests | seconds |
| `python -W ignore -m unittest _test/test_autoupdate.py` | watcher, endpoint, `--fork`, `--snapshot` | ~10 s |
| `node _test/regress/run.js` | 35 letters, pixel-exact vs `baseline.json` (live code) | ~1 min |
| `node _test/regress/run.js --locks` / `--fork` | lock routing, isolation, forks | ~2 min |
| `node _test/regress/run.js --as-locked [--write]` | the user's REAL locks/forks from `engines/` vs `baseline-locked.json` | ~1 min |
| `node _test/regress/ui.js <scene>` | headless UI scenes (menubar, prefs, nopadlocks, toast, …), screenshots in `_test/regress/ui-shots/` | ~30 s each |

## Brush locks: how to change a brush

- Every brush / style is locked to a frozen engine copy (spec: `docs/superpowers/specs/2026-11-20-brush-locks-design.md`). Lock controls live only in Edit › Preferences › Brush locks.
- One-brush change: `python autoupdate.py --fork 'cybersigil|spire'` (quote the key), run `--as-locked --write`, edit the printed `engines/fork-*.js`, run `--as-locked` — only that key's cases may change. Never ask the user to unlock.
- Before editing `brushes.js` itself: `python autoupdate.py --snapshot`. Plain `run.js` tests live code only.
- Never reshape a preset through a `brushVersion` migration in `app.js` (it overwrites locked graphs).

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
