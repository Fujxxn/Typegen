# engines/: brush-lock disk mirror (written by autoupdate.py)

Spec: `docs/superpowers/specs/2026-11-20-brush-locks-design.md`. Code: `locks.js` (page side) and `autoupdate.py` (disk side).

| File | What it is | Edit? |
|---|---|---|
| `<16 hex>.js` | frozen copy of an engine (`brushes.js` + `helpers.js` as they were when a brush was locked). Its name is the hash of those bytes | **Never.** Changing one byte breaks every lock that points at it |
| `<16 hex>.data.js` | frozen seed data for that engine | **Never** |
| `fork-*.js` | a hand-editable fork of one engine for one brush/style key, made by `python autoupdate.py --fork '<key>'` | **Yes**: this is where one-brush changes go |
| `forks.js` | which keys use which fork (loaded by `index.html`), written by `--fork` | let `--fork` write it |
| `locks.json`, `forks-applied.json`, `token.js`, `.w-*` | runtime state written by the app and the watcher | never; not versioned |

`autoupdate.py` only looks at the files named in the table above, so other files here (like this note) are ignored.
`.ignore` hides frozen copies from Grep/Glob. Pass the path explicitly if you really need to search one.

To change one brush, follow the loop in root `CLAUDE.md` › Brush locks: fork, `run.js --as-locked --write`, edit `fork-*.js`, `run.js --as-locked`. Only that key's cases may change. Never ask the user to unlock.
