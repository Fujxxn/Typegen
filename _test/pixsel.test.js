// pixsel.js: the pixel maths of the selection tools
const test = require('node:test'), assert = require('node:assert');
const S = require('../pixsel.js');
const pic = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y); d.set([c[0], c[1], c[2], c[3] === undefined ? 255 : c[3]], (y * w + x) * 4); } return d; };
const count = (m, v = 127) => m.reduce((n, x) => n + (x > v), 0);
const disc = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) <= r;
const iou = (m, f, w) => { let a = 0, b = 0; m.forEach((v, i) => { const p = v > 127, q = f(i % w, (i / w) | 0); if (p && q) a++; if (p || q) b++; }); return a / b; };

test('magic wand: joined, anywhere, tolerance, see-through', () => {
  const w = 40, h = 20, d = pic(w, h, x => (x < 10 ? [200, 0, 0] : x < 20 ? [0, 0, 200] : x < 30 ? [205, 4, 0] : [0, 0, 0, 0]));
  assert.equal(count(S.flood(d, w, h, 2, 2, 10, { antialias: false })), 200);
  assert.equal(count(S.flood(d, w, h, 2, 2, 10, { contiguous: false, antialias: false })), 400);
  assert.equal(count(S.flood(d, w, h, 2, 2, 2, { contiguous: false, antialias: false })), 200);
  assert.equal(count(S.flood(d, w, h, 35, 2, 10, { antialias: false })), 200);
  assert.equal(count(S.flood(d, w, h, 99, 2, 10)), 0);
  const aa = S.flood(d, w, h, 2, 2, 10); assert.ok(aa[2] === 255 && aa[9] < 255 && aa[9] > 127);
});
test('colour range, grow, similar', () => {
  const w = 30, h = 10, d = pic(w, h, x => (x < 10 ? [100, 150, 50] : x < 20 ? [250, 250, 250] : [104, 150, 54]));
  const r = S.range(d, w, h, [[100, 150, 50]], 40); assert.ok(r[0] === 255 && r[15] === 0 && r[25] > 200);
  assert.equal(S.range(d, w, h, [[100, 150, 50]], 40, [[104, 150, 54]])[25], 0);
  const sel = new Uint8Array(w * h); for (let y = 0; y < h; y++) sel[y * w + 2] = 255;
  assert.equal(count(S.inRange(d, w, h, sel, 8, true)), 100); assert.equal(count(S.inRange(d, w, h, sel, 8, false)), 200);
});
test('quick selection keeps to the thing painted on, noise and all', () => {
  const w = 160, h = 120; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 26;
  const thing = (x, y) => disc(x, y, 80, 60, 34), d = pic(w, h, (x, y) => { const n = rnd(); return thing(x, y) ? [190 + n, 90 + n, 60 + n] : [70 + n, 110 + n, 150 + n]; });
  const fg = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (disc(x, y, 80, 60, 9)) fg[y * w + x] = 1;
  const q = S.quick(d, w, h, fg, null, 60); const v = iou(q, thing, w); assert.ok(v > 0.9, 'overlap ' + v);
});
test('magnetic lasso follows the edge', () => {
  const w = 120, h = 120, d = pic(w, h, (x, y) => (disc(x, y, 60, 60, 40) ? [20, 20, 20] : [230, 230, 230])), E = S.edges(d, w, h), sc = new S.Scissors(E, w, h);
  sc.seed(20, 60); const p = sc.path(60, 20); assert.ok(p && p.length > 30); assert.deepEqual(p[0], [20, 60]); assert.deepEqual(p[p.length - 1], [60, 20]);
  for (const [x, y] of p) assert.ok(Math.abs(Math.hypot(x - 60, y - 60) - 40) < 4, 'off the edge at ' + x + ',' + y);
  const s = sc.snap(64, 25, 8); assert.ok(Math.abs(Math.hypot(s[0] - 60, s[1] - 60) - 40) < 2.5);
  assert.equal(new S.Scissors(E, w, h).path(3, 3), null);
});
test('modify: expand, contract, border, smooth, feather, contrast, bounds', () => {
  const w = 60, h = 60, m = new Uint8Array(w * h); for (let y = 20; y < 40; y++) for (let x = 20; x < 40; x++) m[y * w + x] = 255;
  assert.deepEqual(S.bounds(m, w, h), [20, 20, 40, 40]); assert.equal(S.bounds(new Uint8Array(9), 3, 3), null);
  assert.deepEqual(S.bounds(S.resize(m, w, h, 5), w, h, 128), [15, 15, 45, 45]); assert.deepEqual(S.bounds(S.resize(m, w, h, -5), w, h, 128), [25, 25, 35, 35]);
  assert.equal(S.bounds(S.resize(m, w, h, -30), w, h, 128), null);
  const b = S.border(m, w, h, 4); assert.ok(b[30 * w + 20] > 200 && b[30 * w + 30] === 0 && b[0] === 0);
  const f = S.blur(m, w, h, 4); assert.ok(f[30 * w + 30] > 240 && f[30 * w + 20] > 80 && f[30 * w + 20] < 180 && f[30 * w + 17] > 5);
  const s = S.smooth(m, w, h, 5); assert.ok(s[20 * w + 20] < 60 && s[30 * w + 30] === 255);
  const c = S.contrast(Uint8Array.from([0, 100, 128, 160, 255]), 0.9); assert.ok(c[1] === 0 && c[3] === 255);
  const full = new Uint8Array(100).fill(255); assert.equal(count(S.resize(full, 10, 10, -2)), 36);
});
test('quick selection and the magnetic lasso end on flat pictures, quickly', () => {
  const w = 500, h = 400, d = pic(w, h, (x, y) => (x > 60 && x < 300 && y > 40 && y < 300 ? [255, 0, 0] : [255, 255, 255])), fg = new Uint8Array(w * h);
  for (let y = 100; y < 250; y++) for (let x = 90; x < 250; x++) if (Math.abs(x - y) < 12) fg[y * w + x] = 1;
  const t = Date.now(), q = S.quick(d, w, h, fg, null, 120);
  assert.ok(iou(q, (x, y) => x > 60 && x < 300 && y > 40 && y < 300, w) > 0.95);
  const sc = new S.Scissors(S.edges(new Uint8ClampedArray(w * h * 4), w, h), w, h); sc.seed(250, 200); assert.ok(sc.path(260, 210).length > 5);
  assert.ok(Date.now() - t < 4000, 'took ' + (Date.now() - t) + ' ms');
});
