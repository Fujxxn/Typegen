/* Typegen app: layer groups and the layer commands that work on whole layers, in design mode (Photoshop's Layer menu).
   Groups (layerSection): font.design.groups = [{ id, name, parent, visible, opacity, blend, open, userMask }]; a layer names
   its group with l.group, a group the one it is in with parent. The layer list stays flat, bottom first, as Photoshop's
   own records are: a group's layers are one run of it (groupsTogether keeps it so), so nothing that walks the layers
   needs to know about groups. A group's blend is 'passThrough' (its layers blend with everything below) or a blend mode
   (they are drawn together first); its opacity and its mask are on all of it. A hidden group hides its layers through
   their own `visible` (l.gHid remembers which to show again), so picking, exports and bounds leave them out by themselves.
   Selecting a group selects its layers (app-multisel.js) and makes it the current group (currentGroup).
   Also here: merge, merge visible, stamp, rasterize; arrange; align and distribute; Free Transform of several layers
   (MT); copy and paste of several; the Layer menu and its keys (Photoshop's).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js groups,layerops */
'use strict';

/* ---------------- groups as data ---------------- */
const groupList = () => font.design.groups || (font.design.groups = []);
const groupById = id => (id && font.design.groups ? font.design.groups.find(g => g.id === id) : null) || null;
// the groups a layer (or a group) is in, outermost first
function groupChain(x) {
  const out = [];
  for (let g = groupById(x.kind ? x.group : x.parent); g && out.length < 64; g = groupById(g.parent)) out.unshift(g);
  return out;
}
const rootGroup = l => groupChain(l)[0] || null;
const inGroup = (l, id) => !!l.group && groupChain(l).some(g => g.id === id);
// can this layer be clipped: is there one below it, in its own group (the lowest of a group is always drawn whole: groupsTogether)
const clipRoom = l => { const i = layerIndex(l.id); return i > 0 && (!l.group || inGroup(font.design.layers[i - 1], l.group)); };
const CLIP_NONE = l => (l && l.group ? 'The lowest layer of a group has nothing below it in the group to clip to' : 'The bottom layer has nothing below it to clip to');
const groupLayers = id => (font.design.groups && font.design.groups.length ? font.design.layers.filter(l => inGroup(l, id)) : []);
function groupBounds(id) { return boundsOf(groupLayers(id)); }
function boundsOf(ls) {
  let b = null;
  for (const l of ls) { const r = layerBounds(l); if (r) b = b ? [Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])] : r.slice(); }
  return b;
}
function cleanGroups(list, n) {
  const out = [], ids = new Set();
  for (const g of Array.isArray(list) ? list.slice(0, 4000) : []) {
    if (!g || typeof g.id !== 'string' || !/^[\w-]{1,40}$/.test(g.id) || ids.has(g.id)) continue;
    ids.add(g.id);
    const o = { id: g.id, name: typeof g.name === 'string' ? g.name.slice(0, 40) : 'Group', visible: g.visible !== false, opacity: Number.isFinite(+g.opacity) ? clamp(+g.opacity, 0, 1) : 1, open: g.open !== false };
    if (typeof g.parent === 'string') o.parent = g.parent;
    if (BLEND_IDS.includes(g.blend)) o.blend = g.blend;
    if (typeof g.psBlend === 'string') psBlendNow(o, g);      // (app-psd.js)
    const m = cleanUserMask(g.userMask); if (m) o.userMask = m;
    out.push(o);
  }
  for (const o of out) {                // a parent that is missing, or itself further up: none
    const seen = new Set([o.id]);
    for (let p = o.parent; p;) { const q = out.find(x => x.id === p); if (!q || seen.has(p)) { delete o.parent; break; } seen.add(p); p = q.parent; }
  }
  return out;
}
function groupName() { const names = new Set(groupList().map(g => g.name)); let n = 1; while (names.has('Group ' + n)) n++; return 'Group ' + n; }

/* ----- the layers as a tree: [layer | { g, items }], bottom first, runs of a group's layers together ----- */
function layerTree(ls = font.design.layers) {
  if (!font.design.groups || !font.design.groups.length) return ls;
  const root = [], open = [];           // open: the groups the last layer was in, outermost first, with their item lists
  for (const l of ls) {
    const ch = l.group ? groupChain(l) : [];
    let k = 0;
    while (k < open.length && k < ch.length && open[k].g === ch[k]) k++;
    open.length = k;
    for (; k < ch.length; k++) { const it = { g: ch[k], items: [] }; (k ? open[k - 1].items : root).push(it); open.push(it); }
    (open.length ? open[open.length - 1].items : root).push(l);
  }
  return root;
}
const treeLayers = it => (it.items ? it.items.flatMap(treeLayers) : [it]);
// A group's layers are one run: those apart from the rest join the topmost of them, in their order; a layer between two
// layers of a group is in it; a group with nothing in it goes. true: something changed
function groupsTogether() {
  const d = font.design, ls = d.layers;
  let changed = false;
  for (const l of ls) if (l.group && !groupById(l.group)) { delete l.group; changed = true; }
  if (!d.groups || !d.groups.length) return changed;
  const used = new Set();
  for (const l of ls) if (l.group) for (const g of groupChain(l)) used.add(g.id);
  if (d.groups.some(g => !used.has(g.id))) { d.groups = d.groups.filter(g => used.has(g.id)); changed = true; }
  if (!d.groups.length) return true;
  const build = (list, depth) => {
    // (between two of a group's layers at this depth, and in no group there itself: in it)
    const gid = list.map(l => { const g = groupChain(l)[depth]; return g ? g.id : null; });
    for (let i = 1; i < list.length - 1; i++) if (!gid[i] && gid[i - 1]) { let j = i; while (j < list.length && !gid[j]) j++; if (gid[j] === gid[i - 1] && j - i <= 1) { list[i].group = gid[i] = gid[j]; changed = true; } }
    const top = new Map(), kids = new Map();
    list.forEach((l, i) => { const g = gid[i]; if (g) { top.set(g, i); if (!kids.has(g)) kids.set(g, []); kids.get(g).push(l); } });
    const out = [];
    list.forEach((l, i) => { const g = gid[i]; if (!g) out.push(l); else if (top.get(g) === i) out.push(...build(kids.get(g), depth + 1)); });
    return out;
  };
  const out = build(ls.slice(), 0);
  if (!out.every((l, i) => l === ls[i])) { ls.splice(0, ls.length, ...out); changed = true; }
  // (the lowest layer of a group has nothing to be clipped to and is drawn whole: said so, or its artboard was taken from a layer
  // outside the group, and one artboard stood in Layers twice)
  ls.forEach((l, i) => { if (l.clip && l.group && !(i && inGroup(ls[i - 1], l.group))) { delete l.clip; changed = true; } });
  return changed;
}
// the artboard a grouped layer is on: its whole group's (undefined: not in a group; null: on none)
let groupBoardKept = null;
function groupBoardOf(l) {
  const r = l.group ? rootGroup(l) : null;
  if (!r) return undefined;
  if (!groupBoardKept) { groupBoardKept = new Map(); setTimeout(() => { groupBoardKept = null; }, 0); }
  const pinned = groupBoardKept.has(r.id) ? null : groupLayers(r.id).find(x => x.pin && x.board && boardById(x.board));
  if (pinned) groupBoardKept.set(r.id, pinned.board);
  if (!groupBoardKept.has(r.id)) { const b = groupBounds(r.id), f = b && boardAt({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 }); groupBoardKept.set(r.id, b ? (f ? f.id : null) : undefined); }
  return groupBoardKept.get(r.id);
}
// kept only within one adoptLayers: what it read may have moved by the next
const groupBoardReset = () => { groupBoardKept = null; };

/* ---------------- the current group ---------------- */
let grpSel = null;
// the group selected in Layers, while all its layers (and nothing else) are what is selected
function currentGroup() {
  if (!grpSel || !designing()) return null;
  const g = groupById(grpSel), ls = g ? groupLayers(g.id) : [];
  const now = msIds(), cur = currentLayer();
  if (!g || !ls.length || (ls.length > 1 ? now.length !== ls.length || !ls.every(l => now.includes(l.id)) : !cur || cur !== ls[0] || now.length)) { grpSel = null; return null; }
  return g;
}
function selectGroup(id) {
  const ls = groupLayers(id);
  if (!ls.length) return;
  if (ls.length > 1) msSet(ls.map(l => l.id)); else selectLayer(ls[0].id);
  grpSel = id;
  if (isBox(ls[0]) || ls.length > 1) moveToolFor();
  renderLayers(); draw();
}
{
  const sel0 = selectLayer, set0 = msSet, sl0 = setLayer, dup0 = duplicateLayer, copy0 = copyAny, paste0 = pasteOurs, tf0 = syncTfBar, scale0 = scaleDesign, turn0 = turnInk, ins0 = insertLayer, inkD0 = inkForDrawing, msd0 = msDraw, menu0 = layerMenu;
  selectLayer = function () { grpSel = null; return sel0.apply(this, arguments); };
  msSet = function () { grpSel = null; return set0.apply(this, arguments); };
  // a layer shown again in a hidden group: its group shows too
  setLayer = function (id, props) {
    if (props && props.visible === true) { const l = layerById(id); if (l) for (const x of msIds().includes(id) ? msLayers() : [l]) groupsShowFor(x); }
    return sl0.apply(this, arguments);
  };
  // a new layer goes above the current one, in its group (above the whole group, when a group is selected)
  insertLayer = function (l) {
    const g = currentGroup(), ls = font.design.layers;
    if (g) { const top = groupLayers(g.id).pop(), p = groupById(g.parent); if (p) l.group = p.id; else delete l.group; ls.splice(ls.indexOf(top) + 1, 0, l); return; }
    const cur = currentLayer(), r = ins0.apply(this, arguments);
    // (put on another artboard than that group's: over the whole group, not in it)
    const b = cur && cur.group && isBox(l) && boardList().length ? layerBox(l) : null, on = b && boardAt({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 });
    if (b && (on ? on.id : undefined) !== cur.board) { delete l.group; ls.splice(ls.indexOf(l), 1); ls.splice(ls.indexOf(groupLayers(rootGroup(cur).id).pop()) + 1, 0, l); return r; }
    if (cur && cur.group) l.group = cur.group; else delete l.group;
    return r;
  };
  inkForDrawing = function () { if (!designSel && designing()) inkOffAdjust(); return inkD0.apply(this, arguments); };
  duplicateLayer = function (id) { const g = currentGroup(); if (g && layerById(id) && inGroup(layerById(id), g.id)) return duplicateGroup(g.id); return dup0.apply(this, arguments); };
  copyAny = function () { if (designing() && (msIds().length || currentGroup() || currentLayer().adjust)) return copyLayers(); layersClip = null; return copy0.apply(this, arguments); };
  pasteOurs = function () { if (layersClip && designing()) return pasteLayers(); return paste0.apply(this, arguments); };
  syncTfBar = function () { if (alignBar()) return; return tf0.apply(this, arguments); };
  scaleDesign = function (k) { const r = scale0.apply(this, arguments); for (const o of [...font.design.layers.filter(l => l.kind === 'ink'), ...(font.design.groups || [])]) lmMap(o, (x, y) => [x * k, y * k], k); return r; };
  msDraw = function () { const r = msd0.apply(this, arguments); mtDraw(); lmOverlay(); return r; };
  layerMenu = function (x, y) {
    if (currentGroup() || msIds().length) return openPop(layerMenuItems(true), x, y, false, 'layerMenu');
    return menu0.apply(this, arguments);
  };
  // a drawing turned or slanted: its mask with it
  turnInk = function (l) {
    const had = l.userMask && l.userMask.ops.length, b = had && layerBox(l), c = had && b && (l._tc || [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]), r0 = (l._rot || 0) * Math.PI / 180, s0 = l._skx || 0;
    const r = turn0.apply(this, arguments);
    if (c) {
      const dr = (l._rot || 0) * Math.PI / 180 - r0, co = Math.cos(dr), si = Math.sin(dr), dt = Math.tan((l._skx || 0) * Math.PI / 180) - Math.tan(s0 * Math.PI / 180), c0 = Math.cos(r0), n0 = Math.sin(r0);
      lmMap(l, (x, y) => { let dx = x - c[0], dy = y - c[1]; if (dt) { const ux = c0 * dx + n0 * dy, uy = -n0 * dx + c0 * dy, sx = ux + dt * uy; dx = c0 * sx - n0 * uy; dy = n0 * sx + c0 * uy; } return [c[0] + co * dx - si * dy, c[1] + si * dx + co * dy]; });
    }
    return r;
  };
}

