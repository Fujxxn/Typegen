/* The 3D Render panel (design mode): a wide panel docked on the right with the rendered (PBR) settings of the selected
   layer, the canvas beside it as the live picture. Any layer: a drawing, a picture, a shape, a text. It edits the layer's
   Volume and the Render modifier after it (app-rendermod.js); a layer without them is offered Add Volume and Render.
   Pages, the same settings as the cards in Properties, only wider:
     Material  layer colours or a base colour, metallic, roughness, emission, thin film (the Render card)
     Lighting  the environment and its area lights (app-render3d.js's rows); a drag on the canvas aims the selected light
     Geometry  extrusion depth, bevel, rotation, perspective (the Volume card)
     Output    tone mapping, exposure, bloom, reflections, ambient occlusion, depth of field, samples
   No presets: every look is made from these settings. Names say what a control does technically. Opened by Window ›
   3D Render and the Render card's Open the 3D Render panel. Data: only what the layers and font.design.world / .render
   hold. Check: node _test/regress/ui.js chromestudio */

const CS = { open: false, el: null, tab: 'look', light: 0, aim: null };
// the layer the panel works on: the selected one with a Volume and a Render card after it (csVol / csRen), else none
const csSel = () => (typeof designSel !== 'undefined' && designSel ? layerById(designSel) : typeof currentLayer === 'function' && designing() ? currentLayer() : null);
const csRunOf = l => { const st = l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : []; for (let i = 0; i < st.length; i++) if (st[i] && st[i].type === 'volume') { const j = volRun(st, i).end - 1; if (st[j] && st[j].type === 'render') return { vol: st[i], ren: st[j] }; } return null; };
const csLayer = () => { const l = csSel(); return l && csRunOf(l) ? l : null; };
const csVol = l => { const r = csRunOf(l); return r ? r.vol : null; };
const csRen = l => { const r = csRunOf(l); return r ? r.ren : null; };
// the selected layer gets a Volume and a Render (one undo step)
function csAddBoth(l) {
  if (!l || stkFull(l, 2)) return;
  checkpoint();
  stkMake(l).push(stkNew('volume', l), stkNew('render', l));
  stkChanged(); renderProps(); draw(); csRefresh();
}
const csRend = () => { const d = font.design; if (!d.render) d.render = TGRender.cleanRender(null); return d.render; };
// a layer's box as { x, y, w, h } (layerBox gives [x0, y0, x1, y1]), or null
const csBox = l => { const b = l && layerBox(l); return b && b.length === 4 && b.every(Number.isFinite) ? { x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] } : null; };

/* ---------------- the panel ---------------- */
function csOpen(tab) {
  if (!designing()) setMode('design');
  if (!CS.el) {
    CS.el = mk('div', { id: 'csStudio', role: 'dialog', 'aria-label': '3D Render' });
    document.body.append(CS.el);
  }
  const was = CS.open;
  CS.open = true;
  csGo(tab || CS.tab || 'look');
  if (!was) csReveal();
}
function csClose() {
  CS.open = false; if (CS.el) { CS.el.remove(); CS.el = null; }
  if (CS.moved && view.x === CS.moved.to) view.x = CS.moved.from;      // (looked at the same place still: back where it was)
  CS.moved = null;
  if (designing()) draw();
}
// the canvas is the panel's picture: a selected layer under the panel is slid out from under it (the zoom stays)
function csReveal() {
  const l = csSel(), b = l && layerBox(l), s = insets();
  if (b && b.every(Number.isFinite)) {
    const x0 = view.x + b[0] * view.z, x1 = view.x + b[2] * view.z, left = s.l + 24, right = cw - s.r - 24;
    if (x1 > right) { const from = view.x; view.x -= x1 - x0 > right - left ? (x0 + x1 - left - right) / 2 : x1 - right; CS.moved = { from, to: view.x }; }
  }
  draw();
}
// the room on the canvas ends at the panel while it is open (new layers, the zoom to fit, the bars)
{ const insets0 = insets; insets = function () { const s = insets0.apply(this, arguments); if (CS.open && CS.el) s.r = Math.max(s.r, cv.getBoundingClientRect().right - CS.el.getBoundingClientRect().left + 12); return s; }; }
function csGo(tab) { CS.tab = tab; csRender(); }
const csTab = csGo;
const csRefresh = () => { if (CS.open) csRender(); };
const CS_TABS = [['look', 'Material', 'Layer colours or a base colour, metallic, roughness, emission, thin film'], ['lights', 'Lighting', 'The environment and its area lights; drag on the layer to aim'],
  ['shape', 'Geometry', 'Extrusion depth, bevel, rotation, perspective'], ['picture', 'Output', 'Tone mapping, exposure, bloom, reflections, depth of field, samples']];
