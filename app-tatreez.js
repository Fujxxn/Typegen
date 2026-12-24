/* Typegen app: the Tatreez (Palestinian cross-stitch) brush on a layer. The brush engine only ever draws one stroke's own
   cells (tatreez.js's node, for previews); the piece is composed here, from every Tatreez stroke of a drawing layer (or
   glyph) in drawing order, by TGTatreez.compose, and kept per layer until its strokes or threads change (tzPiece). That
   cell map is the one source of truth: the layer's ink (buildContours, app.js), its bounds (inkBounds) and the Chart
   look (tzPaint, from the ink kind's paint in app-design.js) all read it.

   A stroke keeps what it is in st.tz (op stitch / place / fill / erase / text, a copy of the motif it used, its turn, flip and
   thread map; tzClean, called by cleanStrokes), decided when it is let go (tzFinish, first thing in finishStroke). The
   layer's threads are l.tzThreads = [{ color, code?, name? }] (a look, saved): a placed motif's threads are matched to
   them (tzMatchThread). Spec: docs/superpowers/specs/2026-12-14-tatreez-brush-design.md. Check: node _test/regress/ui.js tatreez */

/* ---------------- what is in hand ---------------- */
// the motif in hand (a motif record, or null: plain stitching), its turn and flip, the thread plain stitches take (not saved)
const TZ = { motif: null, rot: 0, flip: false, thread: 0, cat: null };      // (cat: the Switcher's category last picked)
const TZ_RED = '#a3201d', TZ_THREADS0 = [{ color: TZ_RED }];
// Shift and Alt as the stroke is let go (finishStroke has no event)
const TZ_KEYS = { alt: false, shift: false };
addEventListener('keydown', e => { TZ_KEYS.alt = e.altKey; TZ_KEYS.shift = e.shiftKey; }, true);
addEventListener('keyup', e => { TZ_KEYS.alt = e.altKey; TZ_KEYS.shift = e.shiftKey; }, true);
addEventListener('blur', () => { TZ_KEYS.alt = TZ_KEYS.shift = false; });
// the keys the press had, when it was a Tatreez press (app-pointer.js has the event; read once by tzFinish)
const TZ_PRESS = { on: false, alt: false, shift: false };

// (the preset, or a copy of it: the same three nodes under another id. With more nodes it is a brush of its own, each stroke by itself)
const tzBrush = id => id === 'tatreez' || !!id && (font.brushes || []).some(b => b.id === id && b.nodes.length === 3 && b.nodes.some(n => n.type === 'tzStitch'));
const tzIs = st => !!st && !!st.brush && tzBrush(st.brush);
const tzOn = l => !!(l && l.kind === 'ink' && (l.strokes || []).some(tzIs));
// the layer's grid: the first Tatreez stroke's size (every Tatreez stroke of the layer is on it), 0 with none
function tzGrid(g) { const st = ((g && g.strokes) || []).find(tzIs); return st ? +st.w || 0 : 0; }

/* ---------------- the stroke's record ---------------- */
const TZ_OPS = ['stitch', 'place', 'chain', 'fill', 'text', 'erase'];
const TZ_PLAIN = Object.freeze({ op: 'stitch', thread: 0 });      // a Tatreez stroke that says nothing: a stitch in the first thread
const tzIdx = v => Number.isInteger(v) && v >= 0 && v < 4096;
const tzHex = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);
// a motif as a stroke carries it: only what compose and the chart need (cells, stitches, threads, rhythm, joins), checked
function tzMotifCopy(o) {
  const m = typeof TGTatreez !== 'undefined' && TGTatreez.cleanMotif(o);
  if (!m) return null;
  const out = { w: m.w, h: m.h, cells: m.cells.slice(0, 40000).map(c => c.slice()), sym: m.sym, repeat: m.repeat.slice() };
  if (typeof m.id === 'string') out.id = m.id.slice(0, 80);
  if (typeof m.name === 'string') out.name = m.name.slice(0, 80);
  if (m.back && m.back.length) out.back = m.back.slice(0, 4000).map(b => b.slice());
  out.threads = (Array.isArray(m.threads) ? m.threads : []).slice(0, 64).map(t => {
    const r = { color: tzHex(t && t.color) || TZ_RED };
    if (t && typeof t.code === 'string') r.code = t.code.slice(0, 40);
    if (t && typeof t.name === 'string') r.name = t.name.slice(0, 80);
    return r;
  });
  if (Array.isArray(m.joins)) out.joins = m.joins.filter(j => j && ['l', 'r', 't', 'b'].includes(j.side) && Number.isInteger(j.at)).slice(0, 64)
    .map(j => ({ side: j.side, at: j.at, kind: typeof j.kind === 'string' ? j.kind.slice(0, 80) : '' }));
  return out;
}
// st.tz as read from a file (cleanStrokes): null when it is not one
function tzClean(z) {
  if (!z || typeof z !== 'object' || !TZ_OPS.includes(z.op)) return null;
  const o = { op: z.op };
  if (typeof z.motif === 'string') o.motif = z.motif.slice(0, 80);
  if ([90, 180, 270].includes(+z.rot)) o.rot = +z.rot;
  if (z.flip) o.flip = true;
  if (z.free) o.free = true;
  if (z.gap !== undefined && Number.isFinite(+z.gap)) o.gap = clamp(Math.round(+z.gap), 0, 20);
  if (tzIdx(z.thread)) o.thread = z.thread;
  else if (Array.isArray(z.thread) && z.thread.length <= 64 && z.thread.every(tzIdx)) o.thread = z.thread.slice();
  if (z.m) { const m = tzMotifCopy(z.m); if (m) o.m = m; }
  const cellOk = c => Array.isArray(c) && Number.isInteger(c[0]) && Number.isInteger(c[1]);
  if (Array.isArray(z.cells)) o.cells = z.cells.filter(cellOk).slice(0, 200000).map(c => [c[0], c[1], tzIdx(c[2]) ? c[2] : 0, c[3] === '/' || c[3] === '\\' ? c[3] : 'x']);
  if (Array.isArray(z.at) && z.at.length === 2 && z.at.every(v => Number.isInteger(v) && Math.abs(v) < 1e6)) o.at = z.at.slice();      // (a fill's lattice moved by a turn: › countable transforms)
  if (Array.isArray(z.edits)) o.edits = z.edits.filter(cellOk).slice(0, 200000).map(e => [e[0], e[1], tzIdx(e[2]) ? e[2] : null]);
  if (z.text && typeof z.text === 'object') {
    const t = z.text, r = { s: typeof t.s === 'string' ? t.s.slice(0, 2000) : '' };
    if (typeof t.family === 'string') r.family = t.family.slice(0, 200);
    if (typeof t.style === 'string') r.style = t.style.slice(0, 80);
    if (Number.isInteger(t.rows) && t.rows > 0) r.rows = Math.min(t.rows, 500);
    o.text = r;
  }
  return o;
}

/* ---------------- threads ---------------- */
// the layer's thread list (the chart's key); one red to begin with
function tzThreads(l) {
  if (!Array.isArray(l.tzThreads) || !l.tzThreads.length) l.tzThreads = TZ_THREADS0.map(t => ({ ...t }));
  return l.tzThreads;
}
const tzRgb = c => { const h = tzHex(c) || TZ_RED; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; };
// the layer's thread for a colour (a hex, or a thread { color, code?, name? }): the same within RGB distance 12, else added
function tzMatchThread(l, color) {
  const th = tzThreads(l), src = color && typeof color === 'object' ? color : { color }, c = tzRgb(src.color);
  for (let t = 0; t < th.length; t++) { const q = tzRgb(th[t].color); if (Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) <= 12) return t; }
  const add = { color: tzHex(src.color) || TZ_RED };
  if (typeof src.code === 'string') add.code = src.code;
  if (typeof src.name === 'string') add.name = src.name;
  th.push(add);
  return th.length - 1;
}
defineLook('tzThreads', { clean: v => {
  if (!Array.isArray(v)) return undefined;
  const out = v.filter(t => t && tzHex(t.color)).slice(0, 256).map(t => {
    const r = { color: tzHex(t.color) };
    if (typeof t.code === 'string') r.code = t.code.slice(0, 40);
    if (typeof t.name === 'string') r.name = t.name.slice(0, 80);
    return r;
  });
  return out.length ? out : undefined;
} });

/* ---------------- a stroke let go ---------------- */
// From finishStroke, first thing, for a Tatreez stroke: its points stay as drawn (rounded; no smoothing, no magnet), and
// st.tz says what it is, from what is in hand and the gesture: Alt erases; a motif in hand fills a closed stroke (its ends
// within 1.5 cells, at least 3 cells long) or is placed where the stroke ends (Shift: off the fill's rhythm); with
// none in hand the line is stitched in the current thread. mods: { alt, shift } (default: the keys of the press, else
// the keys held now).
function tzFinish(st, raw, mods = TZ_PRESS.on ? { ...TZ_PRESS } : TZ_KEYS) {
  TZ_PRESS.on = false;
  const l = G(), gw = l && tzGrid(l);
  if (gw) st.w = gw;      // (every Tatreez stroke of a layer is on its first one's grid)
  const f3 = handRound(st.w), w = st.w;
  st.pts = (raw || []).flatMap(q => [f3(q.x), f3(q.y)]);
  delete st.s; delete st.nib; delete st.a; delete st.pr; delete st.fin;
  const P = st.pts, n = P.length >> 1;
  let len = 0; for (let k = 2; k < P.length; k += 2) len += Math.hypot(P[k] - P[k - 2], P[k + 1] - P[k - 1]);
  const closed = n >= 3 && Math.hypot(P[P.length - 2] - P[0], P[P.length - 1] - P[1]) <= 1.5 * w && len >= 3 * w;
  const m = TZ.motif && tzMotifCopy(TZ.motif);
  let tz;
  if (mods && mods.alt) tz = { op: 'erase' };
  else if (m) {
    tz = { op: closed ? 'fill' : 'place', m };
    if (m.id) tz.motif = m.id;
    if ([90, 180, 270].includes(TZ.rot)) tz.rot = TZ.rot;
    if (TZ.flip) tz.flip = true;
    if (l) tz.thread = (m.threads.length ? m.threads : TZ_THREADS0).map(t => tzMatchThread(l, t));
    if (tz.op === 'place' && mods && mods.shift) tz.free = true;
    tzProjKeep(TZ.motif);
  } else tz = { op: 'stitch', thread: tzIdx(TZ.thread) ? TZ.thread : 0 };
  st.tz = tz;
  if (TZB && l && tzBuildTake(st, l)) return true;      // (inside the builder's frame: the builder's motif takes it, app-tatreez.js › the symmetry builder)
  if (l) tzTextTake(st, l);      // (inside a typed text's box: edits on it, › typed letters)
  return true;
}

