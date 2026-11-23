/* Typegen app: shape layers in design mode. A shape layer is a box layer (kind 'shape', like a picture or a text box)
   holding live settings, l.shape = { n, v, hole, notch, tail } (geometry and names: liveshape.js, TGLiveShape).
   One dot steers it: on the selected upright shape (Move tool or the Shape layer tool) a dot sits just inside its
   top-right corner. The keys held while dragging it decide its job:
     drag            in: rounder, out: spikier (stops: oval, round, soft, rounded, sharp, star, sparkle), around: sides
     Alt + drag      a tail, its tip under the pointer (let go inside the shape: no tail)
     Ctrl + drag     in: a bigger hole, out: smaller, none
     Ctrl Alt + drag in: a deeper notch on both sides (a banner), out: none
     Shift           no stops;  the wheel on the dot: sides
   Holding Ctrl or Alt while pointing at the shape opens the panel on that key's row (it closes when the keys are let
   go); pressing and holding the dot opens the whole panel and keeps it (Esc or a click elsewhere closes it).
   The Shape layer tool (U in design mode, in the artboard button's group) drags a box (Shift: square) or, on a click,
   makes a 160 px square. Spec: docs/superpowers/specs/2026-11-23-shape-layers-design.md.
   Shares one scope with the other app files (classic scripts, loaded in order by index.html). */

/* ---------------- the layer ---------------- */
const SHP_COLOR = '#e86a4a';
const shpBox = l => ({ cx: l.x + l.w / 2, cy: l.y + l.h / 2, w: l.w / 2, h: l.h / 2 });
const shpClean = s => TGLiveShape.clean(s);
const shpName = l => TGLiveShape.name(shpBox(l), l.shape);
const shpUpright = l => !tfOn(l) && !warpOf(l) && !(typeof meshOf === 'function' && meshOf(l)) && !l.flipX && !l.flipY;
const shpAt = p => { const ls = font.design.layers; for (let i = ls.length - 1; i >= 0; i--) { const l = ls[i]; if (l.visible && l.kind === 'shape' && shpHits(l, p.x, p.y)) return l; } return null; };
// box: { x, y, w, h } in units; none: a 160 px square in the middle of the view (or centred on at)
function newShapeLayer(box, at) {
  if (!designing()) return;
  if (!box || !box.w) {
    const s = 160 / view.z, c = at || [(cw / 2 - view.x) / view.z, (chh / 2 - view.y) / view.z];
    box = { x: c[0] - s / 2, y: c[1] - s / 2, w: s, h: s };
  }
  checkpoint();
  const l = { id: layerId('S'), kind: 'shape', name: 'Shape', visible: true, locked: false, opacity: 1, x: box.x, y: box.y, w: box.w, h: box.h, color: SHP_COLOR, shape: shpClean({}) };
  insertLayer(l);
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
  if (!shpUpright(l)) return false;
  return shpHitCtx.isPointInPath(shpPathOf(l), x, y, 'evenodd');
}
// drawn into c (units); shadowOn: the layer's shadow, under the outline
function shpPaint(c, l, ol, shadowOn) {
  const p = shpPathOf(l);
  if (shadowOn) shadowOn();
  if (ol && ol.on) { c.lineWidth = ol.width * 2; c.lineJoin = 'round'; c.strokeStyle = ol.color; c.stroke(p); c.shadowColor = 'transparent'; }
  c.fillStyle = l.color || SHP_COLOR; c.fill(p, 'evenodd');
}
// the shape on a canvas the size of its box, k device pixels per unit (for warped and distorted shapes)
function shpImage(l, k) {
  const cap = 4096 / Math.max(l.w * k, l.h * k, 1), kk = k * Math.min(1, cap);
  const cv2 = document.createElement('canvas');
  cv2.width = Math.max(1, Math.round(l.w * kk)); cv2.height = Math.max(1, Math.round(l.h * kk));
  const g = cv2.getContext('2d');
  g.setTransform(kk, 0, 0, kk, -l.x * kk, -l.y * kk);
  g.fillStyle = l.color || SHP_COLOR; g.fill(shpPathOf(l), 'evenodd');
  return cv2;
}

