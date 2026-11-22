# Layer Style: one fx window for element, layer and brush effects — design

Date: 2026-11-23. Status: agreed in conversation, waiting for the user's approval of this document.

## Why

Typegen has two effect systems that look alike and live in different places:

- **Effects** (Properties › Effects, `PROC_ITEMS` in `app-layers.js`): drop shadow, outline, background, colour & blur, material, light from picture. Saved on the layer, drawn by `paintLayer` (`app-design.js`) as canvas shadows / strokes / filters.
- **Processor** (its own window, `processor.js`, Shift+N): extra brush nodes spliced into the brush graph in hand (`BR.setProcessor`, `processed()` in `brushes.js`). Memory only, never saved, so locked brushes stay as they are.

The user wants them handled in **one place that appears only when needed**, working like **Photoshop's Layer Style (fx) window**, with the full Photoshop set of styles (stroke, bevel & emboss, glows, overlays, satin, blending options), and with effects that can belong to an **element** or to a **layer**.

## Goals

1. One **Layer Style window** that holds every effect: Photoshop's styles, Typegen's own (Material, Colour & blur, Background, Light from picture), and the brush Processor as its own group.
2. Opened only on demand, by **spatially scoped keys**: what is under the pointer decides what the window edits.
3. Two saved scopes, **element fx** and **layer fx**, plus the unsaved **brush** group.
4. Photoshop's style set with Photoshop's controls and look.
5. Drawn on the **GPU (WebGL2) with a CPU fallback** that gives the same picture.
6. Old projects open looking exactly as before.

## Non-goals

