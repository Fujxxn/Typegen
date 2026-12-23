/* Typegen app: action highlights, tool by tool (what they are and how they are drawn: app-cues.js).
   - CUE_HOVER: tool -> what a press here would do: { svg, text, tone, color (a swatch), over (a layer id outlined), paint(g, X, Y) }
     text only where the target is not plain (a fill, an erase that needs rasterizing, a point that closes the path)
   - CUE_DRAG: kind of drag -> the number that matters while it goes on (size, how far, angle, thickness, place)
   - said once and gone (cueSay): the tool just picked with its key and the layer it works on, the zoom, the brush's size, how
     far the arrows have moved things, copied, saved
   - Layers: where a dragged row would land, named at the pointer; eyes and locks say what they did
   - a setting being changed in a panel: the layers it changes outlined for a moment
   Works in every mode where it makes sense (zoom, tool, sizes); outlines are design mode's.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js cues-tools */
'use strict';

Object.assign(CUE_SVG, {
  erase: '<path d="M9.5 2.8l3.7 3.7-6.4 6.4H4L2.3 11z"/><path d="M6 6.3l3.7 3.7"/>', fill: '<path d="M7.2 3.2l5.6 5.6-4.6 4.6a1.4 1.4 0 01-2 0L2.6 9.8a1.4 1.4 0 010-2z"/><path d="M2.4 8.8h10.4"/>', text: '<path d="M3 4V2.5h10V4M8 2.5v11M6 13.5h4"/>',
  warn: '<path d="M8 2l6.3 11.5H1.7z"/><path d="M8 6.5v3M8 11.6h.01"/>', zoom: '<circle cx="7" cy="7" r="4.3"/><path d="M10.2 10.2l3.6 3.6"/>', size: '<circle cx="8" cy="8" r="5.5" stroke-dasharray="2 1.6"/><circle cx="8" cy="8" r="1.2"/>', point: '<rect x="5.5" y="5.5" width="5" height="5"/>',
  turn: '<path d="M12.5 5.5A5.2 5.2 0 103 9.8"/><path d="M12.8 2.6v3.2H9.6"/>', scale: '<path d="M3 13L13 3M8.5 3H13v4.5M7.5 13H3V8.5"/>', copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M3.5 10.5v-7h7"/>', save: '<path d="M3 8.5l3.2 3.2L13 5"/>', into: '<path d="M2 4.2a1 1 0 011-1h3l1.4 1.6H13a1 1 0 011 1v6a1 1 0 01-1 1H3a1 1 0 01-1-1z"/><path d="M8 6.5v4M6.3 9L8 10.6 9.7 9"/>', up: '<path d="M8 13V4M4.5 7.5L8 4l3.5 3.5"/><path d="M3 2.2h10"/>', down: '<path d="M8 3v9M4.5 8.5L8 12l3.5-3.5"/><path d="M3 13.8h10"/>', layer: '<path d="M8 2l6 3.2-6 3.2-6-3.2z"/><path d="M2 9l6 3.2L14 9"/>', drop: '<path d="M8 2.2s4.2 4.6 4.2 7.4a4.2 4.2 0 01-8.4 0C3.8 6.8 8 2.2 8 2.2z"/>',
});

/* ---------------- said once ---------------- */
let cueSaid = null;                     // { svg, text, tone, color, until }
function cueSay(text, svg, o = {}) {
  CUE.last = { label: text, ids: o.ids || [] };
  if (!CUE.on) return;
  cueSaid = { text, svg, icon: o.icon, tone: o.tone, color: o.color, until: performance.now() + (o.ms || 900) };
  cueChip();
  setTimeout(cueChip, (o.ms || 900) + 20);
}
const cueSaidNow = () => (cueSaid && performance.now() < cueSaid.until ? cueSaid : null);

