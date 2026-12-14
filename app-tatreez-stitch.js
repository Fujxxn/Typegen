/* app-tatreez-stitch.js: the Stitched look of a Tatreez layer (l.tzLook.look === 'stitched'): every stitch as floss on cloth.
   tzLookOf / tzLookClean / tzLookSet and the menu and Properties rows are in app-tatreez.js; tzPaint hands over here.
   tzStitchPaint stamps the thread pictures (tzThreadPic) on the cloth tile (tzClothTile), both below. Check: node _test/regress/ui.js tatreez-stitched
   Look at the thread pictures: node _test/rigs/tatreez-stitch-sheet.js (passes/tatreez/stitched/) */

/* ---------------- the stitched paint ---------------- */
// Painted into c in the layer's units, like tzChartPaint; look = tzLookOf(l). The cloth fills the piece's bounds grown
// by look.margin cells (tzShownBounds, app-tatreez.js), a pattern of tzClothTile anchored at the grid origin (0, 0) so
// its holes sit on the cell corners; on it every stitch's shadow, then every stitch (ledger R4: right for every light
// angle), each a tzThreadPic stamped with drawImage at the cell's device size (pictures and tiles built at the step
// above it, tzPxStep). Only what lies in the canvas is painted (the cells, one row and column more round it for the
// 15 % a stitch reaches past its cell). Per cell, seeded by its i, j and the layer: one of TZ_VARIANTS pictures and a
// shift under 3 % of a cell (TZ_JIT), so a fill never repeats and a redraw is the same to the pixel. Below TZ_FLAT_PX
// device px a cell: flat squares in the threads' colours on the flat cloth colour (no moire). Then other brushes'
// strokes, plain, on top (tzRestPaint). Exports, thumbnails and picking paint the same, synchronously.
const TZ_FLAT_PX = 4, TZ_JIT = 0.025, TZ_SIZE_JIT = 0.05, TZ_TURN_JIT = 0.06;   // (TZ_TURN_JIT: radians)
// a piece's cells as typed arrays in rows (j, then i), kept on the piece (tzPiece keeps it until the strokes change)
function tzCellList(P) {
  if (P.tzList) return P.tzList;
  const a = [];
  for (const [key, v] of P.cells) { const ci = key.indexOf(','); a.push([+key.slice(0, ci), +key.slice(ci + 1), v.t | 0, v.s === '/' ? 1 : v.s === '\\' ? 2 : 0]); }
  a.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  const n = a.length, I = new Int32Array(n), J = new Int32Array(n), T = new Int32Array(n), K = new Uint8Array(n);
  for (let q = 0; q < n; q++) { I[q] = a[q][0]; J[q] = a[q][1]; T[q] = a[q][2]; K[q] = a[q][3]; }
  return (P.tzList = { n, I, J, T, K });
}
// what of the layer's plane lies in c's canvas: [x0, y0, x1, y1] in layer units
function tzSeen(c, t) {
  const W = c.canvas.width, H = c.canvas.height, inv = t.inverse();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of [[0, 0], [W, 0], [0, H], [W, H]]) {
    const q = inv.transformPoint({ x: px, y: py });
    if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y;
  }
  return [x0, y0, x1, y1];
}
const TZ_KINDS = ['x', '/', '\\'];
function tzStitchPaint(c, l, look) {
  const P = tzPiece(l), w = P.w, B = w && P.cells.size && tzShownBounds(l, P);
  if (B) {
    const t = c.getTransform(), k = Math.hypot(t.a, t.b) || 1, cs = w * k, V = tzSeen(c, t);
    const X0 = Math.max(B[0], Math.floor(V[0] / w) * w), Y0 = Math.max(B[1], Math.floor(V[1] / w) * w);
    const X1 = Math.min(B[2], Math.ceil(V[2] / w) * w), Y1 = Math.min(B[3], Math.ceil(V[3] / w) * w);
    if (X0 < X1 && Y0 < Y1) {
      const screen = typeof cv !== 'undefined' && c.canvas === cv && t.a > 0 && t.d > 0 && Math.abs(t.b) < 1e-9 && Math.abs(t.c) < 1e-9;
      if (screen && cs >= TZ_FLAT_PX) tzChunkPaint(c, l, look, P, B, [X0, Y0, X1, Y1], cs, t);
      else { c.save(); tzStitchRect(c, l, look, P, X0, Y0, X1, Y1, cs); c.restore(); }
    }
  }
  tzRestPaint(c, l);
}
// the cloth and the stitches over the part X0..X1 x Y0..Y1 (layer units, inside the shown bounds) of the piece P into c
// (its transform: the layer's units), cs device px a cell; stitches of the cells round it reach in as far as they swell
function tzStitchRect(c, l, look, P, X0, Y0, X1, Y1, cs) {
  const w = P.w, th = Array.isArray(l.tzThreads) && l.tzThreads.length ? l.tzThreads : TZ_THREADS0, colOf = q => (th[q] || th[0]).color;
  const L = tzCellList(P), i0 = Math.floor(X0 / w) - 1, i1 = Math.ceil(X1 / w), j0 = Math.floor(Y0 / w) - 1, j1 = Math.ceil(Y1 / w);
  // the rows in view (the list is in rows): a binary search for the first
  let q0 = 0, hi = L.n;
  while (q0 < hi) { const m = (q0 + hi) >> 1; if (L.J[m] < j0) q0 = m + 1; else hi = m; }
  c.beginPath(); c.rect(X0, Y0, X1 - X0, Y1 - Y0); c.clip();
  if (cs < TZ_FLAT_PX) {
    c.fillStyle = look.clothColor; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
    const full = new Map(), half = new Map(), path = (m, col) => { let p = m.get(col); if (!p) m.set(col, p = new Path2D()); return p; };
    for (let q = q0; q < L.n && L.J[q] <= j1; q++) {
      const i = L.I[q]; if (i < i0 || i > i1) continue;
      path(L.K[q] ? half : full, colOf(L.T[q])).rect(i * w, L.J[q] * w, w, w);
    }
    for (const [col, p] of full) { c.fillStyle = col; c.fill(p); }
    c.globalAlpha = 0.55;
    for (const [col, p] of half) { c.fillStyle = col; c.fill(p); }
    return;
  }
  const tile = tzClothTile(look.cloth, look.clothColor, cs), pat = c.createPattern(tile, 'repeat'), ts = w / tile.tzPx;
  pat.setTransform(new DOMMatrix([ts, 0, 0, ts, 0, 0]));
  c.fillStyle = pat; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
  // the pictures this paint needs, found once each: [layer][thread, kind, variant]
  const cl = look.cloth === 'aida' ? 'aida' : 'linen', opts = [{ strands: look.strands, sheen: look.sheen, light: look.light, layer: 'shadow', cloth: cl }, { strands: look.strands, sheen: look.sheen, light: look.light, layer: 'thread', cloth: cl }];
  const memo = [new Map(), new Map()], seed = tzHash(String(l.id || '')) | 0, mopts = [opts, opts.map(o => ({ ...o, lone: true })), opts.map(o => ({ ...o, part: true }))];
  const pic = (ly, tq, kd, v, md) => { const key = ((tq * 3 + kd) * TZ_VARIANTS + v) * 3 + md; let p = memo[ly].get(key); if (!p) memo[ly].set(key, p = tzThreadPic(colOf(tq), cs, TZ_KINDS[kd], mopts[md][ly], v)); return p; };
  // a cross with at most one cross beside it (up, down, left, right) stands alone: a slim X; with two (a line, a corner) a part
  // of a run: full, its legs a little slimmer and pointed (no round blob where nothing presses on it)
  const at = (i, j) => { const v = P.cells.get(i + ',' + j); return v && v.s !== '/' && v.s !== '\\' ? 1 : 0; };
  c.imageSmoothingEnabled = true;
  for (let ly = 0; ly < 2; ly++) for (let q = q0; q < L.n && L.J[q] <= j1; q++) {
    const i = L.I[q], j = L.J[q]; if (i < i0 || i > i1) continue;
    const v = (tzLat(i, j, seed) * TZ_VARIANTS) | 0, jx = (tzLat(i, j, seed + 1) - 0.5) * 2 * TZ_JIT * w, jy = (tzLat(i, j, seed + 2) - 0.5) * 2 * TZ_JIT * w;
    const nb = L.K[q] ? 4 : at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1), md = nb <= 1 ? 1 : nb === 2 ? 2 : 0;
    const p = pic(ly, L.T[q], L.K[q], v, md), s = w / p.tzPx, sk = 1 + (tzLat(i, j, seed + 3) - 0.6) * 2 * TZ_SIZE_JIT, rot = (tzLat(i, j, seed + 4) - 0.5) * 2 * TZ_TURN_JIT;
    // each stitch a little bigger or smaller and turned a little about its cell's middle (a hand's tension)
    c.save(); c.translate((i + 0.5) * w + jx, (j + 0.5) * w + jy); c.rotate(rot); c.scale(sk, sk);
    c.drawImage(p, -0.5 * w - p.tzOff * s, -0.5 * w - p.tzOff * s, p.width * s, p.height * s);
    c.restore();
  }
}