- More dock columns per side. Separate project, done after this one.
- Saving Processor nodes. The Brush group keeps today's behaviour exactly (session only).
- Effects inside exported font files (OTF/TTF can't carry them). Exported fonts get plain shapes; PNG / SVG exports get the effects.
- Changing Lettering's Material window.
- A contour curve editor (presets only) and Photoshop `.asl` style import.

## Anti-goals (failures even if it "works")

- Any change to a locked brush, or any edit to `brushes.js` / `helpers.js` (their bytes are lock-hashed).
- Slower drawing for layers with no effects. A layer without fx must take today's `paintLayer` path untouched.
- Changing the held-key interactions (hold B, Tab / Shift+Tab, hold `` ` ``).
- A busy window. Follow the app's ultra-compact rules: 11 px type, tight rows, no badges or hint text.
- Screen and export disagreeing, or GPU and CPU paths giving visibly different pictures.

## Scopes (agreed)

| Scope | Belongs to | Saved | Applies |
|---|---|---|---|
| **Element fx** | the thing itself: a text element, a picture, a finished brush-stroke set (an ink layer's drawing, or a **typeface**: all its glyphs) | yes, on the element | to that element alone, first |
| **Layer fx** | the layer | yes, on the layer | once, to the layer's finished result, after element fx |
| **Brush** | the brush in hand | no (session only, today's Processor) | to every stroke the brush draws, before anything becomes ink |

- Element fx go wherever the element goes (copy / paste / duplicate carry them).
- **Typeface fx**: element fx set on the typeface apply to every glyph wherever it is used: Lettering, the preview strip, the glyph overview, and text layers whose family is `'own'`. Order: typeface fx → the text element's own fx → layer fx.
- Layer fx apply to what the layer shows, **including its clipping layers** (the clip group composite in `drawDesignLayers`), as Photoshop does for a clipped group's base. *(My call: this is what makes layer fx differ from element fx when one layer holds one element, as text and picture layers do today.)*
- Picture layers: the element and the layer are one thing, so both scopes exist but F opens layer fx (see Keys).

## Opening it: spatially scoped keys (agreed)

The app already tracks the pointer for scoped keys (`cmdAt` in `app-commands.js`). **F** (the user's choice) is taken from the Artboard tool:
- **Artboard moves to Shift+V**, Photoshop's place (Artboard shares the Move tool's key there). Update `TOOL_KEYS` in `app-ui.js`, the toolbar tooltip, *New artboard*'s `kbd` in `app-design.js`, the `#help` card and `registries.md`. *(My call.)*
- **Held F stays the *body* brush mode** (`HOLD_KEYS`). A **tap** of F (let go with no stroke drawn while it was down) opens the window; holding F and drawing works exactly as today.

| Pointer over… | **F** | **Shift+F** |
|---|---|---|
| a text element, picture or ink drawing on the canvas | its element fx | its layer's fx |
| a glyph (Font mode overview, preview strip, Lettering) | the typeface's fx | the layer's fx where one exists, else nothing |
| a layer row in Layers | that layer's fx | — |
| empty canvas | the current layer's fx | — |
| (anywhere) **Shift+N** | the window on the Brush group (replaces the Processor window's key) | |

Also, for reach (my call, cheap): the command palette lists each style ("Outer Glow…") for the current layer, and a layer row's right-click menu gets *Layer Style…*. No new fx button, no pie entry. The existing toolbar Processor button (`#procBtn`) stays and opens the window on the Brush group (lit while the Brush group has nodes). *(My call.)*

In **Lettering** mode there are no layers: the key opens the typeface's fx; Shift+F does nothing. *(My call.)*

## The window

Photoshop's Layer Style dialog, in the app's compact style:

```
┌ Layer Style ─────────── [Element · Ink 2 ▾ | Layer] ── × ┐
│ STYLES               │  Outer Glow                        │
│  Blending Options    │   Blend [Screen ▾]  Opacity 75%    │
│ ☐ Bevel & Emboss     │   Colour ■  Spread 10%  Size 12px  │
│   ☐ Contour          │                                    │
│   ☐ Texture          │                                    │
│ ☑ Stroke          +  │                                    │
│ ☐ Inner Shadow    +  │                                    │
│ ☐ Inner Glow         │                                    │
│ ☐ Satin              │                       [ OK ]       │
│ ☐ Colour Overlay  +  │                       [Cancel]     │
│ ☐ Gradient Overlay + │                       ☑ Preview    │
│ ☐ Pattern Overlay    │                                    │
│ ☑ Outer Glow         │                                    │
│ ☑ Drop Shadow     +  │                                    │
│ TYPEGEN              │                                    │
│ ☐ Material ☐ Colour & blur ☐ Background ☐ Light from pic. │
│ BRUSH · this session                                      │
│  Brush processor (3)                                      │
└───────────────────────────────────────────────────────────┘
```

- **Scope switch** at the top: Element ⇄ Layer for the thing it was opened on, without closing. The Brush group is always at the bottom of the list.
- Ticking a box turns a style on; clicking its name shows its settings. `+` adds another of that style (Photoshop allows several Strokes, Inner Shadows, Colour / Gradient Overlays, Drop Shadows).
- **OK** keeps the changes as one undo step; **Cancel** restores the state from when the window opened; **Preview** off shows the canvas without the pending changes. Live update on the canvas while editing.
- Number fields are the existing `vfield` scrub fields (`pSlider` in `app-layers.js`): drag the name or box, Shift fast, Alt fine, double-click to type.
- **On-canvas controls** while the window is open (my call, the conversation favoured them): drag the drop / inner shadow on the canvas to set angle and distance, as Photoshop does.
- Floating, not docked (it is a dialog); position remembered. Esc = Cancel, Enter = OK.
- **Brush group** shows today's Processor UI (add node, switch, remove, node settings, the three slots) unchanged in behaviour. The old Processor window (`#p-processor`) goes away; layout presets and saved layouts that name `processor` drop it (`cleanDocks` already drops unknown ids once the panel is gone; `LAYOUT_PRESETS` need editing).
- `processor` is also named in `WINDOW_KEYS`, `PANEL_RANK` and the Font / Lettering / Photoshop presets in `app-dock.js`: all updated.
- **The Effects section leaves Properties** (`'proc'` in `LY_SECTIONS`, `processorRows`, `procSettings`, `procAddButton`).
- Seeing what has fx: a small fx mark on layer rows with layer fx; an element with element fx gets a faint outline when hovered.

## The styles

All sizes are in canvas units, shown as px at 100 % like today's fields (`pxOf`). Colours accept the Colours panel as today's shadow / outline do (`colourTarget`).

| Style | Settings (Photoshop's) |
|---|---|
| Blending Options | blend mode and opacity (the layer's own, mirrored), **fill opacity** (fades the content, not its effects) |
| Bevel & Emboss | style (outer bevel, inner bevel, emboss, pillow emboss, stroke emboss), technique (smooth, chisel hard, chisel soft), depth, direction up/down, size, soften, angle, altitude, use global light, gloss contour (preset), highlight blend/colour/opacity, shadow blend/colour/opacity. Sub-items: **Contour** (preset curve, range), **Texture** (pattern, scale, depth, invert) |
| Stroke | size, position outside / inside / centre, blend, opacity, fill colour or gradient |
| Inner Shadow | blend, colour, opacity, angle, global light, distance, choke, size |
| Inner Glow | blend, opacity, colour or gradient, source centre / edge, choke, size |
| Satin | blend, colour, opacity, angle, distance, size, invert |
| Colour Overlay | blend, colour, opacity |
| Gradient Overlay | blend, opacity, gradient (stops), style linear / radial / angle / reflected / diamond, angle, scale, reverse |
| Pattern Overlay | blend, opacity, pattern, scale |
| Outer Glow | blend, opacity, colour or gradient, spread, size |
| Drop Shadow | blend, colour, opacity, angle, global light, distance, spread, size |
| Material, Colour & blur, Background, Light from picture, **Growth** | today's settings, unchanged (Growth: `app-growth.js`, ink and text) |

- **Global light**: one angle and altitude per project, shared by every style that ticks "use global light" (Photoshop's).
- **Stacking** follows the list, top of the list on top: Bevel & Emboss, Stroke, Inner Shadow, Inner Glow, Satin, overlays (Colour over Gradient over Pattern), the content, Outer Glow, Drop Shadow. Material and Colour & blur act on the content stage as today. Match Photoshop by eye against reference renders; the builder fine-tunes.
- **Growth is part of the content**: the grown parts (`gr.add` / `gr.cut` in `paintLayer`) are in the plain picture every style is built from, so Stroke, glows and shadows go round them. *(My call.)*
- **Typeface fx work on the whole run**, like Photoshop on a text layer: one gradient or pattern across a word, letters merged where they overlap. Text with family `'own'`, Lettering's word and the preview strip are each one run; in the glyph overview each glyph is shown alone, so it is its own run. *(My call.)*
- **Font mode's glyph editor** shows typeface fx while editing, with *View › Show effects while editing* to turn them off (default on). Needs a hook in `draw()` (`app-canvas.js`). *(My call.)*
- **Clipped layers** may have their own element and layer fx, applied to each clip layer before it is clipped (`source-atop`) onto the base; the base's layer fx then apply to the clipped group. Each layer's opacity stays where it is today (inside `paintLayer`); fill opacity fades only that layer's content. *(My call, Photoshop's behaviour.)*
- **Patterns** (Pattern Overlay, Bevel Texture): a small built-in set plus "from a picture" (any picture file already in the project). *(My call.)*

## Drawing: GPU with a CPU fallback (agreed)

The look comes from the methods, the same on both paths:

- Draw the element (or the layer's composite) **plain** into an offscreen canvas at device resolution, padded by the reach of its effects.
- From its alpha: **exact Euclidean distance field** (GPU: jump flooding; CPU: Felzenszwalb–Huttenlocher) for Stroke, Spread, Choke and Bevel size; **Gaussian blur** for glows, shadows, Soften; **height from distance + contour → normals → lighting** for Bevel & Emboss; overlays composited `source-atop` with the 16 blend modes the app already lists.
- Composite in the stacking order, then hand the result back to the existing compositing (opacity, blend, clipping, artboard cut) in `drawDesignLayers`.

Files (new root modules, `<script>` tags in load order; names must not clash with the shared app scope):

- `layerfx.js`: `TGLayerFx`. Pure, no DOM: style defaults, sanitising for project files, stacking order, reach, and the **CPU implementation** of every style on `ImageData`. Unit-tested in Node.
- `layerfx-gpu.js`: `TGLayerFxGpu`. WebGL2 versions of the same steps. Follows `rib-gpu.js`: used when WebGL2 can render to float textures on a real graphics card; on any error or lost context the CPU path draws and nothing is said. Switches `?fxgpu=off|on`, `localStorage['typegen.fx.gpu']`; off under `?regress` unless `?fxgpu=on`. `TGLayerFxGpu.info()` reports mode, counts, last timings.
- `app-fx.js`: the window, the keys, the scopes, the hook into `paintLayer` / `drawDesignLayers` / Lettering / glyph drawing, the result cache. Between `app.js` and `app-boot.js`.

Cache: one result per element / layer, keyed by content revision, fx settings and zoom. Nothing is computed for a layer with no fx. While a slider drags on something very large, the CPU path may draw a lower-resolution preview and sharpen on release; the GPU path stays full resolution.

**Exports** (PNG, SVG, Copy as SVG): always the CPU path, so files never depend on the graphics card. In SVG, an element or layer with fx goes in as a PNG `<image>`, as material and adjustments do today (`app-svg.js`), **except** the vector fast path: when an ink layer's only fx are Drop Shadows (normal blend, no spread) and outside Strokes with a flat colour, it keeps today's vector export (`feDropShadow`, outline paths), so old projects export exactly as before. *(My call.)*

## Data

- `l.fx = { element: [style, …], layer: [style, …] }`, each style `{ type, on, …settings }`. Typeface: `font.fx = [style, …]`. Global light: on the project.
- Today's `l.shadow` → a Drop Shadow, `l.outline` → a Stroke (outside), both into **layer** scope (that is what they were). `l.adj`, `l.material`, `l.bg`, `l.lightFrom` keep their keys and code; the window just lists them. Old projects convert on load and must render pixel-identical (or as near as the old canvas shadow allows: check with the 35-letter regression and a design-mode scene).
- Every new field is checked on load, like `app.js` does for shadow / outline today, and added to `LOOK_KEYS` / copy-style code.

## Constraints

- No build step; classic scripts sharing one scope; code that runs at load may only call earlier files.
- `?v=` tags bump through the project hook for Edit/Write; run `node _test/tools/bump-version.js --changed` after scripted edits.
- `brushes.js` and `helpers.js` are not touched. The Brush group drives the existing `BR.processorOf` / `BR.setProcessor`.
- Headless checks run one at a time.

## Checks

- `node --test _test/layerfx.test.js`: CPU maths (distance field, blur, bevel normals, blend modes, sanitising, stacking).
- `_test/rigs/layerfx-gpu.js`: GPU vs CPU on the same scenes, max pixel difference reported (like `_test/rigs/ribgpu.js`).
- UI scenes in `_test/regress/ui.js`: `fxwin` (open by F tap / Shift+F / Shift+N, scope switch, OK / Cancel / Preview; held F still draws a body stroke; Shift+V picks Artboard), `fxold` (an old project's shadow and outline look the same).
- `node _test/check.js --full` before finishing.
- Look: compare renders of each style with Photoshop reference images in `references/layer-style/`.

## Approaches considered

- **A. Pixel pipeline on the CPU only.** One drawing path, simple exports. Slower while dragging sliders on large pictures or whole typefaces.
- **B. Vector strokes and canvas shadows per layer kind (today's way, extended).** Cannot do inner effects, bevel or satin. Dropped.
- **C. GPU shaders with a CPU fallback. Picked by the user.** Same finished look as A, stays sharp and instant while dragging on big things. Costs a second implementation of each step and a GPU-vs-CPU match check; the precedent is `rib-gpu.js`.

## Left to the builder

- Exact shader / CPU code, texture formats, the cache's size limit.
- The order of building the styles (suggested: Drop Shadow and Stroke first, as they replace today's effects; then glows, overlays, inner shadow, satin; bevel last).
- Fine-tuning blur radii, contour presets and stacking against Photoshop references.
- Where the window first appears and how it remembers its place.