/* ---------------- the piece ---------------- */
// { cells: Map 'i,j' → { t, s, from }, fills, ink, w, bounds } of a layer or glyph; from: the stroke's index in g.strokes.
// Kept per layer by its Tatreez strokes and threads. The stroke still in the hand (drag.st, no st.tz yet) shows what
// letting it go will do (tzHandTz): Alt (the press's) an erase, a motif in hand nothing (the cell cursor shows the motif;
// it is placed or fills when let go), else a stitch in the thread in hand; any other without st.tz a stitch in thread 0
// (TZ_PLAIN, as cleanStrokes reads it).
// TZ_STATS.made counts the pieces composed (the regression scene checks a paint does not compose again).
const TZ_KEPT = new WeakMap(), TZ_STATS = { made: 0 };
function tzPiece(g) {
  const all = (g && g.strokes) || [], w = tzGrid(g);
  const hand = typeof drag !== 'undefined' && drag && drag.st, inHand = st => (st === hand ? tzHandTz() : TZ_PLAIN);
  const key = JSON.stringify([w, all.map(st => (tzIs(st) ? [st.pts, st.tz || inHand(st)] : 0)), g && g.tzThreads || 0]), kept = TZ_KEPT.get(g);
  if (kept && kept.key === key) return kept;
  TZ_STATS.made++;
  const strokes = all.map(st => { if (!tzIs(st)) return { pts: [] }; if (st.tz) return st; const z = inHand(st); return z.op === 'none' ? { pts: [] } : { pts: st.pts, w: st.w, tz: z }; });
  const { cells, fills } = w ? TGTatreez.compose(strokes, w) : { cells: new Map(), fills: [] };
  let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
  for (const k of cells.keys()) { const c = k.indexOf(','), i = +k.slice(0, c), j = +k.slice(c + 1); if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
  const out = { key, w, cells, fills, ink: w ? TGTatreez.inkOf(cells, w) : [], bounds: i0 <= i1 ? [i0 * w, j0 * w, (i1 + 1) * w, (j1 + 1) * w] : null };
  if (g) TZ_KEPT.set(g, out);
  return out;
}
// what the stroke in hand shows while it is drawn: what tzFinish will make of it (the press's keys, else those held now)
function tzHandTz() {
  const mods = TZ_PRESS.on ? TZ_PRESS : TZ_KEYS;
  if (mods.alt) return { op: 'erase' };
  if (TZ.motif) return { op: 'none' };
  return { op: 'stitch', thread: tzIdx(TZ.thread) ? TZ.thread : 0 };
}
// [x0, y0, x1, y1] of the cells in design units, or null
const tzBounds = l => tzPiece(l).bounds;

/* ---------------- the look: Chart or Stitched ---------------- */
// l.tzLook = { look, cloth, clothColor, strands, sheen, light, margin }: only what differs from TZ_LOOK0 is kept. Chart: a
// square per cell (tzChartPaint). Stitched: floss on cloth (tzStitchPaint, app-tatreez-stitch.js).
const TZ_LOOK0 = { look: 'chart', cloth: 'linen', clothColor: '#efe6d2', strands: 2, sheen: 0.5, light: 135, margin: 2 };
const TZ_LOOKS = [['chart', 'Chart'], ['stitched', 'Stitched']], TZ_CLOTHS = [['linen', 'Linen'], ['aida', 'Aida']];
const tzLookOf = l => ({ ...TZ_LOOK0, ...((l && l.tzLook) || {}) });
// [x0, y0, x1, y1] of what the layer paints of its piece, or null: its cells; in the Stitched look grown by the cloth's
// margin (in cells; with none, by the 15 % a stitch may swell past its cell). inkBounds and layerBox (app-design.js) read it.
function tzShownBounds(l, P = tzPiece(l)) {
  const b = P.bounds, lk = tzLookOf(l);
  if (!b || lk.look !== 'stitched') return b;
  const m = (lk.margin || 0.15) * P.w;
  return [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
}
function tzLookClean(v) {
  if (!v || typeof v !== 'object') return undefined;
  const o = {}, int = (x, lo, hi) => (Number.isFinite(+x) && x !== null && x !== '' ? Math.min(hi, Math.max(lo, Math.round(+x))) : undefined);
  if (TZ_LOOKS.some(q => q[0] === v.look)) o.look = v.look;
  if (TZ_CLOTHS.some(q => q[0] === v.cloth)) o.cloth = v.cloth;
  if (typeof v.clothColor === 'string' && /^#[0-9a-f]{6}$/i.test(v.clothColor)) o.clothColor = v.clothColor.toLowerCase();
  const st = int(v.strands, 1, 3), li = int(v.light, 0, 359), ma = int(v.margin, 0, 20);
  if (st !== undefined) o.strands = st;
  if (li !== undefined) o.light = li;
  if (ma !== undefined) o.margin = ma;
  if (Number.isFinite(+v.sheen) && v.sheen !== null && v.sheen !== '') o.sheen = Math.min(1, Math.max(0, +v.sheen));
  return Object.keys(o).length ? o : undefined;
}
// a setting changed (no undo step: the caller's): what equals the default is not kept
function tzLookSet(l, o) {
  const m = { ...(l.tzLook || {}), ...o };
  for (const k of Object.keys(m)) if (m[k] === TZ_LOOK0[k]) delete m[k];
  const c = tzLookClean(m);
  if (c) l.tzLook = c; else delete l.tzLook;
}
// the two canvas / layer menu rows, ticked by the current look: one undo step each
function tzLookRows(l) {
  if (!tzOn(l) || l.locked) return [];
  const cur = tzLookOf(l).look;
  return TZ_LOOKS.map(([id, name]) => ({ label: 'Look: ' + name.toLowerCase(), checked: cur === id, run: () => { if (cur === id) return; checkpoint(); tzLookSet(l, { look: id }); glyphChanged(); scheduleSave(); renderProps(); } }));
}
// Properties › Tatreez: the look and its cloth and thread settings (compact: a row each, the stitched ones only in that look)
function tzLookProps(l) {
  const lk = () => tzLookOf(l), set = o => { tzLookSet(l, o); glyphChanged(); };
  const rows = [pSelect('look', 'Look: Chart (a square per cell) or Stitched (floss on cloth)', TZ_LOOKS, () => lk().look, v => set({ look: v }))];
  if (lk().look !== 'stitched') return rows;
  const sl = (icon, title, min, max, step, k, fmt) => pSlider(icon, title, min, max, step, () => lk()[k], v => set({ [k]: v }), fmt);
  rows.push(pSelect('bg', 'Cloth: linen (an even weave) or aida (a block weave with holes)', TZ_CLOTHS, () => lk().cloth, v => set({ cloth: v })),
    pRow('colour', 'Cloth colour', pColor(() => lk().clothColor, v => set({ clothColor: v }), 'Cloth colour')),
    sl('width', 'Strands: how many strands of floss', 1, 3, 1, 'strands'),
    sl('light', 'Sheen: how much the floss shines', 0, 1, 0.05, 'sheen', v => Math.round(v * 100) + '%'),
    sl('lightdir', 'Light: the direction it comes from, in degrees', 0, 359, 1, 'light', v => v + '°'),
    sl('canvas', 'Margin: cloth left round the piece, in cells', 0, 20, 1, 'margin'));
  return rows;
}

function tzPaint(c, l) {
  const lk = tzLookOf(l);
  return lk.look === 'stitched' && typeof tzStitchPaint === 'function' ? tzStitchPaint(c, l, lk) : tzChartPaint(c, l);
}

/* ---------------- the Chart look ---------------- */
// grid line n of a piece `last` cells across (0: its first edge): bold every 10 and at the far edge
const tzBoldLine = (n, last) => n % 10 === 0 || n === last;
// Painted into c in the layer's units (from the ink kind's paint, in place of the plain ink fill): each cell a square of
// its thread's colour, inset half a screen pixel (a half stitch: a bar along its slant); thin grid lines over the piece
// once a cell is 6 screen pixels or more, bold every 10 cells counted from the piece's own first cell and at its far edge,
// as the printed chart counts them (tzBoldLine, app-tatreez-chart.js's grid). Other brushes' strokes:
// plain ink on top, as the Wildstyle look draws them.
// the chart's lines, each to line(bold, x0, y0, x1, y1)
function tzGridLines({ w, bounds: [x0, y0, x1, y1] }, line) {
  const nx = Math.round((x1 - x0) / w), ny = Math.round((y1 - y0) / w);
  for (let n = 0; n <= nx; n++) line(tzBoldLine(n, nx), x0 + n * w, y0, x0 + n * w, y1);
  for (let n = 0; n <= ny; n++) line(tzBoldLine(n, ny), x0, y0 + n * w, x1, y0 + n * w);
}
function tzChartPaint(c, l) {
  const P = tzPiece(l), w = P.w;
  if (w && P.cells.size) {
    const t = c.getTransform(), k = Math.hypot(t.a, t.b) || 1, ins = Math.min(0.5 / k, w * 0.25);
    const th = Array.isArray(l.tzThreads) && l.tzThreads.length ? l.tzThreads : TZ_THREADS0, colOf = v => (th[v.t] || th[0]).color;
    const full = new Map(), half = new Map(), path = (m, col) => { let p = m.get(col); if (!p) m.set(col, p = new Path2D()); return p; };
    for (const [key, v] of P.cells) {
      const ci = key.indexOf(','), x = +key.slice(0, ci) * w, y = +key.slice(ci + 1) * w;
      if (v.s === '/') { const p = path(half, colOf(v)); p.moveTo(x + ins, y + w - ins); p.lineTo(x + w - ins, y + ins); }
      else if (v.s === '\\') { const p = path(half, colOf(v)); p.moveTo(x + ins, y + ins); p.lineTo(x + w - ins, y + w - ins); }
      else path(full, colOf(v)).rect(x + ins, y + ins, w - 2 * ins, w - 2 * ins);
    }
    for (const [col, p] of full) { c.fillStyle = col; c.fill(p); }
    if (half.size) { c.lineWidth = w * 0.3; c.lineCap = 'butt'; for (const [col, p] of half) { c.strokeStyle = col; c.stroke(p); } }
    if (w * k >= 6) {
      const thin = new Path2D(), bold = new Path2D();
      tzGridLines(P, (far, a, b, x, y) => { const p = far ? bold : thin; p.moveTo(a, b); p.lineTo(x, y); });
      c.lineCap = 'butt';
      c.lineWidth = 1 / k; c.strokeStyle = 'rgba(0, 0, 0, 0.14)'; c.stroke(thin);
      c.lineWidth = 1.6 / k; c.strokeStyle = 'rgba(0, 0, 0, 0.42)'; c.stroke(bold);
    }
  }
  tzRestPaint(c, l);
}
// other brushes' strokes on a Tatreez layer: plain ink in the layer's colour, on top (both looks)
function tzRestPaint(c, l) {
  const rest = (l.strokes || []).filter(st => !tzIs(st));
  if (rest.length || (l.paths || []).length || (l.cells && l.cells.size)) {
    const p = new Path2D(toD(buildContours({ ...l, strokes: rest })));
    c.fillStyle = l.color || '#111111'; c.fill(p, 'nonzero');
  }
}

/* ----- the piece as shapes: SVG, PDF, Copy as SVG, the Layers thumbnail, clipping and masks ----- */
// The cells as SVG path data, one per thread colour (Map colour → d): a full cross its whole square, a half stitch its bar
// (0.3 w wide, corner to corner, as tzPaint strokes it), every part clockwise on the page so a nonzero fill joins them.
// Other brushes' strokes on the layer: tzRestD, in the layer's colour (on top, as tzPaint draws them).
// ins: each in from its cell's edge by so much, as the Chart look paints it
function tzCellDs(l, ins = 0) {
  const P = tzPiece(l), w = P.w, out = new Map();
  if (!w || !P.cells.size) return out;
  const th = Array.isArray(l.tzThreads) && l.tzThreads.length ? l.tzThreads : TZ_THREADS0, f = v => String(Math.round(v * 10000) / 10000);
  const parts = new Map(), add = (col, s) => { let a = parts.get(col); if (!a) parts.set(col, a = []); a.push(s); };
  const bar = (x0, y0, x1, y1) => {
    const h = 0.15 * w, d = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / d * h, ny = (x1 - x0) / d * h;
    let q = [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]];
    let a = 0; for (let k = 0; k < 4; k++) { const p = q[k], r = q[(k + 1) % 4]; a += p[0] * r[1] - r[0] * p[1]; }
    if (a < 0) q = q.reverse();
    return 'M' + q.map(p => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z';
  };
  for (const [key, v] of P.cells) {
    const ci = key.indexOf(','), x = +key.slice(0, ci) * w, y = +key.slice(ci + 1) * w, col = (th[v.t] || th[0]).color;
    if (v.s === '/') add(col, bar(x, y + w, x + w, y));
    else if (v.s === '\\') add(col, bar(x, y, x + w, y + w));
    else add(col, `M${f(x + ins)} ${f(y + ins)}h${f(w - 2 * ins)}v${f(w - 2 * ins)}h${f(2 * ins - w)}Z`);
  }
  for (const [col, a] of parts) out.set(col, a.join(''));
  return out;
}
function tzRestD(l) {
  const rest = (l.strokes || []).filter(st => !tzIs(st));
  return rest.length || (l.paths || []).length || (l.cells && l.cells.size) ? toD(buildContours({ ...l, strokes: rest })) : '';
}
// the whole layer as one outline: SVG's path for outlines and clip paths (app-design.js's ink kind, svgPath), masks
const tzSvgD = l => [...tzCellDs(l).values(), tzRestD(l)].join('');
// the layer as paths in its threads (svgInk, app-svg.js, in place of one fill in the layer's colour)
function tzSvgFill(l, esc) {
  const out = [], P = tzPiece(l), f = v => String(Math.round(v * 10000) / 10000), grid = P.w * Z100 >= 6 && P.cells.size;
  for (const [col, d] of tzCellDs(l, grid ? 0.5 / Z100 : 0)) out.push(`<path d="${d}" fill="${esc(col)}" fill-rule="nonzero"/>`);
  // (its lines, as thick as at 100 %, where they show on the canvas at that size)
  if (grid) {
    let thin = '', bold = '';
    tzGridLines(P, (far, a, b, x, y) => { const d = `M${f(a)} ${f(b)}L${f(x)} ${f(y)}`; if (far) bold += d; else thin += d; });
    out.push(`<path d="${thin}" fill="none" stroke="#000000" stroke-opacity="0.14" stroke-width="${f(1 / Z100)}"/>`, `<path d="${bold}" fill="none" stroke="#000000" stroke-opacity="0.42" stroke-width="${f(1.6 / Z100)}"/>`);
  }
  const r = tzRestD(l);
  if (r) out.push(`<path d="${r}" fill="${esc(l.color || '#111111')}" fill-rule="nonzero"/>`);
  return out;
}

/* ---------------- the motif library ---------------- */
// Every motif that can be put in hand: the user's own (IndexedDB typegen-tatreez, store motifs, read at boot), the open
// project's (font.tatreez.motifs), then the built-ins (TZ_MOTIFS); one per id, the first found wins.
const TZ_CATS = [['stars', 'Stars'], ['trees', 'Trees and plants'], ['birds', 'Birds'], ['borders', 'Borders'], ['fillers', 'Fillers'], ['mine', 'Mine'], ['none', 'Plain stitch']];
let TZ_USER = [];
function tzUserLoad() {
  if (typeof indexedDB === 'undefined') return Promise.resolve([]);
  return new Promise(done => {
    let r;
    try { r = indexedDB.open('typegen-tatreez', 1); } catch (e) { done([]); return; }
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('motifs')) r.result.createObjectStore('motifs', { keyPath: 'id' }); };
    r.onerror = () => done([]);
    r.onsuccess = () => {
      const db = r.result;
      try {
        const q = db.transaction('motifs').objectStore('motifs').getAll();
        q.onsuccess = () => { TZ_USER = (q.result || []).filter(m => m && typeof m.id === 'string' && TGTatreez.cleanMotif(m)); db.close(); done(TZ_USER); };
        q.onerror = () => { db.close(); done([]); };
      } catch (e) { db.close(); done([]); }
    };
  });
}
tzUserLoad();
function tzLibrary() {
  const seen = new Set(), out = [];
  const proj = typeof font !== 'undefined' && font && font.tatreez && Array.isArray(font.tatreez.motifs) ? font.tatreez.motifs : [];
  for (const [list, own] of [[TZ_USER, true], [proj, true], [typeof TZ_MOTIFS !== 'undefined' ? TZ_MOTIFS : [], false]])
    for (const m0 of list) {
      const m = m0 && typeof m0.id === 'string' && !seen.has(m0.id) && TGTatreez.cleanMotif(m0);
      if (!m) continue;
      seen.add(m.id);
      if (own && !m.source) m.source = 'user';
      out.push(m);
    }
  return out;
}
// the project's own motifs, as a file holds them (app.js load): cleaned, with an id, one per id
function tzProjClean(o) {
  if (!o || !Array.isArray(o.motifs)) return undefined;
  const seen = new Set(), motifs = [];
  for (const m0 of o.motifs.slice(0, 1000)) { const m = TGTatreez.cleanMotif(m0); if (m && typeof m.id === 'string' && !seen.has(m.id)) { seen.add(m.id); motifs.push(m); } }
  return motifs.length ? { motifs } : undefined;
}
// a motif of the user's put on a layer: the project keeps a copy, so the file carries it (another browser has no IndexedDB copy)
function tzProjKeep(m) {
  if (!m || typeof m.id !== 'string' || !tzMine(m)) return;
  const c = TGTatreez.cleanMotif(m);
  if (!c) return;
  if (!font.tatreez || !Array.isArray(font.tatreez.motifs)) font.tatreez = { motifs: [] };
  const L = font.tatreez.motifs, at = L.findIndex(x => x.id === c.id);
  if (at >= 0) L[at] = c; else L.push(c);
}
const tzMine = m => m.source === 'user' || m.source === 'photo';
const tzInCat = cat => (cat === 'none' ? [] : tzLibrary().filter(m => (cat === 'mine' ? tzMine(m) : m.cat === cat)));
// the category in hand: the one last picked while the motif in hand is in it, else the motif's own
function tzCatNow() {
  if (!TZ.motif) return TZ.cat || 'none';
  if (TZ.cat && TZ.cat !== 'none' && tzInCat(TZ.cat).some(m => m.id === TZ.motif.id)) return TZ.cat;
  return tzMine(TZ.motif) ? 'mine' : TZ_CATS.some(c => c[0] === TZ.motif.cat) ? TZ.motif.cat : 'mine';
}
// a motif's cells as a 32 x 32 SVG picture (a list entry's icon, the strip's chip)
function tzIcon(m) {
  if (!m) return '<path d="M9 9 L23 23 M23 9 L9 23" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>';
  const s = 28 / Math.max(m.w, m.h), ox = (32 - m.w * s) / 2, oy = (32 - m.h * s) / 2, f = v => +v.toFixed(2);
  return '<path fill="currentColor" d="' + (m.cells || []).map(c => `M${f(ox + c[0] * s)} ${f(oy + c[1] * s)}h${f(s)}v${f(s)}h${f(-s)}z`).join('') + '"/>';
}
// the Switcher's picture of a motif: its cells in their threads on white, a faint grid
function tzPreview(cvs, m) {
  const g = cvs.getContext('2d'), W = cvs.width, H = cvs.height;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const mc = m ? TGTatreez.motifCells(m, 0, false) : { w: 7, h: 1, cells: [0, 1, 2, 3, 4, 5, 6].map(i => [i, 0, 0, 'x']) };
  const s = Math.max(1, Math.floor(Math.min((W - 24) / mc.w, (H - 24) / mc.h, 18))), x0 = Math.round((W - mc.w * s) / 2), y0 = Math.round((H - mc.h * s) / 2);
  const th = (m && m.threads && m.threads.length ? m.threads : TZ_THREADS0);
  g.strokeStyle = 'rgba(0, 0, 0, 0.08)'; g.lineWidth = 1; g.beginPath();
  for (let i = 0; i <= mc.w; i++) { g.moveTo(x0 + i * s + 0.5, y0); g.lineTo(x0 + i * s + 0.5, y0 + mc.h * s); }
  for (let j = 0; j <= mc.h; j++) { g.moveTo(x0, y0 + j * s + 0.5); g.lineTo(x0 + mc.w * s, y0 + j * s + 0.5); }
  g.stroke();
  for (const c of mc.cells) {
    g.fillStyle = (th[c[2]] || th[0]).color;
    if (c[3] === 'x') g.fillRect(x0 + c[0] * s + 1, y0 + c[1] * s + 1, s - 1, s - 1);
    else { g.strokeStyle = g.fillStyle; g.lineWidth = Math.max(1, s * 0.3); g.beginPath(); const a = x0 + c[0] * s, b = y0 + c[1] * s;
      if (c[3] === '/') { g.moveTo(a, b + s); g.lineTo(a + s, b); } else { g.moveTo(a, b); g.lineTo(a + s, b + s); } g.stroke(); }
  }
}
// what in hand changed: the strip, the cursor
function tzHandChanged() { if (typeof syncBar === 'function') syncBar(); tzCursorDraw(TZ_CUR.p); }

/* ---------------- the Switcher ---------------- */
// Hold Tab with the Tatreez brush: the categories; Shift + Tab: the motifs of the one in hand. Picking puts it in hand.
function tzHudOpen(sub) {
  if (tool !== 'brush' || !tzBrush(brushId())) return false;
  const keys = 'scroll to switch<br><kbd>Tab</kbd> category &nbsp; <kbd>Shift</kbd><kbd>Tab</kbd> motif', cat = tzCatNow();
  const catName = (TZ_CATS.find(c => c[0] === cat) || TZ_CATS[6])[1];
  if (!sub) {
    const list = TZ_CATS.map(([id, name]) => { const ms = tzInCat(id);
      return [id, name, id === 'none' ? 'No motif in hand: the line is stitched cell by cell in the thread in hand.' : ms.length ? ms.length + (ms.length === 1 ? ' motif' : ' motifs') + '. Shift + Tab for them.' : 'None yet.', tzIcon(id === 'none' ? null : ms[0])]; });
    wingHud = { key: 'tzcat', title: 'Motifs', list, g: 'tatreez', keys, ready: () => true, preview: (cvs, id) => tzPreview(cvs, id === 'none' ? null : tzInCat(id)[0] || null),
      idx: Math.max(0, list.findIndex(x => x[0] === cat)),
      pick: id => { TZ.cat = id; const ms = tzInCat(id); if (!TZ.motif || !ms.some(m => m.id === TZ.motif.id)) TZ.motif = ms[0] || null; hudPicked(); tzHandChanged(); } };
  } else {
    const ms = tzInCat(cat);
    const list = ms.length ? ms.map(m => [m.id, m.name || m.id, m.region || '', tzIcon(m)])
      : [['', cat === 'none' ? 'Plain stitch' : 'No motifs', cat === 'none' ? 'No motif in hand. Press Shift for the categories.' : catName + ' has none yet.', tzIcon(null)]];
    wingHud = { key: 'tzmotif', title: catName, list, g: 'tatreez', keys, ready: () => true, preview: (cvs, id) => tzPreview(cvs, ms.find(m => m.id === id) || null),
      idx: Math.max(0, list.findIndex(x => TZ.motif && x[0] === TZ.motif.id)),
      pick: id => { const m = ms.find(x => x.id === id); if (!m) return; TZ.motif = m; TZ.cat = cat; hudPicked(); tzHandChanged(); } };
  }
  wingHud.cats = [['tzcat', 'Category', () => tzHudOpen(false)], ['tzmotif', 'Motif', () => tzHudOpen(true)]];
  wingHudDraw();
  return true;
}

/* ---------------- keys while the brush is in hand ---------------- */
// R turns the motif in hand a quarter, Shift R flips it, Esc puts it down (then closes the motif builder). Only with the Tatreez brush (or the Line
// tool with it) in hand; otherwise R / Shift R / Esc keep their own meaning.
const tzInHand = () => (tool === 'brush' || tool === 'line') && tzBrush(brushId());
addEventListener('keydown', e => {
  if (!tzInHand() || wingHud || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches?.('input, select, textarea, [contenteditable], [contenteditable] *') || document.querySelector('dialog[open]')) return;
  const own = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key.toLowerCase() === 'r') {
    own();
    if (e.repeat) return;
    if (e.shiftKey) TZ.flip = !TZ.flip; else TZ.rot = ((TZ.rot | 0) + 90) % 360;
    tzHandChanged();
  } else if (e.key === 'Escape' && TZ.motif) { own(); TZ.motif = null; tzHandChanged(); }
  else if (e.key === 'Escape' && TZB && $('#pop').hidden && $('#help').hidden && !drag) { own(); tzBuildDone(); }      // (as Done: what was stitched stays)
}, true);
// the keys a press had (finishStroke has no event; Alt or Shift let go mid-drag still count)
cv.addEventListener('pointerdown', e => { if (tzInHand() && e.button === 0) Object.assign(TZ_PRESS, { on: true, alt: e.altKey, shift: e.shiftKey }); }, true);

