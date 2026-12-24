/* Typegen app: design mode: one endless canvas of layers, drawn on with every brush and tool, no glyph frame.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   The Layers panel is app-layers.js; pictures, GIFs and videos (dropping, decoding, storing) are app-media.js.
*/
'use strict';

/* ---------------- design mode ---------------- */
// font.design = { layers (bottom first), active }: no frame, no metrics guides and no edges, pan and zoom anywhere and
// draw. While this mode is on G() is the active ink layer (designInk, app.js), so every brush and tool works on it
// unchanged; the pixel tools (pencil, rectangle, fill) belong to the font and are swapped for the brush, as in lettering
// mode. Media layers are moved and resized with the Move tool. designing(), newDesign(), newInkLayer() and designInk()
// live in app.js (G() and newFont() need them while the app files load).

let designCache = new WeakMap();        // ink layer -> { cs, p }: its contours and their Path2D
let designSel = null;
// design-mode view settings, kept in this browser: rulers, snapping, guides, focus artboards (ui.boardFocus, ui.rulers, ui.snap, ui.snapGrid, ui.showGuides, ui.lockGuides)
const DESIGN_UI_KEY = 'typegen.designui.v1';
// what snapping looks for, each on or off (View menu): guides and layout grids, other layers' edges and centres, artboards,
// anchor and end points of drawings, text baselines; labels: the name of what was met, written beside the pointer
const SNAP_KINDS = [['guides', 'Guides and layout grids'], ['layers', 'Layer edges and centres'], ['boards', 'Artboards'], ['points', 'Anchor and end points'], ['baselines', 'Text baselines']];
function snapToClean(o) { const out = {}; for (const [k] of SNAP_KINDS) out[k] = !(o && o[k] === false); out.labels = !(o && o.labels === false); return out; }
try { const o = JSON.parse(localStorage.getItem(DESIGN_UI_KEY)) || {}; ui.rulers = o.rulers !== false; ui.snap = o.snap !== false; ui.textBar = o.textBar !== false; ui.frameGrid = !!o.frameGrid; ui.snapGrid = !!o.snapGrid; ui.showGuides = o.showGuides !== false; ui.lockGuides = !!o.lockGuides; ui.boardFocus = !!o.boardFocus; ui.snapTo = snapToClean(o.snapTo); } catch (e) { ui.snapTo = snapToClean(null); ui.rulers = true; ui.snap = true; ui.textBar = true; ui.frameGrid = false; ui.snapGrid = false; ui.showGuides = true; ui.lockGuides = false; ui.boardFocus = false; }
function setDesignUI(o) {
  Object.assign(ui, o);
  try { localStorage.setItem(DESIGN_UI_KEY, JSON.stringify({ rulers: ui.rulers, snap: ui.snap, textBar: ui.textBar, frameGrid: !!ui.frameGrid, snapGrid: !!ui.snapGrid, showGuides: ui.showGuides !== false, lockGuides: !!ui.lockGuides, boardFocus: !!ui.boardFocus, snapTo: ui.snapTo })); } catch (e) { /* storage off */ }
  draw();
}                   // id of the media layer selected (Move tool or the Layers panel), or null
const layerById = id => font.design.layers.find(l => l.id === id) || null;
// pictures and text are box layers: one box (x, y, w, h), moved and resized with the Move tool
const isBox = l => !!KINDS[l.kind] && KINDS[l.kind].box;
const boxOf = l => { if (l.kind !== 'text') return { x: l.x, y: l.y, w: l.w, h: l.h }; const t = textLayout(l); return { x: l.x, y: l.y, w: t.w, h: t.h }; };
// what a Move-tool press can take at p: a locked layer is not there for it (the press goes to what is under it)
const moveStack = p => pickStack(p).filter(l => !l.locked);
const selMedia = () => { const l = designSel && layerById(designSel); return l && isBox(l) ? l : null; };
// Turned and slanted boxes (pictures and text): rot (degrees, clockwise), skx / sky (slant along x / y, degrees), about the
// box's centre. The box itself (x, y, w, h) stays upright; drawing, hit tests and handles go through this matrix.
const tfOn = l => !!(l.rot || l.skx || l.sky);
function tfMat(l) {                     // [a, b, c, d]: x' = a x + c y, y' = b x + d y (canvas transform order)
  const r = (l.rot || 0) * Math.PI / 180, co = Math.cos(r), si = Math.sin(r), tx = Math.tan((l.skx || 0) * Math.PI / 180), ty = Math.tan((l.sky || 0) * Math.PI / 180);
  return [co - si * ty, si + co * ty, co * tx - si, si * tx + co];
}
const tfCentre = l => { const b = boxOf(l); return [b.x + b.w / 2, b.y + b.h / 2]; };
// a point of the upright box -> where it is on the canvas; and back. c: the centre to turn about (the box's own by default)
function tfPoint(l, x, y, c = tfCentre(l)) { if (!tfOn(l)) return [x, y]; const m = tfMat(l), dx = x - c[0], dy = y - c[1]; return [c[0] + m[0] * dx + m[2] * dy, c[1] + m[1] * dx + m[3] * dy]; }
function tfBack(l, x, y, c = tfCentre(l)) {
  if (!tfOn(l)) return [x, y];
  const m = tfMat(l), det = m[0] * m[3] - m[2] * m[1] || 1e-9, dx = x - c[0], dy = y - c[1];
  return [c[0] + (m[3] * dx - m[2] * dy) / det, c[1] + (-m[1] * dx + m[0] * dy) / det];
}
// Free distort and perspective: warp is 8 numbers, how far each corner (top-left, top-right, bottom-right, bottom-left)
// is pulled from the upright box's corner, in the box's own frame (before the turn). The picture is drawn through the
// four corners as a mesh of small triangles (paintWarped), each placed by the perspective mapping of the unit square.
const warpOf = l => (Array.isArray(l.warp) && l.warp.length === 8 ? l.warp : null);
function boxQuad(l) { const b = boxOf(l), w = warpOf(l) || [0, 0, 0, 0, 0, 0, 0, 0]; return [[b.x + w[0], b.y + w[1]], [b.x + b.w + w[2], b.y + w[3]], [b.x + b.w + w[4], b.y + b.h + w[5]], [b.x + w[6], b.y + b.h + w[7]]]; }
// the four corners where they are on the canvas (units); a warped layer's are its warp grid's corners
const worldQuad = l => { if (typeof meshOf === 'function' && meshOf(l)) { const f = boxMap(l); if (f) return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const b = f(u, v); return tfPoint(l, b[0], b[1]); }); } return boxQuad(l).map(q => tfPoint(l, q[0], q[1])); };
// its outline on the canvas: the four corners, or the warped edges (app-transform.js)
const worldOutline = l => (typeof meshOf === 'function' && meshOf(l) ? meshOutline(l) : worldQuad(l));
const inOutline = (l, x, y) => inQuad(worldOutline(l), x, y);
function quadBounds(l) { const q = worldOutline(l), xs = q.map(p => p[0]), ys = q.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
function inQuad(q, x, y) {
  let inside = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [xi, yi] = q[i], [xj, yj] = q[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside; }
  return inside;
}
// the unit square (u, v) -> the quad, as a perspective mapping (Heckbert). null: the corners are in a line
function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(den) < 1e-9) return null;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  const f = (u, v) => { const k = g * u + h * v + 1; return [(a * u + b * v + x0) / k, (d * u + e * v + y0) / k]; };
  f.H = [a, b, x0, d, e, y0, g, h];      // (the 3 × 3 matrix, its last entry 1: quadInverse in app-transform.js inverts it)
  return f;
}
const designEmpty = () => !(font.design.boards || []).length && font.design.layers.every(l => l.kind === 'ink' && isEmpty(l));

// The path of a drawing while a stroke of it is in hand: the outlines at its start that are the ones of the last paint (the
// finished strokes, most often all but one) are kept as a path, and only the rest is read from its text again
const DRAG_PATH = new WeakMap();
function dragPath(l, cs) {
  const k = DRAG_PATH.get(l);
  let n = 0;
  if (k) while (n < k.cs.length && k.cs[n] === cs[n]) n++;
  if (!k || n < 60) { DRAG_PATH.set(l, { cs, p: null }); return new Path2D(toD(cs)); }
  if (!k.p || n < k.cs.length) { k.cs = cs.slice(0, n); k.p = new Path2D(toD(k.cs)); }
  const p = new Path2D(k.p);
  p.addPath(new Path2D(toD(cs.slice(n))));
  return p;
}
function layerPath(l) {
  let e = designCache.get(l);
  if (!e) {
    // (a contour with a NaN in it is dropped, as in gpath: one bad number blanks every outline after it)
    const cs = buildContours(l).filter(goodContour);
    e = { cs, p: drag ? dragPath(l, cs) : new Path2D(toD(cs)) };
    if (!drag) { designCache.set(l, e); DRAG_PATH.delete(l); }    // (mid-drag contours are the quick kind: never kept)
  }
  return e;
}
// The box of the curves themselves where their handles stand well out of it (an outline drawn with the Pen: its frame, its size and
// what it is aligned by were those of the handles); a brush's fine curves keep the quick box, a hair larger
function curveBox(cs, q) {
  const b = [Infinity, Infinity, -Infinity, -Infinity], put = (k, v) => { if (v < b[k]) b[k] = v; if (v > b[k + 2]) b[k + 2] = v; };
  for (const c of cs) {
    let p = null;
    for (const s of c) {
      const n = s.length;
      if (n < 3) continue;
      const z = [s[n - 2], s[n - 1]];
      put(0, z[0]); put(1, z[1]);
      if (n === 7 && p) for (const k of [0, 1]) {      // a cubic: where it turns back along x or y
        const a = p[k], h1 = s[1 + k], h2 = s[3 + k], d = z[k];
        if (h1 >= b[k] && h1 <= b[k + 2] && h2 >= b[k] && h2 <= b[k + 2]) continue;
        const A = -a + 3 * h1 - 3 * h2 + d, B = 2 * (a - 2 * h1 + h2), C = h1 - a, at = t => { if (t > 0 && t < 1) { const u = 1 - t; put(k, u * u * u * a + 3 * u * u * t * h1 + 3 * u * t * t * h2 + t * t * t * d); } };
        if (Math.abs(A) < 1e-12) { if (B) at(-C / B); } else { const D = B * B - 4 * A * C; if (D >= 0) { const r = Math.sqrt(D); at((-B + r) / (2 * A)); at((-B - r) / (2 * A)); } }
      } else if (n !== 3 && n !== 7) return q;      // (another kind of curve: the quick box)
      p = z;
    }
  }
  return b.some((v, i) => Math.abs(v - q[i]) > 0.1) ? b : q;
}
// a drawing's box as it is framed, measured and aligned (inkBounds: what is painted from, never too small)
function inkFrame(l) {
  const q = inkBounds(l), e = layerPath(l);
  if (!q || q !== e.bb) return q;
  if (!e.xb || e.xb.q !== q) e.xb = { q, b: curveBox(e.cs, q) };
  return e.xb.b;
}
// [x0, y0, x1, y1] round a drawing layer's ink (curve handles included, so never too small), or null when empty.
// Kept with its contours, so it is worked out once per change, not once per frame.
function pathBox(e) {
  if (e.bb === undefined) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of e.cs) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) {
      const x = s[i], y = s[i + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    e.bb = x0 <= x1 ? [x0, y0, x1, y1] : null;
  }
  return e.bb;
}
function inkBounds(l) {
  const e = layerPath(l);
  pathBox(e);
  if (tzOn(l)) { const t = tzShownBounds(l); if (t) return e.bb ? [Math.min(e.bb[0], t[0]), Math.min(e.bb[1], t[1]), Math.max(e.bb[2], t[2]), Math.max(e.bb[3], t[3])] : t; }      // (a Tatreez piece: its cells, and the Stitched look's cloth round them, app-tatreez.js)
  if (wildLookOn(l)) { const w = wildLookBounds(l); if (w) return e.bb ? [Math.min(e.bb[0], w[0]), Math.min(e.bb[1], w[1]), Math.max(e.bb[2], w[2]), Math.max(e.bb[3], w[3])] : w; }      // (the Wildstyle look reaches past the strokes: spikes, rim, block)
  return e.bb;
}

/* ----- many layers: only what is on screen is painted ----- */
// Photoshop slows down with many layers because it composites, thumbnails and keeps history for all of them. Here a
// layer whose bounds (plus what it paints outside them: shadow, outline, blur, a material's rim, a text panel) lie
// outside the view is skipped, so a canvas of thousands of layers costs only what is in view.
function layerReach(l) {
  let r = 0;
  if (l.fx) r += Math.max(TGLayerFx.reach(l.fx.element), TGLayerFx.reach(l.fx.layer)) * 2 + fxStackReach(l);      // (Layer Style: shadows, glows, strokes; the stack's passes add up)
  if (l.adj && !l.adj.off && l.adj.blur > 0) r += l.adj.blur * 3;
  if (l.material && l.material.type !== 'none') r += 2;
  if (l.stroke) r += strokeReach(l);
  return r;
}
// the part of canvas c that is visible, in units, or null when it cannot be told (a turned transform)
function visibleRect(c) {
  const t = c.getTransform();
  if (t.b || t.c || !t.a || !t.d) return null;
  return [-t.e / t.a, -t.f / t.d, (c.canvas.width - t.e) / t.a, (c.canvas.height - t.f) / t.d];
}
function layerInView(l, vr) {
  if (!isBox(l) && !designCache.has(l)) return true;      // (ink not worked out yet, e.g. the stroke being drawn: paintLayer builds it once)
  // (plain upright text: its last layout's size, without working out the layout's key again - a changed size shows
  // when it is next painted, and the padding below allows for twice the box)
  const tl = l.kind === 'text' && !tfOn(l) && !warpOf(l) && !(typeof meshOf === 'function' && meshOf(l)) ? textCache.get(l) : null;
  const bb = tl ? [l.x, l.y, l.x + tl.w, l.y + tl.h] : isBox(l) ? quadBounds(l) : inkBounds(l);
  if (!bb) return false;                                   // (an empty drawing layer paints nothing)
  let pad = layerReach(l);
  pad += kindHook(l, 'pad', bb);
  return bb[2] + pad >= vr[0] && bb[0] - pad <= vr[2] && bb[3] + pad >= vr[1] && bb[1] - pad <= vr[3];
}

