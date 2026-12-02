# Samples Blender's own AgX view (and its AgX looks) on known linear Rec.709 colours, so render3d.js's AgX can be
# fitted to it and tested against it. Run: blender -b -P _test/tools/make-agx-fixture.py
# Writes _test/regress/fixtures/agx.json: { looks: { base|punchy|high|veryhigh: [[r,g,b linear in], [r,g,b display out]], ... } }
import bpy, os, json, random, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, '_test', 'regress', 'fixtures', 'agx.json')

def samples():
    s = []
    e = -12.5
    while e <= 7.5 + 1e-9:                      # a grey ramp: the curve itself
        v = 0.18 * 2 ** e
        s.append((v, v, v)); e += 0.2
    rng = random.Random(1)
    for _ in range(400):                         # colours: every hue, mostly saturated, -8 .. +6 stops round mid grey
        h, sat, st = rng.random(), rng.random() ** 0.5, rng.uniform(-8, 6)
        i = int(h * 6) % 6; f = h * 6 - int(h * 6)
        p, q, t = 1 - sat, 1 - sat * f, 1 - sat * (1 - f)
        rgb = [(1, t, p), (q, 1, p), (p, 1, t), (p, q, 1), (t, p, 1), (1, p, q)][i]
        k = 0.18 * 2 ** st
        s.append(tuple(c * k for c in rgb))
    return s

S = samples()
W = len(S)
sc = bpy.context.scene
sc.display_settings.display_device = 'sRGB'
sc.view_settings.view_transform = 'AgX'
sc.view_settings.exposure = 0; sc.view_settings.gamma = 1
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_depth = '16'
LOOKS = {'base': 'None', 'punchy': 'AgX - Punchy', 'high': 'AgX - High Contrast', 'veryhigh': 'AgX - Very High Contrast'}
img = bpy.data.images.new('agx_in', W, 1, float_buffer=True, alpha=False)
img.colorspace_settings.name = 'Linear Rec.709'
px = []
for c in S: px += [c[0], c[1], c[2], 1.0]
img.pixels = px
out = {'looks': {}, 'blender': bpy.app.version_string}
tmp = tempfile.mkdtemp()
for key, look in LOOKS.items():
    try: sc.view_settings.look = look
    except TypeError: print('missing look', look); continue
    sc.view_settings.look = look
    path = os.path.join(tmp, key + '.png')
    img.save_render(path, scene=sc)
    got = bpy.data.images.load(path)
    got.colorspace_settings.name = 'Non-Color'          # the stored display values, not decoded again
    g = list(got.pixels)
    out['looks'][key] = [[list(S[i]), [round(g[i * 4 + k], 6) for k in range(3)]] for i in range(W)]
    bpy.data.images.remove(got)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w') as f: json.dump(out, f)
print('wrote', OUT, {k: len(v) for k, v in out['looks'].items()})
