// Training the Snap brain (BR.snapBrainOut in brushes.js) against the reference, learning from each mistake.
// Load after snap-closeup.js and snap-measure.js, run snapTuneSetup(), then:
//   snapBrainTrain({ ms: 50000 })        trains for that long (call again to keep going); the best brain so far is kept
//   snapBrainMistakes(brain)             what the brush still gets wrong, letter by letter, as readable notes
//   snapBrainSave()                      writes training-data/snap-brain/snap-brain.json and snap-brain-log.json
// Each step tries a small change to a few of the brain's weights. A change that makes the letters match the reference
// better is kept; one that does not is thrown away. Every kept step records which letters it fixed and which it broke,
// and every so often the remaining mistakes are read off the overlay and written to the log.
(() => {
  const BR = () => typegen.BR, spec = () => BR().snapBrainOut.size;
  let idc = 0;
  window.snapBrainNew = () => { const S = spec(), W = {}; for (const p of S.params) W[p] = new Array(S.NF).fill(0); for (const e of S.ends) W[e] = new Array(S.NE).fill(0); return { id: 'b0', W }; };
  const clone = b => ({ id: 'b' + (++idc) + Math.random().toString(36).slice(2, 7), W: Object.fromEntries(Object.entries(b.W).map(([k, v]) => [k, v.slice()])) });
  const slots = b => Object.keys(b.W).flatMap(k => b.W[k].map((_, i) => [k, i]));
  const scoreOf = r => 0.45 * r.mean + 0.2 * r.min + 0.35 * r.iouMean;
  window.snapBrainEval = (b, opts = {}) => {
    const r = snapTuneEval({}, { ...opts, brain: b }); r.iouMean = r.res.reduce((a, x) => a + x.iou, 0) / r.res.length; r.score = scoreOf(r); return r;
  };
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += Math.random(); return u - 3; };
  // the mistakes left in a brain's letters: blobs of reference ink it missed, and of ink it put where the reference has
  // none, each named by the stroke and the part of it (end or body) it lies on
  window.snapBrainMistakes = (b, minPx = 12) => {
    const r = snapTuneEval({}, { brain: b, keep: true }), out = [], { PX, BASE } = SNAP_MAP;
    for (const x of r.res) {
      const Lt = SNAP_TUNE_SET.find(l => l.id === x.id), [cx, cy] = Lt.sec.crop, { S, R, cw, ch } = x;
      for (const [kind, A, B] of [['missing ink', R, S], ['extra ink', S, R]]) {
        const bad = new Uint8Array(cw * ch); for (let i = 0; i < bad.length; i++) { if (!A[i]) continue; const px = i % cw, py = (i / cw) | 0; let near = false; for (let j = -1; j <= 1 && !near; j++) for (let k = -1; k <= 1; k++) { const X = px + k, Y = py + j; if (X >= 0 && Y >= 0 && X < cw && Y < ch && B[Y * cw + X]) { near = true; break; } } bad[i] = near ? 0 : 1; }
        const seen = new Uint8Array(cw * ch);
        for (let s0 = 0; s0 < bad.length; s0++) {
          if (!bad[s0] || seen[s0]) continue;
          const st = [s0], cells = []; seen[s0] = 1;
          while (st.length) { const i = st.pop(); cells.push(i); const px = i % cw, py = (i / cw) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = px + dx, Y = py + dy; if (X < 0 || Y < 0 || X >= cw || Y >= ch) continue; const j = Y * cw + X; if (bad[j] && !seen[j]) { seen[j] = 1; st.push(j); } } }
          if (cells.length < minPx) continue;
          let mx = 0, my = 0; for (const i of cells) { mx += i % cw; my += (i / cw) | 0; } mx = mx / cells.length + cx; my = my / cells.length + cy;
          // which stroke, and where on it
          let best = null; Lt.fit.forEach((f, si) => f.pts.forEach((p, k) => { const d = Math.hypot(p[0] - mx, p[1] - my); if (!best || d < best.d) best = { d, si, k, n: f.pts.length }; }));
          const ends = best ? [0, best.n - 1].map(k => Math.hypot(Lt.fit[best.si].pts[k][0] - mx, Lt.fit[best.si].pts[k][1] - my)) : [1e9, 1e9];
          const part = ends[0] < 18 ? 'start' : ends[1] < 18 ? 'end' : 'body';
          const what = kind === 'missing ink' ? (part === 'body' ? 'too thin here' : 'lash/end too short or too blunt') : (part === 'body' ? 'too heavy here' : 'end too long or too fat');
          out.push({ letter: x.id.slice(2), stroke: best ? best.si : -1, part, kind, px: cells.length, at: [Math.round(mx), Math.round(my)], note: what });
        }
      }
    }
    return out.sort((a, b) => b.px - a.px);
  };
  const stateKey = 'typegen.snapBrain';
  window.SNAP_BRAIN_RUN = window.SNAP_BRAIN_RUN || null;
  window.snapBrainTrain = async (o = {}) => {
    let run = window.SNAP_BRAIN_RUN;
    if (!run || o.fresh) {
      const b = o.from || snapBrainNew(), r = snapBrainEval(b);
      run = window.SNAP_BRAIN_RUN = { best: b, bestR: r, start: r, sigma: 0.35, it: 0, kept: 0, log: [{ t: Date.now(), type: 'start', score: +r.score.toFixed(3), mean: +r.mean.toFixed(2), iou: +r.iouMean.toFixed(2), res: r.res.map(x => [x.id, +x.acc1.toFixed(1), +x.iou.toFixed(1)]) }] };
    }
    const t0 = performance.now(), ms = o.ms || 50000, all = slots(run.best);
    while (performance.now() - t0 < ms) {
      run.it++;
      const cand = clone(run.best), m = 1 + Math.floor(Math.random() * 3), changed = [];
      for (let j = 0; j < m; j++) {
        const [k, i] = all[Math.floor(Math.random() * all.length)], old = cand.W[k][i];
        const v = +(old + gauss() * run.sigma * (i === 0 && (k === 'stop' || k === 'flick') ? 2 : 1)).toFixed(3);
        cand.W[k][i] = v; changed.push(k + '[' + i + '] ' + old + '->' + v);
      }
      const r = snapBrainEval(cand);
      if (r.score > run.bestR.score + 0.005) {
        const fixed = [], broke = [];
        r.res.forEach((x, i) => { const d = x.acc1 - run.bestR.res[i].acc1; if (d > 0.05) fixed.push(x.id.slice(2) + ' +' + d.toFixed(2)); if (d < -0.05) broke.push(x.id.slice(2) + ' ' + d.toFixed(2)); });
        run.log.push({ t: Date.now(), type: 'learned', it: run.it, changed, score: +r.score.toFixed(3), mean: +r.mean.toFixed(2), iou: +r.iouMean.toFixed(2), fixed, broke });
        run.best = cand; run.bestR = r; run.kept++; run.sigma = Math.min(1, run.sigma * 1.15);
      } else run.sigma = Math.max(0.04, run.sigma * 0.985);
      if (run.it % 60 === 0) { run.log.push({ t: Date.now(), type: 'mistakes', it: run.it, list: snapBrainMistakes(run.best).slice(0, 8) }); await new Promise(res => setTimeout(res, 0)); }
    }
    try { localStorage.setItem(stateKey, JSON.stringify({ W: run.best.W })); } catch (e) { /* storage unavailable */ }
    const r = run.bestR;
    return { it: run.it, kept: run.kept, sigma: +run.sigma.toFixed(3), score: +r.score.toFixed(3), mean: +r.mean.toFixed(2), min: +r.min.toFixed(2), iou: +r.iouMean.toFixed(2), start: { mean: +run.start.mean.toFixed(2), iou: +run.start.iouMean.toFixed(2) }, res: r.res.map(x => x.id.slice(2) + ' ' + x.acc1.toFixed(1) + '/' + x.iou.toFixed(1)).join(', ') };
  };
  const saveText = (name, text) => fetch('/save/' + name, { method: 'POST', body: 'data:text/plain;base64,' + btoa(unescape(encodeURIComponent(text))) });
  window.snapBrainSave = async () => {
    const run = window.SNAP_BRAIN_RUN; if (!run) return null;
    const W = Object.fromEntries(Object.entries(run.best.W).map(([k, v]) => [k, v.map(x => +x.toFixed(3))]));
    await saveText('snap-brain.json', JSON.stringify(W));
    await saveText('snap-brain-log.json', JSON.stringify(run.log, null, 1));
    return Object.keys(W).filter(k => W[k].some(x => x)).length;
  };
})();
