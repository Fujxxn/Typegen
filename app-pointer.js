/* Typegen app: pointer tools: pen and node editing, thickness tool, magnetic tracing, the Snap brain, stroke finishing, canvas pointer events.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- pointer tools ---------------- */

/* ----- pen and node editing ----- */

// what an outline was begun from: the steps its points took (histN), a vector shape as it was. One let go before it is an
// outline (Esc after a point or two) leaves nothing: no steps that undo nothing, a rectangle still a rectangle
let penFrom = null;
function finishPen() {
  if (!penPath) return;
  const g = G(), pt = penPath, tol = 2 / view.z, from = penFrom;
  penFrom = null;
  penPath = null;
  pt.nodes = pt.nodes.filter((n, i) => !i || Math.hypot(n.x - pt.nodes[i - 1].x, n.y - pt.nodes[i - 1].y) > tol);
  if (pt.nodes.length >= 3) pt.closed = true; else g.paths = g.paths.filter(q => q !== pt);
  glyphChanged();
  if (pt.closed || !from) return;
  const { steps, vec, was } = from, n = steps.length;
  if (steps[n - 1] !== histN || histN - steps[0] + 1 !== n || hist.length < n) return;      // (something else was done in between)
  if (vec) { for (const k of Object.keys(vec)) delete vec[k]; Object.assign(vec, was); VEC_INK.delete(vec); }
  hist.length -= n; futGone = from.gone && { n: histN, steps: from.gone.steps }; redoBack();      // (what could be redone when it was begun)
  syncUndo(); draw();
}

function hitNode(p) {
  const tol = 8 / view.z, paths = G().paths;
  for (let i = paths.length - 1; i >= 0; i--)
    for (const node of paths[i].nodes) if (Math.hypot(p.x - node.x, p.y - node.y) < tol) return { path: paths[i], node };
  return null;
}
function hitHandle(p) {
  const n = sel?.node, tol = 7 / view.z;
  if (!n) return null;
  if ((n.ox !== n.x || n.oy !== n.y) && Math.hypot(p.x - n.ox, p.y - n.oy) < tol) return 'o';
  if ((n.ix !== n.x || n.iy !== n.y) && Math.hypot(p.x - n.ix, p.y - n.iy) < tol) return 'i';
  return null;
}
function hitPath(p) {
  const paths = G().paths;
  for (let i = paths.length - 1; i >= 0; i--)
    if (paths[i].closed && inPoly(flattenPath(paths[i].nodes), p.x, p.y)) return paths[i];
  return null;
}
function hitSegment(p) {
  let best = null, bestD = 6 / view.z;
  for (const path of G().paths) {
    const n = path.nodes.length;
    for (let i = 0; i < (path.closed ? n : n - 1); i++) for (let s = 1; s < 20; s++) {
      const [x, y] = bezPoint(path.nodes[i], path.nodes[(i + 1) % n], s / 20), d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = { path, i, t: s / 20 }; }
    }
  }
  return best;
}
// Add a node on a curve without changing its shape.
function splitSegment(path, i, t) {
  const a = path.nodes[i], b = path.nodes[(i + 1) % path.nodes.length];
  const L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const q0 = L([a.x, a.y], [a.ox, a.oy]), q1 = L([a.ox, a.oy], [b.ix, b.iy]), q2 = L([b.ix, b.iy], [b.x, b.y]);
  const r0 = L(q0, q1), r1 = L(q1, q2), s = L(r0, r1);
  [a.ox, a.oy] = q0;
  [b.ix, b.iy] = q2;
  const node = { x: s[0], y: s[1], ix: r0[0], iy: r0[1], ox: r1[0], oy: r1[1], c: false };
  path.nodes.splice(i + 1, 0, node);
  return node;
}
// Corner <-> smooth.
function toggleNode(path, n) {
  if (n.ox !== n.x || n.oy !== n.y || n.ix !== n.x || n.iy !== n.y) {
    n.ix = n.ox = n.x; n.iy = n.oy = n.y; n.c = true;
    return;
  }
  const i = path.nodes.indexOf(n), N = path.nodes.length, a = path.nodes[(i + N - 1) % N], b = path.nodes[(i + 1) % N];
  let dx = b.x - a.x, dy = b.y - a.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l; dy /= l;
  const la = Math.hypot(n.x - a.x, n.y - a.y) / 3, lb = Math.hypot(b.x - n.x, b.y - n.y) / 3;
  n.ix = n.x - dx * la; n.iy = n.y - dy * la;
  n.ox = n.x + dx * lb; n.oy = n.y + dy * lb;
  n.c = false;
}
function deleteSelection() {
  const g = G();
  if (!sel) return false;
  checkpoint();
  if (sel.node) sel.path.nodes = sel.path.nodes.filter(n => n !== sel.node);
  if (!sel.node || sel.path.nodes.length < 3) g.paths = g.paths.filter(pt => pt !== sel.path);
  sel = null;
  glyphChanged();
  return true;
}

/* ----- thickness tool: drag up or down on a stroke to fatten or thin it right there ----- */

function hitStroke(p) {
  const strokes = G().strokes;
  let best = null, bestD = Infinity;
  for (const st of strokes) {
    const reach = st.w * 0.6 + 8 / view.z;
    const q = st.pts;
    for (let i = 0; i + 1 < q.length; i += 2) {
      // distance to the piece of line after this point, so long straight strokes can be grabbed anywhere
      const d = i + 3 < q.length ? segDist(p.x, p.y, q[i], q[i + 1], q[i + 2], q[i + 3]) : Math.hypot(p.x - q[i], p.y - q[i + 1]);
      if (d < reach && d < bestD) { bestD = d; best = { st, i: i / 2 }; }
    }
  }
  return best;
}

// Give a stroke enough points, and a thickness value on each, to be reshaped.
function makeEditable(st) {
  if (st.pts.length >= 4 && (!st.s || st.pts.length < 12)) {
    const out = [];
    for (let i = 0; i + 3 < st.pts.length; i += 2) {
      const ax = st.pts[i], ay = st.pts[i + 1], bx = st.pts[i + 2], by = st.pts[i + 3];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.2));
      for (let k = 0; k < n; k++) out.push(f3(ax + (bx - ax) * k / n), f3(ay + (by - ay) * k / n));
    }
    out.push(st.pts[st.pts.length - 2], st.pts[st.pts.length - 1]);
    st.pr = null;
    st.pts = out;
  }
  if (st.pts.length >= 6) st.s = 1;
  if (!st.pr || st.pr.length !== st.pts.length / 2) st.pr = Array.from({ length: st.pts.length / 2 }, () => 1);
}

