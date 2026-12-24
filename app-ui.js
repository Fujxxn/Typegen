/* Typegen app: UI wiring: toolbar, the shared popup, menu bar, panels, style panel, project files, tracing image, font import, add character, keyboard.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- UI wiring ---------------- */
// The canvas fills the window. Everything else floats: one toolbar, two corner chips,
// and panels that stay closed until asked for. Settings live behind interactions:
// hold a tool, right-click the glyph, hold Tab, drag the frame's edges and guides.

// a name in a sentence keeps to itself: an Arabic or Hebrew one turned round the figures and words after it (“שלום” · 72 px)
const nameApart = (s, name) => (/[\u0590-\u08ff\ufb1d-\ufefc]/.test(s) ? (name && s.includes(name) && !s.includes('“') ? s.replace(name, () => '\u2068' + name + '\u2069') : s.replace(/“[^”]*”?/g, m => '\u2068' + m + '\u2069')) : s);
let toastTimer = 0;
// tip: said at the foot of the canvas, clear of the bars and windows, and gone with the first press on the canvas
function toast(msg, ms = 2600, tip = false) {
  const t = $('#toast');
  t.classList.toggle('tip', tip);
  t.textContent = nameApart(String(msg)); t.hidden = false;
  toastAway();
  announce(msg);                        // (read out by screen readers: a11y.js)
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, Math.max(ms, 1000 + 50 * msg.length));      // (long enough to be read)
}
// the pointer comes to where the message is (work goes on under it): it fades out of the way, and is back when the pointer leaves
let toastAt = [-1e4, -1e4];
function toastAway(e) {
  if (e) toastAt = [e.clientX, e.clientY];
  const t = $('#toast');
  if (t.hidden) return;
  const r = t.getBoundingClientRect(), near = 14;
  t.classList.toggle('away', toastAt[0] > r.left - near && toastAt[0] < r.right + near && toastAt[1] > r.top - near && toastAt[1] < r.bottom + near);
}
for (const type of ['pointermove', 'pointerdown']) addEventListener(type, toastAway, { capture: true, passive: true });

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
  text: '<path d="M3 3.5h10M8 3.5V13M6 13h4"/>',
  board: '<path d="M4.5 1.5v13M11.5 1.5v13M1.5 4.5h13M1.5 11.5h13"/>',
  frame3d: '<path d="M8 1.8l5.5 3.1v6.2L8 14.2l-5.5-3.1V4.9z"/><path d="M2.5 4.9L8 8l5.5-3.1M8 8v6.2"/>',
  shapes: '<rect x="2" y="2" width="12" height="12" rx="4"/><circle cx="11.2" cy="4.8" r="1.4"/>',
  crop: '<path d="M4.5 1.5v10h10M1.5 4.5h10v10"/>',
  mrect: '<rect x="2" y="3" width="12" height="10" stroke-dasharray="2.2 1.6"/>', moval: '<ellipse cx="8" cy="8" rx="6.2" ry="5" stroke-dasharray="2.2 1.6"/>',
  mrow: '<path d="M1.5 8h13" stroke-dasharray="2.2 1.6"/><path d="M4 5.5v5M12 5.5v5"/>', mcol: '<path d="M8 1.5v13" stroke-dasharray="2.2 1.6"/><path d="M5.5 4h5M5.5 12h5"/>',
  lasso: '<path d="M4.6 10.4C2.9 9.6 1.8 8.3 1.8 6.8c0-2.6 2.8-4.6 6.2-4.6s6.2 2 6.2 4.6-2.8 4.6-6.2 4.6c-.7 0-1.4-.1-2-.2"/><circle cx="4.9" cy="11" r="1.3"/><path d="M4.3 12.2c.3 1-.2 1.7-1 2.1"/>',
  plasso: '<path d="M5 11L2 5.5l6-3.2 6 3-3 5.5z"/><circle cx="5" cy="11" r="1.2"/><path d="M4.4 12.1c.2.9-.2 1.6-.9 2"/>',
  mlasso: '<path d="M5 11L2 5.5l6-3.2 6 3-2 3.7"/><path d="M9 9.5v2.2a2.3 2.3 0 004.6 0V9.5M9 10.7h1.5M12.1 10.7h1.5"/><circle cx="5" cy="11" r="1.2"/>',
  osel: '<path d="M2 5V2h3M11 2h3v3M2 11v3h3"/><path d="M8 7l6.2 2.4-2.6 1 -1 2.6z" fill="currentColor"/><circle cx="6.3" cy="6" r="1.6"/>',
  qsel: '<path d="M13.8 2.2L8.2 7.8"/><path d="M8.4 7.6c-1.2-.4-2.3.1-2.6 1.3-.2.8-.8 1.1-1.5 1.1 1 1.3 4.2 1.4 4.9-.6.2-.7-.1-1.4-.8-1.8z"/><path d="M2 8a6 6 0 016-6M2 11.5c.5 1.6 2.4 2.7 5 2.7" stroke-dasharray="1.8 1.5"/>',
  wand: '<path d="M2.5 13.5L9 7"/><path d="M11.5 1.5v3M11.5 7.5v3M8 6h2M13 6h2M9 3.5l1.2 1.2M14 3.5l-1.2 1.2M14 8.5l-1.2-1.2"/>',
  sbrush: '<path d="M13.5 2.5L8 8"/><path d="M8.2 7.8c-1.1-.4-2.1.1-2.4 1.2-.2.8-.7 1-1.4 1 .9 1.3 4 1.4 4.6-.6.2-.6-.2-1.3-.8-1.6z"/><path d="M1.8 13.8h12" stroke-dasharray="2 1.6"/>',
  bucket: '<path d="M7.2 3.2l5.6 5.6-4.6 4.6a1.4 1.4 0 01-2 0L2.6 9.8a1.4 1.4 0 010-2z"/><path d="M2.4 8.8h10.4M7.2 3.2L5.4 1.4"/><path d="M14.2 10.6c.9 1.3 1.3 2 1.3 2.6a1.3 1.3 0 01-2.6 0c0-.6.4-1.3 1.3-2.6z" fill="currentColor" stroke="none"/>',
  sweep: '<path d="M1.5 12C5 4 10 2.5 14.5 3"/><path d="M1.5 4C6 4.5 11 7 14.5 13"/><path d="M5.2 6.6c1.6 1 2.5 1.3 4.4.3" stroke-width="2.6"/>',
};
const icon = name => `<svg viewBox="0 0 16 16">${ICONS[name]}</svg>`;
// each tool: its name — what it does in a line, and its key
const TOOL_INFO = {
  move: ['Move — pick something and drag it', 'V'], hand: ['Hand — drag the view (or hold Space)', 'H'], text: ['Text — click and type, or drag a box', 'T'], board: ['Artboard — draw a page, or pick a size', 'Shift V'], frame3d: ['3D frame — drag a box, then build in it', ''], shapes: ['Shape layer — drag a box; its handles round it, bend its sides, add a tail', 'U'], crop: ['Crop — click a picture, drag the handles, Enter', 'C'],
  pencil: ['Grid pencil — fill squares one by one', 'C'], rect: ['Grid block — drag a block of squares', 'R'], fill: ['Grid fill — fill a closed area of squares', 'G'], bucket: ['Paint bucket — click to fill (Alt: take the colour)', 'G'],
  mrect: ['Rectangular marquee — drag round an area', 'M'], moval: ['Elliptical marquee — drag round an area', 'Shift M'], mrow: ['Single row marquee — click a row one pixel high', ''], mcol: ['Single column marquee — click a column one pixel wide', ''],      // pixel selections (app-select.js)
  lasso: ['Lasso — draw round an area by hand', 'Shift L'], plasso: ['Polygonal lasso — click corner by corner', 'Shift L'], mlasso: ['Magnetic lasso — follows edges in a picture', 'Shift L'],
  osel: ['Object selection — click a thing, or drag round it', 'Shift W'], qsel: ['Quick selection — paint over it', 'Shift W'], wand: ['Magic wand — click a colour to select what is like it', 'Shift W'], sbrush: ['Selection brush — paint the area to select', 'Shift W'],
  brush: ['Brush — draw by hand', 'B'], line: ['Line — a straight stroke of the brush in hand', 'L'], eraser: ['Eraser — rub out what is there', 'E'],
  stamp: ['Clone stamp — Alt + click where to copy from, then paint', 'S'], heal: ['Healing brush — copies and blends in; Alt + click where from', 'J'], spot: ['Spot healing — paint over a spot', 'J'],      // on a picture (app-retouch.js)
  pen: ['Pen — click corners, drag curves', 'P'], node: ['Edit points — drag the points of a stroke or shape', 'A'], width: ['Thickness — drag on a stroke', 'W'],
  shape: ['Brush — Tribal shapes (paint; click a gap to fill; Shift-drag: line; Alt: carve)', 'K'],
  sweep: ['Shape', 'K'], paint: ['Shape', 'K'],
};
// One toolbar button per kind of tool; its dropdown lists the specific ones, a list in a list being a section of its own.
// slotTool: the tool each button shows (the one last used), and, for the keys that step through one kind of selection, the
// last of each selection section (SLOT_PARTS; app-select.js).
const SLOT_PARTS = { marquee: ['mrect', 'moval', 'mrow', 'mcol'], lassos: ['lasso', 'plasso', 'mlasso'], objects: ['osel', 'qsel', 'wand', 'sbrush'] };
const SLOT_LIST = { go: [['move', 'hand']], select: Object.values(SLOT_PARTS), vector: [['pen', 'node', 'width']], shapes: [['shapes', 'vrect', 'vellipse', 'vline'], ['sbuild']], draw: [['brush', 'line', 'bucket', 'gradient', 'shape']], grid: [['pencil', 'rect', 'fill']], frame: [['board', 'frame3d', 'crop']], erase: [['eraser'], ['stamp', 'heal', 'spot']] };
const SLOTS = Object.fromEntries(Object.entries(SLOT_LIST).map(([k, v]) => [k, v.flat()]));
const slotTool = { go: 'move', select: 'mrect', marquee: 'mrect', lassos: 'lasso', objects: 'osel', vector: 'pen', shapes: 'shapes', draw: 'brush', grid: 'pencil', frame: 'board', erase: 'eraser' };
// the tools of a button that the mode has, and the one it shows
const slotTools = s => SLOTS[s].filter(t => modeHook('toolOk', t));
const slotShows = s => { const ts = slotTools(s); return ts.includes(slotTool[s]) ? slotTool[s] : ts[0] || SLOTS[s][0]; };
const NIBS = [['round', 'Marker — even line'], ['ink', 'Ink brush — thick and thin'], ['flat', 'Calligraphy nib']];       // which tool each grouped button currently shows

