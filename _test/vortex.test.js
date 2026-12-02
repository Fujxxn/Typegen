// vortex.js: the chrome vortex's geometry (blades: crescent outlines extruded and bevelled, an inset rib, thorns; the
// neon sigil as tubes), seeded so a piece comes back the same. node --test _test/vortex.test.js
const test = require('node:test'), assert = require('node:assert');
global.TGMesh3D = require('../mesh3d.js');
const V = require('../vortex.js');

test('same seed same pieces, a new seed new ones', () => {
  const a = V.build({ seed: 7, count: 12 }), b = V.build({ seed: 7, count: 12 }), c = V.build({ seed: 8, count: 12 });
  assert.deepEqual(a.map(p => [p.key, p.pos, p.rot, p.scale, p.mat]), b.map(p => [p.key, p.pos, p.rot, p.scale, p.mat]));
  assert.notDeepEqual(a.map(p => p.pos), c.map(p => p.pos));
});

test('defaults are the study\'s', () => {
  assert.deepEqual(V.DEF, { seed: 7, count: 78, length: [3, 6.5], width: [0.28, 0.58], curl: [0.7, 1.5], thorns: [1, 4], rib: true, spread: [1.6, 4.8], height: [-2.2, 1.6], sigil: true });
  const c = V.clean({ count: 9999, seed: 'x', rib: 0, length: [9, 1] });
  assert.equal(c.count, 300); assert.equal(c.seed, 7); assert.equal(c.rib, false);
  assert.ok(c.length[0] <= c.length[1], 'a range keeps its order');
});

test('crescent is pointed at both ends, widest about a third along', () => {
  const pts = V.crescent(4, 0.5, 1.1, 0.3, 48), n = 48;
  const left = pts.slice(0, n + 1), right = pts.slice(n + 1).reverse();      // (left side root to tip, right side tip to root, ends shared)
  const width = i => Math.hypot(left[i][0] - (right[i - 1] || left[0])[0], left[i][1] - (right[i - 1] || left[0])[1]);
  assert.ok(width(1) < 0.25 && width(n - 1) < 0.08, 'pointed: ' + width(1).toFixed(3) + ', ' + width(n - 1).toFixed(3));
  let best = 0, at = 0;
  for (let i = 1; i < n; i++) if (width(i) > best) { best = width(i); at = i / n; }
  assert.ok(at > 0.2 && at < 0.5, 'widest at ' + at.toFixed(2));
});

test('count and keys: every blade has its rib, keys stable by index', () => {
  const p = V.build({ seed: 3, count: 78 }), keys = new Set(p.map(x => x.key));
  for (let i = 0; i < 78; i++) { assert.ok(keys.has('b' + i), 'b' + i); assert.ok(keys.has('b' + i + '.rib'), 'b' + i + '.rib'); }
  assert.ok(p.some(x => /^b\d+\.t\d+$/.test(x.key)), 'thorns');
  assert.ok(p.some(x => x.key.startsWith('sigil.')), 'the sigil');
  assert.ok(!V.build({ seed: 3, count: 5, sigil: false, rib: false }).some(x => x.key.startsWith('sigil.') || x.key.endsWith('.rib')));
  for (const x of p) assert.ok(['chrome', 'rib', 'neon'].includes(x.mat));
});

test('sigil tubes are closed rings', () => {
  const ring = V.build({ seed: 1, count: 1 }).find(x => x.key === 'sigil.ring0');
  assert.ok(ring, 'a ring');
  const edges = new Map(), I = ring.mesh.idx;
  for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[I[i], I[i + 1]], [I[i + 1], I[i + 2]], [I[i + 2], I[i]]]) { const k = Math.min(a, b) + ',' + Math.max(a, b); edges.set(k, (edges.get(k) || 0) + 1); }
  for (const [k, n] of edges) assert.equal(n, 2, 'edge ' + k + ' is used ' + n + ' times');
});

test('a blade is extruded as the study: half thickness 0.22 W each side plus its bevel', () => {
  const W = 0.4, m = V.bladeMesh(4, W, 1.0, 0.3), P = m.pos;
  let z0 = Infinity, z1 = -Infinity;
  for (let i = 2; i < P.length; i += 3) { z0 = Math.min(z0, P[i]); z1 = Math.max(z1, P[i]); }
  const want = 2 * (0.22 * W + 0.22 * W * 0.28);
  assert.ok(Math.abs((z1 - z0) - want) < want * 0.06, 'z extent ' + (z1 - z0).toFixed(4) + ' vs ' + want.toFixed(4));
});

/* ----- the other rules and blades (the Chrome studio's Make page) ----- */
test('rules and layers: clean keeps the rule, fills its layers, an unknown rule is the vortex', () => {
  assert.equal(V.clean({}).pattern, 'vortex');
  assert.equal(V.clean({ pattern: 'nope' }).pattern, 'vortex');
  for (const p of ['ring', 'wings', 'emblem']) {
    const c = V.clean({ pattern: p });
    assert.equal(c.pattern, p);
    assert.ok(Array.isArray(c.layers) && c.layers.length >= 1, p + ' has layers');
    for (const l of c.layers) assert.ok(V.SHAPES.includes(l.shape) && l.count >= 1 && /^(chrome|bright|dark|iris|gold|color|metal|neon)$/.test(l.mat), JSON.stringify(l));
  }
  assert.deepEqual(V.SHAPES, ['crescent', 'thorn', 'feather', 'hook', 'custom']);
});

