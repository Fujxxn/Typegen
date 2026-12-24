/* Typegen app: vector shapes, fills and strokes, fill layers and the Gradient tool (design mode).
   A vector shape is a box layer (kind 'vec'): l.vec = a rectangle with real corner radii, an ellipse, a line or a free path
   (vecshape.js), beside the live shapes of app-shapes.js (polygons and stars). Both kinds take l.paint (a gradient, a pattern or
   none: paint.js; without one they are their colour, l.color) and l.stroke ({ on, w, align, cap, join, miter, dash, off, opacity,
   color, paint }, units).
   Tools, in the Shape layer tool's list (U that one, Shift U steps): Rectangle, Ellipse, Line; the Gradient tool (Shift G) beside the
   Paint bucket: a drag on a shape lays its gradient, on anything else a new gradient fill layer; on the selected one the line,
   its ends and stops are dragged. Corner dots inside a selected rectangle (drag: all, Alt: that one).
   Points: the Edit points and Pen tools get a stand-in drawing (vecInk, through design mode's `ink` hook) holding the shape's outline;
   vecInkSync writes back what they did. A rectangle, an ellipse or a live shape (Edit points) is a path from the first edit on.
   Fill layers (Layer › New fill layer) are rectangles the size of the artboard. Properties › Shape: corners, fill, stroke.
   Photoshop's shapes open as these (psd-map.js).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Spec: docs/superpowers/specs/2026-11-25-shapes-fills-design.md. Checks: node --test _test/vecshape.test.js _test/paint.test.js,
   node _test/regress/ui.js vector */
'use strict';

/* ---------------- fill and stroke: both kinds of shape ---------------- */
const STROKE_DEF = { on: true, w: 2 / 30, align: 'center', cap: 'butt', join: 'miter', miter: 10, dash: [], off: 0, opacity: 1, color: '#000000' };
function strokeClean(s) {
  if (!s || typeof s !== 'object') return undefined;
  const n = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null ? clamp(+v, lo, hi) : d), one = (v, list, d) => (list.includes(v) ? v : d), p = TGPaint.clean(s.paint);
  const out = { on: s.on !== false, w: n(s.w, 0, 200, STROKE_DEF.w), align: one(s.align, ['inside', 'center', 'outside'], 'center'), cap: one(s.cap, ['butt', 'round', 'square'], 'butt'), join: one(s.join, ['miter', 'round', 'bevel'], 'miter'), miter: n(s.miter, 1, 100, 10),
    dash: (Array.isArray(s.dash) ? s.dash : []).slice(0, 6).map(v => n(v, 0, 1000, 0)), off: n(s.off, -1000, 1000, 0), opacity: n(s.opacity, 0, 1, 1), color: isHex(s.color) ? s.color : '#000000' };
  if (out.dash.length && !out.dash.some(v => v > 0)) out.dash = [];
  if (p) out.paint = p;
  return out;
}
defineLook('paint', { raster: 'bake', clean: TGPaint.clean });
defineLook('stroke', { raster: 'bake', clean: strokeClean });
const strokeOn = l => !!(l.stroke && l.stroke.on && l.stroke.w > 0 && l.stroke.opacity > 0);
// units the stroke reaches past the outline
const strokeReach = l => (strokeOn(l) ? l.stroke.w * { inside: 0, center: 0.5, outside: 1 }[l.stroke.align] * (l.stroke.cap === 'square' ? 1.42 : 1) * (l.stroke.join === 'miter' ? shapeMiter(l) : 1) : 0);
// how far its sharpest corner’s tip goes (half widths); kept with its geometry
function shapeMiter(l) {
  const g = l.kind === 'vec' ? vecGeom(l) : l.kind === 'shape' ? shpGeom(l) : null;
  if (!g) return 1;
  if (!g.miter || g.miter[0] !== l.stroke.miter) g.miter = [l.stroke.miter, TGVec.miter(l.kind === 'vec' ? g.parts.flatMap(p => p.subs) : [g.cs.outer, g.cs.inner].filter(Boolean).map(c => ({ closed: true, pts: c.map(p => [p[0], p[1], p[0], p[1], p[0], p[1]]) })), l.stroke.miter)];
  return g.miter[1];
}
const strokeReachAll = () => font.design.layers.reduce((m, l) => (l.visible && l.stroke ? Math.max(m, strokeReach(l)) : m), 0);
const VEC_COLOR = '#e86a4a', vecColor = l => l.color || (l.kind === 'shape' ? SHP_COLOR : VEC_COLOR);
// a pattern's tile on a canvas: Layer Style's own, or a picture of the project
const vecTiles = new Map();
// in the paint's own two colours where it has them (p.color, p.back; none: the pattern's greys)
const patGreys = new Map();              // name -> the darkest and lightest grey in it
const patOwn = name => !name.startsWith('media:') && Object.prototype.hasOwnProperty.call(TGLayerFx.PATTERNS, name);
function patGrey(name) {
  if (!patGreys.has(name)) { let lo = 255, hi = 0; const d = TGLayerFx.PATTERNS[name].data; for (let i = 0; i < d.length; i += 4) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; } patGreys.set(name, [lo, hi]); }
  return patGreys.get(name);
}
const patColors = p => { const g = patGrey(p.pattern).map(v => rgbToHex(v, v, v)); return [p.color || g[0], p.back || g[1]]; };
function vecTile(name, pt) {
  if (pt && (pt.color || pt.back) && patOwn(name)) return patTile(name, ...patColors(pt));
  if (name.startsWith('media:')) { const f = mediaFrame({ kind: 'media', media: { id: name.slice(6) }, paused: true }); return f || null; }
  if (!vecTiles.has(name)) {
    const p = Object.prototype.hasOwnProperty.call(TGLayerFx.PATTERNS, name) && TGLayerFx.PATTERNS[name];
    let c = null;
    if (p) { c = document.createElement('canvas'); c.width = p.w; c.height = p.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.data), p.w, p.h), 0, 0); }
    vecTiles.set(name, c);
  }
  return vecTiles.get(name);
}
function patTile(name, ink, back) {
  const key = name + ink + back;
  if (!vecTiles.has(key)) {
    if (vecTiles.size > 60) vecTiles.clear();      // (a colour being dragged makes one a move)
    const p = TGLayerFx.PATTERNS[name], [lo, hi] = patGrey(name), a = hexToRgb(ink), b = back === 'none' ? null : hexToRgb(back), d = new Uint8ClampedArray(p.data.length);
    for (let i = 0; i < d.length; i += 4) { const t = (p.data[i] - lo) / (hi - lo || 1); for (let c = 0; c < 3; c++) d[i + c] = b ? a[c] + (b[c] - a[c]) * t : a[c]; d[i + 3] = b ? 255 : 255 * (1 - t); }
    const c = document.createElement('canvas'); c.width = p.w; c.height = p.h; c.getContext('2d').putImageData(new ImageData(d, p.w, p.h), 0, 0);
    vecTiles.set(key, c);
  }
  return vecTiles.get(key);
}
// what a fill style is for paint p (or the colour) over the box b
const vecStyle = (c, p, color, b) => (p ? (p.kind === 'none' ? null : TGPaint.style(c, p, b, vecTile) || (p.kind === 'pattern' ? 'rgba(128,128,128,0.35)' : color)) : color);
function vecFill(c, style, path, rule = 'evenodd') {
  if (!style) return;
  c.fillStyle = style; c.fill(path, rule);
}
// the stroke s along path (closed: it has an inside); b: the box its gradient runs over
function vecStroke(c, s, path, b, closed = true) {
  c.save();
  c.globalAlpha *= s.opacity;
  const in2 = closed && s.align !== 'center';
  if (in2) {
    if (s.align === 'inside') c.clip(path, 'evenodd');
    else { const big = new Path2D(), m = Math.max(b.w, b.h) + s.w * 100 + 10; big.rect(b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m); big.addPath(path); c.clip(big, 'evenodd'); }
  }
  c.lineWidth = s.w * (in2 ? 2 : 1); c.lineCap = s.cap; c.lineJoin = s.join; c.miterLimit = s.miter;
  if (s.dash.length) { c.setLineDash(s.dash.map(d => d * s.w)); c.lineDashOffset = s.off * s.w; }
  const st = vecStyle(c, s.paint, s.color, b);
  if (st) { c.strokeStyle = st; c.stroke(path); }
  c.restore();
}

