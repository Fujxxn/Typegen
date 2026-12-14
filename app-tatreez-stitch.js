/* app-tatreez-stitch.js: the Stitched look of a Tatreez layer (l.tzLook.look === 'stitched'): every stitch as floss on cloth.
   tzLookOf / tzLookClean / tzLookSet and the menu and Properties rows are in app-tatreez.js; tzPaint hands over here.
   tzStitchPaint for now paints what the Chart look paints; the thread pictures (tzThreadPic) and the cloth tile (tzClothTile) are below. Check: node _test/regress/ui.js tatreez-stitched
   Look at the thread pictures: node _test/rigs/tatreez-stitch-sheet.js (passes/tatreez/stitched/) */

// Painted into c in the layer's units, like tzChartPaint; look = tzLookOf(l)
function tzStitchPaint(c, l, look) {
  return tzChartPaint(c, l);
}

/* ---------------- thread pictures ---------------- */
// tzThreadPic(color, px, kind, opts, variant) -> a canvas with one stitch of floss on a cell px device pixels wide:
// kind 'x' (a full cross: '/' under, '\' on top), '/' or '\' (a half stitch); opts { strands 1-3, sheen 0-1, light:
// degrees the light comes from (0 = right, 90 = up), layer: 'thread' (default) | 'shadow' }.
// - layer 'thread': the floss alone. layer 'shadow': what the stitch casts on the cloth alone (black, alpha only; same
//   geometry, cached apart): stamp every shadow of a piece first, then every thread, so no cell's shadow darkens floss.
// - The cell is capped at 128 px (TZ_THREAD_PX): above it the caller scales the stamp. The picture says its geometry:
//   pic.tzPx (the cell's px inside it) and pic.tzOff (where the cell starts in it, may be a half pixel); draw it at scale
//   cellPx / pic.tzPx with its cell's corner at (cellX - pic.tzOff * scale, cellY - pic.tzOff * scale). The canvas is
//   ceil(tzPx * 1.5) square.
// - color: '#rrggbb' or '#rgb' (case free); anything else is not accepted and draws grey.
// - Cached by color|px|kind|strands|sheen|light|variant|layer, at most TZ_THREAD_MAX (oldest dropped). The canvas is shared
//   by every caller: never draw into it. Deterministic: every random number is seeded from the arguments.
//
// How a stitch is modelled (per pixel, ImageData): the top leg '\' (or a half stitch's one leg) is the stitch: one
// clean oval from corner hole to corner hole, its tips going into the holes TZ_HOLE short of their middles, full enough
// over its quarters to meet the neighbouring crosses along the cell sides, brighter and higher than what is under it.
// The bottom leg '/' of a cross is hidden under it but for two short, flat, darker wedges fanning out of its holes past
// the cell edges (no seam between cells), with the top leg's soft shadow and a thin crease along it. So a fill reads
// as rows of slanted grains with small dark holes at the corners. Across a leg lie its strands (1-3), winding a little
// round each other; their fibres run along the leg as short choppy streaks gathered in long grains slanted 12-24
// degrees by the twist, crisp at large cells and fading at small ones. The edge is soft and ragged, with a haze of
// loose fibres and a few short stray fibres. Lighting: normals from the height map; wrapped, soft diffuse with a cool
// ambient; shadows that deepen the colour instead of
// greying it (each channel darkens by its own power, as light through dyed fibre does); a broad soft sheen along the
// fibres (two Kajiya-Kay lobes on the fibre tangent) in the floss's own hue; a soft shoulder so white and gold never
// blow out. The top leg throws a soft shadow on the bottom leg. Nothing ever lies past 15 % of a cell outside the cell
// (ledger R1), the fuzz and stray fibres included.
const TZ_VARIANTS = 6, TZ_THREAD_PX = 128, TZ_HOLE = 0.06;   // TZ_HOLE: where a leg goes out of sight, in leg lengths from the hole
const TZ_THREAD_MAX = 600, TZ_THREAD_PICS = new Map();
// leg width (in cells) for 1, 2, 3 strands, at the leg's middle (ledger R2: matched to references/tatreez/)
const TZ_LEG_W = [0, 0.66, 0.72, 0.78];
const tzHash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function tzRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// value noise in [0, 1], smooth, seeded
function tzVn(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
const tzSmooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const tzToLin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const TZ_LIN2S = (() => { const t = new Uint8ClampedArray(4096); for (let i = 0; i < 4096; i++) { const v = i / 4095; t[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); } return t; })();
const tzLin2S = v => TZ_LIN2S[v <= 0 ? 0 : v >= 1 ? 4095 : (v * 4095) | 0];
// '#rrggbb' lower case, or null
function tzColorKey(c) {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(c == null ? '' : c).trim());
  return m ? '#' + (m[1].length === 3 ? m[1].replace(/./g, x => x + x) : m[1]).toLowerCase() : null;
}
const tzLinRgb = hex => [1, 3, 5].map(i => tzToLin(parseInt(hex.slice(i, i + 2), 16) / 255));
function tzCanvas(n) {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
  return new OffscreenCanvas(n, n);
}

