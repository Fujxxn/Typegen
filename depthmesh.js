/* TGDepthMesh: a picture's depth map (depth.js: 0..1, 1 = nearest) made into a 3D model, a displaced grid (a heightfield)
   with UVs on the picture. The model is 1 tall and as wide as the picture, in the XY plane, its front towards +Z (Blender's
   axes: Z up inside Typegen), nearer parts higher in Z; its farthest kept point sits at z = 0. Options (DEF, clean):
   res cells along the long side, strength (depth range as a part of the height), smooth (blur radius in cells; it never
   mixes across a jump), cut (drop what is farther than this depth), a mask { w, h, data 0..1 } (keep where 0.5 or more; the
   edge follows the mask between the grid's points, marching triangles, so a cut-out's outline is smooth), tear (a jump in
   depth larger than this is made sharp and split: no stretched curtain between a subject and the wall behind it; the wall
   carries on one cell under the subject, so seen straight on there is no gap), back: 'open' (the front only), 'flat' (a
   closed model: a flat back at z = -base, side walls round every edge: printable; a jump stays a steep wall, as a split
   would cut the model in two) or 'mirror' (a full object, front and back welded along the outline at z = 0: the outline blown up
   like a balloon, each part by its own width: a limb comes out round, a wide part flatter unless the whole is compact (a
   helmet); body: 1 = that depth), with the depth map's own relief on it, whole, never capped (strength; the overall tilt of
   the map left out), or 'solid' (a hard-surface object, mirrored the same way but no balloon: a slab of half thickness body x
   0.06 with the depth map's whole shape on it, upright walls round the outline, its edge bevelled by bevel x 0.12 in steps
   facets: 1 a chamfer, more a round); within rim (a
   part of the height) of the outline the grid is drawn towards it, so the cells and the picture turn the edge evenly).
   Closed models have every edge on two faces. texel: the UVs of a cut edge go this far inwards (in picture heights), off
   the picture's half see-through outline.
   Writers: toOBJ (with UVs, Y up as OBJ files are; upright or lying), toSTL (binary, lying front up, Z up as slicers read it). No DOM. Test: node --test _test/depthmesh.test.js */
