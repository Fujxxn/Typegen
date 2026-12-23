/* Typegen app: layer masks (Photoshop's userMask) on every kind of layer, on adjustment layers and on groups, in design
   mode. A mask hides parts of a layer without changing it. It is kept as what was done to it, never as pixels:
     owner.userMask = { on, density, feather, base: 'reveal' | 'hide', ops: [...] }
     ops: { k: 'b', v, o, w, h, p }   a brush stroke: v 0 hides / 1 reveals, opacity, width, hardness, points
          { k: 'a', v, o, p, only }   an area (rectangle, ellipse, lasso); only: keep nothing outside it
          { k: 'g', p, v0, v1, radial }  a gradient over the whole mask
          { k: 'f', v } fill, { k: 'i' } invert
          { k: 'm', v, id, p }   a pixel selection: its pixels ('sel:<id>' in the media store) laid by three corners; a stroke or
                                 area with `in: { id, p }` shows only inside those pixels (app-select.js)
   so it stays sharp at any zoom, costs little to save, and undoes with everything else. Points are in the owner's own
   frame (lmFrame): fractions of a picture's or shape's box (text: of its size), so the mask moves, turns, stretches and
   warps with it; canvas units for drawings, adjustment layers and groups, which shift them when they are moved.
   Painting one (LM): the mask's thumbnail in Layers; B brush, G gradient, M rectangle, O ellipse, L lasso, X swaps hide and
   reveal, [ ] size, Shift [ ] hardness, 0-9 opacity, Ctrl I invert, \ shows it in red, Esc or Enter ends.
   Loaded before app-retouch.js: its press on the canvas comes first. Layer styles follow the masked shape (Photoshop's default).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js layermask */
'use strict';

addEventListener('pointermove', e => { if (typeof cueMove === 'function') cueMove(e); }, true);      // (the action highlights see every move, before a tool here can stop it: app-cues.js)

/* ---------------- the mask as data ---------------- */
const LM_MAX_OPS = 3000;
const lmNew = base => ({ on: true, density: 1, feather: 0, base: base === 'hide' ? 'hide' : 'reveal', ops: [] });
const maskOn = o => !!(o && o.userMask && o.userMask.on !== false && (o.userMask.base === 'hide' || o.userMask.ops.length));
function cleanUserMask(m) {
  if (!m || typeof m !== 'object') return null;
  const n = (v, lo, hi, d) => (Number.isFinite(+v) ? clamp(+v, lo, hi) : d), pts = (p, least) => (Array.isArray(p) && p.length >= least && p.length % 2 === 0 && p.every(v => Number.isFinite(+v)) ? p.slice(0, 40000).map(Number) : null);
  const out = { on: m.on !== false, density: n(m.density, 0, 1, 1), feather: n(m.feather, 0, 1000, 0), base: m.base === 'hide' ? 'hide' : 'reveal', ops: [] };
  for (const o of Array.isArray(m.ops) ? m.ops.slice(-LM_MAX_OPS) : []) {
    if (!o || typeof o !== 'object') continue;
    const had = out.ops.length, inn = o.in && typeof o.in === 'object' && typeof o.in.id === 'string' && /^[\w-]{1,40}$/.test(o.in.id) && pts(o.in.p, 6);      // (painted inside a selection)
    const v = +o.v ? 1 : 0, op = n(o.o, 0, 1, 1);
    if (o.k === 'f') out.ops.push({ k: 'f', v });
    else if (o.k === 'i') out.ops.push({ k: 'i' });
    else if (o.k === 'b') { const p = pts(o.p, 2); if (p) out.ops.push({ k: 'b', v, o: op, w: n(o.w, 1e-6, 1e5, 1), h: n(o.h, 0, 1, 1), p }); }
    else if (o.k === 'm') { const p = pts(o.p, 6); if (p && typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id)) out.ops.push({ k: 'm', v, o: op, id: o.id, p: p.slice(0, 6) }); }      // (a selection's pixels, by their corners: app-select.js)
    else if (o.k === 'a') { const p = pts(o.p, 6); if (p) out.ops.push({ k: 'a', v, o: op, p, ...(o.only ? { only: true } : {}) }); }
    else if (o.k === 'g') { const p = pts(o.p, 4); if (p) out.ops.push({ k: 'g', p: p.slice(0, 4), v0: n(o.v0, 0, 1, 1), v1: n(o.v1, 0, 1, 0), ...(o.radial ? { radial: true } : {}) }); }
    if (inn && out.ops.length > had) out.ops[had].in = { id: o.in.id, p: inn.slice(0, 6) };
  }
  return out;
}
const lmOwner = id => layerById(id) || (typeof groupById === 'function' ? groupById(id) : null);
const lmIsGroup = o => !!(o && !o.kind);

