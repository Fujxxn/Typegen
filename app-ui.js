/* Typegen app: UI wiring: toolbar, the shared popup, menu bar, panels, style panel, project files, tracing image, font import, add character, keyboard.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- UI wiring ---------------- */
// The canvas fills the window. Everything else floats: one toolbar, two corner chips,
// and panels that stay closed until asked for. Settings live behind interactions:
// hold a tool, right-click the glyph, hold Tab, drag the frame's edges and guides.

let toastTimer = 0;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

/* ----- tools ----- */

const ICONS = {
  move: '<path d="M4 2l9 5.5-4 1.2 2.4 4.6-1.8.9-2.4-4.6L4 12.5z"/>',
  pencil: '<path d="M3 13l1-4 7-7 3 3-7 7z"/><path d="M9.5 3.5l3 3"/>',
  rect: '<rect x="3" y="3" width="10" height="10" rx="1"/>',
  fill: '<path d="M2.5 9l5.5-5.5L13.5 9 8 13.5z"/><path d="M5 3l3 .5"/>',
  brush: '<path d="M2 12c2-7 4 2 6-3s3-6 6-4"/>',
  line: '<path d="M3 13L13 3"/>',
  eraser: '<path d="M6 13L3 10l7-7 4 4-6 6z"/><path d="M6 13h8"/>',
  width: '<path d="M2 8c2-3.5 10-3.5 12 0-2 3.5-10 3.5-12 0z"/><path d="M8 2.5v2.5M8 11v2.5"/>',
  pen: '<path d="M8 2l4 6.5-2 4.5H6L4 8.5z"/><path d="M8 2v6"/><circle cx="8" cy="9" r="1"/>',
  node: '<path d="M3 2.5l8 4.2-3.4 1.1L6.4 11.5z"/><rect x="10.5" y="10.5" width="3" height="3"/>',
  shape: '<path d="M8 1.5c1.5 3.5 4.5 5 6.5 6.5-2 1.5-5 3-6.5 6.5C6.5 11 3.5 9.5 1.5 8 3.5 6.5 6.5 5 8 1.5z"/>',
  paint: '<path d="M2 13.5c3-1 4.5-3.5 6-6.5S11.5 2 14 1.5"/><path d="M3.5 13c2.5-.2 4.6-2 6.4-4.6" stroke-width="3"/>',
  hand: '<path d="M5 8.5V4a1 1 0 012 0v3.5V3a1 1 0 012 0v4.5V4a1 1 0 012 0v5.5c0 2.8-1.8 4.5-4 4.5-1.6 0-2.6-.7-3.4-2L2.4 9.3a1 1 0 011.6-1.1L5 9.5"/>',
  sweep: '<path d="M1.5 12C5 4 10 2.5 14.5 3"/><path d="M1.5 4C6 4.5 11 7 14.5 13"/><path d="M5.2 6.6c1.6 1 2.5 1.3 4.4.3" stroke-width="2.6"/>',
};
const icon = name => `<svg viewBox="0 0 16 16">${ICONS[name]}</svg>`;
const TOOL_INFO = {
  move: ['Move', 'V'], hand: ['Hand', 'H'], pencil: ['Grid pencil', 'C'], rect: ['Grid block', 'R'], fill: ['Grid fill', 'G'],
  brush: ['Brush', 'B'], line: ['Line', 'L'], eraser: ['Eraser', 'E'],
  pen: ['Pen — vector outline', 'P'], node: ['Edit points', 'A'], width: ['Thickness — drag on a stroke', 'W'],
  shape: ['Brush — Tribal shapes (paint; click a gap to fill; Shift-drag: line; Alt: carve)', 'K'],
  sweep: ['Shape', 'K'], paint: ['Shape', 'K'],
};
const SLOTS = { vector: ['pen', 'node'], draw: ['brush', 'line', 'width', 'shape'], grid: ['pencil', 'rect', 'fill'] };
const slotTool = { vector: 'pen', draw: 'brush', grid: 'pencil' };
const NIBS = [['round', 'Marker — even line'], ['ink', 'Ink brush — thick and thin'], ['flat', 'Calligraphy nib']];       // which tool each grouped button currently shows

function setTool(t) {
  if (t === 'sweep' || t === 'paint') t = 'shape';      // Sweep & fill and Paint & sharpen are now parts of the one Shape tool
  if ((lettering() || designing()) && ['pencil', 'rect', 'fill'].includes(t)) t = 'brush';     // the pixel grid belongs to the font
  if (t !== 'pen') finishPen();
  if (t !== 'node') sel = null;
  tool = t;
  for (const s in SLOTS) if (SLOTS[s].includes(t)) slotTool[s] = t;
  if (window.SweepHUD) { if (t === 'shape' && SweepHUD.wanted()) SweepHUD.show(); else if (t !== 'shape') SweepHUD.hide(); }      // the how-to panel goes with the Shape tool
  $$('#toolbar [data-tool], #toolbar [data-slot]').forEach(b => {
    const name = b.dataset.slot ? slotTool[b.dataset.slot] : b.dataset.tool;
    b.innerHTML = icon(name);
    b.classList.toggle('on', name === t);
    if (b.dataset.slot) b.title = `${TOOL_INFO[name][0]} (${TOOL_INFO[name][1]}) — hold or right-click for more`;
  });
  cv.style.cursor = t === 'hand' ? 'grab' : t === 'move' ? 'move' : 'crosshair';
  syncElements();
  draw();
}

/* ----- one shared popup: main menu, right-click menu, tool flyouts ----- */

const pop = $('#pop');
let popOwner = null, lastClosed = { owner: null, t: 0 };

