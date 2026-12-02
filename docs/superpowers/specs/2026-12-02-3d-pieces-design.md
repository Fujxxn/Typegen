# 3D pieces: your own shapes as real 3D parts — design

Date: 2026-12-02. Status: draft for approval.

## Intent

The user wants to make designs in the spirit of the chrome references (many blades, each at its own depth and tilt,
twisted, repeated round a centre, swept along curves, mirror metal) from **their own shapes**, not from preset
arrangements. They draw the parts themselves (approach A from the conversation) and want to play freely with them:
arrays, twisting, distorting, following paths. Everything must work on whatever they make: strokes drawn with any brush,
text, shapes, vector shapes, pictures.

Today the rendered (PBR) look lives inside the Volume modifier, a Generate page builds preset arrangements (Spiral,
Radial, Mirrored fan, Concentric) from preset profiles (Arc, Spike, Serrated, Curl), and every existing deform modifier
(Array, Simple Deform, Displace, Wave, Warp…) works flat on the layer's picture: a twist swirls in the page, never turns a
blade over, and after an Array the strokes are one picture, so nothing can give each blade its own depth.

## Goals

1. **Render is its own modifier.** The PBR system (surface, base colour, gloss, emission, thin film; the shared lighting
   and output) moves out of Volume into a modifier **Render** that needs a Volume above it in the stack. Volume does
   depth and bevel only.
2. **Every piece a 3D solid.** Volume makes one solid per piece: per stroke for a drawing layer, per separate part for
   text, shapes, vector shapes and pictures (or the whole layer as one, as today, by choice).
3. **3D modifiers** that act on those solids in real depth, between Volume and Render, in any number and order:
   **Array 3D**, **Twist / Bend / Taper 3D**, **Follow path**, **Displace 3D**, **Randomize**.
4. **Per-stroke placement by hand.** Selected strokes of a drawing can be given their own depth, tilt and turn.
5. **Your shape as a brush.** Any layer's outline can be saved as a **brush shape**; a brush using it draws that shape
   stretched and bent along each stroke, its width by the stroke's width/pressure.
6. **No preset arrangements or profiles.** The Generate page, its profiles and arrangements, File › New spiral array and
   the Text page's "Metal + spiral array" preset leave the UI.

## Non-goals

- The typeface's own Volume (`font.volume`, Font / Lettering modes) stays as it is.
- No mesh editing of single vertices; no gizmo per piece in this round (fields and Randomize only).
- No new lighting or renderer features: Render uses render3d.js / app-volrender.js as they are.
- Brush shapes are not a new kind of layer: they are a brush feature.

## Anti-goals (a failure even if it works)

- Preset recreations of the references creeping back in under other names.
- Theme names (chrome, neon, vortex, blade…) in anything the user reads: names say what a control does technically
  (memory: technical-names-not-themes).
- A slider drag that stutters: changing a 3D modifier on ~100 pieces must stay interactive.
- Old projects changing look: a saved Volume with `render: 'rendered'` must open looking the same.

## Constraints

- No build step; root classic scripts sharing one scope; `?v=` tags; code map; checks as in CLAUDE.md.
- `brushes.js` / `helpers.js` are lock-hashed: never edited. Brush additions go through an `install(engine)` plugin like
  geonodes.js / wildstyle.js, wired by Locks' `wire()` for live, frozen, fork engines and the picture worker.
- Stack modifiers are pixel passes today (`fxLists`, `stkMemo`, `LMOD`); the new 3D modifiers must fit the stack UI
  (Add modifier menu, cards, reorder, console) without a second stack.
- Internal ids of saved data may stay (`volume`, `vortex`, `cs*`); only user-facing text is renamed.
- Old 3D frames with `scene.vortex` keep loading and rendering (app-vortex.js stays as a frame plugin, out of the menus).

## Approaches considered

1. **Flat toolkit, depth at the end** — keep the flat modifiers, add a flat Follow path and per-stroke depth after Volume.
   Smallest, but twists/arrays stay in the page and per-stroke depth is lost as soon as an Array merges the picture.
   Rejected: it cannot produce the reference look.