function drawStrokeLines(g) {
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(13,153,255,0.9)';
  for (const st of g.strokes) {
    ctx.beginPath();
    for (let i = 0; i + 1 < st.pts.length; i += 2) {
      const x = view.x + st.pts[i] * view.z, y = view.y + st.pts[i + 1] * view.z;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
}

/* ----- magnetic tracing ----- */

// With a tracing image loaded, a stroke drawn roughly over a shape slides sideways onto the middle of it.
// The image is fitted to the frame height with its top-left corner on the frame's corner (see draw()).
// A stroke that was not drawn over the image's ink is left exactly as drawn. One that hops from one shape to the
// next comes back as several strokes: the extra ones are returned.
function magnetize(st) {
  if (!inFont()) return null;        // the tracing image is fitted to a glyph frame, not to a letter of a piece
  if (!ui.traceField || !ui.magnet || st.pts.length < 4) return null;
  const field = ui.traceField, map = { k: field.H / rows(), ox: 0, oy: -font.metrics.ascent };
  if (ui.magnetWidth) {
    // the picture also knows how thick the blade is and where its needle ends
    const parts = BR.fitToInk(st.pts, field, map, BR.inkTaken(G().strokes.filter(s => s !== st), field, map));
    if (!parts.length) return null;
    const take = (s, p) => { s.pts = p.pts.map(f3); s.w = f3(p.w); s.pr = p.pr.map(f3); s.fit = 1; s.traced = 1; delete s.thread; return s; };
    take(st, parts[0]);
    return parts.slice(1).map((p, i) => take({ ...st, seed: (st.seed || 1) + i + 1 }, p));
  }
  let onInk = 0;
  for (let i = 0; i < st.pts.length; i += 2) if (BR.inkDepth(field, (st.pts[i] - map.ox) * map.k, (st.pts[i + 1] - map.oy) * map.k) > 0) onInk++;
  const pts = BR.snapToInk(st.pts, field, map, 0.7);
  if (onInk * 4 < st.pts.length / 2 && pts.every((v, i) => Math.abs(v - st.pts[i]) < 1e-6)) return null;
  st.traced = 1;
  st.pts = pts.map(f3);
  return null;
}

/* ----- brushes ----- */


/* ----- the Snap brain (snapBrainOut): a small model inside the brush ----- */
// It draws with what it was trained on - the reference letters, by reward and punishment (_test/snap-brain-*.js) -
// and nothing else: what you draw, undo or gesture here is never used to train it, and nothing about it is stored.
// Its training log ships with it (snap-brain-data.js) and is shown in the Brush AI panel.
const BRAIN_ON = 'typegen.snapBrain.on';
try { localStorage.removeItem('typegen.snapBrain.user'); localStorage.removeItem('typegen.snapBrain.log'); } catch (e) { /* (left by an earlier build that learned from the hand: cleared) */ }
const snapBrain = (() => {
  const T = window.SNAP_BRAIN_TRAINED || {};
  let on = true; try { on = localStorage.getItem(BRAIN_ON) !== '0'; } catch (e) { /* default on */ }
  return { id: 'trained:' + ((T.meta && T.meta.file) || 'none'), W: T.W || {}, mem: T.mem || null, memH: T.memH || 0.3, on };
})();
const brainUse = () => snapBrain.on ? snapBrain : null;
// A frozen engine's Snap brain: made the same way from the brain in its own data snapshot (not window's), switched by
// the same Brush AI toggle (Locks.draw only asks when the live call has a brain, so snapBrain.on is true then).
const frozenBrains = new WeakMap();
function brainFrom(data) {
  if (!data) return null;
  let b = frozenBrains.get(data);
  if (!b) { const T = data.SNAP_BRAIN_TRAINED || {}; b = { id: 'trained:' + ((T.meta && T.meta.file) || 'none'), W: T.W || {}, mem: T.mem || null, memH: T.memH || 0.3, on: true }; frozenBrains.set(data, b); }
  return b;
}
// Every glyph and preview goes through here: each stroke is drawn by the engine its lock key resolves to (Locks.draw).
// (pvTap: while a picture job is being handed to the worker, or its result put back, app-pvwork.js answers in its place)
let pvTap = null;
function engineDraw(input) { return pvTap ? pvTap(input) : Locks.draw(input, { brain: brainFrom }); }
function brainRender() {
  const T = window.SNAP_BRAIN_TRAINED, meta = T && T.meta;
  $('#brainOn').checked = snapBrain.on;
  $('#brainSum').textContent = meta ? `Trained only on the reference letters, by reward and punishment: ${meta.steps} rewarded or punished steps, ${meta.memories || 0} remembered strokes. Match ${meta.from}% → ${meta.to}%, overlap ${meta.iouFrom}% → ${meta.iouTo}%. What you draw here is never used to train it.` : 'No training loaded: the plain rules draw.';
  const list = $('#brainList'); list.textContent = '';
  for (const e of ((meta && meta.log) || []).slice().reverse()) { const row = document.createElement('div'); row.className = 'brain-row ' + e.kind; const tx = document.createElement('span'); tx.textContent = e.text; row.append(tx); list.append(row); }
}

/* ----- Snap finish gesture: how a stroke was let go picks its ends (snapFinish) ----- */
// Cyber sigil, Snap: how a stroke was finished picks its ends, where the rules alone cannot know.
//   a quick flick at the end (the last moments are the fastest of the stroke, 1.3x its body)  -> 'flick': a needle lash
//   holding still a clear moment (0.3 s) before lifting -> 'stop': the end is blunt and round. (A pause at the start
//   is NOT read: new hands always pause when they put the pen down - startDwell is off)
//   anything else -> null: the rules decide. raw: [{ x, y, t }] in glyph units and ms; tUp: when the pen came up.
// Tuned with _test/stress/snap-finish-stress.js (simulated hands: mouse 60/125 Hz, pen 120/240 Hz with tremor, zoom 12-90):
//   px: how far (screen px) a pen may tremble and still be still; dwell / startDwell: ms held still for a blunt end /
//   start; flick: end speed against the stroke's body (everything but its last cut share, at least 3 windows); top: the
//   end against the fastest the stroke went; window: ms of motion read as 'the end'; minMove: ms of stroke a flick needs
const SNAP_FIN = { still: 0.15, px: 4, dwell: 300, startDwell: Infinity, flick: 1.3, accel: 1.0, window: 35, minMove: 110, cut: 0.35, top: 0.9 };
function snapFinish(raw, tUp, w, eps) {
  const n = raw.length; if (n < 3) return null;
  const F = SNAP_FIN; eps = eps || Math.max(F.still, 0.25 * (w || 1));      // (eps: how far a still pen may wander, in glyph units - the app passes a few screen pixels)
  // how long the pen stayed put at each end (a still mouse sends nothing: the hold shows as the wait for the next sample)
  let i = n - 1; while (i > 0 && Math.hypot(raw[i - 1].x - raw[n - 1].x, raw[i - 1].y - raw[n - 1].y) < eps) i--;
  const endDwell = tUp - raw[i].t;
  let j = 0; while (j < n - 1 && Math.hypot(raw[j + 1].x - raw[0].x, raw[j + 1].y - raw[0].y) < eps) j++;
  const startDwell = raw[Math.min(j + 1, n - 1)].t - raw[0].t;
  // speed over a window of time ending at sample `at`
  const pace = (at, win) => { let len = 0, k = at; while (k > 0 && raw[at].t - raw[k - 1].t <= win) { len += Math.hypot(raw[k].x - raw[k - 1].x, raw[k].y - raw[k - 1].y); k--; } const span = raw[at].t - raw[k].t; return span > 0 ? { v: len / span, k } : { v: 0, k }; };
  // a flick: the last moments of moving are at least as fast as the stroke's own cruising peak, and still speeding up.
  // (a stroke simply lifted while moving ends slower than its peak; one that eases out ends slow)
  // (the body of the stroke is everything before its last stretch - at least three windows, or 30% of the moving time -
  //  so a long, gradual speed-up at the end is compared with the stroke as it was, not with itself)
  const endP = pace(i, F.window), moving = raw[i].t - raw[j].t, tc = raw[i].t - Math.max(3 * F.window, F.cut * moving);
  let peak = 0, kc = 0; for (let k = 1; k <= i && raw[k].t <= tc; k++) { const p = pace(k, F.window); if (p.k < k) peak = Math.max(peak, p.v); kc = k; }
  const before = kc > 0 ? pace(kc, F.window).v : 0;
  let top = 0; for (let k = 1; k < endP.k; k++) { const p = pace(k, F.window); if (p.k < k) top = Math.max(top, p.v); }      // (a flick's end is the fastest the stroke ever went)
  const flick = moving >= F.minMove && peak > 0 && endP.v >= F.flick * peak && endP.v >= F.accel * before && endP.v >= F.top * top;      // (a flick needs some stroke before it to be faster than)
  const end = endDwell >= F.dwell ? 'stop' : flick ? 'flick' : null;
  const start = startDwell >= F.startDwell ? 'stop' : null;
  return start || end ? [start, end] : null;
}

/* ----- finishing a stroke: smooth, thin out, split at corners ----- */
// Distances a hand's line is taken in by are screen distances at 100 % (30 px a unit). Zoomed in they shrink with the view
// (and, where the brush is what counts, not below a share of its size), so the same movement gives the same line at any
// zoom; a fixed 0.18 of a unit was 90 px at 1600 % and cut a line into a few straight pieces. At 100 % and below: as ever.
// A broad brush (wider than 1.2, the size these were set for) may take its line in more coarsely, by the same share of itself.
const handGap = (units, share = 0, w = 0) => Math.min(Math.max(units, units * w / 1.2), Math.max(units * 30 / view.z, share * w));
// points kept to a thousandth of a unit, finer as the view is zoomed in (a thousandth is 8 px at 25600 %) or the stroke thin
const handRound = (w = ui.brushW) => { const q = Math.max(1000 * Math.pow(10, Math.ceil(Math.log10(Math.max(1, view.z / 30)))), Math.pow(10, Math.max(3, Math.ceil(-Math.log10(Math.max(+w || 1, SIZE_LEAST))) + 2))); return q === 1000 ? f3 : v => Math.round(v * q) / q; };
// The steadied line trails behind the pointer (Steady). When it is let go, the line runs on to where the pointer was,
// so a stroke ends where you let go and a quick flick is not cut short.
function strokeCatchUp(d) {
  const tip = d.tip, last = d.raw[d.raw.length - 1];
  if (!tip || !last) return;
  const gap = Math.hypot(tip.x - last.x, tip.y - last.y);
  if (gap < handGap(0.05)) return;
  const steps = Math.min(8, Math.ceil(gap / handGap(0.25))), dt = Math.max((tip.t - last.t) / steps, 8);
  for (let i = 1; i <= steps; i++) {
    const f = i / steps, x = last.x + (tip.x - last.x) * f, y = last.y + (tip.y - last.y) * f;
    d.raw.push({ x, y, t: last.t + dt * i, p: tip.p, pen: tip.pen });
    d.st.pts.push(x, y);
  }
}
// Turn the raw pointer trail into a clean stroke: smooth it, thin it out, and for the ink
// brush derive thickness from pen pressure (or drawing speed with a mouse) with tapered ends.
// into: the strokes the pieces it is cut into are added to; live: the stroke is still in the hand (handPieces)
function finishStroke(st, raw, tUp, into = G().strokes, live = false) {
  if (tzIs(st) && tzFinish(st, raw)) return;      // a Tatreez stroke keeps its raw points and says what it is (app-tatreez.js)
  const n = raw.length, f3 = handRound(st.w);
  { const o = st.sty && BR.parseSigilSty(st.sty); if (o && o.style === 'snap') { const f = snapFinish(raw, tUp == null ? (raw.length ? raw[raw.length - 1].t : 0) : tUp, st.w, SNAP_FIN.px / view.z); if (f) st.fin = f; else delete st.fin; } }
  if (n < 4) { st.pts = raw.flatMap(q => [f3(q.x), f3(q.y)]); delete st.s; delete st.nib; delete st.a; return; }
  let pts = raw.map(q => [q.x, q.y]);
  let pr = null;
  if (ui.nib === 'ink' || st.brush) {
    pr = raw.map((q, i) => {
      if (q.pen && q.p > 0) return 0.3 + q.p * 1.1;
      if (!i) return 1;
      const d = Math.hypot(q.x - raw[i - 1].x, q.y - raw[i - 1].y), dt = Math.max(q.t - raw[i - 1].t, 1);
      return clamp(1.3 - d * view.z / dt * 0.45, 0.4, 1.3);     // faster on screen = thinner
    });
    for (let pass = 0; pass < 4; pass++) pr = pr.map((v, i) => (pr[Math.max(i - 1, 0)] + 2 * v + pr[Math.min(i + 1, n - 1)]) / 4);
  }
  // node brushes take thickness from real pen pressure or the Thickness tool, never from mouse speed
  if (st.brush && !raw.some(q => q.pen && q.p > 0)) pr = null;
  for (let pass = 0; pass < 2; pass++)
    pts = pts.map((q, i) => (i && i < n - 1) ? [(pts[i - 1][0] + 2 * q[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * q[1] + pts[i + 1][1]) / 4] : q);
  const keep = [0];
  for (let i = 1; i < n - 1; i++) {
    const k = pts[keep[keep.length - 1]];
    if (Math.hypot(pts[i][0] - k[0], pts[i][1] - k[1]) >= handGap(0.18, 0.08, st.w)) keep.push(i);
  }
  keep.push(n - 1);
  st.pts = keep.flatMap(i => [f3(pts[i][0]), f3(pts[i][1])]);
  st.s = 1;
  const more = (live || st.kind === 'web' || st.kind === 'carve' || CIRCUIT_EXTRA.includes(st.kind) || ironOf(st.brush) || wingOf(st.brush)) ? null : magnetize(st);
  if (more && more.length) into.push(...more);
  if (pr && !st.fit) {                // thickness read from the picture wins over pen pressure
    const len = [0];
    for (let k = 1; k < keep.length; k++) len.push(len[k - 1] + Math.hypot(pts[keep[k]][0] - pts[keep[k - 1]][0], pts[keep[k]][1] - pts[keep[k - 1]][1]));
    const total = len[len.length - 1], taper = Math.max(Math.min(1.4, total / 3), 0.01);
    // node brushes get the raw pressure; tapering is a node of its own there
    st.pr = keep.map((i, k) => Math.round(pr[i] * (st.brush ? 1 : Math.min(1, 0.18 + 0.82 * Math.min(len[k], total - len[k]) / taper)) * 100) / 100);
  }
  const snapSty = st.sty && BR.parseSigilSty(st.sty);      // (Snap keeps its corners: it throws a needle off each one, see snapInk)
  if (st.brush && !st.fit && st.kind !== 'web' && st.kind !== 'carve' && !circuitOf(st.brush) && !ironOf(st.brush) && !wingOf(st.brush) && !(snapSty && snapSty.style === 'snap')) splitAtCorners(st, into);
}
// The stroke in the hand as it will be when it is let go: cleaned up and cut at its corners, worked out anew at every move.
// For brushes whose look hangs on where a stroke begins and how long it is (Metaball ink: the Liquid brush): drawn raw,
// lumps and drops jumped to other places as the pen lifted. null: drawn as it is.
function handPieces(d, g) {
  if (!d || d.k !== 'brush' || !d.st || !d.raw || !d.st.brush || !g.strokes.includes(d.st)) return null;
  const b = font.brushes.find(x => x.id === d.st.brush);
  if (!window.TGEngineFast || !TGEngineFast.isMeta(b) || flowOf(b.id) || ironOf(b.id) || wingOf(b.id) || circuitOf(b.id) || ribOf(b.id)) return null;
  const st = { ...d.st, pts: d.st.pts.slice() }, into = [st];
  finishStroke(st, d.raw, undefined, into, true);
  into.forEach((q, k) => { q.dk = Math.floor(d.st.dk / 1000) * 1000 + (d.st.dk % 1000 + k) % 1000; });      // (the places they will have: dealPlaces)
  return into;
}

// A node-brush stroke that doubles back on itself (a V or a zigzag drawn without lifting the pen) is really several
// blades meeting at a point. Cut it there, so each arm is a stroke of its own and the corner becomes a joint.
function splitAtCorners(st, into = G().strokes) {
  const n = st.pts.length / 2, ARM = handGap(0.45, 0.375, st.w);
  if (n < 5) return;
  const X = i => st.pts[i * 2], Y = i => st.pts[i * 2 + 1];
  const reach = (i, step) => { let j = i; while (j + step >= 0 && j + step < n && Math.hypot(X(j) - X(i), Y(j) - Y(i)) < ARM) j += step; return Math.hypot(X(j) - X(i), Y(j) - Y(i)) >= ARM * 0.8 ? j : -1; };
  const turn = new Float32Array(n).fill(1);            // cosine of the turn at each point (1 = straight on, -1 = straight back)
  for (let i = 1; i < n - 1; i++) {
    const a = reach(i, -1), b = reach(i, 1);
    if (a < 0 || b < 0) continue;
    const ux = X(i) - X(a), uy = Y(i) - Y(a), vx = X(b) - X(i), vy = Y(b) - Y(i);
    turn[i] = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) || 1) * (Math.hypot(vx, vy) || 1));
  }
  const cuts = [];
  while (cuts.length < 4) {
    let best = -1, bc = -0.2;                           // sharper than about 100 degrees
    for (let i = 1; i < n - 1; i++) if (turn[i] < bc && cuts.every(c => Math.hypot(X(c) - X(i), Y(c) - Y(i)) > ARM * 1.5)) { bc = turn[i]; best = i; }
    if (best < 0) break;
    cuts.push(best);
  }
  if (!cuts.length) return;
  cuts.sort((a, b) => a - b);
  const pts = st.pts, pr = st.pr && st.pr.length === n ? st.pr : null, bounds = [0, ...cuts, n - 1];
  for (let k = 0; k < bounds.length - 1; k++) {
    const a = bounds[k], b = bounds[k + 1], piece = k ? { ...st, seed: (st.seed || 1) + k } : st;
    piece.pts = pts.slice(a * 2, b * 2 + 2);
    if (pr) piece.pr = pr.slice(a, b + 1);
    if (k) into.push(piece);
  }
}

