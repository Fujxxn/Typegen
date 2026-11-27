# Vesper Veil's cluster seeds measured from references/vesper/vesper-veil-ref.png. Each mass picked in
# training-data/vesper/masses-pick.json (a strand axis a -> b and a half band, in reference px) is resampled along its
# axis, thinned to its centre lines, and each line kept with its width (the medial axis: the discs along it rebuild the
# mass). So a seed is the mass's own strands, which the brush inks through its smooth union: webbing, windows, thorns and
# blades come out as drawn. Lines cut by the edge of the band taper off there.
# python _test/measure/vesper_masses.py   -> training-data/vesper/masses.json, passes/vesper-veil/masses/<id>.png (the
# mass as cut out, for rigs/vesper-seeds.js) and the VEIL_CLUSTERS rows on stdout (for brushes.js)
import json, math, os, sys
import numpy as np
import cv2
from PIL import Image
from scipy import ndimage as nd

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
U_REF = 15.0          # a stroke width in the reference, px (the study project draws it at w ~0.5 x 30 px)
INK = 165             # darker than this is graphite (the pale membranes between strands stay paper: Graphite Grain greys the webbing)
FAINT = 205           # a thorn or blade tip runs on while the graphite is darker than this
OUT = os.path.join(ROOT, 'passes', 'vesper-veil', 'masses'); os.makedirs(OUT, exist_ok=True)

ref = np.asarray(Image.open(os.path.join(ROOT, 'references', 'vesper', 'vesper-veil-ref.png')).convert('L'), dtype=np.float32)
picks = json.load(open(os.path.join(ROOT, 'training-data', 'vesper', 'masses-pick.json')))
NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

def rdp(p, eps):
    if len(p) < 3: return list(range(len(p)))
    a, b = np.array(p[0][:2]), np.array(p[-1][:2]); d = b - a; L = np.hypot(*d) or 1
    dist = [abs(d[0] * (q[1] - a[1]) - d[1] * (q[0] - a[0])) / L for q in p]
    i = int(np.argmax(dist))
    if dist[i] <= eps: return [0, len(p) - 1]
    l = rdp(p[:i + 1], eps); r = rdp(p[i:], eps)
    return l[:-1] + [x + i for x in r]

