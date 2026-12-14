# Tatreez brush: motifs, symmetry, tiled fills and stitched letters, for stitch charts

Date: 2026-12-14. Status: design, approved approach (a brush, not a layer kind or a mode).

## Why

The user wants to make **stitch charts** for Palestinian tatreez (counted cross-stitch): charts an embroiderer
can follow, cell by cell, with a thread key and a finished size on fabric. The work is built from real tatreez
motifs: a library of them, any of which can be placed into a piece and becomes part of it as if it had always been
there (snapped to the grid, on the pattern's rhythm, room cleared round it, linked to its neighbours). New motifs are
built with mirror / four-way symmetry, as the traditional ones are. Letters are made from the same grid and motifs,
so a name or a word can be charted too.

In Typegen tools are brushes (memory: *Typegen tools are brushes*, *One tool, not modes*), so all of this is one
**Tatreez brush** in the brush list, with a square cell cursor.

## Goals

1. One shared **stitch grid**: every Tatreez stroke on a layer snaps to the same grid of cells, so separate strokes
   always line up stitch for stitch.
2. A **motif library**: built-in traditional motifs (name, region, meaning), plus the user's own; any can be picked
   and placed.
3. **Placement that blends in**: a placed motif snaps to the grid, lines up with the repeat of a fill it lands in,
   clears a gap round itself in that fill, uses the piece's existing thread colours, and stays live (move / undo it
   and the fill closes up behind it).
4. **Linking**: motifs have join points on their edges; a motif placed or dragged next to another snaps to a
   matching join, so borders, chains and frames grow motif by motif.
5. **Symmetry builder**: draw stitches in one wedge (half, quarter or eighth) and the motif completes itself live;
   save it into the library.
6. **Tiled fill**: a closed stroke is filled with a chosen motif repeated on its rhythm, partial motifs cut at the
   edge (whole cells only).
7. **Letters, both ways**:
   - typed from any installed font, laid onto the grid at a chosen height in cells, then editable cell by cell;
   - hand-built: drawn with the brush in Font mode; each glyph is a stitched glyph, so the alphabet is a Typegen font.
   A typed letter that was fixed by hand can be saved into the hand-built alphabet.
8. **Stitch chart export** (the deliverable): PDF with a symbol per thread, a bold line every 10 cells, centre
   arrows, a thread key with stitch counts, the stitch count across × down and the finished size at a chosen fabric
   count.
9. **Photo to grid**: a photo of real stitching under the grid, the grid lined up to its stitches, each cell's colour
   read into a motif to clean up and save (how the library gets real, traceable patterns).

## Phases (agreed with the user)

- **First build:** the grid and plain stitching, the motif library in the Switcher (with the built-in set), place,
  tiled fill with clearing and rhythm, the symmetry builder, typed letters (*Stitch text…*), the Chart look on the
  canvas, the stitch chart export (PDF + PNG), the square cell cursor.
- **Second round:** linking (`chain`, join points, snapping to joins), the hand-built alphabet in Font mode, photo to
  grid, the Stitched look.

## Non-goals (for this version)

- Stitches other than full cross, half cross and backstitch outline. Couching (tahriri), satin, and the seam
  stitches are later.
- Garment pattern pieces (the qabbeh chest panel, side panels, sleeves as cut shapes). The user can draw those
  outlines and fill them; there is no dress template.
- Thread brands' full catalogues bundled. A thread has a colour and a free-text code (see *Threads*).
- A separate app, a new mode, or a new layer kind.

## Anti-goals (a failure even if it works)

- **Copied charts.** No motif may be taken from a published chart book or pattern shop. Built-in motifs are charted
  fresh from the traditional forms; the user's own are marked as theirs. A motif's source is always recorded.
- **Invented heritage.** No made-up motif names, regions or meanings. Where the meaning is not known, say nothing.
  Motifs the user builds are never shown as traditional.
- **Uncountable output.** Nothing in a chart may fall between cells, overlap, or be a fraction of a stitch (except a
  deliberate half cross). If the screen shows it, the chart counts it.
- **Presets in place of settings** (memory: *No presets*): thread colours are real, editable threads, not themed
  palettes; regions are tags on motifs, not looks.
- Touching `brushes.js` or `helpers.js` (lock-hashed). Everything new lives in its own files.