/* ----- pointer helpers: glyph position, frame edges and guides, paint / erase / fill, shift ----- */
function gpos(e) {
  const r = cv.getBoundingClientRect();
  let x = (e.clientX - r.left - view.x) / view.z, y = (e.clientY - r.top - view.y) / view.z;
  const px = x, py = y;                 // position in the piece; x, y become the position inside the letter drawn on
  if (lettering() && active) [x, y] = LT.toLocal(active, x, y);
  return { x, y, c: Math.floor(x), r: Math.floor(y), sx: e.clientX - r.left, sy: e.clientY - r.top, px, py };
}
const inFrame = (c, r) => c >= 0 && c < G().adv && r >= -font.metrics.ascent && r < font.metrics.descent;
const nearEdge = p => {
  const m = font.metrics, ex = view.x + G().adv * view.z;
  return Math.abs(p.sx - ex) < 6 && p.sy > view.y - m.ascent * view.z && p.sy < view.y + m.descent * view.z;
};

// Which metric the pointer can drag: frame top/bottom edges, or a guide's label outside the frame.
function nearGuide(p) {
  const m = font.metrics, z = view.z, fx = view.x, fw = G().adv * z;
  const top = view.y - m.ascent * z, bot = view.y + m.descent * z;
  if (p.sx >= fx && p.sx <= fx + fw) {
    if (p.sy < top + 3 && p.sy > top - 8) return 'ascent';
    if (p.sy > bot - 3 && p.sy < bot + 8) return 'descent';
    return null;
  }
  if (p.sx < fx - 95 || p.sx > fx + fw + 30) return null;
  if (Math.abs(p.sy - (view.y - m.cap * z)) < 6) return 'cap';
  if (Math.abs(p.sy - (view.y - m.xh * z)) < 6) return 'xh';
  return null;
}

