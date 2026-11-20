# Ironwork brush: design and plan (2026-11-17)

**Why:** the user wants gate / grille patterns (reference: sheet of wrought-iron gates) drawn the way Circuit lines draws
boards: pick an element, draw roughly, and it tidies itself and fits whatever is already there.

## Approaches
1. **A second smart brush beside Circuit lines (chosen).** One node draws everything from a shared layout; the app
   tidies each stroke on release. Same shape as the circuit brush, so nothing existing changes.
2. Extend the Circuit node with iron elements. Rejected: 45° grid routing and drilled pads are the opposite of scrolls.
3. Stamp ready-made ornaments. Rejected: stamps cannot fit the space or join other strokes.

## Design
- Node `iron` ("Wrought iron"), preset brush `ironwork` ("Ironwork"), panel "Ironwork elements" (`#p-iron`), `ui.iron`.
- Stroke kinds: `''` bar, `scroll`, `twist`, `wave`, `hoop` (ring), `frame`, `arch`, `spear`.
- On release (`ironFinish`) the stroke is replaced by its tidy centre line and marked `rt: 1`. Stored points are always
  a real polyline (a ring is stored as its circle), so the eraser and move tools keep working.
  - bar / twist / wave: straight, snapped to 45° steps when close, free ends on the grid, ends near another piece run
    onto its centre line. A wave gets a whole number of half-waves.
  - scroll: smoothed sweep. An end near another piece comes to rest alongside it (tangent) when it arrives at a
    shallow angle, otherwise it stops on its centre line.
  - ring: click = fills the gap it was clicked in (up to a cap); drag = centre and radius, radius snapped to touch.
  - frame / arch: dragged box on the grid; arch has a round top.
  - spear: click near a bar end; it sits on that end and points along the bar.
- On every rebuild (`BR.ironLayout`) joins are worked out again: a scroll end that touches nothing curls into a spiral
  sized to the room it has (it stops where it touches a neighbour); an end that touches something does not curl.
  Collars are drawn at tangent joins and where a curl touches a neighbour (checkbox).
- Iron strokes stay out of `linkStrokes`, like pads.

## Non-goals
Hearts / leaves as elements, mirroring, automatic even spacing of bars.

## Plan
1. `brushes.js`: iron geometry (`ironTidy`, `ironFinish`, `ironLayout`), node `iron`, preset, exports.
2. `app.js`: `ui.iron`, layout in the glyph build, finish on release, load/save kinds, brushVersion 19.
3. `index.html` / `styles.css` / `app.js`: panel, status strip.
4. `_test/iron.js` rig (`ironTest()`), run in the app, look at the result; log the round in `brush-match-log.md`.
