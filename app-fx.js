/* Typegen app: Layer Style (Photoshop's fx), the app side. Shares one scope with the other app files: classic scripts,
   loaded in order by index.html (see app.js). Spec: docs/superpowers/specs/2026-11-23-layer-style-design.md.
   - drawing: a layer with styles is painted plain onto a scratch canvas at screen resolution, its pixels go through the
     renderer (TGLayerFxGpu on the graphics card when it can, else TGLayerFx on the CPU; exports always the CPU), and the
     result goes back where the layer was. Element styles first, then layer styles; a clip group's base takes its layer
     styles over the whole group (drawDesignLayers). Results are kept until the layer, its styles or the zoom change.
   - a layer whose only styles are what the old shadow / outline could draw (one plain drop shadow, one flat outside
     stroke) keeps the old canvas path, pixel for pixel. */

/* ---------------- drawing ---------------- */
// Results are kept by what they show, not where: the layer's settings and the things that arrive late (its material, the
// own / installed font, its picture's frame, its grown parts), its styles, the light, the zoom and turn, and its box relative
// to the canvas origin, so panning reuses them. Each is worked out on a scratch no bigger than the layer plus its styles'
// reach (and the view grown by that reach); past a pixel budget the styles are worked out at a lower scale and drawn
// larger (glows and shadows are soft anyway), so they are never dropped for size.
const FX_CACHE = new Map(), FX_CACHE_PX = 24e6;      // key -> { cv, x, y, w, h, px }: newest last; dropped oldest first past FX_CACHE_PX pixels
const FX_BUDGET = { screen: 2.5e6, export: 12e6 };   // most scratch pixels one pass works on (the GPU's float textures and the CPU's planes scale with it)
const fxBudgetSet = v => { if (v) Object.assign(FX_BUDGET, v); return { ...FX_BUDGET }; };
const fxStats = { hits: 0, misses: 0 };
/* ----- live values: while a setting is dragged, styles are worked out smaller, then at full size on release ----- */
// A value field (slider, scrubbed name, colour, number) sends an input event per pointer move. Each one only asks for a
// paint at the next frame (drawDefer, app.js), and a layer whose styles must be worked out again uses at most
// fxLive.budget scratch pixels, fitted after each paint so one takes about FX_LIVE_MS. Results already kept are still
// used at full size. A release (change, pointer up, a key let go) or a pause draws everything at full size again.
const fxLive = { on: false, budget: 0.3e6, timer: 0 }, FX_LIVE_MS = 20;
const fxLiveField = t => !!(t && t.matches && t.matches('input[type=range], input[type=color], input[type=number]'));
function fxLiveFit(ms) { fxLive.budget = clamp(fxLive.budget * clamp(FX_LIVE_MS / Math.max(ms, 1), 0.5, 1.6), 0.03e6, FX_BUDGET.screen); }
function fxLiveEnd() { clearTimeout(fxLive.timer); fxLiveS.clear(); if (!fxLive.on) return; fxLive.on = false; drawSoon(); }
// The scale a layer is worked out at while a value is dragged holds still from one paint to the next: the budget is fitted
// after every paint, and a scale that followed it changed the work box by a few px each time, so nothing kept for the box
// (the layer's plain picture, a Volume's traced outline and mesh) was ever used again and a turn or a light traced the
// shape anew on every step. It moves only when the budget has gone well past it either way.
const fxLiveS = new Map();      // layer + scopes -> the scale in use
function fxLiveScale(id, raw) {
  const q = fxLiveS.get(id);
  if (q && raw / q > 0.7 && raw / q < 1.45) return q;
  fxLiveS.set(id, raw);
  return raw;
}
const fxLiveSettle = ms => { if (!fxLive.on) return; clearTimeout(fxLive.timer); fxLive.timer = setTimeout(fxLiveEnd, ms); };
document.addEventListener('input', e => {
  if (!fxLiveField(e.target)) return;
  fxLive.on = true; drawDefer = true;
  setTimeout(() => { drawDefer = false; });      // (in case a handler stops the event before it reaches the document)
  fxLiveSettle(1500);                             // (held still this long: full size, even with the button down)
}, true);
document.addEventListener('input', () => { drawDefer = false; });
document.addEventListener('change', e => { if (fxLiveField(e.target)) fxLiveSettle(220); }, true);      // (keys held on a slider: one full paint when they stop)
for (const ev of ['pointerup', 'keyup']) document.addEventListener(ev, () => fxLiveSettle(220));
/* ----- view moves: while the wheel zooms or the view pans, the last result is shown scaled and moved, sharp once it settles ----- */
// A zoom step changes every key (styles are worked out at screen size), and a Volume, a long Array or a Material can take
// hundreds of ms a pass. So while the view moves (fxViewMoved: the wheel, a pan or Z drag) a layer whose result is not kept
// for the new zoom shows its last finished one (FX_LAST: kept relative to the layer's origin in device px, so it only
// needs scaling by the zoom ratio) and nothing is worked out; FX_SETTLE_MS after the last move the sharp results are
// worked out, one paint at a time: a paint stops starting new passes once it has used FX_FRAME_MS (a layer already started
// is finished) and asks for another frame, so a design of many heavy layers sharpens layer by layer. Only the editor
// canvas does this: exports, thumbnails and every other target always work out exact results.
// (did: this paint has worked out a pass. The first layer with nothing kept is always worked out, however late in the paint
// it comes, or a design whose plain layers alone take FX_FRAME_MS would put it off on every frame, for ever. t0: when the
// paint began: results used since shortly before it are in view and stay kept, fxCachePut)
const fxView = { on: false, stale: false, timer: 0, frameEnd: 0, did: false, t0: 0 }, FX_SETTLE_MS = 150, FX_FRAME_MS = 12;
const FX_LAST = new Map();      // layer id + scopes + extraKey -> { e: entry, k, n: the turn, sig: what it shows }; newest last
function fxViewSettle() {
  clearTimeout(fxView.timer);
  if (typeof drag !== 'undefined' && drag && (drag.k === 'pan' || drag.k === 'zoom')) { fxView.timer = setTimeout(fxViewSettle, FX_SETTLE_MS); return; }      // (a hand still on the view)
  fxView.on = false;
  if (fxView.stale) drawSoon();
}
function fxViewMoved() { if (!designing()) return; fxView.on = true; clearTimeout(fxView.timer); fxView.timer = setTimeout(fxViewSettle, FX_SETTLE_MS); }
const fxFrameStart = () => { fxView.stale = false; fxView.did = false; fxView.t0 = performance.now(); fxView.frameEnd = fxView.t0 + FX_FRAME_MS; };
// the last finished results (FX_LAST), newest first: at most 48, no more pixels than the cache holds, none of a layer that is gone
function fxLastPut(id, v) {
  FX_LAST.delete(id); FX_LAST.set(id, v);
  const ids = new Set(font.design ? font.design.layers.map(l => l.id) : []);
  let n = 0, px = 0;
  for (const [k2, o] of [...FX_LAST].reverse()) {
    if (k2 !== id && (n >= 48 || px + o.e.px > FX_CACHE_PX || !(o.lid[0] === '#' || ids.has(o.lid)))) { FX_LAST.delete(k2); continue; }
    n++; px += o.e.px;
  }
}
const fxSettlePending = () => fxView.on || fxView.stale;
const fxTurnOf = (t, k) => [t.a, t.b, t.c, t.d].map(v => Math.round(v / k * 1000) / 1000).join(',');
let fxCachePx = 0;
let fxScratch = document.createElement('canvas');      // (let: app-smart.js)
const fxLight = () => font.design.light || { angle: 120, altitude: 30 };
// the typeface's styles reach a layer only when it is the typeface itself (FX_TYPEFACE) or text set in this font ('own')
const FX_TYPEFACE = { id: '#typeface', kind: 'typeface' };
const fontFxOn = () => !!(font.fx && font.fx.some(s => s.on !== false)) || fontVolOn();      // (fontVolOn: the typeface's Volume, app-volume.js)
const fxTypefaceOf = l => ((l === FX_TYPEFACE || (l.kind === 'text' && l.family === 'own')) && font.fx ? font.fx.filter(s => s.on !== false) : []);
// one list per renderer pass, in order: the layer scope is followed by the modifier stack, one pass per modifier (each
// works on the result of the passes before it; a Volume and its 3D run are one pass: fxStackLists, app-rendermod.js)
const fxLists = (l, scopes) => scopes.flatMap(s => (s === 'typeface' ? [fxTypefaceOf(l), ...fxTypefaceVol(l)] : s === 'layer' ? [layerFx(l).layer.filter(x => x.on !== false), ...fxStackLists(l)] : [layerFx(l)[s].filter(x => x.on !== false)]));
// how far one pass reaches past what it is given (units): a Layer Style list, or one of Typegen's own effects as a modifier
const fxListReach = (a, l) => (a.length === 1 && STACK_LOOKS[a[0].type] ? stkLookReach(a[0], l) : TGLayerFx.reach(a));
const fxStackReach = l => (l.fx && l.fx.stack ? l.fx.stack.reduce((r, s) => r + (s.on !== false && s.type !== 'render' && !MOD3D_TYPES.has(s.type) ? fxListReach([s], l) : 0), 0) : 0);
let fxFillFull = null;      // (a layer being painted at full fill: its blend mode takes the fill, app-blend.js)
const fxFill = l => (l.fill == null || l === fxFillFull ? 1 : l.fill);
// what the old canvas shadow / outline code draws by itself: no element styles, at most one plain drop shadow and one flat
// outside stroke, the content at full fill
function fxFast(l) {
  const f = layerFx(l), on = f.layer.filter(s => s.on !== false);
  if (on.length && l.userMask && maskOn(l)) return false;      // (the styles follow the masked shape: app-layermask.js)
  if (f.stack.some(s => s.on !== false)) return false;
  if (['media', 'frame3d', 'wild'].includes(l.kind) && on.some(s => s.type === 'stroke')) return false;      // (the old code draws no outline round these)
  return fxFill(l) >= 1 && !fxTypefaceAny(l) && !f.element.some(s => s.on !== false) && TGLayerFx.isPlain(on) && on.filter(s => s.type === 'dropShadow').length <= 1 && on.filter(s => s.type === 'stroke').length <= 1;
}
// does this layer need the Layer Style renderer for these scopes? (a fill below 100 % does, styles or not; a picture still
// loading does not: its placeholder is drawn plain)
function fxWants(l, scopes = ['typeface', 'element', 'layer']) {
  if (l.kind === 'media' && (MEDIA.get(l.media.id) || {}).status !== 'ready') return false;
  if (scopes.includes('layer') && fxFill(l) < 1 && !fxFast(l)) return true;
  if (!l.fx && !(scopes.includes('typeface') && fxTypefaceAny(l))) return false;
  if (scopes.includes('layer') && l.behind && l.behind.on && !l.depthOff && fxLists(l, scopes).some(a => a.length)) return true;      // (behind a subject: styles follow the letters still seen, app-depthfx.js)
  if (scopes.includes('layer') && fxFast(l)) return false;
  return fxLists(l, scopes).some(a => a.length);
}
const fxZoom = k => Math.round(Math.log2(Math.max(k, 1e-3)) * 4);
// what the layer looks like before its styles: its settings (not its strokes, which count by their worked-out path), and
// what arrives after the first draw: the own font and installed fonts (text), the picture's frame, the material's picture,
// the grown parts
const FX_SKIP = new Set(['strokes', 'paths', 'cells', 'fx']);
// (where a pass's pixels are on the design, for the pass in hand: fxPaint sets it before each one)
let fxPassAt = null;
function fxLateKey(l) {
  if (l === FX_TYPEFACE) return '';
  const out = [];
  if (l.fx && Array.isArray(l.fx.stack) && l.fx.stack.some(x => x && x.type === 'mirror' && x.v && x.v.line === 'board')) { const b = boardOf(l); out.push(b ? [b.x, b.y, b.w, b.h].join(':') : 'noboard'); }      // (a Mirror on its artboard's middle: the board moving changes it)
  out.push(...kindHook(l, 'fxKey'));
  if (l.fx && Array.isArray(l.fx.stack)) for (const x of l.fx.stack) if (x && x.type === 'path3d' && x.on !== false && typeof m3PathKey === 'function') out.push(m3PathKey(l, x.v || {}));      // (Follow path: the stroke it follows, app-mods3d.js)
  if (typeof matOn === 'function' && matOn(l)) { const m = matImage(l); out.push(m ? tokenOf(m) : 'none'); }
  if (l.growth && typeof growResult === 'function') { const g = growResult(l); out.push(g ? tokenOf(g) : 'none'); }
  const cutBy = !l.depthOff && (l.behind && l.behind.on && typeof behindPic === 'function' && behindPic(l)) || (((l.plane && l.plane.occlude) || l.occlude) && font.design.layers.find(x => x.id === (l.plane || l.occlude).layer));
  if (cutBy) out.push([cutBy.x, cutBy.y, cutBy.w, cutBy.h, cutBy.rot || 0, cutBy.skx || 0, cutBy.sky || 0, !!cutBy.flipX, !!cutBy.flipY, !!cutBy.visible, depthReady(cutBy) ? 1 : 0].join(':'));
  return out.join(',');
}
const fxContentKey = l => JSON.stringify(l, (k, v) => (FX_SKIP.has(k) || k[0] === '_' ? undefined : k === 'mesh' && v && v.pos ? f3dMeshSig(v) : v)) +      // (a 3D frame's meshes: as sums, app-frame3d.js)
 (l.kind === 'ink' ? '#' + tokenOf(layerPath(l)) + fxD3Key(l) : '') + '#' + fxLateKey(l);