function paintLine(c0, r0, c1, r1, add) {
  const g = G();
  const dx = Math.abs(c1 - c0), dy = Math.abs(r1 - r0), sx = c0 < c1 ? 1 : -1, sy = r0 < r1 ? 1 : -1;
  let err = dx - dy, c = c0, r = r0;
  for (;;) {
    if (inFrame(c, r)) { if (add) g.cells.add(c + ',' + r); else g.cells.delete(c + ',' + r); }
    if (c === c1 && r === r1) break;
    const e2 = err * 2;
    if (e2 > -dy) { err -= dy; c += sx; }
    if (e2 < dx) { err += dx; r += sy; }
  }
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function eraseAt(p) {
  const g = G();
  g.cells.delete(p.c + ',' + p.r);
  g.strokes = g.strokes.filter(st => {
    const q = st.pts;
    if (q.length === 2) return Math.hypot(p.x - q[0], p.y - q[1]) > st.w / 2 + 0.3;
    for (let i = 0; i + 3 < q.length; i += 2)
      if (segDist(p.x, p.y, q[i], q[i + 1], q[i + 2], q[i + 3]) < st.w / 2 + 0.3) return false;
    return true;
  });
}

function floodFill(c, r) {
  const g = G();
  if (!inFrame(c, r)) return;
  const target = g.cells.has(c + ',' + r);
  const stack = [[c, r]], seen = new Set();
  while (stack.length) {
    const [x, y] = stack.pop(), k = x + ',' + y;
    if (seen.has(k) || !inFrame(x, y) || g.cells.has(k) !== target) continue;
    seen.add(k);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  for (const k of seen) { if (target) g.cells.delete(k); else g.cells.add(k); }
}

// Ramer–Douglas–Peucker on a flat [x,y,...] list
function simplify(pts, eps) {
  const n = pts.length / 2;
  if (n < 3) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i * 2], pts[i * 2 + 1], pts[a * 2], pts[a * 2 + 1], pts[b * 2], pts[b * 2 + 1]);
      if (d > worst) { worst = d; idx = i; }
    }
    if (worst > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(f3(pts[i * 2]), f3(pts[i * 2 + 1]));
  return out;
}

