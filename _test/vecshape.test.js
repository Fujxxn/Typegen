// vecshape.js: vector shapes. node --test _test/vecshape.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert'), V = require('../vecshape.js');
const B = { x: 1, y: 2, w: 10, h: 6 }, near = (a, b, e = 1e-6, m = '') => { assert.strictEqual(a.length, b.length, m); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= e, `${m} ${a} vs ${b}`)); };
const subs = (v, b = B) => V.parts(V.clean(v), b).flatMap(p => p.subs);
test('a rectangle, rounded, with radii that fit and that do not', () => {
  assert.strictEqual(V.d(V.parts(V.clean({ t: 'rect', r: 0 }), B)[0]), 'M1 2L11 2L11 8L1 8L1 2Z');
  assert.strictEqual(subs({ t: 'rect', r: [1, 2, 1, 2] })[0].pts.length, 8);
  near(V.radius([100, 100, 100, 100], B), [3, 3, 3, 3]); near(V.radius([4, 0, 4, 0], B), [4, 0, 4, 0]); near(V.radius([5, 0, 0, 5], B), [3, 0, 0, 3]);
  for (const v of [{ t: 'rect', r: 2 }, { t: 'rect', r: [0, 3, 0, 1] }, { t: 'ellipse' }]) near(V.bounds(subs(v)), [1, 2, 11, 8], 1e-6, v.t);
});
test('a circle is round to a thousandth', () => {
  const b = { x: 0, y: 0, w: 2, h: 2 }, P = subs({ t: 'ellipse' }, b)[0].pts;
  for (let i = 0; i < 4; i++) for (const t of [0.2, 0.5, 0.8]) { const a = P[i], c = P[(i + 1) % 4], u = 1 - t, q = k => u ** 3 * a[2 + k] + 3 * u * u * t * a[4 + k] + 3 * u * t * t * c[k] + t ** 3 * c[2 + k]; assert.ok(Math.abs(Math.hypot(q(0) - 1, q(1) - 1) - 1) < 1e-3); }
});
test('as a path, moved and back through the Pen points: the same', () => {
  for (const v of [{ t: 'rect', r: [1, 2, 0, 0.5] }, { t: 'ellipse' }, { t: 'line', a: 1 }]) {
    const c = V.clean(v), p = V.toPath(c, B), a = subs(c)[0].pts.flat(); near(subs(p)[0].pts.flat(), a, 1e-4, v.t);
    const back = V.fromNodes(V.nodes(c, B)); near(subs(back.v, back.box)[0].pts.flat(), a, 1e-4, v.t); near([back.box.x, back.box.y, back.box.w, back.box.h], [1, 2, 10, 6], 1e-6, v.t);
  }
});
test('Photoshop paths: a rectangle, rounded, an ellipse, one that is none of them, started elsewhere and run backwards', () => {
  const px = (v, b, f = x => x) => ({ subpaths: [{ op: 'add', closed: true, pts: f(subs(v, b)[0].pts) }] }), b = { x: 30, y: 60, w: 300, h: 150 };
  const R = V.fromPs(px({ t: 'rect', r: 0 }, b), null, 30, 0, 0); assert.deepStrictEqual([R.v, R.box], [{ t: 'rect', r: [0, 0, 0, 0] }, { x: 1, y: 2, w: 10, h: 5 }]);
  const turn = P => [...P.slice(3), ...P.slice(0, 3)], back = P => P.map(p => [p[4], p[5], p[2], p[3], p[0], p[1]]).reverse();
  for (const f of [x => x, turn, back, P => turn(back(P))]) { const q = V.fromPs(px({ t: 'rect', r: [15, 30, 45, 60] }, b, f), [{ type: 2, radii: [15, 30, 45, 60] }], 30, 1, 1); assert.strictEqual(q.v.t, 'rect'); near(q.v.r, [0.5, 1, 1.5, 2], 1e-4); near([q.box.x, q.box.y], [2, 3]); assert.strictEqual(V.fromPs(px({ t: 'ellipse' }, b, f), [{ type: 5 }], 30, 0, 0).v.t, 'ellipse'); }
  const pill = V.fromPs(px({ t: 'rect', r: 75 }, b), [{ type: 2, radii: [75, 75, 75, 75] }], 30, 0, 0); assert.strictEqual(pill.v.t, 'rect'); near(pill.v.r, [2.5, 2.5, 2.5, 2.5], 1e-4);
  const moved = px({ t: 'rect', r: [15, 15, 15, 15] }, b); moved.subpaths[0].pts[0][2] += 9; assert.strictEqual(V.fromPs(moved, [{ type: 2, radii: [15, 15, 15, 15] }], 30, 0, 0).v.t, 'path');
  assert.strictEqual(V.fromPs({ subpaths: [] }, null, 30, 0, 0), null);
});
test('parts: subpaths of one part together, operations kept; from a file every value checked', () => {
  const v = V.clean({ t: 'path', subs: [{ op: 'add', pts: [[0, 0, 0, 0, 0, 0], [1, 0, 1, 0, 1, 0], [1, 1, 1, 1, 1, 1]] }, { same: true, pts: [[0, 0, 0, 0, 0, 0], [1, 0, 1, 0, 1, 0]] }, { op: 'subtract', pts: [[0, 0, 0, 0, 0, 0], [1, 0, 1, 0, 1, 0]] }, { op: 'x', pts: [[1]] }, null, { pts: 3 }] });
  assert.deepStrictEqual(V.parts(v, B).map(p => [p.op, p.subs.length]), [['add', 2], ['subtract', 1]]);
  for (const b of [null, 1, {}, { t: 'path' }, { t: 'path', subs: [{ pts: [[NaN, 0, 0, 0, 0, 0]] }] }, { t: 'rect', r: ['x', -1, Infinity, 2] }]) { const c = V.clean(b); assert.strictEqual(c.t, 'rect'); assert.ok(c.r.every(Number.isFinite)); }
});
