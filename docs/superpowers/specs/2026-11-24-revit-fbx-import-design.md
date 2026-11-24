# Revit and FBX import, with materials and textures

> **Scope cut (user, 2026-11-24):** build only the FBX half. Revit files go through `converters/revit/convert.bat`
> and Typegen imports the FBX it writes. Out of this build: the watcher endpoint, `rfa2obj --glb`, the Revit
> material research and the "Revit route" section below. Still in: the FBX reader (`fbx.js`), transparency and
> textures on Typegen's 3D objects (gl3d.js, model-io.js GLB round trip, project files, Properties › Opacity),
> *Import model…* taking `.fbx` (+ texture files picked with it). Acceptance file: the converter's
> `FIRSTLANE9X3-REVIT-0.fbx` (Brushed_Steel and Black_Painted_Steel come in with their colours and metalness).

## Why

The user makes product videos and visuals for access products (doors, gates, turnstiles). Manufacturers publish these
products as Revit families (`.rfa`), sometimes projects (`.rvt`), and 3D artists hand over FBX. Today Typegen's 3D
side (3D frames, 3D mode) imports only `.obj` and `.glb`, with one plain colour per part, and Revit files need the
separate converter in `converters/revit/` (commit a8e86dc), which writes plain OBJ/FBX with guessed materials.
Goal: drop a Revit file or an FBX into Typegen and get the model with its real materials (and an FBX's textures).

## Goals

1. **FBX import**, pure JavaScript in the browser (no watcher needed): binary FBX 7.x (the common kind) and ASCII FBX.
   Geometry, part hierarchy and transforms, units and up axis, normals, UVs, per-face materials, material colour,
   opacity, shininess / roughness, metalness where given, and textures: embedded ones (FBX "Video" content) and
   external image files picked together with the FBX (matched by file name).
2. **Revit import** (`.rfa`, `.rvt`) from the same *Import model…* command and by dropping the file on a frame /
   the 3D view, when the watcher (`autoupdate.py`) is running, which includes the desktop program (it starts it).
   The watcher runs the converter on this PC and hands back a GLB; Typegen imports that.
3. **Revit materials**: each part gets the Revit material it actually uses, with that material's colour,
   transparency and shininess, so glass is see-through, painted steel its colour, metal metallic.
4. **Typegen's 3D objects learn transparency and textures from files**: a part can be see-through (`alpha`) and can
   carry a colour picture (`image`, the media store mechanism Images-as-Planes already use), both saved in project
   files and exported again in `.glb`.

## Non-goals

- Textures for Revit: a `.rfa`/`.rvt` holds no texture images, only references to Autodesk's material library on a
  PC with Revit. Revit parts get colour, transparency and shine only.
- Revit families' other types (sizes): a family stores the geometry of the type it was saved with; that is what comes in.
- FBX animation, skinning, cameras, lights, blend shapes; FBX export.
- Revit import in the plain browser without the watcher (it says so and points to `converters/revit/convert.bat`).
- Normal / bump / roughness maps: only the colour (diffuse / base colour) texture is used.

## Anti-goals

- Never send files to a cloud service.
- No change to how existing OBJ/GLB imports, saved projects or frames look.
- No new tool or mode: it is the existing *Import model…* (menu label becomes *Import model (.obj, .glb, .fbx, .rfa)…*).

## Approaches considered

| | How | Trade-off |
|---|---|---|
| A. Revit only through the watcher | the watcher runs the converter | needs .NET + the converter on the PC; plain browser can't |
| B. FBX import only | browser parser; user runs `convert.bat` first | extra step for Revit; works everywhere; also opens FBX from Maya / Blender with textures |
| **C. Both (picked by the user)** | A for Revit files, B for FBX | most work; each route covers what the other can't |

## Design

### FBX reader: `fbx.js` (new root module, `TGFbx`, no DOM)

- `parse(arrayBuffer) → { objects, textures }`, same object shape as `TGModelIO.parseGLB` returns (so the existing
  import path places them), plus per-object `alpha` and `image` references into `textures`.
- Binary: node records (32-bit offsets for version < 7500, 64-bit from 7500), property types `C Y I L F D S R` and the
  array types `f d l i b` with zlib-compressed arrays (decompressed with `DecompressionStream('deflate')`, async).
  ASCII: a small tokenizer to the same node tree.
- Objects / Connections graph: `Model` (Mesh / Null) → `Geometry`, `Material`, children; `Material` → `Texture` →
  `Video`. Transforms from `Lcl Translation / Rotation / Scaling`, `PreRotation`, `RotationOrder` (enough for files
  from Revit, 3ds Max, Maya, Blender). GlobalSettings `UnitScaleFactor` (cm → m) and `UpAxis` / `FrontAxis` mapped to
  Typegen's Z up (the same conversion model-io.js does for glTF's Y up).
- Geometry: `Vertices`, `PolygonVertexIndex` (negative = end of polygon), polygons triangulated by ear clipping in
  their plane; `LayerElementNormal`, `LayerElementUV` (ByPolygonVertex / ByVertice, Direct / IndexToDirect),
  `LayerElementMaterial` (AllSame / ByPolygon). A mesh with several materials becomes one object per material
  (as the OBJ import already does), named `<part>.<material>`.
- Materials: `DiffuseColor`×`DiffuseFactor` (or Maya/Blender PBR props when present), `Opacity` or `TransparencyFactor`
  → alpha, `Shininess` / `ShininessExponent` → roughness, `ReflectionFactor` / metalness prop → metal.
