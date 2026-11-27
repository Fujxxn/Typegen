/* Typegen app: more of Blender's modifiers in a layer's Effects stack (Add modifier › Generate and Deform), beside Array,
   Mirror and Solidify (app-layermods.js; this file adds LMOD entries that bring their own pass, reach and rows). Each
   works on the pixels of everything above it in the stack, in the layer's own axes (a turned layer's waves turn with
   it), and the ones below get its result. Generate: Screw (copies turned round a point), Facets (blocks, triangles or
   cells: Blender's Remesh and Decimate and the Triangles brush node in one), Smooth (soften, round corners, close gaps,
   fill holes, drop specks, grow / shrink: Subdivision Surface, Weld and the Softer shape node in one), Wireframe (a grid
   of struts and the edge); Build (shown part by part) is out of the Add menu but still draws in old files, whose
   Remesh / Decimate / Subdivision Surface / Weld cards load as Facets and Smooth (lmodLegacy, app-layermods.js). Deform: Displace (noise), Wave, Simple Deform (twist, bend, taper,
   stretch), Cast (toward a circle or a square), Warp (pulled from one point to another), Explode (shards flying out).
   Sizes are px at 100 % (divided by Z100), as Solidify's; settings keep Blender's names where it has one. Data: a stack
   entry { type, on, v } (cleanStackList in app.js). Shares one scope with the other app files: classic scripts, loaded
   in order by index.html (see app.js). */

