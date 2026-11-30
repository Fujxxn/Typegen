# Reference numbers for icc.js (and a copy of Coated FOGRA39 into passes/color/ for the ui.js color scene: Adobe's profiles are not versioned) from littleCMS (Pillow's ImageCms): sRGB -> CMYK (perceptual; relative colorimetric with black point compensation) and CMYK -> sRGB, for Adobe's installed CMYK profiles. Writes _test/regress/fixtures/icc/<name>.json. Run: python _test/tools/make-icc-fixtures.py
import json, os, itertools
from PIL import Image, ImageCms
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, '_test', 'regress', 'fixtures', 'icc')
DIR = r'C:\Program Files (x86)\Common Files\Adobe\Color\Profiles\Recommended'
os.makedirs(OUT, exist_ok=True)
import shutil
os.makedirs(os.path.join(ROOT, 'passes', 'color'), exist_ok=True)
shutil.copy(os.path.join(DIR, 'CoatedFOGRA39.icc'), os.path.join(ROOT, 'passes', 'color', 'CoatedFOGRA39.icc'))
srgb = ImageCms.createProfile('sRGB')
levels = [0, 51, 102, 153, 204, 255]
rgb = [list(c) for c in itertools.product(levels, repeat=3)] + [[27, 42, 74], [232, 176, 75], [255, 90, 95], [0, 160, 230], [128, 128, 128], [20, 20, 20]]
cl = [0, 64, 128, 191, 255]
cmyk = [list(c) for c in itertools.product(cl, repeat=4)]
def run(src, dst, mode_in, mode_out, data, intent, flags=0):
    t = ImageCms.buildTransform(src, dst, mode_in, mode_out, renderingIntent=intent, flags=flags)
    im = Image.new(mode_in, (len(data), 1)); im.putdata([tuple(c) for c in data])
    return [list(p) for p in ImageCms.applyTransform(im, t).getdata()]
for name in ['CoatedFOGRA39', 'USWebCoatedSWOP']:
    p = ImageCms.getOpenProfile(os.path.join(DIR, name + '.icc'))
    BPC = ImageCms.Flags.BLACKPOINTCOMPENSATION
    out = {
        'profile': name + '.icc', 'rgb': rgb, 'cmyk': cmyk,
        'toCmykPerceptual': run(srgb, p, 'RGB', 'CMYK', rgb, ImageCms.Intent.PERCEPTUAL),
        'toCmykRelativeBpc': run(srgb, p, 'RGB', 'CMYK', rgb, ImageCms.Intent.RELATIVE_COLORIMETRIC, BPC),
        'toRgbRelative': run(p, srgb, 'CMYK', 'RGB', cmyk, ImageCms.Intent.RELATIVE_COLORIMETRIC),
        'toRgbPerceptual': run(p, srgb, 'CMYK', 'RGB', cmyk, ImageCms.Intent.PERCEPTUAL),
    }
    json.dump(out, open(os.path.join(OUT, name + '.json'), 'w'))
    print('wrote', name)