function openPop(items, x, y, above = false, owner = null) {
  pop.replaceChildren();
  for (const it of items) {
    if (it === 'sep') { pop.append(document.createElement('hr')); continue; }
    if (it.slider) {
      const row = document.createElement('label'), name = document.createElement('span');
      const input = document.createElement('input'), out = document.createElement('output');
      row.className = 'row';
      name.textContent = it.label;
      Object.assign(input, { type: 'range', min: it.min, max: it.max, step: it.step });
      input.value = it.get();
      out.textContent = it.fmt(it.get());
      input.addEventListener('input', () => { it.set(+input.value); out.textContent = it.fmt(+input.value); });
      row.append(name, input, out);
      pop.append(row);
      continue;
    }
    if (it.input) {                     // a typed value: Enter applies it and closes the menu
      const row = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), unit = document.createElement('output');
      row.className = 'row pop-input';
      name.textContent = it.label;
      Object.assign(input, { type: 'text', inputMode: 'decimal', value: it.value, spellcheck: false });
      unit.textContent = it.suffix || '';
      input.addEventListener('keydown', ev => {
        ev.stopPropagation();
        if (ev.key === 'Enter') { const v = parseFloat(input.value); closePop(); if (Number.isFinite(v)) it.apply(v); }
        if (ev.key === 'Escape') closePop();
      });
      row.append(name, input, unit);
      pop.append(row);
      setTimeout(() => { input.focus(); input.select(); });
      continue;
    }
    const b = document.createElement('button'), mark = document.createElement('span'), label = document.createElement('span');
    mark.className = 'mi';
    if (it.icon) mark.innerHTML = icon(it.icon); else if (it.checked) mark.textContent = '✓';
    label.className = 'ml';
    label.textContent = it.label;
    b.append(mark, label);
    if (it.kbd) { const k = document.createElement('kbd'); k.textContent = it.kbd; b.append(k); }
    b.disabled = !!it.disabled;
    if (it.hint) b.title = it.hint;
    b.onclick = () => { closePop(); it.run(); };
    pop.append(b);
  }
  pop.hidden = false;
  popOwner = owner;
  const r = pop.getBoundingClientRect();
  if (above) y -= r.height + 10;
  pop.style.left = clamp(x, 8, innerWidth - r.width - 8) + 'px';
  pop.style.top = clamp(y, 8, innerHeight - r.height - 8) + 'px';
}
let menuName = null;                    // the menu-bar menu that is open ('file', 'edit', ...)
function closePop() { pop.hidden = true; if (menuName) { menuName = null; syncMenuBar(); } }
const justClosed = owner => lastClosed.owner === owner && performance.now() - lastClosed.t < 400;

document.addEventListener('pointerdown', e => {
  if (!pop.hidden && !pop.contains(e.target)) { lastClosed = { owner: popOwner, t: performance.now() }; closePop(); }
  if (peek && !panelEl('glyphs').contains(e.target) && !e.target.closest('#glyphChip, dialog')) setPeek(false);
}, true);
// keep keyboard focus on the canvas so Space pans instead of re-pressing the last button
document.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.closest('dialog')) b.blur(); });

/* ----- toolbar: tap to select, hold or right-click for the rest ----- */

// Ribcage: the brushes built on the Rib sweep node, and its two styles (shown in the Brush menu while it is in hand)
function ribOf(bid) { const b = font.brushes.find(x => x.id === bid); return !!(b && b.nodes.some(n => n.type === 'ribs')); }
function ribMenuItems() {
  return [
    { label: 'Ribcage loop: Claw (ribs, hanging claws, holed spine)', checked: ui.ribStyle === 'claws', run: () => { ui.ribStyle = ui.ribLoop = 'claws'; setTool('brush'); } },
    { label: 'Ribcage loop: Ribbed (the reference\'s ribbed spine, sharp clean arcs)', checked: ui.ribStyle === 'spines', run: () => { ui.ribStyle = ui.ribLoop = 'spines'; setTool('brush'); } },
    { label: 'Ribcage loop: Mixed (claws and sharp arcs together)', checked: ui.ribStyle === 'mixed', run: () => { ui.ribStyle = ui.ribLoop = 'mixed'; setTool('brush'); } },
    { label: 'Ribcage style: bands (slanted stripes, frayed start)', checked: ui.ribStyle === 'bands', run: () => { ui.ribStyle = 'bands'; setTool('brush'); } },
    // how the next strokes meet what they touch (bands and spines): left to the brush, or always one way
    { label: 'Ribcage crossings: automatic (weave where strokes cross, blend where they run together)', checked: ui.ribMeet === 'auto', run: () => { ui.ribMeet = 'auto'; setTool('brush'); } },
    { label: 'Ribcage crossings: always weave (over and under, tuck under itself)', checked: ui.ribMeet === 'weave', run: () => { ui.ribMeet = 'weave'; setTool('brush'); } },
    { label: 'Ribcage crossings: always blend (patterns run together, no tuck)', checked: ui.ribMeet === 'blend', run: () => { ui.ribMeet = 'blend'; setTool('brush'); } },
  ];
}
// Tribal shapes' own options (shown in the Brush menu while it is the style in hand)
function shapeMenuItems() {
  return [
      { label: 'Blade strokes (pointed ends)', checked: ui.paintBlade, run: () => { ui.paintBlade = !ui.paintBlade; setTool('shape'); } },
      { label: 'Mirror — draw one half', checked: ui.mirror, run: () => { ui.mirror = !ui.mirror; setTool('shape'); } },
      { label: 'Carve — strokes and clicks cut away (or hold Alt)', checked: ui.shapeCut, run: () => { ui.shapeCut = !ui.shapeCut; setTool('shape'); } },
      { slider: true, label: 'Turns', min: 1, max: 12, step: 1, get: () => ui.turns, set: v => { ui.turns = v; draw(); }, fmt: v => v > 1 ? 'x' + v : 'off' },
      { slider: true, label: 'Smoothness', min: 0, max: 1, step: 0.05, get: () => ui.shapeSmooth, set: v => { ui.shapeSmooth = v; }, fmt: v => Math.round(v * 100) + '%' },
      { label: 'Clear construction lines', run: () => { const g = G(); if (!g.paths.some(pt => pt.guide)) return; checkpoint(); g.paths = g.paths.filter(pt => !pt.guide); glyphChanged(); } },
      { label: 'Show how-to', checked: !!(window.SweepHUD && SweepHUD.visible()), run: () => { try { localStorage.removeItem('typegen.sweepHud'); } catch (err) { /* private mode */ } setTool('shape'); SweepHUD.show(); } },
  ];
}
function openFlyout(btn, anchor = btn, owner = btn.dataset.slot) {
  const slot = btn.dataset.slot, r = anchor.getBoundingClientRect();
  const items = SLOTS[slot].filter(t => t !== 'shape').map(t => ({ icon: t, label: TOOL_INFO[t][0], kbd: TOOL_INFO[t][1], run: () => setTool(t) }));      // (Tribal shapes is listed with the brush styles)
  if (slot === 'draw') {
    items.push('sep');
    for (const [id, label] of NIBS) items.push({ label, checked: tool !== 'shape' && ui.nib === id, run: () => { ui.nib = id; setTool('brush'); } });
    items.push({ label: 'Tribal shapes — paint; click gaps to fill', kbd: 'K', checked: tool === 'shape', run: () => setTool('shape') });
    items.push('sep');
    for (const b of font.brushes) items.push({
      label: b.name, checked: tool !== 'shape' && ui.nib === 'brush:' + b.id,
      run: () => { ui.nib = 'brush:' + b.id; setTool('brush'); nodeUI.refresh(); },
    });
    items.push({ label: 'Edit brush nodes…', kbd: 'N', run: () => togglePanel('brush', true) });
    items.push('sep', {
      slider: true, label: 'Thickness', min: 0.05, max: 4, step: 0.05,
      get: () => ui.brushW, set: v => { ui.brushW = v; nodeUI.preview(); draw(); }, fmt: v => v.toFixed(2),
    }, {
      slider: true, label: 'Steady', min: 0, max: 0.9, step: 0.05,
      get: () => ui.steady, set: v => { ui.steady = v; }, fmt: v => Math.round(v * 100) + '%',
    });
    if (tool === 'shape') items.push('sep', ...shapeMenuItems());
    else if (tool === 'brush' && ui.nib.startsWith('brush:') && ribOf(ui.nib.slice(6))) items.push('sep', ...ribMenuItems());
  }
  openPop(items, r.left - 6, r.top, true, owner);
}

