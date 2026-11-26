/* Typegen app: 3D Model, a modifier in any layer's Effects stack (Add modifier › Surface), outside 3D frames: the layer
   made into a real 3D object on the design, live, turned with the same rotate gizmo as Volume (app-volgizmo.js: the rings,
   R then X / Y / Z). A picture's own depth map gives the relief (worked out the first time, as Layer Style › Depth Map
   does); a drawing, a text or a shape is blown up from its outline alone. Back: Mirrored (a full object, blown up like a
   balloon), Solid (a hard-surface object: an even slab with the depth map's whole shape on it, upright walls, a bevel of
   size and steps), Open (the front only: a whole photo as a relief), Flat; Auto picks Mirrored for a cut-out, a drawing or a
   text, Open for a whole photo. The relief is never capped. What the grid is too coarse to hold (the depth map's finer
   shapes, the picture's own grain) goes into a normal map (`dmodNormals`, Surface detail).
   The mesh is TGDepthMesh's (depthmesh.js), the same as Depth Map › 3D Model's; it is kept by the picture and its settings,
   so a turn, a light or a zoom builds nothing. It wears what is above it in the stack (an adjustment, a brush's grain).
   Modifiers after it work on the picture of the object (a Drop Shadow under it).
   Data: a stack entry { type: 'depth3d', on, v }, an LMOD entry (app-layermods.js). Shares one scope with the other app
   files: classic scripts, loaded in order by index.html (see app.js). */
'use strict';

