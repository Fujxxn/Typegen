// Typegen app: transform modes for pictures and text boxes (design mode, Move tool). Shares one scope with the other
// app files (classic scripts, loaded in order by index.html); everything here runs from handlers and draw(), so it may
// call app-design.js freely and app-design.js calls back into it.
//
// The transform handles come only with Ctrl T (like Photoshop): until then a selected picture or text shows its outline and
// size, and the Move tool just moves it. (A text box being typed in, or under the Text tool, keeps its frame's handles: they
// set the paragraph's width.) Ctrl T starts Free transform, which picks by modifier keys on the box's handles:
//   corner: resize, proportional (Shift: free; Alt: from the centre)   side: stretch one way (Shift: proportional; Alt: from the centre)
//   Ctrl + corner: distort (that corner alone)   Ctrl + Alt + corner: perspective   Ctrl + side: skew along that edge
//   round handle above the box, or just outside a corner: turn (Shift: steps of 15 degrees)
// Ctrl T again (or right-click › Transform) steps through modes in which a plain drag does one thing: Rotate, Skew,
// Distort, Perspective, or Warp (a 4 × 4 grid of points: drag a point, or drag the picture itself to bend it there).
// Enter applies and ends it; Escape puts the layer back as it was at Ctrl T (every step since is undone). Picking another
// layer or another tool applies it too.

