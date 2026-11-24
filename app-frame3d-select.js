/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): box select and the pivot point, as Blender's. Drag from
   empty space (or B, then drag anywhere) to box-select: Shift adds, Ctrl takes away; a click on empty space deselects all.
   The . key picks the pivot point (Median Point, Bounding Box Center, 3D Cursor, Individual Origins, Active Element),
   saved per frame as scene.pivot. Shares one scope with the other app files (classic scripts, loaded in order). */

const F3D_PIVOTS = [['median', 'Median Point'], ['bounds', 'Bounding Box Center'], ['cursor', '3D Cursor'], ['individual', 'Individual Origins'], ['active', 'Active Element']];
let f3dBox = null, f3dBoxArmed = false;

function f3dBoxRect() {
  if (!f3dBox.div) {
    f3dBox.div = Object.assign(document.createElement('div'), { className: 'f3d-box' });
    Object.assign(f3dBox.div.style, { position: 'absolute', border: '1px dashed #fff', background: 'rgba(255,255,255,0.06)', pointerEvents: 'none', zIndex: 2 });
    F3D.el.appendChild(f3dBox.div);
  }
  const [x0, y0] = f3dBox.at, [x1, y1] = f3dBox.to;
  Object.assign(f3dBox.div.style, { left: Math.min(x0, x1) + 'px', top: Math.min(y0, y1) + 'px', width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px' });
}
function f3dInBox(o, r) {
  const g = TGGL3D.geometry(o), P = g.pos, M = TGGL3D.modelMatrix(o), step = Math.max(1, Math.floor(P.length / 3 / 3000)) * 3;
  const inside = p => { const s = TGCam3D.toScreen(F3D.cam, p); return s && s[0] >= r[0] && s[0] <= r[2] && s[1] >= r[1] && s[1] <= r[3]; };
  if (inside(o.pos)) return true;
  for (let i = 0; i < P.length; i += step) {
    const w = [0, 1, 2].map(k => M[k] * P[i] + M[4 + k] * P[i + 1] + M[8 + k] * P[i + 2] + M[12 + k]);
    if (inside(w)) return true;
  }
  const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, hit = TGGL3D.pick({ objects: [o] }, TGCam3D.rayAt(F3D.cam, cx, cy));
  return !!hit;
}
function f3dBoxEnd(e) {
  const b = f3dBox;
  f3dBox = null;
  if (b.div) b.div.remove();
  const l = f3dLayer();
  if (!l) return;
  const r = [Math.min(b.at[0], b.to[0]), Math.min(b.at[1], b.to[1]), Math.max(b.at[0], b.to[0]), Math.max(b.at[1], b.to[1])];
  if (r[2] - r[0] < 3 && r[3] - r[1] < 3) {
    if (b.mode === 'set') { F3D.sel.clear(); F3D.active = null; }
    return f3dChanged(false);
  }
  const hits = l.scene.objects.filter(o => !o.hidden && f3dInBox(o, r)).map(o => o.id);
  if (b.mode === 'set') F3D.sel = new Set(hits);
  else if (b.mode === 'add') for (const id of hits) F3D.sel.add(id);
  else for (const id of hits) F3D.sel.delete(id);
  if (!F3D.sel.has(F3D.active)) F3D.active = b.mode !== 'sub' && hits.length ? hits[hits.length - 1] : null;
  f3dChanged(false);
}

/* ---------------- the pivot point ---------------- */
const f3dPivotOf = l => (l && F3D_PIVOTS.some(p => p[0] === l.scene.pivot) ? l.scene.pivot : 'median');
function f3dPivotMenu() {
  const r = F3D.el.getBoundingClientRect(), l = f3dLayer(), now = f3dPivotOf(l);
  openPop(F3D_PIVOTS.map(([k, label]) => ({ label, checked: now === k, run: () => { const L = f3dLayer(); if (!L) return; if (k === 'median') delete L.scene.pivot; else L.scene.pivot = k; scheduleSave(); f3dChanged(false); } })), r.left + F3D.last[0], r.top + F3D.last[1]);
}
function f3dPivotCentre(os) {
  const l = f3dLayer(), p = f3dPivotOf(l);
  if (p === 'cursor') return f3dCursor().slice();
  if (p === 'active') { const a = os.find(o => o.id === F3D.active); if (a) return a.pos.slice(); }
  if (p === 'bounds') {
    const mn = [0, 1, 2].map(k => Math.min(...os.map(o => o.pos[k]))), mx = [0, 1, 2].map(k => Math.max(...os.map(o => o.pos[k])));
    return mn.map((v, k) => (v + mx[k]) / 2);
  }
  return null;
}

F3D_PLUGINS.push({
  clean(raw, out) { if (F3D_PIVOTS.some(p => p[0] === raw.pivot && p[0] !== 'median')) out.pivot = raw.pivot; },
  pivot(os) { return f3dPivotCentre(os); },
  indiv() { return f3dPivotOf(f3dLayer()) === 'individual'; },
  leave() { if (f3dBox && f3dBox.div) f3dBox.div.remove(); f3dBox = null; f3dBoxArmed = false; },
  key(e) {
    if (F3D.modal || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.code === 'Period' && !e.shiftKey) { f3dPivotMenu(); return true; }
    if (e.key.toLowerCase() === 'b' && !e.shiftKey) { f3dBoxArmed = true; F3D.el.style.cursor = 'crosshair'; f3dHint('Box select: drag (Shift adds, Ctrl takes away)'); return true; }
    return false;
  },
  pointer(type, e, xy) {
    if (F3D.modal) return false;
    if (f3dBox) {
      if (type === 'move') { f3dBox.to = xy; f3dBoxRect(); return true; }
      if (type === 'up' && e.button === 0) { f3dBoxEnd(e); return true; }
      return true;
    }
    if (type !== 'down' || e.button !== 0 || e.altKey) return false;
    const l = f3dLayer();
    if (!f3dBoxArmed && TGGL3D.pick(l.scene, TGCam3D.rayAt(F3D.cam, xy[0], xy[1]))) return false;
    f3dBoxArmed = false; F3D.el.style.cursor = 'default';
    f3dBox = { at: xy.slice(), to: xy.slice(), mode: e.ctrlKey ? 'sub' : e.shiftKey ? 'add' : 'set' };
    try { F3D.el.setPointerCapture(e.pointerId); } catch (err) { }
    return true;
  },
  menu() { return [{ label: 'Pivot point', kbd: '.', more: true, run: f3dPivotMenu }, { label: 'Box select', kbd: 'B', run: () => { f3dBoxArmed = true; F3D.el.style.cursor = 'crosshair'; } }]; },
  editKey() { return f3dPivotOf(f3dLayer()); },
});