function csRender() {
  if (!CS.el) return;
  const el = CS.el, scroll = el.querySelector('.cs-body') ? el.querySelector('.cs-body').scrollTop : 0;
  const head = mk('div', { className: 'cs-head' }, mk('b', { textContent: '3D Render' }),
    mk('button', { type: 'button', className: 'r3-x', title: 'Close the panel', textContent: '×', onclick: csClose }));
  const tabs = mk('div', { className: 'cs-tabs' }, ...CS_TABS.map(([k, n, t]) => mk('button', { type: 'button', className: 'cs-tab' + (CS.tab === k ? ' on' : ''), textContent: n, title: t, onclick: () => csGo(k) })));
  const body = mk('div', { className: 'cs-body' });
  const l = csLayer(), off = stkGlOff('render');
  if (off) body.append(off);
  if (!l) body.append(mk('div', { className: 'cs-empty' }, mk('p', { textContent: 'Select a layer with Volume and Render modifiers, or add them to the selected layer.' }),
    ...(csSel() ? [mk('button', { type: 'button', className: 'r3-chip on', textContent: 'Add Volume and Render', title: 'Add a Volume and a Render modifier to the selected layer', onclick: () => csAddBoth(csSel()) })] : [])));
  else body.append(...({ look: csPageLook, lights: csPageLights, shape: csPageShape, picture: csPagePicture }[CS.tab] || csPageLook)(l));
  el.replaceChildren(head, tabs, body);
  body.scrollTop = scroll;
  CS.on = csOn();
}
// what the controls on show are bound to; another layer selected, or a step back or forward (the settings are other objects
// then), and they are made again: they went on setting the layer from before
const csOn = () => { const l = csLayer(), d = font.design || {}; return [csSel(), l && csVol(l).v, l && csRen(l).v, d.world, d.render]; };
const csFollow = () => { if (CS.open && !CS.aim && (!CS.on || csOn().some((x, i) => x !== CS.on[i]))) csRender(); };
const csRedo = () => { fxRev++; draw(); csRefresh(); renderProps(); };
function csPageLook(l) { const s = csRen(l); s.v = rmClean(s.v); return volMatRows(s.v, checkpoint, csRedo); }
function csPageLights() {
  const rows = r3WorldRows(rvWorldEdit, checkpoint, csRedo);
  CS.light = Math.min(R3_SEL.get(rvWorldEdit()) ?? 0, rvWorldEdit().panels.length - 1);
  return [mk('div', { className: 'cs-hint', textContent: 'Drag on the layer to aim the selected light: the drag point is the light’s direction.' }), ...rows];
}
function csPageShape(l) {
  const v = csVol(l).v, live = () => { fxRev++; };
  const sl = (title, key, lo, hi, unit) => pSlider('size', title, lo, hi, 1, () => Math.round(v[key]), x => { v[key] = x; live(); }, x => x + unit);
  return [sl('Depth: extrusion, in % of the larger side', 'depth', 0, 200, '%'), sl('Bevel: width, in % of the larger side', 'bevel', 0, 30, '%'), sl('Bevel steps (0: a flat chamfer)', 'round', 0, 8, ''),
    sl('Tilt: rotation about X', 'tilt', -180, 180, '°'), sl('Turn: rotation about Y', 'turn', -180, 180, '°'), sl('Spin: rotation about Z', 'spin', -180, 180, '°'),
    sl('Perspective: 0 orthographic, more a wider lens', 'persp', 0, 100, '%')];
}
function csPagePicture() { return r3RenderRows(csRend, checkpoint, csRedo); }

/* ---------------- aiming a light on the canvas ---------------- */
// While the Lights page is open, a press on the canvas aims the light in hand: where the pointer is round the piece's middle
// is where the light comes from (the middle: straight ahead; the edge of the piece's box: low and from that side). One undo
// step per drag.
function csAimAt(e) {
  const l = csLayer(), b = csBox(l), r = cv.getBoundingClientRect();
  if (!b) return null;
  const px = (e.clientX - r.left - view.x) / view.z, py = (e.clientY - r.top - view.y) / view.z;
  const dx = (px - (b.x + b.w / 2)) / Math.max(b.w / 2, 1e-6), dy = -(py - (b.y + b.h / 2)) / Math.max(b.h / 2, 1e-6), rr = Math.min(1, Math.hypot(dx, dy));
  return r3Dir(Math.atan2(dy, dx) / R3_DEG, 90 - rr * 80);
}
window.addEventListener('pointerdown', e => {
  if (!CS.open || CS.tab !== 'lights' || e.target !== cv || e.button !== 0 || !csLayer()) return;
  const w = rvWorldEdit(), i = Math.min(R3_SEL.get(w) ?? 0, w.panels.length - 1);
  if (i < 0) return;
  e.stopPropagation(); e.preventDefault();
  checkpoint();
  CS.aim = { i, id: e.pointerId };
  const d = csAimAt(e); if (d) w.panels[i].dir = d;
  fxRev++; draw();
}, true);
window.addEventListener('pointermove', e => {
  if (!CS.aim) return;
  e.stopPropagation();
  const d = csAimAt(e); if (d) { rvWorldEdit().panels[CS.aim.i].dir = d; fxRev++; draw(); }
}, true);
window.addEventListener('pointerup', e => { if (!CS.aim) return; e.stopPropagation(); CS.aim = null; csRefresh(); renderProps(); }, true);

/* ---------------- in the app ---------------- */
window.addEventListener('DOMContentLoaded', () => {
  const menu0 = windowMenuItems, mode0 = syncMode;
  windowMenuItems = function () {
    const list = menu0.apply(this, arguments);
    if (designing()) list.splice(Math.max(0, list.indexOf('sep')), 0, { label: '3D Render', checked: CS.open, run: () => (CS.open ? csClose() : csOpen()) });
    return list;
  };
  const props0 = renderProps;
  renderProps = function () { const r = props0.apply(this, arguments); csFollow(); return r; };
  syncMode = function () { const r = mode0.apply(this, arguments); if (CS.open && !designing()) csClose(); return r; };
});