/* ---------------- the cell cursor ---------------- */
// Drawn on a canvas of its own over the design (as cueCv): the cell under the pointer, or the motif in hand's outline in
// cells, turned and flipped as it will be placed; a small cross at the pointer. Below 4 screen px a cell, nothing: the
// plain dot cursor shows (canvasCursor asks tzCursorOn).
const tzCv = document.createElement('canvas');
tzCv.id = 'tzCv'; tzCv.setAttribute('aria-hidden', 'true');
cv.after(tzCv);
const TZ_CUR = { p: null };
function tzCursorFrame() {
  const g = G(), w = tzGrid(g) || ui.brushW, m = lettering() && active ? LT.matrix(active) : [1, 0, 0, 1, 0, 0];
  return { w, m, k: view.z * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) };
}
const tzCursorOn = () => tzInHand() && !in3d() && (({ w, k }) => w * k >= 4)(tzCursorFrame());
function tzCursorDraw(p) {
  TZ_CUR.p = p || null;
  if (tzCv.width !== cv.width || tzCv.height !== cv.height) { tzCv.width = cv.width; tzCv.height = cv.height; }
  const g = tzCv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, tzCv.width, tzCv.height);
  if (TZB) tzBuildPaint(g);      // (the builder's frame, the wedge drawn in: below)
  if (!p || !tzCursorOn() || (drag && drag.k === 'size')) return;
  const { w, m, k } = tzCursorFrame(), [ci, cj] = TGTatreez.cellOf(p.x, p.y, w);
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.translate(view.x, view.y); g.scale(view.z, view.z); g.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
  const path = new Path2D();
  if (TZ.motif) {
    const mc = TGTatreez.motifCells(TZ.motif, TZ.rot, TZ.flip), ox = ci - (mc.w >> 1), oy = cj - (mc.h >> 1), on = new Set(mc.cells.map(c => c[0] + ',' + c[1]));
    const fill = new Path2D();
    for (const [i, j] of mc.cells) {          // the outline: each cell edge with no cell beyond it
      const x = (ox + i) * w, y = (oy + j) * w;
      fill.rect(x, y, w, w);
      if (!on.has(i + ',' + (j - 1))) { path.moveTo(x, y); path.lineTo(x + w, y); }
      if (!on.has(i + ',' + (j + 1))) { path.moveTo(x, y + w); path.lineTo(x + w, y + w); }
      if (!on.has((i - 1) + ',' + j)) { path.moveTo(x, y); path.lineTo(x, y + w); }
      if (!on.has((i + 1) + ',' + j)) { path.moveTo(x + w, y); path.lineTo(x + w, y + w); }
    }
    const th = TZ.motif.threads && TZ.motif.threads.length ? TZ.motif.threads : TZ_THREADS0;
    g.globalAlpha = 0.3; g.fillStyle = th[0].color; g.fill(fill); g.globalAlpha = 1;
  } else path.rect(ci * w, cj * w, w, w);
  g.lineCap = 'square';
  g.lineWidth = 3 / k; g.strokeStyle = 'rgba(255, 255, 255, 0.9)'; g.stroke(path);
  g.lineWidth = 1 / k; g.strokeStyle = '#111'; g.stroke(path);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);       // the cross at the pointer, in screen px
  const X = Math.round(p.sx) + 0.5, Y = Math.round(p.sy) + 0.5, cross = new Path2D();
  cross.moveTo(X - 4, Y); cross.lineTo(X + 4, Y); cross.moveTo(X, Y - 4); cross.lineTo(X, Y + 4);
  g.lineWidth = 3; g.strokeStyle = 'rgba(255, 255, 255, 0.9)'; g.stroke(cross);
  g.lineWidth = 1; g.strokeStyle = '#111'; g.stroke(cross);
}
cv.addEventListener('pointermove', e => { if (tzInHand() || TZ_CUR.p) tzCursorDraw(tzInHand() ? gpos(e) : null); });
cv.addEventListener('pointerleave', () => tzCursorDraw(null));
cv.addEventListener('wheel', e => { if (TZ_CUR.p) requestAnimationFrame(() => tzCursorDraw(gpos(e))); }, { passive: true });

