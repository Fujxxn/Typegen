/* Typegen app: what a stroke becomes when let go: circuit / iron / wing finishing, the Shape, Sweep & fill and Paint tools, end of a drag, zoom.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- stroke finishing and the shape tools ---------------- */

/* ----- circuit: tidy a stroke onto the board grid ----- */
// Tidy a stroke just drawn with a circuit brush, so the board stays clean however roughly it was drawn.
//   Everything goes on the board grid: corners of traces and fills, and every dot.
//   pad / via / ring: a click is one dot; a drag lays a row of them along a 45° line, each a dot of its own.
//   traces: an end let go on or near a dot runs to the dot's centre; an end let go on or near another trace is
//   carried straight on (or cut back) to that trace's centre line, so it meets it squarely with nothing poking through.
// Circuit, Ironwork and Wing blade fit a stroke as it is let go (grids, layouts, seats) by measures in drawing units. For a
// stroke far outside the sizes its brush was made for, the drawing is brought to one it was made for while fn runs (as the
// engine draws it: TGEngineFast.factorOf) and put back after; strokes fn did not touch get their own numbers back exactly.
function brushScaled(st, fn) {
  const s = window.TGEngineFast ? TGEngineFast.factorOf([st], font.brushes) : 1;
  if (s === 1) return fn(false);
  const g = G(), was = new Map(), adv = g.adv;
  const there = o => { const k = { pts: o.pts, w: o.w, cr: o.cr }; o.pts = o.pts.map(v => v * s); o.w *= s; if (typeof o.cr === 'number') o.cr *= s; was.set(o, { k, pts: o.pts, w: o.w, cr: o.cr }); };
  const back = o => {
    const r = was.get(o);
    if (r && o.pts === r.pts && o.w === r.w && o.cr === r.cr) { o.pts = r.k.pts; o.w = r.k.w; if (r.k.cr === undefined) delete o.cr; else o.cr = r.k.cr; return; }
    o.w /= s; if (typeof o.cr === 'number') o.cr /= s;
    const f3 = strokeRound(o.w); o.pts = o.pts.map(v => f3(v / s));
  };
  g.strokes.forEach(there); if (!was.has(st)) there(st);
  if (typeof adv === 'number') g.adv = adv * s;
  try { return fn(true); } finally {
    if (typeof adv === 'number') g.adv = adv;
    g.strokes.forEach(back); if (!g.strokes.includes(st)) back(st);
  }
}
function circuitFinish(st) {
  const f3 = strokeRound(st.w);      // (a stroke of any size keeps its shape: app.js)
  const brush = circuitOf(st.brush), g = G();
  if (!brush) return;
  const p = circuitParams(brush), n = st.pts.length, grid = p.grid, snap = v => f3(BR.circuitSnap(v, grid));
  delete st.pr; st.s = 1;
  if (CIRCUIT_DOTS.includes(st.kind)) {
    const ax = snap(st.pts[0]), ay = snap(st.pts[1]), dx = st.pts[n - 2] - st.pts[0], dy = st.pts[n - 1] - st.pts[1], len = Math.hypot(dx, dy);
    const pitch = BR.circuitDotPitch(p, st.kind, st.w), ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4;
    const step = ang % (Math.PI / 2) && grid > 0 ? Math.ceil(pitch / (grid * Math.SQRT2) - 1e-6) * grid * Math.SQRT2 : pitch;   // diagonal rows stay on the grid too
    const count = len < pitch * 0.6 ? 1 : Math.min(40, Math.round(len / step) + 1);
    const taken = (x, y) => g.strokes.some(o => o !== st && o.pts.length === 2 && o.kind === st.kind && o.brush === st.brush && Math.hypot(o.pts[0] - x, o.pts[1] - y) < 0.02);
    g.strokes = g.strokes.filter(o => o !== st);
    for (let i = 0; i < count; i++) {
      const x = f3(ax + Math.cos(ang) * step * i), y = f3(ay + Math.sin(ang) * step * i);
      if (!taken(x, y)) g.strokes.push({ ...st, pts: [x, y], seed: (st.seed || 1) + i });       // never two dots on one spot
    }
    return;
  }
  const raw = []; for (let i = 0; i + 1 < n; i += 2) raw.push([st.pts[i], st.pts[i + 1]]);
  const store = pts => { st.pts = pts.flatMap(c => [f3(c[0]), f3(c[1])]); st.rt = 1; };
  if (raw.length < 2) return store([[snap(raw[0][0]), snap(raw[0][1])]]);
  if (st.kind === 'plane') {
    const sk = BR.circuitSkeleton(p, { w: st.w, kind: 'plane' }, st.pts);
    if (sk.poly) return store(sk.poly);
  }
  const corners = BR.circuitCorners(p, raw, st.w, false, true);                // the drawn corners, on the grid
  if (corners.length < 2) return store([[snap(raw[0][0]), snap(raw[0][1])]]);  // too short to be a trace: a single pad
  const others = g.strokes.filter(o => o !== st && circuitOf(o.brush)).map(o => circuitSkel(o));
  // Each run between two corners can go straight-then-diagonal or diagonal-then-straight. Take the way that keeps
  // clear of everything else on the board (pads, vias, other traces); the places this trace is meant to meet,
  // at its own two ends, do not count.
  let ends = [corners[0], corners[corners.length - 1]];
  const hw = st.w / 2, margin = Math.max(0.06, st.w * 0.4);
  const crowd = (a, legs) => {
    let bad = 0, x = a[0], y = a[1];
    for (const v of legs) {
      const l = Math.hypot(v[0], v[1]), n = Math.max(1, Math.ceil(l / 0.12));
      for (let k = 1; k <= n; k++) {
        const px = x + v[0] * k / n, py = y + v[1] * k / n;
        if (ends.some(c => Math.hypot(px - c[0], py - c[1]) < 0.75)) continue;
        for (const s of others) {
          if (s.dots.some(d => Math.hypot(px - d[0], py - d[1]) < d[2] + hw + margin)) { bad++; break; }
          if (s.lines.some(line => nearOnLine(px, py, line).d < s.hw + hw + margin)) { bad++; break; }
        }
      }
      x += v[0]; y += v[1];
    }
    return bad;
  };
  const pick = (a, legs, turn) => { const now = crowd(a, legs), swapped = crowd(a, [legs[1], legs[0]]); return now === swapped ? turn : swapped < now; };
  // An end let go on or near something is moved onto it: the middle of a dot, or the centre line of a trace -
  // where the last run, kept straight, would cross it if it can, else the nearest point. Then the whole trace is
  // routed again from the corners that were drawn, so the change never leaves a stray little jog.
  let C = corners;
  if (st.kind !== 'bundle') {
    const reach = Math.max(st.w, grid) * 0.9;
    for (let pass = 0; pass < 2; pass++) {                                    // the end, then (corners turned round) the start
      const R = BR.circuitRoute(C, 0.004, pick);
      if (R.length < 2) break;
      const E = R[R.length - 1], P = R[R.length - 2];
      let tgt = null, bd = Infinity, host = null, hostHw = 0;
      for (const s of others) for (const d of s.dots) { const dd = Math.hypot(E[0] - d[0], E[1] - d[1]); if (dd < d[2] + reach && dd < bd) { bd = dd; tgt = [d[0], d[1]]; } }
      if (!tgt) for (const s of others) for (const line of s.lines) { const h = nearOnLine(E[0], E[1], line); if (h.d < s.hw + reach && h.d < bd) { bd = h.d; tgt = h.at; host = line; hostHw = s.hw; } }
      if (host) {
        const L = Math.hypot(E[0] - P[0], E[1] - P[1]), ux = (E[0] - P[0]) / L, uy = (E[1] - P[1]) / L, slack = bd + reach + hostHw;
        let be = Infinity;
        for (let i = 0; i + 1 < host.length; i++) {
          const a = host[i], b = host[i + 1], vx = b[0] - a[0], vy = b[1] - a[1], den = ux * vy - uy * vx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((a[0] - P[0]) * vy - (a[1] - P[1]) * vx) / den, k = ((a[0] - P[0]) * uy - (a[1] - P[1]) * ux) / den;
          if (k < -1e-6 || k > 1 + 1e-6 || t < Math.min(0.1, L * 0.5) || Math.abs(t - L) > slack || Math.abs(t - L) >= be) continue;
          be = Math.abs(t - L); tgt = [P[0] + ux * t, P[1] + uy * t];
        }
      }
      if (tgt) { C = C.slice(0, -1).concat([tgt]); ends = [C[0], tgt]; }
      C = C.slice().reverse();
    }
    C = C.filter((c, i) => !i || Math.hypot(c[0] - C[i - 1][0], c[1] - C[i - 1][1]) > 1e-4);
    if (C.length < 2) return store([C[0]]);
    ends = [C[0], C[C.length - 1]];
  }
  let R = BR.circuitRoute(C, 0.004, pick);
  // A one-step jog in the middle of a run (straight, a step sideways, straight on the same way) is a shaky hand, not
  // a decision: fold it into a single bend.
  for (let guard = 0; grid > 0 && guard < 24; guard++) {
    let at = -1;
    for (let i = 0; i + 3 < R.length && at < 0; i++) {
      const ax = R[i + 1][0] - R[i][0], ay = R[i + 1][1] - R[i][1], bx = R[i + 3][0] - R[i + 2][0], by = R[i + 3][1] - R[i + 2][1];
      const step = Math.max(Math.abs(R[i + 2][0] - R[i + 1][0]), Math.abs(R[i + 2][1] - R[i + 1][1]));
      if (Math.abs(ax * by - ay * bx) < 1e-6 && ax * bx + ay * by > 0 && step <= grid + 1e-6) at = i;
    }
    if (at < 0) break;
    R.splice(at + 1, 2, ...BR.circuitRoute([R[at], R[at + 3]], 0.004, pick).slice(1, -1));
    R = BR.circuitRoute(R, 0.004);
  }
  store(R.length < 2 ? [R[0]] : R);
}

