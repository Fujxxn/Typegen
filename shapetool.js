/* ============================================================
   Shape tool geometry: a hand-drawn line in, clean vector outlines out.
     loop (the line comes back to where it started) -> a filled shape. Wherever the hand turned sharply is a TIP
          (a hard corner); everything between two tips becomes one clean sweep (as few cubic curves as fit).
          A loop with no sharp turn is a smooth closed form (circle, egg, lens without points).
     open line -> a BLADE: a body laid along the line, sharp at both ends, widest a little before the middle.
          An end that starts or stops inside ink already there is ROOTED: it stays full width and sinks into
          that ink, so the blade grows out of it like a thorn or claw.
   Output paths use Typegen's vector format: { closed: true, nodes: [{ x, y, ix, iy, ox, oy, c }] } (cubic between
   node.o* and the next node's i*). `cut: true` marks a path that bites ink away instead of adding it.
   Pure functions, no DOM: app.js uses them, and training-data/shapes/tool-fit.js runs them in Node.
   ============================================================ */
(function (root) {
'use strict';
const hyp = Math.hypot, TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const unit = v => { const l = hyp(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

function length(P, closed) { let s = 0; for (let i = 1; i < P.length; i++) s += hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (closed && P.length) s += hyp(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]); return s; }

// even spacing along the line (a closed line also covers its last-to-first gap)
function resample(P, step, closed) {
  const src = closed ? [...P, P[0]] : P, out = [src[0]];
  let carry = 0;
  for (let i = 1; i < src.length; i++) {
    const a = src[i - 1], b = src[i], d = hyp(b[0] - a[0], b[1] - a[1]);
    let t = step - carry;
    while (t <= d) { out.push([a[0] + (b[0] - a[0]) * t / d, a[1] + (b[1] - a[1]) * t / d]); t += step; }
    carry = d - (t - step);
  }
  if (closed) { if (out.length > 2 && hyp(out.at(-1)[0] - out[0][0], out.at(-1)[1] - out[0][1]) < step * 0.5) out.pop(); }
  else if (hyp(out.at(-1)[0] - P.at(-1)[0], out.at(-1)[1] - P.at(-1)[1]) > step * 0.2) out.push(P.at(-1).slice());
  return out;
}
function smooth(P, k, closed, passes = 2) {
  let Q = P;
  for (let p = 0; p < passes; p++) {
    const n = Q.length, R = [];
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, c = 0;
      for (let j = -k; j <= k; j++) {
        let m = i + j;
        if (closed) m = (m + n) % n; else if (m < 0 || m >= n) continue;
        x += Q[m][0]; y += Q[m][1]; c++;
      }
      R.push(closed || (i > 0 && i < n - 1) ? [x / c, y / c] : Q[i].slice());
    }
    Q = R;
  }
  return Q;
}

// how far the line turns at i, judged k samples either side (0 = straight on, PI = doubles back)
function turn(P, i, k) {
  const n = P.length, a = P[(i - k + n) % n], b = P[i], c = P[(i + k) % n];
  const u = unit(sub(b, a)), v = unit(sub(c, b));
  return Math.acos(Math.max(-1, Math.min(1, dot(u, v))));
}

// Tips of a closed line: places where it turns hard within a short stretch.
// `sharp` is the least turn (radians) that counts; the stretch is `reach` of the whole length.
function findTips(P, { sharp = 1.15, reach = 0.012 } = {}) {
  const n = P.length, k = Math.max(2, Math.round(n * reach)), T = P.map((_, i) => turn(P, i, k));
  const tips = [];
  for (let i = 0; i < n; i++) {
    if (T[i] < sharp) continue;
    let best = true;
    for (let j = -k; j <= k && best; j++) if (j && (T[(i + j + n) % n] > T[i] || (T[(i + j + n) % n] === T[i] && j < 0))) best = false;
    if (best) tips.push(i);
  }
  // the exact corner: where a tighter look turns hardest
  const k2 = Math.max(1, Math.round(k / 3));
  return tips.map(i => { let b = i, bt = -1; for (let j = -k; j <= k; j++) { const m = (i + j + n) % n, t = turn(P, m, k2); if (t > bt) { bt = t; b = m; } } return b; })
    .filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
}

/* ---------- curve fitting (Schneider, with reparameterisation) ---------- */
function bez(b, t) { const u = 1 - t; return [u * u * u * b[0][0] + 3 * u * u * t * b[1][0] + 3 * u * t * t * b[2][0] + t * t * t * b[3][0], u * u * u * b[0][1] + 3 * u * u * t * b[1][1] + 3 * u * t * t * b[2][1] + t * t * t * b[3][1]]; }
function bezD(b, t) { const u = 1 - t; return [3 * u * u * (b[1][0] - b[0][0]) + 6 * u * t * (b[2][0] - b[1][0]) + 3 * t * t * (b[3][0] - b[2][0]), 3 * u * u * (b[1][1] - b[0][1]) + 6 * u * t * (b[2][1] - b[1][1]) + 3 * t * t * (b[3][1] - b[2][1])]; }
function bezDD(b, t) { const u = 1 - t; return [6 * u * (b[2][0] - 2 * b[1][0] + b[0][0]) + 6 * t * (b[3][0] - 2 * b[2][0] + b[1][0]), 6 * u * (b[2][1] - 2 * b[1][1] + b[0][1]) + 6 * t * (b[3][1] - 2 * b[2][1] + b[1][1])]; }

// fit P (open run, ends fixed) with cubics; t1 / t2 = unit tangents leaving the start and leaving the end backwards
function fitRun(P, tol, t1, t2) {
  const out = [];
  const tanAt = (i, dir) => { let j = i + dir; while (j > 0 && j < P.length - 1 && hyp(P[j][0] - P[i][0], P[j][1] - P[i][1]) < tol * 2) j += dir; j = Math.max(0, Math.min(P.length - 1, j)); return unit(sub(P[j], P[i])); };
  const gen = (f, l, u, ta, tb) => {
    const p0 = P[f], p3 = P[l];
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i <= l - f; i++) {
      const t = u[i], s = 1 - t, b1 = 3 * t * s * s, b2 = 3 * t * t * s, b03 = s * s * s + b1, b23 = b2 + t * t * t;
      const a0 = [ta[0] * b1, ta[1] * b1], a1 = [tb[0] * b2, tb[1] * b2], tmp = [P[f + i][0] - p0[0] * b03 - p3[0] * b23, P[f + i][1] - p0[1] * b03 - p3[1] * b23];
      c00 += dot(a0, a0); c01 += dot(a0, a1); c11 += dot(a1, a1); x0 += dot(a0, tmp); x1 += dot(a1, tmp);
    }
    const det = c00 * c11 - c01 * c01, seg = hyp(p3[0] - p0[0], p3[1] - p0[1]);
    let al = det ? (x0 * c11 - x1 * c01) / det : 0, ar = det ? (c00 * x1 - c01 * x0) / det : 0;
    if (!(al > seg * 0.01) || !(ar > seg * 0.01) || al > seg * 4 || ar > seg * 4) al = ar = seg / 3;
    return [p0, [p0[0] + ta[0] * al, p0[1] + ta[1] * al], [p3[0] + tb[0] * ar, p3[1] + tb[1] * ar], p3];
  };
  const err = (f, l, b, u) => { let m = 0, at = (f + l) >> 1; for (let i = 1; i < l - f; i++) { const q = bez(b, u[i]), d = (q[0] - P[f + i][0]) ** 2 + (q[1] - P[f + i][1]) ** 2; if (d > m) { m = d; at = f + i; } } return [m, at]; };
  const repar = (f, l, b, u) => u.map((t, i) => {
    if (i === 0 || i === u.length - 1) return t;
    const q = sub(bez(b, t), P[f + i]), d1 = bezD(b, t), d2 = bezDD(b, t), den = dot(d1, d1) + dot(q, d2);
    const nt = den ? t - dot(q, d1) / den : t;
    return Math.max(0, Math.min(1, nt));
  });
  const fit = (f, l, ta, tb, depth) => {
    if (l - f < 2) { const d = hyp(P[l][0] - P[f][0], P[l][1] - P[f][1]) / 3; out.push([P[f], [P[f][0] + ta[0] * d, P[f][1] + ta[1] * d], [P[l][0] + tb[0] * d, P[l][1] + tb[1] * d], P[l]]); return; }
    let u = [0];
    for (let i = f + 1; i <= l; i++) u.push(u.at(-1) + hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const tot = u.at(-1) || 1; u = u.map(v => v / tot);
    let b = gen(f, l, u, ta, tb), [e, at] = err(f, l, b, u);
    for (let it = 0; it < 6 && e > tol * tol && e < 16 * tol * tol; it++) { u = repar(f, l, b, u); b = gen(f, l, u, ta, tb); [e, at] = err(f, l, b, u); }
    if (e <= tol * tol || depth > 12) { out.push(b); return; }
    const tc = unit(sub(P[Math.max(at - 1, f)], P[Math.min(at + 1, l)]));     // pieces meet without a kink
    fit(f, at, ta, tc, depth + 1);
    fit(at, l, [-tc[0], -tc[1]], tb, depth + 1);
  };
  fit(0, P.length - 1, t1 || tanAt(0, 1), t2 || tanAt(P.length - 1, -1), 0);
  return out;
}

// a ring of cubic pieces -> Typegen nodes. `corner[i]` says piece i starts at a tip.
function ringNodes(pieces, corner) {
  const n = pieces.length;
  return pieces.map((b, i) => {
    const prev = pieces[(i - 1 + n) % n];
    return { x: b[0][0], y: b[0][1], ix: prev[2][0], iy: prev[2][1], ox: b[1][0], oy: b[1][1], c: false, tip: !!corner[i] };
  });
}

// One cubic through Q with its ends fixed and its two handles free: least squares, then the parameter of every point
// is moved to its nearest place on the curve and the fit is redone (a few rounds).
function fit1(Q) {
  const n = Q.length, p0 = Q[0], p3 = Q[n - 1];
  let u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1] + hyp(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
  const tot = u[n - 1] || 1; u = u.map(v => v / tot);
  let b = null;
  for (let it = 0; it < 6; it++) {
    let a11 = 0, a12 = 0, a22 = 0, rx1 = 0, rx2 = 0, ry1 = 0, ry2 = 0;
    for (let i = 0; i < n; i++) {
      const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b3 = t * t * t;
      const px = Q[i][0] - b0 * p0[0] - b3 * p3[0], py = Q[i][1] - b0 * p0[1] - b3 * p3[1];
      a11 += b1 * b1; a12 += b1 * b2; a22 += b2 * b2; rx1 += b1 * px; rx2 += b2 * px; ry1 += b1 * py; ry2 += b2 * py;
    }
    const det = a11 * a22 - a12 * a12;
    if (Math.abs(det) < 1e-12) { const d = sub(p3, p0); b = [p0, [p0[0] + d[0] / 3, p0[1] + d[1] / 3], [p0[0] + d[0] * 2 / 3, p0[1] + d[1] * 2 / 3], p3]; break; }
    b = [p0, [(rx1 * a22 - rx2 * a12) / det, (ry1 * a22 - ry2 * a12) / det], [(a11 * rx2 - a12 * rx1) / det, (a11 * ry2 - a12 * ry1) / det], p3];
    if (it < 5) u = u.map((t, i) => {
      if (i === 0 || i === n - 1) return t;
      const q = sub(bez(b, t), Q[i]), d1 = bezD(b, t), d2 = bezDD(b, t), den = dot(d1, d1) + dot(q, d2);
      return Math.max(0, Math.min(1, den ? t - dot(q, d1) / den : t));
    });
  }
  let sse = 0;
  for (let i = 0; i < n; i++) { const q = bez(b, u[i]); sse += (q[0] - Q[i][0]) ** 2 + (q[1] - Q[i][1]) ** 2; }
  return { b, sse, rms: Math.sqrt(sse / n) };
}

// The SIMPLEST curve that follows Q: one cubic if it stays within `tol` (root-mean-square), otherwise two (split
// where the pair fits best), and so on, at most 2^depth pieces. Pieces meet without a kink.
// A hand's wobble is far below what a second piece would buy back, so it is simply averaged away.
// how many times a chain of cubics changes the way it bends (tribal sweeps: 0 for a C, 1 for an S)
function bendChanges(chain) {
  let last = 0, n = 0;
  for (const b of chain) for (let i = 1; i < 24; i++) {
    const d1 = bezD(b, i / 24), d2 = bezDD(b, i / 24), c = d1[0] * d2[1] - d1[1] * d2[0], l = Math.pow(dot(d1, d1), 1.5) || 1;
    const sg = Math.abs(c / l) * hyp(b[3][0] - b[0][0], b[3][1] - b[0][1]) < 0.02 ? 0 : Math.sign(c);
    if (sg && last && sg !== last) n++;
    if (sg) last = sg;
  }
  return n;
}

function fitSimple(Q, tol, depth = 3, corner = 0.6, minLen = 0, maxBends = Infinity) {
  const rec = (Q, d) => {
    const f = fit1(Q);
    if (f.rms <= tol || d <= 0 || Q.length < 10) return [f.b];
    let best = null;
    const cum = [0]; for (let i = 1; i < Q.length; i++) cum.push(cum[i - 1] + hyp(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
    for (let k = 1; k < 16; k++) {
      const at = Math.round(Q.length * (0.12 + 0.76 * k / 16));
      if (at < 4 || at > Q.length - 5) continue;
      if (cum[at] < minLen || cum[cum.length - 1] - cum[at] < minLen) continue;     // no piece shorter than a real sweep: a waver is never traced
      const e = fit1(Q.slice(0, at + 1)).sse + fit1(Q.slice(at)).sse;
      if (!best || e < best.e) best = { e, at };
    }
    if (!best || best.e >= f.sse * GAIN.v) return [f.b];       // splitting buys little: keep the one sweep
    const two = [...rec(Q.slice(0, best.at + 1), d - 1), ...rec(Q.slice(best.at), d - 1)];
    // a split that makes the line change its bend more than a sweep does is following a waver: keep the one sweep
    if (best.e > 0.3 * f.sse && bendChanges(two) > Math.max(maxBends, bendChanges([f.b]))) return [f.b];      // (a split that removes most of the misfit is a real feature, e.g. a corner the hand rounded: always kept)
    return two;
  };
  const out = rec(Q, depth);
  // where two pieces meet at a real angle the drawing had a corner there: keep it sharp (marked), else smooth the join
  for (let i = 0; i + 1 < out.length; i++) {
    const a = unit(sub(out[i][3], out[i][2])), b = unit(sub(out[i + 1][1], out[i + 1][0]));
    if (Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) > (corner || 0.6)) out[i + 1].corner = true; else smoothJoin(out[i], out[i + 1]);
  }
  return out;
}
// make the end of cubic L and the start of cubic R leave their shared point in one direction (handle lengths kept)
function smoothJoin(L, R) {
  const P = L[3];
  const dir = unit([(P[0] - L[2][0]) + (R[1][0] - P[0]), (P[1] - L[2][1]) + (R[1][1] - P[1])]);
  const la = hyp(P[0] - L[2][0], P[1] - L[2][1]), lb = hyp(R[1][0] - P[0], R[1][1] - P[1]);
  L[2] = [P[0] - dir[0] * la, P[1] - dir[1] * la]; R[1] = [P[0] + dir[0] * lb, P[1] + dir[1] * lb];
}

const GAIN = { v: 0.85 }, DEPTH = { v: 4 }, MINLEN = { v: 30 }, BENDS = { v: 1 }, SHAKEW = { v: 8 };   // MINLEN: shortest sweep, in screen px   // a split must cut the misfit to this share or less
const sizeOf = P => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return hyp(x1 - x0, y1 - y0); };

// Where a loop closes the hand overshoots or stops short: cut the line where its end comes nearest its start.
function closeLoop(raw) {
  const n = raw.length, w = Math.max(3, Math.floor(n * 0.25));
  let best = { d: Infinity, i: n - 1, j: 0 };
  for (let i = n - w; i < n; i++) for (let j = 0; j < w; j++) { const d = hyp(raw[i][0] - raw[j][0], raw[i][1] - raw[j][1]); if (d < best.d && i - j > n / 2) best = { d, i, j }; }
  return raw.slice(best.j, best.i + 1);
}

// A drawn loop -> one closed path with sharp tips and clean sweeps.
//   px: drawing units per screen pixel (how big a hand's wobble is); the fit forgives about 1.5 px of wobble.
// One setting, opts.smooth (0 = follow the hand closely ... 1 = the cleanest shape the line allows), sets everything
// that decides how much of the hand's line survives. Default 0.7.
function smoothness(sm = 0.7) {
  return {
    depth: sm >= 0.9 ? 0 : sm >= 0.6 ? 1 : sm >= 0.3 ? 2 : 4,      // pieces per edge: 1, 2, 4, 16 at most
    minLen: 30 + 90 * sm,                                          // shortest sweep (screen px)
    wobble: 1.3 + 3 * sm,                                          // misfit forgiven, in multiples of the measured shake
    tipReach: 8 + 12 * sm,                                         // a corner must turn within this stretch (screen px)
    iron: 2.5 + 4 * sm,                                            // shake smoothed out before tips are looked for (screen px)
  };
}

function loopPath(raw0, opts = {}) {
  const px = opts.px || opts.minTol || 0.02, raw = closeLoop(raw0), K = smoothness(opts.smooth);
  const L = length(raw, true), step = Math.max(L / 1500, Math.min(px, L / 150));
  const R = resample(raw, step, true), n = R.length;
  const S = smooth(R, Math.max(1, Math.round(K.iron * px / step)), true, 2);       // shake ironed out
  // how shaky THIS line is: how far the hand's points sit from the same line smoothed over a few px.
  // The fit forgives about that much, so a careful line keeps its detail and a shaky one is ironed flat.
  const Wv = smooth(R, Math.max(1, Math.round(SHAKEW.v * px / step)), true, 2), dev = [];
  for (let i = 0; i < n; i++) dev.push(hyp(R[i][0] - Wv[i][0], R[i][1] - Wv[i][1]));
  dev.sort((a, b) => a - b);
  const shake = dev[n >> 1] * 1.25, tol = Math.max(0.3 * px, (opts.wobble ?? K.wobble) * shake);      // median: a few tight curls are not shake
  // tips: the turn is judged over a stretch of at least 8 px, so jitter never reads as a corner;
  // two tips closer than twice that stretch are one tip (the sharper)
  const reach = Math.max(0.012, K.tipReach * px / L), k = Math.max(2, Math.round(n * reach));
  let tips = opts.noTips ? [] : findTips(S, { sharp: 0.8, ...opts, reach });      // noTips: a smooth closed form whatever the hand did
  const gapMin = 2 * k;
  for (let changed = true; changed && tips.length > 1;) {
    changed = false;
    for (let j = 0; j < tips.length; j++) {
      const a = tips[j], b = tips[(j + 1) % tips.length];
      if ((b - a + n) % n < gapMin) { tips.splice(turn(S, a, k) >= turn(S, b, k) ? (j + 1) % tips.length : j, 1); changed = true; break; }
    }
  }
  const pieces = [], corner = [];
  if (!tips.length) {             // no tips: a smooth closed form (circle, egg) - four quarters at least, every join smooth
    const out = [];
    for (let q = 0; q < 4; q++) {
      const a = Math.round(q * n / 4), b = Math.round((q + 1) * n / 4), run = [];
      for (let i = a; i <= b; i++) run.push(S[i % n]);
      out.push(...fitSimple(run, tol, 1, Infinity));
    }
    for (let i = 0; i < out.length; i++) smoothJoin(out[i], out[(i + 1) % out.length]);
    for (const b of out) { pieces.push(b); corner.push(false); }
  } else {
    for (let j = 0; j < tips.length; j++) {
      const a = tips[j], b = tips[(j + 1) % tips.length], run = [];
      for (let i = a; ; i = (i + 1) % n) { run.push(S[i]); if (i === b && run.length > 1) break; if (run.length > n + 1) break; }
      if (run.length < 2) continue;
      // the tip is where the hand put it; the few px round it (where a hand loops about a point) are left out of the
      // fit, so each side comes into the tip on its own clean line
      run[0] = R[a]; run[run.length - 1] = R[b];
      const cut = Math.min(Math.floor(run.length * 0.15), Math.round(4 * px / step));
      const Q = cut > 0 && run.length - 2 * cut > 6 ? [run[0], ...run.slice(1 + cut, run.length - 1 - cut), run[run.length - 1]] : run;
      fitSimple(Q, tol, opts.smooth === undefined ? DEPTH.v : K.depth, 0.6, (opts.smooth === undefined ? MINLEN.v : K.minLen) * px, BENDS.v).forEach((pc, i) => { pieces.push(pc); corner.push(i === 0 || !!pc.corner); });
    }
  }
  return { closed: true, nodes: ringNodes(pieces, corner) };
}

// A drawn open line -> a blade along it.
//   width   - widest the body gets (drawing units)
//   belly   - where along it the widest point is (0 = start, 1 = end)
//   rootA / rootB - that end grows out of ink already there: full width, sunk half a width into it
// The line itself is first replaced by its simplest curve, so the blade's edges carry none of the hand's wobble.
//   fat     - if given, width = fat x the line's length (a longer blade is a fatter one)
function bladePath(raw, { width = 1, fat = 0, belly = 0.42, rootA = false, rootB = false, px = 0, minTol = 0.01, smooth: sm } = {}) {
  const L = length(raw, false);
  if (L < 1e-6) return null;
  px = px || minTol;
  if (fat) width = fat * L;
  const K = smoothness(sm);
  const R = resample(raw, L / 200, false);
  const spine = fitSimple(R, 1.5 * px + 0.004 * L, sm === undefined ? 2 : Math.min(2, K.depth), 0.6, (sm === undefined ? MINLEN.v : K.minLen) * px, 1);       // one C or S, no wavers
  let S = [];
  spine.forEach((b, k) => { for (let i = k ? 1 : 0; i <= 60; i++) S.push(bez(b, i / 60)); });
  const sink = (i, dir) => { const a = S[i], b = S[i + dir], u = unit(sub(a, b)); return [a[0] + u[0] * width * 0.5, a[1] + u[1] * width * 0.5]; };
  if (rootA) S = [sink(0, 1), ...S];
  if (rootB) S = [...S, sink(S.length - 1, -1)];
  const cum = [0];
  for (let i = 1; i < S.length; i++) cum.push(cum[i - 1] + hyp(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]));
  const tot = cum.at(-1);
  const prof = t => {
    if (t < belly) return rootA ? 1 : Math.pow(Math.sin(Math.PI / 2 * t / belly), 0.85);
    return rootB ? 1 : Math.pow(Math.sin(Math.PI / 2 * (1 - t) / (1 - belly)), 1.15);
  };
  const left = [], right = [];
  for (let i = 0; i < S.length; i++) {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], d = unit(sub(b, a)), nrm = [-d[1], d[0]];
    const h = width / 2 * prof(cum[i] / tot);
    left.push([S[i][0] + nrm[0] * h, S[i][1] + nrm[1] * h]);
    right.push([S[i][0] - nrm[0] * h, S[i][1] - nrm[1] * h]);
  }
  const tol = Math.max(0.5 * px, width * 0.015);
  const pieces = [], corner = [];
  const add = (run, startTip) => fitSimple(run, tol, 2).forEach((pc, k) => { pieces.push(pc); corner.push(k === 0 && startTip); });
  // ring: start tip -> along the left side -> end -> back along the right side
  add(left, true);
  if (rootB) add([left.at(-1), right.at(-1)], true);
  add(right.slice().reverse(), !rootB);
  if (rootA) add([right[0], left[0]], true);
  return { closed: true, nodes: ringNodes(pieces, corner) };
}

