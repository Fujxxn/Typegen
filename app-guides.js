/* Typegen app: guides, snapping and layout grids in design mode.
   Shares one scope with the other app files (classic scripts, loaded in order by index.html; see app.js).
   font.design.guides = [{ id, axis: 'x' | 'y', at }] in canvas units: 'x' is a vertical line at x = at, 'y' a
   horizontal one. Drag one out of a ruler (top ruler: horizontal, left ruler: vertical); with the Move tool drag a
   guide to move it, drag it back onto its ruler to delete it; right-click it to delete it or type its position.
   board.layout = { cols, colGut, rows, rowGut, m: [top, right, bottom, left], base, baseOff } (units): a layout grid
   drawn on that artboard (columns as tinted bands, the baseline as faint lines). View › Layout grid… sets it.
   Snapping (View › Snap, Alt held: off): pictures and text boxes (snapTargets, app-design.js), brush and line ends,
   pen points, artboards and guides snap to guides, layouts, artboard edges and centres, other layers and the origin;
   to the grid as well with View › Snap to grid (when the grid shows). The magenta lines show what was snapped to.
   Extract layout (a picture's right-click menu): its text read by text recognition (Tesseract.js, pinned, from
   jsDelivr; off under ?regress unless ?ocr=on, and with ?ocr=off; then the picture's own ink is read: layout-grid.js), turned into the
   grid it was set on, and mapped onto the picture itself, an artboard or a new artboard beside it: guides, the
   artboard's layout grid, and text boxes holding the words where they stood. */
'use strict';

/* ---------------- guides ---------------- */
const GUIDE_C = '#00b4ff', SNAP_C = '#ff3d9a';
const guideList = () => font.design.guides || (font.design.guides = []);
let snapShow = [];                      // [{ x } | { y }] in units: what the drag in progress snapped to (cleared by endDrag)
let extractShow = null;                 // { l, g }: the blocks found in a picture, outlined on it while the Extract dialog is open