/* ----- ironwork: fit a stroke to the ironwork already there, Mirror ----- */
// Tidy a stroke just drawn with an ironwork brush and fit it to the ironwork already in the glyph (ironFinish).
// What is stored is the finished centre line; curls and collars are worked out again on every rebuild.
const FILL_CYCLE = ['heart', 'lyre', 'cees', 'quatre', 's', 'rings'];
// Returns the finished strokes: the stroke itself, or the several pieces a Pales / Fill / ornament-row stroke became.
let ironNone = '';                      // the piece that found nowhere to go in the drag just ended
function ironFinish(st, keep) {
  const f3 = strokeRound(st.w);
  const brush = ironOf(st.brush);
  if (!brush) return [];
  delete st.pr; st.s = 1;
  // Fill clicked on a cell that Fill has already filled: that motif is taken out and the next one put in its place.
  let params = ironParams(brush), group = 0;
  if (st.kind === 'fill') {
    const g = G(), boxes = new Map();
    for (const o of g.strokes) if (o.fg) { const b = boxes.get(o.fg) || [Infinity, Infinity, -Infinity, -Infinity, o.fm]; for (let i = 0; i + 1 < o.pts.length; i += 2) { b[0] = Math.min(b[0], o.pts[i]); b[1] = Math.min(b[1], o.pts[i + 1]); b[2] = Math.max(b[2], o.pts[i]); b[3] = Math.max(b[3], o.pts[i + 1]); } boxes.set(o.fg, b); }
    let was = null;
    for (const [id, b] of boxes) if (st.pts[0] >= b[0] && st.pts[0] <= b[2] && st.pts[1] >= b[1] && st.pts[1] <= b[3]) was = [id, b[4]];
    if (was) {
      g.strokes = g.strokes.filter(o => o.fg !== was[0]);
      params = { ...params, motif: FILL_CYCLE[(FILL_CYCLE.indexOf(was[1]) + 1) % FILL_CYCLE.length] };
      keep = null;
    }
    group = 1 + Math.floor(Math.random() * 1e9);
  }
  const others = [...(keep || BR.ironPlansOf(font.brushes, { ironParams }, G().strokes, st)).values()];   // keep: the others' layout, already worked out for the drag
  const many = BR.ironMulti(params, st, st.pts, others);
  if (many) {
    const g = G(), at = g.strokes.indexOf(st), made = many.map((m, i) => {
      const o = { ...st, pts: m.pts.flatMap(c => [f3(c[0]), f3(c[1])]), rt: 1, seed: (st.seed || 1) + i };
      if (m.kind) o.kind = m.kind; else delete o.kind;
      if (m.cr) o.cr = f3(m.cr);
      if (m.wk) o.w = f3(st.w * m.wk);
      if (group) { o.fg = group; o.fm = params.motif === 'auto' ? (many.length === 1 ? 's' : 'heart') : params.motif; }
      return o;
    });
    if (at >= 0) g.strokes.splice(at, 1, ...made);
    if (!made.length) ironNone = st.kind;      // (said when the drag ends: endDrag)
    return made;
  }
  const pts = BR.ironFinish(ironParams(brush), st, st.pts, others);
  if (pts.length) st.pts = pts.flatMap(c => [f3(c[0]), f3(c[1])]);
  st.rt = 1;
  return [st];
}

// With Mirror on, a finished iron stroke gets a twin on the other side of the glyph's centre line. A stroke that is
// already its own mirror image (it sits on the centre line, or evenly across it) gets none.
function ironMirror(st) {
  const f3 = strokeRound(st.w);
  if (!ui.mirror || !ironOf(st.brush) || !st.rt) return;
  // The line it is mirrored across is the middle of the frame it was drawn in - the smallest frame or arch round its
  // first point - so each gate in a glyph mirrors about itself. Outside any frame it is the middle of the glyph.
  const g = G();
  let mid = g.adv / 2, area = Infinity;
  for (const o of g.strokes) {
    if (o === st || !ironOf(o.brush) || (o.kind !== 'frame' && o.kind !== 'arch')) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < o.pts.length; i += 2) { x0 = Math.min(x0, o.pts[i]); x1 = Math.max(x1, o.pts[i]); y0 = Math.min(y0, o.pts[i + 1]); y1 = Math.max(y1, o.pts[i + 1]); }
    if (st.pts[0] >= x0 && st.pts[0] <= x1 && st.pts[1] >= y0 && st.pts[1] <= y1 && (x1 - x0) * (y1 - y0) < area) { area = (x1 - x0) * (y1 - y0); mid = (x0 + x1) / 2; }
  }
  const n = st.pts.length / 2, pts = st.pts.map((v, i) => i % 2 ? v : f3(2 * mid - v));
  let same = true;
  for (let i = 0; i < n && same; i++) {
    let hit = false;
    for (let j = 0; j < n && !hit; j++) hit = Math.abs(pts[i * 2] - st.pts[j * 2]) < 0.03 && Math.abs(pts[i * 2 + 1] - st.pts[j * 2 + 1]) < 0.03;
    same = hit;
  }
  if (!same) { const twin = { ...st, pts, seed: (st.seed || 1) + 1 }; delete twin.fg; delete twin.fm; g.strokes.push(twin); }
}

