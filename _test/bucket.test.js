// TGBucket (bucket.js): the Paint bucket's pixel maths.   node --test _test/bucket.test.js
const test = require('node:test'), assert = require('node:assert'), B = require('../bucket.js');
// w x h pixels, f(x, y) -> [r, g, b, a]
const pic = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4); return d; };
const W = [255, 255, 255, 255], K = [0, 0, 0, 255];

test('contiguous stops at a line, not contiguous goes past it', () => {
  const d = pic(20, 10, x => (x === 10 ? K : W));
  const a = B.flood(d, 20, 10, 2, 2), b = B.flood(d, 20, 10, 2, 2, { contiguous: false });
  assert.equal(a.n, 100); assert.deepEqual(a.box, [0, 0, 10, 10]);
  assert.equal(b.n, 190); assert.ok(a.open);
});
test('fills round corners and holes, and knows a closed area', () => {
  const d = pic(30, 30, (x, y) => { const r = Math.hypot(x - 15, y - 15); return r > 9 && r < 11 ? K : W; });
  const a = B.flood(d, 30, 30, 15, 15), o = B.flood(d, 30, 30, 0, 0);
  assert.ok(!a.open && o.open); assert.ok(Math.abs(a.n - Math.PI * 81) < 25);
  assert.ok(!o.mask[15 * 30 + 15] && o.mask[29 * 30 + 29]);
});
test('tolerance is how far a channel may be', () => {
  const d = pic(10, 1, x => [100 + x * 10, 100, 100, 255]);
  assert.equal(B.flood(d, 10, 1, 0, 0, { tol: 32 }).n, 4);
  assert.equal(B.flood(d, 10, 1, 0, 0, { tol: 0 }).n, 1);
});
test('clear pixels are one colour whatever is hidden in them', () => {
  const d = pic(10, 1, x => [x * 25, 0, 0, 0]);
  assert.equal(B.flood(d, 10, 1, 0, 0, { tol: 0 }).n, 10);
});
test('an anti-aliased edge keeps the line and loses the paper', () => {
  const g = 128, d = pic(9, 3, x => (x < 4 ? W : x === 4 ? [g, g, g, 255] : K));
  const r = B.flood(d, 9, 3, 0, 1), cov = B.cover(d, r, true);
  assert.ok(Math.abs(cov[9 + 4] - 128) < 4, 'half covered: ' + cov[9 + 4]); assert.equal(cov[9 + 5], 0);
  B.paint(d, cov, r.seed, [255, 0, 0]);
  assert.deepEqual([...d.slice(0, 4)], [255, 0, 0, 255]);
  const e = [...d.slice((9 + 4) * 4, (9 + 4) * 4 + 4)];
  assert.ok(Math.abs(e[0] - 128) < 4 && e[1] < 4 && e[2] < 4 && e[3] === 255, 'half red, half black: ' + e);
  assert.deepEqual([...d.slice((9 + 5) * 4, (9 + 5) * 4 + 4)], K);
  assert.equal(B.cover(d, B.flood(d, 9, 3, 0, 1), false)[9 + 4], 0);
});
test('a clear area under a soft line', () => {
  const d = pic(9, 1, x => (x < 4 ? [0, 0, 0, 0] : x === 4 ? [0, 0, 0, 128] : K));
  const r = B.flood(d, 9, 1, 0, 0), cov = B.cover(d, r, true);
  B.paint(d, cov, r.seed, [0, 0, 255]);
  const e = [...d.slice(16, 20)];
  assert.ok(e[3] > 250 && Math.abs(e[2] - 127) < 5 && e[0] === 0, 'line over blue: ' + e);
});
test('grow and rim', () => {
  const m = new Uint8Array(100); m[55] = 1;
  assert.equal(B.grow(m, 10, 10, 1).reduce((a, b) => a + b), 5);
  assert.equal(B.rim(m, 10, 10, 10).length, 4);
});