(function () {
'use strict';

const BACKS = ['open', 'flat', 'mirror', 'solid'];
const DEF = { res: 224, strength: 0.35, smooth: 1, cut: 0, tear: 0.12, back: 'open', base: 0.05, body: 1, rim: 0.14, bevel: 0.3, steps: 4, useMask: true };
const num = (v, d, lo, hi) => Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d;
function clean(o) {
  o = o && typeof o === 'object' ? o : {};
  return {
    res: Math.round(num(o.res, DEF.res, 16, 512)), strength: num(o.strength, DEF.strength, 0, 3), smooth: Math.round(num(o.smooth, DEF.smooth, 0, 8)),
    cut: num(o.cut, DEF.cut, 0, 1), tear: num(o.tear, DEF.tear, 0, 1), back: BACKS.includes(o.back) ? o.back : DEF.back,
    base: num(o.base, DEF.base, 0.001, 1), body: num(o.body, DEF.body, 0.02, 2), rim: num(o.rim, DEF.rim, 0, 1),
    bevel: num(o.bevel, DEF.bevel, 0, 1), steps: Math.round(num(o.steps, DEF.steps, 1, 12)),
    useMask: o.useMask === undefined ? DEF.useMask : !!o.useMask,
  };
}

// a { w, h, data } map read between its pixels; u, v in 0..1
function sampler(m) {
  const { w, h, data } = m;
  return (u, v) => {
    const x = Math.min(w - 1, Math.max(0, u * (w - 1))), y = Math.min(h - 1, Math.max(0, v * (h - 1)));
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
    const a = data[y0 * w + x0], b = data[y0 * w + x1], c = data[y1 * w + x0], d = data[y1 * w + x1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
}
// Where a map jumps: the depth within 2 cells spans more than jump, and not much less than within 4 cells (a jump levels
// off on both sides; a slope, such as a floor running towards the viewer, goes on). 1 per grid point.
function jumps(g, cols, rows, keep, jump) {
  const E = new Uint8Array(g.length);
  const span = (x, y, r) => {
    let lo = Infinity, hi = -Infinity;
    for (let b = Math.max(0, y - r); b <= Math.min(rows - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(cols - 1, x + r); a++) {
      const k = b * cols + a;
      if (keep[k]) { if (g[k] < lo) lo = g[k]; if (g[k] > hi) hi = g[k]; }
    }
    return [lo, hi];
  };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (!keep[i]) continue;
    const [lo, hi] = span(x, y, 2);
    if (hi - lo <= jump) continue;
    const [lo4, hi4] = span(x, y, 4);
    if (hi - lo > 0.72 * (hi4 - lo4)) E[i] = 1;
  }
  // (one cell round it too: the ends of a wide ramp)
  const out = E.slice();
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (E[y * cols + x])
    for (let b = Math.max(0, y - 1); b <= Math.min(rows - 1, y + 1); b++) for (let c = Math.max(0, x - 1); c <= Math.min(cols - 1, x + 1); c++) if (keep[b * cols + c]) out[b * cols + c] = 1;
  return out;
}
// A depth map's outlines are ramps a few cells wide: each point of a jump goes to the nearer or the farther side, whichever
// it is closer to, so the jump falls between two points.
function sharpen(g, cols, rows, keep, E) {
  const out = Float32Array.from(g);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (!E[i]) continue;
    let lo = Infinity, hi = -Infinity;
    for (let b = Math.max(0, y - 2); b <= Math.min(rows - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(cols - 1, x + 2); a++) {
      const k = b * cols + a;
      if (keep[k]) { if (g[k] < lo) lo = g[k]; if (g[k] > hi) hi = g[k]; }
    }
    out[i] = g[i] - lo < hi - g[i] ? lo : hi;
  }
  return out;
}
// the same without jumps: running sums, so a wide blur costs no more than a narrow one
function blurAll(g, cols, rows, r, keep) {
  let src = g;
  const line = (from, to, start, step, len) => {
    let s = 0, n = 0;
    for (let k = 0; k < Math.min(r, len); k++) { const i = start + k * step; if (keep[i]) { s += from[i]; n++; } }
    for (let k = 0; k < len; k++) {
      if (k + r < len) { const i = start + (k + r) * step; if (keep[i]) { s += from[i]; n++; } }
      if (k - r - 1 >= 0) { const i = start + (k - r - 1) * step; if (keep[i]) { s -= from[i]; n--; } }
      const i = start + k * step;
      to[i] = n && keep[i] ? s / n : from[i];
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Float64Array(src.length), out = new Float64Array(src.length);
    for (let y = 0; y < rows; y++) line(src, tmp, y * cols, 1, cols);
    for (let x = 0; x < cols; x++) line(tmp, out, x, cols, rows);
    src = out;
  }
  return Float32Array.from(src);
}
// box blur of radius r over a cols x rows grid, twice (close to a gaussian); held cells only mix with held cells, and (jump)
// only with those within half a jump of their own depth
function blur(g, cols, rows, r, keep, jump) {
  if (r < 1) return g;
  if (!(jump > 0)) return blurAll(g, cols, rows, r, keep);
  const near = jump / 2;
  let src = g;
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let s = 0, n = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(cols - 1, x + r); k++) { const i = y * cols + k; if (keep[i] && Math.abs(src[i] - src[y * cols + x]) <= near) { s += src[i]; n++; } }
      tmp[y * cols + x] = n ? s / n : src[y * cols + x];
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let s = 0, n = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(rows - 1, y + r); k++) { const i = k * cols + x; if (keep[i] && Math.abs(tmp[i] - tmp[y * cols + x]) <= near) { s += tmp[i]; n++; } }
      out[y * cols + x] = n ? s / n : tmp[y * cols + x];
    }
    src = out;
  }
  return src;
}

// A solid's walls need each point on the edge to be passed once: where kept triangles only touch at a corner (two edges
// start there), the triangles round that point are dropped, again until none is left. Changes tris in place.
function unbowtie(tris) {
  let N = 1;
  for (const k of tris) if (k >= N) N = k + 1;
  for (let round = 0; round < 64; round++) {
    const dir = new Set(), starts = new Map();
    for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) dir.add(tris[t + e] * N + tris[t + (e + 1) % 3]);
    for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
      const p = tris[t + e], q = tris[t + (e + 1) % 3];
      if (!dir.has(q * N + p)) starts.set(p, (starts.get(p) || 0) + 1);
    }
    const bad = new Set([...starts].filter(([, c]) => c > 1).map(([p]) => p));
    if (!bad.size) return;
    let w = 0;
    for (let t = 0; t < tris.length; t += 3) {
      if (bad.has(tris[t]) || bad.has(tris[t + 1]) || bad.has(tris[t + 2])) continue;
      tris[w++] = tris[t]; tris[w++] = tris[t + 1]; tris[w++] = tris[t + 2];
    }
    tris.length = w;
  }
}

