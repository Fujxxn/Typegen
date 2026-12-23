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
function f3dModalStart(kind, joined) {      // (joined: part of the step just taken, a duplicate's)
  if (!F3D || F3D.modal) return;
  const os = f3dModalSel();
  if (!os.length) return f3dHint();
  const centre = f3dPlug('pivot', os) || f3dMedian(os), at = TGCam3D.toScreen(F3D.cam, centre);      // (a plugin may pick the pivot point)
  F3D.modal = {
    kind, joined, items: os, localRot: f3dPlug('localRot') || null, start: F3D.last.slice(), raw: F3D.last.slice(), accum: [0, 0], angle: 0, prevUp: [F3D.last[0], -F3D.last[1]],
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
    const moved = [...now].some(([id, n]) => { const or = m.orig.get(id); return JSON.stringify([n.pos, n.rot, n.scale]) !== JSON.stringify([or.pos, or.rot, or.scale]); });
    if (!m.joined && moved) checkpoint();      // (a click on an arrow that moves nothing is no undo step)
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
  const L = f3dLayer(), used = f3dNames(L), copies = JSON.parse(f3dClip).map(o => ({ ...o, id: f3dId(), name: f3dName(o.name, used), hidden: undefined }));
  F3D.from = [...F3D.sel];
  L.scene.objects.push(...f3dClean({ objects: copies }).objects);
  F3D.sel = new Set(L.scene.objects.slice(-copies.length).map(o => o.id)); F3D.active = L.scene.objects[L.scene.objects.length - 1].id;
  f3dChanged(); f3dSideSync();
}
function f3dShadingMenu() {
  const r = F3D.el.getBoundingClientRect();
  openPop([
    ...f3dShadingItems(),
  ], r.left + F3D.last[0], r.top + F3D.last[1]);
}
// Wireframe (while working inside), Solid, Material Preview (kept with the scene: the frame on the design shows it too)
function f3dLook() { const l = f3dLayer(); return F3D.shading === 'wire' ? 'wire' : l && (l.scene.look === 'material' || l.scene.look === 'rendered') ? l.scene.look : 'solid'; }
function f3dSetLook(k) {
  const l = f3dLayer();
  if (!l) return;
  F3D.shading = k === 'wire' ? 'wire' : 'solid';
  if (k !== 'wire' && (l.scene.look || 'solid') !== k) { checkpoint(); if (k === 'material' || k === 'rendered') l.scene.look = k; else delete l.scene.look; f3dChanged(); renderProps(); }
  else f3dChanged(false);
}
const f3dShadingItems = () => [
  { label: 'Wireframe', inline: 'Shading', short: 'Wire', kbd: 'Shift Z', checked: f3dLook() === 'wire', run: () => f3dSetLook('wire') },
  { label: 'Solid', inline: 'Shading', checked: f3dLook() === 'solid', run: () => f3dSetLook('solid') },
  { label: 'Material Preview', inline: 'Shading', short: 'Material', hint: 'Materials in a studio: metal mirrors it, glass is see-through, plastic shines at its edges', checked: f3dLook() === 'material', run: () => f3dSetLook('material') },
  { label: 'Rendered', inline: 'Shading', hint: 'As in Blender (EEVEE): reflections of everything, glow, soft light from the world; settles while still', checked: f3dLook() === 'rendered', run: () => f3dSetLook('rendered') },
];
function f3dSetSmooth(on) {
  if (!f3dSelObjs().length) return f3dHint();
  checkpoint();
  for (const o of f3dLayer().scene.objects) if (F3D.sel.has(o.id)) { if (on) o.smooth = true; else delete o.smooth; }
  f3dChanged(); f3dSideSync();
}
function f3dMenuMore() {
  const has = f3dSelObjs().length > 0;
  return [
    { label: 'Shade Smooth', inline: 'Shade', short: 'Smooth', disabled: !has, run: () => f3dSetSmooth(true) },
    { label: 'Shade Flat', inline: 'Shade', short: 'Flat', disabled: !has, run: () => f3dSetSmooth(false) },
    'sep',
    { label: 'Copy', inline: 'Edit', kbd: 'Ctrl C', disabled: !has, run: () => f3dKeyMore({ key: 'c', ctrlKey: true }) },
    { label: 'Paste', inline: 'Edit', kbd: 'Ctrl V', disabled: !f3dClip, run: f3dPaste },
    { label: 'Hide', inline: 'Visibility', kbd: 'H', disabled: !has, run: () => f3dHide(true) },
    { label: 'Show hidden', inline: 'Visibility', short: 'Show all', kbd: 'Alt H', run: f3dReveal },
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
  input.type = 'file'; input.multiple = true; input.accept = '.obj,.mtl,.glb,.gltf,.bin,.fbx,.zip,image/*';
  input.onchange = () => f3dImportFiles([...input.files]);
  input.click();
}
// models (.obj + .mtl, .glb, .gltf, .fbx) with the picture files picked beside them: a model's pictures come from
// the model itself (embedded) or from a picked file of the same name; parts with a picture get o.image (media store)
const F3D_MOST = 150000;                   // points a mesh is brought down to at import (a project and its undo steps carry them)
// what a loose picture file is, by its name: 'base', 'normal', 'rough', 'metal', 'emit' or null (an ambient occlusion, a height…)
function f3dPicRole(name) {
  const n = name.toLowerCase().replace(/\.[a-z]+$/, '');
  if (/(^|[_\-. ])(normal|normalgl|normaldx|nrm|nor|nmap|n)([_\-. ]|$)|normal/.test(n)) return /dx|directx/.test(n) ? null : 'normal';
  if (/metal+(ic|ness)?[_\- ]?rough|orm([_\-. ]|$)|(^|[_\-. ])orm/.test(n)) return 'orm';
  if (/rough|(^|[_\-. ])(rgh|r)([_\-. ]|$)/.test(n)) return 'rough';
  if (/metal|(^|[_\-. ])(mtl|m)([_\-. ]|$)/.test(n)) return 'metal';
  if (/emis|emit|glow/.test(n)) return 'emit';
  if (/(^|[_\-. ])ao([_\-. ]|$)|occlusion|height|displace|bump|spec|gloss|opacity|mask|cavity|curv|thick/.test(n)) return null;
  if (/base|albedo|diff|colou?r|(^|[_\-. ])(col|bc|d|c)([_\-. ]|$)/.test(n)) return 'base';
  return 'other';
}
// pictures dropped with a model that names none of them: matched to its parts by their names (a part, its material or the
// model in the file's name; one set only: for every part)
function f3dLoosePictures(objs, pics, modelName) {
  const key = s => String(s || '').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, ''), sets = new Map();
  const stem = n => key(n.replace(/\.[a-z]+$/i, '').replace(/[_\-. ](base[_\- ]?colou?r|albedo|diffuse|diff|colou?r|col|bc|normal(gl|dx)?|nrm|nor|rough(ness)?|rgh|metal(lic|ness)?|metal+(ic|ness)?[_\- ]?rough(ness)?|orm|emis(sive|sion)?|emit|glow|ao|height)([_\- ]?\d*[kK]?)$/i, ''));
  for (const f of pics) {
    let role = f3dPicRole(f.name);
    if (!role) continue;
    const s = stem(f.name), set = sets.get(s) || (sets.set(s, {}), sets.get(s));
    if (role === 'other') role = set.base ? null : 'base';
    if (role && (!set[role] || role === 'base')) set[role] = f;
  }
  const list = [...sets];
  if (!list.length) return () => null;
  const withBase = list.filter(([, s]) => s.base);
  return (o, texName) => {      // (texName: a colour picture the model names itself: only the set it belongs to fills in the rest)
    if (texName) { const s = stem(texName); return s.length > 1 && sets.get(s) || null; }
    const names = [key(o.material), key(o.name)].filter(x => x.length > 1);
    const hit = list.find(([s]) => s.length > 1 && names.some(n => n === s)) || list.find(([s]) => s.length > 2 && names.some(n => n.includes(s) || s.includes(n)));
    if (hit) return hit[1];
    const whole = list.find(([s]) => s && key(modelName).includes(s)) || (withBase.length === 1 ? withBase[0] : list.length === 1 ? list[0] : null);
    return whole ? whole[1] : null;
  };
}
// In the desktop program: the pictures, .mtl and .bin files beside a model on the disk (desktop/nearby.js), as names; one is
// read only when the model wants it. [{ name, own, get() -> File | null }]; none in a browser
async function f3dNearby(files) {
  const N = window.typegenNearby, out = [], seen = new Set();
  if (!N) return out;
  for (const f of files) {
    if (!/\.(obj|fbx|gltf|glb)$/i.test(f.name)) continue;
    const list = await N.list(f).catch(() => []);
    for (const e of list || []) {
      if (seen.has(e.path)) continue;
      seen.add(e.path);
      let got = null;
      out.push({ name: e.name, own: !!e.own, near: true, get: () => got || (got = N.read(e.path).then(b => {
        if (!b) return null;
        const ext = e.name.split('.').pop().toLowerCase();
        return new File([b], e.name, { type: { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff' }[ext] || '' });
      }).catch(() => null)) });
    }
  }
  return out;
}
async function f3dImportFiles(files) {
  if (!F3D || !files.length) return;
  files = await f3dUnpack(files);
  const near = await f3dNearby(files), nearOf = name => { const n = String(name || '').toLowerCase(); return near.find(f => f.name.toLowerCase() === n) || null; };
  let mtlText = (await Promise.all(files.filter(f => /\.mtl$/i.test(f.name)).map(f => f.text()))).join('\n') || undefined;
  if (!mtlText && near.length) {           // (an .obj's own .mtl, beside it)
    const want = [];
    for (const f of files) if (/\.obj$/i.test(f.name)) { const m = [...(await f.slice(0, 65536).text()).matchAll(/^mtllib\s+(.+?)\s*$/gm)].map(x => x[1].split(/[\\/]/).pop()); want.push(...(m.length ? m : [f.name.replace(/\.obj$/i, '.mtl')])); }
    const got = await Promise.all([...new Set(want)].map(n => nearOf(n)).filter(Boolean).map(n => n.get()));
    mtlText = (await Promise.all(got.filter(Boolean).map(f => f.text()))).join('\n') || undefined;
  }
  const objs = [], notes = [];
  const loose = files.filter(f => mediaKindOf(f) === 'image'), picked = new Map(loose.map(f => [f.name.toLowerCase(), f])), bins = new Map(files.map(f => [f.name.toLowerCase(), f]));
  const pics = new Map(), missing = new Set();          // (one stored picture per file name)
  const store = async (key, file) => { if (!pics.has(key)) { const f = file && file.near ? await file.get() : file; pics.set(key, f ? await f3dStorePicture(f) : null); } return pics.get(key); };
  // (a picture is looked for by its file name; a .tga or .psd a model names is found as the .png or .jpg beside it)
  const find = name => { const n = String(name || '').toLowerCase(), st = n.replace(/\.[a-z0-9]+$/, ''); const same = f => f.name.toLowerCase().replace(/\.[a-z0-9]+$/, '') === st && mediaKindOf({ name: f.name, type: f.type || '' }) === 'image'; return picked.get(n) || loose.find(same) || nearOf(n) || (st && near.find(same)) || null; };
  const wear = async (r, from) => {
    const own = r.objects.some(o => o.tex != null || o.maps), bare = key => String(key || '').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '');
    // (pictures beside the model may be told apart by name too, but a folder full of other pictures is not its own: only
    // those in a texture folder, those whose name carries the model's, or all when there are only a few)
    const beside = near.filter(f => /\.(png|jpe?g|webp|avif|gif|bmp|tiff?)$/i.test(f.name)), few = beside.filter(f => f.own).length <= 12, mine = beside.filter(f => !f.own || few || (bare(from).length > 2 && bare(f.name).includes(bare(from))) || r.objects.some(o => o.tex != null && r.textures && r.textures[o.tex] && bare(f.name).startsWith(bare(r.textures[o.tex].name).replace(/(basecolou?r|albedo|diffuse|colou?r)$/, '') || '\0')));
    const pool = [...loose, ...mine.filter(f => !picked.has(f.name.toLowerCase()))], guess = pool.length ? f3dLoosePictures(r.objects, pool, from) : null;
    const get = async i => {
      const t = i != null && r.textures && r.textures[i];
      if (!t) return null;
      const file = t.bytes ? new File([t.bytes], t.name || 'texture.png', { type: t.mime || 'image/png' }) : find(t.name), p = await store(from + '|' + t.name.toLowerCase() + (t.bytes ? '|' + i : ''), file);
      if (!p) missing.add(t.name);
      return p ? { id: p.id, name: String(t.name || '').slice(0, 60) } : null;
    };
    for (const o of r.objects) {
      const tex = o.tex, maps = o.maps;
      delete o.tex; delete o.maps;
      if (o.mesh && o.mesh.uv) {
        const base = await get(tex), out = {};
        if (base) o.image = base;
        for (const k of F3D_MAPS) { const m = maps && maps[k]; if (!m) continue; const p = await get(m.tex); if (p) out[k] = { ...p, ...(m.ch ? { ch: m.ch } : {}), ...(m.scale != null ? { scale: m.scale } : {}) }; else if (k === 'metal') o.metal = 0; else if (k === 'rough' && o.rough === 1) o.rough = 0.6; }
        const tn = tex != null && r.textures[tex] ? r.textures[tex].name : '', set = guess && (tn ? guess(o, tn) : own ? null : guess(o));
        if (set) {
          const one = async f => { const p = f && await store('loose|' + f.name.toLowerCase(), f); return p ? { id: p.id, name: f.name.slice(0, 60) } : null; };
          const b = await one(set.base), n = await one(set.normal), orm = await one(set.orm), rg = await one(set.rough), mt = await one(set.metal), em = await one(set.emit);
          if (b && !o.image) o.image = b;
          if (n && !out.normal) out.normal = n;
          if (orm && !out.rough) { out.rough = { ...orm, ch: 'g' }; out.metal = { ...orm, ch: 'b' }; o.rough = 1; o.metal = 1; }
          if (rg && !out.rough) { out.rough = { ...rg, ch: 'r' }; o.rough = 1; }
          if (mt && !out.metal) { out.metal = { ...mt, ch: 'r' }; o.metal = 1; }
          if (em && !out.emit) { out.emit = em; o.emissive = '#ffffff'; }
        }
        if (Object.keys(out).length) o.maps = out;
      }
      const n = o.mesh ? o.mesh.pos.length / 3 : 0;
      if (n > F3D_MOST) { o.mesh = TGModelIO.reduce(o.mesh, F3D_MOST); notes.push(`“${o.name}” brought down from ${n.toLocaleString()} to ${(o.mesh.pos.length / 3).toLocaleString()} points`); }
      objs.push(o);
    }
  };
  // (several at once: one that cannot be read is named, the others come in)
  const failed = [], why = err => (err instanceof RangeError || err instanceof SyntaxError || err instanceof TypeError || /^(FBX|GLB|meshopt)\b/.test(err && err.message) ? 'the file is damaged or incomplete' : (err && err.message) || String(err));
  for (const f of files) {
    const had = objs.length;
    try {
      const base = f.name.replace(/\.[^.]+$/, '');
      if (/\.obj$/i.test(f.name)) await wear(TGModelIO.parseOBJ(await f.text(), mtlText, { name: base }), base);
      else if (/\.glb$/i.test(f.name)) await wear(TGModelIO.parseGLB(await f.arrayBuffer()), base);
      else if (/\.gltf$/i.test(f.name)) {
        const doc = JSON.parse(await f.text()), got = new Map();      // (its .bin files: picked or dropped with it)
        for (const b of doc.buffers || []) if (b.uri && !/^data:/.test(b.uri)) { const n = decodeURIComponent(b.uri).split(/[\\/]/).pop(), nb = nearOf(n), bf = bins.get(n.toLowerCase()) || (nb && await nb.get()); if (!bf) throw new Error('its file ' + n + ' is missing: drop it with the model, or drop the whole folder'); got.set(b.uri, new Uint8Array(await bf.arrayBuffer())); }
        await wear(TGModelIO.parseGLTF(doc, uri => got.get(uri)), base);
      } else if (/\.fbx$/i.test(f.name)) { const r = await TGFbx.parse(await f.arrayBuffer(), { name: base }); notes.push(...r.notes); await wear(r, base); }
    } catch (err) { objs.length = had; failed.push([f.name, why(err)]); }
  }
  if (failed.length && !objs.length) return toast(failed.length === 1 ? 'Could not read the model: ' + failed[0][1] : 'Could not read the models: ' + failed.map(x => x.join(': ')).join('; '), 7000);
  for (const x of failed) notes.push('could not read ' + x.join(': '));
  if (!objs.length) return toast('There is no 3D model in that file');
  // (the same thing at several levels of detail, …_LOD0, _LOD1: only the finest is shown, the rest are there hidden)
  const lod = new Map();
  for (const o of objs) { const m = /^(.*)[_\-. ]lod[_\-. ]?(\d+)(.*)$/i.exec(o.name || ''); if (m) { o.lodOf = m[1] + '|' + m[3]; o.lodN = +m[2]; lod.set(o.lodOf, Math.min(lod.has(o.lodOf) ? lod.get(o.lodOf) : 99, o.lodN)); } }
  for (const o of objs) { if (o.lodOf != null && o.lodN > lod.get(o.lodOf)) o.hidden = true; delete o.lodOf; delete o.lodN; }
  if (!F3D) return;
  checkpoint();
  const L = f3dLayer(), added = f3dClean({ objects: objs.map(o => ({ ...o, type: 'mesh', id: f3dId() })) }).objects;
  if (!added.length) return toast('The model is too big or broken (up to 300,000 points per mesh)');
  for (let i = 0, used = f3dNames(L); i < added.length; i++) added[i].name = f3dName(added[i].name, used);
  F3D.from = [...F3D.sel];
  L.scene.objects.push(...added);
  const seen = added.filter(o => !o.hidden), show = seen.length ? seen : added;
  F3D.sel = new Set(show.map(o => o.id)); F3D.active = show[show.length - 1].id;
  f3dChanged(); f3dSideSync();
  F3D.nav.frame(TGGL3D.bounds(show));
  const miss = [...missing], list = miss.slice(0, 3).join(', ') + (miss.length > 3 ? ', …' : ''), dressed = added.filter(o => o.image || o.maps).length;
  toast(`Imported ${added.length} object${added.length === 1 ? '' : 's'}` + (dressed ? `, ${dressed} with pictures` : '') + (notes.length ? '; ' + notes.join('; ') : '') +
    (miss.length ? `; picture${miss.length === 1 ? '' : 's'} not found: ${list} (drop the whole folder, or the model and its pictures together)` : ''), miss.length || notes.length ? 8000 : 3500);
  return true;
}
// .zip files among the files, replaced by what is in them
async function f3dUnpack(files) {
  const out = [];
  for (const f of files) { if (!/\.zip$/i.test(f.name)) { out.push(f); continue; } try { out.push(...await f3dZip(f)); } catch (e) { toast('Could not read ' + f.name + ': ' + (e.message || e)); } }
  return out;
}
async function f3dZip(file) {
  const b = new Uint8Array(await file.arrayBuffer()), dv = new DataView(b.buffer), out = [];
  let end = b.length - 22;
  while (end >= 0 && dv.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file');
  let at = dv.getUint32(end + 16, true);
  for (let i = dv.getUint16(end + 10, true); i > 0; i--) {
    if (dv.getUint32(at, true) !== 0x02014b50) break;
    const how = dv.getUint16(at + 10, true), size = dv.getUint32(at + 20, true), nl = dv.getUint16(at + 28, true), xl = dv.getUint16(at + 30, true), cl = dv.getUint16(at + 32, true), off = dv.getUint32(at + 42, true);
    const name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + nl)).split(/[\\/]/).pop();
    at += 46 + nl + xl + cl;
    if (!name || !/\.(obj|mtl|glb|gltf|bin|fbx|png|jpe?g|webp|avif|gif|tiff?)$/i.test(name) || /^\._/.test(name)) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = b.subarray(start, start + size);
    if (how !== 0 && how !== 8) continue;
    const data = how === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    const ext = name.split('.').pop().toLowerCase();
    out.push(new File([data], name, { type: { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', tif: 'image/tiff', tiff: 'image/tiff' }[ext] || '' }));
  }
  return out;
}
// the files of a drop, folders opened (a model's folder brings its pictures with it)
async function f3dDropped(dt) {
  const items = [...(dt.items || [])].filter(i => i.kind === 'file').map(i => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)), plain = [...dt.files];
  if (!items.some(e => e && e.isDirectory)) return plain;
  const out = [];
  const walk = async (e, deep) => {
    if (!e || out.length > 2000 || deep > 6) return;
    if (e.isFile) { const f = await new Promise(r => e.file(r, () => r(null))); if (f) out.push(f); return; }
    const rd = e.createReader();
    for (;;) { const some = await new Promise(r => rd.readEntries(r, () => r([]))); if (!some.length) break; for (const x of some) await walk(x, deep + 1); }
  };
  for (const e of items) await walk(e, 0);
  return out;
}
// model files dropped on the window (asked by the drop handler in app-media.js): inside a 3D frame or in 3D mode they
// are added to that scene; anywhere else they get a new 3D frame where they landed, holding only the model
const f3dIsModel = f => /\.(obj|glb|gltf|fbx|zip)$/i.test(f.name);
async function f3dDropModels(files, at) {
  if (F3D) return f3dImportFiles(files);
  if (!TGGL3D.available()) return toast('3D ' + GL_OFF, 7000);
  if (!designing()) { setMode('design'); at = null; }
  newFrame3d(null, at);
  if (!F3D) return;
  const L = f3dLayer(), start = L.scene.objects.map(o => o.id);
  if (!await f3dImportFiles(files)) {      // (nothing came of it: the frame made for it goes again, the reason stays up)
    if (F3D && f3dLayer() === L && L.scene.objects.length === start.length) { f3dLeave(); undoNow(); }
    return;
  }
  if (!F3D || f3dLayer() !== L) return;
  L.scene.objects = L.scene.objects.filter(o => !start.includes(o.id));      // (Blender's start cube makes way for the model)
  f3dChanged();
}
async function f3dAsPng(blob) {
  const url = URL.createObjectURL(blob), im = new Image();
  try {
    im.src = url; await im.decode();
    const c = document.createElement('canvas'); c.width = im.naturalWidth || 1024; c.height = im.naturalHeight || 1024;
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(r, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
async function f3dExportGLB() {
  const l = f3dLayer();
  if (!l) return;
  const objs = l.scene.objects.filter(o => !o.hidden);
  if (!objs.length) return toast('Nothing to export');
  const bytes = new Map();                                  // (each picture once: the media store's file)
  for (const m of objs.flatMap(o => [o.image, ...(o.maps ? F3D_MAPS.map(k => o.maps[k]) : [])])) {
    const id = m && m.id;
    if (!id || bytes.has(id)) continue;
    let blob = MEDIA.get(id) && MEDIA.get(id).blob;
    if (!blob) { const rec = await mediaGet(id).catch(() => null); blob = rec && rec.blob; }
    // (a .glb holds PNG and JPEG only: a WebP or AVIF picture put in as it is made a file other programs refuse)
    if (blob && !/^image\/(png|jpeg)$/.test(blob.type)) blob = await f3dAsPng(blob).catch(() => null);
    bytes.set(id, blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || 'image/png', name: m.name || '' } : null);
  }
  const textureOf = o => (o.image && bytes.get(o.image.id)) || null;
  const buf = TGModelIO.writeGLB(objs, o => TGGL3D.geometry(o), { generator: 'Typegen', sceneName: l.name, textureOf, mapOf: (o, k) => (o.maps && o.maps[k] && bytes.get(o.maps[k].id)) || null });
  download(buf, (l.id === M3D_ID ? fileBase() + '-3d' : fileWords(l.name, '3D-frame')) + '.glb', 'model/gltf-binary');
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
