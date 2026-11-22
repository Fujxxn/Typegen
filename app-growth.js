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
  return growPack(key, base, r, quick);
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
/* ----- the Growth effect's settings (the Processor, app-layers.js) ----- */
const GROW_LOOKS = [['bone', 'Bone'], ['gelBlades', 'Gel blades']];
// a look brings its material: Bone is stippled bone, Gel blades green gel with a glow
function growthMaterial(l, look) {
  const pm = JSON.parse(JSON.stringify(TGGrowth.PRESET_MATERIAL[look] || {}));
  l.material = { ...LT.newMaterial(), ...(TGMaterial.PRESETS[pm.type] || {}), ...pm };
}
// [key, title (says what it does), min, max, step, format] per part; the part's own switch carries its name
const gPct = v => Math.round(v * 100) + '%', gX2 = v => v.toFixed(2), gDeg = v => Math.round(v * 180 / Math.PI) + '°';
const GROW_PARTS = [
  ['blades', 'Blades', 'gblade', [['count', 'Blade count: how many blades leave the edge', 0.2, 3, 0.01, gX2], ['length', 'Blade length: how far blades reach, in stroke widths', 0.5, 6, 0.05, gX2],
    ['taper', 'Blade taper: how fast blades thin to their point', 0.5, 3, 0.01, gX2], ['curve', 'Blade curve: how much blades bend', 0, 1.2, 0.01, gX2],
    ['sweep', 'Sweep: the way blades lean', -Math.PI, Math.PI, 0.01, gDeg], ['sweepAmt', 'Sweep strength: how much blades follow the sweep', 0, 1, 0.01, gPct], ['layers', 'Blade layers: blades over blades', 1, 3, 1, String]]],
  ['thorns', 'Thorns', 'gthorn', [['spacing', 'Thorn spacing, in stroke widths', 0.6, 5, 0.05, gX2], ['length', 'Thorn length, in stroke widths', 0.2, 2, 0.01, gX2],
    ['taper', 'Thorn taper', 0.5, 3, 0.01, gX2], ['hook', 'Thorn hook: how much thorns curl', 0, 1, 0.01, gPct], ['jitter', 'Thorn jitter: how uneven they are', 0, 1, 0.01, gPct]]],
  ['bones', 'Bones', 'gbone', [['thickness', 'Bone thickness, of the stroke width', 0.1, 0.6, 0.01, gPct], ['straight', 'Straightness: fewer, straighter bones', 0, 1, 0.01, gPct],
    ['overshoot', 'Overshoot: how far bones run past the joints', 0, 1.5, 0.01, gX2], ['knuckle', 'Knuckles: how big the bone ends are', 0, 1, 0.01, gPct]]],
  ['ribs', 'Ribs', 'grib', [['spacing', 'Rib spacing, in stroke widths', 0.3, 3, 0.01, gX2], ['length', 'Rib length, in stroke widths', 0.2, 2, 0.01, gX2], ['thickness', 'Rib thickness', 0.04, 0.3, 0.005, gX2]]],
  ['rim', 'Rim cord', 'grim', [['width', 'Rim width: the cord along the edge, of the stroke width', 0.1, 0.8, 0.01, gPct], ['lump', 'Rim lumps: how much the cord swells', 0, 1, 0.01, gPct]]],
  ['holes', 'Holes', 'ghole', [['amount', 'Holes: how many tears in the skin', 0, 1, 0.01, gPct], ['size', 'Hole size', 0, 1, 0.01, gPct], ['rag', 'Hole rag: how torn their edges are', 0, 1, 0.01, gPct]]],
  ['detail', 'Surface detail', 'gdetail', [['pits', 'Pits', 0, 1, 0.01, gPct], ['wrinkles', 'Wrinkles', 0, 1, 0.01, gPct], ['scratches', 'Scratches', 0, 1, 0.01, gPct]]],
];
const GROW_THUMB = {};
// a look's thumbnail: the same S-curve stroke the material thumbnails use, grown and shaded with the look's material
function growthThumb(look) {
  if (GROW_THUMB[look]) return GROW_THUMB[look];
  const S = MAT_THUMB_PX * 3, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true }), k = 0.62, o = S * (1 - k) / 2;
  g.setTransform(k, 0, 0, k, o, o); g.lineCap = 'round'; g.lineWidth = S * 0.2;
  g.beginPath(); g.moveTo(S * 0.78, S * 0.2); g.bezierCurveTo(S * 0.3, S * 0.02, S * 0.08, S * 0.42, S * 0.5, S * 0.5);
  g.bezierCurveTo(S * 0.92, S * 0.58, S * 0.7, S * 0.98, S * 0.22, S * 0.8); g.stroke();
  let src = g.getImageData(0, 0, S, S).data, alpha = new Uint8ClampedArray(S * S);
  for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3];
  const r = TGGrowth.grow(alpha, S, S, { x0: 0, y0: 0, ppu: 1 }, TGGrowth.newGrowth(look, 7));
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (const p of r.paths) { g.globalCompositeOperation = p.cut ? 'destination-out' : 'source-over'; g.fill(new Path2D(toD([pathContour(p.nodes)]))); }
  g.globalCompositeOperation = 'source-over';
  src = g.getImageData(0, 0, S, S).data;
  for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3];
  const m = { type: 'none' }; growthMaterial(m, look);
  const px = TGMaterial.shade(alpha, S, S, S * 0.32, m.material, { heightOps: r.heightOps });
  if (m.material.stipple && m.material.stipple.on) for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 215;     // (dark dots drawn light, so they show on the dark panel)
  g.clearRect(0, 0, S, S); g.putImageData(new ImageData(px, S, S), 0, 0);
  return (GROW_THUMB[look] = c.toDataURL());
}
// a slider held: quick, coarse growth until it is let go
function growSlider(row) {
  const inp = row.querySelector('input[type=range]');
  if (inp) {      // (let go anywhere ends it: a press that moved nothing sends no change)
    inp.addEventListener('pointerdown', () => {
      growHold(true);
      const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); growHold(false); };
      addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    inp.addEventListener('change', () => growHold(false));
  }
  return row;
}
// The settings rows for a layer's growth (Properties) or the lettering word's (the Material window: piece() is `l`,
// and `done` redraws that window after a change).
function growthSettings(l, done = propDone) {
  const gw = l.growth, rows = [], word = l === font.piece;
  const after = word ? () => setTimeout(done) : () => {};      // (a switch's own redraw is the Properties one: the word's window redraws too)
  const looks = mk('div', { className: 'seg ly-matseg' }, ...GROW_LOOKS.map(([v, t]) => {
    const im = new Image(MAT_THUMB_PX, MAT_THUMB_PX); im.className = 'mat-thumb'; im.alt = ''; im.src = growthThumb(v);
    const b = mk('button', { type: 'button', title: t, className: gw.preset === v ? 'on' : '' }, im);
    b.setAttribute('aria-label', t);
    b.addEventListener('click', () => { if (gw.preset === v) return; checkpoint(); l.growth = TGGrowth.newGrowth(v, gw.seed); growthMaterial(l, v); done(); });
    return b;
  }));
  rows.push(looks);
  const bakeTitle = word ? 'Bake: the parts become paths of the letters they grow from, editable point by point'
    : l.kind === 'text' ? 'Bake: the letters and their parts become a drawing layer you can edit point by point (the text is kept, hidden)' : 'Bake: the parts become paths of this layer you can edit point by point';
  rows.push(tools(pAction('shuffle', 'Re-roll: grow the parts again from a new seed', () => { checkpoint(); l.growth.seed = (Math.random() * 1e9) | 0; done(); }),
    pAction('convert', bakeTitle, () => { if (word ? growBakePiece() : growBake(l)) done(); }),
    word ? pAction('remove', 'Remove growth from the word', () => { checkpoint(); delete l.growth; done(); }) : null));
  for (const [key, name, icon, sliders] of GROW_PARTS) {
    const part = gw.parts[key] || (gw.parts[key] = { ...TGGrowth.DEFAULTS[key] });
    rows.push(pRow(icon, name, pToggle(icon, name, () => !!part.on, v => { part.on = v; after(); })));
    if (part.on) for (const [k, title, min, max, step, fmt] of sliders)
      rows.push(growSlider(pSlider(icon, title, min, max, step, () => part[k] ?? TGGrowth.DEFAULTS[key][k], v => { part[k] = v; }, fmt)));
  }
  return rows;
}

