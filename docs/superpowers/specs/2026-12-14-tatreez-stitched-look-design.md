# Tatreez: the Stitched look — design

Second look for a Tatreez layer, brought forward from the brush's second round (spec
`2026-12-14-tatreez-brush-design.md` › Stitch look). Approved by the user on 2026-12-14: "make each of those look
like realistic stitches or thread material… it needs to look ultra realistic".

## Why

The Chart look is flat squares on a grid: right for counting, wrong for seeing what the piece will be. The user
wants every stitch to read as real embroidery floss on real cloth, close enough to a photo to mock up a finished
piece, a dress panel or a cushion.

## Goals

- Every full cross is two real stitches: the bottom leg `/`, then the top leg `\` over it (the stitcher's order).
  Each leg is floss: 1–3 strands, each a twisted cylinder of plies, with the twist visible, a soft sheen running
  along the thread and lit from one light direction. The top leg casts a little shadow on the bottom leg where it
  crosses. Ends sink into the cloth's holes (darker, tucked). Half stitches are one leg; backstitch (when it lands)
  a straight leg between holes.
- Small hand irregularity, seeded per cell so it never changes on redraw: a little width, tension, angle and twist
  phase variation; never so much that a stitch leaves its cell.
- The cloth is real cloth under the piece: **linen** (evenweave, the stitch worked over two threads, the weave's
  threads visible with slubs) or **aida** (blocks with holes at the cell corners). Holes sit exactly on the cell
  grid. Stitches cast a soft shadow on the cloth.
- Settings per layer, no presets (memory *No presets*): look (Chart / Stitched), cloth (linen / aida), cloth colour,
  strands (1–3), sheen, light angle, cloth margin around the piece (cells; 0 = stitches only).
- Shows on the canvas, in the layer's PNG / picture exports and thumbnails (they draw through the same paint), and
  on a stitched contact sheet of the motifs for review. The printed stitch chart stays symbols.

## Non-goals

- No 3D thread simulation, no WebGL requirement: it is drawn in 2D canvas from cached thread pictures, so it is
  fast enough to work in.
- No change to the Chart look, the chart export, the cell map, or what is counted.

## Anti-goals

- A look that only looks right at one zoom: it must read as thread close up and as a stitched textile from afar.
- Stitches that blur cells together or change what the chart counts.
- Slow drawing: a 200 × 200 piece must still pan and draw while stitching.

## Approach (chosen)

Considered: (a) a per-pixel shader (WebGL) rendering thread geometry every frame — the most realistic close up but a
second renderer to keep exact, and slow to start; (b) drawing each strand with canvas paths per cell per paint —
simple but 40,000 cells × strands is far too slow; (c) **cached thread pictures**: for each thread colour, screen
cell size and a handful of variants, draw one full cross, one `/`, one `\` once at device resolution into a small
canvas (strands, plies, sheen, shading, crossing shadow, tucked ends, drop shadow as alpha), then stamp them per cell
with `drawImage`, seeded variant + tiny jitter per cell; the cloth is a cached pattern tile aligned to the grid.
(c) chosen: realistic where it is seen, one draw call per cell, and the pictures follow zoom (rebuilt per screen
cell size, in steps) so close up stays sharp. Under ~4 screen pixels a cell it falls back to a textured square in the
thread's average colour on the cloth's average colour.

## Data

`l.tzLook = { look: 'chart' | 'stitched', cloth: 'linen' | 'aida', clothColor, strands, sheen, light, margin }`,
one look (`defineLook`), cleaned, saved, copied with the layer; missing = the Chart look as today.

## Where

New `app-tatreez-stitch.js` (after `app-tatreez.js`): the thread pictures, the cloth tile, the stitched paint;
`tzPaint` hands over to it when the look is Stitched. Controls: the canvas menu (Chart / Stitched) and Properties
rows for a Tatreez layer.

## Realism check

Review against reference photos of real cross-stitch / tatreez close-ups kept in `references/tatreez/` (user's
own, or found and downloaded with the user's OK), side by side with renders in `passes/tatreez/stitched/`, listing
differences per round (memory *Review rounds: 10 differences*), and measured where it can be: leg width per cell,
sheen contrast along a leg, shadow reach, hole size.

## Left to the builder

Ply count and twist pitch, the exact shading model, variant count, the zoom steps for rebuilding pictures, the cloth
tile's size — all judged against the references.
