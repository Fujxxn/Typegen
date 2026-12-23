/* Typegen app: Free Transform (Ctrl T) of strokes, as Photoshop's, in design mode with the Move tool: the strokes or stroke
   groups selected in a drawing (app-strokes.js), or the whole drawing when none are, changed together as one thing, so
   they keep their places to each other. They stay strokes: every point goes through one mapping, from the box they had to
   the four corners now, and a stroke's thickness grows with it.
   ST = { id, s, p: their indices, base: { s, p } as they were at its start, box, q: the four corners now, n: [strokes,
   paths] the layer has, from: undo steps then }. Corner: scale in proportion (Shift: freely, Alt: from the middle); side:
   one way; outside a corner: turn (Shift: 15 degree steps); inside: move (Shift: straight); Ctrl + corner: distort,
   Ctrl Alt + corner: perspective, Ctrl + side: skew. W, H, turn, skew in the options bar; right-click: Rotate, Flip.
   Enter or a press elsewhere keeps it, Esc puts everything back; one undo step per drag.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js stroketf */
'use strict';

/* ---------------- the mapping ---------------- */
// [x0, y0, x1, y1] round the strokes and paths, half their thickness included
function stBox(S, P) {
  let b = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x, y, r) => { b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], y - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], y + r); };
  for (const st of S) for (let i = 0; i + 1 < st.pts.length; i += 2) add(st.pts[i], st.pts[i + 1], (st.w || 0) / 2 * (st.pr ? st.pr[i / 2] || 1 : 1));
  for (const pt of P) for (const [x, y] of strokePathPoly(pt)) add(x, y, 0);
  if (!(b[0] <= b[2])) return null;
  const m = 0.02;                        // (a straight line has no height of its own)
  return [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
}
const stCorners = b => [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
const stMid = q => [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
// the box -> the corners: at(x, y), and k(x, y): how much larger things are there. null: the corners cross or lie in a line
function stMap(box, q) {
  let turn = 0;
  for (let i = 0; i < 4; i++) {          // all four corners turn the same way
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-9 || (turn && Math.sign(z) !== turn)) return null;
    turn = Math.sign(z);
  }
  const f = squareToQuad(q);
  if (!f) return null;
  const w = box[2] - box[0], h = box[3] - box[1], at = (x, y) => f((x - box[0]) / w, (y - box[1]) / h), e = Math.max(w, h) * 1e-4;
  const k = (x, y) => { const o = at(x, y), a = at(x + e, y), b = at(x, y + e); return Math.sqrt(Math.abs((a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]))) / e; };
  const flat = Math.abs(f.H[6]) < 1e-9 && Math.abs(f.H[7]) < 1e-9;      // (no perspective: the same everywhere)
  return { at, k, flat, flip: turn < 0 };
}
const stR = v => Math.round(v * 1e4) / 1e4;
function stStroke(st, m) {
  const pts = new Array(st.pts.length), ks = [];
  for (let i = 0; i + 1 < st.pts.length; i += 2) { const q = m.at(st.pts[i], st.pts[i + 1]); pts[i] = stR(q[0]); pts[i + 1] = stR(q[1]); if (!m.flat) ks.push(m.k(st.pts[i], st.pts[i + 1])); }
  const k = m.flat ? m.k(st.pts[0], st.pts[1]) : ks.reduce((a, v) => a + v, 0) / ks.length, o = { ...st, pts };
  if (st.w != null) o.w = stR(clamp(st.w * k, 0.01, 512));
  if (st.cr) o.cr = stR(st.cr * k);
  if (!m.flat && st.pr) o.pr = st.pr.map((v, i) => clamp(stR(v * ks[i] / k), 0.05, 3));
  if (st.nib === 'flat') {               // a flat nib turns with it
    const a = st.a || 0, c = m.at(st.pts[0], st.pts[1]), d = m.at(st.pts[0] + Math.cos(a) * 0.01, st.pts[1] + Math.sin(a) * 0.01);
    o.a = Math.atan2(d[1] - c[1], d[0] - c[0]);
  }
  return o;
}
function stPath(pt, m) {
  const two = (x, y) => m.at(x, y).map(stR), n0 = pt.nodes[0], k = m.k(n0.x, n0.y);
  return { ...pt, ...(pt.w != null ? { w: pt.w * k } : {}), ...(pt.seed ? { seed: m.at(pt.seed[0], pt.seed[1]) } : {}),
    ...(pt.paint ? { paint: pt.paint.map(st => ({ ...st, pts: st.pts.map(q => m.at(q[0], q[1])), ...(st.w != null ? { w: st.w * k } : {}) })) } : {}),
    ...(pt.grow ? { grow: growTagMap(pt.grow, m.at) } : {}),
    nodes: dirKept(pt, pt.nodes.map(n => { const p = two(n.x, n.y), i = two(n.ix, n.iy), o = two(n.ox, n.oy); return { ...n, x: p[0], y: p[1], ix: i[0], iy: i[1], ox: o[0], oy: o[1] }; })) };
}