/* ---------------- transform modes ---------------- */
const TF_MODES = [['free', 'Free transform'], ['rotate', 'Rotate'], ['skew', 'Skew'], ['distort', 'Distort'], ['persp', 'Perspective'], ['warp', 'Warp']];
const TF_TIPS = {
  free: 'drag a corner or a side · Enter applies, Esc puts it back',      // (the keys are on the card beside a handle)
  rotate: 'Drag anywhere on it to turn (Shift: 15° steps) · Enter to apply',
  skew: 'Drag a side or corner to slant (Alt: about the centre) · Enter to apply',
  distort: 'Drag a corner anywhere · Enter to apply',
  persp: 'Drag a corner: its neighbour moves the other way · Enter to apply',
  warp: 'Drag a grid point, or the picture itself to bend it · Enter to apply',
};
let tfMode = 'free', tfModeId = null, tfStart = 0;      // tfModeId: the layer being transformed (null: none); tfStart: history length at Ctrl T
const tfActive = l => !!(l && tfModeId === l.id);
const tfModeOf = l => (tfActive(l) ? tfMode : 'free');
const tfModeName = m => TF_MODES.find(t => t[0] === m)[1];
// the box's handles show (and take presses): while it is transformed, or a text box's frame with the Text tool or while typed in
// (a paragraph box keeps its frame handles under the Move tool too, as in Figma: its area can be changed any time after it is put down)
const boxHandles = l => tfActive(l) || !!(l && l.kind === 'text' && designing() && (tool === 'text' || (tool === 'move' && l.bw) || (textEd && textEd.l === l))) || !!(l && l.kind === 'shape' && designing() && tool === 'shapes');
function tfBegin(l) { if (tfActive(l)) return; tfStart = hist.length; tfMode = 'free'; tfModeId = l.id; }
function setTfMode(m, l = selMedia()) {
  if (!l || l.locked) return;
  if (typeof setTool === 'function' && tool !== 'move') setTool('move');
  tfBegin(l);
  if ((m === 'distort' || m === 'persp') && l.plane && typeof planeDetach === 'function') { checkpoint(); planeDetach(l); toast('Taken off the surface: it keeps its corners'); }      // (a hand-made distortion replaces the surface's, one undo step; a turn, slant or warp takes it off when it happens)
  tfMode = m;
  toast(`${tfModeName(m)}: ${TF_TIPS[m]}`);
  draw();
}
// Enter: keep it as it is now. Escape (cancel): every history step since Ctrl T is undone.
function tfEnd(cancel) {
  if (tfModeId == null) return false;
  const n = Math.max(0, hist.length - tfStart);
  { const t = $('#toast'), said = `${tfModeName(tfMode)}: `; if (!t.hidden && t.textContent.startsWith(said)) t.hidden = true; }      // (what it says to do is done)
  tfModeId = null; tfMode = 'free';
  if (cancel) undoNow(n);
  tfHintHide();
  draw();
  return true;
}
// Ctrl T: the first press starts Free transform, each next one steps to the next mode
function stepTfMode(dir) {
  const l = selMedia();
  if (!l || l.locked) return false;
  if (!tfActive(l)) { setTfMode('free', l); return true; }
  const i = TF_MODES.findIndex(t => t[0] === tfModeOf(l)), next = TF_MODES[(i + dir + TF_MODES.length) % TF_MODES.length][0];
  setTfMode(next, l);
  return true;
}
// a transform ends (applied) when its layer is no longer the selected one, or another tool is picked; checked as it draws
function tfCheck() {
  if (tfModeId == null || tfBusy) return;
  const s = selMedia();
  if (!s || s.id !== tfModeId || tool !== 'move' || !designing()) { tfModeId = null; tfMode = 'free'; tfHintHide(); }
}
let tfBusy = false;                     // (rasterizing: the text layer is being swapped for its picture)
// Text stays live text in every mode: Distort, Perspective and Warp keep it typed text too (drawn through its corners
// or grid by paintWarped; the caret and the selection follow through boxPoint / boxBack). Rasterize text (its menus) is
// for when a picture is wanted: the text becomes a picture layer in its place, drawn exactly as it shows (letters,
// outline, background, material, echo). The layer's own turn, slant, opacity, blend, clipping, shadow, flip and
// adjustments carry over unchanged.
const TF_RASTER = { distort: 'Distort', persp: 'Perspective', warp: 'Warp' };
const textPad = l => (layerOutline(l).on ? layerOutline(l).width : 0) + l.size * 0.15 + textBgReach(l);      // room for an outline, overhanging letters, the background
async function rasterThen(l, why, then) {
  if (!l || l.kind !== 'text' || l.locked) return;
  if (textEd && textEd.l === l) commitText();
  const name = l.name || 'Text', ok = await askDialog({ text: (why ? `${TF_RASTER[why]} needs “${name}” as a picture. ` : '') + `Rasterize “${name}”? It will no longer be editable as text (Undo brings it back).`, yes: 'Rasterize', no: 'Cancel', focus: 'yes', primary: 'yes' });
  if (!ok) return;
  tfBusy = true;
  let nl = null;
  try { nl = await rasterizeText(l); } finally { tfBusy = false; }
  if (nl && then) then(nl);
}
async function rasterizeText(l) {
  const b = boxOf(l), m = textPad(l);
  const ppu = Math.min(Z100 * 2, 4096 / Math.max(b.w + 2 * m, b.h + 2 * m));      // (twice the 100% size, up to 4096 px)
  const cw0 = Math.max(2, Math.ceil((b.w + 2 * m) * ppu)), ch0 = Math.max(2, Math.ceil((b.h + 2 * m) * ppu));
  const c = document.createElement('canvas'); c.width = cw0; c.height = ch0;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(ppu, 0, 0, ppu, -(b.x - m) * ppu, -(b.y - m) * ppu);
  paintLayer(g, { ...l, _editing: false, flipX: false, flipY: false }, true, true);      // (plain: its letters as they look; opacity, shadow and adjustments stay layer settings)
  // cropped to the pixels that are there (unless it is already distorted: its corners are pinned to its box)
  let x0 = 0, y0 = 0, x1 = cw0, y1 = ch0;
  if (!warpOf(l) && !meshOf(l)) {
    const d = g.getImageData(0, 0, cw0, ch0).data;
    x0 = cw0; y0 = ch0; x1 = 0; y1 = 0;
    for (let y = 0; y < ch0; y++) for (let x = 0; x < cw0; x++) if (d[(y * cw0 + x) * 4 + 3]) { if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (y < y0) y0 = y; if (y >= y1) y1 = y + 1; }
    if (x1 <= x0) { toast('Nothing to rasterize: the text is empty'); return null; }
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(cw0, x1 + 1); y1 = Math.min(ch0, y1 + 1);
  }
  const out = document.createElement('canvas'); out.width = x1 - x0; out.height = y1 - y0;
  out.getContext('2d').drawImage(c, -x0, -y0);
  const blob = await new Promise(r => out.toBlob(r, 'image/png'));
  const file = new File([blob], (l.name || 'Text').slice(0, 36) + '.png', { type: 'image/png' });
  const e = await decodeMedia(file, 'image', file.name);
  const id = layerId('m');
  Object.assign(e, { status: 'ready', blob: file });
  MEDIA.set(id, e);
  mediaPut(id, { blob: file, name: file.name, kind: 'image' }).catch(() => toast('Shown but not kept for next time: browser storage is full or turned off'));
  const nl = { id: layerId('M'), kind: 'media', name: l.name || 'Text', visible: l.visible, locked: false, opacity: l.opacity, paused: false,
    media: { id, type: 'image', name: file.name, pw: e.pw, ph: e.ph }, x: b.x - m + x0 / ppu, y: b.y - m + y0 / ppu, w: out.width / ppu, h: out.height / ppu };
  for (const k of ['blend', 'clip', 'flipX', 'flipY', 'rot', 'skx', 'sky', 'mesh', 'shadow', 'adj', 'board', 'pin']) if (l[k] !== undefined) nl[k] = JSON.parse(JSON.stringify(l[k]));
  if (warpOf(l)) nl.warp = l.warp.slice();
  if (l.group) nl.group = l.group;
  if (tfOn(l)) {                        // (cropped off centre: slid so the letters stay exactly where the turn and slant put them)
    const c0 = tfCentre(l), c1 = [nl.x + nl.w / 2, nl.y + nl.h / 2], M = tfMat(l), dx = c1[0] - c0[0], dy = c1[1] - c0[1];
    nl.x += M[0] * dx + M[2] * dy - dx; nl.y += M[1] * dx + M[3] * dy - dy;
  }
  checkpoint();
  lmCarry(l, nl);                       // (its layer mask, in the picture's frame: app-layermask.js)
  const ls = font.design.layers, i = ls.indexOf(l);
  ls.splice(i < 0 ? ls.length : i, i < 0 ? 0 : 1, nl);
  designSel = nl.id;
  if (tfModeId === l.id) tfModeId = nl.id;      // (a transform under way goes on with the picture; Esc still undoes back past the rasterizing)
  draw(); layersSoon(); scheduleSave();
  toast(`“${nl.name}” is a picture now`);
  return nl;
}
// the Transform part of the right-click menu on a picture or text box
function tfMenuItems(l) {
  if (!l || !isBox(l) || l.locked) return [];
  const cur = tfModeOf(l), on = l.rot || l.skx || l.sky || warpOf(l) || meshOf(l);
  return [
    ...TF_MODES.map(([m, label]) => ({ label: m === 'free' ? 'Free transform' : `Transform: ${label}`, kbd: m === 'free' ? 'Ctrl T' : undefined, checked: tfActive(l) && cur === m, run: () => { setTool('move'); selectLayer(l.id); setTfMode(m, l); } })),
    tfActive(l) && { label: 'Apply transform', kbd: 'Enter', run: () => tfEnd(false) },
    tfActive(l) && { label: 'Cancel transform', kbd: 'Esc', run: () => tfEnd(true) },
    { label: 'Flip horizontally', run: () => { checkpoint(); if (l.flipX) delete l.flipX; else l.flipX = true; draw(); scheduleSave(); } },
    { label: 'Flip vertically', run: () => { checkpoint(); if (l.flipY) delete l.flipY; else l.flipY = true; draw(); scheduleSave(); } },
    on && { label: 'Reset shape', run: () => { checkpoint(); delete l.rot; delete l.skx; delete l.sky; delete l.warp; delete l.mesh; draw(); layersSoon(); scheduleSave(); } },
    'sep',
  ].filter(Boolean);
}

