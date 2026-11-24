# The reference's shards, one by one (the Ribwork way: measure the repeating unit). Cuts the ink panel of
# references/wildstyle/reference.webp into its black shards and measures each along its long axis. Touching shards are
# parted where the outline turns sharply inward (a concave corner): each black region's outline is simplified to a
# polygon and cut, again and again, from a concave corner to the nearest corner it can see, until every piece is convex.
# Each piece: its axis ends (fat end first), length, widest, width profile (12 steps, share of its widest), where the
# widest point sits. Writes
#   training-data/wildstyle/ref-shards.json   the table + medians (the brush's shard profile is fitted to these)
#   training-data/wildstyle/ref-strokes.js     window.REF_STROKES: one straight stroke per shard, in reference pixels,
#                                              for _test/rigs/wildbrush.html?ref=1 (the brush redraws the reference)
#   passes/wildstyle/measure/ref-shards.png    every piece filled in its own colour, with its axis
# python _test/measure/wild_shards.py
import json, os, sys
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
import wild_measure as M

OUT_DATA = os.path.join(M.ROOT, 'training-data', 'wildstyle')
STEPS = 20


def area(P):
    x, y = P[:, 0], P[:, 1]
    return 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(np.roll(x, -1), y))


def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def seg_hits(p, q, a, b):
    d1, d2, d3, d4 = cross(a, b, p), cross(a, b, q), cross(p, q, a), cross(p, q, b)
    return (d1 * d2 < 0) and (d3 * d4 < 0)


def inside(P, x, y):
    c = False
    for i in range(len(P)):
        a, b = P[i], P[i - 1]
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            c = not c
    return c


def reflex(P, i, ccw, sharp):
    a, b, c = P[i - 1], P[i], P[(i + 1) % len(P)]
    z = cross(a, b, c)
    turn = abs(np.degrees(np.arctan2(abs(z), np.dot(b - a, c - b))))
    return ((z < 0) if ccw else (z > 0)) and turn > sharp


def split(P, sharp=25, depth=0):
    """Convex pieces of a simple polygon, cut between concave corners (ears of a greedy Hertel-Mehlhorn)."""
    if len(P) < 4 or depth > 60:
        return [P]
    ccw = area(P) > 0
    refl = [i for i in range(len(P)) if reflex(P, i, ccw, sharp)]
    if not refl:
        return [P]
    best = None
    for i in refl:
        for j in range(len(P)):
            if abs(i - j) <= 1 or {i, j} == {0, len(P) - 1}:
                continue
            p, q = P[i], P[j]
            m = (p + q) / 2
            if not inside(P, m[0], m[1]):
                continue
            if any(seg_hits(p, q, P[k], P[(k + 1) % len(P)]) for k in range(len(P))):
                continue
            L = float(np.hypot(*(q - p))) * (0.7 if j in refl else 1.0)      # (corner to corner: both concave corners close at once)
            if best is None or L < best[0]:
                best = (L, i, j)
    if best is None:
        return [P]
    _, i, j = best
    i, j = min(i, j), max(i, j)
    A, B = P[i:j + 1], np.concatenate([P[j:], P[:i + 1]])
    return split(A, sharp, depth + 1) + split(B, sharp, depth + 1)