/* ---------------- group, ungroup, show, duplicate ---------------- */
// the layers selected (a group's, several, or the current one), bottom first
const selLayers = () => { const g = currentGroup(); return g ? groupLayers(g.id) : msLayers().filter(Boolean); };
const groupable = (base, l) => (base.group || '') === (l.group || '');
function groupSelected() {
  let ls = selLayers();
  const all = font.design.layers, cur = currentGroup();
  if (!ls.length) return;
  // (a clipped layer without the one it is clipped to: that one, and what else is clipped to it, comes along. Alone in a group it
  // would show whole, an adjustment over the whole poster)
  if (!cur) {
    const has = new Set(ls), more = new Set();
    for (const l of ls) if (l.clip) {
      let i = all.indexOf(l); while (i > 0 && all[i].clip) i--;
      if (has.has(all[i]) || !groupable(all[i], l)) continue;
      do more.add(all[i++]); while (all[i] && all[i].clip);
    }
    for (const l of has) more.delete(l);
    if (more.size) { ls = all.filter(l => has.has(l) || more.has(l)); toast(`Grouped with “${[...more][0].name}”, which “${[...has].find(l => l.clip).name}” is clipped to`); }
  }
  checkpoint();
  // where they all are already: the group common to them (a selected group is put in the new one whole)
  const chains = ls.map(l => groupChain(l).map(g => g.id)), top = ls[ls.length - 1], g = { id: layerId('G'), name: groupName(), visible: true, opacity: 1, open: true };
  let common = chains.reduce((a, c) => a.filter((id, i) => c[i] === id));
  if (cur) common = groupChain(cur).map(x => x.id);
  if (common.length) g.parent = common[common.length - 1];
  groupList().push(g);
  const taken = new Set(ls.map(l => l.id));
  // a group wholly in the selection goes in as it is; a layer of a part-selected one comes out of it
  const subs = ls.map(l => { const sub = groupChain(l)[common.length]; return sub && groupLayers(sub.id).every(x => taken.has(x.id)) ? sub : null; });
  ls.forEach((l, i) => { if (subs[i]) subs[i].parent = g.id; else l.group = g.id; });
  const rest = all.filter(l => !taken.has(l.id)), at = all.slice(0, all.indexOf(top)).filter(l => !taken.has(l.id)).length;
  all.splice(0, all.length, ...rest.slice(0, at), ...ls, ...rest.slice(at));
  groupsTogether();
  selectGroup(g.id);
  scheduleSave();
}
function ungroupSelected() {
  const g = currentGroup() || groupById(currentLayer() && currentLayer().group);
  if (!g) return toast('No group is selected');
  checkpoint();
  const ls = groupLayers(g.id);
  if (!g.visible) groupShow(g, true);
  for (const l of font.design.layers) if (l.group === g.id) { if (g.parent) l.group = g.parent; else delete l.group; }
  for (const x of groupList()) if (x.parent === g.id) { if (g.parent) x.parent = g.parent; else delete x.parent; }
  font.design.groups = groupList().filter(x => x !== g);
  grpSel = null;
  if (ls.length > 1) msSet(ls.map(l => l.id));
  renderLayers(); draw(); scheduleSave();
}
function groupShow(g, on) {
  g.visible = on;
  for (const l of groupLayers(g.id)) {
    if (!on) { if (l.visible) { l.visible = false; l.gHid = true; } }
    else if (l.gHid && groupChain(l).every(x => x.visible)) { l.visible = true; delete l.gHid; }
  }
}
function groupsShowFor(l) {
  for (const g of groupChain(l)) if (!g.visible) { g.visible = true; for (const x of groupLayers(g.id)) if (x !== l) delete x.gHid; }
  delete l.gHid;
}
function groupToggle(g) { checkpoint(); groupShow(g, !g.visible); renderLayers(); draw(); scheduleSave(); }
function groupLock(g) { const ls = groupLayers(g.id), to = !ls.every(l => l.locked); checkpoint(); for (const l of ls) l.locked = to; renderLayers(); draw(); scheduleSave(); }
function duplicateGroup(id) {
  const g = groupById(id), ls = groupLayers(id);
  if (!g) return;
  const j = JSON.stringify(layersOut(ls, groupList().filter(x => x.id === id || groupChain(x).some(y => y.id === id))));
  checkpoint();
  layersIn(JSON.parse(j), font.design.layers.indexOf(ls[ls.length - 1]) + 1, g.parent, 1);
}

/* ----- several layers copied and pasted, with their groups ----- */
let layersClip = null;                  // { json, n: pasted so far }
const layersOut = (ls, gs) => ({ groups: gs, layers: ls.map(l => ({ ...JSON.parse(JSON.stringify(l, (k, v) => (k[0] === '_' ? undefined : v))), ...(l.cells ? { cells: [...l.cells] } : {}) })) });
function layersIn(o, at, parent, shift, sight) {      // sight: over a picture that would hide them (pasted: app-pick.js)
  const gid = new Map(), lid = new Map(), was = new Set(o.groups.map(g => g.id)), used = namesUsed();
  for (const g of o.groups) gid.set(g.id, layerId('G'));
  for (const l of o.layers) lid.set(l.id, layerId(kindHook(l, 'letter')));
  for (const g of o.groups) { const c = { ...g, id: gid.get(g.id), name: was.has(g.parent) ? g.name : copyName(g.name, used) }; if (was.has(g.parent)) c.parent = gid.get(g.parent); else if (parent) c.parent = parent; else delete c.parent; lmShift(c, shift, shift); groupList().push(c); }
  const out = o.layers.map(l => {
    const c = { ...l, id: lid.get(l.id), ...(l.cells ? { cells: new Set(l.cells) } : {}) };
    if (was.has(l.group)) c.group = gid.get(l.group); else { c.name = copyName(l.name, used); if (parent) c.group = parent; else delete c.group; }
    for (const k of ['plane', 'behind', 'occlude']) if (c[k] && lid.has(c[k].layer)) c[k] = { ...c[k], layer: lid.get(c[k].layer) };
    if (shift) { if (isBox(c)) { c.x += shift; c.y += shift; } else if (!isEmpty(c)) shiftGlyph(c, shift, shift); else lmShift(c, shift, shift); }
    return c;
  });
  font.design.layers.splice(at, 0, ...out);
  if (sight) placeInSight(out, [...new Set(out.map(l => { const r = o.groups.find(q => !was.has(q.parent) && groupChain(l).some(c => c.id === gid.get(q.id))); return r ? groupById(gid.get(r.id)) : l; }))]);
  groupsTogether();
  const g = o.groups.find(x => !was.has(x.parent)), one = g && o.layers.every(l => l.group && was.has(l.group)) && o.groups.filter(x => !was.has(x.parent)).length === 1;
  if (one) selectGroup(gid.get(g.id)); else msSet(out.map(l => l.id));
  renderLayers(); draw(); scheduleSave();
}
function copyLayers() {
  const ls = selLayers(), ids = new Set(ls.map(l => l.id)), gs = groupList().filter(g => { const k = groupLayers(g.id); return k.length && k.every(l => ids.has(l.id)); });
  layersClip = { json: JSON.stringify(layersOut(ls, gs)), n: 0 };
  clipOurs = true; layerClip = null;
  toast(ls.length > 1 ? `Copied ${ls.length} layers` : `Copied “${ls[0].name}”`);
}
function pasteLayers() {
  const g = currentGroup(), sel = selLayers(), top = sel[sel.length - 1], p = g ? g.parent : top && top.group;
  checkpoint();
  layersIn(JSON.parse(layersClip.json), top ? font.design.layers.indexOf(top) + 1 : font.design.layers.length, p, ++layersClip.n, true);
  moveToolFor();
}