// Undo and redo load the drawing anew, so every layer is a new object and its ink would be built again by the brush
// engine: slow with many layers. A drawing layer whose saved form, brushes, style and metrics are unchanged keeps its
// worked-out ink instead (designKeep before the load, designReuse after it).
const inkJSON = l => JSON.stringify(l, (k, v) => (k[0] === '_' ? undefined : v));
// What a drawing layer's ink is made from, as the project loader would read it back (cleanStrokes / cleanPaths), so a
// layer still in the hand and the same layer after a load give the same key. The layer as it is does not: a stroke
// carries run-time fields (dk, its place in the seed deck, written when it is traced) and its own key order, so no
// layer ever matched and every undo traced every drawing layer again. The look (name, colour, effects) is not ink.
const inkKey = l => JSON.stringify([[...l.cells].sort(), cleanStrokes(l.strokes), cleanPaths(l.paths)], (k, v) => (k === 'sg' ? undefined : v));      // (groups of strokes don't change the ink)
// (brushes as the loader reads them back, rawBrush: a preset's note is not saved, and with it in the key the first undo
// of a new project matched nothing)
const inkWorld = () => JSON.stringify([font.style, font.brushes.map(rawBrush), font.metrics, font.locks]);
function designKeep() {
  if (!font.design) return null;
  const map = new Map(), made = new Map();
  for (const l of font.design.layers) {
    if (l.kind === 'ink') { const e = designCache.get(l); if (e) map.set(inkKey(l), e); }
    const m = matCache.get(l), g = growCache.get(l);
    if (m || g) made.set(l.id, { m, g });
  }
  return map.size || made.size ? { world: inkWorld(), map, made } : null;
}
// Its shaded material and grown parts go with it (seconds of chrome after every undo): both say what they were made from
// (matKeyOf, growKeyOf), so on a layer that did change they are not used.
function designReuse(keep) {
  if (!keep || !font.design || inkWorld() !== keep.world) return;
  for (const l of font.design.layers) {
    if (l.kind === 'ink') { const e = keep.map.get(inkKey(l)); if (e) designCache.set(l, e); }
    const o = keep.made.get(l.id);
    if (o && o.m) matCache.set(l, o.m);
    if (o && o.g) growCache.set(l, o.g);
  }
}
// all: every layer's ink is stale (a brush or the style changed), not just the layer being drawn on
/* ----- a drawing layer moved whole: its traced contours shifted, not traced again ----- */
// Blender moves an object by its matrix and keeps its evaluated mesh. A brush's outline mostly does not depend on where
// it is drawn, but some do (Snap snaps to the font's guides, a cell style to the grid), so each move is tested: a few of
// the layer's strokes (one per brush, up to INK_SHIFT_SAMPLE) are traced at the old place and the new one, and only when
// the new outline is the old one moved, to within INK_SHIFT_EPS, are the whole layer's contours shifted instead of every
// stroke being traced again (seconds for a big layer).
let inkMoved = null;      // { l, e }: what designChanged keeps for layer l instead of dropping it (endDrag sets it)
const INK_SHIFT_SAMPLE = 4, INK_SHIFT_EPS = 1e-6;
function inkShiftCs(cs, dx, dy) {      // contours moved by dx, dy; null when a segment is not plain points (M L C Q)
  const out = [];
  for (const c of cs) {
    const oc = [];
    if (c.fine) oc.fine = c.fine;      // (a stroke drawn zoomed in: toD)
    for (const s of c) {
      if (!'MLCQ'.includes(s[0]) || s.length % 2 !== 1) return null;
      const o = s.slice();
      for (let i = 1; i < o.length; i += 2) { o[i] += dx; o[i + 1] += dy; }
      oc.push(o);
    }
    out.push(oc);
  }
  return out;
}
function inkSameCs(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].length !== b[i].length) return false;
    for (let j = 0; j < a[i].length; j++) {
      const p = a[i][j], q = b[i][j];
      if (p.length !== q.length || p[0] !== q[0]) return false;
      for (let k = 1; k < p.length; k++) if (!(Math.abs(p[k] - q[k]) <= INK_SHIFT_EPS)) return false;
    }
  }
  return true;
}
// the layer's contours e (traced from base) moved by dx, dy, if its brushes draw the same wherever they are; else null
function inkShifted(base, e, dx, dy) {
  if (!e || !e.cs || (!dx && !dy)) return null;
  const cs = inkShiftCs(e.cs, dx, dy);
  if (!cs) return null;
  const pick = [], seen = new Set();
  for (const st of base.strokes) { const k = st.brush + '|' + (st.sty || ''); if (!seen.has(k)) { seen.add(k); pick.push(st); } }
  for (let i = 0; pick.length < INK_SHIFT_SAMPLE && i < base.strokes.length; i += Math.max(1, Math.floor(base.strokes.length / INK_SHIFT_SAMPLE))) if (!pick.includes(base.strokes[i])) pick.push(base.strokes[i]);
  if (pick.length > INK_SHIFT_SAMPLE * 2) return null;      // (many brushes: the test would cost what it saves)
  const at = (ox, oy) => buildContours({ cells: new Set(), paths: [], strokes: pick.slice(0, INK_SHIFT_SAMPLE * 2).map(st => ({ ...st, pts: st.pts.map((v, i) => v + (i % 2 ? oy : ox)), raw: st.raw && st.raw.map(r => Array.isArray(r) ? r.map((v, i) => i === 0 ? v + ox : i === 1 ? v + oy : v) : r) })) }, { quick: false });
  if (!inkSameCs(inkShiftCs(at(0, 0), dx, dy), at(dx, dy))) return null;
  return { cs, p: new Path2D(toD(cs)) };
}
function designChanged(save = true, all = false) {
  if (all) designCache = new WeakMap(); else designCache.delete(designInk());
  if (inkMoved) { if (!all && inkMoved.l === designInk()) designCache.set(inkMoved.l, inkMoved.e); inkMoved = null; }      // (moved whole: inkShifted)
  if (drag) { if (save) saveDirty = true; drawSoon(); return; }     // mid-drag: paint at the next frame, save when the pen lifts
  if (typeof adoptLayers === 'function') adoptLayers();      // (a stroke may have put a layer on an artboard or off one)
  draw();
  layersSoon();
  if (save) scheduleSave();
}

// [x0, y0, x1, y1] round every visible layer, in units, or null when the canvas is empty
function designBox() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (ax, ay, bx, by) => { if (ax < x0) x0 = ax; if (ay < y0) y0 = ay; if (bx > x1) x1 = bx; if (by > y1) y1 = by; };
  for (const b of font.design.boards || []) add(b.x, b.y, b.x + b.w, b.y + b.h);      // (artboards count as drawing: Fit shows them)
  for (const l of font.design.layers) {
    if (!l.visible) continue;
    if (isBox(l)) { const b = quadBounds(l); add(b[0], b[1], b[2], b[3]); continue; }      // (as it sits on the canvas: turned, slanted, distorted)
    const b = inkBounds(l);
    if (b) add(b[0], b[1], b[2], b[3]);
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

// Fit: the whole drawing in view; an empty canvas puts its origin in the middle at 100%.
function fitDesign() {
  const b = designBox(), ins = insets(), aw = cw - ins.l - ins.r, ah = chh - ins.t - ins.b;
  view.user = false;
  if (!b) {
    view.z = Z100;
    view.x = Math.round(ins.l + aw / 2); view.y = Math.round(ins.t + ah / 2);
  } else {
    const w = Math.max(b[2] - b[0], 1), h = Math.max(b[3] - b[1], 1);
    view.z = clamp(Math.min((aw - 160) / w, (ah - 160) / h), DESIGN_ZOOM_MIN, 70);
    view.x = Math.round(ins.l + aw / 2 - (b[0] + b[2]) / 2 * view.z);
    view.y = Math.round(ins.t + ah / 2 - (b[1] + b[3]) / 2 * view.z);
  }
  syncZoom();
}

/* ----- the endless background: paper, a grid that keeps its spacing on screen at any zoom, the origin ----- */
// The grid: minor lines 1 unit apart, doubled or halved to stay 10-40 px apart on screen; every 8th is a major line.
// (inside an artboard only with View > Grid inside artboards: a board shows what it exports)
function designGrid(c, dark) {
  const z = view.z;
  let step = 1;
  while (step * z < 10) step *= 2;
  while (step > 1 / 16 && step * z >= 40) step /= 2;
  const lines = (every, color) => {
    const s = step * every, x0 = Math.floor(-view.x / z / s) * s, y0 = Math.floor(-view.y / z / s) * s;
    c.beginPath();
    for (let u = x0; view.x + u * z <= cw; u += s) { const x = Math.round(view.x + u * z) + 0.5; c.moveTo(x, 0); c.lineTo(x, chh); }
    for (let u = y0; view.y + u * z <= chh; u += s) { const y = Math.round(view.y + u * z) + 0.5; c.moveTo(0, y); c.lineTo(cw, y); }
    c.strokeStyle = color;
    c.lineWidth = 1;
    c.stroke();
  };
  lines(1, dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.055)');
  lines(8, dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.11)');
}
// Painted into bgCvs (app-canvas.js) when the view changes, like the font frame's background.
// a checkerboard: what the PNG export leaves empty (under the clip that is set)
function designChecker(c) {
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, cw, chh);
  c.fillStyle = '#e9e9e9';
  for (let y = 0, r = 0; y < chh; y += 10, r++) for (let x = r % 2 * 10; x < cw; x += 20) c.fillRect(x, y, 10, 10);
}
function paintDesignBackground() {
  const z = view.z, bg = font.design.bg || '#ffffff', boards = font.design.boards || [], key = ['design', cv.width, cv.height, dpr, cw, chh, view.x, view.y, z, ui.showGrid, ui.frameGrid, !!ui.boardFocus, bg, JSON.stringify(boards)].join('|');
  if (key !== bgKey) {
    bgKey = key; bgTrace = ui.traceImg;
    if (bgCvs.width !== cv.width || bgCvs.height !== cv.height) { bgCvs.width = cv.width; bgCvs.height = cv.height; }
    const c = bgCtx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, bgCvs.width, bgCvs.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (bg === 'transparent') designChecker(c); else { c.fillStyle = bg; c.fillRect(0, 0, cw, chh); }
    const dark = bg !== 'transparent' && (parseInt(bg.slice(1, 3), 16) * 0.3 + parseInt(bg.slice(3, 5), 16) * 0.59 + parseInt(bg.slice(5, 7), 16) * 0.11) < 128;
    if (boards.length && typeof boardsBackground === 'function') boardsBackground(c, dark);      // artboards (app-boards.js): white sheets on the canvas
    else if (ui.showGrid) designGrid(c, dark);
    // the origin: where a new canvas starts
    const ox = Math.round(view.x) + 0.5, oy = Math.round(view.y) + 0.5;
    c.beginPath();
    c.moveTo(ox - 8, oy); c.lineTo(ox + 8, oy); c.moveTo(ox, oy - 8); c.lineTo(ox, oy + 8);
    c.strokeStyle = 'rgba(13,153,255,0.5)';
    c.stroke();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (bgCvs.width && bgCvs.height) ctx.drawImage(bgCvs, 0, 0);      // (a canvas of no size yet, at boot in a hidden window, cannot be copied)
  designPen();
}
function designPen() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.font = '11px Inter, "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
}