/* ---------------- threads on the strip ---------------- */
// The brush status strip: the motif in hand (a chip of every motif) and the thread in hand, whose chip opens #tzThreads:
// the layer's threads, a row each (swatch: the colour picker; code; name), + to add one; a click on a row puts it in
// hand. A colour change is one undo step and recolours every cell in that thread (cells name their thread by index).
const tzLayer = () => { const l = G(); return l && Array.isArray(l.strokes) ? l : null; };
function tzThreadAdd(l, t) {
  checkpoint();
  const th = tzThreads(l), r = { color: tzHex(t && t.color) || '#1d4f9f' };
  if (t && typeof t.code === 'string' && t.code) r.code = t.code.slice(0, 40);
  if (t && typeof t.name === 'string' && t.name) r.name = t.name.slice(0, 80);
  th.push(r);
  glyphChanged();
  return th.length - 1;
}
let tzColourArmed = false;
// a thread's colour, code or name; live: one of a run of colour picks (one undo step until the run ends)
function tzThreadSet(l, i, props, live) {
  const th = tzThreads(l), t = th[i];
  if (!t) return;
  if (!live || !tzColourArmed) checkpoint();
  tzColourArmed = !!live;
  if ('color' in props && tzHex(props.color)) t.color = tzHex(props.color);
  for (const k of ['code', 'name']) if (k in props) { const v = String(props[k] || '').trim().slice(0, k === 'code' ? 40 : 80); if (v) t[k] = v; else delete t[k]; }
  if (live) draw(); else glyphChanged();
}
function tzThreadsEl() {
  const l = tzLayer(), box = document.createElement('div');
  box.id = 'tzThreads';
  const th = l ? tzThreads(l) : TZ_THREADS0;
  th.forEach((t, i) => {
    const row = document.createElement('div'), sw = document.createElement('input'), code = document.createElement('input'), name = document.createElement('input');
    row.className = 'tz-row' + (i === TZ.thread ? ' on' : '');
    row.title = 'Stitch in this thread';
    Object.assign(sw, { type: 'color', value: t.color, title: 'Colour' });
    Object.assign(code, { className: 'tz-code', value: t.code || '', placeholder: 'Code', title: 'Thread code (e.g. a DMC number)' });
    Object.assign(name, { className: 'tz-name', value: t.name || '', placeholder: 'Name', title: 'Thread name' });
    if (!l) sw.disabled = code.disabled = name.disabled = true;
    sw.addEventListener('input', () => { const L = tzLayer(); if (L) tzThreadSet(L, i, { color: sw.value }, true); });
    sw.addEventListener('change', () => { const L = tzLayer(); if (L) { tzColourArmed = false; glyphChanged(); } tzHandChanged(); });
    for (const [inp, k] of [[code, 'code'], [name, 'name']]) {
      inp.addEventListener('change', () => { const L = tzLayer(); if (L) tzThreadSet(L, i, { [k]: inp.value }); tzHandChanged(); });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
    }
    row.addEventListener('click', e => { if (e.target.closest('input')) return; TZ.thread = i; tzHandChanged(); });
    row.append(sw, code, name);
    box.append(row);
  });
  const add = document.createElement('button');
  add.className = 'tz-add'; add.textContent = '+ Add a thread'; add.disabled = !l;
  add.onclick = () => { const L = tzLayer(); if (!L) return; TZ.thread = tzThreadAdd(L, {}); tzHandChanged(); };
  box.append(add);
  return box;
}
// the strip's parts for the Tatreez brush (barControls, app-panels.js), and what makes it rebuild (syncBar)
function tzBarParts() {
  const l = tzLayer(), th = l && Array.isArray(l.tzThreads) && l.tzThreads.length ? l.tzThreads : TZ_THREADS0, t = th[TZ.thread] || th[0];
  const turn = (TZ.rot ? ' ' + TZ.rot + '°' : '') + (TZ.flip ? ' flipped' : '');
  return [
    { type: 'choice', title: 'Motif', options: [{ id: '', label: 'Plain stitch', svg: tzIcon(null) }, ...tzLibrary().map(m => ({ id: m.id, label: (m.name || m.id) + (TZ.motif && TZ.motif.id === m.id ? turn : ''), svg: tzIcon(m) }))],
      cur: TZ.motif ? TZ.motif.id : '', pick: id => { TZ.motif = tzLibrary().find(m => m.id === id) || null; TZ.cat = TZ.motif ? null : 'none'; tzHandChanged(); } },
    { type: 'el', chip: 'Thread', label: t.code || t.name || 'Thread ' + ((th.indexOf(t)) + 1), svg: `<rect x="5" y="5" width="22" height="22" rx="3" fill="${t.color}" stroke="currentColor" stroke-width="1.5"/>`, el: tzThreadsEl },
  ];
}
const tzBarKey = () => (tzBrush(brushId()) ? JSON.stringify([TZ.motif && TZ.motif.id, TZ.rot, TZ.flip, TZ.thread, (tzLayer() || {}).tzThreads || 0, tzLibrary().length]) : '');

