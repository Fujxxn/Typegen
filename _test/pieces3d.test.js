// TGPieces (pieces3d.js): a picture split into its parts; strokes grouped where the brush joins them; pieces merged.
// Run: node --test _test/pieces3d.test.js
const test = require('node:test'), assert = require('node:assert');
const P = require('../pieces3d.js');

const blank = (w, h) => new Uint8ClampedArray(w * h);
const rect = (a, w, x0, y0, x1, y1, v = 255) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] = Math.max(a[y * w + x], v); return a; };
const union = (w, h, ...as) => { const o = blank(w, h); for (const a of as) for (let i = 0; i < o.length; i++) o[i] = Math.max(o[i], a[i]); return o; };

test('parts: two separate squares give two pieces in reading order (side by side: left first)', () => {
  const w = 40, h = 20, a = blank(w, h);
  rect(a, w, 25, 4, 36, 15); rect(a, w, 2, 5, 10, 14);
  const ps = P.parts(a, w, h);
  assert.deepStrictEqual(ps.map(p => p.id), ['p0', 'p1']);
  assert.strictEqual(ps[0].box[0], 2);
  assert.strictEqual(ps[1].box[0], 25);
  const b = blank(w, 40); rect(b, w, 20, 2, 30, 8); rect(b, w, 2, 22, 10, 30);      // (one above the other: top first)
  assert.deepStrictEqual(P.parts(b, w, 40).map(p => p.box[0]), [20, 2]);
  assert.strictEqual(ps[0].mask.length, (ps[0].box[2] - ps[0].box[0]) * (ps[0].box[3] - ps[0].box[1]));
});

test('parts: a soft edge pixel joins its square', () => {
  const w = 20, h = 20, a = blank(w, h);
  rect(a, w, 4, 4, 10, 10); a[4 * w + 10] = 10;
  const ps = P.parts(a, w, h);
  assert.strictEqual(ps.length, 1);
  assert.strictEqual(ps[0].box[2], 11);
});

test('parts: a speck under min is dropped', () => {
  const w = 10, h = 10, a = blank(w, h);
  a[55] = 255;
  assert.deepStrictEqual(P.parts(a, w, h), []);
});

const W = 60, H = 60;
const barA = () => rect(blank(W, H), W, 10, 27, 50, 33);
const barB = () => rect(blank(W, H), W, 27, 10, 33, 50);

test('group: two crossing plain strokes stay separate', () => {
  const a = barA(), b = barB(), full = union(W, H, a, b);
  const g = P.group({ alpha: full, w: W, h: H }, [{ id: 'a', alpha: a }, { id: 'b', alpha: b }]);
  assert.strictEqual(g.length, 2);
  assert.ok(g.every(x => x.mode === 'own'));
  const ga = g.find(x => x.ids[0] === 'a');
  assert.deepStrictEqual(ga.box, [10, 27, 50, 33]);
  assert.ok(ga.mask.every(v => v === 255));
});

test('group: a joining brush groups', () => {
  const a = barA(), b = barB(), full = union(W, H, a, b);
  rect(full, W, 33, 33, 39, 39);      // (a blob at the meeting point that neither stroke has alone)
  const g = P.group({ alpha: full, w: W, h: H }, [{ id: 'b', alpha: b }, { id: 'a', alpha: a }]);
  assert.strictEqual(g.length, 1);
  assert.strictEqual(g[0].mode, 'group');
  assert.deepStrictEqual(g[0].ids, ['a', 'b']);
});

test('group: merged ink groups', () => {
  const a = barA(), b = barB(), full = union(W, H, a, b);
  for (let y = 27; y < 33; y++) for (let x = 10; x < 24; x++) full[y * W + x] = 0;      // (part of the ink the strokes drew is gone in the whole)
  const g = P.group({ alpha: full, w: W, h: H }, [{ id: 'a', alpha: a }, { id: 'b', alpha: b }]);
  assert.strictEqual(g.length, 1);
  assert.strictEqual(g[0].mode, 'group');
});

test('merge: two pieces, one moved by +10 x and turned 90° about z', () => {
  const tri = () => ({ pos: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), nrm: new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]), idx: new Uint32Array([0, 1, 2]), uv: new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) });
      // (column-major: turned 90° about z, then moved +10 x)
  const m = new Float32Array([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 10, 0, 0, 1]), I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const out = P.merge([{ id: 'a', mesh: tri(), pivot: [0, 0, 0], m: I }, { id: 'b', mesh: tri(), pivot: [0, 0, 0], m }]);
  assert.strictEqual(out.pos.length, 18);
  assert.deepStrictEqual([...out.idx], [0, 1, 2, 3, 4, 5]);
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  assert.ok(near([...out.pos.slice(9, 12)], [10, 1, 0]), 'moved vertex at ' + [...out.pos.slice(9, 12)]);
  assert.ok(near([...out.nrm.slice(9, 12)], [0, 1, 0]), 'turned normal ' + [...out.nrm.slice(9, 12)]);
  assert.ok(near([...out.uv.slice(6, 12)], [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]), 'uv changed');
});

test('group: solos given in their own boxes match full-size solos', () => {
  const a = barA(), b = barB(), full = union(W, H, a, b);
  const boxed = (al, box) => { const bw = box[2] - box[0], bh = box[3] - box[1], m = new Uint8ClampedArray(bw * bh); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) m[y * bw + x] = al[(y + box[1]) * W + x + box[0]]; return m; };
  const g1 = P.group({ alpha: full, w: W, h: H }, [{ id: 'a', alpha: a }, { id: 'b', alpha: b }]);
  const g2 = P.group({ alpha: full, w: W, h: H }, [{ id: 'a', alpha: boxed(a, [8, 25, 52, 35]), box: [8, 25, 52, 35] }, { id: 'b', alpha: boxed(b, [25, 8, 35, 52]), box: [25, 8, 35, 52] }]);
  assert.deepStrictEqual(g2.map(x => [x.ids, x.mode, x.box]), g1.map(x => [x.ids, x.mode, x.box]));
  assert.deepStrictEqual(g2.map(x => [...x.mask]), g1.map(x => [...x.mask]));
});
