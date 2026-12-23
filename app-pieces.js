/* Typegen app: the pieces of a Volume (app-volume.js): one solid per stroke of a drawing layer (strokes the brush joins,
   merges or grows between: one solid with their ink), per separate part of anything else, or the whole layer as one.
   Each piece keeps an id (its stroke's st.id, its strokes' ids joined by '+', or its part's place in reading order p0,
   p1, …) and a placement m: a column-major 4 × 4 in design units, y up, z toward the viewer (Depth, Tilt, Turn, Size of
   its stroke's st.d3, about the middle of its ink), so it stays the same while the crop the pass is given moves.
   pcBuild hands volPass one merged mesh in the crop's pixels (TGPieces.merge, uv per vertex: each piece's front shows its
   own place in the picture). Kept: each stroke's ink drawn alone (by its content and brush), each piece's solid (by its
   pixels and the bevel), the grouping (by the picture and the strokes); a Depth or Tilt being changed rebuilds nothing but
   the placements. While a stroke is being drawn the grouping of the others is the one from before the pen went down.
   The 3D modifiers (app-mods3d.js) work on the list of pieces before they are merged (pcBuild's mods).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js). */

const PC = { ink: new Map(), solid: new Map(), grp: new Map(), last: new Map(), memo: new Map(), mesh: new Map(), hand: null, handSol: null };
// how far a layer's pieces last reached past its own box (design units): copies, paths, Depth and Size move them out
function pcReach(l) {
  const b = PC.last.get(String(l && l.id)), o = b && b.boxU;
  let own = null; try { own = l && l.kind ? ownBounds(l) : null; } catch (e) { /* none */ }
  if (!o || !own) return 0;
  return Math.max(0, own[0] - o[0], own[1] - o[1], o[2] - own[2], o[3] - own[3]) * 1.1;
}
const pcLastOf = id => PC.last.get(String(id)) || null;
const pcKept = (map, key, make, most) => {
  if (map.has(key)) { const v = map.get(key); map.delete(key); map.set(key, v); return v; }
  const v = make(); map.set(key, v);
  while (map.size > most) map.delete(map.keys().next().value);
  return v;
};
// By stroke needs the layer's own strokes as the Volume's input: a drawing layer, with no pass before the Volume
function pcStrokeOk(l, at) {
  if (!l || l.kind !== 'ink' || (typeof wildLookOn === 'function' && wildLookOn(l)) || (typeof tzOn === 'function' && tzOn(l))) return false;      // (a Tatreez piece is composed from all its strokes together: app-tatreez.js)
  const f = layerFx(l);
  if (f.layer.some(x => x.on !== false) || f.element.some(x => x.on !== false)) return false;
  return f.stack.slice(0, at).every(x => !x || x.on === false || x.type === 'render' || MOD3D_TYPES.has(x.type));      // (cards that draw nothing out of a run are no pass)
}
// what the Volume card's Pieces setting comes to on this layer
function pcMode(l, s) {
  const p = s && s.v && s.v.pieces;
  if (p !== 'stroke') return p === 'part' ? 'part' : 'whole';
  const st = stkOf(l), at = s.at != null ? s.at : st.indexOf(s);
  return pcStrokeOk(l, at) ? 'stroke' : 'part';
}

