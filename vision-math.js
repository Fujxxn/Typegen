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

/* ---------------- relight ---------------- */
// A photo lit again from its depth map.
// The shape. A depth model's map is disparity (1 / distance) stretched to 0..1, with a fine grain. Read straight as a
// surface, every grain faces its own way and the light turns into noise, so the map is first smoothed where it is flat
// and kept sharp where it jumps (a self-guided filter: an object's edge is a big step, the grain a small one). In a
// perspective picture a surface's slope is the focal length times the gradient of ln(disparity), so the height that is
// lit is ln(map + c), not the map: the same step in the map is more relief far away than close by (c: RELIGHT_FAR).
// A step between two things (an object in front of a wall) is not a surface: normals are taken from the flatter side of
// every pixel, so neither the wall nor the object is tilted towards the other, and the contact shadow counts only what
// stands a little above a pixel (a crease, a thing resting on the floor), not something far in front of it.
// The light. Form is lit from a version smoothed inside each surface, with a chosen share of the finer one (detail);
// shadows are cast across the height field towards the light (traced exactly at their edges, soft only as far as
// asked); the light's colour tints what it lights, not the ambient light in the shadows; and the result is measured
// against a fixed exposure (a wall facing the camera under the light at 50°), so lowering or raising the light dims or
// brightens the surfaces that face the camera as it would.
// The photo's own light. Its brightness is fitted against its surfaces' directions (which side the light was on); that
// trend can be divided out before the new light goes on (delight), so the old lit side does not stay the bright one.
// Shadows the photo already has, and its highlights, stay: nothing here can tell them from paint.
// The result is a factor per pixel and channel in linear light, handed back already in sRGB (factor ^ 1/2.2), so a
// canvas multiply of the photo by it is the right physical change of light.