/* ---------------- the owner's frame: where its mask's points are on the canvas ---------------- */
// how far a drag in hand has carried a layer whose own data moves only when the pen lifts (drawings, groups)
function lmDragOff(o) {
  const d = typeof drag !== 'undefined' && drag;
  if (!d || !d.k) return [0, 0];
  if (o.kind === 'ink') {
    if (d.k === 'board' && d.inkOff && o.board === d.id && !isEmpty(o)) return d.inkOff;
    if (d.k === 'multi' && (d.inkIds.has(o.id) || (isEmpty(o) && msIds().includes(o.id)))) return d.off;
    if (d.k === 'move' && d.off && o.id === font.design.active) return d.off;
  } else if (lmIsGroup(o) && d.k === 'multi' && groupLayers(o.id).every(l => msIds().includes(l.id))) return d.off;
  return [0, 0];
}
// { to(u, v) -> canvas units, from(x, y) -> u, v, k: units per frame unit, off: a shift since `key` was taken, key }
function lmFrame(o) {
  if (!o.kind || !isBox(o)) { const d = lmDragOff(o); return { to: (u, v) => [u + d[0], v + d[1]], from: (x, y) => [x - d[0], y - d[1]], k: 1, off: d, key: 'u' }; }
  const b = boxOf(o), text = o.kind === 'text', fw = text ? o.size / b.w : 1, fh = text ? o.size / b.h : 1, fx = !!o.flipX, fy = !!o.flipY;
  const warped = !!((warpOf(o) && !(o.plane && o.depthOff)) || meshOf(o)), map = warped ? boxMap(o) : null;
  const q = warped ? quadInverse(o) : null, P = meshOf(o) ? meshPts(o) : null;
  const to = (u, v) => {
    u *= fw; v *= fh; if (fx) u = 1 - u; if (fy) v = 1 - v;
    const p = map ? map(u, v) : [b.x + u * b.w, b.y + v * b.h];
    return tfPoint(o, p[0], p[1]);
  };
  const from = (x, y) => {
    let p = tfBack(o, x, y);
    p = q ? q(p[0], p[1]) : [(p[0] - b.x) / b.w, (p[1] - b.y) / b.h];
    if (q && P) p = patchInverse(P, p);
    return [(fx ? 1 - p[0] : p[0]) / fw, (fy ? 1 - p[1] : p[1]) / fh];
  };
  return { to, from, k: text ? o.size : Math.sqrt(b.w * b.h), off: [o.x, o.y], key: JSON.stringify([b.w, b.h, o.size, o.rot || 0, o.skx || 0, o.sky || 0, fx, fy, warpOf(o), meshOf(o), !!o.depthOff]) };
}

