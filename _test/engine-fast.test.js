// engine-fast.js: an engine whose heavy functions hand their work to the kit draws the same numbers to the last bit, a
// fine Liquid stroke is the same stroke scaled, and clusters are apart. Run: node --test _test/engine-fast.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const { TGEngineFastFactory } = require('../engine-fast.js');
const sandbox = () => { const w = {}; return Object.assign(w, { window: w, console, performance, Math, Set, Map, WeakMap, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Int16Array, Uint32Array, Number, String, Boolean, Symbol, Error, isFinite, parseFloat, parseInt }); };
const w = sandbox();
for (const f of ['helpers.js', 'outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'brushes.js']) vm.runInNewContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), w, { filename: f });
const src = w.TGBrush.toString(), helpers = w.TGHelpers();
const make = (text, fast) => vm.runInNewContext('(' + text + ')', w)({ ...helpers, data: null, ...(fast ? { fast } : {}) });
const F = TGEngineFastFactory(), text = F.patch(src), did = F.patch.did.slice();
const plain = make(src), fast = F.wire(make(text, F.kit));
const metrics = { ascent: 12, descent: 4, cap: 10, xh: 7 };
const ui = { ironParams: () => { throw new Error('needs the app'); }, circuitParams: () => { throw new Error('needs the app'); } };
const drawOf = (br, strokes, quick, hand) => br.drawGlyph({ strokes: JSON.parse(JSON.stringify(strokes)), brushes: br.defaultBrushes(), metrics, quick: !!quick, brain: null, drag: hand || null, ui, plain: () => {} });
const inkOf = res => res.pieces.flatMap(p => p.contours);
const area = cs => { let A = 0; for (const c of cs) { let x0 = 0, y0 = 0, px = 0, py = 0; for (const s of c) { const x = s[s.length - 2], y = s[s.length - 1]; if (s[0] === 'M') { x0 = px = x; y0 = py = y; continue; } A += px * y - x * py; px = x; py = y; } A += px * y0 - x0 * py; } return Math.abs(A / 2); };
const wave = (k, w0, n = 60) => { const pts = []; for (let i = 0; i < n; i++) { const t = i / (n - 1); pts.push(k * 16 * t, k * (1.6 * Math.sin(t * 9) + 0.5 * Math.sin(t * 21))); } return { w: w0 * k, pts, brush: 'liquid', s: 1, seed: 7 }; };

test('every function it knows is in the engine of today', () => { assert.deepStrictEqual(did, ['boxBlur', 'isoLoops', 'meltContours', 'metaContours', 'rimNoise', 'carveInk', 'run', 'veilField', 'linkStrokes', 'measureStructure'], 'brushes.js changed one of them: add its hash to RULES (or the new text to the kit)'); });

test('a text it does not know is left alone', () => {
  const changed = src.replace('function boxBlur(F, W, H, r) {', 'function boxBlur(F, W, H, r) { /* mine */');
  F.patch(changed); assert.ok(!F.patch.did.includes('boxBlur')); assert.ok(F.patch.did.includes('isoLoops'));
});

test('finished drawings: the same to the last bit', () => {
  // (every case, one engine against another: node _test/tools/engine-same.js --fast)
  const cases = require('./regress/cases.js').filter(c => !/rib|marble|snap|outline|bramble|spire/.test(c.id + JSON.stringify(c.strokes.map(st => [st.brush, st.sty]))));
  let n = 0;
  for (const c of cases) {
    if (c.strokes.some(st => st.w < F.FINE && st.brush === 'liquid')) continue;
    let a, b;
    try { a = drawOf(plain, c.strokes); } catch (e) { continue; }      // (needs the app: ironwork, circuit; a canvas: rims)
    b = drawOf(fast, c.strokes);
    assert.strictEqual(JSON.stringify({ p: b.pieces, c: b.cuts }), JSON.stringify({ p: a.pieces, c: a.cuts }), c.id);
    n++;
  }
  assert.ok(n > 8, n + ' cases');
  for (const set of [[wave(1, 1.2)], [wave(1, 0.5)], [wave(1, 1.2), { ...wave(1, 0.8), pts: [2, -3, 5, 3, 9, 4] }], [wave(0.6, 2)]]) assert.strictEqual(JSON.stringify(drawOf(fast, set).pieces), JSON.stringify(drawOf(plain, set).pieces));
});

test('a fine Liquid stroke is the same stroke, scaled: no beads', () => {
  const ref = inkOf(drawOf(fast, [wave(1, 0.3)])), A = area(ref);
  for (const k of [1 / 4, 1 / 16, 1 / 64]) {
    const ink = inkOf(drawOf(fast, [wave(k, 0.3)]));
    assert.ok(Math.abs(area(ink) / (k * k) / A - 1) < 0.03, `at ${k}: area ${area(ink) / (k * k)} against ${A}`);
    assert.ok(Math.abs(ink.length - ref.length) <= 1, `at ${k}: ${ink.length} pieces against ${ref.length}`);
  }
  // (the engine of today, as it was: beads)
  const was = inkOf(drawOf(plain, [wave(1 / 64, 0.3)])); assert.ok(Math.abs(area(was) * 64 * 64 / A - 1) > 0.3, 'the fault this is for');
});

test('a fine stroke far from a big drawing keeps its field, and the big one its look', () => {
  const fine = { ...wave(1 / 32, 0.3), pts: wave(1 / 32, 0.3).pts.map(v => v + 60) }, big = [wave(1, 1.2), { ...wave(1, 1.2), pts: wave(1, 1.2).pts.map((v, i) => v + (i % 2 ? 20 : 0)) }];
  const both = inkOf(drawOf(fast, [...big, fine])), alone = inkOf(drawOf(fast, big)), tiny = inkOf(drawOf(fast, [fine]));
  const set = new Set(both.map(c => JSON.stringify(c)));
  assert.ok(alone.every(c => set.has(JSON.stringify(c))), 'the big strokes drawn as without it');
  assert.ok(tiny.every(c => set.has(JSON.stringify(c))), 'the fine stroke drawn as alone');
  assert.ok(tiny.every(c => c.fine > 1), 'its outlines are marked fine (written with more decimals)');
});

test('a layer too big for one field is as fine as a small one', () => {
  const rows = []; for (let i = 0; i < 20; i++) rows.push({ ...wave(1, 0.8), seed: 7, pts: wave(1, 0.8).pts.map((v, j) => v + (j % 2 ? i * 12 : (i % 4) * 30)) });
  const one = area(inkOf(drawOf(fast, [rows[0]]))), all = area(inkOf(drawOf(fast, rows)));
  assert.ok(Math.abs(all / one / 20 - 1) < 0.02, `${all / 20} a stroke against ${one}`);
});

test('a stroke in hand: the others keep the outlines they have', () => {
  F.forget();
  const set = [wave(1, 1.2), { ...wave(1, 1.2), pts: wave(1, 1.2).pts.map((v, i) => v + (i % 2 ? 14 : 0)) }], done = inkOf(drawOf(fast, set)).map(c => JSON.stringify(c));
  const hand = { ...wave(1, 1.2), pts: wave(1, 1.2).pts.map((v, i) => v + (i % 2 ? 28 : 0)) }, live = new Set(inkOf(drawOf(fast, [...set, hand], true, { k: 'brush', st: hand })).map(c => JSON.stringify(c)));
  assert.ok(done.every(c => live.has(c)));
});

test('clusters: what reaches each other, and nothing else', () => {
  const b = (x, y, r) => ({ x, y, r, k: r * 0.18, g: 0.5 });
  const list = F.clustersOf([b(0, 0, 1), b(100, 0, 1), b(2, 0, 1), b(0, 1.2, 0.001), b(103.5, 0, 1), b(50, 50, 0.01)]);
  assert.deepStrictEqual(list.map(c => c.length), [3, 2, 1]);
});

test('Vesper Veil: the same to the last bit, and a stroke in hand leaves the finished ones as they are', () => {
  F.forget();
  const veil = (dx, dy) => ({ ...wave(1, 1.2), brush: 'thornlace', pts: wave(1, 1.2).pts.map((v, i) => v + (i % 2 ? dy : dx)) });
  const set = [veil(0, 0), veil(4, 1.5), veil(0, 40)], js = r => JSON.stringify(r.pieces);      // (two that meet, one far away)
  const done = drawOf(fast, set), again = drawOf(fast, set);
  assert.strictEqual(js(done), js(drawOf(plain, set)));
  assert.strictEqual(js(again), js(done));
  assert.ok(inkOf(done).length && inkOf(again).every(c => inkOf(done).includes(c)), 'finished ink was worked out again');
  for (const at of [[0, 80], [1, 42]]) {      // away from them all, and over the third
    const hand = veil(...at), live = drawOf(fast, [...set, hand], true, { k: 'brush', st: hand });
    assert.strictEqual(js(live), js(drawOf(plain, [...set, hand], true, { k: 'brush', st: hand })));
    assert.ok(live.pieces.filter(p => p.order === 0).flatMap(p => p.contours).every(c => inkOf(done).includes(c)), 'the first stroke was inked again');
  }
});
