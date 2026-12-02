/* Typegen: Shape along stroke, a brush node that draws a saved outline (a brush shape, app-brushshape.js) along each line
   a stroke has become, as Illustrator's Art Brush does: the shape's length laid along the line (stretched over it, or
   repeated at its own proportions), its height across it, as wide as the stroke there (its width × pressure × Width),
   bent with every turn; Flip mirrors it across the line, Taper narrows both ends.
   The outline is the node's own parameter (shape: rings in the shape's units, its long side along x from 0 to 1, centred
   on y = 0), a frozen copy: locked engines, forks and the picture worker draw it from the brush graph alone.
   Not part of brushes.js (lock-hashed): plugged into every engine by install(engine) from Locks' wire(), as geonodes.js;
   only a node type an engine lacks is added. along() is the maths, for tests. The shape param is hidden (kind 'shape'):
   the node editor does not show it, Locks and the project loader check it with cleanShape.
   Test: node --test _test/artbrush.test.js */
'use strict';
function TGArtBrushFactory() {
  const num = (def, min, max, step) => ({ def, min, max, step });
  const opt = (def, options) => ({ def, options });
  const area = P => { let a = 0; for (let i = 0, n = P.length; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const contour = (P, hole) => { if ((area(P) < 0) !== !!hole) P = P.slice().reverse(); return P.map((c, k) => [k ? 'L' : 'M', c[0], c[1]]); };
  const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };

  // a saved outline checked: at most 4 rings of 3 to 400 points, numbers only; null when nothing is left
  function cleanShape(rings) {
    if (!Array.isArray(rings)) return null;
    const out = [];
    for (const r of rings) {
      if (out.length >= 4 || !Array.isArray(r)) continue;
      let P = r.filter(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(+p[0]) && Number.isFinite(+p[1])).map(p => [+p[0], +p[1]]);
      if (P.length > 400) { const k = P.length / 400; P = Array.from({ length: 400 }, (_, i) => P[Math.floor(i * k)]); }
      if (P.length >= 3) out.push(P);
    }
    return out.length ? out : null;
  }
  // a ring with points close enough along x that it bends with the line (an edge 1 long becomes 64 pieces)
  function dense(P, per = 64) {
    const out = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], n = Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) * per));
      for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    return out;
  }
  // rings (shape units) laid along pts with a width per point; p: { width, mode, flip, taper } -> rings in the line's units
  function along(rings, pts, widths, p) {
    if (!rings || !rings.length || !pts || pts.length < 2) return [];
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = acc[acc.length - 1];
    if (L < 1e-9) return [];
    let y0 = Infinity, y1 = -Infinity;
    for (const r of rings) for (const q of r) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const H = Math.max(y1 - y0, 1e-6), k = +p.width || 1, flip = p.flip === 'yes' || p.flip === true ? -1 : 1, e = Math.max(0, Math.min(1, +p.taper || 0)) / 2;
    // the line at length d: its point, its direction, its width
    const at = d => {
      d = Math.max(0, Math.min(L, d));
      let i = 1; while (i < acc.length - 1 && acc[i] < d) i++;
      const seg = acc[i] - acc[i - 1] || 1e-9, u = (d - acc[i - 1]) / seg, a = pts[i - 1], b = pts[i];
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / seg, (b[1] - a[1]) / seg, widths[i - 1] + (widths[i] - widths[i - 1]) * u];
    };
    const mean = widths.reduce((s, x) => s + x, 0) / widths.length * k;
    const n = p.mode === 'repeat' ? Math.max(1, Math.round(L / (mean / H))) : 1;      // (repeat: each copy as long as its height at the stroke's width makes it)
    const per = Math.max(64, Math.min(4096, Math.ceil(2 * pts.length / n))), out = [], D = rings.map(r => dense(r, per));      // (a copy gets as many points along it as the stroke has under it)
    for (let c = 0; c < n; c++) for (const R of D) out.push(R.map(([x, y]) => {
      const d = (c + Math.max(0, Math.min(1, x))) * L / n, t = d / L, q = at(d);
      const f = e > 0 ? Math.max(0, Math.min(1, Math.min(t, 1 - t) / e)) : 1, off = flip * (y - (y0 + y1) / 2) / H * q[4] * k * f;
      return [q[0] - q[3] * off, q[1] + q[2] * off];      // (across: the line's left normal)
    }));
    return out;
  }
  const DEFS = {
    shapeAlong: {
      name: 'Shape along stroke', in: 'path', out: 'shape', hint: 'Draw a saved brush shape along the line: stretched over it or repeated, as wide as the stroke, bent with it (Illustrator: Art Brush)',
      params: { shape: { def: null, hidden: true, kind: 'shape' }, width: num(1, 0.1, 5, 0.05), mode: opt('stretch', ['stretch', 'repeat']), flip: opt('no', ['no', 'yes']), taper: num(0, 0, 1, 0.01) },
      fn: (paths, p, w) => {
        const rings = cleanShape(p.shape), contours = [];
        if (!rings) return { contours, blobs: [] };
        // (which of the shape's rings are holes: decided once, in the shape's own units, for every copy)
        const hole = rings.map(P => rings.some(o => o !== P && Math.abs(area(o)) > Math.abs(area(P)) && inside(o, P[0][0], P[0][1])));
        for (const q of paths) {
          if (!q || !q.pts || q.pts.length < 2) continue;
          const widths = q.pts.map((_, i) => w * (q.pr && Number.isFinite(q.pr[i]) ? q.pr[i] : 1));
          const R = along(rings, q.pts, widths, p);      // (copy by copy, each in the shape's ring order)
          R.forEach((P, j) => contours.push(contour(P, hole[j % rings.length])));
        }
        return { contours, blobs: [] };
      },
    },
  };
  const MENU = [['Draw the line', ['shapeAlong']]];
  // Plug the node into an engine: added only when the engine lacks it; safe to call more than once
  function install(e) {
    if (!e || !e.NODE_DEFS) return e;
    for (const k in DEFS) if (!Object.prototype.hasOwnProperty.call(e.NODE_DEFS, k)) e.NODE_DEFS[k] = DEFS[k];
    if (Array.isArray(e.NODE_MENU)) for (const [g, types] of MENU) {
      let row = e.NODE_MENU.find(r => r[0] === g);
      if (!row) e.NODE_MENU.push(row = [g, []]);
      for (const t of types) if (!row[1].includes(t) && e.NODE_DEFS[t] === DEFS[t]) row[1].push(t);
    }
    return e;
  }
  return { DEFS, MENU, install, along, cleanShape };
}
if (typeof window !== 'undefined') window.TGArtBrush = TGArtBrushFactory();
if (typeof module !== 'undefined' && module.exports) module.exports = TGArtBrushFactory;
