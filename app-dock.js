/* Typegen app: windows (the panels): float anywhere, dock in a column on the left or right edge, stack several in a
   column and group them as tabs; resize columns, stacks and floating windows; window layouts (presets and saved ones).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- windows ---------------- */
// layout[id]: { open, x, y, w, h, dock } for every panel (#p-<id>). x, y, w, h are its floating place and size (w, h
// only once resized by hand); dock is 'left' / 'right' while it sits in a column (kept from docks, for older code).
// docks.left / docks.right: { w, slots }. A slot is one place in the column: { ids, active, f } - the windows that share
// it as tabs, the one in front, and its share of the column's height. Saved together under UI_KEY.

const BAR_H = 32;                       // the menu bar's height (--bar-h in styles.css)
// Photoshop's places, Figma's look: the options bar under the menu bar, the dock columns flush with the window edges
// (no gaps, no cards: hairlines between windows). --top-h / --tool-w in CSS. The tools float over the canvas (Blender's
// viewport toolbar, app-ui.js: toolsAt is 'left' or 'bottom'), so they take no room: TOOL_W is 0.
const OPT_H = 31, TOOL_W = 0;       // (Photoshop 2022: a 31 px options bar)
let TOP_H = BAR_H + OPT_H;              // where the canvas, tools and columns start: under the options bar, or under the menu bar while that bar is empty (syncOptRoom)
const UI_KEY = 'typegen.ui.v3', UI_KEY_OLD = 'typegen.ui.v2', LAYOUTS_KEY = 'typegen.layouts.v1';
const PANEL_IDS = [...document.querySelectorAll('.panel[id^="p-"]')].map(p => p.id.slice(2));
const DESIGN_ONLY = new Set(['layers', 'props', 'colours']);
const FLOAT_ONLY = new Set([]);         // (every window docks)
const DOCK_GAP = 0, SLOT_HEAD = 26, STATUS_H = 24;
const MIN_COL = 180, MIN_CANVAS = 300, MIN_SLOT = SLOT_HEAD + 64;     // a column, the canvas left between the columns, an open place
// a column's width on screen: what was set, but never so wide that the canvas gets narrower than MIN_CANVAS
function colW(side) {
  const both = columnSlots('left').length > 0 && columnSlots('right').length > 0, room = innerWidth - TOOL_W - MIN_CANVAS;
  return Math.round(clamp(docks[side].w, MIN_COL, Math.max(MIN_COL, both ? room / 2 : room)));
}
// heights of the shown places in a column. A folded place is its header; when the open ones do not all fit, the lowest
// fold first (never the one opened last, never the top one); rounding goes to the last open place, so the column is exact.
let lastOpened = null;
// the least an open place needs to show its window's content (Colours: the swatches; Layers: a few rows)
const PANEL_MIN = { colours: 290, layers: 130, props: 150, glyphs: 200, style: 170, material: 190, brush: 280 };
const LAYERS_WANT = 390;                 // Layers with twelve rows (see slotHeights)
const PANEL_FIT = new Set(['colours']);      // content of one size: exactly its minimum, never stretched
// how much a window is needed while working (higher stays open longer when a column runs out of room)
const PANEL_RANK = { props: 5, layers: 5, glyphs: 5, style: 4, brush: 4, material: 3, preview: 3, colours: 2, brain: 1 };
// a fixed-size window's real content height (header + body), measured while it shows; the guess above until then
// A fixed-size window's content height, by column width. Measured only after layout has put the window at its real
// width (end of applyPanels, and when its content is drawn); layout itself only reads what was measured, so one layout
// never measures a window at the width it is about to leave. A new size lays out once more on the next frame.
const fitH = {}, fitW = {};
function measureFit(id) {
  const el = panelEl(id), body = el && el.querySelector(':scope > .panel-body');
  if (!el || el.hidden || !body || !body.offsetHeight) return;      // (folded or hidden: nothing to measure)
  // the content's own height (top of the body to the end of its last item, plus padding); not scrollHeight, which is
  // never less than the window's current height and would lock a stretched window at its stretched size
  const last = body.lastElementChild, br = body.getBoundingClientRect(), pad = parseFloat(getComputedStyle(body).paddingBottom) || 0;
  const inner = last ? last.getBoundingClientRect().bottom - br.top + body.scrollTop + pad : body.scrollHeight;
  const h = Math.ceil(el.querySelector(':scope > .panel-head').offsetHeight + inner + 2), w = Math.round(el.offsetWidth);
  const was = fitW[id] === w ? fitH[id] : undefined;
  fitH[id] = h; fitW[id] = w;
  if (was === undefined || Math.abs(was - h) > 2) layoutSoon();      // (first measure at this width, or the content changed)
}
let layoutRaf = 0;
function layoutSoon() { if (!layoutRaf) layoutRaf = requestAnimationFrame(() => { layoutRaf = 0; applyPanels(); }); }
// what layout uses: the height measured at this width, else the guess
function contentH(id, w) {
  if (fitH[id] && fitW[id] === Math.round(w)) return fitH[id];
  return PANEL_MIN[id] || MIN_SLOT;      // (not measured at this width yet: the guess; it opens, is measured, and the next frame is exact)
}
const contentKnown = (id, w) => !!fitH[id] && fitW[id] === Math.round(w);
// tight: a place shared as tabs asks for the tab in front alone (a short column: at 200 % browser zoom Layers was folded away for
// Colours, a tab behind Properties)
const slotMin = (c, w, tight) => { const id = c.vis.includes(c.slot.active) ? c.slot.active : c.vis[0]; return Math.max(MIN_SLOT, fitsAlone(c) ? contentH(id, w) : Math.max(0, ...(tight ? [id] : c.slot.ids.filter(shownIn)).map(i => PANEL_MIN[i] || 0))); };
// a place takes its window's fixed size only when that window is alone in it: a place shared as tabs keeps one height whichever tab is in front (or lifted)
const fitsAlone = c => c.slot.ids.length === 1 && PANEL_FIT.has(c.slot.ids[0]);
// Every open place gets its minimum first; only the room left over is shared by the places' weights (f), so no window
// is squeezed below its content and the column still adds up exactly.
// A window with nothing to show (Properties of a layer that has no settings there) folds to its header, and its
// height goes to the places round it; it opens again by itself when there is something (emptyPanels, renderProps).
const emptyPanels = new Set();
const slotEmpty = c => emptyPanels.has(c.vis.includes(c.slot.active) ? c.slot.active : c.vis[0]);
function slotHeights(cols, total, w = 0) {
  const open = cols.map(c => !c.slot.folded && !slotEmpty(c));
  let tight = false;
  const mins = () => cols.map((c, k) => open[k] ? slotMin(c, w, tight) : SLOT_HEAD);
  const sum = a => a.reduce((x, y) => x + y, 0);
  tight = sum(mins()) > total;
  // when they do not all fit, the least needed fold first (Colours before Layers and Properties), lowest first among
  // equals; never the one opened last, never the last one open
  const rank = cols.map((c, k) => ({ k, p: PANEL_RANK[placedIds(c)[0] || c.vis[0]] || 2 })).sort((a, b) => a.p - b.p || b.k - a.k);
  for (const { k } of rank) {
    if (sum(mins()) <= total) break;
    if (open[k] && cols[k].slot !== lastOpened && open.filter(Boolean).length > 1) open[k] = false;
  }
  // a window whose content has one size (Colours) takes exactly that; the room left goes to the ones that grow
  const fits = cols.map((c, k) => open[k] && fitsAlone(c));
  if (!fits.some((f, k) => open[k] && !f)) fits.fill(false);          // (all fixed: they share as usual)
  const m = mins(), extra = Math.max(0, total - sum(m)), sumF = cols.reduce((a, c, k) => a + (open[k] && !fits[k] ? c.slot.f : 0), 0) || 1;
  const hs = cols.map((c, k) => m[k] + (open[k] && !fits[k] ? Math.floor(extra * c.slot.f / sumF) : 0));
  // as a layout comes (auto: nobody has moved the divider), Layers shows a dozen rows before the window above it grows
  const ly = cols.findIndex((c, k) => open[k] && !fits[k] && c.slot.auto && c.slot.ids.includes('layers'));
  if (ly >= 0) for (let k = 0; k < cols.length; k++) if (k !== ly && open[k] && !fits[k] && cols[k].slot.auto) { const d = clamp(LAYERS_WANT - hs[ly], 0, hs[k] - m[k]); hs[k] -= d; hs[ly] += d; }
  const grow = open.map((o, k) => o && !fits[k]), last = grow.lastIndexOf(true) >= 0 ? grow.lastIndexOf(true) : open.lastIndexOf(true), diff = total - sum(hs);
  if (last >= 0) hs[last] = Math.max(SLOT_HEAD, hs[last] + diff);
  return { hs, open, mins: m };
}
const freshPanels = () => ({
  glyphs: { open: false, x: 80, y: 80 }, style: { open: false, x: 400, y: 80 }, preview: { open: false, x: 16, y: -1 },
  brush: { open: false, x: 70, y: 70 }, material: { open: false, x: 16, y: 110 },
  layers: { open: true, x: 400, y: 70 }, props: { open: true, x: 400, y: 300 }, colours: { open: true, x: 400, y: 120 },
});
// the layouts Window > Layout offers; a saved one is a copy of { panels, docks }
const LAYOUT_PRESETS = {
  // Design: two places, not three. Properties, Colours and Material share the top one as tabs (one is read at a time), Layers has the bottom
  Design: { open: ['colours', 'props', 'layers'], docks: { left: [], right: [['props', 'colours'], ['layers']] }, f: { right: [1, 1.5] } },
  Font: { open: ['glyphs', 'style', 'preview'], docks: { left: [['glyphs']], right: [['style'], ['preview']] }, f: { right: [1.3, 1] } },
  Lettering: { open: ['material'], docks: { left: [], right: [['material']] } },
  '3D': { open: ['props'], docks: { left: [], right: [['props']] } },      // (the 3D mode: Properties holds the scene's sections)
  Photoshop: { open: ['colours', 'props', 'layers', 'glyphs'], docks: { left: [], right: [['colours'], ['props'], ['layers', 'glyphs']] }, f: { right: [0.62, 1.6, 1.1] } },
  Minimal: { open: [], docks: { left: [], right: [] } },
};
let docks = { left: { w: 224, slots: [] }, right: { w: 232, slots: [] } };
const layout = freshPanels();
for (const id of PANEL_IDS) if (!layout[id]) layout[id] = { open: false, x: 120, y: 90 };
function presetDocks(name) {
  const p = LAYOUT_PRESETS[name], d = { left: { w: docks.left.w, slots: [] }, right: { w: docks.right.w, slots: [] } };
  for (const side of ['left', 'right']) d[side].slots = p.docks[side].map((ids, i) => ({ ids: ids.slice(), active: ids[0], f: (p.f && p.f[side] && p.f[side][i]) || 1, auto: true }));
  return d;
}
docks = presetDocks('Design');
docks.left.slots.push({ ids: ['glyphs'], active: 'glyphs', f: 1 });
docks.right.slots.push({ ids: ['style'], active: 'style', f: 1 });
try {
  const saved = JSON.parse(localStorage.getItem(UI_KEY));
  if (saved && saved.panels && saved.docks) { for (const id in layout) Object.assign(layout[id], saved.panels[id]); docks = cleanDocks(saved.docks) || docks; if (!saved.panels.colours) { layout.colours.open = true; docks.right.slots.unshift({ ids: ['colours'], active: 'colours', f: 0.85 }); } }      // (a layout from before Colours: it goes on top of the right column, once)
  else {                                 // the one-window-per-edge layout before: keep what was open and where it floated
    const old = JSON.parse(localStorage.getItem(UI_KEY_OLD));
    if (old) for (const id in layout) if (old[id]) { const o = old[id]; Object.assign(layout[id], { open: !!o.open, x: o.x, y: o.y }); }
  }
} catch (e) { /* the default layout */ }
// Once, for a layout saved before the right column was tidied: Colours, alone in its own place above Properties, joins
// Properties as a tab (three stacked windows left each too little room). Any layout arranged after this is left as it is.
try {
  if (!localStorage.getItem('typegen.ui.tidy1')) {
    localStorage.setItem('typegen.ui.tidy1', '1');
    const rs = docks.right.slots, ci = rs.findIndex(s => s.ids.length === 1 && s.ids[0] === 'colours'), pr = rs.find(s => s.ids.includes('props'));
    if (ci >= 0 && pr) { pr.ids.splice(pr.ids.indexOf('props') + 1, 0, 'colours'); pr.active = 'props'; pr.f = Math.max(pr.f, 1.35); rs.splice(ci, 1); }
  }
} catch (e) { /* storage off: the layout as it is */ }
// Once, when the windows were made smaller (type, rows, icons): columns saved at the old sizes narrow by the same share,
// so the smaller windows also take less of the screen. A width set by hand after this is kept.
try {
  if (!localStorage.getItem('typegen.ui.small1')) {
    localStorage.setItem('typegen.ui.small1', '1');
    for (const side of ['left', 'right']) docks[side].w = Math.max(180, Math.round(docks[side].w * 0.86));
  }
} catch (e) { /* storage off */ }
function cleanDocks(d) {
  if (!d || typeof d !== 'object') return null;
  const seen = new Set(), out = {};
  for (const side of ['left', 'right']) {
    const c = d[side] || {};
    out[side] = { w: clamp(+c.w || 232, 180, 560), slots: [] };
    for (const s of Array.isArray(c.slots) ? c.slots : []) {
      const ids = (Array.isArray(s.ids) ? s.ids : []).filter(id => layout[id] && !seen.has(id) && !FLOAT_ONLY.has(id));
      ids.forEach(id => seen.add(id));
      if (ids.length) out[side].slots.push({ ids, active: ids.includes(s.active) ? s.active : ids[0], f: clamp(+s.f || 1, 0.15, 8), folded: !!s.folded, ...(s.auto === true ? { auto: true } : {}) });
    }
  }
  return out;
}
const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({ panels: layout, docks, modeOpen })); } catch (e) { /* ignore */ } };

