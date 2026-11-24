# Shape layers: one dot, keys, a panel (2026-11-23)

## Goal
Live shape layers in design mode that are easy to steer: no hidden settings, no hunting online for a shape.

## Approaches tried (throwaway prototypes in `.superpowers/brainstorm/`)
- A. Clay sculpting with autocomplete: rejected, "very finicky" in everything.
- B. Steady parametric shapes, one dot per job: clean, but many dots.
- C. **Chosen:** one dot. The keys you hold while dragging it decide its job; holding a key or the dot opens a panel with every setting.

## The layer
A box layer, `kind: 'shape'` (like text and pictures, so Move, Ctrl T, snapping, Layer Style, opacity, blend and the Layers panel work as they do for those):
`{ x, y, w, h, color, shape: { n, v, hole, notch, tail } }`
- `n` sides / points, 3..12.
- `v` corners, -1.3..1: below 0 rounder (-1 = fully round, -1.3 = oval), above 0 spikier (star points).
- `hole` 0..0.92: a hole the outline's shape, scaled about the centre (ring, frame).
- `notch` 0..0.9: a V cut into both sides (banner).
- `tail` null or `[fx, fy]`: the tail's tip, relative to the box centre in half-sizes (speech bubble).
The geometry is pure maths in `liveshape.js` (`TGLiveShape`: `contours`, `dot`, `name`, `clean`).

## The handles (revised the same day: four handles replace one dot + keys)
Four handles on the selected upright shape, each with one job and its own icon (the same icon marks its row in the panel):
| Handle | Sits | Drag |
|---|---|---|
| Corners (rounded corner) | just inside the top-right corner | in: rounder, out: pointier; a track of named stops (oval, round, soft, rounded, sharp, star, sparkle) |
| Sides (hexagon) | above the top edge | left / right: fewer / more sides, a row of numbers |
| Tail (speech bubble) | beside the bottom-left corner, then on the tip | out: a tail under the pointer; let go inside: none |
| Hole (ring) | in the middle, then on the hole's edge | out: a hole, its edge under the pointer; back to the middle: none |
Shift: no stops. Wheel on Corners or Sides: sides. Hovering a handle shows its name, what it does, and arrows.

## The panel
Frosted glass beside the shape, with room between rows. At the top, sixteen ready-made shapes drawn by the same maths (square, rounded, circle, triangle, hexagon, star, sparkle, burst, flower, wavy, seal, wavy box, bubble, ring, frame, banner). Then one row per setting: icon, name, value, one control; a row's extra choices (stops, patterns, directions) open only on the row in focus.
Edge: `edge` 'none' | 'wave' | 'zigzag' | 'scallop', `ea` depth 0..1, `ec` waves 3..80; the outline is pushed along its normal by the pattern, whole periods round (a circle with scallops is a Flower, with zigzag a Seal).
A click on a handle opens the panel beside the shape on that handle's row (Esc, x or a click away closes it): Corners (slider, stop chips), Sides (- / +), Tail (none and five directions), Hole, Notch, Colour. Notch lives only in the panel.

## Making one
Shape layer tool (its own toolbar button; U in design mode): drag a box (Shift: square) or click for a 160 px square. A new shape is selected, so its handles are there at once.

## Out of scope for now
The "do this" suggestion strip, Edit points / SVG drop, handles on rotated or warped shapes.