// a large map averaged down to about w across first (each grid point then stands for its area, not one pixel of it)
const SHRUNK = new WeakMap();
function shrink(m, w) {
  const f = Math.floor(m.w / w);
  if (f < 2) return m;
  let kept = SHRUNK.get(m);                // (kept per map: a setting's drag asks for the same one again and again)
  if (!kept) SHRUNK.set(m, kept = new Map());
  if (!kept.has(f)) kept.set(f, shrinkBy(m, f));
  return kept.get(f);
}
function shrinkBy(m, f) {
  const W = Math.floor(m.w / f), H = Math.max(1, Math.floor(m.h / f)), out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += m.data[(y * f + j) * m.w + x * f + i];
    out[y * W + x] = s / (f * f);
  }
  return { w: W, h: H, data: out };
}

// how far each kept point is from the outline, in cells, and which way (towards it): the nearest point where an edge of the
// grid crosses the outline, handed on from neighbour to neighbour. -> { D, gx, gy }
function toOutline(f, keep, cols, rows) {
  const n = cols * rows, nx = new Float32Array(n).fill(1e9), ny = new Float32Array(n).fill(1e9), D = new Float32Array(n).fill(1e9);
  const take = (i, x, y, px, py) => { const d = Math.hypot(px - x, py - y); if (d < D[i]) { D[i] = d; nx[i] = px; ny[i] = py; } };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (!keep[i]) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const a = x + dx, b = y + dy;
      if (a < 0 || b < 0 || a >= cols || b >= rows) continue;
      const j = b * cols + a;
      if (!keep[j]) { const t = f[i] / (f[i] - f[j]); take(i, x, y, x + dx * t, y + dy * t); }
    }
  }
  const pass = (xs, xe, dx, ys, ye, dy) => {
    for (let y = ys; y !== ye; y += dy) for (let x = xs; x !== xe; x += dx) {
      const i = y * cols + x;
      if (!keep[i]) continue;
      for (let b = y - 1; b <= y + 1; b++) for (let a = x - 1; a <= x + 1; a++) { if (a < 0 || b < 0 || a >= cols || b >= rows) continue; const j = b * cols + a; if (D[j] < 1e8) take(i, x, y, nx[j], ny[j]); }
    }
  };
  for (let k = 0; k < 2; k++) { pass(0, cols, 1, 0, rows, 1); pass(cols - 1, -1, -1, rows - 1, -1, -1); pass(cols - 1, -1, -1, 0, rows, 1); pass(0, cols, 1, rows - 1, -1, -1); }
  for (let i = 0; i < n; i++) if (D[i] > 1e8) D[i] = 0;
  return { D, nx, ny };
}
// The half width, in cells, of the part each point belongs to: the largest circle that fits inside and holds the point (worked
// out on a small copy, evened out). top: the largest of all; compact: 0..1, how much of the whole that largest circle fills.
function partWidth(dist, keep, cols, rows) {
  const f = Math.max(1, Math.floor(Math.max(cols, rows) / 110)), c = Math.ceil(cols / f), r = Math.ceil(rows / f), D = new Float32Array(c * r), k2 = new Uint8Array(c * r), R = new Float32Array(c * r);
  for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) { const i = y * f * cols + x * f; D[y * c + x] = dist[i] / f; k2[y * c + x] = keep[i]; }
  let top = 0, area = 0;
  for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) {
    const i = y * c + x, v = D[i];
    if (!k2[i]) continue;
    area++;
    if (v > top) top = v;
    if (v < R[i]) continue;
    const m = Math.ceil(v);
    for (let b = Math.max(0, y - m); b <= Math.min(r - 1, y + m); b++) for (let a = Math.max(0, x - m); a <= Math.min(c - 1, x + m); a++) { const j = b * c + a; if (R[j] < v && k2[j] && (a - x) * (a - x) + (b - y) * (b - y) <= v * v) R[j] = v; }
  }
  for (let i = 0; i < R.length; i++) if (k2[i] && !R[i]) R[i] = 0.5;
  let soft = R;
  for (let k = 0; k < 2; k++) soft = blurAll(soft, c, r, Math.max(2, Math.round(Math.min(top * 0.32, r / 16))), k2);
  // (read between the small copy's kept points)
  const T = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (!keep[i]) continue;
    const fx = x / f, fy = y / f, x0 = Math.min(c - 1, Math.floor(fx)), y0 = Math.min(r - 1, Math.floor(fy));
    let s = 0, w = 0;
    for (const [a, b] of [[x0, y0], [x0 + 1, y0], [x0, y0 + 1], [x0 + 1, y0 + 1]]) {
      if (a >= c || b >= r || !k2[b * c + a]) continue;
      const q = Math.max(0.001, (1 - Math.abs(fx - a)) * (1 - Math.abs(fy - b)));
      s += soft[b * c + a] * q; w += q;
    }
    T[i] = w ? s / w * f : Math.max(0.5, dist[i]);
  }
  const fill = area ? Math.PI * top * top / area : 0, t = Math.max(0, Math.min(1, (fill - 0.4) / 0.3));
  return { T, top: Math.max(1, top * f), compact: t * t * (3 - 2 * t) };
}
// The outline blown up: phi with -laplace(phi) = 1 inside and 0 on the outline, whose sqrt(2 phi) is a half circle across a
// strip. Solved coarse to fine, over-relaxed; an outline between two points counts where it crosses. In cells.
function inflate(f, keep, cols, rows) {
  let guess = null;
  if (Math.min(cols, rows) > 24) {
    const c2 = Math.ceil(cols / 2), r2 = Math.ceil(rows / 2), f2 = new Float32Array(c2 * r2), k2 = new Uint8Array(c2 * r2);
    for (let y = 0; y < r2; y++) for (let x = 0; x < c2; x++) { const i = y * 2 * cols + x * 2; f2[y * c2 + x] = f[i]; k2[y * c2 + x] = keep[i]; }
    for (let x = 0; x < c2; x++) { k2[x] = 0; k2[(r2 - 1) * c2 + x] = 0; }
    for (let y = 0; y < r2; y++) { k2[y * c2] = 0; k2[y * c2 + c2 - 1] = 0; }
    for (let i = 0; i < f2.length; i++) if (!k2[i] && f2[i] >= 0) f2[i] = -0.5;
    guess = { p: inflate(f2, k2, c2, r2), c: c2, r: r2 };
  }
  const n = cols * rows, phi = new Float64Array(n), list = [], diag = [];
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    const i = y * cols + x;
    if (!keep[i]) continue;
    let w = 0;
    for (const j of [i - 1, i + 1, i - cols, i + cols]) w += keep[j] ? 1 : 1 / Math.max(0.08, f[i] / (f[i] - f[j]));
    list.push(i); diag.push(1 / w);
    if (guess) { const a = x / 2, b = y / 2, x0 = Math.min(guess.c - 1, Math.floor(a)), y0 = Math.min(guess.r - 1, Math.floor(b)), x1 = Math.min(guess.c - 1, x0 + 1), y1 = Math.min(guess.r - 1, y0 + 1), fx = a - x0, fy = b - y0, P = guess.p;
      phi[i] = 4 * ((P[y0 * guess.c + x0] * (1 - fx) + P[y0 * guess.c + x1] * fx) * (1 - fy) + (P[y1 * guess.c + x0] * (1 - fx) + P[y1 * guess.c + x1] * fx) * fy); }
  }
  const om = guess ? 1.7 : 1.5, rounds = guess ? 60 : 200;
  for (let k = 0; k < rounds; k++) for (let q = 0; q < list.length; q++) {
    const i = list[q];
    phi[i] += om * (((keep[i - 1] ? phi[i - 1] : 0) + (keep[i + 1] ? phi[i + 1] : 0) + (keep[i - cols] ? phi[i - cols] : 0) + (keep[i + cols] ? phi[i + cols] : 0) + 1) * diag[q] - phi[i]);
  }
  return phi;
}
// the depths near a cut edge are mixed with what was behind it: the outer 2 cells take the depth of the points further in
function firmEdge(d, D, cols, rows) {
  const out = Float32Array.from(d), known = new Uint8Array(d.length);
  for (let i = 0; i < d.length; i++) known[i] = D[i] > 2 ? 1 : 0;
  for (let round = 0; round < 4; round++) {
    const add = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (known[i] || !D[i]) continue;
      let s = 0, n = 0;
      for (let b = Math.max(0, y - 1); b <= Math.min(rows - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(cols - 1, x + 1); a++) if (known[b * cols + a]) { s += out[b * cols + a]; n++; }
      if (n) add.push([i, s / n]);
    }
    for (const [i, v] of add) { out[i] = v; known[i] = 1; }
  }
  return out;
}

