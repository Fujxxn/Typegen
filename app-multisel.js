/* Typegen app: several layers selected at once, in design mode. In the Layers window: Ctrl + click a row adds it or
   takes it away, Shift + click selects every row from the last one clicked to this one, and a drag that starts on the
   empty part of the list draws a box that selects the rows it crosses (Shift / Ctrl: added to what is selected). On the
   canvas, with the Move tool: Shift or Ctrl + click a layer adds it or takes it away, and a drag that starts on nothing
   draws a box that selects every layer it touches (Shift / Ctrl: added). A press inside the current drawing layer's own
   box still moves that layer whole, and Shift on one of its strokes still adds the stroke (app-strokes.js).
   What works on all of them: dragging one moves them together (one undo step), the arrow keys nudge them, Delete,
   Duplicate (Ctrl D), Lock, Show / Hide, dragging a row to reorder (they move as a block), and the row menu.
   The selection is MS, a Set of layer ids, used only while it holds two or more and the current layer is one of them
   (msIds); the current layer (designSel / font.design.active) stays the one Properties and the handles are about.
   Not saved, not part of undo. Hooks: msDown (mediaDown, app-design.js), the shifted paint of dragged drawing layers
   (paintLayer), msDraw (drawPickOverlay, app-pick.js). Everything else wraps the layer operations here.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js multisel */

/* ---------------- which layers are selected ---------------- */
let MS = new Set(), msAnchor = null;      // msAnchor: the row a Shift + click measures from
// the ids selected, bottom first, or [] when fewer than two are (then there is only the current layer)
function msIds() {
  if (MS.size < 2 || !designing()) return [];
  const cur = currentLayer(), ids = font.design.layers.filter(l => MS.has(l.id)).map(l => l.id);
  if (ids.length < 2 || !cur || !MS.has(cur.id)) { MS = new Set(); return []; }      // (the current layer changed some other way: the selection is over)
  return ids;
}
const msLayers = () => { const ids = msIds(); return ids.length ? ids.map(layerById) : [currentLayer()]; };
const msRefresh = () => { if (!syncLayerSelection()) renderLayers(); draw(); };
// select these layers; primary: the one that becomes the current layer (the top one otherwise)
// under a list of a few layers, until it has been done once: how several are selected (nothing else on screen says so)
const MS_HINT = 'typegen.hint.multi';
let msKnown = false;
try { msKnown = !!localStorage.getItem(MS_HINT); } catch (e) { /* storage off: said each time */ }
function msLearned() { if (msKnown) return; msKnown = true; try { localStorage.setItem(MS_HINT, '1'); } catch (e) { /* storage off */ } msHint(); }
function msHint() { const say = !msKnown && designing() && font.design.layers.length > 2; if (say !== ('hint' in lyList.dataset)) { if (say) lyList.dataset.hint = 'Shift + click selects several layers'; else delete lyList.dataset.hint; } }
function msSet(ids, primary) {
  ids = [...new Set(ids)].filter(id => layerById(id));
  if (ids.length < 2) { MS = new Set(); if (ids[0]) selectLayer(ids[0]); else msRefresh(); return; }
  const top = font.design.layers.filter(l => ids.includes(l.id)).pop(), p = layerById(ids.includes(primary) ? primary : top.id);
  if (p.kind === 'ink') { font.design.active = p.id; designSel = null; } else designSel = p.id;
  MS = new Set(ids); clearBoardSel(); msLearned();
  if (typeof strokeSelClear === 'function') strokeSelClear();
  msRefresh();
}
function msToggle(id, primary) {
  const cur = currentLayer(), ids = msIds().length ? msIds() : [cur.id];
  if (!ids.includes(id)) return msSet([...ids, id], primary ? id : cur.id);
  const rest = ids.filter(x => x !== id);
  if (rest.length) msSet(rest, id === cur.id ? rest[rest.length - 1] : cur.id);
}
function msClear() { if (MS.size) { MS = new Set(); msRefresh(); } }

