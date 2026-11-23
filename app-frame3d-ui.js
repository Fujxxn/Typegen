/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): Blender's 3D view interface inside the frame, in Typegen's
   look. A header (View, Select, Add, Object menus; shading, gizmo and pivot), a tool shelf (Select Box, Cursor, Move,
   Rotate, Scale, Transform) and the navigation gizmo (an axis ball: click an axis for its view, drag to orbit; zoom and
   pan by dragging, camera view, perspective / orthographic). Typegen's own interface is untouched; right-click >
   Blender interface hides or shows it (kept in this browser). Shares one scope with the other app files. */

const F3D_UI_KEY = 'typegen.f3d.ui';
const F3D_UI_CSS = `.f3d-ui{position:absolute;z-index:3;display:flex;gap:2px;padding:3px;background:var(--panel);border:1px solid var(--border);border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.35);font-size:var(--fs-small);color:var(--text);user-select:none}
.f3d-ui button{height:26px;min-width:26px;padding:0 7px;border-radius:7px;display:grid;place-items:center;border:1px solid transparent;background:transparent;color:inherit;cursor:pointer}
.f3d-ui button:hover{background:var(--panel-2,#383838)}.f3d-ui button.on{background:var(--accent-fill);color:#fff}
.f3d-ui svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.f3d-ui .sep{width:1px;align-self:stretch;margin:3px 2px;background:var(--border)}.f3d-ui.col{flex-direction:column}.f3d-ui.col .sep{width:auto;height:1px;margin:2px 3px}
.f3d-nav{position:absolute;z-index:3;display:flex;flex-direction:column;align-items:center;gap:6px;user-select:none}
.f3d-nav canvas{width:84px;height:84px;cursor:grab;border-radius:50%}.f3d-nav canvas:hover{background:rgba(255,255,255,.06)}
.f3d-nav button{width:28px;height:28px;border-radius:50%;padding:0;display:grid;place-items:center;background:var(--panel);border:1px solid var(--border);color:var(--text);cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.3)}
.f3d-nav button:hover{background:var(--panel-2,#383838)}.f3d-nav button.on{background:var(--accent-fill);color:#fff;border-color:transparent}
.f3d-nav svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}`;
const F3D_UI_ICONS = {
  select: '<path d="M3 3h4M3 3v4M13 3H9M13 3v4M3 13h4M3 13V9M13 13H9M13 13V9"/>',
  cursor: '<circle cx="8" cy="8" r="4.5"/><path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3"/>',
  move: '<path d="M8 1.5v13M1.5 8h13M8 1.5L6 3.5M8 1.5l2 2M8 14.5l-2-2M8 14.5l2-2M1.5 8l2-2M1.5 8l2 2M14.5 8l-2-2M14.5 8l-2 2"/>',
  rotate: '<path d="M13 8a5 5 0 1 1-1.5-3.6"/><path d="M11.5 1.8v2.8H8.7"/>',
  scale: '<rect x="2" y="7" width="7" height="7" rx="1"/><path d="M7 2h7v7M14 2L9.5 6.5"/>',
  transform: '<rect x="4.5" y="4.5" width="7" height="7" rx="1"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2"/>',
  solid: '<circle cx="8" cy="8" r="5.5" fill="currentColor" stroke="none"/>',
  wire: '<circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11M8 2.5c-2.2 2-2.2 9 0 11M8 2.5c2.2 2 2.2 9 0 11"/>',
  zoom: '<circle cx="7" cy="7" r="4.3"/><path d="M10.2 10.2L14 14M5 7h4M7 5v4"/>',
  pan: '<path d="M5 8.5V4a1 1 0 0 1 2 0v3.5V3a1 1 0 0 1 2 0v4.5V4a1 1 0 0 1 2 0v5c0 2.8-1.8 4.5-4 4.5-1.6 0-2.6-.7-3.4-2L2.4 9.3a1 1 0 0 1 1.6-1.1L5 9.5"/>',
  camera: '<rect x="1.5" y="4.5" width="10" height="8" rx="1.5"/><path d="M11.5 7.5l3-2v7l-3-2"/>',
  persp: '<path d="M2 13L6 3h4l4 10z"/>', ortho: '<rect x="3" y="3" width="10" height="10" rx="1"/>',
  gizmo: '<path d="M8 8V2M8 8l5 3M8 8l-5 3"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/>',
  pivot: '<circle cx="8" cy="8" r="2"/><circle cx="3" cy="3" r="1"/><circle cx="13" cy="3" r="1"/><circle cx="3" cy="13" r="1"/><circle cx="13" cy="13" r="1"/>',
};
const f3dUiOn = () => { try { return localStorage.getItem(F3D_UI_KEY) !== 'off'; } catch (e) { return true; } };
const f3dSvg = k => `<svg viewBox="0 0 16 16">${F3D_UI_ICONS[k]}</svg>`;
const F3D_TOOLS = [['select', 'Select Box', 'none'], ['cursor', 'Cursor', 'none'], ['move', 'Move', 'move'], ['rotate', 'Rotate', 'rotate'], ['scale', 'Scale', 'scale'], ['transform', 'Transform', 'all']];

