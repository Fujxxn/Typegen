// paint.js: gradients, patterns, none. node --test _test/paint.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert'), P = require('../paint.js');
test('clean: bad in, sound out; a colour is no paint', () => {
  assert.strictEqual(P.clean(null), undefined); assert.strictEqual(P.clean({ kind: 'solid' }), undefined); assert.deepStrictEqual(P.clean({ kind: 'none', x: 1 }), { kind: 'none' });
  const g = P.clean({ kind: 'gradient', style: 'x', from: ['a', 1], to: [2, NaN], stops: [[2, '#FF0000'], ['q', 'red'], [0.5, '#00ff00', 5, 9]] });
  assert.deepStrictEqual(g, { kind: 'gradient', style: 'linear', from: [0.5, 0], to: [0.5, 1], stops: [[0.5, '#00ff00', 1, 0.99], [1, '#ff0000', 1, 0.5]] });
  assert.strictEqual(P.clean({ kind: 'gradient', stops: [] }).stops.length, 2); assert.strictEqual(P.clean({ kind: 'pattern', pattern: '../x' }).pattern, 'grid');
  for (const s of P.STYLES) assert.deepStrictEqual(P.clean(JSON.parse(JSON.stringify(P.make(s)))), P.make(s));
});
test('colours along it: halfway, a midpoint, see-through, two stops in one place', () => {
  const g = P.make('linear', '#000000', '#c80000'); assert.strictEqual(Math.round(P.at(g, 0.5)[0]), 100);
  g.stops[0][3] = 0.25; assert.strictEqual(Math.round(P.at(g, 0.25)[0]), 100);
  const a = P.clean({ kind: 'gradient', stops: [[0, '#ff0000', 1], [1, '#ff0000', 0]] }); assert.ok(Math.abs(P.at(a, 0.5)[3] - 0.5) < 1e-6); a.smooth = true; assert.ok(Math.abs(P.at(a, 0.5)[3] - 0.302) < 1e-3);
  const h = P.clean({ kind: 'gradient', stops: [[0, '#000000'], [0.5, '#000000'], [0.5, '#ffffff'], [1, '#ffffff']] }); assert.deepStrictEqual(P.list(h).map(x => x[0]), [0, 0.5, 0.5, 1]); assert.strictEqual(P.list(h)[2][1], 'rgba(255,255,255,1)');
});
test('Photoshop angle, scale, offset and reverse as two ends', () => {
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-4, a + ' vs ' + b)), s = [{ at: 0, mid: 0.5, color: [255, 0, 0] }, { at: 1, mid: 0.5, color: [0, 0, 255] }];
  let g = P.fromPs({ style: 'linear', angle: 90, scale: 1, stops: s, alpha: [] }, 200, 100); near([...g.from, ...g.to], [0.5, 1, 0.5, 0]);
  g = P.fromPs({ style: 'linear', angle: 0, scale: 0.5, x: 0.1, stops: s }, 200, 100); near([...g.from, ...g.to], [0.35, 0.5, 0.85, 0.5]);
  g = P.fromPs({ style: 'radial', angle: 0, scale: 1, stops: s, reverse: true }, 200, 100); near([...g.from, ...g.to], [0.5, 0.5, 1, 0.5]); assert.strictEqual(g.stops[0][1], '#0000ff');
  g = P.fromPs({ style: 'linear', angle: -90, stops: [s[0]], alpha: [{ at: 0, mid: 0.5, opacity: 1 }, { at: 1, mid: 0.5, opacity: 0 }], method: 'smooth' }, 10, 10); assert.deepStrictEqual(g.stops.map(x => [x[0], x[2]]), [[0, 1], [1, 0]]); assert.strictEqual(g.smooth, true);
  g = P.fromPs({ style: 'linear', angle: 0, stops: [s[0], { ...s[1], mid: 0.25 }] }, 10, 10); assert.deepStrictEqual(g.stops.map(x => x[0]), [0, 0.25, 1]); assert.strictEqual(g.stops[1][1], '#800080');
});
test('SVG and CSS', () => {
  const g = P.make('linear', '#ff0000', '#0000ff'); g.stops[1][2] = 0.5;
  assert.match(P.svg(g, { x: 0, y: 0, w: 10, h: 10 }, 'a'), /<linearGradient id="a".*y2="10".*stop-opacity="0.5"/); assert.match(P.svg(P.make('radial'), { x: 0, y: 0, w: 10, h: 10 }, 'b'), /<radialGradient id="b".*r="5"/); assert.strictEqual(P.svg(P.make('angle'), { x: 0, y: 0, w: 1, h: 1 }, 'c'), null); assert.match(P.css(g), /rgba\(255,0,0,1\) 0%/);
});