/* ---------------- before: what a press would do ---------------- */
const cueSame = (a, b) => JSON.stringify(a, (k, v) => (typeof v === 'function' ? undefined : v)) === JSON.stringify(b, (k, v) => (typeof v === 'function' ? undefined : v));
// a stroke or path of a drawing, traced over itself
function cueInk(g, X, Y, l, hit, color) {
  const st = hit.st || (hit.s !== undefined ? l.strokes[hit.s] : null), pt = hit.path || (hit.p !== undefined ? l.paths[hit.p] : null);
  g.beginPath();
  if (st) for (let i = 0; i + 1 < st.pts.length; i += 2) { if (i) g.lineTo(X(st.pts[i]), Y(st.pts[i + 1])); else g.moveTo(X(st.pts[0]), Y(st.pts[1])); }
  else if (pt) { strokePathPoly(pt).forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); if (pt.closed) g.closePath(); }
  g.lineCap = g.lineJoin = 'round';
  g.globalAlpha = 0.35; g.lineWidth = Math.max(7, st ? (st.w || 0) * view.z : 7); g.strokeStyle = color; g.stroke();
  g.globalAlpha = 1; g.lineWidth = 2; g.stroke();
}
const cueRing = (g, x, y, r, color) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.globalAlpha = 0.28; g.fillStyle = color; g.fill(); g.globalAlpha = 1; g.lineWidth = 2; g.strokeStyle = color; g.stroke(); };
const cueBoxOf = (g, X, Y, b, color, dash) => { g.setLineDash(dash || []); g.lineWidth = 2; g.strokeStyle = color; g.strokeRect(X(b[0]), Y(b[1]), (b[2] - b[0]) * view.z, (b[3] - b[1]) * view.z); g.setLineDash([]); };
// where ink would go: the layer that takes it, or why none does
function cueInkTarget() {
  const l = designInk(), s = selMedia();
  if (s) { const ls = font.design.layers, next = ls[ls.indexOf(s) + 1]; return next && isInk(next) && next.visible && !next.locked ? { row: next.id } : { svg: 'layer', text: 'On a new layer' }; }
  if (l.adjust) return { svg: 'layer', text: 'On a new layer' };
  if (l.locked) return { svg: 'no', text: `${l.name} is locked`, tone: 'no', over: l.id };
  if (!l.visible) return { svg: 'hide', text: `${l.name} is hidden`, tone: 'no' };
  return { row: l.id };
}
const cueInkTool = () => (designing() ? cueInkTarget() : null);
const CUE_HOVER = {
  brush: cueInkTool, line: cueInkTool, shape: cueInkTool,
  pen(p) {
    if (penPath && penPath.nodes.length >= 3) { const q = penPath.nodes[0]; if (Math.hypot(p.x - q.x, p.y - q.y) < 9 / view.z) return { svg: 'close', text: 'Close', tone: 'ok', paint: (g, X, Y) => cueRing(g, X(q.x), Y(q.y), 9, CUE_GREEN) }; }
    return penPath ? null : cueInkTool();
  },
  node(p) {
    const h = hitHandle(p), n = h ? null : hitNode(p), pt = h || n ? null : hitPath(p);
    if (h) { const q = sel.node; return { paint: (g, X, Y) => cueRing(g, X(h === 'o' ? q.ox : q.ix), Y(h === 'o' ? q.oy : q.iy), 7, CUE_BLUE) }; }
    if (n) return { paint: (g, X, Y) => cueRing(g, X(n.node.x), Y(n.node.y), 8, CUE_BLUE) };
    if (pt) return { paint: (g, X, Y) => cueInk(g, X, Y, null, { path: pt }, CUE_BLUE) };
    return null;
  },
  width(p) { const h = hitStroke(p); return h && h.st.pts.length >= 4 ? { svg: 'size', text: 'Thickness ' + h.st.w.toFixed(2), paint: (g, X, Y) => cueInk(g, X, Y, null, { st: h.st }, CUE_BLUE) } : null; },
  eraser(p) {
    if (!designing()) return null;
    const top = pickStack(p)[0], l = designInk(), hit = !selMedia() && l.visible && !l.locked ? strokeAt(l, p) : null;
    if (hit && (!top || top === l || font.design.layers.indexOf(top) <= font.design.layers.indexOf(l))) return { paint: (g, X, Y) => cueInk(g, X, Y, l, hit, CUE_RED) };
    if (!top) return null;
    if (top.locked) return { svg: 'no', text: 'Locked', tone: 'no', over: top.id };
    if (top.kind === 'ink') return { over: top.id, color: null };
    if (top.kind === 'media' && pselPicOk(top)) return { svg: 'erase', text: CUE_KEYS.alt ? 'Paint back' : 'Rub', over: top.id };
    return { svg: 'warn', text: 'Rasterize first', over: top.id };
  },
  text(p) { const l = textAt(p); return !l ? null : l.locked ? { svg: 'no', text: 'Locked', tone: 'no', over: l.id } : { svg: 'text', text: 'Edit text', over: l.id }; },
  bucket(p) {
    if (!designing()) return null;
    if (CUE_KEYS.alt) { const s = bucketSeen([p.x - 0.06, p.y - 0.06, p.x + 0.06, p.y + 0.06], 8, boardAt(p)); return s.d[3] < 8 ? null : { svg: 'drop', text: rgbToHex(s.d[0], s.d[1], s.d[2]), color: rgbToHex(s.d[0], s.d[1], s.d[2]) }; }
    const top = pickStack(p)[0], frame = bucketFrameAt(p, top), c = BUCKET.color;
    if (frame) { const id = TGGL3D.pick(frame.scene, bucketFrameRay(frame, p)), o = id && frame.scene.objects.find(x => x.id === id); return { svg: 'fill', text: o ? o.name : 'Frame background', color: c, over: frame.id }; }
    if (top && !top.locked && pickHits(top, p)) return ['ink', 'text', 'shape'].includes(top.kind) ? { svg: 'fill', text: 'Recolour', color: c, over: top.id } : pselPicOk(top) ? { svg: 'fill', text: pselNow() ? 'Fill the selection' : 'Fill', color: c, over: top.id } : { svg: 'warn', text: 'Rasterize first', over: top.id };
    const b = boardAt(p);
    return { svg: 'fill', text: pselNow() ? 'Fill the selection' : b ? 'Fill ' + b.name : 'Fill area', color: c, paint: b ? (g, X, Y) => cueBoxOf(g, X, Y, [b.x, b.y, b.x + b.w, b.y + b.h], CUE_BLUE, [6, 5]) : null };
  },
  crop(p) { const l = pickStack(p)[0]; return l && pselPicOk(l) ? { svg: 'scale', text: 'Crop', over: l.id } : l ? { svg: 'warn', text: 'Rasterize first', over: l.id } : null; },
  board(p) {
    const s = selBoard(), h = boardHandleAt(p, s), b = h >= 0 ? s : boardLabelAt(p) || boardAt(p);
    if (h >= 0) return { svg: 'scale', text: 'Resize ' + s.name };
    return b ? { svg: 'move', text: b.name, paint: (g, X, Y) => cueBoxOf(g, X, Y, [b.x, b.y, b.x + b.w, b.y + b.h], CUE_BLUE) } : null;
  },
  move(p) {
    if (!designing()) return null;
    if (rulerAt(p)) return { svg: 'add', text: 'Drag out a guide' };
    const g0 = !ui.lockGuides && guideAt(p);
    if (g0) return { svg: 'move', text: `Guide ${cuePx(g0.at)}`, paint: (g, X, Y) => { g.strokeStyle = CUE_BLUE; g.lineWidth = 3; g.beginPath(); if (g0.axis === 'x') { g.moveTo(X(g0.at), 0); g.lineTo(X(g0.at), chh); } else { g.moveTo(0, Y(g0.at)); g.lineTo(cw, Y(g0.at)); } g.stroke(); } };
    if (MT) { const b = mtBox(), cs = b && mtCorners(b), d = cs && Math.min(...cs.map(q => Math.hypot(q[0] - p.sx, q[1] - p.sy))), inside = cs && p.sx > cs[0][0] && p.sx < cs[2][0] && p.sy > cs[0][1] && p.sy < cs[2][1]; return !cs ? null : d <= 9 ? { svg: 'scale', text: 'Scale' } : inside ? { svg: 'move', text: 'Move' } : d <= 34 ? { svg: 'turn', text: 'Turn' } : null; }
    const s = selBoard(), h = boardHandleAt(p, s), b = h < 0 && boardLabelAt(p);
    if (h >= 0) return { svg: 'scale', text: 'Resize ' + s.name };
    if (b) return { svg: 'move', text: b.name, paint: (g, X, Y) => cueBoxOf(g, X, Y, [b.x, b.y, b.x + b.w, b.y + b.h], CUE_BLUE) };
    const l = CUE.over ? null : designInk();      // (a stroke of the current drawing: a press selects that stroke)
    if (l && !selMedia() && l.visible && !l.locked && !msIds().length) { const hit = strokeAt(l, p, sgOk(l)); if (hit) return { paint: (g, X, Y) => cueInk(g, X, Y, l, hit, CUE_BLUE) }; }
    return null;
  },
};
for (const t of ['stamp', 'heal', 'spot']) CUE_HOVER[t] = p => {
  const l = pickStack(p)[0];
  if (RT) return ['stamp', 'heal'].includes(RT.mode) && !RT.src ? { svg: 'warn', text: 'Alt + click where to copy from' } : null;
  return !l ? null : pselPicOk(l) ? { svg: 'layer', text: 'Work on ' + l.name, over: l.id } : { svg: 'warn', text: 'Rasterize first', over: l.id };
};
let cueTool = null, cueToolNext = 0;    // what the tool in hand says about the point under the pointer
function cueToolMove(e) {
  const free = CUE.on && cueIn && !drag && !PSD && !spaceDown && !zoomKey && !textEd && !LM && !PSM && !PCR && !PST && !(typeof SEL !== 'undefined' && SEL) && !(typeof ERASE !== 'undefined' && ERASE) && !(typeof F3D !== 'undefined' && F3D) && !in3d();
  const f = free && CUE_HOVER[tool], now = performance.now();
  if (!f) return cueToolSet(null);
  if (typeof RT !== 'undefined' && RT && !['stamp', 'heal', 'spot'].includes(tool)) return cueToolSet(null);
  if (now < cueToolNext) return;
  let c = null;
  try { c = f(gpos(e)); } catch (err) { c = null; }      // (a cue never gets in the way of the tool)
  const took = performance.now() - now;
  cueToolNext = now + (took > 20 ? took * 12 : 45);
  cueToolSet(c);
}
function cueToolSet(c) {
  if (c === cueTool || (c && cueTool && cueSame(c, cueTool) && !c.paint && !cueTool.paint)) return;
  const had = cueTool;
  cueTool = c;
  const row = (c && (c.row || c.over)) || null, was = (had && (had.row || had.over)) || null;
  if (row !== was && tool !== 'move') { for (const r of lyList.querySelectorAll('.cue-over')) r.classList.remove('cue-over'); if (row) { const r = lyList.querySelector(`.ly-row[data-id="${row}"]`); if (r) r.classList.add('cue-over'); } }
  if ((c && (c.over || c.paint)) || (had && (had.over || had.paint))) cuePaint();
}
// cuePaint asks (app-cues.js): what the tool points at, and the line a straight move keeps to
function cueToolPaint(g, X, Y, outline) {
  if (cueTool && !drag && designing()) {
    const l = cueTool.over && layerById(cueTool.over);
    if (l) outline(l, cueTool.tone === 'no' ? CUE_RED : CUE_BLUE, 2);
    if (cueTool.paint) { g.save(); cueTool.paint(g, X, Y); g.restore(); }
  }
  if (drag && drag.k === 'multi' && CUE_KEYS.shift && (drag.off[0] || drag.off[1])) { const b = boundsOf(msLayers()); if (b) { const ax = !drag.off[1], x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; g.strokeStyle = '#ff3d9a'; g.lineWidth = 1; g.setLineDash([6, 4]); g.beginPath(); if (ax) { g.moveTo(0, Y(y)); g.lineTo(cw, Y(y)); } else { g.moveTo(X(x), 0); g.lineTo(X(x), chh); } g.stroke(); g.setLineDash([]); } }
}

