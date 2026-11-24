/* Typegen: Volume (TGVolume). A flat shape given real depth the way Blender's text and curve objects get it: its outline
   traced from the pixels, extruded with a round bevel (TGMesh3D.extrude), turned in 3D and drawn in WebGL2 with a soft
   studio light. The front face keeps the original pixels (a brush's grain, a text's colours); the sides and the bevel
   take the side colour, lit. Used by the Volume modifier (app-volume.js) on drawing and text layers, outside 3D frames.
   - mesh(alpha, w, h, opts, most, size): the extruded mesh in the crop's pixels (y up, front face at z = depth / 2).
   - render(mesh, face, w, h, opts, most, size): -> { canvas, ox, oy } (where the crop's corner landed on the canvas), or null.
   No app state; needs TGGrowth (outline) and TGMesh3D. */
(function () {
'use strict';
const DEF = { depth: 20, bevel: 3, round: 3, tilt: 18, turn: -24, spin: 0, persp: 35, light: 135, height: 45, shine: 35, side: '' };
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
// settings: depth and bevel in % of the shape's larger side, angles in degrees, persp / shine in %, side: '' = auto
function clean(v) {
  v = v && typeof v === 'object' ? v : {};
  const hex = s => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
  return { depth: num(v.depth, 0, 200, DEF.depth), bevel: num(v.bevel, 0, 50, DEF.bevel), round: Math.round(num(v.round, 0, 8, DEF.round)),
    tilt: num(v.tilt, -180, 180, DEF.tilt), turn: num(v.turn, -180, 180, DEF.turn), spin: num(v.spin, -180, 180, DEF.spin), persp: num(v.persp, 0, 100, DEF.persp),
    light: num(v.light, -180, 180, DEF.light), height: num(v.height, 0, 90, DEF.height), shine: num(v.shine, 0, 100, DEF.shine), side: hex(v.side) ? v.side.toLowerCase() : '' };
}

/* ---------------- the mesh ---------------- */
// alpha: w x h (0..255); traced on at most about most x most px (a long row keeps its letters' detail). Returns
// { pos, nrm, idx, front } or null.
// size: the px that 100 % depth and bevel mean. Default: the crop's smaller side, at least a twelfth of its larger one, so
// a long row (a word repeated by an Array) is as deep as its letters are tall, not as its length; the typeface passes its
// em, so a glyph alone and a whole word get the same depth.
function mesh(alpha, w, h, opts, most = 640, size = 0) {
  const o = clean(opts), q = Math.min(1, most / Math.sqrt(w * h), 4 * most / Math.max(w, h));
  const S = size > 0 ? size : Math.max(Math.min(w, h), Math.max(w, h) / 12);
  let a = alpha, aw = w, ah = h;
  if (q < 1) {      // (area-averaged down, each pixel shared by the fraction of it each new one covers: the outline is traced
    // on fewer pixels; whole pixels dealt into bins of 2 and 3 made the cover, and so the traced edge, wobble)
    aw = Math.max(1, Math.round(w * q)); ah = Math.max(1, Math.round(h * q));
    const down = (src, n, m, rows, cols, stride, step) => {      // (n source cells shrunk to m, along one axis, for each of rows lines)
      const out = new Float32Array(rows * m * cols), k = n / m;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (let j = 0; j < m; j++) {
        const x0 = j * k, x1 = x0 + k; let s = 0;
        for (let i = Math.floor(x0); i < Math.min(n, Math.ceil(x1)); i++) s += src[r * stride + i * step + c] * (Math.min(x1, i + 1) - Math.max(x0, i));
        out[r * m * cols + j * cols + c] = s / k;
      }
      return out;
    };
    const across = down(alpha, w, aw, h, 1, w, 1), both = down(across, h, ah, 1, aw, 0, aw);
    a = new Uint8ClampedArray(both);
  }
  // (a one-pixel empty border, so a shape touching the crop's edge still closes)
  const bw = aw + 2, bh = ah + 2, b = new Uint8ClampedArray(bw * bh);
  for (let y = 0; y < ah; y++) b.set(a.subarray(y * aw, y * aw + aw), (y + 1) * bw + 1);
  const ppu = q < 1 ? aw / w : 1;
  // (the outline at the half-cover line between pixel centres, so a clean font's soft edge gives its true curve, not the
  // pixel steps; in crop pixels)
  const raw = iso(b, bw, bh).map(r => thin(r.map(([x, y]) => [(x - 1) / ppu, (y - 1) / ppu]), 0.12 / ppu)).filter(r => r.length >= 3);
  if (!raw.length) return null;
  // The bevel is cut into the shape (inset), so it must stay under half the strokes' width or thin parts fold inside out
  // (spikes, a front face bigger than the letters): the shape's mean half width is its area over its outline's length
  let area = 0, len = 0;
  for (let i = 0; i < a.length; i++) if (a[i] > 127) area++;
  area /= ppu * ppu;
  for (const r of raw) for (let i = 0; i < r.length; i++) { const p = r[i], n = r[(i + 1) % r.length]; len += Math.hypot(n[0] - p[0], n[1] - p[1]); }
  const half = len > 0 ? area / len : S;
  const D = o.depth / 100 * S, bev = Math.min(o.bevel / 100 * S, D / 2, S * 0.2, half * 0.6);
  const rings = raw.map(r => thin(unpin(soften(even(r, 1 / ppu), bev, 1.2 / ppu)), 0.1 / ppu).map(([x, y]) => [x, -y])).filter(r => r.length >= 3);      // (y up)
  if (!rings.length) return null;
  // (the bevel grows outward from the outline, as Blender's text bevel does: the front face is the shape itself, never an
  // inset copy, which folds over itself where a stroke tapers thinner than two bevels and filled holes and hollows)
  const m = TGMesh3D.extrude(rings, { extrude: Math.max(0, D / 2 - bev), bevelDepth: bev, bevelResolution: bev > 0 ? o.round : 0, offset: 0 });
  if (!m.idx.length) return null;
  if (m.rings && m.rows) sideNormals(m);
  return { pos: m.pos, nrm: m.nrm, idx: m.idx, front: Math.max(D / 2, 1e-3) };
}

// The traced outline follows the pixels' stair steps: each step tilts the wall's normal, and lit at an angle the sides
// show as stripes. So the outline is evened out first: points every px (trace px), then smoothed along it a few px either
// way (Taubin's shrink-free smoothing), with its real corners (a turn over 60 degrees between runs of 4 px or more) held
// still so letters stay crisp
// The closed outlines where the cover crosses half (marching squares over the pixel centres, each crossing placed by
// linear interpolation along the cell's edge; a saddle cell is settled by its centre's mean). a: w x h cover (0..255) with
// an empty border; points in pixel units (a pixel's centre at +0.5).
function iso(a, w, h, t = 127.5) {
  const v = (x, y) => a[y * w + x], ex = new Map(), loops = [];
  // a crossing on the cell edge from corner p to corner q, both pixel centres; the key names the edge
  const cross = (x0, y0, x1, y1) => { const f0 = v(x0, y0), f1 = v(x1, y1), s = (t - f0) / (f1 - f0); return [x0 + 0.5 + (x1 - x0) * s, y0 + 0.5 + (y1 - y0) * s]; };
  const seg = [];      // [from edge key, to edge key, from point, to point]: the inside on the left
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const tl = v(x, y) > t, tr = v(x + 1, y) > t, br = v(x + 1, y + 1) > t, bl = v(x, y + 1) > t, c = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
    if (c === 0 || c === 15) continue;
    const T = ['h', x, y], R = ['v', x + 1, y], B = ['h', x, y + 1], L = ['v', x, y];
    const pt = e => e[0] === 'h' ? cross(e[1], e[2], e[1] + 1, e[2]) : cross(e[1], e[2], e[1], e[2] + 1), key = e => e.join(',');
    const add = (e0, e1) => seg.push([key(e0), key(e1), pt(e0), pt(e1)]);
    const mid = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4 > t;
    switch (c) {      // (each segment runs with the inside on its left in y-down pixel space)
      case 1: add(L, B); break; case 2: add(B, R); break; case 3: add(L, R); break; case 4: add(R, T); break;
      case 5: if (mid) { add(L, T); add(R, B); } else { add(L, B); add(R, T); } break;
      case 6: add(B, T); break; case 7: add(L, T); break; case 8: add(T, L); break; case 9: add(T, B); break;
      case 10: if (mid) { add(T, R); add(B, L); } else { add(T, L); add(B, R); } break;
      case 11: add(T, R); break; case 12: add(R, L); break; case 13: add(R, B); break; case 14: add(B, L); break;
    }
  }
  for (let i = 0; i < seg.length; i++) ex.set(seg[i][0], i);
  const used = new Uint8Array(seg.length);
  for (let i = 0; i < seg.length; i++) {
    if (used[i]) continue;
    const ring = [];
    let j = i;
    while (j !== undefined && !used[j]) { used[j] = 1; ring.push(seg[j][2]); j = ex.get(seg[j][1]); }
    if (ring.length >= 3) loops.push(ring);
  }
  return loops;
}
function even(r, px) {
  const n0 = r.length;
  if (n0 < 4) return r;
  const turn = i => { const a = r[(i - 1 + n0) % n0], p = r[i], b = r[(i + 1) % n0], ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy); return lu < 4 * px || lv < 4 * px ? 0 : Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)))); };
  let len = 0;
  for (let i = 0; i < n0; i++) { const a = r[i], b = r[(i + 1) % n0]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const step = Math.max(px, len / 20000), pts = [], pin = [];
  for (let i = 0; i < n0; i++) {
    const a = r[i], b = r[(i + 1) % n0], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < n; j++) { pts.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); pin.push(j === 0 && turn(i) > 1.05); }
  }
  const N = pts.length;
  let cur = pts;
  for (let it = 0; it < 12; it++) {
    const f = it % 2 ? -0.53 : 0.5, nx = new Array(N);
    for (let i = 0; i < N; i++) {
      if (pin[i]) { nx[i] = cur[i]; continue; }
      const a = cur[(i - 1 + N) % N], p = cur[i], b = cur[(i + 1) % N];
      nx[i] = [p[0] + f * ((a[0] + b[0]) / 2 - p[0]), p[1] + f * ((a[1] + b[1]) / 2 - p[1])];
    }
    cur = nx;
  }
  return cur;
}
// sharp corners rounded off by about the bevel (Chaikin's corner cutting on points spaced a third of it apart), so the
// bevel's inset never folds over itself at a sharp inner corner (its miters would shoot out as spikes)
function soften(r, bev, gap = 0) {
  if (!(bev > 0)) return r;
  const step = bev / 3, pts = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < n; j++) pts.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  }
  let cur = pts;
  for (let it = 0; it < 3 && cur.length < 40000; it++) {
    const nx = [];
    for (let i = 0; i < cur.length; i++) { const a = cur[i], b = cur[(i + 1) % cur.length]; nx.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    cur = nx;
  }
  const out = [cur[0]];      // (thinned back to about a sixth of the bevel apart, at least gap)
  for (const p of cur) { const q = out[out.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= Math.max(bev / 6, gap)) out.push(p); }
  return out.length >= 3 ? out : r;
}

