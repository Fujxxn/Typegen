/* Typegen app: the Shape Builder tool (Illustrator's Shift M), design mode, in the Shape layer button's list (Shift U steps to it).
   It works on the selected vector and shape layers (all visible, unlocked ones when fewer than two are: the one just drawn stays
   selected, and alone there is nothing to build): where they overlap
   they are cut into faces (shapebuild.js), and lines cut them too.
   - Hover: the face under the pointer is lit. Click or drag across faces: they become one new shape, in the look of the top
     shape under the press, and the shapes they came from lose them. Alt: the faces are deleted instead. Shift + drag: a box.
   - Ctrl held, on whole shapes: drag from one shape across others. Ctrl: Subtract (the others are cut out of the one pressed,
     which keeps its own look and settings), Ctrl Alt: Intersect, Ctrl Shift: Exclude (SB_MODES, sbMode; the name rides
     beside the pointer, the result is lit before letting go).
   - The options bar (#sbBar) has Pathfinder's operations, done at once on all of them: Unite, Minus front, Minus back,
     Intersect, Exclude, Divide (each face its own shape).
   Curves stay curves (cut where they meet), so a result can be built on again. One undo step each.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Tests: node --test _test/shapebuild.test.js; check: node _test/regress/ui.js shapebuild */
'use strict';

/* ---------------- what it works on ---------------- */
Object.assign(ICONS, { sbuild: '<circle cx="5.6" cy="6.6" r="3.9"/><circle cx="10.4" cy="6.6" r="3.9"/><path d="M12 10.6v4.2M9.9 12.7h4.2"/>' });
Object.assign(TOOL_INFO, { sbuild: ['Shape builder — drag across shapes to join their parts (Alt: delete, Shift: box; Ctrl: subtract, Ctrl Alt: intersect, Ctrl Shift: exclude)', 'Shift U'] });
Object.assign(TOOL_CURSOR, { sbuild: 'sbuild' });
const sbShapeLayer = l => l && ['vec', 'shape'].includes(l.kind) && l.visible && !l.locked;
// the shapes it works on, bottom first
function sbLayers() {
  if (!designing()) return [];
  const sel = (typeof selLayers === 'function' ? selLayers() : [currentLayer()]).filter(sbShapeLayer);
  return sel.length > 1 ? font.design.layers.filter(l => sel.includes(l)) : font.design.layers.filter(sbShapeLayer);
}
const sbKey = ls => JSON.stringify(ls.map(l => [l.id, l.x, l.y, l.w, l.h, l.vec, l.shape, l.rot, l.skx, l.sky, l.flipX, l.flipY, l.warp, l.mesh]));
let SB = null;          // { key, layers, shapes, A } kept until a shape changes
function sbNow() {
  const layers = sbLayers(), key = sbKey(layers);
  if (SB && SB.key === key) return SB.layers.length ? SB : null;
  const shapes = layers.map(l => {
    const parts = [];
    for (const s of vecUnits(l)) if (s.same && parts.length) parts[parts.length - 1].subs.push(s); else parts.push({ op: s.op || 'add', subs: [s] });
    return { parts, fill: !(l.kind === 'vec' && l.vec.t === 'line') && parts.some(p => p.subs.some(s => s.closed)) };
  });
  SB = { key, layers, shapes, A: layers.length ? TGShapeBuild.build(shapes) : null, paths: new Map() };
  return layers.length ? SB : null;
}
// a face's outline on the canvas (its pieces: straight enough at any zoom)
function sbPath(S, i) {
  let p = S.paths.get(i);
  if (!p) { p = new Path2D(); for (const r of S.A.faces[i].rings) { p.moveTo(r[0], r[1]); for (let k = 2; k < r.length; k += 2) p.lineTo(r[k], r[k + 1]); p.closePath(); } S.paths.set(i, p); }
  return p;
}