/* ---------------- drawing the tree ---------------- */
// the whole of what is under m is replaced, a part at a time: c = c·(1 − m) + S·m, m the mask times a
function groupLerp(c, S, a, mask, opaque) {
  const s = S.getContext('2d');
  if (mask) { s.save(); s.setTransform(1, 0, 0, 1, 0, 0); s.globalCompositeOperation = 'destination-in'; s.globalAlpha = 1; s.filter = 'none'; s.drawImage(mask, 0, 0); s.restore(); }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.filter = 'none'; c.shadowColor = 'transparent'; c.globalAlpha = a;
  if (opaque) { c.globalCompositeOperation = 'source-over'; c.drawImage(S, 0, 0); }
  else {
    c.globalCompositeOperation = 'destination-out';
    if (mask) c.drawImage(mask, 0, 0); else { c.fillStyle = '#000'; c.fillRect(0, 0, c.canvas.width, c.canvas.height); }
    c.globalCompositeOperation = 'lighter'; c.drawImage(S, 0, 0);
  }
  c.restore();
}
// one group (it: { g, items }) and the layers clipped to it, for drawItems (app-design.js). o.flat(g): draw it as if it
// were no group (only some of its layers are being merged)
function drawGroup(c, it, clips, o) {
  const g = it.g;
  if (!g.visible || !c.canvas.width || !c.canvas.height || !treeLayers(it).some(l => l.visible && (!o.only || l.board === o.only) && (!o.keep || o.keep.has(l.id)) && (!o.vr || l.adjust || layerInView(l, o.vr)))) return false;
  const mask = maskOn(g), pass = !g.blend, flat = o.flat && o.flat(g);
  if (flat || (pass && g.opacity >= 1 && !mask && !clips.length)) return drawItems(c, it.items, o);
  const S = scratchFor(c, 0);
  let moving = false;
  if (pass && !clips.length) {
    S.save(); S.setTransform(1, 0, 0, 1, 0, 0); S.drawImage(c.canvas, 0, 0); S.restore();
    moving = drawItems(S, it.items, o);
    groupLerp(c, S.canvas, g.opacity, mask ? maskCanvas(c, g, o.forExport) : null, o.opaque);
    return moving;
  }
  moving = drawItems(S, it.items, { ...o, opaque: false });
  if (mask) { S.save(); S.setTransform(1, 0, 0, 1, 0, 0); S.globalCompositeOperation = 'destination-in'; S.drawImage(maskCanvas(c, g, o.forExport), 0, 0); S.restore(); }
  for (const l of clips) if (drawClipped(S, l, o.forExport)) moving = true;
  const own = blendOwn(g);      // (a blend mode a canvas does not have: app-blend.js)
  if (own) { blendPaint(c, own, s => { s.setTransform(1, 0, 0, 1, 0, 0); s.globalAlpha = g.opacity; s.drawImage(S.canvas, 0, 0); s.globalAlpha = 1; }, { forExport: o.forExport }); return moving; }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.filter = 'none'; c.globalAlpha *= g.opacity; c.globalCompositeOperation = g.blend || 'source-over';
  c.drawImage(S.canvas, 0, 0);
  c.restore();
  return moving;
}
// a layer clipped to what is on g already, with its own blend (its blend with what it is clipped to; never past it)
function drawClipped(g, l, forExport) {
  if (l.adjust) { adjustPaint(g, l, forExport); return false; }
  let moving;
  if (!l.blend || l.blend === 'source-over') {
    g.save(); g.globalCompositeOperation = 'source-atop';
    moving = paintLayer(g, l, forExport);
    g.restore();
    return moving;
  }
  const own = blendOwn(l);
  if (own) return blendPaint(g, own, S => paintLayer(S, l, forExport), { l, forExport, op: 'source-atop' });
  const t = scratchFor(g, 2);
  t.save(); t.setTransform(1, 0, 0, 1, 0, 0); t.drawImage(g.canvas, 0, 0); t.restore();
  t.save(); t.globalCompositeOperation = l.blend; moving = paintLayer(t, l, forExport); t.restore();
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.drawImage(t.canvas, 0, 0); g.restore();
  return moving;
}
// what a layer is told to be drawn by the order of groups: does any group want more than its layers one by one?
const groupsPlain = () => !(font.design.groups || []).some(g => g.visible && (g.blend || g.opacity < 1 || maskOn(g)));

/* ---------------- the Layers window: group rows, indents, drops ---------------- */
const GR_CARET = '<path d="M5.5 3.5L10.5 8l-5 4.5"/>', GR_FOLDER = '<path d="M1.8 4.2a1 1 0 011-1h3.4l1.4 1.6h5.6a1 1 0 011 1v6a1 1 0 01-1 1H2.8a1 1 0 01-1-1z"/>';
const groupOpen = l => groupChain(l).every(g => g.open);      // its row shows (no group it is in is folded)
const lyHid = l => (lyQ ? !lyFound(l) : (!!l.group && !groupOpen(l)) || !!(boardOf(l) || {}).folded);      // (in a folded group, or on a folded artboard: no row)
const lyShown = () => font.design.layers.filter(l => !lyHid(l));
// the row a layer is seen by: its own, or that of the outermost folded group or artboard round it
function lyRowFor(l) {
  const q = s => lyList.querySelector(s), b = boardOf(l);
  if (lyQ) return q(`.ly-row[data-id="${l.id}"]`);
  if (b && b.folded) return q(`.ly-frame[data-board="${b.id}"]`);
  const g = l.group && groupChain(l).find(x => !x.open);
  return g ? q(`.ly-grp[data-group="${g.id}"]`) : q(`.ly-row[data-id="${l.id}"]`);
}
// an undo or redo leaves folded what is folded now: it is how the list is looked at, not part of the drawing
function lyKeepFolds(was) {
  const g0 = new Map((was.groups || []).map(g => [g.id, g.open])), b0 = new Map((was.boards || []).map(b => [b.id, b.folded]));
  for (const g of groupList()) if (g0.has(g.id)) g.open = g0.get(g.id);
  for (const b of font.design.boards || []) if (b0.has(b.id)) { if (b0.get(b.id)) b.folded = true; else delete b.folded; }
}
// renderLayers asks, going down the list: the group rows that come before layer l, given the groups shown so far
function groupRowsFor(l, seen) {
  const out = [];
  if (!l.group) return out;
  for (const g of groupChain(l)) { if (!seen.has(g.id)) { seen.add(g.id); if (!lyQ || lyHas(g.name)) out.push(g); } if (!g.open && !lyQ) break; }
  const field = lyList.querySelector('.ly-grp .ly-rename'), held = field && field.closest('.ly-grp');      // (its name being typed: left alone, as a layer's row is)
  const dragged = lyList.querySelector('.ly-grp.dragging');      // (a group being dragged: its row stays the one the browser took hold of)
  return out.map(g => (held && held.dataset.group === g.id ? held : dragged && dragged.dataset.group === g.id ? dragged : groupRow(g)));
}
// A dragged row resting on a folded group (or artboard) for a moment opens it, so it can be dropped at its place inside.
// key: what it rests on (null: nothing); open(): unfolds it
let lyRest = null;
function lyRestOn(key, open) {
  if (lyRest && lyRest.key === key) return;
  clearTimeout(lyRest && lyRest.t);
  lyRest = key ? { key, t: setTimeout(() => { lyRest = null; open(); }, 600) } : null;
}
for (const t of ['drop', 'dragend']) addEventListener(t, () => lyRestOn(null), true);
const groupDepth = x => groupChain(x).length;
function groupRow(g) {
  const on = currentGroup() === g, ls = groupLayers(g.id), locked = ls.length > 0 && ls.every(l => l.locked);
  const row = mk('div', { className: 'ly-grp' + (on ? ' on' : '') + (g.visible ? '' : ' off'), draggable: true });
  row.dataset.group = g.id;
  row.style.setProperty('--gd', groupDepth(g));
  if (ls[0] && boardOf(ls[0])) row.classList.add('ly-in');
  const btn = (svg, title, run, cls = '') => { const b = mk('button', { className: 'ly-btn ' + cls, type: 'button', title, innerHTML: `<svg viewBox="0 0 16 16">${svg}</svg>` }); b.setAttribute('aria-label', title); b.onclick = ev => { ev.stopPropagation(); run(ev); }; return b; };
  const fold = btn(GR_CARET, g.open ? 'Fold the group (Alt: and those in it)' : 'Unfold the group (Alt: and those in it)', ev => { const to = !g.open; for (const x of ev.altKey ? groupList().filter(x => x === g || groupChain(x).includes(g)) : [g]) x.open = to; renderLayers(); scheduleSave(); }, 'ly-fold' + (g.open ? ' open' : ''));
  const eye = btn(LY_ICONS[g.visible ? 'eye' : 'eyeOff'], g.visible ? 'Hide group' : 'Show group', ev => { if (!ev.detail) groupToggle(g); }, 'ly-eye');
  lySweepOn(eye, 'visible', row);      // (a mouse press is the sweep's: app-layers.js)
  const name = mk('span', { className: 'ly-name', dir: 'auto', textContent: g.name, title: `${g.name} · Group of ${ls.length} (double-click to rename)`, tabIndex: 0 });
  name.setAttribute('role', 'button'); name.setAttribute('aria-pressed', on ? 'true' : 'false'); name.setAttribute('aria-label', g.name + ', group' + (g.visible ? '' : ', hidden'));
  name.ondblclick = ev => { ev.stopPropagation(); groupRename(g, name); };
  name.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); selectGroup(g.id); }
    else if (ev.key === 'F2') { ev.preventDefault(); ev.stopPropagation(); groupRename(g, name); }
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { ev.preventDefault(); ev.stopPropagation(); g.open = ev.key === 'ArrowRight'; renderLayers(); lyList.querySelector(`.ly-grp[data-group="${g.id}"] .ly-name`)?.focus(); }
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); ev.stopPropagation(); lyStep(name, ev.key === 'ArrowDown'); }
  });
  row.append(eye, fold, mk('span', { className: 'ly-folder', innerHTML: `<svg viewBox="0 0 16 16">${GR_FOLDER}</svg>` }));
  if (g.userMask) row.append(lmThumb(g));
  row.append(name);
  if (g.opacity < 0.995) row.append(mk('span', { className: 'ly-op set', textContent: Math.round(g.opacity * 100) + '%', title: 'Group opacity (change it at the top of Layers)' }));
  row.append(btn(LY_ICONS.dup, 'Duplicate group', () => duplicateGroup(g.id), 'ly-act'), btn(LY_ICONS.trash, 'Delete group and its layers', () => groupDelete(g), 'ly-act'),
    btn(LY_ICONS[locked ? 'lock' : 'unlock'], locked ? 'Unlock the group’s layers' : 'Lock the group’s layers', ev => { if (!ev.detail) groupLock(g); }, 'ly-lock' + (locked ? ' locked' : '')));
  lySweepOn(row.lastChild, 'locked', row);
  row.onclick = ev => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) { msSet([...new Set([...(msIds().length ? msIds() : [currentLayer().id]), ...ls.map(l => l.id)])]); return; } selectGroup(g.id); };
  row.oncontextmenu = ev => { ev.preventDefault(); if (!(ls.length && msIds().includes(ls[0].id))) selectGroup(g.id); layerMenu(ev.clientX, ev.clientY); };
  row.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/x-typegen-layer', 'group:' + g.id); ev.dataTransfer.effectAllowed = 'move'; row.classList.add('dragging'); });
  row.addEventListener('dragend', () => row.classList.remove('dragging'));
  // dropped on the upper third: above the group; on the rest: into it, on top
  const where = ev => { const r = row.getBoundingClientRect(); return ev.clientY < r.top + r.height / 3 ? 'above' : 'in'; };
  row.addEventListener('dragover', ev => { if (![...ev.dataTransfer.types].includes('text/x-typegen-layer')) return; ev.preventDefault(); const w = where(ev); row.classList.toggle('drop-above', w === 'above'); row.classList.toggle('drop-in', w === 'in'); lyRestOn(w === 'in' && !g.open && !row.classList.contains('dragging') && groupById(g.id) === g ? g.id : null, () => { if (groupById(g.id) !== g) return; g.open = true; renderLayers(); scheduleSave(); }); });
  row.addEventListener('dragleave', () => { row.classList.remove('drop-above', 'drop-in'); lyRestOn(null); });
  row.addEventListener('drop', ev => {
    const id = ev.dataTransfer.getData('text/x-typegen-layer');
    if (!id) return;
    ev.preventDefault(); ev.stopPropagation();
    const top = groupLayers(g.id).pop(), w = where(ev);
    lyDrop(id, w === 'above' ? g.parent || null : g.id, top, true);
  });
  return row;
}
function groupRename(g, el) {
  const input = mk('input', { className: 'ly-rename', dir: 'auto', value: g.name, maxLength: 40 });
  input.setAttribute('aria-label', 'Group name');
  el.closest('.ly-grp').draggable = false;
  el.replaceWith(input); input.focus(); input.select();
  let done = false;
  const finish = keep => { if (done) return; done = true; const v = input.value.trim(), now = groupById(g.id); if (keep && v && now && v !== now.name) { checkpoint(); now.name = v; scheduleSave(); } if (input.isConnected) input.replaceWith(el); renderLayers(); };
  input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') finish(true); if (ev.key === 'Escape') finish(false); });
  input.addEventListener('blur', () => finish(true)); input.addEventListener('click', ev => ev.stopPropagation());
}
function groupDelete(g) { selectGroup(g.id); deleteLayer(currentLayer().id); }
// What was dragged in Layers, put in group `to` (null: none) next to layer `by` (above it, or below). what: a layer id
// (with several selected: all of them) or 'group:<id>'. board: dropped on an artboard's row. Dropped among another artboard's
// layers they go onto that artboard, at the same place on it (as Photoshop does): the stack alone could not hold them there
function lyDrop(what, to, by, above, board = by && boardOf(by)) {
  const all = font.design.layers, gid = what.startsWith('group:') ? what.slice(6) : null, g = gid && groupById(gid);
  if (gid && (!g || to === gid || (to && groupChain(groupById(to)).some(x => x.id === gid)))) return;      // (never into itself)
  const ids = gid ? groupLayers(gid).map(l => l.id) : msIds().includes(what) ? msIds() : [what], set = new Set(ids), ls = all.filter(l => set.has(l.id));
  if (!ls.length) return;
  const before = JSON.stringify([all.map(l => [l.id, l.group]), groupList().map(x => [x.id, x.parent])]), step = serialize();
  const away = ls.filter(l => (l.board || '') !== (board ? board.id : ''));
  if (!board && away.length) return toast(`${ls.length > 1 ? 'These layers lie' : `“${ls[0].name}” lies`} on “${(boardOf(away[0]) || {}).name}”: drag ${ls.length > 1 ? 'them' : 'it'} off the artboard on the canvas`);
  if (board && away.length) lyToBoard(away, board);
  let at = by ? all.indexOf(by) + (above ? 1 : 0) : all.length;
  at -= all.slice(0, at).filter(l => set.has(l.id)).length;
  const rest = all.filter(l => !set.has(l.id));
  all.splice(0, all.length, ...rest.slice(0, at), ...ls, ...rest.slice(at));
  if (g) { if (to) g.parent = to; else delete g.parent; }
  else {
    // (several dragged: a group wholly among them goes as it is, unless it is where they are dropped)
    const within = new Set(to ? [to, ...groupChain(groupById(to)).map(x => x.id)] : []);
    const whole = ls.map(l => (ls.length > 1 && groupChain(l).find(x => !within.has(x.id) && groupLayers(x.id).every(y => set.has(y.id)))) || null);
    ls.forEach((l, i) => { const x = whole[i] || l, k = whole[i] ? 'parent' : 'group'; if (to) x[k] = to; else delete x[k]; });
  }
  groupsTogether();
  if (!away.length && before === JSON.stringify([all.map(l => [l.id, l.group]), groupList().map(x => [x.id, x.parent])])) return;
  fxRev++; hist.push(step); fut.length = 0; histTrim(); syncUndo();
  if (g) grpSel = gid;
  renderLayers(); draw(); scheduleSave();
  if (away.length) toast(`${g ? `“${g.name}”` : ls.length > 1 ? ls.length + ' layers' : `“${ls[0].name}”`} moved to “${board.name}”`);
}
// layers put on artboard b, each where it was on its own artboard; from none, or where that would be past b: in its middle
function lyToBoard(ls, b) {
  const all = font.design.layers, set = new Set(ls);
  all.forEach((l, i) => { if (l.clip && i && set.has(all[i - 1])) set.add(l); });      // (what is clipped to them comes along)
  const byBoard = new Map();
  for (const l of set) { const k = l.board || ''; if (!byBoard.has(k)) byBoard.set(k, []); byBoard.get(k).push(l); }
  for (const [k, part] of byBoard) {
    const from = boardById(k), box = part.filter(l => isBox(l) || !isEmpty(l)).map(layerBounds).filter(Boolean);
    if (box.length) {
      const mx = (Math.min(...box.map(r => r[0])) + Math.max(...box.map(r => r[2]))) / 2, my = (Math.min(...box.map(r => r[1])) + Math.max(...box.map(r => r[3]))) / 2;
      let dx = from ? b.x - from.x : 0, dy = from ? b.y - from.y : 0;
      if (mx + dx < b.x || mx + dx > b.x + b.w) dx = b.x + b.w / 2 - mx;
      if (my + dy < b.y || my + dy > b.y + b.h) dy = b.y + b.h / 2 - my;
      if (dx || dy) shiftLayers(part, dx, dy);
    }
    for (const l of part) {
      l.board = b.id; delete l.pin;
      const r = isBox(l) || !isEmpty(l) ? layerBounds(l) : null, x = r && (r[0] + r[2]) / 2, y = r && (r[1] + r[3]) / 2;
      if (r && !l.group && (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h)) l.pin = true;      // (one of several whose own middle is past the edge: kept on it all the same)
    }
  }
}
// under the last row: at the very bottom, out of every group (a group at the bottom of the list left no other way under it)
lyList.addEventListener('dragover', ev => {
  if (ev.target !== lyList || ![...ev.dataTransfer.types].includes('text/x-typegen-layer')) return;
  ev.preventDefault(); lyList.lastElementChild?.classList.add('drop-below');
});
lyList.addEventListener('dragleave', ev => { if (ev.target === lyList) lyList.lastElementChild?.classList.remove('drop-below'); });
lyList.addEventListener('drop', ev => {
  const id = ev.target === lyList && ev.dataTransfer.getData('text/x-typegen-layer');
  if (!id) return;
  ev.preventDefault(); lyList.lastElementChild?.classList.remove('drop-below');
  const all = font.design.layers, l = id.startsWith('group:') ? groupLayers(id.slice(6))[0] : layerById(id), own = !boardOf(all[0]) && l && l.board && all.find(x => x.board === l.board);      // (the last row on no artboard: the bottom of its own)
  lyDrop(id, null, own || all[0], false);
});