// The Move tool taken automatically (a picture was placed, or a picture's row was clicked) remembers the drawing tool it
// replaced: picking a drawing layer again hands that tool back, so drawing carries on without a trip to the toolbar.
// which tools a mode has (its `toolOk` hook, app-modes.js): the pixel grid's tools are the font's; text layers,
// artboards, 3D frames and shape layers are design mode's
const PIXEL_TOOLS = ['pencil', 'rect', 'fill'], DESIGN_TOOLS = [...SLOTS.select, 'text', 'board', 'frame3d', 'shapes', 'vrect', 'vellipse', 'vline', 'sbuild', 'gradient', 'crop', 'bucket', 'stamp', 'heal', 'spot'];
defineMode('design', { toolOk: t => !PIXEL_TOOLS.includes(t) });
defineMode('lettering', { toolOk: t => !PIXEL_TOOLS.includes(t) && !DESIGN_TOOLS.includes(t) });
defineMode('font', { toolOk: t => !DESIGN_TOOLS.includes(t) });
let toolBeforeMove = null;
function moveToolFor() { const was = tool; if (was === 'move' || was === 'text') return; setTool('move'); toolBeforeMove = was; }
// the toolbar's buttons: what each shows, which is in hand, its tooltip (the mode may have only some of a button's tools)
function syncTools() {
  $$('#toolbar [data-tool], #toolbar [data-slot]').forEach(b => {
    const s = b.dataset.slot, name = s ? slotShows(s) : b.dataset.tool, more = s && slotTools(s).length > 1;
    b.innerHTML = icon(name);
    b.classList.toggle('on', name === tool);
    if (s) {
      b.classList.toggle('has-more', more);
    }
    if (TOOL_INFO[name]) {              // its name and key, what it does, and what else is behind the button
      const [label, key] = name === 'move' && inFont() ? ['Move glyph — drag the letter', 'V'] : TOOL_INFO[name], [what, does] = label.split(' — '), rest = more ? slotTools(s).filter(t => t !== name && t !== 'shape').map(t => TOOL_INFO[t][0].split(' — ')[0]) : [];
      b.title = [what + (key ? ` (${key})` : ''), does && does[0].toUpperCase() + does.slice(1), rest.length && 'Click again for ' + (rest.length > 3 ? rest.slice(0, 3).join(', ') + '…' : rest.join(', '))].filter(Boolean).join('\n');
    }
    if (TOOL_INFO[name]) b.dataset.key = TOOL_INFO[name][1];          // (the key is named in the tooltip, not on the button)
  });
}
function setTool(t) {
  toolBeforeMove = null;                // (any tool picked by hand forgets it)
  if (t === 'sweep' || t === 'paint') t = 'shape';      // Sweep & fill and Paint & sharpen are now parts of the one Shape tool
  if (!modeHook('toolOk', t)) t = 'brush';      // a tool the mode does not have: the Brush (each mode's `toolOk`, below)
  if (t !== 'board' && t !== 'move' && typeof clearBoardSel === 'function') clearBoardSel();
  if (t !== 'text' && typeof commitText === 'function') commitText();
  if (t !== 'pen') finishPen();
  if (t !== 'node') sel = null;
  tool = t;
  for (const o of [SLOTS, SLOT_PARTS]) for (const s in o) if (o[s].includes(t)) slotTool[s] = t;
  if (window.SweepHUD) { if (t === 'shape' && SweepHUD.wanted()) SweepHUD.show(); else if (t !== 'shape') SweepHUD.hide(); }      // the how-to panel goes with the Shape tool
  syncTools();
  syncFine();
  draw();
  if (typeof syncOptBar === 'function') syncOptBar();
  if (typeof rtToolChanged === 'function') rtToolChanged(t);      // the Crop tool's frame on the selected picture (app-retouch.js)
  if (designing() && layout.props && layout.props.open && typeof renderProps === 'function') renderProps();      // (Type shows what the Dynamic text bar does not, and that bar goes with the tool)
  syncCursor();      // (app-cursors.js)
}

/* ----- one shared popup: main menu, right-click menu, tool flyouts ----- */

const pop = $('#pop');
let popOwner = null, lastClosed = { owner: null, t: 0 };
let menuSlidAt = 0;                      // when sliding along the menu bar opened a menu: a press on its title right after means "this one", not "close it"
const menuSlid = () => performance.now() - menuSlidAt < 400;

// Long menus stay short by folding what is used less into the rows themselves. Item lists stay flat (the command palette
// and the tests read them as they are); only the drawing folds them:
//   fold: 'Name'      rows with the same fold become one row "Name ›" whose submenu opens on hover (or → / Enter);
//                     one of them with head: true is the row's own switch (its ✓ as a pill on the row, its key)
//   inline: 'Name'    rows with the same inline name become one row of small buttons (short: the button's text);
//                     keep: true leaves the menu open (zoom steps)
//   sub: [...] | () => [...]     a submenu of its own; a sub(…) helper's run with .items is read the same way
//   more: true + run that opens a menu: that menu opens beside the row instead of in its place
// A ticked row in a menu that can be built again (the menu bar, a fold, openPop(() => items)) is switched in place: the
// menu stays open and shows the new state. Key hints show on the row under the pointer or in focus.
// From the keyboard (a11y.js): a menu opened with the keys takes focus on its first item; Up / Down, Home / End move,
// Enter picks, → opens a submenu and ← closes it, Esc closes and hands focus back to the button that opened it, Left /
// Right move along the menu bar.
let popFrom = null;                     // what had focus when a menu was opened from the keyboard
let popStack = [];                      // the open panels: [{ el, src, row }], 0 is #pop; src() gives its items again (null: it can't)
let popCapture = null;                  // a "more" row clicked: the menu its run opens goes beside it ({ level, row, focus, until })
let popHoverT = 0;
const popSubOf = it => it && it !== 'sep' && (it.foldOf ? 'fold' : it.sub ? 'sub' : it.run && it.run.items ? 'items' : it.more && it.run ? 'run' : null);
const popClean = list => list.filter((it, i, a) => !(it === 'sep' && (!i || a[i - 1] === 'sep' || i === a.length - 1)));
function popFold(items) {
  const out = [], folds = new Map(), rows = new Map();
  for (const it of items.filter(Boolean)) {
    if (it !== 'sep' && it.fold) {
      let f = folds.get(it.fold);
      if (!f) { f = { label: it.fold, foldOf: it.fold, members: [] }; folds.set(it.fold, f); out.push(f); }
      if (it.head) f.head = it; else f.members.push({ ...it, fold: undefined });      // (in its submenu it is a plain row)
    } else if (it !== 'sep' && it.inline) {
      let r = rows.get(it.inline);
      if (!r) { r = { inlineRow: it.inline, members: [] }; rows.set(it.inline, r); out.push(r); }
      r.members.push(it);
    } else out.push(it);
  }
  return popClean(out.map(o => {
    if (o.foldOf) {
      o.members = popClean(o.members);
      const real = o.members.filter(m => m !== 'sep');
      if (!real.length) return o.head ? { ...o.head, fold: undefined, head: undefined } : null;
      if (real.length === 1 && !o.head) return { ...real[0], fold: undefined };      // (a fold of one row: that row)
      o.disabled = !o.head && real.every(m => m.disabled);
      if (o.disabled) o.why = menuWhy(real[0]);
      if (o.head) { o.checked = o.head.checked; o.kbd = o.head.kbd; o.hint = o.head.hint; }
    }
    if (o.inlineRow && o.members.length === 1) return { ...o.members[0], inline: undefined };
    return o;
  }).filter(Boolean));
}
function popPanel(level) {
  if (!level) return pop;
  let el = popStack[level] && popStack[level].el;
  if (!el) { el = document.createElement('div'); el.className = 'menu pop-sub'; el.setAttribute('role', 'menu'); el.addEventListener('keydown', popKeys); el.addEventListener('mouseenter', () => clearTimeout(popHoverT)); document.body.append(el); }
  return el;
}
function popCloseFrom(level) {
  for (const p of popStack.splice(level)) { if (p.el !== pop) p.el.remove(); if (p.row) p.row.classList.remove('open'); }
}
// why a row is greyed: its own `why`, else the reason for its name (its tooltip here; the command palette lists the row with it)
const MENU_WHY = [
  [/^Undo/, 'Nothing to undo yet'], [/^Redo/, 'Nothing has been undone'], [/^History/, 'Nothing has been done yet'],
  [/^(Free transform|Transform$)/, 'Select a layer that is not empty or locked'], [/^(Copy|Cut|Flip)/, 'There is nothing here yet: draw or select something first'],
  [/^Ungroup layers/, 'Select a group, or a layer in one'], [/clipping mask|^Clip to layer below/, 'Needs a layer under this one to clip to'],
  [/^Align to artboard/, 'Select two or more layers, or put this one on an artboard (Shift V)'], [/^Distribute/, 'Select three or more layers (Shift + click)'],
  [/^Merge/, 'Needs another layer to merge with'], [/^Rasterize|^Export$/, 'There is nothing drawn yet'], [/^Lock transparent/, 'The layer is locked, or has no pixels of its own'],
  [/^(Deselect|Select and mask|Modify|Grow|Similar|Transform selection|Layer via|Layer mask from|Hide selected|Fill…|Stroke…|Save selection|To a layer|Fill$)/, 'Select an area first (Rectangular marquee, M)'],
  [/^Reselect/, 'No selection to bring back'], [/^Content-aware/, 'Select an area of a picture first (M)'], [/^Load selection/, 'No selection has been saved'],
  [/^Grid inside|^Snap to grid/, 'Turn on Show grid (and Snap) first'], [/^Snap/, 'Turn on Snap first (Ctrl Shift ;)'], [/^Layout grid/, 'Needs an artboard (Shift V)'], [/^Clear guides/, 'There are no guides'],
  [/^(Duplicate glyph|Centre glyph|Fit width|Clear)/, 'There is nothing drawn yet'], [/^Paste glyph/, 'Copy a glyph first'], [/^Photoshop file report/, 'Open a Photoshop file first'],
  [/^Zoom to drawing|^Reset placement/, 'There is nothing drawn yet'], [/^Copy drawing|^Clear drawing/, 'This letter has nothing drawn yet'], [/^Paste drawing/, 'Copy a letter’s drawing first'],
  [/^Move up|^Move forward/, 'It is at the top already'], [/^Move down/, 'It is at the bottom already'], [/^Ungroup/, 'Select strokes that are in a group'],
  [/^(Duplicate|Delete) node/, 'The brush needs this node'], [/^Reset to the original/, 'It is as it was made'], [/^(Rename|Duplicate brush|Delete brush|Fit graph|Find node)/, 'Pick a brush made of nodes first (B)'],
  [/^Disconnect/, 'Nothing is joined to it'],
];
// (inside a 3D scene the rows are about its objects)
const MENU_WHY_3D = [[/^Join/, 'Select two or more objects (Shift + click)'], [/^Merge/, 'Select two or more points'], [/^Paste/, 'Copy an object first (Ctrl C)'], [/^From layer/, 'There is no drawing or text layer to make one from'],
  [/^(Move|Rotate|Scale|Duplicate|Delete|Copy|Hide|Shade|Smooth|Flat|Apply|Set Origin|Convert|Add Modifier|Frame Selected|Edit Mode|Extrude|Colour|Selected onto)/, 'Select something first (click it)']];
