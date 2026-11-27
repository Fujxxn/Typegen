# Vesper Veil: how the reference's strands are built, measured off references/vesper/vesper-veil-ref.png. The ink is thinned
# to centre lines (with widths); every line with a free end is a strand running out to a point. Prints, in px and in
# stroke widths (U_REF): the width at each distance from a free tip (the taper), the widths of lines between two junctions
# (strands and webs), and the free lines' lengths (thorns and blades).
# python _test/measure/vesper_strands.py
import math, os
import numpy as np
import cv2
from PIL import Image
from scipy import ndimage as nd

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
U_REF, INK = 15.0, 170
g = np.asarray(Image.open(os.path.join(ROOT, 'references', 'vesper', 'vesper-veil-ref.png')).convert('L'), dtype=np.float32)
ink = nd.median_filter(g, 3) < INK
edt = nd.distance_transform_edt(ink)
sk = cv2.ximgproc.thinning(ink.astype(np.uint8) * 255) > 0
H, W = sk.shape
NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
pk = np.pad(sk, 1); deg = np.zeros(sk.shape, np.int32)
for dy, dx in NB: deg += pk[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]
deg *= sk
tips = list(zip(*np.nonzero(sk & (deg == 1))))
prof = {}; lens = []
for y, x in tips:
    path = [(y, x)]; seen = {(y, x)}
    while len(path) < 200:
        cy, cx = path[-1]
        nxt = [(cy + dy, cx + dx) for dy, dx in NB if 0 <= cy + dy < H and 0 <= cx + dx < W and sk[cy + dy, cx + dx] and (cy + dy, cx + dx) not in seen]
        if len(nxt) != 1: break
        path.append(nxt[0]); seen.add(nxt[0])
    if len(path) < 6: continue
    lens.append(len(path))
    for i, (py, px) in enumerate(path):
        prof.setdefault(i // 5, []).append(edt[py, px] * 2)
print('free lines (thorns, blades, strand ends):', len(lens), ' length px p25/50/75/90', np.percentile(lens, [25, 50, 75, 90]).round(1))
print('width (px) at distance from the tip:')
for k in sorted(prof)[:30]:
    v = np.array(prof[k])
    if len(v) >= 8: print(f'  {k*5:3d}-{k*5+4:3d} px  n={len(v):3d}  median {np.median(v):4.1f}  p75 {np.percentile(v, 75):4.1f}   = {np.median(v)/U_REF:.2f} u')
inner = edt[sk & (deg == 2)] * 2
print('width of all lines (px) p10/25/50/75/90:', np.percentile(inner, [10, 25, 50, 75, 90]).round(1))
print('ink share:', round(ink.mean(), 3))
