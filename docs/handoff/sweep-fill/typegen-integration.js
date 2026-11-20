// Sweep & fill: how the tool is wired into Typegen's app.js. COPIED OUT for reference - not runnable on its own.
// It relies on app.js globals: G() current glyph, view {x,y,z}, drag, hover, ui {mirror, turns, shapeCut, shapeSmooth},
// checkpoint() (undo), glyphChanged(), draw(), toast(), ctx (canvas), inPoly(), flattenPath(), shapeCentre(g) = [adv/2, -cap/2],
// drawShapeGuides(g) (mirror axis / turn spokes). Glyph coordinates: x right, y DOWN, baseline y = 0, cap height y = -cap.

// ============ 1. Saving: keep the tool's extra path fields (inside cleanPaths, which sanitises loaded paths)
        ...(pt.cut ? { cut: true } : {}),
        ...(pt.guide ? { guide: true, ext: Number.isFinite(+pt.ext) ? +pt.ext : 0.3 } : {}),
        ...(pt.fill ? { fill: true } : {}),
        ...(pt.fill && Array.isArray(pt.seed) && pt.seed.length === 2 ? { seed: [+pt.seed[0] || 0, +pt.seed[1] || 0] } : {}),

// ============ 2. Moving / flipping a glyph also moves a fill's click point (mapPath)
const mapPath = (path, fx, fy) => ({
  ...path,
  ...(path.seed ? { seed: [fx(path.seed[0]), fy(path.seed[1])] } : {}),
  nodes: path.nodes.map(n => ({ ...n, x: fx(n.x), ix: fx(n.ix), ox: fx(n.ox), y: fy(n.y), iy: fy(n.iy), oy: fy(n.oy) })),
});

// ============ 3. Linked fills: rebuilt from the lines before the glyph's outlines are built (called first thing in vectorContours)
function refreshFills(g) {
  const fills = g.paths.filter(pt => pt.fill && pt.seed);
  if (!fills.length) return;
  const coarse = !!(drag && drag.k === 'sweepBend');
  let sig = coarse ? 'c' : 'f';
  for (const pt of g.paths) if (pt.guide) { sig += '|'; for (const n of pt.nodes) sig += n.x.toFixed(4) + ',' + n.y.toFixed(4) + ',' + n.ox.toFixed(4) + ',' + n.oy.toFixed(4) + ',' + n.ix.toFixed(4) + ',' + n.iy.toFixed(4) + ';'; }
  if (g._fillSig === sig) return;
  g._fillSig = sig;
  const sweeps = g.paths.filter(pt => pt.guide).map(sweepOf);
  if (!sweeps.length) return;
  for (const f of fills) {
    try { const r = SweepFill.fillAt(sweeps, f.seed, { px: coarse ? 0.05 : 0.012 }); if (r.path) f.nodes = r.path.nodes; } catch (err) { /* keep the last outline */ }
  }
}

// ============ 4. Guide lines are never ink and never count for the glyph's width
  const closed = g.paths.filter(p => p.closed && !p.guide && p.nodes.length >= 2);
  for (const pt of g.paths) if (!pt.guide) for (const [x] of flattenPath(pt.nodes)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }

// ============ 5. Pointer down (inside the canvas pointerdown switch on `tool`)
    case 'sweep': {
      const cut = e.altKey || ui.shapeCut, h = !e.shiftKey && sweepHandleAt(p);
      if (e.shiftKey) { checkpoint(); drag = { k: 'sweepPaint', cut, last: null, n: 0 }; sweepPaintAt(drag, p); }
      else if (h) {                   // bend: the line under the pointer and its Mirror / Turns copies, each the matching way
        checkpoint();
        const items = [], seen = new Set();
        for (const it of sweepCopies(f => { const q = f([p.x, p.y]), hh = sweepHandleAt({ x: q[0], y: q[1] }); return hh && { ...hh, f }; })) if (it && !seen.has(it.path)) { seen.add(it.path); items.push(it); }
        drag = { k: 'sweepBend', items, start: [p.x, p.y] };
      }
      else drag = { k: 'sweep', pts: [[p.x, p.y]], cut };
      break;
    }

// ============ 6. Pointer move: hover preview, then the drag cases
  if (!drag && tool === 'sweep') sweepHover(p);
