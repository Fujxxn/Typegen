/* Typegen app: working inside a 3D frame (app-frame3d.js holds the layer and its drawing). Move / Rotate / Scale with
   Blender's behaviour: Shift slows the pointer, Ctrl snaps (grid, 5°, 0.1), X Y Z lock to an axis (twice: local),
   Shift X Y Z to a plane, typed numbers with Tab for the next axis; the N sidebar (item, material, scene, view, objects);
   H / Alt H / Shift H, the 3D cursor (Shift right-click, Shift C), Z / Shift Z shading, Ctrl C / Ctrl V, Shade smooth.
   Shares one scope with the other app files (classic scripts, loaded in order by index.html). */

/* ---------------- Move, Rotate, Scale ---------------- */
const F3D_AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const F3D_GRID_LEVELS = [1e-6, 1e-3, 1e-2, 1e-1, 1, 10, 100, 1000];
const v3add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], v3sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const v3mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], v3dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const v3cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const v3unit = a => { const l = Math.hypot(a[0], a[1], a[2]); return l > 0 ? v3mul(a, 1 / l) : [0, 0, 0]; };

function f3dGridStep(cam) {
  if (!cam.ortho || !cam.axis) return 1;
  const dist = 60 * TGCam3D.pxSize(cam, cam.dist);
  let i = 0;
  while (i < F3D_GRID_LEVELS.length - 1 && F3D_GRID_LEVELS[i + 1] < dist) i++;
  return F3D_GRID_LEVELS[i];
}
function f3dViewDir(cam, p) {
  if (cam.ortho) return TGGL3D.qApply(TGCam3D.math.qInv(cam.rot), [0, 0, -1]);
  const e = v3add(cam.target, v3mul(TGGL3D.qApply(TGCam3D.math.qInv(cam.rot), [0, 0, 1]), cam.dist));
  return v3unit(v3sub(p, e));
}
// what Move / Rotate / Scale works on: the selected objects, or what a plugin hands over instead (Edit Mode: one
// stand-in { id, pos, rot, scale } per selected vertex, in world space; its modalSync(m) writes them back)
function f3dModalSel() { return f3dPlug('modalItems') || f3dSelObjs(); }
const f3dMedian = os => os.length ? [0, 1, 2].map(k => os.reduce((s, o) => s + o.pos[k], 0) / os.length) : null;
function f3dModalStart(kind) {
  if (!F3D || F3D.modal) return;
  const os = f3dModalSel();
  if (!os.length) return f3dHint();
  const centre = f3dPlug('pivot', os) || f3dMedian(os), at = TGCam3D.toScreen(F3D.cam, centre);      // (a plugin may pick the pivot point)
  F3D.modal = {
    kind, items: os, localRot: f3dPlug('localRot') || null, start: F3D.last.slice(), raw: F3D.last.slice(), accum: [0, 0], angle: 0, prevUp: [F3D.last[0], -F3D.last[1]],
    centre, centreXY: at ? at.slice(0, 2) : [F3D.cam.w / 2, F3D.cam.h / 2], depth: at ? at[2] : F3D.cam.dist,
    orig: new Map(os.map(o => [o.id, { pos: o.pos.slice(), rot: o.rot.slice(), scale: o.scale.slice() }])),
    con: f3dPlug('moveCon', kind), indiv: !!f3dPlug('indiv'), precision: false, snap: false, num: ['', '', ''], numAt: 0, grid: TGGL3D.gridStep(F3D.cam),
  };
  F3D.el.style.cursor = kind === 'move' ? 'move' : 'crosshair';
  f3dModalUpdate();
}
function f3dModalMouse(xy, e) {
  const m = F3D.modal;
  if (!m) return;
  if (e) { m.precision = !!e.shiftKey; m.snap = !!(e.ctrlKey || e.metaKey); }
  const d = [xy[0] - m.raw[0], xy[1] - m.raw[1]];
  m.raw = xy.slice();
  if (m.kind === 'rotate') {
    const c = [m.centreXY[0], -m.centreXY[1]], cur = [xy[0], -xy[1]], a = [m.prevUp[0] - c[0], m.prevUp[1] - c[1]], b = [cur[0] - c[0], cur[1] - c[1]];
    const la = Math.hypot(...a), lb = Math.hypot(...b);
    if (la > 0 && lb > 0) {
      let dphi = Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (la * lb))));
      if (a[0] * b[1] - a[1] * b[0] > 0) dphi = -dphi;
      m.angle += dphi * (m.precision ? 1 / 30 : 1);
      m.prevUp = cur;
    }
  } else {
    const k = m.precision ? 0.1 : 1;
    m.accum = [m.accum[0] + d[0] * k, m.accum[1] + d[1] * k];
  }
  F3D.last = xy;
  f3dModalUpdate();
}
function f3dConAxes(m) {
  if (!m.con) return null;
  const a = f3dLayer().scene.objects.find(o => o.id === F3D.active) || f3dSelObjs()[0];
  const R = m.con.local ? m.localRot || (a ? m.orig.get(a.id)?.rot || a.rot : [0, 0, 0, 1]) : [0, 0, 0, 1];
  return { x: TGGL3D.qApply(R, F3D_AXES.x), y: TGGL3D.qApply(R, F3D_AXES.y), z: TGGL3D.qApply(R, F3D_AXES.z) };
}
function f3dTyped(m) {
  const vals = m.num.map(s => { const v = parseFloat(s); return s !== '' && Number.isFinite(v) ? v : null; });
  return vals.some(v => v != null) ? vals : null;
}
// the point of the axis line (through c, along a) nearest to the view ray through world point v
function f3dNearestOnAxis(cam, c, a, v) {
  const n = f3dViewDir(cam, v), w0 = v3sub(c, v), A = v3dot(a, a), B = v3dot(a, n), C = v3dot(n, n), D = v3dot(a, w0), E = v3dot(n, w0), den = A * C - B * B;
  if (Math.abs(den) < 1e-12) return null;
  return (B * E - C * D) / den;
}
function f3dModalUpdate() {
  const m = F3D.modal, l = f3dLayer(), cam = F3D.cam, Q = TGCam3D.math;
  if (!m || !l) return;
  const list = m.items || l.scene.objects;
  for (const o of list) { const or = m.orig.get(o.id); if (or) { o.pos = or.pos.slice(); o.rot = or.rot.slice(); o.scale = or.scale.slice(); } }
  const each = fn => { for (const o of list) { const or = m.orig.get(o.id); if (or) fn(o, or); } };
  const axes = f3dConAxes(m), typed = f3dTyped(m), con = m.con;
  const conAxis = con && !con.plane ? axes[con.axis] : null, planeN = con && con.plane ? axes[con.axis] : null;
  const planeAxes = con && con.plane ? ['x', 'y', 'z'].filter(k => k !== con.axis).map(k => axes[k]) : null;
  if (m.kind === 'move') {
    let d;
    if (typed) {
      const t = typed.map(v => v || 0);
      d = conAxis ? v3mul(conAxis, t[0]) : planeAxes ? v3add(v3mul(planeAxes[0], t[0]), v3mul(planeAxes[1], t[1])) : t;
    } else {
      const free = TGCam3D.screenToWorldDelta(cam, m.accum[0], m.accum[1], m.depth);
      if (conAxis) {
        const ang = Math.acos(Math.min(1, Math.abs(v3dot(v3unit(conAxis), f3dViewDir(cam, m.centre)))));
        if (ang < 5 * Math.PI / 180) {
          const up = TGGL3D.qApply(Q.qInv(cam.rot), [0, 1, 0]);
          let f = v3dot(free, up) * 2; f = f < 0 ? -f * f : f * f;
          d = v3mul(v3unit(conAxis), -f);
        } else {
          const s = f3dNearestOnAxis(cam, m.centre, conAxis, v3add(m.centre, free));
          d = v3mul(conAxis, s == null ? 0 : s);
        }
      } else if (planeN) {
        const n = f3dViewDir(cam, v3add(m.centre, free)), dn = v3dot(n, planeN);
        d = Math.abs(dn) > 1e-9 ? v3sub(free, v3mul(n, v3dot(free, planeN) / dn)) : free;
      } else d = free;
      if (m.snap) {
        const inc = m.grid * (m.precision ? 0.1 : 1), r = v => inc * Math.round(v / inc);
        if (con && con.local) {
          if (conAxis) d = v3mul(conAxis, r(v3dot(d, conAxis)));
          else d = v3add(v3mul(planeAxes[0], r(v3dot(d, planeAxes[0]))), v3mul(planeAxes[1], r(v3dot(d, planeAxes[1]))));
        } else {
          const to = v3add(m.centre, d), keep = con ? (con.plane ? [0, 1, 2].filter(k => k !== 'xyz'.indexOf(con.axis)) : ['xyz'.indexOf(con.axis)]) : [0, 1, 2];
          d = [0, 1, 2].map(k => keep.includes(k) ? r(to[k]) - m.centre[k] : 0);
        }
      }
    }
    m.value = d;
    each((o, or) => { o.pos = v3add(or.pos, d); });
  } else if (m.kind === 'rotate') {
    const back = TGGL3D.qApply(Q.qInv(cam.rot), [0, 0, 1]);
    const axis = conAxis || planeN || v3mul(back, -1);
    let ang;
    if (typed) ang = (typed[0] || 0) * Math.PI / 180;
    else {
      ang = m.angle;
      if ((conAxis || planeN) && v3dot(axis, v3mul(f3dViewDir(cam, m.centre), -1)) > 0) ang = -ang;
      if (m.snap) { const inc = (m.precision ? 1 : 5) * Math.PI / 180; ang = inc * Math.round(ang / inc); }
    }
    m.value = ang * 180 / Math.PI;
    const q = Q.qAxis(axis, ang);
    each((o, or) => {
      o.rot = Q.qUnit(Q.qMul(q, or.rot));
      const pc = m.indiv ? or.pos : m.centre;      // (Individual Origins: each turns about its own)
      o.pos = v3add(Q.qApply(q, v3sub(or.pos, pc)), pc);
    });
  } else {
    let f;
    if (typed) f = typed.map((v, i) => v == null ? (typed.some(x => x != null) && i > 0 && !conAxis && !planeAxes ? typed[0] ?? 1 : 1) : v);
    else {
      const p = [m.start[0] + m.accum[0], m.start[1] + m.accum[1]];
      const r0 = Math.hypot(m.start[0] - m.centreXY[0], m.start[1] - m.centreXY[1]) || 1, r1 = Math.hypot(p[0] - m.centreXY[0], p[1] - m.centreXY[1]);
      let s = r1 / r0;
      if (m.snap) { const inc = m.precision ? 0.01 : 0.1; s = inc * Math.round(s / inc); }
      f = [s, s, s];
    }
    if (typed && !conAxis && !planeAxes && m.num[1] === '' && m.num[2] === '') f = [f[0], f[0], f[0]];
    m.value = f;
    each((o, or) => {
      const pc = m.indiv ? or.pos : m.centre;
      if (!con) { o.scale = or.scale.map((v, i) => v * f[i]); o.pos = v3add(pc, v3sub(or.pos, pc).map((v, i) => v * f[i])); return; }
      const dirs = conAxis ? [conAxis] : planeAxes, ks = conAxis ? [f[0]] : [f[0], f[1]], lr = or.rot;
      let off = v3sub(or.pos, pc);
      const sc = or.scale.slice();
      dirs.forEach((w, j) => {
        const loc = [0, 1, 2].reduce((best, k) => Math.abs(v3dot(TGGL3D.qApply(lr, F3D_AXES['xyz'[k]]), w)) > Math.abs(v3dot(TGGL3D.qApply(lr, F3D_AXES['xyz'[best]]), w)) ? k : best, 0);
        sc[loc] *= ks[j];
        off = v3add(off, v3mul(w, v3dot(off, w) * (ks[j] - 1)));
      });
      o.scale = sc; o.pos = v3add(pc, off);
    });
  }
  f3dPlug('modalSync', m);
  f3dTag(); draw();
}
function f3dModalLines() {
  const m = F3D && F3D.modal;
  if (!m || !m.con) return null;
  const axes = f3dConAxes(m), keys = m.con.plane ? ['x', 'y', 'z'].filter(k => k !== m.con.axis) : [m.con.axis];
  return keys.map(k => ({ at: m.centre, dir: axes[k], axis: k }));
}
function f3dModalText(m) {
  const name = { move: 'Move', rotate: 'Rotate', scale: 'Scale' }[m.kind];
  const con = m.con ? ` along ${m.con.local ? 'local' : 'global'} ${m.con.plane ? (m.con.axis === 'x' ? 'YZ' : m.con.axis === 'y' ? 'XZ' : 'XY') : m.con.axis.toUpperCase()}` : '';
  const fmt = v => (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4);
  let val;
  if (m.num.some(s => s !== '')) val = m.num.map((s, i) => (i === m.numAt ? `[${s}|]` : s || '0')).slice(0, m.kind === 'rotate' ? 1 : 3).join(' ');
  else if (m.kind === 'move') { const v = m.value || [0, 0, 0]; val = `D: ${fmt(v[0])}  ${fmt(v[1])}  ${fmt(v[2])} (${fmt(Math.hypot(...v))})`; }
  else if (m.kind === 'rotate') val = `${(m.value || 0).toFixed(2)}°`;
  else { const v = m.value || [1, 1, 1]; val = `Scale X: ${fmt(v[0])}  Y: ${fmt(v[1])}  Z: ${fmt(v[2])}`; }
  return `${name}${con} · ${val}${m.snap ? ' · snap' : ''}${m.precision ? ' · fine' : ''}`;
}
function f3dModalKey(e) {
  const m = F3D.modal, k = e.key, low = k.toLowerCase();
  if (k === 'Control' || k === 'Shift') { if (k === 'Control') m.snap = true; else m.precision = true; f3dModalUpdate(); return true; }
  if (k === 'Escape') { f3dModalEnd(false); return true; }
  if (k === 'Enter' || k === ' ') { f3dModalEnd(true); return true; }
  if (/^[xyz]$/.test(low) && !e.ctrlKey) {
    const plane = e.shiftKey, c = m.con;
    if (!c || c.axis !== low || c.plane !== plane) m.con = { axis: low, plane, local: false };
    else if (!c.local) c.local = true;
    else m.con = null;
    f3dModalUpdate(); return true;
  }
  const n = m.kind === 'rotate' ? 1 : m.con && !m.con.plane ? 1 : m.con ? 2 : 3;
  if (k === 'Tab') { e.preventDefault(); m.numAt = (m.numAt + 1) % n; f3dModalUpdate(); return true; }
  if (/^[0-9.]$/.test(k)) { m.num[m.numAt] += k; f3dModalUpdate(); return true; }
  if (k === '-') { const s = m.num[m.numAt]; m.num[m.numAt] = s.startsWith('-') ? s.slice(1) : '-' + s; f3dModalUpdate(); return true; }
  if (k === 'Backspace') { if (m.num[m.numAt]) m.num[m.numAt] = m.num[m.numAt].slice(0, -1); else if (m.numAt) m.numAt--; f3dModalUpdate(); return true; }
  if (/^[grs]$/.test(low) && !e.ctrlKey) {
    const kind = { g: 'move', r: 'rotate', s: 'scale' }[low];
    if (kind !== m.kind) { const start = m.start.slice(), at = F3D.last.slice(); f3dModalEnd(false); F3D.last = at; f3dModalStart(kind); if (F3D.modal) F3D.modal.start = at; }
    return true;
  }
  return true;
}
function f3dModalKeyUp(e) {
  const m = F3D && F3D.modal;
  if (!m) return;
  if (e.key === 'Control') { m.snap = false; f3dModalUpdate(); }
  if (e.key === 'Shift') { m.precision = false; f3dModalUpdate(); }
}
function f3dModalEnd(keep) {
  const m = F3D && F3D.modal, l = f3dLayer();
  if (!m) return;
  F3D.modal = null;
  F3D.el.style.cursor = 'default';
  if (!l) return;
  if (f3dPlug('modalEnd', m, keep)) { f3dChanged(keep); f3dSideSync(); return; }      // (a plugin's own stand-ins)
  const now = new Map(l.scene.objects.filter(o => m.orig.has(o.id)).map(o => [o.id, { pos: o.pos, rot: o.rot, scale: o.scale }]));
  for (const o of l.scene.objects) { const or = m.orig.get(o.id); if (or) Object.assign(o, { pos: or.pos.slice(), rot: or.rot.slice(), scale: or.scale.slice() }); }
  if (keep) {
    checkpoint();
    const L = f3dLayer();
    for (const o of L.scene.objects) { const n = now.get(o.id); if (n) Object.assign(o, n); }
  }
  f3dChanged(keep);
  f3dSideSync();
}

