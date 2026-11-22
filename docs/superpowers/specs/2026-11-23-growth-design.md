# Growth: parts grown from a letter's skeleton — design

Date: 2026-11-23 · Status: draft for approval

## Intent

Any lettering in Typegen (hand-drawn ink or a typed text layer) can be turned into a complex, stylized object whose
**edges come from the material itself**, not from the font outline: thorned bone under dried skin, glossy gel blades
sweeping off the letters, and later other looks built from the same parts.

Two looks are the examples that define it (references in `references/growth/`):

- **Bone** (`bone-input-flat.png` → `bone-whole.png`, `bone-close-1/2.png`): an Instagram reel of an unreleased Throwie
  tool. A flat black S becomes a thorned skeleton: a knobbly cord along the rim with thorns pointing out; straight bones
  along the middle of each stroke that cross and overshoot at the joints, with knuckle ends; ribs across them; a thin
  skin stretched between, torn into holes where it is stretched thinnest; all shaded in gritty stipple under one light.
  The author says it converts the text "into a skeleton and covers it with a dried-out layer of skin", without AI.
- **Gel blades** (`gel-blades.webp`): tapered, curved blades grow off the letters, mostly swept one way, overlapping in
  layers with carved creases where they cross; glossy green gel with bright rim highlights along every edge and crease,
  dark depths, sharp white reflections and a soft glow on the background.

The user said the reel is *one example*: the feature is a family of looks, not one effect.

## Goals

1. One engine: the letter's **skeleton** (centre lines + joints) and **edge** are the base every look grows from.
2. **Parts** grown on that base, each with its own settings: blades, thorns, bones, ribs, rim cord, skin, holes,
   surface detail.
3. **Surfaces** chosen separately from parts: the existing materials plus new ones (gel with creases and glow, stipple).
   Any part set with any surface.
4. Looks are **presets** (a part set + a surface + settings). Ship two: Bone and Gel blades.
5. Grown parts are **vector**: while live they are sliders and a seed (re-roll); **Bake** turns them into ordinary ink
   paths you can bend or delete one at a time with Edit points (A), and SVG export carries them as real paths.
6. Works on **low-spec PCs**: plain JavaScript, no AI, no server, no GPU needed (WebGL may speed it up, never required).
7. Works on ink layers and text layers in design mode, and on the word in lettering mode.

## Non-goals

- No AI, diffusion or downloaded models. No texture-photo synthesis (a possible later surface, not this project).
- Not a brush: nothing in `brushes.js` / `helpers.js` changes, so no brush-lock engine ids move.
- No new tool and no new mode: Growth is one more effect in the Processor and the lettering Material panel.
- No animation of growth.

## Anti-goals (fails even if it technically works)

- Parts that look pasted on: thorns or blades that don't follow the letter's own strokes, or the same pattern stamped
  everywhere regardless of shape.
- Letters that stop reading as letters at default settings.
- Freezing the UI: a slow PC must never stall while drawing; growth renders after the ink settles, never mid-drag.
- Changing how any existing brush, material or project looks when Growth isn't added.

## Constraints from the codebase

- `material.js` already does mask → height (`heightField`, a soap film) → normals → shading (`shade`, presets chrome,
  liquid, plastic, polycarbon, pencil). Pure pixel maths, no DOM, Node-testable.
- Design mode renders a layer's material in `renderLayerMat` (`app-design.js`, "materials on ink and text layers"):
  the layer's ink (`layerPath(l).p`) or text (`textPaint`) is filled into an alpha mask at about screen resolution,
  cached per layer, re-rendered 80 ms after the last change and never mid-drag.
- The Processor is `PROC_ITEMS` in `app-layers.js` ("the Processor"); an item lives on the layer as an object
  (`l.shadow`, `l.material`, …) with `.off` / `.on`; settings come from `procSettings(key, l)`.
- There is one Material window (`#p-material`, `matTarget` in `app-lettering.js`): it edits the word's material in
  lettering mode and the selected layer's material in design mode.
- Vector paths in Typegen: `{ closed, nodes: [{ x, y, ix, iy, ox, oy, c }] }` (cubic handles), on `g.paths` /
  `l.paths`; the Shape tool (`shapetool.js`) already makes them, and Edit points (A) reshapes them.