// (the strokes' own 3D placements, app-pieces.js: they change no outline, only the Volume's pieces)
const fxD3Key = l => { let k = ''; for (const a of [l.strokes, l.paths]) if (a) for (const x of a) if (x && x.d3) k += x.id + ':' + x.d3.z + ',' + x.d3.tilt + ',' + x.d3.turn + ',' + x.d3.s + ';'; return k ? '#d3' + k : ''; };
// t: the canvas transform (its turn and zoom count; where it sits does not), rel: the box relative to the origin
// (p: the parts that do not depend on the view, fxKeyParts: fxPaint works them out once for the several keys of one paint)
const fxKeyParts = l => ({ content: fxContentKey(l), fx: JSON.stringify(layerFx(l)), tail: [JSON.stringify(font.fx || null), JSON.stringify(font.volume || null), l.fill, JSON.stringify(fxLight()), fxPatternIds, l.fx && l.fx.stack && l.fx.stack.some(s => s && s.type === 'depth3d') ? LMOD.depth3d.key(l) : '', typeof rvKeyOf === 'function' ? rvKeyOf(l) : ''].join('|') });      // (rvKeyOf: a Rendered Volume's pixels change as its shared scene settles)      // (a 3D Model: its picture's depth map may come later)
function fxCacheKey(l, scope, k, t, rel = '', withFx = true, p = fxKeyParts(l)) {
  const m = t ? [t.a, t.b, t.c, t.d].map(v => Math.round(v * 1000) / 1000).join(',') : '';
  return [l.id, scope, p.content, fxZoom(k), m, rel, withFx ? p.fx : '', p.tail].join('|');
}
// the last pass results of a few layers (fxPaint): { base: what the layer looked like before its styles, first: its plain
// crop, steps: [{ sig: the passes so far, cur, ox, oy, fillLeft }] }; newest last
const FX_CHAIN = new Map();
// where a layer's own pixels are inside a work box past the budget (fxPaint): painted plain at scale q, the box of what
// shows, grown by two small-paint pixels (a faint edge may vanish at that scale), relative to the view's origin t.e / t.f;
// { box: null } when nothing shows; keep: false while the content moves (a GIF, a video)
const FX_TIGHT = new Map(), FX_WHOLE = new Map();      // (FX_WHOLE: the same for the whole of a layer cut to the view, close: exact)
let fxTightCv = document.createElement('canvas');
function fxTight(t, R, q, paintPlain, exact) {
  const W = R[2] - R[0], H = R[3] - R[1], sw = Math.max(1, Math.ceil(W * q)), sh = Math.max(1, Math.ceil(H * q));
  if (fxTightCv.width !== sw || fxTightCv.height !== sh) { fxTightCv.width = sw; fxTightCv.height = sh; }
  const g = fxTightCv.getContext('2d', { willReadFrequently: true });
  Object.assign(g, { globalCompositeOperation: 'source-over', globalAlpha: 1, filter: 'none', shadowColor: 'transparent' });
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, sw, sh);
  g.setTransform(t.a * q, t.b * q, t.c * q, t.d * q, (t.e - R[0]) * q, (t.f - R[1]) * q);
  const moving = paintPlain(g, { x: R[0], y: R[1], s: q });
  const d = g.getImageData(0, 0, sw, sh).data;
  let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (d[(y * sw + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (sw * sh > 1e6) { fxTightCv.width = 1; fxTightCv.height = 1; }
  if (x1 < 0) return { box: null, keep: !moving };
  const m = exact ? 0 : 2 / q + 2;
  return { box: [R[0] + x0 / q - m - t.e, R[1] + y0 / q - m - t.f, R[0] + (x1 + 1) / q + m - t.e, R[1] + (y1 + 1) / q + m - t.f], keep: !moving };
}
function fxChainPut(id, v) { FX_CHAIN.delete(id); FX_CHAIN.set(id, v); while (FX_CHAIN.size > 3) FX_CHAIN.delete(FX_CHAIN.keys().next().value); }
function fxCachePut(key, v) {
  v.at = performance.now();
  FX_CACHE.set(key, v); fxCachePx += v.px;
  // (design mode: what the paint in hand, or the one just before it, used is in view and is not dropped: with more in view
  // than the cache holds, dropping it made a miss on every paint, each asking for another frame, without end)
  const pinFrom = designing() ? fxView.t0 - 250 : Infinity;
  // (past twice the size, what is in view goes too, oldest first: memory never grows without end; the stand-ins, FX_LAST, show meanwhile)
  for (const [k2, e] of FX_CACHE) { if (fxCachePx <= FX_CACHE_PX || k2 === key) break; if (e.at >= pinFrom && fxCachePx <= 2 * FX_CACHE_PX) continue; FX_CACHE.delete(k2); fxCachePx -= e.px; }
}
// one renderer pass over an RGBA crop: the graphics card first (screen only), else the CPU. -> canvas + its offset, or null
function fxRun(data, w, h, styles, k, fill, forExport, box) {
  const job = { data, w, h, k, px: k / Z100, box, styles, light: fxLight(), fill, patterns: styles.some(s => /^media:/.test(s.pattern || (s.texture && s.texture.pattern) || '')) ? fxPatterns() : {}, maxPx: 4 * (forExport ? FX_BUDGET.export : FX_BUDGET.screen) };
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
// pictures as patterns (Pattern Overlay, Bevel Texture): each picture's frame, at most 256 px, as RGBA; made again when the pictures change
let fxPatternCache = null, fxPatternIds = '';
function fxPatterns() {
  const pics = font.design.layers.filter(l => l.kind === 'media' && l.media), ids = pics.map(l => l.media.id).join(',');
  if (fxPatternCache && ids === fxPatternIds) return fxPatternCache;
  const out = {};
  for (const l of pics) {
    if (out['media:' + l.media.id]) continue;
    const src = mediaFrame(l, true);
    if (!src || !src.width) continue;
    const sc = Math.min(1, 256 / Math.max(src.width, src.height)), w = Math.max(1, Math.round(src.width * sc)), h = Math.max(1, Math.round(src.height * sc));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(src, 0, 0, w, h);
    out['media:' + l.media.id] = { data: g.getImageData(0, 0, w, h).data, w, h };
  }
  fxPatternIds = ids;
  return (fxPatternCache = out);
}
// where a layer can paint, in units, before its styles (null: anywhere, e.g. the typeface's runs); generous on purpose
function fxBoundsOf(l) {
  if (l === FX_TYPEFACE || !l.kind) return null;
  const bb = isBox(l) ? quadBounds(l) : l.kind === 'ink' ? inkBounds(l) : null;
  if (!bb) return null;
  // (the reach goes up a ladder of sizes, each 1.4 times the last: a depth, a distance or a turn being changed moved the
  // box a little on every step, so the layer's plain picture was painted and read back again each time)
  const reach = layerReach(l) - lmodStackReach(l), rq = reach > 0 ? Math.pow(2, Math.ceil(Math.log2(reach) * 2) / 2) : 0;
  let pad = 0.5 + rq + (l.growth ? 4 : 0);      // (Array, Mirror, Solidify make their own room: not padded for, or a long row is worked out smaller, blurred)
  pad += kindHook(l, 'pad', bb);      // (a text's echoes, overhangs, a background panel)
  return [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad];
}
// Paint `paintPlain` (onto a context with c's transform) through the styles of `scopes`, onto c. opacity: the layer's opacity,
// applied to the whole result (Photoshop's: fill fades only the content). bounds: units it paints within (null: the view).
// Returns whatever paintPlain returned (moving).
function fxPaint(c, l, forExport, scopes, paintPlain, opacity = 1, fill = fxFill(l), extraKey = '', bounds = fxBoundsOf(l)) {
  const t = c.getTransform(), k = Math.hypot(t.a, t.b) || 1;
  // (the reach is rounded up to 64 px steps, so a size or distance being changed keeps the box, and the passes kept for it)
  // (Array, Mirror, Solidify make their own room past what they are given: no padding for them, or a long Array's box would
  // pass the budget and the whole layer be worked out smaller, blurred)
  const lists = fxLists(l, scopes), reach = lists.reduce((r, a) => r + (a.length === 1 && lmodOf(a[0].type) ? 0 : fxListReach(a, l) - (a.length === 1 && (a[0].type === 'volume' || a[0].type === 'growth') ? lmodRoom(a[0], l) : 0)), 0), pad = Math.ceil((reach * k + 2) / 64) * 64;
  // the device box to work on: the view grown by the reach, cut to the layer's own box grown by the reach
  // (Growth as a modifier reads the whole shape: it is not cut to the view, or its parts would change as it is panned)
  const whole = lists.some(a => a.length === 1 && (a[0].type === 'growth' || a[0].type === 'volume' || lmodOf(a[0].type)));      // (Array, Mirror: the whole shape)
  // The box must not move with the view, or every pan step is a new cache key and the styles are worked out again each
  // frame: a layer whose whole box fits the budget is worked out whole; a bigger one is cut to the view grown to a
  // 512 px grid (counted from the layer's origin, t.e / t.f), so its key changes once per 512 px of panning
  const G = 512, vx0 = Math.floor((-pad - t.e) / G) * G + t.e, vy0 = Math.floor((-pad - t.f) / G) * G + t.f;
  let R = whole && bounds ? [-1e9, -1e9, 1e9, 1e9] : [vx0, vy0, Math.ceil((c.canvas.width + pad - t.e) / G) * G + t.e, Math.ceil((c.canvas.height + pad - t.f) / G) * G + t.f];
  let B0 = null;
  if (bounds) {
    const xs = [], ys = [];
    for (const [ux, uy] of [[bounds[0], bounds[1]], [bounds[2], bounds[1]], [bounds[0], bounds[3]], [bounds[2], bounds[3]]]) { xs.push(t.a * ux + t.c * uy + t.e); ys.push(t.b * ux + t.d * uy + t.f); }
    const B = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
    B0 = B;
    R = (B[2] - B[0]) * (B[3] - B[1]) <= (forExport ? FX_BUDGET.export : FX_BUDGET.screen) ? B
      : [Math.max(R[0], B[0]), Math.max(R[1], B[1]), Math.min(R[2], B[2]), Math.min(R[3], B[3])];
  }
  R = [Math.floor(R[0]), Math.floor(R[1]), Math.ceil(R[2]), Math.ceil(R[3])];
  let W = R[2] - R[0], H = R[3] - R[1];
  if (W <= 0 || H <= 0) return false;
  // (cut to the view: a gradient still runs over the whole of the layer and a pattern starts at its corner, so what is seen
  // does not change with the zoom or a pan)
  const part = B0 && (B0[0] < R[0] - 1 || B0[1] < R[1] - 1 || B0[2] > R[2] + 1 || B0[3] > R[3] + 1) && lists.some(a => a.some(x => x.type === 'gradientOverlay' || x.type === 'patternOverlay' || (x.type === 'bevel' && x.texture)));
  const most = forExport ? FX_BUDGET.export : FX_BUDGET.screen;
  // Past the budget the box is mostly room the layer might use (a text's pad for echoes and overhangs, the passes' reach),
  // and zoomed in it would be worked out smaller and stretched, blurred. Where its pixels really are is found on a small
  // paint (kept per content, zoom and box) and the box cut to that, so a word worked out whole is at full size.
  const parts = fxKeyParts(l);      // (the layer serialised once for every key of this paint)
  let cut = null;
  if (part) {
    const id = l.id + '|' + scopes.join('+'), tk = parts.content + '|' + k + '|' + fill + extraKey;
    let e = FX_WHOLE.get(id);
    if (!e || e.tk !== tk) { const tb = fxTight(t, B0, Math.sqrt(1e6 / Math.max(1e6, (B0[2] - B0[0]) * (B0[3] - B0[1]))), paintPlain, true); e = { tk, box: tb.box }; if (tb.keep) { FX_WHOLE.set(id, e); while (FX_WHOLE.size > 64) FX_WHOLE.delete(FX_WHOLE.keys().next().value); } }
    cut = e.box;
  }
  if (W * H > most) {
    const tk = fxCacheKey(l, scopes.join('+'), k, t, [Math.round(R[0] - t.e), Math.round(R[1] - t.f), W, H].join(','), false, parts) + '|' + fill + extraKey;
    let tb = FX_TIGHT.get(tk);
    if (!tb) { tb = fxTight(t, R, Math.sqrt(most / (W * H)), paintPlain); if (tb.keep) { FX_TIGHT.set(tk, tb); while (FX_TIGHT.size > 64) FX_TIGHT.delete(FX_TIGHT.keys().next().value); } }
    if (tb.box) {
      R = [Math.max(R[0], Math.floor(tb.box[0] + t.e)), Math.max(R[1], Math.floor(tb.box[1] + t.f)), Math.min(R[2], Math.ceil(tb.box[2] + t.e)), Math.min(R[3], Math.ceil(tb.box[3] + t.f))];
      W = R[2] - R[0]; H = R[3] - R[1];
      if (W <= 0 || H <= 0) return false;
    }
  }
  let s = Math.min(1, Math.sqrt(most / (W * H)));      // (past the budget: worked out smaller)
  // (a pass's picture is padded by its styles' reach, and one past four budgets is not made at all: smaller, so a style zoomed in close never vanishes)
  const room = 2 * lists.reduce((r, a) => r + (a.length === 1 && STACK_LOOKS[a[0].type] ? 0 : fxListReach(a, l)), 0) * k + 8, wide = (W + room) * (H + room);
  if (wide * s * s > 3.8 * most) s = Math.sqrt(3.8 * most / wide);
  const rel = [Math.round(R[0] - t.e), Math.round(R[1] - t.f), W, H, Math.round(s * 1000)].join(',');
  const key = fxCacheKey(l, scopes.join('+'), k, t, rel, true, parts) + '|' + (forExport ? 'x' : 's') + extraKey;
  const put = e => { if (fxGrab) fxGrab(e); if (e.cv) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha *= opacity; c.imageSmoothingEnabled = true; c.drawImage(e.cv, t.e + e.x, t.f + e.y, e.w, e.h); c.restore(); } };
  const hit = !forExport && FX_CACHE.get(key);
  if (hit) { fxStats.hits++; hit.at = performance.now(); FX_CACHE.delete(key); FX_CACHE.set(key, hit); put(hit); return false; }
  // the view is moving (or this paint has used its time): the last finished result, scaled by the zoom since, if it shows
  // the same thing at the same turn
  const main = !forExport && typeof cv !== 'undefined' && c.canvas === cv, lastId = main ? l.id + '|' + scopes.join('+') + '|' + extraKey : '';
  const sig = main ? fxCacheKey(l, scopes.join('+'), 1, null, '', true, parts) + '|' + fill : '';
  // (only a design paint has a time to keep, fxFrameStart: the glyph editor's and Lettering's paints work everything out)
  if (main && (fxView.on || (fxView.did && designing() && performance.now() > fxView.frameEnd))) {
    const old = FX_LAST.get(lastId);
    if (old && old.sig === sig && old.n === fxTurnOf(t, k)) {
      const r = k / old.k, e = old.e;
      put({ cv: e.cv, x: e.x * r, y: e.y * r, w: e.w * r, h: e.h * r });
      fxView.stale = true;
      if (!fxView.on) drawSoon();      // (settling: the next frame carries on)
      return false;
    }
  }
  fxStats.misses++;
  if (main) fxView.did = true;
  // a value being dragged: worked out on fewer pixels (fxLive.budget, fitted to the time it took), not kept; full size on release
  const live = !forExport && fxLive.on && W * H * s * s > fxLive.budget, t0 = live ? performance.now() : 0;
  if (live) s = fxLiveScale(l.id + '|' + scopes.join('+'), Math.sqrt(fxLive.budget / (W * H)));
  const sW = Math.max(1, Math.ceil(W * s)), sH = Math.max(1, Math.ceil(H * s));
  // each pass's result is kept per layer (fxChain): a change to one modifier works out only that one and the ones after it
  // (a pan or zoom drag changes no content: its results are kept like any others)
  // (a Move drag changes only the layer it carries: the others' results are kept as usual, fxMoveOf in app-design.js)
  const keep = !forExport && !(typeof drag !== 'undefined' && drag && drag.k !== 'pan' && drag.k !== 'zoom' && !(fxMoveOf(drag) && fxMoveOf(drag).id !== l.id));
  const chainId = l.id + '|' + scopes.join('+') + (live ? '|live' : ''), chain = keep && FX_CHAIN.get(chainId);
  const base = keep ? fxCacheKey(l, scopes.join('+'), k, t, [rel, Math.round(s * 1000)].join(','), false, parts) + '|' + fill + extraKey : '';
  let first = chain && chain.base === base ? chain.first : null, moving = false, later = false;
  if (!first) {
    if (fxScratch.width !== sW || fxScratch.height !== sH) { fxScratch.width = sW; fxScratch.height = sH; }
    const g = fxScratch.getContext('2d', { willReadFrequently: true });
    Object.assign(g, { globalCompositeOperation: 'source-over', globalAlpha: 1, filter: 'none', shadowColor: 'transparent' });
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, sW, sH);
    g.setTransform(t.a * s, t.b * s, t.c * s, t.d * s, (t.e - R[0]) * s, (t.f - R[1]) * s);
    moving = paintPlain(g, { x: R[0], y: R[1], s });
    const img = g.getImageData(0, 0, sW, sH).data;
    let x0 = sW, y0 = sH, x1 = -1, y1 = -1;
    for (let y = 0; y < sH; y++) { const row = y * sW * 4; for (let x = 0; x < sW; x++) if (img[row + x * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    first = { x0, y0, cw: x1 - x0 + 1, ch: y1 - y0 + 1, crop: null };
    if (x1 >= 0) {
      first.crop = new Uint8ClampedArray(first.cw * first.ch * 4);
      for (let y = 0; y < first.ch; y++) first.crop.set(img.subarray(((y + y0) * sW + x0) * 4, ((y + y0) * sW + x0 + first.cw) * 4), y * first.cw * 4);
    }
  }
  const steps = [], prev = chain && chain.first === first ? chain.steps : [];
  let entry = { cv: null, x: 0, y: 0, w: 0, h: 0, px: 1 }, unsure = false;
  if (first.crop) {
    const { x0, y0, cw, ch } = first;
    let cur = { canvas: null, data: first.crop, w: cw, h: ch }, ox = 0, oy = 0, fillLeft = fill, sig = '';      // (fill fades the content once: in the first pass)
    const fade = () => { const d = cur.data.slice(); for (let i = 3; i < d.length; i += 4) d[i] = Math.round(d[i] * fillLeft); fillLeft = 1; return d; };
    for (const styles of lists) {
      if (!styles.length) continue;
      const look = styles.length === 1 && STACK_LOOKS[styles[0].type];      // (Colour & blur, Material, Growth as modifiers: app-stack.js)
      sig += '|' + JSON.stringify(styles) + fillLeft + (look && styles[0].type === 'growth' ? (l.color || '') + fxLive.on : '') + (look && styles[0].type === 'volume' && typeof rvKeyOf === 'function' ? rvKeyOf(l) : '');
      const had = !unsure && prev[steps.length];
      if (had && had.sig === sig) { steps.push(had); ({ ox, oy, fillLeft } = had); cur = had.cur; continue; }
      unsure = unsure || !!had;      // (from here on, nothing kept is used)
      if (!cur.data) { const cc = cur.canvas.getContext('2d', { willReadFrequently: true }); cur.data = cc.getImageData(0, 0, cur.canvas.width, cur.canvas.height).data; cur.w = cur.canvas.width; cur.h = cur.canvas.height; }
      let data = cur.data, geo = look ? cur.geo || null : null;      // (geo: the pass before gave its surface's normals, a Volume: for a Material right after it)
      if (look && fillLeft < 1) data = fade();      // (fill fades the content once, before the first pass)
      fxPassAt = { t, R, s, x0, y0, ox, oy, plain: paintPlain, first: !steps.length, scopes, fill };      // (where this pass's pixels are on the design: a Mirror on a line of the design reads it)
      const r = look ? stkLookPass(data, cur.w, cur.h, styles[0], k * s, l, forExport, t, geo) : fxRun(data, cur.w, cur.h, styles, k * s, fillLeft, forExport, cut && [(cut[0] + t.e - R[0]) * s - x0 + ox, (cut[1] + t.f - R[1]) * s - y0 + oy, (cut[2] + t.e - R[0]) * s - x0 + ox, (cut[3] + t.f - R[1]) * s - y0 + oy]);
      if (r) { fillLeft = 1; ox += r.ox; oy += r.oy; cur = { canvas: r.canvas, data: null, geo: r.geo || null }; }
      if (r && r.later) later = true;      // (Material is being worked out in the background: a quick one is shown, kept no further)
      steps.push(later ? { sig: null } : { sig, cur, ox, oy, fillLeft });
    }
    let cv = cur.canvas;
    if (!cv) {      // (no styles ran: the content, faded by the fill)
      cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      cv.getContext('2d').putImageData(new ImageData(fillLeft < 1 ? fade() : first.crop, cw, ch), 0, 0);
    }
    entry = { cv, x: (x0 - ox) / s + R[0] - t.e, y: (y0 - oy) / s + R[1] - t.f, w: cv.width / s, h: cv.height / s, px: cv.width * cv.height };
  }
  if (keep && !moving) fxChainPut(chainId, { base, first, steps });
  if (live) fxLiveFit(performance.now() - t0);
  else if (keep && !moving && !later) fxCachePut(key, entry);      // (mid-drag results are used, not kept)
  if (main && !live && !moving && !later && entry.cv) fxLastPut(lastId, { e: entry, k, n: fxTurnOf(t, k), sig, lid: String(l.id) });
  if (sW * sH > 8e6) { fxScratch.width = 1; fxScratch.height = 1; }      // (a big scratch is let go at once)
  put(entry);
  return moving;
}

/* ---------------- the Layer Style window ---------------- */
// One window for every effect (Photoshop's Layer Style): the styles of a layer (Element / Layer scope) or of the typeface,
// Typegen's own effects (PROC_ITEMS: material, colour & blur, background, light from picture, growth) and the brush in
// hand's Processor nodes (the Brush group). Opened on demand (F, Shift+F, Shift+N, a layer row's menu); OK keeps the
// changes as one undo step, Cancel puts back everything as it was when the window opened.
const FX_NAMES = { bevel: 'Bevel & Emboss', stroke: 'Stroke', innerShadow: 'Inner Shadow', innerGlow: 'Inner Glow', satin: 'Satin', colorOverlay: 'Colour Overlay', gradientOverlay: 'Gradient Overlay', patternOverlay: 'Pattern Overlay', outerGlow: 'Outer Glow', dropShadow: 'Drop Shadow' };
// the list is split into categories (folded ones are remembered) and filtered by the search box; words a search also finds
const FX_CATS = [['edges', 'Edges & depth', ['bevel', 'stroke']], ['shadows', 'Shadows', ['dropShadow', 'innerShadow']],
  ['glow', 'Glow & sheen', ['outerGlow', 'innerGlow', 'satin']], ['overlays', 'Overlays', ['colorOverlay', 'gradientOverlay', 'patternOverlay']]];
const FX_ITEM_CATS = [['surface', 'Surface', ['material', 'growth']], ['look', 'Colour & light', ['adj', 'bg']]];
const FX_ITEM_ELSEWHERE = ['lightFrom'];          // (in Depth Map, app-depthfx.js)
const FX_WORDS = { blend: 'blending options opacity fill mode', bevel: 'emboss 3d depth chisel pillow highlight relief', contour: 'curve gloss shape', texture: 'pattern noise grain',
  stroke: 'outline border edge line', innerShadow: 'shadow inset', innerGlow: 'glow light inside', satin: 'sheen silk gloss', colorOverlay: 'fill tint colour color',
  gradientOverlay: 'gradient ramp fade', patternOverlay: 'pattern texture tile', outerGlow: 'glow halo neon light', dropShadow: 'shadow drop cast',
  material: 'metal chrome gel surface shading texture', growth: 'thorns blades bones grow spikes', adj: 'colour color blur hue saturation brightness contrast adjust',
  lightFrom: 'light picture photo relight depth', bg: 'background box highlight plate', brush: 'brush processor nodes',
  relight: 'light lamp sun picture photo depth', plane: 'surface perspective wall floor sign projection depth vanishing',
  behind: 'depth subject behind occlude person front near far', depthoff: 'depth off disable all switch effects', mask: 'mask cutout hide', dmesh: '3d model depth mesh relief volume volumize extrude print stl obj glb export', pic: 'picture photo image' };
const fxCatsShut = (() => { try { return new Set(JSON.parse(localStorage.getItem('typegen.fxcats')) || []); } catch (e) { return new Set(); } })();
const fxFold = (id, shut) => { if (shut) fxCatsShut.add(id); else fxCatsShut.delete(id); try { localStorage.setItem('typegen.fxcats', JSON.stringify([...fxCatsShut])); } catch (e) { /* storage off */ } };
const FX_BLENDS = BLENDS.map(b => b && [b[0] === 'source-over' ? 'normal' : b[0], b[1]]);
const FX_CURVES = ['linear', 'Linear', 'cone', 'Cone', 'cove', 'Cove', 'ring', 'Ring', 'gaussian', 'Gaussian', 'halfround', 'Half round'];
// what each style's settings pane shows: [key, kind, label]
const FX_FIELDS = {
  bevel: [['style', ['inner', 'Inner bevel', 'outer', 'Outer bevel', 'emboss', 'Emboss', 'pillow', 'Pillow emboss', 'stroke', 'Stroke emboss'], 'Style'], ['technique', ['smooth', 'Smooth', 'hard', 'Chisel hard', 'soft', 'Chisel soft'], 'Technique'],
    ['depth', 'pct10', 'Depth'], ['dir', ['up', 'Up', 'down', 'Down'], 'Direction'], ['size', 'len', 'Size'], ['soften', 'pct', 'Soften'], ['light', 'light'],
    ['gloss', FX_CURVES, 'Gloss contour'], ['hiBlend', 'blend', 'Highlight mode'], ['hiColor', 'color', 'Highlight colour'], ['hiOpacity', 'pct', 'Highlight opacity'],
    ['shBlend', 'blend', 'Shadow mode'], ['shColor', 'color', 'Shadow colour'], ['shOpacity', 'pct', 'Shadow opacity']],
  contour: [['curve', FX_CURVES, 'Contour'], ['range', 'pct', 'Range']],
  texture: [['pattern', 'pattern', 'Pattern'], ['scale', 'scale', 'Scale'], ['depth', 'pct10s', 'Depth'], ['invert', 'bool', 'Invert']],
  stroke: [['size', 'len', 'Size'], ['position', ['outside', 'Outside', 'inside', 'Inside', 'center', 'Centre'], 'Position'], ['blend', 'blend', 'Blend mode'], ['opacity', 'pct', 'Opacity'],
    ['fill', ['color', 'Colour', 'gradient', 'Gradient'], 'Fill type'], ['color', 'color', 'Colour'], ['gradient', 'gradient', 'Gradient']],
  innerShadow: [['blend', 'blend', 'Blend mode'], ['color', 'color', 'Colour'], ['opacity', 'pct', 'Opacity'], ['light', 'angle'], ['distance', 'len', 'Distance'], ['choke', 'pct', 'Choke'], ['size', 'len', 'Size']],
  innerGlow: [['blend', 'blend', 'Blend mode'], ['opacity', 'pct', 'Opacity'], ['color', 'color', 'Colour'], ['gradient', 'gradient', 'Gradient'], ['source', ['edge', 'Edge', 'center', 'Centre'], 'Source'], ['choke', 'pct', 'Choke'], ['size', 'len', 'Size']],
  satin: [['blend', 'blend', 'Blend mode'], ['color', 'color', 'Colour'], ['opacity', 'pct', 'Opacity'], ['angle', 'deg', 'Angle'], ['distance', 'len', 'Distance'], ['size', 'len', 'Size'], ['invert', 'bool', 'Invert']],
  colorOverlay: [['blend', 'blend', 'Blend mode'], ['color', 'color', 'Colour'], ['opacity', 'pct', 'Opacity']],
  gradientOverlay: [['blend', 'blend', 'Blend mode'], ['opacity', 'pct', 'Opacity'], ['gradient', 'gradient', 'Gradient'], ['style', ['linear', 'Linear', 'radial', 'Radial', 'angle', 'Angle', 'reflected', 'Reflected', 'diamond', 'Diamond'], 'Style'],
    ['angle', 'deg', 'Angle'], ['scale', 'scale', 'Scale'], ['reverse', 'bool', 'Reverse']],
  patternOverlay: [['blend', 'blend', 'Blend mode'], ['opacity', 'pct', 'Opacity'], ['pattern', 'pattern', 'Pattern'], ['color', 'patcolor', 'Pattern colour'], ['back', 'patcolor', 'Background'], ['scale', 'scale', 'Scale']],
  outerGlow: [['blend', 'blend', 'Blend mode'], ['opacity', 'pct', 'Opacity'], ['color', 'color', 'Colour'], ['gradient', 'gradient', 'Gradient'], ['spread', 'pct', 'Spread'], ['size', 'len', 'Size']],
  dropShadow: [['blend', 'blend', 'Blend mode'], ['color', 'color', 'Colour'], ['opacity', 'pct', 'Opacity'], ['light', 'angle'], ['distance', 'len', 'Distance'], ['spread', 'pct', 'Spread'], ['size', 'len', 'Size']],
};
const fxDlg = $('#fxDlg');
// fxWin: the open window: { target: { kind, layer }, scope, shown: { kind: 'blend'|'style'|'sub'|'item'|'brush', s, key }, snap, preview, live }
let fxWin = null;
const fxPos = () => { try { return JSON.parse(localStorage.getItem('typegen.fxdlg')) || null; } catch (e) { return null; } };
// the list this window edits: a layer's element / layer styles, or the typeface's
function fxList(make) {
  const t = fxWin.target;
  if (t.kind === 'typeface') { if (make && !font.fx) font.fx = []; return font.fx || []; }
  if (!t.layer) return [];
  if (make) t.layer.fx = layerFx(t.layer);
  return layerFx(t.layer)[fxWin.scope];
}
const FX_SNAP_KEYS = ['fx', 'fill', 'fillPs', 'blend', 'opacity', 'material', 'adj', 'bg', 'lightFrom', 'growth', 'mask', 'relight', 'behind', 'plane', 'warp', 'depthOff'];
function fxSnapshot() {
  const t = fxWin.target, s = { typeface: JSON.stringify(font.fx || null), volume: JSON.stringify(font.volume || null), light: JSON.stringify(font.design.light || null) };
  if (t.layer) s.layer = JSON.stringify(Object.fromEntries(FX_SNAP_KEYS.map(k => [k, t.layer[k] === undefined ? null : t.layer[k]])));
  if (typeof fxBrushSnap === 'function') s.brush = fxBrushSnap();
  return s;
}
function fxRestore(s) {
  const t = fxWin.target;
  const tf = JSON.parse(s.typeface); if (tf) font.fx = tf; else delete font.fx;
  const vo = JSON.parse(s.volume || 'null'); if (vo) font.volume = vo; else delete font.volume;
  const li = JSON.parse(s.light); if (li) font.design.light = li; else delete font.design.light;
  if (t.layer && s.layer) { const o = JSON.parse(s.layer); for (const k of FX_SNAP_KEYS) { if (o[k] === null) delete t.layer[k]; else t.layer[k] = o[k]; } }
  if (s.brush !== undefined && typeof fxBrushRestore === 'function') fxBrushRestore(s.brush);
  fxRev++;
}
// target: { kind: 'element' | 'layer' | 'typeface' | 'brush', layer }; focus: a style type (or 'brush') to show first
function openFx(target, focus) {
  if (fxWin) closeFx(true);
  if ((target.kind === 'element' || target.kind === 'layer') && !target.layer) target = { ...target, layer: designing() ? currentLayer() : null };
  closePop();
  checkpoint();                                   // (the window's one undo step: dropped again on Cancel, or on OK with nothing changed)
  fxHold = true;
  fxWin = { target, scope: target.kind === 'element' ? 'element' : 'layer', shown: null, preview: true, live: null, q: '' };
  fxWin.snap = fxSnapshot(); fxWin.steps = hist.slice();
  if (target.kind === 'brush' || focus === 'brush') fxWin.shown = { kind: 'brush' };
  else if (focus === 'depth' && target.layer) fxWin.shown = { kind: 'depth', idle: true };      // (idle: depth is found only when asked: Find depth)
  else if (focus === 'picture' && target.layer) fxWin.shown = { kind: 'picture' };      // (app-depthfx.js)
  else if (focus && FX_NAMES[focus]) fxWin.shown = { kind: 'style', s: fxList(true).find(x => x.type === focus) || fxAdd(focus) };
  else fxWin.shown = target.layer ? { kind: 'blend' } : null;
  const p = fxPos();
  if (p) Object.assign(fxDlg.style, { left: clamp(p.x, 0, innerWidth - 120) + 'px', top: clamp(p.y, 0, innerHeight - 60) + 'px', margin: '0' });
  if (p && p.w) Object.assign(fxDlg.style, { width: Math.min(p.w, innerWidth - 8) + 'px', height: Math.min(p.h, innerHeight - 8) + 'px' });
  fxRender();
  const had = document.activeElement;
  if (!fxDlg.open) fxDlg.show();
  fxFocus.opened(had);
  if (!p) fxBeside(target.layer);
  if (fxWin.shown && fxWin.shown.kind === 'picture') fxDlg.querySelector('.fxdlg-cat.shown')?.scrollIntoView({ block: 'nearest' });
  draw();
}
// Never moved yet: where it hides least of what it changes (at the canvas's left or right, or the window's right edge over the
// panels). Once moved or sized it opens where it was put.
const FX_NARROW = '560px';
function fxBeside(l) {
  fxDlg.style.width = fxDlg.style.height = fxDlg.style.top = '';
  // (the typeface or the brush: the letter on show, the word, or the drawing in hand)
  const b = l ? layerBounds(l) : inFont() ? glyphInkBox() || [0, -font.metrics.cap, G().adv, 0] : lettering() ? pieceBounds() : designing() ? layerBounds(designInk()) : null, r = cv.getBoundingClientRect(), h = fxDlg.offsetHeight;
  let w = fxDlg.offsetWidth;
  if (!b) return;
  const x0 = Math.max(r.left, r.left + view.x + b[0] * view.z), x1 = Math.min(r.right, r.left + view.x + b[2] * view.z);
  const hides = x => Math.max(0, Math.min(x1, x + w) - Math.max(x0, x));
  const best = () => [r.left + 48, r.right - w - 8, innerWidth - w - 8].map(x => clamp(x, 0, Math.max(0, innerWidth - w))).reduce((a, x) => (hides(x) < hides(a) - 1 ? x : a));
  let at = best();
  if (hides(at) > (x1 - x0) / 10) { fxDlg.style.width = FX_NARROW; w = fxDlg.offsetWidth; at = best(); }      // (a letter stands in the middle, a placed photo fills a laptop's canvas: no room beside it for the whole width)
  Object.assign(fxDlg.style, { left: Math.round(at) + 'px', top: Math.round(clamp(fxDlg.offsetTop, 0, Math.max(0, innerHeight - h))) + 'px', margin: '0' });
}
function fxAdd(type) {
  const s = TGLayerFx.make(type);
  fxList(true).push(s);
  return s;
}
function closeFx(keep) {
  if (!fxWin) return;
  if (!fxWin.preview) fxPreview(true);
  const wide = !!fxWin.wide;                       // (a click step or a new layer from the window: more than this layer's settings changed)
  const plain = s => JSON.stringify({ ...s, brush: undefined }), changed = wide || plain(fxSnapshot()) !== plain(fxWin.snap);      // (the Processor's nodes are no part of a file or an undo step: one kept for them alone took back nothing)
  if (!keep && !wide) fxRestore(fxWin.snap);
  fxHold = false;
  // (a press on the canvas that moved nothing takes back the step it thinks it made, but none is made while the window is open:
  // it took this window's own, and the next one work of the user's. They come back, unless Undo itself was used)
  if (!fut.length && hist.length < fxWin.steps.length) hist.push(...fxWin.steps.slice(hist.length));
  if (!keep && wide) {                            // (Cancel: everything back as it was when the window opened, the undo step taken then)
    if (typeof fxBrushRestore === 'function' && fxWin.snap.brush !== undefined) fxBrushRestore(fxWin.snap.brush);
    fxWin = null;
    if (fxDlg.open) fxDlg.close();
    undoNow(); fut.pop(); redoBack(); syncUndo();
    return;
  }
  if (!keep || !changed) { stepBack(); }             // (nothing kept: the undo step taken at open goes again)
  const t = fxWin.target;
  if (t.layer && t.layer.fx && !t.layer.fx.element.length && !t.layer.fx.layer.length && !(t.layer.fx.stack || []).length) delete t.layer.fx;
  if (font.fx && !font.fx.length) delete font.fx;
  fxWin = null;
  if (fxDlg.open) fxDlg.close();
  fxRev++; draw(); scheduleSave(); if (designing()) renderLayers();
}
// Preview off: the canvas shows things as they were when the window opened; any edit turns it back on
// (Preview off: the list and the pane are inert, so nothing edits the copy put back for the look; Preview on: the live styles
// come back as new objects, so what the pane shows is found again by its type and place in the list)
function fxPreview(on) {
  if (!fxWin || fxWin.preview === on) return;
  const sh = fxWin.shown;
  if (!on) {      // (where the shown style sits in the live list, kept for when Preview comes back)
    const list = fxWin.target.kind === 'brush' ? [] : fxList();
    fxWin.ref = sh && sh.s ? { type: sh.s.type, ord: list.filter(x => x.type === sh.s.type).indexOf(sh.s) } : null;
    fxWin.live = fxSnapshot(); fxRestore(fxWin.snap);
  } else { fxRestore(fxWin.live); fxWin.live = null; }
  fxWin.preview = on;
  if (on && fxWin.ref) { const s = fxList().filter(x => x.type === fxWin.ref.type)[fxWin.ref.ord]; fxWin.shown = s ? { ...sh, s } : { kind: 'blend' }; fxWin.ref = null; }
  fxRender(); draw();
}
const fxTouch = () => { if (fxWin && !fxWin.preview) fxPreview(true); fxRev++; };
const fxEl = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
function fxRender() {
  if (!fxWin) return;
  const t = fxWin.target, list = t.kind === 'brush' ? [] : fxList(), l = t.layer;
  const head = fxEl('div', { className: 'fxdlg-head' }, fxEl('b', { id: 'fxTitle', textContent: 'Layer Style' }));
  if (t.kind === 'typeface') head.append(fxEl('span', { className: 'fxdlg-scope', textContent: (lettering() ? 'Word and typeface · ' : 'Typeface · ') + (font.name || 'This font') }));
  else if (t.kind === 'brush') { const b = brushId() && font.brushes.find(q => q.id === brushId()); head.append(fxEl('span', { className: 'fxdlg-scope', textContent: 'Brush · ' + (b ? b.name : 'no node brush') })); }
  else if (l) {
    const seg = fxEl('div', { className: 'seg fxdlg-scope' });
    for (const [v, label] of [['element', 'Element · ' + l.name], ['layer', 'Layer']]) {
      const b = fxEl('button', { type: 'button', textContent: label, className: fxWin.scope === v ? 'on' : '', title: v === 'element' ? 'Styles of this element: they go wherever it goes' : 'Styles of the layer: over everything on it, after the element\'s own' });
      b.onclick = () => { fxWin.scope = v; fxWin.shown = { kind: 'blend' }; fxRender(); };
      seg.append(b);
    }
    head.append(seg);
  }
  const x = fxEl('button', { type: 'button', className: 'fxdlg-x', title: 'Cancel (Esc)', textContent: '×' }); x.onclick = () => closeFx(false);
  head.append(x);
  fxDragHeader(head);
  const nav = fxEl('div', { className: 'fxdlg-nav' });
  let box = nav;
  // a category: a header that folds its rows away (the count: how many of them are on)
  // open: a category whose name opens its own settings (Depth Map); then only the caret folds it
  const cat = (id, name, open, shown) => {
    const c = fxEl('div', { className: 'fxdlg-cat' + (fxCatsShut.has(id) ? ' shut' : '') + (open ? ' opens' : '') + (shown ? ' shown' : '') });
    const caret = fxEl('span', { className: 'fxdlg-caret-hit', title: 'Fold / unfold ' + name }, fxEl('span', { className: 'fxdlg-caret' }));
    const h = fxEl('button', { type: 'button', className: 'fxdlg-group', title: open ? name + ': its settings (the arrow folds it)' : 'Fold / unfold ' + name }, caret, fxEl('span', { className: 'fxdlg-cname', textContent: name }), fxEl('span', { className: 'fxdlg-count' }));
    h.onclick = e => {
      if (open && !caret.contains(e.target)) { if (c.classList.contains('shut')) { c.classList.remove('shut'); fxFold(id, false); } open(); return; }
      const shut = !c.classList.contains('shut'); c.classList.toggle('shut', shut); fxFold(id, shut);
    };
    c.append(h, box = fxEl('div', { className: 'fxdlg-cat-rows' }));
    nav.append(c);
    return c;
  };
  const row = (label, o) => {
    const r = fxEl('div', { className: 'fxdlg-row' + (o.on ? ' on' : '') + (o.shown ? ' shown' : '') + (o.sub ? ' sub' : '') });
    r.dataset.q = (label + ' ' + (FX_WORDS[o.word] || '')).toLowerCase();
    if (o.check !== undefined) { const c = fxEl('input', { type: 'checkbox', checked: !!o.check, title: 'Switch ' + label + (o.check ? ' off' : ' on') }); c.onchange = e => { e.stopPropagation(); fxTouch(); o.toggle(c.checked); fxRender(); draw(); }; r.append(c); }
    else r.append(fxEl('span', { className: 'fxdlg-nocheck' }));
    const n = fxEl('button', { type: 'button', className: 'fxdlg-name', textContent: label }); n.onclick = o.show; r.append(n);
    if (o.plus) { const p = fxEl('button', { type: 'button', className: 'fxdlg-plus', textContent: '+', title: 'Add another ' + label.replace(/ \d+$/, '') }); p.onclick = () => { fxTouch(); fxWin.shown = { kind: 'style', s: fxAdd(o.plus) }; fxRender(); draw(); }; r.append(p); }
    if (o.menu) r.oncontextmenu = ev => { ev.preventDefault(); const m = o.menu(); if (m.length) openPop(m, ev.clientX, ev.clientY, false, 'fxRowMenu'); };
    box.append(r);
    return r;
  };
  const sh = fxWin.shown || {};
  if (t.kind !== 'brush') {
    if (l) { cat('blend', 'Blending'); row('Blending Options', { word: 'blend', shown: sh.kind === 'blend', show: () => { fxWin.shown = { kind: 'blend' }; fxRender(); } }); }
    for (const [cid, cname, types] of FX_CATS) {
      cat(cid, cname);
      for (const type of types) {
        const all = list.filter(s => s.type === type), rows = all.length ? all : [null];
        rows.forEach((s, i) => {
          const label = FX_NAMES[type] + (all.length > 1 ? ' ' + (i + 1) : '');
          row(label, { word: type, check: !!(s && s.on !== false), on: !!(s && s.on !== false), shown: sh.kind === 'style' && !!s && sh.s === s, plus: TGLayerFx.MULTI.has(type) && s && i === rows.length - 1 ? type : null,
            toggle: v => { if (s) s.on = v; else fxWin.shown = { kind: 'style', s: fxAdd(type) }; },
            show: () => { fxWin.shown = { kind: 'style', s: s || fxAdd(type) }; fxTouch(); fxRender(); draw(); },
            menu: () => (s ? [{ label: 'Remove ' + label, run: () => { fxTouch(); const a = fxList(true); a.splice(a.indexOf(s), 1); fxWin.shown = l ? { kind: 'blend' } : null; fxRender(); draw(); } }] : []) });
          if (type === 'bevel' && s) for (const sub of ['contour', 'texture']) {
            const make = () => (sub === 'contour' ? { curve: 'cone', range: 0.5 } : { pattern: 'noise', scale: 1, depth: 1, invert: false });
            row(sub === 'contour' ? 'Contour' : 'Texture', { word: sub, sub: true, check: !!s[sub], on: !!s[sub], shown: sh.kind === 'sub' && sh.key === sub,
              toggle: v => { s[sub] = v ? make() : null; fxWin.shown = v ? { kind: 'sub', s, key: sub } : { kind: 'style', s }; },
              show: () => { if (!s[sub]) s[sub] = make(); fxWin.shown = { kind: 'sub', s, key: sub }; fxTouch(); fxRender(); draw(); } });
          }
        });
      }
    }
    if (t.kind === 'typeface') volFxRow(cat, row, sh);
    if (l && typeof fxDepthRows === 'function') { fxDepthRows(cat, row, sh, l); fxPicRows(cat, row, sh, l); }      // (Depth Map, Picture: app-depthfx.js)
    if (l) {                                          // (on both tabs: picking one shows the Layer tab, where they belong)
      const items = PROC_ITEMS.filter(it => (!it.only || it.only(l)) && !FX_ITEM_ELSEWHERE.includes(it.key));
      const groups = FX_ITEM_CATS.map(([cid, cname, keys]) => [cid, cname, items.filter(it => keys.includes(it.key))]);
      const rest = items.filter(it => !FX_ITEM_CATS.some(g => g[2].includes(it.key)));
      if (rest.length) groups.push(['typegen', 'Typegen', rest]);
      for (const [cid, cname, its] of groups) {
        if (!its.length) continue;
        cat(cid, cname);
        for (const it of its) row(it.name, { word: it.key, check: it.has(l) && it.on(l), on: it.has(l) && it.on(l), shown: sh.kind === 'item' && sh.key === it.key,
          toggle: v => { if (!it.has(l)) it.add(l); else it.set(l, v); fxWin.scope = 'layer'; fxWin.shown = { kind: 'item', key: it.key }; },
          show: () => { if (!it.has(l)) it.add(l); fxWin.scope = 'layer'; fxWin.shown = { kind: 'item', key: it.key }; fxTouch(); fxRender(); draw(); },
          menu: () => (it.has(l) ? [{ label: 'Remove ' + it.name, run: () => { fxTouch(); if (it.drop) it.drop(l); else delete l[it.key]; fxWin.shown = { kind: 'blend' }; fxRender(); draw(); } }] : []) });
      }
    }
  }
  if (typeof fxBrushRow === 'function') fxBrushRow(cat, row, sh);
  for (const c of nav.querySelectorAll('.fxdlg-cat')) { const n = c.querySelectorAll('.fxdlg-row.on').length; c.querySelector('.fxdlg-count').textContent = n ? String(n) : ''; }
  // the search box: filters the rows as you type (categories open while a search is on); Enter shows the first match, Esc clears
  const q = fxEl('input', { type: 'search', className: 'fxdlg-search', placeholder: 'Search effects', value: fxWin.q, spellcheck: false, title: 'Find an effect by name or by what it does (Ctrl F)' });
  q.setAttribute('aria-label', 'Search effects');
  q.oninput = () => { fxWin.q = q.value; fxFilter(nav); };
  q.onkeydown = e => {
    if (e.key === 'Escape' && q.value) { e.preventDefault(); e.stopPropagation(); q.value = fxWin.q = ''; fxFilter(nav); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const r = [...nav.querySelectorAll('.fxdlg-row')].find(x => !x.hidden); if (r) r.querySelector('.fxdlg-name').click(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); const r = [...nav.querySelectorAll('.fxdlg-row')].find(x => !x.hidden); if (r) r.querySelector('.fxdlg-name').focus(); }
  };
  const hadFocus = !!(document.activeElement && document.activeElement.classList.contains('fxdlg-search'));
  const side = fxEl('div', { className: 'fxdlg-side' }, fxEl('div', { className: 'fxdlg-find' }, q), nav);
  const pane = fxEl('div', { className: 'fxdlg-pane' });
  if (sh.kind === 'blend' && l) pane.append(fxEl('h4', { textContent: 'Blending Options' }), ...fxBlendRows(l));
  else if (sh.kind === 'style' && sh.s) pane.append(fxEl('h4', { textContent: FX_NAMES[sh.s.type] }), ...withStart(sh.s, () => TGLayerFx.make(sh.s.type), () => fxRows(sh.s, FX_FIELDS[sh.s.type])));
  else if (sh.kind === 'sub' && sh.s && sh.s[sh.key]) pane.append(fxEl('h4', { textContent: sh.key === 'contour' ? 'Contour' : 'Texture' }), ...fxRows(sh.s[sh.key], FX_FIELDS[sh.key], sh.s));
  else if (sh.kind === 'item' && l) { const it = PROC_ITEMS.find(q => q.key === sh.key); if (it && it.has(l)) pane.append(fxEl('h4', { textContent: it.name }), ...withModifierFields(() => procSettings(it.key, l)), ...(it.key === 'lightFrom' ? [fxLightNote(l)] : [])); }
  else if ((sh.kind === 'depth' || sh.kind === 'dpane') && l && typeof fxDepthPane === 'function') fxDepthPane(pane, l, sh);
  else if (sh.kind === 'picture' && l) fxPicPane(pane, l);
  else if (sh.kind === 'volume') withModifierFields(() => volFxPane(pane));
  else if (sh.kind === 'brush' && typeof fxBrushPane === 'function') fxBrushPane(pane);
  if (!pane.childNodes.length) pane.append(fxEl('div', { className: 'fxdlg-none', textContent: 'Tick an effect on the left to add it. Its settings show here.' }));
  const ok = fxEl('button', { type: 'button', className: 'primary', textContent: 'OK', title: 'Keep the changes (Enter)' }); ok.onclick = () => closeFx(true);
  const cancel = fxEl('button', { type: 'button', textContent: 'Cancel', title: 'Put everything back as it was (Esc)' }); cancel.onclick = () => closeFx(false);
  const pv = fxEl('input', { type: 'checkbox', checked: fxWin.preview }); pv.onchange = e => { e.stopPropagation(); fxPreview(pv.checked); };
  const foot = fxEl('div', { className: 'fxdlg-foot' }, fxEl('label', { className: 'fxdlg-pv' }, pv, ' Preview'), cancel, ok);
  const old = fxDlg.querySelector('.fxdlg-nav'), navTop = old ? old.scrollTop : 0;
  fxDlg.replaceChildren(head, fxEl('div', { className: 'fxdlg-body' + (fxWin.preview ? '' : ' pvoff') }, side, fxEl('div', { className: 'fxdlg-right' }, pane, foot)));
  fxFilter(nav); nav.scrollTop = navTop;
  if (hadFocus) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}
// every word typed must be found in a row's name or its words; Contour / Texture show with their Bevel, and bring it along
function fxFilter(nav) {
  const words = (fxWin.q || '').toLowerCase().split(/\s+/).filter(Boolean), rows = [...nav.querySelectorAll('.fxdlg-row')];
  nav.classList.toggle('searching', words.length > 0);
  let main = null;
  for (const r of rows) {
    const hit = words.every(w => r.dataset.q.includes(w));
    if (!r.classList.contains('sub')) { main = r; r.hidden = !hit; continue; }
    if (hit && main) main.hidden = false;
    r.hidden = !(hit || (main && !main.hidden));
  }
  for (const c of nav.querySelectorAll('.fxdlg-cat')) c.hidden = words.length > 0 && !c.querySelector('.fxdlg-row:not([hidden])');
  const none = nav.querySelector('.fxdlg-none'), empty = words.length > 0 && !rows.some(r => !r.hidden);
  if (empty && !none) nav.append(fxEl('div', { className: 'fxdlg-none', textContent: 'No effect matches' }));
  else if (!empty && none) none.remove();
}
// one control row per field; s: the object edited; owner: the style a sub-object (contour, texture) belongs to
function fxRows(s, fields, owner) {
  const out = [], live = () => { fxRev++; draw(); }, st = owner || s;
  const light = () => (st.global ? (font.design.light = TGLayerFx.cleanLight(font.design.light)) : st);
  for (const [k, kind, label] of fields) {
    if (kind === 'light' || kind === 'angle') {      // angle (and altitude): the project's global light when ticked
      if ('global' in st) out.push(pToggle('light', 'Use global light: one angle for every style that ticks this', () => !!st.global, v => { st.global = v; }));
      out.push(pSlider('turns', 'Angle', -180, 180, 1, () => Math.round(light().angle), v => { light().angle = v; live(); }, v => v + '°'));
      if (kind === 'light') out.push(pSlider('leading', 'Altitude', 0, 90, 1, () => Math.round(light().altitude), v => { light().altitude = v; live(); }, v => v + '°'));
    } else if (Array.isArray(kind)) {
      const opts = []; for (let i = 0; i < kind.length; i += 2) opts.push([kind[i], kind[i + 1]]);
      out.push(pSelect('look', label, opts, () => s[k], v => { s[k] = v; }));
    } else if (kind === 'blend') out.push(pSelect('blend', label, FX_BLENDS, () => s[k], v => { s[k] = v; }));
    else if (kind === 'color') { if (!(k === 'color' && (s.fill === 'gradient' || (s.gradient && s.type !== 'stroke')))) out.push(pRow('colour', label, pColor(() => s[k], v => { s[k] = v; live(); }, label))); }
    else if (kind === 'bool') out.push(pToggle('fx', label, () => !!s[k], v => { s[k] = v; }));
    else if (kind === 'pct') out.push(pSlider('opacity', label, 0, 100, 1, () => Math.round(s[k] * 100), v => { s[k] = v / 100; live(); }, v => v + '%'));
    else if (kind === 'pct10' || kind === 'pct10s') out.push(pSlider('opacity', label, kind === 'pct10s' ? -1000 : 1, 1000, 1, () => Math.round(s[k] * 100), v => { s[k] = v / 100; live(); }, v => v + '%'));
    else if (kind === 'len') {      // (the slider to 150 px, a typed value to 270: what TGLayerFx keeps)
      const row = pSlider('width', label, 0, s[k] > 5 ? 9 : 5, 0.01, () => s[k], v => { s[k] = v; live(); }, pxOf);
      row.querySelector('input').dataset.scrubMost = 9;
      out.push(row);
    }
    else if (kind === 'deg') out.push(pSlider('turns', label, -180, 180, 1, () => Math.round(s[k]), v => { s[k] = v; live(); }, v => v + '°'));
    else if (kind === 'scale') out.push(pSlider('size', label, 10, 1000, 1, () => Math.round(s[k] * 100), v => { s[k] = v / 100; live(); }, v => v + '%'));
    else if (kind === 'pattern') out.push(pSelect('repeat', label, fxPatternChoices(), () => s[k], v => { s[k] = v; }));
    else if (kind === 'patcolor') { if (patOwn(s.pattern)) out.push(pRow('colour', label, pColor(() => patColors(s)[k === 'back' ? 1 : 0], v => { s[k] = v; live(); }, k === 'back' ? 'Colour behind the pattern’s marks' : 'Colour of the pattern’s marks'))); }      // (a built-in one: a picture has its own)
    else if (kind === 'gradient') {
      if (s.type === 'stroke' && s.fill !== 'gradient') continue;
      const optional = s.type !== 'gradientOverlay' && s.type !== 'stroke';      // (glows: a colour or a gradient)
      if (optional) out.push(pToggle('fx', 'Gradient instead of a colour', () => !!s.gradient, v => { s.gradient = v ? { stops: [[0, s.color || '#ffffff'], [1, '#000000']] } : null; }));
      if (!s.gradient) { if (optional) continue; s.gradient = { stops: [[0, '#000000'], [1, '#ffffff']] }; }
      const g = s.gradient, a = g.stops[0], b = g.stops[g.stops.length - 1];
      out.push(pRow('fx', label, pColor(() => a[1], v => { a[1] = v; live(); }, 'Gradient start'), pColor(() => b[1], v => { b[1] = v; live(); }, 'Gradient end')));
    }
  }
  return out.filter(Boolean);
}
function fxBlendRows(l) {
  const live = () => { fxRev++; draw(); };
  return [pSelect('blend', 'Blend mode', BLENDS, () => l.blend || 'source-over', v => { if (v === 'source-over') delete l.blend; else l.blend = v; }),
    pSlider('opacity', 'Opacity: the layer and its styles', 0, 100, 1, () => Math.round(l.opacity * 100), v => { l.opacity = v / 100; live(); }, v => v + '%', 100),
    pSlider('opacity', 'Fill: the content only, not its styles', 0, 100, 1, () => Math.round((l.fill == null ? 1 : l.fill) * 100), v => { if (v >= 100) { delete l.fill; delete l.fillPs; } else { l.fill = v / 100; l.fillPs = true; } live(); }, v => v + '%', 100)];
}
// patterns to pick: the built-in ones and every picture in the project
function fxPatternChoices() {
  const out = Object.keys(TGLayerFx.PATTERNS).map(k => [k, k[0].toUpperCase() + k.slice(1)]);
  for (const l of font.design.layers) if (l.kind === 'media' && l.media && !out.some(o => o[0] === 'media:' + l.media.id)) out.push(['media:' + l.media.id, l.media.name || 'Picture']);
  return out;
}
// the header moves the window; its place is kept
function fxDragHeader(head) {
  head.onpointerdown = e => {
    if (e.target.closest('button')) return;
    const r = fxDlg.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    head.onpointermove = m => Object.assign(fxDlg.style, { left: clamp(m.clientX - dx, 0, innerWidth - 80) + 'px', top: clamp(m.clientY - dy, 0, innerHeight - 40) + 'px', margin: '0' });
    head.onpointerup = () => { head.onpointermove = head.onpointerup = null; const b = fxDlg.getBoundingClientRect(); try { localStorage.setItem('typegen.fxdlg', JSON.stringify({ ...(fxPos() || {}), x: Math.round(b.left), y: Math.round(b.top) })); } catch (er) { /* storage off */ } };
  };
}
const fxFocus = dialogKeys(fxDlg);          // (app-ui.js)
fxDlg.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); const q = fxDlg.querySelector('.fxdlg-search'); if (q) { q.focus(); q.select(); } return; }
  if (e.target.matches('input[type=text], input[type=number], textarea')) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFx(false); }
  else if (e.key === 'Enter' && !e.target.matches('button, select')) { e.preventDefault(); closeFx(true); }
});
// … and with the focus anywhere else (after a press on the canvas, or when the window opened from a menu that has gone): Esc and
// Enter are still this window's, unless a menu, a modifier's own window or a field is what they belong to
addEventListener('keydown', e => {
  if ((e.key !== 'Escape' && e.key !== 'Enter') || !fxWin || !fxDlg.open || fxDlg.contains(e.target) || !pop.hidden || stkOpen || stkLibEl || drag || !$('#help').hidden) return;
  if (e.target.closest?.('input, select, textarea, [contenteditable="true"]' + (e.key === 'Enter' ? ', button' : '')) || document.querySelector('dialog[open]:not(#fxDlg)')) return;
  e.preventDefault(); e.stopPropagation(); closeFx(e.key === 'Enter');
}, true);
// the corner grip resizes the window; its size is kept with its place
new ResizeObserver(() => {
  if (!fxWin || !fxDlg.open || !fxDlg.style.width || (fxDlg.style.width === FX_NARROW && !fxDlg.style.height)) return;
  // (its layout size, not getBoundingClientRect: that is of the opening animation, a little smaller, and each opening shrank it)
  try { localStorage.setItem('typegen.fxdlg', JSON.stringify({ x: fxDlg.offsetLeft, y: fxDlg.offsetTop, ...(fxPos() || {}), w: fxDlg.offsetWidth, h: fxDlg.offsetHeight })); } catch (er) { /* storage off */ }
}).observe(fxDlg);
fxDlg.addEventListener('cancel', e => { e.preventDefault(); closeFx(false); });
// a select or a switch in the pane changed what it should show: draw it again (sliders redraw the canvas themselves)
fxDlg.addEventListener('change', e => { if (e.target.closest('.fxdlg-pane') && e.target.matches('select, input[type=checkbox]')) { fxTouch(); setTimeout(() => { fxRender(); draw(); }); } });
fxDlg.addEventListener('click', e => { if (e.target.closest('.fxdlg-pane .ly-tog')) { fxTouch(); setTimeout(() => { fxRender(); draw(); }); } });
// On the canvas, while a Drop Shadow or Inner Shadow is shown: drag to set its angle and distance (Photoshop's)
addEventListener('pointerdown', e => {
  if (!fxWin || !fxWin.preview || !fxWin.shown || fxWin.shown.kind !== 'style' || !['dropShadow', 'innerShadow'].includes(fxWin.shown.s.type) || e.target !== $('#cv')) return;
  e.preventDefault(); e.stopPropagation();
  const s = fxWin.shown.s, x0 = e.clientX, y0 = e.clientY, [sx, sy] = fxShadowXY(s);
  const move = m => { fxTouch(); fxSetShadowXY(s, sx + (m.clientX - x0) / view.z, sy + (m.clientY - y0) / view.z); draw(); };
  const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); fxRender(); };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
}, true);

