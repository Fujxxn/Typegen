// Measures how stretched and bent the cells are: in the reference (references/sigil/marble.webp) and in what Marble
// draws in glyph E. Load after _test/rigs/sigil-styles.js, then:   await marbleStretch()
// For every cell (a closed region of paper with no ink, big enough to count): aspect = long / short axis (from its
// second moments), bend = how much of its area falls outside its own best-fit ellipse (0 = an ellipse; banana and
// kidney shapes score higher), and how the long axes of neighbouring cells agree (flow: 1 = all parallel).
window.marbleCells = (data, W, H, isPaper, minArea) => {
  const lab = new Int32Array(W * H).fill(-1), cells = [];
  for (let s = 0; s < W * H; s++) {
    if (lab[s] >= 0 || !isPaper(s)) continue;
    const id = cells.length, st = [s]; lab[s] = id; let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, edge = false; const pix = [];
    while (st.length) {
      const p = st.pop(), x = p % W, y = (p - x) / W; n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; pix.push(p);
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
      for (const q of [p - 1, p + 1, p - W, p + W]) { if (q < 0 || q >= W * H || lab[q] >= 0 || !isPaper(q)) continue; if (Math.abs((q % W) - x) > 1) continue; lab[q] = id; st.push(q); }
    }
    cells.push({ n, edge });
    if (edge || n < minArea) continue;
    const mx = sx / n, my = sy / n, a = sxx / n - mx * mx, b = sxy / n - mx * my, c = syy / n - my * my, tr = a + c, dt = Math.sqrt(Math.max((a - c) * (a - c) / 4 + b * b, 0));
    const l1 = tr / 2 + dt, l2 = Math.max(tr / 2 - dt, 1e-6), ang = 0.5 * Math.atan2(2 * b, a - c);
    // bend: share of pixels outside the ellipse with the same moments
    const ca = Math.cos(ang), sa = Math.sin(ang), A = 2 * Math.sqrt(l1), B = 2 * Math.sqrt(l2); let out = 0;
    for (const p of pix) { const x = p % W - mx, y = (p - (p % W)) / W - my, u = (x * ca + y * sa) / A, v = (-x * sa + y * ca) / B; if (u * u + v * v > 1) out++; }
    Object.assign(cells[id], { mx, my, aspect: Math.sqrt(l1 / l2), ang, bend: out / n });
  }
  const ok = cells.filter(c => c.aspect);
  // flow: for each cell, how its long axis agrees with its 4 nearest neighbours' (|cos 2 dtheta| averaged)
  for (const c of ok) {
    const nb = ok.filter(o => o !== c).map(o => [Math.hypot(o.mx - c.mx, o.my - c.my), o]).sort((p, q) => p[0] - q[0]).slice(0, 4);
    c.flow = nb.reduce((s, [, o]) => s + Math.cos(2 * (o.ang - c.ang)), 0) / Math.max(nb.length, 1);
  }
  const q = (arr, f) => { const s = arr.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))] : 0; };
  const asp = ok.map(c => c.aspect), bend = ok.map(c => c.bend), flow = ok.map(c => c.flow), r2 = v => Math.round(v * 100) / 100;
  return { cells: ok.length, aspect: [r2(q(asp, 0.25)), r2(q(asp, 0.5)), r2(q(asp, 0.75)), r2(q(asp, 0.9))], over2: r2(asp.filter(v => v > 2).length / Math.max(asp.length, 1)), bend: [r2(q(bend, 0.5)), r2(q(bend, 0.9))], flow: r2(q(flow, 0.5)) };
};
window.marbleStretch = async (opts = {}) => {
  const img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = 'references/sigil/marble.webp'; });
  const W = 600, H = Math.round(img.height * W / img.width), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data;
  const ref = marbleCells(d, W, H, s => 0.3 * d[s * 4] + 0.59 * d[s * 4 + 1] + 0.11 * d[s * 4 + 2] > 80, 40);
  // ours: the glyph rendered so that its cells are about the reference's size on that 600 px sheet
  const t = window.typegen, m = t.font.metrics, k = opts.k || 70, gc = document.createElement('canvas'); gc.width = 10 * k; gc.height = (m.ascent + m.descent) * k;
  const gg = gc.getContext('2d'); gg.fillStyle = '#fff'; gg.fillRect(0, 0, gc.width, gc.height); gg.translate(0, m.ascent * k); gg.scale(k, k); gg.fillStyle = '#000'; gg.fill(t.gpath(opts.cp || 69).p, 'nonzero');
  const e = gg.getImageData(0, 0, gc.width, gc.height).data;
  const ours = marbleCells(e, gc.width, gc.height, s => e[s * 4] > 128, 40);
  return { ref, ours };
};
