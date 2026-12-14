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
const TZ = { motif: null, rot: 0, flip: false, thread: 0, cat: null };      // (cat: the Switcher's category last picked)
const TZ_RED = '#a3201d', TZ_THREADS0 = [{ color: TZ_RED }];
// Shift and Alt as the stroke is let go (finishStroke has no event)
const TZ_KEYS = { alt: false, shift: false };
addEventListener('keydown', e => { TZ_KEYS.alt = e.altKey; TZ_KEYS.shift = e.shiftKey; }, true);
addEventListener('keyup', e => { TZ_KEYS.alt = e.altKey; TZ_KEYS.shift = e.shiftKey; }, true);
addEventListener('blur', () => { TZ_KEYS.alt = TZ_KEYS.shift = false; });
// the keys the press had, when it was a Tatreez press (app-pointer.js has the event; read once by tzFinish)
const TZ_PRESS = { on: false, alt: false, shift: false };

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
    for (const m of list) if (m && typeof m.id === 'string' && !seen.has(m.id)) { seen.add(m.id); out.push(own && !m.source ? { ...m, source: 'user' } : m); }
  return out;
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
  if (tool !== 'brush' || brushId() !== 'tatreez') return false;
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
// R turns the motif in hand a quarter, Shift R flips it, Esc puts it down. Only with the Tatreez brush (or the Line
// tool with it) in hand; otherwise R / Shift R / Esc keep their own meaning.
const tzInHand = () => (tool === 'brush' || tool === 'line') && brushId() === 'tatreez';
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
  add.className = 'tz-add'; add.textContent = '+'; add.title = 'Add a thread'; add.disabled = !l;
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
const tzBarKey = () => (brushId() === 'tatreez' ? JSON.stringify([TZ.motif && TZ.motif.id, TZ.rot, TZ.flip, TZ.thread, (tzLayer() || {}).tzThreads || 0, tzLibrary().length]) : '');