/* ---------------- painting a mask: its alpha is how much shows ---------------- */
const lmHuge = g => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); };
// a selection's pixels as a canvas (null: still being read from the store; drawn again when it is there)
const LM_BMP = new Map();
function lmBitmap(id) {
  if (LM_BMP.has(id)) return LM_BMP.get(id);
  const m = SELMAP.get(id);
  if (!m) { if (!selLoading.has(id) && !selMissing.has(id)) { selLoading.add(id); selOf(id).then(r => { selLoading.delete(id); if (!r) selMissing.add(id); LM_KEPT.clear(); draw(); layersSoon(); }); } return null; }
  const c = pselFromBytes(m.data, m.w, m.h);
  LM_BMP.set(id, c);
  while (LM_BMP.size > 40) LM_BMP.delete(LM_BMP.keys().next().value);
  return c;
}
function lmBitmapAt(g, c, p, F) {      // laid by its corners: top left, top right, bottom left
  const o = F.to(p[0], p[1]), x = F.to(p[2], p[3]), y = F.to(p[4], p[5]);
  g.transform((x[0] - o[0]) / c.width, (x[1] - o[1]) / c.width, (y[0] - o[0]) / c.height, (y[1] - o[1]) / c.height, o[0], o[1]);
  g.drawImage(c, 0, 0);
}
function lmOp(g, op, F) {
  if (op.in) {                          // painted inside a selection: on a canvas of its own, cut by it, then put down
    const c = lmBitmap(op.in.id);
    if (!c) return;
    const s = document.createElement('canvas'); s.width = g.canvas.width; s.height = g.canvas.height;
    const h = s.getContext('2d');
    h.setTransform(g.getTransform());
    lmOp(h, { ...op, in: undefined, v: 1 }, F);
    h.save(); h.globalCompositeOperation = 'destination-in'; lmBitmapAt(h, c, op.in.p, F); h.restore();
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = op.v ? 'source-over' : 'destination-out'; g.drawImage(s, 0, 0); g.restore();
    return;
  }
  const t = g.getTransform(), kd = Math.hypot(t.a, t.b);
  g.save();
  g.fillStyle = g.strokeStyle = '#fff';
  if (op.k === 'f') { g.globalCompositeOperation = 'copy'; g.globalAlpha = op.v ? 1 : 0; lmHuge(g); }
  else if (op.k === 'i') { g.globalCompositeOperation = 'source-out'; lmHuge(g); }
  else if (op.k === 'm') { const c = lmBitmap(op.id); if (c) { g.globalCompositeOperation = op.v ? 'source-over' : 'destination-out'; g.globalAlpha = op.o; lmBitmapAt(g, c, op.p, F); } }
  else if (op.k === 'g') {
    const A = F.to(op.p[0], op.p[1]), B = F.to(op.p[2], op.p[3]);
    const gr = op.radial ? g.createRadialGradient(A[0], A[1], 0, A[0], A[1], Math.max(1e-6, Math.hypot(B[0] - A[0], B[1] - A[1]))) : g.createLinearGradient(A[0], A[1], B[0], B[1]);
    gr.addColorStop(0, `rgba(255,255,255,${op.v0})`); gr.addColorStop(1, `rgba(255,255,255,${op.v1})`);
    const m = t.inverse(), c = [[0, 0], [g.canvas.width, 0], [g.canvas.width, g.canvas.height], [0, g.canvas.height]].map(q => [m.a * q[0] + m.c * q[1] + m.e, m.b * q[0] + m.d * q[1] + m.f]);
    g.globalCompositeOperation = 'copy'; g.fillStyle = gr;
    g.beginPath(); c.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.fill();
  } else {
    g.globalCompositeOperation = op.only ? 'destination-in' : op.v ? 'source-over' : 'destination-out';
    g.globalAlpha = op.o;
    g.beginPath();
    for (let i = 0; i + 1 < op.p.length; i += 2) { const q = F.to(op.p[i], op.p[i + 1]); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }
    if (op.k === 'a') { g.closePath(); g.fill(); }
    else {
      if (op.p.length === 2) { const q = F.to(op.p[0], op.p[1]); g.lineTo(q[0] + 1e-4 / kd, q[1]); }      // (a tap: a dot)
      const w = op.w * F.k, soft = w * (1 - op.h) / 4;
      if (soft * kd > 0.4) g.filter = `blur(${(soft * kd).toFixed(2)}px)`;
      g.lineWidth = Math.max(w - 2 * soft, w * 0.2); g.lineCap = g.lineJoin = 'round';
      g.stroke();
    }
  }
  g.restore();
}
const lmOpKeys = new WeakMap();
const lmOpKey = op => { let k = lmOpKeys.get(op); if (!k) { k = JSON.stringify(op); lmOpKeys.set(op, k); } return k; };
// Kept rasters (screen only): the mask in a piece of the canvas, at the zoom, reused while panning and zooming; a stroke
// added is painted onto it rather than all of them again.
const LM_KEPT = new Map();      // id + slot -> { cv, R, k, key, off, ops: [their keys] }
function lmRaster(o, F, kd, need) {
  const m = o.userMask, kq = Math.pow(2, Math.ceil(Math.log2(Math.max(kd, 1e-3)) * 2) / 2);
  const bb = o.kind && !o.adjust ? fxBoundsOf(o) : null, f3 = m.feather / Z100 * 3;
  let N = need;
  if (bb) { N = [Math.max(need[0], bb[0] - f3), Math.max(need[1], bb[1] - f3), Math.min(need[2], bb[2] + f3), Math.min(need[3], bb[3] + f3)]; if (N[2] <= N[0] || N[3] <= N[1]) return null; }
  const keys = [m.base, ...m.ops.map(lmOpKey)], slot = o.id + '|' + kq;
  let e = LM_KEPT.get(slot);
  const dx = e ? F.off[0] - e.off[0] : 0, dy = e ? F.off[1] - e.off[1] : 0;
  if (e && e.key === F.key && e.keys.length <= keys.length && e.keys.every((k, i) => k === keys[i]) && N[0] >= e.R[0] + dx - 1e-6 && N[1] >= e.R[1] + dy - 1e-6 && N[2] <= e.R[2] + dx + 1e-6 && N[3] <= e.R[3] + dy + 1e-6) {
    if (e.keys.length < keys.length) {
      const G0 = { ...F, to: (u, v) => { const q = F.to(u, v); return [q[0] - dx, q[1] - dy]; } };      // (the raster sits where it was made)
      for (let i = e.keys.length; i < keys.length; i++) lmOp(e.g, m.ops[i - 1], G0);
      e.keys = keys;
    }
    LM_KEPT.delete(slot); LM_KEPT.set(slot, e);
    return { cv: e.cv, R: [e.R[0] + dx, e.R[1] + dy, e.R[2] + dx, e.R[3] + dy] };
  }
  const gx = (need[2] - need[0]) * 0.35, gy = (need[3] - need[1]) * 0.35;
  let R = [need[0] - gx, need[1] - gy, need[2] + gx, need[3] + gy];
  if (bb) R = [Math.max(R[0], bb[0] - f3), Math.max(R[1], bb[1] - f3), Math.min(R[2], bb[2] + f3), Math.min(R[3], bb[3] + f3)];
  const w = R[2] - R[0], h = R[3] - R[1], k = Math.min(kq, 8192 / Math.max(w, h), Math.sqrt(24e6 / (w * h)));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w * k)); c.height = Math.max(1, Math.ceil(h * k));
  const g = c.getContext('2d');
  if (m.base !== 'hide') { g.fillStyle = '#fff'; lmHuge(g); }
  g.setTransform(c.width / w, 0, 0, c.height / h, -R[0] * c.width / w, -R[1] * c.height / h);
  for (const op of m.ops) lmOp(g, op, F);
  e = { cv: c, g, R, key: F.key, off: F.off.slice(), keys };
  LM_KEPT.set(slot, e);
  while (LM_KEPT.size > 12) LM_KEPT.delete(LM_KEPT.keys().next().value);
  return { cv: c, R };
}
const lmCvOf = new WeakMap();
// the mask on a canvas the size of c's, in c's place: alpha is what shows
function maskCanvas(c, o, forExport) {
  let mc = lmCvOf.get(c.canvas);
  if (!mc) { mc = document.createElement('canvas'); lmCvOf.set(c.canvas, mc); }
  if (mc.width !== c.canvas.width || mc.height !== c.canvas.height) { mc.width = c.canvas.width; mc.height = c.canvas.height; }
  const g = mc.getContext('2d'), t = c.getTransform(), kd = Math.hypot(t.a, t.b) || 1, m = o.userMask, F = lmFrame(o);
  Object.assign(g, { globalCompositeOperation: 'source-over', globalAlpha: 1, filter: 'none', shadowColor: 'transparent' });
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, mc.width, mc.height);
  const live = LM && LM.id === o.id && LM.live && !LM.live.hold ? LM.live : null;
  const blur = m.feather / Z100 * kd;
  if (forExport) {
    if (m.base !== 'hide') { g.fillStyle = '#fff'; lmHuge(g); }
    g.setTransform(t);
    for (const op of m.ops) lmOp(g, op, F);
    if (blur > 0.3) { const s = document.createElement('canvas'); s.width = mc.width; s.height = mc.height; s.getContext('2d').drawImage(mc, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.filter = `blur(${blur.toFixed(2)}px)`; g.drawImage(s, 0, 0); g.filter = 'none'; g.globalCompositeOperation = 'source-over'; }
  } else {
    const inv = t.inverse(), cs = [[0, 0], [mc.width, 0], [mc.width, mc.height], [0, mc.height]].map(q => [inv.a * q[0] + inv.c * q[1] + inv.e, inv.b * q[0] + inv.d * q[1] + inv.f]), xs = cs.map(q => q[0]), ys = cs.map(q => q[1]);
    const pad = blur > 0 ? m.feather / Z100 * 3 : 0;
    const r = lmRaster(o, F, kd, [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad]);
    g.setTransform(t);
    if (r) { if (blur > 0.3 && !live) g.filter = `blur(${blur.toFixed(2)}px)`; g.drawImage(r.cv, r.R[0], r.R[1], r.R[2] - r.R[0], r.R[3] - r.R[1]); g.filter = 'none'; }
    if (live) lmOp(g, live, F);
  }
  if (m.density < 1) { g.globalCompositeOperation = 'destination-over'; g.globalAlpha = 1 - m.density; g.fillStyle = '#fff'; lmHuge(g); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  return mc;
}
let lmInside = null;      // the layer whose masked paint is under way (paintLayer comes back here once)
// paintLayer's hook: the layer painted on a canvas of its own, cut by its mask, then put down with c's blend
function lmPaint(c, l, forExport) {
  if (!c.canvas.width || !c.canvas.height) return false;      // (the window is not laid out yet)
  const g = scratchFor(c, 1), was = lmInside;
  let moving = false;
  lmInside = l;
  try { moving = paintLayer(g, l, forExport); } finally { lmInside = was; }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'none'; g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in';
  g.drawImage(maskCanvas(c, l, forExport), 0, 0); g.restore();
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(g.canvas, 0, 0); c.restore();
  return moving;
}

/* ---------------- the mask goes with its layer ---------------- */
const lmMapPts = (p, at) => { const out = new Array(p.length); for (let i = 0; i + 1 < p.length; i += 2) { const q = at(p[i], p[i + 1]); out[i] = Math.round(q[0] * 1e4) / 1e4; out[i + 1] = Math.round(q[1] * 1e4) / 1e4; } return out; };
// the ops with their points through `at` and their widths times k (new objects: the old ones may be on an undo)
const lmMapOps = (ops, at, k = 1) => ops.map(op => ({ ...op, ...(op.p ? { p: lmMapPts(op.p, at) } : {}), ...(op.in ? { in: { id: op.in.id, p: lmMapPts(op.in.p, at) } } : {}), ...(op.w ? { w: op.w * k } : {}) }));
function lmMap(o, at, k = 1) { if (o && o.userMask && o.userMask.ops.length) o.userMask = { ...o.userMask, ops: lmMapOps(o.userMask.ops, at, k), ...(k !== 1 ? { feather: o.userMask.feather * k } : {}) }; }
const lmShift = (o, dx, dy) => { if (dx || dy) lmMap(o, (x, y) => [x + dx, y + dy]); };
// a layer replaced by another kind of layer in its place (text made a picture): the mask in the new one's frame
function lmCarry(from, to) {
  if (!from.userMask) return;
  const A = lmFrame(from), B = lmFrame(to);
  to.userMask = { ...from.userMask, ops: lmMapOps(from.userMask.ops, (u, v) => { const q = A.to(u, v); return B.from(q[0], q[1]); }, A.k / B.k) };
}
{
  // a drawing layer's ink is moved by shiftGlyph, from a base taken when the drag began: the mask from what it was then
  const shift0 = shiftGlyph, baseOps = new WeakMap();
  shiftGlyph = function (g, dc, dr, base) {
    const r = shift0.apply(this, arguments);
    if (g && g.kind === 'ink' && g.userMask && g.userMask.ops.length) {
      let m = base && baseOps.get(base);
      if (base && !m) baseOps.set(base, (m = g.userMask));
      g.userMask = { ...(m || g.userMask) };
      lmShift(g, dc, dr);
    }
    return r;
  };
}

/* ---------------- commands: add, remove, disable, invert, apply ---------------- */
// what Layers' mask button and the Layer menu are about: the selected group, else the current layer
const lmTarget = () => (typeof currentGroup === 'function' && currentGroup()) || currentLayer();
function lmChanged() { draw(); layersSoon(); scheduleSave(); lmBar(); }
function lmAdd(o = lmTarget(), base = 'reveal') {
  if (!o) return;
  if (o.locked) return toast(`“${o.name}” is locked: unlock it in Layers to mask it`);
  if (!o.userMask) { checkpoint(); o.userMask = lmNew(base); lmChanged(); }
  lmStart(o);
}
function lmDelete(o = lmTarget()) {
  if (!o || !o.userMask) return;
  checkpoint(); delete o.userMask;
  if (LM && LM.id === o.id) lmEnd();
  lmChanged();
  toast(`Mask deleted from “${o.name}” (Ctrl Z brings it back)`);
}
function lmToggle(o = lmTarget()) { if (!o || !o.userMask) return; checkpoint(); o.userMask = { ...o.userMask, on: o.userMask.on === false }; lmChanged(); }
function lmPush(o, op) {
  const m = o.userMask, whole = op.k === 'f' || op.k === 'g';
  checkpoint();
  o.userMask = { ...m, ops: [...(whole ? [] : m.ops), op].slice(-LM_MAX_OPS) };      // (a fill or a gradient covers what was before)
  lmChanged();
}
const lmInvert = (o = lmTarget()) => { if (o && o.userMask) lmPush(o, { k: 'i' }); };
// the mask worn away into the layer itself: it becomes a picture, cut where the mask hid it
async function lmApply(o = lmTarget()) {
  if (!o || !o.userMask || lmIsGroup(o) || o.adjust) return;
  await rasterizeLayer(o.id, 'Mask applied: “' + o.name + '” is a picture now');
}
function lmMenu(o, x, y) {
  const m = o.userMask;
  openPop([
    { label: LM && LM.id === o.id ? 'Stop painting the mask' : 'Paint the mask', kbd: LM && LM.id === o.id ? 'Esc' : undefined, run: () => (LM && LM.id === o.id ? lmEnd() : lmStart(o)) },
    { label: m.on === false ? 'Enable layer mask' : 'Disable layer mask', run: () => lmToggle(o) },
    { label: 'Invert mask', kbd: 'Ctrl I', run: () => lmInvert(o) },
    { label: 'Show everything', run: () => lmPush(o, { k: 'f', v: 1 }) },
    { label: 'Hide everything', run: () => lmPush(o, { k: 'f', v: 0 }) },
    'sep',
    !lmIsGroup(o) && !o.adjust && { label: 'Apply layer mask (makes it a picture)', run: () => lmApply(o) },
    { label: 'Delete layer mask', danger: true, run: () => lmDelete(o) },
  ].filter(Boolean), x, y);
}

/* ---------------- the thumbnail in the Layers window ---------------- */
const LM_ICON = '<rect x="1.5" y="3" width="13" height="10" rx="1"/><circle cx="8" cy="8" r="3"/>';
function lmThumb(o) {
  const c = document.createElement('canvas'), W = 24, H = 24, d = window.devicePixelRatio || 1;
  c.width = W * d; c.height = H * d;
  c.className = 'ly-thumb ly-mask' + (o.userMask.on === false ? ' off' : '') + (LM && LM.id === o.id ? ' on' : '');
  c.title = 'Layer mask: click to paint it. Shift: off / on. Alt: see it in red. Right-click: more';
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  const b = lmIsGroup(o) ? groupBounds(o.id) : o.adjust ? designBox() : layerBounds(o);
  if (b) {
    const w = Math.max(b[2] - b[0], 0.01), h = Math.max(b[3] - b[1], 0.01), k = Math.min(c.width / w, c.height / h);
    g.setTransform(k, 0, 0, k, (c.width - w * k) / 2 - b[0] * k, (c.height - h * k) / 2 - b[1] * k);
    const m = maskCanvas(g, { ...o, userMask: { ...o.userMask, feather: 0 } }, true);
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(m, 0, 0);
  } else if (o.userMask.base !== 'hide') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  c.addEventListener('click', ev => {
    ev.stopPropagation();
    const now = lmOwner(o.id);
    if (!now || !now.userMask) return;
    if (ev.shiftKey) return lmToggle(now);
    if (ev.altKey) { if (!LM || LM.id !== now.id) lmStart(now); LM.red = !LM.red; lmBar(); return draw(); }
    if (LM && LM.id === now.id) lmEnd(); else lmStart(now);
  });
  c.addEventListener('dblclick', ev => ev.stopPropagation());
  c.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); const now = lmOwner(o.id); if (now && now.userMask) lmMenu(now, ev.clientX, ev.clientY); });
  return c;
}