/* ----- the Brush group: the brush in hand's Processor nodes (processor.js), session only ----- */
const fxBrushSnap = () => { const id = brushId(); return JSON.stringify(id ? { id, list: BR.processorOf(id) } : null); };
function fxBrushRestore(s) {
  if (fxBrushSnap() === s) return;      // (the Processor was not touched: Cancel and Preview made every drawing be traced again, seconds with a slow brush)
  const o = JSON.parse(s);
  if (o) BR.setProcessor(o.id, o.list);
  processor.render(); cache.clear(); fontChanged();
}
function fxBrushRow(cat, row, sh) {
  const id = brushId(), b = id && font.brushes.find(x => x.id === id), n = id ? BR.processorOf(id).length : 0;
  cat('brush', 'Brush · this session');
  row('Brush processor' + (n ? ' (' + n + ')' : ''), { word: 'brush', on: n > 0, shown: sh.kind === 'brush', show: () => { fxWin.shown = { kind: 'brush' }; fxRender(); } }).title = b ? 'Temporary nodes on "' + b.name + '": never saved, the brush itself never changes' : 'Pick a node brush first (hold B)';
}
function fxBrushPane(pane) {
  pane.append(fxEl('h4', { textContent: 'Brush processor' }), processor.host);
  processor.render();
}
// the window shows what the Processor changed (its list and the count beside "Brush processor")
processor.host.addEventListener('click', () => setTimeout(() => { if (fxWin && fxWin.shown && fxWin.shown.kind === 'brush') { const r = [...fxDlg.querySelectorAll('.fxdlg-name')].find(e => /^Brush processor/.test(e.textContent)); const n = brushId() ? BR.processorOf(brushId()).length : 0; if (r) r.textContent = 'Brush processor' + (n ? ' (' + n + ')' : ''); } }));
processor.host.addEventListener('change', () => setTimeout(() => { if (fxWin) fxRender(); }));

