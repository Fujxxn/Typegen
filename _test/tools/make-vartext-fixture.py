# Reference outlines for vectext.js's variable fonts: fontTools instances the installed Inter variable font at a few
# weights / optical sizes and writes each glyph's points (TrueType, font units) and advance to
# _test/regress/fixtures/vartext/inter.json. Run: python _test/tools/make-vartext-fixture.py
import json, os, glob
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, '_test', 'regress', 'fixtures', 'vartext')
os.makedirs(OUT, exist_ok=True)
src = (glob.glob(os.path.expandvars(r'%LOCALAPPDATA%\Microsoft\Windows\Fonts\Inter-VariableFont_opsz,wght.ttf')) + glob.glob(r'C:\Windows\Fonts\Inter-VariableFont*.ttf'))[0]
TEXT = 'Hamburgefonstiv@.0123éÅ'
out = {'file': os.path.basename(src), 'text': TEXT, 'cases': []}
for loc in [{'wght': 600, 'opsz': 32}, {'wght': 300, 'opsz': 14}, {'wght': 850, 'opsz': 20}]:
    f = TTFont(src)
    inst = instancer.instantiateVariableFont(f, loc)
    cmap, glyf, hmtx = inst.getBestCmap(), inst['glyf'], inst['hmtx']
    glyphs = {}
    for ch in TEXT:
        name = cmap[ord(ch)]
        g = glyf[name]
        coords, ends, flags = g.getCoordinates(glyf)
        glyphs[ch] = {'adv': hmtx[name][0], 'pts': [list(map(float, p)) for p in coords], 'ends': list(ends), 'on': [int(x & 1) for x in flags]}
    out['cases'].append({'loc': loc, 'glyphs': glyphs})
json.dump(out, open(os.path.join(OUT, 'inter.json'), 'w'))
print('wrote', len(out['cases']), 'cases from', src)