/* ---------------- place and size of a drawing's ink: the options bar's X Y W H, the pill under the selection ---------------- */
// q: { l, s, p } as strokeSelNow gives it. The strokes in hand on this drawing, or all of it
function inkSel(l) {
  const q = strokeSelNow(), ok = q && q.l === l ? null : sgOk(l), of = (a, kind) => a.map((_, i) => i).filter(i => !ok || ok(kind, i));
  return q && q.l === l ? q : { l, s: of(l.strokes, 's'), p: of(l.paths, 'p') };
}
const inkSelWhole = q => q.s.length === q.l.strokes.length && q.p.length === q.l.paths.length;
// [x0, y0, x1, y1] round the ink of q as it is drawn, or null. A part of a drawing: each stroke's ink alone (app-pieces.js)
let INK_SEL_BOX = null;
function inkSelBox(q) {
  const d = drag && drag.k === 'strokes' && drag.id === q.l.id && drag.sb;
  if (d) return [d[0] + drag.off[0], d[1] + drag.off[1], d[2] + drag.off[0], d[3] + drag.off[1]];
  if (inkSelWhole(q)) return inkFrame(q.l);
  const e = layerPath(q.l), key = q.s.join() + '|' + q.p.join();
  if (INK_SEL_BOX && INK_SEL_BOX.e === e && INK_SEL_BOX.key === key) return INK_SEL_BOX.b;
  let b = null;
  for (const v of [...q.s.map(i => pcInk(q.l, q.l.strokes[i], i)), ...q.p.map(i => pcPathInk(q.l.paths[i]))]) if (v && v.bb) b = b ? [Math.min(b[0], v.bb[0]), Math.min(b[1], v.bb[1]), Math.max(b[2], v.bb[2]), Math.max(b[3], v.bb[3])] : v.bb.slice();
  INK_SEL_BOX = { e, key, b };
  return b;
}
// the ink of q moved or stretched into box to (its top-left corner and size, in units; no undo step of its own). true: done.
// Its strokes stay strokes, their thickness grows with it, so a stretch one way is measured and put right once or twice.
function inkSelPut(q, to) {
  const l = q.l, was = inkSelBox(q);
  if (!was || l.locked || l.cells.size || tzOn(l)) return false;
  const S = q.s.map(i => l.strokes[i]), P = q.p.map(i => l.paths[i]), mask = inkSelWhole(q) && l.userMask ? l.userMask : null, m = 1e-3;
  const w = was[2] - was[0], h = was[3] - was[1], box = [was[0] - m, was[1] - m, was[2] + m, was[3] + m], moved = to[2] === w && to[3] === h;
  let kx = to[2] / (w || 1), ky = to[3] / (h || 1), at = [to[0], to[1]];
  for (let n = 0; n < (moved ? 1 : 4); n++) {
    const f = (x, y) => [at[0] + (x - was[0]) * kx, at[1] + (y - was[1]) * ky], map = moved ? { at: (x, y) => [x + to[0] - was[0], y + to[1] - was[1]], k: () => 1, flat: true } : stMap(box, stCorners(box).map(c => f(...c)));
    if (!map) return false;
    q.s.forEach((i, k) => { l.strokes[i] = stStroke(S[k], map); });
    q.p.forEach((i, k) => { l.paths[i] = stPath(P[k], map); });
    if (mask) { l.userMask = mask; lmMap(l, map.at, map.k(was[0], was[1])); }
    delete l._tc;
    designCache.delete(l);
    const b = !moved && inkSelBox(q);
    if (!b) break;
    const ex = to[2] / (b[2] - b[0] || 1), ey = to[3] / (b[3] - b[1] || 1), off = [to[0] - b[0], to[1] - b[1]];
    if (Math.max(Math.abs(to[2] - b[2] + b[0]), Math.abs(to[3] - b[3] + b[1]), Math.abs(off[0]), Math.abs(off[1])) * Z100 < 0.25) break;
    kx *= clamp(ex, 0.2, 5); ky *= clamp(ey, 0.2, 5); at = [at[0] + off[0], at[1] + off[1]];
  }
  return true;
}
// the options bar's fields for the drawing in hand, before its turn and slant (syncTfBar, app-layers.js)
function inkSelFields(l) {
  if (l.cells.size || !inkSelBox(inkSel(l))) return [];
  const what = strokeSelCount() && !inkSelWhole(inkSel(l)) ? 'the strokes selected' : 'the drawing';
  const box = () => inkSelBox(inkSel(l)) || [0, 0, 0, 0], put = (i, v) => { const q = inkSel(l), b = box(), t = [b[0], b[1], b[2] - b[0], b[3] - b[1]], o = t[i]; t[i] = i > 1 ? clamp(v, 1, 30000) / Z100 : v / Z100; if (i > 1 && ui.keepAspect !== false) t[5 - i] *= t[i] / (o || 1); inkSelPut(q, t); };
  return [tfNum('X', `X position of ${what} (px)`, () => Math.round(box()[0] * Z100), v => put(0, v)), tfNum('Y', `Y position of ${what} (px)`, () => Math.round(box()[1] * Z100), v => put(1, v)),
    tfNum('W', `Width of ${what} (px)`, () => Math.round((box()[2] - box()[0]) * Z100), v => put(2, v)), tfNum('H', `Height of ${what} (px)`, () => Math.round((box()[3] - box()[1]) * Z100), v => put(3, v)),
    pToggle('link', 'Keep proportions', () => ui.keepAspect !== false, v => { ui.keepAspect = v; }, false, false)];
}

