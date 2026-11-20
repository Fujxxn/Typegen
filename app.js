(() => {
'use strict';

/* ============================================================
   Typegen — grid + freehand typeface editor
   Coordinates: one unit = one grid cell, y grows downward,
   y = 0 is the baseline. A cell (c, r) covers [c, c+1] x [r, r+1].
   ============================================================ */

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
    brushes: BR.defaultBrushes(),
    mode: 'font',                     // 'font' or 'lettering'
    piece: LT.newPiece(),             // the hand-drawn word of lettering mode
    locks: {},                        // brush locks: { [lockKey]: { engine, data } } (locks.js); filled by Locks.lockAll
  };
}
const newGlyph = cp => ({ adv: cp === 32 ? 4 : 8, cells: new Set(), strokes: [], paths: [] });

// embed: a project file (saveProject) also carries the frozen engines, helpers and data its locks use (Locks.embed);
// autosave and undo store the lock table only. A lock key seen for the first time is locked here, on sight.
function serialize(embed) {
  Locks.lockAll(font);
  const o = { app: 'typegen', version: 1, name: font.name, metrics: font.metrics, style: font.style, brushes: font.brushes, brushVersion: 40, mode: font.mode, piece: pieceOut(), locks: font.locks, glyphs: {} };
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
function cleanStrokes(arr) {
  return (Array.isArray(arr) ? arr : []).filter(st => st && Array.isArray(st.pts) && st.pts.length >= 2)
        .map(st => {
          const o = { w: clamp(+st.w || 1, 0.01, 8), pts: st.pts.map(Number).filter(Number.isFinite) };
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
          if (st.fg > 0 && FILL_CYCLE.includes(st.fm)) { o.fg = +st.fg; o.fm = st.fm; }
          if (['thread', 'spindle', 'body', 'thorn', 'claw', 'web', 'carve', 'bare', 'bundle', 'pad', 'via', 'ring', 'plane', 'scroll', 'twist', 'wave', 'hoop', 'frame', 'arch', 'spear', 'knot', 'husk', 'basket', 'post', 'shard', 'spike', 'plate', 'panel', 'strut', 'joint', 'vents'].includes(st.kind)) o.kind = st.kind;
          if (typeof st.brush === 'string') { o.brush = st.brush.slice(0, 24); o.s = 1; o.seed = +st.seed || 1; }
          if (o.brush === 'cybertrace') { o.brush = 'cybersigil'; o.pc = 1; }      // 'Cyber sigil — precise' is now a switch on Cyber sigil, kept by the stroke
          if (st.nib === 'flat') { o.nib = 'flat'; o.a = +st.a || 0; }
          if (Array.isArray(st.pr) && st.pr.length === o.pts.length / 2) o.pr = st.pr.map(v => clamp(+v || 1, 0.05, 3));
          return o;
        });
}
function cleanPaths(arr) {
  return (Array.isArray(arr) ? arr : []).filter(pt => pt && Array.isArray(pt.nodes) && pt.nodes.length >= 2).map(pt => ({
        closed: pt.closed !== false,
        ...(pt.cut ? { cut: true } : {}),
        ...(pt.guide ? { guide: true, ext: Number.isFinite(+pt.ext) ? +pt.ext : 0.3 } : {}),
        ...(pt.fill ? { fill: true } : {}),
        ...(pt.paintGroup ? { paintGroup: String(pt.paintGroup).slice(0, 24) } : {}),
        ...(pt.paint && Array.isArray(pt.paint) ? { paint: pt.paint.filter(st => st && Array.isArray(st.pts)).map(st => ({ w: +st.w || 0.5, neg: !!st.neg, pts: st.pts.filter(q => Array.isArray(q)).map(q => [+q[0] || 0, +q[1] || 0]), ...(Array.isArray(st.ws) && st.ws.length === st.pts.length ? { ws: st.ws.map(v => Math.max(0.01, +v || 0.01)) } : {}), ...(st.group !== undefined ? { group: String(st.group).slice(0, 24) } : {}) })) } : {}),
        ...(pt.fill && Array.isArray(pt.seed) && pt.seed.length === 2 ? { seed: [+pt.seed[0] || 0, +pt.seed[1] || 0] } : {}),
        nodes: pt.nodes.map(n => {
          const x = +n.x || 0, y = +n.y || 0, num = (v, d) => Number.isFinite(+v) ? +v : d;
          return { x, y, ix: num(n.ix, x), iy: num(n.iy, y), ox: num(n.ox, x), oy: num(n.oy, y), c: n.c !== false };
        }),
      }));
}

// A brush read from a file, kept raw: params are type-checked (finite numbers; an option param one of its options) but
// never clamped to the node's range (only kept inside a wide safety band around it, Locks.band), a missing param stays missing (each engine's paramsOf gives its own default), and
// a node type this engine does not know is kept with its params. Each stroke's
// engine reads the brush against its own NODE_DEFS when it draws (Locks.brushFor: unknown nodes left out and bridged,
// missing params defaulted by paramsOf). (BR.sanitizeBrush clamped, which redrew e.g. the Ribcage preset's outline line
// 0.0065 as 0.01 after every load.)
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
      if (d && d.options) { if (d.options.includes(v) || (typeof v === 'string' && v.length <= 40)) params[k] = v; }      // (an option this engine does not list is kept raw: a locked stroke's engine may have it; brushFor filters per engine)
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

function deserialize(str) {
  const o = JSON.parse(str);
  const f = newFont();
  if (typeof o.name === 'string') f.name = o.name.slice(0, 60);
  for (const k in f.metrics) if (Number.isFinite(+o.metrics?.[k])) f.metrics[k] = clamp(Math.round(+o.metrics[k]), 0, 40);
  f.metrics.ascent = Math.max(2, f.metrics.ascent);
  const s = o.style || {};
  if (['block', 'square', 'circle', 'diamond'].includes(s.shape)) f.style.shape = s.shape;
  f.style.roundInner = s.roundInner !== false;
  for (const k of ['radius', 'cellScale', 'width', 'slant', 'tracking']) if (Number.isFinite(+s[k])) f.style[k] = +s[k];
  for (const key in o.glyphs || {}) {
    const cp = +key, g = o.glyphs[key];
    if (!Number.isInteger(cp) || cp < 32 || cp > 0xffff || !g) continue;
    f.glyphs[cp] = {
      adv: clamp(Math.round(+g.adv * 100) / 100 || 8, 0.5, 60),
      cells: new Set((g.cells || []).filter(c => /^-?\d+,-?\d+$/.test(c))),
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
  }
  f.forksApplied = Locks.cleanApplied(o.forksApplied);
  f.locks = Locks.cleanLocks(o.locks, f.forksApplied);      // (engines/forks.js applied once per key: see Locks.applyForks)
  f.unlocked = Locks.cleanUnlocked(o.unlocked);
  for (const k in f.locks) delete f.unlocked[k];     // (a key with a lock is not unlocked)
  f.mode = o.mode === 'lettering' ? 'lettering' : 'font';
  try { f.piece = LT.sanitizePiece(o.piece, cleanStrokes, cleanPaths); } catch (e) { f.piece = LT.newPiece(); }
  return f;
}

let font = newFont();
let procSync = () => {};               // keeps the Processor panel on the brush in hand (set once it exists)
let curCp = 65;
let tool = 'pencil';
let clipboard = null;
const ui = { brushW: 1.2, nib: 'ink', nibAngle: -0.7, steady: 0.5, showGrid: true, showRef: true, magnet: true, magnetWidth: true, kind: '', latch: '', element: '', iron: '', wing: 'auto', neg: false, mirror: false, turns: 1, paintW: 1.4, paintBlade: true, ribStyle: 'claws', ribLoop: 'claws', ribMeet: 'auto', shapeSmooth: 0.7, shapeFat: 0.14, shapeCut: false, sigilStyle: 'blade', precise: false, sigilVar: { thorn: 'spike', scroll: 'hook', web: 'lobes' }, sigilGrow: 0.6 };   // latch: the stroke kind picked in the status strip; kind: latch, or the key held right now
// (ribDefault: only for a ribcage brush whose ribs node has no style; onLoaded: frozen engines arrived from IndexedDB
//  after the first draw, which drew those strokes live - clear the caches and draw again)
Locks.attach(() => font, { ribDefault: ui.ribStyle, onLoaded: () => { lockSamplesClear(); redrawAll(); lockRepaint(); lockRefreshHud(); } });
const view = { x: 0, y: 0, z: 30 };
const hist = [], fut = [];
let penPath = null;                    // vector outline being drawn with the pen
let sel = null;                        // node tool selection: { path, node | null }

const G = () => lettering() ? letterG() : font.glyphs[curCp] || (font.glyphs[curCp] = newGlyph(curCp));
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

function checkpoint() {
  hist.push(serialize());
  if (hist.length > 80) hist.shift();
  fut.length = 0;
  syncUndo();
}
function undo() {
  if (!hist.length) return;
  fut.push(serialize());
  font = keepState(deserialize(hist.pop()));
  afterLoad(false);
}
function redo() {
  if (!fut.length) return;
  hist.push(serialize());
  font = keepState(deserialize(fut.pop()));
  afterLoad(false);
}

let saveTimer = 0;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(LS_KEY, serialize()); } catch (e) { /* storage unavailable */ }
  }, 400);
}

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

function strokeContours(st, out) {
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
const mapPath = (path, fx, fy) => ({
  ...path,
  ...(path.seed ? { seed: [fx(path.seed[0]), fy(path.seed[1])] } : {}),
  ...(path.paint ? { paint: path.paint.map(st => ({ ...st, pts: st.pts.map(q => [fx(q[0]), fy(q[1])]) })) } : {}),
  nodes: path.nodes.map(n => ({ ...n, x: fx(n.x), ix: fx(n.ix), ox: fx(n.ox), y: fy(n.y), iy: fy(n.iy), oy: fy(n.oy) })),
});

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
    const i = adds.indexOf(p), [x, y] = polys[i][0];
    let depth = 0;
    polys.forEach((q, j) => { if (j !== i && inPoly(q, x, y)) depth++; });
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
  g.strokes.forEach((st, i) => { st.dk = cp * 1000 + (i % 1000); });
}
// opt.quick: draw coarsely (default: while a drag is on); the rig's perf check asks for it
function buildContours(g, opt) {
  const quick = opt && opt.quick !== undefined ? !!opt.quick : !!drag;
  dealPlaces(g);
  // A wing blade Cut still in the hand is left out: the onion skin (wingGhost) shows what it will take away instead.
  // A stroke that adds ink is drawn as it goes, like any other brush.
  if (drag && drag.k === 'brush' && drag.st && drag.st.neg && isWing(drag.st) && g.strokes.includes(drag.st)) g = { ...g, strokes: g.strokes.filter(st => st !== drag.st) };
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
  const res = engineDraw({
    strokes: g.strokes, mine: g.strokes.map(() => true), brushes: font.brushes, metrics: font.metrics, quick, brain: brainUse(), drag,
    ui: { ironParams, circuitParams },
    plain: strokeContours,      // (the plain no-brush pen stays in app.js)
  });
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
const previewRun = (strokes, brushes, opt) => engineDraw({ strokes, mine: strokes.map(() => true), brushes, metrics: font.metrics, quick: false, brain: null, drag: null, ui: { ironParams, circuitParams }, plain: strokeContours, ...opt });
const previewInk = (strokes, brushes, opt) => stackInk(previewRun(strokes, brushes, opt), [], !!(opt && opt.quick));
// ...or the ink and the cuts apart, for a picture that cuts with destination-out
const partsOf = res => ({ ink: res.pieces.flatMap(q => q.contours), cut: res.cuts.flatMap(q => q.cut) });

const f3 = v => Math.round(v * 1000) / 1000;
function toD(contours) {
  let d = '';
  for (const c of contours) {
    for (const s of c) d += s[0] + s.slice(1).map(f3).join(' ');
    d += 'Z';
  }
  return d;
}

const cache = new Map();
function gpath(cp) {
  let e = cache.get(cp);
  if (!e) {
    const g = font.glyphs[cp];
    // (a contour with a NaN in it is dropped: the browser stops reading a path at the first bad number, so one broken
    //  piece - an Ironwork basket, once - blanked every outline drawn after it in the letter)
    const cs = (g ? buildContours(g) : []).filter(c => c.every(s => s.every((v, i) => i === 0 || Number.isFinite(v))));
    const d = toD(cs);
    e = { cs, d, p: new Path2D(d) };
    cache.set(cp, e);
  }
  return e;
}
const slantTan = () => Math.tan(font.style.slant * Math.PI / 180);

/* ---------------- change notifications ---------------- */

function glyphChanged(cp = curCp) {
  if (lettering()) return pieceChanged(active);
  cache.delete(cp);
  updateTile(cp);
  draw();
  drawPreview();
  scheduleSave();
}
function redrawAll() {                  // every glyph drawn again, nothing saved (fontChanged without the save)
  if (lettering()) return pieceChanged();
  cache.clear();
  for (const cp of tiles.keys()) updateTile(cp);
  draw();
  drawPreview();
}
function fontChanged() {
  if (lettering()) return pieceChanged();
  cache.clear();
  for (const cp of tiles.keys()) updateTile(cp);
  draw();
  drawPreview();
  scheduleSave();
}
function afterLoad(refit = true) {
  Locks.warnings.clear();               // (a new project: the last one's padlock warnings go; its draws add its own)
  Locks.lockAll(font);
  Locks.preload(font);
  cache.clear();
  pieceLoaded();
  if (!font.glyphs[curCp] && !SET_CPS.has(curCp)) curCp = 65;
  sel = null;
  penPath = null;
  for (const cp in font.glyphs) {        // an outline left unfinished: keep drawing it, or close it
    const g = font.glyphs[cp];
    for (const pt of g.paths) {
      if (pt.closed) continue;
      if (tool === 'pen' && +cp === curCp && !penPath) penPath = pt; else pt.closed = true;
    }
    g.paths = g.paths.filter(pt => pt.nodes.length >= (pt.closed ? 2 : 1));
  }
  buildGlyphPanel();
  syncInputs();
  syncGlyphUI();
  syncUndo();
  nodeUI.refresh();
  if (refit) fitView();
  draw();
  drawPreview();
  scheduleSave();
}

/* ---------------- glyph overview (left panel) ---------------- */

const tiles = new Map();
const SVG_NS = 'http://www.w3.org/2000/svg';

function customCps() {
  return Object.keys(font.glyphs).map(Number).filter(cp => !SET_CPS.has(cp)).sort((a, b) => a - b);
}

function buildGlyphPanel() {
  const list = $('#glyphList');
  list.replaceChildren();
  tiles.clear();
  const groups = SETS.map(s => ({ name: s.name, cps: [...s.chars].map(c => c.codePointAt(0)) }));
  const custom = customCps();
  if (custom.length) groups.push({ name: 'Custom', cps: custom });
  for (const grp of groups) {
    const t = document.createElement('div');
    t.className = 'set-title';
    t.textContent = grp.name;
    const wrap = document.createElement('div');
    wrap.className = 'tiles';
    for (const cp of grp.cps) {
      const b = document.createElement('button');
      b.className = 'tile';
      b.dataset.cp = cp;
      tiles.set(cp, b);
      wrap.append(b);
      updateTile(cp);
    }
    list.append(t, wrap);
  }
}

function tileName(cp) {
  const g = font.glyphs[cp];
  if (cp === 32) return 'space';
  if (isPUA(cp)) return g?.label || 'symbol';
  return String.fromCodePoint(cp);
}

function updateTile(cp) {
  const el = tiles.get(cp);
  if (!el) return;
  const g = font.glyphs[cp], m = font.metrics, s = font.style;
  el.replaceChildren();
  el.classList.toggle('on', cp === curCp);
  el.title = `${tileName(cp)}  ${cpLabel(cp)}`;
  if (g && !isEmpty(g)) {
    const tan = slantTan();
    const w = g.adv * s.width + tan * m.ascent, h = rows();
    const side = Math.max(w, h) + 2;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `${(w - side) / 2} ${-m.ascent - (side - h) / 2} ${side} ${side}`);
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', gpath(cp).d);
    path.setAttribute('transform', `matrix(${s.width} 0 ${-tan} 1 0 0)`);
    svg.append(path);
    el.append(svg);
    if (isPUA(cp) || cp === 32) return;
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = String.fromCodePoint(cp);
    el.append(tag);
  } else {
    const ph = document.createElement('span');
    ph.className = 'ph';
    ph.textContent = cp === 32 ? '␣' : isPUA(cp) ? (g?.label || '◇').slice(0, 4) : String.fromCodePoint(cp);
    if (isPUA(cp)) ph.style.fontSize = '10px';
    el.append(ph);
  }
}

function selectGlyph(cp) {
  finishPen();
  sel = null;
  const prev = curCp;
  curCp = cp;
  G();
  tiles.get(prev)?.classList.remove('on');
  const el = tiles.get(cp);
  if (el) { el.classList.add('on'); el.scrollIntoView({ block: 'nearest' }); }
  syncGlyphUI();
  fitView();
  draw();
}

function stepGlyph(dir) {
  const order = [...tiles.keys()];
  const i = order.indexOf(curCp);
  selectGlyph(order[(i + dir + order.length) % order.length]);
}

/* ---------------- editor canvas ---------------- */

const cv = $('#cv'), ctx = cv.getContext('2d');
let cw = 0, chh = 0, dpr = 1;
let drag = null, hover = null, spaceDown = false;

function resizeCanvas() {
  const r = $('#canvasWrap').getBoundingClientRect();
  dpr = window.devicePixelRatio || 1;
  cw = r.width; chh = r.height;
  cv.width = Math.round(cw * dpr); cv.height = Math.round(chh * dpr);
}

function fitView() {
  if (lettering()) return fitLettering();
  const g = G(), m = font.metrics, h = rows();
  const ins = insets(), aw = cw - ins.l - ins.r, ah = chh - ins.t - ins.b;   // area not covered by docked UI
  view.z = clamp(Math.min((aw - 220) / g.adv, (ah - 60) / h), 4, 70);
  view.user = false;                     // fitted by the app: keep fitting when the window changes size
  view.x = Math.round(ins.l + (aw - g.adv * view.z) / 2);
  view.y = Math.round(ins.t + (ah - h * view.z) / 2 + m.ascent * view.z);
  syncZoom();
}
const syncZoom = () => { $('#zoomBtn').textContent = Math.round(view.z / 30 * 100) + '%'; };

function draw() {
  procSync();
  if (Locks.warnings.size) lockWarnCheck();         // (a locked key draws with the current code: one toast a session)
  if (lettering()) return drawLettering();
  const g = G(), m = font.metrics, z = view.z;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1e1e1e';
  ctx.fillRect(0, 0, cw, chh);

  const fx = view.x, fy = view.y - m.ascent * z, fw = g.adv * z, fh = rows() * z;

  // frame label, like a design-tool frame title
  ctx.font = '11px Inter, "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(`${tileName(curCp)}   ${cpLabel(curCp)}   ${g.adv} wide`, fx, fy - 12);

  // frame
  ctx.fillStyle = '#fff';
  ctx.fillRect(fx, fy, fw, fh);

  ctx.save();
  ctx.beginPath();
  ctx.rect(fx, fy, fw, fh);
  ctx.clip();

  // an image of your own to trace over: fitted to the height of the frame, top-left corner on the frame's corner
  if (ui.traceImg) {
    ctx.globalAlpha = 0.35;
    ctx.drawImage(ui.traceImg, fx, fy, fh * ui.traceImg.width / ui.traceImg.height, fh);
    ctx.globalAlpha = 1;
  }
  // faint reference letter to trace over
  if (ui.showRef && !ui.traceImg && !isPUA(curCp) && curCp !== 32) {
    ctx.font = `${m.cap * z / 0.716}px Arial, Helvetica, sans-serif`;
    ctx.fillStyle = 'rgba(13,153,255,0.13)';
    ctx.fillText(String.fromCodePoint(curCp), fx + 0.5 * z, view.y);
  }

  // grid
  if (ui.showGrid && z >= 5) {
    ctx.beginPath();
    for (let c = 1; c < g.adv; c++) { const x = Math.round(fx + c * z) + 0.5; ctx.moveTo(x, fy); ctx.lineTo(x, fy + fh); }
    for (let r = 1; r < rows(); r++) { const y = Math.round(fy + r * z) + 0.5; ctx.moveTo(fx, y); ctx.lineTo(fx + fw, y); }
    ctx.strokeStyle = '#e4e4e4';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();

  // ink
  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(z, z);
  ctx.fillStyle = '#111';
  ctx.fill(gpath(curCp).p, 'nonzero');
  if (drag?.k === 'line') {
    const tmp = [];
    strokeContours({ w: ui.brushW, pts: [drag.a.x, drag.a.y, drag.b.x, drag.b.y] }, tmp);
    ctx.fillStyle = 'rgba(13,153,255,0.7)';
    ctx.fill(new Path2D(toD(tmp)));
  }
  ctx.restore();

  if (tool === 'pen' || tool === 'node') drawVectorOverlay(g);
  if (tool === 'shape') { drawShapeGuides(g); drawSweepGuides(g); drawPaintGuides(g); }
  if (tool === 'sweep') { drawShapeGuides(g); drawSweepGuides(g); }
  if (tool === 'paint') { drawShapeGuides(g); drawPaintGuides(g); }
  if (tool === 'width') drawStrokeLines(g);

  // guides
  const guide = (row, label, color) => {
    const y = Math.round(view.y - row * z) + 0.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(fx - 26, y); ctx.lineTo(fx + fw + 26, y); ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = '10px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(label, fx - 32, y + 3);
  };
  guide(m.cap, 'Cap', 'rgba(13,153,255,0.75)');
  guide(m.xh, 'x-height', 'rgba(13,153,255,0.75)');
  guide(0, 'Baseline', '#f24822');
  ctx.textAlign = 'left';

  // hover cell / rectangle preview
  ctx.strokeStyle = '#0d99ff';
  ctx.lineWidth = 1.5;
  if (drag?.k === 'rect') {
    const c0 = Math.min(drag.c0, drag.c1), c1 = Math.max(drag.c0, drag.c1);
    const r0 = Math.min(drag.r0, drag.r1), r1 = Math.max(drag.r0, drag.r1);
    ctx.fillStyle = drag.erase ? 'rgba(242,72,34,0.3)' : 'rgba(13,153,255,0.3)';
    ctx.fillRect(view.x + c0 * z, view.y + r0 * z, (c1 - c0 + 1) * z, (r1 - r0 + 1) * z);
    ctx.strokeRect(view.x + c0 * z, view.y + r0 * z, (c1 - c0 + 1) * z, (r1 - r0 + 1) * z);
  } else if (hover && !drag && ['pencil', 'rect', 'fill'].includes(tool) && inFrame(hover.c, hover.r)) {
    ctx.strokeRect(view.x + hover.c * z + 0.5, view.y + hover.r * z + 0.5, z - 1, z - 1);
  } else if (hover && ['brush', 'line', 'eraser'].includes(tool)) {
    const rad = (tool === 'eraser' ? 0.5 : ui.brushW / 2) * z, kindOn = tool !== 'eraser' && brushId() ? (ironBrush() ? ui.iron : (flowBrush() && ui.kind) || (circuitBrush() ? ui.element : wingBrush() ? ui.wing : '')) : '', threadMode = kindOn === 'thread';
    ctx.beginPath();
    if (kindOn) ctx.setLineDash([3, 3]);
    ctx.arc(view.x + hover.x * z, view.y + hover.y * z, Math.max(rad, 2), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (threadMode) { ctx.beginPath(); ctx.arc(view.x + hover.x * z, view.y + hover.y * z, Math.max(threadW() / 2 * z, 1.5), 0, Math.PI * 2); ctx.fill(); }
    if (kindOn) { const cutting = wingBrush() && tool === 'brush' && (altDown || ui.neg); ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = cutting ? '#f24822' : '#0d99ff'; ctx.fillText((cutting ? 'Cut · ' : '') + KIND_NAMES[kindOn], view.x + hover.x * z + Math.max(rad, 2) + 8, view.y + hover.y * z - 8); }
    if (tool === 'brush' && flowBrush() && (ui.sigilStyle !== 'blade' || ui.precise)) { ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#0d99ff'; ctx.fillText(snapFinLabel() || sigilLabel(), view.x + hover.x * z + Math.max(rad, 2) + 8, view.y + hover.y * z + (kindOn ? 6 : -8)); }
    if (drag && drag.k === 'size') {
      ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#0d99ff';
      ctx.fillText(ui.brushW.toFixed(2), view.x + hover.x * z + Math.max(rad, 2) + 8, view.y + hover.y * z + 4);
    }
  }

  ctx.save();                                            // onion skin of the wing blade stroke in hand, or of the click to come
  ctx.translate(view.x, view.y); ctx.scale(z, z);
  paintWingGhost(z);
  ctx.restore();

  // frame outline + width handle
  ctx.strokeStyle = '#0d99ff';
  ctx.lineWidth = 1;
  ctx.strokeRect(fx - 0.5, fy - 0.5, fw + 1, fh + 1);
  ctx.fillStyle = '#fff';
  const handle = (x, y, w, h) => { ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); };
  handle(fx + fw - 3.5, fy + fh / 2 - 9.5, 7, 19);          // glyph width
  handle(fx + fw / 2 - 9.5, fy - 4.5, 19, 7);               // ascender
  handle(fx + fw / 2 - 9.5, fy + fh - 3.5, 19, 7);          // descender
  syncBar();
}

function drawVectorOverlay(g) {
  const z = view.z, X = x => view.x + x * z, Y = y => view.y + y * z;
  const trace = (nodes, closed) => {
    ctx.beginPath();
    ctx.moveTo(X(nodes[0].x), Y(nodes[0].y));
    const n = nodes.length;
    for (let i = 1; i <= (closed ? n : n - 1); i++) {
      const a = nodes[i - 1], b = nodes[i % n];
      ctx.bezierCurveTo(X(a.ox), Y(a.oy), X(b.ix), Y(b.iy), X(b.x), Y(b.y));
    }
  };
  const handles = n => {
    ctx.strokeStyle = '#0d99ff';
    ctx.fillStyle = '#fff';
    for (const [hx, hy] of [[n.ix, n.iy], [n.ox, n.oy]]) {
      if (hx === n.x && hy === n.y) continue;
      ctx.beginPath(); ctx.moveTo(X(n.x), Y(n.y)); ctx.lineTo(X(hx), Y(hy)); ctx.stroke();
      ctx.beginPath(); ctx.arc(X(hx), Y(hy), 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  };
  ctx.lineWidth = 1.2;
  for (const pt of g.paths) {
    const active = pt === penPath || sel?.path === pt;
    trace(pt.nodes, pt.closed);
    ctx.strokeStyle = active ? '#0d99ff' : 'rgba(13,153,255,0.6)';
    ctx.stroke();
  }
  if (penPath && hover && !drag) {       // rubber band to where the next point would go
    const last = penPath.nodes[penPath.nodes.length - 1];
    ctx.beginPath();
    ctx.moveTo(X(last.x), Y(last.y));
    ctx.bezierCurveTo(X(last.ox), Y(last.oy), X(hover.x), Y(hover.y), X(hover.x), Y(hover.y));
    ctx.strokeStyle = 'rgba(13,153,255,0.6)';
    ctx.stroke();
  }
  if (sel?.node) handles(sel.node);
  if (drag?.k === 'pen') handles(drag.node);
  for (const pt of g.paths) {
    pt.nodes.forEach((n, i) => {
      const first = pt === penPath && i === 0;
      ctx.fillStyle = sel?.node === n ? '#0d99ff' : '#fff';
      ctx.strokeStyle = '#0d99ff';
      ctx.beginPath();
      if (first) ctx.arc(X(n.x), Y(n.y), 5, 0, Math.PI * 2); else ctx.rect(X(n.x) - 3.5, Y(n.y) - 3.5, 7, 7);
      ctx.fill(); ctx.stroke();
    });
  }
}

/* ---------------- pointer tools ---------------- */

/* ----- pen and node editing ----- */

function finishPen() {
  if (!penPath) return;
  const g = G(), pt = penPath, tol = 2 / view.z;
  penPath = null;
  pt.nodes = pt.nodes.filter((n, i) => !i || Math.hypot(n.x - pt.nodes[i - 1].x, n.y - pt.nodes[i - 1].y) > tol);
  if (pt.nodes.length >= 3) pt.closed = true; else g.paths = g.paths.filter(q => q !== pt);
  glyphChanged();
}

function hitNode(p) {
  const tol = 8 / view.z, paths = G().paths;
  for (let i = paths.length - 1; i >= 0; i--)
    for (const node of paths[i].nodes) if (Math.hypot(p.x - node.x, p.y - node.y) < tol) return { path: paths[i], node };
  return null;
}
function hitHandle(p) {
  const n = sel?.node, tol = 7 / view.z;
  if (!n) return null;
  if ((n.ox !== n.x || n.oy !== n.y) && Math.hypot(p.x - n.ox, p.y - n.oy) < tol) return 'o';
  if ((n.ix !== n.x || n.iy !== n.y) && Math.hypot(p.x - n.ix, p.y - n.iy) < tol) return 'i';
  return null;
}
function hitPath(p) {
  const paths = G().paths;
  for (let i = paths.length - 1; i >= 0; i--)
    if (paths[i].closed && inPoly(flattenPath(paths[i].nodes), p.x, p.y)) return paths[i];
  return null;
}
function hitSegment(p) {
  let best = null, bestD = 6 / view.z;
  for (const path of G().paths) {
    const n = path.nodes.length;
    for (let i = 0; i < (path.closed ? n : n - 1); i++) for (let s = 1; s < 20; s++) {
      const [x, y] = bezPoint(path.nodes[i], path.nodes[(i + 1) % n], s / 20), d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = { path, i, t: s / 20 }; }
    }
  }
  return best;
}
// Add a node on a curve without changing its shape.
function splitSegment(path, i, t) {
  const a = path.nodes[i], b = path.nodes[(i + 1) % path.nodes.length];
  const L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const q0 = L([a.x, a.y], [a.ox, a.oy]), q1 = L([a.ox, a.oy], [b.ix, b.iy]), q2 = L([b.ix, b.iy], [b.x, b.y]);
  const r0 = L(q0, q1), r1 = L(q1, q2), s = L(r0, r1);
  [a.ox, a.oy] = q0;
  [b.ix, b.iy] = q2;
  const node = { x: s[0], y: s[1], ix: r0[0], iy: r0[1], ox: r1[0], oy: r1[1], c: false };
  path.nodes.splice(i + 1, 0, node);
  return node;
}
// Corner <-> smooth.
function toggleNode(path, n) {
  if (n.ox !== n.x || n.oy !== n.y || n.ix !== n.x || n.iy !== n.y) {
    n.ix = n.ox = n.x; n.iy = n.oy = n.y; n.c = true;
    return;
  }
  const i = path.nodes.indexOf(n), N = path.nodes.length, a = path.nodes[(i + N - 1) % N], b = path.nodes[(i + 1) % N];
  let dx = b.x - a.x, dy = b.y - a.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l; dy /= l;
  const la = Math.hypot(n.x - a.x, n.y - a.y) / 3, lb = Math.hypot(b.x - n.x, b.y - n.y) / 3;
  n.ix = n.x - dx * la; n.iy = n.y - dy * la;
  n.ox = n.x + dx * lb; n.oy = n.y + dy * lb;
  n.c = false;
}
function deleteSelection() {
  const g = G();
  if (!sel) return false;
  checkpoint();
  if (sel.node) sel.path.nodes = sel.path.nodes.filter(n => n !== sel.node);
  if (!sel.node || sel.path.nodes.length < 3) g.paths = g.paths.filter(pt => pt !== sel.path);
  sel = null;
  glyphChanged();
  return true;
}

/* ----- thickness tool: drag up or down on a stroke to fatten or thin it right there ----- */

function hitStroke(p) {
  const strokes = G().strokes;
  let best = null, bestD = Infinity;
  for (const st of strokes) {
    const reach = st.w * 0.6 + 8 / view.z;
    const q = st.pts;
    for (let i = 0; i + 1 < q.length; i += 2) {
      // distance to the piece of line after this point, so long straight strokes can be grabbed anywhere
      const d = i + 3 < q.length ? segDist(p.x, p.y, q[i], q[i + 1], q[i + 2], q[i + 3]) : Math.hypot(p.x - q[i], p.y - q[i + 1]);
      if (d < reach && d < bestD) { bestD = d; best = { st, i: i / 2 }; }
    }
  }
  return best;
}

// Give a stroke enough points, and a thickness value on each, to be reshaped.
function makeEditable(st) {
  if (st.pts.length >= 4 && (!st.s || st.pts.length < 12)) {
    const out = [];
    for (let i = 0; i + 3 < st.pts.length; i += 2) {
      const ax = st.pts[i], ay = st.pts[i + 1], bx = st.pts[i + 2], by = st.pts[i + 3];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.2));
      for (let k = 0; k < n; k++) out.push(f3(ax + (bx - ax) * k / n), f3(ay + (by - ay) * k / n));
    }
    out.push(st.pts[st.pts.length - 2], st.pts[st.pts.length - 1]);
    st.pr = null;
    st.pts = out;
  }
  if (st.pts.length >= 6) st.s = 1;
  if (!st.pr || st.pr.length !== st.pts.length / 2) st.pr = Array.from({ length: st.pts.length / 2 }, () => 1);
}

function drawStrokeLines(g) {
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(13,153,255,0.9)';
  for (const st of g.strokes) {
    ctx.beginPath();
    for (let i = 0; i + 1 < st.pts.length; i += 2) {
      const x = view.x + st.pts[i] * view.z, y = view.y + st.pts[i + 1] * view.z;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
}

/* ----- magnetic tracing ----- */

// With a tracing image loaded, a stroke drawn roughly over a shape slides sideways onto the middle of it.
// The image is fitted to the frame height with its top-left corner on the frame's corner (see draw()).
// A stroke that was not drawn over the image's ink is left exactly as drawn. One that hops from one shape to the
// next comes back as several strokes: the extra ones are returned.
function magnetize(st) {
  if (lettering()) return null;        // the tracing image is fitted to a glyph frame, not to a letter of a piece
  if (!ui.traceField || !ui.magnet || st.pts.length < 4) return null;
  const field = ui.traceField, map = { k: field.H / rows(), ox: 0, oy: -font.metrics.ascent };
  if (ui.magnetWidth) {
    // the picture also knows how thick the blade is and where its needle ends
    const parts = BR.fitToInk(st.pts, field, map, BR.inkTaken(G().strokes.filter(s => s !== st), field, map));
    if (!parts.length) return null;
    const take = (s, p) => { s.pts = p.pts.map(f3); s.w = f3(p.w); s.pr = p.pr.map(f3); s.fit = 1; s.traced = 1; delete s.thread; return s; };
    take(st, parts[0]);
    return parts.slice(1).map((p, i) => take({ ...st, seed: (st.seed || 1) + i + 1 }, p));
  }
  let onInk = 0;
  for (let i = 0; i < st.pts.length; i += 2) if (BR.inkDepth(field, (st.pts[i] - map.ox) * map.k, (st.pts[i + 1] - map.oy) * map.k) > 0) onInk++;
  const pts = BR.snapToInk(st.pts, field, map, 0.7);
  if (onInk * 4 < st.pts.length / 2 && pts.every((v, i) => Math.abs(v - st.pts[i]) < 1e-6)) return null;
  st.traced = 1;
  st.pts = pts.map(f3);
  return null;
}

/* ----- brushes ----- */


/* ----- the Snap brain (snapBrainOut): a small model inside the brush ----- */
// It draws with what it was trained on - the reference letters, by reward and punishment (_test/snap-brain-*.js) -
// and nothing else: what you draw, undo or gesture here is never used to train it, and nothing about it is stored.
// Its training log ships with it (snap-brain-data.js) and is shown in the Brush AI panel.
const BRAIN_ON = 'typegen.snapBrain.on';
try { localStorage.removeItem('typegen.snapBrain.user'); localStorage.removeItem('typegen.snapBrain.log'); } catch (e) { /* (left by an earlier build that learned from the hand: cleared) */ }
const snapBrain = (() => {
  const T = window.SNAP_BRAIN_TRAINED || {};
  let on = true; try { on = localStorage.getItem(BRAIN_ON) !== '0'; } catch (e) { /* default on */ }
  return { id: 'trained:' + ((T.meta && T.meta.file) || 'none'), W: T.W || {}, mem: T.mem || null, memH: T.memH || 0.3, on };
})();
const brainUse = () => snapBrain.on ? snapBrain : null;
// A frozen engine's Snap brain: made the same way from the brain in its own data snapshot (not window's), switched by
// the same Brush AI toggle (Locks.draw only asks when the live call has a brain, so snapBrain.on is true then).
const frozenBrains = new WeakMap();
function brainFrom(data) {
  if (!data) return null;
  let b = frozenBrains.get(data);
  if (!b) { const T = data.SNAP_BRAIN_TRAINED || {}; b = { id: 'trained:' + ((T.meta && T.meta.file) || 'none'), W: T.W || {}, mem: T.mem || null, memH: T.memH || 0.3, on: true }; frozenBrains.set(data, b); }
  return b;
}
// Every glyph and preview goes through here: each stroke is drawn by the engine its lock key resolves to (Locks.draw).
function engineDraw(input) { return Locks.draw(input, { brain: brainFrom }); }
function brainRender() {
  const T = window.SNAP_BRAIN_TRAINED, meta = T && T.meta;
  $('#brainOn').checked = snapBrain.on;
  $('#brainSum').textContent = meta ? `Trained only on the reference letters, by reward and punishment: ${meta.steps} rewarded or punished steps, ${meta.memories || 0} remembered strokes. Match ${meta.from}% → ${meta.to}%, overlap ${meta.iouFrom}% → ${meta.iouTo}%. What you draw here is never used to train it.` : 'No training loaded: the plain rules draw.';
  const list = $('#brainList'); list.textContent = '';
  for (const e of ((meta && meta.log) || []).slice().reverse()) { const row = document.createElement('div'); row.className = 'brain-row ' + e.kind; const tx = document.createElement('span'); tx.textContent = e.text; row.append(tx); list.append(row); }
}

// Cyber sigil, Snap: how a stroke was finished picks its ends, where the rules alone cannot know.
//   a quick flick at the end (the last moments are the fastest of the stroke, 1.3x its body)  -> 'flick': a needle lash
//   holding still a clear moment (0.3 s) before lifting -> 'stop': the end is blunt and round. (A pause at the start
//   is NOT read: new hands always pause when they put the pen down - startDwell is off)
//   anything else -> null: the rules decide. raw: [{ x, y, t }] in glyph units and ms; tUp: when the pen came up.
// Tuned with _test/snap-finish-stress.js (simulated hands: mouse 60/125 Hz, pen 120/240 Hz with tremor, zoom 12-90):
//   px: how far (screen px) a pen may tremble and still be still; dwell / startDwell: ms held still for a blunt end /
//   start; flick: end speed against the stroke's body (everything but its last cut share, at least 3 windows); top: the
//   end against the fastest the stroke went; window: ms of motion read as 'the end'; minMove: ms of stroke a flick needs
const SNAP_FIN = { still: 0.15, px: 4, dwell: 300, startDwell: Infinity, flick: 1.3, accel: 1.0, window: 35, minMove: 110, cut: 0.35, top: 0.9 };
function snapFinish(raw, tUp, w, eps) {
  const n = raw.length; if (n < 3) return null;
  const F = SNAP_FIN; eps = eps || Math.max(F.still, 0.25 * (w || 1));      // (eps: how far a still pen may wander, in glyph units - the app passes a few screen pixels)
  // how long the pen stayed put at each end (a still mouse sends nothing: the hold shows as the wait for the next sample)
  let i = n - 1; while (i > 0 && Math.hypot(raw[i - 1].x - raw[n - 1].x, raw[i - 1].y - raw[n - 1].y) < eps) i--;
  const endDwell = tUp - raw[i].t;
  let j = 0; while (j < n - 1 && Math.hypot(raw[j + 1].x - raw[0].x, raw[j + 1].y - raw[0].y) < eps) j++;
  const startDwell = raw[Math.min(j + 1, n - 1)].t - raw[0].t;
  // speed over a window of time ending at sample `at`
  const pace = (at, win) => { let len = 0, k = at; while (k > 0 && raw[at].t - raw[k - 1].t <= win) { len += Math.hypot(raw[k].x - raw[k - 1].x, raw[k].y - raw[k - 1].y); k--; } const span = raw[at].t - raw[k].t; return span > 0 ? { v: len / span, k } : { v: 0, k }; };
  // a flick: the last moments of moving are at least as fast as the stroke's own cruising peak, and still speeding up.
  // (a stroke simply lifted while moving ends slower than its peak; one that eases out ends slow)
  // (the body of the stroke is everything before its last stretch - at least three windows, or 30% of the moving time -
  //  so a long, gradual speed-up at the end is compared with the stroke as it was, not with itself)
  const endP = pace(i, F.window), moving = raw[i].t - raw[j].t, tc = raw[i].t - Math.max(3 * F.window, F.cut * moving);
  let peak = 0, kc = 0; for (let k = 1; k <= i && raw[k].t <= tc; k++) { const p = pace(k, F.window); if (p.k < k) peak = Math.max(peak, p.v); kc = k; }
  const before = kc > 0 ? pace(kc, F.window).v : 0;
  let top = 0; for (let k = 1; k < endP.k; k++) { const p = pace(k, F.window); if (p.k < k) top = Math.max(top, p.v); }      // (a flick's end is the fastest the stroke ever went)
  const flick = moving >= F.minMove && peak > 0 && endP.v >= F.flick * peak && endP.v >= F.accel * before && endP.v >= F.top * top;      // (a flick needs some stroke before it to be faster than)
  const end = endDwell >= F.dwell ? 'stop' : flick ? 'flick' : null;
  const start = startDwell >= F.startDwell ? 'stop' : null;
  return start || end ? [start, end] : null;
}

// Turn the raw pointer trail into a clean stroke: smooth it, thin it out, and for the ink
// brush derive thickness from pen pressure (or drawing speed with a mouse) with tapered ends.
function finishStroke(st, raw, tUp) {
  const n = raw.length;
  { const o = st.sty && BR.parseSigilSty(st.sty); if (o && o.style === 'snap') { const f = snapFinish(raw, tUp == null ? (raw.length ? raw[raw.length - 1].t : 0) : tUp, st.w, SNAP_FIN.px / view.z); if (f) st.fin = f; else delete st.fin; } }
  if (n < 4) { st.pts = raw.flatMap(q => [f3(q.x), f3(q.y)]); delete st.s; delete st.nib; delete st.a; return; }
  let pts = raw.map(q => [q.x, q.y]);
  let pr = null;
  if (ui.nib === 'ink' || st.brush) {
    pr = raw.map((q, i) => {
      if (q.pen && q.p > 0) return 0.3 + q.p * 1.1;
      if (!i) return 1;
      const d = Math.hypot(q.x - raw[i - 1].x, q.y - raw[i - 1].y), dt = Math.max(q.t - raw[i - 1].t, 1);
      return clamp(1.3 - d * view.z / dt * 0.45, 0.4, 1.3);     // faster on screen = thinner
    });
    for (let pass = 0; pass < 4; pass++) pr = pr.map((v, i) => (pr[Math.max(i - 1, 0)] + 2 * v + pr[Math.min(i + 1, n - 1)]) / 4);
  }
  // node brushes take thickness from real pen pressure or the Thickness tool, never from mouse speed
  if (st.brush && !raw.some(q => q.pen && q.p > 0)) pr = null;
  for (let pass = 0; pass < 2; pass++)
    pts = pts.map((q, i) => (i && i < n - 1) ? [(pts[i - 1][0] + 2 * q[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * q[1] + pts[i + 1][1]) / 4] : q);
  const keep = [0];
  for (let i = 1; i < n - 1; i++) {
    const k = pts[keep[keep.length - 1]];
    if (Math.hypot(pts[i][0] - k[0], pts[i][1] - k[1]) >= 0.18) keep.push(i);
  }
  keep.push(n - 1);
  st.pts = keep.flatMap(i => [f3(pts[i][0]), f3(pts[i][1])]);
  st.s = 1;
  const more = (st.kind === 'web' || st.kind === 'carve' || CIRCUIT_EXTRA.includes(st.kind) || ironOf(st.brush) || wingOf(st.brush)) ? null : magnetize(st);
  if (more && more.length) G().strokes.push(...more);
  if (pr && !st.fit) {                // thickness read from the picture wins over pen pressure
    const len = [0];
    for (let k = 1; k < keep.length; k++) len.push(len[k - 1] + Math.hypot(pts[keep[k]][0] - pts[keep[k - 1]][0], pts[keep[k]][1] - pts[keep[k - 1]][1]));
    const total = len[len.length - 1], taper = Math.max(Math.min(1.4, total / 3), 0.01);
    // node brushes get the raw pressure; tapering is a node of its own there
    st.pr = keep.map((i, k) => Math.round(pr[i] * (st.brush ? 1 : Math.min(1, 0.18 + 0.82 * Math.min(len[k], total - len[k]) / taper)) * 100) / 100);
  }
  const snapSty = st.sty && BR.parseSigilSty(st.sty);      // (Snap keeps its corners: it throws a needle off each one, see snapInk)
  if (st.brush && !st.fit && st.kind !== 'web' && st.kind !== 'carve' && !circuitOf(st.brush) && !ironOf(st.brush) && !wingOf(st.brush) && !(snapSty && snapSty.style === 'snap')) splitAtCorners(st);
}

// A node-brush stroke that doubles back on itself (a V or a zigzag drawn without lifting the pen) is really several
// blades meeting at a point. Cut it there, so each arm is a stroke of its own and the corner becomes a joint.
function splitAtCorners(st) {
  const n = st.pts.length / 2, ARM = 0.45;
  if (n < 5) return;
  const X = i => st.pts[i * 2], Y = i => st.pts[i * 2 + 1];
  const reach = (i, step) => { let j = i; while (j + step >= 0 && j + step < n && Math.hypot(X(j) - X(i), Y(j) - Y(i)) < ARM) j += step; return Math.hypot(X(j) - X(i), Y(j) - Y(i)) >= ARM * 0.8 ? j : -1; };
  const turn = new Float32Array(n).fill(1);            // cosine of the turn at each point (1 = straight on, -1 = straight back)
  for (let i = 1; i < n - 1; i++) {
    const a = reach(i, -1), b = reach(i, 1);
    if (a < 0 || b < 0) continue;
    const ux = X(i) - X(a), uy = Y(i) - Y(a), vx = X(b) - X(i), vy = Y(b) - Y(i);
    turn[i] = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) || 1) * (Math.hypot(vx, vy) || 1));
  }
  const cuts = [];
  while (cuts.length < 4) {
    let best = -1, bc = -0.2;                           // sharper than about 100 degrees
    for (let i = 1; i < n - 1; i++) if (turn[i] < bc && cuts.every(c => Math.hypot(X(c) - X(i), Y(c) - Y(i)) > ARM * 1.5)) { bc = turn[i]; best = i; }
    if (best < 0) break;
    cuts.push(best);
  }
  if (!cuts.length) return;
  cuts.sort((a, b) => a - b);
  const pts = st.pts, pr = st.pr && st.pr.length === n ? st.pr : null, bounds = [0, ...cuts, n - 1], g = G();
  for (let k = 0; k < bounds.length - 1; k++) {
    const a = bounds[k], b = bounds[k + 1], piece = k ? { ...st, seed: (st.seed || 1) + k } : st;
    piece.pts = pts.slice(a * 2, b * 2 + 2);
    if (pr) piece.pr = pr.slice(a, b + 1);
    if (k) g.strokes.push(piece);
  }
}

function gpos(e) {
  const r = cv.getBoundingClientRect();
  let x = (e.clientX - r.left - view.x) / view.z, y = (e.clientY - r.top - view.y) / view.z;
  const px = x, py = y;                 // position in the piece; x, y become the position inside the letter drawn on
  if (lettering() && active) [x, y] = LT.toLocal(active, x, y);
  return { x, y, c: Math.floor(x), r: Math.floor(y), sx: e.clientX - r.left, sy: e.clientY - r.top, px, py };
}
const inFrame = (c, r) => c >= 0 && c < G().adv && r >= -font.metrics.ascent && r < font.metrics.descent;
const nearEdge = p => {
  const m = font.metrics, ex = view.x + G().adv * view.z;
  return Math.abs(p.sx - ex) < 6 && p.sy > view.y - m.ascent * view.z && p.sy < view.y + m.descent * view.z;
};

// Which metric the pointer can drag: frame top/bottom edges, or a guide's label outside the frame.
function nearGuide(p) {
  const m = font.metrics, z = view.z, fx = view.x, fw = G().adv * z;
  const top = view.y - m.ascent * z, bot = view.y + m.descent * z;
  if (p.sx >= fx && p.sx <= fx + fw) {
    if (p.sy < top + 3 && p.sy > top - 8) return 'ascent';
    if (p.sy > bot - 3 && p.sy < bot + 8) return 'descent';
    return null;
  }
  if (p.sx < fx - 95 || p.sx > fx + fw + 30) return null;
  if (Math.abs(p.sy - (view.y - m.cap * z)) < 6) return 'cap';
  if (Math.abs(p.sy - (view.y - m.xh * z)) < 6) return 'xh';
  return null;
}

function paintLine(c0, r0, c1, r1, add) {
  const g = G();
  const dx = Math.abs(c1 - c0), dy = Math.abs(r1 - r0), sx = c0 < c1 ? 1 : -1, sy = r0 < r1 ? 1 : -1;
  let err = dx - dy, c = c0, r = r0;
  for (;;) {
    if (inFrame(c, r)) { if (add) g.cells.add(c + ',' + r); else g.cells.delete(c + ',' + r); }
    if (c === c1 && r === r1) break;
    const e2 = err * 2;
    if (e2 > -dy) { err -= dy; c += sx; }
    if (e2 < dx) { err += dx; r += sy; }
  }
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function eraseAt(p) {
  const g = G();
  g.cells.delete(p.c + ',' + p.r);
  g.strokes = g.strokes.filter(st => {
    const q = st.pts;
    if (q.length === 2) return Math.hypot(p.x - q[0], p.y - q[1]) > st.w / 2 + 0.3;
    for (let i = 0; i + 3 < q.length; i += 2)
      if (segDist(p.x, p.y, q[i], q[i + 1], q[i + 2], q[i + 3]) < st.w / 2 + 0.3) return false;
    return true;
  });
}

function floodFill(c, r) {
  const g = G();
  if (!inFrame(c, r)) return;
  const target = g.cells.has(c + ',' + r);
  const stack = [[c, r]], seen = new Set();
  while (stack.length) {
    const [x, y] = stack.pop(), k = x + ',' + y;
    if (seen.has(k) || !inFrame(x, y) || g.cells.has(k) !== target) continue;
    seen.add(k);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  for (const k of seen) { if (target) g.cells.delete(k); else g.cells.add(k); }
}

// Ramer–Douglas–Peucker on a flat [x,y,...] list
function simplify(pts, eps) {
  const n = pts.length / 2;
  if (n < 3) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i * 2], pts[i * 2 + 1], pts[a * 2], pts[a * 2 + 1], pts[b * 2], pts[b * 2 + 1]);
      if (d > worst) { worst = d; idx = i; }
    }
    if (worst > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(f3(pts[i * 2]), f3(pts[i * 2 + 1]));
  return out;
}

function shiftGlyph(g, dc, dr, base) {
  const src = base || { cells: [...g.cells], strokes: g.strokes, paths: g.paths };
  g.cells = new Set(src.cells.map(k => { const [c, r] = k.split(',').map(Number); return (c + dc) + ',' + (r + dr); }));
  g.strokes = src.strokes.map(st => ({ ...st, pts: st.pts.map((v, i) => v + (i % 2 ? dr : dc)) }));
  g.paths = src.paths.map(pt => mapPath(pt, x => x + dc, y => y + dr));
}

const snapHalf = p => ({ x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2 });

cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  if (lettering() && !letteringDown(e)) return;
  const p = gpos(e), g = G();
  if (e.button === 1 || spaceDown || tool === 'hand') {
    drag = { k: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    cv.style.cursor = 'grabbing';
    return;
  }
  if (e.altKey && (e.button === 0 || e.button === 2) && (tool === 'brush' || tool === 'line') && !(e.button === 0 && tool === 'brush' && wingBrush())) {   // with a wing blade brush, Alt + draw is a Cut instead
    drag = { k: 'size', sx: e.clientX, w0: ui.brushW, at: p };     // Alt + drag left / right: brush size, no ink
    hover = p; draw();
    return;
  }
  if (e.button !== 0) return;
  const drawsFree = tool === 'shape' || tool === 'sweep' || tool === 'paint';      // these draw wherever pressed (construction lines often start on a guide)
  if (!lettering() && !drawsFree && nearEdge(p)) { checkpoint(); drag = { k: 'adv' }; return; }
  const guideKey = !lettering() && !drawsFree && nearGuide(p);
  if (guideKey) { checkpoint(); drag = { k: 'metric', key: guideKey }; return; }
  switch (tool) {
    case 'pencil': {
      if (!inFrame(p.c, p.r)) return;
      checkpoint();
      drag = { k: 'paint', add: !g.cells.has(p.c + ',' + p.r), c: p.c, r: p.r };
      paintLine(p.c, p.r, p.c, p.r, drag.add);
      break;
    }
    case 'eraser': {
      checkpoint();
      drag = { k: 'erase' };
      const hit = hitPath(p);
      if (hit) g.paths = g.paths.filter(pt => pt !== hit); else eraseAt(p);
      break;
    }
    case 'brush': {
      checkpoint();
      const st = { w: ui.brushW, pts: [p.x, p.y] };
      if (ui.nib === 'flat') { st.s = 1; st.nib = 'flat'; st.a = ui.nibAngle; }
      const bid = brushId();
      if (bid) { st.brush = bid; st.s = 1; st.seed = 1 + Math.floor(Math.random() * 999); }
      if (bid && wingOf(bid)) { st.seed = wingSeed; wingSeed = 1 + Math.floor(Math.random() * 999); }      // the seed the preview was showing
      if (kindKey) kindKey.drew = true;
      if (bid && ironOf(bid)) { if (ui.iron) st.kind = ui.iron; }                                                     // the element picked in the Ironwork panel
      else if (bid && flowOf(bid) && ui.kind) { st.kind = ui.kind; if (ui.kind === 'thread') { st.w = threadW(); st.thread = 1; } }      // a key is held: this stroke is that kind
      else if (bid && circuitOf(bid) && ui.element) st.kind = ui.element;                                             // the element picked in the Circuit panel
      else if (bid && wingOf(bid) && ui.wing) st.kind = ui.wing;                                                      // the piece picked in the Wing blade panel
      if (bid && wingOf(bid)) { const sty = BR.wingStyleOf(BR.paramsOf(BR.wingNode(wingOf(bid))), st.kind || ''); if (sty) st.sty = sty; }   // the look in hand stays with the stroke
      if (bid && flowOf(bid) && preciseOn()) st.pc = 1;                                                           // Precise: this stroke stays where it is drawn
      else if (bid && flowOf(bid) && sigilSty() && (!st.kind || st.kind === 'body' || st.kind === 'spindle')) st.sty = sigilSty();   // the style in hand stays with the stroke
      if (bid && ribOf(bid)) st.sty = ui.ribStyle + (ui.ribMeet === 'weave' || ui.ribMeet === 'blend' ? '|' + ui.ribMeet : '');   // (and, after a bar, how it meets other strokes when that is not left to the brush)
      // Ribcage: the style in hand (claws / spines / bands) stays with the stroke
      if (bid && wingOf(bid) && (ui.neg || e.altKey || st.kind === 'vents') && st.kind !== 'carve' && st.kind !== 'web') st.neg = 1;   // (vents are always cut out)         // Cut is on, or Alt is held: this piece is taken away instead of added
      g.strokes.push(st);
      brushUsed(ui.nib);                                   // the catalogue puts the brushes used most at the top
      const pen = e.pointerType === 'pen';
      drag = { k: 'brush', st, sm: { x: p.x, y: p.y }, raw: [{ x: p.x, y: p.y, t: e.timeStamp, p: e.pressure, pen }] };
      { const o = st.sty && BR.parseSigilSty(st.sty); if (o && o.style === 'snap') { const d0 = drag; d0.snapLive = setInterval(() => snapLiveFin(d0, performance.now()), 40); } }
      break;
    }
    case 'pen': {
      const q = e.shiftKey ? snapHalf(p) : p;
      checkpoint();
      if (penPath && penPath.nodes.length >= 3 && Math.hypot(p.x - penPath.nodes[0].x, p.y - penPath.nodes[0].y) < 9 / view.z) {
        penPath.closed = true;           // clicked the first point: close the shape
        penPath = null;
        break;
      }
      if (!penPath) { penPath = { closed: false, nodes: [] }; g.paths.push(penPath); }
      const node = mkNode(q.x, q.y);
      penPath.nodes.push(node);
      drag = { k: 'pen', node };
      break;
    }
    case 'width': {
      let h = hitStroke(p);
      if (!h || h.st.pts.length < 4) return;
      checkpoint();
      makeEditable(h.st);
      h = hitStroke(p) || h;
      const q = h.st.pts, len = [0];
      for (let i = 2; i + 1 < q.length; i += 2) len.push(len[len.length - 1] + Math.hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1]));
      drag = { k: 'width', st: h.st, i: Math.min(h.i, len.length - 1), sy: p.sy, base: h.st.pr.slice(), len };
      break;
    }
    case 'node': {
      const h = hitHandle(p);
      if (h) { checkpoint(); drag = { k: 'handle', node: sel.node, which: h }; break; }
      const hn = hitNode(p);
      if (hn) { checkpoint(); sel = hn; drag = { k: 'node', node: hn.node, x: p.x, y: p.y }; break; }
      const hp = hitPath(p);
      if (hp) { checkpoint(); sel = { path: hp, node: null }; drag = { k: 'pathmove', path: hp, x: p.x, y: p.y }; break; }
      sel = null;
      break;
    }
    case 'line': drag = { k: 'line', a: snapHalf(p), b: snapHalf(p) }; break;
    case 'shape': {     // the one Shape tool: a line's dot bends it; Shift-drag draws a construction line; a drag paints
      const cut = e.altKey || ui.shapeCut, h = sweepHandleAt(p);
      if (h) {
        checkpoint();
        const items = [], seen = new Set();
        for (const it of sweepCopies(f => { const q = f([p.x, p.y]), hh = sweepHandleAt({ x: q[0], y: q[1] }); return hh && { ...hh, f }; })) if (it && !seen.has(it.path)) { seen.add(it.path); items.push(it); }
        drag = { k: 'sweepBend', items, start: [p.x, p.y] };
      } else if (e.shiftKey) drag = { k: 'sweep', pts: [[p.x, p.y]], cut };
      else drag = { k: 'paint2', pts: [[p.x, p.y]], ws: [paintWidthOf(e)], neg: cut, gid: 'g' + Math.floor(Math.random() * 1e9).toString(36) };
      break;
    }
    case 'paint': drag = { k: 'paint2', pts: [[p.x, p.y]], ws: [paintWidthOf(e)], neg: e.altKey || ui.shapeCut, gid: 'g' + Math.floor(Math.random() * 1e9).toString(36) }; break;
    case 'sweep': {
      const cut = e.altKey || ui.shapeCut, h = !e.shiftKey && sweepHandleAt(p);
      if (e.shiftKey) { checkpoint(); drag = { k: 'sweepPaint', cut, last: null, n: 0 }; sweepPaintAt(drag, p); }
      else if (h) {                   // bend: the line under the pointer and its Mirror / Turns copies, each the matching way
        checkpoint();
        const items = [], seen = new Set();
        for (const it of sweepCopies(f => { const q = f([p.x, p.y]), hh = sweepHandleAt({ x: q[0], y: q[1] }); return hh && { ...hh, f }; })) if (it && !seen.has(it.path)) { seen.add(it.path); items.push(it); }
        drag = { k: 'sweepBend', items, start: [p.x, p.y] };
      }
      else drag = { k: 'sweep', pts: [[p.x, p.y]], cut };
      break;
    }
    case 'rect': drag = { k: 'rect', c0: p.c, r0: p.r, c1: p.c, r1: p.r, erase: e.altKey }; break;
    case 'fill': checkpoint(); floodFill(p.c, p.r); break;
    case 'move':
      checkpoint();
      drag = { k: 'move', c: p.c, r: p.r, base: { cells: [...g.cells], strokes: g.strokes, paths: g.paths } };
      break;
  }
  glyphChanged();
});

cv.addEventListener('pointermove', e => {
  if (lettering() && drag && drag.lt) return letteringDrag(e);
  const p = gpos(e), g = G();
  if (drag && drag.k === 'size') {
    ui.brushW = clamp(Math.round((drag.w0 + (e.clientX - drag.sx) / view.z) * 100) / 100, 0.03, 4);
    hover = drag.at; draw(); nodeUI.preview();
    return;
  }
  hover = p;
  if (!drag && (tool === 'sweep' || tool === 'shape')) sweepHover(p);
  if (!drag) {
    cv.style.cursor = (spaceDown || tool === 'hand') ? 'grab' : lettering() ? (tool === 'move' ? 'default' : tool === 'width' && hitStroke(p) ? 'ns-resize' : 'crosshair') : (tool !== 'shape' && tool !== 'sweep' && tool !== 'paint' && nearEdge(p)) ? 'ew-resize' : (tool !== 'shape' && tool !== 'sweep' && tool !== 'paint' && nearGuide(p)) ? 'ns-resize'
      : tool === 'move' ? 'move' : tool === 'width' ? (hitStroke(p) ? 'ns-resize' : 'default') : 'crosshair';
    draw();
    return;
  }
  switch (drag.k) {
    case 'pan':
      view.user = true;
      view.x = drag.vx + e.clientX - drag.sx;
      view.y = drag.vy + e.clientY - drag.sy;
      draw();
      return;
    case 'adv': {
      const a = clamp(e.altKey ? Math.round(p.x * 10) / 10 : Math.round(p.x), 1, 60);   // Alt: fine steps
      if (a !== g.adv) { g.adv = a; glyphChanged(); }
      return;
    }
    case 'metric': {
      const m = font.metrics, key = drag.key;
      let v = key === 'descent' ? Math.round(p.y) : Math.round(-p.y);
      if (key === 'ascent') v = clamp(v, Math.max(2, m.cap), 40);
      else if (key === 'cap') v = clamp(v, m.xh, m.ascent);
      else if (key === 'xh') v = clamp(v, 1, m.cap);
      else v = clamp(v, 0, 20);
      if (v !== m[key]) { m[key] = v; fontChanged(); }
      return;
    }
    case 'paint':
      if (p.c === drag.c && p.r === drag.r) return;
      paintLine(drag.c, drag.r, p.c, p.r, drag.add);
      drag.c = p.c; drag.r = p.r;
      break;
    case 'erase': eraseAt(p); break;
    case 'brush': {
      const sm = drag.sm, q = drag.st.pts, n = q.length;
      const follow = 1 - ui.steady;      // steadier = the line lags further behind the pointer and irons out shake
      sm.x += (p.x - sm.x) * follow;
      sm.y += (p.y - sm.y) * follow;
      if (Math.hypot(sm.x - q[n - 2], sm.y - q[n - 1]) < 0.05) return;
      q.push(sm.x, sm.y);
      drag.raw.push({ x: sm.x, y: sm.y, t: e.timeStamp, p: e.pressure, pen: e.pointerType === 'pen' });
      if (drag.snapLive) snapLiveFin(drag, e.timeStamp, true);
      break;
    }
    case 'sweepBend': {        // the line bends through the pointer; its fills follow at once
      const a = drag.start, b = [p.x, p.y];
      for (const it of drag.items) {
        const fa = it.f(a), fb = it.f(b), sw = SweepFill.bendSweep(it.sw0, it.k2, 0.5, [fb[0] - fa[0], fb[1] - fa[1]]);
        it.path.nodes = pathOfSweep(sw).nodes;
      }
      glyphChanged();
      return;
    }
    case 'sweepPaint': sweepPaintAt(drag, p); draw(); return;
    case 'paint2': {
      const q = drag.pts, last = q[q.length - 1];
      if (e.altKey) drag.neg = true;
      if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z >= 1.5) { q.push([p.x, p.y]); drag.ws.push(paintWidthOf(e)); paintPreview(drag); draw(); }
      return;
    }
    case 'sweep': {
      const q = drag.pts, last = q[q.length - 1];
      if (e.altKey) drag.cut = true;
      if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z >= 1.5) {
        q.push([p.x, p.y]);
        const now = performance.now();
        if (!drag.at || now - drag.at > 40) { drag.at = now; try { drag.line = SweepFill.sweepFromStroke(q, { px: 1 / view.z, smooth: ui.shapeSmooth }); } catch (err) { drag.line = null; } }
        draw();
      }
      return;
    }
    case 'shape': {
      const q = drag.pts, last = q[q.length - 1];
      if (e.altKey) drag.cut = true;
      if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z >= 1.5) { q.push([p.x, p.y]); shapePreview(drag); draw(); }
      return;
    }
    case 'pen': {                        // drag while placing a point: pull out curve handles
      const n = drag.node;
      if (Math.hypot(p.x - n.x, p.y - n.y) * view.z > 4) {
        n.ox = p.x; n.oy = p.y;
        n.ix = 2 * n.x - p.x; n.iy = 2 * n.y - p.y;
        n.c = false;
      }
      draw();
      return;
    }
    case 'width': {
      const d = drag, f = Math.exp((d.sy - p.sy) / 90), reach = Math.max(0.6, d.st.w * 1.2);
      d.st.pr = d.base.map((v, j) => {
        const a = e.shiftKey ? 0 : (d.len[j] - d.len[d.i]) / reach;      // Shift: the whole stroke at once
        return clamp(Math.round(v * (1 + (f - 1) * Math.exp(-a * a / 2)) * 1000) / 1000, 0.05, 3);
      });
      break;
    }
    case 'node': {
      const n = drag.node, dx = p.x - drag.x, dy = p.y - drag.y;
      drag.x = p.x; drag.y = p.y;
      n.x += dx; n.ix += dx; n.ox += dx;
      n.y += dy; n.iy += dy; n.oy += dy;
      break;
    }
    case 'handle': {
      const n = drag.node, w = drag.which, o = w === 'o' ? 'i' : 'o';
      n[w + 'x'] = p.x; n[w + 'y'] = p.y;
      if (e.altKey) n.c = true;          // Alt breaks the pair so each side bends on its own
      if (!n.c) {
        const len = Math.hypot(n[o + 'x'] - n.x, n[o + 'y'] - n.y), dl = Math.hypot(p.x - n.x, p.y - n.y);
        if (len > 1e-6 && dl > 1e-6) { n[o + 'x'] = n.x - (p.x - n.x) / dl * len; n[o + 'y'] = n.y - (p.y - n.y) / dl * len; }
      }
      break;
    }
    case 'pathmove': {
      const dx = p.x - drag.x, dy = p.y - drag.y;
      drag.x = p.x; drag.y = p.y;
      for (const n of drag.path.nodes) { n.x += dx; n.ix += dx; n.ox += dx; n.y += dy; n.iy += dy; n.oy += dy; }
      break;
    }
    case 'line': {
      drag.b = snapHalf(p);
      if (e.shiftKey) {              // constrain to 45° steps
        const dx = drag.b.x - drag.a.x, dy = drag.b.y - drag.a.y;
        if (Math.abs(dx) > 2 * Math.abs(dy)) drag.b.y = drag.a.y;
        else if (Math.abs(dy) > 2 * Math.abs(dx)) drag.b.x = drag.a.x;
        else drag.b.y = drag.a.y + Math.sign(dy) * Math.abs(dx);
      }
      draw();
      return;
    }
    case 'rect': drag.c1 = p.c; drag.r1 = p.r; draw(); return;
    case 'move': shiftGlyph(g, p.c - drag.c, p.r - drag.r, drag.base); break;
  }
  glyphChanged();
});

// Tidy a stroke just drawn with a circuit brush, so the board stays clean however roughly it was drawn.
//   Everything goes on the board grid: corners of traces and fills, and every dot.
//   pad / via / ring: a click is one dot; a drag lays a row of them along a 45° line, each a dot of its own.
//   traces: an end let go on or near a dot runs to the dot's centre; an end let go on or near another trace is
//   carried straight on (or cut back) to that trace's centre line, so it meets it squarely with nothing poking through.
function circuitFinish(st) {
  const brush = circuitOf(st.brush), g = G();
  if (!brush) return;
  const p = circuitParams(brush), n = st.pts.length, grid = p.grid, snap = v => f3(BR.circuitSnap(v, grid));
  delete st.pr; st.s = 1;
  if (CIRCUIT_DOTS.includes(st.kind)) {
    const ax = snap(st.pts[0]), ay = snap(st.pts[1]), dx = st.pts[n - 2] - st.pts[0], dy = st.pts[n - 1] - st.pts[1], len = Math.hypot(dx, dy);
    const pitch = BR.circuitDotPitch(p, st.kind, st.w), ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4;
    const step = ang % (Math.PI / 2) && grid > 0 ? Math.ceil(pitch / (grid * Math.SQRT2) - 1e-6) * grid * Math.SQRT2 : pitch;   // diagonal rows stay on the grid too
    const count = len < pitch * 0.6 ? 1 : Math.min(40, Math.round(len / step) + 1);
    const taken = (x, y) => g.strokes.some(o => o !== st && o.pts.length === 2 && o.kind === st.kind && o.brush === st.brush && Math.hypot(o.pts[0] - x, o.pts[1] - y) < 0.02);
    g.strokes = g.strokes.filter(o => o !== st);
    for (let i = 0; i < count; i++) {
      const x = f3(ax + Math.cos(ang) * step * i), y = f3(ay + Math.sin(ang) * step * i);
      if (!taken(x, y)) g.strokes.push({ ...st, pts: [x, y], seed: (st.seed || 1) + i });       // never two dots on one spot
    }
    return;
  }
  const raw = []; for (let i = 0; i + 1 < n; i += 2) raw.push([st.pts[i], st.pts[i + 1]]);
  const store = pts => { st.pts = pts.flatMap(c => [f3(c[0]), f3(c[1])]); st.rt = 1; };
  if (raw.length < 2) return store([[snap(raw[0][0]), snap(raw[0][1])]]);
  if (st.kind === 'plane') {
    const sk = BR.circuitSkeleton(p, { w: st.w, kind: 'plane' }, st.pts);
    if (sk.poly) return store(sk.poly);
  }
  const corners = BR.circuitCorners(p, raw, st.w, false, true);                // the drawn corners, on the grid
  if (corners.length < 2) return store([[snap(raw[0][0]), snap(raw[0][1])]]);  // too short to be a trace: a single pad
  const others = g.strokes.filter(o => o !== st && circuitOf(o.brush)).map(o => circuitSkel(o));
  // Each run between two corners can go straight-then-diagonal or diagonal-then-straight. Take the way that keeps
  // clear of everything else on the board (pads, vias, other traces); the places this trace is meant to meet,
  // at its own two ends, do not count.
  let ends = [corners[0], corners[corners.length - 1]];
  const hw = st.w / 2, margin = Math.max(0.06, st.w * 0.4);
  const crowd = (a, legs) => {
    let bad = 0, x = a[0], y = a[1];
    for (const v of legs) {
      const l = Math.hypot(v[0], v[1]), n = Math.max(1, Math.ceil(l / 0.12));
      for (let k = 1; k <= n; k++) {
        const px = x + v[0] * k / n, py = y + v[1] * k / n;
        if (ends.some(c => Math.hypot(px - c[0], py - c[1]) < 0.75)) continue;
        for (const s of others) {
          if (s.dots.some(d => Math.hypot(px - d[0], py - d[1]) < d[2] + hw + margin)) { bad++; break; }
          if (s.lines.some(line => nearOnLine(px, py, line).d < s.hw + hw + margin)) { bad++; break; }
        }
      }
      x += v[0]; y += v[1];
    }
    return bad;
  };
  const pick = (a, legs, turn) => { const now = crowd(a, legs), swapped = crowd(a, [legs[1], legs[0]]); return now === swapped ? turn : swapped < now; };
  // An end let go on or near something is moved onto it: the middle of a dot, or the centre line of a trace -
  // where the last run, kept straight, would cross it if it can, else the nearest point. Then the whole trace is
  // routed again from the corners that were drawn, so the change never leaves a stray little jog.
  let C = corners;
  if (st.kind !== 'bundle') {
    const reach = Math.max(st.w, grid) * 0.9;
    for (let pass = 0; pass < 2; pass++) {                                    // the end, then (corners turned round) the start
      const R = BR.circuitRoute(C, 0.004, pick);
      if (R.length < 2) break;
      const E = R[R.length - 1], P = R[R.length - 2];
      let tgt = null, bd = Infinity, host = null, hostHw = 0;
      for (const s of others) for (const d of s.dots) { const dd = Math.hypot(E[0] - d[0], E[1] - d[1]); if (dd < d[2] + reach && dd < bd) { bd = dd; tgt = [d[0], d[1]]; } }
      if (!tgt) for (const s of others) for (const line of s.lines) { const h = nearOnLine(E[0], E[1], line); if (h.d < s.hw + reach && h.d < bd) { bd = h.d; tgt = h.at; host = line; hostHw = s.hw; } }
      if (host) {
        const L = Math.hypot(E[0] - P[0], E[1] - P[1]), ux = (E[0] - P[0]) / L, uy = (E[1] - P[1]) / L, slack = bd + reach + hostHw;
        let be = Infinity;
        for (let i = 0; i + 1 < host.length; i++) {
          const a = host[i], b = host[i + 1], vx = b[0] - a[0], vy = b[1] - a[1], den = ux * vy - uy * vx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((a[0] - P[0]) * vy - (a[1] - P[1]) * vx) / den, k = ((a[0] - P[0]) * uy - (a[1] - P[1]) * ux) / den;
          if (k < -1e-6 || k > 1 + 1e-6 || t < Math.min(0.1, L * 0.5) || Math.abs(t - L) > slack || Math.abs(t - L) >= be) continue;
          be = Math.abs(t - L); tgt = [P[0] + ux * t, P[1] + uy * t];
        }
      }
      if (tgt) { C = C.slice(0, -1).concat([tgt]); ends = [C[0], tgt]; }
      C = C.slice().reverse();
    }
    C = C.filter((c, i) => !i || Math.hypot(c[0] - C[i - 1][0], c[1] - C[i - 1][1]) > 1e-4);
    if (C.length < 2) return store([C[0]]);
    ends = [C[0], C[C.length - 1]];
  }
  let R = BR.circuitRoute(C, 0.004, pick);
  // A one-step jog in the middle of a run (straight, a step sideways, straight on the same way) is a shaky hand, not
  // a decision: fold it into a single bend.
  for (let guard = 0; grid > 0 && guard < 24; guard++) {
    let at = -1;
    for (let i = 0; i + 3 < R.length && at < 0; i++) {
      const ax = R[i + 1][0] - R[i][0], ay = R[i + 1][1] - R[i][1], bx = R[i + 3][0] - R[i + 2][0], by = R[i + 3][1] - R[i + 2][1];
      const step = Math.max(Math.abs(R[i + 2][0] - R[i + 1][0]), Math.abs(R[i + 2][1] - R[i + 1][1]));
      if (Math.abs(ax * by - ay * bx) < 1e-6 && ax * bx + ay * by > 0 && step <= grid + 1e-6) at = i;
    }
    if (at < 0) break;
    R.splice(at + 1, 2, ...BR.circuitRoute([R[at], R[at + 3]], 0.004, pick).slice(1, -1));
    R = BR.circuitRoute(R, 0.004);
  }
  store(R.length < 2 ? [R[0]] : R);
}

// Tidy a stroke just drawn with an ironwork brush and fit it to the ironwork already in the glyph (ironFinish).
// What is stored is the finished centre line; curls and collars are worked out again on every rebuild.
const FILL_CYCLE = ['heart', 'lyre', 'cees', 'quatre', 's', 'rings'];
// Returns the finished strokes: the stroke itself, or the several pieces a Pales / Fill / ornament-row stroke became.
function ironFinish(st, keep) {
  const brush = ironOf(st.brush);
  if (!brush) return [];
  delete st.pr; st.s = 1;
  // Fill clicked on a cell that Fill has already filled: that motif is taken out and the next one put in its place.
  let params = ironParams(brush), group = 0;
  if (st.kind === 'fill') {
    const g = G(), boxes = new Map();
    for (const o of g.strokes) if (o.fg) { const b = boxes.get(o.fg) || [Infinity, Infinity, -Infinity, -Infinity, o.fm]; for (let i = 0; i + 1 < o.pts.length; i += 2) { b[0] = Math.min(b[0], o.pts[i]); b[1] = Math.min(b[1], o.pts[i + 1]); b[2] = Math.max(b[2], o.pts[i]); b[3] = Math.max(b[3], o.pts[i + 1]); } boxes.set(o.fg, b); }
    let was = null;
    for (const [id, b] of boxes) if (st.pts[0] >= b[0] && st.pts[0] <= b[2] && st.pts[1] >= b[1] && st.pts[1] <= b[3]) was = [id, b[4]];
    if (was) {
      g.strokes = g.strokes.filter(o => o.fg !== was[0]);
      params = { ...params, motif: FILL_CYCLE[(FILL_CYCLE.indexOf(was[1]) + 1) % FILL_CYCLE.length] };
      keep = null;
    }
    group = 1 + Math.floor(Math.random() * 1e9);
  }
  const others = [...(keep || BR.ironPlansOf(font.brushes, { ironParams }, G().strokes, st)).values()];   // keep: the others' layout, already worked out for the drag
  const many = BR.ironMulti(params, st, st.pts, others);
  if (many) {
    const g = G(), at = g.strokes.indexOf(st), made = many.map((m, i) => {
      const o = { ...st, pts: m.pts.flatMap(c => [f3(c[0]), f3(c[1])]), rt: 1, seed: (st.seed || 1) + i };
      if (m.kind) o.kind = m.kind; else delete o.kind;
      if (m.cr) o.cr = f3(m.cr);
      if (m.wk) o.w = f3(st.w * m.wk);
      if (group) { o.fg = group; o.fm = params.motif === 'auto' ? (many.length === 1 ? 's' : 'heart') : params.motif; }
      return o;
    });
    if (at >= 0) g.strokes.splice(at, 1, ...made);
    return made;
  }
  const pts = BR.ironFinish(ironParams(brush), st, st.pts, others);
  if (pts.length) st.pts = pts.flatMap(c => [f3(c[0]), f3(c[1])]);
  st.rt = 1;
  return [st];
}

// With Mirror on, a finished iron stroke gets a twin on the other side of the glyph's centre line. A stroke that is
// already its own mirror image (it sits on the centre line, or evenly across it) gets none.
function ironMirror(st) {
  if (!ui.mirror || !ironOf(st.brush) || !st.rt) return;
  // The line it is mirrored across is the middle of the frame it was drawn in - the smallest frame or arch round its
  // first point - so each gate in a glyph mirrors about itself. Outside any frame it is the middle of the glyph.
  const g = G();
  let mid = g.adv / 2, area = Infinity;
  for (const o of g.strokes) {
    if (o === st || !ironOf(o.brush) || (o.kind !== 'frame' && o.kind !== 'arch')) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < o.pts.length; i += 2) { x0 = Math.min(x0, o.pts[i]); x1 = Math.max(x1, o.pts[i]); y0 = Math.min(y0, o.pts[i + 1]); y1 = Math.max(y1, o.pts[i + 1]); }
    if (st.pts[0] >= x0 && st.pts[0] <= x1 && st.pts[1] >= y0 && st.pts[1] <= y1 && (x1 - x0) * (y1 - y0) < area) { area = (x1 - x0) * (y1 - y0); mid = (x0 + x1) / 2; }
  }
  const n = st.pts.length / 2, pts = st.pts.map((v, i) => i % 2 ? v : f3(2 * mid - v));
  let same = true;
  for (let i = 0; i < n && same; i++) {
    let hit = false;
    for (let j = 0; j < n && !hit; j++) hit = Math.abs(pts[i * 2] - st.pts[j * 2]) < 0.03 && Math.abs(pts[i * 2 + 1] - st.pts[j * 2 + 1]) < 0.03;
    same = hit;
  }
  if (!same) { const twin = { ...st, pts, seed: (st.seed || 1) + 1 }; delete twin.fg; delete twin.fm; g.strokes.push(twin); }
}

// What a wing blade stroke turns into when it is let go, worked out without touching the glyph: the same answer is
// used for the onion-skin preview while drawing and for the real thing on release.
//   Auto decides what piece it is; a Wing drag becomes its spar and feathers, each a stroke of its own.
//   A Cut made with a blade piece does not slash: it becomes a slit, a notch, a row of vents or a plate gap, fitted
//   to the blade under it (wingCutFit). A hub is never cut out of anything: as a Cut it is read as a dab.
//   With Mirror on every piece gets a twin across the glyph's centre line, drawn as its mirror image (`fl`), unless
//   it lies on that line itself. A blade stays exactly where it was drawn: hubs are found by nearness, nothing is moved.
function wingResolve(src) {
  const g = G(), p = BR.paramsOf(BR.wingNode(wingOf(src.brush))), st = { ...src, pts: src.pts.slice() };
  const others = g.strokes.filter(o => o !== src && isWing(o) && !o.neg);
  delete st.pr;
  if (st.neg && (st.kind === 'joint' || st.kind === 'strut')) st.kind = 'auto';
  if (st.neg && st.pts.length < 4) st.pts = [f3(st.pts[0] - st.w), st.pts[1], f3(st.pts[0] + st.w), st.pts[1]];      // a click: a dab
  if (st.kind === 'auto') {
    const kind = st.pts.length < 4 ? '' : BR.wingPick(st, others, p);
    if (kind) st.kind = kind; else delete st.kind;
  }
  if (st.neg && st.pts.length >= 4 && ['', 'spike', 'shard', 'plate'].includes(st.kind || '')) {
    const fit = BR.wingCutFit(st, others, p);
    if (fit) { st.pts = fit.pts.flatMap(c => [f3(c[0]), f3(c[1])]); st.w = f3(fit.w); if (fit.kind) st.kind = fit.kind; else delete st.kind; if (fit.kind === 'vents') st.sty = p.vent; }
  }
  // Seat: a piece that adds ink is settled into what it touches (BR.wingSeat) - its root run back into the piece it
  // grows from, armour turned onto the blade it is laid along and made to overhang it.
  if (!st.neg && st.pts.length >= 4 && !['joint', 'vents'].includes(st.kind || '')) {
    const sit = BR.wingSeat(st, others, p);
    if (sit) { const n = st.pts.length; st.pts[0] = f3(sit.A[0]); st.pts[1] = f3(sit.A[1]); st.pts[n - 2] = f3(sit.B[0]); st.pts[n - 1] = f3(sit.B[1]); st.w = f3(sit.w); if (sit.fl) st.fl = 1; else delete st.fl; }
  }
  let made = [st];
  const many = st.pts.length >= 4 ? BR.wingMulti(p, st, st.pts) : null;
  if (many) {
    made = many.map((m, i) => {
      const o = { ...st, pts: m.pts.flatMap(c => [f3(c[0]), f3(c[1])]), seed: (st.seed || 1) + i };
      if (m.kind) o.kind = m.kind; else delete o.kind;
      if (m.wk) o.w = f3(st.w * m.wk);
      if (m.sty) o.sty = m.sty;                           // a feather is a Vane armour blade whatever cut is in hand
      if (m.flip) { if (o.fl) delete o.fl; else o.fl = 1; }
      return o;
    });
  } else if (st.kind === 'wing') delete st.kind;        // too short to be a wing: a lance
  if (!ui.mirror) return made;
  const mid = g.adv / 2, out = [];
  for (const o of made) {
    out.push(o);
    let on = true;
    for (let i = 0; i < o.pts.length; i += 2) if (Math.abs(o.pts[i] - mid) >= 0.05) on = false;
    if (!on) out.push({ ...o, pts: o.pts.map((v, i) => i % 2 ? v : f3(2 * mid - v)), fl: o.fl ? 0 : 1 });
  }
  return out;
}
function wingFinish(st) {
  if (!isWing(st)) return;
  const g = G(), res = wingResolve(st), at = g.strokes.indexOf(st);
  if (at >= 0) g.strokes.splice(at, 1, ...res);
}

// Onion skin, for cuts only: what the next Cut will take away, drawn in red before it happens.
//   while a Cut is being drawn - what it becomes on release, fitted to the blade under it (and its mirror twin);
//   while hovering with Alt held or Cut on - what a click here would cut.
// Strokes that add ink have no skin: they are drawn as they go.
let wingSeed = 1 + Math.floor(Math.random() * 999), altDown = false;
function wingGhost() {
  const b = wingBrush();
  if (!b || tool !== 'brush') return null;
  let src = null;
  if (drag && drag.k === 'brush' && drag.st && isWing(drag.st)) { if (drag.st.neg) src = drag.st; }     // only cuts are previewed
  else if (!drag && hover && (altDown || ui.neg || ui.wing === 'vents')) {
    src = { w: ui.brushW, pts: [hover.x, hover.y], brush: b.id, s: 1, seed: wingSeed };
    if (ui.wing) src.kind = ui.wing;
    const sty = BR.wingStyleOf(BR.paramsOf(BR.wingNode(b)), src.kind || ''); if (sty) src.sty = sty;
    if (altDown || ui.neg || ui.wing === 'vents') src.neg = 1;
  }
  if (!src) return null;
  const add = new Path2D(), cut = new Path2D();
  let any = false;
  const trace = (path, c) => { c.forEach((q, i) => (i ? path.lineTo(q[1], q[2]) : path.moveTo(q[1], q[2]))); path.closePath(); any = true; };
  try {
    // The pieces to come are laid out with what is already there, so the skin shows them as they will really sit:
    // no fins of their own on a hub that already has an owner, and the bridges and webs they will make to their neighbours.
    // The pieces to come are drawn with what is already there, so the skin shows them as they will really sit:
    // no fins of their own on a hub that already has an owner, and the bridges and webs they will make to their neighbours
    // (the contours a blade already there gains).
    const res = wingResolve(src), keep = G().strokes.filter(o => o !== src && isWing(o) && !o.neg);
    const A = previewRun(keep.concat(res), font.brushes), B = keep.length ? previewRun(keep, font.brushes) : null;
    const per = r => { const m = new Map(); if (r) for (const q of r.pieces) m.set(q.order, (m.get(q.order) || []).concat(q.contours)); return m; };
    const had = per(B), now = per(A);
    keep.forEach((o, i) => { for (const c of (now.get(i) || []).slice((had.get(i) || []).length)) trace(add, c); });
    for (const q of A.pieces) if (q.order >= keep.length) for (const c of q.contours) trace(add, c);
    for (const cv of A.cuts) if (cv.at >= keep.length) for (const c of cv.cut) trace(cut, c);
  } catch (err) { return null; }                        // a preview must never break drawing
  return any ? { add, cut } : null;
}
// Painted in the stroke's own space (the glyph's, or the letter's in a lettering piece). Ink to come is drawn nearly
// solid so it reads as the stroke itself; ink to be taken away is red with an outline.
function paintWingGhost(z) {
  const ghost = wingGhost();
  if (!ghost) return;
  ctx.fillStyle = 'rgba(13,110,220,0.78)'; ctx.fill(ghost.add, 'nonzero');
  ctx.fillStyle = 'rgba(242,72,34,0.62)'; ctx.fill(ghost.cut, 'nonzero');
  ctx.lineWidth = 1 / z; ctx.strokeStyle = 'rgba(242,72,34,0.95)'; ctx.stroke(ghost.cut);
}
addEventListener('keydown', e => { if (e.key === 'Alt' && !altDown) { altDown = true; if (wingBrush() && tool === 'brush') { e.preventDefault(); draw(); } } });
addEventListener('keyup', e => { if (e.key === 'Alt') { altDown = false; if (wingBrush() && tool === 'brush') { e.preventDefault(); draw(); } } });
addEventListener('blur', () => { altDown = false; });

// Shape tool: the line just drawn becomes clean vector outlines (shapetool.js). A loop is a shape with sharp tips where
// the hand turned hard; an open line is a blade, rooted (full width, sunk in) at an end that starts or stops on ink.
// Mirror copies across the glyph's middle, Turns repeats round the glyph's centre; tips near either snap onto it.
// The result is ordinary paths: Edit points (A) reshapes them.
const shapeCentre = g => [g.adv / 2, -font.metrics.cap / 2];
function shapeMake(d) {
  const g = G();
  if (d.pts.length < 3) return [];
  const ink = gpath(curCp).p, onInk = q => meas.isPointInPath(ink, q[0], q[1], 'nonzero');
  return ShapeTool.gesture(d.pts, {
    cut: d.cut, mirror: ui.mirror, axis: g.adv / 2, turns: ui.turns, centre: shapeCentre(g), snap: 10 / view.z,
    fat: ui.shapeFat, smooth: ui.shapeSmooth, rootA: !d.cut && onInk(d.pts[0]), rootB: !d.cut && onInk(d.pts[d.pts.length - 1]),
    px: 1 / view.z, minTol: 0.6 / view.z, closeGap: 14 / view.z,
  });
}
// while drawing, the finished shape is shown (worked out at most every 40 ms), so the hand can steer by the result
function shapePreview(d, force) {
  const now = performance.now();
  if (!force && d.at && now - d.at < 40) return;
  d.at = now;
  try { d.preview = shapeMake(d); } catch (err) { d.preview = null; }
}
function shapeFinish(d) {
  const g = G(), made = shapeMake(d);
  if (!made.length) return;
  checkpoint();
  for (const pt of made) { for (const n of pt.nodes) delete n.tip; delete pt.twin; g.paths.push(pt); }
}
// Sweep & fill (sweepfill.js). Lines are kept in the glyph as guide paths (`guide`, never ink); a fill is an ordinary
// path made from the exact pieces of the lines round the pocket. A drag draws a line (with its Mirror / Turns copies,
// its ends joined to lines nearby); a click fills the pocket under it (Alt or Cut: bites it out); a click on a fill
// made this way takes it away again.
const sweepOf = pt => pt.closed
  ? { closed: true, cubics: pt.nodes.map((a, i) => { const b = pt.nodes[(i + 1) % pt.nodes.length]; return [[a.x, a.y], [a.ox, a.oy], [b.ix, b.iy], [b.x, b.y]]; }) }
  : SweepFill.withExt({ closed: false, ext: pt.ext, core: pt.nodes.slice(0, -1).map((a, i) => { const b = pt.nodes[i + 1]; return [[a.x, a.y], [a.ox, a.oy], [b.ix, b.iy], [b.x, b.y]]; }) });
function pathOfSweep(sw) {
  const cs = sw.closed ? sw.cubics : sw.core, n = cs.length;
  const nodes = cs.map((b, i) => { const prev = cs[(i - 1 + n) % n]; return { x: b[0][0], y: b[0][1], ix: sw.closed || i ? prev[2][0] : b[0][0], iy: sw.closed || i ? prev[2][1] : b[0][1], ox: b[1][0], oy: b[1][1], c: false }; });
  if (!sw.closed) { const z = cs[n - 1]; nodes.push({ x: z[3][0], y: z[3][1], ix: z[2][0], iy: z[2][1], ox: z[3][0], oy: z[3][1], c: false }); }
  return sw.closed ? { closed: true, guide: true, nodes } : { closed: false, guide: true, ext: sw.ext, nodes };
}
function sweepCopies(make) {          // make(transform) for the drawn one and each Mirror / Turns copy
  const g = G(), [cx, cy] = shapeCentre(g), axis = g.adv / 2, out = [];
  const T = [p => p];
  if (ui.mirror) T.push(p => [2 * axis - p[0], p[1]]);
  const all = [];
  for (let k = 0; k < Math.max(1, ui.turns); k++) { const a = k * 2 * Math.PI / Math.max(1, ui.turns), c = Math.cos(a), s = Math.sin(a); for (const f of T) all.push(p => { const q = f(p); return k ? [cx + (q[0] - cx) * c - (q[1] - cy) * s, cy + (q[0] - cx) * s + (q[1] - cy) * c] : q; }); }
  for (const f of all) out.push(make(f));
  return out;
}
// bend handles: one at the middle of every piece of every line; a press within 8 px of one bends that piece
function sweepHandleAt(p) {
  const g = G(), r = 8 / view.z;
  for (const pt of g.paths) if (pt.guide) {
    const sw = sweepOf(pt), pcs = SweepFill.piecesOf(sw);
    for (let k = 0; k < pcs.length; k++) { const m = SweepFill.bez(pcs[k], 0.5); if (Math.hypot(m[0] - p.x, m[1] - p.y) < r) return { path: pt, sw0: sw, k2: k }; }
  }
  return null;
}
// paint: every pocket the drag passes over is filled (or with Alt / Cut, bitten out); one already filled is left
function sweepPaintAt(d, p) {
  if (d.last && Math.hypot(p.x - d.last[0], p.y - d.last[1]) * view.z < 5) return;
  d.last = [p.x, p.y];
  const g = G(), sweeps = g.paths.filter(pt => pt.guide).map(sweepOf);
  if (!sweeps.length) return;
  if (SweepFill.nearestLine(sweeps, [p.x, p.y], 3 / view.z)) return;
  for (const seed of sweepCopies(f => f([p.x, p.y]))) {
    if (g.paths.some(pt => pt.fill && pt.closed && !!pt.cut === !!d.cut && inPoly(flattenPath(pt.nodes), seed[0], seed[1]))) continue;
    const r = SweepFill.fillAt(sweeps, seed, { px: 1 / view.z });
    if (r.path) { Object.assign(r.path, { fill: true, seed }); if (d.cut) r.path.cut = true; g.paths.push(r.path); d.n++; }
  }
  glyphChanged();
}
let sweepHint = null;                 // { at, path | error } - the pocket under the pointer
function sweepHover(p) {
  const now = performance.now();
  if (sweepHint && now - sweepHint.t < 60) return;
  const g = G(), sweeps = wallSweeps(g);
  sweepHint = { t: now, at: [p.x, p.y] };
  if (!sweeps.length || meas.isPointInPath(gpath(curCp).p, p.x, p.y, 'nonzero')) return;      // over ink: no gap to show
  try { const r = SweepFill.fillAt(sweeps, [p.x, p.y], { px: 1 / view.z }); if (r.path) sweepHint.path = r.path; else sweepHint.error = r.error; } catch (err) { /* nothing to show */ }
}
// A click with the Shape tool:
//   on a fill          -> that fill goes;            Alt on a line   -> that line goes (and its copies)
//   in a closed gap    -> the gap fills (Alt: it is cut out of what is there); its Mirror / Turns copies too
//   on ink             -> nothing (Alt: a round bite);  anywhere else  -> a dot of paint
function shapeClick({ at, cut, ws }) {
  const g = G(), px = 1 / view.z, guides = g.paths.filter(pt => pt.guide), lines = guides.map(sweepOf);
  const hit = g.paths.slice().reverse().find(pt => pt.fill && pt.closed && inPoly(flattenPath(pt.nodes), at[0], at[1]));
  if (cut && SweepFill.nearestLine(lines, at, 6 / view.z)) {
    checkpoint();
    const gone = new Set();
    for (const q of sweepCopies(f => f(at))) { const n = SweepFill.nearestLine(lines, q, 6 / view.z); if (n) gone.add(guides[n.si]); }
    g.paths = g.paths.filter(pt => !gone.has(pt)); sweepHint = null; return;
  }
  if (hit) { checkpoint(); g.paths = g.paths.filter(pt => pt !== hit); sweepHint = null; return; }
  const onInk = meas.isPointInPath(gpath(curCp).p, at[0], at[1], 'nonzero');
  const dot = () => paintFinish({ pts: [at], ws: [ws || ui.brushW], neg: !!cut, gid: 'g' + Math.floor(Math.random() * 1e9).toString(36) });
  if (onInk) { if (cut) dot(); return; }
  const walls = wallSweeps(g), made = [];
  if (walls.length) for (const seed of sweepCopies(f => f(at))) {
    if (made.some(pt => inPoly(flattenPath(pt.nodes), seed[0], seed[1]))) continue;
    if (meas.isPointInPath(gpath(curCp).p, seed[0], seed[1], 'nonzero')) continue;
    const r = SweepFill.fillAt(walls, seed, { px });
    if (r.path) { r.path.fill = true; r.path.seed = seed; if (cut) r.path.cut = true; made.push(r.path); }
  }
  if (made.length) { checkpoint(); g.paths.push(...made); sweepHint = null; return; }
  if (!cut) dot();
}
function sweepFinish(d) {
  const g = G(), px = 1 / view.z;
  let len = 0; for (let i = 1; i < d.pts.length; i++) len += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1]);
  const guides = g.paths.filter(pt => pt.guide), sweeps = guides.map(sweepOf);
  if (len * view.z < 6) { shapeClick({ at: d.pts[0], cut: d.cut }); return; }
  const sw = SweepFill.sweepFromStroke(d.pts, { px, smooth: ui.shapeSmooth });
  if (!sw) return;
  checkpoint();
  const fresh = sweepCopies(f => f === undefined ? sw : SweepFill.withExt({ ...sw, cubics: sw.cubics.map(b => b.map(f)), core: sw.core && sw.core.map(b => b.map(f)) }));
  const all = sweeps.concat(fresh);
  SweepFill.joinEnds(all, fresh, 16 * px);
  // write every line back (joining may have moved the ends of lines already there)
  const keep = g.paths.filter(pt => !pt.guide), lines = all.map(pathOfSweep);
  g.paths = [...lines, ...keep];
  sweepHint = null;
}
// Paint & sharpen (paintshape.js). Every painted shape keeps its brush strokes (`paint`, on the first path of its group;
// all its paths share `paintGroup`), so painting over it again, or carving it with Alt, reworks the whole shape from
// all its strokes. A new stroke joins every painted shape it touches. Mirror / Turns copy each stroke.
const paintGroups = g => { const m = new Map(); for (const pt of g.paths) if (pt.paintGroup) { if (!m.has(pt.paintGroup)) m.set(pt.paintGroup, { paths: [], strokes: [] }); const e = m.get(pt.paintGroup); e.paths.push(pt); if (pt.paint) e.strokes.push(...pt.paint); } return m; };
// the brush width at this moment: a pen's pressure (0.5 = the set size, 1 = twice it), else the set size (scroll while
// painting changes it - the stroke then swells or thins from there on)
function paintWidthOf(e) {
  const pressed = (e.pointerType === 'pen' || e.pointerType === 'touch') && e.pressure > 0;
  return Math.max(0.02, pressed ? ui.brushW * 2 * e.pressure : ui.brushW);
}
function paintStrokesOf(d) {
  const ws = d.ws && d.ws.length === d.pts.length ? d.ws.slice() : null, w = ws ? Math.max(...ws) : ui.brushW, out = [];
  for (const f of sweepCopies(f => f)) out.push({ pts: d.pts.map(q => f(q)), w, ...(ws ? { ws } : {}), neg: !!d.neg, group: d.gid });
  return out;
}
// which painted shapes a set of strokes touches (brushes overlap)
function paintTouched(g, strokes) {
  const hit = [];
  for (const [id, e] of paintGroups(g)) {
    const near = e.strokes.some(o => !o.neg && strokes.some(s => { const reach = (o.w + s.w) / 2; for (let i = 0; i < s.pts.length; i += 2) for (let j = 0; j < o.pts.length; j += 2) if (Math.hypot(s.pts[i][0] - o.pts[j][0], s.pts[i][1] - o.pts[j][1]) < reach) return true; return false; }));
    if (near) hit.push(id);
  }
  return hit;
}
function paintMake(strokes, fast) { return PaintShape.paintShape(strokes, { px: 1 / view.z, smooth: ui.shapeSmooth, blade: ui.paintBlade, fast: !!fast }); }
function paintPreview(d) {
  const now = performance.now();
  if (d.at && now - d.at < Math.max(70, 3 * (d.cost || 0))) return;      // a slow preview is spaced out further
  d.at = now;
  try {
    const g = G(), mine = paintStrokesOf(d), groups = paintGroups(g), ids = paintTouched(g, mine);
    d.previewIds = ids;
    const all = ids.flatMap(id => groups.get(id).strokes).concat(mine);
    d.preview = d.neg && !ids.length ? [] : paintMake(all, true);
    d.cost = performance.now() - now;
  } catch (err) { d.preview = null; }
}
function paintFinish(d) {
  const g = G();
  if (d.pts.length < 2) { d.pts.push([d.pts[0][0] + 1e-3, d.pts[0][1]]); d.ws.push(d.ws[0]); }     // a click: a dab
  const mine = paintStrokesOf(d), groups = paintGroups(g), ids = paintTouched(g, mine);
  if (d.neg && !ids.length) return;                                         // carving nothing
  checkpoint();
  const strokes = ids.flatMap(id => groups.get(id).strokes).concat(mine);
  const made = paintMake(strokes), gid = 'p' + Math.floor(Math.random() * 1e9).toString(36);
  const gone = new Set(ids.flatMap(id => groups.get(id).paths));
  g.paths = g.paths.filter(pt => !gone.has(pt));
  made.forEach((pt, i) => { pt.paintGroup = gid; if (i === 0) pt.paint = strokes.map(st => ({ w: st.w, neg: st.neg, pts: st.pts.map(q => [f3(q[0]), f3(q[1])]), ...(st.ws ? { ws: st.ws.map(f3) } : {}), ...(st.group !== undefined ? { group: st.group } : {}) })); g.paths.push(pt); });
  if (!made.length && strokes.length) toast('Nothing left of that shape');
}
function drawPaintGuides(g) {
  const z = view.z, X = x => view.x + x * z, Y = y => view.y + y * z;
  ctx.save();
  if (drag && drag.k === 'paint2') {
    // the brush as painted, faint; the crisp result it will become on top
    ctx.strokeStyle = drag.neg ? 'rgba(242,72,34,0.25)' : 'rgba(13,153,255,0.18)'; ctx.lineWidth = ui.brushW * z; ctx.lineCap = ctx.lineJoin = 'round';
    for (const f of sweepCopies(f => f)) { ctx.beginPath(); drag.pts.forEach((q, i) => { const r = f(q); i ? ctx.lineTo(X(r[0]), Y(r[1])) : ctx.moveTo(X(r[0]), Y(r[1])); }); ctx.stroke(); }
    if (drag.preview) {
      const pv = new Path2D();
      for (const pt of drag.preview) { const N = pt.nodes; pv.moveTo(X(N[0].x), Y(N[0].y)); for (let i = 0; i < N.length; i++) { const a = N[i], b = N[(i + 1) % N.length]; pv.bezierCurveTo(X(a.ox), Y(a.oy), X(b.ix), Y(b.iy), X(b.x), Y(b.y)); } pv.closePath(); }
      ctx.fillStyle = 'rgba(13,153,255,0.45)'; ctx.fill(pv, 'evenodd'); ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1.2; ctx.stroke(pv);
    }
  } else if (hover) {
    // the brush under the pointer
    ctx.strokeStyle = altDown || ui.shapeCut ? 'rgba(242,72,34,0.8)' : 'rgba(13,153,255,0.8)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(X(hover.x), Y(hover.y), ui.brushW * z / 2, 0, 7); ctx.stroke();
  }
  ctx.restore();
}
function drawSweepGuides(g) {
  const z = view.z, X = x => view.x + x * z, Y = y => view.y + y * z;
  const curve = (cs, color, w, dash) => {
    ctx.beginPath();
    for (const b of cs) { ctx.moveTo(X(b[0][0]), Y(b[0][1])); ctx.bezierCurveTo(X(b[1][0]), Y(b[1][1]), X(b[2][0]), Y(b[2][1]), X(b[3][0]), Y(b[3][1])); }
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]);
  };
  ctx.save();
  // the pocket a click would fill
  if (!drag && sweepHint && sweepHint.path) {
    const N = sweepHint.path.nodes, pv = new Path2D();
    pv.moveTo(X(N[0].x), Y(N[0].y));
    for (let i = 0; i < N.length; i++) { const a = N[i], b = N[(i + 1) % N.length]; pv.bezierCurveTo(X(a.ox), Y(a.oy), X(b.ix), Y(b.iy), X(b.x), Y(b.y)); }
    pv.closePath();
    const cutting = altDown || ui.shapeCut;
    ctx.fillStyle = cutting ? 'rgba(242,72,34,0.28)' : 'rgba(13,153,255,0.28)'; ctx.fill(pv);
  }
  for (const pt of g.paths) if (pt.guide) {
    const sw = sweepOf(pt);
    curve(sw.cubics, 'rgba(162,89,255,0.85)', 1.25);
    // bend handles (hollow dots at the middle of each piece); the one under the pointer is solid
    for (const b of SweepFill.piecesOf(sw)) {
      const m = SweepFill.bez(b, 0.5), on = hover && Math.hypot(m[0] - hover.x, m[1] - hover.y) * view.z < 8;
      ctx.beginPath(); ctx.arc(X(m[0]), Y(m[1]), on ? 5 : 3.5, 0, 7);
      ctx.fillStyle = on ? '#a259ff' : '#fff'; ctx.fill(); ctx.strokeStyle = '#a259ff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  if (drag && drag.k === 'sweep') {
    ctx.strokeStyle = 'rgba(13,153,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); drag.pts.forEach((q, i) => i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))); ctx.stroke();
    if (drag.line) curve(drag.line.cubics, '#0d99ff', 2);
  }
  ctx.restore();
}

function drawShapeGuides(g) {
  const z = view.z, X = x => view.x + x * z, Y = y => view.y + y * z;
  ctx.save();
  ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(162,89,255,0.6)';
  const [cx, cy] = shapeCentre(g);
  if (ui.mirror) { ctx.beginPath(); ctx.moveTo(X(cx), Y(-font.metrics.ascent)); ctx.lineTo(X(cx), Y(font.metrics.descent)); ctx.stroke(); }
  if (ui.turns > 1) {
    ctx.beginPath();
    for (let k = 0; k < ui.turns; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / ui.turns, r = font.metrics.ascent; ctx.moveTo(X(cx), Y(cy)); ctx.lineTo(X(cx + Math.cos(a) * r), Y(cy + Math.sin(a) * r)); }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (drag && drag.k === 'shape' && drag.pts.length > 1) {
    // the finished shape, live; the hand's own line faint underneath
    if (drag.preview && drag.preview.length) {
      const pv = new Path2D();
      for (const pt of drag.preview) {
        const N = pt.nodes; pv.moveTo(X(N[0].x), Y(N[0].y));
        for (let i = 0; i < N.length; i++) { const a = N[i], b = N[(i + 1) % N.length]; pv.bezierCurveTo(X(a.ox), Y(a.oy), X(b.ix), Y(b.iy), X(b.x), Y(b.y)); }
        pv.closePath();
      }
      ctx.fillStyle = drag.cut ? 'rgba(242,72,34,0.35)' : 'rgba(13,153,255,0.35)'; ctx.fill(pv, 'nonzero');
      ctx.strokeStyle = drag.cut ? '#f24822' : '#0d99ff'; ctx.lineWidth = 1.5; ctx.stroke(pv);
    }
    ctx.strokeStyle = drag.cut ? 'rgba(242,72,34,0.4)' : 'rgba(13,153,255,0.4)'; ctx.lineWidth = 1; ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath(); drag.pts.forEach((q, i) => i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))); ctx.stroke();
  }
  ctx.restore();
}

// (beside the pen while drawing a Snap stroke: the ends it would get if lifted now)
const snapFinLabel = () => { const f = drag && drag.k === 'brush' && drag.snapLive && drag.st.fin; return f ? [f[0] === 'stop' ? 'blunt start' : '', f[1] === 'stop' ? 'blunt end' : f[1] === 'flick' ? 'needle end' : ''].filter(Boolean).join(' · ') : ''; };
// Snap, while drawing: the end the stroke would get if lifted now is shown on it (and named at the pen)
function snapLiveFin(d, now, quiet) {
  if (drag !== d) { clearInterval(d.snapLive); return; }
  const f = snapFinish(d.raw, now, d.st.w, SNAP_FIN.px / view.z), was = JSON.stringify(d.st.fin || null), is = JSON.stringify(f);
  if (was === is) return;
  if (f) d.st.fin = f; else delete d.st.fin;
  if (!quiet) glyphChanged();      // (on a pointer move the glyph is redrawn anyway)
}
function endDrag() {
  if (!drag) return;
  if (drag.snapLive) clearInterval(drag.snapLive);
  const g = G(), d = drag;
  drag = null;
  if (d.lt) return letteringUp(d);
  if (d.k === 'size') { draw(); return; }
  if (d.k === 'brush') {
    finishStroke(d.st, d.raw, performance.now());
    circuitFinish(d.st);
    for (const made of ironFinish(d.st, d.ironKeep)) ironMirror(made);
    wingFinish(d.st);
  } else if (d.k === 'line') {
    checkpoint();
    const pts = (d.a.x === d.b.x && d.a.y === d.b.y) ? [d.a.x, d.a.y] : [d.a.x, d.a.y, d.b.x, d.b.y];
    const line = { w: ui.brushW, pts }, bid = brushId();
    if (bid) { line.brush = bid; line.s = 1; line.seed = 1 + Math.floor(Math.random() * 999); }
    if (bid && circuitOf(bid) && ui.element) line.kind = ui.element;
    else if (bid && ironOf(bid) && ui.iron) line.kind = ui.iron;
    else if (bid && wingOf(bid) && ui.wing) line.kind = ui.wing;
    if (bid && wingOf(bid)) { const sty = BR.wingStyleOf(BR.paramsOf(BR.wingNode(wingOf(bid))), line.kind || ''); if (sty) line.sty = sty; }
    if (bid && wingOf(bid) && (ui.neg || line.kind === 'vents')) line.neg = 1;
    g.strokes.push(line);
    circuitFinish(line);
    for (const made of ironFinish(line)) ironMirror(made);
    wingFinish(line);
  } else if (d.k === 'shape') {
    shapeFinish(d);
  } else if (d.k === 'sweep') {
    sweepFinish(d);
  } else if (d.k === 'paint2') {
    let len = 0; for (let i = 1; i < d.pts.length; i++) len += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1]);
    if (len * view.z < 6) shapeClick({ at: d.pts[0], cut: d.neg, ws: d.ws[0] }); else paintFinish(d);
  } else if (d.k === 'sweepBend' || d.k === 'sweepPaint') {
    sweepHint = null;                 // (the fills are worked out finely again on the redraw: the drag is over)
  } else if (d.k === 'rect') {
    checkpoint();
    for (let c = Math.min(d.c0, d.c1); c <= Math.max(d.c0, d.c1); c++)
      for (let r = Math.min(d.r0, d.r1); r <= Math.max(d.r0, d.r1); r++)
        if (inFrame(c, r)) { if (d.erase) g.cells.delete(c + ',' + r); else g.cells.add(c + ',' + r); }
  } else if (d.k === 'pan') {
    cv.style.cursor = 'grab';
    return;
  }
  glyphChanged();
}
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('pointerleave', () => { hover = null; if (!drag) draw(); });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('dblclick', e => {
  if (tool === 'pen') return finishPen();          // double-click ends the outline
  if (tool !== 'node') return;
  const p = gpos(e), hn = hitNode(p);
  if (hn) { checkpoint(); toggleNode(hn.path, hn.node); sel = hn; return glyphChanged(); }
  const hs = hitSegment(p);
  if (hs) { checkpoint(); sel = { path: hs.path, node: splitSegment(hs.path, hs.i, hs.t) }; glyphChanged(); }
});

cv.addEventListener('wheel', e => {
  e.preventDefault();
  if ((tool === 'paint' || tool === 'shape') && (drag ? drag.k === 'paint2' : !e.ctrlKey && !e.metaKey && e.shiftKey)) {     // scroll while painting (or Shift-scroll): brush size
    ui.brushW = clamp(Math.round(ui.brushW * Math.exp(-e.deltaY * 0.0015) * 100) / 100, 0.05, 8);
    if (drag) { drag.at = 0; paintPreview(drag); }
    draw(); return;
  }
  if (drag && drag.k === 'shape') {    // scroll while drawing: a fatter / thinner blade, seen at once in the preview
    ui.shapeFat = clamp(Math.round(ui.shapeFat * Math.exp(-e.deltaY * 0.0015) * 1000) / 1000, 0.03, 0.5);
    shapePreview(drag, true); draw();
    return;
  }
  if (e.altKey) {                      // Alt + scroll: brush thickness
    ui.brushW = clamp(Math.round((ui.brushW - Math.sign(e.deltaY) * (ui.brushW <= 0.3 ? 0.05 : 0.1)) * 100) / 100, 0.05, 4);
    hover = gpos(e);
    if (tool !== 'brush' && tool !== 'line' && tool !== 'shape') setTool('brush'); else draw();      // (Tribal shapes is a brush style: it stays)
    toast('Thickness ' + ui.brushW.toFixed(2));
  } else if (e.ctrlKey || e.metaKey) {
    const p = gpos(e);
    zoomAt(p.sx, p.sy, Math.exp(-e.deltaY * 0.01));
  } else {
    view.user = true;
    view.x -= e.deltaX; view.y -= e.deltaY;
    draw();
  }
}, { passive: false });

function zoomAt(sx, sy, factor) {
  const z = clamp(view.z * factor, 3, 160);
  const k = z / view.z;
  view.user = true;
  view.x = sx - (sx - view.x) * k;
  view.y = sy - (sy - view.y) * k;
  view.z = z;
  syncZoom();
  draw();
}

/* ---------------- glyph actions ---------------- */

function inkBounds(g) {
  let x0 = Infinity, x1 = -Infinity;
  for (const k of g.cells) { const c = +k.slice(0, k.indexOf(',')); x0 = Math.min(x0, c); x1 = Math.max(x1, c + 1); }
  for (const st of g.strokes) for (let i = 0; i < st.pts.length; i += 2) {
    x0 = Math.min(x0, st.pts[i] - st.w / 2); x1 = Math.max(x1, st.pts[i] + st.w / 2);
  }
  for (const pt of g.paths) if (!pt.guide) for (const [x] of flattenPath(pt.nodes)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  return x1 > x0 ? { x0, x1 } : null;
}

function traceGlyph(cp, family) {
  const m = font.metrics, S = 16;
  const c = traceGlyph.cv || (traceGlyph.cv = document.createElement('canvas'));
  const t = c.getContext('2d', { willReadFrequently: true });
  const spec = TRACE_FONTS[family] || TRACE_FONTS.sans;
  t.font = spec.replace('{s}', 200);
  const capPx = t.measureText('H').actualBoundingBoxAscent || 143;
  const fs = 200 * (m.cap * S) / capPx;
  t.font = spec.replace('{s}', fs);
  const ch = String.fromCodePoint(cp);
  const mt = t.measureText(ch);
  const inkW = mt.actualBoundingBoxLeft + mt.actualBoundingBoxRight;
  if (!(inkW > 0)) return null;
  const cols = clamp(Math.round(inkW / S), 1, 40), R = rows();
  c.width = cols * S; c.height = R * S;
  t.clearRect(0, 0, c.width, c.height);
  t.font = spec.replace('{s}', fs);
  t.fillStyle = '#000';
  t.setTransform(cols * S / inkW, 0, 0, 1, 0, 0);     // squeeze ink onto whole columns
  t.fillText(ch, mt.actualBoundingBoxLeft, m.ascent * S);
  t.setTransform(1, 0, 0, 1, 0, 0);
  const img = t.getImageData(0, 0, c.width, c.height).data;
  const cells = new Set();
  for (let r = 0; r < R; r++) for (let col = 0; col < cols; col++) {
    let sum = 0;
    for (let y = 0; y < S; y++) {
      let i = ((r * S + y) * c.width + col * S) * 4 + 3;
      for (let x = 0; x < S; x++, i += 4) sum += img[i];
    }
    if (sum / (S * S * 255) > 0.48) cells.add(col + ',' + (r - m.ascent));
  }
  return cells.size ? { adv: cols + 1, cells, strokes: [], paths: [] } : null;
}

function traceAll(onlyEmpty) {
  const fam = $('#traceFamily').value;
  let n = 0;
  for (const cp of SET_CPS) {
    if (cp === 32 || (onlyEmpty && !isEmpty(font.glyphs[cp]))) continue;
    const g = traceGlyph(cp, fam);
    if (g) { font.glyphs[cp] = g; n++; }
  }
  return n;
}

const glyphActions = {
  fit() {
    const g = G(), b = inkBounds(g);
    if (!b) return;
    checkpoint();
    shiftGlyph(g, -Math.floor(b.x0), 0);
    g.adv = clamp(Math.ceil(b.x1 - Math.floor(b.x0)) + 1, 1, 60);
    fitView();
  },
  flipH() {
    const g = G(); checkpoint();
    g.cells = new Set([...g.cells].map(k => { const [c, r] = k.split(',').map(Number); return (Math.round(g.adv) - 1 - c) + ',' + r; }));
    g.strokes = g.strokes.map(st => ({ ...st, a: st.a == null ? undefined : Math.PI - st.a, pts: st.pts.map((v, i) => i % 2 ? v : g.adv - v) }));
    g.paths = g.paths.map(pt => mapPath(pt, x => g.adv - x, y => y));
  },
  flipV() {
    const g = G(), cap = font.metrics.cap; checkpoint();
    g.cells = new Set([...g.cells].map(k => { const [c, r] = k.split(',').map(Number); return c + ',' + (-cap - r - 1); }));
    g.strokes = g.strokes.map(st => ({ ...st, a: st.a == null ? undefined : -st.a, pts: st.pts.map((v, i) => i % 2 ? -cap - v : v) }));
    g.paths = g.paths.map(pt => mapPath(pt, x => x, y => -cap - y));
  },
  clear() {
    const g = G();
    if (isEmpty(g)) return;
    checkpoint(); g.cells = new Set(); g.strokes = []; g.paths = [];
  },
  copy() {
    const g = G();
    clipboard = JSON.stringify({ adv: g.adv, cells: [...g.cells], strokes: g.strokes, paths: g.paths });
    toast('Glyph copied');
  },
  paste() {
    if (!clipboard) return;
    checkpoint();
    const o = JSON.parse(clipboard), label = G().label;
    font.glyphs[curCp] = { adv: o.adv, cells: new Set(o.cells), strokes: o.strokes, paths: o.paths || [], label };
    fitView();
  },
  trace() {
    if (isPUA(curCp) || curCp === 32) return toast('Custom symbols have no system shape to start from');
    const g = traceGlyph(curCp, $('#traceFamily').value);
    if (!g) return toast('No system shape found for this character');
    checkpoint();
    font.glyphs[curCp] = g;
    fitView();
  },
  traceAll() {
    checkpoint();
    const n = traceAll(true);
    toast(n ? `Filled ${n} empty glyphs` : 'No empty glyphs left to fill');
    fontChanged();
  },
  toPreview() {
    $('#pvText').value += String.fromCodePoint(curCp);
    togglePanel('preview', true);
    drawPreview();
  },
  remove() {
    if (SET_CPS.has(curCp)) return;
    checkpoint();
    delete font.glyphs[curCp];
    curCp = 65;
    afterLoad();
  },
};

/* ---------------- preview strip ---------------- */

const pv = $('#pvCanvas'), pctx = pv.getContext('2d');

function drawPreview() {
  const s = font.style, m = font.metrics, R = rows();
  const size = +$('#pvSize').value, k = size / R, pad = 14;
  const W = $('.pv-scroll').clientWidth;
  if (!W) return;                      // preview panel is closed
  const tan = slantTan();
  const items = [];
  let x = pad, line = 0;
  const advOf = cp => {
    const g = font.glyphs[cp], has = g && (!isEmpty(g) || cp === 32);
    return { has, adv: ((has ? g.adv : cp === 32 ? 4 : 6) * s.width + s.tracking) * k };
  };
  for (const word of $('#pvText').value.split(/(\s+)/)) {      // wrap on whole words
    const cps = [...word].map(c => c.codePointAt(0));
    const wordW = cps.reduce((sum, cp) => sum + advOf(cp).adv, 0);
    if (word.trim() && x + wordW > W - pad && x > pad) { x = pad; line++; }
    for (const cp of cps) {
      const { has, adv } = advOf(cp);
      if (x + adv > W - pad && x > pad) { x = pad; line++; }
      if (cp !== 32) items.push({ cp, x, line, has });
      x += adv;
    }
  }
  const lh = size * 1.12, H = Math.max((line + 1) * lh + pad * 2, 10);
  pv.width = Math.round(W * dpr); pv.height = Math.round(H * dpr);
  pv.style.width = W + 'px'; pv.style.height = H + 'px';
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const it of items) {
    pctx.save();
    pctx.translate(it.x, pad + it.line * lh + m.ascent * k);
    pctx.scale(k, k);
    if (it.has) {
      pctx.transform(s.width, 0, -tan, 1, 0, 0);
      pctx.fillStyle = '#fff';
      pctx.fill(gpath(it.cp).p, 'nonzero');
    } else {                          // not drawn yet
      pctx.strokeStyle = 'rgba(255,255,255,0.25)';
      pctx.lineWidth = 1 / k;
      pctx.strokeRect(0.5, -m.cap, 4.5, m.cap);
    }
    pctx.restore();
  }
}

/* ---------------- export ---------------- */

function buildOpenType() {
  const m = font.metrics, s = font.style, U = 1000 / rows(), tan = slantTan();
  const X = (x, y) => Math.round((x * s.width - y * tan) * U), Y = y => Math.round(-y * U);
  const glyphs = [new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: Math.round(6 * U), path: new opentype.Path() })];
  const cps = Object.keys(font.glyphs).map(Number).filter(cp => cp !== 32 && !isEmpty(font.glyphs[cp])).sort((a, b) => a - b);
  const sp = font.glyphs[32];
  glyphs.push(new opentype.Glyph({
    name: 'space', unicode: 32, path: new opentype.Path(),
    advanceWidth: Math.round(((sp ? sp.adv : 4) * s.width + s.tracking) * U),
  }));
  for (const cp of cps) {
    const g = font.glyphs[cp], path = new opentype.Path();
    for (const c of gpath(cp).cs) {
      for (const q of c) {
        if (q[0] === 'M') path.moveTo(X(q[1], q[2]), Y(q[2]));
        else if (q[0] === 'L') path.lineTo(X(q[1], q[2]), Y(q[2]));
        else if (q[0] === 'Q') path.quadraticCurveTo(X(q[1], q[2]), Y(q[2]), X(q[3], q[4]), Y(q[4]));
        else path.curveTo(X(q[1], q[2]), Y(q[2]), X(q[3], q[4]), Y(q[4]), X(q[5], q[6]), Y(q[6]));
      }
      path.close();
    }
    glyphs.push(new opentype.Glyph({
      name: 'uni' + cp.toString(16).toUpperCase().padStart(4, '0'), unicode: cp,
      advanceWidth: Math.round((g.adv * s.width + s.tracking) * U), path,
    }));
  }
  const otf = new opentype.Font({
    familyName: font.name.trim() || 'Untitled', styleName: 'Regular', unitsPerEm: 1000,
    ascender: Math.round(m.ascent * U), descender: -Math.round(m.descent * U), glyphs,
  });
  return { otf, count: cps.length };
}

function download(data, filename, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const fileBase = () => (font.name.trim() || 'Untitled').replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-') || 'font';

function exportFont() {
  if (typeof opentype === 'undefined') return toast('Font export is unavailable: vendor/opentype.min.js is missing from the Typegen folder');
  const { otf, count } = buildOpenType();
  if (!count) return toast('Draw at least one glyph before exporting');
  download(otf.toArrayBuffer(), fileBase() + '.otf', 'font/otf');
  toast(`Exported ${count} glyphs to ${fileBase()}.otf`);
}
const projectJSON = () => serialize(true);         // a .typegen.json: the project plus the frozen engines its locks use
const saveProject = async () => { await Locks.preload(font); download(projectJSON(), fileBase() + '.typegen.json', 'application/json'); toast('Project saved'); };

/* ---------------- UI wiring ---------------- */
// The canvas fills the window. Everything else floats: one toolbar, two corner chips,
// and panels that stay closed until asked for. Settings live behind interactions:
// hold a tool, right-click the glyph, hold Tab, drag the frame's edges and guides.

let toastTimer = 0;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

/* ----- tools ----- */

const ICONS = {
  move: '<path d="M4 2l9 5.5-4 1.2 2.4 4.6-1.8.9-2.4-4.6L4 12.5z"/>',
  pencil: '<path d="M3 13l1-4 7-7 3 3-7 7z"/><path d="M9.5 3.5l3 3"/>',
  rect: '<rect x="3" y="3" width="10" height="10" rx="1"/>',
  fill: '<path d="M2.5 9l5.5-5.5L13.5 9 8 13.5z"/><path d="M5 3l3 .5"/>',
  brush: '<path d="M2 12c2-7 4 2 6-3s3-6 6-4"/>',
  line: '<path d="M3 13L13 3"/>',
  eraser: '<path d="M6 13L3 10l7-7 4 4-6 6z"/><path d="M6 13h8"/>',
  width: '<path d="M2 8c2-3.5 10-3.5 12 0-2 3.5-10 3.5-12 0z"/><path d="M8 2.5v2.5M8 11v2.5"/>',
  pen: '<path d="M8 2l4 6.5-2 4.5H6L4 8.5z"/><path d="M8 2v6"/><circle cx="8" cy="9" r="1"/>',
  node: '<path d="M3 2.5l8 4.2-3.4 1.1L6.4 11.5z"/><rect x="10.5" y="10.5" width="3" height="3"/>',
  shape: '<path d="M8 1.5c1.5 3.5 4.5 5 6.5 6.5-2 1.5-5 3-6.5 6.5C6.5 11 3.5 9.5 1.5 8 3.5 6.5 6.5 5 8 1.5z"/>',
  paint: '<path d="M2 13.5c3-1 4.5-3.5 6-6.5S11.5 2 14 1.5"/><path d="M3.5 13c2.5-.2 4.6-2 6.4-4.6" stroke-width="3"/>',
  sweep: '<path d="M1.5 12C5 4 10 2.5 14.5 3"/><path d="M1.5 4C6 4.5 11 7 14.5 13"/><path d="M5.2 6.6c1.6 1 2.5 1.3 4.4.3" stroke-width="2.6"/>',
};
const icon = name => `<svg viewBox="0 0 16 16">${ICONS[name]}</svg>`;
const TOOL_INFO = {
  move: ['Move', 'V'], pencil: ['Grid pencil', 'C'], rect: ['Grid block', 'R'], fill: ['Grid fill', 'G'],
  brush: ['Brush', 'B'], line: ['Line', 'L'], eraser: ['Eraser', 'E'],
  pen: ['Pen — vector outline', 'P'], node: ['Edit points', 'A'], width: ['Thickness — drag on a stroke', 'W'],
  shape: ['Brush — Tribal shapes (paint; click a gap to fill; Shift-drag: line; Alt: carve)', 'K'],
  sweep: ['Shape', 'K'], paint: ['Shape', 'K'],
};
const SLOTS = { vector: ['pen', 'node'], draw: ['brush', 'line', 'width', 'shape'], grid: ['pencil', 'rect', 'fill'] };
const slotTool = { vector: 'pen', draw: 'brush', grid: 'pencil' };
const NIBS = [['round', 'Marker — even line'], ['ink', 'Ink brush — thick and thin'], ['flat', 'Calligraphy nib']];       // which tool each grouped button currently shows

function setTool(t) {
  if (t === 'sweep' || t === 'paint') t = 'shape';      // Sweep & fill and Paint & sharpen are now parts of the one Shape tool
  if (lettering() && ['pencil', 'rect', 'fill'].includes(t)) t = 'brush';     // the pixel grid belongs to the font
  if (t !== 'pen') finishPen();
  if (t !== 'node') sel = null;
  tool = t;
  for (const s in SLOTS) if (SLOTS[s].includes(t)) slotTool[s] = t;
  if (window.SweepHUD) { if (t === 'shape' && SweepHUD.wanted()) SweepHUD.show(); else if (t !== 'shape') SweepHUD.hide(); }      // the how-to panel goes with the Shape tool
  $$('#toolbar [data-tool], #toolbar [data-slot]').forEach(b => {
    const name = b.dataset.slot ? slotTool[b.dataset.slot] : b.dataset.tool;
    b.innerHTML = icon(name);
    b.classList.toggle('on', name === t);
    if (b.dataset.slot) b.title = `${TOOL_INFO[name][0]} (${TOOL_INFO[name][1]}) — hold or right-click for more`;
  });
  cv.style.cursor = t === 'hand' ? 'grab' : t === 'move' ? 'move' : 'crosshair';
  syncElements();
  draw();
}

/* ----- one shared popup: main menu, right-click menu, tool flyouts ----- */

const pop = $('#pop');
let popOwner = null, lastClosed = { owner: null, t: 0 };

function openPop(items, x, y, above = false, owner = null) {
  pop.replaceChildren();
  for (const it of items) {
    if (it === 'sep') { pop.append(document.createElement('hr')); continue; }
    if (it.slider) {
      const row = document.createElement('label'), name = document.createElement('span');
      const input = document.createElement('input'), out = document.createElement('output');
      row.className = 'row';
      name.textContent = it.label;
      Object.assign(input, { type: 'range', min: it.min, max: it.max, step: it.step });
      input.value = it.get();
      out.textContent = it.fmt(it.get());
      input.addEventListener('input', () => { it.set(+input.value); out.textContent = it.fmt(+input.value); });
      row.append(name, input, out);
      pop.append(row);
      continue;
    }
    const b = document.createElement('button'), mark = document.createElement('span'), label = document.createElement('span');
    mark.className = 'mi';
    if (it.icon) mark.innerHTML = icon(it.icon); else if (it.checked) mark.textContent = '✓';
    label.className = 'ml';
    label.textContent = it.label;
    b.append(mark, label);
    if (it.kbd) { const k = document.createElement('kbd'); k.textContent = it.kbd; b.append(k); }
    b.disabled = !!it.disabled;
    if (it.hint) b.title = it.hint;
    b.onclick = () => { closePop(); it.run(); };
    pop.append(b);
  }
  pop.hidden = false;
  popOwner = owner;
  const r = pop.getBoundingClientRect();
  if (above) y -= r.height + 10;
  pop.style.left = clamp(x, 8, innerWidth - r.width - 8) + 'px';
  pop.style.top = clamp(y, 8, innerHeight - r.height - 8) + 'px';
}
let menuName = null;                    // the menu-bar menu that is open ('file', 'edit', ...)
function closePop() { pop.hidden = true; if (menuName) { menuName = null; syncMenuBar(); } }
const justClosed = owner => lastClosed.owner === owner && performance.now() - lastClosed.t < 400;

document.addEventListener('pointerdown', e => {
  if (!pop.hidden && !pop.contains(e.target)) { lastClosed = { owner: popOwner, t: performance.now() }; closePop(); }
  if (peek && !panelEl('glyphs').contains(e.target) && !e.target.closest('#glyphChip, dialog')) setPeek(false);
}, true);
// keep keyboard focus on the canvas so Space pans instead of re-pressing the last button
document.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.closest('dialog')) b.blur(); });

/* ----- toolbar: tap to select, hold or right-click for the rest ----- */

// Ribcage: the brushes built on the Rib sweep node, and its two styles (shown in the Brush menu while it is in hand)
function ribOf(bid) { const b = font.brushes.find(x => x.id === bid); return !!(b && b.nodes.some(n => n.type === 'ribs')); }
function ribMenuItems() {
  return [
    { label: 'Ribcage loop: Claw (ribs, hanging claws, holed spine)', checked: ui.ribStyle === 'claws', run: () => { ui.ribStyle = ui.ribLoop = 'claws'; setTool('brush'); } },
    { label: 'Ribcage loop: Ribbed (the reference\'s ribbed spine, sharp clean arcs)', checked: ui.ribStyle === 'spines', run: () => { ui.ribStyle = ui.ribLoop = 'spines'; setTool('brush'); } },
    { label: 'Ribcage loop: Mixed (claws and sharp arcs together)', checked: ui.ribStyle === 'mixed', run: () => { ui.ribStyle = ui.ribLoop = 'mixed'; setTool('brush'); } },
    { label: 'Ribcage style: bands (slanted stripes, frayed start)', checked: ui.ribStyle === 'bands', run: () => { ui.ribStyle = 'bands'; setTool('brush'); } },
    // how the next strokes meet what they touch (bands and spines): left to the brush, or always one way
    { label: 'Ribcage crossings: automatic (weave where strokes cross, blend where they run together)', checked: ui.ribMeet === 'auto', run: () => { ui.ribMeet = 'auto'; setTool('brush'); } },
    { label: 'Ribcage crossings: always weave (over and under, tuck under itself)', checked: ui.ribMeet === 'weave', run: () => { ui.ribMeet = 'weave'; setTool('brush'); } },
    { label: 'Ribcage crossings: always blend (patterns run together, no tuck)', checked: ui.ribMeet === 'blend', run: () => { ui.ribMeet = 'blend'; setTool('brush'); } },
  ];
}
// Tribal shapes' own options (shown in the Brush menu while it is the style in hand)
function shapeMenuItems() {
  return [
      { label: 'Blade strokes (pointed ends)', checked: ui.paintBlade, run: () => { ui.paintBlade = !ui.paintBlade; setTool('shape'); } },
      { label: 'Mirror — draw one half', checked: ui.mirror, run: () => { ui.mirror = !ui.mirror; setTool('shape'); } },
      { label: 'Carve — strokes and clicks cut away (or hold Alt)', checked: ui.shapeCut, run: () => { ui.shapeCut = !ui.shapeCut; setTool('shape'); } },
      { slider: true, label: 'Turns', min: 1, max: 12, step: 1, get: () => ui.turns, set: v => { ui.turns = v; draw(); }, fmt: v => v > 1 ? 'x' + v : 'off' },
      { slider: true, label: 'Smoothness', min: 0, max: 1, step: 0.05, get: () => ui.shapeSmooth, set: v => { ui.shapeSmooth = v; }, fmt: v => Math.round(v * 100) + '%' },
      { label: 'Clear construction lines', run: () => { const g = G(); if (!g.paths.some(pt => pt.guide)) return; checkpoint(); g.paths = g.paths.filter(pt => !pt.guide); glyphChanged(); } },
      { label: 'Show how-to', checked: !!(window.SweepHUD && SweepHUD.visible()), run: () => { try { localStorage.removeItem('typegen.sweepHud'); } catch (err) { /* private mode */ } setTool('shape'); SweepHUD.show(); } },
  ];
}
function openFlyout(btn, anchor = btn, owner = btn.dataset.slot) {
  const slot = btn.dataset.slot, r = anchor.getBoundingClientRect();
  const items = SLOTS[slot].filter(t => t !== 'shape').map(t => ({ icon: t, label: TOOL_INFO[t][0], kbd: TOOL_INFO[t][1], run: () => setTool(t) }));      // (Tribal shapes is listed with the brush styles)
  if (slot === 'draw') {
    items.push('sep');
    for (const [id, label] of NIBS) items.push({ label, checked: tool !== 'shape' && ui.nib === id, run: () => { ui.nib = id; setTool('brush'); } });
    items.push({ label: 'Tribal shapes — paint; click gaps to fill', kbd: 'K', checked: tool === 'shape', run: () => setTool('shape') });
    items.push('sep');
    for (const b of font.brushes) items.push({
      label: b.name, checked: tool !== 'shape' && ui.nib === 'brush:' + b.id,
      run: () => { ui.nib = 'brush:' + b.id; setTool('brush'); nodeUI.refresh(); },
    });
    items.push({ label: 'Edit brush nodes…', kbd: 'N', run: () => togglePanel('brush', true) });
    items.push('sep', {
      slider: true, label: 'Thickness', min: 0.05, max: 4, step: 0.05,
      get: () => ui.brushW, set: v => { ui.brushW = v; nodeUI.preview(); draw(); }, fmt: v => v.toFixed(2),
    }, {
      slider: true, label: 'Steady', min: 0, max: 0.9, step: 0.05,
      get: () => ui.steady, set: v => { ui.steady = v; }, fmt: v => Math.round(v * 100) + '%',
    });
    if (tool === 'shape') items.push('sep', ...shapeMenuItems());
    else if (tool === 'brush' && ui.nib.startsWith('brush:') && ribOf(ui.nib.slice(6))) items.push('sep', ...ribMenuItems());
  }
  openPop(items, r.left - 6, r.top, true, owner);
}

let holdTimer = 0, held = false;
$$('#toolbar [data-slot]').forEach(b => {
  const cancel = () => clearTimeout(holdTimer);
  b.addEventListener('pointerdown', e => {
    if (e.button) return;
    held = false;
    holdTimer = setTimeout(() => { held = true; openFlyout(b); }, 320);
  });
  b.addEventListener('pointerup', cancel);
  b.addEventListener('pointerleave', cancel);
  b.addEventListener('click', () => { if (held) { held = false; return; } setTool(slotTool[b.dataset.slot]); });
  b.addEventListener('contextmenu', e => { e.preventDefault(); cancel(); openFlyout(b); });
});
$$('#toolbar [data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

/* ----- right-click on the canvas: everything you can do to this glyph ----- */

function runAct(name) {
  glyphActions[name]();
  if (!['traceAll', 'remove', 'toPreview', 'copy'].includes(name)) { syncGlyphUI(); glyphChanged(); }
}

cv.addEventListener('contextmenu', e => {
  if (e.altKey) return;                 // Alt + right-drag is brush size
  if (lettering()) return letterMenu(e);
  const empty = isEmpty(G()), special = isPUA(curCp) || curCp === 32;
  openPop([
    { label: 'Copy glyph', kbd: 'Ctrl C', run: () => runAct('copy') },
    { label: 'Paste glyph', kbd: 'Ctrl V', disabled: !clipboard, run: () => runAct('paste') },
    'sep',
    { label: 'Flip horizontal', disabled: empty, run: () => runAct('flipH') },
    { label: 'Flip vertical', disabled: empty, run: () => runAct('flipV') },
    { label: 'Fit width to shape', disabled: empty, run: () => runAct('fit') },
    'sep',
    { label: 'Pixel starter shape', disabled: special, run: () => runAct('trace') },
    { label: 'Pixel starter for all empty glyphs', run: () => runAct('traceAll') },
    { label: 'Add to preview text', run: () => runAct('toPreview') },
    'sep',
    { label: 'Clear glyph', kbd: 'Del', disabled: empty, run: () => runAct('clear') },
    !SET_CPS.has(curCp) && { label: 'Remove this character', run: () => runAct('remove') },
  ].filter(Boolean), e.clientX, e.clientY);
});

/* ----- main menu ----- */

function startNew(withStarter) {
  if (!confirm('Start a new font? Save your project first if you want to keep the current one.')) return;
  checkpoint();
  font = newFont();
  processor.reset();
  if (withStarter) traceAll(false);
  curCp = 65;
  afterLoad();
}
function toggleZen() {
  const on = document.body.classList.toggle('zen');
  if (on) toast('Interface hidden — press \\ to bring it back', 3500);
}
const toggleHelp = (show = $('#help').hidden) => { $('#help').hidden = !show; };

/* ----- the menu bar: File Edit View Window Help; each menu is the shared pop menu under its title ----- */

function menuItems(name) {
  const items = {
    file: () => [
      { label: 'New blank font', run: () => startNew(false) },
      { label: 'New pixel-style font', run: () => startNew(true) },
      { label: 'Import a font to edit…', run: () => $('#fontIn').click() },
      ui.traceImg ? { label: 'Remove tracing image', run: () => { ui.traceImg = null; ui.traceField = null; draw(); } }
        : { label: 'Trace over an image…', run: () => $('#traceIn').click() },
      ui.traceImg && { label: 'Magnetic tracing (strokes snap to the image)', checked: ui.magnet, run: () => { ui.magnet = !ui.magnet; } },
      ui.traceImg && ui.magnet && { label: '   …also take thickness and tips from it', checked: ui.magnetWidth, run: () => { ui.magnetWidth = !ui.magnetWidth; } },
      'sep',
      { label: 'Open project…', run: () => $('#fileIn').click() },
      { label: 'Save project', kbd: 'Ctrl S', run: saveProject },
      'sep',
      lettering() ? { label: 'Export PNG', run: () => exportPNG(2) } : { label: 'Export font (.otf)', run: exportFont },
    ],
    edit: () => [
      { label: 'Undo', kbd: 'Ctrl Z', disabled: !hist.length, run: undo },
      { label: 'Redo', kbd: 'Ctrl Shift Z', disabled: !fut.length, run: redo },
      'sep',
      { label: 'Preferences…', kbd: 'Ctrl K', run: () => openPrefs() },
    ],
    view: () => [
      { label: 'Show grid', checked: ui.showGrid, run: () => { ui.showGrid = !ui.showGrid; draw(); } },
      { label: 'Show reference letter', checked: ui.showRef, run: () => { ui.showRef = !ui.showRef; draw(); } },
      { label: 'Hide interface', kbd: '\\', run: toggleZen },
    ],
    window: () => [
      { label: 'Seed library…', run: () => window.SeedLib && SeedLib.open() },
      { label: 'Edit brush nodes…', kbd: 'N', run: () => togglePanel('brush', true) },
    ],
    help: () => [
      { label: 'Shortcuts and gestures', kbd: '?', run: () => toggleHelp(true) },
    ],
  }[name];
  return items ? items().filter(Boolean) : [];
}
function syncMenuBar() { $$('#menuBar [data-menu]').forEach(b => b.classList.toggle('open', b.dataset.menu === menuName)); }
function openMenu(name) {
  const btn = $('#menuBar [data-menu="' + name + '"]');
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  openPop(menuItems(name), r.left, r.bottom + 2, false, 'menu');
  menuName = name;
  syncMenuBar();
}
function closeMenu() { if (menuName) closePop(); }
$$('#menuBar [data-menu]').forEach(b => {
  const name = b.dataset.menu;
  b.onclick = () => { if (justClosed('menu')) return; if (menuName === name) closeMenu(); else openMenu(name); };
  b.addEventListener('mouseenter', () => { if (menuName && menuName !== name) openMenu(name); });      // like Photoshop: slide along the bar
});

$('#zoomBtn').onclick = () => { fitView(); draw(); };
$('#exportBtn').onclick = e => { if (!lettering()) exportFont(); else if (!justClosed('export')) exportMenu(e.currentTarget); };
$('#helpBtn').onclick = () => toggleHelp();
$('#help').onclick = () => toggleHelp(false);
function syncUndo() { /* undo and redo live in the menu, which reads the history when it opens */ }

/* ----- panels: closed by default, draggable, dock to the left or right edge ----- */

const BAR_H = 32;                       // the menu bar's height (--bar-h in styles.css)
const UI_KEY = 'typegen.ui.v2';
const layout = {
  glyphs: { open: false, dock: 'left', x: 80, y: 80 },
  style: { open: false, dock: 'right', x: 400, y: 80 },
  preview: { open: true, dock: null, x: 16, y: -1 },
  brush: { open: false, dock: null, x: 70, y: 70 },
  circuit: { open: false, dock: null, x: 16, y: 64 },
  iron: { open: false, dock: null, x: 16, y: 64 },
  wing: { open: false, dock: null, x: 16, y: 64 },
  material: { open: false, dock: null, x: 16, y: 110 },
  processor: { open: false, dock: 'right', x: 400, y: 70 },
  brain: { open: false, dock: null, x: 420, y: 90 },
};
try {
  const saved = JSON.parse(localStorage.getItem(UI_KEY));
  for (const id in layout) Object.assign(layout[id], saved?.[id]);
} catch (e) { /* default layout */ }
const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(layout)); } catch (e) { /* ignore */ } };

const panelEl = id => $('#p-' + id);
let peek = false;                       // glyph picker shown temporarily in the centre of the screen

function applyPanels() {
  for (const id in layout) {
    const st = layout[id], el = panelEl(id), isPeek = id === 'glyphs' && peek;
    el.hidden = !(st.open || isPeek);
    el.classList.toggle('peek', isPeek);
    el.classList.toggle('dock-left', !isPeek && st.dock === 'left');
    el.classList.toggle('dock-right', !isPeek && st.dock === 'right');
    if (st.y < 0) st.y = innerHeight - 290;         // clear of the toolbar and the brush status strip
    el.style.left = clamp(st.x, 0, innerWidth - 120) + 'px';
    el.style.top = clamp(st.y, BAR_H + 2, innerHeight - 60) + 'px';
  }
  $('#styleBtn').classList.toggle('on', layout.style.open);
  $('#previewBtn').classList.toggle('on', layout.preview.open);
  $('#glyphChip').classList.toggle('on', layout.glyphs.open || peek);
  $('#pinBtn').classList.toggle('on', layout.glyphs.open);
  $('#procBtn').classList.toggle('on', layout.processor.open);
  $('#brainBtn').classList.toggle('on', layout.brain.open);
  $('#pinBtn').title = layout.glyphs.open ? 'Close panel' : 'Keep open as a panel';
}

// Space on the canvas that docked panels cover, so the glyph frame centres in what is left.
function insets() {
  let l = 0, r = 0;
  for (const id in layout) {
    const st = layout[id];
    if (!st.open || !st.dock) continue;
    const w = panelEl(id).offsetWidth + 8;
    if (st.dock === 'left') l = Math.max(l, w); else r = Math.max(r, w);
  }
  return { l, r, t: BAR_H + 20, b: 104 };       // toolbar plus the brush status strip
}

// Only one panel per edge: whatever was docked there before floats beside it.
function resolveDock(id) {
  const side = layout[id].dock;
  if (!side) return;
  for (const other in layout) {
    const st = layout[other];
    if (other === id || !st.open || st.dock !== side) continue;
    st.dock = null;
    st.x = side === 'left' ? 280 : innerWidth - 560;
    st.y = 70;
  }
}

function relayout() { applyPanels(); saveUI(); fitView(); draw(); drawPreview(); }

function togglePanel(id, open = !layout[id].open) {
  if (layout[id].open === open) return;
  layout[id].open = open;
  if (id === 'glyphs') peek = false;
  if (open) resolveDock(id);
  relayout();
  if (id === 'brush' && open) nodeUI.refresh();
  if (id === 'processor' && open) processor.render();
  if (id === 'brain' && open) brainRender();
}

function setPeek(on) {
  if (peek === on || layout.glyphs.open) return;
  peek = on;
  applyPanels();
  if (on) tiles.get(curCp)?.scrollIntoView({ block: 'nearest' });
}

$$('.panel-head').forEach(head => {
  const el = head.parentElement, id = el.id.slice(2);
  head.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('button, input, select')) return;
    const r = el.getBoundingClientRect(), oy = e.clientY - r.top;
    let ox = e.clientX - r.left;
    const sx = e.clientX, sy = e.clientY, hint = $('#dockHint'), st = layout[id];
    let moved = false, side = null;
    head.setPointerCapture(e.pointerId);
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      if (!moved) {
        moved = true;
        if (id === 'glyphs' && peek) { peek = false; st.open = true; }
        st.dock = null;
        el.classList.add('dragging');
        applyPanels();                                     // a docked or peeking panel changes width when it comes loose:
        if (ox > el.offsetWidth - 24) ox = el.offsetWidth / 2;   // keep the grab point on it, without moving a panel that did not change
      }
      st.x = ev.clientX - ox;
      st.y = ev.clientY - oy;
      side = id === 'brush' ? null : ev.clientX < 48 ? 'left' : ev.clientX > innerWidth - 48 ? 'right' : null;   // the node editor only floats
      hint.hidden = !side;
      hint.className = side || '';
      applyPanels();
    };
    const up = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      head.removeEventListener('pointercancel', up);
      if (!moved) return;
      el.classList.remove('dragging');
      hint.hidden = true;
      if (side) { st.dock = side; resolveDock(id); }
      relayout();
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  });
});

$$('.p-close').forEach(b => { b.onclick = () => togglePanel(b.closest('.panel').id.slice(2), false); });
$('#styleBtn').onclick = () => togglePanel('style');
$('#previewBtn').onclick = () => togglePanel('preview');
$('#glyphChip').onclick = () => { if (layout.glyphs.open) togglePanel('glyphs', false); else setPeek(!peek); };
$('#pinBtn').onclick = () => togglePanel('glyphs');
$('#procBtn').onclick = () => togglePanel('processor');
$('#brainBtn').onclick = () => togglePanel('brain');
$('#brainOn').onchange = e => { snapBrain.on = e.target.checked; try { localStorage.setItem(BRAIN_ON, snapBrain.on ? '1' : '0'); } catch (er) { /* ignore */ } glyphChanged(); };
$('#glyphList').addEventListener('click', e => {
  const b = e.target.closest('.tile');
  if (!b) return;
  setPeek(false);
  selectGlyph(+b.dataset.cp);
});

/* ----- style panel ----- */

function syncGlyphUI() {
  $('#glyphChipChar').textContent = curCp === 32 ? '␣' : isPUA(curCp) ? '◇' : String.fromCodePoint(curCp);
}

const STYLE_FMT = {
  radius: v => Math.round(v * 200) + '%', cellScale: v => Math.round(v * 100) + '%',
  width: v => Math.round(v * 100) + '%', slant: v => v + '°', tracking: v => String(v),
};
function syncInputs() {
  const s = font.style;
  $('#fontName').value = font.name;
  $$('#shapeSeg button').forEach(b => b.classList.toggle('on', b.dataset.shape === s.shape));
  $$('[data-style]').forEach(el => {
    const k = el.dataset.style;
    if (el.type === 'checkbox') el.checked = !!s[k];
    else { el.value = s[k]; el.nextElementSibling.textContent = STYLE_FMT[k](+s[k]); }
    const row = el.closest('.row');                 // only show the controls this shape uses
    if (k === 'cellScale') row.hidden = s.shape === 'block';
    if (k === 'roundInner') row.hidden = s.shape !== 'block';
    if (k === 'radius') row.hidden = s.shape === 'circle' || s.shape === 'diamond';
  });
}

$('#fontName').addEventListener('input', e => { font.name = e.target.value; scheduleSave(); });
$('#fontName').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

$('#shapeSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-shape]');
  if (!b) return;
  checkpoint();
  font.style.shape = b.dataset.shape;
  syncInputs(); fontChanged();
});

let styleDirty = false;
$$('[data-style]').forEach(el => {
  el.addEventListener('input', () => {
    if (!styleDirty) { checkpoint(); styleDirty = true; }      // one undo step per slider drag
    const k = el.dataset.style;
    font.style[k] = el.type === 'checkbox' ? el.checked : +el.value;
    syncInputs(); fontChanged();
  });
  el.addEventListener('change', () => { styleDirty = false; });
});

$('#pvText').addEventListener('input', drawPreview);
$('#pvSize').addEventListener('input', drawPreview);

/* ----- project files ----- */

// Opens a .typegen.json (throws if it is not one). Its embedded engines / helpers / data are checked against their ids and
// kept (Locks.importEmbedded) before afterLoad locks any key the file has no lock for. Resolves once IndexedDB has them.
function openProject(text, opt) {
  const next = deserialize(text);
  const stored = Locks.importEmbedded(JSON.parse(text), opt);
  checkpoint();
  font = next;
  processor.reset();
  curCp = 65;
  afterLoad();
  return stored;
}
// A project can carry its own brush code. Code this browser does not know (not in IndexedDB, not in engines/) is only used if
// the user trusts the file; declined, those keys draw with the current code and show the padlock warning.
async function openProjectChecked(text) {
  let skip = [], o = null;
  try { o = JSON.parse(text); } catch (err) { /* not a project: openProject says so */ }
  if (o && o.engines && typeof o.engines === 'object') {
    // fail closed: if the check itself fails, none of the embedded code is trusted (those keys draw live, with the warning)
    try {
      const unknown = await Locks.unknownEmbedded(o);
      if (unknown.length && !await askDialog({ text: 'This project includes its own brush code. Only use it if you trust the file.', yes: 'Use it', no: 'Draw with current code', focus: 'no', primary: 'no' })) skip = unknown;
    } catch (err) { console.warn('locks: could not check the brush code in this project, none of it is used', err); skip = Object.keys(o.engines); }
  }
  return openProject(text, { skip });
}
$('#fileIn').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    await openProjectChecked(await file.text());
    toast('Opened ' + file.name);
  } catch (err) {
    toast('That file is not a Typegen project');
  }
});

/* ----- a picture behind the glyph to trace over (kept for this session only, never saved or exported) ----- */

$('#traceIn').addEventListener('change', e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    ui.traceImg = img;
    // a map of how deep inside the image's dark shapes every pixel is, for magnetic tracing
    try { ui.traceField = BR.fieldFromImage(img, img.width, img.height); } catch (err) { ui.traceField = null; }
    if (ui.traceField && !ui.traceField.d.some(v => v > 0)) ui.traceField = null;      // nothing in it to trace
    draw();
    toast(ui.traceField ? 'Tracing image loaded. Strokes drawn over its shapes snap onto them.' : 'Tracing image shown behind the glyph');
  };
  img.onerror = () => toast('Could not read that image');
  img.src = URL.createObjectURL(file);
});

/* ----- import an existing font as editable outlines ----- */

function commandsToPaths(cmds, k) {
  const paths = [], X = v => f3(v * k), Y = v => f3(-v * k);
  let nodes = null;
  const close = () => {
    if (nodes && nodes.length >= 2) {
      const a = nodes[0], b = nodes[nodes.length - 1];
      if (nodes.length > 2 && Math.hypot(a.x - b.x, a.y - b.y) < 1e-3) { a.ix = b.ix; a.iy = b.iy; nodes.pop(); }
      for (const n of nodes) {           // handles in a straight line through the point = smooth
        const ax = n.ix - n.x, ay = n.iy - n.y, bx = n.ox - n.x, by = n.oy - n.y;
        const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
        n.c = !(la > 1e-6 && lb > 1e-6 && Math.abs(ax * by - ay * bx) < 0.02 * la * lb && ax * bx + ay * by < 0);
      }
      if (nodes.length >= 2) paths.push({ closed: true, nodes });
    }
    nodes = null;
  };
  for (const c of cmds) {
    if (c.type === 'M') { close(); nodes = [mkNode(X(c.x), Y(c.y))]; continue; }
    if (c.type === 'Z') { close(); continue; }
    if (!nodes) continue;
    const last = nodes[nodes.length - 1], n = mkNode(X(c.x), Y(c.y));
    if (c.type === 'C') { last.ox = X(c.x1); last.oy = Y(c.y1); n.ix = X(c.x2); n.iy = Y(c.y2); }
    else if (c.type === 'Q') {
      const qx = X(c.x1), qy = Y(c.y1);
      last.ox = f3(last.x + (qx - last.x) * 2 / 3); last.oy = f3(last.y + (qy - last.y) * 2 / 3);
      n.ix = f3(n.x + (qx - n.x) * 2 / 3); n.iy = f3(n.y + (qy - n.y) * 2 / 3);
    }
    nodes.push(n);
  }
  close();
  return paths;
}

function importFont(buffer, fileName) {
  const src = opentype.parse(buffer), m = font.metrics;
  let capUnits = src.tables.os2 && src.tables.os2.sCapHeight;
  if (!capUnits) capUnits = src.charToGlyph('H').getBoundingBox().y2 || src.unitsPerEm * 0.7;
  const k = m.cap / capUnits;            // scale so the imported capitals sit on the cap-height guide
  checkpoint();
  let count = 0;
  for (const cp of new Set([...SET_CPS, ...customCps()])) {
    const gl = src.charToGlyph(String.fromCodePoint(cp));
    if (!gl || !gl.index) continue;
    const g = newGlyph(cp);
    g.paths = commandsToPaths(gl.path.commands, k);
    if (cp !== 32 && !g.paths.length) continue;
    g.adv = clamp(Math.round(gl.advanceWidth * k * 100) / 100, 0.5, 60);
    if (font.glyphs[cp]?.label) g.label = font.glyphs[cp].label;
    font.glyphs[cp] = g;
    count++;
  }
  if (!count) throw new Error('no glyphs');
  const xh = src.tables.os2 && src.tables.os2.sxHeight;
  if (xh) m.xh = clamp(Math.round(xh * k), 1, m.cap);
  m.ascent = clamp(Math.ceil(src.ascender * k), m.cap, 24);
  m.descent = clamp(Math.ceil(-src.descender * k), 1, 12);
  if (/^Untitled/.test(font.name)) font.name = (src.names.fontFamily?.en || fileName.replace(/\.[^.]+$/, '')).slice(0, 50) + ' Custom';
  setTool('node');
  afterLoad();
  toast(`Imported ${count} glyphs as editable outlines`);
}

$('#fontIn').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (typeof opentype === 'undefined') return toast('Font import is unavailable: vendor/opentype.min.js is missing');
  try {
    importFont(await file.arrayBuffer(), file.name);
  } catch (err) {
    toast('Could not read that font file (use .otf, .ttf or .woff)');
  }
});

/* ----- add character dialog ----- */

const dlg = $('#addDlg');
$('#addBtn').onclick = () => { $('#addChar').value = ''; $('#addLabel').value = ''; dlg.returnValue = ''; dlg.showModal(); };
dlg.addEventListener('close', () => {
  let cp = null, label;
  if (dlg.returnValue === 'char') {
    const v = $('#addChar').value.trim();
    const hex = /^U\+?([0-9a-f]{2,6})$/i.exec(v);
    cp = hex ? parseInt(hex[1], 16) : v ? v.codePointAt(0) : null;
    if (cp === null) return;
    if (cp < 32 || cp > 0xffff) return toast('Only characters up to U+FFFF are supported');
  } else if (dlg.returnValue === 'symbol') {
    cp = 0xe000;
    while (font.glyphs[cp]) cp++;
    label = $('#addLabel').value.trim().slice(0, 24) || 'symbol ' + (cp - 0xe000 + 1);
  } else return;
  if (!font.glyphs[cp]) {
    checkpoint();
    font.glyphs[cp] = newGlyph(cp);
    if (label) font.glyphs[cp].label = label;
    buildGlyphPanel();
    scheduleSave();
  }
  setPeek(false);
  selectGlyph(cp);
  if (isPUA(cp)) setTool('brush');
});

/* ----- keyboard ----- */

// ----- brush size and blade / thread, from the keyboard -----
const threadW = () => Math.max(0.025, Math.round(ui.brushW * 0.12 * 1000) / 1000);
function nudgeSize(dir) {
  const w = ui.brushW, step = w < 0.3 ? 0.02 : w < 1 ? 0.05 : 0.1;
  ui.brushW = clamp(Math.round((w + dir * step) * 100) / 100, 0.03, 4);
  toast('Size ' + ui.brushW.toFixed(2));
  nodeUI.preview(); draw();
}
function resizeHovered(dir) {
  const h = hover && hitStroke(hover);
  if (!h) return toast('Point at a stroke, then Shift + [ or ]');
  checkpoint();
  h.st.w = clamp(Math.round(h.st.w * (dir > 0 ? 1.12 : 1 / 1.12) * 1000) / 1000, 0.02, 6);
  glyphChanged();
}
// Held modes: while one of these keys is down, strokes are drawn as that kind instead of a plain blade.
const HOLD_KEYS = { x: 'thread', d: 'spindle', f: 'body', q: 'thorn', o: 'carve' };
let kindKey = null;                     // the kind key that is down right now: { k, t: when it went down, drew: a stroke was made with it }
const KIND_NAMES = { bare: 'Link', bundle: 'Bundle', pad: 'Pad', via: 'Via', ring: 'Ring', plane: 'Fill', thread: 'Thread', spindle: 'Spindle', body: 'Body', thorn: 'Thorn', carve: 'Carve', scroll: 'Scroll', twist: 'Twist', wave: 'Wave', hoop: 'Ring', frame: 'Frame', arch: 'Arch', spear: 'Finial', auto: 'Auto', shard: 'Shard', spike: 'Spike', plate: 'Plate', panel: 'Armour', strut: 'Link', joint: 'Hub', wing: 'Wing', vents: 'Vents', knot: 'Knot', husk: 'Husk', basket: 'Basket', post: 'Post', pales: 'Pales', fill: 'Fill', gate: 'Gate' };
const SIZE_KEYS = { 1: 0.12, 2: 0.2, 3: 0.3, 4: 0.45, 5: 0.65 };
function holdKind(kind) {
  if (kind && brushId() && !flowBrush()) return toast(KIND_NAMES[kind] + ' is a Cyber sigil stroke (hold the brush button and pick Cyber sigil)');
  const next = kind || ui.latch;        // letting go of the key falls back to the kind picked in the status strip
  if (ui.kind === next) return;
  ui.kind = next;
  if (kind && !brushId()) toast(KIND_NAMES[kind] + ' needs a node brush (hold the brush button and pick Cyber sigil)');
  draw();
}
window.addEventListener('blur', () => holdKind(''));

const TOOL_KEYS = { v: 'move', p: 'pen', k: 'shape', j: 'shape', u: 'shape', a: 'node', c: 'pencil', r: 'rect', g: 'fill', b: 'brush', l: 'line', w: 'width', e: 'eraser', h: 'hand' };
let tabDownAt = 0, tabOpened = false;

document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (menuName && !['control', 'shift', 'alt', 'meta', 'escape'].includes(k)) closeMenu();      // a shortcut pressed with a menu open runs, and the menu goes
  if (mod && k === 's') { e.preventDefault(); return saveProject(); }
  if (mod && k === 'k') { e.preventDefault(); return openPrefs(); }
  if (k === 'escape') { closePop(); setPeek(false); toggleHelp(false); finishPen(); return; }
  if (e.target.matches?.('input, select, textarea') || document.querySelector('dialog[open]')) return;      // (a window or question box is up: it owns the keys)
  if (lettering() && letteringKey(e, k)) return;
  if (k === 'tab') {                   // hold to peek at the glyphs, tap to keep the picker open
    e.preventDefault();
    if (e.repeat || layout.glyphs.open) return;
    tabDownAt = performance.now();
    tabOpened = !peek;
    if (!peek) setPeek(true);
    return;
  }
  if (mod && k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (mod && k === 'y') { e.preventDefault(); return redo(); }
  if (mod && (k === 'c' || k === 'v')) { e.preventDefault(); return runAct(k === 'c' ? 'copy' : 'paste'); }
  if (mod || e.altKey) return;
  if (k === 'enter') return finishPen();
  if (e.code === 'Space') { e.preventDefault(); spaceDown = true; cv.style.cursor = 'grab'; return; }
  if (k === 'b' && (ui.latch || ui.kind)) { ui.latch = ''; ui.kind = ''; draw(); }      // B: back to the plain blade
  if (TOOL_KEYS[k]) return setTool(TOOL_KEYS[k]);
  if (k === 's') return togglePanel('style');
  if (k === 't') return togglePanel('preview');
  if (k === 'n' && e.shiftKey) return togglePanel('processor');
  if (k === 'n') return togglePanel('brush');
  if (k === '\\') return toggleZen();
  if (k === '?') return toggleHelp();
  if (k === '[' || k === ']') {         // like Photoshop: brush size while a brush is in hand; otherwise previous / next glyph
    const dir = k === ']' ? 1 : -1;
    return ['brush', 'line', 'width', 'shape'].includes(tool) ? nudgeSize(dir) : stepGlyph(dir);
  }
  if (k === '{' || k === '}') return resizeHovered(k === '}' ? 1 : -1);     // Shift + [ ]: the stroke under the pointer
  if (k === ',' || k === '.') return stepGlyph(k === '.' ? 1 : -1);
  if (HOLD_KEYS[k] && !e.shiftKey) {
    if (!e.repeat) { kindKey = { k, t: performance.now(), drew: false }; if (tool !== 'brush') setTool('brush'); }
    return holdKind(HOLD_KEYS[k]);
  }
  if (SIZE_KEYS[k] && !e.shiftKey && ['brush', 'line', 'width', 'shape'].includes(tool)) { ui.brushW = SIZE_KEYS[k]; toast('Size ' + ui.brushW.toFixed(2)); nodeUI.preview(); return draw(); }
  if (k === '!' || (e.shiftKey && e.code === 'Digit1')) { fitView(); return draw(); }
  if (k === '+' || k === '=') return zoomAt(cw / 2, chh / 2, 1.25);
  if (k === '-') return zoomAt(cw / 2, chh / 2, 0.8);
  if (k === 'delete' || k === 'backspace') {
    if (tool === 'node' || tool === 'pen') { deleteSelection(); return; }   // never wipe the glyph mid-edit
    return runAct('clear');
  }
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  if (arrows[k]) {
    e.preventDefault();
    if (isEmpty(G())) return;
    finishPen();
    sel = null;
    checkpoint();
    shiftGlyph(G(), ...arrows[k]);
    glyphChanged();
  }
});

document.addEventListener('keyup', e => {
  const kk = e.key.toLowerCase();
  if (HOLD_KEYS[kk] && kindKey && kindKey.k === kk) {
    // let go quickly without drawing = a tap: keep this kind on (or turn it off if it was on). Otherwise it was a hold.
    if (!kindKey.drew && performance.now() - kindKey.t < 350) ui.latch = ui.latch === HOLD_KEYS[kk] ? '' : HOLD_KEYS[kk];
    kindKey = null;
    ui.kind = ui.latch || '';
    draw();
  } else if (HOLD_KEYS[kk] === ui.kind && !kindKey) holdKind('');
  if (e.code === 'Space') { spaceDown = false; setTool(tool); }
  if (e.key === 'Tab' && !layout.glyphs.open && tabDownAt) {
    const quick = performance.now() - tabDownAt < 250;
    tabDownAt = 0;
    if (quick) { if (!tabOpened) setPeek(false); return; }
    const t = $('#glyphList .tile:hover');
    setPeek(false);
    if (t) selectGlyph(+t.dataset.cp);
  }
});

let firstLayout = true;
new ResizeObserver(() => {
  resizeCanvas();
  // the window often reports a small size first and its real size a moment later: keep the glyph fitted until the
  // user pans or zooms themselves
  if (firstLayout || !view.user) { firstLayout = false; fitView(); }
  draw();
}).observe($('#canvasWrap'));
new ResizeObserver(drawPreview).observe($('.pv-scroll'));
window.addEventListener('resize', applyPanels);
window.addEventListener('resize', () => { barState = ''; syncBar(); });      // the option strip folds to fit the window

/* ----- circuit elements panel: shown while a circuit brush is in hand ----- */

const CIRCUIT_ELS = [
  ['', 'Trace', 'Draw a trace. Each free end gets a drilled pad; an end let go on another trace joins it.', '<path d="M6 22h8l8-8h4"/><circle cx="5" cy="22" r="3"/><circle cx="27" cy="14" r="3"/>'],
  ['bare', 'Link', 'A trace with no pads, for joining things up.', '<path d="M4 22h10l8-8h6"/>'],
  ['bundle', 'Bundle', 'Several nested traces side by side. Lanes and gap are set below.', '<path d="M4 17h9l7-7h8M4 22h11l7-7h6M4 27h13l7-7h4"/>'],
  ['pad', 'Pad', 'Click for one drilled pad, drag for a row of them.', '<circle cx="16" cy="16" r="8"/><circle cx="16" cy="16" r="3"/>'],
  ['via', 'Via', 'A small drilled dot. Click for one, drag for a row.', '<circle cx="16" cy="16" r="4.5"/><circle cx="16" cy="16" r="1.6"/>'],
  ['ring', 'Ring', 'A large pad with a wide hole, like the ones along a board edge. Click, or drag for a row.', '<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="6"/>'],
  ['plane', 'Fill', 'Draw round an area to fill it solid. The outline is straightened to 45° runs.', '<path d="M6 8h14l6 6v10H6z" fill="currentColor" fill-opacity="0.35"/>'],
];
const CIRCUIT_SLIDERS = [['grid', 'Grid', 0, 1, 0.125], ['pad', 'Pad size', 1, 5, 0.1], ['hole', 'Hole', 0, 0.8, 0.02], ['bend', 'Bend', 0, 3, 0.05], ['lanes', 'Lanes', 2, 8, 1], ['gap', 'Lane gap', 0.3, 4, 0.1]];

(function buildCircuitPanel() {
  const grid = $('#circuitEls'), body = $('#circuitRows');
  for (const [id, name, hint, svg] of CIRCUIT_ELS) {
    const b = document.createElement('button');
    b.dataset.el = id; b.title = hint;
    b.innerHTML = `<svg viewBox="0 0 32 32">${svg}</svg><span>${name}</span>`;
    b.onclick = () => { ui.element = id; syncCircuit(); draw(); };
    grid.append(b);
  }
  const row = (label, min, max, step, get, set, done) => {
    const el = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), out = document.createElement('output');
    el.className = 'row'; name.textContent = label;
    Object.assign(input, { type: 'range', min, max, step });
    const show = () => { input.value = get(); out.textContent = (+get()).toFixed(step < 0.1 || step === 0.125 ? 2 : step < 1 ? 1 : 0); };
    input.addEventListener('input', () => { set(+input.value); show(); });
    if (done) input.addEventListener('change', done);
    el.append(name, input, out); el.show = show;
    body.append(el);
  };
  row('Trace width', 0.05, 2, 0.05, () => ui.brushW, v => { ui.brushW = v; nodeUI.preview(); draw(); });
  const node = () => BR.circuitNode(circuitBrush());
  let armed = false;                               // one undo step per slider drag
  for (const [k, label, min, max, step] of CIRCUIT_SLIDERS)
    row(label, min, max, step, () => { const n = node(); return n ? BR.paramsOf(n)[k] : min; }, v => {
      const n = node();
      if (!n) return;
      if (!armed) { checkpoint(); armed = true; }
      n.params[k] = v; cache.clear(); draw(); drawPreview(); scheduleSave();
    }, () => { armed = false; fontChanged(); nodeUI.refresh(); });
  $('#circuitVia').addEventListener('change', e => {
    const n = node();
    if (!n) return;
    checkpoint(); n.params.joints = e.target.checked ? 'via' : 'plain'; fontChanged(); nodeUI.refresh();
  });
})();

// Open the panel while a circuit brush is in hand, close it otherwise, and show the current choices.
let circuitOn = false;
function syncCircuit() {
  const b = circuitBrush(), on = !!b && (tool === 'brush' || tool === 'line');
  if (layout.circuit.open) { layout.circuit.open = false; applyPanels(); saveUI(); }   // its controls live on the brush strip now; the panel no longer opens by itself
  if (circuitOn !== on) {
    circuitOn = on;
    if (on && ui.brushW > 0.6) { ui.brushW = 0.2; nodeUI.preview(); }          // a trace is a thin thing: don't start with a marker-sized one
  }
  if (!on) return;
  $$('#circuitEls button').forEach(x => x.classList.toggle('on', x.dataset.el === ui.element));
  $('#circuitHint').textContent = CIRCUIT_ELS.find(x => x[0] === ui.element)[2];
  $$('#circuitRows .row').forEach(r => r.show && r.show());
  $('#circuitVia').checked = BR.paramsOf(BR.circuitNode(b)).joints === 'via';
}

/* ----- ironwork elements panel: shown while an ironwork brush is in hand ----- */

const IRON_ELS = [
  ['', 'Bar', 'A straight bar, turned level, upright or onto 45° when drawn close to it. An end let go near another piece runs onto it, and beside a row of bars it takes their spacing. Click for a rivet.', '<path d="M16 4v24"/>'],
  ['post', 'Post', 'A heavy bar, for gate posts and rails. Its weight is Frame weight times the bar width.', '<path d="M16 4v24" stroke-width="4.5"/>'],
  ['gate', 'Gate', 'Drag a box for a whole gate in the design picked below. It is made of ordinary pieces: erase, move or add to any of them.', '<path d="M6 28V13a10 10 0 0120 0v15zM6 23h20M11 23V9M16 23V5M21 23V9"/>'],
  ['pales', 'Pales', 'Drag across a space for a row of evenly spaced bars. Each runs from the piece below it to the piece above it, so under an arch they come out at the right heights. Drag along a rail to stand them on it. They take the spacing of bars already standing.', '<path d="M5 27h22M5 27V12M10.5 27V8M16 27V6M21.5 27V8M27 27V12M5 12c4-9 18-9 22 0"/>'],
  ['fill', 'Fill', 'Click inside a gap to compose scrollwork that fits it. Pick what below, or click a filled gap again to try the next motif. In a long gap each click takes the next even slot.', '<path d="M5 5h22v22H5zM16 27c-3-1-8-4-8-10 0-4 5-5 5-1M16 27c3-1 8-4 8-10 0-4-5-5-5-1"/>'],
  ['scroll', 'Scroll', 'Draw a sweep. A free end curls up, as large as the room allows; an end let go on another piece joins it instead.', '<path d="M8 27c-3-9 1-18 9-20 5-1 8 3 7 6s-5 3-6 1"/>'],
  ['twist', 'Twist', 'A twisted bar. Fits other pieces the way a bar does.', '<path d="M16 3v26M12 7l8 4M12 13l8 4M12 19l8 4"/>'],
  ['wave', 'Wave', 'An evenly waved bar, with a whole number of waves between its two ends.', '<path d="M16 3c-6 3-6 5 0 8s6 5 0 8-6 5 0 8"/>'],
  ['hoop', 'Ring', 'Click in a gap for a ring that fills it, or drag from the centre for a ring that size.', '<circle cx="16" cy="16" r="10"/>'],
  ['frame', 'Frame', 'Drag a box for a frame.', '<path d="M7 5h18v22H7z"/>'],
  ['arch', 'Arch', 'Drag a box for a frame with a round top.', '<path d="M7 27V14a9 9 0 0118 0v13z"/>'],
  ['spear', 'Finial', 'Click near the end of a bar for a fleur-de-lis on it, or drag from the end to make it as long as the drag. Elsewhere, drag the way it should point.', '<path d="M16 29V19M16 3c-3 5-3 11 0 16 3-5 3-11 0-16zM16 19c-1-5-6-8-9-5-2 2 0 5 2 4M16 19c1-5 6-8 9-5 2 2 0 5-2 4M12 21h8"/>'],
  ['knot', 'Knot', 'Click on a bar for a cast knot: the bar swells and a pair of hooks curls out above a bead. Drag along the bar to size it (downwards turns it over), or across several bars to put one on each. Knots snap to the grid along the bar, so they line up across bars.', '<path d="M16 3v26M12 23h8M16 19c-2 1-8 1-8-4 0-4 5-5 5-1M16 19c2 1 8 1 8-4 0-4-5-5-5-1"/>'],
  ['husk', 'Husk', 'Click on a bar for a pair of pointed leaves round it, or drag along the bar to size it. Near the free end of a bar it caps the end. Drag across several bars for one on each.', '<path d="M16 29V5M16 22c-1-6-4-9-8-11M16 22c1-6 4-9 8-11M13 23h6"/>'],
  ['basket', 'Basket', 'Click on a bar to open it into a cage with small curls inside, or drag along the bar to size it. Drag across several bars for one on each.', '<path d="M16 3v26M16 7c-7 5-7 13 0 18M16 7c7 5 7 13 0 18M13 7h6M13 25h6"/>'],
];
// What Fill composes, as pictures to pick from (shown while Fill is the element in hand).
const IRON_MOTIFS = [
  ['auto', 'Auto', 'A heart, or an S scroll in a tall gap.', '<path d="M6 6h20v20H6z" stroke-dasharray="3 3"/><path d="M12 20l4-8 4 8"/>'],
  ['heart', 'Heart', 'Two scrolls rising from the floor of the gap.', '<path d="M16 27c-4-2-9-6-9-12 0-5 6-6 6-1M16 27c4-2 9-6 9-12 0-5-6-6-6-1"/>'],
  ['s', 'S', 'One S scroll with a curl at each end.', '<path d="M12 27c-5-1-5-8 0-10l8-2c5-2 5-9 0-10"/>'],
  ['lyre', 'Lyre', 'Two scrolls that bow out, draw in at the waist and open again.', '<path d="M16 28c-5-1-9-5-7-10 1-3 5-4 5-8 0-3-2-5-5-5M16 28c5-1 9-5 7-10-1-3-5-4-5-8 0-3 2-5 5-5"/>'],
  ['cees', 'C scrolls', 'Two C scrolls back to back, with a ring where they meet.', '<path d="M7 5c5 2 8 6 8 11s-3 9-8 11M25 5c-5 2-8 6-8 11s3 9 8 11"/><circle cx="16" cy="16" r="1.5"/>'],
  ['quatre', 'Quatrefoil', 'Four lobes round a ring.', '<circle cx="16" cy="16" r="2"/><path d="M12 12c-2-5 10-5 8 0M20 12c5-2 5 10 0 8M20 20c2 5-10 5-8 0M12 20c-5 2-5-10 0-8"/>'],
  ['rings', 'Rings', 'Rings touching each other and the sides, as many as fit.', '<circle cx="9.5" cy="16" r="5.5"/><circle cx="22.5" cy="16" r="5.5"/>'],
];

// What a Gate drag lays out, as pictures to pick from (shown while Gate is the element in hand).
const IRON_GATES = [
  ['railing', 'Railing', 'Bars under an arch, a row of knots and of husks, rings along the bottom.', '<path d="M6 28V13a10 10 0 0120 0v15zM6 23h20M11 23V9M16 23V5M21 23V9M9 14h14"/><circle cx="11" cy="25.5" r="1.6"/><circle cx="16" cy="25.5" r="1.6"/><circle cx="21" cy="25.5" r="1.6"/>'],
  ['grid', 'Scroll grid', 'Bars and rails under an arch with every cell filled: a rosette, rings, two tiers of scrolls leaning alternate ways, rings.', '<path d="M6 28V13a10 10 0 0120 0v15zM6 13h20M6 16h20M6 25h20M6 20.5h20M11 13v15M16 13v15M21 13v15M9 20l1-3M13 17l1 3M19 20l1-3M23 17l1 3"/><circle cx="16" cy="8.5" r="2.5"/>'],
  ['scrolls', 'Scrolls', 'Two leaves under an arch: C scrolls, lyres, and hearts below the rail.', '<path d="M6 28V13a10 10 0 0120 0v15zM6 20h20M16 4v16M9 9c3 2 3 6 0 8M13 9c-3 2-3 6 0 8M19 9c3 2 3 6 0 8M23 9c-3 2-3 6 0 8M11 27c-3-2-3-5 0-5M21 27c3-2 3-5 0-5"/>'],
  ['nested', 'Arch in arch', 'A heavy inner gate inside a light outer arch, with a strip of scrolls down each side.', '<path d="M5 28V14a11 11 0 0122 0v14z" stroke-width="1"/><path d="M10 28V15a6 6 0 0112 0v13zM16 9v19M10 20h12M10 23h12"/><path d="M7 17c2 1 2 3 0 4M25 17c-2 1-2 3 0 4" stroke-width="1"/>'],
  ['panels', 'Panels', 'A flat-topped gate in three bands: quatrefoils, bars with knots, hearts.', '<path d="M6 5h20v23H6zM6 11h20M6 22h20M11 11v11M16 11v11M21 11v11"/><circle cx="11" cy="8" r="1.6"/><circle cx="21" cy="8" r="1.6"/><path d="M13 27c-3-2-2-4 0-3M19 27c3-2 2-4 0-3"/>'],
];

// The panel has no sliders. Sizes come from the drawing itself: a ring, finial, knot, husk or basket is as large as it
// is dragged, a curl as large as its scroll and its room allow, a row of pales as close as the bars already standing.
// Bar width is the size control of the brush strip. (Every number is still there in the node editor.)
(function buildIronPanel() {
  const fill = (grid, list, pick) => {
    for (const [id, name, hint, svg] of list) {
      const b = document.createElement('button');
      b.dataset.el = id; b.title = hint;
      b.innerHTML = `<svg viewBox="0 0 32 32">${svg}</svg><span>${name}</span>`;
      b.onclick = () => pick(id);
      grid.append(b);
    }
  };
  const node = () => BR.ironNode(ironBrush());
  const set = (k, v) => { const n = node(); if (!n) return; checkpoint(); n.params[k] = v; fontChanged(); nodeUI.refresh(); syncIron(); };
  fill($('#ironEls'), IRON_ELS, id => { ui.iron = id; syncIron(); draw(); });
  fill($('#ironMotifs'), IRON_MOTIFS, id => { set('motif', id); ui.iron = 'fill'; syncIron(); });
  fill($('#ironGates'), IRON_GATES, id => { set('gate', id); ui.iron = 'gate'; syncIron(); });
  $('#ironMirror').addEventListener('change', e => { ui.mirror = e.target.checked; });
  $('#ironCurl').addEventListener('change', e => set('ends', e.target.checked ? 'curl' : 'taper'));
  $('#ironTops').addEventListener('change', e => set('tops', e.target.checked ? 'husk' : 'none'));
  $('#ironCollars').addEventListener('change', e => set('collars', e.target.checked ? 'on' : 'off'));
})();

// Open the panel while an ironwork brush is in hand, close it otherwise, and show the current choices.
let ironOn = false;
function syncIron() {
  const b = ironBrush(), on = !!b && !circuitBrush() && (tool === 'brush' || tool === 'line');
  if (layout.iron.open) { layout.iron.open = false; applyPanels(); saveUI(); }   // its controls live on the brush strip now; the panel no longer opens by itself
  if (ironOn !== on) {
    ironOn = on;
    if (on && ui.brushW > 0.3) { ui.brushW = 0.12; nodeUI.preview(); }         // iron bars are thin: don't start with a marker-sized one
  }
  if (!on) return;
  const p = BR.paramsOf(BR.ironNode(b));
  $$('#ironEls button').forEach(x => x.classList.toggle('on', x.dataset.el === ui.iron));
  $('#ironHint').textContent = IRON_ELS.find(x => x[0] === ui.iron)[2];
  $('#ironMotifs').hidden = ui.iron !== 'fill';                                // the motif pictures belong to Fill
  $$('#ironMotifs button').forEach(x => x.classList.toggle('on', x.dataset.el === p.motif));
  $('#ironGates').hidden = ui.iron !== 'gate';                                 // and the designs to Gate
  $$('#ironGates button').forEach(x => x.classList.toggle('on', x.dataset.el === p.gate));
  $('#ironCollars').checked = p.collars === 'on';
  $('#ironMirror').checked = ui.mirror;
  $('#ironCurl').checked = p.ends === 'curl';
  $('#ironTops').checked = p.tops !== 'none';
}
/* ----- Wing blade panel: pieces, one-drag wings, armour cuts, looks ----- */
// [id, name, hint, picture]
// Pictures for the strip's switches and chips (defined up here: the strip is first drawn while the file is still loading).
const WING_ICONS = {
  cut: '<path d="M5 22l3 4 19-18-2-2z"/><path d="M13 14l5 4-1-7z" fill="currentColor" stroke="none"/><path d="M4 8h6M7 5v6" stroke-width="0"/>',
  mirror: '<path d="M16 4v24" stroke-dasharray="3 3"/><path d="M12 9L4 23h8zM20 9l8 14h-8z"/>',
  style: '<path d="M5 24l3 3 19-19-2-2z"/><path d="M19 5l1.5 3L24 9.5 20.5 11 19 14l-1.5-3L14 9.5 17.500 8z" fill="currentColor" stroke="none"/>',
  adjust: '<path d="M5 10h22M5 16h22M5 22h22"/><circle cx="11" cy="10" r="2.6" fill="var(--panel)"/><circle cx="21" cy="16" r="2.6" fill="var(--panel)"/><circle cx="14" cy="22" r="2.6" fill="var(--panel)"/>',
  switches: '<rect x="5" y="7" width="22" height="8" rx="4"/><circle cx="23" cy="11" r="2" fill="currentColor"/><rect x="5" y="18" width="22" height="8" rx="4"/><circle cx="9" cy="22" r="2" fill="currentColor"/>',
};
const WING_ELS = [
  ['auto', 'Auto', 'Just draw. A long stroke is a lance, a short one a thorn, one rooted in the side of a blade a spike, one bridging two pieces a plate.', '<path d="M5 26L27 6"/><path d="M19 7l2-3 2 3 3 1-3 1-2 3-2-3-3-1z" fill="currentColor" stroke="none"/>'],
  ['', 'Lance', 'Start at the root, pull out to the end. Start several at one place and they share a hub of fins.', '<path d="M5 22l3 4 19-18-2-2z"/>'],
  ['panel', 'Armour', 'An armour blade along the drag: broad at the root, cut on the slant, never quite the same twice. Pick a cut below; the brush size sets how broad it is.', '<path d="M4 20l1-9 9 1 1 3 13 2-1 4-14 3-8-1z"/>'],
  ['vents', 'Vents', 'A cluster of vent slots along the drag, cut out of whatever is under it - armour has none until you cut them. Hold Alt and ` to pick the slot shape.', '<path d="M5 22l3-12h3l-3 12zM12 22l3-12h3l-3 12zM19 22l3-12h3l-3 12z"/>'],
  ['wing', 'Wing', 'One drag is a whole wing: the drag is the spar, the feathers go to the side you bow the stroke towards. Pick a layout below.', '<path d="M4 8l24 3M4 8l21 9M4 8l16 14M4 8l10 17"/>'],
  ['spike', 'Spike', 'The same blade run out to a sharp point.', '<path d="M5 22l3 4 20-21z"/>'],
  ['shard', 'Shard', 'One thorn placed by hand, foot to point. Drawn from a hub it replaces the fin that would grow there.', '<path d="M8 26l8-5 9-15-17 9z"/>'],
  ['plate', 'Plate', 'A faceted slab, blunt at both ends, for the body between hubs.', '<path d="M5 19l3-6 14-5 5 5-3 6-14 5z"/>'],
  ['strut', 'Link', 'A slender tapering bar with a knuckle at each end, to hang one part off another.', '<path d="M6 25l2-5 3 1 16-15-14 17 1 3z"/>'],
  ['joint', 'Hub', 'Click for a burst of thorns round a small core, different every time. Drag to size and turn it.', '<path d="M16 3l2 9 9-3-7 7 8 6-10-2-1 9-3-9-9 4 7-8-8-5 10 1z"/>'],
];
// Vent slot shapes, for armour and for a Vents cut: [id, name, hint, picture]
const WING_VENTS = [
  ['slant', 'Slanted', 'Slots leaning the way the blade runs.', '<path d="M5 23l4-14h4l-4 14zM13 23l4-14h4l-4 14zM21 23l4-14h3l-4 14z"/>'],
  ['straight', 'Upright', 'Slots standing square to the blade.', '<path d="M6 9h4v14H6zM14 9h4v14h-4zM22 9h4v14h-4z"/>'],
  ['chevron', 'Chevron', 'V-shaped slots pointing down the blade.', '<path d="M4 9h4l4 7-4 7H4l4-7zM13 9h4l4 7-4 7h-4l4-7zM22 9h3l4 7-4 7h-3l4-7z"/>'],
  ['dash', 'Dashes', 'Two or three long slits one above the other, each a little shorter.', '<path d="M4 9h24v3H4zM4 15h20v3H4zM4 21h16v3H4z"/>'],
];
const WING_DESIGNS = [
  ['fan', 'Fan', 'A wing opened from its hinge: jet fins fanned to one side, each shorter than the last.', '<path d="M4 9l24-2-1 3-16 3zM4 9l22 7-2 2-14-4zM4 9l17 13-3 1-11-9zM4 9l8 17-3-1-5-11z"/>'],
  ['comb', 'Sweep', 'A wing folded back: a broad spar with jet fins leaving it one after another, all trailing nearly the same way.', '<path d="M3 8l26 2-1 3-25-1zM6 11l22 6-2 2-18-5zM10 13l17 9-3 1-13-7zM14 15l11 11-3-1-8-8z"/>'],
  ['tier', 'Two tiers', 'Long jet fins fanned from the hinge, and a shorter row under them.', '<path d="M4 8l24-1-1 3-17 2zM4 8l22 8-2 2-15-5zM5 13l14 8-2 1-10-5zM5 13l9 13-3-1-5-9z"/>'],
  ['stack', 'Feathers', 'Fat blunt blades side by side from one root, each a step out and shorter.', '<path d="M3 10l26-3-1 3-24 4zM4 15l21-1-1 3-19 2zM5 20l16 1-1 3-14-1z"/>'],
  ['crest', 'Cross', 'Four fat blades crossing at one middle, a shorter one beside them, thorns in the gaps: the first reference.', '<path d="M16 16L3 21l1-3zM16 16l13-6-1 3zM16 16l12 7-3 0zM16 16L5 8l3 0zM16 16l-2-8 3 6zM16 16l3 8-4-6z"/>'],
  ['pair', 'Lances', 'Two long slender lances from one hub, a spike thrown back, thorns round it: half of the second reference - draw it with Mirror.', '<path d="M12 9L5 29l2 0zM12 9l5 20-2 0zM12 9l3-7 0 6zM12 9L6 5l5 2zM12 9l7-2-5 3zM9 14l-5-2 5 0z"/>'],
];
const WING_PANELS = [
  ['chamfer', 'Slab', 'A broad blade with one shoulder stepping in.', '<path d="M3 21l1-10 9 1 1 3 14 2-1 4-14 3-8-1z"/>'],
  ['split', 'Twin', 'Two blades from one root, the lower one shorter, an open V between them.', '<path d="M3 16l2-7 13 2 11 3-1 2-18 1 12 5-1 2-16-3z"/>'],
  ['vent', 'Rake', 'The far half splits into three fingers of different lengths.', '<path d="M3 16l2-7 12 1 12 2v2l-13 1 10 2v2l-11-1 7 4-1 2-15-4z"/>'],
  ['arm', 'Arm', 'A limb with a knuckle at the root and one spur leaving its back.', '<path d="M3 17l1-5 3-2 4 2 4-8v9l14 3-1 2-18 4-6-2z"/>'],
  ['jet', 'Jet fin', 'A swept wing: straight leading edge, a step in the trailing edge, a clipped end. What wings are made of.', '<path d="M3 21l1-12 8 1 1 4 14 3 1 4-13 2-9-1z"/>'],
  ['vane', 'Vane', 'A long wing blade with a stepped shoulder.', '<path d="M3 21l1-11 8 1 1 3 16 4-1 2-14 3-8-1z"/>'],
  ['pauldron', 'Pauldron', 'A long lower plate with a shorter shoulder plate laid over it.', '<path d="M3 16l1 6 9-1 16-5-1-2-17 1zM4 14l1-6 8 1 4 5z"/>'],
  ['greave', 'Greave', 'A long limb plate with a knee and a forked end.', '<path d="M3 17l1-6 3-2 3 1 2 3 14 2 3 1-3 1 2 2-11 3-10-1z"/>'],
  ['crest', 'Crest', 'A centre piece, pointed, the same both sides.', '<path d="M4 16l3-8 9 2 13 6-13 6-9 2z"/>'],
  ['fin', 'Fin', 'A short stepped blade.', '<path d="M5 20l1-11 6 1 2 4 14 5-11 3-9-1z"/>'],
  ['pod', 'Pod', 'A chunky wing block over a shorter jaw, its end cut on the slant.', '<path d="M3 13l2-6 12 1 3 2 9 3-1 4-12-1-11-1zM5 18l10 1 8 2-2 4-11 2-5-3z"/>'],
  ['slat', 'Slats', 'Three loose slivers riding side by side, each shorter than the last.', '<path d="M3 9h22l3 3H6zM7 15h15l2 3H9zM10 21h9l2 2H11z"/>'],
  ['chevron', 'Chevrons', 'A spine of V shapes pointing down the stroke, each smaller than the last.', '<path d="M3 8h4l5 8-5 8H3l5-8zM13 10h3l4 6-4 6h-3l4-6zM21 12h2l4 4-4 4h-2l3-4z"/>'],
  ['block', 'Block', 'A heavy faceted plate with a bite out of its lower edge.', '<path d="M4 15l3-9 13 2 8 6-5 4 1 6-14 3-3-6z"/>'],
  ['shield', 'Guard', 'A lopsided kite with a hook thrown back from its shoulder.', '<path d="M6 16L3 8l6 2 5-2 15 8-1 2-12 4-8 1z"/>'],
];
const WING_TIPS = [
  ['cut', 'Cut', 'A blunt end cut on the slant.', '<path d="M4 12l18-1 6 9H4z"/>'],
  ['point', 'Point', 'A sharp point.', '<path d="M4 11l24 5-24 5z"/>'],
  ['chisel', 'Chisel', 'A square end.', '<path d="M4 11l22 2v6L4 21z"/>'],
  ['fork', 'Fork', 'A V bitten out of the end.', '<path d="M4 11l24 2-7 3 7 3-24 2z"/>'],
];
const WING_EDGES = [
  ['clean', 'Clean', 'Plain edges.', '<path d="M4 10l24 4v4L4 22z"/>'],
  ['step', 'Stepped', 'One edge comes in by stairs.', '<path d="M4 10l24 4v3h-7v2h-7v2H4z"/>'],
  ['serrate', 'Serrated', 'One edge is saw teeth.', '<path d="M4 10l24 4v3l-5 3v-3l-5 4v-3l-5 4v-3l-5 4z"/>'],
];
// Looks: one click sets the character of what is drawn next (the blade's end, edge, belly, side feathers, panel lines).
// Blades already drawn keep the look they were drawn with.
const WING_LOOKS = [
  ['lancer', 'Lancer', 'Clean wedges with blunt cut ends: the references.', '<path d="M5 24l3 3 19-19-2-2z"/>', { tipStyle: 'cut', edge: 'clean', seam: 0, notch: 0, belly: 2.2, tip: 0.04, feathers: 0, fan: 9, fins: 1, size: 0.16 }],
  ['seraph', 'Seraph', 'Pointed blades, each with three feathers; long fins.', '<path d="M5 25L28 5 9 20zM5 25L24 3 8 17zM5 25L18 3 6 15z"/>', { tipStyle: 'point', edge: 'clean', seam: 0, notch: 0, belly: 1.6, tip: 0.04, feathers: 3, fan: 8, fins: 1, size: 0.22 }],
  ['heavy', 'Heavy', 'Square-ended slabs with stepped edges and nicks.', '<path d="M4 22l2 5 21-14-1-6-5 2-1-2-6 4-1-2z"/><path d="M9 21l11-7"/>', { tipStyle: 'chisel', edge: 'step', seam: 1, notch: 1, belly: 3, tip: 0.07, feathers: 0, fan: 9, fins: 0.6, size: 0.12 }],
  ['razor', 'Razor', 'Thin serrated points, a feather each, many fins.', '<path d="M5 25L28 5l-6 9 1-4-5 8 1-4-5 8 1-4z"/>', { tipStyle: 'point', edge: 'serrate', seam: 0, notch: 0, belly: 1.4, tip: 0.02, feathers: 1, fan: 12, fins: 1.4, size: 0.2 }],
  ['raptor', 'Raptor', 'Forked ends, two feathers, nicks.', '<path d="M5 24l3 3 20-22-8 6 3-8z"/><path d="M10 21l8-8"/>', { tipStyle: 'fork', edge: 'clean', seam: 1, notch: 0, belly: 2.6, tip: 0.06, feathers: 2, fan: 10, fins: 1, size: 0.16 }],
];
// Sliders, shown only with the piece they belong to: [setting, label, min, max, step, when]
const WING_ROWS = [
  ['quills', 'Feathers', 2, 14, 1, 'wing'], ['spread', 'Spread', 10, 170, 1, 'wing'], ['sweep', 'Sweep', 10, 85, 1, 'wing'], ['falloff', 'Shortening', 0.6, 1, 0.01, 'wing'],
  ['panelW', 'Width', 1, 6, 0.1, 'panel'],
  ['belly', 'Belly', 1, 4, 0.1, 'blade'], ['tip', 'End width', 0, 0.2, 0.005, 'blade'], ['feathers', 'Side feathers', 0, 4, 1, 'blade'], ['size', 'Fin length', 0.03, 0.6, 0.01, 'blade'],
];
// Switches for the whole brush (they change every stroke drawn with it): [setting, label, value when on, hint]
const WING_SWITCHES = [
  ['body', 'Body', 2.5, 'Blades whose roots stop near each other are bridged, so a ring of blades closes into a body'],
  ['weld', 'Weld', 0.3, 'Pieces that touch are joined by a flat web in the crotch between them'],
  ['join', 'Smart joints', 1, 'Pieces settle into what they touch: a root begun just short of its host is run back into it, and armour laid along a blade lines up with it and overhangs its edge'],
  ['fins', 'Fins', 1, 'Hubs grow their own fins in the gaps between the blades'],
  ['soft', 'Soft', 1, 'Corners and points are rounded off, as in the printed references; off = knife-sharp'],
  ['detail', 'Detail', 1, 'Armour carries the slits that run with its edge; off = flat plates. Vents are always cut by hand.'],
  ['seam', 'Nicks', 1, 'The lances drawn next have a couple of nicks bitten out of one edge'],
  ['notch', 'Notch', 1, 'A machined step in each edge near the root'],
  ['straight', 'Straight', 0.1, 'Blades are drawn dead straight; off = they follow the hand'],
];
const wingP = () => { const b = wingBrush(); return b ? BR.paramsOf(BR.wingNode(b)) : null; };
function wingSet(vals) {
  const b = wingBrush(), n = b && BR.wingNode(b);
  if (!n) return;
  checkpoint(); Object.assign(n.params, vals); fontChanged(); nodeUI.refresh(); syncWing(); draw();
}
(function buildWingPanel() {
  const fill = (grid, list, pick) => {
    for (const [id, name, hint, svg] of list) {
      const b = document.createElement('button');
      b.dataset.el = id; b.title = hint;
      b.innerHTML = `<svg viewBox="0 0 32 32">${svg}</svg><span>${name}</span>`;
      b.onclick = () => pick(id);
      grid.append(b);
    }
  };
  fill($('#wingEls'), WING_ELS, id => { ui.wing = id; syncWing(); draw(); });
  fill($('#wingDesigns'), WING_DESIGNS, id => { ui.wing = 'wing'; wingSet({ wing: id }); });
  fill($('#wingPanels'), WING_PANELS, id => { ui.wing = 'panel'; wingSet({ panel: id }); });
  fill($('#wingLooks'), WING_LOOKS, id => wingSet(WING_LOOKS.find(x => x[0] === id)[4]));
  fill($('#wingTips'), WING_TIPS, id => wingSet({ tipStyle: id }));
  fill($('#wingEdges'), WING_EDGES, id => wingSet({ edge: id }));
  for (const [key, label, min, max, step, when] of WING_ROWS) {
    const row = document.createElement('label');
    row.className = 'row'; row.dataset.when = when; row.dataset.key = key;
    row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
    const inp = row.querySelector('input');
    inp.addEventListener('pointerdown', () => checkpoint());
    inp.addEventListener('input', () => { const n = BR.wingNode(wingBrush()); if (!n) return; n.params[key] = +inp.value; row.querySelector('output').textContent = inp.value; fontChanged(); nodeUI.refresh(); });
    $('#wingRows').append(row);
  }
  for (const [key, label, on, hint] of WING_SWITCHES) {
    const row = document.createElement('label');
    row.className = 'row check'; row.title = hint;
    row.innerHTML = `<input type="checkbox" data-key="${key}"><span>${label}</span>`;
    row.querySelector('input').addEventListener('change', e => wingSet({ [key]: e.target.checked ? on : 0 }));
    $('#wingChecks').append(row);
  }
  $('#wingMirror').addEventListener('change', e => { ui.mirror = e.target.checked; draw(); });
  $('#wingNeg').addEventListener('change', e => { ui.neg = e.target.checked; draw(); });
})();

// Open the panel while a wing blade brush is in hand, close it otherwise, and show the current choices.
// Wing blades are slender: picking the brush with a marker-sized tip in hand brings the size down once.
let wingOn = false;
function syncWing() {
  const on = !!wingBrush() && (tool === 'brush' || tool === 'line');
  if (on && !wingOn && ui.brushW > 0.7) { ui.brushW = 0.45; nodeUI.preview(); }
  wingOn = on;
  if (layout.wing.open) { layout.wing.open = false; applyPanels(); saveUI(); }   // its controls live on the brush strip now; the panel no longer opens by itself
  if (!on) return;
  const p = wingP(), piece = ui.wing === 'wing' ? 'wing' : ui.wing === 'panel' ? 'panel' : ['strut', 'joint'].includes(ui.wing) ? '' : 'blade';
  const mark = (sel, cur) => $$(sel + ' button').forEach(x => x.classList.toggle('on', x.dataset.el === cur));
  mark('#wingEls', ui.wing);
  $('#wingHint').textContent = (WING_ELS.find(x => x[0] === ui.wing) || WING_ELS[0])[2];
  $('#wingDesigns').hidden = ui.wing !== 'wing'; mark('#wingDesigns', p.wing);
  $('#wingPanels').hidden = ui.wing !== 'panel'; mark('#wingPanels', p.panel);
  mark('#wingTips', p.tipStyle); mark('#wingEdges', p.edge);
  const look = WING_LOOKS.find(l => Object.entries(l[4]).every(([k, v]) => p[k] === v));
  mark('#wingLooks', look ? look[0] : null);
  $$('#wingRows .row').forEach(r => {
    const w = r.dataset.when, key = r.dataset.key;
    r.hidden = w !== piece || (key === 'spread' && !['fan', 'crest'].includes(p.wing)) || (key === 'sweep' && !['comb', 'tier'].includes(p.wing)) || (key === 'falloff' && ['comb', 'tier'].includes(p.wing));
    const inp = r.querySelector('input');
    if (document.activeElement !== inp) inp.value = p[key];
    r.querySelector('output').textContent = +(+p[key]).toFixed(3);
  });
  $$('#wingChecks input').forEach(c => { c.checked = p[c.dataset.key] > 0; });
  $('#wingMirror').checked = ui.mirror;
  $('#wingNeg').checked = ui.neg;
}
function syncElements() { syncCircuit(); syncIron(); syncWing(); }

/* ----- brush status strip: what is in hand right now, always on screen with the brush and line tools ----- */
// Brush name (click to change), the stroke kind with the key that holds it (click to keep it on), and the size.

// [id, name, what it is for, icon]
// The Switcher (hold Tab) lists the two references: Loop and Bands. Loop has three modes on the Variant Switcher
// (Shift + Tab), the old Claws and Spines styles merged (user: "merge them, but keep both styles as toggleable ...
// claw, ribbed, mixed"). A stroke keeps its mode as st.sty ('claws' / 'spines' / 'mixed'), so old strokes draw as before.
const RIB_LOOP_MODES = [
  ['claws', 'Claw', 'Ribs across a holed spine, and the reference\'s own claws hanging off the outside of each bend: hooked, tapering, combed one way.',
    '<path d="M4 10 Q16 6 28 10" fill="none" stroke="currentColor" stroke-width="3"/><path d="M8 11 q1 9 -3 15 M14 10 q1 10 -2 16 M20 10 q2 9 -1 15 M26 11 q2 8 0 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
  ['spines', 'Ribbed', 'The reference\'s own ribbed spine, its pen lines laid along the stroke, with long clean arcs tapering to needle points.',
    '<path d="M4 10 Q16 6 28 10" fill="none" stroke="currentColor" stroke-width="3"/><path d="M7 11 L4 28 M12 10 L10 29 M17 10 L16 29 M22 10 L23 28 M27 11 L29 26" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'],
  ['mixed', 'Mixed', 'Both claws together: a reference claw on every rib and a sharp clean arc between each two.',
    '<path d="M4 10 Q16 6 28 10" fill="none" stroke="currentColor" stroke-width="3"/><path d="M8 11 q1 9 -3 15 M20 10 q2 9 -1 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M14 10 L13 29 M26 11 L28 27" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>'],
];
const ribIsLoop = sty => sty !== 'bands';
const RIB_STYLES = [
  ['loop', 'Loop', 'The loop reference: a ribbed body with claws. Shift + Tab for its modes: Claw, Ribbed, Mixed.',
    '<path d="M4 10 Q16 6 28 10" fill="none" stroke="currentColor" stroke-width="3"/><path d="M8 11 q1 9 -3 15 M14 10 q1 10 -2 16 M20 10 q2 9 -1 15 M26 11 q2 8 0 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
  ['bands', 'Bands', 'One lumpy band with slanted stripes, combed into streaks where it starts (the band reference).',
    '<path d="M5 28 L13 4 L27 6 L19 30 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 22 L16 10 M16 24 L20 12 M20 25 L23 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'],
];
// The Adjust sheet of a node brush: the sliders worth having at hand, by the node they belong to. A brush shows the
// rows of the nodes it is built from, so every brush (yours too) gets its own strip. [node type, setting, label]
const BAR_NODE_ROWS = [
  ['smooth', 'amount', 'Smoothing'],
  ['pencil', 'jag', 'Jaggedness'], ['pencil', 'flare', 'Flared ends'], ['pencil', 'slant', 'Slanted ends'], ['pencil', 'vary', 'Uneven width'], ['pencil', 'wobble', 'Unsteady sides'], ['pencil', 'points', 'Star points'],
  ['room', 'gap', 'Room between strokes'], ['melt', 'size', 'Web at joins'],
  ['swell', 'amount', 'Lumpiness'], ['branches', 'length', 'Drip length'], ['branches', 'spacing', 'Drip spacing'], ['droplets', 'chance', 'Stray drops'],
  ['contrast', 'thin', 'Thin strokes'], ['worn', 'rough', 'Rough edge'], ['worn', 'grit', 'Grit'],
  ['tip', 'length', 'Tip length'], ['sharp', 'slant', 'Knife-cut ends'],
  ['outline', 'line', 'Pen width'], ['outline', 'wobble', 'Pen wobble'], ['outline', 'windows', 'Windows'], ['outline', 'holes', 'Holes'],
  ['ribs', 'spacing', 'Rib spacing'], ['ribs', 'claws', 'Claw reach'], ['ribs', 'stripes', 'Stripes'], ['ribs', 'fray', 'Frayed start'],
  ['dots', 'spacing', 'Dot spacing'], ['dots', 'dot', 'Dot size'], ['dots', 'fade', 'Fade at the edge'], ['dots', 'angle', 'Screen angle'],
];
// "Pick one" settings shown as chips of their own. [node type, setting, title, { value: [label, icon] }]
const BAR_NODE_PICKS = [
  ['dots', 'shape', 'Dot shape', { round: ['Round', '<circle cx="16" cy="16" r="8" fill="currentColor" stroke="none"/>'], square: ['Square', '<rect x="8" y="8" width="16" height="16" fill="currentColor" stroke="none"/>'], diamond: ['Diamond', '<path d="M16 6l10 10-10 10L6 16z" fill="currentColor" stroke="none"/>'] }],
  ['dots', 'grid', 'Dot grid', { square: ['Square grid', '<g fill="currentColor" stroke="none"><circle cx="9" cy="9" r="3"/><circle cx="23" cy="9" r="3"/><circle cx="9" cy="23" r="3"/><circle cx="23" cy="23" r="3"/></g>'], hex: ['Hex grid', '<g fill="currentColor" stroke="none"><circle cx="9" cy="8" r="3"/><circle cx="23" cy="8" r="3"/><circle cx="16" cy="16" r="3"/><circle cx="9" cy="24" r="3"/><circle cx="23" cy="24" r="3"/></g>'] }],
];
const BAR_KINDS = [['', 'Blade', ''], ...Object.entries(HOLD_KEYS).map(([key, kind]) => [kind, KIND_NAMES[kind], key.toUpperCase()])];
const SIZE_MIN = 0.03, SIZE_MAX = 4;    // the slider is finer at the thin end, where most of the work happens
const sizeToT = w => Math.sqrt((clamp(w, SIZE_MIN, SIZE_MAX) - SIZE_MIN) / (SIZE_MAX - SIZE_MIN));
const tToSize = t => Math.round((SIZE_MIN + t * t * (SIZE_MAX - SIZE_MIN)) * 100) / 100;
let barState = '';

/* What the brush in hand offers, as data. The strip and its sheets are drawn from this and nothing else, so a new
   brush (or a new setting on an old one) is one more entry here:
     options + cur + pick   the "pick one" set shown on the strip itself
     parts                  everything else, each drawn by its type:
       { type: 'choice',   title, options, cur, pick }   pictures to pick from
       { type: 'sliders',  rows: [{ label, min, max, step, get, set, done }] }
       { type: 'switches', items: [{ label, hint, on, set, pin }] }   pin: also a button on the strip
     A part with `chip: 'Name'` shares the sheet of that name with the other parts that say the same.
     A choice without one gets a chip of its own that shows its current pick. */
let barPop = null, barArmed = false;
function barControls(mode) {
  const els = list => list.map(([id, label, hint, svg]) => ({ id, label, hint, svg }));
  const node = () => { const c = circuitBrush(); if (c) return BR.circuitNode(c); const i = ironBrush(); if (i) return BR.ironNode(i); const w = wingBrush(); return w ? BR.wingNode(w) : null; };
  const n = node(), p = n ? BR.paramsOf(n) : {};
  const setP = vals => { const x = node(); if (!x) return; checkpoint(); Object.assign(x.params, vals); fontChanged(); nodeUI.refresh(); syncElements(); draw(); };
  const sliderOn = (node, [k, label, min, max, step]) => ({
    label, min, max, step,
    get: () => { const x = node(); return x ? BR.paramsOf(x)[k] : min; },
    set: v => { const x = node(); if (!x) return; if (!barArmed) { checkpoint(); barArmed = true; } x.params[k] = v; cache.clear(); draw(); drawPreview(); scheduleSave(); },   // one undo step per drag
    done: () => { barArmed = false; fontChanged(); nodeUI.refresh(); syncElements(); },
  });
  const slider = row => sliderOn(node, row);
  const mirror = { label: 'Mirror', pin: true, on: ui.mirror, hint: 'Draw one side; the other side is drawn for you, mirrored across the middle of the glyph',
    set: v => { ui.mirror = v; syncElements(); draw(); } };
  if (mode === 'circuit') return {
    options: els(CIRCUIT_ELS), cur: ui.element, pick: id => { ui.element = id; syncCircuit(); draw(); },
    parts: [
      { type: 'sliders', chip: 'Adjust', rows: CIRCUIT_SLIDERS.map(slider) },
      { type: 'switches', chip: 'Switches', items: [{ label: 'Via where traces join', on: p.joints === 'via', set: v => setP({ joints: v ? 'via' : 'plain' }) }] },
    ],
  };
  if (mode === 'iron') return {
    options: els(IRON_ELS), cur: ui.iron, pick: id => { ui.iron = id; syncIron(); draw(); },
    parts: [
      ui.iron === 'fill' && { type: 'choice', title: 'Fill with', options: els(IRON_MOTIFS), cur: p.motif, pick: id => setP({ motif: id }) },
      ui.iron === 'gate' && { type: 'choice', title: 'Gate design', options: els(IRON_GATES), cur: p.gate, pick: id => setP({ gate: id }) },
      { type: 'switches', chip: 'Switches', items: [mirror,
        { label: 'Curl free scroll ends', on: p.ends === 'curl', set: v => setP({ ends: v ? 'curl' : 'taper' }) },
        { label: 'Cap free bar tops', on: p.tops !== 'none', set: v => setP({ tops: v ? 'husk' : 'none' }) },
        { label: 'Collars at joins', on: p.collars === 'on', set: v => setP({ collars: v ? 'on' : 'off' }) }] },
    ].filter(Boolean),
  };
  if (mode === 'wing') {
    // The strip shows one piece (the one in hand), two icon switches, and four icon chips. Everything else is reached
    // by holding a key and scrolling (see the wing switcher below) or from the piece menu. Every control carries a
    // `tip`: what the animated tooltip plays for it.
    const piece = ui.wing === 'wing' ? 'wing' : ui.wing === 'panel' ? 'panel' : ['strut', 'joint', 'vents'].includes(ui.wing) ? '' : 'blade';
    const look = WING_LOOKS.find(l => Object.entries(l[4]).every(([k, v]) => p[k] === v));
    const rows = WING_ROWS.filter(([k, , , , , when]) => when === piece && !(k === 'quills' && ['crest', 'pair'].includes(p.wing)) && !(k === 'spread' && !['fan', 'tier'].includes(p.wing))
      && !(k === 'sweep' && p.wing !== 'comb') && !(k === 'falloff' && !['fan', 'tier', 'stack'].includes(p.wing)));
    const elsT = (list, g) => list.map(([id, label, hint, svg]) => ({ id, label, hint, svg, tip: { g, id } }));
    const sub = ui.wing === 'wing' ? { type: 'choice', title: 'Wing layout', options: elsT(WING_DESIGNS, 'design'), cur: p.wing, pick: id => setP({ wing: id }) }
      : ui.wing === 'panel' ? { type: 'choice', title: 'Armour cut', options: elsT(WING_PANELS, 'cut'), cur: p.panel, pick: id => setP({ panel: id }) }
      : ui.wing === 'vents' ? { type: 'choice', title: 'Vent shape', options: elsT(WING_VENTS, 'vent'), cur: p.vent, pick: id => setP({ vent: id }) } : null;
    return {
      fold: true, options: elsT(WING_ELS, 'piece'), cur: ui.wing, pick: id => { ui.wing = id; syncWing(); draw(); },
      parts: [
        sub,
        { type: 'choice', chip: 'Style', icon: WING_ICONS.style, chipTip: { label: 'Style', hint: 'The look of what is drawn next: a ready-made look, or the blade end and edge on their own.', tip: { g: 'chip', id: 'style' } },
          title: 'Look', options: elsT(WING_LOOKS, 'look'), cur: look ? look[0] : null, pick: id => setP(WING_LOOKS.find(x => x[0] === id)[4]) },
        { type: 'choice', chip: 'Style', title: 'Blade end', options: elsT(WING_TIPS, 'tip'), cur: p.tipStyle, pick: id => setP({ tipStyle: id }) },
        { type: 'choice', chip: 'Style', title: 'Blade edge', options: elsT(WING_EDGES, 'edge'), cur: p.edge, pick: id => setP({ edge: id }) },
        rows.length && { type: 'sliders', chip: 'Adjust', icon: WING_ICONS.adjust, chipTip: { label: 'Adjust', hint: 'Fine settings for the piece in hand.', tip: { g: 'chip', id: 'adjust' } },
          rows: rows.map(r => ({ ...slider(r), hint: '', tip: { g: 'slider', id: r[0], min: r[2], max: r[3] } })) },
        { type: 'switches', chip: 'Switches', icon: WING_ICONS.switches, chipTip: { label: 'Switches', hint: 'What the brush does on its own: bridge roots into a body, grow fins, soften corners, and so on.', tip: { g: 'chip', id: 'switches' } }, items: [
          // Cut: the piece in hand is bitten out of the design instead of added
          { label: 'Cut', pin: true, svg: WING_ICONS.cut, on: ui.neg, hint: 'Take the piece in hand out of the design instead of adding it. Or just hold Alt while you draw.', tip: { g: 'pin', id: 'cut' }, set: v => { ui.neg = v; syncElements(); draw(); } },
          { ...mirror, svg: WING_ICONS.mirror, tip: { g: 'pin', id: 'mirror' } },
          ...WING_SWITCHES.map(([k, label, onVal, hint]) => ({ label, hint, on: p[k] > 0, tip: { g: 'switch', id: k, on: onVal }, set: v => setP({ [k]: v ? onVal : 0 }) }))] },
      ].filter(Boolean),
    };
  }
  if (mode === 'node') {
    // Any other node brush: what it shows comes from the nodes it is built from.
    const bid = brushId(), brush = () => font.brushes.find(x => x.id === bid), b = brush(), has = t => !!(b && b.nodes.some(x => x.type === t));
    const at = id => () => { const x = brush(); return x && x.nodes.find(q => q.id === id); };
    const rows = [], parts = [];
    for (const [type, key, label] of b ? BAR_NODE_ROWS : []) {
      if ((type === 'smooth' && has('flow')) || (type === 'outline' && has('ribs'))) continue;      // Cyber sigil: Precise does it. Ribcage: its pen is set with the style
      const nd = b.nodes.find(x => x.type === type), d = nd && BR.NODE_DEFS[type].params[key];
      if (d && !d.options) rows.push(sliderOn(at(nd.id), [key, label, d.min, d.max, d.step]));
    }
    for (const [type, key, title, opts] of b ? BAR_NODE_PICKS : []) {
      const nd = b.nodes.find(x => x.type === type);
      if (!nd) continue;
      parts.push({ type: 'choice', title, options: Object.entries(opts).map(([id, [label, svg]]) => ({ id, label, svg })), cur: BR.paramsOf(nd)[key],
        pick: id => { const x = at(nd.id)(); if (!x) return; checkpoint(); x.params[key] = id; fontChanged(); nodeUI.refresh(); draw(); } });
    }
    if (rows.length) parts.push({ type: 'sliders', chip: 'Adjust', rows });
    if (has('flow')) {
      const vars = SIGIL_VARIANTS[ui.sigilStyle];
      return {
        options: BAR_KINDS.map(([id, label, key]) => ({ id, label, key: key || 'B', demo: !!DEMOS[id],
          hint: key ? `Hold ${key} while drawing, or click to keep ${label.toLowerCase()} on` : 'The plain stroke of this brush' })),
        cur: ui.kind, pick: id => { ui.latch = id; ui.kind = id; draw(); },
        // the same choices as the Switcher (hold Tab) and the Variant Switcher (Shift + Tab)
        parts: [{ type: 'choice', title: 'Style', options: els(SIGIL_STYLE_LIST), cur: ui.sigilStyle, pick: id => { ui.sigilStyle = id; syncBar(); draw(); } },
          vars && { type: 'choice', title: 'Variation', options: els(vars), cur: ui.sigilVar[ui.sigilStyle], pick: id => { ui.sigilVar[ui.sigilStyle] = id; syncBar(); draw(); } },
          ui.sigilStyle === 'blade' && { type: 'switches', chip: 'Switches', items: [{ label: 'Precise', pin: true, on: !!ui.precise, svg: '<path d="M4 26 Q14 22 28 5 Q16 18 4 26 Z" fill="currentColor"/><circle cx="24" cy="24" r="4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M24 18 V30 M18 24 H30" stroke="currentColor" stroke-width="1.2"/>',
            hint: 'Keep each stroke exactly where you draw it (for tracing a picture). Also on Shift + Tab.', set: v => { ui.precise = !!v; syncBar(); draw(); } }] },
          BR.SIGIL_STYLES[ui.sigilStyle] && { type: 'sliders', chip: 'Growth', rows: [{ label: 'Growth', min: 0, max: 1, step: 0.05, get: () => ui.sigilGrow, set: v => { ui.sigilGrow = v; }, done: () => { syncBar(); } }] },
          ...parts].filter(Boolean),
      };
    }
    if (has('ribs')) return { options: els(RIB_STYLES), cur: ribIsLoop(ui.ribStyle) ? 'loop' : ui.ribStyle, pick: id => { ui.ribStyle = id === 'loop' ? ui.ribLoop : id; syncBar(); draw(); },
      parts: [ribIsLoop(ui.ribStyle) && { type: 'choice', title: 'Loop mode', options: els(RIB_LOOP_MODES), cur: ui.ribStyle, pick: id => { ui.ribStyle = ui.ribLoop = id; syncBar(); draw(); } }, ...parts].filter(Boolean) };
    return { options: [], cur: '', pick: () => {}, parts };
  }
  return { options: [], cur: '', pick: () => {}, parts: [] };
}

// Parts grouped into the chips that open them.
function barChips(parts) {
  const chips = [];
  for (const part of parts) {
    if (part.bare) continue;                             // only its pinned switches show, on the strip itself
    const name = part.chip || part.title;
    let c = chips.find(x => x.name === name);
    if (!c) chips.push(c = { name, own: !part.chip, parts: [] });
    c.parts.push(part);
  }
  for (const c of chips) {
    const first = c.parts[0], now = c.own && first.options.find(o => o.id === first.cur);
    c.label = now ? now.label : c.name;
    c.svg = now ? now.svg : '';
    c.count = c.own ? 0 : c.parts.filter(x => x.type === 'switches').flatMap(x => x.items).filter(x => x.on).length;
    c.icon = first.icon || '';                           // a chip that is a picture, not a word
    c.tip = first.chipTip || (now && now.tip ? now : null);
  }
  return chips;
}

const barPopEl = document.createElement('div');
barPopEl.className = 'bb-pop ui';
barPopEl.hidden = true;
document.body.append(barPopEl);

function fillBarPop(chip) {
  barPopEl.replaceChildren();
  for (const part of chip.parts) {
    if (part.title) { const h = document.createElement('div'); h.className = 'bp-head'; h.textContent = part.title; barPopEl.append(h); }
    if (part.type === 'choice') {
      const grid = document.createElement('div');
      grid.className = 'el-grid';
      for (const o of part.options) {
        const b = document.createElement('button');
        b.className = o.id === part.cur ? 'on' : '';
        b.title = o.hint || '';
        if (o.tip) { b.title = ''; wingTipOn(b, o); }
        b.innerHTML = `<svg viewBox="0 0 32 32">${o.svg || ''}</svg>`;
        const name = document.createElement('span');
        name.textContent = o.label;
        b.append(name);
        b.onclick = () => part.pick(o.id);
        grid.append(b);
      }
      barPopEl.append(grid);
    } else if (part.type === 'sliders') {
      for (const r of part.rows) {
        const row = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), out = document.createElement('output');
        row.className = 'row';
        if (r.tip) wingTipOn(row, r);
        name.textContent = r.label;
        Object.assign(input, { type: 'range', min: r.min, max: r.max, step: r.step });
        input.value = r.get();
        out.textContent = +(+r.get()).toFixed(3);
        input.addEventListener('input', () => { r.set(+input.value); out.textContent = +(+input.value).toFixed(3); });
        input.addEventListener('change', () => { r.done(); input.blur(); barState = ''; syncBar(); });
        row.append(name, input, out);
        barPopEl.append(row);
      }
    } else if (part.type === 'switches') {
      for (const it of part.items) {
        const row = document.createElement('label'), box = document.createElement('input'), name = document.createElement('span');
        row.className = 'row check';
        row.title = it.hint || '';
        if (it.tip) { row.title = ''; wingTipOn(row, it); }
        box.type = 'checkbox';
        box.checked = !!it.on;
        box.addEventListener('change', () => it.set(box.checked));
        name.textContent = it.label;
        row.append(box, name);
        barPopEl.append(row);
      }
    }
  }
}

// Keep the open sheet (if any) in step with the strip, sitting just above its chip.
function syncBarPop(chips) {
  const chip = chips.find(c => c.name === barPop);
  const anchor = chip && [...$$('#bbKinds .bb-chip')].find(b => b.dataset.chip === chip.name);
  if (!chip || !anchor) { barPop = null; barPopEl.hidden = true; return; }
  const dragging = !barPopEl.hidden && barPopEl.contains(document.activeElement) && document.activeElement.type === 'range';
  if (!dragging) fillBarPop(chip);              // a slider being dragged must not be rebuilt under the hand
  barPopEl.hidden = false;
  const r = anchor.getBoundingClientRect(), w = barPopEl.offsetWidth;
  barPopEl.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
  barPopEl.style.bottom = (innerHeight - r.top + 10) + 'px';
}
const closeBarPop = () => { if (barPop) { barPop = null; barState = ''; syncBar(); } };
document.addEventListener('pointerdown', e => { if (barPop && !barPopEl.contains(e.target) && !e.target.closest('.bb-chip')) closeBarPop(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeBarPop(); });

function syncBar() {
  const show = tool === 'brush' || tool === 'line', bid = brushId(), circ = circuitBrush(), iron = !circ && ironBrush(), wing = !circ && !iron && wingBrush();
  const name = tool === 'line' && !bid ? 'Straight line' : bid ? font.brushes.find(b => b.id === bid).name
    : (NIBS.find(n => n[0] === ui.nib) || NIBS[1])[1].split(' — ')[0];
  const mode = circ ? 'circuit' : iron ? 'iron' : wing ? 'wing' : bid && tool === 'brush' ? 'node' : '';
  const cur = mode === 'circuit' ? ui.element : mode === 'iron' ? ui.iron : mode === 'wing' ? ui.wing : ui.kind;
  const own = mode === 'node' ? [ui.ribStyle, ui.sigilStyle, ui.precise, JSON.stringify(ui.sigilVar), ui.sigilGrow, JSON.stringify(font.brushes.find(b => b.id === bid).nodes.map(n => [n.type, n.params]))].join('|') : '';
  const state = [show, name, mode, cur, ui.latch, ui.brushW, ui.mirror, ui.neg, JSON.stringify((circ ? BR.circuitNode(circ) : iron ? BR.ironNode(iron) : wing ? BR.wingNode(wing) : null)?.params || 0), own].join('|');
  if (state === barState) return;
  barState = state;
  try { nodeUI.thumbs(); } catch (e) { /* (the node editor is not built yet) */ }      // a style picked in the bar: the node cards follow its engine
  $('#brushBar').hidden = !show;
  if (!show) { barPop = null; barPopEl.hidden = true; return; }
  $('#bbName').textContent = name;
  // One row whatever a brush offers. Its pieces come from barControls(): the "pick one" options sit on the strip
  // (the one in hand shows its name, the rest fold into a "more" menu when the window is narrow), and every other
  // control lives in a chip that opens a small sheet above the strip.
  const kinds = $('#bbKinds');
  kinds.replaceChildren();
  hideDemo(); hideWingTip();
  const ctl = barControls(mode), options = ctl.options, chips = barChips(ctl.parts);
  const pins = ctl.parts.filter(x => x.type === 'switches').flatMap(x => x.items).filter(x => x.pin);
  $('#bbKindSep').hidden = kinds.hidden = !options.length && !chips.length;
  const buttons = options.map(o => {
    const b = document.createElement('button'), label = document.createElement('span');
    b.className = 'bb-opt' + (o.id === ctl.cur ? ' on' : '');
    if (o.svg) b.innerHTML = `<svg viewBox="0 0 32 32">${o.svg}</svg>`;
    else { const k = document.createElement('kbd'); k.textContent = o.key; b.append(k); }
    label.textContent = o.label;
    b.append(label);
    if (o.demo) { b.onmouseenter = () => showDemo(o.id, b); b.onmouseleave = hideDemo; } else b.title = o.label + (o.hint ? ' — ' + o.hint : '');
    if (o.tip) { b.title = ''; wingTipOn(b, o); }
    b.setAttribute('aria-label', o.label);
    b.onclick = () => ctl.pick(o.id);
    kinds.append(b);
    return b;
  });
  if (options.length && (pins.length || chips.length)) { const sep = document.createElement('span'); sep.className = 'sep'; kinds.append(sep); }
  for (const t of pins) {
    const b = document.createElement('button');
    b.className = 'bb-toggle' + (t.on ? ' on' : '');
    if (t.svg) { b.innerHTML = `<svg viewBox="0 0 32 32">${t.svg}</svg>`; b.classList.add('icon'); b.setAttribute('aria-label', t.label); } else b.textContent = t.label;
    b.title = t.hint || '';
    if (t.tip) { b.title = ''; wingTipOn(b, t); }
    b.onclick = () => t.set(!t.on);
    kinds.append(b);
  }
  for (const c of chips) {
    const b = document.createElement('button'), label = document.createElement('span');
    b.className = 'bb-chip' + (barPop === c.name ? ' on' : '');
    b.dataset.chip = c.name;
    b.title = c.own ? c.name : '';
    if (c.icon) { b.innerHTML = `<svg viewBox="0 0 32 32">${c.icon}</svg>`; b.classList.add('icon'); b.setAttribute('aria-label', c.name); }
    else { if (c.svg) b.innerHTML = `<svg viewBox="0 0 32 32">${c.svg}</svg>`; label.textContent = c.label; b.append(label); }
    if (c.tip) { b.title = ''; wingTipOn(b, c.tip); }
    if (c.count) { const n = document.createElement('i'); n.textContent = c.count; b.append(n); }
    b.insertAdjacentHTML('beforeend', '<svg class="caret" viewBox="0 0 8 8"><path d="M1 5.5l3-3 3 3"/></svg>');
    b.onclick = () => { barPop = barPop === c.name ? null : c.name; barState = ''; syncBar(); };
    kinds.append(b);
  }
  // fold options off the end (never the one in hand) until the strip fits the window
  const bar = $('#brushBar'), room = Math.min(innerWidth - 16, 900), folded = [];
  let more = null;
  for (let n = options.length - 1; n >= 0 && (ctl.fold || bar.scrollWidth + 2 > room) && options.length - folded.length > (ctl.fold ? 1 : 2); n--) {   // fold: only the one in hand stays
    if (options[n].id === ctl.cur) continue;
    if (!more) {
      more = document.createElement('button');
      more.className = 'bb-more';
      more.title = ctl.fold ? 'All pieces — or hold Tab and scroll' : 'More options';
      more.innerHTML = '<svg viewBox="0 0 16 16"><path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.2"/></svg>';
      more.onclick = () => {
        if (justClosed('barMore')) return;
        const r = more.getBoundingClientRect();
        openPop(folded.map(o => ({ label: o.label, kbd: o.svg ? '' : o.key, hint: o.hint, run: () => ctl.pick(o.id) })), r.left, r.top, true, 'barMore');
      };
      (buttons[options.length - 1]).after(more);
    }
    buttons[n].remove();
    folded.unshift(options[n]);
  }
  syncBarPop(chips);
  if (document.activeElement !== $('#bbSizeIn')) $('#bbSizeIn').value = sizeToT(ui.brushW);
  $('#bbSizeOut').textContent = ui.brushW.toFixed(2);
}

/* ----- how-to thumbnails: hover a stroke kind and watch it being drawn where the reference sigil uses it ----- */
// Each demo is a real stroke of the reference (centre line in the picture's pixels, 96 to a cell), drawn by the real brush.
// pts: [x, y, the reference's own half-width there]. `w` is the brush size that reproduces that stroke best (fitted, see _test/demofit.js).
const DEMOS = {
  '': { key: 'B', box: [150, 820, 500, 1260], w: 0.42, join: [true, false], text: 'Blade. Start where it is thick, pull out to the tip. Start on another blade to branch from it.',
    pts: [[447,858,24.7],[438,860,19.7],[425,863,14.1],[415,865,13.0],[405,870,12.0],[395,874,12.4],[382,877,13.1],[372,880,17.9],[359,889,22.2],[347,905,20.8],[324,931,17.2],[311,947,15.7],[296,967,14.3],[284,985,13.5],[275,999,13.0],[266,1013,12.4],[258,1027,11.9],[249,1044,11.5],[244,1056,11.9],[237,1070,10.8],[231,1081,9.9],[224,1098,8.8],[219,1108,8.4],[215,1119,7.6],[210,1132,7.0],[207,1143,6.4],[203,1154,5.8],[200,1164,5.2],[197,1177,4.7],[194,1188,4.0],[192,1199,3.8],[191,1208,3.4],[189,1220,2.5],[188,1230,2.2]] },
  thread: { key: 'X', box: [170, 840, 520, 1100], w: 0.03, join: [true, true], text: 'Thread. A thin strand strung from one blade to another.',
    pts: [[436,905,2.2],[431,907,1.1],[423,910,0.8],[417,912,0.8],[404,919,0.8],[400,921,0.8],[391,926,0.8],[383,930,0.8],[377,934,0.8],[374,937,0.8],[366,942,0.8],[361,946,0.8],[345,958,0.8],[333,969,0.6],[326,976,0.8],[296,1006,0.8],[286,1018,0.8],[274,1033,1.1],[261,1050,1.1],[259,1054,0.8]] },
  spindle: { key: 'D', box: [330, 370, 600, 800], w: 0.26, join: [false, false], text: 'Spindle. Pointed at both ends and fattest in the middle: one stroke, tip to tip.',
    pts: [[500,394,1.1],[491,410,2.1],[485,422,2.8],[481,433,3.2],[477,444,4.0],[473,455,4.5],[470,466,5.2],[468,475,5.8],[466,486,6.5],[465,496,7.5],[464,506,8.6],[463,516,9.2],[463,526,10.6],[463,536,11.8],[465,545,11.5],[467,555,11.9],[470,566,12.8],[472,576,13.9],[474,586,15.6],[473,598,15.8],[467,608,13.1],[451,627,11.9],[443,644,11.2],[440,654,9.7],[439,664,8.8],[438,674,8.6],[437,684,8.1],[437,694,7.4],[438,704,7.0],[439,714,6.0],[439,724,5.2],[441,735,4.5],[443,745,3.5],[446,755,2.8],[449,765,1.6],[452,775,0.6]] },
  body: { key: 'F', box: [520, 580, 780, 810], w: 0.29, join: [true, true], text: 'Body. Even width from end to end, for the trunk between two joints.',
    pts: [[725,636,7.5],[714,648,8.7],[702,659,10.2],[693,667,12.1],[684,672,13.3],[675,675,14.6],[665,678,17.6],[657,678,18.9],[649,678,16.8],[640,679,14.6],[633,680,14.4],[625,681,14.5],[616,681,15.2],[608,683,18.3],[601,687,22.1],[595,696,15.2],[592,707,14.2],[588,715,14.2],[582,725,14.6],[577,735,16.1],[575,743,16.3],[570,752,20.6]] },
  thorn: { key: 'Q', box: [290, 770, 470, 940], w: 0.4, join: [true, false], text: 'Thorn. A short spur: widest where it leaves the blade, tapering all the way.',
    pts: [[366,882,22.6],[365,878,20.0],[364,874,17.4],[364,870,15.1],[365,868,13.5],[365,864,11.3],[366,860,9.6],[367,855,8.1],[368,851,7.2],[370,847,6.0],[371,845,5.4],[375,837,4.0],[377,833,3.4],[384,824,1.9]] },
  carve: { key: 'O', box: [560, 505, 735, 675], w: 0.2, join: [false, false], fillFirst: 26, text: 'Carve. Draw through solid ink to cut a slit out of it.',
    pts: [[672,562,0],[660,573,0],[644,589,0],[630,603,0],[615,618,0]] },
};
let demoRaf = 0, demoImg = null, demoBrush = null;
function hideDemo() {
  cancelAnimationFrame(demoRaf); demoRaf = 0;
  const tip = $('#kindTip');
  if (tip) tip.hidden = true;
}
function showDemo(id, anchor) {
  const demo = DEMOS[id];
  let tip = $('#kindTip');
  if (!tip) {
    tip = document.createElement('div'); tip.id = 'kindTip'; tip.className = 'ui';
    tip.innerHTML = '<canvas width="360" height="400"></canvas><div class="kt-key"></div><p></p><p class="kt-note"><i></i> the reference&rsquo;s own stroke &nbsp; <b></b> what the brush draws &nbsp; grey: the rest of the reference</p>';
    document.body.append(tip);
  }
  if (!demoImg) { demoImg = new Image(); demoImg.src = 'assets/sigil-ref.png'; }
  if (!demoBrush) demoBrush = BR.defaultBrushes().find(b => b.id === 'cybersigil');
  tip.querySelector('p').textContent = demo.text;
  tip.querySelector('.kt-key').innerHTML = id ? `Hold <kbd>${demo.key}</kbd> and draw &nbsp;·&nbsp; tap <kbd>${demo.key}</kbd> to keep it on` : `Just draw &nbsp;·&nbsp; <kbd>B</kbd> brings you back here`;
  tip.hidden = false;
  const r = anchor.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
  tip.style.left = clamp(r.left + r.width / 2 - tw / 2, 8, innerWidth - tw - 8) + 'px';
  tip.style.top = Math.max(BAR_H + 8, r.top - th - 10) + 'px';
  const cvs = tip.querySelector('canvas'), g = cvs.getContext('2d'), CELL = 96;
  const [x0, y0, x1, y1] = demo.box, k = Math.min(cvs.width / (x1 - x0), cvs.height / (y1 - y0)), ox = (cvs.width - (x1 - x0) * k) / 2 - x0 * k, oy = (cvs.height - (y1 - y0) * k) / 2 - y0 * k;
  const len = [0];
  for (let i = 1; i < demo.pts.length; i++) len.push(len[i - 1] + Math.hypot(demo.pts[i][0] - demo.pts[i - 1][0], demo.pts[i][1] - demo.pts[i - 1][1]));
  const total = len[len.length - 1], t0 = performance.now();
  let context = null;
  const partial = f => {                 // the first share f of the line, in cells
    const out = [], stop = f * total;
    for (let i = 0; i < demo.pts.length; i++) {
      if (len[i] <= stop) { out.push(demo.pts[i][0] / CELL, demo.pts[i][1] / CELL); continue; }
      const a = demo.pts[i - 1], b = demo.pts[i], u = (stop - len[i - 1]) / (len[i] - len[i - 1]);
      out.push((a[0] + (b[0] - a[0]) * u) / CELL, (a[1] + (b[1] - a[1]) * u) / CELL);
      break;
    }
    return out;
  };
  const frame = now => {
    const t = ((now - t0) / 2800) % 1, f = clamp(t / 0.62, 0.02, 1);       // draw for 62% of the loop, then hold the result
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#fff'; g.fillRect(0, 0, cvs.width, cvs.height);
    if (!context && demoImg.complete && demoImg.naturalWidth) {
      // the rest of the reference, with this one stroke lifted out of it: the demo draws it back in
      context = document.createElement('canvas'); context.width = cvs.width; context.height = cvs.height;
      const q = context.getContext('2d');
      q.drawImage(demoImg, x0 / 2, y0 / 2, (x1 - x0) / 2, (y1 - y0) / 2, x0 * k + ox, y0 * k + oy, (x1 - x0) * k, (y1 - y0) * k);
      if (!demo.fillFirst) {
        q.setTransform(k, 0, 0, k, ox, oy); q.fillStyle = '#fff';
        for (let i = 1; i < demo.pts.length; i++) {
          const a = demo.pts[i - 1], b = demo.pts[i], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
          for (let j = 0; j <= steps; j++) { const u = j / steps; q.beginPath(); q.arc(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u + 2, 0, 7); q.fill(); }
        }
      }
    }
    if (context) { g.globalAlpha = demo.fillFirst ? 1 : 0.5; g.drawImage(context, 0, 0); g.globalAlpha = 1; }
    g.setTransform(k, 0, 0, k, ox, oy);
    if (demo.fillFirst) {                                                    // carve: the slit starts out filled in, then gets cut
      g.strokeStyle = '#000'; g.lineWidth = demo.fillFirst; g.lineCap = 'round'; g.beginPath();
      demo.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
    }
    if (!demo.fillFirst) {
      g.fillStyle = 'rgba(13,153,255,0.45)';
      for (let i = 1; i < demo.pts.length; i++) {
        const a = demo.pts[i - 1], b = demo.pts[i], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
        for (let j = 0; j <= steps; j++) { const u = j / steps; g.beginPath(); g.arc(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, Math.max(0.6, a[2] + (b[2] - a[2]) * u), 0, 7); g.fill(); }
      }
    }
    const pts = partial(f), done = f >= 1;
    if (pts.length >= 4) {
      const L = f * total / CELL, joined = [demo.join[0], demo.join[1] && done];
      const st = { w: demo.w, pts, s: 1, seed: 1, kind: id, thread: id === 'thread' ? 1 : 0, brush: demoBrush.id };
      const link = { join: joined, host: [joined[0] ? 0.5 : 0, joined[1] ? 0.5 : 0], frac: [0, 1], load: [joined[0] ? L : 0, joined[1] ? L : 0] };
      let contours = [];
      try { const q = partsOf(previewRun([st], [demoBrush], { budget: 3e5, links: [id === '' ? link : { join: link.join, host: link.host }] })); contours = q.ink.concat(q.cut); /* (a carve demo is all cut) */ } catch (err) { /* a demo must never break the app */ }
      g.setTransform(k * CELL, 0, 0, k * CELL, ox, oy);
      g.fillStyle = id === 'carve' ? '#fff' : '#000';
      g.fill(new Path2D(toD(contours)), 'nonzero');
    }
    g.setTransform(1, 0, 0, 1, 0, 0);                                       // the pointer
    const hx = pts[pts.length - 2] * CELL * k + ox, hy = pts[pts.length - 1] * CELL * k + oy;
    g.strokeStyle = '#0d99ff'; g.lineWidth = 3; g.beginPath(); g.arc(hx, hy, done ? 9 : 13, 0, Math.PI * 2); g.stroke();
    if (!done) { g.fillStyle = '#0d99ff'; g.beginPath(); g.arc(hx, hy, 4, 0, Math.PI * 2); g.fill(); }
    demoRaf = requestAnimationFrame(frame);
  };
  cancelAnimationFrame(demoRaf);
  demoRaf = requestAnimationFrame(frame);
}

$('#bbBrush').onclick = () => { if (!justClosed('bar')) openFlyout($('#toolbar [data-slot="draw"]'), $('#bbBrush'), 'bar'); };
$('#bbSizeIn').addEventListener('input', e => { ui.brushW = tToSize(+e.target.value); nodeUI.preview(); draw(); });
$('#bbSizeIn').addEventListener('change', e => e.target.blur());        // hand the keyboard back to the canvas

/* ----- brush locks: Edit > Preferences > Brush locks (locks.js) ----- */
// There is no lock control on the main screen: the switches live in the Preferences window (below), one row per lock key.
// Locks.onChange (a lock change from anywhere, the disk status, the warnings) repaints the open window, so nothing polls.
const LOCKABLE = k => /^[\w.|-]{1,80}$/.test(k);
const lockHas = k => !!font.locks && Object.prototype.hasOwnProperty.call(font.locks, k);
const lockKeysOf = b => b ? Locks.allKeys([b]).filter(LOCKABLE) : [];
function lockRepaint() {
  try { nodeUI.thumbs(); } catch (e) { /* (the node editor is not built yet) */ }      // node cards: pictured by the brush's engine, which a lock change / preload may have changed
  prefsRender();
  lockWarnCheck();
}
// A small in-app question: resolves true for `yes`, false for `no` or Esc. `focus`: which button has the keyboard ('yes' | 'no');
// `primary`: which one is drawn in the accent colour.
function askDialog({ text, yes, no, focus = 'no', primary = 'yes' }) {
  return new Promise(res => {
    const d = document.createElement('dialog');
    d.className = 'ask';
    d.innerHTML = '<form method="dialog"><p></p><div class="dlg-actions"><button value="no"></button><button value="yes"></button></div></form>';
    d.querySelector('p').textContent = text;
    const bn = d.querySelector('button[value=no]'), by = d.querySelector('button[value=yes]');
    bn.textContent = no; by.textContent = yes;
    (primary === 'no' ? bn : by).classList.add('primary');
    d.addEventListener('close', () => { const ok = d.returnValue === 'yes'; d.remove(); res(ok); });
    document.body.append(d);
    d.showModal();
    (focus === 'yes' ? by : bn).focus();
  });
}
let lockBusy = false;
// Click: all locked -> unlock them all after ONE confirm; otherwise lock whatever is live, to the code in use now (no confirm).
async function lockToggle(keys, name) {
  if (lockBusy) return false;
  lockBusy = true;
  try {
    keys = keys.filter(LOCKABLE);
    if (keys.length && keys.every(lockHas)) {
      const ok = await askDialog({ text: name + ' will switch to the latest brush code. It may look different. Continue?', yes: 'Use updated code', no: 'Keep locked', focus: 'no', primary: 'yes' });
      if (!ok) return false;
      checkpoint();
      for (const k of keys) Locks.unlock(k);
    } else {
      checkpoint();
      for (const k of keys) if (!lockHas(k)) Locks.lock(k);
    }
    lockChanged();
    return true;
  } finally { lockBusy = false; }
}
// Pictures drawn with the old locks (the catalogue thumbnails, the Switcher's samples) are made again.
function lockSamplesClear() {
  sigilSamples.clear(); ribSamples.clear();
  for (const t of brushThumbs.values()) t.sig = null;
}
function lockRefreshHud() {
  if (brushHud) { const body = $('#brushHud .bh-body'), top = body ? body.scrollTop : 0; catRender(); if (body) body.scrollTop = top; brushThumbWarm(brushHud.all); }
  if (wingHud) { wingHud._warmed = false; wingHudDraw(); }
}
function lockChanged() {
  lockSamplesClear();
  fontChanged();                          // every glyph drawn again with the new locks, and saved
  lockRepaint();
  lockRefreshHud();
}
Locks.onChange(lockRepaint);

/* ----- Preferences (Edit > Preferences…, Ctrl K): a modal window with a page list; one page so far, Brush locks ----- */
// A row per lock key of every brush (styled brushes, Cyber sigil and Ribcage, get one row per style under the brush's name), then
// a row for each key that is locked / unlocked / warned but belongs to no brush any more (a retired style a stroke still uses).
// The state reads Locked / Unlocked / Private copy (a fork) / Missing (the frozen code could not be loaded) / Update available.
function prefsGroups() {
  const groups = [], seen = new Set();
  const styleName = k => {
    const s = k.split('|')[1] || '';
    if (s === 'precise') return 'Blaydz · Precise';
    const hit = SIGIL_STYLE_LIST.find(x => x[0] === s) || RIB_LOOP_MODES.find(x => x[0] === s) || RIB_STYLES.find(x => x[0] === s);
    return hit ? hit[1] : s.charAt(0).toUpperCase() + s.slice(1);
  };
  for (const b of font.brushes) {
    const keys = lockKeysOf(b).filter(k => !seen.has(k));
    if (!keys.length) continue;
    keys.forEach(k => seen.add(k));
    const styled = keys.some(k => k.includes('|'));
    groups.push({ head: styled ? b.name : '', rows: keys.map(k => ({ key: k, label: styled ? styleName(k) : b.name })) });
  }
  const extra = [...new Set([...Object.keys(font.locks || {}), ...Locks.unlockedList(font), ...Locks.warnings])].filter(k => LOCKABLE(k) && !seen.has(k));
  if (extra.length) groups.push({ head: 'Other (no brush of this name now)', rows: extra.map(k => {
    const b = font.brushes.find(x => x.id === k.split('|')[0]);
    return { key: k, label: b && k.includes('|') ? b.name + ' · ' + styleName(k) : b ? b.name : k };
  }) });
  return groups;
}
function prefsState(k) {
  if (!lockHas(k)) return 'Unlocked';
  if (Locks.warnings.has(k)) return 'Missing';
  if (Locks.forked(k)) return 'Private copy';
  if (Locks.differs(k)) return 'Update available';
  return 'Locked';
}
const PREFS_TIPS = {
  'Locked': 'Draws with the brush code it was saved with.',
  'Unlocked': 'Draws with the latest brush code.',
  'Private copy': 'Locked to a private copy of the brush code (a fork).',
  'Missing': 'The locked code could not be loaded here, so this draws with the current code.',
  'Update available': 'Locked, and newer brush code is waiting. Switch it off and on to lock to the newer code.',
};
// The page scales to thousands of brushes: a search box, a filter (All / Unlocked / Private copy / Needs attention), styled
// brushes folded into one summary row each (open one to see its styles; a search or a filter opens them for you), bulk
// buttons that act on what is shown, and a list that only builds the rows on screen (every row is PF_ROW px tall).
const PF_ROW = 32, PF_EXTRA = 8;
const pf = { q: '', filter: 'all', open: new Set(), items: [], shown: [], total: 0, locked: 0 };
const PF_FILTERS = {
  all: () => true,
  unlocked: st => st === 'Unlocked',
  fork: st => st === 'Private copy',
  attention: st => st === 'Missing' || st === 'Update available',
};
// Every visible line, top to bottom: { kind: 'group', head, keys, shownKeys, n, m } or { kind: 'row', key, label, st, group }.
function prefsItems() {
  const q = pf.q.trim().toLowerCase(), want = PF_FILTERS[pf.filter] || PF_FILTERS.all, items = [], shown = [];
  let total = 0, locked = 0;
  for (const g of prefsGroups()) {
    const rows = g.rows.map(r => ({ ...r, st: prefsState(r.key) }));
    total += rows.length; locked += rows.filter(r => r.st !== 'Unlocked').length;
    const headHit = !!g.head && !!q && g.head.toLowerCase().includes(q);
    const hits = rows.filter(r => want(r.st) && (!q || headHit || r.label.toLowerCase().includes(q)));
    if (!hits.length) continue;
    shown.push(...hits.map(r => r.key));
    if (!g.head) { for (const r of hits) items.push({ kind: 'row', key: r.key, label: r.label, st: r.st, group: '' }); continue; }
    const n = rows.filter(r => r.st !== 'Unlocked').length;
    const open = pf.open.has(g.head) || !!q || pf.filter !== 'all';
    items.push({ kind: 'group', head: g.head, keys: rows.map(r => r.key), shownKeys: hits.map(r => r.key), n, m: rows.length, open,
      attention: rows.some(r => r.st === 'Missing' || r.st === 'Update available'), forks: rows.filter(r => r.st === 'Private copy').length });
    if (open) for (const r of hits) items.push({ kind: 'row', key: r.key, label: r.label, st: r.st, group: g.head });
  }
  Object.assign(pf, { items, shown, total, locked });
}
function prefsSwitch(on, label, mixed) {
  const sw = document.createElement('button');
  sw.className = 'lock-switch'; sw.type = 'button'; sw.setAttribute('role', 'switch');
  sw.setAttribute('aria-checked', mixed ? 'mixed' : on ? 'true' : 'false'); sw.setAttribute('aria-label', label + ' lock');
  return sw;
}
function prefsLine(it, i) {
  const row = document.createElement('div'), nm = document.createElement('span'), s = document.createElement('span');
  row.style.top = (i * PF_ROW) + 'px';
  if (it.kind === 'group') {
    const all = it.n === it.m, none = it.n === 0;
    row.className = 'lock-grow' + (it.open ? ' open' : ''); row.dataset.group = it.head;
    const caret = document.createElement('button');
    caret.type = 'button'; caret.className = 'lock-caret'; caret.setAttribute('aria-expanded', it.open ? 'true' : 'false'); caret.setAttribute('aria-label', (it.open ? 'Close ' : 'Open ') + it.head);
    caret.onclick = () => { if (pf.open.has(it.head)) pf.open.delete(it.head); else pf.open.add(it.head); prefsRender(); };
    nm.className = 'lock-name'; nm.textContent = it.head;
    nm.onclick = caret.onclick;
    s.className = 'lock-state'; s.textContent = it.n + ' of ' + it.m + ' locked' + (it.forks ? ' · ' + it.forks + ' private' : '') + (it.attention ? ' · ⚠' : '');
    const sw = prefsSwitch(all, it.head, !all && !none);
    sw.title = all ? 'Unlock every style of ' + it.head : 'Lock every style of ' + it.head;
    sw.onclick = () => lockToggle(it.keys, it.head);
    row.append(caret, nm, s, sw);
    return row;
  }
  const on = it.st !== 'Unlocked';
  row.className = 'lock-row' + (it.group ? ' child' : ''); row.dataset.key = it.key; row.dataset.state = it.st;
  if (it.group) row.dataset.group = it.group;
  nm.className = 'lock-name'; nm.textContent = it.label; nm.title = it.label;
  s.className = 'lock-state'; s.textContent = it.st; s.title = PREFS_TIPS[it.st];
  const sw = prefsSwitch(on, it.label);
  sw.title = PREFS_TIPS[it.st];
  sw.onclick = () => lockToggle([it.key], it.label);
  row.append(nm, s, sw);
  return row;
}
// Builds only the lines in (and a little around) the scrolled window.
function prefsPaint() {
  const box = $('#pfRows'), space = box.querySelector('.pf-space');
  space.style.height = (pf.items.length * PF_ROW) + 'px';
  const first = Math.max(0, Math.floor(box.scrollTop / PF_ROW) - PF_EXTRA);
  const last = Math.min(pf.items.length, Math.ceil((box.scrollTop + box.clientHeight) / PF_ROW) + PF_EXTRA);
  const was = document.activeElement && document.activeElement.closest && document.activeElement.closest('#pfRows [data-key], #pfRows [data-group]');
  const wasSel = was && (was.dataset.key ? '[data-key="' + CSS.escape(was.dataset.key) + '"]' : '.lock-grow[data-group="' + CSS.escape(was.dataset.group) + '"]');
  const wasBtn = was && document.activeElement.classList.contains('lock-caret') ? '.lock-caret' : '.lock-switch';
  space.replaceChildren(...pf.items.slice(first, last).map((it, j) => prefsLine(it, first + j)));
  if (wasSel) space.querySelector(wasSel + ' ' + wasBtn)?.focus({ preventScroll: true });
}
function prefsRender() {
  const d = $('#prefsDlg');
  if (!d || !d.open) return;
  prefsItems();
  prefsPaint();
  const unl = pf.shown.filter(k => !lockHas(k)).length, lk = pf.shown.length - unl;
  $('#pfLockAll').disabled = !unl;
  $('#pfUnlockShown').disabled = !lk;
  $('#pfCount').textContent = (pf.shown.length === pf.total ? pf.total + ' brushes and styles' : 'Showing ' + pf.shown.length + ' of ' + pf.total) + ' · ' + pf.locked + ' locked';
  $('#pfDisk').textContent = 'Disk: ' + Locks.diskStatus;
  $('#pfRows').classList.toggle('empty', !pf.items.length);
}
function prefsLockAll() {
  const todo = pf.shown.filter(k => !lockHas(k));
  if (!todo.length) return;
  checkpoint();
  for (const k of todo) Locks.lock(k);
  lockChanged();
}
async function prefsUnlockShown() {
  const todo = pf.shown.filter(k => LOCKABLE(k) && lockHas(k));
  if (!todo.length || lockBusy) return;
  lockBusy = true;
  try {
    const one = todo.length === 1;
    const ok = await askDialog({ text: 'Unlock ' + todo.length + (one ? ' brush' : ' brushes and styles') + '? ' + (one ? 'It' : 'They') + ' will switch to the latest brush code and may look different.', yes: 'Unlock ' + todo.length, no: 'Keep locked', focus: 'no', primary: 'yes' });
    if (!ok) return;
    checkpoint();
    for (const k of todo) Locks.unlock(k);
    lockChanged();
  } finally { lockBusy = false; }
}
function openPrefs(page = 'locks') {
  const d = $('#prefsDlg');
  closePop();
  $$('#prefsDlg .pf-nav button').forEach(b => b.classList.toggle('on', b.dataset.page === page));
  $$('#prefsDlg .pf-page').forEach(p => { p.hidden = p.dataset.page !== page; });
  if (!d.open) d.showModal();
  prefsRender();
}
$('#pfRows').addEventListener('scroll', () => { if (pf.items.length) prefsPaint(); }, { passive: true });
$('#pfSearch').addEventListener('input', e => { pf.q = e.target.value; $('#pfRows').scrollTop = 0; prefsRender(); });
$$('#pfFilter button').forEach(b => { b.onclick = () => { pf.filter = b.dataset.filter; $$('#pfFilter button').forEach(x => x.classList.toggle('on', x === b)); $('#pfRows').scrollTop = 0; prefsRender(); }; });
$('#pfUnlockShown').onclick = prefsUnlockShown;
$('#pfLockAll').onclick = prefsLockAll;
$('#pfClose').onclick = () => $('#prefsDlg').close();
$('#prefsDlg').addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  const s = $('#pfSearch');
  if (document.activeElement === s && s.value) { s.value = ''; pf.q = ''; prefsRender(); return; }      // (Esc in a filled search box clears it first)
  $('#prefsDlg').close();
});
$('#prefsDlg').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });      // (a click on the dimmed backdrop)

// The first time a lock key is warned (its frozen code is missing, so it draws with the current code): one toast a session.
let lockWarnShown = false;
function lockWarnCheck() {
  if (lockWarnShown || !Locks.warnings.size) return;
  lockWarnShown = true;
  toast('Some locked brushes are drawing with the current code. See Edit › Preferences › Brush locks.', 7000);
}

/* ----- brush node editor (nodes-ui.js) ----- */

const nodeUI = TGNodeUI({
  BR, openPop, toast, toD, checkpoint,
  brushes: () => font.brushes,
  current: () => brushId(),
  select: id => { ui.nib = id ? 'brush:' + id : 'ink'; syncElements(); },
  thickness: () => ui.brushW,
  // the editor's live sample: drawn like a letter (drawGlyph, by the engine the brush's lock key resolves to)
  // the engine that draws this brush in the style now selected (its lock key -> Locks -> frozen / fork / live); the node cards' thumbnails use it
  engineOf: b => {
    if (!b) return Locks.live();
    const has = t => Array.isArray(b.nodes) && b.nodes.some(n => n && n.type === t);
    const key = Locks.keyOf({ brush: b.id, sty: has('flow') ? sigilSty() : has('ribs') ? ui.ribStyle : '', pc: has('flow') && preciseOn() ? 1 : 0 }, [b], ui.ribStyle);
    const l = key && font.locks && Object.prototype.hasOwnProperty.call(font.locks, key) ? font.locks[key] : null;
    return (l && Locks.engineFor(l.engine, l.data)) || Locks.live();
  },
  sampleInk: (strokes, id) => { const b = font.brushes.find(x => x.id === id); return b ? previewInk(strokes, [b]) : []; },
  changed: () => { cache.clear(); draw(); drawPreview(); scheduleSave(); },   // live, while a slider moves
  commit: () => fontChanged(),                                                // settled: refresh every glyph tile
  save: scheduleSave,
});
// Processor: temporary nodes stacked on the brush in hand, for this workspace only (see processor.js).
const processor = TGProcessor({
  BR, toast, checkpoint,
  brushes: () => font.brushes,
  current: () => brushId(),
  changed: () => { cache.clear(); draw(); drawPreview(); nodeUI.preview(); },   // live, while a slider moves; nothing to save
  commit: () => { fontChanged(); nodeUI.refresh(); },
});
procSync = processor.sync;

/* ---------------- boot ---------------- */

/* ---------------- lettering mode ---------------- */
// One hand-drawn word instead of a font. Each letter of font.piece is drawn on like a glyph (it has strokes and
// paths of its own, in its own local coordinates) and carries its own placement, so it can be moved, scaled and
// turned without touching the drawing. While this mode is on, G() is the letter being drawn on and gpos() gives
// positions inside that letter, which is what lets every drawing tool above work here unchanged.
// Materials (material.js) are rendered from the finished ink of the whole piece.

const lettering = () => font.mode === 'lettering';
const piece = () => font.piece;
let active = null;                      // the letter the drawing tools act on
let selL = null;                        // the letter selected with the Move tool
let letterClip = null;                  // a copied drawing
const lcache = new WeakMap();           // letter -> { cs, p, bb }
const letterG = () => active || newGlyph(0);
const guideSpec = fam => TRACE_FONTS[fam] || TRACE_FONTS.sans;
const meas = document.createElement('canvas').getContext('2d');
const capPxOf = new Map();
function capPx(fam) {                   // cap height of the guide font at 200 px
  if (!capPxOf.has(fam)) { meas.font = guideSpec(fam).replace('{s}', 200); capPxOf.set(fam, meas.measureText('H').actualBoundingBoxAscent || 143); }
  return capPxOf.get(fam);
}
function guideWidth(ch, fam) {
  const u = font.metrics.cap / capPx(fam);
  meas.font = guideSpec(fam).replace('{s}', 200);
  return clamp(Math.round(meas.measureText(ch).width * u * 100) / 100, 0.5, 60);
}
function prepLetter(L) { if (!L.cells) L.cells = new Set(); L.adv = L.w; LT.setPivot(L, font.metrics.cap); return L; }
function layoutPiece() {
  const p = piece();
  p.letters.forEach(prepLetter);
  LT.layout(p, guideWidth('n', p.family));
}
function lpath(L) {
  let e = lcache.get(L);
  if (!e) {
    if (!L.cells) prepLetter(L);        // a letter straight from a file
    const cs = buildContours(L);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of cs) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) {
      if (s[i] < x0) x0 = s[i]; if (s[i] > x1) x1 = s[i];
      if (s[i + 1] < y0) y0 = s[i + 1]; if (s[i + 1] > y1) y1 = s[i + 1];
    }
    e = { cs, p: new Path2D(toD(cs)), bb: x0 <= x1 ? [x0, y0, x1, y1] : null };
    lcache.set(L, e);
  }
  return e;
}
// the letter's box in its own coordinates: the guide, grown to hold the ink
function letterBox(L) {
  const bb = lpath(L).bb, cap = font.metrics.cap;
  return bb ? [Math.min(0, bb[0]), Math.min(-cap, bb[1]), Math.max(L.w, bb[2]), Math.max(0, bb[3])] : [0, -cap, L.w, 0];
}
const boxCorners = L => { const b = letterBox(L); return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(c => LT.toPiece(L, c[0], c[1])); };
const piecePos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z }; };
const toScreen = q => [view.x + q[0] * view.z, view.y + q[1] * view.z];
const meanScale = L => (L ? Math.sqrt(Math.abs(L.sx * L.sy)) : 1);

// Which letter is at this point of the piece: ink first, then the guide box, then (loose) the nearest box.
function pickLetter(x, y, loose) {
  const ls = piece().letters;
  for (let i = ls.length - 1; i >= 0; i--) {
    const q = LT.toLocal(ls[i], x, y);
    if (meas.isPointInPath(lpath(ls[i]).p, q[0], q[1], 'nonzero')) return ls[i];
  }
  let best = null, bestD = loose ? 3 : 0;
  const order = selL ? [selL, ...ls.filter(l => l !== selL)] : ls;
  for (const L of order) {
    const q = LT.toLocal(L, x, y), b = letterBox(L);
    const dx = Math.max(b[0] - q[0], 0, q[0] - b[2]) * Math.abs(L.sx), dy = Math.max(b[1] - q[1], 0, q[1] - b[3]) * Math.abs(L.sy), d = Math.hypot(dx, dy);
    if (d === 0) return L;
    if (d < bestD) { bestD = d; best = L; }
  }
  return best;
}

/* ----- material image: rendered when the ink settles, never while a stroke is being drawn ----- */
let matImg = null, matKey = '', matTimer = 0, matLow = false;
function pieceBounds() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const L of piece().letters) {
    const bb = lpath(L).bb;
    if (!bb) continue;
    for (const c of [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]]]) {
      const q = LT.toPiece(L, c[0], c[1]);
      if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0];
      if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1];
    }
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}
// All ink of the piece, shaded with its material, on a canvas of its own. null when nothing is drawn.
function renderPiece(ppu, pad, maxPx) {
  const b = pieceBounds();
  if (!b) return null;
  const wu = b[2] - b[0] + 2 * pad, hu = b[3] - b[1] + 2 * pad;
  ppu = Math.min(ppu, Math.sqrt(maxPx / (wu * hu)), 16000 / Math.max(wu, hu));
  const w = Math.max(1, Math.ceil(wu * ppu)), h = Math.max(1, Math.ceil(hu * ppu));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  for (const L of piece().letters) {
    g.setTransform(ppu, 0, 0, ppu, -(b[0] - pad) * ppu, -(b[1] - pad) * ppu);
    g.transform(...LT.matrix(L));
    g.fill(lpath(L).p, 'nonzero');
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const src = g.getImageData(0, 0, w, h).data, alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3];
  g.putImageData(new ImageData(TGMaterial.shade(alpha, w, h, ppu, piece().material), w, h), 0, 0);
  return { canvas: c, x0: b[0] - pad, y0: b[1] - pad, ppu };
}
function scheduleMaterial(delay = 40) {
  clearTimeout(matTimer);
  if (!lettering() || piece().material.type === 'none') return;
  matTimer = setTimeout(() => {
    if (drag) return scheduleMaterial(120);
    const want = Math.min(view.z * dpr, 90) * (matLow ? 0.5 : 1);
    matImg = renderPiece(want, 1.2, 5e6);                 // (1.2: room for the Pencil halo, which reaches up to TGMaterial.PENCIL_REACH)
    matKey = Math.round(view.z) + '|' + matLow;
    draw();
  }, delay);
}
const shadowOf = (g, ppu) => {          // a soft contact shadow, thrown away from the light
  const m = piece().material;
  if (!m.shadow) return;
  g.shadowColor = 'rgba(0,0,0,0.32)'; g.shadowBlur = 0.35 * ppu;
  g.shadowOffsetX = -Math.cos(m.light) * 0.22 * ppu; g.shadowOffsetY = -Math.sin(m.light) * 0.22 * ppu;
};

function pieceChanged(L) {              // ink, placement or material changed
  if (L) lcache.delete(L); else for (const l of piece().letters) lcache.delete(l);
  matImg = null;
  scheduleMaterial();
  draw();
  scheduleSave();
}

/* ----- drawing the piece ----- */
function drawGuide(g, L) {
  const fam = piece().family, u = font.metrics.cap / capPx(fam);
  g.save();
  g.scale(u, u);
  g.font = guideSpec(fam).replace('{s}', 200);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = 'rgba(13,153,255,0.16)';
  g.fillText(L.ch, 0, 0);
  g.restore();
}
function drawPiece(g, opts) {
  for (const L of piece().letters) {
    g.save();
    g.transform(...LT.matrix(L));
    if (opts.guides) drawGuide(g, L);
    if (opts.ink) { g.fillStyle = opts.ink; g.fill(lpath(L).p, 'nonzero'); }
    g.restore();
  }
}
// the gaps that can be kerned: between neighbours that still follow the line
function kernGaps() {
  const ls = piece().letters, out = [];
  for (let i = 0; i + 1 < ls.length; i++) {
    const a = ls[i], b = ls[i + 1];
    if (a.placed || b.placed || a.rot || b.rot) continue;
    out.push({ L: a, x: (a.x + a.w + b.x) / 2 });
  }
  return out;
}
function selHandles(L) {
  const c = boxCorners(L).map(toScreen), mid = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
  const cx = (c[0][0] + c[2][0]) / 2, cy = (c[0][1] + c[2][1]) / 2, d = Math.hypot(mid[0] - cx, mid[1] - cy) || 1;
  return { c, mid, rot: [mid[0] + (mid[0] - cx) / d * 22, mid[1] + (mid[1] - cy) / d * 22] };
}

function drawLettering() {
  const p = piece(), m = font.metrics, z = view.z, mat = p.material;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#f4f4f2';
  ctx.fillRect(0, 0, cw, chh);
  ctx.lineWidth = 1;
  for (const [row, col] of [[m.cap, 'rgba(13,153,255,0.22)'], [0, 'rgba(242,72,34,0.4)']]) {
    const y = Math.round(view.y - row * z) + 0.5;
    ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke();
  }
  if (!p.letters.length) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.font = '13px Inter, "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Type a word in the field above, then draw over the letters', cw / 2, view.y - m.cap * z / 2);
    ctx.textAlign = 'left';
  }
  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(z, z);
  const shaded = mat.type !== 'none' && matImg && !(drag && drag.k !== 'pan');
  drawPiece(ctx, { guides: p.showGuides, ink: shaded ? null : '#111' });
  if (shaded) {
    ctx.save();
    shadowOf(ctx, z * dpr);
    ctx.drawImage(matImg.canvas, matImg.x0, matImg.y0, matImg.canvas.width / matImg.ppu, matImg.canvas.height / matImg.ppu);
    ctx.restore();
    if (matKey !== Math.round(z) + '|' + matLow) scheduleMaterial(250);            // zoomed: sharpen when it settles
  }
  if (drag?.k === 'line' && active) {
    const tmp = [];
    strokeContours({ w: ui.brushW, pts: [drag.a.x, drag.a.y, drag.b.x, drag.b.y] }, tmp);
    ctx.transform(...LT.matrix(active));
    ctx.fillStyle = 'rgba(13,153,255,0.7)';
    ctx.fill(new Path2D(toD(tmp)));
  }
  ctx.restore();

  if (active) {                                          // onion skin of the wing blade stroke in hand, in the letter being drawn on
    ctx.save();
    ctx.translate(view.x, view.y); ctx.scale(z, z); ctx.transform(...LT.matrix(active));
    paintWingGhost(z);
    ctx.restore();
  }

  // the vector and thickness overlays draw in glyph space: carry them into the letter's placement
  if (active && (tool === 'pen' || tool === 'node' || tool === 'width')) {
    ctx.save();
    ctx.translate(view.x, view.y); ctx.scale(z, z); ctx.transform(...LT.matrix(active)); ctx.scale(1 / z, 1 / z); ctx.translate(-view.x, -view.y);
    if (tool === 'width') drawStrokeLines(active); else drawVectorOverlay(active);
    ctx.restore();
  }

  ctx.strokeStyle = '#0d99ff'; ctx.fillStyle = '#fff'; ctx.lineWidth = 1;
  if (tool === 'move') {
    for (const k of kernGaps()) {                                                   // kerning handles
      const x = Math.round(view.x + k.x * z) + 0.5, on = drag?.k === 'kern' && drag.L === k.L;
      ctx.strokeStyle = on ? '#0d99ff' : 'rgba(13,153,255,0.45)';
      ctx.beginPath(); ctx.moveTo(x, view.y - m.cap * z - 6); ctx.lineTo(x, view.y + 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 4, view.y + 10); ctx.lineTo(x, view.y + 6); ctx.lineTo(x + 4, view.y + 10); ctx.stroke();
    }
    ctx.strokeStyle = '#0d99ff';
    if (selL && p.letters.includes(selL)) {
      const h = selHandles(selL);
      ctx.beginPath(); h.c.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(h.mid[0], h.mid[1]); ctx.lineTo(h.rot[0], h.rot[1]); ctx.stroke();
      for (const q of h.c) { ctx.fillRect(q[0] - 3.5, q[1] - 3.5, 7, 7); ctx.strokeRect(q[0] - 3.5, q[1] - 3.5, 7, 7); }
      ctx.beginPath(); ctx.arc(h.rot[0], h.rot[1], 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  } else if (active && p.letters.includes(active) && ['brush', 'line', 'pen', 'node', 'width', 'eraser'].includes(tool)) {
    const c = boxCorners(active).map(toScreen);                                     // which letter the ink is going to
    ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(13,153,255,0.5)';
    ctx.beginPath(); c.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (hover && ['brush', 'line', 'eraser'].includes(tool)) {                        // brush ring
    const L = drag ? active : pickLetter(hover.px, hover.py, true);
    const rad = Math.max((tool === 'eraser' ? 0.5 : ui.brushW / 2) * z * meanScale(L), 2);
    ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(hover.sx, hover.sy, rad, 0, Math.PI * 2); ctx.stroke();
    if (drag && drag.k === 'size') { ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#0d99ff'; ctx.fillText(ui.brushW.toFixed(2), hover.sx + rad + 8, hover.sy + 4); }
  }
  syncBar();
}

function fitLettering() {
  const m = font.metrics, ls = piece().letters;
  let x0 = 0, y0 = -m.ascent, x1 = 24, y1 = m.descent;
  if (ls.length) {
    x0 = Infinity; x1 = -Infinity;
    for (const L of ls) for (const q of boxCorners(L)) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  }
  const ins = insets(), aw = cw - ins.l - ins.r, ah = chh - ins.t - ins.b - 40;
  view.z = clamp(Math.min((aw - 120) / (x1 - x0), (ah - 80) / (y1 - y0)), 3, 70);
  view.user = false;
  view.x = Math.round(ins.l + (aw - (x1 - x0) * view.z) / 2 - x0 * view.z);
  view.y = Math.round(ins.t + 40 + (ah - (y1 - y0) * view.z) / 2 - y0 * view.z);
  syncZoom();
}

/* ----- pointer: choosing the letter, and the Move tool ----- */
const near = (a, b, d) => Math.hypot(a[0] - b[0], a[1] - b[1]) < d;
// Runs before the normal pointerdown. true: carry on with the tool as usual (on the active letter).
function letteringDown(e) {
  if (e.button === 1 || spaceDown || tool === 'hand' || e.button !== 0) return true;
  if (e.altKey && (tool === 'brush' || tool === 'line')) return true;
  const P = piecePos(e), r = cv.getBoundingClientRect(), S = [e.clientX - r.left, e.clientY - r.top];
  if (tool !== 'move') {
    if (!(penPath && active)) active = pickLetter(P.x, P.y, true);          // an outline in progress keeps its letter
    if (!active) { toast(piece().letters.length ? 'Start the stroke on a letter' : 'Type a word first'); return false; }
    selL = active;
    return true;
  }
  if (selL && piece().letters.includes(selL)) {
    const h = selHandles(selL), piv = LT.toPiece(selL, selL.px, selL.py);
    if (near(S, h.rot, 9)) { drag = { lt: 1, k: 'lrot', L: selL, piv, a0: Math.atan2(P.y - piv[1], P.x - piv[0]) - selL.rot }; return false; }
    const i = h.c.findIndex(q => near(S, q, 8));
    if (i >= 0) {
      const b = letterBox(selL), cx = [b[0], b[2], b[2], b[0]][i] - selL.px, cy = [b[1], b[1], b[3], b[3]][i] - selL.py;
      drag = { lt: 1, k: 'lscale', L: selL, piv, cx: cx || 0.01, cy: cy || 0.01, sx0: selL.sx, sy0: selL.sy };
      return false;
    }
  }
  const m = font.metrics, gap = kernGaps().find(k => Math.abs(P.x - k.x) < 6 / view.z && P.y > -m.cap - 1 && P.y < 1 && !pickInk(P));
  if (gap) { drag = { lt: 1, k: 'kern', L: gap.L, x0: P.x, k0: gap.L.kern }; draw(); return false; }
  selL = active = pickLetter(P.x, P.y, false);
  if (selL) drag = { lt: 1, k: 'lmove', L: selL, ox: P.x - selL.x, oy: P.y - selL.y, sx: e.clientX, sy: e.clientY };
  draw();
  return false;
}
const pickInk = P => piece().letters.some(L => { const q = LT.toLocal(L, P.x, P.y); return meas.isPointInPath(lpath(L).p, q[0], q[1], 'nonzero'); });

function letteringDrag(e) {
  const d = drag, L = d.L, P = piecePos(e);
  if (!d.began) {
    if (d.k === 'lmove' && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) return;   // a click, not a drag
    checkpoint(); d.began = true;
  }
  if (d.k === 'lmove') {
    L.x = Math.round((P.x - d.ox) * 100) / 100; L.y = Math.round((P.y - d.oy) * 100) / 100; L.placed = true;
  } else if (d.k === 'kern') {
    L.kern = clamp(Math.round((d.k0 + P.x - d.x0) * 20) / 20, -40, 40);
    layoutPiece();
  } else if (d.k === 'lrot') {
    let a = Math.atan2(P.y - d.piv[1], P.x - d.piv[0]) - d.a0;
    if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
    L.rot = a; L.placed = true;
  } else if (d.k === 'lscale') {
    const c = Math.cos(-L.rot), s = Math.sin(-L.rot), dx = P.x - d.piv[0], dy = P.y - d.piv[1];
    const ux = dx * c - dy * s, uy = dx * s + dy * c;                                 // the pointer, with the letter's turn taken out
    if (e.shiftKey) { L.sx = LT.clampScale(ux / d.cx); L.sy = LT.clampScale(uy / d.cy); }
    else { const f = Math.hypot(ux, uy) / Math.hypot(d.cx * d.sx0, d.cy * d.sy0); L.sx = LT.clampScale(d.sx0 * f); L.sy = LT.clampScale(d.sy0 * f); }
    L.placed = true;
  }
  matImg = null;
  draw();
}
function letteringUp(d) { if (d.began) { scheduleMaterial(); scheduleSave(); } draw(); }

/* ----- keys and menus ----- */
function clearLetter(L) { checkpoint(); L.strokes = []; L.paths = []; pieceChanged(L); }
const cloneInk = L => JSON.parse(JSON.stringify({ strokes: L.strokes, paths: L.paths }));
function copyDrawing(from, to) { const c = from.strokes ? cloneInk(from) : JSON.parse(JSON.stringify(from)); to.strokes = c.strokes; to.paths = c.paths; lcache.delete(to); }
// true: the key is dealt with here
function letteringKey(e, k) {
  const mod = e.ctrlKey || e.metaKey, L = selL && piece().letters.includes(selL) ? selL : null;
  if (k === 'tab') { e.preventDefault(); return true; }
  if (mod && k === 'c') { e.preventDefault(); if (L) { letterClip = cloneInk(L); toast('Drawing copied'); } return true; }
  if (mod && k === 'v') { e.preventDefault(); if (L && letterClip) { checkpoint(); copyDrawing(letterClip, L); pieceChanged(L); } return true; }
  if (mod) return false;
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  if (arrows[k]) {
    e.preventDefault();
    if (!L) return true;
    checkpoint();
    if (e.altKey) { if (arrows[k][0]) { L.kern = clamp(L.kern + arrows[k][0] * 0.25, -40, 40); layoutPiece(); } }
    else { const s = e.shiftKey ? 1 : 0.25; L.x += arrows[k][0] * s; L.y += arrows[k][1] * s; L.placed = true; }
    pieceChanged();
    return true;
  }
  if (e.altKey) return false;
  if (k === 'delete' || k === 'backspace') {
    if (tool === 'node' || tool === 'pen') return false;
    if (L && (L.strokes.length || L.paths.length)) clearLetter(L);
    return true;
  }
  if (k === 'm') { togglePanel('material'); return true; }
  if (['c', 'r', 'g', 's', 't', ',', '.'].includes(k)) return true;                  // font-mode keys with no meaning here
  if ((k === '[' || k === ']') && !['brush', 'line', 'width'].includes(tool)) return true;
  return false;
}
function letterMenu(e) {
  const P = piecePos(e), L = pickLetter(P.x, P.y, false);
  if (!L) return;
  selL = active = L; draw();
  const ink = L.strokes.length || L.paths.length, twins = piece().letters.filter(o => o !== L && o.ch === L.ch);
  const act = fn => () => { checkpoint(); fn(); pieceChanged(); };
  openPop([
    { label: 'Copy drawing', kbd: 'Ctrl C', disabled: !ink, run: () => { letterClip = cloneInk(L); } },
    { label: 'Paste drawing', kbd: 'Ctrl V', disabled: !letterClip, run: act(() => copyDrawing(letterClip, L)) },
    twins.length && { label: `Copy this drawing to every ${L.ch}`, disabled: !ink, run: act(() => twins.forEach(t => copyDrawing(L, t))) },
    'sep',
    { label: 'Flip horizontal', run: act(() => { L.sx = -L.sx; L.placed = true; }) },
    { label: 'Flip vertical', run: act(() => { L.sy = -L.sy; L.placed = true; }) },
    { label: 'Reset placement', disabled: !L.placed && !L.rot && L.sx === 1 && L.sy === 1, run: act(() => { L.placed = false; L.rot = 0; L.sx = L.sy = 1; layoutPiece(); }) },
    'sep',
    { label: 'Clear drawing', kbd: 'Del', disabled: !ink, run: () => clearLetter(L) },
  ].filter(Boolean), e.clientX, e.clientY);
}

/* ----- the word field ----- */
function syncWord() {
  const p = piece();
  if (document.activeElement !== $('#wordIn')) $('#wordIn').value = p.text;
  $('#wordSpacing').value = p.spacing;
  $('#wordFamily').value = p.family;
  $('#wordGuides').checked = p.showGuides;
}
$('#wordIn').addEventListener('input', e => {
  finishPen();                                                                       // an open outline must not outlive its letter
  const p = piece(), before = serialize(), keepText = p.text, ia = p.letters.indexOf(active), is = p.letters.indexOf(selL);
  const lost = LT.retext(p, e.target.value, ch => guideWidth(ch, p.family));
  if (lost.length && !confirm(`Remove the drawing on “${lost.map(l => l.ch).join('”, “')}”?`)) {
    const f = deserialize(before);
    f.mode = font.mode; f._active = ia; f._sel = is;
    font = f; sel = null; penPath = null;
    pieceLoaded(); e.target.value = keepText; draw();
    return;
  }
  hist.push(before); if (hist.length > 80) hist.shift(); fut.length = 0;
  if (!p.letters.includes(active)) active = null;
  if (!p.letters.includes(selL)) selL = null;
  layoutPiece();
  if (!view.user) fitLettering();
  pieceChanged();
});
$('#wordIn').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
// one undo step for a whole slider gesture, however it is made (mouse, keys)
const gesture = el => { if (!el._g) { el._g = true; checkpoint(); } };
const gestureEnd = el => { el._g = false; el.blur(); };                               // hand the keyboard back to the canvas
$('#wordSpacing').addEventListener('input', e => { gesture(e.target); piece().spacing = +e.target.value; layoutPiece(); pieceChanged(); });
$('#wordSpacing').addEventListener('change', e => gestureEnd(e.target));
$('#wordFamily').addEventListener('change', e => {
  const p = piece(); checkpoint();
  p.family = e.target.value;
  for (const L of p.letters) L.w = guideWidth(L.ch, p.family);
  layoutPiece(); pieceChanged();
});
$('#wordGuides').addEventListener('change', e => { piece().showGuides = e.target.checked; draw(); scheduleSave(); });

/* ----- material panel ----- */
const MAT_FMT = { depth: v => Math.round(v * 100) + '%', rough: v => Math.round(v * 100) + '%', metal: v => Math.round(v * 100) + '%', light: v => Math.round(((-v * 180 / Math.PI) % 360 + 360) % 360) + '°', haloW: v => v.toFixed(2), line: v => Math.round(v * 100) + '%', grain: v => Math.round(v * 100) + '%' };
function syncMaterial() {
  const m = piece().material;
  $$('#matSeg button').forEach(b => b.classList.toggle('on', b.dataset.mat === m.type));
  $$('[data-mat-k]').forEach(el => {
    const k = el.dataset.matK;
    if (el.type === 'checkbox') el.checked = !!m[k];
    else if (el.type === 'color') el.value = m[k];
    else { el.value = m[k]; el.nextElementSibling.textContent = MAT_FMT[k](+m[k]); }
    el.closest('.row').classList.toggle('dim', m.type === 'none');
  });
  $$('[data-mat-for]').forEach(r => { r.hidden = (r.dataset.matFor === 'pencil') !== (m.type === 'pencil'); });      // each material shows its own settings
  $('#matBtn').classList.toggle('on', layout.material.open);
}
$$('#matSeg button').forEach(b => b.onclick = () => {
  checkpoint();
  const m = piece().material;
  m.type = b.dataset.mat;
  if (TGMaterial.PRESETS[m.type]) Object.assign(m, TGMaterial.PRESETS[m.type]);      // a material button is a starting point
  syncMaterial(); pieceChanged();
});
$$('[data-mat-k]').forEach(el => {
  const k = el.dataset.matK;
  el.addEventListener('input', () => {
    gesture(el);
    const m = piece().material;
    m[k] = el.type === 'checkbox' ? el.checked : el.type === 'color' ? el.value : +el.value;
    matLow = el.type === 'range';                                                    // quick and coarse while the slider moves
    syncMaterial();
    if (k === 'shadow') draw(); else scheduleMaterial(0);
    scheduleSave();
  });
  el.addEventListener('change', () => { matLow = false; scheduleMaterial(0); if (el.type !== 'color') gestureEnd(el); else el._g = false; });
});
$('#matBtn').onclick = () => { togglePanel('material'); syncMaterial(); };

/* ----- PNG export ----- */
function exportPNG(scale) {
  const want = 30 * scale, r = renderPiece(want, 1.1, 16e6);
  if (!r) return toast('Draw something before exporting');
  const out = document.createElement('canvas'); out.width = r.canvas.width; out.height = r.canvas.height;
  const g = out.getContext('2d');
  shadowOf(g, r.ppu);
  g.drawImage(r.canvas, 0, 0);
  const got = r.ppu / 30;
  out.toBlob(blob => {
    download(blob, fileBase() + '.png', 'image/png');
    toast(got < scale - 0.01 ? `Exported at ${got.toFixed(1)}× to stay within size limits` : `Exported ${out.width} × ${out.height} px to ${fileBase()}.png`);
  }, 'image/png');
}
function exportMenu(anchor) {
  const r = anchor.getBoundingClientRect();
  openPop([1, 2, 4].map(s => ({ label: `PNG at ${s}×`, run: () => exportPNG(s) })), r.left, r.bottom + 6, false, 'export');
}

/* ----- switching modes, loading ----- */
// Undo and loading rebuild the piece: find the same letters again by position in the word.
function keepState(f) {
  const ls = piece().letters;
  f.mode = font.mode;
  const same = f.piece.text === piece().text;                                        // the word changed: positions no longer mean the same letters
  f._active = same ? ls.indexOf(active) : -1; f._sel = same ? ls.indexOf(selL) : -1;
  return f;
}
function pieceLoaded() {
  const p = piece();
  for (const L of p.letters) { for (const pt of L.paths) pt.closed = true; L.paths = L.paths.filter(pt => pt.nodes.length >= 2); }
  layoutPiece();
  active = p.letters[font._active] || null; selL = p.letters[font._sel] || null;
  delete font._active; delete font._sel;
  matImg = null;
  syncMode();
}
function syncMode() {
  const on = lettering();
  document.body.classList.toggle('lettering', on);
  if (on) { for (const id of ['glyphs', 'style', 'preview']) layout[id].open = false; peek = false; }
  else layout.material.open = false;
  applyPanels();
  if (on && ['pencil', 'rect', 'fill'].includes(tool)) setTool('brush');             // the pixel grid belongs to the font
  $$('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === font.mode));
  $('#wordChip').hidden = !on;
  $('#exportBtn').textContent = on ? 'Export PNG' : 'Export';
  syncWord(); syncMaterial();
  if (on) scheduleMaterial();
}
function setMode(mode) {
  if (font.mode === mode) return;
  finishPen();
  font.mode = mode;
  sel = null;
  if (lettering()) layoutPiece();
  syncMode();
  setTool(tool);
  relayout();
  scheduleSave();
  if (lettering() && !piece().text) $('#wordIn').focus();
}
$$('#modeSeg button').forEach(b => b.onclick = () => setMode(b.dataset.mode));

function pieceOut() {                  // what is saved: no run-time fields
  const p = font.piece;
  return { text: p.text, family: p.family, spacing: p.spacing, showGuides: p.showGuides, material: p.material,
    letters: p.letters.map(L => ({ ch: L.ch, x: L.x, y: L.y, rot: L.rot, sx: L.sx, sy: L.sy, kern: L.kern, w: L.w, placed: L.placed, strokes: L.strokes, paths: L.paths })) };
}

(function boot() {
  let restored = false;
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (saved) { font = deserialize(saved); restored = true; }
  } catch (e) { /* start fresh */ }
  applyPanels();
  resizeCanvas();
  setTool('pen');
  afterLoad();
  try {
    if (!localStorage.getItem('typegen.hint.v3')) {
      localStorage.setItem('typegen.hint.v3', '1');
      toast('P pen · B brush · hold a tool for more · Menu → Import a font to start from a real one · ? for everything', 10000);
    }
  } catch (e) { /* ignore */ }
})();

/* ----- wing blade: icons, animated tooltips, hold-a-key switcher ----- */


// --- animated tooltip: every wing control shows what it does, drawn by the brush itself on a loop ---
// A tip is { g: group, id }. wingScene turns it, at time t (0..1 through one loop), into strokes to draw:
// { add: [strokes], cut: [strokes], axis: draw the mirror line, tag: a word in the corner, over: brush settings for this scene }.
const WT = { W: 10, H: 5.6 };            // the scene's size in cells
function wingScene(tip, t) {
  const b = wingBrush(), base = b ? BR.paramsOf(BR.wingNode(b)) : {};
  const calm = { fins: 0, feathers: 0, weld: 0, body: 0, mirror: 0 };
  const grow = f => { const u = clamp(f, 0, 1); return u * u * (3 - 2 * u); };
  const g = grow(t / 0.55), A = [1.1, 4.0], B = [9.0, 1.6], mix = (a, c, f) => [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f];
  const S = (kind, a, c, w, f = 1) => { const e = mix(a, c, Math.max(f, 0.04)); const st = { w, pts: [a[0], a[1], e[0], e[1]], s: 1, seed: 7 }; if (kind) st.kind = kind; return st; };
  const blade = (f = 1) => S('', A, B, 0.95, f), fat = (f = 1) => S('', [0.9, 3.4], [9.3, 2.2], 1.9, f);
  const two = t < 0.5 ? 0 : 1, tagOf = on => (on ? 'on' : 'off');
  switch (tip.g) {
    case 'piece': {
      if (tip.id === 'auto') return { over: calm, add: [blade(grow(t / 0.4)), ...(t > 0.45 ? [S('shard', [4.6, 2.75], [5.6, 0.7], 0.8, grow((t - 0.45) / 0.3))] : [])] };
      if (tip.id === 'vents') return { over: calm, add: [fat()], cut: [S('vents', [3.0, 3.05], [6.4, 2.6], 1.0, g)] };
      if (tip.id === 'wing') return { over: { ...calm }, add: [S('wing', [1.0, 1.2], [9.2, 0.9], 0.5, g)] };
      if (tip.id === 'panel') return { over: calm, add: [S('panel', [0.9, 3.0], [9.2, 2.2], 1.2, g)] };
      if (tip.id === 'joint') return { over: calm, add: [S('joint', [5, 2.8], [6.6, 2.4], 0.6, g)] };
      if (tip.id === 'strut') return { over: calm, add: [S('strut', [1.6, 4.2], [8.4, 1.4], 0.8, g)] };
      if (tip.id === 'shard') return { over: calm, add: [S('shard', [3.2, 4.6], [6.4, 0.9], 2.2, g)] };
      return { over: calm, add: [S(tip.id, A, B, 0.95, g)] };
    }
    case 'design': return { over: { ...calm, wing: tip.id }, add: [S('wing', tip.id === 'crest' ? [5.0, 2.9] : tip.id === 'pair' ? [3.0, 1.2] : [1.0, 1.2], tip.id === 'crest' ? [9.4, 1.7] : tip.id === 'pair' ? [8.6, 5.2] : [9.2, 0.9], tip.id === 'crest' ? 0.6 : 0.45, g)] };
    case 'cut': return { over: { ...calm, panel: tip.id }, add: [S('panel', [0.9, 3.0], [9.2, 2.2], 1.2, g)] };
    case 'vent': return { over: { ...calm, vent: tip.id }, add: [fat()], cut: [S('vents', [3.0, 3.05], [6.6, 2.55], 1.0, g)] };
    case 'look': return { over: { ...calm, ...WING_LOOKS.find(x => x[0] === tip.id)[4], fins: 0 }, add: [blade(g)] };
    case 'tip': return { over: { ...calm, tipStyle: tip.id }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.6, g)] };
    case 'edge': return { over: { ...calm, edge: tip.id }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.6, g)] };
    case 'pin':
      if (tip.id === 'mirror') return { over: calm, axis: true, add: [S('', [4.4, 1.0], [0.8, 4.8], 0.8, g), { ...S('', [5.6, 1.0], [9.2, 4.8], 0.8, g), fl: 1 }] };
      return { over: calm, add: [fat()], cut: [S('spike', [2.6, 3.0], [8.0, 2.35], 0.3, g)] };
    case 'switch': {
      const on = two ? tip.on : 0, tag = tagOf(two);
      if (tip.id === 'body') return { tag, over: { ...calm, body: on }, add: [S('', [4.2, 2.2], [0.8, 0.8], 0.9), S('', [5.8, 2.2], [9.2, 0.8], 0.9), S('', [4.3, 3.4], [1.0, 5.0], 0.9), S('', [5.7, 3.4], [9.0, 5.0], 0.9)] };
      if (tip.id === 'weld') return { tag, over: { ...calm, weld: on ? 0.6 : 0 }, add: [S('', [1.0, 4.4], [9.0, 1.2], 0.8), S('', [3.2, 3.4], [8.6, 4.6], 0.7)] };
      if (tip.id === 'fins') return { tag, over: { ...calm, fins: on }, add: [S('', [3.4, 3.6], [9.2, 1.4], 0.8)] };
      if (tip.id === 'join') return { tag, over: { ...calm, join: on }, add: [S('', [0.8, 3.6], [9.4, 2.6], 0.7), S('shard', [4.6, 3.1], [6.2, 0.6], 1.9)] };
      if (tip.id === 'soft') return { tag, over: { ...calm, soft: on, panel: 'vane' }, add: [S('panel', [0.9, 3.2], [9.2, 2.0], 1.4)] };
      if (tip.id === 'detail') return { tag, over: { ...calm, detail: on, panel: 'vane' }, add: [S('panel', [0.9, 3.2], [9.2, 2.0], 1.4)] };
      if (tip.id === 'seam') return { tag, over: { ...calm, seam: on }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.6)] };
      if (tip.id === 'notch') return { tag, over: { ...calm, notch: on }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.6)] };
      if (tip.id === 'straight') return { tag, over: { ...calm, straight: on }, add: [{ w: 0.9, s: 1, seed: 7, pts: [1.0, 4.4, 2.6, 2.6, 4.6, 1.7, 6.8, 1.9, 9.0, 3.2] }] };
      return { tag, over: calm, add: [blade()] };
    }
    case 'slider': {
      const tri = 1 - Math.abs(2 * t - 1), v = tip.min + (tip.max - tip.min) * tri, r = ['quills', 'feathers'].includes(tip.id) ? Math.round(v) : v;
      const tag = String(+r.toFixed(2));
      if (['quills', 'spread', 'sweep', 'falloff'].includes(tip.id)) return { tag, over: { ...calm, [tip.id]: r }, add: [S('wing', [1.0, 1.2], [9.2, 0.9], 0.5)] };
      if (tip.id === 'panelW') return { tag, over: { ...calm, panelW: r }, add: [S('panel', [0.9, 3.0], [9.2, 2.4], 0.6)] };
      if (tip.id === 'size') return { tag, over: { ...calm, fins: 1, size: r }, add: [S('', [3.6, 3.4], [9.2, 1.6], 0.7)] };
      return { tag, over: { ...calm, [tip.id]: r }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.4)] };
    }
    case 'thumb':                                        // the brush's picture in the hold-B picker
      return { over: { ...calm, fins: 1, body: 2.5, tipStyle: 'cut', edge: 'clean', feathers: 0, panel: 'vane' },
        add: [S('', [4.6, 3.0], [0.5, 0.7], 0.75), S('', [4.7, 3.1], [0.7, 5.2], 0.7), S('', [5.4, 3.0], [9.6, 0.6], 0.75), S('', [5.3, 3.2], [9.4, 5.1], 0.7), S('panel', [5.2, 3.6], [8.6, 4.6], 0.42)], cut: [] };
    case 'chip': {
      if (tip.id === 'style') { const L = WING_LOOKS[Math.min(WING_LOOKS.length - 1, Math.floor(t * WING_LOOKS.length))]; return { tag: L[1], over: { ...calm, ...L[4], fins: 0 }, add: [blade()] }; }
      if (tip.id === 'adjust') { const tri = 1 - Math.abs(2 * t - 1); return { over: { ...calm, belly: 1 + 3 * tri }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.4)] }; }
      return { tag: tagOf(two), over: { ...calm, fins: two }, add: [S('', [3.4, 3.6], [9.2, 1.4], 0.8)] };
    }
  }
  return { over: calm, add: [blade(g)] };
}
// Draw one frame of a scene into a canvas, with the real brush.
function wingScenePaint(cvs, tip, t, brush) {
  const b = brush || wingBrush();
  if (!b) return;
  const sc = wingScene(tip, t), node = BR.wingNode(b), bb = { ...b, nodes: b.nodes.map(n => (n === node ? { ...n, params: { ...n.params, ...sc.over } } : n)) };
  const p = BR.paramsOf(BR.wingNode(bb)), g = cvs.getContext('2d'), k = cvs.width / WT.W;
  const prep = st => { const o = { ...st, brush: b.id }; const sty = BR.wingStyleOf(p, o.kind || ''); if (sty) o.sty = sty; return o; };
  let add = (sc.add || []).map(prep).flatMap(st => { const m = st.kind === 'wing' ? BR.wingMulti(p, st, st.pts) : null; return m ? m.map((q, i) => { const o = { ...st, pts: q.pts.flat(), seed: st.seed + i, w: st.w * (q.wk || 1) }; if (q.kind) o.kind = q.kind; else delete o.kind; return o; }) : [st]; });
  add.forEach(st => { if (st.kind === 'wing') delete st.kind; });
  const trace = (path, cs) => { for (const c of cs) { c.forEach((q, i) => (i ? path.lineTo(q[1], q[2]) : path.moveTo(q[1], q[2]))); path.closePath(); } };
  const ink = new Path2D(), cut = new Path2D();
  const cuts = (sc.cut || []).map(prep).map(st => ({ ...st, neg: 1 })), parts = partsOf(previewRun(add.concat(cuts), [bb]));      // (a Cut bites out of everything)
  trace(ink, parts.ink); trace(cut, parts.cut);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cvs.width, cvs.height);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#111'; g.fill(ink, 'nonzero');
  g.globalCompositeOperation = 'destination-out'; g.fill(cut, 'nonzero'); g.globalCompositeOperation = 'source-over';
  if (sc.axis) { g.strokeStyle = 'rgba(13,153,255,0.8)'; g.lineWidth = 1.5 / k; g.setLineDash([0.15, 0.15]); g.beginPath(); g.moveTo(WT.W / 2, 0.2); g.lineTo(WT.W / 2, WT.H - 0.2); g.stroke(); g.setLineDash([]); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (sc.tag) { g.font = '600 20px Inter, system-ui, sans-serif'; g.fillStyle = '#0d99ff'; g.textAlign = 'right'; g.fillText(sc.tag, cvs.width - 12, 26); g.textAlign = 'left'; }
}
var wingTipRaf = 0;                    // var: hideWingTip runs from the strip's first draw, before this line is reached
function hideWingTip() {
  clearTimeout(wingTipWait); wingTipWait = 0;
  cancelAnimationFrame(wingTipRaf); wingTipRaf = 0;
  const el = $('#wingTip');
  if (el && !el.hidden) { el.hidden = true; wingTipSeen = performance.now(); }
}
function wingPlay(cvs, tip, key) {                      // loop a scene in a canvas until `key()` stops being true
  const t0 = performance.now(), span = ['slider', 'chip'].includes(tip.g) ? 2600 : tip.g === 'switch' ? 1800 : 2100;
  const frame = now => {
    if (!key()) return 0;
    try { wingScenePaint(cvs, tip, ((now - t0) % span) / span); } catch (err) { /* a tooltip must never break the app */ }
    return requestAnimationFrame(frame);
  };
  return requestAnimationFrame(frame);
}
// When a tooltip may appear, and where:
//   - only after the pointer has rested on a control for a moment (0.55 s); once one has been shown, the next control
//     answers at once, so reading along a row is quick, and after a pause it is slow to start again;
//   - never while a mouse button is down, while the switcher is open, or on the strip while a sheet is open above it
//     (that is exactly where the tip would have to go);
//   - any press, scroll or key takes it away;
//   - it never lies over the sheet or the strip: beside the sheet for the sheet's own controls, above the strip otherwise.
function showWingTip(anchor, o) {
  if (!wingBrush() || wingHud || !anchor.isConnected || !anchor.matches(':hover')) return;
  const inSheet = barPopEl.contains(anchor);
  if (!inSheet && !barPopEl.hidden) return;
  let el = $('#wingTip');
  if (!el) {
    el = document.createElement('div'); el.id = 'wingTip'; el.className = 'ui';
    el.innerHTML = '<canvas width="400" height="224"></canvas><div class="wt-name"></div><p></p>';
    document.body.append(el);
  }
  el.querySelector('.wt-name').textContent = o.label || '';
  el.querySelector('p').textContent = o.hint || '';
  el.querySelector('p').hidden = !o.hint;
  el.hidden = false;
  const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  if (inSheet) {
    const sr = barPopEl.getBoundingClientRect(), right = sr.right + 10 + w <= innerWidth - 8;
    el.style.left = (right ? sr.right + 10 : Math.max(8, sr.left - 10 - w)) + 'px';
    el.style.top = clamp(r.top + r.height / 2 - h / 2, BAR_H + 8, innerHeight - h - 8) + 'px';
  } else {
    el.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
    el.style.top = Math.max(BAR_H + 8, $('#brushBar').getBoundingClientRect().top - h - 10) + 'px';
  }
  cancelAnimationFrame(wingTipRaf);
  const cvs = el.querySelector('canvas'), stamp = {};
  el._stamp = stamp;
  const t0 = performance.now(), span = ['slider', 'chip'].includes(o.tip.g) ? 2600 : o.tip.g === 'switch' ? 1800 : 2100;
  const loop = now => { if (el.hidden || el._stamp !== stamp) return; try { wingScenePaint(cvs, o.tip, ((now - t0) % span) / span); } catch (err) { /* never break the app */ } wingTipRaf = requestAnimationFrame(loop); };
  wingTipRaf = requestAnimationFrame(loop);
}
var wingTipWait = 0, wingTipSeen = -1e9;
function wingTipOn(el, o) {
  el.addEventListener('mouseenter', e => {
    clearTimeout(wingTipWait);
    if (e.buttons) return;
    wingTipWait = setTimeout(() => showWingTip(el, o), performance.now() - wingTipSeen < 450 ? 60 : 550);
  });
  el.addEventListener('mouseleave', hideWingTip);
}
for (const ev of ['pointerdown', 'wheel', 'keydown']) addEventListener(ev, () => { hideWingTip(); wingTipSeen = -1e9; }, true);

// --- Ribcage: hold Tab for its styles (same card as the wing switcher) ---
const ribSamples = new Map();
function ribPreview(cvs, sty) {
  const g = cvs.getContext('2d'), W = cvs.width, H = cvs.height, key = ui.nib + '|' + sty;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  let out = ribSamples.get(key);
  if (!out) {
    const b = font.brushes.find(x => x.id === ui.nib.slice(6));
    if (!b) return;
    const pts = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push(1 + t * 10, 3.2 - Math.sin(t * Math.PI) * 1.6 + t * 0.4); }
    try {
      out = previewInk([{ w: 1.6, pts, s: 1, brush: b.id, seed: 7, sty }], [b], { budget: 3e5 });
    } catch (err) { out = []; }
    ribSamples.set(key, out);
  }
  const k = Math.min(W / 12, H / 6.4);
  g.save(); g.translate(0, H * 0.06); g.scale(k, k);
  const path = new Path2D();
  for (const c of out) { for (const q of c) { if (q[0] === 'M') path.moveTo(q[1], q[2]); else if (q[0] === 'L') path.lineTo(q[1], q[2]); else if (q[0] === 'Q') path.quadraticCurveTo(q[1], q[2], q[3], q[4]); else if (q[0] === 'C') path.bezierCurveTo(q[1], q[2], q[3], q[4], q[5], q[6]); } path.closePath(); }
  g.fillStyle = '#111'; g.fill(path, 'nonzero');
  g.restore();
}
// --- Cyber sigil: the Switcher (hold Tab: styles) and the Variant Switcher (hold Shift + Tab: variations of that style) ---
const SIGIL_STYLE_LIST = [
  ['blade', 'Blaydz', 'The original Cyber sigil blade: thick where you start, running out to a point. Its tips run out like the blades of its reference. Switch Precise on (Shift + Tab, or the strip) to keep each stroke exactly where you draw it.',
    '<path d="M4 26 Q14 22 28 5 Q16 18 4 26 Z" fill="currentColor"/>'],
  // Bramble: thorn, scroll and web merged. What is drawn decides what appears (see sigilShape / sigilRoles).
  ['bramble', 'Bramble', 'Thorn, scroll and web in one. Thick strokes grow thorned spines, thin ones scroll vines; a short stroke off another is a spike you place; strokes side by side are webbed together.',
    '<path d="M4 25 Q13 22 19 14 Q23 8 28 5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M10 23 L7 15 M15 19 L20 24 M18 15 L13 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M23 9 Q28 11 29 16 Q28 20 25 19 Q23 17 25 15" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>'],
  // Spire: from the second reference. Bramble's stem and ink outline, its own structures (see SPIRE_MOTIFS).
  ['spire', 'Spire', 'Gothic cyber-sigil on the Bramble ink line: barbed spires, sparkles, bead chains, eyes, crescent claws, knots, drips, star swags and arches, with needle ends. Draws in the same outline as Bramble, so the two mix.',
    '<path d="M16 29 V3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M16 9 Q21 10 23 7 M16 13 Q21 14 22 11 M16 17 Q20 18 21 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M7 20 L8 17 L9 20 L12 21 L9 22 L8 25 L7 22 L4 21 Z" fill="currentColor"/><path d="M16 22 Q10 24 9 29 M16 22 Q22 24 23 29" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'],
  // Marble: from the marbled-paper reference (references/sigil/marble.webp). The stroke is a river of ink; a web of rounded cells grows round it (see marbleInk).
  // Snap: from the "devolution" lettering (references/sigil/snap.png). Solid blades whose strokes snap to the guides, to 15-degree angles, to one width and onto each other (see snapInk).
  ['snap', 'Snap', 'Blade lettering with magnetic strokes: ends and curves snap to the baseline, x-height and cap lines, straight runs to 15-degree angles, widths to the first stroke, and ends onto the strokes they reach. Free ends lash out into needles. How you finish picks the end: flick off quickly for a needle, pause a moment before lifting for a blunt end.',
    '<path d="M3 22 H11 L16 9 L21 22 H29" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="miter"/><path d="M16 9 L16 2 M3 22 L0 22 M29 22 L32 22" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M2 28 H30" stroke="currentColor" stroke-width="0.8" stroke-dasharray="2 2"/>'],
  ['marble', 'Marble', 'Marbled ink web: the stroke is a river of heavy ink, and rounded cells grow around it, small and inky near the line, larger with hairline walls further out. Ink pools where cells meet; Marble strokes that come near each other share one web.',
    '<path d="M3 22 Q12 14 29 9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><ellipse cx="9" cy="10" rx="4.5" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.1"/><ellipse cx="20" cy="6" rx="3.6" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.1"/><ellipse cx="14" cy="25" rx="5" ry="3.4" fill="none" stroke="currentColor" stroke-width="1.1"/><ellipse cx="25" cy="20" rx="4" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.1"/>'],
];
// Blaydz's "variations" are its Precise switch: off (the stroke is smoothed and settled) or on (kept where drawn)
const BLAYDZ_MODES = [
  ['free', 'Blaydz', 'Smoothed and settled, the way the original draws.', '<path d="M4 26 Q14 22 28 5 Q16 18 4 26 Z" fill="currentColor"/>'],
  ['precise', 'Precise', 'Kept exactly where you draw it. For tracing a picture.', '<path d="M4 26 Q14 22 28 5 Q16 18 4 26 Z" fill="currentColor"/><circle cx="24" cy="24" r="4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M24 18 V30 M18 24 H30" stroke="currentColor" stroke-width="1.2"/>'],
];
const SIGIL_VARIANTS = {
  thorn: [
    ['spike', 'Spike', 'Short and straight.', '<path d="M4 22 H28" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M9 22 L11 9 M17 22 L19 7 M24 22 L26 11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
    ['hook', 'Hook', 'Thin arcs that curve back.', '<path d="M4 22 H28" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M8 22 Q10 10 18 9 M17 22 Q19 12 27 11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'],
    ['cross', 'Cross', 'A spike on each side.', '<path d="M4 16 H28" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M10 16 L12 5 M10 16 L12 27 M21 16 L23 5 M21 16 L23 27" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
  ],
  scroll: [
    ['hook', 'Hook', 'An open hooked end.', '<path d="M4 24 Q14 22 20 14 Q24 6 28 10 Q30 14 26 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'],
    ['spiral', 'Spiral', 'A tighter, full curl.', '<path d="M4 24 Q13 22 18 15 Q22 6 28 10 Q31 16 25 18 Q20 17 22 13 Q25 11 26 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'],
    ['pair', 'Pair', 'Two curls from one point.', '<path d="M4 26 Q16 24 28 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M15 22 Q17 14 13 13 Q10 14 12 17 M15 22 Q9 20 7 15 Q8 11 11 13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'],
  ],
  web: [
    ['lobes', 'Lobes', 'Fat bridges, round holes.', '<path d="M3 9 H29 M3 23 H29" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M9 9 Q7 16 9 23 M17 9 Q15 16 17 23 M25 9 Q23 16 25 23" fill="none" stroke="currentColor" stroke-width="2.4"/>'],
    ['cells', 'Cells', 'Even dividers, a finial outside each.', '<path d="M3 12 H29 M3 24 H29" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M8 4 V24 M16 4 V24 M24 4 V24" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
    ['membrane', 'Membrane', 'Hair-thin bridges, stretched holes.', '<path d="M3 9 H29 M3 23 H29" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M7 9 Q4 16 7 23 M12 9 Q9 16 12 23 M17 9 Q14 16 17 23 M22 9 Q19 16 22 23 M27 9 Q24 16 27 23" fill="none" stroke="currentColor" stroke-width="0.8"/>'],
  ],
};
const sigilLabel = () => {
  const s = SIGIL_STYLE_LIST.find(x => x[0] === ui.sigilStyle), v = SIGIL_VARIANTS[ui.sigilStyle] && SIGIL_VARIANTS[ui.sigilStyle].find(x => x[0] === ui.sigilVar[ui.sigilStyle]);
  if (s && ui.sigilStyle === 'blade') return s[1] + (ui.precise ? ' · Precise' : '');
  return s ? s[1] + (v ? ' · ' + v[1] : '') : '';
};
// A small fixed drawing (a carrier, a blade leaving it, a stroke alongside) in the given style, for the card's picture.
const sigilSamples = new Map();
function sigilPreview(cvs, style, variant) {
  const g = cvs.getContext('2d'), W = cvs.width, H = cvs.height, b = flowBrush(), key = (b ? b.id : '') + '|' + style + '|' + variant + '|' + ui.sigilGrow;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  if (!b) return;
  let out = sigilSamples.get(key);
  if (!out) {
    out = [];
    try {
      const sty = BR.SIGIL_STYLES[style] ? [style, variant, ui.sigilGrow].join('|') : '', line = (f, n = 40) => { const p = []; for (let i = 0; i <= n; i++) p.push(...f(i / n)); return p; };
      const drawn = [
        line(t => [1 + t * 10, 4.6 - Math.sin(t * Math.PI) * 2.2 - t * 0.6]),
        line(t => [4.2 + t * 2.6, 2.75 - t * 2.1 + Math.sin(t * Math.PI) * 0.35], 24),
        line(t => [2.2 + t * 7.6, 5.75 - Math.sin(t * Math.PI) * 1.35 - t * 0.5], 34),
      ].map((pts, i) => ({ w: style === 'bramble' || style === 'spire' ? [0.8, 0.8, 0.38][i] : style === 'marble' ? 0.3 : style === 'snap' ? 0.7 : 0.42, pts, s: 1, seed: 11 + i, brush: b.id, ...(sty ? { sty } : {}), ...(style === 'precise' || (style === 'blade' && variant === 'precise') ? { pc: 1 } : {}) }));
      // (Snap and Marble are drawn coarsely: their snapped blades and webs are the slow ones)
      out = previewInk(drawn.map(st => (style === 'snap' ? { ...st, amount: ui.sigilGrow } : st)), [b], { quick: style === 'snap' || style === 'marble', budget: 3e5, metrics: style === 'snap' ? { ascent: 99, descent: 99, cap: 99, xh: 99 } : font.metrics, brain: style === 'snap' ? brainUse() : null });
    } catch (err) { out = []; }
    sigilSamples.set(key, out);
  }
  const k = Math.min(W / 12, H / 6.4);
  g.save(); g.scale(k, k); g.fillStyle = '#111'; g.fill(new Path2D(toD(out)), 'nonzero'); g.restore();
}
function sigilHudOpen(sub) {
  if (tool !== 'brush' || !flowBrush()) return false;
  const bid = flowBrush().id, styleName = id => (SIGIL_STYLE_LIST.find(x => x[0] === id) || [])[1] || id;
  const keys = 'scroll to switch<br><kbd>Tab</kbd> style &nbsp; <kbd>Shift</kbd><kbd>Tab</kbd> variation';
  const sty = ui.sigilStyle, name = (SIGIL_STYLE_LIST.find(x => x[0] === sty) || SIGIL_STYLE_LIST[0])[1], vars = SIGIL_VARIANTS[sty];
  if (!sub) wingHud = { key: 'sigil', title: 'Cyber sigil style', list: SIGIL_STYLE_LIST, g: 'sigil', keys, preview: (cvs, id) => sigilPreview(cvs, id, ui.sigilVar[id] || ''),
    idx: Math.max(0, SIGIL_STYLE_LIST.findIndex(x => x[0] === sty)), pick: id => { ui.sigilStyle = id; syncBar(); draw(); } };
  else if (sty === 'blade') wingHud = { key: 'sigilvar', title: name + ': Precise', list: BLAYDZ_MODES, g: 'sigil', keys, preview: (cvs, id) => sigilPreview(cvs, 'blade', id),
    idx: ui.precise ? 1 : 0, pick: id => { ui.precise = id === 'precise'; syncBar(); draw(); } };
  else if (vars) wingHud = { key: 'sigilvar', title: name + ' variation', list: vars, g: 'sigil', keys, preview: (cvs, id) => sigilPreview(cvs, sty, id),
    idx: Math.max(0, vars.findIndex(x => x[0] === ui.sigilVar[sty])), pick: id => { ui.sigilVar[sty] = id; syncBar(); draw(); } };
  else wingHud = { key: 'sigilvar', title: name + ' variation', list: [['', 'No variations', name + ' has no variations. Press Shift for its styles.', '']], g: 'sigil', keys,
    preview: cvs => sigilPreview(cvs, sty, ''), idx: 0, pick: () => {} };
  wingHud.cats = [['sigil', 'Style', () => sigilHudOpen(false)], ['sigilvar', 'Variation', () => sigilHudOpen(true)]];
  wingHudDraw();
  return true;
}
function ribHudOpen(sub) {
  if (tool !== 'brush' || !ui.nib.startsWith('brush:') || !ribOf(ui.nib.slice(6))) return false;
  const keys = 'scroll to switch<br><kbd>Tab</kbd> style &nbsp; <kbd>Shift</kbd><kbd>Tab</kbd> mode', bid = ui.nib.slice(6);
  if (!sub) wingHud = { key: 'rib', title: 'Ribcage style', list: RIB_STYLES, g: 'rib', keys,
    preview: (cvs, id) => ribPreview(cvs, id === 'loop' ? ui.ribLoop : id), idx: ribIsLoop(ui.ribStyle) ? 0 : 1, pick: id => { ui.ribStyle = id === 'loop' ? ui.ribLoop : id; } };
  else if (ribIsLoop(ui.ribStyle)) wingHud = { key: 'ribmode', title: 'Loop mode', list: RIB_LOOP_MODES, g: 'rib', keys, preview: ribPreview,
    idx: Math.max(0, RIB_LOOP_MODES.findIndex(x => x[0] === ui.ribStyle)), pick: id => { ui.ribStyle = ui.ribLoop = id; } };
  else wingHud = { key: 'ribmode', title: 'Bands mode', list: [['', 'No modes', 'Bands has no modes. Press Shift for the styles.', '']], g: 'rib', keys,
    preview: cvs => ribPreview(cvs, 'bands'), idx: 0, pick: () => {} };
  wingHud.cats = [['rib', 'Style', () => ribHudOpen(false)], ['ribmode', 'Mode', () => ribHudOpen(true)]];
  wingHudDraw();
  return true;
}

// --- hold a key and scroll: the switcher ---
//   Tab            the piece in hand
//   Shift + Tab    the type of that piece: its armour cut, wing layout or vent shape; for a blade, its look
//   Alt + `        the vent shape (the key above Tab; Alt + Tab itself belongs to Windows and never reaches the app)
// While the key is down a row of choices shows above the strip, the one in hand lit and its animation playing.
// Scroll to move along the row, or click one; let the key go to carry on drawing.
var wingHud = null;                      // { key, title, list, g, idx, pick }
function wingHudOpen(group) {
  const b = wingBrush();
  if (!b || tool !== 'brush') return false;
  hideWingTip();
  const p = BR.paramsOf(BR.wingNode(b)), look = WING_LOOKS.find(l => Object.entries(l[4]).every(([k, v]) => p[k] === v));
  const blade = !['wing', 'panel', 'vents', 'strut', 'joint'].includes(ui.wing);
  const G = group === 'vent' || (group === 'sub' && ui.wing === 'vents') ? { title: 'Vent shape', list: WING_VENTS, g: 'vent', cur: p.vent, pick: id => wingSet({ vent: id }) }
    : group === 'sub' && ui.wing === 'wing' ? { title: 'Wing layout', list: WING_DESIGNS, g: 'design', cur: p.wing, pick: id => wingSet({ wing: id }) }
    : group === 'sub' && ui.wing === 'panel' ? { title: 'Armour cut', list: WING_PANELS, g: 'cut', cur: p.panel, pick: id => wingSet({ panel: id }) }
    : group === 'sub' && blade ? { title: 'Look', list: WING_LOOKS, g: 'look', cur: look ? look[0] : null, pick: id => wingSet(WING_LOOKS.find(x => x[0] === id)[4]) }
    : { title: 'Piece', list: WING_ELS, g: 'piece', cur: ui.wing, pick: id => { ui.wing = id; syncWing(); draw(); } };
  // the tabs along the top: the piece, its type (when it has one), the vents
  const subName = ui.wing === 'wing' ? 'Wing layout' : ui.wing === 'panel' ? 'Armour cut' : blade ? 'Look' : null;
  const key = G.title === 'Vent shape' ? 'vent' : G.title === 'Piece' ? 'piece' : 'sub';
  wingHud = { ...G, key, idx: Math.max(0, G.list.findIndex(x => x[0] === G.cur)),
    cats: [['piece', 'Piece', () => wingHudOpen('piece')], subName && ['sub', subName, () => wingHudOpen('sub')], ['vent', 'Vents', () => wingHudOpen('vent')]].filter(Boolean) };
  wingHudDraw();
  return true;
}
// Clicking anywhere in the card keeps it open after the key is let go (pinned): Esc, Enter, a tap on Tab or a click
// outside closes it. Shift (or Left / Right) moves to the next tab while it is open, held or pinned.
var wingHudPinned = false;
// Double tap and hold (tap the key, then press and hold it again straight away) opens the card pinned: it stays when
// the key is let go, as if it had been clicked.
const TAP_MS = 250, DOUBLE_MS = 350;
let hudTabDownAt = -1e9, hudTabTapAt = -1e9;
function tabDouble(e) {
  hudTabDownAt = e.timeStamp;
  if (e.timeStamp - hudTabTapAt > DOUBLE_MS || !wingHud) return;
  hudTabTapAt = -1e9;
  wingHudPinned = true;
  const el = $('#wingHud'); el.classList.add('pinned'); el.querySelector('.wh-keys').innerHTML = wingHudKeys(wingHud);
}
function wingHudClose() {
  wingHudPinned = false;
  if (!wingHud) return;
  wingHud = null;
  const el = $('#wingHud');
  if (el) { el.hidden = true; el.classList.remove('pinned'); }
}
function wingHudCat(d) {
  const h = wingHud;
  if (!h || !h.cats || h.cats.length < 2) return;
  const n = h.cats.length, i = Math.max(0, h.cats.findIndex(c => c[0] === h.key));
  h.cats[((i + d) % n + n) % n][2]();
}
// Each preview is drawn once and kept, so the first pass through a list should not wait on it: draw the rest of the
// list ahead of time, one per turn, while the card is up.
const hudWarmCvs = document.createElement('canvas'); hudWarmCvs.width = 40; hudWarmCvs.height = 22;
let hudWarmJob = 0;
function hudWarm(h) {
  clearTimeout(hudWarmJob);
  if (!h.preview) return;
  const todo = h.list.map(x => x[0]).filter((_, i) => i !== h.idx);
  const step = () => { if (wingHud !== h || !todo.length) return; try { h.preview(hudWarmCvs, todo.shift()); } catch (err) { /* left for later */ } hudWarmJob = setTimeout(step, 0); };
  hudWarmJob = setTimeout(step, 30);
}
function wingHudStep(d) {
  if (!wingHud) return;
  const n = wingHud.list.length;
  wingHud.idx = ((wingHud.idx + d) % n + n) % n;
  wingHud.pick(wingHud.list[wingHud.idx][0]);
  wingHudDraw();
}
// The card opens beside the pointer, where the eye already is: a vertical list of the choices on the left, the one in
// hand lit, and its animation with a line of text on the right. It stays where it opened while you scroll.
var wingMouse = { x: innerWidth / 2, y: innerHeight / 2 };
addEventListener('pointermove', e => { wingMouse = { x: e.clientX, y: e.clientY }; }, true);
const wingHudKeys = h => {
  const cats = h.cats && h.cats.length > 1;
  return wingHudPinned
    ? 'scroll or <kbd>↑</kbd><kbd>↓</kbd> to switch' + (cats ? '<br><kbd>Shift</kbd> next tab' : '') + '<br><kbd>Esc</kbd> or <kbd>Tab</kbd> to close'
    : 'scroll to switch' + (cats ? ' &nbsp; <kbd>Shift</kbd> next tab' : '') + '<br>click to keep it open<br>let <kbd>Tab</kbd> go to draw';
};
function wingHudDraw() {
  let el = $('#wingHud');
  const fresh = !el || el.hidden;
  if (!el) {
    el = document.createElement('div'); el.id = 'wingHud'; el.className = 'ui';
    el.innerHTML = '<div class="wh-list"></div><div class="wh-side"><div class="wh-title"></div><canvas width="400" height="224"></canvas><div class="wh-name"></div><p></p><div class="wh-keys"></div></div>';
    document.body.append(el);
  }
  const h = wingHud, cur = h.list[h.idx], cats = h.cats && h.cats.length > 1 ? h.cats : null;
  el.hidden = false;
  el.classList.toggle('pinned', wingHudPinned);
  const title = el.querySelector('.wh-title');
  title.replaceChildren();
  title.classList.toggle('wh-cats', !!cats);
  if (cats) for (const [id, label, go] of cats) {
    const b = document.createElement('button');
    b.textContent = label; b.className = id === h.key ? 'on' : '';
    b.onclick = () => { if (id !== h.key) go(); };
    title.append(b);
  } else title.textContent = h.title;
  el.querySelector('.wh-name').textContent = cur[1];
  el.querySelector('p').textContent = cur[2];
  el.querySelector('.wh-keys').innerHTML = wingHudKeys(h);
  if (h._warmed !== true) { h._warmed = true; hudWarm(h); }
  const list = el.querySelector('.wh-list');
  list.replaceChildren();
  h.list.forEach(([id, name, , svg], i) => {
    const bt = document.createElement('button');
    bt.className = i === h.idx ? 'on' : '';
    bt.innerHTML = `<svg viewBox="0 0 32 32">${svg}</svg><span>${name}</span>`;
    bt.onclick = () => { h.idx = i; h.pick(id); wingHudDraw(); };
    list.append(bt);
  });
  if (fresh) {                                           // placed once, beside the pointer, kept on screen
    const w = el.offsetWidth, hh = el.offsetHeight;
    el.style.left = (wingMouse.x + 18 + w <= innerWidth - 8 ? wingMouse.x + 18 : Math.max(8, wingMouse.x - 18 - w)) + 'px';
    el.style.top = clamp(wingMouse.y - hh / 2, BAR_H + 8, innerHeight - hh - 8) + 'px';
  }
  const on = list.querySelector('.on');
  if (on) list.scrollTop = clamp(on.offsetTop - list.clientHeight / 2 + on.offsetHeight / 2, 0, list.scrollHeight);
  const cvs = el.querySelector('canvas'), stamp = {};
  el._stamp = stamp;
  if (h.preview) { h.preview(cvs, cur[0]); return; }
  wingPlay(cvs, { g: h.g, id: cur[0] }, () => wingHud === h && el._stamp === stamp && !el.hidden);
}
// These listeners run before the app's own key handling, and keep Tab from opening the glyph picker while the wing
// blade brush is in hand.
addEventListener('keydown', e => {
  if (e.target.matches?.('input, select, textarea') || document.querySelector('dialog[open]')) return;      // (a question box is up: it owns the keys)
  if (brushHud) return;                                    // the brush catalogue owns the keyboard while it is up
  const ventKey = e.code === 'Backquote' && e.altKey, tab = e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey;
  if (wingHud) {                                           // the card is up, held or pinned
    const own = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.key === 'Escape' || e.key === 'Enter') { own(); wingHudClose(); return; }
    if (e.key === 'Shift') { own(); if (!e.repeat) wingHudCat(1); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { own(); wingHudCat(e.key === 'ArrowRight' ? 1 : -1); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { own(); wingHudStep(e.key === 'ArrowDown' ? 1 : -1); return; }
    if (tab || ventKey) {
      own();
      if (e.repeat) return;
      if (wingHudPinned) { wingHudClose(); hudTabTapAt = -1e9; return; }   // a tap on Tab puts a pinned card away (and is not half a double tap)
    }
  }
  if (!ventKey && !tab) return;
  if (tab && tool === 'brush' && flowBrush()) {            // Cyber sigil: the Switcher (its styles); with Shift, the Variant Switcher
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat && sigilHudOpen(e.shiftKey)) tabDouble(e);
    return;
  }
  if (tab && !wingBrush() && tool === 'brush' && ui.nib.startsWith('brush:') && ribOf(ui.nib.slice(6))) {   // Ribcage: its styles
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat && ribHudOpen(e.shiftKey)) tabDouble(e);
    return;
  }
  if (!wingBrush() || tool !== 'brush') return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.repeat) return;
  if (wingHudOpen(ventKey ? 'vent' : e.shiftKey ? 'sub' : 'piece')) tabDouble(e);
}, true);
addEventListener('keyup', e => {
  if (!wingHud) return;
  if (e.key === 'Tab' || e.code === 'Backquote' || (e.key === 'Alt' && wingHud.key === 'vent')) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key !== 'Alt' && e.timeStamp - hudTabDownAt < TAP_MS) hudTabTapAt = e.timeStamp;   // a short press: the first half of a double tap
    if (!wingHudPinned) wingHudClose();
  }
}, true);
addEventListener('pointerdown', e => {
  if (!wingHud) return;
  if (e.target.closest?.('dialog')) return;
  if (e.target.closest?.('#wingHud')) {                  // pin it, without redrawing what is about to be clicked
    if (!wingHudPinned) { wingHudPinned = true; const el = $('#wingHud'); el.classList.add('pinned'); el.querySelector('.wh-keys').innerHTML = wingHudKeys(wingHud); }
    return;
  }
  if (wingHudPinned) wingHudClose();                       // a click outside puts a pinned card away
}, true);
addEventListener('wheel', e => {
  if (!wingHud) return;
  if (wingHudPinned && !e.target.closest?.('#wingHud')) return;   // pinned: the wheel only switches over the card
  e.preventDefault(); e.stopImmediatePropagation();
  wingHudStep(e.deltaY > 0 ? 1 : -1);
}, { capture: true, passive: false });
addEventListener('blur', () => { if (!wingHudPinned) wingHudClose(); });

/* ----- hold B: every brush, each with a picture of what it is for ----- */
// A tap on B is still "the brush tool". Held a moment longer it opens this card beside the pointer: the three plain
// nibs and every brush of the project, each drawn by itself on a small sample so you can see what it is for.
// Scroll to move through them (the brush changes as you go), or click one; let B go to carry on.
const BRUSH_USES = {
  round: 'An even line. Plain lettering, quick sketches.',
  ink: 'Thick where the hand slows, thin where it speeds up. Ink lettering.',
  flat: 'A broad nib held at an angle. Calligraphy.',
  liquid: 'Gooey lettering: lumpy strokes, soft joins, stray drops.',
  cybersigil: 'Tribal and cyber-sigil blades. Hold Tab for its styles: Blaydz (the original; Precise is its switch, Shift + Tab), Bramble, Spire, Marble and Snap.',
  pencil: 'Chunky hand-cut pencil letters; tap for a star. Colour comes from the Pencil material.',
  outlinesketch: 'Graffiti outline sketch: only the edge, in one thin pen line.',
  ribcage: 'One long stroke becomes ribs, claws and a holed spine.',
  signscript: 'Sign-painter script with a worn, printed edge.',
  sigil: 'Circuit-board artwork: traces on 45 degree runs, drilled pads.',
  ironwork: 'Wrought-iron gate work: bars, scrolls, rings, whole gates.',
  wingblade: 'Mecha wings: lances from shared hubs, armour, fins, cuts.',
  dotmatrix: 'Whatever you draw, redrawn as a screen of dots.',
};
function brushEntries() {
  return NIBS.map(([id, label]) => ({ key: id, name: label.split(' — ')[0], use: BRUSH_USES[id] || '', nib: id }))
    .concat(font.brushes.map(b => ({ key: 'brush:' + b.id, name: b.name, use: BRUSH_USES[b.id] || 'A brush built in the node editor.', brush: b })));
}
// One brush drawn on a 10 x 5.6 cell sample.
function brushThumb(cvs, e) {
  const g = cvs.getContext('2d'), k = cvs.width / 10;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cvs.width, cvs.height);
  const curve = (P, n = 26) => { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push(u * u * u * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t * t * t * P[3][0], u * u * u * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t * t * t * P[3][1]); } return o; };
  const A = curve([[0.9, 4.4], [3.2, 0.2], [5.6, 5.6], [9.2, 1.3]]), B = curve([[4.3, 2.9], [5.2, 1.8], [6.2, 1.2], [7.4, 0.7]], 14), C = curve([[2.3, 2.6], [1.8, 1.9], [1.5, 1.4], [1.0, 1.0]], 10);
  const out = [], holes = [];
  try {
    if (e.nib) {
      for (const pts of [A, B]) { const st = { w: e.nib === 'flat' ? 0.8 : 0.55, pts, s: 1 }; if (e.nib === 'flat') { st.nib = 'flat'; st.a = -0.7; } if (e.nib === 'ink') st.pr = pts.filter((_, i) => i % 2 === 0).map((_, i, a) => 0.35 + 0.95 * Math.sin(Math.PI * i / (a.length - 1))); strokeContours(st, out); }
    } else if (BR.wingNode(e.brush)) {
      return wingScenePaint(cvs, { g: 'thumb' }, 1, e.brush);
    } else if (BR.ironNode(e.brush)) {
      const p = BR.paramsOf(BR.ironNode(e.brush)), mk = (kind, pts) => { const st = { w: 0.14, pts, s: 1, seed: 3, brush: e.brush.id }; if (kind) st.kind = kind; return st; }, done = [];
      for (const [kind, pts] of [['arch', [2.4, 0.5, 7.6, 5.2]], ['', [2.4, 3.9, 7.6, 3.9]], ['', [3.7, 3.9, 3.7, 1.4]], ['', [5.0, 3.9, 5.0, 0.8]], ['', [6.3, 3.9, 6.3, 1.4]], ['scroll', curve([[5.0, 5.2], [4.0, 5.1], [3.4, 4.9], [3.3, 4.4]], 12)], ['scroll', curve([[5.0, 5.2], [6.0, 5.1], [6.6, 4.9], [6.7, 4.4]], 12)]]) {
        const st = mk(kind, pts), plans = done.length ? BR.ironLayout(done.map(o => ({ p, st: o, pts: o.pts, pr: o.pr }))) : [];
        const tidy = BR.ironFinish(p, st, st.pts, plans);
        if (tidy && tidy.length) st.pts = tidy.flat();
        st.rt = 1; done.push(st);
      }
      out.push(...previewInk(done, [e.brush]));
    } else if (BR.circuitNode(e.brush)) {
      for (const pts of [[1.0, 4.4, 3.4, 4.4, 4.9, 2.9, 9.0, 2.9], [1.0, 1.2, 4.0, 1.2, 5.2, 2.4, 5.2, 2.9], [6.6, 2.9, 6.6, 4.6, 9.0, 4.6]]) {      // (each trace by itself: the sample shows a pad on every end)
        const parts = partsOf(previewRun([{ w: 0.24, pts, s: 1, rt: 1, seed: 3, brush: e.brush.id }], [e.brush]));
        out.push(...parts.ink); holes.push(...parts.cut);
      }
    } else {
      const parts = partsOf(previewRun([A, B, C].map((pts, i) => ({ w: 0.55, pts, s: 1, seed: 3 + i, brush: e.brush.id })), [e.brush], { budget: 4e5 }));
      out.push(...parts.ink); holes.push(...parts.cut);
    }
  } catch (err) { out.length = 0; }                      // a picture that cannot be drawn is left blank, never an error
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#111'; g.fill(new Path2D(toD(out)), 'nonzero');
  if (holes.length) { g.globalCompositeOperation = 'destination-out'; g.fill(new Path2D(toD(holes)), 'nonzero'); g.globalCompositeOperation = 'source-over'; }
  g.setTransform(1, 0, 0, 1, 0, 0);
}
// The pictures are kept: each is drawn once, ahead of time, and only again when its brush has changed. Opening the
// card never waits for one; a picture that is out of date shows as it was and is replaced a moment later.
const brushThumbs = new Map();                        // key -> { cvs, sig }
let brushThumbJob = 0;
function brushThumbOf(e) {
  let t = brushThumbs.get(e.key);
  if (!t) { const cvs = document.createElement('canvas'); cvs.width = 300; cvs.height = 168; brushThumbs.set(e.key, t = { cvs, sig: null }); }
  return t;
}
function brushThumbWarm(list) {
  clearTimeout(brushThumbJob);
  let todo;
  try { todo = (list || brushEntries()).map(e => [e, e.nib || JSON.stringify(e.brush)]).filter(([e, sig]) => brushThumbOf(e).sig !== sig); } catch (err) { return; }
  const step = () => {
    const job = todo.shift();
    if (!job) return;
    const t = brushThumbOf(job[0]);
    t.sig = job[1]; brushThumb(t.cvs, job[0]);
    brushThumbJob = setTimeout(step, 0);              // one picture a turn, so the pointer and keys stay live
  };
  brushThumbJob = setTimeout(step, 0);
}
setTimeout(() => brushThumbWarm(), 400);
// The catalogue. Held, it works as before: scroll or click, let B go to draw. As soon as you type, click a tab, a star
// or the view switch, it stays open (pinned) until Esc, Enter, a click outside, or a click on a brush.
//   left:   All, Favourites, Recent, then one tab per family (with counts)
//   top:    a search box (just start typing), and large cards / compact rows
//   cards:  a star to keep a brush in Favourites; the last few you picked are kept in Recent
const BRUSH_FAMILIES = [
  ['pens', 'Pens', 'Plain nibs: marker, ink, calligraphy.'],
  ['lettering', 'Lettering', 'Brushes made for letters.'],
  ['ornament', 'Ornament', 'Sigils, ribs, circuits, iron work.'],
  ['mecha', 'Mecha', 'Hard-surface pieces.'],
  ['effects', 'Effects', 'Redraw what you draw.'],
  ['custom', 'Custom', 'Brushes you built in the node editor.'],
];
const BRUSH_FAMILY = {
  round: 'pens', ink: 'pens', flat: 'pens',
  liquid: 'lettering', signscript: 'lettering', pencil: 'lettering', outlinesketch: 'lettering',
  cybersigil: 'ornament', ribcage: 'ornament', sigil: 'ornament', ironwork: 'ornament',
  wingblade: 'mecha',
  dotmatrix: 'effects',
};
const familyOf = e => (e.brush && e.brush.family && BRUSH_FAMILIES.some(f => f[0] === e.brush.family) ? e.brush.family : BRUSH_FAMILY[e.brush ? e.brush.id : e.nib] || 'custom');
const CAT_KEY = 'typegen.brushCatalogue';
const catPrefs = (() => {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(CAT_KEY)); } catch (err) { /* storage unavailable */ }
  s = s && typeof s === 'object' ? s : {};
  return { fav: Array.isArray(s.fav) ? s.fav : [], recent: Array.isArray(s.recent) ? s.recent : [], view: s.view === 'list' ? 'list' : 'grid',
    use: s.use && typeof s.use === 'object' ? s.use : {} };
})();
const catSave = () => { try { localStorage.setItem(CAT_KEY, JSON.stringify(catPrefs)); } catch (err) { /* storage unavailable */ } };
// One stroke drawn is one use. Saved a moment later, so a burst of strokes is one write.
let catUseTimer = 0;
function brushUsed(key) {
  catPrefs.use[key] = (catPrefs.use[key] || 0) + 1;
  clearTimeout(catUseTimer); catUseTimer = setTimeout(catSave, 800);
}
const usesOf = e => catPrefs.use[e.key] || 0;

var brushHud = null, brushHoldTimer = 0, bHeld = false;   // { all, shown, key, pinned, tab, q, start }; bHeld: B is down
const CAT_ICON = {
  grid: '<svg viewBox="0 0 16 16"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>',
  list: '<svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="4" height="3" rx="0.8"/><rect x="2" y="10.5" width="4" height="3" rx="0.8"/><path d="M8 4h6M8 12h6"/></svg>',
  star: '<svg viewBox="0 0 16 16"><path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/></svg>',
  search: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2L14 14"/></svg>',
};
// What the content shows: a list of sections, each [title, entries]. The order of every entry shown, de-duplicated, is
// what the wheel and the arrow keys step through.
function catSections(h) {
  const q = h.q.trim().toLowerCase();
  if (q) {
    const words = q.split(/\s+/);
    const score = e => {
      const fam = (BRUSH_FAMILIES.find(f => f[0] === familyOf(e)) || [])[1] || '', name = e.name.toLowerCase(), hay = (name + ' ' + e.use + ' ' + fam).toLowerCase();
      if (!words.every(w => hay.includes(w))) return -1;
      return (name.startsWith(q) ? 3 : 0) + (name.includes(q) ? 2 : 0) + (catPrefs.fav.includes(e.key) ? 1 : 0);
    };
    const hits = h.all.map(e => [e, score(e)]).filter(x => x[1] >= 0).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    return [['Results for “' + h.q.trim() + '”', hits]];
  }
  const byKey = k => h.all.find(e => e.key === k), favs = catPrefs.fav.map(byKey).filter(Boolean), rec = catPrefs.recent.map(byKey).filter(Boolean);
  if (h.tab === 'fav') return [['Favourites', favs]];
  if (h.tab === 'recent') return [['Recent', rec]];
  if (h.tab !== 'all') { const f = BRUSH_FAMILIES.find(x => x[0] === h.tab); return [[f ? f[1] : '', h.all.filter(e => familyOf(e) === h.tab)]]; }
  // All: the brushes you use most first, most strokes at the top; then favourites; then each family with what is
  // left, so no brush shows twice
  const seen = new Set(), take = list => list.filter(e => !seen.has(e.key) && seen.add(e.key));
  const used = h.all.filter(e => usesOf(e) > 0).sort((a, b) => usesOf(b) - usesOf(a)).slice(0, 8);
  const out = [['Most used', take(used)], ['Favourites', take(favs)]];
  for (const [id, name] of BRUSH_FAMILIES) out.push([name, take(h.all.filter(e => familyOf(e) === id))]);
  return out.filter(s => s[1].length);
}
function catPin() {
  const h = brushHud;
  if (!h || h.pinned) return;
  h.pinned = true;
  clearTimeout(brushHoldTimer);
  $('#brushHud').classList.add('pinned');
}
function catPick(e, close) {
  const h = brushHud;
  if (!h) return;
  h.key = e.key;
  ui.nib = e.key; setTool('brush'); if (e.brush) nodeUI.refresh();
  for (const c of $('#brushHud').querySelectorAll('.bh-card')) c.classList.toggle('on', c.dataset.key === e.key);
  $('#brushHud .bh-card.on')?.scrollIntoView({ block: 'nearest' });
  if (close) brushHudClose();
}
function catStep(d) {
  const h = brushHud, n = h.shown.length;
  if (!n) return;
  const i = h.shown.findIndex(e => e.key === h.key);
  catPick(h.shown[i < 0 ? (d > 0 ? 0 : n - 1) : ((i + d) % n + n) % n]);
}
function catRender() {
  const h = brushHud, el = $('#brushHud'), body = el.querySelector('.bh-body');
  el.classList.toggle('list', catPrefs.view === 'list');
  for (const b of el.querySelectorAll('.bh-view button')) b.classList.toggle('on', b.dataset.view === catPrefs.view);
  // tabs, with counts
  const counts = { all: h.all.length, fav: catPrefs.fav.filter(k => h.all.some(e => e.key === k)).length, recent: catPrefs.recent.filter(k => h.all.some(e => e.key === k)).length };
  for (const [id] of BRUSH_FAMILIES) counts[id] = h.all.filter(e => familyOf(e) === id).length;
  const tabs = el.querySelector('.bh-tabs');
  tabs.replaceChildren();
  const tabRow = (id, name, sep) => {
    if (id !== 'all' && id !== 'fav' && id !== 'recent' && !counts[id]) return;
    const b = document.createElement('button');
    b.className = (h.tab === id && !h.q.trim() ? 'on' : '') + (sep ? ' sep' : '');
    b.innerHTML = (id === 'fav' ? CAT_ICON.star : '') + '<span></span><i>' + counts[id] + '</i>';
    b.querySelector('span').textContent = name;
    b.onclick = () => { catPin(); h.tab = id; h.q = ''; el.querySelector('.bh-search input').value = ''; catRender(); };
    tabs.append(b);
  };
  tabRow('all', 'All'); tabRow('fav', 'Favourites'); tabRow('recent', 'Recent');
  BRUSH_FAMILIES.forEach(([id, name], i) => tabRow(id, name, i === 0));
  // content
  const secs = catSections(h);
  h.shown = []; const seen = new Set();
  for (const [, list] of secs) for (const e of list) if (!seen.has(e.key)) { seen.add(e.key); h.shown.push(e); }
  body.replaceChildren();
  if (!h.shown.length) {
    const p = document.createElement('div'); p.className = 'bh-empty';
    p.textContent = h.q.trim() ? 'No brush matches “' + h.q.trim() + '”.' : h.tab === 'fav' ? 'No favourites yet. Click the star on a brush to keep it here.' : 'Nothing here yet.';
    body.append(p);
  }
  for (const [title, list] of secs) {
    if (!list.length) continue;
    const head = document.createElement('div'); head.className = 'bh-sec'; head.textContent = title;
    const grid = document.createElement('div'); grid.className = 'bh-grid';
    for (const e of list) {
      const card = document.createElement('div'), fav = catPrefs.fav.includes(e.key);
      card.className = 'bh-card' + (e.key === h.key ? ' on' : '');
      card.dataset.key = e.key; card.title = e.name + ': ' + e.use + (usesOf(e) ? ' · ' + usesOf(e) + (usesOf(e) === 1 ? ' stroke' : ' strokes') : '');
      card.innerHTML = '<div class="bh-txt"><b></b><span></span></div><button class="bh-star' + (fav ? ' on' : '') + '" title="' + (fav ? 'Remove from' : 'Add to') + ' Favourites">' + CAT_ICON.star + '</button>';
      card.prepend(brushThumbOf(e).cvs);
      card.querySelector('b').textContent = e.name;
      card.querySelector('span').textContent = e.use;
      card.onclick = () => catPick(e, h.pinned);
      card.querySelector('.bh-star').onclick = ev => {
        ev.stopPropagation(); catPin();
        catPrefs.fav = fav ? catPrefs.fav.filter(k => k !== e.key) : catPrefs.fav.concat(e.key); catSave(); catRender();
      };
      grid.append(card);
    }
    body.append(head, grid);
  }
  body.querySelector('.bh-card.on')?.scrollIntoView({ block: 'nearest' });
}
function brushHudOpen(pinned) {
  if (brushHud || wingHud) return;
  hideWingTip();
  const all = brushEntries();
  brushHud = { all, shown: [], key: ui.nib, start: ui.nib, pinned: false, tab: 'all', q: '' };   // always opens on All
  let el = $('#brushHud');
  if (!el) {
    el = document.createElement('div'); el.id = 'brushHud'; el.className = 'ui';
    el.innerHTML = '<div class="bh-head"><b>Brushes</b><label class="bh-search">' + CAT_ICON.search + '<input type="text" placeholder="Type to search" spellcheck="false"></label>'
      + '<div class="bh-view"><button data-view="grid" title="Large cards">' + CAT_ICON.grid + '</button><button data-view="list" title="Compact rows">' + CAT_ICON.list + '</button></div></div>'
      + '<div class="bh-main"><div class="bh-tabs"></div><div class="bh-body"></div></div>'
      + '<div class="bh-keys"><span class="held">scroll or click &nbsp;·&nbsp; let <kbd>B</kbd> go to draw &nbsp;·&nbsp; type to search</span><span class="pin"><kbd>↑</kbd><kbd>↓</kbd> move &nbsp; <kbd>Enter</kbd> pick &nbsp; <kbd>Esc</kbd> close</span></div>';
    document.body.append(el);
    const input = el.querySelector('.bh-search input');
    input.addEventListener('input', () => { catPin(); brushHud.q = input.value; catRender(); });
    input.addEventListener('focus', catPin);
    for (const b of el.querySelectorAll('.bh-view button')) b.onclick = () => { catPin(); catPrefs.view = b.dataset.view; catSave(); catRender(); };
    el.addEventListener('pointerdown', () => catPin());
  }
  el.classList.remove('pinned');
  el.querySelector('.bh-search input').value = '';
  el.hidden = false;
  catRender();
  brushThumbWarm(all);                                   // only the brushes that changed since their picture was drawn
  const w = el.offsetWidth, hh = el.offsetHeight;
  el.style.left = clamp(wingMouse.x - w / 2, 8, Math.max(8, innerWidth - w - 8)) + 'px';
  el.style.top = clamp(wingMouse.y - hh / 2, BAR_H + 8, Math.max(BAR_H + 8, innerHeight - hh - 8)) + 'px';
  if (pinned) { catPin(); el.querySelector('.bh-search input').focus(); }
}
function brushHudClose() {
  clearTimeout(brushHoldTimer); brushHoldTimer = 0;
  if (!brushHud) return;
  const h = brushHud;
  brushHud = null;
  if (ui.nib !== h.start || h.pinned) { catPrefs.recent = [ui.nib].concat(catPrefs.recent.filter(k => k !== ui.nib)).slice(0, 8); catSave(); }
  const el = $('#brushHud');
  if (el) { el.hidden = true; const i = el.querySelector('input'); if (document.activeElement === i) i.blur(); }
}
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;     // (a question box is up: it owns the keys)
  if (brushHud) {                                        // while the card is open it owns the keyboard
    const inSearch = e.target === $('#brushHud input');
    if (bHeld && e.code === 'KeyB') { e.preventDefault(); e.stopImmediatePropagation(); return; }   // the B that opened it, held or repeating: never typed
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (brushHud.q && inSearch) { e.target.value = ''; brushHud.q = ''; catRender(); } else brushHudClose(); return; }
    if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); const h = brushHud, cur = h.shown.find(x => x.key === h.key) || h.shown[0]; if (cur) catPick(cur, true); else brushHudClose(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      if (inSearch && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.stopImmediatePropagation(); return; }
      e.preventDefault(); e.stopImmediatePropagation(); catPin();
      const cols = catPrefs.view === 'list' ? 1 : 4, d = e.key === 'ArrowDown' ? cols : e.key === 'ArrowUp' ? -cols : e.key === 'ArrowRight' ? 1 : -1;
      catStep(d); return;
    }
    if (inSearch) { e.stopImmediatePropagation(); return; }   // typing in the box: no app shortcuts
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length === 1 && !(e.key.toLowerCase() === 'b' && !brushHud.pinned)) {   // start typing: pin and search
      e.preventDefault(); e.stopImmediatePropagation(); catPin();
      const input = $('#brushHud input');
      input.value += e.key; brushHud.q = input.value; input.focus(); catRender();
      return;
    }
    if (e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); const input = $('#brushHud input'); input.value = input.value.slice(0, -1); brushHud.q = input.value; input.focus(); catRender(); return; }
    if (e.key.toLowerCase() === 'b' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); }
    return;
  }
  if (e.key.toLowerCase() !== 'b' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.matches?.('input, select, textarea')) return;
  bHeld = true;
  if (e.shiftKey) { e.preventDefault(); brushHudOpen(true); return; }      // Shift + B: open it pinned, ready to search
  clearTimeout(brushHoldTimer);
  const dbl = e.timeStamp - bTapAt < DOUBLE_MS;
  bDownAt = e.timeStamp; bTapAt = -1e9;
  if (dbl) { brushHudOpen(); catPin(); return; }        // double tap and hold: open now, and keep it open
  brushHoldTimer = setTimeout(brushHudOpen, 150);        // a tap never gets this far: it is just "the brush tool"
}, true);
let bDownAt = -1e9, bTapAt = -1e9;
addEventListener('keyup', e => { if (e.code === 'KeyB') { bHeld = false; if (!brushHud && e.timeStamp - bDownAt < TAP_MS) bTapAt = e.timeStamp; } if (e.key.toLowerCase() === 'b') { clearTimeout(brushHoldTimer); if (brushHud && !brushHud.pinned) brushHudClose(); } });
addEventListener('pointerdown', e => { if (brushHud && brushHud.pinned && !e.target.closest?.('#brushHud, dialog')) brushHudClose(); }, true);
addEventListener('wheel', e => {
  if (!brushHud) return;
  if (brushHud.pinned) return;                           // pinned: the wheel scrolls the card like any list
  e.preventDefault(); e.stopImmediatePropagation();
  catStep(e.deltaY > 0 ? 1 : -1);
}, { capture: true, passive: false });
addEventListener('blur', () => { bHeld = false; if (brushHud && !brushHud.pinned) brushHudClose(); });

// small hook for automated checks
window.typegen = { get drag() { return drag; }, get curCp() { return curCp; }, saveNow: () => { clearTimeout(saveTimer); try { localStorage.setItem(LS_KEY, serialize()); } catch (e) { /* storage unavailable */ } }, setMode, exportPNG, renderPiece, layoutPiece, pieceChanged, get piece() { return font.piece; }, get active() { return active; }, get selL() { return selL; }, refresh: () => { cache.clear(); draw(); }, gpath, get font() { return font; }, get tool() { return tool; }, view, layout, ui, BR, nodeUI, buildOpenType, serialize, selectGlyph, importFont, snapFinish, SNAP_FIN, snapBrain, G, buildContours, openProject, projectJSON, lockToggle, lockKeysOf, askDialog, lockRepaint, openProjectChecked, setTool, togglePanel, menuItems, openMenu, closeMenu, openPrefs, checkpoint, get hist() { return hist; } };

})();
