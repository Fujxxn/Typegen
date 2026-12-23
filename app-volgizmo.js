/* Typegen app: Blender's rotate and move for 3D layers in design mode. A layer whose Effects stack has a Volume (app-volume.js)
   is a solid seen in 3D: with the Move tool its rotate gizmo shows round it, three rings in Blender's axis colours (X red,
   Y green, Z blue) drawn in the solid's own turn, with its axes; drag a ring to turn it about that axis (X: Tilt, Y: Turn,
   Z: Spin of its Volume). Keys, as Blender's, only while such a layer is in hand (otherwise R and G keep their tools):
   R rotate (about Z until X / Y / Z picks an axis), G move a text or picture layer (X / Y lock it); the pointer drives it,
   a typed number sets it (degrees, or px along the axis), Ctrl snaps (5 degrees, 10 px), Shift is fine; Enter or a click
   keeps it as one undo step, Esc or right-click puts it back. Shares one scope with the other app files (classic scripts,
   loaded in order by index.html; see app.js). */

/* ---------------- the 3D layer in hand ---------------- */
const VG_COLORS = ['#ff3352', '#8bdc00', '#2890ff'], VG_PARAM = ['tilt', 'turn', 'spin'], VG_NAMES = ['X', 'Y', 'Z'];
const VG_R = 58;                         // the rings' radius (screen px)
let VG = null;                           // the modal in progress: { mode: 'rotate' | 'move', axis, l, s, start, at, acc, typed, drag }
let vgHover = -1, vgPtr = null;           // the ring under the pointer; the pointer (canvas px)
// a 3D layer's settings: a Volume's, or a 3D Model's (app-depthmod.js: the same turn)
const vgClean = s => (s.type === 'depth3d' ? LMOD.depth3d.clean(s.v) : TGVolume.clean(s.v));
// the selected layer with a Volume (or a 3D Model) switched on (the last one in its stack), with the Move tool in design mode
function vgTarget() {
  if (!designing() || tool !== 'move' || (typeof F3D !== 'undefined' && F3D)) return null;
  const l = currentLayer();
  if (!l || !l.visible || l.locked || !TGGL3D.available()) return null;      // (no WebGL: no solid to turn)
  const st = l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : [];
  for (let i = st.length - 1; i >= 0; i--) if (st[i] && (st[i].type === 'volume' || st[i].type === 'depth3d') && st[i].on !== false) return { l, s: st[i] };
  return null;
}
// the gizmo's centre (canvas px): the middle of the layer and all its Array copies
function vgCentre(l) {
  const b = typeof lmodBox === 'function' ? lmodBox(l) : layerBox(l);
  return b ? [view.x + (b[0] + b[2]) / 2 * view.z, view.y + (b[1] + b[3]) / 2 * view.z] : null;
}
// ring a's points on screen: [x, y, depth] (64 steps), turned as the Volume is
function vgRing(v, c, a) {
  const R = TGVolume.orient(v), u = [[0, 1, 0], [0, 0, 1], [1, 0, 0]][a], w = [[0, 0, 1], [1, 0, 0], [0, 1, 0]][a], out = [];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64 * Math.PI * 2, p = R(u[0] * Math.cos(t) + w[0] * Math.sin(t), u[1] * Math.cos(t) + w[1] * Math.sin(t), u[2] * Math.cos(t) + w[2] * Math.sin(t));
    out.push([c[0] + p[0] * VG_R, c[1] - p[1] * VG_R, p[2]]);
  }
  return out;
}
// which ring is under canvas point q (-1: none); the near halves first
function vgRingAt(v, c, q) {
  let best = -1, bd = 7;
  for (let a = 0; a < 3; a++) {
    const r = vgRing(v, c, a);
    for (let i = 0; i < r.length - 1; i++) {
      const [x0, y0, z0] = r[i], [x1, y1] = r[i + 1], dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((q[0] - x0) * dx + (q[1] - y0) * dy) / L2)), d = Math.hypot(q[0] - x0 - t * dx, q[1] - y0 - t * dy) + (z0 < -0.05 ? 2 : 0);
      if (d < bd) { bd = d; best = a; }
    }
  }
  return best;
}
const vgCanvasPt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const vgWrap = d => ((d + 180) % 360 + 360) % 360 - 180;