/* ---------------- the layer operations, on all of them ---------------- */
{
  const sel0 = selectLayer, del0 = deleteLayer, dup0 = duplicateLayer, mov0 = moveLayer, set0 = setLayer, ren0 = renderLayers, syn0 = syncLayerSelection;
  selectLayer = function (id) { MS = new Set(); msAnchor = id; return sel0.apply(this, arguments); };      // (a plain selection: one layer)
  renderLayers = function () { const r = ren0.apply(this, arguments); msRows(); msHint(); return r; };
  syncLayerSelection = function () { const r = syn0.apply(this, arguments); if (r) msRows(); return r; };
  deleteLayer = function (id) { return msIds().length && MS.has(id) ? msDelete() : del0.apply(this, arguments); };
  duplicateLayer = function (id) {
    const ids = msIds();
    if (!ids.length || !MS.has(id)) return dup0.apply(this, arguments);
    checkpoint();
    const cp = checkpoint, copies = [];
    checkpoint = () => {};              // (one undo step for all of them)
    try { for (const i of ids) { dup0(i); copies.push(font.design.layers[layerIndex(i) + 1].id); } } finally { checkpoint = cp; }
    msSet(copies);
  };
  // dragged in the Layers window: they go together, in their order, to where the dragged one was dropped
  moveLayer = function (id, to) {
    const ids = msIds(), ls = font.design.layers, from = layerIndex(id);
    if (!ids.length || !MS.has(id) || from < 0) return mov0.apply(this, arguments);
    to = clamp(to, 0, ls.length - 1);
    const before = from < to ? to + 1 : to, rest = ls.filter(l => !MS.has(l.id)), k = ls.slice(0, before).filter(l => !MS.has(l.id)).length;
    const next = [...rest.slice(0, k), ...ls.filter(l => MS.has(l.id)), ...rest.slice(k)];
    if (next.every((l, i) => l === ls[i])) return;
    checkpoint();
    ls.splice(0, ls.length, ...next);
    renderLayers(); draw(); scheduleSave();
  };
  setLayer = function (id, props, undoable = true) {
    const ids = msIds();
    if (!ids.length || !MS.has(id) || !props || !('visible' in props || 'locked' in props)) return set0.apply(this, arguments);
    const cur = currentLayer().id;
    if (undoable) checkpoint();
    for (const i of ids) set0(i, props, false);
    msSet(ids, cur);
  };
}
function msDelete() {
  const ids = msIds(), ls = font.design.layers;
  if (!ids.length) return;
  checkpoint();
  const at = Math.min(...ids.map(layerIndex));
  font.design.layers = ls.filter(l => !MS.has(l.id));
  const now = font.design.layers;
  if (!now.some(l => l.kind === 'ink')) now.splice(Math.min(at, now.length), 0, newInkLayer(layerName('ink')));      // a canvas keeps one ink layer to draw on
  if (designSel && MS.has(designSel)) designSel = null;
  if (MS.has(font.design.active)) { const below = now.slice(0, at).reverse().find(l => l.kind === 'ink'); font.design.active = (below || now.find(l => l.kind === 'ink')).id; }
  MS = new Set();
  toast('Deleted ' + ids.length + ' layers (Ctrl Z brings them back)');
  renderLayers(); draw(); scheduleSave();
}
function msNudge(dx, dy) {
  const ls = msLayers().filter(l => !l.locked);
  if (!ls.length) return;
  nudgeStep1(ls.map(l => l.id).join());
  for (const l of ls) {
    if (isBox(l)) { l.x += dx; l.y += dy; }
    else if (!isEmpty(l)) { shiftGlyph(l, dx, dy, { cells: [...l.cells], strokes: l.strokes, paths: l.paths }); designCache.delete(l); }
  }
  groupsAfterMove(ls.map(l => l.id), dx, dy);      // (masks of groups and of layers with nothing drawn: app-groups.js)
  if (typeof adoptLayers === 'function') adoptLayers();
  draw(); layersSoon(); scheduleSave();
}

