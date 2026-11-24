// Brush locks, Task 8: snapshots and frozen engine instances (locks.js).
// Loads the seed data, helpers.js, brushes.js and locks.js into one vm context, the way index.html loads them.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const win = {};
const ctx = vm.createContext({ window: win, console, performance, Math, Set, Map, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Int16Array, Uint32Array });
for (const f of ['outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'snap-brain-data.js', 'helpers.js', 'brushes.js', 'locks.js']) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: f });
}
const Locks = win.Locks;
const plain = v => JSON.parse(JSON.stringify(v));        // values made inside the vm compare by content

// sigil-growth fixtures (as in _test/sigil-growth.test.js)
const mk = (P, w, extra) => ({ pts: P.flat(), w, seed: 7, brush: 'cybersigil', ...extra });
const line = (x0, y0, x1, y1, w, extra) => mk(Array.from({ length: 21 }, (_, i) => [x0 + (x1 - x0) * i / 20, y0 + (y1 - y0) * i / 20]), w, extra);
const arc = (w, sty) => mk(Array.from({ length: 31 }, (_, i) => [6 * Math.cos(i / 30 * Math.PI / 2), 6 * Math.sin(i / 30 * Math.PI / 2)]), w, sty ? { sty } : {});
const FIXTURES = () => [
  [arc(1, 'thorn|cross')],
  [arc(1, 'thorn|hook')],
  [arc(0.3, 'thorn|cross'), line(0, 8, 10, 8, 1)],
  [line(0, 0, 12, 0, 0.5, { sty: 'scroll|hook' })],
  [line(0, 0, 12, 0, 0.5, { sty: 'scroll|spiral' }), line(0, 3, 12, 3, 0.5)],
  [line(0, 0, 20, 0, 0.5, { sty: 'web|lobes' }), line(0, 3, 20, 3, 0.5, { sty: 'web|lobes' })],
  [line(0, 0, 60, 0, 1.2, { sty: 'thorn|spike|0.6' })],
  [line(0, 0, 20, 0, 1, { sty: 'bramble' }), line(10, 0, 10, 8, 1)],
  [line(0, 0, 20, 0, 1, { sty: 'spire' })],
];

test('Locks is defined', () => { assert.ok(Locks, 'window.Locks'); });

test('hash: stable, 16 hex chars, sensitive', () => {
  const a = Locks.hash('abc');
  assert.match(a, /^[0-9a-f]{16}$/);
  assert.strictEqual(Locks.hash('abc'), a);
  assert.notStrictEqual(Locks.hash('abd'), a);
  assert.match(Locks.hash(''), /^[0-9a-f]{16}$/);
  // pinned values: the algorithm is documented in locks.js and reproduced in Python (Task 11); these must never change
  assert.strictEqual(a, PINNED.abc);
  assert.strictEqual(Locks.hash(''), PINNED.empty);
  assert.strictEqual(Locks.hash('héllo ☃ 😀'), PINNED.uni);
});

test('takeSnapshot: shape and ids', () => {
  const s = Locks.takeSnapshot();
  assert.strictEqual(s.engine.src, win.TGBrush.toString());
  assert.strictEqual(s.helpers.src, win.TGHelpers.toString());
  assert.strictEqual(s.engine.id, Locks.hash(s.engine.src + s.helpers.src));
  assert.strictEqual(s.data.id, Locks.hash(s.data.json));
  const d = JSON.parse(s.data.json);
  assert.deepStrictEqual(Object.keys(d), ['OUTLINE_SEEDS', 'RIB_SEEDS', 'SNAP_BRAIN_TRAINED', 'SIGIL_SEEDS']);
  for (const k in d) assert.ok(d[k], k + ' captured');
  assert.deepStrictEqual(Locks.takeSnapshot(), s, 'deterministic');
});

test('build(takeSnapshot()) gives an engine on plug 1', () => {
  const e = Locks.build(Locks.takeSnapshot());
  assert.strictEqual(e.ENGINE_API, 1);
  assert.notStrictEqual(e, Locks.live(), 'a separate instance');
  assert.strictEqual(Locks.live(), Locks.live(), 'live() is one instance');
  assert.strictEqual(Locks.live().ENGINE_API, 1);
});

test('frozen engine grows the sigil fixtures exactly like the live one', () => {
  const s = Locks.takeSnapshot();
  const frozen = Locks.build({ engineSrc: s.engine.src, helpersSrc: s.helpers.src, data: JSON.parse(s.data.json) });
  const live = Locks.live();
  let grown = 0;
  for (const S0 of FIXTURES()) {
    const a = plain(live.sigilGrowth(S0, live.linkStrokes(S0)));
    const S1 = JSON.parse(JSON.stringify(S0));
    const b = plain(frozen.sigilGrowth(S1, frozen.linkStrokes(S1)));
    assert.deepStrictEqual(b, a);
    grown += a.length;
  }
  assert.ok(grown > 0, 'the fixtures grow something');
});

test('frozen engine reads its own data, not window', () => {
  const s = Locks.takeSnapshot(), data = JSON.parse(s.data.json);
  const e = Locks.build({ engineSrc: s.engine.src, helpersSrc: s.helpers.src, data });
  const n = plain(e.SEED_LIBS.map(l => [l.id, l.get().length]));
  assert.ok(n.find(r => r[0] === 'vine.needles')[1] > 0 && n.find(r => r[0] === 'rib.claws')[1] > 0 && n.find(r => r[0] === 'outline.holes')[1] > 0);
  const saved = [win.SIGIL_SEEDS, win.RIB_SEEDS, win.OUTLINE_SEEDS]; win.SIGIL_SEEDS = win.RIB_SEEDS = win.OUTLINE_SEEDS = undefined;
  try { assert.deepStrictEqual(plain(e.SEED_LIBS.map(l => [l.id, l.get().length])), n); }
  finally { [win.SIGIL_SEEDS, win.RIB_SEEDS, win.OUTLINE_SEEDS] = saved; }
});

test('an edited engine source changes only that engine', () => {
  const s = Locks.takeSnapshot();
  const from = 'size: num(1, 0.05, 4, 0.05)';
  // The same text is also on pencil (and others) ahead of round, so the edit is made in round's own entry.
  const at = s.engine.src.indexOf("\n  round: {"), i = s.engine.src.indexOf(from, at);
  assert.ok(at > 0 && i > at);
  const src2 = s.engine.src.slice(0, i) + 'size: num(2, 0.05, 4, 0.05)' + s.engine.src.slice(i + from.length);
  const edited = Locks.build({ engineSrc: src2, helpersSrc: s.helpers.src, data: JSON.parse(s.data.json) });
  assert.notStrictEqual(Locks.hash(src2 + s.helpers.src), s.engine.id, 'an edit is a new engine id');
  assert.strictEqual(edited.paramsOf({ type: 'pencil' }).size, 1, 'only round moved');
  const orig = Locks.build({ engineSrc: s.engine.src, helpersSrc: s.helpers.src, data: JSON.parse(s.data.json) });
  assert.strictEqual(edited.paramsOf({ type: 'round' }).size, 2);
  assert.strictEqual(orig.paramsOf({ type: 'round' }).size, 1);
  assert.strictEqual(Locks.live().paramsOf({ type: 'round' }).size, 1);
});

const PINNED = { abc: '7a91f9f91ac18c8d', empty: '488bdcb81aee8d83', uni: '8b0bc4e1599be5ed' };      // (cross-checked with a Python port)

// ---- Task 9: lock keys and the lock table (pure parts; IndexedDB is covered by the rig's locks mode) ----
const BRUSHES = () => plain(Locks.live().defaultBrushes());

test('keyOf: brushes without styles, Cyber sigil styles, Ribcage styles', () => {
  const B = BRUSHES(), k = st => Locks.keyOf(st, B);
  assert.strictEqual(k({ pts: [0, 0, 1, 1], w: 1 }), null, 'no brush: no key');
  assert.strictEqual(k({ brush: 'liquid' }), 'liquid');
  assert.strictEqual(k({ brush: 'ironwork', kind: 'knot' }), 'ironwork');
  assert.strictEqual(k({ brush: 'gone' }), 'gone', 'a brush not in the list keys by its id');
  assert.strictEqual(k({ brush: 'cybersigil' }), 'cybersigil|blade');
  assert.strictEqual(k({ brush: 'cybersigil', pc: 1 }), 'cybersigil|precise');
  assert.strictEqual(k({ brush: 'cybersigil', sty: 'bramble|auto|0.6' }), 'cybersigil|bramble');
  assert.strictEqual(k({ brush: 'cybersigil', sty: 'thorn|hook|0.6' }), 'cybersigil|thorn');
  assert.strictEqual(k({ brush: 'cybersigil', sty: 'snap|auto|0.6', pc: 1 }), 'cybersigil|snap', 'the style wins over pc');
  assert.strictEqual(k({ brush: 'cybersigil', sty: 'nosuch|x', pc: 1 }), 'cybersigil|precise', 'an unknown style falls back');
  assert.strictEqual(k({ brush: 'ribcage', sty: 'bands' }), 'ribcage|bands');
  assert.strictEqual(k({ brush: 'ribcage', sty: 'spines|weave' }), 'ribcage|spines', 'first segment of sty');
  assert.strictEqual(k({ brush: 'ribcage' }), 'ribcage|claws', 'no sty: the default ui.ribStyle');
  assert.strictEqual(Locks.keyOf({ brush: 'ribcage' }, B, 'mixed'), 'ribcage|mixed', 'default passed in');
  // a copy of a styled brush keys by its own id
  const copy = { ...plain(B.find(b => b.id === 'cybersigil')), id: 'mysigil' };
  assert.strictEqual(Locks.keyOf({ brush: 'mysigil', sty: 'spire|auto' }, [...B, copy]), 'mysigil|spire');
});

test('allKeys: one key per plain brush, every sigil and rib style', () => {
  const B = BRUSHES(), keys = Locks.allKeys(B);
  const sig = ['blade', 'precise', 'thorn', 'scroll', 'web', 'bramble', 'spire', 'marble', 'snap'].map(s => 'cybersigil|' + s);
  const rib = ['claws', 'bands', 'spines', 'mixed', 'ribwork'].map(s => 'ribcage|' + s);
  for (const k of [...sig, ...rib, 'liquid', 'signscript', 'sigil', 'ironwork', 'wingblade', 'outlinesketch', 'pencil', 'dotmatrix']) assert.ok(keys.includes(k), k);
  assert.ok(!keys.includes('cybersigil') && !keys.includes('ribcage'), 'styled brushes have no bare key');
  assert.strictEqual(new Set(keys).size, keys.length, 'no duplicates');
  assert.strictEqual(keys.length, B.length - 2 + sig.length + rib.length);
  // every key a stroke can produce is in allKeys
  for (const st of [{ brush: 'cybersigil', pc: 1 }, { brush: 'cybersigil', sty: 'web|cells' }, { brush: 'ribcage' }, { brush: 'pencil' }]) assert.ok(keys.includes(Locks.keyOf(st, B)));
});

test('lockAll: locks missing keys to the current snapshot, only adds', () => {
  const B = BRUSHES(), cur = Locks.current();
  const f = { brushes: B };                                   // a project with no locks field
  const n = Locks.lockAll(f);
  assert.strictEqual(n, Locks.allKeys(B).length);
  for (const k of Locks.allKeys(B)) assert.deepStrictEqual(plain(f.locks[k]), { engine: cur.engine.id, data: cur.data.id });
  assert.strictEqual(Locks.lockAll(f), 0, 'nothing missing the second time');
  f.locks.liquid = { engine: '0123456789abcdef', data: cur.data.id };
  f.brushes.push({ ...plain(B.find(b => b.id === 'pencil')), id: 'pencil2' });
  assert.strictEqual(Locks.lockAll(f), 1, 'a new brush is locked on sight');
  assert.strictEqual(f.locks.liquid.engine, '0123456789abcdef', 'an existing lock is kept');
  assert.ok(Locks.engineFor(cur.engine.id, cur.data.id), 'the locked snapshot is kept in memory');
  assert.strictEqual(Locks.engineFor(cur.engine.id, cur.data.id), Locks.engineFor(cur.engine.id, cur.data.id), 'built once');
  assert.strictEqual(Locks.engineFor('0123456789abcdef', cur.data.id), null, 'unknown engine: null');
});

test('lock / unlock / differs on the attached font; cleanLocks; embed + importEmbedded', async () => {
  const cur = Locks.current(), f = { brushes: BRUSHES(), locks: {} };
  Locks.attach(() => f, { ribDefault: 'claws' });
  Locks.lock('liquid');
  assert.deepStrictEqual(plain(f.locks.liquid), { engine: cur.engine.id, data: cur.data.id });
  assert.strictEqual(Locks.differs('liquid'), false);
  f.locks.pencil = { engine: '0123456789abcdef', data: cur.data.id };
  assert.strictEqual(Locks.differs('pencil'), true);
  Locks.unlock('pencil');
  assert.ok(!('pencil' in f.locks));
  assert.strictEqual(Locks.differs('pencil'), false, 'unlocked: live, nothing waiting');
  assert.deepStrictEqual(plain(Locks.cleanLocks({ ok: { engine: cur.engine.id, data: cur.data.id }, bad: { engine: 'x', data: cur.data.id }, 'no spaces': { engine: cur.engine.id, data: cur.data.id } })),
    { ok: { engine: cur.engine.id, data: cur.data.id } });
  assert.deepStrictEqual(plain(Locks.cleanLocks(undefined)), {});
  const emb = Locks.embed(f);
  assert.strictEqual(emb.engines[cur.engine.id], cur.engine.src);
  assert.strictEqual(emb.helpers[cur.engine.id], cur.helpers.src);
  assert.strictEqual(emb.data[cur.data.id], cur.data.json);
  // a tampered engine is refused (its id no longer matches its source)
  await Locks.importEmbedded({ engines: { 'fedcba9876543210': cur.engine.src }, helpers: { 'fedcba9876543210': cur.helpers.src } });
  assert.strictEqual(Locks.engineFor('fedcba9876543210', cur.data.id), null);
});

// ---- Task 10: each stroke drawn by its own engine (Locks.draw), keys, raw brushes ----
const letter = () => [
  { pts: [1, 0, 2.5, -5, 4, -9.5], w: 1.2, s: 1, seed: 11, brush: 'liquid' },
  { pts: [4, -9.5, 5.5, -5, 7, 0], w: 0.6, s: 1, seed: 12, brush: 'cybersigil' },
];
const inputOf = (strokes, brushes) => ({ strokes, mine: strokes.map(() => true), brushes, metrics: { ascent: 12, descent: 4, cap: 10, xh: 7 }, quick: true, brain: null, drag: null,
  ui: { ironParams: () => ({}), circuitParams: () => ({}) }, plain: () => {} });
const editSrc = (src, from, to) => { assert.ok(src.includes(from), 'edit text found'); return src.replace(from, to); };
const SIZE_FROM = 'for (const k in def.params) out[k] = node.params && node.params[k] !== undefined ? node.params[k] : def.params[k].def;';

test('draw: unlocked = live; a locked stroke draws with its frozen engine, the rest stays live', () => {
  const cur = Locks.current(), B = BRUSHES(), f = { brushes: B, locks: Object.create(null) };
  Locks.attach(() => f);
  const live = Locks.live();
  assert.deepStrictEqual(plain(Locks.draw(inputOf(letter(), B))), plain(live.drawGlyph(inputOf(letter(), B))), 'no locks: the live output as is');
  const src2 = editSrc(cur.engine.src, SIZE_FROM, SIZE_FROM + ' if (out.size !== undefined) out.size *= 1.25;');
  const snap2 = { engine: { src: src2, id: Locks.hash(src2 + cur.helpers.src) }, helpers: cur.helpers, data: cur.data };
  Locks.put(snap2);
  const edited = Locks.engineFor(snap2.engine.id, cur.data.id);
  assert.ok(edited);
  f.locks.liquid = { engine: snap2.engine.id, data: cur.data.id };
  const one = [letter()[0]];
  assert.deepStrictEqual(plain(Locks.draw(inputOf(one, B))), plain(edited.drawGlyph(inputOf(one, B))), 'a liquid stroke alone: the frozen engine output');
  assert.notDeepStrictEqual(plain(Locks.draw(inputOf(one, B))), plain(live.drawGlyph(inputOf(one, B))), 'the edit shows');
  const both = plain(Locks.draw(inputOf(letter(), B)));
  const a = plain(edited.drawGlyph({ ...inputOf(letter(), B), mine: [true, false] })), b = plain(live.drawGlyph({ ...inputOf(letter(), B), mine: [false, true] }));
  const flat = r => r.flatMap(p => p.contours).map(c => JSON.stringify(c)).sort();
  assert.deepStrictEqual(flat(both.pieces), flat(a.pieces.concat(b.pieces)), 'two engines: each draws its own strokes');
  assert.ok(both.pieces.every((p, i, all) => !i || all[i - 1].order <= p.order), 'pieces merged by drawing order');
  Locks.warnings.clear();
});

test('draw: a missing or throwing frozen engine falls back to live and warns', () => {
  const cur = Locks.current(), B = BRUSHES(), f = { brushes: B, locks: Object.create(null) };
  Locks.attach(() => f);
  const live = Locks.live(), one = [letter()[0]];
  Locks.warnings.clear();
  f.locks.liquid = { engine: 'aaaaaaaaaaaaaaaa', data: cur.data.id };
  assert.deepStrictEqual(plain(Locks.draw(inputOf(one, B))), plain(live.drawGlyph(inputOf(one, B))));
  assert.deepStrictEqual(plain([...Locks.warnings]), ['liquid']);
  Locks.warnings.clear();
  const bad = editSrc(cur.engine.src, 'function drawGlyph(input) {', "function drawGlyph(input) { throw new Error('boom');");
  const snapB = { engine: { src: bad, id: Locks.hash(bad + cur.helpers.src) }, helpers: cur.helpers, data: cur.data };
  Locks.put(snapB);
  f.locks.liquid = { engine: snapB.engine.id, data: cur.data.id };
  const warn = console.warn; console.warn = () => {};
  try { assert.deepStrictEqual(plain(Locks.draw(inputOf(one, B))), plain(live.drawGlyph(inputOf(one, B)))); }
  finally { console.warn = warn; }
  assert.deepStrictEqual(plain([...Locks.warnings]), ['liquid']);
  Locks.warnings.clear();
});

test('brushFor: unknown nodes left out and bridged, bad params dropped, a fitting brush passed as is', () => {
  const live = Locks.live(), odd = new Set();
  const b = { id: 'x', name: 'X', nodes: [{ id: 'a', type: 'stroke', params: {} }, { id: 'u', type: 'nosuch', params: { k: 1 } }, { id: 'v', type: 'nosuch2', params: {} }, { id: 'r', type: 'round', params: { size: 9 } }, { id: 'o', type: 'output', params: {} }],
    links: [{ from: 'a', to: 'u' }, { from: 'u', to: 'v' }, { from: 'v', to: 'r' }, { from: 'r', to: 'o' }] };
  const f = Locks.brushFor(live, b, odd);
  assert.deepStrictEqual(plain(f.nodes.map(n => n.type)), ['stroke', 'round', 'output']);
  assert.deepStrictEqual(plain(f.links), [{ from: 'r', to: 'o' }, { from: 'a', to: 'r' }]);
  assert.strictEqual(f.nodes[1].params.size, 9, 'out of range kept: params are never clamped');
  assert.ok(odd.has('x'));
  const p = { id: 'y', name: 'Y', nodes: [{ id: 'a', type: 'stroke', params: {} }, { id: 'r', type: 'round', params: { size: 'big' } }, { id: 'o', type: 'output', params: {} }], links: [] };
  assert.strictEqual(Locks.brushFor(live, p, new Set()).nodes[1].params.size, undefined, 'a param of the wrong type is dropped');
  const B = BRUSHES();
  assert.strictEqual(Locks.brushFor(live, B[0], new Set()), B[0], 'a brush that fits: the same object');
});

test('keys: ribcage with no sty keys by its ribs node style; tables have no prototype; bad keys are never locked', () => {
  const B = BRUSHES(), rib = B.find(b => b.id === 'ribcage'), rn = rib.nodes.find(n => n.type === 'ribs');
  rn.params = { ...rn.params, style: 'bands' };
  assert.strictEqual(Locks.keyOf({ brush: 'ribcage' }, B, 'mixed'), 'ribcage|bands', 'the node style wins over ui.ribStyle');
  assert.strictEqual(Locks.keyOf({ brush: 'ribcage', sty: 'spines' }, B), 'ribcage|spines', 'a stroke sty wins');
  const cur = Locks.current(), t = Locks.cleanLocks(JSON.parse('{"__proto__": {"engine": "' + cur.engine.id + '", "data": "' + cur.data.id + '"}, "constructor": 5}'));
  assert.strictEqual(Object.getPrototypeOf(t), null);
  assert.ok(Object.prototype.hasOwnProperty.call(t, '__proto__') && !('constructor' in t));
  const pencil = plain(B.find(b => b.id === 'pencil'));
  const f = { brushes: [...BRUSHES(), { ...pencil, id: 'has space' }, { ...pencil, id: 'constructor' }], locks: {} };
  Locks.lockAll(f);
  assert.strictEqual(Object.getPrototypeOf(f.locks), null, 'a plain table is converted');
  assert.ok(!('has space' in f.locks), 'a key outside KEY_RE is not locked');
  assert.ok(f.locks.constructor && f.locks.constructor.engine === cur.engine.id, 'constructor is an ordinary key');
});

test('snapInk keep: only the kept items are inked, all items shape the snapping', () => {
  const live = Locks.live();
  const items = [{ pts: [0, 0, 0, -5, 0, -10], w: 0.6, seed: 1, amount: 0.6 }, { pts: [0, -5, 3, -5, 6, -5], w: 0.6, seed: 2, amount: 0.6 }];
  const m = { ascent: 12, descent: 4, cap: 10, xh: 7 };
  assert.deepStrictEqual(plain(live.snapInk(items, { metrics: m, keep: [1] })), plain(live.snapInk(items, { metrics: m, only: 1 })));
  assert.deepStrictEqual(plain(live.snapInk(items, { metrics: m, keep: [0, 1] })), plain(live.snapInk(items, { metrics: m })));
  assert.notDeepStrictEqual(plain(live.snapInk(items, { metrics: m, keep: [1] })), plain(live.snapInk([items[1]], { metrics: m })), 'the other stroke still shapes it');
});

// ---- Task 10, fix round 1: safety band, warnings kept across a preload, malformed results, failed builds ----
test('band: wild raw params are moved into the safety band, near-range ones are kept; an iron pitch of 0 does not hang', () => {
  const live = Locks.live(), D = live.NODE_DEFS;
  assert.strictEqual(Locks.band(D.iron.params.pitch, 0), D.iron.params.pitch.min / 4, 'pitch 0 -> min / 4');
  assert.strictEqual(Locks.band(D.iron.params.pitch, 1e9), D.iron.params.pitch.max * 4);
  const cnt = D.droplets.params.count;
  assert.strictEqual(Locks.band(cnt, 1e9), cnt.min > 0 ? cnt.max * 4 : cnt.max + (cnt.max - cnt.min), 'a count is banded too');
  const line = D.outline.params.line;
  assert.ok(line.min > 0.0065, 'the Ribcage preset line is below the node min');
  assert.strictEqual(Locks.band(line, 0.0065), 0.0065, 'and survives the band');
  const rib = BRUSHES().find(b => b.id === 'ribcage');
  assert.strictEqual(Locks.brushFor(live, rib, new Set()), rib, 'the Ribcage preset is drawn as it is');
  // an Ironwork brush with pitch 0 (a hand-edited file): banded at draw time, so the draw finishes
  const B = BRUSHES(), iron = B.find(b => b.id === 'ironwork');
  live.ironNode(iron).params = { ...live.ironNode(iron).params, pitch: 0 };
  const fixed = Locks.brushFor(live, iron, new Set());
  assert.notStrictEqual(fixed, iron);
  assert.strictEqual(live.ironNode(fixed).params.pitch, D.iron.params.pitch.min / 4);
  const f = { brushes: B, locks: Object.create(null) };
  Locks.attach(() => f);
  const inp = { ...inputOf([{ pts: [1, 0, 1, -5, 1, -9.5], w: 0.5, s: 1, seed: 41, brush: 'ironwork' }, { pts: [1, -9.5, 4, -9.5, 7, -9.5], w: 0.5, s: 1, seed: 42, brush: 'ironwork' }], B),
    ui: { ironParams: b => live.paramsOf(live.ironNode(b)), circuitParams: () => ({}) } };
  const r = Locks.draw(inp);
  assert.ok(r.pieces.length > 0, 'drawn');
});

test('warnings: a preload keeps the warning of an engine still missing, drops one that now resolves', async () => {
  const cur = Locks.current(), B = BRUSHES(), f = { brushes: B, locks: Object.create(null) };
  Locks.attach(() => f);
  Locks.warnings.clear();
  f.locks.liquid = { engine: 'bbbbbbbbbbbbbbbb', data: cur.data.id };
  Locks.draw(inputOf([letter()[0]], B));
  assert.deepStrictEqual(plain([...Locks.warnings]), ['liquid']);
  await Locks.preload(f);              // (nothing can fetch it: still missing)
  assert.deepStrictEqual(plain([...Locks.warnings]), ['liquid'], 'kept across the preload (e.g. on save)');
  f.locks.liquid = { engine: cur.engine.id, data: cur.data.id };
  f.locks.pencil = { engine: 'cccccccccccccccc', data: cur.data.id };
  await Locks.preload(f);
  assert.deepStrictEqual(plain([...Locks.warnings]), [], 'liquid resolves now: cleared');
  Locks.warnings.clear();
});

test('a malformed frozen result falls back to live with a warning; a failed build is not retried', () => {
  const cur = Locks.current(), B = BRUSHES(), f = { brushes: B, locks: Object.create(null) };
  Locks.attach(() => f);
  const live = Locks.live(), one = [letter()[0]];
  Locks.warnings.clear();
  const bad = editSrc(cur.engine.src, 'function drawGlyph(input) {', 'function drawGlyph(input) { return { pieces: 5, cuts: null };');
  const snapB = { engine: { src: bad, id: Locks.hash(bad + cur.helpers.src) }, helpers: cur.helpers, data: cur.data };
  Locks.put(snapB);
  f.locks.liquid = { engine: snapB.engine.id, data: cur.data.id };
  const warn = console.warn; console.warn = () => {};
  try { assert.deepStrictEqual(plain(Locks.draw(inputOf(one, B))), plain(live.drawGlyph(inputOf(one, B)))); }
  finally { console.warn = warn; }
  assert.deepStrictEqual(plain([...Locks.warnings]), ['liquid']);
  Locks.warnings.clear();
  const broken = 'function () { throw new Error("no build"); }';
  const snapC = { engine: { src: broken, id: Locks.hash(broken + cur.helpers.src) }, helpers: cur.helpers, data: cur.data };
  Locks.put(snapC);
  const b0 = Locks.builds();
  assert.strictEqual(Locks.engineFor(snapC.engine.id, cur.data.id), null);
  assert.strictEqual(Locks.engineFor(snapC.engine.id, cur.data.id), null);
  assert.strictEqual(Locks.builds() - b0, 1, 'built once, not on every stroke');
});

// ---- Task 11: the disk mirror ----
test('hash parity: the engine id here is the id autoupdate.py computes (python autoupdate.py --print-id)', () => {
  const cp = require('child_process');
  const r = cp.spawnSync('python', [path.join(ROOT, 'autoupdate.py'), '--print-id'], { encoding: 'utf8', timeout: 60000 });
  assert.strictEqual(r.status, 0, 'python: ' + (r.stderr || r.error));
  const js = Locks.hash(win.TGBrush.toString() + win.TGHelpers.toString());
  assert.strictEqual(js, Locks.takeSnapshot().engine.id);
  assert.strictEqual(r.stdout.trim(), js, 'the python port of Locks.hash / the toString slicing disagrees with the page');
});

test('diskStatus: not synced with no server; synced against a working one; locking works either way', async () => {
  const cur = Locks.current(), f = { brushes: [{ id: 'pencil', nodes: [] }], locks: Object.create(null) };
  Locks.attach(() => f);
  assert.strictEqual(Locks.diskStatus, 'not synced to disk');
  // no python: every request fails
  ctx.fetch = () => Promise.reject(new Error('connection refused'));
  Locks.setDisk('http://127.0.0.1:47321');
  Locks.lock('pencil');
  assert.deepStrictEqual(plain(f.locks.pencil), { engine: cur.engine.id, data: cur.data.id }, 'locking works without a server');
  assert.strictEqual(await Locks.syncToDisk(), false);
  assert.strictEqual(Locks.diskStatus, 'not synced to disk');
  // a fake endpoint that remembers what it is given
  const disk = { engines: new Set(), data: new Set(), locks: null, posts: [] };
  ctx.fetch = async (url, o) => {
    const u = new URL(url), body = o && o.body ? JSON.parse(o.body) : null;
    const ok = (b, text) => ({ ok: true, status: 200, text: async () => text !== undefined ? text : JSON.stringify(b), json: async () => b });
    if (u.pathname === '/ping') return ok(null, 'ok');
    if (u.pathname === '/have') return ok({ engines: [...disk.engines], data: [...disk.data] });
    disk.posts.push(u.pathname);
    if (u.pathname === '/locks') disk.locks = body.locks;
    else { if (body.id) disk.engines.add(body.id); if (body.dataId) disk.data.add(body.dataId); }
    return ok({ ok: true });
  };
  assert.strictEqual(await Locks.syncToDisk(), true);
  assert.strictEqual(Locks.diskStatus, 'synced');
  assert.deepStrictEqual(plain(disk.locks), { pencil: { engine: cur.engine.id, data: cur.data.id } });
  assert.ok(disk.engines.has(cur.engine.id) && disk.data.has(cur.data.id));
  const n = disk.posts.length;
  assert.strictEqual(await Locks.syncToDisk(), true);
  assert.deepStrictEqual(disk.posts.slice(n), ['/locks'], 'what the disk has is not sent again');
  // an unlock is synced too; the status changes only when a sync result is known (no flicker to 'not synced' as it starts)
  Locks.unlock('pencil');
  assert.strictEqual(Locks.diskStatus, 'synced', 'unchanged while the sync runs');
  await Locks.syncToDisk();
  assert.deepStrictEqual(plain(disk.locks), {});
  assert.strictEqual(Locks.diskStatus, 'synced');
  // an engine the page cannot supply: not synced
  f.locks.liquid = { engine: 'cccccccccccccccc', data: cur.data.id };
  assert.strictEqual(await Locks.syncToDisk(), false);
  assert.strictEqual(Locks.diskStatus, 'not synced to disk');
  delete ctx.fetch;
  Locks.setDisk(null);
});

test('disk mirror: the token header is sent; a 403 reloads engines/token.js once and retries once; requests carry a 5 s limit', async () => {
  const cur = Locks.current(), f = { brushes: [{ id: 'pencil', nodes: [] }], locks: Object.create(null) };
  Locks.attach(() => f);
  Locks.setDisk('http://127.0.0.1:47321');
  win.TG_TOKEN = 'tok1';
  let valid = 'tok1', reloads = [];
  const seen = [];
  ctx.AbortSignal = { timeout: () => ({ aborted: false }) };
  ctx.document = {
    head: { appendChild(s) { reloads.push(s.src); win.TG_TOKEN = 'tok2'; setTimeout(() => s.onload && s.onload(), 0); } },
    createElement() { return { remove() {} }; },
  };
  ctx.fetch = async (url, o) => {
    const u = new URL(url), tok = o && o.headers && o.headers['X-Typegen-Token'];
    seen.push({ path: u.pathname, tok, signal: !!(o && o.signal) });
    const res = (code, text) => ({ ok: code < 300, status: code, text: async () => text, json: async () => JSON.parse(text) });
    if (u.pathname === '/ping') return res(200, 'ok');
    if (tok !== valid) return res(403, '{"ok":false}');
    if (u.pathname === '/have') return res(200, '{"engines":[],"data":[]}');
    return res(200, '{"ok":true}');
  };
  try {
    Locks.lock('pencil');
    assert.strictEqual(await Locks.syncToDisk(), true);
    assert.deepStrictEqual(reloads, [], 'a good token needs no reload');
    assert.ok(seen.filter(x => x.path !== '/ping').every(x => x.tok === 'tok1'), 'every /have and POST sends X-Typegen-Token');
    assert.ok(seen.every(x => x.signal), 'every request has an abort signal (5 s timeout)');
    // the watcher restarted: a new token; the old one gets 403 once, token.js is reloaded (cache-busted), the retry works
    valid = 'tok2'; win.TG_TOKEN = 'tok1'; seen.length = 0;
    assert.strictEqual(await Locks.syncToDisk(), true);
    assert.ok(reloads.length >= 1 && reloads.every(s => /^engines\/token\.js\?t=\d+$/.test(s)), 'reloaded: ' + reloads);
    assert.strictEqual(seen.filter(x => x.path === '/have' && x.tok === 'tok1').length, 1, 'the first /have used the old token');
    assert.strictEqual(seen.filter(x => x.path === '/have' && x.tok === 'tok2').length, 1, 'and was retried once with the new one');
    // a token nobody accepts: one reload and one retry per request, then "not synced" (no loop)
    valid = 'never'; reloads = []; seen.length = 0;
    assert.strictEqual(await Locks.syncToDisk(), false);
    assert.strictEqual(Locks.diskStatus, 'not synced to disk');
    assert.strictEqual(seen.filter(x => x.path === '/have').length, 2, '/have: tried, reloaded, retried, stopped');
    assert.strictEqual(reloads.length, 1);
  } finally { delete ctx.fetch; delete ctx.document; delete ctx.AbortSignal; delete win.TG_TOKEN; Locks.setDisk(null); }
});

test('disk mirror: a hung server does not leave the sync stuck', async () => {
  const f = { brushes: [{ id: 'pencil', nodes: [] }], locks: Object.create(null) };
  Locks.attach(() => f);
  Locks.setDisk('http://127.0.0.1:47321');
  ctx.AbortSignal = { timeout: () => ({ aborted: true }) };
  ctx.fetch = (url, o) => o.signal.aborted ? Promise.reject(new Error('timeout')) : new Promise(() => {});
  try {
    Locks.lock('pencil');
    assert.strictEqual(await Locks.syncToDisk(), false);
    assert.strictEqual(Locks.diskStatus, 'not synced to disk');
  } finally { delete ctx.fetch; delete ctx.AbortSignal; Locks.setDisk(null); }
});

// ---- Task 12: forks ----
const FORK_ID_T = 'fork-cybersigil-spire-1';
test('forks: cleanLocks accepts fork ids (and only well formed ones); data ids stay 16-hex', () => {
  const cur = Locks.current(), d = cur.data.id;
  const t = plain(Locks.cleanLocks({
    a: { engine: FORK_ID_T, data: d }, b: { engine: 'fork-Bad', data: d }, c: { engine: 'fork-' + 'a'.repeat(60), data: d }, e: { engine: 'fork-', data: d },
    f: { engine: 'fork-x', data: 'fork-x' }, g: { engine: 'fork-' + 'a'.repeat(59), data: d }, h: { engine: ['fork-a'], data: d } }));
  assert.deepStrictEqual(Object.keys(t).sort(), ['a', 'g']);
});

test('forks: applyForks moves a key from `from` to `to` only where it is locked to `from`, keeping the data id; lockAll and cleanLocks run it', () => {
  const cur = Locks.current(), d = cur.data.id, from = cur.engine.id, other = '0123456789abcdef';
  win.TG_FORKS = { 'cybersigil|spire': { from, to: FORK_ID_T }, liquid: { from: other, to: 'fork-liquid-1' }, 'bad|to': { from, to: 'Fork_1' }, 'bad|from': { from: 'zz', to: 'fork-z' } };
  try {
    const t = Object.create(null);
    t['cybersigil|spire'] = { engine: from, data: d };
    t['cybersigil|bramble'] = { engine: from, data: d };
    t.liquid = { engine: from, data: d };                  // locked to another engine than the fork's `from`
    t['bad|to'] = { engine: from, data: d };
    t['bad|from'] = { engine: from, data: d };
    Locks.applyForks(t);
    assert.deepStrictEqual(plain(t['cybersigil|spire']), { engine: FORK_ID_T, data: d });
    for (const k of ['cybersigil|bramble', 'liquid', 'bad|to', 'bad|from']) assert.deepStrictEqual(plain(t[k]), { engine: from, data: d }, k + ' unchanged');
    Locks.applyForks(t);
    assert.strictEqual(t['cybersigil|spire'].engine, FORK_ID_T, 'idempotent');
    // loading a project (cleanLocks) applies it
    const c = Locks.cleanLocks({ 'cybersigil|spire': { engine: from, data: d }, 'cybersigil|bramble': { engine: from, data: d } });
    assert.strictEqual(c['cybersigil|spire'].engine, FORK_ID_T);
    assert.strictEqual(c['cybersigil|bramble'].engine, from);
    // a new project / a migration (lockAll) too: every key locks to the current engine, the forked key to its fork
    const f = { brushes: BRUSHES(), locks: Object.create(null) };
    Locks.attach(() => f);
    Locks.lockAll(f);
    assert.strictEqual(f.locks['cybersigil|spire'].engine, FORK_ID_T);
    assert.strictEqual(f.locks['cybersigil|bramble'].engine, from);
    assert.strictEqual(f.locks['cybersigil|spire'].data, d, 'the data id is kept');
    // differs: a forked key is not the current engine; the others are
    assert.strictEqual(Locks.differs('cybersigil|spire'), true);
    assert.strictEqual(Locks.differs('cybersigil|bramble'), false);
  } finally { delete win.TG_FORKS; }
  assert.doesNotThrow(() => Locks.cleanLocks({}), 'no TG_FORKS: nothing to apply');
});

// a real fork: python autoupdate.py --fork on a temp copy of the app (the same files the CLI tests use), loaded the way a <script> would
function realFork(edit) {
  const cp = require('child_process'), os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgfork-'));
  try {
    for (const f of ['brushes.js', 'helpers.js', 'index.html', 'autoupdate.py']) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
    const py = (...a) => cp.execFileSync('python', [path.join(dir, 'autoupdate.py'), ...a], { encoding: 'utf8' }).trim();
    const id = py('--snapshot');
    fs.writeFileSync(path.join(dir, 'engines', 'locks.json'), JSON.stringify({ 'cybersigil|spire': { engine: id, data: '0123456789abcdef' } }));
    const file = py('--fork', 'cybersigil|spire');
    if (edit) fs.writeFileSync(file, edit(fs.readFileSync(file, 'utf8')));
    return { id, file, text: fs.readFileSync(file, 'utf8'), forks: fs.readFileSync(path.join(dir, 'engines', 'forks.js'), 'utf8') };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const loadScript = (text, name) => vm.runInContext(text, ctx, { filename: name });

test('forks: a fork file loads as real code; preload takes it without a hash; an unedited fork draws like the live engine, an edit changes only the forked key', async () => {
  const cur = Locks.current(), B = BRUSHES();
  const spireStroke = { pts: [1, 0, 2.5, -5, 4, -9.5], w: 0.3, s: 1, seed: 11, brush: 'cybersigil', sty: 'spire|auto|0.6' };
  const brambleStroke = { pts: [4, -9.5, 5.5, -5, 7, 0], w: 0.3, s: 1, seed: 12, brush: 'cybersigil', sty: 'bramble|auto|0.6' };
  const dump = r => JSON.stringify(r.pieces.map(p => p.contours));
  for (const edit of [null, t => { assert.ok(t.includes('(spire ? 0.72 : 1)')); return t.replace('(spire ? 0.72 : 1)', '(spire ? 0.5 : 1)'); }]) {
    await Locks.wipe();                                     // (a fresh page: nothing of the last fork in memory)
    const fk = realFork(edit);
    assert.match(fk.forks, /window\.TG_FORKS = \{/);
    delete win.TGEngines;
    loadScript(fk.text, 'fork.js');
    loadScript(fk.forks, 'forks.js');
    const forkId = Object.keys(win.TGEngines)[0];
    assert.strictEqual(forkId, FORK_ID_T);
    assert.strictEqual(win.TG_FORKS['cybersigil|spire'].from, cur.engine.id);
    const f = { brushes: B, locks: Object.create(null) };
    Locks.attach(() => f);
    Locks.lockAll(f);                                       // applies TG_FORKS
    assert.strictEqual(f.locks['cybersigil|spire'].engine, FORK_ID_T);
    assert.strictEqual(f.locks['cybersigil|bramble'].engine, cur.engine.id);
    Locks.warnings.clear();
    await Locks.preload(f);                                 // no DOM here: the fork is taken from window.TGEngines
    const e = Locks.engineFor(FORK_ID_T, cur.data.id);
    assert.ok(e && e.ENGINE_API === 1, 'the fork builds');
    // the fork engine's source is the function text, as in the file
    // (every engine here is a fresh instance: seed dealing carries over between draws on one instance, so each stroke is
    //  compared with the first draw of a freshly built current engine)
    const fresh = s => dump(Locks.build(cur).drawGlyph(inputOf([s], B)));
    const onlySpire = dump(Locks.draw(inputOf([spireStroke], B))), onlyBramble = dump(Locks.draw(inputOf([brambleStroke], B)));
    assert.strictEqual(Locks.warnings.size, 0);
    assert.strictEqual(onlyBramble, fresh(brambleStroke), 'the Bramble stroke is drawn by the current engine, untouched');
    if (!edit) assert.strictEqual(onlySpire, fresh(spireStroke), 'an unedited fork draws exactly as the engine it was copied from');
    else assert.notStrictEqual(onlySpire, fresh(spireStroke), 'the edited fork changes the Spire stroke');
    delete win.TG_FORKS;
  }
  delete win.TGEngines;
});

test('forks: syncToDisk never posts a fork engine (the server takes 16-hex ids only) and still reports synced', async () => {
  const cur = Locks.current(), f = { brushes: BRUSHES(), locks: Object.create(null) };
  Locks.attach(() => f);
  win.TGEngines = { [FORK_ID_T]: { id: FORK_ID_T, engine: function (h) { return Locks.live(); }, helpers: function () { return {}; } } };
  Locks.lock('liquid');
  f.locks['cybersigil|spire'] = { engine: FORK_ID_T, data: cur.data.id };
  const disk = { engines: new Set(), data: new Set(), locks: null, posts: [] };
  ctx.fetch = async (url, o) => {
    const u = new URL(url), body = o && o.body ? JSON.parse(o.body) : null;
    const ok = (b, text) => ({ ok: true, status: 200, text: async () => text !== undefined ? text : JSON.stringify(b), json: async () => b });
    if (u.pathname === '/ping') return ok(null, 'ok');
    if (u.pathname === '/have') return ok({ engines: [...disk.engines], data: [...disk.data] });
    disk.posts.push([u.pathname, body && body.id]);
    if (u.pathname === '/locks') disk.locks = body.locks;
    else { if (body.id) { assert.match(body.id, /^[0-9a-f]{16}$/, 'only snapshot ids are posted'); disk.engines.add(body.id); } if (body.dataId) disk.data.add(body.dataId); }
    return ok({ ok: true });
  };
  Locks.setDisk('http://127.0.0.1:47321');
  try {
    assert.strictEqual(await Locks.syncToDisk(), true);
    assert.strictEqual(Locks.diskStatus, 'synced');
    assert.ok(!disk.posts.some(p => p[1] === FORK_ID_T));
    assert.strictEqual(disk.locks['cybersigil|spire'].engine, FORK_ID_T, 'the lock table names the fork');
  } finally { delete ctx.fetch; Locks.setDisk(null); delete win.TGEngines; }
});

test('forks: export embeds a fork under its fork id; a declined fork is not stored (the key draws live, with a warning); an accepted one is', async () => {
  const cur = Locks.current(), B = BRUSHES(), f = { brushes: B, locks: Object.create(null) };
  Locks.attach(() => f);
  win.TGEngines = { [FORK_ID_T]: { id: FORK_ID_T, engine: new Function('return ' + cur.engine.src)(), helpers: new Function('return ' + cur.helpers.src)() } };
  await Locks.wipe();
  f.locks['cybersigil|spire'] = { engine: FORK_ID_T, data: cur.data.id };
  Locks.put(cur);
  await Locks.preload(f);
  const emb = Locks.embed(f);
  assert.strictEqual(emb.engines[FORK_ID_T], cur.engine.src, 'the fork is embedded under its fork id');
  assert.strictEqual(emb.helpers[FORK_ID_T], cur.helpers.src);
  await Locks.wipe();
  delete win.TGEngines;
  assert.deepStrictEqual(plain(await Locks.unknownEmbedded(emb)), [FORK_ID_T], 'a fork this browser has never seen is unknown');
  await Locks.importEmbedded(emb, { skip: [FORK_ID_T] });
  assert.strictEqual(Locks.engineFor(FORK_ID_T, cur.data.id), null, 'declined: not stored');
  Locks.warnings.clear();
  Locks.attach(() => f);
  Locks.draw(inputOf([{ pts: [1, 0, 2.5, -5, 4, -9.5], w: 0.3, s: 1, seed: 11, brush: 'cybersigil', sty: 'spire|auto|0.6' }], B));
  assert.ok(Locks.warnings.has('cybersigil|spire'), 'drawn live with the padlock warning');
  Locks.warnings.clear();
  await Locks.importEmbedded(emb);
  assert.ok(Locks.engineFor(FORK_ID_T, cur.data.id), 'accepted: stored under its fork id');
  assert.deepStrictEqual(plain(await Locks.unknownEmbedded(emb)), [], 'known once stored');
  Locks.warnings.clear();
});

// ---- Task 13: the padlock UI's hooks ----
test('unlock survives lockAll (autosave); lock takes the key back; the list is what the project file keeps', () => {
  const cur = Locks.current(), B = BRUSHES(), f = { brushes: B, locks: Object.create(null) };
  Locks.attach(() => f);
  Locks.lockAll(f);
  assert.ok(f.locks.liquid);
  Locks.unlock('liquid');
  assert.ok(!f.locks.liquid);
  assert.strictEqual(Locks.lockAll(f), 0, 'an unlocked key is not locked again on sight');
  assert.ok(!f.locks.liquid);
  assert.deepStrictEqual(plain(Locks.unlockedList(f)), ['liquid']);
  assert.deepStrictEqual(plain(Object.keys(Locks.cleanUnlocked(['liquid', 'no spaces', 5]))), ['liquid']);
  Locks.lock('liquid');
  assert.deepStrictEqual(plain(f.locks.liquid), { engine: cur.engine.id, data: cur.data.id });
  assert.deepStrictEqual(plain(Locks.unlockedList(f)), []);
});

test('onChange: a listener hears warnings and disk status changing, once per turn; off() stops it', async () => {
  const f = { brushes: BRUSHES(), locks: Object.create(null) };
  Locks.attach(() => f);
  let n = 0;
  const off = Locks.onChange(() => n++);
  f.locks.liquid = { engine: '0123456789abcdef', data: Locks.current().data.id };
  Locks.warnings.clear();
  Locks.draw(inputOf(letter(), f.brushes));
  Locks.draw(inputOf(letter(), f.brushes));
  await Promise.resolve(); await Promise.resolve();
  assert.strictEqual(n, 1, 'one call for a key warned (twice drawn)');
  off();
  Locks.unlock('liquid');
  await Promise.resolve(); await Promise.resolve();
  assert.strictEqual(n, 1, 'off: no more calls');
  Locks.warnings.clear();
});

test('warnings: the live engine meeting an unknown node does not warn; a frozen engine lacking the node type does', () => {
  const cur = Locks.current(), B = BRUSHES(), f = { brushes: B, locks: Object.create(null) };
  Locks.attach(() => f);
  const lq = B.find(b => b.id === 'liquid');
  lq.nodes = lq.nodes.concat([{ id: 'zz', type: 'futurenode', x: 0, y: 0, params: {} }]);
  Locks.warnings.clear();
  Locks.draw(inputOf(letter(), B));
  assert.deepStrictEqual(plain([...Locks.warnings]), [], 'live engine, unknown node: no padlock warning');
  Locks.warnings.clear();
});

// ---- Task 13 fix round 1: the import trust gate and forks already stored here ----
function fakeIDB(log) {       // just enough of indexedDB for locks.js: object stores that outlive Locks.wipe (memory) like a real profile; log: [op, store, key]
  const stores = { engines: new Map(), data: new Map() };
  return { open() {
    const rq = {};
    setTimeout(() => {
      rq.result = { objectStoreNames: { contains: () => true }, createObjectStore() {}, close() {},
        transaction(name) {
          const t = {}, st = stores[name];
          t.objectStore = () => ({ put(v, k) { if (log) log.push(['put', name, k]); st.set(k, v); setTimeout(() => t.oncomplete && t.oncomplete()); return {}; }, get(k) { if (log) log.push(['get', name, k]); const r = { result: st.get(k) }; setTimeout(() => t.oncomplete && t.oncomplete()); return r; } });
          return t;
        } };
      rq.onsuccess();
    });
    return rq;
  } };
}
test('trust: a fork stored in IndexedDB is known only with the same code; a different file is unknown, and even if accepted never overwrites it', async () => {
  const cur = Locks.current(), F = 'fork-trust-test';
  ctx.indexedDB = fakeIDB();
  try {
    await Locks.wipe();
    const mine = { engines: { [F]: cur.engine.src }, helpers: { [F]: cur.helpers.src } };
    await Locks.importEmbedded(mine);                      // the user's own fork: in memory and IndexedDB
    await Locks.wipe();                                    // a reload: memory empty, IndexedDB kept
    assert.deepStrictEqual(plain(await Locks.unknownEmbedded(mine)), [], 'same code: known');
    await Locks.wipe();
    const other = { engines: { [F]: cur.engine.src + '\n// from a file' }, helpers: { [F]: cur.helpers.src } };
    assert.deepStrictEqual(plain(await Locks.unknownEmbedded(other)), [F], 'different code: unknown, the trust question is asked');
    await Locks.wipe();
    await Locks.importEmbedded(other);                     // accepted: the local fork still wins
    assert.strictEqual((await Locks.get(F)).engine.src, cur.engine.src, 'IndexedDB still holds the local fork');
    const f = { brushes: BRUSHES(), locks: Object.create(null) };
    f.locks['cybersigil|spire'] = { engine: F, data: cur.data.id };
    assert.strictEqual(Locks.embed(f).engines[F], cur.engine.src, 'memory holds the local fork too');
    await Locks.wipe();
    await Locks.importEmbedded(other, { skip: [F] });       // declined: nothing changes
    assert.strictEqual((await Locks.get(F)).engine.src, cur.engine.src);
  } finally { delete ctx.indexedDB; await Locks.wipe(); }
});

// ---- final review fixes ----
// app.js's rawBrush, run here with the live engine as BR (it reads BR.NODE_DEFS and Locks.band)
function appFn(name) {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').replace(/\r\n/g, '\n'), i = src.indexOf('function ' + name + '('), j = src.indexOf('\n}\n', i);
  assert.ok(i >= 0 && j > i, name + ' found in app.js');
  return vm.runInContext('(function (BR, Locks) { return ' + src.slice(i, j + 2) + '; })', ctx)(Locks.live(), Locks);
}
const altOf = (cur, tag) => { const s = { engine: { src: cur.engine.src + '\n// ' + tag, id: '' }, helpers: cur.helpers, data: cur.data }; s.engine.id = Locks.hash(s.engine.src + s.helpers.src); return s; };
const fakeDisk = () => {
  const disk = { engines: new Set(), data: new Set(), locks: null, applied: null, posts: [] };
  disk.fetch = async (url, o) => {
    const u = new URL(url), body = o && o.body ? JSON.parse(o.body) : null;
    const ok = (b, text) => ({ ok: true, status: 200, text: async () => text !== undefined ? text : JSON.stringify(b), json: async () => b });
    if (u.pathname === '/ping') return ok(null, 'ok');
    if (u.pathname === '/have') return ok({ engines: [...disk.engines], data: [...disk.data] });
    disk.posts.push(u.pathname);
    if (u.pathname === '/locks') { disk.locks = body.locks; disk.applied = body.forksApplied; }
    else { if (body.id) disk.engines.add(body.id); if (body.dataId) disk.data.add(body.dataId); }
    return ok({ ok: true });
  };
  return disk;
};

test('final fix 1: a fork moves a key once; an explicit lock / unlock is never put back on it; a new fork applies once; the mirror posts the table as it draws', async () => {
  const cur = Locks.current(), from = cur.engine.id, K = 'cybersigil|spire';
  win.TG_FORKS = { [K]: { from, to: FORK_ID_T } };
  try {
    const f = { brushes: BRUSHES(), locks: Object.create(null) };
    Locks.attach(() => f);
    Locks.lockAll(f);
    assert.strictEqual(f.locks[K].engine, FORK_ID_T, 'applied');
    assert.deepStrictEqual(plain(f.forksApplied), { [K]: FORK_ID_T }, 'and recorded');
    Locks.lock(K);                                          // the user locks it again: onto the current engine (= the fork's from)
    assert.strictEqual(f.locks[K].engine, from);
    Locks.lockAll(f);                                       // the next autosave
    assert.strictEqual(f.locks[K].engine, from, 'lockAll does not move it back onto the fork');
    assert.strictEqual(Locks.cleanLocks(f.locks, f.forksApplied)[K].engine, from, 'nor does a reload (cleanLocks with the record)');
    // a key unlocked before the fork was applied: the unlock records it, a later lock stays on the current engine
    const g = { brushes: BRUSHES(), locks: Object.create(null) };
    Locks.attach(() => g);
    Locks.unlock(K);
    assert.deepStrictEqual(plain(g.forksApplied), { [K]: FORK_ID_T });
    Locks.lock(K);
    Locks.lockAll(g);
    assert.strictEqual(g.locks[K].engine, from, 'unlocked then locked: never re-forked');
    // a later --fork (a new `to`) applies once
    win.TG_FORKS = { [K]: { from, to: 'fork-cybersigil-spire-2' } };
    Locks.attach(() => f);
    Locks.lockAll(f);
    assert.strictEqual(f.locks[K].engine, 'fork-cybersigil-spire-2');
    assert.strictEqual(f.forksApplied[K], 'fork-cybersigil-spire-2');
    // the record is read back from a file, cleaned
    assert.deepStrictEqual(plain(Locks.cleanApplied({ [K]: 'fork-a', 'bad key': 'fork-b', liquid: 'Fork_1', pencil: 5 })), { [K]: 'fork-a' });
    assert.deepStrictEqual(plain(Locks.cleanApplied([1])), {});
    // the mirror posts the table as it draws (no forks re-applied) and the record
    Locks.lock(K);
    const disk = fakeDisk();
    ctx.fetch = disk.fetch;
    Locks.setDisk('http://127.0.0.1:47321');
    win.TG_FORKS = { [K]: { from, to: 'fork-cybersigil-spire-3' } };      // (a fork made since: the mirror must not apply it)
    assert.strictEqual(await Locks.syncToDisk(), true);
    assert.strictEqual(disk.locks[K].engine, from, 'posted as it draws');
    assert.deepStrictEqual(disk.applied, { [K]: 'fork-cybersigil-spire-2' });
    assert.strictEqual(f.locks[K].engine, from, 'the font is untouched by the sync');
  } finally { delete win.TG_FORKS; delete ctx.fetch; Locks.setDisk(null); }
});

test('final fix 1: the app saves and reads font.forksApplied (serialize / deserialize)', () => {
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(app, /o\.forksApplied = \{ \.\.\.font\.forksApplied \}/);
  assert.match(app, /f\.forksApplied = Locks\.cleanApplied\(o\.forksApplied\);\r?\n  f\.locks = Locks\.cleanLocks\(o\.locks, f\.forksApplied\);/);
});

test('final fix 2: each engine reads ironParams / circuitParams with its own paramsOf; the rest of ui is passed as given', () => {
  const cur = Locks.current(), B = BRUSHES(), f = { brushes: B, locks: Object.create(null) };
  Locks.attach(() => f);
  let src = editSrc(cur.engine.src, SIZE_FROM, SIZE_FROM + ' out.__frozen = 1;');
  src = editSrc(src, 'function drawGlyph(input) {', 'function drawGlyph(input) { globalThis.__seenUi = input.ui;');
  const snap = { engine: { src, id: Locks.hash(src + cur.helpers.src) }, helpers: cur.helpers, data: cur.data };
  Locks.put(snap);
  const frozen = Locks.engineFor(snap.engine.id, cur.data.id);
  f.locks.liquid = { engine: snap.engine.id, data: cur.data.id };
  const liveIron = () => ({ live: 1 }), inp = { ...inputOf([letter()[0]], B), ui: { ironParams: liveIron, circuitParams: liveIron, extra: 5 } };
  try {
    Locks.draw(inp);
    const seen = ctx.__seenUi, iron = B.find(b => b.id === 'ironwork'), circ = B.find(b => b.id === 'sigil');
    assert.ok(seen, 'the frozen engine drew');
    assert.strictEqual(seen.extra, 5, 'anything else app.js passes is kept');
    assert.notStrictEqual(seen.ironParams, liveIron);
    assert.strictEqual(seen.ironParams(iron).__frozen, 1, "iron params come from the frozen engine's paramsOf");
    assert.strictEqual(seen.circuitParams(circ).__frozen, 1, 'circuit params too');
    assert.deepStrictEqual(plain(seen.ironParams(iron)), plain(frozen.paramsOf(frozen.ironNode(iron))));
    assert.strictEqual(Locks.live().paramsOf(Locks.live().ironNode(iron)).__frozen, undefined, 'the live engine is not the edited one');
  } finally { delete ctx.__seenUi; Locks.warnings.clear(); }
});

test('final fix 3: Locks.draw hands back the carveInk to cut with: the drawing engine own for one engine, the live one for several', () => {
  const cur = Locks.current(), B = BRUSHES(), f = { brushes: B, locks: Object.create(null) }, live = Locks.live();
  Locks.attach(() => f);
  const r0 = Locks.draw(inputOf(letter(), B));
  assert.strictEqual(r0.carveInk, live.carveInk, 'no locks: live');
  assert.ok(!Object.keys(r0).includes('carveInk'), 'not enumerable (the result reads as before)');
  const alt = altOf(cur, 'carve');
  Locks.put(alt);
  const e = Locks.engineFor(alt.engine.id, cur.data.id);
  f.locks.liquid = { engine: alt.engine.id, data: cur.data.id };
  assert.strictEqual(Locks.draw(inputOf([letter()[0]], B)).carveInk, e.carveInk, 'one frozen engine: its own');
  assert.notStrictEqual(e.carveInk, live.carveInk);
  assert.strictEqual(Locks.draw(inputOf(letter(), B)).carveInk, live.carveInk, 'two engines: live');
  Locks.warnings.clear();
});

test('final fix 4: rawBrush keeps an option value this engine does not list; brushFor drops it per engine', () => {
  const rawBrush = appFn('rawBrush'), live = Locks.live();
  const b = rawBrush({ id: 'rb', name: 'Rb', nodes: [{ id: 's', type: 'stroke', params: {} }, { id: 'r', type: 'ribs', params: { style: 'futurestyle', side: 'left', bad: {} } }, { id: 'o', type: 'output', params: {} }], links: [{ from: 's', to: 'r' }, { from: 'r', to: 'o' }] });
  assert.strictEqual(b.nodes[1].params.style, 'futurestyle', 'kept raw');
  assert.strictEqual(b.nodes[1].params.side, 'left');
  assert.ok(!('bad' in b.nodes[1].params));
  assert.ok(!('style' in rawBrush({ id: 'rb', nodes: [{ id: 's', type: 'stroke' }, { id: 'r', type: 'ribs', params: { style: 'x'.repeat(41) } }, { id: 'o', type: 'output' }], links: [] }).nodes[1].params), 'over 40 chars: dropped');
  const fixed = Locks.brushFor(live, b, new Set());
  assert.ok(!('style' in fixed.nodes.find(n => n.id === 'r').params), 'the live engine does not have it: left out, so paramsOf gives its default');
  assert.strictEqual(live.paramsOf(fixed.nodes.find(n => n.id === 'r')).style, live.NODE_DEFS.ribs.params.style.def);
});

test('final fix 6: a preload that brings an engine in syncs to disk again (the first sync ran before it was in memory)', async () => {
  const cur = Locks.current(), f = { brushes: BRUSHES(), locks: Object.create(null) }, alt = altOf(cur, 'resync');
  ctx.indexedDB = fakeIDB();
  const disk = fakeDisk();
  try {
    await Locks.wipe();
    await Locks.put(alt);                                   // in IndexedDB...
    await Locks.wipe();                                     // ...but not in memory: a reload
    f.locks.liquid = { engine: alt.engine.id, data: cur.data.id };
    Locks.attach(() => f);
    ctx.fetch = disk.fetch;
    Locks.setDisk('http://127.0.0.1:47321');
    await Locks.preload(f);
    for (let i = 0; i < 200 && !disk.engines.has(alt.engine.id); i++) await new Promise(r => setTimeout(r, 2));
    assert.ok(disk.engines.has(alt.engine.id), 'the engine that arrived from IndexedDB was posted');
    assert.strictEqual(await Locks.syncToDisk(), true);
    assert.strictEqual(Locks.diskStatus, 'synced');
  } finally { delete ctx.fetch; Locks.setDisk(null); delete ctx.indexedDB; await Locks.wipe(); }
});

test('final fix M2: importEmbedded never replaces a 16-hex engine already here (memory or IndexedDB)', async () => {
  const cur = Locks.current(), alt = altOf(cur, 'm2'), fresh = altOf(cur, 'm2 fresh'), log = [];
  ctx.indexedDB = fakeIDB(log);
  const emb = s => ({ engines: { [s.engine.id]: s.engine.src }, helpers: { [s.engine.id]: s.helpers.src } });
  const puts = id => log.filter(x => x[0] === 'put' && x[1] === 'engines' && x[2] === id).length;
  try {
    await Locks.wipe();
    await Locks.put(alt);                                   // stored here before
    await Locks.wipe();                                     // a reload: only IndexedDB has it
    log.length = 0;
    await Locks.importEmbedded(emb(alt));
    assert.strictEqual(puts(alt.engine.id), 0, 'in IndexedDB: not written again');
    assert.strictEqual(Locks.embed({ locks: { liquid: { engine: alt.engine.id, data: cur.data.id } } }).engines[alt.engine.id], alt.engine.src, 'in memory, from the stored copy');
    await Locks.importEmbedded(emb(alt));
    assert.strictEqual(puts(alt.engine.id), 0, 'in memory: not written either');
    await Locks.importEmbedded(emb(fresh));
    assert.strictEqual(puts(fresh.engine.id), 1, 'an engine new here is stored');
  } finally { delete ctx.indexedDB; await Locks.wipe(); }
});

test('final fix M4 + M7: preload asks once per engine id; the current engine comes from memory when nothing else has it', async () => {
  const cur = Locks.current(), log = [], none = 'dddddddddddddddd';
  ctx.indexedDB = fakeIDB(log);
  try {
    await Locks.wipe();
    const f = { brushes: BRUSHES(), locks: Object.create(null) };
    for (const k of ['liquid', 'pencil', 'signscript']) f.locks[k] = { engine: none, data: cur.data.id };
    f.locks.dotmatrix = { engine: cur.engine.id, data: cur.data.id };
    Locks.attach(() => f);
    await Locks.preload(f);
    assert.strictEqual(log.filter(x => x[0] === 'get' && x[1] === 'engines' && x[2] === none).length, 1, 'one load for three keys on one engine');
    assert.ok(Locks.engineFor(cur.engine.id, cur.data.id), 'the current engine: from memory (IndexedDB and disk lack it)');
    const emb = Locks.embed({ locks: { dotmatrix: f.locks.dotmatrix } });
    assert.strictEqual(emb.engines[cur.engine.id], cur.engine.src, 'and it is in the export');
    assert.strictEqual(emb.data[cur.data.id], cur.data.json);
    Locks.warnings.clear();
    Locks.draw(inputOf([{ pts: [1, 0, 4, -9], w: 1, s: 1, seed: 3, brush: 'dotmatrix' }], f.brushes));
    assert.deepStrictEqual(plain([...Locks.warnings]), [], 'no false warning');
  } finally { delete ctx.indexedDB; Locks.warnings.clear(); await Locks.wipe(); }
});

// Thumbfix: the node editor's thumbnails (nodes-ui.js thumbPaint) are drawn with the engine the app passes, and fall back to live.
function nodeEditorHarness() {
  const rec = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : t[k] !== undefined ? t[k] : (t[k] = rec()), apply: () => rec(), set: (t, k, v) => { t[k] = v; return true; } });
  const mkEl = () => {
    const el = new Proxy({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, children: [], isConnected: true, clientWidth: 0, clientHeight: 0 }, {
      get: (t, k) => k in t ? t[k] : k === 'getContext' ? () => ctx2d : k === 'querySelectorAll' ? () => [] : k === 'getBoundingClientRect' ? () => ({ left: 0, top: 0 }) : typeof k === 'string' ? () => el : undefined,
    });
    return el;
  };
  const ctx2d = new Proxy({}, { get: (t, k) => k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8Array(w * h * 4) }) : k in t ? t[k] : () => {}, set: (t, k, v) => { t[k] = v; return true; } });
  const w = {};
  const c = vm.createContext({ window: w, console, performance, Math, Set, Map, WeakMap, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Int16Array, Uint32Array, Promise, setTimeout, clearTimeout,
    document: { querySelector: () => mkEl(), createElement: () => mkEl(), createElementNS: () => mkEl(), addEventListener() {}, body: mkEl(), elementFromPoint: () => null },
    Path2D: function () {}, ResizeObserver: function () { this.observe = () => {}; }, requestAnimationFrame: () => 1, localStorage: { getItem: () => null, setItem() {} } });
  w.addEventListener = w.removeEventListener = () => {};
  for (const f of ['outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'snap-brain-data.js', 'helpers.js', 'brushes.js', 'locks.js', 'nodes-ui.js'])
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  return w;
}

test('thumbfix: thumbPaint draws with the engine it is given, and falls back to live when that engine lacks a function or throws', () => {
  const w = nodeEditorHarness(), BR = w.Locks.live();
  const ui = w.TGNodeUI({ BR, toD: () => '', openPop() {}, toast() {}, checkpoint() {}, brushes: () => [], current: () => null, changed() {}, commit() {}, save() {} });
  const { thumbPaint } = ui._test;
  const calls = [], wrap = (fail, drop) => {
    const eng = { NODE_DEFS: BR.NODE_DEFS };
    for (const f of ['run', 'meltContours', 'metaContours', 'rimContours']) eng[f] = (...a) => { calls.push(f); if (fail === f) throw new Error('boom'); return BR[f](...a); };
    if (drop) delete eng[drop];
    return eng;
  };
  // 1) the provided engine does the drawing
  calls.length = 0;
  const pic = thumbPaint('round', {}, wrap());
  assert.ok(pic, 'a picture');
  assert.ok(calls.includes('run'), 'eng.run was called');
  // 2) a throwing engine: the live engine takes over (a picture still comes back, the editor is not broken)
  calls.length = 0;
  assert.doesNotThrow(() => assert.ok(thumbPaint('round', {}, wrap('run'))));
  assert.deepStrictEqual(calls, ['run'], 'the broken engine was tried once, then dropped');
  // 3) an engine missing a function
  calls.length = 0;
  assert.ok(thumbPaint('round', {}, wrap(null, 'rimContours')));
  assert.deepStrictEqual(calls, [], 'an engine without rimContours is not used at all');
  // 4) an engine without the node type, and no engine at all
  assert.ok(thumbPaint('round', {}, { ...wrap(), NODE_DEFS: {} }));
  assert.ok(thumbPaint('round', {}));
  assert.ok(thumbPaint('round', {}, BR), 'the live engine itself is the live path');
});

test('thumbfix: brushEng asks api.engineOf for the edited brush and never throws', () => {
  const w = nodeEditorHarness(), BR = w.Locks.live();
  const b = BR.defaultBrushes()[0], asked = [];
  const mk = engineOf => w.TGNodeUI({ BR, toD: () => '', openPop() {}, toast() {}, checkpoint() {}, brushes: () => [b], current: () => b.id, changed() {}, commit() {}, save() {}, engineOf });
  const ui1 = mk(x => { asked.push(x); return null; });
  ui1.refresh();
  assert.strictEqual(ui1._test.brushEng(), null, 'null = live');
  assert.ok(asked.length && asked.every(x => x === b || x.id === b.id), 'asked about the edited brush');
  const ui2 = mk(() => { throw new Error('x'); });
  ui2.refresh();
  assert.strictEqual(ui2._test.brushEng(), null, 'a throwing api.engineOf means live');
  assert.doesNotThrow(() => ui2.thumbs());
});