const panelEl = id => $('#p-' + id);
// (the Material window is Lettering's: in Design a layer's material is one of its Effects, in Properties)
// which windows a mode has, and its default window layout: each mode's `windows` and `preset` hooks (app-modes.js):
// Material in Lettering; Layers, Properties, Colours in Design; Properties only in 3D (its entry: app-mode3d.js)
defineMode('design', { windows: id => id !== 'material', preset: () => 'Design' });
defineMode('font', { windows: id => id !== 'material' && !DESIGN_ONLY.has(id), preset: () => 'Font' });
defineMode('lettering', { windows: id => id === 'material' || !DESIGN_ONLY.has(id), preset: () => 'Lettering' });
const winAvailableIn = (id, m) => modeHookIn(m, 'windows', id);
const available = id => winAvailableIn(id, font.mode);
const shownIn = id => layout[id].open && available(id);
let peek = false;                       // glyph picker shown temporarily in the centre of the screen
function slotOf(id) {
  for (const side of ['left', 'right']) { const i = docks[side].slots.findIndex(s => s.ids.includes(id)); if (i >= 0) return { side, i, slot: docks[side].slots[i] }; }
  return null;
}
function undock(id) {
  const at = slotOf(id);
  if (!at) return;
  at.slot.ids = at.slot.ids.filter(x => x !== id);
  if (!at.slot.ids.length) docks[at.side].slots.splice(at.i, 1);
  else if (at.slot.active === id) at.slot.active = at.slot.ids[0];
}
// side, index: a new place in that column at index; tabWith: join that slot's tabs
function dockPanel(id, side, index, tabWith) {
  undock(id);
  if (tabWith) { tabWith.ids.push(id); tabWith.active = id; return; }
  const slots = docks[side].slots;
  slots.splice(clamp(index, 0, slots.length), 0, { ids: [id], active: id, f: 1 });
}
const panelName = id => { const t = panelEl(id).querySelector('.p-title'); return (t && (t.dataset.label || t.getAttribute('aria-label') || (t.querySelector('.sr') || t).textContent) || id).trim(); };

