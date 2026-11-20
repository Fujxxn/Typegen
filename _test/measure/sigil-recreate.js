// Recreating the crescent reference (references/sigil/crescent.png) with the Thorn / Spike brush.
// One stroke for the spine and one short stroke per big spike (hand-placed spikes), everything in the picture's own
// pixels. Load _test/rigs/sigil-styles.js first, then this file, in the app served from localhost.
//   await sigilRecreateLoad()         read the reference
//   sigilRecreateScore()              how much of the picture is matched: overlap / union of ink (1 = identical)
//   sigilRecreateFit(rounds)          nudge the strokes, keeping every nudge that raises the score
//   sigilRecreateShow()               reference | ours | both laid over each other (red: ours only, blue: reference only)
//   sigilRecreate()                   put the strokes into glyph E, to look at and edit in the app
// (these are the fitted values: started from points picked by eye at score 0.41, then sigilRecreateFit for 44 s)
window.SIGIL_REC = { U: 36, w: 1.142, amount: 0.8, seed: 484, dx: -3.5,
  spine: [[194, 51], [172, 72], [147, 108], [135, 134], [138, 182], [122, 198], [132, 235], [149, 289], [174, 349], [221, 384], [273, 406], [323, 431], [366, 439]],
  spikes: [[[138, 128], [26, 100]], [[128, 212], [55, 215]], [[110, 257], [90, 262], [46, 312]], [[99, 317], [27, 361]], [[154, 356], [114, 385], [95, 390]], [[185, 399], [155, 440]], [[266, 444], [221, 545]],
    [[149, 133], [187, 139]], [[160, 290], [211, 281]], [[115, 112], [112, 103]], [[148, 102], [144, 87]], [[285, 400], [299, 383]], [[298, 421], [312, 454]]] };
