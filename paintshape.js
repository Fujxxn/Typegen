/* ============================================================
   Paint & sharpen: crisp tribal shapes from loose painting.
   You colour the shape in with a fat round brush - any wobble, overlap, hesitation. Then:
     1. each stroke's path is replaced by its simplest clean curve (the hand's wobble never reaches the result);
     2. the strokes (round brushes along those curves) melt into one body, crotches softly filled;
     3. every end that sticks out becomes a sharp point: the last stretch is drawn in to a point (TAPER) and carried on
        a little past where the brush stopped (REACH);
     4. the outline is redrawn as a few clean sweeps between the points (holes become cut paths).
   strokes: [{ pts: [[x,y]...], w (brush width), neg (carves) }] in drawing units.
   paintShape(strokes, opts) -> [{ closed, nodes, cut? }] in Typegen's vector format.
   opts: px (units per screen px), taper (in brush widths, default 2.2), reach (default 0.5), smooth (0..1, default 0.7).
   Needs shapetool.js (ShapeTool). Pure, no DOM.
   ============================================================ */
(function (root) {
'use strict';
const ST = root.ShapeTool || (typeof require !== 'undefined' ? require('./shapetool.js') : null);
const hyp = Math.hypot;
const PEXP = 0.9;      // how full a blade's swell is (sin^PEXP): 0.6 stays fat to near its points, 1 is a plain lens
const unit = v => { const l = hyp(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const bez = (b, t) => { const u = 1 - t; return [u * u * u * b[0][0] + 3 * u * u * t * b[1][0] + 3 * u * t * t * b[2][0] + t * t * t * b[3][0], u * u * u * b[0][1] + 3 * u * u * t * b[1][1] + 3 * u * t * t * b[2][1] + t * t * t * b[3][1]]; };

// 1. a stroke's clean centre line, as a polyline
function cleanLine(pts, px, smooth) {
  let P = pts.length > 3 ? ST.despike(pts, 30 * px, 3 * px) : pts;
  let L = 0; for (let i = 1; i < P.length; i++) L += hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  if (P.length < 2 || L < 2 * px) return [P[0], P[0]];                  // a dab
  const K = ST.smoothness(smooth), R = ST.resample(P, Math.max(px * 0.8, L / 600), false);
  // how shaky THIS stroke is: the median distance of its points from the same line smoothed over ~8 screen px.
  // A careful stroke keeps its path (its edges come from it); a shaky one is ironed flat.
  const step = L / Math.max(1, R.length - 1), Wv = ST.smooth(R, Math.max(1, Math.round(8 * px / step)), false, 2), dev = R.map((p, i) => hyp(p[0] - Wv[i][0], p[1] - Wv[i][1])).sort((a, b) => a - b);
  const shake = dev[dev.length >> 1] * 1.25;
  const cs = ST.fitSimple(R, Math.max(0.35 * px, (1.3 + 3 * (smooth ?? 0.7)) * shake), 4, 0.6, K.minLen * px, 1);
  const out = [];
  cs.forEach((b, k) => { for (let i = k ? 1 : 0; i <= 40; i++) out.push(bez(b, i / 40)); });
  return out;
}

// 2. the body: distance to the nearest brush (negative inside), on a grid
function body(lines, h, x0, y0, W, H, blend) {
  const D = new Float32Array(W * H).fill(1e9), N = new Float32Array(W * H).fill(1e9), one = new Float32Array(W * H);
  for (const { line, r, rs, neg, blend: bl = blend } of lines) {
    // this stroke alone: distance to its centre line, minus its radius there (hard union of its own segments)
    one.fill(1e9);
    let gx0 = W, gx1 = 0, gy0 = H, gy1 = 0;
    for (let s = 0; s + 1 < line.length; s++) {
      const a = line[s], b = line[s + 1], m = r + bl + 2 * h;
      const ax0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - m - x0) / h)), ax1 = Math.min(W - 1, Math.ceil((Math.max(a[0], b[0]) + m - x0) / h));
      const ay0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - m - y0) / h)), ay1 = Math.min(H - 1, Math.ceil((Math.max(a[1], b[1]) + m - y0) / h));
      gx0 = Math.min(gx0, ax0); gx1 = Math.max(gx1, ax1); gy0 = Math.min(gy0, ay0); gy1 = Math.max(gy1, ay1);
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      for (let gy = ay0; gy <= ay1; gy++) for (let gx = ax0; gx <= ax1; gx++) {
        const x = x0 + gx * h, y = y0 + gy * h, t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
        const rr = Math.max(1.1 * h, rs ? rs[s] + (rs[s + 1] - rs[s]) * t : r);      // (never thinner than about a grid cell: a hairline would break off)
        const d = hyp(x - a[0] - t * dx, y - a[1] - t * dy) - rr, i = gy * W + gx;
        if (d < one[i]) one[i] = d;
      }
    }
    if (line.length === 1 || gx1 < gx0) continue;
    // merged into the rest: carves take the hard union; strokes that add ink a soft one, so the corner where two
    // strokes meet fills in a little (blend) instead of making a notch
    const T = neg ? N : D;
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
      const i = gy * W + gx, d = one[i];
      if (d >= 1e8) continue;
      if (!neg && bl > 0 && T[i] < 1e8) { const k = bl, hh = Math.max(0, Math.min(1, 0.5 + 0.5 * (T[i] - d) / k)); T[i] = T[i] * (1 - hh) + d * hh - k * hh * (1 - hh); }
      else if (d < T[i]) T[i] = d;
    }
  }
  const M = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) M[i] = D[i] < 0 && !(N[i] < 0) ? 1 : 0;
  return M;
}

