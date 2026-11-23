/* TGRetouch: the pixel maths behind the retouch tools (app-retouch.js): Spot healing, Content-aware fill and move, the
   Healing brush, Content-aware scale and the fill of a crop pulled past the picture. Pure pixel maths, no DOM, no model.
   Test: node --test _test/retouch.test.js

   1. fill(img, hole): the hole is filled with patches of the rest of the picture (Wexler, Shechtman & Irani's
      "space-time completion", with Barnes et al.'s PatchMatch to find the patches). A pyramid is built until the hole
      is a few pixels thick; at the coarsest level the hole starts as its edge colours spread inwards. At each level,
      every 7 x 7 patch that touches the hole is matched to its closest patch lying wholly in the known part (PatchMatch:
      neighbours' matches are tried shifted by one, then random tries in shrinking windows), and each hole pixel becomes
      the weighted average of what the patches covering it say (close matches weigh more). Matching and voting repeat a
      few times, then the matches are carried up to the next finer level. avoid: pixels never copied from.
   2. heal(dst, src, alpha): src's texture laid into dst with dst's colour and light: inside the painted part the result
      is src + F, where F is the smooth (harmonic) field that equals dst - src on the part's edge. F is first spread by
      push-pull, then relaxed (SOR). The painted part's soft edge blends the healed pixels over dst.
   3. carve(lum, w, h, newW, protect): seam carving (Avidan & Shamir): the path of least visible change, top to bottom,
      is taken out (or, to widen, the first k such paths are doubled) until the width is newW. Gives for each output
      pixel the source x it comes from; remapX() applies such a map, worked out on a small copy, to the full picture
      (the map is stretched smoothly), so a 12 MP photo is carved in about a second without losing its resolution.
*/
'use strict';
// (a named factory, so app-retouch.js can start a worker from its source: new Worker from a Blob works under file:// too)
function TGRetouchFactory() {
  /* ----- fill ----- */
  // img { w, h, data: RGBA }, hole: Uint8Array(w * h), non-zero = fill in. opts { avoid: Uint8Array, patch: radius, seed }
  // Returns new RGBA data (hole pixels filled, alpha 255 there), or null when nothing in the picture can be copied from.
  function fill(img, hole, opts = {}) {
    const W = img.w, H = img.h, d = img.data, R = opts.patch || 3, N = W * H;
    let seed = (opts.seed || 12345) >>> 0;
    const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
    const out = new Uint8ClampedArray(d);
    const col = new Float32Array(N * 3), hl = new Uint8Array(N), bad = new Uint8Array(N);
    let holes = 0;
    for (let i = 0; i < N; i++) {
      col[i * 3] = d[i * 4]; col[i * 3 + 1] = d[i * 4 + 1]; col[i * 3 + 2] = d[i * 4 + 2];
      hl[i] = hole[i] ? 1 : 0; holes += hl[i];
      bad[i] = hl[i] || (opts.avoid && opts.avoid[i]) || d[i * 4 + 3] < 250 ? 1 : 0;
    }
    if (!holes) return out;
    const levels = [{ w: W, h: H, col, hole: hl, bad }];
    for (;;) {
      const L = levels[levels.length - 1];
      if (Math.min(L.w, L.h) < 4 * R + 6 || thickness(L) <= 2) break;
      const c = down(L);
      if (validList(c, R).length < 16) break;
      levels.push(c);
    }
    let prev = null;
    for (let k = levels.length - 1; k >= 0; k--) {
      const L = levels[k], top = k === levels.length - 1;
      L.valid = validList(L, R);
      if (!L.valid.length) { if (k === 0) return null; continue; }
      targets(L, R);
      if (top || !prev) { spread(L); randomNnf(L, rnd); }
      else upNnf(L, prev, rnd);
      const em = top ? 8 : Math.max(2, Math.min(5, 1 + k));
      for (let e = 0; e < em; e++) {
        for (const p of L.T) L.dist[p] = pdist(L, R, p, L.nnf[p], Infinity);
        const it = top && e === 0 ? 4 : 2;
        for (let i = 0; i < it; i++) pmPass(L, R, i, rnd);
        vote(L, R);
      }
      prev = L;
    }
    const L0 = levels[0];
    for (let i = 0; i < N; i++) if (hl[i]) {
      out[i * 4] = L0.col[i * 3]; out[i * 4 + 1] = L0.col[i * 3 + 1]; out[i * 4 + 2] = L0.col[i * 3 + 2]; out[i * 4 + 3] = 255;
    }
    return out;
  }
  // how many pixels deep the hole goes (chessboard distance to the nearest known pixel)
  function thickness(L) {
    const { w, h, hole } = L, D = new Int32Array(w * h);
    for (let i = 0; i < w * h; i++) D[i] = hole[i] ? 1e9 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!D[i]) continue;
      let m = D[i];
      if (x) m = Math.min(m, D[i - 1] + 1);
      if (y) { m = Math.min(m, D[i - w] + 1); if (x) m = Math.min(m, D[i - w - 1] + 1); if (x < w - 1) m = Math.min(m, D[i - w + 1] + 1); }
      D[i] = m;
    }
    let max = 0;
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x; if (!D[i]) continue;
      let m = D[i];
      if (x < w - 1) m = Math.min(m, D[i + 1] + 1);
      if (y < h - 1) { m = Math.min(m, D[i + w] + 1); if (x < w - 1) m = Math.min(m, D[i + w + 1] + 1); if (x) m = Math.min(m, D[i + w - 1] + 1); }
      D[i] = m;
      if (m < 1e9 && m > max) max = m;
    }
    return max;
  }
  // half size: a coarse pixel is hole (or bad) when any of its children is; its colour is the known children's average
  function down(L) {
    const { w, h } = L, w2 = (w + 1) >> 1, h2 = (h + 1) >> 1, col = new Float32Array(w2 * h2 * 3), hole = new Uint8Array(w2 * h2), bad = new Uint8Array(w2 * h2);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
      let n = 0, r = 0, g = 0, b = 0, ho = 0, ba = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const xx = 2 * x + dx, yy = 2 * y + dy;
        if (xx >= w || yy >= h) continue;
        const i = yy * w + xx;
        ho |= L.hole[i]; ba |= L.bad[i];
        if (!L.hole[i]) { r += L.col[i * 3]; g += L.col[i * 3 + 1]; b += L.col[i * 3 + 2]; n++; }
      }
      const j = y * w2 + x;
      hole[j] = ho; bad[j] = ba;
      if (n) { col[j * 3] = r / n; col[j * 3 + 1] = g / n; col[j * 3 + 2] = b / n; }
    }
    return { w: w2, h: h2, col, hole, bad };
  }
  // patch centres whose whole patch is known (sources)
  function validList(L, R) {
    const { w, h, bad } = L, S = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += bad[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row; } }
    const v = new Uint8Array(w * h), list = [];
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
      const x0 = x - R, y0 = y - R, x1 = x + R + 1, y1 = y + R + 1;
      if (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0] === 0) { v[y * w + x] = 1; list.push(y * w + x); }
    }
    L.v = v;
    return list;
  }
  // the patches that touch the hole: their centres (T), how many of their pixels are on the picture (cnt)
  function targets(L, R) {
    const { w, h, hole } = L, inT = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!hole[y * w + x]) continue;
      for (let dy = -R; dy <= R; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -R; dx <= R; dx++) { const xx = x + dx; if (xx >= 0 && xx < w) inT[yy * w + xx] = 1; } }
    }
    const T = [];
    for (let i = 0; i < w * h; i++) if (inT[i]) T.push(i);
    const cnt = new Float32Array(w * h);
    for (const p of T) { const x = p % w, y = (p - x) / w; cnt[p] = (Math.min(w - 1, x + R) - Math.max(0, x - R) + 1) * (Math.min(h - 1, y + R) - Math.max(0, y - R) + 1); }
    L.T = T; L.inT = inT; L.cnt = cnt; L.nnf = new Int32Array(w * h); L.dist = new Float32Array(w * h);
  }
  // the hole's first colours: its edge spread inwards, ring by ring
  function spread(L) {
    const { w, h, hole, col } = L, known = new Uint8Array(w * h);
    let front = [];
    for (let i = 0; i < w * h; i++) known[i] = hole[i] ? 0 : 1;
    for (let i = 0; i < w * h; i++) if (!known[i]) front.push(i);
    for (let guard = 0; front.length && guard < w + h; guard++) {
      const set = [], rest = [];
      for (const i of front) {
        const x = i % w, y = (i - x) / w;
        let n = 0, r = 0, g = 0, b = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if ((dx || dy) && xx >= 0 && yy >= 0 && xx < w && yy < h && known[yy * w + xx]) { const j = (yy * w + xx) * 3; r += col[j]; g += col[j + 1]; b += col[j + 2]; n++; }
        }
        if (n) set.push([i, r / n, g / n, b / n]); else rest.push(i);
      }
      if (!set.length) break;
      for (const [i, r, g, b] of set) { col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b; known[i] = 1; }
      front = rest;
    }
  }
  function randomNnf(L, rnd) { const V = L.valid; for (const p of L.T) L.nnf[p] = V[(rnd() * V.length) | 0]; }
  // matches carried up from the coarser level (and the hole's colours with them)
  function upNnf(L, C, rnd) {
    const { w, h } = L, V = L.valid;
    for (let i = 0; i < w * h; i++) if (L.hole[i]) {
      const x = i % w, y = (i - x) / w, j = Math.min(C.h - 1, y >> 1) * C.w + Math.min(C.w - 1, x >> 1);
      L.col[i * 3] = C.col[j * 3]; L.col[i * 3 + 1] = C.col[j * 3 + 1]; L.col[i * 3 + 2] = C.col[j * 3 + 2];
    }
    for (const p of L.T) {
      const x = p % w, y = (p - x) / w, cp = Math.min(C.h - 1, y >> 1) * C.w + Math.min(C.w - 1, x >> 1);
      let q = -1;
      if (C.inT[cp]) {
        const cq = C.nnf[cp], qx = 2 * (cq % C.w) + (x & 1), qy = 2 * ((cq / C.w) | 0) + (y & 1);
        if (qx >= 0 && qy >= 0 && qx < w && qy < h && L.v[qy * w + qx]) q = qy * w + qx;
      }
      L.nnf[p] = q >= 0 ? q : V[(rnd() * V.length) | 0];
    }
  }
  // sum of squared colour differences between the patch at p and the one at q (stops once over best)
  function pdist(L, R, p, q, best) {
    const { w, h, col } = L, px = p % w, py = (p - px) / w, qx = q % w, qy = (q - qx) / w;
    let s = 0;
    for (let dy = -R; dy <= R; dy++) {
      const ty = py + dy; if (ty < 0 || ty >= h) continue;
      const tr = ty * w, sr = (qy + dy) * w;
      for (let dx = -R; dx <= R; dx++) {
        const tx = px + dx; if (tx < 0 || tx >= w) continue;
        const ti = (tr + tx) * 3, si = (sr + qx + dx) * 3;
        const a = col[ti] - col[si], b = col[ti + 1] - col[si + 1], c = col[ti + 2] - col[si + 2];
        s += a * a + b * b + c * c;
      }
      if (s >= best) return s;
    }
    return s;
  }
  function pmPass(L, R, iter, rnd) {
    const { w, h, T, inT, nnf, dist, v } = L, fwd = !(iter & 1), dir = fwd ? -1 : 1, n = T.length, big = Math.max(w, h);
    const tryQ = (p, q) => { const dd = pdist(L, R, p, q, dist[p]); if (dd < dist[p]) { dist[p] = dd; nnf[p] = q; } };
    for (let k = 0; k < n; k++) {
      const p = T[fwd ? k : n - 1 - k], x = p % w, y = (p - x) / w;
      const nx = x + dir;
      if (nx >= 0 && nx < w && inT[p + dir]) {
        const q = nnf[p + dir], qx = q % w - dir;
        if (qx >= 0 && qx < w && v[q - dir] && q - dir !== nnf[p]) tryQ(p, q - dir);
      }
      const ny = y + dir;
      if (ny >= 0 && ny < h && inT[p + dir * w]) {
        const q = nnf[p + dir * w] - dir * w;
        if (q >= 0 && q < w * h && v[q] && q !== nnf[p]) tryQ(p, q);
      }
      const bq = nnf[p], bx = bq % w, by = (bq - bx) / w;
      for (let r = big; r >= 1; r = (r / 2) | 0) {
        const cx = Math.max(R, Math.min(w - 1 - R, bx + Math.round((rnd() * 2 - 1) * r))), cy = Math.max(R, Math.min(h - 1 - R, by + Math.round((rnd() * 2 - 1) * r)));
        const q = cy * w + cx;
        if (v[q] && q !== nnf[p]) tryQ(p, q);
      }
    }
  }
  function vote(L, R) {
    const { w, h, T, nnf, dist, cnt, col, hole } = L, acc = new Float32Array(w * h * 3), ws = new Float32Array(w * h);
    const sample = [];
    for (let k = 0; k < T.length; k += Math.max(1, (T.length / 512) | 0)) sample.push(dist[T[k]] / cnt[T[k]]);
    sample.sort((a, b) => a - b);
    const s2 = Math.max(9, sample[(sample.length * 0.75) | 0] || 9);
    for (const p of T) {
      const wt = Math.exp(-(dist[p] / cnt[p]) / (2 * s2)) + 1e-6, q = nnf[p];
      const px = p % w, py = (p - px) / w, qx = q % w, qy = (q - qx) / w;
      for (let dy = -R; dy <= R; dy++) {
        const ty = py + dy; if (ty < 0 || ty >= h) continue;
        for (let dx = -R; dx <= R; dx++) {
          const tx = px + dx; if (tx < 0 || tx >= w) continue;
          const ti = ty * w + tx; if (!hole[ti]) continue;
          const si = ((qy + dy) * w + qx + dx) * 3;
          acc[ti * 3] += wt * col[si]; acc[ti * 3 + 1] += wt * col[si + 1]; acc[ti * 3 + 2] += wt * col[si + 2]; ws[ti] += wt;
        }
      }
    }
    for (let i = 0; i < w * h; i++) if (hole[i] && ws[i] > 0) { col[i * 3] = acc[i * 3] / ws[i]; col[i * 3 + 1] = acc[i * 3 + 1] / ws[i]; col[i * 3 + 2] = acc[i * 3 + 2] / ws[i]; }
  }

  /* ----- heal ----- */
  // dst, src: RGBA (w x h); alpha: Uint8 (w x h) the painted part, soft-edged. Returns RGBA.
  function heal(dst, src, alpha, w, h, iters = 80) {
    const N = w * h, inside = new Uint8Array(N), val = new Float32Array(N * 3), wt = new Float32Array(N);
    for (let i = 0; i < N; i++) inside[i] = alpha[i] > 0 ? 1 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (inside[i]) continue;
      if ((x && inside[i - 1]) || (x < w - 1 && inside[i + 1]) || (y && inside[i - w]) || (y < h - 1 && inside[i + w])) {
        for (let c = 0; c < 3; c++) val[i * 3 + c] = dst[i * 4 + c] - src[i * 4 + c];
        wt[i] = 1;
      }
    }
    const F = pushPull(val, wt, w, h);
    for (let i = 0; i < N; i++) if (!inside[i]) for (let c = 0; c < 3; c++) F[i * 3 + c] = wt[i] ? val[i * 3 + c] : F[i * 3 + c];
    const list = [];
    for (let i = 0; i < N; i++) if (inside[i]) list.push(i);
    for (let it = 0; it < iters; it++) {
      for (const i of list) {
        const x = i % w, y = (i - x) / w;
        let n = 0, r = 0, g = 0, b = 0;
        if (x) { r += F[(i - 1) * 3]; g += F[(i - 1) * 3 + 1]; b += F[(i - 1) * 3 + 2]; n++; }
        if (x < w - 1) { r += F[(i + 1) * 3]; g += F[(i + 1) * 3 + 1]; b += F[(i + 1) * 3 + 2]; n++; }
        if (y) { r += F[(i - w) * 3]; g += F[(i - w) * 3 + 1]; b += F[(i - w) * 3 + 2]; n++; }
        if (y < h - 1) { r += F[(i + w) * 3]; g += F[(i + w) * 3 + 1]; b += F[(i + w) * 3 + 2]; n++; }
        if (!n) continue;
        const o = 1.8;
        F[i * 3] += o * (r / n - F[i * 3]); F[i * 3 + 1] += o * (g / n - F[i * 3 + 1]); F[i * 3 + 2] += o * (b / n - F[i * 3 + 2]);
      }
    }
    const out = new Uint8ClampedArray(dst);
    for (const i of list) {
      const a = alpha[i] / 255;
      for (let c = 0; c < 3; c++) out[i * 4 + c] = dst[i * 4 + c] * (1 - a) + (src[i * 4 + c] + F[i * 3 + c]) * a;
      out[i * 4 + 3] = dst[i * 4 + 3] * (1 - a) + src[i * 4 + 3] * a;
    }
    return out;
  }
  // values known where wt = 1 spread smoothly into the rest (pull: averaged down a pyramid; push: filled back up)
  function pushPull(val, wt, w, h) {
    if (w <= 2 && h <= 2) {
      let r = 0, g = 0, b = 0, s = 0;
      for (let i = 0; i < w * h; i++) { r += val[i * 3] * wt[i]; g += val[i * 3 + 1] * wt[i]; b += val[i * 3 + 2] * wt[i]; s += wt[i]; }
      const out = new Float32Array(w * h * 3);
      if (s > 0) for (let i = 0; i < w * h; i++) { out[i * 3] = r / s; out[i * 3 + 1] = g / s; out[i * 3 + 2] = b / s; }
      return out;
    }
    const w2 = (w + 1) >> 1, h2 = (h + 1) >> 1, v2 = new Float32Array(w2 * h2 * 3), t2 = new Float32Array(w2 * h2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, j = (y >> 1) * w2 + (x >> 1), a = wt[i];
      if (!a) continue;
      v2[j * 3] += val[i * 3] * a; v2[j * 3 + 1] += val[i * 3 + 1] * a; v2[j * 3 + 2] += val[i * 3 + 2] * a; t2[j] += a;
    }
    for (let j = 0; j < w2 * h2; j++) if (t2[j] > 0) { v2[j * 3] /= t2[j]; v2[j * 3 + 1] /= t2[j]; v2[j * 3 + 2] /= t2[j]; t2[j] = Math.min(1, t2[j]); }
    const f2 = pushPull(v2, t2, w2, h2), out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      const fy = Math.max(0, Math.min(h2 - 1, (y - 0.5) / 2)), y0 = Math.floor(fy), y1 = Math.min(h2 - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.max(0, Math.min(w2 - 1, (x - 0.5) / 2)), x0 = Math.floor(fx), x1 = Math.min(w2 - 1, x0 + 1), tx = fx - x0, i = y * w + x, a = wt[i];
        for (let c = 0; c < 3; c++) {
          const up = (f2[(y0 * w2 + x0) * 3 + c] * (1 - tx) + f2[(y0 * w2 + x1) * 3 + c] * tx) * (1 - ty) + (f2[(y1 * w2 + x0) * 3 + c] * (1 - tx) + f2[(y1 * w2 + x1) * 3 + c] * tx) * ty;
          out[i * 3 + c] = val[i * 3 + c] * a + up * (1 - a);
        }
      }
    }
    return out;
  }

  /* ----- carve ----- */
  // lum: Float32Array (w x h) brightness; protect: optional Float32Array (w x h) 0..1, kept from being carved.
  // Returns Float32Array (h x newW): for each output pixel, the source x it comes from.
  function carve(lum, w, h, newW, protect) {
    newW = Math.max(1, Math.round(newW));
    if (newW === w) { const m = new Float32Array(h * w); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = x; return m; }
    const shrink = newW < w, k = shrink ? w - newW : Math.min(newW - w, w - 1);
    const L = new Float32Array(lum), P = protect ? new Float32Array(protect) : null, idx = new Int32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) idx[y * w + x] = x;
    const removed = shrink ? null : new Uint8Array(w * h);
    const E = new Float32Array(w * h), M = new Float32Array(w * h), from = new Int8Array(w * h);
    let cw = w;
    for (let s = 0; s < k; s++) {
      for (let y = 0; y < h; y++) for (let x = 0; x < cw; x++) {
        const i = y * w + x, l = L[y * w + Math.max(0, x - 1)], r = L[y * w + Math.min(cw - 1, x + 1)], u = L[Math.max(0, y - 1) * w + x], dn = L[Math.min(h - 1, y + 1) * w + x];
        E[i] = Math.abs(r - l) + Math.abs(dn - u) + (P ? P[i] * 1e4 : 0);
      }
      for (let x = 0; x < cw; x++) M[x] = E[x];
      for (let y = 1; y < h; y++) for (let x = 0; x < cw; x++) {
        const r = (y - 1) * w;
        let best = M[r + x], f = 0;
        if (x > 0 && M[r + x - 1] < best) { best = M[r + x - 1]; f = -1; }
        if (x < cw - 1 && M[r + x + 1] < best) { best = M[r + x + 1]; f = 1; }
        M[y * w + x] = E[y * w + x] + best; from[y * w + x] = f;
      }
      let bx = 0;
      for (let x = 1; x < cw; x++) if (M[(h - 1) * w + x] < M[(h - 1) * w + bx]) bx = x;
      for (let y = h - 1; y >= 0; y--) {
        const r = y * w;
        if (removed) removed[r + idx[r + bx]] = 1;
        const nb = bx + from[r + bx];
        for (let x = bx; x < cw - 1; x++) { L[r + x] = L[r + x + 1]; idx[r + x] = idx[r + x + 1]; if (P) P[r + x] = P[r + x + 1]; }
        bx = Math.max(0, Math.min(cw - 2, nb));
      }
      cw--;
    }
    const map = new Float32Array(h * newW);
    for (let y = 0; y < h; y++) {
      if (shrink) { for (let x = 0; x < newW; x++) map[y * newW + x] = idx[y * w + x]; continue; }
      let o = 0;
      for (let x = 0; x < w && o < newW; x++) {
        map[y * newW + o++] = x;
        if (removed[y * w + x] && o < newW) map[y * newW + o++] = Math.min(w - 1, x + 0.5);
      }
      while (o < newW) { map[y * newW + o] = w - 1; o++; }
    }
    return map;
  }
  // img RGBA (w x h) -> RGBA (newW x h), each row sampled where a carve map (mh rows x mw2 columns, worked out on a copy
  // mw wide) says, the map stretched smoothly to this size
  function remapX(data, w, h, map, mw, mh, mw2, newW) {
    const out = new Uint8ClampedArray(newW * h * 4), sx = w / mw;
    for (let Y = 0; Y < h; Y++) {
      const fy = Math.max(0, Math.min(mh - 1, (Y + 0.5) * mh / h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(mh - 1, y0 + 1), ty = fy - y0;
      for (let X = 0; X < newW; X++) {
        const fx = Math.max(0, Math.min(mw2 - 1, (X + 0.5) * mw2 / newW - 0.5)), x0 = Math.floor(fx), x1 = Math.min(mw2 - 1, x0 + 1), tx = fx - x0;
        const m = (map[y0 * mw2 + x0] * (1 - tx) + map[y0 * mw2 + x1] * tx) * (1 - ty) + (map[y1 * mw2 + x0] * (1 - tx) + map[y1 * mw2 + x1] * tx) * ty;
        const s = Math.max(0, Math.min(w - 1, (m + 0.5) * sx - 0.5)), a = Math.floor(s), b = Math.min(w - 1, a + 1), t = s - a;
        const i = (Y * w + a) * 4, j = (Y * w + b) * 4, o = (Y * newW + X) * 4;
        out[o] = data[i] * (1 - t) + data[j] * t; out[o + 1] = data[i + 1] * (1 - t) + data[j + 1] * t;
        out[o + 2] = data[i + 2] * (1 - t) + data[j + 2] * t; out[o + 3] = data[i + 3] * (1 - t) + data[j + 3] * t;
      }
    }
    return out;
  }
  function transpose(data, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = (x * h + y) * 4; out[o] = data[i]; out[o + 1] = data[i + 1]; out[o + 2] = data[i + 2]; out[o + 3] = data[i + 3]; }
    return out;
  }
  const lumOf = (data, w, h) => { const L = new Float32Array(w * h); for (let i = 0; i < w * h; i++) L[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]; return L; };
  // protect from an RGBA picture's red channel (0..255)
  const protOf = (data, w, h) => { const P = new Float32Array(w * h); for (let i = 0; i < w * h; i++) P[i] = data[i * 4] / 255; return P; };
  // the whole Content-aware scale on a small copy: maps for the width (on small), then for the height (on the widened copy)
  // small { w, h, data }, prot: RGBA of the same size (red = protect) or null; returns { mapX, mapY, w2, h2, preview }
  function scalePlan(small, prot, newW, newH) {
    const { w, h, data } = small;
    const w2 = Math.max(1, Math.round(newW)), h2 = Math.max(1, Math.round(newH));
    const mapX = carve(lumOf(data, w, h), w, h, w2, prot ? protOf(prot, w, h) : null);
    const a = remapX(data, w, h, mapX, w, h, w2, w2), pa = prot ? remapX(prot, w, h, mapX, w, h, w2, w2) : null;
    const t = transpose(a, w2, h), pt = pa ? transpose(pa, w2, h) : null;
    const mapY = carve(lumOf(t, h, w2), h, w2, h2, pt ? protOf(pt, h, w2) : null);
    const preview = transpose(remapX(t, h, w2, mapY, h, w2, h2, h2), h2, w2);
    return { mapX, mapY, w: w, h: h, w2, h2, preview };
  }
  // the plan applied to the full picture (W x H) -> RGBA (W2 x H2)
  function scaleApply(data, W, H, plan, W2, H2) {
    const a = remapX(data, W, H, plan.mapX, plan.w, plan.h, plan.w2, W2);
    const t = transpose(a, W2, H);
    return transpose(remapX(t, H, W2, plan.mapY, plan.h, plan.w2, plan.h2, H2), H2, W2);
  }

  return { fill, heal, carve, remapX, transpose, scalePlan, scaleApply, thickness };
}
const TGRetouch = TGRetouchFactory();
if (typeof module !== 'undefined') module.exports = TGRetouch;