/* ----- placement ----- */
// column-major 4 × 4 products and the placement of a d3 about pivot (design units, y up)
const pcMul = (A, B) => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let x = 0; for (let k = 0; k < 4; k++) x += A[k * 4 + r] * B[c * 4 + k]; o[c * 4 + r] = x; } return o; };
const pcT = (x, y, z) => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
function pcPlace(d3, pv) {
  if (!d3) return pcT(0, 0, 0);
  const r = d => d * Math.PI / 180, ct = Math.cos(r(d3.tilt)), st = Math.sin(r(d3.tilt)), cu = Math.cos(r(d3.turn)), su = Math.sin(r(d3.turn)), k = d3.s / 100;
  const Rx = new Float64Array([1, 0, 0, 0, 0, ct, st, 0, 0, -st, ct, 0, 0, 0, 0, 1]), Ry = new Float64Array([cu, 0, -su, 0, 0, 1, 0, 0, su, 0, cu, 0, 0, 0, 0, 1]), S = new Float64Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]);
  return pcMul(pcT(pv[0], pv[1], pv[2] + d3.z / Z100), pcMul(Ry, pcMul(Rx, pcMul(S, pcT(-pv[0], -pv[1], -pv[2])))));
}
// design units (x, y up, z) -> the crop's mesh space (px, y up, z in px), from where the pass's pixels are (fxPassAt)
function pcFrame(at, k) {
  const { t, R, s, x0, y0, ox, oy } = at, A = t.a * s, B = t.b * s, C = t.c * s, D = t.d * s, E = (t.e - R[0]) * s - x0 + ox, F = (t.f - R[1]) * s - y0 + oy;
  // crop px = (A ux + C uy + E, B ux + D uy + F) with uy down; mesh = (px, -py, kz uz) with uyUp = -uy
  const M = new Float64Array([A, -B, 0, 0, -C, D, 0, 0, 0, 0, k, 0, E, -F, 0, 1]);
  const det = A * D - B * C;
  const inv = new Float64Array([D / det, B / det, 0, 0, C / det, A / det, 0, 0, 0, 0, 1 / k, 0, 0, 0, 0, 1]);
  inv[12] = -(inv[0] * E + inv[4] * -F); inv[13] = -(inv[1] * E + inv[5] * -F);
  return { M, inv, toCrop: [A, B, C, D, E, F] };
}

/* ----- a stroke's ink alone ----- */
// its outlines in design units, as the drawing draws it (its place in the seed deck kept); kept by content and brush
// what else a stroke's ink depends on (the style, brushes with their Circuit / Ironwork settings, metrics, locks, the Snap brain):
// worked out once per change of the design, a short hash in every ink key
let PC_WORLD = { rev: -1, key: '' };
function pcWorld() {
  if (PC_WORLD.rev === fxRev) return PC_WORLD.key;
  let s = inkWorld();
  try { const b = brainUse(); s += b ? '|brain:' + (b.rev || b.id || b.n || 'on') : '|nobrain'; } catch (e) { /* no brain */ }      // (Circuit / Ironwork settings are their brushes', in inkWorld)
  let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  PC_WORLD = { rev: fxRev, key: (x >>> 0).toString(36) };
  return PC_WORLD.key;
}
function pcInk(l, st, i) {
  const one = { ...st, di: st.di === undefined ? i : st.di };
  delete one.id; delete one.d3;
  const quick = !!(drag && drag.st === st), b = st.brush && font.brushes.find(x => x.id === st.brush);
  const key = JSON.stringify(one) + '|' + (b ? JSON.stringify(b) : '') + '|' + pcWorld() + (quick ? '|q' : '');
  const make = () => {
    const cs = buildContours({ strokes: [one], paths: [], cells: [] }, { quick });
    let bx = [Infinity, Infinity, -Infinity, -Infinity];
    for (const c of cs) for (const sg of c) for (let j = 1; j + 1 < sg.length; j += 2) { const x = sg[j], y = sg[j + 1]; if (x < bx[0]) bx[0] = x; if (y < bx[1]) bx[1] = y; if (x > bx[2]) bx[2] = x; if (y > bx[3]) bx[3] = y; }
    return { p: new Path2D(toD(cs)), bb: bx[0] <= bx[2] ? bx : null };
  };
  if (quick) { if (!PC.hand || PC.hand.key !== key) PC.hand = { key, v: make() }; return PC.hand.v; }      // (the stroke in hand: one slot, made again as it grows)
  return pcKept(PC.ink, key, make, 600);
}
function pcPathInk(pt) {
  return pcKept(PC.ink, 'path|' + JSON.stringify({ ...pt, id: 0, d3: 0 }), () => {
    const cs = []; vectorContours({ strokes: [], paths: [pt], cells: [] }, cs);
    let bx = [Infinity, Infinity, -Infinity, -Infinity];
    for (const c of cs) for (const sg of c) for (let j = 1; j + 1 < sg.length; j += 2) { const x = sg[j], y = sg[j + 1]; if (x < bx[0]) bx[0] = x; if (y < bx[1]) bx[1] = y; if (x > bx[2]) bx[2] = x; if (y > bx[3]) bx[3] = y; }
    return { p: new Path2D(toD(cs)), bb: bx[0] <= bx[2] ? bx : null };
  }, 600);
}
// an ink's alpha in the crop, in its own box ({ alpha, box } or null)
// (kept on the ink by where the crop is: a Depth or Tilt being changed draws none again)
function pcSolo(ink, tc, w, h) {
  if (!ink.bb) return null;
  const key = tc.map(v => v.toFixed(3)).join(',') + '|' + w + 'x' + h;
  if (ink.solo && ink.solo.key === key) return ink.solo.v;
  const v = pcSoloDraw(ink, tc, w, h);
  ink.solo = { key, v };
  return v;
}
function pcSoloDraw(ink, tc, w, h) {
  const [A, B, C, D, E, F] = tc, xs = [], ys = [];
  for (const [x, y] of [[ink.bb[0], ink.bb[1]], [ink.bb[2], ink.bb[1]], [ink.bb[0], ink.bb[3]], [ink.bb[2], ink.bb[3]]]) { xs.push(A * x + C * y + E); ys.push(B * x + D * y + F); }
  const box = [Math.max(0, Math.floor(Math.min(...xs)) - 2), Math.max(0, Math.floor(Math.min(...ys)) - 2), Math.min(w, Math.ceil(Math.max(...xs)) + 2), Math.min(h, Math.ceil(Math.max(...ys)) + 2)];
  const bw = box[2] - box[0], bh = box[3] - box[1];
  if (bw < 1 || bh < 1) return null;
  const c = stkCanvas(bw, bh), g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(A, B, C, D, E - box[0], F - box[1]); g.fillStyle = '#000'; g.fill(ink.p, 'nonzero');
  const d = g.getImageData(0, 0, bw, bh).data, alpha = new Uint8ClampedArray(bw * bh);
  for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
  return { alpha, box };
}
const pcGrow = (on, w, h, r) => { let a = on; for (let k = 0; k < r; k++) { const o = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x]) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) o[Y * w + X] = 1; } a = o; } return a; };

