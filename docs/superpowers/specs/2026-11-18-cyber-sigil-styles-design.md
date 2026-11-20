# Cyber sigil styles: design (2026-11-18)

## Why
The user has five cybersigilism references (a hollow scroll vine, a ring of cells with finials, a solid thorned
crescent, a sword with a lobed web and radiating needles, a scratchy needle piece with stretched membranes). They want
to draw in that genre with Cyber sigil and have pieces taken from different references still read as **one design**.

Today Cyber sigil only shapes thickness (Load, Room, Melt). Every thorn, curl and web has to be drawn by hand.

## What the references share (the rules the brush must keep)
1. One long carrier line; everything else hangs off it.
2. Growth leaves the carrier at a shallow angle, curves the way the carrier travels, and thins to a point.
3. Detail piles up where strokes meet and is sparse elsewhere; long needles escape into empty space.

They differ in growth vocabulary (thorn, scroll, web) and in ink weight. Mixing vocabularies is fine. Mixing ink
treatments is what makes a drawing look pasted together.

## Goals
- A style picked once and kept: hold Tab on Cyber sigil, choose a style, every stroke after that uses it until changed.
- Each style adds the growth of its reference family by reading the drawing (ends, bends, joints, neighbours).
- Strokes of different styles in one glyph look like one hand drew them.
- A recognisable sigil in the genre from roughly five to ten strokes.

