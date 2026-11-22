/* Typegen vision maths (TGVisionMath): pure pixel maths for the picture features, no DOM, no model.
   - masks { w, h, data: Uint8ClampedArray } (0..255): combine, grow / shrink, feather, fill holes, invert, bounds
   - normals from a depth map { w, h, data: Float32Array } (1 = nearest): which way each pixel faces
   - light: Lambert shading, and the light that best explains a photo's brightness on those normals
   - flat surfaces: a plane fitted in the depth map round a click, and the four corners of a rectangle lying on it
   Coordinates: x right, y down, z towards the viewer; u, v are 0..1 across the picture's width and height.
   Loads in Node too: _test/vision-math.test.js.
*/
(function () {
'use strict';

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

/* ---------------- masks ---------------- */
// bilinear resize of a mask
function resizeMask(m, w, h) {
  if (m.w === w && m.h === h) return m;
  const out = new Uint8ClampedArray(w * h), sx = m.w / w, sy = m.h / h;
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(m.h - 1, (y + 0.5) * sy - 0.5)), y0 = Math.floor(fy), y1 = Math.min(m.h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(m.w - 1, (x + 0.5) * sx - 0.5)), x0 = Math.floor(fx), x1 = Math.min(m.w - 1, x0 + 1), tx = fx - x0;
      const a = m.data[y0 * m.w + x0] + (m.data[y0 * m.w + x1] - m.data[y0 * m.w + x0]) * tx;
      const b = m.data[y1 * m.w + x0] + (m.data[y1 * m.w + x1] - m.data[y1 * m.w + x0]) * tx;
      out[y * w + x] = a + (b - a) * ty;
    }
  }
  return { w, h, data: out };
}
// b onto a (b resized to a's size): add = the larger, subtract = a without b, intersect = the smaller
function combine(a, b, op = 'add') {
  b = resizeMask(b, a.w, a.h);
  const out = new Uint8ClampedArray(a.w * a.h);
  for (let i = 0; i < out.length; i++) {
    const p = a.data[i], q = b.data[i];
    out[i] = op === 'subtract' ? p * (255 - q) / 255 : op === 'intersect' ? Math.min(p, q) : Math.max(p, q);
  }
  return { w: a.w, h: a.h, data: out };
}
// exact squared distance to the nearest "on" pixel (Felzenszwalb & Huttenlocher), on = pick(i)
function distance2(w, h, pick) {
  const INF = 1e20, f = new Float64Array(Math.max(w, h)), d = new Float64Array(Math.max(w, h)), v = new Int32Array(Math.max(w, h)), z = new Float64Array(Math.max(w, h) + 1);
  const out = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = pick(i) ? 0 : INF;
  const pass = n => {                    // 1-D transform of f[0..n) into d
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  };
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = out[y * w + x]; pass(h); for (let y = 0; y < h; y++) out[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = out[y * w + x]; pass(w); for (let x = 0; x < w; x++) out[y * w + x] = d[x]; }
  return out;
}
// grow by px pixels (by true distance); a negative px shrinks. The result is hard (0 / 255).
function grow(m, px) {
  const out = new Uint8ClampedArray(m.w * m.h);
  if (!px) { for (let i = 0; i < out.length; i++) out[i] = m.data[i] >= 128 ? 255 : 0; return { w: m.w, h: m.h, data: out }; }
  if (px > 0) {
    const d = distance2(m.w, m.h, i => m.data[i] >= 128), r = px * px;
    for (let i = 0; i < out.length; i++) out[i] = d[i] <= r ? 255 : 0;
  } else {
    const d = distance2(m.w, m.h, i => m.data[i] < 128), r = px * px;
    for (let i = 0; i < out.length; i++) out[i] = d[i] > r ? 255 : 0;
  }
  return { w: m.w, h: m.h, data: out };
}
// a soft edge about px wide: three box blurs (close to a gaussian), edges clamped
function feather(m, px) {
  if (!(px > 0)) return m;
  const { w, h } = m, r = Math.max(1, Math.ceil(px * 0.6));
  let a = Float32Array.from(m.data), b = new Float32Array(w * h);
  const box = (src, dst, n, stride, count, step) => {
    for (let line = 0; line < count; line++) {
      const base = line * step;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += src[base + Math.min(n - 1, Math.max(0, k)) * stride];
      for (let i = 0; i < n; i++) {
        dst[base + i * stride] = sum / (2 * r + 1);
        sum += src[base + Math.min(n - 1, i + r + 1) * stride] - src[base + Math.max(0, i - r) * stride];
      }
    }
  };
  for (let pass = 0; pass < 3; pass++) {
    box(a, b, w, 1, h, w); [a, b] = [b, a];
    box(a, b, h, w, w, 1); [a, b] = [b, a];
  }
  return { w, h, data: Uint8ClampedArray.from(a) };
}
// holes (off areas that do not reach the edge) filled in
function fillHoles(m) {
  const { w, h } = m, out = Uint8ClampedArray.from(m.data), seen = new Uint8Array(w * h), stack = [];
  const push = i => { if (!seen[i] && m.data[i] < 128) { seen[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i - x) / w;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w);
  }
  for (let i = 0; i < out.length; i++) if (!seen[i] && out[i] < 128) out[i] = 255;
  return { w, h, data: out };
}
function invert(m) { const out = new Uint8ClampedArray(m.data.length); for (let i = 0; i < out.length; i++) out[i] = 255 - m.data[i]; return { w: m.w, h: m.h, data: out }; }
// the box round every pixel at least half on, or null when there is none
function bbox(m) {
  let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.data[y * m.w + x] >= 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/* ---------------- normals ---------------- */
// Which way each pixel faces: the depth map read as a height field z = strength · depth, in units of the picture's
// width (both axes, so it is not stretched), normal = (−dz/dx, −dz/dy, 1) made unit length. Depth is relative, so
// strength says how deep the scene is. A light 3×3 smoothing first keeps the model's grain out of the light.
function normals(dm, strength = 4) {
  const { w, h } = dm, s = new Float32Array(w * h), out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const xx = x + i, yy = y + j;
      if (xx >= 0 && xx < w && yy >= 0 && yy < h) { sum += dm.data[yy * w + xx]; n++; }
    }
    s[y * w + x] = sum / n;
  }
  const k = strength * (w - 1) / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xl = Math.max(0, x - 1), xr = Math.min(w - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(h - 1, y + 1);
    const gx = (s[y * w + xr] - s[y * w + xl]) * k * 2 / Math.max(1, xr - xl);
    const gy = (s[yd * w + x] - s[yu * w + x]) * k * 2 / Math.max(1, yd - yu);
    const len = Math.hypot(gx, gy, 1), o = (y * w + x) * 3;
    out[o] = -gx / len; out[o + 1] = -gy / len; out[o + 2] = 1 / len;
  }
  return { w, h, data: out };
}

