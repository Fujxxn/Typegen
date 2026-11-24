// gl3d.js without WebGL: shapes at Blender's default sizes, object matrices, picking by ray, bounds. node --test _test/gl3d.test.js
const test = require('node:test'), assert = require('node:assert');
global.TGCam3D = require('../cam3d.js');
const G = require('../gl3d.js'), C = global.TGCam3D;
const near = (a, b, e = 1e-6, what = '') => assert.ok(Math.abs(a - b) <= e, `${what} ${a} != ${b}`);
const obj = (type, o = {}) => ({ id: type, type, pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#cccccc', ...o });

test('shapes have Blender\'s default sizes and outward normals', () => {
  const size = { cube: [[-1, -1, -1], [1, 1, 1]], sphere: [[-1, -1, -1], [1, 1, 1]], cylinder: [[-1, -1, -1], [1, 1, 1]], cone: [[-1, -1, -1], [1, 1, 1]], torus: [[-1.25, -1.25, -0.25], [1.25, 1.25, 0.25]], plane: [[-1, -1, 0], [1, 1, 0]] };
  for (const t of G.SHAPES) {
    const b = G.bounds([obj(t)]);
    for (let k = 0; k < 3; k++) { near(b[0][k], size[t][0][k], 1e-3, t + ' min'); near(b[1][k], size[t][1][k], 1e-3, t + ' max'); }
    const m = G.mesh(t);
    assert.equal(m.pos.length, m.nrm.length); assert.equal(m.idx.length % 3, 0);
    assert.ok(Math.max(...m.idx) < m.pos.length / 3, t + ' index in range');
    if (t === 'plane' || t === 'torus') continue;
    for (let i = 0; i < m.idx.length; i += 3) {
      const p = j => [m.pos[m.idx[j] * 3], m.pos[m.idx[j] * 3 + 1], m.pos[m.idx[j] * 3 + 2]];
      const a = p(i), b2 = p(i + 1), c = p(i + 2), e1 = b2.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]);
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], ctr = [0, 1, 2].map(k => (a[k] + b2[k] + c[k]) / 3);
      if (Math.hypot(...n) < 1e-9) continue;
      assert.ok(n[0] * ctr[0] + n[1] * ctr[1] + n[2] * ctr[2] > 0, t + ' triangle ' + i / 3 + ' faces inward');
    }
  }
});

test('the object matrix places, turns and scales', () => {
  const s = Math.SQRT1_2, M = G.modelMatrix(obj('cube', { pos: [1, 2, 3], rot: [0, 0, s, s], scale: [2, 1, 1] }));
  const p = [1, 0, 0], x = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], y = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], z = M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14];
  near(x, 1, 1e-9); near(y, 4, 1e-9); near(z, 3, 1e-9);
});

test('picking: the nearest object under the pointer; nothing in empty space', () => {
  const scene = { objects: [obj('cube'), obj('sphere', { pos: [0, -4, 0] }), obj('torus', { pos: [5, 0, 0] })] };
  const cam = C.create({ w: 800, h: 600, rot: C.axisRot('front'), target: [0, 0, 0], dist: 20 });
  const at = p => { const s = C.toScreen(cam, p); return G.pick(scene, C.rayAt(cam, s[0], s[1])); };
  assert.equal(at([0, 0, 0]), 'sphere', 'the sphere is in front of the cube');
  assert.equal(at([0, 0, 1.5]), null, 'above both');
  assert.equal(at([6.1, 0, 0]), 'torus', 'on the ring');
  const top = C.create({ w: 800, h: 600, rot: C.axisRot('top'), dist: 20 }), s = C.toScreen(top, [5, 0, 0]);
  assert.equal(G.pick(scene, C.rayAt(top, s[0], s[1])), null, 'through the torus hole, from above');
  cam.ortho = true; C.update(cam);
  assert.equal(at([0, 0, 0.9]), 'sphere', 'orthographic too');
});

test('picking follows the object\'s turn and scale', () => {
  const s = Math.SQRT1_2, scene = { objects: [obj('cube', { scale: [4, 0.2, 0.2], rot: [0, 0, s, s] })] };
  const cam = C.create({ w: 800, h: 600, rot: C.axisRot('top'), dist: 20 });
  const at = p => { const sc = C.toScreen(cam, p); return G.pick(scene, C.rayAt(cam, sc[0], sc[1])); };
  assert.equal(at([0, 3.5, 0]), 'cube'); assert.equal(at([3.5, 0, 0]), null);
});

test('the grid lies in the view plane in orthographic axis views, the floor otherwise; its step follows the zoom by tens', () => {
  const at = o => G.gridPlane(C.create({ w: 800, h: 600, ...o }));
  assert.deepEqual(at({}), [0, 1]);
  assert.deepEqual(at({ ortho: true, axis: 'front', rot: C.axisRot('front') }), [0, 2]);
  assert.deepEqual(at({ ortho: true, axis: 'right', rot: C.axisRot('right') }), [1, 2]);
  assert.deepEqual(at({ ortho: true, axis: 'top', rot: C.axisRot('top') }), [0, 1]);
  assert.deepEqual(at({ ortho: false, axis: 'front' }), [0, 1], 'perspective front: still the floor');
  const s = d => G.gridStep(C.create({ w: 800, h: 600, dist: d }));
  assert.equal(s(15), 1); assert.equal(s(150), 10); assert.ok(Math.abs(s(1.5) - 0.1) < 1e-12);
  for (const d of [0.01, 0.3, 7, 90, 4000]) { const px = s(d) / C.pxSize(C.create({ w: 800, h: 600, dist: d }), d); assert.ok(px >= 14 && px < 140, `grid lines ${px} px apart at distance ${d}`); }
});

test('flatten and geometry keep UVs (Images as Planes)', () => {
  const o = { type: 'mesh', mesh: { pos: [-0.75, -0.5, 0, 0.75, -0.5, 0, -0.75, 0.5, 0, 0.75, 0.5, 0], idx: [0, 1, 3, 0, 3, 2], uv: [0, 0, 1, 0, 0, 1, 1, 1] }, scale: [1, 1, 1] };
  const g = G.geometry(o), f = G.flatten(g);
  assert.deepEqual(Array.from(g.uv), [0, 0, 1, 0, 0, 1, 1, 1]);
  assert.deepEqual(Array.from(f.uv), [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
  assert.ok(!G.flatten(G.mesh('cube')).uv);
});

test('drawOrder: solid objects first, then see-through ones farthest first', () => {
  // a camera looking down -Z from z = 10: view z = position z - 10
  const V = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -10, 1];
  const a = { id: 'a', pos: [0, 0, 0] }, near = { id: 'near', pos: [0, 0, 5], alpha: 0.5 }, far = { id: 'far', pos: [0, 0, -5], alpha: 0.5 }, b = { id: 'b', pos: [0, 0, 1], alpha: 1 };
  assert.deepStrictEqual(G.drawOrder([near, a, far, b], V).map(o => o.id), ['a', 'b', 'far', 'near']);
  const solid = [a, b];
  assert.strictEqual(G.drawOrder(solid, V), solid);
});
