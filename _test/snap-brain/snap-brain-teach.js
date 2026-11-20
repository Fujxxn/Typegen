// Mistake-driven teaching for the Snap brain, in two stages.
//   node _test/snap-brain/snap-brain-teach.js <from.json> <to.json> [seconds]
// 1. The fix for each stroke: stroke by stroke, the trainer tries moving it, bowing it, filling it out or slimming it,
//    tilting its weight. A try that makes its letter match the reference better is rewarded and kept; one that makes it
//    worse is punished and undone. What is left is the ideal fix for every stroke of every letter.
// 2. The rule: the brain learns to predict those fixes from what it reads in a stroke (ridge regression on its
//    features), so they carry over to strokes it has never seen. The rule is kept only if the letters match better.
// Every reward and punishment goes to training-data/snap-brain/snap-brain-teach-log.jsonl.
const fs = require('fs'), path = require('path');
const { BR, SET, evalBrain, mistakes } = require('./snap-brain-node.js');
const OUT = path.join(__dirname, '..', '..', 'training-data', 'snap-brain'), from = path.join(OUT, process.argv[2]), to = path.join(OUT, process.argv[3] || 'snap-brain-taught.json'), secs = +(process.argv[4] || 500);
const logFile = path.join(OUT, 'snap-brain-teach-log.jsonl'), log = e => fs.appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), ...e }) + '\n');
const sz = BR.snapBrainOut.size, ADDS = sz.adds, LIM = { dx: 0.8, dy: 0.8, bow: 0.8, swell: 0.35, tilt: 0.35 };
const W0 = JSON.parse(fs.readFileSync(from, 'utf8'));
const brain = (W, id) => ({ id, W });
const D = JSON.parse(fs.readFileSync(path.join(OUT, 'snap-tune-set.json'), 'utf8'));
const scoreL = (li, adds, quick) => { const r = evalBrain(brain(W0, 'base'), false, quick, li, adds); return r.score; };
// ---- 1. per-stroke fixes ----
const t0 = Date.now(), fixes = SET.map(L => L.strokes.map(() => Object.fromEntries(ADDS.map(k => [k, 0]))));
let rewards = 0, punishments = 0;
for (let pass = 0; pass < 3 && Date.now() - t0 < secs * 1000 * 0.85; pass++) {
  for (let li = 0; li < SET.length; li++) {
    let cur = scoreL(li, fixes[li], true);
    for (let si = 0; si < SET[li].strokes.length; si++) for (const k of ADDS) for (const step of [0.25, 0.1]) for (const dir of [1, -1]) {
      if (Date.now() - t0 > secs * 1000 * 0.85) break;
      for (let tries = 0; tries < 4; tries++) {
        const old = fixes[li][si][k], v = +(old + dir * step * LIM[k]).toFixed(3); if (Math.abs(v) > LIM[k]) break;
        fixes[li][si][k] = v; const sc = scoreL(li, fixes[li], true);
        if (sc > cur + 0.01) { rewards++; log({ type: 'reward', letter: SET[li].id.slice(2), stroke: si, mech: k, from: old, to: v, gain: +(sc - cur).toFixed(3) }); cur = sc; }
        else { punishments++; fixes[li][si][k] = old; break; }
      }
    }
  }
}
const ideal = evalBrain(brain(W0, 'ideal-check'), false, false, null, null), withFix = (() => { const res = SET.map((L, li) => evalBrain(brain(W0, 'f' + li), false, false, li, fixes[li]).res[0]); const mean = res.reduce((a, r) => a + r.acc1, 0) / res.length, iou = res.reduce((a, r) => a + r.iou, 0) / res.length; return { mean, iou, res }; })();
log({ type: 'fixes', rewards, punishments, before: +ideal.mean.toFixed(2), withPerStrokeFixes: +withFix.mean.toFixed(2), iou: +withFix.iou.toFixed(2), fixes });
// ---- 2. the rule: features -> fix, by ridge regression ----
const X = [], Y = Object.fromEntries(ADDS.map(k => [k, []]));
SET.forEach((L, li) => {
  const items = L.strokes.map((s, i) => ({ pts: L.fit[i].pts.map(p => [(p[0] - 30) * D.PX, (p[1] - D.BASE) * D.PX]).flat(), w: L.fit[i].wpx ? L.fit[i].wpx * D.PX / D.weight : (s.w || 1.65) }));
  items.forEach((it, i) => { X.push(BR.snapBrainOut({ W: {} }, it, i, items.length, D.metrics, BR.SNAP).f); for (const k of ADDS) Y[k].push(fixes[li][i][k]); });
});
const solve = (X, y, lam) => {      // (X^T X + lam I) w = X^T y
  const n = X[0].length, A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  X.forEach((x, r) => { for (let i = 0; i < n; i++) { b[i] += x[i] * y[r]; for (let j = 0; j < n; j++) A[i][j] += x[i] * x[j]; } });
  for (let i = 0; i < n; i++) A[i][i] += lam;
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } }
  const w = new Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * w[c]; w[i] = s / A[i][i]; } return w;
};
let best = { W: W0, r: ideal, lam: null };
for (const lam of [0.05, 0.2, 0.5, 1, 2, 5]) {
  const W = { ...W0 }; for (const k of ADDS) { const w = solve(X, Y[k], lam), old = W0[k] || new Array(w.length).fill(0); W[k] = w.map((v, i) => +((old[i] || 0) + v).toFixed(4)); }
  const r = evalBrain(brain(W, 'lam' + lam));
  log({ type: r.score > best.r.score ? 'reward' : 'punish', stage: 'rule', lam, mean: +r.mean.toFixed(2), iou: +r.iouMean.toFixed(2), score: +r.score.toFixed(3) });
  if (r.score > best.r.score) best = { W, r, lam };
}
fs.writeFileSync(to, JSON.stringify(best.W));
console.log(JSON.stringify({ rewards, punishments, start: { mean: +ideal.mean.toFixed(2), iou: +ideal.iouMean.toFixed(2) }, perStrokeFixes: { mean: +withFix.mean.toFixed(2), iou: +withFix.iou.toFixed(2), res: withFix.res.map(x => x.id.slice(2) + ' ' + x.acc1.toFixed(1)).join(', ') }, learnedRule: { lam: best.lam, mean: +best.r.mean.toFixed(2), iou: +best.r.iouMean.toFixed(2), res: best.r.res.map(x => x.id.slice(2) + ' ' + x.acc1.toFixed(1) + '/' + x.iou.toFixed(1)).join(', ') } }));