let holdTimer = 0, held = false;
$$('#toolbar [data-slot]').forEach(b => {
  const cancel = () => clearTimeout(holdTimer);
  b.addEventListener('pointerdown', e => {
    if (e.button) return;
    held = false;
    holdTimer = setTimeout(() => { held = true; openFlyout(b); }, 320);
  });
  b.addEventListener('pointerup', cancel);
  b.addEventListener('pointerleave', cancel);
  b.addEventListener('click', () => { if (held) { held = false; return; } setTool(slotTool[b.dataset.slot]); });
  b.addEventListener('contextmenu', e => { e.preventDefault(); cancel(); openFlyout(b); });
});
$$('#toolbar [data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

/* ----- right-click on the canvas: everything you can do to this glyph ----- */

function runAct(name) {
  glyphActions[name]();
  if (!['traceAll', 'remove', 'toPreview', 'copy'].includes(name)) { syncGlyphUI(); glyphChanged(); }
}

cv.addEventListener('contextmenu', e => {
  if (e.altKey) return;                 // Alt + right-drag is brush size
  if (lettering()) return letterMenu(e);
  if (designing()) return designMenu(e);
  const empty = isEmpty(G()), special = isPUA(curCp) || curCp === 32;
  openPop([
    { label: 'Copy glyph', kbd: 'Ctrl C', run: () => runAct('copy') },
    { label: 'Paste glyph', kbd: 'Ctrl V', disabled: !clipboard, run: () => runAct('paste') },
    'sep',
    { label: 'Flip horizontal', disabled: empty, run: () => runAct('flipH') },
    { label: 'Flip vertical', disabled: empty, run: () => runAct('flipV') },
    { label: 'Fit width to shape', disabled: empty, run: () => runAct('fit') },
    'sep',
    { label: 'Pixel starter shape', disabled: special, run: () => runAct('trace') },
    { label: 'Pixel starter for all empty glyphs', run: () => runAct('traceAll') },
    { label: 'Add to preview text', run: () => runAct('toPreview') },
    'sep',
    { label: 'Clear glyph', kbd: 'Del', disabled: empty, run: () => runAct('clear') },
    !SET_CPS.has(curCp) && { label: 'Remove this character', run: () => runAct('remove') },
  ].filter(Boolean), e.clientX, e.clientY);
});

/* ----- main menu ----- */

function startNew(withStarter) {
  if (!confirm('Start a new font? Save your project first if you want to keep the current one.')) return;
  checkpoint();
  font = newFont();
  font.mode = 'font';                   // (a new project opens in design mode; this one is a font)
  processor.reset();
  if (withStarter) traceAll(false);
  curCp = 65;
  afterLoad();
}
function toggleZen() {
  const on = document.body.classList.toggle('zen');
  if (on) toast('Interface hidden — press \\ to bring it back', 3500);
}
const toggleHelp = (show = $('#help').hidden) => { $('#help').hidden = !show; };

/* ----- the menu bar: File Edit View Window Help; each menu is the shared pop menu under its title ----- */

function menuItems(name) {
  const items = {
    file: () => [
      { label: 'New design canvas', run: newDesignCanvas },
      designing() && { label: 'Place image, GIF or video…', run: () => $('#mediaIn').click() },
      { label: 'New blank font', run: () => startNew(false) },
      { label: 'New pixel-style font', run: () => startNew(true) },
      { label: 'Import a font to edit…', run: () => $('#fontIn').click() },
      ui.traceImg ? { label: 'Remove tracing image', run: () => { ui.traceImg = null; ui.traceField = null; draw(); } }
        : { label: 'Trace over an image…', run: () => $('#traceIn').click() },
      ui.traceImg && { label: 'Magnetic tracing (strokes snap to the image)', checked: ui.magnet, run: () => { ui.magnet = !ui.magnet; } },
      ui.traceImg && ui.magnet && { label: '   …also take thickness and tips from it', checked: ui.magnetWidth, run: () => { ui.magnetWidth = !ui.magnetWidth; } },
      'sep',
      { label: 'Open project…', run: () => $('#fileIn').click() },
      { label: 'Save project', kbd: 'Ctrl S', run: saveProject },
      'sep',
      font.mode !== 'font' ? { label: 'Export PNG', run: () => exportPNG(2) } : { label: 'Export font (.otf)', run: exportFont },
    ],
    edit: () => [
      { label: 'Undo', kbd: 'Ctrl Z', disabled: !hist.length, run: undo },
      { label: 'Redo', kbd: 'Ctrl Shift Z', disabled: !fut.length, run: redo },
      'sep',
      { label: 'Preferences…', kbd: 'Ctrl K', run: () => openPrefs() },
    ],
    view: () => [
      { label: 'Show grid', checked: ui.showGrid, run: () => { ui.showGrid = !ui.showGrid; syncDesignBar(); draw(); } },
      designing() ? { label: 'Show rulers', kbd: 'Shift R', checked: !!ui.rulers, run: () => { setDesignUI({ rulers: !ui.rulers }); renderLayers(); } }
        : { label: 'Show reference letter', checked: ui.showRef, run: () => { ui.showRef = !ui.showRef; draw(); } },
      designing() && { label: 'Snap to layers', checked: ui.snap !== false, run: () => { setDesignUI({ snap: ui.snap === false }); renderLayers(); } },
      { label: 'Hide interface', kbd: '\\', run: toggleZen },
    ],
    window: () => [
      { label: 'Seed library…', run: () => window.SeedLib && SeedLib.open() },
      { label: 'Edit brush nodes…', kbd: 'N', run: () => togglePanel('brush', true) },
    ],
    help: () => [
      { label: 'Shortcuts and gestures', kbd: '?', run: () => toggleHelp(true) },
    ],
  }[name];
  return items ? items().filter(Boolean) : [];
}
function syncMenuBar() { $$('#menuBar [data-menu]').forEach(b => b.classList.toggle('open', b.dataset.menu === menuName)); }
function openMenu(name) {
  const btn = $('#menuBar [data-menu="' + name + '"]');
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  openPop(menuItems(name), r.left, r.bottom + 2, false, 'menu');
  menuName = name;
  syncMenuBar();
}
function closeMenu() { if (menuName) closePop(); }
$$('#menuBar [data-menu]').forEach(b => {
  const name = b.dataset.menu;
  b.onclick = () => { if (justClosed('menu')) return; if (menuName === name) closeMenu(); else openMenu(name); };
  b.addEventListener('mouseenter', () => { if (menuName && menuName !== name) openMenu(name); });      // like Photoshop: slide along the bar
});

$('#zoomBtn').onclick = e => { if (!justClosed('zoom')) zoomMenu(e.currentTarget); };
$('#exportBtn').onclick = e => { if (font.mode === 'font') exportFont(); else if (!justClosed('export')) exportMenu(e.currentTarget); };
$('#helpBtn').onclick = () => toggleHelp();
$('#help').onclick = () => toggleHelp(false);
function syncUndo() { $('#dUndo').disabled = !hist.length; $('#dRedo').disabled = !fut.length; }      // (the menu reads the history when it opens)
// design mode's buttons on the bottom bar
$('#dUndo').onclick = undo;
$('#dRedo').onclick = redo;
$('#dGrid').onclick = () => { ui.showGrid = !ui.showGrid; syncDesignBar(); draw(); };
$('#dZoomOut').onclick = () => zoomStep(-1, [cw / 2, chh / 2]);
$('#dZoomIn').onclick = () => zoomStep(1, [cw / 2, chh / 2]);
$('#dZoom').onclick = e => { if (!justClosed('zoom')) zoomMenu(e.currentTarget, true); };
$('#dFit').onclick = zoomToInk;
$('#dLayers').onclick = () => togglePanel('layers');
function syncDesignBar() {
  $('#dGrid').classList.toggle('on', !!ui.showGrid);
  $('#toolbar [data-tool="move"]').title = designing() ? 'Move (V)' : 'Move glyph (V)';
}

/* ----- panels: closed by default, draggable, dock to the left or right edge ----- */

const BAR_H = 32;                       // the menu bar's height (--bar-h in styles.css)
const UI_KEY = 'typegen.ui.v2';
const layout = {
  glyphs: { open: false, dock: 'left', x: 80, y: 80 },
  style: { open: false, dock: 'right', x: 400, y: 80 },
  preview: { open: true, dock: null, x: 16, y: -1 },
  brush: { open: false, dock: null, x: 70, y: 70 },
  circuit: { open: false, dock: null, x: 16, y: 64 },
  iron: { open: false, dock: null, x: 16, y: 64 },
  wing: { open: false, dock: null, x: 16, y: 64 },
  material: { open: false, dock: null, x: 16, y: 110 },
  processor: { open: false, dock: 'right', x: 400, y: 70 },
  brain: { open: false, dock: null, x: 420, y: 90 },
  layers: { open: true, dock: 'right', x: 400, y: 70 },      // design mode only (applyPanels hides it in the others)
};
try {
  const saved = JSON.parse(localStorage.getItem(UI_KEY));
  for (const id in layout) Object.assign(layout[id], saved?.[id]);
} catch (e) { /* default layout */ }
const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(layout)); } catch (e) { /* ignore */ } };

