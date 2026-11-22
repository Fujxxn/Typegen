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
statusEl.innerHTML = '<span class="sb-size" hidden></span><span class="sb-sel"></span><span class="sb-count sb-wide"></span><span class="sb-spacer"></span><span class="sb-pos sb-wide"></span><span class="sb-hist sb-wide"></span>';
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
function syncStatus() {
  let sel = '', count = '';
  if (designing()) {
    const ls = font.design.layers, l = currentLayer(), i = ls.indexOf(l) + 1;
    if (l.kind === 'ink') sel = `${l.name} · ${l.strokes.length + l.paths.length} stroke${l.strokes.length + l.paths.length === 1 ? '' : 's'}`;
    else if (l.kind === 'text') sel = `“${String(l.text).split('\n')[0].slice(0, 24)}” · ${Math.round(l.size * Z100)} px`;
    else sel = l.name;
    sel += `  (${i} of ${ls.length})`;
    if (typeof selBoard === 'function' && selBoard()) sel = selBoard().name + ' · artboard';
    const k = { ink: 0, text: 0, media: 0 };
    for (const x of ls) k[x.kind]++;
    count = [k.ink && k.ink + ' drawing', k.text && k.text + ' text', k.media && k.media + ' media'].filter(Boolean).join(' · ');
  } else if (lettering()) {
    const p = piece();
    sel = p.text ? `“${p.text}” · ${p.letters.length} letter${p.letters.length === 1 ? '' : 's'}` : 'No word yet';
  } else {
    const g = font.glyphs[curCp];
    sel = `${String.fromCodePoint(curCp)}  ${cpLabel(curCp)} · ${g ? g.adv : 8} wide · ${g ? g.strokes.length + g.paths.length : 0} strokes`;
    count = panelBadge('glyphs') + ' glyphs';
  }
  syncSizeField();
  setPart('sel', sel, 'What is selected');
  setPart('count', count, designing() ? 'Layers on the canvas' : 'Glyphs drawn of all');
  let pos = '';
  if (mouseAt) {
    const ux = (mouseAt[0] - view.x) / view.z, uy = (mouseAt[1] - view.y) / view.z;
    pos = designing() ? `x ${Math.round(ux * Z100)}  y ${Math.round(uy * Z100)}` : `x ${ux.toFixed(1)}  y ${uy.toFixed(1)}`;
  }
  setPart('pos', pos, designing() ? 'Pointer position (px at 100%)' : 'Pointer position (grid cells)');
  setPart('hist', hist.length ? '↶ ' + hist.length : '', hist.length + ' undo step' + (hist.length === 1 ? '' : 's') + (fut.length ? ' · ' + fut.length + ' to redo' : ''));
}

