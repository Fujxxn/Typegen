// Per-end teaching for the Snap brain's memory, by reward and punishment (like snap-brain-teach.js, for the ends).
//   node _test/snap-brain/snap-brain-teach-ends.js <mem-brain.json> <out.json> [seconds]
// For every end of every reference stroke the trainer tries a longer or shorter lash, a turned lash, a taper reaching
// further or less far, thinning earlier or later, a heavier or lighter end. A try that makes the letter match better
// is rewarded and kept; one that makes it worse is punished and undone. The fixes found go into the brain's memory,
// beside each stroke's body fix, and the memory's reach is re-checked on clean and unsteady letters.
const fs = require('fs'), path = require('path');
const { BR, SET, evalBrain } = require('./snap-brain-node.js');
const OUT = path.join(__dirname, '..', '..', 'training-data', 'snap-brain'), D = JSON.parse(fs.readFileSync(path.join(OUT, 'snap-tune-set.json'), 'utf8'));
const src = JSON.parse(fs.readFileSync(path.join(OUT, process.argv[2]), 'utf8')), to = path.join(OUT, process.argv[3] || 'snap-brain-mem2.json'), secs = +(process.argv[4] || 450);
const logFile = path.join(OUT, 'snap-brain-teach-log.jsonl'), log = e => fs.appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), stage: 'ends', ...e }) + '\n');
const STEP = { lash: 0.3, taper: 0.25, tpow: 0.2, endw: 0.15, lang: 0.25 }, LIM = { lash: 1.5, taper: 1, tpow: 0.8, endw: 0.6, lang: 1 };
const brain = { id: 'te', W: src.W, mem: src.mem, memH: src.memH };
const ends = SET.map(L => L.strokes.map(() => [{}, {}]));
const scoreL = (li, quick) => evalBrain(brain, false, quick, li, null, ends[li]).score;
const t0 = Date.now(); let rewards = 0, punishments = 0;
for (let pass = 0; pass < 2 && Date.now() - t0 < secs * 1000; pass++) for (let li = 0; li < SET.length; li++) {
  let cur = scoreL(li, true);
  for (let si = 0; si < SET[li].strokes.length; si++) for (const e of [0, 1]) for (const k of Object.keys(STEP)) for (const dir of [1, -1]) {
    if (Date.now() - t0 > secs * 1000) break;
    for (let tries = 0; tries < 4; tries++) {
      const o = ends[li][si][e], old = o[k] || 0, v = +(old + dir * STEP[k]).toFixed(3); if (Math.abs(v) > LIM[k]) break;
      o[k] = v; const sc = scoreL(li, true);
      if (sc > cur + 0.01) { rewards++; log({ type: 'reward', letter: SET[li].id.slice(2), stroke: si, end: e, mech: k, from: old, to: v, gain: +(sc - cur).toFixed(3) }); cur = sc; }
      else { punishments++; if (old) o[k] = old; else delete o[k]; break; }
    }
  }
}
// into the memory: every reference stroke, its body fix (as before) and its end fixes
const mem = [];
SET.forEach((L, li) => {
  const items = L.strokes.map((s, i) => ({ pts: L.fit[i].pts.map(p => [(p[0] - 30) * D.PX, (p[1] - D.BASE) * D.PX]).flat(), w: 1 }));
  items.forEach((it, i) => {
    const key = BR.snapBrainOut.key(it, i, items.length, D.metrics).map(v => +v.toFixed(3)), old = src.mem.find(mm => mm.key.every((v, j) => Math.abs(v - key[j]) < 1e-3));
    const end = ends[li][i].map(o => Object.keys(o).length ? o : null);
    if (old || end.some(Boolean)) mem.push({ key, add: old ? old.add : {}, ...(end.some(Boolean) ? { end } : {}) });
  });
});
const clean = memH => { const r = evalBrain({ id: 'c' + memH + Math.random(), W: src.W, mem, memH }); return r; };
const before = evalBrain({ id: 'before', W: src.W, mem: src.mem, memH: src.memH }), after = clean(src.memH);
log({ type: after.score > before.score ? 'reward' : 'punish', note: 'end fixes into memory', rewards, punishments, before: +before.mean.toFixed(2), after: +after.mean.toFixed(2), iou: +after.iouMean.toFixed(2) });
if (after.score > before.score) fs.writeFileSync(to, JSON.stringify({ W: src.W, mem, memH: src.memH }));
console.log(JSON.stringify({ rewards, punishments, before: { mean: +before.mean.toFixed(2), iou: +before.iouMean.toFixed(2) }, after: { mean: +after.mean.toFixed(2), min: +after.min.toFixed(2), iou: +after.iouMean.toFixed(2), res: after.res.map(x => x.id.slice(2) + ' ' + x.acc1.toFixed(1) + '/' + x.iou.toFixed(1)).join(', ') }, saved: after.score > before.score }));
