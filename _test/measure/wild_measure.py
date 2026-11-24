# Wildstyle against its reference, by number (the Ribwork method: measure, don't eyeball).
#   python _test/measure/wild_measure.py                      the reference's measurement sheet (ink panel)
#   python _test/measure/wild_measure.py <render.png> [...]   each render's sheet, scored against the reference
# A render is an ink-palette piece on white (_test/rigs/wildstyle.html?pal=ink). Everything is measured in em: the
# height of the letters' body band (rows where the black is at least a quarter of its peak), so a render at any size
# compares with the reference. Sheets and overlays go to passes/wildstyle/measure/.
import json, os, sys
import numpy as np, cv2

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
REF = os.path.join(ROOT, 'references', 'wildstyle', 'reference.webp')
OUT = os.path.join(ROOT, 'passes', 'wildstyle', 'measure')


def panels(gray):
    """The reference holds three treatments stacked; split on blank row bands. Returns (y0, y1) per panel."""
    ink = (gray < 235).sum(1) > 2
    out, y = [], 0
    while y < len(ink):
        if ink[y]:
            y0 = y
            while y < len(ink) and (ink[y] or ink[y:y + 12].any()):
                y += 1
            if y - y0 > 60:
                out.append((y0, y))
        y += 1
    return out


def load_ink_panel(path):
    img = cv2.imread(path, cv2.IMREAD_COLOR) if not path.endswith('.webp') else cv2.cvtColor(np.array(__import__('PIL.Image', fromlist=['Image']).open(path).convert('RGB')), cv2.COLOR_RGB2BGR)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    y0, y1 = panels(gray)[0]
    return gray[y0:y1]


def sheet(gray):
    black = gray < 90                                   # the letters' faces (ink palette: black)
    shape = gray < 235                                  # everything drawn: faces, block, rim line, halo
    ys, xs = np.nonzero(shape)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    rows = black[y0:y1].sum(1).astype(float)
    band = np.nonzero(rows >= rows.max() * 0.25)[0]
    em = float(band.max() - band.min() + 1)
    W, H = (x1 - x0) / em, (y1 - y0) / em
    b = black[y0:y1, x0:x1]
    s = {'em_px': em, 'width_em': W, 'height_em': H, 'aspect': W / H,
         'black_cover': float(b.mean()), 'drawn_cover': float(shape[y0:y1, x0:x1].mean())}
    # where the black sits: left / right reach beyond the body band's middle 80 %
    cols = b.sum(0).astype(float)
    cum = np.cumsum(cols) / cols.sum()
    s['core_width_em'] = float((np.searchsorted(cum, 0.9) - np.searchsorted(cum, 0.1)) / em)
    # shards: black split where thin light lines cross it, each one's long and short side (minAreaRect) in em
    sep = cv2.erode(b.astype(np.uint8), np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(sep, 8)
    L, Wd, ang = [], [], []
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] < (em * 0.04) ** 2 * 4:
            continue
        pts = np.column_stack(np.nonzero(lab == i)[::-1]).astype(np.float32)
        (cx, cy), (w, h), a = cv2.minAreaRect(pts)
        if w < h:
            w, h, a = h, w, a + 90
        L.append(w / em); Wd.append(h / em); ang.append(a % 180)
    q = lambda v: [round(float(np.percentile(v, p)), 3) for p in (25, 50, 75)] if v else None
    s['pieces'] = len(L)
    s['piece_len_em_q'] = q(L)
    s['piece_wid_em_q'] = q(Wd)
    s['piece_aspect_q'] = q([l / max(w, 1e-6) for l, w in zip(L, Wd)])
    # edge directions of the black (gradient), 12 bins over 0..180, weighted by strength
    g = cv2.GaussianBlur(b.astype(np.float32), (0, 0), max(1.0, em / 200))
    gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)
    mag = np.hypot(gx, gy); th = (np.degrees(np.arctan2(gy, gx)) + 90) % 180      # the edge's own direction
    hist, _ = np.histogram(th, bins=12, range=(0, 180), weights=mag)
    s['edge_dir_hist'] = [round(float(v), 4) for v in hist / max(hist.sum(), 1e-9)]
    # density: 62 columns across, blurred, normalised to the black's mean
    gw = 62; gh = max(8, int(round(gw * (y1 - y0) / (x1 - x0))))
    d = cv2.resize(b.astype(np.float32), (gw, gh), interpolation=cv2.INTER_AREA)
    s['_density'] = cv2.GaussianBlur(d, (0, 0), 1.0)
    s['_edges'] = cv2.Canny((b * 255).astype(np.uint8), 50, 150) > 0
    s['_box'] = (x0, y0, x1, y1)
    return s


def chamfer(ea, eb, size=600):
    """Mean distance from each edge pixel of a to the nearest of b, both scaled to one width; in em-ish units (/size*W)."""
    def fit(e):
        h, w = e.shape
        return cv2.resize(e.astype(np.uint8), (size, max(1, int(size * h / w))), interpolation=cv2.INTER_NEAREST)
    a, b = fit(ea), fit(eb)
    h = max(a.shape[0], b.shape[0]); a = np.pad(a, ((0, h - a.shape[0]), (0, 0))); b = np.pad(b, ((0, h - b.shape[0]), (0, 0)))
    db = cv2.distanceTransform((1 - b).astype(np.uint8), cv2.DIST_L2, 3)
    da = cv2.distanceTransform((1 - a).astype(np.uint8), cv2.DIST_L2, 3)
    return float(db[a > 0].mean() / size), float(da[b > 0].mean() / size)


def score(s, r):
    """Lower is better. Each term is a relative error; the total is their mean."""
    rel = lambda k: abs(s[k] - r[k]) / max(abs(r[k]), 1e-9)
    t = {k: rel(k) for k in ('aspect', 'height_em', 'black_cover', 'drawn_cover', 'core_width_em')}
    t['pieces'] = abs(s['pieces'] - r['pieces']) / max(r['pieces'], 1)
    for k in ('piece_len_em_q', 'piece_wid_em_q', 'piece_aspect_q'):
        t[k] = float(np.mean([abs(a - b) / max(b, 1e-9) for a, b in zip(s[k], r[k])])) if s[k] and r[k] else 1.0
    t['edge_dir'] = float(np.abs(np.array(s['edge_dir_hist']) - np.array(r['edge_dir_hist'])).sum())
    da, db = s['_density'], cv2.resize(r['_density'], s['_density'].shape[::-1], interpolation=cv2.INTER_AREA)
    t['density'] = float(np.abs(da / max(da.mean(), 1e-9) - db / max(db.mean(), 1e-9)).mean())
    c1, c2 = chamfer(s['_edges'], r['_edges'])
    t['edge_dist'] = (c1 + c2) * 20             # (about 1.0 when edges sit 2.5 % of the width apart on average)
    t['total'] = float(np.mean(list(t.values())))
    return {k: round(v, 3) for k, v in t.items()}


def public(s):
    return {k: (round(v, 3) if isinstance(v, float) else v) for k, v in s.items() if not k.startswith('_')}


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    ref = sheet(load_ink_panel(REF))
    report = {'reference': public(ref)}
    for p in sys.argv[1:]:
        s = sheet(load_ink_panel(p))
        report[os.path.basename(p)] = {'sheet': public(s), 'score': score(s, ref)}
    with open(os.path.join(OUT, 'sheet.json'), 'w') as f:
        json.dump(report, f, indent=1)
    print(json.dumps(report, indent=1))
