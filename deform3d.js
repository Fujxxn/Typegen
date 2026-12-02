/* TGDeform3D: the 3D modifiers of a Volume's run (app-mods3d.js), pure maths, no DOM. They work on pieces
   { id, mesh: { pos, nrm, idx, uv, face }, m } (mesh in its own space, m a column-major 4 × 4 placing it in the run's
   space: crop pixels, y up, z toward the viewer) and hand back new pieces; a mesh given is never changed.
   - array3d (Blender's Array, in 3D): count copies of the whole set, each moved by offset, turned by rot (X, Y, Z °) and
     scaled by scale % about ctx.center from the one before; ids <id>#<n>
   - deform3d (Simple Deform): twist / bend / taper by angle or factor along each piece's own long axis, or the run's
     X / Y / Z; per piece or the whole set as one
   - path3d (Curve): each piece's long axis laid along ctx.path (points, the run's space): stretched to its length or kept,
     depth from z0 to z1 along it, a twist about it
   - displace3d (Displace): points pushed along their normals by smooth noise (strength, size, seed)
   - random3d: each piece moved, tilted, turned, spun and sized by its own draw from (seed, id), so it keeps it
   Test: node --test _test/deform3d.test.js */
(function () {
'use strict';
const TYPES = ['array3d', 'deform3d', 'path3d', 'displace3d', 'random3d'];
const num = (v, lo, hi, def) => (v !== null && v !== '' && v !== undefined && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : def);
const vec = (v, lo, hi, def) => (Array.isArray(v) && v.length === 3 ? v.map((x, i) => num(x, lo, hi, def[i])) : def.slice());
const pick = (v, list) => (list.includes(v) ? v : list[0]);
function clean(type, v) {
  const o = v && typeof v === 'object' ? v : {};
  if (type === 'array3d') return { count: Math.round(num(o.count, 1, 200, 6)), offset: vec(o.offset, -1e5, 1e5, [0, 0, 0]), rot: vec(o.rot, -360, 360, [0, 0, 60]), scale: num(o.scale, 1, 1000, 100), pivot: Array.isArray(o.pivot) && o.pivot.length === 2 && o.pivot.every(Number.isFinite) ? o.pivot.slice() : 'center' };
  if (type === 'deform3d') return { deform_method: pick(o.deform_method, ['twist', 'bend', 'taper']), angle: num(o.angle, -3600, 3600, 45), factor: num(o.factor, -10, 10, 0.5), axis: pick(o.axis, ['piece', 'x', 'y', 'z']), scope: pick(o.scope, ['piece', 'whole']) };
  if (type === 'path3d') return { fit: pick(o.fit, ['stretch', 'keep']), z0: num(o.z0, -1e5, 1e5, 0), z1: num(o.z1, -1e5, 1e5, 0), twist: num(o.twist, -3600, 3600, 0), layer: typeof o.layer === 'string' ? o.layer.slice(0, 40) : '', index: Math.round(num(o.index, 0, 1e5, 0)) };
  if (type === 'displace3d') return { strength: num(o.strength, -1e4, 1e4, 10), size: num(o.size, 0.1, 1e5, 40), seed: Math.round(num(o.seed, 0, 1e9, 1)) };
  if (type === 'random3d') return { seed: Math.round(num(o.seed, 0, 1e9, 1)), z: num(o.z, 0, 1e5, 0), tilt: num(o.tilt, 0, 180, 0), turn: num(o.turn, 0, 180, 0), spin: num(o.spin, 0, 180, 0), size: num(o.size, 0, 99, 0) };
  return {};
}

/* ----- matrices (column-major 4 × 4) ----- */
const mul = (A, B) => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let x = 0; for (let k = 0; k < 4; k++) x += A[k * 4 + r] * B[c * 4 + k]; o[c * 4 + r] = x; } return o; };
const T = (x, y, z) => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const S = k => new Float64Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]);
const rad = d => d * Math.PI / 180;
const Rx = a => { const c = Math.cos(rad(a)), s = Math.sin(rad(a)); return new Float64Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
const Ry = a => { const c = Math.cos(rad(a)), s = Math.sin(rad(a)); return new Float64Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
const Rz = a => { const c = Math.cos(rad(a)), s = Math.sin(rad(a)); return new Float64Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
const about = (c, M) => mul(T(c[0], c[1], c[2]), mul(M, T(-c[0], -c[1], -c[2])));
const I = () => T(0, 0, 0);
const xf = (M, x, y, z) => [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];

/* ----- meshes ----- */
// normals again from the triangles (area weighted, per point as the mesh shares them)
function normals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i] += nx; n[i + 1] += ny; n[i + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]); if (l > 1e-12) { n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } else n[i + 2] = 1; }
  return n;
}
const withPos = (mesh, pos) => ({ ...mesh, pos, nrm: normals(pos, mesh.idx) });
// the piece's points in the run's space (its placement applied), as a new mesh; its placement then the identity
function baked(p) {
  const P = p.mesh.pos, out = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) { const q = xf(p.m, P[i], P[i + 1], P[i + 2]); out[i] = q[0]; out[i + 1] = q[1]; out[i + 2] = q[2]; }
  return out;
}
function boxOf(pos) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], pos[i + k]); b[k + 3] = Math.max(b[k + 3], pos[i + k]); }
  return b;
}

