// Stress test for the Ribcage spine style (needs the save server, launch config typegen-rib).
//   await import('/_test/stress/ribstress.js'); await ribStress()            // every case, numbers only
//   await ribStress({ save: true })                                   // also saves sheets into passes/renders/stress-*.png
// Each case is laid straight through the brush (no pointer events). For every case it reports: time, contours,
// points, whether any coordinate is not a number, and how far the farthest ink lies from the stroke's own line, in
// stroke widths (a spine reaches about 2; much more means something was flung off).
window.ribStress = async (opts = {}) => {
  await import('/_test/rigs/ribcage.js?b=' + Date.now());
  const t = window.typegen, BR = t.BR, brush = BR.defaultBrushes().find(b => b.id === 'ribcage');
  const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
  const arc = (cx, cy, r, a0, a1, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  const spiral = (cx, cy, r0, r1, turns, n = 120) => Array.from({ length: n + 1 }, (_, i) => { const a = turns * 6.283 * i / n, r = r0 + (r1 - r0) * i / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  const zig = (x, y, w, h, k) => Array.from({ length: k + 1 }, (_, i) => [x + w * i / k, y + (i % 2 ? h : 0)]);
  const C = [];                                                     // [name, pts (px), width px, extra stroke fields, node settings]
  C.push(['dot', [[100, 100], [100.5, 100.2]], 60]);
  C.push(['one point', [[100, 100]], 60]);
  C.push(['very short', line([60, 100], [90, 100], 3), 60]);
  C.push(['one width', line([60, 100], [120, 100], 4), 60]);
  C.push(['two widths', line([60, 100], [180, 100], 6), 60]);
  C.push(['straight right', line([60, 100], [660, 100]), 60]);
  C.push(['straight left', line([660, 100], [60, 100]), 60]);
  C.push(['straight down', line([100, 60], [100, 660]), 60]);
  C.push(['straight up', line([100, 660], [100, 60]), 60]);
  C.push(['very long', line([20, 100], [2600, 100], 60), 60]);
  C.push(['thin', line([60, 100], [660, 100]), 12]);
  C.push(['hairline', line([60, 100], [660, 100]), 3]);
  C.push(['fat', line([100, 300], [640, 300]), 220]);
  C.push(['circle', arc(350, 350, 220, 0, 6.283), 70]);
  C.push(['circle other way', arc(350, 350, 220, 0, -6.283), 70]);
  C.push(['tight curl', arc(350, 350, 45, 0, 6.283), 70]);
  C.push(['spiral in', spiral(350, 350, 260, 30, 3), 55]);
  C.push(['figure eight', arc(250, 350, 130, 0, 6.283).concat(arc(510, 350, 130, 3.1416, -3.1416)), 60]);
  C.push(['zigzag', zig(60, 200, 600, 180, 8), 50]);
  C.push(['hairpin', line([60, 300], [600, 300]).concat(line([600, 320], [60, 320])), 60]);
  C.push(['s curve', arc(250, 300, 150, 3.1416, 0).concat(arc(550, 300, 150, 3.1416, 6.283)), 70]);
  C.push(['repeated points', [[60, 100], [60, 100], [60, 100], [300, 100], [300, 100], [660, 100]], 60]);
  C.push(['pressure swell', line([60, 100], [660, 100], 30), 70, { pr: i => 0.3 + 1.4 * Math.abs(Math.sin(i * 0.3)) }]);
  C.push(['pressure zero', line([60, 100], [660, 100], 30), 70, { pr: i => (i > 10 && i < 20 ? 0 : 1) }]);
  C.push(['joined start', line([60, 100], [660, 100]), 60, { join: [true, false] }]);
  C.push(['joined both', line([60, 100], [660, 100]), 60, { join: [true, true] }]);
  for (const [k, v] of [['vary', 0], ['vary', 2], ['organic', 0], ['organic', 2], ['claws', 0], ['claws', 1.5], ['tail', 0], ['tail', 2], ['side', 'left'], ['side', 'right'], ['phase', 0], ['phase', 0.5], ['phase', 1], ['size', 0.2], ['size', 4]])
    C.push([k + ' ' + v, arc(350, 420, 260, 3.6, 5.9), 70, {}, { [k]: v }]);
  const S = 60, asc = t.font.metrics.ascent, rows = [], seeds = opts.seeds || [1, 2, 3, 4, 5, 6, 7, 8];
  const mk = (pts, w, seed, ex = {}, set = {}) => {
    const flat = []; pts.forEach(p => flat.push(p[0] / S, p[1] / S - asc));
    const b = { ...brush, nodes: brush.nodes.map(n => (n.type === 'ribs' ? { ...n, params: { ...n.params, ...set } } : n)) };
    const st = { w: w / S, pts: flat, pr: pts.map((_, i) => (ex.pr ? ex.pr(i) : 1)), s: 1, brush: 'ribcage', seed, sty: 'spines' };
    return BR.evalBrush(b, st, ex.join || [false, false], [0, 0]);
  };
  const far = (ink, pts, w) => {                                      // farthest ink point from the stroke's line, in widths
    let worst = 0, nan = false, n = 0;
    for (const c of ink) for (const g of c) {
      const x = g[1] * S, y = (g[2] + asc) * S; n++;
      if (!isFinite(x) || !isFinite(y)) { nan = true; continue; }
      let best = Math.hypot(pts[0][0] - x, pts[0][1] - y);
      for (let i = 1; i < pts.length; i++) {                           // distance to the stroke's line, segment by segment
        const ax = pts[i - 1][0], ay = pts[i - 1][1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, l2 = dx * dx + dy * dy;
        const u = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
        best = Math.min(best, Math.hypot(x - ax - dx * u, y - ay - dy * u));
      }
      worst = Math.max(worst, best / w);
    }
    return { worst: +worst.toFixed(2), nan, n };
  };
  window.__stressRows = rows;                                       // (progress, for a caller that does not wait)
  for (const [name, pts, w, ex, set] of C) {
    if (opts.only && !opts.only.includes(name)) continue;
    window.__stressNow = name; await new Promise(r => setTimeout(r, 0));
    const row = { name, ms: 0, contours: 0, pts: 0, far: 0, nan: false, err: '' };
    for (const sd of seeds) {
      try {
        const t0 = performance.now(), r = mk(pts, w, sd * 31 + 5, ex, set), ms = performance.now() - t0;
        const ink = r.rims.length ? r.rims[0].ink : r.contours, f = far(ink, pts, w);
        const out = []; BR.rimContours(r.rims, out, 4e5);
        for (const c of out) for (const g of c) if (!isFinite(g[1]) || !isFinite(g[2])) f.nan = true;
        row.ms = Math.max(row.ms, Math.round(ms)); row.contours = Math.max(row.contours, ink.length); row.pts = Math.max(row.pts, f.n);
        if (f.worst > row.far) { row.far = f.worst; row.farSeed = sd; }
        row.nan = row.nan || f.nan;
      } catch (e) { row.err = String(e && e.message || e).slice(0, 120); }
    }
    rows.push(row);
  }
  if (opts.mixed === false) { window.__stressNow = 'sheets'; } else window.__stressNow = 'mixed letter';
  // many strokes of all three styles on one letter, as it would be drawn: time for the whole letter, fine and while dragging
  const mixed = [];
  for (let i = 0; i < 12; i++) { const a = i * 0.9; mixed.push([arc(360 + Math.cos(a) * 120, 480 + Math.sin(a) * 160, 150 + 20 * (i % 3), a, a + 2.2, 24), 55 + 10 * (i % 3)]); }
  const rims = [];
  let t0 = performance.now();
  (opts.mixed === false ? [] : mixed).forEach(([pts, w], i) => {
    const flat = []; pts.forEach(p => flat.push(p[0] / S, p[1] / S - asc));
    rims.push(...BR.evalBrush(brush, { w: w / S, pts: flat, pr: pts.map(() => 1), s: 1, brush: 'ribcage', seed: 50 + i, sty: ['spines', 'bands', 'claws'][i % 3] }, [false, false], [0, 0]).rims);
  });
  const layMs = Math.round(performance.now() - t0), o1 = [], o2 = [];
  let fineErr = '', dragErr = '';
  t0 = performance.now(); try { BR.rimContours(rims, o1, 2e6); } catch (e) { fineErr = String(e.message); } const fineMs = Math.round(performance.now() - t0);
  t0 = performance.now(); try { BR.rimContours(rims, o2, 7e4); } catch (e) { dragErr = String(e.message); } const dragMs = Math.round(performance.now() - t0);
  window.__stressNow = 'done';
  const res = { rows, mixed: { strokes: mixed.length, layMs, fineMs, dragMs, fine: o1.length, drag: o2.length, fineErr, dragErr } };
  if (opts.save) {
    const sheets = { a: ['straight right', 'straight left', 'straight down', 'thin', 'two widths', 'one width', 'pressure swell', 'pressure zero'], b: ['circle', 'tight curl', 'zigzag'], c: ['spiral in'], d: ['figure eight', 'hairpin'], e: ['s curve', 'joined both', 'fat'] };
    const place = { 'straight right': [0, 0], 'straight left': [0, 150], 'straight down': [0, 230], 'thin': [0, 300], 'two widths': [150, 420], 'one width': [420, 420], 'pressure swell': [0, 620], 'pressure zero': [0, 780],
      'circle': [0, 0], 'tight curl': [-180, 420], 'zigzag': [0, 560], 'spiral in': [0, 100], 'figure eight': [-20, -80], 'hairpin': [0, 420], 's curve': [-40, -60], 'joined both': [0, 420], 'fat': [0, 480] };
    for (const [k, names] of Object.entries(sheets)) {
      const piece = names.map(nm => { const c = C.find(x => x[0] === nm), [dx, dy] = place[nm]; return [c[1].map(p => [p[0] + dx, p[1] + dy]), c[2], c[3] && c[3].pr ? (u, n) => c[3].pr(Math.round(u / n * (c[1].length - 1))) : undefined]; });
      if (opts.sheets && !opts.sheets.includes(k)) continue;
      res['sheet-' + k] = await window.ribDirect({ piece, sty: 'spines', seed: 77, name: 'stress-' + k + '.png' });
    }
  }
  return res;
};