/* ---------------- the symmetry builder ---------------- */
// Canvas menu (design mode, Tatreez brush) › Build motif…: a square frame of odd size (a centre cell) on the layer, right
// of the piece, and a symmetry. A stitch or erase stroke started inside the frame is taken by the builder (tzBuildTake,
// from tzFinish): its cells join the cells drawn so far (TZB.src, frame cells), and one place stroke of the layer (found by
// its motif id, TZB.id, so undo and redo keep it) carries symComplete of them as its motif, centred on the frame. One undo
// step per stroke (the press's). The cells outside the wedge are shaded on tzCv. The bar #tzBuildBar: size, symmetry,
// Save to library (tzBuildSave: IndexedDB and the project, under Mine), Done. tzBuildOpen(st) opens a placed motif again.
// TZB: { box: [i0, j0, w, h] in cells, sym, layer: id, stroke (the place stroke), sid (its st.id: found again after undo /
// redo, never by motif id, so one copy of a motif placed many times is the one edited), id (its motif id now), ids (every
// id the builder gave it), saveId (the library record Save writes), name, base (cells as opened: kept as they are), src
// (cells stitched here, mirrored by sym), srcKey }; frame cells [i, j, t, s]
let TZB = null;
const TZB_SYMS = [['none', 'None'], ['mirrorX', 'Mirror left-right'], ['mirrorY', 'Mirror top-bottom'], ['four', 'Four-way'], ['eight', 'Eight-way']];
const tzbOdd = n => { n = clamp(Math.round(+n || 15), 5, 41); return n % 2 ? n : n + 1 > 41 ? n - 1 : n + 1; };
const tzbLayer = () => (TZB && font.design && (font.design.layers || []).find(l => l.id === TZB.layer)) || null;
const tzbKey = c => c[0] + ',' + c[1];
const tzbNewId = () => 'tz-b-' + Date.now().toString(36) + (Math.random() * 1296 | 0).toString(36);
// the rhythm a saved motif's fills take, [across, down, half-drop] in cells: the one typed in the bar (TZB.repeat), else
// one cell more than what is stitched (the cut Save makes) each way
function tzbRepeat() {
  if (TZB && TZB.repeat) return TZB.repeat.slice();
  const m = TZB && TZB.stroke && TZB.stroke.tz && TZB.stroke.tz.m, n = TZB ? TZB.box[2] : 15, cut = TGTatreez.trimFrame(m ? m.cells : [], n, TZB ? TZB.sym : 'none');
  return [cut.w + 1, cut.h + 1, 0];
}
// the builder's stroke, read back into TZB (after an undo or redo the stroke is a new object, its motif maybe older).
// Undone to before the builder opened it (its motif is none the builder gave): the builder closes.
function tzBuildSync() {
  const l = tzbLayer();
  if (!TZB || !l) return null;
  const ok = st => tzIs(st) && st.tz && st.tz.op === 'place';
  let bs = TZB.stroke && l.strokes.includes(TZB.stroke) && ok(TZB.stroke) ? TZB.stroke : null;
  if (!bs && TZB.sid) bs = l.strokes.find(st => st.id === TZB.sid && ok(st)) || null;
  if (bs && !TZB.ids.has(bs.tz.motif)) { tzBuildDone(); return null; }
  TZB.stroke = bs;
  if (!bs) { if (TZB.srcKey) { TZB.src = []; TZB.base = []; TZB.srcKey = ''; } return null; }
  TZB.id = bs.tz.motif;
  const m = bs.tz.m, key = JSON.stringify(m.cells);
  if (key !== TZB.srcKey) {      // (changed behind the builder's back: undo, redo)
    const w = tzGrid(l), c = TGTatreez.cellOf(bs.pts[bs.pts.length - 2], bs.pts[bs.pts.length - 1], w), wasBase = new Set(TZB.base.map(tzbKey));
    TZB.box = [c[0] - (m.w >> 1), c[1] - (m.h >> 1), m.w, m.h];
    TZB.sym = m.sym; TZB.srcKey = key;
    TZB.base = m.cells.filter(x => wasBase.has(tzbKey(x))).map(x => x.slice());
    TZB.src = m.cells.filter(x => !wasBase.has(tzbKey(x))).map(x => x.slice());
    tzbBarSync();
  }
  return bs;
}
// the builder's motif written into its stroke (made from st when there is none yet): the stitched cells mirrored, then the
// cells it was opened with, as they are
function tzBuildApply(l, st) {
  const [i0, j0, n] = TZB.box, w = tzGrid(l) || ui.brushW, th = tzThreads(l);
  const cells = TGTatreez.symComplete(TZB.src.slice().reverse(), [n, n], TZB.sym), seen = new Set(cells.map(tzbKey));
  for (const c of TZB.base) if (!seen.has(tzbKey(c))) { seen.add(tzbKey(c)); cells.push(c.slice()); }
  const m = tzMotifCopy({ id: TZB.id, name: TZB.name || 'Motif', w: n, h: n, sym: TZB.sym, cells, threads: th, repeat: TZB.repeat ? TZB.repeat.slice() : [n + 1, n + 1, 0] });      // (a typed repeat stays in the stroke's copy: opened again, it is read back)
  if (!st.id) st.id = freshStrokeId();
  st.pts = [(i0 + (n >> 1) + 0.5) * w, (j0 + (n >> 1) + 0.5) * w];
  st.tz = { op: 'place', m, motif: TZB.id, free: true, thread: th.map((_, i) => i) };
  TZB.stroke = st; TZB.sid = st.id; TZB.ids.add(TZB.id); TZB.srcKey = JSON.stringify(m.cells);
  tzbBarSync();      // (the repeat's placeholder follows what is stitched)
}
// From tzFinish: a stitch or erase stroke begun inside the frame on the builder's layer becomes part of the motif
function tzBuildTake(st, l) {
  if (!TZB || l.id !== TZB.layer || !st.tz || (st.tz.op !== 'stitch' && st.tz.op !== 'erase')) return false;
  const [i0, j0, n] = TZB.box, w = tzGrid(l), P = st.pts, inF = (i, j) => i >= 0 && j >= 0 && i < n && j < n;
  if (!w || P.length < 2) return false;
  const c0 = TGTatreez.cellOf(P[0], P[1], w);
  if (!inF(c0[0] - i0, c0[1] - j0)) return false;
  const bs = tzBuildSync();
  if (!TZB) return false;      // (closed by the sync)
  const cells = [];
  let prev = null;
  for (let k = 0; k < P.length - 1; k += 2) {
    const c = TGTatreez.cellOf(P[k], P[k + 1], w);
    for (const [i, j] of prev ? TGTatreez.lineCells(prev, c) : [c]) if (inF(i - i0, j - j0)) cells.push([i - i0, j - j0]);
    prev = c;
  }
  if (st.tz.op === 'erase') {
    const gone = new Set(cells.map(tzbKey)), hit = c => TGTatreez.symComplete([c], [n, n], TZB.sym).some(q => gone.has(tzbKey(q)));
    TZB.src = TZB.src.filter(c => !hit(c));
    TZB.base = TZB.base.filter(c => !hit(c));
  } else {
    const t = st.tz.thread, fresh = new Set(cells.map(tzbKey));
    TZB.src = TZB.src.filter(c => !fresh.has(tzbKey(c))).concat(cells.map(([i, j]) => [i, j, t, 'x']));
    TZB.base = TZB.base.filter(c => !fresh.has(tzbKey(c)));
  }
  if (bs) { const at = l.strokes.indexOf(st); if (at >= 0) l.strokes.splice(at, 1); tzBuildApply(l, bs); }
  else if (TZB.src.length || TZB.base.length) tzBuildApply(l, st);
  else { const at = l.strokes.indexOf(st); if (at >= 0) l.strokes.splice(at, 1); }
  return true;
}
// a change of size or symmetry: one undo step
function tzBuildSet(o) {
  const l = tzbLayer();
  if (!TZB || !l) return;
  const bs = tzBuildSync();
  if (!TZB) return;
  if (bs) checkpoint();
  if (o.sym && TZB_SYMS.some(s => s[0] === o.sym)) TZB.sym = o.sym;
  if (o.size) {
    const n0 = TZB.box[2], n = tzbOdd(o.size), d = (n >> 1) - (n0 >> 1), sh = list => list.map(c => [c[0] + d, c[1] + d, c[2], c[3]]).filter(c => c[0] >= 0 && c[1] >= 0 && c[0] < n && c[1] < n);
    TZB.box = [TZB.box[0] - d, TZB.box[1] - d, n, n];
    TZB.src = sh(TZB.src); TZB.base = sh(TZB.base);
  }
  if (bs) { tzBuildApply(l, bs); glyphChanged(); scheduleSave(); } else draw();
  tzbBarSync();
}
function tzBuildStart(size = 15, sym = 'four') {
  const l = G();
  if (!designing() || !l || l.kind !== 'ink' || l.adjust || !Array.isArray(l.strokes)) { toast('Build motif needs a drawing layer'); return false; }
  const w = tzGrid(l) || ui.brushW, n = tzbOdd(size), b = tzPiece(l).bounds;
  let i0, j0;
  if (b) { i0 = Math.floor(b[2] / w + 1e-9) + 3; j0 = Math.floor(b[1] / w + 1e-9); }
  else { const [cx, cy] = viewMid(); i0 = Math.floor(cx / w) - (n >> 1); j0 = Math.floor(cy / w) - (n >> 1); }
  const id = tzbNewId();
  TZB = { box: [i0, j0, n, n], sym: TZB_SYMS.some(s => s[0] === sym) ? sym : 'four', layer: l.id, stroke: null, sid: null, id, ids: new Set([id]), saveId: null, name: '', base: [], src: [], srcKey: '', repeat: null };
  tzbBar();
  zoomToBox([i0 * w, j0 * w, (i0 + n) * w, (j0 + n) * w]);
  toast(TZB.sym === 'none' ? 'Stitch inside the frame, then Save to library' : 'Stitch in the white part of the frame: the grey part is mirrored from it. Then Save to library', 6000);
  return true;
}
// where a place stroke's motif (its turned cells mc) was laid: from the cells compose gave it (a motif snapped to a fill's
// rhythm sits on the fill's lattice, not round the clicked cell), the strokes up to it composed so none after hides one
function tzPlacedAt(l, st, mc, w) {
  const idx = l.strokes.indexOf(st), last = TGTatreez.cellOf(st.pts[st.pts.length - 2], st.pts[st.pts.length - 1], w), free = [last[0] - (mc.w >> 1), last[1] - (mc.h >> 1)];
  if (idx < 0 || !mc.cells.length) return free;
  const cells = TGTatreez.compose(l.strokes.slice(0, idx + 1).map(x => (!tzIs(x) ? { pts: [] } : x.tz ? x : { pts: x.pts, w: x.w, tz: TZ_PLAIN })), w).cells;
  let i0 = Infinity, j0 = Infinity;
  for (const [k, v] of cells) if (v.from === idx) { const c = k.indexOf(','); i0 = Math.min(i0, +k.slice(0, c)); j0 = Math.min(j0, +k.slice(c + 1)); }
  if (i0 === Infinity) return free;
  let a0 = Infinity, b0 = Infinity; for (const c of mc.cells) { a0 = Math.min(a0, c[0]); b0 = Math.min(b0, c[1]); }
  return [i0 - a0, j0 - b0];
}
// a placed motif opened in the builder: its turn and flip baked into its cells (kept as they are, never mirrored again),
// centred in an odd square frame; its symmetry turned with it (a quarter turn swaps the mirrors; eight-way on a motif
// that is not square is four-way) for what is stitched next. The stroke gets a motif id of the builder's own (Save
// writes the user's record back to its own id); undoing the opening closes the builder.
function tzBuildOpen(st) {
  if (!st || !st.tz || st.tz.op !== 'place') return false;
  const l = (font.design.layers || []).find(x => (x.strokes || []).includes(st)), m0 = TGTatreez.cleanMotif(st.tz.m);
  if (!l || !m0) return false;
  const mc = TGTatreez.motifCells(m0, st.tz.rot, st.tz.flip), n = tzbOdd(Math.max(mc.w, mc.h)), w = tzGrid(l);
  if (Math.max(mc.w, mc.h) > n) { toast('That motif is bigger than the builder (41 cells)'); return false; }
  const dx = (n - mc.w) >> 1, dy = (n - mc.h) >> 1, at = tzPlacedAt(l, st, mc, w);
  const tmap = Array.isArray(st.tz.thread) ? st.tz.thread : null, t1 = Number.isInteger(st.tz.thread) ? st.tz.thread : 0;
  const quarter = ((((st.tz.rot | 0) / 90) % 2) + 2) % 2 === 1;
  let sym = m0.sym;
  if (quarter) sym = sym === 'mirrorX' ? 'mirrorY' : sym === 'mirrorY' ? 'mirrorX' : sym;
  if (sym === 'eight' && mc.w !== mc.h) sym = 'four';
  const id = tzbNewId();
  TZB = { box: [at[0] - dx, at[1] - dy, n, n], sym, layer: l.id, stroke: st, sid: null, id, ids: new Set([id]),
    saveId: typeof m0.id === 'string' && /^tz-u-/.test(m0.id) ? m0.id : null, name: m0.name || '',
    base: mc.cells.map(c => [c[0] + dx, c[1] + dy, tmap ? (tmap[c[2]] | 0) : t1, c[3]]), src: [], srcKey: '',
    repeat: m0.repeat[0] === m0.w + 1 && m0.repeat[1] === m0.h + 1 && !m0.repeat[2] ? null : quarter ? [m0.repeat[1], m0.repeat[0], m0.repeat[2]] : m0.repeat.slice() };      // (its own rhythm, turned with it; the default one: from what is stitched)
  if (!st.id) st.id = freshStrokeId();      // (before the undo step: undo and redo find it by it)
  checkpoint();
  delete st.tz.rot; delete st.tz.flip;
  tzBuildApply(l, st);
  glyphChanged();
  tzbBar();
  return true;
}
// Save to library: the motif as it is now, the user's (source 'user', category Mine), into IndexedDB and the project, cut
// down to its stitched cells (TGTatreez.trimFrame: the symmetry's centre stays its middle) with the repeat of the bar
// (tzbRepeat). Saving again (or a motif of the user's opened here) writes the same record.
async function tzBuildSave(name, extra = {}) {
  const bs = tzBuildSync();
  if (!bs || !bs.tz.m.cells.length) { toast('Stitch something in the frame first'); return null; }
  name = String(name || '').trim().slice(0, 80);
  if (!name) return null;
  const id = TZB.saveId || 'tz-u-' + Date.now().toString(36), m = bs.tz.m, cut = TGTatreez.trimFrame(m.cells, m.w, m.sym);      // (as big as what was stitched)
  const rec = { id, name, w: cut.w, h: cut.h, cells: cut.cells, sym: m.sym, threads: m.threads, repeat: tzbRepeat(), source: 'user', cat: 'mine' };
  for (const k of ['region', 'meaning', 'note']) { const v = extra && typeof extra[k] === 'string' ? extra[k].trim().slice(0, k === 'note' ? 2000 : 200) : ''; if (v) rec[k] = v; }
  const c = TGTatreez.cleanMotif(rec);
  checkpoint();
  if (!font.tatreez || !Array.isArray(font.tatreez.motifs)) font.tatreez = { motifs: [] };
  { const L = font.tatreez.motifs, at = L.findIndex(x => x.id === id); if (at >= 0) L[at] = c; else L.push(c); }
  { const at = TZ_USER.findIndex(x => x.id === id); if (at >= 0) TZ_USER[at] = c; else TZ_USER.push(c); }
  TZB.saveId = id; TZB.id = id; TZB.ids.add(id); TZB.name = name;
  bs.tz.motif = id; bs.tz.m.id = id; bs.tz.m.name = name;
  if (TZB.repeat) bs.tz.m.repeat = c.repeat.slice();      // (a typed repeat stays in the stroke's copy: opened again, it is read back, not replaced by the automatic one)
  glyphChanged(); scheduleSave(); tzHandChanged();
  await tzUserPut(c);
  return c;
}
function tzUserPut(m) {
  if (typeof indexedDB === 'undefined') return Promise.resolve(false);
  return new Promise(done => {
    let r;
    try { r = indexedDB.open('typegen-tatreez', 1); } catch (e) { done(false); return; }
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('motifs')) r.result.createObjectStore('motifs', { keyPath: 'id' }); };
    r.onerror = () => done(false);
    r.onsuccess = () => {
      const db = r.result;
      try { const tx = db.transaction('motifs', 'readwrite'); tx.objectStore('motifs').put(m); tx.oncomplete = () => { db.close(); done(true); }; tx.onerror = () => { db.close(); done(false); }; }
      catch (e) { db.close(); done(false); }
    };
  });
}
function tzBuildDone() {
  TZB = null;
  const bar = $('#tzBuildBar'); if (bar) bar.hidden = true;
  tzCursorDraw(TZ_CUR.p);
}
// the frame on tzCv: cells outside the wedge shaded, the frame and its centre lines
function tzBuildPaint(g) {
  const l = tzbLayer();
  if (!designing() || !l) return;
  tzBuildSync();
  if (!TZB) return;      // (closed by the sync: undone past its opening)
  const [i0, j0, n] = TZB.box, w = tzGrid(l) || ui.brushW, k = view.z;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.translate(view.x, view.y); g.scale(k, k);
  const shade = new Path2D();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!TGTatreez.symWedge(i, j, [n, n], TZB.sym)) shade.rect((i0 + i) * w, (j0 + j) * w, w, w);
  g.fillStyle = 'rgba(40, 50, 70, 0.16)'; g.fill(shade);
  const mid = new Path2D(), c = (n >> 1) + 0.5;
  mid.moveTo((i0 + c) * w, j0 * w); mid.lineTo((i0 + c) * w, (j0 + n) * w); mid.moveTo(i0 * w, (j0 + c) * w); mid.lineTo((i0 + n) * w, (j0 + c) * w);
  if (TZB.sym === 'eight') { mid.moveTo(i0 * w, j0 * w); mid.lineTo((i0 + n) * w, (j0 + n) * w); mid.moveTo((i0 + n) * w, j0 * w); mid.lineTo(i0 * w, (j0 + n) * w); }
  g.setLineDash([4 / k, 3 / k]); g.lineWidth = 1 / k; g.strokeStyle = 'rgba(30, 90, 200, 0.55)'; g.stroke(mid); g.setLineDash([]);
  g.lineWidth = 3 / k; g.strokeStyle = 'rgba(255, 255, 255, 0.9)'; g.strokeRect(i0 * w, j0 * w, n * w, n * w);
  g.lineWidth = 1.5 / k; g.strokeStyle = '#1e5ac8'; g.strokeRect(i0 * w, j0 * w, n * w, n * w);
  g.setTransform(1, 0, 0, 1, 0, 0);
}
// the bar: size, symmetry, Save to library (a second row: name, region, meaning, note), Done
function tzbBar() {
  let bar = $('#tzBuildBar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'tzBuildBar';
    bar.innerHTML = '<div class="tzb-row"><b>Motif</b><input class="tzb-size" type="number" min="5" max="41" step="2" title="Size in cells (odd: a centre cell)">'
      + '<select class="tzb-sym" title="Symmetry: stitches are mirrored into the rest of the frame">' + TZB_SYMS.map(([k, v]) => `<option value="${k}">${v}</option>`).join('') + '</select>'
      + '<span class="tzb-rep" title="Repeat: how far apart a fill lays the saved motif (cells across, down, half-drop); empty: one cell more than the motif">'
      + 'Repeat <input class="tzb-rx" type="number" min="1" max="400" step="1" aria-label="Repeat across">×<input class="tzb-ry" type="number" min="1" max="400" step="1" aria-label="Repeat down">'
      + 'Drop <input class="tzb-ro" type="number" min="0" max="400" step="1" aria-label="Half-drop"></span>'
      + '<button class="tzb-save" title="Save the motif to your library (Mine)">Save to library</button><button class="tzb-done" title="Close the builder; the motif stays on the layer">Done</button></div>'
      + '<div class="tzb-row tzb-form" hidden><input class="tzb-name" placeholder="Name"><input class="tzb-region" placeholder="Region"><input class="tzb-meaning" placeholder="Meaning"><input class="tzb-note" placeholder="Note"><button class="tzb-ok">Save</button></div>';
    document.body.append(bar);
    const q = s => bar.querySelector(s), form = q('.tzb-form');
    q('.tzb-size').addEventListener('change', e => tzBuildSet({ size: e.target.value }));
    q('.tzb-sym').addEventListener('change', e => tzBuildSet({ sym: e.target.value }));
    for (const c of ['.tzb-rx', '.tzb-ry', '.tzb-ro']) q(c).addEventListener('change', () => tzbRepeatSet(q('.tzb-rx').value, q('.tzb-ry').value, q('.tzb-ro').value));
    q('.tzb-save').onclick = () => { form.hidden = !form.hidden; if (!form.hidden) { q('.tzb-name').value = TZB && TZB.name || ''; q('.tzb-name').focus(); } };
    q('.tzb-done').onclick = tzBuildDone;
    const ok = async () => {
      const nm = q('.tzb-name').value.trim();
      if (!nm) { q('.tzb-name').focus(); return; }
      const m = await tzBuildSave(nm, { region: q('.tzb-region').value, meaning: q('.tzb-meaning').value, note: q('.tzb-note').value });
      if (m) { form.hidden = true; toast(`Saved “${m.name}” to Mine`); }
    };
    q('.tzb-ok').onclick = ok;
    form.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); else if (e.key === 'Escape') form.hidden = true; e.stopPropagation(); });
  }
  bar.hidden = false;
  tzbBarSync();
}
function tzbBarSync() {
  const bar = $('#tzBuildBar');
  if (!bar || !TZB) return;
  bar.querySelector('.tzb-size').value = TZB.box[2];
  bar.querySelector('.tzb-sym').value = TZB.sym;
  const r = tzbRepeat(), own = !!TZB.repeat;
  ['.tzb-rx', '.tzb-ry', '.tzb-ro'].forEach((c, k) => { const f = bar.querySelector(c); f.placeholder = String(r[k]); if (document.activeElement !== f) f.value = own ? String(r[k]) : ''; });
}
// the repeat typed in the bar (all empty: back to the one from what is stitched); kept with the builder, written by Save
function tzbRepeatSet(x, y, o) {
  if (!TZB) return;
  const v = [x, y, o].map(t => String(t == null ? '' : t).trim());
  if (v.every(t => !t)) TZB.repeat = null;
  else {
    const a = tzbRepeat(), n = (t, d, lo) => (t && Number.isFinite(+t) ? clamp(Math.round(+t), lo, 400) : d);
    TZB.repeat = [n(v[0], a[0], 1), n(v[1], a[1], 1), n(v[2], a[2], 0)];
  }
  tzbBarSync();
}
// the canvas menu's rows (designMenu) while the Tatreez brush is in hand: Build motif…, and a placed motif under the pointer
// (and, on a drawing with Tatreez strokes, with any tool: Change stitch size…)
function tzMenuRows(e) {
  if (!designing()) return [];
  const g = G(), size = tzOn(g) && !g.locked ? [{ label: 'Change stitch size…', run: () => tzResizeAsk(g) }, ...tzLookRows(g)] : [];
  if (!tzInHand()) return size;
  const rows = [{ label: 'Build motif…', run: () => tzBuildStart() }, { label: 'Stitch text…', run: () => { if (TZB) tzBuildDone(); tztBar(); } }, ...size];
  const l = G(), w = l && tzGrid(l);
  if (w) {
    const p = gpos(e), v = tzPiece(l).cells.get(TGTatreez.key(...TGTatreez.cellOf(p.x, p.y, w))), st = v && l.strokes[v.from];
    if (st && st.tz && st.tz.op === 'place') rows.push({ label: 'Open motif in builder', run: () => tzBuildOpen(st) });
  }
  return rows;
}
// a project opened or a new one started: the builder closes (its layer id may name a layer of the new project)
for (const name of ['openProject', 'newDesignCanvas', 'startNew']) {
  const f0 = window[name];
  if (typeof f0 === 'function') window[name] = function () {
    const d0 = font.design, r = f0.apply(this, arguments);
    if (font.design !== d0) { if (TZB) tzBuildDone(); if (typeof tzStitchReset === 'function') tzStitchReset(); }      // (declined: the builder and the chunks stay)
    return r;
  };
}
// the frame follows the view (zoom, pan) and undo / redo
{
  const draw0 = draw;
  draw = function () { const r = draw0.apply(this, arguments); if (TZB) tzCursorDraw(TZ_CUR.p); return r; };
}