/* ----- the pieces ----- */
// the grouped pieces plus the ink none of them took (parts no stroke drew alone: Growth, cells), as parts of their own
function pcRest(alpha, w, h, groups) {
  const left = alpha.slice();
  for (const g of groups) { const bw = g.box[2] - g.box[0]; for (let y = g.box[1]; y < g.box[3]; y++) for (let x = g.box[0]; x < g.box[2]; x++) if (g.mask[(y - g.box[1]) * bw + x - g.box[0]] > 24) left[y * w + x] = 0; }
  const rest = TGPieces.parts(left, w, h, { min: 12 }).map(p => ({ ids: [], mode: 'part', box: p.box, mask: p.mask, rid: 'r' + p.id.slice(1) }));
  return groups.concat(rest);
}
// [{ id, ids, mode, box, mask, bbU (the ink's box in design units, for the pivot) }] in the crop
function pcSplit(l, mode, data, w, h, at) {
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  const frame = at ? pcFrame(at, 1) : null, toU = frame ? (px, py) => { const [A, B, C, D, E, F] = frame.toCrop, det = A * D - B * C, x = px - E, y = py - F; return [(D * x - C * y) / det, (-B * x + A * y) / det]; } : null;
  const boxU = box => { if (!toU) return null; const p = [toU(box[0], box[1]), toU(box[2], box[3])]; return [Math.min(p[0][0], p[1][0]), Math.min(p[0][1], p[1][1]), Math.max(p[0][0], p[1][0]), Math.max(p[0][1], p[1][1])]; };
  if (mode !== 'stroke') return TGPieces.parts(alpha, w, h, { min: 6 }).map(p => ({ id: p.id, ids: [], mode: 'part', box: p.box, mask: p.mask, bbU: boxU(p.box) }));
  strokeIds(l);
  const items = [...l.strokes.map((st, i) => ({ id: st.id, ink: pcInk(l, st, i), st })), ...l.paths.filter(pt => pt.fill || pt.closed).map(pt => ({ id: pt.id, ink: pcPathInk(pt), st: pt }))];
  const solos = [];
  for (const it of items) { const so = pcSolo(it.ink, frame.toCrop, w, h); if (so) solos.push({ id: it.id, alpha: so.alpha, box: so.box, bbU: it.ink.bb }); }
  const byId = new Map(solos.map(x => [x.id, x]));
  const unionU = ids => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const id of ids) { const x = byId.get(id); if (x && x.bbU) { b[0] = Math.min(b[0], x.bbU[0]); b[1] = Math.min(b[1], x.bbU[1]); b[2] = Math.max(b[2], x.bbU[2]); b[3] = Math.max(b[3], x.bbU[3]); } } return b[0] <= b[2] ? b : null; };
  const out = g => ({ id: g.rid || g.ids.join('+'), ids: g.ids, mode: g.mode, box: g.box, mask: g.mask, bbU: unionU(g.ids), fit: g.fit });
  const hand = drag && drag.k === 'brush' && drag.st && l.strokes.includes(drag.st) ? drag.st.id : null, was = PC.grp.get(String(l.id));
  if (!hand || !was) {
    const key = stkSig(alpha) + '|' + w + 'x' + h + '|' + solos.map(x => x.id + ':' + stkSig(x.alpha) + ':' + x.box.join(',')).join(';');
    const groups = pcKept(PC.memo, key, () => pcRest(alpha, w, h, TGPieces.group({ alpha, w, h }, solos)), 24);
    if (!hand) PC.grp.set(String(l.id), groups.map(g => ({ ids: g.ids, mode: g.mode })));
    return groups.map(out);
  }
  // a stroke being drawn: the others as they were grouped before the pen went down, the new one a piece of its own
  const res = [], done = new Set(), handInk = new Uint8Array(w * h), hs = byId.get(hand);
  if (hs) { const bw = hs.box[2] - hs.box[0]; for (let y = hs.box[1]; y < hs.box[3]; y++) for (let x = hs.box[0]; x < hs.box[2]; x++) if (hs.alpha[(y - hs.box[1]) * bw + x - hs.box[0]] > 24) handInk[y * w + x] = 1; }
  for (const g of was) {
    const ids = g.ids.filter(id => byId.has(id) && id !== hand);
    if (!ids.length) continue;
    ids.forEach(id => done.add(id));
    if (g.mode === 'own' || ids.length === 1) { for (const id of ids) { const x = byId.get(id); res.push(out({ ids: [id], mode: 'own', box: x.box, mask: x.alpha })); } continue; }
    const near = new Uint8Array(w * h);
    for (const id of ids) { const x = byId.get(id), bw = x.box[2] - x.box[0]; for (let y = x.box[1]; y < x.box[3]; y++) for (let xx = x.box[0]; xx < x.box[2]; xx++) if (x.alpha[(y - x.box[1]) * bw + xx - x.box[0]] > 24) near[y * w + xx] = 1; }
    const g2 = pcGrow(near, w, h, 2), box = [w, h, 0, 0];
    for (let i = 0; i < w * h; i++) if (g2[i] && alpha[i]) { const x = i % w, y = (i - x) / w; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1); }
    if (box[2] <= box[0]) continue;
    const bw = box[2] - box[0], mask = new Uint8ClampedArray(bw * (box[3] - box[1]));
    for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) { const i = y * w + x; if (g2[i] && (near[i] || !handInk[i])) mask[(y - box[1]) * bw + x - box[0]] = alpha[i]; }      // (the stroke in hand's ink is not the group's)
    res.push(out({ ids: ids.slice().sort(), mode: 'group', box, mask }));
  }
  for (const x of solos) if (!done.has(x.id)) res.push(out({ ids: [x.id], mode: 'own', box: x.box, mask: x.alpha }));
  return res;
}
// a piece's solid in its own box (pixels, y up), kept by its pixels and the bevel; depth measured against S (shared)
function pcSolid(p, v, S, hand) {
  const bw = p.box[2] - p.box[0], bh = p.box[3] - p.box[1], most = fxLive.on ? 160 : 420;
  const key = [stkSig(p.mask), bw, bh, most, v.depth, v.bevel, v.round, S.toFixed(2)].join('|'), make = () => TGVolume.solid(TGVolume.trace(p.mask, bw, bh, most), v, S);
  if (hand) { if (!PC.handSol || PC.handSol.key !== key) PC.handSol = { key, v: make() }; return PC.handSol.v; }      // (the stroke in hand: its own slot)
  return pcKept(PC.solid, key, make, 400);
}
// the merged mesh of a layer's Volume pass (null: no pieces), and its pieces in PC.last for tests and the 3D modifiers
function pcBuild(l, s, data, w, h, k, v, size) {
  if (font.design && PC.last.size > font.design.layers.length) { const ids = new Set(font.design.layers.map(x => String(x.id))); for (const m of [PC.last, PC.grp, PC.mesh]) for (const k2 of [...m.keys()]) if (!ids.has(k2)) m.delete(k2); }      // (layers deleted: what was kept for them goes)
  const mode = pcMode(l, s), mods = s.run && s.run.mods ? s.run.mods : [];
  // (no place on the design, a preview of one: Whole with 3D modifiers works in the crop's own pixels)
  const at = (typeof fxPassAt !== 'undefined' && fxPassAt) || (mode === 'whole' && mods.length ? { t: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, R: [0, 0], s: 1, x0: 0, y0: 0, ox: 0, oy: 0 } : null);
  if ((mode === 'whole' && !mods.length) || !at) return null;      // (Whole with no 3D modifiers: volPass's one solid, as always)
  const S = size > 0 ? size : Math.max(Math.min(w, h), Math.max(w, h) / 12), fr = pcFrame(at, k);
  // (Whole with 3D modifiers: the one solid as a single piece, already in the crop's pixels)
  const split = mode === 'whole' ? [{ id: 'p0', ids: [], mode: 'whole', box: [0, 0, w, h], whole: true, bbU: null }] : pcSplit(l, mode, data, w, h, at), dOf = new Map();
  if (mode === 'stroke') for (const x of [...l.strokes, ...l.paths]) if (x.id && x.d3) dOf.set(x.id, x.d3);
  let pieces = [];
  for (const p of split) {
    const sol = p.whole ? volMesh(data, w, h, v, size) : pcSolid(p, v, S, !!(drag && drag.st && p.ids.includes(drag.st.id)));
    if (!sol) continue;
    const bb = p.bbU, pv = bb ? [(bb[0] + bb[2]) / 2, -(bb[1] + bb[3]) / 2, 0] : [0, 0, 0];
    const d3 = p.ids.map(id => dOf.get(id)).find(Boolean) || null;
    pieces.push({ id: p.id, ids: p.ids, mode: p.mode, fit: p.fit, area: p.mask ? p.mask.reduce((a, x) => a + (x > 24 ? 1 : 0), 0) : 0, sol, box: p.box, pivot: pv, m: pcPlace(d3, pv) });
  }
  const last = { pieces: pieces.map(p => ({ id: p.id, ids: p.ids, mode: p.mode, fit: p.fit, area: p.area, m: p.m, pivot: p.pivot })), key: mode };
  PC.last.set(String(l.id), last);
  if (!pieces.length) return null;
  // each piece: its box -> crop, then design placement (Cm · m · Cm⁻¹)
  const placed = pieces.map(p => {
    const T = pcT(p.box[0], -p.box[1], 0), M = pcMul(fr.M, pcMul(p.m, pcMul(fr.inv, T))), P = p.sol.pos, n = P.length / 3, uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { uv[i * 2] = (P[i * 3] + p.box[0]) / w; uv[i * 2 + 1] = -(P[i * 3 + 1] - p.box[1]) / h; }
    return { id: p.id, mesh: { pos: P, nrm: p.sol.nrm, idx: p.sol.idx, uv, face: p.sol.face }, pivot: p.pivot, m: M };
  });
  // the run's 3D modifiers on the placed pieces (app-mods3d.js), each step kept by what it was given
  let out = placed;
  if (mods.length && typeof m3Apply === 'function') {
    const base = [String(l.id), mode, stkSig(data), w, h, fr.toCrop.map(x => x.toFixed(3)), v.depth, v.bevel, v.round, pieces.map(p => p.id + ':' + Array.from(p.m, x => x.toFixed(4)).join(','))].join('|');
    const r = m3Apply(l, placed, mods, fr, w, h, base, k / Z100);
    out = r.pieces; last.pathBox = r.pathBox;
  }
  last.out = out.map(p => ({ id: p.id }));
  if (!out.length) return null;
  const mkey = String(l.id) + '|' + out.map(p => p.id + ':' + Array.from(p.m, x => x.toFixed(4)).join(',') + ':' + p.mesh.pos.length + ':' + (p.mesh.pos[0] || 0).toFixed(3)).join(';') + '|' + w + 'x' + h;
  const keptM = PC.mesh.get(String(l.id));
  if (keptM && keptM.key === mkey && keptM.pos.length === out.length && out.every((p, i) => p.mesh.pos === keptM.pos[i]))      // (the same solids, placed the same)
     { last.box = keptM.box; last.boxU = keptM.boxU; return keptM.mesh; }
  const mesh = TGPieces.merge(out);
  { const b = [Infinity, Infinity, -Infinity, -Infinity], P = mesh.pos; for (let i = 0; i < P.length; i += 3) { b[0] = Math.min(b[0], P[i]); b[1] = Math.min(b[1], P[i + 1]); b[2] = Math.max(b[2], P[i]); b[3] = Math.max(b[3], P[i + 1]); } last.box = b; }
  // (the box in design units, for the run's reach: pcReach)
  { const [A, B, C, D, E, F] = fr.toCrop, det = A * D - B * C, u = (x, y) => { const X = x - E, Y = -y - F; return [(D * X - C * Y) / det, (-B * X + A * Y) / det]; }, q = [u(last.box[0], last.box[1]), u(last.box[2], last.box[3])]; last.boxU = [Math.min(q[0][0], q[1][0]), Math.min(q[0][1], q[1][1]), Math.max(q[0][0], q[1][0]), Math.max(q[0][1], q[1][1])]; }
  PC.mesh.set(String(l.id), { key: mkey, pos: out.map(p => p.mesh.pos), mesh, box: last.box, boxU: last.boxU });
  mesh.front = pieces[0].sol.front;
  return mesh;
}