/* ---------------- results ---------------- */
const SB_DROP = ['rot', 'skx', 'sky', 'warp', 'mesh', 'flipX', 'flipY'];
// the outline of some faces is one even-odd path: its rings inside others are holes (each a part of its own, the counters of a B
// were filled in)
const sbOne = subs => subs.map((s, i) => ({ ...s, op: 'add', ...(i ? { same: true } : {}) }));
// a new shape of these outlines, in src's look
function sbNew(src, subs) {
  const u = TGVec.fromUnits(sbOne(subs));
  if (!u) return null;
  const n = { ...src, id: layerId('V'), kind: 'vec', name: src.autoName ? 'Shape' : src.name, color: vecColor(src), ...u.box, vec: u.v };
  delete n.shape; delete n.autoName; delete n.userMask; delete n.group;
  for (const k of SB_DROP) delete n[k];
  lookCopy(src, n);
  for (const k of ['paint', 'stroke']) if (src[k]) n[k] = JSON.parse(JSON.stringify(src[k]));
  vecPaintsMoved(n, src, u.box);
  if (src.group) n.group = src.group;
  return n;
}
// a shape given a new outline (a shape layer becomes a vector shape)
function sbReshape(l, subs) {
  const u = TGVec.fromUnits(sbOne(subs)), ls = font.design.layers;
  if (!u) return l;
  const n = l.kind === 'vec' ? l : { ...l, kind: 'vec', color: vecColor(l) };
  if (n !== l) { delete n.shape; ls[ls.indexOf(l)] = n; }
  const was = { ...l };
  Object.assign(n, u.box, { vec: u.v });
  vecPaintsMoved(n, was, u.box);
  for (const k of SB_DROP) delete n[k];
  if (was.userMask) lmCarry(was, n);
  return n;
}
// put the new layers in above the top one of `at`, take away `gone`, and select what is left of the shapes with the new ones
function sbFinish(S, made, gone, at, what) {
  const d = font.design, ids = new Set(gone.map(l => l.id)), top = d.layers.map(l => l.id).filter(id => at.includes(id)).pop();
  d.layers.splice((top ? d.layers.findIndex(l => l.id === top) : d.layers.length - 1) + 1, 0, ...made);
  d.layers = d.layers.filter(l => !ids.has(l.id));
  if (!d.layers.some(l => l.kind === 'ink' && !l.adjust)) d.layers.push(newInkLayer(layerName('ink')));
  if (!d.layers.some(l => l.id === d.active && l.kind === 'ink')) d.active = d.layers.filter(l => l.kind === 'ink').pop().id;
  if (ids.has(designSel)) designSel = null;
  if (typeof adoptLayers === 'function') adoptLayers();
  const keep = [...S.layers.map(l => l.id).filter(id => !ids.has(id)), ...made.map(l => l.id)].filter(id => layerById(id));
  const was = typeof msIds === 'function' ? msIds() : [];
  if (was.length && typeof msSet === 'function') msSet(keep, made.length ? made[made.length - 1].id : undefined);
  else if (made.length) selectLayer(made[made.length - 1].id);
  SB = null;
  renderLayers(); draw(); scheduleSave();
  if (what) toast(what);
}
// faces F joined into one new shape (or deleted: del), taken from every shape they were part of; start: the face pressed first
function sbApply(F, del, start) {
  const S = sbNow();
  if (!S || !F.size) return;
  const { A, layers, shapes } = S, gone = [], at = [];
  checkpoint();
  layers.forEach((l, si) => {
    if (!shapes[si].fill) return;
    const mine = TGShapeBuild.covered(A, si);
    if (!mine.some(f => F.has(f))) return;
    at.push(l.id);
    const rest = mine.filter(f => !F.has(f));
    if (rest.length) sbReshape(l, TGShapeBuild.outline(A, rest)); else gone.push(l);
  });
  const made = [];
  if (!del) {
    const tops = start >= 0 ? A.faces[start].in : [], fills = layers.filter((l, i) => shapes[i].fill), src = tops.length ? layers[tops[tops.length - 1]] : fills[fills.length - 1] || layers[layers.length - 1];
    const n = sbNew(layerById(src.id) || src, TGShapeBuild.outline(A, [...F]));
    if (n) { made.push(n); at.push(src.id); }
  }
  sbFinish(S, made, gone, at, null);
}
/* ----- Pathfinder: on all of them at once ----- */
const SB_OPS = [
  ['unite', 'Unite', '<path d="M2 2h8v4h4v8H6v-4H2z" fill="currentColor"/>'],
  ['front', 'Minus front', '<path d="M2 2h8v4H6v4H2z" fill="currentColor"/><path d="M6 6h8v8H6z" stroke-dasharray="1.6 1.3"/>'],
  ['back', 'Minus back', '<path d="M10 6h4v8H6v-4h4z" fill="currentColor"/><path d="M2 2h8v8H2z" stroke-dasharray="1.6 1.3"/>'],
  ['intersect', 'Intersect', '<path d="M2 2h8v8H2zM6 6h8v8H6z"/><path d="M6 6h4v4H6z" fill="currentColor"/>'],
  ['exclude', 'Exclude', '<path d="M2 2h8v4H6v4H2zM10 6h4v8H6v-4h4z" fill="currentColor"/><path d="M6 6h4v4H6z"/>'],
  ['divide', 'Divide — each part its own shape', '<path d="M2 2h7v3.2H5.2V9H2zM10.8 7H14v7H7v-3.2h3.8z"/><path d="M6.6 6.6h2.8v2.8H6.6z" fill="currentColor"/>'],
];
function sbOp(op) {
  const S = sbNow(), name = (SB_OPS.find(o => o[0] === op) || [, op])[1].split(' — ')[0];
  if (!S) return toast('Select the shapes to work on first');
  const { A, layers, shapes } = S, fill = layers.map((l, i) => i).filter(i => shapes[i].fill);
  if (fill.length < (op === 'divide' ? 1 : 2)) return toast('Select two shapes or more');
  const n = fill.length, bottom = fill[0], top = fill[n - 1], ins = f => A.faces[f].in, all = A.faces.map((f, i) => i).filter(i => ins(i).length);
  const pick = {
    unite: () => [[all, top]],
    front: () => [[all.filter(f => ins(f).length === 1 && ins(f)[0] === bottom), bottom]],
    back: () => [[all.filter(f => ins(f).length === 1 && ins(f)[0] === top), top]],
    intersect: () => [[all.filter(f => ins(f).length === n), top]],
    exclude: () => [[all.filter(f => ins(f).length % 2), top]],
    divide: () => all.map(f => [[f], ins(f)[ins(f).length - 1]]),
  }[op]();
  checkpoint();
  const made = pick.filter(([F]) => F.length).map(([F, si]) => sbNew(layers[si], TGShapeBuild.outline(A, F))).filter(Boolean);
  const gone = fill.map(i => layers[i]);
  sbFinish(S, made, gone, gone.map(l => l.id), made.length ? `${name}: ${made.length === 1 ? 'one shape' : made.length + ' shapes'}` : `${name}: nothing was left`);
}