/* ----- text resized in proportion: its size and every setting measured in units scale together ----- */
const TEXT_UNITS = ['indentL', 'indentR', 'indentFirst', 'spaceBefore', 'spaceAfter', 'echoX', 'echoY', 'shift'];
const textUnits = l => (l.kind !== 'text' ? null : Object.fromEntries(TEXT_UNITS.filter(k => l[k] != null && Number.isFinite(+l[k])).map(k => [k, +l[k]])));
function scaleText(l, r, k) {           // r: the drag's start (r.size, r.units)
  l.size = r.size * k;
  for (const key in r.units || {}) l[key] = Math.round(r.units[key] * k * 1000) / 1000;
}

/* ----- the warp grid: a bicubic Bézier patch of 16 points over the box ----- */
// mesh is 32 numbers: how far each of the 16 points (row by row, top-left first) sits from its place on an even 4 × 4
// grid, in fractions of the box. The even grid draws the box unchanged; the patch then goes through the box's distort /
// perspective corners and its turn, so the warp keeps its shape when the box is resized, turned or distorted.
const meshOf = l => (Array.isArray(l.mesh) && l.mesh.length === 32 ? l.mesh : null);
function meshPts(l, m = meshOf(l)) { const P = []; for (let k = 0; k < 16; k++) P.push([(k % 4) / 3 + (m ? m[k * 2] : 0), ((k / 4) | 0) / 3 + (m ? m[k * 2 + 1] : 0)]); return P; }
const bern3 = t => { const s = 1 - t; return [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; };
function patchAt(P, u, v, on = 1) {
  // (on: how far outside the box the curve still counts; past it what lies there is only moved along with it, not bent:
  // the curve itself runs away there)
  const cu = clamp(u, -on, 1 + on), cw = clamp(v, -on, 1 + on);
  if (cu !== u || cw !== v) { const p = patchAt(P, cu, cw, on); return [p[0] + u - cu, p[1] + v - cw]; }
  const bu = bern3(u), bv = bern3(v);
  let x = 0, y = 0;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const w = bu[i] * bv[j], p = P[j * 4 + i]; x += w * p[0]; y += w * p[1]; }
  return [x, y];
}
// (u, v) of the unit square -> the box's own frame (before the turn): through the patch, then the distort corners
function boxMap(l) {
  const q = squareToQuad(boxQuad(l));
  if (!q) return null;
  if (!meshOf(l)) return q;
  const P = meshPts(l), on = l.echoN ? 0.25 : 1;      // (an echo steps far from the box)
  return (u, v) => { const s = patchAt(P, u, v, on); return q(s[0], s[1]); };
}
// a point of the upright box -> where it is on the canvas, through the warp grid, the distort corners and the turn; and back
function boxPoint(l, x, y) {
  if (!warpOf(l) && !meshOf(l)) return tfPoint(l, x, y);
  const b = boxOf(l), f = boxMap(l);
  if (!f || !(b.w > 0) || !(b.h > 0)) return tfPoint(l, x, y);
  const q = f((x - b.x) / b.w, (y - b.y) / b.h);
  return tfPoint(l, q[0], q[1]);
}
function boxBack(l, x, y) {
  const q = tfBack(l, x, y);
  if (!warpOf(l) && !meshOf(l)) return q;
  const b = boxOf(l), inv = quadInverse(l);
  if (!inv || !(b.w > 0) || !(b.h > 0)) return q;
  let s = inv(q[0], q[1]);
  if (meshOf(l)) s = patchInverse(meshPts(l), s);
  return [b.x + s[0] * b.w, b.y + s[1] * b.h];
}
// the box's own frame -> the unit square, through the distort corners only (the inverse of the perspective mapping)
function quadInverse(l) {
  const q = squareToQuad(boxQuad(l));
  if (!q) return null;
  const [a, b, c, d, e, f, g, h] = q.H, A = e - f * h, B = c * h - b, C = b * f - c * e, D = f * g - d, E = a - c * g, F = c * d - a * f, G = d * h - e * g, Hh = b * g - a * h, I = a * e - b * d;
  return (x, y) => { const k = G * x + Hh * y + I || 1e-12; return [(A * x + B * y + C) / k, (D * x + E * y + F) / k]; };
}
// the patch's (u, v) at unit-square point s (Newton's method from s itself; the patch is gentle, a few steps do)
function patchInverse(P, s) {
  let u = s[0], v = s[1];
  for (let it = 0; it < 12; it++) {
    const p = patchAt(P, u, v), ex = p[0] - s[0], ey = p[1] - s[1];
    if (ex * ex + ey * ey < 1e-12) break;
    const e = 1e-4, pu = patchAt(P, u + e, v), pv = patchAt(P, u, v + e);
    const a = (pu[0] - p[0]) / e, b = (pv[0] - p[0]) / e, c = (pu[1] - p[1]) / e, d = (pv[1] - p[1]) / e, det = a * d - b * c;
    if (Math.abs(det) < 1e-9) break;
    u = clamp(u - (d * ex - b * ey) / det, -0.5, 1.5); v = clamp(v - (-c * ex + a * ey) / det, -0.5, 1.5);
  }
  return [u, v];
}
// a warped layer's outline on the canvas (units), its four edges as points along the patch
function meshOutline(l) {
  const f = boxMap(l);
  if (!f) return worldQuad(l);
  const S = 12, out = [];
  for (let s = 0; s < 4; s++) for (let i = 0; i < S; i++) {
    const t = i / S, uv = [[t, 0], [1, t], [1 - t, 1], [0, 1 - t]][s], q = f(uv[0], uv[1]);
    out.push(tfPoint(l, q[0], q[1]));
  }
  return out;
}
// the 16 grid points where they are on the screen (pixels)
function meshScreenPts(l) {
  const q = squareToQuad(boxQuad(l));
  if (!q) return [];
  return meshPts(l).map(p => { const b = q(p[0], p[1]), w = tfPoint(l, b[0], b[1]); return [view.x + w[0] * view.z, view.y + w[1] * view.z]; });
}
function drawMeshGrid(l) {
  const f = boxMap(l), P = meshScreenPts(l);
  if (!f || !P.length) return;
  const scr = (u, v) => { const b = f(u, v), w = tfPoint(l, b[0], b[1]); return [view.x + w[0] * view.z, view.y + w[1] * view.z]; };
  ctx.save();
  ctx.strokeStyle = 'rgba(13, 153, 255, 0.75)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (const t of [1 / 3, 2 / 3]) for (const along of [0, 1]) {      // the grid lines at the thirds, through the patch
    for (let i = 0; i <= 24; i++) { const s = i / 24, p = along ? scr(t, s) : scr(s, t); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
  }
  ctx.stroke();
  ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(13, 153, 255, 0.55)';
  ctx.beginPath();
  for (const [c, a, b] of [[0, 1, 4], [3, 2, 7], [15, 14, 11], [12, 13, 8]]) for (const n of [a, b]) { ctx.moveTo(P[c][0], P[c][1]); ctx.lineTo(P[n][0], P[n][1]); }      // each corner to its two handles
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0d99ff';
  P.forEach(([x, y], k) => {
    ctx.beginPath();
    if ([0, 3, 12, 15].includes(k)) ctx.rect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); else ctx.arc(x, y, HANDLE - 1, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  });
  ctx.restore();
}
const meshPointAt = (p, l) => meshScreenPts(l).findIndex(([x, y]) => Math.hypot(p.sx - x, p.sy - y) <= HANDLE + 4);