// where the rulers are on the canvas (CSS px): 'y' = the top ruler (makes horizontal guides), 'x' = the left one
function rulerAt(p) {
  if (!designing() || !ui.rulers) return null;
  const left0 = insets().l - 12;
  if (p.sy >= TOP_H && p.sy <= TOP_H + RULER && p.sx >= left0 + RULER) return 'y';
  if (p.sx >= left0 && p.sx <= left0 + RULER && p.sy >= TOP_H + RULER) return 'x';
  return null;
}
function guideAt(p) {
  if (!designing() || ui.showGuides === false) return null;
  let best = null, bd = 5;
  for (const g of guideList()) {
    const d = g.axis === 'x' ? Math.abs(view.x + g.at * view.z - p.sx) : Math.abs(view.y + g.at * view.z - p.sy);
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}
const guideCursor = p => (rulerAt(p) ? (rulerAt(p) === 'x' ? 'col-resize' : 'row-resize') : tool === 'move' && !ui.lockGuides ? (g => g ? (g.axis === 'x' ? 'col-resize' : 'row-resize') : null)(guideAt(p)) : null);

// pointer down: a ruler makes a new guide; the Move tool on a guide moves it. true: the press was taken
function guideDown(p, e) {
  if (!designing()) return false;
  const r = rulerAt(p);
  if (r) {
    checkpoint();
    if (ui.showGuides === false) setDesignUI({ showGuides: true });
    const g = { id: layerId('G'), axis: r, at: r === 'x' ? p.x : p.y };
    guideList().push(g);
    drag = { k: 'guide', id: g.id, isNew: true, at0: null, T: snapTargets(null) };
    return true;
  }
  if (tool !== 'move' || ui.lockGuides) return false;
  const g = guideAt(p);
  if (!g) return false;
  checkpoint();
  drag = { k: 'guide', id: g.id, at0: g.at, T: snapTargets(null) };
  return true;
}
function guideDragMove(p, e) {
  const g = guideList().find(x => x.id === drag.id);
  if (!g) return;
  drag.del = !!rulerAt(p) || p.sx < 0 || p.sy < 0 || p.sx > cw || p.sy > chh;      // (back onto the ruler: it goes)
  let v = g.axis === 'x' ? p.x : p.y;
  snapShow = [];
  if (snapOn(e)) {
    const s = snapOne([v], g.axis === 'x' ? drag.T.xs : drag.T.ys, 6 / view.z);
    if (s) { v += s.d; snapShow.push(g.axis === 'x' ? { x: s.t, why: s.why, spans: s.spans } : { y: s.t, why: s.why, spans: s.spans }); }
  }
  g.at = snapPx(v);                     // (guides sit on whole design pixels)
  drawSoon();
}
function guideDragEnd(d) {
  snapShow = [];
  const gs = guideList(), g = gs.find(x => x.id === d.id);
  if (g && d.del) { gs.splice(gs.indexOf(g), 1); if (d.isNew) { stepBack(); } }      // (pulled out and put back: nothing happened)
  else if (g && !d.isNew && g.at === d.at0) { stepBack(); }      // a click only: no history step
  draw(); scheduleSave();
}
function deleteGuide(id) { checkpoint(); font.design.guides = guideList().filter(g => g.id !== id); draw(); scheduleSave(); }
function clearGuides() { if (!guideList().length) return; checkpoint(); font.design.guides = []; draw(); scheduleSave(); }
// a guide typed in: "x 120" / "y 80" (design px), or the position of the guide given
function promptGuide(g) {
  const px = v => Math.round(v * Z100 * 10) / 10;
  const read = s => /^\s*([xy])?\s*(-?\d+(?:[.,]\d+)?)\s*(?:px)?\s*$/i.exec(s);
  askText({ text: g ? `Position of the ${g.axis === 'x' ? 'vertical' : 'horizontal'} guide` : 'New guide at', value: g ? px(g.at) : 'x ' + px(viewMid()[0]), unit: 'px', ok: g ? 'Move' : 'Add',
    note: g ? 'From the rulers’ 0' : 'x and a place: a vertical guide. y and a place: a horizontal one', check: s => (read(s) ? '' : g ? 'Type a number, e.g. 120' : 'Type x or y and a place, e.g. x 120') }, s => {
    const m = read(s), at = +m[2].replace(',', '.') / Z100, now = g && guideList().find(q => q.id === g.id);
    if (g && !now) return;
    checkpoint();
    if (now) now.at = at;
    else guideList().push({ id: layerId('G'), axis: (m[1] || 'x').toLowerCase(), at });
    if (ui.showGuides === false) setDesignUI({ showGuides: true });
    draw(); scheduleSave();
  });
}

/* ---------------- snapping ---------------- */
const snapOn = e => designing() && ui.snap !== false && !(e && e.altKey);
// the guides', layouts' and artboards' lines, added to the layers' edges by snapTargets (app-design.js)
// (each with what it is, for the label: snapAdd in app-design.js; each kind only while it is on in View › Snap to)
function guideTargets(xs, ys, skipBoard) {
  const to = ui.snapTo || snapToClean(null), add = snapAdd;
  if (to.guides && ui.showGuides !== false) for (const g of guideList()) add(g.axis === 'x' ? xs : ys, g.at, 'guide');
  for (const b of font.design.boards || []) {
    if (b.id === skipBoard) continue;
    const name = b.name || 'Artboard', X = [b.x, b.x + b.w], Y = [b.y, b.y + b.h];
    if (to.boards) {
      add(xs, b.x, name + ' · left edge', Y); add(xs, b.x + b.w / 2, name + ' · centre', Y); add(xs, b.x + b.w, name + ' · right edge', Y);
      add(ys, b.y, name + ' · top edge', X); add(ys, b.y + b.h / 2, name + ' · centre', X); add(ys, b.y + b.h, name + ' · bottom edge', X);
    }
    if (to.guides && b.layout && ui.showGuides !== false) {
      const L = TGLayout.layoutLines([b.x, b.y, b.w, b.h], b.layout);
      for (const v of L.xs) add(xs, v, 'column', Y); for (const v of L.ys) add(ys, v, 'row', X); for (const v of L.base) add(ys, v, 'baseline grid', X);
    }
  }
  if (ui.snapGrid && ui.showGrid) xs.step = ys.step = gridStep();      // (the grid: snapOne rounds to its step)
}
function gridStep() { let s = 1; while (s * view.z < 10) s *= 2; while (s > 1 / 16 && s * view.z >= 40) s /= 2; return s; }      // (designGrid's minor step)
// p snapped to what is near (within 6 screen px), with the lines it met shown. fallback(p): the point when nothing is near
function designSnapPt(p, e, fallback = q => q, T) {
  snapShow = [];
  if (!snapOn(e)) return fallback(p);
  T = T || snapTargets(null);
  const tol = 6 / view.z;
  // a point first (an anchor, a stroke's end, a centre): both ways at once, within the same reach
  let pt = null, pd = tol * tol;
  for (const q of T.pts || []) { const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (d <= pd) { pd = d; pt = q; } }
  if (pt) { snapShow.push({ x: pt.x, why: pt.why, pt: true, own: [pt.y, pt.y] }, { y: pt.y, pt: true, own: [pt.x, pt.x] }); return { ...p, x: pt.x, y: pt.y }; }
  const sx = snapOne([p.x], T.xs, tol), sy = snapOne([p.y], T.ys, tol);
  if (!sx && !sy) return fallback(p);
  const q = fallback(p), out = { ...p, x: sx ? sx.t : q.x, y: sy ? sy.t : q.y };
  if (sx) snapShow.push({ x: sx.t, why: sx.why, spans: sx.spans, own: [out.y, out.y] }); if (sy) snapShow.push({ y: sy.t, why: sy.why, spans: sy.spans, own: [out.x, out.x] });
  return out;
}
// an artboard being moved: the shift that puts one of its edges or its centre on a line
function boardSnapShift(b, e) {
  snapShow = [];
  if (!snapOn(e)) return [0, 0];
  const xs = [], ys = [], to = ui.snapTo || snapToClean(null);
  snapAdd(xs, 0, 'origin', [0, 0]); snapAdd(ys, 0, 'origin', [0, 0]);
  guideTargets(xs, ys, b.id);
  const s = snapMoved([b.x, b.y, b.x + b.w, b.y + b.h], { xs, ys, boxes: to.boards ? font.design.boards.filter(o => o !== b).map(o => [o.x, o.y, o.x + o.w, o.y + o.h]) : [] }, false, false);
  snapShow = s.guides;
  return s.d;
}
// A box being moved (B), snapped: its edges and centre to what lines up with them (T: snapTargets), or its gaps made equal
// to those beside it, whichever is nearer. noX / noY: held straight that way. d: the shift; guides: all it meets there.
function snapMoved(B, T, noX, noY) {
  const tol = 6 / view.z, b = B.slice(), d = [0, 0], guides = [], NAMES = [['left edge', 'centre', 'right edge'], ['top edge', 'centre', 'bottom edge']];
  const edges = i => [b[i], (b[i] + b[i + 2]) / 2, b[i + 2]], ts = [T.xs, T.ys], no = [noX, noY];
  for (const i of [0, 1]) if (!no[i]) {
    const s = snapOne(edges(i), ts[i], tol), g = gapSnap(b, T.boxes, i, tol);
    d[i] = g && (!s || Math.abs(g.d) < Math.abs(s.d) - 1e-9) ? g.d : s ? s.d : 0;
    b[i] += d[i]; b[i + 2] += d[i];
  }
  for (const i of [0, 1]) if (!no[i]) {
    const own = [b[1 - i], b[3 - i]];
    edges(i).forEach((v, k) => { const s = snapOne([v], ts[i], 1e-5); if (s) guides.push({ [i ? 'y' : 'x']: s.t, why: guides.some(q => !q.gap && (q.y !== undefined) === !!i) ? '' : NAMES[i][k] + ' → ' + s.why, spans: s.spans, own }); });
    const g = gapSnap(b, T.boxes, i, 1e-5);
    if (g) guides.push({ gap: g.g, axis: i, bars: g.bars, why: 'equal gaps' });
  }
  return { d, guides };
}
// b moved along axis i (0 x, 1 y) so that its gap to its neighbour is the one between two things in its row or column, or it
// stands in the middle between two: the nearest such place within tol: { d, g: the gap, bars: [from, to, where across] }
function gapSnap(b, boxes, i, tol) {
  const o = 1 - i, near = q => Math.max(q[i] - b[i + 2], b[i] - q[i + 2], 0);
  let row = (boxes || []).filter(q => q[o] < b[o + 2] && q[o + 2] > b[o]);
  if (row.length < 2) return null;
  if (row.length > 40) row = row.sort((p, q) => near(p) - near(q)).slice(0, 40);
  row.sort((p, q) => p[i] - q[i]);
  const w = b[i + 2] - b[i], mid = (p, q) => { const lo = Math.max(p[o], q[o]), hi = Math.min(p[o + 2], q[o + 2]); return (lo + hi) / 2; };
  let best = null;
  const at = (d, g, bars) => { if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, g, bars }; };
  row.forEach((A, k) => {
    const B = row.slice(k + 1).find(q => q[i] >= A[i + 2] - 1e-9), g = B && B[i] - A[i + 2];
    if (!B || g * Z100 < 1) return;
    const ab = [A[i + 2], B[i], mid(A, B)];
    at(B[i + 2] + g - b[i], g, [ab, [B[i + 2], B[i + 2] + g, mid(B, b)]]);
    at(A[i] - g - b[i + 2], g, [[A[i] - g, A[i], mid(A, b)], ab]);
    const h = (g - w) / 2;
    if (h * Z100 >= 1) at(A[i + 2] + h - b[i], h, [[A[i + 2], A[i + 2] + h, mid(A, b)], [B[i] - h, B[i], mid(B, b)]]);
  });
  return best;
}
// What a drag lines up with: a line from one end of the things on it to the other (box: the thing in hand, when a guide does
// not say), the empty stretch between them in px, and gaps that are equal as measured bars.
function drawSnapLines(list, box) {
  const z = view.z, S = [u => Math.round(view.x + u * z) + 0.5, u => Math.round(view.y + u * z) + 0.5], pills = [];
  // along axis i from a to b, at v across it, a small bar at each end
  const line = (i, a, b, v) => { const P = (u, k) => (i ? [S[0](v) + k, S[1](u)] : [S[0](u), S[1](v) + k]); for (const [p, q] of [[P(a, 0), P(b, 0)], [P(a, -3), P(a, 3)], [P(b, -3), P(b, 3)]]) { ctx.moveTo(...p); ctx.lineTo(...q); } };
  const pill = (i, a, b, v) => { if ((b - a) * z >= 14) pills.push([i, (a + b) / 2, v, String(pxDec() > 1 ? pxNum(b - a) : Math.round((b - a) * Z100 * 10) / 10)]); };
  ctx.save(); ctx.strokeStyle = SNAP_C; ctx.lineWidth = 1; ctx.beginPath();
  for (const g of list) {
    if (g.bars) { for (const [a, b, v] of g.bars) { line(g.axis, a, b, v); pill(g.axis, a, b, v); } continue; }
    const i = g.x !== undefined ? 1 : 0, v = i ? g.x : g.y, own = g.own || (box ? [box[i], box[i + 2]] : null), sp = (g.spans || []).filter(Boolean), over = sp.length ? 0 : 12 / z;      // (a guide or the grid: no ends of its own)
    if (!own) { if (sp.length) line(i, Math.min(...sp.map(s => s[0])), Math.max(...sp.map(s => s[1])), v); continue; }      // (a guide dragged onto something: it runs right across itself)
    line(i, Math.min(own[0], ...sp.map(s => s[0])) - over, Math.max(own[1], ...sp.map(s => s[1])) + over, v);
    if (sp.some(s => s[0] <= own[1] + 1e-6 && s[1] >= own[0] - 1e-6)) continue;      // (side by side on the line: nothing between them)
    const after = Math.min(...sp.map(s => s[0]).filter(q => q > own[1])), before = Math.max(...sp.map(s => s[1]).filter(q => q < own[0]));
    if (Number.isFinite(after)) pill(i, own[1], after, v);
    if (Number.isFinite(before)) pill(i, before, own[0], v);
  }
  ctx.stroke();
  ctx.font = '600 10px Inter, system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  const seen = new Set();
  for (const [i, u, v, t] of pills) {
    const x = i ? S[0](v) : S[0](u), y = i ? S[1](u) : S[1](v), w = ctx.measureText(t).width + 8, k = [i, Math.round((i ? y : x) / 8), t].join();
    if (seen.has(k)) continue;      // (left edge, centre and right edge met at once: the one distance said once)
    seen.add(k);
    ctx.fillStyle = '#c2185b'; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 7, w, 14, 3); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(t, x, y + 0.5);
  }
  ctx.restore();
}
// hd: the handle in hand (4 to 7: a side, which snaps along its own way only)
function boardSnapPt(p, e, skip, hd = -1) {
  const xs = [], ys = [];
  snapAdd(xs, 0, 'origin', [0, 0]); snapAdd(ys, 0, 'origin', [0, 0]);
  guideTargets(xs, ys, skip);
  return designSnapPt(p, e, q => q, { xs: hd === 4 || hd === 6 ? [] : xs, ys: hd === 5 || hd === 7 ? [] : ys });
}
// the lines met by an artboard being drawn or resized, from its whole edge and named by it; one its shape (Shift) took it off again goes
function boardSnapSay(b) {
  snapShow = snapShow.filter(g => {
    const i = g.x !== undefined ? 0 : 1, v = i ? g.y : g.x, E = i ? [b.y, b.y + b.h] : [b.x, b.x + b.w], k = Math.abs(E[0] - v) <= Math.abs(E[1] - v) ? 0 : 1;
    if (Math.abs(E[k] - v) > 0.6 / Z100) return false;
    g.own = i ? [b.x, b.x + b.w] : [b.y, b.y + b.h]; g.why = [['left edge', 'right edge'], ['top edge', 'bottom edge']][i][k] + ' → ' + g.why;
    return true;
  });
}