/* ---------------- the mesh ---------------- */
const DMOD_MESH = new Map(), DMOD_TEX = new Map();
const dmodDropNrm = m => { if (m && m.nrm) TGGL3D.dropTexture(m.nrm.canvas); };
const dmodSmall = { w: 420 };            // the outline is read off at most this many pixels on its long side
const dmodKeep = (map, key, make, most, drop) => {
  if (map.has(key)) { const v = map.get(key); map.delete(key); map.set(key, v); return v; }
  const v = make();
  map.set(key, v);
  while (map.size > most) { const k = map.keys().next().value; if (drop) drop(map.get(k)); map.delete(k); }
  return v;
};
// the picture's depth map may be used: the layer is a picture whose shape here is still its own (its proportions match)
function dmodDepth(l, F) {
  if (!depthIsPic(l) || !depthReady(l) || meshOf(l) || warpOf(l)) return null;
  const f = depthFull(l.media.id);
  if (!f) return null;
  const m = dmMask(l, f);
  let x0 = 0, y0 = 0, x1 = f.w, y1 = f.h;
  if (m) {
    x0 = f.w; y0 = f.h; x1 = y1 = 0;
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (m.data[y * f.w + x] >= 0.03) { if (x < x0) x0 = x; if (x + 1 > x1) x1 = x + 1; if (y < y0) y0 = y; if (y + 1 > y1) y1 = y + 1; }
    if (x1 <= x0 || y1 <= y0) return null;
  }
  const have = F.hw / F.hh, want = (x1 - x0) / f.w * l.w / ((y1 - y0) / f.h * l.h);
  return Math.abs(have / want - 1) < 0.08 ? { f, box: [x0, y0, x1, y1], cut: !!m } : null;
}
// the layer stood up (its own axes), at most `most` pixels on its long side; its picture in a canvas
function dmodUpright(data, w, h, F, most) {
  const q = Math.min(1, most / Math.max(2 * F.hw, 2 * F.hh, 1)), W = Math.max(2, Math.round(2 * F.hw * q)), H = Math.max(2, Math.round(2 * F.hh * q)), c = stkCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.setTransform(F.a * q, F.c * q, F.b * q, F.d * q, (F.hw - F.cu) * q, (F.hh - F.cv) * q);
  g.drawImage(stkFrom(data, w, h), 0, 0);
  return c;
}
// the mesh for this pass, its points centred, 2 x 2 in its own width and height (z in half heights), or null
function dmodMesh(data, w, h, F, v, l, sig) {
  const D = dmodDepth(l, F), set = [v.back, v.strength, v.smooth, v.cut, v.tear, v.body, v.rim, v.base, v.bevel, v.steps].join(',');
  const flip = l.kind === 'media' ? [!!l.flipX, !!l.flipY] : [false, false];
  const key = (D ? 'pic|' + l.media.id + '|' + JSON.stringify([maskVer, l.mask || null, flip, D.f.w, D.f.h]) : 'px|' + sig + '|' + w + 'x' + h) + '|' + set + '|';
  // (a setting being dragged: a coarse one; a turn uses the one that is there)
  const res = fxLive.on && v.res > 96 && !DMOD_MESH.has(key + v.res) ? 96 : v.res;
  return dmodKeep(DMOD_MESH, key + res, () => {
    let depth, mask, aspect;
    if (D) {
      // (the depth map and the mask cut to what shows, turned over as the picture is)
      const [x0, y0, x1, y1] = D.box, cw2 = x1 - x0, ch2 = y1 - y0, m = dmMask(l, D.f), cut = src => {
        const out = new Float32Array(cw2 * ch2);
        for (let y = 0; y < ch2; y++) for (let x = 0; x < cw2; x++) out[y * cw2 + x] = src[(y0 + (flip[1] ? ch2 - 1 - y : y)) * D.f.w + x0 + (flip[0] ? cw2 - 1 - x : x)];
        return { w: cw2, h: ch2, data: out };
      };
      depth = cut(D.f.data); mask = m ? cut(m.data) : null; aspect = F.hw / F.hh;
    } else {
      const c = dmodUpright(data, w, h, F, dmodSmall.w), px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, a = new Float32Array(c.width * c.height);
      let holes = false;
      for (let i = 0; i < a.length; i++) { a[i] = px[i * 4 + 3] / 255; if (px[i * 4 + 3] < 128) holes = true; }
      mask = { w: c.width, h: c.height, data: a }; depth = { w: 1, h: 1, data: new Float32Array([1]) }; aspect = F.hw / F.hh;
      if (!holes && depthIsPic(l)) mask = null;
    }
    const back = v.back === 'auto' ? (mask ? 'mirror' : D ? 'open' : 'mirror') : v.back;
    // (room round it, so an outline that runs along the edge can round off there)
    const pad = t => { if (!t) return null; const n = Math.max(2, Math.round(Math.max(t.w, t.h) * 0.03)), W = t.w + 2 * n, H = t.h + 2 * n, out = new Float32Array(W * H); for (let y = 0; y < t.h; y++) out.set(t.data.subarray(y * t.w, (y + 1) * t.w), (y + n) * W + n); return { w: W, h: H, data: out, n, fx: W / t.w, fy: H / t.h }; };
    const whole = back === 'mirror' || back === 'solid';
    let box = mask;
    if (whole) { if (!box) { box = { w: depth.w > 1 ? depth.w : 200, h: depth.w > 1 ? depth.h : Math.max(2, Math.round(200 / aspect)), data: null }; box.data = new Float32Array(box.w * box.h).fill(1); } box = pad(box); if (depth.w > 1) { const dn = pad(depth); depth = { w: dn.w, h: dn.h, data: dn.data }; } }
    const as = whole ? aspect * box.fx / box.fy : aspect;
    const m = TGDepthMesh.build(depth, { ...v, back, res, aspect: as, mask: box });
    if (!m) return null;
    const P = m.pos, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], ul = [Infinity, Infinity], uh = [-Infinity, -Infinity];
    for (let i = 0; i < P.length; i++) { const c = i % 3; if (P[i] < lo[c]) lo[c] = P[i]; if (P[i] > hi[c]) hi[c] = P[i]; }
    for (let i = 0; i < m.uv.length; i++) { const c = i % 2; if (m.uv[i] < ul[c]) ul[c] = m.uv[i]; if (m.uv[i] > uh[c]) uh[c] = m.uv[i]; }
    const mid = lo.map((x, c) => (x + hi[c]) / 2), hx = (hi[0] - lo[0]) / 2 || 1, hy = (hi[1] - lo[1]) / 2 || 1, pos = new Float32Array(P.length), uv = new Float32Array(m.uv.length);
    for (let i = 0; i < P.length; i += 3) { pos[i] = (P[i] - mid[0]) / hx; pos[i + 1] = (P[i + 1] - mid[1]) / hy; pos[i + 2] = (P[i + 2] - mid[2]) / hy; }
    for (let i = 0; i < uv.length; i++) { const c = i % 2; uv[i] = (m.uv[i] - ul[c]) / (uh[c] - ul[c] || 1); }
    return { pos, idx: m.idx, uv, back, deep: (hi[2] - lo[2]) / 2 / hy, src: depth.w > 1 ? depth : null, ul, uh, cols: m.cols, aspect: as };
  }, 10, dmodDropNrm);
}
// the picture it wears, stood up, its colours running on past the outline (so no see-through or fringe shows at the edge)
function dmodTexture(data, w, h, F, sig) {
  return dmodKeep(DMOD_TEX, sig + '|' + w + 'x' + h + '|' + F.a.toFixed(3) + ',' + F.b.toFixed(3), () => {
    const src = dmodUpright(data, w, h, F, 2048), c = stkCanvas(src.width, src.height), g = c.getContext('2d'), e = Math.max(1, Math.min(c.width, c.height) * 0.003);
    g.imageSmoothingQuality = 'high';
    for (let f = 64; f >= 4; f /= 2) {
      const t = stkCanvas(Math.ceil(c.width / f), Math.ceil(c.height / f)), tg = t.getContext('2d');
      tg.imageSmoothingQuality = 'high'; tg.drawImage(src, 0, 0, t.width, t.height);
      for (let q = 0; q < 6; q++) g.drawImage(t, 0, 0, c.width, c.height);
    }
    for (const r of [3, 2, 1]) for (let q = 0; q < 12; q++) g.drawImage(src, Math.cos(q * Math.PI / 6) * r * e, Math.sin(q * Math.PI / 6) * r * e);
    g.drawImage(src, 0, 0);
    return c;
  }, 6, c => TGGL3D.dropTexture(c));
}

