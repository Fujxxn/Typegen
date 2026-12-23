/* Typegen app: the strokes of a drawing layer as objects of their own, in design mode. With the Move tool a press on a
   stroke (a brush stroke or a pen / shape path) selects just it (Shift adds or takes away), and dragging moves only the
   strokes selected; a press elsewhere still moves the whole layer, as before. Ctrl A selects every stroke of the current
   drawing layer, Esc lets them go. Groups of strokes, the selection box, isolation and their order in the stack are in
   app-strokegroups.js (a press on one member takes the whole group). With strokes selected: Ctrl C / Ctrl V copy and paste them (into the current drawing
   layer, a step down and right each time), Delete removes them, Ctrl Shift J moves them to a new drawing layer of their
   own (so a Volume or any modifier can work on them alone), and the right-click menu has the same. Selection:
   STROKE_SEL = { id: the layer, s: Set of indices into l.strokes, p: Set of indices into l.paths, arr: the arrays then }.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js). */

/* ---------------- which strokes are selected ---------------- */
let STROKE_SEL = null, strokeClip = null;      // strokeClip: { strokes, paths, n: pastes so far }
// the selection, if it is still about the layer as it is (an undo or a whole-layer move made new arrays: it is gone)
function strokeSelNow() {
  const q = STROKE_SEL;
  if (!q || !designing()) return null;
  const l = layerById(q.id);
  if (!l || l.kind !== 'ink' || l.strokes !== q.arr[0] || l.paths !== q.arr[1] || (!q.s.size && !q.p.size)) return null;
  return { l, s: [...q.s].filter(i => i < l.strokes.length), p: [...q.p].filter(i => i < l.paths.length) };
}
const strokeSelCount = () => { const q = strokeSelNow(); return q ? q.s.length + q.p.length : 0; };
function strokeSelect(l, s = [], p = [], add = false) {
  const keep = add && strokeSelNow();
  STROKE_SEL = { id: l.id, s: new Set(keep && keep.l === l ? keep.s : []), p: new Set(keep && keep.l === l ? keep.p : []), arr: [l.strokes, l.paths] };
  for (const i of s) STROKE_SEL.s.add(i);
  for (const i of p) STROKE_SEL.p.add(i);
  draw();
}
function strokeSelClear() { if (STROKE_SEL) { STROKE_SEL = null; draw(); } }

/* ---------------- what is under the pointer ---------------- */
// the distance from (x, y) to the segment a-b
function strokeSegDist(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? clamp(((x - ax) * dx + (y - ay) * dy) / L, 0, 1) : 0;
  return Math.hypot(ax + dx * t - x, ay + dy * t - y);
}
// a path's outline as points (its anchors with a few points along each curve)
function strokePathPoly(pt) {
  const n = pt.nodes || [], out = [];
  for (let i = 0; i < n.length; i++) {
    const a = n[i], b = n[(i + 1) % n.length];
    out.push([a.x, a.y]);
    if (i === n.length - 1 && !pt.closed) break;
    const curved = Number.isFinite(a.ox) && Number.isFinite(b.ix) && (a.ox !== a.x || a.oy !== a.y || b.ix !== b.x || b.iy !== b.y);
    if (curved) for (let k = 1; k < 8; k++) { const t = k / 8, u = 1 - t; out.push([u * u * u * a.x + 3 * u * u * t * a.ox + 3 * u * t * t * b.ix + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * a.oy + 3 * u * t * t * b.iy + t * t * t * b.y]); }
  }
  return out;
}
const strokeInPoly = (q, x, y) => { let inside = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) inside = !inside; return inside; };
// the top stroke or path of l under p: { s: index } / { p: index }, or null (ok(kind, index): only those it allows)
function strokeAt(l, p, ok) {
  const tol = 6 / view.z;
  for (let i = (l.paths || []).length - 1; i >= 0; i--) {
    if (ok && !ok('p', i)) continue;
    const pt = l.paths[i], q = strokePathPoly(pt);
    if (q.length < 2) continue;
    if ((pt.closed || pt.fill) && q.length >= 3 && strokeInPoly(q, p.x, p.y)) return { p: i };
    for (let k = 0; k + 1 < q.length + (pt.closed ? 1 : 0); k++) { const a = q[k], b = q[(k + 1) % q.length]; if (strokeSegDist(p.x, p.y, a[0], a[1], b[0], b[1]) <= tol + (pt.w || 0) / 2) return { p: i }; }
  }
  for (let i = (l.strokes || []).length - 1; i >= 0; i--) {
    if (ok && !ok('s', i)) continue;
    const st = l.strokes[i], q = st.pts || [], r = tol + Math.max(st.w || 0, 0.2) / 2;
    if (q.length === 2 && Math.hypot(q[0] - p.x, q[1] - p.y) <= r) return { s: i };
    for (let k = 0; k + 3 < q.length; k += 2) if (strokeSegDist(p.x, p.y, q[k], q[k + 1], q[k + 2], q[k + 3]) <= r) return { s: i };
  }
  return null;
}

