/* Typegen Ribcage on the graphics card.

   The Ribcage brush (ribInk in brushes.js) fills a grid with a field - how far each cell is inside the ink: ribs, claws,
   the holed spine, spray, the tail's hooks - and then draws the outlines of that field. Filling the grid is nearly all
   of its time. Here the same field is worked out by a WebGL2 fragment shader, one cell a pixel, into a float texture and
   read back into the engine's own array, so everything after it (the outlines) is the engine's own code, shared.

   The engine asks through one hook: BR.setRibField(TGRibGpu.field) (locks.js hands it to every engine that has the
   setter). field(job) returns true when it has written job.F, anything else and the engine runs its own loop.

   What stays on the CPU, exactly as before, and is handed to the shader as tables:
     - the stations along the stroke (HW, A, PH, TY) and the pieces of the centre line (the nearest point of the centre
       line for every cell is found on the card too, piece by piece as the engine does it, nearest kept by a depth test)
     - every random number: rand01 / rnd are never re-made in the shader. Their values are read from tables made with
       the engine's own functions, per rib (kr) and per spine cell (ix, iy), so the choices are the CPU's own
     - every dealt seed (dealSeed: which claw, which cell outline, which dot), the claws themselves (clawOf), the hooks
     - the noise lattices (read off the engine's own noise functions at the lattice points)
   What differs from the CPU ink: the arithmetic is 32-bit, so a cell that sits on an edge can fall the other way (a
   rib number rounding up instead of down, a comparison with a random number within 1e-7). Seeds counted as dealt
   (BR.seedUse) can be a few more than on the CPU: tables cover every rib and spine cell in reach, used or not.

   Used when WebGL2 can draw to float textures on a real graphics card; else, and on any error or a lost context, the
   stroke is drawn on the CPU and nothing is said. Switches (no UI):
     localStorage['typegen.rib.gpu'] = 'off' | 'on'      (read at load)
     ?ribgpu=off | on in the address                     (wins over localStorage)
     'on' also accepts a software renderer; a page opened with ?regress is off unless ?ribgpu=on.
   TGRibGpu.info() says what happened (mode, state, strokes drawn each way, the last stroke's timings). */
