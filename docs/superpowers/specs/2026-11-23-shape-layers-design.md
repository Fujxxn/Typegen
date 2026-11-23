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

## The dot
One dot on the selected shape (Move tool or the Shape layer tool, upright shapes only):
| Hold | Drag | Does |
|---|---|---|
| nothing | in / out / around | rounder / spikier / more or fewer sides (drag locks to one axis after 5 px) |
| Alt | pull out | tail, its tip under the pointer; let go inside the shape: no tail |
| Ctrl | in / out | bigger / smaller hole |
| Ctrl Alt | in / out | deeper / no notch |
| Shift | | no stops |
Stops: corners oval, round, soft, rounded, sharp, star, sparkle; hole thick / medium / thin; notch small / medium / deep. A stop shows a blue ✓. Wheel on the dot: sides. Hovering the dot shows arrows for what each direction does; holding Ctrl / Alt near the shape shows that combo's arrows.

## The panel
Hold Ctrl or Alt for 350 ms while pointing at the selected shape: the panel opens with that combo's row lit; letting go closes it (unless the pointer is on it). Press and hold the dot without moving: the whole panel opens and stays (Esc or a click elsewhere closes it). Rows: Corners (slider, stop chips), Sides (− / +), Tail (none and five directions), Hole, Notch, Colour.

## Making one
Shape layer tool (U in design mode, in the artboard button's group): drag a box (Shift: square) or click for a 160 px square. A new shape is selected, so the dot is there at once.

## Out of scope for now
UI polish, the "do this" suggestion strip, Edit points / SVG drop, the dot on rotated or warped shapes (the panel still works through the dot's hold only when upright).
