// Test rig: strokes drawn over an existing stroke (retraced, partly overlapping, grazing, crossing).
// Shows each case rendered, and reports the thinnest and fattest the new stroke gets compared with drawing it alone.
window.overdrawTest = async (opts = {}) => {
  const cv = document.querySelector('#cv'); cv.setPointerCapture = () => {};
  const pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pressure: 0.5 }));
  const kd = k => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const G = () => typegen.font.glyphs[65];
  kd('b'); typegen.ui.nib = 'brush:cybersigil'; typegen.ui.magnet = false; typegen.ui.kind = ''; typegen.ui.latch = ''; typegen.ui.brushW = opts.w || 0.45;
  const line = pts => { pe('pointerdown', pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let j = 1; j <= n; j++) pe('pointermove', a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n); } pe('pointerup', pts.at(-1)[0], pts.at(-1)[1]); };
  const arc = (a, b, bend, n = 30) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1; return [a[0] + (b[0] - a[0]) * t + nx / l * bend * Math.sin(Math.PI * t), a[1] + (b[1] - a[1]) * t + ny / l * bend * Math.sin(Math.PI * t)]; });
  G().strokes.length = 0; line([[300, 300], [360, 300]]); const pr = G().strokes.pop(), z = 60 / (pr.pts.at(-2) - pr.pts[0]), gx0 = pr.pts[0], gy0 = pr.pts[1];
  const S = (gx, gy) => [300 + (gx - gx0) * z, 300 + (gy - gy0) * z];
  const A = S(2, -9), B = S(3, -2), base = () => arc(A, B, 16);
  const off = (d, t0 = 0, t1 = 1) => base().filter((_, i, a) => i / (a.length - 1) >= t0 && i / (a.length - 1) <= t1).map(p => [p[0] + d * z, p[1] + d * z * 0.2]);
  const cases = {
    'alone (what the second stroke looks like by itself)': [off(0.08)],
    'retraced: same line again': [base(), off(0.08)],
    'retraced a little to one side (0.15)': [base(), off(0.15)],
    'half a width to one side (0.25)': [base(), off(0.25)],
    'a full width to one side (0.5)': [base(), off(0.5)],
    'over the middle part only': [base(), off(0.06, 0.3, 0.75)],
    'starts on it, drifts away': [base(), base().map((p, i, a) => [p[0] + (i / (a.length - 1)) * 1.2 * z, p[1]])],
    'crosses it twice (shallow S)': [base(), base().map((p, i, a) => [p[0] + Math.sin(i / (a.length - 1) * Math.PI * 2) * 0.5 * z, p[1]])],
    'three passes over the same line': [base(), off(0.06), off(-0.06)],
  };
  const m = typegen.font.metrics, k = 60, out = {}, shots = [];
  for (const name in cases) {
    G().strokes.length = 0; cases[name].forEach(line);
    const strokes = G().strokes, links = typegen.BR.linkStrokes(strokes);
    // thickness actually given to the last stroke, relative to its brush size, just before it is inked (probe at the Room node)
    const brush = typegen.font.brushes.find(b => b.id === 'cybersigil'), last = strokes.length - 1, st = strokes[last], lk = links[last];
    let widths = null;
    try { const r = typegen.BR.run(brush, [{ pts: Array.from({ length: lk.pts.length / 2 }, (_, i) => [lk.pts[i * 2], lk.pts[i * 2 + 1]]), pr: Array(lk.pts.length / 2).fill(1) }], st.w, st.seed || 1, 'n7', lk); const p = (r.paths || r)[0]; widths = p.pr; } catch (e) { widths = null; }
    if (widths) { const mid = widths.slice(Math.floor(widths.length * 0.1), Math.ceil(widths.length * 0.8)); out[name] = 'thinnest ' + Math.min(...mid).toFixed(2) + '  fattest ' + Math.max(...widths).toFixed(2) + '  strokes ' + strokes.length + ' joins ' + lk.join.map(Number).join(''); }
    const otf = typegen.buildOpenType().otf, gl = otf.charToGlyph('A'), unit = otf.ascender / m.ascent;
    const c = document.createElement('canvas'); c.width = 6 * k; c.height = 9 * k; const g2 = c.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, c.width, c.height);
    const path = gl.getPath(-0.5 * k, (m.ascent - 2.5) * k, otf.unitsPerEm * k / unit); path.fill = '#000'; path.draw(g2);
    g2.strokeStyle = 'rgba(255,60,60,0.9)'; g2.lineWidth = 1;
    strokes.forEach((s, si) => { g2.strokeStyle = si === last ? 'rgba(255,60,60,0.9)' : 'rgba(60,140,255,0.9)'; g2.beginPath(); for (let i = 0; i < s.pts.length; i += 2) { const x = (s.pts[i] - 0.5) * k, y = (s.pts[i + 1] + m.ascent - 2.5 - m.ascent + m.ascent) * k - m.ascent * k + (m.ascent) * k; i ? g2.lineTo(x, (s.pts[i + 1] + m.ascent - 2.5) * k) : g2.moveTo(x, (s.pts[i + 1] + m.ascent - 2.5) * k); } g2.stroke(); });
    shots.push([name, c]);
  }
  document.getElementById('tov')?.remove();
  const box = document.createElement('div'); box.id = 'tov'; box.style.cssText = 'position:fixed;inset:0;background:#ddd;z-index:99999;display:flex;flex-wrap:wrap;gap:4px;padding:4px;align-content:flex-start;overflow:auto';
  shots.forEach(([t, c]) => { const w = document.createElement('div'); w.style.cssText = 'font:10px sans-serif;color:#000;width:152px'; w.textContent = t; c.style.cssText = 'display:block;width:150px'; w.appendChild(c); box.appendChild(w); });
  document.body.appendChild(box); G().strokes.length = 0; kd('v');
  return out;
};
