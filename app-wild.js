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
function newWildLayer(text) {
  if (!designing()) return;
  if (text === undefined) text = prompt('Word for the wildstyle piece', 'WILD');
  if (!text || !text.trim()) return;
  const wild = wildClean({ text: text.trim().toUpperCase(), seed: 1 + Math.floor(Math.random() * 99999) });
  const l = { id: layerId('W'), kind: 'wild', name: 'Wildstyle ' + wild.text, visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 1, h: 1, wild };
  const b = wildPiece(l).piece.bounds, w = Math.min(640, cw * 0.6) / view.z, h = w * (b[3] - b[1]) / (b[2] - b[0]);
  const c = [(cw / 2 - view.x) / view.z, (chh / 2 - view.y) / view.z];
  Object.assign(l, { x: c[0] - w / 2, y: c[1] - h / 2, w, h });
  checkpoint();
  insertLayer(l);
  setTool('move');
  selectLayer(l.id);
  renderLayers(); scheduleSave(); draw();
}
function wildSet(id, patch) {
  const l = layerById(id);
  if (!l || l.kind !== 'wild') return;
  checkpoint();
  l.wild = wildClean({ ...l.wild, ...patch });
  if (patch.text) l.name = 'Wildstyle ' + l.wild.text;
  draw(); scheduleSave(); renderLayers();
}
// The right-click menu's rows for a wildstyle layer; sub(items) opens a list beside the menu.
function wildMenu(l, sub) {
  const w = l.wild, id = l.id;
  return [
    { label: 'Edit word…', run: () => { const t = prompt('Word', w.text); if (t && t.trim()) wildSet(id, { text: t.trim().toUpperCase() }); } },
    { label: 'New variation', kbd: '', run: () => wildSet(id, { seed: 1 + Math.floor(Math.random() * 99999) }) },
    { label: 'Colours', more: true, run: sub(WILD_COLOURS.map(([k, name]) => ({ label: name, checked: w.palette === k, run: () => wildSet(id, { palette: k }) }))) },
    { label: 'Parts', more: true, run: sub(WILD_PARTS.map(([k, name]) => ({ label: name, checked: !w.off.includes(k), run: () => wildSet(id, { off: w.off.includes(k) ? w.off.filter(x => x !== k) : [...w.off, k] }) }))) },
    ...Object.entries(WILD_DIALS).map(([k, [, , steps, , name]]) => ({ label: name, more: true, run: sub(steps.map(v => ({ label: String(v), checked: Math.abs(w[k] - v) < 1e-9, run: () => wildSet(id, { [k]: v }) }))) })),
    { label: 'Save wildstyle SVG', run: () => download(wildSvg(l), (w.text || 'wildstyle').toLowerCase() + '.svg', 'image/svg+xml') },
  ];
}

/* ---------------- the Wildstyle look: a drawing layer painted like a real piece ---------------- */
// A brush draws one stroke at a time in one colour, and the layer fills all strokes together, so shards melt into one
// black mass. A piece is painted shard by shard instead: each one's block (white / grey faces, black edges, hatching),
// then its face with a white edge that parts it from everything painted before it, the whole piece inside a white rim
// with a black line. So a drawing layer can take the Wildstyle look (l.wildLook = 'ink' | 'acid' | 'chrome', saved):
// the brush still makes every stroke's shards (its nodes up to Wildstyle shards: width, pressure, corners...), and the
// layer paints them, in drawing order, through wildstyle.js's own passes (TGWild.paint) and colourways. Right-click the
// canvas › Wildstyle look. Strokes drawn with other brushes are drawn as usual, on top.
const WILD_LOOKS = [['ink', 'Ink: black, white rim'], ['acid', 'Acid: gradient, navy block'], ['chrome', 'Chrome: white, black block']];
const inkUsesWild = l => !!(l && l.kind === 'ink' && (l.strokes || []).some(s => s.brush === 'wildstyle'));
const wildLookOn = l => !!(l && l.kind === 'ink' && WILD_LOOKS.some(x => x[0] === l.wildLook) && inkUsesWild(l));
const WILD_EM = 14.8;      // the reference: a letter's height is 14.8 shards' widest (wild_shards.py: em 193 px, widest 13 px)
const WILD_INK_KEPT = new WeakMap();
// The layer as a TGWild piece: every Wildstyle stroke's shards, in drawing order, in em (one letter height), with the
// block and hatching worked out by wildstyle.js; kept until the strokes or the look change.
function wildInkPiece(l) {
  const key = JSON.stringify([l.wildLook, l.strokes, (font.brushes || []).filter(b => b.id === 'wildstyle')]), kept = WILD_INK_KEPT.get(l);
  if (kept && kept.key === key) return kept;
  const B = Locks.live(), brush = font.brushes.find(b => b.id === 'wildstyle'), node = brush && brush.nodes.find(n => n.type === 'wildShards');
  const polys = [], widths = [];
  for (const st of l.strokes || []) {
    if (st.brush !== 'wildstyle' || !node) continue;
    const pts = []; for (let i = 0; i + 1 < st.pts.length; i += 2) pts.push([st.pts[i], st.pts[i + 1]]);
    if (pts.length < 2) continue;
    const pr = st.pr && st.pr.length === pts.length ? st.pr : pts.map(() => 1);
    const v = B.run(brush, [{ pts, pr }], st.w, st.seed || 1, node.id);
    for (const c of (v && v.contours) || []) {
      if (c.part) continue;      // (parting pieces: the look draws its own parting lines)
      const P = c.filter(g => g[0] === 'M' || g[0] === 'L').map(g => [g[1], g[2]]);
      let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }
      if (P.length >= 3 && a > 0) polys.push(P);
    }
    widths.push(st.w * 1.6 * Math.max(...pr));
  }
  if (!polys.length) { const out = { key, ops: [], s: 1 }; WILD_INK_KEPT.set(l, out); return out; }
  widths.sort((a, b) => a - b);
  const em = Math.max(1e-3, widths[widths.length >> 1] * WILD_EM);
  const pc = { text: '', plane: true, blades: polys.map(P => ({ poly: P.map(q => [q[0] / em, q[1] / em]) })) };      // (plane: all blocks behind all faces, as an extruded piece)
  TGWild.STAGES.extrude(pc, { angle: 78, depth: 0.15 });
  TGWild.STAGES.hatch(pc, {}, TGWild.rng(0x5eed + polys.length));
  let b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const P of TGWild.silhouette(pc)) for (const q of P) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); }
  pc.bounds = b;
  const out = { key, ops: TGWild.paint(pc, l.wildLook, { passes: ['rim', 'body'] }), s: em };
  WILD_INK_KEPT.set(l, out);
  return out;
}
// Painted into c in the layer's units (from paintLayer, in place of the plain ink fill).
function wildLookPaint(c, l) {
  const { ops, s } = wildInkPiece(l);
  TGWild.draw(c, ops, { s, x: 0, y: 0 });
  const rest = (l.strokes || []).filter(st => st.brush !== 'wildstyle');      // other brushes' strokes: plain ink, on top
  if (rest.length) { const p = new Path2D(toD(buildContours({ ...l, strokes: rest }))); c.fillStyle = l.color || '#111111'; c.fill(p, 'nonzero'); }
}
function setWildLook(l, look) {
  if (!l || l.kind !== 'ink') return;
  checkpoint();
  if (look) l.wildLook = look; else delete l.wildLook;
  draw(); scheduleSave(); renderLayers();
}