/* ----- what the keys open: the thing under the pointer ----- */
const fxHitCtx = document.createElement('canvas').getContext('2d');
// the top visible layer whose own pixels are at p (units): a box layer by its outline, a drawing by its ink
function fxLayerAt(p) {
  const ls = font.design.layers;
  for (let i = ls.length - 1; i >= 0; i--) {
    const l = ls[i];
    if (!l.visible) continue;
    if (isBox(l)) { if (inOutline(l, p.x, p.y)) return l; continue; }
    const bb = inkBounds(l);
    if (bb && p.x >= bb[0] && p.x <= bb[2] && p.y >= bb[1] && p.y <= bb[3] && fxHitCtx.isPointInPath(layerPath(l).p, p.x, p.y)) return l;
  }
  return null;
}
// F: what is under the pointer (x, y: client px). shift: Shift F, the selected layer wherever the pointer is, as the menus' Layer
// Style… (which name that key). -> a target for openFx, or null
function fxTargetAt(x, y, shift) {
  if (shift) {
    if (!designing()) return null;
    if (msIds().length > 1) { toast('Select one layer to give it a Layer Style'); return null; }
    return { kind: 'layer', layer: currentLayer() };
  }
  const el = (cmdOver && cmdOver.isConnected ? cmdOver : null) || document.elementFromPoint(x, y);
  const near = sel => !!(el && el.closest && el.closest(sel));
  const row = el && el.closest && el.closest('#layerList .ly-row');
  if (row) { const l = layerById(row.dataset.id); return l ? { kind: 'layer', layer: l } : null; }
  if (near('#glyphList, #strip, #previewStrip, #p-preview')) return { kind: 'typeface' };
  if (!designing()) return { kind: 'typeface' };      // (Font and Lettering: the typeface)
  if (near('#cv')) {
    const r = $('#cv').getBoundingClientRect(), l = fxLayerAt({ x: (x - r.left - view.x) / view.z, y: (y - r.top - view.y) / view.z });
    if (l) return { kind: l.kind === 'media' ? 'layer' : 'element', layer: l };      // (a picture has no parts: its layer)
  }
  return { kind: 'layer', layer: currentLayer() };      // (nothing under it: the layer in hand)
}
// an element with styles of its own shows a faint outline under the pointer (design mode)
const fxHoverBox = Object.assign(document.createElement('div'), { className: 'fx-hover' });
document.body.append(fxHoverBox);
fxHoverBox.hidden = true;
addEventListener('pointermove', e => {
  if (!designing() || e.target !== $('#cv') || e.buttons) { fxHoverBox.hidden = true; return; }
  const r = $('#cv').getBoundingClientRect(), p = { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z };
  const l = fxLayerAt(p), on = l && layerFx(l).element.some(s => s.on !== false);
  if (!on) { fxHoverBox.hidden = true; return; }
  const bb = isBox(l) ? quadBounds(l) : inkBounds(l);
  if (!bb) { fxHoverBox.hidden = true; return; }
  Object.assign(fxHoverBox.style, { left: r.left + view.x + bb[0] * view.z + 'px', top: r.top + view.y + bb[1] * view.z + 'px', width: (bb[2] - bb[0]) * view.z + 'px', height: (bb[3] - bb[1]) * view.z + 'px' });
  fxHoverBox.hidden = false;
}, { passive: true });

