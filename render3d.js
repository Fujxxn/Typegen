/* TGRender: the Rendered look of 3D frames, built the way Blender's EEVEE builds a frame (spec:
   docs/superpowers/specs/2026-12-02-rendered-look-design.md). This part is pure (Node and browser): the worlds a scene is lit
   by (presets, cleaning, what a direction sees), Blender's AgX view transform, the split-sum table, render settings.
   Everything is linear light, HDR (panels and emission far above 1), Z up as the 3D frame. */
(function () {
'use strict';
const sat = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const dec = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const enc = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const isHex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const hexLin = h => [1, 3, 5].map(i => dec(parseInt(h.slice(i, i + 2), 16) / 255));
const linHex = c => '#' + c.map(v => Math.round(sat(enc(v)) * 255).toString(16).padStart(2, '0')).join('');
const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, +v)) : d);
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-9 ? v.map(x => x / l) : null; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/* ---------------- worlds ---------------- */
// A world: { preset, base: 'flat' (the colour all round) | 'studio' (Blender's Material Preview room: sky, horizon, floor),
// color, strength, hdri: null | { id, rot, strength, blur }, panels: [{ name?, dir, size: [w, h] radians, color, strength,
// spin: degrees about dir, spectral? (a rainbow across its width) }] }. Panels are seen in reflections and light surfaces;
// they are never drawn to the camera.
const panelAt = (name, lin, strength, at, size, extra = {}) => ({ name, dir: norm(at), size, color: linHex(lin), strength, spin: 0, ...extra });
// the angular size of a w x h plane at distance d, seen face on
const ang = (w, h, at) => { const d = Math.hypot(...at); return [2 * Math.atan(w / 2 / d), 2 * Math.atan(h / 2 / d)]; };
const WORLDS = {
  // Blender's Material Preview room (gl3d.js mpEnv): pale sky, bright horizon, grey floor, three soft boxes
  studio: { preset: 'studio', base: 'studio', color: '#ffffff', strength: 1, hdri: null, panels: [
    panelAt('key', [1, 1, 1], 3.2, [-0.55, -0.6, 0.6], [0.56, 0.56]), panelAt('fill', [1, 1, 1], 1.6, [0.85, -0.25, 0.3], [0.32, 0.32]),
    panelAt('top', [1, 1, 1], 1.4, [0.15, 0.75, 0.65], [0.4, 0.4])] },
  // the chrome vortex study (_test/rigs/chrome-vortex.py): a black room, coloured softboxes round the piece, strips overhead
  dark: { preset: 'dark', base: 'flat', color: '#000000', strength: 1, hdri: null, panels: [
    panelAt('blueStrip', [0.15, 0.25, 1.0], 9, [-7, 3, 6], ang(2.0, 12, [-7, 3, 6])),
    panelAt('violet', [0.55, 0.2, 1.0], 6, [6, 6, 5], ang(6, 3, [6, 6, 5])),
    panelAt('green', [0.2, 1.0, 0.35], 2.5, [5, -7, 3], ang(3, 7, [5, -7, 3])),
    panelAt('white', [1, 1, 1], 10, [-3, -6, 9], ang(8, 1.2, [-3, -6, 9])),
    panelAt('rimWhite', [0.9, 0.9, 1.0], 7, [8, -1, -2], ang(1.5, 10, [8, -1, -2])),
    panelAt('topGrey', [0.8, 0.82, 0.9], 0.9, [0, 0, 22], ang(40, 40, [0, 0, 22])),
    panelAt('topWhite', [1, 1, 1], 6, [-4, 5, 18], ang(14, 1.0, [-4, 5, 18])),
    panelAt('topBlue', [0.2, 0.3, 1.0], 5, [5, 3, 18], ang(1.6, 16, [5, 3, 18])),
    panelAt('topGreen', [0.25, 1.0, 0.4], 1.2, [-6, -4, 17], ang(1.2, 10, [-6, -4, 17]))] },
  // long thin strips in the dark: the streaks of the references
  neon: { preset: 'neon', base: 'flat', color: '#000000', strength: 1, hdri: null, panels: [
    panelAt('strip1', [1, 1, 1], 12, [-1, 0.3, 0.9], [0.03, 1.6]), panelAt('strip2', [1, 1, 1], 10, [0.8, 0.5, 0.7], [0.025, 1.4], { spin: 30 }),
    panelAt('blue', [0.1, 0.25, 1], 9, [-0.3, -1, 0.5], [0.04, 1.8], { spin: -20 }), panelAt('magenta', [1, 0.1, 0.6], 6, [1, -0.6, 0.2], [0.03, 1.2]),
    panelAt('top', [0.9, 0.92, 1], 8, [0.1, 0.2, 1], [0.02, 2.0], { spin: 60 })] },
  // a dark room with one rainbow strip far brighter than white: spectral streaks on metal
  prism: { preset: 'prism', base: 'flat', color: '#000000', strength: 1, hdri: null, panels: [
    panelAt('prism', [1, 1, 1], 6, [-0.4, -0.5, 0.8], [0.5, 0.12], { spectral: true }),
    panelAt('white', [1, 1, 1], 5, [0.9, 0.3, 0.6], [0.03, 1.4])] },
  // soft grey, for satin plastic
  overcast: { preset: 'overcast', base: 'studio', color: '#8a8f96', strength: 0.8, hdri: null, panels: [
    panelAt('sky', [1, 1, 1], 1.5, [0, 0, 1], [1.6, 1.6])] },
};
const PRESET_NAMES = { studio: 'Studio', dark: 'Dark studio', neon: 'Neon strip room', prism: 'Prism', overcast: 'Overcast studio' };
function cleanPanel(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.dir) || p.dir.length !== 3 || !p.dir.every(Number.isFinite)) return null;
  const dir = norm(p.dir.map(Number));
  if (!dir) return null;
  const sz = Array.isArray(p.size) ? p.size : [];
  const out = { ...(typeof p.name === 'string' && p.name ? { name: p.name.slice(0, 40) } : {}), dir: dir.map(v => +v.toFixed(6)),
    size: [num(sz[0], 0.001, Math.PI, 0.3), num(sz[1], 0.001, Math.PI, 0.3)], color: isHex(p.color) ? p.color.toLowerCase() : '#ffffff',
    strength: num(p.strength, 0, 1000, 1), spin: num(p.spin, -360, 360, 0) };
  if (p.spectral === true) out.spectral = true;
  return out;
}
function cleanWorld(w) {
  w = w && typeof w === 'object' ? w : {};
  const preset = Object.prototype.hasOwnProperty.call(WORLDS, w.preset) ? w.preset : 'studio', d = WORLDS[preset];
  const h = w.hdri && typeof w.hdri === 'object' && typeof w.hdri.id === 'string' && w.hdri.id ? w.hdri : null;
  return { preset, base: w.base === 'studio' || w.base === 'flat' ? w.base : d.base, color: isHex(w.color) ? w.color.toLowerCase() : d.color,
    strength: num(w.strength, 0, 100, d.strength),
    hdri: h ? { id: h.id, rot: num(h.rot, -360, 360, 0), strength: num(h.strength, 0, 100, 1), blur: num(h.blur, 0, 1, 0) } : null,
    panels: (Array.isArray(w.panels) ? w.panels : d.panels).map(cleanPanel).filter(Boolean).slice(0, 32) };
}
for (const w of Object.values(WORLDS)) w.panels = w.panels.map(cleanPanel);      // (the presets in their cleaned form, so cleaning one changes nothing)
// each panel's frame: across (u, its width), along (v, its height), turned by spin about dir
function panelFrame(p) {
  const d = p.dir, up = Math.abs(d[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1];
  let u = norm(cross(up, d)), v = cross(d, u);
  const s = p.spin * Math.PI / 180, c = Math.cos(s), n = Math.sin(s);
  return { u: u.map((x, k) => x * c + v[k] * n), v: v.map((x, k) => x * c - u[k] * n) };
}
// a rainbow across a spectral panel's width: x from -0.5 (red) to 0.5 (violet)
function spectrum(x) {
  const h = sat(x + 0.5) * 270, i = Math.floor(h / 60) % 6, f = h / 60 - Math.floor(h / 60);
  return [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][i];
}
// Blender's Material Preview room as a base: the same sky, horizon and floor as gl3d.js's mpEnv (without its boxes, which
// are this world's panels)
function studioBase(d) {
  const z = d[2], w = 0.02, mix = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);
  const sky = mix([0.82, 0.84, 0.88], [0.42, 0.47, 0.55], smooth(0, 0.85, z)), gnd = mix([0.3, 0.29, 0.28], [0.08, 0.08, 0.08], smooth(0, -0.7, z));
  const glow = 0.35 * Math.exp(-Math.abs(z) / 0.025);
  return mix(gnd, sky, smooth(-w, w, z)).map(x => x + glow);
}
// the linear HDR light seen in direction d (unit, Z up), panels included; an HDRI is sampled on the graphics card
function worldAt(world, d) {
  const w = world.panels ? world : cleanWorld(world), tint = hexLin(w.color).map(x => x * w.strength);
  const out = w.base === 'studio' ? studioBase(d).map((x, k) => x * tint[k]) : tint.slice();
  for (const p of w.panels) {
    const c = dot(d, p.dir);
    if (c <= 0) continue;
    const f = panelFrame(p), x = Math.atan2(dot(d, f.u), c) / p.size[0], y = Math.atan2(dot(d, f.v), c) / p.size[1];
    const e = 0.04, k = smooth(0.5, 0.5 - e, Math.abs(x)) * smooth(0.5, 0.5 - e, Math.abs(y));
    if (k <= 0) continue;
    const col = p.spectral ? spectrum(x) : hexLin(p.color);
    for (let i = 0; i < 3; i++) out[i] += col[i] * p.strength * k;
  }
  return out;
}

