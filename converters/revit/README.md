# Revit to OBJ + FBX (no Revit)

Drop `.rfa` / `.rvt` files on `convert.bat`. It writes `name.obj`, `name.mtl` and `name.fbx` next to each one
(metres, Y up). Needs the .NET 10 SDK and Blender 5.2 (path at the top of `convert.bat`).

1. `rfa2obj` (`Program.cs`) reads the file with [RvtIO](https://github.com/IOExtend/RvtIO) (MIT, NuGet `RvtIO` 0.6.3)
   and writes a raw OBJ: the triangles of a project's model elements, plus the decoded flat faces of every
   element. In a family, nested parts are symbols placed by instances; only the instances are written.
2. `tidy.py` (Blender, background) joins corners, triangulates, sets the Revit materials and exports OBJ and FBX.

Limits: a family exports the shape of the type it was saved with (Revit keeps no geometry for its other types).
Materials: `rfa2obj` reads the file's Revit materials (name, shading colour, transparency, smoothness) into a side
file, and a part gets one when it can be traced to it (a nested part placed from a material element, as FirstLane's
bars). The others fall back by name (`Cabine` stainless steel, the rest black-painted steel), and the materials no
part was traced to ride along as unused slots of the first part. Revit keeps no textures in the file (they live in
Autodesk's material library), so there are none. Curved faces come out as the polygons RvtIO decodes.
Tested on `FIRSTLANE9X3-REVIT-0.RFA` (Revit 2020, Automatic Systems FirstLane): 8 parts, 2,378 triangles,
0.99 x 1.30 x 0.98 m, matches Revit's own preview.
