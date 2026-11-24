// mesh3d.js: fill area, watertight extrusions, outward normals, path flattening, and the same shapes measured in real Blender. Run: node --test _test/mesh3d.test.js
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), { spawnSync } = require('child_process');
const M = require('../mesh3d.js');

const area2 = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const circle = (cx, cy, r, n, rev) => { const out = []; for (let i = 0; i < n; i++) { const a = (rev ? -1 : 1) * i / n * 2 * Math.PI; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return out; };

const SQUARE_HOLE = [rect(0, 0, 4, 4), rect(1, 1, 3, 3)];
const LETTER_A = [
  [[0, 0], [1, 0], [1.3, 1], [2.7, 1], [3, 0], [4, 0], [2.6, 5], [1.4, 5], [1.2, 4.2]],
  [[1.6, 2], [2.4, 2], [2, 3.6]],
];
const LETTER_B = [
  [[0, 0], [2.5, 0], [3.2, 0.5], [3.2, 2.2], [2.8, 2.5], [3.1, 2.8], [3.1, 4.5], [2.4, 5], [0, 5], [0, 4.6], [0.3, 4.6], [0.3, 0.4], [0, 0.4]],
  [[1, 0.8], [1, 2.1], [2.3, 2.1], [2.4, 1.5], [2.3, 0.8]],
  [[1, 2.9], [1, 4.2], [2.2, 4.2], [2.3, 3.5], [2.2, 2.9]],
];
const RING = [circle(0, 0, 3, 400), circle(0, 0, 2, 300, true)];
const triArea = (pos2, idx) => { let s = 0; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]]; s += ((pos2[2 * b] - pos2[2 * a]) * (pos2[2 * c + 1] - pos2[2 * a + 1]) - (pos2[2 * b + 1] - pos2[2 * a + 1]) * (pos2[2 * c] - pos2[2 * a])) / 2; } return s; };
const filled = rings => { const a = rings.map(area2).map(Math.abs); return a[0] - a.slice(1).reduce((s, x) => s + x, 0); };

function measure(m) {
  const P = i => [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]];
  let area = 0, vol = 0;
  const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length / 3; i++) { const p = P(i); for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], p[k]); bb[k + 3] = Math.max(bb[k + 3], p[k]); } }
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = P(m.idx[t]), b = P(m.idx[t + 1]), c = P(m.idx[t + 2]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return { bb, area, vol, nv: m.pos.length / 3 };
}

test('triangulation area equals the even-odd filled area', () => {
  for (const [name, rings] of [['square with hole', SQUARE_HOLE], ['letter A', LETTER_A], ['letter B', LETTER_B], ['ring of 700 points', RING]]) {
    const t = M.triangulate(rings);
    const want = filled(rings), got = triArea(t.pos2, t.idx);
    assert.ok(Math.abs(got - want) < 1e-5 * Math.abs(want), `${name}: ${got} vs ${want}`);
    for (let i = 0; i < t.idx.length; i += 3) {
      const s = triArea(t.pos2, t.idx.slice(i, i + 3));
      assert.ok(s >= -1e-9, `${name}: triangle ${i / 3} is flipped`);
    }
  }
});

test('triangulation copes with collinear points, any winding and a thin serif', () => {
  const edge = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [2, 2], [1, 2], [0, 2], [0, 1]].reverse();
  const serif = [[0, 0], [5, 0], [5, 0.02], [2.6, 0.02], [2.6, 3], [2.4, 3], [2.4, 0.02], [0, 0.02]];
  for (const rings of [[edge], [serif], [edge, rect(1, 0.5, 2, 1.5)]]) {
    const t = M.triangulate(rings);
    assert.ok(Math.abs(triArea(t.pos2, t.idx) - filled(rings)) < 1e-6 * filled(rings));
  }
});

