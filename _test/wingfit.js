// Overlay test for the Wing blade brush. Draws a reference with the brush through real pointer events (a few strokes,
// each given in the picture's pixels: root, tip, width at the root), then lays the result over the picture.
//   await wingFit('pair' | 'cross', opts)  ->  { iou, covered, onRef, strokes }
//   iou     = overlap / union of the two shapes (100 = identical)
//   covered = share of the reference's ink the brush also inked;  onRef = share of the brush's ink that is on the reference
// The view: white = both, blue = reference only (missing), red = brush only (extra).
// opts.fins: the brush's Fins setting for the run (default 0: every spike is a Shard placed by hand);
// opts.auto: every stroke is drawn with the Auto piece (the brush decides what it is); `kinds` in the result lists what it chose;
// opts.set: brush settings for the run, e.g. { weld: 0 }; opts.only: 'lance' draws the lances alone; opts.shake: hand wobble in cells (default 0.03).
// The strokes below were placed by eye, then nudged by wingTune (root, tip, width, piece) until the overlap stopped improving.
window.WING_REFS = {
  // mirrored pair: the left half is drawn with Mirror on. The "20" / "22" lettering is left out of the score.
  pair: { src: 'references/wing/wing-ref-pair.png', scale: 48, mirror: true, axis: 355, skip: [[120, 70, 225, 110], [490, 70, 595, 110]], strokes: [
    ['', [310, 163], [38, 531], 28],
    ['', [320, 162], [322, 540], 29],
    ['shard', [285, 141], [347, 54], 52],
    ['shard', [308, 119], [248, 71], 30],
    ['', [305, 178], [240, 85], 21],
    ['spike', [286, 110], [273, 76], 20],
    ['spike', [286, 163], [251, 157], 17],
    ['', [242, 216], [235, 138], 22],
    ['', [257, 207], [211, 194], 18],
    ['', [257, 232], [210, 233], 25],
  ] },
  cross: { src: 'references/wing/wing-ref-cross.png', scale: 58, mirror: false, skip: [], strokes: [
    ['plate', [300, 228], [56, 323], 53],
    ['', [357, 218], [153, 62], 27],
    ['', [235, 211], [108, 66], 34],
    ['', [487, 205], [730, 72], 43],
    ['', [403, 291], [716, 326], 47],
    ['', [486, 179], [316, 105], 33],
    ['spike', [167, 160], [107, 134], 12],
    ['', [204, 206], [153, 190], 13],
    ['', [374, 218], [361, 161], 23],
    ['', [464, 236], [434, 111], 41],
    ['', [487, 175], [495, 128], 24],
    ['plate', [357, 305], [457, 327], 22],
    ['', [422, 308], [351, 326], 19],
  ] },
};
window.wingFit = async (which = 'pair', opts = {}) => {
  const R = window.WING_REFS[which], S = R.scale, t = window.typegen, cv = document.querySelector('#cv'); cv.setPointerCapture = () => {};
  const img = await createImageBitmap(await (await fetch(R.src + '?' + Date.now())).blob());
  const W = img.width, H = img.height, m = t.font.metrics;
  const rc = document.createElement('canvas'); rc.width = W; rc.height = H;
  const rx = rc.getContext('2d', { willReadFrequently: true }); rx.drawImage(img, 0, 0);
  const rd = rx.getImageData(0, 0, W, H).data, ref = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ref[i] = rd[i * 4 + 2] > 120 && rd[i * 4 + 2] > rd[i * 4] + 30 ? 1 : 0;
  for (const [x0, y0, x1, y1] of R.skip) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) ref[y * W + x] = 0;

  if (t.setMode) t.setMode('font');      // the rig draws into a glyph, not into a lettering piece
  t.font.glyphs[69] = { adv: 2 * (opts.axis ?? R.axis ?? W / 2) / S, cells: new Set(), paths: [], strokes: [] };   // the mirror line is the middle of the glyph
  t.selectGlyph(69);
  document.querySelector('#toolbar [data-slot="draw"]').click();
  const pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pressure: 0.5 }));
  const g = () => t.font.glyphs[69];
  const r = cv.getBoundingClientRect(), cx = r.width / 2, cy = r.height / 2;
  t.ui.nib = 'round';
  pe('pointerdown', cx, cy); for (let i = 1; i <= 200; i++) pe('pointermove', cx + Math.min(i, 100), cy); pe('pointerup', cx + 100, cy);
  const probe = g().strokes.pop(), zoom = 100 / (probe.pts[probe.pts.length - 2] - probe.pts[0]), ox = cx - probe.pts[0] * zoom, oy = cy - probe.pts[1] * zoom;
  t.ui.nib = 'brush:wingblade'; t.ui.mirror = R.mirror;
  const node = t.BR.wingNode(t.font.brushes.find(b => b.id === 'wingblade')), keep = { ...node.params };
  node.params.fins = opts.fins ?? 0;
  Object.assign(node.params, opts.set || {});
  const shake = opts.shake ?? 0.03, cell = p => [p[0] / S, p[1] / S - m.ascent];
  let c = 0;
  for (const [kind, a, b, w] of (opts.strokes || R.strokes)) {
    if (opts.only === 'lance' && kind) continue;
    t.ui.wing = opts.auto ? 'auto' : kind; t.ui.brushW = w / S;
    const A = cell(a), B = cell(b), s = [[ox + A[0] * zoom, oy + A[1] * zoom], [ox + B[0] * zoom, oy + B[1] * zoom]];
    pe('pointerdown', s[0][0], s[0][1]);
    const n = Math.max(1, Math.ceil(Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1])));
    for (let j = 1; j <= n; j++) { c++; pe('pointermove', s[0][0] + (s[1][0] - s[0][0]) * j / n + Math.sin(c * 0.21) * shake * zoom, s[0][1] + (s[1][1] - s[0][1]) * j / n + Math.cos(c * 0.17) * shake * zoom); }
    for (let k = 0; k < 40; k++) pe('pointermove', s[1][0], s[1][1]);
    pe('pointerup', s[1][0], s[1][1]);
  }
  t.ui.wing = '';
  t.refresh();

  const bc = document.createElement('canvas'); bc.width = W; bc.height = H;
  const bx = bc.getContext('2d', { willReadFrequently: true });
  bx.translate(0, m.ascent * S); bx.scale(S, S); bx.fillStyle = '#000'; bx.fill(t.gpath(69).p, 'nonzero');
  const bd = bx.getImageData(0, 0, W, H).data;
  document.getElementById('tov')?.remove();
  const oc = document.createElement('canvas'); oc.id = 'tov'; oc.width = W; oc.height = H;
  oc.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#000;width:100vw;height:100vh;object-fit:contain';
  const octx = oc.getContext('2d'), od = octx.createImageData(W, H);
  let both = 0, onlyRef = 0, onlyBrush = 0;
  for (let i = 0; i < W * H; i++) {
    const a = ref[i], b = bd[i * 4 + 3] > 127;
    if (a && b) both++; else if (a) onlyRef++; else if (b) onlyBrush++;
    const col = a && b ? [235, 235, 235] : a ? [60, 110, 255] : b ? [255, 60, 60] : [0, 0, 0];
    od.data[i * 4] = col[0]; od.data[i * 4 + 1] = col[1]; od.data[i * 4 + 2] = col[2]; od.data[i * 4 + 3] = 255;
  }
  octx.putImageData(od, 0, 0);
  if (opts.crop) {            // [x0, y0, x1, y1] in picture pixels: show that part enlarged
    const [x0, y0, x1, y1] = opts.crop, zc = document.createElement('canvas'); zc.width = (x1 - x0) * 3; zc.height = (y1 - y0) * 3;
    const zx = zc.getContext('2d'); zx.imageSmoothingEnabled = false; zx.drawImage(oc, x0, y0, x1 - x0, y1 - y0, 0, 0, zc.width, zc.height);
    zc.id = 'tov'; zc.style.cssText = oc.style.cssText; if (!opts.quiet) document.body.appendChild(zc);
  } else if (!opts.quiet) document.body.appendChild(oc);
  Object.assign(node.params, keep);
  const pc = v => Math.round(v * 1000) / 10;
  return { iou: pc(both / (both + onlyRef + onlyBrush)), covered: pc(both / (both + onlyRef)), onRef: pc(both / (both + onlyBrush)), strokes: g().strokes.length,
    kinds: g().strokes.filter(s => !s.fl).map(s => s.kind || 'lance').join(' ') };
};

