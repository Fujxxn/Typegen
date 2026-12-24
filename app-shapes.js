/* Typegen app: shape layers in design mode. A shape layer is a box layer (kind 'shape', like a picture or a text box)
   holding live settings, l.shape = { n, v, hole, notch, tail } (geometry and names: liveshape.js, TGLiveShape).
   Edges can be wavy, zigzag or scalloped (Edge row of the panel), and the panel starts with sixteen ready-made shapes.
   Four handles steer the selected upright shape (Move tool or the Shape layer tool), each with one job and its own icon:
   Corners (inside the top-right corner: in rounder, out pointier), Sides (above the top edge: left / right), Tail (beside
   the bottom-left corner: drag out) and Hole (in the middle: drag out). Shift: no stops. A click on a handle opens the
   panel (#shpPanel: every setting, rows with the same icons, plus Notch and Colour) on its row; Esc or a click away closes.
   The Shape layer tool (U in design mode, its own toolbar button) drags a box (Shift: square) or, on a click, makes a
   160 px square. Spec: docs/superpowers/specs/2026-11-23-shape-layers-design.md.
   Shares one scope with the other app files (classic scripts, loaded in order by index.html). */

/* ---------------- the layer ---------------- */
defineKind('shape', { noun: 'Shape', base: 'Shape', letter: 'S', box: true,
  read: (l, { num }) => ({ ...(l.autoName === true ? { autoName: true } : {}), shape: TGLiveShape.clean(l.shape), x: num(l.x, 0), y: num(l.y, 0), w: Math.max(0.01, num(l.w, 10)), h: Math.max(0.01, num(l.h, 10)) }),
  write: l => ({ ...(l.autoName ? { autoName: true } : {}), x: l.x, y: l.y, w: l.w, h: l.h, shape: l.shape }),
  copy: l => ({ shape: JSON.parse(JSON.stringify(l.shape)) }),
  paint(l, c, { noLayerFx, sh, shadowOn }) { vecFlip(l, c); shpPaint(c, l, noLayerFx ? null : layerOutline(l), sh.on ? shadowOn : null); },
  texture: (l, k) => vecImage(l, Math.max(k, 1), g => shpPaint(g, l, null, null)),
  count: 'shape', fill: true,
  title: l => 'Shape: ' + shpName(l),
  svgPath: l => (shpUpright(l) && !l.material && vecSvgOk(l) ? { get d() { return shpSvgD(l); }, rule: 'evenodd' } : null),
  thumb(l, g) { vecFill(g, vecStyle(g, l.paint, l.color || SHP_COLOR, vecBox(l)), shpPathOf(l)); if (strokeOn(l)) vecStroke(g, l.stroke, shpPathOf(l), vecBox(l)); return 'ok'; },
  pad: l => strokeReach(l),
});
const SHP_COLOR = '#e86a4a';
const shpBox = l => ({ cx: l.x + l.w / 2, cy: l.y + l.h / 2, w: l.w / 2, h: l.h / 2 });
const shpClean = s => TGLiveShape.clean(s);
const shpName = l => TGLiveShape.name(shpBox(l), l.shape);
// a shape not renamed is called what it is (Circle, 5-point star, Pill…), and follows its settings: three rows named Shape
// could not be told apart (asked by renderLayers, before the rows)
const shpNames = () => { for (const l of font.design.layers) if (l.autoName && l.kind === 'shape') l.name = shpName(l); };
const shpStraight = l => !tfOn(l) && !warpOf(l) && !(typeof meshOf === 'function' && meshOf(l));      // (it may be mirrored: Flip)
const shpUpright = l => shpStraight(l) && !l.flipX && !l.flipY;
// a point of a mirrored shape <-> of the shape as it is kept; and a direction
const shpMir = (l, [x, y]) => [l.flipX ? 2 * l.x + l.w - x : x, l.flipY ? 2 * l.y + l.h - y : y], shpMirTo = (l, [x, y]) => [l.flipX ? -x : x, l.flipY ? -y : y];
const shpAt = p => { const ls = font.design.layers; for (let i = ls.length - 1; i >= 0; i--) { const l = ls[i]; if (l.visible && l.kind === 'shape' && shpHits(l, p.x, p.y)) return l; } return null; };
// box: { x, y, w, h } in units; none: a 160 px square in the middle of the view (or centred on at)
function newShapeLayer(box, at) {
  if (!designing()) return;
  if (!box || !box.w) {
    const s = 160 / view.z, c = at || viewMid();
    box = { x: c[0] - s / 2, y: c[1] - s / 2, w: s, h: s };
  }
  checkpoint();
  const l = { id: layerId('S'), kind: 'shape', name: 'Shape', autoName: true, visible: true, locked: false, opacity: 1, x: box.x, y: box.y, w: box.w, h: box.h, color: SHP_COLOR, shape: shpClean({}) };
  insertLayer(l); placeInSight([l], null, true);      // (never under a picture: app-pick.js)
  selectLayer(l.id);
  renderLayers(); scheduleSave(); draw();
}

