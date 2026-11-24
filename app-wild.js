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

/* ---------------- the Wildstyle brush's rim: a Layer Style on the drawing layer ---------------- */
// The reference's ink treatment draws a white band round the whole piece with a thin black line outside it. A brush sees
// one stroke at a time, so the band goes on the drawing layer instead, as two outside Layer Style strokes (black, a
// little wider, under white): the layer sees all its strokes at once. Sized from the layer's own strokes (the reference:
// band 0.27 of a shard's width, line a fifth of that). Right-click the canvas › Wildstyle rim turns it on and off.
const WILD_RIM = { band: 0.27, line: 0.06 };
const inkUsesWild = l => !!(l && l.kind === 'ink' && (l.strokes || []).some(s => s.brush === 'wildstyle'));
// the rim is told by its shape (a saved style keeps no marks): a black outside stroke straight followed by a narrower
// white one; the index of the black one, or -1
const outStroke = (s, col) => s && s.type === 'stroke' && s.position === 'outside' && s.fill === 'color' && String(s.color).toLowerCase() === col;
const wildRimAt = list => { for (let i = 0; i + 1 < list.length; i++) if (outStroke(list[i], '#000000') && outStroke(list[i + 1], '#ffffff') && list[i].size > list[i + 1].size) return i; return -1; };
function wildRimOn(l) { return !!(l && l.fx && wildRimAt(l.fx.layer || []) >= 0); }
function wildRim(l) {
  if (!l || l.kind !== 'ink') return;
  const ws = (l.strokes || []).filter(s => s.brush === 'wildstyle').map(s => +s.w).filter(v => v > 0).sort((a, b) => a - b);
  const sw = ws.length ? ws[ws.length >> 1] : 0.5, shard = sw * 1.6;      // (a Wildstyle shard is 1.6 stroke widths at its widest)
  checkpoint();
  const fx = layerFx(l), at = wildRimAt(fx.layer);
  fx.layer = fx.layer.slice();
  if (at >= 0) fx.layer.splice(at, 2);
  else fx.layer.push(
    { ...TGLayerFx.make('stroke'), on: true, position: 'outside', fill: 'color', color: '#000000', size: shard * (WILD_RIM.band + WILD_RIM.line) },
    { ...TGLayerFx.make('stroke'), on: true, position: 'outside', fill: 'color', color: '#ffffff', size: shard * WILD_RIM.band });
  l.fx = fx;
  draw(); scheduleSave(); renderLayers();
}