function f3dKeyAs(code, more = {}) { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: more.key || code, location: code.startsWith('Numpad') ? 3 : 0, bubbles: true, cancelable: true, ...more })); }
function f3dUiTool() {
  if (F3D.tool) return F3D.tool;
  const g = f3dLayer() && f3dLayer().scene.gizmo;
  return g === 'none' ? 'select' : g === 'rotate' ? 'rotate' : g === 'scale' ? 'scale' : g === 'all' ? 'transform' : 'move';
}
function f3dUiSetTool(t) {
  F3D.tool = t;
  const L = f3dLayer(), giz = F3D_TOOLS.find(x => x[0] === t)[2];
  if (L) { if (giz === 'move') delete L.scene.gizmo; else L.scene.gizmo = giz; scheduleSave(); }
  F3D.el.style.cursor = t === 'cursor' ? 'crosshair' : 'default';
  f3dChanged(false);
}
const f3dUiPop = (btn, items) => { const r = btn.getBoundingClientRect(); openPop(items.filter(Boolean), r.left, r.bottom + 4); };
function f3dUiMenus() {
  const has = () => f3dSelObjs().length > 0, L = () => f3dLayer();
  return {
    View: () => [
      { label: 'Frame All', kbd: 'Home', run: () => f3dKeyAs('Home') },
      { label: 'Frame Selected', kbd: 'Num .', disabled: !has(), run: () => f3dKeyAs('NumpadDecimal', { key: '.' }) },
      'sep',
      { label: L().scene.inCam ? 'Leave Camera View' : 'Camera', kbd: 'Num 0', run: () => f3dKeyAs('Numpad0', { key: '0' }) },
      { label: 'Set Camera from View', kbd: 'Ctrl Alt Num 0', run: () => f3dCameraFromView() },
      { label: F3D.cam.ortho ? 'Perspective' : 'Orthographic', kbd: 'Num 5', run: () => f3dKeyAs('Numpad5', { key: '5' }) },
      'sep',
      { label: 'Front', kbd: 'Num 1', run: () => f3dKeyAs('Numpad1', { key: '1' }) },
      { label: 'Right', kbd: 'Num 3', run: () => f3dKeyAs('Numpad3', { key: '3' }) },
      { label: 'Top', kbd: 'Num 7', run: () => f3dKeyAs('Numpad7', { key: '7' }) },
      'sep',
      { label: 'Sidebar', kbd: 'N', checked: !!F3D.side, run: f3dSideToggle },
      { label: TGCam3D.keyMode() === '3d' ? 'Design keys' : '3D keys', kbd: 'Ctrl Space', run: () => TGCam3D.toggleKeyMode() },
      { label: 'Blender interface', checked: true, run: f3dUiToggle },
    ],
    Select: () => [
      { label: 'All', kbd: 'A', run: () => { F3D.sel = new Set(L().scene.objects.filter(o => !o.hidden).map(o => o.id)); f3dChanged(false); } },
      { label: 'None', kbd: 'Alt A', run: () => { F3D.sel.clear(); F3D.active = null; f3dChanged(false); } },
      { label: 'Invert', kbd: 'Ctrl I', run: f3dInvertSel },
      { label: 'Box Select', kbd: 'B', run: () => f3dKeyAs('KeyB', { key: 'b' }) },
    ],
    Add: () => [...TGGL3D.SHAPES.map(type => ({ label: TGGL3D.SHAPE_NAMES[type], run: () => f3dAdd(type) })), 'sep', ...f3dAddMore()],
    Object: () => [
      { label: 'Duplicate', kbd: 'Shift D', disabled: !has(), run: () => { if (f3dDuplicate()) f3dModalStart('move'); } },
      { label: 'Delete', kbd: 'X', disabled: !has(), run: f3dDelete },
      'sep',
      ...(typeof f3dJoin === 'function' ? [
        { label: 'Join', kbd: 'Ctrl J', disabled: f3dSelObjs().length < 2, run: f3dJoin },
        { label: 'Apply', kbd: 'Ctrl A', more: true, disabled: !has(), run: f3dApplyMenu },
        { label: 'Set Origin', more: true, disabled: !has(), run: () => f3dOriginMenu() },
        { label: 'Convert to Mesh', disabled: !has(), run: f3dConvert },
        'sep'] : []),
      ...f3dMenuMore().filter(it => it === 'sep' || !/Sidebar/.test(it.label)),
      'sep',
      { label: 'Export scene as .glb…', run: f3dExportGLB },
    ],
  };
}
function f3dInvertSel() {
  const L = f3dLayer();
  F3D.sel = new Set(L.scene.objects.filter(o => !o.hidden && !F3D.sel.has(o.id)).map(o => o.id));
  if (!F3D.sel.has(F3D.active)) F3D.active = [...F3D.sel].pop() || null;
  f3dChanged(false);
}