/* ----- the typeface's styles on glyphs drawn as type: the preview strip, the glyph editor, Lettering's word ----- */
// paintRun(g) draws the run (with c's transform); key: what the run is (text, glyph), so a kept result is used only for the same run
function typefaceFxPaint(c, paintRun, forExport, key = '') {
  if (!fontFxOn()) { paintRun(c); return; }
  fxPaint(c, FX_TYPEFACE, forExport, ['typeface'], g => { paintRun(g); }, 1, 1, '|' + key);
}

/* ----- exports: how far the styles reach past the drawing (units), so a PNG / SVG leaves room for them ----- */
function fxReachAll() {
  let r = 0;
  for (const l of font.design.layers) if (l.visible) for (const a of fxLists(l, ['typeface', 'element', 'layer'])) r = Math.max(r, a.length === 1 && a[0].type === 'volume' ? fxListReach(a, FX_TYPEFACE) / 2 : TGLayerFx.reach(a));
  return r * 2 + Math.max(0, ...font.design.layers.map(l => (l.visible ? fxStackReach(l) : 0)));      // (element and layer styles can both reach out, one after the other)
}

/* ----- Copy / Paste Layer Style (Photoshop's): a layer's effects on others ----- */
// all that Properties › Effects lists: Layer Style, the modifiers, fill opacity and Typegen's own effects
const STYLE_KEYS = ['fx', 'fill', 'fillPs', 'adj', 'material', 'growth'];
let styleClip = null;
const styleHas = l => fxOn(l) || STYLE_KEYS.some(k => k !== 'fx' && l[k] !== undefined);
function styleCopy(l) {
  styleClip = JSON.stringify(Object.fromEntries(STYLE_KEYS.filter(k => l[k] !== undefined).map(k => [k, l[k]])));
  toast(`Copied the effects of “${l.name}”: select another layer, then Paste Layer Style`);
}
function stylePaste(ls) {
  const to = ls.filter(l => !l.locked && !l.adjust);
  if (!styleClip || !to.length) return toast(styleClip ? 'Unlock the layer first' : 'Copy a layer’s style first');
  checkpoint();
  for (const l of to) {
    for (const k of STYLE_KEYS) delete l[k];
    Object.assign(l, JSON.parse(styleClip));
    for (const s of (l.fx && l.fx.stack) || []) if (s.type === 'path3d' && s.v && s.v.layer === String(l.id)) s.v.layer = '';      // (on the drawing it follows: "This layer")
  }
  renderLayers(); draw(); scheduleSave();
  toast(to.length === 1 ? `“${to[0].name}” has the same effects now` : `${to.length} layers have the same effects now`);
}
const styleRows = ls => [ls.length === 1 && { label: 'Copy Layer Style', disabled: !styleHas(ls[0]), why: 'This layer has no effects', run: () => styleCopy(ls[0]) },
  { label: 'Paste Layer Style', disabled: !styleClip, why: 'Copy a layer’s style first', run: () => stylePaste(ls) }].filter(Boolean);
