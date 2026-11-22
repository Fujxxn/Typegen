/* Typegen app: Growth on ink and text layers (design mode). The layer's own shape is read as a mask, growth.js grows
   parts from its skeleton (vector paths in layer units), and those parts join the layer's shape wherever it is used:
   painting, outline, shadow, bounds and the material mask (with the parts' height profiles, so creases shade).
   Worked out a moment after the last change and never mid-drag, like materials; kept per layer until its ink, its text
   or its growth settings change. The skeleton is read from a small mask (GROW_PX on the long side): parts are vectors,
   so they stay sharp at any zoom, and zooming never regrows them.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- growth: parts on a layer ---------------- */
const GROW_PX = 600;            // long side of the mask the skeleton is read from (px)
const GROW_PX_QUICK = 300;      // while a Growth slider is held
const growCache = new WeakMap(), growQueue = new Set();
let growTimer = 0, growQuick = false;
const growOn = l => !!l && (l.kind === 'ink' || l.kind === 'text') && !!l.growth && !l.growth.off;
// what the parts depend on besides the settings: the ink's shape (by content: the path object is rebuilt on every
// refresh, and that must not regrow anything), or the text and where it sits
const inkSig = new WeakMap();
function inkShapeKey(l) {
  const e = layerPath(l);
  let s = inkSig.get(e);
  if (s === undefined) {
    let h = 2166136261, n = 0;
    for (const c of e.cs) for (const seg of c) for (let i = 1; i < seg.length; i++) { h = Math.imul(h ^ Math.round(seg[i] * 1000), 16777619); n++; }
    inkSig.set(e, s = (h >>> 0).toString(36) + '.' + n);
  }
  return s;
}
const growBaseKey = l => (l.kind === 'ink' ? 'i' + inkShapeKey(l) : 't' + textLayout(l).key + '|' + l.x + ',' + l.y);
const growKeyOf = l => growBaseKey(l) + '#' + JSON.stringify(l.growth);
// the parts to show for l, or null. Queues a render when they are stale; while only the settings changed, the last parts
// stay up until the new ones are ready (a moved or edited layer shows plain instead of parts in the wrong place)
function growResult(l) {
  if (!growOn(l)) return null;
  const key = growKeyOf(l), e = growCache.get(l);
  // (the wait starts when the layer joins the queue: asking again, as every redraw does, must not push it back forever)
  if ((!e || e.key !== key || (e.quick && !growQuick)) && !growQueue.has(l)) { growQueue.add(l); clearTimeout(growTimer); growTimer = setTimeout(runGrow, growQuick ? 30 : 80); }
  if (e && e.key === key) return e;
  return e && e.base === growBaseKey(l) ? e : null;
}
function runGrow() {
  if (drag) { growTimer = setTimeout(runGrow, 200); return; }
  for (const l of growQueue) if (growOn(l)) growCache.set(l, renderGrow(l, growQuick));
  growQueue.clear();
  draw();
}
// a slider in the Growth settings is held: a quicker, coarser pass until it is let go
function growHold(on) { growQuick = on; if (!on) draw(); }

// [x0, y0, x1, y1] of a layer's own shape in its own (untransformed) units, or null
function ownBounds(l) {
  if (l.kind === 'text') { const b = boxOf(l), pad = textLayout(l).pad || 0; return [b.x - pad, b.y - pad, b.x + b.w + pad, b.y + b.h + pad]; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of layerPath(l).cs) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); y0 = Math.min(y0, s[i + 1]); y1 = Math.max(y1, s[i + 1]); }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}
// The layer's shape as an alpha mask over box b (units) with margin pad, ppu px per unit, in its own units (a text
// layer's turn, slant and warp are not applied: growth happens before them). withParts: grown parts in, holes out.
function layerMask(l, b, pad, ppu, withParts) {
  const wu = b[2] - b[0] + 2 * pad, hu = b[3] - b[1] + 2 * pad;
  const w = Math.max(1, Math.ceil(wu * ppu)), h = Math.max(1, Math.ceil(hu * ppu));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(ppu, 0, 0, ppu, -(b[0] - pad) * ppu, -(b[1] - pad) * ppu);
  g.fillStyle = '#000';
  const gr = withParts ? growResult(l) : null;
  growFill(g, gr, () => {
    if (l.kind === 'ink') g.fill(layerPath(l).p, 'nonzero'); else textPaint(g, l, (t, x, y) => g.fillText(t, x, y));
    if (gr && gr.add) g.fill(gr.add, 'nonzero');
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
  const src = g.getImageData(0, 0, w, h).data, alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3];
  return { canvas: c, g, alpha, w, h, x0: b[0] - pad, y0: b[1] - pad, ppu };
}
function renderGrow(l, quick) {
  const key = growKeyOf(l), base = growBaseKey(l), b = ownBounds(l), none = { key, base, quick, paths: [], add: null, cut: null, reach: 0, box: null };
  if (!b) return none;
  const pad = 0.3, ppu = Math.min(60, (quick ? GROW_PX_QUICK : GROW_PX) / Math.max(b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad));
  const m = layerMask(l, b, pad, ppu, false);
  const r = TGGrowth.grow(m.alpha, m.w, m.h, { x0: m.x0, y0: m.y0, ppu: m.ppu }, l.growth);
  if (!r.paths.length) return none;
  const add = new Path2D(), cut = new Path2D();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of r.paths) {
    (p.cut ? cut : add).addPath(new Path2D(toD([pathContour(p.nodes)])));
    if (!p.cut) for (const n of p.nodes) for (const [x, y] of [[n.x, n.y], [n.ix, n.iy], [n.ox, n.oy]]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  return { key, base, quick, paths: r.paths, add, cut: r.paths.some(p => p.cut) ? cut : null, reach: r.reach, box: x0 <= x1 ? [x0, y0, x1, y1] : null };
}
// paint with the grown holes cut out (a clip, so nothing already on c is touched)
function growFill(c, gr, paint) {
  if (!gr || !gr.cut) { paint(); return; }
  c.save();
  const all = new Path2D();
  all.rect(-1e5, -1e5, 2e5, 2e5); all.addPath(gr.cut);
  c.clip(all, 'evenodd');
  paint();
  c.restore();
}
// the grown parts as height profiles in px of a raster whose top-left is (x0, y0) units at ppu (for TGMaterial.shade)
function growOpsPx(paths, x0, y0, ppu) {
  const X = x => (x - x0) * ppu, Y = y => (y - y0) * ppu;
  return paths.filter(p => p.grow && !p.cut).map(p => {
    const pr = p.grow.profile, o = { ...pr, h: pr.h * ppu, w: pr.w * ppu };
    if (pr.along) o.along = [X(pr.along[0]), Y(pr.along[1]), X(pr.along[2]), Y(pr.along[3])];
    if (pr.line) o.line = pr.line.map((v, i) => (i % 2 ? Y(v) : X(v)));
    return { kind: p.grow.kind, profile: o };
  });
}
// a layer's bounds grown by its parts (units, untransformed)
function growBox(l, b) {
  const gr = growResult(l);
  if (!gr || !gr.box) return b;
  if (!b) return gr.box.slice();
  return [Math.min(b[0], gr.box[0]), Math.min(b[1], gr.box[1]), Math.max(b[2], gr.box[2]), Math.max(b[3], gr.box[3])];
}
