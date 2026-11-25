#!/usr/bin/env node
/* Is the live engine (brushes.js + helpers.js) the same as a frozen one, number for number? For speed work on the
   engine, where the drawing must not change at all: every regression case (_test/regress/cases.js) is drawn by both,
   finished and as a stroke in hand (quick, the last stroke being drawn), and the outlines are compared exactly.
     node _test/tools/engine-same.js                     against the engine the user's locks use most
     node _test/tools/engine-same.js --engine <id>       against engines/<id>.js
     node _test/tools/engine-same.js --fast              the frozen engine against itself as it runs in the app, its heavy
                                                         functions handed to engine-fast.js (finished drawings only: a
                                                         stroke in hand is drawn cluster by cluster there)
     node _test/tools/engine-same.js --only rib,sigil    cases whose id contains one of these
     node _test/tools/engine-same.js --reps 5            draw each case 5 times for the timings
   Prints each case's time for both engines, and exits 1 on any difference. Cases that need the app's Ironwork or
   Circuit settings are left out (they are not drawn by the engine alone). */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const args = process.argv.slice(2), opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };

function mostLocked() {
  try {
    const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'engines', 'locks.json'), 'utf8')), L = t.locks || t, n = {};
    for (const k in L) if (L[k] && /^[0-9a-f]{16}$/.test(L[k].engine)) n[L[k].engine] = (n[L[k].engine] || 0) + 1;
    return Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
  } catch (e) { return null; }
}
const ENGINE = opt('engine') || mostLocked();
if (!ENGINE) { console.error('no frozen engine named (--engine <id>) and none found in engines/locks.json'); process.exit(2); }
const REPS = +(opt('reps') || 1), ONLY = opt('only') ? opt('only').split(',') : null;

// the page's globals the engine scripts use
const sandbox = () => { const w = {}; return Object.assign(w, { window: w, console, performance, Math, Set, Map, WeakMap, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Int16Array, Uint32Array, Number, String, Boolean, Symbol, Error, isFinite, parseFloat, parseInt }); };
function frozen(id) {
  const w = sandbox();
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'engines', id + '.js'), 'utf8'), w);
  const e = w.TGEngines[id], dataFile = fs.readdirSync(path.join(ROOT, 'engines')).find(f => f.endsWith('.data.js'));
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'engines', dataFile), 'utf8'), w);
  const data = Object.values(w.TGEngineData)[0];
  const factory = vm.runInNewContext('(' + e.src + ')', w), helpers = vm.runInNewContext('(' + e.helpersSrc + ')', w)();
  return { br: factory({ ...helpers, data }), data };
}
function liveEngine(data) {
  const w = sandbox();
  for (const f of ['helpers.js', 'brushes.js']) vm.runInNewContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), w, { filename: f });
  return w.TGBrush({ ...w.TGHelpers(), data });
}

const FAST = args.includes('--fast');
function frozenFast(id) {
  const F = require(path.join(ROOT, 'engine-fast.js')).TGEngineFastFactory(), w = sandbox();
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'engines', id + '.js'), 'utf8'), w);
  const e = w.TGEngines[id], src = F.patch(e.src), helpers = vm.runInNewContext('(' + e.helpersSrc + ')', w)();
  console.log('handed over: ' + F.patch.did.join(', '));
  return F.wire(vm.runInNewContext('(' + src + ')', w)({ ...helpers, data: A.data, fast: F.kit }));
}
const A = frozen(ENGINE), B = { br: FAST ? frozenFast(ENGINE) : liveEngine(A.data) };
const cases = require(path.join(ROOT, '_test', 'regress', 'cases.js')).filter(c => !ONLY || ONLY.some(o => c.id.includes(o)));
const metrics = { ascent: 12, descent: 4, cap: 10, xh: 7 };
const ui = { ironParams: () => { throw new Error('needs the app'); }, circuitParams: () => { throw new Error('needs the app'); } };
const r6 = v => (typeof v === 'number' ? (Number.isFinite(v) ? v : String(v)) : v);
function drawWith(br, c, inHand) {
  const brushes = br.defaultBrushes(), strokes = JSON.parse(JSON.stringify(c.strokes));
  const hand = inHand ? strokes[strokes.length - 1] : null;
  br.setQuick(false);
  const t0 = performance.now();
  let res;
  for (let i = 0; i < REPS; i++) res = br.drawGlyph({ strokes, mine: strokes.map(() => true), brushes, metrics, quick: !!inHand, brain: null, drag: hand ? { k: 'brush', st: hand } : null, ui, plain: () => {} });
  const ms = (performance.now() - t0) / REPS;
  return { ms, text: JSON.stringify({ pieces: res.pieces, cuts: res.cuts, drilled: res.drilled }, (k, v) => r6(v)) };
}
let diff = 0, ta = 0, tb = 0;
const rows = [];
for (const c of cases) for (const inHand of FAST ? [false] : [false, true]) {
  const name = c.id + (inHand ? ' (in hand)' : '');
  let a, b;
  try { a = drawWith(A.br, c, inHand); } catch (e) { if (/needs the app/.test(e.message)) continue; a = { ms: 0, text: 'threw ' + e.message }; }
  try { b = drawWith(B.br, c, inHand); } catch (e) { b = { ms: 0, text: 'threw ' + e.message }; }
  const same = a.text === b.text;
  if (!same) { diff++; let i = 0; while (a.text[i] === b.text[i]) i++; rows.push(`DIFF ${name}: at char ${i}: ${a.text.slice(Math.max(0, i - 60), i + 60)}  vs  ${b.text.slice(Math.max(0, i - 60), i + 60)}`); }
  ta += a.ms; tb += b.ms;
  rows.push(`${same ? 'same' : 'DIFF'} ${name.padEnd(34)} ${a.ms.toFixed(1).padStart(8)} ms -> ${b.ms.toFixed(1).padStart(8)} ms`);
}
console.log(rows.join('\n'));
console.log(`engine ${ENGINE} vs live: ${diff ? diff + ' DIFFERENT' : 'all the same'}; total ${ta.toFixed(0)} ms -> ${tb.toFixed(0)} ms`);
process.exit(diff ? 1 : 0);