/* ---------- copies ---------- */
const mapNodes = (path, f) => ({ ...path, nodes: path.nodes.map(n => { const p = f([n.x, n.y]), i = f([n.ix, n.iy]), o = f([n.ox, n.oy]); return { ...n, x: p[0], y: p[1], ix: i[0], iy: i[1], ox: o[0], oy: o[1] }; }) });
const mirrored = (path, axis) => mapNodes(path, ([x, y]) => [2 * axis - x, y]);
const turned = (path, cx, cy, a) => { const c = Math.cos(a), s = Math.sin(a); return mapNodes(path, ([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); };

// Points that land within `snap` of the mirror line or the turning centre are put exactly on it (handles move with
// them), so halves and turns close up without slivers.
function snapTips(path, { axis = null, centre = null, snap = 0 }) {
  for (const n of path.nodes) {
    let dx = 0, dy = 0;
    const reach = n.tip ? snap : snap / 3;          // a tip is pulled from further away than a point along a sweep (narrow spikes keep their width)
    if (centre && hyp(n.x - centre[0], n.y - centre[1]) < reach) { dx = centre[0] - n.x; dy = centre[1] - n.y; }
    else if (axis !== null && Math.abs(n.x - axis) < reach) dx = axis - n.x;
    if (dx || dy) { n.x += dx; n.y += dy; n.ix += dx; n.iy += dy; n.ox += dx; n.oy += dy; }
  }
  return path;
}

// Everything one gesture makes: the shape, then its mirror twin and turned copies.
//   opts: { closeGap, mirror, axis, turns, centre, snap, cut, width, belly, rootA, rootB, minTol }
// Hesitations out: a relaxed hand stops, backs up a few px or makes a tiny loop, then goes on. Wherever the line comes
// back within `near` of itself after travelling no more than `span`, that stretch is cut out. Then points closer than
// `near` to the last one kept are dropped (a slow hand's crowd of points).
function despike(raw, span, near) {
  // a hesitation carries on the way the line was going; a spike's tip turns back (that one is kept)
  const dirAt = (k, sgn) => { let m = k; while (m + sgn >= 0 && m + sgn < raw.length && hyp(raw[m][0] - raw[k][0], raw[m][1] - raw[k][1]) < span / 2) m += sgn; return [(raw[k][0] - raw[m][0]) * -sgn, (raw[k][1] - raw[m][1]) * -sgn]; };
  const onward = (i, j) => { const a = dirAt(i, -1), b = dirAt(j, 1); return a[0] * b[0] + a[1] * b[1] > 0; };
  const out = [];
  let i = 0;
  while (i < raw.length) {
    const p = raw[i];
    out.push(p);
    let jump = i + 1, along = 0;
    for (let j = i + 1; j < raw.length; j++) {
      along += hyp(raw[j][0] - raw[j - 1][0], raw[j][1] - raw[j - 1][1]);
      if (along > span) break;
      if (along > 2 * near && hyp(raw[j][0] - p[0], raw[j][1] - p[1]) < near && onward(i, j)) jump = j + 1;   // came back here and went on: skip the excursion
    }
    i = jump;
    while (i < raw.length && hyp(raw[i][0] - p[0], raw[i][1] - p[1]) < near) i++;
  }
  if (out[out.length - 1] !== raw[raw.length - 1]) out.push(raw[raw.length - 1]);
  return out;
}

function gesture(raw, opts = {}) {
  const px0 = opts.px || opts.minTol || 0.02;
  if (raw.length > 3) raw = despike(raw, 30 * px0, 3 * px0);
  if (raw.length < 3) return [];
  const L = length(raw, false), gap = hyp(raw[0][0] - raw.at(-1)[0], raw[0][1] - raw.at(-1)[1]);
  const closed = gap <= Math.max(opts.closeGap || 0, 0.12 * L);
  let base = closed ? loopPath(raw, opts) : bladePath(raw, opts);
  if (!base || base.nodes.length < 2) return [];
  if (opts.cut) base.cut = true;
  snapTips(base, { axis: opts.mirror ? opts.axis : null, centre: (opts.turns || 1) > 1 ? opts.centre : null, snap: opts.snap || 0 });
  let out = [base];
  // a shape that already sits evenly across the mirror line (a round bite centred on it) needs no twin
  const evenOn = p => { let x0 = Infinity, x1 = -Infinity; for (const n of p.nodes) for (const x of [n.x, n.ix, n.ox]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); } return Math.abs((x0 + x1) / 2 - opts.axis) < Math.max(opts.snap || 0, (x1 - x0) * 0.02); };
  if (opts.mirror && !evenOn(base)) out = out.concat(out.map(p => mirrored(p, opts.axis)));
  const N = Math.max(1, opts.turns | 0 || 1);
  if (N > 1) { const all = []; for (let k = 0; k < N; k++) for (const p of out) all.push(k ? turned(p, opts.centre[0], opts.centre[1], k * TAU / N) : p); out = all; }
  return out.map((p, i) => i ? { ...p, twin: 1 } : p);
}

const api = { despike, smoothness, GAIN, DEPTH, MINLEN, BENDS, SHAKEW, bendChanges, gesture, loopPath, bladePath, findTips, fitRun, fitSimple, fit1, closeLoop, resample, smooth, mirrored, turned, snapTips };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ShapeTool = api;
})(typeof window !== 'undefined' ? window : globalThis);
