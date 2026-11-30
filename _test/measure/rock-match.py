"""Score the Fractured Rock material against references/rock/ and search its settings.
python _test/measure/rock-match.py [--search]   (renders through _test/measure/rock-raw.js)"""
import subprocess, sys, json, itertools
import numpy as np
from PIL import Image, ImageFilter

import os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')).replace(os.sep, '/')

def stats(lum, mask):
    """lum, mask: float arrays 0..1. Scaled so the object is 700 px tall, then measured inside (edges eroded)."""
    ys, xs = np.nonzero(mask > 0.5)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    k = 700 / (y1 - y0)
    size = (max(1, round((x1 - x0) * k)), 700)
    L = Image.fromarray((lum[y0:y1, x0:x1] * 255).astype(np.uint8)).resize(size, Image.LANCZOS)
    Mi = Image.fromarray((mask[y0:y1, x0:x1] * 255).astype(np.uint8)).resize(size, Image.BILINEAR)
    m = np.asarray(Mi) > 127
    inner = np.asarray(Mi.filter(ImageFilter.MinFilter(13))) > 127
    l = np.asarray(L, float) / 255
    g1 = np.asarray(L.filter(ImageFilter.GaussianBlur(1.5)), float) / 255
    g6 = np.asarray(L.filter(ImageFilter.GaussianBlur(6)), float) / 255
    g20 = np.asarray(L.filter(ImageFilter.GaussianBlur(20)), float) / 255
    v = l[inner]
    p = np.percentile(v, [5, 25, 50, 75, 95])
    smooth = np.asarray(Mi.filter(ImageFilter.GaussianBlur(8)), float) > 127
    return {
        'p': (p / max(p[2], 1e-3)).round(3).tolist(),                  # tone spread relative to the middle grey
        'fine': float(np.abs(l - g1)[inner].mean() / max(p[2], 1e-3)), # grit
        'mid': float(np.abs(g1 - g6)[inner].mean() / max(p[2], 1e-3)), # facets, plate edges
        'crack': float((l < 0.55 * g6)[inner].mean()),                  # dark lines and crevices
        'plates': float(np.abs(g6 - g20)[inner].mean() / max(p[2], 1e-3)),
        'ragged': float((m ^ smooth).sum() / max(1, m.sum()) * 100),   # outline breakage
    }

def ref(name, dark_bg=True):
    im = np.asarray(Image.open(f'{ROOT}/references/rock/{name}').convert('L'), float) / 255
    mask = (im > 0.09) if dark_bg else (im < 0.80)
    from scipy import ndimage
    lab, n = ndimage.label(mask)
    big = np.argmax(np.bincount(lab.ravel())[1:]) + 1
    mask = ndimage.binary_fill_holes(lab == big)
    return stats(im * mask, mask.astype(float))

def render(shape, opts):
    args = ['node', f'{ROOT}/_test/measure/rock-raw.js', f'shape={shape}'] + [f'{k}={v}' for k, v in opts.items()]
    b = subprocess.run(args, capture_output=True, check=True).stdout
    W, H = int.from_bytes(b[0:2], 'little'), int.from_bytes(b[2:4], 'little')
    lum = np.frombuffer(b, np.uint8, W * H, 4).reshape(H, W) / 255
    al = np.frombuffer(b, np.uint8, W * H, 4 + W * H).reshape(H, W) / 255
    return stats(lum / np.maximum(al, 1e-3) * (al > 0.5), al)

W = {'p': 2.0, 'fine': 6, 'mid': 4, 'crack': 8, 'plates': 3, 'ragged': 1.0}
def loss(a, b):
    s = W['p'] * float(np.abs(np.array(a['p']) - np.array(b['p'])).sum())
    for k in ('fine', 'mid', 'crack', 'plates', 'ragged'): s += W[k] * abs(a[k] - b[k])
    return s

if __name__ == '__main__':
    refs = {'figure': ref('stone-figure-ref.webp'), 'star': ref('fractured-rock-ref.png'), 'photo': ref('rock-photo-ref.png', dark_bg=False)}
    for k, v in refs.items(): print('ref', k, json.dumps(v))
    def score(opts, show=False):
        rf, rs = render('figure', opts), render('star', opts)
        total = loss(rf, refs['figure']) + loss(rs, refs['star']) + 0.5 * loss(rf, refs['photo'])
        if show: print(' figure', json.dumps(rf)); print(' star  ', json.dumps(rs))
        return total
    import ast
    base = ast.literal_eval(sys.argv[sys.argv.index('--from') + 1]) if '--from' in sys.argv else {}
    print('current', round(score(base, True), 3), base)
    if '--search' in sys.argv:
        space = {'scale': [0.3, 0.4, 0.5, 0.6, 0.7, 0.8], 'fissures': [0.6, 0.8, 1.0, 1.25, 1.5, 1.8], 'depth': [0.6, 0.8, 0.95, 1.15],
                 'grit': [0.4, 0.55, 0.7, 0.85, 1.0],                  'lightH': [0.45, 0.56, 0.7, 0.85]}
        best = dict({'scale': 0.61, 'fissures': 0.78, 'depth': 0.92, 'grit': 0.82, 'chips': 0.15, 'lightH': 0.56, 'light': -2.25}, **base)
        bs = score(best)
        for rnd in range(2):                       # coordinate descent, two rounds
            for key, vals in space.items():
                for v in vals:
                    trial = dict(best, **{key: v})
                    s = score(trial)
                    if s < bs - 1e-6: bs, best = s, trial
                print(f'round {rnd} {key}: {best[key]}  score {bs:.3f}', flush=True)
        print('best', json.dumps(best), round(bs, 3))
        score(best, True)