...
    case 'sweepBend': {        // the line bends through the pointer; its fills follow at once
      const a = drag.start, b = [p.x, p.y];
      for (const it of drag.items) {
        const fa = it.f(a), fb = it.f(b), sw = SweepFill.bendSweep(it.sw0, it.k2, 0.5, [fb[0] - fa[0], fb[1] - fa[1]]);
        it.path.nodes = pathOfSweep(sw).nodes;
      }
      glyphChanged();
      return;
    }
    case 'sweepPaint': sweepPaintAt(drag, p); draw(); return;
    case 'sweep': {
      const q = drag.pts, last = q[q.length - 1];
      if (e.altKey) drag.cut = true;
      if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z >= 1.5) {
        q.push([p.x, p.y]);
        const now = performance.now();
        if (!drag.at || now - drag.at > 40) { drag.at = now; try { drag.line = SweepFill.sweepFromStroke(q, { px: 1 / view.z, smooth: ui.shapeSmooth }); } catch (err) { drag.line = null; } }
        draw();
      }
      return;
    }

// ============ 7. Pointer up (inside endDrag)
  } else if (d.k === 'sweep') {
    sweepFinish(d);
  } else if (d.k === 'sweepBend' || d.k === 'sweepPaint') {
    sweepHint = null;                 // (the fills are worked out finely again on the redraw: the drag is over)

// ============ 8. The tool: line <-> path conversion, copies (Mirror / Turns), bend handles, paint, hover, click / line finish, drawing
// Sweep & fill (sweepfill.js). Lines are kept in the glyph as guide paths (`guide`, never ink); a fill is an ordinary
// path made from the exact pieces of the lines round the pocket. A drag draws a line (with its Mirror / Turns copies,
// its ends joined to lines nearby); a click fills the pocket under it (Alt or Cut: bites it out); a click on a fill
// made this way takes it away again.
const sweepOf = pt => pt.closed
  ? { closed: true, cubics: pt.nodes.map((a, i) => { const b = pt.nodes[(i + 1) % pt.nodes.length]; return [[a.x, a.y], [a.ox, a.oy], [b.ix, b.iy], [b.x, b.y]]; }) }
  : SweepFill.withExt({ closed: false, ext: pt.ext, core: pt.nodes.slice(0, -1).map((a, i) => { const b = pt.nodes[i + 1]; return [[a.x, a.y], [a.ox, a.oy], [b.ix, b.iy], [b.x, b.y]]; }) });
function pathOfSweep(sw) {
  const cs = sw.closed ? sw.cubics : sw.core, n = cs.length;
  const nodes = cs.map((b, i) => { const prev = cs[(i - 1 + n) % n]; return { x: b[0][0], y: b[0][1], ix: sw.closed || i ? prev[2][0] : b[0][0], iy: sw.closed || i ? prev[2][1] : b[0][1], ox: b[1][0], oy: b[1][1], c: false }; });
  if (!sw.closed) { const z = cs[n - 1]; nodes.push({ x: z[3][0], y: z[3][1], ix: z[2][0], iy: z[2][1], ox: z[3][0], oy: z[3][1], c: false }); }
  return sw.closed ? { closed: true, guide: true, nodes } : { closed: false, guide: true, ext: sw.ext, nodes };
}
function sweepCopies(make) {          // make(transform) for the drawn one and each Mirror / Turns copy
  const g = G(), [cx, cy] = shapeCentre(g), axis = g.adv / 2, out = [];
  const T = [p => p];
  if (ui.mirror) T.push(p => [2 * axis - p[0], p[1]]);
  const all = [];
  for (let k = 0; k < Math.max(1, ui.turns); k++) { const a = k * 2 * Math.PI / Math.max(1, ui.turns), c = Math.cos(a), s = Math.sin(a); for (const f of T) all.push(p => { const q = f(p); return k ? [cx + (q[0] - cx) * c - (q[1] - cy) * s, cy + (q[0] - cx) * s + (q[1] - cy) * c] : q; }); }
  for (const f of all) out.push(make(f));
  return out;
}
// bend handles: one at the middle of every piece of every line; a press within 8 px of one bends that piece
function sweepHandleAt(p) {
  const g = G(), r = 8 / view.z;
  for (const pt of g.paths) if (pt.guide) {
    const sw = sweepOf(pt), pcs = SweepFill.piecesOf(sw);
    for (let k = 0; k < pcs.length; k++) { const m = SweepFill.bez(pcs[k], 0.5); if (Math.hypot(m[0] - p.x, m[1] - p.y) < r) return { path: pt, sw0: sw, k2: k }; }
  }
  return null;
}
// paint: every pocket the drag passes over is filled (or with Alt / Cut, bitten out); one already filled is left
function sweepPaintAt(d, p) {
  if (d.last && Math.hypot(p.x - d.last[0], p.y - d.last[1]) * view.z < 5) return;
  d.last = [p.x, p.y];
  const g = G(), sweeps = g.paths.filter(pt => pt.guide).map(sweepOf);
  if (!sweeps.length) return;
  if (SweepFill.nearestLine(sweeps, [p.x, p.y], 3 / view.z)) return;
  for (const seed of sweepCopies(f => f([p.x, p.y]))) {
    if (g.paths.some(pt => pt.fill && pt.closed && !!pt.cut === !!d.cut && inPoly(flattenPath(pt.nodes), seed[0], seed[1]))) continue;
    const r = SweepFill.fillAt(sweeps, seed, { px: 1 / view.z });
    if (r.path) { Object.assign(r.path, { fill: true, seed }); if (d.cut) r.path.cut = true; g.paths.push(r.path); d.n++; }
  }
  glyphChanged();
}
let sweepHint = null;                 // { at, path | error } - the pocket under the pointer
function sweepHover(p) {
  const now = performance.now();
  if (sweepHint && now - sweepHint.t < 60) return;
  const g = G(), sweeps = g.paths.filter(pt => pt.guide).map(sweepOf);
  sweepHint = { t: now, at: [p.x, p.y] };
  if (!sweeps.length) return;
  try { const r = SweepFill.fillAt(sweeps, [p.x, p.y], { px: 1 / view.z }); if (r.path) sweepHint.path = r.path; else sweepHint.error = r.error; } catch (err) { /* nothing to show */ }
}
function sweepFinish(d) {
  const g = G(), px = 1 / view.z;
  let len = 0; for (let i = 1; i < d.pts.length; i++) len += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1]);
  const guides = g.paths.filter(pt => pt.guide), sweeps = guides.map(sweepOf);
  if (len * view.z < 6) {             // a click: fill the pocket (and its copies), or take a fill away
    const at = d.pts[0], hit = g.paths.slice().reverse().find(pt => pt.fill && pt.closed && inPoly(flattenPath(pt.nodes), at[0], at[1]));
    checkpoint();
    // Alt-click ON a line: that line goes (with its Mirror / Turns copies)
    if (d.cut && SweepFill.nearestLine(sweeps, at, 6 / view.z)) {
      const gone = new Set();
      for (const q of sweepCopies(f => f(at))) { const n = SweepFill.nearestLine(sweeps, q, 6 / view.z); if (n) gone.add(guides[n.si]); }
      g.paths = g.paths.filter(pt => !gone.has(pt));
      sweepHint = null; return;
    }
    if (hit) { g.paths = g.paths.filter(pt => pt !== hit); sweepHint = null; return; }
    const made = [];
    for (const seed of sweepCopies(f => f(at))) {
      if (made.some(pt => inPoly(flattenPath(pt.nodes), seed[0], seed[1]))) continue;
      const r = SweepFill.fillAt(sweeps, seed, { px });
      if (r.path) { r.path.fill = true; r.path.seed = seed; if (d.cut) r.path.cut = true; made.push(r.path); }
      else if (seed === at) { toast(r.error); }
    }
    g.paths.push(...made);
    sweepHint = null;
    return;
  }
  const sw = SweepFill.sweepFromStroke(d.pts, { px, smooth: ui.shapeSmooth });
  if (!sw) return;
  checkpoint();
  const fresh = sweepCopies(f => f === undefined ? sw : SweepFill.withExt({ ...sw, cubics: sw.cubics.map(b => b.map(f)), core: sw.core && sw.core.map(b => b.map(f)) }));
  const all = sweeps.concat(fresh);
  SweepFill.joinEnds(all, fresh, 16 * px);
  // write every line back (joining may have moved the ends of lines already there)
  const keep = g.paths.filter(pt => !pt.guide), lines = all.map(pathOfSweep);
  g.paths = [...lines, ...keep];
  sweepHint = null;
}
function drawSweepGuides(g) {
  const z = view.z, X = x => view.x + x * z, Y = y => view.y + y * z;
  const curve = (cs, color, w, dash) => {
    ctx.beginPath();
    for (const b of cs) { ctx.moveTo(X(b[0][0]), Y(b[0][1])); ctx.bezierCurveTo(X(b[1][0]), Y(b[1][1]), X(b[2][0]), Y(b[2][1]), X(b[3][0]), Y(b[3][1])); }
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]);
  };
  ctx.save();
  // the pocket a click would fill
  if (!drag && sweepHint && sweepHint.path) {
    const N = sweepHint.path.nodes, pv = new Path2D();
    pv.moveTo(X(N[0].x), Y(N[0].y));
    for (let i = 0; i < N.length; i++) { const a = N[i], b = N[(i + 1) % N.length]; pv.bezierCurveTo(X(a.ox), Y(a.oy), X(b.ix), Y(b.iy), X(b.x), Y(b.y)); }
    pv.closePath();
    const cutting = altDown || ui.shapeCut;
    ctx.fillStyle = cutting ? 'rgba(242,72,34,0.28)' : 'rgba(13,153,255,0.28)'; ctx.fill(pv);
  }
  for (const pt of g.paths) if (pt.guide) {
    const sw = sweepOf(pt);
    curve(sw.cubics, 'rgba(162,89,255,0.85)', 1.25);
    // bend handles (hollow dots at the middle of each piece); the one under the pointer is solid
    for (const b of SweepFill.piecesOf(sw)) {
      const m = SweepFill.bez(b, 0.5), on = hover && Math.hypot(m[0] - hover.x, m[1] - hover.y) * view.z < 8;
      ctx.beginPath(); ctx.arc(X(m[0]), Y(m[1]), on ? 5 : 3.5, 0, 7);
      ctx.fillStyle = on ? '#a259ff' : '#fff'; ctx.fill(); ctx.strokeStyle = '#a259ff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  if (drag && drag.k === 'sweep') {
    ctx.strokeStyle = 'rgba(13,153,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); drag.pts.forEach((q, i) => i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))); ctx.stroke();
    if (drag.line) curve(drag.line.cubics, '#0d99ff', 2);
  }
  ctx.restore();
}