/* ----- a layer's look: colour, blend, clipping, shadow, outline, adjustments, flip ----- */
// Photoshop's, in its order and its groups (null: a line between two)
const BLENDS = [['source-over', 'Normal'], ['dissolve', 'Dissolve'], null,
  ['darken', 'Darken'], ['multiply', 'Multiply'], ['color-burn', 'Colour burn'], ['linear-burn', 'Linear burn'], ['darker-color', 'Darker colour'], null,
  ['lighten', 'Lighten'], ['screen', 'Screen'], ['color-dodge', 'Colour dodge'], ['linear-dodge', 'Linear dodge (add)'], ['lighter-color', 'Lighter colour'], null,
  ['overlay', 'Overlay'], ['soft-light', 'Soft light'], ['hard-light', 'Hard light'], ['vivid-light', 'Vivid light'], ['linear-light', 'Linear light'], ['pin-light', 'Pin light'], ['hard-mix', 'Hard mix'], null,
  ['difference', 'Difference'], ['exclusion', 'Exclusion'], ['subtract', 'Subtract'], ['divide', 'Divide'], null,
  ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Colour'], ['luminosity', 'Luminosity']];
const SHADOW_DEF = { on: false, color: '#000000', opacity: 0.35, blur: 0.5, x: 0.2, y: 0.3 };
const OUTLINE_DEF = { on: false, color: '#0d99ff', width: 0.3 };
const ADJ_DEF = { brightness: 100, contrast: 100, saturate: 100, hue: 0, blur: 0, grayscale: 0, invert: 0 };
// The layer's first Drop Shadow and first Stroke (Layer Style, layer scope) in the old shape the canvas code draws:
// shadow { on, color, opacity, blur, x, y } (x, y: where it falls, units), outline { on, color, width }.
const fxShadowXY = s => { const a = s.angle * Math.PI / 180; return [-Math.cos(a) * s.distance, Math.sin(a) * s.distance]; };
function fxSetShadowXY(s, x, y) { s.distance = Math.hypot(x, y); s.angle = Math.atan2(y, -x) * 180 / Math.PI; s.global = false; }
function layerShadow(l) {
  const s = fxFirst(l, 'dropShadow');
  if (!s) return { ...SHADOW_DEF };
  const [x, y] = fxShadowXY(s);
  return { on: s.on !== false, color: s.color, opacity: s.opacity, blur: s.size, x, y };
}
function layerOutline(l) {
  const s = fxFirst(l, 'stroke');
  return s ? { on: s.on !== false, color: s.color, width: s.size } : { ...OUTLINE_DEF };
}
const layerAdj = l => ({ ...ADJ_DEF, ...l.adj });
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
// the canvas filter for a layer's adjustments; k = device pixels per unit (blur is given in units)
function filterOf(l, k) {
  if (!l.adj || l.adj.off) return 'none';
  const a = layerAdj(l), f = [];
  if (a.brightness !== 100) f.push(`brightness(${a.brightness}%)`);
  if (a.contrast !== 100) f.push(`contrast(${a.contrast}%)`);
  if (a.saturate !== 100) f.push(`saturate(${a.saturate}%)`);
  if (a.hue) f.push(`hue-rotate(${a.hue}deg)`);
  if (a.grayscale) f.push(`grayscale(${a.grayscale}%)`);
  if (a.invert) f.push(`invert(${a.invert}%)`);
  if (a.blur > 0) f.push(`blur(${(a.blur * k).toFixed(2)}px)`);
  return f.length ? f.join(' ') : 'none';
}
// One layer with its opacity, adjustments, shadow, outline and flip (not its blend: the caller sets that). c is in units.
// plain: only the layer's own picture, upright (no opacity, adjustments, shadow, turn or distortion): the texture for paintWarped
// Layer Style (app-fx.js): fxNoFx while a layer is painted plain for the style renderer (no opacity, shadow or outline: the
// renderer and fxPaint apply them); fxScope: the style scopes paintLayer applies (a clip group's base: element only).
let fxNoFx = false, fxScope = null;
/* ----- a layer carried by the Move tool: its styles and modifiers are not worked out again on every step ----- */
// Blender moves an object by changing its matrix: its modifiers are not evaluated again. Here a layer moved whole (the Move
// tool's plain drag of a box layer, or of a drawing layer) shows its Layer Style result from the drag's first paint, slid by
// how far it has gone; the exact result is worked out when the pen lifts (the drag is over, so its key is new). Not for a
// layer whose look depends on where it is: on a photo's surface (plane), behind a subject, cut by another layer.
let fxGrab = null, FX_MOVE = null;      // FX_MOVE: { d: the drag, id, sc: scopes, off: [dx, dy] then, m: the turn and zoom then, e: the entry }
// the drag in hand, if it carries one layer whole: { id, off: [dx, dy] units moved so far }, else null
function fxMoveOf(d) {
  if (!d || !designing()) return null;
  if (d.k === 'media') return d.corner < 0 && !d.turn && !d.mesh && !d.skew && !d.distort && !d.typing ? { id: d.id, off: [(layerById(d.id) || d.r0).x - d.r0.x, (layerById(d.id) || d.r0).y - d.r0.y] } : null;
  if (d.k === 'move') return { id: font.design.active, off: d.off || [0, 0] };
  return null;
}
const fxMoveFixed = l => l.plane || l.occlude || (l.behind && l.behind.on);
// paint l's styles through the drag's first result, if it can: true when painted
function fxMovePaint(c, l, forExport, scopes, paint) {
  const mv = !forExport && c.canvas === cv && !fxScope && typeof drag !== 'undefined' && fxMoveOf(drag);
  if (!mv || mv.id !== l.id || fxMoveFixed(l)) return paint();
  const t = c.getTransform(), m = [t.a, t.b, t.c, t.d].join(','), sc = scopes.join('+'), g = FX_MOVE;
  if (g && g.d === drag && g.id === l.id && g.sc === sc && g.m === m) {
    if (g.e.cv) {
      const ox = mv.off[0] - g.off[0], oy = mv.off[1] - g.off[1];
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha *= l.opacity; c.imageSmoothingEnabled = true;
      c.drawImage(g.e.cv, t.e + g.e.x + t.a * ox + t.c * oy, t.f + g.e.y + t.b * ox + t.d * oy, g.e.w, g.e.h); c.restore();
    }
    return false;
  }
  let e = null;
  fxGrab = x => { e = x; };
  let moving;
  try { moving = paint(); } finally { fxGrab = null; }
  FX_MOVE = e && !moving ? { d: drag, id: l.id, sc, off: mv.off.slice(), m, e } : null;      // (a playing video keeps being worked out)
  return moving;
}
// A layer painted in several parts, one over the other (its outline and its fill, a text's echo or background),
// fades and blends as one thing, as a group in an SVG does: painted whole first, else the outline showed through the fill
const inParts = l => l.kind === 'wild' || ((l.kind === 'ink' || l.kind === 'text' || l.kind === 'shape' || l.kind === 'vec') && layerOutline(l).on) || (l.kind === 'text' ? !!(l.echoN || (l.bg && l.bg.on)) : l.kind === 'ink' ? wildLookOn(l) : (l.kind === 'shape' || l.kind === 'vec') && strokeOn(l));
let wholeOf = null;                     // (the layer being painted whole: its opacity comes after)
function paintLayer(c, l, forExport, plain) {
  if (l.plane && !l.depthOff && typeof planeSync === 'function') planeSync(l);      // (laid on a photo's surface: its corners follow the surface, app-depthfx.js)
  if (!plain && !fxNoFx && fxWants(l, fxScope || ['typeface', 'element', 'layer'])) {
    const scopes = fxScope || ['typeface', 'element', 'layer'];
    return fxMovePaint(c, l, forExport, scopes, () => fxPaint(c, l, forExport, scopes, g => { const was = fxNoFx; fxNoFx = true; try { return paintLayer(g, l, forExport); } finally { fxNoFx = was; } }, l.opacity));
  }
  if (!plain && l.userMask && lmInside !== l && maskOn(l)) return lmPaint(c, l, forExport);      // (its layer mask: app-layermask.js)
  if (!plain && l.behind && l.behind.on && !l.depthOff && typeof behindPaint === 'function') { const r = behindPaint(c, l, g => paintLayer(g, l, forExport), forExport); if (r !== undefined) return r; }      // (behind a photo's nearer part, app-depthfx.js)
  const t = c.getTransform(), k = Math.hypot(t.a, t.b);         // device pixels per unit (shadows and filters work in device pixels)
  if (!plain && isBox(l) && ((warpOf(l) && !(l.plane && l.depthOff)) || meshOf(l))) {      // (Depth effects off: a layer on a surface lies flat)
 const done = paintWarped(c, l, forExport, k); if (done) return done.moving; }
  if (!plain && !fxNoFx && wholeOf !== l && (l.opacity < 1 || !/^source-/.test(c.globalCompositeOperation)) && inParts(l)) {
    const S = scratchFor(c, 8), was = wholeOf;
    wholeOf = l;
    let moving = false;
    try { moving = paintLayer(S, l, forExport); } finally { wholeOf = was; }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha *= l.opacity; c.drawImage(S.canvas, 0, 0); c.restore();
    return moving;
  }
  c.save();
  if (!plain && !fxNoFx && wholeOf !== l) c.globalAlpha *= l.opacity;
  if (!plain && isBox(l) && tfOn(l)) { const [cx, cy] = tfCentre(l), m = tfMat(l); c.translate(cx, cy); c.transform(m[0], m[1], m[2], m[3], 0, 0); c.translate(-cx, -cy); }      // turned / slanted about its centre
  const f = plain ? 'none' : filterOf(l, k);
  if (f !== 'none') c.filter = f;
  const noLayerFx = plain || fxNoFx || (fxScope && !fxScope.includes('layer'));      // (a clip group's base: its layer styles go over the whole group, not here too)
  const sh = noLayerFx ? { on: false } : layerShadow(l), shadowOn = () => { c.shadowColor = rgba(sh.color, sh.opacity); c.shadowBlur = sh.blur * k; c.shadowOffsetX = sh.x * k; c.shadowOffsetY = sh.y * k; };
  const shadowOff = () => { c.shadowColor = 'transparent'; };
  let moving = false;
  moving = !!kindHook(l, 'paint', c, { forExport, k, noLayerFx, sh, shadowOn, shadowOff });      // (each kind paints itself: app-kinds.js)
  c.restore();
  return moving;
}
defineKind('ink', {
  paint(l, c, { noLayerFx, sh, shadowOn, shadowOff }) {
    if (drag && drag.k === 'board' && drag.inkOff && l.board === drag.id) c.translate(drag.inkOff[0], drag.inkOff[1]);      // (its artboard is being moved: shifted for real when the pen lifts)
    if (drag && drag.k === 'multi' && drag.inkIds.has(l.id)) c.translate(drag.off[0], drag.off[1]);      // (one of several layers being moved together: app-multisel.js)
    if (drag && drag.k === 'move' && drag.off && l.id === font.design.active) c.translate(drag.off[0], drag.off[1]);      // (moved with the Move tool: the same)
    if (tzOn(l)) tzPaint(c, l);      // (a Tatreez piece: the Chart look, cell by cell in its threads, app-tatreez.js)
    else if (wildLookOn(l)) wildLookPaint(c, l);      // (the Wildstyle look: painted shard by shard like a real piece, app-wild.js)
    else {
    const p = layerPath(l).p, ol = noLayerFx ? { on: false } : layerOutline(l), gr = growResult(l);      // (gr: grown parts, app-growth.js)
    if (sh.on) shadowOn();
    if (ol.on) {                        // the outline sits outside the ink: a stroke twice as wide, then the ink on top
      c.lineWidth = ol.width * 2; c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = ol.color;
      c.stroke(p);
      if (gr && gr.add) { c.stroke(gr.add); if (gr.cut) c.stroke(gr.cut); }
      shadowOff();                      // (one shadow, under the outline)
    }
    const mi = matImage(l);
    if (mi) paintMat(c, mi);
    else { c.fillStyle = l.color || '#111111'; growFill(c, gr, () => { c.fill(p, 'nonzero'); if (gr && gr.add) c.fill(gr.add, 'nonzero'); }); }
    }
  },
  count: 'drawing', fill: true,
  title: () => 'Drawing layer',
  status: l => { const n = l.strokes.length + l.paths.length; return `${l.name} · ${n} stroke${n === 1 ? '' : 's'}`; },
  rasterName: () => 'Drawing',
  svgPath: l => (matImage(l) ? null : tzOn(l) ? { get d() { return tzSvgD(l); }, rule: 'nonzero' } : { get d() { return toD(layerPath(l).cs); }, rule: 'nonzero' }),      // (a Tatreez piece: its cells, app-tatreez.js)
  thumb(l, g, k, d, row) { if (tzOn(l)) tzPaint(g, l); else { g.fillStyle = l.color || '#111111'; g.fill(layerPath(l).p, 'nonzero'); } return row._thumb; },
  shapeKey: l => 'i' + inkShapeKey(l),
  shapeFill: (l, g) => g.fill(tzOn(l) ? new Path2D(tzSvgD(l)) : layerPath(l).p, 'nonzero'),
  shapeBox(l) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of layerPath(l).cs) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); y0 = Math.min(y0, s[i + 1]); y1 = Math.max(y1, s[i + 1]); }
    return x0 <= x1 ? [x0, y0, x1, y1] : null;
  },
});
defineKind('adjust', { count: 'adjustment', title: l => 'Adjustment layer: ' + TGAdjust.TYPES[l.adjust.type].name, paint: () => false });      // (drawItems asks adjustPaint instead: app-adjust.js)
defineKind('unknown', { count: 'unknown', title: l => `A layer of a newer Typegen (${l.raw.kind}): kept, not shown`, paint: () => false });
const dprOf = c => c === ctx ? dpr : 1;
// A distorted picture or text. Its upright picture (the media frame, or the text painted on a canvas of its own) is the
// texture; it is laid through the four corners as a mesh of triangles, each an affine piece of the perspective mapping,
// onto a canvas of the target's size; that canvas then goes onto c in one piece, so opacity, adjustments and the shadow
// apply to the whole shape and not to each triangle. null: nothing to draw yet (the picture is still loading).
// the room round a bent or distorted text's box, across and down, for what it paints past it: m, and further for letters round
// a curve and for echoes; in perspective not past where the plane they lie on meets the horizon
function warpRoom(l, m) {
  const far = echoReach(l), more = textLayout(l).pad || 0, b = boxOf(l), q = squareToQuad(boxQuad(l)), P = meshOf(l) && meshPts(l);
  if (!q || !(more || far[0] || far[1])) return [m, m];
  const front = (u, v) => { const s = P ? patchAt(P, u, v, 0.25) : [u, v]; return q.H[6] * s[0] + q.H[7] * s[1] + 1 > 0.15; };
  for (let f = 1; f > 0.05; f *= 0.8) {
    const x = m + (more + far[0]) * f, y = m + (more + far[1]) * f, du = x / b.w, dv = y / b.h;
    if (front(-du, -dv) && front(1 + du, -dv) && front(-du, 1 + dv) && front(1 + du, 1 + dv)) return [x, y];
  }
  return [m, m];
}
// Is part of this picture evenly see-through (glass, a faded echo or background; not the soft edge of a letter)? The overlaps of
// paintWarped's triangles would show in it as a net of darker lines. Text says so by its settings; anything else is looked
// at (a picture file once: the other kinds draw into a canvas they may use again) through a small copy taken pixel for pixel: a see-through pixel with see-through ones all round it.
const seeThruTex = new WeakMap();
function warpSeeThru(l, tex, w, h) {
  if (l.kind === 'text') return !!(l.echoN && (l.echoFade == null ? 0.75 : l.echoFade) < 1) || !!(l.bg && l.bg.on && l.bg.opacity < 1);
  if (tex.videoWidth) return false;
  if (l.kind === 'media' && seeThruTex.has(tex)) return seeThruTex.get(tex);
  const k = Math.min(1, 256 / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const g = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false; g.drawImage(tex, 0, 0, W, H);
  let n = 0;
  try {
    const d = g.getImageData(0, 0, W, H).data, at = (x, y) => { const a = d[(y * W + x) * 4 + 3]; return a > 5 && a < 250; };
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (at(x, y) && at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1)) n++;
  } catch (err) {}
  seeThruTex.set(tex, n > 8);
  return n > 8;
}
let warpTex = document.createElement('canvas'), warpOut = document.createElement('canvas');      // (let: a smart object drawn inside a paint has its own, app-smart.js)
function paintWarped(c, l, forExport, k) {
  const b = boxOf(l), map = boxMap(l);      // (through the warp grid too, when it has one)
  if (!map) return null;
  let tex, tw, th, u0 = 0, v0 = 0, u1 = 1, v1 = 1, moving = false, fx = false, fy = false;
  const pic = kindHook(l, 'texture', k, forExport);
  if (pic !== undefined) {              // (undefined: text, painted upright here)
    if (!pic) return null;
    tex = pic.tex;
    tw = tex.videoWidth || tex.naturalWidth || tex.width; th = tex.videoHeight || tex.naturalHeight || tex.height;
    fx = !!l.flipX; fy = !!l.flipY; moving = !!pic.moving;
    if (pic.pad) { u0 = -pic.pad / b.w; u1 = 1 + pic.pad / b.w; v0 = -pic.pad / b.h; v1 = 1 + pic.pad / b.h; }      // (what it paints past its box: a shape's stroke)
  } else {
    const gr = growResult(l), gb = gr && gr.box, reach = gb ? Math.max(0, b.x - gb[0], gb[2] - b.x - b.w, b.y - gb[1], gb[3] - b.y - b.h) : 0;
    const m = textPad(l) + Math.max(0, reach + 0.05 - l.size * 0.15);      // room for an outline, for letters that overhang and for the background (app-transform.js), and for grown parts (app-growth.js)
    const [mx, my] = warpRoom(l, m);
    const ppu = Math.min(Math.max(k, 8) * 1.5, 3000 / Math.max(b.w + 2 * mx, b.h + 2 * my));
    tw = Math.max(2, Math.ceil((b.w + 2 * mx) * ppu)); th = Math.max(2, Math.ceil((b.h + 2 * my) * ppu));
    if (warpTex.width !== tw || warpTex.height !== th) { warpTex.width = tw; warpTex.height = th; }
    const g = warpTex.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, tw, th);
    g.setTransform(ppu, 0, 0, ppu, -(b.x - mx) * ppu, -(b.y - my) * ppu);
    paintLayer(g, l, forExport, true);
    tex = warpTex; u0 = -mx / b.w; u1 = 1 + mx / b.w; v0 = -my / b.h; v1 = 1 + my / b.h;
  }
  if (!tw || !th) return null;
  if (warpOut.width !== c.canvas.width || warpOut.height !== c.canvas.height) { warpOut.width = c.canvas.width; warpOut.height = c.canvas.height; }
  const g2 = warpOut.getContext('2d');
  g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, warpOut.width, warpOut.height);
  g2.setTransform(c.getTransform());
  const n0 = meshOf(l) ? 28 : 16, fine = (a, b) => (b - a > 3 ? Math.min(60, Math.ceil(n0 * (b - a) / 3)) : n0), M = fine(u0, u1), N = fine(v0, v1), P = [];
  // Each triangle's clip is grown by about a pixel, so no hairlines show between them. A see-through picture would be laid down
  // twice there: its triangles are cut to their edges and added up, the two halves of an edge's pixel making the whole.
  const thru = warpSeeThru(l, tex, tw, th), grow = thru ? 0 : 1.25 / k;
  if (thru) g2.globalCompositeOperation = 'lighter';
  for (let j = 0; j <= N; j++) for (let i = 0; i <= M; i++) {
    const q = map(u0 + (u1 - u0) * i / M, v0 + (v1 - v0) * j / N), w = tfPoint(l, q[0], q[1]);
    P.push({ x: w[0], y: w[1], sx: (fx ? 1 - i / M : i / M) * tw, sy: (fy ? 1 - j / N : j / N) * th });
  }
  const tri = (A, B, C) => {
    const d = (A.sx - C.sx) * (B.sy - C.sy) - (B.sx - C.sx) * (A.sy - C.sy);
    if (!d) return;
    const a = ((A.x - C.x) * (B.sy - C.sy) - (B.x - C.x) * (A.sy - C.sy)) / d, cc = ((B.x - C.x) * (A.sx - C.sx) - (A.x - C.x) * (B.sx - C.sx)) / d;
    const bq = ((A.y - C.y) * (B.sy - C.sy) - (B.y - C.y) * (A.sy - C.sy)) / d, dd = ((B.y - C.y) * (A.sx - C.sx) - (A.y - C.y) * (B.sx - C.sx)) / d;
    // each edge pushed out by `grow` along its own normal (not the corners away from the middle, which hardly moves the long
    // edges of a thin triangle and left faint seams); corners at the meeting of the pushed edges, capped for sharp ones
    const V = [A, B, C], sg = Math.sign((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)) || 1;
    const N = V.map((p, i) => { const q = V[(i + 1) % 3], dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1; return [dy / len * sg, -dx / len * sg]; });
    const out = i => { const n1 = N[(i + 2) % 3], n2 = N[i], f = grow / Math.max(1 + n1[0] * n2[0] + n1[1] * n2[1], 0.25); return [V[i].x + (n1[0] + n2[0]) * f, V[i].y + (n1[1] + n2[1]) * f]; };
    g2.save();
    g2.beginPath(); g2.moveTo(...out(0)); g2.lineTo(...out(1)); g2.lineTo(...out(2)); g2.closePath(); g2.clip();
    g2.transform(a, bq, cc, dd, C.x - a * C.sx - cc * C.sy, C.y - bq * C.sx - dd * C.sy);
    g2.drawImage(tex, 0, 0);
    g2.restore();
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) {
    const p00 = P[j * (M + 1) + i], p10 = P[j * (M + 1) + i + 1], p01 = P[(j + 1) * (M + 1) + i], p11 = P[(j + 1) * (M + 1) + i + 1];
    tri(p00, p10, p11); tri(p00, p11, p01);
  }
  g2.globalCompositeOperation = 'source-over';
  if (!l.depthOff && (l.occlude || (l.plane && l.plane.occlude)) && typeof occludeCut === 'function') occludeCut(g2, l);      // text on a surface, hidden where the photo is nearer (app-vision.js)
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (!fxNoFx) c.globalAlpha *= l.opacity;
  const f = filterOf(l, k);
  if (f !== 'none') c.filter = f;
  const sh = fxNoFx ? { on: false } : layerShadow(l);
  if (sh.on) { c.shadowColor = rgba(sh.color, sh.opacity); c.shadowBlur = sh.blur * k; c.shadowOffsetX = sh.x * k; c.shadowOffsetY = sh.y * k; }
  c.drawImage(warpOut, 0, 0);
  c.restore();
  return { moving };
}

/* ----- materials on ink and text layers (the Processor's Material, the Material window): material.js shading ----- */
// The layer's ink becomes an alpha mask at about screen resolution, shaded by TGMaterial.shade, kept per layer until its
// ink, its material or the zoom (by more than a quarter) changes. Rendered a moment after the last change, never mid-drag.
const matCache = new WeakMap(), matQueue = new Set(), objTokens = new WeakMap();
let matTimerD = 0, objTokenN = 0;
const tokenOf = o => { if (!objTokens.has(o)) objTokens.set(o, ++objTokenN); return objTokens.get(o); };
const matOn = l => kindHas(l, 'shapeKey') && l.material && l.material.type !== 'none' && !l.material.off;
const matKeyOf = l => (isBox(l) ? kindHook(l, 'shapeKey') : tokenOf(layerPath(l))) + '#' + JSON.stringify(l.material)
  + (growOn(l) ? '#g' + ((growResult(l) || {}).key || '') : '');      // (grown parts change the mask: app-growth.js)
