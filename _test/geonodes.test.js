// geonodes.js: Blender's geometry nodes as brush nodes, plugged into the engine. Run: node --test _test/geonodes.test.js
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const win = {};
const ctx = vm.createContext({ window: win, console, performance, Math, Set, Map, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Int16Array, Uint32Array });
for (const f of ['outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'snap-brain-data.js', 'helpers.js', 'brushes.js', 'geonodes.js', 'locks.js']) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: f });
}
const plain = v => JSON.parse(JSON.stringify(v));
const BR = win.Locks.live(), GEO = win.TGGeoNodes;
const bare = () => win.TGBrush(win.TGHelpers());           // an engine with nothing plugged in

const sample = () => {                                      // a hump and a straight leg, like the node editor's thumbnail
  const pts = [], pr = [];
  for (let i = 0; i <= 30; i++) { const t = i / 30; pts.push([0.4 + 3.2 * t, 3 - 2.1 * Math.sin(Math.PI * t)]); pr.push(1); }
  for (let i = 1; i <= 16; i++) { const t = i / 16; pts.push([3.6 + 1.9 * t, 3 - 2.3 * t]); pr.push(1); }
  return { pts, pr };
};
const graph = steps => {
  const nodes = [{ id: 's', type: 'stroke', params: {} }, ...steps.map((t, i) => ({ id: 'n' + i, type: typeof t === 'string' ? t : t[0], params: typeof t === 'string' ? {} : t[1] })), { id: 'o', type: 'output', params: {} }];
  return { id: 'g', name: 'g', nodes, links: nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id })) };
};
const lineOut = (steps, input) => BR.run(graph(steps), input || [sample()], 0.5, 7, 'n' + (steps.length - 1)).paths;
const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const poly = c => c.filter(s => s[0] === 'M' || s[0] === 'L').map(s => [s[1], s[2]]);
const finite = v => JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isFinite(x) ? (() => { throw new Error('not finite: ' + k); })() : x));

