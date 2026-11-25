// adjust.js: the adjustment layers' colour maths
const test = require('node:test'), assert = require('node:assert');
const A = require('../adjust.js');
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const px = (adj, c) => [...A.apply(adj, new Uint8ClampedArray([...c, 200]))];

test('every adjustment at its defaults leaves colours alone (those that start neutral)', () => {
  const neutral = ['brightnessContrast', 'levels', 'curves', 'exposure', 'vibrance', 'hueSaturation', 'colorBalance', 'channelMixer', 'selectiveColor'];
  for (const t of neutral) for (const c of [[0, 0, 0], [255, 255, 255], [200, 30, 90], [17, 140, 60], [128, 128, 128]]) {
    const o = px(A.create(t), c);
    for (let i = 0; i < 3; i++) near(o[i], c[i], 2, t + ' ' + c);
    assert.equal(o[3], 200, 'alpha kept');
  }
});
test('invert, threshold, posterize, gradient map', () => {
  assert.deepEqual(px(A.create('invert'), [10, 200, 255]).slice(0, 3), [245, 55, 0]);
  assert.deepEqual(px({ type: 'thresholdClassEvent', level: 128 }, [128, 128, 128]).slice(0, 3), [255, 255, 255]);
  assert.deepEqual(px({ type: 'thresholdClassEvent', level: 128 }, [127, 127, 127]).slice(0, 3), [0, 0, 0]);
  const seen = new Set(); for (let i = 0; i < 256; i++) seen.add(px({ type: 'posterization', levels: 4 }, [i, i, i])[0]);
  assert.deepEqual([...seen], [0, 85, 170, 255]);
  assert.deepEqual(px({ type: 'gradientMapClass', from: '#ff0000', to: '#0000ff' }, [0, 0, 0]).slice(0, 3), [255, 0, 0]);
  assert.deepEqual(px({ type: 'gradientMapClass', from: '#ff0000', to: '#0000ff', reverse: true }, [0, 0, 0]).slice(0, 3), [0, 0, 255]);
});
test('levels and curves', () => {
  const L = A.create('levels'); L.ch.rgb.inBlack = 50; L.ch.rgb.inWhite = 200;
  { const o = px(L, [50, 125, 200]); assert.equal(o[0], 0); near(o[1], 127.5, 1); assert.equal(o[2], 255); }
  const C = A.create('curves'); C.ch.r = [[0, 255], [255, 0]];
  assert.deepEqual(px(C, [0, 40, 255]).slice(0, 3), [255, 40, 255]);
  const f = A.curveFn([[0, 0], [64, 40], [128, 200], [255, 255]]);
  let last = -1; for (let i = 0; i <= 255; i++) { const v = f(i / 255); assert.ok(v >= last - 1e-9, 'rises'); last = v; }
  near(f(128 / 255), 200 / 255, 1e-9);
});
test('hue / saturation, black & white, colour balance, channel mixer', () => {
  assert.deepEqual(px({ type: 'hueSaturation', hue: 120 }, [255, 0, 0]).slice(0, 3), [0, 255, 0]);
  const g = px({ type: 'hueSaturation', saturation: -100 }, [200, 60, 20]); assert.ok(g[0] === g[1] && g[1] === g[2]);
  const bw = px(A.create('blackAndWhite'), [255, 0, 0]); near(bw[0], 102, 1); assert.equal(bw[0], bw[2]);
  const cb = px({ type: 'colorBalance', miC: 100, preserveLuminosity: false }, [128, 128, 128]); assert.ok(cb[0] > 180 && cb[1] === 128);
  const cm = px({ type: 'channelMixer', rr: 0, rg: 100, rb: 0, gg: 100, bb: 100 }, [10, 200, 30]); near(cm[0], 200, 1);
});
test('clean: bad values in, sound values out', () => {
  assert.equal(A.clean({ type: 'nope' }), null); assert.equal(A.clean(null), null);
  const c = A.clean({ type: 'curves', ch: { rgb: [[300, -4], ['x', 1], [10, 10], [10, 20]] } });
  assert.ok(c.ch.rgb.length >= 2 && c.ch.rgb.every(p => p[0] >= 0 && p[0] <= 255)); assert.deepEqual(c.ch.b, [[0, 0], [255, 255]]);
  assert.equal(A.clean({ type: 'exposure', exposure: 1e9 }).exposure, 20);
  assert.equal(A.clean({ type: 'blackAndWhite', tint: 'red' }).tint, '#e1d3b3');
  for (const t in A.TYPES) assert.deepEqual(A.clean(JSON.parse(JSON.stringify(A.create(t)))), A.create(t));
});
test('curves: made before keep their look, new ones run as Photoshop draws them; long ones keep their ends', () => {
  const pts = [[0, 0], [100, 150], [255, 255]], old = A.clean({ type: 'curves', ch: { rgb: pts } }), now = A.clean({ type: 'curves', spline: 'natural', ch: { rgb: pts } });
  assert.equal(old.spline, undefined); assert.equal(A.create('curves').spline, 'natural');
  assert.notDeepEqual(px(old, [50, 50, 50]), px(now, [50, 50, 50]));
  const mono = A.curveFn([[0, 0], [10, 0], [30, 200], [255, 255]]); for (let x = 0, last = 0; x <= 255; x++) { const y = mono(x / 255); assert.ok(y >= last - 1e-9, 'it turns back at ' + x); last = y; }
  const long = A.cleanCurve(Array.from({ length: 30 }, (_, i) => [i * 8, i * 8]).concat([[255, 255]])); assert.ok(long.length <= 20); assert.deepEqual(long[long.length - 1], [255, 255]);
  const drawn = A.clean({ type: 'curves', spline: 'natural', ch: { rgb: Array.from({ length: 18 }, (_, i) => [i * 15, i * 15]) } }); assert.deepEqual(px(drawn, [255, 240, 100]).slice(0, 3), [255, 240, 100]);
});
test('the baked cube is the function', () => {
  const adj = { type: 'colorBalance', shC: 30, miM: -40, hiY: 60 }, f = A.map(adj);
  for (const c of [[10, 20, 30], [200, 100, 50], [90, 220, 160], [250, 250, 240]]) { const want = f(...c.map(v => v / 255)), got = px(adj, c); for (let i = 0; i < 3; i++) near(got[i], want[i] * 255, 3, String(c)); }
});