/* ----- on the editor canvas: chunks ----- */
// Stamping every cell each paint is ~2 drawImage a cell (6,000 cells in view at 12 px a cell: ~90 ms). On the editor
// canvas (upright, not turned) the piece is painted from chunks instead: blocks of whole cells (~512 px square) painted
// once by tzStitchRect and kept (TZ_CHUNKS, at most TZ_CHUNK.area pixels), each drawn on whole device pixels so neighbours
// meet without a seam. A chunk is painted at tzChunkPx(cs): the pictures' own step when that is at most 1.25x the cell
// on screen (stamped unscaled, the quickest), else the cell size rounded up to a ladder of 1.25x steps from 4 px (the
// pictures scaled into it), so it holds at most ~1.56x the screen's pixels and a zoom within a rung builds nothing. A chunk is named by the layer, the look, the threads, the rung, its rectangle and a
// hash of the cells in and round it, so a stroke changes only the chunks it touches and a pan builds only what comes in.
// When the chunks in view would not fit in TZ_CHUNK.area (a huge canvas), the piece is stamped directly instead.
// A paint builds chunks for TZ_PAINT_MS at most, and only once a chunk of that look, threads and picture step was built
// (TZ_READY: the cloth tile and pictures are there, so a chunk costs a few ms); the rest show as flat squares (as below
// 4 px a cell) and are built after it (tzLater).
// Exports, thumbnails and picking stamp directly (tzStitchRect): complete at once.
const TZ_CHUNK = { area: 16e6 }, TZ_CHUNKS = new Map(), TZ_PAINT_MS = 20, TZ_READY = new Set();
const tzChunkPx = cs => (tzPxStep(cs) <= 1.25 * cs ? tzPxStep(cs) : Math.round(4 * Math.pow(1.25, Math.max(0, Math.ceil(Math.log(cs / 4) / Math.log(1.25) - 1e-9))) * 1000) / 1000);
// What is left to build, one queue for all the stitched layers of a paint of the canvas: draw() (wrapped below) starts a
// fresh list (TZ_LATER.next), every chunk paint adds what it lacks (by key, so a chunk is listed once), and at the end of
// draw() that list replaces the queue: what no paint asked for again (the look back on Chart, the layer hidden, deleted or
// scrolled away) is dropped. Turns of ~30 ms build from the queue after the paint, each followed by a draw(); a key built
// in this run of turns (TZ_LATER.built, cleared when the queue runs dry) is never asked for again in it, so even a cache
// too small for the view cannot loop. turns / draws / flat: counts, for the regression scene.
const TZ_LATER = { jobs: new Map(), next: null, on: false, built: new Set(), turns: 0, draws: 0, flat: 0 };
function tzChunkPaint(c, l, look, P, B, V, cs, t) {
  // (step: the pictures' and the cloth tile's px inside a chunk, which is painted at kc: the warm test and the tile built
  // ahead go by it, so a new rung of the ladder never builds a cold tile inside a paint)
  const w = P.w, kc = tzChunkPx(cs), step = tzPxStep(kc), n = Math.max(2, Math.floor(512 / kc)), cw0 = n * w, t0 = performance.now();
  const th = Array.isArray(l.tzThreads) && l.tzThreads.length ? l.tzThreads : TZ_THREADS0;
  const rk = JSON.stringify(look) + '|' + th.map(x => x.color).join() + '|' + step, head = (l.id || '') + '|' + rk + '|' + kc + '|';
  const L = tzCellList(P), sigs = P.tzSig || (P.tzSig = new Map()), ready = [], flat = [], warm = TZ_READY.has(rk);
  const jobs = TZ_LATER.next || new Map(), want = (key, f) => { if (!TZ_LATER.built.has(key) && !jobs.has(key)) jobs.set(key, f); };
  const build = (key, R) => { const ch = tzCacheKeep(TZ_CHUNKS, key, tzChunkBuild(l, look, P, R, kc), TZ_CHUNK.area); if (TZ_READY.size > 200) TZ_READY.clear(); TZ_READY.add(rk); return ch; };
  const Rs = []; let area = 0;
  for (let b = Math.floor(V[1] / cw0); b * cw0 < V[3]; b++) for (let a = Math.floor(V[0] / cw0); a * cw0 < V[2]; a++) {
    const R = [Math.max(a * cw0, B[0]), Math.max(b * cw0, B[1]), Math.min((a + 1) * cw0, B[2]), Math.min((b + 1) * cw0, B[3])];
    if (R[0] >= R[2] || R[1] >= R[3]) continue;
    Rs.push([R, a, b]); area += Math.ceil((R[2] - R[0]) * kc / w) * Math.ceil((R[3] - R[1]) * kc / w);
  }
  if (area > 0.75 * TZ_CHUNK.area) { c.save(); tzStitchRect(c, l, look, P, V[0], V[1], V[2], V[3], cs); c.restore(); return; }
  if (!warm) want('tile|' + look.cloth + '|' + look.clothColor + '|' + step, () => tzClothTile(look.cloth, look.clothColor, step));
  for (const [R, a, b] of Rs) {
    const sk = n + ':' + a + ',' + b;
    let sig = sigs.get(sk);
    if (sig === undefined) sigs.set(sk, sig = tzChunkSig(L, a * n - 2, (a + 1) * n + 1, b * n - 2, (b + 1) * n + 1));
    const key = head + R.join() + '|' + sig;
    let ch = TZ_CHUNKS.get(key);
    if (ch) { TZ_CHUNKS.delete(key); TZ_CHUNKS.set(key, ch); }
    else if (warm && performance.now() - t0 < TZ_PAINT_MS) ch = build(key, R);
    if (ch) ready.push([ch, R]);
    else { flat.push(R); want(key, () => { if (!TZ_CHUNKS.has(key)) build(key, R); }); }
  }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = true;
  for (const [ch, R] of ready) {
    const x0 = Math.round(t.a * R[0] + t.e), y0 = Math.round(t.d * R[1] + t.f), x1 = Math.round(t.a * R[2] + t.e), y1 = Math.round(t.d * R[3] + t.f);
    if (x1 > x0 && y1 > y0) c.drawImage(ch, 0, 0, ch.tzW, ch.tzH, x0, y0, x1 - x0, y1 - y0);
  }
  c.restore();
  for (const R of flat) { c.save(); tzStitchRect(c, l, look, P, R[0], R[1], R[2], R[3], 0); c.restore(); }
  TZ_LATER.flat += flat.length;
  if (!TZ_LATER.next) tzLaterSet(jobs);      // (painted outside draw(): its own list)
}
// (two rings round a chunk: it stamps one ring of cells outside itself for the swell, and each of those reads its four neighbours for slim or full)
// a hash of the cells with i in [ia, ib] and j in [ja, jb] (cell list L, in rows)
function tzChunkSig(L, ia, ib, ja, jb) {
  let q = 0, hi = L.n, h = 2166136261;
  while (q < hi) { const m = (q + hi) >> 1; if (L.J[m] < ja) q = m + 1; else hi = m; }
  for (; q < L.n && L.J[q] <= jb; q++) {
    const i = L.I[q]; if (i < ia || i > ib) continue;
    h = Math.imul(h ^ (Math.imul(i, 73856093) ^ Math.imul(L.J[q], 19349663) ^ Math.imul(L.T[q] + 1, 83492791) ^ L.K[q]), 16777619);
  }
  return h >>> 0;
}
// one chunk: the rectangle R (layer units) at kc px a cell
function tzChunkBuild(l, look, P, R, kc) {
  const k = kc / P.w, W = Math.max(1, Math.ceil((R[2] - R[0]) * k - 1e-6)), H = Math.max(1, Math.ceil((R[3] - R[1]) * k - 1e-6));
  const ch = typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: W, height: H }) : new OffscreenCanvas(W, H);
  const g = ch.getContext('2d');
  g.setTransform(k, 0, 0, k, -R[0] * k, -R[1] * k);
  tzStitchRect(g, l, look, P, R[0], R[1], R[2], R[3], kc);
  ch.tzW = Math.min(W, (R[2] - R[0]) * k); ch.tzH = Math.min(H, (R[3] - R[1]) * k);     // (what R covers of it: a cloth edge may end inside a pixel)
  return ch;
}
// the queue becomes `jobs` (a Map key -> build); turns run while it holds any
function tzLaterSet(jobs) {
  TZ_LATER.jobs = jobs;
  if (!jobs.size) { if (!TZ_LATER.on) TZ_LATER.built.clear(); return; }
  if (TZ_LATER.on) return;
  TZ_LATER.on = true;
  const turn = () => {
    TZ_LATER.turns++;
    const t0 = performance.now(); let made = 0;
    try {
      for (const [key, f] of TZ_LATER.jobs) { if (made && performance.now() - t0 >= 30) break; TZ_LATER.jobs.delete(key); TZ_LATER.built.add(key); made++; f(); }
      if (made && typeof draw === 'function') draw();      // (it replaces the queue with what the canvas still lacks)
    } finally {      // (a job or the draw that throws never leaves the queue stuck on)
      if (TZ_LATER.jobs.size) setTimeout(turn, 0); else { TZ_LATER.on = false; TZ_LATER.built.clear(); }
    }
  };
  setTimeout(turn, 0);
}
// a project opened or a new one started (app-tatreez.js): no chunk of the old one is kept, and nothing of it is left to build
function tzStitchReset() { TZ_CHUNKS.clear(); TZ_READY.clear(); TZ_LATER.jobs = new Map(); TZ_LATER.built.clear(); if (TZ_LATER.next) TZ_LATER.next = new Map(); }
if (typeof draw === 'function') {
  const draw0 = draw;
  draw = function () {
    const outer = !TZ_LATER.next;
    if (outer) { TZ_LATER.next = new Map(); TZ_LATER.flat = 0; TZ_LATER.draws++; }
    try { return draw0.apply(this, arguments); } finally { if (outer) { const q = TZ_LATER.next; TZ_LATER.next = null; tzLaterSet(q); } }
  };
}