// A file is not the screen: its materials are worked out at once, at its own resolution (matAt, ppu: pixels per unit). Drawn from the
// screen's picture, an export made while zoomed out was that small picture blown up, and one made right after a change had none.
let matFile = null;      // { ppu, made: Map(layer → its picture) } while a file is being drawn
function matAt(ppu, paint) {
  const was = matFile; matFile = { ppu, made: was && was.ppu === ppu ? was.made : new Map(), jobs: EXP && EXP.draws ? EXP.made : null };      // (jobs: a file under way keeps them from one drawing of it to the next: app-export.js)
  try { return paint(); } finally { matFile = was; }
}
function matImage(l) {
  if (!matOn(l)) return null;
  if (matFile) {
    const k = matKeyOf(l); let e = matFile.made.get(l);
    if (!e || e.key !== k) {
      const kept = matFile.jobs, id = kept && [matPpu(l, matFile.ppu), l.id, layerBox(l), k].join('|');
      e = (kept && kept.get(id)) || (kept && matShadeFull() ? null : renderLayerMat(l, matFile.ppu));
      if (!e) return null;                             // (being shaded: this drawing is only to see what it lacks)
      if (kept) kept.set(id, e);
      matFile.made.set(l, e);
    }
    return e.canvas ? e : null;
  }
  const want = Math.min(view.z * dpr, 90), key = matKeyOf(l), e = matCache.get(l);
  // (the wait starts when the layer joins the queue: asking again on every redraw, as a playing video's redraws do, must
  // not push the render back forever)
  if ((!e || e.key !== key || Math.abs(e.want - want) / want > 0.25) && !matQueue.has(l)) { matQueue.add(l); clearTimeout(matTimerD); matTimerD = setTimeout(runDesignMat, 80); }
  return e && e.key === key && e.canvas ? e : null;
}
function runDesignMat() {
  if (drag || fxView.on) { matTimerD = setTimeout(runDesignMat, 200); return; }      // (never mid-drag, nor while the view zooms or pans: app-fx.js)
  for (const l of matQueue) if (matOn(l)) matCache.set(l, renderLayerMat(l));
  matQueue.clear();
  draw();
}
// (padFor: 1.2 units for the old materials, more for a glow; grown parts are already inside layerBox)
const matPad = l => TGMaterial.padFor(l.material, 0) + (l.kind === 'text' ? textLayout(l).pad || 0 : 0);
function matPpu(l, want) {
  const b = layerBox(l);
  if (!b) return 0;
  const pad = matPad(l), wu = b[2] - b[0] + 2 * pad, hu = b[3] - b[1] + 2 * pad;
  return Math.min(want, Math.sqrt(5e6 / (wu * hu)), 16000 / Math.max(wu, hu));
}
// (null: a file's, still being shaded: matShade, app-export.js)
function renderLayerMat(l, want = Math.min(view.z * dpr, 90)) {
  const key = matKeyOf(l), b = layerBox(l);
  if (!b) return { key, want, canvas: null };
  const pad = matPad(l), ppu = matPpu(l, want);
  const m = layerMask(l, b, pad, ppu, true), gr = growResult(l), det = gr && l.growth.parts && l.growth.parts.detail;
  // (live parts from Growth, or parts baked into the ink: their tags carry the height profiles; app-growth.js)
  const baked = !gr && l.kind === 'ink' && l.paths.some(p => p.grow) ? l.paths.filter(p => p.grow) : null;
  const extra = gr ? { heightOps: growOpsPx(gr.paths, m.x0, m.y0, ppu), detail: det && det.on ? det : null }
    : baked ? { heightOps: growOpsPx(baked, m.x0, m.y0, ppu), detail: l.material.detail || null } : undefined;
  const px = matShade(m.alpha, m.w, m.h, ppu, l.material, extra);
  if (!px) return null;
  m.g.putImageData(new ImageData(px, m.w, m.h), 0, 0);
  return { key, want, canvas: m.canvas, x0: m.x0, y0: m.y0, ppu, refract: px.refract || null };
}
// A material picture onto c. Liquid first draws what is already on c under it, bent through the water (TGMaterial.refractOver):
// c's pixels are read back into the picture's own grid (any zoom, pan or turn), moved by the water's offsets, cut to the water.
// Reading the canvas back is slow, so the bent picture is kept per target canvas and made again only when the view moved or
// what lies behind the water changed (a 48 x 48 sample of it, hashed); while something is dragged the last one is reused.
// Small targets (layer thumbnails) draw the water without it.
const fpCan = document.createElement('canvas'); fpCan.width = fpCan.height = 48;
function behindPrint(c, mi, dw, dh) {
  const T = c.getTransform(), p = [[mi.x0, mi.y0], [mi.x0 + dw, mi.y0], [mi.x0, mi.y0 + dh], [mi.x0 + dw, mi.y0 + dh]].map(([x, y]) => T.transformPoint(new DOMPoint(x, y)));
  const x0 = Math.max(0, Math.floor(Math.min(...p.map(q => q.x)))), y0 = Math.max(0, Math.floor(Math.min(...p.map(q => q.y))));
  const x1 = Math.min(c.canvas.width, Math.ceil(Math.max(...p.map(q => q.x)))), y1 = Math.min(c.canvas.height, Math.ceil(Math.max(...p.map(q => q.y))));
  if (x1 <= x0 || y1 <= y0) return 'off';
  const g = fpCan.getContext('2d', { willReadFrequently: true });
  g.clearRect(0, 0, 48, 48); g.drawImage(c.canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data; let hsh = 2166136261;
  for (let i = 0; i < d.length; i++) hsh = Math.imul(hsh ^ d[i], 16777619);
  return [T.a, T.b, T.c, T.d, T.e, T.f].map(v => v.toFixed(3)).join(',') + '|' + (hsh >>> 0);
}
function paintMat(c, mi) {
  const W = mi.canvas.width, H = mi.canvas.height, dw = W / mi.ppu, dh = H / mi.ppu;
  if (mi.refract && mi.refract.w === W && mi.refract.h === H && c.canvas.width * c.canvas.height >= 40000) {
    try {
      const bents = mi.bents || (mi.bents = new WeakMap());
      let e = bents.get(c.canvas);
      if (!e) bents.set(c.canvas, e = { can: document.createElement('canvas'), key: '' });
      const bent = e.can, key = drag && e.key ? e.key : behindPrint(c, mi, dw, dh);
      if (key !== e.key) {
        e.key = key;
        if (bent.width !== W || bent.height !== H) { bent.width = W; bent.height = H; }
        const g = bent.getContext('2d', { willReadFrequently: true });
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
        // picture px <- units <- device px: the inverse of c's transform, then units to picture px
        g.setTransform(new DOMMatrix([mi.ppu, 0, 0, mi.ppu, -mi.x0 * mi.ppu, -mi.y0 * mi.ppu]).multiply(c.getTransform().inverse()));
        g.drawImage(c.canvas, 0, 0);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.putImageData(new ImageData(TGMaterial.refractOver(g.getImageData(0, 0, W, H).data, mi.refract), W, H), 0, 0);
      }
      c.save(); c.shadowColor = 'transparent'; c.drawImage(bent, mi.x0, mi.y0, dw, dh); c.restore();
    } catch (e) { /* (a canvas that cannot be read back: the water is drawn without its distortion) */ }
  }
  c.drawImage(mi.canvas, mi.x0, mi.y0, dw, dh);
}
// a canvas the size of c's, with c's transform, for drawing a clipping group before it goes onto c
// (slot: several at once for one canvas: 0 a clip group or a layer group, 1 a masked layer, 2 a clipped layer's blend,
// 3 an adjustment, 4 the mask shown in red, 5 the work without the paper: drawTop)
const scratchOf = new WeakMap();
function scratchFor(c, slot = 0) {
  let all = scratchOf.get(c.canvas);
  if (!all) { all = []; scratchOf.set(c.canvas, all); }
  const s = all[slot] || (all[slot] = document.createElement('canvas'));
  if (s.width !== c.canvas.width || s.height !== c.canvas.height) { s.width = c.canvas.width; s.height = c.canvas.height; }
  const g = s.getContext('2d');
  // (state left from the last group - source-atop above all - would draw the next base on nothing: start clean)
  Object.assign(g, { globalCompositeOperation: 'source-over', globalAlpha: 1, filter: 'none', shadowColor: 'transparent' });
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, s.width, s.height);
  g.setTransform(c.getTransform());
  return g;
}

