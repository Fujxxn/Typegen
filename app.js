/* ============================================================
   Typegen — grid + freehand typeface editor
   Coordinates: one unit = one grid cell, y grows downward,
   y = 0 is the baseline. A cell (c, r) covers [c, c+1] x [r, r+1].
   ============================================================ */

/* The app is split into classic scripts that share ONE global scope (top-level const / let / function are
   visible to every app file). index.html loads them in this order:
     app.js           state, history & persistence, geometry (glyph -> contours), change notifications
     app-canvas.js    glyph overview (left panel) and the editor canvas: resize, fit, draw, vector overlay
     app-pointer.js   pointer tools: pen and node editing, thickness tool, magnetic tracing, the Snap brain, stroke finishing, canvas pointer events
     app-finish.js    what a stroke becomes when let go: circuit / iron / wing finishing, the Shape, Sweep & fill and Paint tools, end of a drag, zoom
     app-glyph.js     glyph actions, the preview strip, export (.otf, project files)
     app-ui.js        UI wiring: toolbar, the shared popup, menu bar, panels, style panel, project files, tracing image, font import, add character, keyboard
     app-panels.js    brush panels (circuit, ironwork, wing blade), the brush status strip, how-to thumbnails
     app-prefs.js     brush locks UI, Edit > Preferences, the node editor and processor panels
     app-lettering.js lettering mode: one hand-drawn word, its material, PNG export, switching modes
     app-hud.js       switchers: wing blade icons and tooltips, hold Tab / Shift+Tab style switchers, hold B brush picker
     app-boot.js      boot: restore the saved font, first draw; window.typegen (hook for tests). Always last.
   Rules: code that runs at load may only call functions from its own file or an earlier one (a function
   declared in a later file does not exist yet); anything else runs later, from events, and may use any file.
   docs/map/README.md has each file's sections and line ranges. */
'use strict';

const K = 0.5522847498;               // circle-to-bezier constant
const LS_KEY = 'typegen.font.v1';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
// geometry helpers shared with the brush engine (helpers.js), so a frozen engine can carry its own copy
const { clamp, circleContour, roundStroke, polyArea, smoothLoop } = TGHelpers();
// node-graph brushes (brushes.js), built by locks.js: the live engine, with the helpers above
const BR = Locks.live();
const LT = TGLettering;

const SETS = [
  { name: 'Uppercase', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { name: 'Lowercase', chars: 'abcdefghijklmnopqrstuvwxyz' },
  { name: 'Numbers', chars: '0123456789' },
  { name: 'Punctuation', chars: ' .,:;!?\'"-_()[]{}/\\@#$%&*+=<>|~^`' },
];
const SET_CPS = new Set(SETS.flatMap(s => [...s.chars].map(c => c.codePointAt(0))));
const TRACE_FONTS = {
  sans: 'bold {s}px Arial, Helvetica, sans-serif',
  serif: 'bold {s}px Georgia, "Times New Roman", serif',
  mono: 'bold {s}px "Courier New", monospace',
  narrow: '{s}px Impact, "Arial Narrow", sans-serif',
};

/* ---------------- state ---------------- */

function newFont() {
  return {
    name: 'Untitled Grid',
    metrics: { ascent: 12, descent: 4, cap: 10, xh: 7 },
    style: { shape: 'block', radius: 0, roundInner: true, cellScale: 0.86, width: 1, slant: 0, tracking: 0 },
    glyphs: {},
    brushes: BR.defaultBrushes().concat(wildBrushes(), tzBrushes()),      // (the Wildstyle brush lives in wildstyle.js, outside the lock-hashed engine)
    mode: 'design',                   // 'design' (the primary mode: a new project starts here), 'font' or 'lettering'
    piece: LT.newPiece(),             // the hand-drawn word of lettering mode
    design: newDesign(),              // design mode: one endless canvas of layers (app-design.js, app-layers.js, app-media.js)
    locks: {},                        // brush locks: { [lockKey]: { engine, data } } (locks.js); filled by Locks.lockAll
  };
}
// A place or size read from a file: any finite number, but nothing past FAR units. (A damaged 1e300 went on to the graphics
// code and took the whole page down; kept by the autosave, at every start again)
const FAR = 1e9, fileNum = (v, d) => { v = +v; return Number.isFinite(v) ? clamp(v, -FAR, FAR) : d; };
const CELL = /^-?\d+,-?\d+$/, cellsIn = v => new Set((Array.isArray(v) ? v : []).filter(c => CELL.test(c)));      // (a drawing's grid cells read from a file)
const newGlyph = cp => ({ adv: cp === 32 ? 4 : 8, cells: new Set(), strokes: [], paths: [] });
// Design mode's canvas is a stack of layers, bottom first. An ink layer is drawn on like a glyph (cells, strokes, paths;
// adv only feeds the Mirror axis); a media layer is a picture, an animated GIF / WebP / APNG or a video, placed at x, y
// with a size w, h in canvas units (its file is kept in IndexedDB by app-media.js, keyed by media.id).
// design.active is the ink layer the drawing tools work on.
let layerSeq = 0;
const layerId = p => p + Date.now().toString(36) + (layerSeq++).toString(36);
// a drawing layer (its data hooks: app-kinds.js)
defineKind('ink', { noun: 'Drawing layer', base: 'Layer', letter: 'L', box: false,
  read: (l, h, from = l) => ({ adv: 24, cells: cellsIn(from.cells), strokes: cleanStrokes(from.strokes), paths: cleanPaths(from.paths) }),
  write: l => ({ cells: [...l.cells], strokes: l.strokes, paths: l.paths }),
  copy: l => ({ cells: new Set(l.cells), strokes: JSON.parse(JSON.stringify(l.strokes)), paths: JSON.parse(JSON.stringify(l.paths)) }) });
const newInkLayer = name => ({ id: layerId('L'), kind: 'ink', name, visible: true, locked: false, opacity: 1, adv: 24, cells: new Set(), strokes: [], paths: [] });
const newDesign = () => { const l = newInkLayer('Layer 1'); return { layers: [l], active: l.id, bg: '#ffffff', boards: [] }; };      // boards: artboards (app-boards.js)
// A layer's look, kept only once set (the defaults are in app-design.js): color (ink), blend (a canvas composite mode),
// clip (shown only inside the layer below), flipX / flipY (media), shadow, outline (ink), adj (brightness, contrast...).
const BLEND_IDS = ['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', ...TGBlend.OWN];      // (OWN: not a canvas's own, app-blend.js)
const isHex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
// a layer's styles, both scopes (empty lists when it has none), and the first style of a type in one scope (made when asked)
// stack: the modifier stack (Properties › Effects, app-stack.js): styles in order, each drawn over the result of the ones above it
const layerFx = l => ({ element: (l.fx && l.fx.element) || [], layer: (l.fx && l.fx.layer) || [], stack: (l.fx && l.fx.stack) || [] });
function fxFirst(l, type, scope = 'layer', make) {
  let s = layerFx(l)[scope].find(x => x.type === type);
  if (!s && make) { l.fx = layerFx(l); s = { ...TGLayerFx.make(type), ...make }; l.fx[scope].push(s); }
  return s || null;
}
let fxRev = 0;                          // Layer Style: bumped by every saved edit, so kept style results are made again (app-fx.js)
const fxOn = l => !!(l.fx && ['element', 'layer', 'stack'].some(k => (l.fx[k] || []).some(s => s.on !== false)));
const designing = () => font.mode === 'design';
const in3d = () => font.mode === '3d';      // the 3D mode (app-mode3d.js)
let ownFontDirty = true;                // the glyphs changed: "This font" text is built again (app-text.js)
// the ink layer being drawn on: the active one, else the top ink layer (a canvas always keeps one; see deleteLayer)
function designInk() {
  const d = font.design, ls = d.layers;
  let l = ls.find(x => x.id === d.active && x.kind === 'ink');
  if (!l) { for (let i = ls.length - 1; i >= 0 && !l; i--) if (isInk(ls[i])) l = ls[i]; }
  if (!l) { l = newInkLayer('Layer ' + (ls.length + 1)); ls.push(l); }
  d.active = l.id;
  return l;
}

// embed: a project file (saveProject) also carries the frozen engines, helpers and data its locks use (Locks.embed);
// autosave and undo store the lock table only. A lock key seen for the first time is locked here, on sight.
// a design as it is saved
const designOut = d => ({ active: d.active, bg: d.bg, swatches: d.swatches, ...(d.swatchNames ? { swatchNames: d.swatchNames } : {}), ...((d.boards || []).length ? { boards: d.boards } : {}), ...((d.groups || []).length ? { groups: d.groups } : {}), ...(d.pxsel ? { pxsel: d.pxsel } : {}), ...((d.channels || []).length ? { channels: d.channels } : {}), ...((d.guides || []).length ? { guides: d.guides } : {}), ...(d.light ? { light: d.light } : {}), ...(d.world ? { world: d.world } : {}), ...(d.render ? { render: d.render } : {}), layers: d.layers.map(layerOut) });
// the whole project as text, for saving (while a smart object's contents are open font.design is theirs: app-smart.js)
let projectText = embed => serialize(embed);
function serialize(embed) {
  Locks.lockAll(font);
  const o = { app: 'typegen', version: 1, name: font.name, metrics: font.metrics, style: font.style, brushes: font.brushes, brushVersion: 53, wildBrush: 1, tatreezBrush: 1, mode: font.mode, piece: pieceOut(), locks: font.locks, glyphs: {} };
  if (font.scene3d) o.scene3d = typeof vxSaved === 'function' ? vxSaved(font.scene3d) : font.scene3d;      // (the 3D mode's own scene: app-mode3d.js; a chrome vortex as its settings)
  if (font.fx && font.fx.length) o.fx = font.fx;
  if (font.volume) o.volume = font.volume;      // (the typeface's Volume: app-volume.js)
  if (font.brushShapes && font.brushShapes.length) o.brushShapes = font.brushShapes;      // (saved outlines for Shape along stroke: app-brushshape.js)
  if (font.tatreez && (font.tatreez.motifs || []).length) o.tatreez = { motifs: font.tatreez.motifs };      // (the project's Tatreez motifs: app-tatreez.js)
  o.design = designOut(font.design);
  if (embed) { const m = mediaEmbed(font.design); if (m) o.media = m; }      // a project file carries its pictures and videos
  for (const cp in font.glyphs) {
    const g = font.glyphs[cp];
    o.glyphs[cp] = { adv: g.adv, cells: [...g.cells], strokes: g.strokes, paths: g.paths, label: g.label };
  }
  const ul = Locks.unlockedList(font);
  if (ul.length) o.unlocked = ul;                  // keys the user unlocked: lockAll must not lock them again
  if (font.forksApplied && Object.keys(font.forksApplied).length) o.forksApplied = { ...font.forksApplied };      // forks each key already had (Locks.applyForks: once per fork)
  if (embed) Object.assign(o, Locks.embed(font));
  return JSON.stringify(o);
}

// Strokes and outlines read from a file, with every value checked. Shared by glyphs and by the letters of a piece.
const SG_OK = /^[\w-]{1,40}(\/[\w-]{1,40}){0,15}$/;
// Every stroke and path of a drawing has an id of its own (st.id, p.id): what its 3D piece, its placement and its random
// draws are kept by (app-pieces.js). Given on load and when drawn; a copy (paste, Duplicate layer) gets new ones; two of
// one id in a drawing (a stroke split or twinned by its brush's finishing) are told apart again by strokeIds.
const STROKE_ID = /^s[a-z0-9]{4,12}$/;
let strokeIdN = 0;
const freshStrokeId = () => 's' + (Date.now() % 1679616).toString(36).padStart(4, '0') + ((Math.random() * 46656 | 0) + 46656 * (++strokeIdN % 36)).toString(36).slice(-4);
const freshIds = list => list.map(x => ({ ...x, id: freshStrokeId() }));
// a stroke or path read with no id: one from its content, so an old file opened twice gives its strokes the same ids
// (and so the same random draws) until it is saved with them; a twin of the same content is told apart by a count
function stableStrokeId(x, seen) {
  const s = JSON.stringify([x.pts || x.nodes, x.w, x.brush, x.seed]);
  let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  let id = 's' + (h >>> 0).toString(36).padStart(7, '0').slice(0, 8), n = 0;
  while (seen.has(id)) id = 's' + (h >>> 0).toString(36).padStart(7, '0').slice(0, 8) + (++n).toString(36);
  return id;
}
function strokeIds(l) {
  const seen = new Set();
  for (const k of ['strokes', 'paths']) for (const x of Array.isArray(l && l[k]) ? l[k] : []) {
    if (!x || typeof x !== 'object') continue;
    if (!STROKE_ID.test(x.id || '') || seen.has(x.id)) x.id = freshStrokeId();
    seen.add(x.id);
  }
  return l;
}
// a stroke's own 3D placement (its piece, before the 3D modifiers): z depth in px, tilt and turn in degrees, s size in %;
// none when all are as they were
function cleanD3(d) {
  if (!d || typeof d !== 'object') return undefined;
  const n = (v, lo, hi, def) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : def);
  const o = { z: n(d.z, -10000, 10000, 0), tilt: n(d.tilt, -180, 180, 0), turn: n(d.turn, -180, 180, 0), s: n(d.s, 1, 1000, 100) };
  return o.z || o.tilt || o.turn || o.s !== 100 ? o : undefined;
}
// The points of a stroke that are sound, by number. A damaged number takes its point with it (alone it would make every later x a
// y); so does one that is `far` from the middle of the stroke: along a line of a million widths a brush never comes to an end,
// and the page with it (no hand-drawn one is a fifth as long: its brush would have stopped there too)
function pointsKept(p, far) {
  const on = [], mid = v => v.sort((a, b) => a - b)[(v.length - 1) >> 1];
  for (let i = 0; 2 * i + 1 < p.length; i++) if (Number.isFinite(p[2 * i]) && Number.isFinite(p[2 * i + 1])) on.push(i);
  if (far === Infinity || on.every(i => Math.abs(p[2 * i] - p[2 * on[0]]) <= far && Math.abs(p[2 * i + 1] - p[2 * on[0] + 1]) <= far)) return on;
  const x = mid(on.map(i => p[2 * i])), y = mid(on.map(i => p[2 * i + 1]));
  return on.filter(i => Math.abs(p[2 * i] - x) <= far && Math.abs(p[2 * i + 1] - y) <= far);
}
function cleanStrokes(arr) {
  const seen = new Set();
  return (Array.isArray(arr) ? arr : []).filter(st => st && Array.isArray(st.pts) && st.pts.length >= 2)
        .map(st => {
          const p = st.pts.map(v => fileNum(v, NaN)), w = clamp(+st.w || 1, SIZE_LEAST, 1e9), on = pointsKept(p, typeof st.brush === 'string' ? w * 2e5 : Infinity), o = { w, pts: on.flatMap(i => [p[2 * i], p[2 * i + 1]]) };
          o.id = STROKE_ID.test(st.id || '') && !seen.has(st.id) ? st.id : stableStrokeId(st, seen); seen.add(o.id);
          const d3 = cleanD3(st.d3); if (d3) o.d3 = d3;
          if (st.s) o.s = 1;
          if (st.traced) o.traced = 1;
          if (st.fit) o.fit = 1;
          if (st.thread) o.thread = 1;
          if (st.rt) o.rt = 1;
          if (st.fl) o.fl = 1;
          if (st.neg) o.neg = 1;
          if (st.pc) o.pc = 1;
          if (typeof st.sty === 'string' && /^[\w.|-]{1,80}$/.test(st.sty)) o.sty = st.sty;
          if (Array.isArray(st.fin) && st.fin.length === 2 && st.fin.every(v => v === null || v === 'flick' || v === 'stop')) o.fin = st.fin.slice();      // Snap: how the stroke was finished
          if (st.cr > 0) o.cr = clamp(+st.cr, 0.01, 20);
          if (typeof st.sg === 'string' && SG_OK.test(st.sg)) o.sg = st.sg;      // the groups it is in (app-strokegroups.js)
          if (Number.isInteger(st.di) && st.di >= 0) o.di = st.di;                 // its place in the seed deck, kept when it was moved in the stack
          if (st.fg > 0 && FILL_CYCLE.includes(st.fm)) { o.fg = +st.fg; o.fm = st.fm; }
          if (['thread', 'spindle', 'body', 'thorn', 'claw', 'web', 'carve', 'bare', 'bundle', 'pad', 'via', 'ring', 'plane', 'scroll', 'twist', 'wave', 'hoop', 'frame', 'arch', 'spear', 'knot', 'husk', 'basket', 'post', 'shard', 'spike', 'plate', 'panel', 'strut', 'joint', 'vents'].includes(st.kind)) o.kind = st.kind;
          if (typeof st.brush === 'string') { o.brush = st.brush.slice(0, 24); o.s = 1; o.seed = +st.seed || 1; }
          if (o.brush === 'cybertrace') { o.brush = 'cybersigil'; o.pc = 1; }      // 'Cyber sigil — precise' is now a switch on Cyber sigil, kept by the stroke
          if (st.nib === 'flat') { o.nib = 'flat'; o.a = +st.a || 0; }
          if (Array.isArray(st.pr) && st.pr.length === st.pts.length / 2) o.pr = on.map(i => clamp(+st.pr[i] || 1, 0.05, 3));
          if ((o.brush === 'tatreez' || o.brush && st.tz) && typeof tzClean === 'function') o.tz = tzClean(st.tz) || { op: 'stitch', thread: 0 };      // a Tatreez stroke: what it is (app-tatreez.js); none said: a stitch in the first thread
          return o;
        }).filter(o => o.pts.length);
}
// a baked Growth part's tag: { kind, profile: { type, h, w, along: [4 numbers] | line: [even count of numbers] } }
function cleanGrowTag(g) {
  if (!g || typeof g !== 'object' || !['blade', 'thorn', 'bone', 'rib', 'rim', 'hole'].includes(g.kind)) return null;
  const p = g.profile;
  if (!p || typeof p !== 'object' || !['tube', 'ridge', 'blade', 'knob', 'hole'].includes(p.type) || !Number.isFinite(+p.h) || !Number.isFinite(+p.w)) return null;
  const nums = a => Array.isArray(a) && a.every(v => Number.isFinite(+v)) ? a.map(Number) : null;
  const out = { kind: g.kind, profile: { type: p.type, h: +p.h, w: +p.w } };
  if (nums(p.along) && p.along.length === 4) out.profile.along = nums(p.along);
  else if (nums(p.line) && p.line.length >= 4 && p.line.length % 2 === 0) out.profile.line = nums(p.line).slice(0, 20000);
  else return null;
  return out;
}
// (a path's id and its 3D placement, as a stroke's: cleanStrokes)
const pathIdOf = (pt, seen) => { const id = STROKE_ID.test(pt.id || '') && !seen.has(pt.id) ? pt.id : stableStrokeId(pt, seen), d3 = cleanD3(pt.d3); seen.add(id); return d3 ? { id, d3 } : { id }; };
function cleanPaths(arr) {
  const seen = new Set();
  return (Array.isArray(arr) ? arr : []).filter(pt => pt && Array.isArray(pt.nodes) && pt.nodes.filter(isObj).length >= 2).map(pt => ({
        ...pathIdOf(pt, seen),
        closed: pt.closed !== false,
        ...(pt.cut ? { cut: true } : {}),
        ...(pt.guide ? { guide: true, ext: Number.isFinite(+pt.ext) ? +pt.ext : 0.3 } : {}),
        ...(pt.fill ? { fill: true } : {}),
        ...(pt.dir ? { dir: true } : {}),      // (from a font whose outlines overlap: its own direction says ink or hole)
        ...(typeof pt.sg === 'string' && SG_OK.test(pt.sg) ? { sg: pt.sg } : {}),
        ...(cleanGrowTag(pt.grow) ? { grow: cleanGrowTag(pt.grow) } : {}),      // (a part baked from Growth: its kind and height profile)
        ...(pt.paintGroup ? { paintGroup: String(pt.paintGroup).slice(0, 24) } : {}),
        ...(pt.paint && Array.isArray(pt.paint) ? { paint: pt.paint.filter(st => st && Array.isArray(st.pts)).map(st => ({ w: +st.w || 0.5, neg: !!st.neg, pts: st.pts.filter(q => Array.isArray(q)).map(q => [+q[0] || 0, +q[1] || 0]), ...(Array.isArray(st.ws) && st.ws.length === st.pts.length ? { ws: st.ws.map(v => Math.max(SIZE_LEAST, +v || SIZE_LEAST)) } : {}), ...(st.group !== undefined ? { group: String(st.group).slice(0, 24) } : {}) })) } : {}),
        ...(pt.fill && Array.isArray(pt.seed) && pt.seed.length === 2 ? { seed: [+pt.seed[0] || 0, +pt.seed[1] || 0] } : {}),
        nodes: pt.nodes.filter(isObj).map(n => {
          const x = fileNum(n.x, 0), y = fileNum(n.y, 0);
          return { x, y, ix: fileNum(n.ix, x), iy: fileNum(n.iy, y), ox: fileNum(n.ox, x), oy: fileNum(n.oy, y), c: n.c !== false };
        }),
      }));
}

