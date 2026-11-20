# Compress node — short design

Approved 2026-11-18.

## Intent
A node that gives ink the look of a tiny picture squashed and blown back up (the user's three reference
images): staircase edges gone blobby, thin strokes broken into ticks, small gaps closed into slits, a smear
along one axis. The user must be able to add it in the Processor window.

## Goals / non-goals
- One shape effect, `compress`, in the node editor and the Processor.
- Not the colour look (gradient fill, black outline, glow): nodes carry one ink. That belongs to Lettering materials.
- Does not change letter proportions.
- Existing brushes and saved projects are untouched.

## Approaches
1. **Repaint on a coarse grid, enlarge, re-trace (picked).** The real mechanism of the artefact, so gaps close
   and thin strokes break by themselves.
2. Distort outline points (snap to a grid, add noise). Cannot close gaps or break strokes.
3. A pixel filter on the canvas. Not a node, never reaches the Processor or the font outline.

## Design
`compress`: shape in, shape out, listed under Shape effects. Any shape-in/shape-out node is offered by the
Processor automatically (`procSlot`), so no Processor change.

Per stroke (like Dot matrix): liquid ink is set first, the outlines are painted as coverage on a grid of fake
pixels fixed to the page (so neighbouring strokes line up), the coarse picture is enlarged and thresholded,
and the edge is traced with `isoLoops`.

Parameters:
- `pixel` — fake pixel size, in stroke widths.
- `stretch` — above 1 the pixels are tall, below 1 wide.
- `soften` — 0 hard stair-steps (nearest enlargement), 1 blobby (bilinear enlargement).
- `bleed` — moves the threshold: above 0 ink grows and closes gaps, below 0 it thins and breaks up.
- `blocks` — compression noise at the edges, fixed to the page, in blocks of 4 pixels plus per-pixel grit.

## Builder's calls
Defaults, the enlargement factor, noise shape, caps on grid size.