function tzThreadPic(color, px, kind, opts, variant) {
  const col = tzColorKey(color) || '#808080';
  px = Math.min(TZ_THREAD_PX, Math.max(4, Math.round(+px || 0)));
  kind = kind === '/' || kind === '\\' ? kind : 'x';
  const o = opts || {}, strands = Math.min(3, Math.max(1, Math.round(o.strands || 2))), sheen = Math.min(1, Math.max(0, o.sheen == null ? 0.5 : +o.sheen || 0));
  const light = Number.isFinite(+o.light) ? ((Math.round(+o.light) % 360) + 360) % 360 : 135, vr = ((variant | 0) % TZ_VARIANTS + TZ_VARIANTS) % TZ_VARIANTS;
  const layer = o.layer === 'shadow' ? 'shadow' : 'thread';
  const key = col + '|' + px + '|' + kind + '|' + strands + '|' + sheen + '|' + light + '|' + vr + '|' + layer;
  const hit = TZ_THREAD_PICS.get(key);
  if (hit) { TZ_THREAD_PICS.delete(key); TZ_THREAD_PICS.set(key, hit); return hit; }
  const geo = tzStitchLegs(col, px, kind, strands, vr);
  const pic = layer === 'shadow' ? tzShadowDraw(geo, px, light) : tzThreadDraw(geo, col, px, sheen, light);
  pic.tzPx = px; pic.tzOff = geo.off;
  TZ_THREAD_PICS.set(key, pic);
  while (TZ_THREAD_PICS.size > TZ_THREAD_MAX) TZ_THREAD_PICS.delete(TZ_THREAD_PICS.keys().next().value);
  return pic;
}

// the legs of one stitch, seeded by its arguments (the thread and its shadow share them)
function tzStitchLegs(col, px, kind, strands, vr) {
  const S = Math.ceil(px * 1.5), off = (S - px) / 2, c = off + px / 2;
  const rnd = tzRng(tzHash(col + '|' + px + '|' + kind + '|' + strands + '|' + vr) ^ 0x9e3779b9);
  const lo = off, hi = off + px;                  // the tips on the cell's corners, in its holes
  const leg = (x0, y0, x1, y1, top) => tzLeg(x0, y0, x1, y1, px, strands, rnd, top);
  const legs = [];
  if (kind === 'x') { legs.push(leg(lo, hi, hi, lo, false)); legs.push(leg(lo, lo, hi, hi, true)); }
  else if (kind === '/') legs.push(leg(lo, hi, hi, lo, true));
  else legs.push(leg(lo, lo, hi, hi, true));
  const pile = kind === 'x';
  for (const g of legs) g.pile = pile;
  return { S, off, legs, lo: off - 0.15 * px, hi: off + 1.15 * px, rnd };
}
// one leg's geometry, from hole a to hole b (canvas pixels), its own seeded tension, swell and twist
function tzLeg(ax, ay, bx, by, px, strands, rnd, top) {
  const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
  const W = TZ_LEG_W[strands] * px * (0.96 + 0.08 * rnd());
  // the strands side by side, each with its own twist: long grains slanted a little off the leg
  const lanes = [];
  for (let k = 0; k < strands; k++) lanes.push({
    sa: (12 + 12 * rnd()) * Math.PI / 180,           // the grains' slant off the leg
    seed: (rnd() * 1e9) | 0, h: 0.9 + 0.2 * rnd(), off: (rnd() - 0.5) * 0.12,
  });
  return {
    ax, ay, bx, by, L, ux, uy, nx: -uy, ny: ux, W, top, lanes, n: strands,
    sag: (rnd() - 0.5) * 0.03 * px,                // tension: the middle pulled a little to one side
    seed: (rnd() * 1e9) | 0, tone: (0.96 + 0.08 * rnd()) * (top ? 1.04 : 0.7),
  };
}
// where (x, y) falls on a leg: { u, t, end, s, hw, v } (s: -1..1 across, hw: half width there)
function tzLegAt(g, x, y, px) {
  const dx = x - g.ax, dy = y - g.ay, u = dx * g.ux + dy * g.uy, t = u / g.L;
  const tc = Math.min(1, Math.max(0, t)), end = Math.min(tc, 1 - tc);
  let hw;
  if (g.pile && !g.top) {
    // the bottom leg of a cross: under the top one, it shows only as two short flat wedges fanning out of its holes
    hw = Math.min(0.5 * g.W, 1.6 * Math.max(0, end - TZ_HOLE) * g.L);
  } else {
    // the top leg (or a half stitch): one clean oval from hole to hole, its tips going into the holes TZ_HOLE short of
    // their middles, full enough over its quarters to meet the neighbouring crosses along the cell sides
    const tt = Math.max(0, Math.min(1, (tc - TZ_HOLE) / (1 - 2 * TZ_HOLE)));
    hw = 0.5 * g.W * Math.pow(4 * tt * (1 - tt), 0.5) * (1 + 0.04 * (tzVn(u / (0.35 * px), 3.7, g.seed) - 0.5));
  }
  hw = Math.max(1e-3, hw);
  const v = dx * g.nx + dy * g.ny - g.sag * Math.sin(Math.PI * tc);
  return { u, t, end, s: v / hw, hw, v };
}
// soft coverage of a leg at (x, y), edge `soft` pixels wide (for shadows)
function tzLegCov(g, x, y, px, soft) {
  const q = tzLegAt(g, x, y, px);
  const across = Math.min(1, Math.max(0, 0.5 - (Math.abs(q.v) - q.hw) / soft));
  const along = Math.min(1, Math.max(0, 0.5 + Math.min(q.u, g.L - q.u) / soft));
  return across * along;
}
// the 15 % box round the cell, faded in over a few pixels
const tzClipAt = (geo, x, y, cs) => tzSmooth(geo.lo, geo.lo + cs, x) * tzSmooth(geo.hi, geo.hi - cs, x) * tzSmooth(geo.lo, geo.lo + cs, y) * tzSmooth(geo.hi, geo.hi - cs, y);