/* ---------------- painting a mask on the canvas ---------------- */
// LM: { id, tool, v (0 hide, 1 reveal), only, w (px at 100 %), h, o, red, live: the op in hand, from: where it started }
let LM = null;
const LM_PREF = { tool: 'brush', v: 0, w: 60, h: 0.5, o: 1 };
const LM_TOOLS = [['brush', 'Brush (B)', '<path d="M13.5 2.5l-6.8 6.8M6 9.3a2.4 2.4 0 00-2.6 2.6c0 .8-.7 1.2-1.4 1.2 1 1 5.6 1.4 5.8-2A1.8 1.8 0 006 9.3z"/>'],
  ['grad', 'Gradient (G): drag from what shows to what is hidden; Shift: straight; Alt: round', '<rect x="1.5" y="3.5" width="13" height="9" rx="1"/><path d="M5 3.5v9M8 3.5v9M11.5 3.5v9" stroke-dasharray="1 1.4"/>'],
  ['rect', 'Rectangle (M)', '<rect x="2" y="3.5" width="12" height="9" stroke-dasharray="2 1.6"/>'],
  ['oval', 'Ellipse (O)', '<ellipse cx="8" cy="8" rx="6.2" ry="4.6" stroke-dasharray="2 1.6"/>'],
  ['lasso', 'Lasso (L)', '<path d="M8 2.5c3.6 0 6 1.7 6 4s-2.4 4-6 4-6-1.7-6-4 2.4-4 6-4zM4.5 9.8c-.9 1 .6 1.7 0 3.7"/>']];
