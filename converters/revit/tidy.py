# Blender (background) step of the Revit converter: raw OBJ from rfa2obj -> clean OBJ + FBX (+ preview PNG).
#   blender -b -P tidy.py -- raw.obj out_base [preview.png]
# Joins the duplicate corners of each face, triangulates the flat n-gons (concave ones too),
# gives parts a plain material (cabinets brushed steel, bars black steel, glass), and exports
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

steel = mat('Brushed_Steel', (0.62, 0.63, 0.64), 1.0, 0.35)
black = mat('Black_Painted_Steel', (0.03, 0.03, 0.03), 0.6, 0.45)

for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method='BEAUTY', ngon_method='EAR_CLIP')
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    bm.to_mesh(o.data); bm.free()
    for p in o.data.polygons: p.use_smooth = False
    o.data.materials.clear()
    o.data.materials.append(steel if 'Cabine' in o.name else black)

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
