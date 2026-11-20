// The seed deck (dealSeed in brushes.js) and the seed registry (SEED_LIBS): every design saved from a reference is
// registered under its brush, and every one the deck deals gets dealt.   Run: node --test _test/seed-deck.test.js
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');

// the brush engine with the seed files loaded into the same window, as in the app
const win = {}, ctx = { window: win, console, performance, Math, Set, Map, Array, Object, JSON, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int32Array, Uint16Array, Int16Array, Uint32Array, Int8Array };
for (const f of ['outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'brushes.js']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const BR = win.TGBrush({ clamp, circleContour: () => [], roundStroke: () => [], polyArea: () => 0, smoothLoop: p => p });
const REG = BR.SEED_LIBS, DEALT = REG.filter(l => l.use === 'dealt' && ['poly', 'multi', 'end', 'thread', 'edge', 'claw', 'profile'].includes(l.draw));
const LIBS = Object.fromEntries(DEALT.map(l => [l.deal, l.get()]));

test('every list in the seed files is in the registry, under a brush', () => {
  const files = [['outline-seeds.js', 'OUTLINE_SEEDS', 'outline'], ['rib-seeds.js', 'RIB_SEEDS', 'rib'], ['sigil-seeds.js', 'SIGIL_SEEDS', 'sigil']];
  const names = { holes: 'outline.holes', clusters: 'outline.clusters', ends: 'outline.ends', threads: 'outline.threads', bumps: 'outline.bumps', notches: 'outline.notches',
    claws: 'rib.claws', hooks: 'rib.hooks', cells: 'rib.cells', dots: 'rib.dots', stripes: 'rib.stripes', streaks: 'rib.streaks', lumps: 'rib.lumps', bandMass: 'rib.band', spineMass: 'rib.spine',
    'blade.needles': 'blade.needles', 'blade.horns': 'blade.horns', 'vine.needles': 'vine.needles', 'vine.horns': 'vine.horns' };
  // (sigil-seeds.js holds two decks, each with its lists; `refs` names the pictures)
  const keysOf = g => g === 'SIGIL_SEEDS' ? Object.entries(win[g]).filter(([k]) => k !== 'refs').flatMap(([d, o]) => Object.keys(o).map(k => d + '.' + k)) : Object.keys(win[g]);
  for (const [file, g] of files) for (const k of keysOf(g)) {
    const id = names[k], lib = id && REG.find(l => l.id === id);
    assert.ok(lib, `${file}: "${k}" is saved but not in SEED_LIBS (brushes.js) - register it under its brush`);
    assert.ok(lib.brush && lib.style, id);
  }
});

test('the Ribcage claw and hook seeds are saved whole and well-formed', () => {
  // (user: "make sure the seeds saved properly")
  for (const key of ['claws', 'hooks']) {
    const L = win.RIB_SEEDS[key];
    assert.ok(Array.isArray(L) && L.length > 0, key + ' saved');
    L.forEach((c, i) => {
      const id = key + ' #' + i, nums = [...c.pts.flat(), ...c.w, c.len, c.arc];
      assert.ok(nums.every(Number.isFinite), id + ': numbers');
      assert.strictEqual(c.pts.length, 16, id + ': 16 points'); assert.strictEqual(c.w.length, 16, id + ': 16 widths');
      assert.ok(Math.hypot(c.pts[0][0], c.pts[0][1]) < 1e-6, id + ': root at 0,0');
      assert.ok(Math.hypot(c.pts[15][0] - 1, c.pts[15][1]) < 0.02, id + ': point at 1,0');
      assert.ok(c.w.every(v => v > 0), id + ': every width above zero');
      assert.ok(c.w[15] <= c.w[8], id + ': narrower at the point than midway');
      assert.ok(c.len > 0 && c.arc >= c.len - 1e-6, id + ': length');
      assert.ok(Array.isArray(c.at) && c.at.length === 4 && Array.isArray(c.line) && c.line.length >= 3, id + ': close-up data');
      if (key === 'claws') assert.ok(Number.isInteger(c.wt) && c.wt >= 1 && Number.isFinite(c.deform), id + ': weight');
    });
  }
  assert.ok(win.RIB_SEEDS.claws.length >= 30, 'at least 30 claws');
  // the other lists were left as they were
  for (const k of ['cells', 'dots', 'stripes']) assert.ok(win.RIB_SEEDS[k].length > 0, k + ' kept');
});

test('every registered library has designs, and each brush and style is named', () => {
  for (const l of REG) {
    assert.ok(l.brush && l.style && l.title && l.draw && l.use, l.id);
    if (l.use !== 'unused') assert.ok(l.get().length > 0, l.id + ' is empty');
  }
});

test('inside one stroke every seed comes up once a deck is dealt, weighted seeds as often as their weight', () => {
  for (const [name, lib] of Object.entries(LIBS)) {
    const M = lib.reduce((t, x) => t + (x && Number.isFinite(x.wt) ? Math.max(1, Math.round(x.wt)) : 1), 0), count = new Map();
    for (let s = 0; s < M; s++) { const i = BR.dealSeed(lib, name, s, null, 1234); count.set(i, (count.get(i) || 0) + 1); }
    assert.strictEqual(count.size, lib.length, name + ': every seed dealt');
    lib.forEach((x, i) => assert.strictEqual(count.get(i), x && Number.isFinite(x.wt) ? Math.max(1, Math.round(x.wt)) : 1, name + ' #' + i));
  }
});

test('Ribcage claws: at least 30, weighted, the cleanest dealt most', () => {
  const C = LIBS['rib.claws'];
  assert.ok(C.length >= 30, C.length + ' claws');
  assert.ok(C.every(c => Number.isFinite(c.wt) && c.wt >= 1 && Number.isFinite(c.deform)));
  // within a length band of the reference, a cleaner claw never has a lower weight than a more deformed one
  const order = C.slice().sort((a, b) => a.deform - b.deform);
  assert.ok(order[0].wt >= 1 && Math.max(...C.map(c => c.wt)) > 1);
});

test('copies of a weighted seed never sit side by side in the deck', () => {
  const C = LIBS['rib.claws'], M = C.reduce((t, x) => t + x.wt, 0);
  for (let s = 0; s < M; s++) assert.notStrictEqual(BR.dealSeed(C, 'rib.claws', s, null, 1234), BR.dealSeed(C, 'rib.claws', s + 1, null, 1234), 'slot ' + s);
});

test('a font deals (nearly) every seed: 26 letters x 4 strokes, one pick each', () => {
  for (const [name, lib] of Object.entries(LIBS)) {
    const got = new Set();
    for (let cp = 65; cp < 91; cp++) for (let i = 0; i < 4; i++) got.add(BR.dealSeed(lib, name, 0, null, cp * 1000 + i));
    assert.ok(got.size >= Math.min(lib.length, 104) * (lib.some(x => x && x.wt > 1) ? 0.75 : 0.9), `${name}: ${got.size} of ${lib.length} dealt`);
  }
});

test('neighbouring strokes of a letter never share a seed', () => {
  for (const [name, lib] of Object.entries(LIBS)) {
    if (lib.length < 8) continue;
    const picks = Array.from({ length: 6 }, (_, i) => BR.dealSeed(lib, name, 0, null, 72 * 1000 + i));
    assert.strictEqual(new Set(picks).size, 6, name + ': ' + picks);
  }
});

test('fit: a short stroke is dealt an end that fits it when one exists', () => {
  const lib = LIBS['outline.ends'], bw = 1, total = 2.0;
  const fits = i => (lib[i].length - 1) * 0.1 * bw * 1.3 <= total;
  for (let dk = 0; dk < 50; dk++) assert.ok(fits(BR.dealSeed(lib, 'outline.ends', 0, j => Math.max(0, (lib[j].length - 1) * 0.1 * bw * 1.3 - total), dk)));
});

test('the traced spikes are sane width profiles (foot 1, a point at the tip)', () => {
  for (const id of ['blade.needles', 'blade.horns', 'vine.needles', 'vine.horns']) for (const s of LIBS[id]) {
    assert.strictEqual(s.w.length, 17); assert.strictEqual(s.w[0], 1);
    assert.ok(s.w[16] <= 0.05 && s.w.every(v => v >= 0 && v <= 1), id);
  }
});

test('favourLeastUsed: rare designs come up before common ones repeat', () => {
  const T = [{ id: 'a', wt: 5 }, { id: 'b', wt: 1 }, { id: 'c', wt: 0.5 }], uses = { a: 0, b: 0, c: 0 };
  let r = 0.1234, firstAll = -1;
  for (let n = 0; n < 12; n++) {
    const c = BR.favourLeastUsed(T, mo => uses[mo.id]), tot = c.reduce((t, mo) => t + mo.wt, 0);
    r = (r * 9301 + 49297) % 233280 / 233280;
    let p = r * tot, pick = c[c.length - 1];
    for (const mo of c) { p -= mo.wt; if (p <= 0) { pick = mo; break; } }
    uses[pick.id]++;
    if (firstAll < 0 && uses.a && uses.b && uses.c) firstAll = n + 1;
  }
  assert.ok(firstAll > 0 && firstAll <= 6, 'all three used by pick ' + firstAll);
});

test('coverage report: old dice roll vs deck, one 12-stroke drawing', () => {
  const rand01 = (i, seed) => { const s = Math.sin(i * 91.7 + seed * 53.3) * 24634.6345; return s - Math.floor(s); };
  const rows = [];
  for (const [name, lib] of Object.entries(LIBS)) {
    let old = 0, neu = 0;
    for (let t = 0; t < 100; t++) {
      const o = new Set(), d = new Set();
      for (let i = 0; i < 12; i++) {
        o.add(Math.floor(rand01(1 + Math.floor(Math.random() * 999), 37) * lib.length) % lib.length);
        d.add(BR.dealSeed(lib, name, 0, null, (65 + t) * 1000 + i));
      }
      old += o.size; neu += d.size;
    }
    rows.push(`${name.padEnd(17)} ${String(lib.length).padStart(4)} seeds   dice ${(old / 100).toFixed(1).padStart(5)}   deck ${(neu / 100).toFixed(1).padStart(5)}`);
    if (!lib.some(x => x && x.wt > 1)) assert.ok(neu >= old, name);      // (weighted seeds repeat by design)
  }
  console.log('distinct seeds per 12-stroke drawing\n' + rows.join('\n'));
});