- `app-svg.js` exports ink as vector paths and material-shaded ink (and all text) as a cropped PNG `<image>`
  (`svgVector`).
- Ink paths' winding is decided by nesting in `vectorContours` (`app.js`): a closed path whose first node lies inside
  another closed path is reversed and carves a hole; `cut: true` paths carve everything before them.
- Design layers save only the keys in `LOOK_KEYS` (`app.js`); the lettering word saves through `pieceOut`.
- Material renders pad the mask by a fixed 1.2 units (`renderLayerMat`, `renderPiece`), sized for Pencil's halo.
- **The working tree is mid-merge** (`picture-vision`, conflict markers in `app.js`, `app-design.js`, `app-layers.js`,
  `index.html`, `styles.css`, tests, `docs/map/`). That branch adds a "Light from picture" Processor item and
  `material.lightH` in `shade`. Growth is planned against the merged result and is not started until the merge is
  resolved; its surfaces follow `lightH` like the other materials.
- New root modules: a root `.js` + `<script>` tag in `index.html` (engine-side modules before the `app*.js` files);
  `app*.js` share one scope (no top-level name clashes).
- `seethru.js` / `depth.js` are the pattern for a pure module with a Node test (`_test/<name>.test.js`).

## Approaches considered

**A. Vector parts, pixel surface — chosen.** Read the skeleton from the mask, simplify it into curves with joints,
grow parts as real Typegen paths (seeded), merge them with the letter, then shade the result in pixels with
`material.js` extended by per-part heights, creases, gel/glow and stipple. Live while sliders move; Bake turns parts
into ordinary ink paths. Areal parts (skin, holes) live in the surface stage; on Bake they become holes in the outline.
*Why:* the only option that gives both editable vector parts (what the user asked for) and fast pixel shading.

**B. Everything in pixels, traced to vector on Bake.** Faster to build; skin and holes are natural. But Bake traces one
lumpy outline, so "this blade" and "that thorn" can't be picked out and edited. Rejected: fails goal 5.

**C. Parts as brush nodes (`NODE_DEFS`).** Grows parts per stroke while drawing. Rejected: edits the lock-hashed
`brushes.js`, doesn't reach text layers, and grows per stroke instead of across the whole letter.

The user left the choice to me ("whichever is most effective"); A is my call.

## Design

### 1. New module `growth.js` (`TGGrowth`) — pure maths, no DOM

Loaded from `index.html` next to `material.js`. Node-testable.

**1a. Skeleton** — `skeleton(alpha, w, h, ppu)` → graph
- Threshold the mask; distance to the edge for every inside pixel (the chamfer pass `material.js` already has for
  Pencil, or exact EDT).
- Thin to one-pixel centre lines (Zhang–Suen, or the ridge of the distance map; builder's choice, must be stable under
  small edits). Prune spurs shorter than about the local stroke radius so serifs and noise don't sprout parts.
- Trace into a graph: **branches** (polylines in layer units, each point with its radius = distance to edge) and
  **joints** (where 3+ branches meet) and **ends**.
- Simplify branches (Douglas–Peucker / the Schneider fit in `shapetool.js`) into a few smooth curves.
- Also returns the **edge**: the outline as polylines with outward normals, and the distance field itself.

**1b. Parts** — each a function `(base, settings, rng) → { paths, heights }`
- `paths`: Typegen vector paths in layer units (closed outlines), tagged with the part kind.
- `heights`: how to raise that part in the height map (a profile along its length/width: tube, ridge, blade, knob).
- All randomness from one seeded RNG (`seed` on the layer), so the same letter + settings + seed gives the same result.

Parts in the first version:

| Part | Grows from | Settings (first cut; builder may tune names/ranges) |
|---|---|---|
| **Blades** | edge points and branch ends; swept toward one direction | count, length, taper, curvature, sweep angle, sweep strength, layers (overlap) |
| **Thorns** | edge, pointing out along the normal | count/spacing, length, taper, hook (claw curl), jitter |
| **Bones** | skeleton branches as long straight-ish rods that overshoot at joints | thickness, straightness, overshoot, knuckle size |
| **Ribs** | across bones at regular steps | spacing, length, thickness |
| **Rim cord** | the edge, offset inward | width, lumpiness |
| **Skin** | areal, between bones and rim (surface stage) | sag, tightness |
| **Holes** | areal, where skin is far from any bone, plus noise (surface stage) | amount, size, rag |
| **Detail** | surface noise: pits, wrinkles, scratches | each 0–1 |