const panelEl = id => $('#p-' + id);
let peek = false;                       // glyph picker shown temporarily in the centre of the screen

function applyPanels() {
  for (const id in layout) {
    const st = layout[id], el = panelEl(id), isPeek = id === 'glyphs' && peek;
    el.hidden = !(st.open || isPeek) || (id === 'layers' && !designing());
    el.classList.toggle('peek', isPeek);
    el.classList.toggle('dock-left', !isPeek && st.dock === 'left');
    el.classList.toggle('dock-right', !isPeek && st.dock === 'right');
    if (st.y < 0) st.y = innerHeight - 290;         // clear of the toolbar and the brush status strip
    el.style.left = clamp(st.x, 0, innerWidth - 120) + 'px';
    el.style.top = clamp(st.y, BAR_H + 2, innerHeight - 60) + 'px';
  }
  $('#styleBtn').classList.toggle('on', layout.style.open);
  $('#previewBtn').classList.toggle('on', layout.preview.open);
  $('#glyphChip').classList.toggle('on', layout.glyphs.open || peek);
  $('#pinBtn').classList.toggle('on', layout.glyphs.open);
  $('#procBtn').classList.toggle('on', layout.processor.open);
  $('#brainBtn').classList.toggle('on', layout.brain.open);
  $('#dLayers').classList.toggle('on', layout.layers.open);
  $('#pinBtn').title = layout.glyphs.open ? 'Close panel' : 'Keep open as a panel';
}