function shiftGlyph(g, dc, dr, base) {
  const src = base || { cells: [...g.cells], strokes: g.strokes, paths: g.paths };
  g.cells = new Set(src.cells.map(k => { const [c, r] = k.split(',').map(Number); return (c + dc) + ',' + (r + dr); }));
  g.strokes = src.strokes.map(st => ({ ...st, pts: st.pts.map((v, i) => v + (i % 2 ? dr : dc)) }));
  g.paths = src.paths.map(pt => mapPath(pt, x => x + dc, y => y + dr));
}

const snapHalf = p => ({ x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2 });

/* ----- one press at a time ----- */
// A palm or a second finger that touches down while the pen (or a finger) draws: the stroke in hand was cut off there and
// went on from the palm. Until a press on the canvas is over, no other pointer is heard. A pen takes over from a palm that
// lay down first, and the palm's stroke goes.
let pressOwn = null;                    // { id, type } of the pointer that is down on the canvas
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) addEventListener(type, e => {
  if (pressOwn && e.pointerId === pressOwn.id) { if (type === 'pointerup' || type === 'pointercancel' || (type === 'pointermove' && !e.buttons)) pressOwn = null; return; }
  if (type === 'pointerdown' && e.target === cv && pressOwn && e.pointerType === 'pen' && pressOwn.type === 'touch') {
    if (drag && drag.k === 'brush') {
      if (drag.snapLive) clearInterval(drag.snapLive);
      const g = G(), i = g.strokes.indexOf(drag.st);
      if (i >= 0) g.strokes.splice(i, 1);
      drag = null; stepBack(); flushDeferred(); glyphChanged();
    } else if (drag) endDrag(e);
    pressOwn = null;
  }
  if (pressOwn && (type !== 'pointerdown' || e.target === cv)) { e.stopImmediatePropagation(); if (e.target === cv) e.preventDefault(); return; }
  if (type === 'pointerdown' && e.target === cv) pressOwn = { id: e.pointerId, type: e.pointerType };
}, true);
addEventListener('blur', () => { pressOwn = null; });
// The button was let go where nobody told (another window came to the front, a menu opened over the canvas): a drag went on
// with no button down, and a stroke drew by itself after the pointer. The first move without a button is its release.
addEventListener('pointermove', e => {
  if (e.isTrusted && !e.buttons && drag && drag.k) { e.stopImmediatePropagation(); cv.dispatchEvent(new PointerEvent('pointerup', e)); }
}, true);
// A second button in the middle of a drag (a pen's side button, a right-click while the left is down) opens no menu over it.
let pressTwo = false;
for (const type of ['pointerdown', 'pointermove']) addEventListener(type, e => { if (type === 'pointerdown') pressTwo = false; if (drag && (e.buttons & 3) === 3) pressTwo = true; }, true);
addEventListener('contextmenu', e => {
  if (!pressTwo && !(drag && e.target === cv)) return;
  pressTwo = false; e.preventDefault(); e.stopImmediatePropagation();
}, true);

