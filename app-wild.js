/* Typegen app: wildstyle pieces in design mode. A wildstyle layer is a box layer (kind 'wild', like a picture or a
   shape) holding its settings, l.wild = { text, seed, palette, off, lean, width, depth, angle }; wildstyle.js (TGWild)
   builds the piece from them, part by part, and this file fits it into the box. File › New wildstyle piece makes one;
   its right-click menu changes the word, the variation, the colours, which parts are drawn, and the lean / thickness /
   block. Check: node --test _test/wildstyle.test.js; look: _test/rigs/wildstyle.html */

/* ---------------- the layer ---------------- */
const WILD_PARTS = [['flares', 'Spikes and arrows'], ['slabs', 'Bars behind'], ['extrude', '3D block'], ['hatch', 'Hatch lines'], ['cuts', 'Cut lines'], ['halo', 'Halo'], ['swoosh', 'Ground strokes']];
const WILD_COLOURS = [['ink', 'Ink: black, white rim'], ['acid', 'Acid: gradient, navy block'], ['chrome', 'Chrome: white, black block']];
const WILD_DIALS = {      // each: the TGWild stage and option it sets, its steps, its default (the default = wildstyle.js's fitted one)
  lean: ['skeleton', 'lean', [0, 0.2, 0.42, 0.6], 0.2, 'Lean'],
  width: ['blades', 'width', [0.3, 0.42, 0.54], 0.42, 'Thickness'],
  depth: ['extrude', 'depth', [0.1, 0.18, 0.26], 0.18, 'Block depth'],
  angle: ['extrude', 'angle', [60, 90, 108, 130], 108, 'Block direction'],
};
defineKind('wild', { noun: 'Wildstyle piece', base: 'Wildstyle', letter: 'W', box: true,
  read: (l, { num }) => ({ wild: wildClean(l.wild), x: num(l.x, 0), y: num(l.y, 0), w: Math.max(0.01, num(l.w, 10)), h: Math.max(0.01, num(l.h, 10)) }),
  write: l => ({ x: l.x, y: l.y, w: l.w, h: l.h, wild: l.wild }),
  copy: l => ({ wild: JSON.parse(JSON.stringify(l.wild)) }),
  paint(l, c) { wildPaint(c, l); },
  texture(l, k) { const tex = wildImage(l, Math.max(k, 1)); return tex ? { tex } : null; },
  count: 'wildstyle',
  title: l => 'Wildstyle: ' + l.wild.text,
  menu: (l, sub) => (l.locked ? [] : wildMenu(l, sub)),
  rasterName: () => 'Wildstyle',
  thumb(l, g) { wildPaint(g, l); return 'ok'; },
});
function wildClean(w) {
  w = w || {};
  const out = { text: String(w.text || 'WILD').slice(0, 40), seed: Math.max(1, Math.round(+w.seed || 1)), palette: WILD_COLOURS.some(c => c[0] === w.palette) ? w.palette : 'acid',
    off: (Array.isArray(w.off) ? w.off : []).filter(k => WILD_PARTS.some(p => p[0] === k)) };
  for (const k in WILD_DIALS) { const v = +w[k]; out[k] = isFinite(v) && w[k] !== null && w[k] !== undefined ? v : WILD_DIALS[k][3]; }
  return out;
}