/* ---------------- the dot ---------------- */
const SHP_INSET = 10;                // px: the dot sits this far inside the corner, clear of the frame's own corner
const SHP_COMBOS = {
  shape: { keys: '', title: 'Corners & sides', hint: ['in: rounder', 'out: spikier'] },
  tail: { keys: 'Alt', title: 'Tail', hint: ['pull out: a tail', 'back in: none'] },
  hole: { keys: 'Ctrl', title: 'Hole', hint: ['in: bigger hole', 'out: smaller'] },
  notch: { keys: 'Ctrl+Alt', title: 'Notch', hint: ['in: deeper notch', 'out: none'] },
};
const shpCombo = (ctrl, alt) => ctrl && alt ? 'notch' : alt ? 'tail' : ctrl ? 'hole' : 'shape';
const shpKeys = { ctrl: false, alt: false, shift: false };
let shpHot = false, shpPtr = null, shpFlash = 0;
const scr = q => [view.x + q[0] * view.z, view.y + q[1] * view.z];
// the shape the dot belongs to: the selected, upright, unlocked shape, with the Move or Shape layer tool, outside Ctrl T
function shpTarget() {
  if (!designing() || (tool !== 'move' && tool !== 'shapes')) return null;
  const l = selMedia();
  return l && l.kind === 'shape' && l.visible && !l.locked && shpUpright(l) && !tfActive(l) ? l : null;
}
function shpDotAt(l) {               // the dot on screen
  const d = shpGeom(l).dot, s = scr(d.at);
  return [s[0] - d.u[0] * SHP_INSET, s[1] - d.u[1] * SHP_INSET];
}
function shpOnDot(p) { const l = shpTarget(); if (!l) return null; const d = shpDotAt(l); return Math.hypot(p.sx - d[0], p.sy - d[1]) <= 9 ? l : null; }
function shpHover(p) {
  shpPtr = p;
  const hot = !!shpOnDot(p);
  if (hot !== shpHot) { shpHot = hot; drawSoon(); }
  return hot;
}
function shpDotDown(p, e) {
  const l = shpOnDot(p);
  if (!l) return false;
  shpSetKeys(e);
  const g = shpGeom(l), combo = shpCombo(shpKeys.ctrl, shpKeys.alt);
  drag = { k: 'shpdot', id: l.id, combo, at: [p.x, p.y], s0: shpClean(l.shape), u: g.dot.u, R: Math.max(g.dot.r, 30 / view.z), c: [g.b.cx, g.b.cy], axis: combo === 'shape' ? null : 'free', moved: false, read: '', hit: false };
  if (shpPanelEl && shpPanel.open && !shpPanel.pinned) shpPanel.focus = combo;
  const d = drag;
  d.hold = setTimeout(() => { if (drag === d && !d.moved) { drag = null; shpPanelOpen(null, true); draw(); } }, 420);
  draw();
  return true;
}
function shpDotMove(p, e) {
  const d = drag, l = layerById(d.id);
  if (!l) return;
  shpSetKeys(e);
  const dx = p.x - d.at[0], dy = p.y - d.at[1];
  if (!d.moved) { if (Math.hypot(dx, dy) * view.z < 5) return; d.moved = true; clearTimeout(d.hold); checkpoint(); }
  const s = shpClean(l.shape), s0 = d.s0, rad = dx * d.u[0] + dy * d.u[1], free = e.shiftKey, ST = TGLiveShape.STOPS;
  let hit = false, read = '';
  if (d.combo === 'shape') {
    if (!d.axis) d.axis = Math.abs(rad) >= Math.abs(d.u[0] * dy - d.u[1] * dx) ? 'radial' : 'around';
    if (d.axis === 'radial') {
      let v = Math.max(-1.3, Math.min(1, s0.v + rad / (d.R * 0.7)));
      if (!free) ({ v, hit } = TGLiveShape.snap(v, ST.v, 0.05));
      s.v = v; s.n = s0.n;
    } else {
      const a = TGLiveShape.angDiff(Math.atan2(p.y - d.c[1], p.x - d.c[0]), Math.atan2(d.at[1] - d.c[1], d.at[0] - d.c[0]));
      s.n = Math.max(3, Math.min(12, s0.n + Math.round(a / (20 * Math.PI / 180))));
      read = s.n + (s.v > 0 ? ' points' : ' sides');
    }
  } else if (d.combo === 'tail') {
    let x = p.x;
    if (!free && Math.abs(x - d.c[0]) * view.z < 8) { x = d.c[0]; hit = true; read = 'Straight down'; }
    const b = shpBox(l);
    s.tail = [(x - b.cx) / b.w, (p.y - b.cy) / b.h];
    if (!TGLiveShape.tailOutside(b, s, [x, p.y])) { read = 'let go here: no tail'; hit = false; }
    else if (!hit) read = 'Tail';
  } else {
    const key = d.combo === 'hole' ? 'hole' : 'notch';
    let v = Math.max(0, Math.min(key === 'hole' ? 0.92 : 0.9, s0[key] - rad / d.R));
    if (!free) ({ v, hit } = TGLiveShape.snap(v, ST[key], 0.04));
    if (v < 0.05) v = 0;
    s[key] = v;
    read = key === 'hole' ? (!v ? 'no hole' : (v <= 0.4 ? 'Thick' : v >= 0.75 ? 'Thin' : 'Medium') + ' ring') : (v ? 'Notch ' + Math.round(v * 100) + '%' : 'no notch');
  }
  l.shape = s;
  if (!read) read = shpName(l);
  if (hit && read + s.v !== d.hitKey) shpFlash = performance.now();
  d.hitKey = hit ? read + s.v : null;
  d.read = read + (free ? ' · no stops' : ''); d.hit = hit;
  shpPanelSync();
  drawSoon();
}
function shpDotEnd(d) {
  clearTimeout(d.hold);
  const l = layerById(d.id);
  if (!l || !d.moved) { draw(); return; }
  if (d.combo === 'tail' && l.shape.tail) { const b = shpBox(l), t = l.shape.tail; if (!TGLiveShape.tailOutside(b, l.shape, [b.cx + t[0] * b.w, b.cy + t[1] * b.h])) l.shape = { ...l.shape, tail: null }; }
  scheduleSave(); renderLayers(); shpPanelSync(); draw();
}
// the wheel on the dot: sides
cv.addEventListener('wheel', e => {
  const l = shpTarget();
  if (!l || !shpOnDot(gpos(e))) return;
  e.preventDefault(); e.stopImmediatePropagation();
  checkpoint();
  const s = shpClean(l.shape); s.n = Math.max(3, Math.min(12, s.n + (e.deltaY < 0 ? 1 : -1))); l.shape = s;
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
function shpNewEnd(d) { const b = shpNewBox(d), small = b.w * view.z < 6 || b.h * view.z < 6; newShapeLayer(small ? null : b, small ? d.at : null); }

/* ---------------- on screen: the dot, its hints, the drag's guides and readout ---------------- */
function shpOverlay() {
  if (drag && drag.k === 'shpnew') {
    const b = shpNewBox(drag), [x, y] = scr([b.x, b.y]), w = b.w * view.z, h = b.h * view.z;
    ctx.save(); ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w), Math.round(h)); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(232,106,74,.35)'; ctx.fillRect(x, y, w, h);
    ctx.restore();
    return;
  }
  const l = drag && drag.k === 'shpdot' ? layerById(drag.id) : shpTarget();
  if (!l || l.kind !== 'shape') return;
  const d = shpDotAt(l), g = shpGeom(l), u = g.dot.u, keyed = shpKeys.ctrl || shpKeys.alt;
  ctx.save();
  ctx.font = '11px Inter, system-ui, sans-serif';
  if (drag && drag.k === 'shpdot' && drag.moved) shpGuides(l, d);
  else if (shpHot || (keyed && shpNear(l))) shpHints(l, d, u, shpCombo(shpKeys.ctrl, shpKeys.alt));
  ctx.fillStyle = '#fff'; ctx.strokeStyle = keyed ? '#ffb020' : '#0d99ff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(d[0], d[1], 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const ft = (performance.now() - shpFlash) / 280;
  if (ft < 1) { ctx.strokeStyle = `rgba(13,153,255,${1 - ft})`; ctx.beginPath(); ctx.arc(d[0], d[1], 6 + ft * 12, 0, Math.PI * 2); ctx.stroke(); drawSoon(); }
  if (drag && drag.k === 'shpdot' && drag.moved && drag.read) shpPill(drag.read + (drag.hit ? ' ✓' : ''), d[0], d[1] + 14, drag.hit);
  ctx.restore();
}
function shpNear(l) {                // the pointer on or near the shape (keys held elsewhere are someone else's)
  if (!shpPtr) return false;
  const [x0, y0] = scr([l.x, l.y]), [x1, y1] = scr([l.x + l.w, l.y + l.h]), m = 60;
  return shpPtr.sx > x0 - m && shpPtr.sx < x1 + m && shpPtr.sy > y0 - m && shpPtr.sy < y1 + m;
}
function shpPill(t, x, y, hot) {
  ctx.font = '600 11px Inter, system-ui, sans-serif';
  const w = ctx.measureText(t).width + 12; x = Math.max(4, Math.min(cw - w - 4, x - w / 2)); y = Math.max(4, Math.min(chh - 22, y));
  ctx.fillStyle = hot ? '#0d99ff' : 'rgba(20,20,20,.9)'; ctx.beginPath(); ctx.roundRect(x, y, w, 18, 9); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(t, x + 6, y + 12.5);
}
function shpLabel(t, x, y, col) {
  ctx.font = '11px Inter, system-ui, sans-serif';
  const w = ctx.measureText(t).width + 8; x = Math.max(w / 2 + 2, Math.min(cw - w / 2 - 2, x));
  ctx.fillStyle = 'rgba(20,20,20,.85)'; ctx.fillRect(x - w / 2, y - 11, w, 15);
  ctx.fillStyle = col || '#cfe3ff'; ctx.textAlign = 'center'; ctx.fillText(t, x, y); ctx.textAlign = 'left';
}
function shpArrow(x0, y0, x1, y1) {
  ctx.strokeStyle = ctx.fillStyle = '#7fbfff'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - 6 * Math.cos(a - 0.45), y1 - 6 * Math.sin(a - 0.45)); ctx.lineTo(x1 - 6 * Math.cos(a + 0.45), y1 - 6 * Math.sin(a + 0.45)); ctx.fill();
}
function shpBadge(t, x, y) {
  ctx.font = '600 10px Inter, system-ui, sans-serif';
  const w = ctx.measureText(t).width + 8;
  ctx.fillStyle = '#ffb020'; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 8, w, 15, 3); ctx.fill();
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.fillText(t, x, y + 3); ctx.textAlign = 'left';
}
function shpHints(l, d, u, combo) {
  const k = SHP_COMBOS[combo];
  if (combo === 'tail') { shpArrow(d[0] + 4, d[1] + 10, d[0] + 20, d[1] + 44); shpLabel(k.hint[0], d[0] + 24, d[1] + 60); }
  else {
    shpArrow(d[0] - u[0] * 10, d[1] - u[1] * 10, d[0] - u[0] * 36, d[1] - u[1] * 36); shpLabel(k.hint[0], d[0] - u[0] * 50, d[1] - u[1] * 50 + 4);
    shpArrow(d[0] + u[0] * 10, d[1] + u[1] * 10, d[0] + u[0] * 32, d[1] + u[1] * 32); shpLabel(k.hint[1], d[0] + u[0] * 46, d[1] + u[1] * 46 + 4);
  }
  if (combo === 'shape') {
    const g = shpGeom(l), c = scr([g.b.cx, g.b.cy]), r = Math.hypot(d[0] - c[0], d[1] - c[1]), a0 = Math.atan2(d[1] - c[1], d[0] - c[0]);
    ctx.strokeStyle = '#7fbfff'; ctx.lineWidth = 1.5;
    for (const sg of [1, -1]) { ctx.beginPath(); ctx.arc(c[0], c[1], r, a0 + sg * 0.14, a0 + sg * 0.4, sg < 0); ctx.stroke(); }
    const al = a0 + 0.55; shpLabel('around: sides', c[0] + Math.cos(al) * (r + 8), c[1] + Math.sin(al) * (r + 8) + 4);
    shpLabel('Alt tail · Ctrl hole · Ctrl Alt notch · hold: panel', d[0], d[1] - 16, '#fff');
  } else shpBadge(k.keys, d[0] + 22, d[1] - 14);
}
function shpGuides(l, d) {
  const dr = drag, ST = TGLiveShape.STOPS, s = l.shape;
  if (dr.combo === 'shape' && dr.axis === 'radial') {        // the track under the pointer, with its stops named
    const u = dr.u, a = scr(dr.at), k = dr.R * 0.7 * view.z, pA = v => [a[0] + u[0] * (v - dr.s0.v) * k, a[1] + u[1] * (v - dr.s0.v) * k], t = [-u[1], u[0]];
    const p0 = pA(-1.3), p1 = pA(1);
    ctx.strokeStyle = 'rgba(127,191,255,.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    for (const sv of ST.v) {
      const q = pA(sv), on = Math.abs(s.v - sv) < 1e-6;
      ctx.strokeStyle = on ? '#0d99ff' : '#7fbfff'; ctx.lineWidth = on ? 2.5 : 1.5;
      ctx.beginPath(); ctx.moveTo(q[0] - t[0] * 5, q[1] - t[1] * 5); ctx.lineTo(q[0] + t[0] * 5, q[1] + t[1] * 5); ctx.stroke();
      ctx.font = (on ? '600 ' : '') + '10px Inter, system-ui, sans-serif'; ctx.fillStyle = on ? '#fff' : '#7fbfff'; ctx.textAlign = t[0] >= 0 ? 'left' : 'right';
      ctx.fillText(TGLiveShape.V_NAMES[String(sv)], q[0] + t[0] * 9, q[1] + t[1] * 9 + 3); ctx.textAlign = 'left';
    }
  }
  if (dr.combo === 'shape' && dr.axis === 'around') {        // a ring of numbers: the sides each angle gives
    const c = scr(dr.c), a = scr(dr.at), r = Math.hypot(a[0] - c[0], a[1] - c[1]), a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
    ctx.font = '10px Inter, system-ui, sans-serif'; ctx.textAlign = 'center';
    for (let n = 3; n <= 12; n++) {
      const an = a0 + (n - dr.s0.n) * 20 * Math.PI / 180, q = [c[0] + Math.cos(an) * r, c[1] + Math.sin(an) * r], on = n === s.n;
      ctx.fillStyle = on ? '#0d99ff' : 'rgba(30,30,30,.85)'; ctx.beginPath(); ctx.arc(q[0], q[1], on ? 9 : 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = on ? '#fff' : '#7fbfff'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillText(n, q[0], q[1] + 3.5);
    }
    ctx.textAlign = 'left';
  }
  if (dr.combo === 'tail') { const c = scr(dr.c); ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(127,191,255,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0], chh); ctx.stroke(); ctx.setLineDash([]); }
  if (dr.combo !== 'shape') shpBadge(SHP_COMBOS[dr.combo].keys, d[0] + 22, d[1] - 14);
}