const menuWhy = it => (it.disabled ? it.why || ((F3D && MENU_WHY_3D.find(([re]) => re.test(it.label || ''))) || MENU_WHY.find(([re]) => re.test(it.label || '')) || [])[1] || '' : '');
// the panel at level filled with items; src: how to build them again
function popFill(level, items) {
  const el = popPanel(level);
  el.replaceChildren();
  const run = (it, keep) => {
    const P = popStack[level];
    if (keep && P && P.src) { it.run(); popRefresh(); }
    else { closePop(); it.run(); }
  };
  for (const it of popFold(items)) {
    if (it === 'sep') { el.append(document.createElement('hr')); continue; }
    if (it.slider) {
      const row = document.createElement('label'), name = document.createElement('span');
      const input = document.createElement('input'), out = document.createElement('output');
      row.className = 'row';
      name.textContent = it.label;
      Object.assign(input, { type: 'range', min: it.min, max: it.max, step: it.step });
      input.value = it.get();
      out.textContent = it.fmt(it.get());
      input.setAttribute('aria-valuetext', it.fmt(it.get()));
      input.addEventListener('input', () => { it.set(+input.value); out.textContent = it.fmt(+input.value); input.setAttribute('aria-valuetext', out.textContent); });
      if (it.end) input.addEventListener('change', it.end);      // (one undo step and a save per drag)
      row.append(name, input, out);
      el.append(row);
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
      el.append(row);
      setTimeout(() => { input.focus(); input.select(); });
      continue;
    }
    if (it.icons) {                     // a row of icon buttons (the everyday actions of a right-click menu)
      const row = document.createElement('div');
      row.className = 'pop-icons';
      for (const ic of it.icons.filter(Boolean)) {
        const b = document.createElement('button'), tip = ic.kbd ? `${ic.label} (${ic.kbd})` : ic.label;
        b.innerHTML = ic.svg; b.title = tip; b.setAttribute('aria-label', tip);
        b.setAttribute('role', 'menuitem'); b.tabIndex = -1;
        b.disabled = !!ic.disabled;
        if (menuWhy(ic)) b.title = ic.label + ': ' + menuWhy(ic);
        if (ic.danger) b.classList.add('danger');
        b.onclick = () => { closePop(); ic.run(); };
        b.addEventListener('mouseenter', () => popHover(level, null));
        row.append(b);
      }
      el.append(row);
      continue;
    }
    if (it.inlineRow) {                 // several small actions on one row: Zoom  − + Fit …
      const row = document.createElement('div'), name = document.createElement('span');
      row.className = 'pop-inline';
      name.className = 'pil'; name.textContent = it.inlineRow;
      row.append(name);
      for (const m of it.members) {
        if (m === 'sep') continue;
        const b = document.createElement('button'), tip = m.kbd ? `${m.label} (${m.kbd})` : m.label;
        if (m.svg) b.innerHTML = m.svg; else b.textContent = m.short || m.label;
        b.title = m.hint ? tip + ': ' + m.hint : tip; b.setAttribute('aria-label', tip);
        b.setAttribute('role', 'checked' in m ? 'menuitemcheckbox' : 'menuitem'); b.tabIndex = -1;
        if ('checked' in m) { b.setAttribute('aria-checked', m.checked ? 'true' : 'false'); b.classList.toggle('on', !!m.checked); }
        b.disabled = !!m.disabled;
        if (menuWhy(m)) b.title = m.label + ': ' + menuWhy(m);
        if (m.danger) b.classList.add('danger');
        b.onclick = () => run(m, m.keep);
        b.addEventListener('mouseenter', () => popHover(level, null));
        popPreview(b, m);
        row.append(b);
      }
      el.append(row);
      continue;
    }
    const b = document.createElement('button'), mark = document.createElement('span'), label = document.createElement('span');
    const kind = popSubOf(it);
    mark.className = 'mi';
    if (it.svg) mark.innerHTML = it.svg; else if (it.icon) mark.innerHTML = icon(it.icon); else if (it.checked && !it.head && !it.foldOf) mark.textContent = '✓';
    mark.setAttribute('aria-hidden', 'true');
    b.setAttribute('role', 'checked' in it && !kind ? 'menuitemcheckbox' : 'menuitem');
    if ('checked' in it && !kind) b.setAttribute('aria-checked', it.checked ? 'true' : 'false');
    b.tabIndex = -1;
    label.className = 'ml';
    label.textContent = it.label;
    b.append(mark, label);
    if (it.kbd) { const k = document.createElement('kbd'); k.textContent = it.kbd; b.append(k); }
    if (it.foldOf && it.head) {         // the fold's own switch: a pill on the row
      const sw = document.createElement('span'), h = it.head;
      sw.className = 'msw' + (h.checked ? ' on' : ''); sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', h.checked ? 'true' : 'false');
      sw.title = (h.checked ? 'Turn off ' : 'Turn on ') + h.label.toLowerCase() + (h.kbd ? ` (${h.kbd})` : '');
      sw.onclick = ev => { ev.stopPropagation(); if (h.disabled) return; const P = popStack[level]; h.run(); if (P && P.src) popRefresh(); else sw.classList.toggle('on'); };
      b.append(sw);
      b.dataset.head = '1';
    }
    if (kind) { const c = document.createElement('span'); c.className = 'mchev'; c.textContent = '›'; c.setAttribute('aria-hidden', 'true'); b.append(c); b.setAttribute('aria-haspopup', 'menu'); b.classList.add('has-sub'); }
    b.disabled = !!it.disabled;
    if (it.hint) b.title = it.hint;
    if (menuWhy(it)) b.title = menuWhy(it);
    if (kind) {
      b.onclick = () => { if (!popStack[level + 1] || popStack[level + 1].row !== b) popOpenSub(level, b, it, !b.matches(':hover')); };
      b._sub = it;
    } else b.onclick = () => run(it, 'checked' in it && !it.close);
    b.addEventListener('mouseenter', () => popHover(level, kind && !it.disabled ? [b, it] : null));
    popPreview(b, it);
    el.append(b);
  }
}
// a row whose item has preview() (the layer ids it would change: Merge…, Clip): those layers are lit while it is pointed at
// or focused (menuPreview, app-cues.js)
function popPreview(b, it) {
  if (!it.preview || it.disabled || typeof menuPreview !== 'function') return;
  const on = () => menuPreview(it.preview()), off = () => menuPreview(null);
  b.addEventListener('mouseenter', on); b.addEventListener('focus', on);
  b.addEventListener('mouseleave', off); b.addEventListener('blur', off);
}
// hovering a row: its submenu opens after a moment, another row's closes. A pointer on its way to the open submenu crosses the
// rows between: while it heads there nothing changes, wherever it passes (popAiming); it stops or turns, and the row under it counts
let popTrail = [];                      // where the pointer was in the last moment: [x, y, time]
document.addEventListener('pointermove', e => {
  if (document.body.classList.contains('menu-keys') && (e.movementX || e.movementY)) {      // (the pointer has the menu again: the row the keys were on lets go)
    document.body.classList.remove('menu-keys');
    if (inPop(document.activeElement) && document.activeElement.matches('button')) document.activeElement.blur();
  }
  if (popStack.length < 2) { popTrail.length = 0; return; }
  const t = performance.now();
  popTrail.push([e.clientX, e.clientY, t]);
  while (t - popTrail[0][2] > 140) popTrail.shift();
}, true);
function popAiming(level) {
  const p = popStack[level + 1], t = performance.now(), way = popTrail.filter(q => t - q[2] < 140);
  if (!p || way.length < 2) return false;
  const r = p.el.getBoundingClientRect(), [ax, ay] = way[0], [bx, by] = way[way.length - 1];
  const edge = r.left > p.row.getBoundingClientRect().left ? r.left : r.right, run = edge - ax, dx = bx - ax;
  if (dx * run <= 0) return false;                      // (standing still, or going the other way)
  const at = ay + (by - ay) * run / dx;                 // (where this line meets the submenu's near side)
  return at > r.top - 40 && at < r.bottom + 40;
}
function popHover(level, sub) {
  clearTimeout(popHoverT);
  const open = popStack[level + 1];
  if (sub && open && open.row === sub[0]) return;
  if (!sub && !open) return;
  const go = () => {
    if (open && popAiming(level)) popHoverT = setTimeout(go, 60);
    else if (sub) popOpenSub(level, sub[0], sub[1], false);
    else popCloseFrom(level + 1);
  };
  popHoverT = setTimeout(go, sub ? 110 : 260);
}
function popOpenSub(level, row, it, focus) {
  clearTimeout(popHoverT);
  popCloseFrom(level + 1);
  const P = popStack[level], kind = popSubOf(it);
  if (kind === 'run') { popCapture = { level, row, focus, until: performance.now() + 500 }; it.run(); return; }      // (its menu comes through openPop)
  let src = null, items;
  if (kind === 'fold') {
    items = it.members;
    if (P && P.src) src = () => { const f = popFold(P.src()).find(o => o && o.foldOf === it.foldOf); return f ? f.members : []; };
  } else if (kind === 'sub') { src = typeof it.sub === 'function' ? it.sub : null; items = src ? src() : it.sub; }
  else items = it.run.items;
  popShowSub(level + 1, items, src, row, focus);
}
function popShowSub(level, items, src, row, focus) {
  popCloseFrom(level);
  const el = popPanel(level);
  popStack[level] = { el, src, row };
  popFill(level, items.filter(Boolean));
  row.classList.add('open');
  el.hidden = false;
  el.style.left = '0px';
  const r = row.getBoundingClientRect(), m = el.getBoundingClientRect();
  let x = r.right + 4;
  if (x + m.width > innerWidth - 8) x = Math.max(8, r.left - m.width - 4);      // (no room on the right: on the left)
  el.style.left = x + 'px';
  el.style.top = clamp(r.top - 7, 8, innerHeight - m.height - 8) + 'px';
  if (focus) popItems(el)[0]?.focus();
}
// the panels that can be built again show their new state (a switch turned in place)
function popRefresh() {
  popStack.forEach((p, level) => {
    if (!p.src) return;
    const f = p.el.contains(document.activeElement) ? popItems(p.el).indexOf(document.activeElement) : -1;
    const open = popStack[level + 1] && popStack[level + 1].row, openLabel = open && open.querySelector('.ml')?.textContent;
    popFill(level, p.src().filter(Boolean));
    if (openLabel) {                    // (the row whose submenu is open, found again)
      const nb = [...p.el.querySelectorAll('button.has-sub')].find(x => x.querySelector('.ml')?.textContent === openLabel);
      if (nb) { nb.classList.add('open'); popStack[level + 1].row = nb; }
    }
    if (f >= 0) popItems(p.el)[f]?.focus();
  });
}
function openPop(items, x, y, above = false, owner = null) {
  const src = typeof items === 'function' ? items : null;
  if (src) items = src();
  items = items.filter(Boolean);
  if (popCapture && performance.now() < popCapture.until && popStack[popCapture.level]) {      // (a "more" row's menu: beside it)
    const c = popCapture; popCapture = null;
    return popShowSub(c.level + 1, items, src, c.row, c.focus);
  }
  popCapture = null;
  const back = pop.contains(document.activeElement) ? popFrom : document.activeElement;      // (one menu replacing another keeps the first opener)
  popFrom = kbdMode() && back && back !== document.body ? back : null;
  popCloseFrom(0);
  popStack = [{ el: pop, src, row: null }];
  popTyped = '';
  document.body.classList.remove('menu-keys');
  popFill(0, items);
  pop.hidden = false;
  popOwner = owner;
  pop.removeAttribute('aria-label');
  if (popFrom && !items.some(it => it.input)) popItems()[0]?.focus();
  pop.style.left = '0px';               // (measured with the whole width free: at its last place, near the right edge, the rows of the Export menu were broken over two lines)
  const least = owner === 'menu' ? y : y > BAR_H ? BAR_H + 4 : 8;      // (a long one scrolls rather than lie over the menu bar; the bar's own hang from its titles, which start above its lower edge)
  pop.style.maxHeight = least > 8 ? innerHeight - least - 8 + 'px' : '';
  pop.classList.remove('tight'); pop.classList.toggle('tight', pop.scrollHeight > pop.clientHeight + 1);      // (longer than the window: its rows close up first; the Brush list ended below a laptop's screen with nothing to say so)
  const r = pop.getBoundingClientRect();
  if (above) y -= r.height + 10;
  pop.style.left = clamp(x, 8, innerWidth - r.width - 8) + 'px';
  pop.style.top = clamp(y, least, Math.max(least, innerHeight - r.height - 8)) + 'px';
}
// every row of a menu, folds and inline rows opened out (tests, and anything that looks for a row by its name)
function popFlat(items) {
  const out = [];
  for (const it of (typeof items === 'function' ? items() : items || []).filter(Boolean)) {
    if (it === 'sep') continue;
    out.push(it);
    const s = it.sub ? (typeof it.sub === 'function' ? it.sub() : it.sub) : it.run && it.run.items;
    if (s) out.push(...popFlat(s));
  }
  return out;
}
let menuName = null;                    // the menu-bar menu that is open ('file', 'edit', ...)
function closePop() {
  const had = pop.contains(document.activeElement) || popStack.some(p => p.el.contains(document.activeElement));
  clearTimeout(popHoverT);
  if (typeof menuPreview === 'function' && (CUE.row || lyList.querySelector('.pre-hit'))) menuPreview(null);
  popCloseFrom(1);
  if (popStack[0]) popStack[0].src = null;
  pop.hidden = true;
  if (menuName) { menuName = null; syncMenuBar(); }
  if (had && popFrom && popFrom.isConnected) popFrom.focus();      // (a menu used from the keyboard: back to its button)
  else if (had) document.activeElement.blur();
  popFrom = null;
}
const popItems = (el = pop) => [...el.querySelectorAll('button:not(:disabled), input')];
const inPop = t => !!t && (pop.contains(t) || popStack.some(p => p.el.contains(t)));
pop.setAttribute('role', 'menu');
// a letter: the next row that starts with it; more, typed on, the row that starts with them all
let popTyped = '', popTypedAt = 0;
function popType(list, i, ch) {
  const now = performance.now(), name = b => (b.querySelector('.ml')?.textContent || b.getAttribute('aria-label') || b.textContent).trim().toLowerCase();
  popTyped = (now - popTypedAt < 700 ? popTyped : '') + ch.toLowerCase(); popTypedAt = now;
  const same = [...popTyped].every(c => c === popTyped[0]), q = same ? popTyped[0] : popTyped, from = same ? i + 1 : Math.max(0, i);      // (the same letter again: on to the next one)
  const at = list.map((_, j) => list[(from + j) % list.length]).find(b => b.matches('button') && name(b).startsWith(q));
  if (at) at.focus();
}
function popKeys(e, el = e.currentTarget) {
  if (!/^(Control|Shift|Alt|Meta)$/.test(e.key)) document.body.classList.add('menu-keys');      // (one row is lit, the keys': not the one under the resting pointer too)
  const level = Math.max(0, popStack.findIndex(p => p.el === el));
  const list = popItems(el), i = list.indexOf(document.activeElement), k = e.key, at = document.activeElement;
  const own = () => { e.preventDefault(); e.stopPropagation(); };
  if (k === 'ArrowDown' || k === 'ArrowUp') { own(); list[k === 'ArrowDown' ? (i + 1) % list.length : i < 1 ? list.length - 1 : i - 1]?.focus(); }
  else if ((k === 'Home' || k === 'End') && !e.target.matches('input')) { own(); list[k === 'Home' ? 0 : list.length - 1]?.focus(); }
  else if ((k === 'ArrowRight' || k === 'Enter') && at && at._sub && !e.target.matches('input')) { own(); popOpenSub(level, at, at._sub, true); }      // (a submenu: open it)
  else if (k === ' ' && at && at.dataset.head && !e.target.matches('input')) { own(); at.querySelector('.msw')?.click(); }      // (a fold's switch)
  else if ((k === 'ArrowLeft' || k === 'Escape') && level > 0 && !e.target.matches('input')) { own(); const row = popStack[level].row; popCloseFrom(level); row && row.focus(); }
  else if ((k === 'ArrowLeft' || k === 'ArrowRight') && menuName && !e.target.matches('input')) {      // along the menu bar
    own();
    const names = $$('#menuBar [data-menu]').filter(b => b.offsetParent).map(b => b.dataset.menu);      // (those this mode shows)
    openMenu(names[(names.indexOf(menuName) + (k === 'ArrowRight' ? 1 : -1) + names.length) % names.length]);
  } else if (k === 'Tab' || k === 'Escape') { own(); closePop(); }
  else if (/^\S$/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.matches('input')) { if (popToolList()) closePop(); else { own(); popType(list, i, k); } }
  else if ((k === 'Enter' || k === ' ') && e.target.matches('button')) e.stopPropagation();      // (the item's own click runs it: the app must not see the key)
  else if (k.startsWith('Arrow')) e.stopPropagation();        // (a slider in the menu: the arrows change it, the glyph is not nudged)
  else if (e.target.matches('input') || /^(Control|Shift|Alt|Meta|AltGraph|CapsLock|F\d+)$/.test(k)) return;
  else own();                                                  // (Del and the rest are not for the drawing while a menu is up)
}
pop.addEventListener('keydown', popKeys);
const justClosed = owner => lastClosed.owner === owner && performance.now() - lastClosed.t < 400;

