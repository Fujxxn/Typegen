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

/* ----- Task 2: blades and thorns ----- */
const BL = { count: 1, length: 2.5, taper: 1.4, curve: 0.3, sweep: -Math.PI / 2, sweepAmt: 0.5, layers: 1 };
const TH = { spacing: 1.4, length: 0.8, taper: 1.2, hook: 0.2, jitter: 0.3 };
const valid = p => p.path.closed && p.path.nodes.length >= 3 && p.path.nodes.every(n => ['x', 'y', 'ix', 'iy', 'ox', 'oy'].every(k => Number.isFinite(n[k])));
const root = p => ({ x: p.profile.along[0], y: p.profile.along[1] }), tip = p => ({ x: p.profile.along[2], y: p.profile.along[3] });
const inside = (m, w, q) => m[Math.floor(q.y) * w + Math.floor(q.x)] > 127;
function nearestEdge(g, q) { let best = null, bd = Infinity; for (const e of g.edge) for (const p of e.pts) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; best = p; } } return best; }
test('blades are valid, rooted in the ink and deterministic', () => {
  const m = T(), g = S.skeleton(m, 140, 140), a = S.parts.blades(g, BL, S.rng(5)), b = S.parts.blades(g, BL, S.rng(5));
  assert.ok(a.length > 0 && a.every(valid));
  assert.deepEqual(a, b);
  assert.ok(a.every(p => p.kind === 'blade' && inside(m, 140, root(p))));
  assert.ok(a.some(p => !inside(m, 140, tip(p))), 'blades reach out of the letter');
});
test('blades lean with the sweep', () => {
  const g = S.skeleton(bar(120, 30), 140, 50), up = S.parts.blades(g, { ...BL, sweep: -Math.PI / 2, sweepAmt: 1 }, S.rng(1));
  assert.ok(up.length > 0);
  assert.ok(up.every(p => tip(p).y < root(p).y - 5));
});
test('thorns point outward', () => {
  const g = S.skeleton(bar(120, 30), 140, 50), t = S.parts.thorns(g, TH, S.rng(2));
  assert.ok(t.length > 4 && t.every(valid));
  const m = bar(120, 30), out = q => q.x < 0 || q.y < 0 || q.x >= 140 || q.y >= 50 || !inside(m, 140, q);
  for (const p of t) {      // (at a corner the nearest side's normal is the wrong yardstick: the tip and most of the thorn are out of the ink)
    const r = root(p), q = tip(p), at = k => ({ x: r.x + (q.x - r.x) * k, y: r.y + (q.y - r.y) * k });
    assert.ok(out(q) && out(at(0.6)), `${r.x},${r.y}`);
    if (p.profile.along[1] > 15 && p.profile.along[1] < 35 && r.x > 25 && r.x < 115) assert.fail('a thorn rooted in the middle of the bar');
    const e = nearestEdge(g, r);
    if (r.x > 25 && r.x < 115) assert.ok(((q.x - r.x) * e.nx + (q.y - r.y) * e.ny) / Math.hypot(q.x - r.x, q.y - r.y) > 0.5);      // along a straight side: with its normal
  }
});
test('thorns cover a ring evenly, counter included', () => {
  const g = S.skeleton(ring(60, 20), 160, 160), t = S.parts.thorns(g, TH, S.rng(3));
  for (const outer of [true, false]) {
    const angs = t.map(root).filter(r => (Math.hypot(r.x - 80, r.y - 80) > 60) === outer).map(r => Math.atan2(r.y - 80, r.x - 80)).sort((a, b) => a - b);
    assert.ok(angs.length > 6, 'thorns on the ' + (outer ? 'outside' : 'counter'));
    let gap = angs[0] + 2 * Math.PI - angs[angs.length - 1];
    for (let i = 1; i < angs.length; i++) gap = Math.max(gap, angs[i] - angs[i - 1]);
    assert.ok(gap < Math.PI / 3, String(gap));
  }
});

module.exports = { raster, empty, dot, bar, T, ring, barWithBumps };