test('every geometry node is in the live engine and its Add menu, none replaces an engine node', () => {
  const e = bare(), own = Object.keys(e.NODE_DEFS);
  GEO.install(e);
  for (const k of own) assert.notStrictEqual(e.NODE_DEFS[k], GEO.DEFS[k]);
  const menu = BR.NODE_MENU.flatMap(r => r[1]);
  for (const k in GEO.DEFS) { assert.ok(BR.NODE_DEFS[k], k); assert.ok(menu.includes(k), k + ' in the menu'); assert.match(GEO.DEFS[k].hint, /\(Blender: /); }
  assert.strictEqual(Object.keys(GEO.DEFS).length, 35);
  GEO.install(BR);                                           // twice is the same as once
  assert.strictEqual(BR.NODE_MENU.flatMap(r => r[1]).filter(t => t === 'geoEven').length, 1);
});

test('every node runs on a stroke and on lone points, with finite numbers', () => {
  for (const k in GEO.DEFS) {
    const d = GEO.DEFS[k];
    const steps = d.in === 'shape' ? ['round', k] : d.out === 'shape' ? [k] : [k, 'round'];
    for (const inp of [[sample()], [{ pts: [[1, 1]], pr: [1], dir: [1, 0] }, { pts: [[3, 2]], pr: [1], dir: [0, 1] }, { pts: [[2, 4]], pr: [1], dir: [1, 0] }]]) {
      const r = BR.run(graph(steps), inp, 0.5, 7);
      assert.doesNotThrow(() => finite(r), k);
    }
    const r = BR.run(graph(steps), [sample()], 0.5, 7);
    assert.ok(r.contours.length + r.blobs.length > 0, k + ' draws something');
  }
});

test('line nodes do what their names say', () => {
  const ev = lineOut([['geoEven', { by: 'number', number: 10 }]]);
  assert.strictEqual(ev[0].pts.length, 10);
  const fl = lineOut(['geoFlip']);
  assert.deepStrictEqual(plain(fl[0].pts[0]), plain(sample().pts[sample().pts.length - 1]));
  const cl = lineOut(['geoClose'])[0];
  assert.deepStrictEqual(plain(cl.pts[0]), plain(cl.pts[cl.pts.length - 1]));
  const st = lineOut(['geoStraight'])[0], a = st.pts[0], b = st.pts[st.pts.length - 1], mid = st.pts[Math.floor(st.pts.length / 2)];
  assert.ok(Math.abs((b[0] - a[0]) * (mid[1] - a[1]) - (b[1] - a[1]) * (mid[0] - a[0])) < 1e-9, 'straight');
  assert.strictEqual(lineOut([['geoCopies', { count: 4 }]]).length, 5);
  assert.strictEqual(lineOut([['geoMirror', { keep: 'both' }]]).length, 2);
  const two = [sample(), { pts: sample().pts.map(c => [c[0], c[1] + 2]), pr: sample().pr }];
  const btw = lineOut([['geoBetween', { count: 3 }]], two);
  assert.strictEqual(btw.length, 5);
  assert.ok(Math.abs(btw[3].pts[0][1] - (two[0].pts[0][1] + 1)) < 1e-9, 'the middle one is half way');
  assert.strictEqual(lineOut([['geoDots', { number: 7 }]]).length, 7);
  const th = lineOut([['geoThick', { start: 1, middle: 1, end: 0 }]])[0];
  assert.ok(th.pr[0] > 0.99 && th.pr[th.pr.length - 1] < 1e-9);
  const sq = { pts: [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], pr: [1, 1, 1, 1, 1] };
  const rc = lineOut([['geoRound', { radius: 1, bend: 0 }]], [sq])[0];
  assert.ok(rc.pts.length > sq.pts.length && !rc.pts.some(c => (c[0] === 4 && c[1] === 0)), 'the corner is cut round');
  const dots = lineOut([['geoSprinkle', { gap: 1, most: 500 }]], [sq]);
  assert.ok(dots.length > 10 && dots.every(q => q.pts[0][0] > 0 && q.pts[0][0] < 4 && q.pts[0][1] > 0 && q.pts[0][1] < 4));
  for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) assert.ok(Math.hypot(dots[i].pts[0][0] - dots[j].pts[0][0], dots[i].pts[0][1] - dots[j].pts[0][1]) >= 0.5 - 1e-9);
  assert.deepStrictEqual(plain(lineOut([['geoSprinkle', {}]], [sq])), plain(lineOut([['geoSprinkle', {}]], [sq])), 'same stroke, same dots');
});

test('Fill inside: a loop inside a loop is a hole of its own piece; Block shadow covers the swept area', () => {
  const ring = (r, n = 48) => { const pts = []; for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; pts.push([5 + r * Math.cos(a), 5 + r * Math.sin(a)]); } return { pts, pr: pts.map(() => 1) }; };
  const r = BR.run(graph(['geoFill']), [ring(4), ring(2)], 0.5, 7);
  const as = r.contours.map(c => area(poly(c))).sort((a, b) => a - b);
  assert.ok(as[0] < 0 && as[1] > 0, 'inner anticlockwise, outer clockwise');
  const sqC = { contours: [[['M', 0, 0], ['L', 2, 0], ['L', 2, 2], ['L', 0, 2]]], blobs: [], caps: [], holes: [], rims: [] };
  const blk = BR.NODE_DEFS.geoBlock.fn(sqC, { depth: 2, angle: 0 }, 1, 1);
  const xs = blk.contours.flatMap(c => poly(c).map(p => p[0]));
  assert.strictEqual(Math.max(...xs), 4);
  assert.ok(blk.contours.every(c => area(poly(c)) >= 0), 'all ink, clockwise');
});

test('installing changes nothing an engine already draws (a preset brush, number for number)', () => {
  const e = bare(), before = plain(e.run(e.defaultBrushes()[0], [sample()], 0.5, 7));
  GEO.install(e);
  assert.deepStrictEqual(plain(e.run(e.defaultBrushes()[0], [sample()], 0.5, 7)), before);
  const kept = e.sanitizeBrush(graph(['geoEven', 'round']));
  assert.ok(kept && kept.nodes.some(n => n.type === 'geoEven'), 'a saved brush keeps its geometry nodes');
});
