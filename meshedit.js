/* TGMeshEdit: the maths of a 3D frame's Edit Mode (app-frame3d-mesh.js), as Blender's. A mesh is { pos, idx, fg?, uv? }:
   welded vertices (pos, 3 per vertex), triangles (idx) and a face group per triangle (fg), so a quad or an n-gon is one
   face made of several triangles, the way Blender shows it. Selection is a Set of vertex indices; an edge or a face is
   selected when all its vertices are. Every operation is pure: it returns { mesh, sel } and never changes its input.
   No DOM. Test: node --test _test/meshedit.test.js */
(function () {
'use strict';

const EK = 1048576;      // edge key: smaller * EK + larger (vertex counts stay under 2^20)
const ekey = (a, b) => a < b ? a * EK + b : b * EK + a;
const nv = m => m.pos.length / 3;
const nt = m => m.idx.length / 3;
function out(m, pos, idx, fg, uv) {
  const r = { pos, idx, fg };
  if (uv) r.uv = uv;
  return r;
}
function triNormal(P, I, t) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
  return [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];      // (length = twice the area)
}
const unit = n => { const l = Math.hypot(n[0], n[1], n[2]); return l > 0 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 0, 0]; };
const fgOf = m => m.fg && m.fg.length === nt(m) ? m.fg : Array.from({ length: nt(m) }, (_, i) => i);

// vertices at the same place (and the same picture spot) become one; triangles that collapse are dropped
function weld(m) {
  const P = m.pos, U = m.uv && m.uv.length === nv(m) * 2 ? m.uv : null, I = m.idx, F = m.fg && m.fg.length === I.length / 3 ? m.fg : null;
  const map = new Map(), remap = new Int32Array(P.length / 3), pos = [], uv = U ? [] : null;
  for (let i = 0; i < P.length / 3; i++) {
    let k = Math.round(P[i * 3] * 1e5) + ',' + Math.round(P[i * 3 + 1] * 1e5) + ',' + Math.round(P[i * 3 + 2] * 1e5);
    if (U) k += '|' + Math.round(U[i * 2] * 1e5) + ',' + Math.round(U[i * 2 + 1] * 1e5);
    let j = map.get(k);
    if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(+P[i * 3], +P[i * 3 + 1], +P[i * 3 + 2]); if (uv) uv.push(+U[i * 2], +U[i * 2 + 1]); }
    remap[i] = j;
  }
  const idx = [], fg = [];
  for (let t = 0; t < I.length / 3; t++) {
    const a = remap[I[t * 3]], b = remap[I[t * 3 + 1]], c = remap[I[t * 3 + 2]];
    if (a === b || b === c || a === c) continue;
    idx.push(a, b, c); fg.push(F ? F[t] : t);
  }
  const r = out(m, pos, idx, fg, uv);
  if (!F) r.fg = planarGroups(r);
  return r;
}
// triangles that share an edge and lie in one plane make one face (a cube's six quads, a cylinder's n-gon caps)
function planarGroups(m) {
  const P = m.pos, I = m.idx, T = I.length / 3, par = Int32Array.from({ length: T }, (_, i) => i);
  const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const N = Array.from({ length: T }, (_, t) => unit(triNormal(P, I, t))), edges = new Map();
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
    const key = ekey(I[t * 3 + k], I[t * 3 + (k + 1) % 3]), e = edges.get(key);
    if (e) e.push(t); else edges.set(key, [t]);
  }
  for (const ts of edges.values()) {
    if (ts.length !== 2) continue;
    const [s, t] = ts, a = N[s], b = N[t];
    if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 1 - 1e-5) par[find(s)] = find(t);
  }
  const ids = new Map();
  return Array.from({ length: T }, (_, t) => { const r = find(t); if (!ids.has(r)) ids.set(r, ids.size); return ids.get(r); });
}