/* ----- placing every window ----- */
let slotRects = [];                     // [{ side, i, slot, rect }] of the docked places on screen (drop targets)
let lifted = null;                      // the docked window being dragged: its place stays (a ghost) until it is dropped
const ghost = document.createElement('div');
ghost.id = 'dockGhost'; ghost.hidden = true;
document.body.append(ghost);
let applying = false;
function columnSlots(side) { return docks[side].slots.map((slot, i) => ({ slot, i, vis: slot.ids.filter(shownIn) })).filter(v => v.vis.length); }
const placedIds = c => c.vis.filter(id => id !== lifted);      // the windows a place really shows (not one being dragged out)
function applyPanels() {
  applying = true;
  slotRects = [];
  ghost.hidden = true;
  const placed = new Set();
  for (const id of PANEL_IDS) renderTabs(panelEl(id), null);      // (tabs are drawn again below, only where a place shows several)
  for (const side of ['left', 'right']) {
    const cols = columnSlots(side), w = colW(side), x = side === 'left' ? TOOL_W : innerWidth - w;
    const top = TOP_H, { hs, open, mins } = slotHeights(cols, Math.max(SLOT_HEAD, innerHeight - top), w);
    let y = top;
    cols.forEach((c, k) => {
      const h = hs[k], shows = placedIds(c);
      const active = shows.includes(c.slot.active) ? c.slot.active : shows[0];      // (undefined: only the lifted window was here)
      if (active) c.slot.active = active;
      if (!shows.length) Object.assign(ghost.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }), ghost.hidden = false;
      for (const id of c.slot.ids) {
        if (id === lifted) continue;      // (floats under the pointer: placed below with the floating windows)
        const el = panelEl(id);
        placed.add(id);
        el.hidden = id !== active || !shownIn(id);
        el.classList.toggle('dock-left', side === 'left'); el.classList.toggle('dock-right', side === 'right');
        el.classList.remove('peek', 'floating');
        el.classList.toggle('dock-below', k > 0);      // (a hairline above it, not a gap)
        el.classList.toggle('collapsed', !open[k]);
        el.style.zIndex = '';
        if (id === active) Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', maxHeight: '', maxWidth: '' });      // (a limit set while it floated goes)
        renderTabs(el, id === active && shows.length > 1 ? shows : null, active, c.slot);      // (on the window in front only)
      }
      slotRects.push({ side, i: c.i, slot: c.slot, open: open[k], min: mins[k], rect: { left: x, top: y, width: w, height: h } });
      y += h + DOCK_GAP;
    });
  }
  for (const id of PANEL_IDS) {
    if (placed.has(id)) continue;
    if (slotOf(id) && id !== lifted) { const el = panelEl(id); el.hidden = true; el.classList.remove('peek', 'floating'); continue; }      // docked, its place not shown
    const st = layout[id], el = panelEl(id), isPeek = id === 'glyphs' && peek;
    el.hidden = !(shownIn(id) || isPeek);
    el.classList.remove('dock-left', 'dock-right');
    el.classList.toggle('peek', isPeek);
    el.classList.toggle('floating', !isPeek);
    renderTabs(el, null);
    if (isPeek) { Object.assign(el.style, { left: '', top: '', width: '', height: '' }); continue; }
    if (st.y < 0 && !el.hidden) { st.y = innerHeight - 290; st.x = Math.max(st.x, insets().l + 4); }     // (first placed: clear of the toolbar, the status strip and the left docks)
    const fw = st.w ? Math.min(st.w, innerWidth - 16) : 0, fh = st.h ? Math.min(st.h, innerHeight - TOP_H - 8) : 0;
    el.classList.toggle('collapsed', !!st.folded);
    // the whole window stays between the options bar and the status bar: pulled up if it would run past the bottom,
    // and never taller than the room below its top
    const floor = innerHeight - STATUS_H - 4;
    let top = clamp(st.y, TOP_H + 2, floor - SLOT_HEAD);
    if (fh && !st.folded && top + fh > floor) top = Math.max(TOP_H + 2, floor - fh);
    Object.assign(el.style, { left: clamp(st.x, 0, innerWidth - Math.min(fw || 256, 140)) + 'px', top: top + 'px',
      width: fw ? fw + 'px' : '', height: fh && !st.folded ? Math.min(fh, floor - top) + 'px' : '', maxHeight: (floor - top) + 'px',
      zIndex: String(15 + Math.max(0, zOrder.indexOf(id))) });
  }
  for (const id in layout) layout[id].dock = slotOf(id)?.side || null;
  for (const id of PANEL_IDS) panelEl(id).classList.toggle('active-win', id === activeWin && !panelEl(id).hidden);
  const ins = insets();
  document.body.style.setProperty('--dock-l', ins.l + 'px');
  document.body.style.setProperty('--dock-r', ins.r + 'px');
  syncToolRoom();
  placeSplitters();
  for (const id of PANEL_FIT) measureFit(id);      // (measured now it sits at its real width: a new size lays out again next frame)
  $('#styleBtn').classList.toggle('on', shownIn('style'));
  $('#previewBtn').classList.toggle('on', shownIn('preview'));
  $('#glyphChip').classList.toggle('on', layout.glyphs.open || peek);
  $('#pinBtn').classList.toggle('on', layout.glyphs.open);
  $('#procBtn').classList.toggle('on', !!(brushId() && BR.processorOf(brushId()).length));      // (lit while the brush in hand has Processor nodes)
  $('#dLayers').classList.toggle('on', layout.layers.open);
  $('#pinBtn').title = layout.glyphs.open ? 'Close panel' : 'Keep open as a panel';
  applying = false;
}
// tabs in the header of the window in front, when a place holds more than one window
function renderTabs(el, ids, active, slot) {
  let bar = el.querySelector(':scope > .panel-head > .p-tabs');
  el.classList.toggle('tabbed', !!ids);
  if (!ids) { if (bar) bar.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.className = 'p-tabs'; bar.setAttribute('role', 'tablist'); el.querySelector('.panel-head').prepend(bar); }
  bar.replaceChildren(...ids.map(id => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'p-tab' + (id === active ? ' on' : ''); b.dataset.tabId = id; b.textContent = panelName(id); b.title = panelName(id) + ' (drag out to undock)';
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', id === active ? 'true' : 'false'); b.setAttribute('aria-controls', 'p-' + id);
    b.onclick = () => { if (b._dragged) return; slot.active = id; applyPanels(); saveUI(); afterShow(id); };
    const n = typeof panelBadge === 'function' ? panelBadge(id) : '';
    if (n) b.append(Object.assign(document.createElement('span'), { className: 'p-tab-n', textContent: n }));
    return b;
  }));
}