## Non-goals
- Strict radial symmetry or repeat tools (the ring reference). Cells are in scope only as "fit the gap between two strokes".
- A hollow pen-outline look (first reference). Thin means a thin solid line here. The existing Outline effect can be
  put on the brush afterwards if wanted. **(My call, not the user's: check this.)**
- An "automatic mix" style that chooses vocabulary by itself. Possible later; the user asked for a menu.
- Tracing or stamping pieces lifted from the images.

## Anti-goals
- Existing Cyber sigil drawings must not change. A stroke with no style is the plain blade, exactly as today.
- No growth that ignores the drawing (the match log records that thorns grown blind fall apart).

## Approaches
1. **Styles on Cyber sigil, growth made as extra strokes at layout time (chosen).** A stroke carries its style. When
   the glyph is built, each styled stroke produces derived child strokes (thorns, curls, bridges). The children go
   through the same linking and the same Load / Room / Round / Melt chain as drawn strokes, so they get their thickness,
   taper and joint webbing from the one rule everything else uses. That shared chain is what makes it one design.
   Same shape as the Ribcage style menu (`ui.ribStyle`, `st.sty`, `ribHudOpen`) and the Wing blade child pieces.
2. A separate new brush. Rejected by the user: they want it on Cyber sigil.
3. Rewire the preset with Branches / Rib sweep / Outline. Rejected: none of them reads gaps or joints, so webs and
   cells are out of reach, and blind thorns are a known failure.
4. A library of motifs traced from the references. Rejected: collage look, and the user steered away from tracing.

## Design

### Name: the Switcher
The hold-Tab card is called **the Switcher** from here on, in conversation, docs, help text and comments. It is the
card the code already calls `wingHud` ("the switcher" in its comment); Ribcage and Wing blade use the same one. This
doc says "card" below for the thing on screen; it is always the Switcher.

There are two of them, as on Wing blade today (the user uses both):
- **the Switcher** (hold Tab): the category, here the style.
- **the Variant Switcher** (hold Shift + Tab): variations of whatever the Switcher has picked. In code this is the
  `'sub'` group of `wingHudOpen`.

### Variations (the Variant Switcher; the lists are my proposal)
Holding Shift + Tab on Cyber sigil opens the Variant Switcher for the style in hand. The pick sticks per style and is
saved on the stroke with it (`st.sty` as `style|variant|amount`). Each variation is one reference's way of doing
that style, so this is where the five sources are told apart:

| Style | Variations |
|---|---|
| Thorn | **Spike** (crescent: short, straight, stiff) · **Hook** (needle piece: thin arcs that curve back) · **Cross** (needle piece: a spike each side at the same point, like a small cross) |
| Scroll | **Hook** (vine: an open hooked end) · **Spiral** (a tighter full curl) · **Pair** (vine: two curls budding from one point) |
| Web | **Lobes** (sword: fat bridges, round holes) · **Cells** (ring: evenly spaced dividers, a finial outside each) · **Membrane** (needle piece: hair-thin bridges, stretched holes) |
| Blade, Precise | None; the Variant Switcher shows the style name and "no variations". |

The first variation listed is the default.

### Picking a style (decided by the user)
- With Cyber sigil in hand, **holding Tab opens the style card** beside the pointer, the same card Ribcage uses
  (`wingHud`): list on the left, a live sample and one line of text on the right. Scroll or click to choose; let Tab go
  to draw.
- The choice sticks (`ui.sigilStyle`) until changed, and is saved on each stroke (`st.sty`), so changing style later
  does not restyle what is already drawn.
- The style also shows as a choice row on the status strip.
- **Precise is an entry in the same card (decided by the user):** the original blade, kept exactly where it is drawn,
  for tracing. Holding Tab no longer switches Precise on by itself, and the separate Precise switch on the strip goes;
  the strip's style row shows it instead. Picking Precise sets `st.pc = 1` on new strokes as today, so saved precise
  strokes and `ui.precise` from old sessions keep working (an old session with Precise on opens with the Precise
  style picked). Precise adds no growth. Help text, the strip hint and the brush blurb are updated to match.

```
 hold Tab
 ┌──────────┬──────────────────────────┐
 │  Blade   │  Cyber sigil style       │
 │  Precise │  [ live sample ]         │
 │ ▸Thorn   │  Thorn                   │
 │  Scroll  │  Spikes on the outside   │
 │  Web     │  of bends and at joints  │
 └──────────┴──────────────────────────┘
```

### The styles (my proposal)
| Style | Reference | What a stroke gets |
|---|---|---|
| Blade | (today) | Nothing added. The default. |
| Precise | (today) | Nothing added, and the line stays exactly where it is drawn. |
| Thorn | crescent, needle piece | Short straight spikes on the outside of each bend, sparse on straight runs; a cross of spikes where strokes meet; a free end runs on into a needle. |
| Scroll | vine | A free end curls into a hooked scroll sized to the room it has; small curls bud off the inside of long bends, often in pairs. |
| Web | sword, ring, needle piece | Where the stroke runs near another stroke, curved bridges span the gap. Melt already webs each bridge joint, so the gaps come out as lobed cells. An even, narrow gap gives a regular row of cells; a widening gap gives a fan. A few needles radiate past the outer stroke. |

Shared by all: growth leans the way the stroke travels, is densest near joints and thins out along free runs, and
never crosses another stroke (it is shortened to fit, as Wrought iron scrolls are).

### Ink follows thickness (decided by the user; the mapping is my proposal)
There is no ink setting. The stroke's thickness decides, per stroke:
- **Thin:** fine hairline growth, more of it, longer and curlier, needle ends.
- **Thick:** solid black growth, fewer and heavier pieces, small holes punched where the mass is widest, strong
  webbing at joints.
- In between it scales smoothly. Child pieces are always thinner than their parent (existing Load behaviour), so a
  thick carrier with fine growth off it, as in the sword reference, happens by itself.

### One control
A **Growth** slider on the strip (how much is added), saved with the stroke beside the style. **(My call.)**

### Where it lives
- `brushes.js`: a layout step (working name `sigilGrowth`) that takes the glyph's strokes and returns the derived child
  strokes, deterministic from each stroke's seed. Called at glyph build before `linkStrokes` (app.js near line 549).
  Children use the stroke kinds that exist (`thorn`, `thread`, `claw`, `body`) wherever those fit. Children are not
  stored; the eraser and move tools only ever see the drawn strokes.
- `app.js`: `ui.sigilStyle`, style written to `st.sty` on draw (near line 1386), the Tab card (beside `ribHudOpen`),
  the strip row, load/save, a `brushVersion` step. The Tab-for-Precise handlers go.
- The Cyber sigil preset's nodes do not change, so no saved brush needs migrating.

### Settled after the builder check (all my calls)
- **Order:** two passes. Link the drawn strokes first (`linkStrokes` produces the joints, room and webs growth needs),
  grow the children from that, then link drawn strokes and children together. The "before `linkStrokes`" wording
  above means before the final link.
- **Children never change a drawn stroke.** They add no Load to their parent and squeeze nothing through Room, whatever
  their width (a flag on the child; the code already treats a child under 0.4x its host's width this way in
  `lightPair`). A Blade stroke next to a styled stroke therefore renders exactly as it does today.
- **Child thickness is set by `sigilGrowth`**, as a share of the parent's thickness where the child roots. The preset
  keeps `branching: 0`, so Load does not slim branches by itself; the earlier "existing Load behaviour" line is wrong.
- **Limits:** at most 250 children per glyph, and drawn strokes plus children stay under the 400-stroke limit of
  `measureStructure`; past the cap, growth thins out evenly rather than stopping at one stroke. While a stroke is
  being dragged (`BR.setQuick`) its growth is not shown; it appears on release. Growth of finished strokes is cached.
- **Which brushes:** every brush with a Load (`flow`) node gets the Switcher styles, the same test Tab uses today
  (`flowOf`), so copies of Cyber sigil work too.
- **Growth amount:** saved in `st.sty` as `style|variant|amount` (for example `thorn|hook|0.6`), the way Ribcage packs its options.
  Range 0 to 1, default 0.6.
- **Thorn spikes stay straight:** children of the Thorn style skip the peel-and-heel that `linkStrokes` gives a
  hand-drawn `thorn` stroke.

## Left to the builder
- Exact geometry and numbers for each piece (spacing, lengths, angles, hole sizes, the thin/thick curve).
- How gaps between strokes are found for Web (the Room data already measures the nearest neighbour along a stroke).
- Whether holes are made as shapes or as carved strokes (`carve` kind exists).
- Card icons and sample drawings.

## How it is checked
- A rig in `_test/` that draws a fixed set of short gestures per style and renders them, at a thin and a thick size.
- Each style is compared with its reference **by looking at the render**, in rounds of ten listed differences, fixing
  them and rendering again. Scores are a check only.
- A mixed test: one glyph using all three styles at two sizes must read as one drawing.
- Old projects open unchanged: a render of an existing Cyber sigil glyph before and after is identical.
- Each round is logged in `brush-match-log.md`.
