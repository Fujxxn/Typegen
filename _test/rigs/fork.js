// Test rig: draws a branched blade freehand in the real app with mouse-like pointer events, several ways,
// and compares each result with the same blades in the reference picture.
window.forkTest = async (opts = {}) => {
  const $ = s => document.querySelector(s);
  if (!window.REF2) { const t = await (await fetch('_test/rigs/measured.js')).text(); window.REF2 = new Function(t + '; return REF2;')(); }
  const cv = $('#cv'); cv.setPointerCapture = () => {};
  const pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pressure: 0.5 }));
  const key = (k, extra = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...extra }));
  const m = typegen.font.metrics, rows = m.ascent + m.descent, G = () => typegen.font.glyphs[65];
  if (!typegen.ui.traceField) {
    const blob = await (await fetch('references/misc/ref.png')).blob(); const dt = new DataTransfer(); dt.items.add(new File([blob], 'ref.png', { type: 'image/png' }));
    const inp = $('#traceIn'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 1500));
  }
  const r = cv.getBoundingClientRect(), cx = r.width / 2, cy = r.height / 2;
  key('b'); typegen.ui.nib = 'brush:cybersigil'; typegen.ui.magnet = false;
  G().strokes.length = 0; pe('pointerdown', cx, cy); for (let i = 1; i <= 200; i++) pe('pointermove', cx + Math.min(i, 100), cy); pe('pointerup', cx + 100, cy);
  const probe = G().strokes.pop(), zoom = 100 / (probe.pts[probe.pts.length - 2] - probe.pts[0]), ox = cx - probe.pts[0] * zoom, oy = cy - probe.pts[1] * zoom;
  const k = 1536 / rows, toScreen = (ix, iy) => [ox + (ix / k) * zoom, oy + (iy / k - m.ascent) * zoom];
  const draw = pts => { const s = pts.map(p => toScreen(...p)); pe('pointerdown', s[0][0], s[0][1]); for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = s[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let j = 1; j <= n; j++) pe('pointermove', a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n); } const e = s.at(-1); pe('pointerup', e[0], e[1]); };
  const hand = (pts, { shake = opts.shake ?? 3, seed = 1, from = 0 } = {}) => { const src = pts.slice(from), out = [], N = Math.min(60, src.length); for (let i = 0; i < N; i++) { const p = src[Math.round(i * (src.length - 1) / (N - 1))]; out.push([p[0] + shake * Math.sin(i * 0.9 + seed), p[1] + shake * Math.cos(i * 1.3 + seed * 2)]); } return out; };
  const P = i => window.REF2.strokes[i].pts;
  const j28 = P(28)[0]; let cut = 0, bd = 1e9; P(25).forEach((p, i) => { const d = Math.hypot(p[0] - j28[0], p[1] - j28[1]); if (d < bd) { bd = d; cut = i; } });
  const inner = P(25).slice(cut), long = P(25).slice(0, cut + 1).concat(P(28)), spur = P(27).slice().reverse();
  const img = typegen.ui.traceImg, rc = document.createElement('canvas'); rc.width = 1024; rc.height = 1536; const rg = rc.getContext('2d'); rg.drawImage(img, 0, 0, 1024, 1536); const rd = rg.getImageData(0, 0, 1024, 1536).data;
  const X0 = 150, X1 = 640, Y0 = 700, Y1 = 1300;
  const raster = () => { const otf = typegen.buildOpenType().otf, gl = otf.charToGlyph('A'), unit = otf.ascender / m.ascent, c = document.createElement('canvas'); c.width = 1024; c.height = 1536; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1536); const path = gl.getPath(0, m.ascent * k, otf.unitsPerEm * k / unit); path.fill = '#000'; path.draw(g); const d = g.getImageData(0, 0, 1024, 1536).data, o = new Uint8Array(1024 * 1536); for (let i = 0; i < o.length; i++) o[i] = d[i * 4] < 128 ? 1 : 0; return o; };
  const iou = (a, b) => { let x = 0, y = 0; const sx = long[0][0], sy = long[0][1]; for (let i = 0; i < a.length; i++) { const px = i % 1024, py = (i / 1024) | 0; if ((px - sx) * (px - sx) + (py - sy) * (py - sy) < 55 * 55) continue; if (a[i] && b[i]) x++; if (a[i] || b[i]) y++; } return +(100 * x / y).toFixed(1); };
  const view = (a, ideal) => { const ov = document.createElement('canvas'); ov.width = X1 - X0; ov.height = Y1 - Y0; const og = ov.getContext('2d'), od = og.createImageData(ov.width, ov.height); for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const i = y * 1024 + x, A = a[i], B = ideal[i], o = ((y - Y0) * ov.width + (x - X0)) * 4; const col = A && B ? [0, 0, 0] : B ? [60, 110, 255] : A ? [255, 60, 60] : rd[i * 4] < 128 ? [228, 228, 228] : [255, 255, 255]; od.data[o] = col[0]; od.data[o + 1] = col[1]; od.data[o + 2] = col[2]; od.data[o + 3] = 255; } og.putImageData(od, 0, 0); return ov; };
  const W = opts.w || 0.52;
  const cases = {
    '1 stem to long tip, then branch from the fork': () => [hand(long), hand(inner, { seed: 2 })],
    '2 branch starts 20 px short of the blade': () => [hand(long), hand(inner, { seed: 2, from: 14 })],
    '3 branch starts across the blade': () => [hand(long), hand(P(25).slice(cut - 12), { seed: 2 })],
    '4 branch drawn tip to blade': () => [hand(long), hand(inner.slice().reverse(), { seed: 2 })],
    '5 one V stroke: tip, fork, tip': () => [hand(P(28).slice().reverse().concat(inner))],
    '6 shaky hand (8 px)': () => [hand(long, { shake: 8 }), hand(inner, { seed: 2, shake: 8 })],
    '7 branch first, then the long blade': () => [hand(inner, { seed: 2 }), hand(long)],
    '8 with the small spur too': () => [hand(long), hand(inner, { seed: 2 }), hand(spur, { seed: 3 })],
  };
  typegen.ui.magnet = true; typegen.ui.magnetWidth = true; G().strokes.length = 0; cases['8 with the small spur too']().slice(0, 2).forEach(draw); const ideal = raster();
  typegen.ui.magnet = false; typegen.ui.brushW = W;
  const out = {}, shots = [];
  for (const name in cases) {
    if (opts.only && !opts.only.includes(+name[0])) continue;
    G().strokes.length = 0; cases[name]().forEach((st, i) => { typegen.ui.brushW = (opts.ws && opts.ws[i]) || W; draw(st); });
    const a = raster(); out[name] = iou(a, ideal); shots.push([name + '  ' + out[name] + '%', view(a, ideal)]);
  }
  if (opts.quiet) { key('v'); return out; }
  document.getElementById('tov')?.remove();
  const box = document.createElement('div'); box.id = 'tov'; box.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:99999;display:flex;flex-wrap:wrap;gap:4px;padding:4px;align-content:flex-start;overflow:auto';
  const wpx = opts.size || 192;
  shots.forEach(([t, c]) => { const w = document.createElement('div'); w.style.cssText = 'font:10px sans-serif;color:#000;width:' + (wpx + 2) + 'px'; w.textContent = t; c.style.cssText = 'display:block;width:' + wpx + 'px;border:1px solid #ccc'; w.appendChild(c); box.appendChild(w); });
  document.body.appendChild(box); key('v');
  return out;
};