// points where the outline turns back on itself (a hairpin: more than ~150 degrees) dropped, a few rounds: their miters
// would be very long and the bevel's inset would shoot out from them
function unpin(r) {
  let cur = r;
  for (let it = 0; it < 4 && cur.length > 3; it++) {
    const n = cur.length, keep = [];
    for (let i = 0; i < n; i++) {
      const a = cur[(i - 1 + n) % n], p = cur[i], b = cur[(i + 1) % n];
      const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1], lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      if (lu < 1e-9 || lv < 1e-9 || (ux * vx + uy * vy) / (lu * lv) > -0.866) keep.push(p);
    }
    if (keep.length === n || keep.length < 3) break;
    cur = keep;
  }
  return cur;
}

// points in a straight line taken out (Douglas-Peucker within tol, on a closed ring): the cap's ear clipping goes wrong
// on long runs of points exactly in line (it filled holes and the hollows of an S), and curves keep their points
function thin(r, tol) {
  const n = r.length;
  if (n < 4) return r;
  let far = 0, fd = -1;      // (split at the point farthest from the first, so both halves are open runs)
  for (let i = 1; i < n; i++) { const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n); keep[0] = keep[far] = 1;
  const run = (a, b) => {      // (indices a..b along the ring, b may pass the end)
    const st = [[a, b]];
    while (st.length) {
      const [i, j] = st.pop(), A = r[i % n], B = r[j % n], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-12;
      let best = -1, bd = tol;
      for (let k = i + 1; k < j; k++) { const P = r[k % n], d = Math.abs((P[0] - A[0]) * dy - (P[1] - A[1]) * dx) / L; if (d > bd) { bd = d; best = k; } }
      if (best >= 0) { keep[best % n] = 1; st.push([i, best], [best, j]); }
    }
  };
  run(0, far); run(far, n);
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(r[i]);
  return out.length >= 3 ? out : r;
}