/* ----- the lettering word: one growth over all its letters as placed ----- */
let pieceGr = null, pieceGrTimer = 0;
const pieceGrowOn = () => !!font.piece && !!font.piece.growth && !font.piece.growth.off;
const shapeHash = cs => { let h = 2166136261, n = 0; for (const c of cs) for (const seg of c) for (let i = 1; i < seg.length; i++) { h = Math.imul(h ^ Math.round(seg[i] * 1000), 16777619); n++; } return (h >>> 0).toString(36) + '.' + n; };
const pieceGrowBase = () => font.piece.letters.map(L => [L.x, L.y, L.rot, L.sx, L.sy, L.px || 0, L.py || 0, shapeHash(lpath(L).cs)].join(',')).join('|');
const pieceGrowKey = () => pieceGrowBase() + '#' + JSON.stringify(font.piece.growth);
// the word's grown parts (piece units), or null; queues a regrow when stale (never mid-drag)
function pieceGrowth() {
  if (!pieceGrowOn()) return null;
  const key = pieceGrowKey(), e = pieceGr;
  if ((!e || e.key !== key) && !pieceGrTimer) pieceGrTimer = setTimeout(runPieceGrow, 80);
  if (e && e.key === key) return e;
  return e && e.base === pieceGrowBase() ? e : null;
}
function runPieceGrow() {
  pieceGrTimer = 0;
  if (drag) { pieceGrTimer = setTimeout(runPieceGrow, 200); return; }
  if (!pieceGrowOn()) return;
  const key = pieceGrowKey(), base = pieceGrowBase(), b = pieceBounds(true), none = { key, base, paths: [], add: null, cut: null, reach: 0, box: null };
  pieceGr = none;
  if (b) {
    const pad = 0.3, ppu = Math.min(60, GROW_PX / Math.max(b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad));
    const w = Math.max(1, Math.ceil((b[2] - b[0] + 2 * pad) * ppu)), h = Math.max(1, Math.ceil((b[3] - b[1] + 2 * pad) * ppu));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    for (const L of font.piece.letters) { g.setTransform(ppu, 0, 0, ppu, -(b[0] - pad) * ppu, -(b[1] - pad) * ppu); g.transform(...LT.matrix(L)); g.fill(lpath(L).p, 'nonzero'); }
    const src = g.getImageData(0, 0, w, h).data, alpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3];
    const r = TGGrowth.grow(alpha, w, h, { x0: b[0] - pad, y0: b[1] - pad, ppu }, font.piece.growth);
    if (r.paths.length) pieceGr = growPack(key, base, r);
  }
  matImg = null; scheduleMaterial(0);      // (the material picture has the parts in its mask)
  draw();
}
// a grow() result with its Path2Ds and box, for drawing
function growPack(key, base, r, quick) {
  const add = new Path2D(), cut = new Path2D();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of r.paths) {
    (p.cut ? cut : add).addPath(new Path2D(toD([pathContour(p.nodes)])));
    if (!p.cut) for (const n of p.nodes) for (const [x, y] of [[n.x, n.y], [n.ix, n.iy], [n.ox, n.oy]]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  return { key, base, quick, paths: r.paths, add, cut: r.paths.some(p => p.cut) ? cut : null, reach: r.reach, box: x0 <= x1 ? [x0, y0, x1, y1] : null };
}
// Bake the word: each part goes into the letter whose ink its root sits in (the nearest letter otherwise), in that
// letter's own coordinates; holes likewise by their centre. One undo step.
function growBakePiece() {
  const gr = pieceGrowth();
  if (!gr || gr.key !== pieceGrowKey() || !gr.paths.length) { toast('Still growing: try again in a moment'); return false; }
  checkpoint();
  const p = font.piece, g2 = document.createElement('canvas').getContext('2d');
  const det = p.growth.parts && p.growth.parts.detail;
  if (det && det.on) p.material.detail = { pits: det.pits, wrinkles: det.wrinkles, scratches: det.scratches };
  const home = q => {
    const pr = q.grow.profile, [x, y] = pr.along ? [pr.along[0], pr.along[1]] : [pr.line[0], pr.line[1]];
    let best = null, bd = Infinity;
    for (const L of p.letters) {
      const [lx, ly] = LT.toLocal(L, x, y);
      if (g2.isPointInPath(lpath(L).p, lx, ly)) return L;
      const bb = lpath(L).bb; if (!bb) continue;
      const [cx, cy] = LT.toPiece(L, (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2), d = Math.hypot(cx - x, cy - y);
      if (d < bd) { bd = d; best = L; }
    }
    return best;
  };
  const toLetter = (L, q) => {
    const M = (x, y) => LT.toLocal(L, x, y), s = 1 / Math.sqrt(Math.abs(L.sx * L.sy) || 1), pr = q.grow.profile, o = { ...pr, h: pr.h * s, w: pr.w * s };
    if (pr.along) o.along = [...M(pr.along[0], pr.along[1]), ...M(pr.along[2], pr.along[3])];
    if (pr.line) { o.line = []; for (let i = 0; i < pr.line.length; i += 2) o.line.push(...M(pr.line[i], pr.line[i + 1])); }
    return { ...q, nodes: q.nodes.map(n => { const [x, y] = M(n.x, n.y), [ix, iy] = M(n.ix, n.iy), [ox, oy] = M(n.ox, n.oy); return { x, y, ix, iy, ox, oy, c: n.c }; }), grow: { kind: q.grow.kind, profile: o } };
  };
  const parts = JSON.parse(JSON.stringify(gr.paths));
  for (const q of [...parts.filter(q => !q.cut), ...parts.filter(q => q.cut)]) { const L = home(q); if (L) L.paths.push(toLetter(L, q)); }
  delete p.growth; pieceGr = null;
  pieceChanged();
  return true;
}
// a part baked into letter L (its own units) -> the word's units, for shading
function growMapLetter(L, q) {
  const M = (x, y) => LT.toPiece(L, x, y), s = Math.sqrt(Math.abs(L.sx * L.sy) || 1), pr = q.grow.profile, o = { ...pr, h: pr.h * s, w: pr.w * s };
  if (pr.along) o.along = [...M(pr.along[0], pr.along[1]), ...M(pr.along[2], pr.along[3])];
  if (pr.line) { o.line = []; for (let i = 0; i < pr.line.length; i += 2) o.line.push(...M(pr.line[i], pr.line[i + 1])); }
  return { grow: { kind: q.grow.kind, profile: o }, nodes: [] };
}
/* ----- SVG: a grown layer's outline as real paths ----- */
// A hidden group, named after the layer, with the grown outline as vector paths: the layer's own shape (ink: its paths;
// text: its letters traced), the parts, and the holes (data-cut). The visible layer stays the picture the canvas shows.
function growSvgGroup(l) {
  const gr = growResult(l);
  if (!gr || !gr.paths.length) return '';
  const d = ps => toD(ps.map(p => pathContour(p.nodes))), f3s = v => +v.toFixed(3);
  let own = '';
  if (l.kind === 'ink') own = toD(layerPath(l).cs);
  else {
    const b = ownBounds(l), ppu = Math.min(200, 1600 / Math.max(b[2] - b[0] + 0.4, b[3] - b[1] + 0.4)), m = layerMask(l, b, 0.2, ppu, false);
    own = d(TGGrowth.outline(m.alpha, m.w, m.h, { x0: m.x0, y0: m.y0, ppu: m.ppu }).map(p => growMapPath(l, p)));
  }
  const parts = gr.paths.map(p => (l.kind === 'text' ? growMapPath(l, p) : p)), col = l.color || '#111111';
  const out = [`<g id="${l.id}-paths" visibility="hidden">`];
  if (own) out.push(`<path d="${own}" fill="${col}" fill-rule="nonzero"/>`);
  for (const p of parts.filter(p => !p.cut)) out.push(`<path d="${d([p])}" fill="${col}" data-part="${p.grow.kind}"/>`);
  for (const p of parts.filter(p => p.cut)) out.push(`<path d="${d([p])}" fill="none" stroke="${col}" stroke-width="${f3s(0.02)}" data-cut="1"/>`);
  out.push('</g>');
  return out.join('\n');
}
// the Material window's Growth rows: lettering mode only (design layers have theirs in Properties)
function syncMatGrowth() {
  const box = document.getElementById('matGrowth');
  if (!box) return;
  box.hidden = !lettering();
  if (box.hidden) { box.replaceChildren(); return; }
  const done = () => { pieceChanged(); syncMatGrowth(); syncMaterial(); };
  box.replaceChildren(...(font.piece.growth
    ? growthSettings(font.piece, done)
    : [tools(pAction('grow', 'Growth: grow blades, thorns, bones and more from the word\'s strokes', () => { checkpoint(); font.piece.growth = TGGrowth.newGrowth('bone'); growthMaterial(font.piece, 'bone'); done(); }))]));
}

/* ----- Bake: the grown parts become ordinary paths ----- */
// a text layer's own point -> where it shows on the canvas (its distortion, then its turn and slant)
function localToWorld(l, x, y) {
  let p = [x, y];
  if (isBox(l) && ((typeof warpOf === 'function' && warpOf(l)) || (typeof meshOf === 'function' && meshOf(l)))) {
    const b = boxOf(l), f = boxMap(l);
    if (f && b.w && b.h) p = f((x - b.x) / b.w, (y - b.y) / b.h);
  }
  return isBox(l) ? tfPoint(l, p[0], p[1]) : p;
}
function growMapPath(l, p) {
  const M = (x, y) => localToWorld(l, x, y), out = { ...p, nodes: p.nodes.map(n => { const [x, y] = M(n.x, n.y), [ix, iy] = M(n.ix, n.iy), [ox, oy] = M(n.ox, n.oy); return { x, y, ix, iy, ox, oy, c: n.c }; }) };
  if (p.grow) {
    const pr = p.grow.profile, o = { ...pr };
    const [ax, ay] = M(0, 0), [bx, by] = M(1, 0), [cx, cy] = M(0, 1), s = Math.sqrt(Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax))) || 1;   // (how much it is scaled)
    o.h = pr.h * s; o.w = pr.w * s;
    if (pr.along) o.along = [...M(pr.along[0], pr.along[1]), ...M(pr.along[2], pr.along[3])];
    if (pr.line) { o.line = []; for (let i = 0; i < pr.line.length; i += 2) o.line.push(...M(pr.line[i], pr.line[i + 1])); }
    out.grow = { kind: p.grow.kind, profile: o };
  }
  return out;
}
// Ink: the parts join the layer's paths (holes last, as cuts), tagged with their kind and height profile, so they stay
// ink and shade as they did live. Text: a new drawing layer just above gets the letters (traced from the text) and the
// parts, with the text's look; the text is hidden, not deleted. One undo step either way.
function growBake(l) {
  const gr = growResult(l);
  if (!gr || gr.key !== growKeyOf(l) || !gr.paths.length) { toast(gr && gr.paths && !gr.paths.length ? 'Nothing has grown on this layer' : 'Still growing: try again in a moment'); return false; }
  checkpoint();
  const parts = JSON.parse(JSON.stringify(gr.paths)), adds = parts.filter(p => !p.cut), cuts = parts.filter(p => p.cut);
  const det = l.growth.parts && l.growth.parts.detail;      // (surface detail outlives the growth: it goes with the material)
  if (l.material && det && det.on) l.material.detail = { pits: det.pits, wrinkles: det.wrinkles, scratches: det.scratches };
  if (l.kind === 'ink') {
    l.paths = [...l.paths, ...adds, ...cuts];
    delete l.growth;
    designCache.delete(l);
  } else {
    const b = ownBounds(l), ppu = Math.min(200, 1600 / Math.max(b[2] - b[0] + 0.4, b[3] - b[1] + 0.4));
    const m = layerMask(l, b, 0.2, ppu, false);
    const letters = TGGrowth.outline(m.alpha, m.w, m.h, { x0: m.x0, y0: m.y0, ppu: m.ppu });
    const ink = { ...newInkLayer(l.name), paths: [...letters, ...adds, ...cuts].map(p => growMapPath(l, p)) };
    for (const k of LOOK_KEYS) if (l[k] !== undefined && !['growth', 'rot', 'skx', 'sky', 'warp', 'mesh', 'bg', 'flipX', 'flipY'].includes(k)) ink[k] = JSON.parse(JSON.stringify(l[k]));
    if (!ink.color) ink.color = l.color || '#111111';
    if (l.board) ink.board = l.board;
    ink.opacity = l.opacity;
    const ls = font.design.layers;
    ls.splice(ls.indexOf(l) + 1, 0, ink);
    l.visible = false;
    font.design.active = ink.id;
  }
  draw(); renderLayers(); scheduleSave();
  return true;
}

// a layer's bounds grown by its parts (units, untransformed)
function growBox(l, b) {
  const gr = growResult(l);
  if (!gr || !gr.box) return b;
  if (!b) return gr.box.slice();
  return [Math.min(b[0], gr.box[0]), Math.min(b[1], gr.box[1]), Math.max(b[2], gr.box[2]), Math.max(b[3], gr.box[3])];
}