/* ---------------- the Layers window: Ctrl / Shift + click, a box dragged from the empty part ---------------- */
function msRows() {
  if (!designing() || !layout.layers.open) return;
  const ids = new Set(msIds()), cur = currentLayer();
  for (const r of lyList.querySelectorAll('.ly-row')) r.classList.toggle('sel', ids.has(r.dataset.id) && !(cur && cur.id === r.dataset.id));
}
const msRowOf = ev => { const t = ev.target; return t && t.closest && !t.closest('button, .ly-op.slid, .ly-rename, input') ? t.closest('.ly-row') : null; };
lyList.addEventListener('click', ev => {
  const row = msRowOf(ev);
  if (!row || !(ev.shiftKey || ev.ctrlKey || ev.metaKey)) return;
  ev.stopPropagation(); ev.preventDefault();
  const id = row.dataset.id, ls = font.design.layers;
  if (ev.shiftKey) {                    // from the last row clicked to this one (Ctrl too: added to what is selected)
    const a = layerIndex(msAnchor && layerById(msAnchor) ? msAnchor : currentLayer().id), b = layerIndex(id);
    const range = ls.slice(Math.min(a, b), Math.max(a, b) + 1).map(l => l.id);
    msSet(ev.ctrlKey || ev.metaKey ? [...msIds(), ...range] : range, id);
  } else { msToggle(id, true); msAnchor = id; }
}, true);
lyList.addEventListener('contextmenu', ev => {      // right-click on one of several selected rows: what can be done to all
  const row = msRowOf(ev), ids = msIds();
  if (!row || !ids.length || !MS.has(row.dataset.id)) return;
  ev.preventDefault(); ev.stopPropagation();
  layerMenu(ev.clientX, ev.clientY);      // (app-groups.js: the Layer menu for several)
}, true);
lyList.addEventListener('pointerdown', ev => {
  if (ev.button || ev.target !== lyList || !designing() || ev.offsetX > lyList.clientWidth) return;      // (not the scrollbar)
  const add = ev.shiftKey || ev.ctrlKey || ev.metaKey, base = add ? (msIds().length ? msIds() : [currentLayer().id]) : [];
  const x0 = ev.clientX, y0 = ev.clientY, band = mk('div', { className: 'ly-band' });
  let moved = false;
  const move = e2 => {
    if (!moved && Math.hypot(e2.clientX - x0, e2.clientY - y0) < 4) return;
    if (!moved) { moved = true; document.body.append(band); }
    const top = Math.min(y0, e2.clientY), bot = Math.max(y0, e2.clientY), lr = lyList.getBoundingClientRect();
    Object.assign(band.style, { left: Math.max(lr.left, Math.min(x0, e2.clientX)) + 'px', top: Math.max(lr.top, top) + 'px', width: Math.min(lr.right, Math.max(x0, e2.clientX)) - Math.max(lr.left, Math.min(x0, e2.clientX)) + 'px', height: Math.max(0, Math.min(lr.bottom, bot) - Math.max(lr.top, top)) + 'px' });
    const hit = [...lyList.querySelectorAll('.ly-row')].filter(r => { const b = r.getBoundingClientRect(); return b.bottom > top && b.top < bot; }).map(r => r.dataset.id);
    const ids = [...base, ...hit];
    if (ids.length) msSet(ids, hit[0]);
  };
  const up = () => {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    band.remove();
    if (!moved && !add) msClear();      // (a click on the empty part: one layer again)
  };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
});

