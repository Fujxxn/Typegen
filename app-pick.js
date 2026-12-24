/* Typegen app: picking layers by their pixels with the Move tool in design mode.
   Shares one scope with the other app files (classic scripts, loaded in order by index.html; see app.js).
   pickStack(p): every visible layer whose own painted pixels lie under the pointer (within PICK_R screen px), top first:
   each candidate (its bounds near p) is painted alone into a tiny canvas centred on p and its alpha read. A picture's
   see-through parts, the space round a drawing and a box's empty corners don't count; a text box is still caught
   between its letters when nothing else is there. Clip layers count only where their base has ink, a board's layers
   only inside a clipping board.
   mediaDown (app-design.js) asks pickDown which layer a press takes: the selected layer if it is in the stack (so it
   can be dragged even under others), else the top one. A click that does not move (pickUp, from endDrag) on a spot
   with more than one layer steps to the next one down, round and round, and opens the stack panel (.pick-pop):
   frosted glass beside the pointer listing those layers with their thumbnails, the chosen one lit; a row picks its
   layer, hovering a row outlines that layer on the canvas. While it is open the layers above the hovered (or chosen)
   one are drawn faint (pickGhost), so a layer under an opaque picture shows. The panel goes away when the pointer leaves it far behind, on Esc, or on a
   press elsewhere.
*/
'use strict';