/* ---------------- what the frame draws while you work in it ---------------- */
function f3dEditOpts() {
  if (!F3D) return {};
  return { shading: F3D.shading || 'solid', lines: [...(f3dModalLines() || []), ...f3dCameraLines()], cursor: f3dCursor(), ...Object.assign({}, ...f3dPlugAll('editOpts')) };
}
function f3dEditKey() {
  if (!F3D) return '';
  const m = F3D.modal, lines = f3dModalLines();
  const l = f3dLayer();
  return [F3D.shading || 'solid', l && l.scene.inCam ? 'c' : JSON.stringify(l && l.scene.camera), f3dCursor().join(','), lines ? JSON.stringify(lines.map(x => [x.axis, x.dir.map(v => v.toFixed(4))])) : '', m ? m.centre.join(',') : '', ...f3dPlugAll('editKey')].join('|');
}
const f3dCursor = () => { const l = f3dLayer(); return (l && l.scene.cursor) || [0, 0, 0]; };

/* ---------------- more keys and pointer ---------------- */
let f3dClip = null;
function f3dKeyMore(e) {
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, l = f3dLayer();
  if (!l) return false;
  if (e.code === 'Numpad0' && ctrl && e.altKey) { f3dCameraFromView(); return true; }
  if (ctrl && k === 'c' && !e.shiftKey) { const os = f3dSelObjs(); if (!os.length) return f3dHint(), true; f3dClip = JSON.stringify(os); toast(`Copied ${os.length} object${os.length === 1 ? '' : 's'}`); return true; }
  if (ctrl && k === 'v' && !e.shiftKey) { f3dPaste(); return true; }
  if (ctrl) return false;
  if (e.code === 'Numpad0' && !ctrl && !e.altKey) { f3dCameraView(); return true; }
  if (k === 'n' && !e.shiftKey && !e.altKey) { f3dSideToggle(); return true; }
  if (k === 'h' && e.altKey) { f3dReveal(); return true; }
  if (k === 'h' && e.shiftKey) { f3dHide(false); return true; }
  if (k === 'h') { f3dHide(true); return true; }
  if (k === 'c' && e.shiftKey) { f3dCursorSet([0, 0, 0], false); F3D.nav.frame(TGGL3D.bounds(l.scene.objects.filter(o => !o.hidden))); return true; }
  if (k === 'z' && e.shiftKey) { F3D.shading = F3D.shading === 'wire' ? 'solid' : 'wire'; f3dChanged(false); return true; }
  if (k === 'z' && !e.altKey) { f3dShadingMenu(); return true; }
  return false;
}
function f3dPointerMore(type, e, xy) {
  if (type === 'down' && e.button === 2 && e.shiftKey && !F3D.modal) {
    const l = f3dLayer(), ray = TGCam3D.rayAt(F3D.cam, xy[0], xy[1]), hit = TGGL3D.pickHit(l.scene, ray);
    let at;
    if (hit) at = hit.at;
    else {
      const c = f3dCursor(), n = TGGL3D.qApply(TGCam3D.math.qInv(F3D.cam.rot), [0, 0, 1]), dn = v3dot(ray.dir, n);
      at = Math.abs(dn) > 1e-9 ? v3add(ray.from, v3mul(ray.dir, v3dot(v3sub(c, ray.from), n) / dn)) : c;
    }
    f3dCursorSet(at, false);
    F3D.noMenu = true;
    return true;
  }
  return false;
}
function f3dCursorSet(at, undoable) {
  const l = f3dLayer();
  if (!l) return;
  if (undoable) checkpoint();
  f3dLayer().scene.cursor = at.map(v => +(+v).toFixed(6));
  f3dChanged(false); scheduleSave();
}
function f3dHide(selected) {
  const l = f3dLayer(), os = l.scene.objects.filter(o => !o.hidden && (selected ? F3D.sel.has(o.id) : !F3D.sel.has(o.id)));
  if (!os.length) return f3dHint(selected ? undefined : 'Nothing to hide');
  checkpoint();
  const ids = new Set(os.map(o => o.id));
  for (const o of f3dLayer().scene.objects) if (ids.has(o.id)) o.hidden = true;
  if (selected) { F3D.sel.clear(); F3D.active = null; }
  f3dChanged(); f3dSideSync();
}
function f3dReveal() {
  const l = f3dLayer(), os = l.scene.objects.filter(o => o.hidden);
  if (!os.length) return;
  checkpoint();
  for (const o of f3dLayer().scene.objects) if (o.hidden) { delete o.hidden; F3D.sel.add(o.id); }
  f3dChanged(); f3dSideSync();
}
function f3dPaste() {
  if (!f3dClip) return f3dHint('Nothing copied: Ctrl C copies the selected objects');
  checkpoint();
  const L = f3dLayer(), names = new Set(L.scene.objects.map(o => o.name));
  const copies = JSON.parse(f3dClip).map(o => {
    let name = o.name, n = 1;
    while (names.has(name)) name = o.name.replace(/\.\d{3}$/, '') + '.' + String(n++).padStart(3, '0');
    names.add(name);
    return { ...o, id: f3dId(), name, hidden: undefined };
  });
  L.scene.objects.push(...f3dClean({ objects: copies }).objects);
  F3D.sel = new Set(L.scene.objects.slice(-copies.length).map(o => o.id)); F3D.active = L.scene.objects[L.scene.objects.length - 1].id;
  f3dChanged(); f3dSideSync();
}
function f3dShadingMenu() {
  const r = F3D.el.getBoundingClientRect();
  openPop([
    { label: 'Wireframe', kbd: 'Shift Z', checked: F3D.shading === 'wire', run: () => { F3D.shading = 'wire'; f3dChanged(false); } },
    { label: 'Solid', checked: F3D.shading !== 'wire', run: () => { F3D.shading = 'solid'; f3dChanged(false); } },
  ], r.left + F3D.last[0], r.top + F3D.last[1]);
}
function f3dSetSmooth(on) {
  if (!f3dSelObjs().length) return f3dHint();
  checkpoint();
  for (const o of f3dLayer().scene.objects) if (F3D.sel.has(o.id)) { if (on) o.smooth = true; else delete o.smooth; }
  f3dChanged(); f3dSideSync();
}
function f3dMenuMore() {
  const has = f3dSelObjs().length > 0;
  return [
    { label: 'Shade Smooth', disabled: !has, run: () => f3dSetSmooth(true) },
    { label: 'Shade Flat', disabled: !has, run: () => f3dSetSmooth(false) },
    'sep',
    { label: 'Copy', kbd: 'Ctrl C', disabled: !has, run: () => f3dKeyMore({ key: 'c', ctrlKey: true }) },
    { label: 'Paste', kbd: 'Ctrl V', disabled: !f3dClip, run: f3dPaste },
    { label: 'Hide', kbd: 'H', disabled: !has, run: () => f3dHide(true) },
    { label: 'Show hidden', kbd: 'Alt H', run: f3dReveal },
    'sep',
    { label: 'Properties', kbd: 'N', checked: !!(layout.props && layout.props.open), run: f3dSideToggle },
  ];
}