// Space on the canvas the dock columns cover, so the glyph frame centres in what is left.
function insets() {
  const l = TOOL_W + (columnSlots('left').length ? colW('left') : 0) + 12, r = (columnSlots('right').length ? colW('right') : 0) + 12;
  return { l, r, t: TOP_H + (designing() && ui.rulers ? 18 : 0) + 16, b: STATUS_H + 16 };
}

// the middle of the canvas that can be seen, between the windows: in px, and in the drawing's units (where a new thing lands)
function viewMidPx() { const s = insets(); return [(s.l + cw - s.r) / 2, (s.t + chh - s.b) / 2]; }
function viewMid() { const [x, y] = viewMidPx(); return [(x - view.x) / view.z, (y - view.y) / view.z]; }

// (the view is fitted again only while it is the app's own: a window opened in the middle of work left the zoom somewhere else)
function relayout() { applyPanels(); saveUI(); if (!view.user) fitView(); draw(); drawPreview(); }
function afterShow(id) {
  if (id === 'brush') nodeUI.refresh();
  if (id === 'brain') brainRender();
  if (id === 'layers' || id === 'props') renderLayers();
  if (id === 'colours') renderColours();
  if (id === 'material') syncMaterial();
}
// open, but behind another tab or folded away: asked for, it comes to the front (and only one that shows is closed)
const winBehind = id => { const at = shownIn(id) && slotOf(id); return !!at && (panelEl(id).hidden || !!at.slot.folded); };
function togglePanel(id, open = !layout[id].open || winBehind(id)) {
  if (layout[id].open === open && !(open && winBehind(id))) return;
  layout[id].open = open;
  if (id === 'glyphs') peek = false;
  if (open) for (const n of [modePreset(font.mode), 'Font', 'Lettering']) if (homeless(id)) dockLikePreset(n, [id]);      // (Preview in Design: as in Font, not over the other windows)
  if (open) { const at = slotOf(id); if (at) { at.slot.active = id; at.slot.folded = false; lastOpened = at.slot; } layout[id].folded = false; }      // (a tab brought to the front, unfolded)
  relayout();
  if (open) afterShow(id);
}
function setPeek(on) {
  if (peek === on || layout.glyphs.open) return;
  peek = on;
  applyPanels();
  if (on) tiles.get(curCp)?.scrollIntoView({ block: 'nearest' });
}

