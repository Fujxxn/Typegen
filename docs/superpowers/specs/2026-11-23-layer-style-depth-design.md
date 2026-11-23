# Layer Style window: Depth Map, Picture tools, search and groups — design

## Why

Text behind a subject (depth sliders) feels hidden and awkward. Today its controls sit in a popup behind a
16 px unlabeled icon that exists only on a picture's options bar, three clicks deep, in a menu that closes
when you look at the canvas; and after "Put text behind" the sliders live on a copy of the photo, not on the
layer you were working on. The user wants every picture/depth setting in the **Layer Style window** (F), and
that window bigger, searchable and grouped into collapsible categories.

## Goals

- All Picture tools settings move into the Layer Style window. The Picture tools popup goes.
- A **Depth Map** category whose header, when clicked, opens its main settings; items under it:
  1. Relight
  2. Plane Projection (text *or* a picture laid on a surface of the photo), working properly with text
  3. Behind Subject
  4. Light from Picture
- Collapsible categories, a search box, a bigger resizable window.
- Fix what makes it unintuitive: settings stay on the layer you picked, nothing vanishes by tab, the way in
  is visible.

## Non-goals

- No change to how Photoshop styles render, to the brush Processor, or to the vision models.
- No new depth effects (Depth Blur, Depth Fog were offered; not in this round).
- Switcher, Variant Switcher and held-key brush modes untouched.

## Anti-goals

- A second copy of any control (window *and* popup *and* Properties). One home: the window.
- Old projects drawing differently. Files with the copy-layer setup, `l.occlude`, `l.warp` from an earlier
  surface placement, `l.mask`, `l.relight`, `l.lightFrom` keep their look.

## Approaches

- **A. Layer Style window (chosen by the user).** One window for every effect, already has OK / Cancel as
  one undo step, Preview, and a nav list that can grow categories.
- B. Back to a Properties › Depth panel. Always visible, but the user wants it with the effects.
- C. Keep the popup, make it bigger and labelled. Still closes while you look; still split across layers.

## The window

*Update 2026-11-23: commit 8b1b245 (another session) already made the window 860 × 760, resizable, with
foldable categories (`FX_CATS`, `FX_ITEM_CATS`), counts, search (`FX_WORDS`, Ctrl F) and remembered folds. What
is left from this section: Depth Map and Picture categories, categories that do not vanish with the Element
tab, and the ways in. Depth Map's header: the caret folds, the name opens its main settings.*

- Default 860 × 640 (fits the screen), corner-resizable, size and place remembered (`typegen.fxdlg`). Nav
  column ~220 px.
- **Search box** at the top of the nav: filters rows by name and by keywords (e.g. "shadow", "depth",
  "perspective", "cutout"); a category with a match opens; Esc in the box clears it, a second Esc cancels.
- **Categories** with ▸/▾ headers and a count of items switched on; open/closed remembered per category.
  Order: Styles · Depth Map · Picture · Typegen · Brush. A category with nothing for this layer is not shown.
- The Element / Layer tabs stay, but no category disappears with the tab: picking an item that belongs to
  the Layer scope switches the tab itself.
- Ways in: F / Shift F as now; right-click on a picture or text › **Layer Style… (F)**; the picture's
  options-bar button becomes a labelled button ("Picture") that opens the window on Depth Map, and still
  shows model progress (click cancels).

## Depth Map

Shown for a photo, and for any text / ink / picture layer that has a photo below it (the photo it uses:
the nearest visible picture below, changeable in each item's pane by a Picture menu).

**Header (click the name): main settings.** The pane opens straight on the depth sliders, no toggle first:
**Nearest / Farthest / Soft edge**, then Show depth map, Detect again (progress in the pane, Cancel), and the
source (model or iPhone Portrait). Depth is detected the first time the pane opens.

- On **text / ink / a picture above a photo**: the sliders are its **Behind Subject** band (item 3): moving
  one switches it on; the header's checkbox switches it off. Plus the Picture menu.
- On **the photo itself**: the sliders are its depth band mask (the old "Keep only the near part" part).

1. **Relight** (on the photo): the relight menu's settings as a pane (type sun / point, angle, height,
   strength…, find the photo's own light). The point-light handle on the canvas stays.
2. **Plane Projection** (on text or a picture): "Click a surface" button → the click step as now
   (`surfacePlace`). The layer is then **attached to the plane**: it keeps
   `l.plane = { layer, plane: {a,b,c}, u, v, size }` (centre on the photo in its 0..1 frame, width as a
   fraction of the photo) and its corners are worked out from that every time it draws. So typing, changing
   size or font, Move-dragging (slides along the surface), and resizing all keep it on the surface in
   perspective. Pane: Picture, Click a surface again, Size, Hide behind nearer things (today's `l.occlude`),
   Detach (keeps today's corners as a plain distortion). Works for picture layers the same way.
   Old files: `l.warp` + `l._surf` load as plain distortion as today; nothing is converted silently.
3. **Behind Subject** (on text, ink, or a picture above the photo): its settings are the header's sliders
   (above); the row is there so search finds it and its checkbox shows it is on. Hides the layer where the
   photo is nearer than the depth band: Picture, Nearest / Farthest / Soft edge. Drawn as a cut on the layer (like
   `occludeCut`), so no copy layer. Old copy-layer projects still draw the same; nothing is converted.
4. **Light from Picture** (on text / ink): moves here from the Typegen group, same settings.

## Picture category (photo layers)

Remove background, Select object (the click step starts from its pane), Mask (its parts, add / subtract /
intersect, Grow, Soft edge, Invert, Clear), Erase (starts its paint step), and the three endings as buttons
where they apply: Mask this layer, Cut out to a new layer, Put text behind (which now adds Behind Subject to
the nearest text instead of making a copy).

## While a click step runs

Select object, Erase and Click a surface need the canvas. The window steps out of the way (hidden, its
changes kept, still one undo step) and comes back on the same pane when the step ends or is cancelled.

## Checks

UI scenes: existing `depth`, `mask`, `cutout`, `select`, `relight`, `surface`, `surface-curved`, `erase`,
`fxwin`, `fxkeys` updated to go through the window; new scenes for search + categories, Behind Subject, and
Plane Projection surviving retype / resize / move on text and on a picture. `node _test/check.js --ui`.

## Calls made by Claude (check these)

- Picture tools popup removed; the options-bar button opens the window instead.
- "Put text behind" adds Behind Subject to the text instead of making a photo copy.
- Light from Picture moves from Typegen to Depth Map.
- Window 860 × 640, resizable; category order as above.
- The window hides during click steps rather than staying open over the canvas.

## Left to the builder

Keyword list for search, exact pane layouts, icons, how the Picture menu names photos, scene details.
