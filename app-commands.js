/* Typegen app: ways to reach things that take no room on screen until they are wanted.
   - the command palette (Ctrl P): type a few letters of any menu item, tool, window, mode or brush, Enter runs it
   - the tool pie (hold `): the tools in a ring round the pointer; let go over one to take it. A quick flick in a
     tool's direction, let go before the ring has even shown, takes it too (a marking menu)
   - Shift \ : the window in use fills the work area, and back
   - keys that depend on where the pointer is: Ctrl D copies the layer (Design, with no selection; the node editor copies a node), Del over
     the Layers window removes the layer in hand
   - right-click on a glyph tile: what the canvas menu offers for that glyph
   None of this changes the Switcher (hold Tab), the Variant Switcher (Shift Tab), hold B or the held stroke keys.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- commands ---------------- */
let cmdAt = [0, 0];                     // where the pointer is (client px), for the pie's centre and the scoped keys
let cmdOver = null;                     // the element under it
addEventListener('pointermove', e => { cmdAt = [e.clientX, e.clientY]; cmdOver = e.target; }, true);
addEventListener('pointerdown', e => { cmdAt = [e.clientX, e.clientY]; cmdOver = e.target; }, true);
const cmdOverIs = sel => !!(cmdOver && cmdOver.closest && cmdOver.closest(sel));
const cmdTyping = e => e.target.matches?.('input, select, textarea') || !!document.querySelector('dialog[open]');