/* ---------------- AgX ---------------- */
// Blender's AgX view (sRGB display), as a chain a shader can run: Rec.709 -> FilmLight E-Gamut -> inset matrix -> log2 over
// Blender's 25 stops (-12.47393 .. 12.5260688) -> one curve per look -> outset matrix -> back to Rec.709 -> sRGB. Blender
// does the middle with a 3D table (AgX_Base_sRGB.cube); the matrices, curves and looks' saturation here are fitted to its
// output by _test/tools/fit-agx.js on samples made by _test/tools/make-agx-fixture.py (mean error ~0.5/255).
const AGX = {"inset":[0.0432191,-0.076443,0.1082534,-0.0106215,0.0567534,0.0233858],"outset":[-0.0375747,0.1271801,-0.077455,0.1229901,-0.0598176,-0.040396],"sat":{"base":1,"punchy":0.995,"high":0.945,"veryhigh":0.895},"curves":{"base":[0,0.000002,0.00001,0.00003,0.000066,0.000126,0.000218,0.000355,0.000553,0.000836,0.001232,0.00178,0.002539,0.003583,0.005018,0.006985,0.009682,0.01338,0.018527,0.02565,0.035485,0.049043,0.067677,0.092983,0.126714,0.170126,0.222868,0.281391,0.342781,0.405446,0.467937,0.529084,0.588072,0.644364,0.697578,0.747559,0.794311,0.837546,0.877678,0.914994,0.949707,0.981374,0.99978,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],"punchy":[0,0.000109,0.000113,0.000118,0.000123,0.000127,0.000132,0.000137,0.000147,0.000163,0.000188,0.000228,0.00029,0.000397,0.000577,0.000906,0.001541,0.002731,0.004775,0.008031,0.012945,0.020286,0.030924,0.045805,0.065975,0.092292,0.126057,0.169732,0.223058,0.28262,0.345219,0.409287,0.473208,0.535765,0.596157,0.653678,0.708045,0.759046,0.806667,0.850973,0.892118,0.930245,0.965526,0.997105,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],"high":[0,0,0,0,0,0,0,0,0.000003,0.000019,0.000063,0.000153,0.000313,0.000584,0.001028,0.001735,0.002844,0.004566,0.007278,0.011515,0.01811,0.028446,0.044859,0.070441,0.109362,0.166335,0.240853,0.324965,0.413176,0.500507,0.583533,0.66164,0.73397,0.799513,0.858506,0.912067,0.96051,0.99857,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],"veryhigh":[0,0,0,0,0,0,0,0,0,0,0.000004,0.000028,0.000092,0.000224,0.000472,0.000901,0.001637,0.002853,0.004854,0.008173,0.013568,0.022669,0.037625,0.062431,0.102854,0.164743,0.248685,0.344395,0.442877,0.539103,0.630339,0.712924,0.788584,0.855569,0.915582,0.968955,0.999564,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]}};
const mm = (A, B) => A.map(r => [0, 1, 2].map(c => r[0] * B[0][c] + r[1] * B[1][c] + r[2] * B[2][c]));
const mul = (M, v) => [0, 1, 2].map(r => M[r][0] * v[0] + M[r][1] * v[1] + M[r][2] * v[2]);
const inv3 = m => { const [a, b, c] = m, d = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  return [[(b[1] * c[2] - b[2] * c[1]) / d, (a[2] * c[1] - a[1] * c[2]) / d, (a[1] * b[2] - a[2] * b[1]) / d], [(b[2] * c[0] - b[0] * c[2]) / d, (a[0] * c[2] - a[2] * c[0]) / d, (a[2] * b[0] - a[0] * b[2]) / d], [(b[0] * c[1] - b[1] * c[0]) / d, (a[1] * c[0] - a[0] * c[1]) / d, (a[0] * b[1] - a[1] * b[0]) / d]]; };
const M709 = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
const XYZ_E = [[1.5250528, -0.3159135, -0.1226583], [-0.5091526, 1.3333274, 0.1382844], [0.0957153, 0.0508974, 0.7879558]];
const rowsOne = p => [[1 - p[0] - p[1], p[0], p[1]], [p[2], 1 - p[2] - p[3], p[3]], [p[4], p[5], 1 - p[4] - p[5]]];
const TO_E = mm(XYZ_E, M709), FROM_E = inv3(TO_E);
const AGX_IN = mm(rowsOne(AGX.inset), TO_E), AGX_OUT = mm(FROM_E, rowsOne(AGX.outset));      // (as a shader takes them)
const AGX_LO = -12.47393, AGX_SPAN = 12.5260688117 + 12.47393, AGX_N = AGX.curves.base.length;
const LOOKS = ['base', 'punchy', 'high', 'veryhigh'];
function agx(rgb, look = 'base', exposure = 0) {
  const C = AGX.curves[look] || AGX.curves.base, s = AGX.sat[look] ?? 1, k = Math.pow(2, exposure);
  let t = mul(AGX_IN, rgb.map(v => v * k)).map(v => sat((Math.log2(Math.max(v, 1e-10)) - AGX_LO) / AGX_SPAN));
  if (s !== 1) { const l = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; t = t.map(x => l + s * (x - l)); }
  const d = t.map(x => { const p = sat(x) * (AGX_N - 1), i = Math.min(AGX_N - 2, Math.floor(p)), f = p - i; return C[i] + (C[i + 1] - C[i]) * f; });
  return mul(AGX_OUT, d).map(v => enc(sat(v)));
}

