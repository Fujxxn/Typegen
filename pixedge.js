/* TGPixEdge: a model's coarse mask settled on the picture's own edges. A model answers on a small grid (256 cells across), so
   its edge is off by a few pixels, its corners are round and thin parts come and go. Here only the pixels near that edge (and
   those the model is unsure of) are asked again, at the picture's size:
     - which colours are inside and which outside, as seen close by (local colour models, from what is surely in or out)
     - a minimum cut over those pixels: the colours' answer, the model's own, and edges where the picture changes
     - the last pixel soft: how much of it is the thing, from the colours of the two sides
   refine(px, w, h, soft, opts) -> Uint8ClampedArray (w × h, 0..255). px: RGBA; soft: { w, h, data: Float32Array } > 0 inside
   (the model's own values; a hard mask as ±4 works too), stretched over the picture. A factory, so a worker can have it
   (TGPixEdgeFactory). No DOM. Test: node --test _test/pixedge.test.js */
(function (root) {
'use strict';
function factory() {
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const DEFAULTS = { side: 1000, band: 2, unsure: 2, far: 4.5, colour: 0.8, prior: 1, smooth: 4 };

/* ---------------- sizes ---------------- */
// a map of numbers stretched to W × H (bilinear)
function stretch(m, W, H) {
  const { w, h, data } = m;
  if (w === W && h === H) return data instanceof Float32Array ? data : Float32Array.from(data);
  const out = new Float32Array(W * H), xi = new Int32Array(W), xj = new Int32Array(W), xt = new Float32Array(W);
  for (let x = 0; x < W; x++) { const f = clamp((x + 0.5) * w / W - 0.5, 0, w - 1); xi[x] = f; xj[x] = Math.min(w - 1, xi[x] + 1); xt[x] = f - xi[x]; }
  for (let y = 0; y < H; y++) {
    const f = clamp((y + 0.5) * h / H - 0.5, 0, h - 1), a = (f | 0) * w, b = Math.min(h - 1, (f | 0) + 1) * w, t = f - (f | 0);
    for (let x = 0; x < W; x++) {
      const i = xi[x], j = xj[x], u = xt[x], p = data[a + i] * (1 - u) + data[a + j] * u, q = data[b + i] * (1 - u) + data[b + j] * u;
      out[y * W + x] = p * (1 - t) + q * t;
    }
  }
  return out;
}
// the picture made smaller (box mean)
function shrink(px, w, h, W, H) {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * h / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / H));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * w / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / W));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * w + u) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; a += px[i + 3]; n++; }
      const i = (y * W + x) * 4; out[i] = r / n; out[i + 1] = g / n; out[i + 2] = b / n; out[i + 3] = a / n;
    }
  }
  return out;
}
// squared distance to the nearest pixel with on[i] (Felzenszwalb & Huttenlocher)
function edt(on, w, h) {
  const INF = 1e12, f = new Float64Array(w * h), n = Math.max(w, h), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n);
  for (let i = 0; i < f.length; i++) f[i] = on[i] ? 0 : INF;
  const line = (len, at, step) => {
    for (let q = 0; q < len; q++) g[q] = f[at + q * step];
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      v[++k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; f[at + q * step] = (q - v[k]) * (q - v[k]) + g[v[k]]; }
  };
  for (let x = 0; x < w; x++) line(h, x, w);
  for (let y = 0; y < h; y++) line(w, y * w, 1);
  return f;
}