/* ----- the head of the Layers window: mask, adjustment, group ----- */
{
  const foot = (id, title, svg, run) => { const b = mk('button', { id, className: 'icon-btn', type: 'button', title, innerHTML: `<svg viewBox="0 0 16 16">${svg}</svg>` }); b.setAttribute('aria-label', title); b.onclick = run; $('#lyPlace').before(b); return b; };
  foot('lyMask', 'Add layer mask: hide parts by painting (Alt: start all hidden)', LM_ICON, ev => lmAdd(lmTarget(), ev.altKey ? 'hide' : 'reveal'));
  foot('lyAdj', 'New adjustment layer', ADJ_ICON, ev => { if (justClosed('adjMenu')) return; const r = ev.currentTarget.getBoundingClientRect(); openPop(adjustMenuItems(), r.right - 200, r.bottom + 4, false, 'adjMenu'); });
  foot('lyGroup', 'Group the selected layers (Ctrl G). Shift or Ctrl + click rows to select several', GR_FOLDER, () => groupSelected());
}

/* ----- blend, opacity, clipping at the top of Layers: for all that is selected, or the group ----- */
renderLyTop = function () {
  const g = currentGroup(), l = currentLayer(), all = () => (msIds().length ? msLayers() : [currentLayer()]);
  if (g) {
    lyTop.replaceChildren(
      pSelect('blend', 'Blend mode of the group', [['passThrough', 'Pass Through'], ...BLENDS], () => g.blend || 'passThrough', v => { const x = groupById(g.id); if (v === 'passThrough') delete x.blend; else x.blend = v; }),
      pSlider('opacity', 'Opacity', 0, 100, 1, () => Math.round(g.opacity * 100), v => { const x = groupById(g.id); if (x) x.opacity = v / 100; }, pct, 100));
    return;
  }
  const bottom = !clipRoom(l);
  lyTop.replaceChildren(
    pSelect('blend', 'Blend mode', BLENDS, () => l.blend || 'source-over', v => { for (const x of all()) if (v === 'source-over') delete x.blend; else x.blend = v; }),
    pSlider('opacity', 'Opacity', 0, 100, 1, () => Math.round(l.opacity * 100), v => { for (const x of all()) x.opacity = v / 100; }, pct, 100),
    pToggle('clip', 'Clip to the layer below: show only inside it (a picture, GIF or video inside your lettering)', () => !!l.clip, v => { for (const x of all()) if (v) x.clip = true; else delete x.clip; clipSaid(); }, bottom));
};

