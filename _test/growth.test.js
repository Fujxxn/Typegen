// growth.js: skeleton graph and parts grown from a letter's mask
const test = require('node:test'), assert = require('node:assert');
const S = require('../growth.js');

/* ----- masks: alpha rasters (0 / 255) drawn from inside-tests ----- */
function raster(w, h, inside) {
  const a = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x + 0.5, y + 0.5)) a[y * w + x] = 255;
  return a;
}
const empty = (w, h) => new Uint8ClampedArray(w * h);
const dot = (w, h, r) => raster(w, h, (x, y) => Math.hypot(x - w / 2, y - h / 2) <= r);
// a horizontal bar len x thick, centred in a (len + 20) x (thick + 20) raster
const bar = (len, thick) => raster(len + 20, thick + 20, (x, y) => x >= 10 && x < 10 + len && y >= 10 && y < 10 + thick);
// a T in 140 x 140: top bar y 20..44, x 10..130; stem x 58..82, y 44..130. nudge: one pixel added on the stem's edge
const T = (o = {}) => {
  const a = raster(140, 140, (x, y) => (y >= 20 && y < 44 && x >= 10 && x < 130) || (x >= 58 && x < 82 && y >= 44 && y < 130));
  if (o.nudge) a[90 * 140 + 82] = 255;
  return a;
};
// a ring of mid radius r and thickness t, centred in 160 x 160
const ring = (r, t) => raster(160, 160, (x, y) => Math.abs(Math.hypot(x - 80, y - 80) - r) <= t / 2);
// a 140 x 30 bar in 160 x 60 with small bumps on its edge (noise that must not sprout branches)
const barWithBumps = () => raster(160, 60, (x, y) => (x >= 10 && x < 150 && y >= 15 && y < 45)
  || [30, 70, 110].some(cx => Math.hypot(x - cx, y - 14) <= 3) || [50, 90, 130].some(cx => Math.hypot(x - cx, y - 46) <= 3));

/* ----- Task 1: skeleton ----- */
test('distance field: zero outside, half the width at the middle of a bar', () => {
  const d = S.distanceField(bar(120, 30), 140, 50);
  assert.equal(d[0], 0);
  assert.ok(Math.abs(d[25 * 140 + 70] - 15) < 1.5, String(d[25 * 140 + 70]));
});
test('bar gives one branch, no joints', () => {
  const g = S.skeleton(bar(120, 30), 140, 50);
  assert.equal(g.branches.length, 1);
  assert.equal(g.joints.length, 0);
  const mid = g.branches[0].pts[g.branches[0].pts.length >> 1];
  assert.ok(Math.abs(mid.r - 15) < 2, String(mid.r));
});
test('T gives one joint and three branches', () => {
  const g = S.skeleton(T(), 140, 140);
  assert.equal(g.joints.length, 1);
  assert.equal(g.branches.length, 3);
});
test('ring gives one closed loop', () => {
  const g = S.skeleton(ring(60, 20), 160, 160);
  assert.equal(g.branches.length, 1);
  assert.ok(g.branches[0].loop);
  assert.equal(g.edge.filter(e => e.hole).length, 1);
  assert.equal(g.edge.filter(e => !e.hole).length, 1);
});
test('spurs shorter than the local radius are pruned', () => {
  const g = S.skeleton(barWithBumps(), 160, 60);
  assert.equal(g.branches.length, 1);
});
test('tiny and empty masks give an empty graph', () => {
  for (const m of [empty(50, 50), dot(50, 50, 1)]) assert.equal(S.skeleton(m, 50, 50).branches.length, 0);
});
test('stable under a one-pixel edit', () => {
  const a = S.skeleton(T(), 140, 140), b = S.skeleton(T({ nudge: 1 }), 140, 140);
  assert.equal(a.branches.length, b.branches.length);
  assert.equal(a.joints.length, b.joints.length);
});
test('edge normals point out of the ink', () => {
  const g = S.skeleton(bar(120, 30), 140, 50), outer = g.edge.find(e => !e.hole);
  for (const p of outer.pts.filter((_, i) => i % 7 === 0)) {
    const x = Math.round(p.x + 3 * p.nx), y = Math.round(p.y + 3 * p.ny);
    assert.ok(x < 0 || y < 0 || x >= 140 || y >= 50 || bar(120, 30)[y * 140 + x] === 0, `${p.x},${p.y}`);
  }
});

module.exports = { raster, empty, dot, bar, T, ring, barWithBumps };
