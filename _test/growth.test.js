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

/* ----- Task 3: inner parts, holes, grow() and presets ----- */
// an S in 200 x 260: two bowls of mid radius 48, stroke 30
const sMask = () => raster(200, 260, (x, y) => {
  const up = Math.hypot(x - 100, y - 78), au = Math.atan2(y - 78, x - 100), lo = Math.hypot(x - 100, y - 174), al = Math.atan2(y - 174, x - 100);
  const inUp = Math.abs(up - 48) <= 15 && !(au > -Math.PI / 4 && au < Math.PI / 2);
  const inLo = Math.abs(lo - 48) <= 15 && !(al > 3 * Math.PI / 4 || al < -Math.PI / 2);
  return inUp || inLo;
});
const P = { x0: 0, y0: 0, ppu: 1 };
const polyOf = path => path.nodes.map(n => ({ x: n.x, y: n.y }));
const inPolyT = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
const touchesInkOrPart = (p, all, m) => { const [x, y] = p.grow.profile.along || p.grow.profile.line; return m[Math.floor(y) * 200 + Math.floor(x)] > 127 || all.some(q => q !== p && !q.cut && inPolyT(polyOf(q), x, y)); };
test('bone preset on an S grows bones, ribs, rim, thorns and holes', () => {
  const r = S.grow(sMask(), 200, 260, P, S.newGrowth('bone', 9)), kinds = new Set(r.paths.map(p => p.grow.kind));
  for (const k of ['bone', 'rib', 'rim', 'thorn', 'hole']) assert.ok(kinds.has(k), k);
  assert.ok(r.heightOps.length > 0 && r.reach > 0);
});
test('holes come last and are cuts', () => {
  const r = S.grow(sMask(), 200, 260, P, S.newGrowth('bone', 9)), i = r.paths.findIndex(p => p.cut);
  assert.ok(i > 0 && r.paths.slice(i).every(p => p.cut && p.grow.kind === 'hole'));
});
test('holes never cut a bone', () => {
  const r = S.grow(sMask(), 200, 260, P, S.newGrowth('bone', 9));
  const bones = r.paths.filter(p => p.grow.kind === 'bone').map(p => p.grow.profile);
  for (const h of r.paths.filter(p => p.cut)) {
    const [cx, cy] = h.grow.profile.along, hr = h.grow.profile.w / 2;
    for (const b of bones) { const [ax, ay, bx, by] = b.along, t = Math.max(0, Math.min(1, ((cx - ax) * (bx - ax) + (cy - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1))); assert.ok(Math.hypot(cx - ax - t * (bx - ax), cy - ay - t * (by - ay)) > hr + b.w / 2 - 0.5); }
  }
});
test('paths are in layer units', () => {
  const px = S.grow(bar(120, 30), 140, 50, P, S.newGrowth('gelBlades', 1)), u = S.grow(bar(120, 30), 140, 50, { x0: 10, y0: -5, ppu: 20 }, S.newGrowth('gelBlades', 1));
  assert.ok(px.paths.length > 0 && u.paths.length === px.paths.length);
  px.paths.forEach((p, i) => p.nodes.forEach((n, k) => { const m = u.paths[i].nodes[k]; assert.ok(Math.abs(m.x - (10 + n.x / 20)) < 1e-9 && Math.abs(m.oy - (-5 + n.oy / 20)) < 1e-9); }));
  assert.ok(Math.abs(u.paths[0].grow.profile.w - px.paths[0].grow.profile.w / 20) < 1e-9);
  assert.ok(Math.abs(u.reach - px.reach / 20) < 1e-9);
});
test('parts stay attached', () => {
  for (const pre of ['gelBlades', 'bone']) { const m = sMask(), r = S.grow(m, 200, 260, P, S.newGrowth(pre, 4)); assert.ok(r.paths.filter(p => !p.cut).every(p => touchesInkOrPart(p, r.paths, m)), pre); }
});
test('same seed same result, new seed different', () => {
  const a = S.grow(sMask(), 200, 260, P, S.newGrowth('bone', 9)), b = S.grow(sMask(), 200, 260, P, S.newGrowth('bone', 9)), c = S.grow(sMask(), 200, 260, P, S.newGrowth('bone', 10));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.paths, c.paths);
});
test('switching one part off leaves the others as they were', () => {
  const g1 = S.newGrowth('bone', 9), g2 = JSON.parse(JSON.stringify(g1)); g2.parts.ribs.on = false;
  const thorns = r => JSON.stringify(r.paths.filter(p => p.grow.kind === 'thorn'));
  assert.equal(thorns(S.grow(sMask(), 200, 260, P, g1)), thorns(S.grow(sMask(), 200, 260, P, g2)));
});
test('grow on empty mask returns no paths', () => {
  assert.deepEqual(S.grow(empty(40, 40), 40, 40, P, S.newGrowth('bone', 1)).paths, []);
});
test('outline: a ring traces to an outside loop and a counter, as smooth closed paths in units', () => {
  const ps = S.outline(ring(60, 20), 160, 160, { x0: 100, y0: 0, ppu: 10 });
  assert.equal(ps.length, 2);
  for (const p of ps) { assert.ok(p.closed && p.nodes.length >= 8 && p.nodes.length < 80, String(p.nodes.length)); assert.ok(p.nodes.every(n => n.x > 100 && n.x < 116)); }
  const r = ps.map(p => Math.max(...p.nodes.map(n => Math.hypot(n.x - 108, n.y - 8)))).sort((a, b) => a - b);
  assert.ok(Math.abs(r[0] - 5) < 0.3 && Math.abs(r[1] - 7) < 0.3, String(r));
});
test('bone preset on a ring (an O) grows real bones and ribs all round', () => {
  const r = S.grow(ring(60, 20), 160, 160, P, S.newGrowth('bone', 9));
  const bones = r.paths.filter(p => p.grow.kind === 'bone'), ribs = r.paths.filter(p => p.grow.kind === 'rib');
  assert.ok(bones.length >= 3, 'bones: ' + bones.length);
  assert.ok(bones.every(b => { const [ax, ay, bx, by] = b.grow.profile.along; return Math.hypot(bx - ax, by - ay) > 5; }), 'a bone of no length');
  assert.ok(ribs.length >= 1, 'ribs: ' + ribs.length);
});
test('presets name their material', () => {
  assert.equal(S.PRESET_MATERIAL.bone.type, 'bone'); assert.ok(S.PRESET_MATERIAL.bone.stipple.on);
  assert.equal(S.PRESET_MATERIAL.gelBlades.type, 'gel');
});

module.exports = { raster, empty, dot, bar, T, ring, barWithBumps, sMask };

test('a centre line of one pixel is no bone: nothing runs off to the corner', () => {
  const W = 200, a = new Uint8ClampedArray(W * W);
  for (const [cx, cy, r] of [[150, 150, 9], [120, 60, 6], [60, 140, 3]]) for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - cx, y - cy) < r) a[y * W + x] = 255;
  a[80 * W + 80] = 255;
  const r = S.grow(a, W, W, { x0: 0, y0: 0, ppu: 1 }, S.newGrowth('bone', 3));
  for (const p of r.paths) for (const n of p.nodes) assert.ok(n.x > 40 && n.y > 40, p.grow.kind + ' reaches ' + n.x.toFixed(1) + ', ' + n.y.toFixed(1));
});
