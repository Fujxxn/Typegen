// layerfx.js: Layer Style data (defaults, cleaning, migration, stacking) and the CPU renderer
const test = require('node:test'), assert = require('node:assert');
const F = require('../layerfx.js');
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

/* ----- Task 1: style data ----- */
test('make gives defaults', () => {
  assert.deepStrictEqual(F.make('dropShadow'), { type: 'dropShadow', on: true, ...F.DEFAULTS.dropShadow });
});
test('clean drops junk', () => {
  const out = F.clean([{ type: 'nope' }, { type: 'stroke', size: 999, color: 'red' }, 5]);
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].type, 'stroke');
  assert.strictEqual(out[0].size, 5);
  assert.strictEqual(out[0].color, '#000000');
});
test('clean caps multiples', () => {
  assert.strictEqual(F.clean(Array.from({ length: 10 }, () => ({ type: 'dropShadow' }))).length, 8);
  assert.strictEqual(F.clean([{ type: 'satin' }, { type: 'satin' }]).length, 1);
});
test('fromOld shadow', () => {
  const out = F.fromOld({ on: true, color: '#112233', opacity: 0.35, blur: 0.5, x: 0.2, y: 0.3 }, null);
  assert.strictEqual(out.length, 1);
  const s = out[0];
  assert.strictEqual(s.type, 'dropShadow');
  assert.ok(near(s.distance, 0.3606), 'distance ' + s.distance);
  assert.ok(near(s.angle, -56.31, 0.01), 'angle ' + s.angle);
  assert.strictEqual(s.size, 0.5);
  assert.strictEqual(s.blend, 'normal');
  assert.strictEqual(s.global, false);
  assert.strictEqual(s.color, '#112233');
  assert.strictEqual(s.opacity, 0.35);
});
test('fromOld outline', () => {
  const out = F.fromOld(null, { on: false, color: '#0d99ff', width: 0.3 });
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].type, 'stroke');
  assert.strictEqual(out[0].on, false);
  assert.strictEqual(out[0].size, 0.3);
  assert.strictEqual(out[0].position, 'outside');
  assert.strictEqual(out[0].color, '#0d99ff');
});
test('ORDER puts shadow first, bevel last', () => {
  const o = F.ORDER([F.make('bevel'), F.make('stroke'), F.make('dropShadow'), F.make('outerGlow')]);
  assert.deepStrictEqual(o.map(s => s.type), ['dropShadow', 'outerGlow', 'stroke', 'bevel']);
});
test('reach', () => {
  assert.ok(F.reach([{ ...F.make('outerGlow'), size: 0.5, spread: 0 }]) >= 0.5);
  assert.ok(F.reach([{ ...F.make('dropShadow'), distance: 1, size: 0.5 }]) >= 1.5);
  assert.strictEqual(F.reach([{ ...F.make('dropShadow'), on: false, distance: 1 }]), 0);
});
test('isPlain', () => {
  const old = F.fromOld({ on: true, color: '#000000', opacity: 0.35, blur: 0.5, x: 0.2, y: 0.3 }, { on: true, color: '#0d99ff', width: 0.3 });
  assert.strictEqual(F.isPlain(old), true);
  assert.strictEqual(F.isPlain([...old, F.make('outerGlow')]), false);
  assert.strictEqual(F.isPlain([{ ...old[1], position: 'inside' }]), false);
});

/* ----- Task 2: CPU maths ----- */
test('edt: exact distance to one set pixel', () => {
  const w = 21, h = 21, a = new Float32Array(w * h);
  a[10 * w + 10] = 1;
  const d = F.edt(a, w, h, false);
  assert.strictEqual(d[14 * w + 13], 5);
  assert.strictEqual(d[10 * w + 10], 0);
});
test('edt inside: distance to the edge from within a square', () => {
  const w = 11, h = 11, a = new Float32Array(w * h).fill(1);
  const big = new Float32Array(15 * 15);      // the 11 x 11 square inside a 15 x 15 frame
  for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) big[(y + 2) * 15 + x + 2] = a[y * w + x];
  const d = F.edt(big, 15, 15, true);
  assert.strictEqual(d[0], 0, 'outside is 0');
  assert.strictEqual(d[7 * 15 + 7], 6, 'centre is 6 from the nearest outside pixel');
});
test('blur keeps the sum, sigma 0 is identity', () => {
  const w = 64, h = 64, a = new Float32Array(w * h);
  a[32 * w + 32] = 1;
  const b = F.blur(a, w, h, 3);
  const sum = b.reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(sum - 1) < 1e-3, 'sum ' + sum);
  assert.ok(b[32 * w + 32] < 0.1 && b[32 * w + 33] > 0, 'spread out');
  const c = F.blur(a, w, h, 0);
  assert.deepStrictEqual([...c], [...a]);
  assert.notStrictEqual(c, a, 'a copy');
});
test('blendPx formulas', () => {
  const m = F.blendPx('multiply', [1, 0.5, 0.2], [0.5, 0.5, 0.5]);
  assert.ok(near(m[0], 0.5, 1e-9) && near(m[1], 0.25, 1e-9) && near(m[2], 0.1, 1e-9));
  assert.ok(near(F.blendPx('screen', [0.5, 0.5, 0.5], [0.5, 0.5, 0.5])[0], 0.75, 1e-9));
  assert.deepStrictEqual(F.blendPx('normal', [0.1, 0.2, 0.3], [0.4, 0.5, 0.6]), [0.4, 0.5, 0.6]);
  const lum = c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], top = [0.8, 0.2, 0.4], base = [0.1, 0.6, 0.3];
  assert.ok(near(lum(F.blendPx('luminosity', base, top)), lum(top), 1e-6));
  for (const mode of F.BLENDS) { const r = F.blendPx(mode, base, top); assert.ok(r.every(v => v >= 0 && v <= 1), mode); }
});