/* ---------------- light ---------------- */
// the direction towards a light: angle in the picture's plane (0 = from the right, y down), height above that plane
function lightDir(angle, height) { return { x: Math.cos(height) * Math.cos(angle), y: Math.cos(height) * Math.sin(angle), z: Math.sin(height) }; }
function shadeLambert(n, L, ambient = 0) {
  const out = new Float32Array(n.w * n.h);
  for (let i = 0; i < out.length; i++) { const d = n.data[i * 3] * L.x + n.data[i * 3 + 1] * L.y + n.data[i * 3 + 2] * L.z; out[i] = ambient + (d > 0 ? d : 0); }
  return out;
}
// solve a small linear system (Gaussian elimination with pivoting); null when singular
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// The light that best explains the photo's brightness: lum ≈ ambient + n · (k·L), fitted by least squares over pixels
// that are neither black nor blown out, then again over only the pixels that face the found light (the dark side is
// just ambient). fit is R² of the last pass.
function estimateLight(n, lum, mask) {
  const N = n.w * n.h;
  let use = new Uint8Array(N);
  for (let i = 0; i < N; i++) use[i] = lum[i] > 0.05 && lum[i] < 0.95 && (!mask || mask.data[i] >= 128) ? 1 : 0;
  let best = null;
  for (let pass = 0; pass < 4; pass++) {
    const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0];
    let cnt = 0;
    for (let i = 0; i < N; i++) {
      if (!use[i]) continue;
      const f = [1, n.data[i * 3], n.data[i * 3 + 1], n.data[i * 3 + 2]];
      for (let r = 0; r < 4; r++) { b[r] += f[r] * lum[i]; for (let c = 0; c < 4; c++) A[r][c] += f[r] * f[c]; }
      cnt++;
    }
    if (cnt < 8) break;
    const x = solve(A, b);
    if (!x) break;
    const k = Math.hypot(x[1], x[2], x[3]) || 1, L = { x: x[1] / k, y: x[2] / k, z: x[3] / k };
    let ss = 0, st = 0, mean = 0, m = 0;
    for (let i = 0; i < N; i++) if (use[i]) { mean += lum[i]; m++; }
    mean /= m;
    for (let i = 0; i < N; i++) if (use[i]) { const p = x[0] + x[1] * n.data[i * 3] + x[2] * n.data[i * 3 + 1] + x[3] * n.data[i * 3 + 2]; ss += (lum[i] - p) ** 2; st += (lum[i] - mean) ** 2; }
    best = { angle: Math.atan2(L.y, L.x), height: Math.asin(Math.max(-1, Math.min(1, L.z))), ambient: x[0], fit: st > 0 ? Math.max(0, 1 - ss / st) : 0 };
    const next = new Uint8Array(N);
    for (let i = 0; i < N; i++) next[i] = use[i] && n.data[i * 3] * L.x + n.data[i * 3 + 1] * L.y + n.data[i * 3 + 2] * L.z > 0.02 ? 1 : 0;
    use = next;
  }
  return best || { angle: -Math.PI / 4, height: Math.PI / 4, ambient: 0.3, fit: 0 };
}