/* ---------------- starting, ending ---------------- */
let ST = null;
// the layer and what is changed, while it is on; null: it has ended
function stNow() {
  const t = ST;
  if (!t) return null;
  const l = layerById(t.id);
  const gone = !designing() || tool !== 'move' || textEd || designSel || msIds().length > 1 || !l || l.locked || !l.visible || designInk() !== l || l.strokes.length !== t.n[0] || l.paths.length !== t.n[1];
  if (gone) { stDrop(); return null; }
  if (l.strokes !== t.arr[0] || l.paths !== t.arr[1]) {      // an undo or a redo: from what is there now
    t.arr = [l.strokes, l.paths];
    const b = stBox(t.s.map(i => l.strokes[i]), t.p.map(i => l.paths[i]));
    if (!b) { stDrop(); return null; }
    Object.assign(t, { base: stBase(l, t), box: b, q: stCorners(b) });
    STROKE_SEL = { id: l.id, s: new Set(t.s), p: new Set(t.p), arr: t.arr.slice() };      // (not strokeSelect: this may be inside a draw)
  }
  return { t, l };
}
const stBase = (l, t) => ({ s: t.s.map(i => l.strokes[i]), p: t.p.map(i => l.paths[i]), mask: t.whole && l.userMask ? l.userMask : null });
// any selection of strokes, or the whole drawing in hand: true when it started
function stStart() {
  finishPen();                           // (an outline still being drawn ends first: one of a point or two goes, and would be asked for here)
  let q = strokeSelNow();
  if (!q) {
    const l = designInk(), ok = l && sgOk(l);
    if (!designing() || designSel || msIds().length > 1 || !l || l.locked || !l.visible || (!l.strokes.length && !l.paths.length)) return false;
    const of = (a, kind) => a.map((_, i) => i).filter(i => !ok || ok(kind, i));
    q = { l, s: of(l.strokes, 's'), p: of(l.paths, 'p') };
  }
  if (q.l.locked) { toast('This drawing is locked'); return false; }
  const l = q.l, b = stBox(q.s.map(i => l.strokes[i]), q.p.map(i => l.paths[i]));
  if (!b) return false;
  if (tool !== 'move') setTool('move');
  const t = { id: l.id, s: q.s, p: q.p, whole: q.s.length === l.strokes.length && q.p.length === l.paths.length && !l.cells.size, n: [l.strokes.length, l.paths.length], arr: [l.strokes, l.paths], box: b, q: stCorners(b), from: hist.length };
  t.base = stBase(l, t);
  ST = t;
  strokeSelect(l, q.s, q.p);
  syncTfBar(); draw();
  return true;
}
function stDrop() { ST = null; setTimeout(() => { if (typeof syncTfBar === 'function') syncTfBar(); }, 0); }
function stEnd(cancel) {
  const t = ST;
  if (!t) return;
  ST = null;
  if (cancel) {
    undoNow(hist.length - t.from);
    const l = layerById(t.id);
    if (l && l.strokes.length === t.n[0] && l.paths.length === t.n[1]) strokeSelect(l, t.s, t.p);
  }
  syncTfBar(); draw(); layersSoon();
}
// the strokes put through corners q (kept as they are when q is no good). true: done
function stPut(q) {
  const n = stNow(), m = n && stMap(n.t.box, q);
  if (!m) return false;
  const { t, l } = n;
  t.q = q;
  t.s.forEach((i, k) => { l.strokes[i] = stStroke(t.base.s[k], m); });
  t.p.forEach((i, k) => { l.paths[i] = stPath(t.base.p[k], m); });
  if (t.base.mask) { l.userMask = t.base.mask; lmMap(l, m.at, m.k(...stMid(stCorners(t.box)))); }
  delete l._tc;
  designCache.delete(l);
  return true;
}
// one change from the menu or the options bar, its own undo step: f(corner) -> where it goes
function stDo(f, live) {
  const n = stNow();
  if (!n) return;
  if (!live) checkpoint();
  if (stPut(n.t.q.map(c => f(c, stMid(n.t.q)))) && !live) stDone();
  else if (!live) { stepBack(); }
}
function stDone() { const l = layerById(ST && ST.id); if (l) designCache.delete(l); glyphChanged(); if (ST && l) ST.arr = [l.strokes, l.paths]; syncTfBar(); scheduleSave(); layersSoon(); draw(); }
const stTurn = deg => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return (p, m) => [m[0] + c * (p[0] - m[0]) - s * (p[1] - m[1]), m[1] + s * (p[0] - m[0]) + c * (p[1] - m[1])]; };
const stFlip = (sx, sy) => (p, m) => [m[0] + sx * (p[0] - m[0]), m[1] + sy * (p[1] - m[1])];
// Photoshop's Edit › Transform, on the strokes: outside a Free Transform it starts one, does it and keeps it
function stCommand(f) {
  const on = !!stNow();
  if (!on && !stStart()) return;
  stDo(f);
  if (!on) stEnd(false);
}
const stRows = () => [
  { label: 'Free transform', kbd: 'Ctrl T', checked: !!ST, run: stStart },
  'sep',
  { label: 'Rotate 180°', run: () => stCommand(stTurn(180)) },
  { label: 'Rotate 90° clockwise', run: () => stCommand(stTurn(90)) },
  { label: 'Rotate 90° anticlockwise', run: () => stCommand(stTurn(-90)) },
  'sep',
  { label: 'Flip horizontally', run: () => stCommand(stFlip(-1, 1)) },
  { label: 'Flip vertically', run: () => stCommand(stFlip(1, -1)) },
  ...(ST ? ['sep', { label: 'Apply transform', kbd: 'Enter', run: () => stEnd(false) }, { label: 'Cancel transform', kbd: 'Esc', run: () => stEnd(true) }] : []),
];