/* ---------------- the canvas: Shift / Ctrl + click, a box dragged from nothing, moving them together ---------------- */
// true: the press was taken here (mediaDown, app-design.js, asks first)
function msDown(p, e) {
  if (!e || e.button !== 0 || tool !== 'move' || textEd) return false;
  const s = selMedia(), mod = e.shiftKey || e.ctrlKey || e.metaKey;
  if (s && (tfModeOf(s) !== 'free' || tfActive(s) || cornerAt(p, s) >= 0 || rotAt(p, s) || cornerRotAt(p, s))) return false;      // (its handles, a transform: theirs)
  if (e.altKey && !e.ctrlKey && !e.metaKey && altDupeDown(p, e)) return true;      // Alt-drag: a copy, dragged off (with Shift: straight)
  const stack = moveStack(p), top = stack[0] || null, ids = msIds();
  if (mod && top) {
    // (Shift on a stroke of the current drawing layer adds the stroke: app-strokes.js)
    if (e.shiftKey && !e.ctrlKey && !e.metaKey && !ids.length && !designSel && top === designInk() && typeof strokeAt === 'function' && strokeAt(top, p)) return false;
    msToggle(top.id, false);
    return true;
  }
  if (!mod && ids.length) {
    const hit = stack.find(l => MS.has(l.id)) || inkHeld(p);      // (between the letters of a text of them too: app-pick.js)
    if (hit) return msMoveStart(p, e, hit);
    MS = new Set();                     // (a press on another layer, or on nothing: the selection is over)
  }
  if (top || (s && s.visible && !s.locked && inOutline(s, p.x, p.y))) return false;
  if (!mod && !designSel) {             // inside the current drawing layer's own box: it is moved whole, as before
    const l = designInk(), b = l && l.visible && !l.locked && !isEmpty(l) ? inkBounds(l) : null;
    if (b && p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3]) return false;
  }
  drag = { k: 'band', at: [p.x, p.y], to: [p.x, p.y], s0: [e.clientX, e.clientY], add: mod, base: mod ? (ids.length ? ids : designSel ? [designSel] : []) : [] };
  draw();
  return true;
}
function msBandHits(d) {
  const x0 = Math.min(d.at[0], d.to[0]), x1 = Math.max(d.at[0], d.to[0]), y0 = Math.min(d.at[1], d.to[1]), y1 = Math.max(d.at[1], d.to[1]);
  return font.design.layers.filter(l => { if (!l.visible || l.locked) return false; const b = layerBounds(l); return !!b && b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1; });
}
function msMoveStart(p, e, hit) {
  const ls = msLayers().filter(l => !l.locked);
  if (!ls.length) return true;
  checkpoint();
  const ink = ls.filter(l => l.kind === 'ink' && !isEmpty(l));
  drag = { k: 'multi', at: [p.x, p.y], s0: [e.clientX, e.clientY], hit: hit.id, off: [0, 0], whole: ink.some(l => l.cells.size),
    box: ls.filter(isBox).map(l => ({ l, x: l.x, y: l.y })),
    ink: ink.map(l => ({ l, base: { cells: [...l.cells], strokes: l.strokes, paths: l.paths } })), inkIds: new Set(ink.map(l => l.id)) };
  draw();
  return true;
}
/* ----- Alt-drag duplicates, as in Photoshop and Illustrator ----- */
// Alt + press with the Move tool: what is under the pointer is copied right above itself and the copy is dragged (the
// several selected, a selected group as a whole group, else the top layer there; on an empty part of an artboard, the
// artboard: boardAltDrag, app-boards.js). One undo step; an Alt-click that does not move leaves no copy (msDragEnd).
function altDupeDown(p, e) {
  const held = inkHeld(p), stack = held ? [held, ...moveStack(p)] : moveStack(p), top = stack[0] || null;      // (between the letters of the text in hand too: app-pick.js)
  if (!top) {
    const b = typeof boardAt === 'function' ? boardAt(p) : null;
    return !!(b && typeof boardAltDrag === 'function' && boardAltDrag(b, p));
  }
  const g = typeof currentGroup === 'function' ? currentGroup() : null, inG = g && groupLayers(g.id).some(l => l.id === top.id);
  const sel = msIds().length && stack.some(l => MS.has(l.id)) ? msLayers() : inG ? groupLayers(g.id) : [top];
  const ls = font.design.layers.filter(l => sel.includes(l));      // (in stack order)
  if (!ls.length || ls.some(l => l.locked)) return false;
  const ids = new Set(ls.map(l => l.id)), gs = groupList().filter(x => { const k = groupLayers(x.id); return k.length && k.every(l => ids.has(l.id)); });
  const last = ls[ls.length - 1], at = font.design.layers.indexOf(last) + 1, parent = inG ? g.parent : last.group;
  const before = new Set(font.design.layers.map(l => l.id)), was = { sel: designSel, ms: msIds(), g: g ? g.id : null };
  checkpoint();
  layersIn(layersOut(ls, gs), at, parent, 0);
  const copies = font.design.layers.filter(l => !before.has(l.id)), hit = copies[ls.indexOf(top)] || copies[copies.length - 1];
  const ink = copies.filter(l => l.kind === 'ink' && !isEmpty(l));
  drag = { k: 'multi', at: [p.x, p.y], s0: [e.clientX, e.clientY], hit: hit.id, off: [0, 0], whole: ink.some(l => l.cells.size), dupe: copies.map(l => l.id), was,
    box: copies.filter(isBox).map(l => ({ l, x: l.x, y: l.y })),
    ink: ink.map(l => ({ l, base: { cells: [...l.cells], strokes: l.strokes, paths: l.paths } })), inkIds: new Set(ink.map(l => l.id)) };
  draw();
  return true;
}