/* ---------------- typed letters ---------------- */
// Canvas menu (Tatreez brush) › Stitch text…: the bar #tzTextBar (the string, the font: fontPicker, the height in cells,
// Outline, Fill with motif). tzStitchText draws the string into a mask, TZT_CELL px a cell, its ink exactly `rows` cells
// tall, letters a cell apart (no spacing in scripts whose letters join), and TGTatreez.textCells makes the cells. One
// `text` stroke at the view's centre keeps them (st.tz.cells, relative to its point's cell; st.tz.text: what was typed,
// a label only). Outline: the edge cells (an empty 4-neighbour) in thread 1. Fill with motif: the cells inside (all of
// them without Outline) come from the motif in hand, tiled on its repeat and clipped to the letters. Later stitch or erase
// strokes wholly inside its box are edits on it (tzTextTake, from tzFinish after the builder: tz.edits [i, j, t | null]
// relative to its first point's cell, as its cells, so they move with it; one undo step: the press's), unless a stroke
// after it made or cleared one of those cells (it would hide the edit): then the stroke stays its own.
const TZT = { s: '', family: 'Arial, Helvetica, sans-serif', style: '', rows: 9, outline: false, fill: false, busy: false };
const TZT_CELL = 8;
const TZT_JOINED = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;      // Hebrew, Arabic, Syriac, Thaana, N'Ko…: no letter spacing
async function tzTextMask(s, family, style, rows) {
  const C = TZT_CELL, H = rows * C;
  let css = px => `${px}px ${family}`;
  if (isSysFont(family)) {
    const e = sysFaceOf(family, style, 400, false);
    if (e) await loadSysFace(e);
    css = px => sysFontCss({ family, style, weight: 400, italic: false }, px);
  }
  const cv = document.createElement('canvas'), g = cv.getContext('2d'), sp = TZT_JOINED.test(s) ? 0 : C;
  const set = px => { g.font = css(px); if ('letterSpacing' in g) g.letterSpacing = (px === 100 ? 0 : sp) + 'px'; };
  set(100);
  const m0 = g.measureText(s), h100 = m0.actualBoundingBoxAscent + m0.actualBoundingBoxDescent;
  if (!(h100 > 0)) return null;
  const px = 100 * H / h100;
  set(px);
  const m = g.measureText(s), asc = m.actualBoundingBoxAscent, left = m.actualBoundingBoxLeft, wid = left + m.actualBoundingBoxRight;
  const cols = Math.max(1, Math.ceil(wid / C));
  if (cols * C * H > 64e6) return null;
  cv.width = cols * C; cv.height = H;      // (resets the context)
  set(px); g.fillStyle = '#000';
  g.fillText(s, left, asc + (H - asc - m.actualBoundingBoxDescent) / 2);
  const d = g.getImageData(0, 0, cv.width, cv.height).data, a = new Uint8ClampedArray(cv.width * H);
  for (let k = 0; k < a.length; k++) a[k] = d[k * 4 + 3];
  return { mask: { w: cv.width, h: H, data: a }, cols, rows };
}
async function tzStitchText({ s, family = TZT.family, style = TZT.style, rows = 9, outline = false, fillMotif = false } = {}) {
  const l = G();
  if (!designing() || !l || l.kind !== 'ink' || l.adjust || !Array.isArray(l.strokes)) { toast('Stitch text needs a drawing layer'); return null; }
  s = String(s || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
  if (!s) return null;
  if (family === 'own') { toast('This font is stitched from its own glyphs: not yet'); return null; }
  rows = clamp(Math.round(+rows || 9), 3, 200);
  const r = await tzTextMask(s, family, style, rows), cells = r ? TGTatreez.textCells(r.mask, r.cols, r.rows) : [];
  if (!cells.length) { toast('Nothing to stitch at that height'); return null; }
  const w = tzGrid(l) || ui.brushW, ks = (i, j) => i + ',' + j, on = new Set(cells.map(c => ks(c[0], c[1])));
  const edge = ([i, j]) => !on.has(ks(i + 1, j)) || !on.has(ks(i - 1, j)) || !on.has(ks(i, j + 1)) || !on.has(ks(i, j - 1));
  checkpoint();
  if (outline) { const th = tzThreads(l); if (th.length < 2) th.push({ color: '#1d4f9f' }); }
  let tile = null, m0 = null;
  if (fillMotif && TZ.motif && (m0 = TGTatreez.cleanMotif(TZ.motif))) {
    const mc = TGTatreez.motifCells(m0, TZ.rot, TZ.flip), turned = [90, 270].includes(TZ.rot);
    const [dx, dy, ox] = turned ? [m0.repeat[1], m0.repeat[0], m0.repeat[2]] : m0.repeat;
    const tmap = (m0.threads.length ? m0.threads : TZ_THREADS0).map(t => tzMatchThread(l, t));
    tile = new Map();
    for (let p = Math.floor(-mc.h / dy) - 1; p * dy < r.rows; p++) {
      const off = ((p % 2) + 2) % 2 ? ox : 0;
      for (let q = Math.floor((-mc.w - off) / dx) - 1; off + q * dx < r.cols; q++)
        for (const c of mc.cells) {
          const k = ks(off + q * dx + c[0], p * dy + c[1]);
          if (!tile.has(k)) tile.set(k, [tmap[c[2]] !== undefined ? tmap[c[2]] : 0, c[3] === '/' || c[3] === '\\' ? c[3] : 'x']);
        }
    }
    tzProjKeep(TZ.motif);
  }
  const out = [];
  for (const c of cells) {
    if (outline && edge(c)) out.push([c[0], c[1], 1, 'x']);
    else if (tile) { const v = tile.get(ks(c[0], c[1])); if (v) out.push([c[0], c[1], v[0], v[1]]); }
    else out.push([c[0], c[1], 0, 'x']);
  }
  const [cx, cy] = viewMid(), i0 = Math.floor(cx / w) - (r.cols >> 1), j0 = Math.floor(cy / w) - (rows >> 1);
  const text = { s, family, rows };
  if (style) text.style = style;
  const st = { id: freshStrokeId(), w, s: 1, brush: 'tatreez', seed: 1, pts: [(i0 + 0.5) * w, (j0 + 0.5) * w], tz: { op: 'text', cells: out, text } };
  if (tile && typeof m0.id === 'string') st.tz.motif = m0.id;
  l.strokes.push(st);
  glyphChanged(); scheduleSave();
  return st;
}
// From tzFinish: a stitch or erase stroke whose cells all lie in a text stroke's box (the topmost such) becomes edits on it
function tzTextTake(st, l) {
  if (!st.tz || (st.tz.op !== 'stitch' && st.tz.op !== 'erase')) return false;
  const w = tzGrid(l), P = st.pts;
  if (!w || P.length < 2) return false;
  const cells = [];
  let prev = null;
  for (let k = 0; k < P.length - 1; k += 2) {
    const c = TGTatreez.cellOf(P[k], P[k + 1], w);
    for (const q of prev ? TGTatreez.lineCells(prev, c) : [c]) cells.push(q);
    prev = c;
  }
  for (let n = l.strokes.length - 1; n >= 0; n--) {
    const ts = l.strokes[n];
    if (ts === st || !tzIs(ts) || !ts.tz || ts.tz.op !== 'text' || !Array.isArray(ts.tz.cells) || !ts.tz.cells.length || ts.pts.length < 2) continue;
    const [fi, fj] = TGTatreez.cellOf(ts.pts[0], ts.pts[1], w);
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (const c of ts.tz.cells) { i0 = Math.min(i0, c[0]); j0 = Math.min(j0, c[1]); i1 = Math.max(i1, c[0]); j1 = Math.max(j1, c[1]); }
    if (!cells.every(([i, j]) => i >= fi + i0 && i <= fi + i1 && j >= fj + j0 && j <= fj + j1)) continue;
    // decided by the result: the piece composed with the edits applied (and without this stroke) must show every cell as
    // asked (a stitch in its thread, an erase empty). A stroke after the text that makes one of those cells (a motif placed
    // over it) or clears it (an erase partly outside the box) would hide the edit: then the stroke stays its own.
    const t = st.tz.op === 'erase' ? null : tzIdx(st.tz.thread) ? st.tz.thread : 0, fresh = new Set(cells.map(([i, j]) => (i - fi) + ',' + (j - fj)));
    const was = ts.tz.edits;
    ts.tz.edits = (was || []).filter(e => !fresh.has(e[0] + ',' + e[1])).concat([...fresh].map(k => { const [i, j] = k.split(',').map(Number); return [i, j, t]; }));
    const piece = TGTatreez.compose(l.strokes.map(x => (x === st || !tzIs(x) ? { pts: [] } : x.tz ? x : { pts: x.pts, w: x.w, tz: TZ_PLAIN })), w).cells;
    if (cells.some(([i, j]) => { const v = piece.get(i + ',' + j); return t === null ? !!v : !v || v.from !== n || v.t !== t || v.s !== 'x'; })) {
      if (was) ts.tz.edits = was; else delete ts.tz.edits;
      return false;
    }
    const at = l.strokes.indexOf(st); if (at >= 0) l.strokes.splice(at, 1);
    return true;
  }
  return false;
}
// the bar: text, font, height in cells, Outline, Fill with motif, Stitch, close
function tztBar() {
  let bar = $('#tzTextBar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'tzTextBar';
    bar.innerHTML = '<div class="tzb-row"><input class="tzt-text" placeholder="Text" spellcheck="false"><span class="tzt-font"></span>'
      + '<input class="tzt-rows" type="number" min="3" max="200" title="Height in cells">'
      + '<label title="Edge cells in the second thread"><input class="tzt-outline" type="checkbox">Outline</label>'
      + '<label title="The motif in hand tiled inside the letters"><input class="tzt-fill" type="checkbox">Fill with motif</label>'
      + '<button class="tzt-go">Stitch</button><button class="tzt-x" title="Close">×</button></div>';
    document.body.append(bar);
    const q = c => bar.querySelector(c);
    const pick = fontPicker(() => TZT.family, v => { TZT.family = v; TZT.style = ''; pick.textContent = fontLabel(v); });
    q('.tzt-font').replaceWith(pick);
    const go = async () => {
      if (TZT.busy) return;      // (a stitch still being made: a second click or Enter makes no second text stroke)
      TZT.s = q('.tzt-text').value; TZT.rows = clamp(Math.round(+q('.tzt-rows').value || 9), 3, 200);
      TZT.outline = q('.tzt-outline').checked; TZT.fill = q('.tzt-fill').checked && !!TZ.motif;
      if (!TZT.s.trim()) { q('.tzt-text').focus(); return; }
      TZT.busy = true; q('.tzt-go').disabled = true;
      let st = null;
      try { st = await tzStitchText({ s: TZT.s, family: TZT.family, style: TZT.style, rows: TZT.rows, outline: TZT.outline, fillMotif: TZT.fill }); }
      finally { TZT.busy = false; q('.tzt-go').disabled = false; }
      if (st) bar.hidden = true;
    };
    q('.tzt-go').onclick = go;
    q('.tzt-x').onclick = () => { bar.hidden = true; };
    bar.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) go(); else if (e.key === 'Escape') bar.hidden = true; e.stopPropagation(); });
  }
  bar.querySelector('.tzt-text').value = TZT.s;
  bar.querySelector('.tzt-rows').value = TZT.rows;
  bar.querySelector('.tzt-outline').checked = TZT.outline;
  const f = bar.querySelector('.tzt-fill'); f.disabled = !TZ.motif; f.parentNode.title = TZ.motif ? 'The motif in hand tiled inside the letters' : 'Take a motif first (the button beside the brush’s name): it is tiled inside the letters'; f.checked = TZT.fill && !!TZ.motif;
  bar.hidden = false;
  bar.querySelector('.tzt-text').focus();
}

