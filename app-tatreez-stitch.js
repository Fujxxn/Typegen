/* app-tatreez-stitch.js: the Stitched look of a Tatreez layer (l.tzLook.look === 'stitched'): every stitch as floss on cloth.
   tzLookOf / tzLookClean / tzLookSet and the menu and Properties rows are in app-tatreez.js; tzPaint hands over here.
   tzStitchPaint for now paints what the Chart look paints; the thread pictures (tzThreadPic) are below. Check: node _test/regress/ui.js tatreez-stitched
   Look at the thread pictures: node _test/rigs/tatreez-stitch-sheet.js (passes/tatreez/stitched/) */

// Painted into c in the layer's units, like tzChartPaint; look = tzLookOf(l)
function tzStitchPaint(c, l, look) {
  return tzChartPaint(c, l);
}

/* ---------------- thread pictures ---------------- */
// tzThreadPic(color, px, kind, opts, variant) -> a canvas ceil(px * 1.5) square with one stitch of floss drawn on a cell
// px device pixels wide, centred: kind 'x' (a full cross: '/' under, '\' on top), '/' or '\' (a half stitch); opts
// { strands 1-3, sheen 0-1, light: degrees the light comes from, 0 = right, 90 = up }. The stitch's drop shadow is in the
// picture (black, see-through) so it falls on whatever cloth is under it. Deterministic: every random number is seeded
// from the arguments, so variant 0..TZ_VARIANTS-1 gives the same picture every time.
//
// How a leg is modelled (per pixel, ImageData): a band from corner hole to corner hole, narrowed, pressed down and
// darkened where it dives into the hole; across it a rounded bundle (height sqrt(1 - s^2)); along it the floss is a rope:
// slanted ply bands (the twist) that curve over the bundle as a helix does (asin(s)), each band its own small cylinder
// with a deep groove between bands and its own slight shade; inside each band fine fibres run along the twist (value
// noise across them), fuzz breaks the silhouette and a few stray fibres stand off it. Normals come from the height map,
// lit by the light direction (wrapped Lambert) with a hair-like sheen along the fibres (Kajiya-Kay with the fibre
// tangent on the surface), so the shine runs along the twist and sits on each ply's crown. The top leg throws a soft
// shadow on the bottom leg; both throw one on the cloth. Width swells past the cell by at most 15 % (ledger R1).
const TZ_VARIANTS = 6;
const TZ_THREAD_MAX = 600, TZ_THREAD_PICS = new Map();
// leg width (in cells) for 1, 2, 3 strands, at the leg's middle
const TZ_LEG_W = [0, 0.52, 0.7, 0.82];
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
function tzLinRgb(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim()) || /^#?([0-9a-f]{3})$/i.exec(String(c || '').trim());
  if (!m) return [0.5, 0.1, 0.1];
  const h = m[1].length === 3 ? m[1].replace(/./g, x => x + x) : m[1];
  return [0, 2, 4].map(i => tzToLin(parseInt(h.slice(i, i + 2), 16) / 255));
}
function tzCanvas(n) {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
  return new OffscreenCanvas(n, n);
}

function tzThreadPic(color, px, kind, opts, variant) {
  px = Math.max(4, Math.round(px));
  kind = kind === '/' || kind === '\\' ? kind : 'x';
  const o = opts || {}, strands = Math.min(3, Math.max(1, Math.round(o.strands || 2))), sheen = Math.min(1, Math.max(0, o.sheen == null ? 0.5 : +o.sheen));
  const light = Number.isFinite(+o.light) ? +o.light : 135, vr = ((variant | 0) % TZ_VARIANTS + TZ_VARIANTS) % TZ_VARIANTS;
  const key = color + '|' + px + '|' + kind + '|' + strands + '|' + sheen + '|' + light + '|' + vr;
  const hit = TZ_THREAD_PICS.get(key);
  if (hit) { TZ_THREAD_PICS.delete(key); TZ_THREAD_PICS.set(key, hit); return hit; }
  const pic = tzThreadDraw(color, px, kind, strands, sheen, light, vr);
  TZ_THREAD_PICS.set(key, pic);
  while (TZ_THREAD_PICS.size > TZ_THREAD_MAX) TZ_THREAD_PICS.delete(TZ_THREAD_PICS.keys().next().value);
  return pic;
}

