'use strict';
// TGPdf: the app's SVG turned into PDF pages: XML, path data, colours, groups, clips, pictures, boxes, the file's structure
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const P = require('../pdfwrite.js');

const nums = s => s.split(/\s+/).filter(x => x && !/^[a-zA-Z*]+$/.test(x)).map(Number);
const near = (a, b, e = 1e-3) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < e);

test('parseXml reads elements, attributes, entities and self-closing tags', () => {
  const t = P.parseXml('<?xml version="1.0"?>\n<!-- x --><svg a="1"><g id="g&amp;1"><path d="M0 0"/></g><title>A &lt;b&gt;</title></svg>');
  const svg = t.kids[0];
  assert.strictEqual(svg.tag, 'svg');
  assert.strictEqual(svg.kids[0].attrs.id, 'g&1');
  assert.strictEqual(svg.kids[0].kids[0].tag, 'path');
  assert.strictEqual(svg.kids[1].kids[0].text, 'A <b>');
});

test('pathOps: absolute and relative lines, H / V, closing, implicit lines after a move', () => {
  assert.deepStrictEqual(P.pathOps('M1 2L3 4Z'), ['1 2 m', '3 4 l', 'h']);
  assert.deepStrictEqual(P.pathOps('m1 1 2 0 0 2z'), ['1 1 m', '3 1 l', '3 3 l', 'h']);
  assert.deepStrictEqual(P.pathOps('M0 0H5V6h-1v-1'), ['0 0 m', '5 0 l', '5 6 l', '4 6 l', '4 5 l']);
  assert.deepStrictEqual(P.pathOps('M1-2L.5.5'), ['1 -2 m', '0.5 0.5 l']);      // (numbers run together)
});

test('pathOps: curves, smooth curves and quadratics become cubics', () => {
  assert.deepStrictEqual(P.pathOps('M0 0C1 0 2 1 2 2'), ['0 0 m', '1 0 2 1 2 2 c']);
  const s = P.pathOps('M0 0C0 1 1 2 2 2S4 3 4 4');
  assert.ok(near(nums(s[2]), [3, 2, 4, 3, 4, 4]));      // (first control: the last one mirrored)
  const q = P.pathOps('M0 0Q3 3 6 0');
  assert.ok(near(nums(q[1]), [2, 2, 4, 2, 6, 0]));
});

test('pathOps: an arc ends where it should and stays on its circle', () => {
  const ops = P.pathOps('M10 0A10 10 0 0 1 -10 0');
  const last = nums(ops[ops.length - 1]);
  assert.ok(near(last.slice(-2), [-10, 0]));
  for (const o of ops.slice(1)) { const v = nums(o), [x, y] = v.slice(-2); assert.ok(Math.abs(Math.hypot(x, y) - 10) < 1e-3); }
  assert.strictEqual(ops.length, 3);      // (half a circle: two quarter curves)
});

test('colour reads hex, short hex, rgb(), names, none and url', () => {
  assert.deepStrictEqual(P.colour('#ff0000'), [1, 0, 0, 1]);
  assert.deepStrictEqual(P.colour('#0f08').map(v => +v.toFixed(3)), [0, 1, 0, 0.533]);
  assert.deepStrictEqual(P.colour('rgb(0, 0, 255)'), [0, 0, 1, 1]);
  assert.deepStrictEqual(P.colour('white'), [1, 1, 1, 1]);
  assert.strictEqual(P.colour('none'), null);
  assert.strictEqual(P.colour('url(#g)'), 'url');
});

