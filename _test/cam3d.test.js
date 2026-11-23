// cam3d.js: the 3D frame's camera. Matrices against the installed Blender's saved 3D views (skipped without Blender), then how each control behaves. node --test _test/cam3d.test.js
const test = require('node:test'), assert = require('node:assert');
const fs = require('node:fs'), { execFileSync } = require('node:child_process');
const C = require('../cam3d.js'), q = C.math;
const near = (a, b, e = 1e-6, what = '') => assert.ok(Math.abs(a - b) <= e, `${what} ${a} != ${b}`);
const nearV = (a, b, e, what = '') => a.forEach((v, i) => near(v, b[i], e, `${what}[${i}]`));
const sameRot = (a, b, e = 1e-9) => near(Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]), 1, e, 'rotation');
const looking = cam => q.qApply(q.qInv(cam.rot), [0, 0, -1]);
const upOf = cam => q.qApply(q.qInv(cam.rot), [0, 1, 0]);

const BLENDER = [process.env.BLENDER, 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'].find(p => p && fs.existsSync(p));
const PY = `
import bpy, json
out = []
for sc in bpy.data.screens:
    for area in sc.areas:
        if area.type != 'VIEW_3D': continue
        rv = area.spaces.active.region_3d
        if rv.view_perspective != 'PERSP': continue
        R = rv.view_rotation.inverted().to_matrix(); VM = rv.view_matrix.to_3x3()
        if max(abs(R[i][j] - VM[i][j]) for i in range(3) for j in range(3)) > 1e-6: continue
        reg = next(r for r in area.regions if r.type == 'WINDOW')
        M = lambda m: [list(c) for c in m.transposed()]
        out.append({'name': sc.name, 'w': reg.width, 'h': reg.height, 'loc': list(rv.view_location), 'rot': list(rv.view_rotation), 'dist': rv.view_distance,
                    'view': M(rv.view_matrix), 'win': M(rv.window_matrix), 'pers': M(rv.perspective_matrix)})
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

(B ? test : test.skip)('view, projection and combined matrices match the ones Blender drew its saved 3D views with', () => {
  assert.ok(B.length >= 2, 'views with fresh matrices: ' + B.map(v => v.name));
  for (const b of B) {
    const cam = C.create({ w: b.w, h: b.h, target: b.loc, rot: [-b.rot[1], -b.rot[2], -b.rot[3], b.rot[0]], dist: b.dist });
    const check = (got, want, what) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) near(got[c * 4 + r], want[c][r], 1e-4 * Math.max(1, Math.abs(want[c][r])), `${b.name} ${what} [${c}][${r}]`); };
    check(cam.view, b.view, 'view'); check(cam.proj, b.win, 'projection'); check(cam.viewProj, b.pers, 'combined');
  }
});

test('starts as Blender\'s factory 3D view: 50 mm, clip 0.01 .. 1000, distance 14.989, perspective', () => {
  const cam = C.create();
  assert.equal(cam.lens, 50); assert.equal(cam.near, 0.01); assert.equal(cam.far, 1000); assert.equal(cam.ortho, false);
  near(cam.dist, 14.9888, 1e-4);
});

test('wheel: x1.2 a notch, about the target (zoom to pointer off by default)', () => {
  const cam = C.create(), d = cam.dist, t = cam.target.slice();
  C.wheel(cam, -1); near(cam.dist, d * 1.2, 1e-12);
  C.wheel(cam, 1); near(cam.dist, d, 1e-12);
  assert.deepEqual(cam.target, t);
});

test('zoom to the pointer keeps the point under it still, perspective and orthographic', () => {
  for (const ortho of [false, true]) {
    const cam = C.create({ w: 900, h: 500, ortho, set: { zoomToPointer: true } });
    const at = [700, 380], P = C.math.mApply ? null : null;
    const d = C.screenToWorldDelta(cam, at[0] - 450, at[1] - 250, cam.dist), point = cam.target.map((v, i) => v + d[i]);
    const before = C.toScreen(cam, point);
    nearV(before.slice(0, 2), at, 1e-6, 'under the pointer');
    C.wheel(cam, 1, at); C.wheel(cam, 1, at); C.wheel(cam, -1, at);
    nearV(C.toScreen(cam, point).slice(0, 2), at, 1e-6, ortho ? 'ortho' : 'persp');
  }
});

test('pan: a point at the target\'s depth follows the pointer exactly', () => {
  for (const ortho of [false, true]) {
    const cam = C.create({ w: 1000, h: 700, ortho }), a = C.toScreen(cam, cam.target);
    const g = C.begin(cam, 'pan', 500, 350);
    C.drag(cam, g, 530, 360); C.drag(cam, g, 620, 400);
    const b = C.toScreen(cam, g.target0);
    near(b[0] - a[0], 120, 1e-6, 'x'); near(b[1] - a[1], 50, 1e-6, 'y');
  }
});

test('turntable: 0.4 degrees a pixel about Z, the horizon stays level', () => {
  const cam = C.create({ rot: C.axisRot('front') });
  const g = C.begin(cam, 'orbit', 400, 300);
  C.drag(cam, g, 500, 300);
  const r = q.qApply(q.qInv(cam.rot), [1, 0, 0]);
  near(r[2], 0, 1e-12, 'level');
  near(Math.atan2(r[1], r[0]) * 180 / Math.PI, -40, 1e-9, 'turn');
  C.drag(cam, g, 500, 240);
  near(q.qApply(q.qInv(cam.rot), [1, 0, 0])[2], 0, 1e-12, 'still level after tilting');
  near(Math.asin(looking(cam)[2]) * 180 / Math.PI, 24, 1e-9, 'dragging 60 px up tilts the view 24 degrees up');
});

test('axis views: front looks along +Y, right along -X, top down -Z with +Y up; Ctrl gives the opposite', () => {
  const dirs = { front: [0, 1, 0], back: [0, -1, 0], right: [-1, 0, 0], left: [1, 0, 0], top: [0, 0, -1], bottom: [0, 0, 1] };
  for (const name in dirs) { const cam = C.create({ rot: C.axisRot(name) }); nearV(looking(cam), dirs[name], 1e-12, name); }
  nearV(upOf(C.create({ rot: C.axisRot('top') })), [0, 1, 0], 1e-12, 'top up');
  nearV(upOf(C.create({ rot: C.axisRot('front') })), [0, 0, 1], 1e-12, 'front up');
});

test('numpad view: orthographic at once, a smooth move timed by the turn, the end exact', () => {
  const cam = C.create(), from = cam.rot.slice();
  assert.ok(C.viewAxis(cam, 'right'));
  assert.equal(cam.ortho, true);
  const a = cam.anim;
  near(a.secs, 0.2 * q.qAngle(C.axisRot('right'), from) / Math.PI, 1e-12, 'time');
  assert.ok(C.step(cam, a.start + a.secs / 2));
  assert.equal(cam.axis, null, 'no axis name while moving');
  assert.ok(!C.step(cam, a.start + 5));
  assert.deepEqual(cam.rot, C.axisRot('right')); assert.equal(cam.axis, 'right');
});

test('orbiting out of an orthographic axis view goes back to perspective', () => {
  const cam = C.create(); C.viewAxis(cam, 'top'); C.stopAnim(cam, true);
  const g = C.begin(cam, 'orbit', 400, 300);
  assert.equal(cam.ortho, false);
  C.drag(cam, g, 410, 300); assert.equal(cam.axis, null);
});

test('Alt while orbiting snaps within 15 degrees to the exact axis view and goes orthographic; letting go of Alt undoes the orthographic', () => {
  const cam = C.create({ rot: q.qUnit(q.qMul(C.axisRot('front'), q.qAxis([0, 0, 1], 0.12))) });
  const g = C.begin(cam, 'orbit', 400, 300);
  C.setSnap(cam, g, true);
  assert.equal(cam.axis, 'front'); sameRot(cam.rot, C.axisRot('front')); assert.equal(cam.ortho, true);
  C.setSnap(cam, g, false);
  assert.equal(cam.ortho, false); assert.equal(cam.axis, null);
  const far = C.create(); const g2 = C.begin(far, 'orbit', 0, 0); C.setSnap(far, g2, true);
  assert.equal(far.axis, null, 'nothing within 15 degrees: no snap');
});

test('Alt snap also catches the diagonals (26 directions), level with the horizon', () => {
  const diag = C.math.qLookAlong([-1, 1, -1], [0, 0, 1]);
  const cam = C.create({ rot: q.qUnit(q.qMul(q.qAxis([0.3, 1, 0], 0.1), diag)) });
  const g = C.begin(cam, 'orbit', 0, 0); C.setSnap(cam, g, true);
  nearV(looking(cam), [-1, 1, -1].map(v => v / Math.sqrt(3)), 1e-9, 'diagonal');
  assert.equal(cam.axis, null); assert.equal(cam.ortho, false);
});

test('Home / numpad . frame a box: its centre in the middle, distance = half the largest side x 1.4 over tan, x the window\'s aspect', () => {
  const cam = C.create({ w: 800, h: 600 });
  assert.ok(C.frameBox(cam, [-1, -2, 0], [3, 2, 1])); C.stopAnim(cam, true);
  nearV(cam.target, [1, 0, 0.5], 1e-12);
  near(cam.dist, 4 / 2 * 1.4 / (36 / 50) * (800 / 600), 1e-12);
  nearV(C.toScreen(cam, [1, 0, 0.5]).slice(0, 2), [400, 300], 1e-9);
});

test('numpad 4 / 6 / 8 / 2 turn 15 degrees; 9 turns to the opposite axis view', () => {
  const cam = C.create(), r0 = cam.rot.slice();
  C.orbitKey(cam, 'left'); C.stopAnim(cam, true);
  sameRot(cam.rot, q.qUnit(q.qMul(r0, q.qAxis([0, 0, 1], 15 * Math.PI / 180))));
  C.viewAxis(cam, 'front'); C.stopAnim(cam, true);
  C.orbitKey(cam, 'right', 180); C.stopAnim(cam, true);
  assert.equal(cam.axis, 'back'); assert.deepEqual(cam.rot, C.axisRot('back'));
  C.orbitKey(cam, 'up'); C.stopAnim(cam, true);
  assert.equal(cam.axis, null); assert.equal(cam.ortho, true, 'numpad turns keep orthographic');
});

test('numpad 5: the target keeps its place and its size on screen', () => {
  const cam = C.create(), a = C.toScreen(cam, cam.target), k = C.pxSize(cam, cam.dist);
  C.toggleOrtho(cam);
  nearV(C.toScreen(cam, cam.target).slice(0, 2), a.slice(0, 2), 1e-9); near(C.pxSize(cam, cam.dist), k, 1e-12);
});

test('Ctrl numpad pans 32 px across, 25 px up and down', () => {
  const cam = C.create({ w: 800, h: 600 }), a = C.toScreen(cam, [0, 0, 0]);
  C.panKey(cam, 'left'); const b = C.toScreen(cam, [0, 0, 0]); near(b[0] - a[0], 32, 1e-9); near(b[1] - a[1], 0, 1e-9);
  C.panKey(cam, 'up'); const c = C.toScreen(cam, [0, 0, 0]); near(c[1] - b[1], 25, 1e-9);
});

test('Ctrl + middle drag: up zooms in, back to the start is the start', () => {
  const cam = C.create({ w: 800, h: 600 }), d0 = cam.dist, g = C.begin(cam, 'zoom', 400, 300);
  C.drag(cam, g, 400, 200); assert.ok(cam.dist < d0);
  C.drag(cam, g, 400, 300); near(cam.dist, d0, 1e-12);
});

test('Esc during a gesture puts everything back', () => {
  const cam = C.create(), s = JSON.stringify([cam.target, cam.rot, cam.dist, cam.ortho]);
  const g = C.begin(cam, 'orbit', 100, 100); C.drag(cam, g, 180, 140); C.cancel(cam, g);
  assert.equal(JSON.stringify([cam.target, cam.rot, cam.dist, cam.ortho]), s);
});

test('orbit around the selection keeps the selection still on screen', () => {
  const cam = C.create({ set: { orbitAroundSelection: true } }), P = [2, 1, 0.5], a = C.toScreen(cam, P);
  const g = C.begin(cam, 'orbit', 400, 300, { selectionCentre: () => P });
  C.drag(cam, g, 470, 260);
  nearV(C.toScreen(cam, P).slice(0, 2), a.slice(0, 2), 1e-6);
});
