/* Typegen app: the modifier stack (Blender's), in Properties › Effects. A layer's effects as cards, first applied at the
   top: Typegen's own effects and the Layer Style window's styles first (fixed, edited in that window), then the stack:
   any Layer Style effect, any number of times, in any order, each drawn over the result of the ones above it (a stroke
   over a stroke is a second outline; a shadow below a stroke casts the stroked shape). Data: l.fx.stack (layerfx.js
   cleanStack); drawing: fxLists in app-fx.js gives the renderer one pass per modifier.
   - Add modifier: a library of every effect, grouped like a shop's shelves, searchable.
   - A card's name opens its controls in a small window beside Properties; Esc, a click elsewhere, the card again or ×
     closes it. Drag a card's grip to reorder; right-click: duplicate, move, remove.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js). */

/* ---------------- the modifier stack ---------------- */
const STK_ICONS = {
  stack: '<rect x="3" y="2.5" width="10" height="3" rx="1"/><rect x="3" y="6.5" width="10" height="3" rx="1"/><rect x="3" y="10.5" width="10" height="3" rx="1"/>',
  stroke: '<rect x="2.5" y="2.5" width="11" height="11" rx="2.5"/><rect x="5.5" y="5.5" width="5" height="5" rx="1"/>',
  bevel: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><rect x="5.5" y="5.5" width="5" height="5"/><path d="M2.5 2.5l3 3M13.5 2.5l-3 3M2.5 13.5l3-3M13.5 13.5l-3-3"/>',
  dropShadow: '<rect x="2.5" y="2.5" width="8" height="8" rx="1.5"/><path d="M12.8 5.5v7.3H5.5" stroke-width="2.2" opacity=".5"/>',
  innerShadow: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M4.8 11V4.8H11" stroke-width="2" opacity=".5"/>',
  outerGlow: '<rect x="5" y="5" width="6" height="6" rx="1"/><circle cx="8" cy="8" r="6.2" stroke-dasharray="1.4 1.6"/>',
  innerGlow: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><circle cx="8" cy="8" r="2.6" stroke-dasharray="1.2 1.3"/>',
  satin: '<path d="M2.5 6c2-2 4 2 6 0s3-2 5 0M2.5 10.5c2-2 4 2 6 0s3-2 5 0"/>',
  colorOverlay: '<rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".45"/>',
  gradientOverlay: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5 2.5v11" stroke-width="1.8" opacity=".85"/><path d="M8 2.5v11" opacity=".55"/><path d="M11 2.5v11" stroke-width=".8" opacity=".3"/>',
  patternOverlay: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M6 2.5v11M10 2.5v11M2.5 6h11M2.5 10h11" opacity=".6"/>',
  brush: '<path d="M10.5 2.5l3 3-6 6-3-3z"/><path d="M4.5 8.5c-2 0-2 3-2 5 2 0 5 0 5-2"/>',
};
Object.assign(PI, { stack: STK_ICONS.stack });
LY_SECTIONS.push(['stack', 'Effects: a stack of modifiers, first applied at the top; each draws over the result of the ones above it']);
// the library's shelves: [title, entries]; an entry is a Layer Style type, 'item:<PROC_ITEMS key>' (once per layer, edited
// in the Layer Style window) or 'brush' (the brush in hand's Processor nodes)
const STK_SHELVES = [
  ['Edges & depth', ['stroke', 'bevel']],
  ['Shadows', ['dropShadow', 'innerShadow']],
  ['Glow & sheen', ['outerGlow', 'innerGlow', 'satin']],
  ['Fills', ['colorOverlay', 'gradientOverlay', 'patternOverlay']],
  ['Surface', ['item:material', 'item:growth']],
  ['Colour & light', ['item:adj', 'item:lightFrom', 'item:bg']],
  ['Brush', ['brush']],
];
const stkSvg = k => `<svg viewBox="0 0 16 16">${STK_ICONS[k] || PI[k] || PI.fx}</svg>`;
const stkKind = l => l && (l.kind === 'ink' || l.kind === 'text' || l.kind === 'media');
const stkOf = l => layerFx(l).stack;
function stkMake(l) { if (!l.fx || !l.fx.stack) { l.fx = layerFx(l); } return l.fx.stack; }
const stkChanged = () => { fxRev++; propDone(); };
// a modifier's name: its type, numbered when the stack holds more than one of it
function stkName(l, s) {
  const same = stkOf(l).filter(x => x.type === s.type);
  return FX_NAMES[s.type] + (same.length > 1 ? ' ' + (same.indexOf(s) + 1) : '');
}
// the colour a card shows beside its name
function stkSwatch(s) {
  const g = (s.fill === 'gradient' || s.type === 'gradientOverlay' || (s.gradient && s.type !== 'stroke')) && s.gradient;
  if (g) return `linear-gradient(90deg, ${g.stops.map(([p, c]) => c + ' ' + Math.round(p * 100) + '%').join(', ')})`;
  return s.color || s.hiColor || null;
}

