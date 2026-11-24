# Mode registry — design (2026-11-24)

## Why

Typegen has four modes (Design, Font, Lettering, 3D). Behaviour was picked per mode by ~50 dispatch checks of the form
`if (designing()) … else if (lettering()) … else <font>`. Adding the 3D mode meant finding and patching each of them
(and wrapping `menuItems`, `exportMenu`, `essQuickExport`); one missed check silently runs font mode's code. The next
mode or workspace should be cheap, and a missing piece should fail loudly.

## Goals / non-goals

- Goal: each mode declares what it shows and handles through named hooks; the dispatch sites read the hook.
- Goal: a mode missing a required hook is reported at start-up and throws when called, never falls into font mode.
- Goal: move concern by concern, one commit each, behaviour unchanged.
- Non-goal: the ~150 feature gates (`designing()` meaning "this design-only feature exists": artboards, guides,
  transform, text, shapes…). They default to off in an unknown mode, so they stay as they are.
- Anti-goal: a big move of design / font / lettering code into new files while other sessions edit them.

## Approaches

1. **Hybrid (picked).** `defineMode(id, hooks)` merges hooks from any file. The concern files keep their per-mode code,
   now written as that mode's hook (e.g. `app-status.js` defines the `status` hook of Design, Font and Lettering); the 3D
   mode's hooks all live in `app-mode3d.js`, replacing its wrappers. A start-up check lists what a new mode must supply.
2. One file per mode: all of a mode's hooks in its own file. Neater to read, but moves much code in files other
   sessions are editing.
3. Leave the checks, add an `assertMode()` default to each else-branch. Cheapest, but a new mode still means touching
   every site.

## Design

- `app-modes.js` (root, loaded just before `app.js`, so `app.js` can register too): `MODES`, `MODE_HOOKS` (each hook `required` or with a `fallback`),
  `defineMode(id, hooks)`, `modeOf(id)` (throws on an unknown mode), `modeHook(name, ...args)` (throws on a missing
  required hook), `modesCheck()` (called from `app-boot.js`: logs and throws for every missing required hook).
- Hooks moved, in order: `windows(id)` + `preset` (app-dock.js); `status()` (app-status.js); `picture(scale)`,
  `quickExport()`, `exportItems()`, `exportButton()`, `fileExports()` (export / print / copy picture);
  `ownsPlainKeys()` + `keys(e, k)` (app-ui.js, app-commands.js, app-hud.js); `menus(name, items)` +
  `canvasMenu(e)` (app-ui.js). Second round: `draw()`, `fit()` (app-canvas.js), `inkBox()`, `zoomRange()`
  (app-finish.js), `ink()` = `G()` and `changed(what, cp)` (app.js), `svg()` (app-svg.js), `toolOk(t)`, `pieTools()`,
  `paletteTools()` (app-ui.js, app-commands.js). Font-only features test `inFont()` by name.
- `app-mode3d.js`: `defineMode('3d', {...})` replaces the `menuItems` / `exportMenu` / `essQuickExport` wrappers.
- Still per-mode checks, all safe in a new mode: the design feature gates, `syncMode`'s body classes, the pointer's
  design branches (the 3D view takes the pointer before them), the material target in app-lettering.js.
