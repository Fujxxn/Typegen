// Rig for the Ribcage brush. Puts a piece straight into a private-use glyph (no pointer events) and renders it at the
// reference's frame size (736 x 981), black pen on white, then saves it through _test/savesrv.py.
//   await ribDirect({ piece: 'loop' | 'band' | [[pts, width], ...], set: { ribs: {...}, outline: {...} }, name: 'x.png' })
// Paste into the console, or load with: await import('/_test/rigs/ribcage.js')
window.RIB_PIECES = {
  // the first reference: drawn from the fat inner end, round the loop, out to the thin comb tail at the top right
  loop: [[[[400, 430], [470, 330], [470, 190], [400, 105], [300, 120], [215, 260], [195, 450], [235, 640], [330, 770], [470, 760],
    [545, 640], [565, 470], [580, 300], [625, 180], [700, 100]], 135]],
  // the second: one slanted band, from the streaky bottom left up to the top right
  band: [[[[160, 780], [250, 640], [340, 520], [410, 400], [460, 250], [545, 85]], 110]],
};

window.ribDirect = async (opts = {}) => {
  const cp = opts.cp || 0xE0F1, t = window.typegen, f = t.font, [FW, FH] = opts.frame || [736, 981], S = opts.px || 60;
  const piece = typeof opts.piece === 'string' || !opts.piece ? window.RIB_PIECES[opts.piece || 'loop'] : opts.piece;
  const d = { ...t.BR.defaultBrushes().find(b => b.id === 'ribcage'), id: 'ribtest', name: 'Rib test' };
  d.nodes = d.nodes.map(n => ({ ...n, params: { ...n.params, ...((opts.set && opts.set[n.type]) || {}) } }));
  f.brushes = f.brushes.filter(b => b.id !== d.id).concat([d]);
  if (t.setMode) t.setMode('font');
  const asc = f.metrics.ascent;
  f.glyphs[cp] = { adv: FW / S, cells: new Set(), paths: [], strokes: piece.map(([pts, w, pr], i) => {
    // the corner points are joined by a Catmull-Rom curve, as a hand would draw them
    const P = k => pts[Math.max(0, Math.min(pts.length - 1, k))], flat = [], prs = [];
    for (let k = 0; k < pts.length - 1; k++) {
      const p0 = P(k - 1), p1 = P(k), p2 = P(k + 1), p3 = P(k + 2), m = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 8));
      for (let j = k ? 1 : 0; j <= m; j++) {
        const u = j / m, u2 = u * u, u3 = u2 * u, cr = (a, b, c, e) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - e) * u2 + (-a + 3 * b - 3 * c + e) * u3);
        flat.push(cr(p0[0], p1[0], p2[0], p3[0]) / S, cr(p0[1], p1[1], p2[1], p3[1]) / S - asc);
        prs.push(pr ? pr(k + u, pts.length - 1) : 1);
      }
    }
    return { w: w / S, pts: flat, pr: prs, s: 1, brush: d.id, seed: (opts.seed || 101) + i * 37, ...(opts.sty ? { sty: opts.sty } : {}) };
  }) };
  t.selectGlyph(cp);
  const t0 = performance.now(); t.refresh(); const gp = t.gpath(cp); const ms = Math.round(performance.now() - t0);
  const bc = document.createElement('canvas'); bc.width = FW; bc.height = FH;
  const bx = bc.getContext('2d'); bx.fillStyle = '#fff'; bx.fillRect(0, 0, FW, FH);
  bx.translate(0, asc * S); bx.scale(S, S); bx.fillStyle = '#111'; bx.fill(gp.p, 'nonzero');
  let saved = '';
  if (opts.name) saved = await (await fetch('/save/' + opts.name, { method: 'POST', body: bc.toDataURL('image/png') })).text();
  if (!opts.keep) { delete f.glyphs[cp]; f.brushes = f.brushes.filter(b => b.id !== d.id); t.refresh(); }
  return { ms, contours: gp.cs ? gp.cs.length : null, saved };
};
