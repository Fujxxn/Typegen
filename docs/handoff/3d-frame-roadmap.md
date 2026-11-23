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

## Next, in order
1. Camera shot: the frame's picture from a set camera (Ctrl Alt Numpad 0 from view, Numpad 0 looks through), Lock camera to view
2. Shadows from the sun, and a shadow catcher floor (shadow only, for 3D on a 2D design)
3. Pictures as textured planes (a picture layer into the scene, Blender's Images as Planes)
4. Box select (drag on empty space, B) and the pivot point (`.`: median, individual origins, 3D cursor, active)
5. Live link: an object made from a layer follows that layer when it is redrawn
6. Move / rotate / scale handles to drag (Blender's gizmos)
7. Join, parent, apply transforms, origin to geometry (Ctrl J, Ctrl P, Ctrl A)
8. Modifiers: Array, Mirror, Solidify
9. Materials: emission and transparency
10. Edit mode: points, edges, faces