/* ----- Warp mode on the Move tool: press, drag ----- */
// true: the press went to the grid (a point, or the picture itself)
function warpDown(p, l) {
  if (!l || l.locked || !l.visible) return false;
  const k = meshPointAt(p, l), inside = k < 0 && inOutline(l, p.x, p.y);
  if (k < 0 && !inside) return false;
  const inv = quadInverse(l);
  if (!inv) return false;
  checkpoint();
  const m0 = (meshOf(l) || new Array(32).fill(0)).slice(), at = inv(...tfBack(l, p.x, p.y));
  drag = { k: 'media', id: l.id, corner: -1, at: [p.x, p.y], r0: { ...boxOf(l), size: l.size, bw: l.bw, bh: l.bh, rot: l.rot || 0, skx: l.skx || 0, sky: l.sky || 0, c: tfCentre(l), warp: warpOf(l) ? l.warp.slice() : null, mesh: meshOf(l) ? l.mesh.slice() : null }, snap: { xs: [], ys: [] }, guides: [],
    mesh: { k, m0, at, uv: inside ? patchInverse(meshPts(l, m0), at) : null } };
  draw();
  return true;
}
function warpDragMove(p, l) {
  const W = drag.mesh, inv = quadInverse(l);
  if (!inv) return;
  const now = inv(...tfBack(l, p.x, p.y)), du = now[0] - W.at[0], dv = now[1] - W.at[1], m = W.m0.slice();
  const add = (k, s) => { m[k * 2] += du * s; m[k * 2 + 1] += dv * s; };
  if (W.k >= 0) {
    add(W.k, 1);
    const i = W.k % 4, j = (W.k / 4) | 0;
    if ((i === 0 || i === 3) && (j === 0 || j === 3)) {      // a corner takes its two handles and the point inside with it
      const di = i ? -1 : 1, dj = j ? -1 : 1;
      add(j * 4 + i + di, 1); add((j + dj) * 4 + i, 1); add((j + dj) * 4 + i + di, 1);
    }
  } else {                              // the picture itself: every point but the four corners moves by its weight there, so the spot pressed follows the pointer
    const bu = bern3(W.uv[0]), bv = bern3(W.uv[1]), wt = (i, j) => ((i === 0 || i === 3) && (j === 0 || j === 3) ? 0 : bu[i] * bv[j]);
    let s2 = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s2 += wt(i, j) ** 2;
    if (s2 > 1e-9) for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) add(j * 4 + i, wt(i, j) / s2);
  }
  if (m.some(v => Math.abs(v) > 1e-4)) l.mesh = m.map(v => Math.round(v * 10000) / 10000); else delete l.mesh;
  drawSoon();
}