/* ----- the size field: width × height of what is selected, typed in; its corner opens the size presets ----- */
// First part of the status bar, in design mode: the selected artboard, picture or text box (its upright box), or the
// drawing layer in hand (the bounds of its ink), in px at 100%. Click a number to type one: Enter or leaving the field
// applies it, Esc puts it back, Up / Down step 1 (Shift 10). The × between the numbers keeps the proportions while lit.
// The little corner (click, or hold and let go on an item, like a tool flyout) opens the presets: the artboard sizes,
// sizes you saved, portrait / landscape, a picture's own size, fit to its artboard.
const SZ_KEY = 'typegen.sizefield.v1';
let szPrefs = { link: false, mine: [] };
try { const o = JSON.parse(localStorage.getItem(SZ_KEY)); if (o) szPrefs = { link: !!o.link, mine: Array.isArray(o.mine) ? o.mine.filter(p => p[0] > 0 && p[1] > 0).slice(0, 8) : [] }; } catch (e) { /* storage off */ }
const szSave = () => { try { localStorage.setItem(SZ_KEY, JSON.stringify(szPrefs)); } catch (e) { /* storage off */ } };
// what the field shows and changes, or null: { kind, size() -> [w, h] px, set(w, h), locked, fixed (shape kept), l / b }
function szTarget() {
  if (!designing()) return null;
  const b = typeof selBoard === 'function' ? selBoard() : null;
  if (b) return { kind: 'board', b, locked: !!b.locked, size: () => boardPx(b), set: (w, h) => setBoard(b, { w: w / Z100, h: h / Z100 }) };
  const l = currentLayer();
  if (!l) return null;
  const locked = !!l.locked, px = v => Math.max(1, Math.round(v * Z100));
  if (isBox(l)) return { kind: l.kind, l, locked, fixed: l.kind === 'text' && !l.bw, size: () => { const o = boxOf(l); return [px(o.w), px(o.h)]; }, set: (w, h) => szBox(l, w, h) };
  const r = layerBounds(l);
  if (!r) return null;
  return { kind: 'ink', l, locked, size: () => [px(r[2] - r[0]), px(r[3] - r[1])], set: (w, h) => szInk(l, r, w, h) };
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
// a drawing layer: its strokes, shapes and cells scaled from the top-left of its ink (stroke widths with them)
function szInk(l, r, W, H) {
  const kx = W / ((r[2] - r[0]) * Z100), ky = H / ((r[3] - r[1]) * Z100);
  if (!(kx > 0 && ky > 0) || !Number.isFinite(kx * ky)) return;
  checkpoint();
  const ax = r[0], ay = r[1], fx = x => ax + (x - ax) * kx, fy = y => ay + (y - ay) * ky, kw = Math.sqrt(kx * ky);
  const wide = st => (st.w ? { ...st, w: st.w * kw } : st);
  l.strokes = l.strokes.map(st => wide({ ...st, pts: st.pts.map((v, i) => (i % 2 ? fy(v) : fx(v))) }));
  l.paths = l.paths.map(pt => { const m = mapPath(pt, fx, fy); if (m.paint) m.paint = m.paint.map(wide); return m; });
  if (l.cells.size) {                   // (each cell covers the cells its scaled square lands on)
    const out = new Set();
    for (const k of l.cells) {
      const [c, rw] = k.split(',').map(Number), x0 = Math.floor(fx(c)), y0 = Math.floor(fy(rw));
      for (let x = x0; x < Math.max(x0 + 1, Math.round(fx(c + 1))); x++) for (let y = y0; y < Math.max(y0 + 1, Math.round(fy(rw + 1))); y++) out.add(x + ',' + y);
    }
    l.cells = out;
  }
  designCache.delete(l);
  szDone();
}
function szApply(t, w, h) {
  w = clamp(Math.round(w), 1, 30000); h = clamp(Math.round(h), 1, 30000);
  if (t.locked) return toast(t.kind === 'board' ? 'This artboard’s size is locked' : 'This layer is locked');
  const [w0, h0] = t.size();
  if (w === w0 && h === h0) return;
  t.set(w, h);
}

const szEl = sbPart('size');
szEl.innerHTML = '<input class="sz-n" data-k="0"><button class="sz-x" type="button">×</button><input class="sz-n" data-k="1">'
  + '<span class="sz-u">px</span><button class="sz-corner" type="button" aria-haspopup="menu" title="Size presets (click, or hold and pick)" aria-label="Size presets"></button>';
const szIns = [...szEl.querySelectorAll('.sz-n')], szLink = szEl.querySelector('.sz-x'), szCorner = szEl.querySelector('.sz-corner');
const szFit = i => { i.style.width = Math.max(2, i.value.length) + 1 + 'ch'; };
let szEditing = null;                   // the target while a number is being typed
szIns.forEach((input, k) => {
  Object.assign(input, { type: 'text', inputMode: 'numeric', spellcheck: false, autocomplete: 'off' });
  input.title = k ? 'Height (px): click to type' : 'Width (px): click to type';
  input.setAttribute('aria-label', k ? 'Height in pixels' : 'Width in pixels');
  input.addEventListener('focus', () => { szEditing = szTarget(); setTimeout(() => input.select()); });
  input.addEventListener('input', () => szFit(input));
  const commit = () => {
    const t = szEditing || szTarget();
    if (!t) return;
    const old = t.size(), v = Math.round(parseFloat(input.value));
    if (!Number.isFinite(v) || v < 1 || v === old[k]) { syncSizeField(true); return; }
    const s = old.slice(); s[k] = v;
    if (szPrefs.link || t.fixed) s[1 - k] = Math.max(1, Math.round(old[1 - k] * v / old[k]));
    szApply(t, s[0], s[1]);
    szEditing = szTarget();             // (a drawing's bounds changed: measure it again)
    syncSizeField(true);
  };
  input.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Enter') { commit(); szEditing = null; input.blur(); }
    else if (ev.key === 'Escape') { szEditing = null; syncSizeField(true); input.blur(); }
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      input.value = Math.max(1, (Math.round(parseFloat(input.value)) || 0) + (ev.key === 'ArrowUp' ? 1 : -1) * (ev.shiftKey ? 10 : 1));
      commit(); input.select();
    }
  });
  input.addEventListener('blur', () => { if (szEditing) { commit(); szEditing = null; } });
});
szLink.onclick = () => { szPrefs.link = !szPrefs.link; szSave(); syncSizeField(true); };
// the presets, opened above the corner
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
  openPop(items, szEl.getBoundingClientRect().left, szEl.getBoundingClientRect().top, true, 'size');
  pop.setAttribute('aria-label', 'Size presets');
}
// as big as fits inside its artboard, its shape kept, in the middle of it
function szFitBoard(t, bd) {
  const [w, h] = t.size(), [bw, bh] = boardPx(bd), k = Math.min(bw / w, bh / h);
  szApply(t, w * k, h * k);
  const r = layerBounds(t.l);
  if (!r) return;
  const dx = bd.x + bd.w / 2 - (r[0] + r[2]) / 2, dy = bd.y + bd.h / 2 - (r[1] + r[3]) / 2;
  if (isBox(t.l)) { t.l.x += dx; t.l.y += dy; } else { shiftGlyph(t.l, dx, dy); designCache.delete(t.l); }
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
szCorner.addEventListener('click', e => { if (!e.detail) { if (!pop.hidden && popOwner === 'size') closePop(); else szMenu(); } });      // (from the keyboard)
// force: write the numbers even into the one being typed in (after Enter / Esc)
function syncSizeField(force) {
  const t = szTarget();
  szEl.hidden = !t;
  if (!t) return;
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
  szEl.title = { board: 'Artboard size', media: 'Picture size', text: 'Text box size', ink: 'Drawing size (its ink)' }[t.kind] + (t.locked ? ' · locked' : '');
}
