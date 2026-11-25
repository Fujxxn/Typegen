# Shapes and fills (PSD phase 3)

Part of `2026-11-24-psd-led-design.md`.

## What the files hold (measured over 137)

822 shapes in 58 files: 588 rounded rectangles, 90 rectangles, 75 ellipses, 22 lines, the rest free paths (28 with no origin);
800 of one subpath, all "add", all closed, at most a few dozen knots. Every fill a solid colour. 751 have a stroke switched on,
nearly all of width 0; solid, centred (2 outside), butt, mitre, one dashed. 281 fill layers: 274 solid, 6 gradient (5 files), 1
pattern. 172 shapes store no pixels. So: live rectangles with real corner radii come first, free paths are the general case.

## Decisions

1. **A new kind of layer, `vec`** (Vector shape), beside the live shape (`shape`, polygons and stars, unchanged): a box layer
   `l.vec = { t: 'rect', r: [4] } | { t: 'ellipse' } | { t: 'line' } | { t: 'path', subs }`. Radii are in units and stay when the box is
   resized; a path's points are in fractions of the box. Subpaths: add, subtract, intersect, exclude.
2. **One fill type** (`paint.js`): a solid colour (`l.color`), none, a gradient (linear, radial, angle, reflected, diamond; ends in
   box fractions; stops with colour, opacity, midpoint), a pattern (Layer Style's). `l.paint` on `vec` and `shape` layers. Text and
   drawings keep Layer Style's Gradient Overlay, which does the same for them.
3. **Stroke** `l.stroke` on both: width, inside / centre / outside, caps, joins, dashes, opacity, colour or gradient.
4. **Fill layers** are rectangles the size of the artboard (or of everything): Layer › New fill layer › Solid colour, Gradient, Pattern.
5. **Gradient tool** (Shift G): drag on a shape or fill layer: its gradient runs from the press to the release; on anything else
   a new gradient fill layer. With it (or the Move tool) the selected layer's gradient shows its line, ends and stops: drag
   them, click the line for a new stop, drag a stop off to delete it.
6. **Point editing**: the Edit points and Pen tools work on a selected vector shape through a stand-in drawing (`vecInk`), so
   every gesture of theirs works; a rectangle or ellipse becomes a path at the first edit.
7. **Photoshop's shapes open live**, not as pictures: rectangles, rounded rectangles (its own radii), ellipses and paths, with fill
   and stroke, and gradient fill layers. Those with a feathered or faded vector mask, inverted, or disabled stay pictures.
   The score says whether that is as near as the stored pixels.

## In the app

Tools beside the Shape layer tool (its button's list, Shift U steps): Rectangle, Ellipse, Line. Corner dots inside the selected
rectangle (drag: all four, Alt: one). Properties › Shape: size of the corners, Fill, Stroke, gradient stops. Convert to path;
Combine shapes (add, subtract, intersect, exclude) of several. SVG: real paths, strokes and linear / radial gradients. Growth
and Material work on them.

## Checks

`vecshape.test.js`, `paint.test.js`, `ui.js vector`, the gallery, `ui.js psd`, the score of every file before and after.