// The piece and its draw ops, rebuilt only when the settings change.
const WILD_KEPT = new Map();
function wildPiece(l) {
  const key = JSON.stringify(l.wild), kept = WILD_KEPT.get(l.id);
  if (kept && kept.key === key) return kept;
  const w = l.wild, opts = { seed: w.seed, off: w.off };
  for (const k in WILD_DIALS) { const [st, o] = WILD_DIALS[k]; (opts[st] = opts[st] || {})[o] = w[k]; }
  const piece = TGWild.build(w.text, opts), out = { key, piece, ops: TGWild.paint(piece, w.palette) };
  WILD_KEPT.set(l.id, out);
  return out;
}
// Where em (0, 0) lands and how big an em is, so the piece sits whole and centred in the box.
function wildFit(l, piece) {
  const b = piece.bounds, pw = b[2] - b[0], ph = b[3] - b[1], s = Math.min(l.w / pw, l.h / ph);
  return { s, x: l.x + (l.w - pw * s) / 2 - b[0] * s, y: l.y + (l.h - ph * s) / 2 - b[1] * s };
}
// Drawn into c in units (vector: sharp at every zoom).
function wildPaint(c, l) {
  const { piece, ops } = wildPiece(l);
  c.save();
  if (l.flipX || l.flipY) { c.translate(l.x + l.w / 2, l.y + l.h / 2); c.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1); c.translate(-l.x - l.w / 2, -l.y - l.h / 2); }
  TGWild.draw(c, ops, wildFit(l, piece));
  c.restore();
}
// The piece on a canvas the size of its box, k device pixels per unit (for warped and distorted layers).
function wildImage(l, k) {
  const w = Math.max(2, Math.min(4000, Math.ceil(l.w * k))), h = Math.max(2, Math.min(4000, Math.ceil(l.h * k)));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.setTransform(w / l.w, 0, 0, h / l.h, -l.x * w / l.w, -l.y * h / l.h);
  wildPaint(g, { ...l, flipX: false, flipY: false });
  return cv;
}
// The piece as an SVG document (File › Export or right-click: Save wildstyle SVG).
function wildSvg(l) {
  const { piece, ops } = wildPiece(l);
  return TGWild.svg(ops, { bounds: piece.bounds, s: 200 });
}

/* ---------------- making and changing one ---------------- */
// A new piece 640 px wide on screen, in the middle of the view, its height from the piece's own shape.
// a typed word as the letters there are: A–Z and 0–9, an accented letter without its accent. null (said): none of them
function wildWord(t) {
  const up = String(t || '').trim().toUpperCase().normalize('NFD').replace(/\p{M}/gu, ''), has = c => c === ' ' || !!TGWild.GLYPHS[c];
  const word = [...up].filter(has).join('').replace(/ +/g, ' ').trim(), out = [...new Set([...up].filter(c => !has(c)))].join(' ');
  if (!word) { if (up) toast('Wildstyle has the letters A to Z and the numbers: none of them in that word'); return null; }
  if (out) toast(`Left out: ${out} (Wildstyle has the letters A to Z and the numbers)`);
  return word;
}
const wildAsk = (text, value, ok, then) => askText({ text, value, ok, note: 'Letters A to Z and numbers', check: v => ([...v.toUpperCase().normalize('NFD')].some(c => c !== ' ' && TGWild.GLYPHS[c]) ? '' : 'Wildstyle has the letters A to Z and the numbers: none of them in that word') }, then);
function newWildLayer(text) {
  if (!designing()) return;
  if (text === undefined) return wildAsk('Word for the wildstyle piece', 'WILD', 'Create', newWildLayer);
  text = wildWord(text);
  if (!text) return;
  const wild = wildClean({ text, seed: 1 + Math.floor(Math.random() * 99999) });
  const l = { id: layerId('W'), kind: 'wild', name: 'Wildstyle ' + wild.text, visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 1, h: 1, wild };
  const b = wildPiece(l).piece.bounds, w = Math.min(640, cw * 0.6) / view.z, h = w * (b[3] - b[1]) / (b[2] - b[0]);
  const c = viewMid();
  Object.assign(l, { x: c[0] - w / 2, y: c[1] - h / 2, w, h });
  checkpoint();
  insertLayer(l); placeInSight([l]);
  setTool('move');
  selectLayer(l.id);
  renderLayers(); scheduleSave(); draw();
}
function wildSet(id, patch) {
  const l = layerById(id);
  if (!l || l.kind !== 'wild' || JSON.stringify(wildClean({ ...l.wild, ...patch })) === JSON.stringify(l.wild)) return;      // (the setting it has already: no step)
  const own = l.name === 'Wildstyle ' + l.wild.text;      // (a name given by hand stays)
  checkpoint();
  l.wild = wildClean({ ...l.wild, ...patch });
  if (patch.text && own) l.name = 'Wildstyle ' + l.wild.text;
  draw(); scheduleSave(); renderLayers();
}
// The right-click menu's rows for a wildstyle layer; sub(items) opens a list beside the menu.
function wildMenu(l, sub) {
  const w = l.wild, id = l.id;
  return [
    { label: 'Edit word…', run: () => wildAsk('Word', w.text, 'Change', v => { const t = wildWord(v); if (t && t !== w.text) wildSet(id, { text: t }); }) },
    { label: 'New variation', kbd: '', run: () => wildSet(id, { seed: 1 + Math.floor(Math.random() * 99999) }) },
    { label: 'Colours', more: true, run: sub(WILD_COLOURS.map(([k, name]) => ({ label: name, checked: w.palette === k, run: () => wildSet(id, { palette: k }) }))) },
    { label: 'Parts', more: true, run: sub(WILD_PARTS.map(([k, name]) => ({ label: name, checked: !w.off.includes(k), run: () => wildSet(id, { off: w.off.includes(k) ? w.off.filter(x => x !== k) : [...w.off, k] }) }))) },
    ...Object.entries(WILD_DIALS).map(([k, [, , steps, , name]]) => ({ label: name, more: true, run: sub(steps.map(v => ({ label: String(v), checked: Math.abs(w[k] - v) < 1e-9, run: () => wildSet(id, { [k]: v }) }))) })),
    { label: 'Save wildstyle SVG', run: () => download(wildSvg(l), (w.text || 'wildstyle').toLowerCase() + '.svg', 'image/svg+xml') },
  ];
}