// what Edit Mode shows: the edges between faces (and open borders), the faces with their vertices, and per vertex its triangles
function topo(m) {
  const I = m.idx, T = nt(m), fg = fgOf(m), all = new Map(), vertTris = Array.from({ length: nv(m) }, () => []);
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
    const a = I[t * 3 + k], b = I[t * 3 + (k + 1) % 3], key = ekey(a, b), e = all.get(key);
    if (e) e.tris.push(t); else all.set(key, { a: Math.min(a, b), b: Math.max(a, b), tris: [t] });
    vertTris[a].push(t);
  }
  const edges = [];
  for (const e of all.values()) if (e.tris.length !== 2 || fg[e.tris[0]] !== fg[e.tris[1]]) edges.push(e);
  const byId = new Map();
  for (let t = 0; t < T; t++) {
    let f = byId.get(fg[t]);
    if (!f) byId.set(fg[t], f = { id: fg[t], tris: [], verts: new Set() });
    f.tris.push(t); for (let k = 0; k < 3; k++) f.verts.add(I[t * 3 + k]);
  }
  const faces = [...byId.values()].map(f => ({ id: f.id, tris: f.tris, verts: [...f.verts] }));
  return { edges, faces, vertTris, edgeMap: all, fg };
}
const has = (sel, vs) => vs.every(v => sel.has(v));
const selFaces = (t, sel) => t.faces.filter(f => has(sel, f.verts));
const selEdges = (t, sel) => t.edges.filter(e => sel.has(e.a) && sel.has(e.b));

// drops vertices no triangle uses (keeping the order of the rest); the selection follows
function compact(m, sel = new Set()) {
  const used = new Uint8Array(nv(m));
  for (const v of m.idx) used[v] = 1;
  const remap = new Int32Array(nv(m)).fill(-1), pos = [], uv = m.uv ? [] : null, s = new Set();
  for (let i = 0; i < used.length; i++) {
    if (!used[i]) continue;
    remap[i] = pos.length / 3;
    pos.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]);
    if (uv) uv.push(m.uv[i * 2], m.uv[i * 2 + 1]);
    if (sel.has(i)) s.add(remap[i]);
  }
  const ids = new Map(), fg = fgOf(m).map(g => { if (!ids.has(g)) ids.set(g, ids.size); return ids.get(g); });
  return { mesh: out(m, pos, Array.from(m.idx, v => remap[v]), fg, uv), sel: s };
}
function keepTris(m, keep, sel) {
  const idx = [], fg = [], F = fgOf(m);
  for (let t = 0; t < nt(m); t++) if (keep(t)) { idx.push(m.idx[t * 3], m.idx[t * 3 + 1], m.idx[t * 3 + 2]); fg.push(F[t]); }
  return compact(out(m, Array.from(m.pos), idx, fg, m.uv ? Array.from(m.uv) : null), sel);
}