(function TGRibGpuMake() {                                     // (named: the picture worker runs a copy made from this text, see TGRibGpu.make)
  'use strict';
  if (typeof window === 'undefined') return;
  const SW = 2048, KW = 2048, VW = 2048, CW = 1024;          // how wide each table is before it wraps onto a new row
  const SALTS = [1, 2, 3, 8, 9, 10, 11, 13, 14, 15, 16, 17, 31, 32, 33];
  const PARAMS = ['spacing', 'rib', 'slant', 'bow', 'hook', 'drape', 'claws', 'core', 'mesh', 'layer', 'pore', 'wall', 'lumps', 'fringe', 'spray', 'organic', 'tail'];

  let MODE = 'auto';
  try {
    const q = /[?&]ribgpu=(on|off)\b/.exec(location.search || '');
    let ls = null;
    try { ls = localStorage.getItem('typegen.rib.gpu'); } catch (e) { /* no storage */ }
    MODE = q ? q[1] : ls === 'off' || ls === 'on' ? ls : /regress/.test(location.search || '') ? 'off' : 'auto';
  } catch (e) { MODE = 'auto'; }

  const VERT = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }`;

  // The loop of ribInk, a cell a pixel. Names follow brushes.js so the two can be read side by side.
  const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uGrid, uSta, uNzA, uNzB, uNzC, uNzD, uKr, uVor, uClaw, uPoly, uHook;
uniform float uP[17];
uniform float uCs, uX0, uY0, uB, uHw0, uL, uHWa, uHWb;
uniform int uMix, uKnobBase, uKrA, uNKnob;
uniform int uN, uQuick, uSeedClaws, uHasCells, uHasDots, uNCells, uJ, uInv, uSlot0, uNSlots, uClawRows, uKr0, uNKr, uIx0, uIy0, uNIx, uNIy, uNHooks;
uniform ivec4 uBoxA, uBoxB, uBoxC, uBoxD;
out vec4 o;
const float INF = 1e30;
const int SW = ${SW}, KW = ${KW}, VW = ${VW}, CW = ${CW};
#define spacing uP[0]
#define ribP uP[1]
#define slant uP[2]
#define bow uP[3]
#define hookP uP[4]
#define drape uP[5]
#define clawsP uP[6]
#define coreW uP[7]
#define mesh uP[8]
#define layerP uP[9]
#define pore uP[10]
#define wall uP[11]
#define lumps uP[12]
#define fringe uP[13]
#define spray uP[14]
#define organic uP[15]
#define tailP uP[16]

float sm(float x) { return x <= 0.0 ? 0.0 : x >= 1.0 ? 1.0 : x * x * (3.0 - 2.0 * x); }
vec4 staAt(int i) { return texelFetch(uSta, ivec2(i % SW, i / SW), 0); }
// at(V, f) for HW, A, PH, TY at once
vec4 sta(float f) {
  int i = clamp(int(floor(f)), 0, uN - 1), j = min(uN - 1, i + 1);
  float u = clamp(f - float(i), 0.0, 1.0);
  vec4 a = staAt(i), b = staAt(j);
  return a + (b - a) * u;
}
float nz(sampler2D T, ivec4 bx, float x, float y) {
  float fx = floor(x), fy = floor(y), u = x - fx, v = y - fy;
  float su = u * u * (3.0 - 2.0 * u), sv = v * v * (3.0 - 2.0 * v);
  int i = clamp(int(fx) - bx.x, 0, bx.z - 2), j = clamp(int(fy) - bx.y, 0, bx.w - 2);
  float a = texelFetch(T, ivec2(i, j), 0).r, b = texelFetch(T, ivec2(i + 1, j), 0).r;
  float c = texelFetch(T, ivec2(i, j + 1), 0).r, d = texelFetch(T, ivec2(i + 1, j + 1), 0).r;
  return (a * (1.0 - su) + b * su) * (1.0 - sv) + (c * (1.0 - su) + d * su) * sv;
}
// the random numbers of rib kr (rows of four; see SALTS in rib-gpu.js)
vec4 krRow(int kr, int row) { int i = clamp(kr - uKr0, 0, uNKr - 1); return texelFetch(uKr, ivec2(i % KW, (i / KW) * 6 + row), 0); }
vec4 vorRow(int ix, int iy, int row) {
  int i = clamp(iy - uIy0, 0, uNIy - 1) * uNIx + clamp(ix - uIx0, 0, uNIx - 1);
  return texelFetch(uVor, ivec2(i % VW, (i / VW) * 3 + row), 0);
}
float polySd(float x, float y, int row) {
  int n = int(texelFetch(uPoly, ivec2(0, row), 0).z);
  float d = INF;
  bool inside = false;
  vec2 a = texelFetch(uPoly, ivec2(n - 1, row), 0).xy;
  for (int i = 0; i < n; i++) {
    vec2 b = texelFetch(uPoly, ivec2(i, row), 0).xy, dv = b - a;
    float l2 = dot(dv, dv);
    if (l2 == 0.0) l2 = 1e-12;
    float t = clamp(((x - a.x) * dv.x + (y - a.y) * dv.y) / l2, 0.0, 1.0), ex = x - a.x - dv.x * t, ey = y - a.y - dv.y * t;
    d = min(d, ex * ex + ey * ey);
    if ((a.y > y) != (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) inside = !inside;
    a = b;
  }
  return inside ? sqrt(d) : -sqrt(d);
}
float shapeSd(int row, float th, float st, float x, float y, float r) {
  float c = cos(th), sn = sin(th);
  float lx = (x * c + y * sn) / (r * st), ly = (-x * sn + y * c) / (r / st);
  return polySd(lx, ly, row) * r;
}
float clawSd(float x, float y, int ci) {
  int cx = ci % CW, cy = (ci / CW) * uClawRows;
  vec4 bb = texelFetch(uClaw, ivec2(cx, cy), 0);
  if (x < bb.x || x > bb.z || y < bb.y || y > bb.w) return -INF;
  int n = int(texelFetch(uClaw, ivec2(cx, cy + 1), 0).x);
  float best = -INF;
  vec3 a = texelFetch(uClaw, ivec2(cx, cy + 2), 0).xyz;
  for (int m = 1; m < n; m++) {
    vec3 b = texelFetch(uClaw, ivec2(cx, cy + 2 + m), 0).xyz;
    vec2 dv = b.xy - a.xy;
    float l2 = dot(dv, dv);
    if (l2 == 0.0) l2 = 1e-12;
    float t = clamp(((x - a.x) * dv.x + (y - a.y) * dv.y) / l2, 0.0, 1.0);
    float d = length(vec2(x - a.x - dv.x * t, y - a.y - dv.y * t));
    best = max(best, a.z + (b.z - a.z) * t - d);
    a = b;
  }
  return best;
}
// Mixed's rib hoops (job.v 2): is claw slot ci a far rib?
bool clawFar(int ci) { return texelFetch(uClaw, ivec2(ci % CW, (ci / CW) * uClawRows + 1), 0).y > 0.5; }
float hookSd(float x, float y) {
  float best = -INF;
  for (int h = 0; h < uNHooks; h++) {
    vec4 bb = texelFetch(uHook, ivec2(0, h), 0);
    if (x < bb.x || x > bb.z || y < bb.y || y > bb.w) continue;
    int np = int(texelFetch(uHook, ivec2(1, h), 0).x);
    float bd = INF, bt = 0.0;
    vec3 a = texelFetch(uHook, ivec2(2, h), 0).xyz;
    for (int m = 1; m < np; m++) {
      vec3 b = texelFetch(uHook, ivec2(2 + m, h), 0).xyz;
      vec2 dv = b.xy - a.xy;
      float l2 = dot(dv, dv);
      if (l2 == 0.0) l2 = 1e-12;
      float tt = clamp(((x - a.x) * dv.x + (y - a.y) * dv.y) / l2, 0.0, 1.0);
      float dd = length(vec2(x - a.x - dv.x * tt, y - a.y - dv.y * tt));
      if (dd < bd) { bd = dd; bt = (float(m - 1) + tt) / float(np - 1); }
      a = b;
    }
    float fh = bt * float(np - 1);
    int ih = min(np - 2, int(floor(fh)));
    float w0 = texelFetch(uHook, ivec2(2 + ih, h), 0).z, w1 = texelFetch(uHook, ivec2(3 + ih, h), 0).z;
    best = max(best, w0 + (w1 - w0) * (fh - float(ih)) - bd);
  }
  return best;
}
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 g = texelFetch(uGrid, cell, 0);
  float X0 = uX0 + float(cell.x) * uCs, Y0 = uY0 + float(cell.y) * uCs;
  float B = uB, hw0 = uHw0, L = uL;
  if (g.a < 0.5) {                                             // out of the body's reach: only a hook can be here
    float Fh = 0.0;
    if (uNHooks > 0) { float h = hookSd(X0, Y0); if (h > -B) Fh = exp(clamp(h / uCs, -30.0, 30.0)); }
    o = vec4(Fh, 0.0, 0.0, 1.0);
    return;
  }
  float s = g.r, fi = g.b;
  vec4 st = sta(fi);
  float hw = max(st.x, hw0 * 0.05), a = st.y;
  float phi = st.z;
  if (s < 0.0) phi += s / (spacing * 2.0 * uHWa); else if (s > L) phi += (s - L) / (spacing * 2.0 * max(uHWb, hw0 * 0.35));
  float u = g.g / hw, X = s / (B * 0.2), Y = u * 3.0;
  float nA = nz(uNzA, uBoxA, X, Y), nB = nz(uNzB, uBoxB, X * 2.0, Y * 2.0), nC = nz(uNzC, uBoxC, X * 3.0, Y * 3.0), nD = nz(uNzD, uBoxD, X * 7.0, Y * 7.0);
  float uu = u + 0.06 * organic * nA, au = abs(uu), sg = uu >= 0.0 ? 1.0 : -1.0;
  float beyond = max(0.0, au - 1.0);
  float spW = spacing * 2.0 * hw;
  // ---- ribs
  float ue = clamp(uu, -1.0, 1.0), down = uMix == 1 ? 0.0 : clamp(st.w * 3.0, -1.0, 1.0);   // (Mixed: st.w is the roll; nothing there turns toward the page bottom)
  float off = slant * ue + bow * ue * ue;
  float bq = beyond * beyond / (beyond + 0.35);
  if (beyond > 0.0) { float slope = (slant + 2.0 * bow * ue) * sg; off += beyond * slope + drape * (1.4 * down - slope) * bq + hookP * down * beyond * bq; }
  float q = phi - off / (2.0 * spacing) + 0.05 * organic * nB;
  float krf = floor(q + 0.5), e = abs(q - krf), eC = uMix == 1 ? abs(q * 0.8 - floor(q * 0.8 + 0.5)) / 0.8 : e;
  int kr = int(krf);
  bool outer = sg * a > 0.0;
  float oa = outer ? abs(a) : 0.0;
  vec4 k0 = krRow(kr, 0), k1 = krRow(kr, 1), k2r = krRow(kr, 2);
  float r1 = k0.x, r2 = k0.y, r3 = k0.z;
  float thinB = sm(((uMix == 1 ? 0.75 : 0.55) - hw / hw0) / 0.25) * (uMix == 1 ? sm((s - 0.2 * L) / (0.12 * L)) : 1.0);   // (Mixed: the comb takes over sooner)
  float clawL = r1 < 0.2 ? 0.95 + 0.3 * k2r.z : 0.2 + 0.6 * r1;
  float uEnd = outer ? 1.0 + 2.0 * clawsP * (0.15 + 0.85 * oa) * clawL : (r3 < 0.8 ? 0.3 + 0.5 * r2 : 0.85 + fringe * 0.35 * r2);
  if (thinB > 0.0) uEnd = uEnd * (1.0 - thinB) + (uMix == 1 ? (outer ? 1.0 + 0.3 * r2 : 0.2) : 1.3 + 0.25 * r2) * thinB;
  float th0 = ribP / 2.0 * (0.8 + 0.4 * r3) * (1.0 + 0.4 * thinB);
  float f = 1.0;
  float fMin = min(1.0, 0.024 * B / (th0 * spW));
  if (outer || thinB > 0.0) { float taperFrom = 1.0 + (uEnd - 1.0) * 0.2; f = au < taperFrom ? 1.0 : fMin + (1.0 - fMin) * pow(clamp((uEnd - au) / (uEnd - taperFrom), 0.0, 1.0), 0.8); }
  if (uMix == 1 && thinB > 0.0) f += (1.0 - f) * thinB;
  float cmbT = uMix == 1 ? 0.7 + 0.35 * thinB : 1.0;
  float ribSd = max(th0 * cmbT * f * spW, (uMix == 1 ? 0.0155 : 0.018) * B) - eC * spW;
  float layerSd = -INF, moatSd = INF;
  if (layerP > 0.0 && thinB < 0.5 && uMix == 0) {
    float off2 = (slant + 0.55) * ue + bow * 2.4 * ue * ue, q2 = phi + 0.5 - off2 / (2.0 * spacing) + 0.025 * organic * nA;
    float k2f = floor(q2 + 0.5), e2 = abs(q2 - k2f);
    vec4 k3 = krRow(int(k2f), 3);
    if (k3.x < layerP) {
      float v = uu * (a >= 0.0 ? 1.0 : -1.0), lo = -0.95 + 0.3 * k3.y, hi = 0.8 + 0.15 * k3.z;
      layerSd = min(min(max(1.1 * th0 * spW, 0.026 * B) - e2 * spW, (v - lo) * hw), (hi - v) * hw);
      moatSd = abs(-layerSd - 0.007 * B) - 0.007 * B;
    }
  }
  if (k1.w < mesh * 0.3) { float c0 = (k2r.x - 0.5) * coreW, hl = 0.15 + 0.3 * k2r.y; ribSd = min(ribSd, (abs(uu - c0) - hl) * hw); }
  if (outer && r2 > 0.6 && uEnd > 1.3) { float gu = 1.0 + (uEnd - 1.0) * (0.25 + 0.4 * k2r.w); ribSd = min(ribSd, (abs(au - gu) - 0.07) * hw); }
  if (au > uEnd) ribSd = th0 * cmbT * (outer || thinB > 0.0 ? fMin + (uMix == 1 ? (1.0 - fMin) * thinB : 0.0) : 1.0) * spW - length(vec2(eC * spW, (au - uEnd) * hw));
  float clawInk = -INF, farInk = -INF;
  // Mixed (job.v 2; ribInk's MX): the hoops are the ribs - near ribs and rungs into clawInk, far ribs into farInk
  float vS = uu * (a >= 0.0 ? 1.0 : -1.0), rollH = uMix == 1 ? st.w : 0.0;
  int krM = int(floor(phi + 0.5));                             // the rib pair this cell stands beside (hoops are set by station, not along a slanted bar)
  if (uMix == 1) {
    if (thinB < 0.5) {
      ribSd = -INF;
      if (uSeedClaws == 1) {
        int base = (krM - uJ) * uInv - uSlot0, cnt = 2 * uJ * uInv;
        for (int m = 0; m <= cnt; m++) {
          int ci = base + m;
          if (ci < 0 || ci >= uNSlots) continue;
          float d = clawSd(X0, Y0, ci);
          if (d == -INF) continue;
          if (clawFar(ci)) farInk = max(farInk, d); else clawInk = max(clawInk, d);
        }
      }
    }
  } else if (uSeedClaws == 1 && outer && thinB < 0.5) {
    ribSd = min(ribSd, (0.72 - au) * hw);
    if (au > 0.45) {
      int base = (kr - uJ) * uInv - uSlot0, cnt = 2 * uJ * uInv;
      for (int m = 0; m <= cnt; m++) {
        int ci = base + m;
        if (ci < 0 || ci >= uNSlots) continue;
        clawInk = max(clawInk, clawSd(X0, Y0, ci));
      }
    }
  }
  // ---- the spine
  float narrow = sm((hw / hw0 - 0.3) / 0.35);
  if (uMix == 1) narrow = max(narrow, 1.0 - sm(s / (0.25 * L)));   // (Mixed: the body is there right up to the head)
  float ce = (coreW * (1.0 + 0.2 * organic * nA) + (outer ? 0.0 : fringe * (0.18 * (nB + 0.6) + 0.22 * max(0.0, nD)))) * narrow;
  float bodySd = (ce - au) * hw, v0HM = 0.0;
  if (uMix == 1) {
    float cbM = 1.0 - 0.7 * thinB, flatH = 1.0 - sm(rollH / 0.3), zg = 0.035 * flatH * (abs(fract(phi / 2.0) * 2.0 - 1.0) * 2.0 - 1.0), nzS = 1.0 - 0.3 * flatH;   // (a straight run: the spine is a thin cord in a zigzag)
    float v0H = -0.1 * rollH + zg; v0HM = v0H;
    bodySd = min(vS - (v0H - (0.62 - 0.52 * rollH) * cbM - (0.05 * nB + 0.03 * nC) * nzS - 0.02 * ((int(floor(phi * 1.7 + 0.5)) & 1) == 1 ? 1.0 : -1.0) - 0.02 * max(0.0, -nD) * rollH), v0H + (0.45 + 0.17 * flatH + 0.1 * rollH) * cbM + (0.06 * organic * nA + 0.05 * nB) * nzS + 0.02 * ((int(floor(phi * 2.5)) & 1) == 1 ? 1.0 : -1.0) + (0.03 * max(0.0, nD) + 0.02 * nC) * rollH - vS) * hw * (narrow > 0.0 ? 1.0 : -1.0);
  }
  float coreSd = -INF;
  if (narrow > 0.0 && bodySd > -hw * 0.2) {
    float cz = pore * 2.0 * hw, wx = phi * spacing / pore + 0.35 * organic * nA, uw = u + 0.07 * organic * nC, wy = uw * (1.0 + 1.1 * uw * uw) / (2.0 * pore);
    int ix = int(floor(wx)), iy = int(floor(wy));
    float d1 = 9.0, d2 = 9.0, c1x = 0.0, c1y = 0.0;
    int bi = ix, bj = iy;
    for (int a1 = -1; a1 <= 1; a1++) for (int b1 = -1; b1 <= 1; b1++) {
      vec4 v0 = vorRow(ix + a1, iy + b1, 0);
      float px = float(ix + a1) + 0.1 + 0.8 * v0.x, py = float(iy + b1) + 0.1 + 0.8 * v0.y;
      float dd = length(vec2(wx - px, wy - py));
      if (dd < d1) { d2 = d1; d1 = dd; bi = ix + a1; bj = iy + b1; c1x = px; c1y = py; } else if (dd < d2) d2 = dd;
    }
    vec4 v0 = vorRow(bi, bj, 0), v1 = vorRow(bi, bj, 1), v2 = vorRow(bi, bj, 2);
    float net = (wall * B / cz * (0.6 + 0.8 * (nB * 0.5 + 0.5)) - (d2 - d1)) * 0.5 * cz + 0.012 * B * organic * nD;
    if (nD > 0.35 && d2 - d1 < 0.45) net = max(net, (wall * B / cz * 0.5 - (d2 - d1) * 0.35) * cz * 0.5 * (nD - 0.35) / 0.3);
    if (uHasCells == 1 && uQuick == 0) {
      float hr = (uMix == 1 ? 0.4 : 0.6) + 0.25 * v1.x;
      net = max(net, -shapeSd(int(v1.y), v1.z, v1.w, (wx - c1x) * cz, (wy - c1y) * cz, hr * cz));
    }
    float lr = v0.z;
    if (lr < lumps * 0.4) net = max(net, (0.22 + 0.15 * v0.w - d1) * cz);
    else if (lr < lumps * 1.6) net = max(net, uHasDots == 1 ? shapeSd(uNCells + int(v2.x), v2.y, v2.z, (wx - c1x) * cz, (wy - c1y) * cz, (0.07 + 0.08 * v0.w) * cz)
      : (0.05 + 0.08 * v0.w - d1 * (1.0 + 0.6 * nC)) * cz);
    coreSd = min(bodySd, net);
    if (uMix == 1) {                                           // the spinal column: a zigzag seam and vertebra blocks in pairs (see ribInk)
      float flatC = 1.0 - sm(rollH / 0.3);
      bool one = flatC > 0.5;
      int kv = one ? int(floor(phi + 0.5)) : 2 * int(floor(phi / 2.0 + 0.5));
      vec3 V = krRow(kv, 0).xyz;
      float uL = spacing * 2.0 / 1.2, halfL = (one ? 1.0 : 2.0) * uL / 2.0, vv = vS - v0HM, da = (phi - float(kv)) * uL + (vv > 0.0 ? 0.03 : -0.03) * (V.z - 0.5);
      float endSd = halfL - abs(da) - 0.04, seamSd = 9.0, hA, hV, hcA, hcV; bool on;
      if (one) { float s1 = vv >= 0.0 ? 1.0 : -1.0, r = s1 > 0.0 ? V.x : V.y; seamSd = abs(vv) - 0.3; hcV = s1 * (0.27 + 0.05 * r); hcA = (V.z - 0.5) * 0.05; hA = halfL * 0.5; hV = 0.1 + 0.05 * (s1 > 0.0 ? V.y : V.x); on = false; }
      else { float sa = da >= 0.0 ? 1.0 : -1.0, r = sa > 0.0 ? V.x : V.y; float hz2 = 1.0 - 0.55 * sm((rollH - 0.6) / 0.3); hcA = sa * halfL * 0.5; hcV = 0.07 + 0.1 * r; hA = halfL * 0.46 * hz2; hV = (0.24 + 0.08 * (sa > 0.0 ? V.y : V.x)) * hz2; on = r < 0.97; }
      float sh = (V.z - 0.5) * 0.9, ha = abs(da - hcA - sh * (vv - hcV)) / hA, hb = abs(vv - hcV) / hV, holeSd = on ? (max(ha, hb) - 1.0) * min(hA, hV) : 9.0;
      if (on && uHasCells == 1 && uQuick == 0) {                // the hole is one of the reference's own spine cells
        vec4 Hc = krRow(kv, 5); bool hF = one ? vv >= 0.0 : da >= 0.0; float rr = min(hA, hV) * 1.9;
        holeSd = -shapeSd(int(hF ? Hc.x : Hc.z), hF ? Hc.y : Hc.w, 1.0, da - hcA, vv - hcV, rr);
      }
      coreSd = min(bodySd, min(seamSd * hw, holeSd * hw));
      if (one) {                                               // the middle column: one cell to two rib periods, a dealt spine cell
        int kI = 2 * int(floor(phi / 2.0 + 0.5)); float daI = (phi - float(kI)) * uL;
        float iSd = 0.18 - (max(abs(daI), abs(vv)) * 0.65 + (abs(daI) + abs(vv)) * 0.35);
        if (uHasCells == 1 && uQuick == 0) { vec4 Hi = krRow(kI, 5); iSd = shapeSd(int(Hi.x), Hi.y, 1.0, daI, vv, 0.23); }
        coreSd = max(coreSd, min(iSd, 0.31 - abs(vv)) * hw);
      }
    }
  }
  // ---- spray
  float dropSd = -INF;
  if (spray > 0.0 && k0.w < spray) {
    float uc = max(1.0, uEnd) + 0.1 + 0.18 * k1.x, rd = 0.022 * B * (0.6 + k1.y);
    if (sg == (k1.z < 0.5 + 0.4 * a ? 1.0 : -1.0)) {
      vec4 k4 = krRow(kr, 4);
      dropSd = uHasDots == 1 ? shapeSd(uNCells + int(k4.x), k4.y, k4.z, (q - krf) * spW, (au - uc) * hw, rd * 1.3) : rd - length(vec2(e * spW, (au - uc) * hw * 0.55));
    }
  }
  float sd = max(min(max(max(ribSd, coreSd), max(dropSd, clawInk)), moatSd), layerSd);
  if (uMix == 1) {                                             // near ribs (and rungs) over the far ribs, the webbing and the vertebra knobs
    float knobInk = -INF, frontInk = -INF;   // (frontInk: the vertebrae that stand in front of the mass)
    if (thinB < 0.5 && vS < 0.4) for (int j = -3; j <= 3; j++) {
      int ki = krM + j - uKrA;
      if (ki < 0 || ki >= uNKnob) continue;
      float dK = clawSd(X0, Y0, uKnobBase + ki);
      if (dK == -INF) continue;
      if (clawFar(uKnobBase + ki)) frontInk = max(frontInk, dK); else knobInk = max(knobInk, dK);
    }
    if (thinB < 0.5 && vS < 0.4) {                             // angular lines: a faceted wobble on the vertebrae's edges (see ribInk)
      float jag = 0.0 * B * ((abs(fract((X0 + Y0) / (0.062 * B)) - 0.5) + abs(fract((X0 - Y0) / (0.047 * B)) - 0.5)) * 2.0 - 1.0);
      if (knobInk > -INF) knobInk += jag;
      if (frontInk > -INF) frontInk += jag;
    }
    float gM = 0.006 * B * (1.0 - sm(bodySd / (0.1 * hw)) * sm(rollH / 0.3));   // (no gap round a rib inside the webbing: its root runs into the lattice)
    sd = max(max(min(min(max(max(ribSd, coreSd), max(dropSd, max(farInk, knobInk))), moatSd), abs(-clawInk - gM) - gM), layerSd), clawInk);
    if (frontInk > -INF) { float gF = 0.006 * B; sd = max(min(sd, abs(-frontInk - gF) - gF), frontInk); }
  }
  sd = min(sd, min(s + B * 0.08 * (1.0 + nB), L - s + B * 0.1 * (1.0 + nA)));
  if (tailP > 0.0) sd = min(sd, (hw / hw0 - 0.3) * B * 0.6);
  if (uNHooks > 0) sd = max(sd, hookSd(X0, Y0));
  o = vec4(exp(clamp(sd / uCs, -30.0, 30.0)), 0.0, 0.0, 1.0);
}`;

  // The engine's nearest-point pass: one piece of the centre line an instance, drawn over the cells its reach covers.
  const NEAR_VERT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uSeg;
uniform vec2 uSize;
flat out int vI;
void main() {
  vI = gl_InstanceID;
  vec4 bx = texelFetch(uSeg, ivec2(2, gl_InstanceID), 0);
  vec2 c = vec2((gl_VertexID & 1) == 0 ? bx.x : bx.z, (gl_VertexID & 2) == 0 ? bx.y : bx.w);
  gl_Position = vec4(c / uSize * 2.0 - 1.0, 0.0, 1.0);
}`;
  const NEAR_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uSeg;
uniform float uCs, uX0, uY0, uRrMax;
flat in int vI;
out vec4 o;
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 p = texelFetch(uSeg, ivec2(0, vI), 0), q = texelFetch(uSeg, ivec2(1, vI), 0), r = texelFetch(uSeg, ivec2(3, vI), 0);
  float X = uX0 + float(cell.x) * uCs, Y = uY0 + float(cell.y) * uCs;
  vec2 d = p.zw - p.xy;
  float l2 = dot(d, d), l = sqrt(l2);
  if (l == 0.0) l = 1e-9;
  float t = l2 != 0.0 ? ((X - p.x) * d.x + (Y - p.y) * d.y) / l2 : 0.0;
  t = clamp(t, r.y > 0.5 ? -r.x / l : 0.0, r.z > 0.5 ? 1.0 + r.x / l : 1.0);
  float dd = length(vec2(X, Y) - (p.xy + d * t));
  if (dd > r.x) discard;
  gl_FragDepth = dd / uRrMax;
  o = vec4(q.x + (q.y - q.x) * t, (X - p.x) * -d.y + (Y - p.y) * d.x >= 0.0 ? dd : -dd, q.z + (q.w - q.z) * t, 1.0);
}`;

  /* ---------------- the context ---------------- */
  // state: 'new' (nothing made yet), 'compiling', 'ready', 'lost' (the context is gone; it may come back), 'dead' (given up)
  let state = 'new', why = '', cv = null, gl = null, prog = null, progN = null, par = null, U = null, UN = null, fbo = null, target = null, tw = 0, th = 0, maxTex = 0;
  let fboN = null, nearTex = null, nearDepth = null, nw = 0, nh = 0;
  let fails = 0, readDirect = null;
  const tex = {};                                             // name -> WebGLTexture
  const UNITS = ['uGrid', 'uSta', 'uNzA', 'uNzB', 'uNzC', 'uNzD', 'uKr', 'uVor', 'uClaw', 'uPoly', 'uHook', 'uSeg'];
  const stats = { gpu: 0, cpu: 0, last: null, sum: null };
  const now = () => performance.now();
  let scratch = new Float32Array(0);
  const room = n => (scratch.length >= n ? scratch : (scratch = new Float32Array(Math.ceil(n * 1.25))));

  function dead(msg) {
    state = 'dead'; why = msg;
    try { console.warn('rib-gpu: off for this session (' + msg + '); Ribcage draws on the CPU'); } catch (e) { /* no console */ }
  }
  function init() {
    try {
      cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(4, 4) : document.createElement('canvas');
      gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false,
        powerPreference: 'high-performance', failIfMajorPerformanceCaveat: MODE !== 'on' });
      if (!gl) return dead('no WebGL2 on a graphics card');
      if (!gl.getExtension('EXT_color_buffer_float')) return dead('no float render targets');
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); state = 'lost'; why = 'context lost'; prog = null; progN = null; fbo = null; target = null; fboN = null; nearTex = null; nearDepth = null; for (const k in tex) delete tex[k]; });
      cv.addEventListener('webglcontextrestored', () => { if (state === 'lost') { state = 'new'; why = ''; } });
      maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < UNITS.length) return dead('too few texture units');
      par = gl.getExtension('KHR_parallel_shader_compile');
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
      prog = gl.createProgram();
      gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
      prog.vs = vs; prog.fs = fs;
      const vn = sh(gl.VERTEX_SHADER, NEAR_VERT), fn = sh(gl.FRAGMENT_SHADER, NEAR_FRAG);
      progN = gl.createProgram();
      gl.attachShader(progN, vn); gl.attachShader(progN, fn); gl.linkProgram(progN);
      progN.vs = vn; progN.fs = fn;
      state = 'compiling';
    } catch (e) { dead('could not start: ' + (e && e.message || e)); }
  }
  // true once the program is linked and ready (never waits when the browser can compile in the background)
  function ready() {
    if (state === 'ready') return true;
    if (state !== 'compiling') return false;
    if (gl.isContextLost()) return false;
    if (par && !(gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR) && gl.getProgramParameter(progN, par.COMPLETION_STATUS_KHR))) return false;
    if (!gl.getProgramParameter(progN, gl.LINK_STATUS)) {
      dead('shader (nearest point): ' + ((gl.getShaderInfoLog(progN.vs) || '') + ' ' + (gl.getShaderInfoLog(progN.fs) || '') + ' ' + (gl.getProgramInfoLog(progN) || '')).trim().slice(0, 300));
      return false;
    }
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = (gl.getShaderInfoLog(prog.fs) || '') + ' ' + (gl.getProgramInfoLog(prog) || '');
      dead('shader: ' + log.trim().slice(0, 300));
      return false;
    }
    gl.useProgram(prog);
    U = {};
    const nu = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < nu; i++) { const inf = gl.getActiveUniform(prog, i), name = inf.name.replace(/\[0\]$/, ''); U[name] = gl.getUniformLocation(prog, inf.name); }
    UNITS.forEach((name, i) => { if (U[name]) gl.uniform1i(U[name], i); });
    fbo = gl.createFramebuffer(); fboN = gl.createFramebuffer();
    gl.useProgram(progN);
    UN = {};
    for (const name of ['uSeg', 'uSize', 'uCs', 'uX0', 'uY0', 'uRrMax']) UN[name] = gl.getUniformLocation(progN, name);
    gl.uniform1i(UN.uSeg, UNITS.indexOf('uSeg'));
    gl.useProgram(prog);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.DITHER);
    state = 'ready';
    return true;
  }
  // a float table as a texture on its unit (nearest, clamped)
  function put(name, w, h, comps, data) {
    const unit = UNITS.indexOf(name);
    gl.activeTexture(gl.TEXTURE0 + unit);
    let t = tex[name];
    if (!t) {
      t = tex[name] = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else gl.bindTexture(gl.TEXTURE_2D, t);
    if (comps === 4) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data, 0);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, data, 0);
  }
  // where the nearest-point pass draws: s, signed distance, station, in reach? - and a depth buffer that keeps the nearest
  function aimNear(w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboN);
    if (!nearTex || nw !== w || nh !== h) {
      if (nearTex) gl.deleteTexture(nearTex);
      if (nearDepth) gl.deleteRenderbuffer(nearDepth);
      nearTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + UNITS.length + 1);
      gl.bindTexture(gl.TEXTURE_2D, nearTex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      nearDepth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, nearDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT32F, w, h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, nearTex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, nearDepth);
      nw = w; nh = h;
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { nw = nh = 0; throw new Error('nearest-point target not complete'); }
    }
    gl.viewport(0, 0, w, h);
  }
  function aim(w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    if (!target || tw !== w || th !== h) {
      if (target) gl.deleteTexture(target);
      target = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + UNITS.length);
      gl.bindTexture(gl.TEXTURE_2D, target);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, w, h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
      tw = w; th = h; readDirect = null;
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('float target not complete');
    }
    gl.viewport(0, 0, w, h);
  }

  /* ---------------- the tables ---------------- */
  // a noise function's lattice, read off the function itself at the lattice points (rimNoise in brushes.js lays it out
  // like this); the last column and row are only ever reached blended, so they are solved from a half-way sample
  function lattice(f, m, box) {
    const x0 = box[0] * m, y0 = -box[1] * m, x1 = box[2] * m, y1 = box[1] * m;
    const i0 = Math.floor(x0) - 1, j0 = Math.floor(y0) - 1, nw = Math.ceil(x1) - i0 + 3, nh = Math.ceil(y1) - j0 + 3;
    const Lt = new Float32Array(nw * nh);
    for (let j = 0; j < nh - 1; j++) {
      const o = j * nw, y = j + j0;
      for (let i = 0; i < nw - 1; i++) Lt[o + i] = f(i + i0, y);
      Lt[o + nw - 1] = 2 * f(i0 + nw - 1.5, y) - Lt[o + nw - 2];
    }
    const o = (nh - 1) * nw, p = o - nw, yh = j0 + nh - 1.5;
    for (let i = 0; i < nw - 1; i++) Lt[o + i] = 2 * f(i + i0, yh) - Lt[p + i];
    Lt[o + nw - 1] = 4 * f(i0 + nw - 1.5, yh) - Lt[p + nw - 2] - Lt[p + nw - 1] - Lt[o + nw - 2];
    return { Lt, i0, j0, nw, nh };
  }

  function run(job) {
    const t0 = now();
    const { F, GW, GH, p, n, B, hw0, L, seed, quick, uMax } = job, N = GW * GH;
    // job.v 2: Mixed's ribcage in three dimensions (job.mix: RM = the roll per station, knobOf, pore, J, inv); see ribInk's MX
    const mix = job.v === 2 && job.mix && job.mix.RM && job.mix.knobOf ? job.mix : null;
    if ((job.v !== 1 && !mix) || p.style === 'bands' || !(N > 0) || GW > maxTex || GH > maxTex || F.length !== N) return false;
    for (const k of PARAMS) if (!Number.isFinite(k === 'core' ? job.coreW : p[k])) return false;
    if (!(p.spacing > 0) || !(p.pore > 0)) return false;
    const hooks = job.hooks || [];
    if (hooks.some(h => h.pts.length !== h.hw.length || h.pts.length < 2)) return false;
    const cells = job.cellPolys || [], dots = job.dotPolys || [];

    // ---- the centre line in pieces: the pieces, reaches and cell boxes of the engine's own nearest-point pass
    const pts = job.pts, S = job.S, stp = job.stp, HW = job.HW, cs = job.cs, gx0 = job.x0, gy0 = job.y0;
    const nSeg = Math.ceil((n - 1) / stp);
    if (!(stp >= 1) || !(nSeg > 0) || nSeg > maxTex) return false;
    const SG = new Float32Array(nSeg * 16);
    let rrMax = 0, sMin = 0, sMax = L;
    for (let i = 0, m = 0; i < n - 1; i += stp, m++) {
      const j = Math.min(n - 1, i + stp), a = pts[i], b = pts[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
      const rr = Math.max(HW[i], HW[j], hw0 * 0.5) * uMax * 1.05, first = i === 0, last = j === n - 1, o = m * 16;
      const ca = Math.max(0, Math.floor((Math.min(a[0], b[0]) - rr - gx0) / cs)), cb = Math.min(GW - 1, Math.ceil((Math.max(a[0], b[0]) + rr - gx0) / cs));
      const ra = Math.max(0, Math.floor((Math.min(a[1], b[1]) - rr - gy0) / cs)), rb = Math.min(GH - 1, Math.ceil((Math.max(a[1], b[1]) + rr - gy0) / cs));
      SG[o] = a[0]; SG[o + 1] = a[1]; SG[o + 2] = b[0]; SG[o + 3] = b[1];
      SG[o + 4] = S[i]; SG[o + 5] = S[j]; SG[o + 6] = i; SG[o + 7] = j;
      if (cb >= ca && rb >= ra) { SG[o + 8] = ca; SG[o + 9] = ra; SG[o + 10] = cb + 1; SG[o + 11] = rb + 1; }
      SG[o + 12] = rr; SG[o + 13] = first ? 1 : 0; SG[o + 14] = last ? 1 : 0;
      if (rr > rrMax) rrMax = rr;
      if (first) sMin = Math.min(sMin, S[i] - (S[j] - S[i]) * rr / l);        // (how far s runs past the ends)
      if (last) sMax = Math.max(sMax, S[i] + (S[j] - S[i]) * (1 + rr / l));
    }
    if (!(rrMax > 0) || !Number.isFinite(sMin) || !Number.isFinite(sMax)) return false;
    const probes = [];                                           // cells on the centre line: always in reach
    for (let q = 0; q < 24; q++) {
      const i = Math.round(q * (n - 1) / 23), c = Math.round((pts[i][0] - gx0) / cs), r = Math.round((pts[i][1] - gy0) / cs);
      if (c >= 0 && r >= 0 && c < GW && r < GH) probes.push(r * GW + c);
    }
    // ---- stations
    const A = job.A, PH = job.PH, TY = job.TY;
    const sw = Math.min(n, SW), sh = Math.ceil(n / SW), ST = new Float32Array(sw * sh * 4);
    let hwMax = hw0;
    for (let i = 0; i < n; i++) { ST[i * 4] = HW[i]; ST[i * 4 + 1] = A[i]; ST[i * 4 + 2] = PH[i]; ST[i * 4 + 3] = mix ? mix.RM[i] : TY[i]; if (HW[i] > hwMax) hwMax = HW[i]; }
    // ---- noise
    const NZ = [1, 2, 3, 7].map((m, i) => lattice(job.nz[i], m, job.nzBox));
    if (NZ.some(z => z.nw > maxTex || z.nh > maxTex)) return false;
    // ---- the ribs' random numbers, over every rib number a cell can round to
    const sp2 = 2 * p.spacing, org = Math.abs(p.organic);
    const phiLo = PH[0] + sMin / (sp2 * HW[0]), phiHi = PH[n - 1] + (sMax - L) / (sp2 * Math.max(HW[n - 1], hw0 * 0.35));
    const bMax = 2.5 * uMax * (hwMax / hw0) + 1, sl = Math.abs(p.slant), bw = Math.abs(p.bow);
    const offB = (sl + 0.55 + 2.4 * bw + bMax * (sl + 2 * bw) + Math.abs(p.drape) * (1.4 + sl + 2 * bw) * bMax + Math.abs(p.hook) * bMax * bMax) / sp2 + 0.05 * org + 2;
    if (!Number.isFinite(phiLo) || !Number.isFinite(phiHi) || !Number.isFinite(offB)) return false;
    const kr0 = Math.floor(phiLo - offB), nKr = Math.ceil(phiHi + offB) - kr0 + 1;
    if (nKr > KW * 64) return false;
    const kw = Math.min(nKr, KW), kh = Math.ceil(nKr / KW) * 6, KR = new Float32Array(kw * kh * 4), rnd = job.rnd, rand01 = job.rand01, deal = job.deal;
    for (let i = 0; i < nKr; i++) {
      const kr = kr0 + i, col = i % KW, blk = Math.floor(i / KW) * 6;
      if (mix && cells.length) {                                // Mixed: the two holes of vertebra block kr - which spine cell, how turned
        const o = ((blk + 5) * kw + col) * 4, h0 = kr * 3.1 + 0.2, h1 = kr * 3.1 + 0.6;
        KR[o] = deal(cells, 'rib.cells', Math.round(h0 * 7) + 91); KR[o + 1] = rand01(h0, seed + 92) * 6.283; KR[o + 2] = deal(cells, 'rib.cells', Math.round(h1 * 7) + 91); KR[o + 3] = rand01(h1, seed + 92) * 6.283;
      }
      for (let j = 0; j < SALTS.length; j++) KR[((blk + (j >> 2)) * kw + col) * 4 + (j & 3)] = rnd(kr, SALTS[j]);
      if (p.spray > 0 && dots.length && rnd(kr, 8) < p.spray) {
        const h = kr * 3.1 + 0.7, o = ((blk + 4) * kw + col) * 4;
        KR[o] = deal(dots, 'rib.dots', Math.round(h * 7) + 81); KR[o + 1] = rand01(h, seed + 82) * 6.283; KR[o + 2] = 0.8 + 0.4 * rand01(h, seed + 83);
      }
    }
    // ---- the spine's cells
    const poreV = mix ? mix.pore : p.pore;
    const ceB = Math.abs(job.coreW) * (1 + 0.2 * org) + Math.abs(p.fringe) * (0.18 * 1.6 + 0.22), uB = mix ? 2.1 + 0.3 * org : ceB + 0.2 + 0.13 * org;   // (Mixed: its webbing band, at full roll)
    const wyB = uB * (1 + 1.1 * uB * uB) / (2 * poreV), wxA = phiLo * p.spacing / poreV, wxB = phiHi * p.spacing / poreV;
    const ix0 = Math.floor(Math.min(wxA, wxB) - 0.35 * org) - 2, nIx = Math.floor(Math.max(wxA, wxB) + 0.35 * org) + 2 - ix0 + 1;
    const iy0 = Math.floor(-wyB) - 2, nIy = Math.floor(wyB) + 2 - iy0 + 1, nV = nIx * nIy;
    if (!(nV > 0) || nV > 400000) return false;
    const vw = Math.min(nV, VW), vh = Math.ceil(nV / VW) * 3, VO = new Float32Array(vw * vh * 4);
    for (let j = 0, i = 0; j < nIy; j++) for (let c = 0; c < nIx; c++, i++) {
      const h = (ix0 + c) * 7.13 + (iy0 + j) * 131.71, col = i % VW, blk = Math.floor(i / VW) * 3, o0 = (blk * vw + col) * 4, o1 = o0 + vw * 4, o2 = o1 + vw * 4;
      const lr = rand01(h, seed + 47);
      VO[o0] = rand01(h, seed + 41); VO[o0 + 1] = rand01(h, seed + 43); VO[o0 + 2] = lr; VO[o0 + 3] = rand01(h, seed + 49);
      if (cells.length && !quick) { VO[o1] = rand01(h, seed + 51); VO[o1 + 1] = deal(cells, 'rib.cells', Math.round(h * 7) + 61); VO[o1 + 2] = rand01(h, seed + 62) * 6.283; VO[o1 + 3] = 0.8 + 0.4 * rand01(h, seed + 63); }
      if (dots.length && !(lr < p.lumps * 0.4) && lr < p.lumps * 1.6) { VO[o2] = deal(dots, 'rib.dots', Math.round(h * 7) + 71); VO[o2 + 1] = rand01(h, seed + 72) * 6.283; VO[o2 + 2] = 0.8 + 0.4 * rand01(h, seed + 73); }
    }
    // ---- the claws: every claw place there is along the stroke, built by the engine's own clawOf
    const longC = p.style === 'claws' || p.style === 'mixed', J = mix ? mix.J : longC ? (quick ? 4 : 6) : quick ? 2 : 3, inv = mix ? mix.inv : quick ? 1 : p.style === 'claws' ? 4 : 2;
    let nSlots = 0, slot0 = 0, CL = null, cwid = 1, chgt = 1, rows = 2, knobBase = 0, krA0 = 0, nKnob = 0;
    if (job.seedClaws) {
      const shift = (sl + bw) / sp2 + 1.1, krA = Math.floor(PH[0] - shift), krB = Math.ceil(PH[n - 1] + shift);
      slot0 = krA * inv; nSlots = (krB - krA) * inv + 1;
      if (nSlots > CW * 64) return false;
      const list = new Array(nSlots);
      let maxPts = 2;
      for (let m = 0; m < nSlots; m++) { const C = job.clawOf(krA + m / inv); list[m] = C; if (C && C.n > maxPts) maxPts = C.n; }
      // (Mixed: the vertebra knobs ride in the same table, after the claws - one a rib number)
      if (mix) { knobBase = nSlots; krA0 = krA; nKnob = krB - krA + 1; for (let m = 0; m < nKnob; m++) { const C = mix.knobOf(krA + m); list.push(C); if (C && C.n > maxPts) maxPts = C.n; } }
      const nAll = list.length;
      if (nAll > CW * 64) return false;
      rows = 2 + maxPts; cwid = Math.min(nAll, CW); chgt = Math.ceil(nAll / CW) * rows;
      if (chgt > maxTex) return false;
      CL = new Float32Array(cwid * chgt * 4);
      for (let m = 0; m < nAll; m++) {
        const C = list[m], col = m % CW, blk = Math.floor(m / CW) * rows, at = r => ((blk + r) * cwid + col) * 4;
        if (!C || !(C.n >= 2)) { const o = at(0); CL[o] = 1e30; CL[o + 1] = 1e30; CL[o + 2] = -1e30; CL[o + 3] = -1e30; continue; }
        let o = at(0); CL[o] = C.bx0; CL[o + 1] = C.by0; CL[o + 2] = C.bx1; CL[o + 3] = C.by1;
        CL[at(1)] = C.n; CL[at(1) + 1] = C.far ? 1 : 0;
        for (let q = 0; q < C.n; q++) { o = at(2 + q); CL[o] = C.px[q]; CL[o + 1] = C.py[q]; CL[o + 2] = C.hw[q]; }
      }
    }
    // ---- cell and dot outlines (cells first, then dots), and the hooks
    const polys = cells.concat(dots);
    let pw = 1;
    for (const P of polys) pw = Math.max(pw, P.length >> 1);
    if (pw > maxTex || polys.length > maxTex) return false;
    const PO = new Float32Array(pw * Math.max(1, polys.length) * 4);
    polys.forEach((P, r) => { const m = P.length >> 1; for (let i = 0; i < m; i++) { const o = (r * pw + i) * 4; PO[o] = P[2 * i]; PO[o + 1] = P[2 * i + 1]; PO[o + 2] = m; } });
    let hwid = 4;
    for (const h of hooks) hwid = Math.max(hwid, 2 + h.pts.length);
    const HK = new Float32Array(hwid * Math.max(1, hooks.length) * 4);
    hooks.forEach((h, r) => {
      let o = r * hwid * 4; HK[o] = h.bx0; HK[o + 1] = h.by0; HK[o + 2] = h.bx1; HK[o + 3] = h.by1;
      HK[o + 4] = h.pts.length;
      h.pts.forEach((q, i) => { o = (r * hwid + 2 + i) * 4; HK[o] = q[0]; HK[o + 1] = q[1]; HK[o + 2] = h.hw[i]; });
    });
    const t1 = now();

    // ---- to the card
    // nearest point of the centre line for every cell: each piece drawn over its box, the nearest kept by the depth test
    // (pieces in order and a strict test, so a tie goes to the earlier piece, as in the engine)
    put('uSeg', 4, nSeg, 4, SG);
    aimNear(GW, GH);
    gl.useProgram(progN);
    gl.uniform1f(UN.uCs, cs); gl.uniform1f(UN.uX0, gx0); gl.uniform1f(UN.uY0, gy0); gl.uniform1f(UN.uRrMax, rrMax * 1.01); gl.uniform2f(UN.uSize, GW, GH);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nSeg);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, nearTex);
    put('uSta', sw, sh, 4, ST);
    ['uNzA', 'uNzB', 'uNzC', 'uNzD'].forEach((name, i) => { put(name, NZ[i].nw, NZ[i].nh, 1, NZ[i].Lt); gl.uniform4i(U['uBox' + name.slice(-1)], NZ[i].i0, NZ[i].j0, NZ[i].nw, NZ[i].nh); });
    put('uKr', kw, kh, 4, KR);
    put('uVor', vw, vh, 4, VO);
    put('uClaw', cwid, chgt, 4, CL || new Float32Array(4));
    put('uPoly', pw, Math.max(1, polys.length), 4, PO);
    put('uHook', hwid, Math.max(1, hooks.length), 4, HK);
    gl.uniform1fv(U.uP, PARAMS.map(k => k === 'core' ? job.coreW : k === 'pore' ? poreV : p[k]));
    const f1 = (name, v) => { if (U[name]) gl.uniform1f(U[name], v); }, i1 = (name, v) => { if (U[name]) gl.uniform1i(U[name], v); };
    f1('uCs', cs); f1('uX0', gx0); f1('uY0', gy0); f1('uB', B); f1('uHw0', hw0); f1('uL', L); f1('uHWa', HW[0]); f1('uHWb', HW[n - 1]);
    i1('uN', n); i1('uQuick', quick ? 1 : 0); i1('uSeedClaws', job.seedClaws ? 1 : 0); i1('uHasCells', cells.length ? 1 : 0); i1('uHasDots', dots.length ? 1 : 0); i1('uNCells', cells.length);
    i1('uJ', J); i1('uInv', inv); i1('uSlot0', slot0); i1('uNSlots', nSlots); i1('uClawRows', rows); i1('uKr0', kr0); i1('uNKr', nKr);
    i1('uMix', mix ? 1 : 0); i1('uKnobBase', knobBase); i1('uKrA', krA0); i1('uNKnob', nKnob);
    i1('uIx0', ix0); i1('uIy0', iy0); i1('uNIx', nIx); i1('uNIy', nIy); i1('uNHooks', hooks.length);
    aim(GW, GH);
    const t2 = now();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (api.timing) gl.finish();
    const t3 = now();
    // ---- and back, into the engine's own array
    if (readDirect === null) readDirect = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT) === gl.RED && gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) === gl.FLOAT;
    let ok = true;
    if (readDirect) gl.readPixels(0, 0, GW, GH, gl.RED, gl.FLOAT, F);
    else {
      const R = room(N * 4);
      gl.readPixels(0, 0, GW, GH, gl.RGBA, gl.FLOAT, R);
      for (let k = 0, o = 0; k < N; k++, o += 4) F[k] = R[o];
    }
    // a cell in reach is never 0 (the field is exp of something no lower than -30): zeros or NaN mean the card did not draw
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) ok = false;
    for (let i = 0; ok && i < probes.length; i++) { const v = F[probes[i]]; if (!(v > 0) || !Number.isFinite(v)) ok = false; }
    if (!ok) { F.fill(0); throw new Error('the card returned no field'); }
    const t4 = now();
    stats.last = { cells: N, GW, GH, quick: !!quick, tables: +(t1 - t0).toFixed(2), upload: +(t2 - t1).toFixed(2), shader: +(t3 - t2).toFixed(2), readback: +(t4 - t3).toFixed(2), total: +(t4 - t0).toFixed(2) };
    if (stats.sum) for (const k of ['cells', 'tables', 'upload', 'shader', 'readback', 'total']) stats.sum[k] = +((stats.sum[k] || 0) + stats.last[k]).toFixed(2);
    return true;
  }

  // The engine's hook. True: job.F is filled. Anything else: the engine fills it itself.
  function field(job) {
    if (MODE === 'off' || state === 'dead' || state === 'lost') { stats.cpu++; return false; }
    if (state === 'new') init();
    if (!ready()) { stats.cpu++; return false; }
    let done = false;
    try { done = run(job) === true; } catch (e) {
      // (a failed stroke is drawn by the CPU; three in a row and the card is left alone for the rest of the session)
      if (++fails >= 3 && state !== 'lost') dead('failed three times: ' + (e && e.message || e));
    }
    if (done) { fails = 0; stats.gpu++; } else stats.cpu++;
    return done;
  }
  // get the program compiled ahead of the first stroke, in idle time, so that stroke does not wait for it or miss it
  function warm() {
    if (MODE === 'off' || state !== 'new') return;
    init();
    let tries = 0;
    const tick = () => {
      if (state !== 'compiling') return;
      if (ready()) {
        try {                                                   // one 1 x 1 draw, so the card's own compile is done too
          const z = new Float32Array(4);
          for (const name of UNITS) put(name, 1, 1, name.startsWith('uNz') ? 1 : 4, z);
          aim(1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, z);
        } catch (e) { /* the first real stroke will find out */ }
        return;
      }
      if (++tries < 600) setTimeout(tick, 40);
    };
    tick();
  }
  const api = window.TGRibGpu = {
    field, warm, timing: false, make: TGRibGpuMake,
    mode: () => MODE,
    setMode: m => { if (m === 'on' || m === 'off' || m === 'auto') { MODE = m; if (state === 'dead' && m !== 'off' && !gl) state = 'new'; } },   // (rigs; not kept)
    tally: on => { const s = stats.sum; stats.sum = on ? {} : null; return s; },      // (rigs: add up the timings of every stroke from here on; returns what was added up so far)
    info: () => ({ mode: MODE, state, why, gpu: stats.gpu, cpu: stats.cpu, last: stats.last,
      renderer: gl && !gl.isContextLost() ? (() => { try { const x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) { return ''; } })() : '' }),
  };
  if (MODE !== 'off') {
    const go = () => (window.requestIdleCallback ? window.requestIdleCallback(warm, { timeout: 1500 }) : setTimeout(warm, 200));
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
  }
})();