// A brush read from a file, kept raw: params are type-checked (finite numbers; an option param one of its options) but
// never clamped to the node's range (only kept inside a wide safety band around it, Locks.band), a missing param stays missing (each engine's paramsOf gives its own default), and
// a node type this engine does not know is kept with its params. Each stroke's
// engine reads the brush against its own NODE_DEFS when it draws (Locks.brushFor: unknown nodes left out and bridged,
// missing params defaulted by paramsOf). (BR.sanitizeBrush clamped, which redrew e.g. the Ribcage preset's outline line
// 0.0065 as 0.01 after every load.)
// The Wildstyle preset brush (wildstyle.js: its nodes are plugged into every engine by Locks' wire, like geonodes.js),
// a fresh copy each time so a project never shares the table.
function tzBrushes() { return typeof TGTatreez !== 'undefined' && TGTatreez.BRUSHES ? JSON.parse(JSON.stringify(TGTatreez.BRUSHES)) : []; }
function wildBrushes() { return typeof TGWild !== 'undefined' && TGWild.BRUSHES ? JSON.parse(JSON.stringify(TGWild.BRUSHES)) : []; }
// Liquid's preset before brushVersion 42, as its node ids, types, settings and wires (x, y and settings left at their
// defaults do not count): a project's Liquid that still is this was never changed by hand
const LIQUID_V1 = { n1: ['stroke', {}], n2: ['smooth', { amount: 0.45 }], n3: ['pressure', { amount: 0.4 }], n4: ['swell', { amount: 0.5, length: 4 }],
  n5: ['bulb', { size: 1.2, length: 0.6 }], n6: ['blobs', { size: 1, blend: 0.15 }], n11: ['branches', { spacing: 3.4, length: 0.75, angle: 85, curl: 0, side: 'alternate', vary: 0.7, taper: 0.25 }],
  n12: ['bulb', { size: 1.5, length: 0.5, which: 'end' }], n13: ['blobs', { size: 0.85, blend: 0.15 }], n7: ['ends', { which: 'both' }],
  n8: ['droplets', { spread: 0.5, size: 0.45, vary: 0.6, count: 2, chance: 0.4 }], n9: ['blobs', { size: 1, blend: 0.15 }], n10: ['output', {}] };
const LIQUID_V1_LINKS = 'n1>n2 n2>n3 n3>n4 n4>n5 n5>n6 n2>n11 n11>n12 n12>n13 n1>n7 n7>n8 n8>n9 n6>n10 n13>n10 n9>n10';
function liquidIsV1(b) {
  if (!b || !Array.isArray(b.nodes) || b.nodes.length !== Object.keys(LIQUID_V1).length) return false;
  for (const n of b.nodes) {
    const v = Object.prototype.hasOwnProperty.call(LIQUID_V1, n.id) ? LIQUID_V1[n.id] : null, def = v && BR.NODE_DEFS[v[0]];
    if (!v || n.type !== v[0] || !def) return false;
    for (const k in def.params) { const want = k in v[1] ? v[1][k] : def.params[k].def, got = n.params && k in n.params ? n.params[k] : def.params[k].def; if (got !== want) return false; }
  }
  return (b.links || []).map(l => l.from + '>' + l.to).sort().join(' ') === LIQUID_V1_LINKS.split(' ').sort().join(' ');
}
let liquidRelock = false;      // (set while a project is read: its Liquid took the new preset)
function rawBrush(b) {
  if (!b || typeof b.id !== 'string' || !Array.isArray(b.nodes) || !Array.isArray(b.links)) return null;
  const nodes = [];
  for (const n of b.nodes) {
    if (!n || typeof n.id !== 'string' || typeof n.type !== 'string' || !/^[\w-]{1,40}$/.test(n.type)) continue;
    const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
    const def = has(BR.NODE_DEFS, n.type) ? BR.NODE_DEFS[n.type] : null, params = {}, src = n.params && typeof n.params === 'object' ? n.params : {};
    for (const k of Object.keys(src)) {
      if (!/^[\w-]{1,40}$/.test(k)) continue;
      const d = def && has(def.params, k) ? def.params[k] : null, v = src[k];
      if (d && d.kind === 'shape') { const c = typeof TGArtBrush !== 'undefined' ? TGArtBrush.cleanShape(v) : null; if (c) params[k] = c; }      // (a saved outline: Shape along stroke, artbrush.js)
      else if (d && d.options) { if (d.options.includes(v) || (typeof v === 'string' && v.length <= 40)) params[k] = v; }      // (an option this engine does not list is kept raw: a locked stroke's engine may have it; brushFor filters per engine)
      else if (d) { if (v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(+v)) params[k] = Locks.band(d, +v); }      // (raw, but inside the safety band: a wild value cannot hang a draw loop)
      else if (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'string' && v.length <= 40) params[k] = v;      // (a param this engine does not know: kept as it is)
    }
    nodes.push({ id: n.id.slice(0, 12), type: n.type, x: +n.x || 0, y: +n.y || 0, params });
  }
  if (!nodes.some(n => n.type === 'stroke') || !nodes.some(n => n.type === 'output')) return null;
  const ids = new Set(nodes.map(n => n.id));
  const links = b.links.filter(l => l && ids.has(l.from) && ids.has(l.to) && l.from !== l.to).map(l => ({ from: l.from, to: l.to }));
  return { id: b.id.slice(0, 24), name: String(b.name || 'Brush').slice(0, 40), nodes, links };
}