/* ---------------- colours near by ---------------- */
// how much more like the inside than the outside each unsure pixel's colour is, as seen in its own part of the picture:
// the log of one density over the other (kernels on samples of what is surely in and out), about -5..5
const KERN = (() => { const t = new Float32Array(2048); for (let i = 0; i < 2048; i++) t[i] = Math.exp(-i * 32 / (2 * 13 * 13)); return t; })();      // (by squared colour distance / 32)
function colours(px, w, h, st, list, tile) {
  // st: 0 surely out, 1 surely in, 2 unsure
  const D = new Float32Array(list.length), tw = Math.ceil(w / tile), th = Math.ceil(h / tile), parts = new Map();
  for (let n = 0; n < list.length; n++) { const i = list[n], k = ((i / w | 0) / tile | 0) * tw + ((i % w) / tile | 0); let a = parts.get(k); if (!a) parts.set(k, a = []); a.push(n); }
  const MOST = 64, gather = (tx, ty, reach, side) => {
    const x0 = Math.max(0, (tx - reach) * tile), x1 = Math.min(w, (tx + 1 + reach) * tile), y0 = Math.max(0, (ty - reach) * tile), y1 = Math.min(h, (ty + 1 + reach) * tile), got = [];
    for (let y = y0 + 1; y < y1; y += 2) for (let x = x0 + (y >> 1 & 1); x < x1; x += 2) if (st[y * w + x] === side) got.push(y * w + x);
    if (got.length <= MOST) return got;
    const out = [], step = got.length / MOST;
    for (let i = 0; i < MOST; i++) out.push(got[(i + (i * 7919 % 97) / 97) * step | 0]);      // (spread, not in step with the rows)
    return out;
  };
  const near = (tx, ty, side) => { let g = []; for (const r of [1, 2, 4, 8, 1e6]) { g = gather(tx, ty, Math.min(r, Math.max(tw, th)), side); if (g.length >= 24) break; } return g; };
  for (const [k, idx] of parts) {
    const tx = k % tw, ty = (k / tw) | 0, sides = [near(tx, ty, 0), near(tx, ty, 1)].map(g => { const c = new Float32Array(g.length * 3); g.forEach((i, n) => { c[n * 3] = px[i * 4]; c[n * 3 + 1] = px[i * 4 + 1]; c[n * 3 + 2] = px[i * 4 + 2]; }); return c; });
    for (const n of idx) {
      const i = list[n] * 4, r = px[i], g = px[i + 1], b = px[i + 2], p = [0, 0];
      for (let s = 0; s < 2; s++) {
        const c = sides[s];
        let sum = 0;
        for (let m = 0; m < c.length; m += 3) { const dr = r - c[m], dg = g - c[m + 1], db = b - c[m + 2], d = (dr * dr + dg * dg + db * db) >> 5; if (d < 2048) sum += KERN[d]; }
        p[s] = c.length ? sum / (c.length / 3) : 0;
      }
      D[n] = Math.log((p[1] + 0.006) / (p[0] + 0.006));
    }
  }
  return D;
}