/* ---------------- the panel: every setting, opened by a held key or a held dot ---------------- */
const shpPanel = { open: false, pinned: false, focus: null, id: null };
let shpPanelEl = null, shpKeyT = 0, shpOverPanel = false, shpEdit = false;
function shpPanelBuild() {
  const st = document.createElement('style');
  st.textContent = `#shpPanel{position:fixed;z-index:60;width:206px;background:var(--panel,#2b2b2b);color:var(--text,#ddd);border:1px solid var(--line,#444);border-radius:6px;box-shadow:0 6px 20px rgba(0,0,0,.45);padding:6px 8px 8px;font:11px Inter,system-ui,sans-serif;display:none}
#shpPanel.show{display:block}#shpPanel .hd{display:flex;justify-content:space-between;align-items:center;font-weight:600;margin-bottom:4px}#shpPanel .hd span{opacity:.55;font-weight:400}
#shpPanel .row{border-radius:4px;padding:4px 5px;margin:0 -5px}#shpPanel .row.dim{opacity:.35}#shpPanel .row.hot{background:rgba(13,153,255,.16);outline:1px solid #0d99ff}
#shpPanel .t{display:flex;align-items:center;gap:4px;margin-bottom:3px}#shpPanel .t b{font-weight:600;margin-right:auto}#shpPanel .t i{font-style:normal;color:#0d99ff}
#shpPanel input[type=range]{width:100%;margin:0;height:14px;accent-color:#0d99ff}#shpPanel input[type=color]{width:28px;height:16px;padding:0;border:0;background:none}
#shpPanel kbd{display:inline-block;border:1px solid var(--line,#555);border-radius:3px;padding:0 3px;font:600 9px Inter,system-ui,sans-serif;line-height:13px}#shpPanel kbd.on{background:#ffb020;color:#111;border-color:#ffb020}
#shpPanel .chips{display:flex;gap:3px;flex-wrap:wrap;margin-top:3px}#shpPanel .chips button{background:none;border:1px solid var(--line,#4a4a4a);color:inherit;border-radius:3px;padding:1px 5px;font:10px Inter,system-ui,sans-serif;cursor:pointer}
#shpPanel .chips button.on{background:#0d99ff;border-color:#0d99ff;color:#fff}#shpPanel .step button{background:none;border:1px solid var(--line,#4a4a4a);color:inherit;width:18px;height:16px;padding:0;cursor:pointer}#shpPanel .step span{display:inline-block;min-width:22px;text-align:center}`;
  document.head.append(st);
  const P = shpPanelEl = document.createElement('div');
  P.id = 'shpPanel';
  const kb = k => k.split('+').map(x => `<kbd data-k="${x}">${x}</kbd>`).join('+');
  P.innerHTML = `<div class="hd"><b data-r="name"></b><span data-r="pin"></span></div>
<div class="row" data-c="shape"><div class="t"><b>Corners</b><i data-r="vName"></i><kbd>drag</kbd></div><input type="range" data-r="v" min="-1.3" max="1" step="0.01"><div class="chips" data-r="cV"></div>
<div class="t" style="margin-top:5px"><b>Sides</b><span class="step"><button data-r="nM">−</button><span data-r="n"></span><button data-r="nP">+</button></span></div></div>
<div class="row" data-c="tail"><div class="t"><b>Tail</b><i data-r="tName"></i>${kb('Alt')}</div><div class="chips" data-r="cT"></div></div>
<div class="row" data-c="hole"><div class="t"><b>Hole</b><i data-r="hName"></i>${kb('Ctrl')}</div><input type="range" data-r="hole" min="0" max="0.92" step="0.01"><div class="chips" data-r="cH"></div></div>
<div class="row" data-c="notch"><div class="t"><b>Notch</b><i data-r="oName"></i>${kb('Ctrl+Alt')}</div><input type="range" data-r="notch" min="0" max="0.9" step="0.01"><div class="chips" data-r="cO"></div></div>
<div class="row"><div class="t"><b>Colour</b><input type="color" data-r="color"></div></div>`;
  document.body.append(P);
  const q = r => P.querySelector(`[data-r="${r}"]`);
  const edit = fn => { const l = shpPanelLayer(); if (!l) return; if (!shpEdit) { checkpoint(); shpEdit = true; } const s = shpClean(l.shape); fn(s, l); l.shape = s; shpPanelSync(); draw(); };
  const done = () => { if (shpEdit) { shpEdit = false; scheduleSave(); renderLayers(); } };
  const chips = (r, key, list) => { const el = q(r); for (const [lab, val] of list) { const b = document.createElement('button'); b.textContent = lab; b.dataset.v = val; b.onclick = () => { edit(s => { s[key] = val; }); done(); }; el.append(b); } };
  chips('cV', 'v', [['Oval', -1.3], ['Round', -1], ['Soft', -0.5], ['Rounded', -0.25], ['Sharp', 0], ['Star', 0.38], ['Sparkle', 0.6]]);
  chips('cH', 'hole', [['None', 0], ['Thick', 0.35], ['Medium', 0.6], ['Thin', 0.8]]);
  chips('cO', 'notch', [['None', 0], ['Small', 0.2], ['Medium', 0.4], ['Deep', 0.6]]);
  for (const [lab, tx, ty] of [['None'], ['↙', -0.45, 1.5], ['↓', 0, 1.55], ['↘', 0.45, 1.5], ['←', -1.55, 0.3], ['→', 1.55, 0.3]]) {
    const b = document.createElement('button'); b.textContent = lab; b.title = lab === 'None' ? 'No tail' : 'A tail this way';
    b.onclick = () => { edit(s => { s.tail = tx === undefined ? null : [tx, ty]; }); done(); }; q('cT').append(b);
  }
  for (const r of ['v', 'hole', 'notch']) {
    q(r).addEventListener('input', e => edit(s => { let v = +e.target.value; if (r === 'v') { const sn = TGLiveShape.snap(v, TGLiveShape.STOPS.v, 0.03); if (sn.hit) v = sn.v; } else if (v < 0.04) v = 0; s[r] = v; }));
    q(r).addEventListener('change', done);
  }
  q('nM').onclick = () => { edit(s => { s.n = Math.max(3, s.n - 1); }); done(); };
  q('nP').onclick = () => { edit(s => { s.n = Math.min(12, s.n + 1); }); done(); };
  q('color').addEventListener('input', e => { const l = shpPanelLayer(); if (!l) return; if (!shpEdit) { checkpoint(); shpEdit = true; } l.color = e.target.value; draw(); });
  q('color').addEventListener('change', done);
  P.addEventListener('pointerenter', () => { shpOverPanel = true; });
  P.addEventListener('pointerleave', () => { shpOverPanel = false; if (!shpPanel.pinned && !shpKeys.ctrl && !shpKeys.alt) shpPanelClose(); });
}
const shpPanelLayer = () => { const l = shpPanel.id && layerById(shpPanel.id); return l && l.kind === 'shape' ? l : null; };
function shpPanelOpen(focus, pinned) {
  const l = shpTarget();
  if (!l) return;
  if (!shpPanelEl) shpPanelBuild();
  Object.assign(shpPanel, { open: true, pinned, focus, id: l.id });
  shpPanelEl.classList.add('show');
  const r = cv.getBoundingClientRect(), [x1] = scr([l.x + l.w, 0]), [, y0] = scr([0, l.y]);       // beside the shape, kept on screen
  let x = r.left + x1 + 24, y = r.top + y0;
  if (x + 214 > innerWidth) x = Math.max(4, r.left + scr([l.x, 0])[0] - 230);
  shpPanelEl.style.left = Math.max(4, Math.min(innerWidth - 214, x)) + 'px';
  shpPanelEl.style.top = Math.max(4, Math.min(innerHeight - 330, y)) + 'px';
  shpPanelSync();
}
function shpPanelClose() { if (!shpPanelEl) return; shpPanel.open = false; shpPanel.pinned = false; shpPanelEl.classList.remove('show'); if (shpEdit) { shpEdit = false; scheduleSave(); renderLayers(); } }
function shpPanelSync() {
  if (!shpPanelEl || !shpPanel.open) return;
  const l = shpPanelLayer();
  if (!l) return shpPanelClose();
  const P = shpPanelEl, q = r => P.querySelector(`[data-r="${r}"]`), s = shpClean(l.shape);
  q('name').textContent = shpName(l);
  q('pin').textContent = shpPanel.pinned ? 'Esc closes' : 'let go to close';
  q('v').value = s.v; q('hole').value = s.hole; q('notch').value = s.notch; q('n').textContent = s.n; q('color').value = l.color || SHP_COLOR;
  q('vName').textContent = TGLiveShape.V_NAMES[String(s.v)] || '';
  q('hName').textContent = s.hole ? (s.hole <= 0.4 ? 'thick' : s.hole >= 0.75 ? 'thin' : 'medium') : '';
  q('oName').textContent = s.notch ? Math.round(s.notch * 100) + '%' : '';
  q('tName').textContent = s.tail ? 'on' : '';
  for (const [r, key] of [['cV', 'v'], ['cH', 'hole'], ['cO', 'notch']]) for (const b of q(r).children) b.classList.toggle('on', Math.abs(+b.dataset.v - s[key]) < 1e-6);
  q('cT').children[0].classList.toggle('on', !s.tail);
  for (const k of P.querySelectorAll('kbd[data-k]')) k.classList.toggle('on', k.dataset.k === 'Alt' ? shpKeys.alt : shpKeys.ctrl);
  const f = shpPanel.focus;
  for (const row of P.querySelectorAll('.row[data-c]')) { row.classList.toggle('hot', f === row.dataset.c); row.classList.toggle('dim', !!f && f !== row.dataset.c); }
}