/* ---------------- thread pictures ---------------- */
// tzThreadPic(color, px, kind, opts, variant) -> a canvas with one stitch of floss on a cell px device pixels wide:
// kind 'x' (a full cross: '/' under, '\' on top), '/' or '\' (a half stitch); opts { strands 1-3, sheen 0-1, light:
// degrees the light comes from (0 = right, 90 = up), layer: 'thread' (default) | 'shadow' }.
// - layer 'thread': the floss alone. layer 'shadow': what the stitch casts on the cloth alone (black, alpha only; same
//   geometry, cached apart): stamp every shadow of a piece first, then every thread, so no cell's shadow darkens floss.
// - px is snapped up to a step of TZ_PX_STEPS (16 … 128, TZ_THREAD_PX the cap): the caller scales the stamp. The picture says its geometry:
//   pic.tzPx (the cell's px inside it) and pic.tzOff (where the cell starts in it, may be a half pixel); draw it at scale
//   cellPx / pic.tzPx with its cell's corner at (cellX - pic.tzOff * scale, cellY - pic.tzOff * scale). The canvas is
//   ceil(tzPx * 1.5) square.
// - color: '#rrggbb' or '#rgb' (case free); anything else is not accepted and draws grey.
// - Cached by color|px|kind|strands|sheen|light|variant|layer, at most TZ_THREAD_AREA pixels (oldest dropped). The canvas is shared
//   by every caller: never draw into it. Deterministic: every random number is seeded from the arguments.
//
// How a stitch is modelled (per pixel, ImageData): each leg is a band from corner hole to corner hole, its tips going into
// the holes TZ_HOLE short of their middles and tapering to a point over TZ_TAPER of its length (power TZ_LENS), each tip a
// little off its corner, width, sag, tone and hole seeded per leg. The top leg '\' (or a half stitch's one leg) is the
// stitch: brighter, flat-topped, blunt to its corners, creased along its flanks. The bottom leg '/' of a cross lies under it,
// darker and flatter, with the top leg's soft shadow on it: in a fill it is wider (TZ_UNDER_W) and more pointed
// (TZ_UNDER_TAPER), so it shows only as wedges at its two corners and a fill reads as rows of slanted ovals (the top legs)
// with diamond holes at the corners; a cross with at most one cross beside it (opts.lone) is a fat X of two equal legs with
// straight arms pointed into the holes (TZ_LONE_W, TZ_LONE_TAPER); one with two beside it (opts.part) a fill's cross a little
// slimmer and pointed (TZ_PART_W). On linen (opts.cloth 'linen') the floss is heavy for the cloth: wider legs, shallower
// holes (TZ_HEAVY_W). Each leg turned up to TZ_LEG_TURN about the cell's middle. Across a leg lie its strands (1-3), winding a little
// round each other in plies twisted 14-24 degrees; their fibres are grooves across the twist (TZ_FIBRE apart), broken into pieces and
// by the finest hairs, crisp at large cells and fading at small ones. Dark floss shines less. The edge is soft and ragged, with a haze of
// loose fibres and a few short stray fibres. Lighting: normals from the height map; wrapped, soft diffuse with a cool
// ambient; shadows that deepen the colour instead of
// greying it (each channel darkens by its own power, as light through dyed fibre does); a broad soft sheen along the
// fibres (two Kajiya-Kay lobes on the fibre tangent) in the floss's own hue; a soft shoulder so white and gold never
// blow out. The top leg throws a soft shadow on the bottom leg. Nothing ever lies past 15 % of a cell outside the cell
// (ledger R1), the fuzz and stray fibres included.
const TZ_VARIANTS = 6, TZ_THREAD_PX = 128, TZ_HOLE = 0.075;   // TZ_HOLE: where a leg goes out of sight, in leg lengths from the hole
// TZ_LENS: how pointed a leg's tips are (the power of its taper), TZ_TAPER: how long the taper (leg lengths); TZ_UNDER_W: the bottom leg's width against the
// top one's (in a fill: the arms swell to meet the neighbours'); TZ_LONE_W, TZ_LONE_UNDER: the same for a cross with at most
// one cross beside it (opts.lone: no neighbours to press against, so it stays a slim X); TZ_TIP_JIT: how far a tip may sit off its corner (cells)
const TZ_LONE_W = 0.78, TZ_LONE_UNDER = 0.94, TZ_FIBRE = 0.065, TZ_LENS = 0.5, TZ_TAPER = 0.2, TZ_UNDER_W = 1.22, TZ_TIP_JIT = 0.012;
// a lone cross's legs: blunter (full width further out), then pointed into the hole; TZ_LEG_TURN: each leg turned this far (radians) about the cell's middle
const TZ_LONE_TAPER = 0.3, TZ_LONE_LENS = 0.8, TZ_LEG_TURN = 0.052;
// on linen (opts.cloth 'linen') the floss is heavy for the cloth: legs TZ_HEAVY_W wider, holes TZ_HEAVY_HOLE as deep (a fill merges into a pile)
const TZ_HEAVY_W = 1.12, TZ_HEAVY_HOLE = 0.5;
// a fill's bottom leg: pointed further out than the top one (its arms wedges at the two other corners)
const TZ_UNDER_TAPER = 0.3, TZ_UNDER_LENS = 0.6;
// a cross with two crosses beside it (opts.part): its legs this much of a fill's, both pointed as a fill's bottom leg
const TZ_PART_W = 0.95, TZ_PART_UNDER = 0.78;
// The caches are bounded by the pixels they hold (oldest dropped first): TZ_THREAD_AREA for the thread pictures
// (~64 MB), TZ_CLOTH_AREA for the cloth tiles, TZ_CLOTH_GEO_AREA for the cloth's colour-free passes.
const TZ_THREAD_AREA = 16e6, TZ_THREAD_PICS = new Map();
// a cell's px snapped up to a step (16, 24 … 128), so a zoom builds a picture only at a new step: drawImage scales the rest
const TZ_PX_STEPS = [16, 24, 32, 48, 64, 96, 128];
const tzPxStep = px => { for (const s of TZ_PX_STEPS) if (px <= s) return s; return TZ_THREAD_PX; };
// put v in an LRU Map under key, then drop the oldest until the canvases (or { area }) hold at most `max` pixels
function tzCacheKeep(map, key, v, max) {
  map.set(key, v);
  const area = x => (x.area != null ? x.area : x.width * x.height);
  let tot = 0; for (const x of map.values()) tot += area(x);
  while (tot > max && map.size > 1) { const k = map.keys().next().value; tot -= area(map.get(k)); map.delete(k); }
  return v;
}
// leg width (in cells) for 1, 2, 3 strands, at the leg's middle (ledger R2: matched to references/tatreez/)
const TZ_LEG_W = [0, 0.6, 0.66, 0.72];
const tzHash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function tzRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// value noise in [0, 1], smooth, seeded
function tzVn(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
const tzSmooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const tzToLin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const TZ_LIN2S = (() => { const t = new Uint8ClampedArray(4096); for (let i = 0; i < 4096; i++) { const v = i / 4095; t[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); } return t; })();
const tzLin2S = v => TZ_LIN2S[v <= 0 ? 0 : v >= 1 ? 4095 : (v * 4095) | 0];
// '#rrggbb' lower case, or null
function tzColorKey(c) {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(c == null ? '' : c).trim());
  return m ? '#' + (m[1].length === 3 ? m[1].replace(/./g, x => x + x) : m[1]).toLowerCase() : null;
}
const tzLinRgb = hex => [1, 3, 5].map(i => tzToLin(parseInt(hex.slice(i, i + 2), 16) / 255));
function tzCanvas(n) {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
  return new OffscreenCanvas(n, n);
}

function tzThreadPic(color, px, kind, opts, variant) {
  const col = tzColorKey(color) || '#808080';
  px = tzPxStep(Math.max(1, +px || 0));
  kind = kind === '/' || kind === '\\' ? kind : 'x';
  const o = opts || {}, strands = Math.min(3, Math.max(1, Math.round(o.strands || 2))), sheen = Math.min(1, Math.max(0, o.sheen == null ? 0.5 : +o.sheen || 0));
  const light = Number.isFinite(+o.light) ? ((Math.round(+o.light) % 360) + 360) % 360 : 135, vr = ((variant | 0) % TZ_VARIANTS + TZ_VARIANTS) % TZ_VARIANTS;
  const layer = o.layer === 'shadow' ? 'shadow' : 'thread';
  const lone = kind === 'x' && !!o.lone, part = kind === 'x' && !lone && !!o.part, heavy = o.cloth === 'linen';
  const key = col + '|' + px + '|' + kind + '|' + strands + '|' + sheen + '|' + light + '|' + vr + '|' + layer + (lone ? '|l' : part ? '|p' : '') + (heavy ? '|h' : '');
  const hit = TZ_THREAD_PICS.get(key);
  if (hit) { TZ_THREAD_PICS.delete(key); TZ_THREAD_PICS.set(key, hit); return hit; }
  const geo = tzStitchLegs(col, px, kind, strands, vr, lone, heavy, part);
  const pic = layer === 'shadow' ? tzShadowDraw(geo, px, light) : tzThreadDraw(geo, col, px, sheen, light);
  pic.tzPx = px; pic.tzOff = geo.off;
  return tzCacheKeep(TZ_THREAD_PICS, key, pic, TZ_THREAD_AREA);
}

