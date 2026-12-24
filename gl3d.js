/* TGGL3D: the 3D frame's renderer. Shapes (Blender's default sizes, Z up), object matrices, picking by ray, and a
   WebGL2 drawing of a scene into a canvas: soft studio light, selection outlines, the floor grid while editing.
   Uses TGCam3D for the camera. Shapes, matrices and picking load in Node too: _test/gl3d.test.js. */
(function () {
'use strict';

/* ---------------- shapes ---------------- */
function build(fill) {
  const pos = [], nrm = [], idx = [];
  const v = (p, n) => { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); return pos.length / 3 - 1; };
  fill(v, (a, b, c) => idx.push(a, b, c));
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint32Array(idx) };
}
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const SHAPES = {
  cube: () => build((v, t) => {
    for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const n = [0, 0, 0]; n[ax] = s;
      const u = (ax + 1) % 3, w = (ax + 2) % 3, q = [];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0]; p[ax] = s; p[u] = a; p[w] = b; q.push(v(p, n)); }
      if (s > 0) { t(q[0], q[1], q[2]); t(q[0], q[2], q[3]); } else { t(q[0], q[2], q[1]); t(q[0], q[3], q[2]); }
    }
  }),
  sphere: () => build((v, t) => {
    const S = 32, R = 16;
    for (let r = 0; r <= R; r++) for (let s = 0; s <= S; s++) {
      const th = r / R * Math.PI, ph = s / S * 2 * Math.PI, p = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
      v(p, p);
    }
    for (let r = 0; r < R; r++) for (let s = 0; s < S; s++) {
      const a = r * (S + 1) + s, b = a + S + 1;
      if (r) t(a, b, a + 1);
      if (r < R - 1) t(a + 1, b, b + 1);
    }
  }),
  cylinder: () => build((v, t) => {
    const S = 32;
    for (let s = 0; s <= S; s++) { const a = s / S * 2 * Math.PI, c = Math.cos(a), n = Math.sin(a); v([c, n, -1], [c, n, 0]); v([c, n, 1], [c, n, 0]); }
    for (let s = 0; s < S; s++) { const i = s * 2; t(i, i + 2, i + 1); t(i + 1, i + 2, i + 3); }
    for (const z of [-1, 1]) {
      const mid = v([0, 0, z], [0, 0, z]), ring = [];
      for (let s = 0; s <= S; s++) { const a = s / S * 2 * Math.PI; ring.push(v([Math.cos(a), Math.sin(a), z], [0, 0, z])); }
      for (let s = 0; s < S; s++) if (z > 0) t(mid, ring[s], ring[s + 1]); else t(mid, ring[s + 1], ring[s]);
    }
  }),
  cone: () => build((v, t) => {
    const S = 32;
    for (let s = 0; s < S; s++) {
      const a0 = s / S * 2 * Math.PI, a1 = (s + 1) / S * 2 * Math.PI, am = (a0 + a1) / 2;
      const b0 = v([Math.cos(a0), Math.sin(a0), -1], unit([Math.cos(a0), Math.sin(a0), 0.5])), b1 = v([Math.cos(a1), Math.sin(a1), -1], unit([Math.cos(a1), Math.sin(a1), 0.5]));
      const tip = v([0, 0, 1], unit([Math.cos(am), Math.sin(am), 0.5]));
      t(b0, b1, tip);
    }
    const mid = v([0, 0, -1], [0, 0, -1]), ring = [];
    for (let s = 0; s <= S; s++) { const a = s / S * 2 * Math.PI; ring.push(v([Math.cos(a), Math.sin(a), -1], [0, 0, -1])); }
    for (let s = 0; s < S; s++) t(mid, ring[s + 1], ring[s]);
  }),
  torus: () => build((v, t) => {
    const M = 48, N = 12, R = 1, r = 0.25;
    for (let i = 0; i <= M; i++) for (let j = 0; j <= N; j++) {
      const u = i / M * 2 * Math.PI, w = j / N * 2 * Math.PI, c = [Math.cos(u), Math.sin(u), 0];
      const n = [Math.cos(w) * c[0], Math.cos(w) * c[1], Math.sin(w)];
      v([c[0] * R + n[0] * r, c[1] * R + n[1] * r, n[2] * r], n);
    }
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
      const a = i * (N + 1) + j, b = a + N + 1;
      t(a, b, a + 1); t(a + 1, b, b + 1);
    }
  }),
  plane: () => build((v, t) => { const n = [0, 0, 1]; const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => v([x, y, 0], n)); t(q[0], q[1], q[2]); t(q[0], q[2], q[3]); }),
};
const SHAPE_NAMES = { cube: 'Cube', sphere: 'UV Sphere', cylinder: 'Cylinder', cone: 'Cone', torus: 'Torus', plane: 'Plane' };
const meshCache = new Map();
function mesh(type) {
  if (!meshCache.has(type)) meshCache.set(type, (SHAPES[type] || SHAPES.cube)());
  return meshCache.get(type);
}

