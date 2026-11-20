// Writes _test/regress/old-project.typegen.json: a project saved before brush locks (no `locks`, no embedded engines),
// one glyph per regression case (codepoints from U+E000, label = case id), with the default brushes of brushVersion 40.
// The rig's locks mode (index.html?regress&locks) opens it and renders each glyph. Run: node _test/regress/make-old-project.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const win = {};
const ctx = vm.createContext({ window: win, console, performance, Math, Set, Map, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Int16Array, Uint32Array });
for (const f of ['outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'snap-brain-data.js', 'helpers.js', 'brushes.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const brushes = JSON.parse(JSON.stringify(win.TGBrush(win.TGHelpers()).defaultBrushes()));
const cases = require('./cases.js');
const o = { app: 'typegen', version: 1, name: 'Old project (before locks)', metrics: { ascent: 12, descent: 4, cap: 10, xh: 7 },
  style: { shape: 'block', radius: 0, roundInner: true, cellScale: 0.86, width: 1, slant: 0, tracking: 0 }, brushes, brushVersion: 40, mode: 'font', glyphs: {} };
cases.forEach((c, i) => { o.glyphs[0xE000 + i] = { adv: 8, cells: [], strokes: c.strokes, paths: [], label: c.id }; });
fs.writeFileSync(path.join(__dirname, 'old-project.typegen.json'), JSON.stringify(o));
console.log('wrote ' + cases.length + ' glyphs');