/* ----- moving windows: drag a header (or a tab) to float it, to a screen edge to dock it, onto a docked window to stack or tab ----- */
// Drop targets: within 48 px of an edge -> a new place in that column (above the place under the pointer, or last);
// a docked window's header -> its tabs; the upper / lower half of a docked window -> a new place above / below it.
function dropTarget(px, py, id) {
  const hint = r => r;
  if (px < TOOL_W + 48 || px > innerWidth - 48) {
    const side = px < TOOL_W + 48 ? 'left' : 'right', rs = slotRects.filter(s => s.side === side);
    const k = rs.findIndex(s => py < s.rect.top + s.rect.height / 2);
    const index = k < 0 ? docks[side].slots.length : rs[k].i;
    const w = colW(side), x = side === 'left' ? TOOL_W : innerWidth - w;
    const r = rs.length ? (k < 0 ? { left: x, top: rs[rs.length - 1].rect.top + rs[rs.length - 1].rect.height - 40, width: w, height: 40 } : { left: x, top: rs[k].rect.top, width: w, height: 40 })
      : { left: x, top: TOP_H, width: w, height: innerHeight - TOP_H };
    return { side, index, rect: hint(r) };
  }
  for (const s of slotRects) {
    const r = s.rect;
    if (px < r.left || px > r.left + r.width || py < r.top || py > r.top + r.height) continue;
    if (s.slot.ids.includes(id) && s.slot.ids.length === 1) return { home: true, rect: r };      // (its own place: it goes back)
    if (py < r.top + SLOT_HEAD) return { tabWith: s.slot, side: s.side, rect: r };
    const above = py < r.top + r.height / 2;
    return { side: s.side, index: s.i + (above ? 0 : 1), rect: { left: r.left, top: above ? r.top : r.top + r.height / 2, width: r.width, height: r.height / 2 } };
  }
  return null;
}
function startWindowDrag(e, id, handle) {
  const el = panelEl(id), st = layout[id];
  const r0 = el.getBoundingClientRect();
  let ox = e.clientX - r0.left, oy = e.clientY - r0.top;
  const sx = e.clientX, sy = e.clientY, hint = $('#dockHint');
  let moved = false, target = null;
  const before = { docks: JSON.stringify(docks), x: st.x, y: st.y, open: st.open };      // (Escape restores this)
  focusWindow(id);
  try { handle.setPointerCapture(e.pointerId); } catch (er) { /* (a synthetic pointer) */ }
  const esc = ev => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault(); ev.stopPropagation();
    docks = cleanDocks(JSON.parse(before.docks)) || docks; st.x = before.x; st.y = before.y;
    target = null; moved = false; lifted = null;
    finish();
    el.classList.remove('dragging'); hint.hidden = true; document.body.classList.remove('win-dragging');
    relayout(); afterShow(id);
  };
  document.addEventListener('keydown', esc, true);
  const pid = e.pointerId;
  const move = ev => {
    if (ev.pointerId !== pid) return;
    if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
    if (!moved) {
      moved = true;
      if (handle.dataset.tabId) handle._dragged = true;
      if (id === 'glyphs' && peek) { peek = false; st.open = true; }
      if (slotOf(id)) lifted = id; else undock(id);      // a docked window lifts out; its place waits (nothing re-flows)
      el.classList.add('dragging');
      document.body.classList.add('win-dragging');
      applyPanels();
      const w = el.offsetWidth;
      if (ox > w - 24) ox = Math.min(w / 2, 120);
      oy = Math.min(oy, 16);
    }
    st.x = ev.clientX - ox; st.y = ev.clientY - oy;
    target = FLOAT_ONLY.has(id) ? null : dropTarget(ev.clientX, ev.clientY, id);
    hint.hidden = !target;
    hint.className = target && target.tabWith ? 'tab' : target && target.home ? 'home' : '';
    if (target) Object.assign(hint.style, { left: target.rect.left + 'px', top: target.rect.top + 'px', width: target.rect.width + 'px', height: target.rect.height + 'px', right: 'auto', bottom: 'auto' });
    applyPanels();
  };
  const finish = () => {
    document.removeEventListener('pointermove', move, true);
    document.removeEventListener('pointerup', up, true);
    document.removeEventListener('pointercancel', up, true);
    document.removeEventListener('keydown', esc, true);
    setTimeout(() => { handle._dragged = false; });
  };
  const up = ev => {
    if (ev && ev.pointerId !== undefined && ev.pointerId !== pid) return;
    finish();
    if (!moved) return;
    el.classList.remove('dragging');
    document.body.classList.remove('win-dragging');
    hint.hidden = true;
    const own = slotOf(id), alone = own && own.slot.ids.length === 1;
    lifted = null;
    if (target && target.home) { /* back onto its own place: nothing changes */ }
    else if (target) {
      let index = target.index;
      if (alone && !target.tabWith && own.side === target.side && own.i < index) index--;      // (its own place goes first)
      dockPanel(id, target.side, index, target.tabWith);
    } else undock(id);                     // dropped on the canvas: it floats where it was let go
    relayout();
    afterShow(id);
  };
  // (on the document: whatever is re-drawn under the pointer, the drag sees every move and its end)
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
}
$$('.panel-head').forEach(head => {
  const id = head.parentElement.id.slice(2);
  head.parentElement.setAttribute('aria-label', panelName(id));      // (a named region: screen readers list the windows)
  const fold = document.createElement('button');
  fold.type = 'button'; fold.className = 'icon-btn p-fold'; fold.title = 'Fold / unfold (or double-click the header)';
  fold.innerHTML = '<svg viewBox="0 0 16 16"><path d="M4.5 6.5L8 10l3.5-3.5"/></svg>';
  fold.onclick = () => foldWindow(id);
  const close = head.querySelector('.p-close');
  if (close) close.before(fold); else head.append(fold);
  head.addEventListener('dblclick', e => { if (!e.target.closest('button, input, select')) foldWindow(id); });
  head.addEventListener('pointerdown', e => {
    if (e.button) return;
    const tab = e.target.closest('.p-tab');
    if (tab) return startWindowDrag(e, tab.dataset.tabId, tab);
    if (e.target.closest('button, input, select')) return;
    startWindowDrag(e, id, head);
  });
});

