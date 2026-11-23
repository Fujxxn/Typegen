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
  const m = mesh(o.type), P = m.pos, I = m.idx, a = toLocal(o, from, false), d = toLocal(o, dir, true);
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
function pick(scene, ray) {
  let id = null, best = Infinity;
  for (const o of scene.objects) { if (o.hidden) continue; const t = rayHit(o, ray.from, ray.dir); if (t < best) { best = t; id = o.id; } }
  return id;
}
function bounds(objs) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const o of objs) {
    const P = mesh(o.type).pos, M = modelMatrix(o);
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) {
      const v = M[k] * P[i] + M[4 + k] * P[i + 1] + M[8 + k] * P[i + 2] + M[12 + k];
      if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v;
    }
  }
  return mn[0] <= mx[0] ? [mn, mx] : null;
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
in vec3 vN; uniform vec4 uColor; uniform float uFlat;
out vec4 o;
void main() {
  if (uFlat > 0.5) { o = vec4(uColor.rgb * uColor.a, uColor.a); return; }
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 key = normalize(vec3(-0.45, 0.65, 0.6)), fill = normalize(vec3(0.6, -0.2, 0.75));
  float d = max(dot(n, key), 0.0) * 0.72 + max(dot(n, fill), 0.0) * 0.28;
  float sky = 0.5 + 0.5 * n.y;
  vec3 c = uColor.rgb * (0.28 + 0.12 * sky + 0.75 * d);
  vec3 h = normalize(key + vec3(0.0, 0.0, 1.0));
  c += vec3(0.18) * pow(max(dot(n, h), 0.0), 40.0);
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
    G = { cv, gl, main, line, u: loc(main, ['uVP', 'uModel', 'uView', 'uPush', 'uPx', 'uColor', 'uFlat', 'uIS']), lu: loc(line, ['uVP']), meshes: new Map(), lineBuf: gl.createBuffer() };
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); G = null; });
  } catch (err) { glFailed = true; G = null; }
  return G;
}
function gpuMesh(type) {
  const { gl, meshes } = G;
  if (meshes.has(type)) return meshes.get(type);
  const m = mesh(type), vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = (data, loc) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); };
  buf(m.pos, gl.getAttribLocation(G.main, 'aPos')); buf(m.nrm, gl.getAttribLocation(G.main, 'aNrm'));
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const out = { vao, n: m.idx.length };
  meshes.set(type, out);
  return out;
}
const hex = (s, a = 1) => { const m = /^#?([0-9a-f]{6})$/i.exec(s || ''); const n = m ? parseInt(m[1], 16) : 0xcccccc; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, a]; };
function gridLines(cam) {
  const L = [], add = (a, b, c) => L.push(...a, ...c, ...b, ...c);
  const n = 20, faint = [0.5, 0.5, 0.5, 0.35];
  for (let i = -n; i <= n; i++) {
    if (i) { add([i, -n, 0], [i, n, 0], faint); add([-n, i, 0], [n, i, 0], faint); }
  }
  add([-n * 50, 0, 0], [n * 50, 0, 0], [0.86, 0.25, 0.32, 0.9]);
  add([0, -n * 50, 0], [0, n * 50, 0], [0.48, 0.66, 0.16, 0.9]);
  return new Float32Array(L);
}
// scene: { objects, background }; camState: TGCam3D state (target, rot, dist, ortho, lens); opts: { selected: Set, active, editing }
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
  if (opts.editing) {
    gl.useProgram(G.line);
    gl.uniformMatrix4fv(G.lu.uVP, false, VP);
    const data = gridLines(cam), aP = gl.getAttribLocation(G.line, 'aPos'), aC = gl.getAttribLocation(G.line, 'aCol');
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, G.lineBuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 4, gl.FLOAT, false, 28, 12);
    gl.depthMask(false); gl.drawArrays(gl.LINES, 0, data.length / 7); gl.depthMask(true);
    gl.disableVertexAttribArray(aP); gl.disableVertexAttribArray(aC);
  }
  gl.useProgram(G.main);
  gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uView, false, V);
  gl.uniform2f(u.uPx, 2 / w, 2 / h);
  gl.enable(gl.CULL_FACE);
  const sel = opts.selected || new Set(), outline = Math.max(1, Math.round((opts.outlinePx || 1.5) * (opts.scale || 1)));
  for (const o of scene.objects) {
    if (o.hidden) continue;
    const g = gpuMesh(o.type), M = modelMatrix(o);
    gl.bindVertexArray(g.vao);
    gl.uniformMatrix4fv(u.uModel, false, M);
    gl.uniform3f(u.uIS, 1 / Math.max(o.scale[0] ** 2, 1e-12), 1 / Math.max(o.scale[1] ** 2, 1e-12), 1 / Math.max(o.scale[2] ** 2, 1e-12));
    if (sel.has(o.id)) {
      gl.cullFace(gl.FRONT); gl.uniform1f(u.uPush, outline); gl.uniform1f(u.uFlat, 1);
      gl.uniform4fv(u.uColor, o.id === opts.active ? [1, 0.63, 0.16, 1] : [0.95, 0.35, 0, 1]);
      gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
    }
    gl.cullFace(gl.BACK); gl.uniform1f(u.uPush, 0); gl.uniform1f(u.uFlat, 0);
    if (o.type === 'plane') gl.disable(gl.CULL_FACE);
    gl.uniform4fv(u.uColor, hex(o.color, 1));
    gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
    gl.enable(gl.CULL_FACE);
  }
  gl.bindVertexArray(null);
  gl.disable(gl.CULL_FACE);
  return cv;
}

const TGGL3D = { SHAPES: Object.keys(SHAPES), SHAPE_NAMES, mesh, modelMatrix, rayHit, pick, bounds, render, available: () => !!setup(), qApply };
if (typeof module !== 'undefined') module.exports = TGGL3D; else window.TGGL3D = TGGL3D;
})();