/* ----- canvas pointer down: what a press starts, per tool ----- */
cv.addEventListener('pointerdown', e => {
  if (in3d()) return;                  // (the 3D mode: the canvas under its view draws nothing and takes no tool)
  if (designing()) view.user = true;   // (worked on: the view stays where it is when a window opens or the browser changes size)
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* (a synthetic pointer, in the UI tests) */ }
  if (zoomKey && e.button === 0) return zoomDragStart(e);          // Z held: a zoom, not a stroke
  if (lettering() && !letteringDown(e)) return;
  const p = gpos(e);
  let g = G();
  if (designing() && e.button === 0 && !spaceDown && lmGrainCanvasDown(p, e)) return;
  if (e.button === 1 || spaceDown || tool === 'hand') {
    drag = { k: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    cv.style.cursor = 'grabbing';
    return;
  }
  if (e.altKey && (e.button === 0 || e.button === 2) && (tool === 'brush' || tool === 'line') && !(e.button === 0 && tool === 'brush' && wingBrush()) && !(e.button === 0 && (tzBrush(brushId()) || wildCarves()))) {   // with a wing blade brush, Alt + draw is a Cut instead; with Tatreez, an erase (app-tatreez.js); on the Wildstyle look, a carve (app-wild.js)
    drag = { k: 'size', sx: e.clientX, w0: ui.brushW, at: p };     // Alt + drag left / right: brush size, no ink
    hover = p; draw();
    return;
  }
  if (e.button !== 0) return;
  if (designing() && guideDown(p, e)) return;                                       // a ruler: a new guide; the Move tool on a guide: move it
  if (designing() && lmLineDown(p, e)) return;                                      // Mirror's line being drawn (app-layermods.js)
  if (designing() && textCaretDown(p, e)) return;                                   // the text being typed in: the caret, a selection (app-text.js)
  if (designing() && (tool === 'board' || tool === 'move') && boardDown(p, e)) return;        // an artboard: draw, select, move, resize
  if (designing() && tool === 'board') return;
  if (designing() && tool === 'frame3d') return f3dNewDown(p, e);                   // a 3D frame: drag its box (app-frame3d.js)
  if (designing() && shpDotDown(p, e)) return;                                      // the selected shape's dot (app-shapes.js)
  if (designing() && tool === 'sbuild') return sbDown(p, e);                       // the Shape builder (app-shapebuild.js)
  if (designing() && VEC_TOOLS[tool]) return vecNewDown(p);                          // a vector shape: drag its box (app-vector.js)
  if (gradDown(p, e)) return;                                                       // the Gradient tool
  if (designing() && tool === 'shapes') { const s = selMedia(); if (!(s && s.kind === 'shape' && cornerAt(p, s) >= 0 && mediaDown(p, e))) shpNewDown(p, e); return; }      // a shape layer: drag its box; the selected one's frame handles resize it
  if (designing() && tool === 'move' && mediaDown(p, e)) return;                       // a picture: select, move, resize
  if (designing() && tool === 'text') {                                             // place or edit text; a handle of the selected text box resizes it
    const s = selMedia();
    if (s && s.kind === 'text' && cornerAt(p, s) >= 0 && mediaDown(p, e)) return;
    return textDown(p);
  }
  if (designing() && !['move', 'eraser', 'node', 'width'].includes(tool)) {      // with a picture selected: the drawing layer above it; on an artboard: one of its layers (Thickness draws nothing: no new layer for it)
    inkForDrawing(p);
    if (typeof inkForBoard === 'function' && !vecInk()) { const was = designInk(); inkForBoard(p); if (designInk() !== was) inkForDrawing(p); }
    g = G();
  }
  if (designing() && tool !== 'move' && !designCanDraw()) return;                  // a locked or hidden layer takes no ink
  let snapT = null;      // what the stroke can snap to, as it was before it (its end uses the same: endDrag)
  if (designing() && (tool === 'brush' || tool === 'pen')) { snapT = snapOn(e) ? snapTargets(null) : null; const q = designSnapPt(p, e, undefined, snapT); p.x = q.x; p.y = q.y; }      // the stroke starts on a guide, edge or grid line near it (app-guides.js)
  const drawsFree = tool === 'shape' || tool === 'sweep' || tool === 'paint';      // these draw wherever pressed (construction lines often start on a guide)
  const framed = inFont();          // (only the font's glyph has a frame and guides to drag)
  if (framed && !drawsFree && nearEdge(p)) { checkpoint(); drag = { k: 'adv' }; return; }
  const guideKey = framed && !drawsFree && nearGuide(p);
  if (guideKey) { checkpoint(); drag = { k: 'metric', key: guideKey }; return; }
  // (the space is only a width: the preview and the exported font leave out what is drawn on it)
  if (framed && curCp === 32 && ['brush', 'line', 'pen', 'pencil', 'rect', 'fill', 'shape', 'sweep', 'paint'].includes(tool)) return toast('The space is only a width: drag its right edge to change it');
  switch (tool) {
    case 'pencil': {
      if (!inFrame(p.c, p.r)) return;
      checkpoint();
      drag = { k: 'paint', add: !g.cells.has(p.c + ',' + p.r), c: p.c, r: p.r };
      paintLine(p.c, p.r, p.c, p.r, drag.add);
      break;
    }
    case 'eraser': {
      checkpoint();
      drag = { k: 'erase' };
      const hit = hitPath(p);
      if (hit) g.paths = g.paths.filter(pt => pt !== hit); else eraseAt(p);
      break;
    }
    case 'brush': {
      checkpoint();
      const st = { w: ui.brushW, pts: [p.x, p.y] };
      if (ui.nib === 'flat') { st.s = 1; st.nib = 'flat'; st.a = ui.nibAngle; }
      const bid = brushId();
      if (bid) { st.brush = bid; st.s = 1; st.seed = 1 + Math.floor(Math.random() * 999); }
      if (bid && wingOf(bid)) { st.seed = wingSeed; wingSeed = 1 + Math.floor(Math.random() * 999); }      // the seed the preview was showing
      if (kindKey) kindKey.drew = true;
      if (bid && ironOf(bid)) { if (ui.iron) st.kind = ui.iron; }                                                     // the element picked in the Ironwork panel
      else if (bid && flowOf(bid) && ui.kind) { st.kind = ui.kind; if (ui.kind === 'thread') { st.w = threadW(); st.thread = 1; } }      // a key is held: this stroke is that kind
      else if (bid && circuitOf(bid) && ui.element) st.kind = ui.element;                                             // the element picked in the Circuit panel
      else if (bid && wingOf(bid) && ui.wing) st.kind = ui.wing;                                                      // the piece picked in the Wing blade panel
      if (bid && wingOf(bid)) { const sty = BR.wingStyleOf(BR.paramsOf(BR.wingNode(wingOf(bid))), st.kind || ''); if (sty) st.sty = sty; }   // the look in hand stays with the stroke
      if (bid && flowOf(bid) && preciseOn()) st.pc = 1;                                                           // Precise: this stroke stays where it is drawn
      else if (bid && flowOf(bid) && sigilSty() && (!st.kind || st.kind === 'body' || st.kind === 'spindle')) st.sty = sigilSty();   // the style in hand stays with the stroke
      if (bid && ribOf(bid)) st.sty = ribSty();   // (and, after a bar, how it meets other strokes when that is not left to the brush)
      // Ribcage: the style in hand (claws / spines / bands) stays with the stroke
      if (bid && wingOf(bid) && (ui.neg || e.altKey || st.kind === 'vents') && st.kind !== 'carve' && st.kind !== 'web') st.neg = 1;   // (vents are always cut out)         // Cut is on, or Alt is held: this piece is taken away instead of added
      if (e.altKey && wildCarves()) st.neg = 1;      // Wildstyle: Alt carves (not the Wing blade's Cut left on: nothing here shows it), a white blade cut into the shards drawn before it (the Wildstyle look, app-wild.js)
      st.id = freshStrokeId();      // (its own id: its 3D piece and placement, app-pieces.js)
      g.strokes.push(st);
      brushUsed(ui.nib);                                   // the catalogue puts the brushes used most at the top
      const pen = e.pointerType === 'pen';
      drag = { k: 'brush', st, snapT, sm: { x: p.x, y: p.y }, raw: [{ x: p.x, y: p.y, t: e.timeStamp, p: e.pressure, pen }] };
      { const o = st.sty && BR.parseSigilSty(st.sty); if (o && o.style === 'snap') { const d0 = drag; d0.snapLive = setInterval(() => snapLiveFin(d0, performance.now()), 40); } }
      break;
    }
    case 'pen': {
      const q = e.shiftKey ? snapHalf(p) : p, vec = !penPath && vecInkLayer();
      if (penPath && penPath.nodes.length && designing()) { inkHopAlong(penPath.nodes[penPath.nodes.length - 1], q); g = G(); }      // (a side that crosses a picture: the outline goes above it)
      checkpoint();
      if (!penPath) penFrom = { steps: [], vec, was: vec && { ...vec } };
      if (penFrom) { penFrom.steps.push(histN); if (penFrom.steps.length === 1) penFrom.gone = futGone; }
      if (penPath && penPath.nodes.length >= 3 && Math.hypot(p.x - penPath.nodes[0].x, p.y - penPath.nodes[0].y) < 9 / view.z) {
        penPath.closed = true;           // clicked the first point: close the shape
        penPath = null;
        break;
      }
      if (!penPath) { penPath = { closed: false, nodes: [] }; g.paths.push(penPath); }
      const node = mkNode(q.x, q.y);
      penPath.nodes.push(node);
      drag = { k: 'pen', node };
      break;
    }
    case 'width': {
      let h = hitStroke(p);
      if (!h || h.st.pts.length < 4) return;
      checkpoint();
      makeEditable(h.st);
      h = hitStroke(p) || h;
      const q = h.st.pts, len = [0];
      for (let i = 2; i + 1 < q.length; i += 2) len.push(len[len.length - 1] + Math.hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1]));
      drag = { k: 'width', st: h.st, i: Math.min(h.i, len.length - 1), sy: p.sy, base: h.st.pr.slice(), len };
      break;
    }
    case 'node': {
      const h = hitHandle(p);
      if (h) { checkpoint(); drag = { k: 'handle', node: sel.node, which: h }; break; }
      const hn = hitNode(p);
      if (hn) { checkpoint(); sel = hn; drag = { k: 'node', node: hn.node, x: p.x, y: p.y }; break; }
      const hp = hitPath(p);
      if (hp) { checkpoint(); sel = { path: hp, node: null }; drag = { k: 'pathmove', path: hp, x: p.x, y: p.y }; break; }
      sel = null;
      if (hitStroke(p)) toast('A brush stroke has no points: Thickness (W) reshapes it. Edit points works on pen outlines');      // (a press on one did nothing, without a word)
      break;
    }
    case 'line': { const a = designing() ? designSnapPt(p, e, snapHalf) : snapHalf(p); drag = { k: 'line', a, b: { ...a } }; break; }
    case 'shape': {     // the one Shape tool: a line's dot bends it; Shift-drag draws a construction line; a drag paints
      const cut = e.altKey || ui.shapeCut, h = sweepHandleAt(p);
      if (h) {
        checkpoint();
        const items = [], seen = new Set();
        for (const it of sweepCopies(f => { const q = f([p.x, p.y]), hh = sweepHandleAt({ x: q[0], y: q[1] }); return hh && { ...hh, f }; })) if (it && !seen.has(it.path)) { seen.add(it.path); items.push(it); }
        drag = { k: 'sweepBend', items, start: [p.x, p.y] };
      } else if (e.shiftKey) drag = { k: 'sweep', pts: [[p.x, p.y]], cut };
      else drag = { k: 'paint2', pts: [[p.x, p.y]], ws: [paintWidthOf(e)], neg: cut, gid: 'g' + Math.floor(Math.random() * 1e9).toString(36) };
      break;
    }
    case 'paint': drag = { k: 'paint2', pts: [[p.x, p.y]], ws: [paintWidthOf(e)], neg: e.altKey || ui.shapeCut, gid: 'g' + Math.floor(Math.random() * 1e9).toString(36) }; break;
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
    case 'rect': drag = { k: 'rect', c0: p.c, r0: p.r, c1: p.c, r1: p.r, erase: e.altKey }; break;
    case 'fill': if (!inFrame(p.c, p.r)) return; checkpoint(); floodFill(p.c, p.r); break;      // (outside the glyph's frame: nothing to fill, and no step)
    case 'move':
      if (designing() && designInk().locked) return;      // (a locked drawing stays where it is)
      checkpoint();
      drag = { k: 'move', c: p.c, r: p.r, at: [p.x, p.y], base: { cells: [...g.cells], strokes: g.strokes, paths: g.paths } };
      if (designing()) { draw(); return; }      // (nothing changed yet: the layer's traced strokes are kept, endDrag)
      break;
  }
  glyphChanged();
});

