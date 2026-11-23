/* TGPhotoMatch: a camera found from a picture, so 3D objects stand on the picture's floor. Pin the four corners of a
   real rectangle on the floor (or two pairs of floor lines at right angles); with its width known, the focal length,
   the camera's turn and its height are fitted (Levenberg-Marquardt on the corner errors in pixels, started from the
   closed-form pose of the homography, with weak priors on focal and depth so near square-on views stay defined).
   World: Z up, the floor is z = 0, the rectangle is centred on the origin, its width along X.
   Coordinates of corners are picture pixels (y down), picture w x h, principal point in the middle. No DOM.
   Test: node --test _test/photomatch.test.js */
(function () {
'use strict';
const DEG = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scl(a, 1 / (nrm(a) || 1));

/* ---------------- linear algebra ---------------- */
function solveLinear(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; if (!f) continue; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = src[i], [x, y] = dst[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
  }
  const h = solveLinear(A, b);
  if (!h || h.some(v => !isFinite(v))) return null;
  return [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
}
const applyH = (H, u, v) => { const w = H[2][0] * u + H[2][1] * v + H[2][2]; return [(H[0][0] * u + H[0][1] * v + H[0][2]) / w, (H[1][0] * u + H[1][1] * v + H[1][2]) / w, w]; };
function inv3(m) {
  const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-18) return null;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}
function rodrigues(w) {
  const th = Math.hypot(w[0], w[1], w[2]);
  if (th < 1e-12) return [[1, -w[2], w[1]], [w[2], 1, -w[0]], [-w[1], w[0], 1]];
  const k = [w[0] / th, w[1] / th, w[2] / th], c = Math.cos(th), s = Math.sin(th), C = 1 - c;
  return [[c + k[0] * k[0] * C, k[0] * k[1] * C - k[2] * s, k[0] * k[2] * C + k[1] * s],
    [k[1] * k[0] * C + k[2] * s, c + k[1] * k[1] * C, k[1] * k[2] * C - k[0] * s],
    [k[2] * k[0] * C - k[1] * s, k[2] * k[1] * C + k[0] * s, c + k[2] * k[2] * C]];
}
function rotvec(R) {
  const tr = R[0][0] + R[1][1] + R[2][2], th = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
  if (th < 1e-9) return [0, 0, 0];
  if (Math.PI - th < 1e-5) {
    const xx = Math.sqrt(Math.max(0, (R[0][0] + 1) / 2)), yy = Math.sqrt(Math.max(0, (R[1][1] + 1) / 2)), zz = Math.sqrt(Math.max(0, (R[2][2] + 1) / 2));
    const k = xx > 1e-6 ? [xx, R[0][1] >= 0 ? yy : -yy, R[0][2] >= 0 ? zz : -zz] : [0, yy, R[1][2] >= 0 ? zz : -zz];
    return scl(unit(k), th);
  }
  const s = 2 * Math.sin(th);
  return [(R[2][1] - R[1][2]) / s * th, (R[0][2] - R[2][0]) / s * th, (R[1][0] - R[0][1]) / s * th];
}
function lm(x0, fn, free, iters = 80) {
  let x = x0.slice(), r = fn(x), cost = r.reduce((a, v) => a + v * v, 0), mu = 1e-3;
  for (let it = 0; it < iters; it++) {
    const J = free.map(j => { const h = 1e-6 * Math.max(1, Math.abs(x[j])), xp = x.slice(); xp[j] += h; const rp = fn(xp); return rp.map((v, i) => (v - r[i]) / h); });
    const n = free.length, A = [...Array(n)].map(() => Array(n).fill(0)), g = Array(n).fill(0);
    for (let a = 0; a < n; a++) {
      for (let b = a; b < n; b++) { let s = 0; for (let i = 0; i < r.length; i++) s += J[a][i] * J[b][i]; A[a][b] = A[b][a] = s; }
      let s = 0; for (let i = 0; i < r.length; i++) s += J[a][i] * r[i]; g[a] = -s;
    }
    let ok = false;
    for (let k = 0; k < 12; k++) {
      const Ad = A.map((row, i) => row.map((v, j) => i === j ? v * (1 + mu) + 1e-9 : v));
      const dx = solveLinear(Ad, g);
      if (!dx) { mu *= 10; continue; }
      const xn = x.slice(); free.forEach((j, q) => { xn[j] += dx[q]; });
      const rn = fn(xn), cn = rn.reduce((a, v) => a + v * v, 0);
      if (cn < cost) { const rel = (cost - cn) / Math.max(cost, 1e-12); x = xn; r = rn; cost = cn; mu = Math.max(mu / 4, 1e-10); ok = true; if (rel < 1e-12) it = iters; break; }
      mu *= 8;
    }
    if (!ok) break;
  }
  return { x, cost };
}

/* ---------------- the solve ---------------- */
// closed-form pose from the homography for a given focal (only a starting guess)
function closedForm(plane, C, w, h, f) {
  const H = homography(plane, C);
  if (!H) return null;
  const cx = w / 2, cy = h / 2;
  const A = [[H[0][0] - cx * H[2][0], H[0][1] - cx * H[2][1], H[0][2] - cx * H[2][2]], [H[1][0] - cy * H[2][0], H[1][1] - cy * H[2][1], H[1][2] - cy * H[2][2]], [H[2][0], H[2][1], H[2][2]]];
  const b1 = [A[0][0] / f, A[1][0] / f, A[2][0]], b2 = [A[0][1] / f, A[1][1] / f, A[2][1]], b3 = [A[0][2] / f, A[1][2] / f, A[2][2]];
  const n1 = nrm(b1), n2 = nrm(b2);
  if (!(n1 > 0 && n2 > 0)) return null;
  let r1 = scl(b1, 1 / n1), r2 = scl(b2, 1 / n2), t = scl(b3, 2 / (n1 + n2));
  if (t[2] < 0) { r1 = scl(r1, -1); r2 = scl(r2, -1); t = scl(t, -1); }
  const c = unit(add(r1, r2)), d = unit(sub(r1, r2));
  r1 = scl(add(c, d), Math.SQRT1_2); r2 = scl(sub(c, d), Math.SQRT1_2);
  const r3 = cross(r1, r2);
  return { r1, r2, r3, t, camW: -dot(r3, t) };
}
const crossing = (a, b, c, d) => {
  const den = (a[0] - b[0]) * (c[1] - d[1]) - (a[1] - b[1]) * (c[0] - d[0]);
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a[0] - c[0]) * (c[1] - d[1]) - (a[1] - c[1]) * (c[0] - d[0])) / den;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
};
// the focal implied by the two vanishing points of the quad (null when they can't belong to one floor at right angles)
function vpFocal(C, w, h) {
  const v1 = crossing(C[0], C[1], C[3], C[2]), v2 = crossing(C[1], C[2], C[0], C[3]);
  if (!v1 || !v2) return { f: null, infeasible: false, weak: true };
  const cx = w / 2, cy = h / 2, f2 = -((v1[0] - cx) * (v2[0] - cx) + (v1[1] - cy) * (v2[1] - cy));
  const far = 4 * Math.hypot(w, h), weak = Math.hypot(v1[0] - cx, v1[1] - cy) > far || Math.hypot(v2[0] - cx, v2[1] - cy) > far;
  return { f: f2 > 0 ? Math.sqrt(f2) : null, infeasible: f2 <= 0, weak };
}
// o: { corners: [[x, y] x 4] in px (1 -> 2 is the width W, 2 -> 3 the depth D), w, h, W, D, lockD, autoF, fov (vertical degrees,
//      the prior or the fixed value), scaleBy: 'width' | 'height', camHeight, last (the previous result's .warm, for no jumps while dragging) }
function solve(o) {
  const C = o.corners, w = o.w, h = o.h, cx = w / 2, cy = h / 2;
  if (!Array.isArray(C) || C.length !== 4 || !(w > 0 && h > 0)) return null;
  const byHeight = o.scaleBy === 'height', refW = Math.max(1e-3, +o.W || 4), refD = Math.max(1e-3, +o.D || 4);
  const W = byHeight ? 1 : refW, dFree = !o.lockD;
  const D0 = byHeight ? refD / refW : refD;
  const fPrior = (h / 2) / Math.tan((+o.fov || 50) * DEG / 2), fFree = o.autoF !== false;
  const vp = vpFocal(C, w, h);
  const fmin = Math.log((h / 2) / Math.tan(55 * DEG)), fmax = Math.log((h / 2) / Math.tan(4.5 * DEG));      // 9° .. 110° vertical view
  // the focal prior: the vanishing points' focal when they give a clear one (a true rectangle then fits exactly), else the set view
  const lf0 = fFree && vp.f && !vp.weak && Math.log(vp.f) > fmin && Math.log(vp.f) < fmax ? Math.log(vp.f) : Math.log(fPrior), ld0 = Math.log(D0);
  const base = [[-W / 2, -0.5], [W / 2, -0.5], [W / 2, 0.5], [-W / 2, 0.5]];
  const mkFn = s => x => {
    const f = Math.exp(x[0]), R = rodrigues([x[1], x[2], x[3]]), Dd = Math.exp(x[7]), res = [];
    for (let i = 0; i < 4; i++) {
      const u = base[i][0], v = base[i][1] * Dd * s;
      const X0 = R[0][0] * u + R[0][1] * v + x[4], X1 = R[1][0] * u + R[1][1] * v + x[5], X2 = R[2][0] * u + R[2][1] * v + x[6];
      if (X2 < 1e-3) { res.push(1e4 + 1e4 * (1e-3 - X2), 1e4); continue; }
      res.push(f * X0 / X2 + cx - C[i][0], f * X1 / X2 + cy - C[i][1]);
    }
    res.push(fFree ? 18 * (x[0] - lf0) + (x[0] < fmin ? 400 * (fmin - x[0]) : 0) + (x[0] > fmax ? 400 * (x[0] - fmax) : 0) : 0);
    res.push(dFree ? 1.5 * (x[7] - ld0) : 0);
    return res;
  };
  const free = [1, 2, 3, 4, 5, 6];
  if (fFree) free.unshift(0);
  if (dFree) free.push(7);
  const starts = [];
  const fs = fFree ? [vp.f, fPrior, fPrior * 0.6, fPrior * 1.7].filter(f => f && Math.log(f) > fmin && Math.log(f) < fmax) : [fPrior];
  for (const f of fs) for (const s of [1, -1]) {
    const cf = closedForm(base.map(([u, v]) => [u, v * D0 * s]), C, w, h, f);
    if (!cf || cf.camW >= 0) continue;
    const R = [[cf.r1[0], cf.r2[0], cf.r3[0]], [cf.r1[1], cf.r2[1], cf.r3[1]], [cf.r1[2], cf.r2[2], cf.r3[2]]];
    starts.push({ s, x: [Math.log(f), ...rotvec(R), ...cf.t, Math.log(D0)] });
  }
  if (o.last && Array.isArray(o.last.x) && o.last.x.length === 8) starts.unshift({ s: o.last.s, x: o.last.x.slice() });
  let best = null;
  for (const st of starts) {
    if (!fFree) st.x[0] = Math.log(fPrior);
    if (!dFree) st.x[7] = ld0;
    const fn = mkFn(st.s), r = lm(st.x, fn, free);
    const R = rodrigues([r.x[1], r.x[2], r.x[3]]), r3 = [R[0][2], R[1][2], R[2][2]], t = [r.x[4], r.x[5], r.x[6]];
    if (-dot(r3, t) >= 0) continue;                                    // the camera must be above the floor
    const res = fn(r.x);
    let e = 0; for (let i = 0; i < 8; i++) e += res[i] * res[i];
    if (!best || r.cost < best.cost) best = { ...r, s: st.s, err: Math.sqrt(e / 4) };
  }
  if (!best) return null;
  const x = best.x, f = Math.exp(x[0]), R = rodrigues([x[1], x[2], x[3]]);
  const r1 = [R[0][0], R[1][0], R[2][0]], r2 = [R[0][1], R[1][1], R[2][1]], r3 = [R[0][2], R[1][2], R[2][2]];
  let t = [x[4], x[5], x[6]], Wm = W, Dm = Math.exp(x[7]);
  if (byHeight) { const k = Math.max(0.01, +o.camHeight || 1.6) / dot(r3, t); t = scl(t, k); Wm *= k; Dm *= k; }
  // world (x, y, z up) -> camera (OpenCV: x right, y down, z forward): x r1 - y s r2 - z r3 + t, so y = -s v and the axes stay right-handed
  const cols = [r1, scl(r2, -best.s), scl(r3, -1)];
  const res = { f, w, h, cols, t, err: best.err, W: Wm, D: Dm, s: best.s, infeasible: vp.infeasible, weak: vp.weak && fFree && dFree, warm: { x: best.x.slice(), s: best.s } };
  res.height = dot(r3, t);                                               // the camera's height above the floor
  res.corners = [[-Wm / 2, Dm / 2], [Wm / 2, Dm / 2], [Wm / 2, -Dm / 2], [-Wm / 2, -Dm / 2]].map(([X, Y]) => [X, Y * best.s, 0]);
  res.proj = res.corners.map(p => project(res, p));
  return res;
}
// a world point to picture pixels ([x, y, depth]; null behind the camera)
function project(r, p) {
  const c = r.cols, X = [0, 1, 2].map(k => c[0][k] * p[0] + c[1][k] * p[1] + c[2][k] * p[2] + r.t[k]);
  if (X[2] <= 1e-9) return null;
  return [r.f * X[0] / X[2] + r.w / 2, r.f * X[1] / X[2] + r.h / 2, X[2]];
}
// the camera for TGCam3D ({ target, rot, dist, lens, ortho }) seeing the picture through a frame of the same shape
function camera(r) {
  const c = r.cols, row = k => [c[0][k], c[1][k], c[2][k]];
  const right = row(0), up = scl(row(1), -1), back = scl(row(2), -1);
  const eye = scl(add(add(scl(row(0), r.t[0]), scl(row(1), r.t[1])), scl(row(2), r.t[2])), -1);
  const fwd = scl(back, -1);
  let dist = fwd[2] < -1e-6 ? -eye[2] / fwd[2] : Math.max(1, eye[2] * 4);
  dist = Math.max(0.05, Math.min(dist, 500));
  return { target: add(eye, scl(fwd, dist)), rot: qFromRows(right, up, back), dist, lens: 72 * r.f / Math.max(r.w, r.h), ortho: false };
}
function qFromRows(r, u, b) {
  const t = r[0] + u[1] + b[2];
  let q;
  if (t > 0) { const s = 2 * Math.sqrt(t + 1); q = [(b[1] - u[2]) / s, (r[2] - b[0]) / s, (u[0] - r[1]) / s, s / 4]; }
  else if (r[0] > u[1] && r[0] > b[2]) { const s = 2 * Math.sqrt(1 + r[0] - u[1] - b[2]); q = [s / 4, (r[1] + u[0]) / s, (r[2] + b[0]) / s, (b[1] - u[2]) / s]; }
  else if (u[1] > b[2]) { const s = 2 * Math.sqrt(1 + u[1] - r[0] - b[2]); q = [(r[1] + u[0]) / s, s / 4, (u[2] + b[1]) / s, (r[2] - b[0]) / s]; }
  else { const s = 2 * Math.sqrt(1 + b[2] - r[0] - u[1]); q = [(r[2] + b[0]) / s, (u[2] + b[1]) / s, s / 4, (u[0] - r[1]) / s]; }
  const l = Math.hypot(...q);
  return q.map(v => v / l);
}
// the horizon as two picture points far left and right (null when the floor is seen straight from above)
function horizon(r) {
  const c = r.cols, K = v => [r.f * v[0] + r.w / 2 * v[2], r.f * v[1] + r.h / 2 * v[2], v[2]];
  const a = K(c[0]), b = K(c[1]), t = K(r.t);
  const Hi = inv3([[a[0], b[0], t[0]], [a[1], b[1], t[1]], [a[2], b[2], t[2]]]);
  if (!Hi) return null;
  const l = Hi[2];
  if (Math.abs(l[1]) < 1e-12) return null;
  const x0 = -r.w, x1 = 2 * r.w;
  return [[x0, -(l[0] * x0 + l[2]) / l[1]], [x1, -(l[0] * x1 + l[2]) / l[1]]];
}
const view = r => {          // readout numbers
  const back = [-r.cols[0][2], -r.cols[1][2], -r.cols[2][2]];
  return { lensFF: r.f / Math.hypot(r.w, r.h) * 43.27, fov: 2 * Math.atan(r.h / (2 * r.f)) / DEG, height: r.height, tilt: Math.asin(Math.max(-1, Math.min(1, back[2]))) / DEG };
};