// A mirrored object's front evened out without shrinking (Taubin: a step towards the neighbours, a slightly longer one back);
// the outline's points only along the outline, in its plane. The back follows.
function evenOut(pos, tris, remap, used, isRim, other) {
  const start = new Uint32Array(used + 1), rim = new Uint8Array(used);
  for (let r = 0; r < used; r++) rim[r] = isRim(r) ? 1 : 0;
  const pair = (p, q) => (rim[p] ? rim[q] : 1);      // (q moves p)
  const T = new Uint32Array(tris.length);
  for (let i = 0; i < tris.length; i++) T[i] = remap[tris[i]];
  const each = f => { for (let i = 0; i < T.length; i += 3) for (let e = 0; e < 3; e++) { const p = T[i + e], q = T[i + (e + 1) % 3]; if (pair(p, q)) f(p, q); if (pair(q, p)) f(q, p); } };
  each(p => start[p + 1]++);
  for (let r = 0; r < used; r++) start[r + 1] += start[r];
  const at = start.slice(), near = new Uint32Array(start[used]);
  each((p, q) => { near[at[p]++] = q; });
  let cur = pos.slice(0, used * 3), next = new Float32Array(used * 3);
  for (const step of [0.5, -0.53, 0.5, -0.53, 0.5, -0.53]) {
    for (let r = 0; r < used; r++) {
      const a = start[r], b = start[r + 1], m = b - a;
      for (let c = 0; c < 3; c++) { let t = 0; for (let k = a; k < b; k++) t += cur[near[k] * 3 + c]; next[r * 3 + c] = m ? cur[r * 3 + c] + (t / m - cur[r * 3 + c]) * step : cur[r * 3 + c]; }
      next[r * 3 + 2] = rim[r] ? 0 : Math.max(0, next[r * 3 + 2]);
    }
    [cur, next] = [next, cur];
  }
  for (let r = 0; r < used; r++) {
    for (let c = 0; c < 3; c++) pos[r * 3 + c] = cur[r * 3 + c];
    const q = other[r] * 3;
    if (other[r] !== r) { pos[q] = cur[r * 3]; pos[q + 1] = cur[r * 3 + 1]; pos[q + 2] = -cur[r * 3 + 2]; }
  }
}