/* ----- splitters: a column's width, the share of height between two places in a column ----- */
const splitBox = document.createElement('div');
splitBox.id = 'dockSplits';
document.body.append(splitBox);
function placeSplitters() {
  const parts = [];
  for (const side of ['left', 'right']) {
    const rs = slotRects.filter(s => s.side === side);
    if (!rs.length) continue;
    const w = colW(side), x = side === 'left' ? TOOL_W + w - 3 : innerWidth - w - 3;
    parts.push({ kind: 'col', side, style: { left: x + 'px', top: TOP_H + 'px', width: '6px', height: (innerHeight - TOP_H) + 'px' } });
    for (let k = 0; k + 1 < rs.length; k++) {
      if (!rs[k].open || !rs[k + 1].open) continue;          // (a folded place has no height to share)
      const a = rs[k].rect;
      parts.push({ kind: 'row', side, k, style: { left: a.left + 'px', top: (a.top + a.height - 3) + 'px', width: a.width + 'px', height: '6px' } });
    }
  }
  const held = splitBox.contains(document.activeElement) ? document.activeElement.dataset.split : null;      // (a divider in focus keeps it when the dividers are drawn again)
  splitBox.replaceChildren(...parts.map(p => {
    const d = document.createElement('div');
    d.className = 'dock-split dock-split-' + p.kind + (activeSplit && activeSplit.kind === p.kind && activeSplit.side === p.side && activeSplit.k === p.k ? ' on' : '');      // (not 'row' / 'col': .row is the settings-row style)
    Object.assign(d.style, p.style);
    d.title = p.kind === 'col' ? 'Drag to make the column wider or narrower' : 'Drag to share the height';
    d.addEventListener('pointerdown', e => splitDrag(e, p, d));
    // from the keyboard: a divider takes focus, and the arrow keys move it (Shift: bigger steps)
    d.tabIndex = 0; d.setAttribute('role', 'separator'); d.setAttribute('aria-orientation', p.kind === 'col' ? 'vertical' : 'horizontal');
    d.setAttribute('aria-label', p.kind === 'col' ? 'Width of the ' + p.side + ' column' : 'Height shared by two windows in the ' + p.side + ' column');
    if (p.kind === 'col') { d.setAttribute('aria-valuemin', '180'); d.setAttribute('aria-valuemax', '560'); d.setAttribute('aria-valuenow', String(Math.round(colW(p.side)))); }
    d.dataset.split = p.kind + ':' + p.side + ':' + (p.k ?? '');
    d.addEventListener('keydown', e => splitKey(e, p));
    return d;
  }));
  if (held) { const d = splitBox.querySelector('[data-split="' + held + '"]'); if (d) d.focus(); }
}
function splitKey(e, p) {
  const along = p.kind === 'col' ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 }, dir = along[e.key];
  if (!dir) return;
  e.preventDefault(); e.stopPropagation();
  const step = dir * (e.shiftKey ? 40 : 10);
  if (p.kind === 'col') docks[p.side].w = clamp(colW(p.side) + (p.side === 'left' ? step : -step), 180, 560);
  else {
    const rs = slotRects.filter(s => s.side === p.side), a = rs[p.k], b = rs[p.k + 1];
    if (!a || !b) return;
    const ha = a.rect.height, hb = b.rect.height, dy = clamp(step, -(ha - a.min), hb - b.min), sum = a.slot.f + b.slot.f;
    const ea = Math.max(1, ha + dy - a.min), eb = Math.max(1, hb - dy - b.min);
    a.slot.f = sum * ea / (ea + eb); b.slot.f = sum - a.slot.f; delete a.slot.auto; delete b.slot.auto;
  }
  relayout();
}
let activeSplit = null;                 // the splitter being dragged (re-created while it moves: kept lit by this)
function splitDrag(e, p, d) {
  e.preventDefault();
  activeSplit = p;
  try { d.setPointerCapture(e.pointerId); } catch (er) { /* (a synthetic pointer) */ }
  const sx = e.clientX, sy = e.clientY, col = docks[p.side], w0 = colW(p.side);
  const rs = slotRects.filter(s => s.side === p.side), a = rs[p.k], b = rs[p.k + 1];
  const fa = a && a.slot.f, fb = b && b.slot.f, ha = a && a.rect.height, hb = b && b.rect.height;
  d.classList.add('on');
  const move = ev => {
    if (p.kind === 'col') col.w = clamp(w0 + (p.side === 'left' ? ev.clientX - sx : sx - ev.clientX), 180, 560);
    else {
      // the two places' new heights, each kept at or above its minimum; their weights follow the room above the minimums
      const dy = clamp(ev.clientY - sy, -(ha - a.min), hb - b.min), sum = fa + fb, ea = Math.max(1, ha + dy - a.min), eb = Math.max(1, hb - dy - b.min);
      a.slot.f = sum * ea / (ea + eb); b.slot.f = sum - a.slot.f; delete a.slot.auto; delete b.slot.auto;
    }
    applyPanels();
  };
  const pid = e.pointerId;
  document.body.classList.add('split-dragging');
  document.body.dataset.split = p.kind;
  const up = ev => {
    if (ev && ev.pointerId !== undefined && ev.pointerId !== pid) return;
    document.removeEventListener('pointermove', move2, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true);
    document.body.classList.remove('split-dragging');
    activeSplit = null;
    relayout(); for (const id of PANEL_IDS) if (shownIn(id)) afterShow(id);
  };
  const move2 = ev => { if (ev.pointerId === pid) move(ev); };
  // (on the document: the splitter itself is re-created by every layout while it moves)
  document.addEventListener('pointermove', move2, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
}

// a floating window resized by its corner keeps its size
const sizeWatch = new ResizeObserver(entries => {
  if (applying) return;
  for (const en of entries) {
    const el = en.target, id = el.id.slice(2);
    if (!el.classList.contains('floating') || el.hidden || !el.style.width) continue;
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (w !== layout[id].w || h !== layout[id].h) { layout[id].w = w; layout[id].h = h; clearTimeout(sizeWatch.t); sizeWatch.t = setTimeout(saveUI, 300); }
  }
});
for (const id of PANEL_IDS) sizeWatch.observe(panelEl(id));
document.addEventListener('pointerup', () => {         // (the browser's own corner grip sets an inline size: keep it)
  for (const id of PANEL_IDS) { const el = panelEl(id); if (el.classList.contains('floating') && !el.hidden && el.style.width) { layout[id].w = Math.round(el.offsetWidth); layout[id].h = Math.round(el.offsetHeight); } }
});

/* ----- layouts: Window > Layout ----- */
function applyPreset(name) {
  const p = LAYOUT_PRESETS[name];
  for (const id of PANEL_IDS) layout[id].open = p.open.includes(id);
  if (name === 'Design' && !designing()) setMode('design');
  docks = presetDocks(name);
  const fresh = freshPanels();
  for (const id of PANEL_IDS) if (fresh[id] && !slotOf(id)) Object.assign(layout[id], { x: fresh[id].x, y: fresh[id].y });      // (a window the layout has no place for: as if never moved, homeless() docks it when it opens)
  peek = false;
  relayout();
  for (const id of p.open) afterShow(id);
  toast('Layout: ' + name);
}
const savedLayouts = () => { try { return JSON.parse(localStorage.getItem(LAYOUTS_KEY)) || {}; } catch (e) { return {}; } };
function saveLayoutAs() { askText({ text: 'Name this layout', value: 'My layout', ok: 'Save', note: 'Kept in this browser, under Window › Layouts. A name you used before is replaced.' }, saveLayoutNamed); }
function saveLayoutNamed(name) {
  name = name.slice(0, 30);
  const all = savedLayouts();
  all[name] = { panels: Object.fromEntries(PANEL_IDS.map(id => [id, { open: layout[id].open, x: layout[id].x, y: layout[id].y, w: layout[id].w, h: layout[id].h }])), docks: JSON.parse(JSON.stringify(docks)) };
  try { localStorage.setItem(LAYOUTS_KEY, JSON.stringify(all)); toast('Saved layout “' + name + '”'); } catch (e) { toast('Could not save: browser storage is off'); }
}
function useSavedLayout(name) {
  const l = savedLayouts()[name];
  if (!l) return;
  for (const id of PANEL_IDS) { const o = l.panels[id] || {}; Object.assign(layout[id], { open: !!o.open, x: o.x ?? layout[id].x, y: o.y ?? layout[id].y, w: o.w, h: o.h }); }
  docks = cleanDocks(l.docks) || docks;
  peek = false;
  relayout();
  for (const id of PANEL_IDS) if (shownIn(id)) afterShow(id);
  toast('Layout: ' + name);
}
function deleteLayout(name) {
  const all = savedLayouts();
  delete all[name];
  try { localStorage.setItem(LAYOUTS_KEY, JSON.stringify(all)); } catch (e) { /* storage off */ }
}
// Window menu: every window (show / hide) and the layouts
const WINDOW_KEYS = { layers: 'Y', brush: 'N', style: 'S', preview: 'T', material: 'M' };      // (the keys that open them)
const windowKey = id => ((id === 'preview' || id === 'style') && designing()) || (id === 'material' && !lettering()) ? '' : WINDOW_KEYS[id] || '';      // (T is the Text tool and S the Clone stamp in Design; M opens Material in Lettering)
function windowMenuItems() {
  const names = { glyphs: 'Glyphs', style: 'Typeface style', preview: 'Preview', brush: 'Brush nodes', material: 'Material', brain: 'Brush AI', layers: 'Layers', props: 'Properties', colours: 'Colours' };
  const saved = Object.keys(savedLayouts());
  return [
    ...PANEL_IDS.filter(available).map(id => ({ label: names[id] || panelName(id), kbd: windowKey(id), checked: layout[id].open, run: () => togglePanel(id) })),
    'sep',
    ...Object.keys(LAYOUT_PRESETS).map(n => ({ label: 'Layout: ' + n, fold: 'Layouts', run: () => applyPreset(n) })),
    ...saved.map(n => ({ label: 'Layout: ' + n + ' (saved)', fold: 'Layouts', run: () => useSavedLayout(n) })),
    { label: 'Save layout…', fold: 'Layouts', run: saveLayoutAs },
    { label: 'Reset layout', fold: 'Layouts', run: resetLayout },
    saved.length && { label: 'Delete saved layouts', fold: 'Layouts', run: async () => { if (await askDialog({ text: 'Delete every saved layout? This cannot be undone.', yes: 'Delete all', no: 'Keep them' })) saved.forEach(deleteLayout); } },
  ].filter(Boolean);
}
window.addEventListener('resize', () => { applyPanels(); });

/* ----- the options bar (Photoshop): what the tool in hand can do, under the menu bar ----- */
// #optBar is one flush row: the tool's name, then the word (lettering), the brush strip and the text options, each shown
// when it applies (they keep their own show / hide logic).
const optBar = $('#optBar');
optBar.append($('#wordChip'), $('#brushBar'));
function syncOptBar() {
  const name = TOOL_INFO[tool] ? TOOL_INFO[tool][0].split(' — ')[0] : '';
  $('#optTool').innerHTML = (ICONS[tool] ? icon(tool) : '') + '<span></span>';
  $('#optTool span').textContent = name;
  $('#optTool').title = name;
  if (typeof syncTextBar === 'function') syncTextBar();
  if (typeof syncTfBar === 'function') syncTfBar();
  if (typeof syncBoardBar === 'function') syncBoardBar();
  if (typeof syncBucketBar === 'function') syncBucketBar();
  syncOptRoom();
  optHintSync();
}
// a tool with nothing to set: what it does, in the empty row (the line of its tooltip)
const optHint = Object.assign(document.createElement('span'), { id: 'optHint', hidden: true });
optBar.append(optHint);
function optHintSync() {
  const says = !in3d() && TOOL_INFO[tool] && TOOL_INFO[tool][0].split(' — ')[1], bare = says && ![...optBar.children].some(c => c !== optHint && c.id !== 'optTool' && c.offsetWidth > 0);
  if (bare) { const t = says[0].toUpperCase() + says.slice(1); if (optHint.textContent !== t) optHint.textContent = t; }
  if (optHint.hidden !== !bare) optHint.hidden = !bare;
}
// The options bar keeps its row whatever tool is in hand (with nothing to offer, it says the tool's name). It used to go away
// then, and the tools and the columns moved up and down by its height under the pointer: the second click on Artboard ("click
// again for more") took the Shape tool, and a double-click on a layer to rename it landed between two rows.
let optRoomRaf = 0;
function syncOptRoom() {
  if (!window.typegen) return;           // (a frame between two scripts still loading: boot does it)
  const shown = in3d() ? !!optBar.querySelector('.f3d-bar') : true;      // (the 3D mode: the bar holds its menus, app-frame3d-ui.js)
  if (optBar.hidden === !shown) return;
  optBar.hidden = !shown;
  TOP_H = BAR_H + (shown ? OPT_H : 0);
  document.documentElement.style.setProperty('--top-h', TOP_H + 'px');
  applyPanels();
  if (typeof draw === 'function') draw();
}
new MutationObserver(() => { if (!optRoomRaf) optRoomRaf = requestAnimationFrame(() => { optRoomRaf = 0; if (window.typegen) { syncOptRoom(); optHintSync(); } }); })
  .observe(optBar, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'style', 'class'] });

