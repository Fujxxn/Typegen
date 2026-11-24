# The reference as an artist would draw it (the Ribwork way: the input is the gesture, not the picture's pieces): the
# centre line of every black area, split where branches meet, each branch one pen stroke whose pressure is the mark's
# real width along it (twice the distance to the nearest white). Long curved blades come out as one curved stroke, not a
# mosaic of straight pieces. Writes training-data/wildstyle/ref-spines.js (window.REF_STROKES, same shape as
# wild_shards.py's ref-strokes.js: pts in reference pixels, wid the width at each point) and
# passes/wildstyle/measure/ref-spines.png (each stroke over the reference).
#   python _test/measure/wild_spines.py [--min 0.6] (a branch shorter than this many of its own widths is a spur: dropped)
import json, os, sys
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
import wild_measure as M

OUT_DATA = os.path.join(M.ROOT, 'training-data', 'wildstyle')
N8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def reach_ends(P, wid, black):
    """Run each end of a centre line on along its direction while it is still in the black, narrowing to a point."""
    H, W = black.shape
    def run(P, wid):
        if len(P) < 2: return [], []
        u = P[-1] - P[max(0, len(P) - 4)]; L = np.linalg.norm(u)
        if L < 1e-6: return [], []
        u /= L; pts, ws, w0 = [], [], wid[-1]
        for k in range(1, 400):
            q = P[-1] + u * k
            x, y = int(round(q[0])), int(round(q[1]))
            if not (0 <= x < W and 0 <= y < H) or not black[y, x]: break
            pts.append(q)
        n = len(pts)
        return pts, [w0 * (1 - (i + 1) / (n + 1)) for i in range(n)]
    e_pts, e_w = run(P, wid)
    s_pts, s_w = run(P[::-1], wid[::-1])
    P2 = np.array(list(reversed(s_pts))[::3][::-1] if False else list(reversed(s_pts)) + list(P) + e_pts) if (s_pts or e_pts) else P
    W2 = np.array(list(reversed(s_w)) + list(wid) + e_w) if (s_pts or e_pts) else wid
    return P2, W2