/* ---------------- the kind ---------------- */
const vecKept = new Map();
function vecGeom(l) {
  const key = [l.x, l.y, l.w, l.h, JSON.stringify(l.vec)].join('|'), e = vecKept.get(l.id);
  if (e && e.key === key) return e;
  const parts = TGVec.parts(l.vec, l).map(p => { const d = TGVec.d(p); return { op: p.op, d, path: new Path2D(d), subs: p.subs, box: TGVec.bounds(p.subs), closed: p.subs.some(s => s.closed) }; }), g = { key, parts, d: parts.map(p => p.d).join(''), open: parts.every(p => !p.closed), simple: parts.length === 1 && parts[0].op === 'add' };
  vecKept.set(l.id, g);
  if (vecKept.size > 600) vecKept.delete(vecKept.keys().next().value);
  return g;
}
const vecBox = l => ({ x: l.x, y: l.y, w: l.w, h: l.h });
// do its parts touch one another, or cut one another (then it is one outline, not several)
function vecJoined(g) {
  if (g.joined === undefined) g.joined = g.parts.length > 1 && (g.parts.some(p => p.op !== 'add') || g.parts.some((p, i) => g.parts.some((q, k) => k > i && p.box && q.box && p.box[0] < q.box[2] && q.box[0] < p.box[2] && p.box[1] < q.box[3] && q.box[1] < p.box[3])));
  return g.joined;
}
// the outline of the parts put together, traced (for its stroke), or null
function vecUnion(g, l) {
  if (g.union === undefined) {
    const m = 0.2, w = l.w + 2 * m, h = l.h + 2 * m, k = Math.min(240, Math.sqrt(4e6 / (w * h))), c = document.createElement('canvas');
    c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    const q = c.getContext('2d', { willReadFrequently: true });
    q.setTransform(k, 0, 0, k, -(l.x - m) * k, -(l.y - m) * k);
    vecMask(q, g, l);
    const px = q.getImageData(0, 0, c.width, c.height).data, a = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3];
    const paths = TGGrowth.outline(a, c.width, c.height, { x0: l.x - m, y0: l.y - m, ppu: k }).filter(p => p.nodes.length > 2), d = paths.map(p => TGVec.d({ subs: [{ closed: true, pts: p.nodes.map(n => [n.ix, n.iy, n.x, n.y, n.ox, n.oy]) }] })).join('');
    g.union = d ? new Path2D(d) : null;
  }
  return g.union;
}
// its parts put together, as a mask on S (a scratch context with c's transform)
function vecMask(S, g, l) {
  S.fillStyle = '#000';
  if (g.parts[0] && g.parts[0].op === 'subtract') S.fillRect(l.x, l.y, l.w, l.h);
  for (const p of g.parts) { S.globalCompositeOperation = { subtract: 'destination-out', intersect: 'destination-in', exclude: 'xor' }[p.op] || 'source-over'; S.fill(p.path, 'evenodd'); }
  S.globalCompositeOperation = 'source-over';
}
function vecPaintOn(c, l) {
  const g = vecGeom(l), b = vecBox(l), line = l.vec.t === 'line', mi = line ? null : matImage(l), gr = line ? null : growResult(l), style = line ? null : vecStyle(c, l.paint, vecColor(l), b);
  if (mi) paintMat(c, mi);
  else if (style || (gr && gr.add)) growFill(c, gr, () => {
    if (!style) { /* grown parts only */ }
    else if (g.simple || (!vecJoined(g) && !l.paint) || (g.parts.every(p => p.op === 'add') && !l.paint)) for (const p of g.parts) vecFill(c, style, p.path);
    else {
      const S = scratchFor(c, 6);
      vecMask(S, g, l);
      S.globalCompositeOperation = 'source-in';
      const r = strokeReach(l) + 1;
      S.fillStyle = vecStyle(S, l.paint, vecColor(l), b); S.fillRect(b.x - r, b.y - r, b.w + 2 * r, b.h + 2 * r);
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(S.canvas, 0, 0); c.restore();
    }
    if (gr && gr.add) vecFill(c, style || vecColor(l), gr.add, 'nonzero');
  });
  if (!strokeOn(l)) return;
  const one = vecJoined(g) && vecUnion(g, l);
  if (one) vecStroke(c, l.stroke, one, b, true);
  else for (const p of g.parts) vecStroke(c, l.stroke, p.path, b, p.closed);
}
// with the layer's plain shadow or old outline, or see-through with a stroke over its fill: painted whole first
function vecFlip(l, c) {      // (mirrored: a live shape too, whose tail and wavy edge did not turn round)
  if (l.flipX || l.flipY) { const x = l.x + l.w / 2, y = l.y + l.h / 2; c.translate(x, y); c.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1); c.translate(-x, -y); }
}
function vecPaint(l, c, { noLayerFx, sh, shadowOn }) {
  vecFlip(l, c);
  const ol = noLayerFx ? null : layerOutline(l), many = strokeOn(l) || vecGeom(l).parts.length > 1;
  if (ol && ol.on) { if (sh.on) shadowOn(); c.lineWidth = ol.width * 2; c.lineJoin = 'round'; c.strokeStyle = ol.color; for (const p of vecGeom(l).parts) c.stroke(p.path); c.shadowColor = 'transparent'; }
  shapeWhole(c, many && (c.globalAlpha < 1 || (sh.on && !(ol && ol.on))), sh.on && !(ol && ol.on) ? shadowOn : null, g => vecPaintOn(g, l));
}
// paint(g), on a scratch first when whole: then it fades and casts its shadow as one
function shapeWhole(c, whole, shadowOn, paint) {
  if (!whole) { if (shadowOn) shadowOn(); return paint(c); }
  const S = scratchFor(c, 7);
  paint(S);
  if (shadowOn) shadowOn();
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(S.canvas, 0, 0); c.restore();
}
// on a canvas the size of its box and what its stroke reaches past it (for distorted ones)
function vecImage(l, k, paint = g => vecPaintOn(g, l)) {
  const m = strokeReach(l) ? strokeReach(l) + 1 / k : 0, w = l.w + 2 * m, h = l.h + 2 * m, kk = k * Math.min(1, 4096 / Math.max(w * k, h * k, 1)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * kk)); c.height = Math.max(1, Math.round(h * kk));
  const g = c.getContext('2d');
  g.setTransform(c.width / w, 0, 0, c.height / h, -(l.x - m) * c.width / w, -(l.y - m) * c.height / h);
  paint(g);
  return { tex: c, pad: m };
}
// can it be one path in an SVG, with its fill and stroke (defs: gradients)
function vecSvgOk(l) {
  if (!shpUpright(l) || (l.material && l.material.type !== 'none')) return false;
  if (l.paint && l.paint.kind !== 'none' && !(l.paint.kind === 'gradient' && ['linear', 'radial', 'reflected'].includes(l.paint.style))) return false;
  if (strokeOn(l) && (l.stroke.align !== 'center' || (l.stroke.paint && l.stroke.paint.kind !== 'gradient') || (l.stroke.paint && !['linear', 'radial', 'reflected'].includes(l.stroke.paint.style)))) return false;
  return l.kind !== 'vec' || vecGeom(l).simple || (!vecJoined(vecGeom(l)) && !l.paint);
}
// the fill and stroke of a shape as SVG attributes (app-svg.js)
function vecSvgLook(l, defs, id) {
  const b = vecBox(l), grad = (p, k) => { const d = p && p.kind === 'gradient' && TGPaint.svg(p, b, k); if (d) defs.push(d); return d ? `url(#${k})` : null; };
  let out = `fill="${l.paint ? (l.paint.kind === 'none' ? 'none' : grad(l.paint, 'pf' + id)) : l.kind === 'vec' && l.vec.t === 'line' ? 'none' : svgEsc(vecColor(l))}"`;
  if (strokeOn(l)) { const s = l.stroke; out += ` stroke="${s.paint ? grad(s.paint, 'ps' + id) || 'none' : svgEsc(s.color)}" stroke-width="${svgN(s.w)}" stroke-linecap="${s.cap}" stroke-linejoin="${s.join}" stroke-miterlimit="${svgN(s.miter)}"${s.opacity < 1 ? ` stroke-opacity="${svgN(s.opacity)}"` : ''}${s.dash.length ? ` stroke-dasharray="${s.dash.map(d => svgN(d * s.w)).join(' ')}" stroke-dashoffset="${svgN(s.off * s.w)}"` : ''}`; }
  return out;
}
// a drawing made a vector shape in its place: the outline its brush draws, joined into one (Illustrator's Expand + Unite),
// its points the Pen's; the look (colour, styles, opacity, mask) stays. A piece in several colours (Tatreez, Wildstyle look) can't
const inkVecOk = l => isInk(l) && !l.locked && !isEmpty(l) && !(typeof tzOn === 'function' && tzOn(l)) && !(typeof wildLookOn === 'function' && wildLookOn(l));
function inkToVec(l) {
  if (!inkVecOk(l)) return null;
  const r = TGSvgIn.read(`<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" viewBox="0 0 1 1"><path d="${svgD(l)}"/></svg>`), sh = r.shapes[0];
  const u = sh && TGVec.fromUnits(TGShapeBuild.nonzero(sh.subs).map((s, i) => ({ op: 'add', closed: true, ...(i ? { same: true } : {}), pts: s.pts })));
  if (!u) { toast('Could not make a shape of it'); return null; }
  checkpoint();
  const n = { ...l, id: layerId('V'), kind: 'vec', color: l.color || '#111111', ...u.box, vec: u.v }, ls = font.design.layers;
  for (const k of ['adv', 'cells', 'strokes', 'paths', 'userMask', 'tzThreads', 'tzLook', 'wildLook', 'wildParts']) delete n[k];
  lookCopy(l, n);
  if (l.userMask) lmCarry(l, n);
  ls[ls.indexOf(l)] = n;
  for (const x of ls) for (const k of ['plane', 'behind']) if (x[k] && x[k].layer === l.id) x[k].layer = n.id;
  if (!ls.some(isInk)) ls.splice(ls.indexOf(n), 0, { ...newInkLayer(layerName('ink')), ...(n.board ? { board: n.board } : {}) });      // (a canvas keeps a drawing layer)
  if (!layerById(font.design.active)) font.design.active = ls.filter(isInk).pop().id;
  moveToolFor(); selectLayer(n.id); renderLayers(); draw(); scheduleSave();
  toast(`“${n.name}” is a vector shape now: Edit points (A) shapes it`);
  return n;
}
const inkVecRow = l => (inkVecOk(l) && !msIds().length ? [{ label: 'Convert to vector shape', run: () => inkToVec(l) }] : []);      // (beside Rasterize in the canvas, Layers and Layer menus)
const VEC_NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', path: 'Path' };
const vecName = l => (l.vec.t === 'rect' && l.vec.r.some(v => v > 0) ? 'Rounded rectangle' : VEC_NAMES[l.vec.t]);
defineKind('vec', { noun: 'Vector shape', base: 'Shape', letter: 'V', box: true,
  read: (l, { num }) => ({ vec: TGVec.clean(l.vec), x: num(l.x, 0), y: num(l.y, 0), w: Math.max(1e-3, num(l.w, 10)), h: Math.max(1e-3, num(l.h, 10)) }),
  write: l => ({ x: l.x, y: l.y, w: l.w, h: l.h, vec: l.vec }),
  copy: l => ({ vec: JSON.parse(JSON.stringify(l.vec)) }),
  paint: vecPaint,
  texture: (l, k) => vecImage(l, Math.max(k, 1)),
  thumb(l, g, k) { const was = g.lineWidth; vecPaintOn(g, strokeOn(l) ? { ...l, stroke: { ...l.stroke, w: Math.max(l.stroke.w, 1 / k) } } : l); g.lineWidth = was; return 'ok'; },
  fxKey: l => (l.paint && l.paint.kind === 'pattern' && l.paint.pattern.startsWith('media:') ? [vecTile(l.paint.pattern) ? tokenOf(vecTile(l.paint.pattern)) : 'none'] : []),
  pad: l => strokeReach(l),
  count: 'vector shape', fill: true,
  title: l => 'Vector shape: ' + vecName(l),
  status: l => `${l.name} · ${vecName(l).toLowerCase()}`,
  menu: l => (l.locked ? [] : [l.vec.t !== 'path' && { label: 'Convert to path', run: () => vecToPath(l) }, l.visible && { label: 'Edit points', kbd: 'A', run: () => { selectLayer(l.id); setTool('node'); } }].filter(Boolean)),
  rasterName: () => 'Shape',
  grow(l, k, s) { const r = k / (l.w / s.w || 1); if (s.w != null) l.w = s.w * k; if (s.h != null) l.h = s.h * k; if (l.vec.t === 'rect') l.vec = { ...l.vec, r: l.vec.r.map(v => v * r) }; },
  svgPath: l => (vecSvgOk(l) ? { get d() { return vecGeom(l).d; }, rule: 'evenodd' } : null),
  shapeKey: l => 'v' + vecGeom(l).key,
  shapeFill(l, g) { const q = vecGeom(l), f = g.fillStyle; if (q.simple) g.fill(q.parts[0].path, 'evenodd'); else { vecMask(g, q, l); g.fillStyle = f; } },
  shapeBox: l => [l.x, l.y, l.x + l.w, l.y + l.h],
});
{ const menu = KINDS.shape.menu; defineKind('shape', { menu: (l, sub) => [...(menu ? menu(l, sub) : []), ...(l.locked ? [] : [{ label: 'Convert to path', run: () => vecToPath(l) }])] }); }