/* ---------------- shared ---------------- */
const lbHash = (i, j, s) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul((s | 0) + 1, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// smooth value noise, two octaves, 0..1
function lbNoise(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = lbHash(i, j, s), b = lbHash(i + 1, j, s), c = lbHash(i, j + 1, s), d = lbHash(i + 1, j + 1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const lbFbm = (x, y, s) => lbNoise(x, y, s) * 0.67 + lbNoise(x * 2.03 + 5.1, y * 2.03 - 3.7, s + 7) * 0.33;
const lbClamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const lbDev = (px, k) => px / Z100 * k;      // (px at 100 % to device px)

// the shape's own frame: local coordinates (u along the layer's width, v along its height, from the middle of the visible
// pixels) and back; hw / hh: half its size along each
function lbFrame(data, w, h, t, l, ax = lmAxes(t, l)) {
  const e = lmExtent(data, w, h, ax);
  if (!e) return null;
  const [a, b] = ax[0], [c, d] = ax[1];
  return { a, b, c, d, det: a * d - b * c || 1, cu: (e[0][0] + e[0][1]) / 2, cv: (e[1][0] + e[1][1]) / 2, hw: (e[0][1] - e[0][0]) / 2, hh: (e[1][1] - e[1][0]) / 2 };
}
const lbToP = (F, u, v) => { const U = u + F.cu, V = v + F.cv; return [(F.d * U - F.b * V) / F.det, (-F.c * U + F.a * V) / F.det]; };
const lbOut = (px, W, H, ox, oy) => { const c = stkCanvas(W, H); c.getContext('2d').putImageData(new ImageData(px, W, H), 0, 0); return { canvas: c, ox, oy }; };
// one pixel sampled bilinearly (premultiplied, so no dark fringe) into out at o
function lbSample(data, w, h, sx, sy, out, o) {
  const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
  if (x0 < -1 || y0 < -1 || x0 >= w || y0 >= h) return;
  let r = 0, g = 0, b = 0, al = 0;
  for (let j = 0; j < 2; j++) {
    const yy = y0 + j;
    if (yy < 0 || yy >= h) continue;
    const wy = j ? fy : 1 - fy;
    for (let i = 0; i < 2; i++) {
      const xx = x0 + i;
      if (xx < 0 || xx >= w) continue;
      const p = (yy * w + xx) * 4, A = data[p + 3] * wy * (i ? fx : 1 - fx);
      r += data[p] * A; g += data[p + 1] * A; b += data[p + 2] * A; al += A;
    }
  }
  if (al <= 0) return;
  out[o] = r / al; out[o + 1] = g / al; out[o + 2] = b / al; out[o + 3] = al;
}
// a picture pad px larger on each side, each pixel taken from where fn says it came from: fn(u, v, q) gets the local
// coordinates of the pixel's centre, puts the source's into q and returns true (false: empty)
function lbRemap(data, w, h, F, pad, fn) {
  pad = Math.max(0, Math.ceil(pad));
  const W = w + 2 * pad, H = h + 2 * pad;
  if (W * H > LM_MOST) return null;
  const out = new Uint8ClampedArray(W * H * 4), { a, b, c, d, det, cu, cv } = F, q = [0, 0];
  for (let Y = 0; Y < H; Y++) {
    const y = Y - pad + 0.5;
    for (let X = 0; X < W; X++) {
      const x = X - pad + 0.5;
      if (!fn(a * x + b * y - cu, c * x + d * y - cv, q)) continue;
      const U = q[0] + cu, V = q[1] + cv;
      lbSample(data, w, h, (d * U - b * V) / det - 0.5, (-c * U + a * V) / det - 0.5, out, (Y * W + X) * 4);
    }
  }
  return lbOut(out, W, H, pad, pad);
}
// three box blurs of radius r over a plane (in place; outside counts as 0)
function lbBlur(f, W, H, r) {
  r = Math.max(1, Math.round(r));
  const tmp = new Float32Array(W * H), n = 2 * r + 1;
  const run = (src, dst, lines, len, lineStep, step) => {
    for (let i = 0; i < lines; i++) {
      const o = i * lineStep;
      let acc = 0;
      for (let k = 0; k <= r && k < len; k++) acc += src[o + k * step];
      for (let j = 0; j < len; j++) {
        dst[o + j * step] = acc / n;
        if (j + r + 1 < len) acc += src[o + (j + r + 1) * step];
        if (j - r >= 0) acc -= src[o + (j - r) * step];
      }
    }
  };
  for (let k = 0; k < 3; k++) { run(f, tmp, H, W, W, 1); run(tmp, f, W, H, 1, W); }
  return r;
}
// the crop copied into a bigger RGBA buffer, p px of room on each side, and its inside (alpha at least half)
function lbPadded(data, w, h, p) {
  const W = w + 2 * p, H = h + 2 * p, src = new Uint8ClampedArray(W * H * 4), inside = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) src.set(data.subarray(y * w * 4, (y + 1) * w * 4), ((y + p) * W + p) * 4);
  let any = false;
  for (let i = 0; i < W * H; i++) if (src[i * 4 + 3] >= 128) { inside[i] = 1; any = true; }
  return { W, H, src, inside, any };
}
// the outline rounded by r device px (blurred and cut at half: how a mesh's smoothing reads in pixels); what grows past
// the shape takes the colour of its nearest pixel
function lbRound(data, w, h, r) {
  if (r < 0.5) return null;
  const p = Math.ceil(r) + 2, P = lbPadded(data, w, h, p);
  if (P.W * P.H > LM_MOST || !P.any) return null;
  return lbOut(lbRoundBuf(P.src, P.W, P.H, r), P.W, P.H, p, p);
}
// Facets: every pixel of the crop given its piece (id) and how far it is from that piece's edge (device px); each piece
// is kept by how much of it the shape covers (or cut at the shape's outline) and filled with its mean colour (or the
// pixels kept), lighter or darker by Shading, its edges eaten by Gap and darkened by Lines. The grid runs along the
// layer's own axes from the middle of the visible pixels, turned by Angle; its corners are moved by Jitter (shared by
// the pieces round them, so the pieces still tile). With no jitter and no angle, blocks and triangles are cut exactly as
// Remesh and Decimate cut them.
function lbFacets(data, w, h, F, s, v, k) {
  const { a, b, c, d, cu, cv, hw, hh } = F, tri = v.style === 'triangles', cells = v.style === 'cells', J = v.jitter * 0.45, seed = v.seed;
  const th = v.angle * Math.PI / 180, ca = Math.cos(th), sa = Math.sin(th), turned = Math.abs(v.angle) > 1e-6;
  const R = Math.hypot(hw, hh), ew = turned || cells ? R : hw, eh = turned || cells ? R : hh;      // (half the extent the grid must cover)
  const RY = cells ? Math.sqrt(3) / 2 : 1;      // (cells: rows 0.866 apart, every other one half a step across: hexagons)
  const nu = Math.ceil(2 * ew / s) + 6, nv = Math.ceil(2 * eh / (s * RY)) + 6, per = tri ? 2 : 1, N = nu * nv * per, O = 3;
  if (N > 4e6) return null;
  // a grid corner (blocks, triangles) or a cell's point (cells), jittered by its own hash
  const jx = (i, j) => (J ? (lbHash(i, j, seed) - 0.5) * 2 * J : 0), jy = (i, j) => (J ? (lbHash(i, j, seed + 101) - 0.5) * 2 * J : 0);
  const fid = new Int32Array(w * h).fill(-1), ed = new Float32Array(w * h);
  const cnt = new Float32Array(N), sa_ = new Float32Array(N), sr = new Float32Array(N), sg = new Float32Array(N), sb = new Float32Array(N);
  const X = new Float64Array(4), Y = new Float64Array(4);
  // signed distance from (x, y) to a simple polygon's edge (n corners in X, Y): positive inside, negative outside
  const poly = (x, y, n) => {
    let inside = false, m = Infinity;
    for (let p = 0, q = n - 1; p < n; q = p++) {
      const x1 = X[q], y1 = Y[q], x2 = X[p], y2 = Y[p];
      if ((y2 > y) !== (y1 > y) && x < (x1 - x2) * (y - y2) / (y1 - y2) + x2) inside = !inside;
      const ex = x2 - x1, ey = y2 - y1, L = ex * ex + ey * ey, t = L ? lbClamp(((x - x1) * ex + (y - y1) * ey) / L, 0, 1) : 0, dx = x - x1 - t * ex, dy = y - y1 - t * ey;
      m = Math.min(m, dx * dx + dy * dy);
    }
    return inside ? Math.sqrt(m) : -Math.sqrt(m);
  };
  const corner = (i, j, n) => { X[n] = i + jx(i, j); Y[n] = j + jy(i, j); };
  // the piece holding (U, V) in grid units and its edge distance, among cell (iu, iv)'s pieces; false when not there
  let hitId = -1, hitD = 0;
  const tryCell = (U, V, iu, iv) => {
    if (iu < -O || iv < -O || iu >= nu - O || iv >= nv - O) return false;
    corner(iu, iv, 0); corner(iu + 1, iv, 1); corner(iu + 1, iv + 1, 2); corner(iu, iv + 1, 3);
    const base = ((iv + O) * nu + iu + O) * per;
    if (!tri) { const dd = poly(U, V, 4); if (dd >= 0) { hitId = base; hitD = dd; return true; } return false; }
    // two triangles; the diagonal turns cell by cell, as Decimate's
    const flip = (iu + iv) & 1, A0 = [X[0], Y[0]], A1 = [X[1], Y[1]], A2 = [X[2], Y[2]], A3 = [X[3], Y[3]];
    const halves = flip ? [[A0, A1, A2], [A0, A2, A3]] : [[A0, A1, A3], [A1, A2, A3]];
    for (let hIdx = 0; hIdx < 2; hIdx++) {
      const T = halves[hIdx];
      X[0] = T[0][0]; Y[0] = T[0][1]; X[1] = T[1][0]; Y[1] = T[1][1]; X[2] = T[2][0]; Y[2] = T[2][1];
      const dd = poly(U, V, 3);
      if (dd >= 0) { hitId = base + hIdx; hitD = dd; return true; }
    }
    return false;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5, py = y + 0.5;
    let u = a * px + b * py - cu, vv = c * px + d * py - cv;
    if (turned) { const t0 = ca * u + sa * vv; vv = -sa * u + ca * vv; u = t0; }
    const i = y * w + x;
    hitId = -1;
    if (cells) {
      // the nearest cell point; the edge is the nearest bisector with any other point round it
      const V = (vv + eh) / (s * RY), j0 = Math.round(V);
      let best = Infinity, bi = 0, bj = 0, bx = 0, by = 0;
      const U0 = (u + ew) / s;
      for (let j = j0 - 2; j <= j0 + 2; j++) {
        const off = (j & 1) * 0.5, i0 = Math.round(U0 - off);
        for (let ii = i0 - 2; ii <= i0 + 2; ii++) {
          const qx = ii + off + jx(ii, j), qy = (j + jy(ii, j)) * RY, dx = U0 - qx, dy = V * RY - qy, dd = dx * dx + dy * dy;
          if (dd < best) { best = dd; bi = ii; bj = j; bx = qx; by = qy; }
        }
      }
      if (bi < -O || bj < -O || bi >= nu - O || bj >= nv - O) continue;
      let edge = Infinity;
      for (let j = bj - 2; j <= bj + 2; j++) {
        const off = (j & 1) * 0.5;
        for (let ii = bi - 2; ii <= bi + 2; ii++) {
          if (ii === bi && j === bj) continue;
          const qx = ii + off + jx(ii, j), qy = (j + jy(ii, j)) * RY, ex = qx - bx, ey = qy - by, L = Math.hypot(ex, ey);
          if (!L) continue;
          const dx = U0 - bx, dy = V * RY - by, e2 = (L * L - 2 * (dx * ex + dy * ey)) / (2 * L);      // (distance to the bisector)
          if (e2 < edge) edge = e2;
        }
      }
      hitId = (bj + O) * nu + bi + O; hitD = Math.max(0, edge);
    } else {
      const U = (u + ew) / s + 0.5, V = (vv + eh) / s + 0.5, iu = Math.floor(U), iv = Math.floor(V);
      if (!J && !tri) {      // (plain blocks: the cell itself)
        if (iu >= -O && iv >= -O && iu < nu - O && iv < nv - O) { hitId = ((iv + O) * nu + iu + O); hitD = Math.min(U - iu, iu + 1 - U, V - iv, iv + 1 - V); }
      } else if (!tryCell(U, V, iu, iv)) {
        for (let dj = -1; dj <= 1 && hitId < 0; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && tryCell(U, V, iu + di, iv + dj)) break;
      }
    }
    if (hitId < 0) continue;
    fid[i] = hitId; ed[i] = hitD * s;
    const o = i * 4, A = data[o + 3];
    cnt[hitId]++; sa_[hitId] += A; sr[hitId] += data[o] * A; sg[hitId] += data[o + 1] * A; sb[hitId] += data[o + 2] * A;
  }
  const out = new Uint8ClampedArray(w * h * 4), gap = lbDev(v.gap, k) / 2, lw = lbDev(v.lineSize, k), cut = v.edge === 'shape', keep = v.colour === 'keep';
  for (let i = 0; i < w * h; i++) {
    const f = fid[i];
    if (f < 0 || !sa_[f]) continue;
    const o = i * 4, own = data[o + 3];
    let A = cut ? own : sa_[f] >= cnt[f] * 255 * v.fill ? 255 : 0;
    if (!A) continue;
    if (gap > 0) A *= lbClamp(ed[i] - gap + 0.5, 0, 1);
    if (A <= 0) continue;
    let r = sr[f] / sa_[f], g = sg[f] / sa_[f], bl = sb[f] / sa_[f];
    if (keep && own) { r = data[o]; g = data[o + 1]; bl = data[o + 2]; }
    let m = 1;
    if (v.shade) m *= 1 + v.shade * (lbHash(f, f * 7 + 3, seed + 55) - 0.5) * 1.1;
    if (v.line) m *= 1 - v.line * lbClamp(lw + gap - ed[i] + 0.5, 0, 1);
    out[o] = r * m; out[o + 1] = g * m; out[o + 2] = bl * m; out[o + 3] = A;
  }
  return out;
}
// the rounding of lbRound on a buffer that already has room round the shape (RGBA, W x H): a new buffer the same size
function lbRoundBuf(src, W, H, r) {
  const inside = new Uint8Array(W * H), f = new Float32Array(W * H);
  let any = false;
  for (let i = 0; i < W * H; i++) { f[i] = src[i * 4 + 3] / 255; if (src[i * 4 + 3] >= 128) { inside[i] = 1; any = true; } }
  if (!any) return new Uint8ClampedArray(W * H * 4);
  const rb = lbBlur(f, W, H, r / 1.7), sigma = Math.sqrt(3 * (((2 * rb + 1) ** 2 - 1) / 12)), slope = Math.sqrt(2 * Math.PI) * sigma;
  const near = lmEdt(inside, W, H).near, out = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const cov = lbClamp((f[i] - 0.5) * slope + 0.5, 0, 1);
    if (cov <= 0) continue;
    const j = inside[i] ? i : near[i];
    if (j < 0) continue;
    out[i * 4] = src[j * 4]; out[i * 4 + 1] = src[j * 4 + 1]; out[i * 4 + 2] = src[j * 4 + 2]; out[i * 4 + 3] = 255 * cov;
  }
  return out;
}
// pieces of a mask (4-connected): a label per pixel (0 none) and each label's pixel count and whether it touches the border
function lbPieces(m, W, H) {
  const lab = new Int32Array(W * H), size = [0], edge = [false], st = new Int32Array(W * H);
  let n = 0;
  for (let s0 = 0; s0 < W * H; s0++) {
    if (!m[s0] || lab[s0]) continue;
    n++; let top = 0, cntp = 0, touch = false;
    st[top++] = s0; lab[s0] = n;
    while (top) {
      const p = st[--top], x = p % W, y = (p - x) / W;
      cntp++;
      if (!x || !y || x === W - 1 || y === H - 1) touch = true;
      if (x > 0 && m[p - 1] && !lab[p - 1]) { lab[p - 1] = n; st[top++] = p - 1; }
      if (x < W - 1 && m[p + 1] && !lab[p + 1]) { lab[p + 1] = n; st[top++] = p + 1; }
      if (y > 0 && m[p - W] && !lab[p - W]) { lab[p - W] = n; st[top++] = p - W; }
      if (y < H - 1 && m[p + W] && !lab[p + W]) { lab[p + W] = n; st[top++] = p + W; }
    }
    size.push(cntp); edge.push(touch);
  }
  return { lab, size, edge };
}
// Smooth: its steps one after another on one padded buffer; grown pixels take the colour of the nearest pixel of the shape
function lbSmooth(data, w, h, v, k) {
  const D = x => lbDev(x, k), inner = D(v.inner), outer = D(v.outer), off = D(v.offset), soft = D(v.soften), fea = D(v.feather);
  const holes = D(v.holes), specks = D(v.specks);
  if (inner < 0.5 && outer < 0.5 && Math.abs(off) < 0.25 && soft < 0.5 && fea < 0.5 && holes < 1 && specks < 1) return null;
  const p = Math.ceil(Math.max(inner, soft, off, 0) + fea) + 3, P = lbPadded(data, w, h, p), { W, H } = P;
  if (W * H > LM_MOST || !P.any) return null;
  let src = P.src;
  const insideOf = () => { const m = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) m[i] = src[i * 4 + 3] >= 128 ? 1 : 0; return m; };
  const paint = (i, j, A) => { const o = i * 4; if (A <= src[o + 3]) return; src[o] = src[j * 4]; src[o + 1] = src[j * 4 + 1]; src[o + 2] = src[j * 4 + 2]; src[o + 3] = A; };
  // close gaps (Weld): grown by r, then shrunk back by r; what is new takes the nearest colour
  if (inner >= 0.5) {
    const inside = insideOf(), toIn = lmEdt(inside, W, H), outG = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) outG[i] = toIn.d[i] <= inner ? 0 : 1;
    const toOut = lmEdt(outG, W, H);
    for (let i = 0; i < W * H; i++) {
      if (inside[i] || outG[i]) continue;
      const cov = lbClamp(toOut.d[i] - inner + 0.5, 0, 1), j = toIn.near[i];
      if (cov > 0 && j >= 0) paint(i, j, 255 * cov);
    }
  }
  // round outside corners: shrunk by r, then grown back by r; only what is left keeps its pixels
  if (outer >= 0.5) {
    const inside = insideOf(), outM = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) outM[i] = inside[i] ? 0 : 1;
    const toOut = lmEdt(outM, W, H), core = new Uint8Array(W * H);
    let any = false;
    for (let i = 0; i < W * H; i++) if (inside[i] && toOut.d[i] > outer) { core[i] = 1; any = true; }
    if (!any) return null;
    const toCore = lmEdt(core, W, H);
    for (let i = 0; i < W * H; i++) { const o = i * 4 + 3; if (src[o]) src[o] = Math.min(src[o], 255 * lbClamp(outer - toCore.d[i] + 0.5, 0, 1)); }
  }
  // fill holes and drop specks smaller than so much across (by area: a round piece that wide)
  if (holes >= 1) {
    const inside = insideOf(), hole = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) hole[i] = inside[i] ? 0 : 1;
    const pc = lbPieces(hole, W, H), most = Math.PI * holes * holes / 4, near = lmEdt(inside, W, H).near;
    for (let i = 0; i < W * H; i++) { const q = pc.lab[i]; if (q && !pc.edge[q] && pc.size[q] < most && near[i] >= 0) paint(i, near[i], 255); }
  }
  if (specks >= 1) {
    const pc = lbPieces(insideOf(), W, H), most = Math.PI * specks * specks / 4;
    for (let i = 0; i < W * H; i++) { const q = pc.lab[i]; if (q && pc.size[q] < most) src[i * 4 + 3] = 0; }
    // (the soft rim of a dropped speck: half-covered pixels next to nothing that stays)
    const inside = insideOf(), toIn = lmEdt(inside, W, H);
    for (let i = 0; i < W * H; i++) if (!inside[i] && src[i * 4 + 3] && toIn.d[i] > 1.5) src[i * 4 + 3] = 0;
  }
  // grow or shrink the outline
  if (Math.abs(off) >= 0.25) {
    const inside = insideOf();
    if (off > 0) {
      const toIn = lmEdt(inside, W, H);
      for (let i = 0; i < W * H; i++) { if (inside[i]) continue; const cov = lbClamp(off - toIn.d[i] + 0.5, 0, 1), j = toIn.near[i]; if (cov > 0 && j >= 0) paint(i, j, 255 * cov); }
    } else {
      const outM = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) outM[i] = inside[i] ? 0 : 1;
      const toOut = lmEdt(outM, W, H);
      for (let i = 0; i < W * H; i++) { const o = i * 4 + 3; if (src[o]) src[o] = Math.min(src[o], 255 * lbClamp(toOut.d[i] + off - 0.5, 0, 1)); }
    }
  }
  if (soft >= 0.5) src = lbRoundBuf(src, W, H, soft);
  if (fea >= 0.5) {
    const f = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) f[i] = src[i * 4 + 3];
    lbBlur(f, W, H, fea / 1.7);
    // colours where the blur reaches past the shape: the nearest pixel's
    const inside = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) inside[i] = src[i * 4 + 3] ? 1 : 0;
    const near = lmEdt(inside, W, H).near;
    for (let i = 0; i < W * H; i++) { const o = i * 4; if (!src[o + 3] && near[i] >= 0) { const j = near[i] * 4; src[o] = src[j]; src[o + 1] = src[j + 1]; src[o + 2] = src[j + 2]; } src[o + 3] = f[i]; }
  }
  return lbOut(src, W, H, p, p);
}
const lbXY = ['X: along the layer\'s width', 'Y: along its height'];
// a seed button: a new random look
const lbSeedBtn = (v, redo) => pAction('reset', 'New variation: another random look (seed)', () => { checkpoint(); v.seed = (v.seed % 9973) + 1 + Math.floor(Math.random() * 97); redo(); });

