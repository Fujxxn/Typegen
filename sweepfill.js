/* ============================================================
   Sweep & fill: tribal shapes from crossing lines.
     1. Every stroke is a SWEEP: one clean curve (a C or an S; a loop becomes a smooth closed curve). Its ends are carried
        on a little in a straight line, so a line that stops just short of another still meets it.
     2. A click inside a pocket the sweeps close off FILLS it. The outline is made of the exact pieces of the sweeps
        between the points where they cross - so tips are as sharp as the crossing, and a tail is as long and thin as
        the two lines that make it are close.
   A sweep: { closed, cubics: [[p0, c1, c2, p3], ...] } in drawing units.
   Output paths use Typegen's vector format (see shapetool.js). Needs shapetool.js (ShapeTool) for the curve fitting.
   Pure functions, no DOM: app.js uses them, training-data/shapes/sweep-fit.js runs them in Node.
   ============================================================ */
(function (root) {
'use strict';
const ST = root.ShapeTool || (typeof require !== 'undefined' ? require('./shapetool.js') : null);
const hyp = Math.hypot;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const unit = v => { const l = hyp(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const bez = (b, t) => { const u = 1 - t; return [u * u * u * b[0][0] + 3 * u * u * t * b[1][0] + 3 * u * t * t * b[2][0] + t * t * t * b[3][0], u * u * u * b[0][1] + 3 * u * u * t * b[1][1] + 3 * u * t * t * b[2][1] + t * t * t * b[3][1]]; };
const bezD = (b, t) => { const u = 1 - t; return [3 * u * u * (b[1][0] - b[0][0]) + 6 * u * t * (b[2][0] - b[1][0]) + 3 * t * t * (b[3][0] - b[2][0]), 3 * u * u * (b[1][1] - b[0][1]) + 6 * u * t * (b[2][1] - b[1][1]) + 3 * t * t * (b[3][1] - b[2][1])]; };
const lineCubic = (a, b) => [a, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + (b[0] - a[0]) * 2 / 3, a[1] + (b[1] - a[1]) * 2 / 3], b];

/* ---------- 1. a stroke -> a sweep ---------- */
//   px: drawing units per screen px.  ext: how far the ends are carried on (screen px).  smooth: as the Shape tool.
function sweepFromStroke(raw, { px = 1, ext = 14, smooth = 0.8 } = {}) {
  if (raw.length > 3) raw = ST.despike(raw, 30 * px, 3 * px);
  if (raw.length < 2) return null;
  let L = 0; for (let i = 1; i < raw.length; i++) L += hyp(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]);
  if (L < 6 * px) return null;
  // a loop if the end comes back near the start (anywhere in its first stretch - a relaxed hand leaves it a bit open)
  const z = raw[raw.length - 1];
  let gap = Infinity, run = 0;
  for (let i = 0; i < raw.length - 1; i++) { if (i) run += hyp(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); if (run > 0.2 * L) break; gap = Math.min(gap, hyp(raw[i][0] - z[0], raw[i][1] - z[1])); }   // (never the end point itself)
  if (raw.length >= 8 && gap <= Math.max(24 * px, 0.06 * L) && gap * 8 < L && L > 60 * px) {          // a loop: a closed curve (circle, egg, lens...); a short hook is not one
    const path = ST.loopPath(raw, { px, smooth, noTips: true });      // a loop line is a round form; points come from crossing lines
    return { closed: true, cubics: nodesToCubics(path.nodes) };
  }
  const K = ST.smoothness(smooth), R = ST.resample(raw, L / 200, false);
  const core = ST.fitSimple(R, 1.5 * px + 0.004 * L, Math.min(1, K.depth), 0.6, K.minLen * px, 1);
  return withExt({ closed: false, core, ext: ext * px });
}
// an open sweep's curves: its drawn core, carried on in a straight line at both ends
function withExt(sw) {
  if (sw.closed) return sw;
  const a = sw.core[0], z = sw.core[sw.core.length - 1], e = sw.ext;
  const da = unit(sub(a[0], hyp(a[1][0] - a[0][0], a[1][1] - a[0][1]) > 1e-9 ? a[1] : a[3])), dz = unit(sub(z[3], hyp(z[2][0] - z[3][0], z[2][1] - z[3][1]) > 1e-9 ? z[2] : z[0]));
  sw.cubics = [lineCubic([a[0][0] + da[0] * e, a[0][1] + da[1] * e], a[0]), ...sw.core, lineCubic(z[3], [z[3][0] + dz[0] * e, z[3][1] + dz[1] * e])];
  return sw;
}
// move one end of an open sweep to p (its handle moves with it, so the curve keeps its shape)
function moveEnd(sw, end, p) {
  const b = end ? sw.core[sw.core.length - 1] : sw.core[0], i = end ? 3 : 0, h = end ? 2 : 1, d = sub(p, b[i]);
  b[i] = p.slice(); b[h] = [b[h][0] + d[0], b[h][1] + d[1]];
  withExt(sw);
}
// Ends that stop near something are joined to it, so pockets close: two free ends near each other meet at their middle
// (a tip); an end near the body of another sweep is put on it. `reach` in drawing units. Changes the sweeps in place.
function joinEnds(sweeps, fresh, reach) {
  const ends = sw => sw.closed ? [] : [[sw, 0, sw.core[0][0]], [sw, 1, sw.core[sw.core.length - 1][3]]];
  // the new lines' ends, and any loose end already there that the new lines now come near
  const near = (p, sw) => (sw.closed ? sw.cubics : sw.core).some(b => { const q = bez(b, project(b, p)); return hyp(q[0] - p[0], q[1] - p[1]) < reach; });
  const todo = [];
  for (const sw of fresh) for (const en of ends(sw)) todo.push(en);
  for (const o of sweeps) if (!fresh.includes(o)) for (const en of ends(o)) if (fresh.some(f => near(en[2], f))) todo.push(en);
  for (const [s, e] of todo) {
    const p = e ? s.core[s.core.length - 1][3] : s.core[0][0];
    // nearest free end of another sweep
    let best = null;
    for (const o of sweeps) if (o !== s) for (const [os, oe, q] of ends(o)) { const d = hyp(q[0] - p[0], q[1] - p[1]); if (d < reach && (!best || d < best.d)) best = { d, os, oe, q }; }
    if (best) { const m = [(p[0] + best.q[0]) / 2, (p[1] + best.q[1]) / 2]; moveEnd(s, e, m); moveEnd(best.os, best.oe, m); continue; }
    // nearest point on another sweep's drawn curve
    let onto = null;
    for (const o of sweeps) if (o !== s) for (const b of (o.closed ? o.cubics : o.core)) {
      const t = project(b, p), q = bez(b, t), d = hyp(q[0] - p[0], q[1] - p[1]);
      if (d < reach && (!onto || d < onto.d)) onto = { d, q };
    }
    if (onto) moveEnd(s, e, onto.q);
  }
}
function nodesToCubics(nodes) {
  const n = nodes.length, out = [];
  for (let i = 0; i < n; i++) { const a = nodes[i], b = nodes[(i + 1) % n]; out.push([[a.x, a.y], [a.ox, a.oy], [b.ix, b.iy], [b.x, b.y]]); }
  return out;
}
const mapSweep = (s, f) => withExt({ ...s, cubics: s.cubics.map(b => b.map(f)), core: s.core && s.core.map(b => b.map(f)) });
const mirrorSweep = (s, axis) => mapSweep(s, ([x, y]) => [2 * axis - x, y]);
const turnSweep = (s, c, a) => { const cs = Math.cos(a), sn = Math.sin(a); return mapSweep(s, ([x, y]) => [c[0] + (x - c[0]) * cs - (y - c[1]) * sn, c[1] + (x - c[0]) * sn + (y - c[1]) * cs]); };

/* ---------- 2. the pocket under a click -> an exact outline ---------- */
// Curves: every cubic of every sweep, flattened (64 steps) for the walls and for finding which curve a point is on.
function curveList(sweeps) {
  const C = [];
  sweeps.forEach((s, si) => s.cubics.forEach((b, k) => {
    const pts = []; for (let i = 0; i <= 64; i++) pts.push(bez(b, i / 64));
    C.push({ b, si, k, n: s.cubics.length, closed: s.closed, pts });
  }));
  return C;
}
// nearest point on cubic: coarse search then Newton
function project(b, p, t0) {
  let t = t0, bd = Infinity;
  if (t0 === undefined) for (let i = 0; i <= 64; i++) { const q = bez(b, i / 64), d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; t = i / 64; } }
  for (let it = 0; it < 8; it++) {
    const q = sub(bez(b, t), p), d1 = bezD(b, t), h = 1e-4, d2 = sub(bezD(b, Math.min(1, t + h)), bezD(b, Math.max(0, t - h))).map(v => v / (Math.min(1, t + h) - Math.max(0, t - h)));
    const den = dot(d1, d1) + dot(q, d2); if (!den) break;
    t = Math.max(0, Math.min(1, t - dot(q, d1) / den));
  }
  return t;
}
// where two cubics cross, starting from parameters near it (Newton on C1(s) - C2(t) = 0)
function cross(b1, b2, s, t) {
  for (let it = 0; it < 20; it++) {
    const f = sub(bez(b1, s), bez(b2, t)), A = bezD(b1, s), B = bezD(b2, t);
    // solve [A, -B] [x, y] = -f
    const det = A[0] * -B[1] + B[0] * A[1];
    if (Math.abs(det) < 1e-12) break;
    const x = (f[0] * B[1] - B[0] * f[1]) / det, y = (A[0] * -f[1] + f[0] * A[1]) / det;
    s = Math.max(0, Math.min(1, s + x)); t = Math.max(0, Math.min(1, t + y));
    if (Math.abs(x) + Math.abs(y) < 1e-9) break;
  }
  const p = bez(b1, s), q = bez(b2, t);
  return { s, t, p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], miss: hyp(p[0] - q[0], p[1] - q[1]) };
}
function piece(b, t0, t1) {          // the part of cubic b from t0 to t1 (either order), as a cubic
  const split = (b, t) => {
    const l = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const a = l(b[0], b[1]), c = l(b[1], b[2]), d = l(b[2], b[3]), e = l(a, c), f = l(c, d), g = l(e, f);
    return [[b[0], a, e, g], [g, f, d, b[3]]];
  };
  if (t0 > t1) { const r = piece(b, t1, t0); return [r[3], r[2], r[1], r[0]]; }
  let right = t0 > 0 ? split(b, t0)[1] : b;
  if (t1 >= 1) return right;
  return split(right, (t1 - t0) / (1 - t0))[0];
}