window.sigilRecreateLoad = async () => {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'references/sigil/crescent.png'; });
  const q = 3, w3 = Math.ceil(img.width / q), h3 = Math.ceil(img.height / q), c = document.createElement('canvas'); c.width = w3; c.height = h3;
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w3, h3); g.drawImage(img, 0, 0, w3, h3);
  const d = g.getImageData(0, 0, w3, h3).data, mask = new Uint8Array(w3 * h3); for (let i = 0; i < w3 * h3; i++) if (d[i * 4] < 128) mask[i] = 1;
  const t = document.createElement('canvas'); t.width = w3; t.height = h3;
  window.SIGIL_REF = { img, q, w3, h3, mask, tg: t.getContext('2d', { willReadFrequently: true }) };
  return { width: img.width, height: img.height };
};
// the strokes, in glyph-style units (picture pixels / U)
window.sigilRecreateStrokes = (o = SIGIL_REC) => {
  const n = o.spine.length, sp = sigilSweep(o.spine.map((p, i) => [p[0] + (o.dx || 0) * Math.sin(Math.PI * i / (n - 1)), p[1]]));
  const snap = p => { let b = null, bd = 1e9; for (const c of sp) { const d = Math.hypot(c[0] - p[0], c[1] - p[1]); if (d < bd) { bd = d; b = c; } } return b; };      // a spike starts on the spine
  const dense = P => { const out = []; for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < 8; k++) out.push([P[i][0] + (P[i + 1][0] - P[i][0]) * k / 8, P[i][1] + (P[i + 1][1] - P[i][1]) * k / 8]); out.push(P[P.length - 1]); return out; };
  const sty = 'thorn|spike|' + o.amount, mk = (P, seed) => ({ pts: P.map(p => [p[0] / o.U, p[1] / o.U]).flat(), w: o.w, seed, brush: 'cybersigil', s: 1, sty });
  return [mk(sp, o.seed), ...o.spikes.map((s, i) => { const P = [snap(s[0]), ...s.slice(1)]; return mk(P.length > 2 ? sigilSweep(P) : dense(P), o.seed + 1 + i); })];
};
window.sigilRecreatePath = (o = SIGIL_REC) => {
  const BR = typegen.BR, S = sigilRecreateStrokes(o), L = BR.linkStrokes(S), R = BR.sigilRoles(S, L), path = new Path2D(); let hand = 0;
  S.forEach((st, i) => { const sh = BR.sigilShape(st, L[i], { ...(R[i] || {}) }); if (!sh) return; if (R[i] && R[i].asSpike) hand++; for (const c of sh.contours) { c.forEach((s, k) => k ? path.lineTo(s[1], s[2]) : path.moveTo(s[1], s[2])); path.closePath(); } });
  return { path, hand, strokes: S.length };
};
window.sigilRecreateScore = (o = SIGIL_REC) => {
  const R = SIGIL_REF, { path } = sigilRecreatePath(o), g = R.tg;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, R.w3, R.h3); g.setTransform(o.U / R.q, 0, 0, o.U / R.q, 0, 0); g.fillStyle = '#000'; g.fill(path, 'nonzero');
  const d = g.getImageData(0, 0, R.w3, R.h3).data; let inter = 0, uni = 0;
  for (let i = 0; i < R.w3 * R.h3; i++) { const a = d[i * 4] < 128 ? 1 : 0, b = R.mask[i]; inter += a & b; uni += a | b; }
  return inter / uni;
};
// Hill climbing: try one small change at a time (a point of the spine, a point of a spike, the size, the seed, the
// amount) and keep it when the score goes up. budgetMs: stop after this long.
window.sigilRecreateFit = (budgetMs = 20000, o = SIGIL_REC) => {
  const t0 = performance.now(); let best = sigilRecreateScore(o), tried = 0, kept = 0, k = 0;
  const rnd = () => { k = (k * 1664525 + 1013904223 + 12345) >>> 0; return k / 4294967296; };
  while (performance.now() - t0 < budgetMs) {
    const r = rnd(); let undo;
    if (r < 0.4) { const sp = o.spikes[Math.floor(rnd() * o.spikes.length)], p = sp[Math.floor(rnd() * sp.length)], a = p.slice(), s = rnd() < 0.5 ? 10 : 4; p[0] += (rnd() - 0.5) * 2 * s; p[1] += (rnd() - 0.5) * 2 * s; undo = () => { p[0] = a[0]; p[1] = a[1]; }; }
    else if (r < 0.65) { const p = o.spine[Math.floor(rnd() * o.spine.length)], a = p.slice(); p[0] += (rnd() - 0.5) * 12; p[1] += (rnd() - 0.5) * 12; undo = () => { p[0] = a[0]; p[1] = a[1]; }; }
    else if (r < 0.75) { const a = o.w; o.w = Math.min(1.7, Math.max(0.7, o.w + (rnd() - 0.5) * 0.16)); undo = () => { o.w = a; }; }
    else if (r < 0.83) { const a = o.amount; o.amount = Math.round(Math.min(1, Math.max(0.3, o.amount + (rnd() - 0.5) * 0.3)) * 100) / 100; undo = () => { o.amount = a; }; }
    else if (r < 0.88) { const a = o.dx; o.dx += (rnd() - 0.5) * 8; undo = () => { o.dx = a; }; }
    else { const a = o.seed; o.seed = 1 + Math.floor(rnd() * 900); undo = () => { o.seed = a; }; }
    const v = sigilRecreateScore(o); tried++;
    if (v > best) { best = v; kept++; } else undo();
  }
  return { score: Math.round(best * 1000) / 1000, tried, kept };
};
window.sigilRecreateShow = (o = SIGIL_REC) => {
  const R = SIGIL_REF, W = R.img.width, H = 560, s = document.createElement('canvas'); s.width = W * 3; s.height = H; const x = s.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, s.width, H); x.drawImage(R.img, 0, 0);
  const { path } = sigilRecreatePath(o);
  x.save(); x.translate(W, 0); x.scale(o.U, o.U); x.fillStyle = '#000'; x.fill(path, 'nonzero'); x.restore();
  // both: ours in red and the reference in blue, multiplied, so shared ink is dark
  const a = document.createElement('canvas'); a.width = W; a.height = H; const ag = a.getContext('2d'); ag.fillStyle = '#fff'; ag.fillRect(0, 0, W, H); ag.save(); ag.scale(o.U, o.U); ag.fillStyle = '#f33'; ag.fill(path, 'nonzero'); ag.restore();
  const b = document.createElement('canvas'); b.width = W; b.height = H; const bg = b.getContext('2d'); bg.drawImage(R.img, 0, 0); bg.globalCompositeOperation = 'lighten'; bg.fillStyle = '#28f'; bg.fillRect(0, 0, W, H);
  x.drawImage(a, W * 2, 0); x.globalCompositeOperation = 'multiply'; x.drawImage(b, W * 2, 0); x.globalCompositeOperation = 'source-over';
  x.fillStyle = '#06c'; x.font = '13px sans-serif'; x.fillText('reference', 6, 14); x.fillText('Spike brush: ' + (1 + o.spikes.length) + ' strokes', W + 6, 14); x.fillText('both (red ours only, blue reference only)', W * 2 + 6, 14);
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw;height:100vh;object-fit:contain'; document.body.append(s);
  return s;
};
// the same strokes in glyph E (code 69), scaled to fit the glyph box
window.sigilRecreate = (o = SIGIL_REC) => {
  const t = window.typegen, m = t.font.metrics, S = sigilRecreateStrokes(o), k = 0.62, ox = -0.4, oy = -m.ascent + 0.2 - 44 / o.U * k;
  for (const st of S) { st.pts = st.pts.map((v, i) => v * k + (i % 2 ? oy : ox)); st.w *= k; }
  t.font.glyphs[69] = { adv: 8, cells: new Set(), paths: [], strokes: S };
  t.selectGlyph(69); t.refresh();
  return { strokes: S.length };
};