/* ----- drawing the layers ----- */
// Bottom to top. A layer with clip on (and every clip layer right above it) shows only inside the first layer below it
// that has clip off - its base: they are drawn together on a scratch canvas (each on top with source-atop, so only where
// the base has ink), then the group goes onto c with the base's blend. A hidden base hides its clip layers.
// c is in canvas units (draw() has translated and scaled it). forExport: no placeholders for media still loading.
// A layer on an artboard (app-boards.js) is cut at the board's edge unless the board's clip is off. only: draw just the
// layers of that board (its PNG export).
// only: an artboard's id (the layers it owns), or a Set of layer ids (what shows on it: boardShown, app-boards.js); either lies on its white sheet
function drawDesignLayers(c, forExport, only) {
  if (typeof visionLightSync === 'function') visionLightSync();      // text and drawings lit like the picture below them (app-vision.js)
  // (off-screen layers skipped; not for an export, nor while an artboard drags its drawing layers along un-moved)
  const vr = !forExport && !(drag && drag.k === 'board') ? visibleRect(c) : null;
  const opaque = forExport ? font.design.bg !== 'transparent' && (!!only || !!font.design.bg) : c.canvas === cv;      // (what is under the layers has no holes: app-groups.js groupLerp)
  if (drawTop(c, layerTree(), { forExport, ...(only instanceof Set ? { keep: only } : { only }), vr, opaque }) && !forExport) mediaAnimate();     // a GIF or a video on show: paint again next frame
}
// The whole tree. An adjustment layer that lies on no artboard changes the work below it, not the paper and the canvas grid
// (l.workOnly: every one made now; one from before changes the paper too, on screen and in its exports, until it is told
// not to in Properties): what is below it is put together on a clear canvas, and that goes onto the paper.
function paperAdjusts(items) {           // the ones that would reach the paper: on no artboard, in no group that is one picture of its own
  return items.flatMap((it, i) => (it.items ? (it.g.visible && !it.g.blend ? paperAdjusts(it.items) : []) : it.adjust && it.visible && !boardOf(it) && !(it.clip && items.slice(0, i).some(b => !b.clip)) ? [it] : []));
}
function drawTop(c, items, o) {
  const all = paperAdjusts(items).filter(l => (!o.only || l.board === o.only) && (!o.keep || o.keep.has(l.id)));
  if (!all.length || !all.every(l => l.workOnly)) return drawItems(c, items, o);
  let top = items.length;
  while (!paperAdjusts([items[top - 1]]).length) top--;
  while (top < items.length && items[top].clip) top++;      // (a run of clipped layers stays with what it lies on)
  const S = scratchFor(c, 5);
  let moving = drawItems(S, items.slice(0, top), { ...o, opaque: false });
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(S.canvas, 0, 0); c.restore();
  if (drawItems(c, items.slice(top), o)) moving = true;
  return moving;
}
// The layers of one level of the tree (layerTree, app-groups.js): layers, and groups as { g, items }. o: { forExport, only,
// vr: the part in view, opaque, and for a merge keep: just these layers, noclip: drawn as if not clipped, flat }
function drawItems(c, items, o) {
  const { forExport, only, vr } = o, ls = font.design.layers;
  let moving = false;
  for (let i = 0; i < items.length;) {
    const base = items[i];
    let j = i + 1;
    while (j < items.length && items[j].clip && !base.adjust && !(o.noclip && o.noclip.has(items[j].id))) j++;
    const clips = items.slice(i + 1, j).filter(l => l.visible && (!o.keep || o.keep.has(l.id)));
    i = j;
    if (base.items) { if (drawGroup(c, base, clips, o)) moving = true; continue; }
    if (!base.visible || (only && base.board !== only) || (o.keep && !o.keep.has(base.id))) continue;
    if (vr && !base.adjust && !layerInView(base, vr)) continue;      // (its clip layers show only inside it: skipped with it)
    const ghost = !forExport && typeof pickGhost === 'function' && pickGhost(ls.indexOf(base));      // (faint under the stack panel: app-pick.js)
    const bd = typeof boardOf === 'function' ? boardOf(base) : null, cut = c2 => { if (bd && bd.clip !== false && !o.uncut) { c2.beginPath(); c2.rect(...boardCut(bd)); c2.clip(); } if (ghost) c2.globalAlpha *= PICK_GHOST; };
    if (base.adjust) { c.save(); cut(c); adjustPaint(c, base, forExport); c.restore(); continue; }      // (an adjustment layer: what is below it, app-adjust.js)
    const own = blendOwn(base);      // (a blend mode a canvas does not have: app-blend.js)
    if (!clips.length) {
      if (own) { c.save(); cut(c); if (blendPaint(c, own, S => paintLayer(S, base, forExport), { l: base, forExport })) moving = true; c.restore(); continue; }
      c.save(); cut(c); c.globalCompositeOperation = base.blend || 'source-over';
      if (paintLayer(c, base, forExport)) moving = true;
      c.restore();
      continue;
    }
    const g = scratchFor(c), groupFx = fxWants(base, ['layer']) && !fxFast(base);      // (Layer Style: the base's layer styles go over the whole group)
    if (groupFx) fxScope = ['typeface', 'element'];
    let gm = false;      // (the group moves: a GIF or video in it; never kept)
    try { if (paintLayer(g, base, forExport)) gm = true; } finally { fxScope = null; }
    for (const l of clips) if (drawClipped(g, l, forExport)) gm = true;      // (each with its own blend: app-groups.js)
    if (gm) moving = true;
    if (groupFx) {
      const put = S =>
      fxPaint(S, base, forExport, ['layer'], (gg, o) => { gg.save(); gg.setTransform(o.s, 0, 0, o.s, -o.x * o.s, -o.y * o.s); gg.drawImage(g.canvas, 0, 0); gg.restore(); return gm; }, 1, fxFill(base), clips.map(fxContentKey).join('|'));
      c.save(); cut(c);
      if (own) blendPaint(c, own, put, { l: base, forExport }); else { c.globalCompositeOperation = base.blend || 'source-over'; put(c); }
      c.restore();
      continue;
    }
    c.save(); cut(c);
    if (own) { blendPaint(c, own, S => { S.setTransform(1, 0, 0, 1, 0, 0); S.drawImage(g.canvas, 0, 0); }, { forExport }); c.restore(); continue; }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = base.blend || 'source-over';
    c.drawImage(g.canvas, 0, 0);
    c.restore();
  }
  return moving;
}
// the selected media layer's box and corner handles, in screen pixels
const HANDLE = 4.5;
// Four screen corners as handles sit on them. On a side shorter than HANDLE_ROOM px the handles would cover the layer and each
// other: they step outwards there, so the thing itself stays in sight and can still be pressed and moved.
const HANDLE_ROOM = 30;
function cornerSpots(k) {
  return k.map(([x, y], i) => {
    let ox = 0, oy = 0;
    for (const j of [(i + 1) % 4, (i + 3) % 4]) {
      const dx = x - k[j][0], dy = y - k[j][1], d = Math.hypot(dx, dy);
      if (d >= 1 && d < HANDLE_ROOM) { ox += dx / d * (HANDLE_ROOM - d) / 2; oy += dy / d * (HANDLE_ROOM - d) / 2; }      // (no side at all, a straight line: nothing to step away from)
    }
    return [x + ox, y + oy];
  });
}
const midSpots = k => k.map((q, i) => [(q[0] + k[(i + 1) % 4][0]) / 2, (q[1] + k[(i + 1) % 4][1]) / 2]);
const boxSpots = k => { const c = cornerSpots(k); return [...c, ...midSpots(c)]; };      // 0-3 the corners, 4-7 the sides (top, right, bottom, left)
// the handle nearest to screen point p, or -1
function spotAt(pts, p) {
  let i = -1, best = HANDLE + 3;
  pts.forEach(([x, y], j) => { const d = Math.max(Math.abs(p.sx - x), Math.abs(p.sy - y)); if (d < best || (i < 0 && d <= best)) { best = d; i = j; } });
  return i;
}
// the cursor for pulling something along (dx, dy), whichever way its box is turned
const pullCursor = (dx, dy) => ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 4) + 4) % 4];
// the path in hand as a selection's outline: blue on a thin pale edge, so it shows on blue, dark and busy pictures alike
function strokeSel(w = 1.5, color = '#0d99ff') {
  ctx.lineWidth = w + 1.5; ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'; ctx.stroke();
  ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
}
const mediaCorners = l => worldQuad(l).map(q => [view.x + q[0] * view.z, view.y + q[1] * view.z]);
// a handle in the middle of each side (top, right, bottom, left): a text box's moves that side alone
// (every box has them: a picture's stretches one way, and with Ctrl any side skews)
const mediaSpots = l => boxSpots(mediaCorners(l));
// the round handle above the top edge: drag it to turn the layer (Shift: steps of 15 degrees)
const ROT_REACH = 22;
const rotHandle = l => { const b = boxOf(l), q = tfPoint(l, b.x + b.w / 2, b.y - ROT_REACH / view.z), t = tfPoint(l, b.x + b.w / 2, b.y); return { at: [view.x + q[0] * view.z, view.y + q[1] * view.z], from: [view.x + t[0] * view.z, view.y + t[1] * view.z] }; };
// the round turn handle: only in a transform (Ctrl T)
const rotAt = (p, l) => { if (!l || l.locked || !l.visible || !tfActive(l)) return false; const h = rotHandle(l).at; return Math.hypot(p.sx - h[0], p.sy - h[1]) <= HANDLE + 5; };
function drawDesignOverlay() {
  if (drag && ['media', 'multi', 'move'].includes(drag.k) && drag.guides) {         // smart guides: what the picture snapped to
    const m = drag.k === 'media' && layerById(drag.id);
    drawSnapLines(drag.guides, m ? layerBox(m) : null);      // (from the thing in hand to what it lines up with, the gaps in px: app-guides.js)
    drawSnapLabels(drag.guides);        // (what each line is, beside the pointer: app-guides.js)
  }
  drawGuides();                         // layout grids, guides, what a drag snapped to (app-guides.js)
  sizePillBegin();                      // (the size pill under the selection is a field at rest: app-status.js)
  if (typeof drawBoardsOverlay === 'function') drawBoardsOverlay();      // artboard names, the selected board's handles (app-boards.js)
  if (drag && drag.k === 'f3dnew') f3dNewOverlay();                     // a 3D frame being drawn (app-frame3d.js)
  if (typeof visionOverlay === 'function') visionOverlay();              // a picture tool's step: the mask being made, its points (app-vision.js)
  drawSelection();
  strokeSelOverlay();                   // the strokes of a drawing layer selected with the Move tool (app-strokes.js)
  lmGrainCanvasOverlay();
  lmMirrorOverlay();                    // a Mirror's line on the design, and one being drawn (app-layermods.js)
  shpOverlay();                         // a shape's dot, its hints and the drag's guides; a shape being drawn (app-shapes.js)
  drawPickOverlay();                    // the stack panel's hovered layer (app-pick.js)
  sizePillEnd();
  drawRulers();
  placeTextEditor();
  placeDynBar();
}
function drawSelection() {
  tfCheck();                            // (a transform whose layer is no longer selected has ended: app-transform.js)
  const l = selMedia();
  if (!l || !l.visible) return;
  if (typeof F3D !== 'undefined' && F3D && F3D.fit && F3D.id === l.id) return;      // (a 3D frame at full screen: no outline or size over its viewport)
  const k = mediaCorners(l);
  const ol = worldOutline(l).map(q => [view.x + q[0] * view.z, view.y + q[1] * view.z]);
  ctx.beginPath(); ol.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); strokeSel();      // (a turned or warped box: its real outline)
  if (l.locked) return;
  const mode = tfModeOf(l), on = tfActive(l);
  if (mode === 'warp') { drawMeshGrid(l); return drawSelLabel(l, k, mode); }
  ctx.lineWidth = 1; ctx.fillStyle = '#fff';
  if (on) {                             // the turn handle: only in a transform (Ctrl T)
    const rh = rotHandle(l);
    ctx.beginPath(); ctx.moveTo(rh.from[0], rh.from[1]); ctx.lineTo(rh.at[0], rh.at[1]); ctx.stroke();
    ctx.beginPath(); ctx.arc(rh.at[0], rh.at[1], HANDLE + 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  if (boxHandles(l)) for (const [x, y] of mediaSpots(l)) { ctx.fillRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); ctx.strokeRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); }
  if (on) drawRotBadges(l);             // a turn icon out from a corner (app-transform.js)
  ctx.lineWidth = 1; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0d99ff';
  if (l.kind === 'text' && textLayout(l).over) {      // text that does not fit its box: a red mark on the bottom-right corner
    const [ox, oy] = mediaSpots(l)[2];
    ctx.save(); ctx.fillStyle = '#f24822'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    ctx.fillRect(ox - HANDLE - 1, oy - HANDLE - 1, HANDLE * 2 + 2, HANDLE * 2 + 2);
    ctx.beginPath(); ctx.moveTo(ox - 3, oy); ctx.lineTo(ox + 3, oy); ctx.moveTo(ox, oy - 3); ctx.lineTo(ox, oy + 3); ctx.stroke();
    ctx.restore();
  }
  drawSelLabel(l, k, mode);
}
// The size (and turn, slant, mode) in a blue pill. At rest it sits centred under the layer's outline; while the layer is
// dragged (moved, resized, turned, skewed, warped) it rides beside the pointer instead, so it holds still relative to the
// hand rather than hopping from corner to corner as the box turns. Either way it is kept inside the canvas view.
function drawSelLabel(l, k, mode) {
  const bx = boxOf(l), deg = v => `${Math.round(v * 10) / 10}°`;
  const size = l.kind === 'text' ? `${pxNum(l.size)} px` : `${pxNum(bx.w)} × ${pxNum(bx.h)}`;
  const turning = drag && drag.k === 'media' && drag.id === l.id && drag.turn;
  const parts = turning ? [deg(l.rot || 0), size] : [size, l.rot ? deg(l.rot) : ''];
  if (l.skx || l.sky) parts.push('slant ' + [l.skx, l.sky].filter(Boolean).map(deg).join(' / '));
  if (mode !== 'free') parts.push(tfModeName(mode));
  const text = parts.filter(Boolean).join('  ·  ');
  ctx.save();
  ctx.font = '600 11px Inter, system-ui, sans-serif';
  const w = Math.ceil(ctx.measureText(text).width) + 12, h = 18, ptr = drag && drag.k === 'media' && drag.id === l.id && drag.ptr;
  let x, y;
  if (ptr) { x = ptr[0] + 16; y = ptr[1] + 18; }      // (beside the pointer, below-right, clear of the cursor)
  else { const ol = worldOutline(l).map(q => [view.x + q[0] * view.z, view.y + q[1] * view.z]), xs = ol.map(q => q[0]); x = (Math.min(...xs) + Math.max(...xs)) / 2 - w / 2; y = Math.max(...ol.map(q => q[1]), ...(boxHandles(l) ? mediaSpots(l).map(q => q[1]) : [])) + 10; if (l === shpTarget() && Math.max(...xs) - Math.min(...xs) < 120) y += 18; }      // (under the handles that stepped off a small one, and a small shape's Tail)
  const lo = ui.rulers ? RULER + 4 : 4;
  x = Math.round(clamp(x, lo, Math.max(lo, cw - w - 4))); y = Math.round(clamp(y, lo, Math.max(lo, chh - h - 4)));
  if (ptr && drag.corner < 0 && !drag.turn && !drag.mesh && cueOn()) return ctx.restore();      // (only moved: how far is what counts, the chip at the pointer says it: app-cues.js)
  drawSelLabel.at = [x, y, w, text];      // (where it went: the tflabel UI scene reads it)
  // at rest: the size field takes its place (type the size, presets in its corner), the turn / slant / mode after it
  if (!ptr && sizePillPlace(l, x + w / 2, y, parts.slice(1).filter(Boolean).join('  ·  '))) { ctx.restore(); return; }
  ctx.fillStyle = '#0c77d8';      // (--accent-fill: white words read on it, as on every filled button)
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 4) : ctx.rect(x, y, w, h); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 6, y + h / 2 + 0.5);
  ctx.restore();
}

/* ----- rulers: design pixels (1 unit = 30 px, as at 100%) along the top and left, the pointer and the selection marked ----- */
const RULER = 18;
function drawRulers() {
  if (!ui.rulers || !Number.isFinite(view.x + view.y + view.z) || view.z <= 0) return;      // (a view that is not a number would never end the tick loops)
  const top = TOP_H, left0 = insets().l - 12, z = view.z, upx = Z100;      // (under the options bar, right of the tools and the left dock column)
  // a labelled tick every 1, 2 or 5 x 10^n design px, at least 64 screen px apart
  let step = 1;
  for (let e = 1; ; e *= 10) { const s = [1, 2, 5].map(m => m * e).find(v => v / upx * z >= 64); if (s) { step = s; break; } if (e > 1e15) { step = e; break; } }
  while (step / 10 >= 1 && step / 10 / upx * z >= 64) step /= 10;
  const sub = step / (String(step)[0] === '5' ? 5 : String(step)[0] === '2' ? 4 : 10);
  ctx.save();
  ctx.fillStyle = 'rgba(37,37,37,0.94)';
  ctx.translate(left0, 0);
  ctx.fillRect(0, top, cw, RULER); ctx.fillRect(0, top, RULER, chh - top);
  const l = selMedia();
  ctx.fillStyle = 'rgba(13,153,255,0.28)';
  if (l) {
    const bx = boxOf(l);
    ctx.fillRect(view.x - left0 + bx.x * z, top, bx.w * z, RULER);
    ctx.fillRect(0, view.y + bx.y * z, RULER, bx.h * z);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '9px Inter, system-ui, sans-serif'; ctx.lineWidth = 1;
  ctx.beginPath();
  const v0x = Math.floor((RULER + left0 - view.x) / z * upx / sub) * sub;
  for (let v = v0x, n = 0; n < 4000; v += sub, n++) {
    const x = Math.round(view.x - left0 + v / upx * z) + 0.5;
    if (x > cw) break;
    if (x < RULER) continue;
    const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    ctx.moveTo(x, top + RULER); ctx.lineTo(x, top + RULER - (major ? 8 : 4));
    if (major) ctx.fillText(String(Math.round(v)), x + 3, top + 9);
  }
  const v0y = Math.floor((top + RULER - view.y) / z * upx / sub) * sub;
  for (let v = v0y, n = 0; n < 4000; v += sub, n++) {
    const y = Math.round(view.y + v / upx * z) + 0.5;
    if (y > chh) break;
    if (y < top + RULER) continue;
    const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    ctx.moveTo(RULER, y); ctx.lineTo(RULER - (major ? 8 : 4), y);
    if (major) { ctx.save(); ctx.translate(9, y + 3); ctx.rotate(-Math.PI / 2); ctx.fillText(String(Math.round(v)), 0, 0); ctx.restore(); }
  }
  ctx.stroke();
  if (mouseAt) {                        // where the pointer is
    ctx.strokeStyle = '#0d99ff'; ctx.beginPath();
    ctx.moveTo(Math.round(mouseAt[0] - left0) + 0.5, top); ctx.lineTo(Math.round(mouseAt[0] - left0) + 0.5, top + RULER);
    ctx.moveTo(0, Math.round(mouseAt[1]) + 0.5); ctx.lineTo(RULER, Math.round(mouseAt[1]) + 0.5);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgb(37,37,37)'; ctx.fillRect(0, top, RULER, RULER);
  ctx.restore();
}

/* ----- smart guides: a picture being moved or resized snaps to other layers' edges and centres and to the origin ----- */
// Alt held, or View > Snap off: no snapping. Candidates are worked out once, when the drag starts.
function layerBox(l) {
  if (isBox(l)) return growOn(l) ? growBox(l, quadBounds(l)) : quadBounds(l);      // (grown parts reach past the layer: app-growth.js)
  let b = pathBox(layerPath(l));        // (kept with the contours: the pointer asks for every layer's at each move)
  if (b) b = b.slice();
  if (tzOn(l)) { const t = tzShownBounds(l); if (t) b = b ? [Math.min(b[0], t[0]), Math.min(b[1], t[1]), Math.max(b[2], t[2]), Math.max(b[3], t[3])] : t; }      // (the Stitched look's cloth is hit too: app-tatreez.js)
  return growOn(l) ? growBox(l, b) : b;
}
// Every target says what it is (xs.why / ys.why, the same places: 'Word · left edge'), and pts are points that snap both
// ways at once (a drawing's anchors and stroke ends, a layer's centre), each with its why
// (span: from where to where the thing reaches along its line, [low, high]; none: a guide or the grid, which has no ends)
const snapAdd = (a, v, why, span) => { if (!Number.isFinite(v)) return; a.push(v); (a.why || (a.why = []))[a.length - 1] = why; (a.span || (a.span = []))[a.length - 1] = span; };
// The Move tool. A hand that shakes a pixel or two in a click moves nothing (the layer went a hair, and the layer under it was
// taken as well): true while a press has not gone anywhere yet
let pressAt = null;
addEventListener('pointerdown', e => { pressAt = { x: e.clientX, y: e.clientY, free: false }; }, true);
const pressStill = e => !!pressAt && !pressAt.free && !(pressAt.free = Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 3);
// Several layers, a group or a whole drawing dragged (d) by dx, dy: Shift keeps it straight, and its box snaps as a picture's does
function moveSnap(d, ls, dx, dy, e) {
  d.guides = [];
  const across = e.shiftKey && Math.abs(dx) > Math.abs(dy), down = e.shiftKey && !across;
  if (across) dy = 0; if (down) dx = 0;
  if (ui.snap === false || e.altKey || d.whole) return [dx, dy];
  if (d.sn === undefined) { const b = boundsOf(ls); d.sn = b && { b, T: snapTargets(new Set(ls.map(l => l.id))) }; }
  if (!d.sn) return [dx, dy];
  const { b, T } = d.sn, s = snapMoved([b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy], T, down, across);
  d.guides = s.guides;
  return [dx + s.d[0], dy + s.d[1]];
}
function snapTargets(skipId) {
  const xs = [], ys = [], pts = [], boxes = [], to = ui.snapTo || snapToClean(null);
  snapAdd(xs, 0, 'origin', [0, 0]); snapAdd(ys, 0, 'origin', [0, 0]);
  for (const l of font.design.layers) {
    if (l.id === skipId || !l.visible || (skipId && skipId.has && skipId.has(l.id))) continue;
    const name = l.name || (l.kind === 'text' ? 'Text' : 'Layer');
    if (to.layers) {
      const b = layerBox(l);
      if (b) {
        const X = [b[0], b[2]], Y = [b[1], b[3]];
        boxes.push(b);
        snapAdd(xs, b[0], name + ' · left edge', Y); snapAdd(xs, (b[0] + b[2]) / 2, name + ' · centre', Y); snapAdd(xs, b[2], name + ' · right edge', Y);
        snapAdd(ys, b[1], name + ' · top edge', X); snapAdd(ys, (b[1] + b[3]) / 2, name + ' · centre', X); snapAdd(ys, b[3], name + ' · bottom edge', X);
        pts.push({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, why: name + ' · centre point' });
      }
    }
    if (to.baselines && l.kind === 'text' && !tfOn(l) && !warpOf(l)) {      // (a level text's baselines, line by line)
      const lay = textLayout(l);
      if (!lay.glyphs) for (const ln of lay.lines.slice(0, 40)) { const size = ln.size || l.size, lh = ln.lh || lay.lh; snapAdd(ys, l.y + lay.top + ln.y + (lh - size) / 2 + size * 0.8, name + ' · baseline', [l.x, l.x + lay.w]); }
    }
    if (to.points && l.kind === 'ink') {      // (a drawing's strokes' ends and its pen paths' anchor points; at most a few hundred a layer)
      let n = 0;
      for (const st of l.strokes || []) { const q = st.pts || []; if (q.length >= 2 && n < 400) { pts.push({ x: q[0], y: q[1], why: name + ' · end point' }, { x: q[q.length - 2], y: q[q.length - 1], why: name + ' · end point' }); n += 2; } }
      for (const pt of l.paths || []) for (const nd of (pt.nodes || []).slice(0, 200)) if (Number.isFinite(nd.x) && n++ < 400) pts.push({ x: nd.x, y: nd.y, why: name + ' · anchor' });
    }
  }
  guideTargets(xs, ys, null);           // guides, layout grids, artboards, the grid (app-guides.js)
  return { xs, ys, pts, boxes };
}
// the shift that brings one of `edges` onto a target within tol, and the target, or null
// (why: what the target is, its label; edge: which of the edges met it, 0 first)
function snapOne(edges, targets, tol) {
  let best = null;
  edges.forEach((e, ei) => targets.forEach((t, i) => { const d = t - e; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t, why: (targets.why && targets.why[i]) || 'guide', edge: ei }; }));
  if (targets.step > 0) edges.forEach((e, ei) => {      // (the grid: its nearest line; a real target at the same distance wins)
    const t = Math.round(e / targets.step) * targets.step, d = t - e;
    if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d) - 1e-9)) best = { d, t, why: 'grid', edge: ei };
  });
  if (best && targets.span) best.spans = targets.span.filter((s, i) => s && Math.abs(targets[i] - best.t) < 1e-5);      // (everything on that line, for its ends: drawSnapLines)
  return best;
}

