/* ============================================================
   Typegen layer style on the graphics card (TGLayerFxGpu)
   The same job as TGLayerFx.render (layerfx.js), worked out by WebGL2 fragment shaders into float textures: the
   content's alpha, the distance fields (jump flooding instead of the CPU's exact transform: a pixel here and there can
   be a fraction of a pixel off), the same three box passes for every blur, the same mask formulas, the same blend
   modes and compositing, stage by stage in the same order. The result is drawn onto a 2D canvas the caller keeps.
   render(job) -> { canvas, ox, oy } or null: null whenever it can't (no WebGL2, no float render targets, a software
   renderer unless asked for, a picture bigger than the card takes, a lost context, any GL error): the caller then runs
   the CPU renderer and nothing is said. Exports never come here (app-fx.js).
   Switches (no UI):
     localStorage['typegen.fx.gpu'] = 'off' | 'on'   (read at load; 'on' also accepts a software renderer)
     ?fxgpu=off | on in the address                  (wins over localStorage)
     a page opened with ?regress is off unless ?fxgpu=on.
   TGLayerFxGpu.info() says what happened: { mode, state, why, renderer, gpu, cpu, last: { ms } }.
   Check: node _test/regress/ui.js fxgpu   (every style both ways, compared pixel by pixel)
   ============================================================ */
