// Merges focused memories: for each letter given, its strokes' memory entries come from that letter's run.
//   node _test/snap-brain/snap-brain-merge.js <base.json> <out.json> d:focus-d-2.json o:focus-o-4.json
const fs = require('fs'), path = require('path');
const { BR, SET, evalBrain } = require('./snap-brain-node.js');
const OUT = path.join(__dirname, '..', '..', 'training-data', 'snap-brain'), D = JSON.parse(fs.readFileSync(path.join(OUT, 'snap-tune-set.json'), 'utf8'));
const base = JSON.parse(fs.readFileSync(path.join(OUT, process.argv[2]), 'utf8')), to = path.join(OUT, process.argv[3]);
const same = (a, b) => a.every((v, j) => Math.abs(v - b[j]) < 1e-3);
let mem = base.mem.map(m => JSON.parse(JSON.stringify(m)));
for (const spec of process.argv.slice(4)) {
  const [ch, f] = spec.split(':'), J = JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')), L = SET.find(l => l.id === 'c-' + ch);
  const keys = L.strokes.map((s, i) => BR.snapBrainOut.key({ pts: L.fit[i].pts.map(p => [(p[0] - 30) * D.PX, (p[1] - D.BASE) * D.PX]).flat(), w: 1 }, i, L.strokes.length, D.metrics).map(v => +v.toFixed(3)));
  mem = mem.filter(m => !keys.some(k => same(k, m.key)));
  for (const k of keys) { const m = J.mem.find(mm => same(mm.key, k)); if (m) mem.push(m); }
}
const before = evalBrain({ id: 'b', W: base.W, mem: base.mem, memH: base.memH }), after = evalBrain({ id: 'a', W: base.W, mem, memH: base.memH });
fs.writeFileSync(to, JSON.stringify({ W: base.W, mem, memH: base.memH }));
const fmt = r => r.mean.toFixed(2) + ' / ' + r.iouMean.toFixed(2) + '  [' + r.res.map(x => x.id.slice(2) + ' ' + x.acc1.toFixed(1)).join(', ') + ']';
console.log('before', fmt(before)); console.log('after ', fmt(after));