/* ---------------- making and changing them ---------------- */
function newVecLayer(t, box, more = {}) {
  if (!designing()) return null;
  checkpoint();
  const line = t === 'line', l = { id: layerId('V'), kind: 'vec', name: { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line' }[t] || 'Shape', visible: true, locked: false, opacity: 1, x: box.x, y: box.y, w: Math.max(1e-3, box.w), h: Math.max(1e-3, box.h), vec: TGVec.clean({ t, a: box.a, r: 0 }), color: vecLast, ...more };
  if (line) l.stroke = strokeClean({ ...STROKE_DEF, w: 4 / Z100, color: vecLast });
  insertLayer(l); placeInSight([l], null, true);
  selectLayer(l.id);
  if (typeof adoptLayers === 'function') adoptLayers();
  renderLayers(); scheduleSave(); draw();
  return l;
}
let vecLast = VEC_COLOR;                // (the colour a new one gets: the last one's)
// the outline in units, with the layer's turn, mirror and distortion in it
function vecUnits(l) {
  const map = (warpOf(l) || meshOf(l)) && boxMap(l);      // (bent: every point of a live shape's outline, so its sides bend with it)
  const subs = l.kind === 'vec' ? TGVec.parts(l.vec, l).flatMap(p => p.subs) : [shpGeom(l).cs.outer, shpGeom(l).cs.inner].filter(Boolean).map((c, i) => ({ op: 'add', ...(i ? { same: true } : {}), closed: true, pts: map ? c.map(p => [p[0], p[1], p[0], p[1], p[0], p[1]]) : TGLiveShape.handles(c, shpGeom(l).cs.sharp) }));
  const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
  const at = (x, y) => { if (l.flipX) x = 2 * cx - x; if (l.flipY) y = 2 * cy - y; if (map) [x, y] = map((x - l.x) / l.w, (y - l.y) / l.h); return tfPoint(l, x, y, [cx, cy]); };
  return subs.map(s => ({ ...s, pts: s.pts.map(p => [...at(p[0], p[1]), ...at(p[2], p[3]), ...at(p[4], p[5])]) }));
}
// a gradient's ends as they are seen, for the same layer in another box (no turn, no mirror)
function paintMoved(pt, l, box) {
  if (!pt || pt.kind !== 'gradient') return pt;
  const F = f => { const q = gradAt(l, f); return [(q[0] - box.x) / box.w, (q[1] - box.y) / box.h]; };
  return TGPaint.clean({ ...pt, from: F(pt.from), to: F(pt.to) });
}
function vecPaintsMoved(n, l, box) {
  if (l.paint) n.paint = paintMoved(l.paint, l, box);
  if (l.stroke && l.stroke.paint) n.stroke = { ...l.stroke, paint: paintMoved(l.stroke.paint, l, box) };
}
function vecToPath(l, step = true) {
  if (!l || l.locked || !['vec', 'shape'].includes(l.kind)) return null;
  const u = TGVec.fromUnits(vecUnits(l));
  if (!u) return null;
  if (step) checkpoint();
  const n = l.kind === 'vec' ? l : { ...l, kind: 'vec', color: vecColor(l) };
  if (n !== l) { delete n.shape; font.design.layers[font.design.layers.indexOf(l)] = n; }
  const was = { ...l };
  Object.assign(n, u.box, { vec: u.v });
  vecPaintsMoved(n, was, u.box);
  for (const k of ['rot', 'skx', 'sky', 'warp', 'mesh', 'flipX', 'flipY']) delete n[k];
  if (was.userMask) lmCarry(was, n);
  selectLayer(n.id); renderLayers(); draw(); scheduleSave();
  return n;
}
/* ----- text as outlines (Illustrator's Create Outlines, Photoshop's Convert to Shape) ----- */
// The letters come from the font's file, checked against the screen (app-pdf.js vtTry), as one vector layer in the text's
// place with its Layer Style, mask, opacity, blend, clipping and group. Text of several colours (or with an echo or a
// background panel) is a layer for each, in a group that takes the opacity, blend and mask.
const TXT_BENT = ['rot', 'skx', 'sky', 'warp', 'mesh', 'flipX', 'flipY'];      // (in the outlines themselves from then on)
const TXT_WHOLE = ['blend', 'userMask', 'group'];                              // (the group's, when there is one)
// a letter's subpaths as parts: every solid contour one, with the holes in it (`same`), so overlapping strokes of a
// variable font stay filled as the font means them (nonzero) where a part alone is even-odd
function glyphParts(subs) {
  const flat = s => s.pts.map(p => [p[2], p[3]]), q = subs.filter(s => s.pts.length > 1).map(s => { let a = 0; const f = flat(s); f.forEach((p, i) => { const n = f[(i + 1) % f.length]; a += p[0] * n[1] - n[0] * p[1]; }); return { s, a, f }; }).sort((x, y) => Math.abs(y.a) - Math.abs(x.a));
  const out = [];
  for (const c of q) {
    const inn = c.a * q[0].a < 0 && out.filter(o => c.f.filter(p => inPoly(o.f, p[0], p[1])).length * 2 > c.f.length).pop();      // (the smallest solid round it)
    if (inn) inn.subs.push({ ...c.s, closed: true, same: true }); else out.push({ f: c.f, subs: [{ ...c.s, closed: true, op: 'add' }] });
  }
  return out.flatMap(o => o.subs.map(s => ({ op: 'add', ...s })));
}
// through at(x, y), a layer's turn or warp. bent: not a straight mapping, so each stretch goes in short pieces
function subsThrough(subs, at, bent) {
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], P = p => [...at(p[0], p[1]), ...at(p[2], p[3]), ...at(p[4], p[5])];
  if (!bent) return subs.map(s => ({ ...s, pts: s.pts.map(P) }));
  return subs.map(s => {
    const pts = [s.pts[0].slice()], n = s.pts.length, N = 6;
    for (let i = 0; i < (s.closed ? n : n - 1); i++) {
      const b = s.pts[(i + 1) % n];
      let a = [pts[pts.length - 1][2], pts[pts.length - 1][3]], h = [s.pts[i][4], s.pts[i][5]], k = [b[0], b[1]];
      const e = [b[2], b[3]];
      if (h[0] === a[0] && h[1] === a[1] && k[0] === e[0] && k[1] === e[1]) { h = mix(a, e, 1 / 3); k = mix(a, e, 2 / 3); }
      for (let j = N; j > 0; j--) {      // (de Casteljau, a piece off the front each time)
        const t = 1 / j, m = mix(h, k, t), a1 = mix(a, h, t), k1 = mix(k, e, t), a2 = mix(a1, m, t), k2 = mix(m, k1, t), c = mix(a2, k2, t), z = pts[pts.length - 1];
        z[4] = a1[0]; z[5] = a1[1];
        pts.push([...a2, ...c, ...c]);
        a = c; h = k2; k = k1;
      }
    }
    if (s.closed) { const z = pts.pop(); pts[0][0] = z[0]; pts[0][1] = z[1]; }
    return { ...s, pts: pts.map(P) };
  });
}
// the text's background panel as shapes, or null for one they cannot say
function textPanelBits(l) {
  const b = textBg(l), t = b && { rect: 'rect', ellipse: 'ellipse' }[b.shape];
  if (!t) return b ? null : [];
  const subs = (dx, dy) => textBgRects(l, b).flatMap(([x, y, w, h]) => { const e = t === 'ellipse' ? 0.21 : 0; return TGVec.parts({ t, r: [0, 1, 2, 3].map(() => Math.min(b.radius, w / 2, h / 2)) }, { x: l.x + x - w * e + dx, y: l.y + y - h * e + dy, w: w * (1 + 2 * e), h: h * (1 + 2 * e) })[0].subs.map(s => ({ op: 'add', ...s })); });
  const line = c => (b.line > 0 ? strokeClean({ w: b.line, color: c, join: 'round' }) : null);
  return [(b.dropX || b.dropY) && { name: 'Panel drop', subs: subs(b.dropX, b.dropY), color: b.dropColor, alpha: 1, stroke: line(b.dropColor) }, { name: 'Panel', subs: subs(0, 0), color: b.color, alpha: clamp(b.opacity, 0, 1), stroke: line(b.lineColor) }].filter(Boolean);
}
// → { layers, group } standing in for the text layer l (nothing changed yet), or { why } in plain words
async function textOutlines(l) {
  if (fxWants(l, ['typeface'])) return { why: 'the typeface’s own style is drawn on it' };
  if (l.plane && !l.depthOff) planeSync(l);
  const bare = { ...l, visible: true, opacity: 1, _editing: false };      // (the letters alone, upright)
  for (const k of LOOK_KEYS) if (k !== 'color' && !(k === 'warp' && !Array.isArray(l.warp))) delete bare[k];
  const lays = { ...bare };
  for (const k of TXT_BENT) if (l[k] !== undefined) lays[k] = l[k];
  if (l.plane && l.depthOff) delete lays.warp;
  const bent = !!(warpOf(lays) || meshOf(lays)), map = bent && boxMap(lays), b = boxOf(l), c = tfCentre(l);
  const at = (x, y) => { if (l.flipX) x = 2 * (b.x + b.w / 2) - x; if (l.flipY) y = 2 * (b.y + b.h / 2) - y; if (map) [x, y] = map((x - b.x) / b.w, (y - b.y) / b.h); return tfPoint(lays, x, y, c); };
  const K = 1000, vec = bit => { const u = TGVec.fromUnits(subsThrough(bit.subs, at, bent)); return u && { kind: 'vec', visible: true, locked: false, opacity: bit.alpha, ...u.box, vec: u.v, color: isHex(bit.color) ? bit.color : impColor(bit.color).hex, ...(bit.stroke ? { stroke: bit.stroke } : {}), ...(bit.bare ? { paint: { kind: 'none' } } : {}) }; };
  const r = await vtTry(bare, (ops, fonts) => {
    const v = vtSvg(bare, ops, fonts);
    if (!v.svg) return { why: v.why };
    const bits = new Map();
    for (const q of v.runs) {
      const key = [q.color, q.alpha, q.w, q.w && q.join].join();
      if (!bits.has(key)) bits.set(key, { color: q.color, alpha: q.alpha, w: q.w, subs: [], ds: [], stroke: q.w ? strokeClean({ w: q.w / K, color: isHex(q.color) ? q.color : impColor(q.color).hex, join: q.join }) : null, bare: !!q.w });
      const t = bits.get(key);
      for (const d of q.ds) { t.ds.push(d); t.subs.push(...glyphParts(TGSvgIn.pathSubs(d, [1 / K, 0, 0, 1 / K, 0, 0]))); }
    }
    let out = [...bits.values()].filter(t => t.subs.length);
    if (!out.length) return { why: 'empty' };
    if (out.some(t => t.subs.length > 2000)) return { why: 'too long' };      // (TGVec.clean's limit)
    // (a heavier drawing of the same letters, faux bold: one shape with a stroke)
    if (out.length === 2 && out[0].bare !== out[1].bare && out[0].color === out[1].color && out[0].alpha === out[1].alpha && out[0].ds.join('') === out[1].ds.join('')) out = [{ ...out[0], bare: false, stroke: out[0].stroke || out[1].stroke }];
    const made = out.map(vec);
    if (made.some(m => !m)) return { why: 'empty' };
    const x = made.flatMap(m => [[m.x, m.y], [m.x + m.w, m.y + m.h]]), q = quadBounds(lays), X = [q[0], q[2], ...x.map(p => p[0])], Y = [q[1], q[3], ...x.map(p => p[1])];
    return { got: made, off: vtDiff(l, [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], g => paintLayer(g, lays, true), g => made.forEach((m, i) => paintLayer(g, { ...m, id: 'outline' + i }, true))) };
  }, K);
  if (r.why) return r;
  const panel = textPanelBits(l), all = font.design.layers, n = all.indexOf(l);
  if (!panel) return { why: 'its background panel is a special shape' };
  const layers = [...panel.map(q => ({ name: q.name, ...vec(q) })), ...r.got], many = layers.length > 1;
  if (many && (panel.length || rasterStack(l)) && (fxOn(l) || matOn(l) || growOn(l))) return { why: 'its effects are worked out on the panel and all its colours together' };
  if (many && !l.clip && all[n + 1] && all[n + 1].clip) return { why: 'another layer is clipped to it and it has several colours' };
  const group = many && !l.clip ? { id: layerId('G'), name: l.name || 'Text', visible: true, opacity: l.opacity, open: false, ...(l.group ? { parent: l.group } : {}) } : null;
  if (group) { if (l.blend) group.blend = l.blend; if (l.userMask) { group.userMask = l.userMask; lmCarry(l, group); } }
  layers.forEach((m, i) => {
    Object.assign(m, { id: many ? layerId('V') : l.id, name: many ? m.name || `${l.name || 'Text'} ${i + 1}` : l.name || 'Text', visible: l.visible, opacity: m.opacity * (group ? 1 : l.opacity) });
    for (const k of ['board', ...LOOK_KEYS]) if (l[k] !== undefined && k !== 'color' && k !== 'bg' && k !== 'psd' && k !== 'plane' && k !== 'paint' && k !== 'stroke' && !TXT_BENT.includes(k) && !(group && TXT_WHOLE.includes(k))) m[k] = l[k] && typeof l[k] === 'object' ? JSON.parse(JSON.stringify(l[k])) : l[k];
    if (group) m.group = group.id; else lmCarry(l, m);
  });
  return { layers, group };
}
const PATH_KINDS = ['vec', 'shape', 'text'], pathOk = l => PATH_KINDS.includes(l.kind) && !(l.kind === 'vec' && l.vec.t === 'path') && !(l.kind === 'text' && !String(l.text || '').trim());
let pathBusy = false;
// Convert to path on these layers, one undo step; text whose outlines cannot be read is offered as a picture
async function layersToPath(ls = selLayers()) {
  ls = ls.filter(pathOk);
  if (pathBusy || !ls.length) return null;
  if (ls.some(l => l.locked)) { toast(ls.length === 1 ? `“${ls[0].name}” is locked: unlock it first` : 'Unlock the layers first'); return null; }
  if (!ls.some(l => l.kind === 'text')) { checkpoint(); const made = ls.map(l => vecToPath(l, false)).filter(Boolean); if (made.length > 1) msSet(made.map(l => l.id)); return made; }
  pathBusy = true;
  try {
    if (textEd && ls.includes(textEd.l)) commitText();
    for (let i = 0; i < 10 && sysFonts.src === ''; i++) { sysFonts.wait = 0; await pollFonts(true); if (sysFonts.gap || !FONT_BASE) { await localFonts(true); break; } if (sysFonts.src === '') await new Promise(r => setTimeout(r, 300)); }      // (the font files: the watcher may still be reading its list; without it the browser asks)
    await vtFacesReady(ls);
    const done = new Map(), no = [];
    for (const l of ls.filter(q => q.kind === 'text')) { const r = await textOutlines(l); if (r.why) no.push([l, r.why]); else done.set(l, r); }
    if (!ls.every(l => font.design.layers.includes(l))) return null;      // (undone, or another project, meanwhile)
    const shapes = ls.filter(l => l.kind !== 'text');
    let made = [];
    if (done.size || shapes.length) {
      checkpoint();                     // (one step for them all)
      made = shapes.map(l => vecToPath(l, false)).filter(Boolean);
      for (const [l, { layers, group }] of done) {
        const all = font.design.layers;
        all.splice(all.indexOf(l), 1, ...layers);
        if (group) groupList().push(group);
        made.push(...layers);
      }
      groupsTogether(); moveToolFor();
      const g = done.size === 1 && !shapes.length && [...done.values()][0].group;
      if (g) selectGroup(g.id); else if (made.length > 1) msSet(made.map(l => l.id)); else selectLayer(made[0].id);
      renderLayers(); draw(); scheduleSave();
      if (!no.length) toast(made.length === 1 ? `“${made[0].name}” is a vector shape now: Edit points (A) changes its letters` : `${made.length} vector shapes made`);
    }
    if (no.length) {
      const [l, w] = no[0], font1 = /^no font file for (.*)/.exec(w);
      const why = font1 ? `the file of its font (${font1[1]}) can’t be read here` : w === 'no font file' ? 'the file of its font can’t be read here' : /not in the font/.test(w) ? 'some of its letters come from another font' : /^differs|fill|drawImage|small caps|joined script/.test(w) ? 'its outlines would not look the same (a joined script such as Arabic, or a special shape or font feature)' : w === 'too long' ? 'it is too long (split it into smaller texts)' : w === 'empty' ? 'there is nothing to outline' : w;
      const ok = await askDialog({ text: `“${l.name}”${no.length > 1 ? ` and ${no.length - 1} more` : ''} can’t become outlines: ${why}. Make ${no.length > 1 ? 'them pictures' : 'it a picture'} instead? Undo brings the text back.`, yes: 'Rasterize', no: 'Keep as text', focus: 'yes', primary: 'yes' });
      if (ok) { const p = await rasterizeLayers(no.map(q => q[0]).filter(q => font.design.layers.includes(q))); if (p) made = [...made, ...p]; }
    }
    return made.length ? made : null;
  } catch (e) { toast('Could not make outlines: ' + (e && e.message || e)); return null; } finally { pathBusy = false; }
}
// the row in the Layer menu and a layer's right-click menus
const pathRow = ls => { const t = ls.filter(pathOk); return t.length && !t.some(l => l.locked) ? { label: t.some(l => l.kind === 'text') ? 'Convert to path (outlines)' : 'Convert to path', run: () => layersToPath(t) } : null; };
{ const menu = KINDS.text.menu; defineKind('text', { menu: (l, sub) => [...(menu ? menu(l, sub) : []), ...[pathRow([l])].filter(Boolean)] }); }

// several shapes made one path: add, subtract, intersect or exclude what is above from the one at the bottom
function vecCombine(op) {
  const ls = selLayers().filter(l => ['vec', 'shape'].includes(l.kind)), all = font.design.layers;
  if (ls.length < 2) return toast('Select two shapes or more');
  if (ls.some(l => l.locked)) return toast('Unlock the shapes first');
  const order = all.filter(l => ls.includes(l)), base = order[0], subs = order.flatMap((l, i) => vecUnits(l).map(s => (i ? { ...s, op: s.same ? s.op : op } : s))), u = TGVec.fromUnits(subs);
  if (!u) return null;
  checkpoint();
  const n = { ...base, id: layerId('V'), kind: 'vec', name: base.autoName ? 'Shape' : base.name, color: vecColor(base), ...u.box, vec: u.v };
  delete n.shape; delete n.autoName;
  for (const k of ['rot', 'skx', 'sky', 'warp', 'mesh', 'flipX', 'flipY', 'userMask']) delete n[k];
  vecPaintsMoved(n, base, u.box);
  if (base.userMask) lmCarry(base, n);
  all.splice(all.indexOf(order[order.length - 1]) + 1, 0, n);
  font.design.layers = all.filter(l => !order.includes(l));
  MS = new Set(); grpSel = null;
  selectLayer(n.id); renderLayers(); draw(); scheduleSave();
  return n;
}
/* ----- fill layers ----- */
function newFillLayer(kind, at) {
  if (!designing()) return null;
  const b = at ? boardAt({ x: at[0], y: at[1] }) : (font.design.boards || []).find(x => x.id === boardHere()) || boardOf(currentLayer()) || (font.design.boards || [])[0], d = b ? [b.x, b.y, b.x + b.w, b.y + b.h] : designBox() || [(-view.x) / view.z, (-view.y) / view.z, (cw - view.x) / view.z, (chh - view.y) / view.z];
  const names = { color: 'Colour Fill', gradient: 'Gradient Fill', pattern: 'Pattern Fill' }, used = new Set(font.design.layers.map(l => l.name));
  let n = 1;
  while (used.has(names[kind] + ' ' + n)) n++;
  const l = newVecLayer('rect', { x: d[0], y: d[1], w: d[2] - d[0], h: d[3] - d[1] }, { name: names[kind] + ' ' + n, ...(kind === 'gradient' ? { paint: TGPaint.make('linear', vecLast, '#ffffff') } : kind === 'pattern' ? { paint: TGPaint.clean({ kind: 'pattern', pattern: 'dots', color: vecLast, back: '#ffffff' }) } : {}) });
  if (l && b) l.board = b.id;
  if (l) { const s = pselNow(); if (s) { l.userMask = pselMask(l); pselLast = s.id; delete font.design.pxsel; lmChanged(); pselChanged(); } }      // (a selection: its mask, as Photoshop's)
  return l;
}
{
  const items0 = layerMenuItems;
  layerMenuItems = function (short) {
    const out = items0.apply(this, arguments);
    if (!out.length) return out;
    const sub = items => Object.assign(() => { const x = cmdAt[0], y = cmdAt[1]; setTimeout(() => openPop(items, x, y, false, 'layerSub'), 0); }, { items });
    if (!short) { const i = out.findIndex(it => it && it.label === 'New adjustment layer'); out.splice(i < 0 ? 1 : i, 0, { label: 'New fill layer', more: true, run: sub([{ label: 'Solid colour', run: () => newFillLayer('color') }, { label: 'Gradient', run: () => newFillLayer('gradient') }, { label: 'Pattern', run: () => newFillLayer('pattern') }]) }); }
    const ls = selLayers();
    if (ls.length > 1 && ls.every(l => ['vec', 'shape'].includes(l.kind))) { const i = out.findIndex(it => it && it.label === 'Group layers'); out.splice(i < 0 ? out.length : i, 0, { label: 'Combine shapes', more: true, run: sub([['add', 'Add'], ['subtract', 'Subtract the ones in front'], ['intersect', 'Intersect'], ['exclude', 'Exclude overlaps']].map(([op, t]) => ({ label: t, run: () => vecCombine(op) }))) }, 'sep'); }
    const row = pathRow(ls), i = out.findIndex(it => it && it.label === 'Rasterize');
    if (row) out.splice(i < 0 ? out.length : i, 0, row);
    return out;
  };
}

/* ---------------- the tools ---------------- */
const VEC_TOOLS = { vrect: 'rect', vellipse: 'ellipse', vline: 'line' };
Object.assign(ICONS, { vrect: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.6"/>', vellipse: '<ellipse cx="8" cy="8" rx="6" ry="5"/>', vline: '<path d="M3 13L13 3"/>', gradient: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.2"/><path d="M5 3.5v9M7 3.5v9M9.5 3.5v9" opacity=".55"/><path d="M4 8h8M4 8l1.8-1.6M4 8l1.8 1.6" stroke-width="1.2"/>' });
Object.assign(TOOL_INFO, { vrect: ['Rectangle — drag a box (Shift: square)', 'Shift U'], vellipse: ['Ellipse — drag a box (Shift: circle)', 'Shift U'], vline: ['Line shape — drag a line you can restyle later', 'Shift U'], gradient: ['Gradient — drag the way it runs', 'Shift G'] });
Object.assign(TOOL_CURSOR, { vrect: 'shapes', vellipse: 'shapes', vline: 'shapes', gradient: 'shapes' });
Object.assign(AUTO_SELECT, { node: [...AUTO_SELECT.node, 'vec'] });
// a new one: drag its box (Shift: square, or a line at 45°; Alt: from the middle), or click for 100 px
function vecNewDown(p) { drag = { k: 'vecnew', t: VEC_TOOLS[tool], at: [p.x, p.y], to: [p.x, p.y], mid: false }; draw(); }
function vecNewMove(p, e) {
  let dx = p.x - drag.at[0], dy = p.y - drag.at[1];
  if (e.shiftKey) { if (drag.t === 'line') { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4, r = Math.hypot(dx, dy); dx = Math.cos(a) * r; dy = Math.sin(a) * r; } else { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; } }
  drag.to = [drag.at[0] + dx, drag.at[1] + dy]; drag.mid = e.altKey;
  draw();
}
function vecNewBox(d) {
  const a = d.mid ? [2 * d.at[0] - d.to[0], 2 * d.at[1] - d.to[1]] : d.at, b = d.to;
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]), a: (b[0] - a[0]) * (b[1] - a[1]) < 0 ? 1 : 0 };
}
function vecNewEnd(d) {
  let b = vecNewBox(d);
  if (Math.max(b.w, b.h) * view.z < 5 && textPress.n > 1) return draw();      // (the second press of a double-click: one shape, not two in one place)
  if (d.t !== 'line') for (const k of ['w', 'h']) b[k] = Math.max(b[k], 1 / Math.max(view.z, Z100));      // (a thin bar is a bar, a pixel thick at least; a line has no thickness)
  if (Math.max(b.w, b.h) * view.z < 5) { const s = 100 / view.z; b = d.t === 'line' ? { x: d.at[0], y: d.at[1], w: s, h: 0.001, a: 0 } : { x: d.at[0] - s / 2, y: d.at[1] - s / 2, w: s, h: s }; }
  newVecLayer(d.t, b);
}
// corner dots of the selected upright rectangle
const VEC_DOT = 4.5;
function vecTarget() {
  if (!designing() || (tool !== 'move' && !VEC_TOOLS[tool])) return null;
  const l = selMedia();
  return l && l.kind === 'vec' && (l.vec.t === 'line' || (l.vec.t === 'rect' && Math.min(l.w, l.h) * view.z > 44)) && l.visible && !l.locked && (l.vec.t === 'line' ? shpUpright(l) : shpStraight(l)) && !tfActive(l) && !msIds().length ? l : null;
}
const VEC_IN = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const vecLineEnds = l => (l.vec.a ? [[l.x, l.y + l.h], [l.x + l.w, l.y]] : [[l.x, l.y], [l.x + l.w, l.y + l.h]]);
function vecDots(l) {
  if (l.vec.t === 'line') return vecLineEnds(l).map(scr);
  const r = TGVec.radius(l.vec.r, l), C = [[l.x, l.y], [l.x + l.w, l.y], [l.x + l.w, l.y + l.h], [l.x, l.y + l.h]], m = Math.min(l.w, l.h) / 2;
  return C.map((c, i) => { const k = Math.max(Math.min(r[i], m), 14 / view.z); return scr(shpMir(l, [c[0] + VEC_IN[i][0] * k, c[1] + VEC_IN[i][1] * k])); });
}
function vecDotAt(p) {
  const l = vecTarget();
  if (!l) return null;
  const i = vecDots(l).findIndex(q => Math.hypot(p.sx - q[0], p.sy - q[1]) <= VEC_DOT + 3);
  return i < 0 ? null : { l, i };
}
function vecDotMove(p, e) {
  const d = drag, l = layerById(d.id);
  if (!l || l.kind !== 'vec' || !['rect', 'line'].includes(l.vec.t)) return;
  if (!d.moved) { if (Math.hypot(p.sx - d.sx, p.sy - d.sy) < 3) return; d.moved = true; checkpoint(); }
  if (l.vec.t === 'line') {               // an end of a line (Shift: 45°)
    const o = d.ends[1 - d.i];
    let x = p.x, y = p.y;
    if (e.shiftKey) { const r = Math.hypot(x - o[0], y - o[1]), a = Math.round(Math.atan2(y - o[1], x - o[0]) / (Math.PI / 4)) * Math.PI / 4; x = o[0] + Math.cos(a) * r; y = o[1] + Math.sin(a) * r; }
    Object.assign(l, { x: Math.min(x, o[0]), y: Math.min(y, o[1]), w: Math.max(1e-3, Math.abs(x - o[0])), h: Math.max(1e-3, Math.abs(y - o[1])), vec: { t: 'line', a: (x - o[0]) * (y - o[1]) < 0 ? 1 : 0 } });
    d.read = pxNum(Math.hypot(x - o[0], y - o[1])) + ' px';
    return drawSoon();
  }
  const inn = shpMirTo(l, VEC_IN[d.i]), dv = ((p.x - d.at[0]) * inn[0] + (p.y - d.at[1]) * inn[1]) / 2, v = clamp(d.r0[d.i] + dv, 0, Math.min(l.w, l.h) / 2), px = pxNum(v) / Z100;
  l.vec = { ...l.vec, r: d.r0.map((x, i) => (e.altKey && i !== d.i ? x : px)) };
  d.read = pxNum(px) + ' px';
  drawSoon();
}
let vecHot = -1;
{
  const down0 = shpDotDown, hover0 = shpHover, over0 = shpOverlay;
  shpDotDown = function (p, e) {
    const h = vecDotAt(p);
    if (h) { drag = { k: 'vecr', id: h.l.id, i: h.i, at: [p.x, p.y], sx: p.sx, sy: p.sy, r0: h.l.vec.t === 'rect' ? TGVec.radius(h.l.vec.r, h.l) : null, ends: h.l.vec.t === 'line' ? vecLineEnds(h.l) : null, moved: false, read: '' }; draw(); return true; }
    return down0.apply(this, arguments);
  };
  shpHover = function (p) { const h = vecDotAt(p), i = h ? h.i : -1; if (i !== vecHot) { vecHot = i; drawSoon(); } return !!h || hover0.apply(this, arguments); };
  shpOverlay = function () {
    over0.apply(this, arguments);
    if (drag && drag.k === 'vecnew') {
      const b = vecNewBox(drag), p = new Path2D(TGVec.d(TGVec.parts(TGVec.clean({ t: drag.t, a: b.a }), { ...b, w: Math.max(b.w, 1e-3), h: Math.max(b.h, 1e-3) })[0]));
      ctx.save(); ctx.translate(view.x, view.y); ctx.scale(view.z, view.z); ctx.lineWidth = 1 / view.z; ctx.strokeStyle = '#0d99ff'; if (drag.t !== 'line') { ctx.fillStyle = 'rgba(13,153,255,.15)'; ctx.fill(p); } ctx.stroke(p); ctx.restore();
      const q = scr(drag.to);
      ctx.save(); shpPill(`${pxNum(b.w)} × ${pxNum(b.h)}`, q[0], q[1] + 16, false); ctx.restore();
    }
    const l = drag && drag.k === 'vecr' ? layerById(drag.id) : drag ? null : vecTarget();
    if (l && l.kind === 'vec' && ['rect', 'line'].includes(l.vec.t)) {
      ctx.save();
      vecDots(l).forEach((q, i) => { const on = drag ? (drag.ends ? Math.hypot(drag.ends[1 - drag.i][0] - (q[0] - view.x) / view.z, drag.ends[1 - drag.i][1] - (q[1] - view.y) / view.z) > 1e-6 : drag.i === i) : vecHot === i; ctx.beginPath(); ctx.arc(q[0], q[1], VEC_DOT, 0, 7); ctx.fillStyle = on ? '#0d99ff' : '#fff'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#0d99ff'; ctx.stroke(); });
      if (drag && drag.read) { const q = vecDots(l)[drag.ends ? 0 : drag.i]; shpPill(drag.read, q[0], q[1] + 14, false); }
      ctx.restore();
    }
    gradOverlay();
  };
}
// (pointer moves and lets go: asked by app-pointer.js and app-finish.js). true: taken
function vecDragMove(p, e) {
  const k = drag.k;
  if (k === 'vecnew') vecNewMove(p, e); else if (k === 'vecr') vecDotMove(p, e); else if (k === 'grad') gradMove(p, e); else return false;
  return true;
}
function vecDragEnd(d) {
  if (d.k === 'vecnew') vecNewEnd(d); else if (d.k === 'vecr') { if (d.moved) { stepIdle(); scheduleSave(); renderLayers(); } draw(); } else if (d.k === 'grad') gradEnd(d); else return false;
  return true;
}

/* ---------------- the Gradient tool ---------------- */
const gradLayer = () => { const l = designing() && tool === 'gradient' ? selMedia() : null; return l && ['vec', 'shape'].includes(l.kind) && l.visible && !l.locked ? l : null; };
const gradOf = l => (l && l.paint && l.paint.kind === 'gradient' ? l.paint : null);
let gradStop = 0;                       // the stop in hand (its colour and place are in Properties)
// the line's two ends on screen, the way the layer is turned
function gradAt(l, f) {
  let x = l.x + f[0] * l.w, y = l.y + f[1] * l.h;
  if (l.flipX) x = 2 * l.x + l.w - x;
  if (l.flipY) y = 2 * l.y + l.h - y;
  const map = (warpOf(l) || meshOf(l)) && boxMap(l);
  if (map) [x, y] = map((x - l.x) / l.w, (y - l.y) / l.h);
  return tfPoint(l, x, y);
}
function gradEnds(l, g = gradOf(l)) { return [g.from, g.to].map(f => scr(gradAt(l, f))); }
const gradFrac = (l, x, y) => {
  let q = tfBack(l, x, y);
  if (warpOf(l) && !meshOf(l)) { const inv = quadInverse(l); if (inv) { const s = inv(q[0], q[1]); q = [l.x + s[0] * l.w, l.y + s[1] * l.h]; } }
  if (l.flipX) q = [2 * l.x + l.w - q[0], q[1]];
  if (l.flipY) q = [q[0], 2 * l.y + l.h - q[1]];
  return [(q[0] - l.x) / l.w, (q[1] - l.y) / l.h].map(v => Math.round(v * 1e4) / 1e4);
};
function gradDown(p, e) {
  if (tool !== 'gradient' || !designing()) return false;
  let l = gradLayer();
  const g = gradOf(l);
  if (g) {
    const [a, b] = gradEnds(l), near = q => Math.hypot(p.sx - q[0], p.sy - q[1]) <= 9, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, t = ((p.sx - a[0]) * ux + (p.sy - a[1]) * uy) / len, off = Math.abs((p.sx - a[0]) * -uy + (p.sy - a[1]) * ux);
    const i = g.stops.findIndex(s => s[0] > 0.001 && s[0] < 0.999 && near([a[0] + ux * len * s[0], a[1] + uy * len * s[0]]));
    const go = part => { drag = { k: 'grad', id: l.id, part, i, at: [p.sx, p.sy], moved: false, g0: JSON.parse(JSON.stringify(g)) }; draw(); return true; };
    if (near(a)) { gradStop = 0; return go('from'); }
    if (near(b)) { gradStop = g.stops.length - 1; return go('to'); }
    if (i >= 0) { gradStop = i; renderLayers(); return go('stop'); }
    if (off <= 7 && t > 0.02 && t < 0.98) {      // on the line: a new stop of the colour there
      checkpoint();
      const c = TGPaint.at(g, t), s = [Math.round(t * 1e3) / 1e3, '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), Math.round(c[3] * 1e3) / 1e3, 0.5];
      l.paint = TGPaint.clean({ ...g, stops: [...g.stops, s] });
      gradStop = l.paint.stops.findIndex(x => x[0] === s[0]);
      drag = { k: 'grad', id: l.id, part: 'stop', i: gradStop, at: [p.sx, p.sy], moved: true, g0: JSON.parse(JSON.stringify(l.paint)) };
      renderLayers(); draw();
      return true;
    }
  }
  // a new line, with the tool's settings (app-gradtool.js): into a picture's pixels (Classic), a fill layer clipped to a
  // layer whose transparent pixels are locked; else on the selected shape, the one pressed, or a fill layer of its own
  const tg = !l && gradTarget();
  if (tg) { drag = { k: 'grad', id: null, part: tg.part, target: tg.l.id, at: [p.sx, p.sy], from: [p.x, p.y], to: [p.x, p.y], moved: false }; draw(); return true; }
  if (!l || !inOutline(l, p.x, p.y)) { const hit = pickStack(p).find(x => ['vec', 'shape'].includes(x.kind) && !x.locked); if (hit) { selectLayer(hit.id); l = hit; } else l = null; }
  drag = { k: 'grad', id: l ? l.id : null, part: 'new', at: [p.sx, p.sy], from: [p.x, p.y], to: [p.x, p.y], moved: false };
  draw();
  return true;
}
function gradMove(p, e) {
  const d = drag;
  let x = p.x, y = p.y;
  if (!d.moved) { if (Math.hypot(p.sx - d.at[0], p.sy - d.at[1]) < 4) return; d.moved = true; if (d.part === 'new' ? d.id : d.part !== 'pic' && d.part !== 'clip') checkpoint(); }
  const snap = (ax, ay) => { if (!e.shiftKey) return; const r = Math.hypot(x - ax, y - ay), a = Math.round(Math.atan2(y - ay, x - ax) / (Math.PI / 4)) * Math.PI / 4; x = ax + Math.cos(a) * r; y = ay + Math.sin(a) * r; };
  if (d.part === 'new' || d.part === 'pic' || d.part === 'clip') {
    snap(d.from[0], d.from[1]);
    d.to = [x, y];
    const l = d.part === 'new' && d.id && layerById(d.id);
    if (l) { const g = d.g || (d.g = gradSettingsPaint(true)); l.paint = TGPaint.clean({ ...g, from: gradFrac(l, ...d.from), to: gradFrac(l, x, y) }); }
    return drawSoon();
  }
  const l = layerById(d.id), g = gradOf(l);
  if (!g) return;
  if (d.part === 'stop') {
    const [a, b] = gradEnds(l, d.g0), len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, t = clamp(((p.sx - a[0]) * ux + (p.sy - a[1]) * uy) / len, 0, 1), off = Math.abs((p.sx - a[0]) * -uy + (p.sy - a[1]) * ux), stops = d.g0.stops.filter((s, i) => i !== d.i);
    d.gone = off > 30 && stops.length >= 2;
    const s = [...d.g0.stops[d.i]]; s[0] = Math.round(t * 1e3) / 1e3;
    l.paint = TGPaint.clean({ ...d.g0, stops: d.gone ? stops : [...stops, s] });
    if (!d.gone) gradStop = l.paint.stops.findIndex(q => q[0] === s[0] && q[1] === s[1]);
  } else {
    const o = d.part === 'from' ? g.to : g.from, w = gradAt(l, o);
    snap(w[0], w[1]);
    l.paint = { ...g, [d.part]: gradFrac(l, x, y) };
  }
  drawSoon();
}
function gradEnd(d) {
  if ((d.part === 'pic' || d.part === 'clip') && d.moved) {
    const t = layerById(d.target);
    if (t && d.part === 'clip') gradFillLayer(d.from, d.to, t);
    else if (t) gradPicture(t, d.from, d.to);
  } else if (d.part === 'new' && !d.id && d.moved) gradFillLayer(d.from, d.to);
  else if (d.part === 'new' && d.id && !d.moved) { const l = layerById(d.id); if (l && !gradOf(l)) { checkpoint(); l.paint = gradSettingsPaint(true); } }      // (a click: the tool's gradient to start with)
  if (d.gone) gradStop = 0;
  scheduleSave(); renderLayers(); draw();
}
function gradOverlay() {
  if (drag && drag.k === 'grad' && (drag.part === 'new' && !drag.id || drag.part === 'pic' || drag.part === 'clip') && drag.moved) { const a = scr(drag.from), b = scr(drag.to); ctx.save(); ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.restore(); return; }
  const l = gradLayer(), g = gradOf(l);
  if (!g) return;
  const [a, b] = gradEnds(l), at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  ctx.save();
  for (const [w, c] of [[3.5, 'rgba(0,0,0,.35)'], [1.5, '#fff']]) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); }
  g.stops.forEach((s, i) => {
    const end = s[0] <= 0.001 || s[0] >= 0.999, q = at(s[0]), on = i === gradStop;
    ctx.beginPath(); ctx.arc(q[0], q[1], end ? 7 : 5.5, 0, 7); ctx.fillStyle = s[1]; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = on ? '#0d99ff' : 'rgba(0,0,0,.4)'; ctx.stroke(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
  });
  for (const [t, q] of [[0, a], [1, b]]) if (!g.stops.some(s => Math.abs(s[0] - t) <= 0.001)) { ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#0d99ff'; ctx.stroke(); }
  ctx.restore();
}
// a stop's colour: double-click it
cv.addEventListener('dblclick', e => {
  const l = gradLayer(), g = gradOf(l);
  if (!g || e.target !== cv) return;
  const p = gpos(e), [a, b] = gradEnds(l), i = g.stops.findIndex(s => Math.hypot(p.sx - a[0] - (b[0] - a[0]) * s[0], p.sy - a[1] - (b[1] - a[1]) * s[0]) <= 9);
  if (i < 0) return;
  e.preventDefault(); e.stopImmediatePropagation();
  gradStop = i;
  const inp = Object.assign(document.createElement('input'), { type: 'color', value: g.stops[i][1] });
  inp.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:1px;height:1px;opacity:0`;
  let began = false;
  inp.addEventListener('input', () => { const n = layerById(l.id), q = gradOf(n); if (!q) return; if (!began) { began = true; checkpoint(); } n.paint = TGPaint.clean({ ...q, stops: q.stops.map((s, k) => (k === i ? [s[0], inp.value, s[2], s[3]] : s)) }); draw(); });
  inp.addEventListener('change', () => { inp.remove(); scheduleSave(); renderLayers(); });
  inp.addEventListener('blur', () => setTimeout(() => inp.remove(), 300));
  document.body.append(inp); inp.click();
}, true);

/* ---------------- points: the Edit points and Pen tools ---------------- */
const VEC_INK = new WeakMap();
const vecPts = l => JSON.stringify([l.x, l.y, l.w, l.h, l.vec || l.shape, l.rot, l.skx, l.sky, l.flipX, l.flipY, l.warp, l.mesh]);
const vecInkLayer = () => { const l = designing() && (tool === 'node' || tool === 'pen') ? currentLayer() : null; return l && (l.kind === 'vec' || (l.kind === 'shape' && tool === 'node')) ? l : null; };      // (a live shape too: Edit points showed nothing on one, and did nothing)
const vecInkNone = () => ({ adv: 24, cells: new Set(), strokes: [], paths: [] });
// the stand-in: the outline as it is seen (turned, mirrored and distorted ones too: the first edit makes a plain path of it).
// Never the drawing of another layer, so nothing else is edited or deleted; a locked or hidden one has no points
function vecInk() {
  const l = vecInkLayer();
  if (!l) return null;
  if (l.locked || !l.visible) return vecInkNone();
  let e = VEC_INK.get(l);
  if (!e || (!drag && e.key !== vecPts(l))) { const paths = TGVec.nodesOf(vecUnits(l)); VEC_INK.set(l, e = { key: vecPts(l), ink: { ...vecInkNone(), paths }, base: '' }); e.base = JSON.stringify(paths); }
  return e.ink;
}
function vecInkSync() {
  const l = vecInkLayer(), e = l && VEC_INK.get(l);
  if (!l || l.locked || !l.visible) return;
  const ink = vecInk();
  if (!e || VEC_INK.get(l) !== e) return;
  const now = JSON.stringify(ink.paths);
  if (now === e.base) return;
  const u = TGVec.fromNodes(ink.paths.map(p => ({ ...p, op: p.op || (p.cut ? 'subtract' : 'add') })));
  e.base = now;
  if (!u) {                               // nothing left of it: the layer goes (one point left: as it was)
    if (ink.paths.some(p => p.nodes.length) || drag) { if (!drag && !penPath) { VEC_INK.delete(l); sel = null; } return; }
    const d = font.design;
    d.layers = d.layers.filter(x => x !== l);
    if (!d.layers.some(x => x.kind === 'ink' && !x.adjust)) d.layers.push(newInkLayer('Layer 1'));
    if (!d.layers.some(x => x.id === d.active && x.kind === 'ink')) d.active = d.layers.filter(x => x.kind === 'ink').pop().id;
    if (designSel === l.id) designSel = null;
    sel = null; layersSoon();
    return;
  }
  const was = { ...l };
  if (l.kind === 'shape') { l.color = vecColor(l); l.kind = 'vec'; delete l.shape; }
  Object.assign(l, u.box, { vec: u.v });
  vecPaintsMoved(l, was, u.box);
  for (const k of ['rot', 'skx', 'sky', 'warp', 'mesh', 'flipX', 'flipY']) delete l[k];
  if (was.userMask) lmCarry(was, l);
  e.key = vecPts(l);
  if (was.kind !== l.kind) { layersSoon(); syncStatus(); }
}
{
  const ink0 = MODES.design.ink, changed0 = designChanged, draw0 = inkForDrawing, can0 = designCanDraw;
  defineMode('design', { ink: () => vecInk() || ink0() });
  designChanged = function () { vecInkSync(); return changed0.apply(this, arguments); };
  inkForDrawing = function () { if (!vecInk()) return draw0.apply(this, arguments); };
  designCanDraw = function () { const l = vecInkLayer(); if (!l) return can0.apply(this, arguments); if (l.locked || !l.visible) { toast(`“${l.name}” is ${l.locked ? 'locked: unlock' : 'hidden: show'} it in Layers (Y) to change it`); return false; } return true; };
}

/* ---------------- pictures used as patterns ---------------- */
// (by a fill, a stroke or a Layer Style: they go with a project file, and nothing cleans them away)
const patIds = d => [...new Set(d.layers.flatMap(l => [l.paint, l.stroke && l.stroke.paint, ...['element', 'layer', 'stack'].flatMap(k => (l.fx && l.fx[k]) || [])]).flatMap(p => (p ? [p.pattern, p.texture && p.texture.pattern] : [])).filter(v => typeof v === 'string' && v.startsWith('media:')).map(v => v.slice(6)))];
document.addEventListener('DOMContentLoaded', () => {
  const prep0 = mediaPrepareEmbed, emb0 = mediaEmbed, ids0 = mediaIds;
  mediaPrepareEmbed = async function (design = font.design) { await prep0.call(this, design); for (const id of patIds(design)) await mediaReady(id); };
  mediaIds = function (design = font.design) { return [...new Set([...ids0(design), ...patIds(design)])]; };
  mediaEmbed = function (design) {
    const o = emb0.call(this, design) || {};
    for (const id of patIds(design)) { const url = mediaUrl(id); if (url && !o[id]) o[id] = { url, name: 'pattern', ...(mediaPack ? { type: mediaPack.get(id).type } : {}) }; }
    return Object.keys(o).length ? o : null;
  };
});
{ const all0 = fxReachAll; fxReachAll = function () { return Math.max(all0.apply(this, arguments), strokeReachAll()); }; }      // (room for strokes in exports)

/* ---------------- Properties › Shape ---------------- */
Object.assign(PI, { patback: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><circle cx="6" cy="6" r="1"/><circle cx="10" cy="6" r="1"/><circle cx="6" cy="10" r="1"/><circle cx="10" cy="10" r="1"/>', vec: '<path d="M3 5.5A2.5 2.5 0 015.5 3H13v7.5a2.5 2.5 0 01-2.5 2.5H3z"/>', corner: '<path d="M3 13V7a4 4 0 014-4h6"/>', strokew: '<path d="M2.5 4.5h11" stroke-width="1"/><path d="M2.5 11h11" stroke-width="3"/>', dash: '<path d="M2 8h3M6.5 8h3M11 8h3"/>', grad: '<rect x="2.5" y="4" width="11" height="8" rx="1.2"/><path d="M5 4v8M7.5 4v8" opacity=".5"/>', angle: '<path d="M3 13h10M3 13L11 4"/>', capbutt: '<path d="M2 8h9"/><path d="M11 4v8" opacity=".5"/>', capround: '<path d="M2 8h9" stroke-width="4"/>', capsquare: '<path d="M2 8h11M13 5v6H2"/>', joinmiter: '<path d="M3 13V3h10"/>', joinround: '<path d="M3 13V8a5 5 0 015-5h5"/>', joinbevel: '<path d="M3 13V7l4-4h6"/>', strin: '<rect x="3" y="3" width="10" height="10" opacity=".4"/><rect x="5" y="5" width="6" height="6"/>', strmid: '<rect x="3" y="3" width="10" height="10"/>', strout: '<rect x="4" y="4" width="8" height="8" opacity=".4"/><rect x="2" y="2" width="12" height="12"/>' });
LY_SECTIONS.unshift(['vec', 'Shape: corners, fill, stroke']);
// the bar of a gradient: its stops dragged, a click adds one, a drag off it deletes it; the stop in hand below
function gradBar(get, set) {
  const bar = mk('div', { className: 'gr-bar', title: 'Gradient: click for a new stop, drag a stop, drag it off to delete it' }), wrap = mk('div', { className: 'gr-wrap' }, bar);
  const paint = () => { bar.style.backgroundImage = TGPaint.css(get()); bar.querySelectorAll('.gr-stop').forEach(x => x.remove()); get().stops.forEach((s, i) => bar.append(mk('button', { type: 'button', className: 'gr-stop' + (i === gradStop ? ' on' : ''), title: `Stop ${i + 1}: ${Math.round(s[0] * 100)}%`, style: `left:${s[0] * 100}%;background:${s[1]}`, onfocus: () => { if (gradStop !== i) { gradStop = i; renderLayers(); setTimeout(() => { const b = document.querySelectorAll('.gr-bar .gr-stop')[i]; if (b && document.activeElement !== b) b.focus(); }, 0); } }, onkeydown: e => key(e, i) }))); };
  // a stop by keys: arrows move it (Shift: 10 %), Delete takes it away
  const key = (e, i) => {
    const step = { ArrowLeft: -0.01, ArrowRight: 0.01 }[e.key], g = get();
    if (!step && e.key !== 'Delete' && e.key !== 'Backspace') return;
    e.preventDefault(); e.stopPropagation();
    if (!step && g.stops.length <= 2) return;
    checkpoint();
    const s = [...g.stops[i]], rest = g.stops.filter((q, k) => k !== i);
    if (step) s[0] = clamp(Math.round((s[0] + step * (e.shiftKey ? 10 : 1)) * 1e3) / 1e3, 0, 1);
    set(TGPaint.clean({ ...g, stops: step ? [...rest, s] : rest }));
    gradStop = step ? get().stops.findIndex(q => q[0] === s[0] && q[1] === s[1]) : 0;
    propDone();
    const b = document.querySelectorAll('.gr-bar .gr-stop')[gradStop]; if (b) b.focus();
  };
  bar.onpointerdown = e => {
    const r = bar.getBoundingClientRect(), t = clamp((e.clientX - r.left) / r.width, 0, 1), el = e.target.closest('.gr-stop'), g0 = get();
    let i = el ? [...bar.querySelectorAll('.gr-stop')].indexOf(el) : -1, began = false;
    const start = () => { if (!began) { began = true; checkpoint(); } };
    if (i < 0) { start(); const c = TGPaint.at(g0, t); const s = [Math.round(t * 1e3) / 1e3, '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), c[3], 0.5]; set(TGPaint.clean({ ...g0, stops: [...g0.stops, s] })); i = get().stops.findIndex(x => x[0] === s[0]); }
    gradStop = i; paint();
    const base = JSON.parse(JSON.stringify(get())), x0 = e.clientX;
    const move = ev => { if (!began && Math.abs(ev.clientX - x0) < 3 && Math.abs(ev.clientY - r.top) < 24) return; start(); const u = clamp((ev.clientX - r.left) / r.width, 0, 1), rest = base.stops.filter((s, k) => k !== i), off = (ev.clientY < r.top - 24 || ev.clientY > r.bottom + 24) && rest.length >= 2, s = [...base.stops[i]]; s[0] = Math.round(u * 1e3) / 1e3; set(TGPaint.clean({ ...base, stops: off ? rest : [...rest, s] })); gradStop = off ? 0 : get().stops.findIndex(q => q[0] === s[0] && q[1] === s[1]); paint(); draw(); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (began) propDone(); else renderLayers(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
    e.preventDefault();
  };
  paint();
  return wrap;
}
function paintRows(get, set, label, out) {
  const p = get(), kind = p ? p.kind : 'color';
  out.push(pSelect('colour', label, [['color', 'Colour'], ['gradient', 'Gradient'], ['pattern', 'Pattern'], ...(label === 'Fill' ? [['none', 'No fill']] : [])], () => kind, v => { gradStop = 0; set(v === 'color' ? undefined : v === 'gradient' ? TGPaint.make('linear', get.color(), '#ffffff') : v === 'pattern' ? TGPaint.clean({ kind: 'pattern', pattern: 'dots', color: get.color(), back: '#ffffff' }) : { kind: 'none' }); }));
  if (kind === 'color') out.push(pRow('colour', label.replace(' paint', '') + ' colour', pColor(get.color, get.setColor, label.replace(' paint', '') + ' colour')));
  if (kind === 'gradient') {
    const i = clamp(gradStop, 0, p.stops.length - 1), put = (k, v) => set(TGPaint.clean({ ...get(), stops: get().stops.map((s, j) => (j === i ? Object.assign([...s], { [k]: v }) : s)) }));
    out.push(gradBar(get, set), pRow('colour', 'Stop colour', pColor(() => p.stops[i][1], v => put(1, v), 'Colour of the stop in hand')),
      pSlider('opacity', 'Opacity of the stop in hand', 0, 100, 1, () => Math.round(p.stops[i][2] * 100), v => put(2, v / 100), pct),
      pSelect('grad', 'Style', [['linear', 'Linear'], ['radial', 'Radial'], ['angle', 'Angle'], ['reflected', 'Reflected'], ['diamond', 'Diamond']], () => p.style, v => set(TGPaint.clean({ ...p, style: v }))),
      tools(pAction('flipx', 'Reverse the gradient', () => { checkpoint(); set(TGPaint.clean({ ...get(), stops: get().stops.map(s => [1 - s[0], s[1], s[2], 0.5]) })); propDone(); }), pAction('angle', 'Turn it a quarter', () => { checkpoint(); const g = get(), c = [(g.from[0] + g.to[0]) / 2, (g.from[1] + g.to[1]) / 2], q = f => [c[0] - (f[1] - c[1]), c[1] + (f[0] - c[0])]; set(TGPaint.clean({ ...g, from: q(g.from), to: q(g.to) })); propDone(); })));
  }
  if (kind === 'pattern') out.push(pSelect('fx', 'Pattern', fxPatternChoices(), () => p.pattern, v => set(TGPaint.clean({ ...get(), pattern: v }))),
    ...(patOwn(p.pattern) ? [pRow('colour', 'Pattern colour', pColor(() => patColors(p)[0], v => set(TGPaint.clean({ ...get(), color: v })), 'Colour of the pattern’s marks')),
      p.back === 'none' ? null : pRow('colour', 'Background', pColor(() => patColors(p)[1], v => set(TGPaint.clean({ ...get(), back: v })), 'Colour behind the pattern’s marks')),
      tools(pToggle('patback', 'Background behind the pattern', () => get().back !== 'none', v => set(TGPaint.clean({ ...get(), back: v ? '#ffffff' : 'none' }))))].filter(Boolean) : []), pSlider('canvas', 'Scale', 5, 800, 1, () => Math.round(p.scale * 100), v => set(TGPaint.clean({ ...get(), scale: v / 100 })), pct), pSlider('angle', 'Angle', -180, 180, 1, () => Math.round(p.angle), v => set(TGPaint.clean({ ...get(), angle: v })), v => v + '°'));
}
// the shapes the fill and the stroke in Properties are given to: every selected one (not a locked one), the current one first
const vecAll = l => [l, ...msLayers().filter(o => o !== l && ['vec', 'shape'].includes(o.kind) && !o.locked)];
function vecProps(l) {
  const out = [], all = vecAll(l), px = v => v + 'px';
  if (l.kind === 'vec' && l.vec.t === 'rect') {
    const even = l.vec.r.every(v => Math.abs(v - l.vec.r[0]) < 1e-6), name = ['top left', 'top right', 'bottom right', 'bottom left'];
    out.push(pSlider('corner', even ? 'Corners' : 'Corners (all four)', 0, Math.max(1, Math.round(Math.min(l.w, l.h) / 2 * Z100)), 1, () => Math.round(Math.max(...l.vec.r) * Z100), v => { l.vec = { ...l.vec, r: [0, 1, 2, 3].map(() => v / Z100) }; }, px));
    if (!even) name.forEach((n, i) => out.push(pSlider('corner', 'Corner, ' + n, 0, Math.max(1, Math.round(Math.min(l.w, l.h) / 2 * Z100)), 1, () => Math.round(l.vec.r[i] * Z100), v => { l.vec = { ...l.vec, r: l.vec.r.map((x, k) => (k === i ? v / Z100 : x)) }; }, px)));
  }
  const fill = () => l.paint; fill.color = () => vecColor(l); fill.setColor = v => { for (const o of all) o.color = v; vecLast = v; };
  if (!(l.kind === 'vec' && l.vec.t === 'line')) paintRows(fill, v => { for (const o of all) if (!v) delete o.paint; else o.paint = o === l ? v : TGPaint.clean(v); }, 'Fill', out);      // (a line has nothing to fill)
  out.push(tools(pToggle('outline', 'Stroke', () => !!(l.stroke && l.stroke.on), v => { for (const o of all) { o.stroke = strokeClean({ ...STROKE_DEF, ...(o.stroke || {}), on: v }); if (v && !o.stroke.w) o.stroke.w = STROKE_DEF.w; } })));
  if (l.stroke && l.stroke.on) {
    const s = l.stroke, put = o => { for (const x of all) x.stroke = strokeClean({ ...STROKE_DEF, ...(x.stroke || {}), on: true, ...o }); }, sp = () => l.stroke.paint; sp.color = () => l.stroke.color; sp.setColor = v => put({ color: v });
    out.push(pSlider('strokew', 'Width of the stroke', 0, 200, 1, () => Math.round(s.w * Z100), v => put({ w: v / Z100 }), px));
    paintRows(sp, v => { for (const o of all) { const n = { ...STROKE_DEF, ...(o.stroke || {}), on: true }; if (v) n.paint = v; else delete n.paint; o.stroke = strokeClean(n); } }, 'Stroke paint', out);
    const pick = (k, list) => tools(...list.map(([v, icon, t]) => pToggle(icon, t, () => l.stroke[k] === v, () => put({ [k]: v }))));
    out.push(pick('align', [['inside', 'strin', 'Stroke inside'], ['center', 'strmid', 'Stroke on the outline'], ['outside', 'strout', 'Stroke outside']]), pick('cap', [['butt', 'capbutt', 'Ends cut'], ['round', 'capround', 'Ends round'], ['square', 'capsquare', 'Ends square']]), pick('join', [['miter', 'joinmiter', 'Corners sharp'], ['round', 'joinround', 'Corners round'], ['bevel', 'joinbevel', 'Corners cut']]),
      pSlider('dash', 'Dash (in widths; 0: none)', 0, 20, 0.5, () => s.dash[0] || 0, v => put({ dash: v ? [v, s.dash[1] === undefined ? v : s.dash[1]] : [] }), v => String(v)), ...(s.dash.length ? [pSlider('dash', 'Gap (in widths)', 0, 20, 0.5, () => s.dash[1] === undefined ? s.dash[0] : s.dash[1], v => put({ dash: [s.dash[0], v] }), v => String(v))] : []),
      pSlider('opacity', 'Opacity of the stroke', 0, 100, 1, () => Math.round(s.opacity * 100), v => put({ opacity: v / 100 }), pct));
  }
  return out;
}
{
  const rows0 = sectionRows, cols0 = scaleDesign;
  sectionRows = function (key, l) { return key === 'vec' ? vecProps(l) : rows0.apply(this, arguments); };
  scaleDesign = function (k) {
    for (const l of font.design.layers) { if (l.stroke) l.stroke = { ...l.stroke, w: l.stroke.w * k }; if (l.paint && l.paint.kind === 'pattern') l.paint = { ...l.paint, scale: l.paint.scale * k, x: l.paint.x * k, y: l.paint.y * k }; if (l.kind === 'vec' && l.vec.t === 'rect') l.vec = { ...l.vec, r: l.vec.r.map(v => v * k) }; }
    return cols0.apply(this, arguments);
  };
}
// Shift U: the next of the shape tools; Shift G: the Gradient tool (before the plain keys)
window.addEventListener('keydown', e => {
  if (!designing() || e.ctrlKey || e.metaKey || e.altKey || !e.shiftKey || e.repeat || F3D || LM || RT || (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"], dialog'))) return;
  const k = e.key.toLowerCase();
  if (k === 'u') { const list = ['vrect', 'vellipse', 'vline', 'shapes', 'sbuild']; e.preventDefault(); e.stopImmediatePropagation(); setTool(list[(list.indexOf(tool) + 1) % list.length]); }
  if (k === 'g') { e.preventDefault(); e.stopImmediatePropagation(); setTool(tool === 'gradient' ? 'bucket' : 'gradient'); }
}, true);
