/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): Blender's 3D view interface inside the frame, kept to
   what keys and menus don't already put on screen: the menus (View, Select, Add, Object), a tool shelf (Select Box,
   Cursor, Move, Rotate, Scale) and the axis ball (click an axis for its view, drag to orbit). Right-click > Blender
   interface hides or shows it (kept in this browser). Shares one scope with the other app files. */

const F3D_UI_KEY = 'typegen.f3d.ui';
// Blender's menus, icons and keys, laid out and drawn as Design mode is (spec 2026-11-24-3d-ui-design-style.md): in the
// 3D mode the menus sit in the options bar (.f3d-bar) and the tools are Design's left tool stack (.f3d-stack); in a frame
// worked inside, menus and tools make one slim row at its top edge (.f3d-row). Flat: solid panels, a plain blue active fill.
const F3D_UI_CSS = `.f3d-ui{user-select:none;color:var(--text)}.f3d-ui svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.f3d-ui button{border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;display:grid;place-items:center;padding:0}
.f3d-bar{display:flex;align-items:center;gap:2px;flex:none;font:500 var(--fs-main)/1 Inter,"Segoe UI",system-ui,sans-serif}
.f3d-bar .f3d-lbl{display:flex;align-items:center;gap:6px;height:22px;padding-right:12px;margin-right:4px;border-right:1px solid var(--border);font-weight:600}
.f3d-bar{flex:1 1 auto}.f3d-bar .f3d-look{display:flex;flex:none;margin:0 0 0 auto}.f3d-bar .f3d-look button{min-height:20px;height:20px;padding:0 9px}.f3d-bar .f3d-look button:not(.on){color:var(--muted)}
.f3d-bar .f3d-hdr{display:flex;align-items:center;gap:2px}
.f3d-bar .f3d-hdr button{height:22px;padding:0 8px;border-radius:5px}.f3d-bar .f3d-hdr button:hover{background:var(--panel-2)}
.f3d-hdr button[data-menu="View"]{margin-left:4px}.f3d-hdr .f3d-mode.on,.f3d-hdr .f3d-selmode button.on{background:var(--accent-fill);color:#fff}
.f3d-hdr .f3d-selmode button{width:24px;padding:0}
.f3d-stack{position:fixed;z-index:12;top:calc(var(--top-h) + 6px);left:calc(var(--dock-l, 12px) - 6px);display:flex;flex-direction:column;align-items:flex-start}
.f3d-stack button{width:30px;height:30px;margin:-1px 0 0;border:1px solid rgba(0,0,0,.55);border-radius:0;background:rgba(48,48,48,.92)}
.f3d-stack button:hover{background:rgba(72,72,72,.95)}.f3d-stack button.on,.f3d-stack button.on:hover{background:var(--accent-fill)}
.f3d-stack button.g-a{margin-top:5px;border-top-left-radius:5px;border-top-right-radius:5px}.f3d-stack button.g-z{border-bottom-left-radius:5px;border-bottom-right-radius:5px}
.f3d-stack button.g-0{margin-top:0}.f3d-stack .sep{display:none}
.f3d-row{position:absolute;z-index:3;display:flex;align-items:center;gap:1px;height:26px;padding:0 3px;background:var(--panel);border:1px solid var(--border);border-radius:6px;font:500 var(--fs-small)/1 Inter,"Segoe UI",system-ui,sans-serif}
.f3d-row button{height:20px;min-width:20px;padding:0 6px;border-radius:4px}.f3d-row button:hover{background:var(--panel-2)}
.f3d-row button.on{background:var(--accent-fill);color:#fff}.f3d-row svg{width:14px;height:14px}
.f3d-row .f3d-tools{display:flex;gap:1px;margin-left:3px;padding-left:4px;border-left:1px solid var(--border)}.f3d-row .f3d-tools button{width:22px;padding:0}
.f3d-row .f3d-tools .sep{width:1px;height:14px;margin:0 3px;background:var(--border)}
.f3d-nav{position:absolute;z-index:3;user-select:none}.f3d-nav canvas{display:block;width:84px;height:84px;cursor:grab;border-radius:50%}.f3d-nav canvas:hover{background:rgba(255,255,255,.06)}`;
const F3D_UI_ICONS = {
  select: '<path d="M3 3h4M3 3v4M13 3H9M13 3v4M3 13h4M3 13V9M13 13H9M13 13V9"/>',
  cursor: '<circle cx="8" cy="8" r="4.5"/><path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3"/>',
  move: '<path d="M8 1.5v13M1.5 8h13M8 1.5L6 3.5M8 1.5l2 2M8 14.5l-2-2M8 14.5l2-2M1.5 8l2-2M1.5 8l2 2M14.5 8l-2-2M14.5 8l-2 2"/>',
  rotate: '<path d="M13 8a5 5 0 1 1-1.5-3.6"/><path d="M11.5 1.8v2.8H8.7"/>',
  scale: '<rect x="2" y="7" width="7" height="7" rx="1"/><path d="M7 2h7v7M14 2L9.5 6.5"/>',
};
// (the 3D mode always has them: its menus live there, nothing else would show them; the switch is for frames only)
const f3dUiOn = () => { if (F3D && F3D.id === M3D_ID) return true; try { return localStorage.getItem(F3D_UI_KEY) !== 'off'; } catch (e) { return true; } };
const f3dSvg = k => `<svg viewBox="0 0 16 16">${F3D_UI_ICONS[k]}</svg>`;
const F3D_TOOLS = [['select', 'Select Box (B)', 'none'], ['cursor', '3D cursor: where new objects go (Shift + right-click)', 'none'], ['move', 'Move (G)', 'move'], ['rotate', 'Rotate (R)', 'rotate'], ['scale', 'Scale (S)', 'scale']];

