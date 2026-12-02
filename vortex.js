/* TGVortex: the chrome vortex's geometry, after the Blender study _test/rigs/chrome-vortex.py: blades (crescent outlines
   pointed at both ends, extruded with a round bevel by TGMesh3D.extrude as Blender's curves are, an inset rib that steps the
   face, a few curved thorns) swept round a centre in 3D, each tilted and at its own height, and the neon sigil (rings, an
   eight-point star, cross arms with ticks, beads) as tubes. Seeded: a seed gives the same piece every time, each part named
   by its blade's index (b12, b12.rib, b12.t0, sigil.ring0...) so edits to one part can be kept across a rebuild.
   Z up, as the 3D frame. No DOM. Test: node --test _test/vortex.test.js */
(function () {
'use strict';
const M3 = typeof TGMesh3D !== 'undefined' ? TGMesh3D : require('./mesh3d.js');
const DEF = { seed: 7, count: 78, length: [3, 6.5], width: [0.28, 0.58], curl: [0.7, 1.5], thorns: [1, 4], rib: true, spread: [1.6, 4.8], height: [-2.2, 1.6], sigil: true };
const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, +v)) : d);
const range = (r, lo, hi, d) => { if (!Array.isArray(r) || r.length !== 2) return d.slice(); const a = num(r[0], lo, hi, d[0]), b = num(r[1], lo, hi, d[1]); return a <= b ? [a, b] : [b, a]; };
function clean(v) {
  v = v && typeof v === 'object' ? v : {};
  return { seed: Number.isFinite(+v.seed) && v.seed !== null && v.seed !== '' ? Math.round(+v.seed) : DEF.seed, count: Math.round(num(v.count, 1, 300, DEF.count)),
    length: range(v.length, 0.2, 30, DEF.length), width: range(v.width, 0.02, 5, DEF.width), curl: range(v.curl, -3, 3, DEF.curl), thorns: range(v.thorns, 0, 8, DEF.thorns).map(Math.round),
    rib: v.rib === undefined ? DEF.rib : !!v.rib, spread: range(v.spread, 0, 30, DEF.spread), height: range(v.height, -20, 20, DEF.height), sigil: v.sigil === undefined ? DEF.sigil : !!v.sigil };
}
// a small seeded random stream (mulberry32)
function rand(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ---------------- a blade ---------------- */
// One blade's outline in its own plane: root at the origin, sweeping +x and curling by bend radians; width W sin(pi t^0.72)^0.85
// (pointed at both ends, widest about a third along); bias pushes more of the width to the outer side; inset narrows it
// all round (the rib). The left side root to tip, then the right side back, its two ends left out (they are the left's).
function crescent(L, W, bend, bias, n = 48, inset = 0) {
  const C = [], Nn = [], sg = bend >= 0 ? 1 : -1, R = L / Math.max(Math.abs(bend), 1e-3);
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = bend * t;
    C.push(Math.abs(bend) > 1e-3 ? [R * Math.sin(Math.abs(a)), R * (1 - Math.cos(a)) * sg] : [L * t, 0]);
    const tx = Math.cos(a), ty = Math.sin(Math.abs(a)) * sg;
    Nn.push([-ty, tx]);
  }
  // (never quite zero: a tip of no width gives the bevel's miter no angle, and it shot out as a long spike)
  const w = t => Math.max(W * 0.012, W * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.85));
  const dl = C.map((c, i) => w(i / n) * (1 + bias) - inset), dr = C.map((c, i) => w(i / n) * (1 - bias) - inset), floor = W * 0.012;
  // (an inset outline (the rib) keeps only the stretch that still has width: zero-width tails spiked the bevel)
  let i0 = 0, i1 = n;
  if (inset > 0) { while (i0 < n && (dl[i0] <= floor || dr[i0] <= floor)) i0++; while (i1 > i0 && (dl[i1] <= floor || dr[i1] <= floor)) i1--; if (i1 - i0 < 2) return []; }
  const D = (d, i) => (i === i0 || i === i1 ? Math.max(floor, Math.min(d, floor)) : Math.max(floor, d));
  const left = [], right = [];
  for (let i = i0; i <= i1; i++) { const c = C[i], m = Nn[i]; left.push([c[0] + m[0] * D(dl[i], i), c[1] + m[1] * D(dl[i], i)]); right.push([c[0] - m[0] * D(dr[i], i), c[1] - m[1] * D(dr[i], i)]); }
  return inset > 0 ? left.concat(right.reverse()) : left.concat(right.reverse().slice(1, -1));      // (a plain blade: its right side's two ends are the left's, within a hair)
}
// (the extrude wants a ring without repeated points: the pointed ends' zero-width points are merged)
const ring = pts => { const out = []; for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p); } return out; };
// the blade's solid: the study's thickness (half 0.22 W each side) and bevel (0.28 of it)
function bladeMesh(L, W, bend, bias, inset = 0, k = 1, bevK = 0.28, res = 3) {
  const thick = W * 0.22 * k;
  const m = M3.extrude([ring(crescent(L, W, bend, bias, 48, inset))], { extrude: thick, bevelDepth: thick * bevK, bevelResolution: res });
  m.key = 'vxb:' + [L, W, bend, bias, inset, k, bevK, res].map(v => +v.toFixed(6)).join(',');      // (its own key: gl3d.js need not hash its points every frame)
  return m;
}