/* ---------------- drawing (drawPickOverlay, app-pick.js, calls this) ---------------- */
function vgDraw() {
  const t = VG ? { l: VG.l, s: VG.s } : vgTarget();
  if (!t) return;
  const c = vgCentre(t.l);
  if (!c) return;
  const v = vgClean(t.s), R = TGVolume.orient(v);
  ctx.save(); ctx.lineCap = 'round';
  // the locked axis of a modal: a line through the centre in its colour (Blender's)
  if (VG && VG.axis >= 0) {
    const e = [0, 0, 0]; e[VG.axis] = 1;
    const p = VG.mode === 'move' ? [VG.axis === 0 ? 1 : 0, VG.axis === 1 ? -1 : 0, 0] : R(...e), n = Math.hypot(p[0], p[1]);
    if (n > 1e-3) { const k = Math.max(cw, chh) * 2 / n; ctx.strokeStyle = VG_COLORS[VG.axis]; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(c[0] - p[0] * k, c[1] + p[1] * k); ctx.lineTo(c[0] + p[0] * k, c[1] - p[1] * k); ctx.stroke(); }
  }
  if (!VG || VG.mode === 'rotate') {
    for (const a of [0, 1, 2]) {
      const r = vgRing(v, c, a), on = (VG ? VG.axis : vgHover) === a;
      ctx.strokeStyle = VG_COLORS[a]; ctx.lineWidth = on ? 3 : 2;
      for (let i = 0; i < r.length - 1; i++) {
        ctx.globalAlpha = (r[i][2] + r[i + 1][2]) / 2 < -0.05 ? 0.3 : 1;
        ctx.beginPath(); ctx.moveTo(r[i][0], r[i][1]); ctx.lineTo(r[i + 1][0], r[i + 1][1]); ctx.stroke();
      }
    }
    // its axes, short, with their letters (the solid's own X, Y, Z)
    ctx.globalAlpha = 1; ctx.font = '600 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const a of [0, 1, 2]) {
      const e = [0, 0, 0]; e[a] = 1; const p = R(...e), x = c[0] + p[0] * VG_R * 0.42, y = c[1] - p[1] * VG_R * 0.42;
      ctx.strokeStyle = VG_COLORS[a]; ctx.lineWidth = 1.5; ctx.globalAlpha = p[2] < -0.05 ? 0.4 : 1;
      ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = VG_COLORS[a]; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(VG_NAMES[a], x, y + 0.5);
    }
  }
  if (VG) {      // what the modal is doing, under the gizmo
    const txt = VG.mode === 'rotate' ? `Rotate ${VG_NAMES[VG.axis]}  ${Math.round(v[VG_PARAM[VG.axis]])}°` : `Move ${VG.axis < 0 ? '' : VG_NAMES[VG.axis] + '  '}${Math.round((VG.show || [0, 0])[0] * Z100)}, ${Math.round((VG.show || [0, 0])[1] * Z100)} px`;
    const tip = txt + (VG.typed ? `  [${VG.typed}]` : '') + '   X Y Z axis · type a number · Enter / Esc';
    ctx.globalAlpha = 1; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const w = ctx.measureText(tip).width + 14, y = c[1] + VG_R + 14;
    ctx.fillStyle = 'rgba(20,20,24,.82)'; ctx.fillRect(c[0] - w / 2, y, w, 20);
    ctx.fillStyle = '#fff'; ctx.fillText(tip, c[0], y + 4);
  }
  ctx.restore();
}

/* ---------------- the modals: rotate (ring drag or R) and move (G) ---------------- */
function vgStart(mode, t, axis, q, drag) {
  t.s.v = vgClean(t.s);      // (before the step: only a turn is a change)
  checkpoint();
  const c = vgCentre(t.l);
  VG = { mode, axis, l: t.l, s: t.s, drag, typed: '', c, start: { ...t.s.v }, x: t.l.x, y: t.l.y, dx: 0, dy: 0, from: q.slice(),
    ang: Math.atan2(q[1] - c[1], q[0] - c[0]), acc: 0 };
  draw();
}
// the turn of the axis on screen: a positive Blender turn about an axis toward the viewer goes anticlockwise
function vgSign(v, a) { const e = [0, 0, 0]; e[a] = 1; return TGVolume.orient(v)(...e)[2] >= 0 ? -1 : 1; }
function vgApply(q, e) {
  if (!VG) return;
  const v = VG.s.v;
  if (VG.mode === 'rotate') {
    const P = VG_PARAM[VG.axis];
    if (q) { const a = Math.atan2(q[1] - VG.c[1], q[0] - VG.c[0]); let d = a - VG.ang; d = Math.atan2(Math.sin(d), Math.cos(d)); VG.ang = a; VG.acc += d * 180 / Math.PI * (e && e.shiftKey ? 0.1 : 1); }
    for (const k of VG_PARAM) v[k] = VG.start[k];
    let deg = VG.typed && Number.isFinite(parseFloat(VG.typed)) ? parseFloat(VG.typed) : VG.acc * vgSign(VG.start, VG.axis);
    if (e && e.ctrlKey && !VG.typed) deg = Math.round(deg / 5) * 5;
    v[P] = vgWrap(VG.start[P] + deg);
  } else {
    if (q) { const k = e && e.shiftKey ? 0.1 : 1; VG.dx = (q[0] - VG.from[0]) / view.z * k; VG.dy = (q[1] - VG.from[1]) / view.z * k; }
    let dx = VG.axis === 1 ? 0 : VG.dx, dy = VG.axis === 0 ? 0 : VG.dy;
    if (VG.typed && Number.isFinite(parseFloat(VG.typed))) { const n = parseFloat(VG.typed) / Z100; dx = VG.axis === 1 ? 0 : n; dy = VG.axis === 1 ? n : 0; }
    else if (e && e.ctrlKey) { dx = Math.round(dx * Z100 / 10) * 10 / Z100; dy = Math.round(dy * Z100 / 10) * 10 / Z100; }
    VG.show = [dx, dy];
    VG.l.x = VG.x + dx; VG.l.y = VG.y + dy;
  }
  // (as a value being dragged: one paint a screen frame however many pointer events arrive, the solid worked out on fewer
  // pixels while it turns and at full size when the hand stops, app-fx.js)
  fxLive.on = true; fxLiveSettle(1500);
  fxRev++; drawSoon();
}
function vgEnd(keep) {
  if (!VG) return;
  const g = VG;
  VG = null;
  if (!keep) {
    Object.assign(g.s.v, g.start);
    if (g.mode === 'move') { g.l.x = g.x; g.l.y = g.y; }
    stepBack();      // (the undo step taken at the start goes again)
  } else stepIdle();      // (nothing turned or moved: no step)
  fxLiveEnd();      // (the full-size solid now)
  fxRev++;
  if (typeof stkChanged === 'function') stkChanged(); else draw();
  scheduleSave();
  if (typeof stkOpen !== 'undefined' && stkOpen && stkOpen.s === g.s) stkFill();
}