/* ---------------- while dragging: the number that matters ---------------- */
const cueSizeOf = (a, b) => `${cuePx(Math.abs(b[0] - a[0]))} × ${cuePx(Math.abs(b[1] - a[1]))}`;
const cueGone = (d, p) => (d.at ? `${cuePx(p.x - d.at[0])}, ${cuePx(p.y - d.at[1])}` : '');
const CUE_DRAG = {
  shpnew: d => ({ svg: 'add', text: cueSizeOf(d.at, d.to) }), f3dnew: d => ({ svg: 'add', text: cueSizeOf(d.at, d.to) }),
  board(d) { const b = boardById(d.id); if (!b) return null; return d.create || d.handle >= 0 ? { svg: d.create ? 'add' : 'scale', text: boardPx(b).map(Math.round).join(' × ') } : { svg: 'move', text: `${cuePx(b.x)}, ${cuePx(b.y)}` }; },
  guide(d) { const g = guideList().find(x => x.id === d.id); return !g ? null : d.del ? { svg: 'sub', text: 'Remove guide', tone: 'no' } : { svg: 'move', text: `${g.axis.toUpperCase()} ${cuePx(g.at)}` }; },
  size: () => ({ svg: 'size', text: 'Size ' + fmtSize(ui.brushW) }),
  zoom: () => ({ svg: 'zoom', text: Math.round(zoomPct()) + '%' }),
  line(d) { const dx = d.b.x - d.a.x, dy = d.b.y - d.a.y; return Math.hypot(dx, dy) * view.z < 4 ? null : { text: `${cuePx(Math.hypot(dx, dy))} · ${Math.round(Math.atan2(-dy, dx) * 180 / Math.PI)}°` }; },
  rect: d => ({ svg: d.erase ? 'erase' : 'add', text: `${Math.abs(d.c1 - d.c0) + 1} × ${Math.abs(d.r1 - d.r0) + 1}` }),
  width(d) { const a = d.st.pr && d.st.pr[d.i]; return a ? { svg: 'size', text: 'Thickness ' + (d.st.w * a).toFixed(2) } : null; },
  strokes: d => (d.off[0] || d.off[1] ? { svg: 'move', text: `${cuePx(d.off[0])}, ${cuePx(d.off[1])}` } : null),
  move: d => (d.off && (d.off[0] || d.off[1]) ? { svg: 'move', text: `${cuePx(d.off[0])}, ${cuePx(d.off[1])}` } : null),
  media(d) { const l = layerById(d.id); if (!l || d.corner >= 0 || d.turn || d.mesh) return null; return CUE_KEYS.alt ? { svg: 'no', text: 'No snapping' } : l.x !== d.r0.x || l.y !== d.r0.y ? { svg: 'move', text: `${cuePx(l.x - d.r0.x)}, ${cuePx(l.y - d.r0.y)}` } : null; },
  lmove: d => (d.began ? { svg: 'move', text: `${cuePx(d.L.x - d.x0)}, ${cuePx(d.L.y - d.y0)}` } : null), kern: d => (d.began ? { svg: 'move', text: 'Kerning ' + (d.L.kern > 0 ? '+' : '') + cuePx(d.L.kern) } : null),      // (lettering)
  lrot: d => (d.began ? { svg: 'turn', text: Math.round(Math.atan2(Math.sin(d.L.rot), Math.cos(d.L.rot)) * 1800 / Math.PI) / 10 + '°' } : null), lscale: d => (d.began ? { svg: 'scale', text: [...new Set([d.L.sx, d.L.sy].map(v => Math.round(v * 100) + '%'))].join(' × ') } : null),
  node: d => ({ svg: 'point', text: `${cuePx(d.node.x)}, ${cuePx(d.node.y)}` }),
  adv: () => ({ text: 'Width ' + G().adv }), metric: d => ({ text: ({ ascent: 'Ascent', cap: 'Capitals', xh: 'x-height', descent: 'Descent' }[d.key] || d.key) + ' ' + font.metrics[d.key] }),
  erase: () => ({ svg: 'erase', text: 'Erasing' }), paint: d => ({ svg: d.add ? 'add' : 'erase', text: d.add ? 'Drawing' : 'Erasing' }),
};
const cueDragChip = d => (CUE_DRAG[d.k] ? CUE_DRAG[d.k](d) : null);
// a crop, a retouch stroke in hand
function cueRtChip() {
  if (typeof RT === 'undefined' || !RT) return null;
  if (RT.mode === 'crop' && RT.drag) { const c = RT.c; return { svg: 'scale', text: `${Math.round(Math.abs(c.u1 - c.u0) * RT.W)} × ${Math.round(Math.abs(c.v1 - c.v0) * RT.H)}` }; }
  if (RT.mode === 'rub') return { svg: CUE_KEYS.alt ? 'show' : 'erase', text: CUE_KEYS.alt ? 'Paint back' : 'Rub', tone: CUE_KEYS.alt ? 'ok' : undefined };
  if ((RT.mode === 'stamp' || RT.mode === 'heal') && CUE_KEYS.alt) return { svg: 'pick', text: 'Copy from here' };
  if (['spot', 'fill', 'move'].includes(RT.mode) && CUE_KEYS.alt) return { svg: 'sub', text: 'Take paint away' };
  return null;
}
// what the chip says when nothing else does (cueChipNow asks, app-cues.js)
function cueToolChip() {
  const r = cueRtChip();
  if (r) return r;
  if (cueTool && cueTool.text) return { svg: cueTool.svg, text: cueTool.text, tone: cueTool.tone, color: cueTool.color };
  return null;
}