function weldedEdges(m) {
  const key = i => `${m.pos[3 * i]},${m.pos[3 * i + 1]},${m.pos[3 * i + 2]}`, id = new Map(), ids = [];
  for (let i = 0; i < m.pos.length / 3; i++) { const k = key(i); if (!id.has(k)) id.set(k, id.size); ids.push(id.get(k)); }
  const edges = new Map();
  for (let t = 0; t < m.idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = ids[m.idx[t + e]], b = ids[m.idx[t + (e + 1) % 3]];
    const k = a < b ? `${a}_${b}` : `${b}_${a}`, d = a < b ? 1 : -1, r = edges.get(k) || { n: 0, dir: 0 };
    r.n++; r.dir += d; edges.set(k, r);
  }
  return edges;
}

test('extruded meshes are watertight and consistently wound', () => {
  for (const rings of [SQUARE_HOLE, LETTER_A, LETTER_B, RING])
    for (const opts of [{ extrude: 0.2 }, { extrude: 0.2, bevelDepth: 0.05, bevelResolution: 3 }, { extrude: 0, bevelDepth: 0.1 }, { extrude: 0.1, offset: 0.03 }]) {
      for (const [k, r] of weldedEdges(M.extrude(rings, opts))) {
        assert.strictEqual(r.n, 2, `edge ${k} used ${r.n} times (${JSON.stringify(opts)})`);
        assert.strictEqual(r.dir, 0, `edge ${k} not opposite (${JSON.stringify(opts)})`);
      }
    }
});

test('normals and winding point out of the solid', () => {
  for (const rings of [SQUARE_HOLE, LETTER_B]) {
    const m = M.extrude(rings, { extrude: 0.3, bevelDepth: 0.05, bevelResolution: 2 });
    assert.ok(measure(m).vol > 0);
    for (let t = 0; t < m.idx.length; t += 3) {
      const i = [m.idx[t], m.idx[t + 1], m.idx[t + 2]], p = i.map(j => [0, 1, 2].map(k => m.pos[3 * j + k]));
      const u = [0, 1, 2].map(k => p[1][k] - p[0][k]), v = [0, 1, 2].map(k => p[2][k] - p[0][k]);
      const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (Math.hypot(...f) < 1e-9) continue;
      const n = [0, 1, 2].map(k => (m.nrm[3 * i[0] + k] + m.nrm[3 * i[1] + k] + m.nrm[3 * i[2] + k]) / 3);
      assert.ok(f[0] * n[0] + f[1] * n[1] + f[2] * n[2] > 0, `triangle ${t / 3} faces against its normals`);
    }
  }
  const flat = M.extrude([rect(0, 0, 2, 1)], { extrude: 0 });
  assert.strictEqual(flat.idx.length, 6);
  assert.ok([...flat.nrm].every((v, i) => v === (i % 3 === 2 ? 1 : 0)));
});

test('flattenPaths follows cubic segments within the tolerance', () => {
  const k = 0.5522847498, node = (x, y, ix, iy, ox, oy) => ({ x, y, ix, iy, ox, oy });
  const circ = { closed: true, nodes: [
    node(1, 0, 1, -k, 1, k), node(0, 1, k, 1, -k, 1), node(-1, 0, -1, k, -1, -k), node(0, -1, -k, -1, k, -1)] };
  const square = { closed: true, nodes: rect(0, 0, 2, 2).map(([x, y]) => node(x, y, x, y, x, y)) };
  const open = { closed: false, nodes: square.nodes };
  const rings = M.flattenPaths([circ, square, open], 0.001);
  assert.strictEqual(rings.length, 2);
  assert.strictEqual(rings[1].length, 4);
  for (const [x, y] of rings[0]) assert.ok(Math.abs(Math.hypot(x, y) - 1) < 0.002);
  assert.ok(Math.abs(Math.abs(area2(rings[0])) - Math.PI) < 0.01);
});

