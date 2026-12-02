# Rendered look (EEVEE's way) + Chrome vortex — design

Date: 2026-12-02. Status: approved by the user 2026-12-02.

## Intent

The user wants the look of the Blender study `_test/rigs/chrome-vortex.py` (render: `passes/chrome-vortex/vortex.png`) inside Typegen's design mode: dark mirror chrome that shows only the coloured light panels it reflects, bevelled edges catching them, chrome reflecting chrome, a red neon sigil that glows and weaves through the blades. They want it on two kinds of work: **their own lettering and strokes**, and **whole vortex pieces** like the study. It must run on the **graphics card** and be **smooth** ("smooth af"). Asked whether "Blender's way" meant letting Blender render or copying how Blender's real-time renderer works, they chose the second: Typegen renders it itself, live, the way EEVEE does.

## Goals

1. A fourth shading look for 3D, **Rendered**, beside Solid / Wireframe / Material Preview (Blender's four viewport looks), built the way EEVEE builds a frame: physically based surfaces lit by a world, reflections that include other objects, ambient occlusion, soft shadows, bloom on glowing parts, Blender's tone mapping.
2. A **world** the user can set: Blender's neutral studio, and a **Dark studio**: black room with coloured light panels (the study's: blue strip, violet, white strips, a little green, panels above the camera). Panels editable (colour, strength, direction, size), added and removed.
3. **Lettering in chrome:** a Volume layer (drawing, text, shape, and the typeface's Volume) can be drawn in the Rendered look with a surface material (Chrome, and the 3D frame's other metals / plastics).
4. **Chrome vortex pieces:** File › New chrome vortex makes a 3D frame filled with real blade solids and a neon sigil, regenerated from a few settings.
5. **Smooth:** turning, orbiting, dragging a slider never waits on the full-quality picture.

## Non-goals

- Path tracing / Cycles accuracy (light bouncing between surfaces more than once, caustics).
- Calling the installed Blender (a later *Render in Blender* button may come; not in this work).
- Changing how Solid, Wireframe or Material Preview look, or how a Volume layer looks unless the user turns Rendered on for it.

## Anti-goals (failure even if it works)

- A turn or orbit that stutters, or a slider that freezes the page.
- The gallery baseline (`node _test/regress/ui.js gallery`) or any existing scene changing.
- Exports that differ from what the screen shows once it has settled.
- Breaking where WebGL2 float render targets are missing: there it falls back to Material Preview, silently.

## Constraints (from the project)

- No build step; root scripts with `?v=` tags; app files share one scope (new top-level names must be unique).
- 3D frames draw through `TGGL3D.render(scene, cam, w, h, opts)` (gl3d.js, forward, straight to its canvas); frames cache the result per scene + size (`f3dImage`, app-frame3d.js). The 3D mode and the depth-model modifier call the same `render`.
- Volume (volume.js) has its own small WebGL2 context and shader; `app-depthmod.js` already shows a layer can be drawn through `TGGL3D.render` with one object and a camera made from its turn.
- `scene.look` is saved ('material' or absent); `f3dClean` keeps known keys. Frame plugins (`F3D_PLUGINS`) add menus, Properties sections and `clean` hooks.
- `TGMesh3D.extrude(polygons, { extrude, bevelDepth, bevelResolution })` (mesh3d.js) already builds Blender-curve-style bevelled solids from outlines.

## Approaches considered

| | What | Trade-off |
|---|---|---|
| A | Chrome as a new studio in Material (CPU, per pixel) | reaches everything Material reaches, but CPU: not smooth. **Dropped** (user wants GPU) |
| B | Chrome inside Volume's own little shader only | GPU, but two renderers to keep matching and no vortex. **Dropped** |
| C | Let the installed Blender render (EEVEE / Cycles) and bring the picture back | exact Blender look, but not live, needs Blender. **Not chosen** (user picked D) |
| **D** | **Typegen's own EEVEE-style Rendered look in gl3d.js; Volume and the vortex both drawn through it** | one renderer, live, on the graphics card; close to Blender, not identical (no multi-bounce). **Chosen by the user** |

