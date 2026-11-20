# Menu bar and Preferences — design

2026-11-20 · approved by the user ("do it")

## Why
The user wants the brush locks to protect their finished brushes. Nobody should be able to flip one by accident while drawing ("I don't want people to be accidentally messing around with things they don't need to unless they wanna really go for it"). The lock controls therefore leave the main screen and move behind a deliberate path: a Photoshop-style menu bar → Edit › Preferences › Brush locks.

## Goals
- A thin, full-width menu bar replaces the logo menu (`#menuBtn`) and the two floating top chips (`#chipLeft`, `#chipRight`).
  - Left: the app mark, then the menus.
  - Middle: the font name and the Font/Lettering switch.
  - Right: the build tag, zoom, `?`, and Export.
- The menus redistribute today's logo-menu items. Each item keeps its existing action and conditional rules (the trace items, Export PNG vs .otf, Remove character, and so on):
  - **File:** New blank font, New pixel-style font, Import a font to edit…, Trace over an image… / Remove tracing image, Magnetic tracing toggles, Open project…, Save project (Ctrl S), Export
  - **Edit:** Undo (Ctrl Z), Redo (Ctrl Shift Z), Preferences… (Ctrl K)
  - **View:** Show grid, Show reference letter, Hide interface (\\)
  - **Window:** Seed library…, Edit brush nodes… (N)
  - **Help:** Shortcuts and gestures (?)
- The menus behave like Photoshop's:
  - click a title to open it; while a menu is open, hovering another title switches to it
  - Esc, a click outside, or choosing an item closes it
  - the keyboard shortcuts stay as they are
- **Preferences** is a modal window with a page list on the left. For now it has one page, **Brush locks**:
  - Every brush in `font.brushes` gets a row. Styled brushes (Cyber sigil, Ribcage) expand to one row per style key, using the Switcher's display names (Blade shows as "Blaydz").
  - Each row shows its state: Locked / Unlocked / Private copy (fork) / ⚠ missing frozen copy / "update available" (`Locks.differs`). It has a switch.
  - Turning a switch off uses the existing confirm (`lockToggle`, same text and buttons). Turning one on locks with no confirm.
  - A "Lock all" button; the disk-sync status (`Locks.diskStatus`) sits in the footer.
  - The page updates live through `Locks.onChange`.
- The padlocks are removed from the main screen:
  - the brush catalogue cards (app.js ~5352)
  - the node editor header (`api.padlock`, nodes-ui.js ~750, `#brushLock`)
  - the Switcher style cards (app.js ~5060)
  - the brush list
- When `Locks.warnings` gains a key, show one toast per session: "Some locked brushes are drawing with the current code. See Edit › Preferences › Brush locks."

## Non-goals
- Lock behaviour, private copies (forks), the disk mirror, and Claude's fork workflow are all unchanged.
- No other Preferences pages yet.
- No new menu items beyond what the logo menu holds today, apart from Preferences.

## Anti-goals
- Any lock control left clickable on the main drawing screen.
- Shortcuts that stop working.
- The bar covering the canvas or the panels: everything that was positioned from the top moves down by the bar's height.

## Approaches
There is one sensible way. A real DOM menu bar reuses the existing pop-menu renderer (`openPop`) for the dropdowns and the existing `<dialog>` pattern (`#addDlg`) for Preferences. Keeping the floating chips and adding a bar on top was rejected: it would show two competing tops. Putting locks into a right-click menu was rejected: it's still one stray click away on the main screen.

## Calls left to the builder
- Exact bar height (about 32px), colours, and type, matching the app's dark chrome tokens in styles.css.
- Whether Ctrl K is free. If it isn't, use Ctrl , (comma) and note it.
- Zen mode (`\`) also hides the bar.
- Phone-width behaviour isn't required: this is a desktop app.