test('the vortex rule builds as before', () => {
  const a = V.build({ seed: 7, count: 12 }).map(p => p.key), b = V.build({ seed: 7, count: 12, pattern: 'vortex' }).map(p => p.key);
  assert.deepEqual(a, b);
  assert.ok(a.includes('b0') && a.includes('b11.rib'));
});

test('a ring leaves its middle open', () => {
  const p = V.build({ pattern: 'ring', seed: 2 }), blades = p.filter(x => /^L\d+b\d+$/.test(x.key));
  assert.ok(blades.length >= 20, 'blades ' + blades.length);
  const R = V.clean({ pattern: 'ring' }).layers[0].radius;
  for (const b of blades) assert.ok(Math.hypot(b.pos[0], b.pos[1]) > R * 0.5, b.key + ' too near the middle');
});

test('wings are mirrored: each part on the right has its twin on the left, mesh and place', () => {
  const p = V.build({ pattern: 'wings', seed: 4 }), by = new Map(p.map(x => [x.key, x]));
  const right = p.filter(x => /^L\d+b\d+$/.test(x.key));
  assert.ok(right.length >= 6);
  for (const r of right) {
    const l = by.get(r.key + 'm');
    assert.ok(l, 'no twin for ' + r.key);
    assert.ok(Math.abs(l.pos[0] + r.pos[0]) < 1e-4 && Math.abs(l.pos[1] - r.pos[1]) < 1e-4, 'twin of ' + r.key + ' not mirrored in place');
    assert.ok(Math.abs(l.mesh.pos[0] + r.mesh.pos[0]) < 1e-5 && Math.abs(l.mesh.pos[1] - r.mesh.pos[1]) < 1e-5, 'twin mesh not mirrored');
  }
});

test('an emblem has a centre plate and its layers in their own materials', () => {
  const v = V.clean({ pattern: 'emblem', seed: 1 }), p = V.build(v);
  assert.ok(p.some(x => x.key === 'center'), 'no centre');
  v.layers.forEach((l, i) => {
    const parts = p.filter(x => x.key.startsWith('L' + i + 'b') && !x.key.includes('.'));
    assert.equal(parts.length, l.count, 'layer ' + i);
    for (const x of parts) assert.equal(x.mat, l.mat === 'color' || l.mat === 'metal' ? l.mat + ':' + l.color : l.mat);
  });
});

test('blades: each shape is a closed outline; a feather is serrated', () => {
  for (const s of ['crescent', 'thorn', 'feather', 'hook']) {
    const o = V.profile(s, 4, 0.6, 1, 0.3);
    assert.ok(o.length > 20, s + ' outline has ' + o.length + ' points');
    assert.ok(V.blade(s, 4, 0.6, 1, 0.3).idx.length > 30, s + ' makes a solid');
  }
  const f = V.profile('feather', 4, 0.6, 0.2, 0.3), ys = f.slice(0, 60).map(p => p[1]);
  let bumps = 0; for (let i = 1; i < ys.length - 1; i++) if (ys[i] > ys[i - 1] && ys[i] > ys[i + 1]) bumps++;
  assert.ok(bumps >= 4, 'feather edge bumps ' + bumps);
});

test('a blade of its own: the drawn outline, laid along x, as long as asked', () => {
  const ring = [[0, 0], [10, 2], [20, 0], [10, -6]];      // (a drawn shape, any size, any way round)
  const own = V.ownBlade([ring]);
  assert.ok(own && own.length === 1);
  const xs = own[0].map(p => p[0]);
  assert.ok(Math.abs(Math.min(...xs)) < 1e-6 && Math.abs(Math.max(...xs) - 1) < 1e-6, 'not 0..1 along x: ' + xs);
  const p = V.build({ pattern: 'ring', seed: 3, custom: own, layers: [{ shape: 'custom', count: 5, length: [2, 2], width: [0.5, 0.5], curl: [0, 0], radius: 2, mat: 'chrome' }] });
  const b = p.find(x => x.key === 'L0b0');
  let x0 = Infinity, x1 = -Infinity; for (let i = 0; i < b.mesh.pos.length; i += 3) { x0 = Math.min(x0, b.mesh.pos[i]); x1 = Math.max(x1, b.mesh.pos[i]); }
  assert.ok(Math.abs((x1 - x0) - 2) < 0.25, 'the own blade is ' + (x1 - x0) + ' long, not 2');
});

test('a spiral (vortex) of another blade: layers kept and built round the middle at many heights', () => {
  const v = V.clean({ pattern: 'vortex', layers: [{ shape: 'thorn', count: 30, length: [2, 4], radius: 3 }] });
  assert.equal(v.layers.length, 1);
  assert.equal(v.layers[0].shape, 'thorn');
  const parts = V.build(v), blades = parts.filter(p => /^L0b\d+$/.test(p.key));
  assert.equal(blades.length, 30);
  const zs = blades.map(p => p.pos[2]), rs = blades.map(p => Math.hypot(p.pos[0], p.pos[1]));
  assert.ok(Math.max(...zs) - Math.min(...zs) > 1.5, 'heights spread');
  assert.ok(Math.max(...rs) / Math.min(...rs) > 1.8, 'radii spread');
  assert.ok(parts.some(p => p.key.startsWith('sigil.')), 'the spiral keeps its sigil');
  assert.equal(V.clean({ pattern: 'vortex' }).layers, undefined, 'the plain vortex stays as it was');
});
