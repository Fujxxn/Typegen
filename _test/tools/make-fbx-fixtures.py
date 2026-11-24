# Makes the FBX files (into _test/regress/fixtures/fbx/) _test/fbx.test.js reads, with the installed Blender:
#   blender -b -P _test/tools/make-fbx-fixtures.py -- _test/regress/fixtures/fbx
# Each scene is built from scratch and exported with Blender's own FBX exporter (binary 7400), metres, Z up
# (bake_space_transform off, axis_up 'Z', axis_forward 'Y' so the file says Z up), except where a case needs
# something else. two-mats-7500.fbx is two-mats.fbx re-encoded with 64-bit record offsets (version 7500).
import bpy, bmesh, sys, os, struct, zlib

out = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
os.makedirs(out, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, rgb, alpha=1.0, metal=0.0, rough=0.5, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if image is not None:
        t = m.node_tree.nodes.new('ShaderNodeTexImage')
        t.image = image
        m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    return m


def mesh_object(name, verts, faces, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if uvs:
        layer = me.uv_layers.new(name='UVMap')
        for i, loop in enumerate(me.loops):
            layer.data[i].uv = uvs[loop.vertex_index]
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def export(name, **kw):
    args = dict(filepath=os.path.join(out, name), axis_up='Z', axis_forward='Y', apply_unit_scale=True,
                apply_scale_options='FBX_SCALE_UNITS', mesh_smooth_type='FACE', object_types={'MESH', 'EMPTY'},
                use_triangles=False)
    args.update(kw)
    bpy.ops.export_scene.fbx(**args)


def png_4x4(path):
    img = bpy.data.images.new('checker', 4, 4)
    px = []
    for y in range(4):
        for x in range(4):
            px += [1, 1, 1, 1] if (x + y) % 2 else [0.9, 0.1, 0.1, 1]
    img.pixels = px
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    return img


CUBE_V = [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]
CUBE_F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]  # bottom, TOP, sides

# two-mats: a 2 m cube, top face Red, the rest Blue at alpha 0.4
reset()
ob = mesh_object('Cube', CUBE_V, CUBE_F)
ob.data.materials.append(material('Blue', (0, 0, 1), alpha=0.4))
ob.data.materials.append(material('Red', (1, 0, 0)))
for p in ob.data.polygons:
    p.material_index = 1 if p.index == 1 else 0
export('two-mats.fbx')

# textured-plane: 1 x 1 m plane, UVs, PNG embedded
reset()
tex_path = os.path.join(out, 'checker.png')
img = png_4x4(tex_path)
ob = mesh_object('Plane', [(-.5, -.5, 0), (.5, -.5, 0), (.5, .5, 0), (-.5, .5, 0)], [(0, 1, 2, 3)],
                 uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
ob.data.materials.append(material('Pic', (1, 1, 1), image=img))
export('textured-plane.fbx', path_mode='COPY', embed_textures=True)

# external-tex: the same, texture left outside (checker.png beside it is NOT what the test picks)
export('external-tex.fbx', path_mode='STRIP', embed_textures=False)
os.remove(tex_path)

# parented: an empty at (1, 2, 3) turned 90 degrees about Z, a 1 m cube child at local (1, 0, 0)
reset()
par = bpy.data.objects.new('Parent', None)
bpy.context.scene.collection.objects.link(par)
par.location = (1, 2, 3)
par.rotation_euler = (0, 0, 1.5707963267948966)
ch = mesh_object('Child', [tuple(c * .5 for c in v) for v in CUBE_V], CUBE_F)
ch.parent = par
ch.location = (1, 0, 0)
export('parented.fbx')

# cm-units: a 1 m cube written in centimetres (UnitScaleFactor 1, numbers 100 times bigger)
reset()
mesh_object('CubeCm', [tuple(c * .5 for c in v) for v in CUBE_V], CUBE_F)
bpy.context.scene.unit_settings.scale_length = 0.01
export('cm-units.fbx', apply_unit_scale=True, apply_scale_options='FBX_SCALE_NONE', global_scale=100.0)
bpy.context.scene.unit_settings.scale_length = 1.0

# concave: one L-shaped 6-corner polygon in the XY plane (area 3), facing +Z
reset()
mesh_object('L', [(0, 0, 0), (2, 0, 0), (2, 1, 0), (1, 1, 0), (1, 2, 0), (0, 2, 0)], [(0, 1, 2, 3, 4, 5)])
export('concave.fbx')


# y-up: a 1 x 2 x 3 m box written Y up, -Z forward (Maya's axes, Blender's default export)
reset()
mesh_object('Box', [(v[0] * .5, v[1] * 1, v[2] * 1.5) for v in CUBE_V], CUBE_F)
export('y-up.fbx', axis_up='Y', axis_forward='-Z')


# smooth-sphere: a UV sphere shaded smooth (the file's normals bend across faces)
reset()
me = bpy.data.meshes.new('Sphere')
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=8, radius=1); bm.to_mesh(me); bm.free()
for p in me.polygons:
    p.use_smooth = True
bpy.context.scene.collection.objects.link(bpy.data.objects.new('Sphere', me))
export('smooth-sphere.fbx', mesh_smooth_type='OFF')


# two-mats-7500: re-encode the 7400 file with 64-bit record headers
def read_records(b, off, end, v64):
    recs = []
    hl = 25 if v64 else 13
    while off < end:
        if v64:
            eo, n, pl, nl = struct.unpack_from('<QQQB', b, off)
        else:
            eo, n, pl, nl = struct.unpack_from('<IIIB', b, off)
        if eo == 0:
            off += hl
            break
        name = b[off + hl:off + hl + nl]
        p0 = off + hl + nl
        props = b[p0:p0 + pl]
        kids = read_records(b, p0 + pl, eo, v64) if p0 + pl < eo else []
        recs.append((name, n, props, kids))
        off = eo
    return recs


def write_records(recs, base, v64):
    out_b = bytearray()
    for name, n, props, kids in recs:
        body = bytearray()
        if kids:
            hl = 25 if v64 else 13
            start = base + len(out_b) + hl + len(name) + len(props)
            body += write_records(kids, start, v64)
            body += b'\0' * hl
        hl = 25 if v64 else 13
        end = base + len(out_b) + hl + len(name) + len(props) + len(body)
        head = struct.pack('<QQQB' if v64 else '<IIIB', end, n, len(props), len(name))
        out_b += head + name + props + body
    return out_b


src = open(os.path.join(out, 'two-mats.fbx'), 'rb').read()
ver = struct.unpack_from('<I', src, 23)[0]
assert ver < 7500, ver
recs = read_records(src, 27, len(src), False)
head = bytearray(src[:27])
struct.pack_into('<I', head, 23, 7500)
body = write_records(recs, 27, True) + b'\0' * 25
open(os.path.join(out, 'two-mats-7500.fbx'), 'wb').write(bytes(head) + body + src[-(len(src) - (27 + len(write_records(recs, 27, False)) + 13)):])
print('fixtures written to', out)