/* ---------------- flat surfaces ---------------- */
// Depth Anything gives relative inverse depth (disparity). A flat surface is a plane in 3-D, and 1/Z of a plane is
// affine in the image, so in disparity a flat surface is d = a·u + b·v + c. Fit that round the click: RANSAC on a window
// (robust to a pole or a person in front), least squares on the inliers, then the connected region that fits.
// confidence = the share of the window that fits; a curved thing fits only a small part of it.
// The tolerance steps up (0.006, 0.01, 0.015, 0.02) until most of the window fits, unless opts.threshold says: a photo's
// depth is grainy, so a real wall needs a looser fit than a drawn one. A loose fit could make a gentle curve look flat, so
// the fit is then checked against a curved surface (a quadratic through the same points): grain fits both alike, a dome
// fits the curve far better, and then it is not called flat.
function fitPlane(dm, u, v, opts = {}) {
  const { w, h } = dm, half = opts.window ?? 0.15;
  if (w < 2 || h < 2) return null;       // (a line of pixels has no surface)
  const cx = Math.round(clamp01(u) * (w - 1)), cy = Math.round(clamp01(v) * (h - 1));
  const rx = Math.max(2, Math.round(half * (w - 1))), ry = Math.max(2, Math.round(half * (h - 1)));
  const pts = [];
  for (let y = Math.max(0, cy - ry); y <= Math.min(h - 1, cy + ry); y++) for (let x = Math.max(0, cx - rx); x <= Math.min(w - 1, cx + rx); x++) pts.push([x / (w - 1), y / (h - 1), dm.data[y * w + x]]);
  if (pts.length < 9) return null;
  const fit3 = (p, q, r) => solve([[p[0], p[1], 1], [q[0], q[1], 1], [r[0], r[1], 1]], [p[2], q[2], r[2]]);
  const res = (s, p) => Math.abs(s[0] * p[0] + s[1] * p[1] + s[2] - p[2]);
  // RANSAC at one tolerance, then least squares on its inliers
  const fitAt = thr => {
    let seed = 12345; const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
    let best = null, bestN = -1;
    for (let t = 0; t < (opts.tries ?? 200); t++) {
      const s = fit3(pts[rnd(pts.length)], pts[rnd(pts.length)], pts[rnd(pts.length)]);
      if (!s) continue;
      let n = 0;
      for (const p of pts) if (res(s, p) < thr) n++;
      if (n > bestN) { bestN = n; best = s; }
    }
    if (!best) return null;
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0], inliers = [];
    for (const p of pts) {
      if (res(best, p) >= thr) continue;
      const f = [p[0], p[1], 1];
      for (let r = 0; r < 3; r++) { b[r] += f[r] * p[2]; for (let c = 0; c < 3; c++) A[r][c] += f[r] * f[c]; }
      inliers.push(p);
    }
    return { s: (inliers.length >= 3 && solve(A, b)) || best, inliers, thr };
  };
  const steps = opts.threshold !== undefined ? [opts.threshold] : [0.006, 0.01, 0.015, 0.02];
  let fit = null;
  for (const thr of steps) { fit = fitAt(thr) || fit; if (fit && fit.inliers.length >= 0.7 * pts.length) break; }
  if (!fit) return null;
  const [pa, pb, pc] = fit.s, thr = fit.thr, grow = opts.region ?? thr * 2;
  let confidence = fit.inliers.length / pts.length;
  if (opts.threshold === undefined && fit.inliers.length >= 12) {
    // curved or flat: the plane's misfit over its inliers against a quadratic's
    const Q = Array.from({ length: 6 }, () => new Array(6).fill(0)), qb = new Array(6).fill(0);
    let sp = 0;
    for (const p of fit.inliers) {
      const f = [p[0] * p[0], p[0] * p[1], p[1] * p[1], p[0], p[1], 1];
      for (let r = 0; r < 6; r++) { qb[r] += f[r] * p[2]; for (let c = 0; c < 6; c++) Q[r][c] += f[r] * f[c]; }
      sp += (pa * p[0] + pb * p[1] + pc - p[2]) ** 2;
    }
    const q = solve(Q, qb);
    if (q) {
      let sq = 0;
      for (const p of fit.inliers) sq += (q[0] * p[0] * p[0] + q[1] * p[0] * p[1] + q[2] * p[1] * p[1] + q[3] * p[0] + q[4] * p[1] + q[5] - p[2]) ** 2;
      const rp = Math.sqrt(sp / fit.inliers.length), rq = Math.sqrt(sq / fit.inliers.length);
      if (rp > 1.6 * rq + 1e-4) confidence *= 0.3;
    }
  }
  // the region that fits, grown from the click (or from the nearest point that fits, when the click itself is off it)
  const region = new Uint8ClampedArray(w * h);
  const fits = i => { const x = i % w, y = (i - x) / w; return Math.abs(pa * x / (w - 1) + pb * y / (h - 1) + pc - dm.data[i]) < grow; };
  let start = cy * w + cx;
  if (!fits(start)) {
    let bestD = Infinity;
    for (const p of fit.inliers) { const x = Math.round(p[0] * (w - 1)), y = Math.round(p[1] * (h - 1)), d = (x - cx) ** 2 + (y - cy) ** 2; if (d < bestD) { bestD = d; start = y * w + x; } }
    if (!fits(start)) return { a: pa, b: pb, c: pc, region: { w, h, data: region }, confidence: 0 };
  }
  const stack = [start];
  region[start] = 255;
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i - x) / w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !region[j] && fits(j)) { region[j] = 255; stack.push(j); }
  }
  return { a: pa, b: pb, c: pc, region: { w, h, data: region }, confidence };
}
const planeDepthAt = (p, u, v) => p.a * u + p.b * v + p.c;

