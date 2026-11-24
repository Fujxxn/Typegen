// TGPhotoMatch: a floor rectangle seen by a known camera is pinned; the solve must find that camera again,
// and the TGCam3D camera it hands to the 3D frame must put the rectangle's corners back on the pins.
const test = require('node:test'), assert = require('node:assert');
const PM = require('../photomatch.js'), CAM = require('../cam3d.js');

// a camera at height hgt, turned yaw about Z, looking down by tilt degrees, focal f px, picture w x h
function shoot({ hgt, yaw, tilt, f, w, h, W, D, off = [0, 0] }) {
  const d = Math.PI / 180, cy = Math.cos(yaw * d), sy = Math.sin(yaw * d), ct = Math.cos(tilt * d), st = Math.sin(tilt * d);
  const fwd = [ct * sy, ct * cy, -st], right = [cy, -sy, 0];
  const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  const eye = [-fwd[0] * 8 + off[0], -fwd[1] * 8 + off[1], hgt];
  const P = p => { const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], z = v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2];
    return [w / 2 + f * (v[0] * right[0] + v[1] * right[1]) / z, h / 2 - f * (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / z]; };
  return [[-W / 2, D / 2, 0], [W / 2, D / 2, 0], [W / 2, -D / 2, 0], [-W / 2, -D / 2, 0]].map(P);
}

const CASES = [
  { hgt: 1.6, yaw: 20, tilt: 25, f: 1400, w: 1600, h: 1200, W: 4, D: 3 },
  { hgt: 2.4, yaw: -35, tilt: 40, f: 900, w: 1200, h: 1600, W: 2, D: 2 },
  { hgt: 1.2, yaw: 50, tilt: 18, f: 2000, w: 3000, h: 2000, W: 1.2, D: 0.8 },
];

test('solve finds the camera that took the picture', () => {
  for (const c of CASES) {
    const corners = shoot(c);
    const r = PM.solve({ corners, w: c.w, h: c.h, W: c.W, D: c.D, lockD: false, autoF: true, fov: 50 });
    assert.ok(r, 'solved');
    assert.ok(r.err < 0.5, `fit error ${r.err}`);
    assert.ok(Math.abs(r.f / c.f - 1) < 0.02, `focal ${r.f} vs ${c.f}`);
    assert.ok(Math.abs(r.height - c.hgt) < 0.03 * c.hgt, `height ${r.height} vs ${c.hgt}`);
    assert.ok(Math.abs(r.D - c.D) < 0.03 * c.D, `depth ${r.D} vs ${c.D}`);
    const v = PM.view(r);
    assert.ok(Math.abs(v.tilt - c.tilt) < 1, `tilt ${v.tilt}`);
  }
});

test('the frame camera puts the rectangle back on the pins, in both picture shapes', () => {
  for (const c of CASES) {
    const corners = shoot(c);
    const r = PM.solve({ corners, w: c.w, h: c.h, W: c.W, D: c.D, lockD: true, autoF: true, fov: 50 });
    const cam = CAM.create({ ...PM.camera(r), w: c.w, h: c.h });
    r.corners.forEach((p, i) => {
      const s = CAM.toScreen(cam, p);
      assert.ok(s && Math.hypot(s[0] - corners[i][0], s[1] - corners[i][1]) < 1, `corner ${i}: ${s} vs ${corners[i]}`);
    });
    // the floor's origin lies inside the pinned quad, objects stand on z = 0
    const o = CAM.toScreen(cam, [0, 0, 0]);
    const cx = corners.reduce((a, p) => a + p[0], 0) / 4, cy = corners.reduce((a, p) => a + p[1], 0) / 4;
    assert.ok(Math.hypot(o[0] - cx, o[1] - cy) < Math.max(c.w, c.h) * 0.2);
    // a point above the floor is higher in the picture
    assert.ok(CAM.toScreen(cam, [0, 0, 1])[1] < o[1]);
  }
});

test('fixed focal, scale from camera height, lines', () => {
  const c = CASES[0], corners = shoot(c), fov = 2 * Math.atan(c.h / 2 / c.f) * 180 / Math.PI;
  const r = PM.solve({ corners, w: c.w, h: c.h, W: 1, D: c.D / c.W, lockD: true, autoF: false, fov, scaleBy: 'height', camHeight: c.hgt });
  assert.ok(Math.abs(r.f - c.f) < 1);
  assert.ok(Math.abs(r.W - c.W) < 0.05, `W from height ${r.W}`);
  const back = PM.cornersFromLines(PM.linesFromCorners(corners), c.w, c.h);
  back.forEach((p, i) => assert.ok(Math.hypot(p[0] - corners[i][0], p[1] - corners[i][1]) < 1e-6));
  const hz = PM.horizon(r);
  assert.ok(hz && hz[0][1] < Math.min(...corners.map(p => p[1])), 'horizon above the floor');
});

test('a shape no floor rectangle can make reports a large error', () => {
  const r = PM.solve({ corners: [[100, 100], [900, 120], [600, 300], [400, 900]], w: 1000, h: 1000, W: 4, D: 4, lockD: true, autoF: true, fov: 50 });
  assert.ok(!r || r.err > 2.5);
});
