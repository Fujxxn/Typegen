/* Typegen app: 3D frames in design mode. A 3D frame is a box layer (kind 'frame3d', like a picture) holding a scene:
   { objects: [{ id, type, name, pos, rot, scale, color }], camera: { target, rot, dist, ortho, lens }, background }.
   It is drawn by gl3d.js into its box; double-click it (or Enter) to work inside: the camera of cam3d.js, Shift A to
   add, click to select, G / R / S with X / Y / Z and typed numbers, Shift D, X / Delete, A / Alt A. Esc or a click
   outside leaves. Shares one scope with the other app files (classic scripts, loaded in order by index.html). */

/* ---------------- the layer ---------------- */
const F3D_COLOR = '#cccccc';
const f3dId = () => 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const f3dCamDefault = () => { const c = TGCam3D.create(); return { target: c.target, rot: c.rot, dist: c.dist, ortho: false, lens: c.lens }; };
const f3dShape = (type, pos = [0, 0, 0]) => ({ id: f3dId(), type, name: TGGL3D.SHAPE_NAMES[type] || 'Object', pos: pos.slice(), rot: [0, 0, 0, 1], scale: [1, 1, 1], color: F3D_COLOR });
function f3dClean(sc) {
  sc = sc && typeof sc === 'object' ? sc : {};
  const n3 = (a, d) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? a.map(Number) : d.slice();
  const q4 = a => { if (!(Array.isArray(a) && a.length === 4 && a.every(Number.isFinite))) return [0, 0, 0, 1]; const l = Math.hypot(...a); return l > 1e-9 ? a.map(v => v / l) : [0, 0, 0, 1]; };
  const col = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : F3D_COLOR;
  const objects = (Array.isArray(sc.objects) ? sc.objects : []).slice(0, 2000).filter(o => o && TGGL3D.SHAPES.includes(o.type)).map(o => ({
    id: typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) ? o.id : f3dId(), type: o.type,
    name: typeof o.name === 'string' ? o.name.slice(0, 60) : TGGL3D.SHAPE_NAMES[o.type],
    pos: n3(o.pos, [0, 0, 0]), rot: q4(o.rot), scale: n3(o.scale, [1, 1, 1]).map(v => Math.abs(v) < 1e-6 ? 1e-6 : v), color: col(o.color), ...(o.hidden ? { hidden: true } : {}) }));
  const c = sc.camera && typeof sc.camera === 'object' ? sc.camera : {}, d = f3dCamDefault();
  const camera = { target: n3(c.target, d.target), rot: q4(c.rot), dist: Number.isFinite(+c.dist) && +c.dist > 0 ? +c.dist : d.dist, ortho: !!c.ortho, lens: Number.isFinite(+c.lens) && +c.lens > 1 ? +c.lens : 50 };
  if (!c.rot) camera.rot = d.rot;
  if (TGCam3D.AXIS_VIEWS[c.axis]) camera.axis = c.axis;
  return { objects, camera, background: typeof sc.background === 'string' && /^#[0-9a-f]{6}$/i.test(sc.background) ? sc.background : null };
}
// box: { x, y, w, h } in units; none: 480 x 320 px on screen, in the middle of the view (or centred on at)
function newFrame3d(box, at) {
  if (!designing()) return;
  if (!box || !box.w) {
    const wpx = Math.min(480, cw * 0.5), hpx = wpx * 2 / 3, w = wpx / view.z, h = hpx / view.z;
    const c = at || [(cw / 2 - view.x) / view.z, (chh / 2 - view.y) / view.z];
    box = { x: c[0] - w / 2, y: c[1] - h / 2, w, h };
  }
  checkpoint();
  const l = { id: layerId('F'), kind: 'frame3d', name: '3D frame', visible: true, locked: false, opacity: 1, x: box.x, y: box.y, w: box.w, h: box.h,
    scene: { objects: [f3dShape('cube')], camera: f3dCamDefault(), background: null } };
  insertLayer(l);
  setTool('move');
  selectLayer(l.id);
  renderLayers(); scheduleSave(); draw();
  f3dEnter(l);
  if (F3D && F3D.id === l.id) { const c = l.scene.objects[0]; F3D.sel = new Set([c.id]); F3D.active = c.id; f3dChanged(false); }      // (Blender's start cube comes selected)
}
// the 3D frame tool (held artboard icon): drag a box (Shift: 3 : 2), or click for 480 x 320 px there
function f3dNewDown(p) { drag = { k: 'f3dnew', at: [p.x, p.y], to: [p.x, p.y] }; draw(); }
function f3dNewMove(p, e) {
  let dx = p.x - drag.at[0], dy = p.y - drag.at[1];
  if (e.shiftKey) { const w = Math.max(Math.abs(dx), Math.abs(dy) * 1.5); dx = Math.sign(dx || 1) * w; dy = Math.sign(dy || 1) * w / 1.5; }
  drag.to = [drag.at[0] + dx, drag.at[1] + dy];
  draw();
}
const f3dNewBox = d => ({ x: Math.min(d.at[0], d.to[0]), y: Math.min(d.at[1], d.to[1]), w: Math.abs(d.to[0] - d.at[0]), h: Math.abs(d.to[1] - d.at[1]) });
function f3dNewEnd(d) {
  const b = f3dNewBox(d), small = b.w * view.z < 8 || b.h * view.z < 8;
  newFrame3d(small ? null : b, small ? d.at : null);
}
function f3dNewOverlay() {
  const b = f3dNewBox(drag), x = Math.round(view.x + b.x * view.z) + 0.5, y = Math.round(view.y + b.y * view.z) + 0.5;
  ctx.save();
  ctx.strokeStyle = '#ffa133'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
  ctx.strokeRect(x, y, Math.round(b.w * view.z), Math.round(b.h * view.z));
  ctx.setLineDash([]); ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#ffa133';
  ctx.fillText(`3D frame ${Math.round(b.w * Z100)} × ${Math.round(b.h * Z100)}`, x, y - 5);
  ctx.restore();
}
const f3dAt = p => { const ls = font.design.layers; for (let i = ls.length - 1; i >= 0; i--) { const l = ls[i]; if (l.visible && l.kind === 'frame3d' && inOutline(l, p.x, p.y)) return l; } return null; };

