"""Ribcage against the loop reference, by number instead of by eye.

Both pictures are unrolled along the SAME centre line (training-data/ribseeds/spine-centre-0.json: the stretch of the
loop reference where the body lies alone, left side, round the bottom, up to the comb tail) into a strip: x = along
the stroke, y = across it. In that strip the two can be compared row by row, whatever the stroke's shape:

  density     share of the strip that is pen line, per row across        (how much is drawn where)
  lines       pen lines met per body width walking along the stroke      (how closely ribs / claws are packed)
  angle       which way the lines run against the stroke, per row        (0 = along it, 90 = straight across)
  cells       closed pockets inside the body: how many, how big
  reach       how far the claws stand out from the centre line           (body widths)
  pen         width of the pen line

    python _test/measure/rib_profile.py <render.png> [<render2.png> ...] [--ref <image>] [--out <dir>] [--tag <name>]

The render must be drawn along that centre line in the reference's frame (736 x 981), as _test/rigs/ribcage.js does:
    ribDirect({ piece: [[c.pts, c.w]], sty: 'mixed', set: { smooth: { amount: 0 }, pressure: { amount: 0 } }, name })
Prints one table per render (reference | render | difference) and a score (0 = same statistics), and writes
passes/ribcage/<tag>-strips.png: reference strip on top, each render under it.
"""
import sys, os, json
import cv2, numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
args = sys.argv[1:]
def opt(n, d):
    if '--' + n in args:
        i = args.index('--' + n); v = args[i + 1]; del args[i:i + 2]; return v
    return d
REF = opt('ref', os.path.join(ROOT, 'references', 'rib', 'rib-ref-loop.webp'))
OUT = opt('out', os.path.join(ROOT, 'passes', 'ribcage'))
TAG = opt('tag', 'profile')
CENTRE = opt('centre', os.path.join(ROOT, 'training-data', 'ribseeds', 'spine-centre-0.json'))
S0, S1 = float(opt('from', 1.2)), float(opt('to', 7.2))   # body widths along: the full body, before the tail narrows
os.makedirs(OUT, exist_ok=True)

UP = 3                      # strip pixels per picture pixel
ULO, UHI = -0.8, 1.95       # body widths across: - = inside of the loop, + = the claw side. Past these the reference's
                            # other pass comes into the corridor (spine-sections.json: reachIn 95 px, reach 235 px)
ROWS = [(-0.8, -0.5, 'past inner edge'), (-0.5, -0.25, 'inner body'), (-0.25, 0.0, 'mid inner'), (0.0, 0.25, 'mid outer'),
        (0.25, 0.5, 'outer body'), (0.5, 0.8, 'claw roots'), (0.8, 1.2, 'claws'), (1.2, 1.6, 'long claws'), (1.6, 1.95, 'far tips')]

c = json.load(open(CENTRE)); P = np.array(c['pts'], np.float64); BW = float(c['w'])
cum = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
L = cum[-1]
s = np.arange(0, L, 1.0 / UP)
Px, Py = np.interp(s, cum, P[:, 0]), np.interp(s, cum, P[:, 1])
T = np.stack([np.gradient(Px), np.gradient(Py)], 1)
for _ in range(60): T[1:-1] = (T[:-2] + 2 * T[1:-1] + T[2:]) / 4
T /= np.linalg.norm(T, axis=1, keepdims=True)
N = np.stack([-T[:, 1], T[:, 0]], 1)
u = np.arange(ULO * BW, UHI * BW, 1.0 / UP)

def load(path):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if im is None:
        from PIL import Image
        im = np.array(Image.open(path).convert('L'))
    if im.ndim == 3: im = cv2.cvtColor(im[..., :3], cv2.COLOR_BGR2GRAY)
    return im

def unroll(g, side):
    mx = (Px[None, :] + side * u[:, None] * N[None, :, 0]).astype(np.float32)
    my = (Py[None, :] + side * u[:, None] * N[None, :, 1]).astype(np.float32)
    return cv2.remap(g, mx, my, cv2.INTER_CUBIC, borderValue=255)

def side_of(g):
    a, b = unroll(g, 1), unroll(g, -1)
    far = (u > 0.55 * BW) & (u < 0.8 * BW)                          # the claw side: more line just past the body's edge
    return 1 if (a[far] < 128).sum() >= (b[far] < 128).sum() else -1