function stackRows(l) {
  const rows = [], f = layerFx(l);
  // before the stack: Typegen's own effects and the Layer Style window's styles (edited in that window)
  for (const it of PROC_ITEMS) if ((!it.only || it.only(l)) && it.has(l))
    rows.push(stkCard(l, { icon: it.icon, name: it.name, on: it.on(l), title: it.name + ': applied before the stack; click to edit it in the Layer Style window',
      toggle: v => { checkpoint(); it.set(l, v); stkChanged(); }, open: () => stkWindow(l, { kind: 'item', key: it.key }) }));
  const ps = [...f.element, ...f.layer];
  if (ps.length) rows.push(stkCard(l, { icon: 'fx', name: 'Layer Style', note: ps.length + '', on: ps.some(s => s.on !== false),
    title: 'Layer Style: ' + ps.map(s => FX_NAMES[s.type]).join(', ') + '. Applied before the stack; click to open the Layer Style window',
    open: () => stkWindow(l, null) }));
  if (rows.length && f.stack.length) rows.push(mk('div', { className: 'stk-sep' }));
  f.stack.forEach((s, i) => rows.push(stkCard(l, { s, i, icon: s.type, name: stkName(l, s), on: s.on !== false, swatch: stkSwatch(s),
    title: stkName(l, s) + ': click for its settings, drag the grip to reorder, right-click for more',
    toggle: v => { checkpoint(); s.on = v; stkChanged(); }, open: () => stkShow(l, i) })));
  const add = mk('button', { type: 'button', className: 'stk-add', title: 'Add a modifier: every effect, by kind (Layer Style effects can be added any number of times)', innerHTML: `<svg viewBox="0 0 16 16">${PI.plus}</svg><span>Add modifier</span>` });
  add.onclick = () => (stkLibEl ? stkLibClose() : stkLibOpen(l, add));
  rows.push(add);
  return rows;
}
function stkCard(l, o) {
  const mod = o.s != null;
  const c = mk('div', { className: 'stk-card' + (mod ? ' stk-mod' : ' stk-fixed') + (o.on ? '' : ' off') + (mod && stkOpen && stkOpen.i === o.i ? ' open' : ''), title: o.title });
  if (mod) {
    c.dataset.i = o.i;
    const grip = mk('span', { className: 'stk-grip', title: 'Drag to reorder' });
    grip.onpointerdown = e => stkDrag(e, l, o.i, c);
    c.append(grip);
  }
  const eye = mk('button', { type: 'button', className: 'stk-eye', title: (o.on ? 'Hide ' : 'Show ') + o.name, innerHTML: `<svg viewBox="0 0 16 16">${o.on ? LY_ICONS.eye : LY_ICONS.eyeOff}</svg>`, disabled: !o.toggle });
  eye.setAttribute('aria-pressed', o.on ? 'true' : 'false');
  if (o.toggle) eye.onclick = () => o.toggle(!o.on);
  const name = mk('button', { type: 'button', className: 'stk-name', innerHTML: stkSvg(o.icon) });
  name.append(mk('span', { className: 'stk-label', textContent: o.name }));
  if (o.note) name.append(mk('span', { className: 'stk-note', textContent: o.note }));
  if (o.swatch) { const sw = mk('span', { className: 'stk-sw' }); sw.style.background = o.swatch; name.append(sw); }
  name.onclick = o.open;
  c.append(eye, name);
  if (mod) {
    const x = mk('button', { type: 'button', className: 'stk-x', title: 'Remove ' + o.name, innerHTML: `<svg viewBox="0 0 16 16">${PI.remove}</svg>` });
    x.onclick = () => stkRemove(l, o.i);
    c.append(x);
    c.oncontextmenu = e => { e.preventDefault(); openPop(stkMenu(l, o.i), e.clientX, e.clientY, false, 'stkMenu'); };
    name.onkeydown = e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); stkMove(l, o.i, o.i + (e.key === 'ArrowUp' ? -1 : 1), true); } else if (e.key === 'Delete') { e.preventDefault(); stkRemove(l, o.i); } };
  }
  return c;
}
function stkMenu(l, i) {
  const n = stkOf(l).length;
  return [{ label: 'Duplicate', run: () => { checkpoint(); const a = stkMake(l); a.splice(i + 1, 0, JSON.parse(JSON.stringify(a[i]))); stkChanged(); } },
    { label: 'Move up', kbd: 'Alt ↑', disabled: i === 0, run: () => stkMove(l, i, i - 1) },
    { label: 'Move down', kbd: 'Alt ↓', disabled: i >= n - 1, run: () => stkMove(l, i, i + 1) },
    'sep', { label: 'Remove', kbd: 'Del', run: () => stkRemove(l, i) }];
}
function stkMove(l, from, to, focus) {
  const a = stkMake(l);
  if (to < 0 || to >= a.length || to === from) return;
  checkpoint();
  const [s] = a.splice(from, 1); a.splice(to, 0, s);
  if (stkOpen && stkOpen.l === l) stkOpen.i = a.indexOf(stkOpen.s);
  stkChanged();
  if (focus) { const b = lyProps.querySelector(`.stk-card[data-i="${to}"] .stk-name`); if (b) b.focus(); }
}
function stkRemove(l, i) {
  checkpoint();
  const a = stkMake(l), [s] = a.splice(i, 1);
  if (stkOpen && stkOpen.s === s) stkClose();
  else if (stkOpen && stkOpen.l === l) stkOpen.i = a.indexOf(stkOpen.s);
  stkChanged();
}
// drag a card by its grip: a line shows where it lands
function stkDrag(e, l, from, card) {
  e.preventDefault();
  const list = card.parentElement, cards = [...list.querySelectorAll('.stk-mod')];
  let to = from;
  card.classList.add('dragging');
  const move = m => {
    to = cards.length;
    for (let k = 0; k < cards.length; k++) { const r = cards[k].getBoundingClientRect(); if (m.clientY < r.top + r.height / 2) { to = k; break; } }
    cards.forEach((c, k) => { c.classList.toggle('drop-above', k === to && to !== from && to !== from + 1); c.classList.toggle('drop-below', k === cards.length - 1 && to === cards.length && from !== cards.length - 1); });
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    cards.forEach(c => c.classList.remove('drop-above', 'drop-below', 'dragging'));
    stkMove(l, from, to > from ? to - 1 : to);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
// the Layer Style window, on one of the effects applied before the stack (its window, unchanged)
function stkWindow(l, shown) {
  stkClose(); stkLibClose();
  openFx({ kind: 'layer', layer: l });
  if (shown && fxWin) { fxWin.shown = shown; fxRender(); }
}

/* ----- a modifier's controls: a small window beside Properties ----- */
let stkOpen = null;                      // { l, i, s }
const stkPop = mk('div', { className: 'stk-pop', hidden: true });
stkPop.setAttribute('role', 'dialog');
document.body.append(stkPop);
function stkShow(l, i) {
  if (stkOpen && stkOpen.l === l && stkOpen.i === i) return stkClose();
  stkLibClose();
  stkOpen = { l, i, s: stkOf(l)[i] };
  stkFill();
  renderProps();
}
function stkFill() {
  if (!stkOpen) return;
  const { l, s } = stkOpen, on = s.on !== false;
  const head = mk('div', { className: 'stk-pop-head', innerHTML: stkSvg(s.type) });
  head.append(mk('b', { textContent: stkName(l, s) }));
  const eye = mk('button', { type: 'button', className: 'stk-eye', title: on ? 'Hide it' : 'Show it', innerHTML: `<svg viewBox="0 0 16 16">${on ? LY_ICONS.eye : LY_ICONS.eyeOff}</svg>` });
  eye.onclick = () => { checkpoint(); s.on = !on; stkChanged(); };
  const x = mk('button', { type: 'button', className: 'stk-x', title: 'Close (Esc)', innerHTML: `<svg viewBox="0 0 16 16">${PI.remove}</svg>` });
  x.onclick = stkClose;
  head.append(eye, x);
  stkPopDrag(head);
  const body = mk('div', { className: 'stk-pop-body' }, ...fxRows(s, FX_FIELDS[s.type]));
  if (s.type === 'bevel') for (const sub of ['contour', 'texture']) {
    const make = () => (sub === 'contour' ? { curve: 'cone', range: 0.5 } : { pattern: 'noise', scale: 1, depth: 1, invert: false });
    body.append(pToggle('fx', sub === 'contour' ? 'Contour' : 'Texture', () => !!s[sub], v => { s[sub] = v ? make() : null; fxRev++; }));
    if (s[sub]) body.append(...fxRows(s[sub], FX_FIELDS[sub], s));
  }
  stkPop.replaceChildren(head, body);
  stkPop.hidden = false;
  stkPlace();
}
// beside the Properties panel, level with the card (where it was dragged to, once moved)
function stkPlace() {
  if (stkPop.hidden || stkPop.dataset.moved) return;
  const card = lyProps.querySelector('.stk-card.open') || lyProps, r = card.getBoundingClientRect(), p = lyProps.getBoundingClientRect();
  const w = stkPop.offsetWidth, h = stkPop.offsetHeight;
  let x = p.left - w - 8;
  if (x < 8) x = Math.min(p.right + 8, innerWidth - w - 8);
  stkPop.style.left = Math.max(8, x) + 'px';
  stkPop.style.top = clamp(r.top - 6, 8, Math.max(8, innerHeight - h - 8)) + 'px';
}
function stkPopDrag(head) {
  head.onpointerdown = e => {
    if (e.target.closest('button')) return;
    const r = stkPop.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    head.onpointermove = m => { stkPop.dataset.moved = '1'; stkPop.style.left = clamp(m.clientX - dx, 0, innerWidth - 80) + 'px'; stkPop.style.top = clamp(m.clientY - dy, 0, innerHeight - 40) + 'px'; };
    head.onpointerup = () => { head.onpointermove = head.onpointerup = null; };
  };
}
function stkClose() {
  if (!stkOpen) return;
  stkOpen = null;
  stkPop.hidden = true; delete stkPop.dataset.moved;
  if (designing()) renderProps();
}
// after Properties is drawn again (an undo, another layer): the window follows its modifier, or closes
function stkSync() {
  if (!stkOpen) return;
  const l = designing() ? currentLayer() : null, a = l ? stkOf(l) : [];
  if (!l || l.id !== stkOpen.l.id) return stkClose();
  if (!a.includes(stkOpen.s)) {
    const s = a[stkOpen.i];
    if (!s || s.type !== stkOpen.s.type) return stkClose();
    Object.assign(stkOpen, { l, s });
    stkFill();
  } else if (stkOpen.l !== l) stkOpen.l = l;
  stkPlace();
}
// a select or a switch changed what the controls show: draw them again (sliders redraw the canvas themselves)
stkPop.addEventListener('change', e => { if (e.target.matches('select, input[type=checkbox]')) setTimeout(stkFill); });
stkPop.addEventListener('click', e => { if (e.target.closest('.ly-tog')) setTimeout(stkFill); });

/* ----- Add modifier: the library ----- */
let stkLibEl = null;
function stkLibOpen(l, btn) {
  stkClose();
  const q = mk('input', { type: 'search', className: 'stk-lib-q', placeholder: 'Search effects', spellcheck: false, title: 'Find an effect by name or by what it does' });
  q.setAttribute('aria-label', 'Search effects');
  const shelves = mk('div', { className: 'stk-shelves' });
  for (const [title, entries] of STK_SHELVES) {
    const tiles = [];
    for (const id of entries) {
      let name, icon, words, run, have = false, tip;
      if (id === 'brush') {
        const b = brushId() && font.brushes.find(x => x.id === brushId());
        name = 'Brush nodes'; icon = 'brush'; words = FX_WORDS.brush; tip = 'The brush in hand\'s Processor nodes' + (b ? ' (' + b.name + ')' : '') + ', in the Layer Style window';
        run = () => { stkLibClose(); openFx({ kind: 'brush' }); };
      } else if (id.startsWith('item:')) {
        const it = PROC_ITEMS.find(x => x.key === id.slice(5));
        if (!it || (it.only && !it.only(l))) continue;
        have = it.has(l); name = it.name; icon = it.icon; words = FX_WORDS[it.key];
        tip = it.name + (have ? ': already on this layer, click to edit it' : '') + ' (one per layer, applied before the stack; edited in the Layer Style window)';
        run = () => { stkLibClose(); if (!it.has(l)) { checkpoint(); it.add(l); stkChanged(); } stkWindow(l, { kind: 'item', key: it.key }); };
      } else {
        name = FX_NAMES[id]; icon = id; words = FX_WORDS[id]; tip = name + ': added to the bottom of the stack, over everything above it';
        run = () => { stkLibClose(); checkpoint(); stkMake(l).push(TGLayerFx.make(id)); stkChanged(); stkShow(l, stkOf(l).length - 1); };
      }
      const t = mk('button', { type: 'button', className: 'stk-tile' + (have ? ' have' : ''), title: tip, innerHTML: stkSvg(icon) });
      t.append(mk('span', { textContent: name }));
      t.dataset.q = (name + ' ' + (words || '') + ' ' + title).toLowerCase();
      t.onclick = run;
      tiles.push(t);
    }
    if (tiles.length) shelves.append(mk('section', { className: 'stk-shelf' }, mk('h5', { textContent: title }), mk('div', { className: 'stk-tiles' }, ...tiles)));
  }
  const filter = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const sh of shelves.children) {
      let any = false;
      for (const t of sh.querySelectorAll('.stk-tile')) { t.hidden = !words.every(w => t.dataset.q.includes(w)); any = any || !t.hidden; }
      sh.hidden = !any;
    }
  };
  q.oninput = filter;
  q.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); const t = [...shelves.querySelectorAll('.stk-tile')].find(x => !x.hidden); if (t) t.click(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); const t = [...shelves.querySelectorAll('.stk-tile')].find(x => !x.hidden); if (t) t.focus(); }
  };
  stkLibEl = mk('div', { className: 'stk-pop stk-lib' }, mk('div', { className: 'stk-pop-head' }, mk('b', { textContent: 'Add modifier' }), q), shelves);
  stkLibEl.setAttribute('role', 'dialog'); stkLibEl.setAttribute('aria-label', 'Add modifier');
  stkLibEl.addEventListener('keydown', e => {       // arrows move between tiles
    const ts = [...shelves.querySelectorAll('.stk-tile')].filter(x => !x.hidden), k = ts.indexOf(document.activeElement);
    if (k < 0) return;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
    if (step) { e.preventDefault(); const n = k + step; if (n < 0) q.focus(); else if (ts[Math.min(n, ts.length - 1)]) ts[Math.min(n, ts.length - 1)].focus(); }
  });
  document.body.append(stkLibEl);
  const r = btn.getBoundingClientRect(), p = lyProps.getBoundingClientRect(), w = stkLibEl.offsetWidth, h = stkLibEl.offsetHeight;
  let x = p.left - w - 8;
  if (x < 8) x = Math.min(p.right + 8, innerWidth - w - 8);
  stkLibEl.style.left = Math.max(8, x) + 'px';
  stkLibEl.style.top = clamp(r.bottom - h, 8, Math.max(8, innerHeight - h - 8)) + 'px';
  q.focus();
}
function stkLibClose() { if (stkLibEl) { stkLibEl.remove(); stkLibEl = null; } }

// closing: Esc, or a press anywhere else (not on a card, which opens or closes its own window, and not in a menu)
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !(stkOpen || stkLibEl)) return;
  if (e.target.closest && e.target.closest('.stk-pop') && e.target.matches('input[type=search]') && e.target.value) return;      // (Esc clears the search first)
  e.preventDefault(); e.stopPropagation();
  if (stkLibEl) stkLibClose(); else stkClose();
}, true);
addEventListener('pointerdown', e => {
  if (!(stkOpen || stkLibEl) || !e.target.closest) return;
  if (e.target.closest('.stk-pop, .stk-card .stk-name, .stk-add, #pop, .menu')) return;
  stkLibClose(); stkClose();
}, true);
addEventListener('resize', () => { stkLibClose(); stkPlace(); });
