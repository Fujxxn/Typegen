/* ============================================================
   Typegen layer style (TGLayerFx)
   Photoshop's layer styles as data and as pixels, with no DOM: the styles' defaults, cleaning a saved list,
   carrying the old shadow / outline over, the drawing order, how far a list reaches past its content, and the CPU
   renderer that turns a plain RGBA picture into the styled one (layerfx-gpu.js does the same job on the graphics
   card and gives way to this one whenever it can't). Spec: docs/superpowers/specs/2026-11-23-layer-style-design.md.
   Lengths are in canvas units (1 unit = 30 px at 100 %), angles in degrees (0 = light from the right, 90 = from above).
   Test: node --test _test/layerfx.test.js
   ============================================================ */
function TGLayerFxFactory() {
'use strict';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ----- the styles ----- */
const TYPES = ['bevel', 'stroke', 'innerShadow', 'innerGlow', 'satin', 'colorOverlay', 'gradientOverlay', 'patternOverlay', 'outerGlow', 'dropShadow'];
const MULTI = new Set(['stroke', 'innerShadow', 'colorOverlay', 'gradientOverlay', 'dropShadow']);
const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
  'dissolve', 'linear-burn', 'darker-color', 'linear-dodge', 'lighter-color', 'vivid-light', 'linear-light', 'pin-light', 'hard-mix', 'subtract', 'divide'];      // (the second row: not a canvas's own, blend.js)