// A menu opened with the pointer has no focus, but the keys are its own while it is open, as in any program: the arrows start
// from the row under the pointer, Enter takes that row, a letter goes to the next row that starts with it. (They went to the
// drawing behind: an arrow moved the layer, a letter took a tool, Del deleted, and the menu stayed.) Esc closes it and nothing
// else. A Ctrl or Alt shortcut, and in a tool's list any letter, is what it always is, with the menu gone.
const popToolList = () => popOwner in SLOTS;
addEventListener('keydown', e => {
  if (pop.hidden) return;
  if (inPop(e.target)) { if ((e.ctrlKey || e.metaKey) && !e.target.matches('input') && !/^(Control|Shift|Alt|Meta)$/.test(e.key)) closePop(); return; }
  const k = e.key, own = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (k === 'Escape') { own(); if (popStack.length > 1) popCloseFrom(popStack.length - 1); else closePop(); return; }
  if (/^(Control|Shift|Alt|Meta|AltGraph|CapsLock|F\d+)$/.test(k) || e.target.matches?.('input, textarea, select, button, [contenteditable="true"]') && !(menuName && e.target.dataset.menu === menuName)) return;      // (a control that has focus keeps its keys; the open menu's own title gives them to the menu)
  if (e.ctrlKey || e.metaKey || e.altKey || popToolList() && !/^(Arrow|Home|End|Enter|Tab)/.test(k)) return closePop();
  own();
  const over = popStack.map(p => p.el.querySelector('button:hover:not(:disabled)')).filter(Boolean).pop() || popStack[popStack.length - 1].row;
  const el = over && popStack.find(p => p.el.contains(over))?.el || pop;
  if ((k === 'Enter' || k === ' ') && over && !over._sub) return over.click();
  if (over) over.focus();
  popKeys(e, el);
}, true);
document.addEventListener('pointerdown', e => {
  if (!pop.hidden && !inPop(e.target) && !(menuSlid() && e.target.closest && e.target.closest('#menuBar [data-menu].open'))) { lastClosed = { owner: popOwner, t: performance.now() }; closePop(); }
  if (peek && !panelEl('glyphs').contains(e.target) && !e.target.closest('#glyphChip, dialog')) setPeek(false);
}, true);
// keep keyboard focus on the canvas so Space pans instead of re-pressing the last button. Only after a click with the
// pointer (detail > 0): a control pressed from the keyboard keeps focus, or the next Tab would start from the top (a11y.js)
document.addEventListener('click', e => { if (!e.detail) return; const b = e.target.closest('button, [tabindex]'); if (b && !b.closest('dialog') && !b.matches('input, select, textarea')) b.blur(); });

// A window with OK and Cancel that is not modal (Layer Style, the Gradient Editor): Tab goes round inside it, as in any dialog
// (it walked off into the menu bar and the panels behind), and what had focus gets it back when the window closes. Its Enter
// and Esc are its own. opened(): call it once the window shows
function dialogKeys(dlg) {
  let from = null;
  dlg.tabIndex = -1;                    // (the window itself has the keys at first: Enter is OK, not the button that happens to come first)
  dlg.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
    const list = [...dlg.querySelectorAll('button, input, select, textarea, [tabindex="0"]')].filter(b => !b.disabled && b.tabIndex >= 0 && b.getClientRects().length && !b.closest('[inert]')), i = list.indexOf(document.activeElement);
    if (!list.length || (e.shiftKey ? i > 0 : i >= 0 && i < list.length - 1)) return;
    e.preventDefault(); list[e.shiftKey ? list.length - 1 : 0].focus();
  }, true);
  dlg.addEventListener('close', () => { if (from && from.isConnected && kbdMode() && !document.querySelector('dialog[open]')) from.focus(); from = null; });
  return { opened(el = document.activeElement) { from = el && el !== document.body && !dlg.contains(el) && !inPop(el) ? el : null; dlg.focus({ preventScroll: true }); } };
}

/* ----- toolbar: tap to select, hold or right-click for the rest ----- */