// fill the pocket around `seed`. Returns { path } or { error }.
//   px: drawing units per screen px (sets the grid: about 0.7 screen px a cell).
function fillAt(sweeps, seed, { px = 1 } = {}) {
  const C = curveList(sweeps);
  if (!C.length) return { error: 'Draw some lines first' };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of C) for (const p of c.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  if (seed[0] <= x0 || seed[0] >= x1 || seed[1] <= y0 || seed[1] >= y1) return { error: 'Not inside any lines' };
  let h = 0.7 * px;
  const pad = 3;
  if ((x1 - x0) / h > 1800 || (y1 - y0) / h > 1800) h = Math.max(x1 - x0, y1 - y0) / 1800;
  const W = Math.ceil((x1 - x0) / h) + 2 * pad, H = Math.ceil((y1 - y0) / h) + 2 * pad;
  const gx = x => (x - x0) / h + pad, gy = y => (y - y0) / h + pad;
  const wall = new Uint8Array(W * H);
  // walls: every curve, drawn so no 4-connected path slips between cells
  for (const c of C) for (let i = 1; i < c.pts.length; i++) {
    const a = c.pts[i - 1], b = c.pts[i], n = Math.max(1, Math.ceil(hyp(gx(b[0]) - gx(a[0]), gy(b[1]) - gy(a[1])) * 2));
    for (let k = 0; k <= n; k++) { const X = Math.floor(gx(a[0] + (b[0] - a[0]) * k / n)), Y = Math.floor(gy(a[1] + (b[1] - a[1]) * k / n)); wall[Y * W + X] = 1; }
  }
  const sx = Math.floor(gx(seed[0])), sy = Math.floor(gy(seed[1]));
  if (wall[sy * W + sx]) return { error: 'That is on a line - click inside a pocket' };
  // flood
  const reg = new Uint8Array(W * H), stack = [sy * W + sx];
  reg[sy * W + sx] = 1;
  let leak = false, count = 0;
  while (stack.length) {
    const i = stack.pop(), x = i % W, y = (i / W) | 0; count++;
    if (x <= 0 || y <= 0 || x >= W - 1 || y >= H - 1) { leak = true; break; }
    for (const j of [i - 1, i + 1, i - W, i + W]) if (!reg[j] && !wall[j]) { reg[j] = 1; stack.push(j); }
  }
  if (leak) return { error: 'The lines do not close round this spot' };
  if (count < 4) return { error: 'Too small to fill' };
  // the pocket plus its walls, traced round (Moore neighbourhood), gives the boundary in order
  const M = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (reg[i]) { M[i] = 1; for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) if (wall[j]) M[j] = 1; }
  let start = -1; for (let i = 0; i < W * H && start < 0; i++) if (M[i]) start = i;
  const nb = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  const ring = [];
  let cur = start, back = 0;      // came from the west
  for (let guard = 0; guard < 4 * W * H; guard++) {
    ring.push(cur);
    const cx = cur % W, cy = (cur / W) | 0;
    let found = -1, fd = 0;
    for (let k = 1; k <= 8; k++) {
      const d = (back + k) % 8, nx = cx + nb[d][0], ny = cy + nb[d][1];
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && M[ny * W + nx]) { found = ny * W + nx; fd = d; break; }
    }
    if (found < 0) break;
    back = (fd + 5) % 8;     // the next search starts two steps back round from where we came in
    cur = found;
    if (cur === start && ring.length > 2) break;
  }
  // label each boundary point with the curve it lies on
  const toDoc = i => [x0 + ((i % W) - pad + 0.5) * h, y0 + (((i / W) | 0) - pad + 0.5) * h];
  const cell = 6 * h, hash = new Map();
  C.forEach((c, ci) => c.pts.forEach((p, k) => { const key = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell); if (!hash.has(key)) hash.set(key, []); hash.get(key).push([ci, k]); }));
  const labelOf = p => {
    const X = Math.floor(p[0] / cell), Y = Math.floor(p[1] / cell);
    let best = -1, bd = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const [ci, k] of hash.get((X + dx) + ',' + (Y + dy)) || []) {
      const c = C[ci].pts, segs = [k > 0 ? [c[k - 1], c[k]] : null, k < c.length - 1 ? [c[k], c[k + 1]] : null];
      for (const s of segs) if (s) {
        const [a, b] = s, ab = sub(b, a), l2 = dot(ab, ab), t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0, d = hyp(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t);
        if (d < bd) { bd = d; best = ci; }
      }
    }
    return best;
  };
  const P = ring.map(toDoc), lab = P.map(labelOf), n = P.length;
  // tidy: a label that lasts only a couple of points (noise where curves meet) takes its neighbours'
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < n; i++) {
    const a = lab[(i - 1 + n) % n], b = lab[(i + 1) % n];
    if (a === b && lab[i] !== a) lab[i] = a;
  }
  // runs of one curve
  let s0 = 0; while (s0 < n && lab[s0] === lab[(s0 - 1 + n) % n]) s0++;
  if (s0 >= n) s0 = 0;
  const runs = [];
  for (let k = 0; k < n; k++) {
    const i = (s0 + k) % n;
    if (!runs.length || runs[runs.length - 1].c !== lab[i]) runs.push({ c: lab[i], pts: [] });
    runs[runs.length - 1].pts.push(P[i]);
  }
  if (runs.length > 1 && runs[0].c === runs[runs.length - 1].c) { const last = runs.pop(); runs[0].pts = [...last.pts, ...runs[0].pts]; }
  const good = runs.filter(r => r.c >= 0 && r.pts.length >= 4);      // a few boundary points where curves meet are not a side of the pocket
  // merge again after dropping tiny / unlabelled runs
  const R = [];
  for (const r of good) { if (R.length && R[R.length - 1].c === r.c) R[R.length - 1].pts.push(...r.pts); else R.push({ c: r.c, pts: r.pts.slice() }); }
  if (R.length > 1 && R[0].c === R[R.length - 1].c) { const last = R.pop(); R[0].pts = [...last.pts, ...R[0].pts]; }
  if (!R.length) return { error: 'Could not trace the pocket' };
  // corners: where run i ends and run i+1 begins. Same sweep, neighbouring cubics: their shared end. Else: where they cross.
  const corners = R.map((r, i) => {
    const q = R[(i + 1) % R.length], A = C[r.c], B = C[q.c], at = r.pts[r.pts.length - 1], nx = q.pts[0];
    const mid = [(at[0] + nx[0]) / 2, (at[1] + nx[1]) / 2];
    if (A.si === B.si) {
      const next = (A.k + 1) % A.n, prev = (A.k - 1 + A.n) % A.n;
      if (B.k === next && (A.closed || A.k + 1 < A.n)) return { ta: 1, tb: 0, p: A.b[3] };
      if (B.k === prev && (A.closed || A.k > 0)) return { ta: 0, tb: 1, p: A.b[0] };
    }
    const x = cross(A.b, B.b, project(A.b, mid), project(B.b, mid));
    if (x.miss > 4 * h) { const ta = project(A.b, mid), tb = project(B.b, mid); return { ta, tb, p: bez(A.b, ta), gap: true }; }
    return { ta: x.s, tb: x.t, p: x.p };
  });
  // the outline: each run is the exact piece of its curve between its two corners
  const pieces = R.map((r, i) => {
    const from = corners[(i - 1 + R.length) % R.length], to = corners[i], c = C[r.c];
    const b = piece(c.b, from.tb, to.ta);
    b[0] = from.p; b[3] = to.p;
    return b;
  }).filter(b => hyp(b[3][0] - b[0][0], b[3][1] - b[0][1]) > 1e-6 || hyp(b[1][0] - b[0][0], b[1][1] - b[0][1]) > 1e-6);
  if (pieces.length < 2) return { error: 'Could not trace the pocket' };
  const nodes = pieces.map((b, i) => { const prev = pieces[(i - 1 + pieces.length) % pieces.length]; return { x: b[0][0], y: b[0][1], ix: prev[2][0], iy: prev[2][1], ox: b[1][0], oy: b[1][1], c: false }; });
  return { path: { closed: true, nodes }, area: count * h * h };
}