// the legs of one stitch, seeded by its arguments (the thread and its shadow share them)
function tzStitchLegs(col, px, kind, strands, vr, lone, heavy, part) {
  const S = Math.ceil(px * 1.5), off = (S - px) / 2, c = off + px / 2;
  const rnd = tzRng(tzHash(col + '|' + px + '|' + kind + '|' + strands + '|' + vr) ^ 0x9e3779b9);
  const lo = off, hi = off + px;                  // the tips on the cell's corners, in its holes
  // each tip a little off its corner (a hand pulls each leg its own way: the angle and length of a leg vary)
  const j = () => (rnd() - 0.5) * 2 * TZ_TIP_JIT * px;
  const leg = (x0, y0, x1, y1, top) => {
    const r = (rnd() - 0.5) * 2 * TZ_LEG_TURN, cr = Math.cos(r), sr = Math.sin(r), tw = (x, y) => [c + (x - c) * cr - (y - c) * sr, c + (x - c) * sr + (y - c) * cr];
    const [p0, q0] = tw(x0, y0), [p1, q1] = tw(x1, y1);
    const g = tzLeg(p0 + j(), q0 + j(), p1 + j(), q1 + j(), px, strands, rnd, top, lone, kind === 'x');
    if (heavy && !lone) { g.W *= TZ_HEAVY_W; g.hole *= TZ_HEAVY_HOLE * (0.6 + 0.8 * rnd()); }
    if (part) { g.W *= top ? TZ_PART_W : TZ_PART_UNDER; g.taper = TZ_UNDER_TAPER; g.lens = TZ_UNDER_LENS; }
    return g;
  };
  const legs = [];
  if (kind === 'x') { legs.push(leg(lo, hi, hi, lo, false)); legs.push(leg(lo, lo, hi, hi, true)); }
  else if (kind === '/') legs.push(leg(lo, hi, hi, lo, true));
  else legs.push(leg(lo, lo, hi, hi, true));
  const pile = kind === 'x';
  for (const g of legs) g.pile = pile;
  return { S, off, legs, lo: off - 0.15 * px, hi: off + 1.15 * px, rnd, heavy: heavy && !lone };
}
// one leg's geometry, from hole a to hole b (canvas pixels), its own seeded tension, swell and twist
function tzLeg(ax, ay, bx, by, px, strands, rnd, top, lone, cross) {
  const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
  const W = TZ_LEG_W[strands] * px * (0.92 + 0.14 * rnd()) * (lone ? (top ? TZ_LONE_W : TZ_LONE_W * TZ_LONE_UNDER) : top || !cross ? 1 : TZ_UNDER_W);
  // the strands side by side, each with its own twist: long grains slanted a little off the leg
  const lanes = [];
  for (let k = 0; k < strands; k++) lanes.push({
    sa: -(14 + 10 * rnd()) * Math.PI / 180,           // the twist: fibres and the creases between plies slant this far off the leg
    seed: (rnd() * 1e9) | 0, h: 0.9 + 0.2 * rnd(), off: (rnd() - 0.5) * 0.12,
    per: 0.42 + 0.12 * rnd(), ph: rnd(),             // the plies' period across the slant (in strand widths) and phase
  });
  return {
    ax, ay, bx, by, L, ux, uy, nx: -uy, ny: ux, W, top, lanes, n: strands,
    sag: (rnd() - 0.5) * 0.05 * px,                // tension: the middle pulled a little to one side
    hole: TZ_HOLE * (0.8 + 0.4 * rnd()),            // how far short of its holes the tips go out of sight
    seed: (rnd() * 1e9) | 0, tone: (0.86 + 0.26 * rnd()) * (top ? 1.04 : lone ? 0.8 : 0.7),
    taper: lone || !cross ? TZ_LONE_TAPER : top ? TZ_TAPER : TZ_UNDER_TAPER, lens: lone || !cross ? TZ_LONE_LENS : top ? TZ_LENS : TZ_UNDER_LENS, lone,
  };
}
// where (x, y) falls on a leg: { u, t, end, s, hw, v } (s: -1..1 across, hw: half width there)
function tzLegAt(g, x, y, px) {
  const dx = x - g.ax, dy = y - g.ay, u = dx * g.ux + dy * g.uy, t = u / g.L;
  const tc = Math.min(1, Math.max(0, t)), end = Math.min(tc, 1 - tc);
  // every leg a long band from hole to hole, as wide over its quarters as in its middle (the floss lies flat and spreads, so
  // neighbouring crosses meet along the cell sides), its ends tapering over TZ_TAPER of its length to a point g.hole short
  // of the holes' middles (so the holes stay open: the dark diamonds of a fill); the bottom leg of a cross is narrower and
  // lies under the top one, so it shows as the two arms at the other corners
  const e = Math.max(0, end - g.hole) / g.taper;
  let hw = 0.5 * g.W * (e < 1 ? Math.pow(e * (2 - e), g.lens) : 1) * (1 + (g.lone ? -0.04 : 0.05) * Math.sin(Math.PI * tc)) * (1 + 0.08 * (tzVn(u / (0.3 * px), 3.7, g.seed) - 0.5));
  hw = Math.max(1e-3, hw);
  const v = dx * g.nx + dy * g.ny - g.sag * Math.sin(Math.PI * tc);
  return { u, t, end, s: v / hw, hw, v };
}
// soft coverage of a leg at (x, y), edge `soft` pixels wide (for shadows)
function tzLegCov(g, x, y, px, soft) {
  const q = tzLegAt(g, x, y, px);
  const across = Math.min(1, Math.max(0, 0.5 - (Math.abs(q.v) - q.hw) / soft));
  const along = Math.min(1, Math.max(0, 0.5 + Math.min(q.u, g.L - q.u) / soft));
  return across * along;
}
// the 15 % box round the cell, faded in over a few pixels
const tzClipAt = (geo, x, y, cs) => tzSmooth(geo.lo, geo.lo + cs, x) * tzSmooth(geo.hi, geo.hi - cs, x) * tzSmooth(geo.lo, geo.lo + cs, y) * tzSmooth(geo.hi, geo.hi - cs, y);