// E: the selected faces as one region, pushed out (its border gets a side quad per edge, the old faces go); with no
// face selected, the selected edges each pull out a new quad. { mesh, sel: the new vertices, normal (local) | null }
function extrude(m, sel) {
  const t = topo(m), F = selFaces(t, sel), pos = Array.from(m.pos), uv = m.uv ? Array.from(m.uv) : null;
  const idx = Array.from(m.idx), fg = Array.from(t.fg);
  let next = fg.reduce((a, b) => Math.max(a, b), -1) + 1;
  const dup = new Map(), copy = v => {
    if (!dup.has(v)) { dup.set(v, pos.length / 3); pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); if (uv) uv.push(uv[v * 2], uv[v * 2 + 1]); }
    return dup.get(v);
  };
  const quad = (a, b, c, d) => { idx.push(a, b, c, a, c, d); fg.push(next, next); next++; };
  if (F.length) {
    const tris = new Set(F.flatMap(f => f.tris)), n = [0, 0, 0];
    for (const tr of tris) { const q = triNormal(m.pos, m.idx, tr); n[0] += q[0]; n[1] += q[1]; n[2] += q[2]; }
    const border = [];
    for (const tr of tris) for (let k = 0; k < 3; k++) {
      const a = m.idx[tr * 3 + k], b = m.idx[tr * 3 + (k + 1) % 3];
      if (t.edgeMap.get(ekey(a, b)).tris.filter(x => tris.has(x)).length === 1) border.push([a, b]);
    }
    for (const tr of tris) for (let k = 0; k < 3; k++) idx[tr * 3 + k] = copy(m.idx[tr * 3 + k]);
    for (const [a, b] of border) quad(a, b, copy(b), copy(a));
    const r = compact(out(m, pos, idx, fg, uv), new Set(dup.values()));
    return { ...r, normal: unit(n), kind: 'faces' };
  }
  const E = selEdges(t, sel);
  if (!E.length) return null;
  for (const e of E) {
    const tr = e.tris[0], I = m.idx;
    let a = e.a, b = e.b;
    for (let k = 0; k < 3; k++) if (I[tr * 3 + k] === e.b && I[tr * 3 + (k + 1) % 3] === e.a) { a = e.b; b = e.a; }
    quad(b, a, copy(a), copy(b));      // (the new face runs the edge the other way from its neighbour, so they face alike)
  }
  const r = compact(out(m, pos, idx, fg, uv), new Set(dup.values()));
  return { ...r, normal: null, kind: 'edges' };
}
// X: Vertices takes every face touching one; Edges the faces along a selected edge; Faces only whole selected faces
function remove(m, sel, what) {
  const t = topo(m);
  let gone;
  if (what === 'verts') gone = new Set(t.faces.filter(f => f.verts.some(v => sel.has(v))).map(f => f.id));
  else if (what === 'faces') gone = new Set(selFaces(t, sel).map(f => f.id));
  else {
    gone = new Set();
    for (const e of selEdges(t, sel)) for (const tr of e.tris) gone.add(t.fg[tr]);
  }
  if (!gone.size) return null;
  const r = keepTris(m, tr => !gone.has(t.fg[tr]), sel);
  return r;
}
// M: the selected vertices become one, at their centre (or at a point given in the mesh's own space)
function merge(m, sel, at) {
  const vs = [...sel].sort((a, b) => a - b);
  if (vs.length < 2) return null;
  const pos = Array.from(m.pos), uv = m.uv ? Array.from(m.uv) : null, k = vs[0], c = [0, 0, 0], u = [0, 0];
  for (const v of vs) { for (let j = 0; j < 3; j++) c[j] += pos[v * 3 + j] / vs.length; if (uv) { u[0] += uv[v * 2] / vs.length; u[1] += uv[v * 2 + 1] / vs.length; } }
  const p = at || c;
  pos.splice(k * 3, 3, p[0], p[1], p[2]);
  if (uv) uv.splice(k * 2, 2, u[0], u[1]);
  const idx = [], fg = [], F = fgOf(m), to = v => sel.has(v) ? k : v;
  for (let t = 0; t < nt(m); t++) {
    const a = to(m.idx[t * 3]), b = to(m.idx[t * 3 + 1]), c2 = to(m.idx[t * 3 + 2]);
    if (a === b || b === c2 || a === c2) continue;
    idx.push(a, b, c2); fg.push(F[t]);
  }
  return compact(out(m, pos, idx, fg, uv), new Set([k]));
}
// Shift D: copies of the selected faces, selected (the caller then moves them)
function duplicate(m, sel) {
  const t = topo(m), F = selFaces(t, sel);
  if (!F.length) return null;
  const pos = Array.from(m.pos), uv = m.uv ? Array.from(m.uv) : null, idx = Array.from(m.idx), fg = Array.from(t.fg), dup = new Map();
  let next = fg.reduce((a, b) => Math.max(a, b), -1) + 1;
  const copy = v => { if (!dup.has(v)) { dup.set(v, pos.length / 3); pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); if (uv) uv.push(uv[v * 2], uv[v * 2 + 1]); } return dup.get(v); };
  for (const f of F) { for (const tr of f.tris) { idx.push(copy(m.idx[tr * 3]), copy(m.idx[tr * 3 + 1]), copy(m.idx[tr * 3 + 2])); fg.push(next); } next++; }
  return { mesh: out(m, pos, idx, fg, uv), sel: new Set(dup.values()) };
}
// Ctrl L: everything joined to the selection
function linked(m, sel) {
  const t = topo(m), s = new Set(sel), stack = [...sel];
  while (stack.length) {
    const v = stack.pop();
    for (const tr of t.vertTris[v]) for (let k = 0; k < 3; k++) { const w = m.idx[tr * 3 + k]; if (!s.has(w)) { s.add(w); stack.push(w); } }
  }
  return s;
}
// switching to edge or face select keeps only what still makes whole edges / faces
function flush(m, sel, mode) {
  if (mode === 'vert') return new Set(sel);
  const t = topo(m), s = new Set();
  for (const x of mode === 'face' ? selFaces(t, sel).map(f => f.verts) : selEdges(t, sel).map(e => [e.a, e.b])) for (const v of x) s.add(v);
  return s;
}

const TGMeshEdit = { weld, planarGroups, topo, compact, extrude, remove, merge, duplicate, linked, flush, selFaces, selEdges, triNormal };
if (typeof module !== 'undefined') module.exports = TGMeshEdit; else window.TGMeshEdit = TGMeshEdit;
})();