/* ---------- 3. editing lines ---------- */
// Bend: the point at t on piece k moves by d; only that piece's two handles move (the least they can), and the pieces
// either side turn their handles to match, so the line stays smooth. Returns a new sweep.
function bendSweep(sw0, k, t, d) {
  const sw = JSON.parse(JSON.stringify(sw0)), list = sw.closed ? sw.cubics : sw.core, n = list.length, b = list[k];
  const B1 = 3 * (1 - t) * (1 - t) * t, B2 = 3 * (1 - t) * t * t, q = B1 * B1 + B2 * B2;
  b[1] = [b[1][0] + d[0] * B1 / q, b[1][1] + d[1] * B1 / q];
  b[2] = [b[2][0] + d[0] * B2 / q, b[2][1] + d[1] * B2 / q];
  const prev = k > 0 ? list[k - 1] : sw.closed ? list[n - 1] : null, next = k < n - 1 ? list[k + 1] : sw.closed ? list[0] : null;
  if (prev && prev !== b) { const j = b[0], u = unit(sub(j, b[1])), l = hyp(prev[2][0] - j[0], prev[2][1] - j[1]); prev[2] = [j[0] + u[0] * l, j[1] + u[1] * l]; }
  if (next && next !== b) { const j = b[3], u = unit(sub(j, b[2])), l = hyp(next[1][0] - j[0], next[1][1] - j[1]); next[1] = [j[0] + u[0] * l, j[1] + u[1] * l]; }
  return sw.closed ? sw : withExt(sw);
}
// the drawn pieces of a sweep (not its straight end extensions)
const piecesOf = sw => sw.closed ? sw.cubics : sw.core;
// the line nearest p within reach: { si, k, t, d }
function nearestLine(sweeps, p, reach) {
  let best = null;
  sweeps.forEach((sw, si) => piecesOf(sw).forEach((b, k) => {
    const t = project(b, p), q = bez(b, t), d = hyp(q[0] - p[0], q[1] - p[1]);
    if (d < reach && (!best || d < best.d)) best = { si, k, t, d };
  }));
  return best;
}

const api = { bendSweep, piecesOf, nearestLine, bez, joinEnds, withExt, sweepFromStroke, fillAt, mirrorSweep, turnSweep, curveList, cross, piece, project, nodesToCubics };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SweepFill = api;
})(typeof window !== 'undefined' ? window : globalThis);
