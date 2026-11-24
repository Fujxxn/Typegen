# Move tool lag in design mode: causes, fixes, and what Blender does

2026-11-24. Measured with `node _test/tools/perf.js move` (test layers) and
`node _test/tools/perf.js moveproj --project <file.typegen.json>` (every layer of a real project dragged 24 steps).
Headless Edge, `--disable-gpu`, 1400×900. While other sessions save files the page reloads itself mid-run; run on a
copy of the folder then (`--root <copy>`). Times are from a pointer event to its painted frame; 16.7 ms is one frame at 60 Hz.

## What was slow

The user's project (the desktop program's saved state) has three drawing layers with 48, 144 and 144 brush strokes,
each with a Volume modifier, plus a text layer and a relit picture.

| Layer dragged | Before | After |
|---|---|---|
| ink, 48 strokes + Volume | 634 ms a step (worst 698), release 342 ms | 17 ms (worst 21), release 46 ms |
| ink, 144 strokes + Volume | 4,331 ms a step (worst 4,828), release 2,422 ms | 17 ms (worst 18), release 74 ms |
| ink, 144 strokes + Volume | 4,648 ms a step (worst 4,732), release 2,393 ms | 17 ms (worst 23), release 66 ms |
| text | 17 ms | 17 ms |
| picture (relit) | 17 ms | 17 ms |

Test layers (`move` scenario), before → after:

| Layer dragged | Mean | Worst | Layer Style misses in 24 moves |
|---|---|---|---|
| word, Array 14 + Volume | 40 → 16.6 ms | 84 → 22 ms | 25 → 0 |
| word, glow + bevel + shadow, Array 40 | 17 → 16.5 ms | 28 → 18 ms | 24 → 0 |
| plain word beside them | 17 → 16 ms | 30 → 19 ms | 24 → 0 |
| ink, glow + Array 6 | 19 → 16.7 ms | 36 → 18 ms | 24 → 0 |

## Causes