/* ---------------- drawing ---------------- */
const f3dCache = new Map();
const f3dUpright = l => !tfOn(l) && !warpOf(l) && !(typeof meshOf === 'function' && meshOf(l));
function f3dStateKey(l) { return F3D && F3D.id === l.id ? 'e' + [...F3D.sel].join(',') + '|' + F3D.active : ''; }
// the scene drawn at k device pixels per unit, as a canvas the size of the box; null when WebGL is missing
function f3dImage(l, k, forExport) {
  let pw = l.w * k, ph = l.h * k;
  const cap = 4096 / Math.max(pw, ph, 1);
  if (cap < 1) { pw *= cap; ph *= cap; }
  pw = Math.max(1, Math.round(pw)); ph = Math.max(1, Math.round(ph));
  const editing = !forExport && F3D && F3D.id === l.id;
  const key = [pw, ph, JSON.stringify(l.scene), editing ? f3dStateKey(l) : ''].join('|');
  const id = l.id + ':' + pw + 'x' + ph, e = f3dCache.get(id);
  if (e && e.key === key) return e.cv;
  const gcv = TGGL3D.render(l.scene, l.scene.camera, pw, ph, editing ? { selected: F3D.sel, active: F3D.active, editing: true, scale: dpr, backdrop: '#3d3d3d' } : { scale: k / Math.max(view.z, 1e-6) });
  if (!gcv) return null;
  const cv2 = e && e.cv && e.cv.width === pw && e.cv.height === ph ? e.cv : document.createElement('canvas');
  cv2.width = pw; cv2.height = ph;
  const g = cv2.getContext('2d');
  g.clearRect(0, 0, pw, ph); g.drawImage(gcv, 0, 0);
  f3dCache.delete(id); f3dCache.set(id, { key, cv: cv2 });
  if (f3dCache.size > 64) f3dCache.delete(f3dCache.keys().next().value);
  return cv2;
}
function f3dPaint(c, l, forExport, k, shadowOn) {
  const src = f3dImage(l, Math.max(k, 1), forExport);
  if (src) {
    if (shadowOn) shadowOn();
    c.translate(l.x + l.w / 2, l.y + l.h / 2);
    c.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
    c.drawImage(src, -l.w / 2, -l.h / 2, l.w, l.h);
  } else if (!forExport) {
    const px = dprOf(c) / k;
    c.fillStyle = 'rgba(13,153,255,0.06)'; c.fillRect(l.x, l.y, l.w, l.h);
    c.font = `${12 * px}px Inter, system-ui, sans-serif`; c.fillStyle = '#0d99ff';
    c.fillText('3D needs WebGL 2', l.x + 6 * px, l.y + 16 * px);
  }
  if (!forExport && F3D && F3D.id === l.id) return false;
  return false;
}

