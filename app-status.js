/* Typegen app: indicators that say where you are in the work. The status bar (Photoshop's, at the foot of the canvas):
   mode, tool, what is selected, layer count, the pointer position, zoom and undo steps. Count badges on window headers
   and tabs (layers, glyphs drawn, swatches, Processor items, brush nodes). The shortcut key on every tool.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- indicators ---------------- */
// the number a window shows beside its name ('' for none)
function panelBadge(id) {
  try {
    switch (id) {
      case 'layers': return designing() ? String(font.design.layers.length) : '';
      case 'glyphs': { let n = 0; for (const cp of tiles.keys()) if (font.glyphs[cp] && !isEmpty(font.glyphs[cp])) n++; return n + '/' + tiles.size; }
      case 'colours': return designing() ? String(swatchesOf().length) : '';
      case 'props': { if (!designing()) return ''; const l = currentLayer(), n = PROC_ITEMS.filter(it => (!it.only || it.only(l)) && it.has(l)).length; return n ? String(n) : ''; }
      case 'brush': { const b = font.brushes.find(x => x.id === brushId()); return b ? String(b.nodes.length) : ''; }
      case 'processor': { const id2 = brushId(), n = id2 ? BR.processorOf(id2).length : 0; return n ? String(n) : ''; }
      default: return '';
    }
  } catch (e) { return ''; }
}
const BADGE_TIPS = { layers: 'layers', glyphs: 'glyphs drawn of all', colours: 'swatches', props: 'Processor items on this layer', brush: 'nodes in the brush in hand', processor: 'temporary nodes on the brush' };
function syncBadges() {
  for (const id of PANEL_IDS) {
    const el = panelEl(id);
    if (el.hidden) continue;
    const n = panelBadge(id), head = el.querySelector(':scope > .panel-head'), title = head && head.querySelector('.p-title');
    if (!title) continue;
    let b = head.querySelector(':scope > .p-count');
    if (!n) { if (b) b.remove(); continue; }
    if (!b) { b = document.createElement('span'); b.className = 'p-count'; title.after(b); }
    if (b.textContent !== n) b.textContent = n;
    b.title = n + ' ' + (BADGE_TIPS[id] || '');
    for (const t of head.querySelectorAll('.p-tab')) {      // counts on tabs too
      const tn = panelBadge(t.dataset.tabId);
      let i = t.querySelector('.p-tab-n');
      if (!tn) { if (i) i.remove(); continue; }
      if (!i) { i = document.createElement('span'); i.className = 'p-tab-n'; t.append(i); }
      if (i.textContent !== tn) i.textContent = tn;
    }
  }
}

