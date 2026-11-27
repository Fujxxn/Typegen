// Vesper Veil's cluster seeds (Seed library › Vesper Veil › Clusters): each card as the engine draws it (veilCards: on a
// straight spine, ink black), beside the reference mass it was measured from at the same scale (passes/vesper-veil/masses/,
// written by _test/measure/vesper_masses.py), and the two laid over each other (red: only the card, blue: only the
// reference, black: both), with the share of the reference's ink the card covers and the share of its own that is right.
// node _test/rigs/vesper-seeds.js [name]   -> passes/vesper-veil/<name>.png (default seeds)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const window = {}, sc = vm.createContext({ window });
for (const f of ['helpers.js', 'brushes.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sc, { filename: f });
const eng = window.TGBrush(window.TGHelpers());
const cards = eng.SEED_LIBS.find(l => l.id === 'vesper.clusters').get();
const name = process.argv[2] || 'seeds';
const tmp = path.join(ROOT, 'passes', 'vesper-veil', name + '.json');
fs.mkdirSync(path.dirname(tmp), { recursive: true });
fs.writeFileSync(tmp, JSON.stringify(cards.map(c => ({ id: c.id, loops: c.loops.map(l => l.p) }))));
const res = cp.execFileSync('python', ['-c', `
import json, os
import numpy as np
from PIL import Image, ImageDraw
cards = json.load(open(r'${tmp}'))
M = json.load(open(r'${path.join(ROOT, 'training-data', 'vesper', 'masses.json')}'))
P = json.load(open(r'${path.join(ROOT, 'training-data', 'vesper', 'masses-pick.json')}'))
INK = 165
rows = []
for c in cards:
    g = np.asarray(Image.open(os.path.join(r'${path.join(ROOT, 'passes', 'vesper-veil', 'masses')}', c['id'] + '.png')))
    H, W = g.shape; half = P[c['id']]['half']; L = M[c['id']]['len'] * 15; pad = int(0.12 * L)
    m = Image.new('1', (W, H), 0)
    for p in c['loops']:   # veilCards: u = 10, the mass from s = 2u, y up
        t = Image.new('1', (W, H), 0)
        ImageDraw.Draw(t).polygon([((p[i] - 20) / 10 * 15 + pad, -p[i + 1] / 10 * 15 + half) for i in range(0, len(p), 2)], fill=1)
        m = Image.frombytes('1', m.size, bytes(a ^ b for a, b in zip(m.tobytes(), t.tobytes())))
    mine = np.asarray(m); ref = g < INK
    both = mine & ref
    cov, right = both.sum() / max(1, ref.sum()), both.sum() / max(1, mine.sum())
    over = np.full((H, W, 3), 255, np.uint8); over[ref & ~mine] = (60, 110, 255); over[mine & ~ref] = (235, 60, 50); over[both] = (0, 0, 0)
    gray = np.stack([g] * 3, -1).astype(np.uint8); ink = np.stack([np.where(mine, 30, 255)] * 3, -1).astype(np.uint8)
    sep = np.full((H, 6, 3), 200, np.uint8)
    row = np.hstack([gray, sep, ink, sep, over])
    lab = Image.fromarray(np.full((16, row.shape[1], 3), 255, np.uint8)); ImageDraw.Draw(lab).text((2, 2), f"{c['id']}   covers {cov:.0%} of the reference, {right:.0%} of its ink is on the reference", fill=(0, 0, 0))
    rows.append(np.vstack([np.asarray(lab), row])); print(c['id'], round(cov, 3), round(right, 3))
w = max(r.shape[1] for r in rows)
im = np.vstack([np.pad(r, ((0, 6), (0, w - r.shape[1]), (0, 0)), constant_values=255) for r in rows])
Image.fromarray(im).save(r'${path.join(ROOT, 'passes', 'vesper-veil', name + '.png')}')
`]).toString();
fs.unlinkSync(tmp);
process.stdout.write(res);
console.log('wrote passes/vesper-veil/' + name + '.png');