// The normal map: what the grid is too coarse to hold, in the picture's own place (as the texture): the depth map's shapes
// finer than about a cell, and the picture's grain (its lightness less a blur of it: lighter reads raised). Kept on the mesh,
// per texture and Depth; its strength is the renderer's (Surface detail), so that slider makes nothing.
function dmodNormals(m, tex, strength) {
  if (m.nrm && m.nrm.tex === tex && m.nrm.strength === strength) return m.nrm.canvas;
  dmodDropNrm(m);
  const q = Math.min(1, 1024 / Math.max(tex.width, tex.height)), W = Math.max(4, Math.round(tex.width * q)), H = Math.max(4, Math.round(tex.height * q));
  const c = stkCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(tex, 0, 0, W, H);
  const img = g.getImageData(0, 0, W, H), px = img.data, n = W * H, h = new Float32Array(n), L = new Float32Array(n);
  const blur = (a, r) => {                 // (three box blurs, rows then columns)
    const s = Float32Array.from(a), t = new Float32Array(n);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < H; y++) { let acc = 0; const o = y * W; for (let x = -r; x <= r; x++) acc += s[o + Math.min(W - 1, Math.max(0, x))]; for (let x = 0; x < W; x++) { t[o + x] = acc / (2 * r + 1); acc += s[o + Math.min(W - 1, x + r + 1)] - s[o + Math.max(0, x - r)]; } }
      for (let x = 0; x < W; x++) { let acc = 0; for (let y = -r; y <= r; y++) acc += t[Math.min(H - 1, Math.max(0, y)) * W + x]; for (let y = 0; y < H; y++) { s[y * W + x] = acc / (2 * r + 1); acc += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x]; } }
    }
    return s;
  };
  // spacing of the map's pixels in picture heights, and where each falls in the mesh's own depth grid (U, V: 0..1, V down)
  const u0 = m.ul[0], u1 = m.uh[0], v0 = 1 - m.uh[1], v1 = 1 - m.ul[1], dx = (u1 - u0) * m.aspect / W, dy = (v1 - v0) / H;
  for (let i = 0; i < n; i++) L[i] = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255;
  const Lb = blur(L, Math.max(2, Math.round(Math.max(W, H) * 0.008)));
  for (let i = 0; i < n; i++) h[i] = (L[i] - Lb[i]) * 0.004;
  if (m.src && strength > 0) {
    const S = m.src, D = S.data, dep = new Float32Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const U = Math.min(1, Math.max(0, u0 + (x + 0.5) / W * (u1 - u0))) * (S.w - 1), V = Math.min(1, Math.max(0, v0 + (y + 0.5) / H * (v1 - v0))) * (S.h - 1);
      const X0 = Math.floor(U), Y0 = Math.floor(V), X1 = Math.min(S.w - 1, X0 + 1), Y1 = Math.min(S.h - 1, Y0 + 1), fx = U - X0, fy = V - Y0;
      dep[y * W + x] = (D[Y0 * S.w + X0] * (1 - fx) + D[Y0 * S.w + X1] * fx) * (1 - fy) + (D[Y1 * S.w + X0] * (1 - fx) + D[Y1 * S.w + X1] * fx) * fy;
    }
    const cell = W / (m.cols * (u1 - u0) || 1), low = blur(dep, Math.max(1, Math.round(cell * 0.8)));
    for (let i = 0; i < n; i++) h[i] += (dep[i] - low[i]) * strength;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, a = h[y * W + Math.max(0, x - 1)], b = h[y * W + Math.min(W - 1, x + 1)], t = h[Math.max(0, y - 1) * W + x], d = h[Math.min(H - 1, y + 1) * W + x];
    const nx = -(b - a) / (2 * dx), ny = (d - t) / (2 * dy), k = 1 / Math.hypot(nx, ny, 1);
    px[i * 4] = (nx * k * 0.5 + 0.5) * 255; px[i * 4 + 1] = (ny * k * 0.5 + 0.5) * 255; px[i * 4 + 2] = (k * 0.5 + 0.5) * 255; px[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  m.nrm = { tex, strength, canvas: c };
  return c;
}

