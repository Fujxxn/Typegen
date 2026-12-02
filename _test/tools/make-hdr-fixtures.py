# Writes small HDRI files with known pixels for hdrimage.js's tests, as Blender writes them.
# Run: blender -b -P _test/tools/make-hdr-fixtures.py
# Out: _test/regress/fixtures/hdr/{rgbe.hdr, none.exr, zip.exr, zips.exr, piz.exr, float.exr}. Pixel (x, y), y from the top:
#   r = (x + 1) / 8, g = (y + 1) / 2, b = 0.01 * (x + y) + 0.002   (g goes above 1: HDR)
import bpy, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, '_test', 'regress', 'fixtures', 'hdr')
os.makedirs(OUT, exist_ok=True)
W, H = 24, 12
img = bpy.data.images.new('hdr_in', W, H, float_buffer=True, alpha=False)
img.colorspace_settings.name = 'Linear Rec.709'
px = []
for j in range(H):                 # Blender's rows go bottom up
    y = H - 1 - j
    for x in range(W):
        px += [(x + 1) / 8, (y + 1) / 2, 0.01 * (x + y) + 0.002, 1.0]
img.pixels = px
sc = bpy.context.scene
s = sc.render.image_settings
def save(name, fmt, codec=None, depth='16'):
    s.file_format = fmt
    s.color_mode = 'RGB'
    if fmt == 'OPEN_EXR':
        s.color_depth = depth
        s.exr_codec = codec
    img.save_render(os.path.join(OUT, name), scene=sc)
    print('wrote', name)
save('rgbe.hdr', 'HDR')
for name, codec in (('none.exr', 'NONE'), ('zip.exr', 'ZIP'), ('zips.exr', 'ZIPS'), ('piz.exr', 'PIZ')):
    save(name, 'OPEN_EXR', codec)
save('float.exr', 'OPEN_EXR', 'NONE', '32')