/* ----- wing blade: what a stroke turns into when let go, the ghost while drawing ----- */
// What a wing blade stroke turns into when it is let go, worked out without touching the glyph: the same answer is
// used for the onion-skin preview while drawing and for the real thing on release.
//   Auto decides what piece it is; a Wing drag becomes its spar and feathers, each a stroke of its own.
//   A Cut made with a blade piece does not slash: it becomes a slit, a notch, a row of vents or a plate gap, fitted
//   to the blade under it (wingCutFit). A hub is never cut out of anything: as a Cut it is read as a dab.
//   With Mirror on every piece gets a twin across the glyph's centre line, drawn as its mirror image (`fl`), unless
//   it lies on that line itself. A blade stays exactly where it was drawn: hubs are found by nearness, nothing is moved.
function wingResolve(src) {
  const f3 = strokeRound(src.w);
  const g = G(), p = BR.paramsOf(BR.wingNode(wingOf(src.brush))), st = { ...src, pts: src.pts.slice() };
  const others = g.strokes.filter(o => o !== src && isWing(o) && !o.neg);
  delete st.pr;
  if (st.neg && (st.kind === 'joint' || st.kind === 'strut')) st.kind = 'auto';
  if (st.neg && st.pts.length < 4) st.pts = [f3(st.pts[0] - st.w), st.pts[1], f3(st.pts[0] + st.w), st.pts[1]];      // a click: a dab
  if (st.kind === 'auto') {
    const kind = st.pts.length < 4 ? '' : BR.wingPick(st, others, p);
    if (kind) st.kind = kind; else delete st.kind;
  }
  if (st.neg && st.pts.length >= 4 && ['', 'spike', 'shard', 'plate'].includes(st.kind || '')) {
    const fit = BR.wingCutFit(st, others, p);
    if (fit) { st.pts = fit.pts.flatMap(c => [f3(c[0]), f3(c[1])]); st.w = f3(fit.w); if (fit.kind) st.kind = fit.kind; else delete st.kind; if (fit.kind === 'vents') st.sty = p.vent; }
  }
  // Seat: a piece that adds ink is settled into what it touches (BR.wingSeat) - its root run back into the piece it
  // grows from, armour turned onto the blade it is laid along and made to overhang it.
  if (!st.neg && st.pts.length >= 4 && !['joint', 'vents'].includes(st.kind || '')) {
    const sit = BR.wingSeat(st, others, p);
    if (sit) { const n = st.pts.length; st.pts[0] = f3(sit.A[0]); st.pts[1] = f3(sit.A[1]); st.pts[n - 2] = f3(sit.B[0]); st.pts[n - 1] = f3(sit.B[1]); st.w = f3(sit.w); if (sit.fl) st.fl = 1; else delete st.fl; }
  }
  let made = [st];
  const many = st.pts.length >= 4 ? BR.wingMulti(p, st, st.pts) : null;
  if (many) {
    made = many.map((m, i) => {
      const o = { ...st, pts: m.pts.flatMap(c => [f3(c[0]), f3(c[1])]), seed: (st.seed || 1) + i };
      if (m.kind) o.kind = m.kind; else delete o.kind;
      if (m.wk) o.w = f3(st.w * m.wk);
      if (m.sty) o.sty = m.sty;                           // a feather is a Vane armour blade whatever cut is in hand
      if (m.flip) { if (o.fl) delete o.fl; else o.fl = 1; }
      return o;
    });
  } else if (st.kind === 'wing') delete st.kind;        // too short to be a wing: a lance
  if (!ui.mirror) return made;
  const mid = g.adv / 2, out = [];
  for (const o of made) {
    out.push(o);
    let on = true;
    for (let i = 0; i < o.pts.length; i += 2) if (Math.abs(o.pts[i] - mid) >= 0.05) on = false;
    if (!on) out.push({ ...o, pts: o.pts.map((v, i) => i % 2 ? v : f3(2 * mid - v)), fl: o.fl ? 0 : 1 });
  }
  return out;
}
function wingFinish(st) {
  const f3 = strokeRound(st.w);
  if (!isWing(st)) return;
  const g = G(), res = wingResolve(st), at = g.strokes.indexOf(st);
  if (at >= 0) g.strokes.splice(at, 1, ...res);
}

// Onion skin, for cuts only: what the next Cut will take away, drawn in red before it happens.
//   while a Cut is being drawn - what it becomes on release, fitted to the blade under it (and its mirror twin);
//   while hovering with Alt held or Cut on - what a click here would cut.
// Strokes that add ink have no skin: they are drawn as they go.
let wingSeed = 1 + Math.floor(Math.random() * 999), altDown = false;
function wingGhost() {
  const b = wingBrush();
  if (!b || tool !== 'brush') return null;
  let src = null;
  if (drag && drag.k === 'brush' && drag.st && isWing(drag.st)) { if (drag.st.neg) src = drag.st; }     // only cuts are previewed
  else if (!drag && hover && (altDown || ui.neg || ui.wing === 'vents')) {
    src = { w: ui.brushW, pts: [hover.x, hover.y], brush: b.id, s: 1, seed: wingSeed };
    if (ui.wing) src.kind = ui.wing;
    const sty = BR.wingStyleOf(BR.paramsOf(BR.wingNode(b)), src.kind || ''); if (sty) src.sty = sty;
    if (altDown || ui.neg || ui.wing === 'vents') src.neg = 1;
  }
  if (!src) return null;
  const add = new Path2D(), cut = new Path2D();
  let any = false;
  const trace = (path, c) => { c.forEach((q, i) => (i ? path.lineTo(q[1], q[2]) : path.moveTo(q[1], q[2]))); path.closePath(); any = true; };
  try {
    // The pieces to come are laid out with what is already there, so the skin shows them as they will really sit:
    // no fins of their own on a hub that already has an owner, and the bridges and webs they will make to their neighbours.
    // The pieces to come are drawn with what is already there, so the skin shows them as they will really sit:
    // no fins of their own on a hub that already has an owner, and the bridges and webs they will make to their neighbours
    // (the contours a blade already there gains).
    const res = wingResolve(src), keep = G().strokes.filter(o => o !== src && isWing(o) && !o.neg);
    const A = previewRun(keep.concat(res), font.brushes), B = keep.length ? previewRun(keep, font.brushes) : null;
    const per = r => { const m = new Map(); if (r) for (const q of r.pieces) m.set(q.order, (m.get(q.order) || []).concat(q.contours)); return m; };
    const had = per(B), now = per(A);
    keep.forEach((o, i) => { for (const c of (now.get(i) || []).slice((had.get(i) || []).length)) trace(add, c); });
    for (const q of A.pieces) if (q.order >= keep.length) for (const c of q.contours) trace(add, c);
    for (const cv of A.cuts) if (cv.at >= keep.length) for (const c of cv.cut) trace(cut, c);
  } catch (err) { return null; }                        // a preview must never break drawing
  return any ? { add, cut } : null;
}
// Painted in the stroke's own space (the glyph's, or the letter's in a lettering piece). Ink to come is drawn nearly
// solid so it reads as the stroke itself; ink to be taken away is red with an outline.
function paintWingGhost(z) {
  const ghost = wingGhost();
  if (!ghost) return;
  ctx.fillStyle = 'rgba(13,110,220,0.78)'; ctx.fill(ghost.add, 'nonzero');
  ctx.fillStyle = 'rgba(242,72,34,0.62)'; ctx.fill(ghost.cut, 'nonzero');
  ctx.lineWidth = 1 / z; ctx.strokeStyle = 'rgba(242,72,34,0.95)'; ctx.stroke(ghost.cut);
}
addEventListener('keydown', e => { if (e.key === 'Alt' && !altDown) { altDown = true; if (wingBrush() && tool === 'brush') { e.preventDefault(); draw(); } } });
addEventListener('keyup', e => { if (e.key === 'Alt') { altDown = false; if (wingBrush() && tool === 'brush') { e.preventDefault(); draw(); } } });
addEventListener('blur', () => { altDown = false; });

