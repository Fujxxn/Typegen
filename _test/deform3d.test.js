// TGDeform3D (deform3d.js): Array 3D, Simple Deform, Follow path, Displace, Randomize on pieces. Run: node --test _test/deform3d.test.js
const test = require('node:test'), assert = require('node:assert');
const D = require('../deform3d.js');

// a box 100 long (x), 10 wide (y), 10 deep (z), from x 0, centred on y and z; subdivided along x so it can bend
function bar(n = 20) {
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) { const x = i * 100 / n; for (const [y, z] of [[-5, -5], [5, -5], [5, 5], [-5, 5]]) pos.push(x, y, z); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4, c = a + 4, d = b + 4; idx.push(a, b, d, a, d, c); }
  const N = pos.length / 3;
  return { pos: new Float32Array(pos), nrm: new Float32Array(N * 3).fill(0), idx: new Uint32Array(idx), uv: new Float32Array(N * 2), face: new Float32Array(N) };
}
const I = () => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const piece = (id = 'a', m = I()) => ({ id, mesh: bar(), m });
const world = (p, i) => { const P = p.mesh.pos, M = p.m, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; return [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]]; };
const near = (a, b, e = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) < e);
const last = p => p.mesh.pos.length / 3 - 4;      // (the far end's first corner: x 100, y -5, z -5)

test('array3d: count 6 gives six copies, the fourth turned 180° about the centre', () => {
  const out = D.apply('array3d', D.clean('array3d', { count: 6, rot: [0, 0, 60] }), [piece('a')], { center: [0, 0, 0] });
  assert.deepStrictEqual(out.map(p => p.id), ['a#0', 'a#1', 'a#2', 'a#3', 'a#4', 'a#5']);
  assert.ok(near(world(out[3], last(out[3])), [-100, 5, -5]), 'copy 3: ' + world(out[3], last(out[3])));
  assert.ok(near(world(out[0], last(out[0])), [100, -5, -5]));
});

test('deform3d twist 90° per piece: the far end turned 90° about the long axis, the near end not', () => {
  const p = piece(), out = D.apply('deform3d', D.clean('deform3d', { deform_method: 'twist', angle: 90, axis: 'piece' }), [p], {})[0];
  assert.ok(near(world(out, 0), [0, -5, -5]), 'near end moved: ' + world(out, 0));
  assert.ok(near(world(out, last(out)), [100, 5, -5]), 'far end: ' + world(out, last(out)));
  assert.strictEqual(p.mesh.pos[last(p) * 3 + 1], -5, 'the shared mesh was changed');
});

test('deform3d bend 90°: the far end of the middle line comes round a quarter circle', () => {
  const p = piece(), mid = { id: 'm', mesh: { ...bar(), pos: new Float32Array([0, 0, 0, 100, 0, 0, 50, 0, 0]), idx: new Uint32Array([0, 1, 2]), nrm: new Float32Array(9), uv: new Float32Array(6), face: new Float32Array(3) }, m: I() };
  const out = D.apply('deform3d', D.clean('deform3d', { deform_method: 'bend', angle: 90, axis: 'piece' }), [mid], {})[0], r = 100 / (Math.PI / 2);
  assert.ok(near(world(out, 1), [r, 0, r], 1e-2), 'far end: ' + world(out, 1));
  void p;
});

test('deform3d taper 0.5: the far end half as wide', () => {
  const out = D.apply('deform3d', D.clean('deform3d', { deform_method: 'taper', factor: 0.5, axis: 'piece' }), [piece()], {})[0];
  assert.ok(near(world(out, last(out)), [100, -2.5, -2.5]), 'far end: ' + world(out, last(out)));
  assert.ok(near(world(out, 0), [0, -5, -5]));
});

test('path3d on an L-shaped path: the far end on the path end; z1 lifts it', () => {
  const path = [[0, 0], [60, 0], [60, 60]];
  let out = D.apply('path3d', D.clean('path3d', { fit: 'stretch' }), [piece()], { path })[0];
  const mid = i => { const a = world(out, i), b = world(out, i + 2); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; };
  assert.ok(near(mid(last(out)), [60, 60, 0], 1), 'far end: ' + mid(last(out)));
  out = D.apply('path3d', D.clean('path3d', { fit: 'stretch', z1: 50 }), [piece()], { path })[0];
  assert.ok(near(mid(last(out)), [60, 60, 50], 1), 'lifted far end: ' + mid(last(out)));
});

test('path3d with no path: pieces unchanged', () => {
  const p = piece(), out = D.apply('path3d', D.clean('path3d', {}), [p], { path: null });
  assert.strictEqual(out[0], p);
});

test('displace3d strength 0: identical', () => {
  const p = piece(), out = D.apply('displace3d', D.clean('displace3d', { strength: 0 }), [p], {});
  assert.deepStrictEqual([...out[0].mesh.pos], [...p.mesh.pos]);
  const moved = D.apply('displace3d', D.clean('displace3d', { strength: 10, size: 20 }), [piece()], {})[0];
  assert.ok([...moved.mesh.pos].some((v, i) => Math.abs(v - p.mesh.pos[i]) > 0.1), 'strength 10 moved nothing');
});

test('random3d: the same seed and id give the same placement, whatever else is there', () => {
  const v = D.clean('random3d', { seed: 7, tilt: 40, turn: 40, z: 30, size: 20 });
  const a = D.apply('random3d', v, [piece('x'), piece('y'), piece('z')], {}), b = D.apply('random3d', v, [piece('y')], {});
  assert.deepStrictEqual([...a[1].m], [...b[0].m]);
  assert.notDeepStrictEqual([...a[0].m], [...a[1].m]);
  assert.notDeepStrictEqual([...a[1].m], [...I()]);
});

test('clean clamps numbers and drops unknown methods', () => {
  assert.strictEqual(D.clean('array3d', { count: 9999 }).count, 200);
  assert.strictEqual(D.clean('array3d', { count: -3 }).count, 1);
  assert.strictEqual(D.clean('deform3d', { deform_method: 'melt' }).deform_method, 'twist');
  assert.deepStrictEqual(D.clean('array3d', {}).rot, [0, 0, 60]);
  assert.deepStrictEqual(D.TYPES, ['array3d', 'deform3d', 'path3d', 'displace3d', 'random3d']);
});