// box mean, separable running sums, edges clamped; r in pixels
function boxBlur(src, w, h, r) {
  r = Math.max(0, Math.round(r));
  if (!r) return Float32Array.from(src);
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[o + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = s / n;
      s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += tmp[Math.min(h - 1, Math.max(0, i)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}
// the guided filter (He, Sun, Tang) with the map as its own guide: flat where the map varies less than √eps inside
// the window, unchanged across bigger steps
function selfGuided(p, w, h, r, eps) {
  const pp = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) pp[i] = p[i] * p[i];
  const m = boxBlur(p, w, h, r), m2 = boxBlur(pp, w, h, r), a = new Float32Array(p.length), b = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) { const v = Math.max(0, m2[i] - m[i] * m[i]); a[i] = v / (v + eps); b[i] = m[i] - a[i] * m[i]; }
  const ma = boxBlur(a, w, h, r), mb = boxBlur(b, w, h, r), out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) out[i] = ma[i] * p[i] + mb[i];
  return out;
}
// the farthest thing in a picture is taken to be this many times as far as the nearest (the map does not say: it is
// stretched to 0..1). 1 / (map + c) is then the distance, c = 1 / (RELIGHT_FAR - 1)
const RELIGHT_FAR = 3;
// the cleaned map as the height to light: (1 + c) · ln(map + c), 1 at the nearest thing. A step of the map on the
// nearest things is the same step of height, so relief means there what it always did (the subject keeps its light);
// farther away the same step is more height, up to RELIGHT_FAR times at the farthest
function relightHeight(m, w, h) {
  const c = 1 / (RELIGHT_FAR - 1), N = w * h, out = new Float32Array(N), top = Math.log(1 + c), k = 1 + c;
  for (let i = 0; i < N; i++) out[i] = 1 + k * (Math.log(Math.max(0, m[i]) + c) - top);
  return out;
}
// A height map smoothed inside its surfaces, never across a step between two things (a bilateral grid): the pixels are
// sorted into height bands bw apart (each shared between the two nearest), every band is blurred by itself over about r
// pixels on a coarse grid, and each pixel takes the mean of its own band around it. The grain of a depth model goes; a
// thin thing keeps its height, and a wall is not pulled towards the thing in front of it (a guided filter leaves a
// slope of a few thousandths there, which the light then shows as a band beside every edge).
// contact (asked for with wantContact): how far a pixel sits below what is a little above it nearby, 0 in the open. A
// band's pull depends on how far above the pixel it stands: about the difference up to ~0.1 of height, nothing from
// 0.4 on (a wall is not darkened by a thing standing far in front of it). On a slope the two sides cancel.
function bandSmooth(v, w, h, bw, r, wantContact) {
  const N = w * h, big = Math.max(w, h), q = big > 1000 ? 4 : big > 400 ? 2 : 1, gw = Math.ceil(w / q), gh = Math.ceil(h / q), G = gw * gh;
  const mean = new Float32Array(N), contact = wantContact ? new Float32Array(N) : null;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < N; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
  if (!(hi - lo > 1e-6)) { mean.set(v); return { mean, contact }; }
  const K = Math.max(2, Math.min(48, Math.ceil((hi - lo) / bw) + 1)), step = (hi - lo) / (K - 1), rg = Math.max(1, Math.round(r / q)), R = 0.15;
  // every pixel's band and its share of the next one up; the pixels in band order; each grid cell's own mean
  const band = new Uint8Array(N), frac = new Float32Array(N), start = new Int32Array(K + 1), order = new Int32Array(N), cs = new Float32Array(G), cn = new Float32Array(G);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, f = (v[i] - lo) / step, b = Math.min(K - 2, Math.floor(f)), g = ((y / q) | 0) * gw + ((x / q) | 0);
    band[i] = b; frac[i] = f - b; start[b + 1]++; cs[g] += v[i]; cn[g]++;
  }
  for (let b = 0; b < K; b++) start[b + 1] += start[b];
  { const at = start.slice(0, K); for (let i = 0; i < N; i++) order[at[band[i]]++] = i; }
  const num = new Float32Array(N), den = new Float32Array(N), acc = new Float32Array(G), tot = new Float32Array(G), wt = new Float32Array(G), ws = new Float32Array(G);
  for (let b = 0; b < K; b++) {
    wt.fill(0); ws.fill(0);
    let any = false;
    for (let up = 0; up < 2; up++) {      // (band b's pixels with what they keep, band b - 1's with what they pass up)
      const bb = b - up;
      if (bb < 0 || bb > K - 2) continue;
      for (let j = start[bb]; j < start[bb + 1]; j++) {
        const i = order[j], t = up ? frac[i] : 1 - frac[i];
        if (t <= 0) continue;
        const y = (i / w) | 0, g = ((y / q) | 0) * gw + (((i - y * w) / q) | 0);
        wt[g] += t; ws[g] += t * v[i]; any = true;
      }
    }
    if (!any) continue;
    const M = boxBlur(boxBlur(wt, gw, gh, rg), gw, gh, rg), S = boxBlur(boxBlur(ws, gw, gh, rg), gw, gh, rg);
    for (let up = 0; up < 2; up++) {
      const bb = b - up;
      if (bb < 0 || bb > K - 2) continue;
      for (let j = start[bb]; j < start[bb + 1]; j++) {
        const i = order[j], t = up ? frac[i] : 1 - frac[i];
        if (t <= 0) continue;
        const y = (i / w) | 0, x = i - y * w;
        const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / q - 0.5)), fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / q - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
        const p00 = y0 * gw + x0, p01 = y0 * gw + x1, p10 = y1 * gw + x0, p11 = y1 * gw + x1, w00 = (1 - ax) * (1 - ay), w01 = ax * (1 - ay), w10 = (1 - ax) * ay, w11 = ax * ay;
        num[i] += t * (S[p00] * w00 + S[p01] * w01 + S[p10] * w10 + S[p11] * w11);
        den[i] += t * (M[p00] * w00 + M[p01] * w01 + M[p10] * w10 + M[p11] * w11);
      }
    }
    if (contact) for (let g = 0; g < G; g++) {
      if (M[g] < 1e-6 || !cn[g]) continue;
      const dl = S[g] / M[g] - cs[g] / cn[g];
      acc[g] += M[g] * dl * Math.exp(-(dl * dl) / (R * R)); tot[g] += M[g];
    }
  }
  for (let i = 0; i < N; i++) mean[i] = den[i] > 1e-6 ? num[i] / den[i] : v[i];
  if (!contact) return { mean, contact };
  for (let g = 0; g < G; g++) acc[g] = tot[g] > 1e-6 && acc[g] > 0 ? acc[g] / tot[g] : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / q - 0.5)), fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / q - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
    contact[y * w + x] = (acc[y0 * gw + x0] * (1 - ax) + acc[y0 * gw + x1] * ax) * (1 - ay) + (acc[y1 * gw + x0] * (1 - ax) + acc[y1 * gw + x1] * ax) * ay;
  }
  return { mean, contact: boxBlur(contact, w, h, 1) };
}
// the photo's own light, as far as its surfaces show it: lum ≈ x0 + x · n fitted by least squares over the pixels that
// are neither black nor blown out. → { rel: per pixel, what the fitted light gives it across the picture (sideways and
// up / down; 1 = the picture's mean), angle, height, share (how strong the trend is) }, or null when nothing can be told.
// (How bright camera-facing surfaces are against slanted ones is left in: a subject in front of a plain wall shows the
// same thing with no light in it.)
function ownLight(n, lum, alpha, w, h) {
  const N = w * h, st = N > 120000 ? 2 : 1, A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0], f = [1, 0, 0, 0];
  let cnt = 0, mean = 0;
  for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) {
    const i = y * w + x, L = lum[i];
    if (!(L > 0.04 && L < 0.97) || (alpha && alpha[i] < 0.5)) continue;
    f[1] = n[i * 3]; f[2] = n[i * 3 + 1]; f[3] = n[i * 3 + 2];
    for (let r = 0; r < 4; r++) { b[r] += f[r] * L; for (let c = 0; c < 4; c++) A[r][c] += f[r] * f[c]; }
    cnt++; mean += L;
  }
  if (cnt < 50) return null;
  for (let r = 0; r < 4; r++) A[r][r] += 1e-6 * cnt;      // (most surfaces face the camera: x0 and the z term nearly say the same)
  const x = solve(A, b);
  mean /= cnt;
  if (!x || !(mean > 1e-3) || !x.every(Number.isFinite)) return null;
  const share = Math.hypot(x[1], x[2]) / mean;
  if (!(share > 0.02)) return null;
  const rel = new Float32Array(N);
  for (let i = 0; i < N; i++) { const v = 1 + (x[1] * n[i * 3] + x[2] * n[i * 3 + 1]) / mean; rel[i] = v < 0.4 ? 0.4 : v > 2.5 ? 2.5 : v; }
  const k = Math.hypot(x[1], x[2], x[3]) || 1;
  return { rel, angle: Math.atan2(x[2], x[1]), height: Math.asin(Math.max(-1, Math.min(1, x[3] / k))), share };
}
// the light-independent part, worked out once per depth map: the cleaned height field (bandSmooth), the version of it smoothed inside
// each surface, the contact shadow and, given the photo's brightness (opt.lum, 0..1 per pixel; opt.alpha leaves
// see-through pixels out), the photo's own light
function relightPrep(dm, opt) {
  const { w, h } = dm, big = Math.max(w, h);
  let m = bandSmooth(dm.data, w, h, 0.04, Math.max(3, big * 0.012)).mean;                              // (the grain goes; a thin thing keeps its height)
  m = bandSmooth(m, w, h, 0.03, Math.max(2, big * 0.006)).mean;
  const d = relightHeight(m, w, h);
  const broad = bandSmooth(d, w, h, 0.05, big * 0.015, true);                              // (smooth inside a surface over a few % of the picture)
  const prep = { w, h, d, m, form: broad.mean, ao: broad.contact, own: null };      // (m: the cleaned map itself, what shadows are cast over)
  if (opt && opt.lum) prep.own = ownLight(heightNormals(prep.form, w, h, w - 1, Math.max(1, Math.round(big / 300))), opt.lum, opt.alpha, w, h);      // (at relief 2)
  return prep;
}
// normals of a height field z = k · map (k in pixels per unit of height), from differences `step` pixels apart. Each way
// the slope ahead and the slope behind are weighed by how flat they are: on a surface they agree and it is their mean; at
// a step between two things the flat side wins, so the step itself is never a lit or dark face
function heightNormals(z, w, h, k, step) {
  const out = new Float32Array(w * h * 3), e = 0.5;      // (slopes under ~45° count alike)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, v = z[i], xl = Math.max(0, x - step), xr = Math.min(w - 1, x + step), yu = Math.max(0, y - step), yd = Math.min(h - 1, y + step);
    let fa = xr > x ? (z[y * w + xr] - v) * k / (xr - x) : 0, fb = x > xl ? (v - z[y * w + xl]) * k / (x - xl) : fa;
    if (xr === x) fa = fb;
    let wa = 1 / (e + fa * fa), wb = 1 / (e + fb * fb);
    const gx = (wa * fa + wb * fb) / (wa + wb);
    fa = yd > y ? (z[yd * w + x] - v) * k / (yd - y) : 0; fb = y > yu ? (v - z[yu * w + x]) * k / (y - yu) : fa;
    if (yd === y) fa = fb;
    wa = 1 / (e + fa * fa); wb = 1 / (e + fb * fb);
    const gy = (wa * fa + wb * fb) / (wa + wb), len = Math.hypot(gx, gy, 1), o = i * 3;
    out[o] = -gx / len; out[o + 1] = -gy / len; out[o + 2] = 1 / len;
  }
  return out;
}
// r: { type 'sun' | 'point', angle, height (radians), x, y (point light, 0..1), strength 0..2, ambient 0..1, colour [r, g, b]
// 0..1, shadows 0..1, softness 0..1, relief (depth of the scene in picture half-widths), detail 0..1, delight 0..1 (how
// much of the photo's own light is taken out first; needs a prep made with opt.lum) }; alpha (optional, 0..1 per pixel)
// leaves see-through pixels out of a point light's exposure. → Float32Array w·h·3, the sRGB factor to multiply by
const GAMMA_N = 4096, GAMMA_LUT = new Float32Array(GAMMA_N + 1).map((_, i) => Math.pow(i * 4 / GAMMA_N, 1 / 2.2));      // (F ^ 1/2.2, F in 0..4)
const RELIGHT_WRAP = 0.12, RELIGHT_REF = (Math.sin(50 * Math.PI / 180) + RELIGHT_WRAP) / (1 + RELIGHT_WRAP);      // (what a wall facing the camera gets from the light at 50°)
function relightShade(prep, r, alpha) {
  const { w, h, d, form, ao } = prep, big = Math.max(w, h), N = w * h, hm = prep.m || d;
  const relief = r.relief == null ? 2 : r.relief, kz = relief * (w - 1) / 2;      // (pixels of height per unit of the height field)
  const detail = r.detail == null ? 0.3 : r.detail, shadows = r.shadows == null ? 0.8 : r.shadows;
  const soft = r.softness == null ? 0.4 : r.softness, amb = r.ambient == null ? 0.35 : r.ambient;
  const col = r.colour || [1, 1, 1], strength = r.strength == null ? 0.6 : r.strength;
  const own = prep.own ? prep.own.rel : null, delight = own ? Math.min(1, Math.max(0, r.delight == null ? 0 : r.delight)) : 0;
  // (what a change of strength, ambient, colour or detail leaves alone is kept on prep: the normals by relief, the
  // shadows by the light's place, relief and softness)
  if (!prep._n || prep._n.kz !== kz) prep._n = { kz, nF: heightNormals(form, w, h, kz, Math.max(1, Math.round(big / 300))), nD: heightNormals(d, w, h, kz, 1) };
  const { nF, nD } = prep._n;
  const point = r.type === 'point';
  const sun = lightDir(r.angle || 0, r.height == null ? 0.8 : r.height);
  const lx = (r.x == null ? 0.3 : r.x) * (w - 1), ly = (r.y == null ? 0.3 : r.y) * (h - 1);
  const lz = kz + Math.sin(r.height == null ? 0.8 : r.height) * big * 0.8;       // (a point light hangs above the nearest thing)
  // (a depth map's near-far range is squeezed: read at the shading's relief, things would stand most of a picture tall
  // and their shadows run off the picture; shadows take a fifth of that height, about what a photo shows. They are cast
  // over the map as it is, not over the height that is lit: with the far wall as deep as that says, a thing in front of
  // it throws a shadow right across the picture.)
  // (hardness: how fast a shadow's edge goes from dark to lit; below a quarter softness it climbs steeply to a hard edge)
  const kh = kz * 0.2, wrap = RELIGHT_WRAP, hardness = 2 + (1 - soft) * 22 + Math.max(0, 0.25 - soft) * 160, reach = big * 0.45;
  const shKey = [point, r.angle, r.height, r.x, r.y, soft, kz].join(':');
  if (shadows > 0 && (!prep._sh || prep._sh.key !== shKey)) prep._sh = { key: shKey, s: castShadows() };
  const shS = shadows > 0 ? prep._sh.s : null;
  // cast shadows: from each pixel, march towards the light over the height field; the ray's lowest clearance over the
  // distance gone gives a penumbra that widens with distance (the soft-shadow trick of sphere tracing). Traced on a grid
  // q pixels apart and filled in between where the grid agrees; where it does not (a shadow's edge) every pixel is
  // traced itself, so the edge is as sharp as the height field. Only as much softness as asked for is blurred in after.
  function castShadows() {
    const q = big > 400 ? 2 : 1, gw = Math.ceil(w / q), gh = Math.ceil(h / q), gs = new Float32Array(gw * gh);
    // (a depth map shows the front of things only, and everything is taken as solid from there back: a thing in front of
    // a wall shadows the stretch of wall between itself and where its outline lands, as a relief on that wall would.
    // Giving things a thickness instead was tried: on a real photo it cut lit holes into such shadows.)
    const bias = kh * 0.01 + 0.5, sl = Math.hypot(sun.x, sun.y), grow = soft < 0.25 ? 0.03 : 0.06;
    let top = -Infinity;
    for (let i = 0; i < N; i++) if (hm[i] > top) top = hm[i];
    top *= kh;
    const trace = (x, y) => {
      const z0 = hm[y * w + x] * kh;
      let dx, dy, dz, maxT;
      if (point) { dx = lx - x; dy = ly - y; const len = Math.hypot(dx, dy); if (len < 1e-6) return 1; dz = (lz * 0.2 - z0) / len; dx /= len; dy /= len; maxT = Math.min(len, reach); }
      else { if (sl < 1e-4) return 1; dx = sun.x / sl; dy = sun.y / sl; dz = sun.z / sl; maxT = reach; }
      if (dz > 1e-6) maxT = Math.min(maxT, (top - z0) / dz + 2);      // (nothing stands higher than top: past where the ray clears it there is nothing to meet)
      let res = 1, t = 1.5;
      while (t < maxT) {
        const sx = Math.round(x + dx * t), sy = Math.round(y + dy * t);
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) break;
        const v = hardness * (z0 + dz * t + bias - hm[sy * w + sx] * kh) / t;
        if (v < res) { res = v; if (res <= 0) return 0; }
        t += Math.max(1, t * grow);
      }
      return res;
    };
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) gs[gy * gw + gx] = trace(Math.min(w - 1, gx * q), Math.min(h - 1, gy * q));
    let sh = gs;
    if (q > 1) {
      sh = new Float32Array(N);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const fx = Math.min(gw - 1, x / q), fy = Math.min(gh - 1, y / q), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
        const a = gs[y0 * gw + x0], b = gs[y0 * gw + x1], c = gs[y1 * gw + x0], e = gs[y1 * gw + x1];
        sh[y * w + x] = Math.max(a, b, c, e) - Math.min(a, b, c, e) > 0.03 ? trace(x, y) : (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + e * ax) * ay;
      }
    }
    const mix = Math.min(1, soft / 0.3), br = Math.max(1, Math.round(soft * big * 0.006));      // (softness also blurs the whole edge, wider the softer)
    if (mix <= 0) return sh;
    const bl = boxBlur(boxBlur(sh, w, h, br), w, h, br);
    if (mix < 1) for (let i = 0; i < N; i++) bl[i] = sh[i] + (bl[i] - sh[i]) * mix;
    return bl;
  }
  // per pixel: A the ambient light it keeps (less in a crease), D the light the lamp adds (form, falloff, shadow)
  const A = new Float32Array(N), D = new Float32Array(N);
  let sum = 0, cnt = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 3;
    let nx = nF[o] * (1 - detail) + nD[o] * detail, ny = nF[o + 1] * (1 - detail) + nD[o + 1] * detail, nz = nF[o + 2] * (1 - detail) + nD[o + 2] * detail;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    let Lx = sun.x, Ly = sun.y, Lz = sun.z, fall = 1;
    if (point) {
      Lx = lx - x; Ly = ly - y; Lz = lz - d[i] * kz;
      const dist = Math.hypot(Lx, Ly, Lz); Lx /= dist; Ly /= dist; Lz /= dist;
      const near = lz - kz * 0.5, q = dist / Math.max(1, near);
      fall = 1 / (q * q);                                                       // (inverse square, 1 straight under the light)
      fall = fall / (1 + fall * 0.15);                                          // (no blinding spot right under it)
    }
    const dot = nx * Lx + ny * Ly + nz * Lz, diff = Math.max(0, (dot + wrap) / (1 + wrap));
    const cav = Math.min(1, ao[i] * 9);                                         // (contact shadow: 0 open, 1 deep crease)
    A[i] = amb * (1 - 0.7 * cav);
    D[i] = (1 - amb) * diff * fall * (shS ? 1 - shadows * (1 - Math.min(1, Math.max(0, shS[i]))) : 1) * (1 - 0.5 * cav);
    if (!alpha || alpha[i] > 0.5) { sum += A[i] + D[i]; cnt++; }
  }
  // exposure: a wall facing the camera under the light at 50° stays as the photo has it, whatever the ambient. (A point
  // light lights only part of the picture: it is measured against the picture's own mean, so the lamp adds light near
  // it as much as it takes away further off.) strength blends towards the new light.
  let ref = amb + (1 - amb) * RELIGHT_REF;
  if (point) ref = Math.max(1e-3, cnt ? sum / cnt : ref);
  const out = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const un = delight ? Math.pow(own[i], -delight) : 1;                        // (the photo's own light, divided out)
    for (let c = 0; c < 3; c++) {
      const rel = (A[i] + D[i] * col[c]) / ref * un, F = Math.max(0, 1 + strength * (rel - 1));
      out[i * 3 + c] = F >= 4 ? GAMMA_LUT[GAMMA_N] : GAMMA_LUT[Math.round(F * GAMMA_N / 4)];
    }
  }
  return out;
}

const TGVisionMath = { resizeMask, combine, grow, feather, fillHoles, invert, bbox, normals, lightDir, shadeLambert, estimateLight, fitPlane, planeDepthAt, planeQuad, solve, boxBlur, selfGuided, relightPrep, relightShade, relightHeight, bandSmooth, RELIGHT_FAR };
if (typeof module !== 'undefined') module.exports = TGVisionMath; else window.TGVisionMath = TGVisionMath;
})();
