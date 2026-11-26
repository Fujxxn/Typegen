# The Liquid brush against references/liquid/woke.png by number (the Ribwork way: measure, redraw, score, list the gaps).
#   python _test/measure/liquid_measure.py ref            measure the reference; writes training-data/liquid/ref-strokes.json
#                                                          (its centre lines as strokes, in reference pixels) and ref.json
#   python _test/measure/liquid_measure.py <render.png>   measure a redraw (_test/measure/liquid_redraw.js writes one) and
#                                                          print it beside the reference, term by term, with the overlap
# Terms (lengths in body widths, so the size of the picture does not matter):
#   width p10/p50/p90 (of the body, along its centre lines), swell (how far the width moves from its local mean), swell
#   length (how far along the line before it changes), edge wobble (how far the outline strays from a smoothed copy of
#   itself) and its wavelength, ends (radius at a free end against the body), drops (loose pieces: how many per body
#   length, their sizes, how far out), joints (how much ink fills in where lines meet), pegs (short stubs sticking out).
import json, os, sys
import numpy as np, cv2

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
REF = os.path.join(ROOT, 'references', 'liquid', 'woke.png')
DATA = os.path.join(ROOT, 'training-data', 'liquid')
OUT = os.path.join(ROOT, 'passes', 'liquid')
BOX = (0, 95, 600, 270)        # the black word on blue, in the reference (x0, y0, x1, y1)


def ref_mask():
    im = cv2.imread(REF)[BOX[1]:BOX[3], BOX[0]:BOX[2]].astype(int)
    return ((im.sum(axis=2) < 200)).astype(np.uint8)


def render_mask(path):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if im.ndim == 3 and im.shape[2] == 4: m = im[:, :, 3] > 127
    else: m = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY) < 128
    return m.astype(np.uint8)


def thin(m):
    """Zhang-Suen thinning"""
    img = m.copy().astype(np.uint8)
    while True:
        changed = False
        for step in (0, 1):
            P = np.pad(img, 1)
            p2, p3, p4, p5, p6, p7, p8, p9 = (P[:-2, 1:-1], P[:-2, 2:], P[1:-1, 2:], P[2:, 2:], P[2:, 1:-1], P[2:, :-2], P[1:-1, :-2], P[:-2, :-2])
            B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
            seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2]
            A = sum(((seq[i] == 0) & (seq[i + 1] == 1)).astype(int) for i in range(8))
            c1 = (p2 * p4 * p6 == 0) if step == 0 else (p2 * p4 * p8 == 0)
            c2 = (p4 * p6 * p8 == 0) if step == 0 else (p2 * p6 * p8 == 0)
            rm = (img == 1) & (B >= 2) & (B <= 6) & (A == 1) & c1 & c2
            if rm.any(): img[rm] = 0; changed = True
        if not changed: return img


NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def graph(sk):
    """skeleton -> list of paths (pixel lists) between ends and junctions"""
    H, W = sk.shape
    pts = set(zip(*np.nonzero(sk)))
    RING = [(-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1)]
    def kind(p):      # 1 an end, 3+ a fork (by the crossings round the pixel, so a diagonal step is no fork), else 2
        v = [(p[0] + a, p[1] + b) in pts for a, b in RING]
        n = sum(v); t = sum(1 for i in range(8) if not v[i] and v[(i + 1) % 8])
        return 1 if n == 1 else (3 if t >= 3 else 2)
    deg = {p: kind(p) for p in pts}
    nodes = {p for p, d in deg.items() if d != 2}
    seen, paths = set(), []
    for n in nodes:
        for a, b in NB:
            q = (n[0] + a, n[1] + b)
            if q not in pts or (n, q) in seen: continue
            path, prev, cur = [n], n, q
            while True:
                path.append(cur); seen.add((prev, cur)); seen.add((cur, prev))
                if cur in nodes: break
                nxt = [(cur[0] + a2, cur[1] + b2) for a2, b2 in NB if (cur[0] + a2, cur[1] + b2) in pts and (cur[0] + a2, cur[1] + b2) != prev and (cur, (cur[0] + a2, cur[1] + b2)) not in seen]
                if not nxt: break
                # prefer 4-neighbours (no corner cutting twice)
                nxt.sort(key=lambda p: abs(p[0] - cur[0]) + abs(p[1] - cur[1]))
                prev, cur = cur, nxt[0]
            paths.append(path)
    # loops with no node
    rest = pts - {p for P in paths for p in P}
    while rest:
        s = rest.pop(); path = [s]; cur = s
        while True:
            nxt = [(cur[0] + a, cur[1] + b) for a, b in NB if (cur[0] + a, cur[1] + b) in rest]
            if not nxt: break
            cur = nxt[0]; rest.discard(cur); path.append(cur)
        if len(path) > 5: paths.append(path + [s])
    return paths, deg


