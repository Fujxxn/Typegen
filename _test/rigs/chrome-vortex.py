# Chrome vortex study (reference: dark chrome blades swirling round a red neon sigil).
# Run: blender -b -P _test/rigs/chrome-vortex.py -- [--samples N] [--size PX] [--seed S] [--engine eevee]
# Writes passes/chrome-vortex/vortex.png and vortex.blend.
#
# What makes the look, one block each below:
#   blades   : 2D crescent outlines, extruded + bevelled (curve objects), a thorn or two, an inset rib (panel line)
#   layout   : seeded copies swept round a centre, each tilted in 3D and set at its own height
#   material : near-black metal, low roughness, thin film (the green / violet sheen)
#   lights   : coloured emissive softboxes the chrome reflects; the world stays black
#   sigil    : red emissive ring + spokes at z = 0, so blades pass over and under it
import bpy, math, random, sys, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, d):
    return type(d)(argv[argv.index(name) + 1]) if name in argv else d
SAMPLES = arg('--samples', 128)
SIZE = arg('--size', 1080)
SEED = arg('--seed', 7)
ENGINE = arg('--engine', 'cycles')      # eevee: Blender's real-time renderer, what Typegen's Rendered look copies (writes vortex-eevee.png)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'passes', 'chrome-vortex')
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
rng = random.Random(SEED)

# ---------------- materials ----------------
def principled(name, color, metal, rough, film=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if film and 'Thin Film Thickness' in b.inputs:
        b.inputs['Thin Film Thickness'].default_value = film
        b.inputs['Thin Film IOR'].default_value = 1.45
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m

CHROME = principled('DarkChrome', (0.035, 0.04, 0.05), 1.0, 0.08, film=0)
RIB = principled('RibChrome', (0.06, 0.06, 0.075), 1.0, 0.05, film=0)
NEON = principled('RedNeon', (0.6, 0.02, 0.03), 0.0, 0.25, emit=(1.0, 0.0, 0.01), strength=1.5)

def emissive(name, rgb, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*rgb, 1)
    e.inputs['Strength'].default_value = strength
    lp = nt.nodes.new('ShaderNodeLightPath')
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mix = nt.nodes.new('ShaderNodeMixShader')
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    # seen by reflections only: the camera looks straight through the softbox
    nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs[0])
    nt.links.new(e.outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return m

# ---------------- blades ----------------
def crescent(L, W, bend, bias, n=48, inset=0.0):
    """Outline of one blade in its own plane: root at the origin, sweeping +x and curling by `bend` radians.
    Width swells near the root and runs out to a needle tip; `bias` pushes more of it to the outer side."""
    pts_c, nrm = [], []
    for i in range(n + 1):
        t = i / n
        a = bend * t
        # centreline: an arc whose curl tightens toward the tip
        R = L / max(abs(bend), 1e-3)
        c = Vector((R * math.sin(a), R * (1 - math.cos(a)) * (1 if bend >= 0 else -1), 0)) if abs(bend) > 1e-3 else Vector((L * t, 0, 0))
        tang = Vector((math.cos(a), math.sin(a) * (1 if bend >= 0 else -1), 0))
        pts_c.append(c)
        nrm.append(Vector((-tang.y, tang.x, 0)))
    def w(t):
        # pointed at both ends, widest about a third along: a scimitar, not a slug
        return W * math.sin(math.pi * t ** 0.72) ** 0.85
    left = [pts_c[i] + nrm[i] * max(0.0, w(i / n) * (1 + bias) - inset) for i in range(n + 1)]
    right = [pts_c[i] - nrm[i] * max(0.0, w(i / n) * (1 - bias) - inset) for i in range(n + 1)]
    return left + right[::-1][1:-1]

def curve_obj(name, outline, extrude, bevel, mat, res=3):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = res
    sp = cu.splines.new('POLY')
    sp.points.add(len(outline) - 1)
    for p, v in zip(sp.points, outline):
        p.co = (v.x, v.y, 0, 1)
    sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, cu)
    ob.data.materials.append(mat)
    sc.collection.objects.link(ob)
    return ob

def blade(idx, L, W, bend, bias):
    parts = []
    thick = W * 0.22
    body = curve_obj(f'blade{idx}', crescent(L, W, bend, bias), thick, thick * 0.28, CHROME)
    parts.append(body)
    # panel line: a slightly thicker inset rib so the face steps (two edges catch light, not one)
    rib = curve_obj(f'blade{idx}.rib', crescent(L * 0.93, W, bend * 0.97, bias, inset=W * 0.32), thick * 1.35, thick * 0.3, RIB, res=2)
    parts.append(rib)
    # thorns: short curved spikes off the outer edge
    for k in range(rng.choice([1, 1, 2, 2, 3, 4])):
        t = rng.uniform(0.18, 0.6)
        a = bend * t
        R = L / max(abs(bend), 1e-3)
        sgn = 1 if bend >= 0 else -1
        base = Vector((R * math.sin(a), R * (1 - math.cos(a)) * sgn, 0))
        th = curve_obj(f'blade{idx}.thorn{k}', crescent(L * rng.uniform(0.16, 0.3), W * 0.35, -bend * 0.8, 0.2), thick * 0.7, thick * 0.3, CHROME, res=2)
        th.location = base
        th.rotation_euler = (0, 0, a * sgn + rng.uniform(0.5, 1.1) * -sgn)
        parts.append(th)
    root = bpy.data.objects.new(f'blade{idx}.root', None)
    sc.collection.objects.link(root)
    for p in parts:
        p.parent = root
    return root