// Ribcage: the brushes built on the Rib sweep node, and its two styles (shown in the Brush menu while it is in hand)
function ribOf(bid) { const b = font.brushes.find(x => x.id === bid); return !!(b && b.nodes.some(n => n.type === 'ribs')); }
function ribMenuItems() {
  return [
    { label: 'Ribcage: Ribwork (3D bones; hold Tab for the spine, Shift + Tab for the ribs)', checked: ribIsLoop(ui.ribStyle), run: () => { ui.ribStyle = 'ribwork'; setTool('brush'); } },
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
  const row = t => { const [label, hint] = TOOL_INFO[t][0].split(' — '); return { icon: t, label, hint: hint && hint[0].toUpperCase() + hint.slice(1), kbd: TOOL_INFO[t][1], checked: tool === t, run: () => setTool(t) }; }, items = [];
  for (const part of SLOT_LIST[slot]) {      // (Tribal shapes is listed with the brush styles)
    const ts = part.filter(t => t !== 'shape' && modeHook('toolOk', t));
    if (ts.length && items.length) items.push('sep');
    items.push(...ts.map(row));
  }
  if (slot === 'frame') items.push('sep', { label: 'Focus artboards', checked: !!ui.boardFocus, run: toggleBoardFocus });
  if (slot === 'draw') {
    items.push('sep', { label: 'All brushes, with pictures…', kbd: 'Shift B', run: () => brushHudOpen(true) }, 'sep');      // (the names alone do not say how they draw; the card was behind a held key only)
    for (const [id, label] of NIBS) items.push({ label, checked: tool !== 'shape' && ui.nib === id, run: () => { ui.nib = id; setTool('brush'); nodeUI.refresh(); } });
    items.push({ label: 'Tribal shapes — paint; click gaps to fill', kbd: 'K', checked: tool === 'shape', run: () => setTool('shape') });
    items.push('sep');
    for (const b of font.brushes) items.push({
      label: b.name, checked: tool !== 'shape' && ui.nib === 'brush:' + b.id,
      run: () => { ui.nib = 'brush:' + b.id; setTool('brush'); nodeUI.refresh(); },
    });
    items.push({ label: 'Edit brush nodes…', kbd: 'N', run: () => togglePanel('brush', true) });
    items.push('sep', {
      slider: true, label: 'Size', min: 0.05, max: Math.max(4, Math.ceil(ui.brushW * 2)), step: 0.05,      // (no size limit: twice the size in hand)
      get: () => ui.brushW, set: v => { ui.brushW = v; nodeUI.preview(); draw(); }, fmt: fmtSize,
    }, {
      slider: true, label: 'Steady', min: 0, max: 0.9, step: 0.05,
      get: () => ui.steady, set: v => { ui.steady = v; }, fmt: v => Math.round(v * 100) + '%',
    });
    if (tool === 'shape') items.push('sep', ...shapeMenuItems());
    else if (tool === 'brush' && ui.nib.startsWith('brush:') && ribOf(ui.nib.slice(6))) items.push('sep', ...ribMenuItems());
  }
  if (toolsAt === 'bottom' && anchor === btn) openPop(items, r.left, r.top + 4, true, owner);      // (above the row of tools along the bottom)
  else openPop(items, r.right + 6, r.top, false, owner);    // (beside the column of tools)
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
  // a click takes the tool it shows; a click on the one in hand, or on the corner tick, opens the dropdown
  b.addEventListener('click', e => {
    if (held) { held = false; return; }
    const s = b.dataset.slot, t = slotShows(s), r = b.getBoundingClientRect(), tick = e.detail > 0 && e.clientX > r.right - 10 && e.clientY > r.bottom - 10;
    if (slotTools(s).length > 1 && (t === tool || tick)) { if (!justClosed(s)) { openFlyout(b); if (e.detail && pop.contains(document.activeElement)) document.activeElement.blur(); } return; }
    setTool(t);
  });
  b.addEventListener('contextmenu', e => { e.preventDefault(); cancel(); openFlyout(b); });
  b.setAttribute('aria-haspopup', 'menu');                   // (from the keyboard: the menu key, Shift F10 or Alt + Down)
});
$$('#toolbar [data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

/* ----- toolbar place: floating over the left edge of the canvas, or a row along its bottom (drag the corner grip) ----- */

// The tools float over the canvas like Blender's viewport toolbar and take no room in the layout (TOOL_W is 0 in app-dock.js).
// Two places only, kept in this browser for the whole app (not per mode): toolsAt and body.tools-bottom say which.
const TOOLS_KEY = 'typegen.toolbar.v1';
let toolsAt = 'left';
function setToolsAt(at, keep = true) {
  toolsAt = at === 'bottom' ? 'bottom' : 'left';
  document.body.classList.toggle('tools-bottom', toolsAt === 'bottom');
  $('#toolbar').setAttribute('aria-orientation', toolsAt === 'bottom' ? 'horizontal' : 'vertical');
  $('#toolGrip').title = toolsAt === 'bottom' ? 'Drag to the left edge to dock' : 'Drag to the bottom edge to dock';
  if (keep) try { localStorage.setItem(TOOLS_KEY, JSON.stringify({ at: toolsAt })); } catch (e) { /* storage off */ }
}
try { setToolsAt((JSON.parse(localStorage.getItem(TOOLS_KEY)) || {}).at, false); } catch (e) { /* storage off, or not ours */ }
// the rulers (design mode) take 18 px along the top and left of the canvas: the tools stand clear of them (body.has-rulers)
function syncToolRoom() { document.body.classList.toggle('has-rulers', designing() && !!ui.rulers); }
// A group's buttons are joined into one rounded block. Which buttons show depends on the mode, so the first and last of
// each group (data-g) are marked among the buttons that show now: g-a, g-z, and g-0 on the first of all.
function joinTools() {
  const bs = $$('#toolbar > button').filter(b => getComputedStyle(b).display !== 'none');
  bs.forEach((b, i) => {
    b.classList.toggle('g-0', i === 0);
    b.classList.toggle('g-a', i === 0 || bs[i - 1].dataset.g !== b.dataset.g);
    b.classList.toggle('g-z', i === bs.length - 1 || bs[i + 1].dataset.g !== b.dataset.g);
  });
}
joinTools();
new MutationObserver(joinTools).observe(document.body, { attributes: true, attributeFilter: ['class'] });      // (the mode is a class on the body)
// The grip: the tools follow the pointer; let go near the bottom edge of the canvas for the row, near its left edge for
// the column (both places are outlined while dragging), anywhere else and they go back where they were.
{
  const bar = $('#toolbar'), grip = $('#toolGrip'), NEAR = 64;
  let drag = null;
  const area = () => { const ins = insets(); return { l: ins.l - 12, r: innerWidth - ins.r + 12, t: TOP_H, b: innerHeight - STATUS_H }; };
  const spotAt = (x, y) => {
    const a = area(), dl = x - a.l, db = a.b - y;
    return dl >= NEAR && db >= NEAR ? null : db < dl ? 'bottom' : 'left';
  };
  const showSpots = (x, y) => {
    const at = spotAt(x, y);
    for (const k in drag.spots) drag.spots[k].classList.toggle('on', k === at);
  };
  const startDrag = e => {
    const r = bar.getBoundingClientRect(), a = area(), long = Math.max(r.width, r.height), short = Math.min(r.width, r.height);
    const off = document.body.classList.contains('has-rulers') ? 18 : 0;
    const boxes = { left: [a.l + off + 6, a.t + off + 6, short, long], bottom: [(a.l + a.r - long) / 2, a.b - 6 - short, long, short] };
    drag.spots = {};
    for (const k in boxes) {
      const el = document.createElement('div'), [x, y, w, h] = boxes[k];
      el.className = 'tool-drop';
      Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      document.body.append(el);
      drag.spots[k] = el;
    }
    drag.dx = e.clientX - r.left; drag.dy = e.clientY - r.top;
    Object.assign(bar.style, { transform: 'none', bottom: 'auto' });
    document.body.classList.add('tools-dragging');
    closePop();
  };
  const dropTools = (e, drop) => {
    if (!drag) return;
    const moved = !!drag.spots, at = moved && drop ? spotAt(e.clientX, e.clientY) : null;
    if (moved) {
      for (const k in drag.spots) drag.spots[k].remove();
      Object.assign(bar.style, { transform: '', bottom: '', left: '', top: '' });
      document.body.classList.remove('tools-dragging');
    }
    drag = null;
    if (at && at !== toolsAt) setToolsAt(at);
  };
  grip.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    try { grip.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is gone */ }
    drag = { x: e.clientX, y: e.clientY, spots: null };
  });
  grip.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.spots) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return; startDrag(e); }
    bar.style.left = (e.clientX - drag.dx) + 'px';
    bar.style.top = (e.clientY - drag.dy) + 'px';
    showSpots(e.clientX, e.clientY);
  });
  grip.addEventListener('pointerup', e => dropTools(e, true));
  grip.addEventListener('pointercancel', e => dropTools(e, false));
}

/* ----- right-click on the canvas: everything you can do to this glyph ----- */

function runAct(name) {
  glyphActions[name]();
  if (!['traceAll', 'remove', 'toPreview', 'copy'].includes(name)) { syncGlyphUI(); glyphChanged(); }
}

cv.addEventListener('contextmenu', e => {
  if (e.altKey) return;                 // Alt + right-drag is brush size
  modeHook('canvasMenu', e);            // each mode's own (app-modes.js): Lettering letterMenu, Design designMenu, Font below
});
defineMode('font', { canvasMenu: glyphMenu });
defineMode('lettering', { canvasMenu: e => letterMenu(e) });
defineMode('design', { canvasMenu: e => designMenu(e) });
function glyphMenu(e) {
  const empty = isEmpty(G()), special = isPUA(curCp) || curCp === 32;
  openPop([
    { label: 'Copy glyph', kbd: 'Ctrl C', run: () => runAct('copy') },
    { label: 'Paste glyph', kbd: 'Ctrl V', disabled: !clipboard, run: () => runAct('paste') },
    'sep',
    { label: 'Flip horizontally', disabled: empty, run: () => runAct('flipH') },
    { label: 'Flip vertically', disabled: empty, run: () => runAct('flipV') },
    { label: 'Fit width to shape', disabled: empty, run: () => runAct('fit') },
    'sep',
    { label: 'Pixel starter shape', disabled: special, run: () => runAct('trace') },
    { label: 'Pixel starter for all empty glyphs', run: () => runAct('traceAll') },
    { label: 'Add to preview text', run: () => runAct('toPreview') },
    { label: 'Rasterize into the design', disabled: empty, run: rasterToDesign },      // (app-raster.js)
    'sep',
    { label: 'Clear glyph', kbd: 'Del', disabled: empty, run: () => runAct('clear') },
    !SET_CPS.has(curCp) && { label: 'Remove this character', run: () => runAct('remove') },
  ].filter(Boolean), e.clientX, e.clientY);
}

/* ----- main menu ----- */

async function startNew(withStarter) {
  if (!await askDialog({ text: 'Start a new font? Save your project first if you want to keep the current one.', yes: 'New font', no: 'Cancel', focus: 'yes' })) return;
  smartDoneAll();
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
// The help card is a dialog: it takes focus while it is up (so a screen reader reads it and Tab cannot wander behind it)
// and hands focus back to where it was when it closes.
let helpFrom = null;
const toggleHelp = (show = $('#help').hidden) => {
  const h = $('#help');
  if (h.hidden === !show) return;
  if (show) helpFrom = document.activeElement !== document.body ? document.activeElement : null;
  h.hidden = !show;
  if (show) { $('#helpFind').value = ''; helpFilter(); h.querySelector('.help-card').scrollTop = 0; $('#helpFind').focus({ preventScroll: true }); }
  else { if (h.contains(document.activeElement)) document.activeElement.blur(); if (helpFrom && helpFrom.isConnected && kbdMode()) helpFrom.focus(); helpFrom = null; }
};
// the search at its top: a row stays when every word typed is in it (its keys and what they do)
function helpFilter() {
  const words = $('#helpFind').value.toLowerCase().split(/\s+/).filter(Boolean), cells = [...$('#help').querySelectorAll('.help-grid > div')];
  let n = 0;
  for (let i = 0; i + 1 < cells.length; i += 2) {
    const text = (cells[i].textContent + ' ' + cells[i + 1].textContent).toLowerCase().replace(/\s+/g, ' '), hit = words.every(w => text.includes(w));
    cells[i].hidden = cells[i + 1].hidden = !hit; n += hit;
  }
  for (const h of $('#help').querySelectorAll('.help-grid > h4')) { let c = h.nextElementSibling; while (c && c.tagName !== 'H4' && c.hidden) c = c.nextElementSibling; h.hidden = !c || c.tagName === 'H4'; }      // (a heading with nothing left under it)
  $('#helpNone').hidden = n > 0;
}
$('#helpFind').addEventListener('input', helpFilter);
$('#helpFind').addEventListener('click', e => e.stopPropagation());      // (a click anywhere else closes the card)
// (Esc with something typed clears it, then closes; the arrows scroll the list from the field)
$('#help').addEventListener('keydown', e => {
  if (e.key === 'Tab') e.preventDefault();
  const f = $('#helpFind'), card = $('#help').querySelector('.help-card');
  if (e.key === 'Escape' && f.value) { f.value = ''; helpFilter(); e.stopPropagation(); e.preventDefault(); return; }
  const by = { ArrowDown: 60, ArrowUp: -60, PageDown: card.clientHeight * 0.8, PageUp: -card.clientHeight * 0.8 }[e.key];
  if (by) { card.scrollTop += by; e.preventDefault(); e.stopPropagation(); }
});

/* ----- the menu bar: File Edit View Window Help; each menu is the shared pop menu under its title ----- */

// a menu row that is a key: pressed for it, so the row does exactly what the key does here
// The menu pressed while typing (a text on the canvas, a field): the press ends the typing, and Cut would take the whole layer
// for the one word selected. So where the typing was is kept, and Cut, Copy and Paste go back to it.
let menuTyped = null;                   // { l: the text layer, or el: the field, a, b: what was selected }
addEventListener('pointerdown', e => {
  if (inPop(e.target)) return;
  menuTyped = null;
  const el = document.activeElement;
  if (!e.target.closest?.('#menuBar [data-menu]') || !el || !(textEd && textEd.ta === el || el.matches('textarea, input[type="text"], input[type="search"], input:not([type])'))) return;
  menuTyped = { ...(textEd && textEd.ta === el ? { l: textEd.l } : { el }), a: el.selectionStart, b: el.selectionEnd };
}, true);
addEventListener('keydown', e => { if (e.isTrusted && !inPop(e.target)) menuTyped = null; }, true);
function menuKey(k) {
  const q = menuTyped;
  menuTyped = null;
  if (q && (q.b > q.a || k === 'v') && (q.l ? layerById(q.l.id) === q.l : q.el.isConnected)) {
    if (q.l) editText(q.l);
    setTimeout(() => {                  // (after editText has taken the focus)
      const el = q.l ? textEd && textEd.ta : q.el, no = () => toast('Press Ctrl V to paste: the browser does not let the menu read the clipboard');
      if (!el) return;
      el.focus(); el.setSelectionRange(q.a, q.b);
      if (k !== 'v') document.execCommand(k === 'x' ? 'cut' : 'copy');
      else if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(t => { if (t && document.activeElement === el) document.execCommand('insertText', false, t); }, no);
      else no();
    });
    return;
  }
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: 'Key' + k.toUpperCase(), ctrlKey: true, bubbles: true, cancelable: true }));
}
const clipHas = () => !!(menuTyped && menuTyped.b > menuTyped.a) || !in3d() && (designing() ? !!(selMedia() || msIds().length || currentGroup() || currentLayer().adjust || !isEmpty(designInk())) : !isEmpty(G()));
// Flip for the layer in hand: a box layer turned over in its place, a drawing (or the strokes selected) mirrored as strokes
function flipRows() {
  const l = currentLayer(), rows = l.locked || msIds().length ? [] : isBox(l) ? tfMenuItems(l) : isInk(l) && !isEmpty(l) ? stRows() : [];
  return ['Horizontal', 'Vertical'].map(d => { const it = rows.find(r => r !== 'sep' && r.label === `Flip ${d.toLowerCase()}ly`); return { label: `Flip ${d.toLowerCase()}ly`, inline: 'Flip', short: d, disabled: !it, why: msIds().length ? 'One layer at a time: group or merge them first' : l.locked ? `“${l.name}” is locked` : '', run: it ? it.run : () => {} }; });
}

