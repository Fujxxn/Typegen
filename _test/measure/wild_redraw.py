# The Wildstyle brush redrawing the reference, scored pixel for pixel (the Ribwork picture target). Renders
# _test/rigs/wildbrush.html?ref=1 (every shard the reference has, measured by wild_shards.py, drawn by the brush as one
# stroke at the reference's own size and place) in headless Edge and compares its black with the reference's black faces:
#   iou        shared black / either black (1 = the same faces)
#   recall     how much of the reference's black the brush covers;  precision: how much of the brush's black is right
#   edge_px    mean distance between the two outlines, both ways, in reference pixels
#   python _test/measure/wild_redraw.py ['{"shape": "wedge", ...}' shards params] [--tag name]
# Writes passes/wildstyle/measure/redraw-<tag>.png (render) and -overlay.png (reference black in red, brush in blue,
# both: black).
import json, os, subprocess, sys, urllib.parse
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
import wild_measure as M

EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
RIG = 'file:///' + os.path.abspath(os.path.join(M.ROOT, '_test', 'rigs', 'wildbrush.html')).replace('\\', '/')
SRC = 'spines' if '--spines' in sys.argv else ''      # --spines: wild_spines.py's centre-line strokes
PROFILE = os.path.join(os.environ.get('TEMP', '.'), 'typegen-wildfit-edge')


def render(params, tag, block=None):
    out = os.path.abspath(os.path.join(M.OUT, f'redraw-{tag}.png'))
    q = {'ref': 1, 'shards': json.dumps(params)}
    if SRC: q['src'] = SRC
    if block:
        q['block'] = json.dumps(block)
    for _ in range(3):
        try:
            subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--hide-scrollbars', '--no-first-run', '--user-data-dir=' + PROFILE,
                            '--window-size=960,381', '--screenshot=' + out, RIG + '?' + urllib.parse.urlencode(q)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
            break
        except subprocess.TimeoutExpired:
            continue
    return out


def score(path, ref_black, write_overlay=None):
    g = cv2.imread(path, cv2.IMREAD_GRAYSCALE)[:ref_black.shape[0], :ref_black.shape[1]]
    mine = g < 128
    inter, union = (mine & ref_black).sum(), (mine | ref_black).sum()
    e1 = cv2.Canny(mine.astype(np.uint8) * 255, 50, 150) > 0
    e2 = cv2.Canny(ref_black.astype(np.uint8) * 255, 50, 150) > 0
    d2 = cv2.distanceTransform((~e2).astype(np.uint8), cv2.DIST_L2, 3)
    d1 = cv2.distanceTransform((~e1).astype(np.uint8), cv2.DIST_L2, 3)
    s = {'iou': round(float(inter / max(union, 1)), 4), 'recall': round(float(inter / max(ref_black.sum(), 1)), 4),
         'precision': round(float(inter / max(mine.sum(), 1)), 4), 'edge_px': round(float((d2[e1].mean() + d1[e2].mean()) / 2), 3)}
    if write_overlay:
        ov = np.full(g.shape + (3,), 255, np.uint8)
        ov[ref_black & ~mine] = (60, 60, 230); ov[mine & ~ref_black] = (230, 120, 40); ov[mine & ref_black] = (0, 0, 0)
        cv2.imwrite(write_overlay, cv2.resize(ov, (ov.shape[1] * 2, ov.shape[0] * 2), interpolation=cv2.INTER_NEAREST))
    return s


def ref_black():
    return M.load_ink_panel(M.REF) < 100


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    tag = sys.argv[sys.argv.index('--tag') + 1] if '--tag' in sys.argv else 'now'
    params = json.loads(args[0]) if args and args[0] != tag else {}
    p = render(params, tag)
    print(json.dumps(score(p, ref_black(), os.path.join(M.OUT, f'redraw-{tag}-overlay.png'))))