function meshKey(o) {
  if (o.type !== 'mesh') return o.type;
  if (o.mesh && typeof o.mesh.key === 'string') return o.mesh.key;      // (a mesh never changed in place carries its own key: vortex parts, Rendered Volumes' solids)
  const P = o.mesh && o.mesh.pos;
  if (!P || !P.length) return 'mesh:empty';
  let h = 2166136261;
  let step = Math.max(1, Math.floor(P.length / 4096));
  if (step > 1 && step % 3 === 0) step++;      // (never a multiple of 3: that would read only the x of every point)
  for (let i = 0; i < P.length; i += step) { h ^= Math.round(P[i] * 1e5); h = Math.imul(h, 16777619); }
  const U = o.mesh.uv;
  if (U) for (let i = 0; i < U.length; i++) { h ^= Math.round(U[i] * 1e5); h = Math.imul(h, 16777619); }
  return 'mesh:' + P.length + ':' + (o.mesh.idx ? o.mesh.idx.length : 0) + ':' + (U ? 'u' : '') + (h >>> 0).toString(36);
}
const objMeshCache = new Map();
// the mesh drawn, picked and measured: its modifiers (mods3d.js) applied, as Blender's evaluated mesh
const modsOn = o => Array.isArray(o.mods) && o.mods.length && typeof TGMods3D !== 'undefined';
const evalKey = o => modsOn(o) ? meshKey(o) + '|' + TGMods3D.key(o.mods) : meshKey(o);
function geometry(o) {
  if (modsOn(o)) {
    const key = evalKey(o);
    let m = objMeshCache.get(key);
    if (!m) {
      const e = TGMods3D.evaluate(baseGeometry(o), o.mods, { weld: o.type !== 'mesh' });
      m = { pos: e.pos, idx: e.idx, uv: e.uv || null, nrm: smoothNormals(e.pos, e.idx) };
      objMeshCache.set(key, m);
      if (objMeshCache.size > 256) objMeshCache.delete(objMeshCache.keys().next().value);
    }
    return m;
  }
  return baseGeometry(o);
}
function baseGeometry(o) {
  if (o.type !== 'mesh') return mesh(o.type);
  const key = meshKey(o);
  let m = objMeshCache.get(key);
  if (!m) {
    const src = o.mesh || { pos: [], idx: [] };
    m = { pos: Float32Array.from(src.pos || []), nrm: src.nrm && src.nrm.length === (src.pos || []).length ? Float32Array.from(src.nrm) : null, idx: Uint32Array.from(src.idx || []), uv: src.uv && src.uv.length * 3 === (src.pos || []).length * 2 ? Float32Array.from(src.uv) : null };
    if (!m.nrm) m.nrm = smoothNormals(m.pos, m.idx);
    objMeshCache.set(key, m);
    if (objMeshCache.size > meshRoom) objMeshCache.delete(objMeshCache.keys().next().value);
  }
  return m;
}
// how many meshes are kept (here and on the card): enough for the biggest scene drawn lately, so a scene of 400 parts never
// pushes its own parts out and uploads them again each frame
let meshRoom = 256;
const meshRoomFor = n => { meshRoom = Math.max(meshRoom, Math.min(4096, n * 2 + 32)); };
function smoothNormals(P, I) {
  const N = new Float32Array(P.length);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [a, b, c]) { N[v] += n[0]; N[v + 1] += n[1]; N[v + 2] += n[2]; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
function flatten(m) {
  const P = m.pos, I = m.idx, U = m.uv, pos = new Float32Array(I.length * 3), nrm = new Float32Array(I.length * 3), idx = new Uint32Array(I.length), uv = U ? new Float32Array(I.length * 2) : null;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n = n.map(v => v / l);
    for (let k = 0; k < 3; k++) { const v = I[i + k] * 3; pos.set([P[v], P[v + 1], P[v + 2]], (i + k) * 3); nrm.set(n, (i + k) * 3); idx[i + k] = i + k; if (uv) uv.set([U[I[i + k] * 2], U[I[i + k] * 2 + 1]], (i + k) * 2); }
  }
  return uv ? { pos, nrm, idx, uv } : { pos, nrm, idx };
}
function wireEdges(m) {
  const P = m.pos, I = m.idx, key = (p) => Math.round(P[p] * 1e5) + ',' + Math.round(P[p + 1] * 1e5) + ',' + Math.round(P[p + 2] * 1e5);
  const faceN = i => { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]; const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...n) || 1; return n.map(v => v / l); };
  const edges = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const n = faceN(i);
    for (let k = 0; k < 3; k++) {
      const a = I[i + k], b = I[i + (k + 1) % 3], ka = key(a * 3), kb = key(b * 3), id = ka < kb ? ka + '|' + kb : kb + '|' + ka;
      const e = edges.get(id);
      if (e) e.n.push(n); else edges.set(id, { a, b, n: [n] });
    }
  }
  const out = [];
  for (const e of edges.values()) {
    if (e.n.length === 2 && e.n[0][0] * e.n[1][0] + e.n[0][1] * e.n[1][1] + e.n[0][2] * e.n[1][2] > 1 - 1e-6) continue;
    out.push(e.a, e.b);
  }
  return new Uint32Array(out);
}

/* ---------------- objects ---------------- */
function qApply(q, p) {
  const u = [q[0], q[1], q[2]], c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const t = c(u, p).map(x => x * 2), s = c(u, t);
  return [p[0] + t[0] * q[3] + s[0], p[1] + t[1] * q[3] + s[1], p[2] + t[2] * q[3] + s[2]];
}
function modelMatrix(o) {
  const [x, y, z, w] = o.rot, s = o.scale;
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return new Float32Array([
    (1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0,
    2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
    2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
    o.pos[0], o.pos[1], o.pos[2], 1,
  ]);
}
const toLocal = (o, p, isDir) => {
  const d = isDir ? p : [p[0] - o.pos[0], p[1] - o.pos[1], p[2] - o.pos[2]];
  const r = qApply([-o.rot[0], -o.rot[1], -o.rot[2], o.rot[3]], d);
  return [r[0] / (o.scale[0] || 1e-9), r[1] / (o.scale[1] || 1e-9), r[2] / (o.scale[2] || 1e-9)];
};
function rayHit(o, from, dir) {
  const m = geometry(o), P = m.pos, I = m.idx, a = toLocal(o, from, false), d = toLocal(o, dir, true);
  let best = Infinity;
  for (let i = 0; i < I.length; i += 3) {
    const i0 = I[i] * 3, i1 = I[i + 1] * 3, i2 = I[i + 2] * 3;
    const e1 = [P[i1] - P[i0], P[i1 + 1] - P[i0 + 1], P[i1 + 2] - P[i0 + 2]], e2 = [P[i2] - P[i0], P[i2 + 1] - P[i0 + 1], P[i2 + 2] - P[i0 + 2]];
    const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det, s = [a[0] - P[i0], a[1] - P[i0 + 1], a[2] - P[i0 + 2]];
    const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * inv;
    if (u < 0 || u > 1) continue;
    const qv = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const vv = (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]) * inv;
    if (vv < 0 || u + vv > 1) continue;
    const t = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) * inv;
    if (t > 1e-6 && t < best) best = t;
  }
  return best;
}
function pickHit(scene, ray) {
  let id = null, best = Infinity;
  for (const o of scene.objects) { if (o.hidden) continue; const t = rayHit(o, ray.from, ray.dir); if (t < best) { best = t; id = o.id; } }
  return id ? { id, t: best, at: [0, 1, 2].map(k => ray.from[k] + ray.dir[k] * best) } : null;
}
function pick(scene, ray) { const h = pickHit(scene, ray); return h ? h.id : null; }
function bounds(objs) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const o of objs) {
    const P = geometry(o).pos, M = modelMatrix(o);
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) {
      const v = M[k] * P[i] + M[4 + k] * P[i + 1] + M[8 + k] * P[i + 2] + M[12 + k];
      if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v;
    }
  }
  return mn[0] <= mx[0] ? [mn, mx] : null;
}
function dimensions(o) {
  const P = geometry(o).pos, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < mn[k]) mn[k] = P[i + k]; if (P[i + k] > mx[k]) mx[k] = P[i + k]; }
  return mn[0] <= mx[0] ? [0, 1, 2].map(k => (mx[k] - mn[k]) * Math.abs(o.scale[k])) : [0, 0, 0];
}