(function TGLayerFxGpuMake() {
'use strict';
if (typeof window === 'undefined') return;
const search = String((typeof location !== 'undefined' && location.search) || ''), regress = /[?&]regress/.test(search), qm = search.match(/[?&]fxgpu=(on|off)/);
let stored = null;
try { stored = localStorage.getItem('typegen.fx.gpu'); } catch (e) { /* storage off */ }
const MODE = (qm && qm[1]) || (regress ? 'off' : stored) || 'auto';      // 'on' | 'off' | 'auto'
const info = { mode: MODE === 'off' ? 'off' : 'on', state: MODE === 'off' ? 'none' : 'new', why: MODE === 'off' ? 'switched off' : '', renderer: '', gpu: 0, cpu: 0, last: null };
let gl = null, cv = null, P = null;

/* ----- shaders ----- */
const VS = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform ivec2 S;
out vec4 o;
ivec2 P() { return ivec2(gl_FragCoord.xy); }
// a pattern's colour, d px from the content's corner (texel in layerfx.js)
vec3 texel(sampler2D pt, ivec2 PS, ivec2 d, float sc) {
  int n = clamp(int(ceil(1.0 / sc)), 1, 8); vec3 c = vec3(0.0);
  for (int b = 0; b < n; b++) for (int a = 0; a < n; a++) { ivec2 q = ivec2(floor((vec2(d) + vec2(ivec2(a, b)) / float(n)) / sc)) % PS; if (q.x < 0) q.x += PS.x; if (q.y < 0) q.y += PS.y; c += texelFetch(pt, q, 0).rgb; }
  return c / float(n * n); }
bool inS(ivec2 p) { return p.x >= 0 && p.y >= 0 && p.x < S.x && p.y < S.y; }
vec4 at(sampler2D t, ivec2 p) { return inS(p) ? texelFetch(t, p, 0) : vec4(0.0); }
vec4 atC(sampler2D t, ivec2 p) { return texelFetch(t, clamp(p, ivec2(0), S - 1), 0); }
float sm(float t) { t = clamp(t, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
`;
const FS = {
  // a mask moved by d px, bilinear, zero outside
  shift: `uniform sampler2D t; uniform vec2 d;
void main() { vec2 s = vec2(P()) - d; ivec2 i = ivec2(floor(s)); vec2 f = s - floor(s);
  float v = mix(mix(at(t, i).r, at(t, i + ivec2(1, 0)).r, f.x), mix(at(t, i + ivec2(0, 1)).r, at(t, i + ivec2(1, 1)).r, f.x), f.y); o = vec4(v, 0, 0, 1); }`,
  // one box pass, edges clamped
  box: `uniform sampler2D t; uniform int r; uniform ivec2 dir;
void main() { float a = 0.0; for (int i = -r; i <= r; i++) a += atC(t, P() + dir * i).r; o = vec4(a / float(2 * r + 1), 0, 0, 1); }`,
  // jump flooding: seeds, steps, distance
  seed: `uniform sampler2D a; uniform int inside;
void main() { float v = texelFetch(a, P(), 0).r; bool s = inside == 1 ? v < 0.5 : v >= 0.5; o = s ? vec4(vec2(P()), 0, 1) : vec4(-1, -1, 0, 1); }`,
  jfa: `uniform sampler2D t; uniform int k;
void main() { ivec2 p = P(); vec2 best = texelFetch(t, p, 0).xy; float bd = best.x < 0.0 ? 1e20 : dot(best - vec2(p), best - vec2(p));
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 n = p + ivec2(x, y) * k; if (!inS(n)) continue; vec2 c = texelFetch(t, n, 0).xy; if (c.x < 0.0) continue;
    float d = dot(c - vec2(p), c - vec2(p)); if (d < bd) { bd = d; best = c; } }
  o = vec4(best, 0, 1); }`,
  dist: `uniform sampler2D t;
void main() { vec2 c = texelFetch(t, P(), 0).xy; o = vec4(c.x < 0.0 ? 1e6 : length(c - vec2(P())), 0, 0, 1); }`,
  // per-pixel mask formulas (op), from the content alpha a, distances dI / dO, masks m1 / m2
  map: `uniform sampler2D a, dI, dO, m1, m2; uniform int op, flag; uniform float p1, p2, p3;
void main() { ivec2 p = P(); float A = texelFetch(a, p, 0).r, v = 0.0;
  if (op == 0) v = 1.0 - A;                                                                     // the outside
  else if (op == 1) { v = texelFetch(m1, p, 0).r; if (p1 > 0.0) v = clamp(v / (1.0 - p1), 0.0, 1.0); if (flag == 1) v *= A; else if (flag == 2) v *= 1.0 - A; }      // shadow: spread / choke, kept in / knocked out
  else if (op == 2) { float d = flag == 1 ? texelFetch(dI, p, 0).r : texelFetch(dO, p, 0).r, sz = p1, sp = p2;     // glow
    float t = sz > 0.0 ? (d - sp * sz) / max(1e-6, sz * (1.0 - sp)) : (d > 0.0 ? 1.0 : 0.0); v = 1.0 - sm(t); if (flag == 1 && p3 > 0.5) v = 1.0 - v; v *= flag == 1 ? A : 1.0 - A; }
  else if (op == 3) { float half_ = p1, o_ = 0.0, n_ = 0.0, DO = texelFetch(dO, p, 0).r, DI = texelFetch(dI, p, 0).r;      // stroke: flag 0 outside, 1 inside, 2 centre
    if (flag != 1) o_ = clamp(half_ - DO + 0.5, 0.0, 1.0) * (1.0 - A);
    if (flag != 0) n_ = clamp(half_ - DI + 0.5, 0.0, 1.0) * A;
    v = max(o_, n_); if (flag == 0 && A > 0.0 && DO == 0.0) v = max(v, 1.0 - A); }
  else if (op == 4) { float d = abs(texelFetch(m1, p, 0).r - texelFetch(m2, p, 0).r); v = (flag == 1 ? 1.0 - d : d) * A; }      // satin
  else if (op == 5) { float DI = texelFetch(dI, p, 0).r, DO = texelFetch(dO, p, 0).r, sz = max(1.0, p1), sd = DI > 0.0 ? DI : -DO, t;      // bevel height
    int st = flag & 7; bool lin = (flag & 8) != 0, down = (flag & 16) != 0;
    t = st == 1 || st == 4 ? (sd + sz) / sz : st == 2 ? (sd + sz / 2.0) / sz : st == 3 ? abs(sd) / (sz / 2.0) : sd / sz;
    t = clamp(t, 0.0, 1.0); if (!lin) t = sm(t);
    if (p2 > 0.0) { int cv = int(p2) - 1; float r = p3, x = clamp((t - 0.5) / max(0.05, r) + 0.5, 0.0, 1.0);
      t = cv == 0 ? x : cv == 1 ? 1.0 - abs(2.0 * x - 1.0) : cv == 2 ? x * x : cv == 3 ? sin(x * 6.283185307179586) * 0.5 + 0.5 : cv == 4 ? exp(-((x - 0.5) * (x - 0.5)) / 0.05) : sqrt(max(0.0, 1.0 - (1.0 - x) * (1.0 - x))); }
    v = down ? 1.0 - t : t; }
  o = vec4(v, 0, 0, 1); }`,
  // bevel texture: the pattern's grey added to the height inside the content
  tex: `uniform sampler2D h, a, pat; uniform ivec2 PS, po; uniform float sc, dep;
void main() { ivec2 p = P(); float v = texelFetch(h, p, 0).r; if (texelFetch(a, p, 0).r > 0.0) v += (texel(pat, PS, p - po, sc).r - 0.5) * 0.15 * dep; o = vec4(v, 0, 0, 1); }`,
  // bevel light: highlight (r) and shadow (g) from the height's slope
  light: `uniform sampler2D h, a; uniform vec3 L; uniform float amp; uniform int reg, gloss;
float curve(int c, float x) { return c == 1 ? 1.0 - abs(2.0 * x - 1.0) : c == 2 ? x * x : c == 3 ? sin(x * 6.283185307179586) * 0.5 + 0.5 : c == 4 ? exp(-((x - 0.5) * (x - 0.5)) / 0.05) : c == 5 ? sqrt(max(0.0, 1.0 - (1.0 - x) * (1.0 - x))) : x; }
void main() { ivec2 p = P(); if (p.x < 1 || p.y < 1 || p.x >= S.x - 1 || p.y >= S.y - 1) { o = vec4(0); return; }
  float gx = (texelFetch(h, p + ivec2(1, 0), 0).r - texelFetch(h, p - ivec2(1, 0), 0).r) / 2.0 * amp, gy = (texelFetch(h, p + ivec2(0, 1), 0).r - texelFetch(h, p - ivec2(0, 1), 0).r) / 2.0 * amp;
  float nl = length(vec3(gx, gy, 1.0)), l = (-gx * L.x - gy * L.y + L.z) / nl, A = texelFetch(a, p, 0).r;
  float r = reg == 0 ? A : reg == 1 ? 1.0 - A : 1.0;
  float h1 = l > L.z ? (l - L.z) / max(1e-6, 1.0 - L.z) : 0.0, s1 = l < L.z ? (L.z - l) / max(1e-6, 1.0 + L.z) : 0.0;
  if (gloss > 0) h1 = curve(gloss, h1);
  o = vec4(clamp(h1 * r, 0.0, 1.0), clamp(s1 * 2.0 * r, 0.0, 1.0), 0, 1); }`,
  // one layer laid over the picture so far: colour source (src), alpha mask * opacity, blend mode
  over: `uniform sampler2D acc, m, col, pat, dist; uniform int ch, src, mode; uniform float op;
uniform vec3 flat_; uniform int nst; uniform float st[16]; uniform vec3 sc[16];
uniform int gst; uniform vec2 gc; uniform float gr, gca, gsa; uniform int grev; uniform ivec2 PS, po; uniform float psc, dsz;
vec3 grad(float t) { t = clamp(t, 0.0, 1.0); if (t <= st[0]) return sc[0];
  for (int i = 1; i < 16; i++) { if (i >= nst) break; if (t <= st[i]) { float f = st[i] > st[i - 1] ? (t - st[i - 1]) / (st[i] - st[i - 1]) : 0.0; return mix(sc[i - 1], sc[i], f); } }
  return sc[nst - 1]; }
float lum(vec3 c) { return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; }
vec3 clipC(vec3 c) { float l = lum(c), n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b));
  if (n < 0.0) c = l + (c - l) * l / (l - n); if (x > 1.0) c = l + (c - l) * (1.0 - l) / (x - l); return clamp(c, 0.0, 1.0); }
vec3 setL(vec3 c, float l) { return clipC(c + (l - lum(c))); }
float satOf(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
vec3 setS(vec3 c, float s) { float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); if (mx <= mn) return vec3(0); return (c - mn) * s / (mx - mn); }
float hard(float b, float s) { return s <= 0.5 ? b * 2.0 * s : b + (2.0 * s - 1.0) - b * (2.0 * s - 1.0); }
float sep(int md, float b, float s) {
  if (md == 1) return b * s; if (md == 2) return b + s - b * s; if (md == 3) return hard(s, b); if (md == 4) return min(b, s); if (md == 5) return max(b, s);
  if (md == 6) return b == 0.0 ? 0.0 : s >= 1.0 ? 1.0 : min(1.0, b / (1.0 - s));
  if (md == 7) return b >= 1.0 ? 1.0 : s <= 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - b) / s);
  if (md == 8) return hard(b, s);
  if (md == 9) { if (s <= 0.5) return b - (1.0 - 2.0 * s) * b * (1.0 - b); float d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b); return b + (2.0 * s - 1.0) * (d - b); }
  if (md == 10) return abs(b - s); if (md == 11) return b + s - 2.0 * b * s;
  if (md == 16) return b + s - 1.0; if (md == 17) return b + s; if (md == 19) return b + 2.0 * s - 1.0;
  if (md == 18) { if (s <= 0.5) return b >= 1.0 ? 1.0 : s <= 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - b) / (2.0 * s)); return b <= 0.0 ? 0.0 : s >= 1.0 ? 1.0 : min(1.0, b / (2.0 - 2.0 * s)); }
  if (md == 20) return s <= 0.5 ? min(b, 2.0 * s) : max(b, 2.0 * s - 1.0); if (md == 21) return b + s >= 0.9999 ? 1.0 : 0.0;
  if (md == 22) return b - s; if (md == 23) return s <= 0.0 ? (b > 0.0 ? 1.0 : 0.0) : b / s; return s; }
