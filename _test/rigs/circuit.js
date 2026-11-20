// Test rig for the Circuit lines brush: draws board elements into glyph E with mouse-like pointer events (one event
// per screen pixel, slightly shaky), in ways meant to be sloppy - ends stopping short, overshooting, landing beside
// pads - and shows the finished glyph enlarged. Run circuitTest() in the app served from localhost.
window.circuitTest = (opts = {}) => {
  const t = window.typegen, cv = document.querySelector('#cv'); cv.setPointerCapture = () => {};
  t.font.glyphs[69] = { adv: 10, cells: new Set(), paths: [], strokes: [] }; t.selectGlyph(69);
  document.querySelector('#toolbar [data-slot="draw"]').click();
  const pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pressure: 0.5 }));
  const g = () => t.font.glyphs[69];
  const r = cv.getBoundingClientRect(), cx = r.width / 2, cy = r.height / 2;
  t.ui.nib = 'round';
  pe('pointerdown', cx, cy); for (let i = 1; i <= 200; i++) pe('pointermove', cx + Math.min(i, 100), cy); pe('pointerup', cx + 100, cy);
  const probe = g().strokes.pop(), zoom = 100 / (probe.pts[probe.pts.length - 2] - probe.pts[0]), ox = cx - probe.pts[0] * zoom, oy = cy - probe.pts[1] * zoom;
  t.ui.nib = 'brush:sigil'; t.ui.brushW = opts.w || 0.22;
  const draw = (el, pts, shake = opts.shake ?? 0.06) => {
    t.ui.element = el;
    const s = pts.map(p => [ox + p[0] * zoom, oy + p[1] * zoom]);
    pe('pointerdown', s[0][0], s[0][1]);
    let c = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let j = 1; j <= n; j++) { c++; pe('pointermove', a[0] + (b[0] - a[0]) * j / n + Math.sin(c * 0.21) * shake * zoom, a[1] + (b[1] - a[1]) * j / n + Math.cos(c * 0.17) * shake * zoom); }
    }
    const e = s.at(-1); for (let k = 0; k < 40; k++) pe('pointermove', e[0], e[1]); pe('pointerup', e[0], e[1]);
  };
  const cases = opts.strokes || [
    ['', [[1, -9.1], [6.1, -8.9]]],                                   // A: a level trace
    ['', [[5.1, -4.4], [4.9, -8.6]]],                                 // stops short of A
    ['', [[2.6, -4.6], [2.4, -9.4]]],                                 // overshoots A
    ['pad', [[1.1, -2.4], [4.2, -2.6]]],                              // a row of pads
    ['', [[7.4, 0.9], [5.2, -1], [3.2, -2.2]]],                       // ends beside the third pad, passing the fourth
    ['via', [[7.1, -6.1], [7.12, -6.1]]],
    ['', [[6.1, -9], [7.2, -6.4]]],                                   // from A's end to just short of the via
    ['plane', [[6.1, -3.9], [8.9, -4.1], [9.1, -2.1], [6, -1.9], [6.1, -3.8]]],
    ['bare', [[5, -4.5], [6.6, -3.2]]],                               // link from a trace end into the fill
    ['bundle', [[1.4, 3.6], [4, 3.4], [6.1, 1.9], [9, 2]]],
    ['ring', [[8.5, -8.4], [8.52, -8.4]]],
    ['', [[8.4, -6], [8.6, -7.9]]],                                   // ends under the ring
    ['', [[1.1, -0.4], [2.1, -1.9]]],                                 // ends beside the second pad
    ['', [[1, -6], [2.3, -6.1]]],                                     // ends short of an upright trace
    ['', [[3.6, -7.4], [3.9, -5.6], [4.8, -5.4]]],                    // a short spur joining at both ends? (start free)
    ['pad', [[2.4, -7.1], [2.42, -7.1]]],                             // a pad dropped on a trace
  ];
  for (const [el, pts] of cases.slice(0, opts.count || 99)) draw(el, pts);
  t.ui.element = '';
  const m = t.font.metrics, otf = t.buildOpenType().otf, gl = otf.charToGlyph('E'), unit = otf.ascender / m.ascent, k = opts.k || 58;
  document.getElementById('tov')?.remove();
  const c = document.createElement('canvas'); c.id = 'tov'; c.width = 10 * k; c.height = (m.ascent + m.descent) * k;
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;height:100vh';
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  if (opts.crop) { const [cx0, cy0, s] = opts.crop; x.setTransform(s, 0, 0, s, -cx0 * k * s, -(cy0 + m.ascent) * k * s); }
  const path = gl.getPath(0, m.ascent * k, otf.unitsPerEm * k / unit); path.fill = '#000'; path.draw(x);
  if (!opts.quiet) document.body.appendChild(c);
  return g().strokes.map(s => [s.kind || 'trace', s.pts]);
};