/* ---------------- the sidebar (N) ---------------- */
// N: the frame's settings live in Properties (app-frame3d-props.js); these names stay for the callers
function f3dSideToggle() { if (F3D) f3dPropsToggle(); }
const f3dDeg = r => r * 180 / Math.PI, f3dRad = d => d * Math.PI / 180;
function f3dEuler(q) {
  const [x, y, z, w] = q;
  const sy = 2 * (w * y - z * x);
  return [Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)), Math.asin(Math.max(-1, Math.min(1, sy))), Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))];
}
function f3dQuatXYZ(e) {
  const Q = TGCam3D.math;
  return Q.qUnit(Q.qMul(Q.qAxis([0, 0, 1], e[2]), Q.qMul(Q.qAxis([0, 1, 0], e[1]), Q.qAxis([1, 0, 0], e[0]))));
}
function f3dSideSync() { if (typeof f3dPropsSoon === 'function') f3dPropsSoon(); }

/* ---------------- from a layer, import, export ---------------- */
function f3dAddMore(x, y) {
  const layers = font.design.layers.filter(l => (l.kind === 'ink' && (l.strokes.length || l.paths.length)) || (l.kind === 'text' && String(l.text).trim()));
  return [
    { label: 'From layer', more: true, disabled: !layers.length, run: () => openPop(layers.slice().reverse().map(l => ({ label: l.name, run: () => f3dFromLayer(l.id) })), x, y) },
    ...f3dPlugAll('add', x, y),
    ...f3dPlugAll('add', x, y),
    { label: 'Import model (.obj, .glb, .fbx)…', run: f3dImportPick },
  ];
}
function f3dFromLayer(id) {
  const src = layerById(id);
  if (!src || !F3D) return;
  const t = f3dTraceLayer(src);
  if (!t) return toast(`“${src.name}” has nothing to turn into 3D`);
  const s = { rings: t.rings, extrude: 0.1, bevelDepth: 0.02, bevelResolution: 2, offset: 0, layer: src.id, key: f3dLayerKey(src), k: t.k };
  checkpoint();
  const L = f3dLayer(), o = { id: f3dId(), type: 'mesh', name: src.name, pos: f3dCursor().slice(), rot: TGCam3D.math.qAxis([1, 0, 0], Math.PI / 2), scale: [1, 1, 1], color: src.kind === 'ink' && src.color ? src.color : (src.color || F3D_COLOR), smooth: true, src: s, mesh: f3dExtrudeMesh(s) };
  L.scene.objects.push(o);
  F3D.sel = new Set([o.id]); F3D.active = o.id;
  f3dChanged(); f3dSideSync();
}
function f3dImportPick() {
  const input = document.createElement('input');
  input.type = 'file'; input.multiple = true; input.accept = '.obj,.mtl,.glb,.gltf,.fbx,image/*';
  input.onchange = () => f3dImportFiles([...input.files]);
  input.click();
}
// models (.obj + .mtl, .glb, .gltf, .fbx) with the picture files picked beside them: a model's pictures come from
// the model itself (embedded) or from a picked file of the same name; parts with a picture get o.image (media store)
async function f3dImportFiles(files) {
  if (!F3D || !files.length) return;
  const mtl = files.find(f => /\.mtl$/i.test(f.name)), mtlText = mtl ? await mtl.text() : undefined, objs = [], notes = [];
  const picked = new Map(files.filter(f => mediaKindOf(f) === 'image').map(f => [f.name.toLowerCase(), f]));
  const pics = new Map(), missing = new Set();          // (one stored picture per file name)
  const withTextures = async (r, from) => {
    for (const o of r.objects) {
      const t = o.tex != null && r.textures && r.textures[o.tex];
      delete o.tex;
      if (!t || !o.mesh || !o.mesh.uv) { objs.push(o); continue; }
      const key = from + '|' + t.name.toLowerCase();
      if (!pics.has(key)) {
        const file = t.bytes ? new File([t.bytes], t.name || 'texture.png', { type: t.mime || 'image/png' }) : picked.get(String(t.name).toLowerCase());
        pics.set(key, file ? await f3dStorePicture(file) : null);
        if (!file || !pics.get(key)) missing.add(t.name);
      }
      const p = pics.get(key);
      if (p) o.image = { id: p.id, name: String(t.name || '').slice(0, 60) };
      objs.push(o);
    }
  };
  try {
    for (const f of files) {
      if (/\.obj$/i.test(f.name)) objs.push(...TGModelIO.parseOBJ(await f.text(), mtlText, { name: f.name.replace(/\.obj$/i, '') }).objects);
      else if (/\.glb$/i.test(f.name)) await withTextures(TGModelIO.parseGLB(await f.arrayBuffer()), f.name);
      else if (/\.gltf$/i.test(f.name)) await withTextures(TGModelIO.parseGLTF(await f.text()), f.name);
      else if (/\.fbx$/i.test(f.name)) { const r = await TGFbx.parse(await f.arrayBuffer(), { name: f.name.replace(/\.fbx$/i, '') }); notes.push(...r.notes); await withTextures(r, f.name); }
    }
  } catch (err) { return toast('Could not read the model: ' + (err && err.message || err)); }
  if (!objs.length) return toast('No meshes found in that file');
  if (!F3D) return;
  checkpoint();
  const L = f3dLayer(), added = f3dClean({ objects: objs.map(o => ({ ...o, type: 'mesh', id: f3dId() })) }).objects;
  if (!added.length) return toast('The model is too big or broken (up to 300,000 points per mesh)');
  L.scene.objects.push(...added);
  F3D.sel = new Set(added.map(o => o.id)); F3D.active = added[added.length - 1].id;
  f3dChanged(); f3dSideSync();
  F3D.nav.frame(TGGL3D.bounds(added));
  const miss = [...missing], list = miss.slice(0, 3).join(', ') + (miss.length > 3 ? ', …' : '');
  toast(`Imported ${added.length} object${added.length === 1 ? '' : 's'}` + (notes.length ? '; ' + notes.join('; ') : '') +
    (miss.length ? `; picture${miss.length === 1 ? '' : 's'} not found: ${list} (pick ${miss.length === 1 ? 'it' : 'them'} with the model)` : ''));
  return true;
}
// model files dropped on the window (asked by the drop handler in app-media.js): inside a 3D frame or in 3D mode they
// are added to that scene; anywhere else they get a new 3D frame where they landed, holding only the model
const f3dIsModel = f => /\.(obj|glb|gltf|fbx)$/i.test(f.name);
async function f3dDropModels(files, at) {
  if (F3D) return f3dImportFiles(files);
  if (!TGGL3D.available()) return toast('3D needs WebGL 2, which this browser has turned off');
  if (!designing()) { setMode('design'); at = null; }
  newFrame3d(null, at);
  if (!F3D) return;
  const L = f3dLayer(), start = L.scene.objects.map(o => o.id);
  if (!await f3dImportFiles(files) || !F3D || f3dLayer() !== L) return;
  L.scene.objects = L.scene.objects.filter(o => !start.includes(o.id));      // (Blender's start cube makes way for the model)
  f3dChanged();
}
async function f3dExportGLB() {
  const l = f3dLayer();
  if (!l) return;
  const objs = l.scene.objects.filter(o => !o.hidden);
  if (!objs.length) return toast('Nothing to export');
  const bytes = new Map();                                  // (each picture once: the media store's file)
  for (const o of objs) {
    const id = o.image && o.image.id;
    if (!id || bytes.has(id)) continue;
    let blob = MEDIA.get(id) && MEDIA.get(id).blob;
    if (!blob) { const rec = await mediaGet(id).catch(() => null); blob = rec && rec.blob; }
    bytes.set(id, blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || 'image/png', name: o.image.name || '' } : null);
  }
  const textureOf = o => (o.image && bytes.get(o.image.id)) || null;
  const buf = TGModelIO.writeGLB(objs, o => TGGL3D.geometry(o), { generator: 'Typegen', sceneName: l.name, textureOf });
  download(buf, (l.name || '3D frame').replace(/[^\w .-]+/g, '_') + '.glb', 'model/gltf-binary');
}

