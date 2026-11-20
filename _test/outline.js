// Rig for the Outline sketch brush. Draws a wildstyle-like piece through real pointer events with brush:outlinesketch
// and leaves it in glyph 69 so it can be looked at. Strokes are freehand bars given in picture pixels
// (a 1060 x 390 frame like the F-055 reference): a list of points and a width.
//   await outlineSketch(opts)  ->  { strokes, contours }
// opts.set: Outline node settings for the run, e.g. { line: 0.1, wobble: 0 }; opts.shake: hand wobble in cells.
window.OUTLINE_PIECE = [
  [[[28, 232], [180, 222], [330, 214]], 24],
  [[[112, 322], [190, 268], [262, 214]], 20],
  [[[205, 330], [270, 285], [335, 236]], 18],
  [[[188, 132], [262, 118], [252, 172], [198, 190]], 32],
  [[[232, 215], [300, 168]], 22],
  [[[392, 205], [392, 120], [412, 82], [446, 92], [470, 168]], 18],
  [[[330, 246], [450, 160], [560, 86]], 42],
  [[[418, 306], [530, 210], [640, 122]], 40],
  [[[360, 150], [520, 200], [702, 252]], 34],
  [[[452, 250], [500, 320], [560, 385]], 24],
  [[[500, 100], [600, 72], [640, 92]], 30],
  [[[652, 112], [730, 84], [800, 66]], 30],
  [[[700, 244], [780, 190], [850, 140]], 36],
  [[[760, 322], [830, 270], [900, 222]], 30],
  [[[600, 244], [800, 240], [1000, 238]], 30],
  [[[880, 196], [884, 148], [912, 132], [938, 160], [935, 200]], 16],
  [[[900, 196], [980, 182], [1058, 168]], 26],
  [[[950, 264], [1010, 252], [1058, 238]], 22],
  [[[560, 384], [680, 316], [800, 250]], 14],
];

window.outlineSketch = async (opts = {}) => {
  const S = 50, t = window.typegen, cv = document.querySelector('#cv'); cv.setPointerCapture = () => {};
  const m = t.font.metrics;
  if (t.setMode) t.setMode('font');
  t.font.glyphs[69] = { adv: 1060 / S, cells: new Set(), paths: [], strokes: [] };
  t.selectGlyph(69);
  document.querySelector('#toolbar [data-slot="draw"]').click();
  const pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pressure: 0.5 }));
  const g = () => t.font.glyphs[69];
  const r = cv.getBoundingClientRect(), cx = r.width / 2, cy = r.height / 2;
  t.ui.nib = 'round';
  pe('pointerdown', cx, cy); for (let i = 1; i <= 200; i++) pe('pointermove', cx + Math.min(i, 100), cy); pe('pointerup', cx + 100, cy);
  const probe = g().strokes.pop(), zoom = 100 / (probe.pts[probe.pts.length - 2] - probe.pts[0]), ox = cx - probe.pts[0] * zoom, oy = cy - probe.pts[1] * zoom;
  t.ui.nib = 'brush:outlinesketch'; t.ui.mirror = false;
  const node = t.font.brushes.find(b => b.id === 'outlinesketch').nodes.find(n => n.type === 'outline'), keep = { ...node.params };
  Object.assign(node.params, opts.set || {});
  const shake = opts.shake ?? 0.02, cell = p => [p[0] / S, p[1] / S - m.ascent];
  let c = 0;
  for (const [pts, w] of (opts.strokes || window.OUTLINE_PIECE)) {
    t.ui.brushW = w / S;
    const s = pts.map(p => { const q = cell(p); return [ox + q[0] * zoom, oy + q[1] * zoom]; });
    pe('pointerdown', s[0][0], s[0][1]);
    for (let k = 1; k < s.length; k++) {
      const a = s[k - 1], b = s[k], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let j = 1; j <= n; j++) { c++; pe('pointermove', a[0] + (b[0] - a[0]) * j / n + Math.sin(c * 0.21) * shake * zoom, a[1] + (b[1] - a[1]) * j / n + Math.cos(c * 0.17) * shake * zoom); }
    }
    const e = s[s.length - 1];
    for (let k = 0; k < 4; k++) pe('pointermove', e[0], e[1]);
    pe('pointerup', e[0], e[1]);
  }
  t.refresh();
  // the result, drawn as the reference is: black pen on pale paper
  const W = 1060, H = 400, bc = document.createElement('canvas'); bc.width = W; bc.height = H;
  const bx = bc.getContext('2d');
  bx.fillStyle = '#e9eaec'; bx.fillRect(0, 0, W, H);
  bx.translate(0, m.ascent * S); bx.scale(S, S); bx.fillStyle = '#111'; bx.fill(t.gpath(69).p, 'nonzero');
  document.getElementById('tov')?.remove();
  bc.id = 'tov';
  bc.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#e9eaec;width:100vw;height:100vh;object-fit:contain';
  if (!opts.quiet) document.body.appendChild(bc);
  Object.assign(node.params, keep);
  return { strokes: g().strokes.length, contours: t.gpath(69).cs.length, png: opts.png ? bc.toDataURL('image/png') : undefined };
};