/* ----- the command palette ----- */
const cmdBox = document.createElement('div');
cmdBox.id = 'cmdPal'; cmdBox.className = 'ui'; cmdBox.hidden = true;
cmdBox.setAttribute('role', 'dialog'); cmdBox.setAttribute('aria-label', 'Search commands');
cmdBox.innerHTML = '<input type="text" spellcheck="false" autocomplete="off" placeholder="Search commands, tools, windows, brushes…" aria-label="Search commands" role="combobox" aria-expanded="true" aria-controls="cmdList"><div id="cmdList" role="listbox"></div>';
document.body.append(cmdBox);
const cmdIn = cmdBox.querySelector('input'), cmdList = cmdBox.querySelector('#cmdList');
let cmdItems = [], cmdShown = [], cmdSel = 0, cmdFrom = null;
// everything that can be run, gathered when the palette opens (so ticks, names and what is available are current)
function cmdGather() {
  const out = [], seen = new Set();
  const add = (group, label, run, kbd, on) => { const key = group + label; if (seen.has(key) || !run) return; seen.add(key); out.push({ group, label: String(label).trim(), run, kbd: kbd || '', on: !!on }); };
  const MENUS = [['file', 'File'], ['edit', 'Edit'], ['layer', 'Layer'], ['select', 'Select'], ['view', 'View'], ['window', 'Window'], ['help', 'Help']];
  for (const [id, name] of MENUS) for (const it of menuItems(id)) if (it !== 'sep' && it.run && !it.disabled && !it.slider && !it.input) add(name, it.label, it.run, it.kbd, it.checked);
  for (const t of modeHook('paletteTools')) if (TOOL_INFO[t]) add('Tool', TOOL_INFO[t][0].split(' — ')[0], () => setTool(t), TOOL_INFO[t][1], tool === t);
  for (const [m, name] of [['design', 'Design'], ['font', 'Font'], ['lettering', 'Lettering'], ['3d', '3D']]) add('Mode', name, () => setMode(m), '', font.mode === m);
  for (const b of font.brushes) add('Brush', b.name, () => { ui.nib = 'brush:' + b.id; setTool('brush'); nodeUI.refresh(); }, '', ui.nib === 'brush:' + b.id);
  add('Preferences', 'Brush locks', () => openPrefs('locks'), 'Ctrl K'); add('Preferences', 'Interface', () => openPrefs('interface')); add('Preferences', 'Brush AI', () => openPrefs('brain'));
  if (designing()) for (const it of adjustMenuItems()) if (it !== 'sep') add('Adjustment layer', it.label, it.run);
  if (designing()) { add('Layer Style', 'Layer Style…', () => openFx({ kind: 'layer' }), 'Shift F'); for (const t of TGLayerFx.TYPES) add('Layer Style', FX_NAMES[t] + '…', () => openFx({ kind: 'layer' }, t)); }
  else add('Layer Style', 'Typeface styles…', () => openFx({ kind: 'typeface' }), 'F');
  add('Layer Style', 'Brush processor', () => openFx({ kind: 'brush' }), 'Shift N');
  add('Window', 'Maximize the window in use', () => cmdMaximize(), 'Shift \\');
  return out;
}
// every word typed must be somewhere in "Group Label"; names that start with what was typed come first
function cmdFilter(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = cmdItems.filter(it => { const t = (it.group + ' ' + it.label).toLowerCase(); return words.every(w => t.includes(w)); });
  const first = q.trim().toLowerCase();
  return hit.sort((a, b) => (b.label.toLowerCase().startsWith(first) - a.label.toLowerCase().startsWith(first))).slice(0, 60);
}
function cmdRender() {
  cmdShown = cmdFilter(cmdIn.value);
  cmdSel = clamp(cmdSel, 0, Math.max(0, cmdShown.length - 1));
  cmdList.replaceChildren(...cmdShown.map((it, i) => {
    const row = document.createElement('div');
    row.className = 'cmd-row' + (i === cmdSel ? ' on' : ''); row.id = 'cmd-' + i;
    row.setAttribute('role', 'option'); row.setAttribute('aria-selected', i === cmdSel ? 'true' : 'false');
    const g = document.createElement('span'); g.className = 'cmd-g'; g.textContent = it.group;
    const l = document.createElement('span'); l.className = 'cmd-l'; l.textContent = (it.on ? '✓ ' : '') + it.label;
    row.append(g, l);
    if (it.kbd) { const k = document.createElement('kbd'); k.textContent = it.kbd; row.append(k); }
    row.addEventListener('pointerdown', ev => { ev.preventDefault(); cmdRun(it); });
    row.addEventListener('pointermove', () => { if (cmdSel !== i) { cmdSel = i; cmdMark(); } });
    return row;
  }));
  if (!cmdShown.length) cmdList.append(Object.assign(document.createElement('div'), { className: 'cmd-none', textContent: 'Nothing by that name' }));
  cmdIn.setAttribute('aria-activedescendant', cmdShown.length ? 'cmd-' + cmdSel : '');
}
function cmdMark() {
  [...cmdList.children].forEach((r, i) => { r.classList.toggle('on', i === cmdSel); r.setAttribute('aria-selected', i === cmdSel ? 'true' : 'false'); });
  cmdList.children[cmdSel]?.scrollIntoView({ block: 'nearest' });
  cmdIn.setAttribute('aria-activedescendant', 'cmd-' + cmdSel);
}
function cmdOpen() {
  if (!cmdBox.hidden) return cmdClose();
  closePop();
  cmdFrom = document.activeElement !== document.body ? document.activeElement : null;
  cmdItems = cmdGather(); cmdIn.value = ''; cmdSel = 0;
  cmdBox.hidden = false;
  cmdRender();
  cmdIn.focus();
}
function cmdClose() {
  if (cmdBox.hidden) return;
  cmdBox.hidden = true;
  if (cmdBox.contains(document.activeElement)) document.activeElement.blur();
  if (cmdFrom && cmdFrom.isConnected && kbdMode()) cmdFrom.focus();
  cmdFrom = null;
}
function cmdRun(it) { cmdClose(); try { it.run(); } catch (e) { toast('That did not work: ' + (e && e.message || e)); } }
cmdIn.addEventListener('input', () => { cmdSel = 0; cmdRender(); });
cmdIn.addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (cmdShown.length) { cmdSel = (cmdSel + (e.key === 'ArrowDown' ? 1 : -1) + cmdShown.length) % cmdShown.length; cmdMark(); } }
  else if (e.key === 'Enter') { e.preventDefault(); if (cmdShown[cmdSel]) cmdRun(cmdShown[cmdSel]); }
  else if (e.key === 'Escape' || e.key === 'Tab' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p')) { e.preventDefault(); cmdClose(); }
});
addEventListener('pointerdown', e => { if (!cmdBox.hidden && !cmdBox.contains(e.target)) cmdClose(); }, true);

