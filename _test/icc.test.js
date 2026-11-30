'use strict';
// TGIcc against littleCMS (Pillow's ImageCms, numbers in _test/regress/fixtures/icc/, made by _test/tools/make-icc-fixtures.py)
// on Adobe's installed CMYK profiles; skipped where the profile is not on this computer
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../icc.js');
const DIR = 'C:\\Program Files (x86)\\Common Files\\Adobe\\Color\\Profiles\\Recommended';

test('Lab and XYZ round trip, sRGB white is D50', () => {
  const lab = I.xyz2lab(I.lab2xyz([53, 20, -30]));
  assert.ok(Math.abs(lab[0] - 53) < 1e-9 && Math.abs(lab[1] - 20) < 1e-9 && Math.abs(lab[2] + 30) < 1e-9);
  const w = I.srgbToXyz([1, 1, 1]);
  assert.ok(w.every((v, i) => Math.abs(v - I.D50[i]) < 5e-4), 'sRGB white: ' + w);
  assert.ok(I.xyzToSrgb(I.srgbToXyz([0.2, 0.5, 0.8])).every((v, i) => Math.abs(v - [0.2, 0.5, 0.8][i]) < 1e-6));
});

test('parse refuses what is not a profile', () => {
  assert.throws(() => I.parse(new Uint8Array(200)), /not an ICC profile/);
});

for (const name of ['CoatedFOGRA39', 'USWebCoatedSWOP']) {
  const file = path.join(DIR, name + '.icc'), fx = path.join(__dirname, 'regress', 'fixtures', 'icc', name + '.json');
  const have = fs.existsSync(file) && fs.existsSync(fx);
  const cmp = (got, want, scale) => {      // max and mean difference in 0..255 steps per channel
    let max = 0, sum = 0, n = 0;
    got.forEach((g, i) => g.forEach((v, c) => { const d = Math.abs(v * scale - want[i][c]); max = Math.max(max, d); sum += d; n++; }));
    return { max, mean: sum / n };
  };
  test(`${name}: sRGB → CMYK and back, as littleCMS`, { skip: !have && 'profile or fixture missing' }, () => {
    const p = I.parse(fs.readFileSync(file)), d = JSON.parse(fs.readFileSync(fx, 'utf8'));
    assert.strictEqual(p.space, 'CMYK');
    const rgb = d.rgb.map(c => c.map(v => v / 255)), cmyk = d.cmyk.map(c => c.map(v => v / 255));
    const per = cmp(rgb.map(I.fromSrgb(p, { intent: 'perceptual' })), d.toCmykPerceptual, 255);
    const rel = cmp(rgb.map(I.fromSrgb(p, { intent: 'relative', bpc: true })), d.toCmykRelativeBpc, 255);
    const back = cmp(cmyk.map(I.toSrgb(p, { intent: 'relative' })), d.toRgbRelative, 255);
    const backP = cmp(cmyk.map(I.toSrgb(p, { intent: 'perceptual' })), d.toRgbPerceptual, 255);
    console.log(name, JSON.stringify({ per, rel, back, backP }, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
    // (one step = 0.4 % ink; littleCMS works in 16-bit with its own optimised device links: out-of-gamut colours at an ink's
    // edge land up to 2 % apart, the rest within a step)
    for (const [k, r] of Object.entries({ per, rel, back, backP })) assert.ok(r.max <= 5 && r.mean <= 0.5, `${k}: ${JSON.stringify(r)}`);
  });
  test(`${name}: gamut table: grey is in, pure RGB primaries are out`, { skip: !have && 'profile missing' }, () => {
    const out = I.gamut(I.parse(fs.readFileSync(file)));
    assert.strictEqual(out([0.5, 0.5, 0.5]), false);
    assert.strictEqual(out([0, 0, 1]), true);
    assert.strictEqual(out([0, 1, 0]), true);
  });
  test(`${name}: a baked table reads as the transform it was made from`, { skip: !have && 'profile missing' }, () => {
    const fn = I.fromSrgb(I.parse(fs.readFileSync(file)), { intent: 'relative', bpc: true }), L = I.bake(fn, 4, 33), read = I.lut3(L);
    let max = 0;
    for (const c of [[0.1, 0.7, 0.3], [0.9, 0.2, 0.5], [0.33, 0.33, 0.9], [1, 1, 1], [0, 0, 0]]) { const a = fn(c), b = read(...c); for (let k = 0; k < 4; k++) max = Math.max(max, Math.abs(a[k] - b[k])); }
    assert.ok(max < 0.02, 'baked table off by ' + max);      // (33 points a side: within 2 % of ink at the gamut's edge)
    const px = I.applyRgba(L, new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255]));
    assert.deepStrictEqual([...px.subarray(0, 4)], [0, 0, 0, 0]);      // (white: no ink)
    assert.ok(px[7] > 200, 'black has little K: ' + px.subarray(4));
  });
}