/* ---------------- tubes (the sigil) ---------------- */
// a circle of radius r swept along a polyline (closed: joined round; open: capped)
function tube(pts, r, closed, sides = 8) {
  const n = pts.length, pos = [], nrm = [], idx = [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  for (let i = 0; i < n; i++) {
    const p = pts[i], prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], next = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const T = unit(sub(next, prev)), up = Math.abs(T[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], U = unit(cross(T, up)), V = cross(T, U);
    for (let s = 0; s < sides; s++) {
      const a = s / sides * Math.PI * 2, d = [U[0] * Math.cos(a) + V[0] * Math.sin(a), U[1] * Math.cos(a) + V[1] * Math.sin(a), U[2] * Math.cos(a) + V[2] * Math.sin(a)];
      pos.push(p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r); nrm.push(...d);
    }
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = i * sides, b = ((i + 1) % n) * sides;
    for (let s = 0; s < sides; s++) { const s2 = (s + 1) % sides; idx.push(a + s, b + s, b + s2, a + s, b + s2, a + s2); }
  }
  if (!closed) for (const [i, dir] of [[0, -1], [n - 1, 1]]) {      // caps: a fan round each end's middle
    const c = pos.length / 3, p = pts[i], T = unit(sub(pts[Math.min(n - 1, Math.max(0, i + dir))], pts[i])).map(v => v * dir);
    pos.push(...p); nrm.push(...T);
    for (let s = 0; s < sides; s++) { const s2 = (s + 1) % sides; if (dir > 0) idx.push(c, i * sides + s, i * sides + s2); else idx.push(c, i * sides + s2, i * sides + s); }
  }
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx), key: 'vxt:' + n + ':' + r + ':' + closed + ':' + pts[0].map(v => +v.toFixed(5)) + ':' + pts[n - 1].map(v => +v.toFixed(5)) };
}
function sigil() {
  const out = [], circle = (R, n) => Array.from({ length: n }, (_, k) => { const a = k / n * Math.PI * 2; return [R * Math.cos(a), R * Math.sin(a), 0]; });
  const add = (key, mesh) => out.push({ key, mesh, pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], mat: 'neon' });
  add('sigil.ring0', tube(circle(3.6, 160), 0.07, true)); add('sigil.ring1', tube(circle(3.35, 160), 0.035, true)); add('sigil.ring2', tube(circle(1.1, 90), 0.05, true));
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; add('sigil.spoke' + k, tube([[0, 0, 0], [1.1 * Math.cos(a), 1.1 * Math.sin(a), 0]], 0.045, false)); }
  [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2].forEach((a, k) => {
    add('sigil.arm' + k, tube([[1.1 * Math.cos(a), 1.1 * Math.sin(a), 0], [3.6 * Math.cos(a), 3.6 * Math.sin(a), 0]], 0.04, false));
    [2.1, 2.8].forEach((d, j) => { const c = [d * Math.cos(a), d * Math.sin(a), 0], n = [-Math.sin(a) * 0.28, Math.cos(a) * 0.28, 0]; add('sigil.tick' + (k * 2 + j), tube([[c[0] - n[0], c[1] - n[1], 0], [c[0] + n[0], c[1] + n[1], 0]], 0.035, false)); });
  });
  for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2 + 0.05; add('sigil.bead' + k, tube([[3.48 * Math.cos(a), 3.48 * Math.sin(a), 0], [3.48 * Math.cos(a + 0.05), 3.48 * Math.sin(a + 0.05), 0]], 0.06, false)); }
  return out;
}

