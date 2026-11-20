# _test/: tests, rigs and tools

This folder holds scripts only. Renders go to `passes/<topic>/` (default `passes/renders/`), data goes to `training-data/<topic>/`, and reference pictures live in `references/<topic>/`.
Many comments here still use pre-reorg paths (`_test/sigil-refs/…`, `_test/rib-out/…`). The mapping table is at the end of the root `CLAUDE.md`.

## What kind of script is it

| Kind | How it runs | Files |
|---|---|---|
| **Node unit tests** | `node --test _test/*.test.js` (seconds). They load the engine headless through `sigil-load.js` | `locks`, `seed-deck`, `sigil-growth`, `lettering`, `material`, `map` `.test.js` |
| **Regression rig** | `node _test/regress/run.js [--only id,id] [--write] [--locks \| --fork \| --as-locked]`. Headless Edge, pixel-exact against `regress/baseline.json` | `regress/run.js` (driver), `regress/rig.js` (in-page), `regress/cases.js` (stroke fixtures), `regress/plug.test.js` |
| **UI scenes** | `node _test/regress/ui.js <scene> [--shots]`. Scenes are listed in `SCENES` (ui.js) and run by the `scene === …` branches in `regress/rig.js` | screenshots → `regress/ui-shots/` (not versioned) |
| **Python tests** | `python -W ignore -m unittest _test/test_autoupdate.py` | watcher, `--fork`, `--snapshot` |
| **In-app rigs** | loaded into the running app (localhost); most send real pointer events into glyph E and need the save server (launch config `typegen-rib`, `savesrv.py`, port 5211) | `circuit`, `iron`, `irongates`, `wing`, `wingfit`, `outline`, `ribcage` (+ `ribband`, `ribspine`, `ribstress`, `ribtuck`), `sigil-styles`, `snap`, `fork`, `overdraw`, `demofit`, `joints-layout`, `lettering-rig` |
| **Reference matching / measuring** | compare renders with `references/…` | `marble-closeup`, `marble-stretch`, `snap-closeup`, `snap-measure`, `sigil-measure`, `sigil-recreate`, `measured`, `side.py` (render beside reference), `blade-seeds`, `iron_trace.py` |
| **Stress sheets** | many seeds / unsteady hands | `sigil-stress`, `ribstress`, `snap-finish-stress`, `snap-wobble` |
| **Snap brain training** | Node; reads and writes `training-data/snap-brain/`. `snap-brain-ship.js` writes the root `snap-brain-data.js` | `snap-brain-{node,train,rl,teach,teach-ends,memory,focus,merge,ship}.js` |
| **Tools** | `node _test/tools/map.js [--check]` | writes the code map `docs/map/` |

## Rules

- A new rig goes here as `_test/<topic>.js`, with a first-line comment saying what it does and how to run it. Other sessions find rigs by that comment.
- Never write outputs into `_test/`. Use `passes/<topic>/` or `training-data/<topic>/`.
- `regress/baseline.json` changes only on purpose: `--only <id> --write` for a case you meant to change, never a blanket `--write` to make a failure go away.
- `--as-locked` uses `regress/baseline-locked.json` and the user's real `engines/`. Run `--as-locked --write` before editing a fork and `--as-locked` after.
