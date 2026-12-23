// liveshape.js: live shape geometry, names, the dot, cleaning
const test = require('node:test'), assert = require('node:assert');
const L = require('../liveshape.js');
const B = { cx: 0, cy: 0, w: 1, h: 1 };
const area = c => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
const bounds = c => c.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]);

test('a square fills its box; fully round it is a circle', () => {
  const sq = L.contours(B, { n: 4, v: 0 });
  assert.ok(Math.abs(area(sq.outer) - 4) < 1e-6);
  assert.deepStrictEqual(bounds(sq.outer).map(v => +v.toFixed(6)), [-1, -1, 1, 1]);
  const ci = L.contours(B, { n: 4, v: -1 });
  assert.ok(Math.abs(area(ci.outer) - Math.PI) < 0.02, 'area ' + area(ci.outer));
  assert.strictEqual(L.name(B, { n: 4, v: -1 }), 'Circle');
  assert.strictEqual(L.name({ cx: 0, cy: 0, w: 2, h: 1 }, { n: 4, v: -1 }), 'Pill');
  assert.strictEqual(L.name({ cx: 0, cy: 0, w: 2, h: 1 }, { n: 4, v: -1.3 }), 'Oval');
});
test('stars, polygons, rings, banners, bubbles have names', () => {
  assert.strictEqual(L.name(B, { n: 5, v: 0.38 }), '5-point star');
  assert.strictEqual(L.name(B, { n: 6, v: 0 }), 'Hexagon');
  assert.strictEqual(L.name(B, { n: 12, v: 0.2 }), 'Badge burst');
  assert.strictEqual(L.name(B, { n: 4, v: -1.3, hole: 0.6 }), 'Ring');
  assert.strictEqual(L.name({ cx: 0, cy: 0, w: 3, h: 1 }, { n: 4, v: 0, notch: 0.4 }), 'Banner');
  assert.strictEqual(L.name(B, { n: 4, v: -0.5, tail: [-0.4, 1.6] }), 'Speech bubble');
});
test('a star is smaller than its polygon; a hole is an inner contour', () => {
  assert.ok(area(L.contours(B, { n: 5, v: 0.5 }).outer) < area(L.contours(B, { n: 5, v: 0 }).outer));
  const r = L.contours(B, { n: 4, v: -1.3, hole: 0.5 });
  assert.ok(r.inner && Math.abs(area(r.inner) - area(r.outer) * 0.25) < 1e-6);
});
test('a tail reaches its tip only when the tip is outside', () => {
  const out = L.contours(B, { tail: [0, 2] }).outer;
  assert.ok(out.some(p => Math.abs(p[0]) < 1e-9 && Math.abs(p[1] - 2) < 1e-9));
  const inside = L.contours(B, { tail: [0, 0.5] });
  assert.strictEqual(inside.outer, inside.body);
  assert.strictEqual(L.tailOutside(B, {}, [0, 2]), true);
  assert.strictEqual(L.tailOutside(B, {}, [0.2, 0.2]), false);
});
test('the dot sits on the top-right corner and moves in as the corners round', () => {
  const d = L.dot(B, { n: 4, v: 0 });
  assert.ok(Math.abs(d.at[0] - 1) < 1e-6 && Math.abs(d.at[1] + 1) < 1e-6);
  const r = L.dot(B, { n: 4, v: -1 });
  assert.ok(Math.abs(Math.hypot(...r.at) - 1) < 1e-3);
});
test('clean keeps values in range and drops junk', () => {
  assert.deepStrictEqual(L.clean({ n: 40, v: -9, hole: 2, notch: -1, tail: ['x', 1], edge: 'spiky', ea: 3, ec: 1 }), { n: 12, v: -1.3, hole: 0.92, notch: 0, tail: null, edge: 'none', ea: 1, ec: 3 });
  assert.deepStrictEqual(L.clean(null), { n: 4, v: 0, hole: 0, notch: 0, tail: null, edge: 'none', ea: 0.4, ec: 12 });
  assert.ok(/^M.*Z$/.test(L.svgPath(L.contours(B, {}))));
});
test('wavy, zigzag and scalloped edges: whole periods, in and out of the plain outline, named', () => {
  const plain = L.contours(B, { v: -1.3 }), r = p => Math.hypot(p[0], p[1]);
  for (const edge of ['wave', 'zigzag', 'scallop']) {
    const c = L.contours(B, { v: -1.3, edge, ea: 1, ec: 10 }).outer, rs = c.map(r);
    assert.ok(Math.max(...rs) > 1.1 && Math.min(...rs) < 0.9, edge + ' does not reach both ways: ' + Math.min(...rs) + '..' + Math.max(...rs));
    let crossings = 0; for (let i = 0; i < c.length; i++) if ((rs[i] - 1) * (rs[(i + 1) % c.length] - 1) < 0) crossings++;
    assert.ok(crossings >= 18 && crossings <= 22, edge + ' crosses the circle ' + crossings + ' times');
  }
  assert.strictEqual(L.contours(B, { v: -1.3, edge: 'wave', ea: 0 }).outer.length, plain.outer.length);
  assert.strictEqual(L.name(B, { v: -1.3, edge: 'scallop', ea: 0.5 }), 'Flower');
  assert.strictEqual(L.name(B, { v: -1.3, edge: 'zigzag', ea: 0.5 }), 'Seal');
  assert.strictEqual(L.name(B, { n: 6, edge: 'wave', ea: 0.5 }), 'Wavy hexagon');
  for (const [nm, st] of L.PRESETS) assert.ok(L.contours(B, st).outer.length > 8, nm);
});

test('a contour as few points with handles: near the outline, corners kept', () => {
  const cub = (a, b, t) => { const s = 1 - t; return [0, 1].map(k => s * s * s * a[2 + k] + 3 * s * s * t * a[4 + k] + 3 * s * t * t * b[k] + t * t * t * b[2 + k]); };
  const off = (p, c) => Math.min(...c.map((a, i) => { const b = c[(i + 1) % c.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }));
  const many = { Square: 4, Rounded: 8, Circle: 4, Hexagon: 6, Star: 10, Sparkle: 8, Burst: 24, Frame: 4, Banner: 6 };
  for (const box of [{ cx: 0, cy: 0, w: 100, h: 100 }, { cx: 5, cy: 9, w: 200, h: 60 }]) for (const [nm, st] of L.PRESETS) {
    const cs = L.contours(box, st), h = L.handles(cs.outer, cs.sharp);
    if (many[nm]) assert.strictEqual(h.length, many[nm], nm + ': ' + h.length + ' points');
    assert.ok(h.length < cs.outer.length / 3, nm + ': still ' + h.length + ' of ' + cs.outer.length);
    const back = h.flatMap((a, i) => Array.from({ length: 12 }, (q, k) => cub(a, h[(i + 1) % h.length], k / 12)));
    assert.ok(Math.max(...back.map(p => off(p, cs.outer))) < box.w / 200, nm + ' strays from the outline');
    assert.ok(Math.max(...cs.outer.map(p => off(p, back))) < box.w / 200, nm + ' leaves the outline');
  }
});