/* ----- Shape tool (shapetool.js) ----- */
// Shape tool: the line just drawn becomes clean vector outlines (shapetool.js). A loop is a shape with sharp tips where
// the hand turned hard; an open line is a blade, rooted (full width, sunk in) at an end that starts or stops on ink.
// Mirror copies across the glyph's middle, Turns repeats round the glyph's centre; tips near either snap onto it.
// The result is ordinary paths: Edit points (A) reshapes them.
// the ink of what is drawn on (it was the font's glyph in every mode: in Design and Lettering the A lying behind took the clicks)
const drawnInk = () => (designing() ? layerPath(G()) : lettering() ? lpath(G()) : gpath(curCp)).p;
const shapeCentre = g => [g.adv / 2, -font.metrics.cap / 2];
function shapeMake(d) {
  const g = G();
  if (d.pts.length < 3) return [];
  const ink = drawnInk(), onInk = q => meas.isPointInPath(ink, q[0], q[1], 'nonzero');
  return ShapeTool.gesture(d.pts, {
    cut: d.cut, mirror: ui.mirror, axis: g.adv / 2, turns: ui.turns, centre: shapeCentre(g), snap: 10 / view.z,
    fat: ui.shapeFat, smooth: ui.shapeSmooth, rootA: !d.cut && onInk(d.pts[0]), rootB: !d.cut && onInk(d.pts[d.pts.length - 1]),
    px: 1 / view.z, minTol: 0.6 / view.z, closeGap: 14 / view.z,
  });
}
// while drawing, the finished shape is shown (worked out at most every 40 ms), so the hand can steer by the result
function shapePreview(d, force) {
  const now = performance.now();
  if (!force && d.at && now - d.at < 40) return;
  d.at = now;
  try { d.preview = shapeMake(d); } catch (err) { d.preview = null; }
}
function shapeFinish(d) {
  const g = G(), made = shapeMake(d);
  if (!made.length) return;
  checkpoint();
  for (const pt of made) { for (const n of pt.nodes) delete n.tip; delete pt.twin; g.paths.push(pt); }
}
/* ----- Sweep & fill tool (sweepfill.js) ----- */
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
  const g = G(), sweeps = wallSweeps(g);
  sweepHint = { t: now, at: [p.x, p.y] };
  if (!sweeps.length || meas.isPointInPath(drawnInk(), p.x, p.y, 'nonzero')) return;      // over ink: no gap to show
  try { const r = SweepFill.fillAt(sweeps, [p.x, p.y], { px: 1 / view.z }); if (r.path) sweepHint.path = r.path; else sweepHint.error = r.error; } catch (err) { /* nothing to show */ }
}
// A click with the Shape tool:
//   on a fill          -> that fill goes;            Alt on a line   -> that line goes (and its copies)
//   in a closed gap    -> the gap fills (Alt: it is cut out of what is there); its Mirror / Turns copies too
//   on ink             -> nothing (Alt: a round bite);  anywhere else  -> a dot of paint
function shapeClick({ at, cut, ws }) {
  const g = G(), px = 1 / view.z, guides = g.paths.filter(pt => pt.guide), lines = guides.map(sweepOf);
  const hit = g.paths.slice().reverse().find(pt => pt.fill && pt.closed && inPoly(flattenPath(pt.nodes), at[0], at[1]));
  if (cut && SweepFill.nearestLine(lines, at, 6 / view.z)) {
    checkpoint();
    const gone = new Set();
    for (const q of sweepCopies(f => f(at))) { const n = SweepFill.nearestLine(lines, q, 6 / view.z); if (n) gone.add(guides[n.si]); }
    g.paths = g.paths.filter(pt => !gone.has(pt)); sweepHint = null; return;
  }
  if (hit) { checkpoint(); g.paths = g.paths.filter(pt => pt !== hit); sweepHint = null; return; }
  const onInk = meas.isPointInPath(drawnInk(), at[0], at[1], 'nonzero');
  const dot = () => paintFinish({ pts: [at], ws: [ws || ui.brushW], neg: !!cut, gid: 'g' + Math.floor(Math.random() * 1e9).toString(36) });
  if (onInk) { if (cut) dot(); return; }
  const walls = wallSweeps(g), made = [];
  if (walls.length) for (const seed of sweepCopies(f => f(at))) {
    if (made.some(pt => inPoly(flattenPath(pt.nodes), seed[0], seed[1]))) continue;
    if (meas.isPointInPath(drawnInk(), seed[0], seed[1], 'nonzero')) continue;
    const r = SweepFill.fillAt(walls, seed, { px });
    if (r.path) { r.path.fill = true; r.path.seed = seed; if (cut) r.path.cut = true; made.push(r.path); }
  }
  if (made.length) { checkpoint(); g.paths.push(...made); sweepHint = null; return; }
  if (!cut) dot();
}
function sweepFinish(d) {
  const g = G(), px = 1 / view.z;
  let len = 0; for (let i = 1; i < d.pts.length; i++) len += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1]);
  const guides = g.paths.filter(pt => pt.guide), sweeps = guides.map(sweepOf);
  if (len * view.z < 6) { shapeClick({ at: d.pts[0], cut: d.cut }); return; }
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
/* ----- Paint & sharpen tool (paintshape.js) ----- */
// Paint & sharpen (paintshape.js). Every painted shape keeps its brush strokes (`paint`, on the first path of its group;
// all its paths share `paintGroup`), so painting over it again, or carving it with Alt, reworks the whole shape from
// all its strokes. A new stroke joins every painted shape it touches. Mirror / Turns copy each stroke.
const paintGroups = g => { const m = new Map(); for (const pt of g.paths) if (pt.paintGroup) { if (!m.has(pt.paintGroup)) m.set(pt.paintGroup, { paths: [], strokes: [] }); const e = m.get(pt.paintGroup); e.paths.push(pt); if (pt.paint) e.strokes.push(...pt.paint); } return m; };
// the brush width at this moment: a pen's pressure (0.5 = the set size, 1 = twice it), else the set size (scroll while
// painting changes it - the stroke then swells or thins from there on)
function paintWidthOf(e) {
  const pressed = (e.pointerType === 'pen' || e.pointerType === 'touch') && e.pressure > 0;
  return Math.max(ui.brushW * 0.02, pressed ? ui.brushW * 2 * e.pressure : ui.brushW);
}
function paintStrokesOf(d) {
  const ws = d.ws && d.ws.length === d.pts.length ? d.ws.slice() : null, w = ws ? Math.max(...ws) : ui.brushW, out = [];
  for (const f of sweepCopies(f => f)) out.push({ pts: d.pts.map(q => f(q)), w, ...(ws ? { ws } : {}), neg: !!d.neg, group: d.gid });
  return out;
}
// which painted shapes a set of strokes touches (brushes overlap)
function paintTouched(g, strokes) {
  const hit = [];
  for (const [id, e] of paintGroups(g)) {
    const near = e.strokes.some(o => !o.neg && strokes.some(s => { const reach = (o.w + s.w) / 2; for (let i = 0; i < s.pts.length; i += 2) for (let j = 0; j < o.pts.length; j += 2) if (Math.hypot(s.pts[i][0] - o.pts[j][0], s.pts[i][1] - o.pts[j][1]) < reach) return true; return false; }));
    if (near) hit.push(id);
  }
  return hit;
}
// (a dab under a pixel across comes back as one point: no shape, and gone when the file is read again)
function paintMake(strokes, fast) { return PaintShape.paintShape(strokes, { px: 1 / view.z, smooth: ui.shapeSmooth, blade: ui.paintBlade, fast: !!fast }).filter(pt => pt.nodes.length > 1); }
function paintPreview(d) {
  const now = performance.now();
  if (d.at && now - d.at < Math.max(70, 3 * (d.cost || 0))) return;      // a slow preview is spaced out further
  d.at = now;
  try {
    const g = G(), mine = paintStrokesOf(d), groups = paintGroups(g), ids = paintTouched(g, mine);
    d.previewIds = ids;
    const all = ids.flatMap(id => groups.get(id).strokes).concat(mine);
    d.preview = d.neg && !ids.length ? [] : paintMake(all, true);
    d.cost = performance.now() - now;
  } catch (err) { d.preview = null; }
}
function paintFinish(d) {
  const g = G();
  if (d.pts.length < 2) { d.pts.push([d.pts[0][0] + 1e-3, d.pts[0][1]]); d.ws.push(d.ws[0]); }     // a click: a dab
  const mine = paintStrokesOf(d), groups = paintGroups(g), ids = paintTouched(g, mine);
  if (d.neg && !ids.length) return;                                         // carving nothing
  const strokes = ids.flatMap(id => groups.get(id).strokes).concat(mine), made = paintMake(strokes);
  if (!made.length && !ids.length) { toast('Too small to paint at this zoom'); return; }
  checkpoint();
  const gid = 'p' + Math.floor(Math.random() * 1e9).toString(36);
  const gone = new Set(ids.flatMap(id => groups.get(id).paths));
  g.paths = g.paths.filter(pt => !gone.has(pt));
  made.forEach((pt, i) => { pt.paintGroup = gid; if (i === 0) pt.paint = strokes.map(st => { const f3 = strokeRound(st.w); return { w: st.w, neg: st.neg, pts: st.pts.map(q => [f3(q[0]), f3(q[1])]), ...(st.ws ? { ws: st.ws.map(f3) } : {}), ...(st.group !== undefined ? { group: st.group } : {}) }; }); g.paths.push(pt); });
  if (!made.length && strokes.length) toast('Nothing left of that shape');
}
/* ----- tool guides drawn on the canvas (paint, sweep, shape) ----- */
function drawPaintGuides(g) {
  const z = view.z, X = x => view.x + x * z, Y = y => view.y + y * z;
  ctx.save();
  if (drag && drag.k === 'paint2') {
    // the brush as painted, faint; the crisp result it will become on top
    ctx.strokeStyle = drag.neg ? 'rgba(242,72,34,0.25)' : 'rgba(13,153,255,0.18)'; ctx.lineWidth = ui.brushW * z; ctx.lineCap = ctx.lineJoin = 'round';
    for (const f of sweepCopies(f => f)) { ctx.beginPath(); drag.pts.forEach((q, i) => { const r = f(q); i ? ctx.lineTo(X(r[0]), Y(r[1])) : ctx.moveTo(X(r[0]), Y(r[1])); }); ctx.stroke(); }
    if (drag.preview) {
      const pv = new Path2D();
      for (const pt of drag.preview) { const N = pt.nodes; pv.moveTo(X(N[0].x), Y(N[0].y)); for (let i = 0; i < N.length; i++) { const a = N[i], b = N[(i + 1) % N.length]; pv.bezierCurveTo(X(a.ox), Y(a.oy), X(b.ix), Y(b.iy), X(b.x), Y(b.y)); } pv.closePath(); }
      ctx.fillStyle = 'rgba(13,153,255,0.45)'; ctx.fill(pv, 'evenodd'); ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1.2; ctx.stroke(pv);
    }
  } else if (hover) {
    // the brush under the pointer
    ctx.beginPath(); ctx.arc(X(hover.x), Y(hover.y), ui.brushW * z / 2, 0, 7); strokeSel(1, altDown || ui.shapeCut ? '#f24822' : '#0d99ff');
  }
  ctx.restore();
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

function drawShapeGuides(g) {
  const z = view.z, X = x => view.x + x * z, Y = y => view.y + y * z;
  ctx.save();
  ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(162,89,255,0.6)';
  const [cx, cy] = shapeCentre(g);
  if (ui.mirror) { ctx.beginPath(); ctx.moveTo(X(cx), Y(-font.metrics.ascent)); ctx.lineTo(X(cx), Y(font.metrics.descent)); ctx.stroke(); }
  if (ui.turns > 1) {
    ctx.beginPath();
    for (let k = 0; k < ui.turns; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / ui.turns, r = font.metrics.ascent; ctx.moveTo(X(cx), Y(cy)); ctx.lineTo(X(cx + Math.cos(a) * r), Y(cy + Math.sin(a) * r)); }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (drag && drag.k === 'shape' && drag.pts.length > 1) {
    // the finished shape, live; the hand's own line faint underneath
    if (drag.preview && drag.preview.length) {
      const pv = new Path2D();
      for (const pt of drag.preview) {
        const N = pt.nodes; pv.moveTo(X(N[0].x), Y(N[0].y));
        for (let i = 0; i < N.length; i++) { const a = N[i], b = N[(i + 1) % N.length]; pv.bezierCurveTo(X(a.ox), Y(a.oy), X(b.ix), Y(b.iy), X(b.x), Y(b.y)); }
        pv.closePath();
      }
      ctx.fillStyle = drag.cut ? 'rgba(242,72,34,0.35)' : 'rgba(13,153,255,0.35)'; ctx.fill(pv, 'nonzero');
      ctx.strokeStyle = drag.cut ? '#f24822' : '#0d99ff'; ctx.lineWidth = 1.5; ctx.stroke(pv);
    }
    ctx.strokeStyle = drag.cut ? 'rgba(242,72,34,0.4)' : 'rgba(13,153,255,0.4)'; ctx.lineWidth = 1; ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath(); drag.pts.forEach((q, i) => i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))); ctx.stroke();
  }
  ctx.restore();
}

