'use strict';
// TGSvgIn: SVG files read as vector shapes (paths, basic shapes, transforms, viewBox, CSS classes, use), and what it cannot hold
const test = require('node:test');
const assert = require('node:assert');
const S = require('../svgimport.js');
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('a path, a rect and a circle, in the viewBox mapped to width / height', () => {
  const r = S.read('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 20 10"><path d="M0 0H10V10Z" fill="#e8b04b"/><rect x="10" y="0" width="10" height="5" fill="red"/><circle cx="15" cy="8" r="2"/></svg>');
  assert.deepStrictEqual(r.view, [0, 0, 200, 100]);
  assert.strictEqual(r.shapes.length, 3);
  const [tri, rect, circ] = r.shapes;
  assert.strictEqual(tri.fill, '#e8b04b');
  assert.deepStrictEqual(tri.subs[0].pts.map(p => [p[2], p[3]]), [[0, 0], [100, 0], [100, 100]]);
  assert.ok(tri.subs[0].closed);
  assert.deepStrictEqual(rect.subs[0].pts.map(p => [p[2], p[3]]), [[100, 0], [200, 0], [200, 50], [100, 50]]);
  assert.strictEqual(circ.fill, '#000000');      // (no fill: black)
  assert.strictEqual(circ.subs[0].pts.length, 4);  // (four quarter curves, the end merged with the start)
  for (const p of circ.subs[0].pts) assert.ok(near(Math.hypot(p[2] - 150, p[3] - 80), 20, 1e-6));
});

test('group transforms, CSS classes beating attributes, style beating classes, opacity multiplied', () => {
  const r = S.read(`<svg viewBox="0 0 100 100"><style>.a{fill:#123456}.b{fill:#abcdef;stroke:#000;stroke-width:2}</style>
    <g transform="translate(10 20) scale(2)" opacity="0.5"><rect class="a" fill="red" width="5" height="5"/><rect class="b" style="fill:#00ff00" x="10" width="5" height="5" opacity="0.5"/></g></svg>`);
  const [a, b] = r.shapes;
  assert.strictEqual(a.fill, '#123456');
  assert.deepStrictEqual(a.subs[0].pts[2].slice(2, 4), [20, 30]);
  assert.strictEqual(a.opacity, 0.5);
  assert.strictEqual(b.fill, '#00ff00');
  assert.strictEqual(b.stroke.color, '#000');
  assert.strictEqual(b.stroke.w, 4);      // (2, scaled by 2)
  assert.strictEqual(b.opacity, 0.25);
});

test('use of a symbol, display none, a hidden shape, fill none with a stroke', () => {
  const r = S.read(`<svg viewBox="0 0 10 10"><defs><symbol id="s"><rect width="1" height="1"/></symbol></defs><use href="#s" x="3" y="4"/>
    <rect width="1" height="1" display="none"/><rect width="1" height="1" visibility="hidden"/><line x1="0" y1="0" x2="5" y2="5" stroke="blue"/></svg>`);
  assert.strictEqual(r.shapes.length, 2);
  assert.deepStrictEqual(r.shapes[0].subs[0].pts[0].slice(2, 4), [3, 4]);
  assert.strictEqual(r.shapes[1].fill, null);
  assert.strictEqual(r.shapes[1].stroke.color, 'blue');
});

test('what cannot be vector layers is listed', () => {
  const r = S.read('<svg viewBox="0 0 10 10"><linearGradient id="g"/><rect width="5" height="5" fill="url(#g)"/><text>Hi</text><image href="x.png"/><g filter="url(#f)"><rect width="1" height="1"/></g></svg>');
  assert.deepStrictEqual(r.unsupported.sort(), ['embedded pictures', 'filters', 'gradients or patterns']);
});

test('pdf.js style svg: prefixed tags', () => {
  const r = S.read('<svg:svg xmlns:svg="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><svg:g><svg:path d="M0 0L1 0L1 1Z" fill="rgb(255,0,0)"/></svg:g></svg:svg>');
  assert.strictEqual(r.shapes.length, 1);
});

test('not an SVG', () => { assert.throws(() => S.read('<html></html>'), /not an SVG/); });

test('text as runs: classes from Illustrator, tspans with their places, letter spacing in em, the transform of the text', () => {
  const r = S.read(`<svg viewBox="0 0 200 80"><style>.t{fill:#010101;font-family:Brand-Bold, Brand;font-size:50px;font-weight:700}.k{letter-spacing:-.04em}</style>
    <text class="t" transform="translate(0 58) scale(1.25 1)"><tspan class="k" x="0" y="0">s</tspan><tspan x="32" y="0">as</tspan></text></svg>`);
  assert.deepStrictEqual(r.unsupported, []);
  const t = r.shapes[0];
  assert.strictEqual(t.kind, 'text');
  assert.deepStrictEqual(t.m, [1.25, 0, 0, 1, 0, 58]);
  assert.deepStrictEqual(t.runs.map(q => [q.t, q.x, q.y, q.families.join('|'), q.size, q.weight, q.ls, q.fill]), [['s', 0, 0, 'Brand-Bold|Brand', 50, 700, -2, '#010101'], ['as', 32, 0, 'Brand-Bold|Brand', 50, 700, 0, '#010101']]);
  assert.deepStrictEqual(S.read('<svg viewBox="0 0 9 9"><text><textPath href="#p">x</textPath></text></svg>').unsupported, ['text on a path']);
});
test('a clip that cuts nothing is none, as Figma and artboard exports have; one that cuts is told', () => {
  const doc = (clip, x) => S.read(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="10 20 20 10"><defs><clipPath id="c">${clip}</clipPath></defs><g clip-path="url(#c)"><rect x="${x}" y="22" width="4" height="4"/></g></svg>`);
  const full = '<rect x="10" y="20" width="20" height="10"/>';
  assert.deepStrictEqual(doc(full, 12).unsupported, []);
  assert.deepStrictEqual(doc('<rect x="11" y="21" width="8" height="8"/>', 12).unsupported, []);
  assert.deepStrictEqual(doc('<rect x="11" y="21" width="8" height="8"/>', 17).unsupported, ['clip paths']);
  assert.deepStrictEqual(doc('<circle cx="14" cy="24" r="9"/>', 12).unsupported, ['clip paths']);
});