/* ---------------- split-sum table ---------------- */
// The split-sum approximation's table (as EEVEE's and every real-time PBR renderer's): for N.V (x) and roughness (y),
// the scale and bias on F0 that integrate GGX with Smith visibility over the hemisphere, by importance sampling.
function brdfLut(n = 64, samples = 256) {
  const out = new Float32Array(n * n * 2), radInv = i => { let b = i >>> 0; b = ((b << 16) | (b >>> 16)) >>> 0; b = (((b & 0x55555555) << 1) | ((b & 0xAAAAAAAA) >>> 1)) >>> 0; b = (((b & 0x33333333) << 2) | ((b & 0xCCCCCCCC) >>> 2)) >>> 0; b = (((b & 0x0F0F0F0F) << 4) | ((b & 0xF0F0F0F0) >>> 4)) >>> 0; b = (((b & 0x00FF00FF) << 8) | ((b & 0xFF00FF00) >>> 8)) >>> 0; return b / 4294967296; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const nv = Math.max((x + 0.5) / n, 1e-3), r = (y + 0.5) / n, a = r * r, k = a / 2;
    const V = [Math.sqrt(1 - nv * nv), 0, nv];
    let A = 0, B = 0;
    for (let i = 0; i < samples; i++) {
      const u1 = i / samples, u2 = radInv(i), ph = 2 * Math.PI * u1, ct = Math.sqrt((1 - u2) / (1 + (a * a - 1) * u2)), st = Math.sqrt(1 - ct * ct);
      const H = [st * Math.cos(ph), st * Math.sin(ph), ct], vh = dot(V, H), L = H.map((h, j) => 2 * vh * h - V[j]);
      const nl = sat(L[2]), nh = sat(H[2]);
      if (nl > 0) {
        const g = (nv / (nv * (1 - k) + k)) * (nl / (nl * (1 - k) + k)), gv = g * sat(vh) / (nh * nv), fc = Math.pow(1 - sat(vh), 5);
        A += (1 - fc) * gv; B += fc * gv;
      }
    }
    out[(y * n + x) * 2] = sat(A / samples); out[(y * n + x) * 2 + 1] = sat(B / samples);
  }
  return out;
}