// depth: { w, h, data }; opts: clean()'s plus aspect (picture width / height), mask and texel. -> { pos, idx, uv, cols, rows }
// (plain Float32Array / Uint32Array) or null when nothing is left
function build(depth, opts) {
  if (!depth || !depth.w || !depth.h || !depth.data) return null;
  const o = clean(opts), aspect = Number.isFinite(+(opts && opts.aspect)) && +opts.aspect > 0 ? +opts.aspect : depth.w / depth.h;
  const cols = aspect >= 1 ? o.res : Math.max(2, Math.round(o.res * aspect)), rows = aspect >= 1 ? Math.max(2, Math.round(o.res / aspect)) : o.res;
  const W = cols + 1, H = rows + 1, n = W * H, D = sampler(shrink(depth, W * 2)), mask = opts && opts.mask && o.useMask ? sampler(shrink(opts.mask, W * 2)) : null;
  // (solid: a hard-surface object, mirrored like 'mirror' but no balloon: a slab of even thickness with the depth map's whole
  // shape on it, upright walls round the outline and a bevel of `bevel` (a part of 0.12 picture heights) in `steps` facets)
  const closed = o.back !== 'open', solid = o.back === 'solid', mirror = o.back === 'mirror' || solid, texel = num(opts && opts.texel, 0, 0, 0.1);
  // f: how far a point is inside what is kept (0 and up: kept)
  const keep = new Uint8Array(n), f = new Float32Array(n);
  let d = new Float32Array(n);
  // (the mask over about a cell each way: a cut-out's edge is sharper than the grid, and only a ramp says where it crosses)
  const mk = (i, j) => mask(Math.max(0, Math.min(1, i / cols)), Math.max(0, Math.min(1, j / rows)));
  const M = new Float32Array(n);
  if (mask) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) M[j * W + i] = mk(i, j);
  const ramp = (i, j) => { let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += M[Math.max(0, Math.min(rows, j + b)) * W + Math.max(0, Math.min(cols, i + a))] * (2 - Math.abs(a)) * (2 - Math.abs(b)); return s / 16; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / cols, v = j / rows, k = j * W + i;
    d[k] = D(u, v);
    f[k] = Math.min(mask ? ramp(i, j) - 0.5 : 1, o.cut > 0 ? (d[k] - o.cut) * 8 : 1);
    keep[k] = f[k] >= 0 ? 1 : 0;
  }
  const E = o.tear > 0 && !mirror ? jumps(d, W, H, keep, o.tear) : null;
  if (E) for (let k = 0; k < 2; k++) d = sharpen(d, W, H, keep, E);
  if (mirror) for (let k = 0; k < n; k++) {          // (the object ends inside the picture, so it can close)
    const i = k % W, j = (k - i) / W;
    if (i && j && i < cols && j < rows) continue;
    if (keep[k]) { keep[k] = 0; f[k] = -0.5; }
  }
  const OL = mirror ? toOutline(f, keep, W, H) : null, dist = OL && OL.D;
  if (mirror) d = firmEdge(d, dist, W, H);
  d = blur(d, W, H, o.smooth, keep, mirror ? 0 : o.tear);
  // the points: the grid's, then those where an edge of the grid crosses the outline (with the depth of its kept end)
  const U = [], V = [], Z = Array.from(d), rim = new Set(), cross = new Map();
  for (let k = 0; k < n; k++) { U.push((k % W) / cols); V.push(Math.floor(k / W) / rows); }
  const edge = (p, q) => {                 // (p kept, q not)
    const key = p * n + q, was = cross.get(key);
    if (was !== undefined) return was;
    const t = Math.max(0.02, Math.min(0.98, f[p] / (f[p] - f[q])));
    U.push(U[p] + (U[q] - U[p]) * t); V.push(V[p] + (V[q] - V[p]) * t); Z.push(d[p]);
    const id = U.length - 1;
    cross.set(key, id); rim.add(id);
    return id;
  };
  // triangles: (a, c, e) and (a, e, b) per cell, a top left (counter-clockwise seen from +Z), cut along the outline
  const tris = [], split = !!E && !closed, under = new Map();
  const isE = (k, t) => (k < n ? E[k] : t.some(q => q < n && E[q]));
  // across a jump (open models) the near points are taken at the far depth: copies of them, one per point
  const below = (k, z) => {
    let id = under.get(k);
    if (id === undefined) { U.push(U[k]); V.push(V[k]); Z.push(z); id = U.length - 1; under.set(k, id); } else if (z < Z[id]) Z[id] = z;
    return id;
  };
  const add = (...t) => {
    const lo = Math.min(Z[t[0]], Z[t[1]], Z[t[2]]), hi = Math.max(Z[t[0]], Z[t[1]], Z[t[2]]);
    if (split && hi - lo > o.tear && t.some(k => isE(k, t))) for (const k of t) tris.push(Z[k] - lo > o.tear / 2 ? below(k, lo) : k);
    else tris.push(t[0], t[1], t[2]);
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * W + i, b = a + 1, c = a + W, e = c + 1;
    for (const t of [[a, c, e], [a, e, b]]) {
      const m = keep[t[0]] + keep[t[1]] + keep[t[2]];
      if (m === 3) add(...t);
      else if (m === 1) { const q = keep[t[0]] ? 0 : keep[t[1]] ? 1 : 2, A = t[q], B = t[(q + 1) % 3], C = t[(q + 2) % 3]; add(A, edge(A, B), edge(A, C)); }
      else if (m === 2) { const q = !keep[t[0]] ? 0 : !keep[t[1]] ? 1 : 2, C = t[q], A = t[(q + 1) % 3], B = t[(q + 2) % 3], x = edge(B, C), y = edge(A, C); add(A, B, x); add(A, x, y); }
    }
  }
  if (closed && (!mirror || solid)) unbowtie(tris);      // (cut by marching triangles, a mirrored one has no bowties; a solid's walls need none)
  if (!tris.length) return null;
  // only the points in use; the farthest is the floor
  const N = U.length, remap = new Int32Array(N).fill(-1), list = [];
  let floor = Infinity;
  for (const k of tris) if (remap[k] < 0) { remap[k] = list.length; list.push(k); floor = Math.min(floor, Z[k]); }
  // a mirrored object's heights (in picture heights) and where its points go, drawn towards the outline
  let height = null, rel = null, px = null, py = null, solidLo = 0, wallZ = 0;
  if (solid) {
    // the slab's half thickness T; the bevel's round corner Rz across and up (at most T), the upright wall under it
    height = new Float32Array(n); rel = new Float32Array(n); px = new Float32Array(n); py = new Float32Array(n);
    let lo = Infinity;
    for (let k = 0; k < n; k++) if (keep[k] && d[k] < lo) lo = d[k];
    const T = o.body * 0.06, R = o.bevel * 0.12, Rz = Math.min(R, T), dd = [], zz = [];
    for (let i = 0; i <= o.steps; i++) { const a = i / o.steps * Math.PI / 2; dd.push(1 - Math.cos(a)); zz.push(Math.sin(a)); }
    const prof = t => { if (t >= 1) return 1; let i = 0; while (i < o.steps - 1 && t > dd[i + 1]) i++; return zz[i] + (zz[i + 1] - zz[i]) * (t - dd[i]) / (dd[i + 1] - dd[i] || 1); };
    solidLo = lo; wallZ = T - Rz;
    for (let k = 0; k < n; k++) {
      if (!keep[k]) continue;
      height[k] = R > 0 ? wallZ + Rz * prof(dist[k] / rows / R) : T;
      rel[k] = (d[k] - lo) * o.strength;          // (the whole relief, as Open has it: nothing capped)
    }
  } else if (mirror) {
    const phi = inflate(f, keep, W, H), S = Math.max(1, o.rim * rows), low = blur(d, W, H, Math.max(2, Math.round(rows * 0.1)), keep, 0);
    height = new Float32Array(n); rel = new Float32Array(n); px = new Float32Array(n); py = new Float32Array(n);
    // T: the half width of the part a point belongs to; a narrow part is as deep as wide, the widest ones flatter (a torso, a
    // sleeve against a chest), unless the whole is compact (a helmet, a ball)
    const { T, top, compact } = partWidth(dist, keep, W, H);
    // (always more for a wider part, or a waist would be thinner than the thighs below it)
    const deep = t => { const x = t / top, flat = Math.pow(1 + (x / 0.65) ** 3, -1 / 3); return flat + (1.12 - flat) * compact; };
    const fine = blur(d, W, H, Math.max(1, Math.round(rows * 0.025)), keep, 0);
    const soft = blur(dist, W, H, 1, keep, 0);
    for (let k = 0; k < n; k++) {
      if (!keep[k]) continue;
      const i = k % W, j = (k - i) / W, half = Math.max(0.5, T[k]), t = Math.min(1, dist[k] / Math.max(1, Math.min(S, 0.5 * half))), q = Math.pow(t * (2 - t), 1.5);
      // (the balloon against the part's own width, never more than it; a little blunter than a circle: ends and edges stay full)
      const b = Math.sqrt(2 * Math.max(0, phi[k]) * q) / half, full = o.body * deep(half) * half * Math.pow(b / Math.pow(1 + b * b * b * b, 0.25), 0.78) * 1.06 / rows;
      // (the balloon alone; the depth map's relief is added in full after the balloon is evened out, so no detail is smoothed
      // or capped: fine shapes (a nose, a pocket) and broad ones, faded only at the outline itself)
      height[k] = full;
      rel[k] = ((d[k] - fine[k]) * 1.3 + (fine[k] - low[k])) * o.strength * q;
      // towards its nearest outline point; on a ridge (two outlines as near as each other: the distance's slope there is
      // less than 1) it stays, so the two sides part evenly
      const at = (a, b) => (keep[b * W + a] ? soft[b * W + a] : 0), slope = Math.min(1, Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / 2);
      const stay = dist[k] < 2.5 ? 1 : slope * slope * (3 - 2 * slope);
      px[k] = (OL.nx[k] - i) * (1 - q) * stay / cols; py[k] = (OL.ny[k] - j) * (1 - q) * stay / rows;
    }
  }
  const inset = new Map();                 // cut edge point -> the kept point it came from
  for (const [key, id] of cross) inset.set(id, Math.floor(key / n));
  // the back's points: one for each front one, but the outline's are the front's own (mirrored: welded)
  const used = list.length, other = new Int32Array(used);
  let vc = used;
  list.forEach((k, r) => { other[r] = !closed ? r : mirror && !solid && rim.has(k) ? r : vc++; });
  const pos = new Float32Array(vc * 3), uv = new Float32Array(vc * 2);
  const back = new Map([...under].map(([k, id]) => [id, k]));
  list.forEach((k, r) => {
    let x = (U[k] - 0.5) * aspect, y = 0.5 - V[k], z = (Z[k] - floor) * o.strength;
    if (solid) z = rim.has(k) ? wallZ + Math.max(0, Z[k] - solidLo) * o.strength : height[k] + rel[k];
    else if (mirror) { z = rim.has(k) ? 0 : height[k]; if (k < n) { x += px[k] * aspect; y -= py[k]; } }
    let u = U[k], v = V[k];
    const p = inset.get(back.has(k) ? back.get(k) : k);
    if (p !== undefined && texel) { const dx = (U[p] - u) * aspect, dy = V[p] - v, s = Math.min(1, texel / (Math.hypot(dx, dy) || 1)); u += (U[p] - u) * s; v += (V[p] - v) * s; }
    pos.set([x, y, z], r * 3); uv.set([u, 1 - v], r * 2);
    if (other[r] !== r) { pos.set([x, y, mirror ? -z : -o.base], other[r] * 3); uv.set([u, 1 - v], other[r] * 2); }
  });
  if (mirror && !solid) {
    evenOut(pos, tris, remap, list.length, r => rim.has(list[r]), other);
    list.forEach((k, r) => {                 // (then the relief, whole; never through to the back)
      if (k >= n || rim.has(k)) return;
      const z0 = pos[r * 3 + 2], z = Math.max(z0 * 0.05, z0 + rel[k]);
      pos[r * 3 + 2] = z;
      if (other[r] !== r) pos[other[r] * 3 + 2] = -z;
    });
  }
  if (mirror) {                            // (it turns about its own middle)
    const mid = a => { let lo = Infinity, hi = -Infinity; for (let i = a; i < pos.length; i += 3) { if (pos[i] < lo) lo = pos[i]; if (pos[i] > hi) hi = pos[i]; } return (lo + hi) / 2; }, cx = mid(0), cy = mid(1);
    for (let i = 0; i < pos.length; i += 3) { pos[i] -= cx; pos[i + 1] -= cy; }
  }
  const idx = [];
  for (const k of tris) idx.push(remap[k]);
  if (closed) {
    // the back: each front triangle again, turned round; the walls: one quad on each edge only one triangle has
    const F = idx.length, edges = new Map(), tri = (a, b, c) => { if (a !== b && b !== c && c !== a) idx.push(a, b, c); };
    for (let t = 0; t < F; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      idx.push(other[a], other[c], other[b]);
      if (!mirror || solid) for (const [p, q] of [[a, b], [b, c], [c, a]]) edges.set(p * vc + q, [p, q]);
    }
    for (const [, [p, q]] of edges) if (!edges.has(q * vc + p)) { tri(q, p, other[p]); tri(q, other[p], other[q]); }
  }
  return { pos, idx: Uint32Array.from(idx), uv, cols, rows };
}