/* ---------------- drawing ---------------- */
// the quaternion of a turn given as a function of a point
function dmodQuat(turn) {
  const a = turn(1, 0, 0), b = turn(0, 1, 0), c = turn(0, 0, 1), [m00, m10, m20] = a, [m01, m11, m21] = b, [m02, m12, m22] = c, tr = m00 + m11 + m22;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; return [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; return [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2; return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
}
function dmodPass(data, w, h, v, k, t, l) {
  if (!TGGL3D.available()) return null;
  // (a picture waiting for its depth map stays as it is; one without any is shown blown up once it is a cut-out)
  if (depthIsPic(l) && !depthReady(l)) { dmodLoad(l); if (!dmCut(l)) return null; }
  const F = lbFrame(data, w, h, t, l);
  if (!F || F.hw < 1 || F.hh < 1) return null;
  const sig = stkSig(data), m = dmodMesh(data, w, h, F, v, l, sig);
  if (!m) return null;
  const tex = dmodTexture(data, w, h, F, sig);
  // everything in units of the shape's half height; the layer's own turn first, then the modifier's
  const S = F.hh, sx = F.hw / F.hh, th = Math.atan2(F.b, F.a), c0 = Math.cos(th), s0 = Math.sin(th), own = TGVolume.orient(v);
  const turn = (x, y, z) => own(x * c0 + y * s0, -x * s0 + y * c0, z);
  const R = Math.hypot(sx, 1, m.deep), dist = v.persp > 0 ? R * (1.15 + 18 * Math.pow(1 - v.persp / 100, 2)) + R * 0.6 : 0;
  // where its points land (units): the picture's room
  let bx = 0, by = 0;
  const A = turn(1, 0, 0), B = turn(0, 1, 0), C = turn(0, 0, 1);
  for (let i = 0; i < m.pos.length; i += 3) {
    const x = m.pos[i] * sx, y = m.pos[i + 1], z = m.pos[i + 2], Z = A[2] * x + B[2] * y + C[2] * z, q = dist ? dist / Math.max(dist * 0.15, dist - Z) : 1;
    bx = Math.max(bx, Math.abs((A[0] * x + B[0] * y + C[0] * z) * q)); by = Math.max(by, Math.abs((A[1] * x + B[1] * y + C[1] * z) * q));
  }
  const hwPx = Math.ceil(bx * S) + 2, hhPx = Math.ceil(by * S) + 2, W = 2 * hwPx, H = 2 * hhPx;
  if (W * H > LM_MOST) return null;
  const q = Math.min(1, 4096 / Math.max(W, H)), over = !fxLive.on && Math.max(W, H) * q <= 2048 ? 2 : 1, rw = Math.max(1, Math.round(W * q * over)), rh = Math.max(1, Math.round(H * q * over));
  // the camera looks straight down on it, a unit at the middle S pixels long: ortho, or as near as Perspective says
  const wide = Math.max(W, H) / S, SPAN = 36, cam = dist ? { lens: dist * 2 * SPAN / wide, dist, ortho: false } : { lens: 50, dist: wide * 50 / (2 * SPAN), ortho: true };
  const obj = { id: 'depth3d', type: 'mesh', pos: [0, 0, 0], rot: dmodQuat(turn), scale: [sx, 1, 1], color: '#ffffff', rough: 1 - v.shine / 100 * 0.8, smooth: true, image: { canvas: tex }, mesh: m };
  if (v.surface > 0) obj.maps = { normal: { canvas: dmodNormals(m, tex, v.strength), scale: v.surface } };
  const shot = TGGL3D.render({ objects: [obj], background: null, light: { type: 'sun', azimuth: v.light, elevation: v.height, strength: v.power / 100 } },
    { target: [0, 0, 0], rot: [0, 0, 0, 1], zoom: 1, near: 0.01, far: 1000, ...cam }, rw, rh, { scale: 1 });
  if (!shot) return null;
  const out = stkCanvas(W, H), g = out.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(shot, 0, 0, rw, rh, 0, 0, W, H);
  const mid = lbToP(F, 0, 0), ox = Math.round(hwPx - mid[0]), oy = Math.round(hhPx - mid[1]);
  return { canvas: out, ox, oy };
}
// a picture's depth map read back from storage, once; worked out (a model download the first time) only when asked
const DMOD_WAIT = new Set();
const dmodFresh = () => { FX_CACHE.clear(); FX_CHAIN.clear(); FX_LAST.clear(); fxRev++; draw(); };
function dmodLoad(l) {
  const id = l.media.id;
  if (DMOD_WAIT.has(id)) return;
  DMOD_WAIT.add(id);
  depthOf(id).then(m => { if (m) dmodFresh(); });
}
function dmodDetect(l) {
  return detectDepth(l).then(ok => { if (ok) dmodFresh(); stkFill(); return ok; });
}

/* ---------------- the modifier ---------------- */
const DMOD_LOOKS = [
  ['Front', { tilt: 0, turn: 0, spin: 0, persp: 0 }], ['Three quarter', { tilt: 12, turn: -32, spin: 0, persp: 35 }], ['Other side', { tilt: 12, turn: 32, spin: 0, persp: 35 }],
  ['Side', { tilt: 4, turn: -75, spin: 0, persp: 30 }], ['Back', { tilt: 8, turn: 160, spin: 0, persp: 30 }], ['From above', { tilt: 42, turn: -20, spin: 0, persp: 40 }],
];
LMOD.depth3d = {
  name: '3D Model', words: 'depth map volume volumize relief inflate balloon 3d object model photo picture turn rotate mesh',
  icon: '<circle cx="8" cy="8" r="5.8"/><path d="M8 2.2c-3 3.4-3 8.2 0 11.6M2.4 6.6c3.5 2 7.700 2 11.200 0"/>',
  clean: v => {
    v = v && typeof v === 'object' ? v : {};
    const N = (k, d, lo, hi) => lmN(v[k], d, lo, hi), m = TGDepthMesh.clean(v);
    return { back: ['auto', 'mirror', 'solid', 'open', 'flat'].includes(v.back) ? v.back : 'auto', strength: N('strength', 0.35, 0, 3), res: Math.round(N('res', 256, 32, 512)), smooth: Math.round(N('smooth', 1, 0, 8)),
      cut: m.cut, tear: m.tear, body: m.body, rim: m.rim, base: m.base, bevel: m.bevel, steps: m.steps, surface: N('surface', 1, 0, 3), tilt: N('tilt', 10, -180, 180), turn: N('turn', -30, -180, 180), spin: N('spin', 0, -180, 180), persp: N('persp', 30, 0, 100),
      light: N('light', 135, -180, 180), height: N('height', 50, 0, 90), power: N('power', 100, 10, 250), shine: N('shine', 10, 0, 100) };
  },
  key: l => (depthIsPic(l) ? (depthReady(l) ? 'd' : 'n') + maskVer + JSON.stringify(l.mask || 0) + (l.flipX ? 'x' : '') + (l.flipY ? 'y' : '') : ''),
  reach: (v, W, H) => Math.hypot(W, H) * (0.3 + v.persp / 100 * 0.5) + Math.max(W, H) * 0.1,
  pass: dmodPass,
  rows(v, { live, redo }) {
    const l = currentLayer(), S = (icon, title, key, lo, hi, unit, mul = 1) => pSlider(icon, title, lo, hi, 1, () => Math.round(v[key] * mul), x => { v[key] = x / mul; live(); }, x => Math.round(x) + unit);
    const looks = mk('div', { className: 'ly-tools vol-looks' });
    for (const [name, set] of DMOD_LOOKS) looks.append(mk('button', { type: 'button', className: 'ly-chip', textContent: name, title: 'Look: ' + name, onclick: () => { checkpoint(); Object.assign(v, set); fxRev++; redo(); draw(); } }));
    const out = [];
    if (l && depthIsPic(l) && !depthReady(l)) {      // (the relief is the picture's depth: worked out when the card is first open; a failure waits for the button)
      const e = DEPTH.get(l.media.id), busy = e && e.status === 'busy';
      if (!busy && !(e && (e.error || e.stopped)) && !DMOD_WAIT.has('find:' + l.media.id)) { DMOD_WAIT.add('find:' + l.media.id); dmodDetect(l); }
      const failed = e && (e.error || e.stopped);
      out.push(mk('p', { className: 'fxdlg-note', textContent: failed ? 'No depth map yet' + (e.error ? ': ' + e.error : '') : 'Finding what is near and far in the picture…' }));
      if (failed) out.push(mk('button', { type: 'button', className: 'fxdlg-act', textContent: 'Find depth', title: 'Find what is near and far in the picture', onclick: () => { dmodDetect(l); redo(); } }));
    }
    out.push(looks,
      pSelect('turns', 'Back: Auto mirrors a cut-out, a drawing or a text and leaves a whole photo open; Solid is a hard-surface object (no balloon)', [['auto', 'Auto'], ['mirror', 'Mirrored (full object)'], ['solid', 'Solid (hard surface)'], ['open', 'Open (front only)'], ['flat', 'Flat']], () => v.back, x => { v.back = x; fxRev++; redo(); }));
    const whole = v.back === 'auto' || v.back === 'mirror' || v.back === 'solid';
    if (whole) out.push(S('size', v.back === 'solid' ? 'Thickness: of the slab under the relief' : 'Thickness: of a full object', 'body', 5, 200, '%', 100));
    out.push(S('size', 'Depth: how far the picture\'s relief stands out', 'strength', 0, 150, '%', 100));
    if (v.back === 'solid') out.push(S('width', 'Bevel: the size of the edge\'s round-off (0: a sharp edge)', 'bevel', 0, 100, '%', 100), S('leading', 'Bevel steps: 1 a flat chamfer, more a rounder edge', 'steps', 1, 12, ''));
    else if (whole) out.push(S('width', 'Round edge: how far in from the outline a full object rounds off', 'rim', 1, 40, '%', 100));
    out.push(S('opacity', 'Surface detail: the depth map\'s finer shapes and the picture\'s grain, in the light', 'surface', 0, 300, '%', 100),
      S('leading', 'Smooth', 'smooth', 0, 8, ''),
      S('leading', 'Detail: the grid\'s cells along the long side', 'res', 32, 512, ''),
      S('size', 'Drop far parts: leave out what is farther than this', 'cut', 0, 100, '%', 100));
    if (v.back === 'open' || v.back === 'flat') out.push(S('width', 'Split: a jump in depth bigger than this is cut, not stretched (0: never)', 'tear', 0, 100, '%', 100));
    out.push(
      S('turns', 'Tilt (X): top away or toward you', 'tilt', -180, 180, '°'),
      S('turns', 'Turn (Y): left or right side toward you', 'turn', -180, 180, '°'),
      S('turns', 'Spin (Z): turned in the page', 'spin', -180, 180, '°'),
      S('size', 'Perspective: 0 is flat (orthographic), more is a closer camera', 'persp', 0, 100, '%'),
      S('turns', 'Light angle (as Photoshop\'s: 135° is from the top left)', 'light', -180, 180, '°'),
      S('leading', 'Light height: 90° straight on, lower rakes across it', 'height', 0, 90, '°'),
      S('opacity', 'Light strength', 'power', 10, 250, '%'),
      S('opacity', 'Shine', 'shine', 0, 100, '%'));
    return out;
  },
};
