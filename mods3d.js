/* Typegen 3D modifiers (TGMods3D): Array, Mirror and Solidify on a triangle mesh, as Blender's modifiers do, with
   Blender's setting names and defaults. evaluate(mesh, mods) runs the modifiers in order. A mesh is { pos, idx, uv? } (flat arrays); built-in shapes are welded first. No DOM.
   Test: node --test _test/mods3d.test.js (against the installed Blender 5.2). */
(() => {

const DEFAULTS = {
  array: { count: 2, use_relative_offset: true, relative_offset_displace: [1, 0, 0], use_constant_offset: false, constant_offset_displace: [1, 0, 0], use_merge_vertices: false, merge_threshold: 0.01 },
  mirror: { use_axis: [true, false, false], use_mirror_merge: true, merge_threshold: 0.001 },
  solidify: { thickness: 0.01, offset: -1, use_rim: true, use_even_offset: false, use_flip_normals: false },
};
const NAMES = { array: 'Array', mirror: 'Mirror', solidify: 'Solidify' };
const TYPES = Object.keys(DEFAULTS);

/* ---------------- cleaning settings ---------------- */
function clean(m) {
  if (!m || !DEFAULTS[m.type]) return null;
  const d = DEFAULTS[m.type], out = { type: m.type };
  if (m.show === false) out.show = false;
  for (const k in d) {
    const v = m[k], dv = d[k];
    if (Array.isArray(dv)) out[k] = Array.isArray(v) && v.length === 3 ? v.map((x, i) => typeof dv[i] === 'boolean' ? !!x : (Number.isFinite(+x) ? +x : dv[i])) : dv.slice();
    else if (typeof dv === 'boolean') out[k] = v === undefined ? dv : !!v;
    else out[k] = Number.isFinite(+v) ? +v : dv;
  }
  if (m.type === 'array') out.count = Math.max(1, Math.min(1000, Math.round(out.count)));
  if (m.type === 'solidify') out.offset = Math.max(-1, Math.min(1, out.offset));
  for (const k of ['merge_threshold']) if (k in out) out[k] = Math.max(0, out[k]);
  return out;
}
const make = type => clean({ type });

/* ---------------- mesh helpers ---------------- */
function weld(m) {
  const P = m.pos, U = m.uv, map = new Map(), pos = [], uv = U ? [] : null, remap = new Int32Array(P.length / 3);
  for (let i = 0; i < P.length / 3; i++) {
    let key = Math.round(P[3 * i] * 1e5) + ',' + Math.round(P[3 * i + 1] * 1e5) + ',' + Math.round(P[3 * i + 2] * 1e5);
    if (U) key += '|' + Math.round(U[2 * i] * 1e5) + ',' + Math.round(U[2 * i + 1] * 1e5);
    let j = map.get(key);
    if (j === undefined) { j = pos.length / 3; map.set(key, j); pos.push(P[3 * i], P[3 * i + 1], P[3 * i + 2]); if (uv) uv.push(U[2 * i], U[2 * i + 1]); }
    remap[i] = j;
  }
  const idx = Array.from(m.idx, i => remap[i]);
  return tidy({ pos, idx, uv });
}
// drop triangles that lost an area to merging and repeats of the same triangle (the first kept), then unused points
function tidy(m) {
  const seen = new Set(), idx = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t], b = m.idx[t + 1], c = m.idx[t + 2];
    if (a === b || b === c || a === c) continue;
    const key = [a, b, c].sort((x, y) => x - y).join(',');
    if (seen.has(key)) continue;
    seen.add(key); idx.push(a, b, c);
  }
  const used = new Int32Array(m.pos.length / 3).fill(-1), pos = [], uv = m.uv ? [] : null;
  for (const i of idx) if (used[i] < 0) { used[i] = pos.length / 3; pos.push(m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]); if (uv) uv.push(m.uv[2 * i], m.uv[2 * i + 1]); }
  return { pos, idx: idx.map(i => used[i]), uv };
}
function bbox(P) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); }
  return mn[0] <= mx[0] ? [mn, mx] : [[0, 0, 0], [0, 0, 0]];
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-20 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b)))));

/* ---------------- Array ---------------- */
function array(m, s) {
  const [mn, mx] = bbox(m.pos), n = m.pos.length / 3, off = [0, 0, 0];
  for (let k = 0; k < 3; k++) off[k] = (s.use_relative_offset ? s.relative_offset_displace[k] * (mx[k] - mn[k]) : 0) + (s.use_constant_offset ? s.constant_offset_displace[k] : 0);
  const pos = [], idx = [], uv = m.uv ? [] : null, remap = [];
  for (let c = 0; c < s.count; c++) {
    for (let i = 0; i < n; i++) { pos.push(m.pos[3 * i] + off[0] * c, m.pos[3 * i + 1] + off[1] * c, m.pos[3 * i + 2] + off[2] * c); if (uv) uv.push(m.uv[2 * i], m.uv[2 * i + 1]); remap.push(c * n + i); }
    for (const i of m.idx) idx.push(c * n + i);
  }
  if (s.use_merge_vertices && s.count > 1) {
    const d2 = s.merge_threshold * s.merge_threshold;
    for (let c = 1; c < s.count; c++) for (let i = 0; i < n; i++) {
      const a = c * n + i;
      for (let j = 0; j < n; j++) {
        const b = remap[(c - 1) * n + j], dx = pos[3 * a] - pos[3 * b], dy = pos[3 * a + 1] - pos[3 * b + 1], dz = pos[3 * a + 2] - pos[3 * b + 2];
        if (dx * dx + dy * dy + dz * dz <= d2) { remap[a] = b; break; }
      }
    }
    for (let t = 0; t < idx.length; t++) idx[t] = remap[idx[t]];
  }
  return tidy({ pos, idx, uv });
}