/* ---------------- picking by pixels ---------------- */
const PICK_R = 3;                       // screen px round the pointer that still count as on a layer
const pickCv = document.createElement('canvas');
pickCv.width = pickCv.height = PICK_R * 2 + 1;
const pickG = pickCv.getContext('2d', { willReadFrequently: true });
let pickMemo = null;                    // { key, t, out }: one hover position is not painted twice
// true: layer l paints a pixel within PICK_R of p
function pickHits(l, p) {
  const n = pickCv.width, s = view.z;
  pickG.setTransform(1, 0, 0, 1, 0, 0);
  Object.assign(pickG, { globalCompositeOperation: 'source-over', globalAlpha: 1, filter: 'none', shadowColor: 'transparent' });
  pickG.clearRect(0, 0, n, n);
  pickG.setTransform(s, 0, 0, s, PICK_R + 0.5 - p.x * s, PICK_R + 0.5 - p.y * s);
  const was = fxNoFx;
  fxNoFx = true;                        // (the layer's own pixels: no shadows or Layer Style reach)
  try { paintLayer(pickG, l, true); } catch (e) { return false; } finally { fxNoFx = was; }
  const d = pickG.getImageData(0, 0, n, n).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 10) return true;
  return false;
}
function pickStack(p) {
  const ls = font.design.layers, key = [p.x, p.y, view.z, ls.length, hist.length, designSel, font.design.active].join('|'), now = performance.now();
  if (pickMemo && pickMemo.key === key && pickMemo.ls === ls && now - pickMemo.t < 120) return pickMemo.out;
  const r = (PICK_R + 0.5) / view.z, out = [], baseHit = new Map();
  // (a layer with an Array or a Mirror is hit on any of its copies: app-layermods.js)
  const PICK_R0 = r;
  const copies = l => (typeof lmodPoints === 'function' ? lmodPoints(l, p) : [p]);      // (p as it lies in the layer itself, for each copy: an Array's steps, a Mirror's folds)
  const near = (l, q) => { const b = layerBox(l), r = PICK_R0 + (l.stroke ? strokeReach(l) : 0); return b && q.x >= b[0] - r && q.x <= b[2] + r && q.y >= b[1] - r && q.y <= b[3] + r; };
  const hits = l => {
    if (baseHit.has(l)) return baseHit.get(l);
    const bd = typeof boardOf === 'function' ? boardOf(l) : null;
    const h = (!bd || bd.clip === false || (r => p.x >= r[0] && p.x <= r[0] + r[2] && p.y >= r[1] && p.y <= r[1] + r[3])(boardCut(bd))) && copies(l).some(q => near(l, q) && pickHits(l, q));
    baseHit.set(l, h);
    return h;
  };
  for (let i = ls.length - 1; i >= 0; i--) {
    const l = ls[i];
    if (!l.visible) continue;
    if (l.clip) {                       // shows only inside its base (the first layer below with clip off)
      let j = i - 1;
      while (j >= 0 && ls[j].clip) j--;
      const base = ls[j];
      if (!base || !base.visible || !hits(base)) continue;
    }
    if (hits(l)) out.push(l);
  }
  if (!out.length) {                    // between a text box's letters: the box itself
    for (let i = ls.length - 1; i >= 0; i--) if (ls[i].visible && (ls[i].kind === 'text' || ls[i].kind === 'frame3d') && copies(ls[i]).some(q => inOutline(ls[i], q.x, q.y))) { out.push(ls[i]); break; }
  }
  pickMemo = { key, ls, t: now, out };      // (ls: after an undo the design's layers are other objects; a press right then took hold of the old ones, and the drag moved nothing)
  return out;
}
// Files just placed (made: a run of layers, above the layer that was current) go over what would hide them: where most of
// their place is painted by layers further up, they move above the highest of those (above its whole group, if they are not in it).
// g: the group they came in, when they have one of their own (or a list: groups, and layers in none of them). drawn: put where the pointer was (a shape, a text): a picture over
// any part of them is enough.
function placeInSight(made, g, drawn) {
  const ls = font.design.layers, bs = made.map(layerBox).filter(Boolean);
  if (!bs.length) return;
  const x0 = Math.min(...bs.map(b => b[0])), y0 = Math.min(...bs.map(b => b[1])), x1 = Math.max(...bs.map(b => b[2])), y1 = Math.max(...bs.map(b => b[3]));
  const at = Math.max(...made.map(l => ls.indexOf(l)));
  let over = null, n = 0, pic = false;
  for (const u of [0.15, 0.5, 0.85]) for (const v of [0.15, 0.5, 0.85]) {
    const top = pickStack({ x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * v }).find(l => ls.indexOf(l) > at);
    if (!top) continue;
    n++;
    if (['media', 'smart', 'frame3d'].includes(top.kind)) pic = true;
    if (!over || ls.indexOf(top) > ls.indexOf(over)) over = top;
  }
  if (n < 5 && !(drawn && pic)) return;
  const tops = g ? [].concat(g) : made, own = groupChain(tops[0]).map(q => q.id), out = groupChain(over).find(q => !own.includes(q.id)), into = out ? out.parent : over.group;
  if (out) over = groupLayers(out.id).pop();
  for (const o of tops) { const k = o.kind ? 'group' : 'parent'; if (into) o[k] = into; else delete o[k]; }
  for (const l of made) ls.splice(ls.indexOf(l), 1);
  let to = ls.indexOf(over) + 1;
  while (ls[to] && ls[to].clip && (ls[to].group || '') === (into || '')) to++;      // (not between it and what is clipped to it: that would be clipped to these)
  ls.splice(to, 0, ...made);
}
// the layer counted as selected: the selected picture or text box, else the current drawing layer
const pickCurrent = () => selMedia() || (designSel ? null : designInk());
// Auto-select for the tools that change what is already there, as Photoshop's Move tool does with Auto-Select: Layer
// (the topmost layer with a pixel under the pointer becomes the current one). A press with the Eraser on a drawing or a
// picture, or with Edit points / Thickness on a drawing, takes that layer first, so the tool works on what was pressed.
// A layer above the current one always wins; one below it only where the current layer is not (off a drawing's ink,
// outside a picture's box: so a hole just rubbed in a picture does not hand the Eraser to what shows through it).
// Locked layers and empty canvas change nothing. Called before any tool sees the press (app-retouch.js's pointer-down).
// While a picture is being rubbed, a press on another layer keeps what was rubbed and carries on there (rubHop,
// app-retouch.js). true: the press is taken.
const AUTO_SELECT = { eraser: ['ink', 'media'], stamp: ['media'], heal: ['media'], spot: ['media'], node: ['ink'], width: ['ink'] };
function toolAutoSelect(e) {
  const kinds = AUTO_SELECT[tool];
  if (!kinds || !designing() || e.target !== cv || e.button !== 0 || spaceDown || zoomKey) return;
  const rub = typeof RT !== 'undefined' && RT && RT_TOOLS[tool] && RT.mode === RT_TOOLS[tool] && (RT.viaTool || RT.mode === 'rub') ? RT : null;
  if ((typeof RT !== 'undefined' && RT && !rub) || (typeof ERASE !== 'undefined' && ERASE) || (typeof SEL !== 'undefined' && SEL)) return;
  const ok = l => !l.locked && kinds.includes(l.kind) && (l.kind !== 'media' || MEDIA.get(l.media.id)?.type === 'image');
  const p = gpos(e), stack = pickStack(p).filter(ok), top = stack[0], cur = rub ? rub.layer : pickCurrent(), ls = font.design.layers;
  if (!top || top === cur) return;
  if (cur && ls.indexOf(top) < ls.indexOf(cur) && (stack.includes(cur) || (isBox(cur) && ok(cur) && inOutline(cur, p.x, p.y)))) return;
  if (rub) { rubHop(top, e); return true; }
  selectLayer(top.id);
}
// The current drawing while the pointer is inside its outline, off its paint, over a layer below it (a photo behind it): a drag
// there moves the whole drawing, as beside it on empty canvas (it took the photo, and on its paint one stroke). A click that does
// not move takes what is under it (pickUp). null: anything else is there, or it is another group's.
// The same for a selected text (or smart object) between its letters (its box), alone or one of several: over a photo, or its own copy a little
// off, half of the places to take hold of a word took the thing behind it.
function inkHeld(p) {
  const top = moveStack(p)[0], ls = font.design.layers;
  return top && msLayers().find(l => {
    if (!l || (!['text', 'smart'].includes(l.kind) && (l.kind !== 'ink' || msIds().length)) || l.adjust || l.locked || !l.visible || ls.indexOf(top) >= ls.indexOf(l)) return false;
    if (l.kind !== 'ink') return inOutline(l, p.x, p.y);
    if (isEmpty(l) || (top.group && top.group !== l.group)) return false;
    const b = layerBounds(l);
    return b && p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3];
  }) || null;
}
let pickPress = null;                   // the press being picked: { layer, stack, keep, at: [clientX, clientY] }
// which layer a Move-tool press takes (null: none; the caller keeps its old behaviour)
function pickDown(p, e) {
  const stack = moveStack(p), cur = pickCurrent(), s = selMedia();      // (never a locked layer: app-design.js)
  let layer = null, keep = false;
  if (cur && (stack.includes(cur) || inkHeld(p) === cur)) { layer = cur; keep = true; }
  else if (stack.length) layer = stack[0];
  else if (s && s.visible && !s.locked && inOutline(s, p.x, p.y)) { layer = s; keep = true; }      // (a see-through part of the selected picture still drags it)
  pickPress = layer ? { layer, stack, keep, at: [e ? e.clientX : p.sx, e ? e.clientY : p.sy] } : null;
  return layer;
}
// the press ended (endDrag): a click without moving steps through the stack and shows it
function pickUp(d, ev) {
  const pk = pickPress;
  pickPress = null;
  if (!(d.k === 'media' || d.k === 'move')) return;
  if (!pk) { pickClose(); return; }
  if (ev && Math.hypot(ev.clientX - pk.at[0], ev.clientY - pk.at[1]) > 3) { pickClose(); return; }
  const held = !!pk.stack.length && !pk.stack.includes(pk.layer);      // (inkHeld: a click is for the layer under it)
  if (pk.stack.length < 2) { pickClose(); if (held && pk.stack[0]) pickChoose(pk.stack[0]); return; }
  let l = pk.layer;
  if (pk.keep) { const i = pk.stack.indexOf(l); l = pk.stack[(i + 1) % pk.stack.length]; }
  pickChoose(l);
  pickOpen(pk.stack, pk.at[0], pk.at[1]);
}
function pickChoose(l) {
  if (!l || !layerById(l.id)) return;
  selectLayer(l.id);                    // (a drawing layer becomes the current one, a box is selected)
  if (pickEl.classList.contains('in')) pickSync();
}