/* ---------------- drawing: layouts, guides, what was snapped to ---------------- */
function drawGuides() {
  const z = view.z, X = u => Math.round(view.x + u * z) + 0.5, Y = u => Math.round(view.y + u * z) + 0.5;
  if (ui.showGuides !== false) {
    for (const b of font.design.boards || []) {
      if (!b.layout) continue;
      const L = TGLayout.layoutLines([b.x, b.y, b.w, b.h], b.layout), [bx, by, bw, bh] = boardScreen(b);
      if (bx > cw || by > chh || bx + bw < 0 || by + bh < 0) continue;
      ctx.save(); ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
      const [ix0, iy0, ix1, iy1] = L.inner;
      ctx.fillStyle = 'rgba(255,61,154,0.08)';
      if (L.cols.length > 1 || L.rows.length > 1) for (const c of L.cols) for (const r of L.rows) ctx.fillRect(view.x + c[0] * z, view.y + r[0] * z, (c[1] - c[0]) * z, (r[1] - r[0]) * z);
      if (L.base.length && L.base.length * 3 < bh) {        // (the baseline only while its lines stand 3 px or more apart)
        ctx.strokeStyle = 'rgba(0,180,255,0.28)'; ctx.lineWidth = 1; ctx.beginPath();
        for (const y of L.base) { ctx.moveTo(X(ix0), Y(y)); ctx.lineTo(X(ix1), Y(y)); }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,61,154,0.45)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.strokeRect(X(ix0), Y(iy0), Math.round((ix1 - ix0) * z), Math.round((iy1 - iy0) * z));
      ctx.restore();
    }
    ctx.strokeStyle = GUIDE_C; ctx.lineWidth = 1; ctx.beginPath();
    for (const g of guideList()) {
      if (drag && drag.k === 'guide' && drag.id === g.id && drag.del) continue;
      if (g.axis === 'x') { ctx.moveTo(X(g.at), 0); ctx.lineTo(X(g.at), chh); } else { ctx.moveTo(0, Y(g.at)); ctx.lineTo(cw, Y(g.at)); }
    }
    ctx.stroke();
  }
  if (extractShow) drawExtractShow();
  if (snapShow.length) {
    drawSnapLines(snapShow);
    const pt = snapShow.find(s => s.pt && s.x !== undefined), py = snapShow.find(s => s.pt && s.y !== undefined);
    if (pt && py) { ctx.strokeStyle = SNAP_C; ctx.lineWidth = 1.5; ctx.strokeRect(X(pt.x) - 4, Y(py.y) - 4, 8, 8); }      // (a point met: a small square on it)
    drawSnapLabels(snapShow);
  }
  if (drag && drag.k === 'guide') {     // the dragged guide's position, beside the pointer
    const g = guideList().find(x => x.id === drag.id);
    if (g && !drag.del && mouseAt) {
      const t = `${g.axis === 'x' ? 'X' : 'Y'} ${pxDec() > 1 ? pxNum(g.at) : Math.round(g.at * Z100 * 10) / 10}`;
      ctx.font = '11px Inter, system-ui, sans-serif';
      const w = ctx.measureText(t).width + 10, x = mouseAt[0] + 12, y = mouseAt[1] + 14;
      ctx.fillStyle = 'rgba(30,30,30,0.92)'; ctx.fillRect(x, y, w, 18);
      ctx.fillStyle = '#fff'; ctx.fillText(t, x + 5, y + 13);
    }
  }
}