// outlines of a 0/1 grid: every boundary between ink and no ink, as closed loops (marching squares, cell corners)
function loops(M, W, H) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? M[y * W + x] : 0);
  // directed edges along pixel sides, ink always on the same side. A corner where two outlines touch (pixels meeting
  // only diagonally) has two edges leaving it: every edge is kept, and the walk takes the sharpest turn there, so the
  // two outlines stay apart.
  const out = new Map(), key = (x, y) => y * (W + 3) + x, edges = [];
  const add = (ax, ay, bx, by) => { const k = key(ax, ay), e = { ax, ay, bx, by, used: false }; edges.push(e); if (!out.has(k)) out.set(k, []); out.get(k).push(e); };
  for (let y = -1; y < H; y++) for (let x = -1; x < W; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x, y + 1);
    if (a !== b) { if (b) add(x + 1, y + 1, x + 1, y); else add(x + 1, y, x + 1, y + 1); }
    if (a !== c) { if (a) add(x + 1, y + 1, x, y + 1); else add(x, y + 1, x + 1, y + 1); }
  }
  const loopsOut = [];
  for (const e0 of edges) {
    if (e0.used) continue;
    const loop = [];
    let e = e0, guard = 0;
    while (e && !e.used && guard++ < 4 * (W + 2) * (H + 2)) {
      e.used = true; loop.push([e.bx, e.by]);
      const cand = (out.get(key(e.bx, e.by)) || []).filter(q => !q.used);
      if (cand.length <= 1) { e = cand[0]; continue; }
      const dx = e.bx - e.ax, dy = e.by - e.ay;
      // sharpest turn: largest cross product (one consistent hand)
      e = cand.reduce((best, q) => { const cr = dx * (q.by - q.ay) - dy * (q.bx - q.ax); return !best || cr > best.cr ? { q, cr } : best; }, null).q;
    }
    if (loop.length > 8) loopsOut.push(loop);
  }
  return loopsOut;
}
const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