/* ----- the status bar ----- */
// What is selected, counts, the pointer, undo steps. Not the mode, the tool or the zoom: the menu bar and the options bar show those.
const statusEl = document.createElement('div');
statusEl.id = 'statusBar'; statusEl.className = 'ui'; statusEl.setAttribute('role', 'group'); statusEl.setAttribute('aria-label', 'Status');
statusEl.innerHTML = '<span class="sb-sel"></span><span class="sb-count sb-wide"></span><span class="sb-spacer"></span><span class="sb-pos sb-wide"></span><span class="sb-hist sb-wide"></span>';
document.body.append(statusEl);
const sbPart = c => statusEl.querySelector('.sb-' + c);
const setPart = (c, text, title) => { const e = sbPart(c); if (e.textContent !== text) e.textContent = text; e.title = title || ''; e.hidden = !text; };
let statusAt = 0, statusTimer = 0;
// at most ten times a second, and once more when things settle
function statusSoon() {
  const now = performance.now();
  clearTimeout(statusTimer);
  if (now - statusAt > 100) { statusAt = now; syncStatus(); syncBadges(); }
  statusTimer = setTimeout(() => { statusAt = performance.now(); syncStatus(); syncBadges(); }, 160);
}
// the pointer in the canvas's own units, or null when it is off the canvas
const statusUnits = () => mouseAt ? [(mouseAt[0] - view.x) / view.z, (mouseAt[1] - view.y) / view.z] : null;
const statusCells = () => { const u = statusUnits(); return u ? `x ${u[0].toFixed(1)}  y ${u[1].toFixed(1)}` : ''; };
// what the status bar says: each mode's `status` hook (app-modes.js) → { sel, count, countTip, pos, posTip };
// Design, Font and Lettering here, 3D's in app-mode3d.js
defineMode('design', { status() {
  const ls = font.design.layers, l = currentLayer(), i = ls.indexOf(l) + 1;
  let sel = kindHook(l, 'status');
  sel += `  (${i} of ${ls.length})`;
  if (typeof selBoard === 'function' && selBoard()) sel = selBoard().name + ' · artboard';
  sel = nameApart(sel, typeof selBoard === 'function' && selBoard() ? selBoard().name : l.name);
  const k = {};
  for (const x of ls) { const w = x.kind === 'media' ? { image: 'picture', gif: 'GIF', video: 'video' }[x.media && x.media.type] || 'media' : kindHook(x, 'count'); k[w] = (k[w] || 0) + 1; }
  const count = [...new Set(['drawing', 'text', 'picture', ...Object.keys(k)])].filter(w => k[w]).map(w => k[w] + ' ' + w + (k[w] === 1 || /^(media|unknown|wildstyle)$/.test(w) ? '' : 's')).join(' · ');
  const u = statusUnits();
  return { sel, count, countTip: 'Layers on the canvas', pos: u ? `x ${pxNum(u[0])}  y ${pxNum(u[1])}` : '', posTip: 'Pointer position (px at 100%)' };
} });
defineMode('lettering', { status() {
  const p = piece(), drawn = p.letters.filter(LT.hasInk).length;
  return { sel: p.text ? `“${p.text}” · ${p.letters.length} letter${p.letters.length === 1 ? '' : 's'}` : 'No word yet', count: p.text ? (drawn ? `${drawn} of ${p.letters.length} drawn` : 'None drawn yet: draw over the letters (B)') : '', pos: statusCells(), posTip: 'Pointer position (grid cells)' };
} });
defineMode('font', { status() {
  const g = font.glyphs[curCp], n = g ? g.strokes.length + g.paths.length : 0;
  return { sel: `${String.fromCodePoint(curCp)}  ${cpLabel(curCp)} · ${g ? g.adv : 8} wide · ${n} stroke${n === 1 ? '' : 's'}`,
    count: panelBadge('glyphs') + ' glyphs', countTip: 'Glyphs drawn of all', pos: statusCells(), posTip: 'Pointer position (grid cells)' };
} });
function syncStatus() {
  const st = modeHook('status');
  if (!designing()) szHide();
  setPart('sel', st.sel || '', 'What is selected');
  setPart('count', st.count || '', st.countTip);
  setPart('pos', st.pos || '', st.posTip);
  setPart('hist', hist.length ? '↶ ' + hist.length : '', hist.length + ' undo step' + (hist.length === 1 ? '' : 's') + (fut.length ? ' · ' + fut.length + ' to redo' : ''));
}