/* ----- which window is being worked in (highlighted, in front), folding, resetting ----- */
let activeWin = null;
const zOrder = [];                      // floating windows, back to front
function focusWindow(id) {
  if (!id || !layout[id]) return;
  const i = zOrder.indexOf(id);
  if (i >= 0) zOrder.splice(i, 1);
  zOrder.push(id);
  if (zOrder.length > 8) zOrder.shift();
  if (activeWin === id) { const el = panelEl(id); if (el.classList.contains('floating')) el.style.zIndex = String(15 + zOrder.indexOf(id)); return; }
  activeWin = id;
  for (const pid of PANEL_IDS) {
    const el = panelEl(pid);
    el.classList.toggle('active-win', pid === id);
    if (el.classList.contains('floating')) el.style.zIndex = String(15 + Math.max(0, zOrder.indexOf(pid)));
  }
}
document.addEventListener('pointerdown', e => {
  const p = e.target.closest && e.target.closest('.panel[id^="p-"]');
  if (p) focusWindow(p.id.slice(2));
}, true);
function foldWindow(id) {
  const at = slotOf(id);
  if (at) { at.slot.folded = !at.slot.folded && slotRects.find(r => r.slot === at.slot)?.open !== false; if (!at.slot.folded) lastOpened = at.slot; }
  else layout[id].folded = !layout[id].folded;
  relayout();
  afterShow(id);
}
function resetLayout() {
  applyPreset(modeHook('preset'));
  for (const id of PANEL_IDS) { delete layout[id].w; delete layout[id].h; delete layout[id].folded; }
  relayout();
}
// tabs that do not fit scroll with the wheel
document.addEventListener('wheel', e => { const bar = e.target.closest && e.target.closest('.p-tabs'); if (bar && bar.scrollWidth > bar.clientWidth) { bar.scrollLeft += e.deltaY || e.deltaX; e.preventDefault(); } }, { passive: false });

