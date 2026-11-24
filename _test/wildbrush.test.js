// The Wildstyle brush (wildstyle.js's brush nodes, plugged into the engine like geonodes.js): a drawn stroke becomes
// shards and a block, the preset draws, locked engines only gain the new node types. Run: node --test _test/wildbrush.test.js
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const win = {};
const ctx = vm.createContext({ window: win, console, performance, Math, Set, Map, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Int16Array, Uint32Array });
for (const f of ['outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'snap-brain-data.js', 'helpers.js', 'brushes.js', 'geonodes.js', 'wildstyle.js', 'locks.js']) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: f });
}
const BR = win.Locks.live(), W = win.TGWild;
const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const poly = c => c.map(s => [s[1], s[2]]);
const zig = () => ({ pts: [[0, 3], [1.5, 0.5], [3, 2.6], [4.6, 0.2]], pr: [1, 1, 1, 1] });      // an N, three bars
const graph = steps => {
  const nodes = [{ id: 's', type: 'stroke', params: {} }, ...steps.map((t, i) => ({ id: 'n' + i, type: typeof t === 'string' ? t : t[0], params: typeof t === 'string' ? {} : t[1] })), { id: 'o', type: 'output', params: {} }];
  return { id: 'g', name: 'g', nodes, links: nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id })) };
};

test('the live engine has the nodes and the Add menu lists them', () => {
  assert.ok(BR.NODE_DEFS.wildShards && BR.NODE_DEFS.wildBlock);
  assert.ok(BR.NODE_MENU.some(r => r[1].includes('wildShards')) && BR.NODE_MENU.some(r => r[1].includes('wildBlock')));
});

test('Wildstyle shards: one ink shard per straight run, seeded', () => {
  const r = BR.run(graph([['wildShards', { barbs: 0, part: 0 }]]), [zig()], 0.5, 7);
  const big = r.contours.map(poly).filter(P => area(P) > 0.05);
  assert.strictEqual(big.length, 3, 'shards: ' + big.length);
  assert.ok(r.contours.every(c => area(poly(c)) > 0), 'every piece is ink (clockwise)');
  assert.deepStrictEqual(BR.run(graph([['wildShards', { barbs: 0, part: 0 }]]), [zig()], 0.5, 7), r);
  assert.notDeepStrictEqual(BR.run(graph([['wildShards', { barbs: 0, part: 0 }]]), [zig()], 0.5, 8).contours, r.contours);
});

test('Wildstyle block: outlined is thin lines only, solid covers the sweep; shards stay on top', () => {
  const sh = BR.run(graph(['wildShards']), [zig()], 0.5, 7).contours.length;
  const out = BR.run(graph(['wildShards', ['wildBlock', { faces: 'outlined', hatch: 0 }]]), [zig()], 0.5, 7);
  const sol = BR.run(graph(['wildShards', ['wildBlock', { faces: 'solid', hatch: 0 }]]), [zig()], 0.5, 7);
  assert.ok(out.contours.length > sh && sol.contours.length > sh);
  const lineW = 0.1 * 0.5, extra = out.contours.slice(0, out.contours.length - sh).map(poly);
  assert.ok(extra.every(P => Math.abs(area(P)) < 2 * lineW * 2.5), 'outlined block pieces are thin bars');
  const sum = cs => cs.reduce((a, c) => a + Math.abs(area(poly(c))), 0);
  assert.ok(sum(sol.contours) > sum(out.contours), 'solid faces cover more than lines');
  assert.deepStrictEqual(out.contours.slice(-sh), BR.run(graph(['wildShards']), [zig()], 0.5, 7).contours);      // (the shards last: drawn over the block)
});

test('the Wildstyle preset draws a stroke', () => {
  const b = W.BRUSHES.find(x => x.id === 'wildstyle');
  const r = BR.run(b, [{ pts: [[0, 3], [0.4, 2], [0.9, 1.1], [1.5, 0.5], [2.2, 1.4], [3, 2.6], [3.8, 1.3], [4.6, 0.2]], pr: Array(8).fill(1) }], 0.5, 3);
  assert.ok(r.contours.length > 6);
});

test('install only adds: an engine that already has a type keeps its own', () => {
  const e = win.TGBrush(win.TGHelpers()), mine = { name: 'mine', in: 'path', out: 'shape', fn: () => ({ contours: [], blobs: [] }) };
  e.NODE_DEFS.wildShards = mine;
  W.install(e);
  assert.strictEqual(e.NODE_DEFS.wildShards, mine);
  assert.strictEqual(e.NODE_DEFS.wildBlock, W.NODE_DEFS.wildBlock);
});

test('with a pen the shard follows the pressure: wide where pressed, thin where light', () => {
  const pts = Array.from({ length: 11 }, (_, i) => [i * 0.5, 2]), pr = pts.map((_, i) => (i < 5 ? 2 : 0.5));
  const r = BR.run(graph([['wildShards', { barbs: 0 }]]), [{ pts, pr }], 0.5, 7);
  const P = poly(r.contours[0]), across = x => { const ys = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) ys.push(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])); } return Math.max(...ys) - Math.min(...ys); };
  assert.ok(across(1) > across(4) * 3, 'pressed ' + across(1) + ' vs light ' + across(4));
  const even = BR.run(graph([['wildShards', { barbs: 0 }]]), [{ pts, pr: pts.map(() => 1) }], 0.5, 7);      // a mouse: the measured wedge
  assert.ok(even.contours.length === 1 && poly(even.contours[0]).length > 30);
});

test('parting lines: a later shard parts from an earlier one with a white line, only where it lies on it', () => {
  const cross = { pts: [[0, 0], [4, 4], [0, 4.2]], pr: [1, 1, 1] };      // two runs, the second crossing back over the first
  const r = BR.run(graph([['wildShards', { barbs: 0, part: 0.3 }]]), [cross], 0.5, 7), holes = r.contours.filter(c => area(poly(c)) < 0);
  assert.ok(holes.length >= 1 && holes.every(c => c.part), 'parting holes, tagged');
  const none = BR.run(graph([['wildShards', { barbs: 0, part: 0 }]]), [cross], 0.5, 7);
  assert.ok(none.contours.every(c => area(poly(c)) > 0));
  const blk = BR.run(graph([['wildShards', { barbs: 0, part: 0.3 }], ['wildBlock', { hatch: 0 }]]), [cross], 0.5, 7), blk0 = BR.run(graph([['wildShards', { barbs: 0, part: 0 }], ['wildBlock', { hatch: 0 }]]), [cross], 0.5, 7);
  assert.strictEqual(blk.contours.length - r.contours.length, blk0.contours.length - none.contours.length, 'the block ignores parting pieces');
});