/* ----- skew: a side (or a corner, by the way it is dragged) slants the box along that edge ----- */
// The slant is the box's skx / sky. Without Alt the opposite edge stays where it was; with Alt both edges move (about the centre).
function skewDragMove(p, e, l) {
  const r = drag.r0, a = -(r.rot || 0) * Math.PI / 180, wx = p.x - drag.at[0], wy = p.y - drag.at[1];
  const dx = wx * Math.cos(a) - wy * Math.sin(a), dy = wx * Math.sin(a) + wy * Math.cos(a);      // (the pull in the box's slanted frame, before the turn)
  let side = drag.corner >= 4 ? drag.corner : Math.abs(dx) >= Math.abs(dy) ? (drag.corner < 2 ? 4 : 6) : (drag.corner === 0 || drag.corner === 3 ? 7 : 5);
  const k = e.altKey ? 2 : 1, tx0 = Math.tan(r.skx * Math.PI / 180), ty0 = Math.tan(r.sky * Math.PI / 180);
  const deg = t => clamp(Math.round(Math.atan(t) * 1800 / Math.PI) / 10, -80, 80);
  const set = (key, v) => { if (v) l[key] = v; else delete l[key]; };
  l.x = r.x; l.y = r.y;
  if (side === 4 || side === 6) set('skx', deg(tx0 + (side === 4 ? -dx : dx) * k / r.h));
  else set('sky', deg(ty0 + (side === 7 ? -dy : dy) * k / r.w));
  if (!e.altKey) {                      // the opposite edge's middle stays put
    const ax = side === 5 ? r.x : side === 7 ? r.x + r.w : r.x + r.w / 2, ay = side === 6 ? r.y : side === 4 ? r.y + r.h : r.y + r.h / 2;
    const was = tfPoint({ rot: r.rot, skx: r.skx, sky: r.sky }, ax, ay, r.c), now = tfPoint(l, ax, ay, r.c);
    l.x += was[0] - now[0]; l.y += was[1] - now[1];
  }
  drawSoon();
}