/* ----- the tool pie: hold ` ----- */
const PIE_WAIT = 170, PIE_R = 74, PIE_DEAD = 22;      // ms before the ring shows; its radius; how far the pointer must go to pick
const pieEl = document.createElement('div');
pieEl.id = 'toolPie'; pieEl.className = 'ui'; pieEl.hidden = true; pieEl.setAttribute('aria-hidden', 'true');
document.body.append(pieEl);
let pie = null;                         // { c: [x, y], tools, timer, shown, pick }
// each mode's tools in the command palette (`paletteTools`) and on the tool pie (`pieTools`), app-modes.js
const pieTools = () => modeHook('pieTools');
defineMode('design', { pieTools: () => ['move', 'hand', 'pen', 'node', 'text', 'brush', 'line', 'eraser'], paletteTools: () => ['move', 'hand', ...PSEL_TOOLS, 'pen', 'node', 'text', 'board', 'frame3d', 'shapes', 'crop', 'bucket', 'brush', 'line', 'width', 'shape', 'eraser', 'stamp', 'heal', 'spot'] });
defineMode('lettering', { pieTools: () => ['move', 'pen', 'node', 'brush', 'line', 'width', 'shape', 'eraser'], paletteTools: () => ['move', 'pen', 'node', 'brush', 'line', 'width', 'shape', 'eraser'] });
defineMode('font', { pieTools: () => ['move', 'pen', 'node', 'brush', 'line', 'width', 'pencil', 'eraser'], paletteTools: () => ['move', 'pen', 'node', 'brush', 'line', 'width', 'shape', 'pencil', 'rect', 'fill', 'eraser'] });
// the tool the pointer points at from the centre: the first is straight up, the rest go round clockwise
function piePick() {
  const dx = cmdAt[0] - pie.c[0], dy = cmdAt[1] - pie.c[1];
  if (Math.hypot(dx, dy) < PIE_DEAD) return -1;
  const n = pie.tools.length, a = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
  return Math.round(a / (Math.PI * 2 / n)) % n;
}
function pieShow() {
  pie.shown = true;
  const n = pie.tools.length;
  pieEl.replaceChildren(...pie.tools.map((t, i) => {
    const a = -Math.PI / 2 + i * Math.PI * 2 / n, b = document.createElement('div');
    b.className = 'pie-item' + (t === tool ? ' cur' : '');
    b.style.left = (Math.cos(a) * PIE_R) + 'px'; b.style.top = (Math.sin(a) * PIE_R) + 'px';
    b.innerHTML = icon(t) + '<span></span><kbd></kbd>';
    b.querySelector('span').textContent = TOOL_INFO[t][0].split(' — ')[0];
    b.querySelector('kbd').textContent = TOOL_INFO[t][1];
    return b;
  }));
  pieEl.style.left = pie.c[0] + 'px'; pieEl.style.top = pie.c[1] + 'px';
  pieEl.hidden = false;
  pieMark();
}
function pieMark() {
  if (!pie) return;
  pie.pick = piePick();
  if (pie.shown) [...pieEl.children].forEach((b, i) => b.classList.toggle('on', i === pie.pick));
}
function pieEnd(take) {
  if (!pie) return;
  clearTimeout(pie.timer);
  const p = pie; pie = null;
  pieEl.hidden = true;
  if (take && p.pick >= 0) { setTool(p.tools[p.pick]); if (!p.shown) toast(TOOL_INFO[p.tools[p.pick]][0].split(' — ')[0]); }      // (a flick: say what was taken)
}
addEventListener('pointermove', () => { if (pie) pieMark(); }, true);
addEventListener('blur', () => pieEnd(false));

