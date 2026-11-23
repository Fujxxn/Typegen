/* Typegen app: Layer Style (Photoshop's fx), the app side. Shares one scope with the other app files: classic scripts,
   loaded in order by index.html (see app.js). Spec: docs/superpowers/specs/2026-11-23-layer-style-design.md.
   - drawing: a layer with styles is painted plain onto a scratch canvas at screen resolution, its pixels go through the
     renderer (TGLayerFxGpu on the graphics card when it can, else TGLayerFx on the CPU; exports always the CPU), and the
     result goes back where the layer was. Element styles first, then layer styles; a clip group's base takes its layer
     styles over the whole group (drawDesignLayers). Results are kept until the layer, its styles or the zoom change.
   - a layer whose only styles are what the old shadow / outline could draw (one plain drop shadow, one flat outside
     stroke) keeps the old canvas path, pixel for pixel. */

/* ---------------- drawing ---------------- */
const FX_CACHE = new Map(), FX_CACHE_PX = 48e6;      // key -> { cv, x, y, px }: newest last; dropped oldest first past FX_CACHE_PX pixels
let fxCachePx = 0;
const fxScratch = document.createElement('canvas');
const fxLight = () => font.design.light || { angle: 120, altitude: 30 };
const fxLists = (l, scopes) => scopes.map(s => layerFx(l)[s].filter(x => x.on !== false));
// what the old canvas shadow / outline code draws by itself: no element styles, at most one plain drop shadow and one flat outside stroke
function fxFast(l) {
  const f = layerFx(l), on = f.layer.filter(s => s.on !== false);
  return !f.element.some(s => s.on !== false) && TGLayerFx.isPlain(on) && on.filter(s => s.type === 'dropShadow').length <= 1 && on.filter(s => s.type === 'stroke').length <= 1;
}
// does this layer need the Layer Style renderer for these scopes?
function fxWants(l, scopes = ['element', 'layer']) {
  if (!l.fx) return false;
  if (scopes.length === 2 && fxFast(l)) return false;
  return fxLists(l, scopes).some(a => a.length);
}
const fxZoom = k => Math.round(Math.log2(Math.max(k, 1e-3)) * 4);
// what the layer looks like before its styles: its settings (not its strokes, which count by their worked-out path)
const FX_SKIP = new Set(['strokes', 'paths', 'cells', 'fx']);
const fxContentKey = l => JSON.stringify(l, (k, v) => (FX_SKIP.has(k) || k[0] === '_' ? undefined : v)) + (l.kind === 'ink' ? '#' + tokenOf(layerPath(l)) : '');
function fxCacheKey(l, scope, k, t) {
  const m = t ? [t.a, t.b, t.c, t.d, t.e, t.f].map(v => Math.round(v * 100) / 100).join(',') : '';
  return [l.id, scope, fxRev, fxContentKey(l), fxZoom(k), m, JSON.stringify(scope === 'group' ? layerFx(l).layer : scope === 'element' ? layerFx(l).element : layerFx(l)), l.fill, JSON.stringify(fxLight())].join('|');
}
function fxCachePut(key, v) {
  FX_CACHE.set(key, v); fxCachePx += v.px;
  for (const [k2, e] of FX_CACHE) { if (fxCachePx <= FX_CACHE_PX || k2 === key) break; FX_CACHE.delete(k2); fxCachePx -= e.px; }
}
// one renderer pass over an RGBA crop: the graphics card first (screen only), else the CPU. -> canvas + its offset, or null
function fxRun(data, w, h, styles, k, fill, forExport) {
  const job = { data, w, h, k, styles, light: fxLight(), fill, patterns: fxPatterns(), maxPx: 24e6 };
  if (!forExport && typeof TGLayerFxGpu !== 'undefined') {
    const g = TGLayerFxGpu.render(job);
    if (g) return g;
  }
  const r = TGLayerFx.render(job);
  if (!r) return null;
  const cv = document.createElement('canvas'); cv.width = r.w; cv.height = r.h;
  cv.getContext('2d').putImageData(new ImageData(r.data, r.w, r.h), 0, 0);
  return { canvas: cv, ox: r.ox, oy: r.oy };
}
let fxPatternCache = null;
const fxPatterns = () => fxPatternCache || {};      // (pictures as patterns: filled by the window, Task 7)
// Paint `paintPlain` (onto a context with c's transform, padded) through the styles of `scopes`, onto c. opacity: the layer's
// opacity, applied to the whole result (Photoshop's: fill fades only the content). Returns whatever paintPlain returned (moving).
function fxPaint(c, l, forExport, scopes, paintPlain, opacity = 1, fill = l.fill == null ? 1 : l.fill, extraKey = '') {
  const t = c.getTransform(), k = Math.hypot(t.a, t.b) || 1;
  const lists = fxLists(l, scopes), reach = Math.max(0, ...lists.map(a => TGLayerFx.reach(a))), pad = Math.ceil(reach * k) + 2;
  const key = fxCacheKey(l, scopes.join('+'), k, t) + '|' + c.canvas.width + 'x' + c.canvas.height + extraKey;
  const live = (typeof drag !== 'undefined' && drag) || (typeof textEd !== 'undefined' && textEd && textEd.l === l);
  const hit = !live && FX_CACHE.get(key);
  const put = e => { if (e.cv) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha *= opacity; c.drawImage(e.cv, e.x, e.y); c.restore(); } };
  if (hit) { FX_CACHE.delete(key); FX_CACHE.set(key, hit); put(hit); return false; }
  const W = c.canvas.width + 2 * pad, H = c.canvas.height + 2 * pad;
  if (fxScratch.width !== W || fxScratch.height !== H) { fxScratch.width = W; fxScratch.height = H; }
  const g = fxScratch.getContext('2d', { willReadFrequently: true });
  Object.assign(g, { globalCompositeOperation: 'source-over', globalAlpha: 1, filter: 'none', shadowColor: 'transparent' });
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  g.setTransform(t.a, t.b, t.c, t.d, t.e + pad, t.f + pad);
  const moving = paintPlain(g, pad);
  const img = g.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) { const row = y * W * 4; for (let x = 0; x < W; x++) if (img[row + x * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  let entry = { cv: null, x: 0, y: 0, px: 1 };
  if (x1 >= 0) {
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, crop = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) crop.set(img.subarray(((y + y0) * W + x0) * 4, ((y + y0) * W + x0 + cw) * 4), y * cw * 4);
    let cur = { canvas: null, data: crop, w: cw, h: ch, ox: 0, oy: 0 }, ox = 0, oy = 0, fillLeft = fill;      // (fill fades the content once: in the first pass)
    lists.forEach(styles => {
      if (!styles.length) return;
      if (!cur.data) { const cc = cur.canvas.getContext('2d', { willReadFrequently: true }); cur = { ...cur, data: cc.getImageData(0, 0, cur.canvas.width, cur.canvas.height).data, w: cur.canvas.width, h: cur.canvas.height }; }
      const r = fxRun(cur.data, cur.w, cur.h, styles, k, fillLeft, forExport);
      if (!r) return;
      fillLeft = 1;
      ox += r.ox; oy += r.oy;
      cur = { canvas: r.canvas, data: null, ox: r.ox, oy: r.oy };
    });
    let cv = cur.canvas;
    if (!cv) { cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; cv.getContext('2d').putImageData(new ImageData(crop, cw, ch), 0, 0); }
    entry = { cv, x: x0 - pad - ox, y: y0 - pad - oy, px: cv.width * cv.height };
  }
  if (!live && !moving) fxCachePut(key, entry);
  put(entry);
  return moving;
}
