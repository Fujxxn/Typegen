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
  assert.strictEqual(out[0].size, 9);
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
  assert.ok(near(s.angle, 123.69, 0.01), 'angle ' + s.angle);      // (light from the upper left, shadow down-right)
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

/* ----- Task 3: the CPU renderer ----- */
// a 40 x 40 job: an opaque black disc of radius 12 in the middle
function disc(r = 12, size = 40) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (Math.hypot(x - 20, y - 20) <= r) data[(y * size + x) * 4 + 3] = 255;
  return data;
}
const job = (styles, extra = {}) => ({ data: disc(), w: 40, h: 40, k: 30, styles, light: { angle: 120, altitude: 30 }, fill: 1, patterns: {}, maxPx: 16e6, ...extra });
const px = (out, x, y) => { const i = ((y + out.oy) * out.w + x + out.ox) * 4; return [...out.data.slice(i, i + 4)]; };      // (x, y in content coordinates)
const S = (type, o = {}) => ({ ...F.make(type), ...o });

test('render pads by reach', () => {
  const out = F.render(job([S('outerGlow', { size: 0.5, spread: 0 })]));
  assert.strictEqual(out.ox, 17);
  assert.strictEqual(out.oy, 17);
  assert.strictEqual(out.w, 74);
  assert.strictEqual(out.h, 74);
});
test('dropShadow falls away from the light', () => {
  const out = F.render(job([S('dropShadow', { angle: 90, global: false, distance: 0.2, size: 0, color: '#ff0000', blend: 'normal', opacity: 0.75 })]));
  const below = px(out, 20, 35), above = px(out, 20, 5);
  assert.deepStrictEqual(below.slice(0, 3), [255, 0, 0]);
  assert.ok(Math.abs(below[3] / 255 - 0.75) <= 0.02, 'alpha ' + below[3]);
  assert.strictEqual(above[3], 0);
});
test('stroke outside covers a ring', () => {
  const out = F.render(job([S('stroke', { size: 0.1, position: 'outside', color: '#000000' })]));
  assert.strictEqual(px(out, 20, 34)[3], 255, '2 px out');
  assert.strictEqual(px(out, 20, 37)[3], 0, '5 px out');
  assert.strictEqual(px(out, 20, 20)[3], 255, 'content');
});
test('stroke inside stays inside', () => {
  const out = F.render(job([S('stroke', { size: 0.1, position: 'inside', color: '#ff0000' })]));
  const plain = F.render(job([]));
  for (let y = -2; y < 42; y++) for (let x = -2; x < 42; x++) assert.strictEqual(px(out, x, y)[3] > 0, px(plain, x, y)[3] > 0, `at ${x},${y}`);
  assert.deepStrictEqual(px(out, 20, 31).slice(0, 3), [255, 0, 0], 'red near the edge, inside');
});
test('colorOverlay recolours only the content', () => {
  const out = F.render(job([S('colorOverlay', { color: '#00ff00', opacity: 1 })]));
  assert.deepStrictEqual(px(out, 20, 20), [0, 255, 0, 255]);
  assert.strictEqual(px(out, 0, 0)[3], 0);
});
test('innerShadow and innerGlow never paint outside', () => {
  const plain = F.render(job([]));
  for (const t of ['innerShadow', 'innerGlow']) {
    const out = F.render(job([S(t, { size: 0.3 })]));
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) assert.strictEqual(px(out, x, y)[3], px(plain, x, y)[3], `${t} at ${x},${y}`);
  }
});
test('bevel lights the side the light comes from', () => {
  const out = F.render(job([S('bevel', { style: 'inner', angle: 135, altitude: 30, global: false })]));
  const lum = p => p[0] + p[1] + p[2];
  assert.ok(lum(px(out, 12, 12)) > lum(px(out, 28, 28)), 'upper left lighter than lower right');
});
test('fill 0 hides content but keeps stroke', () => {
  const out = F.render(job([S('stroke', { size: 0.1, position: 'outside' })], { fill: 0 }));
  assert.strictEqual(px(out, 20, 20)[3], 0);
  assert.strictEqual(px(out, 20, 34)[3], 255);
});
test('render caps work size', () => {
  assert.strictEqual(F.render(job([S('outerGlow')], { maxPx: 1000 })), null);
});
test('off styles are skipped', () => {
  const out = F.render(job([S('outerGlow', { on: false }), S('stroke', { on: false })]));
  assert.strictEqual(out.ox, 2);
  const src = disc();
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) assert.strictEqual(px(out, x, y)[3], src[(y * 40 + x) * 4 + 3]);
});
test('every style renders without throwing', () => {
  for (const t of F.TYPES) { const out = F.render(job([S(t)])); assert.ok(out && out.data.length === out.w * out.h * 4, t); }
  const g = F.render(job([S('gradientOverlay', { style: 'radial' }), S('patternOverlay', { pattern: 'checker' }), S('bevel', { style: 'pillow', technique: 'hard', contour: { curve: 'cone', range: 0.5 }, texture: { pattern: 'noise', scale: 1, depth: 1, invert: false } })]));
  assert.ok(g);
});
test('built-in patterns meet at their edges; a Pattern Overlay takes two colours, and none unless picked', () => {
  const L = F.PATTERNS.lines, v = (x, y) => L.data[((y % L.h) * L.w + x % L.w) * 4];
  for (let x = 0; x < 2 * L.w; x++) for (let y = 0; y < 3; y++) assert.strictEqual(v(x, y), (x + y) % 12 < 3 ? 60 : 220, 'a seam at ' + x);
  assert.deepStrictEqual(F.clean([S('patternOverlay')]), [S('patternOverlay')]);
  assert.deepStrictEqual(F.clean([S('patternOverlay', { color: '#FF0000', back: 'none' })])[0], S('patternOverlay', { color: '#ff0000' }));
  const seen = st => { const g = F.render(job([st])), s = new Set(); for (let y = 15; y < 25; y++) for (let x = 15; x < 25; x++) s.add([...g.data.slice((y * g.w + x) * 4, (y * g.w + x) * 4 + 3)].join()); return [...s].sort(); };
  assert.deepStrictEqual(seen(S('patternOverlay', { pattern: 'lines', color: '#ff0000', back: '#00ff00' })), ['0,255,0', '255,0,0']);
});