// A denser piece in the manner of the second reference (1518 x 586 frame): a bulky middle of fat bars, thin threads
// (arch loops, a horn, a double line) and a long bar each side. [points, width] in picture pixels.
window.OUTLINE_PIECE2 = [
  [[[70, 350], [300, 345], [560, 330]], 26],
  [[[470, 362], [330, 420], [200, 475]], 13],
  [[[330, 370], [480, 440], [640, 520]], 22],
  [[[300, 215], [420, 200], [555, 185]], 40],
  [[[330, 262], [450, 255], [560, 250]], 55],
  [[[312, 212], [322, 285]], 30],
  [[[380, 300], [520, 310], [650, 330]], 45],
  [[[575, 250], [575, 170], [610, 130], [650, 150], [690, 255]], 15],
  [[[600, 380], [622, 470], [600, 545]], 14],
  [[[640, 300], [720, 220], [790, 140]], 50],
  [[[700, 300], [820, 210], [930, 140]], 55],
  [[[650, 350], [820, 300], [1000, 262]], 70],
  [[[680, 420], [850, 372], [1010, 330]], 65],
  [[[760, 470], [850, 400], [930, 330]], 45],
  [[[900, 170], [930, 250], [950, 340]], 55],
  [[[820, 440], [960, 410], [1100, 380]], 55],
  [[[700, 180], [780, 170], [880, 150]], 35],
  [[[655, 385], [700, 450], [722, 512]], 30],
  [[[950, 200], [1050, 180], [1150, 170]], 45],
  [[[1150, 172], [1120, 230], [1100, 282]], 35],
  [[[1010, 250], [1060, 290], [1100, 330]], 50],
  [[[1000, 352], [1200, 362], [1400, 380], [1515, 386]], 50],
  [[[1100, 330], [1250, 322], [1380, 332]], 45],
  [[[1250, 300], [1255, 240], [1290, 215], [1330, 240], [1340, 335]], 14],
  [[[1125, 195], [1165, 140]], 22],
  [[[1380, 335], [1450, 265], [1515, 212]], 24],
  [[[1385, 385], [1515, 336]], 30],
  [[[1080, 372], [950, 472], [830, 572]], 12],
  [[[1100, 392], [985, 482], [870, 572]], 9],
  [[[1000, 452], [1080, 422], [1170, 392]], 25],
  [[[1105, 470], [1130, 425]], 40],
];

// Puts a piece straight into a private-use glyph (opts.cp, default U+E0F0, so no drawn letter is touched; no pointer events: quick to iterate) and renders it at frame size.
//   await outlineDirect({ piece, frame: [w, h], px, set: { outline: {...}, sharp: {...} } })  ->  { canvas, ms }
window.outlineDirect = async (opts = {}) => {
  const cp = opts.cp || 0xE0F0, t = window.typegen, f = t.font, piece = opts.piece || window.OUTLINE_PIECE2, [FW, FH] = opts.frame || [1518, 586], S = opts.px || 60;
  // a copy of the preset under its own id, so the brush someone is drawing with keeps its settings
  const d = { ...t.BR.defaultBrushes().find(b => b.id === 'outlinesketch'), id: 'outlinetest', name: 'Outline test' };
  d.nodes = d.nodes.map(n => ({ ...n, params: { ...n.params, ...((opts.set && opts.set[n.type]) || {}) } }));
  f.brushes = f.brushes.filter(b => b.id !== d.id).concat([d]);
  if (t.setMode) t.setMode('font');
  const asc = f.metrics.ascent;
  f.glyphs[cp] = { adv: FW / S, cells: new Set(), paths: [], strokes: piece.map(([pts, w], i) => {
    const flat = [];
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 18));
      for (let j = k === 1 ? 0 : 1; j <= n; j++) flat.push((a[0] + (b[0] - a[0]) * j / n) / S, (a[1] + (b[1] - a[1]) * j / n) / S - asc);
    }
    return { w: w / S, pts: flat, s: 1, brush: d.id, seed: 101 + i * 37 };
  }) };
  t.selectGlyph(cp);
  const t0 = performance.now(); t.refresh(); const gp = t.gpath(cp); const ms = Math.round(performance.now() - t0);
  const bc = document.createElement('canvas'); bc.width = FW; bc.height = FH;
  const bx = bc.getContext('2d'); bx.fillStyle = '#e9eaec'; bx.fillRect(0, 0, FW, FH);
  bx.translate(0, asc * S); bx.scale(S, S); bx.fillStyle = '#111'; bx.fill(gp.p, 'nonzero');
  if (!opts.keep) { delete f.glyphs[cp]; f.brushes = f.brushes.filter(b => b.id !== d.id); if (opts.back) t.selectGlyph(opts.back); t.refresh(); }
  return { canvas: bc, ms };
};