/* ---------------- Layers: where a dragged row lands; eyes and locks ---------------- */
lyList.addEventListener('dragover', e => {
  if (!CUE.on || ![...e.dataTransfer.types].includes('text/x-typegen-layer')) return;
  const row = e.target.closest && e.target.closest('.ly-row, .ly-grp'), bd = !row && e.target.closest && e.target.closest('.ly-frame');
  if (bd || e.target === lyList) { cueAt = [e.clientX, e.clientY]; cueDrop = bd ? { svg: 'into', text: 'Onto ' + (boardById(bd.dataset.board) || {}).name } : { svg: 'down', text: 'To the bottom' }; return cueChip(); }
  if (!row) return;
  const r = row.getBoundingClientRect(), o = row.dataset.id ? layerById(row.dataset.id) : groupById(row.dataset.group);
  if (!o) return;
  const inn = !row.dataset.id && e.clientY >= r.top + r.height / 3, above = row.dataset.id ? e.clientY < r.top + r.height / 2 : true, g = !inn && o.kind && o.group ? groupById(o.group) : null;
  cueAt = [e.clientX, e.clientY];
  cueDrop = inn ? { svg: 'into', text: 'Into ' + o.name } : { svg: above ? 'up' : 'down', text: (above ? 'Above ' : 'Below ') + o.name + (g ? ' · in ' + g.name : '') };
  cueChip();
});
let cueDrop = null;
const cueDropEnd = () => { if (cueDrop) { cueDrop = null; cueChip(); } };
for (const t of ['drop', 'dragend']) addEventListener(t, cueDropEnd, true);
lyList.addEventListener('dragleave', e => { if (!lyList.contains(e.relatedTarget)) cueDropEnd(); });

