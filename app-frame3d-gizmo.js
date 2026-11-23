/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): Blender's transform gizmos. Move: an arrow per axis, a
   square per plane, the centre circle moves in the view; Rotate: a ring per axis and a view ring; Scale: a handle per
   axis and an outer ring for all three. Press one and drag: the same Move / Rotate / Scale as G / R / S, locked as the
   handle says (Ctrl snaps, Shift is fine); letting go confirms, Esc or a right-click cancels. Right-click > Gizmo picks
   which ones show (saved per frame as scene.gizmo: move, rotate, scale, all, none). Shares one scope with the other app
   files (classic scripts, loaded in order by index.html). */

const F3D_GZ_COL = { x: '#ff3352', y: '#8bdc00', z: '#2890ff', view: '#ffffff' }, F3D_GZ_LEN = 70, F3D_GZ_HIT = 7;
let f3dGzHover = null, f3dGzCv = null;

const f3dGzMode = () => { const l = f3dLayer(); const m = l && l.scene.gizmo; return ['move', 'rotate', 'scale', 'all', 'none'].includes(m) ? m : 'move'; };
const f3dGzShows = k => { const m = f3dGzMode(); return m === 'all' || m === k; };
function f3dGzCanvas() {
  if (f3dGzCv && f3dGzCv.isConnected && f3dGzCv.parentNode === F3D.el) return f3dGzCv;
  f3dGzCv = document.createElement('canvas');
  f3dGzCv.className = 'f3d-gizmo';
  Object.assign(f3dGzCv.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 });
  const side = F3D.el.querySelector('.f3d-side');
  F3D.el.insertBefore(f3dGzCv, side || null);
  return f3dGzCv;
}
// the handles on screen: { kind, axis, plane, ... } with what is needed to draw and hit them
function f3dGzParts() {
  const os = f3dSelObjs();
  if (!os.length || f3dGzMode() === 'none') return [];
  const cam = F3D.cam, c = (typeof f3dPivotCentre === 'function' && f3dPivotCentre(os)) || f3dCentre(), s0 = TGCam3D.toScreen(cam, c);
  if (!s0) return [];
  const o = [s0[0], s0[1]], depth = s0[2], k = TGCam3D.pxSize(cam, depth), out = [];
  const dir2 = a => { const p = TGCam3D.toScreen(cam, c.map((v, i) => v + a[i] * k * F3D_GZ_LEN)); return p ? [p[0] - o[0], p[1] - o[1]] : [0, 0]; };
  const axes = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  if (f3dGzShows('move')) {
    for (const a of ['x', 'y', 'z']) {
      const d = dir2(axes[a]), l = Math.hypot(...d);
      if (l > 8) out.push({ kind: 'move', axis: a, type: 'arrow', a: [o[0] + d[0] * 0.25, o[1] + d[1] * 0.25], b: [o[0] + d[0], o[1] + d[1]] });
    }
    for (const [a, p, q] of [['z', 'x', 'y'], ['x', 'y', 'z'], ['y', 'x', 'z']]) {
      const dp = dir2(axes[p]), dq = dir2(axes[q]), m = [o[0] + (dp[0] + dq[0]) * 0.32, o[1] + (dp[1] + dq[1]) * 0.32];
      out.push({ kind: 'move', axis: a, plane: true, type: 'square', at: m, col: a });
    }
    out.push({ kind: 'move', type: 'circle', at: o, r: 9, col: 'view' });
  }
  if (f3dGzShows('rotate')) {
    for (const a of ['x', 'y', 'z']) {
      const u = a === 'x' ? axes.y : axes.x, v = a === 'z' ? axes.y : axes.z, pts = [];
      for (let i = 0; i <= 48; i++) { const t = i / 48 * Math.PI * 2, w = c.map((x, j) => x + (u[j] * Math.cos(t) + v[j] * Math.sin(t)) * k * F3D_GZ_LEN * 0.82); const p = TGCam3D.toScreen(cam, w); if (p) pts.push([p[0], p[1]]); }
      out.push({ kind: 'rotate', axis: a, type: 'ring', pts });
    }
    out.push({ kind: 'rotate', type: 'circle', at: o, r: F3D_GZ_LEN * 1.02, col: 'view', ring: true });
  }
  if (f3dGzShows('scale')) {
    const f = f3dGzMode() === 'all' ? 0.55 : 1;
    for (const a of ['x', 'y', 'z']) {
      const d = dir2(axes[a]), l = Math.hypot(...d);
      if (l > 8) out.push({ kind: 'scale', axis: a, type: 'box', a: [o[0] + d[0] * 0.2 * f, o[1] + d[1] * 0.2 * f], b: [o[0] + d[0] * f, o[1] + d[1] * f] });
    }
    out.push({ kind: 'scale', type: 'circle', at: o, r: F3D_GZ_LEN * (f3dGzMode() === 'all' ? 1.18 : 1.05), col: 'view', ring: true });
  }
  return out;
}
const f3dSegDist = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l2 = d[0] * d[0] + d[1] * d[1] || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)); return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t); };
function f3dGzHit(xy) {
  let best = null, bestD = F3D_GZ_HIT;
  for (const p of f3dGzParts()) {
    let d;
    if (p.type === 'arrow' || p.type === 'box') d = Math.min(f3dSegDist(xy, p.a, p.b), Math.hypot(xy[0] - p.b[0], xy[1] - p.b[1]) - 3);
    else if (p.type === 'square') d = Math.max(Math.abs(xy[0] - p.at[0]), Math.abs(xy[1] - p.at[1])) - 6;
    else if (p.type === 'circle') d = p.ring ? Math.abs(Math.hypot(xy[0] - p.at[0], xy[1] - p.at[1]) - p.r) : Math.hypot(xy[0] - p.at[0], xy[1] - p.at[1]) - p.r;
    else { d = Infinity; for (let i = 1; i < p.pts.length; i++) d = Math.min(d, f3dSegDist(xy, p.pts[i - 1], p.pts[i])); }
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}
function f3dGzDraw() {
  if (!F3D) return;
  const cv = f3dGzCanvas(), cam = F3D.cam, dpr = window.devicePixelRatio || 1, w = Math.max(1, Math.round(cam.w * dpr)), h = Math.max(1, Math.round(cam.h * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
  if (F3D.modal) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const hot = p => f3dGzHover && f3dGzHover.kind === p.kind && f3dGzHover.axis === p.axis && !!f3dGzHover.plane === !!p.plane && f3dGzHover.type === p.type;
  for (const p of f3dGzParts()) {
    const col = F3D_GZ_COL[p.col || p.axis] || '#fff', on = hot(p);
    g.save();
    g.strokeStyle = g.fillStyle = col; g.globalAlpha = on ? 1 : 0.85; g.lineWidth = on ? 3.5 : 2;
    if (p.type === 'arrow' || p.type === 'box') {
      g.beginPath(); g.moveTo(...p.a); g.lineTo(...p.b); g.stroke();
      const d = [p.b[0] - p.a[0], p.b[1] - p.a[1]], l = Math.hypot(...d) || 1, u = [d[0] / l, d[1] / l], n = [-u[1], u[0]];
      if (p.type === 'arrow') { g.beginPath(); g.moveTo(p.b[0] + u[0] * 12, p.b[1] + u[1] * 12); g.lineTo(p.b[0] + n[0] * 5, p.b[1] + n[1] * 5); g.lineTo(p.b[0] - n[0] * 5, p.b[1] - n[1] * 5); g.closePath(); g.fill(); }
      else g.fillRect(p.b[0] - 5, p.b[1] - 5, 10, 10);
    } else if (p.type === 'square') { g.globalAlpha = on ? 0.9 : 0.5; g.fillRect(p.at[0] - 6, p.at[1] - 6, 12, 12); }
    else if (p.type === 'circle') { g.lineWidth = on ? 2.5 : 1.5; g.beginPath(); g.arc(p.at[0], p.at[1], p.r, 0, Math.PI * 2); g.stroke(); }
    else { g.beginPath(); p.pts.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke(); }
    g.restore();
  }
}
function f3dGzStart(p, e) {
  f3dModalStart(p.kind);
  const m = F3D.modal;
  if (!m) return;
  m.gizmo = true;
  if (p.axis) m.con = { axis: p.axis, plane: !!p.plane, local: false };
  try { F3D.el.setPointerCapture(e.pointerId); } catch (err) { }
  f3dModalUpdate();
}
function f3dGzUp(e) {
  if (e.button === 0 && F3D && F3D.modal && F3D.modal.gizmo) { e.stopPropagation(); f3dModalEnd(true); f3dGzDraw(); }
}
function f3dGzMenu(x, y) {
  const r = F3D.el.getBoundingClientRect(), now = f3dGzMode();
  openPop(['move', 'rotate', 'scale', 'all', 'none'].map(k => ({ label: k === 'all' ? 'All' : k === 'none' ? 'None' : k[0].toUpperCase() + k.slice(1), checked: now === k, run: () => { const L = f3dLayer(); if (!L) return; if (k === 'move') delete L.scene.gizmo; else L.scene.gizmo = k; scheduleSave(); f3dGzDraw(); } })), x ?? r.left + F3D.last[0], y ?? r.top + F3D.last[1]);
}

F3D_PLUGINS.unshift({
  clean(raw, out) { if (['rotate', 'scale', 'all', 'none'].includes(raw.gizmo)) out.gizmo = raw.gizmo; },
  enter() { F3D.el.addEventListener('pointerup', f3dGzUp, true); f3dGzHover = null; },
  leave(f) { if (f && f.el) f.el.removeEventListener('pointerup', f3dGzUp, true); if (f3dGzCv) f3dGzCv.remove(); f3dGzCv = null; f3dGzHover = null; },
  tag() { f3dGzDraw(); },
  pointer(type, e, xy) {
    if (F3D.modal) return false;
    if (type === 'move' && !(e.buttons & 1)) {
      const h = f3dGzHit(xy), was = f3dGzHover;
      f3dGzHover = h;
      if ((h && h.type + h.axis + !!h.plane + h.kind) !== (was && was.type + was.axis + !!was.plane + was.kind)) { F3D.el.style.cursor = h ? 'pointer' : 'default'; f3dGzDraw(); }
      return false;
    }
    if (type === 'down' && e.button === 0 && !e.altKey && !e.shiftKey && !e.ctrlKey) {
      const h = f3dGzHit(xy);
      if (h) { f3dGzStart(h, e); return true; }
    }
    return false;
  },
  menu() { return [{ label: 'Gizmo', more: true, run: () => f3dGzMenu() }]; },
});
