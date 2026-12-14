/* app-tatreez-stitch.js: the Stitched look of a Tatreez layer (l.tzLook.look === 'stitched'): every stitch as floss on cloth.
   tzLookOf / tzLookClean / tzLookSet and the menu and Properties rows are in app-tatreez.js; tzPaint hands over here.
   tzStitchPaint for now paints what the Chart look paints; the thread pictures (tzThreadPic) are below. Check: node _test/regress/ui.js tatreez-stitched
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
// How a leg is modelled (per pixel, ImageData): from corner hole to corner hole, a blunt end diving into the hole short
// of its middle (so a diamond of cloth opens at each corner), swelling fast into a plump arm that spills a little past
// the cell edge, pinched where the legs of a cross meet (the top leg a little higher there, the bottom one pressed
// under it); across it a rounded bundle; along it a rope of plies slanted 14-24 degrees by the loose twist, bending over the bundle as a helix does, each ply its own plump cylinder of its own width and shade with a
// crevice between; on each ply hairline fibres run along the twist (noise across them, stretched along them), never
// finer than a pixel shows. The edge is soft and ragged, with a haze of loose fibres and a few stray fibres. Lighting:
// normals from the height map; wrapped, soft diffuse with a cool ambient; shadows that deepen the colour instead of
// greying it (each channel darkens by its own power, as light through dyed fibre does); a broad soft sheen along the
// fibres (two Kajiya-Kay lobes on the fibre tangent) in the floss's own hue; a soft shoulder so white and gold never
// blow out. The top leg throws a soft shadow on the bottom leg. Nothing ever lies past 15 % of a cell outside the cell
// (ledger R1), the fuzz and stray fibres included.
const TZ_VARIANTS = 6, TZ_THREAD_PX = 128, TZ_HOLE = 0.065;   // TZ_HOLE: where a leg goes out of sight, in leg lengths from the hole
const TZ_THREAD_MAX = 600, TZ_THREAD_PICS = new Map();
// leg width (in cells) for 1, 2, 3 strands, at the leg's middle (ledger R2: matched to references/tatreez/)
const TZ_LEG_W = [0, 0.6, 0.78, 0.88];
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
  const ins = 0.02 * px, lo = off + ins, hi = off + px - ins;
  // each leg turned by at most 2 degrees about the cell's middle
  const leg = (x0, y0, x1, y1, top) => {
    const a = (rnd() - 0.5) * 4 * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const r = (x, y) => [c + (x - c) * ca - (y - c) * sa, c + (x - c) * sa + (y - c) * ca];
    return tzLeg(...r(x0, y0), ...r(x1, y1), px, strands, rnd, top);
  };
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
  const W = TZ_LEG_W[strands] * px * (0.9 + 0.2 * rnd());
  const al = (14 + 10 * rnd()) * Math.PI / 180;                       // the plies' slant off the leg: floss is loosely twisted
  const pw = W * (0.26 + 0.1 * rnd());                                // a ply's width across its slant
  return {
    ax, ay, bx, by, L, ux, uy, nx: -uy, ny: ux, W, top,
    sag: (rnd() - 0.5) * 0.06 * px,                // tension: the middle pulled a little to one side
    lean: (rnd() - 0.5) * 0.3,                     // swell a little off the middle
    pw, bw: pw / Math.sin(al),                         // ply spacing along the leg
    cot: 1 / (0.8 * Math.tan(al)),
    warp: 0.35 + 0.3 * rnd(),                     // how uneven the plies are
    phase: rnd() * 10, seed: (rnd() * 1e9) | 0,
    groove: strands - 1, tone: 0.94 + 0.12 * rnd(),
  };
}
// where (x, y) falls on a leg: { u, t, end, s, hw, v } (s: -1..1 across, hw: half width there)
function tzLegAt(g, x, y, px) {
  const dx = x - g.ax, dy = y - g.ay, u = dx * g.ux + dy * g.uy, t = u / g.L;
  const tc = Math.min(1, Math.max(0, t)), end = Math.min(tc, 1 - tc);
  // a blunt, rounded end that dives out of sight TZ_HOLE short of the hole's middle (the eight ends round a hole leave a
  // diamond of cloth), then swelling fast (the arm swells past the cell edge into its neighbours'), up to the full width
  const H = 0.5 * g.W / px, e = Math.max(0, end - TZ_HOLE), lin = (0.13 + 0.6 * e + 5 * Math.pow(Math.max(0, end - 0.1), 1.5)) * Math.sqrt(tzSmooth(TZ_HOLE - 0.005, TZ_HOLE + 0.04, end)) / H;
  let taper = lin / Math.pow(1 + Math.pow(lin, 4), 0.25);
  const m = tc - 0.5 - g.lean * 0.2;
  // pulled in a little where the legs cross (the cross reads as four arms round a knot)
  if (g.pile) taper *= g.top ? 1 - 0.24 * Math.exp(-m * m / 0.015) : 1 - 0.32 * Math.exp(-m * m / 0.015);
  const wob = 1 + 0.08 * (tzVn(u / (0.3 * px), 3.7, g.seed) - 0.5);
  const hw = 0.5 * g.W * taper * wob;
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
  const la = light * Math.PI / 180, sx = -Math.cos(la) * 0.045 * px, sy = Math.sin(la) * 0.045 * px, soft = 0.08 * px, r2 = Math.pow(0.05 * px, 2);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x + 0.5, Y = y + 0.5;
    let a = 0;
    for (const g of legs) {
      a = Math.max(a, 0.4 * tzLegCov(g, X - sx, Y - sy, px, soft));
      const e0 = (X - g.ax) ** 2 + (Y - g.ay) ** 2, e1 = (X - g.bx) ** 2 + (Y - g.by) ** 2;
      a = Math.max(a, 0.3 * Math.exp(-Math.min(e0, e1) / r2));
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
  const sp1 = 0.03 + 0.3 * sheen, e1 = 2 + 10 * sheen * sheen, sp2 = 0.04 + 0.1 * sheen;
  const fine = tzSmooth(14, 36, px), fuzz = tzSmooth(16, 40, px);
  const N = S * S, nl = legs.length, cs = Math.max(1, 0.05 * px);
  // pass 1: per leg height, coverage, albedo, fibre direction, occlusion, sheen flecks
  const Gm = [], Hm = [], Cm = [], Am = [], Dx = [], Dy = [], Om = [];
  for (let k = 0; k < nl; k++) {
    const g = legs[k], G = new Float32Array(N), H = new Float32Array(N), C = new Float32Array(N), A = new Float32Array(N), FX = new Float32Array(N), FY = new Float32Array(N), O = new Float32Array(N);
    const edgeSoft = Math.max(1.2, 0.03 * px), plyPx = g.pw;
    const f1 = Math.max(2, Math.min(30, plyPx / 1.7)), f2 = f1 / 2.7;             // hairline fibres per ply, and their bundles
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, X = x + 0.5, Y = y + 0.5, q = tzLegAt(g, X, Y, px);
      if (q.u < -2 || q.u > g.L + 2 || Math.abs(q.v) > q.hw + 0.1 * px + 2) continue;
      const clip = tzClipAt(geo, X, Y, cs);
      if (clip <= 0) continue;
      const as = Math.min(1, Math.abs(q.s)), sc1 = Math.max(-1, Math.min(1, q.s));
      // the rope: plies slanted by the twist, bending over the bundle like a helix seen from above, uneven in width
      const gb = (q.u - g.cot * q.hw * (0.8 * sc1 + 0.2 * Math.asin(sc1) * (2 / Math.PI))) / g.bw + g.phase;
      const gj = gb + g.warp * (tzVn(gb * 0.9, sc1 * 0.5 + 1.3, g.seed + 7) - 0.5);
      const band = Math.floor(gj), tb = gj - band, tc2 = (2 * tb - 1) * 0.9;
      const plyH = 0.85 + 0.3 * tzVn(band * 1.91, 0.3, g.seed + 29);
      const ply = Math.pow(1 - tc2 * tc2, 0.7) * plyH;
      const h0 = Math.sqrt(Math.max(0, 1 - as * as));
      // hairline fibres along the twist and the bundles they gather in (noise across them, stretched along them)
      const fa = tzVn(gj * f1, q.v / (0.08 * px) + band * 7.3, g.seed + 11);
      const fb = tzVn(gj * f2, q.v / (0.18 * px) + band * 3.1, g.seed + 13);
      let groove = 1;
      if (g.groove) { const sp = (q.s + 1) / 2 * (g.groove + 1), f = sp - Math.floor(sp); groove = 1 - 0.04 * Math.exp(-Math.pow(Math.min(f, 1 - f) / 0.12, 2)) * (as < 0.92 ? 1 : 0); }
      const dive = tzSmooth(TZ_HOLE, TZ_HOLE + 0.16, q.end);              // into the hole
      let h = q.hw * (0.85 * h0 + 0.28 * ply * Math.pow(h0, 0.4)) * groove;
      h += q.hw * fine * (0.05 * (fa - 0.5) + 0.1 * (fb - 0.5)) * h0;
      h *= 0.35 + 0.65 * dive;
      const m = q.t - 0.5;
      if (g.pile) h += g.top ? 0.03 * px * Math.exp(-m * m / 0.03) : -0.04 * px * Math.exp(-m * m / 0.02);   // the top leg piles over the bottom one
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
      // albedo: a shade per ply, fibre striations
      const shade = 0.9 + 0.2 * tzVn(band * 1.37, 0.5, g.seed + 23);
      const al = shade * (1 - fine * (0.16 * (1 - fa) + 0.08 * (1 - fb))) * (1 + 0.14 * fine * tzSmooth(0.62, 0.95, fa));
      // occlusion: crevices between plies, between fibre bundles, the dive into the hole, the bundle's flanks (soft)
      let ao = (0.72 + 0.28 * Math.pow(Math.min(1, ply), 0.5)) * (1 - 0.35 * fine * tzSmooth(0.3, 0.08, fb)) * (0.7 + 0.3 * Math.pow(h0, 0.6)) * groove;
      ao = 1 - (1 - ao) * (0.75 + 0.25 * h0);
      if (g.pile && !g.top) ao *= 0.74;
      ao *= 0.4 + 0.6 * dive;
      const dudv = g.cot * (0.8 + 0.2 * (2 / Math.PI) / Math.sqrt(Math.max(0.08, 1 - as * as))), fl = Math.hypot(dudv, 1);
      FX[i] = (g.ux * dudv + g.nx) / fl; FY[i] = (g.uy * dudv + g.ny) / fl;
      H[i] = h; C[i] = Math.max(cov, haze); A[i] = al; O[i] = ao;
      G[i] = (0.45 + 1.5 * fine * fa * fa * fa) * (0.35 + 0.9 * Math.pow(h0, 1.5));   // on the crown, broken along the fibres                // the sheen broken along the fibres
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
        if (g.pile && !g.top) sh = 1 - 0.6 * tzLegCov(legs[1], x + 0.5 - sdx * 0.05 * px, y + 0.5 - sdy * 0.05 * px, px, 0.06 * px);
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
    const n = (rnd() * 3.2) | 0;
    ctx.save(); ctx.beginPath(); ctx.rect(geo.lo, geo.lo, geo.hi - geo.lo, geo.hi - geo.lo); ctx.clip();
    ctx.lineCap = 'round';
    const lc = base.map(v => tzLin2S(Math.min(1, v * 1.15 + 0.03)));
    for (let j = 0; j < n; j++) {
      const g = legs[(rnd() * nl) | 0], t = 0.2 + 0.6 * rnd(), side = rnd() < 0.5 ? -1 : 1;
      const bx = g.ax + g.ux * g.L * t + g.nx * side * g.W * 0.42, by = g.ay + g.uy * g.L * t + g.ny * side * g.W * 0.42;
      const len = (0.06 + 0.12 * rnd()) * px, ang = Math.atan2(g.ny * side, g.nx * side) + (rnd() - 0.5) * 1.8;
      const ex2 = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len;
      const mx = (bx + ex2) / 2 + (rnd() - 0.5) * len * 0.7, my = (by + ey) / 2 + (rnd() - 0.5) * len * 0.7;
      ctx.strokeStyle = `rgba(${lc[0]},${lc[1]},${lc[2]},${0.35 + 0.25 * rnd()})`; ctx.lineWidth = Math.max(0.5, px / 160);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(mx, my, ex2, ey); ctx.stroke();
    }
    ctx.restore();
  }
  return cv;
}