def measure(m, want_strokes=False):
    n, lab, stats, cent = cv2.connectedComponentsWithStats(m, 8)
    areas = stats[1:, cv2.CC_STAT_AREA]
    big = 1 + int(np.argmax(areas)) if len(areas) else 0
    body_ids = [i + 1 for i, a in enumerate(areas) if a >= 0.08 * areas.max()]
    body = np.isin(lab, body_ids).astype(np.uint8)
    D = cv2.distanceTransform(body, cv2.DIST_L2, 5)
    sk = thin(body)
    paths, deg = graph(sk)
    rad = np.array([D[p] for P in paths for p in P]) if paths else np.array([1.0])
    W = float(np.median(rad)) * 2                     # body width, px
    # prune spurs shorter than a width (skeleton noise at bumps), keep the rest as strokes
    keep = []
    for P in paths:
        L = sum(np.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) for i in range(1, len(P)))
        ends = sum(deg.get(P[k], 0) == 1 for k in (0, -1))
        if ends and L < 0.9 * W: continue
        keep.append((P, L))
    length = sum(L for P, L in keep)
    # width along lines: p10/50/90 and how it swells (detrended at 3 widths, its lengthscale by zero crossings)
    widths, swell, cross_len = [], [], []
    for P, L in keep:
        r = np.array([2 * D[p] for p in P], float)
        widths += list(r)
        if len(r) > 8:
            k = max(3, int(1.5 * W))
            ker = np.ones(k) / k
            base = np.convolve(np.pad(r, k, mode='edge'), ker, 'same')[k:-k]
            dev = r - base
            swell += list(np.abs(dev) / W)
            s = np.sign(dev); zc = np.count_nonzero(s[1:] * s[:-1] < 0)
            if zc: cross_len.append(L / zc / W)
    widths = np.array(widths) / W
    # outline wobble: the body's outline against a smoothed copy, in widths; wavelength from its zero crossings
    cs, _ = cv2.findContours(body, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    wob, wl = [], []
    for c in cs:
        c = c[:, 0, :].astype(float)
        if len(c) < 40: continue
        k = max(5, int(1.2 * W))
        sm = np.stack([np.convolve(np.pad(c[:, j], k, mode='wrap'), np.ones(k) / k, 'same')[k:-k] for j in (0, 1)], 1)
        d = c - sm; nrm = np.gradient(sm, axis=0); nrm = np.stack([-nrm[:, 1], nrm[:, 0]], 1); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
        dev = (d * nrm).sum(1)
        wob += list(np.abs(dev) / W)
        s = np.sign(dev); zc = np.count_nonzero(s[1:] * s[:-1] < 0)
        if zc: wl.append(len(c) / zc * 2 / W)
    # free ends: radius at the end against the body width
    ends = []
    for P, L in keep:
        for k in (0, -1):
            if deg.get(P[k], 0) == 1:
                q = P[min(len(P) - 1, int(0.25 * W))] if k == 0 else P[max(0, len(P) - 1 - int(0.25 * W))]
                ends.append(2 * D[q] / W)
    # drops: the pieces apart from the body
    drops = [(float(np.sqrt(a / np.pi)) * 2 / W) for i, a in enumerate(areas) if (i + 1) not in body_ids and a > 6]
    far = []
    bd = cv2.distanceTransform(1 - body, cv2.DIST_L2, 5)
    for i, a in enumerate(areas):
        if (i + 1) in body_ids or a <= 6: continue
        far.append(float(bd[int(cent[i + 1][1]), int(cent[i + 1][0])]) / W)
    # joints: ink in a disc of 1.5 widths round each junction, against what crossing lines alone would hold
    jfill = []
    for p, d0 in deg.items():
        if d0 >= 3:
            y, x = p; r = int(1.5 * W)
            win = body[max(0, y - r):y + r + 1, max(0, x - r):x + r + 1]
            yy, xx = np.mgrid[:win.shape[0], :win.shape[1]]
            disc = (yy - min(y, r)) ** 2 + (xx - min(x, r)) ** 2 <= r * r
            jfill.append(float(win[disc].mean()))
    # pegs: short spurs off a line (a stub one or two widths long with a round head), per length
    pegs = 0
    for P in paths:
        L = sum(np.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) for i in range(1, len(P)))
        ends_ = [deg.get(P[k], 0) for k in (0, -1)]
        if 1 in ends_ and any(e >= 3 for e in ends_) and 0.9 * W <= L <= 2.5 * W: pegs += 1
    q = lambda a, p: float(np.percentile(a, p)) if len(a) else 0.0
    res = {
        'width_px': W, 'length_w': length / W, 'ink_share': float(body.mean()),
        'width_p10': q(widths, 10), 'width_p90': q(widths, 90), 'width_spread': q(widths, 90) - q(widths, 10),
        'swell': q(swell, 50), 'swell_p90': q(swell, 90), 'swell_len': q(cross_len, 50),
        'wobble': q(wob, 50), 'wobble_p90': q(wob, 90), 'wobble_len': q(wl, 50),
        'end_ratio': q(ends, 50), 'ends': len(ends),
        'drops_per_10w': len(drops) / max(1e-9, length / W) * 10, 'drop_size': q(drops, 50), 'drop_size_max': q(drops, 100), 'drop_far': q(far, 50),
        'joint_fill': q(jfill, 50), 'joints': len(jfill),
        'pegs_per_10w': pegs / max(1e-9, length / W) * 10,
    }
    if want_strokes:
        # as a hand draws them: through each fork the two arms that run on most straight are one stroke
        def dirn(P, at_start):
            Q = P if at_start else P[::-1]
            a, b = Q[0], Q[min(len(Q) - 1, max(2, int(W)))]
            v = np.array([b[1] - a[1], b[0] - a[0]], float); return v / (np.linalg.norm(v) + 1e-9)
        lines = [list(P) for P, L in keep]
        while True:
            ends = {}
            for i, P in enumerate(lines):
                for e in (0, 1):
                    n_ = P[0] if e == 0 else P[-1]
                    if deg.get(n_, 0) >= 3 or True:
                        key = (round(n_[0] / 3), round(n_[1] / 3))
                        ends.setdefault(key, []).append((i, e))
            best = None
            for key, lst in ends.items():
                for x in range(len(lst)):
                    for y in range(x + 1, len(lst)):
                        (i, ei), (j, ej) = lst[x], lst[y]
                        if i == j: continue
                        c = float(np.dot(dirn(lines[i], ei == 0), dirn(lines[j], ej == 0)))
                        if c < -0.5 and (best is None or c < best[0]): best = (c, i, ei, j, ej)
            if not best: break
            c, i, ei, j, ej = best
            A = lines[i] if ei == 1 else lines[i][::-1]
            B = lines[j] if ej == 0 else lines[j][::-1]
            lines[i] = A + B[1:]; del lines[j]
        keep = [(P, sum(np.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]) for k in range(1, len(P)))) for P in lines]
        strokes = []
        for P, L in keep:
            if L < 0.5 * W: continue
            pts = [(float(p[1]), float(p[0])) for p in P]
            # thinned to about a third of a width between points
            out = [pts[0]]
            for p in pts[1:]:
                if np.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) >= W / 3: out.append(p)
            if out[-1] != pts[-1]: out.append(pts[-1])
            strokes.append({'pts': [v for p in out for v in p], 'r': [float(D[p]) * 2 / W for p in P[::max(1, len(P) // len(out))]][:len(out)]})
        res['strokes'] = strokes
    return res, body, sk


ORDER = ['width_px', 'length_w', 'width_p10', 'width_p90', 'width_spread', 'swell', 'swell_p90', 'swell_len', 'wobble', 'wobble_p90', 'wobble_len',
         'end_ratio', 'ends', 'drops_per_10w', 'drop_size', 'drop_size_max', 'drop_far', 'joint_fill', 'joints', 'pegs_per_10w']


if __name__ == '__main__':
    os.makedirs(DATA, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    arg = sys.argv[1] if len(sys.argv) > 1 else 'ref'
    if arg == 'ref':
        m = ref_mask()
        r, body, sk = measure(m, True)
        json.dump({'box': BOX, 'size': [m.shape[1], m.shape[0]], 'width_px': r['width_px'], 'strokes': r['strokes']}, open(os.path.join(DATA, 'ref-strokes.json'), 'w'))
        r2 = {k: v for k, v in r.items() if k != 'strokes'}
        json.dump(r2, open(os.path.join(DATA, 'ref.json'), 'w'), indent=1)
        cv2.imwrite(os.path.join(OUT, 'ref-mask.png'), (1 - m) * 255)
        vis = cv2.cvtColor(((1 - m) * 255).astype(np.uint8), cv2.COLOR_GRAY2BGR); vis[sk > 0] = (0, 0, 255)
        for s in r['strokes']:
            p = np.array(s['pts']).reshape(-1, 2).astype(int)
            for a, b in zip(p[:-1], p[1:]): cv2.line(vis, tuple(a), tuple(b), (0, 160, 0), 1)
        cv2.imwrite(os.path.join(OUT, 'ref-skeleton.png'), vis)
        print(len(r['strokes']), 'strokes'); [print(f'{k:16s} {r2[k]:.3f}') for k in ORDER]
    else:
        ref = json.load(open(os.path.join(DATA, 'ref.json')))
        m = render_mask(arg)
        rm = ref_mask()
        r, body, sk = measure(m)
        inter = (m & rm).sum() if m.shape == rm.shape else 0
        print(f'overlap (IoU) {inter / max(1, (m | rm).sum()):.3f}' if m.shape == rm.shape else 'sizes differ: no overlap')
        tot = 0
        for k in ORDER:
            a, b = ref[k], r[k]
            rel = abs(b - a) / max(abs(a), 0.05)
            tot += min(rel, 2)
            print(f'{k:16s} ref {a:8.3f}   ours {b:8.3f}   {"!!" if rel > 0.5 else "! " if rel > 0.25 else "  "}')
        print(f'score (sum of relative gaps, lower is closer) {tot:.2f}')
