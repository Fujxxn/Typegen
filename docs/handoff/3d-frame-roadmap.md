# 3D frame: what is done, what is next

Every piece is built from a study of how Blender behaves (its source read for behaviour, Typegen's own code written, no GPL)
and checked against the installed Blender 5.2 where it can run headless. Files: `cam3d.js`, `gl3d.js`, `mesh3d.js`,
`model-io.js`, `app-frame3d.js`, `app-frame3d-edit.js`. Checks: `node _test/regress/ui.js frame3d,frame3d-tools`.

## Done
- Frame layer (File › New 3D frame, held artboard icon), drawn into its box, every box-layer feature works on it
- Blender's viewport navigation, numpad views, framing, smooth moves; 3D keys / Design keys (Ctrl Space)
- Shift A shapes, select, G / R / S with Shift, Ctrl snapping, axis and plane locks, typed numbers with Tab
- N sidebar (item, extrude, material, scene, light, 3D cursor, view, object list)
- From layer (extrude a drawing or text layer), .obj / .glb import, .glb export
- H / Alt H, 3D cursor, Z / Shift Z wireframe, Ctrl C / V, Shade smooth / flat, metallic / roughness, sun light
- Camera shot (Numpad 0, Ctrl Alt Numpad 0, Lock camera to view); Blender-style grid (adaptive, fading, in the view plane in orthographic axis views), Ctrl snapping onto it
- Box select (drag on empty space, B; Shift adds, Ctrl takes away), pivot point (. : median, bounding box, 3D cursor, individual origins, active), glowing axis line during G / R / S (app-frame3d-select.js, app-frame3d-guides.js: plugins)
- Shadows from the sun, an invisible ground that catches them, Photo match (other session: app-frame3d-match.js, photomatch.js)

## Next, in order
1. Pictures as textured planes (a picture layer into the scene, Blender's Images as Planes)
2. Live link: an object made from a layer follows that layer when it is redrawn
3. Move / rotate / scale handles to drag (Blender's gizmos)
4. Join, parent, apply transforms, origin to geometry (Ctrl J, Ctrl P, Ctrl A)
5. Modifiers: Array, Mirror, Solidify
6. Materials: emission and transparency
7. Edit mode: points, edges, faces