Blades must follow the letter: they leave along the local stroke direction blended with the sweep direction, rooted
in the stroke (full width, sunk in, as Shape tool blades are), longest where the stroke runs with the sweep.

**1c. `grow(alpha, w, h, ppu, growth)`** → `{ paths, heightOps, areal }` — runs 1a then each enabled part. Pure,
synchronous, deterministic. `heightOps` is a compact list the shader rasterises (no big arrays across the boundary
unless the builder finds it simpler).

### 2. Shape: the grown outline everywhere the layer's shape is used

- A layer with `l.growth` (not `.off`) has a **grown path**: its own shape plus the part paths (nonzero union).
  `grownPath(l)` (design mode) is used wherever the layer's ink shape is used today: painting, Outline, Drop shadow,
  the material mask, bounds / fit / hit-testing, SVG export.
- Growth is computed **before** the layer's box transform (rotation, skew, perspective, warp), in layer units: parts
  bend with warped text the way the letters do, and moving or turning a layer never regrows it.
- Growth is computed from the layer's mask at a working resolution (capped, e.g. long side ≤ ~1200 px) after the ink
  settles (same timing as materials: never mid-drag), and cached per layer by ink + growth settings + seed.
  While stale, the last result (or the plain layer) is shown.
- Part paths are kept in layer units so zoom never re-grows; only the shading re-renders on zoom (as now).

### 3. Surface: `material.js` extensions

- `shade(alpha, w, h, ppu, m, extra)` gains optional `extra = { heightOps, areal }`.
- **Height map with parts:** base soap film (existing) for the letter body; each part rasterises its own profile;
  combined with a smooth union so parts merge, and where two parts cross, a narrow **crease** (a valley along the
  seam) appears. Gel blades' carved grooves and bone/skin seams both come from this.
- **Skin:** a membrane between bones and rim that sags below them (lower where far from a bone).
- **Holes are vector**, made in `grow()` (seeded) as hole contours where the skin is stretched thinnest (distance to
  the nearest bone above a threshold, varied by noise), so Outline, Drop shadow, hit-testing, SVG and Bake all see
  the same holes as the shading does.
- **New surfaces:**
  - `gel`: Liquid-like tinted gel, lit through the crease-aware height map: bright rim and crease highlights, dark
    depths, sharp specular. Plus **glow**: a soft blur of the tint drawn outside the shape. The fixed 1.2-unit pad
    in `renderLayerMat` / `renderPiece` becomes a pad worked out from the material (glow width) and the parts' reach,
    and `layerBox` includes the grown parts.
  - `stipple`: any lighting result turned into dots (blue-noise or ordered dither of luminance), ink colour on
    transparent; dot size and contrast settings. Stipple is a **finish**, usable over any surface, so "gel stippled"
    and "bone lit" are possible.
  - `bone`: matte, slightly rough, warm light grey, strong ambient occlusion in creases; reads as dried bone/skin
    under one light. With stipple on, it matches the reel.
- Existing presets render exactly as before when `extra` is absent.

### 4. UI

- **Processor:** new item **Growth** (ink and text layers), listed before Material. Settings:
  - Look: preset thumbnails (Bone, Gel blades), like the material thumbnails; picking one sets parts + material.
  - Seed: a re-roll button.
  - One folded group per part (on/off + its sliders), only enabled parts open.
  - **Bake**: see §5.
- **Lettering mode:** Growth controls go in the shared Material window, shown only in lettering mode (design mode
  keeps them in the Processor, so they never appear twice). One growth for the **whole word**: one skeleton across all
  letters as placed, so blades and bones can span letters as in the gel poster. Moving a letter regrows the word
  (after the move settles).
- Follows the UI rules: compact rows, no tags/badges, every control has a `title`.
- Adding Growth from a preset also sets the layer's material (gel or bone, stipple for Bone) so the look is right in
  one click; the user can change the material after.

### 5. Bake