// Space on the canvas that docked panels cover, so the glyph frame centres in what is left.
function insets() {
  let l = 0, r = 0;
  for (const id in layout) {
    const st = layout[id];
    if (!st.open || !st.dock || panelEl(id).hidden) continue;
    const w = panelEl(id).offsetWidth + 8;
    if (st.dock === 'left') l = Math.max(l, w); else r = Math.max(r, w);
  }
  return { l, r, t: BAR_H + 20, b: 104 };       // toolbar plus the brush status strip
}

// Only one panel per edge: whatever was docked there before floats beside it.
function resolveDock(id) {
  const side = layout[id].dock;
  if (!side) return;
  for (const other in layout) {
    const st = layout[other];
    if (other === id || !st.open || st.dock !== side) continue;
    st.dock = null;
    st.x = side === 'left' ? 280 : innerWidth - 560;
    st.y = 70;
  }
}

function relayout() { applyPanels(); saveUI(); fitView(); draw(); drawPreview(); }

function togglePanel(id, open = !layout[id].open) {
  if (layout[id].open === open) return;
  layout[id].open = open;
  if (id === 'glyphs') peek = false;
  if (open) resolveDock(id);
  relayout();
  if (id === 'brush' && open) nodeUI.refresh();
  if (id === 'processor' && open) processor.render();
  if (id === 'brain' && open) brainRender();
  if (id === 'layers' && open) renderLayers();
}

function setPeek(on) {
  if (peek === on || layout.glyphs.open) return;
  peek = on;
  applyPanels();
  if (on) tiles.get(curCp)?.scrollIntoView({ block: 'nearest' });
}

$$('.panel-head').forEach(head => {
  const el = head.parentElement, id = el.id.slice(2);
  head.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('button, input, select')) return;
    const r = el.getBoundingClientRect(), oy = e.clientY - r.top;
    let ox = e.clientX - r.left;
    const sx = e.clientX, sy = e.clientY, hint = $('#dockHint'), st = layout[id];
    let moved = false, side = null;
    head.setPointerCapture(e.pointerId);
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      if (!moved) {
        moved = true;
        if (id === 'glyphs' && peek) { peek = false; st.open = true; }
        st.dock = null;
        el.classList.add('dragging');
        applyPanels();                                     // a docked or peeking panel changes width when it comes loose:
        if (ox > el.offsetWidth - 24) ox = el.offsetWidth / 2;   // keep the grab point on it, without moving a panel that did not change
      }
      st.x = ev.clientX - ox;
      st.y = ev.clientY - oy;
      side = id === 'brush' ? null : ev.clientX < 48 ? 'left' : ev.clientX > innerWidth - 48 ? 'right' : null;   // the node editor only floats
      hint.hidden = !side;
      hint.className = side || '';
      applyPanels();
    };
    const up = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      head.removeEventListener('pointercancel', up);
      if (!moved) return;
      el.classList.remove('dragging');
      hint.hidden = true;
      if (side) { st.dock = side; resolveDock(id); }
      relayout();
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  });
});

$$('.p-close').forEach(b => { b.onclick = () => togglePanel(b.closest('.panel').id.slice(2), false); });
$('#styleBtn').onclick = () => togglePanel('style');
$('#previewBtn').onclick = () => togglePanel('preview');
$('#glyphChip').onclick = () => { if (layout.glyphs.open) togglePanel('glyphs', false); else setPeek(!peek); };
$('#pinBtn').onclick = () => togglePanel('glyphs');
$('#procBtn').onclick = () => togglePanel('processor');
$('#brainBtn').onclick = () => togglePanel('brain');
$('#brainOn').onchange = e => { snapBrain.on = e.target.checked; try { localStorage.setItem(BRAIN_ON, snapBrain.on ? '1' : '0'); } catch (er) { /* ignore */ } glyphChanged(); };
$('#glyphList').addEventListener('click', e => {
  const b = e.target.closest('.tile');
  if (!b) return;
  setPeek(false);
  selectGlyph(+b.dataset.cp);
});

/* ----- style panel ----- */

function syncGlyphUI() {
  $('#glyphChipChar').textContent = curCp === 32 ? '␣' : isPUA(curCp) ? '◇' : String.fromCodePoint(curCp);
}

const STYLE_FMT = {
  radius: v => Math.round(v * 200) + '%', cellScale: v => Math.round(v * 100) + '%',
  width: v => Math.round(v * 100) + '%', slant: v => v + '°', tracking: v => String(v),
};
function syncInputs() {
  const s = font.style;
  $('#fontName').value = font.name;
  $$('#shapeSeg button').forEach(b => b.classList.toggle('on', b.dataset.shape === s.shape));
  $$('[data-style]').forEach(el => {
    const k = el.dataset.style;
    if (el.type === 'checkbox') el.checked = !!s[k];
    else { el.value = s[k]; el.nextElementSibling.textContent = STYLE_FMT[k](+s[k]); }
    const row = el.closest('.row');                 // only show the controls this shape uses
    if (k === 'cellScale') row.hidden = s.shape === 'block';
    if (k === 'roundInner') row.hidden = s.shape !== 'block';
    if (k === 'radius') row.hidden = s.shape === 'circle' || s.shape === 'diamond';
  });
}