// (3D keys again first: a menu hangs out over the frame's edge, where the pointer has given the keys to the design. Box Select opened the brush picker)
function f3dKeyAs(code, more = {}) { TGCam3D.setKeyMode('3d'); window.dispatchEvent(new KeyboardEvent('keydown', { code, key: more.key || code, location: code.startsWith('Numpad') ? 3 : 0, bubbles: true, cancelable: true, ...more })); }
function f3dUiTool() {
  if (F3D.tool) return F3D.tool;
  const g = f3dLayer() && f3dLayer().scene.gizmo;
  return g === 'none' ? 'select' : g === 'rotate' ? 'rotate' : g === 'scale' ? 'scale' : 'move';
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
      { label: 'Frame Selected', kbd: 'Num . or Alt .', disabled: !has(), run: () => f3dKeyAs('NumpadDecimal', { key: '.' }) },
      'sep',
      { label: L().scene.inCam ? 'Leave Camera View' : 'Camera', kbd: 'Num 0 or Alt 0', run: () => f3dKeyAs('Numpad0', { key: '0' }) },
      { label: 'Set Camera from View', kbd: 'Ctrl Alt 0', run: () => f3dCameraFromView() },
      { label: F3D.cam.ortho ? 'Perspective' : 'Orthographic', kbd: 'Num 5 or Alt 5', run: () => f3dKeyAs('Numpad5', { key: '5' }) },
      'sep',
      { label: 'Front', inline: 'Views (Alt 1, 3, 7)', kbd: 'Num 1 or Alt 1', run: () => f3dKeyAs('Numpad1', { key: '1' }) },
      { label: 'Right', inline: 'Views (Alt 1, 3, 7)', kbd: 'Num 3 or Alt 3', run: () => f3dKeyAs('Numpad3', { key: '3' }) },
      { label: 'Top', inline: 'Views (Alt 1, 3, 7)', kbd: 'Num 7 or Alt 7', run: () => f3dKeyAs('Numpad7', { key: '7' }) },
      'sep',
      { label: 'Properties', kbd: 'N', checked: !!(layout.props && layout.props.open), run: f3dSideToggle },
      'sep', ...f3dShadingItems(), 'sep',
      ...(F3D.id === M3D_ID ? [] : [{ label: TGCam3D.keyMode() === '3d' ? 'Design keys' : '3D keys', kbd: 'Ctrl Space', run: () => TGCam3D.toggleKeyMode() }]),      // (none in the 3D mode: no design to hand keys to)
      ...(F3D.id === M3D_ID ? [] : ['sep', { label: 'Hide menus and tools', hint: 'Right-click the frame › Menus and tools brings them back', run: f3dUiToggle }]),
    ],
    Select: () => [
      { label: 'All', kbd: 'A', run: () => { F3D.sel = new Set(L().scene.objects.filter(o => !o.hidden).map(o => o.id)); f3dChanged(false); } },
      { label: 'None', kbd: 'Alt A', run: () => { F3D.sel.clear(); F3D.active = null; f3dChanged(false); } },
      { label: 'Invert', kbd: 'Ctrl I', run: f3dInvertSel },
      { label: 'Box Select', kbd: 'B', run: () => f3dKeyAs('KeyB', { key: 'b' }) },
    ],
    Add: () => [...TGGL3D.SHAPES.map(type => ({ label: TGGL3D.SHAPE_NAMES[type], run: () => f3dAdd(type) })), 'sep', ...f3dAddMore()],
    Object: () => [
      { label: 'Duplicate', inline: 'Edit', kbd: 'Shift D', disabled: !has(), run: () => { if (f3dDuplicate()) f3dModalStart('move', true); } },
      { label: 'Delete', inline: 'Edit', kbd: 'X', danger: true, disabled: !has(), run: f3dDelete },
      'sep',
      ...(typeof f3dJoin === 'function' ? [
        { label: 'Join', kbd: 'Ctrl J', disabled: f3dSelObjs().length < 2, run: f3dJoin },
        { label: 'Apply', kbd: 'Ctrl A', more: true, disabled: !has(), run: f3dApplyMenu },
        { label: 'Set Origin', more: true, disabled: !has(), run: () => f3dOriginMenu() },
        { label: 'Convert to Mesh', disabled: !has(), run: f3dConvert },
        'sep'] : []),
      ...(typeof f3mMenu === 'function' ? [{ label: 'Add Modifier', more: true, disabled: !has(), run: () => f3mMenu() }, 'sep'] : []),
      ...f3dMenuMore().filter(it => it === 'sep' || !/Sidebar/.test(it.label)),
      'sep',
      { label: 'Export scene as .glb…', run: f3dExportGLB },
      ...f3dPlugAll('objectMenu'),      // (e.g. the 3D mode's Place in design / Open in 3D mode: app-mode3d.js)
    ],
    ...Object.assign({}, ...f3dPlugAll('headerMenus')),      // (a plugin's own menu: { name: () => items }, e.g. Photo Floor)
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
  const host = F3D.id === M3D_ID;      // (the 3D mode: Design's places; a frame: one row at its top edge)
  const hdr = shield(mk('div', { className: host ? 'f3d-hdr' : 'f3d-ui f3d-row f3d-hdr' }));
  for (const name of Object.keys(menus)) { const b = mk('button', { type: 'button', textContent: name }); b.dataset.menu = name; b.onclick = () => f3dUiPop(b, f3dUiMenus()[name]()); hdr.append(b); }
  const shelf = shield(mk(host ? 'div' : 'span', { className: host ? 'f3d-ui f3d-stack' : 'f3d-tools' }));
  const toolBtns = F3D_TOOLS.map(([k, label]) => { const b = mk('button', { type: 'button', title: label, innerHTML: f3dSvg(k) }); b.dataset.tool = k; b.onclick = () => f3dUiSetTool(k); return b; });
  toolBtns[0].className = 'g-a g-0'; toolBtns[1].className = 'g-z'; toolBtns[2].className = 'g-a'; toolBtns[4].className = 'g-z';      // (two groups, as Design's tools)
  shelf.append(...toolBtns.slice(0, 2), mk('span', { className: 'sep' }), ...toolBtns.slice(2));
  const nav = shield(mk('div', { className: 'f3d-nav' })), ball = mk('canvas', { title: 'Click an axis for its view; drag to orbit' });
  nav.append(ball); f3dUiBall(ball);
  let bar = null, look = null;
  if (host) {      // the options bar: "3D" as Design names its tool, then the mode and menus; the tools where Design's sit
    bar = mk('div', { className: 'f3d-ui f3d-bar' }, [mk('span', { className: 'f3d-lbl', innerHTML: '<svg viewBox="0 0 16 16"><path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5z"/><path d="M2.5 5 8 8.2 13.5 5M8 8.2v6"/></svg><span>3D</span>' }), hdr]);
    // the looks at the right end, as Blender has them: Rendered was the last thing in the View menu
    look = shield(mk('div', { className: 'f3d-look seg' }));
    look.setAttribute('role', 'group'); look.setAttribute('aria-label', 'Shading');
    for (const it of f3dShadingItems()) { const b = mk('button', { type: 'button', textContent: it.short || it.label, title: it.label + (it.kbd ? ` (${it.kbd})` : '') + (it.hint ? '\n' + it.hint : '') }); b.onclick = () => f3dShadingItems().find(x => x.label === it.label).run(); look.append(b); }
    bar.append(look);
    $('#optBar').append(bar); cv.parentElement.append(shelf); F3D.el.append(nav);
  } else { hdr.append(shelf); F3D.el.append(hdr, nav); }
  F3D.ui = { hdr, shelf, nav, ball, toolBtns, bar, look };
  if (host) syncOptRoom();      // (the options bar shows now that it holds the 3D menus; the view starts under it)
  f3dUiSync();
}
function f3dUiDrop() { if (F3D && F3D.ui) { for (const k of ['bar', 'hdr', 'shelf', 'nav']) if (F3D.ui[k]) F3D.ui[k].remove(); F3D.ui = null; syncOptRoom(); } }
function f3dUiToggle() {
  try { localStorage.setItem(F3D_UI_KEY, f3dUiOn() ? 'off' : 'on'); } catch (e) { }
  if (f3dUiOn()) f3dUiBuild(); else f3dUiDrop();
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
  const w = F3D.el.clientWidth, h = F3D.el.clientHeight;
  if (u.bar) {      // the 3D mode: the bar and the tool stack stay put (CSS); the ball in the view's top-right corner
    Object.assign(u.nav.style, { right: '8px', top: '8px', display: '' });
  } else {      // a frame: one row along its top edge, the ball under it on the right
    const showRow = w >= 260 && h >= 120, below = showRow ? 38 : 8;
    u.hdr.style.display = showRow ? '' : 'none';
    u.nav.style.display = w >= 180 && h >= below + 90 ? '' : 'none';
    Object.assign(u.hdr.style, { left: '6px', top: '6px' });
    Object.assign(u.nav.style, { right: '8px', top: below + 'px' });
  }
  if (u.look) f3dShadingItems().forEach((it, i) => { const b = u.look.children[i]; b.classList.toggle('on', it.checked); b.setAttribute('aria-pressed', it.checked ? 'true' : 'false'); });
  const t = f3dUiTool();
  for (const b of u.toolBtns) b.classList.toggle('on', b.dataset.tool === t);
  f3dBallDraw();
}

F3D_PLUGINS.unshift({
  enter() { F3D.tool = null; f3dUiBuild(); F3D.uiObs = new MutationObserver(() => f3dUiSync()); F3D.uiObs.observe(F3D.el, { childList: true }); },
  leave(f) {      // (the 3D mode's bar and tool stack live outside the view: in the options bar and over the canvas)
    if (f && f.uiObs) f.uiObs.disconnect();
    if (f && f.ui) { for (const k of ['bar', 'hdr', 'shelf', 'nav']) if (f.ui[k]) f.ui[k].remove(); const had = !!f.ui.bar; f.ui = null; if (had) syncOptRoom(); }
  },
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
  menu() { return F3D && F3D.id === M3D_ID ? [] : [{ label: 'Menus and tools', checked: !!(F3D && F3D.ui), run: f3dUiToggle }]; },
});
