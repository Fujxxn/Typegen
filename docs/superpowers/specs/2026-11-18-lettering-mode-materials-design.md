# Lettering mode with materials — design

Approved 2026-11-18. Built the same day.

Change made during the build, at the user's request: shading is a PBR model. The material has Colour, Roughness and
Metalness (in place of Gloss); Chrome, Liquid and Plastic are presets of it. Height is a round tube in pixels.

## Intent
Typegen today makes fonts: flat outlines, exported as `.otf`. The user wants lettering that looks like it
is made of something (chrome, liquid, plastic). Their observation: materials look wrong on vector fonts and
realistic on hand-drawn lettering. So materials arrive together with a separate mode for hand-drawn
lettering, where one word is typed, kerned, drawn over by hand, and each letter is placed freely.

## What the user said (theirs)
- A separate mode for fully hand-drawn typefaces.
- Type a word, adjust kerning, then draw over it.
- Drag, place, transform and rotate each letter anywhere.
- Materials such as chrome, liquid, plastic.
- Repeated letters are each their own drawing, "but override should be possible".

## Goals
- Switch between Font mode (everything that exists today) and Lettering mode.
- In Lettering mode: type a word, get faint guide letters, change the gaps between them.
- Draw over the guides with every existing brush tool.
- Move, scale and rotate each letter as an object.
- Apply one material to the piece and see it live.
- Export the piece as a PNG with a transparent background.
- Save and reopen the piece inside the project file; undo and redo cover it.

## Non-goals
- Materials in Font mode, in the Preview panel, or in the `.otf`. A font file cannot hold them.
- More than one piece per project.
- Several lines of text, text on a path.
- Animated materials, real ray-traced reflection or refraction, user-supplied environment images.
- Pixel-grid tools (pencil, rectangle, fill) in Lettering mode. They belong to the grid font.
- Turning a piece back into font glyphs.

## Anti-goals
- Font mode must behave exactly as before; existing projects load and export identically.
- A material must never look like a flat gradient or a layer-style bevel. If it does not read as a
  lit, rounded object it has failed, whatever the code does.
- No new dependency and no build step. The app stays plain files opened from a local server.

## Approaches

### Where the letters live
1. **Each letter is its own small drawing with its own placement (picked).** A letter holds the same
   data a glyph holds today (`strokes`, `paths`) plus position, scale and rotation. The existing stroke
   pipeline (`buildContours`) runs on it unchanged, so every brush works, and moving a letter moves
   its ink without touching the strokes.
2. One shared layer for the whole word, with each stroke assigned to the nearest letter. Simpler to draw
   on, but strokes that cross two letters have no clear owner, so dragging a letter tears the drawing.
3. Raster painting per letter. Natural feel, but none of the brushes (Ironwork, Wing blade, node
   brushes) would work, and the ink could not be rescaled cleanly.

Picked 1: it is the only one where "drag and rotate each letter" and "all brushes work" both hold.

### How a material is shaded
1. **Height map from the ink, lit per pixel (picked).** Draw the piece's ink to an offscreen mask,
   inflate it into a height map (thick strokes dome up fully, thin strokes stay low), take the slope as
   a surface normal, and light it against a built-in environment. Runs on the CPU in a 2D canvas.
2. The same shading as a WebGL fragment shader. Faster, but adds a second rendering path and a context
   to manage. Kept as the fallback if (1) is too slow.
3. SVG / canvas filter lighting (`feSpecularLighting`, gradients clipped to the ink). Cheapest, and it is
   exactly the fake bevel the anti-goal rules out.

Picked 1 (builder's call, not the user's): it gives real rounded forms, and stroke thickness drives the
shape, which is why it suits hand-drawn ink.

## Design

### Modes
A two-way switch in the top-left chip, beside the font name: `Font | Lettering`. The mode is saved with
the project. Switching never changes data. In Lettering mode the glyph chip, the pixel-grid tool slot,
Typeface style and Preview buttons are hidden; a word field and a Material button take their place.

