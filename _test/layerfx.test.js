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
