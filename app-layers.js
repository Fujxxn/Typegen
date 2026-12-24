/* Typegen app: the Layers panel of design mode: every layer top first, with show / hide, lock, play / pause, rename,
   drag to reorder, opacity, new / duplicate / delete. Y (or F7) opens it; only design mode shows it.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- layers panel ---------------- */
const LY_ICONS = {
  eye: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  eyeOff: '<path d="M2 2l12 12M6.6 3.7A6.6 6.6 0 018 3.5c4.1 0 6.5 4.5 6.5 4.5a11 11 0 01-1.9 2.4M10 12.2a6 6 0 01-2 .3C3.9 12.5 1.5 8 1.5 8a11 11 0 012.6-3"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/>',
  unlock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 014.8-1"/>',
  play: '<path d="M5 3.5l7.5 4.5L5 12.5z"/>',
  pause: '<path d="M5 3.5v9M11 3.5v9"/>',
  dup: '<rect x="5" y="5" width="8.5" height="8.5" rx="1"/><path d="M3 10.5V3.5a1 1 0 011-1h6.5"/>',
  trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9"/>',
};
const lyIcon = n => `<svg viewBox="0 0 16 16">${LY_ICONS[n]}</svg>`;
const lyList = $('#layerList');
let lyTimer = 0;

// (never under a press on one of its own controls: a second drag on a slider or a curve, begun right after the first, was
// left holding a control that was no longer there)
let lyHeld = false;
addEventListener('pointerdown', e => { lyHeld = !!(e.target.closest && e.target.closest('#lyProps, #tfBar, .ly-top')); }, true);
for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, e => { if (type !== 'blur' || e.target === window) lyHeld = false; }, true);
function layersSoon() { clearTimeout(lyTimer); lyTimer = setTimeout(() => (lyHeld ? layersSoon() : renderLayers()), 120); }

/* ----- many layers: rows kept, thumbnails painted only when they scroll into view ----- */
// Photoshop slows down with many layers partly because it draws and updates a thumbnail for every one. Here a row is
// built once and kept while its layer looks the same, and its thumbnail is painted the first time it is on screen.
const rowOf = new WeakMap();           // layer -> its row in the panel
const LY_LATER = / (?:sel|clip|clip-base|clip-set|clip-top|ly-in)(?= |$)/g;
const LY_CHUNK = 300, lySpacer = document.createElement('div');      // (rows made per go; the room of the rows still to come: renderLayers)
let lyMore = false;                    // (true while renderLayers adds the next rows of a long list)
let inkStamp = 0;
const stampOf = e => e._n || (e._n = ++inkStamp);      // (an id for one worked-out ink: a new one when the ink changes)
const lyHasFx = l => !!(fxOn(l) || (l.adj && !l.adj.off) || (l.material && l.material.type !== 'none' && !l.material.off));
// what the row shows apart from the ink: name, eye, lock, play, opacity, fx, and (text, pictures) the layer itself
const rowKey = l => [l.name, l.visible, l.locked, !!l.lockAlpha, l.paused, l.opacity, lyHasFx(l), !!l.clip, l.userMask ? JSON.stringify(l.userMask) + !!(LM && LM.id === l.id) : '', l.adjust ? l.adjust.type : '', l.kind === 'ink' ? l.color || '' : l.kind === 'frame3d' ? inkJSON({ ...l, scene: null }) + f3dSceneKey(l.scene) : inkJSON(l)].join('\u0001');
function rowFresh(row, l) {
  if (!row) return false;
  if (row.querySelector('.ly-rename')) return true;          // (being renamed: left alone)
  if (row._key !== rowKey(l)) return false;
  if (row._thumb === undefined) return true;                // (thumbnail not painted yet: it will be, from the layer as it is then)
  if (l.kind === 'ink') { const e = designCache.get(l); return !!e && row._thumb === stampOf(e); }
  return row._thumb !== 'missing';                           // (a picture still loading when painted: paint it again)
}
const thumbIO = typeof IntersectionObserver === 'function' ? new IntersectionObserver(es => {
  for (const en of es) if (en.isIntersecting) { thumbIO.unobserve(en.target); if (en.target._paint) en.target._paint(); }
}, { root: lyList, rootMargin: '200px 0px' }) : null;
// a small picture of the layer: its media frame, or its ink fitted in. Painted when first on screen.
function layerThumb(l, row) {
  const c = document.createElement('canvas'), W = 34, H = 24, d = window.devicePixelRatio || 1;
  c.width = W * d; c.height = H * d; c.className = 'ly-thumb';
  c._paint = () => { c._paint = null; paintThumb(c, l, row, W, H, d); };
  if (thumbIO) thumbIO.observe(c); else c._paint();
  return c;
}
function paintThumb(c, l, row, W, H, d) {
  const g = c.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  let bx;
  if (l.adjust) { row._thumb = stampOf(layerPath(l)); g.fillStyle = '#3a3a3a'; g.fillRect(0, 0, W, H); g.translate(W / 2, H / 2); g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.strokeStyle = '#ddd'; g.lineWidth = 1.2; g.stroke(); g.beginPath(); g.arc(0, 0, 7, -Math.PI / 2, Math.PI / 2); g.fillStyle = '#ddd'; g.fill(); return; }      // (an adjustment layer: half and half)
  if (isBox(l)) bx = boxOf(l) && [l.x, l.y, l.x + boxOf(l).w, l.y + boxOf(l).h];      // (the thumbnail shows the layer upright)
  else { bx = inkBounds(l); row._thumb = stampOf(layerPath(l)); if (!bx) return; }
  if (!bx) { row._thumb = 'ok'; return; }
  const w = Math.max(bx[2] - bx[0], 0.01), h = Math.max(bx[3] - bx[1], 0.01), k = Math.min((W - 4) / w, (H - 4) / h);
  g.translate((W - w * k) / 2 - bx[0] * k, (H - h * k) / 2 - bx[1] * k);
  g.scale(k, k);
  row._thumb = kindHook(l, 'thumb', g, k, d, row);
  thumbPlate(g, W, H);
}
// cream text or a white drawing was lost on the thumbnail's white: what is light all over (whatever kind it is, told by the
// pixels just painted) stands on a dark plate
function thumbPlate(g, W, H) {
  let px;
  try { px = g.getImageData(0, 0, g.canvas.width, g.canvas.height).data; } catch (e) { return; }      // (a picture the page may not read)
  let all = 0, seen = 0;
  for (let i = 0; i < px.length; i += 4) { const a = px[i + 3]; if (!a) continue; all += a; if (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] < 215) seen += a; }
  if (!all || seen > all * 0.12) return;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.globalAlpha = 1; g.fillStyle = '#4b5158'; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore();
}

let lyQ = '';                           // what is typed in Find a layer, in small letters ('': the whole list)
let lyInView = null;                    // the layer (its id: an undo makes every layer anew) whose row was last brought into view
function lyScrollTo(cur) {
  const bd = selBoard(), id = bd ? bd.id : cur.id, row = lyInView === id ? null : bd ? lyList.querySelector(`.ly-frame[data-board="${id}"]`) : lyHid(cur) ? lyRowFor(cur) : rowOf.get(cur);      // (out of sight in a folded group or artboard: that row)
  if (row && row.isConnected) { lyInView = id; if (!lyList.matches(':hover')) row.scrollIntoView({ block: 'nearest' }); }
}
// while something is dragged the panel waits, all but this: the row of the layer in hand is the lit one from the press on
function lyLight() {
  const l = layout.layers.open && currentLayer(), on = lyList.querySelector('.ly-row.on');
  if (!l || (on && on.dataset.id === l.id)) return;
  const row = [...lyList.querySelectorAll('.ly-row')].find(r => r.dataset.id === l.id);
  if (on) on.classList.remove('on');
  if (row) row.classList.add('on');
}
function renderLayers() {
  clearTimeout(lyTimer);
  syncTfBar();
  if (in3d() && !drag && layout.props.open) return renderProps();      // (the 3D mode: Properties only, its scene's sections)
  if (!designing()) return;
  if (drag) return lyLight();
  shpNames();
  if (typeof adoptLayers === 'function') adoptLayers();      // (a layer placed, pasted or moved: on which artboard it now is)
  if (!layout.layers.open) { if (layout.props.open) renderProps(); return; }
  lyFindSync();
  const cur = currentLayer(), ls = font.design.layers;
  const rows = [], shown = new Set(), groupsSeen = new Set();
  boardRowsUsed.clear();
  let inBoard = null;
  // (a design of thousands of layers: at most LY_CHUNK rows are made in one go, top first;
  // the rest follow in the next moments, a spacer holding their room so the list does not jump, or opening the window, an
  // undo or a new project held the page for a quarter of a second)
  // The first go makes the rows on show and some more: after an undo every row is made anew, and 300 of them were most of its time
  let built = 0, left = 0;
  let most = lyMore ? LY_CHUNK : 0;      // (0: not worked out yet; asking a list just changed for its height lays it out)
  for (let i = ls.length - 1; i >= 0; i--) {
    const l = ls[i];
    let row = rowOf.get(l);
    const hid = lyHid(l);      // (in a folded group or artboard: no row)
    if (!hid && !rowFresh(row, l)) {
      if (built >= 60 && built >= (most = most || Math.min(LY_CHUNK, 40 + Math.ceil((lyList.scrollTop + lyList.clientHeight) / 26)))) { left = i + 1; break; }
      row = layerRow(l); rowOf.set(l, row); built++;      // (a row whose layer did not change is kept, thumbnail and all)
    }
    if (!hid) {
    // (set only when it says something else: each row touched is laid out again, thousands of them for one that changed.
    // LY_LATER: what lyClipMarks, msRows and the artboard below put on or take off themselves)
    const cls = 'ly-row' + (l === cur ? ' on' : '') + (l.visible ? '' : ' off') + (l.kind === 'ink' && !l.adjust && l.id === font.design.active && l !== cur ? ' ink-active' : ''), gd = l.group ? groupDepth(l) : 0;
    if (row.className.replace(LY_LATER, '') !== cls) row.className = cls;
    if (row._on !== (l === cur)) { row._on = l === cur; row.querySelector('.ly-name')?.setAttribute('aria-pressed', l === cur ? 'true' : 'false'); }
    if (row._gd !== gd) row.style.setProperty('--gd', row._gd = gd);
    }
    if (lyQ && hid && !(l.group && groupChain(l).some(g => lyHas(g.name)))) continue;      // (a layer is looked for: only what is found)
    const bd = typeof boardOf === 'function' ? boardOf(l) : null;      // an artboard's layers: under its row, indented
    if (bd && bd.id !== inBoard) rows.push(boardRow(bd));
    if (!hid) row.classList.toggle('ly-in', !!bd);
    if (bd) shown.add(bd.id);
    inBoard = bd ? bd.id : null;
    if (l.group && (lyQ || !(bd && bd.folded))) rows.push(...groupRowsFor(l, groupsSeen));      // the rows of the groups it is in (app-groups.js)
    if (!hid) rows.push(row);
  }
  if (!left) for (const b of font.design.boards || []) if ((!lyQ || lyHas(b.name)) && !shown.has(b.id)) rows.push(boardRow(b));      // (artboards with nothing on them yet)
  if (lyQ && !rows.length && !left) rows.push(mk('div', { className: 'ly-none', textContent: `Nothing called “${lyQ}”` }));
  if (left) {
    lySpacer.style.height = left * 26 + 'px'; rows.push(lySpacer);
    lyTimer = setTimeout(() => { lyMore = true; try { renderLayers(); } finally { lyMore = false; } }, 0);
  }
  lyClipMarks(rows, cur);
  const now = lyList.children;
  if (now.length !== rows.length || rows.some((r, k) => now[k] !== r)) {      // (nothing moved: the rows stay put)
    const keep = new Set(rows);
    if (thumbIO) for (const r of now) if (!keep.has(r)) { const t = r.querySelector('.ly-thumb'); if (t && t._paint) thumbIO.unobserve(t); }      // (rows gone: stop watching their thumbnails)
    const was = new Set(now), diff = now.length === rows.length ? rows.map((r, k) => k).filter(k => now[k] !== rows[k]) : null;
    // (a few rows made anew in their places: only those are put in, or thousands are taken out and laid out again for one)
    // (a name being typed: its row is left where it is and the others put round it, taking it out would end the typing, the
    // letters after it then the tools' shortcuts; its row goes (an undo, another project): the name is given first)
    const field = lyList.querySelector('.ly-rename'), held = field && field.closest('.ly-row, .ly-grp');
    if (held && !keep.has(held)) { field.blur(); if (!field.isConnected) return; }
    if (held && keep.has(held)) { const k = rows.indexOf(held); for (const r of [...now]) if (!keep.has(r)) r.remove(); held.before(...rows.slice(0, k)); held.after(...rows.slice(k + 1)); }
    else if (diff && diff.length <= LY_CHUNK && diff.every(k => !was.has(rows[k]))) for (const k of diff) now[k].replaceWith(rows[k]);
    else lyList.replaceChildren(...rows);
    // (a kept row put back, a long list built in parts: its thumbnail, if not painted yet, is watched again)
    if (thumbIO) for (const r of rows) if (!was.has(r)) { const t = r.querySelector && r.querySelector('.ly-thumb'); if (t && t._paint) thumbIO.observe(t); }
  }
  // the layer in hand changed (picked on the canvas, made, pasted): its row is brought into view, once
  lyHolds(cur); lyScrollTo(cur);
  if (lyMore) return;      // (more rows of the same list: everything else was drawn with the first of them)
  renderLyTop();
  const i = layerIndex(cur.id);
  $('#lyUp').disabled = i >= ls.length - 1;
  $('#lyDown').disabled = i <= 0;
  if (layout.props.open) renderProps();
  renderColours(); syncTextBar();
  if (layout.material.open) syncMaterial();
}