/* ---------------- working inside a frame ---------------- */
let F3D = null;
const f3dLayer = () => F3D && layerById(F3D.id);
function f3dEnter(l) {
  if (!l || l.kind !== 'frame3d' || l.locked) return;
  if (!f3dUpright(l)) { toast('Reset the frame’s turn and distortion to work inside it'); return; }
  if (!TGGL3D.available()) { toast('3D frames need WebGL 2'); return; }
  if (F3D) f3dLeave();
  setTool('move'); selectLayer(l.id);
  const el = document.createElement('div');
  el.className = 'f3d-edit';
  el.setAttribute('aria-label', '3D frame: ' + l.name);
  Object.assign(el.style, { position: 'absolute', zIndex: 5, outline: '1px solid #ffa133', cursor: 'default', touchAction: 'none' });
  const tag = document.createElement('div'), chip = document.createElement('button'), text = document.createElement('span');
  Object.assign(tag.style, { position: 'absolute', zIndex: 5, display: 'flex', alignItems: 'center', gap: '6px', font: '11px Inter, system-ui, sans-serif', color: '#ffa133', whiteSpace: 'nowrap', pointerEvents: 'none' });
  chip.type = 'button'; chip.className = 'f3d-keys';
  Object.assign(chip.style, { pointerEvents: 'auto', font: 'inherit', padding: '0 6px', height: '16px', borderRadius: '8px', border: '0', cursor: 'pointer' });
  chip.addEventListener('pointerdown', e => e.stopPropagation());
  chip.addEventListener('click', e => { e.stopPropagation(); TGCam3D.toggleKeyMode(); });
  const fit = document.createElement('button');
  fit.type = 'button'; fit.className = 'f3d-fit';
  Object.assign(fit.style, { position: 'absolute', zIndex: 5, width: '18px', height: '18px', padding: '0', display: 'grid', placeItems: 'center', borderRadius: '4px', border: '0', cursor: 'pointer' });
  fit.addEventListener('pointerdown', e => e.stopPropagation());
  fit.addEventListener('click', e => { e.stopPropagation(); f3dFitToggle(); });
  tag.append(chip, text);
  cv.parentElement.append(el, tag, fit);
  el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); f3dMenu(e.clientX, e.clientY); });
  el.addEventListener('dblclick', e => e.stopPropagation());
  F3D = { id: l.id, el, tag, chip, fitBtn: fit, text, sel: new Set(), active: null, modal: null, last: [0, 0], place: '', fit: null };
  f3dPlace();
  const cam = TGCam3D.create({ ...l.scene.camera, w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) });
  F3D.cam = cam;
  F3D.nav = TGCam3D.attach(el, cam, {
    onChange: f3dCamChanged,
    bounds: () => { const L = f3dLayer(); return L && TGGL3D.bounds(L.scene.objects); },
    selected: () => { const L = f3dLayer(); return L && TGGL3D.bounds(L.scene.objects.filter(o => F3D.sel.has(o.id))); },
    selectionCentre: () => f3dCentre(),
    onKey: f3dKey, onPointer: f3dPointer, busy: () => !!(F3D && F3D.modal), onLeave: () => f3dLeave(), onKeyMode: () => f3dTag(),
  });
  el.focus({ preventScroll: true });
  f3dTag();
  f3dLoop();
  draw();
}
function f3dLeave() {
  if (!F3D) return;
  const f = F3D;
  if (f.modal) f3dModalEnd(false);
  F3D = null;
  if (f.fit) f3dFitRestore(f.fit);
  f.nav.detach(); f.el.remove(); f.tag.remove(); f.fitBtn.remove();
  cancelAnimationFrame(f.raf);
  for (const k of [...f3dCache.keys()]) if (k.startsWith(f.id + ':')) f3dCache.delete(k);
  draw();
}
function f3dPlace() {
  const l = f3dLayer();
  if (!l) return;
  const b = boxOf(l), x = cv.offsetLeft + view.x + b.x * view.z, y = cv.offsetTop + view.y + b.y * view.z, w = b.w * view.z, h = b.h * view.z;
  const key = [x, y, w, h].map(v => Math.round(v * 10)).join(',');
  if (key === F3D.place) return;
  F3D.place = key;
  Object.assign(F3D.el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  Object.assign(F3D.tag.style, { left: x + 'px', top: (y - 20) + 'px' });
  Object.assign(F3D.fitBtn.style, { left: (x + w - 18) + 'px', top: (y - 21) + 'px' });
}
/* ----- fit to view, locked ----- */
// The full-screen icon above the frame's top-right corner, or the right-click menu: the design view
// zooms so the frame fills the canvas (less the docked panels and room for its label) and stays fitted while locked:
// a window resize, a panel opened or closed, the frame moved or resized, or a pan / zoom of the design snaps back to it.
// Unlocking or leaving the frame puts the view back where it was. No undo step: only the view changes.
function f3dFitView(l) {
  const b = boxOf(l), ins = insets(), aw = cw - ins.l - ins.r - 16, ah = chh - ins.t - ins.b - 24;
  const z = clamp(Math.min(aw / Math.max(b.w, 1e-6), ah / Math.max(b.h, 1e-6)), zoomMin(), zoomMax());
  return { z, x: ins.l + 8 + aw / 2 - (b.x + b.w / 2) * z, y: ins.t + 24 + ah / 2 - (b.y + b.h / 2) * z };
}
function f3dFitApply() {
  const l = f3dLayer();
  if (!l) return false;
  const v = f3dFitView(l);
  if (Math.abs(v.z - view.z) <= 1e-9 * v.z && Math.abs(v.x - view.x) < 0.01 && Math.abs(v.y - view.y) < 0.01) return false;
  view.z = v.z; view.x = v.x; view.y = v.y; view.user = true;
  syncZoom();
  return true;
}
function f3dFitRestore(prev) {
  Object.assign(view, prev);
  syncZoom(); draw();
}
function f3dFitToggle(on = !(F3D && F3D.fit)) {
  if (!F3D || !!F3D.fit === on) return;
  if (on) { F3D.fit = { x: view.x, y: view.y, z: view.z, user: view.user }; f3dFitApply(); }
  else { const prev = F3D.fit; F3D.fit = null; f3dFitRestore(prev); }
  f3dPlace(); f3dTag(); draw();
}
function f3dLoop() {
  if (!F3D) return;
  const l = f3dLayer();
  if (!l || !designing() || !l.visible || l.locked || !f3dUpright(l)) return f3dLeave();
  if (F3D.fit && !drag && f3dFitApply()) draw();
  f3dPlace();
  F3D.raf = requestAnimationFrame(f3dLoop);
}
let f3dSaveT = 0;
function f3dCamChanged(cam) {
  const l = f3dLayer();
  if (!l) return;
  l.scene.camera = { target: cam.target.slice(), rot: cam.rot.slice(), dist: cam.dist, ortho: cam.ortho, lens: cam.lens, ...(cam.axis ? { axis: cam.axis } : {}) };
  clearTimeout(f3dSaveT); f3dSaveT = setTimeout(scheduleSave, 400);
  f3dTag();
  draw();
}
function f3dHint(msg = 'Nothing selected: click an object, or A for all') {
  if (!F3D) return;
  F3D.text.textContent = msg;
  clearTimeout(F3D.hintT); F3D.hintT = setTimeout(f3dTag, 2500);
}
function f3dTag() {
  if (F3D) clearTimeout(F3D.hintT);
  if (!F3D) return;
  const m = F3D.modal, l = f3dLayer();
  const view3 = F3D.cam.axis ? F3D.cam.axis[0].toUpperCase() + F3D.cam.axis.slice(1) : 'User', persp = F3D.cam.ortho ? 'Orthographic' : 'Perspective';
  let s = `${view3} ${persp} · ${l ? l.scene.objects.length : 0} objects`;
  if (F3D.sel.size) s += ` · ${F3D.sel.size} selected`;
  if (m) s = f3dModalText(m);
  F3D.text.textContent = s;
  const on3d = TGCam3D.keyMode() === '3d';
  F3D.chip.textContent = on3d ? '3D keys' : 'Design keys';
  F3D.chip.title = (on3d ? 'Keys go to the 3D frame' : 'Keys go to the design') + ' — Ctrl Space or click to switch';
  F3D.chip.setAttribute('aria-pressed', on3d ? 'true' : 'false');
  Object.assign(F3D.chip.style, { background: on3d ? '#ffa133' : '#5a5a5a', color: on3d ? '#1e1e1e' : '#e6e6e6' });
  const fit = !!F3D.fit;
  // four corners pointing out (full screen) / in (back to the design); the lit icon is the lock
  const ico = fit ? 'M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4' : 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4';
  F3D.fitBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${ico}"/></svg>`;
  F3D.fitBtn.title = fit ? 'Full screen, locked: click to go back' : 'Full screen: fit the frame to the view and lock it there';
  F3D.fitBtn.setAttribute('aria-pressed', fit ? 'true' : 'false');
  Object.assign(F3D.fitBtn.style, { background: fit ? '#ffa133' : '#5a5a5a', color: fit ? '#1e1e1e' : '#e6e6e6' });
  F3D.el.style.outline = on3d ? '1px solid #ffa133' : '1px dashed #8a8a8a';
}
const f3dSelObjs = () => { const l = f3dLayer(); return l ? l.scene.objects.filter(o => F3D.sel.has(o.id)) : []; };
function f3dCentre() {
  const os = f3dSelObjs();
  if (!os.length) return null;
  const c = [0, 0, 0];
  for (const o of os) for (let k = 0; k < 3; k++) c[k] += o.pos[k] / os.length;
  return c;
}
function f3dChanged(save = true) { f3dTag(); draw(); if (save) { scheduleSave(); renderLayers(); } }

/* ----- selecting ----- */
function f3dPointer(type, e, xy) {
  if (!F3D) return false;
  if (F3D.modal) {
    if (type === 'move') { F3D.last = xy; f3dModalUpdate(); return true; }
    if (type === 'down' && e.button === 0) { f3dModalEnd(true); return true; }
    if (type === 'down' && e.button === 2) { f3dModalEnd(false); return true; }
    return type !== 'up' || e.button !== 1;
  }
  F3D.last = xy;
  if (type !== 'down' || e.button !== 0 || e.altKey) return false;
  const l = f3dLayer(), hit = TGGL3D.pick(l.scene, TGCam3D.rayAt(F3D.cam, xy[0], xy[1]));
  if (e.shiftKey) {
    if (hit && F3D.sel.has(hit) && F3D.active === hit) { F3D.sel.delete(hit); F3D.active = null; }
    else if (hit) { F3D.sel.add(hit); F3D.active = hit; }
  } else { F3D.sel = new Set(hit ? [hit] : []); F3D.active = hit; }
  F3D.el.focus({ preventScroll: true });
  f3dChanged(false);
  return true;
}

/* ----- keys ----- */
function f3dKey(e) {
  if (!F3D) return false;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (F3D.modal) return f3dModalKey(e);
  if (ctrl && k === 'z') { f3dHistory(e.shiftKey ? redo : undo); return true; }
  if (ctrl && k === 'y') { f3dHistory(redo); return true; }
  if (ctrl && k === 's') { saveProject(); return true; }
  if (ctrl) return false;
  if (e.shiftKey && k === 'a') { f3dAddMenu(); return true; }
  if (e.shiftKey && k === 'd') { if (f3dDuplicate()) f3dModalStart('move'); return true; }
  if (e.altKey && k === 'a') { F3D.sel.clear(); F3D.active = null; f3dChanged(false); return true; }
  if (e.shiftKey || e.altKey) return false;
  if (k === 'a') { const l = f3dLayer(); F3D.sel = new Set(l.scene.objects.map(o => o.id)); if (!F3D.active && l.scene.objects.length) F3D.active = l.scene.objects[l.scene.objects.length - 1].id; f3dChanged(false); return true; }
  if (k === 'g') { f3dModalStart('move'); return true; }
  if (k === 'r') { f3dModalStart('rotate'); return true; }
  if (k === 's') { f3dModalStart('scale'); return true; }
  if (k === 'x' || e.key === 'Delete') { f3dDelete(); return true; }
  return false;
}
function f3dHistory(fn) {
  const l = f3dLayer(), camNow = l && JSON.parse(JSON.stringify(l.scene.camera));
  fn();
  const nl = f3dLayer();
  if (!nl) return f3dLeave();
  if (camNow) nl.scene.camera = camNow;
  const ids = new Set(nl.scene.objects.map(o => o.id));
  F3D.sel = new Set([...F3D.sel].filter(id => ids.has(id)));
  if (!ids.has(F3D.active)) F3D.active = null;
  f3dChanged(false);
}

/* ----- adding, duplicating, deleting ----- */
function f3dAddMenu(x, y) {
  if (!F3D) return;
  const r = F3D.el.getBoundingClientRect();
  if (x == null) { x = r.left + F3D.last[0]; y = r.top + F3D.last[1]; }
  openPop(TGGL3D.SHAPES.map(type => ({ label: TGGL3D.SHAPE_NAMES[type], run: () => f3dAdd(type) })), x, y);
}
function f3dAdd(type) {
  const l = f3dLayer();
  if (!l) return;
  checkpoint();
  const L = f3dLayer(), o = f3dShape(type);
  L.scene.objects.push(o);
  F3D.sel = new Set([o.id]); F3D.active = o.id;
  f3dChanged();
  F3D.el.focus({ preventScroll: true });
}
function f3dDuplicate() {
  const os = f3dSelObjs();
  if (!os.length) { f3dHint(); return false; }
  checkpoint();
  const L = f3dLayer(), copies = f3dSelObjs().map(o => ({ ...JSON.parse(JSON.stringify(o)), id: f3dId(), name: o.name.replace(/(\.\d{3})?$/, '') + '.001' }));
  L.scene.objects.push(...copies);
  F3D.sel = new Set(copies.map(o => o.id)); F3D.active = copies[copies.length - 1].id;
  f3dChanged();
  return true;
}
function f3dDelete() {
  if (!f3dSelObjs().length) return f3dHint();
  checkpoint();
  const L = f3dLayer();
  L.scene.objects = L.scene.objects.filter(o => !F3D.sel.has(o.id));
  F3D.sel.clear(); F3D.active = null;
  f3dChanged();
}
function f3dMenu(x, y) {
  const has = f3dSelObjs().length > 0;
  openPop([
    { label: 'Add', kbd: 'Shift A', more: true, run: () => f3dAddMenu(x, y) },
    'sep',
    { label: 'Move', kbd: 'G', disabled: !has, run: () => f3dModalStart('move') },
    { label: 'Rotate', kbd: 'R', disabled: !has, run: () => f3dModalStart('rotate') },
    { label: 'Scale', kbd: 'S', disabled: !has, run: () => f3dModalStart('scale') },
    { label: 'Duplicate', kbd: 'Shift D', disabled: !has, run: () => { if (f3dDuplicate()) f3dModalStart('move'); } },
    { label: 'Delete', kbd: 'X', disabled: !has, run: f3dDelete },
    'sep',
    { label: 'Colour…', disabled: !has, run: () => f3dColour() },
    { label: 'Full screen (locked)', checked: !!F3D.fit, run: () => f3dFitToggle() },
    { label: 'Frame all', kbd: 'Home', run: () => F3D.nav.frame(TGGL3D.bounds(f3dLayer().scene.objects)) },
    { label: 'Leave 3D frame', kbd: 'Esc', run: f3dLeave },
  ], x, y);
}
function f3dColour() {
  const os = f3dSelObjs();
  if (!os.length) return;
  const input = document.createElement('input');
  input.type = 'color'; input.value = os[os.length - 1].color;
  let started = false;
  input.addEventListener('input', () => {
    if (!started) { checkpoint(); started = true; }
    for (const o of f3dSelObjs()) o.color = input.value;
    f3dChanged(false);
  });
  input.addEventListener('change', () => { scheduleSave(); renderLayers(); });
  input.click();
}

/* ----- Move, Rotate, Scale ----- */
const F3D_AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
function f3dModalStart(kind) {
  if (!F3D || F3D.modal) return;
  const os = f3dSelObjs();
  if (!os.length) return f3dHint();
  const centre = f3dCentre(), at = TGCam3D.toScreen(F3D.cam, centre);
  F3D.modal = { kind, start: F3D.last.slice(), centre, centreXY: at ? at.slice(0, 2) : [F3D.cam.w / 2, F3D.cam.h / 2], depth: at ? at[2] : F3D.cam.dist,
    orig: new Map(os.map(o => [o.id, { pos: o.pos.slice(), rot: o.rot.slice(), scale: o.scale.slice() }])), axis: null, local: false, num: '' };
  F3D.el.style.cursor = kind === 'move' ? 'move' : 'crosshair';
  f3dModalUpdate();
}
function f3dAxisVec(m) {
  if (!m.axis) return null;
  const v = F3D_AXES[m.axis];
  if (!m.local) return v;
  const a = f3dLayer().scene.objects.find(o => o.id === F3D.active) || f3dSelObjs()[0];
  return TGGL3D.qApply(m.orig.get(a.id)?.rot || a.rot, v);
}
function f3dNum(m) { const v = parseFloat(m.num); return m.num && Number.isFinite(v) ? v : null; }
function f3dModalUpdate() {
  const m = F3D.modal, l = f3dLayer(), cam = F3D.cam, Q = TGCam3D.math;
  if (!m || !l) return;
  const [x, y] = F3D.last, ax = f3dAxisVec(m), typed = f3dNum(m);
  for (const o of l.scene.objects) {
    const or = m.orig.get(o.id);
    if (!or) continue;
    o.pos = or.pos.slice(); o.rot = or.rot.slice(); o.scale = or.scale.slice();
  }
  const each = fn => { for (const o of l.scene.objects) { const or = m.orig.get(o.id); if (or) fn(o, or); } };
  if (m.kind === 'move') {
    let d;
    if (typed != null) d = (ax || [1, 0, 0]).map(v => v * typed);
    else if (ax) {
      const s0 = m.centreXY, s1 = TGCam3D.toScreen(cam, m.centre.map((v, i) => v + ax[i]));
      const sx = s1 ? s1[0] - s0[0] : 0, sy = s1 ? s1[1] - s0[1] : 0, ss = sx * sx + sy * sy;
      const t = ss > 1e-9 ? ((x - m.start[0]) * sx + (y - m.start[1]) * sy) / ss : 0;
      d = ax.map(v => v * t);
    } else d = TGCam3D.screenToWorldDelta(cam, x - m.start[0], y - m.start[1], m.depth);
    m.value = d;
    each((o, or) => { o.pos = or.pos.map((v, i) => v + d[i]); });
  } else if (m.kind === 'rotate') {
    const back = Q.qApply(Q.qInv(cam.rot), [0, 0, 1]);
    let axis = ax || back, ang;
    if (typed != null) ang = -typed * Math.PI / 180;
    else {
      const a0 = Math.atan2(m.start[1] - m.centreXY[1], m.start[0] - m.centreXY[0]), a1 = Math.atan2(y - m.centreXY[1], x - m.centreXY[0]);
      ang = a1 - a0;
    }
    let turn = -ang;
    if (ax && ax.reduce((s, v, i) => s + v * back[i], 0) < 0) turn = -turn;
    m.value = turn * 180 / Math.PI;
    const q = Q.qAxis(axis, turn);
    each((o, or) => {
      o.rot = Q.qUnit(Q.qMul(q, or.rot));
      o.pos = Q.qApply(q, or.pos.map((v, i) => v - m.centre[i])).map((v, i) => v + m.centre[i]);
    });
  } else {
    let f;
    if (typed != null) f = typed;
    else { const r0 = Math.hypot(m.start[0] - m.centreXY[0], m.start[1] - m.centreXY[1]), r1 = Math.hypot(x - m.centreXY[0], y - m.centreXY[1]); f = r0 > 1e-6 ? r1 / r0 : 1; }
    m.value = f;
    each((o, or) => {
      if (!ax) { o.scale = or.scale.map(v => v * f); o.pos = or.pos.map((v, i) => m.centre[i] + (v - m.centre[i]) * f); return; }
      const k = 'xyz'.indexOf(m.axis);
      o.scale = or.scale.map((v, i) => i === k ? v * f : v);
      const w = m.local ? TGGL3D.qApply(or.rot, F3D_AXES[m.axis]) : ax, off = or.pos.map((v, i) => v - m.centre[i]), along = off.reduce((s, v, i) => s + v * w[i], 0);
      o.pos = or.pos.map((v, i) => v + w[i] * along * (f - 1));
    });
  }
  f3dTag(); draw();
}
function f3dModalText(m) {
  const name = { move: 'Move', rotate: 'Rotate', scale: 'Scale' }[m.kind], axis = m.axis ? ` along ${m.local ? 'local ' : ''}${m.axis.toUpperCase()}` : '';
  const v = m.value, val = m.kind === 'move' ? (v ? (m.axis ? v.find((_, i) => F3D_AXES[m.axis][i]) ?? 0 : Math.hypot(...v)).toFixed(3) : '0') : m.kind === 'rotate' ? (v || 0).toFixed(1) + '°' : (v || 1).toFixed(3);
  return `${name}${axis}: ${m.num ? m.num + '|' : val} · X Y Z axis · type a number · Enter / click to confirm, Esc / right-click to cancel`;
}
function f3dModalKey(e) {
  const m = F3D.modal, k = e.key;
  if (k === 'Escape') { f3dModalEnd(false); return true; }
  if (k === 'Enter' || k === ' ') { f3dModalEnd(true); return true; }
  if (/^[xyz]$/i.test(k) && !e.ctrlKey) {
    const a = k.toLowerCase();
    if (m.axis !== a) { m.axis = a; m.local = m.kind === 'scale'; }
    else if (!m.local) m.local = true;
    else { m.axis = null; m.local = false; }
    f3dModalUpdate(); return true;
  }
  if (/^[0-9.]$/.test(k)) { m.num += k; f3dModalUpdate(); return true; }
  if (k === '-') { m.num = m.num.startsWith('-') ? m.num.slice(1) : '-' + m.num; f3dModalUpdate(); return true; }
  if (k === 'Backspace') { m.num = m.num.slice(0, -1); f3dModalUpdate(); return true; }
  if (/^[grs]$/i.test(k) && !e.ctrlKey) {
    const kind = { g: 'move', r: 'rotate', s: 'scale' }[k.toLowerCase()];
    if (kind !== m.kind) { f3dModalEnd(false); F3D.last = m.start.slice(); f3dModalStart(kind); }
    return true;
  }
  return true;
}
function f3dModalEnd(keep) {
  const m = F3D && F3D.modal, l = f3dLayer();
  if (!m) return;
  F3D.modal = null;
  F3D.el.style.cursor = 'default';
  if (!l) return;
  const now = new Map(l.scene.objects.filter(o => m.orig.has(o.id)).map(o => [o.id, { pos: o.pos, rot: o.rot, scale: o.scale }]));
  for (const o of l.scene.objects) { const or = m.orig.get(o.id); if (or) Object.assign(o, { pos: or.pos.slice(), rot: or.rot.slice(), scale: or.scale.slice() }); }
  if (keep) {
    checkpoint();
    const L = f3dLayer();
    for (const o of L.scene.objects) { const n = now.get(o.id); if (n) Object.assign(o, n); }
  }
  f3dChanged(keep);
}

document.addEventListener('pointerdown', e => { if (F3D && e.target === cv) f3dLeave(); }, true);      // a click on the design canvas outside the frame closes it; panels, tools and menus keep it open (in Design keys)
window.addEventListener('keydown', e => {
  if (F3D || e.key !== 'Enter' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || !designing()) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  const l = selMedia();
  if (l && l.kind === 'frame3d' && !tfActive(l)) { e.preventDefault(); f3dEnter(l); }
});