// the Window menu's windows: in Design those a design is made with first, the font's after them
const WIN_DESIGN = ['Layers', 'Properties', 'Colours', 'Text', 'Brush nodes', 'Modifier console', '3D Render'];
function windowRows() {
  const all = windowMenuItems(), i = all.indexOf('sep');
  if (!designing() || i < 0) return all;
  const wins = all.slice(0, i), at = w => WIN_DESIGN.indexOf(w.label);
  return [...wins.filter(w => at(w) >= 0).sort((a, b) => at(a) - at(b)), 'sep', ...wins.filter(w => at(w) < 0), ...all.slice(i)];
}

function menuItems(name) {
  const items = {
    file: () => [
      { label: 'New design canvas', fold: 'New', kbd: 'Ctrl Alt N', run: newDesignCanvas },
      designing() && { label: 'Place image, GIF or video…', fold: 'Import', run: () => $('#mediaIn').click() },
      designing() && { label: 'New 3D frame', fold: 'New', run: newFrame3d },
      designing() && { label: 'New Photo Floor…', fold: 'New', hint: 'Stand 3D objects on a photo: on the selected picture, or upload one', run: () => pmNew() },
      designing() && { label: 'New wildstyle piece…', fold: 'New', run: () => newWildLayer() },
      { label: 'New blank font', fold: 'New', run: () => startNew(false) },
      { label: 'New pixel-style font', fold: 'New', run: () => startNew(true) },
      { label: 'Import a font to edit…', fold: 'Import', run: () => $('#fontIn').click() },
      ui.traceImg ? { label: 'Remove tracing image', fold: 'Tracing image', run: () => { ui.traceImg = null; ui.traceField = null; draw(); } }
        : { label: 'Trace over an image…', fold: 'Import', run: () => $('#traceIn').click() },
      ui.traceImg && { label: 'Magnetic tracing (strokes snap to the image)', fold: 'Tracing image', checked: ui.magnet, run: () => { ui.magnet = !ui.magnet; } },
      ui.traceImg && ui.magnet && { label: '   …also take thickness and tips from it', fold: 'Tracing image', checked: ui.magnetWidth, run: () => { ui.magnetWidth = !ui.magnetWidth; } },
      'sep',
      { label: 'Open project…', kbd: 'Ctrl O', run: () => $('#fileIn').click() },
      { label: 'Open Photoshop file…', fold: 'Import', run: psdPick },
      { label: 'Save project', kbd: 'Ctrl S', run: saveProject },
      ...essentialsMenu('fileSave'),      // save as, snapshots (app-essentials.js)
      'sep',
      ...modeHook('fileExports'),      // the mode's own exports (app-modes.js)
      ...essentialsMenu('fileExport'),
    ],
    edit: () => [
      { label: 'Undo', kbd: 'Ctrl Z', disabled: !hist.length, run: undo },
      { label: 'Redo', kbd: 'Ctrl Shift Z', disabled: !fut.length, run: redo },
      ...essentialsMenu('edit').slice(0, 1),      // history (app-essentials.js)
      'sep',
      // (the same as their keys: pixels, strokes, layers or the drawing, whichever the key would take)
      { label: 'Cut', inline: 'Clipboard', kbd: 'Ctrl X', disabled: !clipHas(), run: () => menuKey('x') },
      { label: 'Copy', inline: 'Clipboard', kbd: 'Ctrl C', disabled: !clipHas(), run: () => menuKey('c') },
      { label: 'Paste', inline: 'Clipboard', kbd: 'Ctrl V', disabled: inFont() && !clipboard && !menuTyped, why: 'Copy a glyph first', run: () => menuKey('v') },
      ...(designing() ? flipRows() : inFont() ? [{ label: 'Flip horizontally', inline: 'Flip', short: 'Horizontal', disabled: isEmpty(G()), run: () => runAct('flipH') }, { label: 'Flip vertically', inline: 'Flip', short: 'Vertical', disabled: isEmpty(G()), run: () => runAct('flipV') }] : []),
      designing() && { label: tfActive(selMedia()) ? `Transform: ${tfModeName(tfModeOf(selMedia()))} › next` : 'Free transform', kbd: 'Ctrl T', disabled: selMedia() ? selMedia().locked : isEmpty(designInk()) && msIds().length < 2, run: () => (msIds().length > 1 || currentGroup() ? mtStart() : selMedia() ? stepTfMode(1) : stStart()) },
      designing() && tfActive(selMedia()) && { label: 'Apply transform', kbd: 'Enter', run: () => tfEnd(false) },
      designing() && tfActive(selMedia()) && { label: 'Cancel transform', kbd: 'Esc', run: () => tfEnd(true) },
      'sep',
      ...essentialsMenu('edit').slice(1),      // Scale design, glyph tools, Colour Settings (app-essentials.js, app-color.js)
      { label: 'Preferences…', kbd: 'Ctrl K', run: () => openPrefs() },
    ],
    select: () => selectMenuItems(),     // pixel selections (app-select.js)
    layer: () => layerMenuItems(),       // groups, masks, adjustment layers, merge, arrange, align (app-groups.js)
    view: () => [
      { label: 'Show grid', fold: 'Grid', head: true, checked: ui.showGrid, run: () => { ui.showGrid = !ui.showGrid; syncDesignBar(); draw(); } },
      !designing() && { label: 'Show effects while editing', checked: ui.fxEdit !== false, run: () => { ui.fxEdit = ui.fxEdit === false; draw(); } },      // (the typeface's Layer Style in the glyph editor)
      designing() ? { label: 'Show rulers', kbd: 'Shift R', checked: !!ui.rulers, run: () => { setDesignUI({ rulers: !ui.rulers }); renderLayers(); } }
        : { label: 'Show reference letter', checked: ui.showRef, run: () => { ui.showRef = !ui.showRef; draw(); } },
      designing() && { label: 'Dynamic text bar', fold: 'Overlays', checked: ui.textBar !== false, run: () => { setDesignUI({ textBar: ui.textBar === false }); draw(); renderLayers(); } },
      designing() && { label: 'Action highlights', fold: 'Overlays', checked: CUE.on, run: cuesToggle },      // (app-cues.js)
      designing() && { label: 'Focus artboards', fold: 'Overlays', checked: !!ui.boardFocus, run: toggleBoardFocus },
      designing() && { label: 'Grid inside artboards', fold: 'Grid', checked: !!ui.frameGrid, disabled: !ui.showGrid, run: () => setDesignUI({ frameGrid: !ui.frameGrid }) },
      ...(designing() ? ['sep', ...guideMenuItems()] : []),      // guides, snapping, layout grids (app-guides.js)
      'sep',
      { label: 'Zoom out', inline: 'Zoom', short: '−', keep: true, kbd: '−', run: () => zoomStep(-1, viewMidPx()) },
      { label: 'Zoom in', inline: 'Zoom', short: '+', keep: true, kbd: '+', run: () => zoomStep(1, viewMidPx()) },
      { label: 'Zoom to fit', inline: 'Zoom', short: 'Fit', kbd: 'Shift 1', run: () => { fitView(); draw(); } },
      { label: zoomInkName(), inline: 'Zoom', short: zoomSelBox() ? 'Selection' : 'Drawing', kbd: 'Shift 2', run: zoomToInk },
      { label: 'Zoom to 100%', inline: 'Zoom', short: '100%', kbd: 'Shift 0', run: () => zoomToPct(100) },
      'sep',
      { label: 'Hide interface', inline: 'Screen', short: 'Hide interface', kbd: '\\', run: toggleZen },
      ...essentialsMenu('view'),
    ],
    window: () => [
      ...windowRows(),
      'sep',
      { label: 'Maximize the window in use', kbd: 'Shift \\', checked: !!document.querySelector('.panel.maxed'), run: () => cmdMaximize() },
      { label: 'Seed library…', run: () => window.SeedLib && SeedLib.open() },
    ],
    help: () => [
      { label: 'Search commands…', kbd: 'Ctrl P', run: () => cmdOpen() },
      { label: 'Shortcuts and gestures', kbd: '?', run: () => toggleHelp(true) },
      ...essentialsMenu('help'),
      'sep',
      { label: 'Typegen ' + ($('#buildTag').textContent || '').trim(), disabled: true, run: () => {} },
    ],
  }[name];
  return items ? modeHook('menus', name, items().filter(Boolean)) : [];      // (as the mode shows it: 3D keeps only what means something there)
}
function syncMenuBar() { $$('#menuBar [data-menu]').forEach(b => { const open = b.dataset.menu === menuName; b.classList.toggle('open', open); b.setAttribute('aria-expanded', open ? 'true' : 'false'); }); }
function openMenu(name) {
  const btn = $('#menuBar [data-menu="' + name + '"]');
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  if (pop.contains(document.activeElement)) popFrom = btn;      // (moved along the bar with the arrows: Esc goes back to this title)
  openPop(() => menuItems(name), r.left, r.bottom + 2, false, 'menu');
  menuName = name;
  pop.setAttribute('aria-label', btn.getAttribute('aria-label') || name);
  syncMenuBar();
}
function closeMenu() { if (menuName) closePop(); }
$$('#menuBar [data-menu]').forEach(b => {
  const name = b.dataset.menu;
  b.onclick = () => { if (justClosed('menu') || (menuName === name && menuSlid())) return; if (menuName === name) closeMenu(); else openMenu(name); };
  b.addEventListener('mouseenter', () => { if (menuName && menuName !== name) { openMenu(name); menuSlidAt = performance.now(); } });      // like Photoshop: slide along the bar
  b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false');
  b.addEventListener('keydown', e => { if (e.key === 'ArrowDown' && !e.altKey && menuName !== name) { e.preventDefault(); e.stopPropagation(); openMenu(name); } });
});