/* ---------------- Generate ---------------- */
Object.assign(LMOD, {
  /* ----- Screw: copies turned round a point below the shape (a ring, a fan, a spiral with Screw) ----- */
  screw: {
    name: 'Screw', words: 'radial array revolve rotate around ring circle fan spiral lathe spin copies',
    icon: '<path d="M8 8.2a1.3 1.3 0 011.3 1.3 2.6 2.6 0 01-2.6 2.6A3.9 3.9 0 012.8 8.2 5.2 5.2 0 018 3a6.5 6.5 0 016.5 6.5"/>',
    clean: v => (v = v || {}, { steps: Math.round(lmN(v.steps, 8, 2, 128)), angle: lmN(v.angle, 360, -1440, 1440), radius: lmN(v.radius, 1.6, -10, 10), screw_offset: lmN(v.screw_offset, 0, -10, 10) }),
    reach: (v, W, H) => Math.abs(v.radius) * H * 2 + Math.abs(v.screw_offset) * H * Math.abs(v.angle) / 360 + Math.max(W, H),
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l);
      if (!F) return null;
      const full = Math.abs(v.angle) % 360 === 0, n = v.steps, step = v.angle / (full ? n : n - 1) * Math.PI / 180;
      const P = lbToP(F, 0, v.radius * 2 * F.hh), o0 = lbToP(F, 0, 0), o1 = lbToP(F, 0, -1), up = [o1[0] - o0[0], o1[1] - o0[1]];
      const ms = [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const th = step * i, cs = Math.cos(th), sn = Math.sin(th), lift = v.screw_offset * 2 * F.hh * (th / (2 * Math.PI)), sx = up[0] * lift - P[0], sy = up[1] * lift - P[1];
        const e = P[0] + cs * sx - sn * sy, f = P[1] + sn * sx + cs * sy;
        ms.push([cs, sn, e, f]);
        for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) { const X = cs * x - sn * y + e, Y = sn * x + cs * y + f; x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); }
      }
      const ox = -Math.floor(x0), oy = -Math.floor(y0), W = Math.ceil(x1) + ox, H = Math.ceil(y1) + oy;
      if (W * H > LM_MOST) return null;
      const c = stkCanvas(W, H), g = c.getContext('2d'), src = stkFrom(data, w, h);
      for (let i = n - 1; i >= 0; i--) { const [cs, sn, e, f] = ms[i]; g.setTransform(cs, sn, -sn, cs, e + ox, f + oy); g.drawImage(src, 0, 0); }
      return { canvas: c, ox, oy };
    },
    rows: (v, { live }) => [
      pSlider('leading', 'Steps: how many copies, the shape included', 2, 64, 1, () => v.steps, x => { v.steps = Math.round(x); live(); }, x => String(Math.round(x))),
      pSlider('turns', 'Angle: how far round the copies go (360: a full ring)', -720, 720, 5, () => v.angle, x => { v.angle = x; live(); }, x => Math.round(x) + '°'),
      pSlider('offy', 'Radius: how far below the shape the turning point is (sizes of its height; 0: its middle)', -5, 5, 0.05, () => v.radius, x => { v.radius = x; live(); }, x => (+x).toFixed(2) + '×'),
      pSlider('size', 'Screw: how far each full turn moves the copies outward (a spiral; sizes of its height)', -3, 3, 0.05, () => v.screw_offset, x => { v.screw_offset = x; live(); }, x => (+x).toFixed(2) + '×'),
    ],
  },
  /* ----- Build: only part of the shape shown, growing across, down, from the middle or piece by piece ----- */
  build: {
    // (out of the Add modifier menu, STK_SHELVES: Typegen has no timeline to build over; an old file's Build still draws)
    name: 'Build', words: 'reveal grow appear wipe progress dissolve pieces random',
    icon: '<rect x="2.5" y="9" width="3.3" height="4.5"/><rect x="6.35" y="6" width="3.3" height="7.5"/><rect x="10.2" y="2.5" width="3.3" height="11" stroke-dasharray="1.5 1.3"/>',
    clean: v => (v = v || {}, { factor: lmN(v.factor, 0.6, 0, 1), order: ['x', 'y', 'centre', 'random'].includes(v.order) ? v.order : 'x', use_reverse: lmB(v.use_reverse), piece: lmN(v.piece, 12, 1, 500), seed: Math.round(lmN(v.seed, 1, 1, 1e4)) }),
    reach: () => 0,
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l);
      if (!F || v.factor >= 1) return null;
      const { a, b, c, d, cu, cv, hw, hh } = F, out = new Uint8ClampedArray(data), ps = Math.max(1, lbDev(v.piece, k)), R = Math.hypot(hw, hh) || 1;
      const len = v.order === 'x' ? 2 * hw : v.order === 'y' ? 2 * hh : R;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        if (!out[o + 3]) continue;
        const u = a * (x + 0.5) + b * (y + 0.5) - cu, vv = c * (x + 0.5) + d * (y + 0.5) - cv;
        let key = v.order === 'x' ? (u + hw) / (2 * hw || 1) : v.order === 'y' ? (vv + hh) / (2 * hh || 1) : v.order === 'centre' ? Math.hypot(u, vv) / R : lbHash(Math.floor(u / ps), Math.floor(vv / ps), v.seed);
        if (v.use_reverse) key = 1 - key;
        const cov = v.order === 'random' ? (key < v.factor ? 1 : 0) : lbClamp((v.factor - key) * len + 0.5, 0, 1);
        out[o + 3] *= cov;
      }
      return lbOut(out, w, h, 0, 0);
    },
    rows: (v, { live, redo }) => [
      pSlider('opacity', 'Factor: how much of the shape is built', 0, 1, 0.01, () => v.factor, x => { v.factor = x; live(); }, x => Math.round(x * 100) + '%'),
      pSelect('offx', 'Order: which part comes first', [['x', 'Left to right'], ['y', 'Top to bottom'], ['centre', 'From the middle out'], ['random', 'Random pieces']], () => v.order, x => { v.order = x; fxRev++; redo(); }),
      pRow('turns', 'Reverse: the other way round', pToggle('turns', 'Reverse: build from the other end', () => v.use_reverse, x => { v.use_reverse = x; fxRev++; })),
      ...(v.order === 'random' ? [pSlider('size', 'Piece size (px at 100 %)', 1, 100, 1, () => v.piece, x => { v.piece = x; live(); }, x => Math.round(x) + ' px'), pRow('reset', 'Seed: which pieces come first', lbSeedBtn(v, redo))] : []),
    ],
  },
  /* ----- Facets: the shape rebuilt from flat pieces: blocks, triangles or cells (was Remesh, Decimate and the Triangles node) ----- */
  facets: {
    name: 'Facets', words: 'low poly lowpoly facets triangles triangulate mosaic voxel blocks pixelate pixel lego crystal polygon remesh decimate cells voronoi hexagon honeycomb stained glass',
    icon: '<path d="M8 2l5.5 4-2 7.5h-7l-2-7.5zM8 2 6.5 13.5M2.5 6l9 7.5"/>',
    // style: blocks (squares), triangles (each square split in two), cells (each point's nearest area: hexagons until
    // jittered). unit: size in px at 100 % or a share of the shape's smaller side. edge: 'cells' keeps whole pieces that are
    // covered enough (the outline turns into steps), 'shape' cuts them at the shape's own outline. colour: each piece its
    // mean colour, or the layer's own pixels kept inside it.
    clean: v => (v = v || {}, {
      style: ['blocks', 'triangles', 'cells'].includes(v.style) ? v.style : 'triangles', unit: v.unit === 'shape' ? 'shape' : 'px',
      size: lmN(v.size, 14, 1, 500), rel: lmN(v.rel, 0.12, 0.005, 1), angle: lmN(v.angle, 0, -90, 90), jitter: lmN(v.jitter, 0, 0, 1),
      edge: v.edge === 'shape' ? 'shape' : 'cells', fill: lmN(v.fill, 0.5, 0.02, 0.98), colour: v.colour === 'keep' ? 'keep' : 'flat',
      shade: lmN(v.shade, 0, 0, 1), gap: lmN(v.gap, 0, 0, 100), line: lmN(v.line, 0, 0, 1), lineSize: lmN(v.lineSize, 1, 0.25, 50), melt: lmN(v.melt, 0, 0, 1),
      seed: Math.round(lmN(v.seed, 1, 1, 1e4)) }),
    reach: (v, W, H) => (v.unit === 'shape' ? v.rel * Math.min(W, H) : v.size / Z100) * (1.5 + v.jitter),
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l);
      if (!F) return null;
      const s = v.unit === 'shape' ? Math.max(2, v.rel * 2 * Math.min(F.hw, F.hh)) : lbDev(v.size, k);
      if (s < 1.5) return null;
      const px = lbFacets(data, w, h, F, s, v, k);
      if (!px) return null;
      return v.melt > 0 ? lbRound(px, w, h, v.melt * s * 0.6) || lbOut(px, w, h, 0, 0) : lbOut(px, w, h, 0, 0);
    },
    rows: (v, { live, redo, tog }) => {
      const pct = x => Math.round(x * 100) + '%', pxf = x => (+x).toFixed(1) + ' px', sel = (icon, title, key, opts) => pSelect(icon, title, opts, () => v[key], x => { v[key] = x; fxRev++; redo(); });
      const sl = (icon, title, key, lo, hi, step, fmt) => pSlider(icon, title, lo, hi, step, () => v[key], x => { v[key] = x; live(); }, fmt);
      return [
        sel('canvas', 'Style: the kind of piece the shape is rebuilt from', 'style', [['blocks', 'Blocks'], ['triangles', 'Triangles'], ['cells', 'Cells (hexagons)']]),
        sel('size', 'Size measured in: px at 100 %, or a share of the shape (bigger shapes get bigger pieces)', 'unit', [['px', 'Pixels'], ['shape', 'Share of the shape']]),
        v.unit === 'px' ? sl('size', 'Size: how big each piece is (px at 100 %)', 'size', 1, 200, 0.5, pxf) : sl('size', 'Size: how big each piece is, as a share of the shape\'s smaller side', 'rel', 0.005, 1, 0.005, pct),
        sl('turns', 'Angle: the grid of pieces turned', 'angle', -90, 90, 1, x => Math.round(x) + '°'),
        sl('stipple', 'Jitter: the corners moved at random, so the pieces are uneven (a low-poly look)', 'jitter', 0, 1, 0.01, pct),
        sel('width', 'Edge: whole pieces (a stepped outline) or pieces cut at the shape\'s own outline', 'edge', [['cells', 'Whole pieces'], ['shape', 'Cut at the outline']]),
        ...(v.edge === 'cells' ? [sl('opacity', 'Fill: how much of a piece the shape must cover for it to stay', 'fill', 0.02, 0.98, 0.01, pct)] : []),
        sel('colour', 'Colour: each piece flat in its mean colour, or the layer\'s own pixels kept inside it', 'colour', [['flat', 'Flat per piece'], ['keep', 'Keep the pixels']]),
        sl('brightness', 'Shading: each piece lighter or darker at random, like lit facets', 'shade', 0, 1, 0.01, pct),
        sl('width', 'Gap: see-through space between the pieces (px at 100 %)', 'gap', 0, 40, 0.25, pxf),
        sl('stroke', 'Lines: dark lines along the edges of the pieces', 'line', 0, 1, 0.01, pct),
        ...(v.line > 0 ? [sl('size', 'Line width (px at 100 %)', 'lineSize', 0.25, 20, 0.25, pxf)] : []),
        sl('blur', 'Melt: the pieces rounded and run together into a blob', 'melt', 0, 1, 0.01, pct),
        ...(v.jitter > 0 || v.shade > 0 ? [pRow('reset', 'Seed: another random arrangement', lbSeedBtn(v, redo))] : []),
      ];
    },
  },
  /* ----- Smooth: corners rounded, gaps closed, specks and holes cleaned (was Subdivision Surface, Weld and Softer shape) ----- */
  smooth: {
    name: 'Smooth', words: 'subsurf subdivision smooth round rounded corners soft weld merge close gaps join bridge fill holes blob melt specks clean offset grow shrink expand contract chaikin',
    icon: '<rect x="2.5" y="2.5" width="11" height="11" stroke-dasharray="1.5 1.3"/><rect x="4" y="4" width="8" height="8" rx="3"/>',
    // every size in px at 100 %; worked in this order: close gaps (round inside corners), round outside corners (thin bits
    // go), fill holes, drop specks, grow / shrink, soften, feather
    clean: v => (v = v || {}, { inner: lmN(v.inner, 0, 0, 500), outer: lmN(v.outer, 0, 0, 500), holes: lmN(v.holes, 0, 0, 2000), specks: lmN(v.specks, 0, 0, 2000),
      offset: lmN(v.offset, 0, -200, 200), soften: lmN(v.soften, 6, 0, 500), feather: lmN(v.feather, 0, 0, 50) }),
    reach: v => (Math.max(v.inner, v.soften, v.offset, 0) + v.feather) / Z100 + 0.2,
    pass: (data, w, h, v, k) => lbSmooth(data, w, h, v, k),
    rows: (v, { live }) => {
      const pxf = x => (+x).toFixed(1) + ' px', sl = (icon, title, key, lo, hi, step) => pSlider(icon, title, lo, hi, step, () => v[key], x => { v[key] = x; live(); }, pxf);
      return [
        sl('blur', 'Soften: every corner and bump rounded off, inside and out (px at 100 %)', 'soften', 0, 120, 0.25),
        sl('size', 'Round outside corners: points rounded off, thin bits narrower than twice this go (px at 100 %)', 'outer', 0, 120, 0.25),
        sl('width', 'Close gaps: gaps and notches narrower than this closed, inside corners rounded (px at 100 %)', 'inner', 0, 120, 0.25),
        sl('opacity', 'Fill holes: holes smaller than this across are filled (px at 100 %)', 'holes', 0, 400, 0.5),
        sl('stipple', 'Remove specks: separate bits smaller than this across are taken away (px at 100 %)', 'specks', 0, 400, 0.5),
        sl('width', 'Grow / shrink: the whole outline moved out (more) or in (less) (px at 100 %)', 'offset', -60, 60, 0.25),
        sl('blur', 'Feather: a soft edge (px at 100 %)', 'feather', 0, 20, 0.25),
      ];
    },
  },
  /* ----- Wireframe: the shape as a grid of struts, with its edge ----- */
  wireframe: {
    name: 'Wireframe', words: 'wire grid mesh lattice lines struts edges cage net',
    icon: '<path d="M2.5 2.5h11v11h-11zM2.5 8h11M8 2.5v11M2.5 2.5l11 11"/>',
    clean: v => (v = v || {}, { thickness: lmN(v.thickness, 2, 0.25, 200), size: lmN(v.size, 20, 2, 2000), angle: lmN(v.angle, 0, -90, 90), use_boundary: v.use_boundary === undefined ? true : lmB(v.use_boundary), use_replace: v.use_replace === undefined ? true : lmB(v.use_replace) }),
    reach: () => 0,
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l);
      if (!F) return null;
      const { a, b, c, d, cu, cv } = F, th = Math.max(0.5, lbDev(v.thickness, k)), s = Math.max(2, lbDev(v.size, k)), an = v.angle * Math.PI / 180, ca = Math.cos(an), sa = Math.sin(an);
      const P = lbPadded(data, w, h, 0), toOut = v.use_boundary ? lmEdt(P.inside.map(x => 1 - x), w, h).d : null, out = new Uint8ClampedArray(data);
      const line = x => { const m = ((x % s) + s) % s; return Math.min(m, s - m); };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, o = i * 4;
        if (!data[o + 3]) continue;
        const u = a * (x + 0.5) + b * (y + 0.5) - cu, vv = c * (x + 0.5) + d * (y + 0.5) - cv;
        let cov = lbClamp(th / 2 - Math.min(line(u * ca + vv * sa), line(-u * sa + vv * ca)) + 0.5, 0, 1);
        if (toOut) cov = Math.max(cov, lbClamp(th - toOut[i] + 1, 0, 1));
        if (v.use_replace) out[o + 3] = data[o + 3] * cov;
        else for (let j = 0; j < 3; j++) out[o + j] = data[o + j] * (1 - 0.6 * cov);
      }
      return lbOut(out, w, h, 0, 0);
    },
    rows: (v, { live, tog }) => [
      pSlider('width', 'Thickness: how thick the wires are (px at 100 %)', 0.25, 40, 0.25, () => v.thickness, x => { v.thickness = x; live(); }, x => (+x).toFixed(2) + ' px'),
      pSlider('size', 'Cell size: the gap between wires (px at 100 %)', 2, 300, 1, () => v.size, x => { v.size = x; live(); }, x => Math.round(x) + ' px'),
      pSlider('turns', 'Angle: the grid turned', -90, 90, 1, () => v.angle, x => { v.angle = x; live(); }, x => Math.round(x) + '°'),
      pRow('outline', 'Boundary: a wire along the edge too; Replace original: only the wires (off: the shape stays, wires darker over it)',
        tog('outline', 'Boundary: a wire along the shape\'s edge', () => v.use_boundary, x => { v.use_boundary = x; }),
        tog('canvas', 'Replace original: only the wires show', () => v.use_replace, x => { v.use_replace = x; })),
    ],
  },
});

