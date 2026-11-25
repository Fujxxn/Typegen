/* TGBlendGpu: TGBlend.top (blend.js) worked out by WebGL2, on the part of two canvases that counts. run(src, back, mode,
   fill, rect, at) -> a canvas as big as rect [x, y, w, h]: src's pixels there with their colours blended with back's, their
   see-through-ness kept; null whenever it can't, and the processor does it. Screen only.
   Off under ?regress (?blendgpu=on turns it on), with ?blendgpu=off, or localStorage['typegen.blend.gpu'] = 'off'. */
(function (root) {
  'use strict';
  let gl = null, cv = null, prog = null, loc = null, tex = null, dead = false;
  const cut = [null, null];
  const MODES = ['dissolve', 'linear-burn', 'darker-color', 'linear-dodge', 'lighter-color', 'vivid-light', 'linear-light', 'pin-light', 'hard-mix', 'subtract', 'divide', 'color-burn', 'color-dodge', 'difference'];
  const VS = '#version 300 es\nconst vec2 P[3]=vec2[3](vec2(-1.,-1.),vec2(3.,-1.),vec2(-1.,3.));void main(){gl_Position=vec4(P[gl_VertexID],0.,1.);}';
  const FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D src, back; uniform int mode; uniform float fill, H; uniform mat3 at;
out vec4 o;
float burn(float b, float s){ return b >= 1. ? 1. : s <= 0. ? 0. : 1. - min(1., (1. - b) / s); }
float dodge(float b, float s){ return b <= 0. ? 0. : s >= 1. ? 1. : min(1., b / (1. - s)); }
float one(float b, float s){
  float f = fill;
  if (mode == 1) return b + (s - 1.) * f;
  if (mode == 3) return b + s * f;
  if (mode == 5) { s = .5 + (s - .5) * f; return s <= .5 ? burn(b, 2. * s) : dodge(b, 2. * s - 1.); }
  if (mode == 6) { s = .5 + (s - .5) * f; return b + 2. * s - 1.; }
  if (mode == 7) return s <= .5 ? min(b, 2. * s) : max(b, 2. * s - 1.);
  if (mode == 8) return f >= 1. ? (b + s >= .9999 ? 1. : 0.) : (b - f * (1. - s)) / (1. - f);
  if (mode == 9) return b - s;
  if (mode == 10) return s <= 0. ? (b > 0. ? 1. : 0.) : b / s;
  if (mode == 11) return burn(b, 1. - (1. - s) * f);
  if (mode == 12) return dodge(b, s * f);
  return abs(b - s * f); }
float lum(vec3 c){ return dot(c, vec3(.3, .59, .11)); }
float grain(ivec2 p){ uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u; h = (h ^ (h >> 13u)) * 1274126177u; h ^= h >> 16u; return float(h & 0xffffu) / 65536.; }
void main(){
  vec2 q = vec2(gl_FragCoord.x, H - gl_FragCoord.y); ivec2 p = ivec2(q);
  vec4 S = texelFetch(src, p, 0);
  if (S.a <= 0.) { o = vec4(0.); return; }
  vec3 s = min(vec3(1.), S.rgb / S.a);
  if (mode == 0) { if (S.a < 1.) { vec2 d = floor((at * vec3(q, 1.)).xy); o = grain(ivec2(d)) < S.a ? vec4(s, 1.) : vec4(0.); } else o = S; return; }
  vec4 B = texelFetch(back, p, 0);
  if (B.a <= 0.) { o = S; return; }
  vec3 b = min(vec3(1.), B.rgb / B.a), r;
  if (mode == 2) r = lum(s) < lum(b) ? s : b;
  else if (mode == 4) r = lum(s) > lum(b) ? s : b;
  else r = clamp(vec3(one(b.r, s.r), one(b.g, s.g), one(b.b, s.b)), 0., 1.);
  o = vec4(mix(s, r, B.a) * S.a, S.a);
}`;
  function off() {
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('blendgpu') === 'on') return false;
      if (q.get('blendgpu') === 'off' || q.has('regress')) return true;
      return localStorage.getItem('typegen.blend.gpu') === 'off';
    } catch (e) { return false; }
  }
  function start() {
    cv = document.createElement('canvas');
    gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: false });
    if (!gl) return false;
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; });
    cv.addEventListener('webglcontextrestored', () => { gl = null; dead = false; });
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    loc = {}; for (const k of ['src', 'back', 'mode', 'fill', 'H', 'at']) loc[k] = gl.getUniformLocation(prog, k);
    tex = [0, 1].map(u => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v); return t; });
    gl.useProgram(prog);
    gl.uniform1i(loc.src, 0); gl.uniform1i(loc.back, 1);
    gl.bindVertexArray(gl.createVertexArray());
    return true;
  }
  // (the part that counts, on a canvas of its own: the rest is never sent)
  function part(i, c, r) {
    if (r[0] === 0 && r[1] === 0 && r[2] === c.width && r[3] === c.height) return c;
    const k = cut[i] || (cut[i] = document.createElement('canvas'));
    if (k.width !== r[2] || k.height !== r[3]) { k.width = r[2]; k.height = r[3]; }
    const g = k.getContext('2d');
    g.globalCompositeOperation = 'copy'; g.drawImage(c, -r[0], -r[1]);
    return k;
  }
  function run(src, back, mode, fill, r, at) {
    const m = MODES.indexOf(mode);
    if (dead || m < 0 || off()) return null;
    try {
      if (!gl && !start()) { dead = true; return null; }
      const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (r[2] > max || r[3] > max) return null;
      if (cv.width !== r[2] || cv.height !== r[3]) { cv.width = r[2]; cv.height = r[3]; }
      gl.viewport(0, 0, r[2], r[3]);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      [src, back].forEach((c, i) => { if (i && !m) return; gl.activeTexture(gl.TEXTURE0 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, part(i, c, r)); });
      gl.uniform1i(loc.mode, m); gl.uniform1f(loc.fill, fill); gl.uniform1f(loc.H, r[3]);
      gl.uniformMatrix3fv(loc.at, false, [at[0], at[1], 0, at[2], at[3], 0, at[4], at[5], 1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return gl.getError() ? null : cv;
    } catch (e) { dead = true; return null; }
  }
  root.TGBlendGpu = { run };
})(window);
