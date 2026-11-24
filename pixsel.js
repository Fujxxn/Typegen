/* TGPixSel: the pixel maths of selections (Photoshop's selection tools). Pictures are straight RGBA, selections are one
   byte per pixel (0 out, 255 in). No DOM. App side: app-select.js.
     flood       Magic Wand: what is like the pixel pressed, within a tolerance, joined to it or anywhere
     range       Color Range: how near each pixel is to the sampled colours
     inRange     Grow and Similar: the colours a selection already holds, a tolerance wider
     quick       Quick Selection: what belongs with the pixels painted over (cheapest path from the paint)
     Scissors    Magnetic Lasso: the line along an edge between two points (least cost path on the picture's edges)
     resize, border, smooth, blur, contrast   Select › Modify, Select and Mask
   Test: node --test _test/pixsel.test.js */
(function (root) {
  'use strict';
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  /* ---------------- magic wand ---------------- */
  // tol 0..255, the largest difference of any channel (see-through pixels are alike whatever their colour)
  function flood(d, w, h, x, y, tol, o = {}) {
    const out = new Uint8Array(w * h);
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= w || y >= h) return out;
    const s = (y * w + x) * 4, A = d[s + 3], R = d[s] * A / 255, G = d[s + 1] * A / 255, B = d[s + 2] * A / 255;
    const like = i => { const p = i * 4, a = d[p + 3], k = a / 255; return Math.abs(a - A) <= tol && Math.abs(d[p] * k - R) <= tol && Math.abs(d[p + 1] * k - G) <= tol && Math.abs(d[p + 2] * k - B) <= tol; };
    if (o.contiguous === false) { for (let i = 0; i < out.length; i++) if (like(i)) out[i] = 255; }
    else spread(out, w, h, [y * w + x], like);
    return o.antialias === false ? out : soften(out, w, h);
  }
  // scanline fill from the seeds through what `like` accepts
  function spread(out, w, h, seeds, like) {
    const st = seeds.slice();
    while (st.length) {
      let i = st.pop();
      if (out[i] || !like(i)) continue;
      const y = (i / w) | 0, x0 = y * w;
      let a = i;
      while (a > x0 && !out[a - 1] && like(a - 1)) a--;
      let up = false, dn = false;
      for (let b = a; b < x0 + w && !out[b] && like(b); b++) {
        out[b] = 255;
        if (y > 0) { const u = b - w, ok = !out[u] && like(u); if (ok && !up) st.push(u); up = ok; }
        if (y < h - 1) { const n = b + w, ok = !out[n] && like(n); if (ok && !dn) st.push(n); dn = ok; }
      }
    }
    return out;
  }
  // a hard mask's edge softened by half a pixel (anti-alias), its inside left whole
  function soften(m, w, h) {
    const out = new Uint8Array(m);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!m[i]) continue;
      const n = (x > 0 ? m[i - 1] : 255) + (x < w - 1 ? m[i + 1] : 255) + (y > 0 ? m[i - w] : 255) + (y < h - 1 ? m[i + w] : 255);
      if (n < 1020) out[i] = n <= 255 ? 110 : n <= 510 ? 170 : 215;
    }
    return out;
  }

  /* ---------------- colour range, grow, similar ---------------- */
  // samples: [[r, g, b]], fuzz 1..255: in full at the colour itself, fading to nothing at fuzz away
  function range(d, w, h, samples, fuzz, minus = []) {
    const out = new Uint8Array(w * h), dist = (p, list) => { let m = 1e9; for (const s of list) { const r = d[p] - s[0], g = d[p + 1] - s[1], b = d[p + 2] - s[2], q = Math.sqrt((2 * r * r + 4 * g * g + 3 * b * b) / 9); if (q < m) m = q; } return m; };
    for (let i = 0; i < out.length; i++) {
      const p = i * 4;
      if (!d[p + 3]) continue;
      let v = samples.length ? clamp(1.6 - 1.6 * dist(p, samples) / fuzz, 0, 1) : 0;
      if (v && minus.length) v *= clamp(1.6 * dist(p, minus) / fuzz - 0.6, 0, 1);
      out[i] = v * d[p + 3];
    }
    return out;
  }
  // the colours the selection holds, tol wider: joined to it (Grow) or anywhere (Similar)
  function inRange(d, w, h, sel, tol, contiguous) {
    const lo = [255, 255, 255], hi = [0, 0, 0], hist = [0, 1, 2].map(() => new Uint32Array(256));
    let n = 0;
    for (let i = 0; i < sel.length; i++) if (sel[i] > 127 && d[i * 4 + 3] > 127) { n++; for (let c = 0; c < 3; c++) hist[c][d[i * 4 + c]]++; }
    if (!n) return new Uint8Array(sel);
    for (let c = 0; c < 3; c++) { const cut = n * 0.02; let s = 0, a = 0; while (a < 255 && (s += hist[c][a]) <= cut) a++; let b = 255; s = 0; while (b > 0 && (s += hist[c][b]) <= cut) b--; lo[c] = a - tol; hi[c] = b + tol; }      // (a few stray pixels do not widen it)
    const like = i => { const p = i * 4; return d[p + 3] > 127 && d[p] >= lo[0] && d[p] <= hi[0] && d[p + 1] >= lo[1] && d[p + 1] <= hi[1] && d[p + 2] >= lo[2] && d[p + 2] <= hi[2]; };
    const out = new Uint8Array(sel);
    if (!contiguous) { for (let i = 0; i < out.length; i++) if (like(i)) out[i] = 255; return out; }
    const grown = new Uint8Array(w * h), seeds = [];
    for (let i = 0; i < sel.length; i++) if (sel[i] > 127 && like(i)) seeds.push(i);
    spread(grown, w, h, seeds, like);
    for (let i = 0; i < out.length; i++) if (grown[i] > out[i]) out[i] = grown[i];
    return out;
  }

  /* ---------------- quick selection ---------------- */
  // fg: the pixels painted over (> 0), bg: pixels known to be outside (may be null), reach: how far from the paint (px).
  // A pixel joins when the cheapest way to it from the paint is cheap: short, with no edge to cross that is stronger than
  // the paint's own texture, of colours more like the paint's than the surroundings'. o: the weights (QUICK)
  const QUICK = { blur: 2, kf: 8, kb: 8, tex: 1.15, edge: 1.1, span: 26, rel: 0.46, relW: 2.4, dist: 0.5, far: 60 };
  function quick(d, w, h, fg, bg, reach, o) {
    const C = { ...QUICK, ...o }, n = w * h, out = new Uint8Array(n);
    let x0 = w, y0 = h, x1 = -1, y1 = -1, count = 0;
    for (let i = 0; i < n; i++) if (fg[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; count++; }
    if (!count) return out;
    x0 = Math.max(0, x0 - reach); y0 = Math.max(0, y0 - reach); x1 = Math.min(w - 1, x1 + reach); y1 = Math.min(h - 1, y1 + reach);
    // brightness and two colour differences, a little blurred (hair and grain count as texture, not as edges)
    let L = new Float32Array(n * 3);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x, p = i * 4, r = d[p], g = d[p + 1], b = d[p + 2], v = 0.299 * r + 0.587 * g + 0.114 * b; L[i * 3] = v; L[i * 3 + 1] = (r - v) * 1.3; L[i * 3 + 2] = (b - v) * 1.1; }
    const box = (A, k, dx, dy) => { const B = new Float32Array(n * 3); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * w + x) * 3; let a = 0, b = 0, c = 0, m = 0; for (let t = -k; t <= k; t++) { const X = x + t * dx, Y = y + t * dy; if (X < x0 || Y < y0 || X > x1 || Y > y1) continue; const q = (Y * w + X) * 3; a += A[q]; b += A[q + 1]; c += A[q + 2]; m++; } B[i] = a / m; B[i + 1] = b / m; B[i + 2] = c / m; } return B; };
    if (C.blur > 0) L = box(box(L, C.blur, 1, 0), C.blur, 0, 1);
    const grad = new Float32Array(n);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x, l = x > x0 ? i - 1 : i, r = x < x1 ? i + 1 : i, u = y > y0 ? i - w : i, b = y < y1 ? i + w : i;
      let g = 0; for (let c = 0; c < 3; c++) { const gx = L[r * 3 + c] - L[l * 3 + c], gy = L[b * 3 + c] - L[u * 3 + c]; g += gx * gx + gy * gy; }
      grad[i] = Math.sqrt(g);
    }
    // a few of each side's colours: the paint's, the surroundings' (the window's rim, and what is marked out)
    const pick = (list, k) => {
      if (!list.length) return [];
      const step = Math.max(1, (list.length / 800) | 0), pts = [], c = [];
      for (let j = 0; j < list.length; j += step) pts.push(list[j]);
      c.push([L[pts[0] * 3], L[pts[0] * 3 + 1], L[pts[0] * 3 + 2]]);
      while (c.length < k) { let far = -1, fd = 60; for (const i of pts) { let m = 1e9; for (const q of c) { const a = L[i * 3] - q[0], b = L[i * 3 + 1] - q[1], e = L[i * 3 + 2] - q[2], v = a * a + b * b + e * e; if (v < m) m = v; } if (m > fd) { fd = m; far = i; } } if (far < 0) break; c.push([L[far * 3], L[far * 3 + 1], L[far * 3 + 2]]); }
      for (let it = 0; it < 4; it++) { const t2 = c.map(() => [0, 0, 0, 0]); for (const i of pts) { let m = 1e9, at = 0; c.forEach((q, k2) => { const a = L[i * 3] - q[0], b = L[i * 3 + 1] - q[1], e = L[i * 3 + 2] - q[2], v = a * a + b * b + e * e; if (v < m) { m = v; at = k2; } }); const t = t2[at]; t[0] += L[i * 3]; t[1] += L[i * 3 + 1]; t[2] += L[i * 3 + 2]; t[3]++; } t2.forEach((t, k2) => { if (t[3]) c[k2] = [t[0] / t[3], t[1] / t[3], t[2] / t[3]]; }); }
      return c;
    };
    const near = (i, c) => { let m = 1e9; for (const q of c) { const a = L[i * 3] - q[0], b = L[i * 3 + 1] - q[1], e = L[i * 3 + 2] - q[2], v = a * a + b * b + e * e; if (v < m) m = v; } return Math.sqrt(m); };
    const F = [], K = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x; if (fg[i]) F.push(i); else if ((bg && bg[i]) || x - x0 < 3 || x1 - x < 3 || y - y0 < 3 || y1 - y < 3) K.push(i); }
    const cf = pick(F, C.kf), cb = pick(K.filter(i => near(i, cf) > 14), C.kb);      // (a rim of the paint's own colour says nothing about the background)
    const gs = F.map(i => grad[i]).sort((a, b) => a - b), tex = Math.max(6, (gs[(gs.length * 0.85) | 0] || 0) * C.tex);
    const cost = i => {
      const e = Math.max(0, grad[i] - tex) / C.span, df = near(i, cf), db = cb.length ? near(i, cb) : 1e9, rel = db < 1e8 ? df / (df + db + 6) : Math.min(1, df / 90), k = Math.max(0, rel - C.rel) * C.relW + Math.max(0, df - C.far) / 160;
      return C.dist / reach + Math.min(e, 3) * C.edge * 0.22 + k * k;
    };
    const dist = new Float64Array(n).fill(1e9), done = new Uint8Array(n), Q = 400,      // (64-bit: a sum rounded to 32 bits can compare above itself, and the pixel is queued without end)
      buckets = Array.from({ length: Q + 1 }, () => []);
    for (const i of F) { dist[i] = 0; buckets[0].push(i); out[i] = 255; }
    for (let q = 0; q <= Q; q++) {
      const b = buckets[q];
      for (let j = 0; j < b.length; j++) {
        const i = b[j], di = dist[i];
        if (done[i]) continue;
        done[i] = 1;
        const x = i % w, y = (i / w) | 0;
        for (let k = 0; k < 4; k++) {
          const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue;
          const m = ny * w + nx;
          if (done[m] || (bg && bg[m])) continue;
          const v = di + cost(m);
          if (v < dist[m] && v <= 1) { dist[m] = v; out[m] = 255; buckets[Math.min(Q, (v * Q) | 0)].push(m); }
        }
      }
    }
    return fillHoles(smooth(out, w, h, 1.5), w, h, Math.max(12, count * 0.08));
  }
  // holes smaller than `most` pixels filled
  function fillHoles(m, w, h, most) {
    const seen = new Uint8Array(w * h);
    for (let s = 0; s < m.length; s++) {
      if (m[s] > 127 || seen[s]) continue;
      const st = [s], all = [];
      let edge = false;
      seen[s] = 1;
      while (st.length) {
        const i = st.pop(), x = i % w, y = (i / w) | 0;
        all.push(i);
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && m[j] <= 127 && !seen[j]) { seen[j] = 1; st.push(j); }
      }
      if (!edge && all.length <= most) for (const i of all) m[i] = 255;
    }
    return m;
  }

  /* ---------------- magnetic lasso ---------------- */
  // how strong the edge is at each pixel, 0..1 (Sobel on the three channels, the strongest, against the picture's own range)
  function edges(d, w, h) {
    const g = new Float32Array(w * h);
    let top = 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const xl = Math.max(0, x - 1), xr = Math.min(w - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(h - 1, y + 1), P = (a, b, c) => { const p = (b * w + a) * 4; return d[p + c] * d[p + 3] / 255; };
      let m = 0;
      for (let c = 0; c < 3; c++) {
        const gx = P(xr, yu, c) + 2 * P(xr, y, c) + P(xr, yd, c) - P(xl, yu, c) - 2 * P(xl, y, c) - P(xl, yd, c), gy = P(xl, yd, c) + 2 * P(x, yd, c) + P(xr, yd, c) - P(xl, yu, c) - 2 * P(x, yu, c) - P(xr, yu, c), v = gx * gx + gy * gy;
        if (v > m) m = v;
      }
      g[y * w + x] = m = Math.sqrt(m);
      if (m > top) top = m;
    }
    const cap = Math.max(60, top * 0.5);
    for (let i = 0; i < g.length; i++) g[i] = Math.min(1, g[i] / cap);
    return g;
  }
  class Scissors {
    constructor(edge, w, h, reach = 220) { Object.assign(this, { edge, w, h, reach }); }
    // every least-cost way out of (x, y), within reach
    seed(x, y) {
      const { edge, w, h, reach } = this;
      x = clamp(x | 0, 0, w - 1); y = clamp(y | 0, 0, h - 1);
      const x0 = Math.max(0, x - reach), y0 = Math.max(0, y - reach), x1 = Math.min(w - 1, x + reach), y1 = Math.min(h - 1, y + reach), W = x1 - x0 + 1, H = y1 - y0 + 1;
      const dist = new Float64Array(W * H).fill(1e9), done = new Uint8Array(W * H), from = new Int32Array(W * H).fill(-1), Q = 20, buckets = [];
      const put = (i, v) => { const b = (v * Q) | 0; (buckets[b] || (buckets[b] = [])).push(i); };
      const s = (y - y0) * W + x - x0;
      dist[s] = 0; put(s, 0);
      for (let q = 0; q < buckets.length; q++) {
        const b = buckets[q];
        if (!b) continue;
        for (let j = 0; j < b.length; j++) {
          const i = b[j], di = dist[i];
          if (done[i]) continue;
          done[i] = 1;
          const cx = i % W, cy = (i / W) | 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const m = ny * W + nx, e = edge[(ny + y0) * w + nx + x0], v = di + (0.06 + (1 - e) * (1 - e)) * (dx && dy ? 1.414 : 1);
            if (v < dist[m] - 1e-6) { dist[m] = v; from[m] = i; put(m, v); }
          }
        }
      }
      Object.assign(this, { x0, y0, W, H, from, s });
    }
    // the way from the seed to (x, y): [[x, y], …], seed first; null out of reach
    path(x, y) {
      x = Math.round(x) - this.x0; y = Math.round(y) - this.y0;
      if (!this.from || x < 0 || y < 0 || x >= this.W || y >= this.H) return null;
      const out = [];
      for (let i = y * this.W + x, n = 0; i >= 0 && n < 1e5; i = i === this.s ? -1 : this.from[i], n++) out.push([i % this.W + this.x0, ((i / this.W) | 0) + this.y0]);
      return out.reverse();
    }
    // the strongest edge within r of (x, y)
    snap(x, y, r) {
      let best = [x, y], bv = 0.15;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const nx = Math.round(x + dx), ny = Math.round(y + dy), q = Math.hypot(dx, dy);
        if (q > r || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const v = this.edge[ny * this.w + nx] * (1 - 0.4 * q / (r || 1));
        if (v > bv) { bv = v; best = [nx, ny]; }
      }
      return best;
    }
  }

  /* ---------------- modify ---------------- */
  // squared distance to the nearest pixel that is in (Felzenszwalb): in(i) says which
  function edt(inside, w, h) {
    const INF = 1e12, f = new Float64Array(w * h), n = Math.max(w, h), v = new Int32Array(n), z = new Float64Array(n + 1), t = new Float64Array(n);
    for (let i = 0; i < f.length; i++) f[i] = inside(i) ? 0 : INF;
    const line = (len, get, set) => {
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < len; q++) {
        let s;
        do { const p = v[k]; s = ((get(q) + q * q) - (get(p) + p * p)) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0);
        k++; v[k] = q; z[k] = s; z[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const p = v[k]; t[q] = (q - p) * (q - p) + get(p); }
      for (let q = 0; q < len; q++) set(q, t[q]);
    };
    for (let x = 0; x < w; x++) line(h, q => f[q * w + x], (q, d) => { f[q * w + x] = Math.min(d, INF); });
    for (let y = 0; y < h; y++) line(w, q => f[y * w + q], (q, d) => { f[y * w + q] = Math.min(d, INF); });
    return f;
  }
  // grown (px > 0) or shrunk (px < 0) by px, edge anti-aliased. The array must leave room to grow into; its outside counts as out
  function resize(m, w, h, px) {
    const out = new Uint8Array(w * h), far = edt(i => m[i] > 127, w, h), inn = edt(i => m[i] <= 127, w, h);
    for (let i = 0; i < out.length; i++) {
      const s = m[i] > 127 ? Math.min(Math.sqrt(inn[i]), 1 + Math.min(i % w, w - 1 - i % w, (i / w) | 0, h - 1 - ((i / w) | 0))) - 0.5 : 0.5 - Math.sqrt(far[i]);
      out[i] = clamp(s + px + 0.5, 0, 1) * 255;
    }
    return out;
  }
  // a band px wide along the edge, half inside and half out, soft
  function border(m, w, h, px) {
    const a = resize(m, w, h, px / 2), b = resize(m, w, h, -px / 2), out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = Math.max(0, a[i] - b[i]);
    return out;
  }
  function blur(m, w, h, r) {
    if (!(r > 0)) return new Uint8Array(m);
    let a = Float32Array.from(m), b = new Float32Array(w * h);
    const boxes = [0, 1, 2].map(() => Math.max(0, Math.round(r * 0.58)));
    for (const k of boxes) {
      if (!k) continue;
      const n = 2 * k + 1;
      for (let y = 0; y < h; y++) { let s = 0; for (let x = -k; x <= k; x++) s += a[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { b[y * w + x] = s / n; s += a[y * w + Math.min(w - 1, x + k + 1)] - a[y * w + Math.max(0, x - k)]; } }
      for (let x = 0; x < w; x++) { let s = 0; for (let y = -k; y <= k; y++) s += b[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / n; s += b[Math.min(h - 1, y + k + 1) * w + x] - b[Math.max(0, y - k) * w + x]; } }
    }
    const out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = Math.round(a[i]);
    return out;
  }
  // corners rounded and specks dropped: blurred, then cut again at half
  function smooth(m, w, h, r) {
    const b = blur(m, w, h, r), k = Math.max(2, r * 1.6), out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = clamp((b[i] / 255 - 0.5) * k + 0.5, 0, 1) * 255;
    return out;
  }
  // c 0..1: the soft edge made steeper about its middle
  function contrast(m, c) {
    const out = new Uint8Array(m.length), k = 1 / Math.max(0.02, 1 - c);
    for (let i = 0; i < out.length; i++) out[i] = clamp((m[i] / 255 - 0.5) * k + 0.5, 0, 1) * 255;
    return out;
  }
  // [x0, y0, x1, y1) of what is in, or null
  function bounds(m, w, h, least = 1) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) if (m[i] >= least) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
  }

  const api = { flood, range, inRange, quick, edges, Scissors, resize, border, blur, smooth, contrast, bounds, fillHoles };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TGPixSel = api;
})(typeof window !== 'undefined' ? window : globalThis);