/* ----- Array 3D ----- */
function array3d(v, pieces, ctx) {
  const c = ctx.center || [0, 0, 0], step = mul(T(v.offset[0], v.offset[1], v.offset[2]), about(c, mul(Rz(v.rot[2]), mul(Ry(v.rot[1]), mul(Rx(v.rot[0]), S(v.scale / 100))))));
  const out = [];
  let A = I();
  for (let n = 0; n < v.count; n++) {
    for (const p of pieces) out.push({ ...p, id: p.id + '#' + n, m: mul(A, p.m) });
    A = mul(step, A);
  }
  return out;
}

/* ----- Simple Deform ----- */
// a frame along an axis: u along it, a and b across it; lo / hi the extent along u, c the middle across
function frameOf(pos, axis) {
  const b = boxOf(pos), ext = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
  let k = axis === 'x' ? 0 : axis === 'y' ? 1 : axis === 'z' ? 2 : ext[0] >= ext[1] ? 0 : 1;      // (a piece's long axis: its longer side in the page)
  const a = k === 2 ? 0 : k === 0 ? 1 : 0, c = 2 === k ? 1 : 2;
  return { k, a, c, lo: b[k], hi: b[k + 3], ma: (b[a] + b[a + 3]) / 2, mc: (b[c] + b[c + 3]) / 2 };
}
function deformPos(pos, v, f) {
  const out = new Float32Array(pos.length), L = Math.max(f.hi - f.lo, 1e-9), ang = rad(v.angle);
  for (let i = 0; i < pos.length; i += 3) {
    const s = pos[i + f.k], t = (s - f.lo) / L, x = pos[i + f.a] - f.ma, y = pos[i + f.c] - f.mc;
    let S1 = s, X = x, Y = y;
    if (v.deform_method === 'twist') { const th = ang * t, cs = Math.cos(th), sn = Math.sin(th); X = x * cs - y * sn; Y = x * sn + y * cs; }
    else if (v.deform_method === 'taper') { const k = 1 - v.factor * t; X = x * k; Y = y * k; }
    else if (Math.abs(ang) > 1e-9) {      // bend toward +c (out of the page for a piece): a circle of radius L / angle
      const r = L / ang, th = ang * t;
      S1 = f.lo + (r - y) * Math.sin(th); Y = r - (r - y) * Math.cos(th);
    }
    out[i + f.k] = S1; out[i + f.a] = X + f.ma; out[i + f.c] = Y + f.mc;
  }
  return out;
}
function deform3d(v, pieces) {
  if (v.scope === 'whole' || v.axis !== 'piece') {
    const all = pieces.map(baked), f = v.scope === 'whole' ? frameOf(Float32Array.from(all.flatMap(a => Array.from(a))), v.axis) : null;
    return pieces.map((p, i) => ({ ...p, mesh: withPos(p.mesh, deformPos(all[i], v, f || frameOf(all[i], v.axis))), m: I() }));
  }
  return pieces.map(p => ({ ...p, mesh: withPos(p.mesh, deformPos(p.mesh.pos, v, frameOf(p.mesh.pos, 'piece'))) }));
}

