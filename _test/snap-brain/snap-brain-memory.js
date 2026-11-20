// Builds the Snap brain's memory from the per-stroke fixes that snap-brain-teach.js found by reward and punishment,
// picks how widely a memory reaches (memH), and checks it on the clean reference AND on unsteady redraws of the same
// letters (so it is recall of a stroke's shape, not of its exact points).
//   node _test/snap-brain/snap-brain-memory.js <brain.json> <out.json>
const fs = require('fs'), path = require('path');
const { BR, SET, evalBrain } = require('./snap-brain-node.js');
const OUT = path.join(__dirname, '..', '..', 'training-data', 'snap-brain'), D = JSON.parse(fs.readFileSync(path.join(OUT, 'snap-tune-set.json'), 'utf8'));
const W = JSON.parse(fs.readFileSync(path.join(OUT, process.argv[2]), 'utf8')), to = path.join(OUT, process.argv[3] || 'snap-brain-mem.json');
const lines = fs.readFileSync(path.join(OUT, 'snap-brain-teach-log.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)), fixes = lines.filter(l => l.type === 'fixes').pop().fixes;
// the memory: one entry per reference stroke that was given a fix
const mem = [];
SET.forEach((L, li) => {
  const items = L.strokes.map((s, i) => ({ pts: L.fit[i].pts.map(p => [(p[0] - 30) * D.PX, (p[1] - D.BASE) * D.PX]).flat(), w: 1 }));
  items.forEach((it, i) => { const add = Object.fromEntries(Object.entries(fixes[li][i]).filter(([, v]) => v)); if (Object.keys(add).length) mem.push({ key: BR.snapBrainOut.key(it, i, items.length, D.metrics).map(v => +v.toFixed(3)), add }); });
});
// unsteady hands: the reference strokes redrawn with drift, tremor and ends that miss (as _test/stress/snap-wobble.js)
const mk = seed => { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const wobbly = (P, seed, amp) => {
  const rnd = mk(seed), L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const waves = [0, 1, 2].map(() => ({ f: 2 + rnd() * 5, p: rnd() * 6.3, a: 0.5 + rnd() })), fine = { f: 25 + rnd() * 20, p: rnd() * 6.3 }, sh = [(rnd() - 0.5) * amp * 3, (rnd() - 0.5) * amp * 3];
  return P.map((q, i) => { const j = Math.min(i + 1, P.length - 1), k = Math.max(i - 1, 0), dx = P[j][0] - P[k][0], dy = P[j][1] - P[k][1], l = Math.hypot(dx, dy) || 1, u = L[i] * D.PX, o = amp * (waves.reduce((a, w) => a + w.a * Math.sin(u * w.f + w.p), 0) / 3 + 0.35 * Math.sin(u * fine.f + fine.p)); return [q[0] - dy / l * o + sh[0], q[1] + dx / l * o + sh[1]]; });
};
const orig = SET.map(L => L.fit.map(f => f.pts));
const withTakes = (seed, fn) => { SET.forEach((L, li) => L.fit.forEach((f, i) => { f.pts = wobbly(orig[li][i], seed * 97 + li * 13 + i, 0.15 / D.PX); })); const r = fn(); SET.forEach((L, li) => L.fit.forEach((f, i) => { f.pts = orig[li][i]; })); return r; };
const ev = (b, takes) => { if (!takes) return evalBrain(b); let m = 0, iou = 0; for (let t = 1; t <= takes; t++) { const r = withTakes(t, () => evalBrain({ ...b, id: b.id + 't' + t })); m += r.mean; iou += r.iouMean; } return { mean: m / takes, iouMean: iou / takes }; };
const plain = { id: 'nomem', W }, res = [];
const base = ev(plain), baseW = ev(plain, 3);
res.push({ memH: 'none', clean: +base.mean.toFixed(2), cleanIoU: +base.iouMean.toFixed(2), wobbly: +baseW.mean.toFixed(2), wobblyIoU: +baseW.iouMean.toFixed(2) });
let best = null;
for (const h of [0.08, 0.15, 0.25, 0.4]) {
  const b = { id: 'mem' + h, W, mem, memH: h }, c = ev(b), w = ev(b, 3);
  res.push({ memH: h, clean: +c.mean.toFixed(2), cleanIoU: +c.iouMean.toFixed(2), wobbly: +w.mean.toFixed(2), wobblyIoU: +w.iouMean.toFixed(2) });
  const sc = 0.5 * c.mean + 0.5 * w.mean; if (w.mean >= baseW.mean - 0.05 && (!best || sc > best.sc)) best = { sc, h };
}
console.log(JSON.stringify({ memories: mem.length, res }, null, 1));
if (best) { fs.writeFileSync(to, JSON.stringify({ W, mem, memH: best.h })); console.log('kept memH', best.h); }