vec3 blend(int md, vec3 b, vec3 s) {
  if (md == 12) return setL(setS(s, satOf(b)), lum(b)); if (md == 13) return setL(setS(b, satOf(s)), lum(b));
  if (md == 14) return setL(s, lum(b)); if (md == 15) return setL(b, lum(s));
  if (md == 24) return lum(s) < lum(b) ? s : b; if (md == 25) return lum(s) > lum(b) ? s : b;
  return clamp(vec3(sep(md, b.r, s.r), sep(md, b.g, s.g), sep(md, b.b, s.b)), 0.0, 1.0); }
void main() { ivec2 p = P(); vec4 B = texelFetch(acc, p, 0); vec4 mm = texelFetch(m, p, 0); float s = (ch == 1 ? mm.g : mm.r) * op;
  if (s <= 0.0) { o = B; return; }
  vec3 c;
  if (src == 0) c = flat_;
  else if (src == 1) c = grad(ch == 1 ? mm.g : mm.r);
  else if (src == 2) { float x = float(p.x) - gc.x, y = float(p.y) - gc.y, along = (x * gca + y * gsa) / gr, t;
    t = gst == 1 ? length(vec2(x, y)) / gr : gst == 2 ? mod((atan(y, x) - atan(gsa, gca)) / 6.283185307179586 + 1.0, 1.0) : gst == 3 ? abs(along) : gst == 4 ? (abs(x) + abs(y)) / gr : along * 0.5 + 0.5;
    c = grad(grev == 1 ? 1.0 - t : t); }
  else if (src == 3) c = texelFetch(col, p, 0).rgb;
  else if (src == 4) c = texel(pat, PS, p - po, psc);
  else c = grad(texelFetch(dist, p, 0).r / max(1.0, dsz));
  vec3 cs = (mode == 0 || B.a <= 0.0) ? c : (1.0 - B.a) * c + B.a * blend(mode, B.rgb, c);
  float ao = s + B.a * (1.0 - s);
  o = vec4((s * cs + B.a * B.rgb * (1.0 - s)) / ao, ao); }`,
  // the picture onto the canvas: rows flipped, premultiplied, bytes rounded as the CPU's are
  out: `uniform sampler2D acc;
