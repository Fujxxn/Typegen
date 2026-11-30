// TGJpeg (jpegsim.js): a picture spoiled as a low-quality JPEG would spoil it
const test = require('node:test'), assert = require('node:assert');
const J = require('../jpegsim.js');
function pic(w, h) {      // a green bar with a light rim on transparent, as lettering would be
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x < 10 || x >= w - 10 || y < 12 || y >= h - 12) continue;
    const i = (y * w + x) * 4, rim = x < 14 || y < 16;
    d.set(rim ? [200, 240, 190, 255] : [40, 80, 20, 255], i);
  }
  return d;
}
const flat = (d, i) => d[i] * d[(i & ~3) + 3] / 255 + 255 * (1 - d[(i & ~3) + 3] / 255);      // on white, as it would show
const err = (a, b) => { let s = 0, n = 0; for (let i = 0; i < a.length; i++) if ((i & 3) !== 3) { s += Math.abs(flat(a, i) - flat(b, i)); n++; } return s / n; };
test('standard tables follow the IJG quality scale', () => {
  assert.strictEqual(J.table([16], 50)[0], 16);
  assert.strictEqual(J.table([16], 100)[0], 1);
  assert.ok(J.table([16], 10)[0] > J.table([16], 60)[0]);
});
test('lower quality spoils more; high quality stays close', () => {
  const w = 64, h = 48, src = pic(w, h);
  const e95 = err(J.degrade(src, w, h, { q: 95 }), src), e30 = err(J.degrade(src, w, h, { q: 30 }), src), e5 = err(J.degrade(src, w, h, { q: 5 }), src);
  assert.ok(e95 < e30 && e30 < e5, [e95, e30, e5].join(' '));
  assert.ok(e95 < 3, 'q 95 too far: ' + e95);
});
test('a flat block stays flat; size and length kept', () => {
  const w = 16, h = 16, d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let i = 0; i < d.length; i += 4) d.set([30, 120, 60, 255], i);
  const o = J.degrade(d, w, h, { q: 10, px: 2, gens: 3 });
  assert.strictEqual(o.length, d.length);
  for (let i = 0; i < o.length; i += 4) assert.ok(Math.abs(o[i + 1] - 120) < 6 && o[i + 3] > 240);
});
test('edges ring: pixels round a hard edge change at low quality', () => {
  const w = 64, h = 48, src = pic(w, h), o = J.degrade(src, w, h, { q: 8, matte: 'own' });
  let changed = 0;
  for (let y = 12; y < h - 12; y++) for (let x = 10; x < w - 10; x++) { const i = (y * w + x) * 4 + 1; if (Math.abs(o[i] - src[i]) > 4) changed++; }
  assert.ok(changed > 20, 'no ringing inside: ' + changed);
});