$('#fontName').addEventListener('input', e => { font.name = e.target.value; scheduleSave(); });
$('#fontName').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

$('#shapeSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-shape]');
  if (!b) return;
  checkpoint();
  font.style.shape = b.dataset.shape;
  syncInputs(); fontChanged();
});

let styleDirty = false;
$$('[data-style]').forEach(el => {
  el.addEventListener('input', () => {
    if (!styleDirty) { checkpoint(); styleDirty = true; }      // one undo step per slider drag
    const k = el.dataset.style;
    font.style[k] = el.type === 'checkbox' ? el.checked : +el.value;
    syncInputs(); fontChanged();
  });
  el.addEventListener('change', () => { styleDirty = false; });
});

$('#pvText').addEventListener('input', drawPreview);
$('#pvSize').addEventListener('input', drawPreview);

/* ----- project files ----- */

// Opens a .typegen.json (throws if it is not one). Its embedded engines / helpers / data are checked against their ids and
// kept (Locks.importEmbedded) before afterLoad locks any key the file has no lock for. Resolves once IndexedDB has them.
function openProject(text, opt) {
  const next = deserialize(text);
  const stored = Locks.importEmbedded(JSON.parse(text), opt);
  checkpoint();
  font = next;
  processor.reset();
  curCp = 65;
  afterLoad();
  if (next._media) { mediaImport(next._media); delete next._media; }     // pictures and videos the file carries
  return stored;
}
// A project can carry its own brush code. Code this browser does not know (not in IndexedDB, not in engines/) is only used if
// the user trusts the file; declined, those keys draw with the current code and show the padlock warning.
async function openProjectChecked(text) {
  let skip = [], o = null;
  try { o = JSON.parse(text); } catch (err) { /* not a project: openProject says so */ }
  if (o && o.engines && typeof o.engines === 'object') {
    // fail closed: if the check itself fails, none of the embedded code is trusted (those keys draw live, with the warning)
    try {
      const unknown = await Locks.unknownEmbedded(o);
      if (unknown.length && !await askDialog({ text: 'This project includes its own brush code. Only use it if you trust the file.', yes: 'Use it', no: 'Draw with current code', focus: 'no', primary: 'no' })) skip = unknown;
    } catch (err) { console.warn('locks: could not check the brush code in this project, none of it is used', err); skip = Object.keys(o.engines); }
  }
  return openProject(text, { skip });
}
$('#fileIn').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    await openProjectChecked(await file.text());
    toast('Opened ' + file.name);
  } catch (err) {
    toast('That file is not a Typegen project');
  }
});

/* ----- a picture behind the glyph to trace over (kept for this session only, never saved or exported) ----- */

$('#traceIn').addEventListener('change', e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    ui.traceImg = img;
    // a map of how deep inside the image's dark shapes every pixel is, for magnetic tracing
    try { ui.traceField = BR.fieldFromImage(img, img.width, img.height); } catch (err) { ui.traceField = null; }
    if (ui.traceField && !ui.traceField.d.some(v => v > 0)) ui.traceField = null;      // nothing in it to trace
    draw();
    toast(ui.traceField ? 'Tracing image loaded. Strokes drawn over its shapes snap onto them.' : 'Tracing image shown behind the glyph');
  };
  img.onerror = () => toast('Could not read that image');
  img.src = URL.createObjectURL(file);
});

/* ----- import an existing font as editable outlines ----- */

function commandsToPaths(cmds, k) {
  const paths = [], X = v => f3(v * k), Y = v => f3(-v * k);
  let nodes = null;
  const close = () => {
    if (nodes && nodes.length >= 2) {
      const a = nodes[0], b = nodes[nodes.length - 1];
      if (nodes.length > 2 && Math.hypot(a.x - b.x, a.y - b.y) < 1e-3) { a.ix = b.ix; a.iy = b.iy; nodes.pop(); }
      for (const n of nodes) {           // handles in a straight line through the point = smooth
        const ax = n.ix - n.x, ay = n.iy - n.y, bx = n.ox - n.x, by = n.oy - n.y;
        const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
        n.c = !(la > 1e-6 && lb > 1e-6 && Math.abs(ax * by - ay * bx) < 0.02 * la * lb && ax * bx + ay * by < 0);
      }
      if (nodes.length >= 2) paths.push({ closed: true, nodes });
    }
    nodes = null;
  };
  for (const c of cmds) {
    if (c.type === 'M') { close(); nodes = [mkNode(X(c.x), Y(c.y))]; continue; }
    if (c.type === 'Z') { close(); continue; }
    if (!nodes) continue;
    const last = nodes[nodes.length - 1], n = mkNode(X(c.x), Y(c.y));
    if (c.type === 'C') { last.ox = X(c.x1); last.oy = Y(c.y1); n.ix = X(c.x2); n.iy = Y(c.y2); }
    else if (c.type === 'Q') {
      const qx = X(c.x1), qy = Y(c.y1);
      last.ox = f3(last.x + (qx - last.x) * 2 / 3); last.oy = f3(last.y + (qy - last.y) * 2 / 3);
      n.ix = f3(n.x + (qx - n.x) * 2 / 3); n.iy = f3(n.y + (qy - n.y) * 2 / 3);
    }
    nodes.push(n);
  }
  close();
  return paths;
}

