/* Typegen app: the Tatreez (Palestinian cross-stitch) brush on a layer. The brush engine only ever draws one stroke's own
   cells (tatreez.js's node, for previews); the piece is composed here, from every Tatreez stroke of a drawing layer (or
   glyph) in drawing order, by TGTatreez.compose, and kept per layer until its strokes or threads change (tzPiece). That
   cell map is the one source of truth: the layer's ink (buildContours, app.js), its bounds (inkBounds) and the Chart
   look (tzPaint, from the ink kind's paint in app-design.js) all read it.

   A stroke keeps what it is in st.tz (op stitch / place / fill / erase, a copy of the motif it used, its turn, flip and
   thread map; tzClean, called by cleanStrokes), decided when it is let go (tzFinish, first thing in finishStroke). The
   layer's threads are l.tzThreads = [{ color, code?, name? }] (a look, saved): a placed motif's threads are matched to
   them (tzMatchThread). Spec: docs/superpowers/specs/2026-12-14-tatreez-brush-design.md. Check: node _test/regress/ui.js tatreez */

/* ---------------- what is in hand ---------------- */
// the motif in hand (a motif record, or null: plain stitching), its turn and flip, the thread plain stitches take (not saved)
const TZ = { motif: null, rot: 0, flip: false, thread: 0 };
const TZ_RED = '#a3201d', TZ_THREADS0 = [{ color: TZ_RED }];
// Shift and Alt as the stroke is let go (finishStroke has no event)
const TZ_KEYS = { alt: false, shift: false };
addEventListener('keydown', e => { TZ_KEYS.alt = e.altKey; TZ_KEYS.shift = e.shiftKey; }, true);
addEventListener('keyup', e => { TZ_KEYS.alt = e.altKey; TZ_KEYS.shift = e.shiftKey; }, true);
addEventListener('blur', () => { TZ_KEYS.alt = TZ_KEYS.shift = false; });

const tzIs = st => !!st && st.brush === 'tatreez';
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
// none in hand the line is stitched in the current thread. mods: { alt, shift } (default: the keys held now).
function tzFinish(st, raw, mods = TZ_KEYS) {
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
  } else tz = { op: 'stitch', thread: tzIdx(TZ.thread) ? TZ.thread : 0 };
  st.tz = tz;
  return true;
}

/* ---------------- the piece ---------------- */
// { cells: Map 'i,j' → { t, s, from }, fills, ink, w, bounds } of a layer or glyph; from: the stroke's index in g.strokes.
// Kept per layer by its Tatreez strokes and threads. The stroke still in the hand (drag.st, no st.tz yet) is a stitch in
// the thread in hand; any other without st.tz a stitch in thread 0 (TZ_PLAIN, as cleanStrokes reads it).
// TZ_STATS.made counts the pieces composed (the regression scene checks a paint does not compose again).
const TZ_KEPT = new WeakMap(), TZ_STATS = { made: 0 };
function tzPiece(g) {
  const all = (g && g.strokes) || [], w = tzGrid(g);
  const hand = typeof drag !== 'undefined' && drag && drag.st, inHand = st => (st === hand ? { op: 'stitch', thread: tzIdx(TZ.thread) ? TZ.thread : 0 } : TZ_PLAIN);
  const key = JSON.stringify([w, all.map(st => (tzIs(st) ? [st.pts, st.tz || inHand(st)] : 0)), g && g.tzThreads || 0]), kept = TZ_KEPT.get(g);
  if (kept && kept.key === key) return kept;
  TZ_STATS.made++;
  const strokes = all.map(st => (!tzIs(st) ? { pts: [] } : st.tz ? st : { pts: st.pts, w: st.w, tz: inHand(st) }));
  const { cells, fills } = w ? TGTatreez.compose(strokes, w) : { cells: new Map(), fills: [] };
  let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
  for (const k of cells.keys()) { const c = k.indexOf(','), i = +k.slice(0, c), j = +k.slice(c + 1); if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
  const out = { key, w, cells, fills, ink: w ? TGTatreez.inkOf(cells, w) : [], bounds: i0 <= i1 ? [i0 * w, j0 * w, (i1 + 1) * w, (j1 + 1) * w] : null };
  if (g) TZ_KEPT.set(g, out);
  return out;
}
// [x0, y0, x1, y1] of the cells in design units, or null
const tzBounds = l => tzPiece(l).bounds;

/* ---------------- the Chart look ---------------- */
// Painted into c in the layer's units (from the ink kind's paint, in place of the plain ink fill): each cell a square of
// its thread's colour, inset half a screen pixel (a half stitch: a bar along its slant); thin grid lines over the piece
// once a cell is 6 screen pixels or more, bold every 10 cells (counted from the layer's origin). Other brushes' strokes:
// plain ink on top, as the Wildstyle look draws them.
function tzPaint(c, l) {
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
      const [x0, y0, x1, y1] = P.bounds, thin = new Path2D(), bold = new Path2D();
      for (let x = x0; x <= x1 + w / 2; x += w) { const p = Math.round(x / w) % 10 === 0 ? bold : thin; p.moveTo(x, y0); p.lineTo(x, y1); }
      for (let y = y0; y <= y1 + w / 2; y += w) { const p = Math.round(y / w) % 10 === 0 ? bold : thin; p.moveTo(x0, y); p.lineTo(x1, y); }
      c.lineCap = 'butt';
      c.lineWidth = 1 / k; c.strokeStyle = 'rgba(0, 0, 0, 0.14)'; c.stroke(thin);
      c.lineWidth = 1.6 / k; c.strokeStyle = 'rgba(0, 0, 0, 0.42)'; c.stroke(bold);
    }
  }
  const rest = (l.strokes || []).filter(st => !tzIs(st));      // other brushes' strokes: plain ink, on top
  if (rest.length || (l.paths || []).length || (l.cells && l.cells.size)) {
    const p = new Path2D(toD(buildContours({ ...l, strokes: rest })));
    c.fillStyle = l.color || '#111111'; c.fill(p, 'nonzero');
  }
}