/* ---------------- on the canvas ---------------- */
const stScreen = q => q.map(([x, y]) => [view.x + x * view.z, view.y + y * view.z]);
// what a pointer at screen (x, y) would do: { m: 'corner' | 'side' | 'turn' | 'move', i }, or null
function stHit(q, x, y) {
  const box = stScreen(q), c = cornerSpots(box), d = c.map(p => Math.hypot(p[0] - x, p[1] - y)), i = d.indexOf(Math.min(...d));
  if (d[i] <= 9) return { m: 'corner', i };
  for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 24 && strokeSegDist(x, y, a[0], a[1], b[0], b[1]) <= 6) return { m: 'side', i: k }; }
  if (inQuad(box, x, y)) return { m: 'move', i: 0 };
  return d[i] <= 34 ? { m: 'turn', i } : null;
}
function stDown(e) {
  if (!ST || e.target !== cv || e.button !== 0 || spaceDown || zoomKey || drag) return;
  const n = stNow();
  if (!n) return;
  const p = gpos(e), h = stHit(n.t.q, p.sx, p.sy);
  if (!h) return stEnd(false);           // (a press elsewhere keeps it, and is a press like any other)
  e.stopImmediatePropagation(); e.preventDefault();
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* (a synthetic pointer, in the UI tests) */ }
  checkpoint();
  drag = { k: 'st', h, q0: n.t.q.map(c => c.slice()), at: [p.x, p.y], moved: false, deg: 0 };
}
function stMove(e) {
  const d = drag;
  if (!d || d.k !== 'st') return;
  e.stopImmediatePropagation();
  const n = stNow(), p = gpos(e);
  if (!n) { drag = null; return; }
  const q0 = d.q0, dx = p.x - d.at[0], dy = p.y - d.at[1], mid = stMid(q0), ctrl = e.ctrlKey || e.metaKey, { m, i } = d.h;
  if (!d.moved && Math.hypot(dx, dy) * view.z < 2) return;
  d.moved = true;
  let q = null;
  const unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  // the box's own two directions, and a point's place along them from c
  const u = unit(q0[0], q0[1]), v = unit(q0[0], q0[3]), det = u[0] * v[1] - u[1] * v[0] || 1e-9;
  const along = (pt, c) => { const X = pt[0] - c[0], Y = pt[1] - c[1]; return [(X * v[1] - Y * v[0]) / det, (u[0] * Y - u[1] * X) / det]; };
  const scaled = (c, sx, sy) => q0.map(pt => { const [a, b] = along(pt, c); return [c[0] + u[0] * a * sx + v[0] * b * sy, c[1] + u[1] * a * sx + v[1] * b * sy]; });
  const keep = k => (Math.abs(k) < 0.005 ? (k < 0 ? -0.005 : 0.005) : k);
  if (m === 'move') { let [X, Y] = [dx, dy]; if (e.shiftKey) { if (Math.abs(X) > Math.abs(Y)) Y = 0; else X = 0; } q = q0.map(c => [c[0] + X, c[1] + Y]); }
  else if (m === 'turn') {
    let deg = (Math.atan2(p.y - mid[1], p.x - mid[0]) - Math.atan2(d.at[1] - mid[1], d.at[0] - mid[0])) * 180 / Math.PI;
    deg = ((deg + 540) % 360) - 180;
    if (e.shiftKey) deg = Math.round(deg / 15) * 15;
    d.deg = deg;
    const f = stTurn(deg);
    q = q0.map(c => f(c, mid));
  } else if (m === 'corner' && ctrl && e.altKey) {      // perspective: the corner's neighbour along the pull goes the other way
    const [a, b] = along([q0[i][0] + dx, q0[i][1] + dy], q0[i]), hor = Math.abs(a) >= Math.abs(b), other = hor ? [1, 0, 3, 2][i] : [3, 2, 1, 0][i], s = hor ? [u[0] * a, u[1] * a] : [v[0] * b, v[1] * b];
    q = q0.map((c, k) => (k === i ? [c[0] + s[0], c[1] + s[1]] : k === other ? [c[0] - s[0], c[1] - s[1]] : c.slice()));
  } else if (m === 'corner' && ctrl) q = q0.map((c, k) => (k === i ? [c[0] + dx, c[1] + dy] : c.slice()));
  else if (m === 'corner') {
    const c = e.altKey ? mid : q0[(i + 2) % 4], w = along(q0[i], c), g = along([q0[i][0] + dx, q0[i][1] + dy], c);
    let sx = w[0] ? g[0] / w[0] : 1, sy = w[1] ? g[1] / w[1] : 1;
    if (!e.shiftKey) { const wx = q0[i][0] - c[0], wy = q0[i][1] - c[1]; sx = sy = ((wx + dx) * wx + (wy + dy) * wy) / (wx * wx + wy * wy || 1e-9); }
    q = scaled(c, keep(sx), keep(sy));
  } else if (ctrl) {                     // a side skewed: it slides along itself
    const j = (i + 1) % 4, w = unit(q0[i], q0[j]), s = dx * w[0] + dy * w[1], o = [w[0] * s, w[1] * s];
    q = q0.map((c, k) => (k === i || k === j ? [c[0] + o[0], c[1] + o[1]] : e.altKey ? [c[0] - o[0], c[1] - o[1]] : c.slice()));
  } else {                               // a side: one way only
    const hor = i % 2 === 1, j = (i + 1) % 4, side = [(q0[i][0] + q0[j][0]) / 2, (q0[i][1] + q0[j][1]) / 2], far = [(q0[(i + 2) % 4][0] + q0[(i + 3) % 4][0]) / 2, (q0[(i + 2) % 4][1] + q0[(i + 3) % 4][1]) / 2];
    const c = e.altKey ? mid : far, w = along(side, c), g = along([side[0] + dx, side[1] + dy], c), k = keep(hor ? g[0] / (w[0] || 1e-9) : g[1] / (w[1] || 1e-9));
    q = scaled(c, e.shiftKey || hor ? k : 1, e.shiftKey || !hor ? k : 1);
  }
  if (stPut(q)) drawSoon();
}
function stUp(e) {
  const d = drag;
  if (!d || d.k !== 'st') return;
  e.stopImmediatePropagation();
  drag = null;
  if (typeof flushDeferred === 'function') flushDeferred();
  if (!d.moved) { stepBack(); return draw(); }
  if (typeof adoptLayers === 'function') adoptLayers();
  stDone();
}
addEventListener('pointerdown', stDown, true);
addEventListener('pointermove', stMove, true);
addEventListener('pointerup', stUp, true);
addEventListener('pointercancel', stUp, true);
const ST_CURSOR = { move: cur('move'), turn: cur('rotate') };
addEventListener('pointermove', e => {
  if (!ST || drag || e.target !== cv || spaceDown || zoomKey) return;
  const n = stNow(), p = n && gpos(e), h = n && stHit(n.t.q, p.sx, p.sy);
  if (!h) return;
  const c = stScreen(n.t.q), way = (a, b) => { const t = ((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) % 180 + 180) % 180; return t < 22.5 || t >= 157.5 ? 'ew-resize' : t < 67.5 ? 'nwse-resize' : t < 112.5 ? 'ns-resize' : 'nesw-resize'; };
  const mid = stMid(c), j = (h.i + 1) % 4;
  cv.style.cursor = ST_CURSOR[h.m] || ((e.ctrlKey || e.metaKey) ? 'crosshair' : h.m === 'corner' ? way(mid, c[h.i]) : way([c[h.i][0], c[h.i][1]], [c[h.i][0] - (c[j][1] - c[h.i][1]), c[h.i][1] + (c[j][0] - c[h.i][0])]));
});
// the box, its handles, its size or the turn (strokeSelOverlay, app-strokes.js, calls this instead of the plain dashed box)
function stDraw() {
  const n = stNow();
  if (!n) return false;
  const c = stScreen(n.t.q), d = drag && drag.k === 'st' ? drag : null, H = HANDLE;
  ctx.save();
  ctx.beginPath(); c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); strokeSel();
  ctx.lineWidth = 1; ctx.fillStyle = '#fff';
  const at = (x, y) => { ctx.fillRect(x - H, y - H, H * 2, H * 2); ctx.strokeRect(x - H, y - H, H * 2, H * 2); };
  for (const [x, y] of boxSpots(c)) at(x, y);
  const [w, h] = stSize(n.t.q), text = d && d.h.m === 'turn' ? Math.round(d.deg * 10) / 10 + '°' : `${Math.round(w * Z100)} × ${Math.round(h * Z100)}`;
  ctx.font = '600 11px Inter, system-ui, sans-serif';
  const tw = Math.ceil(ctx.measureText(text).width) + 12, x = Math.round(stMid(c)[0] - tw / 2), y = Math.round(Math.max(...cornerSpots(c).map(p => p[1])) + 10);
  ctx.fillStyle = '#0c77d8'; ctx.beginPath(); ctx.roundRect(x, y, tw, 18, 4); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(text, x + tw / 2, y + 9.5);
  ctx.restore();
  return true;
}
const stSize = q => [Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1])];
const stAngle = q => Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]) * 180 / Math.PI;

