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
const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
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
  size: [0, 5], distance: [0, 5], soften: [0, 1], choke: [0, 1], spread: [0, 1], opacity: [0, 1], hiOpacity: [0, 1], shOpacity: [0, 1],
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
  if (!s || typeof s !== 'object' || !DEFAULTS[s.type]) return null;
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
const cleanLight = v => ({ angle: v && Number.isFinite(+v.angle) ? clamp(+v.angle, -180, 180) : 120, altitude: v && Number.isFinite(+v.altitude) ? clamp(+v.altitude, 0, 90) : 30 });
// the old per-layer shadow ({ on, color, opacity, blur, x, y }) and outline ({ on, color, width }) as styles
function fromOld(shadow, outline) {
  const out = [];
  if (shadow && typeof shadow === 'object') {
    const x = +shadow.x || 0, y = +shadow.y || 0;
    out.push({ ...make('dropShadow'), on: !!shadow.on, color: isHex(shadow.color) ? shadow.color : '#000000', opacity: Number.isFinite(+shadow.opacity) ? +shadow.opacity : 0.35,
      blend: 'normal', angle: Math.atan2(-y, x) * 180 / Math.PI, global: false, distance: Math.hypot(x, y), spread: 0, size: Number.isFinite(+shadow.blur) ? +shadow.blur : 0.5 });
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

return { TYPES, MULTI, BLENDS, DEFAULTS, make, clean, cleanLight, fromOld, ORDER, reach, isPlain };
}
const TGLayerFx = TGLayerFxFactory();
if (typeof module !== 'undefined') module.exports = TGLayerFx;