/* ---------------- the tool on the canvas ---------------- */
// what the keys held mean: on parts (join, delete) or on whole shapes (subtract, intersect, exclude: from the shape pressed
// across the shapes the drag passes over)
const SB_MODES = { join: ['Join', '13,153,255'], delete: ['Delete', '230,60,60'], subtract: ['Subtract', '240,130,20'], intersect: ['Intersect', '150,80,220'], exclude: ['Exclude', '20,165,145'] };
const sbMode = e => (e.ctrlKey || e.metaKey ? (e.altKey ? 'intersect' : e.shiftKey ? 'exclude' : 'subtract') : e.altKey ? 'delete' : 'join');
const sbWhole = m => m === 'subtract' || m === 'intersect' || m === 'exclude';
const SB_KEYS = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
let sbHot = -1;
const sbTop = (A, f) => (f >= 0 && A.faces[f].in.length ? A.faces[f].in[A.faces[f].in.length - 1] : -1);
// the faces a whole-shape operation leaves: s0 the shape pressed, K the shapes taken in (s0 too)
function sbWholeFaces(A, mode, s0, K) {
  const n = f => A.faces[f].in.filter(i => K.has(i)).length, all = A.faces.map((f, i) => i);
  if (mode === 'subtract') return all.filter(f => A.faces[f].in.includes(s0) && n(f) === 1);
  if (mode === 'intersect') return all.filter(f => n(f) === K.size);
  return all.filter(f => n(f) % 2);
}
function sbDown(p, e) {
  const S = sbNow();
  if (!S) { toast('Draw or select shapes to build with'); return; }
  const f = TGShapeBuild.faceAt(S.A, p.x, p.y), m = sbMode(e), s0 = sbTop(S.A, f);
  drag = { k: 'sbuild', mode: m, box: e.shiftKey && !e.ctrlKey && !e.metaKey, at: [p.x, p.y], to: [p.x, p.y], line: [[p.x, p.y]], F: new Set(f >= 0 ? [f] : []), start: f, s0, K: new Set(s0 >= 0 ? [s0] : []) };
  draw();
}
function sbMove(p, e) {
  const d = drag, S = sbNow();
  d.mode = d.box ? (e.altKey ? 'delete' : 'join') : sbMode(e); d.to = [p.x, p.y];
  if (!S) return;
  if (d.box) d.F = new Set(TGShapeBuild.facesIn(S.A, [d.at[0], d.at[1], p.x, p.y]));
  else {
    const [x0, y0] = d.line[d.line.length - 1], n = Math.max(1, Math.ceil(Math.hypot(p.x - x0, p.y - y0) * view.z / 3));
    for (let k = 1; k <= n; k++) {
      const f = TGShapeBuild.faceAt(S.A, x0 + (p.x - x0) * k / n, y0 + (p.y - y0) * k / n);
      if (f < 0) continue;
      d.F.add(f); if (d.start < 0) d.start = f;
      const t = sbTop(S.A, f);
      if (t >= 0) { if (d.s0 < 0) d.s0 = t; d.K.add(t); }
    }
    d.line.push([p.x, p.y]);
  }
  drawSoon();
}
function sbEnd(d) {
  if (sbWhole(d.mode)) return sbWholeApply(d);
  if (d.F.size) sbApply(d.F, d.mode === 'delete', d.start); else draw();
}
function sbWholeApply(d) {
  const S = sbNow(), name = SB_MODES[d.mode][0];
  if (!S || d.s0 < 0 || d.K.size < 2) { draw(); return toast(`${name}: drag from one shape across another`); }
  const { A, layers } = S, F = sbWholeFaces(A, d.mode, d.s0, d.K), K = [...d.K].sort((a, b) => a - b), base = layers[d.s0];
  checkpoint();
  if (d.mode === 'subtract') {
    const gone = K.filter(i => i !== d.s0).map(i => layers[i]);
    if (F.length) sbReshape(base, TGShapeBuild.outline(A, F)); else gone.push(base);
    return sbFinish(S, [], gone, K.map(i => layers[i].id), F.length ? `Subtract: ${gone.length === 1 ? 'one shape' : gone.length + ' shapes'} cut out of “${base.name}”` : 'Subtract: nothing was left');
  }
  const n = F.length ? sbNew(base, TGShapeBuild.outline(A, F)) : null, gone = K.map(i => layers[i]);
  sbFinish(S, n ? [n] : [], gone, gone.map(l => l.id), n ? `${name}: ${K.length} shapes made one` : `${name}: nothing was left`);
}
// the pieces outlined; what the press would make lit (hatched in the colour of what it does); the drag's line or box; its name
let sbHatch = null;
function sbOverlay() {
  if (!designing() || tool !== 'sbuild') return;
  const S = sbNow();
  if (!S) return;
  const d = drag && drag.k === 'sbuild' ? drag : null, mode = d ? d.mode : sbMode(SB_KEYS), A = S.A;
  let lit;
  if (d) lit = sbWhole(mode) ? (d.K.size > 1 ? sbWholeFaces(A, mode, d.s0, d.K) : TGShapeBuild.covered(A, d.s0)) : [...d.F];
  else if (sbHot < 0 || sbHot >= A.faces.length) lit = [];
  else if (sbWhole(mode)) { const t = sbTop(A, sbHot); lit = t >= 0 ? TGShapeBuild.covered(A, t) : []; }
  else lit = [sbHot];
  const col = SB_MODES[mode][1];
  if (!sbHatch || sbHatch.col !== col) {
    const c = document.createElement('canvas'); c.width = c.height = 6;
    const q = c.getContext('2d'); q.strokeStyle = `rgba(${col},.75)`; q.lineWidth = 1; q.beginPath(); q.moveTo(-1, 7); q.lineTo(7, -1); q.moveTo(5, 7); q.lineTo(7, 5); q.moveTo(-1, 1); q.lineTo(1, -1); q.stroke();
    sbHatch = { col, pat: ctx.createPattern(c, 'repeat') };
  }
  ctx.save(); ctx.translate(view.x, view.y); ctx.scale(view.z, view.z);
  ctx.lineWidth = 1 / view.z; ctx.strokeStyle = 'rgba(13,153,255,.55)';
  A.faces.forEach((f, i) => ctx.stroke(sbPath(S, i)));
  for (const i of lit) { ctx.fillStyle = `rgba(${col},.16)`; ctx.fill(sbPath(S, i), 'evenodd'); }
  ctx.restore();
  if (lit.length) {               // (the hatching in screen pixels, so it stays fine at any zoom)
    ctx.save();
    const m = new DOMMatrix([view.z, 0, 0, view.z, view.x, view.y]), all = new Path2D(), edge = new Path2D();
    for (const i of lit) all.addPath(sbPath(S, i), m);
    edge.addPath(new Path2D(TGShapeBuild.outline(A, lit).map(s => TGVec.d({ subs: [s] })).join('')), m);
    ctx.fillStyle = sbHatch.pat; ctx.fill(all, 'evenodd');
    ctx.lineWidth = 1.5; ctx.strokeStyle = `rgb(${col})`; ctx.stroke(edge);
    ctx.restore();
  }
  const at = d ? d.to : hover && [hover.x, hover.y];
  if (d) {
    ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = `rgb(${col})`;
    if (d.box) { const a = scr(d.at), b = scr(d.to); ctx.setLineDash([4, 3]); ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); }
    else { ctx.beginPath(); d.line.forEach((q, k) => { const s = scr(q); if (k) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); }); ctx.stroke(); }
    ctx.restore();
  }
  if (at && (d || mode !== 'join')) { const q = scr(at); ctx.save(); shpPill(SB_MODES[mode][0], q[0] + 18, q[1] + 26, false); ctx.restore(); }
}
{
  const hover0 = shpHover, over0 = shpOverlay, move0 = vecDragMove, end0 = vecDragEnd, cur0 = designToolCursor;
  shpHover = function (p) {
    if (designing() && tool === 'sbuild') { const S = sbNow(), f = S ? TGShapeBuild.faceAt(S.A, p.x, p.y) : -1; if (f !== sbHot) { sbHot = f; drawSoon(); } return false; }
    return hover0.apply(this, arguments);
  };
  shpOverlay = function () { over0.apply(this, arguments); sbOverlay(); };
  vecDragMove = function (p, e) { if (drag.k === 'sbuild') { sbMove(p, e); return true; } return move0.apply(this, arguments); };
  vecDragEnd = function (d) { if (d.k === 'sbuild') { sbEnd(d); return true; } return end0.apply(this, arguments); };
  designToolCursor = function (p, e) { return tool === 'sbuild' ? cur(['delete', 'subtract'].includes(sbMode(e)) ? 'sbuildDel' : 'sbuild') : cur0.apply(this, arguments); };
}
// a key down or up: what a press would do changes (its colour, its name, the cursor)
for (const type of ['keydown', 'keyup']) addEventListener(type, e => {
  const was = sbMode(SB_KEYS);
  for (const k in SB_KEYS) SB_KEYS[k] = e[k];
  if (designing() && tool === 'sbuild' && sbMode(SB_KEYS) !== was) { drawSoon(); if (hover && !drag) cv.style.cursor = canvasCursor(hover, SB_KEYS); }
});
addEventListener('blur', () => { for (const k in SB_KEYS) SB_KEYS[k] = false; });

/* ---------------- the options bar ---------------- */
const sbBar = mk('div', { id: 'sbBar', hidden: true });
$('#optBar').append(sbBar);
function syncSbBar() {
  const on = designing() && tool === 'sbuild';
  sbBar.hidden = !on;
  if (!on || sbBar.childElementCount) return;
  sbBar.replaceChildren(...SB_OPS.map(([op, t, svg]) => {
    const b = mk('button', { type: 'button', className: 'ly-tog', title: t, innerHTML: `<svg viewBox="0 0 16 16">${svg}</svg>` });
    b.setAttribute('aria-label', t.split(' — ')[0]); b.dataset.op = op;
    b.onclick = () => sbOp(op);
    return b;
  }));
}
{ const opt0 = syncOptBar; syncOptBar = function () { syncSbBar(); return opt0.apply(this, arguments); }; }