// one leg's geometry, from hole a to hole b (canvas pixels), its own seeded twist and wobble
function tzLeg(ax, ay, bx, by, px, strands, rnd, top) {
  const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
  const W = TZ_LEG_W[strands] * px * (0.94 + 0.12 * rnd());
  return {
    ax, ay, L, ux, uy, nx: -uy, ny: ux, W, top,
    sag: (rnd() - 0.5) * 0.03 * px,               // tension: the middle pulled a little to one side
    bw: W * (strands === 1 ? 0.55 : 0.48) * (0.92 + 0.16 * rnd()),   // band spacing along the leg
    cot: 1 / Math.tan((44 + 10 * rnd()) * Math.PI / 180),           // twist: how slanted the ply bands are
    phase: rnd() * 10, seed: (rnd() * 1e9) | 0,
    groove: strands - 1, tone: 0.96 + 0.08 * rnd(),                           // strands lying side by side: faint grooves along the leg
  };
}
// where (x, y) falls on a leg: { u, t, s, hw } (s: -1..1 across, hw: half width there)
function tzLegAt(g, x, y, px) {
  const dx = x - g.ax, dy = y - g.ay, u = dx * g.ux + dy * g.uy, t = u / g.L;
  const tc = Math.min(1, Math.max(0, t)), end = Math.min(tc, 1 - tc);
  // a lens: full in the middle, pointed where it dives into the hole, so the four holes round a cell stay open
  const taper = 0.1 + 0.9 * Math.pow(Math.sin(Math.PI * Math.min(0.5, end)), 0.6);
  const wob = 1 + 0.07 * (tzVn(u / (0.35 * px), 3.7, g.seed) - 0.5);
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

function tzThreadDraw(color, px, kind, strands, sheen, light, vr) {
  const S = Math.ceil(px * 1.5), off = (S - px) / 2, cv = tzCanvas(S), ctx = cv.getContext('2d');
  const rnd = tzRng(tzHash(color + '|' + px + '|' + kind + '|' + strands + '|' + vr) ^ 0x9e3779b9);
  // the variant's small turn (at most 2 degrees) about the cell's middle
  const turn = (rnd() - 0.5) * 4 * Math.PI / 180, cx = off + px / 2, cy = cx;
  const rot = (x, y) => { const c = Math.cos(turn), s = Math.sin(turn), dx = x - cx, dy = y - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; };
  const ins = 0.02 * px, lo = off + ins, hi = off + px - ins;
  const slash = () => { const a = rot(lo, hi), b = rot(hi, lo); return [a[0], a[1], b[0], b[1]]; };     // '/': bottom left to top right
  const back = () => { const a = rot(lo, lo), b = rot(hi, hi); return [a[0], a[1], b[0], b[1]]; };      // '\'
  const legs = [];
  if (kind === 'x') { legs.push(tzLeg(...slash(), px, strands, rnd, false)); legs.push(tzLeg(...back(), px, strands, rnd, true)); }
  else legs.push(tzLeg(...(kind === '/' ? slash() : back()), px, strands, rnd, true));
  const base = tzLinRgb(color), lum = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2];
  // light: towards it, from up the canvas at 135 = top left; 45 degrees up from the cloth
  const la = light * Math.PI / 180, Lx = Math.cos(la) * 0.72, Ly = -Math.sin(la) * 0.72, Lz = 0.69;
  const hl = Math.hypot(Lx, Ly, Lz + 1), Hx = Lx / hl, Hy = Ly / hl, Hz = (Lz + 1) / hl;
  const fine = tzSmooth(14, 40, px);                 // fibre detail fades out where it would be under a pixel
  const fuzz = tzSmooth(18, 44, px);
  const N = S * S, nl = legs.length;
  // pass 1: per leg height, coverage, albedo, fibre direction, occlusion
  const Gm = [], Hm = [], Cm = [], Am = [], Dx = [], Dy = [], Om = [];
  for (let k = 0; k < nl; k++) {
    const g = legs[k], G = new Float32Array(N), H = new Float32Array(N), C = new Float32Array(N), A = new Float32Array(N), FX = new Float32Array(N), FY = new Float32Array(N), O = new Float32Array(N);
    const edgeSoft = Math.max(1, 0.025 * px), plyPx = g.bw * 0.75;
    g.f1 = Math.max(2, Math.min(8, plyPx / 3.2)); g.f2 = Math.max(3, Math.min(18, plyPx / 2.3));   // fibres per ply, never finer than a pixel can show
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, q = tzLegAt(g, x + 0.5, y + 0.5, px);
      if (q.u < -2 || q.u > g.L + 2 || Math.abs(q.v) > q.hw + 0.08 * px + 2) continue;
      const as = Math.min(1, Math.abs(q.s));
      // the rope: ply bands slanted by the twist, bending over the bundle like a helix seen from above
      const sc1 = Math.max(-1, Math.min(1, q.s)), gb = (q.u - g.cot * q.hw * (0.8 * sc1 + 0.2 * Math.asin(sc1) * (2 / Math.PI))) / g.bw + g.phase;
      const gj = gb + 0.3 * (tzVn(gb * 0.8, q.s * 0.6 + 1.3, g.seed + 7) - 0.5);
      const band = Math.floor(gj), tb = gj - band, tc2 = (2 * tb - 1) * 0.9;
      const ply = Math.pow(1 - tc2 * tc2, 0.75);                 // each ply a plump cylinder of its own
      const h0 = Math.sqrt(Math.max(0, 1 - as * as));
      // fibres along the twist inside each ply (noise across them, stretched along them)
      const fib = tzVn(gj * g.f1, q.s * 0.7, g.seed + 11);
      const fib2 = tzVn(gj * g.f2, q.s * 2.6, g.seed + 13);
      let groove = 1;
      if (g.groove) { const sp = (q.s + 1) / 2 * (g.groove + 1), f = sp - Math.floor(sp); groove = 1 - 0.1 * Math.exp(-Math.pow(Math.min(f, 1 - f) / 0.12, 2)) * (as < 0.92 ? 1 : 0); }
      const dive = tzSmooth(0, 0.2, q.end);              // into the hole
      let h = q.hw * (0.36 * Math.pow(h0, 0.7) + 0.42 * ply * Math.pow(h0, 0.4)) * groove;
      h += q.hw * 0.14 * fine * (fib - 0.5) * h0;
      h *= 0.35 + 0.65 * dive;
      if (g.top) h += 0.04 * px * Math.sin(Math.PI * Math.min(1, Math.max(0, q.t)));   // the top leg rides over the bottom one
      // coverage: soft silhouette broken by fuzz
      const fz = fuzz * (0.6 * (tzVn(q.u / (0.018 * px + 0.5), q.v > 0 ? 5 : 9, g.seed + 17) - 0.5));
      const dEdge = (Math.abs(q.v) - q.hw * (1 + 0.12 * fz)) / edgeSoft;
      let cov = Math.min(1, Math.max(0, 0.5 - dEdge));
      cov *= Math.min(1, Math.max(0, 0.5 + Math.min(q.u, g.L - q.u) / edgeSoft));
      // a haze of loose fibres just past the edge (lit flat, O < 0 marks it)
      let haze = 0;
      if (fuzz > 0 && cov < 1) {
        const out = (Math.abs(q.v) - q.hw) / (0.07 * px);
        if (out > -0.2 && out < 1 && q.end > 0.06) {
          const st = tzVn(q.u / (0.012 * px + 0.4), out * 2 + (q.v > 0 ? 40 : 80), g.seed + 19);
          haze = fuzz * 0.45 * Math.max(0, st - 0.4) * 1.8 * (1 - Math.max(0, out));
        }
      }
      if (cov <= 0 && haze <= 0) continue;
      if (cov < haze * 0.5) { C[i] = haze; O[i] = -1; A[i] = 1; continue; }
      // albedo: a shade per ply, fibre streaks, a little lighter on the crowns (loose fibre catches light)
      const bandShade = 0.92 + 0.16 * tzVn(band * 1.37, 0.5, g.seed + 23);
      const gap = fine * tzSmooth(0.36, 0.14, fib);          // dark slits between fibre bundles
      let al = bandShade * (1 - 0.12 * fine * (1 - fib) - 0.1 * fine * (1 - fib2));
      al *= 0.92 + 0.08 * ply;
      // occlusion: valleys between plies and strands, the dive into the hole, the bundle's flanks
      let ao = (0.6 + 0.4 * Math.pow(ply, 0.5)) * (1 - 0.35 * gap) * (0.72 + 0.28 * Math.pow(h0, 0.5)) * groove * (g.top ? 1 : 0.88);
      ao = 1 - (1 - ao) * (0.5 + 0.5 * h0);              // valleys show most on the crown, less on the flanks
      ao *= 0.35 + 0.65 * dive;
      // the fibre direction in the canvas: along the ply bands (constant gb), steeper over the bundle's middle
      const dudv = g.cot * (0.8 + 0.2 * (2 / Math.PI) / Math.sqrt(Math.max(0.08, 1 - as * as)));
      const fu = dudv, fv = 1, fl = Math.hypot(fu, fv);
      FX[i] = (g.ux * fu + g.nx * fv) / fl; FY[i] = (g.uy * fu + g.ny * fv) / fl;
      H[i] = h; C[i] = Math.max(cov, haze); A[i] = al; O[i] = ao; G[i] = 1 + 2.2 * fine * (fib2 * fib2 * fib2 - 0.25);
    }
    Gm.push(G); Hm.push(H); Cm.push(C); Am.push(A); Dx.push(FX); Dy.push(FY); Om.push(O);
  }
  // shadows: the top leg on the bottom one, both legs on the cloth, cast away from the light
  const sdx = -Math.cos(la), sdy = Math.sin(la);
  const img = ctx.createImageData(S, S), d = img.data;
  const spI = (0.05 + 0.75 * sheen) * (lum < 0.05 ? 0.8 : 1), spE = 4 + 24 * sheen * sheen;
  const sc = base.map(v => { const t = Math.min(1, v * 1.5 + 0.03 + 0.1 * lum); return t + (1 - t) * (0.06 + 0.2 * sheen); });   // the shine: the floss's own colour, paler as it gets glossier
  const cl = off - 0.15 * px, ch = off + px * 1.15, cs = Math.max(1, 0.06 * px);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    let pr = 0, pg = 0, pb = 0, pa = 0;              // premultiplied, bottom leg first
    for (let k = 0; k < nl; k++) {
      const cov0 = Cm[k][i];
      if (!cov0) continue;
      const H = Hm[k], g = legs[k];
      if (Om[k][i] < 0) {                              // loose fibres: thin, lit flat, a little lighter than the floss
        const f = (0.42 + 0.85 * Math.max(0, (Lz + 0.25) / 1.25)) * 1.08 * g.tone, a = cov0;
        pr = base[0] * f * a + pr * (1 - a); pg = base[1] * f * a + pg * (1 - a); pb = base[2] * f * a + pb * (1 - a); pa = a + pa * (1 - a);
        continue;
      }
      let hx = (H[y * S + Math.min(S - 1, x + 1)] - H[y * S + Math.max(0, x - 1)]) / 2;
      let hy = (H[Math.min(S - 1, y + 1) * S + x] - H[Math.max(0, y - 1) * S + x]) / 2;
      const hm = Math.hypot(hx, hy);
      if (hm > 1.4) { hx *= 1.4 / hm; hy *= 1.4 / hm; }   // the silhouette: steep, not a black rim
      let nx = -hx, ny = -hy, nz = 1; const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
      const ndl = nx * Lx + ny * Ly + nz * Lz, diff = Math.max(0, (ndl + 0.25) / 1.25);
      // Kajiya-Kay along the fibre, its tangent tilted with the surface
      let tx = Dx[k][i], ty = Dy[k][i], tz = hx * tx + hy * ty; const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
      const th = tx * Hx + ty * Hy + tz * Hz, sinTH = Math.sqrt(Math.max(0, 1 - th * th));
      let sp = spI * Math.pow(sinTH, spE) * Math.max(0, Math.min(1, ndl * 2 + 0.2));
      sp *= (0.55 + 0.9 * Om[k][i] * Am[k][i]) * Math.max(0, Gm[k][i]);   // broken into flecks along the fibres        // the shine lives on crowns and fibres, not in grooves
      let sh = 1;
      if (!g.top && nl > 1) sh = 1 - 0.5 * tzLegCov(legs[1], x + 0.5 - sdx * 0.035 * px, y + 0.5 - sdy * 0.035 * px, px, 0.06 * px);
      const ao = Om[k][i], al = Am[k][i], amb = 0.3, lit = (amb + 0.95 * diff) * g.tone * ao * sh;
      const r = base[0] * al * lit + sp * sc[0] * sh, gg = base[1] * al * lit + sp * sc[1] * sh, b = base[2] * al * lit + sp * sc[2] * sh;
      let a = cov0;
      const xx = x + 0.5, yy = y + 0.5;
      a *= tzSmooth(cl, cl + cs, xx) * tzSmooth(ch, ch - cs, xx) * tzSmooth(cl, cl + cs, yy) * tzSmooth(ch, ch - cs, yy);   // never past 15 % of a cell, faded in
      pr = r * a + pr * (1 - a); pg = gg * a + pg * (1 - a); pb = b * a + pb * (1 - a); pa = a + pa * (1 - a);
    }
    // the drop shadow on the cloth, under everything
    let sa = 0;
    if (pa < 1) {
      let c = 0;
      for (let k = 0; k < nl; k++) c = Math.max(c, tzLegCov(legs[k], x + 0.5 - sdx * 0.045 * px, y + 0.5 - sdy * 0.045 * px, px, 0.09 * px));
      sa = 0.42 * c;
    }
    const A = pa + sa * (1 - pa);
    if (A <= 0) continue;
    d[i * 4] = tzLin2S(pr / A); d[i * 4 + 1] = tzLin2S(pg / A); d[i * 4 + 2] = tzLin2S(pb / A); d[i * 4 + 3] = Math.round(A * 255);
  }
  ctx.putImageData(img, 0, 0);
  // a few stray fibres standing off the floss, close up only
  if (px >= 40) {
    const n = rnd() < 0.6 ? 1 + (rnd() < 0.3 ? 1 : 0) : 0;
    ctx.lineCap = 'round';
    for (let j = 0; j < n; j++) {
      const g = legs[(rnd() * nl) | 0], t = 0.25 + 0.5 * rnd(), side = rnd() < 0.5 ? -1 : 1;
      const bx = g.ax + g.ux * g.L * t + g.nx * side * g.W * 0.45, by = g.ay + g.uy * g.L * t + g.ny * side * g.W * 0.45;
      const len = (0.08 + 0.12 * rnd()) * px, ang = Math.atan2(g.ny * side, g.nx * side) + (rnd() - 0.5) * 1.6;
      const ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len;
      const mx = (bx + ex) / 2 + (rnd() - 0.5) * len * 0.6, my = (by + ey) / 2 + (rnd() - 0.5) * len * 0.6;
      const lc = base.map(v => tzLin2S(Math.min(1, v * 1.25 + 0.04)));
      ctx.strokeStyle = `rgba(${lc[0]},${lc[1]},${lc[2]},0.55)`; ctx.lineWidth = Math.max(0.6, px / 130);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
    }
  }
  return cv;
}