/* ---------------- files ---------------- */
const yUp = (P, i) => [P[i], P[i + 2], -P[i + 1]];      // (Z up inside, Y up in files: Blender's own conversion)
function toOBJ(m, opts) {
  opts = opts || {};
  const L = ['# Typegen depth model', ...(opts.mtl ? ['mtllib ' + opts.mtl] : []), 'o ' + (opts.name || 'DepthModel')];
  const f = v => +v.toFixed(5);
  // (upright: the model stood up facing the viewer, its own x y z then being the file's Y-up axes; else lying, front up)
  for (let i = 0; i < m.pos.length; i += 3) L.push('v ' + (opts.upright ? [m.pos[i], m.pos[i + 1], m.pos[i + 2]] : yUp(m.pos, i)).map(f).join(' '));
  if (m.uv) for (let i = 0; i < m.uv.length; i += 2) L.push('vt ' + f(m.uv[i]) + ' ' + f(m.uv[i + 1]));
  if (opts.material) L.push('usemtl ' + opts.material);
  for (let t = 0; t < m.idx.length; t += 3) {
    const c = [m.idx[t] + 1, m.idx[t + 1] + 1, m.idx[t + 2] + 1];
    L.push('f ' + (m.uv ? c.map(k => k + '/' + k) : c).join(' '));
  }
  return L.join('\n') + '\n';
}
// binary STL lying on its back, front up, Z up as slicers read it; opts.scale: units per model height (100: 100 mm tall)
function toSTL(m, opts) {
  const T = m.idx.length / 3, out = new ArrayBuffer(84 + T * 50), dv = new DataView(out), s = (opts && opts.scale) || 1;
  const head = 'Typegen depth model';
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, T, true);
  for (let t = 0; t < T; t++) {
    const P = m.pos, at3 = k => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]], a = at3(m.idx[t * 3]), b = at3(m.idx[t * 3 + 1]), c = at3(m.idx[t * 3 + 2]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...nn) || 1;
    let at = 84 + t * 50;
    for (const x of [...nn.map(q => q / l), ...a.map(q => q * s), ...b.map(q => q * s), ...c.map(q => q * s)]) { dv.setFloat32(at, x, true); at += 4; }
  }
  return out;
}
// how solid a mesh is: edges shared by other than two faces, and its signed volume (positive: faces point outwards)
function check(m) {
  const E = new Map();
  let vol = 0;
  for (let t = 0; t < m.idx.length; t += 3) {
    const k = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    for (let e = 0; e < 3; e++) { const p = k[e], q = k[(e + 1) % 3], key = Math.min(p, q) + ',' + Math.max(p, q); E.set(key, (E.get(key) || 0) + 1); }
    const P = m.pos, a = k[0] * 3, b = k[1] * 3, c = k[2] * 3;
    vol += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
  }
  let open = 0;
  for (const c of E.values()) if (c !== 2) open++;
  return { verts: m.pos.length / 3, tris: m.idx.length / 3, open, volume: vol };
}

const TGDepthMesh = { DEF, clean, build, toOBJ, toSTL, check };
if (typeof module !== 'undefined') module.exports = TGDepthMesh; else window.TGDepthMesh = TGDepthMesh;
})();