/* ---------------- the options bar: W, H, turn, skew ---------------- */
let stLink = true;
{
  const tf0 = syncTfBar;
  syncTfBar = function () {
    const n = ST && stNow();
    if (!n) return tf0.apply(this, arguments);
    tfBar.hidden = false;
    if (tfBar.contains(document.activeElement) && document.activeElement.matches('input')) return;
    const q = () => (ST ? ST.q : n.t.q), num = (label, title, get, f) => tfNum(label, title, get, v => { const m = ST && f(v); if (m) stDo(m, true); });
    // a scale along the box's own two directions, about its middle
    const scale = (sx, sy) => { const c = q(), u = [c[1][0] - c[0][0], c[1][1] - c[0][1]], v = [c[3][0] - c[0][0], c[3][1] - c[0][1]], det = u[0] * v[1] - u[1] * v[0] || 1e-9; return (p, m) => { const X = p[0] - m[0], Y = p[1] - m[1], a = (X * v[1] - Y * v[0]) / det * sx, b = (u[0] * Y - u[1] * X) / det * sy; return [m[0] + u[0] * a + v[0] * b, m[1] + u[1] * a + v[1] * b]; }; };
    const size = (i, v) => { const s = stSize(q())[i], k = Math.max(1, v) / Z100 / (s || 1e-9); return stLink ? scale(k, k) : i ? scale(1, k) : scale(k, 1); };
    const r1 = v => Math.round(v * 10) / 10;
    let skew = [0, 0];
    const sk = (i, v) => { const t = Math.tan(clamp(v, -80, 80) * Math.PI / 180), was = Math.tan(skew[i] * Math.PI / 180); skew[i] = clamp(v, -80, 80); return (p, m) => (i ? [p[0], p[1] + (t - was) * (p[0] - m[0])] : [p[0] + (t - was) * (p[1] - m[1]), p[1]]); };
    const link = mk('button', { className: 'ly-tog' + (stLink ? ' on' : ''), type: 'button', title: 'Keep proportions', innerHTML: `<svg viewBox="0 0 16 16">${PI.link}</svg>`, onclick: () => { stLink = !stLink; syncTfBar(); } });
    link.setAttribute('aria-label', 'Keep proportions'); link.setAttribute('aria-pressed', stLink ? 'true' : 'false');
    tfBar.replaceChildren(
      num('X', 'X position (px)', () => Math.round(Math.min(...q().map(c => c[0])) * Z100), v => { const dx = v / Z100 - Math.min(...q().map(c => c[0])); return p => [p[0] + dx, p[1]]; }),
      num('Y', 'Y position (px)', () => Math.round(Math.min(...q().map(c => c[1])) * Z100), v => { const dy = v / Z100 - Math.min(...q().map(c => c[1])); return p => [p[0], p[1] + dy]; }),
      num('W', 'Width (px)', () => Math.round(stSize(q())[0] * Z100), v => size(0, v)), link,
      num('H', 'Height (px)', () => Math.round(stSize(q())[1] * Z100), v => size(1, v)),
      num('∠', 'Turn (degrees, clockwise)', () => r1(stAngle(q())), v => stTurn(v - stAngle(q()))),
      num('▱', 'Slant sideways (degrees)', () => 0, v => sk(0, v)), num('◿', 'Slant up and down (degrees)', () => 0, v => sk(1, v)));
  };
  // the box in place of the selection's plain one
  const sel0 = strokeSelOverlay;
  strokeSelOverlay = function () {
    const r = sel0.apply(this, arguments);
    if (ST) stDraw();
    return r;
  };
  const rows0 = strokeMenuItems;
  strokeMenuItems = function () {
    const rows = rows0.apply(this, arguments), l = designInk(), any = strokeSelCount() || (designing() && !designSel && !msIds().length && l && !l.locked && (l.strokes.length || l.paths.length));
    if (!any) return rows;
    const n = strokeSelCount(), x = cmdAt[0], y = cmdAt[1];
    return [{ svg: cmSvg('tf'), label: n ? (n === 1 ? 'Transform stroke' : `Transform ${n} strokes`) : `Transform “${l.name}”`, kbd: 'Ctrl T', more: true, run: () => setTimeout(() => openPop(stRows(), x, y, false, 'strokeTf'), 0) }, ...rows];
  };
  const key0 = sgKey;
  sgKey = function (e, mod, k, take) {
    const plain = !e.shiftKey && !e.altKey, run = f => { take(); closePop(); f(); return true; };
    if (ST && stNow()) {
      if (e.key === 'Enter') return run(() => stEnd(false));
      if (e.key === 'Escape' && pop.hidden) return run(() => stEnd(true));
      const a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (a && pop.hidden && !mod && !e.altKey) return run(() => stDo(c => [c[0] + a[0] * (e.shiftKey ? 10 : 1) , c[1] + a[1] * (e.shiftKey ? 10 : 1)]));
      if (mod && k === 't' && plain) return run(() => {});
    } else if (mod && k === 't' && plain && !msIds().length && !currentGroup() && !currentLayer().adjust) {
      if (stStart()) return run(() => {});
    }
    return key0.apply(this, arguments);
  };
}
