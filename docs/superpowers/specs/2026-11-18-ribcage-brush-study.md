# Ribcage brush: study of the two references — 2026-11-18

References: `_test/rib-ref-loop.webp` (a big looping body, 736 x 981) and `_test/rib-ref-band.png` (one slanted band, 736 x 981).

## What the pictures are

Both are **outline-only** drawings: one thin, even pen line (about 1.5 px against a body about 130 px wide, so roughly
1 % of the body's width) traced round the edge of an ink mass that is never filled. Nothing is shaded. So the brush makes
an ink mass and hands it to the existing Outline node (the same route as Outline sketch); the look comes from the shape of
the mass, not from the line.

Each body is one long stroke of varying width. The mass inside it is built from a few repeated pieces:

| # | Piece | Where | What it looks like |
|---|---|---|---|
| 1 | **Ribs** | across the whole body | Long curved bars, evenly spaced (about a tenth of the body width apart, bar and gap about equal). Every rib crosses the body at a slant (it is not square to the stroke) and bends, so they read as a row of arcs like a ribcage or feather barbs. All ribs in one stretch lean the same way. |
| 2 | **Claws** | one edge (the outside of the bend) | Ribs do not stop at the edge: on the outer side they run on past it as tapering, hooked points, some short, some up to the body's own width. They hook further the further out they go. The outer silhouette is made by these claw tips, not by a line. |
| 3 | **Spine lattice** | the core, about the middle 60-70 % | Between the ribs, the gap is closed off into holes: rounded, knobbly cells stacked in rows, separated by thin walls (bridges) that run between neighbouring ribs. Holes are elongated along the ribs, so the rib rhythm still reads through the lattice. |
| 4 | **Knobbly inner edge** | the other edge (inside of the bend) | Short rib ends and blobby lumps; a crenellated, dripping edge, never a straight line. |
| 5 | **Spray** | just beyond both edges | Small separate dots and dashes, lined up with the ribs, as if flicked off their ends. |
| 6 | **Comb tail** | where the body narrows | The rib spacing shrinks with the width, so a thin tail becomes a regular comb / ladder of short bars (top right of the loop). The tail ends in one or two long, thin hooks. |
| 7 | **Streak end** (band) | the start of the band | The slanted bars stretch out along the stroke into long parallel streaks with dot trails: the bars turn toward the stroke direction and lengthen. |
| 8 | **Self-crossing** | where the loop passes over itself | No outline separates the two passes; the lattices simply run into each other. The Outline node already joins every stroke into one mass before tracing, which gives exactly this. |

Proportions measured on the loop (body width = B):
rib spacing 0.09-0.13 B; rib thickness about half the spacing near the core, tapering to a point; slant about 0.4-0.7 B of
travel across the full width; claw reach 0.2-1.0 B past the outer edge; lattice holes 0.05-0.2 B, walls about a pen
width or two; spray dots 0.02-0.05 B.

On the band, the bars are Z / S shaped (slant plus a kink in the middle), the band is thinner (about 0.6 of the loop's
B), the edges are lumpy but there are almost no claws, and the start trails into streaks (piece 7).

## How the brush makes it

A new line drawer node, **Rib sweep** (`ribs`, path in, shape out), followed by the existing **Outline** node.

It does not stamp polygons. It measures every point near the stroke in the stroke's own frame:
`s` = distance along the stroke, `u` = distance across it as a share of the half width (-1 .. 1 inside the body).
In that frame each piece above is a simple rule, and all of them are added up as one ink field that is traced
(`isoLoops`, the same tracer Carve uses), so holes, ribs and claws come out as one connected, organic mass:

- **Ribs**: a rib phase that runs along the stroke at one rib per `spacing` x local width (so a narrowing tail turns into
  a comb by itself), shifted by `slant * u + bow * u^2` so ribs cross at a slant and bend. Thickness tapers to a point.
- **Claws**: past the edge the rib keeps going for its own random length and bends more (`hook`). The claws grow on the
  **outside of the bend**, read from the stroke's own curvature, so a loop throws its claws outward without being told.
  On a straight run the side last used carries on.
- **Lattice**: inside the core the gap between two ribs is a hole, cut across by 1-3 bridges at random places; the core's
  edge wall is lumpy (noise), which gives the knobbly spine.
- **Inner edge**: short rib ends plus noise lumps.
- **Spray**: a few small blobs beyond each edge, sitting on the rib lines.
- Everything is shaken by a smooth noise in the stroke frame so edges are knobbly, not geometric.

Outline gets one small change: the size under which a hole is closed over as dust (now fixed at 8 pen widths) becomes a
setting, `dust`. The lattice holes are small and must survive.

Smart behaviour (reads its surroundings):
- claws on the outside of the bend (own curvature);
- spacing follows width, so pressure / Thickness changes become comb tails;
- crossing strokes melt into one lattice (Outline joins the ink).
Next rounds: claws that stop short of another stroke instead of running through it; the streak end (piece 7) as a
gesture at the start of a stroke.

## How it is checked

Rig `_test/ribcage.js` puts a loop shaped like the first reference and a band like the second straight into a spare
glyph and renders them at reference size; rounds compare crops side by side and list differences (see the 10-differences
review routine).