// what the stitch casts on the cloth: a short soft shadow on the side away from the light, and a contact shadow where
// each leg goes into its holes
function tzShadowDraw(geo, px, light) {
  const { S, legs } = geo, cv = tzCanvas(S), ctx = cv.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  const la = light * Math.PI / 180, sx = -Math.cos(la) * 0.045 * px, sy = Math.sin(la) * 0.045 * px, soft = 0.08 * px, r2 = Math.pow(0.075 * px, 2);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x + 0.5, Y = y + 0.5;
    let a = 0;
    for (const g of legs) {
      a = Math.max(a, 0.4 * tzLegCov(g, X - sx, Y - sy, px, soft));
      const e0 = (X - g.ax) ** 2 + (Y - g.ay) ** 2, e1 = (X - g.bx) ** 2 + (Y - g.by) ** 2;
      a = Math.max(a, 0.75 * Math.exp(-Math.min(e0, e1) / r2));   // the hole, in shadow
    }
    if (a > 0.002) d[(y * S + x) * 4 + 3] = Math.round(a * 255);
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function tzThreadDraw(geo, col, px, sheen, light) {
  const { S, legs, rnd } = geo, cv = tzCanvas(S), ctx = cv.getContext('2d');
  const base = tzLinRgb(col), mb = Math.max(1e-4, base[0], base[1], base[2]), lum = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2];
  // shadows deepen the colour: each channel darkens by its own power (the weak channels faster); a cool ambient
  const ex = base.map(v => 1 + 1.0 * (1 - v / mb));
  const cool = [0.95, 0.98, 1.07];
  // light: towards it, at 45 degrees up from the cloth
  const la = light * Math.PI / 180, Lx = Math.cos(la) * 0.72, Ly = -Math.sin(la) * 0.72, Lz = 0.69;
  const hl = Math.hypot(Lx, Ly, Lz + 1), Hx = Lx / hl, Hy = Ly / hl, Hz = (Lz + 1) / hl;
  // the sheen: the floss's own hue, paler as it gets glossier; broad and soft (two lobes)
  const sat = 1 - Math.min(base[0], base[1], base[2]) / mb, wh = (0.05 + 0.2 * sheen) * (1 - 0.85 * sat), sc = base.map(v => (v / mb) * (1 - wh) + wh);
  const sp1 = 0.02 + 0.2 * sheen, e1 = 2 + 6 * sheen * sheen, sp2 = 0.03 + 0.08 * sheen;
  const fine = 0.35 + 0.65 * tzSmooth(30, 96, px), fuzz = tzSmooth(16, 40, px);
  const N = S * S, nl = legs.length, cs = Math.max(1, 0.05 * px);
  // pass 1: per leg height, coverage, albedo, fibre direction, occlusion, sheen flecks
  const Gm = [], Hm = [], Cm = [], Am = [], Dx = [], Dy = [], Om = [];
  for (let k = 0; k < nl; k++) {
    const g = legs[k], G = new Float32Array(N), H = new Float32Array(N), C = new Float32Array(N), A = new Float32Array(N), FX = new Float32Array(N), FY = new Float32Array(N), O = new Float32Array(N);
    const edgeSoft = Math.max(1.2, 0.025 * px);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, X = x + 0.5, Y = y + 0.5, q = tzLegAt(g, X, Y, px);
      if (q.u < -2 || q.u > g.L + 2 || Math.abs(q.v) > q.hw + 0.1 * px + 2) continue;
      const clip = tzClipAt(geo, X, Y, cs);
      if (clip <= 0) continue;
      const as = Math.min(1, Math.abs(q.s)), h0 = Math.sqrt(Math.max(0, 1 - as * as));
      const under = g.pile && !g.top;
      // which strand: the leg split across into g.n strands side by side, winding a little round each other
      const sw = g.n > 1 ? 0.25 * (tzVn(q.u / (0.3 * px), 1.7, g.seed + 3) - 0.5) : 0;
      const sp = Math.max(0, Math.min(0.9999, (q.s + sw + 1) / 2)) * g.n, li = Math.floor(sp), ln = g.lanes[li];
      let sl = (sp - li) * 2 - 1 - ln.off; sl = Math.max(-1, Math.min(1, sl));
      const laneH = Math.sqrt(Math.max(0, 1 - sl * sl));
      // grains along the twist: c across them, a along them (slanted a little off the leg)
      const ca = Math.cos(ln.sa), sa = Math.sin(ln.sa), c = q.v * ca - q.u * sa, a = q.u * ca + q.v * sa;
      // short, choppy fibres, and the long grains they gather in
      const fa = tzVn(c / (0.02 * px + 0.6), a / (0.13 * px), ln.seed + 11);
      const fb = tzVn(c / (0.06 * px), a / (0.3 * px), ln.seed + 13);
      const fs = tzSmooth(0.3, 0.72, fa);
      const dive = tzSmooth(TZ_HOLE, 0.3, q.end);                         // into the hole, gently
      let h = under ? q.hw * 0.35 * Math.pow(h0, 0.5) : q.hw * (0.85 * h0 + 0.04 * laneH * ln.h);
      h += q.hw * fine * (0.05 * (fa - 0.5) + 0.1 * (fb - 0.5)) * h0;
      h *= 0.5 + 0.5 * dive;
      const m = q.t - 0.5;
      if (g.pile && g.top) h += 0.06 * px * Math.exp(-m * m / 0.08);   // the top leg lies over the bottom one
      // coverage: a soft silhouette, ragged at two scales
      const fz = fuzz * (0.6 * (tzVn(q.u / (0.06 * px), q.v > 0 ? 5 : 9, g.seed + 17) - 0.5) + 0.5 * (tzVn(q.u / (0.016 * px + 0.4), q.v > 0 ? 25 : 29, g.seed + 21) - 0.5));
      const dEdge = (Math.abs(q.v) - q.hw * (1 + 0.16 * fz)) / edgeSoft;
      let cov = Math.min(1, Math.max(0, 0.5 - dEdge)) * Math.min(1, Math.max(0, 0.5 + Math.min(q.u, g.L - q.u) / edgeSoft));
      // a haze of loose fibres just past the edge (lit flat, O < 0 marks it)
      let haze = 0;
      if (fuzz > 0 && cov < 1) {
        const out = (Math.abs(q.v) - q.hw) / (0.09 * px);
        if (out > -0.2 && out < 1 && q.end > 0.05) {
          const st = tzVn(q.u / (0.01 * px + 0.4), out * 2.5 + (q.v > 0 ? 40 : 80), g.seed + 19);
          haze = fuzz * 0.5 * Math.max(0, st - 0.42) * 1.8 * Math.pow(1 - Math.max(0, out), 1.5);
        }
      }
      cov *= clip; haze *= clip;
      if (cov <= 0 && haze <= 0) continue;
      if (cov < haze * 0.5) { C[i] = haze; O[i] = -1; A[i] = 1; continue; }
      // albedo: grains and choppy fibres
      const al = (0.94 + 0.12 * (fb - 0.5)) * (1 - fine * (0.3 * (1 - fs) + 0.12 * (1 - fb))) * (1 + 0.18 * fine * tzSmooth(0.62, 0.95, fa));
      // occlusion: the crease between strands, between grains, the dive into the hole, the flanks (soft)
      let ao = (0.88 + 0.12 * Math.pow(laneH, 0.5)) * (1 - 0.25 * fine * tzSmooth(0.35, 0.1, fb));
      ao *= (0.74 + 0.26 * Math.pow(h0, 0.5)) * (0.6 + 0.4 * dive);
      if (under) ao *= 0.85;
      FX[i] = g.ux * ca + g.nx * sa; FY[i] = g.uy * ca + g.ny * sa;
      H[i] = h; C[i] = Math.max(cov, haze); A[i] = al; O[i] = ao;
      G[i] = (0.5 + 1.2 * fine * fa * fa * fa) * (0.4 + 0.8 * Math.pow(h0, 1.5));   // on the crown, broken along the fibres
    }
    Gm.push(G); Hm.push(H); Cm.push(C); Am.push(A); Dx.push(FX); Dy.push(FY); Om.push(O);
  }
  const sdx = -Math.cos(la), sdy = Math.sin(la);
  const img = ctx.createImageData(S, S), d = img.data;
  const shoulder = x => (x < 0.62 ? x : 0.62 + 0.38 * (1 - Math.exp(-(x - 0.62) / 0.38)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    let pr = 0, pg = 0, pb = 0, pa = 0;              // premultiplied, bottom leg first
    for (let k = 0; k < nl; k++) {
      const cov0 = Cm[k][i];
      if (!cov0) continue;
      const H = Hm[k], g = legs[k], ao = Om[k][i], al = Am[k][i];
      let c0, c1, c2;
      if (ao < 0) {                                  // loose fibres: lit flat, a little lighter than the floss
        const f = (0.5 + 0.8 * Math.max(0, (Lz + 0.45) / 1.45)) * 1.05 * g.tone;
        c0 = base[0] * f; c1 = base[1] * f; c2 = base[2] * f;
      } else {
        let hx = (H[y * S + Math.min(S - 1, x + 1)] - H[y * S + Math.max(0, x - 1)]) / 2;
        let hy = (H[Math.min(S - 1, y + 1) * S + x] - H[Math.max(0, y - 1) * S + x]) / 2;
        const hm = Math.hypot(hx, hy);
        if (hm > 1.8) { hx *= 1.8 / hm; hy *= 1.8 / hm; }   // the silhouette: steep, not a black rim
        let nx = -hx, ny = -hy, nz = 1; const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
        const ndl = nx * Lx + ny * Ly + nz * Lz, diff = Math.max(0, (ndl + 0.25) / 1.25);
        // Kajiya-Kay along the fibre, its tangent tilted with the surface: a soft lobe and a broad glow
        let tx = Dx[k][i], ty = Dy[k][i], tz = hx * tx + hy * ty; const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
        const th = tx * Hx + ty * Hy + tz * Hz, sinTH = Math.sqrt(Math.max(0, 1 - th * th));
        let sp = (sp1 * Math.pow(sinTH, e1) * Gm[k][i] + sp2 * sinTH * sinTH) * Math.max(0, Math.min(1, ndl * 1.5 + 0.3)) * (0.5 + 0.5 * ao);
        let sh = 1;
        if (g.pile && !g.top) sh = (1 - 0.35 * tzLegCov(legs[1], x + 0.5 - sdx * 0.05 * px, y + 0.5 - sdy * 0.05 * px, px, 0.07 * px)) * (1 - 0.5 * tzLegCov(legs[1], x + 0.5, y + 0.5, px, 0.04 * px));
        const lit = (1.15 * diff * al * ao) * sh * g.tone;
        const amb = 0.28 * al * ao * sh * g.tone;
        const lc = [amb * cool[0] + lit, amb * cool[1] + lit, amb * cool[2] + lit];
        c0 = shoulder(base[0] * Math.pow(lc[0], ex[0]) + sp * sc[0] * sh);
        c1 = shoulder(base[1] * Math.pow(lc[1], ex[1]) + sp * sc[1] * sh);
        c2 = shoulder(base[2] * Math.pow(lc[2], ex[2]) + sp * sc[2] * sh);
      }
      const a = cov0;
      pr = c0 * a + pr * (1 - a); pg = c1 * a + pg * (1 - a); pb = c2 * a + pb * (1 - a); pa = a + pa * (1 - a);
    }
    if (pa <= 0) continue;
    d[i * 4] = tzLin2S(pr / pa); d[i * 4 + 1] = tzLin2S(pg / pa); d[i * 4 + 2] = tzLin2S(pb / pa); d[i * 4 + 3] = Math.round(pa * 255);
  }
  ctx.putImageData(img, 0, 0);
  // a few stray fibres standing off the floss (inside the 15 % box too)
  if (px >= 28) {
    const n = (rnd() * 2.2) | 0;
    ctx.save(); ctx.beginPath(); ctx.rect(geo.lo, geo.lo, geo.hi - geo.lo, geo.hi - geo.lo); ctx.clip();
    ctx.lineCap = 'round';
    const lc = base.map(v => tzLin2S(Math.min(1, v * 1.15 + 0.03)));
    for (let j = 0; j < n; j++) {
      const g = legs[(rnd() * nl) | 0], t = 0.2 + 0.6 * rnd(), side = rnd() < 0.5 ? -1 : 1;
      const bx = g.ax + g.ux * g.L * t + g.nx * side * g.W * 0.42, by = g.ay + g.uy * g.L * t + g.ny * side * g.W * 0.42;
      const len = (0.04 + 0.06 * rnd()) * px, ang = Math.atan2(g.ny * side, g.nx * side) + (rnd() - 0.5) * 1.8;
      const ex2 = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len;
      const mx = (bx + ex2) / 2 + (rnd() - 0.5) * len * 0.7, my = (by + ey) / 2 + (rnd() - 0.5) * len * 0.7;
      ctx.strokeStyle = `rgba(${lc[0]},${lc[1]},${lc[2]},${0.35 + 0.25 * rnd()})`; ctx.lineWidth = Math.max(0.5, px / 160);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(mx, my, ex2, ey); ctx.stroke();
    }
    ctx.restore();
  }
  return cv;
}