/* ----- end of a drag: pointer up commits the stroke; canvas extras; zoom ----- */
// (beside the pen while drawing a Snap stroke: the ends it would get if lifted now)
const snapFinLabel = () => { const f = drag && drag.k === 'brush' && drag.snapLive && drag.st.fin; return f ? [f[0] === 'stop' ? 'blunt start' : '', f[1] === 'stop' ? 'blunt end' : f[1] === 'flick' ? 'needle end' : ''].filter(Boolean).join(' · ') : ''; };
// Snap, while drawing: the end the stroke would get if lifted now is shown on it (and named at the pen)
function snapLiveFin(d, now, quiet) {
  if (drag !== d) { clearInterval(d.snapLive); return; }
  const f = snapFinish(d.raw, now, d.st.w, SNAP_FIN.px / view.z), was = JSON.stringify(d.st.fin || null), is = JSON.stringify(f);
  if (was === is) return;
  if (f) d.st.fin = f; else delete d.st.fin;
  if (!quiet) glyphChanged();      // (on a pointer move the glyph is redrawn anyway)
}
// Esc while the button is down: what is being dragged goes back to where it was, with no undo step left (Photoshop's,
// Illustrator's). Only drags that change nothing but the drawing; a transform's own Esc is Ctrl T's.
const DRAG_BACK_FONT = new Set(['line', 'move', 'adv', 'metric', 'node', 'handle', 'pathmove', 'width']);      // (Font: the letter moved, its width, the guides, points; Lettering: every drag of a letter)
const DRAG_BACK = new Set(['media', 'multi', 'board', 'strokes', 'node', 'handle', 'pathmove', 'guide', 'band', 'line', 'shpnew', 'vecnew', 'grad', 'vecr', 'shpdot', 'width', 'f3dnew']);
let dragN = 0;
cv.addEventListener('pointerdown', () => { dragN = histN; }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && dragCancel()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
// Keys while something is drawn or dragged with the button down. Undo takes back what is in the hand (it used to take back the
// step before it, and the hand drew on). A command that changes the drawing or goes to another letter waits for the button: the
// arrows, Delete, Paste or Duplicate in the middle of a stroke cut it off there, or put its end on another letter.
const DRAWS = new Set(['brush', 'line', 'shape', 'sweep', 'sweepBend', 'sweepPaint', 'paint2', 'paint', 'erase', 'rect']);
addEventListener('keydown', e => {
  if (!drag || !drag.k || ['pan', 'zoom', 'size'].includes(drag.k)) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), draws = DRAWS.has(drag.k);
  if (mod && k === 'z' && !e.shiftKey && dragCancel(true)) { e.preventDefault(); return e.stopImmediatePropagation(); }
  if (!draws && !['pen', 'width', 'node', 'handle', 'pathmove'].includes(drag.k) || (drag.k === 'pen' && k === 'z')) return;
  if (mod ? /^[a-z[\]]$/.test(k) && k !== 's' && k !== 'c' : /^arrow/.test(k) || ['delete', 'backspace', ',', '.', '<', '>'].includes(k)) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
function dragCancel(undo) {              // undo: asked by Ctrl Z, which takes back a stroke in the hand too
  if (fxHold) return false;            // (the Layer Style window is open: a drag has no step of its own to go back to)
  if (!drag || !((undo && DRAWS.has(drag.k)) || (designing() ? DRAG_BACK.has(drag.k) : inFont() ? DRAG_BACK_FONT.has(drag.k) : lettering() && (drag.lt || DRAG_BACK_FONT.has(drag.k)))) || drag.typing || drag.turn || (drag.k === 'media' && tfActive(layerById(drag.id)))) return false;
  const n = Math.min(histN - dragN, hist.length), was = histPicked(), keep = designKeep();
  if (drag.snapLive) clearInterval(drag.snapLive);
  drag = null; snapShow = []; sweepHint = null;
  if (n > 0) {
    let step; for (let i = 0; i < n; i++) step = hist.pop();
    font = keepState(deserialize(step)); histPick(was); afterLoad(false, keep); redoBack();
  }
  flushDeferred(); syncUndo(); syncCursor(); draw();
  return true;
}
const CLICK_ONLY = new Set(['erase', 'width', 'node', 'handle', 'pathmove', 'move', 'adv', 'metric', 'rect']);
function endDrag(ev) {
  if (!drag) return;
  if (drag.k === 'strokes') return strokeDragEnd();      // strokes of a drawing layer moved by the Move tool (app-strokes.js)
  snapShow = [];                         // (what the drag snapped to: app-guides.js)
  if (drag.snapLive) clearInterval(drag.snapLive);
  if (designing() && drag.k === 'line') inkHopAlong(drag.a, drag.b);      // (what crosses a picture over its layer goes above it)
  if (designing() && ['paint2', 'shape', 'sweep'].includes(drag.k) && drag.pts) {
    let a = null;
    drag.pts.forEach((q, i, all) => { const b = { x: q[0], y: q[1] }; if (!a || i === all.length - 1 || Math.hypot(b.x - a.x, b.y - a.y) * view.z > 12) { inkHopAlong(a || b, b); a = b; } });
  }
  const g = G(), d = drag;
  drag = null;
  flushDeferred();                       // tiles, preview strip and save held back during the drag (app.js, redraw pacing)
  if (designing()) pickUp(d, ev);        // a Move-tool click on stacked layers: the next one down, and the stack panel (app-pick.js)
  if (d.k === 'zoom') return zoomDragEnd(d);
  if (d.k === 'media') return mediaDragEnd(d);
  if (d.k === 'board') return boardDragEnd(d);
  if (d.k === 'f3dnew') return f3dNewEnd(d);
  if (d.k === 'shpdot') return shpDotEnd(d);
  if (d.k === 'shpnew') return shpNewEnd(d);
  if (vecDragEnd(d)) return;            // (app-vector.js)
  if (d.k === 'guide') return guideDragEnd(d);
  if (d.lt) return letteringUp(d);
  if (d.k === 'size') { draw(); return; }
  if (d.k === 'brush') {
    strokeCatchUp(d);
    if (designing() && d.st.pts.length >= 4) {      // the stroke's end lands on a guide, edge or grid line near it
      // (tested where the pointer let go, not where the steadied line got to, which lags behind it)
      const q = d.st.pts, n = q.length, tip = d.tip || { x: q[n - 2], y: q[n - 1] };
      // (what was there when it began: measuring the layer again would trace all of it, unfinished stroke and all. Its own two
      //  ends count as points to snap to, as they always did)
      const T = d.snapT && { ...d.snapT, pts: d.snapT.pts.concat((ui.snapTo || snapToClean(null)).points ? [{ x: q[0], y: q[1], why: 'end point' }, { x: q[n - 2], y: q[n - 1], why: 'end point' }] : []) };
      const s = designSnapPt({ x: tip.x, y: tip.y }, ev, undefined, T || undefined);
      const r = d.raw[d.raw.length - 1];
      for (const h of snapShow) {           // (finishStroke builds the stroke again from the raw points: the last one moves too)
        if (h.x !== undefined) { q[n - 2] = s.x; if (r) r.x = s.x; }
        else { q[n - 1] = s.y; if (r) r.y = s.y; }
      }
      snapShow = [];
    }
    finishStroke(d.st, d.raw, performance.now());
    if (TGEngineFast.tooLong(d.st, font.brushes)) toast('Too long for its size: this stroke is a plain line. Make the brush bigger to draw it with ' + ((font.brushes.find(b => b.id === d.st.brush) || {}).name || 'the brush'), 6000);
    else if (d.st.w * view.z < 0.15) toast('Too thin to see at this zoom: press ] for a bigger brush, or zoom in', 5000);
    veilGrainFor(d.st);
    brushScaled(d.st, () => circuitFinish(d.st));
    brushScaled(d.st, far => { for (const made of ironFinish(d.st, far ? null : d.ironKeep)) ironMirror(made); });
    brushScaled(d.st, () => wingFinish(d.st));
  } else if (d.k === 'line') {
    checkpoint();
    const pts = (d.a.x === d.b.x && d.a.y === d.b.y) ? [d.a.x, d.a.y] : [d.a.x, d.a.y, d.b.x, d.b.y];
    const line = { w: ui.brushW, pts }, bid = brushId();
    if (bid) { line.brush = bid; line.s = 1; line.seed = 1 + Math.floor(Math.random() * 999); }
    if (bid && circuitOf(bid) && ui.element) line.kind = ui.element;
    else if (bid && ironOf(bid) && ui.iron) line.kind = ui.iron;
    else if (bid && wingOf(bid) && ui.wing) line.kind = ui.wing;
    if (bid && wingOf(bid)) { const sty = BR.wingStyleOf(BR.paramsOf(BR.wingNode(wingOf(bid))), line.kind || ''); if (sty) line.sty = sty; }
    if (bid && wingOf(bid) && (ui.neg || line.kind === 'vents')) line.neg = 1;
    g.strokes.push(line);
    if (tzIs(line)) tzFinish(line, [d.a, d.b].slice(0, pts.length / 2).map(q => ({ x: q.x, y: q.y })));      // a Tatreez line: what it is, on the layer's grid (app-tatreez.js)
    brushScaled(line, () => circuitFinish(line));
    brushScaled(line, () => { for (const made of ironFinish(line)) ironMirror(made); });
    brushScaled(line, () => wingFinish(line));
  } else if (d.k === 'shape') {
    shapeFinish(d);
  } else if (d.k === 'sweep') {
    sweepFinish(d);
  } else if (d.k === 'paint2') {
    let len = 0; for (let i = 1; i < d.pts.length; i++) len += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1]);
    if (len * view.z < 6) shapeClick({ at: d.pts[0], cut: d.neg, ws: d.ws[0] }); else paintFinish(d);
  } else if (d.k === 'sweepBend' || d.k === 'sweepPaint') {
    sweepHint = null;                 // (the fills are worked out finely again on the redraw: the drag is over)
  } else if (d.k === 'rect') {
    checkpoint();
    for (let c = Math.min(d.c0, d.c1); c <= Math.max(d.c0, d.c1); c++)
      for (let r = Math.min(d.r0, d.r1); r <= Math.max(d.r0, d.r1); r++)
        if (inFrame(c, r)) { if (d.erase) g.cells.delete(c + ',' + r); else g.cells.add(c + ',' + r); }
  } else if (d.k === 'pan') {
    syncCursor();
    return;
  } else if (d.k === 'move' && designing()) {      // a drawing layer slid while dragged: its strokes shifted now (app-pointer.js)
    if (!d.off || (!d.off[0] && !d.off[1])) { stepBack(); draw(); return; }      // (a click: nothing moved, no history step)
    const e = designCache.get(g);
    shiftGlyph(g, d.off[0], d.off[1], d.base);
    const moved = inkShifted(d.base, e, d.off[0], d.off[1]);      // (its contours shifted, if its brushes allow: app-design.js)
    if (moved) inkMoved = { l: g, e: moved };
    if (font.design.layers.includes(g)) { designCache.delete(g); adoptMoved([g]); }      // (onto another artboard: on top of what is there, app-boards.js)
  }
  // a click that only picked or missed (a point, a guide, the frame's edge, the eraser on nothing) is no step: Undo then seemed dead
  // (Ironwork's Fill outside a gap, or a Gate with no box, makes nothing: said, and no step either)
  if (ironNone) toast(ironNone === 'gate' ? 'Drag a box from corner to corner: the gate fills it' : ironNone === 'fill' ? 'No gap here: click inside a frame, an arch or closed ironwork' : 'No room for that piece here');
  if ((ironNone || CLICK_ONLY.has(d.k)) && stepSame()) stepBack();
  ironNone = '';
  glyphChanged();
}
// (a drag leaves the pointer somewhere else than it was: what lies under it now is what shows as under it, not what did when it was pressed)
addEventListener('pointerup', e => { if (drag && e.target === cv && drag.k !== 'size') hover = gpos(e); }, true);
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('pointerleave', () => { hover = null; if (!drag) draw(); });
cv.addEventListener('contextmenu', e => e.preventDefault());
// (a double-click opens what is under it, but not with a tool that draws or selects: two quick dabs of a brush, or the press
// that closes a polygonal lasso, stay that tool's)
const DBL_OWN = ['pen', 'brush', 'line', 'eraser', 'paint', 'shape', 'pencil', 'rect', 'width', 'stamp', 'heal', 'spot'], dblOpens = () => !DBL_OWN.includes(tool) && !pselTool();
cv.addEventListener('dblclick', e => {
  if (designing() && dblOpens() && typeof f3dAt === 'function') { const f = f3dAt(gpos(e)); if (f && !f.locked) return f3dEnter(f); }      // work inside a 3D frame (app-frame3d.js)
  if (designing() && tool === 'move' && smartDouble(gpos(e))) return;      // a smart object: its contents (app-smart.js)
  if (designing() && tool === 'move' && psdDouble(gpos(e))) return;      // a text Photoshop stored: made editable, then typed in (app-psd.js)
  if (designing() && dblOpens()) { const t = textAt(gpos(e)); if (t && !t.locked) { if (textEd && textEd.l === t) return; setTool('text'); designSel = t.id; return editText(t, false, gpos(e)); } }      // edit text in place, the caret where it was pressed
  if (tool === 'pen') return finishPen();          // double-click ends the outline
  if (tool !== 'node') return;
  const p = gpos(e), hn = hitNode(p);
  if (hn) { checkpoint(); toggleNode(hn.path, hn.node); sel = hn; return glyphChanged(); }
  const hs = hitSegment(p);
  if (hs) { checkpoint(); sel = { path: hs.path, node: splitSegment(hs.path, hs.i, hs.t) }; glyphChanged(); }
});

