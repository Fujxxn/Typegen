# FBX import with materials and textures — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** *Import model…* in a 3D frame / 3D mode reads `.fbx` (binary and ASCII) with its parts, materials (colour, opacity, roughness, metalness) and colour textures, and Typegen's 3D objects can be see-through and textured.

**Architecture:** a new DOM-free reader `fbx.js` (`TGFbx`) turns FBX bytes into the object shape `TGModelIO.parseGLB` already returns, plus texture bytes. The app stores those textures in the media store as Images-as-Planes do (`o.image`), and `gl3d.js` gains a see-through pass. GLB import/export learns alpha and base colour textures so models round-trip.

**Tech Stack:** classic browser scripts, no build; WebGL2; Node `node:test`; Blender 5.2 to make fixtures.

**Spec:** `docs/superpowers/specs/2026-11-24-revit-fbx-import-design.md` (FBX half only, see its scope note).

## How Blender reads FBX (studied, not copied: `Blender 5.2/5.2/scripts/addons_core/io_scene_fbx`, GPL)

Own code only; these are the behaviours to match:
- Binary only. Blender refuses ASCII FBX, so **ASCII is dropped from this plan** (and its fixture/test).
- Records: `endOffset, numProps, propListLen` u32 (+ name length u8) before 7500, u64 from 7500; a child list
  ends with a 13 / 25-byte zero record. Scalar types `Z`(i8) `Y`(i16) `B`/`C`(bool/char) `I` `F` `D` `L` `R` `S`;
  arrays `b c i l f d` with `length, encoding, compressedLength`, encoding 1 = zlib.
- Defaults: `Definitions › ObjectType "<Class>" › PropertyTemplate › Properties70` gives every class's default
  values; an object's own `Properties70` overrides them.
- Transform (Maya formula): `World = ParentWorld · T · Roff · Rp · Rpre · R · Rpost⁻¹ · Rp⁻¹ · Soff · Sp · S · Sp⁻¹`,
  then `· GeoT · GeoR · GeoS` for the mesh only (geometric parts are **not** passed to children). `PreRotation`,
  `PostRotation` and `RotationOrder` (0 XYZ, 1 XZY, 2 YZX, 3 YXZ, 4 ZXY, 5 ZYX) apply only when `RotationActive`
  is true; else XYZ and no pre/post. Euler angles in degrees, extrinsic order as the name.
- Units: `GlobalSettings` `UnitScaleFactor` = centimetres per file unit → metres = value · factor / 100.
- Axes: with `UpAxis/Sign = (u, su)`, `FrontAxis/Sign = (f, sf)`, `CoordAxis/Sign = (c, sc)`, a file vector `v`
  maps to Typegen's Z up as `X = sc·v[c]`, `Y = -sf·v[f]`, `Z = su·v[u]` (Blender's own key `(2,1),(1,-1),(0,1)`
  gives identity; Maya's Y up gives `[x, -z, y]`, model-io's `yUpToZUp`). Missing settings: Y up, cm (FBX default).
- Material: colour `DiffuseColor` (default white); `alpha = 1 - TransparencyFactor`, and when that is 0 or 1:
  `Opacity` of the object itself (not the template) if set, else `1 - TransparentColor.r`; metal =
  `ReflectionFactor`; roughness = `1 - sqrt(Shininess) / 10` (Shininess default 20).
- Texture links: `Connections` `C: "OP", texture, material, "<slot>"`; base colour slots are `DiffuseColor` and
  `3dsMax|maps|texmap_diffuse` (other slots ignored here). The image's name is in `RelativeFilename`, else
  `FileName` (Texture) / `Filename` (Video), else the object name; bytes in the `Video`'s `Content` when embedded
  (embedded once, shared). Several textures may name one file: share one entry.
- Geometry: polygons end at a negative index (`~i`); layers mapped `ByPolygonVertex`, `ByVertice`/`ByVertex`,
  `ByPolygon`, `AllSame`, referenced `Direct` or `IndexToDirect`; material layer per polygon.

## Global Constraints