def measure(P, black=None):
    pts = P.astype(np.float32)
    (cx, cy), (w, h), a = cv2.minAreaRect(pts)
    if w < h:
        w, h, a = h, w, a + 90
    u = np.array([np.cos(np.radians(a)), np.sin(np.radians(a))]); n = np.array([-u[1], u[0]])
    # width profile from the filled piece (raster), so a pointed end measures as a point
    x0, y0 = np.floor(P.min(0)).astype(int) - 2; x1, y1 = np.ceil(P.max(0)).astype(int) + 2
    m = np.zeros((y1 - y0, x1 - x0), np.uint8)
    cv2.fillPoly(m, [np.round(P - [x0, y0]).astype(np.int32)], 1)
    if black is not None:      # only its black: a white window inside the outline is not part of the shard
        H, W = black.shape; cx0, cy0, cx1, cy1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
        sub = np.zeros_like(m); sub[cy0 - y0:cy1 - y0, cx0 - x0:cx1 - x0] = black[cy0:cy1, cx0:cx1]
        m &= sub
    ys, xs = np.nonzero(m)
    if len(xs) < 20:
        return None
    d = np.column_stack([xs + x0, ys + y0]) - [cx, cy]; s, t = d @ u, d @ n
    s0, s1 = s.min(), s.max(); L = float(s1 - s0)
    prof, mids = [], []
    for k in range(STEPS):
        sel = (s >= s0 + L * k / STEPS) & (s <= s0 + L * (k + 1) / STEPS)
        prof.append(float(np.ptp(t[sel]) + 1) if sel.any() else 0.0)
        mids.append(float((t[sel].min() + t[sel].max()) / 2) if sel.any() else 0.0)      # the middle of the mark across, off the axis
    prof, mids = np.array(prof), np.array(mids)
    ends = [np.array([cx, cy]) + u * s0, np.array([cx, cy]) + u * s1]
    if prof[:STEPS // 2].sum() < prof[STEPS // 2:].sum():
        prof = prof[::-1]; ends = ends[::-1]; mids = -mids[::-1]      # (read from the other end: across flips too)
    wmax = float(prof.max())
    return {'fat': [round(float(v), 2) for v in ends[0]], 'thin': [round(float(v), 2) for v in ends[1]], 'len': round(L, 2), 'wmax': round(wmax, 2),
            'area': int(len(xs)), 'profile': [round(float(v / wmax), 3) for v in prof], 'mids': [round(float(v), 2) for v in mids], 'peak_at': round(float((np.argmax(prof) + 0.5) / STEPS), 3),
            'poly': [[round(float(x), 1), round(float(y), 1)] for x, y in P]}


def shards(gray, eps=1.2, min_area=40):
    black = (gray < 110).astype(np.uint8)
    cs, _ = cv2.findContours(black, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        if cv2.contourArea(c) < min_area:
            continue
        P = cv2.approxPolyDP(c, eps, True)[:, 0, :].astype(float)
        for piece in split(P):
            if len(piece) >= 3 and abs(area(piece)) >= min_area:
                m = measure(piece, black)
                if m and m['len'] >= 6:
                    out.append(m)
    return out


def holes(gray, min_area=12):
    """The white inside the black (slits, the curl of the 2, cut lines, parting lines): every white region the black closes
    all round, and every narrow one it nearly closes, as centre-line carve strokes (neg: 1), drawn after the shards."""
    import wild_spines
    black = (gray < 110).astype(np.uint8)
    cs, hier = cv2.findContours(black, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    m = np.zeros_like(black)
    for c, h in zip(cs, hier[0]):
        if h[3] >= 0 and cv2.contourArea(c) >= min_area:      # (a child contour: a hole in a black region)
            cv2.drawContours(m, [c], -1, 1, -1)
    m &= (1 - black)
    # and the white the black nearly closes: slits open to an edge, cut lines, parting lines (closing the black over gaps
    # up to 5 px finds them; regions under 15 px are specks)
    slit = cv2.morphologyEx(black, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))) & (1 - black)
    n, lab, st, _ = cv2.connectedComponentsWithStats(slit, 8)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= 40: m[lab == i] = 1
    out = []
    for st in wild_spines.spines(gray, spur=0.4, step=2, mask=m):
        if st['len'] < 12: continue      # (a nick, not a slit)
        P, W = np.array(st['pts'], float), np.array(st['wid'], float)
        for _ in range(3):      # a slit is a clean curve: its line and width smoothed (ends kept)
            P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4; W[1:-1] = (W[:-2] + 2 * W[1:-1] + W[2:]) / 4
        out.append({'pts': [[round(float(a), 1), round(float(b), 1)] for a, b in P], 'w': st['w'], 'wid': [round(float(v), 2) for v in W], 'len': st['len'], 'neg': 1})
    return out


def pen(x):
    """A shard as a pen stroke: from its fat end to its thin end, the pen's width at each step (its measured profile), as
    a stylus would record it. w: its widest; wid: the width at each point."""
    A, B, prof, mids = np.array(x['fat']), np.array(x['thin']), x['profile'], x['mids']
    u = (B - A) / max(np.linalg.norm(B - A), 1e-9); n = np.array([-u[1], u[0]])
    ts = [0.0] + [(k + 0.5) / STEPS for k in range(STEPS)] + [1.0]
    ws, ms = [prof[0]] + prof + [prof[-1]], [mids[0]] + mids + [mids[-1]]
    return {'pts': [[round(float(v), 2) for v in A + (B - A) * t + n * m] for t, m in zip(ts, ms)], 'w': x['wmax'], 'wid': [round(float(v) * x['wmax'], 2) for v in ws]}


if __name__ == '__main__':
    os.makedirs(OUT_DATA, exist_ok=True); os.makedirs(M.OUT, exist_ok=True)
    g = M.load_ink_panel(M.REF)
    sh = shards(g)
    em = M.sheet(g)['em_px']
    big = [x for x in sh if x['len'] > em * 0.12]
    prof = np.median(np.array([x['profile'] for x in big]), axis=0)
    summary = {'em_px': em, 'pieces': len(sh), 'measured': len(big),
               'len_em_q': [round(float(np.percentile([x['len'] / em for x in big], p)), 3) for p in (25, 50, 75)],
               'wmax_over_len_q': [round(float(np.percentile([x['wmax'] / x['len'] for x in big], p)), 3) for p in (25, 50, 75)],
               'peak_at_q': [round(float(np.percentile([x['peak_at'] for x in big], p)), 3) for p in (25, 50, 75)],
               'profile_median': [round(float(v), 3) for v in prof]}
    with open(os.path.join(OUT_DATA, 'ref-shards.json'), 'w') as f:
        json.dump({'summary': summary, 'shards': sh, 'size': [g.shape[1], g.shape[0]]}, f, indent=1)
    carves = holes(g)
    with open(os.path.join(OUT_DATA, 'ref-strokes.js'), 'w') as f:
        f.write('window.REF_STROKES = ' + json.dumps({'size': [g.shape[1], g.shape[0]], 'em': em, 'strokes': [pen(x) for x in sh] + carves}) + ';\n')
    print('carves', len(carves))
    ov = cv2.cvtColor(g, cv2.COLOR_GRAY2BGR); ov = cv2.resize(ov, (ov.shape[1] * 2, ov.shape[0] * 2))
    rnd = np.random.default_rng(1)
    for x in sh:
        col = tuple(int(v) for v in rnd.integers(60, 230, 3))
        cv2.fillPoly(ov, [np.round(np.array(x['poly']) * 2).astype(np.int32)], col)
        cv2.line(ov, tuple(int(v * 2) for v in x['fat']), tuple(int(v * 2) for v in x['thin']), (0, 0, 0), 1)
        cv2.circle(ov, tuple(int(v * 2) for v in x['fat']), 3, (0, 0, 0), -1)
    cv2.imwrite(os.path.join(M.OUT, 'ref-shards.png'), ov)
    print(json.dumps(summary, indent=1))
