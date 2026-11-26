# Blender (background) step of the Revit converter: raw OBJ from rfa2obj -> clean OBJ + FBX (+ preview PNG).
#   blender -b -P tidy.py -- raw.obj out_base [preview.png]
# Joins the duplicate corners of each face, triangulates the flat n-gons (concave ones too),
# gives parts the Revit materials rfa2obj traced (raw.mats.json: names, colours, transparency;
# a part traced to none: cabinets Stainless Steel, the rest Black-painted Steel; the file's other
# materials ride along as unused slots of the first part), and exports
# OBJ (metres, Y up) and FBX (metres, Y up, the default for Maya / After Effects / Unreal).
import bpy, bmesh, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
raw, base = argv[0], argv[1]
png = argv[2] if len(argv) > 2 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=raw, forward_axis='NEGATIVE_Z', up_axis='Y')

def mat(name, rgb, metal, rough, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    b.inputs['Alpha'].default_value = alpha
    m.diffuse_color = (*rgb, alpha)
    return m

import json, os
def lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4   # Revit colours are sRGB

side = os.path.splitext(raw)[0] + '.mats.json'
info = json.load(open(side)) if os.path.exists(side) else {'materials': [], 'objects': {}}
revit = {}
for r in info['materials']:
    n = r['name']; low = n.lower()
    glass = 'glass' in low
    metal = 1.0 if 'metal' in low and 'paint' not in low else 0.0
    rough = 0.05 if glass else max(0.08, 0.8 * (1 - r['smoothness']))
    revit[r['id']] = mat(n, tuple(lin(c) for c in r['rgb']), metal, rough, 1 - r['transparency'])
def named(word, rgb, metal, rough):
    for m in revit.values():
        if word in m.name.lower(): return m
    return mat(word.title(), rgb, metal, rough)
steel = named('stainless', (0.52, 0.53, 0.54), 1.0, 0.35)
black = named('black-painted', (0.01, 0.01, 0.01), 0.0, 0.45)

for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method='BEAUTY', ngon_method='EAR_CLIP')
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    bm.to_mesh(o.data); bm.free()
    for p in o.data.polygons: p.use_smooth = False
    o.data.materials.clear()
    m = revit.get(info['objects'].get(o.name))
    o.data.materials.append(m or (steel if 'Cabine' in o.name else black))

# the file's materials no part was traced to: unused slots on the first part, so they reach the OBJ/FBX
first = next((o for o in bpy.context.scene.objects if o.type == 'MESH'), None)
if first:
    for m in revit.values():
        if m.users == 0: first.data.materials.append(m)
print('TIDY materials=' + ', '.join(f"{o.name}:{o.data.materials[0].name}" for o in bpy.context.scene.objects if o.type == 'MESH'))

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
tris = sum(len(o.data.polygons) for o in meshes)
lo = Vector((min((o.matrix_world @ Vector(c)).x for o in meshes for c in o.bound_box),
             min((o.matrix_world @ Vector(c)).y for o in meshes for c in o.bound_box),
             min((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)))
hi = Vector((max((o.matrix_world @ Vector(c)).x for o in meshes for c in o.bound_box),
             max((o.matrix_world @ Vector(c)).y for o in meshes for c in o.bound_box),
             max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)))
print(f'TIDY objects={len(meshes)} triangles={tris} size_m={tuple(round(v, 3) for v in (hi - lo))}')

bpy.ops.wm.obj_export(filepath=base + '.obj', forward_axis='NEGATIVE_Z', up_axis='Y',
                      export_materials=True, export_normals=True, export_uv=False, apply_modifiers=True)
bpy.ops.export_scene.fbx(filepath=base + '.fbx', apply_unit_scale=True, apply_scale_options='FBX_SCALE_UNITS',
                         axis_forward='-Z', axis_up='Y', use_mesh_modifiers=True, mesh_smooth_type='FACE',
                         object_types={'MESH'}, path_mode='AUTO')

if png:
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 1200, 900
    w = bpy.data.worlds.new('w'); sc.world = w
    c = (lo + hi) / 2; r = (hi - lo).length
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
    cam.location = c + Vector((r * 0.9, -r * 1.1, r * 0.7))
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 40; sc.camera = cam
    sc.render.filepath = png
    bpy.ops.render.render(write_still=True)