## Constraints from the code as it is

- **A brush is a node graph** run by a locked engine. New node types come from their own file and are added to every
  engine by `install(engine)` from Locks' `wire()`, as `wildstyle.js`, `geonodes.js` and `artbrush.js` do; the
  picture worker (`app-pvwork.js`) rebuilds factories from their source sent in its message (`m.wild` /
  `TGWildFactory.toString()`), so `TGTatreezFactory` needs its own field there.
- **The engine runs one stroke at a time** (`evalBrush`, brushes.js: `run()` per stroke with only its `pts` / `pr`,
  its `w`, its seed and a fixed `ctx`), sees no custom stroke fields (`st.tz` never reaches it), and rebuilds a
  node's result as `{ contours, blobs, caps, holes, rims }` (extra fields are dropped). Whole-drawing logic lives in
  `brushes.js`, which is off limits. So **the piece is composed app-side** (see *Where the piece is made*), as
  `wildInkPiece` (app-wild.js) composes the Wildstyle look.
- **Brush ink is one colour.** Many threads need an app-side look, as the **Wildstyle look** does (`wildLookOn` /
  `wildLookPaint` in `app-wild.js`, called from `paintLayer` in `app-design.js`, bounds from `inkBounds`).
- **New preset brush**: `TGTatreez.BRUSHES` added to new projects beside `wildBrushes()` in `app.js`; old projects
  get it once through a save mark (`tatreezBrush: 1`, as `wildBrush` does, app.js), add-only. Cases in
  `_test/regress/cases.js`.
- **Cursor**: a row in `CURSORS` / `TOOL_CURSOR` and the choice in `canvasCursor` (`app-cursors.js`).
- **Switcher**: hold Tab is opened per brush in `app-hud.js` (`flowBrush()` → `sigilHudOpen`, `ribOf` →
  `ribHudOpen`, `wingBrush()` → `wingHudOpen`). The Tatreez brush gets its own branch there.
- **PDF**: `pdfwrite.js` (`TGPdf`) builds pages by parsing SVG text (`svgToPage`); the chart is written as SVG per
  page and handed to it. Print sizes in `printmeta.js`.
- App files share one scope: new top-level names must not clash (prefix `tz`).

## Approaches considered

| | Approach | Trade-off | |
|---|---|---|---|
| A | A **stitch layer** kind in Design mode, a library panel | Every design feature for free; another kind of layer and a panel, tools only while it is selected | not chosen |
| B | A fourth **Stitch mode** | Cleanest screen; can't mix with designs, duplicates Design's pages / export, another mode | not chosen |
| C | A **separate app** | Simplest start; loses fonts, PDF, project files, photo tools | not chosen |
| **D** | **A Tatreez brush** in the brush list, square cell cursor, motifs in the Switcher | Fits "tools are brushes"; works in Design, Font and Lettering; the chart needs cells kept beside the ink | **chosen by the user** |

## The design

### Files

| File | What |
|---|---|
| `tatreez.js` (new, root, no DOM, a factory `TGTatreezFactory` for the worker) | the grid maths, motif data and symmetry, tiling, clearing, linking, text to cells, the brush nodes + `install`, `BRUSHES`, the built-in motif library |
| `tatreez-motifs.js` (new, root, data) | the built-in motifs as cell data (kept apart so the maths file stays readable) |
| `app-tatreez.js` (new, between `app.js` and `app-boot.js`) | the stitch look (paint / bounds), placement state, the Switcher branch, the symmetry builder, the user library store, typed letters, photo to grid |
| `app-tatreez-chart.js` (new) | the stitch chart export (PDF) and its menu rows |
| `index.html` | script tags; `tatreez.js` + `tatreez-motifs.js` before `locks.js` |
| `locks.js`, `app-pvwork.js` | call `TGTatreez.install(e)` where `TGWild.install` is called |
| `app-cursors.js`, `app-hud.js`, `app.js` | cursor row, Switcher branch, preset brush (new + add-only step) |

### Data

**Grid.** A layer's grid is fixed by the brush size: the cell is `w` design units square (the brush's size slider =
stitch size), cells counted from the layer's origin `(0, 0)` with cell `(i, j)` covering
`[i·w, (i+1)·w) × [j·w, (j+1)·w)`. All Tatreez strokes on a layer use the **first** Tatreez stroke's `w` (later
strokes are snapped to it; the size slider is shown locked while the layer has stitches, with a *Change stitch size*
command that rescales them all). So the grid is the same for every stroke and every engine, with no shared state.