/* ----- the window in use, filling the work area (Shift \) ----- */
function cmdMaximize() {
  const was = document.querySelector('.panel.maxed');
  if (was) { was.classList.remove('maxed'); relayout(); afterShow(was.id.slice(2)); return; }
  const id = activeWin && shownIn(activeWin) ? activeWin : PANEL_IDS.find(shownIn);
  if (!id) return toast('No window is open to maximize');
  panelEl(id).classList.add('maxed');
  afterShow(id);
  if (id === 'brush') setTimeout(() => nodeUI.refresh(), 0);
  toast(panelName(id) + ' fills the work area: Shift \\ or Esc puts it back');
}

/* ----- keys ----- */
addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && !e.altKey && k === 'p') { e.preventDefault(); e.stopImmediatePropagation(); return cmdOpen(); }      // (never the browser's Print)
  if (modeHook('ownsPlainKeys')) return;      // (a mode whose view owns the keys, the 3D mode: no tool pie or pointer-scoped keys)
  if (!cmdBox.hidden || cmdTyping(e)) return;
  if (e.key === 'Escape' && document.querySelector('.panel.maxed')) cmdMaximize();
  if (kbdNav(e)) return;
  if (e.code === 'Backquote' && !mod && !e.altKey && !e.shiftKey) {      // hold `: the tool pie
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat || pie) return;
    pie = { c: cmdAt.slice(), tools: pieTools().filter(t => TOOL_INFO[t]), shown: false, pick: -1, timer: 0 };
    if (!pie.c[0] && !pie.c[1]) pie.c = [innerWidth / 2, innerHeight / 2];
    pie.timer = setTimeout(() => { if (pie) pieShow(); }, PIE_WAIT);
    return;
  }
  if (e.key === '|' && !mod && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); return cmdMaximize(); }
  // where the pointer is decides what a key means
  if (mod && !e.altKey && !e.shiftKey && k === 'd' && designing() && !cmdOverIs('#p-brush') && !e.target.closest?.('#p-brush')) {      // (a pixel selection, a selection tool or a step takes Ctrl D first: pselDeselectKey, app-select.js)
    e.preventDefault(); e.stopImmediatePropagation(); return duplicateLayer(currentLayer().id); }
  if ((k === 'delete' || k === 'backspace') && !mod && designing() && cmdOverIs('#p-layers')) { e.preventDefault(); e.stopImmediatePropagation(); return deleteLayer(currentLayer().id); }
}, true);
addEventListener('keyup', e => { if (e.code === 'Backquote' && pie) { pieMark(); pieEnd(true); } }, true);

/* ----- right-click a glyph tile: that glyph's own menu ----- */
$('#glyphList').addEventListener('contextmenu', e => {
  const t = e.target.closest('.tile');
  if (!t) return;
  e.preventDefault();
  selectGlyph(+t.dataset.cp);
  const empty = isEmpty(G());
  openPop([
    { label: 'Copy glyph', kbd: 'Ctrl C', disabled: empty, run: () => runAct('copy') },
    { label: 'Paste glyph', kbd: 'Ctrl V', run: () => runAct('paste') },
    'sep',
    { label: 'Flip horizontal', disabled: empty, run: () => runAct('flipH') },
    { label: 'Flip vertical', disabled: empty, run: () => runAct('flipV') },
    { label: 'Fit width to shape', disabled: empty, run: () => runAct('fit') },
    { label: 'Pixel starter shape', run: () => runAct('trace') },
    'sep',
    { label: 'Clear glyph', kbd: 'Del', disabled: empty, run: () => runAct('clear') },
  ], e.clientX, e.clientY, false, 'tileMenu');
});