/* ---------------- the piece ---------------- */
// Blender's XYZ Euler (radians) as a quaternion [x, y, z, w]; q * r; turning a point
const qEuler = (x, y, z) => { const cx = Math.cos(x / 2), sx = Math.sin(x / 2), cy = Math.cos(y / 2), sy = Math.sin(y / 2), cz = Math.cos(z / 2), sz = Math.sin(z / 2);
  return [sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz]; };
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qApply = (q, v) => { const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; };
const r5 = v => +v.toFixed(5);
// the whole piece: [{ key, mesh: { pos, nrm, idx }, pos, rot, scale, mat: 'chrome' | 'rib' | 'neon' }]
function build(v) {
  v = clean(v);
  const R = rand(v.seed * 2654435761 + 17), U = (r) => r[0] + (r[1] - r[0]) * R(), out = [];
  for (let i = 0; i < v.count; i++) {
    const L = U(v.length), W = U(v.width), bend = U(v.curl), bias = 0.15 + 0.3 * R();
    const th = R() * Math.PI * 2, r0 = U(v.spread), z = U(v.height);
    const head = th + Math.PI / 2 - (0.2 + 0.7 * R()), rot = qEuler(-0.55 + 1.1 * R(), -0.35 + 0.7 * R(), head), s = 0.8 + 0.35 * R();
    const pos = [r5(r0 * Math.cos(th)), r5(r0 * Math.sin(th)), r5(z)], q = rot.map(r5), scale = [r5(s), r5(s), r5(s)];
    out.push({ key: 'b' + i, mesh: bladeMesh(L, W, bend, bias), pos, rot: q, scale, mat: 'chrome' });
    // (the study's rib: 1.35 x as thick, its bevel 0.3 of the blade's half thickness; a thorn: 0.7 of it, bevel 0.3 of that)
    if (v.rib) out.push({ key: 'b' + i + '.rib', mesh: bladeMesh(L * 0.93, W, bend * 0.97, bias, W * 0.32, 1.35, 0.3 / 1.35, 2), pos, rot: q, scale, mat: 'rib' });
    const nt = Math.round(U(v.thorns)), sg = bend >= 0 ? 1 : -1, Rad = L / Math.max(Math.abs(bend), 1e-3);
    for (let k = 0; k < nt; k++) {
      const t = 0.18 + 0.42 * R(), a = bend * t, base = [Rad * Math.sin(Math.abs(a)), Rad * (1 - Math.cos(a)) * sg, 0];
      const tl = qEuler(0, 0, Math.abs(a) * sg - (0.5 + 0.6 * R()) * sg), tq = qMul(rot, tl), off = qApply(rot, base.map(x => x * s));
      const tL = L * (0.16 + 0.14 * R());
      out.push({ key: 'b' + i + '.t' + k, mesh: bladeMesh(tL, W * 0.35, -bend * 0.8, 0.2, 0, 2, 0.3 / 0.7, 2), pos: pos.map((x, j) => r5(x + off[j])), rot: tq.map(r5), scale, mat: 'chrome' });
    }
  }
  if (v.sigil) out.push(...sigil());
  return out;
}
const TGVortex = { DEF, clean, crescent, bladeMesh, tube, build };
if (typeof module !== 'undefined') module.exports = TGVortex; else window.TGVortex = TGVortex;
})();