// what the stitch casts on the cloth: a short soft shadow on the side away from the light, and a contact shadow where
// each leg goes into its holes
function tzShadowDraw(geo, px, light) {
  const { S, legs } = geo, cv = tzCanvas(S), ctx = cv.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  const la = light * Math.PI / 180, sx = -Math.cos(la) * 0.045 * px, sy = Math.sin(la) * 0.045 * px, soft = 0.08 * px, r2 = Math.pow(0.12 * px, 2), cs = Math.max(1, 0.1 * px);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x + 0.5, Y = y + 0.5;
    let a = 0;
    for (const g of legs) {
      a = Math.max(a, 0.24 * tzLegCov(g, X - sx, Y - sy, px, soft));
      const e0 = (Math.abs(X - g.ax) + Math.abs(Y - g.ay)) ** 2, e1 = (Math.abs(X - g.bx) + Math.abs(Y - g.by)) ** 2;
      a = Math.max(a, (geo.heavy ? 0.22 : 0.4) * Math.exp(-Math.min(e0, e1) / r2));    // the hole, in shadow: a diamond (the threads part along the weave)
    }
    a *= tzClipAt(geo, X, Y, cs);       // (nothing past the 15 % box, as the thread)
    if (a > 0.002) d[(y * S + x) * 4 + 3] = Math.round(a * 255);
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function tzThreadDraw(geo, col, px, sheen, light) {
  const { S, legs, rnd } = geo, cv = tzCanvas(S), ctx = cv.getContext('2d');
  const base = tzLinRgb(col), mb = Math.max(1e-4, base[0], base[1], base[2]), lum = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2];
  // shadows deepen the colour: each channel darkens by its own power (the weak channels faster); a cool ambient
  const ex = base.map(v => 1 + 1.0 * (1 - v / mb));
  const cool = [0.95, 0.98, 1.07];
  // light: towards it, at 45 degrees up from the cloth
  const la = light * Math.PI / 180, Lx = Math.cos(la) * 0.72, Ly = -Math.sin(la) * 0.72, Lz = 0.69;
  const hl = Math.hypot(Lx, Ly, Lz + 1), Hx = Lx / hl, Hy = Ly / hl, Hz = (Lz + 1) / hl;
  // the sheen: the floss's own hue, paler as it gets glossier; broad and soft (two lobes)
  const sat = 1 - Math.min(base[0], base[1], base[2]) / mb, wh = (0.05 + 0.2 * sheen) * (1 - 0.85 * sat), sc = base.map(v => (v / mb) * (1 - wh) + wh);
  // (dark floss shines less: a white sheen on black reads grey)
  const dk = 0.15 + 0.85 * Math.min(1, Math.sqrt(lum / 0.12)), sp1 = (0.03 + 0.28 * sheen) * dk, e1 = 2 + 6 * sheen * sheen, sp2 = (0.03 + 0.08 * sheen) * dk;
  const fine = 0.35 + 0.65 * tzSmooth(30, 96, px), fuzz = tzSmooth(16, 40, px), plyK = tzSmooth(12, 40, px);
  const N = S * S, nl = legs.length, cs = Math.max(1, 0.1 * px);
  // pass 1: per leg height, coverage, albedo, fibre direction, occlusion, sheen flecks
  const Gm = [], Hm = [], Cm = [], Am = [], Dx = [], Dy = [], Om = [];
  for (let k = 0; k < nl; k++) {
    const g = legs[k], G = new Float32Array(N), H = new Float32Array(N), C = new Float32Array(N), A = new Float32Array(N), FX = new Float32Array(N), FY = new Float32Array(N), O = new Float32Array(N);
    const edgeSoft = Math.max(1.2, 0.025 * px);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, X = x + 0.5, Y = y + 0.5, q = tzLegAt(g, X, Y, px);
      if (q.u < -2 || q.u > g.L + 2 || Math.abs(q.v) > q.hw + 0.1 * px + 2) continue;
      const clip = tzClipAt(geo, X, Y, cs);
      if (clip <= 0) continue;
      const as = Math.min(1, Math.abs(q.s)), h0 = Math.sqrt(Math.max(0, 1 - as * as));
      const under = g.pile && !g.top;
      // which strand: the leg split across into g.n strands side by side, winding a little round each other
      const sw = g.n > 1 ? 0.25 * (tzVn(q.u / (0.3 * px), 1.7, g.seed + 3) - 0.5) : 0;
      const sp = Math.max(0, Math.min(0.9999, (q.s + sw + 1) / 2)) * g.n, li = Math.floor(sp), ln = g.lanes[li];
      let sl = (sp - li) * 2 - 1 - ln.off; sl = Math.max(-1, Math.min(1, sl));
      const laneH = Math.sqrt(Math.max(0, 1 - sl * sl));
      // the twist: c across the slant, a along it (slanted off the leg); the plies lie side by side across the slant, a
      // crease between each two (ply: 0 in a crease, 1 on a ply's crown), the leg reading as a twisted rope
      const ca = Math.cos(ln.sa), sa = Math.sin(ln.sa), c = q.v * ca - q.u * sa, a = q.u * ca + q.v * sa;
      const pf = c / (ln.per * g.W / g.n) + ln.ph, ply = Math.sin(Math.PI * (pf - Math.floor(pf)));
      // short, choppy fibres along the twist, crisp; and the coarser grain they gather in
      // (fibres: grooves across the slant every TZ_FIBRE of the leg's width, wandering a little, broken along it)
      const fb = tzVn(c / (0.04 * px), a / (0.16 * px), ln.seed + 13);
      const gp = c / (TZ_FIBRE * g.W) + 0.5 * tzVn(a / (0.08 * px + 1), c / (0.04 * px + 1), ln.seed + 7), gf = gp - Math.floor(gp), gi = Math.floor(gp);
      const fn = tzVn(c / (0.006 * px + 0.35), a / (0.03 * px + 0.6), ln.seed + 17);   // the finest hairs
      // each fibre its own run of short pieces: a break every so often along it (choppy), its own tone
      const br = tzVn(a / (0.16 * px + 0.8) + gi * 7.31, gi * 3.7, ln.seed + 11), ft = tzLat(gi, 5, ln.seed);
      const fa = Math.min(1, 1.5 * Math.sin(Math.PI * gf)) * (0.55 + 0.45 * tzSmooth(0.25, 0.55, br)) * (0.8 + 0.2 * ft) * (0.6 + 0.8 * fine * (fn - 0.5) + 0.4 * (1 - fine));
      const fs = tzSmooth(0.2, 0.8, fa);
      const dive = tzSmooth(g.hole, 0.3, q.end);                          // into the hole, gently
      let h = under ? q.hw * 0.35 * h0 : q.hw * ((g.lone ? 0.7 : 0.5) * Math.pow(h0, 0.6) + 0.12 * laneH * ln.h);
      h += q.hw * (plyK * 0.1 * (ply - 0.6) + fine * (0.035 * (fs - 0.5) + 0.05 * (fb - 0.5))) * h0;
      h *= 0.5 + 0.5 * dive;
      const m = q.t - 0.5;
      if (g.pile && g.top && !g.lone) h += 0.05 * px * Math.exp(-m * m / 0.1);   // the top leg lies over the bottom one
      // coverage: a soft silhouette, ragged at two scales
      const fz = fuzz * (0.6 * (tzVn(q.u / (0.06 * px), q.v > 0 ? 5 : 9, g.seed + 17) - 0.5) + 0.5 * (tzVn(q.u / (0.016 * px + 0.4), q.v > 0 ? 25 : 29, g.seed + 21) - 0.5));
      const dEdge = (Math.abs(q.v) - q.hw * (1 + 0.26 * fz)) / edgeSoft;
      let cov = Math.min(1, Math.max(0, 0.5 - dEdge)) * Math.min(1, Math.max(0, 0.5 + Math.min(q.u, g.L - q.u) / edgeSoft)) * tzSmooth(g.hole, g.hole + 0.05, q.end);
      // a haze of loose fibres just past the edge (lit flat, O < 0 marks it)
      let haze = 0;
      if (fuzz > 0 && cov < 1) {
        const out = (Math.abs(q.v) - q.hw) / (0.09 * px);
        if (out > -0.2 && out < 1 && q.end > 0.05) {
          const st = tzVn(q.u / (0.01 * px + 0.4), out * 2.5 + (q.v > 0 ? 40 : 80), g.seed + 19);
          haze = fuzz * 0.5 * Math.max(0, st - 0.42) * 1.8 * Math.pow(1 - Math.max(0, out), 1.5);
        }
      }
      cov *= clip; haze *= clip;
      if (cov <= 0 && haze <= 0) continue;
      if (cov < haze * 0.5) { C[i] = haze; O[i] = -1; A[i] = 1; continue; }
      // albedo: grains and choppy fibres
      const al = (0.96 + 0.12 * (fb - 0.5)) * (1 - fine * (0.17 * (1 - fs) + 0.07 * (1 - fb))) * (1 + 0.22 * fine * tzSmooth(0.65, 0.95, fa));
      // occlusion: the crease between strands, between plies, the dive into the hole, the flanks (soft)
      let ao = (0.88 + 0.12 * Math.pow(laneH, 0.5)) * (1 - 0.45 * plyK * (1 - tzSmooth(0, 0.45, ply)));
      ao *= (0.82 + 0.18 * Math.pow(h0, 0.5)) * (0.6 + 0.4 * dive);
      if (under) ao *= 0.85;
      else if (g.pile) ao *= 1 - 0.42 * tzSmooth(0.5, 1, as);          // the top leg's flanks fold down over the bottom leg: a crease
      FX[i] = g.ux * ca + g.nx * sa; FY[i] = g.uy * ca + g.ny * sa;
      H[i] = h; C[i] = Math.max(cov, haze); A[i] = al; O[i] = ao;
      G[i] = (0.3 + 1.5 * fine * fs * fs) * (0.4 + 0.8 * Math.pow(h0, 1.5)) * (0.35 + 0.65 * ply);   // on the crowns, broken along the fibres
    }
    Gm.push(G); Hm.push(H); Cm.push(C); Am.push(A); Dx.push(FX); Dy.push(FY); Om.push(O);
  }
  const sdx = -Math.cos(la), sdy = Math.sin(la);
  const img = ctx.createImageData(S, S), d = img.data;
  const shoulder = x => (x < 0.62 ? x : 0.62 + 0.38 * (1 - Math.exp(-(x - 0.62) / 0.38)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    let pr = 0, pg = 0, pb = 0, pa = 0;              // premultiplied, bottom leg first
    for (let k = 0; k < nl; k++) {
      const cov0 = Cm[k][i];
      if (!cov0) continue;
      const H = Hm[k], g = legs[k], ao = Om[k][i], al = Am[k][i];
      let c0, c1, c2;
      if (ao < 0) {                                  // loose fibres: lit flat, a little lighter than the floss
        const f = (0.5 + 0.8 * Math.max(0, (Lz + 0.45) / 1.45)) * 1.05 * g.tone;
        c0 = base[0] * f; c1 = base[1] * f; c2 = base[2] * f;
      } else {
        let hx = (H[y * S + Math.min(S - 1, x + 1)] - H[y * S + Math.max(0, x - 1)]) / 2;
        let hy = (H[Math.min(S - 1, y + 1) * S + x] - H[Math.max(0, y - 1) * S + x]) / 2;
        const hm = Math.hypot(hx, hy);
        if (hm > 1.8) { hx *= 1.8 / hm; hy *= 1.8 / hm; }   // the silhouette: steep, not a black rim
        let nx = -hx, ny = -hy, nz = 1; const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
        const ndl = nx * Lx + ny * Ly + nz * Lz, diff = Math.max(0, (ndl + 0.25) / 1.25);
        // Kajiya-Kay along the fibre, its tangent tilted with the surface: a soft lobe and a broad glow
        let tx = Dx[k][i], ty = Dy[k][i], tz = hx * tx + hy * ty; const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
        const th = tx * Hx + ty * Hy + tz * Hz, sinTH = Math.sqrt(Math.max(0, 1 - th * th));
        let sp = (sp1 * Math.pow(sinTH, e1) * Gm[k][i] + sp2 * sinTH * sinTH) * Math.max(0, Math.min(1, ndl * 1.5 + 0.3)) * (0.5 + 0.5 * ao);
        let sh = 1;
        if (g.pile && !g.top) sh = (1 - 0.45 * tzLegCov(legs[1], x + 0.5 - sdx * 0.05 * px, y + 0.5 - sdy * 0.05 * px, px, 0.07 * px)) * (1 - 0.5 * tzLegCov(legs[1], x + 0.5, y + 0.5, px, 0.04 * px));
        const lit = (1.35 * diff * al * ao) * sh * g.tone;
        const amb = (0.34 + 0.1 * Math.min(1, lum * 5)) * al * ao * sh * g.tone;
        const lc = [amb * cool[0] + lit, amb * cool[1] + lit, amb * cool[2] + lit];
        c0 = shoulder(base[0] * Math.pow(lc[0], ex[0]) + sp * sc[0] * sh);
        c1 = shoulder(base[1] * Math.pow(lc[1], ex[1]) + sp * sc[1] * sh);
        c2 = shoulder(base[2] * Math.pow(lc[2], ex[2]) + sp * sc[2] * sh);
      }
      const a = cov0;
      pr = c0 * a + pr * (1 - a); pg = c1 * a + pg * (1 - a); pb = c2 * a + pb * (1 - a); pa = a + pa * (1 - a);
    }
    if (pa <= 0) continue;
    d[i * 4] = tzLin2S(pr / pa); d[i * 4 + 1] = tzLin2S(pg / pa); d[i * 4 + 2] = tzLin2S(pb / pa); d[i * 4 + 3] = Math.round(pa * 255);
  }
  ctx.putImageData(img, 0, 0);
  // a few stray fibres standing off the floss (inside the 15 % box too)
  if (px >= 28) {
    const n = (rnd() * 2.2) | 0;
    ctx.save(); ctx.beginPath(); ctx.rect(geo.lo, geo.lo, geo.hi - geo.lo, geo.hi - geo.lo); ctx.clip();
    ctx.lineCap = 'round';
    const lc = base.map(v => tzLin2S(Math.min(1, v * 1.15 + 0.03)));
    for (let j = 0; j < n; j++) {
      const g = legs[(rnd() * nl) | 0], t = 0.2 + 0.6 * rnd(), side = rnd() < 0.5 ? -1 : 1;
      const bx = g.ax + g.ux * g.L * t + g.nx * side * g.W * 0.42, by = g.ay + g.uy * g.L * t + g.ny * side * g.W * 0.42;
      const len = (0.04 + 0.06 * rnd()) * px, ang = Math.atan2(g.ny * side, g.nx * side) + (rnd() - 0.5) * 1.8;
      const ex2 = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len, m = 0.03 * px;
      if (Math.min(ex2, ey) < geo.lo + m || Math.max(ex2, ey) > geo.hi - m) continue;   // (one that would reach the 15 % box: none)
      const mx = (bx + ex2) / 2 + (rnd() - 0.5) * len * 0.7, my = (by + ey) / 2 + (rnd() - 0.5) * len * 0.7;
      ctx.strokeStyle = `rgba(${lc[0]},${lc[1]},${lc[2]},${0.35 + 0.25 * rnd()})`; ctx.lineWidth = Math.max(0.5, px / 160);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(mx, my, ex2, ey); ctx.stroke();
    }
    ctx.restore();
  }
  return cv;
}