test('svgToPage: fills, even-odd, strokes, a faded group as a transparency group, clips, pictures', () => {
  const svg = `<svg viewBox="0 0 10 5" width="300" height="150"><defs><clipPath id="c"><rect x="1" y="1" width="8" height="3"/></clipPath></defs>
    <rect x="0" y="0" width="10" height="5" fill="#ffffff"/>
    <g clip-path="url(#c)"><g opacity="0.5" style="mix-blend-mode:multiply"><path d="M0 0L5 0L5 5Z" fill="#ff0000" fill-rule="evenodd"/></g></g>
    <path d="M0 0L1 1" fill="none" stroke="#0000ff" stroke-width="0.2" stroke-linecap="round" stroke-dasharray="1 2"/>
    <image x="2" y="1" width="3" height="2" xlink:href="data:image/png;base64,AAA"/>
    <g visibility="hidden"><path d="M0 0L1 1Z" fill="#000"/></g></svg>`;
  const pg = P.svgToPage(svg);
  assert.deepStrictEqual(pg.view, [0, 0, 10, 5]);
  assert.match(pg.content, /1 1 1 rg\n0 0 10 5 re\nf/);
  assert.match(pg.content, /1 1 8 3 re\nW n/);
  assert.strictEqual(pg.forms.length, 1);
  assert.match(pg.forms[0].content, /1 0 0 rg[\s\S]*f\*/);
  assert.deepStrictEqual(Object.values(pg.gstates)[0], { ca: 0.5, CA: 0.5, BM: 'Multiply' });
  assert.match(pg.content, /0 0 1 RG 0\.2 w 1 J 0 j 4 M\n\[1 2\] 0 d[\s\S]*\nS\n/);
  assert.match(pg.content, /q 3 0 0 -2 2 3 cm \/Im0 Do Q/);
  assert.deepStrictEqual(pg.images, ['data:image/png;base64,AAA']);
  assert.ok(!/0 0 m\n1 1 l\nh\nf/.test(pg.content), 'a hidden group was drawn');
  assert.strictEqual(pg.skipped, 0);
});

test('svgToPage counts what it cannot draw: gradient fills and filters', () => {
  const pg = P.svgToPage('<svg viewBox="0 0 1 1"><g filter="url(#f)"><path d="M0 0L1 0L1 1Z" fill="url(#g)"/></g></svg>');
  assert.strictEqual(pg.skipped, 2);
});

test('pageFromSvg: boxes in points, bleed round the trim, marks outside the bleed', () => {
  // an 85 × 55 mm card at 300 dpi with 3 mm bleed: 1 unit = 30 px, so pt per unit = 30 / 300 * 72
  const k = 30 / 300 * 72, mm = 72 / 25.4, e = 3 * 300 / 25.4 / 30;
  const w = 85 * 300 / 25.4 / 30 + 2 * e, h = 55 * 300 / 25.4 / 30 + 2 * e;
  const pg = P.pageFromSvg(`<svg viewBox="${-e} ${-e} ${w} ${h}"><rect x="0" y="0" width="1" height="1" fill="#000"/></svg>`, { ptPerUnit: k, bleed: e, marks: true });
  const tw = pg.trim[2] - pg.trim[0], th = pg.trim[3] - pg.trim[1];
  assert.ok(Math.abs(tw - 85 * mm) < 0.01 && Math.abs(th - 55 * mm) < 0.01, 'trim is not 85 × 55 mm: ' + [tw / mm, th / mm]);
  assert.ok(Math.abs(pg.trim[0] - pg.bleed[0] - 3 * mm) < 0.01, 'bleed is not 3 mm');
  assert.ok(pg.bleed[0] > 0 && pg.media[0] > pg.bleed[2], 'no room for marks');
  const marks = [...pg.content.matchAll(/([\d.]+) ([\d.]+) m ([\d.]+) ([\d.]+) l S/g)].map(m => m.slice(1).map(Number));
  assert.strictEqual(marks.length, 8);
  for (const [x1, y1, x2, y2] of marks) {      // every mark wholly outside the bleed box
    const inside = (x, y) => x > pg.bleed[0] + 1e-6 && x < pg.bleed[2] - 1e-6 && y > pg.bleed[1] + 1e-6 && y < pg.bleed[3] - 1e-6;
    assert.ok(!inside(x1, y1) && !inside(x2, y2), 'a mark reaches into the bleed');
  }
  // the SVG's (0, 0) (the trim's top left) lands on the TrimBox's top left
  const cm = /([-\d.]+) 0 0 ([-\d.]+) ([-\d.]+) ([-\d.]+) cm/.exec(pg.content).slice(1).map(Number);
  assert.ok(Math.abs(cm[2] - pg.trim[0]) < 0.01 && Math.abs(cm[3] - pg.trim[3]) < 0.01, 'the trim is not where the SVG puts it');
  const plain = P.pageFromSvg(`<svg viewBox="0 0 10 10"></svg>`, { ptPerUnit: 1, bleed: 0, marks: false });
  assert.deepStrictEqual(plain.media, [10, 10]);
});