/* ----- the Move tool on media: click to select, drag to move, drag a corner to resize (Shift: free aspect) ----- */
// A text box is resized by its corners and by the handle on each side, with the Move tool or the Text tool, and while
// it is being typed in (the typing goes on afterwards).
function mediaAt(p) {                   // the top visible picture or text box whose own pixels are under p (units; app-pick.js)
  return pickStack(p).find(isBox) || null;
}
function cornerAt(p, l) {
  if (!l || l.locked || !l.visible || !boxHandles(l)) return -1;      // (handles only in a transform, Ctrl T, or on a text box's frame while typed in / Text tool)
  return spotAt(mediaSpots(l), p);      // 0-3 the corners; 4 top, 5 right, 6 bottom, 7 left: the sides
}
function designCursor(p) {
  const s = selMedia(), mode = tfModeOf(s);
  if (mode === 'warp' && s && !s.locked) { if (meshPointAt(p, s) >= 0) return 'crosshair'; if (inOutline(s, p.x, p.y)) return 'move'; }
  if (rotAt(p, s) || cornerRotAt(p, s) || (mode === 'rotate' && s && !s.locked && (cornerAt(p, s) >= 0 || inOutline(s, p.x, p.y)))) return cur('rotate');
  const c = cornerAt(p, s);
  if (c >= 0 && (mode === 'skew' || mode === 'distort' || mode === 'persp')) return 'crosshair';
  if (c >= 0) { const k = mediaSpots(s), o = c < 4 ? (c + 2) % 4 : 4 + (c - 2) % 4; return pullCursor(k[c][0] - k[o][0], k[c][1] - k[o][1]); }      // (the way it is pulled, however the box is turned)
  const l = moveStack(p)[0] || (s && s.visible && !s.locked && inOutline(s, p.x, p.y) ? s : null);      // (by its pixels: app-pick.js)
  return l ? 'move' : 'default';
}
// pointer down with the Move tool. true: a media layer took it (selected, and moved or resized as the pointer goes)
// e (the pointer event): Ctrl on a corner pulls that corner alone (free distort); Ctrl + Alt mirrors the pull on the
// corner's two neighbours (perspective); Ctrl on a side skews. A transform mode (app-transform.js) makes a plain drag do
// its one thing instead.
function mediaDown(p, e) {
  if (typeof msDown === 'function' && msDown(p, e)) return true;      // several layers: Shift / Ctrl + click, a box dragged from nothing, moving them together (app-multisel.js)
  const s = selMedia(), mode = tfModeOf(s);
  if (mode === 'warp' && warpDown(p, s)) return true;      // the warp grid: a point, or the picture itself
  if (rotAt(p, s) || cornerRotAt(p, s) || (mode === 'rotate' && s && !s.locked && (cornerAt(p, s) >= 0 || inOutline(s, p.x, p.y)))) {      // the round handle, just outside a corner, or Rotate: turn about the centre
    checkpoint();
    const c0 = tfCentre(s);
    drag = { k: 'media', id: s.id, corner: -1, turn: { c: c0, a0: Math.atan2(p.y - c0[1], p.x - c0[0]), rot0: s.rot || 0 }, at: [p.x, p.y], r0: { ...boxOf(s), size: s.size, bw: s.bw, bh: s.bh, rot: s.rot || 0 }, snap: { xs: [], ys: [] }, guides: [] };
    draw();
    return true;
  }
  const c = cornerAt(p, s), l = c >= 0 ? s : pickDown(p, e);      // (by its pixels; the selected layer first, so it drags even under others: app-pick.js)
  if (!l) { if (designSel) { designSel = null; layersSoon(); draw(); } return false; }
  if (l.kind === 'ink') { if (designSel || font.design.active !== l.id) selectLayer(l.id); return strokeDown(l, p, e); }      // a drawing layer: it becomes the current one; a press on one of its strokes selects and drags that stroke (app-strokes.js), elsewhere the Move tool's own drag moves the whole layer
  if (designSel !== l.id) { designSel = l.id; layersSoon(); }
  if (l.locked) { draw(); return true; }
  const ctrl = !!(e && (e.ctrlKey || e.metaKey)), m = l === s ? mode : 'free';
  const distort = c >= 0 && c < 4 ? (m === 'distort' ? 'free' : m === 'persp' ? 'persp' : m === 'free' && ctrl ? (e.altKey ? 'persp' : 'free') : null) : null;
  const typing = !!(textEd && textEd.l === l);      // (resized while typed in: the edit's own undo step covers it)
  if (!typing) checkpoint();
  const skew = c >= 0 && (m === 'skew' || (m === 'free' && ctrl && c >= 4));
  drag = { k: 'media', id: l.id, corner: c, typing, at: [p.x, p.y], r0: { ...boxOf(l), size: l.size, bw: l.bw, bh: l.bh, units: textUnits(l), rot: l.rot || 0, skx: l.skx || 0, sky: l.sky || 0, c: tfCentre(l), warp: warpOf(l) ? l.warp.slice() : null, mesh: meshOf(l) ? l.mesh.slice() : null, bb: quadBounds(l) }, snap: snapTargets(l.id), guides: [],
    distort, skew, w0: (warpOf(l) || [0, 0, 0, 0, 0, 0, 0, 0]).slice() };
  if (c >= 0) {                         // (where on the handle it was pressed: the edge does not hop to the pointer at the first move)
    const b = boxOf(l), q = tfBack(l, p.x, p.y);
    drag.grab = [(c === 0 || c === 3 || c === 7 ? b.x : b.x + b.w) - q[0], (c < 2 || c === 4 ? b.y : b.y + b.h) - q[1]];
  }
  draw();
  return true;
}
function mediaDragMove(p, e) {
  const l = layerById(drag.id), r = drag.r0;
  if (!l) return;
  drag.ptr = [p.sx, p.sy];               // (the size label rides beside the pointer while dragging)
  const snapping = ui.snap !== false && !e.altKey && !(drag.corner >= 0 && tfOn(l)), tol = 6 / view.z, T = drag.snap;
  drag.guides = [];
  if (drag.turn) {
    const t = drag.turn;
    let deg = t.rot0 + (Math.atan2(p.y - t.c[1], p.x - t.c[0]) - t.a0) * 180 / Math.PI;
    if (e.shiftKey) deg = Math.round(deg / 15) * 15;
    deg = ((deg % 360) + 360) % 360;
    if (deg) l.rot = Math.round(deg * 10) / 10; else delete l.rot;
    return drawSoon();
  }
  if (drag.mesh) return warpDragMove(p, l);
  if (drag.skew) return skewDragMove(p, e, l);
  if (drag.distort) {                   // one corner pulled, in the box's own frame (its centre does not move)
    const a0 = tfBack(l, drag.at[0], drag.at[1], r.c), q = tfBack(l, p.x, p.y, r.c), dx = q[0] - a0[0], dy = q[1] - a0[1], w = drag.w0.slice(), i = drag.corner;
    w[i * 2] += dx; w[i * 2 + 1] += dy;
    if (drag.distort === 'persp') { w[[1, 0, 3, 2][i] * 2] -= dx; w[[3, 2, 1, 0][i] * 2 + 1] -= dy; }      // (its neighbour along the top or bottom edge, and the one along the side)
    if (w.some(v => Math.abs(v) > 1e-4)) l.warp = w.map(v => Math.round(v * 1000) / 1000); else delete l.warp;
    return drawSoon();
  }
  if (drag.corner < 0) {
    let mx = p.x - drag.at[0], my = p.y - drag.at[1];
    const across = e.shiftKey && Math.abs(mx) > Math.abs(my), down = e.shiftKey && !across;      // (Shift: straight across or up and down, as several do)
    if (across) my = 0; if (down) mx = 0;
    l.x = r.x + mx; l.y = r.y + my;
    if (snapping) {
      // (snapped by its outline on the canvas: a turned or distorted layer's own edges and centre, not its upright box's)
      const ddx = l.x - r.x, ddy = l.y - r.y, B = r.bb || [r.x, r.y, r.x + r.w, r.y + r.h];
      const s = snapMoved([B[0] + ddx, B[1] + ddy, B[2] + ddx, B[3] + ddy], T, down, across);
      l.x += s.d[0]; l.y += s.d[1]; drag.guides = s.guides;
    }
  } else {                              // the opposite corner stays put; the dragged one snaps
    let [px, py] = tfBack(l, p.x, p.y, r.c).map((v, i) => v + drag.grab[i]);      // (a turned box is resized in its own upright frame)
    // ...and afterwards slid so the corner that stays put is still where it was on the canvas (its centre moved)
    const keepAnchor = (ax, ay) => { if (!tfOn(l)) return; const was = tfPoint(l, ax, ay, r.c), now = tfPoint(l, ax, ay); l.x += was[0] - now[0]; l.y += was[1] - now[1]; };
    const side = drag.corner >= 4 ? drag.corner : 0;      // (a side handle: 4 top, 5 right, 6 bottom, 7 left)
    if (snapping) {                     // (a side snaps along its own way only)
      const sx = side === 4 || side === 6 ? null : snapOne([px], T.xs, tol), sy = side === 5 || side === 7 ? null : snapOne([py], T.ys, tol);
      if (sx) { px += sx.d; drag.guides.push({ x: sx.t, why: sx.why, spans: sx.spans }); }
      if (sy) { py += sy.d; drag.guides.push({ y: sy.t, why: sy.why, spans: sy.spans }); }
    }
    const fromC = e.altKey, cx = r.x + r.w / 2, cy = r.y + r.h / 2;      // Alt: from the centre (and no snapping)
    const left = side ? side === 7 : drag.corner === 0 || drag.corner === 3, top = side ? side === 4 : drag.corner < 2;
    const ax = fromC ? cx : left ? r.x + r.w : r.x, ay = fromC ? cy : top ? r.y + r.h : r.y;
    const span = (v, a, full) => Math.max(fromC ? 2 * Math.abs(v - a) : Math.abs(v - a), full);      // (the box's new width or height)
    const place = (w, h) => {           // the box's corner from its size: the anchor (or the centre) stays put
      const hx = side === 4 || side === 6, vy = side === 5 || side === 7;
      l.x = fromC || hx ? (fromC ? cx : r.x + r.w / 2) - w / 2 : left ? ax - w : ax;
      l.y = fromC || vy ? (fromC ? cy : r.y + r.h / 2) - h / 2 : top ? ay - h : ay;
    };
    const anchorAt = () => keepAnchor(fromC ? cx : side === 4 || side === 6 ? cx : ax, fromC ? cy : side === 5 || side === 7 ? cy : ay);
    if (l.kind === 'text' && r.bw) {      // a text box
      // A corner or a side changes the area alone: the letters keep their size and the text flows again (Figma's, and
      // Photoshop's paragraph box; dynamic text: the letters follow the box). In a transform (Ctrl T) a corner resizes it in
      // proportion instead, the box and the letters together, wrapping just as before; Shift there: the area alone again.
      let bw = side === 4 || side === 6 ? r.bw : span(px, ax, 0.3), bh = side === 5 || side === 7 ? r.bh : span(py, ay, 0.3);
      if (!side && tfActive(l) && !e.shiftKey) { const k = Math.max(bw / r.bw, bh / r.bh, 0.02); bw = r.bw * k; bh = r.bh * k; scaleText(l, r, k); }
      else scaleText(l, r, 1);
      l.bw = bw; l.bh = bh; l.pv = 1;
      if (fromC) place(bw, bh); else { l.x = left ? ax - bw : ax; l.y = top ? ay - bh : ay; }
      keepAnchor(ax, ay);
      return drawSoon();
    }
    let w, h;
    const thinW = r.w < 0.05, thinH = r.h < 0.05;      // (a straight line: the side it has none of does not count)
    if (side) {                         // a side: stretched one way (Shift: both, in proportion; text always keeps its shape)
      const across = side === 5 || side === 7;
      w = across && !thinW ? span(px, ax, 0.1) : r.w; h = across || thinH ? r.h : span(py, ay, 0.1);
      if (e.shiftKey || l.kind === 'text') { const k = across ? w / r.w : h / r.h; w = r.w * k; h = r.h * k; }
    } else {
      w = thinW ? r.w : span(px, ax, 0.1); h = thinH ? r.h : span(py, ay, 0.1);
      if ((!e.shiftKey || l.kind === 'text') && !thinW && !thinH) { const k = Math.max(w / r.w, h / r.h); w = r.w * k; h = r.h * k; }      // (text always keeps its shape)
    }
    place(w, h);
    if (l.kind === 'text') scaleText(l, r, w / r.w); else { l.w = w; l.h = h; }      // (point text: its size, and the spacing measured in units with it)
    if (r.warp) l.warp = r.warp.map((v, i) => Math.round(v * (i % 2 ? h / r.h : w / r.w) * 1000) / 1000);      // (a distorted shape keeps its shape as it is resized)
    anchorAt();
    // (in proportion only one way can be met: a line for the other said it was on an edge it had not reached)
    if (drag.guides.length) { const b = boxOf(l), on = (v, a, c) => Math.min(Math.abs(v - a), Math.abs(v - c)) * view.z < 0.5; drag.guides = drag.guides.filter(g => (g.x !== undefined ? on(g.x, b.x, b.x + b.w) : on(g.y, b.y, b.y + b.h))); }
  }
  drawSoon();
}
function mediaDragEnd(d) {
  const l = layerById(d.id), r = d.r0;
  if (d.typing) { if (textEd && textEd.l === l) { placeTextEditor(); textEd.ta.focus(); } draw(); layersSoon(); scheduleSave(); return; }
  if (!l || (l.x === r.x && l.y === r.y && (l.rot || 0) === (r.rot || 0) && JSON.stringify(warpOf(l)) === JSON.stringify(r.warp) && JSON.stringify(meshOf(l)) === JSON.stringify(r.mesh || null) && (l.skx || 0) === (r.skx || 0) && (l.sky || 0) === (r.sky || 0) && (l.kind === 'text' ? l.size === r.size && l.bw === r.bw && l.bh === r.bh : l.w === r.w && l.h === r.h))) { stepBack(); }     // a click only: no history step
  adoptMoved([l]);      // (moved onto an artboard, or off one)
  draw(); layersSoon(); scheduleSave();
}
// how far an arrow key goes in design mode, in units: a pixel (Shift: 10), as the X and Y fields count and as artboards and
// selections go; a drawing with grid cells in it only goes by whole ones
const nudgeStep = (big, ls = []) => (big ? 10 : 1) / (ls.some(l => l.cells && l.cells.size) ? 1 : Z100);
// arrow keys with a media layer selected
function nudgeMedia(dx, dy, big) {
  const l = selMedia();
  if (!l || l.locked) return false;
  nudgeStep1(l.id);
  l.x += dx * nudgeStep(big); l.y += dy * nudgeStep(big);
  if (typeof adoptLayers === 'function') adoptLayers();
  draw(); scheduleSave();
  return true;
}
// a drawing tool pressed on a layer that cannot take ink
function designCanDraw() {
  const l = designInk();
  if (l.locked) { toast(`“${l.name}” is locked: unlock it in Layers (Y) to draw on it`); return false; }
  if (!l.visible) { toast(`“${l.name}” is hidden: show it in Layers (Y) to draw on it`); return false; }
  return true;
}