// ============ 9. Toolbar registration (icon, name + shortcut, slot, key) and the flyout item
  sweep: '<path d="M1.5 12C5 4 10 2.5 14.5 3"/><path d="M1.5 4C6 4.5 11 7 14.5 13"/><path d="M5.2 6.6c1.6 1 2.5 1.3 4.4.3" stroke-width="2.6"/>',
  sweep: ['Sweep & fill — draw lines, click a pocket (Shift-drag: paint; drag a dot: bend)', 'J'],
const SLOTS = { vector: ['pen', 'shape', 'sweep', 'node'], draw: ['brush', 'line', 'width'], grid: ['pencil', 'rect', 'fill'] };
const TOOL_KEYS = { v: 'move', p: 'pen', k: 'shape', j: 'sweep', a: 'node', c: 'pencil', r: 'rect', g: 'fill', b: 'brush', l: 'line', w: 'width', e: 'eraser', h: 'hand' };
      { label: 'Clear sweep lines', run: () => { const g = G(); if (!g.paths.some(pt => pt.guide)) return; checkpoint(); g.paths = g.paths.filter(pt => !pt.guide); glyphChanged(); } },

// ============ 10. Drawing tools draw even when pressed on a guide line (pointerdown, before the tool switch)
  const drawsFree = tool === 'shape' || tool === 'sweep';      // these draw wherever pressed (construction lines often start on a guide)
  if (!lettering() && !drawsFree && nearEdge(p)) { checkpoint(); drag = { k: 'adv' }; return; }
  const guideKey = !lettering() && !drawsFree && nearGuide(p);

// ============ 11. Overlay call in draw()
  if (tool === 'sweep') { drawShapeGuides(g); drawSweepGuides(g); }