$('#zoomBtn').onclick = e => { if (!justClosed('zoom')) zoomMenu(e.currentTarget); };
$('#exportBtn').onclick = e => { const b = modeHook('exportButton'); if (b.run) b.run(); else if (!justClosed('export')) exportMenu(e.currentTarget); };      // (the mode's Export button: a run, or its menu)
$('#help').onclick = () => toggleHelp(false);
function syncUndo() { $('#dUndo').disabled = !hist.length; $('#dRedo').disabled = !fut.length; }      // (the menu reads the history when it opens)
// design mode's buttons on the bottom bar
$('#dUndo').onclick = undo;
$('#dRedo').onclick = redo;
$('#dGrid').onclick = () => { ui.showGrid = !ui.showGrid; syncDesignBar(); draw(); };
$('#dFocus').onclick = () => toggleBoardFocus();
$('#dZoomOut').onclick = () => zoomStep(-1, viewMidPx());
$('#dZoomIn').onclick = () => zoomStep(1, viewMidPx());
$('#dZoom').onclick = e => { if (!justClosed('zoom')) zoomMenu(e.currentTarget, true); };
$('#dFit').onclick = zoomToInk;
$('#dLayers').onclick = () => togglePanel('layers');
function syncDesignBar() {
  $('#dGrid').classList.toggle('on', !!ui.showGrid);
  $('#dFocus').classList.toggle('on', !!ui.boardFocus);
  syncTools();
}

/* ----- panels: the window system (floating, dock columns, tabs, layouts) is app-dock.js ----- */

$$('.p-close').forEach(b => { b.onclick = () => togglePanel(b.closest('.panel').id.slice(2), false); });
$('#styleBtn').onclick = () => togglePanel('style');
$('#previewBtn').onclick = () => togglePanel('preview');
$('#glyphChip').onclick = () => { if (layout.glyphs.open) togglePanel('glyphs', false); else setPeek(!peek); };
$('#pinBtn').onclick = () => togglePanel('glyphs');
$('#procBtn').onclick = () => openFx({ kind: 'brush' });      // (the Brush group of the Layer Style window, app-fx.js)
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
  $('#fontName').value = font.name; nameTip();
  $$('#shapeSeg button').forEach(b => b.classList.toggle('on', b.dataset.shape === s.shape));
  $$('input[data-style]').forEach(el => {
    const k = el.dataset.style;
    if (el.type === 'checkbox') el.checked = !!s[k];
    else { el.value = s[k]; el.nextElementSibling.textContent = STYLE_FMT[k](+s[k]); }
    const row = el.closest('.row');                 // only show the controls this shape uses
    if (k === 'cellScale') row.hidden = s.shape === 'block';
    if (k === 'roundInner') row.hidden = s.shape !== 'block';
    if (k === 'radius') row.hidden = s.shape === 'circle' || s.shape === 'diamond';
  });
}

// (the field is narrow: its tooltip has the whole name)
function nameTip() { $('#fontName').title = (font.name.trim() ? font.name.trim() + ': ' : '') + 'the name of the project and of its font. Click to change it'; }
$('#fontName').addEventListener('input', e => { font.name = e.target.value; nameTip(); scheduleSave(); });
$('#fontName').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

$('#shapeSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-shape]');
  if (!b) return;
  if (font.style.shape !== b.dataset.shape) {      // (the one it has already: no step)
    checkpoint();
    font.style.shape = b.dataset.shape;
    syncInputs(); styleChanged();
  }
  // (it is how the squares of the grid are drawn: with none drawn a press seemed to do nothing)
  if (!Object.values(font.glyphs).some(g => g.cells && g.cells.size)) toast(`“${b.dataset.label}” shows on letters drawn in squares, with the ${TOOL_INFO.pencil[0].split(' — ')[0]} tool. Pen and brush letters keep their own shape`, 5000);
});

let styleDirty = false;
$$('input[data-style]').forEach(el => {
  el.addEventListener('input', () => {
    if (!styleDirty) { checkpoint(); styleDirty = true; }      // one undo step per slider drag
    const k = el.dataset.style;
    font.style[k] = el.type === 'checkbox' ? el.checked : +el.value;
    syncInputs(); styleChanged();
  });
  el.addEventListener('change', () => { if (styleDirty && stepSame()) stepBack(); styleDirty = false; });      // (back where it was: no step)
});

$('#pvText').addEventListener('input', drawPreview);
$('#pvText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); });      // (done typing, as in every other field: the keys are the tools' again)
$('#pvSize').addEventListener('input', drawPreview);

/* ----- project files ----- */

// Opens a .typegen.json (throws if it is not one). Its embedded engines / helpers / data are checked against their ids and
// kept (Locks.importEmbedded) before afterLoad locks any key the file has no lock for. Resolves once IndexedDB has them.
function openProject(text, opt) {
  const next = deserialize(text);
  const stored = Locks.importEmbedded(JSON.parse(text), opt);
  smartDoneAll();                       // (a smart object's contents open: kept, and left; app-smart.js)
  checkpoint();
  stepQueue = [];                      // (an undo that waits was the other project's: stepLate)
  projectOpens++;                      // (a save in hand of the one that was open stops: projectFileNow)
  if (typeof m3dOn === 'function' && m3dOn()) f3dLeave();      // (the 3D mode's view: it opens again on the new project's scene and camera)
  font = next;
  processor.reset();
  curCp = 65;
  afterLoad();
  mediaForget();                       // (decoded pictures the new project does not use let go: app-media.js)
  if (next._media) { const m = next._media; delete next._media; const done = mediaImport(m, opt && opt.zip).finally(() => { if (mediaComing === done) mediaComing = null; }); mediaComing = done; }     // pictures and videos the file carries (a save waits for them)
  return stored;
}
// A project can carry its own brush code. Code this browser does not know (not in IndexedDB, not in engines/) is only used if
// the user trusts the file; declined, those keys draw with the current code and show the padlock warning.
async function openProjectChecked(text, zip) {
  let skip = [], o = null;
  try { o = JSON.parse(text); } catch (err) { /* not a project: openProject says so */ }
  if (o && o.engines && typeof o.engines === 'object') {
    // fail closed: if the check itself fails, none of the embedded code is trusted (those keys draw live, with the warning)
    try {
      const unknown = await Locks.unknownEmbedded(o);
      if (unknown.length && !await askDialog({ text: 'This project includes its own brush code. Only use it if you trust the file.', yes: 'Use it', no: 'Draw with current code', focus: 'no', primary: 'no' })) skip = unknown;
    } catch (err) { console.warn('locks: could not check the brush code in this project, none of it is used', err); skip = Object.keys(o.engines); }
  }
  return openProject(text, { skip, zip });
}
$('#fileIn').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (isPsdFile(file)) return psdImport(file);      // (app-psd.js)
  try {
    await openProjectFile(file);
    toast('Opened ' + file.name);
  } catch (err) {
    toast(projectSays(err, file), 6000);
  }
});

/* ----- a picture behind the glyph to trace over (kept for this session only, never saved or exported) ----- */

$('#traceIn').addEventListener('change', async e => {
  let file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try { file = await TGIos.prepare(file); } catch (err) { return toast('Could not read that image: ' + (err && err.message || err)); }      // (HEIC, DNG, TIFF: ios-media.js)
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

// A font fills by direction: outlines that overlap stay ink, only one running the other way is a hole. Typegen reads holes from
// nesting, which made holes where the parts of a letter overlap (variable fonts, brush letters). Where the two differ, a letter's
// outlines keep their directions (`dir`), outer ones clockwise as Typegen's own.
function fontDirections(paths) {
  const polys = paths.map(p => flattenPath(p.nodes)), areas = polys.map(polyArea);
  const flip = areas.reduce((a, b) => a + b, 0) < 0;
  const same = paths.every((p, i) => { let depth = 0; polys.forEach((q, j) => { if (j !== i && inPoly(q, ...polys[i][0])) depth++; }); return (areas[i] > 0) !== flip === (depth % 2 === 0); });
  if (!same) for (const p of paths) { p.dir = true; if (flip) p.nodes = reversedNodes(p.nodes); }
  return paths;
}
const IMPORT_MORE = 200;                // characters past the usual set a font brings along; a font with more keeps them to itself

function importFont(buffer, fileName) {
  const src = opentype.parse(buffer), m = font.metrics;
  let capUnits = src.tables.os2 && src.tables.os2.sCapHeight;
  if (!capUnits) capUnits = src.charToGlyph('H').getBoundingBox().y2 || src.unitsPerEm * 0.7;
  const k = m.cap / capUnits;            // scale so the imported capitals sit on the cap-height guide
  const own = new Set([...SET_CPS, ...customCps()]), more = Object.keys(src.tables.cmap?.glyphIndexMap || {}).map(Number).filter(cp => cp > 32 && !own.has(cp) && !/^\s$/.test(String.fromCodePoint(cp)));
  const many = more.length > IMPORT_MORE, made = {};
  let count = 0;
  for (const cp of many ? own : [...own, ...more]) {
    const gl = src.charToGlyph(String.fromCodePoint(cp));
    if (!gl || !gl.index) continue;
    const g = newGlyph(cp);
    g.paths = fontDirections(commandsToPaths(gl.path.commands, k));
    if (cp !== 32 && !g.paths.length) continue;
    g.adv = clamp(Math.round(gl.advanceWidth * k * 100) / 100, 0.5, 60);
    if (font.glyphs[cp]?.label) g.label = font.glyphs[cp].label;
    made[cp] = g;
    count++;
  }
  if (!count) throw new Error('no glyphs');
  checkpoint();
  Object.assign(font.glyphs, made);
  if (!inFont()) setMode('font');      // (its letters are there: from Design nothing seemed to happen)
  const xh = src.tables.os2 && src.tables.os2.sxHeight;
  if (xh) m.xh = clamp(Math.round(xh * k), 1, m.cap);
  m.ascent = clamp(Math.ceil(src.ascender * k), m.cap, 24);
  m.descent = clamp(Math.ceil(-src.descender * k), 1, 12);
  if (/^Untitled/.test(font.name)) font.name = (src.names.fontFamily?.en || fileName.replace(/\.[^.]+$/, '')).slice(0, 50) + ' Custom';
  setTool('node');
  afterLoad();
  toast(`Imported ${count} glyphs as editable outlines` + (many ? ` · ${more.length} more characters in the file were left out (add the ones you want with + in Glyphs first)` : ''), many ? 8000 : undefined);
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
$('#addLabel').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); dlg.close('symbol'); } });      // (Enter pressed the form's first button: Add character, with no character)
dlg.addEventListener('close', () => {
  let cp = null, label;
  if (dlg.returnValue === 'char') {
    const v = $('#addChar').value.trim().normalize('NFC');      // (é typed as e + accent is one character)
    const hex = /^U\+?([0-9a-f]{2,6})$/i.exec(v);
    cp = hex ? parseInt(hex[1], 16) : v ? v.codePointAt(0) : null;
    if (cp === null) return;
    if (cp < 32 || cp > 0x10ffff) return toast('That is not a character that can be drawn');
  } else if (dlg.returnValue === 'symbol') {
    cp = 0xe000;
    while (font.glyphs[cp]) cp++;
    label = $('#addLabel').value.trim().slice(0, 24) || 'symbol ' + (cp - 0xe000 + 1);
  } else return;
  if (!font.glyphs[cp]) {
    checkpoint();
    font.glyphs[cp] = newGlyph(cp);
    if (label) font.glyphs[cp].label = label;
    // an accented letter starts as the letter it is made of, when that one is drawn: only the accent is left to draw
    const base = label ? 0 : String.fromCodePoint(cp).normalize('NFD').codePointAt(0), from = base !== cp && font.glyphs[base];
    if (from && !isEmpty(from)) {
      font.glyphs[cp] = { ...font.glyphs[cp], adv: from.adv, cells: new Set(from.cells), strokes: JSON.parse(JSON.stringify(from.strokes)), paths: JSON.parse(JSON.stringify(from.paths)) };
      toast(`“${String.fromCodePoint(cp)}” starts as your “${String.fromCodePoint(base)}”: draw its accent (Del for an empty one)`);
    }
    buildGlyphPanel();
    if (from) fontChanged(); else scheduleSave();
  }
  setPeek(false);
  selectGlyph(cp);
  if (isPUA(cp)) setTool('brush');
});

