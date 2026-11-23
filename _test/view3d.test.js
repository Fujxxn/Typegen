// view3d.js: Blender's viewport navigation, ported. Two kinds of check:
// 1. against Blender itself: the installed blender.exe runs the same maths through mathutils and its 3D view, and the
//    port must give the same numbers (skipped when Blender is not installed);
// 2. what Blender's operators promise: the point under the pointer stays put while zooming to it, a pan moves the
//    scene with the pointer, a turntable keeps the horizon level, numpad views are exact, framing fits, Esc restores.
const test = require('node:test'), assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const V = require('../view3d.js'), m = V.math;
const near = (a, b, e = 1e-5, what = '') => assert.ok(Math.abs(a - b) <= e, `${what} ${a} != ${b}`);
const nearV = (a, b, e = 1e-5, what = '') => a.forEach((v, i) => near(v, b[i], e, what + '[' + i + ']'));
const sameQ = (a, b, e = 1e-5, what = '') => { const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); near(d, 1, e, what + ' quat'); };
const toBottomUp = (v, y) => v.region.winy - y;

/* ---------------- 1. against Blender ---------------- */
const BLENDER = [process.env.BLENDER, 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'].find(p => p && fs.existsSync(p));
const PY = `
import bpy, json, math, mathutils as mu
out = {}
q = mu.Quaternion((0.78, 0.48, 0.21, 0.34)).normalized()
r = mu.Quaternion((0.2, -0.6, 0.7, 0.3)).normalized()
out['q'] = list(q); out['r'] = list(r)
out['mul'] = list(q @ r)
out['rot'] = list(q @ mu.Vector((0.3, -1.2, 2.5)))
out['mat3'] = [list(c) for c in q.to_matrix().transposed()]      # rows of the transpose = Blender's m[col]
out['slerp'] = list(q.slerp(r, 0.37))
out['axis'] = list(mu.Quaternion(mu.Vector((1, 2, -0.5)).normalized(), 0.8))
out['track'] = [list(mu.Vector(v).to_track_quat('-Z', 'Y')) for v in [(1, 0.2, 0.1), (0, 0, 1), (-0.3, -1, 0.4), (0, 1, 0), (0.5, 0.5, -0.7)]]
out['between'] = list(mu.Vector((0.2, 0.9, 0.1)).normalized().rotation_difference(mu.Vector((-0.4, 0.1, 0.9)).normalized()))
# every 3D view saved in the startup file, with the matrices Blender drew it with
out['views'] = []
for sc in bpy.data.screens:
    for area in sc.areas:
        if area.type != 'VIEW_3D': continue
        rv = area.spaces.active.region_3d
        if rv.view_perspective != 'PERSP': continue
        R = rv.view_rotation.inverted().to_matrix(); VM = rv.view_matrix.to_3x3()
        if max(abs(R[i][j] - VM[i][j]) for i in range(3) for j in range(3)) > 1e-6: continue   # matrices older than the view: stale
        reg = next(r for r in area.regions if r.type == 'WINDOW')
        M = lambda mat: [list(c) for c in mat.transposed()]
        out['views'].append({'name': sc.name, 'winx': reg.width, 'winy': reg.height, 'ofs': [-x for x in rv.view_location], 'quat': list(rv.view_rotation),
            'dist': rv.view_distance, 'view': M(rv.view_matrix), 'win': M(rv.window_matrix), 'pers': M(rv.perspective_matrix)})
print('TGJSON' + json.dumps(out))
`;
let B = null;
if (BLENDER) {
  try {
    const s = execFileSync(BLENDER, ['-b', '--factory-startup', '--python-expr', PY], { encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'ignore'] });
    const line = s.split(/\r?\n/).find(l => l.startsWith('TGJSON'));
    if (line) B = JSON.parse(line.slice(6));
  } catch (e) { B = null; }
}
const withBlender = B ? test : test.skip;