// The sides shaded from the outline itself, not from their quads: where a concave curve is tighter than the bevel the
// bevel folds over itself in a sliver, and its quads' normals flip (dark ticks on the inside of an e or an s). Each side
// vertex's normal is the round bevel's at that row: the outline's outward normal (outer rings run anticlockwise, holes
// clockwise, so (dy, -dx) is outward on both) leaned toward the face by the row's angle.
function sideNormals(m) {
  const R = m.rows.length, nrm = m.nrm;
  if (R < 2) return;
  const lo = m.rows[0], top = m.rows[R - 1], depth = Math.max(...m.rows.map(r => r.r)) - lo.r;
  const lean = m.rows.map(r => {      // [sin, cos] of the row's angle from the face
    if (!(depth > 1e-9)) return [1, 0];
    const s = Math.max(0, Math.min(1, (r.r - lo.r) / depth)), c = Math.sqrt(Math.max(0, 1 - s * s));
    return [s, r.z < (lo.z + top.z) / 2 ? -c : c];
  });
  let base = 0;
  for (const ring of m.rings) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[(i - 1 + n) % n], p = ring[i], b = ring[(i + 1) % n];
      const e1x = p[0] - a[0], e1y = p[1] - a[1], e2x = b[0] - p[0], e2y = b[1] - p[1], l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1;
      let nx = e1y / l1 + e2y / l2, ny = -e1x / l1 - e2x / l2;
      const l = Math.hypot(nx, ny);
      if (l < 1e-9) continue;
      nx /= l; ny /= l;
      for (let k = 0; k < R; k++) { const j = (base + i * R + k) * 3, [s, c] = lean[k]; nrm[j] = nx * s; nrm[j + 1] = ny * s; nrm[j + 2] = c; }
    }
    base += n * R;
  }
}

