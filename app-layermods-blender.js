/* Typegen app: more of Blender's modifiers in a layer's Effects stack (Add modifier › Generate and Deform), beside Array,
   Mirror and Solidify (app-layermods.js; this file adds LMOD entries that bring their own pass, reach and rows). Each
   works on the pixels of everything above it in the stack, in the layer's own axes (a turned layer's waves turn with
   it), and the ones below get its result. Generate: Screw (copies turned round a point), Build (shown part by part),
   Remesh (blocks / smooth blob), Subdivision Surface (corners rounded), Decimate (low-poly facets), Weld (gaps closed),
   Wireframe (a grid of struts and the edge). Deform: Displace (noise), Wave, Simple Deform (twist, bend, taper,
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
function lbFrame(data, w, h, t, l) {
  const ax = lmAxes(t, l), e = lmExtent(data, w, h, ax);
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
  const p = Math.ceil(r) + 2, P = lbPadded(data, w, h, p), { W, H, src, inside } = P;
  if (W * H > LM_MOST || !P.any) return null;
  const f = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) f[i] = src[i * 4 + 3] / 255;
  const rb = lbBlur(f, W, H, r / 1.7), sigma = Math.sqrt(3 * (((2 * rb + 1) ** 2 - 1) / 12)), slope = Math.sqrt(2 * Math.PI) * sigma;
  const near = lmEdt(inside, W, H).near, out = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const cov = lbClamp((f[i] - 0.5) * slope + 0.5, 0, 1);
    if (cov <= 0) continue;
    const j = inside[i] ? i : near[i];
    if (j < 0) continue;
    out[i * 4] = src[j * 4]; out[i * 4 + 1] = src[j * 4 + 1]; out[i * 4 + 2] = src[j * 4 + 2]; out[i * 4 + 3] = 255 * cov;
  }
  return lbOut(out, W, H, p, p);
}
// the shape cut into cells s device px wide along its own axes (tri: each cell split into two triangles, the diagonal
// turning cell by cell); a cell at least half covered is filled with its mean colour, the rest is empty
function lbCells(data, w, h, F, s, tri) {
  const { a, b, c, d, cu, cv, hw, hh } = F, nu = Math.ceil(2 * hw / s) + 2, nv = Math.ceil(2 * hh / s) + 2, per = tri ? 2 : 1, N = nu * nv * per;
  if (N > 4e6) return null;
  const cnt = new Float32Array(N), sa = new Float32Array(N), sr = new Float32Array(N), sg = new Float32Array(N), sb = new Float32Array(N), at = new Int32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5, py = y + 0.5, U = (a * px + b * py - cu + hw) / s + 0.5, V = (c * px + d * py - cv + hh) / s + 0.5;
    const iu = Math.floor(U), iv = Math.floor(V), i = y * w + x;
    if (iu < 0 || iv < 0 || iu >= nu || iv >= nv) { at[i] = -1; continue; }
    const fu = U - iu, fv = V - iv, sub = !tri ? 0 : ((iu + iv) & 1) ? (fu > fv ? 1 : 0) : (fu + fv < 1 ? 0 : 1), cell = (iv * nu + iu) * per + sub, o = i * 4, A = data[o + 3];
    at[i] = cell; cnt[cell]++; sa[cell] += A; sr[cell] += data[o] * A; sg[cell] += data[o + 1] * A; sb[cell] += data[o + 2] * A;
  }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const cell = at[i];
    if (cell < 0 || sa[cell] < cnt[cell] * 127.5) continue;
    const o = i * 4;
    out[o] = sr[cell] / sa[cell]; out[o + 1] = sg[cell] / sa[cell]; out[o + 2] = sb[cell] / sa[cell]; out[o + 3] = 255;
  }
  return out;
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
  /* ----- Remesh: the shape rebuilt from blocks (voxels), square or melted smooth ----- */
  remesh: {
    name: 'Remesh', words: 'voxel blocks pixelate pixel lego mosaic smooth blob melt',
    icon: '<path d="M2.5 2.5h11v11h-11zM6.2 2.5v11M9.8 2.5v11M2.5 6.2h11M2.5 9.8h11"/>',
    clean: v => (v = v || {}, { mode: v.mode === 'smooth' ? 'smooth' : 'blocks', voxel_size: lmN(v.voxel_size, 10, 1, 500) }),
    reach: v => v.voxel_size / Z100,
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l), s = lbDev(v.voxel_size, k);
      if (!F || s < 1.5) return null;
      const px = lbCells(data, w, h, F, s, false);
      if (!px) return null;
      return v.mode === 'smooth' ? lbRound(px, w, h, s * 0.6) : lbOut(px, w, h, 0, 0);
    },
    rows: (v, { live, redo }) => [
      pSelect('canvas', 'Mode: square blocks, or blocks melted smooth', [['blocks', 'Blocks'], ['smooth', 'Smooth']], () => v.mode, x => { v.mode = x; fxRev++; redo(); }),
      pSlider('size', 'Voxel size: how big each block is (px at 100 %)', 1, 120, 0.5, () => v.voxel_size, x => { v.voxel_size = x; live(); }, x => (+x).toFixed(1) + ' px'),
    ],
  },
  /* ----- Subdivision Surface: corners and bumps rounded off, more with each level ----- */
  subsurf: {
    name: 'Subdivision Surface', words: 'subsurf smooth round corners soft rounded catmull',
    icon: '<rect x="2.5" y="2.5" width="11" height="11" stroke-dasharray="1.5 1.3"/><rect x="4" y="4" width="8" height="8" rx="3"/>',
    clean: v => (v = v || {}, { levels: Math.round(lmN(v.levels, 2, 1, 6)) }),
    reach: () => 0.2,
    pass: (data, w, h, v, k) => lbRound(data, w, h, lbDev(1.5 * 2 ** (v.levels - 1), k)),
    rows: (v, { live }) => [pSlider('blur', 'Levels: how round (each level doubles it)', 1, 6, 1, () => v.levels, x => { v.levels = Math.round(x); live(); }, x => String(Math.round(x)))],
  },
  /* ----- Decimate: fewer, bigger faces: the shape as flat low-poly triangles ----- */
  decimate: {
    name: 'Decimate', words: 'low poly lowpoly facets triangles simplify crystal polygon',
    icon: '<path d="M8 2l5.5 4-2 7.5h-7l-2-7.5zM8 2 6.5 13.5M2.5 6l9 7.5"/>',
    clean: v => (v = v || {}, { ratio: lmN(v.ratio, 0.6, 0.02, 1) }),
    reach: () => 0,
    pass(data, w, h, v, k, t, l) {
      const F = lbFrame(data, w, h, t, l);
      if (!F || v.ratio >= 1) return null;
      const s = Math.max(2, Math.min(F.hw, F.hh) * 2 * 0.45 * (1 - v.ratio) ** 1.5), px = lbCells(data, w, h, F, s, true);
      return px ? lbOut(px, w, h, 0, 0) : null;
    },
    rows: (v, { live }) => [pSlider('size', 'Ratio: how much detail is kept (1: all, lower: bigger facets)', 0.02, 1, 0.01, () => v.ratio, x => { v.ratio = x; live(); }, x => (+x).toFixed(2))],
  },
  /* ----- Weld: gaps and notches narrower than the distance closed up ----- */
  weld: {
    name: 'Weld', words: 'merge close gaps join fill holes bridge',
    icon: '<circle cx="4.8" cy="8" r="2.8"/><circle cx="11.2" cy="8" r="2.8"/><path d="M7 8h2" stroke-width="2.4"/>',
    clean: v => (v = v || {}, { merge_threshold: lmN(v.merge_threshold, 6, 0.5, 500) }),
    reach: () => 0,
    pass(data, w, h, v, k) {
      const r = lbDev(v.merge_threshold, k);
      if (r < 0.5) return null;
      const p = Math.ceil(r) + 2, P = lbPadded(data, w, h, p), { W, H, src, inside } = P;
      if (W * H > LM_MOST || !P.any) return null;
      const toIn = lmEdt(inside, W, H), outG = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) outG[i] = toIn.d[i] <= r ? 0 : 1;
      const toOut = lmEdt(outG, W, H);
      for (let i = 0; i < W * H; i++) {
        if (inside[i] || outG[i]) continue;
        const cov = lbClamp(toOut.d[i] - r + 0.5, 0, 1), j = toIn.near[i], o = i * 4;
        if (cov <= 0 || j < 0) continue;
        const A = 255 * cov;
        if (A <= src[o + 3]) continue;
        src[o] = src[j * 4]; src[o + 1] = src[j * 4 + 1]; src[o + 2] = src[j * 4 + 2]; src[o + 3] = A;
      }
      return lbOut(src, W, H, p, p);
    },
    rows: (v, { live }) => [pSlider('width', 'Distance: gaps narrower than this are closed (px at 100 %)', 0.5, 100, 0.5, () => v.merge_threshold, x => { v.merge_threshold = x; live(); }, x => (+x).toFixed(1) + ' px')],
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