// Best case for the brush's shape language: the same strokes are put into the glyph directly and each one's root, tip,
// width and piece are nudged, one at a time, for as long as the overlap improves. What is left over after this is what
// the pieces themselves cannot draw. Returns the tuned strokes (paste them into WING_REFS) and the score.
//   await wingTune('pair' | 'cross', { rounds: 3, kinds: true })
window.wingTune = async (which = 'pair', opts = {}) => {
  const R = window.WING_REFS[which], S = R.scale, t = window.typegen, m = t.font.metrics;
  const img = await createImageBitmap(await (await fetch(R.src + '?' + Date.now())).blob());
  const W = img.width, H = img.height, rc = document.createElement('canvas'); rc.width = W; rc.height = H;
  const rx = rc.getContext('2d', { willReadFrequently: true }); rx.drawImage(img, 0, 0);
  const rd = rx.getImageData(0, 0, W, H).data, ref = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ref[i] = rd[i * 4 + 2] > 120 && rd[i * 4 + 2] > rd[i * 4] + 30 ? 1 : 0;
  for (const [x0, y0, x1, y1] of R.skip) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) ref[y * W + x] = 0;
  const node = t.BR.wingNode(t.font.brushes.find(b => b.id === 'wingblade')), keep = { ...node.params };
  node.params.fins = 0; Object.assign(node.params, opts.set || {});
  const bc = document.createElement('canvas'); bc.width = W; bc.height = H;
  const bx = bc.getContext('2d', { willReadFrequently: true });
  const mid = (opts.axis ?? R.axis ?? W / 2) / S, strokes = (opts.strokes || R.strokes).map(s => [s[0], s[1].slice(), s[2].slice(), s[3]]);
  const score = () => {
    const list = [];
    for (const [kind, a, b, w] of strokes) {
      const st = { w: w / S, pts: [a[0] / S, a[1] / S - m.ascent, b[0] / S, b[1] / S - m.ascent], brush: 'wingblade', s: 1, seed: 1 };
      if (kind) st.kind = kind;
      list.push(st);
      if (R.mirror) list.push({ ...st, pts: st.pts.map((v, i) => i % 2 ? v : 2 * mid - v), fl: 1 });
    }
    t.font.glyphs[69] = { adv: 2 * mid, cells: new Set(), paths: [], strokes: list };
    t.refresh();
    bx.setTransform(1, 0, 0, 1, 0, 0); bx.clearRect(0, 0, W, H); bx.setTransform(S, 0, 0, S, 0, m.ascent * S); bx.fill(t.gpath(69).p, 'nonzero');
    const bd = bx.getImageData(0, 0, W, H).data;
    let both = 0, any = 0;
    for (let i = 0; i < W * H; i++) { const a = ref[i], b = bd[i * 4 + 3] > 127; if (a && b) both++; if (a || b) any++; }
    return both / any;
  };
  if (t.setMode) t.setMode('font');      // the rig draws into a glyph, not into a lettering piece
  t.selectGlyph(69);
  let best = score();
  const start = best, KINDS = ['', 'spike', 'shard', 'plate'];
  for (let round = 0; round < (opts.rounds || 3); round++) for (const step of [6, 3, 1]) for (const s of strokes) {
    if (opts.kinds !== false && step === 6) { const was = s[0]; let bk = was; for (const k of KINDS) { s[0] = k; const v = score(); if (v > best + 1e-5) { best = v; bk = k; } } s[0] = bk; }
    const tryIt = (get, set) => { for (const d of [step, -step]) for (;;) { const was = get(); set(was + d); const v = score(); if (v > best + 1e-5) best = v; else { set(was); break; } } };
    tryIt(() => s[1][0], v => s[1][0] = v); tryIt(() => s[1][1], v => s[1][1] = v);
    tryIt(() => s[2][0], v => s[2][0] = v); tryIt(() => s[2][1], v => s[2][1] = v);
    tryIt(() => s[3], v => s[3] = Math.max(4, v));
  }
  score();
  Object.assign(node.params, keep);
  const pc = v => Math.round(v * 1000) / 10;
  return { before: pc(start), after: pc(best), strokes: JSON.stringify(strokes) };
};