out, rows = {}, []
for name, m in picks.items():
    (ax, ay), (bx, by), half = m['a'], m['b'], m['half']
    L = math.hypot(bx - ax, by - ay); tx, ty = (bx - ax) / L, (by - ay) / L; nx, ny = -ty, tx
    pad = int(0.12 * L)
    S = np.arange(-pad, L + pad + 1); N = np.arange(-half, half + 1)
    ss, nn = np.meshgrid(S, N)
    g = nd.map_coordinates(ref, [ay + ss * ty + nn * ny, ax + ss * tx + nn * nx], order=1, cval=255)
    Image.fromarray(g.clip(0, 255).astype(np.uint8)).save(os.path.join(OUT, name + '.png'))
    ink = nd.median_filter(g, 3) < INK
    lab, _ = nd.label(ink)
    mid = lab[half - 4:half + 5, pad:int(pad + L)]
    ink = np.isin(lab, np.unique(mid[mid > 0]))                      # what is joined to the strand
    hole = nd.binary_fill_holes(ink) & ~ink
    hl, nh = nd.label(hole)
    sizes = nd.sum(hole, hl, range(1, nh + 1))
    for i, a in enumerate(sizes):
        if a < 5: ink[hl == i + 1] = True                            # (pin holes closed)
    edt = nd.distance_transform_edt(ink)
    sk = cv2.ximgproc.thinning(ink.astype(np.uint8) * 255) > 0
    H, W = sk.shape
    deg = np.zeros(sk.shape, dtype=np.int32)
    pk = np.pad(sk, 1)
    for dy, dx in NB: deg += pk[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]
    deg *= sk
    node = sk & (deg != 2)
    # the lines between junctions: a junction is a clump of touching node pixels; a line is walked over plain pixels
    # (two neighbours each) from one clump to the next
    used = np.zeros_like(sk); chains = []
    def step(y, x, py, px):
        for dy, dx in NB:
            q = (y + dy, x + dx)
            if 0 <= q[0] < H and 0 <= q[1] < W and sk[q] and q != (py, px) and not used[q]:
                yield q
    def walk(y0, x0, y, x):
        path = [(y0, x0), (y, x)]; used[y, x] = True; py, px = y0, x0
        while not node[y, x]:
            nxt = [q for q in step(y, x, py, px)]
            ends = [q for q in nxt if node[q]]
            nxt = ends[:1] or [q for q in nxt if not node[q]][:1]
            if not nxt: break
            py, px = y, x; y, x = nxt[0]
            if not node[y, x]: used[y, x] = True
            path.append((y, x))
        return path
    for y, x in zip(*np.nonzero(node)):
        for dy, dx in NB:
            y2, x2 = y + dy, x + dx
            if 0 <= y2 < H and 0 <= x2 < W and sk[y2, x2] and not node[y2, x2] and not used[y2, x2]:
                chains.append(walk(y, x, y2, x2))
    # rings with no node at all (a strand round one window)
    while True:
        left = np.argwhere(sk & ~node & ~used)
        if not len(left): break
        y, x = map(int, left[0]); used[y, x] = True
        nb = [q for q in step(y, x, -1, -1)]
        if not nb: continue
        p = walk(y, x, *nb[0])
        if len(p) > 6: chains.append(p + [p[0]])
    # spurs: a free end shorter than the width where it starts is noise of the thinning, not a thorn
    free = lambda q: deg[q] == 1
    res = []
    for c in chains:
        if len(c) < 2: continue
        if free(c[0]) != free(c[-1]):
            root = c[-1] if free(c[0]) else c[0]
            if len(c) < max(4, 1.6 * edt[root]): continue
        pts = [(float(S[x]), float(N[y]), float(edt[y, x])) for y, x in c]
        # a free tip runs on through the fainter graphite (lighter than INK, darker than FAINT) to its real point
        for end in (((0, 1),) if free(c[0]) else ()) + (((-1, -2),) if free(c[-1]) else ()):
            e, back = end
            far = pts[max(0, len(pts) - 6)] if e == -1 else pts[min(len(pts) - 1, 5)]
            s0, n0, r0 = pts[e]; ds, dn = s0 - far[0], n0 - far[1]; dl = math.hypot(ds, dn)
            if dl < 1: continue
            ds, dn = ds / dl, dn / dl; ext = []
            for j in range(1, int(3 * U_REF)):
                ps, pn = s0 + ds * j, n0 + dn * j
                ci, ri = int(round(ps - S[0])), int(round(pn - N[0]))
                if not (0 <= ci < W and 0 <= ri < H) or g[ri, ci] >= FAINT: break
                ext.append((ps, pn))
            if len(ext) < 3: continue
            ext = [(ps, pn, max(0.3, r0 * (1 - (j + 1) / len(ext)))) for j, (ps, pn) in enumerate(ext)]
            pts = pts + ext if e == -1 else ext[::-1] + pts
        pts = [pts[i] for i in rdp(pts, 0.6)]
        # every free end comes to a point (a thorn fading out before INK would otherwise end in a round blob)
        for e, nb in (((0, 1),) if free(c[0]) else ()) + (((-1, -2),) if free(c[-1]) else ()):
            if len(pts) < 2: break
            pts[e] = (pts[e][0], pts[e][1], min(pts[e][2], 0.4))
            if len(pts) > 2: pts[nb] = (pts[nb][0], pts[nb][1], min(pts[nb][2], 0.6 * pts[nb + (1 if nb > 0 else -1)][2] + 0.2))
        # a line cut by the band's edge ends in a taper, as the reference's strands run out
        # a line that leaves through the side of the band is another strand passing (the stroke's neighbours draw those):
        # only the mass's own lines are kept, and the strand it sits on, cut where the band ends
        if any(abs(pts[e][1]) >= half - 2 for e in (0, -1)): continue
        for end in (0, -1):
            s0, n0, r0 = pts[end]
            if s0 <= S[0] + 2 or s0 >= S[-1] - 2: pts[end] = (s0, n0, 0.15)
        res.append(pts)
    # what is left joined to the strand (lines meeting end to end, within a few px)
    par = list(range(len(res)))
    def root(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    ends = [(i, p) for i, c in enumerate(res) for p in (c[0], c[-1])]
    for a in range(len(ends)):
        for b in range(a + 1, len(ends)):
            (i, p), (j, q) = ends[a], ends[b]
            if math.hypot(p[0] - q[0], p[1] - q[1]) <= 3 + 0.5 * (p[2] + q[2]): par[root(i)] = root(j)
    axis = {root(i) for i, c in enumerate(res) if any(abs(n0) < 5 and 0 <= s0 <= L for s0, n0, r in c)}
    res = [[v for s0, n0, r in c for v in (round(s0 / L, 3), round(n0 / U_REF, 2), round(r / U_REF, 2))] for i, c in enumerate(res) if root(i) in axis]
    out[name] = {'note': m['note'], 'len': round(L / U_REF, 2), 'chains': res}
    rows.append(name)
    print(f'  // {name}: {len(res)} lines, {sum(len(c) // 3 for c in res)} points', file=sys.stderr)

json.dump(out, open(os.path.join(ROOT, 'training-data', 'vesper', 'masses.json'), 'w'))
for name in rows:
    o = out[name]
    print(f"  {{ id: '{name}', len: {o['len']}, chains: {json.dumps(o['chains'], separators=(',', ':'))} }},")
