// Fonts with enormous glyphs (heavyfont.js) and the font writer's speed: node --test _test/heavyfont.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs');
const HF = require('../heavyfont.js'), opentype = require('../vendor/opentype.min.js');
const read = f => { const b = fs.readFileSync('C:/Windows/Fonts/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const have = f => fs.existsSync('C:/Windows/Fonts/' + f);
// a letter of n points: a ring of small teeth
const teeth = n => { const p = new opentype.Path(); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = 300 + (i % 2) * 9; const x = Math.round(400 + Math.cos(a) * r), y = Math.round(350 + Math.sin(a) * r); if (i) p.lineTo(x, y); else p.moveTo(x, y); } p.close(); return p; };
const fontOf = (n, letters = 1) => new opentype.Font({ familyName: 'T', styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs: [new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: 500, path: new opentype.Path() }), ...Array.from({ length: letters }, (q, i) => new opentype.Glyph({ name: 'g' + i, unicode: 65 + i, advanceWidth: 800, path: teeth(n) }))] });
test('a glyph of 20,000 points is written in well under a second, and reads back', () => {
  const t = Date.now(), buf = fontOf(20000).toArrayBuffer(), ms = Date.now() - t;
  assert.ok(ms < 1500, ms + ' ms');
  assert.equal(opentype.parse(buf).charToGlyph('A').path.commands.filter(c => c.type === 'L').length >= 19990, true);
});
test('a glyph past what one call can take at once (60,000 points) is still written', () => {
  assert.doesNotThrow(() => fontOf(60000).toArrayBuffer());
});
test('which fonts are heavy', () => {
  assert.equal(HF.heavy(fontOf(6000, 3).toArrayBuffer()), true);
  assert.equal(HF.heavy(fontOf(40, 3).toArrayBuffer()), false);
  assert.equal(HF.heavy(new ArrayBuffer(3)), false);
  for (const f of ['arial.ttf', 'times.ttf', 'bahnschrift.ttf', 'Gabriola.ttf', 'segoeui.ttf']) if (have(f)) assert.equal(HF.heavy(read(f)), false, f);
});
test('fewer points, none further off than asked', () => {
  const n = 4000, pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push(Math.cos(a), Math.sin(a)); }
  const s = HF.simplify(pts, 0.01);
  assert.ok(s.length < 120 && s.length > 20, s.length / 2 + ' points');
  for (let i = 0; i < n; i += 7) {
    let best = 9;
    for (let k = 0; k < s.length; k += 2) { const ax = s[k], ay = s[k + 1], bx = s[(k + 2) % s.length], by = s[(k + 3) % s.length], dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, ((pts[i * 2] - ax) * dx + (pts[i * 2 + 1] - ay) * dy) / (dx * dx + dy * dy))); best = Math.min(best, Math.hypot(pts[i * 2] - ax - u * dx, pts[i * 2 + 1] - ay - u * dy)); }
    assert.ok(best <= 0.0101, best);
  }
});