- Textures: the diffuse texture's `Video.Content` bytes when embedded; else the file name of `RelativeFilename` /
  `FileName` matched (case-insensitive base name) against the other files picked or dropped with the FBX. A missing
  texture leaves the colour and adds one line to the import toast ("2 textures not found: wood.jpg, …").
- Tests: `node --test _test/fbx.test.js` with small FBX fixtures made by the installed Blender 5.2 (binary and ASCII:
  a cube with two materials, a textured plane with an embedded image, a parented and rotated part, a cm-unit file),
  checked for vertex count, bounds, material colours, alpha and texture bytes.

### Revit route

- `converters/revit/rfa2obj` gains `--glb <out.glb>`: writes glTF binary directly (no Blender step): one node per part,
  one primitive per material, metres, Y up (glTF's own), materials as `pbrMetallicRoughness` with `baseColorFactor`
  alpha < 1 and `alphaMode: BLEND` for transparent ones. The OBJ/FBX output of `convert.bat` stays and uses the same
  materials.
- **Which material a face uses** (research step, first in the plan): RvtIO's `GeoFace` has no material id. Find it in
  the file: decode the element's geometry record around each face (RvtIO's `--diag-dump`, the schema in
  `Formats/Latest`) or the material parameter of the form element (Revit forms carry a *Material* parameter,
  `MATERIAL_ID_PARAM`) and of the nested family instance. Measured on the FirstLane family: the glass flaps and side
  glass must come out *Glass - Clear*, the black bars *Metal - Black-painted Steel*.
  Fallback when nothing is found for a part: material named in the part's parameters, else the family's
  *Housing Material*, else a name rule (glass / steel / plastic words), else light grey; the import toast then says
  "materials guessed".
- **Material values**: the material element's colour (`MATERIAL_PARAM_COLOR`), transparency
  (`MATERIAL_PARAM_TRANSPARENCY`, 0–100) and shininess / smoothness (`MATERIAL_PARAM_SHININESS`,
  `MATERIAL_PARAM_SMOOTHNESS`); metal when the material class or name says metal. The appearance asset's own values
  are used only if RvtIO exposes them.
- **Watcher endpoint** (`autoupdate.py`): `POST /convert/revit?name=<file name>`, body = the file bytes
  (own size limit, 200 MB; the existing JSON `MAX_BODY` stays for other routes), same `_allowed` / `_authed` checks
  as the other POST routes. It writes the bytes to a temp folder, runs `rfa2obj.exe <file> --glb <out>` with a time
  limit (120 s), answers the GLB bytes (`model/gltf-binary`) or `{ ok:false, error }` with the converter's message,
  deletes the temp folder. `GET /convert/revit` answers whether the converter is present (built
  `converters/revit/bin/Release/net10.0/rfa2obj.exe`, or `dotnet` available to build it once).
- **App side** (`app-frame3d-edit.js`, `f3dImportFiles`): `.fbx` → `TGFbx.parse` (+ the other picked files as texture
  candidates); `.rfa` / `.rvt` → POST to the watcher, then `TGModelIO.parseGLB` on the answer. While converting, a
  toast with progress text ("Reading the Revit file…"); no watcher → toast "Revit files open when Typegen runs with
  its watcher (Typegen.bat or the desktop program)". The file input's `accept` adds `.fbx,.rfa,.rvt` and image types.

### Typegen 3D objects: transparency and textures

- Object fields: `alpha` (0–1, default 1, omitted when 1) and the existing `image = { id, name }` now also on imported
  meshes with UVs. `f3dClean` keeps them; project files carry the images the same way Images-as-Planes do
  (`f3dPlaneIds` becomes "every object with an image", not only planes).
- `gl3d.js`: opaque objects first, then see-through ones sorted back to front with blending and no depth write;
  see-through parts cast lighter shadows (alpha-scaled) or none below alpha 0.5. Pick still hits them.
- `model-io.js`: `parseGLB` reads `baseColorFactor` alpha / `alphaMode` and the base colour texture (embedded image
  bufferView) into `alpha` / an image; `writeGLB` writes them back.
- Properties › Object (`app-frame3d-props.js`): an *Opacity* value field next to the colour, and the picture's name
  with a *Remove picture* button when it has one.

## Constraints

- No build step; new code is classic scripts with a `<script>` tag in `index.html`, `?v=` tag bumps, map refresh.
- `brushes.js` / `helpers.js` untouched (lock hashes).
- Both routes keep Z up inside Typegen, metres.
- Checks: `node _test/check.js`; new UI scene `fbx` (import a fixture with a texture and glass into a frame, render,
  save, reopen) and `revit` (with a stub converter answer under `?regress`, so CI needs no .NET).

## Calls made after the builder check

- **Converter build** (my call): the watcher uses `converters/revit/bin/Release/net10.0/rfa2obj.exe`. If it is
  missing and `dotnet` is on the PATH, the first Revit import builds it once (`dotnet build -c Release`, about a
  minute, needs NuGet the first time) with a toast saying so; otherwise the toast says .NET 10 is needed. The
  desktop installer does not bundle it (the desktop program runs this folder live).
- **Pictures on imported meshes** (my call): the same `o.image` path as Images-as-Planes. The picture multiplies
  the colour (glTF's rule); planes are white, so they look exactly as before. *Shadeless* shows for any object with
  a picture. The project-file restore in `app-frame3d-planes.js` accepts any mesh with an image and UVs, which planes
  already are.
- **Converter location**: stays in `converters/revit/` (commit a8e86dc).
- **Revit materials: research first, fallback after** (user's decision, below).

## What is left to the builder

- Exact FBX property names for each exporter's materials (check against the Blender-made fixtures and the FBX the
  converter writes).
- Shadow look for see-through parts.
- Where in the import toast the "guessed" / "not found" notes go.
