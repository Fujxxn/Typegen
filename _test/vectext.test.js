'use strict';
// TGVecText: canvas font strings read, and runs laid out as outlines (advances, kerning, letter and word spacing, transform)
const test = require('node:test');
const assert = require('node:assert');
const opentype = require('../vendor/opentype.min.js');
const V = require('../vectext.js');

// a small font: A and B are boxes 600 wide, space 300; A then B kerned by -100
function makeFont() {
  const box = (w, h) => { const p = new opentype.Path(); p.moveTo(50, 0); p.lineTo(w - 50, 0); p.lineTo(w - 50, h); p.lineTo(50, h); p.close(); return p; };
  const glyphs = [new opentype.Glyph({ name: '.notdef', unicode: undefined, advanceWidth: 500, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'space', unicode: 32, advanceWidth: 300, path: new opentype.Path() }),
    new opentype.Glyph({ name: 'A', unicode: 65, advanceWidth: 600, path: box(600, 700) }),
    new opentype.Glyph({ name: 'B', unicode: 66, advanceWidth: 600, path: box(600, 700) })];
  const f = new opentype.Font({ familyName: 'VT', styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs });
  const parsed = opentype.parse(f.toArrayBuffer());
  parsed.kerningPairs = { '2,3': -100 };      // (A B: kern table pair)
  parsed.position.defaultKerningTables = null;
  return parsed;
}
const xs = d => [...d.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map(m => [+m[1], +m[2]]);

test('parseFont reads what a canvas font getter gives', () => {
  assert.deepStrictEqual(V.parseFont('600 153.6px Inter, system-ui, sans-serif'), { italic: false, weight: 600, px: 153.6, families: ['Inter', 'system-ui', 'sans-serif'] });
  assert.deepStrictEqual(V.parseFont('italic 100px "TG Own", Inter, sans-serif'), { italic: true, weight: 400, px: 100, families: ['TG Own', 'Inter', 'sans-serif'] });
  assert.deepStrictEqual(V.parseFont('bold 12px Arial').weight, 700);
  assert.strictEqual(V.parseFont('nonsense'), null);
});

test('runPath: advances, kerning, letter and word spacing, baseline and transform', () => {
  const font = makeFont();
  const id = [1, 0, 0, 1, 0, 0];
  const r = V.runPath(font, { t: 'AB', x: 0, y: 0, m: id, px: 100, ls: 0, ws: 0, kern: true, alpha: 0 });
  assert.ok(Math.abs(r.w - (60 + 60 - 10)) < 1e-9, 'kerned advance: ' + r.w);
  const p = xs(r.d);
  assert.deepStrictEqual(p[0], [5, 0]);      // A's first point: x 50 units, on the baseline
  assert.deepStrictEqual(p[4], [55, 0]);     // B starts at 60 - 10 (kerned) + 5
  assert.ok(p.some(q => q[1] === -70), 'y is down: the top of A at -70');
  const unkerned = V.runPath(font, { t: 'AB', x: 0, y: 0, m: id, px: 100, kern: false });
  assert.strictEqual(unkerned.w, 120);
  const spaced = V.runPath(font, { t: 'A B', x: 10, y: 0, m: id, px: 100, ls: 2, ws: 5, kern: false });
  assert.strictEqual(spaced.w, 60 + 2 + 30 + 2 + 5 + 60 + 2);      // (spacing after every letter, word spacing on the space)
  const top = V.runPath(font, { t: 'A', x: 0, y: 0, m: id, px: 100, alpha: 80 });
  assert.deepStrictEqual(xs(top.d)[0], [5, 80]);
  const half = V.runPath(font, { t: 'A', x: 0, y: 0, m: [0.5, 0, 0, 0.5, 100, 200], px: 100 });
  assert.deepStrictEqual(xs(half.d)[0], [102.5, 200]);
});

test('runPath counts letters the font has no glyph for', () => {
  assert.strictEqual(V.runPath(makeFont(), { t: 'AxB', x: 0, y: 0, m: [1, 0, 0, 1, 0, 0], px: 10 }).missing, 1);
});

// variable fonts: the installed Inter variable against fontTools' instancer (fixture: _test/tools/make-vartext-fixture.py)
const fs = require('node:fs'), path = require('node:path');
const fxPath = path.join(__dirname, 'regress', 'fixtures', 'vartext', 'inter.json');
const fx = fs.existsSync(fxPath) && JSON.parse(fs.readFileSync(fxPath, 'utf8'));
const fontFile = fx && [path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts', fx.file), path.join(process.env.WINDIR || 'C:/Windows', 'Fonts', fx.file)].find(f => fs.existsSync(f));
test('variable: glyph points and advances as fontTools instances them', { skip: !fontFile && 'Inter variable not installed' }, () => {
  const bytes = fs.readFileSync(fontFile), v = V.variable(bytes), font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  assert.deepStrictEqual(v.axes.map(a => a.tag), ['opsz', 'wght']);
  let worst = 0, worstAdv = 0;
  for (const cs of fx.cases) {
    const c = v.norm(cs.loc);
    for (const [ch, want] of Object.entries(cs.glyphs)) {
      const got = v.glyph(font.charToGlyphIndex(ch), c);
      assert.ok(got, 'no glyph for ' + ch);
      assert.strictEqual(got.pts.length, want.pts.length, ch + ' point count');
      assert.deepStrictEqual(got.ends, want.ends, ch + ' contours');
      got.pts.forEach((p, i) => { worst = Math.max(worst, Math.abs(p[0] - want.pts[i][0]), Math.abs(p[1] - want.pts[i][1])); });
      worstAdv = Math.max(worstAdv, Math.abs(got.adv - want.adv));
    }
  }
  // (fontTools rounds every point to a whole unit; these are exact: half a unit apart at most, of 2048 a em)
  assert.ok(worst <= 0.51, 'points off by ' + worst + ' units');
  assert.ok(worstAdv <= 0.51, 'advances off by ' + worstAdv + ' units');
});

test('runPath with the browser\'s places: each letter where it was put', () => {
  const r = V.runPath(makeFont(), { t: 'AB', x: 0, y: 0, m: [1, 0, 0, 1, 0, 0], px: 100, pos: [0, 47] });
  assert.deepStrictEqual(xs(r.d)[4], [52, 0]);      // (B at 47 + its 5 of side bearing)
});
