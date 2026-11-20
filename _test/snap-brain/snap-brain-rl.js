// Reward-and-punishment training for the Snap brain, against the reference letters.
//   node _test/snap-brain/snap-brain-rl.js <seconds> <seed> <from.json> <to.json>
// Every round the brain tries several small changes to its weights, each one tried both ways (+ and -). Each try draws
// the reference letters and is scored against the reference ink:
//   reward     = how much better it matches than the brain does now (more of the reference covered, less ink where
//                there is none)
//   punishment = how much worse
// The brain then moves its weights toward the tries that were rewarded and away from the ones that were punished, in
// proportion to how big the reward or punishment was (evolution strategies: a policy gradient estimated from
// rewards). Every round's rewards and punishments go into training-data/snap-brain/snap-brain-rl-log.jsonl, with the letters
// each try fixed or broke, and every so often the mistakes still left on the overlay.
const fs = require('fs'), path = require('path');
const { BR, evalBrain, mistakes } = require('./snap-brain-node.js');
const OUT = path.join(__dirname, '..', '..', 'training-data', 'snap-brain');
const secs = +(process.argv[2] || 300), seed = +(process.argv[3] || 1), from = process.argv[4] && path.join(OUT, process.argv[4]), to = path.join(OUT, process.argv[5] || 'snap-brain-rl-' + seed + '.json');
const logFile = path.join(OUT, 'snap-brain-rl-log.jsonl'), log = e => fs.appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), seed, ...e }) + '\n');
let rs = seed >>> 0 || 1; const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
const gauss = () => { const u = Math.max(1e-9, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const sz = BR.snapBrainOut.size, keys = [...sz.params, ...sz.adds, ...sz.ends], lenOf = k => sz.ends.includes(k) ? sz.NE : sz.NF;
// the brain's weights as one flat list, and back
const flat = W => keys.flatMap(k => Array.from({ length: lenOf(k) }, (_, i) => (W[k] && W[k][i]) || 0));
const unflat = v => { const W = {}; let o = 0; for (const k of keys) { W[k] = v.slice(o, o + lenOf(k)); o += lenOf(k); } return W; };
let theta = flat(from && fs.existsSync(from) ? JSON.parse(fs.readFileSync(from, 'utf8')) : {});
let idc = 0; const brainOf = v => ({ id: 'rl' + seed + '_' + (++idc), W: unflat(v) });
const N = theta.length, K = 4, sigma = 0.06, mom = new Float64Array(N);
let alpha = 0.6;
let bestFull = evalBrain(brainOf(theta)), best = theta.slice();
const start = bestFull;
log({ type: 'start', mean: +start.mean.toFixed(2), iou: +start.iouMean.toFixed(2), score: +start.score.toFixed(3) });
const t0 = Date.now(); let it = 0, rewards = 0, punishments = 0;
while (Date.now() - t0 < secs * 1000) {
  it++;
  const base = evalBrain(brainOf(theta), false, true), grad = new Float64Array(N), tries = [];
  for (let k = 0; k < K; k++) {
    // a try: a random change to about a third of the weights, tested both ways
    const eps = new Float64Array(N); for (let i = 0; i < N; i++) if (rnd() < 0.2) eps[i] = gauss();
    const plus = evalBrain(brainOf(theta.map((v, i) => v + sigma * eps[i])), false, true), minus = evalBrain(brainOf(theta.map((v, i) => v - sigma * eps[i])), false, true);
    const rp = plus.score - base.score, rm = minus.score - base.score;      // > 0: reward, < 0: punishment
    for (const r of [rp, rm]) { if (r > 0.002) rewards++; else if (r < -0.002) punishments++; }
    for (let i = 0; i < N; i++) if (eps[i]) grad[i] += (rp - rm) / (2 * K * sigma) * eps[i];      // toward what was rewarded, away from what was punished
    const lettersOf = R => R.res.map((x, i) => [x.id.slice(2), x.acc1 - base.res[i].acc1]);
    const better = rp >= rm ? plus : minus, d = lettersOf(better);
    tries.push({ reward: +Math.max(rp, rm).toFixed(3), punish: +Math.min(rp, rm).toFixed(3), fixed: d.filter(x => x[1] > 0.05).map(x => x[0]), broke: d.filter(x => x[1] < -0.05).map(x => x[0]) });
  }
  let gn = 0; for (let i = 0; i < N; i++) gn += grad[i] * grad[i]; gn = Math.sqrt(gn) || 1;
  const stepMax = 0.15;      // (one round never moves the weights further than this, however big the reward)
  for (let i = 0; i < N; i++) { mom[i] = 0.7 * mom[i] + alpha * grad[i] * Math.min(1, stepMax / (alpha * gn)); theta[i] += mom[i]; }
  log({ type: 'round', it, base: +base.score.toFixed(3), tries });
  if (it % 6 === 0) {
    const full = evalBrain(brainOf(theta));
    if (full.score > bestFull.score + 0.002) { bestFull = full; best = theta.slice(); fs.writeFileSync(to, JSON.stringify(unflat(best.map(v => +v.toFixed(4))))); log({ type: 'reward', it, note: 'new best on the full render', mean: +full.mean.toFixed(2), min: +full.min.toFixed(2), iou: +full.iouMean.toFixed(2), score: +full.score.toFixed(3) }); }
    else if (full.score < bestFull.score - 0.3) { theta = best.slice(); mom.fill(0); alpha *= 0.7; log({ type: 'punish', it, note: 'drifted worse on the full render: back to the best and smaller steps', score: +full.score.toFixed(3), alpha: +alpha.toFixed(3) }); }
  }
  if (it % 30 === 0) log({ type: 'mistakes', it, list: mistakes(brainOf(best)).slice(0, 8) });
}
if (!fs.existsSync(to)) fs.writeFileSync(to, JSON.stringify(unflat(best.map(v => +v.toFixed(4)))));
log({ type: 'end', it, rewards, punishments, mean: +bestFull.mean.toFixed(2), iou: +bestFull.iouMean.toFixed(2), score: +bestFull.score.toFixed(3) });
console.log(JSON.stringify({ seed, it, rewards, punishments, start: { mean: +start.mean.toFixed(2), iou: +start.iouMean.toFixed(2) }, now: { mean: +bestFull.mean.toFixed(2), min: +bestFull.min.toFixed(2), iou: +bestFull.iouMean.toFixed(2), score: +bestFull.score.toFixed(3) }, res: bestFull.res.map(x => x.id.slice(2) + ' ' + x.acc1.toFixed(1) + '/' + x.iou.toFixed(1)).join(', ') }));