/* ----- the same settings in Properties › Wildstyle (they were only in the right-click menu, where nobody looked) ----- */
PI.wild = '<path d="M2 12l4-9 1.500 5L12 2l-2 6 4 1-8 5 1-4z"/>';
LY_SECTIONS.unshift(['wild', 'Wildstyle: word, variation, colours, thickness, block, parts']);
function wildRows(l) {
  const id = l.id, w = () => layerById(id).wild, put = o => { const x = layerById(id); x.wild = wildClean({ ...x.wild, ...o }); };
  const word = mk('input', { className: 'f3p-name', value: l.wild.text, title: 'The word (letters A to Z and numbers)', maxLength: 40 });
  word.setAttribute('aria-label', 'The word');
  word.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') word.blur(); });
  word.addEventListener('change', () => { const t = wildWord(word.value); if (t && t !== w().text) wildSet(id, { text: t }); else word.value = w().text; });
  const dial = (k, name, steps) => { const u = k === 'angle' ? 1 : 100, of = v => Math.round(v * u); return pSlider('wild', name, of(steps[0]), of(steps[steps.length - 1]), 1, () => of(w()[k]), v => put({ [k]: v / u }), v => v + (u === 1 ? '°' : '%')); };
  return [word,
    tools(pAction('wild', 'New variation: the same word put together another way', () => wildSet(id, { seed: 1 + Math.floor(Math.random() * 99999) }))),
    pSelect('colour', 'Colours', WILD_COLOURS, () => w().palette, v => put({ palette: v })),
    ...Object.entries(WILD_DIALS).map(([k, [, , steps, , name]]) => dial(k, name, steps)),
    tools(...WILD_PARTS.map(([k, name]) => pToggle('wild', name, () => !w().off.includes(k), on => put({ off: on ? w().off.filter(q => q !== k) : [...w().off, k] }))))];
}
{ const rows0 = sectionRows; sectionRows = function (key, l) { return key === 'wild' ? wildRows(l) : rows0.apply(this, arguments); }; }

