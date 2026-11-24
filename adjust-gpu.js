/* TGAdjustGpu: an adjustment (adjust.js) worked out by WebGL2, on a whole canvas at once. Reads the same tables the
   processor does. run(canvas, adj) -> a canvas the same size, every pixel opaque and adjusted (the caller cuts it to
   what was there); null whenever it can't, and the processor does it. Screen only: exports use TGAdjust.apply.
   Off under ?regress (?adjgpu=on turns it on), with ?adjgpu=off, or localStorage['typegen.adj.gpu'] = 'off'. */
(function (root) {
  'use strict';
  let gl = null, cv = null, prog = null, loc = null, src = null, tab = null, cube = null, tabKey = '', cubeKey = '', dead = false;
  const VS = '#version 300 es\nconst vec2 P[3]=vec2[3](vec2(-1.,-1.),vec2(3.,-1.),vec2(-1.,3.));out vec2 uv;void main(){vec2 p=P[gl_VertexID];uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  const FS = `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler2D src, tab; uniform sampler3D cube; uniform int kind; uniform float n;
in vec2 uv; out vec4 o;
float at(float v){ return (floor(v * 255. + .5) + .5) / 256.; }
void main(){
  vec3 c = texture(src, uv).rgb;
  if (kind == 0) c = vec3(texture(tab, vec2(at(c.r), .5)).r, texture(tab, vec2(at(c.g), .5)).g, texture(tab, vec2(at(c.b), .5)).b);
  else if (kind == 1) c = texture(tab, vec2(at(dot(c, vec3(.3, .59, .11))), .5)).rgb;
  else if (kind == 2) c = texture(cube, c * ((n - 1.) / n) + .5 / n).rgb;
  o = vec4(c, 1.);
}`;
  function off() {
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('adjgpu') === 'on') return false;
      if (q.get('adjgpu') === 'off' || q.has('regress')) return true;
      return localStorage.getItem('typegen.adj.gpu') === 'off';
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
    loc = {}; for (const k of ['src', 'tab', 'cube', 'kind', 'n']) loc[k] = gl.getUniformLocation(prog, k);
    const tex = (unit, target, filter) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(target, p, v); if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE); return t; };
    src = tex(0, gl.TEXTURE_2D, gl.NEAREST); tab = tex(1, gl.TEXTURE_2D, gl.NEAREST); cube = tex(2, gl.TEXTURE_3D, gl.LINEAR);
    tabKey = cubeKey = '';
    gl.useProgram(prog);
    gl.uniform1i(loc.src, 0); gl.uniform1i(loc.tab, 1); gl.uniform1i(loc.cube, 2);
    gl.bindVertexArray(gl.createVertexArray());
    return true;
  }
  // adj null: the pixels as they are, made opaque (for an adjustment blended over what is below it)
  function run(canvas, adj) {
    if (dead || off()) return null;
    try {
      if (!gl && !start()) { dead = true; return null; }
      const w = canvas.width, h = canvas.height;
      if (w > gl.getParameter(gl.MAX_TEXTURE_SIZE) || h > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return null;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      const B = adj && TGAdjust.make(adj);
      if (B && B.table && tabKey !== B.key) { gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, B.table); tabKey = B.key; }
      if (B && B.cube && cubeKey !== B.key) { gl.activeTexture(gl.TEXTURE2); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, B.size, B.size, B.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, B.cube); cubeKey = B.key; }
      gl.uniform1i(loc.kind, !B ? 3 : B.kind === 'curves' ? 0 : B.kind === 'tone' ? 1 : 2);
      gl.uniform1f(loc.n, B && B.size || 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return gl.getError() ? null : cv;
    } catch (e) { dead = true; return null; }
  }
  root.TGAdjustGpu = { run };
})(window);