/* ---------------- building it ---------------- */
function f3dUiBuild() {
  if (!F3D || F3D.ui || !f3dUiOn()) return;
  if (!document.getElementById('f3dUiCss')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'f3dUiCss', textContent: F3D_UI_CSS }));
  const mk = (tag, props = {}, kids = []) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const shield = n => { n.dataset.noCam = '1'; for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'dblclick', 'contextmenu']) n.addEventListener(ev, e => e.stopPropagation()); return n; };
  const menus = f3dUiMenus();
  const hdr = shield(mk('div', { className: 'f3d-ui f3d-hdr' }));
  for (const name of Object.keys(menus)) { const b = mk('button', { type: 'button', textContent: name }); b.onclick = () => f3dUiPop(b, f3dUiMenus()[name]()); hdr.append(b); }
  hdr.append(mk('span', { className: 'sep' }));
  const shade = mk('button', { type: 'button', title: 'Shading: solid or wireframe (Z, Shift Z)' }); shade.onclick = () => { F3D.shading = F3D.shading === 'wire' ? 'solid' : 'wire'; f3dChanged(false); };
  const giz = mk('button', { type: 'button', title: 'Gizmo', innerHTML: f3dSvg('gizmo') }); giz.onclick = () => { const r = giz.getBoundingClientRect(); if (typeof f3dGzMenu === 'function') f3dGzMenu(r.left, r.bottom + 4); };
  const piv = mk('button', { type: 'button', title: 'Pivot point (.)', innerHTML: f3dSvg('pivot') }); piv.onclick = () => { if (typeof f3dPivotMenu === 'function') { F3D.last = [piv.offsetLeft, piv.offsetTop + 30]; f3dPivotMenu(); } };
  hdr.append(shade, giz, piv);
  const shelf = shield(mk('div', { className: 'f3d-ui col f3d-shelf' }));
  const toolBtns = F3D_TOOLS.map(([k, label]) => { const b = mk('button', { type: 'button', title: label, innerHTML: f3dSvg(k) }); b.dataset.tool = k; b.onclick = () => f3dUiSetTool(k); return b; });
  shelf.append(...toolBtns.slice(0, 2), mk('span', { className: 'sep' }), ...toolBtns.slice(2));
  const nav = shield(mk('div', { className: 'f3d-nav' })), ball = mk('canvas', { title: 'Click an axis for its view; drag to orbit' });
  const navBtn = (k, title, on) => { const b = mk('button', { type: 'button', title, innerHTML: f3dSvg(k) }); if (on) on(b); return b; };
  const zoom = navBtn('zoom', 'Drag to zoom'), pan = navBtn('pan', 'Drag to pan');
  const cam = navBtn('camera', 'Look through the camera (Numpad 0)'); cam.onclick = () => f3dKeyAs('Numpad0', { key: '0' });
  const per = navBtn('persp', 'Perspective / orthographic (Numpad 5)'); per.onclick = () => f3dKeyAs('Numpad5', { key: '5' });
  nav.append(ball, zoom, pan, cam, per);
  f3dUiDrag(zoom, 'zoom'); f3dUiDrag(pan, 'pan'); f3dUiBall(ball);
  F3D.el.append(hdr, shelf, nav);
  F3D.ui = { hdr, shelf, nav, ball, shade, toolBtns, cam, per };
  f3dUiSync();
}
function f3dUiDrop() { if (F3D && F3D.ui) { for (const k of ['hdr', 'shelf', 'nav']) F3D.ui[k].remove(); F3D.ui = null; } }
function f3dUiToggle() {
  try { localStorage.setItem(F3D_UI_KEY, f3dUiOn() ? 'off' : 'on'); } catch (e) { }
  if (f3dUiOn()) f3dUiBuild(); else f3dUiDrop();
}
function f3dUiDrag(btn, kind) {
  btn.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = F3D.el.getBoundingClientRect(), xy = ev => [ev.clientX - r.left, ev.clientY - r.top], g = TGCam3D.begin(F3D.cam, kind, ...xy(e));
    const move = ev => { TGCam3D.drag(F3D.cam, g, ...xy(ev)); f3dCamChanged(F3D.cam); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
}
const F3D_BALL = [['x', 1, '#ff3352', 'Numpad3', false], ['x', -1, '#ff3352', 'Numpad3', true], ['y', 1, '#8bdc00', 'Numpad1', true], ['y', -1, '#8bdc00', 'Numpad1', false], ['z', 1, '#2890ff', 'Numpad7', false], ['z', -1, '#2890ff', 'Numpad7', true]];
function f3dBallSpots() {
  const R = TGCam3D.math.qInv(F3D.cam.rot), out = [];
  for (const [axis, s, col, code, ctrl] of F3D_BALL) {
    const v = [0, 0, 0]; v['xyz'.indexOf(axis)] = s;
    const q = TGGL3D.qApply(F3D.cam.rot, v);
    out.push({ axis, s, col, code, ctrl, x: 42 + q[0] * 30, y: 42 - q[1] * 30, z: q[2] });
  }
  return out.sort((a, b) => a.z - b.z);
}
function f3dUiBall(cv) {
  let g = null;
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = F3D.el.getBoundingClientRect();
    g = { at: [e.clientX, e.clientY], moved: false, b: TGCam3D.begin(F3D.cam, 'orbit', e.clientX - r.left, e.clientY - r.top) };
    try { cv.setPointerCapture(e.pointerId); } catch (err) { }
  });
  cv.addEventListener('pointermove', e => {
    if (!g) return;
    if (Math.hypot(e.clientX - g.at[0], e.clientY - g.at[1]) > 3) g.moved = true;
    if (!g.moved) return;
    const r = F3D.el.getBoundingClientRect();
    TGCam3D.drag(F3D.cam, g.b, e.clientX - r.left, e.clientY - r.top);
    f3dCamChanged(F3D.cam);
  });
  cv.addEventListener('pointerup', e => {
    if (!g) return;
    const was = g; g = null;
    if (was.moved) return;
    const b = cv.getBoundingClientRect(), p = [(e.clientX - b.left) * 84 / b.width, (e.clientY - b.top) * 84 / b.height];
    const hit = f3dBallSpots().reverse().find(s => Math.hypot(p[0] - s.x, p[1] - s.y) < 9);
    if (hit) f3dKeyAs(hit.code, { key: hit.code.slice(-1), ctrlKey: hit.ctrl });
  });
}
function f3dBallDraw() {
  const cv = F3D.ui.ball, k = window.devicePixelRatio || 1;
  if (cv.width !== 84 * k) { cv.width = cv.height = 84 * k; }
  const g = cv.getContext('2d');
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, 84, 84);
  for (const s of f3dBallSpots()) {
    if (s.s > 0) { g.strokeStyle = s.col; g.lineWidth = 2; g.beginPath(); g.moveTo(42, 42); g.lineTo(s.x, s.y); g.stroke(); }
    g.beginPath(); g.arc(s.x, s.y, s.s > 0 ? 7.5 : 6, 0, Math.PI * 2);
    if (s.s > 0) { g.fillStyle = s.col; g.fill(); g.fillStyle = '#111'; g.font = '600 9px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.axis.toUpperCase(), s.x, s.y + 0.5); }
    else { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fill(); g.strokeStyle = s.col; g.globalAlpha = 0.8; g.lineWidth = 1.5; g.stroke(); g.globalAlpha = 1; }
  }
}
function f3dUiSync() {
  const u = F3D && F3D.ui;
  if (!u) return;
  const w = F3D.el.clientWidth, h = F3D.el.clientHeight, sideW = F3D.side ? F3D.side.offsetWidth + 8 : 0, room = w - sideW;
  const showHdr = w >= 300 && h >= 200, below = showHdr ? 44 : 8;
  u.hdr.style.display = showHdr ? '' : 'none';
  for (const b of [u.shade, ...u.hdr.querySelectorAll('.sep')]) b.style.display = w >= 520 ? '' : 'none';
  for (const b of u.hdr.querySelectorAll('button[title="Gizmo"], button[title="Pivot point (.)"]')) b.style.display = w >= 520 ? '' : 'none';
  u.shelf.style.display = h >= 300 && room >= 220 ? '' : 'none';
  u.nav.style.display = room >= 200 && h >= 180 ? '' : 'none';
  for (const b of u.nav.querySelectorAll('button')) b.style.display = h >= below + 84 + 4 * 34 + 12 ? '' : 'none';
  Object.assign(u.hdr.style, { left: '8px', top: '8px' });
  Object.assign(u.shelf.style, { left: '8px', top: below + 'px' });
  Object.assign(u.nav.style, { right: (8 + sideW) + 'px', top: below + 'px' });
  if (F3D.side) F3D.side.style.top = below + 'px';
  u.shade.innerHTML = f3dSvg(F3D.shading === 'wire' ? 'wire' : 'solid');
  u.per.innerHTML = f3dSvg(F3D.cam.ortho ? 'ortho' : 'persp');
  const l = f3dLayer();
  u.cam.classList.toggle('on', !!(l && l.scene.inCam));
  const t = f3dUiTool();
  for (const b of u.toolBtns) b.classList.toggle('on', b.dataset.tool === t);
  f3dBallDraw();
}

