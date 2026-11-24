// retouch.js: patch fill, healing and seam carving, on made-up pictures with known answers
const test = require('node:test'), assert = require('node:assert');
const R = require('../retouch.js');

const pic = (w, h, fn) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = fn(x, y), i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c.length > 3 ? c[3] : 255; } return { w, h, data: d }; };
const holeOf = (w, h, inside) => { const m = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = inside(x, y) ? 1 : 0; return m; };

test('fill: a blot on stripes comes back as stripes', () => {
  const stripe = (x, y) => ((x >> 2) & 1 ? [220, 60, 40] : [30, 40, 200]);
  const p = pic(96, 72, (x, y) => (Math.hypot(x - 48, y - 36) < 10 ? [0, 255, 0] : stripe(x, y)));
  const hole = holeOf(96, 72, (x, y) => Math.hypot(x - 48, y - 36) < 12);
  const t0 = Date.now(), out = R.fill(p, hole, { seed: 3 });
  assert.ok(Date.now() - t0 < 4000, 'fast enough');
  let err = 0, n = 0, green = 0;
  for (let y = 0; y < 72; y++) for (let x = 0; x < 96; x++) if (hole[y * 96 + x]) {
    const i = (y * 96 + x) * 4, s = stripe(x, y);
    err += Math.abs(out[i] - s[0]) + Math.abs(out[i + 1] - s[1]) + Math.abs(out[i + 2] - s[2]); n++;
    if (out[i + 1] > 200 && out[i] < 60) green++;
  }
  assert.strictEqual(green, 0, 'no green left');
  assert.ok(err / n / 3 < 40, 'stripes continue: mean error ' + (err / n / 3).toFixed(1));
});

test('fill: pixels outside the hole are untouched; see-through pixels are never copied', () => {
  const p = pic(60, 40, (x, y) => (x < 20 ? [255, 0, 255, 0] : [100, 120, 140]));
  const hole = holeOf(60, 40, (x, y) => x >= 35 && x < 45 && y >= 15 && y < 25);
  const out = R.fill(p, hole, { seed: 1 });
  for (let i = 0; i < 60 * 40; i++) if (!hole[i]) for (let c = 0; c < 4; c++) assert.strictEqual(out[i * 4 + c], p.data[i * 4 + c]);
  const i = (20 * 60 + 40) * 4;
  assert.ok(Math.abs(out[i] - 100) < 3 && Math.abs(out[i + 2] - 140) < 3 && out[i + 3] === 255, 'filled from the opaque part');
});

test('fill: nothing to copy from gives null', () => {
  const p = pic(20, 20, () => [9, 9, 9]);
  assert.strictEqual(R.fill(p, holeOf(20, 20, () => true)), null);
});

test('heal: texture kept, light taken from the surroundings', () => {
  const w = 40, h = 40;
  const dst = pic(w, h, () => [200, 200, 200]).data;
  const src = pic(w, h, (x, y) => [60 + ((x + y) & 1) * 20, 60 + ((x + y) & 1) * 20, 60 + ((x + y) & 1) * 20]).data;
  const alpha = new Uint8Array(w * h); for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) alpha[y * w + x] = 255;
  const out = R.heal(dst, src, alpha, w, h, 300);
  const a = out[(20 * w + 20) * 4], b = out[(20 * w + 21) * 4];
  assert.ok(Math.abs((a + b) / 2 - 200) < 12, 'mean brightness follows dst: ' + (a + b) / 2);
  assert.ok(Math.abs(Math.abs(a - b) - 20) < 3, 'checker texture kept: ' + Math.abs(a - b));
  assert.strictEqual(out[0], 200, 'outside untouched');
});

test('carve: a narrower picture keeps the important column', () => {
  const w = 60, h = 30, L = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L[y * w + x] = x === 30 ? 255 : 0;
  const map = R.carve(L, w, h, 40);
  assert.strictEqual(map.length, h * 40);
  for (let y = 0; y < h; y++) assert.ok([...map.slice(y * 40, y * 40 + 40)].includes(30), 'row ' + y + ' keeps the line');
  for (let y = 0; y < h; y++) for (let x = 1; x < 40; x++) assert.ok(map[y * 40 + x] > map[y * 40 + x - 1], 'in order');
});

test('scale: plan on a small copy, applied to the full picture', () => {
  const small = pic(40, 30, (x, y) => (x > 18 && x < 22 ? [255, 255, 255] : [20, 20, 20]));
  const plan = R.scalePlan(small, null, 30, 36);
  assert.strictEqual(plan.preview.length, 30 * 36 * 4);
  const full = pic(160, 120, (x, y) => (x > 74 && x < 88 ? [255, 255, 255] : [20, 20, 20]));
  const out = R.scaleApply(full.data, 160, 120, plan, 120, 144);
  assert.strictEqual(out.length, 120 * 144 * 4);
  let white = 0; for (let x = 0; x < 120; x++) if (out[(72 * 120 + x) * 4] > 200) white++;
  assert.ok(white >= 8, 'the white bar survives at full size: ' + white + ' px');
});