test('build writes a PDF whose cross-reference table points at every object', async () => {
  const deflate = b => new Uint8Array(zlib.deflateSync(b));
  const rgb = new Uint8Array([255, 0, 0, 0, 255, 0]), alpha = new Uint8Array([255, 128]);
  const page = P.pageFromSvg('<svg viewBox="0 0 2 1"><g opacity="0.5"><rect x="0" y="0" width="1" height="1" fill="#00f"/></g><image x="0" y="0" width="2" height="1" href="data:x"/></svg>', { ptPerUnit: 72, bleed: 0 });
  const pdf = await P.build({ title: 'Card (front)', pages: [{ ...page, images: [{ w: 2, h: 1, rgb, alpha }] }] }, deflate);
  const text = Buffer.from(pdf).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.6\n'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  const start = +/startxref\n(\d+)/.exec(text)[1];
  assert.strictEqual(text.slice(start, start + 4), 'xref');
  const offs = [...text.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map(m => +m[1]);
  offs.forEach((o, i) => assert.strictEqual(text.slice(o, o + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`, 'object ' + (i + 1)));
  for (const m of text.matchAll(/\/Length (\d+) >>\nstream\n/g)) {      // each stream as long as it says
    const at = m.index + m[0].length, len = +m[1];
    assert.strictEqual(text.slice(at + len, at + len + 10), '\nendstream');
  }
  assert.match(text, /\/MediaBox \[0 0 144 72\]/);
  assert.match(text, /\/SMask \d+ 0 R/);
  assert.match(text, /\/Subtype \/Form[^>]*\/Group << \/S \/Transparency/);
  assert.match(text, /\/Title \(Card \\\(front\\\)\)/);
  // the content stream inflates back to what was drawn
  const cs = [...text.matchAll(/<<  \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)].map(m => zlib.inflateSync(Buffer.from(text.slice(m.index + m[0].length, m.index + m[0].length + +m[1]), 'latin1')).toString());
  assert.ok(cs.some(s => s.includes('/Fm0 Do') && s.includes('/Im0 Do')), 'content stream not found');
});

test('CMYK: colours through the converter, CMYK pictures, registration marks, the profile as Output Intent', async () => {
  const ink = ([r, g, b]) => { const k = 1 - Math.max(r, g, b); return k >= 1 ? [0, 0, 0, 1] : [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k]; };
  const page = P.pageFromSvg('<svg viewBox="0 0 2 1"><g opacity="0.5"><rect x="0" y="0" width="1" height="1" fill="#ff0000" stroke="#000" stroke-width="0.1"/></g><image x="0" y="0" width="2" height="1" href="data:x"/></svg>', { ptPerUnit: 72, bleed: 0, marks: true, ink });
  assert.match(page.forms[0].content, /0 1 1 0 k/);
  assert.match(page.forms[0].content, /0 0 0 1 K 0\.1 w/);
  assert.match(page.content, /q 1 1 1 1 K 0\.25 w/);
  const icc = new Uint8Array([1, 2, 3, 4]);
  const pdf = await P.build({ cmyk: { icc, name: 'Coated FOGRA39 (ISO 12647-2:2004)' }, pages: [{ ...page, images: [{ w: 2, h: 1, cmyk: new Uint8Array(8), alpha: null }] }] }, b => new Uint8Array(zlib.deflateSync(b)));
  const text = Buffer.from(pdf).toString('latin1');
  assert.match(text, /\/ColorSpace \/DeviceCMYK/);
  assert.match(text, /\/Group << \/S \/Transparency \/CS \/DeviceCMYK >>/);
  assert.match(text, /\/OutputIntents \[<< \/Type \/OutputIntent \/S \/GTS_PDFX \/OutputConditionIdentifier \(Coated FOGRA39 \\\(ISO 12647-2:2004\\\)\)/);
  assert.match(text, /<< \/N 4 \/Filter \/FlateDecode/);
  assert.ok(!/\/DeviceRGB/.test(text), 'RGB left in a CMYK file');
});

test('svgToPage draws line, polyline and polygon', () => {
  const pg = P.svgToPage('<svg viewBox="0 0 10 10"><line x1="0" y1="0" x2="5" y2="5" stroke="#000"/><polyline points="0 0 5 5 10 0" fill="none" stroke="#000"/><polygon points="0 0 5 5 10 0" fill="#f00"/></svg>');
  assert.strictEqual((pg.content.match(/\nS\n/g) || []).length, 2);
  assert.match(pg.content, /1 0 0 rg\n0 0 m\n5 5 l\n10 0 l\nh\nf/);
});