/* ---------------- geometry, kept per layer ---------------- */
const shpCache = new Map();
function shpGeom(l) {
  const key = [l.x, l.y, l.w, l.h, JSON.stringify(l.shape)].join('|'), e = shpCache.get(l.id);
  if (e && e.key === key) return e;
  const b = shpBox(l), cs = TGLiveShape.contours(b, l.shape), d = TGLiveShape.dot(b, l.shape, cs);
  const g = { key, b, cs, dot: d, path: new Path2D(TGLiveShape.svgPath(cs)) };
  shpCache.set(l.id, g);
  if (shpCache.size > 400) shpCache.delete(shpCache.keys().next().value);
  return g;
}
const shpPathOf = l => shpGeom(l).path;
const shpSvgD = l => TGLiveShape.svgPath(shpGeom(l).cs);
const shpHitCtx = document.createElement('canvas').getContext('2d');
function shpHits(l, x, y) {          // in the shape itself (its tail too), or in its box
  if (inOutline(l, x, y)) return true;
  if (!shpStraight(l)) return false;
  return shpHitCtx.isPointInPath(shpPathOf(l), ...shpMir(l, [x, y]), 'evenodd');
}
// drawn into c (units); shadowOn: the layer's shadow, under the outline
function shpPaint(c, l, ol, shadowOn) {
  const p = shpPathOf(l);
  if (ol && ol.on) { if (shadowOn) shadowOn(); c.lineWidth = ol.width * 2; c.lineJoin = 'round'; c.strokeStyle = ol.color; c.stroke(p); c.shadowColor = 'transparent'; shadowOn = null; }
  // (its colour, gradient or pattern, and its stroke: app-vector.js)
  shapeWhole(c, strokeOn(l) && (c.globalAlpha < 1 || !!shadowOn), shadowOn, g => { vecFill(g, vecStyle(g, l.paint, l.color || SHP_COLOR, vecBox(l)), p); if (strokeOn(l)) vecStroke(g, l.stroke, p, vecBox(l)); });
}
/* ---------------- the four handles ---------------- */
// Each handle has one job and its own icon, the same icon as its row in the panel:
//   corners  just inside the top-right corner   drag in: rounder, out: pointier (stops on a named track)
//   sides    above the top edge                  drag left / right: fewer / more sides (a row of numbers)
//   tail     beside the bottom-left corner, or   drag out: a tail, its tip under the pointer (let go inside: none)
//            on the tail's tip
//   hole     in the middle, or on the hole's     drag out: a hole, its edge under the pointer (back to the middle: none)
//            edge
// Shift: no stops. A click on a handle (or a press held still) opens the panel on its row.
const SHP_ICONS = {
  corners: 'M3.5 13V8.5a5 5 0 0 1 5-5H13',
  sides: 'M8 2l5.2 3v6L8 14l-5.2-3V5z',
  tail: 'M2.5 3h11v7.5H8l-3.5 3v-3h-2z',
  hole: 'M2.5 8a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0zM6 8a2 2 0 1 0 4 0a2 2 0 1 0-4 0z',
  notch: 'M2 4h12l-3 4 3 4H2l3-4z',
  edge: 'M1.5 8c1.1-2.4 2.1-2.4 3.2 0s2.1 2.4 3.3 0 2.1-2.4 3.2 0 2.1 2.4 3.3 0',
  colour: 'M8 2.5c2.5 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1.5-4 4-7z',
};
const SHP_JOBS = {
  corners: { title: 'Corners', hint: 'drag in / out' },
  sides: { title: 'Sides', hint: 'drag left / right' },
  tail: { title: 'Tail', hint: 'drag out' },
  hole: { title: 'Hole', hint: 'drag out' },
};
const SHP_HANDLE_ORDER = ['corners', 'tail', 'sides', 'hole'];        // (which wins where two overlap)
const SHP_INSET = 11, SHP_R = 9, SHP_STEP = 22;      // px: corner handle inside the corner; handle radius; sides per step
const shpIconPaths = {};
const shpIcon = id => shpIconPaths[id] || (shpIconPaths[id] = new Path2D(SHP_ICONS[id]));
let shpHot = null, shpFlash = 0;
const scr = q => [view.x + q[0] * view.z, view.y + q[1] * view.z];
// the shape the handles belong to: the selected, unturned, unlocked shape, with the Move or Shape layer tool, outside Ctrl T
function shpTarget() {
  if (!designing() || (tool !== 'move' && tool !== 'shapes')) return null;
  const l = selMedia();
  return l && l.kind === 'shape' && l.visible && !l.locked && shpStraight(l) && !tfActive(l) ? l : null;
}
// where each handle sits on screen
function shpHandles(l) {
  const g = shpGeom(l), d = g.dot, s = shpClean(l.shape), c = scr([g.b.cx, g.b.cy]);
  const [x0, y0] = scr([l.x, l.y]), [x1, y1] = scr([l.x + l.w, l.y + l.h]), at = scr(shpMir(l, d.at)), u = shpMirTo(l, d.u), on = (x, y) => scr(shpMir(l, [x, y]));
  return {
    corners: [at[0] - u[0] * SHP_INSET, at[1] - u[1] * SHP_INSET],
    sides: [c[0], y0 - 20],
    tail: s.tail ? on(g.b.cx + s.tail[0] * g.b.w, g.b.cy + s.tail[1] * g.b.h) : [x0 - 16, y1 + 16],
    hole: s.hole ? on(g.b.cx + d.u[0] * d.r * s.hole, g.b.cy + d.u[1] * d.r * s.hole) : c,
  };
}
// which of them there is room for: on a shape small on screen the ones inside it would cover it (it could not be moved, nor
// seen); they are back a zoom step closer, and Sides, outside it, still opens the panel
const SHP_ROOM = 48;
const shpShown = l => { const a = l.w * view.z, b = l.h * view.z; return SHP_HANDLE_ORDER.filter(id => (id === 'hole' ? Math.min(a, b) >= SHP_ROOM : id === 'corners' ? Math.max(a, b) >= SHP_ROOM : true)); };
function shpHandleAt(p) {
  const l = shpTarget();
  if (!l) return null;
  const hs = shpHandles(l);
  for (const id of shpShown(l)) if (Math.hypot(p.sx - hs[id][0], p.sy - hs[id][1]) <= SHP_R + 2) return { l, id };
  return null;
}
function shpHover(p) {
  const h = shpHandleAt(p), id = h ? h.id : null;
  if (id !== shpHot) { shpHot = id; drawSoon(); }
  return !!h;
}
function shpDotDown(p, e) {
  const h = shpHandleAt(p);
  if (!h) return false;
  const l = h.l, g = shpGeom(l);
  drag = { k: 'shpdot', id: l.id, job: h.id, at: [p.x, p.y], sx: p.sx, s0: shpClean(l.shape), u: shpMirTo(l, g.dot.u), R: Math.max(g.dot.r, 30 / view.z), c: [g.b.cx, g.b.cy], moved: false, read: '', hit: false };
  const d = drag;
  d.hold = setTimeout(() => { if (drag === d && !d.moved) { drag = null; shpPanelOpen(d.job); draw(); } }, 420);
  draw();
  return true;
}
function shpDotMove(p, e) {
  const d = drag, l = layerById(d.id);
  if (!l) return;
  const dx = p.x - d.at[0], dy = p.y - d.at[1];
  if (!d.moved) { if (Math.hypot(dx, dy) * view.z < 4) return; d.moved = true; clearTimeout(d.hold); checkpoint(); }
  const s = shpClean(l.shape), s0 = d.s0, free = e.shiftKey, ST = TGLiveShape.STOPS;
  let hit = false, read = '';
  if (d.job === 'corners') {
    let v = Math.max(-1.3, Math.min(1, s0.v + (dx * d.u[0] + dy * d.u[1]) / (d.R * 0.7)));
    if (!free) ({ v, hit } = TGLiveShape.snap(v, ST.v, 0.05));
    s.v = v;
  } else if (d.job === 'sides') {
    s.n = Math.max(3, Math.min(12, s0.n + Math.round((p.sx - d.sx) / SHP_STEP)));
    read = s.n + (s.v > 0 ? ' points' : ' sides'); hit = s.n !== s0.n;
  } else if (d.job === 'tail') {
    let x = p.x;
    if (!free && Math.abs(x - d.c[0]) * view.z < 8) { x = d.c[0]; hit = true; read = 'Straight down'; }
    const b = shpBox(l), t = shpMir(l, [x, p.y]);
    s.tail = [(t[0] - b.cx) / b.w, (t[1] - b.cy) / b.h];
    if (!TGLiveShape.tailOutside(b, s, t)) { s.tail = null; read = 'let go here: no tail'; hit = false; }
    else if (!hit) read = 'Tail';
  } else if (d.job === 'hole') {
    const body = shpGeom(l).cs.body, q = shpMir(l, [p.x, p.y]), ang = Math.atan2(q[1] - d.c[1], q[0] - d.c[0]), rr = TGLiveShape.rayHit(body, d.c, ang) || d.R;
    let v = Math.max(0, Math.min(0.92, Math.hypot(p.x - d.c[0], p.y - d.c[1]) / rr));
    if (!free) ({ v, hit } = TGLiveShape.snap(v, ST.hole, 0.04));
    if (v < 0.08) v = 0;
    s.hole = v;
    read = !v ? 'no hole' : (v <= 0.4 ? 'Thick' : v >= 0.75 ? 'Thin' : 'Medium') + ' ring';
  }
  l.shape = s;
  if (!read) read = shpName(l);
  if (hit && read + s.v + s.n !== d.hitKey) shpFlash = performance.now();
  d.hitKey = hit ? read + s.v + s.n : null;
  d.read = read + (free ? ' · no stops' : ''); d.hit = hit;
  shpPanelSync();
  drawSoon();
}
function shpDotEnd(d) {
  clearTimeout(d.hold);
  const l = layerById(d.id);
  if (!l) { draw(); return; }
  if (!d.moved) { shpPanelOpen(d.job); draw(); return; }      // a click: the panel on that handle's row
  stepIdle(); scheduleSave(); renderLayers(); shpPanelSync(); draw();
}
// the wheel on the corners or sides handle: sides
cv.addEventListener('wheel', e => {
  const h = shpHandleAt(gpos(e));
  if (!h || (h.id !== 'sides' && h.id !== 'corners')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  checkpoint();
  const s = shpClean(h.l.shape); s.n = Math.max(3, Math.min(12, s.n + (e.deltaY < 0 ? 1 : -1))); h.l.shape = s; stepIdle();
  shpFlash = performance.now(); shpPanelSync(); scheduleSave(); renderLayers(); draw();
}, { capture: true, passive: false });

/* ----- the Shape layer tool: drag a box (Shift: square), or click for a 160 px square ----- */
function shpNewDown(p) { drag = { k: 'shpnew', at: [p.x, p.y], to: [p.x, p.y] }; draw(); }
function shpNewMove(p, e) {
  let dx = p.x - drag.at[0], dy = p.y - drag.at[1];
  if (e.shiftKey) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
  drag.to = [drag.at[0] + dx, drag.at[1] + dy];
  draw();
}
const shpNewBox = d => ({ x: Math.min(d.at[0], d.to[0]), y: Math.min(d.at[1], d.to[1]), w: Math.abs(d.to[0] - d.at[0]), h: Math.abs(d.to[1] - d.at[1]) });
// (a thin bar is a bar: only a press that hardly moved either way is a click)
function shpNewEnd(d) { const b = shpNewBox(d), small = Math.max(b.w, b.h) * view.z < 6; for (const k of ['w', 'h']) b[k] = Math.max(b[k], 1 / Math.max(view.z, Z100)); if (small && textPress.n > 1) return draw(); /* (the second press of a double-click: one shape, not two in one place) */ newShapeLayer(small ? null : b, small ? d.at : null); }

/* ---------------- on screen: the handles, a hovered handle's hint, the drag's guides and readout ---------------- */
function shpOverlay() {
  if (drag && drag.k === 'shpnew') {
    const b = shpNewBox(drag), [x, y] = scr([b.x, b.y]), w = b.w * view.z, h = b.h * view.z;
    ctx.save(); ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w), Math.round(h)); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(232,106,74,.35)'; ctx.fillRect(x, y, w, h);
    ctx.restore();
    return;
  }
  const dragging = drag && drag.k === 'shpdot', l = dragging ? layerById(drag.id) : shpTarget();
  if (!l || l.kind !== 'shape' || (drag && !dragging)) return;      // (carried or resized: its own handles are out of the way)
  const hs = shpHandles(l), s = shpClean(l.shape);
  ctx.save();
  if (dragging && drag.moved) shpGuides(l, hs);
  // a thin line ties the tail and hole handles to the shape while they rest outside / in the middle
  for (const id of dragging ? SHP_HANDLE_ORDER.slice().reverse() : shpShown(l).reverse()) {
    if (dragging && drag.moved && drag.job !== id) continue;            // (while dragging: only the handle in hand)
    const on = (dragging && drag.job === id) || shpHot === id, idle = (id === 'tail' && !s.tail) || (id === 'hole' && !s.hole);
    shpDrawHandle(hs[id], id, on, idle);
  }
  const ft = (performance.now() - shpFlash) / 280;
  if (ft < 1 && dragging) { const q = hs[drag.job]; ctx.strokeStyle = `rgba(13,153,255,${1 - ft})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], SHP_R + 2 + ft * 12, 0, Math.PI * 2); ctx.stroke(); drawSoon(); }
  if (dragging && drag.moved && drag.read) { const q = hs[drag.job]; shpPill(drag.read + (drag.hit ? ' ✓' : ''), q[0], q[1] + 18, drag.hit); }
  else if (!dragging && shpHot) shpHint(l, hs, shpHot);
  ctx.restore();
}
// a white disc with a soft shadow and the job's icon; in hand or pointed at: blue
function shpDrawHandle(q, id, on, idle) {
  ctx.globalAlpha = idle && !on ? 0.85 : 1;
  ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1;
  ctx.fillStyle = on ? '#0d99ff' : '#ffffff';
  ctx.beginPath(); ctx.arc(q[0], q[1], SHP_R, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.save(); ctx.translate(q[0] - 5.25, q[1] - 5.25); ctx.scale(0.656, 0.656);
  ctx.strokeStyle = on ? '#ffffff' : '#2a2a2e'; ctx.lineWidth = 1.7; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.stroke(shpIcon(id)); ctx.restore();
  ctx.globalAlpha = 1;
}
// a soft dark pill: a bold part, then a quiet part
function shpPill(t, x, y, hot, quiet) {
  ctx.font = '600 11px Inter, system-ui, sans-serif';
  const w1 = ctx.measureText(t).width; ctx.font = '11px Inter, system-ui, sans-serif';
  const w2 = quiet ? ctx.measureText(quiet).width + 6 : 0, w = w1 + w2 + 20;
  x = Math.max(4, Math.min(cw - w - 4, x - w / 2)); y = Math.max(4, Math.min(chh - 26, y));
  ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 2;
  ctx.fillStyle = hot ? '#0d99ff' : 'rgba(30,30,34,.82)'; ctx.beginPath(); ctx.roundRect(x, y, w, 22, 11); ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.font = '600 11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText(t, x + 10, y + 15);
  if (quiet) { ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillText(quiet, x + 10 + w1 + 6, y + 15); }
}
function shpArrow(x0, y0, x1, y1) {
  ctx.strokeStyle = ctx.fillStyle = 'rgba(13,153,255,.75)'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - 6 * Math.cos(a - 0.45), y1 - 6 * Math.sin(a - 0.45)); ctx.lineTo(x1 - 6 * Math.cos(a + 0.45), y1 - 6 * Math.sin(a + 0.45)); ctx.fill();
}
// a hovered handle says what it does: its name and job in a pill, an arrow the way to drag
function shpHint(l, hs, id) {
  const q = hs[id], g = shpGeom(l), u = shpMirTo(l, g.dot.u), c = hs.hole && shpClean(l.shape).hole ? scr([g.b.cx, g.b.cy]) : hs.hole;
  if (id === 'corners') { shpArrow(q[0] - u[0] * 13, q[1] - u[1] * 13, q[0] - u[0] * 34, q[1] - u[1] * 34); shpArrow(q[0] + u[0] * 13, q[1] + u[1] * 13, q[0] + u[0] * 30, q[1] + u[1] * 30); }
  if (id === 'sides') { shpArrow(q[0] - 13, q[1], q[0] - 32, q[1]); shpArrow(q[0] + 13, q[1], q[0] + 32, q[1]); }
  if (id === 'tail' && !shpClean(l.shape).tail) shpArrow(q[0] - 9, q[1] + 9, q[0] - 26, q[1] + 26);
  if (id === 'hole') { const a = Math.atan2(q[1] - c[1], q[0] - c[0]) || -Math.PI / 4; shpArrow(q[0] + Math.cos(a) * 13, q[1] + Math.sin(a) * 13, q[0] + Math.cos(a) * 32, q[1] + Math.sin(a) * 32); }
  const j = SHP_JOBS[id];
  shpPill(j.title, q[0], q[1] - 40, false, j.hint + ' · click for more');
}
function shpGuides(l, hs) {
  const dr = drag, ST = TGLiveShape.STOPS, s = l.shape;
  if (dr.job === 'corners') {                // the track under the pointer, with its stops named
    const u = dr.u, a = scr(dr.at), k = dr.R * 0.7 * view.z, pA = v => [a[0] + u[0] * (v - dr.s0.v) * k, a[1] + u[1] * (v - dr.s0.v) * k], t = [-u[1], u[0]];
    const p0 = pA(-1.3), p1 = pA(1);
    ctx.strokeStyle = 'rgba(13,153,255,.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    for (const sv of ST.v) {
      const q = pA(sv), on = Math.abs(s.v - sv) < 1e-6;
      ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = on ? 2.5 : 1.2;
      ctx.beginPath(); ctx.moveTo(q[0] - t[0] * 5, q[1] - t[1] * 5); ctx.lineTo(q[0] + t[0] * 5, q[1] + t[1] * 5); ctx.stroke();
      shpTag(TGLiveShape.V_NAMES[String(sv)], q[0] + t[0] * 10, q[1] + t[1] * 10, on, t[0] >= 0 ? 'left' : 'right');
    }
  }
  if (dr.job === 'sides') {                  // a row of numbers: the sides each step gives
    const y = hs.sides[1] - 22;
    for (let n = 3; n <= 12; n++) shpTag(String(n), dr.sx + (n - dr.s0.n) * SHP_STEP, y, n === s.n, 'center', true);
  }
  if (dr.job === 'tail') { const c = scr(dr.c); ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(13,153,255,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0], chh); ctx.stroke(); ctx.setLineDash([]); }
}
function shpTag(t, x, y, on, align, round) {
  ctx.font = (on ? '600 ' : '') + '10px Inter, system-ui, sans-serif';
  const w = round ? 17 : ctx.measureText(t).width + 8, x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  ctx.fillStyle = on ? '#0d99ff' : 'rgba(255,255,255,.92)'; ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x0, y - 8, w, 16, 8); ctx.fill(); if (!on) ctx.stroke();
  ctx.fillStyle = on ? '#fff' : '#0d99ff'; ctx.textAlign = 'center'; ctx.fillText(t, x0 + w / 2, y + 3.5); ctx.textAlign = 'left';
}

/* ---------------- the panel: ready-made shapes, then every setting, each row with its handle's icon ---------------- */
// Frosted glass beside the shape. A row shows its name, value and one control; its extra choices (stops, directions,
// patterns) open only on the row in focus (the clicked handle's, or a row whose name is clicked).
const shpPanel = { open: false, focus: null, id: null };
let shpPanelEl = null, shpEdit = false;
const shpSvgIcon = id => `<svg viewBox="0 0 16 16" width="14" height="14"><path d="${SHP_ICONS[id]}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
function shpPanelBuild() {
  const P = shpPanelEl = document.createElement('div');
  P.id = 'shpPanel';
  const row = (id, title, ctl, more) => `<div class="sp-row" data-c="${id}"><div class="sp-t"><span class="sp-ic">${shpSvgIcon(id)}</span><b>${title}</b><i data-r="${id}Name"></i>${ctl.inline || ''}</div>${ctl.below || ''}${more ? `<div class="sp-more">${more}</div>` : ''}</div>`;
  const stepper = (m, v, p) => `<span class="sp-step"><button data-r="${m}" title="Fewer">−</button><span data-r="${v}"></span><button data-r="${p}" title="More">+</button></span>`;
  P.innerHTML = `<div class="sp-hd"><b data-r="name"></b><button data-r="close" class="sp-x" title="Close (Esc)">×</button></div><div class="sp-presets" data-r="presets"></div>` +
    row('corners', 'Corners', { below: `<input type="range" data-r="v" min="-1.3" max="1" step="0.01">` }, `<div class="sp-chips" data-r="cV"></div>`) +
    row('sides', 'Sides', { inline: stepper('nM', 'n', 'nP') }) +
    row('edge', 'Edge', { below: `<input type="range" data-r="ea" min="0" max="1" step="0.01">` }, `<div class="sp-chips" data-r="cE"></div><div class="sp-sub"><span>Waves</span>${stepper('eM', 'ec', 'eP')}</div>`) +
    row('tail', 'Tail', {}, `<div class="sp-chips" data-r="cT"></div>`) +
    row('hole', 'Hole', { below: `<input type="range" data-r="hole" min="0" max="0.92" step="0.01">` }, `<div class="sp-chips" data-r="cH"></div>`) +
    row('notch', 'Notch', { below: `<input type="range" data-r="notch" min="0" max="0.9" step="0.01">` }, `<div class="sp-chips" data-r="cO"></div>`) +
    row('colour', 'Colour', { inline: `<input type="color" data-r="color">` });
  document.body.append(P);
  const q = r => P.querySelector(`[data-r="${r}"]`);
  const edit = fn => { const l = shpPanelLayer(); if (!l) return; if (!shpEdit) { checkpoint(); shpEdit = true; } const s = shpClean(l.shape); fn(s, l); l.shape = shpClean(s); shpPanelSync(); draw(); };
  const done = () => { if (shpEdit) { shpEdit = false; stepIdle(); scheduleSave(); renderLayers(); } };
  const once = fn => () => { edit(fn); done(); };
  const chips = (r, list) => { const el = q(r); for (const [lab, fn, val] of list) { const b = document.createElement('button'); b.textContent = lab; if (val !== undefined) b.dataset.v = val; b.onclick = once(fn); el.append(b); } };
  for (const [nm, st] of TGLiveShape.PRESETS) {          // ready-made starts, drawn by the same maths
    const b = document.createElement('button'), c = document.createElement('canvas'), d = window.devicePixelRatio || 1;
    b.title = nm; c.width = c.height = 22 * d; c.style.width = c.style.height = '22px';
    const g = c.getContext('2d'); g.scale(d, d);
    g.fillStyle = 'rgba(255,255,255,.88)'; g.fill(new Path2D(TGLiveShape.svgPath(TGLiveShape.contours(st.tail ? { cx: 11, cy: 8.5, w: 7.5, h: 6 } : st.notch ? { cx: 11, cy: 11, w: 9.5, h: 6 } : { cx: 11, cy: 11, w: 8, h: 8 }, st))), 'evenodd');
    b.append(c);
    b.onclick = once(s => { Object.assign(s, TGLiveShape.clean(st)); });
    q('presets').append(b);
  }
  chips('cV', [['Oval', s => { s.v = -1.3; }, -1.3], ['Round', s => { s.v = -1; }, -1], ['Soft', s => { s.v = -0.5; }, -0.5], ['Rounded', s => { s.v = -0.25; }, -0.25], ['Sharp', s => { s.v = 0; }, 0], ['Star', s => { s.v = 0.38; }, 0.38], ['Sparkle', s => { s.v = 0.6; }, 0.6]]);
  chips('cE', [['None', s => { s.edge = 'none'; }, 'none'], ['Wave', s => { s.edge = 'wave'; }, 'wave'], ['Zigzag', s => { s.edge = 'zigzag'; }, 'zigzag'], ['Scallop', s => { s.edge = 'scallop'; }, 'scallop']]);
  chips('cH', [['None', s => { s.hole = 0; }, 0], ['Thick', s => { s.hole = 0.35; }, 0.35], ['Medium', s => { s.hole = 0.6; }, 0.6], ['Thin', s => { s.hole = 0.8; }, 0.8]]);
  chips('cO', [['None', s => { s.notch = 0; }, 0], ['Small', s => { s.notch = 0.2; }, 0.2], ['Medium', s => { s.notch = 0.4; }, 0.4], ['Deep', s => { s.notch = 0.6; }, 0.6]]);
  const tailTo = q => s => { s.tail = shpMirTo(shpPanelLayer() || {}, q); };      // (as it points on screen, on a mirrored shape too)
  chips('cT', [['None', s => { s.tail = null; }], ['↙', tailTo([-0.45, 1.5])], ['↓', tailTo([0, 1.55])], ['↘', tailTo([0.45, 1.5])], ['←', tailTo([-1.55, 0.3])], ['→', tailTo([1.55, 0.3])]]);
  for (const r of ['v', 'ea', 'hole', 'notch']) {
    q(r).addEventListener('input', e => edit(s => {
      let v = +e.target.value;
      if (r === 'v') { const sn = TGLiveShape.snap(v, TGLiveShape.STOPS.v, 0.03); if (sn.hit) v = sn.v; } else if (v < 0.04) v = 0;
      if (r === 'ea' && v > 0 && s.edge === 'none') s.edge = 'wave';      // (more edge on a plain one: waves)
      s[r] = v;
    }));
    q(r).addEventListener('change', done);
  }
  q('nM').onclick = once(s => { s.n--; }); q('nP').onclick = once(s => { s.n++; });
  q('eM').onclick = once(s => { s.ec -= s.ec > 24 ? 4 : 1; if (s.edge === 'none') s.edge = 'wave'; });
  q('eP').onclick = once(s => { s.ec += s.ec >= 24 ? 4 : 1; if (s.edge === 'none') s.edge = 'wave'; });
  q('color').addEventListener('input', e => { const l = shpPanelLayer(); if (!l) return; if (!shpEdit) { checkpoint(); shpEdit = true; } l.color = e.target.value; draw(); });
  q('color').addEventListener('change', done);
  q('close').onclick = () => shpPanelClose();
  for (const r of P.querySelectorAll('.sp-row')) r.querySelector('.sp-t b').onclick = () => { shpPanel.focus = r.dataset.c; shpPanelSync(); };
}
const shpPanelLayer = () => { const l = shpPanel.id && layerById(shpPanel.id); return l && l.kind === 'shape' ? l : null; };
function shpPanelOpen(focus) {
  const l = shpTarget();
  if (!l) return;
  if (!shpPanelEl) shpPanelBuild();
  Object.assign(shpPanel, { open: true, focus, id: l.id });
  shpPanelEl.classList.add('show');
  shpPanelSync();
  const r = cv.getBoundingClientRect(), [x0, y0] = scr([l.x, l.y]), [x1] = scr([l.x + l.w, 0]), W = shpPanelEl.offsetWidth + 8;      // beside the shape, kept on screen
  let x = r.left + x1 + 36;
  if (x + W > r.right) x = r.left + x0 - W - 28;
  shpPanelEl.style.left = Math.max(r.left + 8, Math.min(innerWidth - W, x)) + 'px';
  shpPanelEl.style.top = Math.max(r.top + 8, Math.min(innerHeight - shpPanelEl.offsetHeight - 12, r.top + y0 - 40)) + 'px';
}
function shpPanelClose() { if (!shpPanelEl || !shpPanel.open) return; shpPanel.open = false; shpPanelEl.classList.remove('show'); if (shpEdit) { shpEdit = false; scheduleSave(); renderLayers(); } }
function shpPanelSync() {
  if (!shpPanelEl || !shpPanel.open) return;
  const l = shpPanelLayer();
  if (!l) return shpPanelClose();
  const P = shpPanelEl, q = r => P.querySelector(`[data-r="${r}"]`), s = shpClean(l.shape);
  q('name').textContent = q('name').title = shpName(l);
  q('v').value = s.v; q('ea').value = s.edge === 'none' ? 0 : s.ea; q('hole').value = s.hole; q('notch').value = s.notch;
  q('n').textContent = s.n; q('ec').textContent = s.ec; q('color').value = l.color || SHP_COLOR;
  q('cornersName').textContent = TGLiveShape.V_NAMES[String(s.v)] || '';
  q('sidesName').textContent = s.v > 0 ? 'points' : '';
  q('edgeName').textContent = s.edge === 'none' ? '' : s.edge;
  q('holeName').textContent = s.hole ? (s.hole <= 0.4 ? 'thick' : s.hole >= 0.75 ? 'thin' : 'medium') : '';
  q('notchName').textContent = s.notch ? Math.round(s.notch * 100) + '%' : '';
  q('tailName').textContent = s.tail ? 'on' : 'off';
  const same = (a, b) => (typeof a === 'string' ? a === b : Math.abs(+a - b) < 1e-6);
  for (const [r, key] of [['cV', 'v'], ['cE', 'edge'], ['cH', 'hole'], ['cO', 'notch']]) for (const b of q(r).children) b.classList.toggle('on', same(b.dataset.v, s[key]));
  q('cT').children[0].classList.toggle('on', !s.tail);
  const cur = JSON.stringify(s);
  [...q('presets').children].forEach((b, i) => b.classList.toggle('on', JSON.stringify(TGLiveShape.clean(TGLiveShape.PRESETS[i][1])) === cur));
  for (const row of P.querySelectorAll('.sp-row')) row.classList.toggle('hot', shpPanel.focus === row.dataset.c);
}
window.addEventListener('keydown', e => { if (e.key === 'Escape' && shpPanel.open) { shpPanelClose(); e.stopPropagation(); } }, true);
document.addEventListener('pointerdown', e => {       // a click away from the panel closes it (a click on a handle moves it to that row)
  if (!shpPanel.open || !shpPanelEl || shpPanelEl.contains(e.target)) return;
  if (e.target === cv && shpHandleAt(gpos(e))) return;
  shpPanelClose();
}, true);
