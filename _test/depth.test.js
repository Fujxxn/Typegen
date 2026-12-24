// depth.js maths: normalise, edge-aware upsample, depth-band mask, 16-bit pack (no model)
const test = require('node:test'), assert = require('node:assert');
const D = require('../depth.js');
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

test('normalize: min to 0, max to 1; flat to 0.5', () => {
  const m = D.normalize([2, 4, 6, 8], 2, 2);
  assert.deepEqual([...m.data].map(v => +v.toFixed(6)), [0, 0.333333, 0.666667, 1]);
  assert.equal(m.w, 2); assert.equal(m.h, 2);
  assert.deepEqual([...D.normalize([5, 5], 2, 1).data], [0.5, 0.5]);
});

const stepMap = () => { const w = 8, h = 8, data = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 4; x < w; x++) data[y * w + x] = 1; return { w, h, data }; };
const guide = (W, H, edge) => { const data = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const v = edge && (i % W) >= W / 2 ? 255 : 0; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; } return { data, w: W, h: H }; };

test('upsample keeps a step edge where the picture has one', () => {
  const W = 64, H = 64;
  const sharp = D.upsample(stepMap(), guide(W, H, true), W, H), at = (m, x, y) => m.data[y * W + x];
  assert.equal(sharp.w, W); assert.equal(sharp.h, H);
  assert.ok(at(sharp, 30, 32) < 0.1, 'left of the edge ' + at(sharp, 30, 32));
  assert.ok(at(sharp, 34, 32) > 0.9, 'right of the edge ' + at(sharp, 34, 32));
  const soft = D.upsample(stepMap(), guide(W, H, false), W, H);      // a flat picture gives no edge to follow: plain smooth upsample
  assert.ok(at(soft, 30, 32) > 0.1 && at(soft, 34, 32) < 0.9, 'smooth without a guide edge ' + at(soft, 30, 32) + ' ' + at(soft, 34, 32));
});

test('upsample is fast on a phone photo', () => {
  const w = 518, h = 388, data = new Float32Array(w * h).map((_, i) => (i % w) / w);
  const g = guide(4000, 3000, true), t = process.cpuUsage();      // (the processor time it takes, not the clock: a busy machine failed it)
  const m = D.upsample({ w, h, data }, g, 4000, 3000);
  const u = process.cpuUsage(t), ms = Math.round((u.user + u.system) / 1000);
  assert.equal(m.data.length, 4000 * 3000);
  assert.ok(ms < 1500, ms + ' ms of processor time');
});

test('mask: a depth band, with feather', () => {
  const row = v => ({ w: v.length, h: 1, data: Float32Array.from(v) });
  assert.deepEqual([...D.mask(row([0, 0.25, 0.5, 0.75, 1]), { near: 1, far: 0.5, feather: 0 })], [0, 0, 255, 255, 255]);
  const nine = row([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]);
  const a = D.mask(nine, { near: 1, far: 0.5, feather: 0.25 });
  assert.equal(a[2], 0); assert.ok(Math.abs(a[3] - 128) <= 2, 'half way ' + a[3]); assert.equal(a[4], 255); assert.equal(a[8], 255);
  assert.deepEqual([...D.mask(row([0, 0.5, 1]), { near: 0.5, far: 1, feather: 0 })], [0, 255, 255], 'near and far either way round');
});

test('pack and png16 round trips', () => {
  const data = Float32Array.from({ length: 300 }, (_, i) => (i * 37 % 300) / 299), m = { w: 20, h: 15, data };
  const back = D.unpack(D.pack(m));
  assert.equal(back.w, 20); assert.equal(back.h, 15);
  assert.ok(back.data.every((v, i) => near(v, data[i], 1 / 65535)));
  const p = D.toPng16(m);
  assert.equal(p.rgba.length, 300 * 4);
  const back2 = D.fromPng16(p.rgba, p.w, p.h);
  assert.ok(back2.data.every((v, i) => near(v, data[i], 1 / 65535)));
});