/* ---------------- cloth ---------------- */
// tzClothTile(cloth, color, px) -> a canvas that repeats seamlessly: TZ_CLOTH[cloth].cells x cells whole cells of cloth
// at px device pixels a cell (capped at TZ_THREAD_PX like the thread pictures). Its top-left corner is a cell corner,
// so a hole sits on every i * px: make a pattern of it anchored at the layer's grid origin, scaled cellPx / tile.tzPx.
// tile.tzPx: the cell's px in it; tile.tzCells: cells across it (its width is tzCells * tzPx). cloth 'linen' | 'aida'
// (anything else: linen); color as tzThreadPic (any colour: the cloth is shaded by it). Cached by cloth|color|px, at most
// TZ_CLOTH_MAX (oldest dropped); shared, never draw into it. Deterministic.
//
// How the cloth is modelled (per pixel, ImageData): a plain weave of round threads, weft along x and warp along y, each
// thread going over one crossing and under the next (cos elevation), so a crossing shows the thread on top and its
// neighbour diving under it. Linen: evenweave, three threads a cell each way (each of two plies), close together, pulled a
// little towards their cell's middle so the gaps at the cell corners are the widest; threads wander, swell into slubs and
// change tone and hue thread by thread; fibres in a twist; a haze of loose fibres over the gaps, which show light through.
// Aida (tzAidaGeo): a block a cell, warp strands floating over it, weft between rows, a groove between blocks side by
// side, a seeded diamond hole at every corner, no alternation from block to block. Every thread's wander, width and tone are periodic over
// the tile, and the normals wrap, so the tile has no seam. Lighting as the floss: light from 135 degrees at 45 up,
// wrapped diffuse, a cool ambient, shadows deepening the colour by channel, a faint sheen along the threads (so black
// cloth still shows its weave); the gaps show the cloth's own colour deep in shadow.
const TZ_CLOTH_AREA = 6e6, TZ_CLOTH_TILES = new Map(), TZ_CLOTH_GEO_AREA = 2.2e6, TZ_CLOTH_GEO = new Map();
const TZ_CLOTH = {
  // hw: half width of a thread (in thread pitches); pull: threads drawn to their cell's middle; wob / wobP: wander and its
  // period (threads); slub: how much a slub swells; lanes: strands side by side in a thread; E: how far a thread rises and
  // dives (pitches); sq: how square the rise is (aida: flat over the crossing, steep between); twist: fibre slant;
  // lw: how far strands wander across a bundle; dip: how much darker a thread is where it goes under; sheen; haze: loose fibres over the gaps; fuzz: ragged edges; crev: the crease where a thread goes under another; tone: thread-to-thread tone; hue: thread-to-thread colour; fib: fibre contrast
  linen: { cells: 8, per: 3, hw: 0.48, warp: 0.97, pull: 0.02, wob: 0.1, wobP: 5, slub: 0.4, slubP: 0.5, lw: 0.12, lanes: 2, laneH: 0.12, E: 0.08, sq: 1, twist: 0.9, sheen: 0.015, haze: 0.8, fuzz: 0.4, tone: 0.18, hue: 0.08, fib: 0.35, crev: 0.22, dip: 0.2, gapL: 0.4, scat: 0.01 },
  // aida (tzAidaGeo): lanes: warp strands across a block; band: half the weft group's height between blocks (cells); groove:
  // the groove between blocks side by side; hole: a corner hole's half diagonal; dips: weft passes under a block; E: the block's pillow
  aida: { cells: 4, per: 1, lanes: 4, laneH: 0.03, E: 0.05, band: 0.1, groove: 0.05, hole: 0.1, dips: 4, lw: 0.3, sheen: 0.03, haze: 0.05, tone: 0.06, hue: 0.015, fib: 0.5, crev: 0.3, gapL: 0.02, scat: 0.018 }
};
// value noise in [0, 1], periodic in x with period P lattice cells (and in y with period Q when given)
const tzLat = (i, j, s) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + s; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
function tzVnP(x, y, seed, P, Q) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, s = Math.imul(seed, 1274126177);
  const i0 = ((xi % P) + P) % P, i1 = i0 + 1 === P ? 0 : i0 + 1;
  let j0 = yi, j1 = yi + 1;
  if (Q) { j0 = ((yi % Q) + Q) % Q; j1 = j0 + 1 === Q ? 0 : j0 + 1; }
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = tzLat(i0, j0, s), b = tzLat(i1, j0, s), c = tzLat(i0, j1, s), d = tzLat(i1, j1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function tzClothTile(cloth, color, px) {
  cloth = cloth === 'aida' ? 'aida' : 'linen';
  const col = tzColorKey(color) || '#efe6d2';
  px = tzPxStep(Math.max(1, +px || 0));
  const key = cloth + '|' + col + '|' + px, hit = TZ_CLOTH_TILES.get(key);
  if (hit) { TZ_CLOTH_TILES.delete(key); TZ_CLOTH_TILES.set(key, hit); return hit; }
  // the colour-free passes (height, albedo, thread, occlusion, gap, crease) are kept per cloth|px: a new colour only lights them
  const gk = cloth + '|' + px;
  let geo = TZ_CLOTH_GEO.get(gk);
  if (geo) { TZ_CLOTH_GEO.delete(gk); TZ_CLOTH_GEO.set(gk, geo); }
  else geo = tzCacheKeep(TZ_CLOTH_GEO, gk, (cloth === 'aida' ? tzAidaGeo : tzClothGeo)(TZ_CLOTH[cloth], px, tzHash(cloth)), TZ_CLOTH_GEO_AREA);
  const tile = tzClothLight(geo, col);
  tile.tzPx = px; tile.tzCells = TZ_CLOTH[cloth].cells;
  return tzCacheKeep(TZ_CLOTH_TILES, key, tile, TZ_CLOTH_AREA);
}
// the cloth's colour-free passes: { area, ... } (area: pixels, for the cache)
function tzClothGeo(P, px, seed) {
  const T = P.cells * P.per, S = P.cells * px, t = px / P.per, N = S * S;   // threads across the tile, pixels, px a thread
  const fine = tzSmooth(5, 28, t);                                          // fibre detail fades on small threads
  const rnd = tzRng(seed);
  // along every pixel row / column: the rise of a thread over its crossings (times (-1)^k), as a square-ish wave
  const EL = new Float32Array(S);
  for (let a = 0; a < S; a++) { const c = Math.cos(Math.PI * ((a + 0.5) / t - 0.5)); EL[a] = Math.sign(c) * Math.pow(Math.abs(c), P.sq); }
  // per thread, per pixel along it: its centre (pitches, across), half width, tone; dir 0 weft (along x), 1 warp
  const C = [[], []], W = [[], []], TN = [[], []], HU = [[], []], F = [[], []], LW = [[], []];
  const pw = Math.max(1, Math.round(T / P.wobP)), ps = Math.max(1, Math.round(T * P.slubP)), pf = Math.max(1, T * 3), pz = Math.max(1, T * 5);
  for (let dir = 0; dir < 2; dir++) for (let k = 0; k < T; k++) {
    const c = new Float32Array(S), w = new Float32Array(S), lw = new Float32Array(S), tn = new Float32Array(S), fz = new Float32Array(2 * S), sd = (seed + dir * 7919 + k * 131) | 0;
    const nom = k + 0.5 - P.pull * Math.sign(k % P.per - (P.per - 1) / 2), w0 = P.hw * (dir ? P.warp : 1) * (1 + 0.2 * (rnd() - 0.5) * Math.min(1, P.slub * 3));
    const t0 = 1 + P.tone * (rnd() - 0.5) * 2;
    for (let a = 0; a < S; a++) {
      const u = (a + 0.5) / t;                                              // along, in pitches
      c[a] = nom + P.wob * 2 * (tzVnP(u * pw / T, 0.37, sd, pw) - 0.5);
      const sl = tzVnP(u * ps / T, 2.1, sd + 1, ps), bump = tzSmooth(0.5, 0.92, sl);
      lw[a] = P.lw * (tzVnP(u * pf / T, 6.1, sd + 12, pf) - 0.5);       // strands wander across the bundle
      // ragged edges, each side its own
      fz[2 * a] = P.fuzz * (tzVnP(u * pz / T, 7.7, sd + 8, pz) + 0.5 * tzVnP(u * pz * 3 / T, 9.1, sd + 9, pz * 3) - 0.75);
      fz[2 * a + 1] = P.fuzz * (tzVnP(u * pz / T, 3.3, sd + 10, pz) + 0.5 * tzVnP(u * pz * 3 / T, 5.9, sd + 11, pz * 3) - 0.75);
      w[a] = w0 * (1 + P.slub * bump + 0.08 * (tzVnP(u * pf / T, 4.3, sd + 2, pf) - 0.5) * Math.min(1, P.slub * 2));
      tn[a] = t0 * (1 + 0.35 * P.slub * bump);                             // a slub is a little paler
    }
    C[dir].push(c); W[dir].push(w); TN[dir].push(tn); F[dir].push(fz); LW[dir].push(lw);
    HU[dir].push([1 + P.hue * (rnd() - 0.5) * 2, 1, 1 - P.hue * (rnd() - 0.3) * 2]);
  }
  // pass 1: the top surface: height (px), albedo, thread, occlusion; in the gaps how deep in them
  const H = new Float32Array(N), AL = new Float32Array(N), DR = new Uint8Array(N), AO = new Float32Array(N), GAP = new Float32Array(N), TH = new Int16Array(N);
  const pf2 = T * 2, ER = P.E;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, X = (x + 0.5) / t, Y = (y + 0.5) / t;
    let bh = -1e9, bk = 0, bdr = 0, bs = 0, bh0 = 0, bel = 0, bw = 0, gd = 9;
    for (let dir = 0; dir < 2; dir++) {
      const across = dir ? X : Y, ai = dir ? y : x, k0 = Math.floor(across), el0 = dir ? -EL[ai] : EL[ai];
      for (let kk = k0 - 1; kk <= k0 + 1; kk++) {
        const k = ((kk % T) + T) % T, d = across - (C[dir][k][ai] + (kk - k)), ad = Math.abs(d), hw = W[dir][k][ai], he = hw * (1 + fine * F[dir][k][2 * ai + (d > 0 ? 1 : 0)]);
        if (ad >= he) { if (ad - he < gd) gd = ad - he; continue; }
        const s = Math.max(-1, Math.min(1, d / hw)), h0 = Math.sqrt(1 - s * s);   // the ragged edge only cuts the cover
        const el = kk & 1 ? -el0 : el0;                                     // over one crossing, under the next
        let lane = 1;
        if (P.lanes > 1) { const q = ((s + 1) / 2) * P.lanes + LW[dir][k][ai], f = q - Math.floor(q); lane = Math.sqrt(Math.max(0, 1 - Math.pow(2 * f - 1, 2))); }
        const h = ER * el + hw * ((1 - P.laneH) * h0 + P.laneH * lane);
        if (h <= bh) continue;
        bh = h; bk = k; bdr = dir; bs = s; bh0 = h0; bel = el; bw = hw * lane;
      }
    }
    if (bh < -1e8) { H[i] = -(ER + 0.1) * t; GAP[i] = Math.min(1, gd / 0.12); continue; }
    // fibres on the top thread: streaks along it, slanted by the twist
    const along = bdr ? Y : X, ai = bdr ? y : x, sd = (seed + bdr * 7919 + bk * 131) | 0, aa = along + bs * W[bdr][bk][ai] * P.twist;
    // (the finest: a tone per fibre across the thread, hashed, no noise call)
    const fa = tzVnP(aa * pf2 / T, bs * 4 + 11, sd + 5, pf2), fb = 0.5 * tzLat(Math.floor((bs + 1) * 9), ((Math.floor(aa * 1.5) % Math.round(T * 1.5)) + Math.round(T * 1.5)) % Math.round(T * 1.5), sd + 6) + 0.5 * tzLat(Math.floor((bs + 1) * 9), 7, sd + 7);
    H[i] = (bh + fine * 0.03 * (fb - 0.5)) * t; DR[i] = bdr; TH[i] = bdr * T + bk;
    AL[i] = TN[bdr][bk][ai] * (1 + P.fib * fine * ((fa - 0.5) * 1.4 + 0.5 * (fb - 0.5)));
    AO[i] = (0.5 + 0.5 * Math.sqrt(bh0)) * (1 - P.dip + P.dip * (bel + 1) / 2) * (P.lanes > 1 ? 0.8 + 0.2 * bw / W[bdr][bk][ai] : 1);
  }
  const gapH = -ER * t;
  return { area: N, P, px, seed, T, S, t, N, fine, H, AL, DR, AO, GAP, TH, CR: tzClothCrease(H, S, t, gapH), HU, gapH };
}
// the crease: what stands above a pixel close by (the thread it goes under) shades it (wraps round the tile)
function tzClothCrease(H, S, t, gapH) {
  // (four neighbours, the near ones across x and the far ones across y, and the other way round on odd rows)
  const CR = new Float32Array(S * S), r1 = Math.max(1, Math.round(0.1 * t)), r2 = Math.max(1, Math.round(0.22 * t)), inv = 1 / (0.3 * t);
  for (let y = 0; y < S; y++) {
    const ra = y & 1 ? r2 : r1, rb = y & 1 ? r1 : r2, yu = ((y + rb) % S) * S, yd = ((y - rb + S) % S) * S, row = y * S;
    for (let x = 0; x < S; x++) {
      const i = row + x, h = H[i]; if (h < gapH) continue;
      let o = 0, hj, v;
      hj = H[row + (x + ra) % S]; v = (hj - h) * inv; if (hj >= gapH && v > 0) o += v > 1 ? 1 : v;
      hj = H[row + (x - ra + S) % S]; v = (hj - h) * inv; if (hj >= gapH && v > 0) o += v > 1 ? 1 : v;
      hj = H[yu + x]; v = (hj - h) * inv; if (hj >= gapH && v > 0) o += v > 1 ? 1 : v;
      hj = H[yd + x]; v = (hj - h) * inv; if (hj >= gapH && v > 0) o += v > 1 ? 1 : v;
      CR[i] = o / 4;
    }
  }
  return CR;
}
// Aida: one block a cell, as the cloth is woven: a group of warp strands (along y) floats over each block, side by side,
// rising and dipping a little where the weft under it passes (the fine weave on a block); between two blocks one above the
// other the weft group shows, lower, its strands along x; between two blocks side by side a narrow groove; at every cell
// corner a hole (a diamond, its size seeded per corner). Every block's tone and its strands' wander seeded per cell, so
// no two blocks are alike and none alternates with its neighbour. Same passes as tzClothGeo, periodic over the tile.
function tzAidaGeo(P, px, seed) {
  const n = P.cells, T = n, S = n * px, t = px, N = S * S, fine = tzSmooth(5, 28, t / P.lanes * 2);
  const H = new Float32Array(N), AL = new Float32Array(N), DR = new Uint8Array(N), AO = new Float32Array(N), GAP = new Float32Array(N), TH = new Int16Array(N);
  const rnd = tzRng(seed), HU = [[], []];
  for (let dir = 0; dir < 2; dir++) for (let k = 0; k < T; k++) HU[dir].push([1 + P.hue * (rnd() - 0.5) * 2, 1, 1 - P.hue * (rnd() - 0.3) * 2]);
  const ER = P.E, gapH = -ER * t, ln = P.lanes, band = P.band, groove = P.groove;
  const kf = n * ln * 6, ka = n * 3;                 // fibre noise: across / along a strand, periods over the tile
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, u = (x + 0.5) / px, v = (y + 0.5) / px, ci = Math.floor(u), cj = Math.floor(v), fx = u - ci, fy = v - cj;
    // the nearest corner and its hole
    const cx = fx < 0.5 ? 0 : 1, cy = fy < 0.5 ? 0 : 1, dc = Math.abs(fx - cx) + Math.abs(fy - cy);
    const hr = P.hole * (0.85 + 0.3 * tzLat((ci + cx) % n, (cj + cy) % n, seed + 3));
    if (dc < hr) { H[i] = gapH - 0.1 * t; GAP[i] = Math.min(1, (hr - dc) / (0.5 * hr)); continue; }
    const ex = Math.min(fx, 1 - fx), ey = Math.min(fy, 1 - fy), bt = (1 + P.tone * (tzLat(ci, cj, seed + 5) - 0.5) * 2) * (1 + 0.1 * (tzVnP(u * 3, v * 3, seed + 29, 3 * n, 3 * n) - 0.5));
    const ed = Math.max(0, 1 - (dc - hr) / 0.08);      // close to a hole: the strands dive into it
    let h, dir, ao, al, ridge;
    if (ey < band * (0.9 + 0.2 * tzLat(ci, cj, seed + 7))) {
      // the weft group between the blocks: strands along x, lower
      const q = (fy < 0.5 ? fy + band : fy - 1 + band) / (2 * band) * 3, f = q - Math.floor(q), s2 = 2 * f - 1;
      ridge = Math.sqrt(Math.max(0, 1 - s2 * s2)); dir = 0;
      h = 0.02 + 0.05 * ridge; ao = 0.62 + 0.25 * Math.sqrt(ridge);
      const fa = tzVnP(u * ka / n, v * kf / n, seed + 11, ka, kf);
      al = bt * (0.9 + P.fib * fine * (fa - 0.5) * 1.6);
    } else {
      // the warp group floating over the block: ln strands side by side along y, wandering a little across
      const wob = P.lw * (tzVnP(v * 2, (ci % n) * 3.1 + 0.5, seed + 13, 2 * n) - 0.5);
      const lb = ln + (tzLat(ci, cj, seed + 31) < 0.35 ? 1 : 0), q = fx * lb + wob, f = q - Math.floor(q), s2 = 2 * f - 1, li = (Math.floor(q) + lb) % lb;
      ridge = Math.sqrt(Math.max(0, 1 - s2 * s2)); dir = 1;
      const pill = tzSmooth(0, 0.16, ex) * tzSmooth(band * 0.6, band + 0.14, ey);
      const weave = Math.cos(Math.PI * (fy * P.dips + (li & 1) * 0.5)) * 0.5 + 0.5;   // the weft under it
      h = 0.04 + ER * pill + P.laneH * ridge + 0.025 * weave;
      const gw = groove * (0.7 + 0.6 * tzLat(ci * 2 + (fx < 0.5 ? 0 : 1), cj, seed + 37));
      ao = (0.7 + 0.3 * Math.sqrt(ridge)) * (0.85 + 0.15 * weave) * (ex < gw ? 0.55 + 0.45 * ex / gw : 1);
      const fa = tzVnP(u * kf / n, v * ka / n, seed + 17, kf, ka), fb = tzVnP(u * kf * 2 / n, v * ka * 3 / n, seed + 19, kf * 2, ka * 3);
      al = bt * (1 + 0.05 * (tzLat(ci * ln + li, cj, seed + 23) - 0.5)) * (0.92 + P.fib * fine * ((fa - 0.5) * 1.4 + 0.6 * (fb - 0.5)));
    }
    h *= 1 - 0.6 * ed; ao *= 1 - 0.35 * ed;
    H[i] = h * t; DR[i] = dir; TH[i] = dir * T + (dir ? ci : cj) % n; AO[i] = ao; AL[i] = al;
  }
  return { area: N, P, px, seed, T, S, t, N, fine, H, AL, DR, AO, GAP, TH, CR: tzClothCrease(H, S, t, gapH), HU, gapH };
}
// pass 2: the cloth lit in a colour
function tzClothLight(geo, col) {
  const { P, seed, T, S, t, fine, H, AL, DR, AO, GAP, TH, CR, HU, gapH } = geo;
  const cv = tzCanvas(S), ctx = cv.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  const base = tzLinRgb(col), mb = Math.max(1e-4, base[0], base[1], base[2]), ex = base.map(v => 1 + 0.8 * (1 - v / mb)), cool = [0.95, 0.98, 1.06];
  const la = 135 * Math.PI / 180, Lx = Math.cos(la) * 0.72, Ly = -Math.sin(la) * 0.72, Lz = 0.69;
  const hl = Math.hypot(Lx, Ly, Lz + 1), Hx = Lx / hl, Hy = Ly / hl, Hz = (Lz + 1) / hl;
  const lum = 0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2], sheen = P.sheen * (1 + 0.6 * (1 - Math.min(1, lum * 4)));
  const hP = Math.max(1, Math.round(T / 0.12)), hQ = Math.max(1, Math.round(T / 0.035));   // haze: fibres ~0.12 x 0.035 pitch
  // tables: light level (0..2) -> the colour deepened by channel; linear (0..2) -> sRGB byte through a soft shoulder
  const PW = [0, 1, 2].map(q => { const a = new Float32Array(1025); for (let j = 0; j <= 1024; j++) a[j] = base[q] * Math.pow(j / 512, ex[q]); return a; });
  const OUT = new Uint8ClampedArray(2049);
  for (let j = 0; j <= 2048; j++) { const v = j / 1024; OUT[j] = tzLin2S(v < 0.7 ? v : 0.7 + 0.3 * (1 - Math.exp(-(v - 0.7) / 0.3))); }
  const pwr = (q, v) => PW[q][v >= 2 ? 1024 : (v * 512) | 0], out = v => OUT[v >= 2 ? 2048 : v <= 0 ? 0 : (v * 1024) | 0];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, xl = y * S + (x + S - 1) % S, xr = y * S + (x + 1) % S, yu = ((y + S - 1) % S) * S + x, yd = ((y + 1) % S) * S + x;
    let c0, c1, c2;
    if (H[i] < gapH) {
      // the gap: the cloth's own colour deep in shadow, darkest in its middle; loose fibres across it
      const n = tzVnP((x + 0.5) * hP / S, (y + 0.5) * hQ / S, seed + 41, hP, hQ), m = tzVnP((y + 0.5) * hP / S, (x + 0.5) * hQ / S, seed + 43, hP, hQ);
      const hz = P.haze * fine * (tzSmooth(0.55, 0.85, n) + tzSmooth(0.55, 0.85, m)) * (1 - 0.5 * GAP[i]);
      const g = ((P.gapL || 0.05) + 0.13 * (1 - GAP[i])) * (1 - hz) + 0.5 * hz;
      c0 = pwr(0, g); c1 = pwr(1, g); c2 = pwr(2, g);
    } else {
      const hg = H[i] - 0.15 * t;
      let hx = ((H[xr] < gapH ? hg : H[xr]) - (H[xl] < gapH ? hg : H[xl])) / 2, hy = ((H[yd] < gapH ? hg : H[yd]) - (H[yu] < gapH ? hg : H[yu])) / 2;
      const hm = Math.sqrt(hx * hx + hy * hy); if (hm > 1.6) { hx *= 1.6 / hm; hy *= 1.6 / hm; }
      const nn = 1 / Math.sqrt(hx * hx + hy * hy + 1), nx = -hx * nn, ny = -hy * nn, nz = nn;
      const ndl = nx * Lx + ny * Ly + nz * Lz, diff = Math.max(0, (ndl + 0.3) / 1.3);
      const tq = DR[i] ? hy : hx, tl = 1 / Math.sqrt(1 + tq * tq), tx = DR[i] ? 0 : tl, ty = DR[i] ? tl : 0, tz = tq * tl;
      const th = tx * Hx + ty * Hy + tz * Hz, sinTH = Math.sqrt(Math.max(0, 1 - th * th));
      const ao = AO[i] * (1 - P.crev * Math.min(1, 2 * CR[i])), al = AL[i], hu = HU[DR[i]][TH[i] - DR[i] * T];
      const s2 = sinTH * sinTH, s4 = s2 * s2, sp = sheen * s4 * s4 * ao * Math.max(0, Math.min(1, ndl * 1.5 + 0.3));
      const lit = 1.05 * diff * al * ao, amb = 0.26 * al * ao, sct = (P.scat || 0) * (0.3 + diff) * ao * al;
      c0 = hu[0] * pwr(0, amb * cool[0] + lit) + sp + sct; c1 = hu[1] * pwr(1, amb * cool[1] + lit) + sp + sct; c2 = hu[2] * pwr(2, amb * cool[2] + lit) + sp + sct * 1.04;
    }
    d[i * 4] = out(c0); d[i * 4 + 1] = out(c1); d[i * 4 + 2] = out(c2); d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