/* ---------------- real Blender ---------------- */
const BLENDER = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const CASES = [
  ['plain extrude', [rect(0, 0, 2, 1)], { extrude: 0.1 }],
  ['extrude + round bevel', [rect(0, 0, 2, 1)], { extrude: 0.1, bevelDepth: 0.05, bevelResolution: 4 }],
  ['square with hole, bevel', SQUARE_HOLE, { extrude: 0.25, bevelDepth: 0.08, bevelResolution: 3 }],
  ['letter A, bevel', LETTER_A, { extrude: 0.2, bevelDepth: 0.04, bevelResolution: 2 }],
  ['letter B, offset + bevel', LETTER_B, { extrude: 0.15, bevelDepth: 0.03, bevelResolution: 4, offset: 0.02 }],
  ['ring, bevel only', RING, { extrude: 0, bevelDepth: 0.1, bevelResolution: 4 }],
  ['offset in, no bevel', [rect(0, 0, 2, 1)], { extrude: 0.1, offset: -0.1 }],
  ['flat fill', SQUARE_HOLE, { extrude: 0 }],
];
const PY = `
import bpy, bmesh, json, os
out = []
for name, rings, o in json.loads(os.environ['MESH3D_CASES']):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    for r in rings:
        s = cu.splines.new('POLY'); s.points.add(len(r) - 1)
        for p, (x, y) in zip(s.points, r): p.co = (x, y, 0, 1)
        s.use_cyclic_u = True
    cu.extrude = o.get('extrude', 0.1); cu.bevel_depth = o.get('bevelDepth', 0); cu.bevel_resolution = o.get('bevelResolution', 4); cu.offset = o.get('offset', 0)
    ob = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(ob)
    m = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    bm = bmesh.new(); bm.from_mesh(m)
    vs = [v.co for v in m.vertices]
    bb = [min(v[k] for v in vs) for k in range(3)] + [max(v[k] for v in vs) for k in range(3)]
    out.append({'name': name, 'bb': bb, 'nv': len(vs), 'area': sum(f.calc_area() for f in bm.faces), 'vol': bm.calc_volume(signed=True)})
print('MESH3D:' + json.dumps(out))
`;
let blender = null;
function runBlender() {
  if (blender) return blender;
  const r = spawnSync(BLENDER, ['-b', '--factory-startup', '--python-expr', PY], {
    env: { ...process.env, MESH3D_CASES: JSON.stringify(CASES) }, encoding: 'utf8', timeout: 120000, maxBuffer: 1 << 26 });
  const line = (r.stdout || '').split(/\r?\n/).find(l => l.startsWith('MESH3D:'));
  if (!line) throw new Error('Blender gave no result: ' + (r.stderr || r.stdout || r.error));
  return (blender = JSON.parse(line.slice(7)));
}
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-9);
for (const [name, rings, opts] of CASES)
  test(`same as Blender 5.2: ${name} (bounding box, vertex count, surface area, volume; triangles may differ)`, { skip: !fs.existsSync(BLENDER) && 'Blender 5.2 not installed' }, () => {
    const b = runBlender().find(x => x.name === name), m = measure(M.extrude(rings, opts));
    console.log(`  ${name}: area ${m.area.toFixed(6)} / Blender ${b.area.toFixed(6)}, volume ${m.vol.toFixed(6)} / ${b.vol.toFixed(6)}, vertices ${m.nv} / ${b.nv}`);
    m.bb.forEach((v, k) => assert.ok(Math.abs(v - b.bb[k]) < 1e-4, `bbox[${k}] ${v} vs ${b.bb[k]}`));
    assert.ok(rel(m.area, b.area) < 1e-3, `area ${m.area} vs ${b.area}`);
    assert.ok(Math.abs(m.vol - b.vol) < 1e-3 * Math.max(Math.abs(b.vol), 1e-3), `volume ${m.vol} vs ${b.vol}`);
    assert.strictEqual(m.nv, b.nv);
  });
