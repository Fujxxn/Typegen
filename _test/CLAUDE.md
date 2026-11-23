# _test/: tests, rigs and tools

This folder holds scripts only. Renders go to `passes/<topic>/` (default `passes/renders/`), data goes to `training-data/<topic>/`, and reference pictures live in `references/<topic>/`.
**Start with `node _test/check.js`** (fast tier, ~10 s; `--full` for everything). See the Checks section in the root `CLAUDE.md`.
Older comments and docs still use flat or pre-reorg paths (`_test/ribcage.js`, `_test/sigil-refs/…`). The mapping table is at the end of the root `CLAUDE.md`.

## Layout

| Folder / file | What it is | How it runs |
|---|---|---|
| `check.js` | runs the project's checks by tier, one summary line each | `node _test/check.js [--unit\|--render\|--ui\|--full] [-v]` |
| `*.test.js` | Node unit tests: `locks`, `seed-deck`, `sigil-growth` (slow, ~2.5 min), `lettering`, `material`, `map`. They load the engine headless through `sigil-load.js` | `node --test _test/*.test.js` |
| `sigil-load.js` | loads `brushes.js` in Node (for tests and Node scripts) | `require('../sigil-load.js')` from a subfolder |
| `test_autoupdate.py` | watcher, `--fork`, `--snapshot` | `python -W ignore -m unittest _test/test_autoupdate.py` |
| `savesrv.py` | static server that also takes `POST /save/<name>.png` into `passes/renders/` | launch config `typegen-rib` (port 5211) |
| `regress/` | pixel-exact regression (`run.js` driver, `rig.js` in-page, `cases.js` fixtures, `baseline.json`) and UI scenes (`ui.js`, `SCENES`; screenshots in `ui-shots/`, not versioned); `fixtures/`: small sample files a scene reads (`example.heic`, libheif's example) | `node _test/regress/run.js [--only id,id] [--write] [--locks\|--fork\|--as-locked]`, `node _test/regress/ui.js <scene> [--shots]` |
| `tools/` | `map.js` writes the code map `docs/map/`; `bump-version.js` bumps `?v=` tags in `index.html` (also the Claude Code hook); `perf.js` times the running app on a real clock (headless Edge over DevTools); `restore-locks.py` puts `engines/locks.json` and `engines/forks-applied.json` back from the desktop program's own saved font after a bare rig page (or another open Typegen page) overwrote the mirror: `python _test/tools/restore-locks.py` | `node _test/tools/map.js [--check]`, `node _test/tools/bump-version.js <file>\|--changed\|--check` |
| `rigs/` | **in-app rigs**, loaded into the running app (localhost). Most send real pointer events into glyph E and need the save server: `circuit`, `iron`, `irongates`, `wing`, `wingfit`, `outline`, `ribcage` (+ `ribband`, `ribspine`, `ribtuck`, which import `/_test/rigs/ribcage.js`), `ribmatch` (draws the REAL locked Ribcage, forks applied, along the loop reference's own centre line for `measure/rib_profile.py`), `ribdraw` (how smoothly a Ribcage stroke draws: grown a little at a time and built as the app builds it while the pen moves, then as it lifts; per-move times, `cross: true` for a stroke crossing another; run after `ribmatch` so the real locks apply), `sigil-styles`, `snap`, `fork`, `overdraw`, `demofit` (+ `measured.js` data), `joints-layout`, `lettering-rig`, `material-look.html`. `ribgpu` is a Node driver (PowerShell: `node _test/rigs/ribgpu.js [--profile\|--aslocked\|--software\|--auto]`): Ribcage on the CPU against the graphics card, timings and pixel differences, pictures in `passes/ribcage-gpu/`. `real-materials` is a Node driver (`node _test/rigs/real-materials.js [--ppu 30] [--light -0.8]`): the ten real materials (gold, brushed steel, patina, car paint, marble, walnut, jade, leather, concrete, velvet) on one mask, sheet in `passes/materials/`; `--all` renders every material in `PRESETS` over a striped backdrop (`all-sheet.png`). `pvsame` is a Node driver too (`node _test/rigs/pvsame.js [--ribgpu on\|--aslocked\|--software\|--electron]`): every Switcher preview and hold-B picture made by the picture worker (`app-pvwork.js`) and on the page, compared byte for byte | see each file's first comment |
| `measure/` | **matching against references**: `marble-closeup`, `marble-stretch`, `snap-closeup`, `snap-measure`, `sigil-measure`, `sigil-recreate`, `blade-seeds`, `side.py` (render beside reference), `iron_trace.py`, `rib_profile.py` (Ribcage against the loop reference by number: both unrolled along one centre line, then line density, lines per body width, line direction, pockets and claw reach row by row, one score; `python _test/measure/rib_profile.py <render.png> --tag <name>`, strips in `passes/ribcage/`) | see each file's first comment |
| `stress/` | **stress sheets** (many seeds, unsteady hands): `sigil-stress` (Node: `node _test/stress/sigil-stress.js [seeds]`), `ribstress`, `snap-finish-stress`, `snap-wobble` | |
| `snap-brain/` | **Snap brain training** (Node). Reads and writes `training-data/snap-brain/`. `snap-brain-ship.js` writes the root `snap-brain-data.js` | `node _test/snap-brain/snap-brain-<step>.js` |

## Rules

- A new script goes in the folder for its kind, with a first-line comment saying what it does and how to run it. Other sessions find scripts by that comment, and `_test/CLAUDE.md` lists them.
- In-app rigs load each other by URL from the site root (`/_test/rigs/…`). Node scripts in a subfolder climb two levels to reach the project root (`path.join(__dirname, '..', '..')`).
- Never write outputs into `_test/`. Use `passes/<topic>/` or `training-data/<topic>/`.
- `regress/baseline.json` changes only on purpose: `--only <id> --write` for a case you meant to change, never a blanket `--write` to make a failure go away.
- `--as-locked` uses `regress/baseline-locked.json` and the user's real `engines/`. Run `--as-locked --write` before editing a fork and `--as-locked` after.
- Open a rig page as `http://localhost:5211/?regress=1`. Without `?regress` the page posts ITS lock table (a fresh profile: everything locked to the live engine, test brushes included) to the running watcher, which overwrites `engines/locks.json` until the user's own Typegen posts again.
- Don't run two headless-Edge checks at once (`run.js`, `ui.js`): they can time out.