cv.addEventListener('wheel', e => {
  e.preventDefault();
  if ((tool === 'paint' || tool === 'shape') && (drag ? drag.k === 'paint2' : !e.ctrlKey && !e.metaKey && e.shiftKey)) {     // scroll while painting (or Shift-scroll): brush size
    ui.brushW = sizeRound(ui.brushW * Math.exp(-e.deltaY * 0.0015));      // (no limit either way)
    if (drag) { drag.at = 0; paintPreview(drag); }
    draw(); return;
  }
  if (drag && drag.k === 'shape') {    // scroll while drawing: a fatter / thinner blade, seen at once in the preview
    ui.shapeFat = clamp(Math.round(ui.shapeFat * Math.exp(-e.deltaY * 0.0015) * 1000) / 1000, 0.03, 0.5);
    shapePreview(drag, true); draw();
    return;
  }
  if (e.altKey) {                      // Alt + scroll: brush thickness
    ui.brushW = sizeRound(ui.brushW * (e.deltaY > 0 ? 1 / 1.07 : 1.07));      // (7 % a notch: the same feel at any size, no limit either way)
    hover = gpos(e);
    if (tool !== 'brush' && tool !== 'line' && tool !== 'shape') setTool('brush'); else draw();      // (Tribal shapes is a brush style: it stays)
    toast('Thickness ' + fmtSize(ui.brushW));
  } else if (e.ctrlKey || e.metaKey) {
    const p = gpos(e);
    fxViewMoved();                     // (the view is moving: effects show their last result until it settles, app-fx.js)
    wheelZoom(e, [p.sx, p.sy]);
  } else {
    fxViewMoved();
    view.user = true;
    view.x -= e.deltaX; view.y -= e.deltaY;
    draw();
  }
}, { passive: false });