function importFont(buffer, fileName) {
  const src = opentype.parse(buffer), m = font.metrics;
  let capUnits = src.tables.os2 && src.tables.os2.sCapHeight;
  if (!capUnits) capUnits = src.charToGlyph('H').getBoundingBox().y2 || src.unitsPerEm * 0.7;
  const k = m.cap / capUnits;            // scale so the imported capitals sit on the cap-height guide
  checkpoint();
  let count = 0;
  for (const cp of new Set([...SET_CPS, ...customCps()])) {
    const gl = src.charToGlyph(String.fromCodePoint(cp));
    if (!gl || !gl.index) continue;
    const g = newGlyph(cp);
    g.paths = commandsToPaths(gl.path.commands, k);
    if (cp !== 32 && !g.paths.length) continue;
    g.adv = clamp(Math.round(gl.advanceWidth * k * 100) / 100, 0.5, 60);
    if (font.glyphs[cp]?.label) g.label = font.glyphs[cp].label;
    font.glyphs[cp] = g;
    count++;
  }
  if (!count) throw new Error('no glyphs');
  const xh = src.tables.os2 && src.tables.os2.sxHeight;
  if (xh) m.xh = clamp(Math.round(xh * k), 1, m.cap);
  m.ascent = clamp(Math.ceil(src.ascender * k), m.cap, 24);
  m.descent = clamp(Math.ceil(-src.descender * k), 1, 12);
  if (/^Untitled/.test(font.name)) font.name = (src.names.fontFamily?.en || fileName.replace(/\.[^.]+$/, '')).slice(0, 50) + ' Custom';
  setTool('node');
  afterLoad();
  toast(`Imported ${count} glyphs as editable outlines`);
}

$('#fontIn').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (typeof opentype === 'undefined') return toast('Font import is unavailable: vendor/opentype.min.js is missing');
  try {
    importFont(await file.arrayBuffer(), file.name);
  } catch (err) {
    toast('Could not read that font file (use .otf, .ttf or .woff)');
  }
});

/* ----- add character dialog ----- */

const dlg = $('#addDlg');
$('#addBtn').onclick = () => { $('#addChar').value = ''; $('#addLabel').value = ''; dlg.returnValue = ''; dlg.showModal(); };
dlg.addEventListener('close', () => {
  let cp = null, label;
  if (dlg.returnValue === 'char') {
    const v = $('#addChar').value.trim();
    const hex = /^U\+?([0-9a-f]{2,6})$/i.exec(v);
    cp = hex ? parseInt(hex[1], 16) : v ? v.codePointAt(0) : null;
    if (cp === null) return;
    if (cp < 32 || cp > 0xffff) return toast('Only characters up to U+FFFF are supported');
  } else if (dlg.returnValue === 'symbol') {
    cp = 0xe000;
    while (font.glyphs[cp]) cp++;
    label = $('#addLabel').value.trim().slice(0, 24) || 'symbol ' + (cp - 0xe000 + 1);
  } else return;
  if (!font.glyphs[cp]) {
    checkpoint();
    font.glyphs[cp] = newGlyph(cp);
    if (label) font.glyphs[cp].label = label;
    buildGlyphPanel();
    scheduleSave();
  }
  setPeek(false);
  selectGlyph(cp);
  if (isPUA(cp)) setTool('brush');
});

/* ----- keyboard ----- */

// ----- brush size and blade / thread, from the keyboard -----
const threadW = () => Math.max(0.025, Math.round(ui.brushW * 0.12 * 1000) / 1000);
function nudgeSize(dir) {
  const w = ui.brushW, step = w < 0.3 ? 0.02 : w < 1 ? 0.05 : 0.1;
  ui.brushW = clamp(Math.round((w + dir * step) * 100) / 100, 0.03, 4);
  toast('Size ' + ui.brushW.toFixed(2));
  nodeUI.preview(); draw();
}
function resizeHovered(dir) {
  const h = hover && hitStroke(hover);
  if (!h) return toast('Point at a stroke, then Shift + [ or ]');
  checkpoint();
  h.st.w = clamp(Math.round(h.st.w * (dir > 0 ? 1.12 : 1 / 1.12) * 1000) / 1000, 0.02, 6);
  glyphChanged();
}
// Held modes: while one of these keys is down, strokes are drawn as that kind instead of a plain blade.
const HOLD_KEYS = { x: 'thread', d: 'spindle', f: 'body', q: 'thorn', o: 'carve' };
let kindKey = null;                     // the kind key that is down right now: { k, t: when it went down, drew: a stroke was made with it }
const KIND_NAMES = { bare: 'Link', bundle: 'Bundle', pad: 'Pad', via: 'Via', ring: 'Ring', plane: 'Fill', thread: 'Thread', spindle: 'Spindle', body: 'Body', thorn: 'Thorn', carve: 'Carve', scroll: 'Scroll', twist: 'Twist', wave: 'Wave', hoop: 'Ring', frame: 'Frame', arch: 'Arch', spear: 'Finial', auto: 'Auto', shard: 'Shard', spike: 'Spike', plate: 'Plate', panel: 'Armour', strut: 'Link', joint: 'Hub', wing: 'Wing', vents: 'Vents', knot: 'Knot', husk: 'Husk', basket: 'Basket', post: 'Post', pales: 'Pales', fill: 'Fill', gate: 'Gate' };
const SIZE_KEYS = { 1: 0.12, 2: 0.2, 3: 0.3, 4: 0.45, 5: 0.65 };
function holdKind(kind) {
  if (kind && brushId() && !flowBrush()) return toast(KIND_NAMES[kind] + ' is a Cyber sigil stroke (hold the brush button and pick Cyber sigil)');
  const next = kind || ui.latch;        // letting go of the key falls back to the kind picked in the status strip
  if (ui.kind === next) return;
  ui.kind = next;
  if (kind && !brushId()) toast(KIND_NAMES[kind] + ' needs a node brush (hold the brush button and pick Cyber sigil)');
  draw();
}
window.addEventListener('blur', () => { holdKind(''); zoomKey = false; });

const TOOL_KEYS = { v: 'move', p: 'pen', k: 'shape', j: 'shape', u: 'shape', a: 'node', c: 'pencil', r: 'rect', g: 'fill', b: 'brush', l: 'line', w: 'width', e: 'eraser', h: 'hand' };
let tabDownAt = 0, tabOpened = false;