/* ---------------- cloth ---------------- */
// tzClothTile(cloth, color, px) -> a canvas that repeats seamlessly: TZ_CLOTH[cloth].cells x cells whole cells of cloth
// at px device pixels a cell (capped at TZ_THREAD_PX like the thread pictures). Its top-left corner is a cell corner,
// so a hole sits on every i * px: make a pattern of it anchored at the layer's grid origin, scaled cellPx / tile.tzPx.
// tile.tzPx: the cell's px in it; tile.tzCells: cells across it (its width is tzCells * tzPx). cloth 'linen' | 'aida'
// (anything else: linen); color as tzThreadPic (any colour: the cloth is shaded by it). Cached by cloth|color|px, at most
// TZ_CLOTH_MAX (oldest dropped); shared, never draw into it. Deterministic.
//
// How the cloth is modelled (per pixel, ImageData): a plain weave of round threads, weft along x and warp along y, each
// thread going over one crossing and under the next (cos elevation), so a crossing shows the thread on top and its
// neighbour diving under it. Linen: evenweave, two threads a cell each way, pulled a little towards their cell's middle so
// the gaps at the cell sides are wider and the holes at the cell corners (where four threads part) are the biggest;
// threads wander, swell into slubs and change tone thread by thread; fibres in a slight twist; a haze of loose fibres
// over the gaps. Aida: one bundle a cell each way (square blocks), each bundle three strands side by side (the soft weave
// on a block), even and crisp, small dark holes at the corners. Every thread's wander, width and tone are periodic over
// the tile, and the normals wrap, so the tile has no seam. Lighting as the floss: light from 135 degrees at 45 up,
// wrapped diffuse, a cool ambient, shadows deepening the colour by channel, a faint sheen along the threads (so black
// cloth still shows its weave); the gaps show the cloth's own colour deep in shadow.
const TZ_CLOTH_MAX = 40, TZ_CLOTH_TILES = new Map();
const TZ_CLOTH = {
  // hw: half width of a thread (in thread pitches); pull: threads drawn to their cell's middle; wob / wobP: wander and its
  // period (threads); slub: how much a slub swells; lanes: strands side by side in a thread; E: how far a thread rises and
  // dives (pitches); sq: how square the rise is (aida: flat over the crossing, steep between); twist: fibre slant;
  // lw: how far strands wander across a bundle; sheen; haze: loose fibres over the gaps; fuzz: ragged edges; crev: the crease where a thread goes under another; tone: thread-to-thread tone; hue: thread-to-thread colour; fib: fibre contrast
  linen: { cells: 8, per: 2, hw: 0.32, warp: 0.92, pull: 0.035, wob: 0.085, wobP: 5, slub: 0.32, slubP: 0.45, lw: 0, lanes: 1, laneH: 0.12, E: 0.24, sq: 1, twist: 0.5, sheen: 0.03, haze: 0.45, fuzz: 0.16, tone: 0.14, hue: 0.05, fib: 0.11, crev: 0.35 },
  aida: { cells: 4, per: 1, hw: 0.43, warp: 1, pull: 0, wob: 0.01, wobP: 2, slub: 0.05, slubP: 0.9, lw: 0.15, lanes: 4, laneH: 0.14, E: 0.2, sq: 0.45, twist: 0.3, sheen: 0.05, haze: 0.06, fuzz: 0.06, tone: 0.04, hue: 0.015, fib: 0.1, crev: 0.6 }
};
// value noise in [0, 1], periodic in x with period P lattice cells (and in y with period Q when given)
const tzLat = (i, j, s) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + s; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
function tzVnP(x, y, seed, P, Q) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, s = Math.imul(seed, 1274126177);
  const i0 = ((xi % P) + P) % P, i1 = i0 + 1 === P ? 0 : i0 + 1;
  let j0 = yi, j1 = yi + 1;
  if (Q) { j0 = ((yi % Q) + Q) % Q; j1 = j0 + 1 === Q ? 0 : j0 + 1; }
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = tzLat(i0, j0, s), b = tzLat(i1, j0, s), c = tzLat(i0, j1, s), d = tzLat(i1, j1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function tzClothTile(cloth, color, px) {
  cloth = cloth === 'aida' ? 'aida' : 'linen';
  const col = tzColorKey(color) || '#efe6d2';
  px = Math.min(TZ_THREAD_PX, Math.max(4, Math.round(+px || 0)));
  const key = cloth + '|' + col + '|' + px, hit = TZ_CLOTH_TILES.get(key);
  if (hit) { TZ_CLOTH_TILES.delete(key); TZ_CLOTH_TILES.set(key, hit); return hit; }
  const tile = tzClothDraw(TZ_CLOTH[cloth], col, px, tzHash(cloth));
  tile.tzPx = px; tile.tzCells = TZ_CLOTH[cloth].cells;
  TZ_CLOTH_TILES.set(key, tile);
  while (TZ_CLOTH_TILES.size > TZ_CLOTH_MAX) TZ_CLOTH_TILES.delete(TZ_CLOTH_TILES.keys().next().value);
  return tile;
}
function tzClothDraw(P, col, px, seed) {
  const T = P.cells * P.per, S = P.cells * px, t = px / P.per, N = S * S;   // threads across the tile, pixels, px a thread
  const fine = tzSmooth(5, 28, t);                                          // fibre detail fades on small threads
  const rnd = tzRng(seed);
  // along every pixel row / column: the rise of a thread over its crossings (times (-1)^k), as a square-ish wave
  const EL = new Float32Array(S);
  for (let a = 0; a < S; a++) { const c = Math.cos(Math.PI * ((a + 0.5) / t - 0.5)); EL[a] = Math.sign(c) * Math.pow(Math.abs(c), P.sq); }
  // per thread, per pixel along it: its centre (pitches, across), half width, tone; dir 0 weft (along x), 1 warp
  const C = [[], []], W = [[], []], TN = [[], []], HU = [[], []], F = [[], []], LW = [[], []];
  const pw = Math.max(1, Math.round(T / P.wobP)), ps = Math.max(1, Math.round(T * P.slubP)), pf = Math.max(1, T * 3), pz = Math.max(1, T * 5);
  for (let dir = 0; dir < 2; dir++) for (let k = 0; k < T; k++) {
    const c = new Float32Array(S), w = new Float32Array(S), lw = new Float32Array(S), tn = new Float32Array(S), fz = new Float32Array(2 * S), sd = (seed + dir * 7919 + k * 131) | 0;
    const nom = k + 0.5 + (P.per > 1 ? (k % P.per === 0 ? P.pull : -P.pull) : 0), w0 = P.hw * (dir ? P.warp : 1) * (1 + 0.2 * (rnd() - 0.5) * Math.min(1, P.slub * 3));
    const t0 = 1 + P.tone * (rnd() - 0.5) * 2;
    for (let a = 0; a < S; a++) {
      const u = (a + 0.5) / t;                                              // along, in pitches
      c[a] = nom + P.wob * 2 * (tzVnP(u * pw / T, 0.37, sd, pw) - 0.5);
      const sl = tzVnP(u * ps / T, 2.1, sd + 1, ps), bump = tzSmooth(0.5, 0.92, sl);
      lw[a] = P.lw * (tzVnP(u * pf / T, 6.1, sd + 12, pf) - 0.5);       // strands wander across the bundle
      // ragged edges, each side its own
      fz[2 * a] = P.fuzz * (tzVnP(u * pz / T, 7.7, sd + 8, pz) + 0.5 * tzVnP(u * pz * 3 / T, 9.1, sd + 9, pz * 3) - 0.75);
      fz[2 * a + 1] = P.fuzz * (tzVnP(u * pz / T, 3.3, sd + 10, pz) + 0.5 * tzVnP(u * pz * 3 / T, 5.9, sd + 11, pz * 3) - 0.75);
      w[a] = w0 * (1 + P.slub * bump + 0.08 * (tzVnP(u * pf / T, 4.3, sd + 2, pf) - 0.5) * Math.min(1, P.slub * 2));
      tn[a] = t0 * (1 + 0.35 * P.slub * bump);                             // a slub is a little paler
    }
    C[dir].push(c); W[dir].push(w); TN[dir].push(tn); F[dir].push(fz); LW[dir].push(lw);
    HU[dir].push([1 + P.hue * (rnd() - 0.5) * 2, 1, 1 - P.hue * (rnd() - 0.3) * 2]);
  }
  // pass 1: the top surface: height (px), albedo, thread, occlusion; in the gaps how deep in them
  const H = new Float32Array(N), AL = new Float32Array(N), DR = new Uint8Array(N), AO = new Float32Array(N), GAP = new Float32Array(N), TH = new Int16Array(N);
  const pf2 = T * 2, ER = P.E;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, X = (x + 0.5) / t, Y = (y + 0.5) / t;
    let bh = -1e9, bk = 0, bdr = 0, bs = 0, bh0 = 0, bel = 0, bw = 0, gd = 9;
    for (let dir = 0; dir < 2; dir++) {
      const across = dir ? X : Y, ai = dir ? y : x, k0 = Math.floor(across), el0 = dir ? -EL[ai] : EL[ai];
      for (let kk = k0 - 1; kk <= k0 + 1; kk++) {
        const k = ((kk % T) + T) % T, d = across - (C[dir][k][ai] + (kk - k)), ad = Math.abs(d), hw = W[dir][k][ai], he = hw * (1 + fine * F[dir][k][2 * ai + (d > 0 ? 1 : 0)]);
        if (ad >= he) { if (ad - he < gd) gd = ad - he; continue; }
        const s = Math.max(-1, Math.min(1, d / hw)), h0 = Math.sqrt(1 - s * s);   // the ragged edge only cuts the cover
        const el = kk & 1 ? -el0 : el0;                                     // over one crossing, under the next
        let lane = 1;
        if (P.lanes > 1) { const q = ((s + 1) / 2) * P.lanes + LW[dir][k][ai], f = q - Math.floor(q); lane = Math.sqrt(Math.max(0, 1 - Math.pow(2 * f - 1, 2))); }
        const h = ER * el + hw * ((1 - P.laneH) * h0 + P.laneH * lane);
        if (h <= bh) continue;
        bh = h; bk = k; bdr = dir; bs = s; bh0 = h0; bel = el; bw = hw * lane;
      }
    }
    if (bh < -1e8) { H[i] = -(ER + 0.1) * t; GAP[i] = Math.min(1, gd / 0.12); continue; }
    // fibres on the top thread: streaks along it, slanted by the twist
    const along = bdr ? Y : X, ai = bdr ? y : x, sd = (seed + bdr * 7919 + bk * 131) | 0, aa = along + bs * W[bdr][bk][ai] * P.twist;
    const fa = tzVnP(aa * pf2 / T, bs * 4 + 11, sd + 5, pf2), fb = tzVnP(aa * pf2 * 3 / T, bs * 9 + 17, sd + 6, pf2 * 3);
    H[i] = (bh + fine * 0.03 * (fb - 0.5)) * t; DR[i] = bdr; TH[i] = bdr * T + bk;
    AL[i] = TN[bdr][bk][ai] * (1 + P.fib * fine * ((fa - 0.5) * 1.4 + 0.5 * (fb - 0.5)));
    AO[i] = (0.5 + 0.5 * Math.sqrt(bh0)) * (0.55 + 0.45 * (bel + 1) / 2) * (P.lanes > 1 ? 0.8 + 0.2 * bw / W[bdr][bk][ai] : 1);
  }
  // the crease: what stands above a pixel close by (the thread it goes under) shades it
  const CR = new Float32Array(N), r1 = Math.max(1, Math.round(0.1 * t)), r2 = Math.max(1, Math.round(0.22 * t)), gapH = -ER * t, inv = 1 / (0.3 * t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, h = H[i]; if (h < gapH) continue;
    let o = 0;
    for (let q = 0; q < 8; q++) {
      const r = q < 4 ? r1 : r2, m = q & 3;
      const j = m === 0 ? y * S + (x + r) % S : m === 1 ? y * S + (x - r + S) % S : m === 2 ? ((y + r) % S) * S + x : ((y - r + S) % S) * S + x;
      const hj = H[j], v = (hj - h) * inv;
      if (hj >= gapH && v > 0) o += v > 1 ? 1 : v;
    }
    CR[i] = o / 8;
  }
  // pass 2: light it
  const cv = tzCanvas(S), ctx = cv.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  const base = tzLinRgb(col), mb = Math.max(1e-4, base[0], base[1], base[2]), ex = base.map(v => 1 + 0.8 * (1 - v / mb)), cool = [0.95, 0.98, 1.06];
  const la = 135 * Math.PI / 180, Lx = Math.cos(la) * 0.72, Ly = -Math.sin(la) * 0.72, Lz = 0.69;
  const hl = Math.hypot(Lx, Ly, Lz + 1), Hx = Lx / hl, Hy = Ly / hl, Hz = (Lz + 1) / hl;
  const lum = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2], sheen = P.sheen * (1 + 0.6 * (1 - Math.min(1, lum * 4)));
  const hP = Math.max(1, Math.round(T / 0.12)), hQ = Math.max(1, Math.round(T / 0.035));   // haze: fibres ~0.12 x 0.035 pitch
  // tables: light level (0..2) -> the colour deepened by channel; linear (0..2) -> sRGB byte through a soft shoulder
  const PW = [0, 1, 2].map(q => { const a = new Float32Array(1025); for (let j = 0; j <= 1024; j++) a[j] = base[q] * Math.pow(j / 512, ex[q]); return a; });
  const OUT = new Uint8ClampedArray(2049);
  for (let j = 0; j <= 2048; j++) { const v = j / 1024; OUT[j] = tzLin2S(v < 0.7 ? v : 0.7 + 0.3 * (1 - Math.exp(-(v - 0.7) / 0.3))); }
  const pwr = (q, v) => PW[q][v >= 2 ? 1024 : (v * 512) | 0], out = v => OUT[v >= 2 ? 2048 : v <= 0 ? 0 : (v * 1024) | 0];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, xl = y * S + (x + S - 1) % S, xr = y * S + (x + 1) % S, yu = ((y + S - 1) % S) * S + x, yd = ((y + 1) % S) * S + x;
    let c0, c1, c2;
    if (H[i] < gapH) {
      // the gap: the cloth's own colour deep in shadow, darkest in its middle; loose fibres across it
      const n = tzVnP((x + 0.5) * hP / S, (y + 0.5) * hQ / S, seed + 41, hP, hQ), m = tzVnP((y + 0.5) * hP / S, (x + 0.5) * hQ / S, seed + 43, hP, hQ);
      const hz = P.haze * fine * (tzSmooth(0.55, 0.85, n) + tzSmooth(0.55, 0.85, m)) * (1 - 0.5 * GAP[i]);
      const g = (0.05 + 0.13 * (1 - GAP[i])) * (1 - hz) + 0.5 * hz;
      c0 = pwr(0, g); c1 = pwr(1, g); c2 = pwr(2, g);
    } else {
      const hg = H[i] - 0.15 * t;
      let hx = ((H[xr] < gapH ? hg : H[xr]) - (H[xl] < gapH ? hg : H[xl])) / 2, hy = ((H[yd] < gapH ? hg : H[yd]) - (H[yu] < gapH ? hg : H[yu])) / 2;
      const hm = Math.sqrt(hx * hx + hy * hy); if (hm > 1.6) { hx *= 1.6 / hm; hy *= 1.6 / hm; }
      const nn = 1 / Math.sqrt(hx * hx + hy * hy + 1), nx = -hx * nn, ny = -hy * nn, nz = nn;
      const ndl = nx * Lx + ny * Ly + nz * Lz, diff = Math.max(0, (ndl + 0.3) / 1.3);
      const tq = DR[i] ? hy : hx, tl = 1 / Math.sqrt(1 + tq * tq), tx = DR[i] ? 0 : tl, ty = DR[i] ? tl : 0, tz = tq * tl;
      const th = tx * Hx + ty * Hy + tz * Hz, sinTH = Math.sqrt(Math.max(0, 1 - th * th));
      const ao = AO[i] * (1 - P.crev * Math.min(1, 2 * CR[i])), al = AL[i], hu = HU[DR[i]][TH[i] - DR[i] * T];
      const s2 = sinTH * sinTH, s4 = s2 * s2, sp = sheen * s4 * s4 * ao * Math.max(0, Math.min(1, ndl * 1.5 + 0.3));
      const lit = 1.05 * diff * al * ao, amb = 0.26 * al * ao;
      c0 = hu[0] * pwr(0, amb * cool[0] + lit) + sp; c1 = hu[1] * pwr(1, amb * cool[1] + lit) + sp; c2 = hu[2] * pwr(2, amb * cool[2] + lit) + sp;
    }
    d[i * 4] = out(c0); d[i * 4 + 1] = out(c1); d[i * 4 + 2] = out(c2); d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