const lmSvg = p => `<svg viewBox="0 0 16 16">${p}</svg>`;
function lmStart(o) {
  if (!o || !o.userMask) return;
  if (LM && LM.id === o.id) return;
  if (typeof RT !== 'undefined' && RT && typeof rtEnd === 'function') rtEnd();
  if (o.userMask.on === false) { checkpoint(); o.userMask = { ...o.userMask, on: true }; }
  LM = { ...LM_PREF, id: o.id, only: false, red: false, live: null };
  cv.style.cursor = 'none';
  layersSoon(); lmBar(); draw();
}
function lmEnd() {
  if (!LM) return;
  Object.assign(LM_PREF, { tool: LM.tool, v: LM.v, w: LM.w, h: LM.h, o: LM.o });
  LM = null;
  if (lmBarEl) lmBarEl.hidden = true;
  setTool(tool);      // (its cursor back)
  layersSoon(); draw();
}
// it ends by itself when another layer is selected or the mask is gone (undo, delete)
function lmCheck() {
  if (!LM) return null;
  const o = designing() && lmOwner(LM.id), sel = o && (lmIsGroup(o) ? currentGroup() : currentLayer());
  if (!o || !o.userMask || !sel || sel.id !== o.id || textEd || (typeof F3D !== 'undefined' && F3D)) { setTimeout(lmEnd, 0); return null; }
  return o;
}
// a step's bar at the top of the part of the canvas in view: under the options bar and rulers, between the windows
function barPlace(el) {
  const r = cv.getBoundingClientRect(), s = insets();
  if (toolsAt === 'left') s.l = Math.max(s.l, 52 + (ui.rulers ? RULER : 0));      // (clear of the tools)
  el.style.maxWidth = Math.round(Math.max(260, r.width - s.l - s.r - 16)) + 'px';
  el.style.left = Math.round(r.left + (s.l + r.width - s.r) / 2) + 'px';
  el.style.top = Math.round(r.top + Math.max(s.t, TOP_H) + 8 + (ui.rulers ? RULER : 0)) + 'px';
}
let lmBarEl = null;
function lmBar() {
  const o = LM && lmOwner(LM.id);
  if (!LM || !o || !o.userMask) { if (lmBarEl && !lmBarEl.hidden) { lmBarEl.hidden = true; holoPlace(); } return; }
  if (!lmBarEl) { lmBarEl = mk('div', { id: 'lmBar', className: 'vis-bar' }); lmBarEl.addEventListener('pointerdown', e => e.stopPropagation()); document.body.append(lmBarEl); }
  lmBarEl.hidden = false;
  const r = cv.getBoundingClientRect();
  barPlace(lmBarEl);
  const btn = (svg, title, on, run) => { const b = mk('button', { className: 'ly-btn' + (on ? ' on' : ''), type: 'button', title, innerHTML: lmSvg(svg) }); b.setAttribute('aria-label', title); barWord(b, title); b.onclick = () => { run(); lmBar(); draw(); }; return b; };
  const chip = (word, title, on, run) => { const b = mk('button', { className: 'ly-btn rt-chip' + (on ? ' on' : ''), type: 'button', title, textContent: word }); b.onclick = () => { run(); lmBar(); draw(); }; return b; };
  const sl = (name, title, min, max, get, set, fmt) => {
    const out = mk('span', { textContent: fmt(get()) }), inp = mk('input', { type: 'range', min, max, value: get(), title });
    inp.setAttribute('aria-label', title);
    inp.oninput = () => { set(+inp.value); out.textContent = fmt(+inp.value); draw(); };
    return mk('label', { className: 'rt-sl', title }, mk('span', { textContent: name }), inp, out);
  };
  const sep = () => mk('span', { className: 'vis-sep' }), area = ['rect', 'oval', 'lasso'].includes(LM.tool), m = o.userMask;
  // a slider of the mask's own (density, feather): one undo step per drag
  const own = (name, title, key, max, to, back, fmt) => { const s = sl(name, title, 0, max, () => Math.round(to(m[key])), v => { const n = lmOwner(LM.id); if (!n) return; propStart(); n.userMask = { ...n.userMask, [key]: back(v) }; }, fmt); s.querySelector('input').onchange = propEnd; return s; };
  lmBarEl.replaceChildren(mk('span', { className: 'vis-msg', textContent: 'Mask' }),
    ...LM_TOOLS.map(([k, t, svg]) => btn(svg, t, LM.tool === k, () => { LM.tool = k; if (!['rect', 'oval', 'lasso'].includes(k)) LM.only = false; })),
    sep(),
    ...(LM.tool === 'grad' ? [] : [chip('Hide', 'Paint hides (X swaps)', !LM.only && !LM.v, () => { LM.v = 0; LM.only = false; }), chip('Reveal', 'Paint reveals (X swaps)', !LM.only && !!LM.v, () => { LM.v = 1; LM.only = false; }),
      area && chip('Keep only', 'Keep what is inside the area, hide the rest', LM.only, () => { LM.only = true; })].filter(Boolean)),
    ...(LM.tool === 'brush' ? [sl('Size', 'Brush size (Alt + scroll, or [ and ])', 1, 600, () => LM.w, v => { LM.w = v; }, v => v + ' px'), sl('Hard', 'Hardness (Shift [ and ])', 0, 100, () => Math.round(LM.h * 100), v => { LM.h = v / 100; }, v => v + '%')] : []),
    ...(LM.tool === 'grad' || LM.only ? [] : [sl('Opacity', 'Opacity (keys 1 to 0)', 1, 100, () => Math.round(LM.o * 100), v => { LM.o = v / 100; }, v => v + '%')]),
    sep(),
    own('Feather', 'Soften the mask’s edges', 'feather', 250, v => v, v => v, v => v + ' px'),
    own('Density', 'How much the mask hides', 'density', 100, v => v * 100, v => v / 100, v => v + '%'),
    btn('<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 010 11z" fill="currentColor"/>', 'Invert (Ctrl I)', false, () => lmInvert(lmOwner(LM.id))),
    btn('<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2" fill="currentColor"/>', 'Show what is hidden in red (\\)', LM.red, () => { LM.red = !LM.red; }),
    btn('<path d="M3 8.5l3.2 3.2L13 5"/>', 'Done (Esc)', false, () => lmEnd()));
  holoPlace();                           // (the Text window stands clear of it)
}
// a point of the pointer in the owner's frame
const lmAt = (o, e) => { const p = gpos(e), F = lmFrame(o); return { p, q: F.from(p.x, p.y), F }; };
function lmShape(a, b, e) {      // rectangle or ellipse between two canvas points; Shift: equal sides, Alt: from the middle
  let dx = b[0] - a[0], dy = b[1] - a[1];
  if (e.shiftKey) { const s = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * s; dy = Math.sign(dy || 1) * s; }
  const x0 = e.altKey ? a[0] - dx : a[0], y0 = e.altKey ? a[1] - dy : a[1], x1 = a[0] + dx, y1 = a[1] + dy, out = [];
  if (LM.tool === 'rect') for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) out.push([x, y]);
  else for (let i = 0; i < 96; i++) { const t = i / 96 * Math.PI * 2; out.push([(x0 + x1) / 2 + Math.cos(t) * (x1 - x0) / 2, (y0 + y1) / 2 + Math.sin(t) * (y1 - y0) / 2]); }
  return out;
}
const lmRound = v => Math.round(v * 1e5) / 1e5;
addEventListener('pointerdown', e => {
  if (!LM || e.target !== cv || e.button !== 0 || spaceDown || zoomKey || tool === 'hand') return;
  const o = lmCheck();
  if (!o) return;
  e.stopImmediatePropagation(); e.preventDefault();
  if (o.locked || o.visible === false) return toast(`“${o.name}” is ${o.locked ? 'locked' : 'hidden'}`);
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* (a synthetic pointer, in the UI tests) */ }
  closePop();
  const { p, q, F } = lmAt(o, e);
  LM.from = [p.x, p.y];
  if (LM.tool === 'brush') LM.live = { k: 'b', v: LM.v, o: LM.o, w: LM.w / Z100 / F.k, h: LM.h, p: [lmRound(q[0]), lmRound(q[1])] };
  else if (LM.tool === 'grad') LM.live = { k: 'g', hold: true, p: [q[0], q[1], q[0], q[1]], v0: 1, v1: 0 };
  else LM.live = { k: 'a', hold: true, v: LM.v, o: LM.o, p: [q[0], q[1]], ...(LM.only ? { only: true } : {}) };
  draw();
}, true);
addEventListener('pointermove', e => {
  if (!LM) return;
  if (e.target === cv) LM.hover = gpos(e);
  if (!LM.live) {
    if (e.target !== cv || drag || spaceDown || tool === 'hand') return;
    e.stopImmediatePropagation();
    cv.style.cursor = LM.tool === 'brush' ? 'none' : cur({ rect: 'mrect', oval: 'moval', lasso: 'lasso', grad: 'grad' }[LM.tool] || 'dot');
    return drawSoon();
  }
  e.stopImmediatePropagation();
  const o = lmOwner(LM.id), L = LM.live;
  if (!o) return;
  const evs = L.k === 'b' && e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs.length ? evs : [e]) {
    const { p, q, F } = lmAt(o, ev);
    if (L.k === 'b') {
      const n = L.p.length, last = F.to(L.p[n - 2], L.p[n - 1]);
      if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z < 1.5) continue;
      if (e.shiftKey) L.p.length = 2;      // (Shift: one straight line)
      L.p.push(lmRound(q[0]), lmRound(q[1]));
    } else if (L.k === 'g') {
      let x = p.x, y = p.y;
      if (e.shiftKey) { const a = Math.round(Math.atan2(y - LM.from[1], x - LM.from[0]) / (Math.PI / 4)) * Math.PI / 4, d = Math.hypot(x - LM.from[0], y - LM.from[1]); x = LM.from[0] + Math.cos(a) * d; y = LM.from[1] + Math.sin(a) * d; }
      const t = F.from(x, y); L.p[2] = t[0]; L.p[3] = t[1];
      if (e.altKey) L.radial = true; else delete L.radial;
    } else if (LM.tool === 'lasso') { const n = L.p.length, last = F.to(L.p[n - 2], L.p[n - 1]); if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z >= 2) L.p.push(lmRound(q[0]), lmRound(q[1])); }
    else L.p = lmShape(LM.from, [p.x, p.y], e).flatMap(s => F.from(s[0], s[1]).map(lmRound));
  }
  drawSoon();
}, true);
function lmUp(e) {
  if (!LM || !LM.live) return;
  e.stopImmediatePropagation();
  const o = lmOwner(LM.id), L = LM.live;
  LM.live = null;
  if (!o || !o.userMask || e.type === 'pointercancel') return draw();
  delete L.hold;
  if (L.k === 'g' && Math.hypot(L.p[2] - L.p[0], L.p[3] - L.p[1]) * lmFrame(o).k * view.z < 4) return draw();
  if (L.k === 'a' && L.p.length < 6) return draw();
  lmPush(o, L);
}
addEventListener('pointerup', lmUp, true);
addEventListener('pointercancel', lmUp, true);
addEventListener('keydown', e => {
  if (!LM || document.querySelector('dialog[open]')) return;
  const t = e.target;
  if (t && (t.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range'))) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  const o = lmCheck();
  if (!o) return;
  if (mod && k === 'i' && !e.shiftKey && !e.altKey) { take(); return lmInvert(o); }
  if (mod || (e.altKey && k !== 'alt')) return;
  const to = { b: 'brush', g: 'grad', m: 'rect', o: 'oval', l: 'lasso' }[k];
  if (k === 'escape' || k === 'enter') { take(); if (!pop.hidden) closePop(); if (LM.live) { LM.live = null; return draw(); } return lmEnd(); }
  if (to) { take(); LM.tool = to; if (to === 'brush' || to === 'grad') LM.only = false; }
  else if (k === 'x') { take(); LM.v = LM.v ? 0 : 1; LM.only = false; }
  else if (k === 'd') { take(); LM.v = 0; LM.only = false; }
  else if (k === 'e') { take(); LM.tool = 'brush'; LM.v = 1; LM.only = false; }      // (the Eraser on a mask: back to showing)
  else if (k === '[' || k === ']') { take(); const d = k === ']' ? 1 : -1; LM.w = Math.round(clamp(LM.w + d * Math.max(1, Math.round(LM.w * 0.12)), 1, 600)); }
  else if (k === '{' || k === '}') { take(); LM.h = clamp(Math.round((LM.h + (k === '}' ? 0.1 : -0.1)) * 10) / 10, 0, 1); }
  else if (/^[0-9]$/.test(k)) { take(); LM.o = k === '0' ? 1 : +k / 10; }
  else if (k === '\\') { take(); LM.red = !LM.red; }
  else if (k === 'delete' || k === 'backspace') { take(); return lmDelete(o); }
  else return;
  lmBar(); draw();
}, true);
// over the canvas: what is hidden in red, the area or gradient in hand, the brush's ring
function lmOverlay() {
  if (!LM) return;
  const o = lmCheck();
  if (!o) return;
  ctx.save();
  if (LM.red) {
    const s = scratchFor(ctx, 4);
    s.save(); s.setTransform(dpr, 0, 0, dpr, 0, 0); s.translate(view.x, view.y); s.scale(view.z, view.z);
    const was = o.userMask; if (was.density < 1) o.userMask = { ...was, density: 1 };
    const m = maskCanvas(s, o, false); o.userMask = was;
    s.setTransform(1, 0, 0, 1, 0, 0); s.fillStyle = 'rgba(255, 0, 0, 0.5)'; s.fillRect(0, 0, s.canvas.width, s.canvas.height); s.globalCompositeOperation = 'destination-out'; s.drawImage(m, 0, 0); s.restore();
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (o.kind && !o.adjust) { const b = layerBounds(o); if (b) { ctx.beginPath(); ctx.rect((view.x + b[0] * view.z) * dpr, (view.y + b[1] * view.z) * dpr, (b[2] - b[0]) * view.z * dpr, (b[3] - b[1]) * view.z * dpr); ctx.clip(); } }
    ctx.drawImage(s.canvas, 0, 0); ctx.restore();
  }
  const L = LM.live, S = q => [view.x + q[0] * view.z, view.y + q[1] * view.z];
  const twice = path => { ctx.beginPath(); path(); ctx.setLineDash([]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.stroke(); ctx.setLineDash([4, 4]); ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.setLineDash([]); };
  if (L && L.k === 'a') { const F = lmFrame(o); twice(() => { for (let i = 0; i + 1 < L.p.length; i += 2) { const q = S(F.to(L.p[i], L.p[i + 1])); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); } ctx.closePath(); }); }
  else if (L && L.k === 'g') { const F = lmFrame(o), a = S(F.to(L.p[0], L.p[1])), b = S(F.to(L.p[2], L.p[3])); twice(() => { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); if (L.radial) { const r = Math.hypot(b[0] - a[0], b[1] - a[1]); ctx.moveTo(a[0] + r, a[1]); ctx.arc(a[0], a[1], r, 0, Math.PI * 2); } }); }
  if (LM.tool === 'brush' && LM.hover) {
    const q = S([LM.hover.x, LM.hover.y]), r = Math.max(1, LM.w / Z100 * view.z / 2);
    ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.stroke(); ctx.lineWidth = 1; ctx.strokeStyle = LM.v ? '#fff' : '#ff5a4d'; ctx.stroke();
  }
  ctx.restore();
}