/* ----- layer operations (the Layers panel, menus and keys call these) ----- */
const layerIndex = id => font.design.layers.findIndex(l => l.id === id);
const currentLayer = () => selMedia() || designInk();
function selectLayer(id) {
  const l = layerById(id);
  if (!l) return;
  clearBoardSel();                      // (one thing in hand: arrows and Del are the layer's now, not the artboard's)
  if (l.kind === 'ink') { font.design.active = l.id; inkPicked(l); designSel = null; } else { designSel = l.id; boxMeant = inLayers() ? l.id : null; }
  // the rows stay (only their highlight moves): rebuilding them under a click would swallow a double-click (rename)
  if (!syncLayerSelection()) renderLayers();
  draw();
}
function layerName(kind) {
  const names = new Set(font.design.layers.map(l => l.name));
  let n = font.design.layers.filter(l => l.kind === kind).length + 1;
  while (names.has('Layer ' + n)) n++;
  return 'Layer ' + n;
}
// a new layer goes right above the current one, and above what is clipped to it (between them, it would take the clipped ones over)
function insertLayer(l) {
  clearBoardSel();
  const ls = font.design.layers, at = layerIndex(currentLayer().id);
  let to = at < 0 ? ls.length : at + 1;
  if (!l.clip) while (ls[to] && ls[to].clip) to++;
  ls.splice(to, 0, l);
}
// Ink goes where it can be seen. With a picture or text layer selected, a new stroke lands on the drawing layer just
// above it (a new one when there is none): never on an older drawing layer underneath, where the picture would hide it.
// The same with nothing selected, whatever is on the current drawing layer already, when a picture or shape covers it where
// the stroke starts or comes to (inkHop). Only a layer picked in Layers with that picture already over it is drawn on
// underneath: that is on purpose, and said.
let boxMeant = null;                    // the picture or shape last picked in Layers: right above it is where its ink goes, under what is over it
const inLayers = () => { const t = window.event && window.event.target; return !!(t && t.closest && t.closest('#p-layers')); };
let inkMeant = null;                    // { id, under }: the drawing layer last picked in Layers, and what was over it then
const inkOver = l => font.design.layers.slice(layerIndex(l.id) + 1).filter(b => isBox(b) && b.kind !== 'text');
// (picked by a press on the canvas: only what is there was meant, not to draw under a picture)
const inkPicked = l => { const ev = window.event; inkMeant = ev && ev.target === cv ? null : { id: l.id, under: new Set(inkOver(l).map(b => b.id)) }; };
// what would hide ink at p (a picture that lets what is below it show, by its blend or opacity, hides nothing)
function inkHider(p) {
  const l = designInk();
  if (!p || designSel || !l || l.clip || !l.visible || l.locked) return null;
  const known = inkMeant && inkMeant.id === l.id ? inkMeant.under : null;
  const over = inkOver(l).filter(b => {
    if (!b.visible || (b.opacity ?? 1) < 0.6 || (b.blend && b.blend !== 'source-over')) return false;
    const q = layerBox(b);
    return q && p.x >= q[0] && p.x <= q[2] && p.y >= q[1] && p.y <= q[3];
  });
  if (!over.length || (known && inkMeant.said && over.every(b => known.has(b.id)))) return null;      // (drawn under on purpose, and said: no need to read every layer's pixels at each move)
  const hit = pickStack(p).filter(b => over.includes(b)), top = hit.find(b => !known || !known.has(b.id)) || null;
  if (!top && hit[0] && !inkMeant.said) { inkMeant.said = true; toast(`Drawing under “${hit[0].name}”: “${l.name}” is below it in Layers`, 4000); }
  return top;
}
// the drawing layer over `sel` that takes the ink: the one just above it, else the current one when nothing is on it yet
// (it moves up), else a new one in the colour in hand. Never one clipped to the picture, and never between it and what is.
// held: no history step of its own (the stroke in hand has taken it)
let inkStep = null;                     // the step a new layer took: the stroke's own is the same one (checkpoint, app.js)
function inkCheckpoint() { if (fxHold) return; checkpoint(); inkStep = hist[hist.length - 1]; }
// (that press alone: Alt with the Shape tool over a picture draws nothing, and the next change took no step of its own: Esc in a drag put nothing back)
for (const type of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(type, () => { inkStep = null; }, type === 'pointerdown');
// how a drawing layer shows its ink, for a layer made in its place: its colour, a Tatreez layer's threads and stitches, the
// Wildstyle look (a line in blue thread turned red where it came to a picture)
const INK_LOOKS = ['color', 'tzThreads', 'tzLook', 'wildLook', 'wildParts'];
const inkLike = (to, from, more = []) => { for (const k of [...INK_LOOKS, ...more]) if (from && from[k]) to[k] = JSON.parse(JSON.stringify(from[k])); return to; };
function inkAbove(sel, held, home) {
  const ls = font.design.layers, cur = designInk(), hop = !designSel, look = l => JSON.stringify([l.color || '#111111', ...[...INK_LOOKS.slice(1), 'material'].map(k => l[k] || 0)]);
  // (home: the artboard a stroke in hand began on, null for none. When the picture is on another, or on none, the stroke is on none:
  // on the picture's, what lies off that would be cut; on its own, the layers of an artboard go together, under the picture again)
  const away = home !== undefined && (home || '') !== (sel.board || ''), board = away ? null : sel.board, group = away ? null : sel.group;
  let i = ls.indexOf(away && sel.group ? groupLayers(rootGroup(sel).id).pop() : sel) + 1;
  while (ls[i] && ls[i].clip) i++;
  const next = ls[i];
  let up = next && isInk(next) && next.visible && !next.locked && (next.group || '') === (group || '') && (next.board || '') === (board || '') && (!hop || look(next) === look(cur)) ? next : null;
  if (!up) {
    if (!held) inkCheckpoint();
    const spare = hop && isEmpty(cur) && isInk(cur) && !(ls[ls.indexOf(cur) + 1] || {}).clip;
    if (spare) { up = cur; ls.splice(ls.indexOf(cur), 1); i--; toast(`“${cur.name}” is now above “${sel.name}”, so what you draw shows`); }
    else { up = inkLike(newInkLayer(layerName('ink')), cur, hop ? ['material'] : []); toast('Drawing on a new layer above ' + sel.name); }
    for (const [k, v] of [['group', group], ['board', board]]) if (v) up[k] = v; else delete up[k];
    ls.splice(i, 0, up);
  }
  font.design.active = up.id; designSel = null;
  renderLayers(); scheduleSave();
  return up;
}
function inkForDrawing(p) {
  const sel = designSel ? layerById(designSel) : inkHider(p);
  if (!sel || sel.kind === 'ink') return;
  const from = designInk(), picked = designSel;
  let up = inkAbove(sel);
  if (picked) {
    // (picked in Layers: right above it is where it was meant to go. Only the one in hand, pressed or placed last: ink that starts or
    // comes to another picture over it goes above that one too)
    inkMeant = picked === boxMeant ? { id: up.id, under: new Set(inkOver(up).map(b => b.id)) } : null;
    const top = inkHider(p);
    if (top) up = inkAbove(top);
  }
  penAlong(from, up);
}
// (an outline half drawn goes along)
function penAlong(from, up) { if (penPath && from !== up && from.paths.includes(penPath)) { from.paths = from.paths.filter(q => q !== penPath); up.paths.push(penPath); } }
// a stroke in hand that comes to a picture over its layer: from there on, and from its start, it is on the layer above it
function inkHop(p, st) {
  if (!designing() || (typeof vecInk === 'function' && vecInk())) return;
  const top = inkHider(p);
  if (!top) return;
  const from = designInk();
  if (st) from.strokes = from.strokes.filter(q => q !== st);
  const up = inkAbove(top, !!st, from.board || null);
  if (st) up.strokes.push(st);
  penAlong(from, up);
}
// the same all the way from a to b (a straight line, a quick stroke whose points lie far apart): a picture crossed between them counts too
function inkHopAlong(a, b, st) {
  const n = clamp(Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * view.z / 12), 1, 300);
  for (let i = 1; i <= n; i++) inkHop({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }, st);
}
function addInkLayer() {
  checkpoint();
  const l = newInkLayer(layerName('ink'));
  insertLayer(l);
  font.design.active = l.id; inkMeant = null; designSel = null;
  renderLayers(); draw(); scheduleSave();
}
function deleteLayer(id) {
  const ls = font.design.layers, i = layerIndex(id);
  if (i < 0) return;
  checkpoint();
  const [gone] = ls.splice(i, 1);
  if (!ls.some(l => l.kind === 'ink')) ls.splice(Math.min(i, ls.length), 0, newInkLayer(layerName('ink')));     // a canvas keeps one ink layer to draw on
  if (designSel === id) designSel = null;
  if (font.design.active === id) { const below = ls.slice(0, i).reverse().find(l => l.kind === 'ink'); font.design.active = (below || ls.find(l => l.kind === 'ink')).id; }
  toast(`Deleted “${gone.name}” (Ctrl Z brings it back)`);
  renderLayers(); draw(); scheduleSave();
}
// a copy's name, numbered: Star, Star copy, Star copy 2 … (used: the names taken, added to)
const namesUsed = () => new Set([...font.design.layers, ...groupList()].map(o => o.name));
function copyName(name, used = namesUsed()) {
  const base = name.replace(/ copy( \d+)?$/, '').slice(0, 32) + ' copy';
  let out = base;
  for (let n = 2; used.has(out); n++) out = base + ' ' + n;
  used.add(out);
  return out;
}
function duplicateLayer(id) {
  const l = layerById(id);
  if (!l) return;
  checkpoint();
  const copy = { ...l, id: layerId(kindHook(l, 'letter')), ...(isBox(l) ? { x: l.x + 1, y: l.y + 1 } : {}), ...kindHook(l, 'copy') };
  lookCopy(l, copy);                    // (the copy's own settings: changing one does not change the other)
  copy.name = copyName(l.name);
  for (const k of ['strokes', 'paths']) if (Array.isArray(copy[k])) copy[k] = freshIds(copy[k]);      // (its strokes: ids of their own, placements kept)
  font.design.layers.splice(layerIndex(id) + 1, 0, copy);
  if (copy.kind === 'ink') font.design.active = copy.id; else designSel = copy.id;
  renderLayers(); draw(); scheduleSave();
}
// move a layer to index `to` in the bottom-first list
function moveLayer(id, to) {
  const ls = font.design.layers, i = layerIndex(id);
  to = clamp(to, 0, ls.length - 1);
  if (i < 0 || i === to) return;
  checkpoint();
  const [l] = ls.splice(i, 1);
  ls.splice(to, 0, l);
  renderLayers(); draw(); scheduleSave();
}
// visible / locked / opacity / name / paused. undoable: a history step first (an opacity drag makes one at its start)
function setLayer(id, props, undoable = true) {
  const l = layerById(id);
  if (!l) return;
  if (undoable) checkpoint();
  Object.assign(l, props);
  if ('name' in props) delete l.autoName;      // (a name given by hand stays: a renamed text was called by its words again at the next edit)
  if ('paused' in props) mediaPlayState(l);
  renderLayers(); draw(); scheduleSave();
}

/* ----- File > New design canvas, right-click menu, PNG export ----- */
// an empty canvas in design mode; the font and the lettering piece are kept (undo brings it back)
async function newDesignCanvas() {
  if (!designEmpty() && !await askDialog({ text: 'Start a new design canvas? The current drawing goes (Undo brings it back).', yes: 'New canvas', no: 'Cancel', focus: 'yes' })) return;
  smartDoneAll();
  checkpoint();
  font.design = newDesign(); designCache = new WeakMap(); designSel = null;
  if (!designing()) setMode('design');
  fitView(); renderLayers(); draw(); scheduleSave();
}

