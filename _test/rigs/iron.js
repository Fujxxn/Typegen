// Test rig for the Ironwork brush: draws a small gate into glyph E with mouse-like pointer events (one event per
// screen pixel, slightly shaky), sloppily on purpose - ends stopping short or overshooting - and shows the finished
// glyph enlarged. Run ironTest() in the app served from localhost. opts.strokes replaces the default gate.
// Shows glyph E enlarged, from the app's own outline (not the exported font).
window.ironShow = (k = 60, adv = 12) => {
  const t = window.typegen, m = t.font.metrics; document.getElementById('tov')?.remove();
  const c = document.createElement('canvas'); c.id = 'tov'; c.width = adv * k; c.height = (m.ascent + m.descent) * k;
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;height:100vh';
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.translate(0, m.ascent * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(t.gpath(69).p, 'nonzero');
  document.body.appendChild(c);
};
window.ironTest = (opts = {}) => {
  const t = window.typegen, cv = document.querySelector('#cv'); cv.setPointerCapture = () => {};
  if (!opts.keep) t.font.glyphs[69] = { adv: opts.adv || 10, cells: new Set(), paths: [], strokes: [] };      // opts.keep: add to what is there
  t.selectGlyph(69);
  document.querySelector('#toolbar [data-slot="draw"]').click();
  const pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pressure: 0.5 }));
  const g = () => t.font.glyphs[69];
  const r = cv.getBoundingClientRect(), cx = r.width / 2, cy = r.height / 2;
  t.ui.nib = 'round';
  pe('pointerdown', cx, cy); for (let i = 1; i <= 200; i++) pe('pointermove', cx + Math.min(i, 100), cy); pe('pointerup', cx + 100, cy);
  const probe = g().strokes.pop(), zoom = 100 / (probe.pts[probe.pts.length - 2] - probe.pts[0]), ox = cx - probe.pts[0] * zoom, oy = cy - probe.pts[1] * zoom;
  t.ui.nib = 'brush:ironwork'; t.ui.brushW = opts.w || 0.12;
  const times = [];
  const draw = (el, pts, shake = opts.shake ?? 0.05) => {
    t.ui.iron = el;
    const s = pts.map(p => [ox + p[0] * zoom, oy + p[1] * zoom]), t0 = performance.now();
    pe('pointerdown', s[0][0], s[0][1]);
    let c = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let j = 1; j <= n; j++) { c++; pe('pointermove', a[0] + (b[0] - a[0]) * j / n + Math.sin(c * 0.21) * shake * zoom, a[1] + (b[1] - a[1]) * j / n + Math.cos(c * 0.17) * shake * zoom); }
    }
    const e = s.at(-1); for (let k = 0; k < 40; k++) pe('pointermove', e[0], e[1]); pe('pointerup', e[0], e[1]);
    times.push(Math.round((performance.now() - t0) / (c + 41) * 10) / 10);
  };
  // a curve through a few points, so scrolls are drawn as sweeps rather than corners
  const sweep = pts => { const out = []; for (let i = 0; i + 2 < pts.length; i += 2) for (let k = 0; k < 12; k++) { const u = k / 12, v = 1 - u; out.push([v * v * pts[i][0] + 2 * v * u * pts[i + 1][0] + u * u * pts[i + 2][0], v * v * pts[i][1] + 2 * v * u * pts[i + 1][1] + u * u * pts[i + 2][1]]); } out.push(pts.at(-1)); return out; };
  const click = (x, y) => [[x, y], [x + 0.01, y]];
  // opts.smart: a gate made almost entirely with the strokes that read their surroundings - one drag for the bars under
  // the arch (Pales), one drag each for a row of knots and of husks, a click per scroll heart (Fill). Set the brush's
  // `tops` to husk or finial first to see free bar tops cap themselves.
  const SMART = [
    ['arch', [[1.1, -8.6], [8.9, 3.3]]],
    ['', [[0.8, -0.4], [9.3, -0.6]]],
    ['pales', [[1.1, -2.1], [8.9, -2.0]]],
    ['knot', [[1.3, -3.1], [8.7, -3.0]]],
    ['husk', [[1.3, -5.2], [8.7, -5.1]]],
    ['fill', click(2.9, 1.6)], ['fill', click(7.1, 1.4)],
    ['hoop', click(5.02, 1.2)],
    ['', [[5.0, -8.6], [5.02, -10.6]]],
  ];
  // opts.motifs: a sheet of framed cells, one Fill click in each, covering every motif and cell shape (use adv: 12)
  const box = (x0, y0, x1, y1) => ['frame', [[x0, y0], [x1, y1]]];
  const MOTIFS = [box(0.5, -9, 3.5, -5.75), box(4.25, -9, 7.25, -5.75), box(8, -9, 11, -5.75), box(0.5, -5, 3.5, -1.75), box(4.25, -5, 7.25, -1.75), box(8, -5, 11, -1.75),
    box(0.5, -1, 2, 3.25), box(2.75, -1, 4.25, 3.25), box(5, -1, 11, 1), box(5, 1.5, 11, 3.25),
    ['fill', click(2, -7.3), { motif: 'heart' }], ['fill', click(5.7, -7.4), { motif: 'lyre' }], ['fill', click(9.5, -7.3), { motif: 'cees' }],
    ['fill', click(2, -3.4), { motif: 'quatre' }], ['fill', click(5.8, -3.3), { motif: 's' }], ['fill', click(9.4, -3.4), { motif: 'rings' }],
    ['fill', click(1.2, 1.2), { motif: 'rings' }], ['fill', click(3.5, 1), { motif: 'auto' }], ['fill', click(6.2, 0.1), { motif: 'rings' }],
    ['fill', click(6.3, 2.4), { motif: 'cees' }], ['fill', click(9.6, 2.5), { motif: 'heart' }]];
  const cases = opts.strokes || (opts.smart && SMART) || (opts.motifs && MOTIFS) || [
    ['arch', [[1.1, -8.6], [8.9, 3.3]]],                                // the frame (heavy)
    ['', [[0.8, -0.4], [9.3, -0.6]]],                                   // rail: overshoots both sides of the frame
    ...[[2.5, -6.2], [3.75, -6.9], [5, -7.4], [6.25, -6.9], [7.5, -6.2]].flatMap(([x, top], i) => [
      ['', [[x + 0.08, -0.2], [x - 0.07, top]]],                        // upright: starts past the rail, free at the top
      ['spear', click(x + 0.15, top + 0.1)],                            // finial clicked beside its end
      ['knot', click(x + 0.2, -2.05 - (i % 2) * 0.05)],                   // knots clicked roughly level
      ['knot', click(x - 0.15, -4.55 + (i % 2) * 0.1)],
    ]),
    ['scroll', sweep([[5.0, 3.2], [3.4, 3.0], [2.9, 1.6]])],            // heart in the bottom panel: grows out of the frame
    ['scroll', sweep([[5.0, 3.2], [6.6, 3.0], [7.1, 1.6]])],
    ['scroll', sweep([[1.1, 1.5], [1.9, 1.6], [2.2, 0.7]])],            // side scrolls: start on the frame, free end curls
    ['scroll', sweep([[8.9, 1.5], [8.1, 1.6], [7.8, 0.7]])],
    ['hoop', click(5.1, 0.6)],                                          // ring clicked in the gap under the rail
    ['scroll', sweep([[2.5, -3.4], [2.0, -3.6], [1.7, -3.1]])],         // small scrolls off the outer uprights
    ['scroll', sweep([[7.5, -3.4], [8.0, -3.6], [8.3, -3.1]])],
    ['scroll', sweep([[3.2, -8.9], [4.2, -9.6], [5.0, -9.0], [5.8, -8.4], [6.8, -9.1]])],   // an S scroll in the open above the gate
  ];
  // a stroke may carry settings for the brush as a third entry, applied before it is drawn (e.g. { motif: 'lyre' })
  const ironNode = t.BR.ironNode(t.font.brushes.find(b => b.id === 'ironwork'));
  for (const [el, pts, set] of cases.slice(0, opts.count || 99)) { if (set) Object.assign(ironNode.params, set); draw(el, pts); }
  t.ui.iron = '';
  if (opts.noRender) return { msPerEvent: times };
  const m = t.font.metrics, otf = t.buildOpenType().otf, gl = otf.charToGlyph('E'), unit = otf.ascender / m.ascent, k = opts.k || 58;
  document.getElementById('tov')?.remove();
  const c = document.createElement('canvas'); c.id = 'tov'; c.width = (opts.adv || 10) * k; c.height = (m.ascent + m.descent) * k;
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;height:100vh';
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  if (opts.crop) { const [cx0, cy0, s] = opts.crop; x.setTransform(s, 0, 0, s, -cx0 * k * s, -(cy0 + m.ascent) * k * s); }
  const path = gl.getPath(0, m.ascent * k, otf.unitsPerEm * k / unit); path.fill = '#000'; path.draw(x);
  if (!opts.quiet) document.body.appendChild(c);
  return { msPerEvent: times, strokes: g().strokes.map(s => [s.kind || 'bar', s.pts.length / 2, s.pts.slice(0, 2), s.pts.slice(-2)]) };
};