/* ---------------- the camera shot ---------------- */
function f3dCleanShot(sc) {
  const out = { inCam: sc.inCam !== false, camLock: sc.camLock !== false };
  const v = sc.view;
  if (v && typeof v === 'object' && Array.isArray(v.target) && v.target.length === 3 && v.target.every(Number.isFinite) && Array.isArray(v.rot) && v.rot.length === 4 && v.rot.every(Number.isFinite) && +v.dist > 0) {
    const l = Math.hypot(...v.rot) || 1;
    out.view = { target: v.target.map(Number), rot: v.rot.map(x => x / l), dist: +v.dist, ortho: !!v.ortho, lens: +v.lens > 1 ? +v.lens : 50, ...(TGCam3D.AXIS_VIEWS[v.axis] ? { axis: v.axis } : {}) };
  }
  return out;
}
const f3dSameShot = (a, b) => !!a && !!b && a.dist === b.dist && !!a.ortho === !!b.ortho && a.lens === b.lens && a.target.every((v, i) => v === b.target[i]) && a.rot.every((v, i) => v === b.rot[i]);
const f3dState = cam => ({ target: cam.target.slice(), rot: cam.rot.slice(), dist: cam.dist, ortho: cam.ortho, lens: cam.lens, ...(cam.axis ? { axis: cam.axis } : {}) });
function f3dViewState(l) {
  if (F3D && F3D.id === l.id && F3D.cam) return f3dState(F3D.cam);
  return l.scene.inCam ? l.scene.camera : (l.scene.view || l.scene.camera);
}
function f3dViewMoved(l, s, cam) {
  const sc = l.scene;
  if (F3D && F3D.camMoving) { if (!cam.anim) F3D.camMoving = false; if (!sc.inCam) sc.view = s; return; }
  if (sc.inCam && f3dSameShot(s, sc.camera)) return;
  if (sc.inCam) { if (sc.camLock) sc.camera = s; else { sc.inCam = false; sc.view = s; } }
  else sc.view = s;
}
function f3dAnimTo(state) {
  const cam = F3D.cam;
  cam.ortho = !!state.ortho; cam.lens = state.lens || 50;
  F3D.camMoving = true;
  const started = TGCam3D.moveTo(cam, { target: state.target, rot: state.rot, dist: state.dist, axis: state.axis || null });
  TGCam3D.update(cam);
  if (!started) { f3dCamChanged(cam); F3D.camMoving = false; return; }
  const tick = () => { if (!F3D || F3D.cam !== cam) return; const more = TGCam3D.step(cam); f3dCamChanged(cam); if (more) requestAnimationFrame(tick); else F3D.camMoving = false; };
  requestAnimationFrame(tick);
}
function f3dCameraView() {
  const l = f3dLayer();
  if (!l) return;
  const sc = l.scene;
  if (sc.inCam) { sc.inCam = false; f3dAnimTo(F3D.lastView || sc.view || sc.camera); }
  else { F3D.lastView = f3dState(F3D.cam); sc.view = F3D.lastView; sc.inCam = true; f3dAnimTo(sc.camera); }
  f3dChanged(false); scheduleSave();
}
function f3dCameraFromView() {
  const l = f3dLayer();
  if (!l) return;
  checkpoint();
  const sc = f3dLayer().scene;
  sc.camera = f3dState(F3D.cam); sc.inCam = true;
  f3dChanged();
  toast('Camera set from the view');
}
function f3dCameraLines() {
  const l = f3dLayer();
  if (!l || l.scene.inCam || !F3D.cam) return [];
  // the shot has the frame's shape, whatever the viewport's (the 3D mode: scene.shot, else the view's); drawn light on the dark view
  const sh = l.id === M3D_ID ? (l.scene.shot || { w: F3D.el.clientWidth || 1, h: F3D.el.clientHeight || 1 }) : l;
  const c = TGCam3D.create({ ...l.scene.camera, w: sh.w, h: sh.h }), k = 1.2, col = [0.78, 0.8, 0.84, 0.9];
  const ray = (x, y) => TGCam3D.rayAt(c, x, y), corners = [[0, 0], [c.w, 0], [c.w, c.h], [0, c.h]].map(([x, y]) => { const r = ray(x, y); return r.from.map((v, i) => v + r.dir[i] * k); });
  const eye = c.ortho ? null : ray(c.w / 2, c.h / 2).from, out = [];
  for (let i = 0; i < 4; i++) { out.push({ a: corners[i], b: corners[(i + 1) % 4], color: col }); if (eye) out.push({ a: eye, b: corners[i], color: col }); }
  const up = TGGL3D.qApply([-c.rot[0], -c.rot[1], -c.rot[2], c.rot[3]], [0, 1, 0]), w = Math.hypot(...corners[1].map((v, i) => v - corners[0][i]));
  const m0 = corners[0].map((v, i) => (v + corners[1][i]) / 2), tip = m0.map((v, i) => v + up[i] * w * 0.25);
  const l0 = corners[0].map((v, i) => v + (corners[1][i] - v) * 0.3), l1 = corners[0].map((v, i) => v + (corners[1][i] - v) * 0.7);
  out.push({ a: l0, b: tip, color: col }, { a: tip, b: l1, color: col }, { a: l1, b: l0, color: col });
  return out;
}