// A picture's mask read from a file: parts of a known kind, in order (the first one adds), each value clamped; null when
// no part is left. An old file's depthMask { near, far, feather } becomes one depth part.
function cleanMask(m, oldDepth, n) {
  const parts = [], src = m && typeof m === 'object' && Array.isArray(m.parts) ? m.parts : oldDepth && typeof oldDepth === 'object' ? [{ kind: 'depth', ...oldDepth }] : [];
  for (const p of src.slice(0, 32)) {
    if (!p || typeof p !== 'object') continue;
    const op = parts.length && ['add', 'subtract', 'intersect'].includes(p.op) ? p.op : 'add';
    if (p.kind === 'depth') parts.push({ kind: 'depth', near: n(p.near, 0, 1, 1), far: n(p.far, 0, 1, 0.5), feather: n(p.feather, 0, 0.5, 0.05), op });
    else if (p.kind === 'cutout') parts.push({ kind: 'cutout', op });
    else if (p.kind === 'select' && typeof p.id === 'string' && /^[\w-]{1,40}$/.test(p.id)) {
      const pts = (Array.isArray(p.points) ? p.points : []).slice(0, 64).filter(q => q && Number.isFinite(+q.x) && Number.isFinite(+q.y)).map(q => ({ x: n(q.x, 0, 1, 0), y: n(q.y, 0, 1, 0), on: q.on !== false }));
      const box = Array.isArray(p.box) && p.box.length === 4 && p.box.every(v => Number.isFinite(+v)) ? p.box.map(v => n(v, 0, 1, 0)) : null;
      parts.push({ kind: 'select', id: p.id, points: pts, ...(box ? { box } : {}), op });
    }
  }
  if (!parts.length) return null;
  const s = m && typeof m === 'object' ? m : {};
  return { parts, grow: n(s.grow, -50, 50, 0), feather: n(s.feather, 0, 50, 0), invert: !!s.invert };

}
// a saved growth (growth.js): a known look, an integer seed, each known part's settings as finite numbers; unknown parts dropped
function cleanGrowth(g, n) {
  if (!g || typeof g !== 'object' || typeof TGGrowth === 'undefined') return null;
  const out = { preset: TGGrowth.PRESETS[g.preset] ? g.preset : 'bone', seed: Number.isFinite(+g.seed) ? (+g.seed | 0) : 1, off: !!g.off, parts: {} };
  const ps = g.parts && typeof g.parts === 'object' ? g.parts : {};
  for (const k in TGGrowth.DEFAULTS) {
    const d = TGGrowth.DEFAULTS[k], p = ps[k] && typeof ps[k] === 'object' ? ps[k] : null;
    out.parts[k] = { on: !!(p && p.on) };
    for (const s in d) if (s !== 'on') out.parts[k][s] = p ? n(p[s], -100, 100, d[s]) : d[s];
  }
  return out;
}
// The modifier stack (app-stack.js): Layer Style effects as layerfx.js cleans them, and Typegen's own effects as modifiers,
// their settings under one key (Colour & blur: a, Material: m, Growth: g), cleaned as the layer's own are.
// (Array, Mirror, Solidify and every other LMOD modifier, app-layermods.js and app-layermods-blender.js: settings under v,
// known to the stack through lmodOf, so one added there needs nothing here)
const STACK_LOOKS = new Proxy({ adj: 'a', material: 'm', growth: 'g', volume: 'v', render: 'v' }, { get: (o, k) => (typeof k !== 'string' ? o[k] : o[k] || (typeof lmodOf === 'function' && lmodOf(k) ? 'v' : TGDeform3D.TYPES.includes(k) ? 'v' : undefined)) });
const STACK_MAX = 128;      // (a file with more is cut here, so nothing adds past it: stkFull, app-stack.js)
function cleanStackList(list) {
  const out = [];
  for (let s of Array.isArray(list) ? list : []) {
    if (out.length >= STACK_MAX) break;
    if (!s || typeof s !== 'object') continue;
    if (typeof lmodLegacy === 'function') s = lmodLegacy(s);      // (modifiers that became others: app-layermods.js)
    const key = STACK_LOOKS[s.type];
    if (!key) { const c = TGLayerFx.cleanStack([s])[0]; if (c) out.push(c); continue; }
    if (s.type === 'volume') { out.push(...rmSplit(s)); continue; }      // (an old rendered Volume: Volume + Render, app-rendermod.js)
    if (s.type === 'render') { out.push({ type: 'render', on: s.on !== false, v: rmClean(s.v) }); continue; }
    if (TGDeform3D.TYPES.includes(s.type)) { out.push({ type: s.type, on: s.on !== false, v: TGDeform3D.clean(s.type, s.v) }); continue; }      // (the 3D modifiers, app-mods3d.js)
    if (typeof lmodOf === 'function' && lmodOf(s.type)) { out.push({ type: s.type, on: s.on !== false, v: lmodOf(s.type).clean(s.v) }); continue; }
    const o = {};
    cleanLook({ [s.type]: s[key] }, o);
    const v = o[s.type];
    if (!v) continue;
    delete v.off;
    const c = { type: s.type, on: s.on !== false, [key]: v };
    if (s.type === 'growth' && isHex(s.color)) c.color = s.color;
    out.push(c);
  }
  return out;
}
/* ----- the looks a layer may carry (app-kinds.js), checked on load in this order ----- */
const LAYER_ID = /^[\w-]{1,40}$/, flag = v => (v ? true : undefined), isObj = v => !!v && typeof v === 'object';
const planeOk = p => !!p && ['a', 'b', 'c'].every(k => Number.isFinite(+p[k])), planeClean = (p, n) => ({ a: n(p.a, -50, 50, 0), b: n(p.b, -50, 50, 0), c: n(p.c, -50, 50, 0) });
const onLayer = v => isObj(v) && typeof v.layer === 'string' && LAYER_ID.test(v.layer);      // (a look that names another layer)
defineLook('color', { plain: true, clean: v => (isHex(v) ? v : undefined) });
defineLook('blend', { raster: 'keep', clean: v => (BLEND_IDS.includes(v) ? v : undefined) });
defineLook('clip', { raster: 'keep', clean: flag });
defineLook('flipX', { plain: true, clean: flag });
defineLook('flipY', { plain: true, clean: flag });
for (const k of ['rot', 'skx', 'sky']) defineLook(k, { plain: true, clean(v) { v = +v; return Number.isFinite(v) && v ? (k === 'rot' ? ((v % 360) + 360) % 360 : clamp(v, -80, 80)) : undefined; } });      // (a box's turn and slant, degrees)
defineLook('warp', { plain: true, clean: v => (Array.isArray(v) && v.length === 8 && v.every(x => Number.isFinite(+x)) && v.some(x => +x) ? v.map(x => clamp(+x, -4000, 4000)) : undefined) });      // (free distort: each corner's pull)
defineLook('mesh', { plain: true, clean: v => (Array.isArray(v) && v.length === 32 && v.every(x => Number.isFinite(+x)) && v.some(x => +x) ? v.map(x => clamp(+x, -3, 3)) : undefined) });      // (warp: the 4 × 4 grid's pull, app-transform.js)
// Layer Style (layerfx.js): element and layer styles. A file saved before them carries its shadow / outline over into layer scope.
defineLook('fx', { raster: 'live', plain: (v, l) => !fxOn(l), clean(v, l) {
  const fx = isObj(v) ? { element: TGLayerFx.clean(v.element), layer: TGLayerFx.clean(v.layer) } : { element: [], layer: TGLayerFx.clean(TGLayerFx.fromOld(l.shadow, l.outline)) };
  const stack = isObj(v) ? cleanStackList(v.stack) : [];
  if (stack.length) fx.stack = stack;
  return fx.element.length || fx.layer.length || stack.length ? fx : undefined;
} });
defineLook('fill', { raster: 'live', plain: v => v >= 1, clean: v => (Number.isFinite(+v) && +v < 1 ? clamp(+v, 0, 1) : undefined) });      // (fill opacity: fades the content, not its styles)
defineLook('bg', { plain: true, clean: (bg, l, n) => (!isObj(bg) ? undefined : { on: !!bg.on, color: isHex(bg.color) ? bg.color : '#ecffc4', opacity: n(bg.opacity, 0, 1, 1), area: ['box', 'text', 'lines'].includes(bg.area) ? bg.area : 'text',      // a text layer's background (TEXT_BG_DEF in app-text.js)
  shape: ['rect', 'slant', 'ellipse', 'burst'].includes(bg.shape) ? bg.shape : 'rect', amt: n(bg.amt, 0, 1, 0.5), padX: n(bg.padX, -20, 50, 0.3), padY: n(bg.padY, -20, 50, 0.15), radius: n(bg.radius, 0, 50, 0.2),
  line: n(bg.line, 0, 5, 0), lineColor: isHex(bg.lineColor) ? bg.lineColor : '#111111', dropX: n(bg.dropX, -10, 10, 0), dropY: n(bg.dropY, -10, 10, 0), dropColor: isHex(bg.dropColor) ? bg.dropColor : '#111111' }) });
defineLook('adj', { raster: 'live', plain: a => !!a.off, clean: (a, l, n) => (!isObj(a) ? undefined : { off: !!a.off, brightness: n(a.brightness, 0, 300, 100), contrast: n(a.contrast, 0, 300, 100), saturate: n(a.saturate, 0, 300, 100),
  hue: n(a.hue, -180, 180, 0), blur: n(a.blur, 0, 10, 0), grayscale: n(a.grayscale, 0, 100, 0), invert: n(a.invert, 0, 100, 0) }) });
