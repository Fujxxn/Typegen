/* TGPieces: the pieces of a 3D run (app-pieces.js, app-rendermod.js), pure maths, no DOM.
   - parts(alpha, w, h, { min }): a picture's separate parts (8-connected; alpha > 24 seeds a part, softer edge pixels join
     the part they touch), in reading order (top, then left) as p0, p1, …; each with its box [x0, y0, x1, y1) and its own
     alpha cropped to the box (other parts' pixels left out).
   - group(full, solos, { tol }): strokes drawn alone (solos) against the drawing as the brush drew them all (full): where the
     strokes of one part of the whole add up to it (within tol of its pixels, a pixel's edge forgiven) each is a piece of its
     own; where the brush joined, merged or grew between them, they are one piece with the part's pixels.
   - merge(pieces): every piece's mesh through its placement m (column-major 4 × 4), as one mesh { pos, nrm, idx, uv }.
   Test: node --test _test/pieces3d.test.js */
(function () {
'use strict';
const SEED = 24;

// labels of alpha's parts: Int32Array (0: none, 1…: part), and their count
function label(alpha, w, h) {
  const lab = new Int32Array(w * h), stack = [];
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (alpha[i] <= SEED || lab[i]) continue;
    lab[i] = ++n; stack.push(i);
    while (stack.length) {
      const j = stack.pop(), x = j % w, y = (j - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const k = Y * w + X;
        if (!lab[k] && alpha[k] > SEED) { lab[k] = n; stack.push(k); }
      }
    }
  }
  // soft edge pixels: the part of a neighbour (two passes reach a two-pixel soft rim)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < w * h; i++) {
      if (lab[i] || !alpha[i]) continue;
      const x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1 && !lab[i]; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const v = lab[Y * w + X];
        if (v > 0) { lab[i] = -v; break; }      // (negative this pass: a soft pixel never passes its part on in the same pass)
      }
    }
    for (let k = 0; k < w * h; k++) if (lab[k] < 0) lab[k] = -lab[k];
  }
  return { lab, n };
}
// the box and pixel count of each label
function boxes(lab, w, h, n) {
  const B = Array.from({ length: n + 1 }, () => [Infinity, Infinity, -Infinity, -Infinity, 0]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = lab[y * w + x];
    if (!v) continue;
    const b = B[v];
    if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x + 1 > b[2]) b[2] = x + 1; if (y + 1 > b[3]) b[3] = y + 1; b[4]++;
  }
  return B;
}
const crop = (alpha, w, box, keep) => {
  const bw = box[2] - box[0], bh = box[3] - box[1], m = new Uint8ClampedArray(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (y + box[1]) * w + x + box[0]; if (!keep || keep(i)) m[y * bw + x] = alpha[i]; }
  return m;
};
// reading order: rows (parts whose heights overlap share one), top row first, left to right in a row
function reading(list) {
  const byTop = list.slice().sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]), rows = [];
  for (const p of byTop) {
    const r = rows.find(r => p.box[1] < r.y1 && p.box[3] > r.y0);
    if (r) { r.items.push(p); r.y1 = Math.max(r.y1, p.box[3]); } else rows.push({ y0: p.box[1], y1: p.box[3], items: [p] });
  }
  return rows.flatMap(r => r.items.sort((a, b) => a.box[0] - b.box[0]));
}

function parts(alpha, w, h, opts = {}) {
  const min = opts.min == null ? 4 : opts.min, { lab, n } = label(alpha, w, h), B = boxes(lab, w, h, n), out = [];
  for (let v = 1; v <= n; v++) {
    if (B[v][4] < min) continue;
    const box = B[v].slice(0, 4);
    out.push({ v, box, mask: crop(alpha, w, box, i => lab[i] === v) });
  }
  return reading(out).map((p, i) => ({ id: 'p' + i, box: p.box, mask: p.mask }));
}

