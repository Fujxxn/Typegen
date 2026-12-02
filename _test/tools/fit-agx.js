// Fits render3d.js's compact AgX (inset matrix -> log2 -> one curve per look -> outset matrix -> sRGB) to Blender's own
// AgX as sampled by make-agx-fixture.py. Prints the constants for render3d.js's AGX table.
// Run: node _test/tools/fit-agx.js [--iters 4000]
const path = require('path');
const FX = require(path.join(__dirname, '..', 'regress', 'fixtures', 'agx.json'));
const ITERS = +(process.argv[process.argv.indexOf('--iters') + 1] || 4000) || 4000;
const LO = -12.47393, SPAN = 12.5260688117 - LO, N = 64;      // (lg2 allocation: log2 from LO to 12.526, 25 stops)
const dec = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const enc = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const tOf = v => Math.min(1, Math.max(0, (Math.log2(Math.max(v, 1e-10)) - LO) / SPAN));

// the grey ramp gives each look's curve: t (log position) -> display linear
function curve(look) {
  const g = FX.looks[look].filter(([i]) => i[0] === i[1] && i[1] === i[2]).map(([i, o]) => [tOf(i[0]), dec(o[1])]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1);
    let j = g.findIndex(p => p[0] >= t);
    if (j < 0) out.push(g[g.length - 1][1]);
    else if (j === 0) out.push(g[0][1] * (t / Math.max(g[0][0], 1e-9)) ** 2);
    else { const [a, b] = [g[j - 1], g[j]], f = (t - a[0]) / (b[0] - a[0]); out.push(a[1] + (b[1] - a[1]) * f); }
  }
  return out;
}
const lookup = (C, t) => { const x = Math.min(1, Math.max(0, t)) * (N - 1), i = Math.min(N - 2, Math.floor(x)), f = x - i; return C[i] + (C[i + 1] - C[i]) * f; };
const mat = (p) => [[1 - p[0] - p[1], p[0], p[1]], [p[2], 1 - p[2] - p[3], p[3]], [p[4], p[5], 1 - p[4] - p[5]]];      // rows sum to 1: grey stays grey
const mul = (M, v) => [0, 1, 2].map(r => M[r][0] * v[0] + M[r][1] * v[1] + M[r][2] * v[2]);
const mm = (A, B) => A.map(r => [0, 1, 2].map(c => r[0] * B[0][c] + r[1] * B[1][c] + r[2] * B[2][c]));
const inv = m => { const [a, b, c] = m, d = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  return [[(b[1] * c[2] - b[2] * c[1]) / d, (a[2] * c[1] - a[1] * c[2]) / d, (a[1] * b[2] - a[2] * b[1]) / d], [(b[2] * c[0] - b[0] * c[2]) / d, (a[0] * c[2] - a[2] * c[0]) / d, (a[2] * b[0] - a[0] * b[2]) / d], [(b[0] * c[1] - b[1] * c[0]) / d, (a[1] * c[0] - a[0] * c[1]) / d, (a[0] * b[1] - a[1] * b[0]) / d]]; };
// Rec.709 -> XYZ (D65) -> FilmLight E-Gamut (Blender's config.ocio), and back: Blender's AgX works in E-Gamut
const M709 = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
const XYZ_E = [[1.5250528, -0.3159135, -0.1226583], [-0.5091526, 1.3333274, 0.1382844], [0.0957153, 0.0508974, 0.7879558]];
const TO_E = mm(XYZ_E, M709), FROM_E = inv(TO_E);
function agx(p, C, sat, v) {
  const a = mul(mat(p.slice(0, 6)), mul(TO_E, v)).map(x => Math.max(x, 1e-10));
  let t = a.map(tOf);
  if (sat !== 1) { const l = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; t = t.map(x => l + sat * (x - l)); }
  const d = t.map(x => lookup(C, x));
  return mul(FROM_E, mul(mat(p.slice(6, 12)), d)).map(x => enc(Math.min(1, Math.max(0, x))));
}
function err(p, look, C, sat) {
  let e = 0;
  for (const [i, o] of FX.looks[look]) { const g = agx(p, C, sat, i); for (let k = 0; k < 3; k++) e += (g[k] - o[k]) ** 2; }
  return e;
}
// Nelder-Mead
function nm(f, x0, step, iters) {
  const n = x0.length; let S = [x0.slice()];
  for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += step; S.push(x); }
  let F = S.map(f);
  for (let it = 0; it < iters; it++) {
    const ord = F.map((v, i) => i).sort((a, b) => F[a] - F[b]); S = ord.map(i => S[i]); F = ord.map(i => F[i]);
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) c[k] += S[i][k] / n;
    const at = t => c.map((v, k) => v + t * (S[n][k] - v));
    const r = at(-1), fr = f(r);
    if (fr < F[0]) { const e = at(-2), fe = f(e); if (fe < fr) { S[n] = e; F[n] = fe; } else { S[n] = r; F[n] = fr; } }
    else if (fr < F[n - 1]) { S[n] = r; F[n] = fr; }
    else { const k = at(0.5), fk = f(k); if (fk < F[n]) { S[n] = k; F[n] = fk; } else { for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => S[0][j] + 0.5 * (v - S[0][j])); F[i] = f(S[i]); } } }
  }
  const b = F.indexOf(Math.min(...F)); return S[b];
}
const curves = Object.fromEntries(Object.keys(FX.looks).map(k => [k, curve(k)]));
let p = Array(12).fill(0.08);
for (let r = 0; r < 6; r++) p = nm(q => err(q, 'base', curves.base, 1), p, r ? 0.02 : 0.08, ITERS);
const sats = {};
for (const k of Object.keys(FX.looks)) {
  let best = 1, be = Infinity;
  for (let s = 0.7; s <= 1.2001; s += 0.005) { const e = err(p, k, curves[k], s); if (e < be) { be = e; best = +s.toFixed(3); } }
  sats[k] = best;
}
const report = {};
for (const k of Object.keys(FX.looks)) {
  let mx = 0, sum = 0, n = 0;
  for (const [i, o] of FX.looks[k]) { const g = agx(p, curves[k], sats[k], i); for (let c = 0; c < 3; c++) { const d = Math.abs(g[c] - o[c]) * 255; mx = Math.max(mx, d); sum += d; n++; } }
  report[k] = { max: +mx.toFixed(2), mean: +(sum / n).toFixed(3) };
}
console.log(JSON.stringify({ inset: p.slice(0, 6).map(v => +v.toFixed(7)), outset: p.slice(6).map(v => +v.toFixed(7)), sat: sats, curves: Object.fromEntries(Object.entries(curves).map(([k, c]) => [k, c.map(v => +v.toFixed(6))])) }));
console.error('error in 1/255:', JSON.stringify(report));
if (process.argv.includes('--worst')) {
  const rows = FX.looks.base.map(([i, o]) => { const g = agx(p, curves.base, 1, i); return [Math.max(...g.map((v, k) => Math.abs(v - o[k]) * 255)), i.map(v => +v.toPrecision(3)), o.map(v => +v.toFixed(3)), g.map(v => +v.toFixed(3))]; }).sort((a, b) => b[0] - a[0]);
  console.error(rows.slice(0, 10).map(r => JSON.stringify(r)).join('\n'));
  const hist = [2, 4, 8, 16, 32].map(t => [t, rows.filter(r => r[0] > t).length]); console.error('over:', JSON.stringify(hist));
}