/* ----- the stack panel: frosted glass beside the pointer ----- */
const pickEl = document.createElement('div');
pickEl.className = 'pick-pop'; pickEl.hidden = true; pickEl.setAttribute('role', 'listbox'); pickEl.setAttribute('aria-label', 'Layers under the pointer');
document.body.append(pickEl);
let pickList = [], pickAt = [0, 0], pickHover = null;
const PICK_TW = 30, PICK_TH = 21;
function pickOpen(stack, x, y) {
  pickList = stack.slice(); pickAt = [x, y]; pickHover = null;
  pickEl.innerHTML = '';
  for (const l of pickList) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pp-row'; b.dataset.id = l.id; b.title = l.name;
    const th = document.createElement('canvas'), d = window.devicePixelRatio || 1;      // its thumbnail, as in the Layers panel (app-layers.js)
    th.width = PICK_TW * d; th.height = PICK_TH * d; th.className = 'pp-thumb';
    try { paintThumb(th, l, {}, PICK_TW, PICK_TH, d); } catch (e) { /* (a picture still loading: a blank thumbnail) */ }
    const name = document.createElement('span'); name.textContent = l.name;
    b.append(th, name);
    b.onclick = () => { pickChoose(l); draw(); };
    b.onpointerenter = () => { pickHover = l; draw(); };
    b.onpointerleave = () => { if (pickHover === l) { pickHover = null; draw(); } };
    pickEl.append(b);
  }
  pickEl.hidden = false;
  const r = pickEl.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
  let px = x + 16, py = y + 12;
  if (px + r.width > vw - 8) px = x - 16 - r.width;
  if (py + r.height > vh - 8) py = Math.max(8, vh - 8 - r.height);
  pickEl.style.left = Math.max(8, px) + 'px'; pickEl.style.top = py + 'px';
  pickSync();
  requestAnimationFrame(() => pickEl.classList.add('in'));
  draw();                               // (the layers above the chosen one turn see-through: pickGhost)
}
// While the panel is open the layers above the hovered row's layer (or the chosen one) are drawn faint, so a layer
// hidden under an opaque picture can be seen and picked. drawDesignLayers asks for each layer index.
const PICK_GHOST = 0.15;
function pickGhost(i) {
  if (pickEl.hidden) return false;
  const t = pickHover || pickCurrent(), ls = font.design.layers, k = t ? ls.indexOf(t) : -1;
  return k >= 0 && i > k && pickList.some(l => ls.indexOf(l) > k);
}
function pickSync() {
  const cur = pickCurrent();
  for (const b of pickEl.children) b.classList.toggle('on', !!cur && b.dataset.id === cur.id);
}
function pickClose() {
  if (pickEl.hidden) return;
  pickEl.classList.remove('in'); pickEl.hidden = true; pickList = []; pickHover = null;
  draw();
}
// the hovered row's layer, outlined on the canvas (drawDesignOverlay calls this)
function drawPickOverlay() {
  if (typeof msDraw === 'function') msDraw();      // (several layers selected, the selection box being dragged: app-multisel.js)
  if (typeof lmodDrawSel === 'function') lmodDrawSel();      // (the selected layer's Array copies, outlined: app-layermods.js)
  if (typeof vgDraw === 'function') vgDraw();      // (a 3D layer's rotate gizmo: app-volgizmo.js)
  const l = pickHover && layerById(pickHover.id);
  if (!l || pickEl.hidden) return;
  const b = layerBox(l);
  if (!b) return;
  const x0 = Math.round(view.x + b[0] * view.z) + 0.5, y0 = Math.round(view.y + b[1] * view.z) + 0.5;
  const x1 = Math.round(view.x + b[2] * view.z) + 0.5, y1 = Math.round(view.y + b[3] * view.z) + 0.5;
  ctx.save(); ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.restore();
}
document.addEventListener('pointerdown', e => { if (!pickEl.hidden && !pickEl.contains(e.target) && e.target !== cv) pickClose(); }, true);
document.addEventListener('pointermove', e => { if (!pickEl.hidden && !pickEl.contains(e.target) && Math.hypot(e.clientX - pickAt[0], e.clientY - pickAt[1]) > 140) pickClose(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pickEl.hidden) pickClose(); }, true);
cv.addEventListener('wheel', pickClose, { passive: true });