// a set grown by one pixel (8 neighbours)
function grow(on, w, h) {
  const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on[y * w + x]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) o[Y * w + X] = 1; }
  }
  return o;
}
// a solo's pixels as (index in the whole, value): a solo is whole-sized, or given in its own box (solo.box, [x0, y0, x1, y1))
function each(sol, w, h, fn) {
  const a = sol.alpha, b = sol.box;
  if (!b) { for (let i = 0; i < w * h; i++) if (a[i]) fn(i, a[i]); return; }
  const bw = b[2] - b[0];
  for (let y = Math.max(0, b[1]); y < Math.min(h, b[3]); y++) for (let x = Math.max(0, b[0]); x < Math.min(w, b[2]); x++) { const v = a[(y - b[1]) * bw + x - b[0]]; if (v) fn(y * w + x, v); }
}
// a solo's own pixels cropped to where it has any: { box, mask }
function soloCrop(sol, w, h) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  each(sol, w, h, i => { const x = i % w, y = (i - x) / w; if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x + 1 > box[2]) box[2] = x + 1; if (y + 1 > box[3]) box[3] = y + 1; });
  if (box[0] === Infinity) return null;
  const bw = box[2] - box[0], mask = new Uint8ClampedArray(bw * (box[3] - box[1]));
  each(sol, w, h, (i, v) => { const x = i % w, y = (i - x) / w; mask[(y - box[1]) * bw + x - box[0]] = v; });
  return { box, mask };
}
function group(full, solos, opts = {}) {
  const tol = opts.tol == null ? 0.03 : opts.tol, { alpha, w, h } = full, { lab, n } = label(alpha, w, h), B = boxes(lab, w, h, n);
  // which parts each stroke touches; parts sharing a stroke are looked at together (a stroke the brush broke in two)
  const up = Array.from({ length: n + 1 }, (_, i) => i), find = i => (up[i] === i ? i : (up[i] = find(up[i])));
  const touch = solos.map(s => { const set = new Set(); each(s, w, h, (i, v) => { if (v > SEED && lab[i]) set.add(lab[i]); }); return set; });
  for (const set of touch) { const [first, ...rest] = [...set]; for (const v of rest) up[find(v)] = find(first); }
  const clusters = new Map();
  for (let v = 1; v <= n; v++) { const r = find(v); if (!clusters.has(r)) clusters.set(r, { parts: [], ids: [] }); clusters.get(r).parts.push(v); }
  solos.forEach((s, k) => { const set = touch[k]; if (set.size) clusters.get(find([...set][0])).ids.push(k); });
  const out = [];
  for (const c of clusters.values()) {
    if (!c.ids.length) continue;      // (ink no stroke drew alone: left to the caller, as a part)
    // (worked out inside the cluster's own box, its parts' and strokes' grown by a pixel: many strokes stay quick)
    const inC = new Set(c.parts), bx = [w, h, 0, 0];
    const take = bb => { bx[0] = Math.min(bx[0], bb[0]); bx[1] = Math.min(bx[1], bb[1]); bx[2] = Math.max(bx[2], bb[2]); bx[3] = Math.max(bx[3], bb[3]); };
    for (const v of c.parts) take(B[v]);
    for (const k of c.ids) { const so = solos[k]; if (so.box) take(so.box); else take([0, 0, w, h]); }
    const X0 = Math.max(0, bx[0] - 2), Y0 = Math.max(0, bx[1] - 2), X1 = Math.min(w, bx[2] + 2), Y1 = Math.min(h, bx[3] + 2), cw = X1 - X0, ch = Y1 - Y0;
    const C = new Uint8Array(cw * ch), U = new Uint8Array(cw * ch);
    let nC = 0;
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const i = y * w + x; if (inC.has(lab[i]) && alpha[i] > SEED) { C[(y - Y0) * cw + x - X0] = 1; nC++; } }
    for (const k of c.ids) each(solos[k], w, h, (i, v) => { if (v > SEED) { const x = i % w, y = (i - x) / w; if (x >= X0 && x < X1 && y >= Y0 && y < Y1) U[(y - Y0) * cw + x - X0] = 1; } });
    const gC = grow(C, cw, ch), gU = grow(U, cw, ch);
    let extra = 0, missing = 0;
    for (let i = 0; i < cw * ch; i++) { if (C[i] && !gU[i]) extra++; if (U[i] && !gC[i]) missing++; }
    if (extra <= tol * nC && missing <= tol * nC) {
      for (const k of c.ids) { const sc = soloCrop(solos[k], w, h); if (sc) out.push({ ids: [solos[k].id], mode: 'own', box: sc.box, mask: sc.mask, fit: [extra, missing, nC] }); }
    } else {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const v of c.parts) { const b = B[v]; box[0] = Math.min(box[0], b[0]); box[1] = Math.min(box[1], b[1]); box[2] = Math.max(box[2], b[2]); box[3] = Math.max(box[3], b[3]); }
      out.push({ ids: c.ids.map(k => solos[k].id).sort(), mode: 'group', box, mask: crop(alpha, w, box, i => inC.has(lab[i])) });
    }
  }
  return reading(out);
}

// every piece's mesh placed by its m (column-major 4 × 4, as gl3d.js's modelMatrix): points through m, normals through its
// turn (the upper 3 × 3, normalised), indices moved on; uv kept. ownUV: volume.js reads the uv, not the position.
function merge(pieces) {
  let nv = 0, ni = 0;
  for (const p of pieces) { nv += p.mesh.pos.length / 3; ni += p.mesh.idx.length; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni), face = new Float32Array(nv), zs = new Float32Array(nv);
  let v = 0, k = 0;
  for (const p of pieces) {
    const M = p.m, P = p.mesh.pos, Q = p.mesh.nrm, n = P.length / 3;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], j = (v + i) * 3;
      pos[j] = M[0] * x + M[4] * y + M[8] * z + M[12]; pos[j + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; pos[j + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
      const a = Q[i * 3], b = Q[i * 3 + 1], c = Q[i * 3 + 2];
      let nx = M[0] * a + M[4] * b + M[8] * c, ny = M[1] * a + M[5] * b + M[9] * c, nz = M[2] * a + M[6] * b + M[10] * c;
      const l = Math.hypot(nx, ny, nz) || 1; nrm[j] = nx / l; nrm[j + 1] = ny / l; nrm[j + 2] = nz / l;
    }
    if (p.mesh.uv) uv.set(p.mesh.uv, v * 2);
    if (p.mesh.face) face.set(p.mesh.face, v);
    for (let i = 0; i < p.mesh.idx.length; i++) idx[k + i] = p.mesh.idx[i] + v;
    v += n; k += p.mesh.idx.length;
  }
  return { pos, nrm, idx, uv, face, zs, ownUV: true, front: 1e-3 };
}

const TGPieces = { parts, group, merge };
if (typeof module !== 'undefined') module.exports = TGPieces; else window.TGPieces = TGPieces;
})();