**Motif** (`TGTatreez` record, JSON):
```
{ id, name, region?, meaning?, source: 'traditional' | 'user' | 'photo', note?,
  w, h,                          // in cells
  cells: [[i, j, t, s]],         // t: thread index into threads; s: 'x' full cross | '/' '\' half | absent = x
  back?: [[i0, j0, i1, j1, t]],  // backstitch segments on cell corners
  threads: [{ color, code? }],   // the motif's own threads, by role order
  sym?: 'none' | 'mirrorX' | 'mirrorY' | 'four' | 'eight',  // how it was built (the builder reopens it so)
  repeat?: [dx, dy, ox?],        // its rhythm when tiled: step across / down, ox: offset of every other row
  joins?: [{ side: 'l'|'r'|'t'|'b', at, kind }],  // link points: cell index along that side, a kind name matched to its own kind
}
```
Built-ins in `tatreez-motifs.js` (source `traditional`); the user's in IndexedDB `typegen-tatreez` and copied into
any project that uses them (`font.tatreez.motifs`), so a project opens anywhere.

**Stroke.** A Tatreez stroke keeps what it is in `st.tz` (cleaned on load like other stroke fields):
```
st.tz = { op: 'stitch' | 'place' | 'chain' | 'fill' | 'text' | 'erase',
          motif?: id, rot?: 0|90|180|270, flip?: bool,
          thread?: t | map,              // stitch: one thread; place / chain / fill: the motif's threads mapped to the piece's
          text?: { s, family, style, rows },   // 'text': the string, its font, its height in cells
          edits?: [[i, j, t|null]] }     // cells set or cleared by hand on top of what the op made ('text', 'fill'), relative to the first point's cell
```
The stroke's points stay as drawn (so the engine still sees a path); `op` is chosen by the gesture (below).

**Threads of a piece.** `l.tzThreads = [{ color, code?, name? }]`: the layer's thread list, the chart's key.
A placed motif's threads are matched to it (same colour within a small distance → the same thread; else added).

### What a stroke does (gestures, one brush)

| Gesture | op | Result |
|---|---|---|
| no motif in hand, drag | `stitch` | the cells the line passes through become crosses in the current thread (a supercover line, so diagonals have no gaps) |
| no motif, Alt drag | `erase` | the cells it passes are cleared |
| motif in hand, click | `place` | the motif placed at the cell under the cursor (its centre cell), turned / flipped as shown |
| motif in hand, drag | `chain` | the motif repeated along the line, each next copy joined to the last at matching join points (or butted edge to edge on the line's main direction when it has none) |
| motif in hand, closed stroke (ends within 1.5 cells) | `fill` | the shape filled with the motif on its repeat, only whole cells inside, partial motifs cut at the edge |
| typed text (see *Letters*) | `text` | the letters as cells |

R turns the motif in hand 90°, Shift R flips it (shown in the cursor). Esc drops it (back to plain stitching).

### Where the piece is made (decision after the builder check)

`TGTatreez.compose(strokes, grid)` is pure (no DOM, no fonts) and runs **app-side** in `app-tatreez.js`, over every
Tatreez stroke of a layer, kept per layer by a key of the strokes (as `WILD_INK_KEPT`). It is the one source of
truth: the stitch look, bounds, picking, SVG, PNG, Rasterize, thumbnails of the layer and the chart all read its cell
map. Every place in the app that asks a layer for its ink asks `tzLookOn(l)` first, as they ask `wildLookOn(l)`
today (paint, `inkBounds`, SVG export, raster, pick). The brush node only draws **one stroke's own cells** (what
the stroke alone would make), which is what the Switcher's and brush picker's previews and locked engines show;
nothing on a layer is ever drawn from it.

**Everything a stroke needs travels with it** (so `compose` needs no lookups, a project opens anywhere, and a
deleted library motif breaks nothing): a `place` / `chain` / `fill` stroke stores a copy of the motif's cells,
threads, repeat and joins in `st.tz.m` (plus the library id for "same as"), and a `text` stroke stores its cells
(`st.tz.cells`), worked out once from the font when it is typed; `text.family` is then only a label (*Retype* works
it out again).

