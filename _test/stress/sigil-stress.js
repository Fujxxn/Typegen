// Stress test for the Bramble and Spire brushes (node _test/stress/sigil-stress.js [seeds]).
// Draws many awkward gestures at many brush sizes, alone and in crowds, and reports anything that breaks:
//   crash        - sigilRoles / sigilShape threw
//   badPoint     - a NaN or infinite point in any outline
//   reach        - ornaments reaching far out of proportion to the stroke (furthest point from the drawn line,
//                  against the larger of the stroke's length and 3 units)
//   slow         - one stroke's shape took longer than 150 ms
//   empty        - a long enough stroke drew nothing
//   tinyPart     - degenerate outlines (fewer than 3 points or zero area) - harmless but a sign of waste
// Prints a summary per case family and the worst offenders.
const BR = require('../sigil-load.js');
const N = +(process.argv[2] || 12);
const rnd0 = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const poly = (f, n = 60) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const GEST = {
  line: () => poly(t => [t * 12, 0]),
  short: () => poly(t => [t * 0.8, 0.1 * t], 6),
  dot: () => [[0, 0], [0.01, 0.005]],
  dupes: () => [[0, 0], [0, 0], [0, 0], [3, 0], [3, 0], [6, 1], [6, 1]],
  zigzag: () => poly(t => [t * 12, (Math.floor(t * 16) % 2 ? 1 : -1) * 0.6]),
  hairpin: () => poly(t => t < 0.5 ? [t * 16, 0] : [(1 - t) * 16, 0.25]),
  spiral: () => poly(t => [Math.cos(t * 18) * (0.3 + 5 * t), Math.sin(t * 18) * (0.3 + 5 * t)], 200),
  loop: () => poly(t => [4 * Math.cos(t * 6.283), 4 * Math.sin(t * 6.283)], 120),
  figure8: () => poly(t => [5 * Math.sin(t * 6.283), 3 * Math.sin(t * 12.566)], 120),
  vertical: () => poly(t => [0, -t * 12]),
  jitter: (r) => poly(t => [t * 12 + (r() - 0.5) * 0.4, (r() - 0.5) * 0.4], 120),
  long: () => poly(t => [t * 80, 4 * Math.sin(t * 9)], 400),
  corner: () => [[0, 0], [6, 0], [6.001, 6]],
};
const SIZES = [0.03, 0.1, 0.3, 0.6, 1.2, 2, 4];
const mk = (pts, w, sty, seed) => ({ pts: pts.flat(), w, s: 1, seed, brush: 'cybersigil', sty });
const lenOf = P => { let t = 0; for (let i = 1; i < P.length; i++) t += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return t; };
const distTo = (q, P) => { let b = Infinity; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], c = P[i + 1], dx = c[0] - a[0], dy = c[1] - a[1], l2 = dx * dx + dy * dy, u = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0; b = Math.min(b, Math.hypot(q[0] - a[0] - u * dx, q[1] - a[1] - u * dy)); } return b; };
const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const issues = [], fam = {};
const note = (k, f, info) => { issues.push({ k, f, ...info }); const key = f + (info.sty ? ':' + info.sty.split('|')[0] : ''); (fam[key] = fam[key] || {})[k] = ((fam[key] || {})[k] || 0) + 1; };
const run = (family, S) => {
  let L, R;
  try { L = BR.linkStrokes(S); R = BR.sigilRoles(S, L); } catch (e) { note('crash', family, { where: 'roles', msg: e.message, w: S[0].w }); return; }
  S.forEach((st, i) => {
    const P = []; for (let k = 0; k + 1 < st.pts.length; k += 2) P.push([st.pts[k], st.pts[k + 1]]);
    let r; const t0 = Date.now();
    try { r = BR.sigilShape(st, L[i], { others: S.filter(o => o !== st), ...(R[i] || {}) }); } catch (e) { note('crash', family, { where: 'shape', msg: e.message, stack: (e.stack || '').split('\n')[1], w: st.w, sty: st.sty, seed: st.seed }); return; }
    const ms = Date.now() - t0; if (ms > 150) note('slow', family, { ms, w: st.w, sty: st.sty, seed: st.seed });
    const len = lenOf(P);
    if (!r) { if (len > 4 * st.w + 3 && !(R[i] && R[i].asSpike)) note('empty', family, { w: st.w, len: +len.toFixed(1), sty: st.sty }); return; }
    let far = 0, bad = 0, tiny = 0;
    for (const p of r.parts) { if (p.poly.length < 3 || Math.abs(area(p.poly)) < 1e-9) tiny++; for (const q of p.poly) { if (!Number.isFinite(q[0]) || !Number.isFinite(q[1])) { bad++; continue; } } }
    for (const p of r.parts) for (let k = 0; k < p.poly.length; k += 3) { const q = p.poly[k]; if (Number.isFinite(q[0])) far = Math.max(far, distTo(q, P)); }
    if (bad) note('badPoint', family, { bad, w: st.w, sty: st.sty, seed: st.seed });
    const ratio = far / Math.max(len, 3);
    if (ratio > 1.6) note('reach', family, { ratio: +ratio.toFixed(2), far: +far.toFixed(1), len: +len.toFixed(1), w: st.w, sty: st.sty, seed: st.seed });
    if (tiny > 5) note('tinyPart', family, { tiny, w: st.w, sty: st.sty });
  });
};
let cases = 0;
for (const sty of ['bramble|auto|0.6', 'spire|auto|0.6']) for (const [name, g] of Object.entries(GEST)) for (const w of SIZES) for (let seed = 1; seed <= N; seed++) {
  const r = rnd0(seed * 97 + Math.round(w * 1000));
  run(name, [mk(g(r), w, sty, seed)]); cases++;
}
// crowds: many strokes together, mixed sizes and both styles
for (let seed = 1; seed <= N * 2; seed++) {
  const r = rnd0(seed * 31), S = [];
  const n = 3 + Math.floor(r() * 10);
  for (let k = 0; k < n; k++) { const x0 = r() * 10, y0 = r() * 10, a = r() * 6.28, L = 1 + r() * 12, bend = (r() - 0.5) * 2; S.push(mk(poly(t => [x0 + Math.cos(a) * L * t + Math.sin(t * 3) * bend, y0 + Math.sin(a) * L * t + Math.cos(t * 3) * bend], 40), [0.1, 0.3, 0.6, 1.2, 2][Math.floor(r() * 5)], r() < 0.5 ? 'bramble|auto|0.6' : 'spire|auto|0.6', seed * 10 + k)); }
  run('crowd', S); cases++;
  // parallel bundle (webs) and a fan meeting at one point
  run('bundle', Array.from({ length: 5 }, (_, k) => mk(poly(t => [t * 14, k * (0.4 + r() * 0.8)]), [0.15, 0.3, 0.8][k % 3], k % 2 ? 'spire|auto|0.6' : 'bramble|auto|0.6', seed + k)));
  run('fan', Array.from({ length: 7 }, (_, k) => mk(poly(t => [Math.cos(k * 0.9) * t * 8, Math.sin(k * 0.9) * t * 8]), 0.3 + 0.2 * (k % 3), k % 2 ? 'spire|auto|0.6' : 'bramble|auto|0.6', seed * 7 + k)));
  cases += 2;
}
console.log('cases', cases, 'issues', issues.length);
console.log(JSON.stringify(fam, null, 0));
const by = k => issues.filter(i => i.k === k);
for (const k of ['crash', 'badPoint', 'empty', 'slow', 'reach', 'tinyPart']) { const l = by(k); if (!l.length) continue; console.log('\n' + k + ' (' + l.length + ')'); for (const i of l.sort((a, b) => (b.ratio || b.ms || 0) - (a.ratio || a.ms || 0)).slice(0, 8)) console.log('  ', JSON.stringify(i)); }
if (process.env.DETAIL) for (const i of issues.filter(i => (i.sty || '').startsWith(process.env.DETAIL) || i.f === process.env.DETAIL)) console.log(JSON.stringify(i));