/* ---------------- the Move tool on a drawing layer (mediaDown, app-design.js) ---------------- */
// true: the press was on a stroke and is taken (selected, and a drag moves the selection)
function strokeDown(l, p, e) {
  if (!l || l.kind !== 'ink' || l.locked || !e || e.button !== 0) return false;
  const hit = strokeAt(l, p, sgOk(l));
  if (!hit) { if (!e.shiftKey) strokeSelClear(); return false; }
  const cur = strokeSelNow(), on = cur && cur.l === l && (hit.s !== undefined ? cur.s.includes(hit.s) : cur.p.includes(hit.p));
  if (e.shiftKey) {                     // Shift: add it, or take it away
    const u = sgUnit(l, hit);           // (its whole group: app-strokegroups.js)
    if (on) { for (const i of u.s) STROKE_SEL.s.delete(i); for (const i of u.p) STROKE_SEL.p.delete(i); draw(); return true; }
    strokeSelect(l, u.s, u.p, true);
  } else if (!on) { const u = sgUnit(l, hit); strokeSelect(l, u.s, u.p); }
  const q = strokeSelNow();
  const sb = q && inkSelBox(q);          // (its ink's box, slid along while it is dragged)
  checkpoint();
  drag = { k: 'strokes', sb, id: l.id, at: [p.x, p.y], s: q.s, p: q.p, base: { s: q.s.map(i => l.strokes[i]), p: q.p.map(i => l.paths[i]) }, off: [0, 0] };
  return true;
}
function strokeDragMove(p, e) {
  const d = drag, l = layerById(d.id);
  if (!l) return;
  let dx = p.x - d.at[0], dy = p.y - d.at[1];
  if (e && e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }      // (Shift: straight across or up and down)
  d.off = [dx, dy];
  d.s.forEach((i, k) => { const st = d.base.s[k]; l.strokes[i] = { ...st, pts: st.pts.map((v, j) => v + (j % 2 ? dy : dx)) }; });
  d.p.forEach((i, k) => { l.paths[i] = mapPath(d.base.p[k], x => x + dx, y => y + dy); });
  designCache.delete(l);
  drawSoon();
}
function strokeDragEnd() {
  const d = drag;
  drag = null;
  if (!d.off[0] && !d.off[1]) { stepBack(); draw(); return; }      // (a click: selected, nothing moved)
  const l = layerById(d.id);
  if (l) { designCache.delete(l); adoptMoved([l]); }
  glyphChanged(); scheduleSave(); layersSoon();
}

