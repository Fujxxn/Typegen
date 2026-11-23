// TGMeshEdit: Edit Mode maths for 3D frames (meshedit.js). node --test _test/meshedit.test.js
const test = require('node:test');
const assert = require('node:assert');
const E = require('../meshedit.js');
const G = require('../gl3d.js');

const raw = type => { const m = G.mesh(type); return { pos: Array.from(m.pos), idx: Array.from(m.idx) }; };
const cube = () => E.weld(raw('cube'));
const plane = () => E.weld(raw('plane'));
const faceCount = m => new Set(m.fg).size;
const volume = m => { let v = 0; const P = m.pos, I = m.idx; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return v; };
// a closed, consistently wound mesh has every edge used once each way
const closed = m => { const d = new Map(); const I = m.idx; for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const key = I[t + k] + '>' + I[t + (k + 1) % 3]; d.set(key, (d.get(key) || 0) + 1); } for (const [k, n] of d) { const [a, b] = k.split('>'); if (n !== 1 || d.get(b + '>' + a) !== 1) return false; } return true; };
const topVerts = m => new Set([...Array(m.pos.length / 3).keys()].filter(i => m.pos[i * 3 + 2] > 0.5));

test('a cube welds to 8 vertices and 6 quad faces', () => {
  const m = cube();
  assert.strictEqual(m.pos.length / 3, 8);
  assert.strictEqual(m.idx.length / 3, 12);
  assert.strictEqual(faceCount(m), 6);
  const t = E.topo(m);
  assert.strictEqual(t.edges.length, 12);
  assert.strictEqual(t.faces.length, 6);
  assert.ok(closed(m));
  assert.ok(Math.abs(volume(m) - 8) < 1e-6);
});
test('primitives keep their faces: plane 1, cylinder caps are n-gons', () => {
  assert.strictEqual(faceCount(plane()), 1);
  const cyl = E.weld(raw('cylinder'));
  assert.ok(faceCount(cyl) >= 3);
  assert.ok(faceCount(cyl) < cyl.idx.length / 3);
});
test('extruding the top face of a cube makes a closed taller box', () => {
  const m = cube(), r = E.extrude(m, topVerts(m));
  assert.strictEqual(r.kind, 'faces');
  assert.deepStrictEqual(r.normal.map(v => Math.round(v)), [0, 0, 1]);
  assert.strictEqual(r.mesh.pos.length / 3, 12);
  assert.strictEqual(faceCount(r.mesh), 10);
  assert.strictEqual(r.sel.size, 4);
  for (const v of r.sel) r.mesh.pos[v * 3 + 2] += 1;      // move the new face up
  assert.ok(closed(r.mesh));
  assert.ok(Math.abs(volume(r.mesh) - 12) < 1e-6);
  assert.strictEqual(m.pos.length / 3, 8, 'input unchanged');
});
test('extruding a plane face leaves an open box with outward sides', () => {
  const m = plane(), r = E.extrude(m, new Set([0, 1, 2, 3]));
  for (const v of r.sel) r.mesh.pos[v * 3 + 2] += 1;
  assert.strictEqual(r.mesh.pos.length / 3, 8);
  assert.strictEqual(faceCount(r.mesh), 5);
  const P = r.mesh.pos, I = r.mesh.idx;
  for (let t = 0; t < I.length / 3; t++) {      // every side faces away from the middle
    const n = E.triNormal(P, I, t), c = [0, 1, 2].map(k => (P[I[t * 3] * 3 + k] + P[I[t * 3 + 1] * 3 + k] + P[I[t * 3 + 2] * 3 + k]) / 3);
    if (Math.abs(n[2]) > 1e-9) continue;
    assert.ok(n[0] * c[0] + n[1] * c[1] > 0);
  }
});
test('extruding an edge of a plane adds a quad; lone vertices do nothing', () => {
  const m = plane(), t = E.topo(m), e = t.edges[0];
  const r = E.extrude(m, new Set([e.a, e.b]));
  assert.strictEqual(r.kind, 'edges');
  assert.strictEqual(r.mesh.pos.length / 3, 6);
  assert.strictEqual(faceCount(r.mesh), 2);
  assert.strictEqual(E.extrude(m, new Set([0])), null);
});
test('delete vertices, edges and faces', () => {
  const m = cube(), top = topVerts(m);
  const f = E.remove(m, top, 'faces');
  assert.strictEqual(faceCount(f.mesh), 5);
  assert.strictEqual(f.mesh.pos.length / 3, 8);
  const v = E.remove(m, new Set([0]), 'verts');
  assert.strictEqual(v.mesh.pos.length / 3, 7);
  assert.strictEqual(faceCount(v.mesh), 3);
  const t = E.topo(m), e = t.edges[0], ed = E.remove(m, new Set([e.a, e.b]), 'edges');
  assert.strictEqual(faceCount(ed.mesh), 4);
  assert.strictEqual(E.remove(m, new Set([0]), 'faces'), null);
});
test('merge at centre collapses the top face to a point (a pyramid)', () => {
  const m = cube(), r = E.merge(m, topVerts(m));
  assert.strictEqual(r.mesh.pos.length / 3, 5);
  assert.strictEqual(r.sel.size, 1);
  const k = [...r.sel][0];
  assert.deepStrictEqual(r.mesh.pos.slice(k * 3, k * 3 + 3).map(v => Math.round(v * 1e6) / 1e6), [0, 0, 1]);
  assert.ok(closed(r.mesh));
});
test('duplicate copies whole faces; linked and flush', () => {
  const m = cube(), r = E.duplicate(m, topVerts(m));
  assert.strictEqual(r.mesh.pos.length / 3, 12);
  assert.strictEqual(faceCount(r.mesh), 7);
  assert.strictEqual(E.linked(r.mesh, new Set([0])).size, 8);
  assert.strictEqual(E.linked(r.mesh, new Set([...r.sel].slice(0, 1))).size, 4);
  assert.strictEqual(E.flush(m, new Set([0, 1, 2]), 'face').size, 0);
  assert.strictEqual(E.flush(m, topVerts(m), 'face').size, 4);
});
test('uv follows welding and extrusion', () => {
  const m = E.weld({ pos: [-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], idx: [0, 1, 3, 0, 3, 2], uv: [0, 0, 1, 0, 0, 1, 1, 1] });
  const r = E.extrude(m, new Set([0, 1, 2, 3]));
  assert.strictEqual(r.mesh.uv.length, r.mesh.pos.length / 3 * 2);
});