/* ----- the canvas scrolls while something is dragged to its edge ----- */
// Held within EDGE_IN px of the edge of the canvas that is seen, or past it (over the windows), the view moves that way,
// faster further out, and what is dragged goes along; back inside, it stops. Only once the drag has been away from the
// edge, so one that starts there does not run off. A drawn line or stroke never scrolls: the hand is what it follows.
const EDGE_DRAGS = new Set(['media', 'multi', 'move', 'strokes', 'band', 'board', 'mt', 'st', 'shpnew', 'vecnew', 'f3dnew', 'node', 'pathmove']), EDGE_PSEL = new Set(['box', 'shift', 'obj']);
const EDGE_IN = 12, EDGE_WAIT = 180;
const edge = { d: null, e: null, clear: false, since: 0, last: 0, raf: 0, own: false };
const edgeDragNow = () => (!designing() ? null : drag ? (EDGE_DRAGS.has(drag.k) && !drag.turn && !(drag.k === 'mt' && drag.mode === 'turn') && !(drag.k === 'st' && drag.h.m === 'turn') ? drag : null) : PSD && EDGE_PSEL.has(PSD.k) ? PSD : null);
// how far past the edges' inner side the pointer is: [across, down], 0 inside
function edgeOver(e) {
  const r = cv.getBoundingClientRect(), s = insets(), x = e.clientX - r.left, y = e.clientY - r.top, out = (v, lo, hi) => (v < lo ? v - lo : v > hi ? v - hi : 0);
  return [out(x, s.l - 12 + EDGE_IN, cw - s.r + 12 - EDGE_IN), out(y, s.t - 16 + EDGE_IN, chh - s.b + 16 - EDGE_IN)];
}
// the drag told that the canvas moved under a pointer that did not
function dragAgain(e) {
  cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: e.pointerType, buttons: e.buttons, pressure: e.pressure, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey }));
}
function edgeStep(now) {
  edge.raf = 0;
  const d = edgeDragNow();
  if (!d || d !== edge.d) { edge.d = null; return; }
  const [ox, oy] = edgeOver(edge.e), v = o => (o ? Math.sign(o) * Math.min(1800, 240 + Math.abs(o) * 18) : 0), dt = Math.min(0.12, (now - edge.last) / 1000);
  edge.last = now;
  if (!ox && !oy) { edge.since = 0; return; }
  if (now - edge.since >= EDGE_WAIT) {
    fxViewMoved(); view.user = true;
    view.x -= v(ox) * dt; view.y -= v(oy) * dt;
    edge.own = true;                     // (told from the hand's own moves: it started the wait anew at every step, and the canvas crept in jerks)
    try { dragAgain(edge.e); } finally { edge.own = false; }
    drawSoon();
  }
  edge.raf = requestAnimationFrame(edgeStep);
}
addEventListener('pointermove', e => {
  const d = edgeDragNow();
  if (!d || edge.own) return;
  if (edge.d !== d) Object.assign(edge, { d, clear: false, since: 0 });
  edge.e = e;
  const [ox, oy] = edgeOver(e);
  if (!ox && !oy) { edge.clear = true; return; }
  if (!edge.clear || edge.raf) return;
  edge.since = edge.last = performance.now();
  edge.raf = requestAnimationFrame(edgeStep);
}, true);
// the wheel turned while something is dragged (the view moves or zooms under a pointer that stands still): the same
cv.addEventListener('wheel', () => { const d = edgeDragNow(); if (d && d === edge.d && edge.e) dragAgain(edge.e); }, { passive: true });

// Ctrl + scroll beside the canvas: over the bars that float on it or edge it, the canvas zooms and scrolls as under them;
// over a window or a dialog nothing (the browser zoomed the whole page, its bars out of sight)
addEventListener('wheel', e => {
  if (e.defaultPrevented || e.target === cv) return;
  const zoom = e.ctrlKey || e.metaKey, bar = e.target.closest && e.target.closest('#toolbar, #statusBar');
  if (!zoom && !bar) return;
  e.preventDefault();
  if (bar && !in3d()) cv.dispatchEvent(new WheelEvent('wheel', e));
}, { passive: false });

/* ----- zoom: wheel, pinch, keys, levels, the zoom menu, Z + drag ----- */
// view.z is screen pixels per unit; 30 = 100%. Ctrl + wheel zooms about the pointer: a wheel notch moves one level on the
// fine WHEEL_LEVELS ladder (Shift: 3% at a time), a trackpad pinch follows the fingers. + / - step through ZOOM_LEVELS
// about the pointer, Shift 0 is 100%, Shift 1 fits, Shift 2 zooms to the drawing. Hold Z and drag right / left to zoom
// smoothly about the press point; Z + click zooms in a level there, Z + Alt + click out.
const Z100 = 30, ZOOM_MIN = 1.5, ZOOM_MAX = Z100 * 1e4;      // (no practical limit: 1,000,000 %)
// Design mode is an endless canvas: panning has no edge, and zoom runs from 0.001% to 25600%. (Deeper than that, a 2D
// canvas, which works in 32-bit floats, starts to shake drawings that sit far from the origin.) Past either end of a ladder
// the wheel steps 10% and + / - double or halve. Font and lettering modes keep 5% .. 2000%.
const DESIGN_ZOOM_MIN = Z100 * 1e-5, DESIGN_ZOOM_MAX = Z100 * 1e5;
const zoomMin = () => modeHook('zoomRange')[0], zoomMax = () => modeHook('zoomRange')[1];      // (each mode's `zoomRange` hook: Design's below, the others 5% .. 2000%)
defineMode('design', { zoomRange: () => [DESIGN_ZOOM_MIN, DESIGN_ZOOM_MAX] });
const ZOOM_LEVELS = [5, 10, 15, 25, 33, 50, 67, 75, 100, 125, 150, 200, 300, 400, 600, 800, 1200, 1600, 2000];
// the wheel's ladder: about 10% apart everywhere, every ZOOM_LEVELS level on it
const WHEEL_LEVELS = [5, 6, 7, 8, 9, 10, 11, 12.5, 14, 15, 17, 20, 22, 25, 28, 30, 33, 37, 40, 45, 50, 55, 60, 67, 75, 83, 90, 100, 110, 125, 140,
  150, 165, 180, 200, 225, 250, 275, 300, 330, 365, 400, 450, 500, 550, 600, 670, 750, 800, 900, 1000, 1100, 1200, 1350, 1500, 1600, 1800, 2000];
