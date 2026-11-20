# Pencil style, per-brush strips, one Cyber sigil — short design (2026-11-18)

Approved in conversation ("Yes, build it").

## Why
- A hand-drawn punk-sticker look (reference: red letters, scribbled black pencil line, pink halo) should be drawable in Typegen.
- The strip above the toolbar showed the Cyber sigil stroke kinds for every node brush; each brush should show its own tools.
- "Cyber sigil" and "Cyber sigil — precise" were two presets for one job.

## Approaches considered
1. Pencil as a brush only: gives the letter shapes, but ink is one colour, so no red / pink. Rejected as the whole answer.
2. Pencil as a material only: colour, but letters stay whatever brush drew them. Rejected as the whole answer.
3. **Chosen: both.** A "Pencil" brush (the hand-cut letter shapes, works in Font mode and export) plus a "Pencil" material in Lettering mode (fill colour, graphite line, halo).

## Design
- **Pencil brush**: new line-drawing node `pencil` ("Hand-cut line"): the stroke is redrawn as a few straight runs with hard mitred corners, uneven width, flared slanted ends and slightly unsteady sides. A tap makes a star. Preset `pencil`.
- **Pencil material** (`material.js`, type `pencil`): from the ink mask and a distance map: halo (dilated mask) in the halo colour with a thin graphite rim, fill in the tint, a thick grainy graphite line on the ink edge. Settings: fill colour, halo colour, halo width, line width, grain.
- **Strip**: built from the nodes of the brush in hand. Load (flow) node -> the six stroke kinds + Precise. Rib sweep -> Claws / Spines / Bands. Every brush: an Adjust sheet with the sliders of the nodes it has (table `BAR_NODE_ROWS`). Kind keys only act on brushes with a Load node.
- **Cyber sigil precise**: per-stroke flag `pc`; Smooth is capped at 0.15 for such a stroke. Hold Tab = precise while held, tap Tab = keep on/off. Preset `cybertrace` removed; saved strokes that used it become `cybersigil` + `pc`.

## Non-goals
- Colour in Font mode or in exported fonts.
- Changing Circuit, Ironwork or Wing blade strips.