const TAR_KEYS = ['fibres', 'strands', 'drips', 'splash', 'web', 'gravity', 'texture', 'seed'];
const MATERIALS = ['none', 'chrome', 'liquid', 'plastic', 'polycarbon', 'acrylic', 'pencil', 'gel', 'bone', 'gold', 'brushed', 'patina', 'carpaint', 'marble', 'walnut', 'jade', 'leather', 'concrete', 'rock', 'velvet', 'tar', 'charcoal', 'balloon'];
defineLook('material', { plain: m => m.type === 'none' || !!m.off, clean(m, l, n) {
  if (!isObj(m) || !MATERIALS.includes(m.type)) return undefined;
  const d = LT.newMaterial(), out = { type: m.type, off: !!m.off };
  for (const k in d) if (k !== 'type') out[k] = typeof d[k] === 'number' ? n(m[k], -10, 10, d[k]) : typeof d[k] === 'boolean' ? !!m[k] : isHex(m[k]) ? m[k] : d[k];
  if (m.type === 'rock') {
    const p = TGMaterial.PRESETS.rock;
    for (const k of ['depth', 'scale', 'fissures', 'grit', 'chips']) out[k] = n(m[k], 0, Infinity, p[k]);
    out.rockSeed = Math.round(n(m.rockSeed, 0, Infinity, p.rockSeed));
    out.tint = isHex(m.tint) ? m.tint : p.tint;
    out.light = n(m.light, -Infinity, Infinity, p.light);
  }
  if (m.type === 'charcoal' || m.type === 'balloon') Object.assign(out, LT.surfaceMaterialSettings(m));
  if (m.glow !== undefined) out.glow = n(m.glow, 0, 1, 0.5);                      // (gel's glow)
  for (const k of TAR_KEYS) if (m[k] !== undefined) out[k] = n(m[k], 0, k === 'seed' ? 999 : 1, TGMaterial.PRESETS.tar[k]);      // (tar's goo: material.js tarShape)
  if (isObj(m.stipple)) out.stipple = { on: !!m.stipple.on, dot: n(m.stipple.dot, 0, 1, 0.6), contrast: n(m.stipple.contrast, 0.3, 3, 1) };
  if (isObj(m.detail)) out.detail = { pits: n(m.detail.pits, 0, 1, 0), wrinkles: n(m.detail.wrinkles, 0, 1, 0), scratches: n(m.detail.scratches, 0, 1, 0) };      // (baked Growth's surface detail)
  return out;
} });
defineLook('growth', { clean: (v, l, n) => cleanGrowth(v, n) || undefined });      // parts grown from the layer's skeleton (growth.js)
defineLook('mask', { plain: true, clean: (v, l, n) => cleanMask(v, l.depthMask, n) || undefined });      // a picture's mask (app-vision.js); depthMask: how a depth mask was saved before
defineLook('relight', { plain: true, clean(rl, l, n) {                  // a picture's light (app-vision.js)
  if (!isObj(rl)) return undefined;
  const out = { on: !!rl.on, type: rl.type === 'point' ? 'point' : 'sun', angle: n(rl.angle, -10, 10, -0.8), height: n(rl.height, 0.05, 1.57, 0.87), x: n(rl.x, -1, 2, 0.3), y: n(rl.y, -1, 2, 0.3),
    strength: n(rl.strength, 0, 2, 0.6), colour: isHex(rl.colour) ? rl.colour : '#ffffff', ambient: n(rl.ambient, 0, 1, 0.35) };
  for (const [k, lo, hi] of [['shadows', 0, 1], ['softness', 0, 1], ['relief', 0.25, 6], ['detail', 0, 1], ['delight', 0, 1]]) if (rl[k] !== undefined) out[k] = n(rl[k], lo, hi, RELIGHT_DEF[k]);      // (added later: absent in older files, the defaults then)
  if (isObj(rl.found)) out.found = { angle: n(rl.found.angle, -10, 10, -0.8), height: n(rl.found.height, 0, 1.57, 0.87) };
  return out;
} });
defineLook('lightFrom', { plain: true, clean: v => (isObj(v) ? { on: !!v.on } : undefined) });      // (a text or drawing lit like the picture below)
defineLook('occlude', { plain: true, clean: (v, l, n) => (onLayer(v) && planeOk(v.plane) ? { layer: v.layer, plane: planeClean(v.plane, n) } : undefined) });      // text on a surface, hidden where the picture is nearer (app-vision.js)
defineLook('plane', { clean(v, l, n) {                                  // laid on a photo's surface (app-depthfx.js)
  if (!onLayer(v) || !planeOk(v.plane)) return undefined;
  const out = { layer: v.layer, plane: planeClean(v.plane, n), occlude: !!v.occlude };
  if (+v.d0 > 0) out.d0 = n(v.d0, 1e-6, 1e6, 1);
  return out;
} });
defineLook('behind', { clean: (v, l, n) => (onLayer(v) ? { layer: v.layer, near: n(v.near, 0, 1, 1), far: n(v.far, 0, 1, 0.5), feather: n(v.feather, 0, 0.5, 0.05), on: v.on !== false } : undefined) });      // hidden behind a photo's nearer part (app-depthfx.js)
defineLook('depthOff', { plain: true, clean: v => (v === true ? true : undefined) });      // (Depth effects off: everything depth-driven on it kept but not drawn, app-depthfx.js)
defineLook('seeThru', { plain: true, clean: (st, l, n) => (isObj(st) && typeof st.src === 'string' && /^[\w-]{1,60}$/.test(st.src) ? { src: st.src, tol: n(st.tol, 0, 60, 6), solid: n(st.solid, 0, 1, 0) } : undefined) });      // a see-through result: its original picture and settings (app-seethru.js)
defineLook('tzLook', { raster: 'bake', clean: (v, l, n) => (typeof tzLookClean === 'function' ? tzLookClean(v) : undefined) });      // (a Tatreez layer's look: Chart or Stitched, cloth and thread settings, app-tatreez.js)
defineLook('wildLook', { clean: v => (['ink', 'acid', 'chrome'].includes(v) ? v : undefined) });      // (a drawing layer's Wildstyle look, app-wild.js)
defineLook('wildParts', { plain: true, clean(v) { if (!isObj(v)) return undefined; const wp = {}; for (const k of ['flares', 'slabs', 'cuts', 'halo']) if (v[k] === false) wp[k] = false; return Object.keys(wp).length ? wp : undefined; } });      // (the look's parts turned off)
defineLook('userMask', { raster: 'keep', clean: v => cleanUserMask(v) || undefined });      // a layer mask (app-layermask.js)
// (these three are read where what they depend on is known: layerIn, cleanDesign)
defineLook('adjust', {});               // an adjustment layer's settings (app-adjust.js)
defineLook('group', { raster: 'keep', plain: true });      // its layer group (app-groups.js)
defineLook('gHid', { plain: true });    // hidden by its group
defineLook('pin', { raster: 'keep', plain: true, clean: flag });      // kept on its artboard wherever its middle is (app-boards.js)
// Design mode's layers read from a file, every value checked. A canvas saved before layers ({ cells, strokes, paths })
// becomes one ink layer.
// A text layer's optional settings (an installed font's style, paragraph, Dynamic Text), each checked; only those set.
function textExtras(l, box = l) {
  const o = {}, n = (k, a, b) => { const v = +l[k]; if (Number.isFinite(v) && v) o[k] = Math.min(b, Math.max(a, v)); };
  if (typeof l.style === 'string' && l.style) o.style = l.style.slice(0, 60);
  n('wordGap', -0.5, 4);
  if (l.dir === 'ltr' || l.dir === 'rtl') o.dir = l.dir;      // (none: Auto, app-text-rtl.js)
  // Photoshop's Character panel: the letters' width and height (1: as the font has them), baseline shift (units), capitals,
  // super / subscript, rules, faux bold, kerning and ligatures off, OpenType features that are off by default
  for (const k of ['hs', 'vs']) if (Number.isFinite(+l[k]) && +l[k] > 0 && +l[k] !== 1) o[k] = Math.min(10, Math.max(0.05, +l[k]));
  n('shift', -2000, 2000);
  if (l.caps === 'all' || l.caps === 'small') o.caps = l.caps;
  if (l.script === 'super' || l.script === 'sub') o.script = l.script;
  for (const k of ['under', 'strike', 'fauxB', 'nokern', 'noliga']) if (l[k]) o[k] = true;
  if (Array.isArray(l.ot)) { const ot = [...new Set(l.ot.filter(t => typeof t === 'string' && /^[a-z0-9]{4}$/.test(t)))].slice(0, 24); if (ot.length) o.ot = ot; }
  n('jitRot', 0, 180); n('jitShift', 0, 2); n('jitSize', 0, 0.95); n('jitSeed', 0, 99999);
  if (Array.isArray(l.spans)) { const spans = textSpansClean(l.spans, String(l.text == null ? '' : l.text).length); if (spans.length) o.spans = spans; }      // (letters with settings of their own, app-text.js)
  if (Array.isArray(l.mix)) { const mix = l.mix.filter(f => typeof f === 'string' && f).slice(0, 12).map(f => f.slice(0, 120)); if (mix.length) { o.mix = mix; n('mixSeed', 0, 99999); } }      // (mixed fonts)
  if (l.echoN >= 1) { o.echoN = Math.min(40, Math.round(+l.echoN) || 1); n('echoX', -2000, 2000); n('echoY', -2000, 2000); if (Number.isFinite(+l.echoFade) && l.echoFade != null) o.echoFade = Math.min(1, Math.max(0, +l.echoFade)); if (l.echoLine) o.echoLine = true; }
  if (!box.bw) return o;
  n('indentL', 0, 2000); n('indentR', 0, 2000); n('indentFirst', -2000, 2000); n('spaceBefore', 0, 2000); n('spaceAfter', 0, 2000);
  if (l.hyphenate) o.hyphenate = true;
  if (l.hang) o.hang = true;
  if (l.valign === 'middle' || l.valign === 'bottom') o.valign = l.valign;
  if (l.pv) o.pv = 1;
  if (box.bh && ['block', 'circle', 'arch', 'bow', 'wave', 'spiral', 'stair', 'warp'].includes(l.shape)) {
    o.shape = l.shape; n('lineGap', -1, 4);
    if (l.pathPos === 'center' || l.pathPos === 'below') o.pathPos = l.pathPos;
    if (l.shape === 'wave') n('waves', 0.25, 12);
    if (l.shape === 'spiral') n('turns', 1, 12);
    if (l.shape === 'warp') { if (['disc', 'pinch', 'rise', 'fall', 'flag', 'dome', 'bridge', 'stack'].includes(l.warp)) o.warp = l.warp; n('warpAmt', 0.05, 1); if (l.warp === 'stack') n('warpSeed', 0, 99999); }
    if (l.shape === 'block') {
      if (['stretch', 'letters', 'space'].includes(l.blockFill)) o.blockFill = l.blockFill;
      if (l.emph) o.emph = true;
      if (['taper', 'taper-down', 'bulge', 'pinch'].includes(l.bend)) { o.bend = l.bend; n('bendAmt', 0.01, 0.9); }
    }
  }
  if (l.repeat) o.repeat = true;
  return o;
}
// an artboard's layout grid read from a file (app-guides.js), or null
function cleanLayout(L) {
  if (!L || typeof L !== 'object') return null;
  const n = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : 0));
  const m = Array.isArray(L.m) && L.m.length === 4 ? L.m.map(v => n(v, 0, 4000)) : [0, 0, 0, 0];
  const o = { cols: Math.round(n(L.cols, 1, 200)), colGut: n(L.colGut, 0, 4000), rows: Math.round(n(L.rows, 1, 200)), rowGut: n(L.rowGut, 0, 4000), m };
  if (+L.base > 0) { o.base = n(L.base, 0.01, 4000); o.baseOff = n(L.baseOff, 0, 4000); }
  return o;
}
function cleanDesign(od) {
  const num = fileNum, txt = (v, d) => typeof v === 'string' ? v.slice(0, 40) : d;
  const d = newDesign();
  if (isHex(od.bg) || od.bg === 'transparent') d.bg = od.bg;
  if (Array.isArray(od.swatches)) d.swatches = od.swatches.filter(isHex).slice(0, 96);
  if (od.swatchNames && typeof od.swatchNames === 'object') for (const h in od.swatchNames) if (isHex(h) && (d.swatches || []).includes(h) && typeof od.swatchNames[h] === 'string') (d.swatchNames = d.swatchNames || {})[h] = od.swatchNames[h].slice(0, 30);
  if (od.light && typeof od.light === 'object') d.light = TGLayerFx.cleanLight(od.light);      // the global light of Layer Style
  if (od.world && typeof od.world === 'object') d.world = TGRender.cleanWorld(od.world);      // the world Rendered Volumes reflect (app-volrender.js)
  if (od.render && typeof od.render === 'object') d.render = TGRender.cleanRender(od.render);
  if (Array.isArray(od.boards)) d.boards = od.boards.slice(0, 20000).filter(b => b && typeof b === 'object').map(b => ({      // artboards: a box in units, a name, size lock
    id: typeof b.id === 'string' && /^[\w-]{1,40}$/.test(b.id) ? b.id : layerId('B'), name: txt(b.name, 'Artboard'),
    x: num(b.x, 0), y: num(b.y, 0), w: clamp(num(b.w, 36), 1 / 30, 4000), h: clamp(num(b.h, 36), 1 / 30, 4000), locked: !!b.locked, ...(/^(red|orange|yellow|green|blue|violet|grey)$/.test(b.color) ? { color: b.color } : {}), ...(b.clip === false ? { clip: false } : {}), ...(b.folded === true ? { folded: true } : {}), ...(cleanLayout(b.layout) ? { layout: cleanLayout(b.layout) } : {}), ...(TGPrintMeta.clean(b.print) ? { print: TGPrintMeta.clean(b.print) } : {}) }));      // print: units, dpi, bleed, safe zone (app-boards.js)
  if (Array.isArray(od.guides)) d.guides = od.guides.slice(0, 1000).filter(g => g && (g.axis === 'x' || g.axis === 'y') && Number.isFinite(+g.at))      // guides (app-guides.js)
    .map(g => ({ id: typeof g.id === 'string' && /^[\w-]{1,40}$/.test(g.id) ? g.id : layerId('G'), axis: g.axis, at: num(g.at, 0) }));
  if (!Array.isArray(od.layers)) { d.layers = [{ ...newInkLayer('Layer 1'), ...kindHook({ kind: 'ink' }, 'read', { num, txt }, od) }]; d.active = d.layers[0].id; return d; }
  d.layers = [];
  const groups = cleanGroups(od.groups);      // layer groups (app-groups.js)
  if (groups.length) d.groups = groups;
  if (typeof od.pxsel === 'string' && PSEL.has(od.pxsel)) d.pxsel = od.pxsel;      // the pixel selection (app-select.js): this session's only
  const channels = cleanChannels(od.channels);      // saved selections
  if (channels.length) d.channels = channels;
  for (const l of od.layers.slice(0, 20000)) {      // (it was 200: undo, reopening and the autosave all read back through here, and lost every layer past it)
    if (!l || typeof l !== 'object') continue;
    const out = layerIn(l, num, txt);
    if (!out) continue;
    if (typeof l.group === 'string' && groups.some(g => g.id === l.group)) { out.group = l.group; if (l.gHid === true) out.gHid = true; }
    if (typeof l.board === 'string' && (d.boards || []).some(b => b.id === l.board)) out.board = l.board;
    d.layers.push(out);
  }
  if (!d.layers.some(l => l.kind === 'ink')) d.layers.push(newInkLayer('Layer ' + (d.layers.length + 1)));
  d.active = d.layers.some(l => l.id === od.active && l.kind === 'ink') ? od.active : d.layers.filter(l => l.kind === 'ink').pop().id;
  return d;
}
function deserialize(str) {
  const o = JSON.parse(str);
  // (any other JSON would open as an empty project and replace the autosave: only Typegen's own, or an old one without the mark)
  if (!o || typeof o !== 'object' || Array.isArray(o) || !(o.app === 'typegen' || (o.app == null && (o.glyphs && typeof o.glyphs === 'object' || o.design && typeof o.design === 'object'))))
    throw new Error('That file is not a Typegen project');
  const f = newFont();
  liquidRelock = false;
  if (typeof o.name === 'string') f.name = o.name.slice(0, 60);
  for (const k in f.metrics) if (Number.isFinite(+o.metrics?.[k])) f.metrics[k] = clamp(Math.round(+o.metrics[k]), 0, 40);
  f.metrics.ascent = Math.max(2, f.metrics.ascent);
  const s = o.style || {};
  if (['block', 'square', 'circle', 'diamond'].includes(s.shape)) f.style.shape = s.shape;
  f.style.roundInner = s.roundInner !== false;
  for (const k of ['radius', 'cellScale', 'width', 'slant', 'tracking']) if (Number.isFinite(+s[k])) f.style[k] = clamp(+s[k], -1000, 1000);
  for (const key in o.glyphs || {}) {
    const cp = +key, g = o.glyphs[key];
    if (!Number.isInteger(cp) || cp < 32 || cp > 0x10ffff || !g) continue;      // (all of Unicode: Go to character makes glyphs past U+FFFF, and undo reads back through here)
    f.glyphs[cp] = {
      adv: clamp(Math.round(+g.adv * 100) / 100 || 8, 0.5, 60),
      cells: cellsIn(g.cells),
      strokes: cleanStrokes(g.strokes),
      paths: cleanPaths(g.paths),
      label: typeof g.label === 'string' ? g.label.slice(0, 24) : undefined,
    };
  }
  if (Array.isArray(o.brushes)) {
    f.brushes = o.brushes.map(rawBrush).filter(Boolean);
    if (!(o.brushVersion >= 18)) {
      // The preset list was cut down to three. Old presets stay only if a stroke in this font still uses them.
      const old = ['liquid', 'liquidplain', 'blade', 'thorn', 'stem', 'metaball', 'sigil', 'beads', 'barbed', 'tribal', 'cybersigil', 'cybertrace'], used = new Set();
      for (const cp in f.glyphs) for (const st of f.glyphs[cp].strokes) if (st.brush) used.add(st.brush);
      // the three current presets are always refreshed; retired ones survive only while a stroke still uses them
      const current = BR.defaultBrushes().map(b => b.id);
      f.brushes = f.brushes.filter(x => !old.includes(x.id) || (used.has(x.id) && !current.includes(x.id)));
      for (const b of BR.defaultBrushes().reverse()) if (!f.brushes.some(x => x.id === b.id)) f.brushes.unshift(b);
    } else if (!(o.brushVersion >= 21)) {            // the Ironwork preset arrived in 19 and was reshaped in 20 and 21
      const b = BR.defaultBrushes().find(x => x.id === 'ironwork');
      f.brushes = f.brushes.filter(x => x.id !== b.id).concat([b]);
    }
    if (!(o.brushVersion >= 27)) {                   // the Wing blade preset arrived in 22 and was reshaped in 23, 25 and 26
      const b = BR.defaultBrushes().find(x => x.id === 'wingblade');
      f.brushes = f.brushes.filter(x => x.id !== b.id).concat([b]);
    }
    if (!(o.brushVersion >= 36)) {                   // the Outline sketch preset arrived in 28 and was reshaped in 29-31
      const b = BR.defaultBrushes().find(x => x.id === 'outlinesketch');
      f.brushes = f.brushes.filter(x => x.id !== b.id).concat([b]);
    }
    if (!(o.brushVersion >= 39)) {                   // the Ribcage preset arrived in 37 and was reshaped in 38-39
      const b = BR.defaultBrushes().find(x => x.id === 'ribcage');
      f.brushes = f.brushes.filter(x => x.id !== b.id).concat([b]);
    }
    if (!(o.brushVersion >= 40)) {                   // 40: 'Cyber sigil — precise' folded into Cyber sigil (see cleanStrokes); the Pencil preset arrived
      const had = f.brushes.some(x => x.id === 'cybertrace');
      f.brushes = f.brushes.filter(x => x.id !== 'cybertrace');
      for (const id of had ? ['cybersigil', 'pencil'] : ['pencil']) if (!f.brushes.some(x => x.id === id)) f.brushes.push(BR.defaultBrushes().find(x => x.id === id));
    }
    if (!(o.brushVersion >= 24)) {                   // the Dot matrix preset arrived in 24
      const b = BR.defaultBrushes().find(x => x.id === 'dotmatrix');
      if (!f.brushes.some(x => x.id === b.id)) f.brushes.push(b);
    }
    if (!(o.brushVersion >= 43) && !f.brushes.some(b => b.id === 'thornlace')) {
      f.brushes.push(BR.defaultBrushes().find(b => b.id === 'thornlace'));
    }
    // the Wildstyle preset (add-only): a project saved without the wildBrush mark gets it once; one saved with the mark but
    // without the brush had it deleted on purpose. (Not keyed by brushVersion: a project saved at 41 before the preset existed would never get it.)
    if (!o.wildBrush) for (const b of wildBrushes()) if (!f.brushes.some(x => x.id === b.id)) f.brushes.push(b);
    if (!o.tatreezBrush) for (const b of tzBrushes()) if (!f.brushes.some(x => x.id === b.id)) f.brushes.push(b);      // (the Tatreez preset, add-only, as Wildstyle's)
    // 42: Liquid redrawn after a reference (references/liquid/woke.png): a project whose Liquid is still the old preset,
    // untouched, takes the new one, and its lock is let go so the engine that knows the new settings draws it (lockAll
    // locks it again at once). A Liquid the user has changed is left as it is.
    if (!(o.brushVersion >= 42)) {
      const i = f.brushes.findIndex(x => x.id === 'liquid');
      if (i >= 0 && liquidIsV1(f.brushes[i])) { f.brushes[i] = BR.defaultBrushes().find(x => x.id === 'liquid'); liquidRelock = true; }
    }
  }
  f.forksApplied = Locks.cleanApplied(o.forksApplied);
  f.locks = Locks.cleanLocks(o.locks, f.forksApplied);      // (engines/forks.js applied once per key: see Locks.applyForks)
  if (liquidRelock) delete f.locks.liquid;
  // (53: Vesper Veil redrawn after its reference: a project locked to an earlier draft of it takes the new one, once)
  if (!(o.brushVersion >= 53)) {
    const veil = f.brushes.find(b => b.id === 'thornlace');
    if (veil && veil.name === 'Thorn Lace') veil.name = 'Vesper Veil';
    if (veil && veil.nodes.some(n => n.type === 'thornlace')) delete f.locks.thornlace;
  }
  f.unlocked = Locks.cleanUnlocked(o.unlocked);
  for (const k in f.locks) delete f.unlocked[k];     // (a key with a lock is not unlocked)
  f.mode = ['lettering', 'design', '3d'].includes(o.mode) ? o.mode : 'font';
  f.scene3d = f3dClean(o.scene3d || M3D_EMPTY());      // the 3D mode's scene (app-mode3d.js); a project without one starts with Blender's cube
  if (o.design) f.design = cleanDesign(o.design);
  if (Array.isArray(o.fx)) { const tf = TGLayerFx.clean(o.fx); if (tf.length) f.fx = tf; }
  if (o.volume) { const vo = volCleanFont(o.volume); if (vo) f.volume = vo; }
  { const tz = typeof tzProjClean === 'function' ? tzProjClean(o.tatreez) : undefined; if (tz) f.tatreez = tz; }      // (the project's Tatreez motifs, cleaned: app-tatreez.js)
  f.brushShapes = bsClean(o.brushShapes);      // (app-brushshape.js)      // the typeface's own styles (every glyph, wherever it is drawn)
  if (o.media && typeof o.media === 'object') f._media = o.media;       // embedded files: stored by openProject (mediaImport)
  try { f.piece = LT.sanitizePiece(o.piece, cleanStrokes, cleanPaths); } catch (e) { f.piece = LT.newPiece(); }
  if (o.piece && typeof o.piece === 'object') {      // the word's Growth, and its material read as a layer's is
    const pw = {}; cleanLook({ growth: o.piece.growth, material: o.piece.material }, pw);
    if (pw.growth) f.piece.growth = pw.growth;
    if (pw.material) { const { off, ...m } = pw.material; Object.assign(f.piece.material, m, off ? { off } : {}); }      // (as a layer's: a word in Rock came back plain, and each material's own settings with it)
  }
  return f;
}