/* ----- the size pill: width × height under the selection, typed in; its corner opens the size presets ----- */
// The blue pill under a selected picture or text box (drawSelLabel, app-design.js) and under a selected artboard
// (drawBoardsOverlay, app-boards.js) is this field while nothing is being dragged: the canvas works out where the pill
// goes and hands it here (sizePillPlace) instead of painting it; while a drag goes on the canvas paints it beside the
// pointer as before. Click a number to type one: Enter or leaving the field applies it, Esc puts it back, Up / Down step
// 1 (Shift 10). The × between the numbers keeps the proportions while lit. The little corner tick (click, or hold and
// let go on an item, like a tool flyout) opens the presets: the artboard sizes, sizes you saved, portrait / landscape,
// a picture's own size, fit to its artboard. Sizes are in px at 100%; a box's size is its upright box.
const SZ_KEY = 'typegen.sizefield.v1';
let szPrefs = { link: false, mine: [] };
try { const o = JSON.parse(localStorage.getItem(SZ_KEY)); if (o) szPrefs = { link: !!o.link, mine: Array.isArray(o.mine) ? o.mine.filter(p => p[0] > 0 && p[1] > 0).slice(0, 8) : [] }; } catch (e) { /* storage off */ }
const szSave = () => { try { localStorage.setItem(SZ_KEY, JSON.stringify(szPrefs)); } catch (e) { /* storage off */ } };
let szObj = null;                       // the artboard or layer the pill was last placed under
// what the pill shows and changes, or null: { kind, size() -> [w, h] px, set(w, h), locked, fixed (shape kept), l / b }
function szTarget() {
  const o = szObj;
  if (!o || !designing()) return null;
  if (!o.kind) {                        // an artboard
    const b = boardById(o.id);
    return b ? { kind: 'board', b, locked: !!b.locked, size: () => boardPx(b), set: (w, h) => setBoard(b, { w: w / Z100, h: h / Z100 }) } : null;
  }
  const l = layerById(o.id);
  const px = v => Math.max(szLeast(), pxNum(v));
  if (l && l.kind === 'ink') {          // a drawing, or the strokes selected in it: the size of its ink (app-stroketf.js)
    const at = () => inkSel(l), box = () => inkSelBox(at()) || [0, 0, 0, 0];
    return { kind: 'ink', l, locked: !!l.locked || !!l.cells.size || tzOn(l), size: () => { const b = box(); return [px(b[2] - b[0]), px(b[3] - b[1])]; },
      set: (w, h) => { const b = box(); checkpoint(); if (inkSelPut(at(), [b[0], b[1], w / Z100, h / Z100])) szDone(); else stepBack(); },
      shift: (dx, dy) => { const b = box(); inkSelPut(at(), [b[0] + dx, b[1] + dy, b[2] - b[0], b[3] - b[1]]); } };
  }
  if (!l || !isBox(l)) return null;
  return { kind: l.kind, l, locked: !!l.locked, fixed: l.kind === 'text' && !l.bw, size: () => { const b = boxOf(l); return [px(b.w), px(b.h)]; }, set: (w, h) => szBox(l, w, h) };
}
function szDone() {
  if (typeof adoptLayers === 'function') adoptLayers();
  if (typeof syncBoardBar === 'function') syncBoardBar();
  draw(); layersSoon(); scheduleSave(); syncStatus();
}
// a picture or text box: its top-left corner stays where it is on the canvas (a turned box too)
function szBox(l, W, H) {
  checkpoint();
  const was = tfPoint(l, l.x, l.y), o = boxOf(l), w = W / Z100, h = H / Z100;
  if (l.kind === 'text') {
    if (l.bw) { l.bw = w; l.bh = h; l.pv = 1; }       // a paragraph box: the text flows again
    else l.size = l.size * w / o.w;                    // point text: its letters grow, its shape kept
  } else {
    if (warpOf(l)) l.warp = l.warp.map((v, i) => Math.round(v * (i % 2 ? h / o.h : w / o.w) * 1000) / 1000);
    l.w = w; l.h = h;
  }
  const now = tfPoint(l, l.x, l.y);
  l.x += was[0] - now[0]; l.y += was[1] - now[1];
  szDone();
}
// (an artboard is whole px; the rest to the decimals the pill shows, zoomed far in: pxNum, app.js)
const szLeast = t => (t && t.kind === 'board' ? 1 : Math.pow(10, -pxDec())), szRound = (t, v) => (t.kind === 'board' ? Math.round(v) : pxNum(v / Z100));
function szApply(t, w, h) {
  w = clamp(szRound(t, w), szLeast(t), 30000); h = clamp(szRound(t, h), szLeast(t), 30000);
  if (t.locked) return toast(t.kind === 'board' ? 'This artboard’s size is locked' : 'This layer is locked');
  const [w0, h0] = t.size();
  if (w === w0 && h === h0) return;
  t.set(w, h);
}

const szEl = document.createElement('div');
szEl.id = 'sizePill'; szEl.className = 'ui'; szEl.hidden = true; szEl.setAttribute('role', 'group');
szEl.innerHTML = '<input class="sz-n" data-k="0"><button class="sz-x" type="button">×</button><input class="sz-n" data-k="1">'
  + '<span class="sz-more"></span><button class="sz-corner" type="button" aria-haspopup="menu" title="Size presets (click, or hold and pick)" aria-label="Size presets"></button>';