/* ----- turning from just outside a corner: a small round turn icon sits out from the top-right one, along its diagonal ----- */
// (the box's own top-right corner, so the icon stays on its corner as the box turns; the other corners still turn from just outside, unmarked)
const ROT_BADGE = { out: 17, r: 8, corner: 1 };      // screen px: how far out from the corner, the icon's radius; which corner (0 top-left, 1 top-right, ...)
let rotBadgeHover = -1;                 // the corner whose turn icon the pointer is over (drawn lit)
// where an icon would sit out from each corner (screen): from the outline's middle out through the corner
function rotBadges(l) {
  const k = cornerSpots(mediaCorners(l)), mx = k.reduce((s, q) => s + q[0], 0) / 4, my = k.reduce((s, q) => s + q[1], 0) / 4;
  return k.map(([x, y]) => { const dx = x - mx, dy = y - my, d = Math.hypot(dx, dy) || 1; return [x + dx / d * ROT_BADGE.out, y + dy / d * ROT_BADGE.out]; });
}
const rotBadgeAt = (p, l) => (!l || l.locked || !l.visible || !tfActive(l) || tfModeOf(l) === 'warp' ? -1 : rotBadges(l).findIndex(([x, y], i) => i === ROT_BADGE.corner && Math.hypot(p.sx - x, p.sy - y) <= ROT_BADGE.r + 3));
function drawRotBadges(l) {
  if (tfModeOf(l) === 'warp') return;
  ctx.save();
  const B = rotBadges(l);
  B.forEach(([x, y], i) => {
    if (i !== ROT_BADGE.corner) return;
    const on = i === rotBadgeHover, a = Math.atan2(y - B[(i + 2) % 4][1], x - B[(i + 2) % 4][0]);      // (outwards, away from the opposite corner)
    // a bare curled arrow (↻): most of a circle, its gap towards the box, a solid arrowhead; a white halo under it reads on any picture
    const r = 5.5, a0 = a + Math.PI + 0.6, a1 = a + Math.PI - 0.6 + Math.PI * 2, t = a1 + Math.PI / 2;
    const ex = x + r * Math.cos(a1), ey = y + r * Math.sin(a1), rx = Math.cos(a1), ry = Math.sin(a1), tx = Math.cos(t), ty = Math.sin(t);
    const head = () => { ctx.beginPath(); ctx.moveTo(ex + tx * 3.4, ey + ty * 3.4); ctx.lineTo(ex + rx * 3, ey + ry * 3); ctx.lineTo(ex - rx * 3, ey - ry * 3); ctx.closePath(); };
    if (on) { ctx.beginPath(); ctx.arc(x, y, ROT_BADGE.r + 2, 0, Math.PI * 2); ctx.fillStyle = 'rgba(13, 153, 255, 0.16)'; ctx.fill(); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)'; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.stroke(); head(); ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle = on ? '#0a7fd6' : '#0d99ff'; ctx.lineWidth = 1.75;
    ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.stroke(); head(); ctx.fill();
  });
  ctx.restore();
}
function cornerRotAt(p, l) {
  if (!l || l.locked || !l.visible || !tfActive(l)) return false;
  if (rotBadgeAt(p, l) >= 0) return true;
  const u = { x: (p.sx - view.x) / view.z, y: (p.sy - view.y) / view.z };
  if (inOutline(l, u.x, u.y)) return false;
  if (cornerAt(p, l) >= 0) return false;      // (a handle that stepped off a small box: app-design.js)
  return cornerSpots(mediaCorners(l)).some(([x, y]) => { const d = Math.hypot(p.sx - x, p.sy - y); return d > HANDLE + 3 && d <= HANDLE + 18; });
}
// the pointer over a turn icon lights it
cv.addEventListener('pointermove', e => {
  const i = !drag && designing() && tool === 'move' ? rotBadgeAt(gpos(e), selMedia()) : -1;
  if (i !== rotBadgeHover) { rotBadgeHover = i; draw(); }
});
cv.addEventListener('pointerleave', () => { if (rotBadgeHover >= 0) { rotBadgeHover = -1; draw(); } });