/* ---------------- merge, stamp, rasterize ---------------- */
// the named layers as they show together, on nothing: { canvas, x, y, w, h (units) } cut to their pixels, or null. A group
// only partly among them adds nothing of its own; a layer clipped to one that is not among them is drawn whole. opts.flat: no
// group adds anything; opts.uncut: not cut at the edge of its artboard (Rasterize: app-raster.js)
function layersPicture(ids, opts = {}) {
  const keep = new Set(ids), ls = font.design.layers.filter(l => keep.has(l.id) && l.visible);
  if (!ls.length) return null;
  const all = font.design.layers, noclip = new Set();
  for (const l of ls) if (l.clip) { let i = all.indexOf(l) - 1; while (i > 0 && all[i].clip) i--; if (i < 0 || !keep.has(all[i].id)) noclip.add(l.id); }
  const full = new Map();
  const flat = g => { if (!full.has(g.id)) full.set(g.id, groupLayers(g.id).every(l => keep.has(l.id))); return !full.get(g.id); };
  const o = { forExport: true, keep, noclip, flat: opts.flat ? () => true : flat, uncut: !!opts.uncut, opaque: false };
  let b = null, native = Z100 * 2;
  for (const l of ls) {
    const r = l.adjust ? null : fxBoundsOf(l) || layerBounds(l);
    if (!r) continue;
    const m = layerReach(l) + 0.2, q = [r[0] - m, r[1] - m, r[2] + m, r[3] + m];
    b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q;
    if (l.kind === 'media' && l.media.pw) native = Math.max(native, l.media.pw / Math.max(l.w, 1e-3));      // (never fewer pixels than a picture came with)
  }
  if (!b) return null;
  const paint = (r, ppu) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil((r[2] - r[0]) * ppu)); c.height = Math.max(1, Math.ceil((r[3] - r[1]) * ppu));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(ppu, 0, 0, ppu, -r[0] * ppu, -r[1] * ppu);
    matAt(ppu, () => drawItems(g, layerTree(), o));
    return c;
  };
  const cut = c => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
  };
  // first small, to find what it covers; then at full size, only there
  const p0 = Math.min(native, 600 / Math.max(b[2] - b[0], b[3] - b[1])), e0 = cut(paint(b, p0));
  if (!e0) return null;
  const r = [b[0] + (e0[0] - 2) / p0, b[1] + (e0[1] - 2) / p0, b[0] + (e0[2] + 2) / p0, b[1] + (e0[3] + 2) / p0], w = r[2] - r[0], h = r[3] - r[1];
  const ppu = Math.min(native, 12000 / Math.max(w, h), Math.sqrt(50e6 / (w * h))), c = paint(r, ppu), e = cut(c);
  if (!e) return null;
  const out = document.createElement('canvas'); out.width = e[2] - e[0]; out.height = e[3] - e[1];
  out.getContext('2d').drawImage(c, -e[0], -e[1]);
  return { canvas: out, x: r[0] + e[0] / ppu, y: r[1] + e[1] / ppu, w: out.width / ppu, h: out.height / ppu };
}
async function pictureLayer(pic, name) {
  const blob = await new Promise(r => pic.canvas.toBlob(r, 'image/png'));
  if (!blob) throw new Error('a picture there blocks reading it');
  const file = new File([blob], name.slice(0, 36) + '.png', { type: 'image/png' }), e = await decodeMedia(file, 'image', file.name), id = layerId('m');
  Object.assign(e, { status: 'ready', blob: file });
  MEDIA.set(id, e);
  mediaPut(id, { blob: file, name: file.name, kind: 'image' }).catch(() => toast('Shown but not kept for next time: browser storage is full or turned off'));
  return { id: layerId('M'), kind: 'media', name, visible: true, locked: false, opacity: 1, paused: false, media: { id, type: 'image', name: file.name, pw: e.pw, ph: e.ph }, x: pic.x, y: pic.y, w: pic.w, h: pic.h };
}
// drawings with one plain look and nothing that cuts what is under it: merged as drawings, still editable
const plainInk = l => isInk(l) && l.visible && l.opacity >= 1 && lookPlain(l);
const inkCuts = l => l.strokes.some(s => s.neg || s.kind === 'carve') || l.paths.some(p => p.cut);
function finishMerge(gone, put, at) {
  const d = font.design, set = new Set(gone.map(l => l.id));
  if (put) d.layers.splice(at, 0, put);
  d.layers = d.layers.filter(l => l === put || !set.has(l.id));
  if (!d.layers.some(l => isInk(l))) d.layers.splice(put ? d.layers.indexOf(put) + 1 : 0, 0, { ...newInkLayer(layerName('ink')), ...(put && put.board ? { board: put.board } : {}) });      // a canvas keeps one drawing layer to draw on
  if (!layerById(d.active)) d.active = d.layers.filter(l => isInk(l)).pop().id;
  if (designSel && !layerById(designSel)) designSel = null;
  grpSel = null; MS = new Set();
  groupsTogether();
  if (put) { if (isBox(put)) moveToolFor(); selectLayer(put.id); }
  renderLayers(); draw(); scheduleSave();
}
let mergeBusy = false;
// pixels: always a picture, even where plain drawings would merge as a drawing
async function mergeLayers(ls, name, pixels) {
  if (mergeBusy) return null;
  if (ls.length < 2 && !ls.some(l => l)) return null;
  if (ls.some(l => l.locked)) { toast('A locked layer is among them: unlock it to merge'); return null; }
  if (ls.some(l => l.kind === 'unknown')) { toast('A layer of a newer Typegen is among them: it cannot be merged here'); return null; }
  const top = ls[ls.length - 1];
  if (!pixels && ls.length > 1 && ls.every(plainInk) && ls.every(l => (l.color || '#111111') === (ls[0].color || '#111111')) && !ls.slice(1).some(inkCuts)) {
    checkpoint();
    const put = { ...top, id: layerId('L'), name: name || top.name, cells: new Set(ls.flatMap(l => [...l.cells])), strokes: ls.flatMap(l => l.strokes), paths: ls.flatMap(l => l.paths) };
    for (const k in put) if (k[0] === '_') delete put[k];
    if (ls[0].clip) put.clip = true; else delete put.clip;      // (clipped as the bottom one was, as Photoshop's merge)
    finishMerge(ls, put, font.design.layers.indexOf(top) + 1);
    toast(`Merged ${ls.length} drawings`);
    return put;
  }
  mergeBusy = true;
  try {
    const single = ls.length === 1 ? ls[0] : null, o0 = single && single.opacity;
    let pic;
    try { if (single) single.opacity = 1; pic = layersPicture(ls.map(l => l.id)); } finally { if (single) single.opacity = o0; }
    if (!pic) { toast('Nothing to merge: those layers show nothing'); return null; }
    const put = await pictureLayer(pic, name || top.name);
    if (!ls.every(l => font.design.layers.includes(l))) return null;      // (undone, or another project, meanwhile)
    checkpoint();
    if (single) { put.opacity = o0; for (const k of ['blend', 'clip']) if (single[k] !== undefined) put[k] = single[k]; }
    else if (ls[0].clip) put.clip = true;      // (the bottom one was clipped, so its base is not among them: the result stays inside that base, as Photoshop's)
    if (top.group) { const set = new Set(ls.map(l => l.id)), ch = groupChain(top); const g = ch.reverse().find(x => !groupLayers(x.id).every(l => set.has(l.id))); if (single) put.group = top.group; else if (g) put.group = g.id; }
    boardCarry(top, put);
    finishMerge(ls, put, font.design.layers.indexOf(top) + 1);
    toast(single ? `“${put.name}” is a picture now` : `Merged ${ls.length} layers`);
    return put;
  } catch (e) { toast('Could not merge them: ' + (e && e.message || e)); return null; } finally { mergeBusy = false; }
}
// what Merge would do with what is selected, said the same way by the menus, their preview and the command:
// a group or several layers merge together; one layer that is a clipping base merges with the layers clipped to it
// (Photoshop's Merge Clipping Mask); any other one merges down into the visible layer below it
function mergePlan() {
  const g = currentGroup(), ls = selLayers();
  if (g) return { ls, name: g.name, label: `Merge group “${g.name}”`, short: 'Group' };
  if (ls.length > 1) return { ls, label: `Merge ${ls.length} layers`, short: 'Selected' };
  const l = ls[0], clips = l ? clipsOf(l) : [];
  if (clips.length) return { ls: [l, ...clips], name: l.name, label: `Merge clipping mask into “${l.name}” (${clips.length + 1} layers)`, short: 'Clipping mask' };
  const all = font.design.layers, below = l && all.slice(0, all.indexOf(l)).reverse().find(x => x.visible && x.group === l.group && x.board === l.board);
  if (!below) return { ls: [], label: 'Merge down', short: 'Down', none: 'There is no visible layer below to merge with' };
  return { ls: [below, l], name: below.name, label: `Merge down into “${below.name}”`, short: 'Down' };
}
// Merge (Ctrl E with several selected, or a group); Merge Down or Merge Clipping Mask with one
function mergeSelected() {
  const p = mergePlan();
  if (!p.ls.length) return toast(p.none);
  return mergeLayers(p.ls, p.name);
}
const boardHere = () => { const b = typeof selBoard === 'function' && selBoard(), l = currentLayer(); return b ? b.id : l && l.board; };
const visibleHere = () => { const b = boardHere(); return font.design.layers.filter(l => l.visible && (b ? l.board === b : !l.board || !(font.design.boards || []).length)); };
async function mergeVisible() { const ls = visibleHere(); if (ls.length < 2) return toast('Only one layer is visible'); return mergeLayers(ls, 'Merged'); }
// everything seen, as one new picture on top, nothing else changed
async function stampVisible() {
  const ls = visibleHere();
  if (mergeBusy || !ls.length) return;
  mergeBusy = true;
  try {
    const pic = layersPicture(ls.map(l => l.id));
    if (!pic) return toast('Nothing is visible to stamp');
    const put = await pictureLayer(pic, 'Stamp'), top = ls[ls.length - 1];
    if (!font.design.layers.includes(top)) return;
    checkpoint();
    boardCarry(top, put);
    finishMerge([], put, font.design.layers.indexOf(top) + 1);
  } catch (e) { toast('Could not stamp it: ' + (e && e.message || e)); } finally { mergeBusy = false; }
}
async function rasterizeLayer(id, say) {
  const l = layerById(id);
  if (!l || l.adjust) return null;
  const nl = await mergeLayers([l]);
  if (nl && say) toast(say);
  return nl;
}

/* ---------------- arrange ---------------- */
// how: 'front' | 'forward' | 'backward' | 'back': among the layers and groups beside it (in its group, on its artboard)
function arrangeSel(how) {
  const g = currentGroup(), ls = selLayers(), set = new Set(ls.map(l => l.id)), tree = layerTree();
  const find = items => { for (const it of items) { if (it.items) { if (g ? it.g === g : false) return items; const r = find(it.items); if (r) return r; } else if (!g && set.has(it.id)) return items; } return null; };
  const list = find(tree === font.design.layers ? tree.slice() : tree);
  if (!list) return;
  const mine = it => (it.items ? treeLayers(it).every(l => set.has(l.id)) : set.has(it.id)), boardOfIt = it => treeLayers(it)[0].board;
  const bd = boardOfIt(list.find(mine)), at = list.map((it, i) => i).filter(i => boardOfIt(list[i]) === bd), seq = at.map(i => list[i]);      // (an artboard's layers among themselves)
  const was = seq.slice();
  if (how === 'front') seq.sort((a, b) => mine(a) - mine(b));
  else if (how === 'back') seq.sort((a, b) => mine(b) - mine(a));
  else if (how === 'forward') { for (let i = seq.length - 2; i >= 0; i--) if (mine(seq[i]) && !mine(seq[i + 1])) [seq[i], seq[i + 1]] = [seq[i + 1], seq[i]]; }
  else for (let i = 1; i < seq.length; i++) if (mine(seq[i]) && !mine(seq[i - 1])) [seq[i], seq[i - 1]] = [seq[i - 1], seq[i]];
  if (seq.every((x, i) => x === was[i])) return;
  checkpoint();
  at.forEach((i, k) => { list[i] = seq[k]; });
  const flat = items => items.flatMap(it => (it.items ? flat(it.items) : [it])), root = tree === font.design.layers ? list : tree;
  font.design.layers.splice(0, font.design.layers.length, ...flat(root));
  renderLayers(); draw(); scheduleSave();
}
$('#lyUp').onclick = () => arrangeSel('forward');
$('#lyDown').onclick = () => arrangeSel('backward');