/* ----- dock zones: shown at both edges while a window is dragged, so it is clear where it can go ----- */
for (const side of ['left', 'right']) { const z = document.createElement('div'); z.className = 'dock-zone ' + side; z.id = 'dockZone' + side; document.body.append(z); }

/* ----- each mode remembers its own open windows ----- */
// Leaving a mode keeps the windows that were open in it; entering one opens what was open there last time (the first
// time: that mode's layout preset). Where windows dock is shared by all modes; only which are open is per mode.
let modeOpen = {}, winMode = null;
try { const saved = JSON.parse(localStorage.getItem(UI_KEY)); if (saved && saved.modeOpen && typeof saved.modeOpen === 'object') modeOpen = saved.modeOpen; } catch (e) { /* none */ }
const modePreset = mode => modeHookIn(mode, 'preset');
// a mode's default windows that are docked nowhere go where its layout puts them: tabbed with a window of their group
// that is docked already, or as a new place on that side (they would otherwise float at their old spot, over the docks)
function dockLikePreset(name, ids) {
  const pr = LAYOUT_PRESETS[name];
  if (!pr || !pr.docks) return;
  for (const side of ['left', 'right']) for (const group of pr.docks[side] || []) {
    const missing = group.filter(id => ids.includes(id) && layout[id] && !slotOf(id));
    if (!missing.length) continue;
    const home = group.map(slotOf).find(Boolean);
    if (home) home.slot.ids.push(...missing);
    else docks[side].slots.push({ ids: missing, active: missing[0], f: 1 });
  }
}
// docked nowhere and never moved by hand. A layout picked in one mode has places for the windows it opens only, so the other
// modes' windows came back floating, one on top of another: such a window goes where its mode's own layout puts it
function homeless(id) { const f = freshPanels()[id]; return !!f && !slotOf(id) && layout[id].x === f.x && layout[id].y === f.y; }
function modeWindows(mode) {
  if (winMode === mode) return;
  const availableIn = winAvailableIn;
  if (winMode) modeOpen[winMode] = PANEL_IDS.filter(id => layout[id].open && availableIn(id, winMode));
  if (winMode) {                        // (the first call is the app starting: the windows saved last session stay as they are)
    const saved = Array.isArray(modeOpen[mode]) ? modeOpen[mode].filter(id => layout[id] && availableIn(id, mode)) : [];
    const want = saved.length ? saved : LAYOUT_PRESETS[modePreset(mode)].open;      // (nothing of its own open there: its default layout)
    for (const id of PANEL_IDS) layout[id].open = want.includes(id);
    dockLikePreset(modePreset(mode), saved.length ? want.filter(homeless) : want);      // (a window floated by hand stays where it was put)
    for (const id of want) { const at = slotOf(id); if (at) at.slot.active = id; }
  }
  else if (!Array.isArray(modeOpen[mode]) && !PANEL_IDS.some(id => layout[id].open && availableIn(id, mode))) {
    // starting in a mode never seen with its own windows, and none of them open: its default layout, once
    for (const id of LAYOUT_PRESETS[modePreset(mode)].open) layout[id].open = true;
    dockLikePreset(modePreset(mode), LAYOUT_PRESETS[modePreset(mode)].open);
  }
  winMode = mode;
  modeOpen[mode] = PANEL_IDS.filter(id => layout[id].open && availableIn(id, mode));
  saveUI();
}