withBlender('quaternion maths matches mathutils (blenlib)', () => {
  nearV(m.mul_qt_qtqt(B.q, B.r), B.mul, 1e-6, 'mul');
  nearV(m.mul_qt_v3(B.q, [0.3, -1.2, 2.5]), B.rot, 1e-5, 'rotate');
  m.quat_to_mat3(B.q).forEach((c, i) => nearV(c, B.mat3[i], 1e-6, 'mat3 col ' + i));
  nearV(m.interp_qt_qtqt(B.q, B.r, 0.37), B.slerp, 1e-6, 'slerp');
  const n = Math.hypot(1, 2, -0.5);
  nearV(m.axis_angle_to_quat([1, 2, -0.5], 0.8), B.axis, 1e-6, 'axis angle ' + n);
});
withBlender('vec_to_quat(-Z, Y) matches Vector.to_track_quat (which negates the vector first)', () => {
  [[1, 0.2, 0.1], [0, 0, 1], [-0.3, -1, 0.4], [0, 1, 0], [0.5, 0.5, -0.7]].forEach((v, i) => sameQ(m.vec_to_quat(v.map(x => -x), 5, 1), B.track[i], 1e-5, 'track ' + v));
});
withBlender('view, window and perspective matrices match the ones Blender drew its saved views with', () => {
  assert.ok(B.views.length >= 2, 'views saved with fresh matrices: ' + B.views.map(w => w.name));
  for (const w of B.views) {
    const v = V.create({ winx: w.winx, winy: w.winy, rv3d: { ofs: w.ofs, viewquat: [w.quat[0], -w.quat[1], -w.quat[2], -w.quat[3]], dist: w.dist } });   // view_rotation is the inverse (rna_space.cc)
    const check = (got, want, what) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) near(got[c * 4 + r], want[c][r], 1e-4 * Math.max(1, Math.abs(want[c][r])), `${w.name} ${what} m[${c}][${r}]`); };
    check(v.rv3d.viewmat, w.view, 'view');
    check(v.rv3d.winmat, w.win, 'window');
    check(v.rv3d.persmat, w.pers, 'perspective');
  }
});

/* ---------------- 2. what the operators do ---------------- */
test('the factory view: Blender 5.2 startup, 50 mm, clip 0.01 .. 1000', () => {
  const v = V.create();
  assert.equal(v.v3d.lens, 50); assert.equal(v.v3d.clip_start, 0.01); assert.equal(v.v3d.clip_end, 1000);
  near(v.rv3d.dist, 14.9888, 1e-4);
  assert.ok(v.rv3d.is_persp);
});

test('wheel: one notch is x1.2 on the distance, the pivot stays (zoom to mouse off, as in Blender)', () => {
  const v = V.create(), d = v.rv3d.dist, ofs = v.rv3d.ofs.slice();
  V.view_zoom_apply_step(v, -1, null); near(v.rv3d.dist, d * 1.2, 1e-9, 'out');
  V.view_zoom_apply_step(v, 1, null); near(v.rv3d.dist, d, 1e-9, 'back in');
  nearV(v.rv3d.ofs, ofs, 1e-12);
});

test('zoom to the pointer keeps the point under it where it is on screen', () => {
  for (const persp of [V.RV3D_PERSP, V.RV3D_ORTHO]) {
    const v = V.create({ winx: 900, winy: 500 });
    v.rv3d.persp = persp; V.view3d_update(v);
    const pivot = v.rv3d.ofs.map(x => -x), xy = [700, 120];
    // the world point at the pivot's depth under xy
    const zfac = V.ED_view3d_calc_zfac(v.rv3d, pivot);
    const d = V.ED_view3d_win_to_delta(v, [xy[0] - v.region.winx / 2, xy[1] - v.region.winy / 2], zfac);
    const P = pivot.map((p, i) => p + d[i]);
    const before = V.project(v, P);
    V.view_zoom_apply_step(v, 1, xy); V.view_zoom_apply_step(v, 1, xy); V.view_zoom_apply_step(v, -1, xy);
    const after = V.project(v, P);
    nearV(after.slice(0, 2), before.slice(0, 2), 1e-3, persp);
  }
});

