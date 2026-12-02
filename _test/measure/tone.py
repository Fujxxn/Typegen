# The HDR look by number: for each picture, the share of near-black pixels, the share above 90 % brightness, how saturated
# the highlights are, and how far a bright edge's glow spreads; the chrome references (references/chrome/, when there) and
# the renders: Cycles (passes/chrome-vortex/vortex.png), EEVEE (vortex-eevee.png), Typegen (passes/rendered/vortex-typegen.png).
# Writes a table and a sheet passes/rendered/tone.png. Run: python _test/measure/tone.py [more.png ...]
import os, sys, json
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'passes', 'rendered')
PICS = [os.path.join(ROOT, 'references', 'chrome', 'ref%d.webp' % i) for i in (1, 2, 3)] + [
    os.path.join(ROOT, 'passes', 'chrome-vortex', 'vortex.png'), os.path.join(ROOT, 'passes', 'chrome-vortex', 'vortex-eevee.png'),
    os.path.join(ROOT, 'passes', 'rendered', 'vortex-typegen.png')] + sys.argv[1:]

def measure(path):
    im = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32) / 255.0
    Y = im @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    mx, mn = im.max(axis=2), im.min(axis=2)
    S = np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0)
    bright = Y > 0.9
    hi = mx > 0.6
    # glow: from the bright pixels outward, the mean brightness of each one-pixel ring; the radius where it falls under 0.15
    mask, prof = bright.copy(), []
    for r in range(1, 25):
        grown = mask.copy()
        grown[1:] |= mask[:-1]; grown[:-1] |= mask[1:]; grown[:, 1:] |= mask[:, :-1]; grown[:, :-1] |= mask[:, 1:]
        ring = grown & ~mask
        prof.append(float(Y[ring].mean()) if ring.any() else 0.0)
        mask = grown
    glow = next((i + 1 for i, v in enumerate(prof) if v < 0.15), len(prof))
    return {'black': float((Y < 0.04).mean()), 'bright': float(bright.mean()), 'hiSat': float(S[hi].mean()) if hi.any() else 0.0, 'glow': glow, 'mean': float(Y.mean())}

rows = []
for p in PICS:
    if not os.path.exists(p):
        continue
    rows.append((p, measure(p)))
w = max(len(os.path.relpath(p, ROOT)) for p, _ in rows) if rows else 10
print('%-*s  %7s %7s %7s %5s %6s' % (w, 'picture', 'black', 'bright', 'hiSat', 'glow', 'mean'))
for p, m in rows:
    print('%-*s  %6.1f%% %6.2f%% %7.2f %5d %6.3f' % (w, os.path.relpath(p, ROOT), m['black'] * 100, m['bright'] * 100, m['hiSat'], m['glow'], m['mean']))
# the sheet: each picture 320 px wide with its numbers under it
if rows:
    T = 320
    tiles = []
    for p, m in rows:
        im = Image.open(p).convert('RGB'); im.thumbnail((T, T))
        tile = Image.new('RGB', (T, T + 46), (24, 24, 24)); tile.paste(im, ((T - im.width) // 2, 0))
        d = ImageDraw.Draw(tile)
        d.text((6, T + 4), os.path.basename(p), fill=(230, 230, 230))
        d.text((6, T + 22), 'black %.0f%%  bright %.1f%%  sat %.2f  glow %d' % (m['black'] * 100, m['bright'] * 100, m['hiSat'], m['glow']), fill=(170, 170, 170))
        tiles.append(tile)
    sheet = Image.new('RGB', (T * len(tiles), T + 46), (24, 24, 24))
    for i, t in enumerate(tiles):
        sheet.paste(t, (i * T, 0))
    os.makedirs(OUT, exist_ok=True)
    sheet.save(os.path.join(OUT, 'tone.png'))
    with open(os.path.join(OUT, 'tone.json'), 'w') as f:
        json.dump({os.path.relpath(p, ROOT): m for p, m in rows}, f, indent=1)
    print('sheet:', os.path.join(OUT, 'tone.png'))