let font = newFont();
let procSync = () => {};               // keeps the Processor panel on the brush in hand (set once it exists)
let curCp = 65;
let tool = 'pencil';
let clipboard = null;
const ui = { brushW: 1.2, nib: 'ink', nibAngle: -0.7, steady: 0.5, showGrid: true, showRef: true, magnet: true, magnetWidth: true, kind: '', latch: '', element: '', iron: '', wing: 'auto', neg: false, mirror: false, turns: 1, paintW: 1.4, paintBlade: true, ribStyle: 'ribwork', ribCol: 0, ribRib: 8, ribMeet: 'auto', shapeSmooth: 0.7, shapeFat: 0.14, shapeCut: false, sigilStyle: 'blade', precise: false, sigilVar: { thorn: 'spike', scroll: 'hook', web: 'lobes' }, sigilGrow: 0.6 };   // latch: the stroke kind picked in the status strip; kind: latch, or the key held right now
// (ribDefault: only for a ribcage brush whose ribs node has no style; onLoaded: frozen engines arrived from IndexedDB
//  after the first draw, which drew those strokes live - clear the caches and draw again)
// RIB_KEY_DEFAULT: the Ribcage style a stroke with no style is keyed by; the picture worker (app-pvwork.js) is given the
// same one, or its keys differ from the page's and every Ribcage picture falls back to the page (a 1.5 s stall)
const RIB_KEY_DEFAULT = 'claws';
Locks.attach(() => font, { ribDefault: RIB_KEY_DEFAULT, onLoaded: () => { lockSamplesClear(); smartInk(); redrawAll(); lockRepaint(); lockRefreshHud(); } });
const view = { x: 0, y: 0, z: 30 };
const hist = [], fut = [];
let penPath = null;                    // vector outline being drawn with the pen
let sel = null;                        // node tool selection: { path, node | null }

// what the tools draw on: each mode's `ink` hook (app-modes.js): Design its ink layer, Lettering the active letter,
// Font (and 3D, which draws nothing on it) the current glyph
const fontGlyph = () => font.glyphs[curCp] || (font.glyphs[curCp] = newGlyph(curCp));
const G = () => modeHook('ink');
const isEmpty = g => !g || (g.cells.size === 0 && g.strokes.length === 0 && g.paths.length === 0);
const rows = () => font.metrics.ascent + font.metrics.descent;
const brushId = () => {                 // id of the node brush in use, if any
  const id = ui.nib.startsWith('brush:') ? ui.nib.slice(6) : null;
  return id && font.brushes.some(b => b.id === id) ? id : null;
};
// Brushes built on the Load node (Cyber sigil and copies of it) have stroke kinds (blade, thread, spindle...) and Precise.
const flowOf = id => { const b = id && font.brushes.find(x => x.id === id); return b && b.nodes.some(n => n.type === 'flow') ? b : null; };
const flowBrush = () => flowOf(brushId());
// Cyber sigil's styles are picked on the Switcher (hold Tab): 'blade' - shown as Blaydz, the original stroke - Bramble,
// Spire, Snap and Marble. Precise (the stroke kept exactly where it is drawn) is a switch on Blaydz, not a style of its
// own (user: "precise Blaydz can go into the same brush as toggle without consuming a category"): ui.precise, flipped
// on the brush strip or on Blaydz's Variant Switcher (Shift + Tab). A stroke drawn with it on keeps st.pc as before.
// (Strokes saved with the earlier separate styles - thorn, scroll, web - still draw; they are no longer offered.)
const preciseOn = () => ui.sigilStyle === 'blade' && !!ui.precise;
const sigilSty = () => BR.SIGIL_STYLES[ui.sigilStyle] ? [ui.sigilStyle, ui.sigilVar[ui.sigilStyle] || BR.SIGIL_STYLES[ui.sigilStyle][0], Math.round(ui.sigilGrow * 100) / 100].join('|') : '';
// Circuit brushes (a brush with a Circuit trace node) draw board elements, picked in the Circuit elements panel.
const CIRCUIT_DOTS = ['pad', 'via', 'ring'], CIRCUIT_EXTRA = ['pad', 'via', 'ring', 'plane'];
const circuitOf = id => { const b = id && font.brushes.find(x => x.id === id); return b && BR.circuitNode(b) ? b : null; };
const circuitBrush = () => circuitOf(brushId());
const circuitParams = b => BR.paramsOf(BR.circuitNode(b));
const circuitSkel = (st, pts) => { const b = circuitOf(st.brush); return b ? BR.circuitSkeleton(circuitParams(b), st, pts || st.pts) : null; };
// Ironwork brushes (a brush with a Wrought iron node) draw gate elements, picked in the Ironwork elements panel.
const ironOf = id => { const b = id && font.brushes.find(x => x.id === id); return b && BR.ironNode(b) ? b : null; };
const ironBrush = () => ironOf(brushId());
const ironParams = b => BR.paramsOf(BR.ironNode(b));
// Wing blade brushes (a brush with a Wing blade node): lances that start at one place share a hub (wingLayout).
const wingOf = id => { const b = id && font.brushes.find(x => x.id === id); return b && BR.wingNode(b) ? b : null; };
const wingBrush = () => wingOf(brushId());
const isWing = st => !!st.brush && st.kind !== 'web' && st.kind !== 'carve' && !!wingOf(st.brush);
// nearest point on a line of [x, y] corners
function nearOnLine(x, y, line) {
  let bd = Infinity, at = line[0];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1) : 0, cx = a[0] + t * dx, cy = a[1] + t * dy, d = Math.hypot(x - cx, y - cy);
    if (d < bd) { bd = d; at = [cx, cy]; }
  }
  return { d: bd, at };
}
const isPUA = cp => cp >= 0xe000 && cp <= 0xf8ff;
const cpLabel = cp => 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');

/* ---------------- history & persistence ---------------- */