// 3 + 4. one outline -> a crisp path: tips found, sharpened, the rest fitted
function sharpen(loop, { px, w, taper, reach, smooth, ends = [] }) {
  const n0 = loop.length;
  let L = 0; for (let i = 0; i < n0; i++) L += hyp(loop[(i + 1) % n0][0] - loop[i][0], loop[(i + 1) % n0][1] - loop[i][1]);
  const step = Math.max(px * 0.8, L / 1500), R0 = ST.resample(loop, step, true);
  const S = ST.smooth(R0, Math.max(1, Math.round(0.08 * w / step)), true, 2), n = S.length;
  const sgn = Math.sign(area(S)) || 1;
  // a tip: the outline turns convexly by 150 deg+ within about one brush width (a brush end turns 180 deg there)
  const k = Math.max(2, Math.round(0.9 * w / step));          // looks 0.9 brush widths either way: a whole round end
  // how much the outline turns, in total, over the stretch k samples either side (a round brush end: about 180 deg)
  const loc = S.map((_, j) => { const a = S[(j - 1 + n) % n], b = S[j], c = S[(j + 1) % n], u = unit([b[0] - a[0], b[1] - a[1]]), v = unit([c[0] - b[0], c[1] - b[1]]); return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * sgn; });
  const pre = [0]; for (let j = 0; j < 3 * n; j++) pre.push(pre[j] + loc[j % n]);
  const turnAt = i => pre[n + i + k + 1] - pre[n + i - k];
  // tips: only where a brush stroke ENDS (its own width sets the taper); the outline must turn round there
  const tipW = new Map();
  for (const e of ends) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) { const d = hyp(S[i][0] - e.p[0], S[i][1] - e.p[1]); if (d < bd) { bd = d; best = i; } }
    if (best < 0 || bd > 0.75 * e.w) continue;                     // that end is buried inside the body
    const ke = Math.max(2, Math.round(0.9 * e.w / step));
    // the tip is the most-turning point near that end
    let bi = best, bt = -Infinity;
    for (let j = -ke; j <= ke; j++) { const m = (best + j + n) % n, t = pre[n + m + ke + 1] - pre[n + m - ke]; if (t > bt) { bt = t; bi = m; } }
    if (bt < 2.0) continue;
    if ([...tipW.keys()].some(t => Math.min(Math.abs(t - bi), n - Math.abs(t - bi)) < ke)) continue;
    tipW.set(bi, e);
  }
  const tips = [...tipW.keys()].sort((a, b) => a - b);
  // corners: a sharp turn within a short stretch (where a carve cuts across, where strokes meet at an angle) - kept crisp, not drawn out
  const k2 = Math.max(2, Math.round(0.12 * w / step)), corners = [];
  for (let i = 0; i < n; i++) {
    const t = Math.abs(pre[n + i + k2 + 1] - pre[n + i - k2]);
    if (t < 1.1) continue;
    let best = true; for (let j = -2 * k2; j <= 2 * k2 && best; j++) if (j && Math.abs(pre[n + i + j + k2 + 1] - pre[n + i + j - k2]) > t) best = false;
    if (best && !tips.some(q => Math.min(Math.abs(q - i), n - Math.abs(q - i)) < 3 * k2) && !corners.some(q => Math.min(Math.abs(q - i), n - Math.abs(q - i)) < 3 * k2)) corners.push(i);
  }
  let P = S.map(p => p.slice());
  const tipPts = new Map();
  // draw each end in to a point: points within `taper` brush widths of the end slide toward the end's centre line
  for (const i of tips) {
    const e = tipW.get(i), w = e.w, kk = Math.max(2, Math.round(0.9 * w / step));
    const a = S[(i - 2 * kk + n) % n], c = S[(i + 2 * kk) % n], base = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], o = unit([S[i][0] - base[0], S[i][1] - base[1]]);
    // the taper never takes more than 40 % of its stroke (a short fat dab keeps its body)
    const tip = [S[i][0] + o[0] * reach * w, S[i][1] + o[1] * reach * w], D = Math.min(Math.max(w * 0.6, taper * w), 0.4 * e.len + reach * w);
    for (let j = -n >> 1; j <= n >> 1; j++) {
      const m = (i + j + n) % n, p = S[m], back = (tip[0] - p[0]) * o[0] + (tip[1] - p[1]) * o[1];
      if (back < 0 || back > D) continue;
      // only the two sides of this end, not some other part of the outline that happens to lie behind it
      const lat = -(p[0] - tip[0]) * o[1] + (p[1] - tip[1]) * o[0];
      if (Math.abs(lat) > w * 0.75) continue;
      const f = Math.pow(back / D, 0.85);
      P[m] = [tip[0] - o[0] * back - o[1] * lat * f, tip[1] - o[1] * back + o[0] * lat * f];     // same distance back, sides drawn in
    }
    tipPts.set(i, tip);
  }
  // the ring of points, each tip exactly at its point
  for (const [i, tp] of tipPts) P[i] = tp;
  // the outline here is already clean (each stroke was cleaned first), so the fit follows it closely: a quarter of what
  // was allowed before (the swoosh went 89.5 -> 92.5 % with this alone)
  const tol = (typeof TOL_OVERRIDE !== "undefined" ? TOL_OVERRIDE : 0.25) * Math.max(0.6 * px, 0.02 * w), K = ST.smoothness(smooth), pieces = [], corner = [];
  const marks = [...tips, ...corners].sort((a, b) => a - b);
  if (!marks.length) {
    for (let q = 0; q < 4; q++) { const a = Math.round(q * n / 4), b = Math.round((q + 1) * n / 4), run = []; for (let i = a; i <= b; i++) run.push(P[i % n]); for (const pc of ST.fitSimple(run, tol, 1, Infinity)) { pieces.push(pc); corner.push(false); } }
  } else {
    for (let j = 0; j < marks.length; j++) {
      const a = marks[j], b = marks[(j + 1) % marks.length], run = [];
      for (let i = a; ; i = (i + 1) % n) { run.push(P[i]); if (i === b && run.length > 1) break; if (run.length > n + 1) break; }
      // the outline here is already free of the hand's wobble (each stroke was made clean first), so follow it closely
      ST.fitSimple(run, tol, 3, 0.6, 0, Infinity).forEach((pc, i) => { pieces.push(pc); corner.push(i === 0 || !!pc.corner); });
    }
  }
  const N = pieces.length;
  return pieces.map((b, i) => { const prev = pieces[(i - 1 + N) % N]; return { x: b[0][0], y: b[0][1], ix: prev[2][0], iy: prev[2][1], ox: b[1][0], oy: b[1][1], c: false }; });
}

