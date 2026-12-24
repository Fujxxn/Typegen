/* Typegen app: text layers on the design canvas. The Text tool (T) places a text layer where you click and edits it in
   place; a double-click on text with the Move tool edits it too. Font (every installed font, see app-fonts.js, or the
   font you are designing), style, size, letter spacing, line height, alignment and colour are set in the options bar and
   in Properties; paragraph settings and Dynamic Text in Properties > Type.
   Text takes every layer look (blend, clipping, shadow, outline, adjustments, materials) like ink.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- text layers ---------------- */
// A text layer: { kind: 'text', text, family, style, size, weight, italic, tracking (em), leading (x size), align, color, x, y }
// in canvas units (size 2.4 = 72 px at 100%); x, y is the top-left of its box. Lines are drawn at TS times their size
// and scaled down, so small text stays crisp at any zoom.
//
// POINT text has no box: one line per Enter, as wide as its longest line. Made by a click with the Text tool.
// PARAGRAPH text has a box (bw x bh, made by dragging with the Text tool): lines wrap inside it, and lines that do not
// fit below its bottom edge are not drawn (the selection shows a red mark). Its settings, all optional:
//   align        'left' | 'center' | 'right', or 'justify' (last line left) | 'justify-center' | 'justify-right' | 'justify-all'
//   indentL, indentR, indentFirst    units; the first line's indent may be negative (a hanging indent)
//   spaceBefore, spaceAfter          units, between paragraphs (a paragraph ends at Enter)
//   hyphenate    long words may break at a syllable, with a hyphen
//   hang         punctuation at a line's ends hangs outside the box, so the letters line up
//   valign       'top' | 'middle' | 'bottom'
//   pv: 1        the box has a height of its own. A box from before this (no pv) takes its text's height the first time
//                it is laid out, so nothing that showed is hidden.
// A corner or a side handle dragged (Move tool or Text tool, also while typing) changes the box and the text flows
// again (point text is scaled by its corners).
//
// DYNAMIC text (a box whose size is worked out, never set): type more and the letters shrink, drag a corner and they
// follow. shape: 'block' gives every line a size of its own, so each fills the box's width, and breaks the lines so that
// together they fill its height (short lines come out large, long ones small). fit: true is Fit: one size for all the
// text, wrapped, the largest that fits. shape: 'circle' | 'arch' | 'bow' runs each line along a
// curve inscribed in the box, whole letters turned to the curve (none distorted), sized so the longest line fills the
// curve's length. wordGap (em, extra space between words), lineGap (x size, extra space between lines) and pathPos
// ('above' | 'center' | 'below': where the letters sit against the curve) are its controls.
// Block has three more: blockFill: 'stretch' (every line the same height, widened or narrowed to the box, where the
// default gives each line a size), 'letters' (the same lines, but only a few letters of each are widened: see
// textBlockSpread) or 'space' (the gaps between the letters are opened instead), emph (a larger line is heavier too), and bend + bendAmt ('taper' | 'taper-down' |
// 'bulge' | 'pinch': the lines' widths follow a slanted or curved side instead of a straight one).
// More shapes: 'wave' (a sine across the box, waves of them), 'spiral' (from the box's edge in to its middle, turns
// times round, the letters shrinking as they go), 'stair' (each word or Enter-line on a row of its own, stepping from
// the left edge to the right).
//
// 'warp' stretches the letters themselves so the text fills an outline (warp: 'lens' | 'disc' | 'pinch' | 'rise' |
// 'fall' | 'flag' | 'dome' | 'bridge'; warpAmt 0..1, how far the outline departs from the box): see textWarpLayout.
// warp: 'stack' is the poster stack (references/type/stack-poster.webp): every line a wedge across the whole box, its
// letters growing to one end, most of the growth in the last letter or two (and widening faster than they grow, so the
// small letters are condensed and the giants broad), the big end on the right for one line and on the left for the next,
// so the lines lock together. warpAmt is how much larger the big end is (four times at most), warpSeed which side starts
// and how strong each line's wedge is.
//
// mix: [family, ...] deals every letter a font from the layer's and these (mixSeed: another deal): see textMix.
// LETTERS, on any text: jitRot (degrees), jitShift (em), jitSize (0..1) move each letter by chance, a different way
// for each jitSeed. echoN copies of the text behind it, each echoX / echoY further off and echoFade as opaque as the
// one before, drawn as outlines with echoLine.
// CHARACTER, on any text (Photoshop's Character panel): hs, vs the letters' width and height (1: the font's own; a warped or
// stretched line keeps only the width's part in its proportions), shift (units: baseline shift, up), script 'super' | 'sub'
// (58% of the size, a third up or down), caps 'all' | 'small', under / strike (rules, not on warped text), fauxB (bold drawn
// on), nokern, noliga, ot (OpenType features that are off by default, installed fonts only: fontfeat.js). hs is taken in
// where letters are measured (textMeasure), so every layout knows it; the rest is drawing (textPaint).
// dir 'ltr' | 'rtl' (none: Auto): the direction its paragraphs read in; align 'start', 'end' and 'justify-start' follow it
// (app-text-rtl.js).
// repeat: a paragraph box is filled to its bottom with the text over and
// over (a texture: clip it to a shape with the layer's Clip switch).
const TEXT_FONTS = [
  ['Inter, system-ui, sans-serif', 'Inter'], ['Arial, Helvetica, sans-serif', 'Arial'], ['"Helvetica Neue", Helvetica, Arial, sans-serif', 'Helvetica'],
  ['"Segoe UI", system-ui, sans-serif', 'Segoe UI'], ['Verdana, sans-serif', 'Verdana'], ['"Trebuchet MS", sans-serif', 'Trebuchet'],
  ['Georgia, serif', 'Georgia'], ['"Times New Roman", Times, serif', 'Times'], ['"Courier New", monospace', 'Courier'],
  ['Impact, "Arial Narrow", sans-serif', 'Impact'], ['own', 'This font (the one you are designing)'],
];
const TEXT_WEIGHTS = [[100, 'Thin'], [200, 'Extra light'], [300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']];
const TEXT_ALIGNS = ['left', 'center', 'right', 'justify', 'justify-center', 'justify-right', 'justify-all', 'start', 'end', 'justify-start', 'justify-end'];
const TEXT_SHAPES = [['', 'Off'], ['block', 'Block'], ['fit', 'Fit (one size)'], ['circle', 'Circle'], ['arch', 'Arch'], ['bow', 'Bow'], ['wave', 'Wave'], ['spiral', 'Spiral'], ['stair', 'Stair'], ['warp', 'Warp']];
const TEXT_WARPS = [['lens', 'Lens'], ['disc', 'Disc'], ['pinch', 'Pinch'], ['rise', 'Rise'], ['fall', 'Fall'], ['flag', 'Flag'], ['dome', 'Dome'], ['bridge', 'Bridge'], ['stack', 'Stack']];
// Stack, as fitted to the poster (letter heights and widths measured off it, passes/stack/):
//   STACK_P     how the growth gathers at a line's big end (1 straight, 2 the last letter or two the giants)
//   STACK_W     how much faster a letter widens than it grows (1 as wide as tall; above 1 the small letters narrow,
//               the giants broad: the poster's U is nearly twice its own width)
//   STACK_R     how much taller the big end is at full Amount (1 + STACK_R times)
//   STACK_B     how much taller a short line is than a long one (1: in proportion to how much shorter; the poster's
//               lines are of much the same height), STACK_WIDE: but never stretched past that many times as wide
//   STACK_FILL  how far each column of lines is stretched to the box's height (1 all the way: the box filled flat;
//               less leaves some room on the side with fewer big ends, as the poster's I and YO sit in from the edge)
//   STACK_TOP   how much of that room goes above the first line (the rest below the last)
const STACK_P = 2, STACK_W = 1.8, STACK_R = 3, STACK_B = 0.3, STACK_WIDE = 1.6, STACK_FILL = 0.6, STACK_TOP = 0.35;
const TEXT_BENDS = [['', 'Straight sides'], ['taper', 'Taper to the top'], ['taper-down', 'Taper to the bottom'], ['bulge', 'Bulge'], ['pinch', 'Pinch']];
const TEXT_DEF = { family: 'Inter, system-ui, sans-serif', size: 2.4, weight: 600, italic: false, tracking: 0, leading: 1.2, align: 'start', color: '#111111' };
const TS = 64;
defineKind('text', { noun: 'Text layer', base: 'Text', letter: 'T', box: true,
  read(l, { num }) {
    const out = { text: String(l.text || '').slice(0, 4000), autoName: !!l.autoName,
      family: typeof l.family === 'string' && l.family.length <= 120 ? l.family : 'Inter, system-ui, sans-serif',
      size: clamp(num(l.size, 2.4), 0.001, 1e5), weight: +l.weight >= 1 && +l.weight <= 1000 ? Math.round(+l.weight) : 600, italic: !!l.italic,
      tracking: clamp(num(l.tracking, 0), -0.5, 2), leading: clamp(num(l.leading, 1.2), 0.5, 4), align: TEXT_ALIGNS.includes(l.align) ? l.align : 'left',
      x: num(l.x, 0), y: num(l.y, 0) };
    if (num(l.bw, 0) > 0) out.bw = clamp(num(l.bw, 0), 0.2, 4000);      // (a text box: its lines wrap at this width)
    if (num(l.bh, 0) > 0) out.bh = clamp(num(l.bh, 0), 0.2, 4000);
    if (l.fit && out.bw && out.bh) out.fit = true;                        // (dynamic text: the size follows the box)
    return Object.assign(out, textExtras(l, out));
  },
  write: l => ({ autoName: !!l.autoName, text: l.text, family: l.family, size: l.size, weight: l.weight, italic: !!l.italic, tracking: l.tracking, leading: l.leading, align: l.align, x: l.x, y: l.y, ...(l.bw ? { bw: l.bw } : {}), ...(l.bh ? { bh: l.bh } : {}), ...(l.fit ? { fit: true } : {}), ...textExtras(l) }),
  copy: l => ({ autoName: false, ...(l.ot ? { ot: l.ot.slice() } : {}), ...(l.mix ? { mix: l.mix.slice() } : {}), ...(l.spans ? { spans: l.spans.map(s => ({ ...s })) } : {}) }),
  paint(l, c, { noLayerFx, sh, shadowOn, shadowOff }) {
    if ((l.flipX || l.flipY) && !(textEd && textEd.l === l)) { const b = boxOf(l), x = b.x + b.w / 2, y = b.y + b.h / 2; c.translate(x, y); c.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1); c.translate(-x, -y); }      // (mirrored; typed in the right way round)
    textBgPaint(c, l);                  // (the background: under the letters, their echo, shadow and outline)
    {                                   // (typed in or not, the text is drawn as it looks: the caret is drawn over it, app-text.js)
      const ol = noLayerFx ? { on: false } : layerOutline(l);
      textEcho(c, l, lined => textPaint(c, l, lined
        ? (t, x, y) => { c.lineWidth = Math.max(l.size * 0.03, 0.02) * TS; c.lineJoin = 'round'; c.strokeStyle = textInk(l); c.strokeText(t, x, y); }
        : (t, x, y) => { c.fillStyle = textInk(l); c.fillText(t, x, y); }));
      const gr = growResult(l);
      if (sh.on) shadowOn();
      if (ol.on) {
        textPaint(c, l, (t, x, y) => { c.lineWidth = ol.width * 2 * TS; c.lineJoin = 'round'; c.strokeStyle = ol.color; c.strokeText(t, x, y); });
        if (gr && gr.add) { c.lineWidth = ol.width * 2; c.lineJoin = 'round'; c.strokeStyle = ol.color; c.stroke(gr.add); if (gr.cut) c.stroke(gr.cut); }
        shadowOff();
      }
      const mi = matImage(l);
      if (mi) paintMat(c, mi);
      else growFill(c, gr, () => {
        textPaint(c, l, (t, x, y) => { c.fillStyle = textInk(l); c.fillText(t, x, y); });
        if (gr && gr.add) { c.fillStyle = l.color || '#111111'; c.fill(gr.add, 'nonzero'); }
      });
    }
  },
  count: 'text', fill: true,
  status: l => `“${String(l.text).split('\n')[0].slice(0, 24)}” · ${Math.round(l.size * Z100)} px`,
  menu: l => [{ icon: 'text', label: 'Edit text', kbd: 'Enter', run: () => { setTool('text'); editText(l, false); } }],
  rasterName: () => 'Type',
  grow(l, k, s) { if (s.units) scaleText(l, s, k); else l.size = s.size * k; if (s.bw != null) l.bw = s.bw * k; if (s.bh != null) l.bh = s.bh * k; },
  thumb(l, g) { textPaint(g, l, (t, x, y) => { g.fillStyle = textInk(l); g.fillText(t, x, y); }); return 'ok'; },
  fxKey: l => [ownToken, sysFonts.token, ...((l.flipX || l.flipY) && textEd && textEd.l === l ? ['typed'] : [])],
  pad(l, bb) {                          // (overhangs, echoes and a background panel reach past the box; bent or distorted, as far as that room is bent with it)
    let r = Math.hypot(...echoReach(l)) + textBgReach(l);
    const f = r && (warpOf(l) || meshOf(l)) && boxMap(l);
    if (f) {
      const b = boxOf(l), [x, y] = warpRoom(l, textPad(l)), us = [-x / b.w, 0.5, 1 + x / b.w], vs = [-y / b.h, 0.5, 1 + y / b.h];
      for (const u of us) for (const v of vs) { const q = tfPoint(l, ...f(u, v)); r = Math.max(r, bb[0] - q[0], q[0] - bb[2], bb[1] - q[1], q[1] - bb[3]); }
    }
    return Math.max(bb[2] - bb[0], bb[3] - bb[1]) + (l.size || 0) + r;
  },
  shapeKey: l => 't' + textLayout(l).key + '|' + l.x + ',' + l.y,
  shapeFill: (l, g) => textPaint(g, l, (t, x, y) => g.fillText(t, x, y)),
  shapeBox(l) { const b = boxOf(l), pad = textLayout(l).pad || 0; return [b.x - pad, b.y - pad, b.x + b.w + pad, b.y + b.h + pad]; },
});
// The size a text put at p starts with. On a print artboard 72 px is a caption (17 pt on an A4 at 300 dpi): the same share of it
// as 72 px is of a 1080 px post, until a size is set for the next text. room: a dragged box's height, a line has to fit in it
const TEXT_SIZE0 = TEXT_DEF.size;
function textStartSize(p, room) {
  const b = TEXT_DEF.size === TEXT_SIZE0 && boardAt(p);
  if (!b || !boardPrint(b)) return TEXT_DEF.size;
  const s = Math.min(b.w, b.h) * 72 / 1080, k = room ? Math.min(s, Math.max(room / TEXT_DEF.leading, Math.min(s, TEXT_SIZE0))) : s;
  return Math.max(8, Math.round(k * Z100)) / Z100;
}
const newTextLayer = (text, x, y) => ({ id: layerId('T'), kind: 'text', name: 'Text', autoName: true, visible: true, locked: false, opacity: 1, text, ...TEXT_DEF, x, y });
// 'block' | 'fit' | 'circle' | 'arch' | 'bow' when the layer is dynamic text, else null; textCurve: the curve alone
const textDyn = l => (l.bw && l.bh ? (l.shape || (l.fit ? 'fit' : null)) : null);
const textCurve = l => { const d = textDyn(l); return d && d !== 'block' && d !== 'fit' && d !== 'stair' && d !== 'warp' ? d : null; };
// Text that the typing box cannot show as it will be drawn (a curve, hyphens, paragraph spacing, hanging punctuation):
// it stays drawn on the canvas while it is typed, and the typing box sits under it.
const textLive = l => !!(textCurve(l) || textDyn(l) === 'block' || textDyn(l) === 'stair' || textDyn(l) === 'warp' || textJit(l) || textMixOn(l) || (l.bw && (l.hyphenate || l.hang || l.spaceBefore || l.spaceAfter)));

// the font you are designing, as a web font ("This font"): built from the glyphs when a text layer asks for it
// (its glyphs are worked out a few at a time, so the app goes on meanwhile; letters of very many points, as sigils have, are
// drawn from their outlines instead: heavyfont.js, ownHv. Not while a scrub flies past it: sysFaceOnly, app-fonts.js)
let ownFace = null, ownBuilding = false, ownToken = 0, ownHv = 0, ownOtf = null;      // (ownOtf: the opentype.js font itself, for vector text in PDFs: app-pdf.js)
const OWN_HEAVY = 1200;                 // commands a letter, on average
function ensureOwnFont() {
  if (ownBuilding || (ownFace && !ownFontDirty) || (sysFaceOnly && !sysFaceOnly('own'))) return;
  ownBuilding = true;
  setTimeout(async () => {
    try {
      ownFontDirty = false;             // (a glyph changed from here on: built again after)
      let t = performance.now();
      for (const cp of Object.keys(font.glyphs)) { if (font.glyphs[cp] && !isEmpty(font.glyphs[cp])) gpath(+cp); if (performance.now() - t > 12) { await new Promise(r => setTimeout(r)); t = performance.now(); } }
      const { otf, count } = buildOpenType();
      if (!count) throw new Error('no glyphs');
      let cmds = 0;
      for (let i = 0; i < otf.glyphs.length; i++) cmds += otf.glyphs.get(i).path.commands.length;
      const big = typeof TGHeavyFont !== 'undefined' && cmds / count > OWN_HEAVY, face = big ? null : new FontFace('TG Own', otf.toArrayBuffer());
      if (face) await face.load();
      if (ownFace && ownFace.family) document.fonts.delete(ownFace);
      if (ownHv) TGHeavyFont.drop(ownHv);
      ownHv = big ? TGHeavyFont.add(otf) : 0;
      if (face) document.fonts.add(face);
      ownFace = face || {}; ownOtf = otf; ownToken++;
    } catch (e) { ownToken++; }
    ownBuilding = false;
    draw(); layersSoon();
  }, 300);
}
const familyCss = l => l.family === 'own' ? `"${ownHv ? 'TGHV' + ownHv : 'TG Own'}", Inter, sans-serif` : l.family;
const textFont = (l, px) => isSysFont(l.family) ? sysFontCss(l, px) : `${l.italic ? 'italic ' : ''}${l.weight} ${px}px ${familyCss(l)}`;

// the styles a text layer's font offers, for one menu: an installed family's own faces (a variable face adds the
// weights), else the nine weights (the Weight row steps through all of them). A value is a style name, or 'w:<weight>'.
function textStyleOpts(t) {
  if (!isSysFont(t.family) || !sysFonts.fams.has(t.family.slice(4))) return [...TEXT_WEIGHTS, ...(TEXT_WEIGHTS.some(([v]) => v === t.weight) ? [] : [[t.weight, 'Weight ' + t.weight]])].map(([v, n]) => ['w:' + v, n]);
  const faces = sysFonts.fams.get(t.family.slice(4)), e = sysFaceOf(t.family, t.style, t.weight, t.italic);
  return [...faces.map(f => [f.s, f.s]), ...(e && e.v ? TEXT_WEIGHTS.map(([v, n]) => ['w:' + v, 'Weight ' + v + ' ' + n]) : [])];
}
function textStyleValue(t) {
  if (!isSysFont(t.family) || !sysFonts.fams.has(t.family.slice(4))) return 'w:' + t.weight;
  const e = sysFaceOf(t.family, t.style, t.weight, t.italic);
  return e.v && t.weight !== e.w && TEXT_WEIGHTS.some(([v]) => v === t.weight) ? 'w:' + t.weight : e.s;
}
function textStyleProps(t, v) {
  if (v.startsWith('w:')) return { weight: +v.slice(2) };
  const e = (sysFonts.fams.get(t.family.slice(4)) || []).find(f => f.s === v);
  return e ? { style: e.s, weight: [100, 200, 300, 400, 500, 600, 700, 800, 900].reduce((a, b) => (Math.abs(b - e.w) < Math.abs(a - e.w) ? b : a)), italic: !!e.i } : {};
}

const textMeasure = document.createElement('canvas').getContext('2d');
// (what it measures is as wide as the letters are drawn: the font's width times the layer's hs, set by textSetFont)
const textMeasureRaw = textMeasure.measureText.bind(textMeasure);
let textMeasureHs = 1;
textMeasure.measureText = t => {
  const m = textMeasureRaw(t), k = textMeasureHs, off = textTrackOff(textMeasure, textMeasureRaw, String(t));      // (joined letters are not spaced: app-text-rtl.js)
  return k === 1 && !off ? m : { width: (m.width - off) * k, actualBoundingBoxLeft: m.actualBoundingBoxLeft * k, actualBoundingBoxRight: (m.actualBoundingBoxRight - off) * k, actualBoundingBoxAscent: m.actualBoundingBoxAscent, actualBoundingBoxDescent: m.actualBoundingBoxDescent,
    fontBoundingBoxAscent: m.fontBoundingBoxAscent, fontBoundingBoxDescent: m.fontBoundingBoxDescent, emHeightAscent: m.emHeightAscent, emHeightDescent: m.emHeightDescent };
};
const textCache = new WeakMap();
// the letters' scale (hs, vs) and how far above the line they sit, for a size (up)
const SCRIPT_SIZE = 0.583, SCRIPT_SHIFT = 0.333;
const textHs = l => (l.hs || 1) * (l.script ? SCRIPT_SIZE : 1);
const textVs = l => (l.vs || 1) * (l.script ? SCRIPT_SIZE : 1);
const textUp = (l, size) => (l.shift || 0) + (l.script === 'super' ? SCRIPT_SHIFT * size : l.script === 'sub' ? -SCRIPT_SHIFT * size : 0);
const textSet = (g, k, v) => { if (k in g && g[k] !== v) g[k] = v; };
function textSetFont(g, l, px) {
  g.font = textFont(l, px);
  g.letterSpacing = (l.tracking * px || (l.noliga ? 0.001 : 0)) + 'px';      // (any letter spacing at all: the browser joins no letters)
  g.wordSpacing = ((l.wordGap || 0) * px) + 'px';
  textSet(g, 'fontKerning', l.nokern ? 'none' : 'auto');
  textSet(g, 'fontVariantCaps', l.caps === 'small' ? 'small-caps' : 'normal');
  if (g === textMeasure) textMeasureHs = textHs(l);
}
// the text as it is set: All caps letter by letter (a letter whose capital is two letters stays, so places in the text agree)
const textShown = l => (l.caps === 'all' ? Array.from(String(l.text || ''), ch => { const u = ch.toUpperCase(); return u.length === ch.length ? u : ch; }).join('') : l.text);
// from the top of a line's letters down to their baseline, in the font g has now (px)
const textBaseMemo = new Map();
function textBaseOff(g) {
  const k = g.font + '|' + fontToken() + '|' + ownToken;
  let v = textBaseMemo.get(k);
  if (v === undefined) {
    const was = g.textBaseline;
    g.textBaseline = 'top'; const a = g.measureText('H').actualBoundingBoxAscent;
    g.textBaseline = 'alphabetic'; v = g.measureText('H').actualBoundingBoxAscent - a;
    g.textBaseline = was;
    if (textBaseMemo.size > 400) textBaseMemo.clear();
    textBaseMemo.set(k, v);
  }
  return v;
}
// c's fillText / strokeText lent to fill / stroke while run draws (a how(t, x, y) draws with its own context's)
function textLend(c, fill, stroke, run) {
  const own = ['fillText', 'strokeText'].map(k => Object.prototype.hasOwnProperty.call(c, k)), keep = [c.fillText, c.strokeText];
  c.fillText = fill.bind(null, keep[0].bind(c)); c.strokeText = stroke.bind(null, keep[1].bind(c));
  try { run(); } finally {
    if (own[0]) c.fillText = keep[0]; else delete c.fillText;
    if (own[1]) c.strokeText = keep[1]; else delete c.strokeText;
  }
}
// Faux bold: each letter's edge drawn on too, in its own colour; an outline is as much wider
const FAUX_BOLD = 0.035;
const textFaux = (c, how) => (t, x, y, px) => {
  const st = c.strokeText.bind(c);
  textLend(c, (fill, s, a, b) => {
    fill(s, a, b);
    c.save();
    c.shadowColor = 'transparent'; c.strokeStyle = c.fillStyle; c.lineWidth = px * FAUX_BOLD; c.lineJoin = 'round';
    st(s, a, b);
    c.restore();
  }, (stroke, s, a, b) => { c.lineWidth += px * FAUX_BOLD; stroke(s, a, b); }, () => how(t, x, y));
};
// Underline, strikethrough: a bar drawn the way the letters are (filled, outlined)
let textNoRules = false;                // (the caret's map: letters only)
function textRules(c, l, how, x0, x1, base, px) {
  if (textNoRules || x1 <= x0) return;
  const th = px * 0.06 * (l.fauxB ? 1.5 : 1), bar = y => textLend(c, () => c.fillRect(x0, y, x1 - x0, th), () => c.strokeRect(x0, y, x1 - x0, th), () => how(' ', x0, base));
  if (l.under) bar(base + px * 0.1);
  if (l.strike) bar(base - px * 0.28);
}
// punctuation that may hang outside the box at a line's start / end (Photoshop's Roman Hanging Punctuation)
const HANG_L = /^['"‘“(]+/, HANG_R = /[.,;:!?'"’”)–—\u060c\u061b\u061f\u06d4\u05f3\u05f4\u05be-]+$/;      // (and the comma, semicolon, question mark, full stop of Arabic, the marks of Hebrew)
// Where a word may be broken with a hyphen, as a count of letters kept on the line: between two consonants that stand
// between vowels (let-ter, win-dow) or before a consonant between vowels (pa-per), never inside ch, sh, th and the like,
// and never leaving fewer than two letters before or three after. The largest such count that fits(count), else 0.
const HYPH_PAIRS = new Set(['ch', 'sh', 'th', 'ph', 'wh', 'ck', 'gh', 'ng', 'qu', 'st', 'tr', 'pr', 'br', 'cr', 'dr', 'fr', 'gr', 'pl', 'bl', 'cl', 'fl', 'gl', 'sl']);
function hyphenAt(word, fits) {
  const m = /^([^A-Za-zÀ-ɏ]*)([A-Za-zÀ-ɏ]{6,})[^A-Za-zÀ-ɏ]*$/.exec(word);
  if (!m) return 0;
  const w = m[2].toLowerCase(), off = m[1].length, V = c => !!c && 'aeiouyàáâäèéêëìíîïòóôöùúûü'.includes(c);
  for (let n = w.length - 3; n >= 2; n--) {
    const a = w[n - 1], b = w[n], c = w[n + 1];
    const ok = !V(b) && V(c) && (V(a) || (V(w[n - 2]) && !HYPH_PAIRS.has(a + b)));
    if (ok && fits(off + n)) return off + n;
  }
  return 0;
}
// The lines of a text layer at one size: wrapped inside its box when it has one (bw), else one line per Enter.
// Each line: t (its text), w (its width), vw (its width without hanging punctuation), hl (the width hanging at its
// start), y (its top), left / avail (the stretch of the box it may use), last (it ends a paragraph).
// cut: a word wider than the box had to be cut by letters.
function textLines(l, size) {
  const g = textMeasure;
  textSetFont(g, l, size * TS);
  const wide = t => g.measureText(t).width / TS;
  const boxed = !!l.bw, hang = boxed && !!l.hang;
  const hangL = t => { const m = hang && HANG_L.exec(t); return m && m[0].length < t.length ? wide(m[0]) : 0; };
  const hangR = t => { const m = hang && HANG_R.exec(t); return m && m[0].length < t.length ? wide(m[0]) : 0; };
  const vis = t => wide(t) - hangL(t) - hangR(t);
  const lh = size * l.leading, iL = boxed ? l.indentL || 0 : 0, iR = boxed ? l.indentR || 0 : 0, iF = boxed ? l.indentFirst || 0 : 0;
  const lines = [], paras = String(l.text || '').split('\n'), bi = textBidiOn(l);
  let y = 0, cut = false, from = 0;     // (from: where the paragraph starts in the text)
  paras.forEach((para, pi) => {
    if (pi) y += (l.spaceBefore || 0) + (l.spaceAfter || 0);
    const rows = [], ats = [], rtl = bi && textParaRtl(l, para);      // (ats: where each line starts in its paragraph)
    let used = 0, at0 = 0;
    if (boxed) {                        // each paragraph wrapped at word ends
      const availOf = k => Math.max(l.bw - iL - iR - (k ? 0 : iF), size * 0.25);
      let cur = '';
      const push = () => { rows.push(cur.trimEnd()); ats.push(at0); at0 = used; cur = ''; };
      for (let word of para.split(/(?<= )/)) {
        for (;;) {
          const A = availOf(rows.length), bare = word.trimEnd();
          if (vis(cur + bare) <= A) { cur += word; used += word.length; break; }
          if (l.hyphenate) {            // as much of the word as fits, with a hyphen
            const at = hyphenAt(bare, n => vis(cur + bare.slice(0, n) + '-') <= A);
            if (at) { cur += bare.slice(0, at) + '-'; used += at; push(); word = word.slice(at); continue; }
          }
          if (cur) { push(); continue; }
          cut = true;                   // alone on its line and still too wide: cut by letters
          let n = 1;
          while (n < bare.length && vis(bare.slice(0, n + 1)) <= A) n++;
          if (bi) for (let k = 0; k < bare.length;) { const c = textClusters(bare.slice(k))[0].length; if (k + c > n) { n = Math.max(k, c); break; } k += c; }      // (a letter's marks stay with it)
          cur = bare.slice(0, n); used += n; push(); word = word.slice(n);
        }
      }
      if (cur || !rows.length) push();
    } else { rows.push(para); ats.push(0); }
    rows.forEach((t, k) => {
      const left = iL + (k || rtl ? 0 : iF), w = wide(t), hl = hangL(t), hr = hangR(t);      // (right to left: the first line's indent is at its right, and it starts there)
      lines.push({ t, w, vw: w - hl - hr, hl: rtl ? hr : hl, y, left, avail: boxed ? Math.max(l.bw - left - iR - (rtl && !k ? iF : 0), 0) : 0, last: k === rows.length - 1, at: from + ats[k], rtl });
      y += lh;
    });
    from += para.length + 1;
  });
  return { lines, lh, h: Math.max(lh, y), cut, widest: Math.max(0, ...lines.map(x => x.w)) };
}
// Block: the largest size at which the text, wrapped, still fits inside its box (bw x bh). No word is cut by letters
// to make it fit (a hyphenated break is allowed when hyphenation is on).
function fitSize(l) {
  if (!String(l.text || '').trim()) return l.size;
  const fits = size => { const L = textLines(l, size); return !L.cut && L.h <= l.bh + 1e-6; };
  let lo = 0.02, hi = Math.max(l.bh, 0.05);      // (a line is never taller than the box)
  for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  return Math.floor(lo * 1000) / 1000;      // (rounded down: never a hair too big for the box)
}
// Block: every line at a size of its own, so each line is exactly as wide as the box, and the lines broken so that
// together they come as close to the box's height as they can without passing it. A line's width grows in proportion
// to its size, so a line of width w at size 1 fills a box W wide at size W / w and is lead * W / w tall: the lines fill
// the height when the sum of 1 / w is H / (lead * W). Up to 12 words every way of breaking them is tried; past that,
// for each number of lines the most even break is, and the best of those is taken. Lines the user broke with Enter
// are kept as they are. Text too tall as it is broken is made smaller all together (its lines then stop short of the sides).
function textBlockLayout(l, key) {
  const g = textMeasure, W = l.bw, H = l.bh, lead = l.leading + (l.lineGap || 0), raw = String(l.text || '');
  textSetFont(g, l, TS);
  const wide = t => Math.max(g.measureText(t).width / TS, 1e-6);
  const spread = l.blockFill === 'letters' || l.blockFill === 'space', stretch = spread || l.blockFill === 'stretch';
  // the width each line should have: the box's, or less where a bent side comes in (t: how far down the box the line is)
  const amt = l.bend ? clamp(l.bendAmt == null ? 0.5 : l.bendAmt, 0, 0.9) : 0;
  const side = t => 1 - amt * (l.bend === 'taper' ? 1 - t : l.bend === 'taper-down' ? t : l.bend === 'bulge' ? (2 * t - 1) ** 2 : l.bend === 'pinch' ? 1 - (2 * t - 1) ** 2 : 0);
  // the size of each line, from the lines' widths at size 1: each as wide as the box where it lands, and all of them
  // made smaller together when they come out taller than the box. With a bent side a line's width depends on where it
  // lands, which depends on the sizes, so that is gone round a few times.
  const sizesOf = ws => {
    let want = ws.map(() => W), sizes = [];
    for (let pass = 0; pass < (amt ? 5 : 1); pass++) {
      sizes = ws.map((w, i) => want[i] / w);
      const tall = sizes.reduce((a, b) => a + b, 0) * lead, k = tall > H ? H / tall : 1;
      sizes = sizes.map(v => v * k);
      const all = sizes.reduce((a, b) => a + b, 0) || 1;
      let at = 0;
      want = sizes.map(v => { const t = (at + v / 2) / all; at += v; return W * side(t); });
    }
    return sizes;
  };
  let rows = [];
  if (raw.includes('\n')) rows = raw.split('\n').map(t => t.trim()).filter(Boolean).map(t => ({ t, w: wide(t) }));
  else {
    const words = raw.split(/\s+/).filter(Boolean), n = words.length, memo = new Map();
    const span = (i, j) => { const k = i * 1000 + j; if (!memo.has(k)) { const t = words.slice(i, j).join(' '); memo.set(k, { t, w: wide(t) }); } return memo.get(k); };
    const cap = H / (lead * W), total = cuts => { let s = 0; for (let i = 0; i + 1 < cuts.length; i++) s += 1 / span(cuts[i], cuts[i + 1]).w; return s; };
    const tries = [];
    if (n && n <= 12) for (let m = 0; m < 1 << (n - 1); m++) { const cuts = [0]; for (let i = 1; i < n; i++) if (m >> (i - 1) & 1) cuts.push(i); cuts.push(n); tries.push(cuts); }
    else if (n) {                       // the most even break into k lines, for each k (a line is 12 words at most)
      const far = 12, kMax = Math.min(n, 24), f = [new Array(n + 1).fill(Infinity)], from = [[]];
      f[0][0] = 0;
      for (let k = 1; k <= kMax; k++) {
        f.push(new Array(n + 1).fill(Infinity)); from.push([]);
        for (let j = k; j <= n; j++) for (let i = Math.max(k - 1, j - far); i < j; i++) {
          const c = f[k - 1][i] + span(i, j).w ** 2;
          if (c < f[k][j]) { f[k][j] = c; from[k][j] = i; }
        }
        if (f[k][n] < Infinity) { const cuts = [n]; for (let q = k, j = n; q > 0; q--) { j = from[q][j]; cuts.unshift(j); } tries.push(cuts); }
      }
    }
    let best = null;
    if (stretch) {                      // every line H / lines tall: the break whose lines need the least widening or narrowing
      let low = Infinity;
      for (const cuts of tries) {
        const k = cuts.length - 1, size = H / (k * lead);
        let cost = 0;
        for (let i = 0; i < k; i++) cost += Math.abs(Math.log(W / (span(cuts[i], cuts[i + 1]).w * size)));
        if (cost / k < low) { low = cost / k; best = cuts; }
      }
    } else {
      // How much of the box a break covers: its lines' height over the box's when it fits, and when it is too tall (so
      // all of it is made smaller, and no longer reaches the sides) the box's height over its own. Breaks within a tenth
      // of the best cover are as good as each other for filling the box: among them the one whose lines differ least in
      // size wins (one huge word over a line of tiny ones fills the box and reads badly).
      const scored = tries.map(cuts => {
        let lo = Infinity, hi = 0;
        const ws = [];
        for (let i = 0; i + 1 < cuts.length; i++) { const w = span(cuts[i], cuts[i + 1]).w; ws.push(w); lo = Math.min(lo, w); hi = Math.max(hi, w); }
        if (amt) {                      // a bent side: covered is the lines' area over the area inside the sides
          const sz = sizesOf(ws), ink = sz.reduce((a, v, i) => a + v * lead * v * ws[i], 0);
          return { cuts, cover: ink / (W * H * (1 - amt * (l.bend === 'bulge' ? 1 / 3 : l.bend === 'pinch' ? 2 / 3 : 0.5))), spread: Math.max(...sz) / Math.min(...sz) };
        }
        const t = total(cuts);
        return { cuts, cover: t <= cap ? t / cap : cap / t, spread: hi / lo };
      });
      const top = Math.max(0, ...scored.map(q => q.cover));
      best = scored.length ? scored.filter(q => q.cover >= top * 0.9).reduce((x, q) => (q.spread < x.spread - 1e-9 || (Math.abs(q.spread - x.spread) <= 1e-9 && q.cover > x.cover) ? q : x)).cuts : null;
    }
    if (best) for (let i = 0; i + 1 < best.length; i++) rows.push({ ...span(best[i], best[i + 1]) });
  }
  if (l.emph && rows.length > 1) {      // weight by emphasis: the shortest line (the largest) is the heaviest
    const lo = Math.min(...rows.map(r => r.w)), hi = Math.max(...rows.map(r => r.w));
    if (hi > lo * 1.02) for (const r of rows) {
      r.wt = clamp(Math.round((300 + 600 * (hi - r.w) / (hi - lo)) / 100) * 100, 100, 900);
      textSetFont(g, textLineFont(l, r.wt), TS);
      r.w = wide(r.t);                  // (a heavier line is wider: measured again in its own weight)
    }
  }
  const n = rows.length, lines = [], al = amt ? 'center' : textAlign(l), row = textRowDirs(l);      // (row(t): the line's direction)
  let y = 0, big = 0;
  if (stretch && n) {
    const size = Math.floor(H / (n * lead) * 1000) / 1000;
    rows.forEach((r, i) => {
      const w = W * side((i + 0.5) / n);
      lines.push({ t: r.t, w, vw: w, hl: 0, ws: 0, size, sx: w / (r.w * size), wt: r.wt, lh: size * lead, y, x: al === 'right' ? W - w : al === 'left' ? 0 : (W - w) / 2, last: true, ...row(r.t) });
      y += size * lead;
    });
    big = size;
  } else if (n) {
    const sizes = sizesOf(rows.map(r => r.w));
    rows.forEach((r, i) => {
      const size = Math.floor(sizes[i] * 1000) / 1000, w = r.w * size;
      lines.push({ t: r.t, w, vw: w, hl: 0, ws: 0, size, wt: r.wt, lh: size * lead, y, x: al === 'right' ? W - w : al === 'left' ? 0 : (W - w) / 2, last: true, ...row(r.t) });
      y += size * lead; big = Math.max(big, size);
    });
  }
  if (big) l.size = big;                // (the size is worked out, not set: l.size is the largest line's)
  const top = (H - y) * (l.valign === 'top' ? 0 : l.valign === 'bottom' ? 1 : 0.5);
  const lay = { key, lines, w: W, h: H, lh: lines.length ? y / lines.length : l.size * lead, top, over: false, pad: 0 };
  return spread ? textBlockSpread(l, lay) : lay;
}
// Block's Letters and Spacing fills: lines of one height, as Stretch makes them, each filled to its width another way.
//   letters  a few letters of the line are widened and the rest keep their shape: letters with a bar first (E T F L Z
//            H A), the widest of them first, and as many as it takes for none to be more than three times its width
//   space    the gaps between the letters are opened
// A line too wide for the box is narrowed whole. The lines stay in the layout; glyphs is what is drawn.
const TEXT_BARS = 'ETFLZHAetfz';
function textBlockSpread(l, lay) {
  const g = textMeasure, glyphs = [], isLetter = /[\p{L}\p{N}]/u;
  for (const [li, ln] of lay.lines.entries()) {
    textSetFont(g, textLineFont(l, ln.wt), ln.size * TS);
    const bi = 'rtl' in ln && textDirRun(textLineFont(l, ln.wt), ln.t, ln.rtl), gs = bi ? bi.gs.map(q => Object.assign(q, { w: q.w * ln.size, f: 1 })) : [];
    let pre = '', x0 = bi ? bi.T * ln.size : 0;
    if (!bi) for (const ch of textSeg ? Array.from(textSeg.segment(ln.t), q => q.segment) : Array.from(ln.t)) {
      pre += ch;
      const x1 = g.measureText(pre).width / TS;
      gs.push({ ch, w: x1 - x0, f: 1 });
      x0 = x1;
    }
    const nat = Math.max(x0, 1e-6), extra = ln.w - nat;
    let all = 1, gap = 0;
    const cand = l.blockFill === 'letters' ? gs.filter(q => isLetter.test(q.ch) && q.w > 0).sort((a, b) => (TEXT_BARS.includes(b.ch) - TEXT_BARS.includes(a.ch)) || b.w - a.w) : [];
    if (extra <= 0) all = ln.w / nat;
    else if (cand.length) {
      let k = 1, sum = cand[0].w;
      while (k < cand.length && extra / sum > 2) sum += cand[k++].w;
      for (let i = 0; i < k; i++) cand[i].f = 1 + extra / sum;
    } else if (l.blockFill === 'space' && gs.length > 1) gap = extra / (gs.length - 1);
    else all = ln.w / nat;
    let x = ln.x;
    if (bi) textSetFont(g, textLineFont(l, ln.wt), ln.size * TS);
    const row = glyphs.length;
    for (const q of bi ? bi.vis : gs) {
      const sx = all * q.f, w = q.w * sx;
      if (q.ch.trim() || bi) glyphs.push({ ch: q.ch, x: x + w / 2, y: lay.top + ln.y + ln.lh / 2, a: 0, hw: q.w / 2, mid: true, size: ln.size, wt: ln.wt, sx: Math.abs(sx - 1) < 1e-6 ? 0 : sx, ...(bi ? { n: q.n, ...textDirOf(q, li) } : {}) });
      x += w + gap;
    }
    if (bi) glyphs.push(...glyphs.splice(row).sort((a, b) => a.n - b.n));      // (kept in the order of the text)
  }
  return { ...lay, glyphs };
}
// Stair: each word (or each line broken with Enter) on a row of its own, at one size, the rows stepping from the box's
// left edge to its right.
function textStairLayout(l, key) {
  const g = textMeasure, W = l.bw, H = l.bh, lead = l.leading + (l.lineGap || 0), raw = String(l.text || '');
  textSetFont(g, l, TS);
  const rows = (raw.includes('\n') ? raw.split('\n') : raw.split(/\s+/)).map(t => t.trim()).filter(Boolean).map(t => ({ t, w: Math.max(g.measureText(t).width / TS, 1e-6) }));
  const n = rows.length, widest = Math.max(1e-6, ...rows.map(r => r.w));
  const size = n ? Math.floor(Math.min(H / (n * lead), (n > 1 ? 0.62 : 1) * W / widest) * 1000) / 1000 : l.size;
  l.size = size;
  // the rows' left ends on one slanted line: the widest step at which every row still ends inside the box
  const step = Math.max(0, Math.min(...rows.map((r, i) => (i ? (W - r.w * size) / i : Infinity))));
  const row = textRowDirs(l), rtl = textRtl(l), lines = rows.map((r, i) => ({ t: r.t, w: r.w * size, vw: r.w * size, hl: 0, ws: 0, y: i * size * lead, x: n > 1 ? (rtl ? W - i * step - r.w * size : i * step) : (W - r.w * size) / 2, last: true, ...row(r.t) }));      // (right to left: the steps go down from the right)
  return { key, lines, w: W, h: H, lh: size * lead, top: (H - n * size * lead) / 2, over: false, pad: 0 };
}
// Warp: the text fills an outline, its letters stretched from the outline's top edge to its bottom edge.
// The outline's two edges at u across the box (0..1), as parts of the box's height, for amount a (0..1); never closer
// than an eighth of the height, so letters at a pointed end can still be read.
function textWarpEdges(kind, a, u) {
  const s = Math.sin(Math.PI * u), c = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2));
  let t = 0, b = 1;
  if (kind === 'disc') { t = a * 0.5 * (1 - c); b = 1 - t; }
  else if (kind === 'pinch') { t = a * 0.4 * s; b = 1 - t; }
  else if (kind === 'rise') t = a * 0.8 * (1 - u);
  else if (kind === 'fall') t = a * 0.8 * u;
  else if (kind === 'flag') { t = 0.15 * a * (1 - Math.sin(Math.PI * 2 * u)); b = t + 1 - 0.3 * a; }
  else if (kind === 'dome') t = a * 0.6 * (1 - s);
  else if (kind === 'bridge') b = 1 - a * 0.6 * s;
  else { t = a * 0.5 * (1 - s); b = 1 - t; }
  if (b - t < 0.125) { const m = clamp((t + b) / 2, 0.0625, 0.9375); t = m - 0.0625; b = m + 0.0625; }
  return [t, b];
}
// Each line (one per Enter) takes a band of the outline, top to bottom. A letter is cut into upright strips, and each
// strip is scaled to its band's height there and slanted along the band's middle line, so the letters bend with the
// outline. Letters are narrower where the outline is low (by the root of its height), so they keep some of their
// proportions. A strip is a glyph with sy (height scale), sh (slant), cw (half its width: what is cut out of the
// letter) and gi, gx, gy (its letter, and that letter's middle).
function textWarpLayout(l, key) {
  const g = textMeasure, W = l.bw, H = l.bh, kind = TEXT_WARPS.some(([v]) => v === l.warp) ? l.warp : 'lens', amt = clamp(l.warpAmt == null ? 0.8 : l.warpAmt, 0, 1);
  const raw = String(l.text || ''), stack = kind === 'stack';
  const texts = (stack && !raw.includes('\n') ? raw.split(/\s+/) : raw.split('\n')).map(t => t.trim()).filter(Boolean);      // (a stack with no Enter: a line per word)
  const dirs = textRowDirs(l), rows = texts.map(t => textGlyphRun(l, t, dirs(t))).filter(r => r.T > 0), n = rows.length;
  if (!n) return { key, lines: [], glyphs: [], w: W, h: H, lh: l.size * l.leading, top: 0, pad: 0, over: false };
  textSetFont(g, l, TS); g.textBaseline = 'alphabetic';
  const m = g.measureText(texts.join(' '));
  let asc = m.actualBoundingBoxAscent / TS, desc = m.actualBoundingBoxDescent / TS;      // the ink of this text: what is stretched from edge to edge
  if (!(asc + desc > 0.05)) { asc = TEXT_ASC; desc = 0; }
  // a Stack line's own ink (its tallest letter to its lowest), so a line of small letters still fills its band
  const inkOf = t => { const q = g.measureText(t), a = q.actualBoundingBoxAscent / TS, d = q.actualBoundingBoxDescent / TS; return a + d > 0.05 ? [a, d] : [TEXT_ASC, 0]; };
  if (stack) rows.forEach((r, j) => { [r.asc, r.desc] = inkOf(texts[j]); r.em = r.asc + r.desc; });
  else rows.forEach(r => { r.asc = asc; r.desc = desc; r.em = asc + desc; });
  const em = asc + desc, gap = clamp(l.leading + (l.lineGap || 0) - 1, 0, 3), total = n + (n - 1) * gap;
  // two edges (fn: u across the box -> [top, bottom] as parts of its height) as a table: edge reads it, across says
  // where a part v (0..1) of a line's length lands across the box: more of the box where the edges are far apart
  const N = 240, table = (fn, even) => {
    const edges = [], acc = [0];
    for (let i = 0; i <= N; i++) edges.push(fn(i / N));
    let mean = 0;
    for (let i = 1; i <= N; i++) { const h = (edges[i][1] - edges[i][0] + edges[i - 1][1] - edges[i - 1][0]) / 2; mean += h / N; acc.push(acc[i - 1] + (even ? Math.pow(h, -even) : 1 / Math.sqrt(h))); }      // (even: a letter's width grows as its height to that power, a stack's)
    const edge = u => { const f = clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), k = f - i; return [edges[i][0] + (edges[i + 1][0] - edges[i][0]) * k, edges[i][1] + (edges[i + 1][1] - edges[i][1]) * k]; };
    const across = v => { const a = clamp(v, 0, 1) * acc[N]; let lo = 0, hi = N; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (acc[mid] <= a) lo = mid; else hi = mid; } return (lo + (a - acc[lo]) / (acc[lo + 1] - acc[lo])) / N; };
    return { edge, across, mean };
  };
  let bands;                            // each line's band: its two edges and its across
  if (stack) {
    // a line's share of the height: short lines a little taller, long ones a little lower (as the root of how much
    // shorter: in the poster the lines are of much the same height and a short line's letters broaden to fill it), but
    // never so low that its letters would be stretched past STACK_WIDE times their own width (a two-letter line would
    // be two smears): such a line is given the height it needs, the others share the rest
    let wts = rows.map(r => Math.pow(r.em / r.T, STACK_B));
    const top = Math.max(...wts);
    wts = wts.map(w => Math.max(w, top / 5));
    for (let it = 0; it < 8; it++) {
      const sum = wts.reduce((x, y) => x + y, 0);
      wts = wts.map((w, j) => Math.max(w, W / H * rows[j].em * sum / (rows[j].T * STACK_WIDE)));
    }
    const S = wts.reduce((x, y) => x + y, 0), gk = gap * 0.3, all = S + (n - 1) * gk * S / n, hs = wts.map(w => w / all), gp = gk * S / n / all;
    // Every line is a wedge whose letters grow towards one end, R times as tall there as at the other, the growth
    // gathered at the big end as in the poster (the last letter or two the giants, the rest climbing gently: height
    // along the line as 1 + k u^STACK_P). The big end is on the right for one line and on the left for the next, so a
    // line's big end sits against its neighbours' small ends, and the lines are packed with no room between them: each
    // line's top is the line above's bottom, so the seams come from the packing. Where the lines together are lower
    // than the box (the side with fewer big ends), they are stretched part of the way to its height (STACK_FILL) and
    // the room left goes above the first line and below the last (STACK_TOP).
    const R = 1 + STACK_R * amt, sd = l.warpSeed | 0;
    let seed = (sd + 1) * 2654435761 >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const prof = rows.map((r, j) => {   // (another seed: the first big end on the other side, and each line's own R)
      const lg = Math.log(sd ? 1 + (R - 1) * (0.55 + 0.45 * rnd()) : R), right = !((j + sd) & 1);
      const k = Math.exp(lg) - 1, mean = 1 + k / (STACK_P + 1);
      return u => hs[j] * (1 + k * Math.pow(right ? u : 1 - u, STACK_P)) / mean;
    });
    const tall = u => prof.reduce((x, f) => x + f(u), 0) + (n - 1) * gp;
    let M = 0;
    for (let i = 0; i <= N; i++) M = Math.max(M, tall(i / N));
    const edgesAt = u => { const T = tall(u), z = Math.pow(M / T, STACK_FILL); let y = (M - T * z) * STACK_TOP; return prof.map(f => { const t = y, h = f(u) * z; y += h + gp * z; return [t / M, (t + h) / M]; }); };
    const cols = [];
    for (let i = 0; i <= N; i++) cols.push(edgesAt(i / N));
    bands = rows.map((r, j) => table(u => cols[Math.round(u * N)][j], STACK_W));
  } else {
    const out = table(u => textWarpEdges(kind, amt, u));
    bands = rows.map((r, j) => { const f0 = j * (1 + gap) / total, f1 = f0 + 1 / total; return { across: out.across, mean: out.mean / total, edge: u => { const [t, b] = out.edge(u); return [t + (b - t) * f0, t + (b - t) * f1]; } }; });
  }
  const size = clamp(Math.floor(H * bands.reduce((a, q, j) => a + q.mean / rows[j].em, 0) / n * 1000) / 1000, 0.02, 400);
  l.size = size;                        // (worked out, not set: about the letters' mean height)
  const glyphs = [];
  let gi = 0;
  rows.forEach((r, j) => {
    const { edge, across } = bands[j];
    const rem = r.em, band = u => { const [top, bot] = edge(u); return { h: (bot - top) * H, base: (bot - (bot - top) * r.desc / rem) * H, mid: (top + bot) / 2 * H }; };
    // A letter is cut across its own ink, from where it starts to where it ends, not across the room the spacing
    // leaves it: with tight letter spacing a letter is wider than its room, and strips cut from the room alone miss
    // its right side. The line runs across the box from the first letter's ink to the last one's.
    textSetFont(g, l, TS); g.letterSpacing = '0px'; g.textBaseline = 'alphabetic';
    const inks = r.gs.map(q => { if (!q.ch.trim()) return null; const m = g.measureText(q.ch), t0 = q.c - q.hw; return [t0 - m.actualBoundingBoxLeft / TS, t0 + Math.max(m.actualBoundingBoxRight, 1) / TS]; });
    textSetFont(g, l, TS);
    const ink = inks.filter(Boolean), lo = Math.min(...ink.map(v => v[0])), hi = Math.max(lo + 1e-6, ...ink.map(v => v[1])), at01 = t => across((t - lo) / (hi - lo));      // (not the room after the last letter: the big end reaches the box's edge)
    r.gs.forEach((q, qi) => {
      if (!inks[qi]) return;
      const [i0, i1] = inks[qi], t0 = q.c - q.hw, K = clamp(Math.ceil((i1 - i0) / (hi - lo) * 120), 3, q.vo === undefined ? 24 : 120), mid = band(at01(q.c));
      gi++;
      for (let k = 0; k < K; k++) {
        const ta = i0 + (i1 - i0) * k / K, tb = i0 + (i1 - i0) * (k + 1) / K, tm = (ta + tb) / 2;
        const ua = at01(ta), ub = at01(tb), x0 = W * ua, x1 = W * ub, at = band(at01(tm));
        const sx = (x1 - x0) / ((tb - ta) * size);
        glyphs.push({ ch: q.ch, x: (x0 + x1) / 2, y: at.base, a: 0, hw: (tm - t0) * size, sx, sy: at.h / (rem * size), sh: (band(ub).mid - band(ua).mid) / Math.max(x1 - x0, 1e-9) * sx,
          cw: (tb - ta) / 2 * size, gi, gx: W * at01(q.c), gy: mid.base - mid.h * (r.asc - r.desc) / rem / 2, ...textDirOf(q, j) });
      }
    });
  });
  if (stack) warpFitInk(l, glyphs, W, H);
  return { key, lines: [], glyphs, w: W, h: H, lh: size * l.leading, top: 0, pad: 0, over: false };
}
// The bands fill the box, but letters do not fill their bands to the last pixel (a U's round bottom, a giant's corner
// that the next line's slant cuts away): the warped text is drawn once, small, its ink's top and bottom read off, and
// the strips stretched up and down so the ink meets the box's top and bottom edges.
const warpFitPic = document.createElement('canvas'), warpFitPg = warpFitPic.getContext('2d', { willReadFrequently: true });
function warpFitInk(l, gl, W, H) {
  if (!gl.length || !(W > 0) || !(H > 0)) return;
  const s = 320 / Math.max(W, H), pad = 8, cw = Math.ceil(W * s) + pad * 2, ch = Math.ceil(H * s) + pad * 2;
  const c = warpFitPg;
  if (warpFitPic.width !== cw || warpFitPic.height !== ch) { warpFitPic.width = cw; warpFitPic.height = ch; } else { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cw, ch); }
  c.setTransform(s / TS, 0, 0, s / TS, pad, pad);
  const st = { B: c.getTransform(), half: 0 }, ink = (t, x, y) => { c.fillStyle = '#000'; c.fillText(t, x, y); };
  for (let i = 0; i < gl.length;) {
    let j = i + 1;
    while (j < gl.length && gl[j].gi === gl[i].gi) j++;
    if (gl[i].cw) textWarpRun(c, l, ink, gl, i, j, st);
    i = j;
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  const d = c.getImageData(0, 0, cw, ch).data, row = y => { for (let i = y * cw * 4 + 3, e = i + cw * 4; i < e; i += 4) if (d[i] > 96) return true; return false; };
  let y0 = 0, y1 = ch - 1;
  while (y0 < ch && !row(y0)) y0++;
  while (y1 > y0 && !row(y1)) y1--;
  if (y1 <= y0) return;
  const top = (y0 - pad) / s, bot = (y1 + 1 - pad) / s, b = clamp(H / Math.max(bot - top, 1e-6), 0.8, 1.3), a = -top * b;
  for (const q of gl) { q.y = a + b * q.y; q.sy *= b; q.sh *= b; if (q.gy != null) q.gy = a + b * q.gy; }
}
// the layer as one of its lines draws it: in that line's weight (Block's weight by emphasis)
const textLineFont = (l, wt) => (wt ? Object.assign(Object.create(l), { weight: wt, style: undefined }) : l);
const textSeg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const TEXT_ASC = 0.72;                  // about a capital's height, in em: how far "centre" and "below" drop the letters
// Circle, Arch, Bow: each line of the text along a curve inscribed in the box, one glyph at a time.
//   circle  the largest circle that fits, the text centred on its top, running clockwise
//   arch    an arc from the box's left edge over to its right (a half circle at most), its top on the box's top
//   bow     the same arc hanging down, its lowest point on the box's bottom
// A point of the curve is at(u, d): u along it (0..1), d below it (towards the centre for circle and arch, away for bow).
// Widths are measured once at size 1 (they grow in proportion), so the size that fills the curve is worked out directly.
function textCurveLayout(l, shape, key) {
  const g = textMeasure, W = l.bw, H = l.bh;
  textSetFont(g, l, TS);
  const dirs = textRowDirs(l), rows = String(l.text || '').split('\n').filter(t => t.trim()).map(t => textGlyphRun(l, t, dirs(t)));
  let R, sweep, sgn, at;
  if (shape === 'circle') {
    R = Math.min(W, H) / 2; sweep = Math.PI * 2; sgn = 1;
    at = (u, d) => { const r = Math.max(R - d, 0.01), f = -Math.PI + sweep * u; return { x: W / 2 + r * Math.sin(f), y: H / 2 - r * Math.cos(f), a: f }; };
    const gap = g.measureText('n').width / TS;      // (so the last letter does not touch the first)
    for (const r of rows) r.T += gap;
  } else {
    const h = Math.max(Math.min(H, W / 2), 0.02), half = Math.atan2(W / 2, (W * W / 4 - h * h) / (2 * h));
    R = (W * W / 4 + h * h) / (2 * h); sweep = half * 2;
    if (shape === 'arch') { sgn = 1; at = (u, d) => { const r = Math.max(R - d, 0.01), f = -half + sweep * u; return { x: W / 2 + r * Math.sin(f), y: R - r * Math.cos(f), a: f }; }; }
    else { sgn = -1; at = (u, d) => { const r = R + d, f = -half + sweep * u; return { x: W / 2 + r * Math.sin(f), y: H - R + r * Math.cos(f), a: -f }; }; }
  }
  const L0 = sweep * R, lead = l.leading + (l.lineGap || 0), drop = { above: 0, center: TEXT_ASC / 2, below: TEXT_ASC }[l.pathPos] || 0;
  // line j sits (drop + j * lead) sizes below the curve, where the curve is sweep * that much shorter (longer for a bow)
  let size = Infinity;
  rows.forEach((r, j) => { const den = r.T + sgn * sweep * (drop + j * lead); if (r.T > 0 && den > 1e-6) size = Math.min(size, L0 / den); });
  size = Number.isFinite(size) ? clamp(Math.floor(size * 1000) / 1000, 0.02, 400) : l.size;
  l.size = size;                        // (the size is worked out, not set: everything that reads l.size sees the fitted one)
  const glyphs = [], al = textAlign(l);
  rows.forEach((r, j) => {
    const d = (drop + j * lead) * size, len = Math.max(sweep * (R - sgn * d), 1e-6), used = r.T * size;
    const spread = al.startsWith('justify') && used > 0 ? len / used : 1;      // (justified: a shorter line is spread over its whole curve)
    const a0 = spread !== 1 ? 0 : (len - used) * (al === 'right' ? 1 : al === 'left' && shape !== 'circle' ? 0 : 0.5);
    for (const q of r.gs) {
      const on = t => at(clamp((a0 + q.c * size * spread + t) / len, 0, 1), d), p = on(0), o = { ch: q.ch, x: p.x, y: p.y, a: p.a, hw: q.hw * size, ...textDirOf(q, j) };
      if (r.vis) glyphs.push(...textDirBend(l, o, on)); else glyphs.push(o);
    }
  });
  return { key, lines: [], glyphs, w: W, h: H, lh: size * lead, top: 0, pad: size * 1.3, over: false };
}
// the glyphs of one line of text at size 1: each with its centre along the line (c) and half its width (hw); T, the line's length
// (dir: { rtl } when the layer reads right to left or both ways, textRowDirs: app-text-rtl.js)
function textGlyphRun(l, t, dir) {
  if (dir) return textDirRun(l, t, dir.rtl);
  const g = textMeasure, gs = [];
  textSetFont(g, l, TS);
  let pre = '', x0 = 0;
  for (const ch of textSeg ? Array.from(textSeg.segment(t), q => q.segment) : Array.from(t)) {
    pre += ch;
    const x1 = g.measureText(pre).width / TS;
    gs.push({ ch, c: (x0 + x1) / 2, hw: (x1 - x0) / 2 });
    x0 = x1;
  }
  return { gs, T: x0 };
}
// Wave and Spiral: the text along a path given as points, each glyph at its distance along it.
//   wave    a sine from the box's left edge to its right, as tall as the box, l.waves of them (1 when not set)
//   spiral  from the top of the largest circle in the box inwards, clockwise, l.turns times round (3 when not set);
//           the letters shrink with the radius, so the text gets smaller towards the middle
// The size is the one at which the text is as long as the path. More lines sit under the first (a wave), or follow it
// along the same path (a spiral is one line).
function textPathLayout(l, shape, key) {
  const W = l.bw, H = l.bh, lead = l.leading + (l.lineGap || 0), drop = { above: 0, center: TEXT_ASC / 2, below: TEXT_ASC }[l.pathPos] || 0;
  const texts = String(l.text || '').split('\n').filter(t => t.trim());
  const dirs = textRowDirs(l), rows = (shape === 'spiral' ? [texts.join(' ')] : texts).filter(Boolean).map(t => textGlyphRun(l, t, dirs(t)));
  // a spiral that reads right to left starts at the outside too: it is the mirror of the other, its letters set from right to left
  const back = shape === 'spiral' && !!dirs(texts[0] || '')?.rtl;
  const pts = [], N = 400;
  if (shape === 'wave') {
    const waves = clamp(l.waves || 1, 0.25, 12);
    for (let i = 0; i <= N; i++) { const u = i / N; pts.push({ x: W * u, y: H / 2 - H / 2 * Math.sin(Math.PI * 2 * waves * u), k: 1 }); }
  } else {
    const R = Math.min(W, H) / 2, turns = clamp(l.turns || 3, 1, 12), end = 0.18, M = Math.ceil(N * turns / 2);
    for (let i = 0; i <= M; i++) { const u = i / M, r = R * (1 - (1 - end) * u), f = Math.PI * 2 * turns * u; pts.push({ x: W / 2 + (back ? -1 : 1) * r * Math.sin(f), y: H / 2 - r * Math.cos(f), k: r / R }); }
  }
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const L = acc[acc.length - 1];
  let seg = 0;
  const at = d => {                     // the path's point, direction and letter scale at distance d along it (d only ever grows, or starts again at 0)
    if (d < acc[seg]) seg = 0;
    while (seg < pts.length - 2 && acc[seg + 1] < d) seg++;
    const p = pts[seg], q = pts[seg + 1], t = clamp((d - acc[seg]) / Math.max(acc[seg + 1] - acc[seg], 1e-9), 0, 1);
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, a: back ? Math.atan2(p.y - q.y, p.x - q.x) : Math.atan2(q.y - p.y, q.x - p.x), k: p.k + (q.k - p.k) * t };
  };
  // where a line's glyphs land at one size: each takes its width times the letter scale where it starts
  const walk = (r, size, from) => { let d = from; const out = []; for (const q of r.vis ? (back ? r.vis.slice().reverse() : r.vis) : r.gs) { const k = at(d).k, adv = q.hw * 2 * size * k; out.push({ q, d: d + adv / 2, k }); d += adv; } return { out, end: d }; };
  const longest = rows.reduce((a, b) => (b.T > a.T ? b : a), { T: 0, gs: [] });
  let size = l.size;
  if (longest.T > 0) {
    let lo = 0.02, hi = Math.max(L / longest.T * 6, 0.05);
    for (let i = 0; i < 26; i++) { const mid = (lo + hi) / 2; if (walk(longest, mid, 0).end <= L) lo = mid; else hi = mid; }
    size = clamp(Math.floor(lo * 1000) / 1000, 0.02, 400);
  }
  l.size = size;
  const glyphs = [], al = back ? { left: 'right', right: 'left' }[textAlign(l)] || textAlign(l) : textAlign(l);
  rows.forEach((r, j) => {
    const free = Math.max(L - walk(r, size, 0).end, 0), row = glyphs.length, from = free * (al === 'right' ? 1 : al === 'center' ? 0.5 : 0);
    for (const { q, d, k } of walk(r, size, from).out) {
      const down = (drop + j * lead) * size * k, on = t => { const p = at(Math.min(d + (back ? -t : t), L)); return { x: p.x - Math.sin(p.a) * down, y: p.y + Math.cos(p.a) * down, a: p.a }; };
      const o = { ch: q.ch, ...on(0), hw: q.hw * size, k: k === 1 ? 0 : k };
      if (r.vis) glyphs.push(...textDirBend(l, { ...o, n: q.n, ...textDirOf(q, j) }, on)); else glyphs.push(o);
    }
    if (r.vis) glyphs.push(...glyphs.splice(row).sort((a, b) => a.n - b.n));      // (kept in the order of the text)
  });
  return { key, lines: [], glyphs, w: W, h: H, lh: size * lead, top: 0, pad: size * 1.3, over: false };
}
// Mixed fonts: every letter in a font of its own, dealt by chance from the layer's font and the fonts in l.mix (family
// names, as l.family: a built-in list or 'sys:<Family>'), never the same font twice running, the same way every time for
// one mixSeed. The letters share one baseline. Lines become glyphs, each as wide as its own font makes it: a line
// keeps its place by its alignment, and a Block line is scaled so it still fills its width. A letter on a curve keeps
// its middle; a warped letter is squeezed into the room its strips were cut for.
const TEXT_MIX_DEF = ['Georgia, serif', 'Impact, "Arial Narrow", sans-serif', '"Courier New", monospace', '"Times New Roman", Times, serif'];
// n fonts for the mix, by chance from every installed font (none listed, as with the watcher off: the built-in ones), none of `not`
function textMixPick(n, not = []) {
  const sys = typeof sysFonts === 'object' ? sysFonts.names.map(f => 'sys:' + f) : [];
  const pool = (sys.length ? sys : [...TEXT_MIX_DEF, ...TEXT_FONTS.map(f => f[0]).filter(f => f !== 'own')]).filter(f => !not.includes(f));
  if (sys.length) for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, n);
}
const textMixOn = l => Array.isArray(l.mix) && l.mix.length > 0;
// the layer as one glyph draws it: in the glyph's font (mixed fonts) and weight (Block's emphasis)
const textGlyphFont = (l, q) => (q.fam && q.fam !== l.family ? Object.assign(Object.create(l), { family: q.fam, style: undefined, weight: q.wt || l.weight }) : textLineFont(l, q.wt));
function textMix(l, lay) {
  const g = textMeasure, fams = [l.family, ...l.mix.filter(f => f !== l.family)];
  let seed = ((l.mixSeed | 0) + 1) * 2654435761 >>> 0, last = -1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const deal = () => { let i = Math.floor(rnd() * fams.length); if (i === last && fams.length > 1) i = (i + 1 + Math.floor(rnd() * (fams.length - 1))) % fams.length; last = i; return fams[i]; };
  const wide = (ch, fam, wt, size) => { textSetFont(g, textGlyphFont(l, { fam, wt }), size * TS); return g.measureText(ch).width / TS; };
  // from the top of a line's letters down to their baseline, in the layer's own font
  const ascOf = (size, wt) => { textSetFont(g, textLineFont(l, wt), size * TS); g.textBaseline = 'alphabetic'; const m = g.measureText('H'); return (m.fontBoundingBoxAscent || m.emHeightAscent || size * TS * 0.8) / TS; };
  const split = t => (textSeg ? Array.from(textSeg.segment(t), q => q.segment) : Array.from(t));
  if (lay.glyphs) {
    let gi = null, fam = l.family, fx = 1;
    const glyphs = lay.glyphs.map(q => {
      if (!q.ch.trim()) return q;
      const size = q.size || l.size;
      if (q.cw) {                       // a strip of a warped letter: one font for all the strips of the letter
        if (q.gi !== gi) { gi = q.gi; fam = deal(); fx = wide(q.ch, l.family, q.wt, size) / Math.max(wide(q.ch, fam, q.wt, size), 1e-6); }
        return { ...q, fam, fx };
      }
      const f = deal(), o = { ...q, fam: f, hw: wide(q.ch, f, q.wt, size) / 2 };
      if (q.mid) { o.mid = false; o.y = q.y + (ascOf(size, q.wt) - size / 2) * (q.k || 1); }
      return o;
    });
    return { ...lay, glyphs };
  }
  const glyphs = [], block = textDyn(l) === 'block', bi = textBidiOn(l);
  const lines = lay.lines.map((ln, li) => {
    const al = textSide(l.align, ln.rtl), dirs = bi && textDirRun(textLineFont(l, ln.wt), ln.t, ln.rtl);
    const size = ln.size || l.size, lh = ln.lh || lay.lh, gap = (l.wordGap || 0) * size + (ln.ws || 0), row = [];
    let W = 0;
    for (const ch of dirs ? dirs.gs.map(q => q.ch) : split(ln.t)) {
      const sp = !ch.trim(), fam = sp ? l.family : deal(), w = wide(ch, fam, ln.wt, size) + (ch === ' ' ? gap : 0);
      row.push({ ch, fam, w, sp, at: W });
      W += w;
    }
    if (dirs) { W = 0; for (const v of dirs.vis) { row[v.n].at = W; W += row[v.n].w; Object.assign(row[v.n], textDirOf(v, li)); } }      // (dealt in the order of the text, set in the order they stand)
    const slot = ln.w, k = block && W > 0 ? slot / W : 1, x0 = ln.x + (ln.hl || 0) + (block ? 0 : al === 'center' || al === 'justify-center' ? (slot - W) / 2 : al === 'right' || al === 'justify-right' ? slot - W : 0);
    const stretch = block && ln.sx, base = lay.top + ln.y + (lh - size * (stretch ? 1 : k)) / 2 + ascOf(size, ln.wt) * (stretch ? 1 : k);
    for (const q of row) if (!q.sp || dirs) glyphs.push({ ...textDirOf(q, li), ch: q.ch, x: x0 + (q.at + q.w / 2) * k, y: base, a: 0, hw: q.w / 2, size, wt: ln.wt, fam: q.fam, ...(k === 1 ? {} : stretch ? { sx: k } : { k }) });
    return { ...ln, x: x0, w: W * k, vw: W * k, hl: 0, ws: 0 };
  });
  return { ...lay, lines, glyphs };
}
/* ----- part of a text: letters with settings of their own ----- */
// l.spans: runs of the text (a..b, places in l.text) that have their own font, style, weight, italic, size (sizeK: times
// the layer's), colour, letter spacing, baseline shift, super / subscript, underline, strikethrough, width and height.
// What a run does not set it takes from the layer. Set by selecting letters while typing and changing a setting (the
// options bar, Properties, the Text window: they write through textPart); with nothing selected a setting goes to the
// layer and is taken off every run, as Photoshop does. Runs follow typing (textSpansEdit). A line with a run is laid as
// pieces, each in its own settings, on the line's baseline; the lines are broken as the layer's own font breaks them.
const SPAN_KEYS = ['family', 'style', 'weight', 'italic', 'size', 'color', 'tracking', 'shift', 'script', 'under', 'strike', 'hs', 'vs'];
const SPAN_SET = new Set(SPAN_KEYS), SPAN_OFF = { style: '', italic: false, tracking: 0, shift: 0, script: '', under: false, strike: false, hs: 1, vs: 1 };
const textSpansOn = l => Array.isArray(l.spans) && l.spans.length > 0;
let textRunL = null;                    // (while textPaint draws a piece with settings of its own: the layer as that piece has it)
const textInk = l => (textRunL || l).color || '#111111';
// spans as they may be kept: in order, not overlapping, inside the text, each with at least one setting
function textSpansClean(spans, len) {
  if (!Array.isArray(spans)) return [];
  const out = [];
  for (const s of spans.filter(s => s && Number.isFinite(+s.a) && Number.isFinite(+s.b)).map(s => ({ ...s, a: Math.max(0, Math.round(+s.a)), b: Math.min(len, Math.round(+s.b)) })).sort((p, q) => p.a - q.a)) {
    const o = { a: Math.max(s.a, out.length ? out[out.length - 1].b : 0), b: s.b };
    if (typeof s.family === 'string' && s.family) o.family = s.family.slice(0, 120);
    if (typeof s.style === 'string') o.style = s.style.slice(0, 60);
    if (Number.isFinite(+s.weight) && s.weight != null) o.weight = clamp(Math.round(+s.weight / 100) * 100, 100, 900);
    if (typeof s.italic === 'boolean') o.italic = s.italic;
    if (Number.isFinite(+s.sizeK) && +s.sizeK > 0 && +s.sizeK !== 1) o.sizeK = clamp(+s.sizeK, 0.02, 50);
    if (typeof s.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(s.color)) o.color = s.color;
    if (Number.isFinite(+s.tracking) && s.tracking != null) o.tracking = clamp(+s.tracking, -0.5, 4);
    if (Number.isFinite(+s.shift) && s.shift != null) o.shift = clamp(+s.shift, -2000, 2000);
    if (s.script === 'super' || s.script === 'sub' || s.script === '') o.script = s.script;
    for (const k of ['under', 'strike']) if (typeof s[k] === 'boolean') o[k] = s[k];
    for (const k of ['hs', 'vs']) if (Number.isFinite(+s[k]) && +s[k] > 0) o[k] = clamp(+s[k], 0.05, 10);
    if (o.b <= o.a || Object.keys(o).length < 3) continue;
    const p = out[out.length - 1], same = p && p.b === o.a && JSON.stringify({ ...p, a: 0, b: 0 }) === JSON.stringify({ ...o, a: 0, b: 0 });
    if (same) p.b = o.b; else out.push(o);
  }
  return out;
}
const textSpanAt = (l, i) => (textSpansOn(l) ? l.spans.find(s => i >= s.a && i < s.b) || null : null);
function textSpansSet(l, spans) { const out = textSpansClean(spans, String(l.text || '').length); if (out.length) l.spans = out; else delete l.spans; textSpansFold(l); }
// one run over the whole text is the layer's own settings: given to the layer (its size times the run's)
function textSpansFold(l) {
  const s = textSpansOn(l) && l.spans.length === 1 && l.spans[0], len = String(l.text || '').length;
  if (!s || s.a > 0 || s.b < len || !len) return;
  const { a, b, sizeK, ...own } = s;
  Object.assign(l, own);
  for (const k in SPAN_OFF) if (k in own && own[k] === SPAN_OFF[k] && k !== 'italic' && k !== 'tracking') delete l[k];
  if (sizeK && !textDyn(l)) l.size = Math.round(l.size * sizeK * 1000) / 1000;
  delete l.spans;
}
// one setting on the letters a..b (v undefined: back to the layer's)
function textSpanPut(l, a, b, k, v) {
  const cut = [];
  for (const s of l.spans || []) {      // (cut at a and b, so every run is wholly inside or outside)
    for (const [x, y] of [[s.a, Math.min(s.b, a)], [Math.max(s.a, a), Math.min(s.b, b)], [Math.max(s.a, b), s.b]]) if (y > x) cut.push({ ...s, a: x, b: y });
  }
  let at = a;
  const fill = to => { if (to > at) cut.push({ a: at, b: to }); };
  for (const s of cut.filter(s => s.a >= a && s.b <= b).sort((p, q) => p.a - q.a)) { fill(s.a); at = s.b; }
  fill(b);
  for (const s of cut) if (s.a >= a && s.b <= b) { if (v === undefined) delete s[k]; else s[k] = v; }
  textSpansSet(l, cut);
}
// a setting given to the whole layer: no run keeps its own
function textSpanStrip(l, k) { if (textSpansOn(l)) textSpansSet(l, l.spans.map(s => { const o = { ...s }; delete o[k === 'size' ? 'sizeK' : k]; return o; })); }
// the text was `was` and is now `now` (typed, deleted, pasted): the runs keep their letters; what is typed at a run's end joins it
function textSpansEdit(l, was, now) {
  if (!textSpansOn(l) || was === now) return;
  let p = 0;
  const n = Math.min(was.length, now.length);
  while (p < n && was[p] === now[p]) p++;
  let e = 0;
  while (e < n - p && was[was.length - 1 - e] === now[now.length - 1 - e]) e++;
  const del = was.length - p - e, d = now.length - was.length;
  textSpansSet(l, l.spans.map(s => ({ ...s, a: s.a <= p ? s.a : s.a >= p + del ? s.a + d : p, b: s.b < p ? s.b : s.b >= p + del ? s.b + d : p })));
}
// the letters selected in the text being typed in: [a, b], or null (none, or not this layer)
function textSel(l, whole) {
  if (!textEd || textEd.l !== l) return null;
  const ta = textEd.ta, a = Math.min(ta.selectionStart, ta.selectionEnd), b = Math.max(ta.selectionStart, ta.selectionEnd);
  return b > a && (whole || !(a === 0 && b >= String(l.text || '').length)) ? [a, b] : null;      // (all of it: the layer's own settings)
}
// The layer as the controls see it. Letters selected: a letter setting reads as the first selected letter has it and
// is written to the selected letters only. None selected: written to the layer and taken off every run. Everything
// else goes straight to the layer (_whole: the layer itself).
function textPart(l) {
  if (!l || l.kind !== 'text' || l._whole) return l;
  const sel = textSel(l);
  if (!sel && !textSpansOn(l)) return l;
  return new Proxy(l, {
    get(t, k) {
      if (k === '_whole') return t;
      if (sel && SPAN_SET.has(k)) { const s = textSpanAt(t, sel[0]); if (s) { if (k === 'size') return t.size * (s.sizeK || 1); if (k in s) return s[k]; } }
      return t[k];
    },
    set(t, k, v) {
      if (!SPAN_SET.has(k)) t[k] = v;
      else if (sel) textSpanPut(t, sel[0], sel[1], k === 'size' ? 'sizeK' : k, k === 'size' ? v / t.size : v);
      else { t[k] = v; textSpanStrip(t, k); }
      return true;
    },
    deleteProperty(t, k) {
      if (!SPAN_SET.has(k)) delete t[k];
      else if (sel) textSpanPut(t, sel[0], sel[1], k, t[k] === undefined || t[k] === SPAN_OFF[k] || !(k in SPAN_OFF) ? undefined : SPAN_OFF[k]);
      else { delete t[k]; textSpanStrip(t, k); }
      return true;
    },
  });
}
// The layout with the runs in it. Lines become pieces (a glyph each, its text a run of letters with the same settings,
// so kerning and joins stay inside a piece); letters already laid one by one (a curve, mixed fonts, scatter) take
// their run's settings each. Warped letters (strips) are left as they are.
function textSpanLay(l, lay) {
  const src = String(l.text || ''), g = textMeasure, spans = (l.spans || []).filter(s => s.a < src.length), bi = textBidiOn(l), Ls = new Map();
  const LOf = s => { let L = Ls.get(s); if (!L) { const { a, b, sizeK, ...ov } = s; L = Object.assign(Object.create(l), ov, { _k: sizeK || 1, _id: Ls.size + 1 }); Ls.set(s, L); } return L; };
  const same = (a, b) => a === b || a.toLowerCase() === b.toLowerCase(), split = t => (textSeg ? Array.from(textSeg.segment(t), q => q.segment) : Array.from(t));
  let p = 0;
  // the place in the text of the next letter drawn (-1: a letter the text does not have, as a hyphen at a line's end)
  const idx = ch => { let j = p; while (j < src.length && !same(src[j], ch[0]) && /\s/.test(src[j])) j++; if (j < src.length && same(src[j], ch[0])) { p = j + ch.length; return j; } return -1; };
  const at = i => (i < 0 ? null : spans.find(s => i >= s.a && i < s.b) || null);
  const wide = (t, L, wt, size, ws, un) => { textSetFont(g, textGlyphFont(L, { wt }), size * TS); g.wordSpacing = (((l.wordGap || 0) * size + (ws || 0) / textHs(L)) * TS) + 'px'; if (un) g.letterSpacing = l.noliga ? '0.001px' : '0px'; return g.measureText(t).width / TS; };
  // one glyph in its run's settings, on the baseline its neighbours share
  const own = (q, s, size0) => {
    if (!s) return { ...q, ...(q.mid ? { mid: false, y: q.y + (baseOf(q, size0) - size0 / 2) * (q.k || 1) } : {}) };
    const L = LOf(s), size = size0 * L._k, o = { ...q, L, size };
    if ('family' in s) delete o.fam;
    if ('weight' in s || 'style' in s) delete o.wt;
    if (q.mid) { o.mid = false; o.y = q.y + (baseOf(q, size0) - size0 / 2) * (q.k || 1); }
    textSetFont(g, textGlyphFont(L, o), size * TS);
    if (q.un) g.letterSpacing = l.noliga ? '0.001px' : '0px';
    o.hw = g.measureText(q.ch).width / TS / 2;
    return o;
  };
  const baseOf = (q, size0) => { textSetFont(g, textLineFont(l, q.wt), size0 * TS); return textBaseOff(g) / TS; };
  if (lay.glyphs) {
    let strip = null, whole = false;
    const glyphs = lay.glyphs.flatMap(q => {
      if (q.cw && strip === q.gi + '|' + q.ch) return whole ? [] : q;      // (whole: the rest of joined letters that were bent, put down straight)
      if (q.cw) {
        strip = q.gi + '|' + q.ch;
        const i0 = idx(q.ch);
        whole = !!q.straight && i0 >= 0 && spans.some(s => s.a < i0 + q.ch.length && s.b > i0);      // (letters with settings of their own are not bent)
        if (!whole) return q;
        p = i0; q = q.straight;
      } else strip = null;
      if (!q.ch.trim()) return q;
      const i0 = idx(q.ch), size0 = q.size || l.size;
      // joined letters in one piece, with several settings in it (app-text-rtl.js): a piece for each
      const parts = bi && i0 >= 0 && q.ch.length > 1 && textDirSplit(q, i0, at, (t, s) => { const L = s ? LOf(s) : l; return wide(t, L, s && ('weight' in s || 'style' in s) ? undefined : q.wt, size0 * (s ? L._k : 1), 0, true); });
      if (parts) return parts.map(r => ({ ...own({ ...q, z: r.z, ch: r.t, x: r.x, y: r.y, hw: r.w / 2, vo: r.vo }, r.s, size0) }));
      const s = at(i0);
      return s ? own(q, s, size0) : q;
    });
    return { ...lay, glyphs };
  }
  const glyphs = [], block = textDyn(l) === 'block', each = textJit(l);
  const rows = lay.lines.map(ln => {
    const size = ln.size || l.size, runs = bi ? textDirPieces(l, ln, at, idx, each) : [];
    if (!bi) for (const ch of split(ln.t)) {
      const i = idx(ch), s = i < 0 && runs.length ? runs[runs.length - 1].s : at(i), r = runs[runs.length - 1];
      if (r && r.s === s && !each) r.t += ch; else runs.push({ s, t: ch });
    }
    let W = 0;
    for (const r of runs) {
      r.L = r.s ? LOf(r.s) : l; r.size = size * (r.s ? r.L._k : 1); r.wt = r.s && ('weight' in r.s || 'style' in r.s) ? undefined : ln.wt;
      r.w = wide(r.t, r.L, r.wt, r.size, ln.ws, r.un); r.at = W; W += r.w;
    }
    if (bi) { let x = 0; for (const r of runs.slice().sort((a, b) => a.vo - b.vo)) { r.at = x; x += r.w; } }      // (where each stands on the line)
    return { runs, W };
  });
  const point = !l.bw && !block, w = point ? Math.max(l.size * 0.3, ...rows.map(r => r.W)) : lay.w;      // (point text is as wide as its widest line)
  // a line is as tall as its largest letters ask (Photoshop's auto leading): the lines below move down, the box grows
  const tops = [];
  lay.lines.forEach((ln, li) => {
    const size = ln.size || l.size, r = rows[li];
    r.m = block || !r.runs.length ? 1 : Math.max(...r.runs.map(q => q.size)) / size;
    r.lh = (ln.lh || lay.lh) * r.m;
    tops.push(li ? tops[li - 1] + rows[li - 1].lh + (ln.y - lay.lines[li - 1].y - (lay.lines[li - 1].lh || lay.lh)) : ln.y);
  });
  const n = lay.lines.length, th0 = n ? lay.lines[n - 1].y + (lay.lines[n - 1].lh || lay.lh) : 0, th = n ? tops[n - 1] + rows[n - 1].lh : 0, boxed = !!(l.bw && l.bh);
  const h = boxed || block ? lay.h : Math.max(lay.h + th - th0, lay.lh * 0.2), top = (lay.top || 0) - (boxed && !block ? (th - th0) * (l.valign === 'middle' ? 0.5 : l.valign === 'bottom' ? 1 : 0) : 0);
  const lines = lay.lines.map((ln, li) => {
    const al = textSide(l.align, ln.rtl), size = ln.size || l.size, { runs, W, m } = rows[li], lh = block ? ln.lh || lay.lh : rows[li].lh, side = ln.ws ? 0 : al === 'center' || al === 'justify-center' ? 0.5 : al === 'right' || al === 'justify-right' ? 1 : 0;
    const was = bi || ln.vw == null ? ln.w : ln.vw, k = block && W > 0 ? ln.w / W : 1, stretch = block && ln.sx, kk = stretch ? 1 : k;
    const x0 = block ? ln.x + (ln.hl || 0) : point ? (w - W) * side - (ln.hl || 0) : ln.x + (was - W) * side;
    textSetFont(g, textLineFont(l, ln.wt), size * TS);
    const base = block ? lay.top + ln.y + (lh - size * kk) / 2 + textBaseOff(g) / TS * kk : top + tops[li] + (lh - size * m) / 2 + textBaseOff(g) / TS * m;
    for (const r of runs) if (r.t.trim() || bi) glyphs.push({ ...(bi ? textDirOf(r, li) : {}), ch: r.t, x: x0 + (r.at + r.w / 2) * k, y: base, a: 0, hw: r.w / 2, size: r.size, wt: r.wt, run: true, ws: ln.ws || 0, ...(r.s ? { L: r.L } : {}), ...(k === 1 ? {} : stretch ? { sx: k } : { k }) });
    return block ? { ...ln, x: x0, w: W * k, vw: W * k, hl: 0, ws: 0 } : { ...ln, x: x0, w: W, vw: W, y: tops[li], lh };
  });
  const tall = block ? Math.max(0, ...rows.flatMap((r, li) => r.runs.map(q => q.size - (lay.lines[li].size || l.size)))) : 0;      // (Block: larger letters reach above their line)
  return { ...lay, lines, glyphs, w, h, top, pad: (lay.pad || 0) + tall };
}
// Scatter: every letter turned, moved off its line and resized by chance (jitRot degrees, jitShift em, jitSize 0..1),
// the same way every time for one jitSeed. Lines become glyphs first, each drawn about its own middle.
const textJit = l => !!(l.jitRot || l.jitShift || l.jitSize);
function textJitter(l, lay) {
  let glyphs = lay.glyphs;
  if (!glyphs) {
    const g = textMeasure;
    glyphs = [];
    for (const ln of lay.lines) {
      const size = ln.size || l.size, lh = ln.lh || lay.lh, sx = ln.sx || 1;
      textSetFont(g, textLineFont(l, ln.wt), size * TS);
      g.wordSpacing = (((l.wordGap || 0) * size + (ln.ws || 0) / textHs(l)) * TS) + 'px';
      let pre = '', x0 = 0;
      for (const ch of textSeg ? Array.from(textSeg.segment(ln.t), q => q.segment) : Array.from(ln.t)) {
        pre += ch;
        const x1 = g.measureText(pre).width / TS;
        if (ch.trim()) glyphs.push({ ch, x: ln.x + (x0 + x1) / 2 * sx, y: lay.top + ln.y + lh / 2, a: 0, hw: (x1 - x0) / 2, mid: true, size, wt: ln.wt, sx: sx === 1 ? 0 : sx });
        x0 = x1;
      }
    }
  } else glyphs = glyphs.map(q => ({ ...q }));
  let seed = ((l.jitSeed | 0) + 1) * 2654435761 >>> 0;
  const rnd = () => { seed = seed + 0x6D2B79F5 >>> 0; let t = seed; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296 * 2 - 1; };
  let gi = 0, r3 = null;
  for (const q of glyphs) {
    if (!q.cw || q.gi !== gi) { gi = q.gi; r3 = [rnd(), rnd(), rnd()]; }      // (a warped letter's strips move as one)
    const size = (q.size || l.size) * (q.k || 1), turn = r3[0] * (l.jitRot || 0) * Math.PI / 180, off = r3[1] * (l.jitShift || 0) * size, grow = 1 + r3[2] * clamp(l.jitSize || 0, 0, 0.95);
    if (q.cw) {                         // turned and resized about its letter's middle
      const dx = (q.x - q.gx) * grow, dy = (q.y - q.gy) * grow, co = Math.cos(turn), si = Math.sin(turn);
      q.x = q.gx + dx * co - dy * si; q.y = q.gy + dx * si + dy * co;
    }
    q.x += Math.sin(q.a) * off; q.y -= Math.cos(q.a) * off;      // (off its line: along the letter's own up and down)
    q.a += turn; q.k = (q.k || 1) * grow;
  }
  return { ...lay, glyphs, pad: (lay.pad || 0) + l.size * (0.6 + (l.jitShift || 0) + (l.jitSize || 0)) };
}
// Echo: the text again behind itself, echoN times, each copy echoX / echoY further off and echoFade as opaque as the
// one before (the furthest is drawn first). paint(outlined) draws one copy.
const echoReach = l => { const n = clamp(l.echoN | 0, 0, 40); return [n * Math.abs(l.echoX || 0), n * Math.abs(l.echoY || 0)]; };      // how far the last copy lies from the text, across and down
function textEcho(c, l, paint) {
  const n = clamp(l.echoN | 0, 0, 40);
  if (!n) return;
  const fade = l.echoFade == null ? 0.75 : clamp(l.echoFade, 0, 1), alpha = c.globalAlpha;
  for (let i = n; i >= 1; i--) {
    c.save();
    c.translate(i * (l.echoX || 0), i * (l.echoY || 0));
    c.globalAlpha = alpha * Math.pow(fade, i);
    paint(!!l.echoLine);
    c.restore();
  }
}
// The layout of a text layer: its box (w, h), its lines, each with where it starts (x, y in the box) and the extra word
// space that justifies it (ws), or for a curve its glyphs. over: lines were left out below the box. pad: how far ink may
// reach outside the box (letters above a curve).
function textLayout(l) {
  if (l._whole) l = l._whole;           // (the controls' view of it, textPart: the layer itself)
  if (l.spans && l.spans.length === 1) textSpansFold(l);
  if (l.family === 'own') ensureOwnFont();
  const dyn = textDyn(l);
  const key = [textShown(l), l.hs || 1, l.vs || 1, l.shift || 0, l.script || '', l.caps || '', !!l.nokern, !!l.noliga, l.ot ? l.ot.join() : '', !!l.under, !!l.strike, !!l.fauxB, l.family, l.style || '', dyn ? 'dyn' : l.size, l.weight, l.italic, l.tracking, l.leading, l.align, l.dir || '', ownToken, fontToken(), l.bw || 0, l.bh || 0, dyn || '',
    l.waves || 0, l.turns || 0, l.warp || '', l.warpAmt == null ? '' : l.warpAmt, l.warpSeed || 0, l.blockFill || '', !!l.emph, l.bend || '', l.bendAmt == null ? '' : l.bendAmt, l.jitRot || 0, l.jitShift || 0, l.jitSize || 0, l.jitSeed || 0, !!l.repeat, textMixOn(l) ? l.mix.join(';') + '#' + (l.mixSeed || 0) : '',
    textSpansOn(l) ? JSON.stringify(l.spans) : '', l.wordGap || 0, l.lineGap || 0, l.pathPos || '', l.indentL || 0, l.indentR || 0, l.indentFirst || 0, l.spaceBefore || 0, l.spaceAfter || 0, !!l.hyphenate, !!l.hang, l.valign || ''].join('|');
  let e = textCache.get(l);
  if (e && e.key === key) return e;
  const real = l;
  if (l.caps === 'all') l = Object.assign(Object.create(real), { text: textShown(real) });      // (laid out in capitals; what is worked out goes back to the layer)
  if (dyn === 'block') e = textBlockLayout(l, key);
  else if (dyn === 'stair') e = textStairLayout(l, key);
  else if (dyn === 'warp') e = textWarpLayout(l, key);
  else if (dyn === 'wave' || dyn === 'spiral') e = textPathLayout(l, dyn, key);
  else if (dyn && dyn !== 'fit') e = textCurveLayout(l, dyn, key);
  else {
    if (dyn) l.size = fitSize(l);       // (the size is worked out, not set: everything that reads l.size sees the fitted one)
    let src = l;
    if (l.repeat && l.bw && l.bh && !dyn && String(l.text || '').trim()) {      // a texture: the text over and over until the box is full
      const one = String(l.text).replace(/\s+/g, ' ').trim();
      for (let reps = 2; reps <= 1024; reps *= 2) {
        src = Object.assign(Object.create(l), { text: (one + ' ').repeat(reps).trim() });
        if (textLines(src, l.size).h >= l.bh + l.size * l.leading || one.length * reps > 40000) break;
      }
    }
    const { lines: all, lh, h: full, widest } = textLines(src, l.size);
    if (l.bw && !l.pv) { l.bh = Math.max(l.bh || 0, full); l.pv = 1; }      // (a box from before boxes had a height: nothing is hidden)
    const boxed = !!(l.bw && l.bh);
    let lines = all, th = full, over = false;
    if (boxed && !dyn) {                // lines that do not fit below the box's bottom edge are left out (the first always shows)
      lines = all.filter((ln, i) => !i || ln.y + lh <= l.bh + 1e-6);
      over = lines.length < all.length && src === l;
      th = lines[lines.length - 1].y + lh;
    }
    const w = l.bw || Math.max(l.size * 0.3, widest), h = boxed ? l.bh : th;
    const top = boxed ? (h - th) * (dyn ? 0.5 : l.valign === 'middle' ? 0.5 : l.valign === 'bottom' ? 1 : 0) : 0;      // (Block sits in the middle of its box)
    for (const ln of lines) {
      const al = textSide(l.align, ln.rtl), just = al.startsWith('justify'), lastAl = { justify: 'left', 'justify-center': 'center', 'justify-right': 'right' }[al];
      const avail = l.bw ? ln.avail : w, left = l.bw ? ln.left : 0;
      let mode = al;
      ln.ws = 0;
      if (just) {
        const gaps = (ln.t.match(/ /g) || []).length;
        if (l.bw && gaps && (!ln.last || al === 'justify-all') && ln.vw <= avail) { ln.ws = (avail - ln.vw) / gaps; mode = 'left'; }
        else mode = lastAl || 'left';
      }
      ln.x = left + (mode === 'center' ? (avail - ln.vw) / 2 : mode === 'right' ? avail - ln.vw : 0) - ln.hl;
    }
    e = { key, lines, w, h, lh, top, over, pad: 0 };
  }
  if (l !== real) { for (const k of ['size', 'bh', 'pv']) if (Object.prototype.hasOwnProperty.call(l, k)) real[k] = l[k]; l = real; }
  if (textMixOn(l)) e = textMix(l, e);
  if (textSpansOn(l) || (!e.glyphs && textBidiOn(l))) e = textSpanLay(l, e);
  if (textJit(l)) e = textJitter(l, e);
  const more = Math.abs(textUp(l, l.size)) + Math.max(0, textVs(l) - 1) * l.size;      // (letters moved off their line, or taller than it)
  if (more > 1e-6) e = { ...e, pad: (e.pad || 0) + more };
  textCache.set(l, e);
  return e;
}
// every piece of the text through how(text, x, y) on c, with the font set: fillText / strokeText. A piece is a line, or
// on a curve one glyph, drawn at its own place and angle.
/* ----- warped letters: drawn once, laid down in slices ----- */
// A warped letter (Warp, Stack) is a run of strips (textWarpLayout). Each strip says where the middle of its part of the
// letter goes and how that part is scaled and slanted there. Rather than drawing the whole letter once a strip through a
// clip (hundreds of text draws a layer, and the strips' straight tops step where the outline bends), the letter is drawn
// once into a picture and laid onto the canvas in slices a couple of screen pixels wide, each slice's place, height and
// slant read between the two strip middles on either side of it: the letter's edges follow the outline smoothly.
// how(t, x, y) draws with the context textPaint was given (callers close over it); while the letter is drawn into the
// picture, that context's fillText / strokeText are lent to the picture, with the colour and line it was given.
const warpPic = document.createElement('canvas'), warpPg = warpPic.getContext('2d');
let warpPage = null;                    // (the text with a shadow: all of it drawn here first, then laid down once)
let warpPageScreen = false;             // (warpPage is being drawn for the editor canvas: textWarpKept may keep it)
function warpDrawLetter(c, how, ch, x, y) {
  const g = warpPg, own = ['fillText', 'strokeText'].map(k => Object.prototype.hasOwnProperty.call(c, k));
  const lend = k => (t, a, b) => { g.fillStyle = c.fillStyle; g.strokeStyle = c.strokeStyle; g.lineWidth = c.lineWidth; g.lineJoin = c.lineJoin; g.miterLimit = c.miterLimit; g[k](t, a, b); };
  const keep = [c.fillText, c.strokeText];
  c.fillText = lend('fillText'); c.strokeText = lend('strokeText');
  const lw = c.lineWidth;
  c.lineWidth = 1.2345;                 // (how far a stroke reaches: read back after)
  try { how(ch, x, y); } finally {
    if (own[0]) c.fillText = keep[0]; else delete c.fillText;
    if (own[1]) c.strokeText = keep[1]; else delete c.strokeText;
  }
  const used = c.lineWidth;
  c.lineWidth = lw;
  return used === 1.2345 ? 0 : used / 2;
}
// gl[i0..i1): the strips of one letter. st: { B, half } shared by a textPaint call (B: its space to the screen; half:
// how far a stroke reaches past the letter, learnt from the first letter). dst: where the slices go (c unless the warped
// letters are being kept on a page, textWarpKept); how always draws through c.
function textWarpRun(c, l, how, gl, i0, i1, st, dst = c) {
  const q0 = gl[i0], size = q0.size || l.size, fx = (q0.fx || 1) * textHs(l), B = st.B;
  const scr = (x, y) => Math.hypot(B.a * x + B.c * y, B.b * x + B.d * y);      // a length of this space on the screen
  // samples along the letter: U across it (before fx), O where its baseline is, X and Y its across and up there
  const sm = [];
  for (let i = i0; i < i1; i++) {
    const q = gl[i], kk = q.k || 1, co = Math.cos(q.a) * kk, si = Math.sin(q.a) * kk;
    sm.push({ U: q.hw * TS, O: [q.x * TS, q.y * TS], X: [co * q.sx - si * q.sh, si * q.sx + co * q.sh], Y: [-si * q.sy, co * q.sy], cw: q.cw * TS });
  }
  const g = warpPg, font = textGlyphFont(l, q0), yo = q0.mid ? -size / 2 * TS : 0;
  textSetFont(g, font, size * TS); g.letterSpacing = '0px'; g.textBaseline = q0.mid ? 'top' : 'alphabetic'; g.textAlign = 'left'; g.direction = q0.rtl ? 'rtl' : 'ltr';
  const m = g.measureText(q0.ch), M = Math.max(st.half, size * TS * 0.03) + 2;
  // the two ends: the first and last strips carried on as they are, past the letter's ink by the margin (a stroke's room)
  const ext = (s, U) => ({ U, O: [s.O[0] + (U - s.U) * s.X[0], s.O[1] + (U - s.U) * s.X[1]], X: s.X, Y: s.Y });
  const a0 = sm[0], a1 = sm[sm.length - 1], pts = [ext(a0, a0.U - a0.cw - M), ...sm, ext(a1, a1.U + a1.cw + M)];
  const U0 = pts[0].U, U1 = pts[pts.length - 1].U, V0 = yo - m.actualBoundingBoxAscent - M, V1 = yo + m.actualBoundingBoxDescent + M;
  let S = 1e-3;
  for (const p of pts) S = Math.max(S, scr(p.X[0], p.X[1]), scr(p.Y[0], p.Y[1]));
  S = Math.min(S, 4096 / Math.max(U1 - U0, 1e-6), 4096 / Math.max(V1 - V0, 1e-6));
  const bw = Math.ceil((U1 - U0) * S) + 2, bh = Math.ceil((V1 - V0) * S) + 2;
  if (warpPic.width < bw || warpPic.height < bh) {
    warpPic.width = Math.max(warpPic.width, bw); warpPic.height = Math.max(warpPic.height, bh);
    textSetFont(g, font, size * TS); g.letterSpacing = '0px'; g.textBaseline = q0.mid ? 'top' : 'alphabetic'; g.textAlign = 'left'; g.direction = q0.rtl ? 'rtl' : 'ltr';
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, bw + 4, bh + 4);      // (and a border: smoothing reads a pixel past a slice's edge)
  g.setTransform(S * fx, 0, 0, S, -U0 * S, -V0 * S);      // (a letter in another font: as wide as the one its strips were cut for)
  const half = warpDrawLetter(c, how, q0.ch, 0, yo);
  if (half + 2 > M && half > st.half) { st.half = half; return textWarpRun(c, l, how, gl, i0, i1, st, dst); }      // (a wide stroke: more room)
  // the slices: between two samples the letter's middle line runs straight and its up column turns evenly. A slice is
  // put down true along that middle line, so a slice's top and bottom step from the next one's by the change of the up
  // column across it times half the letter's height: as many slices as keep that step under a pixel and a half (an
  // edge never more than three quarters of a pixel off the true one).
  const Vr = (V0 + V1) / 2, Hh = (V1 - V0) / 2;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1], dU = b.U - a.U;
    if (!(dU > 1e-9)) continue;
    const Qa = [a.O[0] + Vr * a.Y[0], a.O[1] + Vr * a.Y[1]], dQ = [b.O[0] + Vr * b.Y[0] - Qa[0], b.O[1] + Vr * b.Y[1] - Qa[1]];
    const Xs = [dQ[0] / dU, dQ[1] / dU], dY = [b.Y[0] - a.Y[0], b.Y[1] - a.Y[1]];
    const fan = scr(dY[0], dY[1]) * Hh, n = Math.min(32, Math.max(1, Math.ceil(fan / (q0.straight ? 0.6 : 1.5))));
    const ov = Math.min(4, (0.5 + (q0.straight ? fan / n : 0)) * S / Math.max(scr(Xs[0], Xs[1]), 1e-9));      // (slices overlap by half a screen pixel: no seams; bent round a curve they fan out, and overlap by that much more)
    for (let t = 0; t < n; t++) {
      const f0 = t / n, f1 = (t + 1) / n, fm = (f0 + f1) / 2, Ua = a.U + dU * f0, Ub = a.U + dU * f1;
      const Y0 = a.Y[0] + dY[0] * fm, Y1 = a.Y[1] + dY[1] * fm;
      // a picture pixel (px, py) lands at Q(Ua) + (U0 + px / S - Ua) X + (V0 + py / S - Vr) Y
      const la = Xs[0] / S, lb = Xs[1] / S, lc = Y0 / S, ld = Y1 / S;
      const le = Qa[0] + dQ[0] * f0 + (U0 - Ua) * Xs[0] + (V0 - Vr) * Y0, lf = Qa[1] + dQ[1] * f0 + (U0 - Ua) * Xs[1] + (V0 - Vr) * Y1;
      dst.setTransform(B.a * la + B.c * lb, B.b * la + B.d * lb, B.a * lc + B.c * ld, B.b * lc + B.d * ld, B.a * le + B.c * lf + B.e, B.b * le + B.d * lf + B.f);
      const s0 = Math.max(0, (Ua - U0) * S - ov), s1 = Math.min(bw, (Ub - U0) * S + ov);
      if (s1 > s0) dst.drawImage(warpPic, s0, 0, s1 - s0, bh, s0, 0, s1 - s0, bh);
    }
  }
  dst.setTransform(B);
}
/* ----- warped letters kept ----- */
// Laying a warped text down is a thousand or so slices, each from a picture redrawn for every letter: on a graphics card
// every redraw of that picture waits for the slices before it, so a paint of a long warped text held the screen for a
// second and the graphics card's memory grew by gigabytes. So the warped letters of one text are laid down once on a page
// at screen size, kept, and the page is put down whole on every paint until the text, its colour or line, the zoom or
// the turn change (a pan only moves the page; while the view zooms the last page is shown scaled). WARP_KEPT: layer id +
// what how draws -> { key, base, B, page, ox, oy, w, h, e, f };
// a few kept, the oldest given up. Letters past the canvas are left off the page, but for a quarter of the canvas round it (room to pan).
const WARP_KEPT = new Map(), WARP_KEEP = 6;
// what how(t, x, y, p) draws with: its fill or stroke and their colour and line (sig), and its widest line (lw), read by
// drawing nothing. null: something that cannot be told apart by its text (a gradient, a pattern): drawn every time
function warpHowSig(c, how, p) {
  const rec = [], own = ['fillText', 'strokeText'].map(k => Object.prototype.hasOwnProperty.call(c, k)), keep = [c.fillText, c.strokeText];
  c.save();
  c.fillText = () => rec.push('f', c.fillStyle);
  c.strokeText = () => rec.push('s', c.strokeStyle, c.lineWidth, c.lineJoin, c.miterLimit);
  try { how('x', 0, 0, p); } finally {
    if (own[0]) c.fillText = keep[0]; else delete c.fillText;
    if (own[1]) c.strokeText = keep[1]; else delete c.strokeText;
    c.restore();
  }
  if (rec.some(v => typeof v !== 'string' && typeof v !== 'number')) return null;
  let lw = 0;
  for (let i = 0; i < rec.length; i++) if (rec[i] === 's') lw = Math.max(lw, +rec[i + 2] || 0);
  return { sig: rec.join('|'), lw };
}
// every warped letter of gl (runs of strips) on c through how, from the page kept for them; false: not kept (drawn as before)
function textWarpKept(c, l, how, lay, B, hs) {
  const gl = lay.glyphs, cv = c.canvas;
  // (the editor canvas only, or the page a shadowed text is drawn on for it: exports and every other target lay the
  // slices down themselves, as exact as ever)
  if (!(c === ctx || (cv === warpPage && warpPageScreen)) || !cv || !(cv.width > 0) || !hs) return false;
  const { sig, lw } = hs;
  // where the letters can reach on the canvas: every strip's place, out by its letter's size and the line round it
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of gl) {
    if (!(q.sy && q.cw)) continue;
    const size = (q.size || l.size) * TS, k = Math.abs(q.k || 1), sc = Math.max(1, Math.abs(q.sx || 1), Math.abs(q.sy || 1) + Math.abs(q.sh || 0));
    const R = (size * 1.6 * k + Math.abs(q.cw * TS) + Math.abs(q.hw * TS)) * sc * Math.max(1, textHs(l)) + lw + 4;
    for (const [dx, dy] of [[-R, -R], [R, -R], [-R, R], [R, R]]) {
      const x = q.x * TS + dx, y = q.y * TS + dy, sx = B.a * x + B.c * y + B.e, sy = B.b * x + B.d * y + B.f;
      if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
    }
  }
  if (!(x1 > x0 && y1 > y0)) return true;      // (no warped letter)
  // what must be on the page now: the letters on the canvas. A page cut at the canvas is laid down with a quarter of the
  // canvas more on each side, so a pan within that needs no new page
  const W = cv.width, H = cv.height, nx0 = Math.max(x0, -2), ny0 = Math.max(y0, -2), nx1 = Math.min(x1, W + 2), ny1 = Math.min(y1, H + 2);
  if (!(nx1 > nx0 && ny1 > ny0)) return true;      // (none on the canvas)
  const fe = Math.round((B.e - Math.floor(B.e)) * 8) % 8, ff = Math.round((B.f - Math.floor(B.f)) * 8) % 8;      // (an eighth of a pixel: the page lands where the letters would)
  const id = l.id + '#' + sig, base = [lay.key, l.size, textHs(l)].join('|'), key = [base, B.a, B.b, B.c, B.d, fe, ff, W, H].join('|');
  let e = WARP_KEPT.get(id);
  const covers = e && e.key === key && (() => { const dx = Math.round(B.e - e.e), dy = Math.round(B.f - e.f); return nx0 >= e.ox + dx && ny0 >= e.oy + dy && nx1 <= e.ox + dx + e.w && ny1 <= e.oy + dy + e.h; })();
  if (!covers && e && e.base === base && c === ctx && typeof fxView !== 'undefined' && fxView.on) {
    // the view is zooming or panning (app-fx.js): the page kept for the last view, scaled and moved onto this one, and the
    // sharp page laid down once the view settles (stale: fxViewSettle paints again)
    fxView.stale = true;
    c.save();
    c.setTransform(B.multiply(e.B.inverse()).translate(e.ox, e.oy));
    c.drawImage(e.page, 0, 0, e.w, e.h, 0, 0, e.w, e.h);
    c.restore();
    return true;
  }
  if (!covers) {
    const mx = W / 4, my = H / 4;
    x0 = Math.max(x0, -2 - mx); y0 = Math.max(y0, -2 - my); x1 = Math.min(x1, W + 2 + mx); y1 = Math.min(y1, H + 2 + my);
    const ox = Math.floor(x0), oy = Math.floor(y0), w = Math.ceil(x1) - ox, h = Math.ceil(y1) - oy;
    if (w * h > 64e6) return false;
    const page = (e && e.page) || document.createElement('canvas');
    if (page.width < w || page.height < h || page.width * page.height > 4 * w * h) { page.width = w; page.height = h; }
    const pg = page.getContext('2d');
    pg.setTransform(1, 0, 0, 1, 0, 0); pg.clearRect(0, 0, page.width, page.height);
    pg.imageSmoothingEnabled = c.imageSmoothingEnabled; pg.imageSmoothingQuality = c.imageSmoothingQuality;
    const Bp = new DOMMatrix([B.a, B.b, B.c, B.d, B.e - ox, B.f - oy]), st = { B: Bp, half: 0 };
    pg.setTransform(Bp);
    for (let i = 0; i < gl.length; i++) {
      const q = gl[i];
      if (!(q.sy && q.cw)) continue;
      let j = i + 1;
      while (j < gl.length && gl[j].cw && gl[j].gi === q.gi && gl[j].ch === q.ch) j++;
      textWarpRun(c, l, how, gl, i, j, st, pg);
      i = j - 1;
    }
    WARP_KEPT.delete(id);
    e = { key, base, B: DOMMatrix.fromMatrix(B), page, ox, oy, w, h, e: B.e, f: B.f };
    WARP_KEPT.set(id, e);
    while (WARP_KEPT.size > WARP_KEEP) WARP_KEPT.delete(WARP_KEPT.keys().next().value);
  } else { WARP_KEPT.delete(id); WARP_KEPT.set(id, e); }      // (the latest last: the oldest is given up first)
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(e.page, 0, 0, e.w, e.h, e.ox + Math.round(B.e - e.e), e.oy + Math.round(B.f - e.f), e.w, e.h);
  c.restore();
  return true;
}
const ctxShadowed = c => (c.shadowBlur > 0 || c.shadowOffsetX || c.shadowOffsetY) && !/^rgba\(\d+, \d+, \d+, 0\)$|^transparent$/.test(c.shadowColor);
function textPaint(c, l, how) {
  const lay = textLayout(l), px = l.size * TS;
  if (lay.glyphs && lay.glyphs.some(q => q.cw) && (ctxShadowed(c) || c !== ctx && (c.globalAlpha < 1 || c.globalCompositeOperation !== 'source-over')) && c.canvas && c.canvas.width * c.canvas.height <= 64e6) {
    // a shadow under slices would fall on the slices before it, and faded or blended slices show where they overlap (in a file; on
    // screen they come from the kept page): the text is drawn whole on a page first, then laid down once
    const cv = c.canvas;
    if (!warpPage) warpPage = document.createElement('canvas');
    if (warpPage.width !== cv.width || warpPage.height !== cv.height) { warpPage.width = cv.width; warpPage.height = cv.height; }
    const pc = warpPage.getContext('2d');
    warpPageScreen = c === ctx;
    pc.setTransform(1, 0, 0, 1, 0, 0); pc.clearRect(0, 0, cv.width, cv.height); pc.setTransform(c.getTransform());
    textPaint(pc, l, (t, x, y) => { const keep = [c.fillText, c.strokeText], own = ['fillText', 'strokeText'].map(k => Object.prototype.hasOwnProperty.call(c, k));
      c.fillText = (s, a, b) => { pc.fillStyle = c.fillStyle; pc.fillText(s, a, b); };
      c.strokeText = (s, a, b) => { pc.strokeStyle = c.strokeStyle; pc.lineWidth = c.lineWidth; pc.lineJoin = c.lineJoin; pc.strokeText(s, a, b); };
      const lw = c.lineWidth; c.lineWidth = pc.lineWidth;
      try { how(t, x, y); } finally { if (own[0]) c.fillText = keep[0]; else delete c.fillText; if (own[1]) c.strokeText = keep[1]; else delete c.strokeText; pc.lineWidth = c.lineWidth; c.lineWidth = lw; } });
    warpPageScreen = false;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(warpPage, 0, 0); c.restore();
    return;
  }
  c.save();
  c.translate(l.x, l.y);
  c.scale(1 / TS, 1 / TS);
  textSetFont(c, l, px);
  c.textAlign = 'left';
  const hs = textHs(l), vs = textVs(l), rules = l.under || l.strike, plain = hs === 1 && vs === 1 && !l.shift && !l.script && !rules;
  if (l.fauxB) { const h0 = textFaux(c, how); how = (t, x, y, p) => h0(t, x, y, p || px); }
  if (lay.glyphs) {
    // a glyph: at its own place and angle, in its own size and weight when it has them (scattered Block lines), scaled
    // (k: a spiral's shrinking, scatter's sizes; sx: a stretched line). mid: drawn about its middle, else on its baseline.
    let fontNow = '';
    const gl = lay.glyphs, st = { B: c.getTransform(), half: 0 };
    // the warped letters all at once from their kept page (textWarpKept), else one by one below
    const kept = gl.some(q => q.sy && q.cw) && textWarpKept(c, l, how, lay, st.B, warpHowSig(c, how, px));
    for (let i = 0; i < gl.length; i++) {
      const q = gl[i];
      if (q.sy && q.cw) {               // a warped letter's strips: drawn together (textWarpRun)
        let j = i + 1;
        while (j < gl.length && gl[j].cw && gl[j].gi === q.gi && gl[j].ch === q.ch) j++;
        if (!kept) textWarpRun(c, l, how, gl, i, j, st);
        i = j - 1;
        continue;
      }
      // (L: a piece with settings of its own, textSpanLay: the layer as that piece has it)
      const size = q.size || l.size, L = q.L || l, f = size + '|' + (q.wt || '') + '|' + (q.fam || '') + '|' + (q.L ? q.L._id : '') + (q.un ? '|u' : ''), fx = 1;
      const hsq = q.L ? textHs(L) : hs, vsq = q.L ? textVs(L) : vs, rulesq = q.L ? L.under || L.strike : rules, plainq = q.L ? hsq === 1 && vsq === 1 && !L.shift && !L.script && !rulesq : plain;
      if (f !== fontNow) { textSetFont(c, textGlyphFont(L, q), size * TS); if (q.un) c.letterSpacing = l.noliga ? '0.001px' : '0px'; fontNow = f; }
      if (q.run) c.wordSpacing = (((l.wordGap || 0) * size + q.ws / hsq) * TS) + 'px';
      textRunL = q.L || null;
      const ch = q.rtl && /TGHV/.test(c.font) ? TGBidi.visual(q.ch, 1) : q.ch;      // (a font drawn from its outlines puts letters down from left to right: heavyfont.js)
      c.save();
      if (q.rtl) c.direction = 'rtl';
      c.translate(q.x * TS, q.y * TS); c.rotate(q.a);
      if (q.k || q.sx) c.scale((q.k || 1) * (q.sx || 1), q.k || 1);
      if (plainq) {
        c.textBaseline = q.mid ? 'top' : 'alphabetic';
        how(ch, -q.hw * TS / fx, q.mid ? -size / 2 * TS : 0, size * TS);
      } else {                          // (drawn about its place on the line: scaled there, moved off it)
        const bo = q.mid ? textBaseOff(c) : 0, top = q.mid ? -size / 2 * TS : 0;
        c.translate(0, top + bo - textUp(L, size) * TS); c.scale(hsq, vsq);
        c.textBaseline = q.mid ? 'top' : 'alphabetic';
        const x0 = -q.hw * TS / fx / hsq;
        how(ch, x0, -bo, size * TS);
        if (rulesq) textRules(c, L, how, x0 - 0.5, -x0 + 0.5, 0, size * TS);
      }
      c.restore();
    }
    textRunL = null;
  } else {
    c.textBaseline = 'top';
    for (const ln of lay.lines) {
      const size = ln.size || l.size, lh = ln.lh || lay.lh;      // (Block: a size, and with emphasis a weight, for each line)
      if (ln.size || ln.wt) textSetFont(c, textLineFont(l, ln.wt), size * TS);
      c.wordSpacing = (((l.wordGap || 0) * size + ln.ws / hs) * TS) + 'px';
      const x = ln.x * TS, y = (lay.top + ln.y + (lh - size) / 2) * TS;
      if (!plain) {
        const bo = textBaseOff(c);
        c.save();
        c.translate(x, y + bo - textUp(l, size) * TS); c.scale((ln.sx || 1) * hs, vs);
        how(ln.t, 0, -bo, size * TS);
        if (rules && ln.t.trim()) textRules(c, l, how, 0, c.measureText(ln.t.trimEnd()).width, 0, size * TS);
        c.restore();
      } else if (ln.sx) { c.save(); c.translate(x, y); c.scale(ln.sx, 1); how(ln.t, 0, 0, size * TS); c.restore(); }      // (a stretched line)
      else how(ln.t, x, y, size * TS);
    }
  }
  c.restore();
}
/* ----- the background: a panel behind the text ----- */
// l.bg, an effect like the shadow and the outline (Properties > Effects > Background). Lengths are in canvas units.
//   area    'box' the whole text box | 'text' round the lines together | 'lines' a bar behind each line
//   shape   'rect' | 'slant' (a parallelogram) | 'ellipse' | 'burst' (a star with uneven points); amt: how slanted, how spiky
//   padX, padY   how far the panel reaches past its area (may be negative)
//   radius  corner rounding (of the rectangle, the slanted corners, the star's points)
//   line, lineColor      an outline round the panel (0: none)
//   dropX, dropY, dropColor   the panel again behind itself, moved: a hard shadow (0, 0: none)
// Text on a curve or warped has no lines: 'text' and 'lines' take the box there.
const TEXT_BG_DEF = { on: false, color: '#ecffc4', opacity: 1, area: 'text', shape: 'rect', amt: 0.5, padX: 0.3, padY: 0.15, radius: 0.2, line: 0, lineColor: '#111111', dropX: 0, dropY: 0, dropColor: '#111111' };
const TEXT_BG_AREAS = [['box', 'The whole box'], ['text', 'Round the text'], ['lines', 'Each line']];
const TEXT_BG_SHAPES = [['rect', 'Rectangle'], ['slant', 'Slanted'], ['ellipse', 'Ellipse'], ['burst', 'Burst']];
const textBg = l => (l.bg && l.bg.on ? { ...TEXT_BG_DEF, ...l.bg } : null);
// how far the background reaches outside the text's box (room for it in a picture of the layer)
function textBgReach(l) {
  const b = textBg(l);
  if (!b) return 0;
  const lay = textLayout(l), grow = b.shape === 'burst' ? Math.max(lay.w, lay.h) : b.shape === 'ellipse' ? 0.25 * Math.max(lay.w, lay.h) : b.shape === 'slant' ? lay.h * 0.3 : 0;
  return Math.max(0, b.padX, b.padY) + grow + b.line + Math.max(Math.abs(b.dropX), Math.abs(b.dropY));
}
// the areas the background covers, in the layer's box: [x, y, w, h] each, already padded
function textBgRects(l, b) {
  const lay = textLayout(l);
  let rs = [];
  if (b.area !== 'box' && lay.lines.length) {
    rs = lay.lines.filter(ln => ln.t && ln.t.trim()).map(ln => {
      const w = (ln.vw == null ? ln.w : ln.vw) + (ln.ws || 0) * ((ln.t.match(/ /g) || []).length);
      return [ln.x + (ln.hl || 0), lay.top + ln.y, w, ln.lh || lay.lh];
    });
    if (b.area === 'text' && rs.length) {
      const x0 = Math.min(...rs.map(r => r[0])), y0 = Math.min(...rs.map(r => r[1])), x1 = Math.max(...rs.map(r => r[0] + r[2])), y1 = Math.max(...rs.map(r => r[1] + r[3]));
      rs = [[x0, y0, x1 - x0, y1 - y0]];
    }
  }
  if (!rs.length) rs = [[0, 0, lay.w, lay.h]];
  return rs.map(([x, y, w, h]) => { const px = Math.max(b.padX, -w * 0.45), py = Math.max(b.padY, -h * 0.45); return [x - px, y - py, w + 2 * px, h + 2 * py]; });
}
// a closed outline through pts with its corners rounded by r (less where a side is short)
function textBgPoly(p, pts, r) {
  const n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1], pts[0]);
  p.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], z = pts[(i + n - 1) % n], m = mid(a, b);
    const rr = Math.min(r, Math.hypot(a[0] - z[0], a[1] - z[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
    if (rr > 1e-4) p.arcTo(a[0], a[1], m[0], m[1], rr); else p.lineTo(a[0], a[1]);
    p.lineTo(m[0], m[1]);
  }
  p.closePath();
}
function textBgPath(l, b) {
  const p = new Path2D(), amt = clamp(b.amt, 0, 1), r = Math.max(0, b.radius);
  textBgRects(l, b).forEach(([x, y, w, h], k) => {
    if (b.shape === 'ellipse') { p.moveTo(x + w / 2 + w * 0.71, y + h / 2); p.ellipse(x + w / 2, y + h / 2, w * 0.71, h * 0.71, 0, 0, Math.PI * 2); }      // (the ellipse that holds the area's corners)
    else if (b.shape === 'slant') { const s = h * amt * 0.6; textBgPoly(p, [[x + s / 2, y], [x + w + s / 2, y], [x + w - s / 2, y + h], [x - s / 2, y + h]], r); }
    else if (b.shape === 'burst') {
      // a star round the area: its points reach out by chance (the same way every time), its dents stay outside the text's middle
      const n = 12, pts = [];
      let seed = (k + 1) * 2654435761 >>> 0;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (let i = 0; i < n * 2; i++) {
        const a = Math.PI * 2 * (i + (i & 1 ? 0 : (rnd() - 0.5) * 0.5)) / (n * 2) - Math.PI / 2, out = i & 1 ? 1 - 0.25 * amt : 1.15 + amt * (0.2 + 0.6 * rnd());
        pts.push([x + w / 2 + Math.cos(a) * w * 0.71 * out, y + h / 2 + Math.sin(a) * Math.max(h * 0.71, w * 0.4) * out]);      // (a single line's star is not flat)
      }
      textBgPoly(p, pts, r);
    } else if (r > 0) p.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    else p.rect(x, y, w, h);
  });
  return p;
}
// c is in canvas units, at the layer's place
function textBgPaint(c, l) {
  const b = textBg(l);
  if (!b || !String(l.text || '').trim()) return;
  const p = textBgPath(l, b);
  c.save();
  c.translate(l.x, l.y);
  if (b.dropX || b.dropY) { c.save(); c.translate(b.dropX, b.dropY); c.fillStyle = b.dropColor; c.fill(p); if (b.line > 0) { c.lineWidth = b.line; c.lineJoin = 'round'; c.strokeStyle = b.dropColor; c.stroke(p); } c.restore(); }
  c.save(); c.globalAlpha *= clamp(b.opacity, 0, 1); c.fillStyle = b.color; c.fill(p); c.restore();
  if (b.line > 0) { c.lineWidth = b.line; c.lineJoin = 'round'; c.strokeStyle = b.lineColor; c.stroke(p); }
  c.restore();
}
function textAt(p) {
  const ls = font.design.layers;
  for (let i = ls.length - 1; i >= 0; i--) {
    const l = ls[i];
    if (l.kind !== 'text' || !l.visible) continue;
    const lay = textLayout(l), q = boxBack(l, p.x, p.y);      // (in its own upright box: turned, slanted, distorted or warped, app-transform.js)
    if (q[0] >= l.x && q[0] <= l.x + lay.w && q[1] >= l.y && q[1] <= l.y + lay.h) return l;
  }
  return null;
}
// point text <-> paragraph text, looking the same: a box the size the text has now, or its wrapped lines kept by Enters
function textConvert(l) {
  const lay = textLayout(l);
  if (l.bw) {
    if (!textCurve(l) && lay.lines.length) {
      l.text = lay.lines.map(ln => ln.t).join('\n');
      if (!l.dir && lay.lines.some(ln => ln.t && 'rtl' in ln && textParaRtl(l, ln.t) !== !!ln.rtl)) l.dir = lay.lines[0].rtl ? 'rtl' : 'ltr';      // (a line is a paragraph now: it goes on reading as its paragraph did)
    }
    for (const k of ['bw', 'bh', 'fit', 'shape', 'lineGap', 'pathPos', 'waves', 'turns', 'warp', 'warpAmt', 'warpSeed', 'blockFill', 'emph', 'bend', 'bendAmt', 'repeat', 'pv', 'valign', 'indentL', 'indentR', 'indentFirst', 'hyphenate', 'hang']) delete l[k];
    if (l.align.startsWith('justify')) l.align = l.align === 'justify-start' ? 'start' : 'left';
  } else Object.assign(l, { bw: lay.w + l.size * 0.05, bh: lay.h, pv: 1 });
}
// Dynamic Text: '' (off), 'block', 'fit', 'circle', 'arch', 'bow'. Point text becomes a box of the size it has now.
// (its size as typed and its box, before a shape worked them out: Off gives them back, a Circle switched off left letters three
// times as big, cut off by the box)
const dynWas = new WeakMap();
function textSetShape(l, shape) {
  const dyn = textDyn(l), w = dyn && dynWas.get(l);
  // (from one shape to another with the box as the first one made it: from the text as it was, not from the first one's box)
  const back = w && (!shape || (!w.box && w.to && w.to[0] === l.bw && w.to[1] === l.bh));
  if (shape && !dyn) dynWas.set(l, { size: l.size, box: !!l.bw });
  delete l.fit; delete l.shape;
  if (back) {
    l.size = w.size; l.x -= w.dx || 0; l.y -= w.dy || 0; w.dx = w.dy = 0;
    if (!w.box) for (const k of ['bw', 'bh', 'pv']) delete l[k];
  }
  if (!shape) return;
  const lay = textLayout(l);
  const point = !l.bw;
  if (point) { l.bw = lay.w; l.bh = lay.h; }
  l.pv = 1;
  textShapeBox(l, shape, point);
  const now = dynWas.get(l);
  if (now) now.to = [l.bw, l.bh];
}
function textShapeBox(l, shape, point) {
  if (shape === 'fit') { l.fit = true; return; }
  if (shape === 'block' || shape === 'stair') { l.shape = shape; return; }
  if (shape === 'warp') { if (l.bh < l.bw * 0.25) l.bh = l.bw * 0.35; l.shape = shape; return; }      // (one line of point text: room to stretch in)
  // a curve wants room: a square for a circle, a wide box for an arch or a bow (kept when the box is already a sensible one)
  // (point text on a circle: as long round as it was across, about its own middle, so the letters stay about the size they
  // were. A circle as wide as the text made them three times as big, off the screen)
  if (shape === 'circle' && point) {
    const d = Math.max(l.bw / Math.PI, l.size * 2.5), dx = (l.bw - d) / 2, dy = (l.bh - d) / 2, w = dynWas.get(l);
    l.x += dx; l.y += dy; if (w) { w.dx = dx; w.dy = dy; }
    l.bw = l.bh = d; l.shape = shape;
    return;
  }
  const side = Math.max(l.bw, l.bh, l.size * 4);
  if (shape === 'circle' || shape === 'spiral') { if (Math.min(l.bw, l.bh) < side * 0.6) l.bw = l.bh = side; }
  else if (shape === 'wave') { if (l.bh > l.bw * 0.3) l.bh = l.bw * 0.22; }
  else if (l.bh < l.bw * 0.2 || l.bh > l.bw) l.bh = l.bw * 0.4;
  l.shape = shape;
}

/* ----- typing on the canvas ----- */
let textEd = null;                      // { l, ta, isNew, before }: the text layer being typed in
function textDown(p) {
  const hit = textAt(p);
  if (textEd && hit !== textEd.l) { commitText(); if (!hit) return; }
  if (hit) {
    if (hit.locked) return toast(`“${hit.name}” is locked: unlock it in Layers to edit it`);
    designSel = hit.id; renderLayers();
    return editText(hit, false, p);
  }
  // a click makes point text there; a drag makes a paragraph box of that size (a dashed outline follows the drag)
  const r = cv.getBoundingClientRect(), z = view.z, sx = r.left + view.x + p.x * z, sy = r.top + view.y + p.y * z;
  const ghost = Object.assign(document.createElement('div'), { className: 'text-drag' });
  let box = null;
  const move = ev => {
    if (!box && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
    if (!box) document.body.append(ghost);
    box = { x: Math.min(sx, ev.clientX), y: Math.min(sy, ev.clientY), w: Math.abs(ev.clientX - sx), h: Math.abs(ev.clientY - sy) };
    Object.assign(ghost.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
  };
  const up = ev => {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    ghost.remove();
    if (ev.type === 'pointercancel') return;
    checkpoint();
    const boxed = box && box.w > 12, size = textStartSize(p, boxed ? box.h / z : 0);
    const l = boxed ? Object.assign(newTextLayer('', (box.x - r.left - view.x) / z, (box.y - r.top - view.y) / z), { size, bw: box.w / z, bh: Math.max(box.h / z, size * TEXT_DEF.leading), pv: 1 })
      : Object.assign(newTextLayer('', p.x, p.y - size * TEXT_DEF.leading / 2), { size });
    insertLayer(l); placeInSight([l], null, true);      // (never under a picture: app-pick.js)
    designSel = l.id;
    renderLayers();
    editText(l, true);
  };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}
// Typing happens in place, as in every editor: the text stays drawn on the canvas as it will look (curves, Block, warp and
// all), a blinking caret stands between the letters and a selection is shaded over them. Keys go to a hidden textarea
// (it keeps the clipboard, undo of typing, input methods and Home / End), placed at the caret so an input method's window
// opens beside it; where the caret and the selection are drawn is worked out from the letters as drawn (textCaretMap).
// at: a point on the canvas to put the caret at; without it the whole text is selected.
// Enter with a text selected types in it, as Enter opens a 3D frame or a smart object
window.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || !designing() || F3D || LM || textEd || (e.target !== document.body && e.target !== cv)) return;
  const l = selMedia();
  if (!l || l.kind !== 'text' || l.locked || !['move', 'text'].includes(tool) || tfActive(l) || msIds().length || !pop.hidden || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  setTool('text'); editText(l, false);
});
function editText(l, isNew, at) {
  if (textEd && textEd.l === l) { if (at) textCaretTo(textHitIndex(l, at)); return; }
  commitText();
  if (!isNew) checkpoint();             // one undo step for the whole edit
  const ta = document.createElement('textarea');
  ta.className = 'text-edit'; ta.value = l.text; ta.spellcheck = false; ta.setAttribute('aria-label', 'Text');
  ta.setAttribute('autocomplete', 'off'); ta.wrap = 'off';
  document.body.append(ta);
  l._editing = true;
  textEd = { l, ta, isNew, before: l.text, keep: false, step: hist[hist.length - 1], n: histN };
  ta.addEventListener('input', () => {
    // (a setting changed in the middle of the typing took a step: what is typed after it has its own, or undoing it took back both)
    if (histN !== textEd.n) { checkpoint(); textEd.n = histN; }
    const was = String(l.text), edge = textDirEdge(l);
    l.text = ta.value; textSpansEdit(l, was, l.text); textEd.alt = false;
    if (edge !== null) l.x += edge - textDirEdge(l);
    caretBlinkRestart(); draw(); });
  ta.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey))) { ev.preventDefault(); commitText(); return; }
    // Ctrl B, I, U: bold, italic, underline on the letters selected (none: the whole text), as in every text field
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && 'biu'.includes(ev.key.toLowerCase())) {
      ev.preventDefault();
      const t = textPart(l), k = ev.key.toLowerCase();
      setText(k === 'b' ? { weight: t.weight < 700 ? 700 : l.weight < 700 ? l.weight : 400, style: undefined } : k === 'i' ? { italic: !t.italic, style: undefined } : { under: !t.under });
      return;
    }
    if (textDirKey(l, ta, ev)) return;      // (left, right, Home, End in text of both ways: app-text-rtl.js)
    if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {      // (a line up or down as the text is drawn, not as the hidden box would wrap it)
      ev.preventDefault();
      const back = ta.selectionDirection === 'backward', from = back ? ta.selectionStart : ta.selectionEnd, anchor = back ? ta.selectionEnd : ta.selectionStart;
      const to = textLineStep(l, from, ev.key === 'ArrowUp' ? -1 : 1);
      if (ev.shiftKey) textCaretTo(anchor, to); else textCaretTo(to);
    }
  });
  ta.addEventListener('keyup', () => placeTextEditor());
  ta.addEventListener('focus', () => { if (textEd && textEd.ta === ta) textEd.hold = false; });
  ta.addEventListener('blur', () => setTimeout(() => { if (textEd && textEd.ta === ta && !textEd.keep && !textEd.hold && document.activeElement !== ta && !(drag && drag.k === 'media' && drag.typing && drag.corner >= 0)) commitText(); }, 0));
  placeTextEditor();
  draw();
  // (at once, so keys pressed right after the click are typed, not taken as the tools' shortcuts; and again after the press
  // that opened it, which takes the focus away)
  const start = () => {
    if (!textEd || textEd.ta !== ta || document.activeElement === ta) return;
    ta.focus();
    if (at) textCaretTo(textHitIndex(l, at)); else ta.select();
    caretBlinkRestart(); placeTextEditor();
  };
  start(); setTimeout(start);
}
document.addEventListener('selectionchange', () => { if (textEd && document.activeElement === textEd.ta) { caretBlinkRestart(); placeTextEditor(); textPartSeen(); } });
// The options bar, Properties and the font menu may be used while letters are selected: the typing stays open (hold) and
// the keys go back to the text once the control is done with, so the selection can be given one setting after another.
const textHoldAt = el => !!(el && el.closest && (el.closest('#textBar, #lyProps') || (fontPop && fontPop.el.contains(el))));
addEventListener('pointerdown', e => {
  if (!textEd) return;
  if (textHoldAt(e.target)) { if (textSel(textEd.l, true)) textEd.hold = true; return; }
  if (textEd.hold) { const ed = textEd; ed.hold = false; setTimeout(() => { if (textEd === ed && !ed.keep && document.activeElement !== ed.ta) commitText(); }, 0); }
}, true);
function textHoldBack(e) {
  if (!textEd || !textEd.hold || (e && !textHoldAt(e.target))) return;
  const ed = textEd, click = e && e.type === 'click';
  setTimeout(() => {
    if (textEd !== ed || !ed.hold || fontPop) return;
    const a = document.activeElement;
    if (click && a && a !== ed.ta && a.matches('input:not([type=color]):not([type=range]):not([type=checkbox]), select, textarea')) return;      // (a field being typed in, a list just opened)
    ed.ta.focus();
  }, 0);
}
addEventListener('change', textHoldBack, true); addEventListener('click', textHoldBack, true);
// the controls show the selected letters' settings: brought up to date when the selection moves to letters set another way
let textPartSig = '';
function textPartSeen() {
  const l = textEd && textEd.l, sel = l && textSel(l), sig = sel ? JSON.stringify(textSpanAt(l, sel[0]) || 1, (k, v) => (k === 'a' || k === 'b' ? undefined : v)) : '';
  if (sig === textPartSig) return;
  textPartSig = sig;
  syncTextBar();
  if (typeof holoSync === 'function') holoSync();
}
let textHitAlt = false;                 // (textHitIndex found the second spot of a place)
// the selection from place i to place j (j is where the caret is); i alone: the caret there
function textCaretTo(i, j = i, alt = textHitAlt) {
  textHitAlt = false;
  if (!textEd) return;
  textEd.alt = alt;                     // (a place between letters of two directions has two spots: the second, app-text-rtl.js)
  textEd.ta.setSelectionRange(Math.min(i, j), Math.max(i, j), j < i ? 'backward' : 'forward');
  caretBlinkRestart(); placeTextEditor();
}