// Undo keeps up to 80 steps, but never more than HIST_BUDGET characters in all (Photoshop's history states fill memory
// on a big file; here the oldest steps go first).
const HIST_BUDGET = 120e6;
function histTrim() {
  let n = 0;
  for (const s of hist) n += s.length;
  for (const s of fut) n += s.length;
  while (hist.length > 1 && (hist.length > 80 || n > HIST_BUDGET)) n -= hist.shift().length;
}
let fxHold = false;                      // the Layer Style window is open: its OK / Cancel make the one undo step (app-fx.js)
let histN = 0;                           // steps taken so far (a drag knows by it which are its own: dragCancel, app-finish.js)
function checkpoint() {
  fxRev++;
  if (fxHold) return;
  if (inkStep !== null) { const same = hist[hist.length - 1] === inkStep; inkStep = null; if (same) return; }      // (a layer just made for this stroke: one step for both, app-design.js)
  hist.push(serialize());
  histN++; selNote(); histSelNote();
  futGone = { n: histN, steps: fut.splice(0) };
  histTrim();
  syncUndo();
}
// Arrow keys: one press after another on the same things is one step (held down, they pushed everything done before out of the
// history: it keeps 80)
let nudgeLast = { n: -1, t: 0, key: '' };
function nudgeStep1(key) {
  const now = performance.now(), l = nudgeLast;
  if (!fxHold && l.n === histN && l.key === key && now - l.t < 700 && hist.length && !fut.length) { l.t = now; fxRev++; return; }
  checkpoint();
  nudgeLast = { n: histN, t: now, key };
}
// The step just taken turned out to change nothing (a click, a drag and back, Cancel): it goes again, and what could be redone
// before it still can (after an undo or two, a click on a layer to look at it threw the way forward away)
let futGone = null;
function stepBack() { if (!fxHold) { hist.pop(); redoBack(); } syncUndo(); }
// is the project as the last step found it? (dk, a stroke's place in the seed deck, is put on when it is painted: strokes just
// read back, after an undo, have none yet, and every click that changed nothing then looked like a change)
// A number put back can be off in its last digits (7.666…67 for 7.666…66): not a change either
const noDk = t => t.replace(/,"dk":\d+/g, '').replace(/(\.\d{9})\d+/g, '$1');
function stepSame() { if (!hist.length) return false; const a = hist[hist.length - 1], b = serialize(); return a === b || (a.length < 4e6 && Math.abs(a.length - b.length) < 1e5 && noDk(a) === noDk(b)); }
function stepIdle() { if (!fxHold && stepSame()) stepBack(); }      // (a handle dragged against its stop, or away and back)
function redoBack() { if (futGone && futGone.n === histN && !fut.length) fut.push(...futGone.steps); futGone = null; }
// commands that each take a step of their own, run as part of the step just taken
function inStep(fn) { const was = fxHold; fxHold = true; try { return fn(); } finally { fxHold = was; } }
// What is selected after a step back or forward (a history step keeps the drawing layer in use, not a picked picture, text or
// shape): the one layer that came back; for a picked layer that went, the one it had been put above
// (several layers or a group: those selected when the step was taken, kept beside the step itself)
const histPicked = () => ({ ids: font.design.layers.map(l => l.id), sel: designSel, many: designing() ? msIds() : [], strokes: strokeSelIds() });
const histSel = new Map();
function histSelNote() {
  const ids = designing() ? msIds() : [], g = ids.length && currentGroup(), step = hist[hist.length - 1];
  const q = designing() && strokeSelNow(), strokes = q && { id: q.l.id, s: q.s, p: q.p, n: [q.l.strokes.length, q.l.paths.length] };
  if (ids.length || strokes) histSel.set(step, { ids, group: g ? g.id : null, strokes }); else histSel.delete(step);
  if (histSel.size > 160) for (const k of [...histSel.keys()]) if (!hist.includes(k)) histSel.delete(k);
}
// the strokes selected in a drawing stay so, or are those the step was taken on: they were let go, and the next arrow or number
// moved the whole drawing
const strokeSelIds = () => { const q = designing() && strokeSelNow(); return q && { id: q.l.id, s: q.s.map(i => q.l.strokes[i].id), p: q.p.map(i => q.l.paths[i].id) }; };
function histPickStrokes(was, rec) {
  const l = designInk(), at = (list, ids) => list.map((x, i) => (x.id && ids.includes(x.id) ? i : -1)).filter(i => i >= 0);
  if (designSel || !l || l.adjust) return;
  const q = rec && rec.strokes, w = was.strokes;
  if (q && q.id === l.id && l.strokes.length === q.n[0] && l.paths.length === q.n[1]) return strokeSelect(l, q.s, q.p);
  if (!w || w.id !== l.id) return;
  const s = at(l.strokes, w.s), p = at(l.paths, w.p);
  if (s.length || p.length) strokeSelect(l, s, p);
}
// After a step back: the layers that were selected when it was taken, if some of them had gone with it or those selected now go
// (a paste, a copy). After a step forward: the layers that came in with it
function histPickMany(was, step) {
  if (!designing()) return;
  histPickStrokes(was, step !== undefined && histSel.get(step));
  const now = new Set(font.design.layers.map(l => l.id)), had = new Set(was.ids), came = [...now].filter(id => !had.has(id));
  const sel = step === undefined ? { ids: came, group: (groupList().find(g => { const ls = groupLayers(g.id); return ls.length === came.length && ls.every(l => came.includes(l.id)); }) || {}).id } : histSel.get(step);
  if (!sel || sel.ids.length < 2 || !sel.ids.every(id => now.has(id)) || !(sel.ids.some(id => came.includes(id)) || was.many.some(id => !now.has(id)))) return;
  msSet(sel.ids);
  if (sel.group && groupById(sel.group)) { grpSel = sel.group; renderLayers(); }
}
function histPick({ ids, sel }) {
  const ls = font.design.layers, had = new Set(ids), back = ls.filter(l => !had.has(l.id));
  if (back.length === 1) { designSel = back[0].kind === 'ink' ? null : back[0].id; if (!designSel && !back[0].adjust) font.design.active = back[0].id; return; }
  if (!sel || ls.some(l => l.id === sel)) return;
  let i = ids.indexOf(sel) - 1;
  while (i >= 0 && !ls.some(l => l.id === ids[i])) i--;
  const l = i >= 0 && ls.find(x => x.id === ids[i]);
  designSel = l && l.kind !== 'ink' ? l.id : null;
}
// The layer selected at each step (a text's or picture's selection is not in the project): taking back a new layer selects the
// one that was in hand before it, not some drawing further down that Delete would then take
let selTrail = [];
const selNote = () => { if (!designing()) return; const id = currentLayer().id; if (selTrail[selTrail.length - 1] !== id) { selTrail.push(id); if (selTrail.length > 60) selTrail.shift(); } };
const selBack = was => {
  if (!was || !designing() || font.design.layers.some(l => l.id === was)) return;
  const id = selTrail.slice().reverse().find(x => font.design.layers.some(l => l.id === x));
  if (id && currentLayer().id !== id) selectLayer(id);
};
// Commands that take their step only when a picture has been made (Merge, Rasterize, Layer via copy…): an undo pressed meanwhile
// is that step's, so it waits for it (it took back the step before, and the result then came in on top)
let stepsLate = 0, stepQueue = [];
const stepLate = f => function () {
  const r = f.apply(this, arguments);
  if (!r || !r.then) return r;
  let over = false;
  const end = () => {
    if (over) return;
    over = true; clearTimeout(t);
    if (!--stepsLate) setTimeout(() => { const q = stepQueue; stepQueue = []; for (const g of q) g(); });
  }, t = setTimeout(end, 8000);          // (never waited for longer)
  stepsLate++;
  return r.then(v => { end(); return v; }, e => { end(); throw e; });
};
// Something that takes seconds and must land before anything else is done: presses and keys go nowhere meanwhile, the pointer and
// (after a moment) a label say so, Esc stops it. The function returned ends it.
let appWaits = null;
function appWait(text, stop) {
  const el = document.createElement('div');
  el.className = 'app-wait'; el.setAttribute('role', 'status');
  el.append(Object.assign(document.createElement('span'), { textContent: text + (stop ? ' Esc cancels' : '') }));
  document.body.append(el);
  const w = appWaits = { stop }, was = document.activeElement;
  if (was && was !== document.body) was.blur();
  return () => { el.remove(); if (appWaits === w) appWaits = null; };
}
// A small window that has the keys while it is open and is no dialog (the History tape): asked before all the tools and steps that
// listen on the window too. e => true: the key was its own, nobody else hears it
let keyOwner = null;
addEventListener('keydown', e => { if (keyOwner && !appWaits && keyOwner(e)) e.stopImmediatePropagation(); }, true);
for (const type of ['keydown', 'keypress', 'paste', 'cut', 'copy', 'drop']) addEventListener(type, e => {
  if (!appWaits) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (type === 'keydown' && e.key === 'Escape' && appWaits.stop) appWaits.stop();
}, true);
// f's own undo, of steps it knows are there (a transform cancelled): not one that waits
function undoNow(n = 1) { const late = stepsLate; stepsLate = 0; try { while (n-- > 0) undo(); } finally { stepsLate = late; } }
function undo() {
  if (stepsLate) { stepQueue.push(() => undo()); return; }
  if (!hist.length) return;
  const was = designing() ? currentLayer().id : null;
  fut.push(serialize());
  const keep = typeof designKeep === 'function' ? designKeep() : null;      // (unchanged drawing layers keep their ink: app-design.js)
  const step = hist.pop(), ids = histPicked();
  histLoad(deserialize(step), keep, 'Undone');
  selBack(was);
  histPickMany(ids, step);
}
function redo() {
  if (stepsLate) { stepQueue.push(() => redo()); return; }
  if (!fut.length) return;
  hist.push(serialize()); histSelNote();
  const keep = typeof designKeep === 'function' ? designKeep() : null;
  const ids = histPicked();
  histLoad(deserialize(fut.pop()), keep, 'Redone');
  histPickMany(ids);
}
// A step back or forward is always seen: one that changed another glyph shows that glyph (Font), one made in another mode
// says so. (Out of sight, a few presses more took back work nobody saw go.)
function histLoad(f, keep, done) {
  const was = histPicked(), old = font, at = f.mode;       // (the mode the step was taken in; the one on show stays: keepState)
  font = keepState(f);
  if (typeof lyKeepFolds === 'function') lyKeepFolds(old.design);      // (what is folded in Layers stays so: app-groups.js)
  histPick(was);
  afterLoad(false, keep);
  if (at !== font.mode) return toast(`${done} in ${{ design: 'Design', font: 'Font', lettering: 'Lettering', '3d': '3D' }[at] || at}`);
  if (!inFont()) return;
  // (told apart by what is drawn: a stroke that has been painted also carries its place in the seed deck, dk, one just read
  // does not, and an undone style or brush went to a glyph that had not changed)
  const eq = (a, b) => { if (a === b) return true; if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || a.length !== b.length) return false; for (const k in a) if (k !== 'dk' && !eq(a[k], b[k])) return false; for (const k in b) if (k !== 'dk' && b[k] !== undefined && a[k] === undefined) return false; return true; };
  const ink = (a, b) => (eq(a.strokes, b.strokes) && eq(a.paths, b.paths)) || (eq(cleanStrokes(a.strokes), b.strokes) && eq(cleanPaths(a.paths), b.paths));      // (cleaned: as reading rounds it)
  const same = cp => { const a = old.glyphs[cp], b = font.glyphs[cp]; return isEmpty(a) && isEmpty(b) ? !a || !b || a.adv === b.adv : !!a && !!b && a.adv === b.adv && eq([...a.cells], [...b.cells]) && ink(a, b); };
  if (!same(curCp)) return;
  const cp = Object.keys({ ...old.glyphs, ...font.glyphs }).map(Number).find(cp => !same(cp) && (font.glyphs[cp] || SET_CPS.has(cp)));
  if (cp !== undefined) selectGlyph(cp);
}

let saveTimer = 0;
let savePending = false;
// what the other window kept is about to go: put by at the first change here, so it is safe even if this one closes at once
function keepOther() { if (otherWork) { const w = otherWork; otherWork = null; if (typeof essKeepOther === 'function') essKeepOther(w); } }
let saveHold = false;                   // (the work kept could not be read: not written over before a copy of it is safe, app-boot.js)
function scheduleSave() {
  fxRev++;
  savePending = true;
  keepOther();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveWork, 400);
}
function saveWork() {
  clearTimeout(saveTimer);
  if (saveHold) return;
  savePending = false; keepOther();
  let text = '';
  try { text = projectText(false, true); localStorage.setItem(LS_KEY, text); saveFailed = false; bigOver(); }
  catch (e) {      // (too much for this storage: in the big one, app-essentials.js)
    if (text && typeof bigSave === 'function') bigSave(text, e); else saveNot(e);
  }
}
// (the browser's storage is full or off: said once, not swallowed, or the work is silently gone at the next start)
function saveNot(e) {
  if (!saveFailed && typeof toast === 'function') toast(saveWhy(e), 9000);
  saveFailed = true;
}
let saveFailed = false;
// why the project could not be kept: storage turned off, the project itself (a browser gives a page some 5 million
// characters), or what else is in there
function saveWhy(e) {
  const say = 'Use File › Save project to keep your work: ';
  if (!e || !/quota/i.test(e.name + e.message)) return say + 'this browser does not let Typegen store it between sessions';
  let other = 0;
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k !== LS_KEY) other += k.length + (localStorage.getItem(k) || '').length; } } catch (err) { /* unread: said as the project's */ }
  return say + (other > 1.5e6 ? 'the browser’s storage for this page is full of other data, so it is not kept between sessions' : 'the project is too big to be kept between sessions here');
}
// Closed or reloaded within those 400 ms, the last change was lost.
addEventListener('pagehide', () => { if (savePending && !drag && !saveRisk()) saveWork(); });
// A file still on its way into the store dies with the page. Work that names one is not kept over what was there before when
// the file stands in for something that was: a smart object's contents, a picture changed, layers made one.
function saveRisk() {
  let text = '';
  try { text = projectText(false, true); } catch (e) { return true; }      // (it stores what is new in an open smart object)
  const comes = [...mediaComes.keys()].filter(id => text.includes('"' + id.replace(/^smart:/, '') + '"'));
  if (!comes.length) return false;
  if (comes.some(id => /^smart:/.test(id))) return true;
  try {
    const was = JSON.parse(localStorage.getItem(LS_KEY)).design.layers, now = new Map(JSON.parse(text).design.layers.map(l => [l.id, l]));
    return was.some(l => !now.has(l.id) || (l.media && now.get(l.id).media.id !== l.media.id));
  } catch (e) { return false; }
}
// Two windows of the app keep their work in one place: the last one changed is what the next start opens. Said once, and what
// this window writes over is kept as a snapshot first (essKeepOther, app-essentials.js).
let otherWork = null, otherSaid = false;
addEventListener('storage', e => {
  if (e.key === BIG_KEY) bigOther(!!e.newValue);
  if ((e.key !== LS_KEY && e.key !== BIG_KEY) || !e.newValue) return;
  if (e.key === LS_KEY) otherWork = e.newValue;
  if (!otherSaid) toast('Typegen is open in another window too: only the one changed last is kept for next time. Save both with File › Save project', 9000);
  otherSaid = true;
});

/* ---------------- geometry: glyph -> contours ---------------- */
// A contour is a list of segments: ['M',x,y] ['L',x,y] ['C',x1,y1,x2,y2,x,y].
// Every contour runs clockwise on screen so overlapping ones union under non-zero fill.

const arcSeg = (cx, cy, ax, ay, bx, by, r) =>
  ['C', cx + (ax + K * bx) * r, cy + (ay + K * by) * r, cx + (bx + K * ax) * r, cy + (by + K * ay) * r, cx + bx * r, cy + by * r];
// (circleContour, smoothLoop, roundStroke and polyArea live in helpers.js)

// Polygon (corner points) -> contour with optional rounded corners.
function roundLoop(pts, R, roundInner) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const P = pts[i], A = pts[(i + n - 1) % n], B = pts[(i + 1) % n];
    const ax = A[0] - P[0], ay = A[1] - P[1], bx = B[0] - P[0], by = B[1] - P[1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    const convex = (-ax) * by - (-ay) * bx > 0;
    const r = R > 0 && (convex || roundInner) ? Math.min(R, la / 2, lb / 2) : 0;
    if (r < 1e-4) { out.push([out.length ? 'L' : 'M', P[0], P[1]]); continue; }
    const p1 = [P[0] + ax / la * r, P[1] + ay / la * r];
    const p2 = [P[0] + bx / lb * r, P[1] + by / lb * r];
    out.push([out.length ? 'L' : 'M', p1[0], p1[1]]);
    out.push(['C', p1[0] + (P[0] - p1[0]) * K, p1[1] + (P[1] - p1[1]) * K,
      p2[0] + (P[0] - p2[0]) * K, p2[1] + (P[1] - p2[1]) * K, p2[0], p2[1]]);
  }
  return out;
}

