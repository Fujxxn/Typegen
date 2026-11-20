# Pulls the centre lines of the thin ironwork out of a gate picture, for _test/rigs/irongates.js ('traced' gate).
#   python _test/measure/iron_trace.py references/iron/iron-ref-scroll-gate.webp training-data/iron/iron-scroll-gate-trace.json 1200
# (a smaller last number, e.g. 612, traces only the left leaf and tells the rig to mirror it)
# Heavy sections (posts, the bottom rail) are left out: the rig draws those as Post strokes from measurements.
# Output: { size, strokes: [{ pts: [[x, y], ...], w, closed }] } in the picture's pixels. Third argument: only trace
# x below this (the left leaf; the rig mirrors it).
import sys, json
import numpy as np, cv2
from PIL import Image

src, dst, xmax = sys.argv[1], sys.argv[2], int(sys.argv[3])
gray = np.array(Image.open(src).convert('L'))
ink = (gray < 150)        # the iron has highlights: a strict threshold breaks the lines there
H, W = ink.shape
ink[:, xmax:] = False
dist = cv2.distanceTransform(ink.astype(np.uint8), cv2.DIST_L2, 5)
# heavy = large solid areas only (posts, bottom rail); the small knots where scrolls cross stay with the thin work
n_lab, lab, stats, _ = cv2.connectedComponentsWithStats((dist > 6.8).astype(np.uint8))
big = np.isin(lab, [i for i in range(1, n_lab) if stats[i, cv2.CC_STAT_AREA] > 500])
thick = cv2.dilate(big.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))) > 0
thin = ink & ~thick
near_thick = cv2.dilate(thick.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
thin = cv2.morphologyEx(thin.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)) > 0


def zhang_suen(img):
    a = img.astype(np.uint8).copy()
    while True:
        changed = False
        for step in (0, 1):
            p = np.pad(a, 1)
            P2, P3, P4, P5 = p[:-2, 1:-1], p[:-2, 2:], p[1:-1, 2:], p[2:, 2:]
            P6, P7, P8, P9 = p[2:, 1:-1], p[2:, :-2], p[1:-1, :-2], p[:-2, :-2]
            nb = [P2, P3, P4, P5, P6, P7, P8, P9]
            B = sum(n.astype(np.int32) for n in nb)
            A = sum(((nb[i] == 0) & (nb[(i + 1) % 8] == 1)).astype(np.int32) for i in range(8))
            if step == 0: c = (P2 * P4 * P6 == 0) & (P4 * P6 * P8 == 0)
            else: c = (P2 * P4 * P8 == 0) & (P2 * P6 * P8 == 0)
            kill = (a == 1) & (B >= 2) & (B <= 6) & (A == 1) & c
            if kill.any(): a[kill] = 0; changed = True
        if not changed: return a.astype(bool)


sk = zhang_suen(thin)
ys, xs = np.nonzero(sk)
idx = {(int(y), int(x)): i for i, (y, x) in enumerate(zip(ys, xs))}
N = len(idx)
pix = list(idx.keys())
adj = [[] for _ in range(N)]
for (y, x), i in idx.items():
    for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        j = idx.get((y + dy, x + dx))
        if j is not None: adj[i].append(j)
    for dy, dx in ((1, 1), (1, -1), (-1, 1), (-1, -1)):      # a diagonal step only where no square step makes the same link
        j = idx.get((y + dy, x + dx))
        if j is not None and (y + dy, x) not in idx and (y, x + dx) not in idx: adj[i].append(j)
deg = [len(a) for a in adj]
# junction pixels that touch form one junction
node = [-1] * N
nodes = []
for i in range(N):
    if deg[i] != 2 and node[i] < 0:
        if deg[i] >= 3:
            comp, stack = [], [i]; node[i] = len(nodes)
            while stack:
                k = stack.pop(); comp.append(k)
                for j in adj[k]:
                    if deg[j] >= 3 and node[j] < 0: node[j] = len(nodes); stack.append(j)
            nodes.append(comp)
        else:
            node[i] = len(nodes); nodes.append([i])
segs = []          # [pixel indices], from one node to another
seen = set()
for nid, comp in enumerate(nodes):
    for k in comp:
        for j in adj[k]:
            if node[j] == nid or (k, j) in seen: continue
            path, prev, cur = [k], k, j
            seen.add((k, j))
            while node[cur] < 0:
                path.append(cur)
                nxt = [q for q in adj[cur] if q != prev]
                if not nxt: break
                prev, cur = cur, nxt[0]
            path.append(cur)
            seen.add((cur, prev))
            segs.append(path)
