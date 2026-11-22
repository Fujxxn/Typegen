// Typegen app: transform modes for pictures and text boxes (design mode, Move tool). Shares one scope with the other
// app files (classic scripts, loaded in order by index.html); everything here runs from handlers and draw(), so it may
// call app-design.js freely and app-design.js calls back into it.
//
// Free transform (the default) picks by modifier keys on the box's handles:
//   corner: resize, proportional (Shift: free; Alt: from the centre)   side: stretch one way (Shift: proportional; Alt: from the centre)
//   Ctrl + corner: distort (that corner alone)   Ctrl + Alt + corner: perspective   Ctrl + side: skew along that edge
//   round handle above the box, or just outside a corner: turn (Shift: steps of 15 degrees)
// A mode (right-click › Transform, or Ctrl T to step through them) makes a plain drag do one thing: Rotate, Skew,
// Distort, Perspective, or Warp (a 4 × 4 grid of points: drag a point, or drag the picture itself to bend it there).
// Enter or Escape goes back to Free transform; picking another layer does too.

/* ---------------- transform modes ---------------- */
const TF_MODES = [['free', 'Free transform'], ['rotate', 'Rotate'], ['skew', 'Skew'], ['distort', 'Distort'], ['persp', 'Perspective'], ['warp', 'Warp']];
const TF_TIPS = {
  free: 'Corner: resize (Shift free, Alt from centre) · Ctrl: distort · Ctrl Alt: perspective · Ctrl + side: skew',
  rotate: 'Drag anywhere on it to turn (Shift: 15° steps) · Enter to finish',
  skew: 'Drag a side or corner to slant (Alt: about the centre) · Enter to finish',
  distort: 'Drag a corner anywhere · Enter to finish',
  persp: 'Drag a corner: its neighbour moves the other way · Enter to finish',
  warp: 'Drag a grid point, or the picture itself to bend it · Enter to finish',
};
let tfMode = 'free', tfModeId = null;
const tfModeOf = l => (l && tfModeId === l.id ? tfMode : 'free');
const tfModeName = m => TF_MODES.find(t => t[0] === m)[1];
function setTfMode(m, l = selMedia()) {
  if (!l) return;
  tfMode = m; tfModeId = m === 'free' ? null : l.id;
  if (typeof setTool === 'function' && tool !== 'move' && m !== 'free') setTool('move');
  toast(`${tfModeName(m)}: ${TF_TIPS[m]}`);
  draw();
}
function stepTfMode(dir) {
  const l = selMedia();
  if (!l || l.locked) return false;
  const i = TF_MODES.findIndex(t => t[0] === tfModeOf(l));
  setTfMode(TF_MODES[(i + dir + TF_MODES.length) % TF_MODES.length][0], l);
  return true;
}
// the Transform part of the right-click menu on a picture or text box
function tfMenuItems(l) {
  if (!l || !isBox(l) || l.locked) return [];
  const cur = tfModeOf(l), on = l.rot || l.skx || l.sky || warpOf(l) || meshOf(l);
  return [
    ...TF_MODES.map(([m, label]) => ({ label: m === 'free' ? 'Free transform' : `Transform: ${label}`, kbd: m === 'free' ? 'Ctrl T' : undefined, checked: cur === m, run: () => { setTool('move'); selectLayer(l.id); setTfMode(m, l); } })),
    { label: 'Flip horizontally', run: () => { checkpoint(); if (l.flipX) delete l.flipX; else l.flipX = true; draw(); scheduleSave(); } },
    { label: 'Flip vertically', run: () => { checkpoint(); if (l.flipY) delete l.flipY; else l.flipY = true; draw(); scheduleSave(); } },
    on && { label: 'Reset shape', run: () => { checkpoint(); delete l.rot; delete l.skx; delete l.sky; delete l.warp; delete l.mesh; draw(); layersSoon(); scheduleSave(); } },
    'sep',
  ].filter(Boolean);
}

/* ----- the warp grid: a bicubic Bézier patch of 16 points over the box ----- */
// mesh is 32 numbers: how far each of the 16 points (row by row, top-left first) sits from its place on an even 4 × 4
// grid, in fractions of the box. The even grid draws the box unchanged; the patch then goes through the box's distort /
// perspective corners and its turn, so the warp keeps its shape when the box is resized, turned or distorted.
const meshOf = l => (Array.isArray(l.mesh) && l.mesh.length === 32 ? l.mesh : null);
function meshPts(l, m = meshOf(l)) { const P = []; for (let k = 0; k < 16; k++) P.push([(k % 4) / 3 + (m ? m[k * 2] : 0), ((k / 4) | 0) / 3 + (m ? m[k * 2 + 1] : 0)]); return P; }
const bern3 = t => { const s = 1 - t; return [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; };
function patchAt(P, u, v) {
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
  const P = meshPts(l);
  return (u, v) => { const s = patchAt(P, u, v); return q(s[0], s[1]); };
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

/* ----- turning from just outside a corner ----- */
function cornerRotAt(p, l) {
  if (!l || l.locked || !l.visible) return false;
  const u = { x: (p.sx - view.x) / view.z, y: (p.sy - view.y) / view.z };
  if (inOutline(l, u.x, u.y)) return false;
  return mediaCorners(l).some(([x, y]) => { const d = Math.hypot(p.sx - x, p.sy - y); return d > HANDLE + 3 && d <= HANDLE + 18; });
}