- **Ink layer / lettering letter:** part paths are appended to the layer's `paths` (Edit points reshapes them) with
  a **`grow` tag** `{ kind, profile }`. A tagged path is always ink (never reversed by the nesting rule in
  `vectorContours`); holes are appended as `cut: true` paths after the parts. The tag also keeps the part's height
  profile, so the baked letter shades exactly as it did live: bones, ribs and rim cord, which sit inside the
  outline and show only through their heights, survive Bake. `l.growth` is removed; the material stays. One undo step.
- In lettering mode each baked part goes to the letter whose ink its root sits in (nearest letter if none), mapped
  into that letter's own coordinates.
- **Text layer:** text has no outlines in Typegen today. Bake makes a new ink layer directly above holding the text's
  glyph outlines (from the loaded font's bytes via the vendored opentype.js) plus the parts, carrying the text layer's
  material and effects; the text layer is hidden, not deleted. *(builder may revise if glyph outlines aren't reachable
  for system fonts; fallback: bake parts only onto the new layer above.)*
- So `shade` reads part profiles from two places: live `heightOps` from `grow()`, or the `grow` tags on baked paths.

### 5b. SVG export

- A layer with Growth exports **both**: the shaded look as the PNG `<image>` it gets today, and above it a hidden
  group (`<g id="…-paths" visibility="hidden">`) with the grown outline as real vector paths (letter + parts + holes),
  so the file looks right when opened and the shapes are there to edit in Illustrator or Figma. With no material,
  the grown outline is ordinary vector ink.

### 6. Performance (low-spec)

- Target on a slow laptop: a single word layer (~1200 px long side) grows and shades in under ~400 ms; sliders feel
  live by doing a quick pass (half resolution) while a slider moves and the full pass when it stops.
- Heavy work off the main thread when available, using the `seethru.js` / `app-seethru.js` pattern (a worker started
  from the module's own source as a Blob, works under `file://`); main-thread fallback.
- No GPU required. WebGL may accelerate shading later; out of scope for the first version.

### 7. Saving

- `l.growth = { preset, seed, off, parts: { blades: {on, ...}, thorns: {...}, ... } }`, added to `LOOK_KEYS` for
  design layers and to `pieceOut` for the lettering word. Baked paths keep their `grow` tag. Old projects without
  either are unchanged. Unknown parts are ignored on load.

### 8. Checks

- `_test/growth.test.js` (Node): skeleton of known shapes (a bar → one branch; a T → one joint; an O → a loop),
  spur pruning, determinism (same input + seed → identical paths), every output path valid (finite, closed, ≥ 3
  nodes), parts stay attached (every part path overlaps the letter or another part).
- `material.js`: existing materials pixel-identical when Growth is off (extend the existing material test or add one).
- UI scene `growth` in `_test/regress/ui.js` + `rig.js`: add Growth to a text layer and an ink layer, pick each
  preset, re-roll, Bake; screenshots.
- Look review against `references/growth/` (render rigs write to `passes/growth/`), using the 10-differences review
  rounds. No code-reviewer agent for the look.
- `node _test/check.js` passes; `?v=` tags bumped.

## Decided by the user

- Family of looks; the reel is one example; the gel poster is another.
- Parts must be editable as vector *and* the effect must be fast in pixels ("do both").
- Must run on low-spec PCs; no AI.
- Approach: left to me ("whichever is most effective") → A.

## My calls (correct any)

- Name: **Growth** (Processor item and module `growth.js`).
- Lives in the Processor and the lettering Material panel; no new tool.
- Stipple is a finish over any surface, not its own material.
- First-version parts: blades, thorns, bones, ribs, rim cord, skin, holes, detail.
- Two shipped presets: Bone, Gel blades.
- Text-layer Bake goes to a new ink layer above, text hidden.
- Baked parts keep a `grow` tag so they stay ink and keep their shading (otherwise Bone's inner bones vanish on Bake).
- SVG: shaded picture plus a hidden group of real paths.
- Lettering: one growth per word, parts may span letters; baked parts go to the letter they root in.
- Growth happens before a layer's turn/slant/warp, so parts bend with the text.
- Holes are vector from the start, so live and baked match.
- Nothing is built until the `picture-vision` merge in the working tree is resolved.

## Left to the builder

- Thinning algorithm and simplification tolerances; exact profiles and smooth-union constants.
- Slider names, ranges and defaults (tuned against the references).
- Worker vs main thread split; cache keys.
- Exact hole/skin maths.