used = set(p for s in segs for p in s)
for i in range(N):                                             # closed loops that touch nothing
    if deg[i] == 2 and i not in used:
        path, prev, cur = [i], i, adj[i][0]
        while cur != i and cur not in used:
            path.append(cur); used.add(cur)
            nxt = [q for q in adj[cur] if q != prev]
            if not nxt: break
            prev, cur = cur, nxt[0]
        used.add(i)
        if len(path) > 12: segs.append(path + [i])


def length(s): return sum(np.hypot(pix[a][0] - pix[b][0], pix[a][1] - pix[b][1]) for a, b in zip(s, s[1:]))


# stubs the thinning leaves on the side of a line
segs = [s for s in segs if not ((len(nodes[node[s[0]]]) == 1 and deg[s[0]] == 1) != (len(nodes[node[s[-1]]]) == 1 and deg[s[-1]] == 1) and length(s) < 7)]


def heading(s, at_end):          # which way a segment is going as it arrives at one of its ends
    q = s if at_end else s[::-1]
    a, b = pix[q[max(0, len(q) - 9)]], pix[q[-1]]
    v = np.array([b[1] - a[1], b[0] - a[0]], float); n = np.hypot(*v)
    return v / n if n else v


# at every junction, segments that run straight through each other are one stroke
ends = {}
for si, s in enumerate(segs):
    for e in (0, 1):
        ends.setdefault(node[s[-1] if e else s[0]], []).append((si, e))
link = {}
for nid, lst in ends.items():
    if len(lst) < 2: continue
    pairs = []
    for a in range(len(lst)):
        for b in range(a + 1, len(lst)):
            if lst[a][0] == lst[b][0]: continue
            c = float(np.dot(heading(segs[lst[a][0]], lst[a][1]), heading(segs[lst[b][0]], lst[b][1])))
            pairs.append((c, lst[a], lst[b]))
    taken = set()
    for c, a, b in sorted(pairs):
        if c > -0.72 or a in taken or b in taken: continue
        taken.add(a); taken.add(b); link[a] = b; link[b] = a
done, strokes = set(), []
for si in range(len(segs)):
    if si in done: continue
    # walk back to the start of the chain, then forward
    cur, e = si, 0
    guard = 0
    while (cur, e) in link and guard < 10000:
        nxt, ne = link[(cur, e)]; cur, e = nxt, 1 - ne; guard += 1
        if cur == si: break
    chain, start = [], cur
    e = 1 - e if guard and cur != si else 0
    cur_e = e
    while True:
        done.add(cur)
        s = segs[cur] if cur_e == 0 else segs[cur][::-1]
        chain.extend(s if not chain else s[1:])
        nxt = link.get((cur, 1 - cur_e))
        if not nxt or nxt[0] in done: break
        cur, cur_e = nxt
    strokes.append(chain)


def rdp(p, eps):
    if len(p) < 3: return p
    a, b = p[0], p[-1]; d = b - a; l = np.hypot(*d)
    off = np.abs(d[0] * (p[:, 1] - a[1]) - d[1] * (p[:, 0] - a[0])) / l if l else np.hypot(*(p - a).T)
    i = int(off.argmax())
    if off[i] <= eps: return np.array([a, b])
    return np.vstack([rdp(p[:i + 1], eps)[:-1], rdp(p[i:], eps)])


# solid lumps in the thin work (buds, knobs, collars): each becomes one dot, and the skeleton stubs inside it are dropped
n_b, lab_b, st_b, cen_b = cv2.connectedComponentsWithStats(((dist > 4.4) & ~thick).astype(np.uint8))
blobs = []
for i in range(1, n_b):
    if 10 <= st_b[i, cv2.CC_STAT_AREA] <= 500:
        blobs.append((float(cen_b[i][0]), float(cen_b[i][1]), float(dist[lab_b == i].max())))
