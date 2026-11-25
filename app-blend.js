/* Typegen app: blend modes past a canvas's own (blend.js, blend-gpu.js) where layers are drawn: a layer, a clip group, a group,
   a clipped layer, an adjustment layer and the Paint bucket. What is to be laid on is painted by itself on a scratch canvas,
   its colours are blended with what is under it (blendTop), and the result goes on the plain way, so board cuts, clipping
   (source-atop) and opacity work as they do for any layer.
   Fill in the eight modes where Photoshop's fades the colour instead of the layer: a layer whose Fill was set since these
   modes came, or by Photoshop (l.fillPs, saved), and that has no styles; older ones keep their look.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Checks: node --test _test/blend.test.js, node _test/regress/ui.js blend */
'use strict';

defineLook('fillPs', { raster: 'live', plain: true, clean: v => (v === true ? true : undefined) });

// what a layer, a group or null needs that a canvas mode cannot do: { mode, fill } or null
function blendOwn(o) {
  const mode = o && o.blend;
  if (!mode) return null;
  const fill = o.fillPs && o.kind && TGBlend.hasFill(mode) && o.fill < 1 && blendFillAlone(o) ? o.fill : 1;
  return TGBlend.isOwn(mode) || fill < 1 ? { mode, fill } : null;
}
// (with styles on top, Fill fades the content under them: the plain way)
const blendFillAlone = l => !l.fx || ![...(l.fx.element || []), ...(l.fx.layer || []), ...(l.fx.stack || [])].some(s => s.on !== false);
// paint(S) draws it on S, a scratch canvas with c's transform; then it goes onto c (its clip and globalAlpha count).
// op: how it goes on (source-atop for a clipped layer). back: what is under it, when not c itself
function blendPaint(c, own, paint, { l = null, forExport = false, op = 'source-over', back = null, slot = 5 } = {}) {
  const S = scratchFor(c, slot);
  let moving = false;
  const was = fxFillFull;
  if (own.fill < 1 && l) fxFillFull = l;
  try { moving = paint(S); } finally { fxFillFull = was; }
  const b = blendBox(c, l), r = b && blendTop(S.canvas, back || c.canvas, own, b, c.getTransform(), forExport);
  if (!b) return moving;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0); c.filter = 'none'; c.shadowColor = 'transparent'; c.globalCompositeOperation = op;
  if (r) c.drawImage(r, b[0], b[1]);
  else { c.globalCompositeOperation = TGBlend.isOwn(own.mode) ? (op === 'source-over' ? 'source-over' : op) : own.mode; c.drawImage(S.canvas, 0, 0); }      // (a canvas that cannot be read back)
  c.restore();
  return moving;
}
// the part of c a layer can have painted on, in its pixels: [x, y, w, h], or null for none
function blendBox(c, l) {
  const W = c.canvas.width, H = c.canvas.height, all = W && H ? [0, 0, W, H] : null;
  // (only for a plain picture or shape: anything with styles, text or growth may reach past its box)
  if (!l || !all || !['media', 'shape'].includes(l.kind) || l.clip || l.fx || l.adj || l.shadow || l.outline || l.material || l.plane || l.behind || l.growth) return all;
  const q = quadBounds(l), t = c.getTransform(), xs = [], ys = [];
  for (const [x, y] of [[q[0], q[1]], [q[2], q[1]], [q[0], q[3]], [q[2], q[3]]]) { xs.push(t.a * x + t.c * y + t.e); ys.push(t.b * x + t.d * y + t.f); }
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 2), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 2), x1 = Math.min(W, Math.ceil(Math.max(...xs)) + 2), y1 = Math.min(H, Math.ceil(Math.max(...ys)) + 2);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}
let blendCv = null;
// src's pixels in the box b, blended with back's -> a canvas as big as b, or null (it could not be read)
function blendTop(src, back, own, b, t, forExport) {
  // picture px -> document px (Dissolve's grain holds to the document, not to the view)
  const i = t.inverse(), at = [i.a * Z100, i.b * Z100, i.c * Z100, i.d * Z100, (i.a * b[0] + i.c * b[1] + i.e) * Z100, (i.b * b[0] + i.d * b[1] + i.f) * Z100];
  const gpu = !forExport && TGBlendGpu.run(src, back, own.mode, own.fill, b, at);
  if (gpu) return gpu;
  try {
    const A = src.getContext('2d').getImageData(...b), B = own.mode === 'dissolve' ? null : back.getContext('2d').getImageData(...b);
    TGBlend.top(A.data, B && B.data, b[2], b[3], own.mode, own.fill, at);
    if (!blendCv) blendCv = document.createElement('canvas');
    blendCv.width = b[2]; blendCv.height = b[3];
    blendCv.getContext('2d').putImageData(A, 0, 0);
    return blendCv;
  } catch (e) { return null; }
}
