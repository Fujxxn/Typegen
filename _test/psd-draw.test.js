// TGPsdDraw (psd-draw.js): gradients and path parts (no canvas here; shapes are in the UI scene psd). node --test _test/psd-draw.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const D = require('../psd-draw.js');
const g = (o = {}) => ({ style: 'linear', angle: 0, scale: 1, stops: [{ at: 0, mid: 0.5, color: [0, 0, 0] }, { at: 1, mid: 0.5, color: [255, 255, 255] }], alpha: [], ...o });
const at = (px, w, x, y) => px[(y * w + x) * 4];

test('linear: along its angle, to the corners, reversed, scaled', () => {
  const W = 100, H = 50, a = D.gradientPx(g(), W, H);
  assert.ok(at(a, W, 0, 25) < 4 && Math.abs(at(a, W, 50, 25) - 128) < 4 && at(a, W, 99, 25) > 251);
  const up = D.gradientPx(g({ angle: 90 }), W, H);
  assert.ok(at(up, W, 50, 49) < 5 && at(up, W, 50, 0) > 250, 'angle 90 runs up');
  const r = D.gradientPx(g({ reverse: true }), W, H);
  assert.ok(at(r, W, 0, 25) > 251);
  const s = D.gradientPx(g({ scale: 0.5 }), W, H);
  assert.ok(at(s, W, 20, 25) === 0 && at(s, W, 80, 25) === 255);
});
test('radial, reflected, diamond and angle from the middle', () => {
  const W = 100, H = 100;
  for (const style of ['radial', 'reflected', 'diamond']) { const p = D.gradientPx(g({ style }), W, H); assert.ok(at(p, W, 50, 50) < 8 && at(p, W, 99, 50) > 245, style); }
  assert.ok(at(D.gradientPx(g({ style: 'reflected' }), W, H), W, 50, 0) < 8, 'reflected is the same along its line');
  const a = D.gradientPx(g({ style: 'angle' }), W, H);
  assert.ok(at(a, W, 90, 49) < 8 && Math.abs(at(a, W, 50, 5) - 64) < 6 && Math.abs(at(a, W, 5, 50) - 128) < 6, 'angle turns from the right, upwards');
});
test('stops out of order, midpoints, see-through stops', () => {
  const r = D.ramp(g({ stops: [{ at: 1, mid: 0.25, color: [200, 0, 0] }, { at: 0, mid: 0.5, color: [0, 0, 0] }], alpha: [{ at: 0, mid: 0.5, opacity: 1 }, { at: 1, mid: 0.5, opacity: 0 }] }));
  assert.ok(Math.abs(r[256 * 4] - 100) < 2, 'half way at the midpoint: ' + r[256 * 4]);
  assert.ok(Math.abs(r[512 * 4 + 3] - 128) < 2);
});
test('subpaths that follow on are one part', () => {
  const p = D.parts({ subpaths: [{ op: 'add', same: false }, { op: 'add', same: true }, { op: 'subtract', same: false }] });
  assert.deepStrictEqual(p.map(x => [x.op, x.subs.length]), [['add', 2], ['subtract', 1]]);
  assert.deepStrictEqual(D.boundsOf({ subpaths: [{ pts: [[-1, 0, 2, 3, 4, 5]] }] }), [-1, 0, 4, 5]);
});
