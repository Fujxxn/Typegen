/* Typegen lettering: one hand-drawn word. Pure data and geometry, no DOM.
   A piece is a word; each letter holds its own drawing (strokes, paths, in its own local coordinates)
   and its own placement. Local origin: the letter's left edge on the baseline, y grows downward. */
(() => {
'use strict';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, d, a, b) => (Number.isFinite(+v) ? clamp(+v, a, b) : d);
const FAMILIES = ['sans', 'serif', 'mono', 'narrow'], TYPES = ['none', 'chrome', 'liquid', 'plastic', 'polycarbon', 'acrylic', 'pencil', 'gel', 'bone', 'gold', 'brushed', 'patina', 'carpaint', 'marble', 'walnut', 'jade', 'leather', 'concrete', 'rock', 'velvet', 'tar', 'charcoal', 'balloon'];
const chars = text => [...text].filter(c => c.trim() !== '');

const newMaterial = () => ({ type: 'none', depth: 0.6, rough: 0.06, metal: 1, light: -0.8, tint: '#dfe5ea', shadow: false, halo: '#ff9ff0', haloW: 0.45, line: 0.5, grain: 0.6, refract: 0.6, film: false, scale: 0.5 });
function surfaceMaterialSettings(m) {
  const material = typeof module !== 'undefined' ? require('./material.js') : window.TGMaterial;
  const out = {};
  for (const [key, fallback] of Object.entries(material.PRESETS[m.type])) {
    out[key] = typeof fallback === 'number'
      ? num(m[key] ?? fallback, fallback, key === 'light' ? -Infinity : 0, Infinity)
      : typeof m[key] === 'string' && /^#[0-9a-f]{6}$/i.test(m[key]) ? m[key].toLowerCase() : fallback;
  }
  return out;
}
const newPiece = () => ({ text: '', family: 'sans', spacing: 0, showGuides: true, letters: [], material: newMaterial() });
const newLetter = (ch, w) => ({ ch, x: 0, y: 0, rot: 0, sx: 1, sy: 1, kern: 0, w, placed: false, strokes: [], paths: [] });
const hasInk = l => l.strokes.length > 0 || l.paths.length > 0;

function clampScale(v) {
  if (!Number.isFinite(+v)) return 1;
  v = +v;
  return Math.abs(v) < 0.05 ? (v < 0 ? -0.05 : 0.05) : clamp(v, -50, 50);
}

// Change the word and keep every drawing that still has a letter to belong to: old letters are matched to the
// new text by longest common subsequence, so typing or deleting in the middle leaves the rest alone.
function retext(piece, text, widthOf) {
  text = [...String(text)].slice(0, 40).join('');
  const old = piece.letters, want = chars(text), n = old.length, m = want.length;
  const t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    t[i][j] = old[i].ch === want[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out = [], removed = [];
  let i = 0, j = 0;
  while (j < m) {
    if (i < n && old[i].ch === want[j]) { out.push(old[i]); i++; j++; }
    else if (i < n && t[i + 1][j] >= t[i][j + 1]) { removed.push(old[i]); i++; }
    else { out.push(newLetter(want[j], widthOf(want[j]))); j++; }
  }
  for (; i < n; i++) removed.push(old[i]);
  piece.text = text;
  piece.letters = out;
  return removed.filter(hasInk);
}

// the word's letters from left to right as they stand (null: a space): Hebrew and Arabic words run the other way (bidi.js)
function across(piece) {
  const at = new Map(), bidi = typeof module !== 'undefined' ? require('./bidi.js') : window.TGBidi;
  let i = 0, k = 0;
  for (const c of piece.text) { if (c.trim() !== '') at.set(i, k++); i += c.length; }      // (each letter's place in the text)
  return bidi.order(piece.text).map(o => (at.has(o.i) ? piece.letters[at.get(o.i)] : null)).filter(l => l !== undefined);
}

// Letters the user has not placed by hand follow the word along the baseline. One placed by hand keeps its offset from where it
// would stand (home: that place, at the last layout), so kerning, spacing and typing move it with its neighbours.
function layout(piece, spaceW) {
  let pen = 0;
  for (const l of across(piece)) {
    if (!l) { pen += spaceW + piece.spacing; continue; }
    if (!l.placed) { l.x = pen; l.y = 0; } else if (Number.isFinite(l.home)) l.x += pen - l.home;
    l.home = pen;
    pen += l.w + piece.spacing + l.kern;
  }
  return pen;
}

// Rotation and scale turn about the middle of the guide box.
function setPivot(l, cap) { l.px = l.w / 2; l.py = -cap / 2; return l; }
function matrix(l) {
  const c = Math.cos(l.rot), s = Math.sin(l.rot), px = l.px || 0, py = l.py || 0;
  const a = c * l.sx, b = s * l.sx, cc = -s * l.sy, d = c * l.sy;
  return [a, b, cc, d, l.x + px - (a * px + cc * py), l.y + py - (b * px + d * py)];
}
function toPiece(l, x, y) {
  const m = matrix(l);
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}
function toLocal(l, x, y) {
  const m = matrix(l), det = m[0] * m[3] - m[1] * m[2], dx = x - m[4], dy = y - m[5];
  return [(m[3] * dx - m[2] * dy) / det, (m[0] * dy - m[1] * dx) / det];
}

function sanitizePiece(o, cleanStrokes, cleanPaths) {
  const p = newPiece();
  if (!o || typeof o !== 'object') return p;
  if (FAMILIES.includes(o.family)) p.family = o.family;
  p.spacing = num(o.spacing, 0, -5, 20);
  p.showGuides = o.showGuides !== false;
  const mt = o.material || {};
  if (TYPES.includes(mt.type)) p.material.type = mt.type;
  p.material.depth = num(mt.depth, 0.6, 0, 1);
  p.material.rough = num(mt.rough, 0.06, 0, 1);
  p.material.metal = num(mt.metal, 1, 0, 1);
  p.material.light = num(mt.light, -0.8, -10, 10);
  if (typeof mt.tint === 'string' && /^#[0-9a-f]{6}$/i.test(mt.tint)) p.material.tint = mt.tint.toLowerCase();
  p.material.shadow = !!mt.shadow;
  if (typeof mt.halo === 'string' && /^#[0-9a-f]{6}$/i.test(mt.halo)) p.material.halo = mt.halo.toLowerCase();
  p.material.haloW = num(mt.haloW, 0.45, 0, 1);
  p.material.line = num(mt.line, 0.5, 0, 1);
  p.material.grain = num(mt.grain, 0.6, 0, 1);
  p.material.refract = num(mt.refract, 0.6, 0, 1);      // (liquid: distortion of what is behind it)
  p.material.film = !!mt.film;                          // (liquid: thin-film rainbow)
  p.material.scale = num(mt.scale, 0.5, 0, 1);         // (real materials: texture size)
  for (const k of ['fibres', 'strands', 'drips', 'splash', 'web', 'gravity', 'texture']) if (mt[k] !== undefined) p.material[k] = num(mt[k], 0.5, 0, 1);      // (tar)
  if (mt.seed !== undefined) p.material.seed = Math.round(num(mt.seed, 0, 0, 999));
  if (mt.type === 'charcoal' || mt.type === 'balloon') Object.assign(p.material, surfaceMaterialSettings(mt));
  const letters = [];
  for (const l of Array.isArray(o.letters) ? o.letters : []) {
    if (!l || typeof l.ch !== 'string' || [...l.ch].length !== 1 || l.ch.trim() === '') continue;
    letters.push({
      ch: l.ch, x: num(l.x, 0, -2000, 2000), y: num(l.y, 0, -2000, 2000), rot: num(l.rot, 0, -1000, 1000),
      sx: clampScale(l.sx), sy: clampScale(l.sy), kern: num(l.kern, 0, -40, 40), w: num(l.w, 6, 0.5, 60), placed: !!l.placed, ...(Number.isFinite(l.home) ? { home: num(l.home, 0, -2000, 2000) } : {}),
      strokes: cleanStrokes(l.strokes), paths: cleanPaths(l.paths),
    });
  }
  p.letters = letters;
  retext(p, typeof o.text === 'string' ? o.text : '', () => 6);     // the letters always spell the text
  return p;
}

const TGLettering = { newPiece, newLetter, newMaterial, surfaceMaterialSettings, hasInk, chars, retext, across, layout, setPivot, matrix, toPiece, toLocal, clampScale, sanitizePiece };
if (typeof module !== 'undefined') module.exports = TGLettering; else window.TGLettering = TGLettering;
})();