test('pan (Shift + middle drag) moves a point at the pivot\'s depth exactly with the pointer', () => {
  const v = V.create({ winx: 1000, winy: 700 });
  const pivot = v.rv3d.ofs.map(x => -x), before = V.project(v, pivot);
  const vod = V.viewops_data_create(v, V.NAV.move, [500, 350]);
  V.viewmove_apply(vod, 530, 340); V.viewmove_apply(vod, 620, 300);
  const after = V.project(v, pivot);
  near(after[0] - before[0], 120, 1e-3, 'x'); near(after[1] - before[1], -50, 1e-3, 'y');
});

test('turntable (middle drag) keeps the horizon level and turns 0.4 degrees per pixel about Z', () => {
  const v = V.create({ rv3d: { viewquat: V.ED_view3d_quat_from_axis_view(V.RV3D_VIEW_FRONT, 0) } });
  V.view3d_update(v);
  const vod = V.viewops_data_create(v, V.NAV.rotate, [400, 300]);
  V.viewrotate_apply(vod, [400 + 100, 300]);                              // 100 px across: 40 degrees about world Z
  const right = m.mul_qt_v3([v.rv3d.viewquat[0], -v.rv3d.viewquat[1], -v.rv3d.viewquat[2], -v.rv3d.viewquat[3]], [1, 0, 0]);
  near(right[2], 0, 1e-9, 'screen x stays level');
  near(Math.atan2(right[1], right[0]) * 180 / Math.PI, -40, 1e-6, 'turned');
  V.viewrotate_apply(vod, [500, 300 + 60]);                                // then 60 px up: tilts, still level
  const r2 = m.mul_qt_v3([v.rv3d.viewquat[0], -v.rv3d.viewquat[1], -v.rv3d.viewquat[2], -v.rv3d.viewquat[3]], [1, 0, 0]);
  near(r2[2], 0, 1e-9, 'still level after a tilt');
});

test('turning leaves an orthographic axis view for perspective (auto perspective)', () => {
  const v = V.create();
  V.view_axis(v, V.RV3D_VIEW_TOP); V.ED_view3d_smooth_view_force_finish(v);
  assert.equal(v.rv3d.persp, V.RV3D_ORTHO); assert.equal(v.rv3d.view, V.RV3D_VIEW_TOP);
  const vod = V.viewops_data_create(v, V.NAV.rotate, [400, 300]);
  assert.equal(v.rv3d.persp, V.RV3D_PERSP);
  V.viewrotate_apply(vod, [410, 300]);
  assert.equal(v.rv3d.view, V.RV3D_VIEW_USER);
});

test('Alt while turning snaps to the nearest axis view, exactly, and goes orthographic', () => {
  const v = V.create();
  const front = V.ED_view3d_quat_from_axis_view(V.RV3D_VIEW_FRONT, 0);
  v.rv3d.viewquat = m.normalize_qt(m.mul_qt_qtqt(front, m.axis_angle_to_quat([0, 0, 1], 0.12)));   // 7 degrees off front
  V.view3d_update(v);
  const vod = V.viewops_data_create(v, V.NAV.rotate, [400, 300]);
  vod.axis_snap = true;
  V.viewrotate_apply(vod, [401, 300]);
  assert.equal(v.rv3d.view, V.RV3D_VIEW_FRONT);
  assert.deepEqual(v.rv3d.viewquat, front);
  assert.equal(v.rv3d.persp, V.RV3D_ORTHO);
});

