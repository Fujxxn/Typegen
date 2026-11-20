// Recreations of the two ironwork references with the Ironwork brush, for comparing against the pictures.
// Needs _test/rigs/iron.js loaded first. Run in the app served from localhost:
//   await ironGate('railing')   or   await ironGate('scroll')     draws the left half into glyph E with Mirror on
//   ironGateView()                      reference | brush, whole gate
//   ironGateView([x0, y0, x1, y1])      the same, for a crop given in the reference's pixels
//   ironGateView(null, true)            brush drawn over the reference (reference in red)
//   ironGateDone()                      puts the font's metrics back (the scroll gate needs a bigger glyph box)
// Stroke coordinates below are in the reference picture's pixels, measured and traced from it.
(() => {
  // the scroll gate's leaves are themselves symmetric about x = 369.5: `both` gives a stroke and its twin across that line
  const LEAF = 369.5;
  const both = (el, pts) => [[el, pts], [el, pts.map(([x, y]) => [2 * LEAF - x, y])]];
  const GATES = {
    railing: {
      src: 'references/iron/iron-ref-railing-gate.png', size: [735, 1125], axis: 369.5, bar: 12, adv: 10,
      params: { grid: 0, snap: 2, reach: 2.5, spear: 3.4, knot: 3.3, basket: 4.5, curl: 2.4, taper: 0.8, tip: 1.5, collars: 'off' },
      strokes: ({ click, drag, sweep }) => [
        ['', [[62, 1031], [677, 1031]]],                                   // bottom rail
        ['', [[106, 400], [369.5, 155.5]]],                                // gable
        ['', [[85.5, 1031], [85.5, 470]]],
        ['', [[160.5, 1031], [160.5, 352]]],
        ['', [[216, 1031], [216, 236]]],
        ['', [[278.5, 1031], [278.5, 246]]],
        ['', [[340.5, 1031], [340.5, 190]]],
        // knots: clicked at their hooks; dragged down where the reference has them hanging
        ['knot', click(85.5, 515)], ['knot', drag(85.5, 850)], ['knot', drag(85.5, 976)],
        ['knot', drag(160.5, 588)], ['knot', click(160.5, 642)], ['knot', drag(160.5, 976)],
        ['knot', drag(278.5, 583)], ['knot', click(278.5, 639)], ['knot', drag(278.5, 976)],
        ['knot', drag(340.5, 572)], ['knot', click(340.5, 627)], ['knot', drag(340.5, 976)], ['knot', click(340.5, 236)],
        ['basket', click(216, 586)],
        ['spear', click(218, 238)],
        ['scroll', sweep([[110, 398], [80, 410], [52, 396]])],             // eave scroll
        ['scroll', sweep([[85.5, 472], [103, 450], [100, 412]])],          // bracket from the outer bar up to the gable
        ['scroll', sweep([[216, 262], [226, 214], [262, 206], [296, 226]])],   // small arch
        ['spear', [[369.5, 150], [369.5, 100]]],                           // crown
        ['scroll', sweep([[350, 176], [328, 166], [326, 146]])],
      ],
    },
    scroll: {
      src: 'references/iron/iron-ref-scroll-gate.webp', size: [1200, 1393], axis: 600, bar: 5.5, adv: 34, through: true, metrics: { ascent: 36, descent: 4 },
      params: { grid: 0, snap: 2, smooth: 0.35, reach: 1.1, frame: 2.3, curl: 7, turns: 1.7, tight: 0.55, taper: 0.7, husk: 6.5, spear: 12, ring: 3, collars: 'off' },
      strokes: ({ click, drag, sweep }) => [
        // posts (several bars side by side make the heavy sections), rails, the arched top rail
        ['post', [[150, 1340], [150, 502]]], ['post', [[592, 1350], [592, 190]]], ['post', [[157, 1316], [585, 1316]]],
        ['', [[157, 944], [583, 944]]], ['', [[157, 998], [583, 998]]],
        ['scroll', sweep([[155, 568], [200, 528], [250, 497], [300, 468], [350, 445], [400, 428], [450, 417], [520, 409], [585, 407]])],
        ['scroll', sweep([[155, 572], [200, 532], [250, 501], [300, 472], [350, 449], [400, 432], [450, 421], [520, 413], [585, 411]])],
        ['husk', click(150, 505)], ['spear', [[600, 195], [600, 110]]],
        // the bar field: straight bars with husks, a lyre round an oval in the middle of each leaf
        ...both('', [[203, 925], [203, 590]]), ...both('', [[252, 940], [252, 575]]), ...both('', [[300, 850], [300, 560]]),
        ...both('', [[348, 646], [348, 556]]), ...both('', [[348, 944], [348, 745]]),
        ...both('scroll', sweep([[348, 646], [346, 672], [348, 700], [350, 728], [348, 745]])),
        ...both('scroll', sweep([[369.5, 662], [348, 668], [347, 700], [346, 732], [369.5, 740]])),
        ...[[203, 662], [203, 878], [252, 628], [252, 838], [300, 594], [300, 812], [348, 580], [348, 784]].flatMap(([x, y]) => both('husk', click(x, y))),
        ...both('scroll', sweep([[203, 905], [197, 938], [170, 934]])), ...both('scroll', sweep([[203, 905], [209, 938], [236, 934]])),
        ...both('scroll', sweep([[300, 850], [302, 882], [322, 890], [343, 872], [338, 846]])),
        ...both('scroll', sweep([[348, 900], [336, 936], [296, 942], [262, 915], [270, 876]])),
        ['hoop', [[369.5, 836], [381, 836]]], ['hoop', [[369.5, 885], [391, 885]]], ['hoop', [[369.5, 971], [391, 971]]],
        ...both('scroll', sweep([[348, 706], [332, 702], [330, 688]])), ...both('scroll', sweep([[348, 696], [332, 700], [330, 714]])),
        // between the two rails
        ...both('scroll', sweep([[165, 992], [198, 990], [206, 962]])), ...both('', [[172, 994], [300, 952]]),
        ...both('scroll', sweep([[346, 994], [322, 988], [318, 964]])),
        // under the arch
        ['scroll', sweep([[400, 578], [402, 500], [440, 446], [500, 426], [550, 440], [585, 492]])],
        ['scroll', sweep([[585, 562], [540, 580], [488, 560], [468, 512], [500, 488]])],
        ['hoop', [[450, 540], [462, 540]]],
        ['scroll', sweep([[252, 577], [254, 542], [274, 526], [292, 544]])], ['scroll', sweep([[203, 592], [196, 562], [172, 558]])],
        ['scroll', sweep([[348, 558], [350, 500], [372, 470], [396, 482]])], ['scroll', sweep([[300, 562], [296, 520], [318, 498], [336, 516]])],
        ['scroll', sweep([[537, 600], [534, 570], [556, 556], [574, 572]])], ['scroll', sweep([[490, 610], [486, 584], [466, 574]])],
        // the crest above the arch
        ['scroll', sweep([[505, 412], [458, 386], [462, 332], [504, 310], [536, 334], [532, 368]])],
        ['scroll', sweep([[405, 436], [432, 404], [426, 356], [390, 332], [352, 352], [350, 386]])],
        ['scroll', sweep([[352, 446], [304, 440], [286, 410], [300, 390]])],
        ['scroll', sweep([[300, 442], [264, 444], [246, 482], [232, 514], [206, 500]])],
        ['scroll', sweep([[200, 535], [180, 520], [182, 540]])],
        ['scroll', sweep([[584, 400], [580, 300], [560, 248], [530, 246]])], ['scroll', sweep([[584, 250], [576, 216], [556, 206]])],
        ['', [[445, 372], [436, 318]]], ['husk', click(445, 372)],
        // the bottom panel: a heart on a stem, two big scrolls each side
        ['', [[369.5, 1310], [369.5, 1062]]], ['spear', [[369.5, 1066], [369.5, 1010]]],
        // upper scroll: up from the stem, round the top of the panel, down into an S that ends in a volute; a second volute hangs inside its loop
        ...both('scroll', sweep([[358, 1250], [312, 1176], [250, 1157], [190, 1140], [162, 1095], [166, 1045], [200, 1012], [240, 1018], [258, 1046], [272, 1080], [298, 1099], [322, 1088]])),
        ...both('scroll', sweep([[258, 1046], [262, 1078], [240, 1098], [212, 1090], [206, 1066]])),
        ...both('scroll', sweep([[244, 1020], [270, 1042], [298, 1046], [314, 1032]])),
        // lower scroll: a wide loop from the stem round the bottom corner, winding in on itself
        ...both('scroll', sweep([[362, 1282], [338, 1204], [290, 1164], [222, 1168], [172, 1210], [160, 1262], [186, 1302], [240, 1310], [276, 1288], [285, 1254], [264, 1232], [228, 1232], [206, 1254]])),
        ...both('scroll', sweep([[360, 1292], [346, 1236], [316, 1210], [286, 1222], [276, 1250], [290, 1270]])),
        ...both('scroll', sweep([[276, 1292], [300, 1268], [328, 1280], [330, 1304]])),
        ...both('scroll', sweep([[362, 1266], [322, 1186], [300, 1136], [312, 1100], [340, 1090], [368, 1108]])),
        ...both('scroll', sweep([[368, 1116], [350, 1140], [345, 1164], [356, 1180]])),
        ...both('scroll', sweep([[366, 1112], [346, 1108], [338, 1122]])),
        ...both('', [[318, 1168], [264, 1112]]), ...both('husk', click(266, 1114)),
      ],
    },
  };
  // The scroll gate again, but with the thin work's centre lines taken from the picture itself (_test/measure/iron_trace.py)
  // instead of traced by eye. Those lines are put into the glyph as finished strokes - they are not drawn through the
  // pointer - and the brush only renders them: free ends thin to a tip, nothing is curled or tidied. The heavy
  // sections, which the trace leaves out, are drawn as Post strokes like before.
  GATES.traced = {
    ...GATES.scroll, bar: 5, trace: 'training-data/iron/iron-scroll-gate-trace.json',
    params: { grid: 0, snap: 2, reach: 1.1, frame: 2.8, ends: 'plain', husk: 6.5, spear: 12, collars: 'off' },      // ends plain: each line carries its own measured thickness
    strokes: () => [],
    // placed directly as well: each is [kind, from, to] - for a finial or husk, where it sits and where its tip is
    placed: [['post', [150, 1340], [150, 502]], ['post', [592, 1350], [592, 190]], ['post', [157, 1316], [592, 1316]], ['husk', [150, 502], [150, 470]], ['spear', [600, 190], [600, 112]]],
  };
  let cur = null, keep = null;

  window.ironGate = async (name, opts = {}) => {
    const G = GATES[name], t = window.typegen, m = t.font.metrics;
    if (!keep) keep = { ...m };
    Object.assign(m, keep, G.metrics || {});
    const img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = G.src + '?' + Date.now(); });
    // the picture is fitted into the glyph box with its symmetry axis on the glyph's centre line
    const adv = G.adv, tall = m.ascent + m.descent, s = Math.min((adv - 0.4) / G.size[0], (tall - 0.4) / G.size[1]);
    const X = x => adv / 2 + (x - G.axis) * s, Y = y => -m.ascent + 0.2 + y * s, U = c => [X(c[0]), Y(c[1])];
    const node = t.BR.ironNode(t.font.brushes.find(b => b.id === 'ironwork'));
    node.params = { ...G.params };
    // a smooth curve through every traced point (Catmull-Rom); the railing gate's sweeps were traced as corner points instead
    const through = pts => { const out = [], n = pts.length, P = i => pts[Math.max(0, Math.min(n - 1, i))]; for (let i = 0; i + 1 < n; i++) for (let k = 0; k < (G.trace ? 3 : 10); k++) { const u = k / (G.trace ? 3 : 10), a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2); out.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u))); } out.push(pts[n - 1]); return out; };
    const h = {
      click: (x, y) => [[x, y], [x + 0.5, y]],
      drag: (x, y, d = 45) => [[x, y], [x, y + d]],
      sweep: pts => { if (G.through) return through(pts); const out = []; for (let i = 0; i + 2 < pts.length; i += 2) for (let k = 0; k < 12; k++) { const u = k / 12, v = 1 - u; out.push([v * v * pts[i][0] + 2 * v * u * pts[i + 1][0] + u * u * pts[i + 2][0], v * v * pts[i][1] + 2 * v * u * pts[i + 1][1] + u * u * pts[i + 2][1]]); } if (pts.length % 2 === 0) out.push(pts.at(-2)); out.push(pts.at(-1)); return out; },
    };
    // drawn a few strokes at a time, letting the page breathe in between; window.ironGateProgress says how far it is
    // opts.minY: only the posts and the strokes lying wholly below that line of the picture (to redo one part quickly)
    const all = G.strokes(h).filter(([el, pts]) => !opts.minY || el === 'post' || pts.every(c => c[1] >= opts.minY)).map(([el, pts]) => [el, pts.map(U)]).slice(0, opts.count || 9999), ms = [], t0 = performance.now();
    cur = { G, img, s, X, Y };
    if (G.trace) {
      const tr = await (await fetch(G.trace + '?' + Date.now())).json(), strokes = [];
      for (const [k, o] of tr.strokes.entries()) {
        const pts = (o.pts.length > 2 ? through(o.pts) : o.pts).flatMap(c => [Math.round(X(c[0]) * 1000) / 1000, Math.round(Y(c[1]) * 1000) / 1000]);     // the trace keeps corner points only: a smooth curve through them
        if (o.closed) pts.splice(pts.length - 2, 2, pts[0], pts[1]);
        const wpx = Math.min(6.5, Math.max(3.2, o.w)), n = o.pts.length, pr = [];
        // thickness at every point of the smoothed line, as a share of the stroke's own width (the picture reads ~1 px thin)
        if (o.ws) { const v = i => Math.min(2, Math.max(0.45, (o.ws[i] + (opts.bias ?? 0.8)) / wpx)); if (n > 2) { for (let i = 0; i + 1 < n; i++) for (let j = 0; j < 3; j++) pr.push(Math.round((v(i) + (v(i + 1) - v(i)) * j / 3) * 100) / 100); pr.push(Math.round(v(n - 1) * 100) / 100); } else for (let i = 0; i < n; i++) pr.push(Math.round(v(i) * 100) / 100); }
        const st = { w: Math.round(wpx * s * 1000) / 1000, pts, s: 1, brush: 'ironwork', kind: o.closed ? 'hoop' : 'scroll', rt: 1, seed: k + 1 };
        if (pr.length === pts.length / 2) st.pr = pr;
        strokes.push(st);
        if (tr.mirrored !== false) strokes.push({ ...st, pr: st.pr && st.pr.slice(), pts: pts.map((v, i) => i % 2 ? v : Math.round((adv - v) * 1000) / 1000), seed: k + 5000 });      // only the left leaf was traced
      }
      // lumps (buds, knobs) as rivets: a one-point bar is drawn as a disc 0.8 of its width in radius
      for (const [x, y, r] of tr.dots || []) {
        const st = { w: Math.round(r / 0.8 * s * 1000) / 1000, pts: [Math.round(X(x) * 1000) / 1000, Math.round(Y(y) * 1000) / 1000], s: 1, brush: 'ironwork', rt: 1, seed: 1 };
        strokes.push(st);
        if (tr.mirrored !== false) strokes.push({ ...st, pts: [Math.round((adv - st.pts[0]) * 1000) / 1000, st.pts[1]] });
      }
      for (const [kind, a, b] of G.placed) {
        const pts = [X(a[0]), Y(a[1]), X(b[0]), Y(b[1])].map(v => Math.round(v * 1000) / 1000), st = { w: Math.round(G.bar * s * 1000) / 1000, pts, s: 1, brush: 'ironwork', kind, rt: 1, seed: 1 };
        strokes.push(st);
        if (Math.abs(pts[0] - adv / 2) > 0.01 || Math.abs(pts[2] - adv / 2) > 0.01) strokes.push({ ...st, pts: pts.map((v, i) => i % 2 ? v : Math.round((adv - v) * 1000) / 1000) });
      }
      t.font.glyphs[69] = { adv, cells: new Set(), paths: [], strokes };
      t.selectGlyph(69); t.refresh();
      return { strokes: strokes.length, scale: s, bar: G.bar * s };
    }
    for (let i = 0; i < all.length; i += 4) {
      t.ui.mirror = true;
      const r = window.ironTest({ strokes: all.slice(i, i + 4), w: G.bar * s, adv, shake: opts.shake ?? 0.004, quiet: true, keep: i > 0 || !!G.trace, noRender: true });
      t.ui.mirror = false;
      ms.push(...r.msPerEvent);
      window.ironGateProgress = { done: Math.min(i + 4, all.length), of: all.length, strokes: t.font.glyphs[69].strokes.length, lastMs: Math.max(...r.msPerEvent), secs: Math.round((performance.now() - t0) / 1000) };
      await new Promise(r => setTimeout(r, 0));
    }
    return { strokes: t.font.glyphs[69].strokes.length, maxMs: Math.max(...ms), scale: s, bar: G.bar * s };
  };

  // How well the glyph matches the picture, at the picture's resolution. `dark`: grey level under which a pixel is ink.
  //   covered / onRef: share of the reference's ink within `tol` px of the brush's, and the other way round
  //   iou: plain pixel overlap, no tolerance (line weight counts here)
  window.ironGateScore = (box, tol = 3, dark = 150) => {
    const { G, img, s, X, Y } = cur, t = window.typegen, [W, H] = G.size, [x0, y0, x1, y1] = box || [0, 0, W, H];
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { willReadFrequently: true }); };
    const a = mk(); a.fillStyle = '#fff'; a.fillRect(0, 0, W, H); a.drawImage(img, 0, 0); const A = a.getImageData(0, 0, W, H).data;
    const b = mk(); b.fillStyle = '#fff'; b.fillRect(0, 0, W, H); b.translate(-X(0) / s, -Y(0) / s); b.scale(1 / s, 1 / s); b.fillStyle = '#000'; b.fill(t.gpath(69).p, 'nonzero'); const B = b.getImageData(0, 0, W, H).data;
    const ref = new Uint8Array(W * H), mine = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) { ref[i] = (A[i * 4] + A[i * 4 + 1] + A[i * 4 + 2]) / 3 < dark ? 1 : 0; mine[i] = B[i * 4] < 128 ? 1 : 0; }
    const grow = src => { const out = new Uint8Array(W * H); for (let y = tol; y < H - tol; y++) for (let x = tol; x < W - tol; x++) if (src[y * W + x]) for (let dy = -tol; dy <= tol; dy++) for (let dx = -tol; dx <= tol; dx++) out[(y + dy) * W + x + dx] = 1; return out; };
    const refG = grow(ref), mineG = grow(mine);
    let r = 0, rc = 0, mn = 0, mc = 0, both = 0, either = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; if (ref[i]) { r++; if (mineG[i]) rc++; } if (mine[i]) { mn++; if (refG[i]) mc++; } if (ref[i] && mine[i]) both++; if (ref[i] || mine[i]) either++; }
    const pc = v => Math.round(v * 1000) / 10;
    return { covered: pc(rc / r), onRef: pc(mc / mn), iou: pc(both / either) };
  };

  window.ironGateDone = () => { if (keep) Object.assign(window.typegen.font.metrics, keep); keep = null; document.getElementById('gov')?.remove(); };

  window.ironGateView = (crop, over) => {
    const { G, img, s, X, Y } = cur, t = window.typegen, m = t.font.metrics;
    const [x0, y0, x1, y1] = crop || [0, 0, G.size[0], G.size[1]], cw = x1 - x0, ch = y1 - y0;
    const panels = over ? 1 : 2, z = Math.min(1500 / panels / cw, 1100 / ch), pw = Math.round(cw * z), ph = Math.round(ch * z);
    document.getElementById('gov')?.remove();
    const c = document.createElement('canvas'); c.id = 'gov'; c.width = pw * panels + (panels - 1) * 6; c.height = ph;
    c.style.cssText = 'position:fixed;left:0;top:0;max-width:100vw;max-height:100vh;width:auto;height:auto;z-index:99999;background:#9cf';
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, pw, ph); x.drawImage(img, x0, y0, cw, ch, 0, 0, pw, ph);
    const k = z / s, ox = over ? 0 : pw + 6;          // glyph units -> reference pixels -> this panel
    if (!over) { x.fillStyle = '#fff'; x.fillRect(ox, 0, pw, ph); }
    else { x.globalCompositeOperation = 'lighter'; x.fillStyle = '#e00'; x.fillRect(0, 0, pw, ph); x.globalCompositeOperation = 'source-over'; }
    x.save(); x.beginPath(); x.rect(ox, 0, pw, ph); x.clip();
    // the app's own outline of the glyph (in glyph units), not the exported font's, which is rounded to font units
    x.translate(ox - X(x0) * k, -Y(y0) * k); x.scale(k, k);
    x.fillStyle = over ? 'rgba(0,0,0,0.62)' : '#000'; x.fill(t.gpath(69).p, 'nonzero'); x.restore();
    document.body.appendChild(c);
    return [c.width, c.height];
  };
})();