// Trace the outline of a set of cells into closed loops of corner points.
function traceCells(cells) {
  const has = (c, r) => cells.has(c + ',' + r);
  const edges = new Map();
  const add = (x1, y1, x2, y2) => {
    const k = x1 + ',' + y1;
    let a = edges.get(k);
    if (!a) edges.set(k, a = []);
    a.push({ x1, y1, x2, y2, used: false });
  };
  for (const key of cells) {
    const i = key.indexOf(','), c = +key.slice(0, i), r = +key.slice(i + 1);
    if (!has(c, r - 1)) add(c, r, c + 1, r);
    if (!has(c + 1, r)) add(c + 1, r, c + 1, r + 1);
    if (!has(c, r + 1)) add(c + 1, r + 1, c, r + 1);
    if (!has(c - 1, r)) add(c, r + 1, c, r);
  }
  const loops = [];
  for (const list of edges.values()) for (const start of list) {
    if (start.used) continue;
    const pts = [];
    let cur = start;
    while (cur && !cur.used) {
      cur.used = true;
      pts.push([cur.x1, cur.y1]);
      const outs = edges.get(cur.x2 + ',' + cur.y2) || [];
      if (outs.length <= 1) { cur = outs[0]; continue; }
      // two cells touch at a corner: turn right so each keeps its own outline
      const rx = -(cur.y2 - cur.y1), ry = cur.x2 - cur.x1;
      cur = outs.find(o => o.x2 - o.x1 === rx && o.y2 - o.y1 === ry) || outs.find(o => !o.used);
    }
    const n = pts.length, corners = [];
    for (let i = 0; i < n; i++) {
      const a = pts[(i + n - 1) % n], p = pts[i], b = pts[(i + 1) % n];
      if ((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0) corners.push(p);
    }
    if (corners.length >= 4) loops.push(corners);
  }
  return loops;
}

// Constant-width stroke as one capsule per segment (straight lines and very short strokes).
function capsuleContours(st, out) {
  const p = st.pts, r = st.w / 2;
  let drew = false;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-4) continue;
    const ux = (bx - ax) / len, uy = (by - ay) / len, nx = -uy, ny = ux;
    out.push([
      ['M', ax - nx * r, ay - ny * r], ['L', bx - nx * r, by - ny * r],
      arcSeg(bx, by, -nx, -ny, ux, uy, r), arcSeg(bx, by, ux, uy, nx, ny, r),
      ['L', ax + nx * r, ay + ny * r],
      arcSeg(ax, ay, nx, ny, -ux, -uy, r), arcSeg(ax, ay, -ux, -uy, -nx, -ny, r),
    ]);
    drew = true;
  }
  if (!drew && p.length >= 2) out.push(circleContour(p[0], p[1], r));
}

// A stroke of the plain pen that has not changed hands back the outlines it had (never changed once made: toD): all of a
// drawing's were made and written out again at every move of the pen
const PLAIN_INK = new WeakMap(), sameNums = (a, b) => { if (!a || !b) return a === b; if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
function strokeContours(st, out) {
  let e = PLAIN_INK.get(st);
  if (!e || e.w !== st.w || e.s !== st.s || e.nib !== st.nib || e.a !== st.a || !sameNums(e.pts, st.pts) || !sameNums(e.pr, st.pr)) {
    e = { w: st.w, s: st.s, nib: st.nib, a: st.a, pts: st.pts.slice(), pr: st.pr && st.pr.slice(), ink: [] };
    plainContours(st, e.ink);
    PLAIN_INK.set(st, e);
  }
  for (const c of e.ink) out.push(c);
}
function plainContours(st, out) {
  const p = st.pts, w = st.w / 2;
  if (!st.s || p.length < 6) return capsuleContours(st, out);
  if (st.nib === 'flat') {             // calligraphy: a flat nib held at a fixed angle
    const vx = Math.cos(st.a) * w, vy = Math.sin(st.a) * w;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const q = [[p[i] + vx, p[i + 1] + vy], [p[i + 2] + vx, p[i + 3] + vy], [p[i + 2] - vx, p[i + 3] - vy], [p[i] - vx, p[i + 1] - vy]];
      if (polyArea(q) < 0) q.reverse();
      out.push(q.map((c, k) => [k ? 'L' : 'M', c[0], c[1]]));
    }
    const thin = Math.max(0.05, w * 0.16);
    roundStroke(p, () => thin, out);
    return;
  }
  if (!roundStroke(p, i => w * (st.pr ? st.pr[i] : 1), out)) out.push(circleContour(p[0], p[1], w));
}

/* ----- vector outlines: paths of nodes with bezier handles ----- */

const mkNode = (x, y) => ({ x, y, ix: x, iy: y, ox: x, oy: y, c: true });

function pathContour(nodes) {
  const out = [['M', nodes[0].x, nodes[0].y]], n = nodes.length;
  for (let i = 1; i <= n; i++) {
    const a = nodes[i - 1], b = nodes[i % n];
    if (a.ox === a.x && a.oy === a.y && b.ix === b.x && b.iy === b.y) { if (i < n) out.push(['L', b.x, b.y]); }
    else out.push(['C', a.ox, a.oy, b.ix, b.iy, b.x, b.y]);
  }
  return out;
}
function bezPoint(a, b, t) {
  const u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
  return [k0 * a.x + k1 * a.ox + k2 * b.ix + k3 * b.x, k0 * a.y + k1 * a.oy + k2 * b.iy + k3 * b.y];
}
function flattenPath(nodes) {
  const pts = [], n = nodes.length;
  for (let i = 0; i < n; i++) for (let s = 0; s < 8; s++) pts.push(bezPoint(nodes[i], nodes[(i + 1) % n], s / 8));
  return pts;
}
function inPoly(pts, x, y) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
const reversedNodes = nodes => nodes.slice().reverse().map(n => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy }));
// a baked Growth part's tag through a point mapping f(x, y) -> [x, y]: its axis or band moves with the part, its height
// and width scale with the area the mapping gives a unit square (app-growth.js)
function growTagMap(grow, f) {
  if (!grow || !grow.profile) return grow;
  const pr = grow.profile, o = { ...pr }, [ax, ay] = f(0, 0), [bx, by] = f(1, 0), [cx, cy] = f(0, 1);
  const s = Math.sqrt(Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax))) || 1;
  o.h = pr.h * s; o.w = pr.w * s;
  if (pr.along) o.along = [...f(pr.along[0], pr.along[1]), ...f(pr.along[2], pr.along[3])];
  if (pr.line) { o.line = []; for (let i = 0; i + 1 < pr.line.length; i += 2) o.line.push(...f(pr.line[i], pr.line[i + 1])); }
  return { kind: grow.kind, profile: o };
}
// a part dragged by (dx, dy): its tag moves with it (the pen's path move, app-pointer.js)
function growShiftPath(path, dx, dy) {
  for (const n of path.nodes) { n.x += dx; n.ix += dx; n.ox += dx; n.y += dy; n.iy += dy; n.oy += dy; }
  if (path.grow) path.grow = growTagMap(path.grow, (x, y) => [x + dx, y + dy]);
}
const mapPath = (path, fx, fy) => ({
  ...path,
  ...(path.grow ? { grow: growTagMap(path.grow, (x, y) => [fx(x), fy(y)]) } : {}),
  ...(path.seed ? { seed: [fx(path.seed[0]), fy(path.seed[1])] } : {}),
  ...(path.paint ? { paint: path.paint.map(st => ({ ...st, pts: st.pts.map(q => [fx(q[0]), fy(q[1])]) })) } : {}),
  nodes: (path.dir && (fx(1) < fx(0)) !== (fy(1) < fy(0)) ? reversedNodes : a => a)(path.nodes.map(n => ({ ...n, x: fx(n.x), ix: fx(n.ix), ox: fx(n.ox), y: fy(n.y), iy: fy(n.iy), oy: fy(n.oy) }))),      // (mirrored, an outline that keeps its direction runs the other way)
});

// (the same for a path taken through any other map: Free transform, Flip on strokes)
const dirKept = (was, nodes) => (was.dir && polyArea(flattenPath(was.nodes)) < 0 !== polyArea(flattenPath(nodes)) < 0 ? reversedNodes(nodes) : nodes);

// Counters (the hole in an O) are worked out from nesting, so drawing direction never matters.
// A path marked `cut` (Shape tool with Alt) takes away everything drawn before it - strokes, cells and earlier
// paths; paths drawn after it go on top. Counters among the other paths still come from nesting.
// Fills made by Sweep & fill keep the spot that was clicked (`seed`); whenever the lines change, each is worked out
// again from the lines as they are now. A spot that no longer sits in a closed pocket keeps its last outline.
// While a line is being bent the pockets are worked out on a coarse grid (fast), finely once it is let go.
// What a gap is closed by: construction lines, and the outline of every piece of ink already drawn (painted shapes,
// their holes, pen outlines) - but not the fills themselves.
const isWall = pt => pt.guide || (pt.closed && !pt.fill && pt.nodes.length >= 2);
const wallSweeps = g => g.paths.filter(isWall).map(sweepOf);
function refreshFills(g) {
  const fills = g.paths.filter(pt => pt.fill && pt.seed);
  if (!fills.length) return;
  const coarse = !!(drag && drag.k === 'sweepBend');
  let sig = coarse ? 'c' : 'f';
  for (const pt of g.paths) if (isWall(pt)) { sig += '|'; for (const n of pt.nodes) sig += n.x.toFixed(4) + ',' + n.y.toFixed(4) + ',' + n.ox.toFixed(4) + ',' + n.oy.toFixed(4) + ',' + n.ix.toFixed(4) + ',' + n.iy.toFixed(4) + ';'; }
  if (g._fillSig === sig) return;
  g._fillSig = sig;
  const sweeps = wallSweeps(g);
  if (!sweeps.length) return;
  for (const f of fills) {
    try { const r = SweepFill.fillAt(sweeps, f.seed, { px: coarse ? 0.05 : 0.012 }); if (r.path) f.nodes = r.path.nodes; } catch (err) { /* keep the last outline */ }
  }
}
function vectorContours(g, out) {
  refreshFills(g);
  const closed = g.paths.filter(p => p.closed && !p.guide && p.nodes.length >= 2);
  const adds = closed.filter(p => !p.cut), polys = adds.map(p => flattenPath(p.nodes));
  const pending = [];
  const flushCuts = () => {
    if (!pending.length) return;
    const ink = BR.carveInk(out.splice(0), pending.splice(0), drag ? 4e5 : 4e6, true, true);
    out.push(...ink);
  };
  for (const p of closed) {
    if (p.cut) {
      pending.push(polyArea(flattenPath(p.nodes)) > 0 ? pathContour(p.nodes) : pathContour(reversedNodes(p.nodes)));
      continue;
    }
    flushCuts();
    if (p.dir) { out.push(pathContour(p.nodes)); continue; }      // (an imported outline that overlaps others, as a font fills it: importFont)
    const i = adds.indexOf(p), [x, y] = polys[i][0];
    let depth = 0;      // (a part baked from Growth is always ink, and never makes another path a hole: it overlaps on purpose)
    if (!p.grow) polys.forEach((q, j) => { if (j !== i && !adds[j].grow && inPoly(q, x, y)) depth++; });
    const clockwise = polyArea(polys[i]) > 0;
    out.push(pathContour(clockwise === (depth % 2 === 0) ? p.nodes : reversedNodes(p.nodes)));
  }
  flushCuts();
}

// Each stroke's place in the drawing (st.dk): where it starts dealing from the seed deck (see dealSeed in brushes.js),
// so the strokes of a letter, and the letters of a font, deal different seeds from each reference.
const dealCp = new WeakMap();
function dealPlaces(g) {
  let cp = dealCp.get(g);
  if (cp === undefined) { const k = Object.keys(font.glyphs).find(c => font.glyphs[c] === g); cp = k === undefined ? 0 : +k || 0; dealCp.set(g, cp); }
  g.strokes.forEach((st, i) => { st.dk = cp * 1000 + ((st.di === undefined ? i : st.di) % 1000); });
}
// opt.quick: draw coarsely (default: while a drag is on); the rig's perf check asks for it
function buildContours(g, opt) {
  const quick = opt && opt.quick !== undefined ? !!opt.quick : !!drag;
  dealPlaces(g);
  // A wing blade Cut still in the hand is left out: the onion skin (wingGhost) shows what it will take away instead.
  // A stroke that adds ink is drawn as it goes, like any other brush.
  if (drag && drag.k === 'brush' && drag.st && drag.st.neg && isWing(drag.st) && g.strokes.includes(drag.st)) g = { ...g, strokes: g.strokes.filter(st => st !== drag.st) };
  if (quick && drag && drag.k === 'brush') { const hand = typeof handPieces === 'function' && handPieces(drag, g); if (hand) g = { ...g, strokes: g.strokes.flatMap(st => (st === drag.st ? hand : [st])) }; }      // (shown as it will be when it is let go: app-pointer.js)
  const s = font.style, out = [];
  if (s.shape === 'block') {
    for (const loop of traceCells(g.cells)) out.push(roundLoop(loop, s.radius, s.roundInner));
  } else {
    const h = s.cellScale / 2;
    for (const key of g.cells) {
      const i = key.indexOf(','), cx = +key.slice(0, i) + 0.5, cy = +key.slice(i + 1) + 0.5;
      if (s.shape === 'circle') out.push(circleContour(cx, cy, h));
      else if (s.shape === 'diamond') out.push(roundLoop([[cx, cy - h], [cx + h, cy], [cx, cy + h], [cx - h, cy]], 0, true));
      else out.push(roundLoop([[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]], s.radius * s.cellScale, true));
    }
  }
  // every stroke of the glyph is drawn by a brush engine (drawGlyph, through engineDraw: each stroke by the engine its
  // lock key resolves to): it hands back the outlines tagged with their place in the drawing order (pieces), the carves
  // and the drilled holes; the carves are applied here
  const drawOf = strokes => engineDraw({
    strokes, mine: strokes.map(() => true), brushes: font.brushes, metrics: font.metrics, quick, brain: brainUse(), drag,
    ui: { ironParams, circuitParams },
    plain: strokeContours,      // (the plain no-brush pen stays in app.js)
  });
  const tzAt = typeof tzIs === 'function' ? g.strokes.findIndex(tzIs) : -1;
  let res;
  if (tzAt < 0) res = drawOf(g.strokes);
  else {
    // Tatreez strokes are not drawn by the engine one by one: the piece is composed from all of them (app-tatreez.js) and
    // its ink goes in at the first one's place in the drawing order; the engine draws the others, their orders mapped back
    const idx = []; g.strokes.forEach((st, i) => { if (!tzIs(st)) idx.push(i); });
    const r = idx.length ? drawOf(idx.map(i => g.strokes[i])) : { pieces: [], cuts: [] };
    const back = k => (k < 0 ? k : k < idx.length ? idx[k] : g.strokes.length);
    const pieces = r.pieces.map(p => ({ ...p, order: back(p.order) })).concat([{ order: tzAt, contours: tzPiece(g).ink }])
      .map((p, i) => [p, i]).sort((a, b) => a[0].order - b[0].order || a[1] - b[1]).map(x => x[0]);
    res = Object.defineProperty({ ...r, pieces, cuts: r.cuts.map(cv => (Number.isFinite(cv.at) ? { ...cv, at: back(cv.at) } : cv)) }, 'carveInk', { value: r.carveInk, enumerable: false });
  }
  stackInk(res, out, quick);
  vectorContours(g, out);
  return out;
}