/* ---------------- Deform ---------------- */
Object.assign(LMOD, {
  /* ----- Displace: every pixel pushed by a noise texture ----- */
  displace: {
    name: 'Displace', words: 'noise rough distort jitter wobble texture grunge',
    icon: '<path d="M2 11c1.5-3 3-1 4.5-4s3 1 4 0 2-3 3.5-4"/><path d="M2 14h12" opacity=".5"/>',
    clean: v => (v = v || {}, { strength: lmN(v.strength, 8, -500, 500), size: lmN(v.size, 30, 1, 3000), direction: ['xy', 'x', 'y'].includes(v.direction) ? v.direction : 'xy', seed: Math.round(lmN(v.seed, 1, 1, 1e4)) }),
    reach: v => Math.abs(v.strength) / Z100,
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l), st = lbDev(v.strength, k), S = Math.max(0.5, lbDev(v.size, k)), dx = v.direction !== 'y', dy = v.direction !== 'x';
      if (!F || Math.abs(st) < 0.05) return null;
      return lbRemap(data, w, h, F, Math.abs(st) + 1, (u, vv, q) => {
        q[0] = dx ? u - st * (lbFbm(u / S, vv / S, v.seed) * 2 - 1) : u;
        q[1] = dy ? vv - st * (lbFbm(u / S + 31.7, vv / S - 17.3, v.seed + 101) * 2 - 1) : vv;
        return true;
      });
    },
    rows: (v, { live, redo }) => [
      pSlider('width', 'Strength: how far pixels are pushed (px at 100 %)', -100, 100, 0.5, () => v.strength, x => { v.strength = x; live(); }, x => (+x).toFixed(1) + ' px'),
      pSlider('size', 'Texture size: how big the bumps of the noise are (px at 100 %)', 1, 400, 1, () => v.size, x => { v.size = x; live(); }, x => Math.round(x) + ' px'),
      pSelect('offx', 'Direction: which way pixels are pushed', [['xy', 'Both ways'], ['x', lbXY[0]], ['y', lbXY[1]]], () => v.direction, x => { v.direction = x; fxRev++; }),
      pRow('reset', 'Seed: another noise', lbSeedBtn(v, redo)),
    ],
  },
  /* ----- Wave: ripples across, down, or out from the middle in rings ----- */
  wave: {
    name: 'Wave', words: 'ripple sine wavy water flag ocean rings',
    icon: '<path d="M1.5 8c1.6-3.5 3-3.5 4.3 0s2.7 3.5 4.3 0 3-3.5 4.4 0"/>',
    clean: v => (v = v || {}, { height: lmN(v.height, 6, -500, 500), width: lmN(v.width, 60, 2, 5000), use_x: v.use_x === undefined ? true : lmB(v.use_x), use_y: lmB(v.use_y), time_offset: lmN(v.time_offset, 0, 0, 1) }),
    reach: v => Math.abs(v.height) / Z100,
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l), A = lbDev(v.height, k), L = Math.max(1, lbDev(v.width, k)), ph = v.time_offset * 2 * Math.PI, wk = 2 * Math.PI / L;
      if (!F || Math.abs(A) < 0.05 || (!v.use_x && !v.use_y)) return null;
      return lbRemap(data, w, h, F, Math.abs(A) + 1, (u, vv, q) => {
        if (v.use_x && v.use_y) {
          const r = Math.hypot(u, vv);
          if (r < 1e-6) { q[0] = u; q[1] = vv; return true; }
          const rs = r - A * Math.sin(wk * r - ph);
          if (rs < 0) return false;
          q[0] = u * rs / r; q[1] = vv * rs / r;
        } else if (v.use_x) { q[0] = u; q[1] = vv - A * Math.sin(wk * u - ph); }
        else { q[0] = u - A * Math.sin(wk * vv - ph); q[1] = vv; }
        return true;
      });
    },
    rows: (v, { live, tog }) => [
      pSlider('offy', 'Height: how high the waves are (px at 100 %)', -100, 100, 0.5, () => v.height, x => { v.height = x; live(); }, x => (+x).toFixed(1) + ' px'),
      pSlider('width', 'Width: from one wave to the next (px at 100 %)', 2, 1000, 1, () => v.width, x => { v.width = x; live(); }, x => Math.round(x) + ' px'),
      pSlider('turns', 'Time offset: slides the waves along', 0, 1, 0.01, () => v.time_offset, x => { v.time_offset = x; live(); }, x => Math.round(x * 360) + '°'),
      pRow('offx', 'Motion: X waves run across, Y waves run down; both: rings from the middle',
        tog('offx', 'Motion X: waves run across', () => v.use_x, x => { v.use_x = x; }),
        tog('offy', 'Motion Y: waves run down', () => v.use_y, x => { v.use_y = x; })),
    ],
  },
  /* ----- Simple Deform: twist (a swirl round the middle), bend (into an arc), taper, stretch ----- */
  simpledeform: {
    name: 'Simple Deform', words: 'twist swirl bend arc curve taper stretch squash deform',
    icon: '<path d="M3 13.5c0-6 10-5 10-11"/><path d="M6 13.5c0-4.5 7-3.5 7-8.5" opacity=".5"/>',
    clean: v => (v = v || {}, { deform_method: ['twist', 'bend', 'taper', 'stretch'].includes(v.deform_method) ? v.deform_method : 'bend', angle: lmN(v.angle, 60, -720, 720), factor: lmN(v.factor, 0.5, -0.9, 4), deform_axis: v.deform_axis === 'y' ? 'y' : 'x' }),
    reach: (v, W, H) => Math.max(W, H) * (v.deform_method === 'stretch' || v.deform_method === 'taper' ? Math.abs(v.factor) / 2 + 0.1 : 0.6),
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l);
      if (!F) return null;
      const m = v.deform_method, sw = v.deform_axis === 'y', HU = sw ? F.hh : F.hw, HV = sw ? F.hw : F.hh, A = v.angle * Math.PI / 180, f = v.factor;
      const put = (q, U, V) => { if (sw) { q[0] = V; q[1] = U; } else { q[0] = U; q[1] = V; } return true; };
      if (m === 'twist') {
        const R = Math.hypot(F.hw, F.hh) || 1;
        if (Math.abs(A) < 1e-4) return null;
        return lbRemap(data, w, h, F, R - Math.min(F.hw, F.hh) + 2, (u, vv, q) => {
          const r = Math.hypot(u, vv), th = -A * Math.max(0, 1 - r / R), cs = Math.cos(th), sn = Math.sin(th);
          q[0] = cs * u - sn * vv; q[1] = sn * u + cs * vv; return true;
        });
      }
      if (m === 'bend') {
        if (Math.abs(A) < 1e-4 || HU <= 0) return null;
        const Rb = 2 * HU / A, s = Math.sign(Rb);
        return lbRemap(data, w, h, F, Math.max(F.hw, F.hh) + 2, (u, vv, q) => {
          const U = sw ? vv : u, V = sw ? u : vv, dx = U, dy = V + Rb, rho = s * Math.hypot(dx, dy), phi = Math.atan2(s * dx, s * dy);
          if (Math.abs(phi) > Math.PI) return false;
          return put(q, phi * Rb, rho - Rb);
        });
      }
      if (m === 'taper') {
        if (Math.abs(f) < 1e-3 || HU <= 0) return null;
        return lbRemap(data, w, h, F, Math.abs(f) * HV + 2, (u, vv, q) => {
          const U = sw ? vv : u, V = sw ? u : vv, g = 1 + f * U / HU;
          if (g < 0.05) return false;
          return put(q, U, V / g);
        });
      }
      if (Math.abs(f) < 1e-3) return null;
      const g = 1 + f, r = Math.sqrt(g);
      return lbRemap(data, w, h, F, Math.max(0, f) * HU + Math.max(0, 1 / r - 1) * HV + 2, (u, vv, q) => put(q, (sw ? vv : u) / g, (sw ? u : vv) * r));
    },
    rows(v, { live, redo }) {
      const ang = v.deform_method === 'twist' || v.deform_method === 'bend';
      return [
        pSelect('bend', 'Deform: twist swirls it round the middle, bend arcs it, taper narrows one end, stretch lengthens it', [['twist', 'Twist'], ['bend', 'Bend'], ['taper', 'Taper'], ['stretch', 'Stretch']], () => v.deform_method, x => { v.deform_method = x; fxRev++; redo(); }),
        ang ? pSlider('turns', 'Angle: how far it twists or bends', -360, 360, 1, () => v.angle, x => { v.angle = x; live(); }, x => Math.round(x) + '°')
          : pSlider('size', 'Factor: how much', -0.9, 3, 0.01, () => v.factor, x => { v.factor = x; live(); }, x => (+x).toFixed(2)),
        ...(v.deform_method === 'twist' ? [] : [pSelect('offx', 'Axis: which way it is bent, tapered or stretched', [['x', lbXY[0]], ['y', lbXY[1]]], () => v.deform_axis, x => { v.deform_axis = x; fxRev++; })]),
      ];
    },
  },
  /* ----- Cast: the outline pulled toward a circle or a square (or pushed away from it) ----- */
  cast: {
    name: 'Cast', words: 'spherize circle round bulge square box shape morph',
    icon: '<rect x="2.5" y="2.5" width="11" height="11" rx="1" stroke-dasharray="1.5 1.3"/><circle cx="8" cy="8" r="4.2"/>',
    clean: v => (v = v || {}, { factor: lmN(v.factor, 0.5, -1, 1), cast_type: v.cast_type === 'cuboid' ? 'cuboid' : 'sphere' }),
    reach: (v, W, H) => Math.abs(v.factor) * Math.max(W, H) / 2,
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l), f = v.factor;
      if (!F || Math.abs(f) < 1e-3) return null;
      const B = 360, rmax = new Float32Array(B), { a, b, c, d, cu, cv } = F;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] < 128) continue;
        for (const [px, py] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
          const u = a * px + b * py - cu, vv = c * px + d * py - cv, r = Math.hypot(u, vv), i = Math.floor((Math.atan2(vv, u) / (2 * Math.PI) + 1) * B) % B;
          if (r > rmax[i]) rmax[i] = r;
        }
      }
      if (!rmax.some(x => x > 0)) return null;
      for (let pass = 0; pass < B && rmax.some(x => !x); pass++) { const c0 = rmax.slice(); for (let i = 0; i < B; i++) if (!c0[i]) rmax[i] = Math.max(c0[(i + 1) % B], c0[(i + B - 1) % B]); }
      for (let pass = 0; pass < 2; pass++) { const c0 = rmax.slice(); for (let i = 0; i < B; i++) rmax[i] = (c0[(i + B - 1) % B] + 2 * c0[i] + c0[(i + 1) % B]) / 4; }
      const sq = th => Math.max(Math.abs(Math.cos(th)), Math.abs(Math.sin(th)));
      let R0 = 0;
      for (let i = 0; i < B; i++) R0 += v.cast_type === 'cuboid' ? rmax[i] * sq((i + 0.5) / B * 2 * Math.PI) : rmax[i];
      R0 /= B;
      const gain = new Float32Array(B);
      let pad = 0;
      for (let i = 0; i < B; i++) {
        const th = (i + 0.5) / B * 2 * Math.PI, T = v.cast_type === 'cuboid' ? R0 / sq(th) : R0;
        gain[i] = Math.max(0.05, 1 - f + f * T / Math.max(1e-3, rmax[i]));
        pad = Math.max(pad, (gain[i] - 1) * rmax[i]);
      }
      return lbRemap(data, w, h, F, pad + 2, (u, vv, q) => {
        const s = (Math.atan2(vv, u) / (2 * Math.PI) + 1) * B - 0.5, i0 = ((Math.floor(s) % B) + B) % B, fr = s - Math.floor(s), g = gain[i0] * (1 - fr) + gain[(i0 + 1) % B] * fr;
        q[0] = u / g; q[1] = vv / g; return true;
      });
    },
    rows: (v, { live }) => [
      pSlider('size', 'Factor: how far toward the shape (below 0: away from it)', -1, 1, 0.01, () => v.factor, x => { v.factor = x; live(); }, x => (+x).toFixed(2)),
      pSelect('canvas', 'Cast type: the shape it is pulled toward', [['sphere', 'Circle'], ['cuboid', 'Square']], () => v.cast_type, x => { v.cast_type = x; fxRev++; }),
    ],
  },
  /* ----- Warp: what is round one point pulled over to another ----- */
  warp: {
    name: 'Warp', words: 'pull push smudge liquify drag point bulge',
    icon: '<circle cx="4.5" cy="11.5" r="1.5"/><path d="M5.7 10.3c2-3 3.5-4.5 7-6.3M10 3.6l2.7.4-.6 2.6"/>',
    clean: v => (v = v || {}, { from: lmV2(v.from, [0, 0], -2, 2), to: lmV2(v.to, [0.4, 0], -2, 2), radius: lmN(v.radius, 0.6, 0.05, 4), strength: lmN(v.strength, 1, -2, 2) }),
    reach: (v, W, H) => Math.hypot((v.to[0] - v.from[0]) * W / 2, (v.to[1] - v.from[1]) * H / 2) * Math.abs(v.strength),
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l);
      if (!F) return null;
      const fu = v.from[0] * F.hw, fv = v.from[1] * F.hh, Du = (v.to[0] - v.from[0]) * F.hw * v.strength, Dv = (v.to[1] - v.from[1]) * F.hh * v.strength, R = v.radius * Math.max(F.hw, F.hh);
      if (Math.hypot(Du, Dv) < 0.1 || R < 1) return null;
      const fall = (u, vv) => { const s = 1 - Math.hypot(u - fu, vv - fv) / R; return s <= 0 ? 0 : s * s * (3 - 2 * s); };
      return lbRemap(data, w, h, F, Math.hypot(Du, Dv) + 2, (u, vv, q) => {
        let x = u, y = vv;
        for (let i = 0; i < 6; i++) { const g = fall(x, y); x = u - Du * g; y = vv - Dv * g; }
        q[0] = x; q[1] = y; return true;
      });
    },
    rows: (v, { live }) => [
      ...[0, 1].map(i => pSlider(i ? 'offy' : 'offx', 'From ' + lbXY[i].split(':')[0] + ': where the pull starts (-1 one edge, 0 the middle, 1 the other)', -1.5, 1.5, 0.01, () => v.from[i], x => { v.from[i] = x; live(); }, x => (+x).toFixed(2))),
      ...[0, 1].map(i => pSlider(i ? 'offy' : 'offx', 'To ' + lbXY[i].split(':')[0] + ': where it is pulled to', -1.5, 1.5, 0.01, () => v.to[i], x => { v.to[i] = x; live(); }, x => (+x).toFixed(2))),
      pSlider('size', 'Radius: how much round the point moves (sizes of the shape)', 0.05, 2, 0.01, () => v.radius, x => { v.radius = x; live(); }, x => (+x).toFixed(2) + '×'),
      pSlider('opacity', 'Strength: how far (below 0: pushed the other way)', -2, 2, 0.01, () => v.strength, x => { v.strength = x; live(); }, x => (+x).toFixed(2)),
    ],
  },
  /* ----- Explode: the shape broken into shards flying out from the middle, each turned ----- */
  explode: {
    name: 'Explode', words: 'shatter break pieces shards fracture blast burst scatter',
    icon: '<path d="M5.5 5.5 2.5 2.5M10.5 5.5l3-3M5.5 10.5l-3 3M10.5 10.5l3 3"/><rect x="6" y="6" width="4" height="4"/>',
    clean: v => (v = v || {}, { size: lmN(v.size, 24, 3, 2000), spread: lmN(v.spread, 0.35, 0, 4), rotation: lmN(v.rotation, 25, 0, 360), seed: Math.round(lmN(v.seed, 1, 1, 1e4)) }),
    reach: (v, W, H) => v.spread * Math.hypot(W, H) / 2 * 1.3 + v.size / Z100,
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l), s = Math.max(2, lbDev(v.size, k));
      if (!F || (v.spread <= 0 && v.rotation <= 0)) return null;
      const { a, b, c, d, cu, cv } = F, R = Math.hypot(F.hw, F.hh) || 1, lab = new Int32Array(w * h).fill(-1), ids = new Map(), P = [];
      const C = lbToP(F, 0, 0);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!data[(y * w + x) * 4 + 3]) continue;
        const u = (a * (x + 0.5) + b * (y + 0.5) - cu) / s, vv = (c * (x + 0.5) + d * (y + 0.5) - cv) / s, iu = Math.floor(u), iv = Math.floor(vv);
        let best = Infinity, bk = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const cx = iu + i, cy = iv + j, px = cx + 0.15 + 0.7 * lbHash(cx, cy, v.seed), py = cy + 0.15 + 0.7 * lbHash(cx, cy, v.seed + 53), dd = (px - u) ** 2 + (py - vv) ** 2;
          if (dd < best) { best = dd; bk = cx * 100003 + cy; }
        }
        let id = ids.get(bk);
        if (id === undefined) { id = P.length; ids.set(bk, id); P.push({ x0: x, y0: y, x1: x, y1: y, sx: 0, sy: 0, n: 0, key: bk }); }
        const p = P[id];
        lab[y * w + x] = id; p.x0 = Math.min(p.x0, x); p.y0 = Math.min(p.y0, y); p.x1 = Math.max(p.x1, x); p.y1 = Math.max(p.y1, y); p.sx += x + 0.5; p.sy += y + 0.5; p.n++;
      }
      if (!P.length) return null;
      const pad = Math.ceil(v.spread * R * 1.4 + s) + 2, W = w + 2 * pad, H = h + 2 * pad;
      if (W * H > LM_MOST) return null;
      const out = new Uint8ClampedArray(W * H * 4);
      for (let pid = 0; pid < P.length; pid++) {
        const p = P[pid], cx = p.sx / p.n, cy = p.sy / p.n, r1 = lbHash(p.key, 7, v.seed), r2 = lbHash(p.key, 11, v.seed);
        const tx = (cx - C[0]) * v.spread * (0.7 + 0.6 * r1), ty = (cy - C[1]) * v.spread * (0.7 + 0.6 * r1), an = (r2 * 2 - 1) * v.rotation * Math.PI / 180, cs = Math.cos(an), sn = Math.sin(an);
        let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
        for (const [x, y] of [[p.x0, p.y0], [p.x1 + 1, p.y0], [p.x0, p.y1 + 1], [p.x1 + 1, p.y1 + 1]]) {
          const X = cx + tx + cs * (x - cx) - sn * (y - cy), Y = cy + ty + sn * (x - cx) + cs * (y - cy);
          X0 = Math.min(X0, X); Y0 = Math.min(Y0, Y); X1 = Math.max(X1, X); Y1 = Math.max(Y1, Y);
        }
        for (let Y = Math.max(-pad, Math.floor(Y0)); Y < Math.min(h + pad, Math.ceil(Y1)); Y++) for (let X = Math.max(-pad, Math.floor(X0)); X < Math.min(w + pad, Math.ceil(X1)); X++) {
          const qx = X + 0.5 - cx - tx, qy = Y + 0.5 - cy - ty, sx = Math.floor(cx + cs * qx + sn * qy), sy = Math.floor(cy - sn * qx + cs * qy);
          if (sx < 0 || sy < 0 || sx >= w || sy >= h || lab[sy * w + sx] !== pid) continue;
          const si = (sy * w + sx) * 4, o = ((Y + pad) * W + X + pad) * 4;
          if (data[si + 3] <= out[o + 3]) continue;
          out[o] = data[si]; out[o + 1] = data[si + 1]; out[o + 2] = data[si + 2]; out[o + 3] = data[si + 3];
        }
      }
      return lbOut(out, W, H, pad, pad);
    },
    rows: (v, { live, redo }) => [
      pSlider('size', 'Piece size: how big the shards are (px at 100 %)', 3, 300, 1, () => v.size, x => { v.size = x; live(); }, x => Math.round(x) + ' px'),
      pSlider('offx', 'Spread: how far the shards fly out (sizes of the shape)', 0, 2, 0.01, () => v.spread, x => { v.spread = x; live(); }, x => (+x).toFixed(2) + '×'),
      pSlider('turns', 'Rotation: how much each shard turns, at most', 0, 180, 1, () => v.rotation, x => { v.rotation = x; live(); }, x => Math.round(x) + '°'),
      pRow('reset', 'Seed: another way of breaking', lbSeedBtn(v, redo)),
    ],
  },
});