/* ----- the shortcut card: hover a handle a moment and it lists what each key does there ----- */
// A frosted-glass card beside the pointer, 250 ms after it settles on a handle (corner, side, round handle, just outside
// a corner, a warp grid point). The row the held keys pick is lit, and follows Ctrl / Shift / Alt as they go down and up.
const TF_ICON = {
  scale: '<path d="M3 13L13 3M9 3h4v4M7 13H3V9"/>',
  free: '<rect x="3" y="5" width="10" height="7" rx="1"/><path d="M11 3h3v3"/>',
  centre: '<path d="M8 2v3M8 11v3M2 8h3M11 8h3"/><circle cx="8" cy="8" r="1.4"/>',
  distort: '<path d="M3 4l9-1 1 10-10-2z"/><circle cx="13" cy="13" r="1.3"/>',
  persp: '<path d="M5 4h6l2 9H3z"/>',
  skew: '<path d="M5 4h8l-2 8H3z"/>',
  stretch: '<path d="M2 8h12M4 6L2 8l2 2M12 6l2 2-2 2"/>',
  turn: '<path d="M12.5 6A5 5 0 1 0 13 9.5"/><path d="M13 2.5V6H9.5"/>',
  steps: '<path d="M8 8h5M8 8l3.5-3.5M8 8V3"/><circle cx="8" cy="8" r="1"/>',
  warp: '<path d="M2 5c4-3 8 3 12 0M2 11c4-3 8 3 12 0M5 3v10M11 3v10"/>',
  point: '<circle cx="8" cy="8" r="2.5"/><path d="M8 2v2M8 12v2M2 8h2M12 8h2"/>',
  modes: '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/><path d="M9 4.5h4M3 11.5h4"/>',
};
// [icon, what it does, keys ('' = a plain drag), the held keys that light it ('-': never lit)]
function tfHintRows(kind, mode, text) {
  const rows = tfHintRows0(kind, mode);
  if (text === 'box' && kind === 'corner' && mode === 'free') for (const r of rows) if (r[0] === 'free') r[1] = 'Box only: text reflows';
  return rows;
}
function tfHintRows0(kind, mode) {
  if (kind === 'turn') return [['turn', 'Turn', '', ''], ['steps', '15° steps', 'Shift', 's']];
  if (kind === 'point') return [['point', 'Move this point', '', ''], ['warp', 'Drag inside to bend', '', '-'], ['modes', 'Finish', 'Enter', '-']];
  if (mode !== 'free') return [[{ rotate: 'turn', skew: 'skew', distort: 'distort', persp: 'persp' }[mode], tfModeName(mode), '', ''], ...(mode === 'skew' ? [['centre', 'About the centre', 'Alt', 'a']] : []), ['modes', 'Finish', 'Enter', '-']];
  if (kind === 'side') return [['stretch', 'Stretch one way', '', ''], ['scale', 'In proportion', 'Shift', 's'], ['centre', 'From the centre', 'Alt', 'a'], ['skew', 'Skew', 'Ctrl', 'c']];
  return [['scale', 'Resize in proportion', '', ''], ['free', 'Free resize', 'Shift', 's'], ['centre', 'From the centre', 'Alt', 'a'], ['distort', 'Distort', 'Ctrl', 'c'], ['persp', 'Perspective', 'Ctrl Alt', 'ca'], ['turn', 'Turn: just outside', '', '-']];
}
const tfHintEl = document.createElement('div');
tfHintEl.className = 'tf-hint'; tfHintEl.hidden = true; tfHintEl.setAttribute('role', 'tooltip');
document.body.append(tfHintEl);
let tfHintT = 0, tfHintAt = null;       // { kind, mode, x, y }: the card on show, or waiting to show
const tfHeld = e => (e.ctrlKey || e.metaKey ? 'c' : '') + (e.altKey ? 'a' : '') + (e.shiftKey ? 's' : '');
function tfHintPaint(held = '') {
  const h = tfHintAt;
  if (!h) return;
  const rows = tfHintRows(h.kind, h.mode, h.text), lit = rows.findIndex(r => r[3] !== '-' && r[3] === held);
  tfHintEl.innerHTML = rows.map((r, i) => `<div class="th-row${i === lit ? ' on' : ''}"><svg viewBox="0 0 16 16">${TF_ICON[r[0]]}</svg><span>${r[1]}</span>${r[2] ? r[2].split(' ').map(k => `<kbd>${k}</kbd>`).join('') : '<i>drag</i>'}</div>`).join('')
    + (h.mode === 'free' && h.kind !== 'point' ? '<div class="th-foot"><kbd>Ctrl</kbd><kbd>T</kbd> more modes</div>' : '');
  const r = tfHintEl.getBoundingClientRect(), x = h.x + 18 + r.width > innerWidth - 8 ? h.x - 14 - r.width : h.x + 18, y = Math.min(h.y + 14, innerHeight - r.height - 8);
  tfHintEl.style.left = x + 'px'; tfHintEl.style.top = y + 'px';
}
function tfHintHide() { clearTimeout(tfHintT); tfHintAt = null; tfHintEl.hidden = true; tfHintEl.classList.remove('in'); }
function tfHintKind(p) {
  const s = selMedia();
  if (!s || s.locked || !s.visible) return null;
  const mode = tfModeOf(s);
  if (mode === 'warp') return meshPointAt(p, s) >= 0 ? 'point' : null;
  if (rotAt(p, s) || cornerRotAt(p, s)) return 'turn';
  const c = cornerAt(p, s);
  return c < 0 ? null : c >= 4 ? (s.kind === 'text' && s.bw && mode === 'free' ? null : 'side') : 'corner';      // (a text box's sides just move that side)
}
cv.addEventListener('pointermove', e => {
  if (drag || e.buttons || !designing() || tool !== 'move') return tfHintHide();
  const p = gpos(e), kind = tfHintKind(p), mode = tfModeOf(selMedia());
  if (!kind) return tfHintHide();
  if (tfHintAt && tfHintAt.kind === kind && tfHintAt.mode === mode) { tfHintAt.x = e.clientX; tfHintAt.y = e.clientY; tfHintAt.held = tfHeld(e); if (!tfHintEl.hidden) tfHintPaint(tfHintAt.held); return; }
  tfHintHide();
  tfHintAt = { kind, mode, x: e.clientX, y: e.clientY, held: tfHeld(e), text: selMedia().kind === 'text' && (selMedia().bw ? 'box' : 'point') };
  tfHintT = setTimeout(() => { if (!tfHintAt) return; tfHintEl.hidden = false; tfHintPaint(tfHintAt.held); requestAnimationFrame(() => tfHintEl.classList.add('in')); }, 250);
});
cv.addEventListener('pointerdown', tfHintHide);
cv.addEventListener('pointerleave', tfHintHide);
cv.addEventListener('wheel', tfHintHide, { passive: true });
for (const t of ['keydown', 'keyup']) addEventListener(t, e => { if (tfHintAt && !tfHintEl.hidden && ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) tfHintPaint(tfHeld(e)); });