F3D_PLUGINS.unshift({
  enter() { F3D.tool = null; f3dUiBuild(); F3D.uiObs = new MutationObserver(() => f3dUiSync()); F3D.uiObs.observe(F3D.el, { childList: true }); },
  leave(f) { if (f && f.uiObs) f.uiObs.disconnect(); if (f && f.ui) { for (const k of ['hdr', 'shelf', 'nav']) f.ui[k].remove(); f.ui = null; } },
  tag() { f3dUiSync(); },
  key(e) {
    if (F3D.modal) return false;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'i') { f3dInvertSel(); return true; }
    return false;
  },
  pointer(type, e, xy) {
    if (F3D.modal || f3dUiTool() !== 'cursor' || type !== 'down' || e.button !== 0 || e.altKey || e.shiftKey || e.ctrlKey) return false;
    const l = f3dLayer(), ray = TGCam3D.rayAt(F3D.cam, xy[0], xy[1]), hit = TGGL3D.pickHit(l.scene, ray);
    let at;
    if (hit) at = hit.at;
    else { const c = f3dCursor(), n = TGGL3D.qApply(TGCam3D.math.qInv(F3D.cam.rot), [0, 0, 1]), dn = ray.dir[0] * n[0] + ray.dir[1] * n[1] + ray.dir[2] * n[2]; at = Math.abs(dn) > 1e-9 ? [0, 1, 2].map(k => ray.from[k] + ray.dir[k] * ((c[0] - ray.from[0]) * n[0] + (c[1] - ray.from[1]) * n[1] + (c[2] - ray.from[2]) * n[2]) / dn) : c; }
    f3dCursorSet(at, false);
    return true;
  },
  menu() { return [{ label: 'Blender interface', checked: !!(F3D && F3D.ui), run: f3dUiToggle }]; },
});