/* ----- Follow path ----- */
function path3d(v, pieces, ctx) {
  const pts = ctx.path;
  if (!Array.isArray(pts) || pts.length < 2) return pieces;
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = acc[acc.length - 1];
  if (total < 1e-9) return pieces;
  // where on the path a length d falls: its point and its direction
  const at = d => {
    d = Math.max(0, Math.min(total, d));
    let i = 1; while (i < acc.length - 1 && acc[i] < d) i++;
    const seg = acc[i] - acc[i - 1] || 1e-9, u = (d - acc[i - 1]) / seg, a = pts[i - 1], b = pts[i], dx = (b[0] - a[0]) / seg, dy = (b[1] - a[1]) / seg;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, dx, dy];
  };
  return pieces.map(p => {
    const P = baked(p), f = frameOf(P, 'piece'), L = Math.max(f.hi - f.lo, 1e-9), out = new Float32Array(P.length);
    // (the piece's long axis in the page, f.a across it, depth (f.c, z) stays depth)
    for (let i = 0; i < P.length; i += 3) {
      const t = (P[i + f.k] - f.lo) / L, d = v.fit === 'stretch' ? t * total : t * L, q = at(d);
      let x = P[i + f.a] - f.ma, z = P[i + 2] - f.mc;
      if (v.twist) { const th = rad(v.twist) * t, cs = Math.cos(th), sn = Math.sin(th), x1 = x * cs - z * sn; z = x * sn + z * cs; x = x1; }
      // (across: the left of the direction, as y up is the left of x)
      out[i] = q[0] - q[3] * x; out[i + 1] = q[1] + q[2] * x; out[i + 2] = z + f.mc + v.z0 + (v.z1 - v.z0) * t;
    }
    return { ...p, mesh: withPos(p.mesh, out), m: I() };
  });
}

/* ----- Displace ----- */
const hash3 = (x, y, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295 * 2 - 1; };
function noise(x, y, z, s) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z, sm = t => t * t * (3 - 2 * t), u = sm(fx), w = sm(fy), q = sm(fz);
  const L = (a, b, t) => a + (b - a) * t, h = (i, j, k) => hash3(X + i, Y + j, Z + k, s);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), u), L(h(0, 1, 0), h(1, 1, 0), u), w), L(L(h(0, 0, 1), h(1, 0, 1), u), L(h(0, 1, 1), h(1, 1, 1), u), w), q);
}
function displace3d(v, pieces) {
  if (!v.strength) return pieces;
  return pieces.map(p => {
    const P = baked(p), N = normals(P, p.mesh.idx), out = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 3) { const d = v.strength * noise(P[i] / v.size, P[i + 1] / v.size, P[i + 2] / v.size, v.seed); out[i] = P[i] + N[i] * d; out[i + 1] = P[i + 1] + N[i + 1] * d; out[i + 2] = P[i + 2] + N[i + 2] * d; }
    return { ...p, mesh: withPos(p.mesh, out), m: I() };
  });
}

/* ----- Randomize ----- */
// a piece's own numbers in [-1, 1] from (seed, id, which)
function draw(seed, id, which) {
  let h = 2166136261 ^ seed;
  for (const ch of String(id) + '|' + which) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295 * 2 - 1;
}
function random3d(v, pieces) {
  return pieces.map(p => {
    const b = boxOf(p.mesh.pos), c = xf(p.m, (b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), r = k => draw(v.seed, p.id, k);
    const M = mul(T(0, 0, v.z * r('z')), about(c, mul(Ry(v.turn * r('turn')), mul(Rx(v.tilt * r('tilt')), mul(Rz(v.spin * r('spin')), S(1 + v.size / 100 * r('size')))))));
    return { ...p, m: mul(M, p.m) };
  });
}

const RUN = { array3d, deform3d, path3d, displace3d, random3d };
const apply = (type, v, pieces, ctx = {}) => (RUN[type] ? RUN[type](clean(type, v), pieces, ctx) : pieces);
const TGDeform3D = { TYPES, clean, apply, normals };
if (typeof module !== 'undefined') module.exports = TGDeform3D; else window.TGDeform3D = TGDeform3D;
})();