## The design

### 1. `render3d.js`, a new root module: `TGRender` (EEVEE's pipeline)

Owns the passes; gl3d.js keeps scenes, meshes, picking and the other looks, and hands it the `gl`, its mesh/texture caches and the per-object material uniforms. Loaded right after gl3d.js.

Per frame, in a WebGL2 context with `EXT_color_buffer_float` (else `available()` is false and gl3d draws Material Preview):

1. **Depth + G-buffer** (multiple render targets, half float): base colour + metal, normal (view space, octahedral) + roughness, emission, depth. Same mesh / map / texture inputs gl3d's main shader reads today (`o.color`, `o.rough`, `o.metal`, `o.maps`, `o.image`, `o.emissive`, `o.alpha`).
2. **World lighting** (EEVEE's world probe): the world (§2) is drawn into a cube map once when it changes, then **pre-filtered** into roughness mips (GGX, importance sampled) and a diffuse irradiance (spherical harmonics). Surfaces take it by the **split-sum** approximation with a small BRDF table made at start.
3. **Lights:** the frame's existing sun (with gl3d's existing soft shadow map, `SHADOW_GLSL`) and the world's panels as area lights for direct highlights (LTC rectangles, as EEVEE does), so a panel gives a crisp, correctly shaped highlight and not only its reflection.
4. **Reflections as EEVEE's ray tracing** (Render › Ray tracing): *Screen-Trace* — rays marched through a depth pyramid (Hi-Z) from rough-dependent directions; where they hit, the lit colour of the last frame is reflected, where they miss, the world sphere probe. Surfaces rougher than *Max roughness* use *Fast GI* instead (a horizon scan of the depth, as EEVEE's), less noisy. This is what makes chrome mirror other chrome.
5. **Ambient occlusion** (GTAO, horizon based, half resolution, bilateral blur), also darkening reflections in crevices ("bent normals" not required).
6. **Thin film** in the surface BSDF (Blender's Principled *Thin Film*: thickness in nm, IOR): a per-object setting, off by default.
7. **Transparency:** see-through objects (`o.alpha < 1`) drawn forward after the deferred pass, farthest first (as today), lit by the same world.
8. **Bloom** (EEVEE legacy's: threshold, knee, radius, intensity) on the HDR result, so neon glows.
9. **Tone mapping:** Blender's **AgX** (default view transform) with its *Punchy / High contrast* looks, then the frame's existing outline / grid overlays drawn on top.

**Smoothness (progressive, as EEVEE's viewport):**
- While anything moves (orbit, turn, a dragged value, the gizmo), each frame is **one sample**: SSR and AO at half resolution, no accumulation. Target: under 8 ms a frame at 1920 × 1080 on the user's NVIDIA card.
- When nothing has changed for a frame, frames **accumulate**: sub-pixel camera jitter, rotated SSR / AO / soft-shadow noise per sample, averaged into a float buffer, up to `samples` (default 16, Blender's viewport default). Each accumulation frame is drawn in its own `requestAnimationFrame`, so input is never blocked.
- A frame on the design (not being edited) keeps its settled picture in `f3dImage`'s cache; it is redrawn only when its scene or size changes. **Exports** always render the full `samples` synchronously, so they match the settled screen.
- Cost guard: past a size or object count where a sample takes > 16 ms, SSR steps and AO resolution drop for the moving frames only.

### 2. The world: `scene.world`

`scene.world = { preset, color, strength, panels: [{ dir: [x, y, z], size: [w, h], color, strength, spin }] }`, cleaned by `f3dClean`, saved with the scene, Z up as the frame.

- Presets (`TGRender.WORLDS`): **Studio** (Blender-like neutral: grey floor, bright horizon, three soft boxes; equal to today's Material Preview studio, so switching looks keeps the mood) and **Dark studio** (black world, the study's five panels + four overhead strips, translated from `_test/rigs/chrome-vortex.py`).
- Panels are seen in reflections and light surfaces; they are never drawn to the camera (as the study's camera-transparent softboxes).
- Properties › **World** section (a frame plugin section): preset menu, world colour / strength, the panel list (colour, strength, direction as two angles, size, remove; *Add panel*). Edited values redraw live (only the cube map is rebuilt, ~1 ms).

### 3. Choosing the look

- 3D frames and the 3D mode: `scene.look = 'rendered'` (saved). Menus where Solid / Material Preview are chosen today (`f3dShadingItems`, View, Z pie) get **Rendered**; Z-pie order as Blender's (Wireframe, Solid, Material Preview, Rendered).
- Per-object surface for Rendered: the existing Properties fields (colour, roughness, metal, opacity, emission) plus **Thin film** (thickness, IOR). Material presets in Properties: Chrome (`#0a0a0d`, metal 1, rough 0.08), Dark chrome, Silver, Gold, Neon (emission), Glossy plastic.
- Settings for the frame (Properties › Render): samples (viewport), bloom (on, threshold, intensity, radius), AO (on, distance), SSR (on, thickness), view transform look (AgX Base / Punchy / High contrast), exposure.

### 4. Lettering in chrome: Volume through the Rendered look

- Volume's settings get `render: 'rendered'` (absent = today's look, unchanged) and a `surface` = one of the material presets, plus `world` (preset name or a world object). Shown as a **Rendered** switch at the top of Volume's rows and the material chips under it.
- When on, `volPass` draws the solid with `TGGL3D.render`: one mesh object (the Volume's mesh, front picture as `o.image` where the surface keeps the face's colours, e.g. *Paint* material; chrome ignores it), a camera from the Volume's turn / perspective (as `app-depthmod.js` does), the world, transparent background. Mesh reuse stays as today (`VOL_MESH`).
- The typeface's Volume (`font.volume`) gets the same switch, so the editor glyph, preview strip, Lettering word and text in the own font can be chrome.
- The gizmo (app-volgizmo.js) drives it as today; while it turns, Rendered is in its moving mode (one sample), then settles.
- Modifiers after it see a normal picture (Drop Shadow etc. work); a Material modifier after a Rendered Volume is allowed but not needed.

### 5. Chrome vortex: `app-vortex.js` (a frame plugin)

- **File › New chrome vortex** (and the frame's own menu) makes a 3D frame (`newFrame3d` path) with `scene.look = 'rendered'`, `scene.world` = Dark studio, a camera looking down at the piece, and `scene.vortex = { seed, count, length, width, curl, thorns, rib, spread, height, sigil }` (defaults from the study: seed 7, 78 blades, length 3–6.5, width 0.28–0.58, curl 0.7–1.5 rad, thorns 1–4, sigil on).
- `vortexBuild(v)` → objects: each blade a crescent outline pointed at both ends (the study's `crescent()`: width `sin(π t^0.72)^0.85`), extruded + bevelled by `TGMesh3D.extrude`, a slightly thicker inset rib, 0–4 thorns; seeded placement (root radius, angle, height, tilt) as the study. Sigil: rings, star, arms, ticks and beads as tube meshes (circle swept along a polyline, new small helper in the plugin), Neon material (emission red, strength for bloom).
- Objects are ordinary mesh objects tagged `o.vortex = true`; Properties › **Vortex** (plugin section) edits the settings and **regenerates** only the tagged objects (one undo step), so objects the user added stay. *Detach* drops the tags (a plain scene).
- Blade objects share one mesh per shape class where possible (instancing by reference) to keep memory and upload low.

### 6. Checks

- `node --test _test/render3d.test.js`: world presets clean, panel maths, BRDF table, tone curve against Blender's AgX numbers (sampled from the installed Blender's OCIO config), vortex builder deterministic per seed, blade outline shape.
- UI scenes (`_test/regress/ui.js`): `rendered` (a frame switched to Rendered: settles, export equals settled screen, fallback when float targets are off), `world` (panels edit), `volume-rendered` (a text layer in chrome; old Volume layers unchanged), `vortex` (new piece, regenerate keeps a user object, undo).
- Look review: `_test/rigs/rendered.js` renders the vortex in Typegen next to `passes/chrome-vortex/vortex.png` into `passes/rendered/`.
- Speed: a `rendered` scenario in `_test/tools/perf.js`: orbit frames (moving) and time to settle, vortex piece at 1920 × 1080.
- Gallery baseline unchanged; `node _test/check.js`.

## Decisions after the builder check (marked: my call, open to the user)

1. **The bar is the study's look (`vortex.png`), not "whatever EEVEE gives".** *(my call: the user asked for the reference look.)* So two more passes, both EEVEE Next features: SSR reads back the previous frame's *lit and reflected* colour (reprojected), so chrome-in-chrome builds up extra bounces over the settling frames; and **depth of field** (Properties › Render: on, f-stop, focus distance; jittered per accumulated sample, a cheap blur while moving). The look review also gets an EEVEE render of `vortex.blend` beside the Cycles one, to see which differences are EEVEE's own.
2. **Separate chrome things reflect each other, as in Blender.** *(The user asked to follow how Blender does it and the reference images.)*
   - **How Blender does it:** EEVEE draws everything in a view as one scene. Reflections are traced against that whole frame's depth (*Screen-Trace*); a ray that leaves the screen falls back to light probes (the world sphere probe by default, sphere / plane probes where placed). Very rough surfaces skip tracing for *Fast GI* (a horizon scan of the same depth). Nothing is per object, so neighbours reflect each other for free.
   - **What the references show:** ref 1 has red glints of the neon sigil running along the chrome blades' edges, and neighbouring blades as dark bands in each other; ref 3's bevelled arcs carry the shapes and rainbow streaks of the parts beside them. That is chrome reflecting other things, and it is much of why they read as real.
   - **So for the design:** all Rendered Volume layers on screen go into **one shared scene per paint** (`RVS`), drawn by one `TGRender` frame through the design's view, as Blender's viewport draws one scene. Each layer's mesh stays its own object (its turn, perspective and world position from its box), cached as today (`VOL_MESH`). The stack pass of a Rendered Volume no longer renders: it hands its object to `RVS` and takes back its own pixels, cut from the shared frame by an object-id buffer (the G-buffer gets an id target), so modifiers after it and Layer Style still work on that layer alone. The paint order of layers is unchanged: the shared frame is only where reflections are worked out; each layer's pixels are put back at its own place in the stack. Off-screen and hidden layers are not in the scene (as Blender's screen trace); the world sphere stands in for them.
   - **The typeface's Volume:** each run of type (one call of `typefaceFxPaint`) is one group of objects in the same shared scene, so the letters of a word reflect each other and the layers round them.
   - **Settling** (decision 4) applies to the shared frame, not per layer: one accumulation buffer for the scene, keyed by the view and the signature of every object in it. A change to one layer restarts it.
   - Exports: the same shared scene rendered at export size with all samples, then cut per layer.
3. **One world for the whole design** for lettering: `font.design.world` (same shape as `scene.world`), edited in a Properties › **World** section shown when the selected layer has a Rendered Volume (the frame's World section is the same code, given the frame's `scene.world`). A frame keeps its own `scene.world`. *(my call: lettering on one page should match.)* The world is **fixed to the screen** (a studio round the camera), so turning a Volume slides the panel reflections over it, which is what makes turning chrome read as chrome. *(my call.)* Volume's **light angle / height become the sun's direction** (the gizmo and sliders keep meaning something); **Shine is hidden** while Rendered is on (roughness replaces it). *(my call.)*
4. **On-screen Volume layers settle over frames, never in one go.** *(my call: the anti-goals forbid freezing.)* Each Rendered Volume pass keeps an accumulation slot keyed by its `stkMemo` signature + view size; a paint draws one more sample into each slot still short of `samples`, within a frame budget (as `FX_FRAME_MS` already does for sharp Layer Styles), and asks for another paint while any slot is short. SSR's "previous frame" is that slot's last result. The preview strip and other small copies (glyph tiles, thumbnails) take 4 samples, not 16. Exports render all samples synchronously.
5. **A vortex is saved as its settings, not its meshes.** *(my call: 78 blade meshes in every file and undo step would be heavy.)* `scene.vortex = { …settings, edits }`; tagged objects are rebuilt on load and on Regenerate. Moving, turning, scaling, recolouring or deleting a single tagged blade is recorded in `edits` by blade index (transform, material, deleted), so those edits survive load and Regenerate with the same seed. A new seed or count keeps the edits whose index still exists. *Detach* bakes everything into ordinary mesh objects (then saved in full, as any mesh).

6. **The HDR look of the references.** *(User: "I also want HDR look like the reference image". My reading: both the lighting and the tone; correct me.)*
   - **What it is in the references:** deep, crushed blacks next to highlights far brighter than white that roll off smoothly instead of clipping (ref 3's arcs, ref 1's white edge flashes); highlights that bleed a soft glow; reflections full of structure (windows, strips, soft gradients, rainbow streaks) rather than a few flat rectangles; saturated colour only where light is (blue / violet rims, the red neon, ref 3's spectral streaks), neutral grey metal elsewhere.
   - **HDR all the way through** (already in §1, now a rule): every pass works in linear light in half-float buffers; panels and emission go far above 1.0 (the study's panels are 5–10× white); nothing is clamped until the tone map.
   - **HDRI worlds, as Blender's Environment Texture:** a world can be an `.hdr` (Radiance RGBE) or `.exr` (uncompressed, ZIP / ZIPS; PIZ when it can be done in reasonable code) picture, dropped or picked in Properties › World (stored in the media store, saved with the project like any picture), with rotation, strength and a **blur** (Blender's background blur). Panels can sit on top of an HDRI. It is pre-filtered into the same roughness mips and irradiance as the built-in worlds. No HDRIs are shipped (licences); the built-in worlds stay procedural.
   - **More built-in worlds** for this look (procedural, HDR values): *Dark studio* (the study), *Neon strip room* (black with long thin strips, the ref 1 / ref 3 streaks), *Prism* (a dark room with one spectral strip, a rainbow gradient far above white: ref 3's rainbow on metal), *Overcast studio* (soft, for ref 2's satin plastic).
   - **Tone:** Blender's **AgX** with its looks (*Punchy*, *High contrast*, *Very high contrast*), **exposure**, and **highlight glow** = bloom (§1.8) tuned so only HDR values (> 1) glow. Default for the vortex and Dark studio: AgX *Punchy*, bloom on.
   - **Spectral streaks:** thin film (§1.6) per material, and a *Prism* world; for see-through parts, Blender's **dispersion** (Principled *Dispersion*, the IOR split per colour, three samples while moving, spread across accumulated samples when settling).
   - **Check:** the look review (`_test/rigs/rendered.js`) adds a tone check: the share of pixels near black, the share above 90 % brightness and the bloom radius, measured on the references and on Typegen's render, side by side in `passes/rendered/`.

## What is left to the builder

Shader details (sample counts, Hi-Z depth, blur kernels, LTC table source), file split inside `render3d.js`, where exactly each Properties row sits, icons, how the moving/settled switch is wired to existing change notifications (`f3dChanged`, `fxRev`, gizmo drags).
