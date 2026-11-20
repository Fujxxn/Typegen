# Menu Bar and Preferences Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Photoshop-style menu bar replaces the logo menu and top chips; brush lock controls move off the main screen into Edit › Preferences › Brush locks.

**Architecture:** A DOM `#menuBar` in index.html with menus rendered by the existing `openPop` (app.js ~2545). A `<dialog id="prefsDlg">` follows the `#addDlg` pattern. The lock row UI reuses `lockToggle` / `lockKeysOf` / `Locks.*` (app.js ~3996–4100, locks.js). The padlock call sites are deleted.

**Tech Stack:** Plain browser JS/CSS, run from file://. Headless Edge UI scenes (`_test/regress/ui.js`, `rig.js ?regress&ui=<scene>`), Node `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-20-menu-bar-preferences-design.md`

## Global Constraints
- **Menu contents and order**, exactly as listed in the spec (File / Edit / View / Window / Help). Every item keeps its existing action and conditions.
- **Preferences shortcut:** Ctrl K (or Ctrl , if K is taken, noted in the report).
- **Unlock confirm text and buttons stay exactly as in `lockToggle`.**
- **Toast text:** `Some locked brushes are drawing with the current code. See Edit › Preferences › Brush locks.` Shown at most once per session.
- **No clickable lock control on the main screen.**
- **Existing shortcuts unchanged.**
- **Nothing positioned from the top may sit under the bar.**
- **No git.** Back up every file before editing it as `backups/<name>.pre-mbN-2026-11-20.<ext>`. Keep app.js CRLF. Bump the `?v=` tags of edited scripts and styles.
- **Must stay green:** `node _test/regress/run.js` (OK 35), `--locks`, `node --test _test/locks.test.js`, `node --test _test/regress/plug.test.js`, and the other `_test/*.test.js`.

## Review Focus
1. **An open menu plus a keyboard shortcut** (e.g. Ctrl Z while File is open): the shortcut still works and the menu closes. Test in Task 1.
2. **Zen mode (`\`) hides the bar too**, and bringing the interface back restores it. Test in Task 1.
3. **Preferences open while a lock changes elsewhere** (e.g. Claude's fork arrives on reload, or a preload resolves): the rows update live. Test in Task 2.
4. **Keys outside `allKeys`:** a brush the user created, or a retired style still in use. These still get a row. Test in Task 2.
5. **Shortcuts and Tab-hold while Preferences is open:** Tab/B/N etc. don't leak through to drawing, and Esc closes the dialog. Test in Task 2.

---

### Task 1: Menu bar

**Files:** Modify `index.html` (replace `#chipLeft`/`#chipRight` with `#menuBar`), `app.js` (`#menuBtn` handler ~2705 becomes per-menu item builders; zen toggle), `styles.css`. Test: new scene `menubar` in `_test/regress/rig.js` + `ui.js`.

**Interfaces:**
- Produces:
  - `menuItems(name: 'file'|'edit'|'view'|'window'|'help') -> item[]`: the same item shape `openPop` takes.
  - `openMenu(name)` / `closeMenu()`.
  - `#menuBar [data-menu=<name>]` titles.
  - The Edit menu has a `Preferences…` item that calls `openPrefs()`. `openPrefs` is a stub in Task 1 (`toast('Preferences — coming next')`) and gets replaced in Task 2.
- The ids `#fontName`, `#modeSeg`, `#buildTag`, `#zoomBtn`, `#helpBtn` and `#exportBtn` keep their ids and handlers, moved into the bar.

- [ ] **Step 1:** Add the UI scene `menubar`. It asserts:
  - `#menuBar` exists, and `#chipLeft`, `#chipRight` and `#menuBtn` don't
  - the titles read exactly `File, Edit, View, Window, Help`
  - opening each menu lists the spec's labels, in order
  - with File open, hovering Edit switches to Edit
  - Esc closes the open menu
  - Ctrl Z dispatched with a menu open still undoes (history length drops) and closes the menu
  - `\` hides `#menuBar`, and pressing it again shows it
  - every top-anchored panel's `getBoundingClientRect().top` is ≥ the bar's bottom
- [ ] **Step 2:** Run `node _test/regress/ui.js menubar`. Expected: FAIL.
- [ ] **Step 3:** Implement the bar: about 32px tall, using the app's dark chrome tokens, with the layout from the spec. Bump the tags.
- [ ] **Step 4:** Run the scene, `run.js` and the node tests. Expected: all pass. Save a screenshot as `_test/regress/ui-shots/menubar.png`.
- [ ] **Step 5:** Back up (done before editing). Write the report.

### Task 2: Preferences › Brush locks, remove the padlocks, warning toast

**Files:** Modify `index.html` (add `<dialog id="prefsDlg">`), `app.js` (`openPrefs`, the brush-locks page, removing `lockMake` from the catalogue ~5352 / Switcher ~5060 / `api.padlock` ~4094, the toast), `nodes-ui.js` (drop the `#brushLock` slot use ~750), `styles.css`. Test: scenes `prefs` and `nopadlocks`; update the old padlock scenes in `ui.js` to the new location.

**Interfaces:**
- Consumes: `openPrefs()` from Task 1's Edit menu; `lockToggle(keys, name)`, `lockKeysOf(brush)`, `Locks.allKeys`, `Locks.differs`, `Locks.warnings`, `Locks.diskStatus`, `Locks.onChange`, and the Switcher's display-name lists.
- Produces: `openPrefs(page = 'locks')`; `#prefsDlg .lock-row[data-key]`, each with a `.lock-switch` and a `.lock-state` whose text is one of `Locked`, `Unlocked`, `Private copy`, `Missing`, `Update available`.

- [ ] **Step 1:** Write the scenes.
  - `prefs` asserts:
    - Edit › Preferences… and Ctrl K both open `#prefsDlg` on the `Brush locks` page
    - there's one row per key of every brush: Cyber sigil grouped with its style rows, Blade shown as `Blaydz`, Ribcage shown with its 4 styles
    - a user-created brush and a retired style that a stroke still uses each get a row
    - turning off Spire's switch shows the exact confirm; `Keep locked` leaves it locked; `Use updated code` unlocks Spire only (Bramble's row still says `Locked`)
    - turning it on again locks it with no confirm
    - `Lock all` locks everything
    - the footer shows `Locks.diskStatus`
    - a lock change made from outside while the dialog is open (`Locks.unlock(key)`) updates that row
    - Tab, B and N pressed while the dialog is open don't change the tool or open the Switcher, and Esc closes the dialog
  - `nopadlocks` asserts zero lock controls on the main screen: the catalogue cards, the node editor header, the Switcher cards and the brush list.
  - A toast scene asserts that adding a key to `Locks.warnings` and then redrawing shows the exact toast once, and that a second warning in the same session shows nothing.
- [ ] **Step 2:** Run `node _test/regress/ui.js prefs nopadlocks`. Expected: FAIL.
- [ ] **Step 3:** Implement. Delete the padlock call sites. Remove `api.padlock` and `#brushLock`, or leave them unused only if something else still needs them. Leave `lockMake` only if Preferences reuses it. Make sure plug.test.js still passes.
- [ ] **Step 4:** Run all scenes, the rigs (`run.js`, `--locks`) and the node tests. Expected: all pass. Save `prefs.png` and `nopadlocks.png` screenshots.
- [ ] **Step 5:** Write the report.