/* ----- the caret: where each place between the letters is drawn ----- */
// The text is painted once through textPaint onto a context that draws nothing but notes, for every letter drawn, its
// left and right edges from the top of the font to its bottom (in canvas units, before the layer's turn). The letters
// drawn are then matched to the text in order (a wrapped line's dropped space, a hyphen put in, a glyph layout's left-out
// spaces are skipped), and every place between two characters (stops[i], i = 0 .. length) gets its caret: the left edge
// of the character after it, else the right edge of the one before it, else an empty line's own place.
const caretCv = document.createElement('canvas'), caretCx = caretCv.getContext('2d');
let caretMemo = null;
function textCaretMap(l) {
  const lay = textLayout(l), src = String(l.text || ''), key = lay.key + '#' + l.x + ',' + l.y + '#' + src;
  if (caretMemo && caretMemo.l === l && caretMemo.key === key) return caretMemo;
  if (textBidiOn(l)) return (caretMemo = textDirMap(l, lay, key));
  const recs = [];
  if (lay.glyphs && lay.glyphs.some(q => q.cw)) {      // warped letters (strips): each letter's strips side by side
    const gl = lay.glyphs;
    for (let i = 0; i < gl.length;) {
      let j = i + 1;
      while (j < gl.length && gl[j].gi === gl[i].gi && gl[j].ch === gl[i].ch) j++;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let k = i; k < j; k++) {
        const q = gl[k], cw = q.cw || q.hw || 0, size = q.size || l.size, hh = size * (q.sy || 1);
        x0 = Math.min(x0, q.x - cw); x1 = Math.max(x1, q.x + cw);
        y0 = Math.min(y0, q.mid ? q.y - hh / 2 : q.y - hh * 0.8); y1 = Math.max(y1, q.mid ? q.y + hh / 2 : q.y + hh * 0.2);
      }
      recs.push({ ch: gl[i].ch, a: [[l.x + x0, l.y + y0], [l.x + x0, l.y + y1]], b: [[l.x + x1, l.y + y0], [l.x + x1, l.y + y1]] });
      i = j;
    }
  } else {
    const c = caretCx, tp = (M, x, y) => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f];
    c.setTransform(1, 0, 0, 1, 0, 0);
    textNoRules = true;
    textPaint(c, l, (t, x, y) => {
      const M = c.getTransform(), fm = c.measureText('Hg'), top = y - (fm.fontBoundingBoxAscent || 0), bot = y + (fm.fontBoundingBoxDescent || 0);
      if (!t) { recs.push({ empty: [tp(M, x, top), tp(M, x, bot)] }); return; }
      const long = t.length > 160;      // (a long line: letters measured one at a time, kerning between them left out)
      let prev = 0;
      for (let k = 0; k < t.length; k++) {
        const w = long ? prev + c.measureText(t[k]).width : c.measureText(t.slice(0, k + 1)).width;
        recs.push({ ch: t[k], a: [tp(M, x + prev, top), tp(M, x + prev, bot)], b: [tp(M, x + w, top), tp(M, x + w, bot)] });
        prev = w;
      }
    });
    textNoRules = false;
  }
  const chars = new Array(src.length).fill(null), empty = [];
  let p = 0, any = false;
  const same = (a, b) => a === b || a.toLowerCase() === b.toLowerCase();
  for (const r of recs) {
    if (r.empty) {
      if (any && src[p] === '\n') p++;      // (the Enter that ended the line before)
      if (!empty[p]) empty[p] = r.empty;
      any = true;
      continue;
    }
    let j = p;
    while (j < src.length && !same(src[j], r.ch) && /\s/.test(src[j])) j++;
    if (j < src.length && same(src[j], r.ch)) { chars[j] = r; p = j + 1; any = true; }
  }
  // A space that is not drawn (the last ones of a line in a box, any in glyph layouts) still takes its room: the caret
  // goes on by a space's width from the letter before, so the space bar is seen to work. Not where the next letter is
  // drawn (a wrapped line's own space): there the caret stands before that letter.
  // Letters that are not drawn (past the end of a box) take none: the caret waits at the last one seen.
  const stops = [], top0 = l.y + (lay.top || 0);
  let unseen = false;
  textSetFont(textMeasure, l, TS);
  const sm = textMeasure.measureText(' '), spaceEm = sm.width / Math.max((sm.fontBoundingBoxAscent || 0) + (sm.fontBoundingBoxDescent || 0), 1e-6) / textVs(l);
  for (let i = 0; i <= src.length; i++) {
    if (i && !chars[i - 1] && /\S/.test(src[i - 1])) unseen = true; else if (i && chars[i - 1]) unseen = false;
    if (i && !unseen && (src[i - 1] === ' ' || src[i - 1] === '\u00a0') && !chars[i - 1] && !chars[i]) {
      const [a, b] = stops[i - 1], dx = b[0] - a[0], dy = b[1] - a[1], w = spaceEm, to = [[a[0] + dy * w, a[1] - dx * w], [b[0] + dy * w, b[1] - dx * w]];
      chars[i - 1] = { ch: ' ', a: stops[i - 1], b: to };      // (and it is shaded when selected)
      stops.push(to);
      continue;
    }
    stops.push(chars[i] ? chars[i].a : empty[i] ? empty[i] : i > 0 && chars[i - 1] ? chars[i - 1].b : i > 0 ? stops[i - 1] : [[l.x, top0], [l.x, top0 + l.size]]);
  }
  return (caretMemo = { l, key, chars, stops });
}
// the place between characters nearest a point on the canvas
function textHitIndex(l, p) {
  const m = textCaretMap(l), q = boxBack(l, p.x, p.y), qx = q[0], qy = q[1];
  let best = 0, bd = Infinity;
  const off = s => {
    const [a, b] = s, dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1e-9;
    const t = clamp(((qx - a[0]) * dx + (qy - a[1]) * dy) / L, 0, 1), ex = a[0] + dx * t - qx, ey = a[1] + dy * t - qy, d = ex * ex + ey * ey;
    return d;
  };
  textHitAlt = false;
  m.stops.forEach((s, i) => { const d = off(s); if (d < bd - 1e-9) { bd = d; best = i; } });
  if (m.alt) m.alt.forEach((s, i) => { const d = off(s); if (d < bd - 1e-9) { bd = d; best = i; textHitAlt = true; } });
  return best;
}
// the place a line up (dir -1) or down (1) from place i, as near the same spot across as there is
function textLineStep(l, i, dir) {
  const m = textCaretMap(l), [a, b] = (textEd && textEd.alt && m.alt && m.alt[i]) || m.stops[clamp(i, 0, m.stops.length - 1)];
  const dx = b[0] - a[0], dy = b[1] - a[1], h = Math.hypot(dx, dy) || l.size, ux = dx / h, uy = dy / h;
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, tx = mx + ux * h * dir, ty = my + uy * h * dir;
  let best = -1, bd = Infinity;
  textHitAlt = false;
  for (const list of [m.stops, m.alt || []]) list.forEach((t, k) => {
    const cx = (t[0][0] + t[1][0]) / 2, cy = (t[0][1] + t[1][1]) / 2, along = (cx - mx) * ux + (cy - my) * uy;
    if (along * dir < h * 0.5) return;      // (on this line, or the wrong way)
    const d = Math.hypot(cx - tx, cy - ty);
    if (d < bd - 1e-9) { bd = d; best = k; textHitAlt = list === m.alt; }
  });
  return best >= 0 ? best : dir < 0 ? 0 : m.stops.length - 1;
}
// the caret and the selection, drawn over the canvas
const caretSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
caretSvg.id = 'textCaret'; caretSvg.setAttribute('aria-hidden', 'true'); caretSvg.style.display = 'none';
caretSvg.innerHTML = '<g class="tc-sel"></g><line class="tc-bar blink"/>';
document.body.append(caretSvg);
const caretSel = caretSvg.firstChild, caretBar = caretSvg.lastChild;
let caretSelKey = '';
function caretBlinkRestart() { caretBar.classList.remove('blink'); void caretBar.getBoundingClientRect(); caretBar.classList.add('blink'); }
// (drawDesignOverlay calls this every paint, so the caret follows a zoom, a pan or a turn of the box)
function placeTextEditor() {
  if (!textEd) { caretSvg.style.display = 'none'; caretSelKey = ''; return; }
  const { l, ta } = textEd, m = textCaretMap(l), z = view.z, r = cv.getBoundingClientRect();
  const S = (x, y) => { const q = boxPoint(l, x, y); return [r.left + view.x + q[0] * z, r.top + view.y + q[1] * z]; };
  const a = Math.min(ta.selectionStart, ta.selectionEnd), b = Math.max(ta.selectionStart, ta.selectionEnd);
  const at = clamp(ta.selectionDirection === 'backward' ? a : b, 0, m.stops.length - 1);
  caretSvg.style.display = '';
  const f = v => v.toFixed(1), selKey = [a, b, m.key, view.x, view.y, z, r.left, r.top, l.rot || 0, l.skx || 0, l.sky || 0, warpOf(l) || '', meshOf(l) || ''].join('|');
  if (selKey !== caretSelKey) {
    caretSelKey = selKey;
    // (Figma's: one band per line, not a box per letter, whose meeting edges showed as thin lines. Letters side by side on
    // one line, each starting where the one before ends, are joined into one run; a curve's turned letters stay apart,
    // and the shading is one layer, so where they overlap it is not darker)
    const runs = [];
    for (let i = a; i < b; i++) {
      const c = m.chars[i];
      if (!c) continue;
      const r = runs[runs.length - 1], h = Math.hypot(c.a[1][0] - c.a[0][0], c.a[1][1] - c.a[0][1]) || 1;
      const joins = r && Math.hypot(r.b[0][0] - c.a[0][0], r.b[0][1] - c.a[0][1]) < h * 0.08 && Math.hypot(r.b[1][0] - c.a[1][0], r.b[1][1] - c.a[1][1]) < h * 0.08;
      const left = c.rtl && r && Math.hypot(r.a[0][0] - c.b[0][0], r.a[0][1] - c.b[0][1]) < h * 0.08 && Math.hypot(r.a[1][0] - c.b[1][0], r.a[1][1] - c.b[1][1]) < h * 0.08;      // (the next letter on its left)
      if (left) r.a = c.a; else if (joins) r.b = c.b; else runs.push({ a: c.a, b: c.b });
    }
    caretSel.innerHTML = runs.map(c => '<polygon points="' + [c.a[0], c.b[0], c.b[1], c.a[1]].map(q => S(q[0], q[1]).map(f).join(',')).join(' ') + '"/>').join('');
  }
  const [p0, p1] = ((textEd.alt && m.alt && m.alt[at]) || m.stops[at]).map(q => S(q[0], q[1]));
  caretBar.setAttribute('x1', f(p0[0])); caretBar.setAttribute('y1', f(p0[1])); caretBar.setAttribute('x2', f(p1[0])); caretBar.setAttribute('y2', f(p1[1]));
  caretBar.style.display = a === b ? '' : 'none';
  Object.assign(ta.style, { left: f(p0[0]) + 'px', top: f(p0[1]) + 'px', height: Math.max(8, Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) + 'px' });
}
// how many presses in one place, one soon after another (a pointerdown's own `detail` is always 0): 2 a word, 3 the lot
const textPress = { n: 0, t: 0, x: 0, y: 0 };
addEventListener('pointerdown', e => {
  const q = textPress, near = e.button === 0 && e.timeStamp - q.t < 450 && Math.hypot(e.clientX - q.x, e.clientY - q.y) < 5;
  Object.assign(q, { n: near ? q.n + 1 : 1, t: e.timeStamp, x: e.clientX, y: e.clientY });
}, true);
// a press on the text being typed in (any tool): the caret there; dragged, a selection; twice, a word; three times, all
function textCaretDown(p, e) {
  if (!textEd || e.button !== 0) return false;
  const l = textEd.l, ta = textEd.ta;
  if (designSel === l.id && cornerAt(p, l) >= 0) return false;      // (the box's handles still resize it)
  const lay = textLayout(l), pad = l.size * 0.3, q = boxBack(l, p.x, p.y);
  if (q[0] < l.x - pad || q[0] > l.x + lay.w + pad || q[1] < l.y - pad || q[1] > l.y + lay.h + pad) return false;
  e.preventDefault();
  textEd.keep = true;
  const i = textHitIndex(l, p), src = String(l.text);
  let anchor = i;
  const times = Math.max(e.detail || 0, textPress.n);
  if (times === 2) {                    // a word (letters and digits), or the run of spaces / signs pressed on
    const w = ch => /[\p{L}\p{N}\p{M}_'’-]/u.test(ch), on = textBidiOn(l) ? Math.max(0, textDirChar(l, p)) : i, kind = w(src[on] || src[on - 1] || '');
    let s = on, t = on;
    while (s > 0 && w(src[s - 1]) === kind && src[s - 1] !== '\n') s--;
    while (t < src.length && w(src[t]) === kind && src[t] !== '\n') t++;
    textCaretTo(s, t); anchor = null;
  } else if (times >= 3) { textCaretTo(0, src.length); anchor = null; }
  else if (e.shiftKey) { anchor = ta.selectionDirection === 'backward' ? ta.selectionEnd : ta.selectionStart; textCaretTo(anchor, i); }
  else textCaretTo(i);
  const move = ev => { if (anchor !== null) textCaretTo(anchor, textHitIndex(l, gpos(ev))); };
  const up = () => {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    ta.focus(); setTimeout(() => { if (textEd) { textEd.keep = false; textEd.ta.focus(); } }, 0);
  };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  ta.focus();
  return true;
}
function commitText() {
  if (!textEd) return;
  const { l, ta, isNew, before, step } = textEd, at = hist.lastIndexOf(step), last = at === hist.length - 1;      // (the step taken when the typing began)
  textEd = null;
  delete l._editing;
  ta.remove();
  placeTextEditor();      // (the caret and selection go)
  if (!String(l.text).trim()) {         // nothing typed: no layer (and no history step for it)
    const i = layerIndex(l.id);
    if (i >= 0) font.design.layers.splice(i, 1);
    if (designSel === l.id) designSel = null;
    // (a setting changed while typing has steps of its own on top of it: they are the gone layer's too)
    // (a text that was there and is emptied goes too, and undo brings it back)
    if (!isNew && String(before).trim()) { syncUndo(); toast(`Deleted “${l.name}” (Ctrl Z brings it back)`); } else if (last) stepBack(); else if (isNew && at >= 0) { hist.length = at; syncUndo(); }
  } else {
    if (!isNew && l.text === before) { if (last) stepBack(); else if (at >= 0) { hist.splice(at, 1); syncUndo(); } }
    else if (at > 0 && hist[at - 1] === step) { hist.splice(at, 1); syncUndo(); }      // (a setting changed before the first letter: that step is the start too, and one of the two did nothing)
    if (l.autoName) l.name = String(l.text).split('\n')[0].slice(0, 30) || 'Text';
  }
  renderLayers(); draw(); scheduleSave();
}

/* ----- the options bar while the Text tool is in hand or a text layer is selected ----- */
// Edits the selected text layer, or the settings the next new text starts with.
const textBar = document.createElement('div');
textBar.id = 'textBar'; textBar.hidden = true;
$('#optBar').append(textBar);
// (several selected and the one in hand is no text: the top one of the texts among them)
function textTarget() {
  const l = designing() && selMedia();
  if (l && l.kind === 'text') return l;
  return (designing() && !textEd && msIds().length && msLayers().filter(o => o && o.kind === 'text' && !o.locked).pop()) || null;
}
// every text a text setting goes to: all of them selected (not a locked one), l first; while one is typed in, it alone
const textAll = l => (textEd || l.locked ? [l] : [l, ...msLayers().filter(o => o && o !== l && o.kind === 'text' && !o.locked)]);
// A text layer as Properties' controls see it with several texts selected: reads as l, and what any text has (these) is
// written to all of them, a box's own settings to those with a box; the rest (its shape, its effects) stays l's
const TEXT_SHARED = new Set(['leading', 'tracking', 'align', 'dir', 'wordGap']), TEXT_SHARED_BOX = new Set(['valign', 'indentL', 'indentR', 'indentFirst', 'spaceBefore', 'spaceAfter', 'hyphenate', 'hang']);
function textMany(l) {
  const all = textAll(l);
  if (all.length < 2) return l;
  const to = (k, v) => (TEXT_SHARED_BOX.has(k) || (k === 'align' && /^justify/.test(v)) ? all.filter(o => o === l || o.bw) : TEXT_SHARED.has(k) ? all : [l]);
  return new Proxy(l, {
    set(t, k, v) { for (const o of to(k, v)) if (o !== l) textPart(o)[k] = v; else t[k] = v; return true; },
    deleteProperty(t, k) { for (const o of to(k)) if (o !== l) delete textPart(o)[k]; else delete t[k]; return true; },
  });
}
function setText(props) {
  const l = textTarget(), to = l ? textAll(l) : [TEXT_DEF], fam = 'family' in props ? null : l && textPart(l).family;
  if (l) { checkpoint(); textEdgeHold(); }
  for (const o of to) {
    const t = o === TEXT_DEF ? o : textPart(o);      // (letters selected: theirs alone, textPart)
    for (const [k, v] of Object.entries(props)) {
      if (k === 'size' && o !== l && o !== TEXT_DEF && textDyn(o)) continue;      // (its size is worked out from its box)
      if (v === undefined || (k === 'style' && o !== l && fam && t.family !== fam)) delete t[k]; else t[k] = v;      // (a style's name is its font's own: another font goes by the weight and slant)
    }
  }
  if (to.length > 1) cueSay(`Set on ${to.length} texts`);
  if (l) { textEdgeKeep(); stepIdle(); if (textEd && textEd.l === l) placeTextEditor(); draw(); renderLayers(); scheduleSave(); }      // (what it has already: no step)
  syncTextBar();
  textHoldBack();
}
function syncTextBar() {
  if (typeof placeDynBar === 'function') placeDynBar();
  const l = textTarget(), on = designing() && (tool === 'text' || !!l && (tool === 'move' || tool === 'hand'));      // (another tool has settings of its own there: a brush's Size stood beside the text's, and the Magic wand's row ran off the screen)
  textBar.hidden = !on;
  if (!on) return;
  if (fontPop && textBar.contains(fontPop.owner)) return;      // (its font menu is open: the bar is left as it is)
  const t = l ? textPart(l) : TEXT_DEF, mk2 = (tag, props) => Object.assign(document.createElement(tag), props);
  // (this font has the one weight it was drawn in: set in it at the default Semibold, the browser would fatten every letter)
  const now = () => (textTarget() ? textPart(textTarget()) : TEXT_DEF);
  const fam = fontPicker(() => now().family, v => setText({ family: v, style: undefined, ...(v === 'own' && now().family !== 'own' && now().weight === 600 ? { weight: 400 } : {}) }));
  const wt = mk2('select', { title: 'Style' });
  for (const [v, n] of textStyleOpts(t)) wt.append(mk2('option', { value: v, textContent: n }));
  wt.value = textStyleValue(t); wt.onchange = () => setText(textStyleProps(textTarget() ? textPart(textTarget()) : TEXT_DEF, wt.value));
  const size = mk2('input', { type: 'number', min: 4, max: 2000, step: 1, value: Math.round(t.size * Z100), title: 'Size (px)', disabled: !!(l && textDyn(l)) });
  size.onchange = () => { const v = +size.value; if (v > 0) setText({ size: v / Z100 }); else syncTextBar(); };
  const sizeBox = mk2('label', { className: 'tb-num', title: 'Size (px)' }); sizeBox.append(mk2('span', { textContent: 'Size' }), size);
  const it = mk2('button', { className: 'tb-tog' + (t.italic ? ' on' : ''), textContent: 'I', title: 'Italic' }); it.style.fontStyle = 'italic';
  it.onclick = () => setText({ italic: !t.italic, style: undefined });
  const al = ['left', 'center', 'right'].map(a => {
    const b = mk2('button', { className: 'tb-tog' + ((l ? textAlign(l) : textSide(t.align)) === a ? ' on' : ''), title: 'Align ' + (a === 'center' ? 'centre' : a), innerHTML: `<svg viewBox="0 0 16 16"><path d="${a === 'left' ? 'M2.5 4h11M2.5 8h7M2.5 12h9' : a === 'center' ? 'M2.5 4h11M4.5 8h7M3.5 12h9' : 'M2.5 4h11M6.5 8h7M4.5 12h9'}"/></svg>` });
    b.onclick = () => setText({ align: a });
    return b;
  });
  const col = mk2('input', { type: 'color', value: t.color || '#111111', title: 'Text colour' });
  col.addEventListener('input', () => { const tl = textTarget(); if (tl) { propStart(); for (const o of textAll(tl)) textPart(o).color = col.value; draw(); } else TEXT_DEF.color = col.value; });
  col.addEventListener('change', () => { propEnd(); renderLayers(); });
  textBar.replaceChildren(fam, wt, sizeBox, it, ...al, col);
}

/* ----- the Dynamic Text bar: its settings beside the selected text, on the canvas ----- */
// A small bar under the selected text layer (above it when there is no room below), where the eye already is. It
// follows the box as the view moves and steps out of the way during a drag. Settings of one kind are behind one button.
// View > Dynamic text bar turns it off (ui.textBar); then Properties > Type shows its settings instead (dynBarOn).
const DYN_ICONS = {
  '': '<path d="M4 4.5h8M8 4.5V12"/>',
  block: '<path d="M3 4.5h10" stroke-width="2.4"/><path d="M3 8h10" stroke-width="1.3"/><path d="M3 11.5h10" stroke-width="2"/>',
  fit: '<rect x="2.5" y="3.5" width="11" height="9" rx="1" stroke-dasharray="2 1.5"/><path d="M5 7h6M5 9.5h6"/>',
  circle: '<circle cx="8" cy="8" r="5"/>', arch: '<path d="M2.5 11.5a5.5 5.5 0 0111 0"/>', bow: '<path d="M2.5 5a5.5 5.5 0 0011 0"/>',
  wave: '<path d="M1.5 8c1.6-5 3.3-5 5 0s3.3 5 5 0 2-3.5 3-3.5"/>',
  spiral: '<path d="M8 8a1.2 1.2 0 102.2 1 3 3 0 10-5 1.6A5 5 0 1013 6"/>',
  stair: '<path d="M2.5 4.5h4M6 8h4M9.5 11.5h4"/>',
  warp: '<path d="M2 8c3-5 9-5 12 0c-3 5-9 5-12 0z"/><path d="M6.5 10L8 6l1.5 4"/>',
  'warp-lens': '<path d="M2 8c3-5 9-5 12 0c-3 5-9 5-12 0z"/>', 'warp-disc': '<circle cx="8" cy="8" r="5.5"/>', 'warp-pinch': '<path d="M2.5 3.5c3 3 8 3 11 0v9c-3-3-8-3-11 0z"/>',
  'warp-rise': '<path d="M2.5 12.5h11v-9l-11 6z"/>', 'warp-fall': '<path d="M13.5 12.5h-11v-9l11 6z"/>', 'warp-flag': '<path d="M2 5c2-2.5 4-2.5 6 0s4 2.5 6 0v6c-2 2.5-4 2.5-6 0s-4-2.5-6 0z"/>',
  'warp-dome': '<path d="M2.5 12.5h11V9a5.5 5.5 0 00-11 0z"/>', 'warp-bridge': '<path d="M2.5 3.5h11v9c-2.5-4-8.5-4-11 0z"/>',
  'warp-stack': '<path d="M2.5 3h11v3.5l-11-1.5zM2.5 6.5l11 1.5v2l-11 1.5zM2.5 13v-.5l11-1.5v2z"/>',
  stretch: '<path d="M2.5 8h11M5 5.5L2.5 8 5 10.5M11 5.5L13.5 8 11 10.5"/>',
  emph: '<path d="M5 3.5h3.4a2.2 2.2 0 010 4.4H5zM5 7.900h4a2.300 2.300 0 010 4.600H5z" stroke-width="1.800"/>',
  above: '<path d="M2 12c2.5-5 9.5-5 12 0"/><path d="M6.5 5.5h3" stroke-width="2"/>',
  center: '<path d="M2 11c2.5-5 9.5-5 12 0"/><path d="M6.5 7.3h3" stroke-width="2"/>',
  below: '<path d="M2 8c2.5-5 9.5-5 12 0"/><path d="M6.5 10.5h3" stroke-width="2"/>',
  'bend-': '<rect x="3" y="3" width="10" height="10" rx="0.5"/>', 'bend-taper': '<path d="M6 3h4l3 10H3z"/>', 'bend-taper-down': '<path d="M3 3h10l-3 10H6z"/>',
  'bend-bulge': '<path d="M5 3h6M5 13h6M5 3c-3 3-3 7 0 10M11 3c3 3 3 7 0 10"/>', 'bend-pinch': '<path d="M3 3h10M3 13h10M3 3c3 3 3 7 0 10M13 3c-3 3-3 7 0 10"/>',
  linegap: '<path d="M2.5 3h7M2.5 13h7M12 5v6M10.8 6.2L12 5l1.2 1.2M10.8 9.8L12 11l1.2-1.2"/>',
  wordgap: '<path d="M2.5 5v6M5 5v6M11 5v6M13.5 5v6M6.5 8h3"/>',
};
const dynBar = document.createElement('div');
dynBar.id = 'dynBar'; dynBar.hidden = true;
dynBar.setAttribute('role', 'toolbar'); dynBar.setAttribute('aria-label', 'Dynamic text');
document.body.append(dynBar);
dynBar.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.target.closest('button')) e.preventDefault(); });      // (a press on a button does not end typing)
let dynSig = '', dynPreview = null;
const DYN_KEYS = ['bw', 'bh', 'fit', 'shape', 'pv', 'size'];
function dynPreviewEnd() {              // the layer as it was before a shape was tried on
  if (!dynPreview) return;
  const { l, was, before } = dynPreview;
  if (before) dynWas.set(l, before); else dynWas.delete(l);
  dynPreview = null;
  for (const k of ['x', 'y', ...DYN_KEYS]) { if (k in was) l[k] = was[k]; else delete l[k]; }
  draw();
}
// The bar is three buttons, each naming what it holds and opening a small panel (dynPop) beside it:
//   Shape     the ten shapes as named tiles; resting on one tries it on
//   Options   the shape's main settings only (named after it): Block's fill and sides; Warp's outline and amount; a
//             curve's position, waves, turns
//   Spacing   line height and letter spacing, as sliders that redraw the text as they move
// Only the essentials are here: everything else (emphasis, line and word gaps, Stack's shuffle, background, mixed
// fonts...) is in Properties.
const dynPop = document.createElement('div');
dynPop.id = 'dynPop'; dynPop.hidden = true;
document.body.append(dynPop);
dynPop.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.target.closest('button')) e.preventDefault(); });
let dynPlaced = '';                     // the open panel that has been put in its place
let dynOpen = '';                       // the panel that is open: 'shape' | 'opts' | 'space' | ''
function dynPopClose() { if (!dynOpen) return; dynPreviewEnd(); dynOpen = dynPlaced = ''; dynPop.hidden = true; for (const b of dynBar.children) b.classList.remove('open'); }
addEventListener('pointerdown', e => { if (dynOpen && !dynPop.contains(e.target) && !dynBar.contains(e.target)) dynPopClose(); }, true);
addEventListener('keydown', e => { if (dynOpen && e.key === 'Escape') { e.stopPropagation(); dynPopClose(); } }, true);
const dynSvg = icon => `<svg viewBox="0 0 16 16">${DYN_ICONS[icon]}</svg>`;
function dynPopBuild(l) {
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };
  const commit = fn => { dynPreviewEnd(); checkpoint(); fn(); if (textEd && textEd.l === l) placeTextEditor(); draw(); renderLayers(); scheduleSave(); if (dynPop.contains(document.activeElement)) document.activeElement.blur(); dynSig = ''; placeDynBar(); };
  const dyn = textDyn(l) || '', rows = [];
  const tile = (icon, name, title, on, run) => { const b = el('button', { type: 'button', className: 'dyn-tile' + (on ? ' on' : ''), title, innerHTML: dynSvg(icon) }, el('span', { textContent: name })); b.onclick = run; return b; };
  const seg = (label, opts, cur, set) => el('div', { className: 'dyn-row' }, el('span', { className: 'dyn-lab', textContent: label }),
    el('div', { className: 'dyn-seg' }, ...opts.map(([v, name, icon, title]) => { const b = el('button', { type: 'button', className: v === cur ? 'on' : '', title: title || name, innerHTML: icon ? dynSvg(icon) : '' }, icon ? null : name); b.onclick = () => commit(() => set(v)); return b; })));
  // a slider: the text follows it as it moves, and the whole move is one undo step
  const slide = (label, min, max, step, get, set, fmt, def) => {
    const input = el('input', { type: 'range', min, max, step, value: get(), title: label }), out = el('output', { textContent: fmt(get()) });
    input.setAttribute('aria-label', label);
    input.addEventListener('input', () => { propStart(); set(+input.value); dynSig = dynSigOf(l); out.textContent = fmt(+input.value); if (textEd && textEd.l === l) placeTextEditor(); draw(); });
    input.addEventListener('change', propEnd);
    input.addEventListener('pointerup', () => input.blur());      // (slid with the pointer: the keys are the app's again, Ctrl Z undoes the slide)
    input.addEventListener('dblclick', () => { propStart(); input.value = def; set(+input.value); out.textContent = fmt(+input.value); draw(); propEnd(); });
    input.addEventListener('keydown', ev => ev.stopPropagation());
    return el('label', { className: 'dyn-row' }, el('span', { className: 'dyn-lab', textContent: label }), input, out);
  };
  const pc = v => v + '%', opt = (k, mul) => v => { if (v) l[k] = v / mul; else delete l[k]; };
  if (dynOpen === 'shape') {
    const grid = el('div', { className: 'dyn-grid' });
    for (const [v, name] of TEXT_SHAPES) {
      const b = tile(v, v === 'fit' ? 'Fit' : v ? name : 'Off', v ? name : 'Dynamic text off', dyn === v, () => { commit(() => textSetShape(l, v)); dynPopClose(); placeDynBar(); });
      // resting on a shape tries it on: the text is drawn that way until the pointer leaves or the shape is chosen
      b.addEventListener('pointerenter', () => {
        if (dyn === v || drag || (textEd && textEd.l === l)) return;
        dynPreviewEnd();
        const was = {};
        for (const k of ['x', 'y', ...DYN_KEYS]) if (k in l) was[k] = l[k];
        const before = dynWas.get(l);
        dynPreview = { l, was, before };
        if (before) dynWas.set(l, { ...before });      // (what a shape tried on notes there goes with it)
        textSetShape(l, v); draw();
      });
      b.addEventListener('pointerleave', dynPreviewEnd);
      grid.append(b);
    }
    rows.push(grid);
  } else if (dynOpen === 'opts') {
    if (dyn === 'block') {
      rows.push(seg('Fill', [['', 'Size', 0, 'Size each line: every line at the size that fills the box'], ['stretch', 'Stretch', 0, 'Stretch each line to the box (lines of one height)'], ['letters', 'Letters', 0, 'Widen a few letters of each line to fill the box; the rest keep their shape'], ['space', 'Spacing', 0, 'Open the gaps between the letters to fill the box']], l.blockFill || '', v => { if (v) l.blockFill = v; else delete l.blockFill; }));
      rows.push(seg('Sides', TEXT_BENDS.map(([v, name]) => [v, name, 'bend-' + v, name]), l.bend || '', v => { if (v) l.bend = v; else { delete l.bend; delete l.bendAmt; } }));
      if (l.bend) rows.push(slide('Bend', 5, 90, 1, () => Math.round((l.bendAmt == null ? 0.5 : l.bendAmt) * 100), v => { l.bendAmt = v / 100; }, pc, 50));
    }
    if (dyn === 'warp') {
      rows.push(seg('Outline', TEXT_WARPS.map(([v, name]) => [v, name, 'warp-' + v, name]), l.warp || 'lens', v => { if (v === 'lens') delete l.warp; else l.warp = v; }));
      rows.push(slide('Amount', 5, 100, 1, () => Math.round((l.warpAmt == null ? 0.8 : l.warpAmt) * 100), v => { l.warpAmt = v / 100; }, pc, 80));
    }
    if (textCurve(l)) {
      rows.push(seg('Letters', [['above', 'Above', 'above', 'Letters above the curve'], ['center', 'Centre', 'center', 'Letters centred on the curve'], ['below', 'Below', 'below', 'Letters below the curve']], l.pathPos || 'above', v => { if (v === 'above') delete l.pathPos; else l.pathPos = v; }));
      if (dyn === 'wave') rows.push(slide('Waves', 5, 60, 1, () => Math.round((l.waves || 1) * 10), v => { l.waves = v / 10; }, v => (v / 10).toFixed(1), 10));
      if (dyn === 'spiral') rows.push(slide('Turns', 10, 80, 1, () => Math.round((l.turns || 3) * 10), v => { l.turns = v / 10; }, v => (v / 10).toFixed(1), 30));
    }
  } else if (dynOpen === 'space') {
    l = textMany(l);                    // (several texts selected: for all of them)
    rows.push(slide('Line height', 60, 300, 1, () => Math.round(l.leading * 100), v => { l.leading = v / 100; }, pc, 120));
    rows.push(slide('Letters', -20, 100, 1, () => Math.round(l.tracking * 100), v => { l.tracking = v / 100; }, pc, 0));
  }
  dynPop.replaceChildren(...rows);
}
function dynBarBuild(l) {
  const dyn = textDyn(l) || '', name = (TEXT_SHAPES.find(([v]) => v === dyn) || [0, 'Off'])[1].replace(' (one size)', '');
  const menu = (id, icon, label, title) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'dyn-m' + (dynOpen === id ? ' open' : ''), title, innerHTML: dynSvg(icon) + `<span>${label}</span><i></i>` });
    b.dataset.menu = id; b.setAttribute('aria-haspopup', 'true');
    b.onclick = () => { const again = dynOpen === id; dynPopClose(); if (again) return; dynOpen = id; dynPopBuild(l); dynPop.hidden = false; b.classList.add('open'); placeDynBar(); };
    return b;
  };
  const kids = [menu('shape', dyn, dyn ? name : 'Dynamic text', 'Shape: how the text fills its box (rest on one to try it)')];
  if (dyn === 'warp') kids.push(menu('opts', 'warp-' + (l.warp || 'lens'), 'Warp options', 'The outline the letters stretch to, and how far'));
  if (dyn === 'block' || textCurve(l)) kids.push(menu('opts', dyn === 'block' ? 'bend-' + (l.bend || '') : (l.pathPos || 'above'), dyn === 'block' ? 'Block options' : name + ' options', dyn === 'block' ? 'Fill and sides of the block' : 'Where the letters sit on the curve'));
  kids.push(menu('space', 'linegap', 'Spacing', 'Line height and letter spacing'));
  if (dynOpen && !kids.some(b => b.dataset.menu === dynOpen)) dynPopClose();
  dynBar.replaceChildren(...kids);
  if (dynOpen) dynPopBuild(l);          // (the open panel shows the layer as it is now)
}
// shown, built and placed (drawDesignOverlay calls this every paint; syncTextBar when the mode, tool or selection changes)
// what the bar and its open panel show of a layer: they are built again when this changes
const dynSigOf = l => [l.id, dynPreview ? dynSig.split('|')[1] : textDyn(l) || '', l.blockFill || '', !!l.emph, l.bend || '', l.warp || '', l.pathPos || '', l.waves || 0, l.turns || 0, l.lineGap || 0, l.wordGap || 0, l.leading, l.tracking, l.bendAmt == null ? '' : l.bendAmt, l.warpAmt == null ? '' : l.warpAmt, l.warpSeed || 0].join('|');
// the bar is on for the tool in hand: Properties > Type then leaves out what the bar holds (shape, its settings, spacing)
function dynBarOn() { return designing() && ui.textBar !== false && (tool === 'move' || tool === 'text'); }
function placeDynBar() {
  const l = dynBarOn() ? textTarget() : null;
  const show = !!l && !l.locked && l.visible && !drag;
  if (dynPreview && (!show || dynPreview.l !== l)) dynPreviewEnd();
  dynBar.hidden = !show;
  if (!show) { dynSig = ''; dynPopClose(); return; }
  const sig = dynSigOf(l);
  if (sig !== dynSig && !dynPreview && !dynPop.contains(document.activeElement)) { dynSig = sig; dynBarBuild(l); }
  // (the open panel stays where it is under the pointer: a tile only pointed at shows the text in its shape, taller, and the panel
  // went down with it, so the press meant for the tile landed on the canvas)
  if (dynOpen && dynPlaced === dynOpen && (dynPreview || dynPop.matches(':hover'))) return;
  const z = view.z, r = cv.getBoundingClientRect(), b = quadBounds(l), pad = (textLayout(l).pad || 0) * z;
  const x0 = r.left + view.x + b[0] * z, x1 = r.left + view.x + b[2] * z, y0 = r.top + view.y + b[1] * z - pad, y1 = r.top + view.y + b[3] * z + pad;
  // the part of the canvas that shows: clear of the options bar, the rulers, the tools and the docked columns. Text
  // scrolled out of it takes its bar with it.
  const ins = insets(), cl = r.left + ins.l - 6, cr = r.right - ins.r + 6, ct = r.top + ins.t - 10, cb = r.bottom - ins.b + 10;
  if (x1 < cl || x0 > cr || y1 < ct || y0 > cb) { dynBar.hidden = true; dynPopClose(); return; }
  const w = dynBar.offsetWidth, h = dynBar.offsetHeight;
  const strip = 0;      // (typing happens on the text itself: nothing sits under the box)
  let top = y1 + (strip ? 8 : 20) + strip;
  if (!szEl.hidden) top = Math.max(top, y1 + 10 + szEl.offsetHeight + 6);      // (the size pill sits 10 px under the box: the bar goes under it)
  if (top + h > cb) top = y0 - h - 30;      // (no room below: above the box, clear of its turning handle)
  top = clamp(top, ct, Math.max(ct, cb - h));
  const left = clamp((x0 + x1) / 2 - w / 2, cl, Math.max(cl, cr - w));
  Object.assign(dynBar.style, { left: left + 'px', top: top + 'px' });
  if (dynOpen) {                        // the open panel: under its button, or over the bar when there is no room under
    const btn = [...dynBar.children].find(q => q.dataset.menu === dynOpen), br = btn ? btn.getBoundingClientRect() : { left, width: 0 };
    const pw = dynPop.offsetWidth, ph = dynPop.offsetHeight, under = top + h + 4 + ph <= innerHeight - 6;
    dynPlaced = dynOpen;
    Object.assign(dynPop.style, { left: clamp(br.left + br.width / 2 - pw / 2, 6, Math.max(6, innerWidth - pw - 6)) + 'px', top: (under ? top + h + 4 : top - ph - 4) + 'px' });
  }
}