# ---------------- layout: a vortex of seeded copies ----------------
N = 78
for i in range(N):
    L = rng.uniform(3.0, 6.5)
    W = rng.uniform(0.28, 0.58)
    bend = rng.uniform(0.7, 1.5)          # all curl the same way: that reads as a swirl
    bias = rng.uniform(0.15, 0.45)
    root = blade(i, L, W, bend, bias)
    th = rng.uniform(0, 2 * math.pi)
    r0 = rng.uniform(1.6, 4.8)
    z = rng.uniform(-2.2, 1.6)
    root.location = (r0 * math.cos(th), r0 * math.sin(th), z)
    # point roughly outward-and-round (tangent leaning out), then tip each one out of the plane
    head = th + math.pi / 2 - rng.uniform(0.2, 0.9)
    root.rotation_euler = (rng.uniform(-0.55, 0.55), rng.uniform(-0.35, 0.35), head)
    s = rng.uniform(0.8, 1.15)
    root.scale = (s, s, s)

# ---------------- red sigil at z = 0 ----------------
def tube(name, pts, r, cyclic=False):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 3
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for p, v in zip(sp.points, pts):
        p.co = (*v, 1)
    sp.use_cyclic_u = cyclic
    ob = bpy.data.objects.new(name, cu)
    ob.data.materials.append(NEON)
    sc.collection.objects.link(ob)
    return ob

for R, rr in ((3.6, 0.07), (3.35, 0.035)):
    tube(f'ring{R}', [(R * math.cos(a), R * math.sin(a), 0) for a in [k / 160 * 2 * math.pi for k in range(160)]], rr, cyclic=True)
tube('ringIn', [(1.1 * math.cos(a), 1.1 * math.sin(a), 0) for a in [k / 90 * 2 * math.pi for k in range(90)]], 0.05, cyclic=True)
for k in range(8):  # the eight-point star
    a = k * math.pi / 4
    tube(f'spoke{k}', [(0, 0, 0), (1.1 * math.cos(a), 1.1 * math.sin(a), 0)], 0.045)
for a in (0, math.pi / 2, math.pi, 3 * math.pi / 2):  # cross arms out to the ring, with ticks
    tube(f'arm{a:.2f}', [(1.1 * math.cos(a), 1.1 * math.sin(a), 0), (3.6 * math.cos(a), 3.6 * math.sin(a), 0)], 0.04)
    for d in (2.1, 2.8):
        c = Vector((d * math.cos(a), d * math.sin(a), 0)); n = Vector((-math.sin(a), math.cos(a), 0)) * 0.28
        tube(f'tick{a:.2f}{d}', [tuple(c - n), tuple(c + n)], 0.035)
for k in range(28):  # beads on the ring
    a = k / 28 * 2 * math.pi + 0.05
    tube(f'bead{k}', [(3.48 * math.cos(a), 3.48 * math.sin(a), 0), (3.48 * math.cos(a + 0.05), 3.48 * math.sin(a + 0.05), 0)], 0.06)

# ---------------- lights: coloured softboxes for the chrome to mirror ----------------
def softbox(name, rgb, strength, loc, size, look=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc)
    ob = bpy.context.object
    ob.name = name
    ob.scale = (*size, 1)
    d = Vector(look) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    ob.data.materials.append(emissive(name + 'M', rgb, strength))
    return ob

softbox('blueStrip', (0.15, 0.25, 1.0), 9, (-7, 3, 6), (2.0, 12))
softbox('violet', (0.55, 0.2, 1.0), 6, (6, 6, 5), (6, 3))
softbox('green', (0.2, 1.0, 0.35), 2.5, (5, -7, 3), (3, 7))
softbox('white', (1, 1, 1), 10, (-3, -6, 9), (8, 1.2))
softbox('rimWhite', (0.9, 0.9, 1.0), 7, (8, -1, -2), (1.5, 10))
# overhead strips: faces turned up toward the camera mirror what is above it, so these give the grey metal and its streaks
softbox('topGrey', (0.8, 0.82, 0.9), 0.9, (0, 0, 22), (40, 40))
softbox('topWhite', (1, 1, 1), 6, (-4, 5, 18), (14, 1.0), look=(4, -5, 0))
softbox('topBlue', (0.2, 0.3, 1.0), 5, (5, 3, 18), (1.6, 16))
softbox('topGreen', (0.25, 1.0, 0.4), 1.2, (-6, -4, 17), (1.2, 10))

w = bpy.data.worlds.new('Black')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)
sc.world = w

# ---------------- camera + render ----------------
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
sc.collection.objects.link(cam)
cam.location = (0.6, -1.2, 8.6)
cam.rotation_euler = (math.radians(6), 0, math.radians(-8))
cam.data.lens = 32
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = 8.6
cam.data.dof.aperture_fstop = 4.0
sc.camera = cam

if ENGINE == 'eevee':
    for name in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try:
            sc.render.engine = name; break
        except TypeError:
            pass
    ev = sc.eevee
    for k, v in (('use_raytracing', True), ('taa_render_samples', SAMPLES), ('use_shadows', True)):
        if hasattr(ev, k): setattr(ev, k, v)
else:
    sc.render.engine = 'CYCLES'
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = SIZE
sc.render.film_transparent = False
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - High Contrast' if 'AgX - High Contrast' in [i.identifier for i in sc.view_settings.bl_rna.properties['look'].enum_items] else 'None'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                sc.cycles.device = 'GPU'
                print('device', kind)
                break
        except TypeError:
            pass
except Exception as e:
    print('gpu off', e)

sc.render.filepath = os.path.join(OUT, 'vortex-eevee.png' if ENGINE == 'eevee' else 'vortex.png')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'vortex-eevee.blend' if ENGINE == 'eevee' else 'vortex.blend'))
bpy.ops.render.render(write_still=True)
print('wrote', sc.render.filepath)