/* ----- the Volume card: Pieces and the selected strokes' placement ----- */
function pcRows(l, s) {
  const rows = [pSelect('split', 'Pieces: one solid per stroke (strokes the brush joins are one), per separate part, or the whole layer as one',
    [['stroke', 'By stroke'], ['part', 'By part'], ['whole', 'Whole']], () => s.v.pieces || 'whole', x => { s.v.pieces = x; fxRev++; stkFill(); })];
  if (s.v.pieces === 'stroke' && l.kind === 'ink' && pcMode(l, s) !== 'stroke') rows.push(mk('div', { className: 'r3-label', textContent: 'By stroke needs Volume first in the stack: using By part' }));
  const q = l.kind === 'ink' && pcMode(l, s) === 'stroke' ? strokeSelNow() : null;
  if (q && q.l === l && (q.s.length || q.p.length)) {
    const sel = [...q.s.map(i => l.strokes[i]), ...q.p.map(i => l.paths[i])], first = () => cleanD3(sel[0].d3) || { z: 0, tilt: 0, turn: 0, s: 100 };
    const put = (key, x) => { for (const st of sel) { const d = cleanD3({ ...(st.d3 || {}), [key]: x }); if (d) st.d3 = d; else delete st.d3; } fxRev++; };
    const n = sel.length === 1 ? 'the selected stroke' : 'the ' + sel.length + ' selected strokes';
    rows.push(mk('div', { className: 'r3-label', textContent: sel.length === 1 ? 'Selected stroke' : sel.length + ' selected strokes' }),
      pSlider('size', 'Depth: moves ' + n + ' toward you (px)', -2000, 2000, 1, () => Math.round(first().z), x => put('z', x), x => x + 'px'),
      pSlider('turns', 'Tilt: turns ' + n + ' about the across axis', -180, 180, 1, () => Math.round(first().tilt), x => put('tilt', x), x => x + '°'),
      pSlider('turns', 'Turn: turns ' + n + ' about the up axis', -180, 180, 1, () => Math.round(first().turn), x => put('turn', x), x => x + '°'),
      pSlider('size', 'Size: scales ' + n + ' about its middle', 1, 1000, 1, () => Math.round(first().s), x => put('s', x), x => x + '%'));
  }
  return rows;
}
