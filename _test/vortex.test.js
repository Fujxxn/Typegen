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