### Making the piece: one pass over all strokes (`compose`)

`compose` takes every Tatreez stroke of the layer **in drawing order** and builds one **cell map**
`(i, j) → { t, s, from }`. Order matters by design: later strokes win a cell, and clearing and linking act on
earlier strokes.

1. Each stroke makes its cells (above), in drawing order.
2. **Rhythm.** A `place` or `chain` whose cursor cell lies inside a `fill` snaps to that fill's repeat (the nearest
   repeat origin), unless Shift was held.
3. **Clearing.** A `place` / `chain` / `text` clears from every *earlier* `fill` the cells of whole fill copies that
   would come within `gap` cells (default 1) of it: a fill copy is taken out whole or kept whole, never chopped, so
   no fragments touch the motif. (Fill copies cut by the fill's own edge stay, as goal 6 says.)
4. **Linking.** A `place` next to an earlier motif (within 2 cells of one of its join points) is moved so that a
   matching join meets it exactly.
5. Later strokes win a cell over earlier ones; `erase` clears.

Since this runs every time from the strokes, moving or undoing a motif closes the fill behind it and opens it where
it lands (goal 3, *stays live*).

**The node's own output** (one stroke): its cells as contours (an X of two crossed bars inset in each cell, half
crosses one bar, backstitch thin bars), so previews show stitches.

### Transforms

The grid must stay countable. On a layer with Tatreez strokes: Move snaps to whole cells; Ctrl T on strokes
(app-stroketf.js) offers only 90° turns and flips (scale, skew, distort and free turns are refused with a short
message); the layer's own turn / warp is refused likewise. *Change stitch size* is the one way to rescale.

### Font mode grid

When the Tatreez brush is used in Font mode, its size is rounded so the em is a whole number of cells (the nearest;
shown as "em = n cells"). All glyphs of the typeface share that grid; Lettering pieces use the typeface's grid.

### Stitch look (app side)

`tzLookOn(l)`: an ink layer with Tatreez strokes. `tzPaint(c, l)` paints each cell in its thread (from the cell map,
kept per layer by strokes + threads, like `WILD_INK_KEPT`), with two looks the user can switch on the canvas menu:
**Chart** (flat cell squares, grid lines, the screen version of the chart) and **Stitched** (crossed thread with
sheen, fabric weave behind, for mockups). Strokes of other brushes on the same layer: plain ink on top, as the
Wildstyle look does. Bounds: the cell map's extent.

### Motif library (the Switcher)

Hold Tab with the Tatreez brush: the Switcher shows motif **categories** (Stars, Trees and plants, Birds, Borders,
Fillers, Letters, Mine); Shift + Tab: the motifs in that category, each with its picture, name and region. Picking
one puts it in hand. A small search field types into names. The current motif and thread show in the brush status
strip. Nothing about the Switcher's existing behaviour changes (memory: *Keep built interactions*): this is a new
branch beside Sigil / Ribcage / Wing.

### Symmetry builder

Canvas menu (Tatreez brush) › *Build motif…*: the view zooms to an empty area on the layer with a square frame
(default 15 × 15 cells, sizes odd so there is a centre cell) and a symmetry choice (none, mirror left-right, mirror
top-bottom, four-way, eight-way). Stitches drawn in any part are mirrored live into the rest; the wedge you draw in
is shaded. *Save to library* asks for a name (and optionally region / meaning / note) and stores it as source
`user`; join points are set by clicking cells on the frame's edge. The motif stays on the layer as a `place`
stroke. An existing motif can be opened in the builder (it remembers its `sym`).

### Tiled fill

As `fill` above. The repeat is the motif's own `repeat` (built-ins have one; for the user's, default is its size
plus 1 cell gap, set in the builder). Brick offset (`ox`) supported for half-drop layouts.

### Letters

- **Typed:** Tatreez brush canvas menu › *Stitch text…*: a string, an installed font (the existing `fontPicker`),
  a height in cells (default 9). The text is drawn into a mask and each cell is on when more than half of it is
  covered (then single-cell spurs and holes are cleaned). Option: *Outline* (edge cells one thread) and *Fill with
  motif* (the motif in hand tiled inside, as a fill clipped to the letters). Then any cell can be changed by hand
  (stored in `edits`). A letter can be saved into the hand-built alphabet.
