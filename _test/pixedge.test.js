// node --test _test/pixedge.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert'), E = require('../pixedge.js');
// a picture painted by in(x, y) (0 / 1) in two noisy colours, and a coarse model mask of it: `cells` across, its values soft,
// moved by `off` px
function make(w, h, inside, { cells = 64, off = 0, fg = [80, 78, 74], bg = [246, 246, 246], noise = 14 } = {}) {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise;
  const px = new Uint8ClampedArray(w * h * 4), truth = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, v = inside(x, y) ? 1 : 0, c = v ? fg : bg, n = rnd(); truth[i] = v; for (let k = 0; k < 3; k++) px[i * 4 + k] = c[k] + n; px[i * 4 + 3] = 255; }
  const W = cells, H = Math.round(cells * h / w), data = new Float32Array(W * H), step = w / W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let sum = 0, n = 0;
    for (let v = -1; v <= 1; v += 0.25) for (let u = -1; u <= 1; u += 0.25) { const X = Math.floor((x + 0.5 + u) * step - off), Y = Math.floor((y + 0.5 + v) * step - off); if (X >= 0 && Y >= 0 && X < w && Y < h) { sum += truth[Y * w + X]; n++; } }
    data[y * W + x] = (n ? sum / n : 0) * 16 - 8;
  }
  return { px, truth, soft: { w: W, h: H, data } };
}
const wrong = (m, t) => { let n = 0; for (let i = 0; i < t.length; i++) n += (m[i] > 127) !== (t[i] > 0); return n; };
const rough = (c, w, h) => { const L = E.stretch(c.soft, w, h); return wrong(Uint8Array.from(L, v => (v > 0 ? 255 : 0)), c.truth); };

test('a coarse, moved mask lands on the shape to the pixel', () => {
  const w = 320, h = 240, c = make(w, h, (x, y) => Math.hypot(x - 150, y - 120) < 70 || (x > 200 && x < 260 && y > 60 && y < 110), { off: 3 });
  const was = rough(c, w, h), now = wrong(E.refine(c.px, w, h, c.soft), c.truth);
  assert.ok(was > 400, 'the coarse mask is off: ' + was);
  assert.ok(now < 12, now + ' px wrong of ' + was);
});
test('a thin part and a sharp corner the model rounds off come back', () => {
  const w = 320, h = 240, c = make(w, h, (x, y) => (x > 60 && x < 160 && y > 60 && y < 200) || (y >= 118 && y < 123 && x >= 160 && x < 250) || (x >= 245 && x < 250 && y >= 60 && y < 123), { cells: 100 });
  const now = wrong(E.refine(c.px, w, h, c.soft), c.truth);
  assert.ok(now < rough(c, w, h) / 8, now + ' px wrong of ' + rough(c, w, h));
});
test('the background taken instead, and the same scene at four times the size', () => {
  const inside = k => (x, y) => !(Math.hypot(x / k - 150, y / k - 120) < 70);
  for (const k of [1, 4]) {
    const w = 320 * k, h = 240 * k, c = make(w, h, inside(k), { fg: [246, 246, 246], bg: [80, 78, 74] });
    const now = wrong(E.refine(c.px, w, h, c.soft), c.truth);
    assert.ok(now < 15 * k * k, 'x' + k + ': ' + now);
  }
});
test('where both sides look the same the model is trusted, with no specks', () => {
  const w = 240, h = 180, c = make(w, h, (x, y) => Math.hypot(x - 120, y - 90) < 50, { fg: [120, 120, 120], bg: [120, 120, 120], noise: 40 });
  const now = wrong(E.refine(c.px, w, h, c.soft), c.truth);
  assert.ok(now <= rough(c, w, h) + 260, now + ' against ' + rough(c, w, h));
});
test('the edge is soft by a pixel only, all in or all out stays so', () => {
  const w = 160, h = 120, c = make(w, h, (x, y) => x + y * 0.4 < 100, { noise: 0 }), m = E.refine(c.px, w, h, c.soft);
  let soft = 0;
  for (const v of m) if (v > 10 && v < 245) soft++;
  assert.ok(soft < h * 4, soft + ' soft px');
  assert.ok(E.refine(c.px, w, h, { w: 2, h: 2, data: new Float32Array(4).fill(5) }).every(v => v === 255));
  assert.ok(E.refine(c.px, w, h, { w: 2, h: 2, data: new Float32Array(4).fill(-5) }).every(v => v === 0));
});
test('the cut is a minimum: the same flow as a plain max flow on small random grids', () => {
  let s = 99;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, DX = [1, -1, 0, 0, 1, -1, 1, -1], DY = [0, 0, 1, -1, 1, -1, -1, 1];
  for (let round = 0; round < 40; round++) {
    const w = 4, h = 3, N = w * h, nb = new Int32Array(N * 8).fill(-1), cap = new Float32Array(N * 8), tr = new Float32Array(N);
    for (let i = 0; i < N; i++) { tr[i] = (rnd() - 0.5) * 6; for (let d = 0; d < 8; d++) { const x = i % w + DX[d], y = (i / w | 0) + DY[d]; if (x >= 0 && y >= 0 && x < w && y < h) { nb[i * 8 + d] = y * w + x; cap[i * 8 + d] = rnd() * 2; } } }
    const cost = on => { let c = 0; for (let i = 0; i < N; i++) { if (on[i]) { if (tr[i] < 0) c -= tr[i]; } else if (tr[i] > 0) c += tr[i]; for (let d = 0; d < 8; d++) { const j = nb[i * 8 + d]; if (j >= 0 && on[i] && !on[j]) c += cap[i * 8 + d]; } } return c; };
    let best = 1e9;
    for (let m = 0; m < 1 << N; m++) best = Math.min(best, cost([...Array(N).keys()].map(i => m >> i & 1)));
    const tree = E.minCut(N, nb, tr.slice(), cap.slice()), got = cost([...tree].map(t => (t === 1 ? 1 : 0)));
    assert.ok(Math.abs(got - best) < 1e-3, 'round ' + round + ': ' + got + ' against ' + best);
  }
});