/* ----- keyboard ----- */

// ----- brush size and blade / thread, from the keyboard -----
const threadW = () => Math.max(0.025, Math.round(ui.brushW * 0.12 * 1000) / 1000);
function nudgeSize(dir) {
  const w = ui.brushW, step = w < 0.3 ? 0.02 : w < 1 ? 0.05 : w < 4 ? 0.1 : Math.round(w * 0.5) / 10;      // (big sizes: 5 % a press)
  ui.brushW = sizeRound(w < 0.06 ? w * (dir > 0 ? 1.15 : 1 / 1.15) : Math.max(w / 1.15, w + dir * step));      // (no limit either way: below 0.06 by 15 % a press)
  toast('Size ' + fmtSize(ui.brushW));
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
  if (modeHook('ownsPlainKeys') && !mod && e.key !== 'F11') { if (k === 'escape') { closePop(); toggleHelp(false); } return; }      // (a mode whose own view owns plain keys, the 3D mode: font / design shortcuts never run there)
  if (mod && k === 'k') { e.preventDefault(); return openPrefs(); }
  if (k === 'escape') { const popOpen = !pop.hidden; closePop(); setPeek(false); toggleHelp(false); finishPen(); if (designing() && !popOpen && !textEd && !e.target.matches?.('input, select, textarea') && !document.querySelector('dialog[open]')) tfEnd(true); return; }      // (Esc: a transform is cancelled, app-transform.js)
  // (a slider, a list or a switch just used keeps the focus: arrows are its own, but Ctrl Z and the like are still the app's)
  const noText = mod && e.target.matches?.('select, input:is([type=range], [type=checkbox], [type=color])');
  if ((e.target.matches?.('input, select, textarea') && !noText) || document.querySelector('dialog[open]')) return;      // (a window or question box is up: it owns the keys)
  if (kbdNav(e)) return;                // a control has focus: Tab, arrows, Enter and Space are its own (a11y.js)
  if (modeHook('keys', e, k)) return;      // the mode's own keys first (Lettering: letteringKey)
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
  if (mod && e.code === 'Semicolon' && guideKey(e)) return;      // Ctrl ; guides, Ctrl Alt ; lock them, Ctrl Shift ; snap (app-guides.js)
  if (mod && k === 'c') { e.preventDefault(); return copyAny(); }
  if (mod && k === 'x' && !e.shiftKey && !e.altKey) {      // cut: what is selected goes to the clipboard and away (pixels and strokes: app-select.js, app-strokes.js)
    if (!clipHas()) return;
    e.preventDefault();
    const shut = designing() && selLayers().find(l => l.locked);
    if (shut) return toast(`“${shut.name}” is locked: unlock it first`);
    copyAny();
    return designing() && (selMedia() || msIds().length || currentGroup() || currentLayer().adjust) ? deleteLayer(currentLayer().id) : runAct('clear');
  }
  if (mod && k === 't' && designing() && !e.altKey && stepTfMode(e.shiftKey ? -1 : 1)) { e.preventDefault(); return; }      // Ctrl T: Free transform, then the next mode (app-transform.js)
  if (mod && k === 'v') return pasteKey();      // (not prevented: the paste event that follows carries the clipboard, app-media.js)
  if (mod && (k === '=' || k === '+' || k === '-' || k === '_' || k === '0')) {      // Ctrl + / - / 0: the canvas zooms, not the page
    e.preventDefault();
    return k === '0' ? zoomToPct(100) : zoomStep(k === '-' || k === '_' ? -1 : 1);
  }
  if (k === 'z' && !mod && !e.altKey) { if (!zoomKey) { zoomKey = true; if (!drag) cv.style.cursor = 'zoom-in'; } return; }
  if (mod || e.altKey) return;
  if (k === 'enter' && designing() && tfEnd(false)) return;      // Enter: the transform is applied (app-transform.js)
  if (k === 'enter') return finishPen();
  if (e.code === 'Space') { e.preventDefault(); spaceDown = true; cv.style.cursor = 'grab'; return; }
  if (k === 'b' && (ui.latch || ui.kind)) { ui.latch = ''; ui.kind = ''; draw(); }      // B: back to the plain blade
  if (designing() && (k === 'y' || k === 'f7')) { e.preventDefault(); return togglePanel('layers'); }
  if (designing() && k === 'r' && e.shiftKey) { setDesignUI({ rulers: !ui.rulers }); return renderLayers(); }      // (before R picks a tool)
  if (k === 'v' && e.shiftKey) return setTool('board');      // Artboard: Shift V (Photoshop's place, with Move)
  // F: Layer Style (app-fx.js). Shift F: the styles of the selected layer. A tap of F opens the styles of the thing under
  // the pointer; with the Cyber sigil brush in hand F is also the held Body stroke (HOLD_KEYS), so a tap is told from a hold on key-up
  // (with another brush the tap said Body needs a node brush over the window it opened).
  if (k === 'f' && e.shiftKey) { const t = fxTargetAt(cmdAt[0], cmdAt[1], true); if (t) openFx(t); return; }
  if (k === 'f' && (tool !== 'brush' || !flowBrush())) { if (!e.repeat) fxTapAt = performance.now(); return; }
  if (k === 'c' && designing()) return setTool('crop');      // (design mode: C crops a picture, as in Photoshop; the font's grid pencil elsewhere)
  if (k === 'g' && designing()) return setTool('bucket');      // (design mode: G is the Paint bucket, as in Photoshop; the font's grid fill elsewhere)
  if (k === 's' && designing() && !e.shiftKey) return setTool('stamp');      // (design mode: S and J as in Photoshop; elsewhere the typeface style, the Shape brush)
  if (k === 'j' && designing()) return setTool(tool === 'spot' ? 'heal' : 'spot');
  if (k === 'u' && designing()) return setTool('shapes');      // (design mode: U makes shape layers, as in Photoshop; elsewhere the Shape brush)
  if (TOOL_KEYS[k]) return setTool(TOOL_KEYS[k]);
  if (k === 's') return togglePanel('style');
  if (designing() && k === 't' && !e.shiftKey) return setTool('text');
  if (designing() && k === 'i' && !mod && !e.shiftKey && !e.altKey) return colourPick();      // (Photoshop's eyedropper: app-colours.js)
  if (k === 't') return togglePanel('preview');
  if (k === 'n' && e.shiftKey) return openFx({ kind: 'brush' });
  if (k === 'n') return togglePanel('brush');
  if (k === '\\') return toggleZen();
  if (k === '?') { e.preventDefault(); return toggleHelp(); }      // (its search field has the focus at once: the ? itself is not typed there)
  if (k === '[' || k === ']') {         // like Photoshop: brush size while a brush is in hand; otherwise previous / next glyph
    const dir = k === ']' ? 1 : -1;
    return ['brush', 'line', 'width', 'shape'].includes(tool) ? nudgeSize(dir) : stepGlyph(dir);
  }
  if (k === '{' || k === '}') return resizeHovered(k === '}' ? 1 : -1);     // Shift + [ ]: the stroke under the pointer
  if (k === ',' || k === '.') return stepGlyph(k === '.' ? 1 : -1);
  if (inFont() && (k === '>' || (k === '.' && e.shiftKey))) return nextEmptyGlyph();
  if (HOLD_KEYS[k] && !e.shiftKey) {
    if (designing() && tool !== 'brush' && !flowBrush()) return;      // (D, X, Q… with another tool in hand and a brush without these strokes: nothing to hold, so the tool stays)
    if (!e.repeat) { kindKey = { k, t: performance.now(), drew: false }; if (tool !== 'brush') setTool('brush'); }
    return holdKind(HOLD_KEYS[k]);
  }
  if (SIZE_KEYS[k] && !e.shiftKey && ['brush', 'line', 'width', 'shape'].includes(tool)) { ui.brushW = SIZE_KEYS[k]; toast('Size ' + fmtSize(ui.brushW)); nodeUI.preview(); return draw(); }
  if (k === '!' || (e.shiftKey && e.code === 'Digit1')) { fitView(); return draw(); }
  if (e.shiftKey && e.code === 'Digit2') return zoomToInk();
  if (e.shiftKey && e.code === 'Digit0') return zoomToPct(100);
  if (k === '+' || k === '=') return zoomStep(1);
  if (k === '-' || k === '_') return zoomStep(-1);
  if (k === 'delete' || k === 'backspace') {
    if (tool === 'node' || tool === 'pen') { deleteSelection(); return; }   // never wipe the glyph mid-edit
    if (designing() && selMedia()) return deleteLayer(designSel);         // the selected picture, not the drawing
    if (designing() && selBoard()) return deleteBoard(boardSel);          // the selected artboard
    if (designing()) return deleteLayer(designInk().id);                  // the selected drawing layer itself (Clear is in the canvas menu)
    return runAct('clear');
  }
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  if (arrows[k]) {
    e.preventDefault();
    if (designing() && nudgeMedia(...arrows[k], e.shiftKey)) return;
    if (designing() && nudgeBoard(...arrows[k], e.shiftKey)) return;
    if (isEmpty(G()) || (designing() && designInk().locked)) return;
    finishPen();
    sel = null;
    nudgeStep1((designing() ? designInk().id : curCp) + ':ink');
    const by = designing() ? nudgeStep(e.shiftKey, [G()]) : 1;
    shiftGlyph(G(), ...arrows[k].map(v => v * by));
    glyphChanged();
  }
});

let fxTapAt = 0;                        // F went down with no Cyber sigil brush in hand: on key-up it opens Layer Style
document.addEventListener('keyup', e => {
  const kk = e.key.toLowerCase();
  if (kk === 'f' && fxTapAt) { fxTapAt = 0; const t = fxTargetAt(cmdAt[0], cmdAt[1]); if (t) openFx(t); return; }
  if (HOLD_KEYS[kk] && kindKey && kindKey.k === kk) {
    // let go quickly without drawing = a tap: keep this kind on (or turn it off if it was on). Otherwise it was a hold.
    const tapped = !kindKey.drew && performance.now() - kindKey.t < 350;
    if (tapped && kk === 'f') { kindKey = null; ui.kind = ui.latch || ''; draw(); const t = fxTargetAt(cmdAt[0], cmdAt[1]); if (t) openFx(t); return; }      // (a tap of F: Layer Style)
    if (tapped) ui.latch = ui.latch === HOLD_KEYS[kk] ? '' : HOLD_KEYS[kk];
    kindKey = null;
    ui.kind = ui.latch || '';
    draw();
  } else if (HOLD_KEYS[kk] === ui.kind && !kindKey) holdKind('');
  if (e.code === 'Space' && spaceDown) { spaceDown = false; setTool(tool); }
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
  if (!window.typegen) { firstLayout = false; return; }      // (the page laid out while its scripts still come in: app-boot.js does this at the end)
  resizeCanvas();
  // the window often reports a small size first and its real size a moment later: keep the glyph fitted until the
  // user pans or zooms themselves
  if (firstLayout || !view.user) { firstLayout = false; fitView(); }
  draw();
}).observe($('#canvasWrap'));
new ResizeObserver(drawPreview).observe($('.pv-scroll'));
// (the windows follow the window size from app-dock.js, which registers its own resize handler)
window.addEventListener('resize', () => { barState = ''; syncBar(); });      // the option strip folds to fit the window