const DEFAULTS = {
  bevel: { style: 'inner', technique: 'smooth', depth: 1, dir: 'up', size: 0.17, soften: 0, angle: 120, altitude: 30, global: true,
    gloss: 'linear', hiBlend: 'screen', hiColor: '#ffffff', hiOpacity: 0.75, shBlend: 'multiply', shColor: '#000000', shOpacity: 0.75,
    contour: null, texture: null },
  stroke: { size: 0.1, position: 'outside', blend: 'normal', opacity: 1, fill: 'color', color: '#000000', gradient: null },
  innerShadow: { blend: 'multiply', color: '#000000', opacity: 0.75, angle: 120, global: true, distance: 0.17, choke: 0, size: 0.17 },
  innerGlow: { blend: 'screen', opacity: 0.75, color: '#ffffbe', gradient: null, source: 'edge', choke: 0, size: 0.17 },
  satin: { blend: 'multiply', color: '#000000', opacity: 0.5, angle: 19, distance: 0.37, size: 0.47, invert: true },
  colorOverlay: { blend: 'normal', color: '#ff0000', opacity: 1 },
  gradientOverlay: { blend: 'normal', opacity: 1, gradient: { stops: [[0, '#000000'], [1, '#ffffff']] }, style: 'linear', angle: 90, scale: 1, reverse: false },
  patternOverlay: { blend: 'normal', opacity: 1, pattern: 'grid', scale: 1 },
  outerGlow: { blend: 'screen', opacity: 0.75, color: '#ffffbe', gradient: null, spread: 0, size: 0.17 },
  dropShadow: { blend: 'multiply', color: '#000000', opacity: 0.75, angle: 120, global: true, distance: 0.17, spread: 0, size: 0.17 },
};
// what a setting may hold: [kind, …] — num lo hi, enum values, colour, bool, or a nested object cleaned by its own rule
const ENUMS = {
  style: ['inner', 'outer', 'emboss', 'pillow', 'stroke', 'linear', 'radial', 'angle', 'reflected', 'diamond'],
  technique: ['smooth', 'hard', 'soft'], dir: ['up', 'down'], position: ['outside', 'inside', 'center'], fill: ['color', 'gradient'],
  source: ['edge', 'center'], gloss: ['linear', 'cone', 'cove', 'ring', 'gaussian', 'halfround'],
};
const NUM = {
  size: [0, 9], distance: [0, 9], soften: [0, 1], choke: [0, 1], spread: [0, 1], opacity: [0, 1], hiOpacity: [0, 1], shOpacity: [0, 1],
  angle: [-180, 180], altitude: [0, 90], depth: [0.01, 10], scale: [0.1, 10],
};
const CURVES = ['linear', 'cone', 'cove', 'ring', 'gaussian', 'halfround'];
const isHex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const make = type => ({ type, on: true, ...JSON.parse(JSON.stringify(DEFAULTS[type])) });
function cleanGradient(g) {
  const stops = g && Array.isArray(g.stops) ? g.stops.filter(s => Array.isArray(s) && Number.isFinite(+s[0]) && isHex(s[1])).slice(0, 16).map(s => [clamp(+s[0], 0, 1), s[1]]) : [];
  return stops.length >= 2 ? { stops: stops.sort((a, b) => a[0] - b[0]) } : null;
}
function cleanOne(s) {
  if (!s || typeof s !== 'object' || !Object.hasOwn(DEFAULTS, s.type)) return null;
  const d = DEFAULTS[s.type], out = make(s.type);
  out.on = s.on !== false;
  for (const k in d) {
    const v = s[k];
    if (v === undefined) continue;
    if (k === 'gradient') { const g = cleanGradient(v); out[k] = g || (d[k] ? JSON.parse(JSON.stringify(d[k])) : null); }
    else if (k === 'contour') out[k] = v && typeof v === 'object' ? { curve: CURVES.includes(v.curve) ? v.curve : 'linear', range: Number.isFinite(+v.range) ? clamp(+v.range, 0, 1) : 0.5 } : null;
    else if (k === 'texture') out[k] = v && typeof v === 'object' ? { pattern: typeof v.pattern === 'string' ? v.pattern.slice(0, 80) : '', scale: Number.isFinite(+v.scale) ? clamp(+v.scale, 0.1, 10) : 1, depth: Number.isFinite(+v.depth) ? clamp(+v.depth, -10, 10) : 1, invert: !!v.invert } : null;
    else if (k === 'pattern') out[k] = typeof v === 'string' ? v.slice(0, 80) : d[k];
    else if (typeof d[k] === 'boolean') out[k] = !!v;
    else if (/color$/i.test(k)) out[k] = isHex(v) ? v : d[k];
    else if (/blend$/i.test(k)) out[k] = BLENDS.includes(v) ? v : d[k];
    else if (NUM[k]) out[k] = Number.isFinite(+v) ? clamp(+v, NUM[k][0], NUM[k][1]) : d[k];
    else if (ENUMS[k]) out[k] = ENUMS[k].includes(v) ? v : d[k];
  }
  if (s.type === 'patternOverlay') for (const k of ['color', 'back']) if (isHex(s[k])) out[k] = s[k].toLowerCase();      // (a built-in pattern's own colours: not there unless picked)
  return out;
}
// a saved list: unknown styles dropped, every setting checked, at most 8 of a style that can repeat and 1 of the others
function clean(list) {
  const out = [], count = {};
  for (const s of Array.isArray(list) ? list : []) {
    const c = cleanOne(s);
    if (!c) continue;
    const n = (count[c.type] || 0) + 1;
    if (n > (MULTI.has(c.type) ? 8 : 1)) continue;
    count[c.type] = n;
    out.push(c);
  }
  return out;
}
// the modifier stack: any style, any number of times (at most 32), in the order given
const cleanStack = list => (Array.isArray(list) ? list : []).map(cleanOne).filter(Boolean).slice(0, 32);
const cleanLight = v => ({ angle: v && Number.isFinite(+v.angle) ? clamp(+v.angle, -180, 180) : 120, altitude: v && Number.isFinite(+v.altitude) ? clamp(+v.altitude, 0, 90) : 30 });
// the old per-layer shadow ({ on, color, opacity, blur, x, y }) and outline ({ on, color, width }) as styles
function fromOld(shadow, outline) {
  const out = [];
  if (shadow && typeof shadow === 'object') {
    const x = +shadow.x || 0, y = +shadow.y || 0;
    out.push({ ...make('dropShadow'), on: !!shadow.on, color: isHex(shadow.color) ? shadow.color : '#000000', opacity: Number.isFinite(+shadow.opacity) ? +shadow.opacity : 0.35,
      blend: 'normal', angle: Math.atan2(y, -x) * 180 / Math.PI /* (the shadow falls opposite the light: offset = (-cos a, sin a) on screen) */, global: false, distance: Math.hypot(x, y), spread: 0, size: Number.isFinite(+shadow.blur) ? +shadow.blur : 0.5 });
  }
  if (outline && typeof outline === 'object')
    out.push({ ...make('stroke'), on: !!outline.on, color: isHex(outline.color) ? outline.color : '#0d99ff', size: Number.isFinite(+outline.width) ? +outline.width : 0.3, position: 'outside', blend: 'normal', opacity: 1, fill: 'color' });
  return out;
}
// bottom -> top: shadows and glows under the content, overlays on it, then the inner effects, stroke and bevel
const DRAW = ['dropShadow', 'outerGlow', 'patternOverlay', 'gradientOverlay', 'colorOverlay', 'satin', 'innerGlow', 'innerShadow', 'stroke', 'bevel'];
const ORDER = list => (list || []).map((s, i) => [s, i]).sort((a, b) => DRAW.indexOf(a[0].type) - DRAW.indexOf(b[0].type) || a[1] - b[1]).map(p => p[0]);
// how far (units) a list's result reaches past its content
function reach(list) {
  let r = 0;
  for (const s of list || []) {
    if (!s || s.on === false) continue;
    if (s.type === 'dropShadow') r = Math.max(r, (s.distance || 0) + (s.size || 0));
    else if (s.type === 'outerGlow') r = Math.max(r, s.size || 0);
    else if (s.type === 'stroke' && s.position !== 'inside') r = Math.max(r, (s.size || 0) * (s.position === 'center' ? 0.5 : 1));
    else if (s.type === 'bevel' && (s.style === 'outer' || s.style === 'emboss' || s.style === 'pillow')) r = Math.max(r, s.size || 0);
  }
  return r;
}
// only what the old canvas shadow / outline could draw: a normal-blend shadow with no spread, a flat outside stroke
function isPlain(list) {
  return (list || []).every(s => s.on === false
    || (s.type === 'dropShadow' && s.blend === 'normal' && !s.spread)
    || (s.type === 'stroke' && s.position === 'outside' && s.fill === 'color' && s.blend === 'normal' && s.opacity === 1));
}