/* ---------------- pointer and keys ---------------- */
cv.addEventListener('pointerdown', e => {
  if (VG) {      // a click ends a key modal: left keeps, right puts back
    e.preventDefault(); e.stopPropagation();
    if (!VG.drag) { vgEnd(e.button === 0); vgRight = e.button === 2 ? performance.now() : 0; }
    return;
  }
  if (e.button !== 0) return;
  const t = vgTarget(), q = vgCanvasPt(e), c = t && vgCentre(t.l);
  if (!c) return;
  const a = vgRingAt(vgClean(t.s), c, q);
  if (a < 0) return;
  e.preventDefault(); e.stopPropagation();
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* fine */ }
  vgStart('rotate', t, a, q, true);
}, true);
addEventListener('pointermove', e => {
  if (e.target !== cv && !VG) return;
  const q = vgCanvasPt(e);
  vgPtr = q;
  if (VG) { vgApply(q, e); return; }
  const t = vgTarget(), c = t && vgCentre(t.l), h = c ? vgRingAt(vgClean(t.s), c, q) : -1;
  if (h !== vgHover) { vgHover = h; draw(); }
  if (h >= 0) cv.style.cursor = 'grab';
}, true);
addEventListener('pointerup', e => { if (VG && VG.drag) { e.stopPropagation(); vgEnd(true); } }, true);
let vgRight = 0;      // (when a right-click put a turn or move back: the menu that follows it stays shut, or it took the next Esc and keys)
cv.addEventListener('contextmenu', e => { if (VG || performance.now() - vgRight < 700) { vgRight = 0; e.preventDefault(); e.stopPropagation(); vgEnd(false); } }, true);
addEventListener('keydown', e => {
  const el = document.activeElement, typing = el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  if (typing) return;
  const k = e.key.toLowerCase();
  if (VG) {
    e.preventDefault(); e.stopPropagation();
    if (k === 'escape') return vgEnd(false);
    if (k === 'enter') return vgEnd(true);
    if (k === 'x' || k === 'y' || k === 'z') {
      const a = 'xyz'.indexOf(k);
      if (VG.mode === 'move') { if (a < 2) VG.axis = VG.axis === a ? -1 : a; }
      else if (VG.axis !== a) { for (const p of VG_PARAM) VG.s.v[p] = VG.start[p]; VG.axis = a; VG.acc = 0; }
      return vgApply(null, e);
    }
    if (/^[0-9.]$/.test(k) || (k === '-' && !VG.typed)) { VG.typed += k; return vgApply(null, e); }
    if (k === 'backspace') { VG.typed = VG.typed.slice(0, -1); return vgApply(null, e); }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || (k !== 'r' && k !== 'g')) return;
  const t = vgTarget();
  if (!t || !vgPtr) return;
  if (k === 'g' && !(isBox(t.l) && Number.isFinite(+t.l.x) && Number.isFinite(+t.l.y))) return;      // (a drawing layer moves with the Move tool)
  e.preventDefault(); e.stopPropagation();
  vgStart(k === 'r' ? 'rotate' : 'move', t, k === 'r' ? 2 : -1, vgPtr, false);
}, true);