const zoomPct = () => view.z / Z100 * 100;
let mouseAt = null, zoomKey = false;                 // pointer over the canvas (screen px); Z held
cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); mouseAt = [e.clientX - r.left, e.clientY - r.top]; });
cv.addEventListener('pointerleave', () => { mouseAt = null; });
const zoomCentre = () => mouseAt || viewMidPx();

function wheelZoom(e, at) {
  const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1);
  if (Math.abs(dy) >= 50 && Math.abs(e.deltaX) < 1) {                       // a wheel notch: the next level, or 3% with Shift
    if (e.shiftKey) return zoomAt(at[0], at[1], Math.pow(1.03, -Math.sign(dy)));
    return zoomStep(-Math.sign(dy), at, WHEEL_LEVELS);
  }
  zoomAt(at[0], at[1], Math.exp(-dy * 0.01 * (e.shiftKey ? 0.25 : 1)));    // pinch / smooth scroll
}
function zoomAt(sx, sy, factor) { zoomSet(view.z * factor, sx, sy); }
function zoomSet(z, sx = viewMidPx()[0], sy = viewMidPx()[1]) {
  z = clamp(z, zoomMin(), zoomMax());
  if (z >= Z100 / 100 && Math.abs(z - Math.round(z / Z100 * 100) * Z100 / 100) < 1e-3) z = Math.round(z / Z100 * 100) * Z100 / 100;   // whole percents stay whole (from 1% up)
  const k = z / view.z;
  view.user = true;
  view.x = sx - (sx - view.x) * k;
  view.y = sy - (sy - view.y) * k;
  view.z = z;
  syncZoom();
  draw();
}
const zoomToPct = (pct, at = zoomCentre()) => zoomSet(pct / 100 * Z100, at[0], at[1]);
function zoomStep(dir, at = zoomCentre(), levels = ZOOM_LEVELS) {          // next level up or down from where the zoom is now
  const now = zoomPct(), lo = levels[0], hi = levels[levels.length - 1];
  if (designing() && (dir > 0 ? now >= hi / 1.01 || now < lo / 1.01 : now <= lo * 1.01 || now > hi * 1.01)) {      // past the ladder: on and on
    const f = levels === WHEEL_LEVELS ? 1.1 : 2;
    let next = dir > 0 ? now * f : now / f;
    if (now < lo && next > lo) next = lo;
    if (now > hi && next < hi) next = hi;
    return zoomToPct(next, at);
  }
  const next = dir > 0 ? levels.find(l => l > now * 1.01) : [...levels].reverse().find(l => l < now / 1.01);
  zoomToPct(next || (dir > 0 ? hi : lo), at);
}
// the ink on the canvas, in units: [x0, y0, x1, y1], or null when nothing is drawn
// (each mode's `inkBox` hook, app-modes.js: Design designBox, Font the glyph below, Lettering and 3D none)
function inkBox() { return modeHook('inkBox'); }
defineMode('design', { inkBox: () => designBox() });
defineMode('lettering', { inkBox: () => null });
defineMode('font', { inkBox: glyphInkBox });
function glyphInkBox() {
  const cs = gpath(curCp).cs;
  if (!cs) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cs) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) {
    if (s[i] < x0) x0 = s[i]; if (s[i] > x1) x1 = s[i];
    if (s[i + 1] < y0) y0 = s[i + 1]; if (s[i + 1] > y1) y1 = s[i + 1];
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}
// Shift 2: what is selected (layers, a group, an artboard) fills the view; nothing selected: the whole drawing (Shift 1 is
// always all of it, and in Design the two did the same)
function zoomSelBox() {
  if (!designing()) return null;
  const b = selBoard();
  return b ? [b.x, b.y, b.x + b.w, b.y + b.h] : designSel || msIds().length || currentGroup() ? boundsOf(selLayers()) : null;
}
const zoomInkName = () => (zoomSelBox() ? 'Zoom to selection' : 'Zoom to drawing');
function zoomToInk() {
  const b = zoomSelBox() || inkBox();
  if (!b) { fitView(); return draw(); }
  zoomToBox(b);
}
// Ctrl + click a layer's eye (Layers panel): the view fits that layer, its visibility unchanged
function zoomToLayer(l) {
  const b = l && layerBox(l);
  if (!b) return toast(`“${l ? l.name : 'Layer'}” has nothing to show`);
  zoomToBox(b);
}
function zoomToBox(b) {
  const ins = insets(), aw = cw - ins.l - ins.r, ah = chh - ins.t - ins.b;
  const w = Math.max(b[2] - b[0], 0.5), h = Math.max(b[3] - b[1], 0.5);
  view.z = clamp(Math.min((aw - 120) / w, (ah - 120) / h), zoomMin(), zoomMax());
  view.user = true;
  view.x = ins.l + aw / 2 - (b[0] + b[2]) / 2 * view.z;
  view.y = ins.t + ah / 2 - (b[1] + b[3]) / 2 * view.z;
  syncZoom();
  draw();
}

// Z + drag: right zooms in, left zooms out, about the point pressed
function zoomDragStart(e) {
  const r = cv.getBoundingClientRect();
  drag = { k: 'zoom', cx: e.clientX, sx: e.clientX - r.left, sy: e.clientY - r.top, z0: view.z, moved: false, out: e.altKey };
  cv.style.cursor = e.altKey ? 'zoom-out' : 'zoom-in';
}
function zoomDragMove(e) {
  const dx = e.clientX - drag.cx;
  if (Math.abs(dx) > 3) drag.moved = true;
  if (!drag.moved) return;
  fxViewMoved();
  const z = clamp(drag.z0 * Math.exp(dx * 0.008), zoomMin(), zoomMax()), k = z / view.z;
  view.user = true;
  view.x = drag.sx - (drag.sx - view.x) * k;
  view.y = drag.sy - (drag.sy - view.y) * k;
  view.z = z;
  syncZoom();
  drawSoon();
}
function zoomDragEnd(d) {
  if (!d.moved) zoomStep(d.out ? -1 : 1, [d.sx, d.sy]); else { fxViewSettle(); draw(); }      // (fxViewSettle: the sharp effects now, app-fx.js)
  syncCursor();
}

// the zoom menu, under the percentage in the menu bar: type an exact value, or pick a level
function zoomMenu(anchor, above = false) {         // above: opened from the bottom bar
  const r = anchor.getBoundingClientRect();
  openPop([
    { input: true, label: 'Zoom', suffix: '%', value: zoomPct() < 1 ? +zoomPct().toPrecision(2) : Math.round(zoomPct() * 10) / 10, apply: v => { if (v > 0) zoomToPct(v, viewMidPx()); } },
    'sep',
    { label: 'Zoom in', kbd: '+', run: () => zoomStep(1, viewMidPx()) },
    { label: 'Zoom out', kbd: '−', run: () => zoomStep(-1, viewMidPx()) },
    'sep',
    { label: 'Zoom to fit', kbd: 'Shift 1', run: () => { fitView(); draw(); } },
    { label: zoomInkName(), kbd: 'Shift 2', run: zoomToInk },
    { label: 'Zoom to 100%', kbd: 'Shift 0', run: () => zoomToPct(100, viewMidPx()) },
    'sep',
    ...[25, 50, 200, 400, 800].map(l => ({ label: l + '%', checked: Math.abs(zoomPct() - l) < 0.5, run: () => zoomToPct(l, viewMidPx()) })),
  ], above ? r.left + r.width / 2 - 100 : r.right - 200, above ? r.top : r.bottom + 6, above, 'zoom');
}