def spines(gray, spur=0.6, step=3, mask=None):
    """Centre-line strokes of the black (or of mask, when given: any 0/1 picture, e.g. the white holes inside the black)."""
    black = (gray < 110).astype(np.uint8) if mask is None else mask.astype(np.uint8)
    if mask is None: black = cv2.morphologyEx(black, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))      # (single stray pixels off)
    dist = cv2.distanceTransform(black, cv2.DIST_L2, 5)
    sk = cv2.ximgproc.thinning(black * 255) > 0
    H, W = sk.shape
    inside = lambda y, x: 0 <= y < H and 0 <= x < W
    nb = lambda y, x: [(y + dy, x + dx) for dy, dx in N8 if inside(y + dy, x + dx) and sk[y + dy, x + dx]]
    ys, xs = np.nonzero(sk)
    deg = {(y, x): len(nb(y, x)) for y, x in zip(ys, xs)}
    # nodes: each cluster of junction pixels is one node; each end pixel is one node
    jm = np.zeros((H, W), np.uint8)
    for (y, x), d in deg.items():
        if d >= 3: jm[y, x] = 1
    nj, jl = cv2.connectedComponents(jm, connectivity=8)
    node_of = {}
    for (y, x), d in deg.items():
        if jl[y, x]: node_of[(y, x)] = ('j', int(jl[y, x]))
        elif d <= 1: node_of[(y, x)] = ('e', y, x)
    # branches: walks between nodes over plain pixels
    seen, edges = set(), []
    for (y, x), nd in node_of.items():
        for q in nb(y, x):
            if q in node_of or q in seen:
                if q in node_of and node_of[q] != nd and (min((y, x), q), max((y, x), q)) not in seen:      # two nodes side by side
                    seen.add((min((y, x), q), max((y, x), q)))
                continue
            path, prev, cur = [(y, x)], (y, x), q
            while True:
                path.append(cur); seen.add(cur)
                if cur in node_of: break
                nxt = [r for r in nb(*cur) if r != prev and (r in node_of or r not in seen)]
                if not nxt: break
                nxt.sort(key=lambda r: r not in node_of)      # (step onto a node when there is one)
                prev, cur = cur, nxt[0]
            a, b = nd, node_of.get(path[-1], ('e',) + path[-1])
            edges.append({'a': a, 'b': b, 'path': path})
    width = lambda e: 2 * max(dist[y, x] for y, x in e['path'])
    length = lambda e: float(np.sum(np.hypot(*np.diff(np.array(e['path'], float), axis=0).T))) if len(e['path']) > 1 else 0.0
    def incident(n): return [e for e in edges if e['a'] == n or e['b'] == n]
    def degree(n): return sum((e['a'] == n) + (e['b'] == n) for e in edges)
    def join(e1, e2, n):      # one path through node n
        p1 = e1['path'] if e1['b'] == n else e1['path'][::-1]
        p2 = e2['path'] if e2['a'] == n else e2['path'][::-1]
        other1 = e1['a'] if e1['b'] == n else e1['b']; other2 = e2['b'] if e2['a'] == n else e2['a']
        edges.remove(e1); edges.remove(e2)
        edges.append({'a': other1, 'b': other2, 'path': p1 + p2[1:]})
    def leave(e, n, k=8):      # direction leaving node n along e
        p = e['path'] if e['a'] == n else e['path'][::-1]
        q = np.array(p[min(k, len(p) - 1)], float) - np.array(p[0], float)
        return q / (np.linalg.norm(q) or 1)
    for _ in range(12):
        changed = False
        # spurs: a twig to a free end, short against how wide the mark is there
        for e in list(edges):
            ends = [n for n in (e['a'], e['b']) if n[0] == 'e']
            hub = [n for n in (e['a'], e['b']) if n[0] == 'j']
            if ends and hub and length(e) < spur * max(width(e), 2 * dist[tuple(e['path'][0])] if e['a'][0] == 'j' else 2 * dist[tuple(e['path'][-1])]):
                edges.remove(e); changed = True
        # a node left with two branches: one path through it
        for n in {e[k] for e in edges for k in ('a', 'b') if e[k][0] == 'j'}:
            inc = incident(n)
            if len(inc) == 2 and inc[0] is not inc[1]:
                join(inc[0], inc[1], n); changed = True
        # a crossing: the two branches that run on most straight are one stroke
        for n in {e[k] for e in edges for k in ('a', 'b') if e[k][0] == 'j'}:
            inc = [e for e in incident(n) if e['a'] != e['b']]
            if len(inc) < 3: continue
            best = None
            for i1 in range(len(inc)):
                for i2 in range(i1 + 1, len(inc)):
                    c = float(leave(inc[i1], n) @ leave(inc[i2], n))
                    if c < -0.6 and (best is None or c < best[0]): best = (c, inc[i1], inc[i2])
            if best: join(best[1], best[2], n); changed = True
        if not changed: break
    out = []
    for e in edges:
        P = np.array([[x, y] for y, x in e['path']], float)
        if len(P) < 3: continue
        wid = np.array([2 * dist[y, x] for y, x in e['path']])
        L = length(e)
        if L < 0.8 * max(wid.max(), 1): continue      # (a dot, not a stroke)
        idx = list(range(0, len(P), step)) + ([len(P) - 1] if (len(P) - 1) % step else [])
        P, wid = P[idx], wid[idx]
        P, wid = reach_ends(P, wid, black)      # (a centre line stops half a width short of a tip: run it on to the edge)
        if wid[: len(wid) // 2].sum() < wid[len(wid) // 2:].sum():      # fat end first, as a hand would start
            P, wid = P[::-1], wid[::-1]
        out.append({'pts': [[round(float(a), 1), round(float(b), 1)] for a, b in P], 'w': round(float(wid.max()), 2),
                    'wid': [round(float(max(v, 0.5)), 2) for v in wid], 'len': round(L, 1)})
    return out


if __name__ == '__main__':
    spur = float(sys.argv[sys.argv.index('--min') + 1]) if '--min' in sys.argv else 0.6
    os.makedirs(OUT_DATA, exist_ok=True); os.makedirs(M.OUT, exist_ok=True)
    g = M.load_ink_panel(M.REF)
    st = spines(g, spur)
    with open(os.path.join(OUT_DATA, 'ref-spines.js'), 'w') as f:
        f.write('window.REF_STROKES = ' + json.dumps({'size': [g.shape[1], g.shape[0]], 'strokes': st}) + ';\n')
    ov = cv2.resize(cv2.cvtColor(g, cv2.COLOR_GRAY2BGR), (g.shape[1] * 2, g.shape[0] * 2))
    rnd = np.random.default_rng(2)
    for s in st:
        col = tuple(int(v) for v in rnd.integers(40, 230, 3))
        cv2.polylines(ov, [np.round(np.array(s['pts']) * 2).astype(np.int32)], False, col, 2)
        cv2.circle(ov, tuple(int(v * 2) for v in s['pts'][0]), 3, col, -1)
    cv2.imwrite(os.path.join(M.OUT, 'ref-spines.png'), ov)
    print(json.dumps({'strokes': len(st), 'median_len_px': float(np.median([s['len'] for s in st]))}))