/* ---------------- WebGL2 ---------------- */
const VS = `#version 300 es
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNrm; layout(location = 2) in vec2 aUV;
uniform mat4 uVP, uModel, uView; uniform float uPush; uniform vec2 uPx; uniform vec3 uIS; uniform vec4 uMid;
out vec3 vN; out vec3 vW; out vec2 vUV;
void main() {
  vUV = aUV;
  vec4 wp = uModel * vec4(aPos, 1.0);
  vW = wp.xyz;
  vec3 wn = normalize(mat3(uModel) * (aNrm * uIS));
  vN = normalize(mat3(uView) * wn);
  gl_Position = uVP * wp;
  if (uPush > 0.0) {
    vec4 cn = uVP * vec4(wn, 0.0);
    if (uMid.w > 0.5) { vec4 mid = uVP * uModel * vec4(uMid.xyz, 1.0); cn.xy = gl_Position.xy / gl_Position.w - mid.xy / mid.w; }      // (a flat thing: away from its middle)
    vec2 d = length(cn.xy) > 1e-6 ? normalize(cn.xy) : vec2(0.0);
    gl_Position.xy += d * uPx * uPush * gl_Position.w;
  }
}`;
// the sun's shadow: a depth map seen from the sun, soft edges that widen with the distance to what casts them
// (blocker search, then a rotated Poisson filter); 1 = lit
const SHADOW_GLSL = `
uniform highp sampler2D uSM; uniform mat4 uSVP; uniform float uSOn, uSExt, uSDepth, uSoft;
const vec2 PD[12] = vec2[](vec2(-0.326, -0.406), vec2(-0.840, -0.074), vec2(-0.696, 0.457), vec2(-0.203, 0.621), vec2(0.962, -0.195), vec2(0.473, -0.480),
  vec2(0.519, 0.767), vec2(0.185, -0.893), vec2(0.507, 0.064), vec2(0.896, 0.412), vec2(-0.322, -0.933), vec2(-0.792, -0.598));
float sunShadow(vec3 wp, float bias) {
  if (uSOn < 0.5) return 1.0;
  vec4 c = uSVP * vec4(wp, 1.0); vec3 p = c.xyz * 0.5 + 0.5;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0) return 1.0;
  float z = min(p.z, 1.0) - bias, texel = 1.0 / float(textureSize(uSM, 0).x);
  mat2 R = mat2(1.0);
  float sr = max(0.004 + uSoft * 0.03, 2.0 * texel), bl = 0.0, n = 0.0;
  for (int i = 0; i < 12; i++) { float d = texture(uSM, p.xy + R * PD[i] * sr).r; if (d < z) { bl += d; n += 1.0; } }
  if (n < 0.5) return 1.0;
  bl /= n;
  float r = clamp((z - bl) * uSDepth * (0.004 + uSoft * 0.07) / (2.0 * uSExt), 1.2 * texel, sr * 1.5), lit = 0.0;
  mat2 Q = mat2(0.8776, 0.4794, -0.4794, 0.8776);            // a second ring, turned and drawn in, for a smooth edge without grain
  for (int i = 0; i < 12; i++) { lit += texture(uSM, p.xy + PD[i] * r).r < z ? 0.0 : 1.0; lit += texture(uSM, p.xy + Q * PD[i] * r * 0.55).r < z ? 0.0 : 1.0; }
  return lit / 24.0;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in vec2 vUV; uniform sampler2D uTex; uniform float uTexOn, uShadeless; uniform vec4 uColor; uniform float uFlat; uniform vec2 uMat; uniform mat4 uView;
uniform sampler2D uNrmT, uRghT, uMtlT, uEmiT; uniform vec4 uMapOn, uRghCh, uMtlCh; uniform vec3 uEmi;      // (o.maps: normal, roughness, metal and emissive pictures; uMapOn says which are there, x the normal's strength)
 uniform vec3 uSun, uSunCol, uSky; uniform float uSunOn, uPower;
uniform float uLook, uOrtho;      // (uLook 1: Material Preview; uOrtho: the camera's, for the direction each pixel is seen from)
out vec4 o;
${SHADOW_GLSL}
// Material Preview, as Blender's: the object in a studio, in light worked out as light is (linear, then tone mapped).
// The studio is fixed in the world (Z up), so turning the view moves its reflections over the surfaces: a grey floor,
// a bright horizon, a pale sky and three soft boxes. A metal is only what it mirrors, tinted by its colour; plastic and
// paint take it at their edges (Fresnel); glass is see-through with its reflections on top.
float mpBox(vec3 d, vec3 at, float size, float r) {
  float t = dot(d, normalize(at)), e = cos(size + 0.35 * r);
  return smoothstep(e - 0.015 - 0.3 * r, e + 0.01, t) / (1.0 + 4.0 * r);
}
vec3 mpEnv(vec3 d, float r) {
  float z = d.z, w = 0.02 + 0.45 * r;
  vec3 sky = mix(vec3(0.82, 0.84, 0.88), vec3(0.42, 0.47, 0.55), smoothstep(0.0, 0.85, z));
  vec3 gnd = mix(vec3(0.3, 0.29, 0.28), vec3(0.08), smoothstep(0.0, -0.7, z));
  vec3 c = mix(gnd, sky, smoothstep(-w, w, z)) + vec3(0.35) * exp(-abs(z) / (0.025 + 0.35 * r)) * (1.0 - 0.5 * r);
  c += 3.2 * mpBox(d, vec3(-0.55, -0.6, 0.6), 0.28, r) + 1.6 * mpBox(d, vec3(0.85, -0.25, 0.3), 0.16, r) + 1.4 * mpBox(d, vec3(0.15, 0.75, 0.65), 0.2, r);
  return c * uSky;
}
// light reaching a surface facing n (world): the studio as a whole (sky above, floor below, the boxes' share)
vec3 mpIrr(vec3 n) {
  vec3 c = mix(vec3(0.12), vec3(0.62, 0.64, 0.68), 0.5 + 0.5 * n.z);
  c += 0.9 * max(dot(n, normalize(vec3(-0.55, -0.6, 0.6))), 0.0) + 0.35 * max(dot(n, normalize(vec3(0.85, -0.25, 0.3))), 0.0) + 0.3 * max(dot(n, normalize(vec3(0.15, 0.75, 0.65))), 0.0);
  return c * uSky;
}
vec3 mpTone(vec3 c) { c *= 0.85; c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); return pow(c, vec3(1.0 / 2.2)); }
vec4 matPreview(vec3 n, vec3 baseS, float a, float rough, float metal, vec3 emi) {
  vec3 vp = (uView * vec4(vW, 1.0)).xyz, Vv = uOrtho > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(-vp);
  mat3 toW = transpose(mat3(uView));
  vec3 nw = normalize(toW * n), Rw = normalize(toW * reflect(-Vv, n));
  vec3 base = pow(max(baseS, vec3(0.0)), vec3(2.2));
  float nv = max(dot(n, Vv), 0.0);
  vec3 f0 = mix(vec3(0.04), base, metal), F = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  float occ = smoothstep(-0.6, 0.15, dot(Rw, nw) + 0.2);      // (a reflection pointing into the surface sees less)
  vec3 spec = mpEnv(Rw, rough) * F * occ * uPower;
  vec3 dif = base * (1.0 - metal) * (1.0 - F) * mpIrr(nw) * uPower;
  if (uSunOn > 0.5) {                                         // the scene's sun on top, with its shadows (Photo floor)
    vec3 L = normalize(uSun), h = normalize(L + Vv); float nl = max(dot(n, L), 0.0), sh = sunShadow(vW, 0.002), lin = 2.2 * uPower;
    vec3 sc = pow(uSunCol, vec3(2.2)) * lin * sh * nl;
    float r2 = max(rough * rough, 0.002), dn = max(dot(n, h), 0.0), D = r2 * r2 / (3.14159 * pow(dn * dn * (r2 * r2 - 1.0) + 1.0, 2.0));
    dif += base * (1.0 - metal) * sc * 0.6; spec += sc * F * min(D, 60.0) * 0.25;
  }
  vec3 e = pow(emi, vec3(2.2)) * 2.0;
  return vec4(mpTone(dif * a + spec + e) , a);
}
void main() {
  if (uFlat > 0.5) { o = vec4(uColor.rgb * uColor.a, uColor.a); return; }
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  if (uMapOn.x != 0.0) {                                      // a normal map: its own axes found from the picture's and the surface's slopes
    vec3 p1 = mat3(uView) * dFdx(vW), p2 = mat3(uView) * dFdy(vW); vec2 t1 = dFdx(vUV), t2 = dFdy(vUV);
    vec3 q2 = cross(p2, n), q1 = cross(n, p1), T = q2 * t1.x + q1 * t2.x, B = q2 * t1.y + q1 * t2.y; float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
    vec3 mp = texture(uNrmT, vUV).xyz * 2.0 - 1.0; mp.xy *= uMapOn.x;
    n = normalize(mat3(T * inv, B * inv, n) * mp);
  }
  float rough = uMat.x, metal = uMat.y;
  if (uMapOn.y > 0.5) rough *= dot(texture(uRghT, vUV), uRghCh);
  if (uMapOn.z > 0.5) metal *= dot(texture(uMtlT, vUV), uMtlCh);
  rough = clamp(rough, 0.03, 1.0); metal = clamp(metal, 0.0, 1.0);
  vec4 tx = uTexOn > 0.5 ? texture(uTex, vUV) : vec4(1.0);
  float a = uColor.a * tx.a;
  if (a < 0.004) discard;
  vec3 base = uColor.rgb * tx.rgb;
  if (uShadeless > 0.5) { o = vec4(base * a, a); return; }
  if (uLook > 0.5) { o = matPreview(n, base, a, rough, metal, uEmi * (uMapOn.w > 0.5 ? texture(uEmiT, vUV).rgb : vec3(1.0))); return; }
  vec3 dif = base * (1.0 - metal), f0 = mix(vec3(0.04), base, metal);
  float shin = mix(256.0, 4.0, rough * rough), specK = (shin + 8.0) / 25.0;
  vec3 V = vec3(0.0, 0.0, 1.0), c = vec3(0.0);
  vec3 L[2]; float w[2];
  if (uSunOn > 0.5) { L[0] = normalize(uSun); w[0] = 0.95 * uPower * sunShadow(vW, 0.002); L[1] = normalize(vec3(-uSun.x, -uSun.y, abs(uSun.z) + 0.5)); w[1] = 0.12 * uPower; }
  else { L[0] = normalize(vec3(-0.45, 0.65, 0.6)); w[0] = 0.72 * uPower; L[1] = normalize(vec3(0.6, -0.2, 0.75)); w[1] = 0.28 * uPower; }
  for (int i = 0; i < 2; i++) {
    float nl = max(dot(n, L[i]), 0.0);
    vec3 h = normalize(L[i] + V);
    vec3 fres = f0 + (1.0 - f0) * pow(1.0 - max(dot(h, V), 0.0), 5.0);
    vec3 lc = i == 0 && uSunOn > 0.5 ? uSunCol : vec3(1.0);      // (the sun's colour; the sky's tints the ambient below)
    c += w[i] * lc * (dif * nl + fres * specK * pow(max(dot(n, h), 0.0), shin) * nl * (1.0 - rough * 0.6));
  }
  float sky = 0.5 + 0.5 * n.y;
  c += (dif + f0 * 0.5) * (0.22 + 0.14 * sky) * uPower * uSky;
  if (metal > 0.0) {                                          // a metal has no colour of its own but what it mirrors: a soft studio (floor, horizon, light box above)
    vec3 r = reflect(-V, n); float up = r.y * 0.5 + 0.5, box = smoothstep(0.55 - 0.3 * rough, 0.75 + 0.25 * rough, dot(r, normalize(vec3(-0.35, 0.75, 0.55))));
    c += f0 * metal * (mix(0.12, 0.5, smoothstep(0.15, 0.9, up)) + 0.45 * box * (1.0 - 0.5 * rough)) * uPower * uSky;
  }
  c += uEmi * (uMapOn.w > 0.5 ? texture(uEmiT, vUV).rgb : vec3(1.0));
  o = vec4(c * a, a);
}`;
// shadow passes: depth only
const DVS = `#version 300 es
layout(location = 0) in vec3 aPos; layout(location = 2) in vec2 aUV; uniform mat4 uVP, uModel; out vec2 vUV;
void main() { vUV = aUV; gl_Position = uVP * uModel * vec4(aPos, 1.0); }`;
// a picture's see-through parts cast no shadow (uTexOn: only for objects with UVs and a picture, texture unit 2)
const DFS = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uTex; uniform float uTexOn; out vec4 o;
void main() { if (uTexOn > 0.5 && texture(uTex, vUV).a < 0.5) discard; o = vec4(1.0); }`;
// the ground (z = 0): invisible, it only darkens where the sun is blocked and where things stand close above it
// (the contact map: the lowest surface over each spot, seen from below), and it hides what is under the floor
const GVS = `#version 300 es
layout(location = 0) in vec3 aPos; uniform mat4 uVP;
void main() { gl_Position = uVP * vec4(aPos, 1.0); }`;
const GFS = `#version 300 es
precision highp float;
// (where the floor is under this pixel, worked out from the pixel itself: read off the corners of a floor 4000 across, the
// card's rounding put a shadow's edge elsewhere for a camera a hair away)
uniform mat3 uFloor; uniform vec2 uWH; uniform highp sampler2D uLow; uniform mat4 uLVP; uniform float uLOn, uShadow, uContact, uSunOn2, uLSpan;
out vec4 o;
${SHADOW_GLSL}
void main() {
  vec3 fq = uFloor * vec3(gl_FragCoord.xy / uWH * 2.0 - 1.0, 1.0), vW = vec3(fq.xy / fq.z, 0.0);
  float sun = uSunOn2 > 0.5 ? (1.0 - sunShadow(vW, 0.0008)) * uShadow : 0.0, occ = 0.0;
  if (uLOn > 0.5) {
    vec4 c = uLVP * vec4(vW, 1.0); vec2 p = c.xy * 0.5 + 0.5;
    if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) {
      mat2 R = mat2(0.7071, 0.7071, -0.7071, 0.7071); float t = 0.0;
      float here = texture(uLow, p).r; t += here < 1.0 ? (1.0 - here) * (1.0 - here) * 4.0 : 0.0;
      for (int i = 0; i < 12; i++) { float d = texture(uLow, p + R * PD[i] * uLSpan * 0.45).r; t += d < 1.0 ? (1.0 - d) * (1.0 - d) : 0.0; }
      for (int i = 0; i < 12; i++) { float d = texture(uLow, p + R * PD[i] * uLSpan).r; t += d < 1.0 ? (1.0 - d) * (1.0 - d) * 0.5 : 0.0; }
      occ = clamp(t / 16.0, 0.0, 1.0) * uContact;
    }
  }
  float a = 1.0 - (1.0 - sun) * (1.0 - occ);
  o = vec4(0.0, 0.0, 0.0, a);
}`;
const LVS = `#version 300 es
in vec3 aPos; in vec4 aCol; uniform mat4 uVP; out vec4 vC;
void main() { vC = aCol; gl_Position = uVP * vec4(aPos, 1.0); }`;
const LFS = `#version 300 es
precision highp float; in vec4 vC; out vec4 o; void main() { o = vec4(vC.rgb * vC.a, vC.a); }`;

let G = null, glFailed = false;
function setup() {
  if (G || glFailed) return G;
  if (typeof document === 'undefined') { glFailed = true; return null; }
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true, stencil: true });
  if (!gl) { glFailed = true; return null; }
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  };
  try {
    const main = prog(VS, FS), line = prog(LVS, LFS), depth = prog(DVS, DFS), ground = prog(GVS, GFS);
    const loc = (p, names) => Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)]));
    const SH = ['uSM', 'uSVP', 'uSOn', 'uSExt', 'uSDepth', 'uSoft'];
    G = { cv, gl, main, line, depth, ground, u: loc(main, ['uVP', 'uModel', 'uView', 'uPush', 'uMid', 'uPx', 'uColor', 'uFlat', 'uIS', 'uMat', 'uSun', 'uSunOn', 'uPower', 'uSunCol', 'uSky', 'uTex', 'uTexOn', 'uShadeless', 'uNrmT', 'uRghT', 'uMtlT', 'uEmiT', 'uMapOn', 'uRghCh', 'uMtlCh', 'uEmi', 'uLook', 'uOrtho', ...SH]), lu: loc(line, ['uVP']),
      du: loc(depth, ['uVP', 'uModel', 'uTex', 'uTexOn']), gu: loc(ground, ['uVP', 'uFloor', 'uWH', 'uLow', 'uLVP', 'uLOn', 'uShadow', 'uContact', 'uSunOn2', 'uLSpan', ...SH]), meshes: new Map(), texs: new WeakMap(), lineBuf: gl.createBuffer(), maps: {} };
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); G = null; });
  } catch (err) { glFailed = true; G = null; }
  return G;
}
// a mesh with no thickness (a plane, a picture on one): its middle, else null. All its normals are one, so pushing it along them
// for the outline only slid it aside: a selected plane had no outline at all
function flatMid(P) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { const k = i % 3, v = P[i]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  const d = [0, 1, 2].map(k => mx[k] - mn[k]);
  return Math.min(...d) < 1e-6 * Math.max(...d) ? [0, 1, 2].map(k => (mn[k] + mx[k]) / 2) : null;
}
// the outline of a selected object: its back faces, pushed out by px (a flat one: both sides, away from its middle)
function hullOn(gl, u, g, px) {
  if (g.mid) { gl.disable(gl.CULL_FACE); gl.uniform4f(u.uMid, ...g.mid, 1); } else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.uniform4f(u.uMid, 0, 0, 0, 0); }
  gl.uniform1f(u.uPush, g.mid ? px * 1.5 : px);
}
function gpuMesh(o) {
  const { gl, meshes } = G, key = evalKey(o) + (o.smooth ? ':s' : ':f');
  if (meshes.has(key)) { const m = meshes.get(key); meshes.delete(key); meshes.set(key, m); return m; }
  const src = geometry(o), m = o.smooth ? src : flatten(src), vao = gl.createVertexArray(), bufs = [];
  gl.bindVertexArray(vao);
  const buf = (data, loc) => { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); };
  buf(m.pos, 0); buf(m.nrm, 1);
  if (m.uv) { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, m.uv, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0); }
  const ib = gl.createBuffer(); bufs.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  // the wire drawing is made the first time it is asked for (a big model's edges take a while)
  const wire = () => {
    if (out.wvao) return;
    const wvao = gl.createVertexArray(), we = wireEdges(src);
    gl.bindVertexArray(wvao);
    const wb = gl.createBuffer(); bufs.push(wb); gl.bindBuffer(gl.ARRAY_BUFFER, wb); gl.bufferData(gl.ARRAY_BUFFER, src.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(gl.getAttribLocation(G.main, 'aPos')); gl.vertexAttribPointer(gl.getAttribLocation(G.main, 'aPos'), 3, gl.FLOAT, false, 0, 0);
    const wn = gl.createBuffer(); bufs.push(wn); gl.bindBuffer(gl.ARRAY_BUFFER, wn); gl.bufferData(gl.ARRAY_BUFFER, src.nrm, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(gl.getAttribLocation(G.main, 'aNrm')); gl.vertexAttribPointer(gl.getAttribLocation(G.main, 'aNrm'), 3, gl.FLOAT, false, 0, 0);
    const wib = gl.createBuffer(); bufs.push(wib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, we, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    out.wvao = wvao; out.wn = we.length;
  };
  // a picture that tiles (UVs outside 0..1, as in imported models) repeats; pictures on planes stay clamped
  let rep = false;
  if (m.uv) for (let k = 0; k < m.uv.length; k++) if (m.uv[k] < -0.001 || m.uv[k] > 1.001) { rep = true; break; }
  const out = { vao, mid: flatMid(m.pos), n: m.idx.length, wvao: null, wn: 0, wire, bufs, rep, uv: !!m.uv };
  meshes.set(key, out);
  if (meshes.size > Math.max(128, meshRoom)) { const [k, old] = meshes.entries().next().value; meshes.delete(k); gl.deleteVertexArray(old.vao); if (old.wvao) gl.deleteVertexArray(old.wvao); old.bufs.forEach(b => gl.deleteBuffer(b)); }
  return out;
}
// draw order: solid objects as they are, then see-through ones farthest first (by their place in view space, V)
function drawOrder(objects, V) {
  const solid = [], see = [];
  for (const o of objects) ((o.alpha ?? 1) < 1 ? see : solid).push(o);
  if (!see.length) return objects;
  const z = o => V[2] * o.pos[0] + V[6] * o.pos[1] + V[10] * o.pos[2] + V[14];
  return solid.concat(see.map(o => [z(o), o]).sort((a, b) => a[0] - b[0]).map(p => p[1]));
}
function repeatSampler() {
  const gl = G.gl;
  if (!G.rep) {
    G.rep = gl.createSampler();
    gl.samplerParameteri(G.rep, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.samplerParameteri(G.rep, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.samplerParameteri(G.rep, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.samplerParameteri(G.rep, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  return G.rep;
}
// a picture as a texture, made once per picture (an object kept by the caller: an image, bitmap or canvas)
let texSource = null;
function gpuTex(img) {
  const { gl, texs } = G;
  let t = texs.get(img);
  if (t) return t;
  t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  texs.set(img, t);
  return t;
}
const hex = (s, a = 1) => { const m = /^#?([0-9a-f]{6})$/i.exec(s || ''); const n = m ? parseInt(m[1], 16) : 0xcccccc; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, a]; };
const AXIS_COLOURS = { x: [0.86, 0.25, 0.32, 1], y: [0.48, 0.66, 0.16, 1], z: [0.2, 0.47, 0.88, 1] };
const GRID_PLANES = { front: [0, 2], back: [0, 2], right: [1, 2], left: [1, 2], top: [0, 1], bottom: [0, 1] };
function gridPlane(cam) { return cam.ortho && cam.axis ? GRID_PLANES[cam.axis] : [0, 1]; }
function gridStep(cam) {
  const upp = TGCam3D.pxSize(cam, cam.dist);
  return Math.pow(10, Math.ceil(Math.log10(upp * 14)));
}
function gridLines(cam, add2) {
  const [a, b] = gridPlane(cam), step = gridStep(cam), upp = TGCam3D.pxSize(cam, cam.dist);
  const R = Math.min(Math.max(cam.w, cam.h) * upp * (cam.ortho ? 0.8 : 2.2), step * 220), c = cam.target;
  const minorFade = Math.min(1, Math.max(0, (step / upp - 14) / 40));
  const P = (u, v) => { const p = [0, 0, 0]; p[a] = u; p[b] = v; return p; };
  const fade = (u, v) => { const d = Math.hypot(u - c[a], v - c[b]) / R; return d >= 1 ? 0 : (1 - d) * (1 - d); };
  const line = (u0, v0, u1, v1, rgb, alpha) => {
    const n = 16;
    for (let i = 0; i < n; i++) {
      const s0 = i / n, s1 = (i + 1) / n, ua = u0 + (u1 - u0) * s0, va = v0 + (v1 - v0) * s0, ub = u0 + (u1 - u0) * s1, vb = v0 + (v1 - v0) * s1;
      const fa = fade(ua, va), fb = fade(ub, vb);
      if (fa <= 0 && fb <= 0) continue;
      add2(P(ua, va), P(ub, vb), [...rgb, alpha * fa], [...rgb, alpha * fb]);
    }
  };
  const lo = [c[a] - R, c[b] - R], hi = [c[a] + R, c[b] + R], AX = [[0.86, 0.25, 0.32], [0.48, 0.66, 0.16], [0.2, 0.47, 0.88]];
  for (const [k, from, to] of [[0, lo[0], hi[0]], [1, lo[1], hi[1]]]) {
    for (let g = Math.ceil(from / step) * step; g <= to; g += step) {
      const i = Math.round(g / step);
      if (i === 0) continue;
      const major = i % 10 === 0, alpha = major ? 0.42 : 0.24 * minorFade;
      if (alpha <= 0.002) continue;
      if (k === 0) line(g, lo[1], g, hi[1], [0.55, 0.55, 0.55], alpha); else line(lo[0], g, hi[0], g, [0.55, 0.55, 0.55], alpha);
    }
  }
  line(lo[0], 0, hi[0], 0, AX[a], 0.95);
  line(0, lo[1], 0, hi[1], AX[b], 0.95);
}
function overlayLines(cam, opts) {
  const L = [], add = (a, b, c) => L.push(...a, ...c, ...b, ...c);
  if (opts.editing) gridLines(cam, (p, q, cp, cq) => L.push(...p, ...cp, ...q, ...cq));
  for (const l of opts.lines || []) {
    if (l.a) { add(l.a, l.b, l.color || [0, 0, 0, 1]); continue; }
    const c = AXIS_COLOURS[l.axis] || l.color || [1, 1, 1, 1], f = cam.far / 2;
    add(l.at.map((v, k) => v - l.dir[k] * f), l.at.map((v, k) => v + l.dir[k] * f), c);
  }
  if (opts.cursor) {
    const p = opts.cursor, k = TGCam3D.pxSize(cam, TGCam3D.toScreen(cam, p)?.[2] || cam.dist), r = right(cam), u = up(cam), R = 10 * k;
    for (let i = 0; i < 16; i++) {
      const a0 = i / 16 * Math.PI * 2, a1 = (i + 1) / 16 * Math.PI * 2, col = i % 2 ? [1, 1, 1, 1] : [0.9, 0.15, 0.15, 1];
      const at = a => p.map((v, j) => v + (r[j] * Math.cos(a) + u[j] * Math.sin(a)) * R);
      add(at(a0), at(a1), col);
    }
    for (const [d, s] of [[r, 1], [r, -1], [u, 1], [u, -1]]) add(p.map((v, j) => v + d[j] * s * R * 0.4), p.map((v, j) => v + d[j] * s * R * 1.6), [0.1, 0.1, 0.1, 1]);
  }
  return new Float32Array(L);
}
const right = cam => qApply([-cam.rot[0], -cam.rot[1], -cam.rot[2], cam.rot[3]], [1, 0, 0]);
const up = cam => qApply([-cam.rot[0], -cam.rot[1], -cam.rot[2], cam.rot[3]], [0, 1, 0]);
function drawLines(data, VP, depth) {
  const gl = G.gl;
  if (!data.length) return;
  gl.useProgram(G.line);
  gl.uniformMatrix4fv(G.lu.uVP, false, VP);
  const aP = gl.getAttribLocation(G.line, 'aPos'), aC = gl.getAttribLocation(G.line, 'aCol');
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.lineBuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 4, gl.FLOAT, false, 28, 12);
  if (!depth) gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false); gl.drawArrays(gl.LINES, 0, data.length / 7); gl.depthMask(true);
  gl.enable(gl.DEPTH_TEST);
  gl.disableVertexAttribArray(aP); gl.disableVertexAttribArray(aC);
}
/* ----- shadows ----- */
function depthMap(name, size) {
  const gl = G.gl;
  if (G.maps[name]) return G.maps[name];
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT32F, size, size, 0, gl.DEPTH_COMPONENT, gl.FLOAT, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return (G.maps[name] = { tex, fbo, size });
}
// an orthographic view: looking along -back from eye, half sizes hw x hh, depth 0 .. far (column-major)
function orthoVP(back, upRef, eye, hw, hh, far) {
  const c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], n = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const b = n(back), r = n(c(upRef, b)), u = c(b, r), d = (a, e) => a[0] * e[0] + a[1] * e[1] + a[2] * e[2];
  const V = [r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, -d(r, eye), -d(u, eye), -d(b, eye), 1];
  const P = new Array(16).fill(0);
  P[0] = 1 / hw; P[5] = 1 / hh; P[10] = -2 / far; P[14] = -1; P[15] = 1;
  return new Float32Array(TGCam3D.math.mMul(P, V));
}
function drawDepth(map, VP, objs) {
  const gl = G.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER, map.fbo);
  gl.viewport(0, 0, map.size, map.size);
  gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
  gl.useProgram(G.depth);
  gl.uniformMatrix4fv(G.du.uVP, false, VP); gl.uniform1i(G.du.uTex, 2);
  for (const o of objs) {
    const g = gpuMesh(o), img = o.image ? o.image.canvas || (texSource ? texSource(o) : null) : null;
    gl.uniform1f(G.du.uTexOn, img ? 1 : 0);
    if (img) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, gpuTex(img)); gl.activeTexture(gl.TEXTURE0); }
    gl.uniformMatrix4fv(G.du.uModel, false, modelMatrix(o)); gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
  }
  gl.bindVertexArray(null);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
// the maps for a scene with a ground: { sun: { VP, ext, depth, map } | null, low: { VP, map, span } | null }
function shadowPasses(scene, sunDir, noFloor) {
  const objs = scene.objects.filter(o => !o.hidden && !((o.alpha ?? 1) < 0.5)), b = objs.length ? bounds(objs) : null, out = { sun: null, low: null };   // (mostly see-through parts cast no shadow)
  if (!b) return out;
  const c = [0, 1, 2].map(k => (b[0][k] + b[1][k]) / 2), rad = Math.max(1e-3, Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]) / 2) * 1.05;
  if (sunDir && sunDir[2] > 0.01) {
    const map = depthMap('sun', 2048), up = Math.abs(sunDir[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1];
    const VP = orthoVP(sunDir, up, c.map((v, k) => v + sunDir[k] * rad * 2), rad, rad, rad * 4);
    drawDepth(map, VP, objs);
    out.sun = { VP, ext: rad, depth: rad * 4, map };
  }
  if (noFloor) return out;
  // seen from just under the floor, looking up: depth = height of the lowest surface over each spot, 0 .. reach
  const reach = Math.max(1e-3, Math.min(rad * 0.4, (b[1][2] - Math.max(0, b[0][2])) * 0.6 + rad * 0.1));
  const half = Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1]) / 2 + reach * 1.2;
  const map = depthMap('low', 512);
  const VP = orthoVP([0, 0, -1], [0, 1, 0], [c[0], c[1], 0], half, half, reach);
  drawDepth(map, VP, objs);
  out.low = { VP, map, span: reach * 0.9 / (2 * half) };
  return out;
}
// from a place on the picture (-1..1, 1) to the floor's x, y (times a weight): the camera's matrix on z = 0, turned back
function floorAt(V) {
  const [a, d, g, b, e, h, c, f, i] = [V[0], V[1], V[3], V[4], V[5], V[7], V[12], V[13], V[15]];
  return new Float32Array([e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d].map((v, k, m) => v / (Math.max(...m.map(Math.abs)) || 1)));
}
function groundQuad() {
  const gl = G.gl;
  if (G.groundVao) return G.groundVao;
  const E = 2000, vao = gl.createVertexArray(), b = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-E, -E, 0, E, -E, 0, E, E, 0, -E, -E, 0, E, E, 0, -E, E, 0]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return (G.groundVao = vao);
}
function shadowUniforms(U, S, soft) {
  const gl = G.gl;
  gl.uniform1f(U.uSOn, S.sun ? 1 : 0);
  gl.uniform1i(U.uSM, 0);
  if (!S.sun) return;
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.sun.map.tex);
  gl.uniformMatrix4fv(U.uSVP, false, S.sun.VP); gl.uniform1f(U.uSExt, S.sun.ext); gl.uniform1f(U.uSDepth, S.sun.depth); gl.uniform1f(U.uSoft, soft);
}
// scene: { objects, background, light: { type, strength, azimuth, elevation, soft, color (the sun's), sky (the ambient's) }, ground: { shadow, contact } }; camState: TGCam3D state; look: 'material' (Material Preview) | absent; opts: { selected: Set, active, editing, shading: 'solid' | 'wire', lines: [{ at, dir, axis }], cursor, backdrop, scale }
function render(scene, camState, w, h, opts = {}) {
  if (!setup()) return null;
  const { cv, gl, u } = G;
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  meshRoomFor(scene.objects.length);
  const cam = opts.camObj || TGCam3D.create({ ...camState, w, h, set: {} });      // (camObj: a camera made by the caller, app-volrender.js)
  // look: 'wire' (opts.shading, while working inside), 'material' (scene.look: Material Preview, kept with the scene, so the
  // frame on the design and its exports show it too) or 'solid'
  // 'rendered' (render3d.js, EEVEE's way) where float render targets exist; without them it draws as Material Preview
  let rendered = scene.look === 'rendered' && opts.shading !== 'wire' && typeof TGRender !== 'undefined' && TGRender.available(gl);
  const look = opts.shading === 'wire' ? 'wire' : scene.look === 'material' || scene.look === 'rendered' ? 'material' : 'solid';
  const light = scene.light || {}, sunOn = light.type === 'sun', ground = scene.ground && opts.shading !== 'wire' ? scene.ground : null;
  const sunDir = sunOn ? (() => { const az = (light.azimuth ?? 45) * Math.PI / 180, el = (light.elevation ?? 45) * Math.PI / 180; return [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)]; })() : null;
  // (Rendered: things throw the sun's shadow on each other as well, not only on a Photo Floor; Volumes on the page say no: app-volrender.js)
  const SHD = ground || (rendered && sunDir && light.shadow !== false) ? shadowPasses(scene, sunDir, !ground) : { sun: null, low: null }, soft = Math.max(0, Math.min(1, light.soft ?? 0.3));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, w, h);
  const bg = scene.background ? hex(scene.background) : opts.backdrop ? hex(opts.backdrop) : [0, 0, 0, 0];
  gl.clearColor(bg[0] * bg[3], bg[1] * bg[3], bg[2] * bg[3], bg[3]); gl.clearDepth(1);
  gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const VP = new Float32Array(cam.viewProj), V = new Float32Array(cam.view);
  if (opts.editing) drawLines(overlayLines(cam, { editing: true }), VP, true);
  gl.useProgram(G.main);
  gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uView, false, V);
  gl.uniform2f(u.uPx, 2 / w, 2 / h); gl.uniform1i(u.uTex, 2); gl.uniform1i(u.uNrmT, 3); gl.uniform1i(u.uRghT, 4); gl.uniform1i(u.uMtlT, 5); gl.uniform1i(u.uEmiT, 6);
  shadowUniforms(u, SHD, soft);
  if (ground) {                                               // the floor hides what is under it
    gl.useProgram(G.ground); gl.uniformMatrix4fv(G.gu.uVP, false, VP);
    gl.colorMask(false, false, false, false); gl.bindVertexArray(groundQuad()); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.colorMask(true, true, true, true);
    gl.bindVertexArray(null);
    gl.useProgram(G.main);
  }
  if (sunOn) {
    const d = sunDir;
    gl.uniform3f(u.uSun, V[0] * d[0] + V[4] * d[1] + V[8] * d[2], V[1] * d[0] + V[5] * d[1] + V[9] * d[2], V[2] * d[0] + V[6] * d[1] + V[10] * d[2]);
  }
  gl.uniform1f(u.uSunOn, sunOn ? 1 : 0); gl.uniform1f(u.uPower, light.strength ?? 1);
  gl.uniform1f(u.uLook, look === 'material' ? 1 : 0); gl.uniform1f(u.uOrtho, cam.ortho ? 1 : 0);
  gl.uniform3fv(u.uSunCol, hex(light.color || '#ffffff').slice(0, 3)); gl.uniform3fv(u.uSky, hex(light.sky || '#ffffff').slice(0, 3));
  const sel = opts.selected || new Set(), outline = Math.max(1, Math.round((opts.outlinePx || 1.5) * (opts.scale || 1))), wire = opts.shading === 'wire';
  let mark = 0;
  if (rendered) {
    const kit = { gl, VS, SHADOW_GLSL, gpuMesh, modelMatrix, gpuTex, texSource: () => texSource, repeatSampler, shadowUniforms, hex, SHD, soft, sunDir };
    try { TGRender.frame(kit, scene, cam, w, h, opts); }
    catch (err) {      // (a shader that would not build, a context lost mid-frame: Material Preview from now on, never an error through the paint)
      console.warn('Rendered look off: ' + err.message); TGRender.fail(gl); rendered = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.useProgram(G.main); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    if (opts.exportFull && rendered && !opts.keepExport) TGRender.exportDone(gl);
    gl.useProgram(G.main); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    for (const o of rendered ? scene.objects : []) {
      if (o.hidden || !sel.has(o.id)) continue;
      const g = gpuMesh(o), outCol = o.id === opts.active ? [0.05, 0.6, 1, 1] : [0.05, 0.47, 0.85, 1];
      gl.uniformMatrix4fv(u.uModel, false, modelMatrix(o));
      gl.uniform3f(u.uIS, 1 / Math.max(o.scale[0] ** 2, 1e-12), 1 / Math.max(o.scale[1] ** 2, 1e-12), 1 / Math.max(o.scale[2] ** 2, 1e-12));
      gl.bindVertexArray(g.vao);
      mark = mark % 255 + 1;
      gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, mark, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.colorMask(false, false, false, false); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -1);
      gl.uniform1f(u.uPush, 0); gl.uniform1f(u.uFlat, 1); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);
      gl.stencilFunc(gl.NOTEQUAL, mark, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      hullOn(gl, u, g, outline); gl.uniform4fv(u.uColor, outCol);
      gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
      gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true);
    }
  }
  for (const o of rendered ? [] : drawOrder(scene.objects, V)) {
    if (o.hidden) continue;
    const see = (o.alpha ?? 1) < 1;
    gl.depthMask(!see);
    const g = gpuMesh(o), M = modelMatrix(o), selected = sel.has(o.id), outCol = o.id === opts.active ? [0.05, 0.6, 1, 1] : [0.05, 0.47, 0.85, 1];
    gl.uniformMatrix4fv(u.uModel, false, M);
    gl.uniform3f(u.uIS, 1 / Math.max(o.scale[0] ** 2, 1e-12), 1 / Math.max(o.scale[1] ** 2, 1e-12), 1 / Math.max(o.scale[2] ** 2, 1e-12));
    gl.uniform2f(u.uMat, o.rough ?? 0.5, o.metal ?? 0);
    if (wire) {
      g.wire(); gl.bindVertexArray(g.wvao); gl.uniform1f(u.uPush, 0); gl.uniform1f(u.uFlat, 1);
      gl.uniform4fv(u.uColor, selected ? outCol : bg[3] && bg[0] * 0.3 + bg[1] * 0.59 + bg[2] * 0.11 < 0.25 ? [0.66, 0.66, 0.66, 1] : [0.08, 0.08, 0.08, 1]);      // (light lines on a dark view: black ones could not be seen)
      gl.drawElements(gl.LINES, g.wn, gl.UNSIGNED_INT, 0);
      continue;
    }
    gl.bindVertexArray(g.vao);
    gl.enable(gl.CULL_FACE);
    // a selected one marks where it is drawn (stencil), and its outline after it goes only round that: the silhouette, as
    // Blender's, not every crease of a dense model
    if (selected) { mark = mark % 255 + 1; gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, mark, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); }
    gl.cullFace(gl.BACK); gl.uniform1f(u.uPush, 0); gl.uniform1f(u.uFlat, 0);
    if (o.type === 'plane' || o.type === 'mesh') gl.disable(gl.CULL_FACE);
    const img = o.image ? o.image.canvas || (texSource ? texSource(o) : null) : null;      // (canvas: given outright, app-depthmod.js)
    gl.uniform1f(u.uTexOn, img ? 1 : 0); gl.uniform1f(u.uShadeless, o.shadeless ? 1 : 0);
    if (img) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, gpuTex(img)); gl.bindSampler(2, g.rep ? repeatSampler() : null); gl.activeTexture(gl.TEXTURE0); }
    // its other pictures (o.maps), each on a unit of its own; one still loading counts as not there
    const mp = o.maps && g.uv ? o.maps : null, mapImg = (k, unit) => {
      const m = mp && mp[k], im = m && (m.canvas || (texSource ? texSource({ image: m }) : null));      // (canvas: given outright, app-depthmod.js)
      if (im) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gpuTex(im)); gl.bindSampler(unit, g.rep ? repeatSampler() : null); }
      return !!im;
    }, CH = { r: [1, 0, 0, 0], g: [0, 1, 0, 0], b: [0, 0, 1, 0] };
    const onN = mapImg('normal', 3), onR = mapImg('rough', 4), onM = mapImg('metal', 5), onE = mapImg('emit', 6);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(u.uMapOn, onN ? mp.normal.scale ?? 1 : 0, onR ? 1 : 0, onM ? 1 : 0, onE ? 1 : 0);
    if (onR) gl.uniform4fv(u.uRghCh, CH[mp.rough.ch] || CH.r);
    if (onM) gl.uniform4fv(u.uMtlCh, CH[mp.metal.ch] || CH.r);
    gl.uniform3fv(u.uEmi, o.emissive ? hex(o.emissive).slice(0, 3) : [0, 0, 0]);
    // (metal whose map is still loading: as if half, not black)
    if (mp && mp.metal && !onM) gl.uniform2f(u.uMat, o.rough ?? 0.5, (o.metal ?? 0) * 0.3);
    // a picture replaces the colour (as Blender's FBX import and the picture planes); the object's opacity applies to both
    gl.uniform4fv(u.uColor, img ? [1, 1, 1, o.alpha ?? 1] : hex(o.color, o.alpha ?? 1));
    gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
    if (selected) {
      gl.stencilFunc(gl.NOTEQUAL, mark, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.depthMask(false);
      hullOn(gl, u, g, outline); gl.uniform1f(u.uFlat, 1); gl.uniform4fv(u.uColor, outCol);
      gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
      gl.disable(gl.STENCIL_TEST); gl.depthMask(!see);
    }
  }
  gl.bindVertexArray(null);
  gl.depthMask(true); for (const k of [2, 3, 4, 5, 6]) gl.bindSampler(k, null);
  gl.disable(gl.CULL_FACE);
  if (ground) {                                               // the shadows it catches
    const U = G.gu;
    gl.useProgram(G.ground); gl.uniformMatrix4fv(U.uVP, false, VP);
    gl.uniformMatrix3fv(U.uFloor, false, floorAt(VP)); gl.uniform2f(U.uWH, w, h);
    shadowUniforms(U, SHD, soft);
    gl.uniform1f(U.uSunOn2, SHD.sun ? 1 : 0);
    gl.uniform1f(U.uShadow, Math.max(0, Math.min(1, ground.shadow ?? 0.6)));
    gl.uniform1f(U.uContact, Math.max(0, Math.min(1, ground.contact ?? 0.6)));
    gl.uniform1f(U.uLOn, SHD.low ? 1 : 0); gl.uniform1i(U.uLow, 1);
    if (SHD.low) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, SHD.low.map.tex); gl.uniformMatrix4fv(U.uLVP, false, SHD.low.VP); gl.uniform1f(U.uLSpan, SHD.low.span); gl.activeTexture(gl.TEXTURE0); }
    gl.depthMask(false); gl.bindVertexArray(groundQuad()); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthMask(true);
    gl.bindVertexArray(null);
  }
  if (opts.lines || opts.cursor) drawLines(overlayLines(cam, { lines: opts.lines, cursor: opts.cursor }), VP, false);
  return cv;
}

const TGGL3D = { glContext: () => (setup() ? G.gl : null), meshCount: () => (G ? G.meshes.size : 0),
  // a mesh by its own key let go (its replacement is on the way: app-volrender.js)
  dropMesh: key => { if (!G) return; for (const k of [...G.meshes.keys()]) if (k.startsWith(key + ':') || k === key) { const m = G.meshes.get(k); G.gl.deleteVertexArray(m.vao); if (m.wvao) G.gl.deleteVertexArray(m.wvao); m.bufs.forEach(b => G.gl.deleteBuffer(b)); G.meshes.delete(k); } for (const k of [...objMeshCache.keys()]) if (k === key || k.startsWith(key + '|')) objMeshCache.delete(k); }, drawOrder, gridStep, gridPlane, SHAPES: Object.keys(SHAPES), SHAPE_NAMES, mesh, geometry, modelMatrix, rayHit, pick, pickHit, bounds, dimensions, wireEdges, flatten, render, available: () => !!setup(), qApply, baseGeometry, setTextureSource: fn => { texSource = typeof fn === 'function' ? fn : null; },
  // a picture given outright (o.image.canvas) is done with: its copy on the card goes
  dropTexture: img => { const t = G && G.texs && G.texs.get(img); if (t) { G.gl.deleteTexture(t); G.texs.delete(img); } } };
if (typeof module !== 'undefined') module.exports = TGGL3D; else window.TGGL3D = TGGL3D;
})();