- **Hand-built alphabet:** in Font mode, glyphs drawn with the Tatreez brush are stitches on the same grid (the
  em is a whole number of cells: the glyph grid is fixed by `font.metrics` and the brush size). The typeface is then
  a stitched font, usable in Lettering mode and as text in designs. *Stitch text…* offers **This font** when it has
  stitched glyphs, and then places those glyphs' cells exactly (no mask), letter-spaced in whole cells.

### Stitch chart export

File › Export › *Stitch chart (PDF)…*, the layer's and the artboard's right-click menus. A chart is of one layer,
or of an artboard's Tatreez layers together when they share one cell size (their threads merged by colour into one
key); with different cell sizes it says so and offers one chart per layer. Settings: fabric count
(11, 14, 16, 18 per inch, or 28 / 32 linen over two), symbols or colour or both, page size (the artboard's print size
when it has one, else A4), cells per page (it splits across pages with 3-cell overlap and page labels). Each page:
the grid with a bold line every 10 cells and numbers every 10, centre arrows, every cell's symbol in its thread's
colour. Last page: the key (symbol, colour swatch, thread code / name, number of stitches, estimated skeins at the
fabric count), the stitch count across × down, finished size in cm and inches, and the motifs used with their
names, regions and sources. Written with `TGPdf`. Also *Stitch chart (PNG)* for a quick look.

### Photo to grid

Right-click a picture › *Read stitches into a motif…*: the picture shown under a grid that is dragged and stretched
to sit on its stitches (two corners + count of cells across), each cell's colour sampled from its middle, clustered
into the fewest threads that keep it (a tolerance slider), and laid down as a new motif to clean up in the builder.
Source `photo`, with a note field for where the photo came from.

### Cursor

`tz` cursor: a square the size of one cell on screen, snapped to the cell under the pointer (drawn on the overlay,
since the OS cursor cannot snap), with a small cross at the pointer. With a motif in hand: the motif's outline in
cells, turned as it will be placed, and its join points; a link that would snap is shown before the press. Below
~4 screen px a cell is too small to show: the square becomes the plain dot.

## Built-in motif library (first set)

Charted fresh for this, cell by cell, from the traditional forms (no published chart copied). Names and regions
only where they are well established; meanings only where widely recorded, else left blank. First set (about 20):
eight-pointed star, Moon of Bethlehem, cypress tree, old man's teeth (border), feathers, chicken feet, tents,
hearts / amulet triangle, wheat ear, rose, the "S" hook border, a cross-band border, small fillers (dots, little
star, diamond). Each with `repeat` and `joins` where it is a border. Colours: madder red as the default thread, with
the user picking others. Each built-in carries `reviewed: false` until the user has looked at it (a contact sheet of
the set, `_test/rigs/tatreez.js`, is made for that review); names stay plain and regions / meanings are left blank
unless well established. (Builder's call; the user did not choose between reviewing these and supplying their own.)

## Threads

A thread is a colour plus an optional code and name the user types (for example a DMC number). No thread catalogue
is bundled; the chart prints whatever code was typed. Nearest-colour matching to a catalogue is a later addition.

## Checks

- `node --test _test/tatreez.test.js`: grid snapping, supercover lines, symmetry, rotation / flip, tiling with
  whole-cell cut, clearing (whole copies only), linking, text to cells, the cell map is the same however often it is
  worked out (and after save / load), later strokes win, motif clean.
- `node _test/regress/ui.js tatreez`: draw, place, chain, fill, undo restores the fill, Switcher picks a motif,
  cursor snaps, chart PDF has the right stitch count and key; screenshots.
- `run.js`: existing cases unchanged; new case `brush-tatreez`.
- Look: `_test/rigs/tatreez.js` → `passes/tatreez/` (chart and stitched looks of a sample piece).

## Left to the builder

- Exact node split (one `tzCompose` node or several), as long as the cell map is built from all strokes in one pass.
- The stitched look's thread rendering, the symbol set (start with ~40 distinct shapes), the PDF layout details.
- The cleanup rule for typed letters at small heights.
- Keyboard keys beyond R / Shift R / Esc / Alt, checked against `registries.md` › Keyboard.