/* ---------------- the Wildstyle look: a drawing layer painted like a real piece ---------------- */
// A brush draws one stroke at a time in one colour, and the layer fills all strokes together, so shards melt into one
// black mass. A piece is painted shard by shard instead: each one's block (white / grey faces, black edges, hatching),
// then its face with a white edge that parts it from everything painted before it, the whole piece inside a white rim
// with a black line. So a drawing layer can take the Wildstyle look (l.wildLook = 'ink' | 'acid' | 'chrome', saved):
// the brush still makes every stroke's shards (its nodes up to Wildstyle shards: width, pressure, corners...), and the
// layer paints them, in drawing order, through wildstyle.js's own passes (TGWild.paint) and colourways. Right-click the
// canvas › Wildstyle look. Strokes drawn with other brushes are drawn as usual, on top.
const WILD_LOOKS = [['ink', 'Ink: black, white rim'], ['acid', 'Acid: gradient, navy block'], ['chrome', 'Chrome: white, black block']];
// the Wildstyle brush, or a brush made from it: any with a Wildstyle shards node
const wildBrushOf = id => (id && (font.brushes || []).find(b => b.id === id && (id === 'wildstyle' || b.nodes.some(n => n.type === 'wildShards')))) || null;
const wildIs = st => !!st && (st.brush === 'wildstyle' || !!wildBrushOf(st.brush));
const inkUsesWild = l => !!(l && l.kind === 'ink' && (l.strokes || []).some(wildIs));
const wildLookOn = l => !!(l && l.kind === 'ink' && WILD_LOOKS.some(x => x[0] === l.wildLook) && inkUsesWild(l));
// Alt + draw carves: only where the look can show it (elsewhere Alt + drag is the brush's size, as with any brush)
const wildCarves = () => designing() && tool === 'brush' && !!wildBrushOf(brushId()) && wildLookOn(G());
const WILD_EM = 14.8;      // the reference: a letter's height is 14.8 shards' widest (wild_shards.py: em 193 px, widest 13 px)
const wildDepth = () => (typeof location !== 'undefined' && typeof URLSearchParams !== 'undefined' && +new URLSearchParams(location.search).get('wilddepth')) || 0.28;      // the block's depth in em: the reference's block and rim reach a median 0.30 em below its lowest black (wild_shards.py); ?wilddepth= for measuring
const WILD_INK_KEPT = new WeakMap();
// The layer as a TGWild piece: every Wildstyle stroke's shards, in drawing order, in em (one letter height), with the
// block and hatching worked out by wildstyle.js; kept until the strokes or the look change.
function wildInkPiece(l) {
  const key = JSON.stringify([l.wildLook, l.wildParts, l.strokes, (font.brushes || []).filter(b => wildBrushOf(b.id))]), kept = WILD_INK_KEPT.get(l);
  if (kept && kept.key === key) return kept;
  const B = Locks.live();
  const polys = [], widths = [], carves = [];      // (carves: an Alt stroke's blades, white, each after the shards drawn before it)
  for (const st of l.strokes || []) {
    const brush = wildBrushOf(st.brush), node = brush && brush.nodes.find(n => n.type === 'wildShards');
    if (!node) continue;
    const pts = []; for (let i = 0; i + 1 < st.pts.length; i += 2) pts.push([st.pts[i], st.pts[i + 1]]);
    if (pts.length < 2) continue;
    const pr = st.pr && st.pr.length === pts.length ? st.pr : pts.map(() => 1);
    const v = B.run(brush, [{ pts, pr }], st.w, st.seed || 1, node.id);
    for (const c of (v && v.contours) || []) {
      if (c.part) continue;      // (parting pieces: the look draws its own parting lines)
      const P = c.filter(g => g[0] === 'M' || g[0] === 'L').map(g => [g[1], g[2]]);
      let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }
      if (P.length >= 3 && a > 0) { if (st.neg) carves.push({ poly: P, after: polys.length - 1 }); else polys.push(P); }
    }
    if (!st.neg) widths.push(st.w * 1.6 * Math.max(...pr));
  }
  if (!polys.length) { const out = { key, ops: [], s: 1 }; WILD_INK_KEPT.set(l, out); return out; }
  widths.sort((a, b) => a - b);
  // em, one letter's height: from the shards' width at the reference's ratio, but never more than the reference's share of
  // the drawing's own height (0.6 of its black): thin bars drawn tall must not get a block deeper than their letters
  let y0 = Infinity, y1 = -Infinity;
  for (const P of polys) for (const q of P) { if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
  const em = Math.max(1e-3, Math.min(widths[widths.length >> 1] * WILD_EM, (y1 - y0) * 0.6));
  const pc = { text: '', plane: true, blades: polys.map(P => wildAxis(P.map(q => [q[0] / em, q[1] / em]))), carves: carves.map(c => ({ after: c.after, poly: c.poly.map(q => [q[0] / em, q[1] / em]) })) };      // (plane: all blocks behind all faces, as an extruded piece)
  // the piece's own parts round what was drawn (wildstyle.js's stages, each seeded from the drawing): long spikes off the
  // sides and arrows off the top, bars behind, white cut lines inside the shards, the halo; then the block and hatching
  const seed = polys.length * 7919 + Math.round(em * 1000);
  const parts = l.wildParts || {};
  if (parts.flares !== false) TGWild.STAGES.flares(pc, {}, TGWild.rng(seed + 1));
  if (parts.slabs !== false) TGWild.STAGES.slabs(pc, { count: 5 }, TGWild.rng(seed + 2));
  if (parts.cuts !== false) TGWild.STAGES.cuts(pc, {}, TGWild.rng(seed + 3));
  if (parts.halo !== false) TGWild.STAGES.halo(pc, {}, TGWild.rng(seed + 4));
  TGWild.STAGES.extrude(pc, { angle: 78, depth: wildDepth() });      // (the reference's block: nearly straight down)
  TGWild.STAGES.hatch(pc, {}, TGWild.rng(seed + 5));
  let b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const P of TGWild.silhouette(pc)) for (const q of P) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); }
  if (pc.halo) { const h = pc.halo; b = [Math.min(b[0], h.cx - h.rx), Math.min(b[1], h.cy - h.ry), Math.max(b[2], h.cx + h.rx), Math.max(b[3], h.cy + h.ry)]; }      // (the halo floats above)
  pc.bounds = b;
  const pal = TGWild.PALETTES[l.wildLook] || TGWild.PALETTES.ink, pad = (pal.rimW || 0) + (pal.rimLineW || 0);      // (the rim reaches past the silhouette)
  const out = { key, ops: TGWild.paint(pc, l.wildLook, { passes: ['rim', 'slab', 'body', 'cuts', 'halo'] }), s: em, bounds: [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad] };
  WILD_INK_KEPT.set(l, out);
  return out;
}
// A shard as the piece's stages see a blade: its outline and its long axis (P to Q through its middle), the direction
// across it (n) and half its width (hs, he), found from the outline alone (its longest direction).
function wildAxis(poly) {
  let cx = 0, cy = 0; for (const q of poly) { cx += q[0]; cy += q[1]; } cx /= poly.length; cy /= poly.length;
  let xx = 0, xy = 0, yy = 0; for (const q of poly) { const dx = q[0] - cx, dy = q[1] - cy; xx += dx * dx; xy += dx * dy; yy += dy * dy; }
  const a = 0.5 * Math.atan2(2 * xy, xx - yy), u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]];
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (const q of poly) { const s = (q[0] - cx) * u[0] + (q[1] - cy) * u[1], t = (q[0] - cx) * n[0] + (q[1] - cy) * n[1]; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  const hw = (t1 - t0) / 2;
  return { poly, P: [cx + u[0] * s0, cy + u[1] * s0], Q: [cx + u[0] * s1, cy + u[1] * s1], u, n, hs: hw, he: hw };
}
// Painted into c in the layer's units (from paintLayer, in place of the plain ink fill).
function wildLookPaint(c, l) {
  const { ops, s } = wildInkPiece(l);
  TGWild.draw(c, ops, { s, x: 0, y: 0 });
  const rest = (l.strokes || []).filter(st => !wildIs(st));      // other brushes' strokes: plain ink, on top
  if (rest.length) { const p = new Path2D(toD(buildContours({ ...l, strokes: rest }))); c.fillStyle = l.color || '#111111'; c.fill(p, 'nonzero'); }
}
// The look's parts round what was drawn (l.wildParts[key] = false turns one off; saved)
const WILD_LOOK_PARTS = [['flares', 'Spikes and arrows'], ['slabs', 'Bars behind'], ['cuts', 'Cut lines'], ['halo', 'Halo']];
function setWildPart(l, k) {
  if (!l || l.kind !== 'ink') return;
  checkpoint();
  const wp = { ...(l.wildParts || {}) };
  if (wp[k] === false) delete wp[k]; else wp[k] = false;
  if (Object.keys(wp).length) l.wildParts = wp; else delete l.wildParts;
  draw(); scheduleSave(); renderLayers();
}
// [x0, y0, x1, y1] of everything the look paints (rim and spikes included), in the layer's units, or null
function wildLookBounds(l) {
  const k = wildInkPiece(l);
  return k.bounds ? k.bounds.map(v => v * k.s) : null;
}
function setWildLook(l, look) {
  if (!l || l.kind !== 'ink') return;
  checkpoint();
  if (look) l.wildLook = look; else delete l.wildLook;
  draw(); scheduleSave(); renderLayers();
}