2. **Every piece a 3D solid, then 3D modifiers (Blender's way)** — chosen.
3. **Your shape as a brush (Illustrator's Art Brush)** — chosen, together with 2: it makes "draw every blade yourself"
   fast, and its strokes become pieces for 2.

The user picked **2 and 3 together**.

## Design

### The 3D run

In a layer's stack, a **Volume** card starts a *3D run*: Volume, then every following card that is a 3D modifier, then
an optional **Render** card. The run is worked out as one pass (Volume's pass looks ahead), and gives pixels like any pass,
so flat modifiers before it shape the input and flat modifiers after it (Drop shadow, Material…) work on its picture.
A 3D modifier or Render not inside a run (no Volume above it, or a flat modifier between) does nothing and its card says
so, with an **Add Volume above** button.

Inside the run the data is a list of **pieces**, each `{ id, mesh (pos, nrm, idx, uv from the flat position), pivot,
xform }`. Each 3D modifier maps pieces → pieces (Array adds copies with ids `<id>#<n>`). At the end the pieces are drawn:
by the flat Volume drawing (volume.js, which must take a per-vertex uv instead of working it out from the position) or,
with a Render card, through the shared rendered scene (app-volrender.js: one scene object per piece, sharing baked
meshes, so reflections between pieces and layers work).

Results are kept per step (as `FX_CHAIN` / `stkMemo` do): changing one 3D modifier redoes only it and those after it;
the traced outlines and extruded solids are kept by content, so moving a 3D slider never re-traces.

### Pieces (Volume)

Volume gets **Pieces: By stroke | By part | Whole** (default: By stroke on drawing layers, By part elsewhere; an old
Volume card loads as Whole so old files look the same).

- *By stroke*: each stroke of a drawing layer is its own piece. **Strokes the brush joins are grouped** (user's decision):
  strokes whose ink the engine connects (joins, merged ink, growths between them: Cyber sigil, Liquid, Ribcage,
  Wildstyle…) form one piece that keeps exactly the look drawn; strokes that do not touch in ink are separate pieces.
  Only possible when no flat modifier is above Volume; otherwise it falls back to By part and the card says why.
- *By part*: the separate connected parts of the pixels above Volume (touching parts are one piece).
- *Whole*: one solid, as today.

Each piece keeps a stable id (stroke id, or its part's order by position) so per-piece settings and random values stay
with it while the user keeps drawing.

### Per-stroke placement

On a drawing layer with selected strokes (`STROKE_SEL`), the Volume card shows **Selected strokes: Depth, Tilt, Turn,
Size** fields, stored on the stroke (`st.d3 = { z, tilt, turn, s }`, saved, copied with the stroke). Applied to that
stroke's piece before the 3D modifiers.

### 3D modifiers (Add modifier › new column **3D**, each with Blender's setting names where one exists)

- **Array 3D** — Count; Offset X/Y/Z (px); Rotation per copy X/Y/Z (°) about a **Pivot** (the layer's centre, or a
  point set by dragging on the canvas); Scale per copy (%). Copies the whole set of pieces.
- **Twist / Bend / Taper 3D** (Blender's Simple Deform on the mesh) — Method; Angle / Factor; Axis (along each piece's
  own length, or the layer's X / Y / Z); Per piece or Whole.
- **Follow path** (Blender's Curve modifier) — Path: a stroke or outline on a chosen layer (or the layer's own first
  stroke); the pieces are bent along it, their length mapped to the path's length; Depth at start / end (px), Twist along
  the path (°), Fit: stretch to the path or keep length.
- **Displace 3D** — Strength, Size, Seed; along the normals, by smooth noise.
- **Randomize** — Seed; ranges for Depth, Tilt, Turn, Spin, Size; per piece (each piece its own draw by its id).

All 3D modifiers: on/off, reorder, duplicate as every stack card; settings `{ type, on, v }` cleaned in `cleanStackList`;
previews in Add modifier's thumbnail cards like the others.

### Render (modifier)

`{ type: 'render', on, v: { surface, tint, rough, glow, film } }`: the surface swatches, base colour, gloss, emission,
thin film; and the folded **Lighting** and **Output** groups (shared `font.design.world` / `.render`, as now). Needs a
Volume above (inside the run). Old files: a Volume with `render: 'rendered'` is split into Volume (Whole) + Render on load
(`cleanStackList`), same look. The Volume card's Rendered switch is replaced by **Add Render below**.

### Brush shapes

- **Save as brush shape**: on any layer's right-click menu and the Shape row of Properties: its outline (traced like
  Volume does) is stored in `font.brushShapes = [{ id, name, rings }]` (saved with the project; long side along x, 0..1).
- A brush node **Shape along stroke** (installed by a plugin file, e.g. `artbrush.js`, like geonodes.js; never in
  brushes.js) takes the stroke's line and outputs the chosen brush shape stretched along it and bent with it: length
  mapped to the stroke's length (or repeated along it), width from the stroke's width/pressure × a factor, flip, start/end
  taper. The library of shapes reaches every engine (live, frozen, forks, the picture worker) the way wildstyle.js gets
  its data.
- A new preset-free brush **Brush shape** (one node graph) can be added from Save as brush shape ("Make a brush from it").
  Its strokes are ordinary strokes, so By stroke makes each one a piece.

### The 3D Render panel

Stays as the wide editor of the layer in hand: tabs **Material, Lighting, Geometry, Output** (Generate removed; Text
stays as "Extruded text" without the array preset). Where Generate was: nothing new; the panel's empty state points to
"add Volume and Render to a layer".

### Removed from the UI

Generate page (profiles, arrangements, material sets), File › New spiral array, the "Metal + spiral array" text preset.
Code that only served them is deleted except what old files need (app-vortex.js frame plugin, vortex.js build).

## Stages (each shippable)

1. Render split + migration (+ Generate and spiral-array UI removed).
2. Pieces in Volume (By stroke / By part / Whole), the 3D run, uv per vertex, per-stroke placement.
3. 3D modifiers: Randomize, Array 3D, Twist / Bend / Taper 3D, Displace 3D, Follow path.
4. Brush shapes: Save as brush shape, the Shape along stroke node, Make a brush from it.

## Checks

- UI scenes per stage (render split + old-file migration look unchanged; pieces by stroke / part; each 3D modifier;
  brush shape drawn along a stroke and made into pieces); `gallery` stays unchanged for untouched kinds.
- Node tests for the pure parts (piece split, 3D deform maths, path mapping, brush shape along a line).
- `perf.js heavy`-style timing: a 3D slider on 100 pieces.
- A look rig rendering a user-style piece built only from drawn strokes + these modifiers, compared by eye with the
  four references from the conversation (from `references/chrome/` if the user saves them there).

## Calls made after the builder check (author's calls, open to correction)

- **Volume keeps its view and flat light.** Tilt / turn / spin / perspective stay on Volume as the whole run's view,
  applied after every 3D modifier (the Volume gizmo keeps working, with or without Render). Light / height / shine /
  side colour stay on Volume and are used when there is no Render card. "Depth and bevel only" in Goal 1 means: no
  surface / rendered settings. An old flat Volume loads unchanged (Whole).
- **A piece's front shows only its own ink** (one face picture per piece), never fragments of strokes it overlapped.
- **Strokes get stable ids**: a saved `st.id` (and `p.id` for `l.paths`), given on creation and rewritten on
  duplicate / paste / split; old strokes get ids on load. Filled paths count as pieces and take `d3` like strokes.
- **Depth and bevel are measured against one shared size** (the layer's larger side, or a text's font size, as today),
  so pieces of one layer match each other and a Whole and a By part Volume on the same layer agree.
- **Interactive** means full speed in the flat Volume drawing; with Render, a one-sample preview while dragging
  (as `fxLive`), settling after release. app-volrender.js may gain transform-only updates for pieces (allowed).
- **Brush shapes are frozen copies**: Save as brush shape snapshots the outline; the Shape along stroke node stores the
  outline in its own parameters, so locked engines, forks and the picture worker get it as node data and deleting the
  library entry or pasting into another project never breaks a brush.
- **Other 3D**: the 3D Model modifier stays a separate pass and ends a run; two Volumes in one stack are two runs.

## Left to the builder

Exact card layouts (ultra compact, memory ui-ultra-compact-no-extras), the internal file split (e.g. `pieces3d.js` pure
maths + `app-mods3d.js` UI), caching keys, how By stroke paints one stroke alone through the plug, the Pivot drag
interaction, thumbnails for the new modifiers.