document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (menuName && !['control', 'shift', 'alt', 'meta', 'escape'].includes(k)) closeMenu();      // a shortcut pressed with a menu open runs, and the menu goes
  if (mod && k === 's') { e.preventDefault(); return saveProject(); }
  if (mod && k === 'k') { e.preventDefault(); return openPrefs(); }
  if (k === 'escape') { closePop(); setPeek(false); toggleHelp(false); finishPen(); return; }
  if (e.target.matches?.('input, select, textarea') || document.querySelector('dialog[open]')) return;      // (a window or question box is up: it owns the keys)
  if (lettering() && letteringKey(e, k)) return;
  if (k === 'tab') {                   // hold to peek at the glyphs, tap to keep the picker open
    e.preventDefault();
    if (e.repeat || layout.glyphs.open) return;
    tabDownAt = performance.now();
    tabOpened = !peek;
    if (!peek) setPeek(true);
    return;
  }
  if (mod && k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (mod && k === 'y') { e.preventDefault(); return redo(); }
  if (mod && (k === 'c' || k === 'v')) { e.preventDefault(); return runAct(k === 'c' ? 'copy' : 'paste'); }
  if (mod && (k === '=' || k === '+' || k === '-' || k === '_' || k === '0')) {      // Ctrl + / - / 0: the canvas zooms, not the page
    e.preventDefault();
    return k === '0' ? zoomToPct(100) : zoomStep(k === '-' || k === '_' ? -1 : 1);
  }
  if (k === 'z' && !mod && !e.altKey) { if (!zoomKey) { zoomKey = true; if (!drag) cv.style.cursor = 'zoom-in'; } return; }
  if (mod || e.altKey) return;
  if (k === 'enter') return finishPen();
  if (e.code === 'Space') { e.preventDefault(); spaceDown = true; cv.style.cursor = 'grab'; return; }
  if (k === 'b' && (ui.latch || ui.kind)) { ui.latch = ''; ui.kind = ''; draw(); }      // B: back to the plain blade
  if (designing() && (k === 'y' || k === 'f7')) { e.preventDefault(); return togglePanel('layers'); }
  if (designing() && k === 'r' && e.shiftKey) { setDesignUI({ rulers: !ui.rulers }); return renderLayers(); }      // (before R picks a tool)
  if (TOOL_KEYS[k]) return setTool(TOOL_KEYS[k]);
  if (k === 's') return togglePanel('style');
  if (k === 't') return togglePanel('preview');
  if (k === 'n' && e.shiftKey) return togglePanel('processor');
  if (k === 'n') return togglePanel('brush');
  if (k === '\\') return toggleZen();
  if (k === '?') return toggleHelp();
  if (k === '[' || k === ']') {         // like Photoshop: brush size while a brush is in hand; otherwise previous / next glyph
    const dir = k === ']' ? 1 : -1;
    return ['brush', 'line', 'width', 'shape'].includes(tool) ? nudgeSize(dir) : stepGlyph(dir);
  }
  if (k === '{' || k === '}') return resizeHovered(k === '}' ? 1 : -1);     // Shift + [ ]: the stroke under the pointer
  if (k === ',' || k === '.') return stepGlyph(k === '.' ? 1 : -1);
  if (HOLD_KEYS[k] && !e.shiftKey) {
    if (!e.repeat) { kindKey = { k, t: performance.now(), drew: false }; if (tool !== 'brush') setTool('brush'); }
    return holdKind(HOLD_KEYS[k]);
  }
  if (SIZE_KEYS[k] && !e.shiftKey && ['brush', 'line', 'width', 'shape'].includes(tool)) { ui.brushW = SIZE_KEYS[k]; toast('Size ' + ui.brushW.toFixed(2)); nodeUI.preview(); return draw(); }
  if (k === '!' || (e.shiftKey && e.code === 'Digit1')) { fitView(); return draw(); }
  if (e.shiftKey && e.code === 'Digit2') return zoomToInk();
  if (e.shiftKey && e.code === 'Digit0') return zoomToPct(100);
  if (k === '+' || k === '=') return zoomStep(1);
  if (k === '-' || k === '_') return zoomStep(-1);
  if (k === 'delete' || k === 'backspace') {
    if (tool === 'node' || tool === 'pen') { deleteSelection(); return; }   // never wipe the glyph mid-edit
    if (designing() && selMedia()) return deleteLayer(designSel);         // the selected picture, not the drawing
    return runAct('clear');
  }
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  if (arrows[k]) {
    e.preventDefault();
    if (designing() && nudgeMedia(...arrows[k], e.shiftKey)) return;
    if (isEmpty(G())) return;
    finishPen();
    sel = null;
    checkpoint();
    shiftGlyph(G(), ...arrows[k]);
    glyphChanged();
  }
});

document.addEventListener('keyup', e => {
  const kk = e.key.toLowerCase();
  if (HOLD_KEYS[kk] && kindKey && kindKey.k === kk) {
    // let go quickly without drawing = a tap: keep this kind on (or turn it off if it was on). Otherwise it was a hold.
    if (!kindKey.drew && performance.now() - kindKey.t < 350) ui.latch = ui.latch === HOLD_KEYS[kk] ? '' : HOLD_KEYS[kk];
    kindKey = null;
    ui.kind = ui.latch || '';
    draw();
  } else if (HOLD_KEYS[kk] === ui.kind && !kindKey) holdKind('');
  if (e.code === 'Space') { spaceDown = false; setTool(tool); }
  if (kk === 'z' && zoomKey) { zoomKey = false; if (!drag) setTool(tool); }
  if (e.key === 'Tab' && !layout.glyphs.open && tabDownAt) {
    const quick = performance.now() - tabDownAt < 250;
    tabDownAt = 0;
    if (quick) { if (!tabOpened) setPeek(false); return; }
    const t = $('#glyphList .tile:hover');
    setPeek(false);
    if (t) selectGlyph(+t.dataset.cp);
  }
});

let firstLayout = true;
new ResizeObserver(() => {
  resizeCanvas();
  // the window often reports a small size first and its real size a moment later: keep the glyph fitted until the
  // user pans or zooms themselves
  if (firstLayout || !view.user) { firstLayout = false; fitView(); }
  draw();
}).observe($('#canvasWrap'));
new ResizeObserver(drawPreview).observe($('.pv-scroll'));
window.addEventListener('resize', applyPanels);
window.addEventListener('resize', () => { barState = ''; syncBar(); });      // the option strip folds to fit the window