/* ----- finding a layer: a field over the list once it is long (LY_FIND_FROM layers) ----- */
// by its name, a text by its words too, an artboard or a group by its name. While something is typed the list shows only what
// is found, folded or not. Enter selects the first, Down goes into the list, Esc empties the field. Ctrl F over Layers comes here
const LY_FIND_FROM = 16;
const lyFind = mk('input', { type: 'search', className: 'ly-find', placeholder: 'Find a layer', spellcheck: false, hidden: true, title: 'Find a layer by its name or its words (Ctrl F over Layers). Enter selects the first, Esc clears' });
lyFind.setAttribute('aria-label', 'Find a layer');
lyList.before(lyFind);
const lyHas = t => String(t || '').toLowerCase().includes(lyQ), lyFound = l => lyHas(l.name) || (l.kind === 'text' && lyHas(l.text));
function lyFindSync() {
  const show = font.design.layers.length >= LY_FIND_FROM || lyFind === document.activeElement;
  if (lyFind.hidden === show) lyFind.hidden = !show;
  if (!show && lyQ) lyQ = lyFind.value = '';
}
function lyFindSet(q) {
  if (q === lyQ) return;
  lyQ = q; lyList.scrollTop = 0; lyInView = q ? currentLayer().id : null;      // (emptied: the list goes to the layer selected)
  renderLayers();
}
lyFind.addEventListener('input', () => lyFindSet(lyFind.value.trim().toLowerCase()));
lyFind.addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); if (lyFind.value) { lyFind.value = ''; lyFindSet(''); } else lyFind.blur(); }
  else if (e.key === 'Enter') { e.preventDefault(); (lyList.querySelector('.ly-row') || lyList.querySelector('.ly-grp, .ly-frame'))?.click(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); lyList.querySelector('.ly-name, .ly-frame')?.focus(); }
});
lyFind.addEventListener('blur', () => { if (!lyQ) lyFindSync(); });
addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'f' || !designing() || !layout.layers.open) return;
  const p = $('#p-layers');
  if (!p.matches(':hover') && !p.contains(document.activeElement)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  lyFind.hidden = false; lyFind.focus(); lyFind.select();
}, true);

/* ----- clipping masks in the list ----- */
// which layer (or group) each clipped layer shows inside, as drawItems draws them (app-design.js): at each level of the
// tree the clip layers right above a layer or group show only inside it (never inside an adjustment layer); a clip layer
// with nothing under it at its level is drawn plain, so it is not in the map. Values: a layer, or a tree group { g, items }
function clipBases() {
  const of = new Map();
  const walk = items => {
    for (let i = 0; i < items.length;) {
      const base = items[i];
      let j = i + 1;
      while (j < items.length && items[j].clip && !base.adjust) of.set(items[j++].id, base);
      if (base.items) walk(base.items);
      i = j;
    }
  };
  walk(layerTree());
  return of;
}
const clipKey = b => (b.items ? 'g' + b.g.id : b.id);
// the visible layers clipped to layer l, bottom first
const clipsOf = l => { const out = []; for (const [id, b] of clipBases()) if (b === l) { const x = layerById(id); if (x && x.visible) out.push(x); } return out; };
// each clipping set's colour, picked by its base's id so it stays the same from one look to the next: its box, bracket and the
// base's glow
const CLIP_COLORS = ['#0d99ff', '#a259ff', '#ff7262', '#14ae5c', '#ffb020', '#1bc4c4', '#f24ea0', '#8f9cff'];
const clipHue = key => { let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % CLIP_COLORS.length; };
// each set sits in a box of its colour (the clipped rows, then the base at its foot, lit by a glow of the colour), and inside it
// Photoshop's marks, drawn as a bracket: each clipped row is set in, a hook runs from its thumbnail into a line that goes down
// the clipped rows and ends in an arrow on the base's thumbnail; the base's name is underlined. The whole set is tinted while
// one of it is the current layer, and lit while the pointer is on one of its rows (lyClipHover). Tooltips say it in words
function lyClipMarks(rows, cur) {
  const of = clipBases(), ls = font.design.layers, count = new Map(), hue = new Map();
  let lastHue = -1;
  if (lyList.dataset.cliphover !== '') lyList.dataset.cliphover = '';      // (rows rebuilt: the next pointer move lights them again)
  for (const b of of.values()) count.set(clipKey(b), (count.get(clipKey(b)) || 0) + 1);
  const g = typeof currentGroup === 'function' && currentGroup();
  const curKey = g ? (count.has('g' + g.id) ? 'g' + g.id : null) : cur && (of.has(cur.id) ? clipKey(of.get(cur.id)) : count.has(cur.id) ? cur.id : null);
  for (const row of rows) {
    const id = row.dataset && row.dataset.id, gid = row.dataset && row.dataset.group;
    if (!id && !gid) continue;
    const key = id || 'g' + gid, base = id && of.get(id), n = count.get(key) || 0, set = base ? clipKey(base) : n ? key : '';
    row.classList.toggle('clip', !!base);
    row.classList.toggle('clip-base', n > 0);
    row.classList.toggle('clip-set', !!curKey && set === curKey);
    if (set) row.dataset.clipset = set; else delete row.dataset.clipset;
    if (set && !hue.has(set)) { let h = clipHue(set); if (h === lastHue) h = (h + 1) % CLIP_COLORS.length; hue.set(set, lastHue = h); }      // (two sets one above the other never share a colour)
    if (set) row.style.setProperty('--cc', CLIP_COLORS[hue.get(set)]); else row.style.removeProperty('--cc');
    const name = row.querySelector(':scope > .ly-name'), baseName = base && (base.items ? base.g.name : base.name);
    if (name) {
      if (name.dataset.t === undefined) name.dataset.t = name.title;
      const t = n ? `Clipping base: the ${n} layer${n > 1 ? 's' : ''} above with the arrow show${n > 1 ? '' : 's'} only inside it · ${name.dataset.t}` : base ? `Clipped to “${baseName}”: shows only inside it (Ctrl Alt G releases) · ${name.dataset.t}` : name.dataset.t;
      if (name.title !== t) name.title = t;
    }
    let cm = row.querySelector(':scope > .ly-cm');
    row.classList.remove('clip-top');
    if (!base) { if (cm) cm.remove(); continue; }
    if (!cm) { cm = mk('span', { className: 'ly-cm', innerHTML: '<i></i>' }); (row.querySelector(':scope > .ly-thumb') || name)?.before(cm); }
    const i = ls.findIndex(x => x.id === id), below = ls[i - 1], above = ls[i + 1];
    cm.classList.toggle('end', !(below && of.get(below.id) === base));
    cm.classList.toggle('top', !(above && of.get(above.id) === base));
    row.classList.toggle('clip-top', cm.classList.contains('top'));      // (the box round the set starts here)
    cm.title = `Clipped to “${baseName}”: shows only inside it`;
  }
}
// the pointer on a row of a clipping set: all of its rows lit, so the base and what is clipped to it are seen together
function lyClipHover(e) {
  const row = e.type === 'pointerleave' ? null : e.target.closest && e.target.closest('[data-clipset]'), key = row ? row.dataset.clipset : '';
  if (lyList.dataset.cliphover === key) return;
  lyList.dataset.cliphover = key;
  for (const r of lyList.querySelectorAll('.clip-hover')) r.classList.remove('clip-hover');
  if (key) for (const r of lyList.querySelectorAll('[data-clipset]')) if (r.dataset.clipset === key) r.classList.add('clip-hover');
}
lyList.addEventListener('pointerover', lyClipHover);
lyList.addEventListener('pointerleave', lyClipHover);

// one layer's row, built once and kept while the layer shows the same (rowFresh)
function layerRow(l) {
  const row = document.createElement('div'), cur = currentLayer();
  row.dataset.id = l.id;
  row.draggable = true;
  const eye = document.createElement('button');
  eye.className = 'ly-btn ly-eye'; eye.innerHTML = lyIcon(l.visible ? 'eye' : 'eyeOff'); eye.title = (l.visible ? 'Hide' : 'Show') + ' (Ctrl: zoom to it)';
  // a press on an eye starts a sweep: every row the pointer then crosses is shown or hidden like the first (one undo step);
  // Ctrl + click (or Ctrl + Enter on it) brings the layer into view instead
  eye.addEventListener('pointerdown', ev => { if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); if (ev.ctrlKey || ev.metaKey) return zoomToLayer(layerById(l.id)); lySweep('visible', row); });
  eye.onclick = ev => { ev.stopPropagation(); if (ev.detail) return; if (ev.ctrlKey || ev.metaKey) return zoomToLayer(layerById(l.id)); setLayer(l.id, { visible: !l.visible }); };      // (from the keyboard; a mouse press is the sweep's)
  const name = document.createElement('span');
  name.className = 'ly-name'; name.dir = 'auto'; name.textContent = l.name;      // (an Arabic or Hebrew name was cut at its start, not at its end)
  name.title = l.name + ' · ' + kindHook(l, 'title') + ' (double-click to rename; Shift or Ctrl + click selects several)';
  name.ondblclick = ev => { ev.stopPropagation(); renameLayer(l, name); };
  // from the keyboard: the name is the row's button. Enter / Space selects, F2 renames, Up / Down step between layers, the menu key opens the layer menu
  name.tabIndex = 0; name.setAttribute('role', 'button'); name.setAttribute('aria-pressed', l === cur ? 'true' : 'false');
  name.setAttribute('aria-label', l.name + ', ' + name.title.split(' (')[0].toLowerCase() + (l.visible ? '' : ', hidden') + (l.locked ? ', locked' : ''));
  name.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); row.click(); }
    else if (ev.key === 'F2') { ev.preventDefault(); ev.stopPropagation(); renameLayer(l, name); }
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault(); ev.stopPropagation(); lyStep(name, ev.key === 'ArrowDown');
    }
  });
  const thumb = layerThumb(l, row);
  row.append(eye, thumb, ...(l.userMask ? [lmThumb(l)] : []), name);
  // a text layer's thumbnail (Photoshop's T): a click selects the layer like the rest of the row; a double-click starts
  // typing in it with all its text selected
  if (l.kind === 'text') {
    thumb.title = 'Double-click to select all its text';
    thumb.ondblclick = ev => {
      ev.stopPropagation();
      const t = layerById(l.id);
      if (!t) return;
      if (t.locked) return toast(`“${t.name}” is locked: unlock it in Layers to edit it`);
      if (tool !== 'text') setTool('text');
      selectLayer(t.id);
      if (textEd && textEd.l === t) { textEd.ta.focus(); textEd.ta.select(); } else editText(t, false);
    };
  }
  if (l.kind === 'media' && l.media.type !== 'image') {
    const play = document.createElement('button');
    play.className = 'ly-btn ly-play'; play.innerHTML = lyIcon(l.paused ? 'play' : 'pause'); play.title = l.paused ? 'Play' : 'Pause';
    play.onclick = ev => { ev.stopPropagation(); setLayer(l.id, { paused: !l.paused }, false); };
    row.append(play);
  }
  // on the row itself: fx when the layer has effects (a click shows them), and its opacity (drag it sideways)
  if (lyHasFx(l)) {
    const fx = mk('button', { className: 'ly-fx', type: 'button', textContent: 'fx', title: 'This layer has effects: click to open its Layer Style (F)' });
    fx.onclick = ev => {                 // (where its styles are: a first one set by F on the drawing itself is an element's, not the layer's)
      ev.stopPropagation(); selectLayer(l.id);
      const f = layerFx(l), kind = f.element.length && !f.layer.length ? 'element' : 'layer';
      openFx({ kind, layer: l }, f[kind].length ? f[kind][0].type : undefined);
    };
    row.append(fx);
  }
  const op = mk('span', { className: 'ly-op' + (l.opacity < 0.995 ? ' set' : ''), textContent: Math.round(l.opacity * 100) + '%', title: 'Opacity: drag left or right' });
  op.addEventListener('click', ev => { if (op.classList.contains('slid')) ev.stopPropagation(); });      // (a plain click on it takes the layer, as on the rest of the row)
  op.addEventListener('pointerdown', ev => {
    if (ev.button) return;
    ev.preventDefault(); ev.stopPropagation();
    const x0 = ev.clientX, o0 = l.opacity;
    op.classList.remove('slid');
    const move = e2 => { if (!op.classList.contains('slid') && Math.abs(e2.clientX - x0) < 3) return; op.classList.add('slid'); propStart(); l.opacity = clamp(Math.round((o0 + (e2.clientX - x0) / 120) * 100) / 100, 0, 1); op.textContent = Math.round(l.opacity * 100) + '%'; op.classList.toggle('set', l.opacity < 0.995); draw(); };
    const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); document.body.classList.remove('scrubbing'); if (l.opacity !== o0) propEnd(); };
    document.body.classList.add('scrubbing');
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
  });
  row.append(op);
  // (no duplicate / delete buttons on the row: Delete deletes the selected layer, Duplicate is in its right-click menu)
  const lock = document.createElement('button');
  lock.className = 'ly-btn ly-lock' + (l.locked ? ' locked' : ''); lock.innerHTML = lyIcon(l.locked ? 'lock' : 'unlock'); lock.title = l.locked ? 'Unlock' : 'Lock';
  lock.onclick = ev => { ev.stopPropagation(); if (!ev.detail) setLayer(l.id, { locked: !l.locked }); };
  lySweepOn(lock, 'locked', row);
  row.append(lock);
  row.onclick = () => {
    if (isBox(l)) moveToolFor();
    else if (tool === 'move' && toolBeforeMove) setTool(toolBeforeMove);      // back to drawing on a drawing layer
    selectLayer(l.id);
  };
  row.oncontextmenu = ev => { ev.preventDefault(); selectLayer(l.id); layerMenu(ev.clientX, ev.clientY); };
  row.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/x-typegen-layer', l.id); ev.dataTransfer.effectAllowed = 'move'; row.classList.add('dragging'); });
  row.addEventListener('dragend', () => row.classList.remove('dragging'));
  row.addEventListener('dragover', ev => {
    if (![...ev.dataTransfer.types].includes('text/x-typegen-layer')) return;
    ev.preventDefault();
    const r = row.getBoundingClientRect(), above = ev.clientY < r.top + r.height / 2;
    row.classList.toggle('drop-above', above); row.classList.toggle('drop-below', !above);
  });
  row.addEventListener('dragleave', () => row.classList.remove('drop-above', 'drop-below'));
  row.addEventListener('drop', ev => {
    const id = ev.dataTransfer.getData('text/x-typegen-layer');
    if (!id) return;
    ev.preventDefault(); ev.stopPropagation();
    const r = row.getBoundingClientRect(), above = ev.clientY < r.top + r.height / 2;
    const on = layerById(l.id);
    if (on) lyDrop(id, on.group || null, on, above);      // (next to that layer, in the group it is in: app-groups.js)
  });
  row._key = rowKey(l);
  return row;
}