/* ---------------- the minimum cut ---------------- */
// Boykov and Kolmogorov's max flow on the unsure pixels, 8 neighbours each. at: pixel -> node (-1: none); tr: what each node
// gets from the inside (+) or the outside (-); cap: 8 capacities per node (DX, DY; the way back is d ^ 1). -> 1 inside
const DX = [1, -1, 0, 0, 1, -1, 1, -1], DY = [0, 0, 1, -1, 1, -1, -1, 1];
function minCut(N, nb, tr, cap) {
  const TREE = new Uint8Array(N), PAR = new Int8Array(N).fill(-1), DIST = new Int32Array(N), TS = new Int32Array(N);      // TREE 1 inside, 2 outside; PAR: the way to the parent, 8: the terminal, -1: none
  const inq = new Uint8Array(N), q = new Int32Array(N + 1), orphans = [];
  let qh = 0, qt = 0, time = 0;
  const push = i => { if (!inq[i]) { inq[i] = 1; q[qt] = i; if (++qt > N) qt = 0; } };
  for (let i = 0; i < N; i++) { if (tr[i] > 0) TREE[i] = 1; else if (tr[i] < 0) TREE[i] = 2; else continue; PAR[i] = 8; DIST[i] = 1; push(i); }
  const adopt = () => {
    while (orphans.length) {
      const i = orphans.pop(), t = TREE[i];
      if (!t) continue;
      let best = -1, bestD = 1e9;
      for (let d = 0; d < 8; d++) {
        const j = nb[i * 8 + d];
        if (j < 0 || TREE[j] !== t || PAR[j] < 0) continue;
        if ((t === 1 ? cap[j * 8 + (d ^ 1)] : cap[i * 8 + d]) <= 1e-6) continue;
        // does j still lead to its terminal?
        let k = j, dist = 0, ok = false;
        for (;;) {
          if (TS[k] === time) { dist += DIST[k]; ok = true; break; }
          dist++;
          if (PAR[k] === 8) { TS[k] = time; DIST[k] = 1; ok = true; break; }
          if (PAR[k] < 0) break;
          k = nb[k * 8 + PAR[k]];
        }
        if (!ok) continue;
        if (dist < bestD) { bestD = dist; best = d; }
        for (let m = j, e = dist; TS[m] !== time; m = nb[m * 8 + PAR[m]]) { TS[m] = time; DIST[m] = e--; }
      }
      if (best >= 0) { PAR[i] = best; TS[i] = time; DIST[i] = bestD + 1; continue; }
      for (let d = 0; d < 8; d++) {
        const j = nb[i * 8 + d];
        if (j < 0 || TREE[j] !== t) continue;
        if ((t === 1 ? cap[j * 8 + (d ^ 1)] : cap[i * 8 + d]) > 1e-6) push(j);
        if (PAR[j] >= 0 && PAR[j] < 8 && nb[j * 8 + PAR[j]] === i) { PAR[j] = -1; orphans.push(j); }
      }
      TREE[i] = 0; PAR[i] = -1;
    }
  };
  let cur = -1;
  for (;;) {
    let i = cur;
    if (i >= 0 && !TREE[i]) i = cur = -1;
    while (i < 0) {
      if (qh === qt) return TREE;
      i = q[qh]; if (++qh > N) qh = 0;
      inq[i] = 0;
      if (!TREE[i]) i = -1;
    }
    // grow
    let a = -1, dir = -1;
    const t = TREE[i];
    for (let d = 0; d < 8; d++) {
      const j = nb[i * 8 + d];
      if (j < 0 || (t === 1 ? cap[i * 8 + d] : cap[j * 8 + (d ^ 1)]) <= 1e-6) continue;
      if (!TREE[j]) { TREE[j] = t; PAR[j] = d ^ 1; TS[j] = TS[i]; DIST[j] = DIST[i] + 1; push(j); }
      else if (TREE[j] !== t) { if (t === 1) { a = i; dir = d; } else { a = j; dir = d ^ 1; } break; }
      else if (TS[j] <= TS[i] && DIST[j] > DIST[i]) { PAR[j] = d ^ 1; TS[j] = TS[i]; DIST[j] = DIST[i] + 1; }
    }
    time++;
    if (a < 0) { cur = -1; continue; }
    cur = i;
    // augment along inside … a -> b … outside
    const b = nb[a * 8 + dir];
    let f = cap[a * 8 + dir], k;
    for (k = a; PAR[k] !== 8; k = nb[k * 8 + PAR[k]]) f = Math.min(f, cap[nb[k * 8 + PAR[k]] * 8 + (PAR[k] ^ 1)]);
    f = Math.min(f, tr[k]);
    for (k = b; PAR[k] !== 8; k = nb[k * 8 + PAR[k]]) f = Math.min(f, cap[k * 8 + PAR[k]]);
    f = Math.min(f, -tr[k]);
    cap[a * 8 + dir] -= f; cap[b * 8 + (dir ^ 1)] += f;
    for (k = a; PAR[k] !== 8;) { const p = nb[k * 8 + PAR[k]], c = p * 8 + (PAR[k] ^ 1); cap[k * 8 + PAR[k]] += f; cap[c] -= f; if (cap[c] <= 1e-6) { PAR[k] = -1; orphans.push(k); } k = p; }
    tr[k] -= f; if (tr[k] <= 1e-6) { tr[k] = 0; PAR[k] = -1; orphans.push(k); }
    for (k = b; PAR[k] !== 8;) { const p = nb[k * 8 + PAR[k]], c = k * 8 + PAR[k]; cap[c] -= f; cap[p * 8 + (PAR[k] ^ 1)] += f; if (cap[c] <= 1e-6) { PAR[k] = -1; orphans.push(k); } k = p; }
    tr[k] += f; if (tr[k] >= -1e-6) { tr[k] = 0; PAR[k] = -1; orphans.push(k); }
    adopt();
  }
}