1. **A dragged drawing layer was traced again on every step** (the user's lag, by far). The Move tool shifted every
   stroke by a unit on each pointer move (`shiftGlyph`) and called `glyphChanged`, which drops the layer's traced
   contours (`designChanged` → `designCache.delete`). Every brush stroke then went through the engine again
   (`buildContours`), and mid-drag results are never kept (`layerPath`: `if (!drag) designCache.set`). The pointer press
   and a plain click did the same once.
2. **A dragged layer's Layer Style and Effects stack ran from scratch on every step.** `fxPaint` keys results by the
   layer's settings, which include `x` / `y`, so each step was a miss. During any drag other than pan / zoom it also
   keeps nothing (`keep = false`: no `FX_CHAIN`, no `FX_CACHE`). So Volume, Array and glow were redone in full every frame.
3. **A heavy layer that was not being dragged could be redone every frame too.** If its cached result had been dropped,
   `keep = false` meant the result worked out during the drag was never stored, so it missed on every frame (seen in
   the `plain` drag before the fix: 24 misses from a neighbour).

## Fixed (commits "Move tool: …")

- **A layer moved whole slides its finished picture** (`fxMovePaint`, `fxMoveOf` in `app-design.js`; a one-line `fxGrab` hook in
  `fxPaint`'s `put`). During a plain Move drag (a box layer moved whole, or a drawing layer), the layer's Layer Style
  result from the drag's first paint is drawn shifted by how far it has gone. The exact result is worked out when the
  pen lifts; `move` checks it equals a paint from nothing kept (`…ExactAfter true`). Layers whose look depends on where
  they sit are left out: `plane`, `behind`, `occlude`. Resizing, turning, skewing, distorting and warping are unchanged.
- **During a Move drag the other layers' results are kept as usual** (`keep` in `fxPaint`).
- **A drawing layer slides while dragged and its strokes shift once, on release** (`app-pointer.js` `case 'move'`,
  `paintLayer` translate, `endDrag` in `app-finish.js`). It works like an artboard drag (`drag.inkOff`). The press no
  longer drops the traced contours, and a click without moving adds no history step and traces nothing. Font mode's
  Move tool is unchanged. `move` checks the strokes moved by the dragged amount and that undo puts them back.

- **On release, a drawing layer moved whole keeps its traced contours, shifted** (`inkShifted`, `inkMoved` in
  `app-design.js`, called from `endDrag`). *Blender keeps an object's evaluated mesh when only its matrix changes.* Some
  brushes depend on where they are drawn (Snap snaps to the font's guides), so every release is tested first. A few of
  the layer's strokes (one per brush, up to 4) are traced at the old place and the new one. Only when the new outline
  is the old one moved, to within 1e-6, are the whole layer's contours shifted; otherwise every stroke is traced again,
  as before. The user's 144-stroke layers: release 1,150 → 66–74 ms, and the kept contours equal a full trace from
  nothing. `perf.js inkshift` runs every Cyber sigil style and variation and the plain pen through it, and a shift
  was never wrong. These are traced again because their look depends on position: Bramble, Spire, Marble, Snap moved
  up or down, Thorn › Spike, and Web › Cells moved sideways. The risk left: a brush whose position dependence shows only
  in strokes outside the sample.

## New: dragging selected strokes is slow again (another session's work in progress)

`app-strokes.js` (uncommitted when this was written) makes a Move-tool press **on a stroke** select it, and a drag then
moves only the selected strokes (`drag.k === 'strokes'`). The whole-layer move now starts only from a press off the
strokes. `strokeDragMove` calls `designCache.delete(l)` on every step, so the whole layer (all 144 strokes, not only
the selected ones) is traced again on each move: the same seconds-a-step lag as before, and now on the usual gesture.
Fix along the same lines: while dragging, paint the selected strokes' contours translated (or trace only the selected
strokes and keep the rest), and on release try `inkShifted` on the moved strokes.

## Still slow, proposed (not built)

Ranked by gain for this user, with the Blender technique each borrows.

1. **Translation-free cache keys.** Strip `x` / `y` from `fxContentKey` and key `rel` by the layer's own origin. A layer
   moved by whole device pixels would then reuse its result even after release, and a nudge with the arrow keys would
   be instant. *Blender: separate transform and geometry update tags.* It needs care with patterns and cut-by layers
   that do depend on absolute place.
2. **Editing a stroke on a big layer.** Every change still retraces all 144 strokes (`designChanged` drops the whole
   layer). Cache contours per stroke and rebuild only the changed one. *Blender: the depsgraph re-evaluates only what
   depends on the changed value; batch caches rebuild only changed parts.*
3. **Viewport-only quality for Volume and big Arrays.** A per-modifier "show in viewport" toggle and a lower viewport
   level (fewer bevel steps, coarser trace while editing, full on export), plus a project-wide Simplify switch.
   *Blender: modifier Realtime toggle, Subdivision viewport levels, Scene › Simplify.*
4. **Box display for heavy layers while dragging** (optional): draw a heavy layer as its bounding box or last picture
   while anything moves. *Blender: Viewport Display › Display As Bounds / Wire.*

## How Blender stays smooth (sources)

- The depsgraph updates only what depends on the changed value. Its Transform and Geometry components are separate;
  only geometry changes tag GPU buffers for rebuilding. https://developer.blender.org/docs/features/core/depsgraph/
- Updates report transform and geometry apart: `is_updated_transform` / `is_updated_geometry`.
  https://docs.blender.org/api/current/bpy.types.DepsgraphUpdate.html
- The 2016 depsgraph proposal: moving an object should not invalidate its VBOs, and evaluated data is kept on the
  graph's ID nodes. https://code.blender.org/2016/12/dependency-graph-proposal/
- Modifier Realtime (viewport) and Render toggles, Edit Mode / On Cage display:
  https://docs.blender.org/manual/en/latest/modeling/modifiers/introduction.html
- Subdivision Surface has separate Viewport and Render levels:
  https://docs.blender.org/manual/en/latest/modeling/modifiers/generate/subdivision_surface.html
- Scene › Simplify caps subdivision, child particles, texture size and volume resolution for the viewport:
  https://docs.blender.org/manual/en/latest/render/cycles/render_settings/simplify.html
- Display As Bounds / Wire for objects that slow the viewport:
  https://docs.blender.org/manual/en/latest/scene_layout/object/properties/display.html
- GPU batches are built on demand and kept per mesh: https://archive.blender.org/lists/bf-blender-cvs/2016-October/091166.html
  During edit-mode transforms, only part of the batch cache is updated:
  https://archive.blender.org/lists/bf-blender-cvs/2021-July/160685.html
- Cheaper drawing while navigating: Cycles viewport Pixel Size, viewport samples and denoise start, and EEVEE temporal
  reprojection.
  https://docs.blender.org/manual/en/latest/render/cycles/render_settings/performance.html ,
  https://docs.blender.org/manual/en/latest/render/cycles/render_settings/sampling.html ,
  https://docs.blender.org/manual/en/latest/render/eevee/render_settings/sampling.html

None of these pages says in so many words that a G move skips the modifier stack, or that a move updates only a
matrix uniform. Both follow from the separate transform and geometry components; that reading is ours.