/* ---------------- WebGL2 ---------------- */
let gl = null, cv = null, prog = null, failed = false;
const VS = `#version 300 es
in vec3 p; in vec3 n; in vec2 uv; in float f;
uniform vec2 sz; out vec3 vn; out vec2 vuv; out float vf;
void main() { vn = n; vuv = uv; vf = f; gl_Position = vec4(p.x / sz.x * 2.0 - 1.0, 1.0 - p.y / sz.y * 2.0, p.z, 1.0); }`;
const FS = `#version 300 es
precision highp float;
in vec3 vn; in vec2 vuv; in float vf; uniform sampler2D tex; uniform vec3 side; uniform vec3 L; uniform float shine; uniform float nm;
out vec4 o;
void main() {
  vec3 N = normalize(gl_FrontFacing ? vn : -vn);
  if (nm > 0.5) { o = vec4(vec3(N.x, -N.y, N.z) * 0.5 + 0.5, 1.0); return; }      // (the surface's normals for a Material after it: x right, y down, z toward the viewer)
  vec4 t = texture(tex, vuv);
  vec3 face = t.a > 0.0 ? t.rgb / t.a : side;
  vec3 base = mix(side, mix(side, face, t.a), vf);
  float d = max(dot(N, L), 0.0), amb = 0.42 + 0.18 * N.y;
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float sp = pow(max(dot(N, H), 0.0), 40.0) * shine * (1.0 - 0.6 * vf);
  float lit = vf > 0.5 ? mix(1.0, amb + 0.62 * d, 0.35) : amb + 0.62 * d;
  o = vec4(base * lit + sp, 1.0);
}`;
function setup() {
  if (gl || failed) return gl;
  try {
    cv = document.createElement('canvas');
    gl = cv.getContext('webgl2', { antialias: true, premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('no webgl2');
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { gl = null; failed = true; }
  return gl;
}
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
// the side colour when none is set: the face's own average colour, so the solid is one colour and only the light shades
// its sides (a near-black face is lifted a touch, or its sides would show no form at all)
function autoSide(face, w, h) {
  let r = 0, g = 0, b = 0, n = 0;
  const step = Math.max(1, ((w * h) / 20000) | 0) * 4;
  for (let i = 0; i < face.length; i += step) { const a = face[i + 3]; if (a > 128) { r += face[i]; g += face[i + 1]; b += face[i + 2]; n++; } }
  if (!n) return [0.3, 0.3, 0.32];
  const c = [r, g, b].map(x => x / n / 255), lum = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  return lum < 0.08 ? c.map(x => x + (0.08 - lum)) : c;
}
// The turn of a Volume as a function on vectors (x right, y up, z toward the viewer): spin about z, then tilt about x,
// then turn about y, each right-handed, as Blender's XYZ Euler with the axes renamed; its gizmo (app-volgizmo.js) draws
// its rings with the same turn
function orient(opts) {
  const o = clean(opts), r = d => d * Math.PI / 180, cs = Math.cos(r(o.spin)), ss = Math.sin(r(o.spin));
  const ct = Math.cos(r(o.tilt)), st = Math.sin(r(o.tilt)), cu = Math.cos(r(o.turn)), su = Math.sin(r(o.turn));
  return (x, y, z) => { const x1 = x * cs - y * ss, y1 = x * ss + y * cs, y2 = y1 * ct - z * st, z2 = y1 * st + z * ct; return [x1 * cu + z2 * su, y2, -x1 * su + z2 * cu]; };
}
// The mesh turned (spin about z, tilt about x, then turn about y, round the middle of its depth) and seen with perspective whose
// strength is persp; the front face at no turn lands exactly on the crop. Returns { canvas, ox, oy } or null (no WebGL2).
// normals: also draw the turned surface's normals (geo: a canvas the size of the picture, rgb = n * 0.5 + 0.5 with y down,
// alpha = cover), for a Material after the Volume to shade the real faces, bevel and sides
function render(m, face, w, h, opts, most = 8192, size = 0, normals = false) {
  if (!m || !setup()) return null;
  const o = clean(opts), S = size > 0 ? Math.max(size, Math.max(w, h) * 0.5) : Math.max(w, h), cx = w / 2, cy = -h / 2;
  const dist = S * (0.6 + 12 * Math.pow(1 - o.persp / 100, 2.2)), N = m.pos.length / 3;
  const P = new Float32Array(N * 3), Nr = new Float32Array(N * 3), UV = new Float32Array(N * 2), F = new Float32Array(N);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const turn = orient(o);
  for (let i = 0; i < N; i++) {
    const x = m.pos[i * 3] - cx, y = m.pos[i * 3 + 1] - cy, z = m.pos[i * 3 + 2];
    const [X, Y, Z] = turn(x, y, z), s = dist / Math.max(dist * 0.2, dist - (Z - m.front));      // (turned right round, the back may come nearer than the camera: held off)
    const sx = cx + X * s, sy = -(cy + Y * s);      // (screen: y down)
    P[i * 3] = sx; P[i * 3 + 1] = sy; P[i * 3 + 2] = Z;
    const nn = turn(m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]);
    Nr[i * 3] = nn[0]; Nr[i * 3 + 1] = nn[1]; Nr[i * 3 + 2] = nn[2];
    UV[i * 2] = m.pos[i * 3] / w; UV[i * 2 + 1] = -m.pos[i * 3 + 1] / h;
    F[i] = m.nrm[i * 3 + 2] > 0.999 && z > -1e-6 ? 1 : 0;      // (the front cap; with no depth the only cap, at z = 0)
    if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z;
  }
  const pad = 2, ox = Math.ceil(pad - x0), oy = Math.ceil(pad - y0);
  let W = Math.ceil(x1 - x0 + 2 * pad), H = Math.ceil(y1 - y0 + 2 * pad);
  const k = Math.min(1, most / Math.max(W, H), (gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096) / Math.max(W, H));
  W = Math.max(1, Math.round(W * k)); H = Math.max(1, Math.round(H * k));
  const zr = Math.max(z1 - z0, 1e-6);
  for (let i = 0; i < N; i++) { P[i * 3] = (P[i * 3] + ox) * k; P[i * 3 + 1] = (P[i * 3 + 1] + oy) * k; P[i * 3 + 2] = 0.98 - 1.96 * (P[i * 3 + 2] - z0) / zr; }
  cv.width = W; cv.height = H;
  gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
  gl.useProgram(prog);
  const bufs = [], attr = (name, data, size) => {
    const loc = gl.getAttribLocation(prog, name); if (loc < 0) return;
    const b = gl.createBuffer(); bufs.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  attr('p', P, 3); attr('n', Nr, 3); attr('uv', UV, 2); attr('f', F, 1);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const maxT = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
  if (w <= maxT && h <= maxT) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, face);
  else {      // (a face bigger than the card takes, a long row at a big export: shrunk to fit, or it would not load and the front would show the side colour)
    const f = Math.min(maxT / w, maxT / h), src = document.createElement('canvas'), dst = document.createElement('canvas');
    src.width = w; src.height = h; src.getContext('2d').putImageData(new ImageData(face, w, h), 0, 0);
    dst.width = Math.max(1, Math.floor(w * f)); dst.height = Math.max(1, Math.floor(h * f));
    const g = dst.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, dst.width, dst.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dst);
  }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
  const la = o.light * Math.PI / 180, le = o.height * Math.PI / 180;
  const L = [Math.cos(le) * Math.cos(la), Math.cos(le) * Math.sin(la), Math.sin(le)];      // (angle as Photoshop's light: 135 = from the top left)
  gl.uniform2f(gl.getUniformLocation(prog, 'sz'), W, H);
  gl.uniform1i(gl.getUniformLocation(prog, 'tex'), 0);
  gl.uniform3fv(gl.getUniformLocation(prog, 'side'), o.side ? hexRGB(o.side) : autoSide(face, w, h));
  gl.uniform3fv(gl.getUniformLocation(prog, 'L'), L);
  gl.uniform1f(gl.getUniformLocation(prog, 'shine'), o.shine / 100);
  gl.uniform1f(gl.getUniformLocation(prog, 'nm'), 0);
  gl.drawElements(gl.TRIANGLES, m.idx.length, gl.UNSIGNED_INT, 0);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  out.getContext('2d').drawImage(cv, 0, 0);
  let geo = null;
  if (normals) {
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(gl.getUniformLocation(prog, 'nm'), 1);
    gl.drawElements(gl.TRIANGLES, m.idx.length, gl.UNSIGNED_INT, 0);
    gl.uniform1f(gl.getUniformLocation(prog, 'nm'), 0);
    geo = document.createElement('canvas'); geo.width = W; geo.height = H;
    geo.getContext('2d').drawImage(cv, 0, 0);
  }
  gl.bindVertexArray(null); gl.deleteVertexArray(vao); bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteBuffer(ib); gl.deleteTexture(tex);
  return { canvas: out, ox: ox * k, oy: oy * k, k, geo };
}

const TGVolume = { DEF, clean, mesh, render, orient, available: () => !!setup() };
if (typeof module !== 'undefined') module.exports = TGVolume; else window.TGVolume = TGVolume;
})();