```
[▦ Font | Lettering ]  My Piece                               [100%] [?] [Export]
                              ┌──────────────────────────┐
                              │  Word: BANANA            │
                              └──────────────────────────┘
          B    A    N    A    N    A        <- faint guides, each one a movable letter
        ─────────────────────────────────   <- baseline
     [ Move | Pen | Brush | Eraser ]   [ Material ]
```

### The piece
Stored on the font as `piece`:

```
piece: {
  text: 'BANANA',
  family: 'sans',              // guide font, one of the existing TRACE_FONTS keys
  showGuides: true,
  letters: [{ ch, x, y, rot, sx, sy, kern, w, strokes: [], paths: [] }],
  material: { type: 'none' | 'chrome' | 'liquid' | 'plastic', depth, gloss, light, tint }
}
```

- Units are the font's grid units, so brush sizes mean the same in both modes.
- `x, y` is the letter's origin on the baseline; `rot` in radians about the letter's centre; `sx, sy`
  scale. `kern` is the extra gap after this letter, used only by layout.
- `w` is the guide-box width; it stands in for a glyph's `adv` (the Ironwork and Wing mirror axis
  uses it). Letters carry an empty `cells` set at run time so glyph code accepts them.
- Letter ink is stored in the letter's own local coordinates, so transforming never rewrites strokes.

### Typing and layout
- Typing lays letters out left to right on one baseline. Each guide's width comes from measuring the
  guide font (as `traceGlyph` already does), scaled so cap height matches `metrics.cap`.
- Editing the word keeps existing letters: letters are matched to the old text by longest common
  subsequence, so inserting or deleting a character keeps every other letter's drawing and placement.
  A deleted character that had ink asks for confirmation.
- A letter that has been dragged, scaled or rotated is "placed" and layout stops moving it. Unplaced
  letters keep following the word. "Reset placement" on a letter hands it back to layout.
- Spaces are gaps, not letters.

### Kerning
With the Move tool, a thin handle sits in each gap between neighbouring unplaced letters; dragging it
left or right changes `kern` and shifts everything after it. `Alt + ←/→` does the same for the gap
after the selected letter. A single "Spacing" slider in the word field sets the overall gap.

### Drawing
- The brush, line, thickness, pen, node and eraser tools work as they do today, on one letter at a
  time: the active letter.
- The active letter is chosen by where the stroke starts: the letter whose guide box contains the
  start point, or the nearest one; the selected letter wins when boxes overlap. (My call: no need to
  select before drawing.)
- Pointer positions are mapped through the letter's inverse transform, so strokes land in local
  coordinates. `G()` returns the active letter in Lettering mode, which is what lets the existing tool
  code run unchanged.
- The guide is a faint filled letter, drawn in the letter's transform. It moves with the letter and
  can be hidden for the whole piece.
- The frame, grid, glyph width handle and metric guides of Font mode are not drawn. One baseline and
  one cap line are shown, faint.

### Placing letters
Move tool: click a letter (its ink or guide box) to select it. The selection shows a box with
- drag inside: move
- corner handles: scale (uniform; `Shift` frees the proportions)
- a handle above the box: rotate (`Shift` snaps to 15°)
- arrow keys: nudge; `Delete`: clear the letter's ink

Right-click a letter: Flip horizontal, Flip vertical, Reset placement, Clear drawing, and the repeat
action below. Rotation and scale pivot on the centre of the guide box.

Overlapping letters merge into one form (my call). All ink is one colour and one material, so there is
no front or back, and no ordering commands. Letters stacked over each other with their own edges and
shadows is a possible later addition, not part of this.

### Repeated letters ("override should be possible")
My reading of the user's words, to be confirmed: every letter is its own drawing by default, and the
user can overwrite the repeats with one of them.
- "Copy this drawing to every A" replaces the ink of the other A's with a copy of this one's. Their
  placement stays their own. It is a one-time copy (my call): afterwards each A is independent again
  and can be changed on its own. There is no live link, so the `link` field above is dropped.
- Copy and paste of one letter's drawing onto any other letter works the same way.