/* ---------------- layout grid on an artboard ---------------- */
// the artboard a layout command and an export work on: the selected one, else the one the layer in hand is on while most of it
// is in view (selecting a layer lets go of its artboard), else the one looked at (boardsByView)
function layoutBoard() {
  if (selBoard()) return selBoard();
  const b = boardOf(currentLayer()), n = insets(), k = view.z;
  const seen = b ? Math.max(0, Math.min((cw - n.r - view.x) / k, b.x + b.w) - Math.max((n.l - view.x) / k, b.x)) * Math.max(0, Math.min((chh - n.b - view.y) / k, b.y + b.h) - Math.max((n.t - view.y) / k, b.y)) : 0;
  return b && seen >= b.w * b.h / 2 ? b : boardsByView()[0] || null;
}
// the artboards, the one a look at the canvas means first: under the middle of the view (of what the windows leave free of it),
// else the most of it in view, else the nearest
function boardsByView() {
  const bs = font.design.boards || [], n = insets(), k = view.z, x0 = (n.l - view.x) / k, y0 = (n.t - view.y) / k, x1 = (cw - n.r - view.x) / k, y1 = (chh - n.b - view.y) / k, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const at = b => {
    const seen = Math.max(0, Math.min(x1, b.x + b.w) - Math.max(x0, b.x)) * Math.max(0, Math.min(y1, b.y + b.h) - Math.max(y0, b.y));
    const far = Math.hypot(Math.max(b.x - cx, 0, cx - b.x - b.w), Math.max(b.y - cy, 0, cy - b.y - b.h));
    return { b, seen, far };
  };
  return bs.map(at).sort((p, q) => (q.far === 0) - (p.far === 0) || q.seen - p.seen || p.far - q.far).map(p => p.b);
}
let layoutDlg = null;
// Enter in a field is OK (the browser takes the first button of the form: a gutter typed and Enter took the whole grid away)
const enterIsOk = dlg => dlg.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); dlg.close('ok'); } });
// a window about something on the canvas (box: its x0, y0, x1, y1): beside it, where there is most room, not over it
function dlgBeside(dlg, box) {
  const r = cv.getBoundingClientRect(), w = dlg.offsetWidth, h = dlg.offsetHeight, gap = 16, e = 8, W = innerWidth, H = innerHeight;
  const x0 = Math.max(r.left, r.left + view.x + box[0] * view.z), x1 = Math.min(r.right, r.left + view.x + box[2] * view.z), y0 = Math.max(r.top, r.top + view.y + box[1] * view.z), y1 = Math.min(r.bottom, r.top + view.y + box[3] * view.z);
  const keep = (v, size, all) => Math.max(e, Math.min(v, all - size - e)), mx = keep((x0 + x1 - w) / 2, w, W), my = keep((y0 + y1 - h) / 2, h, H);
  const spots = [[W - x1 - w, x1 + gap, my], [x0 - w, x0 - gap - w, my], [H - y1 - h, mx, y1 + gap], [y0 - h, mx, y0 - gap - h]].sort((a, b) => b[0] - a[0]);
  // (no room on any side: over as little of it as can be, at the side with the most)
  Object.assign(dlg.style, { margin: '0', left: keep(spots[0][1], w, W) + 'px', top: keep(spots[0][2], h, H) + 'px', right: 'auto', bottom: 'auto' });
}
function openLayoutDlg(b) {
  b = b || layoutBoard();
  if (!b) return toast('Make an artboard first (Shift V), then give it a layout grid');
  const px = 1 / Z100, was = b.layout ? JSON.parse(JSON.stringify(b.layout)) : null;
  checkpoint();
  if (!layoutDlg) {
    layoutDlg = document.createElement('dialog');
    layoutDlg.id = 'layoutDlg';
    layoutDlg.setAttribute('aria-labelledby', 'lgTitle');
    const num = (id, title) => `<input id="${id}" type="number" min="0" step="1" title="${title}" aria-label="${title}">`;
    layoutDlg.innerHTML = `<form method="dialog">
      <h3 id="lgTitle">Layout grid</h3>
      <select id="lgPreset" title="Ready-made layouts" aria-label="Ready-made layouts">
        <option value="">Custom</option><option value="cols12">12 columns</option><option value="cols6">6 columns</option><option value="cols4">4 columns</option>
        <option value="modular">Modular 6 × 6</option><option value="thirds">Rule of thirds</option><option value="baseline">Baseline 8 px</option></select>
      <div class="lg-grid">
        <span>Columns</span>${num('lgCols', 'Columns')}<span>Gutter</span>${num('lgColGut', 'Column gutter (px)')}
        <span>Rows</span>${num('lgRows', 'Rows')}<span>Gutter</span>${num('lgRowGut', 'Row gutter (px)')}
        <span>Top</span>${num('lgMt', 'Top margin (px)')}<span>Bottom</span>${num('lgMb', 'Bottom margin (px)')}
        <span>Left</span>${num('lgMl', 'Left margin (px)')}<span>Right</span>${num('lgMr', 'Right margin (px)')}
        <span>Baseline</span>${num('lgBase', 'Baseline step (px), 0: none')}<span></span><span></span>
      </div>
      <div class="dlg-actions"><button value="remove" id="lgRemove">Remove</button><span style="flex:1"></span><button value="cancel">Cancel</button><button value="ok" class="primary">OK</button></div>
    </form>`;
    enterIsOk(layoutDlg);
    document.body.append(layoutDlg);
  }
  const $l = id => layoutDlg.querySelector('#' + id), P = v => Math.round(v / px * 10) / 10;
  const show = L => {
    L = L || { cols: 1, colGut: 0, rows: 1, rowGut: 0, m: [0, 0, 0, 0], base: 0 };
    $l('lgCols').value = L.cols || 1; $l('lgColGut').value = P(L.colGut || 0); $l('lgRows').value = L.rows || 1; $l('lgRowGut').value = P(L.rowGut || 0);
    $l('lgMt').value = P(L.m[0]); $l('lgMr').value = P(L.m[1]); $l('lgMb').value = P(L.m[2]); $l('lgMl').value = P(L.m[3]); $l('lgBase').value = P(L.base || 0);
  };
  const read = () => {
    const n = id => Math.max(0, +$l(id).value || 0);
    const L = { cols: Math.max(1, Math.round(n('lgCols'))), colGut: n('lgColGut') * px, rows: Math.max(1, Math.round(n('lgRows'))), rowGut: n('lgRowGut') * px, m: [n('lgMt') * px, n('lgMr') * px, n('lgMb') * px, n('lgMl') * px] };
    if (n('lgBase') > 0) { L.base = n('lgBase') * px; if (b.layout && b.layout.baseOff) L.baseOff = b.layout.baseOff; }
    return L;
  };
  layoutDlg.querySelector('#lgTitle').textContent = `Layout grid: ${b.name}`;
  // (none yet: 12 columns to start from; one column with nothing round it was a grid nobody could see)
  $l('lgPreset').value = was ? '' : 'cols12';
  show(was || TGLayout.PRESETS.cols12(b.w, b.h, px));
  $l('lgRemove').disabled = !was;
  const live = () => { b.layout = read(); if (ui.showGuides === false) ui.showGuides = true; draw(); };
  layoutDlg.oninput = e => { if (e.target.id === 'lgPreset') { if (!e.target.value) return; show(TGLayout.PRESETS[e.target.value](b.w, b.h, px)); } else $l('lgPreset').value = ''; live(); };
  layoutDlg.onclose = () => {
    const v = layoutDlg.returnValue;
    if (v === 'ok') { b.layout = read(); setDesignUI({ showGuides: true }); }
    else if (v === 'remove') delete b.layout;
    else { if (was) b.layout = was; else delete b.layout; stepBack(); }
    draw(); scheduleSave();
  };
  layoutDlg.returnValue = '';
  layoutDlg.showModal();
  dlgBeside(layoutDlg, [b.x, b.y, b.x + b.w, b.y + b.h]);
  live();
}