/* ----- canvas pointer move: dragging, per tool ----- */
cv.addEventListener('pointermove', e => {
  if (drag && drag.k === 'zoom') return zoomDragMove(e);
  if (drag && ['media', 'strokes', 'move'].includes(drag.k) && designing() && !(drag.corner >= 0) && !drag.turn && !drag.mesh && pressStill(e)) return;      // (a click that shakes: app-design.js)
  if (drag && drag.k === 'media') return mediaDragMove(gpos(e), e);
  if (drag && drag.k === 'board') return boardDragMove(gpos(e), e);
  if (drag && drag.k === 'f3dnew') return f3dNewMove(gpos(e), e);
  if (drag && drag.k === 'shpdot') return shpDotMove(gpos(e), e);
  if (drag && drag.k === 'shpnew') return shpNewMove(gpos(e), e);
  if (drag && vecDragMove(gpos(e), e)) return;      // (app-vector.js)
  if (drag && drag.k === 'guide') return guideDragMove(gpos(e), e);
  if (drag && drag.k === 'strokes') return strokeDragMove(gpos(e), e);
  if (lettering() && drag && drag.lt) return letteringDrag(e);
  const p = gpos(e), g = G();
  if (drag && drag.k === 'size') {
    ui.brushW = sizeRound(Math.max(drag.w0 * 0.02, drag.w0 + (e.clientX - drag.sx) / view.z));      // (no limit either way: a pixel on screen is a pixel at any zoom)
    hover = drag.at; drawSoon(); nodeUI.preview();
    return;
  }
  hover = p;
  if (!drag && (tool === 'sweep' || tool === 'shape')) sweepHover(p);
  if (!drag) {
    cv.style.cursor = canvasCursor(p, e);      // (app-cursors.js)
    hoverSoon();
    return;
  }
  switch (drag.k) {
    case 'pan':
      fxViewMoved();
      view.user = true;
      view.x = drag.vx + e.clientX - drag.sx;
      view.y = drag.vy + e.clientY - drag.sy;
      drawSoon();
      return;
    case 'adv': {
      const a = clamp(e.altKey ? Math.round(p.x * 10) / 10 : Math.round(p.x), 1, 60);   // Alt: fine steps
      if (a !== g.adv) { g.adv = a; glyphChanged(); }
      return;
    }
    case 'metric': {
      const m = font.metrics, key = drag.key;
      let v = key === 'descent' ? Math.round(p.y) : Math.round(-p.y);
      if (key === 'ascent') v = clamp(v, Math.max(2, m.cap), 40);
      else if (key === 'cap') v = clamp(v, m.xh, m.ascent);
      else if (key === 'xh') v = clamp(v, 1, m.cap);
      else v = clamp(v, 0, 20);
      if (v !== m[key]) { m[key] = v; fontChanged(); }
      return;
    }
    case 'paint':
      if (p.c === drag.c && p.r === drag.r) return;
      paintLine(drag.c, drag.r, p.c, p.r, drag.add);
      drag.c = p.c; drag.r = p.r;
      break;
    case 'erase': eraseAt(p); break;
    case 'brush': {
      const sm = drag.sm, q = drag.st.pts, n = q.length;
      drag.tip = { x: p.x, y: p.y, t: e.timeStamp, p: e.pressure, pen: e.pointerType === 'pen' };      // (where the pointer really is)
      const follow = 1 - ui.steady;      // steadier = the line lags further behind the pointer and irons out shake
      sm.x += (p.x - sm.x) * follow;
      sm.y += (p.y - sm.y) * follow;
      if (Math.hypot(sm.x - q[n - 2], sm.y - q[n - 1]) < handGap(0.05)) return;
      q.push(sm.x, sm.y);
      drag.raw.push({ x: sm.x, y: sm.y, t: e.timeStamp, p: e.pressure, pen: e.pointerType === 'pen' });
      if (drag.snapLive) snapLiveFin(drag, e.timeStamp, true);
      inkHopAlong({ x: q[n - 2], y: q[n - 1] }, p, drag.st);              // (it comes to a picture over its layer: app-design.js)
      break;
    }
    case 'sweepBend': {        // the line bends through the pointer; its fills follow at once
      const a = drag.start, b = [p.x, p.y];
      for (const it of drag.items) {
        const fa = it.f(a), fb = it.f(b), sw = SweepFill.bendSweep(it.sw0, it.k2, 0.5, [fb[0] - fa[0], fb[1] - fa[1]]);
        it.path.nodes = pathOfSweep(sw).nodes;
      }
      glyphChanged();
      return;
    }
    case 'sweepPaint': sweepPaintAt(drag, p); drawSoon(); return;
    case 'paint2': {
      const q = drag.pts, last = q[q.length - 1];
      if (e.altKey) drag.neg = true;
      if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z >= 1.5) { q.push([p.x, p.y]); drag.ws.push(paintWidthOf(e)); paintPreview(drag); drawSoon(); }
      return;
    }
    case 'sweep': {
      const q = drag.pts, last = q[q.length - 1];
      if (e.altKey) drag.cut = true;
      if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z >= 1.5) {
        q.push([p.x, p.y]);
        const now = performance.now();
        if (!drag.at || now - drag.at > 40) { drag.at = now; try { drag.line = SweepFill.sweepFromStroke(q, { px: 1 / view.z, smooth: ui.shapeSmooth }); } catch (err) { drag.line = null; } }
        drawSoon();
      }
      return;
    }
    case 'shape': {
      const q = drag.pts, last = q[q.length - 1];
      if (e.altKey) drag.cut = true;
      if (Math.hypot(p.x - last[0], p.y - last[1]) * view.z >= 1.5) { q.push([p.x, p.y]); shapePreview(drag); drawSoon(); }
      return;
    }
    case 'pen': {                        // drag while placing a point: pull out curve handles
      const n = drag.node;
      if (Math.hypot(p.x - n.x, p.y - n.y) * view.z > 4) {
        n.ox = p.x; n.oy = p.y;
        n.ix = 2 * n.x - p.x; n.iy = 2 * n.y - p.y;
        n.c = false;
      }
      drawSoon();
      return;
    }
    case 'width': {
      const d = drag, f = Math.exp((d.sy - p.sy) / 90), reach = Math.max(0.6, d.st.w * 1.2);
      d.st.pr = d.base.map((v, j) => {
        const a = e.shiftKey ? 0 : (d.len[j] - d.len[d.i]) / reach;      // Shift: the whole stroke at once
        return clamp(Math.round(v * (1 + (f - 1) * Math.exp(-a * a / 2)) * 1000) / 1000, 0.05, 3);
      });
      break;
    }
    case 'node': {
      const n = drag.node, dx = p.x - drag.x, dy = p.y - drag.y;
      drag.x = p.x; drag.y = p.y;
      n.x += dx; n.ix += dx; n.ox += dx;
      n.y += dy; n.iy += dy; n.oy += dy;
      break;
    }
    case 'handle': {
      const n = drag.node, w = drag.which, o = w === 'o' ? 'i' : 'o';
      n[w + 'x'] = p.x; n[w + 'y'] = p.y;
      if (e.altKey) n.c = true;          // Alt breaks the pair so each side bends on its own
      if (!n.c) {
        const len = Math.hypot(n[o + 'x'] - n.x, n[o + 'y'] - n.y), dl = Math.hypot(p.x - n.x, p.y - n.y);
        if (len > 1e-6 && dl > 1e-6) { n[o + 'x'] = n.x - (p.x - n.x) / dl * len; n[o + 'y'] = n.y - (p.y - n.y) / dl * len; }
      }
      break;
    }
    case 'pathmove': {
      const dx = p.x - drag.x, dy = p.y - drag.y;
      drag.x = p.x; drag.y = p.y;
      growShiftPath(drag.path, dx, dy);      // (a baked Growth part's shading moves with it: app.js)
      break;
    }
    case 'line': {
      drag.b = designing() ? designSnapPt(p, e, snapHalf, drag.T || (drag.T = snapTargets(null))) : snapHalf(p);
      if (e.shiftKey) {              // constrain to 45° steps
        const dx = drag.b.x - drag.a.x, dy = drag.b.y - drag.a.y;
        if (Math.abs(dx) > 2 * Math.abs(dy)) drag.b.y = drag.a.y;
        else if (Math.abs(dy) > 2 * Math.abs(dx)) drag.b.x = drag.a.x;
        else drag.b.y = drag.a.y + Math.sign(dy) * Math.abs(dx);
      }
      drawSoon();
      return;
    }
    case 'rect': drag.c1 = p.c; drag.r1 = p.r; drawSoon(); return;
    case 'move':
      drag.off = [p.c - drag.c, p.r - drag.r];
      if (designing()) { drag.whole = g.cells.size > 0; drag.off = moveSnap(drag, [g], ...(drag.whole ? drag.off : [p.x - drag.at[0], p.y - drag.at[1]]), e); }      // (only grid cells go by whole ones: a drawing moved in jumps of 30 px)
      // a drawing layer in design mode slides as it is (paintLayer) and its strokes are shifted once, when the pen lifts
      // (endDrag): shifting them on every step traced every brush stroke again each time, seconds a step on a big layer
      if (designing()) { drawSoon(); return; }
      shiftGlyph(g, drag.off[0], drag.off[1], drag.base); break;
  }
  glyphChanged();
});
