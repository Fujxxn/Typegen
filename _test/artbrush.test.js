// artbrush.js: a saved outline drawn along each stroke (the Shape along stroke node). Run: node --test _test/artbrush.test.js
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const win = {};
const ctx = vm.createContext({ window: win, console, performance, Math, Set, Map, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Uint32Array, Int16Array, Int8Array, Number, String, Boolean, Date, Error, RegExp, Symbol, Promise, parseInt, parseFloat, isFinite, isNaN, setTimeout, clearTimeout });
for (const f of ['outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'snap-brain-data.js', 'helpers.js', 'brushes.js', 'artbrush.js', 'locks.js']) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: f });
}
const ART = win.TGArtBrush, BR = win.Locks.live();
const square = [[[0, -0.5], [1, -0.5], [1, 0.5], [0, 0.5]]];
const boxOf = rings => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const r of rings) for (const [x, y] of r) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return b; };
const line = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

test('a unit square along a straight stroke 100 long, width 10: a 100 x 10 box', () => {
  const pts = line(20, t => [t * 100, 0]), out = ART.along(square, pts, pts.map(() => 10), { width: 1, mode: 'stretch', flip: 'no', taper: 0 });
  const b = boxOf(out);
  assert.ok(Math.abs(b[2] - b[0] - 100) <= 1 && Math.abs(b[3] - b[1] - 10) <= 1, 'box ' + b);
});

test('along a quarter circle: the shape ends where the arc ends', () => {
  const R = 50, pts = line(60, t => [R * Math.sin(t * Math.PI / 2), R - R * Math.cos(t * Math.PI / 2)]);
  const out = ART.along(square, pts, pts.map(() => 4), { width: 1, mode: 'stretch', flip: 'no', taper: 0 });
  const end = out[0].filter(([x, y]) => Math.hypot(x - R, y - R) < 4);
  assert.ok(end.length >= 2, 'nothing near the arc end: ' + JSON.stringify(out[0].slice(-5)));
});

test('repeat: a 3:1 shape on a 300 long stroke at width 10 gives 10 copies', () => {
  const long = [[[0, -1 / 6], [1, -1 / 6], [1, 1 / 6], [0, 1 / 6]]], pts = line(30, t => [t * 300, 0]);
  const out = ART.along(long, pts, pts.map(() => 10), { width: 1, mode: 'repeat', flip: 'no', taper: 0 });
  assert.strictEqual(out.length, 10);
});

test('the node draws the shape along a stroke, and installs once without replacing engine nodes', () => {
  const g = { id: 'g', name: 'g', nodes: [{ id: 's', type: 'stroke', params: {} }, { id: 'a', type: 'shapeAlong', params: { shape: square, width: 1 } }], links: [{ from: 's', to: 'a' }] };
  const r = BR.run(g, [{ pts: line(10, t => [t * 8, 2]), pr: line(10, () => 1) }], 0.5, 7, 'a');
  assert.ok(r.contours && r.contours.length === 1 && r.contours[0][0][0] === 'M', 'no outline: ' + JSON.stringify(r).slice(0, 200));
  const e = win.TGBrush(win.TGHelpers()), own = Object.keys(e.NODE_DEFS);
  ART.install(e); ART.install(e);
  for (const k of own) assert.notStrictEqual(e.NODE_DEFS[k], ART.DEFS[k]);
  assert.strictEqual(e.NODE_MENU.flatMap(r => r[1]).filter(t => t === 'shapeAlong').length, 1);
});

test('cleanShape keeps up to 4 rings of 400 points, numbers only', () => {
  const big = [Array.from({ length: 900 }, (_, i) => [i / 900, Math.sin(i)]), [[0, 0], [1, 0], [1, 'x']], [[0, 0]], ...Array(6).fill(square[0])];
  const c = ART.cleanShape(big);
  assert.ok(c.length <= 4 && c.every(r => r.length >= 3 && r.length <= 400 && r.every(p => p.length === 2 && p.every(Number.isFinite))), JSON.stringify(c.map(r => r.length)));
  assert.strictEqual(ART.cleanShape('nope'), null);
});

test('repeat with taper: no copy turns into a hole, and holes are only the shape own holes', () => {
  const ring = [[[0, -0.5], [1, -0.5], [1, 0.5], [0, 0.5]], [[0.4, -0.2], [0.6, -0.2], [0.6, 0.2], [0.4, 0.2]]];
  const pts = line(40, t => [t * 400, 0]);
  const out = win.TGArtBrush.DEFS.shapeAlong.fn([{ pts, pr: pts.map(() => 1) }], { shape: ring, width: 1, mode: 'repeat', flip: 'no', taper: 1 }, 10);
  const area = c => { const P = c.map(s => [s[1], s[2]]); let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const outer = out.contours.filter((_, i) => i % 2 === 0), holes = out.contours.filter((_, i) => i % 2 === 1);
  assert.ok(outer.length >= 10 && outer.every(c => area(c) > 0), 'an outer ring was drawn as a hole');
  assert.ok(holes.every(c => area(c) < 0), 'a hole was drawn as ink');
});

test('repeat on a long stroke: hundreds of copies stay quick (holes decided once, on the shape)', () => {
  const long = [[[0, -1 / 6], [1, -1 / 6], [1, 1 / 6], [0, 1 / 6]]], pts = line(200, t => [t * 3000, 0]);
  const t0 = Date.now(), out = win.TGArtBrush.DEFS.shapeAlong.fn([{ pts, pr: pts.map(() => 1) }], { shape: long, width: 1, mode: 'repeat', flip: 'no', taper: 0 }, 1);
  const ms = Date.now() - t0;
  assert.strictEqual(out.contours.length, 1000);
  assert.ok(ms < 400, 'took ' + ms + ' ms');
});

test('stretch along a long curve: points along the shape as close as the stroke has them', () => {
  const R = 5000, pts = line(200, t => [R * Math.sin(t * Math.PI / 2), R - R * Math.cos(t * Math.PI / 2)]), step = R * Math.PI / 2 / 200;
  const out = ART.along(square, pts, pts.map(() => 10), { width: 1, mode: 'stretch', flip: 'no', taper: 0 })[0];
  let most = 0; for (let i = 1; i < out.length; i++) most = Math.max(most, Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  assert.ok(most <= 2.5 * step, 'points ' + most.toFixed(1) + ' apart, the stroke ' + step.toFixed(1));
});

test('the Processor never offers Shape along stroke nor shows its outline as a number', () => {
  const src = fs.readFileSync(path.join(ROOT, 'processor.js'), 'utf8');
  assert.match(src, /const SKIP = new Set\([^)]*'shapeAlong'/);
  assert.match(src, /if \(d\.params\[key\]\.hidden\) continue;/);
  assert.match(fs.readFileSync(path.join(ROOT, 'app-console.js'), 'utf8'), /stkNew\(d\.type \|\| h\.card\.type, l\)/);
});
