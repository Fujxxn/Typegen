const test = require('node:test'), assert = require('node:assert');
const M = require('../material.js');
const W = 200, H = 120;
// a thin bar (16 px, rows 12..27) and a thick bar (60 px, rows 50..109), with a margin left and right
const bars = () => { const a = new Uint8ClampedArray(W * H); for (let y = 0; y < H; y++) for (let x = 10; x < W - 10; x++) if ((y >= 12 && y < 28) || (y >= 50 && y < 110)) a[y * W + x] = 255; return a; };
const mat = (type, extra) => ({ type, depth: 0.6, light: -0.8, ...M.PRESETS[type], ...extra });
const at = (x, y) => y * W + x;

test('domes fully, by local thickness', () => {
  const h = M.heightField(bars(), W, H);
  const c = h[at(100, 80)], in10 = h[at(100, 60)], thin = h[at(100, 20)];
  assert.ok(c > 24 && c < 36, 'thick centre ' + c);
  assert.ok(c - in10 > 0.1 * c, 'no plateau: ' + c + ' vs ' + in10);
  assert.ok(h[at(100, 70)] < c && h[at(100, 70)] > in10, 'still rising 20 px in');
  assert.ok(thin > 6 && thin < 10, 'thin centre ' + thin);
});
test('zero outside', () => {
  const a = bars(), h = M.heightField(a, W, H);
  assert.equal(h[at(100, 2)], 0); assert.equal(h[at(2, 80)], 0);
});
test('alpha preserved for chrome and plastic', () => {
  const a = bars();
  for (const t of ['chrome', 'plastic']) { const o = M.shade(a, W, H, 30, mat(t)); for (let i = 0; i < a.length; i++) if (o[i * 4 + 3] !== a[i]) assert.fail(t + ' alpha at ' + i); }
});
test('chrome has range', () => {
  const o = M.shade(bars(), W, H, 30, mat('chrome'));
  let lo = 255, hi = 0;
  for (let y = 50; y < 110; y++) { const i = at(100, y) * 4, l = 0.3 * o[i] + 0.59 * o[i + 1] + 0.11 * o[i + 2]; lo = Math.min(lo, l); hi = Math.max(hi, l); }
  assert.ok(hi - lo > 150, `range ${lo}..${hi}`);
});
test('plastic keeps hue', () => {
  const a = bars(), o = M.shade(a, W, H, 30, mat('plastic', { tint: '#ff0000' }));
  let r = 0, g = 0; for (let i = 0; i < a.length; i++) if (a[i]) { r += o[i * 4]; g += o[i * 4 + 1]; }
  assert.ok(r > 2 * g, `r ${r} g ${g}`);
});
test('liquid pools', () => {
  const a = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) for (let x = 10; x < W - 10; x++) if ((y >= 40 && y < 56) || (y >= 62 && y < 78)) a[y * W + x] = 255;
  const o = M.shade(a, W, H, 30, mat('liquid'));
  assert.ok(o[at(100, 59) * 4 + 3] > 128, 'gap alpha ' + o[at(100, 59) * 4 + 3]);
  assert.equal(o[at(100, 5) * 4 + 3], 0);
});
test('none is flat ink', () => {
  const a = bars(), o = M.shade(a, W, H, 30, mat('none'));
  const i = at(100, 80) * 4; assert.deepEqual([o[i], o[i + 1], o[i + 2], o[i + 3]], [17, 17, 17, 255]);
});
test('speed', () => {
  const w = 1200, h = 400, a = new Uint8ClampedArray(w * h);
  for (let y = 60; y < 340; y++) for (let x = 40; x < w - 40; x++) if (((x >> 6) & 1) || (y > 150 && y < 200)) a[y * w + x] = 255;
  const t0 = performance.now(); M.shade(a, w, h, 30, mat('chrome')); const dt = performance.now() - t0;
  assert.ok(dt < 1500, dt + ' ms');
});
test('roughness blurs the reflection', () => {
  const a = bars(), span = o => { let lo = 255, hi = 0; for (let y = 55; y < 105; y++) { const l = o[at(100, y) * 4 + 1]; lo = Math.min(lo, l); hi = Math.max(hi, l); } return hi - lo; };
  const sharp = span(M.shade(a, W, H, 30, mat('chrome'))), dull = span(M.shade(a, W, H, 30, mat('chrome', { rough: 0.9 })));
  assert.ok(dull < sharp * 0.6, `sharp ${sharp} dull ${dull}`);
});
test('metal tints its reflection', () => {
  const a = bars(), ratio = o => { let r = 0, b = 0; for (let i = 0; i < a.length; i++) if (a[i]) { r += o[i * 4]; b += o[i * 4 + 2]; } return r / b; };
  const gold = ratio(M.shade(a, W, H, 30, mat('chrome', { tint: '#ffb020' })));
  assert.ok(gold > 1.6, 'gold r/b ' + gold);
});
test('polycarbon is see-through, deeper where thick, keeps hue', () => {
  const a = bars(), o = M.shade(a, W, H, 30, mat('polycarbon', { tint: '#ff6000' }));
  const al = (x, y) => o[at(x, y) * 4 + 3];
  assert.ok(al(100, 20) < 230 && al(100, 20) > 100, 'thin alpha ' + al(100, 20));
  assert.ok(al(100, 80) > al(100, 20) - 10, 'thick ' + al(100, 80) + ' thin ' + al(100, 20));
  assert.equal(al(100, 5), 0);
  const i = at(100, 85) * 4; assert.ok(o[i] > 1.5 * o[i + 2], `r ${o[i]} b ${o[i + 2]}`);
});
test('light height: unset is the old 50 degrees exactly; a higher light brightens the flat top', () => {
  const a = bars(), base = M.shade(a, W, H, 30, mat('plastic')), same = M.shade(a, W, H, 30, mat('plastic', { lightH: 50 * Math.PI / 180 }));
  for (let i = 0; i < base.length; i++) if (base[i] !== same[i]) assert.fail('50 degrees differs from unset at ' + i);
  const lum = o => { const i = at(100, 80) * 4; return o[i] + o[i + 1] + o[i + 2]; };
  const high = M.shade(a, W, H, 30, mat('plastic', { lightH: 80 * Math.PI / 180 })), low = M.shade(a, W, H, 30, mat('plastic', { lightH: 20 * Math.PI / 180 }));
  assert.ok(lum(high) > lum(low) + 10, 'top face: high ' + lum(high) + ' low ' + lum(low));
});