// right-click on the canvas: a row of icons for the everyday actions, a short list, the rest one step away
const CM_ICONS = {
  copy: '<rect x="5.5" y="5.5" width="8.5" height="8.5" rx="1.3"/><path d="M3.5 10.5H3A1.2 1.2 0 011.8 9.3V3A1.2 1.2 0 013 1.8h6.3a1.2 1.2 0 011.2 1.2v.5"/>',
  paste: '<rect x="2.5" y="3" width="11" height="11.5" rx="1.3"/><path d="M5.5 3V1.8h5V3"/><path d="M5.5 7.5h5M5.5 10.5h3.5"/>',
  flipH: '<path d="M8 1.5v13" stroke-dasharray="1.4 1.6"/><path d="M5.8 4L2 12h3.8zM10.2 4L14 12h-3.8z"/>',
  flipV: '<path d="M1.5 8h13" stroke-dasharray="1.4 1.6"/><path d="M4 5.8L12 2v3.8zM4 10.2L12 14v-3.8z"/>',
  fit: '<path d="M1.5 5V1.5H5M11 1.5h3.5V5M14.5 11v3.5H11M5 14.5H1.5V11"/><rect x="5" y="5" width="6" height="6" rx="1"/>',
  trash: '<path d="M2.5 4h11M6 4V2.3h4V4M4 4l.7 9.7h6.6L12 4"/><path d="M6.8 6.6v4.6M9.2 6.6v4.6"/>',
  tf: '<path d="M4.5 3h7M4.5 13h7M3 4.5v7M13 4.5v7"/><rect x="1.5" y="1.5" width="3" height="3"/><rect x="11.5" y="1.5" width="3" height="3"/><rect x="1.5" y="11.5" width="3" height="3"/><rect x="11.5" y="11.5" width="3" height="3"/>',
  place: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><circle cx="5.5" cy="6.2" r="1.2"/><path d="M2 12l4-3.5 3 2.5 2-1.6 3.5 2.6"/>',
  layer: '<path d="M8 2l6 3-6 3-6-3z"/><path d="M2 8.2l6 3 2-1M12.5 9.5v5M10 12h5"/>',
  raster: '<path d="M2.5 2.5h11v11h-11z"/><path d="M2.5 6.2h11M2.5 9.8h11M6.2 2.5v11M9.8 2.5v11"/>',
  export: '<path d="M8 10V1.8M5 4.8l3-3 3 3"/><path d="M3 8.5v5.5h10V8.5"/>',
  board: '<path d="M4.5 1.5v13M11.5 1.5v13M1.5 4.5h13M1.5 11.5h13"/>',
  more: '<circle cx="3.5" cy="8" r=".9"/><circle cx="8" cy="8" r=".9"/><circle cx="12.5" cy="8" r=".9"/>',
  play: '<path d="M5 3l8 5-8 5z"/>',
  pause: '<path d="M5.5 3v10M10.5 3v10"/>',
};
const cmSvg = k => `<svg viewBox="0 0 16 16">${CM_ICONS[k]}</svg>`;
// an artboard's own rows: right-click › its name, or with the Artboard tool
const boardRows = (b, x, y) => [
  { label: `Export PNG${boardBleed(b) ? ' with bleed' : ''} (${boardOutPx(b).join(' × ')} px)`, run: () => exportBoardPNG(b) },
  { label: `Export SVG${boardBleed(b) ? ' with bleed' : ''}`, run: () => exportBoardSVG(b) },
  ...pdfMenuRows(b, 'Export '),
  ...(typeof tzChartRows === 'function' ? tzChartRows(b, 'Export ') : []),      // (its Tatreez layers' stitch chart: app-tatreez-chart.js)
  boardBleed(b) && { label: `Export PNG trimmed (${boardOutPx(b, true).join(' × ')} px)`, run: () => exportBoardPNG(b, 1, true) },
  { label: 'Rasterize to one picture', run: () => rasterBoard(b) },
  'sep',
  ...boardMenuRows(b),      // (duplicate, copy, paste: app-boards.js)
  'sep',
  { label: 'Colour label…', run: () => boardColorMenu(b, x, y, false) },
  { label: b.locked ? 'Unlock artboard size' : 'Lock artboard size', run: () => setBoard(b, { locked: !b.locked }) },
  { label: `Delete “${b.name}”`, run: () => deleteBoard(b.id) },
];
function designMenu(e) {
  const ga = guideAt(gpos(e));      // a guide: its own menu
  if (ga) return openPop([
    { label: `Move ${ga.axis === 'x' ? 'vertical' : 'horizontal'} guide to…`, run: () => promptGuide(ga) },
    { label: 'Delete guide', run: () => deleteGuide(ga.id) },
    'sep', ...guideMenuItems(),
  ], e.clientX, e.clientY);
  const empty = designEmpty(), at = gpos(e), l = mediaAt(at), ink = designInk(), bd = typeof boardAt === 'function' ? (boardLabelAt(at) || (l ? null : boardAt(at))) : null;
  const x = e.clientX, y = e.clientY, sub = items => Object.assign(() => openPop(items.filter(Boolean), x, y), { items });
  if (tool === 'board') { const b = boardLabelAt(at) || boardAt(at); if (b) { selectBoard(b.id); return openPop(boardRows(b, x, y).filter(Boolean), x, y); } }      // (the Artboard tool: the artboard's, not a layer's that lies on it)
  const pick = () => { setTool('move'); selectLayer(l.id); };
  // on one of several selected layers: what can be done with all of them, as in Layers (it was the pressed one's own menu, so
  // Group and Combine shapes were not there, and Convert to path took only the one)
  const sel = msIds().length > 1 || currentGroup() ? selLayers() : [], hit = sel.length && pickStack(at)[0], many = sel.length === 1 ? 'layer' : `${sel.length} layers`;
  if (hit && sel.includes(hit)) return openPop([
    { icons: [
      { svg: cmSvg('copy'), label: `Copy ${many}`, kbd: 'Ctrl C', run: copyAny },
      { svg: cmSvg('paste'), label: 'Paste', kbd: 'Ctrl V', run: pasteMenu },
      { svg: cmSvg('fit'), label: zoomInkName(), kbd: 'Shift 2', run: zoomToInk },
    ] },
    ...layerMenuItems(true).filter(it => it.label !== 'Copy'),
    'sep',
    { svg: cmSvg('export'), label: sel.length > 1 ? `Export ${many} as one PNG` : 'Export layer as PNG', run: () => exportLayersPNG(sel) },
  ], x, y);
  const flip = k => () => { checkpoint(); if (l[k]) delete l[k]; else l[k] = true; draw(); scheduleSave(); };
  const boxOk = l && isBox(l) && !l.locked;
  // (nothing here yet: what can be put here comes first; else after what is there)
  const blank = !l && isEmpty(ink), news = [{ svg: cmSvg('place'), label: 'Place image…', run: () => $('#mediaIn').click() }, { svg: cmSvg('layer'), label: 'New layer', run: addInkLayer }];
  const tf = boxOk ? tfMenuItems(l).filter(it => it !== 'sep' && !/^Flip/.test(it.label)) : [];
  openPop([
    { icons: [
      l ? { svg: cmSvg('copy'), label: `Copy “${l.name}”`, kbd: 'Ctrl C', run: () => { pick(); copyAny(); } }
        : { svg: cmSvg('copy'), label: 'Copy layer drawing', kbd: 'Ctrl C', disabled: isEmpty(ink), run: copyAny },
      { svg: cmSvg('paste'), label: 'Paste', kbd: 'Ctrl V', run: pasteMenu },
      boxOk && { svg: cmSvg('flipH'), label: 'Flip horizontally', run: flip('flipX') },
      boxOk && { svg: cmSvg('flipV'), label: 'Flip vertically', run: flip('flipY') },
      { svg: cmSvg('fit'), label: zoomInkName(), kbd: 'Shift 2', disabled: empty, run: zoomToInk },
      l ? { svg: cmSvg('trash'), label: `Delete “${l.name}”`, danger: true, run: () => deleteLayer(l.id) }
        : bd ? { svg: cmSvg('trash'), label: `Delete “${bd.name}”`, danger: true, run: () => deleteBoard(bd.id) }
        : { svg: cmSvg('trash'), label: `Delete “${ink.name}”`, kbd: 'Del', danger: true, run: () => deleteLayer(ink.id) },
    ] },
    ...(blank ? [...news, 'sep'] : []),
    ...(!l ? strokeMenuItems() : []),      // the strokes selected in the drawing (app-strokes.js)
    ...(l ? kindHook(l, 'menu', sub) : []),      // (its kind's own: play, edit text, wildstyle, 3D frame)
    !l && inkUsesWild(ink) && !ink.locked && { label: 'Wildstyle look', more: true, run: sub([{ label: 'Off (plain ink)', checked: !ink.wildLook, run: () => setWildLook(ink, null) }, ...WILD_LOOKS.map(([k, name]) => ({ label: name, checked: ink.wildLook === k, run: () => setWildLook(ink, k) })), ink.wildLook && { label: 'Parts', more: true, run: sub(WILD_LOOK_PARTS.map(([k, name]) => ({ label: name, checked: !(ink.wildParts && ink.wildParts[k] === false), run: () => setWildPart(ink, k) }))) }]) },      // (the Wildstyle brush's strokes painted like a real piece: app-wild.js)
    ...(!l && typeof tzMenuRows === 'function' ? tzMenuRows(e) : []),      // (Tatreez brush in hand: Build motif…, app-tatreez.js)
    ...(!l && typeof tzChartRows === 'function' ? tzChartRows(ink, 'Export ') : []),      // (its stitch chart: app-tatreez-chart.js)
    depthIsPic(l) && !l.locked && { svg: picSvg('cutout'), label: 'Picture tools', more: true, run: sub(PIC_ROWS.map(p => p.row(l, x, y)).filter(Boolean).map(it => ({ ...it, run: () => { pick(); it.run(x, y); } }))) },      // (Remove background, Select object, Erase, Crop…: the Layer Style window's Picture list)
    (depthIsPic(l) || fxPicBelow(l)) && { svg: picSvg('pic'), label: 'Depth Map & picture…', run: () => { pick(); openFx({ kind: 'layer', layer: l }, 'depth'); } },
    seeThruPic(l) && { svg: `<svg viewBox="0 0 16 16">${SEETHRU_ICON}</svg>`, label: seeThruLabel(l), run: () => { pick(); seeThru(l, x, y); } },
    pmPicItem(l),      // (app-frame3d-match.js)
    'sep',
    (l || !empty) && !msIds().length && { label: 'Layer Style…', kbd: 'Shift F', run: () => { if (l) pick(); openFx({ kind: 'layer', layer: l || currentLayer() }); } },      // (shadow, stroke, glow…: it was only in the row's menu in Layers)
    tf.length && { svg: cmSvg('tf'), label: 'Transform', kbd: 'Ctrl T', more: true, run: sub(tf) },
    ...(typeof clipAlphaItems === 'function' ? clipAlphaItems(l || ink) : []),      // (clip to the layer below, Lock transparent pixels: app-alphalock.js)
    ...(!l ? inkVecRow(ink) : []),      // (app-vector.js)
    { svg: cmSvg('raster'), label: 'Rasterize', disabled: empty, sub: () => rasterMenu(msIds().length ? null : l) },      // (app-raster.js)
    l && styleHas(l) && !msIds().length && styleRows([l])[0], l && styleClip && !msIds().length && styleRows([l])[1],      // (Copy / Paste Layer Style: app-fx.js)
    ...(l && !msIds().length ? bsRows(l) : []),      // (Save as brush shape: app-brushshape.js)
    bd && { svg: cmSvg('board'), label: `“${bd.name}”`, more: true, run: sub(boardRows(bd, x, y)) },
    'sep',
    ...(blank ? [] : news),
    { svg: cmSvg('export'), label: 'Export', more: true, disabled: empty, run: sub([
      { label: 'PNG at 2×', run: () => exportDesignPNG(2) },
      { label: 'SVG', run: exportDesignSVG },
      { label: 'PDF', run: () => exportBoardPDF(null) },
      (l || !isEmpty(ink)) && { label: `Only “${(l || ink).name}” as PNG`, run: () => exportLayersPNG([l || ink]) },
      'sep',
      { label: (l || !isEmpty(ink)) ? `Copy “${(l || ink).name}” as SVG` : 'Copy as SVG', run: () => copySVG(l || (isEmpty(ink) ? null : ink)) },
      { label: 'Copy drawing as SVG', run: () => copySVG(null) },
    ]) },
    { svg: cmSvg('more'), label: 'More', more: true, run: sub([
      l && { label: `Select “${l.name}”`, run: pick },
      depthIsPic(l) && { label: 'Extract layout grid…', run: () => { pick(); extractLayout(l); } },
      l && 'sep',
      { label: 'New artboard', kbd: 'Shift V', run: () => setTool('board') },
      { label: 'New guide…', run: () => promptGuide(null) },
      (font.design.boards || []).length && { label: 'Layout grid…', run: () => openLayoutDlg(bd) },
      { label: 'Layers…', kbd: 'Y', run: () => togglePanel('layers', true) },
      'sep',
      { label: 'Zoom to 100%', kbd: 'Shift 0', run: () => zoomToPct(100) },
      { label: `Clear “${ink.name}”`, disabled: isEmpty(ink), run: () => runAct('clear') },
    ]) },
  ].filter(Boolean).filter((it, i, a) => !(it === 'sep' && a[i - 1] && a[i - 1].icons)), x, y);      // (no rule right under the icons)
}

// Every visible layer as it shows (a GIF or video at the frame on screen now), on the canvas background (transparent
// when the background is set so), cropped to
// the pixels it paints. scale 1 = 100% zoom.
// the canvas as a PNG-ready picture at scale (null: nothing drawn); room is left for styles that reach out (Layer Style)
function designPNG(scale) { return matAt(Z100 * scale, () => expNow(designPNGSteps(scale))); }
// (step by step, each a drawing that can be made again: a file's waits for its materials between them, app-export.js)
function* designPNGSteps(scale) {
  const b = yield () => designBox();
  if (!b) return null;
  const c = yield* designPicture(b, scale);
  // (what counts as drawn may lie far past what shows, hidden by a mask, clipped away, an empty artboard: when that room made
  // the picture smaller, it is drawn again on what shows)
  const full = Z100 * scale, m = 1.5 / c.ppu, on = (v, o) => o + Math.floor((v - m - o) * full) / full;      // (a pixel of the small one more on each side; b's corner stays on a whole pixel)
  const t = [on(c.x0, b[0]), on(c.y0, b[1]), c.x0 + c.width / c.ppu + m, c.y0 + c.height / c.ppu + m];
  return c.ppu < full - 1e-6 && c.width * c.height < 12e6 ? yield* designPicture(t, scale, true) : c;
}
// how far the layers' own painting goes past their boxes: a text round a circle, its echoes, a panel behind it (they were cut off)
const ownReachAll = () => Math.max(0, ...font.design.layers.map(l => { const b = l.visible && l.kind === 'text' && layerBounds(l); return b ? kindHook(l, 'pad', b) : 0; }));
function* designPicture(b, scale, shown) {
  // The room styles might reach (fxReachAll: the design's widest, a Volume or a long shadow) is only where to look: a small
  // paint first finds where the pixels really are, and the picture is that box. Padding every side by it made a frame far
  // bigger than the drawing, and past the size limit the whole picture, drawing too, was made smaller.
  const seen = shown ? null : yield () => { const pad = 1 + fxReachAll() + ownReachAll(); return matAt(Z100 * scale, () => designSeen([b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad])); };
  let x0 = Math.min(b[0], seen ? seen[0] : b[0]), y0 = Math.min(b[1], seen ? seen[1] : b[1]);
  const x1 = Math.max(b[2], seen ? seen[2] : b[2]), y1 = Math.max(b[3], seen ? seen[3] : b[3]);
  let ppu = Z100 * scale;
  const maxPx = 16e6;
  if ((x1 - x0) * (y1 - y0) * ppu * ppu > maxPx) ppu = Math.sqrt(maxPx / ((x1 - x0) * (y1 - y0)));
  // That box has a spare pixel of the small paint on each side, several of the picture's: cut to the pixels really painted,
  // or the background shows as a frame round a picture that fills the canvas. The drawing's own edge lies on a whole pixel.
  x0 = b[0] - Math.ceil((b[0] - x0) * ppu - 1e-6) / ppu; y0 = b[1] - Math.ceil((b[1] - y0) * ppu - 1e-6) / ppu;
  const E = yield () => matAt(Z100 * scale, () => designEdges(x0, y0, Math.max(1, Math.ceil((x1 - x0) * ppu - 1e-6)), Math.max(1, Math.ceil((y1 - y0) * ppu - 1e-6)), ppu));
  x0 += E[0] / ppu; y0 += E[1] / ppu;
  return yield () => matAt(Z100 * scale, () => designPaint(x0, y0, E, ppu));
}
function designPaint(x0, y0, E, ppu) {
  const out = document.createElement('canvas');
  out.width = E[2] - E[0]; out.height = E[3] - E[1];
  const g = out.getContext('2d');
  if (font.design.bg && font.design.bg !== 'transparent') { g.fillStyle = font.design.bg; g.fillRect(0, 0, out.width, out.height); }
  g.setTransform(ppu, 0, 0, ppu, -x0 * ppu, -y0 * ppu);
  boardSheets(g);
  drawDesignLayers(g, true);
  out.ppu = ppu; out.x0 = x0; out.y0 = y0;      // (where it lies on the canvas, in units)
  return out;
}
// the pixels [x0, y0, x1, y1) the visible layers paint in a picture of w x h px from (ox, oy) in units at ppu (none: all of it).
// A straight edge that covers its last row or column only in part (a picture that ends between two pixels) goes without it:
// it would be a pale line along the side.
function designEdges(ox, oy, w, h, ppu) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(ppu, 0, 0, ppu, -ox * ppu, -oy * ppu);
  boardSheets(g);
  drawDesignLayers(g, true);
  let d;
  try { d = g.getImageData(0, 0, w, h).data; } catch (e) { return [0, 0, w, h]; }      // (a picture that blocks reading: the export says so)
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (d[i]) { if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (y < y0) y0 = y; y1 = y + 1; }
  if (x1 <= x0) return [0, 0, w, h];
  const a = (x, y) => d[(y * w + x) * 4 + 3];
  // (n pixels along a side: most of them covered in part, with a solid one right inside)
  const soft = (n, edge, inner) => { let k = 0; for (let i = 0; i < n; i++) if (edge(i) < 250 && inner(i) >= 250) k++; return k > n * 0.6; };
  const W = x1 - x0, H = y1 - y0, X0 = x0, Y0 = y0, X1 = x1, Y1 = y1;
  if (W > 2) { if (soft(H, i => a(X0, Y0 + i), i => a(X0 + 1, Y0 + i))) x0++; if (soft(H, i => a(X1 - 1, Y0 + i), i => a(X1 - 2, Y0 + i))) x1--; }
  if (H > 2) { if (soft(W, i => a(X0 + i, Y0), i => a(X0 + i, Y0 + 1))) y0++; if (soft(W, i => a(X0 + i, Y1 - 1), i => a(X0 + i, Y1 - 2))) y1--; }
  return [x0, y0, x1, y1];
}
// the part of R (units) the visible layers paint, from a paint of about a million pixels, a pixel of it spare on each side (null: none)
function designSeen(R) {
  const w = R[2] - R[0], h = R[3] - R[1], ppu = Math.sqrt(1e6 / (w * h));
  if (!(ppu > 0) || !isFinite(ppu)) return null;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * ppu)); c.height = Math.max(1, Math.ceil(h * ppu));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(ppu, 0, 0, ppu, -R[0] * ppu, -R[1] * ppu);
  boardSheets(g);
  drawDesignLayers(g, true);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) if (d[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  return [R[0] + (x0 - 1) / ppu, R[1] + (y0 - 1) / ppu, R[0] + (x1 + 2) / ppu, R[1] + (y1 + 2) / ppu];
}
// these layers alone, cropped to what they show, with their styles; no background
function exportLayersPNG(ls) { return expRun(function* () {
  const ids = ls.map(l => l.id), name = (ls.length === 1 ? ls[0].name || 'Layer' : fileBase()).replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.png';
  if ((yield mediaAllReady()) < 0) return expSay('Not exported: some pictures are still loading, try again in a moment');
  const pic = yield () => layersPicture(ids, { flat: true, uncut: true });
  if (!pic) return expSay('Nothing to export: it is hidden or empty');
  const blob = yield expBlob(pic.canvas);
  if (!blob) return expSay('Could not export: a picture on the canvas blocks it');
  expSave(blob, name, 'image/png');
  expSay(`Exported ${pic.canvas.width} × ${pic.canvas.height} px to ${name}`);
}); }
function exportDesignPNG(scale) { return expRun(function* () {
  const name = fileBase() + '.png', unread = yield mediaAllReady();      // (a picture still loading would be left out of the file)
  if (unread < 0) return expSay('Not exported: some pictures are still loading, try again in a moment');
  const out = yield* designPNGSteps(scale);
  if (!out) return expSay('Draw something before exporting');
  const got = out.ppu / Z100, blob = yield expBlob(out);
  if (!blob) return expSay('Could not export: a picture on the canvas blocks it');
  expSave(blob, name, 'image/png');
  expSay(got < scale - 0.01 ? `Exported at ${got.toFixed(1)}× to stay within size limits` : `Exported ${out.width} × ${out.height} px to ${name}`);
}); }