- No build step: new root module + `<script>` tag in `index.html` (before `app.js`, after `model-io.js`); `?v=` tags bumped (the hook does it for Edit/Write; else `node _test/tools/bump-version.js --changed`).
- Never touch `brushes.js` / `helpers.js`.
- Inside Typegen: Z up, metres. Mesh limit unchanged (300,000 points per mesh, `f3dCleanMesh`).
- Existing OBJ/GLB imports, saved projects and image planes look and load exactly as before.
- Picture × colour (glTF rule); planes are `#ffffff`, so unchanged.
- No new tool or mode. Menu label: `Import model (.obj, .glb, .fbx)…` (both places: app-frame3d-edit.js, app-mode3d.js).
- Commits via a private index (`GIT_INDEX_FILE`, `update-ref` with the expected old HEAD): other sessions share this repo.

## Review Focus

1. **cm-unit FBX from Maya / 3ds Max** (UnitScaleFactor 1 → 100× too big if ignored): expect real size. Test in Task 1 (`unit scale`).
2. **FBX 7.5 binary with 64-bit offsets** (Blender ≥ 2.8 and Revit-era writers emit 7400 or 7500): both parse. Test in Task 1 (`version 7400 and 7500`).
3. **Texture referenced but not picked**: the part keeps its colour and the toast names the missing file; import never fails. Test in Task 3 (rig asserts toast text).
4. **Polygons with more than 4 corners and concave ones** (Revit cabinets are n-gons from the converter's FBX after triangulation, but other FBX keep n-gons): triangulated without flipped or missing faces. Test in Task 1 (`concave ngon`).
5. **See-through parts in a saved project and in GLB export**: alpha survives save → reopen and `writeGLB` → `parseGLB`. Tests in Task 2.

---

### Task 1: `fbx.js` reader

**Files:**
- Create: `fbx.js`, `_test/fbx.test.js`, `_test/tools/make-fbx-fixtures.py`, `_test/fixtures/fbx/*.fbx`
- Modify: `index.html` (script tag after `model-io.js`)

**Interfaces:**
- Produces: `TGFbx.parse(arrayBuffer: ArrayBuffer, opts?: { name?: string }) → Promise<{ objects: Obj[], textures: Tex[], notes: string[] }>`
  - `Obj` = `{ id, type: 'mesh', name, pos:[3], rot:[4 quat xyzw], scale:[3], color:'#rrggbb', rough, metal, alpha?: number (only when < 1), mesh: { pos: number[], idx: number[], uv?: number[] }, tex?: number }` (`tex` = index into `textures`). Same transform/mesh conventions as `TGModelIO.parseGLB` (Z up, metres).
  - `Tex` = `{ name: string (file base name), bytes?: Uint8Array (embedded), mime?: string }`
  - `notes`: plain-language lines, e.g. `"cm units scaled to metres"`.
- Exported for Node with `module.exports` like `model-io.js`; browser global `TGFbx`.

- [ ] **Step 1: Make fixtures.** `_test/tools/make-fbx-fixtures.py` (run `blender -b -P _test/tools/make-fbx-fixtures.py -- _test/fixtures/fbx`) writes:
  `two-mats.fbx` (2 m cube, top face material `Red` 1,0,0, rest `Blue` 0,0,1 alpha 0.4), `textured-plane.fbx` (1×1 m plane, UVs, material with an embedded 4×4 PNG, `path_mode='COPY', embed_textures=True`), `external-tex.fbx` (same plane, texture `checker.png` not embedded), `parented.fbx` (parent empty at (1,2,3) rotated 90° about Z, child 1 m cube at local (1,0,0)), `cm-units.fbx` (1 m cube exported with `global_scale=100, apply_unit_scale=False` so UnitScaleFactor = 1), `concave.fbx` (an L-shaped 6-corner n-gon, not triangulated), `two-mats-7500.fbx` (the script re-encodes Blender's 7400 `two-mats.fbx` with 64-bit record offsets and version 7500, a ~40-line binary node reader/writer in the script), `ascii.fbx` (Blender writes no ASCII FBX: the script writes a minimal FBX 7.3 ASCII text of a 1 m cube itself: header, GlobalSettings Z-up cm, one Model, one Geometry with Vertices / PolygonVertexIndex, Connections). Also copies the converter output if present: `C:/Users/ADNAN/Downloads/FIRSTLANE9X3-REVIT-0.fbx` is **not** committed (third-party); its test skips when absent.
- [ ] **Step 2: Write the failing tests** in `_test/fbx.test.js`:
  - `two-mats`: 2 objects named `Cube.Red`, `Cube.Blue`; Red `color === '#ff0000'`; Blue `alpha ≈ 0.4 (±0.01)`; union bounds 2×2×2 (±1e-4); total triangles 12.
  - `textured-plane`: one object with `mesh.uv.length*3 === mesh.pos.length*2`, `tex === 0`, `textures[0].bytes` starts with PNG signature, `textures[0].mime === 'image/png'`.
  - `external-tex`: `textures[0].bytes` undefined, `textures[0].name === 'checker.png'`.
  - `parented`: child world bounds centre ≈ (1, 3, 3) (parent at (1,2,3), 90° about Z maps local (1,0,0) to (0,1,0)).
  - `unit scale`: `cm-units.fbx` bounds 1×1×1 m and `notes` includes a units line.
  - `version 7400 and 7500`: `two-mats.fbx` and `two-mats-7500.fbx` parse to equal objects.
  - `concave ngon`: 4 triangles, total area equals the L's area (±1e-6), all normals point +Z.
  - `ascii`: same vertex count and bounds as the binary cube.
  - `firstlane` (skip if file missing): 8 objects, bounds ≈ 0.99 × 1.30 × 0.983 m (±0.005, Z up: x 0.99, y 1.30, z 0.983), materials `Brushed_Steel` has `metal ≥ 0.9`, `Black_Painted_Steel` color darker than `#202020`.
- [ ] **Step 3: Run** `node --test _test/fbx.test.js` → FAIL (`Cannot find module '../fbx.js'`).
- [ ] **Step 4: Implement `fbx.js`.**
  - Binary: magic `Kaydara FBX Binary  \0`, version u32 at 23; node record = endOffset, numProps, propListLen (u32 for < 7500, u64 for ≥ 7500), nameLen u8, name; props `C Y I L F D S R` and arrays `f d l i b` (encoding 1 = zlib: inflate with `DecompressionStream('deflate')` in the browser, `zlib.inflateSync` in Node — pick by `typeof DecompressionStream`). Null record (13 or 25 zero bytes) ends a child list.
  - ASCII: tokenizer for `Name: v, v, ... { ... }`, `*N { a: ... }` arrays, quoted strings, `;` comments → same tree `{ name, props, children }`.
  - Graph: `Objects` children by id (`Model`, `Geometry`, `Material`, `Texture`, `Video`), `Connections` `C: "OO", child, parent` (and `"OP"` with property name for textures: use `DiffuseColor` / `Maya|baseColor` / `base_color` links; any other texture link ignored).
  - Model transform: `Properties70` `Lcl Translation`, `Lcl Rotation` (degrees, `RotationOrder` 0 = XYZ default), `Lcl Scaling`, `PreRotation`, `PostRotation`, `RotationPivot` / `ScalingPivot` (apply as in the FBX SDK formula `T * Roff * Rp * Rpre * R * Rpost⁻¹ * Rp⁻¹ * Soff * Sp * S * Sp⁻¹`); world = parent chain; `GeometricTranslation/Rotation/Scaling` baked into the mesh. Then axis: `GlobalSettings` `UpAxis`/`UpAxisSign`/`FrontAxis`/`FrontAxisSign`/`CoordAxis` to Z up; scale by `UnitScaleFactor / 100` to metres. World matrix decomposed into `pos/rot/scale` with model-io's `decompose` (export it from model-io.js as `TGModelIO._decompose` rather than copy).
  - Geometry: `Vertices` (d), `PolygonVertexIndex` (i, ~idx ends a polygon), `LayerElementNormal` / `LayerElementUV` / `LayerElementMaterial` with `MappingInformationType` (`ByPolygonVertex`, `ByVertice`/`ByVertex`, `ByPolygon`, `AllSame`) and `ReferenceInformationType` (`Direct`, `IndexToDirect`). Polygons: 3 → as is; ≥ 4 → ear clipping in the polygon's Newell plane. One object per material used; corners unwelded when normals/UVs differ (as `unweld`).
  - Material: `DiffuseColor` (× `DiffuseFactor`, default 1) or `Maya|baseColor`; `Opacity` if present else `1 - TransparencyFactor × mean(TransparentColor)`; rough from `Shininess`/`ShininessExponent` (`rough = clamp(1 - sqrt(shin/100), 0.05, 1)`) or `Maya|specularRoughness`; metal from `Maya|metalness` or `ReflectionFactor` (> 0.5 → that value) else 0. Colours sRGB → `#rrggbb` (FBX colours are display values: no linear conversion).
  - Texture: `Video.Content` bytes → `bytes` + `mime` from magic (PNG / JPEG / TGA / BMP: others keep `name` only); `RelativeFilename` or `FileName` base name. Several parts sharing one texture share one `Tex` entry.
- [ ] **Step 5: Run** `node --test _test/fbx.test.js` → PASS; `node _test/check.js` → PASS (map refreshed by `node _test/tools/map.js`).
- [ ] **Step 6: Commit** `fbx.js`, test, script, fixtures, `index.html`, `docs/map/`: "FBX reader (fbx.js): binary and ASCII FBX to Typegen 3D objects with materials and textures".

### Task 2: see-through and textured objects (renderer, cleaning, GLB, project files)

**Files:**
- Modify: `app-frame3d.js` (`f3dClean`: keep `alpha`), `app-frame3d-planes.js` (clean hook: any mesh with UVs + image; `f3dPlaneIds` unchanged in meaning), `gl3d.js` (draw), `model-io.js` (`parseGLTF` alpha + base colour texture; `writeGLB` alpha + texture), `_test/model-io.test.js`, `_test/gl3d.test.js` if it covers draw order helpers.

**Interfaces:**
- Consumes: object `alpha?: number`, `image?: { id, name }`, `mesh.uv`.
- Produces: `TGModelIO.parseGLB(buf) → { objects, textures }` where objects may carry `alpha` and `tex` (index into `textures: { name, bytes, mime }[]`), same as `TGFbx`; `TGModelIO.writeGLB(objects, meshOf, opts)` with `opts.textureOf?: (o) => { bytes: Uint8Array, mime: string } | null`.
- `TGGL3D.drawOrder(objects, eye) → objects` (opaque first, then `alpha < 1` back to front by bounds centre distance) — exported for the test.

- [ ] **Step 1: Failing tests** in `_test/model-io.test.js`: `glb alpha round trip` (write an object with `alpha: 0.35` → parse → `alpha ≈ 0.35`, material `alphaMode === 'BLEND'` in the JSON chunk); `glb texture round trip` (object with UVs + a 2×2 PNG through `textureOf` → parse → `textures[0].bytes` equal, `objects[0].tex === 0`); `glb without alpha unchanged` (an opaque object's JSON has no `alphaMode`, byte-identical to before for an existing fixture). In `_test/gl3d.test.js`: `drawOrder` puts opaque first and the farther see-through object before the nearer one.
- [ ] **Step 2: Run** `node --test _test/model-io.test.js _test/gl3d.test.js` → FAIL.
- [ ] **Step 3: Implement.**
  - `f3dClean`: `if (Number.isFinite(+o.alpha) && +o.alpha < 0.999) out.alpha = Math.max(0.02, Math.min(1, +o.alpha))`.
  - planes clean hook: unchanged rules (already any `type === 'mesh'` with UVs) — only the name of the section comment changes to "pictures of meshes"; `menu()` Shadeless unchanged.
  - `gl3d.js` render: iterate `drawOrder(objects, eye)`; for `alpha < 1`: `gl.enable(BLEND)`, `blendFunc(ONE, ONE_MINUS_SRC_ALPHA)` (premultiplied canvas), `depthMask(false)`, colour uniform alpha = `o.alpha`, shader output premultiplied; restore after. Picture: `uColor = hex(o.color, o.alpha ?? 1)` multiplied with the texel (replace the `img ? [1,1,1,1]` branch). Shadow pass: skip objects with `alpha < 0.5`. Outline of a selected see-through object still drawn.
  - `model-io.js`: read `baseColorFactor[3]`, `alphaMode` (`OPAQUE` → no alpha), `baseColorTexture.index → textures[].source → images[].bufferView/mimeType` into `textures`; `TEXCOORD_0` into `mesh.uv` (check it already is; add if not). `writeGLB`: alpha → factor + `alphaMode: 'BLEND'`; `textureOf(o)` → image bufferView, sampler, texture, `baseColorTexture`, and `TEXCOORD_0` from `mesh.uv`.
- [ ] **Step 4: Run** the tests → PASS; `node _test/check.js` → PASS.
- [ ] **Step 5: Commit** "3D objects: see-through (alpha) and pictures on any mesh; GLB keeps both".

### Task 3: import in the app, Properties › Opacity, UI scene

**Files:**
- Modify: `app-frame3d-edit.js` (`f3dImportPick`, `f3dImportFiles`, menu label, `f3dExportGLB` passes `textureOf`), `app-mode3d.js` (menu label), `app-frame3d-props.js` (Object section: Opacity), `app-frame3d-planes.js` (factor the media-store part of `f3dPlaneFiles` into `f3dStorePicture(blobOrFile, name) → Promise<{ id, pw, ph } | null>`), `_test/regress/ui.js` (`['fbx', '']` in SCENES, swiftshader like `frame3d*`), `_test/regress/rig.js` (`scene === 'fbx'` branch), `CLAUDE.md` (app-frame3d-edit row: FBX; root modules row: `fbx.js`).

**Interfaces:**
- Consumes: `TGFbx.parse`, `TGModelIO.parseGLB` (`{ objects, textures }`), `f3dStorePicture`.
- Produces: `f3dImportFiles(files: File[])` accepting `.fbx` and image files; objects with `tex` get `image = { id, name }` from the stored picture.

- [ ] **Step 1: Rig scene `fbx`** (fails first): loads `_test/fixtures/fbx/two-mats.fbx` and `textured-plane.fbx` and `external-tex.fbx` (fetched as `File`s) into a new 3D frame through `f3dImportFiles`; asserts: 4 objects added; `Cube.Blue.alpha ≈ 0.4`; the textured plane has `image.id` and its media entry is ready; the external one has no image and the toast contains `checker.png`; a render's centre pixel of the textured plane is not the flat colour; Properties shows an Opacity field for the selected Blue part and setting it to 0.7 changes `alpha` in one undo step; save → reopen keeps `alpha` and the picture; `f3dExportGLB` output re-parses with alpha and one texture. Screenshot to `_test/regress/ui-shots/fbx.png`.
- [ ] **Step 2: Run** `node _test/regress/ui.js fbx` → FAIL.
- [ ] **Step 3: Implement.**
  - `f3dImportPick`: `accept = '.obj,.mtl,.glb,.gltf,.fbx,image/*'`.
  - `f3dImportFiles`: images in `files` are texture candidates (map lower-case base name → File). `.fbx` → `await TGFbx.parse(await f.arrayBuffer(), { name })`; `.glb` → `parseGLB` now also gives `textures`. For each `Tex`: bytes → `new File([bytes], name, { type: mime })`; else the candidate with that base name; else record missing. Store each once with `f3dStorePicture`; objects with `tex` and UVs get `image`. Toast: `Imported N objects` + `; textures not found: a.jpg, b.png` (at most 3 names then `…`) + FBX `notes`.
  - Menu labels in both files: `Import model (.obj, .glb, .fbx)…`.
  - `f3dExportGLB`: `textureOf = o => o.image && MEDIA.get(o.image.id)?.blob` → bytes (await `blob.arrayBuffer()` before writing; make `f3dExportGLB` async).
  - Properties › Object: an *Opacity* value field (0–100 %, Properties' own value field, as Roughness), writes `alpha` (deleted at 100 %), one undo step per drag like the other fields; shown for every object.
- [ ] **Step 4: Run** `node _test/regress/ui.js fbx` → PASS; `node _test/regress/ui.js frame3d,frame3d-tools,mode3d` → PASS (nothing else changed); `node _test/check.js` → PASS.
- [ ] **Step 5: Try the acceptance file in the app**: import `C:\Users\ADNAN\Downloads\FIRSTLANE9X3-REVIT-0.fbx` into a 3D frame in the preview (`typegen` launch config); screenshot: two steel cabinets, black bars, right size.
- [ ] **Step 6: Commit** "Import model reads FBX with materials and textures; Opacity in Properties; UI scene fbx".