/* ---------------- render settings ---------------- */
const RLOOKS = ['base', 'punchy', 'high', 'veryhigh'];
function cleanRender(r) {
  r = r && typeof r === 'object' ? r : {};
  const o = (x) => (x && typeof x === 'object' ? x : {}), b = o(r.bloom), a = o(r.ao), t = o(r.rt), f = o(r.dof);
  return { samples: Math.round(num(r.samples, 1, 128, 16)),
    bloom: { on: b.on !== false, threshold: num(b.threshold, 0, 100, 1), knee: num(b.knee, 0, 1, 0.5), radius: num(b.radius, 0, 10, 6.5), intensity: num(b.intensity, 0, 1, 0.05) },
    ao: { on: a.on !== false, distance: num(a.distance, 0, 100, 0.2) },
    rt: { on: t.on !== false, maxRough: num(t.maxRough, 0, 1, 0.5), thickness: num(t.thickness, 0.001, 10, 0.2) },
    dof: { on: f.on === true, fstop: num(f.fstop, 0.5, 128, 2.8), focus: Number.isFinite(+f.focus) && f.focus !== null && +f.focus > 0 ? +f.focus : null },
    look: RLOOKS.includes(r.look) ? r.look : 'punchy', exposure: num(r.exposure, -10, 10, 0) };
}

const TGRender = { WORLDS, PRESET_NAMES, LOOKS, cleanWorld, cleanPanel, panelFrame, spectrum, worldAt, agx, AGX, AGX_IN, AGX_OUT, AGX_LO, AGX_SPAN, brdfLut, cleanRender, hexLin, linHex };
if (typeof module !== 'undefined') module.exports = TGRender; else window.TGRender = TGRender;
})();