### Brushes and neighbouring letters
Smart brush behaviour (Ironwork joins and collars, Wing blade hubs, Melt, carve) works inside one
letter, exactly as inside one glyph today, and does not reach into the next letter (my call). Doing
so would mean building all outlines in piece space, which breaks free per-letter transforms. Across
letters, ink still merges visually where it overlaps, and Liquid pools it.

### Materials
One material for the whole piece, chosen in a Material panel: None, Chrome, Liquid, Plastic, plus
- Depth: how far the form domes up
- Gloss: how tight the highlights are
- Light: direction, as a dial
- Tint: colour (base colour for plastic and liquid, a cast on chrome)

Pipeline, on an offscreen canvas at screen resolution:
1. Fill every letter's outlines, transformed, into one mask. Overlapping letters merge into one form.
2. Inflate the mask into a height map. Height must follow local thickness: a stroke of any width
   domes across its whole width, with no flat top and rounded rim (that is the bevel look the
   anti-goal forbids). A plain distance transform capped at a radius does not do this. Use an
   inflation that does, for example relaxing `laplacian(h) = -1` inside the mask with `h = 0` at the
   edge, then taking `sqrt(h)`; Depth scales the result. All radii are in grid units so zoom and
   export size give the same look.
3. Normal from the height gradient.
4. Shade:
   - **Chrome**: the normal looks up a built-in environment (bright sky, hard horizon line, dark
     ground, a couple of soft light strips), which gives the banded mirror look. High contrast, thin
     bright rim, tint applied as a cast.
   - **Liquid**: before step 2 the mask is blurred and re-thresholded so nearby strokes pool together
     and corners round off. Translucent tint that deepens with thickness, a strong fresnel edge, and
     small hard highlights.
   - **Plastic**: flat base colour with soft diffuse shading, one sharp specular highlight, slight
     darkening in creases.
5. Output keeps the mask's anti-aliased alpha. An optional soft contact shadow is drawn under the piece.

While a stroke or a transform is in progress the canvas shows plain ink (fast); the material is
re-rendered when the pointer is released, and immediately when a material slider moves at reduced
resolution, then at full resolution on release. With material None the piece renders as flat ink.

### Export, save, undo
- In Lettering mode the Export button and menu item become "Export PNG": the piece cropped to its ink
  plus a margin, transparent background, at 1×, 2× or 4×, with the material rendered at that size.
- `serialize` / `deserialize` gain `piece` and `mode`, with the same strict sanitising the glyph
  strokes get. Projects without a piece load as before.
- Undo and redo already snapshot the serialized project, so they cover the piece once it is serialized.

## Files
- `app.js`: mode switch, `piece` state and (de)serialisation, letter layout, pointer mapping, Move
  tool for letters, Lettering-mode drawing in `draw()`, PNG export.
- New `material.js`: mask → height → normal → shading. Pure functions over `ImageData`, no DOM
  beyond the canvases handed in, so it can be tested on its own.
- `index.html`, `styles.css`: mode switch, word field, Material panel, help text.
- `brushes.js`: no change expected.

## Checking it
- Font mode: an existing project (`Sigil.json`, `cyber-sigil-recreation.typegen.json`) renders and
  exports the same before and after.
- Lettering mode: type a word, draw on two letters with two different brushes, rotate one, kern,
  save, reload, undo through it.
- Materials: the user judges by eye, on thick, thin and overlapping strokes, at 1× and at 4× export.
  Each of the three must be recognisable without its label. The builder may change the pipeline for
  the sake of the look, not only speed. Too slow means more than about 150 ms for a full-resolution
  render of a screen-sized piece on release; past that, move the shading to WebGL.

## Builder's calls already made
- Edit tools pick a letter by ink hit first, then guide box. An open pen path keeps its letter.
- Lettering mode draws on a light backdrop, since dark ink on the dark canvas would be invisible.
- 1× export is 30 px per grid unit, the app's 100% zoom.
- `mode` is saved with the project but is not part of undo snapshots.

## Left to the builder
Exact handle sizes and hit distances, environment map details, default slider values, the height
profile curve, reduced-resolution factor while dragging, panel placement, icon drawings, the margin
and file name of the PNG.
