// Trains the Snap brain in Node, headless and fast, against the reference letters exported from the app
// (training-data/snap-brain/snap-tune-set.json: the fitted reference strokes and the reference ink, see snap-brain-train.js).
//   node _test/snap-brain/snap-brain-node.js [seconds] [seed]
// Writes training-data/snap-brain/snap-brain.json (the best weights so far; training picks up from it) and appends every step
// it learned, and every mistake it read off the overlay, to training-data/snap-brain/snap-brain-log.jsonl.
const fs = require('fs'), path = require('path');
const BR = require('../sigil-load.js');
const OUT = path.join(__dirname, '..', '..', 'training-data', 'snap-brain'), D = JSON.parse(fs.readFileSync(path.join(OUT, 'snap-tune-set.json'), 'utf8'));
const secs = +(process.argv[2] || 300), seed0 = +(process.argv[3] || 1), brainFile = path.join(OUT, process.argv[4] || 'snap-brain.json'), logFile = path.join(OUT, 'snap-brain-log.jsonl');
const SET = D.set.map(L => ({ ...L, Rink: Uint8Array.from(L.Rink, c => +c), Rnear: Uint8Array.from(L.Rnear, c => +c) }));
const SS = 3;
// fill a set of M/L contours (non-zero winding) onto a cw*SS x ch*SS grid, then majority-vote down to cw x ch
function raster(ink, L) {
  const [cx, cy, cw, ch] = L.crop, Wd = cw * SS, Hd = ch * SS, k = SS / D.PX, ox = (30 - cx) * D.PX, oy = (D.BASE - cy) * D.PX;
  const edges = [];
  for (const ct of ink) { let first = null, prev = null; for (const c of ct) { const p = [(c[1] + ox) * k, (c[2] + oy) * k]; if (c[0] === 'M') { if (prev && first) edges.push([prev, first]); first = p; prev = p; } else { edges.push([prev, p]); prev = p; } } if (prev && first) edges.push([prev, first]); }
  const S = new Uint8Array(cw * ch), cnt = new Uint8Array(cw * ch);
  for (let y = 0; y < Hd; y++) {
    const yc = y + 0.5, xs = [];
    for (const [a, b] of edges) { if ((a[1] <= yc) === (b[1] <= yc)) continue; const t = (yc - a[1]) / (b[1] - a[1]); xs.push([a[0] + t * (b[0] - a[0]), b[1] > a[1] ? 1 : -1]); }
    if (!xs.length) continue; xs.sort((p, q) => p[0] - q[0]);
    let wnd = 0;
    for (let i = 0; i + 1 < xs.length; i++) {
      wnd += xs[i][1]; if (!wnd) continue;
      const x0 = Math.max(0, Math.ceil(xs[i][0] - 0.5)), x1 = Math.min(Wd - 1, Math.floor(xs[i + 1][0] - 0.5));
      for (let x = x0; x <= x1; x++) cnt[((y / SS) | 0) * cw + ((x / SS) | 0)]++;
    }
  }
  for (let i = 0; i < S.length; i++) S[i] = cnt[i] * 2 > SS * SS ? 1 : 0;
  return S;
}
function evalBrain(brain, keep, quick, only, adds, ends) {
  const res = [];
  for (const [li, L] of SET.entries()) {
    if (only != null && li !== only) continue;
    const [, , cw, ch] = L.crop;
    const items = L.strokes.map((s, i) => ({ pts: L.fit[i].pts.map(p => [(p[0] - 30) * D.PX, (p[1] - D.BASE) * D.PX]).flat(), w: L.fit[i].wpx ? L.fit[i].wpx * D.PX / D.weight : (s.w || 1.65), amount: 0.6, fin: s.fin || null, brainAdd: adds && adds[i], brainEnd: ends && ends[i] }));
    const ink = BR.snapInk(items, { metrics: D.metrics, quick: !!quick, brain });
    const S = raster(ink, L), R = new Uint8Array(cw * ch); for (let i = 0; i < R.length; i++) R[i] = L.Rink[i] && (S[i] || L.Rnear[i]) ? 1 : 0;
    const nearIn = (A, x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < cw && Y < ch && A[Y * cw + X]) return true; } return false; };
    let rn = 0, rm = 0, sn = 0, sm = 0, both = 0, un = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x; if (R[i]) { rn++; if (nearIn(S, x, y)) rm++; } if (S[i]) { sn++; if (nearIn(R, x, y)) sm++; } if (R[i] && S[i]) both++; if (R[i] || S[i]) un++; }
    res.push({ id: L.id, acc1: 100 * (rm + sm) / (rn + sn), iou: 100 * both / un, S: keep ? S : null, R: keep ? R : null });
  }
  const mean = res.reduce((a, r) => a + r.acc1, 0) / res.length, min = Math.min(...res.map(r => r.acc1)), iouMean = res.reduce((a, r) => a + r.iou, 0) / res.length;
  return { res, mean, min, iouMean, score: 0.45 * mean + 0.2 * min + 0.35 * iouMean };
}
// the mistakes left: blobs of missed reference ink and of extra ink, named by stroke and part
function mistakes(brain, minPx = 12) {
  const r = evalBrain(brain, true), out = [];
  r.res.forEach((x, li) => {
    const L = SET[li], [cx, cy, cw, ch] = L.crop, { S, R } = x;
    for (const [kind, A, B] of [['missing', R, S], ['extra', S, R]]) {
      const bad = new Uint8Array(cw * ch);
      for (let i = 0; i < bad.length; i++) { if (!A[i]) continue; const px = i % cw, py = (i / cw) | 0; let near = false; for (let j = -1; j <= 1 && !near; j++) for (let k = -1; k <= 1; k++) { const X = px + k, Y = py + j; if (X >= 0 && Y >= 0 && X < cw && Y < ch && B[Y * cw + X]) { near = true; break; } } bad[i] = near ? 0 : 1; }
      const seen = new Uint8Array(cw * ch);
      for (let s0 = 0; s0 < bad.length; s0++) {
        if (!bad[s0] || seen[s0]) continue;
        const st = [s0], cells = []; seen[s0] = 1;
        while (st.length) { const i = st.pop(); cells.push(i); const px = i % cw, py = (i / cw) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = px + dx, Y = py + dy; if (X < 0 || Y < 0 || X >= cw || Y >= ch) continue; const j = Y * cw + X; if (bad[j] && !seen[j]) { seen[j] = 1; st.push(j); } } }
        if (cells.length < minPx) continue;
        let mx = 0, my = 0; for (const i of cells) { mx += i % cw; my += (i / cw) | 0; } mx = mx / cells.length + cx; my = my / cells.length + cy;
        let best = null; L.fit.forEach((f, si) => f.pts.forEach((p, k) => { const d = Math.hypot(p[0] - mx, p[1] - my); if (!best || d < best.d) best = { d, si, n: f.pts.length }; }));
        const ends = [0, best.n - 1].map(k => Math.hypot(L.fit[best.si].pts[k][0] - mx, L.fit[best.si].pts[k][1] - my));
        const part = ends[0] < 18 ? 'start' : ends[1] < 18 ? 'end' : 'body';
        const note = kind === 'missing' ? (part === 'body' ? 'too thin' : 'end too short / blunt') : (part === 'body' ? 'too heavy' : 'end too long / fat');
        out.push({ letter: L.id.slice(2), stroke: best.si, part, kind, px: cells.length, at: [Math.round(mx), Math.round(my)], note });
      }
    }
  });
  return out.sort((a, b) => b.px - a.px);
}
module.exports = { BR, SET, evalBrain, mistakes };
if (require.main === module) {
// ---- training: small changes to a few weights; keep what matches the reference better ----
let rs = seed0 >>> 0 || 1; const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return u - 3; };
const spec = BR.snapBrainOut.size;
const fresh = () => { const W = {}; for (const p of [...spec.params, ...spec.adds]) W[p] = new Array(spec.NF).fill(0); for (const e of spec.ends) W[e] = new Array(spec.NE).fill(0); return W; };
let W = fresh();
if (fs.existsSync(brainFile)) { const old = JSON.parse(fs.readFileSync(brainFile, 'utf8')); for (const k of Object.keys(W)) if (old[k]) W[k] = W[k].map((_, i) => old[k][i] || 0); }
let idc = 0; const mk = W => ({ id: 's' + seed0 + '_' + (++idc), W });
const log = e => fs.appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), seed: seed0, ...e }) + '\n');
let best = mk(W), bestR = evalBrain(best), bestQ = evalBrain(best, false, true); const start = bestR;
const slots = Object.keys(W).flatMap(k => W[k].map((_, i) => [k, i]));
log({ type: 'start', score: +bestR.score.toFixed(3), mean: +bestR.mean.toFixed(2), iou: +bestR.iouMean.toFixed(2), res: bestR.res.map(x => [x.id.slice(2), +x.acc1.toFixed(1), +x.iou.toFixed(1)]) });
if (process.argv.includes('--mistakes')) { console.log(JSON.stringify(mistakes(best).slice(0, 20), null, 1)); process.exit(0); }
let sigma = 0.35, it = 0, kept = 0; const t0 = Date.now();
while (Date.now() - t0 < secs * 1000) {
  it++;
  const W2 = Object.fromEntries(Object.entries(best.W).map(([k, v]) => [k, v.slice()])), changed = [], m = 1 + Math.floor(rnd() * 3);
  for (let j = 0; j < m; j++) { const [k, i] = slots[Math.floor(rnd() * slots.length)], old = W2[k][i], v = +(old + gauss() * sigma * (i === 0 && (k === 'stop' || k === 'flick') ? 2 : 1)).toFixed(3); W2[k][i] = v; changed.push(`${k}[${i}] ${old}->${v}`); }
  // (searched on the quick render, confirmed on the full one: only a change that wins on both is kept)
  const cand = mk(W2), rq = evalBrain(cand, false, true);
  const r = rq.score > bestQ.score + 0.005 ? evalBrain(cand) : null;
  if (r && r.score > bestR.score + 0.005) {
    const fixed = [], broke = [];
    r.res.forEach((x, i) => { const d = x.acc1 - bestR.res[i].acc1; if (d > 0.05) fixed.push(x.id.slice(2) + ' +' + d.toFixed(2)); if (d < -0.05) broke.push(x.id.slice(2) + ' ' + d.toFixed(2)); });
    log({ type: 'learned', it, changed, score: +r.score.toFixed(3), mean: +r.mean.toFixed(2), iou: +r.iouMean.toFixed(2), fixed, broke });
    best = cand; bestR = r; bestQ = rq; kept++; sigma = Math.min(1, sigma * 1.15);
    fs.writeFileSync(brainFile, JSON.stringify(best.W));
  } else sigma = Math.max(0.04, sigma * 0.985);
  if (it % 150 === 0) log({ type: 'mistakes', it, list: mistakes(best).slice(0, 8) });
}
log({ type: 'end', it, kept, score: +bestR.score.toFixed(3), mean: +bestR.mean.toFixed(2), iou: +bestR.iouMean.toFixed(2), res: bestR.res.map(x => [x.id.slice(2), +x.acc1.toFixed(1), +x.iou.toFixed(1)]) });
console.log(JSON.stringify({ it, kept, start: { mean: +start.mean.toFixed(2), iou: +start.iouMean.toFixed(2) }, now: { mean: +bestR.mean.toFixed(2), min: +bestR.min.toFixed(2), iou: +bestR.iouMean.toFixed(2) }, res: bestR.res.map(x => x.id.slice(2) + ' ' + x.acc1.toFixed(1) + '/' + x.iou.toFixed(1)).join(', ') }));
}
