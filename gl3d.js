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
  const P = o.mesh && o.mesh.pos;
  if (!P || !P.length) return 'mesh:empty';
  let h = 2166136261;
  const step = Math.max(1, Math.floor(P.length / 4096));
  for (let i = 0; i < P.length; i += step) { h ^= Math.round(P[i] * 1e5); h = Math.imul(h, 16777619); }
  return 'mesh:' + P.length + ':' + (o.mesh.idx ? o.mesh.idx.length : 0) + ':' + (h >>> 0).toString(36);
}
const objMeshCache = new Map();
function geometry(o) {
  if (o.type !== 'mesh') return mesh(o.type);
  const key = meshKey(o);
  let m = objMeshCache.get(key);
  if (!m) {
    const src = o.mesh || { pos: [], idx: [] };
    m = { pos: Float32Array.from(src.pos || []), nrm: src.nrm && src.nrm.length === (src.pos || []).length ? Float32Array.from(src.nrm) : null, idx: Uint32Array.from(src.idx || []) };
    if (!m.nrm) m.nrm = smoothNormals(m.pos, m.idx);
    objMeshCache.set(key, m);
    if (objMeshCache.size > 256) objMeshCache.delete(objMeshCache.keys().next().value);
  }
  return m;
}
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
  const P = m.pos, I = m.idx, pos = new Float32Array(I.length * 3), nrm = new Float32Array(I.length * 3), idx = new Uint32Array(I.length);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n = n.map(v => v / l);
    for (let k = 0; k < 3; k++) { const v = I[i + k] * 3; pos.set([P[v], P[v + 1], P[v + 2]], (i + k) * 3); nrm.set(n, (i + k) * 3); idx[i + k] = i + k; }
  }
  return { pos, nrm, idx };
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
in vec3 aPos; in vec3 aNrm;
uniform mat4 uVP, uModel, uView; uniform float uPush; uniform vec2 uPx; uniform vec3 uIS;
out vec3 vN;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vec3 wn = normalize(mat3(uModel) * (aNrm * uIS));
  vN = normalize(mat3(uView) * wn);
  gl_Position = uVP * wp;
  if (uPush > 0.0) {
    vec4 cn = uVP * vec4(wn, 0.0);
    vec2 d = length(cn.xy) > 1e-6 ? normalize(cn.xy) : vec2(0.0);
    gl_Position.xy += d * uPx * uPush * gl_Position.w;
  }
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; uniform vec4 uColor; uniform float uFlat; uniform vec2 uMat; uniform vec3 uSun; uniform float uSunOn, uPower;
out vec4 o;
void main() {
  if (uFlat > 0.5) { o = vec4(uColor.rgb * uColor.a, uColor.a); return; }
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float rough = clamp(uMat.x, 0.03, 1.0), metal = clamp(uMat.y, 0.0, 1.0);
  vec3 base = uColor.rgb, dif = base * (1.0 - metal), f0 = mix(vec3(0.04), base, metal);
  float shin = mix(256.0, 4.0, rough * rough), specK = (shin + 8.0) / 25.0;
  vec3 V = vec3(0.0, 0.0, 1.0), c = vec3(0.0);
  vec3 L[2]; float w[2];
  if (uSunOn > 0.5) { L[0] = normalize(uSun); w[0] = 0.95 * uPower; L[1] = normalize(vec3(-uSun.x, -uSun.y, abs(uSun.z) + 0.5)); w[1] = 0.12 * uPower; }
  else { L[0] = normalize(vec3(-0.45, 0.65, 0.6)); w[0] = 0.72 * uPower; L[1] = normalize(vec3(0.6, -0.2, 0.75)); w[1] = 0.28 * uPower; }
  for (int i = 0; i < 2; i++) {
    float nl = max(dot(n, L[i]), 0.0);
    vec3 h = normalize(L[i] + V);
    vec3 fres = f0 + (1.0 - f0) * pow(1.0 - max(dot(h, V), 0.0), 5.0);
    c += w[i] * (dif * nl + fres * specK * pow(max(dot(n, h), 0.0), shin) * nl * (1.0 - rough * 0.6));
  }
  float sky = 0.5 + 0.5 * n.y;
  c += (dif + f0 * 0.5) * (0.22 + 0.14 * sky) * uPower;
  o = vec4(c * uColor.a, uColor.a);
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
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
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
    const main = prog(VS, FS), line = prog(LVS, LFS);
    const loc = (p, names) => Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)]));
    G = { cv, gl, main, line, u: loc(main, ['uVP', 'uModel', 'uView', 'uPush', 'uPx', 'uColor', 'uFlat', 'uIS', 'uMat', 'uSun', 'uSunOn', 'uPower']), lu: loc(line, ['uVP']), meshes: new Map(), lineBuf: gl.createBuffer() };
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); G = null; });
  } catch (err) { glFailed = true; G = null; }
  return G;
}
function gpuMesh(o) {
  const { gl, meshes } = G, key = meshKey(o) + (o.smooth ? ':s' : ':f');
  if (meshes.has(key)) { const m = meshes.get(key); meshes.delete(key); meshes.set(key, m); return m; }
  const src = geometry(o), m = o.smooth ? src : flatten(src), vao = gl.createVertexArray(), bufs = [];
  gl.bindVertexArray(vao);
  const buf = (data, loc) => { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); };
  buf(m.pos, gl.getAttribLocation(G.main, 'aPos')); buf(m.nrm, gl.getAttribLocation(G.main, 'aNrm'));
  const ib = gl.createBuffer(); bufs.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const wvao = gl.createVertexArray(), we = wireEdges(src);
  gl.bindVertexArray(wvao);
  const wb = gl.createBuffer(); bufs.push(wb); gl.bindBuffer(gl.ARRAY_BUFFER, wb); gl.bufferData(gl.ARRAY_BUFFER, src.pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(G.main, 'aPos')); gl.vertexAttribPointer(gl.getAttribLocation(G.main, 'aPos'), 3, gl.FLOAT, false, 0, 0);
  const wn = gl.createBuffer(); bufs.push(wn); gl.bindBuffer(gl.ARRAY_BUFFER, wn); gl.bufferData(gl.ARRAY_BUFFER, src.nrm, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(G.main, 'aNrm')); gl.vertexAttribPointer(gl.getAttribLocation(G.main, 'aNrm'), 3, gl.FLOAT, false, 0, 0);
  const wib = gl.createBuffer(); bufs.push(wib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, we, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const out = { vao, n: m.idx.length, wvao, wn: we.length, bufs };
  meshes.set(key, out);
  if (meshes.size > 128) { const [k, old] = meshes.entries().next().value; meshes.delete(k); gl.deleteVertexArray(old.vao); gl.deleteVertexArray(old.wvao); old.bufs.forEach(b => gl.deleteBuffer(b)); }
  return out;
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
// scene: { objects, background, light }; camState: TGCam3D state; opts: { selected: Set, active, editing, shading: 'solid' | 'wire', lines: [{ at, dir, axis }], cursor, backdrop, scale }
function render(scene, camState, w, h, opts = {}) {
  if (!setup()) return null;
  const { cv, gl, u } = G;
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const cam = TGCam3D.create({ ...camState, w, h, set: {} });
  gl.viewport(0, 0, w, h);
  const bg = scene.background ? hex(scene.background) : opts.backdrop ? hex(opts.backdrop) : [0, 0, 0, 0];
  gl.clearColor(bg[0] * bg[3], bg[1] * bg[3], bg[2] * bg[3], bg[3]); gl.clearDepth(1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const VP = new Float32Array(cam.viewProj), V = new Float32Array(cam.view);
  if (opts.editing) drawLines(overlayLines(cam, { editing: true }), VP, true);
  gl.useProgram(G.main);
  gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uView, false, V);
  gl.uniform2f(u.uPx, 2 / w, 2 / h);
  const light = scene.light || {}, sunOn = light.type === 'sun';
  if (sunOn) {
    const az = (light.azimuth ?? 45) * Math.PI / 180, el = (light.elevation ?? 45) * Math.PI / 180, d = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
    gl.uniform3f(u.uSun, V[0] * d[0] + V[4] * d[1] + V[8] * d[2], V[1] * d[0] + V[5] * d[1] + V[9] * d[2], V[2] * d[0] + V[6] * d[1] + V[10] * d[2]);
  }
  gl.uniform1f(u.uSunOn, sunOn ? 1 : 0); gl.uniform1f(u.uPower, light.strength ?? 1);
  const sel = opts.selected || new Set(), outline = Math.max(1, Math.round((opts.outlinePx || 1.5) * (opts.scale || 1))), wire = opts.shading === 'wire';
  for (const o of scene.objects) {
    if (o.hidden) continue;
    const g = gpuMesh(o), M = modelMatrix(o), selected = sel.has(o.id), outCol = o.id === opts.active ? [1, 0.63, 0.16, 1] : [0.95, 0.35, 0, 1];
    gl.uniformMatrix4fv(u.uModel, false, M);
    gl.uniform3f(u.uIS, 1 / Math.max(o.scale[0] ** 2, 1e-12), 1 / Math.max(o.scale[1] ** 2, 1e-12), 1 / Math.max(o.scale[2] ** 2, 1e-12));
    gl.uniform2f(u.uMat, o.rough ?? 0.5, o.metal ?? 0);
    if (wire) {
      gl.bindVertexArray(g.wvao); gl.uniform1f(u.uPush, 0); gl.uniform1f(u.uFlat, 1);
      gl.uniform4fv(u.uColor, selected ? outCol : [0.08, 0.08, 0.08, 1]);
      gl.drawElements(gl.LINES, g.wn, gl.UNSIGNED_INT, 0);
      continue;
    }
    gl.bindVertexArray(g.vao);
    gl.enable(gl.CULL_FACE);
    if (selected) {
      gl.cullFace(gl.FRONT); gl.uniform1f(u.uPush, outline); gl.uniform1f(u.uFlat, 1);
      gl.uniform4fv(u.uColor, outCol);
      gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
    }
    gl.cullFace(gl.BACK); gl.uniform1f(u.uPush, 0); gl.uniform1f(u.uFlat, 0);
    if (o.type === 'plane' || o.type === 'mesh') gl.disable(gl.CULL_FACE);
    gl.uniform4fv(u.uColor, hex(o.color, 1));
    gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
  }
  gl.bindVertexArray(null);
  gl.disable(gl.CULL_FACE);
  if (opts.lines || opts.cursor) drawLines(overlayLines(cam, { lines: opts.lines, cursor: opts.cursor }), VP, false);
  return cv;
}

const TGGL3D = { gridStep, gridPlane, SHAPES: Object.keys(SHAPES), SHAPE_NAMES, mesh, geometry, modelMatrix, rayHit, pick, pickHit, bounds, dimensions, wireEdges, flatten, render, available: () => !!setup(), qApply };
if (typeof module !== 'undefined') module.exports = TGGL3D; else window.TGGL3D = TGGL3D;
})();