/* ----- the maths: distance field, blur, blend modes ----- */
// Exact Euclidean distance (px) from every pixel to the nearest "set" pixel: alpha >= 0.5 (inside = false), or alpha < 0.5
// (inside = true: how deep a pixel sits in the shape). Felzenszwalb & Huttenlocher's lower envelope of parabolas, rows then columns.
const INF = 1e20;
function edt1(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
function edt(alpha, w, h, inside) {
  const g = new Float64Array(w * h), n = Math.max(w, h);
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let i = 0; i < w * h; i++) g[i] = (inside ? alpha[i] < 0.5 : alpha[i] >= 0.5) ? 0 : INF;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt1(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    edt1(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[y * w + x] = d[x];
  }
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = g[i] >= INF / 2 ? 1e6 : Math.sqrt(g[i]);
  return out;
}
// Gaussian blur (sigma in px) as three box passes per axis, edges clamped
function boxSizes(sigma) {
  const n = 3, wIdeal = Math.sqrt(12 * sigma * sigma / n + 1);
  let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
  const wu = wl + 2, m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
  return [0, 1, 2].map(i => (i < m ? wl : wu));
}
function boxPass(src, dst, w, h, r, horiz) {
  const len = horiz ? w : h, lines = horiz ? h : w, inv = 1 / (2 * r + 1);
  for (let l = 0; l < lines; l++) {
    const at = i => (horiz ? l * w + clamp(i, 0, w - 1) : clamp(i, 0, h - 1) * w + l);
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += src[at(i)];
    for (let i = 0; i < len; i++) {
      dst[horiz ? l * w + i : i * w + l] = acc * inv;
      acc += src[at(i + r + 1)] - src[at(i - r)];
    }
  }
}
function blur(a, w, h, sigma) {
  const out = Float32Array.from(a);
  if (!(sigma > 0)) return out;
  const tmp = new Float32Array(w * h);
  for (const b of boxSizes(sigma)) {
    const r = (b - 1) / 2;
    if (r < 1) continue;
    boxPass(out, tmp, w, h, r, true);
    boxPass(tmp, out, w, h, r, false);
  }
  return out;
}
// one pixel blended (0..1 rgb), W3C compositing formulas
const lumOf = c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
function clipColor(c) {
  const l = lumOf(c), n = Math.min(c[0], c[1], c[2]), x = Math.max(c[0], c[1], c[2]);
  let o = c;
  if (n < 0) o = o.map(v => l + (v - l) * l / (l - n));
  if (x > 1) o = o.map(v => l + (v - l) * (1 - l) / (x - l));
  return o.map(v => clamp(v, 0, 1));
}
const setLum = (c, l) => { const d = l - lumOf(c); return clipColor(c.map(v => v + d)); };
const satOf = c => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
function setSat(c, s) {
  const idx = [0, 1, 2].sort((a, b) => c[a] - c[b]), o = [0, 0, 0], [mn, md, mx] = idx;
  if (c[mx] > c[mn]) { o[md] = (c[md] - c[mn]) * s / (c[mx] - c[mn]); o[mx] = s; }
  return o;
}
const SEP = {
  normal: (b, s) => s, multiply: (b, s) => b * s, screen: (b, s) => b + s - b * s,
  overlay: (b, s) => SEP['hard-light'](s, b), darken: Math.min, lighten: Math.max,
  'color-dodge': (b, s) => (b === 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s))),
  'color-burn': (b, s) => (b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s)),
  'hard-light': (b, s) => (s <= 0.5 ? b * 2 * s : SEP.screen(b, 2 * s - 1)),
  'soft-light': (b, s) => { if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b); const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b); return b + (2 * s - 1) * (d - b); },
  difference: (b, s) => Math.abs(b - s), exclusion: (b, s) => b + s - 2 * b * s,
  'linear-burn': (b, s) => b + s - 1, 'linear-dodge': (b, s) => b + s, 'linear-light': (b, s) => b + 2 * s - 1,
  'vivid-light': (b, s) => (s <= 0.5 ? SEP['color-burn'](b, 2 * s) : SEP['color-dodge'](b, 2 * s - 1)),
  'pin-light': (b, s) => (s <= 0.5 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 1)), 'hard-mix': (b, s) => (b + s >= 0.9999 ? 1 : 0),
  subtract: (b, s) => b - s, divide: (b, s) => (s <= 0 ? (b > 0 ? 1 : 0) : b / s),
};
function blendPx(mode, base, top) {
  if (SEP[mode]) return [0, 1, 2].map(i => clamp(SEP[mode](base[i], top[i]), 0, 1));
  if (mode === 'hue') return setLum(setSat(top, satOf(base)), lumOf(base));
  if (mode === 'saturation') return setLum(setSat(base, satOf(top)), lumOf(base));
  if (mode === 'color') return setLum(top, lumOf(base));
  if (mode === 'luminosity') return setLum(base, lumOf(top));
  if (mode === 'darker-color') return (lumOf(top) < lumOf(base) ? top : base).slice();
  if (mode === 'lighter-color') return (lumOf(top) > lumOf(base) ? top : base).slice();
  return top.slice();
}