/* ---------------- copy, paste, delete, separate ---------------- */
function strokeCopy() {
  const q = strokeSelNow();
  if (!q) return false;
  strokeClip = { strokes: JSON.parse(JSON.stringify(q.s.map(i => q.l.strokes[i]))), paths: JSON.parse(JSON.stringify(q.p.map(i => q.l.paths[i]))), n: 0 };
  toast(`Copied ${q.s.length + q.p.length === 1 ? 'a stroke' : q.s.length + q.p.length + ' strokes'}`);
  return true;
}
// where: 'front' / 'back' (Illustrator's Paste in Front / Back): in place, right above / below what is selected
function strokePaste(where) {
  const l = designInk();
  if (!strokeClip || !l || l.locked) return false;
  const k = where ? 0 : ++strokeClip.n * 10 / Z100;      // (each plain paste 10 px further down and right)
  checkpoint();
  const c = sgFresh(strokeClip, sgPath(l));      // (its groups are new ones; inside an isolated group it joins that group)
  sgInsert(l, freshIds(c.strokes).map(st => ({ ...st, pts: st.pts.map(v => v + k) })), freshIds(c.paths.map(pt => mapPath(pt, x => x + k, y => y + k))), where);      // (copies: ids of their own)
  designCache.delete(l); glyphChanged(); scheduleSave(); layersSoon();
  return true;
}
function strokeDelete() {
  const q = strokeSelNow();
  if (!q) return false;
  checkpoint();
  const S = new Set(q.s), P = new Set(q.p);
  q.l.strokes = q.l.strokes.filter((_, i) => !S.has(i)); q.l.paths = q.l.paths.filter((_, i) => !P.has(i));
  STROKE_SEL = null;
  designCache.delete(q.l); glyphChanged(); scheduleSave(); layersSoon();
  return true;
}
// the selected strokes to a new drawing layer right above (Photoshop's Layer via Cut), selected there
function strokeSeparate() {
  const q = strokeSelNow();
  if (!q) return false;
  checkpoint();
  const S = new Set(q.s), P = new Set(q.p), src = q.l;
  const nl = { ...newInkLayer((src.name + ' part').slice(0, 40)), color: src.color };
  for (const k of ['brush', 'opacity', 'blend']) if (src[k] !== undefined) nl[k] = src[k];
  nl.strokes = q.s.map(i => src.strokes[i]); nl.paths = q.p.map(i => src.paths[i]);
  src.strokes = src.strokes.filter((_, i) => !S.has(i)); src.paths = src.paths.filter((_, i) => !P.has(i));
  const ls = font.design.layers, at = ls.indexOf(src);
  ls.splice(at + 1, 0, nl);
  if (src.board) nl.board = src.board;
  font.design.active = nl.id; designSel = null; STROKE_SEL = null;
  designCache.delete(src);
  glyphChanged(); renderLayers(); scheduleSave();
  toast(`Moved to a new layer: “${nl.name}”`);
  return true;
}
// rows for the canvas's right-click menu (app-design.js), when strokes are selected
function strokeMenuItems() {
  const n = strokeSelCount();
  if (!n) return sgIsoNow() ? [{ label: 'Exit isolation mode', kbd: 'Esc', run: sgIsoExit }, 'sep'] : [];
  const what = n === 1 ? 'stroke' : n + ' strokes';
  return [
    ...sgMenuItems(),
    { label: `Copy ${what}`, kbd: 'Ctrl C', run: strokeCopy },
    { label: `Move ${what} to a new layer`, kbd: 'Ctrl Shift J', run: strokeSeparate },
    { label: `Rasterize ${what}`, run: rasterStrokes },
    { label: `Delete ${what}`, kbd: 'Del', danger: true, run: strokeDelete },
    'sep',
  ];
}