// an artboard's row in the Layers panel: its name and size; a click (or Enter) selects the board
const boardRowsUsed = new Set();      // (rows handed out in this render)
const boardRowOf = new WeakMap();      // artboard -> its row, kept while its name, size and selection stay
function boardRow(b) {
  const [pw0, ph0] = boardPx(b), key = [b.name, pw0, ph0, selBoard() === b, b.color || '', !!b.folded, boardKids(b.id).length > 0].join(''), had = boardRowOf.get(b);
  if (had && had._key === key && !boardRowsUsed.has(had)) { boardRowsUsed.add(had); return had; }      // (a row is handed out once a render; boardsTogether keeps a board's layers in one run)
  const row = boardRowBuild(b);
  row._key = key; boardRowOf.set(b, row); boardRowsUsed.add(row);
  return row;
}
function boardRowBuild(b) {
  const [pw, ph] = boardPx(b), row = mk('div', { className: 'ly-frame' + (selBoard() === b ? ' on' : ''), title: b.name + ': artboard (click to select it, double-click to rename)', tabIndex: 0 });
  row.dataset.board = b.id; row.setAttribute('role', 'button');
  if (boardColor(b)) { row.classList.add('tagged'); row.style.setProperty('--bc', boardColor(b)); }
  // its layers folded away and back, as a group's (Alt: every artboard)
  const has = boardKids(b.id).length > 0, fold = mk('button', { className: 'ly-btn ly-fold' + (b.folded ? '' : ' open'), type: 'button', title: (b.folded ? 'Unfold' : 'Fold') + ' the artboard (Alt: all of them)', innerHTML: `<svg viewBox="0 0 16 16">${GR_CARET}</svg>` });
  fold.style.visibility = has ? '' : 'hidden';
  fold.onclick = ev => { ev.stopPropagation(); boardFold(b, !b.folded, ev.altKey); };
  const name = mk('span', { className: 'ly-frame-name', dir: 'auto', textContent: b.name });
  row.append(fold, mk('span', { className: 'ly-frame-ico', innerHTML: '<svg viewBox="0 0 16 16"><path d="M4.5 1.5v13M11.5 1.5v13M1.5 4.5h13M1.5 11.5h13"/></svg>' }),
    name, mk('span', { className: 'ly-frame-size', textContent: pw + ' × ' + ph }));
  const pick = () => { if (tool !== 'board' && tool !== 'move') setTool('move'); selectBoard(b.id); renderLayers(); };
  row.onclick = pick;
  row.ondblclick = ev => { if (ev.target.closest('button')) return; ev.stopPropagation(); boardRename(b); };
  row.oncontextmenu = ev => { ev.preventDefault(); pick(); boardColorMenu(b, ev.clientX, ev.clientY); };      // (right-click: its colour label)
  row.addEventListener('keydown', ev => {
    if (ev.target !== row) return;
    const k = ev.key;
    if (!['Enter', ' ', 'F2', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) return;
    ev.preventDefault(); ev.stopPropagation();
    if (k === 'F2') boardRename(b);
    else if (k === 'ArrowUp' || k === 'ArrowDown') lyStep(row, k === 'ArrowDown');
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { boardFold(b, k === 'ArrowLeft'); lyList.querySelector(`.ly-frame[data-board="${b.id}"]`)?.focus(); }
    else pick();
  });
  // a layer or a group dropped on it: onto the artboard, over what is there (app-groups.js)
  row.addEventListener('dragover', ev => { if (![...ev.dataTransfer.types].includes('text/x-typegen-layer')) return; ev.preventDefault(); row.classList.add('drop-in'); lyRestOn(b.folded && boardById(b.id) === b ? b.id : null, () => { if (boardById(b.id) === b) boardFold(b, false); }); });
  row.addEventListener('dragleave', () => { row.classList.remove('drop-in'); lyRestOn(null); });
  row.addEventListener('drop', ev => {
    const id = ev.dataTransfer.getData('text/x-typegen-layer'), bd = boardById(b.id);
    row.classList.remove('drop-in');
    if (!id || !bd) return;
    ev.preventDefault(); ev.stopPropagation();
    lyDrop(id, null, boardKids(bd.id).pop() || null, true, bd);
  });
  return row;
}
function boardFold(b, to, all) { for (const x of all ? boardList() : [b]) if (to) x.folded = true; else delete x.folded; renderLayers(); scheduleSave(); }
function boardRename(b) {
  if (!layout.layers.open) togglePanel('layers', true);
  renderLayers();
  const row = lyList.querySelector(`.ly-frame[data-board="${b.id}"]`), el = row && row.querySelector('.ly-frame-name');
  if (!el) return;
  row.scrollIntoView({ block: 'nearest' });
  const input = mk('input', { className: 'ly-rename', dir: 'auto', value: b.name, maxLength: 40 });
  input.setAttribute('aria-label', 'Artboard name');
  el.replaceWith(input); input.focus(); input.select();
  let done = false;
  const finish = keep => { if (done) return; done = true; const v = input.value.trim(), now = boardById(b.id); if (input.isConnected) input.replaceWith(el); if (keep && v && now && v !== now.name) setBoard(now, { name: v }); renderLayers(); };
  input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') finish(true); if (ev.key === 'Escape') finish(false); });
  input.addEventListener('blur', () => finish(true));
  for (const t of ['click', 'dblclick']) input.addEventListener(t, ev => ev.stopPropagation());
}
// Up / Down from a row's name to the next: layers, groups and artboards
function lyStep(from, down) {
  const all = [...lyList.querySelectorAll('.ly-name, .ly-frame')], to = all[all.indexOf(from) + (down ? 1 : -1)];
  if (to) to.focus();
}
// the selected layer is out of sight in a folded group or artboard: that row says so
function lyHolds(cur) {
  const row = cur && !selBoard() && lyHid(cur) ? lyRowFor(cur) : null;
  for (const r of lyList.querySelectorAll('.holds')) if (r !== row) r.classList.remove('holds');
  if (row) row.classList.add('holds');
}

// the selection changed, the layers did not: move the highlight on the rows that are there, refresh what follows the
// selection (Properties, Colours, the text bar, Material). false: the rows do not match the layers (build them instead)
function syncLayerSelection() {
  if (!designing() || !layout.layers.open) return false;
  for (const r of lyList.querySelectorAll('.ly-frame')) r.classList.toggle('on', !!selBoard() && selBoard().id === r.dataset.board);
  for (const r of lyList.querySelectorAll('.ly-grp')) { const on = !!currentGroup() && currentGroup().id === r.dataset.group; r.classList.toggle('on', on); r.querySelector('.ly-name')?.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  const rows = [...lyList.querySelectorAll('.ly-row')], ls = lyShown();
  if (rows.length !== ls.length || rows.some((r, i) => r.dataset.id !== ls[ls.length - 1 - i].id)) return false;
  renderLyTop(); syncTfBar();
  const cur = currentLayer();
  for (const r of rows) {
    const l = layerById(r.dataset.id);
    r.classList.toggle('on', l === cur);
    r.querySelector('.ly-name')?.setAttribute('aria-pressed', l === cur ? 'true' : 'false');
    r.classList.toggle('ink-active', l.kind === 'ink' && !l.adjust && l.id === font.design.active && l !== cur);
  }
  lyHolds(cur); lyScrollTo(cur);
  if (layout.props.open) renderProps();
  renderColours(); syncTextBar();
  if (layout.material.open) syncMaterial();
  return true;
}
// Eyes or locks in one stroke: press one and drag over the other rows; each one crossed, a layer or a group, is shown or
// hidden, locked or unlocked like the first. key: 'visible' | 'locked'
function lySweep(key, row0) {
  const val = o => (o.kind || key === 'visible' ? !!o[key] : groupLayers(o.id).every(l => l.locked)), of = row => (row.dataset.id ? layerById(row.dataset.id) : groupById(row.dataset.group));
  const first = of(row0);
  if (!first) return;
  const want = !val(first), done = new Set(), many = key === 'locked' && first.kind && msIds().includes(first.id) ? msLayers() : null;      // (one of several selected: the lock is for all of them)
  checkpoint();
  const put = (o, row) => {
    if (done.has(o.id)) return;
    done.add(o.id);
    if (val(o) === want) return;
    if (!o.kind) { if (key === 'visible') groupShow(o, want); else for (const l of groupLayers(o.id)) l.locked = want; }
    else o[key] = want;
    if (!o.kind || many) { renderLayers(); draw(); return; }      // (its layers' rows change too)
    if (row && key === 'visible') { row.classList.toggle('off', !want); const eye = row.querySelector('.ly-eye'); if (eye) { eye.innerHTML = lyIcon(want ? 'eye' : 'eyeOff'); eye.title = (want ? 'Hide' : 'Show') + ' (Ctrl: zoom to it)'; } }
    if (row && key === 'locked') { const b = row.querySelector('.ly-lock'); if (b) { b.innerHTML = lyIcon(want ? 'lock' : 'unlock'); b.title = want ? 'Unlock' : 'Lock'; b.classList.toggle('locked', want); } }
    draw();
  };
  if (many) for (const l of many) { l.locked = want; done.add(l.id); }
  if (many) { renderLayers(); draw(); } else put(first, row0);
  const move = e => { const row = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#layerList .ly-row, #layerList .ly-grp'), o = row && of(row); if (o) put(o, row); };
  const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); renderLayers(); scheduleSave(); };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}
function lySweepOn(b, key, row) { b.addEventListener('pointerdown', ev => { if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); lySweep(key, row); }); }
function renameLayer(l, el) {
  const input = document.createElement('input');
  input.className = 'ly-rename'; input.dir = 'auto'; input.value = l.name; input.maxLength = 40; input.setAttribute('aria-label', 'Layer name');
  const row = el.closest('.ly-row'), canDrag = row && row.draggable;
  if (row) row.draggable = false;                            // (a drag in the box selects text, not the row)
  el.replaceWith(input);
  input.focus(); input.select();
  let done = false;
  const finish = keep => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    // the name goes back before the panel redraws: a row that still holds the box counts as fresh and would be kept as it is
    if (input.isConnected) input.replaceWith(el);
    if (row) row.draggable = canDrag;
    if (keep && v && v !== l.name) setLayer(l.id, { name: v }); else renderLayers();
  };
  input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') finish(true); if (ev.key === 'Escape') finish(false); });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', ev => ev.stopPropagation());
}
// Rename from a menu, or F2: the selected layer's or group's name in its row, the Layers window and the groups round it opened for it
function renameSel() {
  if (selBoard()) return boardRename(selBoard());
  const g = currentGroup(), l = currentLayer(), up = groupById(g ? g.parent : l.group), bd = boardOf(l);
  if (!layout.layers.open) togglePanel('layers', true);
  if (bd) delete bd.folded;
  if (up) for (const x of groupChain(up)) x.open = true;
  renderLayers();
  const row = [...lyList.querySelectorAll('.ly-row, .ly-grp')].find(r => g ? r.dataset.group === g.id : r.dataset.id === l.id), name = row && row.querySelector('.ly-name');
  if (!name) return;
  row.scrollIntoView({ block: 'nearest' });
  if (g) groupRename(g, name); else renameLayer(l, name);
}

$('#lyAdd').onclick = addInkLayer;
$('#lyPlace').onclick = () => $('#mediaIn').click();
// what is used now and then sits one step away: the ⋯ button and a right-click on a row
// One layer has the rows several have, in the same order (name and copy, group, show and lock, mask, arrange, style), then what
// only it can do, then the new ones. (It had a list of its own: 22 rows with New on top, Hide and Lock far apart, no Group, no mask)
function layerMenu(x, y) {
  const l = currentLayer(), bd = boardOf(l), have = new Set(), rows = layerMenuItems(true);
  for (const it of rows) if (it.label) have.add(it.label);
  if (bd) rows.splice(rows.findIndex(it => /clipping mask$/.test(it.label)) + 1, 0, { label: `Keep on “${bd.name}”`, checked: !!l.pin, run: () => setLayer(l.id, { pin: l.pin ? undefined : true }) });      // (wherever its middle is: app-boards.js)
  openPop([
    ...rows,
    ...[mediaReplaceRow(l),             // (another picture in its place: app-media.js)
      ...inkVecRow(l), pathRow([l]),    // (Convert to vector shape, to path: app-vector.js)
      { label: 'Copy as SVG', run: () => copySVG(l) },
      ...bsRows(l).map(it => it && { ...it, fold: 'Brush shape' }),      // (Save as brush shape, Make a brush from this shape: app-brushshape.js)
      ...(typeof tzLookRows === 'function' ? tzLookRows(l) : []),      // (a Tatreez piece's look: Chart / Stitched, app-tatreez.js)
      ...(typeof tzChartRows === 'function' ? tzChartRows(l, 'Export ') : []),      // (a Tatreez piece's stitch chart: app-tatreez-chart.js)
    ].filter(it => it && !have.has(it.label)),
    'sep',
    { label: 'New drawing layer', fold: 'New', run: addInkLayer },
    { label: 'New text', fold: 'New', kbd: 'T', run: () => setTool('text') },
    { label: 'Place image, GIF or video…', fold: 'New', run: () => $('#mediaIn').click() },
  ].filter(Boolean), x, y, false, 'layerMenu');
}
$('#lyMore').onclick = e => { if (justClosed('layerMenu')) return; const r = e.currentTarget.getBoundingClientRect(); layerMenu(r.right - 220, r.bottom + 4); };