function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0; return hyp(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }

function paintShape(strokes, { px = 1, taper = 2.2, reach = 0.5, smooth = 0.7, blade = true, fast = false, debug = null } = {}) {
  if (!strokes.length) return [];
  const lines = strokes.map((s, idx) => {
    const L = { line: cleanLine(s.pts, px, smooth), r: (s.ws ? Math.max(...s.ws) : s.w) / 2, neg: !!s.neg, idx, group: s.group };
    // a width at every point (pen pressure, or the size changed while painting): smoothed along the stroke, then
    // carried onto the clean line by how far along it is
    if (s.ws && s.ws.length === s.pts.length && s.pts.length > 1 && Math.max(...s.ws) > 1.05 * Math.min(...s.ws)) {
      const cum = [0]; for (let i = 1; i < s.pts.length; i++) cum.push(cum[i - 1] + hyp(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]));
      const tot = cum[cum.length - 1] || 1, k = Math.max(1, Math.round(s.pts.length * 0.01));
      const ws = s.ws.map((v, i) => { if (i < 2 || i > s.ws.length - 3) return v; let a = 0, c = 0; for (let j = Math.max(0, i - k); j <= Math.min(s.ws.length - 1, i + k); j++) { a += s.ws[j]; c++; } return a / c; });      // (the ends keep their own width)
      const lc = [0]; for (let i = 1; i < L.line.length; i++) lc.push(lc[i - 1] + hyp(L.line[i][0] - L.line[i - 1][0], L.line[i][1] - L.line[i - 1][1]));
      const lt = lc[lc.length - 1] || 1;
      L.rs = lc.map(c => { const d = c / lt * tot; let j = 1; while (j < cum.length - 1 && cum[j] < d) j++; const f = cum[j] > cum[j - 1] ? (d - cum[j - 1]) / (cum[j] - cum[j - 1]) : 0; return Math.max(0.01, (ws[j - 1] + (ws[j] - ws[j - 1]) * Math.max(0, Math.min(1, f))) / 2); });
      L.varW = true;
    }
    return L;
  });
  // BLADE brush (default): every stroke swells to its width in the middle and comes to a point at both ends - except an
  // end that lies inside ink painted by another stroke, which stays full width (it grows out of that ink, like a claw).
  if (blade) {
    // inside the BODY of another stroke (not near its ends: strokes whose ends meet - petals at a centre - all stay pointed)
    // grows out of ink painted EARLIER (by drawing order; copies made together by Mirror / Turns share a `group` and
    // don't root on each other - petals meeting at a centre stay pointed, a Y's arms painted after its stem don't)
    const insideOther = (p, self) => lines.some(o => {
      if (o === self || o.neg || o.line.length < 2 || o.idx > self.idx) return false;
      if (self.group !== undefined && o.group === self.group) return false;
      return o.line.some((q, i) => i && segDist(p, o.line[i - 1], q) < o.r * 0.9);
    });
    for (const L of lines) {
      if (L.neg || L.line.length < 2 || L.varW) continue;          // a stroke with its own widths keeps them
      const cum = [0]; for (let i = 1; i < L.line.length; i++) cum.push(cum[i - 1] + hyp(L.line[i][0] - L.line[i - 1][0], L.line[i][1] - L.line[i - 1][1]));
      const len = cum[cum.length - 1]; if (len < 1e-9) continue;
      // short and fat (a dab), or a closed loop (a ring): a plain round brush
      if (len < 3 * L.r || hyp(L.line[0][0] - L.line[L.line.length - 1][0], L.line[0][1] - L.line[L.line.length - 1][1]) < L.r) continue;
      const rootA = insideOther(L.line[0], L), rootB = insideOther(L.line[L.line.length - 1], L);
      L.rs = cum.map(c => { const t = c / len, f = t < 0.5 ? (rootA ? 1 : Math.pow(Math.sin(Math.PI * t), PEXP)) : (rootB ? 1 : Math.pow(Math.sin(Math.PI * t), PEXP)); return Math.max(0.02 * L.r, L.r * f); });
      L.roots = [rootA, rootB];
    }
  }
  const w = Math.max(...strokes.filter(s => !s.neg).map(s => s.w), px);
  // the ends of the strokes that add ink (a dab has none: it stays round)
  const ends = [];
  lines.forEach(({ line, r, rs, varW, neg, roots }) => {
    if (neg || hyp(line[0][0] - line[line.length - 1][0], line[0][1] - line[line.length - 1][1]) < r) return;
    if (varW) {                                    // a stroke with its own widths: each end tapers by the width it has there
      let len = 0; for (let i = 1; i < line.length; i++) len += hyp(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      const n = rs.length, wa = 2 * Math.max(...rs.slice(0, Math.max(1, n >> 3))), wb = 2 * Math.max(...rs.slice(n - Math.max(1, n >> 3)));
      // an end inside another stroke (where limbs meet) is a junction, not a tip
      const buried = q => lines.some(o => o.line !== line && !o.neg && o.line.some((c, i) => { if (!i) return false; const rr = o.rs ? Math.min(o.rs[i - 1], o.rs[i]) : o.r; return segDist(q, o.line[i - 1], c) < rr * 0.8; }));
      if (!buried(line[0])) ends.push({ p: line[0], w: Math.max(wa, 2 * px), len });
      if (!buried(line[line.length - 1])) ends.push({ p: line[line.length - 1], w: Math.max(wb, 2 * px), len });
      return;
    }
    let len = 0; for (let i = 1; i < line.length; i++) len += hyp(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (blade) return;                             // a blade stroke is pointed by its own shape (sharpening it again only folds the point)
    if (len < 4 * r) return;                       // round brush, short and fat (under 2 widths long): a dab, it stays round
    if (!(roots && roots[0])) ends.push({ p: line[0], w: 2 * r, len });
    if (!(roots && roots[1])) ends.push({ p: line[line.length - 1], w: 2 * r, len });
  });
  if (blade) { taper = Math.min(taper, 0.6); reach = 0; }      // a blade is already pointed: just make the point crisp, no extension
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { line, r } of lines) for (const p of line) { x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r); y0 = Math.min(y0, p[1] - r); y1 = Math.max(y1, p[1] + r); }
  const pad = w; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  // grid: fine enough for the NARROW strokes (a quarter of a typical one, never coarser than 0.7 screen px... and at most 1400 cells a side)
  const ws = lines.filter(l => !l.neg).map(l => 2 * (l.rs ? l.rs.reduce((a, b) => a + b, 0) / l.rs.length : l.r)).sort((a, b) => a - b);
  const wNarrow = ws.length ? ws[Math.floor(ws.length * 0.25)] : w;
  // fast (the live preview while painting): a coarse grid, a few ms; the real thing on letting go: fine
  let h = fast ? Math.max(px * 1.5, wNarrow / 6) : Math.min(px * 0.7, Math.max(px * 0.35, wNarrow / 14));
  const cap = fast ? 360 : 1400;
  if ((x1 - x0) / h > cap || (y1 - y0) / h > cap) h = Math.max(x1 - x0, y1 - y0) / cap;
  const W = Math.ceil((x1 - x0) / h) + 1, H = Math.ceil((y1 - y0) / h) + 1;
  // soft join between strokes: 0.15 of the joining stroke's width for blade strokes; none for strokes whose width
  // follows the hand (their widths are already what was meant - a soft join only swells them)
  for (const L of lines) L.blend = L.varW ? 0 : 0.3 * L.r;
  const M = body(lines, h, x0, y0, W, H, 0);
  if (debug) Object.assign(debug, { M, W, H, h, x0, y0 });
  const out = [];
  const all = loops(M, W, H).map(lp => lp.map(([gx, gy]) => [x0 + (gx - 0.5) * h, y0 + (gy - 0.5) * h]));
  const biggest = Math.max(0, ...all.map(q => Math.abs(area(q))));
  for (const pts of all) {
    const a = area(pts);
    if (Math.abs(a) < Math.max((0.3 * wNarrow) ** 2, 0.002 * biggest)) continue;      // crumbs
    // ink on the right of the edges: with y down, outer loops come out one way round and holes the other
    const hole = a < 0;
    const nodes = sharpen(pts, { px, w: Math.min(w, Math.max(wNarrow, 4 * px)), taper, reach, smooth, ends: hole ? [] : ends });      // outline detail sized by the narrow strokes
    out.push(hole ? { closed: true, nodes, cut: true } : { closed: true, nodes });
  }
  // outer shapes first, holes after them (a cut takes away what is drawn before it)
  return [...out.filter(p => !p.cut), ...out.filter(p => p.cut)];
}

const api = { paintShape, cleanLine, sharpen, loops };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PaintShape = api;
})(typeof window !== 'undefined' ? window : globalThis);
