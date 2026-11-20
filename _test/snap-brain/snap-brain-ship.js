// Picks the best trained Snap brain in training-data/snap-brain (snap-brain-*.json, plain weights or weights plus memory, scored
// on the full render against the reference) and writes it into the app as snap-brain-data.js, with a digest of its
// training log (its rewards, punishments and the mistakes it was left with) for the Brush AI panel.
//   node _test/snap-brain/snap-brain-ship.js
const fs = require('fs'), path = require('path');
const { evalBrain } = require('./snap-brain-node.js');
const OUT = path.join(__dirname, '..', '..', 'training-data', 'snap-brain');
const files = fs.readdirSync(OUT).filter(f => /^snap-brain-.*\.json$/.test(f) && !/log/.test(f));
const zero = evalBrain({ id: 'zero', W: {} });
let best = null;
for (const f of files) {
  const J = JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')), hasMem = !!(J.W && J.mem), W = hasMem ? J.W : J, mem = hasMem ? J.mem : null, memH = J.memH;
  const r = evalBrain({ id: f, W, mem, memH });
  console.log(f.padEnd(28), r.mean.toFixed(2), r.min.toFixed(2), r.iouMean.toFixed(2), r.score.toFixed(3));
  if (!best || r.score > best.r.score) best = { f, W, r, mem, memH };
}
if (!best || best.r.score <= zero.score) { console.log('nothing beats the plain rules'); process.exit(0); }
let steps = 0; const log = [];
for (const lf of ["snap-brain-log.jsonl", "snap-brain-rl-log.jsonl", "snap-brain-teach-log.jsonl", "snap-brain-focus-log.jsonl"]) {
  const p = path.join(OUT, lf); if (!fs.existsSync(p)) continue;
  for (const l of fs.readFileSync(p, 'utf8').split('\n')) {
    if (!l) continue; const e = JSON.parse(l);
    if (e.type === 'learned') steps++;
    if (e.type === 'round') steps += e.tries.length * 2;
    if (e.type === 'fixes') steps += e.rewards + e.punishments;
    if (e.type === 'reward' && e.letter) { if (lf.includes('teach') && e.stage === 'ends') steps++; log.push({ kind: 'reward', text: `+ reward: ${e.letter}, stroke ${e.stroke + 1}${e.end != null ? (e.end ? ' end' : ' start') : ''}: ${e.mech} ${e.from} → ${e.to} matched better (+${e.gain})` }); }
    if (e.type === 'punish' && e.note) log.push({ kind: 'punish', text: '− punishment: ' + e.note });
    if (e.type === 'mistakes' && e.list) log.push({ kind: 'mistake', text: 'Mistakes left: ' + e.list.slice(0, 3).map(m => `${m.letter} stroke ${m.stroke + 1} ${m.part}: ${m.note}`).join('; ') });
  }
}
const meta = { from: +zero.mean.toFixed(1), to: +best.r.mean.toFixed(1), iouFrom: +zero.iouMean.toFixed(1), iouTo: +best.r.iouMean.toFixed(1), steps, memories: best.mem ? best.mem.length : 0, file: best.f, res: best.r.res.map(x => [x.id.slice(2), +x.acc1.toFixed(1), +x.iou.toFixed(1)]), log: log.slice(-120) };
const W = Object.fromEntries(Object.entries(best.W).map(([k, v]) => [k, v.map(x => +(+x).toFixed(4))]));
fs.writeFileSync(path.join(__dirname, '..', '..', 'snap-brain-data.js'), '// The Snap brain, trained only on the reference letters by reward and punishment (_test/snap-brain-*.js) and\n// shipped by _test/snap-brain/snap-brain-ship.js. Nothing drawn in the app is used to train it.\nwindow.SNAP_BRAIN_TRAINED = ' + JSON.stringify({ meta, W, ...(best.mem ? { mem: best.mem, memH: best.memH } : {}) }) + ';\n');
console.log('shipped', best.f, JSON.stringify({ ...meta, log: meta.log.length }));