/* ----- the selected layer's properties: icon tabs (layer, effects, adjust, transform, canvas), icon rows ----- */
// Built again with the rows (renderLayers). Every label is an icon with its word as the tooltip; every switch is an
// icon toggle. A slider or colour drag makes one undo step at its start and saves at its end.
const lyProps = $('#lyProps');
const PI = {                            // property icons, 16 x 16, drawn like the toolbar's
  tatreez: '<path d="M3 3l10 10M13 3L3 13"/>',
  look: '<circle cx="6" cy="8" r="4"/><circle cx="10" cy="8" r="4"/>',
  fx: '<path d="M8 2l1.3 3.7L13 7l-3.7 1.3L8 12l-1.3-3.7L3 7l3.7-1.3z"/>',
  adj: '<path d="M2.5 5h11M2.5 11h11"/><circle cx="6" cy="5" r="1.7" fill="var(--panel)"/><circle cx="10.5" cy="11" r="1.7" fill="var(--panel)"/>',
  tf: '<path d="M8 2v12M2 8h12M6.3 3.7L8 2l1.7 1.7M6.3 12.3L8 14l1.7-1.7M3.7 6.3L2 8l1.7 1.7M12.3 6.3L14 8l-1.7 1.7"/>',
  canvas: '<path d="M5 2v12M11 2v12M2 5h12M2 11h12"/>',
  colour: '<path d="M8 2.2c2.4 3 4 5.1 4 7.1a4 4 0 01-8 0c0-2 1.6-4.1 4-7.1z"/>',
  blend: '<circle cx="6" cy="8" r="4"/><circle cx="10" cy="8" r="4"/>',
  clip: '<path d="M5 2.5v5.5a2 2 0 002 2h5.5"/><path d="M10 7.5l2.5 2.5-2.5 2.5"/>',
  shadow: '<rect x="2.5" y="2.5" width="8" height="8" rx="1.5"/><path d="M13 5.5v7a.5.5 0 01-.5.5h-7" stroke-width="2.2" opacity=".5"/>',
  outline: '<rect x="4" y="4" width="8" height="8" rx="2"/><rect x="1.5" y="1.5" width="13" height="13" rx="3.5" stroke-dasharray="2 1.6"/>',
  opacity: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 010 11z" fill="currentColor" stroke="none"/>',
  blur: '<circle cx="8" cy="8" r="2" fill="currentColor"/><circle cx="8" cy="8" r="4.3" opacity=".55"/><circle cx="8" cy="8" r="6.3" opacity=".25"/>',
  offx: '<path d="M2.5 8h11M10.5 5l3 3-3 3"/>',
  offy: '<path d="M8 2.5v11M5 10.5l3 3 3-3"/>',
  width: '<path d="M3 4h10" stroke-width="1"/><path d="M3 8h10" stroke-width="2"/><path d="M3 12.3h10" stroke-width="3"/>',
  brightness: '<circle cx="8" cy="8" r="2.7"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/>',
  contrast: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 000 11z" fill="currentColor" stroke="none"/>',
  saturate: '<path d="M8 2.2c2.4 3 4 5.1 4 7.1a4 4 0 01-8 0c0-2 1.6-4.1 4-7.1z"/><path d="M4 9.3h8a4 4 0 01-8 0z" fill="currentColor" stroke="none"/>',
  hue: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5V8l4.2 3.6M8 8l-4.6 3"/>',
  grayscale: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 010 11z" fill="currentColor" opacity=".45" stroke="none"/>',
  invert: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M3 13L13 3v10z" fill="currentColor" stroke="none"/>',
  reset: '<path d="M3 8a5 5 0 105-5H5.5"/><path d="M7 1.5L5.2 3 7 4.5"/>',
  depth: '<path d="M2.5 11.5L8 14l5.5-2.5M2.5 8L8 10.5 13.5 8"/><path d="M2.5 4.5L8 2l5.5 2.5L8 7z"/>',
  cancel: '<path d="M4 4l8 8M12 4l-8 8"/>',
  light: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/>',
  split: '<path d="M2.5 10L8 12.5l5.5-2.5L8 7.5z"/><path d="M2.5 5.5L8 8l5.5-2.5L8 3z" stroke-dasharray="1.6 1.4"/>',
  link: '<path d="M6.5 9.5l3-3"/><path d="M7 4.8l1-1a2.5 2.5 0 013.5 3.5l-1 1M9 11.2l-1 1a2.5 2.5 0 01-3.5-3.5l1-1"/>',
  flipx: '<path d="M8 2v12" stroke-dasharray="1.5 1.5"/><path d="M6 4L2.5 11.5H6zM10 4l3.5 7.5H10z"/>',
  flipy: '<path d="M2 8h12" stroke-dasharray="1.5 1.5"/><path d="M4 6l7.5-3.5V6zM4 10l7.5 3.5V10z"/>',
  actual: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5.8 6.2v4.3M10.2 6.2v4.3M8 7.3h.01M8 9.6h.01" stroke-width="1.6"/>',
  bg: '<path d="M3 8.5L7.5 4l5 5L8 13.5z"/><path d="M6 2.5L7.5 4"/><path d="M13.5 10.6c.8 1.2.8 2.2 0 2.5-.8-.3-.8-1.3 0-2.5z" fill="currentColor"/>',
  clear: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><path d="M2.5 2.5h3.7v3.7H2.5zM9.8 2.5h3.7v3.7H9.8zM6.2 6.2h3.6v3.6H6.2zM2.5 9.8h3.7v3.7H2.5zM9.8 9.8h3.7v3.7H9.8z" fill="currentColor" stroke="none" opacity=".55"/>',
  rulers: '<path d="M2 11.5L11.5 2 14 4.5 4.5 14z"/><path d="M5.2 8.3l1.3 1.3M7.2 6.3l1.3 1.3M9.2 4.3l1.3 1.3"/>',
  snap: '<path d="M4 2.5v5.5a4 4 0 008 0V2.5"/><path d="M4 5h2.4M9.6 5H12M6.4 2.5v5.5a1.6 1.6 0 003.2 0V2.5"/>',
  bend: '<circle cx="8" cy="8" r="5.5"/><path d="M2.5 6c2-1 3.5-1.2 5.5-1.2S11.5 5 13.5 6M2.5 10c2 1 3.5 1.2 5.5 1.2s3.5-.2 5.5-1.2"/>',      // (liquid's distortion: lines bent through a lens)
  lightdir: '<circle cx="4.5" cy="4.5" r="2"/><path d="M4.5 1v.8M1 4.5h.8M7.5 7.5L13 13M13 13v-3.2M13 13H9.8"/>',      // (where the light comes from: a sun and its ray)
  film: '<path d="M2.5 12a5.5 5.5 0 0111 0"/><path d="M4.5 12a3.5 3.5 0 017 0"/><path d="M6.5 12a1.5 1.5 0 013 0"/>',      // (thin film: rainbow arcs)
};
const shortName = t => t.split(/[:(]|, in /)[0].trim().replace(/^./, c => c.toUpperCase());      // (whole: 'Shadow colour' cut to 'Colour' said nothing under a highlight's colour)
const pIcon = (name, title) => { const e = mk('span', { className: 'ly-ico', title, innerHTML: `<svg viewBox="0 0 16 16">${PI[name]}</svg>` }); e.dataset.label = shortName(title); return e; };
// Properties holds only what belongs to the selected layer and is nowhere else: its type settings and its effects. Blend,
// opacity and clipping are at the top of Layers; position and size are in the options bar (Move tool); colours are in Colours;
// rulers and snapping are in the View menu.
const LY_SECTIONS = [['type', 'Type: font, size, style, spacing, paragraph, dynamic text'], ['letters', 'Letters: scatter, echo, texture, mask'], ['tatreez', 'Tatreez: look, cloth and thread']];      // (effects: the Layer Style window, app-fx.js)
// folded sections: what was folded or opened by hand is kept in this browser; a file's own start (add, as it loads) gives way to it
const FOLD_KEY = 'typegen.props.folds.v1', foldKeep = !/[?&]regress\b/.test(location.search);
let foldBy = {}, foldReady = false;
try { if (foldKeep) foldBy = JSON.parse(localStorage.getItem(FOLD_KEY)) || {}; } catch (e) { /* storage off */ }
const lyFolded = new (class extends Set {
  put(k, on) { if (!foldReady) return k in foldBy ? foldBy[k] : on; if (this.has(k) !== on) { foldBy[k] = on; if (foldKeep) try { localStorage.setItem(FOLD_KEY, JSON.stringify(foldBy)); } catch (e) { /* storage off */ } } return on; }
  add(k) { return this.put(k, true) ? super.add(k) : this; }
  delete(k) { return this.put(k, false) ? false : super.delete(k); }
})();
for (const k of ['canvas', 'letters', ...Object.keys(foldBy)]) lyFolded.add(k);      // (the canvas settings, a text's letters: a step away)
document.addEventListener('DOMContentLoaded', () => { foldReady = true; });
let propGesture = false;
let propStep = 0;                       // (histN of the step a gesture took; 0: none)
const propStart = () => { if (!propGesture) { propGesture = true; const n = histN; checkpoint(); textEdgeHold(); propStep = histN > n ? histN : 0; if (typeof cueProps === 'function') cueProps(); } };      // (cueProps: the layers it changes lit, app-cues-tools.js)
const propEnd = () => {
  if (propGesture) textEdgeKeep();
  if (propGesture && propStep && propStep === histN && stepSame()) { stepBack(); }      // (dragged away and back, or against its end: nothing to undo)
  propGesture = false; propStep = 0; scheduleSave(); layersSoon();
};
// (a number typed as it already was, or typed and typed back: the browser reports no change, so the step was never closed, and
// the next setting changed got none of its own)
addEventListener('blur', e => { if (propGesture && e.target && e.target.type === 'number') propEnd(); }, true);
const propDone = () => { draw(); scheduleSave(); renderLayers(); };
function mk(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }
// (a switch named like its row says the name once: `solo`, the whole row is the switch)
const pRow = (icon, title, ...controls) => { const all = controls.filter(Boolean), one = all.length === 1 && all[0].matches?.('.ly-tog[aria-pressed]') && all[0].dataset.label === shortName(title); return mk('div', { className: 'ly-prow' + (one ? ' solo' : '') }, pIcon(icon, title), ...all); };
// limit: called after each change, puts the settings back inside what a file keeps → true when it had to (a number typed past
// it showed until the first undo or the next start, then sprang back)
let modifierFields = false, modifierLimit = null;
function withModifierFields(build, limit = modifierLimit) {
  const previous = modifierFields, was = modifierLimit;
  modifierFields = true; modifierLimit = limit;
  try { return build(); } finally { modifierFields = previous; modifierLimit = was; }
}
// the numbers of now held to those of kept (the same settings as the loader reads them back) → true if one moved
function holdTo(now, kept) {
  let hit = false;
  if (now && kept) for (const k of Object.keys(now)) {
    const a = now[k], b = kept[k];
    if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > 1e-3 * Math.max(1, Math.abs(b))) { now[k] = b; hit = true; } }
    else if (a && b && typeof a === 'object' && typeof b === 'object' && holdTo(a, b)) hit = true;
  }
  return hit;
}
// what a double-click on a setting's name puts it back to (app-scrub.js): a number of its own, or, for the settings of a
// modifier or a style, what it was added with: s is given those numbers for a moment and asked (its choices stay as they are)
let settingStart = null;
function withStart(s, fresh, build) {
  const put = (o, from) => { for (const k of Object.keys({ ...o, ...from })) { const a = o[k], b = from[k]; if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) put(a, b); else if (typeof a === 'number' || (a === undefined && typeof b === 'number')) { if (typeof b === 'number') o[k] = b; else delete o[k]; } } };
  const was = settingStart;
  settingStart = get => { const kept = JSON.parse(JSON.stringify(s)); put(s, fresh()); try { return get(); } finally { put(s, kept); } };
  try { return build(); } finally { settingStart = was; }
}
function pSlider(icon, title, min, max, step, get, set, fmt = v => String(v), start) {
  // Modifier controls use a number input so the old slider's maximum never limits entry or scrubbing.
  const numeric = modifierFields, limit = numeric && modifierLimit;
  const input = mk('input', { type: numeric ? 'number' : 'range', step, title }), out = mk('output', { textContent: fmt(get()) });
  if (Number.isFinite(min)) input.min = min;
  if (!numeric) input.max = max;
  input.value = get();
  const field = mk('div', { className: 'vfield' }, input, out);
  if (start !== undefined) input.resetTo = () => start; else if (settingStart) { const f = settingStart; input.resetTo = () => f(get); }
  if (numeric) {
    input.dataset.scrubNumber = '';
    input.setAttribute('aria-description', 'Drag to adjust. Alt-drag for finer steps. Click the value or press Enter to type.' + (input.resetTo ? ' Double-click the name to reset.' : ''));
  }
  // typed values are in the units shown on the field, the few settings kept in other units too
  if (fmt === pxOf) input.dataset.scrubScale = Z100;
  else if (fmt(1) === '100%') input.dataset.scrubScale = '100';
  else if (fmt(1) === '360\u00b0') input.dataset.scrubScale = '360';
  field.dataset.name = tinyName(shortName(title));      // (the name beside the box; the full one is the tooltip)
  field.toggleAttribute('data-long', field.dataset.name.length > 8);      // (a long name: the field takes a whole row, styles.css)
  field.title = title;
  if (input.resetTo && icon !== 'opacity') input.title += ' · double-click the name: back to its start';
  const sync = () => { if (!numeric) field.style.setProperty('--p', clamp((+input.value - min) / ((max - min) || 1) * 100, 0, 100) + '%'); out.textContent = fmt(+input.value); input.setAttribute('aria-valuetext', out.textContent); };
  input.setAttribute('aria-label', title);
  const apply = () => {
    const v = input.valueAsNumber;
    if (!Number.isFinite(v) || (numeric && (v < min || v === get()))) return;
    propStart(); set(v);
    if (limit && limit()) input.value = get();
    sync(); draw();
  };
  input.addEventListener('input', apply);
  input.addEventListener('change', () => {
    if (numeric) {
      input.value = Number.isFinite(input.valueAsNumber) ? Math.max(min, input.valueAsNumber) : get();
      apply(); sync();
    }
    propEnd();
  });
  sync();
  return pRow(icon, title, field);
}
function pColor(get, set, title) {
  const input = mk('input', { type: 'color', value: get(), title });
  input.setAttribute('aria-label', title);
  input.addEventListener('input', () => { propStart(); set(input.value); draw(); });
  input.addEventListener('change', propEnd);
  return input;
}
// an icon switch. undoable: false for view settings (rulers, snapping), which are not part of the drawing
function pToggle(icon, title, get, set, disabled, undoable = true) {
  const b = mk('button', { className: 'ly-tog' + (get() ? ' on' : ''), title, disabled: !!disabled, innerHTML: `<svg viewBox="0 0 16 16">${PI[icon]}</svg>` });
  b.dataset.label = shortName(title); b.dataset.ic = icon;
  b.setAttribute('aria-label', title); b.setAttribute('aria-pressed', get() ? 'true' : 'false');
  b.onclick = () => { const was = get(); if (undoable) checkpoint(); set(!was); if (undoable && was && get()) stepIdle(); propDone(); };      // (one of a row, picked already: no step)
  return b;
}
const pAction = (icon, title, run) => { const b = mk('button', { className: 'ly-tog', title, innerHTML: `<svg viewBox="0 0 16 16">${PI[icon]}</svg>`, onclick: run }); b.setAttribute('aria-label', title); b.dataset.label = shortName(title); b.dataset.ic = icon; return b; };
function pSelect(icon, title, opts, get, set) {
  const sel = mk('select', { title }, ...opts.map(o => (o ? mk('option', { value: o[0], textContent: o[1] }) : mk('hr', {}))));      // (null: a line)
  sel.value = get(); sel.setAttribute('aria-label', title);
  sel.addEventListener('change', () => { checkpoint(); set(sel.value); propDone(); });
  return pRow(icon, title, sel);
}
function pNum(label, title, get, set) {
  const input = mk('input', { type: 'number', step: 1, value: get(), title });
  input.setAttribute('aria-label', title);
  input.addEventListener('change', () => { const v = input.valueAsNumber; if (!Number.isFinite(v)) return renderLayers(); checkpoint(); set(v); propDone(); });
  input.addEventListener('keydown', ev => { if (ev.key === 'Enter') input.blur(); });
  return mk('label', { className: 'ly-num' }, mk('span', { textContent: label }), input);
}
// Buttons that belong together. Pictures everyone knows (align, X Y Z, where a stroke sits) make one joined strip of icons;
// any other keeps its name beside it (`named`, styles.css), a switch with a tick, so nobody has to guess
const ICON_ONLY = /^(align|justify|v(top|middle|bottom)$|str(in|mid|out)$|cap|join|f3d[xyz]$)/;
const tools = (...b) => { const list = b.filter(Boolean); return mk('div', { className: 'ly-tools' + (list.some(x => x.dataset.ic && !ICON_ONLY.test(x.dataset.ic)) ? ' named' : '') }, ...list); };
// the layer's effect object, created from its defaults the first time it is set
const fxOf = (l, key, def) => (l[key] = { ...def, ...l[key] });
// what ends or carries out a step says so in words on the step's bar (Done, Crop, Cancel): a small tick or cross at its end
// was easily missed, and the step looked like one there was no way out of
const barWord = (b, title) => { const w = /^(Done|Cancel|Crop|Apply|Erase)\b/.exec(title); if (w) b.dataset.label = w[1]; };
// a number's name on the options bar: its word (Tolerance, Feather, Opacity), or with Icons only the letter or sign alone
const tbWord = (sign, title) => { const s = mk('span', { textContent: sign }); s.dataset.word = title.replace(/^Brush size/, 'Size').split(/[ ,:(]/)[0]; return s; };
const pxOf = v => Math.round(v * Z100) + 'px';
const pct = v => v + '%';

// a section's head: a press folds it
function propHead(k, title, icon) {
  const folded = lyFolded.has(k), head = mk('button', { className: 'ly-sechead' + (folded ? ' folded' : ''), title, type: 'button', innerHTML: `<svg viewBox="0 0 16 16">${PI[icon]}</svg>` });
  head.dataset.label = shortName(title); head.setAttribute('aria-expanded', folded ? 'false' : 'true');
  head.onclick = () => { if (lyFolded.has(k)) lyFolded.delete(k); else lyFolded.add(k); renderProps(); };
  return head;
}
function renderProps() {
  if (in3d()) return m3dProps();      // (the 3D mode: only its scene's sections, app-mode3d.js)
  const l = currentLayer(), ink = l.kind === 'ink';
  const out = [], bd = selBoard();      // (an artboard selected: its settings are on the options bar, and the drawing layer's here were not its)
  // several selected: the settings below are one layer's, so whose is said
  const many = bd ? 0 : msIds().length, grp = many && typeof currentGroup === 'function' && currentGroup();
  const shapes = many && ['vec', 'shape'].includes(l.kind) ? vecAll(l).length : 0, texts = many && textTarget() ? textAll(textTarget()).length : 0;
  if (many) out.push(mk('div', { className: 'ly-many', textContent: `${grp ? `“${grp.name}”, ${many}` : many} layers selected. ${grp ? 'Colour goes' : 'Opacity, blend and colour go'} to all that have ${grp ? 'one' : 'them'}. ${texts > 1 ? `Font, size, spacing and alignment are for the ${texts} texts. ` : ''}${shapes > 1 ? `Fill and stroke are for the ${shapes} shapes. ` : ''}The rest is for “${l.name}” only.` }));
  if (bd) out.push(boardProps(bd));      // (app-boards.js)
  if (l.adjust && !bd) out.push(adjProps(l));      // an adjustment layer: its settings only (app-adjust.js)
  for (const [k, title] of l.adjust || bd ? [] : LY_SECTIONS) {
    if ((k === 'vec' && !['vec', 'shape'].includes(l.kind)) || (k === 'wild' && (l.kind !== 'wild' || l.locked)) || (k === 'tf' && l.kind !== 'media') || ((k === 'type' || k === 'letters') && l.kind !== 'text') || (k === 'stack' && !stkKind(l)) || (k === 'tatreez' && !(typeof tzOn === 'function' && tzOn(l)))) continue;
    const folded = lyFolded.has(k), head = propHead(k, title, k);
    out.push(mk('section', { className: 'ly-sec2' }, head, ...(folded ? [] : [mk('div', { className: 'ly-pbody' + (k === 'stack' ? ' stk-list' : '') }, ...(k === 'stack' ? stackRows(l) : sectionRows(k, k === 'type' && many ? textMany(l) : l, ink)))])));
  }
  if (typeof f3dPropSections === 'function' && !bd) out.push(...f3dPropSections(l));      // (a 3D frame's own sections: app-frame3d-props.js)
  lyProps.replaceChildren(...out);
  if (typeof stkSync === 'function') stkSync();      // (a modifier's window follows its card: app-stack.js)
  if (!out.length !== emptyPanels.has('props')) { if (out.length) emptyPanels.delete('props'); else emptyPanels.add('props'); layoutSoon(); }      // (nothing to show: the place folds to its header)
}
function sectionRows(key, l, ink) {
  const body = [];
  if (key === 'tatreez') return tzLookProps(l);
  if (key === 'type') {
    // Photoshop's Character and Paragraph panels, less what the bars hold: two fields a row, each named by its icon (the
    // name is the tooltip), then switches as strips. What a row needs decides whether it shows: paragraph settings want
    // a box, the curve's settings a curve.
    const live = () => { if (textEd && textEd.l === l) placeTextEditor(); };
    const bare = row => { row.classList.add('ly-bare'); return row; };
    const pair = (...rows) => mk('div', { className: 'ly-pair' }, ...rows.filter(Boolean));
    const dyn = textDyn(l), curve = textCurve(l), block = dyn === 'block', warp = dyn === 'warp', box = !!l.bw;
    const px = (icon, title, k, min, max) => pSlider(icon, title, min, max, 1, () => Math.round((l[k] || 0) * Z100), v => { if (v) l[k] = v / Z100; else delete l[k]; }, v => v + 'px', 0);
    const flag = (icon, title, k) => pToggle(icon, title, () => !!l[k], v => { if (v) l[k] = true; else delete l[k]; live(); });
    const wordGap = pSlider('wordgap', 'Word gap: extra space between words', -20, 200, 1, () => Math.round((l.wordGap || 0) * 100), v => { if (v) l.wordGap = v / 100; else delete l.wordGap; }, pct, 0);
    // Font, style, size, italic, colour and left / centre / right are on the options bar, which shows whenever a text
    // layer is selected; shape, its main settings and spacing are on the Dynamic text bar while it shows (dynBarOn).
    // Here: what neither bar has.
    const bar = dynBarOn();
    if (!bar) body.push(pair(pSlider('leading', 'Line height', 60, 300, 1, () => Math.round(l.leading * 100), v => { l.leading = v / 100; }, pct, 120), pSlider('tracking', 'Letter spacing', -20, 100, 1, () => Math.round(textPart(l).tracking * 100), v => { textPart(l).tracking = v / 100; }, pct, 0)));
    const align = (a, title) => pToggle(a === 'left' || a === 'center' || a === 'right' ? 'align' + a : a.replace('-', ''), title, () => textAlign(l) === a, () => { l.align = a; live(); });
    const just = curve ? [align('justify', 'Justify: spread every line over its whole curve')]
        : box && !block && !warp ? [align('justify', 'Justify, last line left'), align('justify-center', 'Justify, last line centred'), align('justify-right', 'Justify, last line right'), align('justify-all', 'Justify all lines')] : [];
    if (just.length) body.push(tools(...just));
    // which way it reads (app-text-rtl.js); the tick: Left and Right are the sides it starts and ends on, so they change with it
    body.push(bare(pSelect('textdir', 'Direction: which way the text reads. Auto goes by the first letter of each paragraph', TEXT_DIRS.map(([v, n]) => [v, n]), () => l.dir || '', v => { for (const o of textAll(layerById(l.id) || l)) textSetDir(o, v); live(); })));
    if (textBidiOn(l) && !/center|all$/.test(textAlign(l))) body.push(tools(pToggle('textside', 'Follow direction: the text sits on the side it starts from, and changes side with the direction', () => textFollows(l), v => { textFollow(l, v); live(); })));
    if (textTrackLost(l)) body.push(mk('div', { className: 'ly-many', textContent: 'Letter spacing is left out between joined letters (Arabic and other joined scripts): it would tear them apart.' }));
    if (box && !curve && !block && !warp) {
      body.push(pair(px('indentl', 'Indent left', 'indentL', 0, 300), px('indentr', 'Indent right', 'indentR', 0, 300)));
      body.push(pair(px('indentf', 'Indent first line (negative: a hanging indent)', 'indentFirst', -300, 300), wordGap));
      body.push(pair(px('spaceb', 'Space before paragraph', 'spaceBefore', 0, 200), px('spacea', 'Space after paragraph', 'spaceAfter', 0, 200)));
    }
    const valign = (v, title) => pToggle('v' + v, title, () => (l.valign || 'top') === v, () => { if (v === 'top') delete l.valign; else l.valign = v; });
    if (box && (!dyn || block)) body.push(tools(valign('top', 'Top of the box'), valign('middle', 'Middle of the box'), valign('bottom', 'Bottom of the box')));
    body.push(tools(
      ...(box && !curve && !block && !warp ? [flag('hyph', 'Hyphenate: long words may break at a syllable', 'hyphenate'), flag('hang', 'Hanging punctuation: quotes, commas and full stops at a line end sit outside the box', 'hang')] : []),
      pAction('convert', box ? 'Convert to point text: no box, one line per Enter' : 'Convert to paragraph text: a box the lines wrap in', () => { checkpoint(); textConvert(l); live(); propDone(); })));
    if (dyn && !(box && !curve && !block && !warp)) body.push(pair(wordGap));
    // Dynamic Text: the size is worked out from the box (Block) or from a curve inscribed in it
    if (!bar) body.push(bare(pSelect('fit', 'Dynamic text: Block gives each line its own size so every line fills the box, Fit uses one size for all, Circle, Arch and Bow run the text along a curve, Warp stretches the letters to fill an outline; drag a corner with the Move tool', TEXT_SHAPES, () => dyn || '', v => { textSetShape(l, v); live(); })));
    const lineGap = title => pSlider('linegap', title, -50, 200, 1, () => Math.round((l.lineGap || 0) * 100), v => { if (v) l.lineGap = v / 100; else delete l.lineGap; }, pct);
    if (block) {
      body.push(pair(lineGap('Line gap: extra space between lines'),
        bar ? null : bare(pSelect('blockfill', 'Fill: how a line is made to fill the box', [['', 'Size each line'], ['stretch', 'Stretch each line'], ['letters', 'Stretch a few letters'], ['space', 'Space the letters']], () => l.blockFill || '', v => { if (v) l.blockFill = v; else delete l.blockFill; }))));
      if (!bar) body.push(pair(bare(pSelect('bend', 'Sides: the lines follow a slanted or curved side', TEXT_BENDS, () => l.bend || '', v => { if (v) l.bend = v; else { delete l.bend; delete l.bendAmt; } })),
        l.bend ? pSlider('bendamt', 'Bend: how far the side comes in', 5, 90, 1, () => Math.round((l.bendAmt == null ? 0.5 : l.bendAmt) * 100), v => { l.bendAmt = v / 100; }, pct) : null));
      body.push(tools(flag('emph', 'Weight by emphasis: a larger line is heavier too', 'emph')));
    }
    if (warp && !bar) body.push(pair(bare(pSelect('warp', 'Outline: the shape the letters stretch to fill', TEXT_WARPS, () => l.warp || 'lens', v => { if (v === 'lens') delete l.warp; else l.warp = v; live(); })),
      pSlider('warpamt', 'Amount: how far the outline departs from the box', 5, 100, 1, () => Math.round((l.warpAmt == null ? 0.8 : l.warpAmt) * 100), v => { l.warpAmt = v / 100; }, pct)));
    if (warp) body.push(pair(lineGap('Line gap: extra space between lines'), l.warp === 'stack' ? tools(pAction('shuffle', 'Shuffle: tilt the seams between the lines another way', () => { checkpoint(); l.warpSeed = ((l.warpSeed | 0) + 1) % 99999; live(); propDone(); })) : null));
    if (dyn === 'stair') body.push(pair(lineGap('Line gap: extra space between the steps')));
    if (dyn === 'wave' && !bar) body.push(pair(pSlider('waves', 'Waves: how many across the box', 5, 60, 1, () => Math.round((l.waves || 1) * 10), v => { l.waves = v / 10; }, v => (v / 10).toFixed(1))));
    if (dyn === 'spiral' && !bar) body.push(pair(pSlider('turns', 'Turns: how many times round', 10, 80, 1, () => Math.round((l.turns || 3) * 10), v => { l.turns = v / 10; }, v => (v / 10).toFixed(1))));
    if (curve) body.push(pair(pSlider('linegap', 'Line gap: extra space between lines on the curve', -50, 200, 1, () => Math.round((l.lineGap || 0) * 100), v => { if (v) l.lineGap = v / 100; else delete l.lineGap; }, pct),
      bar ? null : bare(pSelect('pathpos', 'Position: where the letters sit against the curve', [['above', 'Above'], ['center', 'Centre'], ['below', 'Below']], () => l.pathPos || 'above', v => { if (v === 'above') delete l.pathPos; else l.pathPos = v; }))));
  } else if (key === 'letters') {
    // on any text: each letter moved by chance (scatter), copies of the text behind it (echo), a box filled with the
    // text over and over (texture), and the layer above shown only inside the letters (mask)
    const live = () => { if (textEd && textEd.l === l) placeTextEditor(); };
    const pair = (...rows) => mk('div', { className: 'ly-pair' }, ...rows.filter(Boolean));
    const val = (icon, title, k, min, max, mul, fmt, def = 0) => pSlider(icon, title, min, max, 1, () => Math.round((l[k] == null ? def : l[k]) * mul), v => { if (v || def) l[k] = v / mul; else delete l[k]; }, fmt, def * mul);
    body.push(pair(val('jitrot', 'Scatter turn: each letter turned by chance, up to this many degrees', 'jitRot', 0, 90, 1, v => v + '°'), val('jitshift', 'Scatter shift: each letter moved off its line by chance', 'jitShift', 0, 100, 100, pct)));
    body.push(pair(val('jitsize', 'Scatter size: each letter larger or smaller by chance', 'jitSize', 0, 90, 100, pct),
      textJit(l) ? tools(pAction('shuffle', 'Shuffle: scatter the letters another way', () => { checkpoint(); l.jitSeed = ((l.jitSeed | 0) + 1) % 99999; live(); propDone(); })) : null));
    // mixed fonts: a switch, another deal, one more font; then the fonts dealt from, each with its own menu
    const mixOn = textMixOn(l), mixDone = () => { live(); propDone(); renderProps(); };
    body.push(tools(pToggle('mixfont', 'Mix fonts: each letter in a font of its own, dealt from this text\'s font and the list below', () => mixOn, v => { if (v) l.mix = textMixPick(4, [l.family]); else { delete l.mix; delete l.mixSeed; } live(); }),
      mixOn ? pAction('shuffle', 'Shuffle: deal the fonts another way', () => { checkpoint(); l.mixSeed = ((l.mixSeed | 0) + 1) % 99999; mixDone(); }) : null,
      mixOn && l.mix.length < 12 ? pAction('plus', 'Add a font to the mix', () => { checkpoint(); l.mix.push(textMixPick(1, [l.family, ...l.mix])[0] || 'Georgia, serif'); mixDone(); }) : null,
      mixOn ? pAction('reset', 'Other fonts: as many again, by chance from every installed font', () => { checkpoint(); l.mix = textMixPick(l.mix.length, [l.family]); mixDone(); }) : null));
    if (mixOn) l.mix.forEach((fam, i) => {
      const rm = mk('button', { className: 'ly-btn', type: 'button', title: 'Take this font out of the mix', innerHTML: `<svg viewBox="0 0 16 16">${PI.remove}</svg>` });
      rm.onclick = () => { checkpoint(); l.mix.splice(i, 1); if (!l.mix.length) { delete l.mix; delete l.mixSeed; } mixDone(); };
      const row = pRow('font', 'Mixed font ' + (i + 1), fontPicker(() => l.mix[i], v => { checkpoint(); l.mix[i] = v; mixDone(); }), rm);
      row.classList.add('ly-bare', 'ly-mix');
      body.push(row);
    });
    body.push(pair(pSlider('echon', 'Echo: copies of the text behind it', 0, 30, 1, () => l.echoN | 0, v => {
      if (!v) { delete l.echoN; return; }
      if (!l.echoN && l.echoX == null && l.echoY == null) { l.echoX = 0; l.echoY = Math.round(l.size * 0.35 * 100) / 100; }      // (the first time: a step down the page)
      l.echoN = v;
    }, String, 0), l.echoN ? val('echofade', 'Echo fade: how opaque each copy is against the one before', 'echoFade', 0, 100, 100, pct, 0.75) : null));
    if (l.echoN) {
      body.push(pair(pSlider('echox', 'Echo step across', -300, 300, 1, () => Math.round((l.echoX || 0) * Z100), v => { l.echoX = v / Z100; }, v => v + 'px'), pSlider('echoy', 'Echo step down', -300, 300, 1, () => Math.round((l.echoY || 0) * Z100), v => { l.echoY = v / Z100; }, v => v + 'px')));
    }
    const above = font.design.layers[layerIndex(l.id) + 1];
    body.push(tools(
      l.echoN ? pToggle('echoline', 'Echo as outlines: the copies are drawn as outlines only', () => !!l.echoLine, v => { if (v) l.echoLine = true; else delete l.echoLine; }) : null,
      l.bw && !textDyn(l) ? pToggle('repeat', 'Texture: fill the box with the text, over and over', () => !!l.repeat, v => { if (v) l.repeat = true; else delete l.repeat; live(); }) : null,
      pToggle('mask', 'Mask: the layer above shows only inside these letters (a picture or drawing in the text)', () => !!(above && above.clip), v => {
        if (!above) return toast('Put a picture or a drawing layer above this text first');
        if (v) above.clip = true; else delete above.clip;
      })));
  }
  return body;
}

/* ----- blend, opacity, clipping: one row at the top of the Layers window (where Photoshop keeps them) ----- */
const lyTop = mk('div', { className: 'ly-top' });
lyList.before(lyTop);
function renderLyTop() {
  const l = currentLayer();
  lyTop.replaceChildren(
    pSelect('blend', 'Blend mode', BLENDS, () => l.blend || 'source-over', v => { if (v === 'source-over') delete l.blend; else l.blend = v; }),
    pSlider('opacity', 'Opacity', 0, 100, 1, () => Math.round(l.opacity * 100), v => { l.opacity = v / 100; }, pct),
    pToggle('clip', 'Clip to the layer below: show only inside it (a picture, GIF or video inside your lettering)', () => !!l.clip, v => { if (v) l.clip = true; else delete l.clip; clipSaid(); }, layerIndex(l.id) === 0));
}

/* ----- position, size, flip: in the options bar while a picture is selected with the Move tool ----- */
const tfBar = mk('div', { id: 'tfBar', hidden: true });
$('#optBar').append(tfBar);
// one number field of the bar: scrubbed or typed, one undo step for the whole change
function tfNum(label, title, get, set, start) {
  const input = mk('input', { type: 'number', step: 1, value: get(), title });
  input.setAttribute('aria-label', title);
  if (start !== undefined) input.resetTo = () => start;
  input.addEventListener('input', () => { const v = +input.value; if (input.value === '' || !Number.isFinite(v)) return; propStart(); set(clamp(v, -1e8, 1e8)); draw(); });      // (typed on and on, a number went past what a file keeps)
  input.addEventListener('change', propEnd);
  input.addEventListener('keydown', ev => { if (ev.key === 'Enter') input.blur(); });
  return mk('label', { className: 'tb-num', title }, mk('span', { textContent: label }), input);
}
// A drawing layer is turned and slanted by moving its ink itself (its strokes and outlines), about the middle of what is
// drawn: there is no box to keep. The angle is remembered for this session, so the field reads like any other angle.
function turnInk(l, deg, slant) {
  const b = layerBox(l);
  if (!b) return;
  const c = l._tc || (l._tc = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
  const dr = (deg - (l._rot || 0)) * Math.PI / 180, co = Math.cos(dr), si = Math.sin(dr), dt = Math.tan(slant * Math.PI / 180) - Math.tan((l._skx || 0) * Math.PI / 180);
  // the slant is taken off and put back in the unturned frame, so turn and slant read as two separate settings
  const r0 = (l._rot || 0) * Math.PI / 180, c0 = Math.cos(r0), s0 = Math.sin(r0);
  const at = (x, y) => {
    let dx = x - c[0], dy = y - c[1];
    if (dt) { const ux = c0 * dx + s0 * dy, uy = -s0 * dx + c0 * dy, sx = ux + dt * uy; dx = c0 * sx - s0 * uy; dy = s0 * sx + c0 * uy; }
    return [c[0] + co * dx - si * dy, c[1] + si * dx + co * dy];
  };
  const r3 = strokeRound(Math.max(b[2] - b[0], b[3] - b[1]) / 50);      // (as fine as the drawing is small: one drawn zoomed far in went to steps)
  l.strokes = l.strokes.map(st => { const pts = st.pts.slice(), r3 = strokeRound(st.w); for (let i = 0; i + 1 < pts.length; i += 2) { const q = at(pts[i], pts[i + 1]); pts[i] = r3(q[0]); pts[i + 1] = r3(q[1]); } return { ...st, pts }; });
  l.paths = l.paths.map(pt => ({ ...pt,
    ...(pt.seed ? { seed: at(pt.seed[0], pt.seed[1]) } : {}),
    ...(pt.paint ? { paint: pt.paint.map(st => ({ ...st, pts: st.pts.map(q => at(q[0], q[1])) })) } : {}),
    ...(pt.grow ? { grow: growTagMap(pt.grow, at) } : {}),      // (a baked Growth part's shading turns with it)
    nodes: pt.nodes.map(n => { const p = at(n.x, n.y), i = at(n.ix, n.iy), o = at(n.ox, n.oy); return { ...n, x: r3(p[0]), y: r3(p[1]), ix: r3(i[0]), iy: r3(i[1]), ox: r3(o[0]), oy: r3(o[1]) }; }) }));
  l._rot = deg; l._skx = slant;
  designCache.delete(l);
}
function syncTfBar() {
  const l = designing() && tool === 'move' ? selMedia() : null, on = !!l;      // (a picture or a text layer)
  const ink = !on && designing() && tool === 'move' ? currentLayer() : null;
  if (ink && ink.kind === 'ink' && !ink.locked && (ink.strokes.length || ink.paths.length)) {      // a drawing layer: turn and slant its ink
    tfBar.hidden = false;
    if (tfBar.contains(document.activeElement) && document.activeElement.matches('input')) return;
    tfBar.replaceChildren(...inkSelFields(ink),
      tfNum('∠', 'Turn the drawing (degrees, clockwise)', () => Math.round((ink._rot || 0) * 10) / 10, v => turnInk(ink, v, ink._skx || 0), 0),
      tfNum('▱', 'Slant the drawing sideways (degrees)', () => Math.round((ink._skx || 0) * 10) / 10, v => turnInk(ink, ink._rot || 0, clamp(v, -80, 80)), 0));
    return;
  }
  tfBar.hidden = !on;
  if (!on || (tfBar.contains(document.activeElement) && document.activeElement.matches('input'))) return;      // (never rebuilt under a number being typed)
  const m = l.media, pic = l.kind === 'media', sized = isBox(l) && l.kind !== 'text', linked = sized && !['vec', 'shape'].includes(l.kind), keep = () => linked && ui.keepAspect !== false;      // (shapes: each side alone)
  const deg = (label, title, key, lo, hi) => num(label, title, () => Math.round((l[key] || 0) * 10) / 10, v => { const d = key === 'rot' ? ((v % 360) + 360) % 360 : clamp(v, lo, hi); if (d) l[key] = d; else delete l[key]; }, 0);
  const num = tfNum;
  const parts = [num('X', 'X position (px)', () => Math.round(l.x * Z100), v => { l.x = v / Z100; }), num('Y', 'Y position (px)', () => Math.round(l.y * Z100), v => { l.y = v / Z100; })];
  if (sized) parts.push(num('W', 'Width (px)', () => Math.round(l.w * Z100), v => { const w = Math.max(1, v) / Z100; if (keep()) l.h *= w / l.w; l.w = w; }),
    num('H', 'Height (px)', () => Math.round(l.h * Z100), v => { const h = Math.max(1, v) / Z100; if (keep()) l.w *= h / l.h; l.h = h; }));
  parts.push(deg('∠', 'Turn (degrees, clockwise). On the canvas: Ctrl T, then drag the round handle above the box (Shift: steps of 15). Ctrl + drag a corner pulls that corner alone (distort); Ctrl + Alt + drag is perspective; Ctrl + drag a side skews; Ctrl T steps through the transform modes (Warp: a grid)', 'rot'),
    deg('▱', 'Slant sideways (degrees)', 'skx', -80, 80), deg('◿', 'Slant up and down (degrees)', 'sky', -80, 80));
  if (linked) parts.push(pToggle('link', 'Keep proportions', () => ui.keepAspect !== false, v => { ui.keepAspect = v; }, false, false));
  if (pic || l.kind === 'smart') parts.push(
    pToggle('flipx', 'Flip horizontally', () => !!l.flipX, v => { if (v) l.flipX = true; else delete l.flipX; }),
    pToggle('flipy', 'Flip vertically', () => !!l.flipY, v => { if (v) l.flipY = true; else delete l.flipY; }));
  if (pic) parts.push(
    pAction('actual', `Actual size: ${m.pw} × ${m.ph} px`, () => { checkpoint(); const cx = l.x + l.w / 2, cy = l.y + l.h / 2; l.w = m.pw / Z100; l.h = m.ph / Z100; l.x = cx - l.w / 2; l.y = cy - l.h / 2; stepIdle(); propDone(); }),
    depthIsPic(l) ? picButton(l) : null,
    seeThruPic(l) ? seeThruButton(l) : null);
  if (tfOn(l) || warpOf(l) || meshOf(l)) parts.push(pAction('reset', 'Reset shape: no turn, slant, distortion or warp', () => { checkpoint(); delete l.rot; delete l.skx; delete l.sky; delete l.warp; delete l.mesh; propDone(); }));
  tfBar.replaceChildren(...parts.filter(Boolean));
}

/* ----- the Processor: what a layer is put through (any layer), added from a menu, each switched or removed ----- */
// Items: Drop shadow, Outline (ink, text), Background (text: a panel behind it), Colour & blur (adjustments), Material (ink, text). An item is on the layer
// while its object is (l.shadow, l.outline, l.adj, l.material); its switch is .on (shadow, outline) or .off (the others).
const PROC_ITEMS = [
  { key: 'lightFrom', name: 'Light from picture', icon: 'light', only: l => l.kind !== 'media', has: l => !!l.lightFrom,
    add: l => { l.lightFrom = { on: true }; if (!(l.material && l.material.type && l.material.type !== 'none') && !layerShadow(l).on) toast('Light from picture lights a material or a drop shadow: add one of them too', 4000); },
    on: l => l.lightFrom.on, set: (l, v) => { l.lightFrom.on = v; } },
  { key: 'bg', name: 'Background', icon: 'bg', only: l => l.kind === 'text', has: l => !!l.bg, add: l => { l.bg = { ...TEXT_BG_DEF, on: true }; }, on: l => l.bg.on, set: (l, v) => { l.bg.on = v; } },
  { key: 'adj', name: 'Colour & blur', icon: 'adj', has: l => !!l.adj, add: l => { l.adj = { ...ADJ_DEF, saturate: 120 }; }, on: l => !l.adj.off, set: (l, v) => { l.adj.off = !v; } },
  { key: 'growth', name: 'Growth', icon: 'grow', only: l => kindHas(l, 'shapeKey'), has: l => !!l.growth,      // (parts grown from the layer's skeleton: app-growth.js)
    add: l => growthStart(l), on: l => !l.growth.off, set: (l, v) => { l.growth.off = !v; } },
  { key: 'material', name: 'Material', icon: 'material', only: l => kindHas(l, 'shapeKey'), has: l => !!l.material && l.material.type !== 'none',
    add: l => { l.material = { ...LT.newMaterial(), ...TGMaterial.PRESETS.chrome, type: 'chrome' }; }, on: l => !l.material.off, set: (l, v) => { l.material.off = !v; } },
];
Object.assign(PI, {
  mixfont: '<path d="M1.500 12L4 4.500h1L7.500 12M2.500 9.500h4"/><path d="M10 12.500c-1.500 0-1.500-2.500 0.500-2.500H13M13 12.500V8.500c0-2-3-2-3.500-0.500"/>',
  bg: '<rect x="2" y="4" width="12" height="8" rx="2"/><path d="M5.5 10l2.500-4 2.500 4M6.500 8.700h3"/>',
  bgarea: '<rect x="2" y="3" width="12" height="10" rx="1" stroke-dasharray="2 1.500"/><path d="M4.500 6.500h7M4.500 9.500h5"/>',
  bgshape: '<path d="M8 2l1.300 3.200 3.200-1.200-1.200 3.200L14.500 8.500l-3.200 1.300 1.200 3.200-3.200-1.200L8 15l-1.300-3.200-3.200 1.200 1.200-3.200L1.500 8.500l3.200-1.300-1.200-3.200 3.200 1.200z"/>',
  padx: '<rect x="5" y="4" width="6" height="8"/><path d="M1.500 8h2.500M12 8h2.500"/>', pady: '<rect x="4" y="5" width="8" height="6"/><path d="M8 1.500V4M8 12v2.500"/>',
  radius: '<path d="M3 13V8a5 5 0 015-5h5"/>',
  type: '<path d="M3 3.5h10M8 3.5V13M6 13h4"/>',
  letters: '<path d="M2.5 11L4.5 5h1L7.5 11M3.2 9h3.6" transform="rotate(-12 5 8)"/><path d="M9.5 12l2-6h1l2 6M10.2 10h3.6" transform="rotate(10 12 9)"/>',
  blockfill: '<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M4.5 6.2h7M4.5 9.8h7" stroke-width="2"/>',
  warp: '<path d="M2 8c3-5 9-5 12 0c-3 5-9 5-12 0z"/>', warpamt: '<path d="M2 8c3-5 9-5 12 0c-3 5-9 5-12 0z" stroke-dasharray="2 1.5"/><path d="M8 5.5v5M7 6.5l1-1 1 1M7 9.5l1 1 1-1"/>',
  bend: '<path d="M5 2.5h6L14 13.5H2z"/>', bendamt: '<path d="M5 2.5h6L14 13.5H2z" stroke-dasharray="2 1.5"/><path d="M6.5 8h3M7.5 7L6.5 8l1 1M8.5 7l1 1-1 1"/>',
  emph: '<path d="M3 5.5h10" stroke-width="2.6"/><path d="M3 9.5h10" stroke-width="1.6"/><path d="M3 12.5h10" stroke-width="0.8"/>',
  waves: '<path d="M1.5 8c1.6-5 3.3-5 5 0s3.3 5 5 0 2-3.5 3-3.5"/>',
  turns: '<path d="M8 8a1.2 1.2 0 102.2 1 3 3 0 10-5 1.6A5 5 0 1013 6"/>',
  jitrot: '<path d="M4 12L7.2 4h1.6L12 12M5.4 9.2h5.2" transform="rotate(-18 8 8)"/><path d="M12.5 3.2a6 6 0 011.6 3.3M14.3 5l-.2 1.6-1.5-.5"/>',
  jitshift: '<path d="M2 10.5h3M6.5 6.5h3M11 11.5h3"/><path d="M8 2.5v2M7 3.5l1-1 1 1M12.5 14.5v-1.5M3.5 13.5v-1.5"/>',
  jitsize: '<path d="M1.8 12L3.4 7.5h.8L5.8 12M2.5 10.6h2.6"/><path d="M7.5 12L10.6 3h1L14.7 12M8.9 9h4.4"/>',
  shuffle: '<path d="M2 5h2.5c2.5 0 4 6 6.500 6H14M2 11h2.500c1 0 1.800-1 2.500-2M9 7c.600-1 1.200-2 2-2H14M12.500 3.500L14 5l-1.500 1.500M12.500 9.500L14 11l-1.500 1.500"/>',
  echon: '<rect x="2" y="2" width="8" height="8" rx="1"/><path d="M12 5v7H5M14 7v7H7" opacity=".7"/>',
  echofade: '<rect x="2" y="2.500" width="5" height="5" rx="1"/><rect x="5.500" y="6" width="5" height="5" rx="1" opacity=".6"/><rect x="9" y="9.500" width="5" height="5" rx="1" opacity=".3"/>',
  echox: '<path d="M2 8h12M11.500 5.500L14 8l-2.500 2.500M4.500 5.500L2 8l2.500 2.500"/>', echoy: '<path d="M8 2v12M5.500 11.500L8 14l2.500-2.500M5.500 4.500L8 2l2.500 2.500"/>',
  echoline: '<path d="M4 12L7.200 4h1.600L12 12M5.400 9.200h5.200" stroke-dasharray="1.600 1.200"/>',
  repeat: '<path d="M2.500 3.500h11M2.500 6.500h11M2.500 9.500h11M2.500 12.500h11" stroke-dasharray="3 1.200"/>',
  mask: '<rect x="2" y="2.500" width="12" height="11" rx="1.500"/><path d="M5 11L7.400 5h1.200L11 11M6 9h4" stroke-width="1.800"/>',
  proc: '<rect x="4" y="4" width="8" height="8" rx="1.5"/><path d="M6.5 1.5v2.5M9.5 1.5v2.5M6.5 12v2.5M9.5 12v2.5M1.5 6.5H4M1.5 9.5H4M12 6.5h2.5M12 9.5h2.5"/>',
  material: '<circle cx="8" cy="8" r="5.5"/><path d="M5.2 6.6a3 3 0 012.4-2.4"/>',
  grow: '<path d="M5 14V9.500c0-2 1-3 3-3s3 1 3 3V14"/><path d="M5 10L2 7M11 10l3-3M8 6.500V2M6.500 3.500L8 2l1.500 1.500"/>',
  stipple: '<circle cx="4" cy="4" r="1"/><circle cx="8" cy="4" r=".7"/><circle cx="12" cy="4" r=".4"/><circle cx="4" cy="8" r="1.2"/><circle cx="8" cy="8" r=".9"/><circle cx="12" cy="8" r=".5"/><circle cx="4" cy="12" r="1.4"/><circle cx="8" cy="12" r="1.1"/><circle cx="12" cy="12" r=".7"/>',
  contrast: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.500v11a5.500 5.500 0 000-11z" fill="currentColor"/>',
  gblade: '<path d="M2.500 13.500C6 11 10 7 13.500 2.500 11 7.500 8 11 2.500 13.500z"/>',
  gthorn: '<path d="M2 13h12M5 13l1.500-6L8 13M10 13l1.500-4L13 13"/>',
  gbone: '<path d="M4.500 11.500l7-7"/><circle cx="3.500" cy="12.500" r="1.500"/><circle cx="12.500" cy="3.500" r="1.500"/>',
  grib: '<path d="M8 2v12M4 4.500h8M3.500 8h9M4 11.500h8"/>',
  grim: '<rect x="2.500" y="2.500" width="11" height="11" rx="3"/><rect x="5" y="5" width="6" height="6" rx="1.500" stroke-dasharray="1.500 1.500"/>',
  ghole: '<path d="M3 3h10v10H3z"/><path d="M6 6.500c1-1.200 3-1 3.500.500.500 1.500-1 2.500-2.200 2.200C6 8.900 5.500 7.500 6 6.500z"/>',
  gdetail: '<path d="M2.500 5.500l2 1M7 3.500l.5 2M11 5l1.500-1M4 10.500l1.500.5M9 9l2 1.500M6.500 13l1-1.500"/>',
  font: '<path d="M2 13L5.5 3h1L10 13M3.3 9.6h5.4"/><path d="M12 6v7M10.5 6h3"/>',
  weight: '<path d="M3 13L6 3h1.5l3 10M4.2 9.5h5.6" stroke-width="2"/>',
  size: '<path d="M2 12.5L4.6 5h.8l2.6 7.5M2.8 10.3h4.4"/><path d="M9.5 12.5L12.6 3h1l3 9.5" transform="translate(-1 0)"/>',
  tracking: '<path d="M3 3v10M13 3v10M5.5 8h5M7 6.5L5.5 8 7 9.5M9 6.5l1.5 1.5L9 9.5"/>',
  leading: '<path d="M2.5 3h11M2.5 13h11M8 5v6M6.5 6.5L8 5l1.5 1.5M6.5 9.5L8 11l1.5-1.5"/>',
  italic: '<path d="M7 3h5M4 13h5M10 3L6 13"/>',
  fit: '<rect x="2" y="3" width="12" height="10" rx="1.5" stroke-dasharray="2 1.5"/><path d="M5 10.5L7.2 5.5h1.6L11 10.5M6 8.8h4"/>',
  alignleft: '<path d="M2.5 4h11M2.5 8h7M2.5 12h9"/>', aligncenter: '<path d="M2.5 4h11M4.5 8h7M3.5 12h9"/>', alignright: '<path d="M2.5 4h11M6.5 8h7M4.5 12h9"/>',
  justify: '<path d="M2.5 4h11M2.5 8h11M2.5 12h7"/>', justifycenter: '<path d="M2.5 4h11M2.5 8h11M4.5 12h7"/>', justifyright: '<path d="M2.5 4h11M2.5 8h11M6.5 12h7"/>', justifyall: '<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>',
  textdir: '<path d="M8.500 9V2.500M11.500 9V2.500M13 2.500H7.200a2 2 0 0 0 0 4h1.300M3 12.500h10M5 10.500l-2 2 2 2M11 10.500l2 2-2 2"/>', textside: '<path d="M13.500 2.500v11M2.500 5h8.500M5.500 8H11M2.500 11h8.500"/>',
  indentl: '<path d="M7 4h6.5M7 8h6.5M7 12h6.5M2.5 6l2.5 2-2.5 2"/>', indentr: '<path d="M2.5 4H9M2.5 8H9M2.5 12H9M13.5 6L11 8l2.5 2"/>',
  indentf: '<path d="M7 4h6.5M2.5 8h11M2.5 12h11M2.5 2.5L5 4 2.5 5.5"/>',
  spaceb: '<path d="M2.5 8h11M2.5 11h11M2.5 14h7M8 1.5v4M6.5 3L8 1.5 9.5 3"/>', spacea: '<path d="M2.5 2h11M2.5 5h11M2.5 8h7M8 10.5v4M6.5 13L8 14.5 9.5 13"/>',
  hyph: '<path d="M2.5 4.5h8M2.5 11.5h11M12 4.5h1.5"/><path d="M5.5 8h5" stroke-width="1.8"/>',
  hang: '<path d="M5 2.5v11" stroke-dasharray="1.5 1.5"/><path d="M7 5h6.5M7 8h6.5M7 11h4.5"/><path d="M2.5 4.2v1.6M3.9 4.2v1.6"/>',
  vtop: '<path d="M2.5 2.5h11M5 6h6M5 9h6"/>', vmiddle: '<path d="M5 6.5h6M5 9.5h6M2.5 3h11M2.5 13h11"/>', vbottom: '<path d="M2.5 13.5h11M5 7h6M5 10h6"/>',
  convert: '<rect x="2" y="3" width="7" height="10" rx="1" stroke-dasharray="2 1.5"/><path d="M11 6h3.5M13 4.5L14.5 6 13 7.5M14.5 10H11M12.5 8.5L11 10l1.5 1.5"/>',
  wordgap: '<path d="M2.5 5v6M5 5v6M11 5v6M13.5 5v6M6.5 8h3M7.5 7L6.5 8l1 1M8.5 7l1 1-1 1"/>',
  linegap: '<path d="M2.5 3h7M2.5 13h7M12 5v6M10.8 6.2L12 5l1.2 1.2M10.8 9.8L12 11l1.2-1.2"/>',
  pathpos: '<path d="M2 11c2.5-6 9.5-6 12 0"/><path d="M6.8 5.2L8 2.8l1.2 2.4"/>',
  plus: '<path d="M8 3v10M3 8h10"/>', remove: '<path d="M4 4l8 8M12 4l-8 8"/>', eyeon: LY_ICONS.eye, eyeoff: LY_ICONS.eyeOff,
});
function procSettings(key, l) {
  if (key === 'shadow') {
    const sh = fxFirst(l, 'dropShadow'), xy = () => fxShadowXY(sh);
    return [pRow('colour', 'Colour', pColor(() => sh.color, v => { sh.color = v; }, 'Shadow colour')),
      pSlider('opacity', 'Opacity', 0, 100, 1, () => Math.round(sh.opacity * 100), v => { sh.opacity = v / 100; }, pct),
      pSlider('blur', 'Blur', 0, 3, 0.02, () => sh.size, v => { sh.size = v; }, pxOf),
      pSlider('offx', 'Offset X', -2, 2, 0.02, () => xy()[0], v => fxSetShadowXY(sh, v, xy()[1]), pxOf),
      pSlider('offy', 'Offset Y', -2, 2, 0.02, () => xy()[1], v => fxSetShadowXY(sh, xy()[0], v), pxOf)];
  }
  if (key === 'outline') {
    const ol = fxFirst(l, 'stroke');
    return [pRow('colour', 'Colour', pColor(() => ol.color, v => { ol.color = v; }, 'Outline colour')),
      pSlider('width', 'Width', 0.02, 2, 0.02, () => ol.size, v => { ol.size = v; }, pxOf)];
  }
  if (key === 'bg') {
    const b = (l.bg = { ...TEXT_BG_DEF, ...l.bg }), u = (icon, title, k, min, max) => pSlider(icon, title, min, max, 0.02, () => b[k], v => { b[k] = v; }, pxOf);
    return [pRow('colour', 'Colour', pColor(() => b.color, v => { b.color = v; }, 'Background colour')),
      pSlider('opacity', 'Opacity', 0, 100, 1, () => Math.round(b.opacity * 100), v => { b.opacity = v / 100; }, pct),
      pSelect('bgarea', 'Area: what the background covers', TEXT_BG_AREAS, () => b.area, v => { b.area = v; }),
      pSelect('bgshape', 'Shape', TEXT_BG_SHAPES, () => b.shape, v => { b.shape = v; }),
      b.shape === 'slant' || b.shape === 'burst' ? pSlider('warpamt', b.shape === 'slant' ? 'Slant' : 'Spikes', 0, 100, 1, () => Math.round(b.amt * 100), v => { b.amt = v / 100; }, pct) : null,
      u('padx', 'Pad X: how far the background reaches past the text, sideways', 'padX', -1, 4), u('pady', 'Pad Y: how far the background reaches past the text, up and down', 'padY', -1, 4),
      b.shape === 'ellipse' ? null : u('radius', 'Corners: how round the corners are', 'radius', 0, 4),
      u('width', 'Outline: a line round the background', 'line', 0, 1),
      b.line > 0 ? pRow('colour', 'Outline colour', pColor(() => b.lineColor, v => { b.lineColor = v; }, 'Background outline colour')) : null,
      u('offx', 'Shadow X: the background again behind itself, moved sideways', 'dropX', -2, 2), u('offy', 'Shadow Y: the background again behind itself, moved down', 'dropY', -2, 2),
      b.dropX || b.dropY ? pRow('colour', 'Shadow colour', pColor(() => b.dropColor, v => { b.dropColor = v; }, 'Background shadow colour')) : null].filter(Boolean);
  }
  if (key === 'adj') {
    const adj = (k, title, min, max, step, fmt) => pSlider(k, title, min, max, step, () => layerAdj(l)[k], v => { l.adj[k] = v; }, fmt);      // (read each time: a value typed back to what it was when the rows were made was taken for no change)
    return [adj('brightness', 'Brightness', 0, 200, 1, pct), adj('contrast', 'Contrast', 0, 200, 1, pct), adj('saturate', 'Saturation', 0, 200, 1, pct),
      adj('hue', 'Hue', -180, 180, 1, v => v + '°'), adj('blur', 'Blur', 0, 2, 0.02, pxOf), adj('grayscale', 'Greyscale', 0, 100, 1, pct), adj('invert', 'Invert', 0, 100, 1, pct)];
  }
  if (key === 'growth') return growthSettings(l);
  if (key === 'material') {
    const m = l.material, deg = v => Math.round(((-v * 180 / Math.PI) % 360 + 360) % 360) + '°';
    // the materials as thumbnails: click one to switch (its preset is the starting point)
    const typeSel = mk('div', { className: 'seg ly-matseg' }, ...[['chrome', 'Chrome'], ['liquid', 'Liquid'], ['plastic', 'Plastic'], ['polycarbon', 'Polycarbon'], ['acrylic', 'Acrylic'], ['pencil', 'Pencil'], ['gel', 'Gel'], ['bone', 'Bone'], ['gold', 'Gold'], ['brushed', 'Brushed steel'], ['patina', 'Patina'], ['carpaint', 'Car paint'], ['marble', 'Marble'], ['walnut', 'Walnut'], ['jade', 'Jade'], ['leather', 'Leather'], ['concrete', 'Concrete'], ['rock', 'Fractured Rock'], ['velvet', 'Velvet'], ['tar', 'Tar'], ['charcoal', 'Charcoal'], ['balloon', 'Inflated Balloon']].map(([v, t]) => {
      const b = mk('button', { type: 'button', title: t, className: m.type === v ? 'on' : '' }, matThumbImg(v));
      b.setAttribute('aria-label', t);
      b.addEventListener('click', () => { if (m.type === v) return; checkpoint(); Object.assign(m, TGMaterial.PRESETS[v] || {}, { type: v }); propDone(); });
      return b;
    }));
    const balloon = m.type === 'balloon', charcoal = m.type === 'charcoal';
    const colour = balloon ? 'Front colour' : 'Colour';
    // Reset to default: every setting of this material back to its tuned preset (the type and on / off stay)
    const resetMat = pAction('reset', 'Reset to default: this material’s tuned settings', () => {
      checkpoint();
      const keep = { type: m.type, off: m.off };
      for (const k of Object.keys(m)) delete m[k];
      Object.assign(m, LT.newMaterial(), TGMaterial.PRESETS[keep.type] || {}, keep);
      propDone();
    });
    const rows = [typeSel, pRow('colour', colour, pColor(() => m.tint, v => { m.tint = v; }, balloon ? colour : 'Material colour'), resetMat)];
    if (m.type === 'rock') {
      const p = TGMaterial.PRESETS.rock, percent = v => Math.round(v * 100) + '%';
      const setting = (key, icon, label) => pSlider(icon, label, 0, 1, 0.01, () => m[key] ?? p[key], v => { m[key] = v; }, percent);
      rows.push(setting('scale', 'width', 'Piece size: how large the broken faces are'),
        setting('fissures', 'stroke', 'Cracks: how deep and dark the fractures look'),
        setting('depth', 'opacity', 'Depth: how strongly the faces and rim stand out'),
        setting('grit', 'grayscale', 'Surface grit: fine bumps and rough flakes'),
        setting('chips', 'bevel', 'Edge chips: how much the outline breaks up'),
        pSlider('brightness', 'Light direction', 0, 360, 1, () => ((-m.light * 180 / Math.PI) % 360 + 360) % 360, v => { m.light = -(v % 360) * Math.PI / 180; }, v => Math.round(v) + '\u00b0'),
        pSlider('rotate', 'Seed: change the arrangement of broken faces', 0, 999, 1, () => m.rockSeed ?? p.rockSeed, v => { m.rockSeed = Math.round(v); }));
    } else if (m.type === 'pencil') rows.push(pRow('colour', 'Halo', pColor(() => m.halo, v => { m.halo = v; }, 'Halo colour')),
      pSlider('width', 'Halo width', 0, 0.88, 0.01, () => m.haloW, v => { m.haloW = v; }, v => v.toFixed(2)),
      pSlider('grayscale', 'Grain', 0, 1, 0.01, () => m.grain, v => { m.grain = v; }, v => Math.round(v * 100) + '%'));
    else rows.push(...[pSlider('opacity', balloon ? 'Inflation' : 'Depth', 0, 1, 0.01, () => m.depth, v => { m.depth = v; }, v => Math.round(v * 100) + '%'),
      m.type === 'acrylic' ? null : pSlider('blur', charcoal ? 'Surface detail: strength of the pores and ridges' : 'Roughness', charcoal || balloon ? 0 : 0.03, 1, 0.01, () => m.rough, v => { m.rough = v; }, v => Math.round(v * 100) + '%'),
      pSlider('brightness', 'Light', -3.14, 3.14, 0.02, () => m.light, v => { m.light = v; }, deg)].filter(Boolean));
    if (balloon) {
      const preset = TGMaterial.PRESETS.balloon;
      const control = (key, icon, label) => pSlider(icon, label, 0, 1, 0.01,
        () => m[key] ?? preset[key], value => { m[key] = value; }, v => Math.round(v * 100) + '%');
      rows.push(control('seam', 'stroke', 'Edge seam'), control('pleats', 'grayscale', 'Wrinkles'),
        control('panels', 'width', 'Panel seams'), control('backing', 'opacity', 'Backing'),
        pRow('colour', 'Backing colour', pColor(() => m.backTint ?? preset.backTint, v => { m.backTint = v; }, 'Backing colour')));
    }
    if (m.type === 'liquid') rows.push(pSlider('bend', 'Distortion: what is behind the water, bent and magnified through it', 0, 1, 0.01, () => m.refract ?? TGMaterial.PRESETS.liquid.refract, v => { m.refract = v; }, v => Math.round(v * 100) + '%'),
      pRow('film', 'Thin film', pToggle('film', 'Thin film: a soap-bubble rainbow on the water', () => !!m.film, v => { m.film = v; })));
    if (TGMaterial.REAL[m.type] || charcoal) rows.push(pSlider('width', charcoal ? 'Grain size: size of the pores and ridges' : 'Texture scale: how big the grain, veins or flakes are', 0, 1, 0.01, () => m.scale ?? 0.5, v => { m.scale = v; }, v => Math.round(v * 100) + '%'));
    if (m.type === 'tar') {      // tar: how the goo pulls apart, strings, drips and spatters
      const P = TGMaterial.PRESETS.tar, pc = v => Math.round(v * 100) + '%', ts = (k, icon, title) => pSlider(icon, title, 0, 1, 0.01, () => m[k] ?? P[k], v => { m[k] = v; }, pc);
      rows.push(ts('fibres', 'width', 'Fibres: long gaps along thick strokes, as if pulled apart'), ts('strands', 'stroke', 'Strings: threads stretched between nearby ink'),
        ts('drips', 'opacity', 'Drips: runs hanging from edges that face down'), ts('splash', 'stipple', 'Spatter: drops thrown off the edges'),
        ts('web', 'blur', 'Web: ink close together joins in a membrane'), ts('gravity', 'opacity', 'Gravity: threads sag, drain into beads and hang where they snapped'), ts('texture', 'grayscale', 'Texture: soft swellings on the wet surface that break up its highlights'),
        pSlider('rotate', 'Variation: another arrangement of the same goo', 0, 99, 1, () => m.seed ?? 0, v => { m.seed = Math.round(v); }, v => String(Math.round(v))));
    }
    if (m.type === 'gel') rows.push(pSlider('blur', 'Glow: a soft halo of the colour round the shape', 0, 1, 0.01, () => m.glow ?? TGMaterial.PRESETS.gel.glow, v => { m.glow = v; }, v => Math.round(v * 100) + '%'));
    if (m.type !== 'pencil') {      // stipple: the lit picture as ink dots (any material)
      const st = () => m.stipple || (m.stipple = { on: false, dot: 0.6, contrast: 1 });
      rows.push(pRow('stipple', 'Stipple', pToggle('stipple', 'Stipple: the lit picture as ink dots', () => !!(m.stipple && m.stipple.on), v => { st().on = v; })));
      if (m.stipple && m.stipple.on) rows.push(
        pSlider('stipple', 'Dot size', 0, 1, 0.01, () => st().dot, v => { st().dot = v; }, v => Math.round(v * 100) + '%'),
        pSlider('contrast', 'Dot contrast: how fast light parts lose their dots', 0.3, 3, 0.01, () => st().contrast, v => { st().contrast = v; }, v => v.toFixed(2)));
    }
    rows.push(tools(pAction('material', 'More material settings (Material window)', () => togglePanel('material', true))));
    return rows;
  }
  return [];
}