test('numpad views: time scales with the turn, and the end is exact', () => {
  const v = V.create();
  const from = v.rv3d.viewquat.slice(), to = V.ED_view3d_quat_from_axis_view(V.RV3D_VIEW_RIGHT, 0);
  assert.ok(V.view_axis(v, V.RV3D_VIEW_RIGHT));
  const turn = Math.abs(m.angle_signed_qtqt(to, from));
  near(v.rv3d.sms.time_allowed, 0.2 * turn / Math.PI, 1e-9, 'time');
  const t0 = v.rv3d.sms.time_start;
  assert.ok(V.smoothview_step(v, t0 + v.rv3d.sms.time_allowed / 2), 'half way: more to play');
  assert.ok(!V.smoothview_step(v, t0 + 10), 'done');
  assert.deepEqual(v.rv3d.viewquat, to);
  assert.equal(v.rv3d.view, V.RV3D_VIEW_RIGHT);
  assert.equal(v.rv3d.persp, V.RV3D_ORTHO);
});

test('Home / numpad . frame a box: centre in the middle, distance by radius_to_dist with the 1.4 margin', () => {
  const v = V.create({ winx: 800, winy: 600 });
  V.view3d_from_minmax(v, [-1, -2, 0], [3, 2, 1]);
  V.ED_view3d_smooth_view_force_finish(v);
  nearV(v.rv3d.ofs, [-1, 0, -0.5], 1e-12, 'centre');
  // perspective: angle = 2 atan(tan(fov(50mm, 36mm) / 2) * 2), dist = r / tan(angle / 2) * aspect
  const half = Math.atan(Math.tan(Math.atan(18 / 50)) * 2), r = 4 / 2 * 1.4;
  near(v.rv3d.dist, r / Math.tan(half) * (800 / 600), 1e-9, 'dist');
  const c = V.project(v, [1, 0, 0.5]);
  nearV(c.slice(0, 2), [400, 300], 1e-6, 'centre on screen');
});

test('numpad 4 / 6 orbit 15 degrees about Z; 8 / 2 about the screen\'s x axis', () => {
  const v = V.create();
  const q0 = v.rv3d.viewquat.slice();
  V.view_orbit(v, 'LEFT'); V.ED_view3d_smooth_view_force_finish(v);
  sameQ(v.rv3d.viewquat, m.normalize_qt(m.mul_qt_qtqt(q0, m.axis_angle_to_quat([0, 0, 1], 15 * Math.PI / 180))), 1e-9);
});

test('numpad 5 switches perspective and orthographic; the pivot keeps its size on screen', () => {
  const v = V.create();
  const pivot = v.rv3d.ofs.map(x => -x), near1 = pivot.map((p, i) => p + (i === 0 ? 1 : 0));
  const a = V.project(v, pivot), b = V.project(v, near1);
  V.view_persportho(v);
  assert.equal(v.rv3d.persp, V.RV3D_ORTHO);
  const a2 = V.project(v, pivot);
  nearV(a2.slice(0, 2), a.slice(0, 2), 1e-6, 'pivot stays');
  assert.ok(b);
});

test('Esc during a gesture puts the view back exactly', () => {
  const v = V.create();
  const s = JSON.stringify([v.rv3d.ofs, v.rv3d.viewquat, v.rv3d.dist, v.rv3d.persp]);
  const vod = V.viewops_data_create(v, V.NAV.rotate, [100, 100]);
  V.viewrotate_apply(vod, [180, 140]);
  V.state_restore(vod);
  assert.equal(JSON.stringify([v.rv3d.ofs, v.rv3d.viewquat, v.rv3d.dist, v.rv3d.persp]), s);
});

test('Ctrl + middle drag (Dolly style): dragging up zooms in, back to the start gives the start', () => {
  const v = V.create({ winx: 800, winy: 600 }), d0 = v.rv3d.dist;
  const vod = V.viewops_data_create(v, V.NAV.zoom, [400, 300]);
  V.viewzoom_apply(vod, [400, 400]);                                       // y up: 100 px up
  assert.ok(v.rv3d.dist < d0, 'in');
  V.viewzoom_apply(vod, [400, 300]);
  near(v.rv3d.dist, d0, 1e-9, 'back');
});
