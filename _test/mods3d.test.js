// mods3d.js: Array, Mirror and Solidify against the installed Blender 5.2 (point count, triangles, bounding box, volume, area). node --test _test/mods3d.test.js
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), { spawnSync } = require('child_process');
global.TGCam3D = require('../cam3d.js');
const G = require('../gl3d.js'), M = require('../mods3d.js');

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
  return { bb, area, vol, nv: m.pos.length / 3, nt: m.idx.length / 3 };
}

// [shape, shift of the mesh, [[modifier, settings]]]: Blender's own names
const CASES = {
  array_default: ['cube', [0, 0, 0], [['ARRAY', {}]]],
  array_3_rel: ['cube', [0, 0, 0], [['ARRAY', { count: 3, relative_offset_displace: [1.5, 0, 0.5] }]]],
  array_const: ['cube', [0, 0, 0], [['ARRAY', { count: 3, use_relative_offset: false, use_constant_offset: true, constant_offset_displace: [0, 3, 0] }]]],
  array_both_merge: ['cube', [0, 0, 0], [['ARRAY', { count: 4, relative_offset_displace: [1, 0, 0], use_merge_vertices: true }]]],
  array_rel_const: ['plane', [0, 0, 0], [['ARRAY', { count: 5, relative_offset_displace: [0.5, 0.25, 0], use_constant_offset: true, constant_offset_displace: [0.1, 0, 0.2] }]]],
  mirror_default: ['cube', [0, 0, 0], [['MIRROR', {}]]],
  mirror_shift: ['cube', [1, 0, 0], [['MIRROR', {}]]],
  mirror_shift_nomerge: ['cube', [1, 0, 0], [['MIRROR', { use_mirror_merge: false }]]],
  mirror_xyz: ['cube', [1.5, 1.5, 1.5], [['MIRROR', { use_axis: [true, true, true] }]]],
  mirror_near: ['cube', [1.0004, 0, 0], [['MIRROR', {}]]],
  mirror_yz_merge: ['cube', [0.6, 1, 1], [['MIRROR', { use_axis: [false, true, true] }]]],
  solid_plane: ['plane', [0, 0, 0], [['SOLIDIFY', {}]]],
  solid_plane_t: ['plane', [0, 0, 0], [['SOLIDIFY', { thickness: 0.3, offset: 0.5 }]]],
  solid_plane_norim: ['plane', [0, 0, 0], [['SOLIDIFY', { thickness: 0.3, use_rim: false }]]],
  solid_cube: ['cube', [0, 0, 0], [['SOLIDIFY', { thickness: 0.2 }]]],
  solid_cube_even: ['cube', [0, 0, 0], [['SOLIDIFY', { thickness: 0.2, use_even_offset: true }]]],
  solid_cube_off1: ['cube', [0, 0, 0], [['SOLIDIFY', { thickness: 0.2, offset: 1 }]]],
  solid_cube_flip: ['cube', [0, 0, 0], [['SOLIDIFY', { thickness: 0.2, use_flip_normals: true }]]],
  solid_sphere: ['uv_sphere', [0, 0, 0], [['SOLIDIFY', { thickness: 0.2 }]]],
  solid_torus_even: ['torus', [0, 0, 0], [['SOLIDIFY', { thickness: 0.05, use_even_offset: true }]]],
  solid_sphere_even: ['uv_sphere', [0, 0, 0], [['SOLIDIFY', { thickness: 0.3, offset: 0.2, use_even_offset: true }]]],
  stack: ['cube', [1, 0, 0], [['MIRROR', {}], ['ARRAY', { count: 2, relative_offset_displace: [0, 1.2, 0] }], ['SOLIDIFY', { thickness: 0.1 }]]],
};
const OURS = { cube: 'cube', plane: 'plane', uv_sphere: 'sphere', torus: 'torus' };