// (both drags are the canvas's own while they last: the app's pointer handlers never see their moves)
addEventListener('pointermove', e => {
  const d = drag;
  if (!d || (d.k !== 'band' && d.k !== 'multi')) return;
  e.stopPropagation();
  const p = gpos(e);
  if (d.k === 'band') { d.to = [p.x, p.y]; return drawSoon(); }
  if (pressStill(e)) return;            // (a click that shakes: app-design.js)
  let [dx, dy] = moveSnap(d, [...d.box, ...d.ink].map(k => k.l), p.x - d.at[0], p.y - d.at[1], d.dupe ? { shiftKey: e.shiftKey } : e);      // (Alt held for a copy does not turn snapping off)
  if (d.whole) { dx = Math.round(dx); dy = Math.round(dy); }      // (grid cells move by whole units)
  d.off = [dx, dy];
  for (const k of d.box) { k.l.x = k.x + dx; k.l.y = k.y + dy; }      // (drawing layers are painted shifted, paintLayer, and shifted for real when the pen lifts)
  drawSoon();
}, true);
function msDragEnd(e) {
  const d = drag;
  if (!d || (d.k !== 'band' && d.k !== 'multi')) return;
  e.stopPropagation();
  drag = null;
  if (typeof flushDeferred === 'function') flushDeferred();
  const still = Math.hypot(e.clientX - d.s0[0], e.clientY - d.s0[1]) <= 3;
  if (d.k === 'band') {
    const ids = still ? d.base : [...d.base, ...msBandHits(d).map(l => l.id)];
    if (still && !d.add) { if (typeof strokeSelClear === 'function') strokeSelClear(); MS = new Set(); designSel = null; return msRefresh(); }      // a click on nothing: nothing selected
    if (ids.length) { const hit = msBandHits(d).pop(); msSet(ids, hit && !still ? hit.id : undefined); if ([...new Set(ids)].some(id => isBox(layerById(id)))) moveToolFor(); } else msRefresh();
    return;
  }
  const [dx, dy] = d.off;
  if (!dx && !dy && d.dupe) {           // an Alt-click that did not move: no copy after all (back to the step made before it)
    const keep = typeof designKeep === 'function' ? designKeep() : null;
    font = keepState(deserialize(hist.pop())); redoBack();
    designSel = d.was.sel; MS = new Set(d.was.ms);      // (what was selected before the press; it was left on the copy that went)
    afterLoad(false, keep);
    if (d.was.g) selectGroup(d.was.g); else msRefresh();
    syncUndo();
    return;
  }
  if (!dx && !dy) {                     // a click: no history step; on one of them without moving: that layer alone
    stepBack();
    if (still && !(typeof currentGroup === 'function' && currentGroup())) selectLayer(d.hit); else draw();      // (a group selected stays: a double-click goes in, app-groups.js)
    return;
  }
  for (const k of d.ink) {
    const kept = designCache.get(k.l);
    shiftGlyph(k.l, dx, dy, k.base);
    const moved = kept && typeof inkShifted === 'function' ? inkShifted(k.base, kept, dx, dy) : null;      // (its traced contours shifted, if its brushes allow: app-design.js)
    if (moved) designCache.set(k.l, moved); else designCache.delete(k.l);
  }
  groupsAfterMove(msIds().filter(id => !layerById(id).locked), dx, dy);      // (app-groups.js)
  adoptMoved([...d.box, ...d.ink].map(k => k.l));
  draw(); layersSoon(); scheduleSave();
}
addEventListener('pointerup', msDragEnd, true);
addEventListener('pointercancel', msDragEnd, true);

/* ----- keys, while several are selected ----- */
addEventListener('keydown', e => {
  if (!designing() || textEd || !msIds().length) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  if (typeof strokeSelCount === 'function' && strokeSelCount()) return;      // (selected strokes take the keys first)
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, take = () => { e.preventDefault(); e.stopPropagation(); };
  if (e.key === 'Escape') { if (MT) return; take(); msClear(); }      // (MT: Free Transform of several, its own Esc: app-groups.js)
  else if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey) { take(); msDelete(); }
  else if (arrows[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey && !(t && t.closest && t.closest('#p-layers'))) { take(); const k = nudgeStep(e.shiftKey, msLayers()); msNudge(arrows[e.key][0] * k, arrows[e.key][1] * k); }
}, true);

/* ----- drawn over the design (drawPickOverlay, app-pick.js): each selected layer's box, the box being dragged ----- */
function msDraw() {
  if (!designing()) return;
  const band = drag && drag.k === 'band' ? drag : null;
  const ids = band ? [...new Set([...band.base, ...msBandHits(band).map(l => l.id)])] : msIds();
  if (!ids.length && !band) return;
  const X = x => Math.round(view.x + x * view.z) + 0.5, Y = y => Math.round(view.y + y * view.z) + 0.5;
  ctx.save();
  ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1;
  for (const id of ids) {
    const l = layerById(id), b = l && l.visible ? layerBounds(l) : null;
    if (!b) continue;
    const o = drag && drag.k === 'multi' && drag.inkIds.has(id) ? drag.off : [0, 0];
    ctx.beginPath(); ctx.rect(X(b[0] + o[0]), Y(b[1] + o[1]), X(b[2] + o[0]) - X(b[0] + o[0]), Y(b[3] + o[1]) - Y(b[1] + o[1])); strokeSel(1);
  }
  if (band) {
    const x = X(Math.min(band.at[0], band.to[0])), y = Y(Math.min(band.at[1], band.to[1])), w = X(Math.max(band.at[0], band.to[0])) - x, h = Y(Math.max(band.at[1], band.to[1])) - y;
    ctx.fillStyle = 'rgba(13, 153, 255, 0.12)'; ctx.fillRect(x, y, w, h);
    ctx.setLineDash([4, 3]); ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}