/* ---------------- countable transforms ---------------- */
// The grid stays countable. A drawing with Tatreez strokes moves in whole cells: a drag of its strokes (app-strokes.js),
// of the layer (app-pointer.js) or of several layers (app-multisel.js) has its offset rounded to whole cells as it is let
// go (tzDragRound, a window capture listener: this file loads before those, so it runs first), and any other shift of it
// (shiftGlyph: align, paste…) goes to the nearest whole cell, an arrow key one cell at least. Ctrl T on Tatreez strokes (app-stroketf.js) offers only
// quarter turns and flips (tzTurn, from its rows through stCommand); a drag on its box, its options bar and its arrows are
// refused with TZ_SAY, as are the Free Transform of several layers (mtStart) and the drawing's own turn / slant
// (turnInk; its ∠ / ▱ fields left out of the options bar). tzTurn turns the points about a grid corner,
// each point into the turned cell, and what is relative to a stroke with it: a motif's tz.rot / tz.flip, a text's cells,
// edits, a fill's lattice (tz.at, as compose reads it) and a placed motif's centre, so every cell lands on the turned
// cell. Change stitch size (canvas menu, tzResize) is the one way to rescale.
const TZ_SAY = 'Stitches move in whole cells and turn in quarter turns';
// a quarter turn or flip: A = [a, b, c, d] (x' = a x + b y, y' = c x + d y, y down), and what it does to a motif's turn
const TZ_TURNS = {
  cw: { A: [0, -1, 1, 0], add: 90 }, ccw: { A: [0, 1, -1, 0], add: 270 }, half: { A: [-1, 0, 0, -1], add: 180 },
  fh: { A: [-1, 0, 0, 1], add: 0, neg: true, flip: true }, fv: { A: [1, 0, 0, -1], add: 180, neg: true, flip: true } };