/* ---------------- one size ---------------- */
// st: 0 surely out, 1 surely in, 2 asked; prior: > 0 inside -> Uint8Array 0 / 1
function settle(px, w, h, st, prior, tile, o) {
  const list = [], at = new Int32Array(w * h).fill(-1);
  for (let i = 0; i < st.length; i++) if (st[i] === 2) { at[i] = list.length; list.push(i); }
  const N = list.length, out = new Uint8Array(w * h);
  for (let i = 0; i < st.length; i++) out[i] = st[i] === 1 ? 1 : 0;
  if (!N) return out;
  const D = colours(px, w, h, st, list, tile), tr = new Float32Array(N), nb = new Int32Array(N * 8).fill(-1), cap = new Float32Array(N * 8), diff = new Float32Array(N * 8);
  let sum = 0, cnt = 0;
  for (let n = 0; n < N; n++) {
    const i = list[n], x = i % w, y = (i / w) | 0, p = i * 4;
    for (let d = 0; d < 8; d++) {
      const X = x + DX[d], Y = y + DY[d];
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X, q = j * 4, dr = px[p] - px[q], dg = px[p + 1] - px[q + 1], db = px[p + 2] - px[q + 2], v = dr * dr + dg * dg + db * db;
      diff[n * 8 + d] = v; sum += v; cnt++;
      nb[n * 8 + d] = at[j];
    }
  }
  const beta = 1 / Math.max(60, 2 * sum / Math.max(1, cnt));
  for (let n = 0; n < N; n++) {
    const i = list[n], x = i % w, y = (i / w) | 0;
    let t = o.colour * clamp(D[n], -4, 4) + o.prior * clamp(prior[i], -6, 6);
    for (let d = 0; d < 8; d++) {
      const X = x + DX[d], Y = y + DY[d];
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const c = o.smooth * (0.06 + 0.94 * Math.exp(-diff[n * 8 + d] * beta)) / (d < 4 ? 1 : 1.414);
      if (nb[n * 8 + d] >= 0) cap[n * 8 + d] = c; else t += st[Y * w + X] === 1 ? c : -c;
    }
    tr[n] = t;
  }
  const keep = tr.slice(), tree = minCut(N, nb, tr, cap);
  for (let n = 0; n < N; n++) out[list[n]] = tree[n] === 1 || (!tree[n] && keep[n] > 0) ? 1 : 0;
  return out;
}
// what is asked again: near the mask's edge, and what the model is unsure of not too far from it
function ask(on, soft, w, h, r, far, unsure) {
  const st = new Uint8Array(w * h), edge = new Uint8Array(w * h), far2 = far * far, r2 = r * r;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, v = on[i]; if ((x && on[i - 1] !== v) || (x < w - 1 && on[i + 1] !== v) || (y && on[i - w] !== v) || (y < h - 1 && on[i + w] !== v)) edge[i] = 1; }
  const d = edt(edge, w, h);
  for (let i = 0; i < st.length; i++) st[i] = d[i] <= r2 || (soft && d[i] <= far2 && Math.abs(soft[i]) < unsure) ? 2 : on[i];
  return st;
}
// bits of a cut that hang on nothing: parts with no sure pixel of their own side become the other side
function anchor(out, st, w, h) {
  const seen = new Uint8Array(w * h), stack = [];
  for (let s = 0; s < out.length; s++) {
    if (seen[s] || st[s] !== 2) continue;
    const v = out[s], part = [s];
    let held = false;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      for (let d = 0; d < 8; d++) {
        const X = x + DX[d], Y = y + DY[d], j = Y * w + X;
        if (X < 0 || Y < 0 || X >= w || Y >= h || out[j] !== v) continue;
        if (st[j] !== 2) { held = true; continue; }
        if (!seen[j]) { seen[j] = 1; stack.push(j); part.push(j); }
      }
    }
    if (!held) for (const i of part) out[i] = v ? 0 : 1;
  }
}
/* ---------------- the last pixel ---------------- */
// how much of each edge pixel is inside, from the colours on its two sides (a few pixels away, so they are not mixed
// themselves); where the sides look alike, the plain anti-aliased edge
function fade(px, w, h, on) {
  const out = new Uint8ClampedArray(w * h), R = 3;
  for (let i = 0; i < on.length; i++) out[i] = on[i] ? 255 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, v = on[i];
    let mixed = false;
    for (let d = 0; d < 8 && !mixed; d++) { const X = x + DX[d], Y = y + DY[d]; mixed = X >= 0 && Y >= 0 && X < w && Y < h && on[Y * w + X] !== v; }
    if (!mixed) continue;
    let cover = 0, full = 0, fr = 0, fg = 0, fb = 0, fn = 0, br = 0, bg = 0, bb = 0, bn = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X, near = Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
      if (near) { const k = dx || dy ? (dx && dy ? 1 : 2) : 4; full += k; if (on[j]) cover += k; }
      if (dx * dx + dy * dy < 2.5) continue;
      const p = j * 4;
      if (on[j]) { fr += px[p]; fg += px[p + 1]; fb += px[p + 2]; fn++; } else { br += px[p]; bg += px[p + 1]; bb += px[p + 2]; bn++; }
    }
    let a = cover / full;
    if (fn > 2 && bn > 2) {
      fr /= fn; fg /= fn; fb /= fn; br /= bn; bg /= bn; bb /= bn;
      const dr = fr - br, dg = fg - bg, db = fb - bb, l = dr * dr + dg * dg + db * db, p = i * 4;
      if (l > 400) {
        const t = clamp(((px[p] - br) * dr + (px[p + 1] - bg) * dg + (px[p + 2] - bb) * db) / l, 0, 1), k = clamp((l - 400) / 3000, 0, 1);
        a = a * (1 - k) + (v ? Math.max(0.5, t) : Math.min(0.5, t)) * k;      // (which side a pixel is on is settled: only how far)
      }
    }
    out[i] = 255 * a;
  }
  return out;
}