/* ----- the keys: held Ctrl / Alt near the selected shape show their job, and after a moment the panel on its row ----- */
function shpSetKeys(e) { shpKeys.ctrl = !!(e.ctrlKey || e.metaKey); shpKeys.alt = !!e.altKey; shpKeys.shift = !!e.shiftKey; }
function shpKeyEvent(e) {
  const was = shpKeys.ctrl || shpKeys.alt;
  shpSetKeys(e);
  const held = shpKeys.ctrl || shpKeys.alt, l = shpTarget();
  if (e.type === 'keydown' && e.key === 'Escape' && shpPanel.open) { shpPanelClose(); return; }
  if (!l) { if (!held && shpPanel.open && !shpPanel.pinned && !shpOverPanel) shpPanelClose(); return; }
  const near = shpNear(l);
  if (held && near && (e.key === 'Alt' || e.key === 'Control')) e.preventDefault();      // (Alt alone would wake the browser's menu)
  if (held) {
    const combo = shpCombo(shpKeys.ctrl, shpKeys.alt);
    if (shpPanel.open) shpPanel.focus = combo;
    else if (near && !drag && e.type === 'keydown' && !e.repeat) { clearTimeout(shpKeyT); shpKeyT = setTimeout(() => { if ((shpKeys.ctrl || shpKeys.alt) && !drag && shpNear(l)) shpPanelOpen(shpCombo(shpKeys.ctrl, shpKeys.alt), false); }, 350); }
  } else {
    clearTimeout(shpKeyT);
    if (shpPanel.open && !shpPanel.pinned && !shpOverPanel) shpPanelClose();
    else if (shpPanel.pinned) shpPanel.focus = null;
  }
  shpPanelSync();
  if (held !== was || near) drawSoon();
}
window.addEventListener('keydown', shpKeyEvent, true);
window.addEventListener('keyup', shpKeyEvent, true);
window.addEventListener('blur', () => { shpKeys.ctrl = shpKeys.alt = shpKeys.shift = false; if (!shpPanel.pinned) shpPanelClose(); });
document.addEventListener('pointerdown', e => {       // a click away from a kept panel closes it
  if (!shpPanel.pinned || !shpPanelEl || shpPanelEl.contains(e.target)) return;
  if (e.target === cv) { const l = shpTarget(); if (l && shpOnDot(gpos(e))) return; }
  shpPanelClose();
}, true);