/* ---------------- Mirror ---------------- */
function mirror(m, s) {
  for (let k = 0; k < 3; k++) {
    if (!s.use_axis[k]) continue;
    const n = m.pos.length / 3, pos = m.pos.slice(), uv = m.uv ? m.uv.slice() : null, idx = m.idx.slice(), to = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const v = m.pos[3 * i + k];
      if (s.use_mirror_merge && 2 * Math.abs(v) <= s.merge_threshold) { pos[3 * i + k] = 0; to[i] = i; continue; }
      to[i] = pos.length / 3;
      pos.push(m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]); pos[pos.length - 3 + k] = -v;
      if (uv) uv.push(m.uv[2 * i], m.uv[2 * i + 1]);
    }
    for (let t = 0; t < m.idx.length; t += 3) idx.push(to[m.idx[t]], to[m.idx[t + 2]], to[m.idx[t + 1]]);
    m = tidy({ pos, idx, uv });
  }
  return m;
}

/* ---------------- Solidify ---------------- */
function solidify(m, s) {
  const P = m.pos, I = m.idx, n = P.length / 3, p = i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  const vn = Array.from({ length: n }, () => [0, 0, 0]), fn = [], corner = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], A = p(a), B = p(b), C = p(c), f = norm(cross(sub(B, A), sub(C, A)));
    fn.push(f);
    const w = [angle(sub(B, A), sub(C, A)), angle(sub(A, B), sub(C, B)), angle(sub(A, C), sub(B, C))];
    corner.push(w);
    [a, b, c].forEach((v, j) => { vn[v][0] += f[0] * w[j]; vn[v][1] += f[1] * w[j]; vn[v][2] += f[2] * w[j]; });
  }
  for (let i = 0; i < n; i++) vn[i] = norm(vn[i]);
  const scale = new Float64Array(n).fill(1);
  if (s.use_even_offset) {
    const sum = new Float64Array(n), wsum = new Float64Array(n);
    for (let t = 0, f = 0; t < I.length; t += 3, f++) for (let j = 0; j < 3; j++) {
      const v = I[t + j], c = Math.abs(dot(fn[f], vn[v]));
      sum[v] += corner[f][j] * (c > 1e-6 ? 1 / c : 1); wsum[v] += corner[f][j];
    }
    for (let i = 0; i < n; i++) if (wsum[i] > 0) scale[i] = sum[i] / wsum[i];
  }
  const t0 = s.thickness * (s.offset + 1) / 2, t1 = s.thickness * (s.offset - 1) / 2, pos = [], uv = m.uv ? [] : null;
  for (const at of [t0, t1]) for (let i = 0; i < n; i++) {
    const d = at * scale[i];
    pos.push(P[3 * i] + vn[i][0] * d, P[3 * i + 1] + vn[i][1] * d, P[3 * i + 2] + vn[i][2] * d);
    if (uv) uv.push(m.uv[2 * i], m.uv[2 * i + 1]);
  }
  const idx = [];
  for (let t = 0; t < I.length; t += 3) idx.push(I[t], I[t + 1], I[t + 2]);
  for (let t = 0; t < I.length; t += 3) idx.push(I[t] + n, I[t + 2] + n, I[t + 1] + n);
  if (s.use_rim) {
    const uses = new Map();
    for (let t = 0; t < I.length; t += 3) for (let j = 0; j < 3; j++) {
      const a = I[t + j], b = I[t + (j + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a, e = uses.get(key);
      if (e) e.n++; else uses.set(key, { n: 1, a, b });
    }
    for (const e of uses.values()) if (e.n === 1) idx.push(e.a, e.a + n, e.b, e.b, e.a + n, e.b + n);
  }
  if (s.use_flip_normals) for (let t = 0; t < idx.length; t += 3) { const x = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = x; }
  return tidy({ pos, idx, uv });
}

/* ---------------- the stack ---------------- */
const RUN = { array, mirror, solidify };
// opts.weld (default on): join points that sit together first, for shapes stored with split points per face (the
// built-in primitives); a mesh's own points are left as they are, as Blender's
function evaluate(mesh, mods, opts = {}) {
  const src = { pos: Array.from(mesh.pos), idx: Array.from(mesh.idx), uv: mesh.uv && mesh.uv.length * 3 === mesh.pos.length * 2 ? Array.from(mesh.uv) : null };
  let m = opts.weld === false ? src : weld(src);
  for (const raw of mods || []) {
    const s = clean(raw);
    if (!s || s.show === false || !m.idx.length) continue;
    m = RUN[s.type](m, s);
  }
  return { pos: Float32Array.from(m.pos), idx: Uint32Array.from(m.idx), ...(m.uv ? { uv: Float32Array.from(m.uv) } : {}) };
}
const key = mods => JSON.stringify((mods || []).map(clean).filter(s => s && s.show !== false));

const TGMods3D = { DEFAULTS, NAMES, TYPES, clean, make, evaluate, key, weld };
if (typeof module !== 'undefined') module.exports = TGMods3D; else window.TGMods3D = TGMods3D;
})();