// Dissolve's grain: 0..1 for a pixel, always the same one
function grain(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 0xffff) / 65536;
}

/* ----- built-in patterns (64 x 64 RGBA, made by code; Lines 60, whole times its 12 px step: at 64 it broke where tiles meet) ----- */
const PATTERNS = (() => {
  const mk = (f, n = 64) => { const data = new Uint8ClampedArray(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = f(x, y), i = (y * n + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; } return { data, w: n, h: n }; };
  let s = 9; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  return {
    grid: mk((x, y) => (x % 16 === 0 || y % 16 === 0 ? 60 : 220)),
    dots: mk((x, y) => (Math.hypot((x % 16) - 8, (y % 16) - 8) < 4 ? 60 : 220)),
    lines: mk((x, y) => ((x + y) % 12 < 3 ? 60 : 220), 60),
    checker: mk((x, y) => (((x >> 4) + (y >> 4)) % 2 ? 70 : 210)),
    noise: mk(() => 40 + rnd() * 180),
  };
})();

// a built-in pattern in a Pattern Overlay's own colours: s.color its marks, s.back what is behind them (either left out: its
// grey). None set, or a picture: the pattern as it is. For both renderers
function inked(p, s) {
  if ((!s.color && !s.back) || !Object.values(PATTERNS).includes(p)) return p;
  let lo = 255, hi = 0; for (let i = 0; i < p.data.length; i += 4) { lo = Math.min(lo, p.data[i]); hi = Math.max(hi, p.data[i]); }
  const rgb = (h, g) => (h ? hexRgb(h).map(v => v * 255) : [g, g, g]), a = rgb(s.color, lo), b = rgb(s.back, hi), data = new Uint8ClampedArray(p.data);
  for (let i = 0; i < data.length; i += 4) { const t = (p.data[i] - lo) / (hi - lo || 1); for (let c = 0; c < 3; c++) data[i + c] = a[c] + (b[c] - a[c]) * t; }
  return { data, w: p.w, h: p.h };
}

/* ----- the CPU renderer ----- */
const hexRgb = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
function sampleGradient(g, t) {
  const st = (g && g.stops) || [[0, '#000000'], [1, '#ffffff']];
  t = clamp(t, 0, 1);
  if (t <= st[0][0]) return hexRgb(st[0][1]);
  for (let i = 1; i < st.length; i++) if (t <= st[i][0]) {
    const [t0, c0] = st[i - 1], [t1, c1] = st[i], f = t1 > t0 ? (t - t0) / (t1 - t0) : 0, a = hexRgb(c0), b = hexRgb(c1);
    return a.map((v, k) => v + (b[k] - v) * f);
  }
  return hexRgb(st[st.length - 1][1]);
}
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const CURVE = {
  linear: t => t, cone: t => 1 - Math.abs(2 * t - 1), cove: t => t * t, ring: t => Math.sin(t * Math.PI * 2) * 0.5 + 0.5,
  gaussian: t => Math.exp(-((t - 0.5) ** 2) / 0.05), halfround: t => Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)),
};
// a mask moved by (dx, dy) px, bilinear
function shift(m, w, h, dx, dy) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = x - dx, sy = y - dy, x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    const at = (xx, yy) => (xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : m[yy * w + xx]);
    out[y * w + x] = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  }
  return out;
}
// where the shadow falls for a light angle (degrees): opposite the light, y down
const away = (deg, d) => [-Math.cos(deg * Math.PI / 180) * d, Math.sin(deg * Math.PI / 180) * d];