// d moved on a grid of w: whole cells, the nearest; for an arrow key (nudge) a small move that is not nothing goes one cell its way
const tzStep = (d, w, nudge) => (!d || !w ? d : nudge && Math.abs(d) < w / 2 ? Math.sign(d) * w : Math.round(d / w) * w);
// an arrow key is being handled (its keydown, set before app-ui.js / app-multisel.js take it): shifts are nudges
const TZ_NUDGE = { on: false };
addEventListener('keydown', e => { if (/^Arrow/.test(e.key)) { TZ_NUDGE.on = true; setTimeout(() => { TZ_NUDGE.on = false; }, 0); } }, true);
const tzR6 = v => Math.round(v * 1e6) / 1e6 + 0;
// what Ctrl T works on: { l, s, p, whole } (as stStart takes it), or null
function tzTfTarget() {
  const n = typeof ST !== 'undefined' && ST && typeof stNow === 'function' && stNow();
  if (n) return { l: n.l, s: n.t.s, p: n.t.p, whole: !!n.t.whole };
  const q = typeof strokeSelNow === 'function' && strokeSelNow();
  if (q) return { l: q.l, s: q.s, p: q.p, whole: false };
  const l = designing() && typeof designInk === 'function' && designInk();
  if (!l || l.locked || !l.visible || !Array.isArray(l.strokes)) return null;
  const ok = typeof sgOk === 'function' && sgOk(l), of = (a, kind) => a.map((_, i) => i).filter(i => !ok || ok(kind, i));
  const s = of(l.strokes, 's'), p = of(l.paths, 'p');
  return { l, s, p, whole: s.length === l.strokes.length && p.length === l.paths.length && !(l.cells && l.cells.size) };
}
const tzTfHas = q => !!(q && q.l && q.s.some(i => tzIs(q.l.strokes[i])));
// Flip on a glyph (app-glyph.js), about the line at m (units; the nearest cell's edge or middle): the motifs mirrored too, all by the same cells
const tzFlipStroke = (st, up, m, w) => { const P = Math.round(m / w * 2) / 2; return tzTurnStroke(st, TZ_TURNS[up ? 'fv' : 'fh'], up ? [0, P] : [P, 0], w); };
// a turn function of app-stroketf.js's rows (f(point, middle)) as one of TZ_TURNS, or null
function tzTurnKind(f) {
  let u, v;
  try { u = f([1, 0], [0, 0]); v = f([0, 1], [0, 0]); } catch (e) { return null; }
  const A = [u[0], v[0], u[1], v[1]];
  if (!A.every(x => Math.abs(x - Math.round(x)) < 1e-9)) return null;
  const R = A.map(Math.round);
  return Object.keys(TZ_TURNS).find(k => TZ_TURNS[k].A.every((x, i) => x === R[i])) || null;
}
// one stroke of the turn (pivot P: a grid corner, in cells)
function tzTurnStroke(st, T, P, w) {
  const [a, b, c, d] = T.A, vec = (x, y) => [a * x + b * y + 0, c * x + d * y + 0];
  const cellMap = (i, j) => { const v = vec(i + 0.5 - P[0], j + 0.5 - P[1]); return [Math.floor(P[0] + v[0]), Math.floor(P[1] + v[1])]; };
  const pts = [];
  for (let k = 0; k + 1 < st.pts.length; k += 2) {      // each point into the turned cell, where it was in its own
    const x = st.pts[k] / w, y = st.pts[k + 1] / w, i = Math.floor(x), j = Math.floor(y), n = cellMap(i, j);
    const o = vec(clamp(x - i - 0.5, -0.49, 0.49), clamp(y - j - 0.5, -0.49, 0.49));
    pts.push(tzR6((n[0] + 0.5 + o[0]) * w), tzR6((n[1] + 0.5 + o[1]) * w));
  }
  const out = { ...st, pts };
  if (!st.tz) return out;
  const z = out.tz = JSON.parse(JSON.stringify(st.tz)), swap = (a === 0) !== (a * d - b * c < 0);
  const sl = s => (!swap ? s : s === '/' ? '\\' : s === '\\' ? '/' : s);
  if (z.op === 'text' && Array.isArray(z.cells)) z.cells = z.cells.map(q => { const v = vec(q[0], q[1]); return [v[0], v[1], q[2], sl(q[3])]; });
  if (Array.isArray(z.edits)) z.edits = z.edits.map(e => { const v = vec(e[0], e[1]); return [v[0], v[1], e[2]]; });
  if ((z.op === 'place' || z.op === 'fill') && pts.length >= 2) {
    const r0 = [90, 180, 270].includes(z.rot) ? z.rot : 0, f0 = !!z.flip, r1 = ((((T.neg ? -r0 : r0) + T.add) % 360) + 360) % 360;
    if (r1) z.rot = r1; else delete z.rot;
    if (f0 !== !!T.flip) z.flip = true; else delete z.flip;
    const m0 = TGTatreez.cleanMotif(z.m);
    if (m0 && z.op === 'fill') {      // the lattice: the turned copies' origin, less the turned motif's re-basing
      const m = TGTatreez.motifCells(m0, r0, f0), cs = [[0, 0], [m.w - 1, 0], [0, m.h - 1], [m.w - 1, m.h - 1]].map(([i, j]) => vec(i, j));
      const sh = [-Math.min(...cs.map(v => v[0])), -Math.min(...cs.map(v => v[1]))], f1 = TGTatreez.cellOf(st.pts[0], st.pts[1], w), f2 = TGTatreez.cellOf(pts[0], pts[1], w);
      const at0 = Array.isArray(st.tz.at) ? st.tz.at : [0, 0], O = cellMap(f1[0] + at0[0], f1[1] + at0[1]), at = [O[0] - sh[0] - f2[0] + 0, O[1] - sh[1] - f2[1] + 0];
      if (at[0] || at[1]) z.at = at; else delete z.at;
    } else if (m0) {                  // a placed motif: its centre cell moves with the re-basing (an even side shifts it a cell)
      const was = TGTatreez.compose([st], w).cells, now = TGTatreez.compose([out], w).cells;
      if (was.size && now.size) {
        let ei = Infinity, ej = Infinity, gi = Infinity, gj = Infinity;
        for (const k of was.keys()) { const [i, j] = k.split(',').map(Number), t = cellMap(i, j); ei = Math.min(ei, t[0]); ej = Math.min(ej, t[1]); }
        for (const k of now.keys()) { const [i, j] = k.split(',').map(Number); gi = Math.min(gi, i); gj = Math.min(gj, j); }
        if (ei !== gi || ej !== gj) out.pts = pts.map((v, k) => tzR6(v + (k % 2 ? ej - gj : ei - gi) * w));
      }
    }
  }
  return out;
}
// a quarter turn or flip (kind: a key of TZ_TURNS) of what Ctrl T works on, one undo step. true: done
function tzTurn(kind, q = tzTfTarget()) {
  const T = TZ_TURNS[kind];
  if (!T || !tzTfHas(q)) return false;
  const l = q.l, w = tzGrid(l);
  if (!w) return false;
  if (l.locked) { toast('This drawing is locked'); return false; }
  const S = new Set(q.s), Pp = new Set(q.p), tzS = q.s.filter(i => tzIs(l.strokes[i]));
  // the pivot: the grid corner nearest the middle of the Tatreez strokes
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of tzS) { const p = l.strokes[i].pts; for (let k = 0; k + 1 < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]); } }
  if (!(x0 <= x1)) return false;
  const P = [Math.round((x0 + x1) / 2 / w), Math.round((y0 + y1) / 2 / w)], px = P[0] * w, py = P[1] * w, [a, b, c, d] = T.A;
  const at = (x, y) => [px + a * (x - px) + b * (y - py), py + c * (x - px) + d * (y - py)], m = { at, k: () => 1, flat: true };
  checkpoint();
  l.strokes = l.strokes.map((st, i) => (!S.has(i) ? st : tzIs(st) ? tzTurnStroke(st, T, P, w) : stStroke(st, m)));
  l.paths = l.paths.map((pt, i) => (Pp.has(i) ? stPath(pt, m) : pt));
  if (q.whole && l.userMask && typeof lmMap === 'function') lmMap(l, at, 1);
  delete l._tc;
  designCache.delete(l);
  if (!(typeof ST !== 'undefined' && ST) && typeof strokeSelNow === 'function' && !q.whole && (q.s.length || q.p.length)) strokeSelect(l, q.s, q.p);
  glyphChanged(); scheduleSave(); layersSoon(); draw();
  if (typeof ST !== 'undefined' && ST && typeof syncTfBar === 'function') syncTfBar();
  return true;
}
// the drawing layer whose ∠ / ▱ the options bar would show (app-layers.js's syncTfBar), or null (several layers or a
// group selected: the bar is Align / Distribute's)
function tzBarInk() {
  if (!designing() || tool !== 'move' || (typeof ST !== 'undefined' && ST) || selMedia()) return null;
  if (((typeof msIds === 'function' && msIds().length > 1) || (typeof currentGroup === 'function' && currentGroup()))) return null;
  return currentLayer();
}
// a Tatreez stroke on a grid of w put on a grid of w2: its points scaled about the origin, each kept in its own cell (also
// Edit › Scale design, app-essentials.js: the piece stays whole cells)
function tzScaled(st, w, w2) {
  const pts = st.pts.map(v => { const x = v / w, i = Math.floor(x); return tzR6((i + 0.5 + clamp(x - i - 0.5, -0.49, 0.49)) * w2); });
  return { ...st, w: w2, pts };
}
// the Size of the bar moved while the drawing in hand has stitches already: they share one grid, so new ones are not that
// size either. Said, with what does change it (the slider moved and nothing followed)
function tzSizeSay() {
  const l = designing() && tzBrush(brushId()) ? barInk() : null, w = tzOn(l) && tzGrid(l);
  if (w && Math.abs(ui.brushW - w) > 1e-6) toast(`“${l.name}” keeps its stitch size (${fmtSize(w)}). Right-click the canvas › Change stitch size…`, 5000);
}
// Change stitch size: every Tatreez stroke's size w2, its points scaled about the origin (each in the same cell), one undo step
function tzResize(l, w2) {
  const w = tzGrid(l);
  w2 = tzR6(+w2);
  if (!w || !(w2 > 0) || w2 === w || !l || l.locked) return false;
  checkpoint();
  l.strokes = l.strokes.map(st => (tzIs(st) ? tzScaled(st, w, w2) : st));
  delete l._tc;
  designCache.delete(l);
  glyphChanged(); scheduleSave(); layersSoon(); draw();
  return true;
}
function tzResizeAsk(l) {
  const w = tzGrid(l);
  if (!w) return;
  const num = v => parseFloat(v.replace(',', '.'));
  askText({ text: 'Stitch size', value: tzR6(w * Z100), unit: 'px', ok: 'Change', note: 'How wide each stitch is; the whole piece grows or shrinks with it', check: v => (num(v) > 0 ? '' : 'Type a size above 0, e.g. 12') }, v => tzResize(l, num(v) / Z100));
}
// a drag let go: its offset in whole cells (before app-strokes.js, app-pointer.js and app-multisel.js read it)
function tzDragRound() {
  const d = typeof drag !== 'undefined' && drag;
  if (!d || !designing() || !d.off) return;
  if (d.k === 'strokes') {
    const l = layerById(d.id), w = l && tzGrid(l);
    if (!w || !d.base.s.some(tzIs)) return;
    const dx = Math.round(d.off[0] / w) * w, dy = Math.round(d.off[1] / w) * w;
    if (dx === d.off[0] && dy === d.off[1]) return;
    d.off = [dx, dy];
    d.s.forEach((i, k) => { const st = d.base.s[k]; l.strokes[i] = { ...st, pts: st.pts.map((v, j) => v + (j % 2 ? dy : dx)) }; });
    d.p.forEach((i, k) => { l.paths[i] = mapPath(d.base.p[k], x => x + dx, y => y + dy); });
    designCache.delete(l);
  } else if (d.k === 'move') {
    const w = tzOn(G()) && tzGrid(G());
    if (w) d.off = [Math.round(d.off[0] / w) * w, Math.round(d.off[1] / w) * w];
  } else if (d.k === 'multi' && Array.isArray(d.ink)) {
    const tz = d.ink.map(k => k.l).filter(tzOn), g = tz.find(l => l.id === d.hit) || tz[0], w = g && tzGrid(g);
    if (!w) return;
    const dx = Math.round(d.off[0] / w) * w, dy = Math.round(d.off[1] / w) * w;
    d.off = [dx, dy];
    for (const k of d.box || []) { k.l.x = k.x + dx; k.l.y = k.y + dy; }
  }
}
addEventListener('pointerup', tzDragRound, true);
addEventListener('pointercancel', tzDragRound, true);
// a press on Ctrl T's box round Tatreez strokes: refused, said why (before app-stroketf.js's own press)
addEventListener('pointerdown', e => {
  if (typeof ST === 'undefined' || !ST || e.target !== cv || e.button !== 0 || spaceDown || zoomKey || drag) return;
  const n = stNow();
  if (!n || !tzTfHas({ l: n.l, s: n.t.s })) return;
  const p = gpos(e);
  if (!stHit(n.t.q, p.sx, p.sy)) return;      // (a press elsewhere keeps the transform, as ever)
  e.stopImmediatePropagation(); e.preventDefault();
  toast(TZ_SAY);
}, true);
addEventListener('DOMContentLoaded', () => {
  // any other shift of a Tatreez drawing: whole cells
  const shift0 = shiftGlyph;
  shiftGlyph = function (g, dc, dr, base) {
    const w = tzGrid(g);      // (a glyph's or a letter's too: a unit is not a whole number of stitches, and each motif fell its own way)
    return w ? shift0.call(this, g, tzStep(dc, w, TZ_NUDGE.on), tzStep(dr, w, TZ_NUDGE.on), base) : shift0.apply(this, arguments);
  };
  const nudge0 = sgNudge;
  sgNudge = function (dx, dy) {
    const q = strokeSelNow(), w = tzTfHas(q) && tzGrid(q.l);
    return w ? nudge0.call(this, tzStep(dx, w, true), tzStep(dy, w, true)) : nudge0.apply(this, arguments);
  };
  // Ctrl T: its rows on Tatreez strokes are the quarter turns and flips; anything else that would change them is refused
  const cmd0 = stCommand;
  stCommand = function (f) {
    if (!tzTfHas(tzTfTarget())) return cmd0.apply(this, arguments);
    const k = tzTurnKind(f);
    if (k) tzTurn(k); else toast(TZ_SAY);
  };
  const put0 = stPut;
  stPut = function () {
    const n = stNow();
    if (n && tzTfHas({ l: n.l, s: n.t.s })) { toast(TZ_SAY); return false; }
    return put0.apply(this, arguments);
  };
  const rows0 = strokeMenuItems;
  strokeMenuItems = function () {
    const rows = rows0.apply(this, arguments), r = rows[0];
    if (!r || !r.more || r.kbd !== 'Ctrl T' || !tzTfHas(tzTfTarget())) return rows;
    const x = cmdAt[0], y = cmdAt[1], only = () => stRows().filter(it => it === 'sep' || it.label !== 'Free transform').filter((it, i, a) => !(it === 'sep' && (i === 0 || a[i - 1] === 'sep')));
    return [{ ...r, run: () => setTimeout(() => openPop(only(), x, y, false, 'strokeTf'), 0) }, ...rows.slice(1)];
  };
  // the drawing's own turn and slant (the options bar's ∠ / ▱, app-layers.js): not on a Tatreez drawing. The fields are
  // left out (unless the bar is Align / Distribute's: several layers or a group, app-groups.js); a turn asked anyway is
  // refused. A number typed in the bar while it would be refused makes no undo step (a capture listener, before its own)
  const turn0 = turnInk;
  turnInk = function (l) {
    if (!tzOn(l)) return turn0.apply(this, arguments);
    toast(TZ_SAY);
  };
  const bar0 = syncTfBar;
  syncTfBar = function () {
    if (!tzOn(tzBarInk())) return bar0.apply(this, arguments);
    tfBar.hidden = true;
  };
  // (propStart checkpoints only when no gesture is on: one marked as on takes no step, and the redo stack stays)
  addEventListener('input', e => {
    if (propGesture || !tfBar.contains(e.target)) return;
    const n = typeof ST !== 'undefined' && ST && stNow();
    if (n ? tzTfHas({ l: n.l, s: n.t.s }) : tzOn(tzBarInk())) propGesture = true;
  }, true);
  // the Free Transform of several layers: not with a Tatreez drawing among them
  const mt0 = mtStart;
  mtStart = function () {
    if (selLayers().some(tzOn)) return toast(TZ_SAY);
    return mt0.apply(this, arguments);
  };
});