def measure(g, side):
    st = unroll(g, side)
    line = (st < 150).astype(np.uint8)
    k0, k1 = int(S0 * BW * UP), min(line.shape[1], int(S1 * BW * UP))
    line = line[:, k0:k1]
    sk = cv2.ximgproc.thinning(line * 255) > 0
    dt = cv2.distanceTransform(line, cv2.DIST_L2, 5)
    pen = 2 * np.median(dt[sk]) / UP if sk.any() else 0
    # which way the lines run: structure tensor of the blurred line picture, read on the thinned line
    f = cv2.GaussianBlur(line.astype(np.float32), (0, 0), 1.5)
    gx, gy = cv2.Sobel(f, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(f, cv2.CV_32F, 0, 1, ksize=3)
    jxx, jyy, jxy = [cv2.GaussianBlur(v, (0, 0), 3) for v in (gx * gx, gy * gy, gx * gy)]
    ang = np.degrees(0.5 * np.arctan2(2 * jxy, jxx - jyy)) + 90      # direction of the line, 0..180, 0 = along the stroke
    ang = np.where(ang > 90, 180 - ang, ang)                         # folded: 0 along .. 90 across
    rows = []
    bwpx = BW * UP
    for lo, hi, name in ROWS:
        a, b = int((lo - ULO) * bwpx), int((hi - ULO) * bwpx)
        blk, lb = sk[a:b], line[a:b]
        dens = blk.mean() * bwpx                                     # line length per body width squared, in body widths
        # lines met walking along the stroke: rising edges of the thick line per row, per body width
        met = ((lb[:, 1:] == 1) & (lb[:, :-1] == 0)).sum(axis=1).mean() / (lb.shape[1] / bwpx)
        av = ang[a:b][blk]
        rows.append((name, dens, met, float(np.median(av)) if av.size else 0, float(np.mean(av > 55)) if av.size else 0))
    # pockets: closed paper regions inside the body (|u| < 0.5)
    a, b = int((-0.5 - ULO) * bwpx), int((0.5 - ULO) * bwpx)
    body = (1 - line[a:b]).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(body, connectivity=4)
    hh, ww = body.shape
    areas = []
    for i in range(1, n):
        x, y, w_, h_, ar = stats[i]
        if y == 0 or y + h_ >= hh or x == 0 or x + w_ >= ww: continue   # open to the outside
        areas.append(ar / bwpx ** 2)
    areas = np.array(areas) if areas else np.zeros(1)
    lenbw = line.shape[1] / bwpx
    # reach: the farthest line on the claw side, per station
    idx = np.where(line.any(axis=0), line.shape[0] - 1 - np.argmax(line[::-1], axis=0), 0)
    reach = idx / bwpx + ULO
    out = dict(rows=rows, pen=pen, cells=len(areas) / lenbw, cell_med=float(np.median(areas)), cell_p90=float(np.percentile(areas, 90)),
               cell_share=float(areas.sum() / lenbw), reach50=float(np.median(reach)), reach90=float(np.percentile(reach, 90)),
               reach10=float(np.percentile(reach, 10)), total=float(sk.mean() * bwpx * (UHI - ULO)))
    return out, st

def rel(a, b): return abs(a - b) / max(abs(a), abs(b), 1e-6)

gref = load(REF)
sref = side_of(gref)
R, strip_ref = measure(gref, sref)
strips = [strip_ref]
scores = {}
for path in args:
    g = load(path)
    if g.shape != gref.shape: g = cv2.resize(g, gref.shape[::-1], interpolation=cv2.INTER_AREA)
    M, st = measure(g, side_of(g)); strips.append(st)
    print('\n== %s ==' % os.path.basename(path))
    print('%-16s | %-17s | %-17s | %-15s | %-15s' % ('row across', 'density ref/mine', 'lines/bw ref/mine', 'angle ref/mine', 'across% ref/mine'))
    parts = []
    for (name, d0, m0, a0, x0), (_, d1, m1, a1, x1) in zip(R['rows'], M['rows']):
        print('%-16s | %6.2f %6.2f %s | %6.2f %6.2f %s | %5.0f %5.0f %s | %5.0f %5.0f' % (name, d0, d1, '!!' if rel(d0, d1) > .35 else '! ' if rel(d0, d1) > .18 else '  ',
              m0, m1, '!!' if rel(m0, m1) > .35 else '! ' if rel(m0, m1) > .18 else '  ', a0, a1, '!!' if abs(a0 - a1) > 20 else '! ' if abs(a0 - a1) > 10 else '  ', x0 * 100, x1 * 100))
        wgt = max(d0, d1)
        parts.append((wgt, 0.4 * rel(d0, d1) + 0.35 * rel(m0, m1) + 0.25 * min(1, abs(a0 - a1) / 45)))
    row_score = sum(w * v for w, v in parts) / sum(w for w, _ in parts)
    for k, lab in (('total', 'line drawn (bw per bw of stroke)'), ('pen', 'pen width (px)'), ('cells', 'pockets per bw'), ('cell_med', 'pocket area, median (bw^2)'),
                   ('cell_p90', 'pocket area, big (bw^2)'), ('cell_share', 'paper in pockets (bw^2 per bw)'), ('reach10', 'reach, short (bw)'), ('reach50', 'reach, median (bw)'), ('reach90', 'reach, long (bw)')):
        print('%-34s ref %7.3f   mine %7.3f   %s' % (lab, R[k], M[k], '!!' if rel(R[k], M[k]) > .35 else '! ' if rel(R[k], M[k]) > .18 else ''))
    glob = np.mean([rel(R[k], M[k]) for k in ('total', 'cells', 'cell_med', 'cell_share', 'reach50', 'reach90')])
    scores[os.path.basename(path)] = (0.6 * row_score + 0.4 * glob, row_score, glob)
    print('score %.3f  (rows %.3f, whole %.3f; 0 = same statistics)' % scores[os.path.basename(path)])

h = max(x.shape[1] for x in strips)
sheet = np.vstack([np.pad(x, ((6, 6), (0, h - x.shape[1])), constant_values=255) for x in strips])
sheet = cv2.resize(sheet, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
cv2.imwrite(os.path.join(OUT, TAG + '-strips.png'), sheet)
json.dump({k: v[0] for k, v in scores.items()}, open(os.path.join(OUT, TAG + '-scores.json'), 'w'))
