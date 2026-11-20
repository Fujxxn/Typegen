// Focused training of the Snap brain's memory on chosen letters, by reward and punishment.
//   node _test/snap-brain/snap-brain-focus.js <in.json> <out.json> <letters, e.g. d,o> <seconds> <seed>
// Works on the memory itself (what the app ships): for every stroke of the letter, its remembered body fix (move, bow,
// fill, tilt, turn, size, weight), each end's fix (lash length and angle, taper, thinning, weight) and each end's
// finish (rules, blunt, needle). Every try is drawn through the brain exactly as the app draws it and scored against
// the reference: better is a reward and stays, worse is a punishment and is undone. Coarse steps first, then finer.
const fs = require('fs'), path = require('path');
const { BR, SET, evalBrain } = require('./snap-brain-node.js');
const OUT = path.join(__dirname, '..', '..', 'training-data', 'snap-brain'), D = JSON.parse(fs.readFileSync(path.join(OUT, 'snap-tune-set.json'), 'utf8'));
const src = JSON.parse(fs.readFileSync(path.join(OUT, process.argv[2]), 'utf8')), to = path.join(OUT, process.argv[3]);
const letters = (process.argv[4] || 'd,o').split(','), secs = +(process.argv[5] || 500), seed = +(process.argv[6] || 1);
const logFile = path.join(OUT, 'snap-brain-focus-log.jsonl'), log = e => fs.appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), seed, ...e }) + '\n');
let rs = seed >>> 0 || 1; const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
const ADD = { dx: 1.5, dy: 1.5, bow: 1.2, swell: 0.5, tilt: 0.6, rot: 1, scale: 0.15, thick: 0.4 }, END = { lash: 2, taper: 1, tpow: 0.8, endw: 0.6, lang: 1 }, FINS = [undefined, null, 'stop', 'flick'];
const mem = src.mem.map(m => JSON.parse(JSON.stringify(m)));
let idc = 0; const brainNow = () => ({ id: 'f' + seed + '_' + (++idc), W: src.W, mem, memH: src.memH });
const t0 = Date.now(), left = () => secs * 1000 - (Date.now() - t0);
const res = {};
for (const ch of letters) {
  const li = SET.findIndex(L => L.id === 'c-' + ch), L = SET[li];
  // the memory entry of each stroke of this letter (made if it has none)
  const items = L.strokes.map((s, i) => ({ pts: L.fit[i].pts.map(p => [(p[0] - 30) * D.PX, (p[1] - D.BASE) * D.PX]).flat(), w: 1 }));
  const ent = items.map((it, i) => { const key = BR.snapBrainOut.key(it, i, items.length, D.metrics).map(v => +v.toFixed(3)); let m = mem.find(mm => mm.key.every((v, j) => Math.abs(v - key[j]) < 1e-3)); if (!m) { m = { key, add: {} }; mem.push(m); } m.end = m.end || [null, null]; return m; });
  const score = quick => evalBrain(brainNow(), false, quick, li).score;
  const start = evalBrain(brainNow(), false, false, li); let cur = score(true), rewards = 0, punishments = 0;
  // the knobs: [entry, getter, setter, kind, limit]
  const knobs = [];
  ent.forEach((m, si) => {
    for (const k in ADD) knobs.push({ si, name: 'body.' + k, get: () => m.add[k] || 0, set: v => { if (v) m.add[k] = v; else delete m.add[k]; }, lim: ADD[k] });
    for (const e of [0, 1]) {
      for (const k in END) knobs.push({ si, name: (e ? 'end.' : 'start.') + k, get: () => (m.end[e] && m.end[e][k]) || 0, set: v => { m.end[e] = m.end[e] || {}; if (v) m.end[e][k] = v; else delete m.end[e][k]; if (!Object.keys(m.end[e]).length) m.end[e] = null; }, lim: END[k] });
      knobs.push({ si, name: (e ? 'end' : 'start') + '.finish', fin: true, get: () => (m.fin ? m.fin[e] : undefined), set: v => { m.fin = m.fin || [undefined, undefined]; m.fin[e] = v; if (m.fin.every(x => x === undefined)) delete m.fin; } });
    }
  });
  const budget = secs * 1000 / letters.length, tl = Date.now();
  for (const frac of [0.3, 0.12, 0.05, 0.02]) {
    if (Date.now() - tl > budget) break;
    const order = knobs.map((k, i) => [rnd(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    for (const kn of order) {
      if (Date.now() - tl > budget) break;
      if (kn.fin) {
        if (frac !== 0.3) continue;
        const old = kn.get();
        for (const f of FINS) { if (f === old) continue; kn.set(f); const sc = score(true); if (sc > cur + 0.01) { rewards++; log({ type: 'reward', letter: ch, stroke: kn.si, mech: kn.name, from: String(old), to: String(f), gain: +(sc - cur).toFixed(3) }); cur = sc; break; } punishments++; kn.set(old); }
        continue;
      }
      for (const dir of rnd() < 0.5 ? [1, -1] : [-1, 1]) {
        let moved = false;
        for (let tries = 0; tries < 5; tries++) {
          const old = kn.get(), v = +(old + dir * frac * kn.lim).toFixed(4); if (Math.abs(v) > kn.lim) break;
          kn.set(v); const sc = score(true);
          if (sc > cur + 0.01) { rewards++; moved = true; log({ type: 'reward', letter: ch, stroke: kn.si, mech: kn.name, from: old, to: v, gain: +(sc - cur).toFixed(3) }); cur = sc; }
          else { punishments++; kn.set(old); break; }
        }
        if (moved) break;
      }
    }
    log({ type: 'pass', letter: ch, frac, quick: +cur.toFixed(3) });
  }
  const end = evalBrain(brainNow(), false, false, li).res[0];
  res[ch] = { from: +start.res[0].acc1.toFixed(2), to: +end.acc1.toFixed(2), iouFrom: +start.res[0].iou.toFixed(2), iou: +end.iou.toFixed(2), rewards, punishments };
}
fs.writeFileSync(to, JSON.stringify({ W: src.W, mem, memH: src.memH }));
console.log(JSON.stringify({ seed, res }));