const BLENDER = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const PY = `
import bpy, bmesh, json, os
out = {}
for name, (shape, shift, mods) in json.loads(os.environ['MODS3D_CASES']).items():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    getattr(bpy.ops.mesh, 'primitive_%s_add' % shape)()
    o = bpy.context.object
    for v in o.data.vertices: v.co.x += shift[0]; v.co.y += shift[1]; v.co.z += shift[2]
    for t, kw in mods:
        m = o.modifiers.new(t, t)
        for k, v in kw.items(): setattr(m, k, v)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    cs = [v.co[:] for v in me.vertices]
    out[name] = {'nv': len(cs), 'nt': len(bm.faces), 'bb': [min(c[k] for c in cs) for k in range(3)] + [max(c[k] for c in cs) for k in range(3)],
                 'vol': bm.calc_volume(signed=True), 'area': sum(f.calc_area() for f in bm.faces)}
    bm.free(); e.to_mesh_clear()
print('MODS3D:' + json.dumps(out))
`;
let blender = null;
function runBlender() {
  if (blender) return blender;
  const r = spawnSync(BLENDER, ['-b', '--factory-startup', '--python-expr', PY], { env: { ...process.env, MODS3D_CASES: JSON.stringify(CASES) }, encoding: 'utf8', timeout: 120000, maxBuffer: 1 << 26 });
  const line = (r.stdout || '').split(/\r?\n/).find(l => l.startsWith('MODS3D:'));
  if (!line) throw new Error('Blender gave no result: ' + (r.stderr || r.stdout || r.error));
  return (blender = JSON.parse(line.slice(7)));
}
function ours([shape, shift, mods]) {
  const src = G.mesh(OURS[shape]), pos = Array.from(src.pos);
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) pos[i + k] += shift[k];
  return measure(M.evaluate({ pos, idx: src.idx }, mods.map(([t, kw]) => ({ type: t.toLowerCase(), ...kw }))));
}

for (const name of Object.keys(CASES))
  test(`same as Blender 5.2: ${name} (points, triangles, bounding box, volume, area)`, { skip: !fs.existsSync(BLENDER) && 'Blender 5.2 not installed' }, () => {
    const b = runBlender()[name], m = ours(CASES[name]);
    m.bb.forEach((v, k) => assert.ok(Math.abs(v - b.bb[k]) < 1e-4, `bbox[${k}] ${v} vs ${b.bb[k]}`));
    assert.ok(Math.abs(m.vol - b.vol) < 1e-4 * Math.max(1, Math.abs(b.vol)), `volume ${m.vol} vs ${b.vol}`);
    assert.ok(Math.abs(m.area - b.area) < 1e-4 * Math.max(1, b.area), `area ${m.area} vs ${b.area}`);
    assert.strictEqual(m.nv, b.nv, 'points');
    assert.strictEqual(m.nt, b.nt, 'triangles');
  });

test('defaults are Blender\'s; settings are cleaned; hidden modifiers are skipped', () => {
  assert.deepStrictEqual(M.make('array').relative_offset_displace, [1, 0, 0]);
  assert.strictEqual(M.make('solidify').thickness, 0.01);
  assert.deepStrictEqual(M.make('mirror').use_axis, [true, false, false]);
  assert.strictEqual(M.clean({ type: 'array', count: -4 }).count, 1);
  assert.strictEqual(M.clean({ type: 'nope' }), null);
  const cube = G.mesh('cube'), a = M.evaluate(cube, [{ type: 'array', show: false }]);
  assert.strictEqual(a.pos.length / 3, 8);
  const plane = { pos: [-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], idx: [0, 1, 3, 0, 3, 2], uv: [0, 0, 1, 0, 0, 1, 1, 1] };
  const s = M.evaluate(plane, [{ type: 'solidify', thickness: 0.1 }]);
  assert.strictEqual(s.uv.length, s.pos.length / 3 * 2, 'UVs follow the points');
  // a mesh's own points are not welded: two cubes touching face to face stay two cubes under Mirror
  const two = M.evaluate(G.mesh('cube'), [{ type: 'array', count: 2 }]), kept = M.evaluate(two, [{ type: 'mirror', use_axis: [false, false, true] }], { weld: false });
  assert.strictEqual(kept.pos.length / 3, 32, 'touching copies were welded');
});