// What BR.drawGlyph hands back, stacked onto `out` (whatever is in `out` already stays under it): the pieces in the order
// they were made, then the carves and drilled holes cut out of them. quick: a coarse pass (a stroke is being drawn).
function stackInk(res, out, quick) {
  const inkFrom = out.length, carveInk = res.carveInk || BR.carveInk;      // (Locks.draw: the engine that drew the glyph cuts it)
  const ord = [], carves = [], cuts = [], drilled = res.drilled;
  while (ord.length < out.length) ord.push(-1);
  for (const p of res.pieces) for (const c of p.contours) { out.push(c); ord.push(p.order); }      // stacked as they were made
  for (const cv of res.cuts) { if (cv.hole) cuts.push(...cv.cut); else carves.push(cv); }
  if (carves.length) {
    const idx = []; for (let i = inkFrom; i < out.length; i++) idx.push(i);
    idx.sort((a, b) => ord[a] - ord[b] || a - b);
    carves.sort((a, b) => a.at - b.at);
    let ink = [], k = 0, pending = [], crisp = true;
    // Hard-edged cuts (wing blades) only redraw the outlines they actually reach; everything else keeps its exact corners.
    const box = c => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of c) for (let i = 1; i + 1 < q.length; i += 2) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); } return [x0, y0, x1, y1]; };
    // A soft (old-style) carve redraws all the ink; a hard-edged one only the outlines its cuts reach.
    const cutNow = () => {
      if (!pending.length) return;
      const cb = pending.map(box), hit = [], miss = [];
      for (const c of ink) { const b = box(c); (!crisp || cb.some(q => b[0] <= q[2] && b[2] >= q[0] && b[1] <= q[3] && b[3] >= q[1]) ? hit : miss).push(c); }
      if (hit.length) ink = miss.concat(carveInk(hit, pending, quick ? 2.5e5 : 2.5e6, crisp, true));     // (a cut that swallows a whole piece removes it)
      pending = []; crisp = true;
    };
    for (const cv of carves) {
      const before = k;
      while (k < idx.length && ord[idx[k]] < cv.at) k++;
      if (k > before) { cutNow(); for (let i = before; i < k; i++) ink.push(out[idx[i]]); }     // strokes drawn since the last slit go on top of it
      pending.push(...cv.cut);
      if (!cv.crisp) crisp = false;
    }
    cutNow();
    for (; k < idx.length; k++) ink.push(out[idx[k]]);                                           // drawn after the last slit: untouched
    out.length = inkFrom; out.push(...ink);
  }
  // carve strokes cut slits out of everything drawn (a quick coarse pass while a stroke is being drawn, the fine one after)
  if (cuts.length) out.push(...carveInk(out.splice(inkFrom), cuts, quick ? 2.5e5 : 2.5e6, drilled));
  return out;
}
// Previews draw through the same plug as the letters: the strokes of a small fixed drawing in, outlines out.
const previewRun = (strokes, brushes, opt) => engineDraw({ strokes, mine: strokes.map(() => true), brushes, metrics: font.metrics, quick: false, brain: null, drag: null, ui: { ironParams, circuitParams }, plain: strokeContours, sample: true, ...opt });
const previewInk = (strokes, brushes, opt) => stackInk(previewRun(strokes, brushes, opt), [], !!(opt && opt.quick));
// ...or the ink and the cuts apart, for a picture that cuts with destination-out
const partsOf = res => ({ ink: res.pieces.flatMap(q => q.contours), cut: res.cuts.flatMap(q => q.cut) });

const f3 = v => Math.round(v * 1000) / 1000;
/* ----- sizes without limits: a brush size is any positive number, kept to three figures ----- */
const SIZE_LEAST = 1e-6;
const sizeRound = v => +Math.max(SIZE_LEAST, +v || SIZE_LEAST).toPrecision(3);
// a length or place in px, as chips on the canvas say it: whole px, and from three times 100 % on the decimals a step on screen
// changes there (0.6 px moved said 1)
const pxDec = () => (designing() ? clamp(Math.round(Math.log10(view.z / Z100)), 0, 6) : 0);
const pxNum = v => +(v * Z100).toFixed(pxDec()) || 0;
const fmtSize = v => (v >= 100 ? String(Math.round(v)) : v >= 0.01 ? v.toFixed(2) : String(+v.toPrecision(2)));
// a stroke's points kept to a thousandth of a unit, or finer for a stroke so thin that a thousandth is a share of it
const strokeRound = w => { const q = Math.pow(10, Math.max(3, Math.ceil(-Math.log10(Math.max(+w || 1, SIZE_LEAST))) + 2)); return q === 1000 ? f3 : v => Math.round(v * q) / q; };
// (c.fine: an outline of a stroke drawn zoomed in, engine-fast.js: it needs more decimals than three)
// Each outline keeps its own text, and whether its numbers are good: a finished stroke hands back the outlines it had, and
// writing thousands of them again at every move of the pen cost more than drawing the stroke in hand. (An outline is never
// changed once it is made: whoever moves or scales one makes a new one.)
const C_TEXT = Symbol('text'), C_GOOD = Symbol('good');
const goodContour = c => (c[C_GOOD] === undefined ? (c[C_GOOD] = c.every(s => s.every((v, i) => i === 0 || Number.isFinite(v)))) : c[C_GOOD]);
function toD(contours) {
  let all = '';
  for (const c of contours) {
    if (c[C_TEXT] !== undefined) { all += c[C_TEXT]; continue; }
    let d = '';
    const q = c.fine > 1 ? Math.min(1e12, 1000 * Math.pow(10, Math.ceil(Math.log10(c.fine)) + 1)) : 1000;      // (as fine as the stroke is small)
    for (const s of c) { d += s[0]; for (let i = 1; i < s.length; i++) { if (i > 1) d += ' '; d += Math.round(s[i] * q) / q; } }
    all += (c[C_TEXT] = d + 'Z');
  }
  return all;
}

const cache = new Map();
function gpath(cp) {
  let e = cache.get(cp);
  if (!e) {
    const g = font.glyphs[cp];
    // (a contour with a NaN in it is dropped: the browser stops reading a path at the first bad number, so one broken
    //  piece - an Ironwork basket, once - blanked every outline drawn after it in the letter)
    const cs = (g ? buildContours(g) : []).filter(goodContour);
    const d = toD(cs);
    e = { cs, d, p: new Path2D(d) };
    cache.set(cp, e);
  }
  return e;
}
const slantTan = () => Math.tan(font.style.slant * Math.PI / 180);

/* ---------------- change notifications ---------------- */

/* ----- redraw pacing: while a drag is going on, at most one canvas paint per screen frame ----- */
// A pen sends 120-240 moves a second; the screen shows 60. During a drag, drawSoon() asks for one paint at the next frame,
// and the glyph's tile, the preview strip and the save wait: tiles and preview follow at most ~10 times a second
// (SIDE_MS), the save comes when the pen lifts (endDrag -> flushDeferred). A plain draw() call always paints at once
// and replaces a paint still waiting for its frame.
let frameReq = 0, sideAt = 0, previewDirty = false, saveDirty = false;
let drawDefer = false;      // (true while a value field's input event is handled: its draw() waits for the next frame, app-fx.js)
const tilesDirty = new Set(), SIDE_MS = 100;
let frameHover = false;     // (the paint waiting is only for the pointer having moved: hoverDraw, app-canvas.js)
function drawSoon() { frameHover = false; if (!frameReq) frameNext(); }
function hoverSoon() { if (!frameReq) { frameHover = true; frameNext(); } }
function frameNext() {
  frameReq = requestAnimationFrame(() => {
    frameReq = 0;
    if (frameHover) hoverDraw(); else draw();
    if ((tilesDirty.size || previewDirty) && performance.now() - sideAt >= SIDE_MS) flushSide();
  });
}
function cancelFrame() { if (frameReq) { cancelAnimationFrame(frameReq); frameReq = 0; } }
function flushSide() {
  sideAt = performance.now();
  for (const cp of tilesDirty) updateTile(cp);
  tilesDirty.clear();
  if (previewDirty) { previewDirty = false; drawPreview(); }
}
// everything a drag held back: called when the pen lifts (endDrag), before the stroke is finished
function flushDeferred() {
  flushSide();
  if (saveDirty) { saveDirty = false; scheduleSave(); }
}

// a change to what is drawn: each mode's `changed` hook (app-modes.js) with what changed: 'glyph' (one glyph or the
// work in hand), 'redraw' (everything drawn again, nothing saved), 'font' (the whole font: redrawn and saved)
function glyphChanged(cp = curCp) { return modeHook('changed', 'glyph', cp); }
function redrawAll() { return modeHook('changed', 'redraw'); }
function fontChanged() { return modeHook('changed', 'font'); }
// The typeface's style (Typeface style window): only letters drawn in squares get other outlines, the rest are only spaced, slanted
// or stretched. (With every letter's strokes worked out again at each step of a scrub, a few in a heavy brush stood still for seconds.)
let styleOnly = false;
function styleChanged() { styleOnly = true; try { return fontChanged(); } finally { styleOnly = false; } }
defineMode('design', { ink: () => designInk(), changed: what => { if (what === 'font') ownFontDirty = true; return what === 'glyph' ? designChanged() : designChanged(what === 'font', true); } });
defineMode('lettering', { ink: () => letterG(), changed: what => { if (what !== 'redraw') ownFontDirty = true; return pieceChanged(what === 'glyph' ? active : undefined); } });
defineMode('font', { ink: fontGlyph, changed: (what, cp) => glyphsChanged(what, cp) });
// Font mode (and 3D): the glyph's tile, the editor and the preview strip
function glyphsChanged(what, cp = curCp) {
  if (what !== 'redraw') ownFontDirty = true;
  if (what === 'glyph') return glyphRedraw(cp);
  if (styleOnly) { for (const cp of [...cache.keys()]) { const g = font.glyphs[cp]; if (!g || g.cells.size) cache.delete(cp); } }
  else cache.clear();
  for (const cp of tiles.keys()) updateTile(cp);
  draw();
  drawPreview();
  if (what === 'font') scheduleSave();
}
function glyphRedraw(cp) {
  cache.delete(cp);
  if (drag) {                             // mid-drag: paint at the next frame, the rest later (see redraw pacing above)
    tilesDirty.add(cp); previewDirty = true; saveDirty = true;
    drawSoon();
    return;
  }
  updateTile(cp);
  draw();
  drawPreview();
  scheduleSave();
}
function afterLoad(refit = true, keep = null) {
  Locks.warnings.clear();               // (a new project: the last one's padlock warnings go; its draws add its own)
  Locks.lockAll(font);
  Locks.preload(font);
  cache.clear();
  designCache = new WeakMap();          // (designSel stays: undo keeps the picture selected; selMedia() checks it is still there)
  if (keep) designReuse(keep);          // (undo / redo: drawing layers that did not change keep their ink)
  pieceLoaded();
  if (!font.glyphs[curCp] && !SET_CPS.has(curCp)) curCp = 65;
  sel = null;
  penPath = null;
  for (const cp in font.glyphs) {        // an outline left unfinished: keep drawing it, or close it
    const g = font.glyphs[cp];
    for (const pt of g.paths) {
      if (pt.closed || pt.guide) continue;      // (a construction line of the Shape tool is open for good)
      if (tool === 'pen' && +cp === curCp && !penPath) penPath = pt; else pt.closed = true;
    }
    g.paths = g.paths.filter(pt => pt.nodes.length >= (pt.closed ? 2 : 1));
  }
  buildGlyphPanel();
  syncInputs();
  syncGlyphUI();
  if (font.design && typeof mediaPlaySync === 'function') mediaPlaySync();
  syncUndo();
  nodeUI.refresh();
  if (refit) { for (const k in modeViews) delete modeViews[k]; fitView(); }
  draw();
  drawPreview();
  scheduleSave();
}