void main() { ivec2 p = P(); vec4 c = texelFetch(acc, ivec2(p.x, S.y - 1 - p.y), 0); vec4 b = floor(c * 255.0 + 0.5) / 255.0; o = vec4(b.rgb * b.a, b.a); }`,
};
const BLEND_ID = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
  'linear-burn', 'linear-dodge', 'vivid-light', 'linear-light', 'pin-light', 'hard-mix', 'subtract', 'divide', 'darker-color', 'lighter-color'];
const CURVE_ID = ['linear', 'cone', 'cove', 'ring', 'gaussian', 'halfround'];

function compile() {
  cv = document.createElement('canvas');
  gl = cv.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, alpha: true });
  if (!gl) throw new Error('no WebGL2');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float render targets');
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  info.renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  if (MODE !== 'on' && /swiftshader|llvmpipe|software|basic render/i.test(info.renderer)) throw new Error('software renderer');
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); info.state = 'lost'; info.why = 'context lost'; });
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const vs = sh(gl.VERTEX_SHADER, VS);
  P = {};
  for (const k in FS) {
    const pr = gl.createProgram();
    gl.attachShader(pr, vs); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, HEAD + FS[k])); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    const u = {}, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(pr, i), name = a.name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(pr, a.name); }
    P[k] = { pr, u };
  }
  gl.bindVertexArray(gl.createVertexArray());
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  info.state = 'ready';
}
function ready() {
  if (info.state === 'ready') return !gl.isContextLost();
  if (info.state !== 'new') return false;
  try { compile(); return true; } catch (e) { info.state = 'none'; info.why = String(e.message || e).slice(0, 200); gl = null; return false; }
}

/* ----- one job ----- */
function render(job) {
  if (MODE === 'off' || !ready()) return null;
  if ((job.styles || []).some(s => s && s.on !== false && Object.keys(s).some(n => /blend$/i.test(n) && s[n] === 'dissolve'))) return null;      // (its grain: the processor)
  const t0 = performance.now(), F = TGLayerFx, k = job.k || 1;      // (a top-level const of layerfx.js: shared by name, not on window)
  const styles = F.ORDER((job.styles || []).filter(s => s && s.on !== false));
  const pad = Math.ceil(F.reach(styles) * k) + 2, W = job.w + 2 * pad, H = job.h + 2 * pad, N = W * H;
  const max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  if (N > (job.maxPx || 16e6) || W > max || H > max) return null;
  const made = [], fbo = gl.createFramebuffer();
  try {
    const tex = (fmt, data, w = W, h = H) => {
      const t = gl.createTexture(); made.push(t);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const f = { r: [gl.R32F, gl.RED], rg: [gl.RG32F, gl.RG], rgba: [gl.RGBA32F, gl.RGBA] }[fmt];
      gl.texImage2D(gl.TEXTURE_2D, 0, f[0], w, h, 0, f[1], gl.FLOAT, data || null);
      return t;
    };
    const run = (name, target, set) => {
      const p = P[name];
      gl.useProgram(p.pr);
      if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0); }
      else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.uniform2i(p.u.S, W, H);
      let unit = 0;
      const U = {
        t: (n, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[n], unit++); },
        i: (n, v) => gl.uniform1i(p.u[n], v), f: (n, v) => gl.uniform1f(p.u[n], v),
        v2: (n, a, b) => gl.uniform2f(p.u[n], a, b), i2: (n, a, b) => gl.uniform2i(p.u[n], a, b), v3: (n, a, b, c) => gl.uniform3f(p.u[n], a, b, c),
        fa: (n, a) => gl.uniform1fv(p.u[n], a), v3a: (n, a) => gl.uniform3fv(p.u[n], a),
      };
      set(U);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    // the content, padded
    const colour = new Float32Array(N * 4), alpha = new Float32Array(N);
    let bx0 = W, by0 = H, bx1 = -1, by1 = -1;
    for (let y = 0; y < job.h; y++) for (let x = 0; x < job.w; x++) {
      const i = (y * job.w + x) * 4, o = (y + pad) * W + x + pad, a = job.data[i + 3] / 255;
      colour[o * 4] = job.data[i] / 255; colour[o * 4 + 1] = job.data[i + 1] / 255; colour[o * 4 + 2] = job.data[i + 2] / 255; colour[o * 4 + 3] = a; alpha[o] = a;
      if (a > 0) { const X = x + pad, Y = y + pad; if (X < bx0) bx0 = X; if (X > bx1) bx1 = X; if (Y < by0) by0 = Y; if (Y > by1) by1 = Y; }
    }
    if (job.box) { bx0 = Math.round(job.box[0] + pad); by0 = Math.round(job.box[1] + pad); bx1 = Math.round(job.box[2] + pad - 1); by1 = Math.round(job.box[3] + pad - 1); }
    else if (bx1 < 0) { bx0 = 0; by0 = 0; bx1 = W - 1; by1 = H - 1; }
    const tCol = tex('rgba', colour), tA = tex('r', alpha);
    let accA = tex('rgba'), accB = tex('rgba');
    const scratch = () => tex('r');
    const blurTo = (src, sigma) => {
      if (!(sigma > 0)) return src;
      const n = 3, wIdeal = Math.sqrt(12 * sigma * sigma / n + 1);
      let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
      const wu = wl + 2, m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
      let cur = src, a = scratch(), b = scratch();
      for (let i = 0; i < 3; i++) {
        const r = ((i < m ? wl : wu) - 1) / 2;
        if (r < 1) continue;
        run('box', a, U => { U.t('t', cur); U.i('r', r); U.i2('dir', 1, 0); });
        run('box', b, U => { U.t('t', a); U.i('r', r); U.i2('dir', 0, 1); });
        cur = b; [a, b] = [scratch(), scratch()];
      }
      return cur;
    };
    const shiftTo = (src, dx, dy) => { const t = scratch(); run('shift', t, U => { U.t('t', src); U.v2('d', dx, dy); }); return t; };
    const edtOf = inside => {
      let a = tex('rg'), b = tex('rg');
      run('seed', a, U => { U.t('a', tA); U.i('inside', inside ? 1 : 0); });
      let kk = 1; while (kk * 2 < Math.max(W, H)) kk *= 2;
      for (; kk >= 1; kk = kk >> 1) { run('jfa', b, U => { U.t('t', a); U.i('k', kk); }); [a, b] = [b, a]; }
      run('jfa', b, U => { U.t('t', a); U.i('k', 1); }); [a, b] = [b, a];      // (one more 1-step pass: fewer misses)
      const d = scratch(); run('dist', d, U => U.t('t', a)); return d;
    };
    let dO = null, dI = null;
    const DO = () => dO || (dO = edtOf(false)), DI = () => dI || (dI = edtOf(true));
    const mapTo = (op, set) => { const t = scratch(); run('map', t, U => { U.t('a', tA); U.t('dI', dI || tA); U.t('dO', dO || tA); U.t('m1', tA); U.t('m2', tA); U.i('op', op); U.i('flag', 0); U.f('p1', 0); U.f('p2', 0); U.f('p3', 0); set(U); }); return t; };
    const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
    const patterns = { ...F.PATTERNS, ...(job.patterns || {}) }, patTex = new Map();
    const patOf = (id, s) => {
      const p = s ? F.inked(patterns[id] || F.PATTERNS.grid, s) : patterns[id] || F.PATTERNS.grid;
      if (!patTex.has(p)) { const f = new Float32Array(p.w * p.h * 4); for (let i = 0; i < f.length; i++) f[i] = p.data[i] / 255; patTex.set(p, { t: tex('rgba', f, p.w, p.h), w: p.w, h: p.h }); }
      return patTex.get(p);
    };
    const gradU = (U, g) => {
      const st = (g && g.stops) || [[0, '#000000'], [1, '#ffffff']], ts = new Float32Array(16), cs = new Float32Array(48);
      st.slice(0, 16).forEach((s, i) => { ts[i] = s[0]; cs.set(hex(s[1]), i * 3); });
      U.i('nst', Math.min(16, st.length)); U.fa('st', ts); U.v3a('sc', cs);
    };
    // lay one mask over the picture: opts { ch, src: 'flat'|'grad'|'overlay'|'content'|'pattern'|'dist', colour, gradient, ... }
    const over = (mask, o) => {
      const pat = o.src === 'pattern' ? patOf(o.pattern, o.inks) : null;
      run('over', accB, U => {
        U.t('acc', accA); U.t('m', mask); U.t('col', tCol); U.t('pat', pat ? pat.t : tCol); U.t('dist', o.dist || tA);
        U.i('ch', o.ch || 0); U.i('src', { flat: 0, grad: 1, overlay: 2, content: 3, pattern: 4, dist: 5 }[o.src]); U.i('mode', Math.max(0, BLEND_ID.indexOf(o.blend))); U.f('op', o.opacity);
        const c = o.colour ? hex(o.colour) : [0, 0, 0]; U.v3('flat_', c[0], c[1], c[2]);
        gradU(U, o.gradient);
        const ov = o.overlay || {};
        U.i('gst', ov.gst || 0); U.v2('gc', ov.cx || 0, ov.cy || 0); U.f('gr', ov.r || 1); U.f('gca', ov.ca || 1); U.f('gsa', ov.sa || 0); U.i('grev', ov.rev ? 1 : 0);
        U.i2('PS', pat ? pat.w : 1, pat ? pat.h : 1); U.i2('po', bx0, by0); U.f('psc', (o.scale || 1) * (job.px || 1)); U.f('dsz', o.dsz || 1);
      });
      [accA, accB] = [accB, accA];
    };
    const light = job.light || { angle: 120, altitude: 30 }, fill = job.fill == null ? 1 : Math.min(1, Math.max(0, job.fill));
    const angleOf = s => (s.global ? light.angle : s.angle), altOf = s => (s.global ? light.altitude : s.altitude);
    const away = (deg, d) => [-Math.cos(deg * Math.PI / 180) * d, Math.sin(deg * Math.PI / 180) * d];
    // start from nothing
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, accA, 0);
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    let contentDone = false;
    const drawContent = () => { contentDone = true; over(tA, { src: 'content', opacity: fill, blend: 'normal' }); };
    for (const s of styles) {
      if (!contentDone && s.type !== 'dropShadow' && s.type !== 'outerGlow') drawContent();
      const size = (s.size || 0) * k;
      if (s.type === 'dropShadow' || s.type === 'innerShadow') {
        const inner = s.type === 'innerShadow', [dx, dy] = away(angleOf(s), (s.distance || 0) * k), sp = inner ? s.choke : s.spread;
        const src = inner ? mapTo(0, () => {}) : tA, b = blurTo(shiftTo(src, dx, dy), size * (1 - sp) / 2);
        const m = mapTo(1, U => { U.t('m1', b); U.f('p1', sp); U.i('flag', inner ? 1 : fill < 1 ? 2 : 0); });
        over(m, { src: 'flat', colour: s.color, opacity: s.opacity, blend: s.blend });
      } else if (s.type === 'outerGlow' || s.type === 'innerGlow') {
        const inner = s.type === 'innerGlow'; if (inner) DI(); else DO();
        const m = mapTo(2, U => { U.i('flag', inner ? 1 : 0); U.f('p1', size); U.f('p2', inner ? s.choke : s.spread); U.f('p3', inner && s.source === 'center' ? 1 : 0); });
        over(m, s.gradient ? { src: 'grad', gradient: s.gradient, opacity: s.opacity, blend: s.blend } : { src: 'flat', colour: s.color, opacity: s.opacity, blend: s.blend });
      } else if (s.type === 'stroke') {
        DO(); DI();
        const pos = { outside: 0, inside: 1, center: 2 }[s.position], half = s.position === 'center' ? size / 2 : size;
        const m = mapTo(3, U => { U.i('flag', pos); U.f('p1', half); });
        over(m, s.fill === 'gradient' && s.gradient ? { src: 'dist', dist: s.position === 'inside' ? dI : dO, dsz: size, gradient: s.gradient, opacity: s.opacity, blend: s.blend } : { src: 'flat', colour: s.color, opacity: s.opacity, blend: s.blend });
      } else if (s.type === 'satin') {
        const [dx, dy] = away(s.angle, (s.distance || 0) * k);
        const m1 = blurTo(shiftTo(tA, dx, dy), size / 2), m2 = blurTo(shiftTo(tA, -dx, -dy), size / 2);
        const m = mapTo(4, U => { U.t('m1', m1); U.t('m2', m2); U.i('flag', s.invert ? 1 : 0); });
        over(m, { src: 'flat', colour: s.color, opacity: s.opacity, blend: s.blend });
      } else if (s.type === 'colorOverlay') {
        over(tA, { src: 'flat', colour: s.color, opacity: s.opacity, blend: s.blend });
      } else if (s.type === 'gradientOverlay') {
        const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, r = Math.max(1, Math.hypot(bx1 - bx0, by1 - by0) / 2) * (s.scale || 1);
        over(tA, { src: 'overlay', gradient: s.gradient, opacity: s.opacity, blend: s.blend,
          overlay: { gst: { linear: 0, radial: 1, angle: 2, reflected: 3, diamond: 4 }[s.style] || 0, cx, cy, r, ca: Math.cos(s.angle * Math.PI / 180), sa: -Math.sin(s.angle * Math.PI / 180), rev: s.reverse } });
      } else if (s.type === 'patternOverlay') {
        over(tA, { src: 'pattern', pattern: s.pattern, inks: s, scale: s.scale || 1, opacity: s.opacity, blend: s.blend });
      } else if (s.type === 'bevel') {
        DI(); DO();
        const sz = Math.max(1, size), st = { inner: 0, outer: 1, emboss: 2, pillow: 3, stroke: 4 }[s.style] || 0;
        let h = mapTo(5, U => { U.i('flag', st | (s.technique !== 'smooth' ? 8 : 0) | (s.dir === 'down' ? 16 : 0)); U.f('p1', size);
          U.f('p2', s.contour ? CURVE_ID.indexOf(s.contour.curve) + 1 || 1 : 0); U.f('p3', s.contour && s.contour.range != null ? s.contour.range : 0.5); });
        if (s.texture) {
          const pt = patOf(s.texture.pattern || 'noise'), t2 = scratch(), dep = (s.texture.depth || 1) * (s.texture.invert ? -1 : 1);
          run('tex', t2, U => { U.t('h', h); U.t('a', tA); U.t('pat', pt.t); U.i2('PS', pt.w, pt.h); U.i2('po', bx0, by0); U.f('sc', (s.texture.scale || 1) * (job.px || 1)); U.f('dep', dep); });
          h = t2;
        }
        const blurBy = s.technique === 'smooth' ? Math.max(s.soften * sz, sz / 4) : s.technique === 'soft' ? sz / 8 + s.soften * sz : s.soften * sz;
        const hh = blurBy > 0 ? blurTo(h, blurBy / 2) : h;
        const an = angleOf(s) * Math.PI / 180, al = altOf(s) * Math.PI / 180, amp = (s.depth || 1) * sz / sz * 4;
        const hl = tex('rg');
        run('light', hl, U => { U.t('h', hh); U.t('a', tA); U.v3('L', Math.cos(al) * Math.cos(an), -Math.cos(al) * Math.sin(an), Math.sin(al)); U.f('amp', amp);
          U.i('reg', s.style === 'inner' ? 0 : s.style === 'outer' || s.style === 'stroke' ? 1 : 2); U.i('gloss', s.gloss && s.gloss !== 'linear' ? Math.max(0, CURVE_ID.indexOf(s.gloss)) : 0); });
        over(hl, { ch: 1, src: 'flat', colour: s.shColor, opacity: s.shOpacity, blend: s.shBlend });
        over(hl, { ch: 0, src: 'flat', colour: s.hiColor, opacity: s.hiOpacity, blend: s.hiBlend });
      }
    }
    if (!contentDone) drawContent();
    cv.width = W; cv.height = H;
    run('out', null, U => U.t('acc', accA));
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw new Error(gl.isContextLost() ? 'context lost' : 'GL error');
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    out.getContext('2d').drawImage(cv, 0, 0);
    info.gpu++; info.last = { ms: +(performance.now() - t0).toFixed(1), w: W, h: H };
    return { canvas: out, ox: pad, oy: pad };
  } catch (e) {
    info.cpu++;
    if (gl && gl.isContextLost()) { info.state = 'lost'; info.why = 'context lost'; }
    else info.why = String(e.message || e).slice(0, 200);
    return null;
  } finally {
    for (const t of made) gl.deleteTexture(t);
    gl.deleteFramebuffer(fbo);
  }
}
const loseForTest = () => { const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); };

window.TGLayerFxGpu = { render, info: () => ({ ...info }), mode: () => info.mode, loseForTest };
})();