// The four corners (TL, TR, BR, BL, in u, v) of a w × h rectangle lying on the plane, centred on (cx, cy), upright on the
// plane (its up is the way that goes up the picture). Sizes are in picture widths at the centre point. Camera model:
// image point X = u − ½, Y = (v − ½)·aspect (aspect = picture height / width), focal length `focal` in picture widths; a
// pixel's 3-D point is P = (X/f, Y/f, 1) / d(u, v) (disparity d ∝ 1/Z; the plane is then n·P = 1 with
// n = (α·f, β·f, γ), where d = α·X + β·Y + γ). null when the centre is at or behind the plane's horizon.
function planeQuad(p, cx, cy, w, h, focal = 1, aspect = 1) {
  const f = focal, alpha = p.a, beta = p.b / aspect, gamma = p.c + 0.5 * p.a + 0.5 * p.b;
  const disp = (X, Y) => alpha * X + beta * Y + gamma;
  const back = (u, v) => { const X = u - 0.5, Y = (v - 0.5) * aspect, d = disp(X, Y); return d > 1e-9 ? [X / f / d, Y / f / d, 1 / d] : null; };
  const C = back(cx, cy);
  if (!C) return null;
  const nn = [alpha * f, beta * f, gamma], nl = Math.hypot(...nn), n = nn.map(x => x / nl);
  const eps = 0.01, P2 = back(cx, cy - eps);
  let up = P2 ? [P2[0] - C[0], P2[1] - C[1], P2[2] - C[2]] : [0, -1, 0];
  const ul = Math.hypot(...up) || 1; up = up.map(x => x / ul);
  let right = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
  const rl = Math.hypot(...right) || 1; right = right.map(x => x / rl);
  const probe = [C[0] + right[0] * 1e-3, C[1] + right[1] * 1e-3, C[2] + right[2] * 1e-3];
  if (probe[0] / probe[2] < C[0] / C[2]) right = right.map(x => -x);          // (right goes right in the picture)
  const s = C[2] / f, W = w * s / 2, H = h * s / 2;                           // (sizes at the centre's distance)
  const at = (kr, ku) => {
    const P = [C[0] + right[0] * kr + up[0] * ku, C[1] + right[1] * kr + up[1] * ku, C[2] + right[2] * kr + up[2] * ku];
    return P[2] > C[2] * 0.02 ? [f * P[0] / P[2] + 0.5, f * P[1] / P[2] / aspect + 0.5] : null;      // (a corner at or past the horizon)
  };
  const q = [at(-W, H), at(W, H), at(W, -H), at(-W, -H)];
  return q.every(Boolean) ? q : null;
}

const TGVisionMath = { resizeMask, combine, grow, feather, fillHoles, invert, bbox, normals, lightDir, shadeLambert, estimateLight, fitPlane, planeDepthAt, planeQuad, solve };
if (typeof module !== 'undefined') module.exports = TGVisionMath; else window.TGVisionMath = TGVisionMath;
})();
