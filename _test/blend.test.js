// blend.js: the blend modes a canvas does not have. node --test _test/blend.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert');
const B = require('../blend.js'), FX = require('../layerfx.js');
const near = (a, b, m) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${m} ${a} vs ${b}`));

test('each mode by its formula', () => {
  const b = [0.2, 0.5, 0.8], s = [0.9, 0.3, 0.5], want = {
    'linear-burn': [0.1, 0, 0.3], 'linear-dodge': [1, 0.8, 1], 'linear-light': [1, 0.1, 0.8], 'vivid-light': [1, 1 - 0.5 / 0.6, 0.8], 'pin-light': [0.8, 0.5, 0.8], 'hard-mix': [1, 0, 1],
    subtract: [0, 0.2, 0.3], divide: [0.2 / 0.9, 1, 1], 'darker-color': b, 'lighter-color': s };
  for (const m in want) near(B.px(m, b, s), want[m], m);
  assert.ok(B.OWN.every(m => FX.BLENDS.includes(m) && B.NEAREST[m] && B.isOwn(m)) && !B.isOwn('multiply'));
  near(B.px('divide', [0, 0.5, 1], [0, 0, 1]), [0, 1, 1], 'divide by black');
});
test('white, black and grey change nothing where they should', () => {
  for (const [m, s] of [['linear-burn', 1], ['linear-dodge', 0], ['subtract', 0], ['divide', 1], ['vivid-light', 0.5], ['linear-light', 0.5]]) near(B.px(m, [0.1, 0.45, 0.9], [s, s, s]), [0.1, 0.45, 0.9], m);
});
test('Fill fades the colour in the eight modes, to nothing at 0', () => {
  for (const m of B.FILL8) near(B.px(m, [0.2, 0.5, 0.8], [0.9, 0.1, 0.4], 0), [0.2, 0.5, 0.8], m + ' at 0');
  near(B.px('linear-burn', [0.8, 0.8, 0.8], [0, 0.5, 1], 0.5), [0.3, 0.55, 0.8], 'linear burn'); near(B.px('hard-mix', [0.5, 0.6, 0.9], [0.5, 0.5, 0.5], 0.5), [0.5, 0.7, 1], 'hard mix');
  near(B.px('difference', [0.8, 0.8, 0.8], [1, 0.5, 0], 0.5), [0.3, 0.55, 0.8], 'difference');
});
test('pictures: see-through-ness kept, nothing under it: its own colour; half under it: halfway', () => {
  const src = Uint8ClampedArray.from([200, 100, 50, 255, 200, 100, 50, 128, 200, 100, 50, 255, 9, 9, 9, 0]), back = Uint8ClampedArray.from([100, 200, 255, 255, 100, 200, 255, 255, 100, 200, 255, 0, 1, 2, 3, 255]);
  B.top(src, back, 4, 1, 'linear-burn');
  assert.deepStrictEqual([...src], [45, 45, 50, 255, 45, 45, 50, 128, 200, 100, 50, 255, 9, 9, 9, 0]);
  const h = B.top(Uint8ClampedArray.from([200, 100, 50, 255]), Uint8ClampedArray.from([100, 200, 255, 128]), 1, 1, 'subtract');
  assert.ok(Math.abs(h[0] - 100) < 2 && Math.abs(h[1] - 100) < 2 && Math.abs(h[2] - 128) < 2, [...h].join());
  for (const m of B.OWN.filter(m => m !== 'dissolve')) { const r = B.top(Uint8ClampedArray.from([30, 160, 240, 255]), Uint8ClampedArray.from([90, 120, 250, 255]), 1, 1, m), w = B.px(m, [90, 120, 250].map(v => v / 255), [30, 160, 240].map(v => v / 255)); for (let i = 0; i < 3; i++) assert.ok(Math.abs(r[i] - w[i] * 255) <= 1, m); }
});
test('Dissolve: whole pixels, as many as it shows through, at the document’s own places', () => {
  const w = 200, mk = () => { const d = new Uint8ClampedArray(w * w * 4); for (let i = 3; i < d.length; i += 4) d[i] = 77; return d; }, a = B.top(mk(), null, w, w, 'dissolve'), on = a.filter((v, i) => i % 4 === 3 && v === 255).length;
  assert.ok(a.every((v, i) => i % 4 !== 3 || v === 0 || v === 255)); assert.ok(Math.abs(on / (w * w) - 77 / 255) < 0.01, on);
  const b = B.top(mk(), null, w, w, 'dissolve', 1, [1, 0, 0, 1, 10, 0]); let same = 0; for (let y = 0; y < w; y++) for (let x = 0; x < w - 10; x++) if (a[(y * w + x + 10) * 4 + 3] === b[(y * w + x) * 4 + 3]) same++; assert.strictEqual(same, w * (w - 10));
});