// a pattern's colour (0..255) x, y px from the content's corner, sc px to one of the pattern's: the texel there, or below
// full size the mean of those under the pixel (picked one by one, thin lines came and went)
function texel(p, x, y, sc) {
  const n = Math.max(1, Math.min(8, Math.ceil(1 / sc))), o = [0, 0, 0];
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const u = Math.floor((x + a / n) / sc) % p.w, v = Math.floor((y + b / n) / sc) % p.h, j = ((v < 0 ? v + p.h : v) * p.w + (u < 0 ? u + p.w : u)) * 4;
    o[0] += p.data[j]; o[1] += p.data[j + 1]; o[2] += p.data[j + 2];
  }
  return o.map(c => c / (n * n));
}
// job: px (device px per px of a pattern at scale 1; 1 when left out), box ([x0, y0, x1, y1], the whole content's place in
// the crop's px when the crop is only a part of it: a gradient spans it, a pattern starts at its corner)
// job: { data (plain RGBA), w, h, k (device px per unit), styles, light {angle, altitude}, fill 0..1, patterns {id: {data,w,h}}, maxPx }
// -> { data, w, h, ox, oy }: padded by the styles' reach; null when the padded picture is bigger than maxPx
function render(job) {
  const k = job.k || 1, styles = ORDER((job.styles || []).filter(s => s && s.on !== false));
  const pad = Math.ceil(reach(styles) * k) + 2, W = job.w + 2 * pad, H = job.h + 2 * pad, N = W * H;
  if (N > (job.maxPx || 16e6)) return null;
  const light = job.light || { angle: 120, altitude: 30 }, fill = job.fill == null ? 1 : clamp(job.fill, 0, 1);
  const patterns = { ...PATTERNS, ...(job.patterns || {}) };
  // the content, padded: colour and shape alpha
  const cr = new Float32Array(N), cg = new Float32Array(N), cb = new Float32Array(N), a = new Float32Array(N);
  for (let y = 0; y < job.h; y++) for (let x = 0; x < job.w; x++) {
    const i = (y * job.w + x) * 4, o = (y + pad) * W + x + pad;
    cr[o] = job.data[i] / 255; cg[o] = job.data[i + 1] / 255; cb[o] = job.data[i + 2] / 255; a[o] = job.data[i + 3] / 255;
  }
  // the picture being built, straight (not premultiplied) colour
  const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), A = new Float32Array(N);
  // one layer laid over: colour fn(i) -> [r,g,b], alpha m[i] * opacity, blend mode against what is there
  function over(m, colour, opacity, mode) {
    for (let i = 0; i < N; i++) {
      let s = m[i] * opacity;
      if (mode === 'dissolve') s = grain(i % W, Math.floor(i / W)) < s ? 1 : 0;
      if (s <= 0) continue;
      const c = colour(i), ab = A[i];
      const cs = mode === 'normal' || ab <= 0 ? c : (() => { const bl = blendPx(mode, [R[i], G[i], B[i]], c); return c.map((v, q) => (1 - ab) * v + ab * bl[q]); })();
      const ao = s + ab * (1 - s);
      R[i] = (s * cs[0] + ab * R[i] * (1 - s)) / ao; G[i] = (s * cs[1] + ab * G[i] * (1 - s)) / ao; B[i] = (s * cs[2] + ab * B[i] * (1 - s)) / ao; A[i] = ao;
    }
  }
  const flat = hex => { const c = hexRgb(hex); return () => c; };
  const glowColour = (s, m) => (s.gradient ? i => sampleGradient(s.gradient, m[i]) : flat(s.color));
  let dOut = null, dIn = null;
  const D_OUT = () => dOut || (dOut = edt(a, W, H, false)), D_IN = () => dIn || (dIn = edt(a, W, H, true));
  const inside = m => { for (let i = 0; i < N; i++) m[i] *= a[i]; return m; };
  let bbox = null;
  const BBOX = () => {
    if (bbox) return bbox;
    if (job.box) return (bbox = { x0: Math.round(job.box[0] + pad), y0: Math.round(job.box[1] + pad), x1: Math.round(job.box[2] + pad - 1), y1: Math.round(job.box[3] + pad - 1) });
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return (bbox = x1 < 0 ? { x0: 0, y0: 0, x1: W - 1, y1: H - 1 } : { x0, y0, x1, y1 });
  };
  const angleOf = s => (s.global ? light.angle : s.angle), altOf = s => (s.global ? light.altitude : s.altitude);
  let contentDone = false;
  const drawContent = () => {
    contentDone = true;
    const m = new Float32Array(N);
    for (let i = 0; i < N; i++) m[i] = a[i] * fill;
    over(m, i => [cr[i], cg[i], cb[i]], 1, 'normal');
  };
  const before = new Set(['dropShadow', 'outerGlow']);
  for (const s of styles) {
    if (!contentDone && !before.has(s.type)) drawContent();
    const size = (s.size || 0) * k;
    if (s.type === 'dropShadow' || s.type === 'innerShadow') {
      const inner = s.type === 'innerShadow', [dx, dy] = away(angleOf(s), (s.distance || 0) * k), sp = inner ? s.choke : s.spread;
      const src = inner ? a.map(v => 1 - v) : a;
      let m = blur(shift(src, W, H, dx, dy), W, H, size * (1 - sp) / 2);
      if (sp > 0) m = m.map(v => clamp(v / (1 - sp), 0, 1));
      if (inner) inside(m);
      else if (fill < 1) for (let i = 0; i < N; i++) m[i] *= 1 - a[i];      // (the layer knocks out its own shadow)
      over(m, flat(s.color), s.opacity, s.blend);
    } else if (s.type === 'outerGlow' || s.type === 'innerGlow') {
      const inner = s.type === 'innerGlow', d = inner ? D_IN() : D_OUT(), sp = inner ? s.choke : s.spread, m = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const t = size > 0 ? (d[i] - sp * size) / Math.max(1e-6, size * (1 - sp)) : (d[i] > 0 ? 1 : 0);
        m[i] = 1 - smooth(t);
        if (inner && s.source === 'center') m[i] = 1 - m[i];
      }
      if (inner) inside(m); else for (let i = 0; i < N; i++) m[i] *= 1 - a[i];
      over(m, glowColour(s, m), s.opacity, s.blend);
    } else if (s.type === 'stroke') {
      const m = new Float32Array(N), dO = D_OUT(), dI = D_IN(), half = s.position === 'center' ? size / 2 : size;
      for (let i = 0; i < N; i++) {
        const o = s.position === 'inside' ? 0 : clamp(half - dO[i] + 0.5, 0, 1) * (1 - a[i]);
        const n = s.position === 'outside' ? 0 : clamp(half - dI[i] + 0.5, 0, 1) * a[i];
        m[i] = Math.max(o, n);
      }
      if (s.position === 'outside') for (let i = 0; i < N; i++) if (a[i] > 0 && dO[i] === 0) m[i] = Math.max(m[i], 1 - a[i]);      // (soft content edges: the stroke shows through)
      const col = s.fill === 'gradient' && s.gradient ? i => sampleGradient(s.gradient, s.position === 'inside' ? dI[i] / Math.max(1, size) : dO[i] / Math.max(1, size)) : flat(s.color);
      over(m, col, s.opacity, s.blend);
    } else if (s.type === 'satin') {
      const [dx, dy] = away(s.angle, (s.distance || 0) * k);
      const m1 = blur(shift(a, W, H, dx, dy), W, H, size / 2), m2 = blur(shift(a, W, H, -dx, -dy), W, H, size / 2), m = new Float32Array(N);
      for (let i = 0; i < N; i++) { const v = Math.abs(m1[i] - m2[i]); m[i] = s.invert ? 1 - v : v; }
      over(inside(m), flat(s.color), s.opacity, s.blend);
    } else if (s.type === 'colorOverlay') {
      over(Float32Array.from(a), flat(s.color), s.opacity, s.blend);
    } else if (s.type === 'gradientOverlay') {
      const b = BBOX(), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, r = Math.max(1, Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2) * (s.scale || 1);
      const ca = Math.cos(s.angle * Math.PI / 180), sa = -Math.sin(s.angle * Math.PI / 180);
      const tOf = i => {
        const x = (i % W) - cx, y = Math.floor(i / W) - cy, along = (x * ca + y * sa) / r;
        let t = s.style === 'radial' ? Math.hypot(x, y) / r : s.style === 'angle' ? ((Math.atan2(y, x) - Math.atan2(sa, ca)) / (2 * Math.PI) + 1) % 1
          : s.style === 'reflected' ? Math.abs(along) : s.style === 'diamond' ? (Math.abs(x) + Math.abs(y)) / r : along * 0.5 + 0.5;
        return s.reverse ? 1 - t : t;
      };
      over(Float32Array.from(a), i => sampleGradient(s.gradient, tOf(i)), s.opacity, s.blend);
    } else if (s.type === 'patternOverlay') {
      const p = inked(patterns[s.pattern] || PATTERNS.grid, s), sc = (s.scale || 1) * (job.px || 1), b = BBOX();
      const col = i => texel(p, i % W - b.x0, Math.floor(i / W) - b.y0, sc).map(c => c / 255);
      over(Float32Array.from(a), col, s.opacity, s.blend);
    } else if (s.type === 'bevel') {
      const dI = D_IN(), dO = D_OUT(), sz = Math.max(1, size), hgt = new Float32Array(N), lin = s.technique !== 'smooth';
      for (let i = 0; i < N; i++) {
        const sd = dI[i] > 0 ? dI[i] : -dO[i];      // (signed: + inside, - outside)
        let t = s.style === 'outer' || s.style === 'stroke' ? (sd + sz) / sz : s.style === 'emboss' ? (sd + sz / 2) / sz : s.style === 'pillow' ? Math.abs(sd) / (sz / 2) : sd / sz;
        t = clamp(t, 0, 1);
        if (!lin) t = smooth(t);
        if (s.contour) { const r = s.contour.range == null ? 0.5 : s.contour.range; t = (CURVE[s.contour.curve] || CURVE.linear)(clamp((t - 0.5) / Math.max(0.05, r) + 0.5, 0, 1)); }
        hgt[i] = s.dir === 'down' ? 1 - t : t;
      }
      if (s.texture) {
        const p = patterns[s.texture.pattern] || PATTERNS.noise, sc = (s.texture.scale || 1) * (job.px || 1), b = BBOX(), dep = (s.texture.depth || 1) * (s.texture.invert ? -1 : 1);
        for (let i = 0; i < N; i++) if (a[i] > 0) hgt[i] += (texel(p, i % W - b.x0, Math.floor(i / W) - b.y0, sc)[0] / 255 - 0.5) * 0.15 * dep;
      }
      const blurBy = s.technique === 'smooth' ? Math.max(s.soften * sz, sz / 4) : s.technique === 'soft' ? sz / 8 + s.soften * sz : s.soften * sz;
      const hh = blurBy > 0 ? blur(hgt, W, H, blurBy / 2) : hgt;
      const an = angleOf(s) * Math.PI / 180, al = altOf(s) * Math.PI / 180, lx = Math.cos(al) * Math.cos(an), ly = -Math.cos(al) * Math.sin(an), lz = Math.sin(al);
      const amp = (s.depth || 1) * sz, hi = new Float32Array(N), lo = new Float32Array(N);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x, gx = (hh[i + 1] - hh[i - 1]) / 2 * amp / sz * 4, gy = (hh[i + W] - hh[i - W]) / 2 * amp / sz * 4;
        const nl = Math.hypot(gx, gy, 1), L = (-gx * lx - gy * ly + lz) / nl;
        const reg = s.style === 'inner' ? a[i] : s.style === 'outer' || s.style === 'stroke' ? 1 - a[i] : 1;
        let h1 = L > lz ? (L - lz) / Math.max(1e-6, 1 - lz) : 0, s1 = L < lz ? (lz - L) / Math.max(1e-6, 1 + lz) : 0;
        if (s.gloss && s.gloss !== 'linear') h1 = (CURVE[s.gloss] || CURVE.linear)(h1);
        hi[i] = clamp(h1 * reg, 0, 1); lo[i] = clamp(s1 * 2 * reg, 0, 1);
      }
      over(lo, flat(s.shColor), s.shOpacity, s.shBlend);
      over(hi, flat(s.hiColor), s.hiOpacity, s.hiBlend);
    }
  }
  if (!contentDone) drawContent();
  const data = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) { data[i * 4] = Math.round(R[i] * 255); data[i * 4 + 1] = Math.round(G[i] * 255); data[i * 4 + 2] = Math.round(B[i] * 255); data[i * 4 + 3] = Math.round(A[i] * 255); }
  return { data, w: W, h: H, ox: pad, oy: pad };
}

return { TYPES, MULTI, BLENDS, DEFAULTS, PATTERNS, inked, make, clean, cleanStack, cleanLight, fromOld, ORDER, reach, isPlain, edt, blur, SEP, blendPx, grain, sampleGradient, render };
}
const TGLayerFx = TGLayerFxFactory();
if (typeof module !== 'undefined') module.exports = TGLayerFx;