/* ---------------- pins ---------------- */
// two lines along W (0, 1) and two along D (2, 3): the corners are where they cross
function cornersFromLines(L, w, h) {
  if (!Array.isArray(L) || L.length !== 4) return null;
  const x = (a, b) => crossing(a[0], a[1], b[0], b[1]);
  const c = [x(L[0], L[2]), x(L[0], L[3]), x(L[1], L[3]), x(L[1], L[2])];
  if (c.some(v => !v || !isFinite(v[0]) || Math.abs(v[0]) > w * 50 || Math.abs(v[1]) > h * 50)) return null;
  return c;
}
function linesFromCorners(C) {
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], seg = (a, b) => [lerp(a, b, 0.12), lerp(a, b, 0.88)];
  return [seg(C[0], C[1]), seg(C[3], C[2]), seg(C[0], C[3]), seg(C[1], C[2])];
}
const defaultCorners = () => [[0.32, 0.58], [0.68, 0.58], [0.82, 0.88], [0.18, 0.88]];      // fractions of the picture

const TGPhotoMatch = { solve, project, camera, horizon, view, cornersFromLines, linesFromCorners, defaultCorners, homography, vpFocal };
if (typeof module !== 'undefined') module.exports = TGPhotoMatch; else window.TGPhotoMatch = TGPhotoMatch;
})();