out = []
for ch in strokes:
    p = np.array([[pix[i][1], pix[i][0]] for i in ch], float)
    if len(p) < 2 or length(ch) < 9: continue
    if any(length(ch) < 3.2 * r and np.hypot(p[0][0] - x, p[0][1] - y) < 1.6 * r and np.hypot(p[-1][0] - x, p[-1][1] - y) < 1.6 * r for x, y, r in blobs): continue
    closed = len(p) > 12 and np.hypot(*(p[0] - p[-1])) < 2.5
    w = float(np.median([2 * dist[pix[i]] for i in ch]))
    q = p.copy()
    for _ in range(12): q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4      # irons out the pixel staircase
    q = rdp(q, 0.35)
    # an end that stops where the heavy mask begins really runs on into the post or rail: carry it on to there
    for e in (0, -1):
        x, y = int(round(q[e][0])), int(round(q[e][1]))
        if near_thick[min(max(y, 0), H - 1), min(max(x, 0), W - 1)] and len(q) > 1:
            v = q[e] - q[1 if e == 0 else -2]; n = np.hypot(*v)
            if n > 0: q[e] = q[e] + v / n * 10
    # the bar's own thickness at each kept point (where two bars cross it reads too thick: capped)
    ws = [min(2 * float(dist[min(max(int(round(y)), 0), H - 1), min(max(int(round(x)), 0), W - 1)]), w * 1.7) for x, y in q]
    out.append({'pts': [[round(float(x), 1), round(float(y), 1)] for x, y in q], 'w': round(w, 1), 'ws': [round(v, 1) for v in ws], 'closed': bool(closed)})
# Faint stretches of a bar fall under the threshold and leave it in pieces. Where a line stops in the open and another
# line's end lies straight ahead within 40 px, with the picture still greyish all the way between them, they are one bar:
# the first is carried on to the second.
def free(pt, skip):
    for k, o in enumerate(out):
        if k == skip: continue
        a = np.array(o['pts'])
        if np.hypot(a[:, 0] - pt[0], a[:, 1] - pt[1]).min() < 3.5: return False
    return True
bridged = 0
for k, o in enumerate(out):
    for e in (0, -1):
        P = np.array(o['pts'][e]); Q = np.array(o['pts'][1 if e == 0 else -2]); v = P - Q; n = np.hypot(*v)
        if n < 1e-6 or not free(P, k): continue
        v /= n; best = None
        for j, o2 in enumerate(out):
            if j == k: continue
            for e2 in (0, -1):
                T = np.array(o2['pts'][e2]); d = T - P; along = float(d @ v); off = abs(float(d[0] * v[1] - d[1] * v[0]))
                # the other end must be coming the opposite way along the same line, and be free itself
                u = T - np.array(o2['pts'][1 if e2 == 0 else -2]); nu = np.hypot(*u)
                if nu < 1e-6 or float((u / nu) @ v) > -0.9: continue
                if 2 < along < 32 and off < 2 + along * 0.04 and (best is None or along < best[0]) and free(T, j): best = (along, T)
        if best is None: continue
        xs_ = np.linspace(P[0], best[1][0], 12); ys_ = np.linspace(P[1], best[1][1], 12)
        if (gray[np.clip(ys_.round().astype(int), 0, H - 1), np.clip(xs_.round().astype(int), 0, W - 1)] < 228).mean() < 0.85: continue      # white shows between them: a real gap
        tgt = [round(float(best[1][0]), 1), round(float(best[1][1]), 1)]
        if e == 0: o['pts'].insert(0, tgt); o['ws'].insert(0, o['ws'][0])
        else: o['pts'].append(tgt); o['ws'].append(o['ws'][-1])
        bridged += 1
print('gaps bridged', bridged)
json.dump({'size': [W, H], 'mirrored': xmax < W, 'strokes': out, 'dots': [[round(x, 1), round(y, 1), round(r, 1)] for x, y, r in blobs]}, open(dst, 'w'))
print('dots', len(blobs))
ls = [len(o['pts']) for o in out]
print('skeleton px', N, 'segments', len(segs), 'strokes', len(out), 'closed', sum(o['closed'] for o in out), 'points', sum(ls), 'median w', np.median([o['w'] for o in out]))
xmax = min(xmax, W)
dbg = np.full((H, xmax, 3), 255, np.uint8); dbg[thick[:, :xmax]] = (200, 200, 255)
rng = np.random.default_rng(1)
for o in out:
    c = tuple(int(v) for v in rng.integers(0, 200, 3))
    cv2.polylines(dbg, [np.round(np.array(o['pts']) * 1).astype(np.int32)], False, c, 2, cv2.LINE_AA)
    for e in (o['pts'][0], o['pts'][-1]): cv2.circle(dbg, (int(e[0]), int(e[1])), 3, (0, 0, 255), -1)
cv2.imwrite(dst.replace('.json', '.png'), dbg)