/* ---------------- move, align, distribute ---------------- */
// the layers moved (no undo step of its own), with the masks of groups that move whole
function shiftLayers(ls, dx, dy) {
  for (const l of ls) {
    if (isBox(l)) { l.x += dx; l.y += dy; }
    else if (isEmpty(l)) lmShift(l, dx, dy);
    else { if (l.cells.size) { dx = Math.round(dx); dy = Math.round(dy); } shiftGlyph(l, dx, dy, { cells: [...l.cells], strokes: l.strokes, paths: l.paths }); designCache.delete(l); }
  }
  groupsMoved(ls, dx, dy);
}
function groupsMoved(ls, dx, dy) {
  if (!font.design.groups || !(dx || dy)) return;
  const set = new Set(ls.map(l => l.id));
  for (const g of font.design.groups) if (g.userMask && groupLayers(g.id).every(l => set.has(l.id))) lmShift(g, dx, dy);
}
// app-multisel.js, once a drag or an arrow has moved these ids: what has no ink to carry its mask, and the groups
function groupsAfterMove(ids, dx, dy) {
  const ls = ids.map(layerById).filter(Boolean);
  for (const l of ls) if (l.kind === 'ink' && isEmpty(l)) lmShift(l, dx, dy);
  groupsMoved(ls, dx, dy);
}
// what is aligned: a group wholly selected counts as one thing
function selUnits() {
  const ls = selLayers().filter(l => !l.locked && layerBounds(l)), set = new Set(selLayers().map(l => l.id)), out = new Map(), cur = currentGroup();
  for (const l of ls) {
    const g = groupChain(l).find(x => x !== cur && !(cur && groupChain(cur).includes(x)) && groupLayers(x.id).every(y => set.has(y.id)));
    const k = g ? g.id : l.id;
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(l);
  }
  return [...out.values()].map(a => ({ ls: a, b: boundsOf(a) }));
}
function alignSel(how) {
  let us = selUnits(), box;
  if (!us.length) return;
  if (us.length === 1 || currentGroup() && us.length === 1) { const b = boardOf(us[0].ls[0]); if (!b) return toast('Select two or more layers to align, or a layer on an artboard'); box = [b.x, b.y, b.x + b.w, b.y + b.h]; }
  else box = us.reduce((a, u) => [Math.min(a[0], u.b[0]), Math.min(a[1], u.b[1]), Math.max(a[2], u.b[2]), Math.max(a[3], u.b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  checkpoint();
  for (const u of us) {
    const b = u.b, dx = how === 'left' ? box[0] - b[0] : how === 'right' ? box[2] - b[2] : how === 'centre' ? (box[0] + box[2] - b[0] - b[2]) / 2 : 0, dy = how === 'top' ? box[1] - b[1] : how === 'bottom' ? box[3] - b[3] : how === 'middle' ? (box[1] + box[3] - b[1] - b[3]) / 2 : 0;
    if (Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9) shiftLayers(u.ls, dx, dy);
  }
  if (typeof adoptLayers === 'function') adoptLayers();
  stepIdle();                           // (aligned already: no step)
  draw(); layersSoon(); scheduleSave();
}
// axis 'x' | 'y', space: equal gaps between them, else equal steps between their middles
function distributeSel(axis, space) {
  const us = selUnits(), i = axis === 'x' ? 0 : 1, mid = u => (u.b[i] + u.b[i + 2]) / 2;
  if (us.length < 3) return toast('Select three or more layers to distribute');
  checkpoint();
  us.sort((a, b) => mid(a) - mid(b));
  const n = us.length, far = Math.max(...us.map(u => u.b[i + 2])) - Math.min(...us.map(u => u.b[i])), move = (u, d) => { if (Math.abs(d) > far * 1e-6) shiftLayers(u.ls, i ? 0 : d, i ? d : 0); };
  if (space) {
    const lo = Math.min(...us.map(u => u.b[i])), hi = Math.max(...us.map(u => u.b[i + 2])), gap = (hi - lo - us.reduce((s, u) => s + u.b[i + 2] - u.b[i], 0)) / (n - 1);
    let at = lo;
    for (const u of us) { move(u, at - u.b[i]); at += u.b[i + 2] - u.b[i] + gap; }
  } else { const a = mid(us[0]), z = mid(us[n - 1]); us.forEach((u, k) => move(u, a + (z - a) * k / (n - 1) - mid(u))); }
  if (typeof adoptLayers === 'function') adoptLayers();
  stepIdle();
  draw(); layersSoon(); scheduleSave();
}
const AL_ICONS = { left: '<path d="M2.5 2v12M5 4.5h8v2.5H5zM5 9.5h5V12H5z"/>', centre: '<path d="M8 2v2.5M8 7v2.5M8 12v2M3.5 4.5h9V7h-9zM5 9.5h6V12H5z"/>', right: '<path d="M13.5 2v12M3 4.5h8v2.5H3zM6 9.5h5V12H6z"/>',
  top: '<path d="M2 2.5h12M4.5 5v8h2.5V5zM9.5 5v5H12V5z"/>', middle: '<path d="M2 8h2.5M7 8h2.5M12 8h2M4.5 3.5v9H7v-9zM9.5 5v6H12V5z"/>', bottom: '<path d="M2 13.5h12M4.5 3v8h2.5V3zM9.5 6v5H12V6z"/>',
  dx: '<path d="M2.5 2v12M13.5 2v12M6.5 4.5h3v7h-3z"/>', dy: '<path d="M2 2.5h12M2 13.5h12M4.5 6.5h7v3h-7z"/>' };
const ALIGNS = [['left', 'Align left edges'], ['centre', 'Align horizontal centres'], ['right', 'Align right edges'], ['top', 'Align top edges'], ['middle', 'Align vertical centres'], ['bottom', 'Align bottom edges']];
// the options bar with several layers selected and the Move tool: align, distribute. true: shown
function alignBar() {
  const on = designing() && tool === 'move' && (msIds().length > 1 || !!currentGroup());
  tfBar.classList.toggle('al-bar', on);
  if (!on) return false;
  tfBar.hidden = false;
  const n = selUnits().length, btn = (k, title, run, off) => { const b = mk('button', { className: 'ly-tog', type: 'button', title, disabled: !!off, innerHTML: `<svg viewBox="0 0 16 16">${AL_ICONS[k]}</svg>`, onclick: run }); b.setAttribute('aria-label', title); b.dataset.label = title; return b; };
  tfBar.replaceChildren(...ALIGNS.map(([k, t]) => btn(k, t, () => alignSel(k))), btn('dx', 'Distribute spacing across', () => distributeSel('x', true), n < 3), btn('dy', 'Distribute spacing down', () => distributeSel('y', true), n < 3));
  return true;
}

/* ----- a click on a grouped layer takes its group (Illustrator's Selection tool) ----- */
// The Move tool on a layer in a group selects the whole group, its outermost one, and drags it as one; a group round it
// already selected keeps it. A double-click goes one group further in, down to the layer itself (grpIn: the group gone
// into; a click out of it forgets it). Shift / Ctrl + click still add one layer.
let grpIn = null;
function grpClickTarget(l) {
  const chain = groupChain(l);
  if (!chain.length) return null;
  const cur = currentGroup(), sel = msIds().length ? msIds() : designSel ? [designSel] : [];
  if (cur && chain.includes(cur)) return null;      // (it, or a group round it, is what is selected: moved as it is)
  const inAt = grpIn ? chain.findIndex(g => g.id === grpIn) : -1;
  if (grpIn && inAt < 0) grpIn = null;
  if (sel.includes(l.id) && sel.length === 1) return null;      // (gone in down to it, or picked in Layers: what is outlined is what moves)
  if (inAt < 0) return chain[0];
  return chain[inAt + 1] || null;
}
{
  const md0 = mediaDown;
  mediaDown = function (p, e) {
    if (designing() && tool === 'move' && e && e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !MT && !textEd) {
      const s = selMedia();
      if (!(s && (cornerAt(p, s) >= 0 || rotAt(p, s) || cornerRotAt(p, s) || tfActive(s)))) {
        const top = inkHeld(p) || moveStack(p)[0], g = top && grpClickTarget(top);
        if (g) { selectGroup(g.id); if (groupLayers(g.id).length > 1) return msMoveStart(p, e, top); }
        else if (top && !groupChain(top).length) grpIn = null;
      }
    }
    return md0.apply(this, arguments);
  };
}
cv.addEventListener('dblclick', e => {
  if (!designing() || tool !== 'move' || textEd) return;
  const p = gpos(e), top = inkHeld(p) || moveStack(p)[0], chain = top ? groupChain(top) : [];
  if (!chain.length) return;
  const cur = currentGroup(), at = cur ? chain.indexOf(cur) : -1;
  if (at < 0) return;
  grpIn = cur.id;
  const next = chain[at + 1];
  if (next) selectGroup(next.id); else selectLayer(top.id);
});

/* ---------------- Free Transform of several layers (Ctrl T) ---------------- */
// MT: { ids, from: the undo steps before it } while it is on: a box round them all (Photoshop's Free Transform of several).
// A corner scales them (Shift: stretched freely), a side stretches them one way, Ctrl + a side slants them, Alt: from the
// middle; a drag past the opposite side mirrors them. Outside a corner turns them (Shift: steps of 15), inside moves them.
// Each layer is given the same affine map: drawings point by point, box layers by their turn, slant, mirror and size
// (mtFit). Enter keeps, Esc puts them back.
let MT = null;
function mtStart() {
  if (!selUnits().length) return;
  setTool('move');
  MT = { ids: selLayers().map(l => l.id), from: hist.length };
  draw();
}
function mtEnd(cancel) {
  if (!MT) return;
  const n = hist.length - MT.from;
  MT = null;
  if (cancel) undoNow(n);
  draw(); layersSoon();
}
function mtBox() {
  if (!MT) return null;
  const ids = selLayers().map(l => l.id);
  if (!designing() || tool !== 'move' || textEd || ids.length !== MT.ids.length || !ids.every(id => MT.ids.includes(id))) { MT = null; return null; }
  return boundsOf(selLayers().filter(l => !l.locked));
}
// the box's corners (top-left, top-right, bottom-right, bottom-left), then the middles of its sides (top, right, bottom, left)
const mtPts = b => { const c = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]; return [...c, ...c.map((q, i) => [(q[0] + c[(i + 1) % 4][0]) / 2, (q[1] + c[(i + 1) % 4][1]) / 2])]; };
const mtCorners = b => mtPts(b).slice(0, 4).map(q => [view.x + q[0] * view.z, view.y + q[1] * view.z]);
// every layer as it was, so each step of a drag starts from it
const mtTake = ls => ls.map(l => ({ l, s: JSON.parse(JSON.stringify({ x: l.x, y: l.y, w: l.w, h: l.h, rot: l.rot, skx: l.skx, sky: l.sky, flipX: l.flipX, flipY: l.flipY, size: l.size, bw: l.bw, bh: l.bh, warp: l.warp, vec: l.vec, userMask: l.kind === 'ink' ? l.userMask : undefined })), units: l.kind === 'text' ? textUnits(l) : null, c: isBox(l) ? tfCentre(l) : null, strokes: l.strokes, paths: l.paths }));
// M = [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f (the canvas's order)
const mtMat = (k, deg, c) => { const r = deg * Math.PI / 180, co = Math.cos(r) * k, si = Math.sin(r) * k; return [co, si, -si, co, c[0] - co * c[0] + si * c[1], c[1] - si * c[0] - co * c[1]]; };
const mtScaleAt = (sx, sy, c) => [sx, 0, 0, sy, c[0] - sx * c[0], c[1] - sy * c[1]];
// a box layer under M: the new turn, slant (x only), mirror and size of its box. Its map is c + T F v (v: a point of the
// upright box from its middle, T its turn and slant, F its mirror); M T F is split into a turn, a slant and two sizes
function mtFit(s, M) {
  const T = tfMat(s), fx = s.flipX ? -1 : 1, fy = s.flipY ? -1 : 1;
  const A0 = (M[0] * T[0] + M[2] * T[1]) * fx, A1 = (M[1] * T[0] + M[3] * T[1]) * fx, A2 = (M[0] * T[2] + M[2] * T[3]) * fy, A3 = (M[1] * T[2] + M[3] * T[3]) * fy;
  const sx = Math.hypot(A0, A1) || 1e-9, r = Math.atan2(A1, A0), co = Math.cos(r), si = Math.sin(r), u12 = co * A2 + si * A3, u22 = -si * A2 + co * A3;
  return { sx, sy: Math.abs(u22) || 1e-9, flip: u22 < 0, rot: r * 180 / Math.PI, skx: Math.atan(u12 / (u22 || 1e-9)) * 180 / Math.PI };
}
function mtApply(take, groups, M) {
  const at = (x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]], r4 = v => Math.round(v * 1e4) / 1e4, k = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2]));
  const similar = Math.abs(M[0] - M[3]) < 1e-9 && Math.abs(M[1] + M[2]) < 1e-9, deg0 = Math.atan2(M[1], M[0]) * 180 / Math.PI;
  for (const t of take) {
    const l = t.l, s = t.s;
    if (l.kind === 'ink') {
      l.strokes = t.strokes.map(st => { const pts = st.pts.slice(); for (let i = 0; i + 1 < pts.length; i += 2) { const q = at(pts[i], pts[i + 1]); pts[i] = r4(q[0]); pts[i + 1] = r4(q[1]); } return { ...st, pts, ...(st.w != null ? { w: r4(st.w * k) } : {}) }; });
      l.paths = t.paths.map(pt => ({ ...pt, ...(pt.seed ? { seed: at(pt.seed[0], pt.seed[1]) } : {}), ...(pt.paint ? { paint: pt.paint.map(st => ({ ...st, pts: st.pts.map(q => at(q[0], q[1])), ...(st.w != null ? { w: st.w * k } : {}) })) } : {}), ...(pt.grow ? { grow: growTagMap(pt.grow, at) } : {}),
        nodes: dirKept(pt, pt.nodes.map(n => { const p = at(n.x, n.y), i = at(n.ix, n.iy), o = at(n.ox, n.oy); return { ...n, x: r4(p[0]), y: r4(p[1]), ix: r4(i[0]), iy: r4(i[1]), ox: r4(o[0]), oy: r4(o[1]) }; })) }));
      if (s.userMask) { l.userMask = s.userMask; lmMap(l, at, k); }
      delete l._tc;
      designCache.delete(l);
      continue;
    }
    if (!isBox(l)) continue;      // (not a box, and no drawing: a layer this version does not know)
    const m = at(t.c[0], t.c[1]);
    for (const key of ['rot', 'skx', 'sky', 'flipX', 'flipY', 'warp', 'vec']) if (s[key] === undefined) delete l[key]; else l[key] = JSON.parse(JSON.stringify(s[key]));
    if (similar) {                // (turned and scaled the same both ways: as before, so a text keeps its own size steps)
      kindHook(l, 'grow', k, { ...s, units: t.units });
      if (s.warp) l.warp = s.warp.map(v => r4(v * k));
      const rot = (((s.rot || 0) + deg0) % 360 + 360) % 360;
      if (rot > 1e-6) l.rot = Math.round(rot * 100) / 100; else delete l.rot;
    } else {
      const f = mtFit(s, M);
      if (l.kind === 'text') kindHook(l, 'grow', Math.sqrt(f.sx * f.sy), { ...s, units: t.units });      // (a text keeps its letters' shape: its size goes by the area)
      else {
        l.w = Math.max(1e-3, s.w * f.sx); l.h = Math.max(1e-3, s.h * f.sy);
        if (l.kind === 'vec' && s.vec && s.vec.t === 'rect') l.vec = { ...s.vec, r: s.vec.r.map(v => v * Math.min(f.sx, f.sy)) };
        if (s.warp) l.warp = s.warp.map((v, i) => r4(v * (i % 2 ? f.sy : f.sx)));
      }
      const rot = ((f.rot % 360) + 360) % 360, skx = Math.round(f.skx * 100) / 100;
      if (rot > 1e-6 && rot < 360 - 1e-6) l.rot = Math.round(rot * 100) / 100; else delete l.rot;
      if (Math.abs(skx) > 1e-6) l.skx = skx; else delete l.skx;
      delete l.sky; delete l.flipX;
      if (f.flip) l.flipY = true; else delete l.flipY;
    }
    const b = boxOf(l);
    l.x = m[0] - b.w / 2; l.y = m[1] - b.h / 2;
  }
  for (const g of groups) { g.g.userMask = g.m; lmMap(g.g, at, k); }
}
// what a press at screen point (sx, sy) on the box does, with the keys of e
function mtHit(b, sx, sy, e) {
  const ps = boxSpots(mtCorners(b)), ds = ps.map(q => Math.hypot(q[0] - sx, q[1] - sy)), i = ds.indexOf(Math.min(...ds));
  const inside = sx > ps[0][0] && sx < ps[2][0] && sy > ps[0][1] && sy < ps[2][1], cd = Math.min(...ds.slice(0, 4));
  if (ds[i] <= 9) return { mode: i < 4 ? 'scale' : e && (e.ctrlKey || e.metaKey) ? 'skew' : 'side', i };
  return inside ? { mode: null, inside } : cd <= 34 ? { mode: 'turn', i: ds.indexOf(cd) } : { mode: null, inside: false };
}
addEventListener('pointerdown', e => {
  if (!MT || e.target !== cv || e.button !== 0 || spaceDown || zoomKey || drag) return;
  const b = mtBox();
  if (!b) return;
  const r = cv.getBoundingClientRect(), h = mtHit(b, e.clientX - r.left, e.clientY - r.top, e), mode = h.mode;
  if (!mode && !h.inside) return mtEnd(false);
  if (!mode && selLayers().length < 2) return;
  e.stopImmediatePropagation(); e.preventDefault();
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* (a synthetic pointer, in the UI tests) */ }
  if (!mode) { msMoveStart(gpos(e), e, selLayers()[0]); return; }      // (inside: moved together)
  const ls = selLayers().filter(l => !l.locked);
  if (ls.some(l => l.kind === 'ink' && l.cells.size)) return toast('A drawing with grid cells can only be moved: take it out of the selection');
  checkpoint();
  const ids = new Set(ls.map(l => l.id)), p = gpos(e);
  drag = { k: 'mt', mode, i: h.i, b, at: [p.x, p.y], s0: [e.clientX, e.clientY], take: mtTake(ls), groups: (font.design.groups || []).filter(g => g.userMask && groupLayers(g.id).every(l => ids.has(l.id))).map(g => ({ g, m: g.userMask })), M: [1, 0, 0, 1, 0, 0], read: '' };
}, true);
addEventListener('pointermove', e => {
  const d = drag;
  if (!d || d.k !== 'mt') return;
  e.stopImmediatePropagation();
  const p = gpos(e), b = d.b, P = mtPts(b);
  if (d.mode === 'scale' || d.mode === 'side') { p.x += P[d.i][0] - d.at[0]; p.y += P[d.i][1] - d.at[1]; }      // (where on the handle it was pressed: the edge does not hop to the pointer)
  const mid = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], pct = v => Math.round(v * 1000) / 10 + '%', no0 = v => (Math.abs(v) < 1e-3 ? (v < 0 ? -1e-3 : 1e-3) : v);
  if (d.mode === 'scale') {
    const c = e.altKey ? mid : P[(d.i + 2) % 4], v = [P[d.i][0] - c[0], P[d.i][1] - c[1]];
    let sx = no0((p.x - c[0]) / v[0]), sy = no0((p.y - c[1]) / v[1]);
    if (!e.shiftKey) { const len = v[0] * v[0] + v[1] * v[1] || 1e-9; sx = sy = no0(((p.x - c[0]) * v[0] + (p.y - c[1]) * v[1]) / len); }
    d.M = mtScaleAt(sx, sy, c); d.read = sx === sy ? pct(sx) : `${pct(sx)} × ${pct(sy)}`;
  } else if (d.mode === 'side') {
    const s = d.i - 4, across = s % 2 === 0, far = P[4 + (s + 2) % 4], c = e.altKey ? mid : far, k = no0(across ? (p.y - c[1]) / (P[d.i][1] - c[1]) : (p.x - c[0]) / (P[d.i][0] - c[0]));
    d.M = across ? mtScaleAt(1, k, c) : mtScaleAt(k, 1, c); d.read = pct(k);
  } else if (d.mode === 'skew') {
    const s = d.i - 4, across = s % 2 === 0, far = P[4 + (s + 2) % 4], c = e.altKey ? mid : far;
    if (across) { const k = (p.x - d.at[0]) / ((P[d.i][1] - c[1]) || 1e-9); d.M = [1, 0, k, 1, -k * c[1], 0]; d.read = Math.round(Math.atan(k) * 1800 / Math.PI) / 10 + '°'; }
    else { const k = (p.y - d.at[1]) / ((P[d.i][0] - c[0]) || 1e-9); d.M = [1, k, 0, 1, 0, -k * c[0]]; d.read = Math.round(Math.atan(k) * 1800 / Math.PI) / 10 + '°'; }
  } else {
    let deg = (Math.atan2(p.y - mid[1], p.x - mid[0]) - Math.atan2(d.at[1] - mid[1], d.at[0] - mid[0])) * 180 / Math.PI;
    if (e.shiftKey) deg = Math.round(deg / 15) * 15;
    d.M = mtMat(1, deg, mid); d.read = Math.round(deg * 10) / 10 + '°';
  }
  mtApply(d.take, d.groups, d.M);
  drawSoon();
}, true);
function mtUp(e) {
  if (!drag || drag.k !== 'mt') return;
  e.stopImmediatePropagation();
  const d = drag;
  drag = null;
  if (typeof flushDeferred === 'function') flushDeferred();
  if (d.M.every((v, i) => Math.abs(v - [1, 0, 0, 1, 0, 0][i]) < 1e-9)) { stepBack(); return draw(); }
  if (typeof adoptLayers === 'function') adoptLayers();
  draw(); layersSoon(); scheduleSave();
}
addEventListener('pointerup', mtUp, true);
addEventListener('pointercancel', mtUp, true);
function mtDraw() {
  const b = mtBox();
  if (!b) return;
  const cs = mtCorners(b), ps = boxSpots(cs), d = drag && drag.k === 'mt' ? drag : null;
  ctx.save();
  ctx.beginPath(); ctx.rect(cs[0][0], cs[0][1], cs[2][0] - cs[0][0], cs[2][1] - cs[0][1]); strokeSel();
  ctx.lineWidth = 1; ctx.fillStyle = '#fff';
  for (const [x, y] of ps) { ctx.fillRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); ctx.strokeRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); }
  const text = d ? d.read || '100%' : `${Math.round((b[2] - b[0]) * Z100)} × ${Math.round((b[3] - b[1]) * Z100)}`;
  ctx.font = '600 11px Inter, system-ui, sans-serif';
  const w = Math.ceil(ctx.measureText(text).width) + 12, x = Math.round((cs[0][0] + cs[2][0]) / 2 - w / 2), y = Math.round(ps[2][1] + 10);
  ctx.fillStyle = '#0c77d8'; ctx.beginPath(); ctx.roundRect(x, y, w, 18, 4); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(text, x + w / 2, y + 9.5);
  ctx.restore();
}