/* ---------------- extract a layout grid from a picture ---------------- */
const OCR_VER = '5.1.1', OCR_LIB = `https://cdn.jsdelivr.net/npm/tesseract.js@${OCR_VER}/dist/tesseract.min.js`;
const ocrAllowed = () => /[?&]ocr=on/.test(location.search) || !/[?&](regress|ocr=off)/.test(location.search);      // (?ocr=on: on in a test page too)
let ocrWorker = null;
function loadScript(src) {
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => no(new Error('could not load ' + src)); document.head.append(s); });
}
// the picture's text lines as read by Tesseract: [{ x, y, w, h, text }] in the canvas's pixels
async function ocrLines(canvas, progress) {
  if (!window.Tesseract) await loadScript(OCR_LIB);
  if (!ocrWorker) ocrWorker = await Tesseract.createWorker('eng', 1, {
    workerPath: `https://cdn.jsdelivr.net/npm/tesseract.js@${OCR_VER}/dist/worker.min.js`, corePath: `https://cdn.jsdelivr.net/npm/tesseract.js-core@${OCR_VER}`,
    logger: m => { if (progress && m && typeof m.progress === 'number') progress(m.status || '', m.progress); },
  });
  const { data } = await ocrWorker.recognize(canvas);
  const lines = data.lines || (data.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(p => p.lines || []));
  // (Tesseract reads across columns: a line is cut where the gap between two words is wider than the line is tall)
  const out = [];
  for (const l of lines) {
    if (!l || !l.bbox || (l.confidence ?? 100) < 55 || !/[\p{L}\p{N}]/u.test(l.text || '')) continue;
    const h = l.bbox.y1 - l.bbox.y0, ws = (l.words || []).filter(w => w.bbox && (w.text || '').trim()).sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const runs = [];
    for (const w of ws) { const r = runs[runs.length - 1]; if (r && w.bbox.x0 - r[r.length - 1].bbox.x1 <= h * 1.1) r.push(w); else runs.push([w]); }
    if (runs.length < 2) { out.push({ x: l.bbox.x0, y: l.bbox.y0, w: l.bbox.x1 - l.bbox.x0, h, text: (l.text || '').trim() }); continue; }
    for (const r of runs) {
      const x0 = Math.min(...r.map(w => w.bbox.x0)), y0 = Math.min(...r.map(w => w.bbox.y0)), x1 = Math.max(...r.map(w => w.bbox.x1)), y1 = Math.max(...r.map(w => w.bbox.y1));
      out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, text: r.map(w => w.text.trim()).join(' ') });
    }
  }
  return out;
}
async function extractLayout(l) {
  const e = MEDIA.get(l.media.id);
  if (!e || e.status !== 'ready' || !e.img) return toast('The picture is still loading');
  const img = e.img, W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height, k = Math.min(1, 1400 / Math.max(W0, H0));
  const W = Math.max(1, Math.round(W0 * k)), H = Math.max(1, Math.round(H0 * k));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g2 = c.getContext('2d', { willReadFrequently: true });
  g2.drawImage(img, 0, 0, W, H);
  const data = g2.getImageData(0, 0, W, H).data;
  let lines = null;
  if (ocrAllowed()) {
    toast('Reading the text…', 120000);
    try { lines = await ocrLines(c, (s, v) => { if (/recogniz/i.test(s)) toast(`Reading the text… ${Math.round(v * 100)}%`, 120000); }); $('#toast').hidden = true; }
    catch (err) { console.warn('text recognition', err); toast('Text recognition is not available: reading the layout from the picture alone'); }
  }
  const g = TGLayout.readPicture(data, W, H, lines ? { lines } : {});
  g.ocr = !!lines; g.scale = W0 / W;
  if (!font.design.layers.includes(l)) return;      // (deleted, or another project opened, while the text was read)
  if (!g.blocks.length) return toast(`No layout found in “${l.name}”: it needs text or shapes on a plain background`, 5000);      // ("Layout found: 1 column, margins 0" on a plain picture)
  openExtractDlg(l, g);
}
// image pixel (x, y) -> canvas units on the picture as it stands (turned, slanted, distorted)
function picMap(l, g) { const f = squareToQuad(worldQuad(l)); return f ? (x, y) => f(x / g.W, y / g.H) : (x, y) => [l.x + x / g.W * l.w, l.y + y / g.H * l.h]; }
function drawExtractShow() {
  const { l, g } = extractShow, f = picMap(l, g), S = ([x, y]) => [view.x + x * view.z, view.y + y * view.z];
  ctx.save(); ctx.lineWidth = 1.5;
  for (const b of g.blocks) {
    const q = [f(b.x, b.y), f(b.x + b.w, b.y), f(b.x + b.w, b.y + b.h), f(b.x, b.y + b.h)].map(S);
    ctx.strokeStyle = b.kind === 'text' ? GUIDE_C : SNAP_C; ctx.fillStyle = b.kind === 'text' ? 'rgba(0,180,255,0.12)' : 'rgba(255,61,154,0.08)';
    ctx.beginPath(); q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,61,154,0.7)'; ctx.setLineDash([4, 3]); ctx.beginPath();
  for (const x of g.vGuides) { const a = S(f(x, 0)), b = S(f(x, g.H)); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
  ctx.stroke(); ctx.restore();
}
let extractDlg = null;
function openExtractDlg(l, g) {
  if (!extractDlg) {
    extractDlg = document.createElement('dialog');
    extractDlg.id = 'extractDlg';
    extractDlg.setAttribute('aria-labelledby', 'exTitle');
    extractDlg.innerHTML = `<form method="dialog">
      <h3 id="exTitle">Layout found</h3>
      <p id="exSum" class="muted"></p>
      <label class="row" title="Where the layout goes"><span>Map onto</span><select id="exTo"></select></label>
      <label class="ex-chk"><input type="checkbox" id="exGuides" checked> Guides</label>
      <label class="ex-chk"><input type="checkbox" id="exLayout" checked> Layout grid (artboards)</label>
      <label class="ex-chk"><input type="checkbox" id="exText" checked> Text boxes</label>
      <div class="dlg-actions"><button value="cancel">Cancel</button><button value="ok" class="primary">Apply</button></div>
    </form>`;
    enterIsOk(extractDlg);
    document.body.append(extractDlg);
  }
  const $x = id => extractDlg.querySelector('#' + id), px = v => Math.round(v * g.scale);      // (sizes in the picture's own pixels)
  const text = g.blocks.filter(b => b.kind === 'text'), words = text.filter(b => b.text).length;
  $x('exSum').textContent = `${g.cols} column${g.cols > 1 ? 's' : ''}${g.cols > 1 ? ` · gutter ${px(g.colGut)} px` : ''} · margins ${g.m.map(px).join(' / ')} px · ${text.length} text block${text.length === 1 ? '' : 's'}${g.base ? ` · baseline ${px(g.base)} px` : ''}` +
    (g.ocr ? (words ? ' · words read' : ' · no words read') : ' · shapes only (no text recognition)');
  const to = $x('exTo');
  to.replaceChildren(...[['pic', 'This picture'], ['new', 'New artboard beside it'], ...(font.design.boards || []).map(b => ['b:' + b.id, b.name])].map(([v, t]) => Object.assign(document.createElement('option'), { value: v, textContent: t })));
  to.value = (font.design.boards || []).length ? 'b:' + (layoutBoard() || font.design.boards[0]).id : 'new';
  const sync = () => { $x('exLayout').disabled = to.value === 'pic'; $x('exText').disabled = !text.length; };
  to.onchange = sync; sync();
  extractShow = { l, g }; draw();
  extractDlg.onclose = () => {
    extractShow = null;
    if (extractDlg.returnValue === 'ok') applyExtract(l, g, to.value, { guides: $x('exGuides').checked, layout: !$x('exLayout').disabled && $x('exLayout').checked, text: !$x('exText').disabled && $x('exText').checked });
    else draw();
  };
  extractDlg.returnValue = '';
  extractDlg.showModal();
  dlgBeside(extractDlg, quadBounds(l));
  extractDlg.querySelector('.primary').focus();      // (Enter applies; it opened the list of places)
}
// the layout g (picture pixels) placed onto the picture, an artboard ('b:<id>') or a new artboard beside the picture
function applyExtract(l, g, where, o) {
  checkpoint();
  let map, sx, sy, board = null;
  if (where === 'pic') { map = picMap(l, g); const bb = quadBounds(l); sx = (bb[2] - bb[0]) / g.W; sy = (bb[3] - bb[1]) / g.H; }
  else {
    if (where === 'new') {
      const bb = quadBounds(l), gap = 80 / Z100;
      board = { id: layerId('B'), name: `Layout of ${l.name}`.slice(0, 40), x: snapPx(bb[2] + gap), y: snapPx(bb[1]), w: snapPx(bb[2] - bb[0]), h: snapPx(bb[3] - bb[1]), locked: false };
      boardList().push(board);
    } else board = boardById(where.slice(2));
    if (!board) return;
    sx = board.w / g.W; sy = board.h / g.H;
    map = (x, y) => [board.x + x * sx, board.y + y * sy];
  }
  const s = Math.sqrt(sx * sy);
  if (o.layout && board) board.layout = { cols: g.cols, colGut: g.colGut * sx, rows: 1, rowGut: 0, m: [g.m[0] * sy, g.m[1] * sx, g.m[2] * sy, g.m[3] * sx], ...(g.base ? { base: g.base * sy, baseOff: g.baseOff * sy } : {}) };
  let nG = 0;
  if (o.guides) {
    const gs = guideList(), add = (axis, at) => { at = snapPx(at); if (gs.some(q => q.axis === axis && Math.abs(q.at - at) < 0.5 / Z100)) return; gs.push({ id: layerId('G'), axis, at }); nG++; };
    // (columns are drawn by the layout grid when the artboard gets one; otherwise they become guides)
    const xs = o.layout && board ? [g.m[3], g.W - g.m[1]] : [...g.vGuides, g.m[3], g.W - g.m[1]];
    for (const x of xs) add('x', map(x, g.H / 2)[0]);
    for (const y of [...g.hGuides, g.m[0]]) add('y', map(g.W / 2, y)[1]);
  }
  let nT = 0;
  if (o.text) {
    const blocks = g.blocks.filter(b => b.kind === 'text').sort((a, b) => a.y - b.y || a.x - b.x);
    for (const b of blocks) {
      const [x, y] = map(b.x, b.y), lines = b.lines.length;
      const size = Math.max(0.2, b.lineH * s / 0.85), leading = lines > 1 ? Math.min(3, Math.max(0.8, b.pitch * s / size)) : 1.2;
      const text = b.text || Array.from({ length: lines }, () => 'Text').join('\n');
      const t = Object.assign(newTextLayer(text, x, y), { size, leading, align: b.align, color: b.color || '#111111', weight: lines >= 3 ? 400 : 600, bw: b.w * sx * 1.15, bh: Math.max(b.h * sy, size * leading * lines), pv: 1, autoName: true });
      if (b.text) { t.name = b.text.split('\n')[0].slice(0, 28); t.autoName = false; }
      insertLayer(t); nT++;
    }
  }
  if (o.guides || o.layout) setDesignUI({ showGuides: true });
  if (typeof adoptLayers === 'function') adoptLayers();
  if (board) selectBoard(board.id);
  renderLayers(); draw(); scheduleSave();
  toast([nG && `${nG} guide${nG > 1 ? 's' : ''}`, o.layout && board && `${g.cols}-column layout on “${board.name}”`, nT && `${nT} text box${nT > 1 ? 'es' : ''}`].filter(Boolean).join(' · ') || 'Nothing new to add');
}

// what was snapped to, written in the snap colour beside the pointer (Illustrator's smart guides): one line per line met
function drawSnapLabels(list) {
  if (!list || !list.length || (ui.snapTo && ui.snapTo.labels === false) || !mouseAt) return;
  const seen = new Set(), rows = [];
  for (const s of list) if (s.why && !seen.has(s.why)) { seen.add(s.why); rows.push(s.why); }
  if (!rows.length) return;
  ctx.save();
  ctx.font = '600 11px Inter, system-ui, sans-serif'; ctx.textBaseline = 'middle';
  const w = Math.max(...rows.map(t => ctx.measureText(t).width)) + 10, h = rows.length * 15 + 4;
  let x = mouseAt[0] + 14, y = mouseAt[1] + 48;      // (under the chip and the size pill, which ride there: it lay behind them)
  if (x + w > cw - 4) x = mouseAt[0] - 14 - w;
  if (y + h > chh - 4) y = mouseAt[1] - 16 - h;
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = SNAP_C;
  rows.forEach((t, i) => ctx.fillText(t, x + 5, y + 2 + 7.5 + i * 15));
  ctx.restore();
}

/* ---------------- menus ---------------- */
function guideMenuItems() {
  return [
    { label: 'Show guides', fold: 'Guides', head: true, kbd: 'Ctrl ;', checked: ui.showGuides !== false, run: () => setDesignUI({ showGuides: ui.showGuides === false }) },
    { label: 'Lock guides', fold: 'Guides', kbd: 'Ctrl Alt ;', checked: !!ui.lockGuides, run: () => setDesignUI({ lockGuides: !ui.lockGuides }) },
    { label: 'Snap', fold: 'Snap', head: true, kbd: 'Ctrl Shift ;', checked: ui.snap !== false, run: () => { setDesignUI({ snap: ui.snap === false }); renderLayers(); } },
    { label: 'Snap to grid', fold: 'Snap', checked: !!ui.snapGrid, disabled: !ui.showGrid || ui.snap === false, run: () => setDesignUI({ snapGrid: !ui.snapGrid }) },
    ...SNAP_KINDS.map(([k, name]) => ({ label: 'Snap to ' + name.toLowerCase(), fold: 'Snap', checked: ui.snap !== false && ui.snapTo[k], disabled: ui.snap === false, run: () => setDesignUI({ snapTo: { ...ui.snapTo, [k]: !ui.snapTo[k] } }) })),
    { label: 'Snap labels', fold: 'Snap', checked: ui.snapTo.labels !== false, disabled: ui.snap === false, run: () => setDesignUI({ snapTo: { ...ui.snapTo, labels: !ui.snapTo.labels } }) },
    { label: 'New guide…', fold: 'Guides', run: () => promptGuide(null) },
    { label: 'Layout grid…', fold: 'Guides', disabled: !(font.design.boards || []).length, why: 'An artboard has one: make one first (Shift V)', run: () => openLayoutDlg() },
    { label: 'Clear guides', fold: 'Guides', disabled: !guideList().length, run: clearGuides },
  ];
}
// keys: Ctrl ; guides on / off, Ctrl Alt ; lock them, Ctrl Shift ; snapping. true: the key was taken
function guideKey(e) {
  if (!designing() || e.code !== 'Semicolon' || !(e.ctrlKey || e.metaKey)) return false;
  e.preventDefault();
  if (e.shiftKey) { setDesignUI({ snap: ui.snap === false }); toast(ui.snap !== false ? 'Snap on' : 'Snap off'); }
  else if (e.altKey) { setDesignUI({ lockGuides: !ui.lockGuides }); toast(ui.lockGuides ? 'Guides locked' : 'Guides unlocked'); }
  else setDesignUI({ showGuides: ui.showGuides === false });
  return true;
}
