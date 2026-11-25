// smart.js: smart objects' places, bends and fitting. node --test _test/smart.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert'), S = require('../smart.js');
const near = (a, b, m) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-4, `${m || ''} ${a} vs ${b}`));
// where the layer it gives shows the contents' corners (tfPoint's maths, app-design.js)
function corners(p) {
  const w = p.warp || [0, 0, 0, 0, 0, 0, 0, 0], a = (p.rot || 0) * Math.PI / 180, cx = p.x + p.w / 2, cy = p.y + p.h / 2, co = Math.cos(a), si = Math.sin(a);
  let C = [[p.x + w[0], p.y + w[1]], [p.x + p.w + w[2], p.y + w[3]], [p.x + p.w + w[4], p.y + p.h + w[5]], [p.x + w[6], p.y + p.h + w[7]]].map(([x, y]) => [cx + (x - cx) * co - (y - cy) * si, cy + (x - cx) * si + (y - cy) * co]);
  if (p.flipX) C = [C[1], C[0], C[3], C[2]];
  return C.flat();
}
test('a place: upright, turned, mirrored, slanted, in perspective', () => {
  assert.deepStrictEqual(S.place([1, 2, 5, 2, 5, 8, 1, 8]), { x: 1, y: 2, w: 4, h: 6 });
  for (const q of [[1, 2, 5, 2, 5, 8, 1, 8], [0, 0, 3, 3, 1, 5, -2, 2], [5, 2, 1, 2, 1, 8, 5, 8], [1, 8, 5, 8, 5, 2, 1, 2], [3876, 0, 3876, 2160, -37, 2160, -37, 0], [0, 0, 4, 1, 5, 4, 1, 3], [0, 0, 4, 1, 6, 5, -1, 3], [3, 3, 0, 0, -2, 2, 1, 5]]) near(corners(S.place(q)), q, q.join());
  assert.strictEqual(S.place([5, 2, 1, 2, 1, 8, 5, 8]).flipX, true);
});
test('a grid: flat is none, a bend in fractions, mirrored', () => {
  const x = [], y = []; for (let k = 0; k < 16; k++) { x.push(90 * (k % 4) / 3); y.push(60 * (k >> 2) / 3); }
  assert.strictEqual(S.mesh({ x, y }, 90, 60), null);
  const x2 = x.slice(); x2[0] = 9; const m = S.mesh({ x: x2, y }, 90, 60); assert.strictEqual(m.length, 32); near([m[0], m[1], m[6]], [0.1, 0, 0]);
  const f = S.mesh({ x: x2, y }, 90, 60, true); near([f[0], f[6]], [0, -0.1]);
  assert.strictEqual(S.mesh({ x: [1], y }, 90, 60), null); assert.strictEqual(S.mesh(null, 1, 1), null); assert.strictEqual(S.mesh({ x: x.map(() => NaN), y }, 90, 60), null);
});
test('new contents: the same scale, the same middle', () => {
  assert.deepStrictEqual(S.fit({ x: 0, y: 0, w: 10, h: 10 }, { w: 5, h: 5 }, { w: 10, h: 5 }), { x: -5, y: 0, w: 20, h: 10 });
  assert.deepStrictEqual(S.fit({ x: 1, y: 2, w: 3, h: 4, warp: [1, 1, 0, 0, 0, 0, 0, 0] }, { w: 3, h: 4 }, { w: 3, h: 4 }), { x: 1, y: 2, w: 3, h: 4, warp: [1, 1, 0, 0, 0, 0, 0, 0] });
  near(S.fit({ x: 0, y: 0, w: 4, h: 4, warp: [1, 1, 0, 0, 0, 0, 0, 0] }, { w: 4, h: 4 }, { w: 8, h: 2 }).warp, [2, 0.5, 0, 0, 0, 0, 0, 0]);
});
test('from a file: every value checked', () => {
  assert.deepStrictEqual(S.clean({ id: 'a', v: 'b', w: 3, h: 'x', more: 1 }), { id: 'a', v: 'b', w: 3, h: 10 });
  for (const b of [null, 1, {}, { id: 'a' }, { id: 'a b', v: 'c' }, { id: 'a', v: '../x' }, { id: 1, v: 2 }]) assert.strictEqual(S.clean(b), null);
  assert.strictEqual(S.cleanRec({ design: [] }), null); assert.strictEqual(S.cleanRec(null), null); assert.deepStrictEqual(S.cleanRec({ name: 'x'.repeat(99), w: -1, h: 2, design: {} }), { name: 'x'.repeat(40), w: 1e-3, h: 2, design: {} });
  assert.deepStrictEqual(S.refs({ layers: [{ kind: 'smart', smart: { v: 'a' } }, { kind: 'smart', smart: { v: 'a' } }, { kind: 'ink' }, null, { kind: 'smart' }] }), ['a']); assert.deepStrictEqual(S.refs(null), []);
  assert.deepStrictEqual(S.page({ boards: [{ x: 1, y: 2, w: 3, h: 4 }, {}] }), [1, 2, 3, 4]); assert.strictEqual(S.page({}), null);
});