/* ---------------- the Layer menu, and its keys ---------------- */
function layerMenuItems(short) {
  if (!designing()) return [];
  const g = currentGroup(), ls = selLayers(), l = currentLayer(), n = ls.length, many = n > 1 || !!g, o = lmTarget(), m = o && o.userMask, ing = g || groupById(l.group);
  const sub = items => Object.assign(ev => { const x = cmdAt[0], y = cmdAt[1]; setTimeout(() => openPop(items, x, y, false, 'layerSub'), 0); }, { items });
  const hidden = ls.every(x => !x.visible), locked = ls.every(x => x.locked), clipOk = !g && clipRoom(ls[0]), mp = mergePlan();
  const clipPre = () => { const all = font.design.layers, i = all.indexOf(ls[0]); return [...(i > 0 ? [all[i - 1].id] : []), ...ls.map(x => x.id)]; };
  return [
    !short && { label: 'New layer', fold: 'New', kbd: 'Ctrl Shift N', run: addInkLayer },
    !short && { label: 'New adjustment layer', fold: 'New', more: true, run: sub(adjustMenuItems()) },
    { label: g ? 'Duplicate group' : many ? `Duplicate ${n} layers` : 'Duplicate layer', kbd: 'Ctrl J', run: () => duplicateLayer(l.id) },
    (g || !many) && { label: g ? 'Rename group' : 'Rename layer', kbd: 'F2', run: () => setTimeout(renameSel) },
    { label: g ? 'Delete group and its layers' : many ? `Delete ${n} layers` : 'Delete layer', kbd: 'Del', danger: short, run: () => deleteLayer(l.id) },
    'sep',
    { label: 'Group layers', kbd: 'Ctrl G', run: groupSelected },
    { label: 'Ungroup layers', kbd: 'Ctrl Shift G', disabled: !ing, run: ungroupSelected },
    !short && { label: 'Select all layers', kbd: 'Ctrl Alt A', run: selectAllLayers },
    { label: hidden ? 'Show' : 'Hide', inline: 'Layer', kbd: 'Ctrl ,', run: hideSel },
    { label: locked ? 'Unlock' : 'Lock', inline: 'Layer', kbd: 'Ctrl /', run: lockSel },
    { label: 'Lock transparent pixels', inline: 'Layer', short: 'Alpha lock', kbd: '/', checked: ls.every(x => x.lockAlpha), run: alphaLockSel },
    'sep',
    !m && { label: 'Add layer mask: reveal all', fold: 'Add layer mask', run: () => lmAdd(o, 'reveal') },
    !m && { label: 'Add layer mask: hide all', fold: 'Add layer mask', run: () => lmAdd(o, 'hide') },
    m && { label: 'Layer mask', more: true, run: () => { const x = cmdAt[0], y = cmdAt[1]; setTimeout(() => lmMenu(o, x, y), 0); } },
    { label: ls.every(x => x.clip) ? 'Release clipping mask' : 'Create clipping mask', kbd: 'Ctrl Alt G', disabled: !clipOk, preview: clipPre, run: clipSel },
    'sep',
    { label: 'Arrange', more: true, run: sub([{ label: 'Bring to front', kbd: 'Ctrl Shift ]', run: () => arrangeSel('front') }, { label: 'Bring forward', kbd: 'Ctrl ]', run: () => arrangeSel('forward') }, { label: 'Send backward', kbd: 'Ctrl [', run: () => arrangeSel('backward') }, { label: 'Send to back', kbd: 'Ctrl Shift [', run: () => arrangeSel('back') }]) },
    { label: many ? 'Align' : 'Align to artboard', more: true, disabled: !many && !boardOf(l), run: sub(ALIGNS.map(([k, t]) => ({ label: t, run: () => alignSel(k) }))) },
    { label: 'Distribute', more: true, disabled: selUnits().length < 3, run: sub([{ label: 'Spacing across', run: () => distributeSel('x', true) }, { label: 'Spacing down', run: () => distributeSel('y', true) }, { label: 'Centres across', run: () => distributeSel('x') }, { label: 'Centres down', run: () => distributeSel('y') }]) },
    many && { label: 'Free transform', kbd: 'Ctrl T', run: mtStart },
    'sep',
    { label: mp.label, inline: 'Merge', short: mp.short, kbd: many ? 'Ctrl E' : undefined, disabled: !mp.ls.length, preview: () => mp.ls.map(x => x.id), run: () => mergeSelected() },
    !short && { label: 'Merge visible', inline: 'Merge', short: 'Visible', kbd: 'Ctrl Shift E', preview: () => visibleHere().map(x => x.id), run: () => mergeVisible() },
    !short && { label: 'Stamp visible (a merged copy on top)', inline: 'Merge', short: 'Stamp', kbd: 'Ctrl Alt Shift E', preview: () => visibleHere().map(x => x.id), run: () => stampVisible() },
    { label: 'Layer Style…', inline: 'Style', short: 'Edit…', kbd: 'Shift F', disabled: ls.length !== 1, why: 'Select one layer', run: () => openFx({ kind: 'layer', layer: ls[0] }) },
    ...styleRows(ls).map(it => ({ ...it, inline: 'Style', short: it.label.split(' ')[0] })),      // (Copy / Paste Layer Style: app-fx.js; one row, so that the menu fits a small screen)
    ...(!short ? inkVecRow(currentLayer()) : []),      // (Convert to vector shape: app-vector.js)
    rasterRow(),                        // (Photoshop's Rasterize submenu: app-raster.js)
    many && short && { label: 'Copy', kbd: 'Ctrl C', run: copyAny },
  ].filter(Boolean).filter((it, i, a) => !(it === 'sep' && (!i || a[i - 1] === 'sep' || i === a.length - 1)));
}
function selectAllLayers() { const ls = font.design.layers.filter(l => l.visible && !l.locked && (!boardHere() || l.board === boardHere())); if (ls.length) { msSet(ls.map(l => l.id)); moveToolFor(); } }
function hideSel() { const g = currentGroup(), ls = selLayers(); if (g) return groupToggle(g); setLayer(ls[0].id, { visible: ls.every(l => !l.visible) }); }
function lockSel() { const g = currentGroup(), ls = selLayers(); if (g) return groupLock(g); setLayer(ls[0].id, { locked: !ls.every(l => l.locked) }); }
// clipped to a drawing with nothing on it, a layer is gone from sight: said, with what brings it back
function clipSaid(l = currentLayer()) {
  const b = l.clip && clipBases().get(l.id);
  if (b && isInk(b) && isEmpty(b)) toast(`“${l.name}” now shows only inside “${b.name}”, and that is empty: draw on it, or put a shape or a text right below “${l.name}”`, 6000);
  else if (!l.clip && !$('#toast').hidden && /and that is empty/.test($('#toast').textContent)) toast(`“${l.name}” shows whole again`);
}
function clipSel() {
  const ls = selLayers(), off = ls.every(l => l.clip);
  if (currentGroup()) return;
  if (!clipRoom(ls[0])) return toast(CLIP_NONE(ls[0]));
  checkpoint();
  for (const l of ls) if (off) delete l.clip; else l.clip = true;
  clipSaid();
  renderLayers(); draw(); scheduleSave();
}
// Photoshop's keys (Default Keyboard Shortcuts), where Typegen had nothing on them. Ctrl E merges only with several layers
// or a group selected: with one it is still the quick export
addEventListener('keydown', e => {
  if (!designing() || textEd || document.querySelector('dialog[open]')) return;
  const t = e.target;
  if (t && (t.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range'))) return;
  if (typeof F3D !== 'undefined' && F3D) return;
  if (typeof RT !== 'undefined' && RT) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), sh = e.shiftKey, al = e.altKey;
  const run = f => { e.preventDefault(); e.stopImmediatePropagation(); if (typeof closeMenu === 'function') closeMenu(); closePop(); f(); };
  if (!mod) {
    if (MT && (k === 'enter' || k === 'escape')) return run(() => mtEnd(k === 'escape'));
    if (k === 'f2' && !al && !sh && !MT && (currentGroup() || !msIds().length)) return run(renameSel);
    if ((k === 'delete' || k === 'backspace') && !al && !(t && t.closest && t.closest('.adj-curve')) && !msIds().length && (currentGroup() || currentLayer().adjust)) return run(() => deleteLayer(currentLayer().id));
    return;
  }
  const many = msIds().length > 1 || !!currentGroup();
  if (typeof strokeSelCount === 'function' && strokeSelCount() && !msIds().length && (k === 'g' || k === 'j' || /^Bracket/.test(e.code))) return;      // (strokes selected in a drawing: the keys are theirs, app-strokes.js)
  if (k === 'g' && !al) return run(sh ? ungroupSelected : groupSelected);
  if (k === 'g' && al && !sh) return run(clipSel);
  if (k === 'j' && !al && !sh) return run(() => duplicateLayer(currentLayer().id));
  if (k === 'n' && sh && !al) return run(addInkLayer);
  if (k === 'a' && al && !sh) return run(selectAllLayers);
  if (k === ',' && !sh && !al) return run(hideSel);
  if (k === '/' && !sh && !al) return run(lockSel);
  if (e.code === 'BracketRight' && !al) return run(() => arrangeSel(sh ? 'front' : 'forward'));
  if (e.code === 'BracketLeft' && !al) return run(() => arrangeSel(sh ? 'back' : 'backward'));
  if (k === 'e' && sh && al) return run(stampVisible);
  if (k === 'e' && sh && !al) return run(mergeVisible);
  if (k === 'e' && !sh && !al && many) return run(mergeSelected);
  if (k === 't' && !sh && !al && many) return run(mtStart);
}, true);