/* ---------------- keys (before the app's own: only while the Move tool is on a drawing layer) ---------------- */
addEventListener('keydown', e => {
  if (!designing() || tool !== 'move' || selMedia() || textEd) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };      // (before the layer commands on the same keys: app-groups.js)
  if (drag || document.querySelector('dialog[open]') || (typeof RT !== 'undefined' && RT)) return;
  if (mod && !e.shiftKey && !e.altKey && k === 'a') {      // every stroke of the current drawing layer (of the isolated group)
    const l = designInk();
    if (!l || l.locked || (!l.strokes.length && !l.paths.length)) return;
    const ok = sgOk(l), of = (a, kind) => a.map((_, i) => i).filter(i => !ok || ok(kind, i));
    take(); strokeSelect(l, of(l.strokes, 's'), of(l.paths, 'p'));
    return;
  }
  if (sgKey(e, mod, k, take)) return;      // groups, order, isolation (app-strokegroups.js)
  if (!strokeSelCount()) {
    if (mod && !e.shiftKey && k === 'c') strokeClip = null;      // (the whole drawing copied, as before: its paste wins)
    if (mod && !e.shiftKey && k === 'v' && strokeClip && clipOurs && !layerClip) { take(); strokePaste(); }
    return;
  }
  if (e.key === 'Escape') { take(); strokeSelClear(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { take(); strokeDelete(); }
  else if (mod && !e.shiftKey && k === 'c') { take(); if (strokeCopy()) { clipOurs = true; layerClip = null; } }
  else if (mod && !e.shiftKey && k === 'v' && strokeClip && clipOurs && !layerClip) { take(); strokePaste(); }
  else if (mod && e.shiftKey && k === 'j') { take(); strokeSeparate(); }
  else if (mod && !e.shiftKey && k === 'x') { take(); if (strokeCopy()) { clipOurs = true; layerClip = null; strokeDelete(); } }
}, true);

// the box's pen lifts: strokes first (app-strokegroups.js), else layers (app-multisel.js, whose listener comes after)
addEventListener('pointerup', e => { if (drag && drag.k === 'band' && sgBandEnd(e)) e.stopPropagation(); }, true);

/* ---------------- drawn over the design (drawDesignOverlay) ---------------- */
function strokeSelOverlay() {
  sgOverlay();                          // the isolated group, the rest veiled (app-strokegroups.js)
  const q = tool === 'move' && !(drag && drag.k === 'band' && sgBandPick(drag)) && strokeSelNow();
  strokeSelShown = q;
  if (designing() && tool === 'move' && !drag && !ST) {      // the options bar's X Y W H follow what is selected and where it is
    const l = designSel || msIds().length ? null : designInk(), b = l && !isEmpty(l) && inkSelBox(inkSel(l)), key = b ? l.id + '|' + strokeSelCount() + '|' + b.join() : '';
    if (key !== inkBarKey) { inkBarKey = key; if (key) setTimeout(syncTfBar, 0); }
  }
  if (q) strokeSelDraw(q);
}
let inkBarKey = '', strokeSelShown = null;              // the selection itself being drawn (a selection box in the making has no size pill)
function strokeSelDraw(q) {
  const X = x => view.x + x * view.z, Y = y => view.y + y * view.z, acc = '#2f8cff';
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x, y, r = 0) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  ctx.save();
  ctx.strokeStyle = acc; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const i of q.s) {
    const st = q.l.strokes[i], p = st.pts || [];
    ctx.beginPath();
    for (let k = 0; k + 1 < p.length; k += 2) { if (k) ctx.lineTo(X(p[k]), Y(p[k + 1])); else ctx.moveTo(X(p[k]), Y(p[k + 1])); grow(p[k], p[k + 1], (st.w || 0) / 2); }
    ctx.stroke();
  }
  for (const i of q.p) {
    const pl = strokePathPoly(q.l.paths[i]);
    ctx.beginPath();
    pl.forEach(([x, y], k) => { if (k) ctx.lineTo(X(x), Y(y)); else ctx.moveTo(X(x), Y(y)); grow(x, y); });
    if (q.l.paths[i].closed) ctx.closePath();
    ctx.stroke();
  }
  if (x0 <= x1 && !ST) {                // (a Free Transform draws its own box: app-stroketf.js)
    // round the ink itself, not half a brush width out from the line (a tapered end is thinner than the brush); a whole
    // drawing gets every layer's outline, a part of it a dashed one. The size goes under it, as under any layer
    const b = inkSelBox(q) || [x0, y0, x1, y1];
    ctx.beginPath(); ctx.rect(X(b[0]), Y(b[1]), (b[2] - b[0]) * view.z, (b[3] - b[1]) * view.z);
    if (inkSelWhole(q)) strokeSel(); else { ctx.setLineDash([4, 3]); ctx.lineWidth = 1; ctx.stroke(); }
    if (q === strokeSelShown) sizePillPlace(q.l, X((b[0] + b[2]) / 2), Y(b[3]) + 10);
  }
  ctx.restore();
}