document.body.append(szEl);
const szIns = [...szEl.querySelectorAll('.sz-n')], szLink = szEl.querySelector('.sz-x'), szCorner = szEl.querySelector('.sz-corner'), szMore = szEl.querySelector('.sz-more');
const szFit = i => { i.style.width = Math.max(2, i.value.length) + 'ch'; };
// Called while the canvas overlay is drawn: sizePillBegin first, then sizePillPlace by whoever would paint a size pill
// (true: the field took it, so the caller paints nothing), then sizePillEnd hides the field if no one placed it.
// o: the layer or artboard; cx, top: the middle of the pill's top edge on the canvas (CSS px); more: words after the size.
let szPlaced = false;
function sizePillBegin() { szPlaced = false; }
function sizePillPlace(o, cx, top, more = '') {
  if (drag || !designing()) return false;
  if (szObj !== o && szEl.contains(document.activeElement)) document.activeElement.blur();      // (a number half typed for the last one is applied to it first)
  szObj = o;
  const t = szTarget();
  if (!t) return false;
  if (szMore.textContent !== more) szMore.textContent = more;
  szMore.hidden = !more;
  syncSizeField();
  szEl.hidden = false;
  // (inside the canvas that shows: not under the status bar or a column, where half of it was cut off)
  const r = cv.getBoundingClientRect(), w = szEl.offsetWidth, h = szEl.offsetHeight, s = insets(), x0 = s.l - 8 + (ui.rulers ? RULER : 0), y0 = s.t - 12;
  szEl.style.left = Math.round(r.left + clamp(cx - w / 2, x0, Math.max(x0, r.width - s.r + 8 - w))) + 'px';
  szEl.style.top = Math.round(r.top + clamp(top, y0, Math.max(y0, r.height - s.b + 12 - h))) + 'px';
  szPlaced = true;
  return true;
}
function sizePillEnd() { if (!szPlaced && !szEl.contains(document.activeElement)) szHide(); }
function szHide() { if (!szEl.hidden) { szEl.hidden = true; if (!pop.hidden && popOwner === 'size') closePop(); } }
szEl.addEventListener('wheel', e => { e.preventDefault(); cv.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false });      // (the canvas still zooms and scrolls under it)
let szEditing = null;                   // the target while a number is being typed
szIns.forEach((input, k) => {
  Object.assign(input, { type: 'text', inputMode: 'numeric', spellcheck: false, autocomplete: 'off' });
  input.title = k ? 'Height (px): click to type' : 'Width (px): click to type';
  input.setAttribute('aria-label', k ? 'Height in pixels' : 'Width in pixels');
  input.addEventListener('focus', () => { szEditing = szTarget(); setTimeout(() => { if (document.activeElement === input) input.select(); }); });      // (select() would also take focus back)
  input.addEventListener('input', () => szFit(input));
  const commit = () => {
    const t = szEditing || szTarget();
    if (!t) return;
    const old = t.size(), v = szRound(t, parseFloat(input.value.replace(',', '.')));
    if (!Number.isFinite(v) || v < szLeast(t) || v === old[k]) { syncSizeField(true); return; }
    const s = old.slice(); s[k] = v;
    if (szPrefs.link || t.fixed) s[1 - k] = Math.max(szLeast(t), szRound(t, old[1 - k] * v / old[k]));
    szApply(t, s[0], s[1]);
    syncSizeField(true);
  };
  input.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Enter') { commit(); szEditing = null; input.blur(); }
    else if (ev.key === 'Escape') { szEditing = null; syncSizeField(true); input.blur(); }
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      input.value = Math.max(1, (szRound(szEditing || szTarget() || {}, parseFloat(input.value.replace(',', '.'))) || 0) + (ev.key === 'ArrowUp' ? 1 : -1) * (ev.shiftKey ? 10 : 1));
      commit(); input.select();
    }
  });
  input.addEventListener('blur', () => { if (szEditing) { commit(); szEditing = null; } });
});
szLink.onclick = () => { szPrefs.link = !szPrefs.link; szSave(); syncSizeField(true); };
// the presets, opened under the pill
function szMenu() {
  const t = szTarget();
  if (!t) return;
  const [w, h] = t.size(), dis = t.locked || t.fixed, turn = (pw, ph) => (h > w && pw > ph ? [ph, pw] : [pw, ph]);
  const sized = (name, pw, ph) => { const [a, b] = turn(pw, ph); return { label: name, kbd: a + ' × ' + b, checked: a === w && b === h, disabled: dis, run: () => szApply(t, a, b) }; };
  const items = BOARD_PRESETS.map(([pw, ph, name]) => sized(name, pw, ph));
  if (szPrefs.mine.length) items.push('sep', ...szPrefs.mine.map(([pw, ph]) => sized('Saved', pw, ph)));
  items.push('sep', { label: 'Portrait / landscape', disabled: dis || w === h, run: () => szApply(t, h, w) },
    { label: 'Keep proportions', checked: szPrefs.link || !!t.fixed, disabled: !!t.fixed, run: () => { szPrefs.link = !szPrefs.link; szSave(); syncSizeField(true); } });
  if (t.kind === 'media' && t.l.media) items.push({ label: 'Original size', kbd: t.l.media.pw + ' × ' + t.l.media.ph, disabled: t.locked, run: () => szApply(t, t.l.media.pw, t.l.media.ph) });
  const bd = t.l && typeof boardOf === 'function' ? boardOf(t.l) : null;
  if (bd) items.push({ label: 'Fit to artboard', kbd: bd.name, disabled: t.locked, run: () => szFitBoard(t, bd) });
  items.push('sep', { label: 'Save this size', kbd: w + ' × ' + h, disabled: szPrefs.mine.some(p => p[0] === w && p[1] === h) || BOARD_PRESETS.some(p => (p[0] === w && p[1] === h) || (p[0] === h && p[1] === w)),
    run: () => { szPrefs.mine = [[w, h], ...szPrefs.mine].slice(0, 8); szSave(); toast(`Saved ${w} × ${h} px`); } });
  if (szPrefs.mine.length) items.push({ label: 'Clear saved sizes', run: () => { szPrefs.mine = []; szSave(); } });
  const r = szEl.getBoundingClientRect(), up = r.top > innerHeight - r.bottom;      // (under the pill, or over it when there is more room above)
  openPop(items, r.left, up ? r.top + 6 : r.bottom + 4, up, 'size');
  const p = pop.getBoundingClientRect();
  if (p.top < r.bottom && p.bottom > r.top) pop.style.left = clamp(r.right + 6, 8, innerWidth - p.width - 8) + 'px';      // (room on neither side: beside it)
  pop.setAttribute('aria-label', 'Size presets');
}
// as big as fits inside its artboard, its shape kept, in the middle of it
function szFitBoard(t, bd) {
  const [w, h] = t.size(), [bw, bh] = boardPx(bd), k = Math.min(bw / w, bh / h);
  szApply(t, w * k, h * k);
  const r = t.kind === 'ink' ? inkSelBox(inkSel(t.l)) : layerBounds(t.l);
  if (!r) return;
  const dx = bd.x + bd.w / 2 - (r[0] + r[2]) / 2, dy = bd.y + bd.h / 2 - (r[1] + r[3]) / 2;
  if (t.shift) t.shift(dx, dy); else { t.l.x += dx; t.l.y += dy; }
  szDone();
}
szCorner.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  if (justClosed('size')) return;       // (a second press on the corner closes it)
  const t0 = performance.now();
  szMenu();
  const up = ev => {                    // held, then let go on an item: that item
    document.removeEventListener('pointerup', up, true);
    if (performance.now() - t0 < 300 || pop.hidden) return;
    const b = document.elementFromPoint(ev.clientX, ev.clientY), item = b && b.closest('#pop button');
    if (item && !item.disabled) item.click();
  };
  document.addEventListener('pointerup', up, true);
});
// the right button does what a click does: a number is typed, the rest opens the sizes (nothing happened)
szEl.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); if (szIns.includes(e.target)) e.target.focus(); else if (!justClosed('size')) szMenu(); });
szCorner.addEventListener('click', e => { if (!e.detail) { if (!pop.hidden && popOwner === 'size') closePop(); else szMenu(); } });      // (from the keyboard)
// force: write the numbers even into the one being typed in (after Enter / Esc)
function syncSizeField(force) {
  const t = szTarget();
  if (!t) return szHide();
  const [w, h] = t.size();
  szIns.forEach((input, k) => {
    input.disabled = t.locked;
    if (!force && input === document.activeElement) return;
    const v = String(k ? h : w);
    if (input.value !== v) { input.value = v; szFit(input); }
  });
  const on = szPrefs.link || !!t.fixed;
  szLink.classList.toggle('on', on);
  szLink.disabled = !!t.fixed || t.locked;
  szLink.title = t.fixed ? 'Point text keeps its shape' : on ? 'Proportions kept: click to change width and height apart' : 'Keep proportions';
  szLink.setAttribute('aria-pressed', on ? 'true' : 'false');
  szEl.title = { board: 'Artboard size', media: 'Picture size', text: 'Text box size' }[t.kind] + (t.locked ? ' · locked' : '');
}
