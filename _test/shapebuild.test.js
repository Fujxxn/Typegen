// node --test _test/shapebuild.test.js
const test = require('node:test'), assert = require('node:assert');
const SB = require('../shapebuild.js'), TGVec = require('../vecshape.js');
const shape = (v, b, fill = true) => ({ parts: TGVec.parts(TGVec.clean(v), b), fill });
const rect = (x, y, w, h) => shape({ t: 'rect', r: [0, 0, 0, 0] }, { x, y, w, h });
const ell = (x, y, w, h) => shape({ t: 'ellipse' }, { x, y, w, h });
// area of subpaths (even-odd), by sampling
function area(subs, b, n = 200) {
  const rings = subs.map(s => { const r = []; s.pts.forEach((p, i) => { const q = s.pts[(i + 1) % s.pts.length]; for (let k = 0; k < 24; k++) { const t = k / 24, u = 1 - t; r.push(u * u * u * p[2] + 3 * u * u * t * p[4] + 3 * u * t * t * q[0] + t * t * t * q[2], u * u * u * p[3] + 3 * u * u * t * p[5] + 3 * u * t * t * q[1] + t * t * t * q[3]); } }); return r; });
  let c = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (SB.inRings(rings, b[0] + (i + 0.5) / n * (b[2] - b[0]), b[1] + (j + 0.5) / n * (b[3] - b[1]))) c++;
  return c / n / n * (b[2] - b[0]) * (b[3] - b[1]);
}
test('two overlapping squares: three faces', () => {
  const A = SB.build([rect(0, 0, 2, 2), rect(1, 1, 2, 2)]);
  assert.strictEqual(A.faces.length, 3);
  const mid = SB.faceAt(A, 1.5, 1.5);
  assert.deepStrictEqual(A.faces[mid].in, [0, 1]);
  assert.ok(Math.abs(A.faces[mid].area - 1) < 1e-9);
  assert.strictEqual(SB.faceAt(A, 5, 5), -1);
  const all = SB.outline(A, [0, 1, 2]);
  assert.strictEqual(all.length, 1);
  assert.strictEqual(all[0].pts.length, 8);           // the union: an L-ish octagon of 8 corners
  assert.ok(Math.abs(area(all, [0, 0, 3, 3]) - 7) < 0.05);
});
test('a line cuts a square in two', () => {
  const line = shape({ t: 'line', a: 0 }, { x: -1, y: -1, w: 4, h: 4 }, false);
  const A = SB.build([rect(0, 0, 2, 2), line]);
  assert.strictEqual(A.faces.length, 2);
  assert.ok(A.faces.every(f => Math.abs(f.area - 2) < 1e-9 && f.in.length === 1));
});
test('circles: curves stay curves', () => {
  const A = SB.build([ell(0, 0, 2, 2), ell(1, 0, 2, 2)]);
  assert.strictEqual(A.faces.length, 3);
  const lens = SB.faceAt(A, 1.5, 1);
  const subs = SB.outline(A, [lens]);
  assert.strictEqual(subs.length, 1);
  assert.ok(subs[0].pts.length <= 4, 'the lens is two or so arcs, not hundreds of points: ' + subs[0].pts.length);
  const exact = 2 * (Math.PI / 3) - Math.sqrt(3) / 2;       // two unit circles 1 apart
  assert.ok(Math.abs(area(subs, [0.9, -0.1, 2.1, 2.1], 300) - exact) < 0.02);
});
test('a ring: the hole is a face of its own and a hole of the ring', () => {
  const A = SB.build([rect(0, 0, 4, 4), rect(1, 1, 2, 2)]);
  const ring = SB.faceAt(A, 0.5, 0.5), hole = SB.faceAt(A, 2, 2);
  assert.notStrictEqual(ring, hole);
  assert.deepStrictEqual(A.faces[ring].in, [0]);
  const subs = SB.outline(A, [ring]);
  assert.strictEqual(subs.length, 2);
  assert.ok(Math.abs(area(subs, [0, 0, 4, 4]) - 12) < 0.05);
  assert.strictEqual(SB.outline(A, [ring, hole]).length, 1);
});
test('shared edges line up (an earlier result next to its neighbour)', () => {
  const A = SB.build([rect(0, 0, 1, 1), rect(1, 0, 1, 1)]);
  assert.strictEqual(A.faces.length, 2);
  const one = SB.outline(A, [0, 1]);
  assert.strictEqual(one.length, 1);
  assert.strictEqual(one[0].pts.length, 4);
});
test('pieces of a cubic', () => {
  const P = [[0, 0], [1, 2], [3, 2], [4, 0]], Q = SB.piece(P, 0.25, 0.75), R = SB.piece(P, 0.75, 0.25);
  assert.deepStrictEqual(R, [...Q].reverse());
  assert.ok(Math.abs(Q[0][0] - 0.90625) < 1e-12);
});
test('a whole curve taken the other way round leaves the curve as it was', () => {
  const P = [[0, 0], [1, 2], [3, 2], [4, 0]], was = JSON.stringify(P), R = SB.piece(P, 1, 0);
  assert.deepEqual(R[0], [4, 0]); assert.equal(JSON.stringify(P), was);
});
test('box picks faces', () => {
  const A = SB.build([rect(0, 0, 2, 2), rect(1, 1, 2, 2)]);
  assert.strictEqual(SB.facesIn(A, [2.5, 2.5, 2.6, 2.6]).length, 1);
  assert.strictEqual(SB.facesIn(A, [-1, -1, 4, 4]).length, 3);
});
test('nonzero: overlapping pieces are one outline, counters stay', () => {
  const sq = (x, y, w, h, back) => { const p = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; return { closed: true, pts: (back ? p.reverse() : p).map(([a, b]) => [a, b, a, b, a, b]) }; };
  const two = SB.nonzero([sq(0, 0, 2, 2), sq(1, 1, 2, 2)]);      // (even-odd: a hole where they overlap)
  assert.strictEqual(two.length, 1);
  assert.ok(Math.abs(area(two, [0, 0, 3, 3]) - 7) < 0.05);
  const ring = [sq(0, 0, 4, 4), sq(1, 1, 2, 2, true)];
  assert.strictEqual(SB.nonzero(ring), ring, 'a counter needs nothing: the same points');
  const over = SB.nonzero([...ring, sq(-1, 1.5, 6, 1)]);        // (a bar across the ring fills its part of the hole)
  assert.ok(Math.abs(area(over, [-1, 0, 5, 4], 300) - (12 + 2 + 2 * 1)) < 0.1);
  const loop = { closed: true, pts: [[0, 0], [4, 0], [4, 3], [1, 3], [1, -1], [3, -1], [3, 4], [0, 4]].map(([a, b]) => [a, b, a, b, a, b]) };
  assert.ok(SB.nonzero([loop]).length >= 1);
});
