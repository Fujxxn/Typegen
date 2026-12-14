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
// How a leg is modelled (per pixel, ImageData): a lens from corner hole to corner hole, its tips pointed and diving into
// the holes TZ_HOLE short of their middles (a dark diamond of cloth stays open round each hole). In a cross the top leg
// '\' is the narrower, brighter, higher lens; the bottom one '/' is pressed flat under it, wider, darker, and shows at its
// arms, with a thin dark crease along both sides of the top leg and its soft shadow. Across a leg lie its strands (1-3),
// winding round each other; each strand is a twisted bundle that shows as 2-3 uneven slanted bumps along the leg (its
// own phase, slant and bump lengths), with hairline fibres along the twist (noise across them, stretched along them),
// crisp at large cells and fading at small ones. The edge is soft and ragged, with a haze of loose fibres and a few
// short stray fibres. Lighting: normals from the height map; wrapped, soft diffuse with a cool ambient; shadows that deepen the colour instead of
// greying it (each channel darkens by its own power, as light through dyed fibre does); a broad soft sheen along the
// fibres (two Kajiya-Kay lobes on the fibre tangent) in the floss's own hue; a soft shoulder so white and gold never
// blow out. The top leg throws a soft shadow on the bottom leg. Nothing ever lies past 15 % of a cell outside the cell
// (ledger R1), the fuzz and stray fibres included.
const TZ_VARIANTS = 6, TZ_THREAD_PX = 128, TZ_HOLE = 0.07;   // TZ_HOLE: where a leg goes out of sight, in leg lengths from the hole
const TZ_THREAD_MAX = 600, TZ_THREAD_PICS = new Map();
// leg width (in cells) for 1, 2, 3 strands, at the leg's middle (ledger R2: matched to references/tatreez/)
const TZ_LEG_W = [0, 0.5, 0.56, 0.62];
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
  const W = TZ_LEG_W[strands] * px * (0.95 + 0.1 * rnd()) * (top ? 1 : 1.25);   // the bottom leg, pressed flat under the top one, spreads
  // the strands side by side, each a twisted bundle: 2-3 uneven slanted bumps along the leg, its own phase and slant
  const lanes = [];
  for (let k = 0; k < strands; k++) lanes.push({
    bw: L * (1 - 2 * TZ_HOLE) / (2.1 + 0.9 * rnd()),   // one bump's length along the leg
    sk: 0.8 + 0.4 * rnd(),                           // the slant: how far a bump runs along the leg across half the strand, in half-strand widths
    phase: rnd() * 10, warp: 0.25 + 0.25 * rnd(), seed: (rnd() * 1e9) | 0,
    h: 0.9 + 0.2 * rnd(), off: (rnd() - 0.5) * 0.12, // its fullness, and its place a little off the even split
  });
  return {
    ax, ay, bx, by, L, ux, uy, nx: -uy, ny: ux, W, top, lanes, n: strands, pw: top ? 0.5 : 0.34,   // pw: how fast the lens fills out
    sag: (rnd() - 0.5) * 0.04 * px,                // tension: the middle pulled a little to one side
    lean: (rnd() - 0.5) * 0.2,                     // fullest a little off the middle
    seed: (rnd() * 1e9) | 0, tone: (0.95 + 0.1 * rnd()) * (top ? 1.04 : 0.74),
  };
}
// where (x, y) falls on a leg: { u, t, end, s, hw, v } (s: -1..1 across, hw: half width there)
function tzLegAt(g, x, y, px) {
  const dx = x - g.ax, dy = y - g.ay, u = dx * g.ux + dy * g.uy, t = u / g.L;
  const tc = Math.min(1, Math.max(0, t)), end = Math.min(tc, 1 - tc);
  // a lens from hole to hole: pointed tips that dive into the holes TZ_HOLE short of their middles (so a dark diamond
  // of cloth stays open round each hole), full over the middle; it stays inside its cell (ledger R1)
  const e = Math.max(0, (end - TZ_HOLE) / (0.5 - TZ_HOLE)), m = tc - 0.5 - g.lean * 0.2;
  let taper = Math.pow(Math.sin(Math.PI / 2 * Math.min(1, e * (1 + 0.4 * Math.sign(m) * g.lean))), g.pw);
  taper = Math.min(taper, 5 * e);                    // the very tip pointed
  const wob = 1 + 0.08 * (tzVn(u / (0.3 * px), 3.7, g.seed) - 0.5);
  const hw = Math.max(1e-3, 0.5 * g.W * taper * wob);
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
      // which strand: the leg split across into g.n bundles side by side, each its own rounded cylinder
      const sw = g.n > 1 ? 0.3 * (tzVn(q.u / (0.22 * px), 1.7, g.seed + 3) - 0.5) : 0;   // the strands wind round each other
      const sp = Math.max(0, Math.min(0.9999, (q.s + sw + 1) / 2)) * g.n, li = Math.floor(sp), ln = g.lanes[li];
      let sl = (sp - li) * 2 - 1 - ln.off; sl = Math.max(-1, Math.min(1, sl));
      const laneH = (0.4 + 0.6 * Math.sqrt(Math.max(0, 1 - sl * sl))) * ln.h, lhw = q.hw / g.n;
      // the strand's twist: 2-3 uneven bumps slanted across it, bending over it as a helix does
      const fsl = 0.8 * sl + 0.2 * Math.asin(sl) * (2 / Math.PI);
      const gb = (q.u - ln.sk * lhw * fsl) / ln.bw + ln.phase;
      const gj = gb + ln.warp * (tzVn(gb * 1.1, sl * 0.6 + 1.3, ln.seed) - 0.5);
      const band = Math.floor(gj), tb = gj - band, tc2 = 2 * tb - 1;
      const bump = Math.pow(1 - tc2 * tc2, 0.55) * (0.8 + 0.4 * tzVn(band * 1.91, 0.3, ln.seed + 29));
      // hairline fibres along the twist, and the bundles they gather in (noise across them, stretched along them)
      const bandPx = ln.bw * 0.6, f1 = Math.max(3, Math.min(40, bandPx / 1.5)), f2 = f1 / 3;
      const fa = tzVn(gj * f1, q.v / (0.1 * px) + band * 7.3, ln.seed + 11);
      const fb = tzVn(gj * f2, q.v / (0.2 * px) + band * 3.1, ln.seed + 13);
      const dive = tzSmooth(TZ_HOLE, TZ_HOLE + 0.14, q.end);              // into the hole
      let h = q.hw * (0.55 * h0 + 0.38 * laneH * (0.3 + 0.7 * bump));
      h += q.hw * fine * (0.08 * (fa - 0.5) + 0.1 * (fb - 0.5)) * h0;
      h *= 0.3 + 0.7 * dive;
      const m = q.t - 0.5;
      if (g.pile) h += g.top ? 0.06 * px * Math.exp(-m * m / 0.05) : -0.03 * px * Math.exp(-m * m / 0.03);   // the top leg lies over the bottom one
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
      // albedo: a shade per bump, fibre striations
      const shade = 0.92 + 0.16 * tzVn(band * 1.37 + li * 5, 0.5, ln.seed + 23);
      const fs = tzSmooth(0.3, 0.7, fa);                                   // crisp hairlines
      const al = shade * (1 - fine * (0.32 * (1 - fs) + 0.14 * (1 - fb))) * (1 + 0.2 * fine * tzSmooth(0.6, 0.95, fa));
      // occlusion: the crease between bumps and between strands, the fibre bundles, the dive into the hole, the flanks
      let ao = (0.5 + 0.5 * Math.pow(bump, 0.6)) * (0.72 + 0.28 * Math.pow(laneH / ln.h, 0.35)) * (1 - 0.3 * fine * tzSmooth(0.3, 0.08, fb));
      ao = 1 - (1 - ao) * (0.7 + 0.3 * h0);
      ao *= (0.72 + 0.28 * Math.pow(h0, 0.5)) * (0.35 + 0.65 * dive);
      const dsl = 0.8 + 0.2 * (2 / Math.PI) / Math.sqrt(Math.max(0.08, 1 - sl * sl));
      const dudv = ln.sk * dsl, fl = Math.hypot(dudv, 1);
      FX[i] = (g.ux * dudv + g.nx) / fl; FY[i] = (g.uy * dudv + g.ny) / fl;
      H[i] = h; C[i] = Math.max(cov, haze); A[i] = al; O[i] = ao;
      G[i] = (0.5 + 1.3 * fine * fa * fa * fa) * (0.4 + 0.8 * Math.pow(h0, 1.5)) * (0.6 + 0.4 * bump);   // on the crown of each bump, broken along the fibres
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
        if (g.pile && !g.top) sh = (1 - 0.55 * tzLegCov(legs[1], x + 0.5 - sdx * 0.08 * px, y + 0.5 - sdy * 0.08 * px, px, 0.07 * px)) * (1 - 0.7 * tzLegCov(legs[1], x + 0.5, y + 0.5, px, 0.07 * px));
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
