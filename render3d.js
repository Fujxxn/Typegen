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
const PRESET_NAMES = { studio: 'Studio', dark: 'Strip lights', neon: 'Emissive strips', prism: 'Spectrum strip', overcast: 'Overcast' };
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
    hdri: h ? { id: h.id, rot: num(h.rot, -360, 360, 0), strength: num(h.strength, 0, 100, 1), blur: num(h.blur, 0, 1, 0), ...(typeof h.name === 'string' && h.name ? { name: h.name.slice(0, 60) } : {}) } : null,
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

/* ---------------- graphics card ---------------- */
// Everything below needs a WebGL2 context with float render targets (EXT_color_buffer_float). Programs, tables and targets
// are kept per context (CTX), so gl3d.js's context and any other share nothing by accident.
const CTX = new WeakMap();
function available(gl) {
  if (!gl) return false;
  const c = CTX.get(gl);
  if (c) return c.ok;
  const ok = !!gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  CTX.set(gl, { ok, progs: {}, envs: new Map() });
  return ok;
}
const ctx = gl => (available(gl) ? CTX.get(gl) : null);
// a renderer that failed on this context (a shader that would not build, the context lost mid-frame): off until reset; the
// frames draw as Material Preview meanwhile (gl3d.js)
function fail(gl) { const c = CTX.get(gl); if (c) c.ok = false; }
function reset(gl) { CTX.delete(gl); return available(gl); }
function program(gl, key, vs, fs) {
  const c = ctx(gl);
  if (c.progs[key]) return c.progs[key];
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('render3d ' + key + ': ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('render3d ' + key + ': ' + gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), name = a.name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, a.name); }
  return (c.progs[key] = { p, u });
}
// one triangle over the whole target; the fragment shader works out its own direction or pixel
const FULL_VS = `#version 300 es
out vec2 vP; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vP = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
// (an empty vertex array of its own: the default one may hold attributes another drawing left switched on)
function fullDraw(gl) { const c = ctx(gl); if (!c.vao) c.vao = gl.createVertexArray(); gl.bindVertexArray(c.vao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); }
// the direction a texel of a cube face looks along (the same convention for writing and for reading)
const CUBE_DIR_GLSL = `vec3 cubeDir(int f, vec2 st) {
  vec2 c = st * 2.0 - 1.0;
  if (f == 0) return normalize(vec3(1.0, -c.y, -c.x)); if (f == 1) return normalize(vec3(-1.0, -c.y, c.x));
  if (f == 2) return normalize(vec3(c.x, 1.0, c.y)); if (f == 3) return normalize(vec3(c.x, -1.0, -c.y));
  if (f == 4) return normalize(vec3(c.x, -c.y, 1.0)); return normalize(vec3(-c.x, -c.y, -1.0));
}`;
// the world as a shader: worldAt's twin (keep them in step: the rendered-world scene compares them)
const MAX_PANELS = 32;
const WORLD_GLSL = `uniform int uPN; uniform vec3 uPD[${MAX_PANELS}], uPU[${MAX_PANELS}], uPV[${MAX_PANELS}]; uniform vec2 uPS[${MAX_PANELS}]; uniform vec4 uPC[${MAX_PANELS}];
uniform vec3 uTint; uniform float uBase; uniform sampler2D uHdri; uniform float uHdriOn, uHdriRot, uHdriStr;
vec3 spectrum(float x) {
  float h = clamp(x + 0.5, 0.0, 1.0) * 4.5; int i = int(floor(h)); float f = h - floor(h);
  if (i == 0) return vec3(1.0, f, 0.0); if (i == 1) return vec3(1.0 - f, 1.0, 0.0); if (i == 2) return vec3(0.0, 1.0, f);
  if (i == 3) return vec3(0.0, 1.0 - f, 1.0); return vec3(f, 0.0, 1.0);
}
vec3 studioBase(vec3 d) {
  float z = d.z; vec3 sky = mix(vec3(0.82, 0.84, 0.88), vec3(0.42, 0.47, 0.55), smoothstep(0.0, 0.85, z));
  vec3 gnd = mix(vec3(0.3, 0.29, 0.28), vec3(0.08), smoothstep(0.0, -0.7, z));
  return mix(gnd, sky, smoothstep(-0.02, 0.02, z)) + vec3(0.35 * exp(-abs(z) / 0.025));
}
vec3 worldAt(vec3 d) {
  vec3 c = uBase > 0.5 ? studioBase(d) * uTint : uTint;
  if (uHdriOn > 0.5) {
    float u = atan(d.y, -d.x) / 6.2831853 + 0.5 + uHdriRot, v = 0.5 - atan(d.z, length(d.xy)) / 3.14159265;
    c += texture(uHdri, vec2(fract(u), v)).rgb * uHdriStr;
  }
  for (int i = 0; i < ${MAX_PANELS}; i++) {
    if (i >= uPN) break;
    float k = dot(d, uPD[i]); if (k <= 0.0) continue;
    float x = atan(dot(d, uPU[i]), k) / uPS[i].x, y = atan(dot(d, uPV[i]), k) / uPS[i].y;
    float m = smoothstep(0.5, 0.46, abs(x)) * smoothstep(0.5, 0.46, abs(y));
    if (m <= 0.0) continue;
    c += (uPC[i].w > 0.5 ? spectrum(x) * uPC[i].x : uPC[i].rgb) * m;
  }
  return c;
}`;
// (JS spectrum must match: hue 0..270 in six steps of 60 from red; the GLSL above walks the same five pieces)
function worldUniforms(gl, u, w, hdriTex) {
  w = w.panels ? w : cleanWorld(w);
  const P = w.panels.slice(0, MAX_PANELS), D = [], U = [], V = [], S = [], C = [];
  for (const p of P) {
    const f = panelFrame(p), col = hexLin(p.color);
    D.push(...p.dir); U.push(...f.u); V.push(...f.v); S.push(...p.size);
    C.push(...(p.spectral ? [p.strength, 0, 0, 1] : [col[0] * p.strength, col[1] * p.strength, col[2] * p.strength, 0]));
  }
  gl.uniform1i(u.uPN, P.length);
  if (P.length) { gl.uniform3fv(u.uPD, D); gl.uniform3fv(u.uPU, U); gl.uniform3fv(u.uPV, V); gl.uniform2fv(u.uPS, S); gl.uniform4fv(u.uPC, C); }
  gl.uniform3fv(u.uTint, hexLin(w.color).map(x => x * w.strength)); gl.uniform1f(u.uBase, w.base === 'studio' ? 1 : 0);
  gl.uniform1f(u.uHdriOn, hdriTex && w.hdri ? 1 : 0);
  if (hdriTex && w.hdri) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, hdriTex); gl.uniform1i(u.uHdri, 7); gl.uniform1f(u.uHdriRot, w.hdri.rot / 360); gl.uniform1f(u.uHdriStr, w.hdri.strength); gl.activeTexture(gl.TEXTURE0); }
}
const ENV_SIZE = 256, ENV_MIPS = 6;
const SKY_FS = `#version 300 es
precision highp float; in vec2 vP; uniform int uFace; out vec4 o;
${CUBE_DIR_GLSL}
${WORLD_GLSL}
void main() { o = vec4(worldAt(cubeDir(uFace, vP)), 1.0); }`;
// GGX importance sampling of the sharp cube into one roughness mip (filtered importance sampling: each sample read from
// the mip whose texel covers its share of the lobe, so 64 samples give no speckle)
const PRE_FS = `#version 300 es
precision highp float; in vec2 vP; uniform int uFace, uS; uniform float uRough, uSize; uniform samplerCube uSrc; out vec4 o;
${CUBE_DIR_GLSL}
float radInv(uint b) { b = (b << 16u) | (b >> 16u); b = ((b & 0x55555555u) << 1u) | ((b & 0xAAAAAAAAu) >> 1u); b = ((b & 0x33333333u) << 2u) | ((b & 0xCCCCCCCCu) >> 2u); b = ((b & 0x0F0F0F0Fu) << 4u) | ((b & 0xF0F0F0F0u) >> 4u); b = ((b & 0x00FF00FFu) << 8u) | ((b & 0xFF00FF00u) >> 8u); return float(b) * 2.3283064365386963e-10; }
void main() {
  vec3 N = cubeDir(uFace, vP);
  if (uRough < 0.001) { o = vec4(textureLod(uSrc, N, 0.0).rgb, 1.0); return; }
  vec3 up = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), T = normalize(cross(up, N)), B = cross(N, T);
  float a = uRough * uRough, a2 = a * a, texel = 4.0 * 3.14159265 / (6.0 * uSize * uSize);
  vec3 sum = vec3(0.0); float wsum = 0.0;
  int S = uS;
  for (int i = 0; i < 1024; i++) {
    if (i >= S) break;
    float u1 = float(i) / float(S), u2 = radInv(uint(i)), ph = 6.2831853 * u1, ct = sqrt((1.0 - u2) / (1.0 + (a2 - 1.0) * u2)), st = sqrt(1.0 - ct * ct);
    vec3 H = T * (st * cos(ph)) + B * (st * sin(ph)) + N * ct, L = 2.0 * dot(N, H) * H - N;
    float nl = dot(N, L);
    if (nl <= 0.0) continue;
    float nh = ct, d = (nh * nh * (a2 - 1.0) + 1.0), D = a2 / (3.14159265 * d * d), pdf = D / 4.0 + 1e-6;
    float lod = clamp(0.5 * log2((1.0 / (float(S) * pdf)) / texel) + 1.5, 0.0, ${ENV_MIPS - 1}.0);
    sum += textureLod(uSrc, L, lod).rgb * nl; wsum += nl;
  }
  o = vec4(sum / max(wsum, 1e-6), 1.0);
}`;
const DBG_FS = `#version 300 es
precision highp float; in vec2 vP; uniform samplerCube uEnv; uniform float uLod; out vec4 o;
void main() {
  float u = vP.x, v = 1.0 - vP.y, ph = (u - 0.5) * 6.2831853, th = (0.5 - v) * 3.14159265;
  vec3 d = vec3(-cos(th) * cos(ph), cos(th) * sin(ph), sin(th));
  o = vec4(textureLod(uEnv, d, uLod).rgb, 1.0);
}`;
const hdriSig = h => (h ? h.id + ':' + h.w + 'x' + h.h : '');
// The world baked for lighting: { cube (RGBA16F, ENV_SIZE, ENV_MIPS mips by roughness: mip m = roughness m / (ENV_MIPS - 1)),
// sh (27 numbers: the irradiance as 9 spherical harmonics per channel) }. Kept per world (and HDRI) until either changes.
// hdri: null | { id, w, h, data (half floats, RGB) }
function envFor(gl, world, hdri) {
  const c = ctx(gl);
  if (!c) return null;
  const w = cleanWorld(world), key = JSON.stringify(w) + hdriSig(hdri);
  const kept = c.envs.get(key);
  if (kept) { c.envs.delete(key); c.envs.set(key, kept); return kept; }
  const prevFb = gl.getParameter(gl.FRAMEBUFFER_BINDING), prevVp = gl.getParameter(gl.VIEWPORT) || [0, 0, 1, 1];      // (null on a context being lost)
  let hTex = null;
  if (hdri && w.hdri) {
    hTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, hTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, hdri.w, hdri.h, 0, gl.RGB, gl.HALF_FLOAT, hdri.data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);      // (put back: gl3d.js's uploads expect the default)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  const mk = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, ENV_MIPS, gl.RGBA16F, ENV_SIZE, ENV_SIZE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
  const sharp = mk(), cube = mk(), fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
  const sky = program(gl, 'sky', FULL_VS, SKY_FS);
  gl.useProgram(sky.p); worldUniforms(gl, sky.u, w, hTex);
  gl.viewport(0, 0, ENV_SIZE, ENV_SIZE);
  for (let f = 0; f < 6; f++) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, sharp, 0); gl.uniform1i(sky.u.uFace, f); fullDraw(gl); }
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, sharp); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  const pre = program(gl, 'prefilter', FULL_VS, PRE_FS);
  gl.useProgram(pre.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, sharp); gl.uniform1i(pre.u.uSrc, 0); gl.uniform1f(pre.u.uSize, ENV_SIZE);
  for (let m = 0; m < ENV_MIPS; m++) {
    const s = ENV_SIZE >> m; gl.viewport(0, 0, s, s); gl.uniform1f(pre.u.uRough, m / (ENV_MIPS - 1));
    gl.uniform1i(pre.u.uS, [1, 64, 128, 256, 512, 1024][m]);      // (the rough mips are small and need more samples, never speckled)
    for (let f = 0; f < 6; f++) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, cube, m); gl.uniform1i(pre.u.uFace, f); fullDraw(gl); }
  }
  // irradiance: the 16 x 16 mip of the sharp cube read back and projected on 9 spherical harmonics (once per world)
  const sh = new Float32Array(27), n = ENV_SIZE >> 4, px = new Float32Array(n * n * 4);
  let wsum = 0;
  for (let f = 0; f < 6; f++) {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, sharp, 4);
    gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, px);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const s = (x + 0.5) / n * 2 - 1, t = (y + 0.5) / n * 2 - 1;
      const d = [[1, -t, -s], [-1, -t, s], [s, 1, t], [s, -1, -t], [s, -t, 1], [-s, -t, -1]][f], l = Math.hypot(...d), [X, Y, Z] = d.map(v => v / l);
      const wgt = 1 / (l * l * l); wsum += wgt;
      const b = [0.282095, 0.488603 * Y, 0.488603 * Z, 0.488603 * X, 1.092548 * X * Y, 1.092548 * Y * Z, 0.315392 * (3 * Z * Z - 1), 1.092548 * X * Z, 0.546274 * (X * X - Y * Y)];
      const i = (y * n + x) * 4;
      for (let k = 0; k < 9; k++) for (let ch = 0; ch < 3; ch++) sh[k * 3 + ch] += px[i + ch] * b[k] * wgt;
    }
  }
  for (let i = 0; i < 27; i++) sh[i] *= 4 * Math.PI / wsum;
  gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb); gl.viewport(prevVp[0], prevVp[1], prevVp[2], prevVp[3]);
  gl.deleteFramebuffer(fb); gl.deleteTexture(sharp); if (hTex) gl.deleteTexture(hTex);
  const env = { cube, sh, mips: ENV_MIPS };
  c.envs.set(key, env);
  while (c.envs.size > 4) { const [k, e] = c.envs.entries().next().value; gl.deleteTexture(e.cube); c.envs.delete(k); }
  return env;
}
// for tests: the baked world at a roughness mip as an equirect (w x h, Blender's layout: -X in the middle, Z up), RGBA floats
function envDebug(gl, env, w, h, lod) {
  const prevFb = gl.getParameter(gl.FRAMEBUFFER_BINDING), prevVp = gl.getParameter(gl.VIEWPORT);
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  const d = program(gl, 'envdbg', FULL_VS, DBG_FS);
  gl.useProgram(d.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, env.cube); gl.uniform1i(d.u.uEnv, 0); gl.uniform1f(d.u.uLod, lod);
  gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); fullDraw(gl);
  const out = new Float32Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, out);
  const flip = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) flip.set(out.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);      // (rows from the top)
  gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb); gl.viewport(prevVp[0], prevVp[1], prevVp[2], prevVp[3]); gl.deleteFramebuffer(fb); gl.deleteTexture(t);
  return flip;
}

/* ---------------- the frame ---------------- */
// EEVEE's deferred frame, pass by pass:
//   1. G-buffer: every solid object once (base colour + metal, view normal + roughness, emission, id + film + dispersion, depth)
//   2. AO: a horizon scan of the depth (EEVEE's horizon scan / GTAO), also its specular occlusion
//   3. light: the world by split-sum (its pre-filtered cube, spherical harmonics), the sun with gl3d's soft shadow, thin film;
//      the world's reflection kept apart (its own target) with its weight, for the next pass
//   4. ray tracing (EEVEE's Screen-Trace): each smooth enough pixel's reflection marched through the depth; where it hits,
//      the lit colour there (this frame's, or the last frame's when one is given: bounces build up) replaces the world's;
//      rougher than Max roughness keeps the world (Fast GI's part is the AO above)
//   5. see-through objects, forward, farthest first, lit by the same world (dispersion: the world's colours split)
//   6. depth of field (when on), 7. bloom (EEVEE legacy's: threshold, knee, a chain of halves), 8. AgX onto the canvas with
//   the depth, so gl3d's lines, outlines and floor go on top as in its other looks.
// The world's panels are at infinity, so the pre-filtered cube already holds their exact GGX highlight (no area-light tables).
const GBUF_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in vec2 vUV;
uniform sampler2D uTex, uNrmT, uRghT, uMtlT, uEmiT; uniform float uTexOn; uniform vec4 uColor, uMapOn, uRghCh, uMtlCh; uniform vec2 uMat; uniform vec3 uEmi; uniform mat4 uView; uniform uvec4 uId;
layout(location = 0) out vec4 oBase; layout(location = 1) out vec4 oNrm; layout(location = 2) out vec4 oEmi; layout(location = 3) out uvec4 oId;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void main() {
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  if (uMapOn.x != 0.0) {
    vec3 p1 = mat3(uView) * dFdx(vW), p2 = mat3(uView) * dFdy(vW); vec2 t1 = dFdx(vUV), t2 = dFdy(vUV);
    vec3 q2 = cross(p2, n), q1 = cross(n, p1), T = q2 * t1.x + q1 * t2.x, B = q2 * t1.y + q1 * t2.y; float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
    vec3 mp = texture(uNrmT, vUV).xyz * 2.0 - 1.0; mp.xy *= uMapOn.x;
    n = normalize(mat3(T * inv, B * inv, n) * mp);
  }
  float rough = uMat.x, metal = uMat.y;
  if (uMapOn.y > 0.5) rough *= dot(texture(uRghT, vUV), uRghCh);
  if (uMapOn.z > 0.5) metal *= dot(texture(uMtlT, vUV), uMtlCh);
  vec4 tx = uTexOn > 0.5 ? texture(uTex, vUV) : vec4(1.0);
  if (uColor.a * tx.a < 0.5) discard;
  oBase = vec4(lin(uColor.rgb * tx.rgb), clamp(metal, 0.0, 1.0));
  oNrm = vec4(n, clamp(rough, 0.02, 1.0));
  oEmi = vec4(uEmi * (uMapOn.w > 0.5 ? lin(texture(uEmiT, vUV).rgb) : vec3(1.0)), 1.0);
  oId = uId;
}`;
// shared by the screen passes: view position from depth, the BRDF's pieces, thin film
const VIEW_GLSL = `uniform mat4 uProj, uInvProj, uInvView; uniform float uOrtho;
vec3 viewPos(vec2 uv, float z) { vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec3 toUv(vec3 p) { vec4 c = uProj * vec4(p, 1.0); return vec3(c.xy / c.w * 0.5 + 0.5, (c.z / c.w) * 0.5 + 0.5); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`;
const FILM_GLSL = `// thin film (Blender's Principled Thin Film): a film nm thick, of index ior, over the surface; Airy's sum for three wavelengths
vec3 filmF(float nv, vec3 f0, float nm, float ior) {
  float c1 = clamp(nv, 0.0, 1.0), s2 = (1.0 - c1 * c1) / (ior * ior), c2 = sqrt(max(1.0 - s2, 0.0));
  float rs = (c1 - ior * c2) / (c1 + ior * c2), rp = (ior * c1 - c2) / (ior * c1 + c2), R12 = 0.5 * (rs * rs + rp * rp), r12 = sqrt(R12);
  vec3 R23 = f0 + (1.0 - f0) * pow(1.0 - c2, 5.0), r23 = sqrt(R23);
  vec3 lam = vec3(650.0, 532.0, 450.0), d = 12.5663706 * ior * nm * c2 / lam + 3.14159265;
  vec3 k = 2.0 * r12 * r23 * cos(d);
  return clamp((R12 + R23 + k) / (1.0 + R12 * R23 + k), 0.0, 1.0);
}`;
const AO_FS = `#version 300 es
precision highp float; in vec2 vP;
uniform sampler2D uDepth, uNrm; uniform float uDist, uSample; uniform vec2 uPx;
out vec4 o;
${'${VIEW}'}
void main() {
  float z = texture(uDepth, vP).r;
  if (z >= 1.0) { o = vec4(1.0); return; }
  vec3 P = viewPos(vP, z), N = normalize(texture(uNrm, vP).xyz);
  float r = uDist, occ = 0.0, rot = hash(vP * 913.1 + uSample) * 6.2831853;
  vec3 e = toUv(P + vec3(r, 0.0, 0.0)); float rpx = max(abs(e.x - vP.x) / uPx.x, 2.0);
  const int D = 6, S = 6;
  for (int d = 0; d < D; d++) {
    float a = rot + float(d) * 3.14159265 / float(D); vec2 dir = vec2(cos(a), sin(a));
    for (int sd = -1; sd <= 1; sd += 2) {
      float best = 0.0;
      for (int s = 1; s <= S; s++) {
        vec2 uv = vP + dir * float(sd) * uPx * rpx * float(s) / float(S);
        float zz = texture(uDepth, uv).r; if (zz >= 1.0) continue;
        vec3 v = viewPos(uv, zz) - P; float l = length(v);
        if (l > r || l < 1e-4) continue;
        best = max(best, dot(v / l, N) * (1.0 - l / r));
      }
      occ += best;
    }
  }
  o = vec4(vec3(1.0 - clamp(occ / float(D * 2) * 1.6, 0.0, 1.0)), 1.0);
}`;
const LIGHT_FS = `#version 300 es
precision highp float; precision highp usampler2D;
in vec2 vP;
uniform sampler2D uBase, uNrm, uEmi, uDepth, uBrdf, uAo; uniform usampler2D uIdT; uniform samplerCube uEnv; uniform vec3 uSH[9];
uniform float uMips, uPower, uSunOn, uAoOn; uniform vec3 uSunW, uSunCol;
layout(location = 0) out vec4 oLit; layout(location = 1) out vec4 oSpec; layout(location = 2) out vec4 oW;
${'${SHADOW_GLSL}'}
${'${VIEW}'}
${FILM_GLSL}
vec3 shIrr(vec3 n) {      // irradiance / pi from the spherical harmonics (Ramamoorthi and Hanrahan)
  vec3 c = uSH[0] * 0.886227 + uSH[1] * (1.023328 * n.y) + uSH[2] * (1.023328 * n.z) + uSH[3] * (1.023328 * n.x)
    + uSH[4] * (0.858086 * n.x * n.y) + uSH[5] * (0.858086 * n.y * n.z) + uSH[6] * (0.247708 * (3.0 * n.z * n.z - 1.0))
    + uSH[7] * (0.858086 * n.x * n.z) + uSH[8] * (0.429043 * (n.x * n.x - n.y * n.y));
  return max(c, vec3(0.0)) / 3.14159265;
}
void main() {
  float z = texture(uDepth, vP).r;
  if (z >= 1.0) { oLit = vec4(0.0); oSpec = vec4(0.0); oW = vec4(0.0); return; }
  vec4 b = texture(uBase, vP), nr = texture(uNrm, vP), em = texture(uEmi, vP);
  uvec4 id = texelFetch(uIdT, ivec2(gl_FragCoord.xy), 0);
  vec3 vp = viewPos(vP, z), wp = (uInvView * vec4(vp, 1.0)).xyz, N = normalize(nr.xyz), V = uOrtho > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(-vp);
  mat3 toW = mat3(uInvView);
  vec3 Nw = normalize(toW * N), Rw = normalize(toW * reflect(-V, N));
  float rough = nr.w, metal = b.w, nv = clamp(dot(N, V), 1e-3, 1.0), ao = uAoOn > 0.5 ? texture(uAo, vP).r : 1.0;
  vec3 base = b.rgb, f0 = mix(vec3(0.04), base, metal);
  vec2 ab = texture(uBrdf, vec2(nv, rough)).rg;
  vec3 Fe = f0 * ab.x + ab.y;
  if (id.y > 0u) Fe = filmF(nv, f0, float(id.y), float(id.z) / 1000.0) * (ab.x + ab.y);
  float so = clamp(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);      // (specular occlusion from the AO, Lagarde's)
  float occ = smoothstep(-0.6, 0.15, dot(Rw, Nw) + 0.2) * so;
  vec3 W = Fe * occ * uPower, spec = textureLod(uEnv, Rw, rough * (uMips - 1.0)).rgb * W;
  vec3 dif = base * (1.0 - metal) * (1.0 - Fe) * shIrr(Nw) * uPower * ao;
  if (uSunOn > 0.5) {
    vec3 L = normalize(uSunW), Vw = toW * V, H = normalize(L + Vw); float nl = max(dot(Nw, L), 0.0), nh = max(dot(Nw, H), 0.0), vh = max(dot(Vw, H), 0.0);
    float a = rough * rough, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (3.14159265 * d * d), k = a / 2.0;
    float G = (nl / (nl * (1.0 - k) + k)) * (nv / (nv * (1.0 - k) + k)), sh = sunShadow(wp, 0.002);
    vec3 F = id.y > 0u ? filmF(vh, f0, float(id.y), float(id.z) / 1000.0) : f0 + (1.0 - f0) * pow(1.0 - vh, 5.0), rad = uSunCol * uPower * 3.0 * sh;
    dif += rad * base * (1.0 - metal) * (1.0 - F) * nl / 3.14159265;
    oLit = vec4(dif + rad * D * G * F / max(4.0 * nv, 1e-3) + em.rgb, 1.0);
  } else oLit = vec4(dif + em.rgb, 1.0);
  oSpec = vec4(spec, 1.0); oW = vec4(W, rough);
}`;
const TRACE_FS = `#version 300 es
precision highp float; in vec2 vP;
uniform sampler2D uDepth, uNrm, uLit, uSpec, uW, uSrc; uniform float uOn, uMaxRough, uThick, uSample, uHasSrc; uniform vec2 uPx;
out vec4 o;
${'${VIEW}'}
void main() {
  vec4 lit = texture(uLit, vP), spec = texture(uSpec, vP), w = texture(uW, vP);
  float z = texture(uDepth, vP).r;
  if (z >= 1.0) { o = vec4(0.0); return; }
  if (uOn < 0.5 || w.a > uMaxRough) { o = vec4(lit.rgb + spec.rgb, 1.0); return; }
  vec3 P = viewPos(vP, z), N = normalize(texture(uNrm, vP).xyz), V = uOrtho > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(-P);
  // a reflected ray, bent by roughness (GGX, a sample per accumulated frame)
  float a = w.a * w.a, u1 = hash(vP * 517.3 + uSample), u2 = hash(vP.yx * 271.9 + uSample * 1.37);
  float ct = sqrt((1.0 - u2) / (1.0 + (a * a - 1.0) * u2)), st = sqrt(1.0 - ct * ct), ph = 6.2831853 * u1;
  vec3 up = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), T = normalize(cross(up, N)), B = cross(N, T);
  vec3 H = normalize(T * st * cos(ph) + B * st * sin(ph) + N * ct), R = reflect(-V, H);
  if (dot(R, N) <= 0.0) R = reflect(-V, N);
  // march in view space, each step a bit longer, then halve back onto the surface it went behind
  vec3 p = P + N * 0.002 * max(1.0, -P.z); float t = 0.02 * max(1.0, -P.z), j = hash(vP * 91.7 + uSample * 3.1);
  vec2 hitUv = vec2(-1.0);
  for (int i = 0; i < 48; i++) {
    vec3 q = p + R * t * (1.0 + 0.5 * j);
    vec3 c = toUv(q);
    if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || q.z > -1e-3) break;
    float sz = texture(uDepth, c.xy).r;
    if (sz < 1.0) {
      float sv = viewPos(c.xy, sz).z, d = sv - q.z;
      if (d > 0.0 && d < uThick * max(1.0, t)) {
        float lo = t * 0.5, hi = t;
        for (int k = 0; k < 6; k++) { float m = (lo + hi) * 0.5; vec3 qq = p + R * m * (1.0 + 0.5 * j), cc = toUv(qq); float s2 = texture(uDepth, cc.xy).r; if (viewPos(cc.xy, s2).z - qq.z > 0.0) hi = m; else lo = m; }
        hitUv = toUv(p + R * hi * (1.0 + 0.5 * j)).xy; break;
      }
    }
    t *= 1.18;
  }
  if (hitUv.x < 0.0) { o = vec4(lit.rgb + spec.rgb, 1.0); return; }
  vec2 e = min(hitUv, 1.0 - hitUv); float fade = clamp(min(e.x, e.y) * 12.0, 0.0, 1.0);
  vec3 hit = uHasSrc > 0.5 ? texture(uSrc, hitUv).rgb : texture(uLit, hitUv).rgb + texture(uSpec, hitUv).rgb;
  o = vec4(lit.rgb + mix(spec.rgb, hit * w.rgb, fade), 1.0);
}`;
const GLASS_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in vec2 vUV;
uniform samplerCube uEnv; uniform sampler2D uBrdf; uniform vec3 uSH[9]; uniform mat4 uView; uniform vec4 uColor; uniform vec2 uMat; uniform float uMips, uPower, uDisp, uIor;
out vec4 o;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 shIrr(vec3 n) {
  vec3 c = uSH[0] * 0.886227 + uSH[1] * (1.023328 * n.y) + uSH[2] * (1.023328 * n.z) + uSH[3] * (1.023328 * n.x)
    + uSH[4] * (0.858086 * n.x * n.y) + uSH[5] * (0.858086 * n.y * n.z) + uSH[6] * (0.247708 * (3.0 * n.z * n.z - 1.0))
    + uSH[7] * (0.858086 * n.x * n.z) + uSH[8] * (0.429043 * (n.x * n.x - n.y * n.y));
  return max(c, vec3(0.0)) / 3.14159265;
}
void main() {
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  mat3 toW = transpose(mat3(uView));
  vec3 eye = -(transpose(mat3(uView)) * uView[3].xyz), Vw = normalize(eye - vW), Nw = normalize(toW * N);
  float rough = clamp(uMat.x, 0.02, 1.0), nv = clamp(dot(Nw, Vw), 1e-3, 1.0), a = uColor.a;
  vec2 ab = texture(uBrdf, vec2(nv, rough)).rg; float F = 0.04 * ab.x + ab.y;
  vec3 base = lin(uColor.rgb), refl = textureLod(uEnv, reflect(-Vw, Nw), rough * (uMips - 1.0)).rgb;
  vec3 col = F * refl * uPower + (1.0 - F) * a * base * shIrr(Nw) * uPower;
  if (uDisp > 0.0) {      // the world seen through it, each colour bent its own amount: rainbow fringes (Principled Dispersion)
    vec3 d = vec3(textureLod(uEnv, refract(-Vw, Nw, 1.0 / (uIor * (1.0 - uDisp * 0.06))), rough * 3.0).r, textureLod(uEnv, refract(-Vw, Nw, 1.0 / uIor), rough * 3.0).g,
      textureLod(uEnv, refract(-Vw, Nw, 1.0 / (uIor * (1.0 + uDisp * 0.06))), rough * 3.0).b);
    col += (1.0 - F) * (1.0 - a) * (d - vec3(dot(d, vec3(0.3333)))) * uPower;
  }
  o = vec4(col, clamp(a * (1.0 - F) + F, 0.0, 1.0));
}`;
const DOF_FS = `#version 300 es
precision highp float; in vec2 vP;
uniform sampler2D uSrc, uDepth; uniform float uFocus, uScale, uSample; uniform vec2 uPx;
out vec4 o;
${'${VIEW}'}
float coc(vec2 uv) { float z = texture(uDepth, uv).r; float d = z >= 1.0 ? 1e4 : -viewPos(uv, z).z; return clamp(abs(1.0 / uFocus - 1.0 / d) * uScale, 0.0, 24.0); }
void main() {
  float c0 = coc(vP); vec4 sum = texture(uSrc, vP); float wsum = 1.0, rot = hash(vP * 333.3 + uSample) * 6.2831853;
  for (int i = 1; i < 24; i++) {
    float r = sqrt(float(i) / 24.0) * c0, a = float(i) * 2.39996 + rot; vec2 uv = vP + vec2(cos(a), sin(a)) * r * uPx;
    float w = step(r * 0.8, coc(uv) + 0.5);      // (a sample blurs here only if it is itself as blurred: sharp things don't leak)
    sum += texture(uSrc, uv) * w; wsum += w;
  }
  o = sum / wsum;
}`;
const BRIGHT_FS = `#version 300 es
precision highp float; in vec2 vP; uniform sampler2D uSrc; uniform float uThr, uKnee; uniform vec2 uPx; out vec4 o;
void main() {
  vec3 c = (texture(uSrc, vP + uPx * vec2(-0.5, -0.5)).rgb + texture(uSrc, vP + uPx * vec2(0.5, -0.5)).rgb + texture(uSrc, vP + uPx * vec2(-0.5, 0.5)).rgb + texture(uSrc, vP + uPx * vec2(0.5, 0.5)).rgb) * 0.25;
  float br = max(c.r, max(c.g, c.b)), k = uThr * uKnee + 1e-5, s = clamp(br - uThr + k, 0.0, 2.0 * k); s = s * s / (4.0 * k);
  o = vec4(c * max(s, br - uThr) / max(br, 1e-5), 1.0);
}`;
const DOWN_FS = `#version 300 es
precision highp float; in vec2 vP; uniform sampler2D uSrc; uniform vec2 uPx; out vec4 o;
void main() {      // a 13-tap downsample (Jimenez), soft and without flicker
  vec3 A = texture(uSrc, vP + uPx * vec2(-1, -1)).rgb, B = texture(uSrc, vP + uPx * vec2(1, -1)).rgb, C = texture(uSrc, vP + uPx * vec2(-1, 1)).rgb, D = texture(uSrc, vP + uPx * vec2(1, 1)).rgb;
  vec3 E = texture(uSrc, vP + uPx * vec2(-2, -2)).rgb, F = texture(uSrc, vP + uPx * vec2(0, -2)).rgb, G = texture(uSrc, vP + uPx * vec2(2, -2)).rgb, H = texture(uSrc, vP + uPx * vec2(-2, 0)).rgb;
  vec3 I = texture(uSrc, vP).rgb, J = texture(uSrc, vP + uPx * vec2(2, 0)).rgb, K = texture(uSrc, vP + uPx * vec2(-2, 2)).rgb, L = texture(uSrc, vP + uPx * vec2(0, 2)).rgb, M = texture(uSrc, vP + uPx * vec2(2, 2)).rgb;
  o = vec4((A + B + C + D) * 0.125 + (E + G + K + M) * 0.03125 + (F + H + J + L) * 0.0625 + I * 0.125, 1.0);
}`;
const UP_FS = `#version 300 es
precision highp float; in vec2 vP; uniform sampler2D uSrc, uBase; uniform vec2 uPx; uniform float uR; out vec4 o;
void main() {      // a 9-tap tent upsample added onto the level above
  vec3 s = texture(uSrc, vP + uPx * vec2(-1, -1)).rgb + texture(uSrc, vP + uPx * vec2(1, -1)).rgb + texture(uSrc, vP + uPx * vec2(-1, 1)).rgb + texture(uSrc, vP + uPx * vec2(1, 1)).rgb
    + 2.0 * (texture(uSrc, vP + uPx * vec2(0, -1)).rgb + texture(uSrc, vP + uPx * vec2(0, 1)).rgb + texture(uSrc, vP + uPx * vec2(-1, 0)).rgb + texture(uSrc, vP + uPx * vec2(1, 0)).rgb) + 4.0 * texture(uSrc, vP).rgb;
  o = vec4(texture(uBase, vP).rgb + s / 16.0 * uR, 1.0);
}`;
const TONE_FS = `#version 300 es
precision highp float;
in vec2 vP;
uniform sampler2D uLit, uDepth, uCurve, uBloom; uniform highp usampler2D uIdT; uniform uint uOnly; uniform mat3 uIn, uOut; uniform float uSat, uExp, uLo, uSpan, uBloomOn, uBloomK;
out vec4 o;
float encS(float v) { return v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 1.0 / 2.4) - 0.055; }
vec3 agx(vec3 c) {
  vec3 t = clamp((log2(max(uIn * c, vec3(1e-10))) - uLo) / uSpan, 0.0, 1.0);
  float l = dot(t, vec3(0.2126, 0.7152, 0.0722)); t = l + uSat * (t - l);
  vec3 d = vec3(texture(uCurve, vec2(clamp(t.r, 0.0, 1.0) * 63.0 / 64.0 + 0.5 / 64.0, 0.5)).r, texture(uCurve, vec2(clamp(t.g, 0.0, 1.0) * 63.0 / 64.0 + 0.5 / 64.0, 0.5)).r,
    texture(uCurve, vec2(clamp(t.b, 0.0, 1.0) * 63.0 / 64.0 + 0.5 / 64.0, 0.5)).r);
  vec3 s = clamp(uOut * d, 0.0, 1.0);
  return vec3(encS(s.r), encS(s.g), encS(s.b));
}
void main() {
  if (uOnly > 0u && texelFetch(uIdT, ivec2(gl_FragCoord.xy), 0).x != uOnly) discard;      // (one object's pixels only: app-volrender.js cuts each layer out)
  vec4 c = texture(uLit, vP);
  gl_FragDepth = texture(uDepth, vP).r;
  vec3 rad = c.rgb + (uBloomOn > 0.5 ? texture(uBloom, vP).rgb * uBloomK : vec3(0.0));
  // where nothing was drawn, glow still shows: as light over the see-through background, as much cover as it is bright
  float a = c.a >= 0.999 ? 1.0 : clamp(c.a + max(rad.r, max(rad.g, rad.b)) * 2.0, 0.0, 1.0);
  if (a <= 0.0) { o = vec4(0.0); return; }
  o = vec4(agx(rad / a * uExp) * a, a);
}`;
const mat3of = M => new Float32Array([M[0][0], M[1][0], M[2][0], M[0][1], M[1][1], M[2][1], M[0][2], M[1][2], M[2][2]]);      // (column-major)
function inv4(m) {
  const a = Array.from(m), o = new Float32Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}
const BLOOM_LEVELS = 6;
// the targets of a w x h frame, kept per context; a new size makes them again
// (a few sizes are kept: two frames of different sizes and the shared Volume scene would otherwise make them all again on
// every paint)
let targetsN = 0;
function targets(gl, w, h) {
  const c = ctx(gl), key = w + 'x' + h;
  c.Ts = c.Ts || new Map();
  if (c.Ts.has(key)) { const T0 = c.Ts.get(key); c.Ts.delete(key); c.Ts.set(key, T0); return (c.T = T0); }
  while (c.Ts.size >= 3) { const [k0, old] = c.Ts.entries().next().value; for (const t of old.texs) gl.deleteTexture(t); for (const f of old.fbs) gl.deleteFramebuffer(f); c.Ts.delete(k0); }
  targetsN++;
  const texs = [], fbs = [];
  const tex = (fmt, tw = w, th = h, filter = gl.LINEAR) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, tw, th);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); texs.push(t); return t; };
  const fbo = (cols, depth) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); cols.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); fbs.push(f); return f; };
  const N = gl.NEAREST;
  const base = tex(gl.RGBA8, w, h, N), nrm = tex(gl.RGBA16F, w, h, N), emi = tex(gl.RGBA16F, w, h, N), id = tex(gl.RGBA32UI, w, h, N), depth = tex(gl.DEPTH_COMPONENT32F, w, h, N);
  const ao = tex(gl.RGBA8), lit = tex(gl.RGBA16F), spec = tex(gl.RGBA16F), wgt = tex(gl.RGBA16F), comb = tex(gl.RGBA16F), dof = tex(gl.RGBA16F);
  const T = { w, h, base, nrm, emi, id, depth, ao, lit, spec, wgt, comb, dof, texs, fbs };
  T.gfb = fbo([base, nrm, emi, id], depth); T.aofb = fbo([ao]); T.lfb = fbo([lit, spec, wgt]); T.tfb = fbo([comb]); T.cfb = fbo([comb], depth); T.dfb = fbo([dof]);      // (tfb: comb without the depth, which Screen-Trace reads)
  T.bloom = []; let bw = w, bh = h;
  for (let i = 0; i < BLOOM_LEVELS; i++) { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); const t = tex(gl.RGBA16F, bw, bh), u = tex(gl.RGBA16F, bw, bh); T.bloom.push({ w: bw, h: bh, t, fb: fbo([t]), u, ufb: fbo([u]) }); }
  gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);      // (nothing left bound that a pass draws into)
  c.Ts.set(key, T);
  return (c.T = T);
}
function tables(gl) {
  const c = ctx(gl);
  if (c.brdf) return c;
  const n = 64, L = brdfLut(n, 256);
  c.brdf = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, c.brdf); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, n, n, 0, gl.RG, gl.FLOAT, L);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  c.curves = {};
  for (const k of LOOKS) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, AGX_N, 1, 0, gl.RED, gl.FLOAT, new Float32Array(AGX.curves[k]));
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    c.curves[k] = t;
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  return c;
}
// a screen pass's program with VIEW / SHADOW_GLSL put in
const screenProg = (gl, key, fs, kit) => program(gl, key, FULL_VS, fs.replace('${VIEW}', VIEW_GLSL).replace('${SHADOW_GLSL}', kit ? kit.SHADOW_GLSL : ''));
// bind texture t on unit i as sampler name of program pr
function tx(gl, pr, name, i, t, target) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(target || gl.TEXTURE_2D, t); if (pr.u[name]) gl.uniform1i(pr.u[name], i); }
function viewUniforms(gl, pr, cam) {
  const u = pr.u;
  if (u.uProj) gl.uniformMatrix4fv(u.uProj, false, new Float32Array(cam.proj));
  if (u.uInvProj) gl.uniformMatrix4fv(u.uInvProj, false, inv4(cam.proj));
  if (u.uInvView) gl.uniformMatrix4fv(u.uInvView, false, inv4(cam.view));
  if (u.uOrtho) gl.uniform1f(u.uOrtho, cam.ortho ? 1 : 0);
}
// kit (from gl3d.js): { gl, VS, SHADOW_GLSL, gpuMesh, modelMatrix, gpuTex, texSource, repeatSampler, shadowUniforms, hex, SHD, soft, sunDir }
// opts: { sample (the accumulation's index: noise and jitter turn with it), history (an HDR texture of the last settled
// frame, or null), hdri, moving } plus gl3d's own.
// Draws the scene's Rendered picture onto the bound framebuffer, blended over what is there, with its depth. Returns the ids
// given to objects (Map id -> uint).
// One sample of the picture: passes 1 to 6 into T.comb / T.dof (HDR). cam may be jittered; history: the running average
// so far (Screen-Trace reflects it, so bounces build up), or null.
function passes(kit, scene, cam, w, h, opts, sample, history) {
  const gl = kit.gl, c = tables(gl), T = targets(gl, w, h);
  const world = cleanWorld(scene.world || WORLDS.studio), rs = cleanRender(scene.render), env = envFor(gl, world, opts.hdri || (TGRender.hdriOf ? TGRender.hdriOf(world) : null));
  const light = scene.light || {}, power = light.strength ?? 1;
  const px = [1 / w, 1 / h];
  const VP = new Float32Array(cam.viewProj), V = new Float32Array(cam.view);
  const SH = []; for (let i = 0; i < 9; i++) SH.push(env.sh[i * 3], env.sh[i * 3 + 1], env.sh[i * 3 + 2]);
  gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE);
  // 1. the G-buffer
  const gp = program(gl, 'gbuf', kit.VS, GBUF_FS), u = gp.u;
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.gfb);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2, gl.COLOR_ATTACHMENT3]);
  gl.viewport(0, 0, w, h);
  gl.depthMask(true); gl.colorMask(true, true, true, true);      // (clears obey the write masks: a mask left off kept the last sample's depth)
  gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 1, 1]); gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]); gl.clearBufferuiv(gl.COLOR, 3, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
  gl.useProgram(gp.p);
  gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uView, false, V);
  [['uTex', 2], ['uNrmT', 3], ['uRghT', 4], ['uMtlT', 5], ['uEmiT', 6]].forEach(([k, i]) => gl.uniform1i(u[k], i));
  if (u.uPush) gl.uniform1f(u.uPush, 0);
  const ids = new Map(), CH = { r: [1, 0, 0, 0], g: [0, 1, 0, 0], b: [0, 0, 1, 0] }, see = [];
  let next = 1;
  const placeObject = (pr, o, g) => {
    gl.uniformMatrix4fv(pr.u.uModel, false, kit.modelMatrix(o));
    gl.uniform3f(pr.u.uIS, 1 / Math.max(o.scale[0] ** 2, 1e-12), 1 / Math.max(o.scale[1] ** 2, 1e-12), 1 / Math.max(o.scale[2] ** 2, 1e-12));
    gl.uniform2f(pr.u.uMat, o.rough ?? 0.5, o.metal ?? 0);
    if (o.type === 'plane' || o.type === 'mesh') gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
    gl.bindVertexArray(g.vao);
  };
  for (const o of scene.objects) {
    if (o.hidden) continue;
    if ((o.alpha ?? 1) < 1) { see.push(o); continue; }
    const g = kit.gpuMesh(o), film = o.film && o.film.nm > 0 ? o.film : null;
    ids.set(o.id, next);
    gl.uniform4ui(u.uId, next++, film ? Math.round(film.nm) : 0, film ? Math.round((film.ior || 1.45) * 1000) : 0, Math.round((o.dispersion || 0) * 1000));
    placeObject(gp, o, g);
    const src = kit.texSource(), img = o.image ? o.image.canvas || (src ? src(o) : null) : null;
    gl.uniform1f(u.uTexOn, img ? 1 : 0);
    if (img) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, kit.gpuTex(img)); gl.bindSampler(2, g.rep ? kit.repeatSampler() : null); }
    const mp = o.maps && g.uv ? o.maps : null, mapImg = (k, unit) => {
      const m = mp && mp[k], im = m && (m.canvas || (src ? src({ image: m }) : null));
      if (im) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, kit.gpuTex(im)); gl.bindSampler(unit, g.rep ? kit.repeatSampler() : null); }
      return !!im;
    };
    const onN = mapImg('normal', 3), onR = mapImg('rough', 4), onM = mapImg('metal', 5), onE = mapImg('emit', 6);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(u.uMapOn, onN ? mp.normal.scale ?? 1 : 0, onR ? 1 : 0, onM ? 1 : 0, onE ? 1 : 0);
    if (onR) gl.uniform4fv(u.uRghCh, CH[mp.rough.ch] || CH.r);
    if (onM) gl.uniform4fv(u.uMtlCh, CH[mp.metal.ch] || CH.r);
    gl.uniform3fv(u.uEmi, o.emissive ? hexLin(o.emissive).map(v => v * (o.emitStrength ?? 2)) : [0, 0, 0]);
    gl.uniform4fv(u.uColor, img ? [1, 1, 1, 1] : kit.hex(o.color || '#cccccc', 1));
    gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
  }
  gl.bindVertexArray(null); gl.disable(gl.CULL_FACE);
  for (let k = 2; k <= 6; k++) gl.bindSampler(k, null);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
  // 2. AO (horizon scan)
  if (rs.ao.on) {
    const ap = screenProg(gl, 'ao', AO_FS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.aofb); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.useProgram(ap.p);
    viewUniforms(gl, ap, cam); tx(gl, ap, 'uDepth', 1, T.depth); tx(gl, ap, 'uNrm', 2, T.nrm);
    gl.uniform1f(ap.u.uDist, rs.ao.distance * 4); gl.uniform1f(ap.u.uSample, sample); gl.uniform2fv(ap.u.uPx, px);
    fullDraw(gl);
  }
  // 3. light
  const lp = screenProg(gl, 'light', LIGHT_FS, kit), lu = lp.u;
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.lfb); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
  gl.useProgram(lp.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);      // (unit 0 is the shadow map's; with no sun nothing may sit there)
  kit.shadowUniforms(lu, kit.SHD, kit.soft);
  tx(gl, lp, 'uBase', 1, T.base); tx(gl, lp, 'uNrm', 2, T.nrm); tx(gl, lp, 'uEmi', 3, T.emi); tx(gl, lp, 'uDepth', 4, T.depth);
  tx(gl, lp, 'uBrdf', 5, c.brdf); tx(gl, lp, 'uEnv', 6, env.cube, gl.TEXTURE_CUBE_MAP); tx(gl, lp, 'uIdT', 7, T.id); tx(gl, lp, 'uAo', 8, T.ao);
  gl.uniform3fv(lu.uSH, SH); viewUniforms(gl, lp, cam);
  gl.uniform1f(lu.uMips, env.mips); gl.uniform1f(lu.uPower, power); gl.uniform1f(lu.uAoOn, rs.ao.on ? 1 : 0);
  gl.uniform1f(lu.uSunOn, kit.sunDir ? 1 : 0);
  if (kit.sunDir) { gl.uniform3fv(lu.uSunW, kit.sunDir); gl.uniform3fv(lu.uSunCol, hexLin(light.color || '#ffffff')); }
  fullDraw(gl);
  // 4. Screen-Trace into the combined picture (with the G-buffer's depth attached, for the see-through pass after it)
  const tp = screenProg(gl, 'trace', TRACE_FS);
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.tfb); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.useProgram(tp.p);
  viewUniforms(gl, tp, cam);
  tx(gl, tp, 'uDepth', 1, T.depth); tx(gl, tp, 'uNrm', 2, T.nrm); tx(gl, tp, 'uLit', 3, T.lit); tx(gl, tp, 'uSpec', 4, T.spec); tx(gl, tp, 'uW', 5, T.wgt); tx(gl, tp, 'uSrc', 6, history || T.lit);
  gl.uniform1f(tp.u.uOn, rs.rt.on ? 1 : 0); gl.uniform1f(tp.u.uMaxRough, rs.rt.maxRough); gl.uniform1f(tp.u.uThick, rs.rt.thickness); gl.uniform1f(tp.u.uSample, sample);
  gl.uniform1f(tp.u.uHasSrc, history ? 1 : 0); gl.uniform2fv(tp.u.uPx, px);
  fullDraw(gl);
  // 5. see-through objects, farthest first
  if (see.length) {
    const sp = program(gl, 'glass', kit.VS, GLASS_FS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.cfb); gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.useProgram(sp.p); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(sp.u.uVP, false, VP); gl.uniformMatrix4fv(sp.u.uView, false, V); if (sp.u.uPush) gl.uniform1f(sp.u.uPush, 0);
    tx(gl, sp, 'uEnv', 6, env.cube, gl.TEXTURE_CUBE_MAP); tx(gl, sp, 'uBrdf', 5, c.brdf);
    gl.uniform3fv(sp.u.uSH, SH); gl.uniform1f(sp.u.uMips, env.mips); gl.uniform1f(sp.u.uPower, power);
    const z = o => V[2] * o.pos[0] + V[6] * o.pos[1] + V[10] * o.pos[2] + V[14];
    for (const o of see.sort((a, b) => z(a) - z(b))) {
      const g = kit.gpuMesh(o);
      placeObject(sp, o, g);
      gl.uniform4fv(sp.u.uColor, kit.hex(o.color || '#cccccc', o.alpha ?? 1)); gl.uniform1f(sp.u.uDisp, o.dispersion || 0); gl.uniform1f(sp.u.uIor, (o.film && o.film.ior) || 1.45);
      gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  }
  let final = T.comb;
  // 6. depth of field
  if (rs.dof.on) {
    const dp = screenProg(gl, 'dof', DOF_FS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.dfb); gl.useProgram(dp.p); viewUniforms(gl, dp, cam);
    tx(gl, dp, 'uSrc', 1, T.comb); tx(gl, dp, 'uDepth', 2, T.depth);
    const focus = rs.dof.focus || opts.focus || Math.max(0.01, cam.dist || 5);
    gl.uniform1f(dp.u.uFocus, focus); gl.uniform1f(dp.u.uScale, (cam.lens || 50) * (cam.lens || 50) / (rs.dof.fstop * 36 * 2) * h / 1000);
    gl.uniform1f(dp.u.uSample, sample); gl.uniform2fv(dp.u.uPx, px);
    fullDraw(gl); final = T.dof;
  }
  return { final, ids };
}
// the running average of one picture's samples: two HDR textures in turn, avg += (new - avg) / n
const ACC_FS = `#version 300 es
precision highp float; in vec2 vP; uniform sampler2D uOld, uNew; uniform float uK; out vec4 o;
void main() { o = mix(texture(uOld, vP), texture(uNew, vP), uK); }`;
function accEntry(gl, key, w, h) {
  const c = ctx(gl); c.acc = c.acc || new Map();
  let e = c.acc.get(key);
  if (e && (e.w !== w || e.h !== h)) { accDrop(gl, key); e = null; }
  if (e) { c.acc.delete(key); c.acc.set(key, e); e.used = performance.now(); return e; }
  const mk = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; };
  e = { w, h, n: 0, a: mk(), b: mk(), ids: null, used: performance.now() };
  gl.bindTexture(gl.TEXTURE_2D, null);
  c.acc.set(key, e);
  // (room for every picture still settling: one in use in the last half second is never pushed out, the room grows instead,
  // or pictures settling side by side would push each other out for ever)
  c.accRoom = c.accRoom || 6;
  while (c.acc.size > c.accRoom) {
    const [k0, old] = c.acc.entries().next().value;
    if (performance.now() - old.used < 500 && c.accRoom < 48) { c.accRoom += 2; continue; }
    accDrop(gl, k0);
  }
  return e;
}
function accDrop(gl, key) {
  const c = ctx(gl), e = c && c.acc && c.acc.get(key);
  if (!e) return;
  for (const x of [e.a, e.b]) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); }
  c.acc.delete(key);
}
function accAdd(gl, e, tex) {
  e.n++;
  const p = program(gl, 'acc', FULL_VS, ACC_FS);
  gl.bindFramebuffer(gl.FRAMEBUFFER, e.b.f); gl.viewport(0, 0, e.w, e.h); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  gl.useProgram(p.p); tx(gl, p, 'uOld', 1, e.a.t); tx(gl, p, 'uNew', 2, tex); gl.uniform1f(p.u.uK, 1 / e.n);
  fullDraw(gl);
  const s = e.a; e.a = e.b; e.b = s;      // (a: the average now)
}
// the camera moved by a part of a pixel (Halton 2, 3), for sample i > 0: edges smooth out as samples add up
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
function jittered(cam, i, w, h) {
  if (!i) return cam;
  const jx = (halton(i + 1, 2) - 0.5) * 2 / w, jy = (halton(i + 1, 3) - 0.5) * 2 / h, p = Float64Array.from(cam.proj);
  if (cam.ortho) { p[12] += jx; p[13] += jy; } else { p[8] -= jx; p[9] -= jy; }
  const v = cam.view, vp = new Float64Array(16);
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { let s = 0; for (let k = 0; k < 4; k++) s += p[k * 4 + b] * v[a * 4 + k]; vp[a * 4 + b] = s; }
  return { ...cam, proj: p, viewProj: vp };
}
// What settling has reached for the last frame drawn: { key, n, samples, done }; and per key (settleOf), so a caller asks
// about its own picture, not whichever was drawn last
let lastSettle = null;
const SETTLES = new Map();
// Draws the scene's Rendered picture onto the bound framebuffer, blended over what is there, with its depth.
// opts.accKey: a name for this picture (it changes whenever what it shows changes): each call adds one sample to its
// running average until render.samples, so a still picture settles over successive frames; opts.moving: one plain sample,
// nothing kept; opts.exportFull: every sample at once (exports); none of them: one plain sample. Returns the object ids.
function frame(kit, scene, cam, w, h, opts = {}) {
  const gl = kit.gl, c = tables(gl), rs = cleanRender(scene.render), N = rs.samples;
  const prevFb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  let final, ids;
  if (opts.exportFull) {
    const e = accEntry(gl, ' export', w, h); e.n = 0;
    for (let i = 0; i < N; i++) { const r = passes(kit, scene, jittered(cam, i, w, h), w, h, opts, i, i ? e.a.t : null); accAdd(gl, e, r.final); ids = r.ids; }
    final = e.a.t; lastSettle = { key: null, n: N, samples: N, done: true };
    present(kit, scene, cam, w, h, final, rs, prevFb);
    lastFrame = { kit, scene, cam, w, h, final, rs, ids, exportKey: true };
    return ids;
  } else if (opts.accKey != null && !opts.moving) {
    const e = accEntry(gl, opts.accKey, w, h);
    if (e.n < N) { const r = passes(kit, scene, jittered(cam, e.n, w, h), w, h, opts, e.n, e.n ? e.a.t : null); accAdd(gl, e, r.final); e.ids = r.ids; }
    else passes(kit, scene, cam, w, h, opts, 0, e.a.t);      // (settled: the depth for the overlays is made again, the colour kept)
    final = e.a.t; ids = e.ids; lastSettle = { key: opts.accKey, n: e.n, samples: N, done: e.n >= N };
    SETTLES.set(opts.accKey, lastSettle); if (SETTLES.size > 256) SETTLES.delete(SETTLES.keys().next().value);
  } else {
    const r = passes(kit, scene, cam, w, h, opts, 0, null);
    final = r.final; ids = r.ids; lastSettle = { key: null, n: 1, samples: N, done: N <= 1 && !opts.moving };
  }
  present(kit, scene, cam, w, h, final, rs, prevFb);
  lastFrame = { kit, scene, cam, w, h, final, rs, ids };
  return ids;
}
// the last frame's picture again onto the bound framebuffer, one object's pixels only (its id from the frame's ids); the
// bloom already worked out is used again
let lastFrame = null;
// after an export frame and its cuts: its accumulation let go (an export is not drawn again)
function exportDone(gl) { accDrop(gl, '\u0000export'); }
function presentOnly(objectId) {
  const f = lastFrame;
  if (!f || !f.ids.has(objectId)) return false;
  const gl = f.kit.gl;
  present(f.kit, f.scene, f.cam, f.w, f.h, f.final, f.rs, gl.getParameter(gl.FRAMEBUFFER_BINDING), f.ids.get(objectId), true);
  return true;
}
// bloom (from the HDR picture) and AgX onto the framebuffer that was bound, with the G-buffer's depth
function present(kit, scene, cam, w, h, final, rs, prevFb, only = 0, again = false) {
  const gl = kit.gl, c = tables(gl), T = targets(gl, w, h), px = [1 / w, 1 / h];
  // 7. bloom: the bright part halved down the chain, then added back up
  if (rs.bloom.on && !again) {
    const bp = screenProg(gl, 'bright', BRIGHT_FS), dn = screenProg(gl, 'down', DOWN_FS), up = screenProg(gl, 'up', UP_FS), B = T.bloom;
    gl.useProgram(bp.p); gl.bindFramebuffer(gl.FRAMEBUFFER, B[0].fb); gl.viewport(0, 0, B[0].w, B[0].h);
    tx(gl, bp, 'uSrc', 1, final); gl.uniform1f(bp.u.uThr, rs.bloom.threshold); gl.uniform1f(bp.u.uKnee, rs.bloom.knee); gl.uniform2fv(bp.u.uPx, px); fullDraw(gl);
    gl.useProgram(dn.p);
    for (let i = 1; i < B.length; i++) { gl.bindFramebuffer(gl.FRAMEBUFFER, B[i].fb); gl.viewport(0, 0, B[i].w, B[i].h); tx(gl, dn, 'uSrc', 1, B[i - 1].t); gl.uniform2fv(dn.u.uPx, [1 / B[i - 1].w, 1 / B[i - 1].h]); fullDraw(gl); }
    gl.useProgram(up.p); const R = 0.5 + rs.bloom.radius / 20;
    let src = B[B.length - 1].t;
    for (let i = B.length - 2; i >= 0; i--) { gl.bindFramebuffer(gl.FRAMEBUFFER, B[i].ufb); gl.viewport(0, 0, B[i].w, B[i].h); tx(gl, up, 'uSrc', 1, src); tx(gl, up, 'uBase', 2, B[i].t); gl.uniform2fv(up.u.uPx, [1 / B[i + 1].w, 1 / B[i + 1].h]); gl.uniform1f(up.u.uR, R); fullDraw(gl); src = B[i].u; }
    T.bloomOut = src;
    gl.viewport(0, 0, w, h);
  }
  // 8. AgX onto the canvas, with the depth
  const op = program(gl, 'tone', FULL_VS, TONE_FS), ou = op.u;
  gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb); gl.viewport(0, 0, w, h);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.depthMask(true);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(op.p);
  tx(gl, op, 'uLit', 1, final); tx(gl, op, 'uDepth', 2, T.depth); tx(gl, op, 'uCurve', 3, c.curves[rs.look] || c.curves.base); tx(gl, op, 'uBloom', 4, rs.bloom.on ? T.bloomOut : null);
  gl.uniformMatrix3fv(ou.uIn, false, mat3of(AGX_IN)); gl.uniformMatrix3fv(ou.uOut, false, mat3of(AGX_OUT));
  gl.uniform1f(ou.uSat, AGX.sat[rs.look] ?? 1); gl.uniform1f(ou.uExp, Math.pow(2, rs.exposure)); gl.uniform1f(ou.uLo, AGX_LO); gl.uniform1f(ou.uSpan, AGX_SPAN);
  gl.uniform1f(ou.uBloomOn, rs.bloom.on ? 1 : 0); gl.uniform1f(ou.uBloomK, rs.bloom.intensity * 4);
  tx(gl, op, 'uIdT', 5, T.id); gl.uniform1ui(ou.uOnly, only);
  fullDraw(gl);
  gl.depthFunc(gl.LEQUAL);
  for (let i = 1; i <= 8; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
  gl.activeTexture(gl.TEXTURE0);
  T.final = final;
}

const TGRender = { WORLDS, PRESET_NAMES, LOOKS, cleanWorld, cleanPanel, panelFrame, spectrum, worldAt, agx, AGX, AGX_IN, AGX_OUT, AGX_LO, AGX_SPAN, brdfLut, cleanRender, hexLin, linHex,
  available, envFor, envDebug, program, fullDraw, frame, inv4, settle: () => lastSettle, settleOf: k => SETTLES.get(k) || null, accDrop, halton, presentOnly, fail, reset, targetsMade: () => targetsN,
  accKeys: () => { const c = CTX.get(TGGL3D.glContext()); return c && c.acc ? [...c.acc.keys()] : []; }, exportDone, FULL_VS, CUBE_DIR_GLSL, WORLD_GLSL, worldUniforms, ENV_MIPS, ctx };
if (typeof module !== 'undefined') module.exports = TGRender; else window.TGRender = TGRender;
})();