// a setting being changed in a panel (propStart, app-layers.js): the layers it changes, for a moment
function cueProps() { if (cueOn()) cueFlash({ boxes: cueSel().map(layerById).filter(Boolean).map(layerBounds).filter(Boolean).slice(0, 24), ms: 500, thin: true }); }

/* ---------------- once everything is loaded ---------------- */
document.addEventListener('DOMContentLoaded', () => {
  // the tool just picked: its name, its key, and the layer it will work on; its button pulses
  const tool0 = setTool;
  setTool = function () {
    const was = tool, r = tool0.apply(this, arguments);
    cueToolSet(null);
    if (tool === was || !CUE.on) return r;
    const info = TOOL_INFO[tool] || [tool, ''], b = [...$$('#toolbar [data-tool], #toolbar [data-slot]')].find(x => x.classList.contains('on'));
    const at = designing() && ['brush', 'line', 'pen', 'shape', 'width', 'node', 'eraser'].includes(tool) ? ' · ' + currentLayer().name : '';
    if (cueIn) cueSay(info[0].split(' — ')[0] + at, null, { ms: 1000, icon: tool });
    if (b && b.animate && !cueStill()) b.animate([{ boxShadow: '0 0 0 0 rgba(13, 153, 255, 0.9)' }, { boxShadow: '0 0 0 9px rgba(13, 153, 255, 0)' }], { duration: 480, easing: 'ease-out' });
    return r;
  };
  const zoom0 = zoomSet;
  zoomSet = function () { const z = view.z, r = zoom0.apply(this, arguments); if (Math.abs(view.z - z) > 1e-9 && cueIn) cueSay(Math.round(zoomPct()) + '%', 'zoom', { ms: 700 }); return r; };
  const size0 = nudgeSize;
  nudgeSize = function () { const r = size0.apply(this, arguments); if (cueIn) cueSay('Size ' + fmtSize(ui.brushW), 'size', { ms: 800 }); return r; };
  const resize0 = resizeHovered;
  resizeHovered = function () { const h = hover && hitStroke(hover), r = resize0.apply(this, arguments); if (h) cueSay('Stroke ' + h.st.w.toFixed(2), 'size', { ms: 800 }); return r; };
  // the arrows: how far so far
  let gone = null;
  const nudged = (dx, dy, ids) => { const now = performance.now(); if (!gone || now > gone.until || gone.ids !== ids.join()) gone = { x: 0, y: 0, ids: ids.join() }; gone.x += dx; gone.y += dy; gone.until = now + 900; cueSay(`Moved ${cuePx(gone.x)}, ${cuePx(gone.y)}`, 'move', { ms: 900, ids }); cueFlash({ boxes: ids.map(layerById).filter(Boolean).map(layerBounds).filter(Boolean).slice(0, 24), ms: 420, thin: true }); };
  const nm0 = nudgeMedia, ns0 = msNudge;
  nudgeMedia = function (dx, dy, big) { const l = selMedia(), r = nm0.apply(this, arguments); if (r && l) nudged(dx * nudgeStep(big), dy * nudgeStep(big), [l.id]); return r; };
  msNudge = function (dx, dy) { const r = ns0.apply(this, arguments); nudged(dx, dy, msIds()); return r; };
  // copied, saved, placed
  const copy0 = copyAny;
  copyAny = function () { const ids = designing() ? cueSel() : [], r = copy0.apply(this, arguments); if (designing() && cueDepth === 0 && CUE.last && !/^Copied/.test(CUE.last.label || '')) cueAction('Copied', ids); return r; };
  const add0 = addMediaFiles;
  addMediaFiles = async function () { const was = new Set(font.design.layers.map(l => l.id)), r = await add0.apply(this, arguments), now = font.design.layers.filter(l => !was.has(l.id)).map(l => l.id); if (now.length && designing()) cueAction(now.length > 1 ? `Placed ${now.length} files` : 'Placed', now); return r; };
  // eyes and locks on a row; a name changed
  const set0 = setLayer;
  setLayer = function (id, props, undoable) {
    const was = layerById(id), v = was && was.visible, k = was && was.locked, n = was && was.name, b = was && layerBounds(was), r = set0.apply(this, arguments), l = layerById(id);
    if (!l || cueDepth || undoable === false) return r;
    const ids = msIds().includes(id) ? msIds() : [id];
    if ('visible' in (props || {}) && l.visible !== v) cueAction((l.visible ? 'Shown ' : 'Hidden ') + cueNames(ids), ids, { boxes: b ? [b] : undefined, color: l.visible ? undefined : CUE_RED });
    else if ('locked' in (props || {}) && l.locked !== k) cueAction((l.locked ? 'Locked ' : 'Unlocked ') + cueNames(ids), ids);
    else if ('name' in (props || {}) && l.name !== n) cueAction('Renamed', [id]);
    return r;
  };
  const sweep0 = lySweep;
  lySweep = function (key, row) {
    const r = sweep0.apply(this, arguments), o = row.dataset.id ? layerById(row.dataset.id) : groupById(row.dataset.group), ls = o && (o.kind ? [o] : groupLayers(o.id)), eye = key === 'visible', on = o && (eye ? o.visible : ls.every(l => l.locked));
    if (o) cueAction((eye ? (on ? 'Shown ' : 'Hidden ') : on ? 'Locked ' : 'Unlocked ') + `“${o.name}”`, ls.map(l => l.id), { color: eye && !on ? CUE_RED : undefined });
    return r;
  };
  // the edge of a button held for its list fills as the hold goes on (styles.css); a tool off the canvas says nothing
  cv.addEventListener('pointerleave', () => { cueIn = false; cueOverSet(null); cueToolSet(null); cueChip(); });
});