/* ---------------- all of it ---------------- */
function refine(px, w, h, soft, opts) {
  const o = { ...DEFAULTS, ...opts }, k = Math.min(1, o.side / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const small = k < 1 ? shrink(px, w, h, W, H) : px, L = stretch(soft, W, H), on = new Uint8Array(W * H), cell = Math.max(1, W / soft.w);
  let any = 0;
  for (let i = 0; i < on.length; i++) { on[i] = L[i] > 0 ? 1 : 0; any += on[i]; }
  if (!any || any === on.length) { const out = new Uint8ClampedArray(w * h); if (any) out.fill(255); return out; }
  const r = clamp(o.band * cell, 3, 40), st = ask(on, L, W, H, r, Math.max(r, o.far * cell), o.unsure);
  let got = settle(small, W, H, st, L, Math.max(16, Math.round(r * 3)), o);
  anchor(got, st, W, H);
  if (k < 1) {      // at full size: only the edge itself is asked again
    const big = new Uint8Array(w * h), pr = new Float32Array(W * H);
    for (let i = 0; i < pr.length; i++) pr[i] = got[i] ? 1 : -1;
    const P = stretch({ w: W, h: H, data: pr }, w, h);
    for (let i = 0; i < big.length; i++) big[i] = P[i] > 0 ? 1 : 0;
    const st2 = ask(big, null, w, h, Math.min(8, 1.2 / k + 1), 0, 0);
    for (let i = 0; i < P.length; i++) P[i] *= 1.5;
    got = settle(px, w, h, st2, P, Math.max(24, Math.round(24 / k)), o);
    anchor(got, st2, w, h);
  }
  return fade(px, w, h, got);
}
return { refine, stretch, minCut, DEFAULTS };
}
const api = factory();
root.TGPixEdgeFactory = factory;
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TGPixEdge = api;
})(typeof self !== 'undefined' ? self : this);
