/* Typegen app: Arcade, the skin of the Switcher (hold Tab) and the Variant Switcher (Shift + Tab): a game select screen after
   references/misc/switcher-arcade.webp. Shares one scope with the other app files: classic scripts, loaded in order by index.html.

   It is the same card (app-hud.js: #wingHud, wingHudDraw) with the same buttons and the same keys, wheel and clicks; only where
   things stand and how they are drawn changes:
     the list       balls grown out of a hub, the picture of the choice on a plate over it (swGoo: real metaballs, WebGL)
     the lit one    a glass ball of its own in a yellow ring that points at the hub
     the tabs       the second silver pill; each tab has its own colours (SW_TINTS)
     the name       the first silver pill; which of how many: the round black one; the text: the dark foot
   A list of more than SW_SEEN shows those around the choice, as the plain card's list scrolls.
   Lettering on it is drawn here (SW_FONT), so it needs no font. Edit › Preferences › Skins › Arcade; kept in this browser;
   off under ?regress (?switchskin=on). */
'use strict';

/* ---------------- the skin setting ---------------- */
const SWSKIN_KEY = 'typegen.switchskin.v1', swRegress = /[?&]regress\b/.test(location.search);
let swSkinOn = !swRegress || /[?&]switchskin=on/.test(location.search);
if (!swRegress) try { if (localStorage.getItem(SWSKIN_KEY) === 'plain') swSkinOn = false; } catch (e) { /* storage off */ }
function setSwitchSkin(on) {
  swSkinOn = !!on;
  if (!swRegress) try { if (on) localStorage.removeItem(SWSKIN_KEY); else localStorage.setItem(SWSKIN_KEY, 'plain'); } catch (e) { /* storage off */ }
  const el = $('#wingHud');
  if (el) { const l = el.querySelector('.wh-list'); l._of = null; if (!on) swUndress(el); }
  if (wingHud) wingHudDraw();
}
const swStill = () => document.documentElement.classList.contains('no-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- the lettering ---------------- */
// Square letters drawn as one thick line: polylines on a grid 4 tall, corners rounded, except those marked sharp ('!').
const SW_FONT = {
  a: '0,0 4,0 4,4 0,4 0,2 4,2', b: '0,0 0,4 4,4 4,1.6 0,1.6', c: '4,0 0,0 0,4 4,4', d: '4,0 4,4 0,4 0,1.6 4,1.6', e: '4,4 0,4 0,0 4,0 4,2 0,2',
  f: '4,0 0,0 0,4|0,2 3.4,2', g: '4,0 0,0 0,4 4,4 4,2 2,2', h: '0,0 0,4|0,1.7 4,1.7 4,4', i: '0,0 0,4', j: '3.4,0 3.4,4 0,4 0,2.9', k: '0,0 0,4|4,0 !1.4,2 4,4|0,2 1.4,2',
  l: '0,0 0,4 3.6,4', m: '0,4 0,0 5.6,0 5.6,4|2.8,0 2.8,4', n: '0,4 0,0 4,0 4,4', o: '0,0 4,0 4,4 0,4 0,0z', p: '0,4 0,0 4,0 4,2.4 0,2.4', q: '0,0 4,0 4,4 0,4 0,0z|2.4,2.5 4.4,4.5',
  r: '0,4 0,0 3.6,0 3.6,1.1', s: '4,0 0,0 0,2 4,2 4,4 0,4', t: '0,0 4,0|2,0 2,4', u: '0,0 0,4 4,4 4,0', v: '0,0 !2,4 4,0', w: '0,0 0,4 5.6,4 5.6,0|2.8,0 2.8,4',
  x: '0,0 4,4|4,0 0,4', y: '0,0 0,2.1 4,2.1|4,0 4,4 0.4,4', z: '0,0 !4,0 !0,4 4,4',
  0: '0,0 4,0 4,4 0,4 0,0z', 1: '0,0 1.5,0 1.5,4', 2: '0,0 4,0 4,2 0,2 0,4 4,4', 3: '0,0 4,0 4,4 0,4|1,2 4,2', 4: '0,0 0,2.4 4,2.4|3.2,0 3.2,4', 5: '4,0 0,0 0,2 4,2 4,4 0,4',
  6: '4,0 0,0 0,4 4,4 4,2 0,2', 7: '0,0 4,0 4,4', 8: '0,0 4,0 4,4 0,4 0,0z|0,2 4,2', 9: '4,2 0,2 0,0 4,0 4,4 0,4',
  '-': '0,2 2.4,2', '+': '0,2 3.2,2|1.6,0.4 1.6,3.6', '/': '0,4 2.4,0', '.': '0,3.9 0,4', '·': '0,1.9 0,2.1', '&': '4,0 0.6,0 0.6,2 4,2|0.6,2 0.6,4 3.4,4 3.4,1.4',
};
const SW_PEN = 1.25;
function swGlyph(ch) {
  const src = SW_FONT[ch];
  if (!src) return null;
  let d = '', w = 0;
  for (const part of src.split('|')) {
    const closed = part.endsWith('z'), P = part.replace('z', '').split(' ').map(s => { const sharp = s[0] === '!', [x, y] = s.slice(sharp ? 1 : 0).split(',').map(Number); w = Math.max(w, x); return { x, y, sharp }; });
    if (closed) P.pop();
    const n = P.length, at = i => P[(i + n) % n], cut = (p, q, r) => { const l = Math.hypot(q.x - p.x, q.y - p.y) || 1, k = Math.min(r, l / 2) / l; return [p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k]; };
    for (let i = 0; i < n; i++) {
      const p = P[i], end = !closed && (i === 0 || i === n - 1);
      if (end || p.sharp) { d += (i ? 'L' : 'M') + p.x + ' ' + p.y; continue; }
      const a = cut(p, at(i - 1), 1.05), b = cut(p, at(i + 1), 1.05);
      d += (i ? 'L' : 'M') + a[0].toFixed(3) + ' ' + a[1].toFixed(3) + 'Q' + p.x + ' ' + p.y + ' ' + b[0].toFixed(3) + ' ' + b[1].toFixed(3);
    }
    if (closed) d += 'Z';
  }
  return { d, w };
}
// text as an SVG, u px per unit (4 units tall and the pen), squeezed to fit `fit` px
function swText(text, u, fit = Infinity, pen = SW_PEN) {
  let x = pen / 2, out = '';
  for (const ch of text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')) {
    const g = swGlyph(ch);
    if (!g) { x += 2; continue; }
    out += `<path transform="translate(${x.toFixed(2)} 0)" d="${g.d}"/>`;
    x += g.w + pen + 0.62;
  }
  const w = Math.max(1, x - 0.62 - pen / 2), h = 4 + pen, pw = Math.min(fit, w * u);
  return `<svg class="sw-type" viewBox="0 ${-pen / 2} ${w.toFixed(2)} ${h}" width="${pw.toFixed(1)}" height="${(h * u).toFixed(1)}" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="${pen}" stroke-linejoin="round">${out}</g></svg>`;
}

/* ---------------- the layout ---------------- */
const SW_W = 720, SW_H = 540;                     // the card's own px; drawn smaller on a small window
const SW_HUB = { x: 150, y: 272, r: 101 }, SW_R = 181, SW_BALL = 54, SW_RING = 80, SW_STEP = Math.PI / 4, SW_SEEN = 5, SW_GOO_W = 424;
// per tab: the hub and balls (lit, dark), and the glass ball (top, middle, foot, rim)
const SW_TINTS = [
  { goo: ['#40d6a6', '#03241a'], orb: ['#a5dcff', '#8676f4', '#4a2fd4', '#ecc9fb'] },
  { goo: ['#a796ff', '#170a4a'], orb: ['#e2fff4', '#37cf9f', '#08694b', '#fff29a'] },
  { goo: ['#ffb04d', '#4d1500'], orb: ['#a5dcff', '#8676f4', '#4a2fd4', '#ecc9fb'] },
];
// each tab's mark, in the title's box
const SW_MARKS = [
  '<path d="M18 4.500 L30 11.250 V24.750 L18 31.500 L6 24.750 V11.250 Z"/><circle cx="18" cy="18" r="2.500"/>',
  '<circle cx="13" cy="13" r="9.500"/><circle cx="23.500" cy="23.500" r="9.500"/>',
  '<path d="M9 6 V30 M18 6 V30 M27 6 V30" transform="skewX(-14) translate(5 0)"/>',
];
const swHex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
// what moves: one spring for the ring's angle, one per choice (its angle, how far out it stands), the tint
const SW = { items: [], ring: null, tint: null, tintTo: 0, raf: 0, last: 0, list: null, spin: 0, hover: -1, el: null };
const swSlot = (i, idx, n) => {                   // a choice's angle, 0 = to the right; and whether it is one of those seen
  if (n <= SW_SEEN) return { a: (i - (n - 1) / 2) * SW_STEP * (n === 2 ? 1.2 : 1), seen: true };
  const mid = (SW_SEEN - 1) / 2, first = clamp(idx - mid, 0, n - SW_SEEN), k = i - first - mid;
  return { a: clamp(k, -mid - 1, mid + 1) * SW_STEP, seen: Math.abs(k) <= mid };
};
const swAt = (a, r = SW_R) => [SW_HUB.x + Math.cos(a) * r, SW_HUB.y + Math.sin(a) * r * 0.985];

/* ---------------- the still parts ---------------- */
function swBackdrop() {
  const a = 35, h = a * Math.sqrt(3), cx = 152, cy = 278;
  return `<svg class="sw-back" viewBox="0 0 ${SW_W} ${SW_H}" aria-hidden="true">
    <defs>
      <pattern id="swHexes" width="${3 * a}" height="${h}" patternUnits="userSpaceOnUse" patternTransform="translate(12 18)"><path d="M0 ${h / 2} L${a / 2} 0 H${1.5 * a} L${2 * a} ${h / 2} L${1.5 * a} ${h} H${a / 2} Z M${2 * a} ${h / 2} H${3 * a}" fill="none" stroke="#86c8f9" stroke-width="1.7"/></pattern>
      <linearGradient id="swFoot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#010107"/><stop offset="0.45" stop-color="#020519"/><stop offset="1" stop-color="#001034"/></linearGradient>
      <linearGradient id="swSky" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#349cf7"/><stop offset="1" stop-color="#3a9df2"/></linearGradient>
    </defs>
    <rect width="${SW_W}" height="${SW_H}" fill="url(#swSky)"/>
    <g fill="none" stroke="#7cc2f8"><circle cx="${cx}" cy="${cy}" r="259" stroke-width="2.4"/><circle cx="${cx}" cy="${cy}" r="291" stroke-width="1.6"/></g>
    <circle cx="${cx}" cy="${cy}" r="249" fill="#86c8f9"/><circle cx="${cx}" cy="${cy}" r="204" fill="#359df7"/><circle cx="${cx}" cy="${cy}" r="204" fill="url(#swHexes)"/>
    <g fill="#62b4f9"><rect x="404" y="162" width="320" height="4"/><rect x="430" y="262" width="300" height="4"/><rect x="430" y="352" width="300" height="3"/><rect x="690" y="372" width="40" height="28" fill="#86c8f9"/><rect x="400" y="414" width="330" height="3"/></g>
    <path d="M0 0 H${SW_W} V9 H140 C118 9 112 31 88 31 H0 Z" fill="#000"/>
    <path d="M0 529 H296 C330 529 342 506 362 474 C382 441 392 430 424 430 H${SW_W} V${SW_H} H0 Z" fill="url(#swFoot)"/>
    <path d="M${SW_W} 430 H424 C392 430 382 441 362 474 C342 506 330 529 296 529 H0" fill="none" stroke="#86c8f9" stroke-width="2.5"/>
  </svg>`;
}
const swRingSvg = () => {
  const r = SW_RING, m = r - 12.5, y = 15;
  return `<svg class="sw-ring" viewBox="-110 -110 220 220" width="220" height="220" aria-hidden="true">
    <defs><path id="swRingText" d="M${-m + 4} 0 A${m - 4} ${m - 4} 0 1 1 ${m - 4} 0 A${m - 4} ${m - 4} 0 1 1 ${-m + 4} 0"/></defs>
    <g class="sw-point"><path d="M${-r + 6} ${-y - 3} L${-r - 22} 0 L${-r + 6} ${y + 3} Z" fill="#fdf95c" stroke="#000" stroke-width="4.5" stroke-linejoin="round"/></g>
    <path fill-rule="evenodd" d="M${r} 0 A${r} ${r} 0 1 1 ${-r} 0 A${r} ${r} 0 1 1 ${r} 0 Z M${r - 21} 0 A${r - 21} ${r - 21} 0 1 0 ${21 - r} 0 A${r - 21} ${r - 21} 0 1 0 ${r - 21} 0 Z" fill="#fdf95c" stroke="#000" stroke-width="5"/>
    <g class="sw-point"><path d="M${-r + 9} -17.2 L${-r - 17.8} 0 L${-r + 9} 17.2 Z" fill="#fdf95c"/></g>
    <g class="sw-spin"><text><textPath href="#swRingText" startOffset="0"></textPath></text></g>
  </svg>`;
};
// one choice's face: its symbol over its name, black on a light edge
const swEsc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const swMeasure = document.createElement('canvas').getContext('2d');
function swFace(name, svg) {
  const words = name.split(/[\s/]+/), lines = words.length > 1 && name.length > 7 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [name];
  const size = lines.length > 1 ? 16 : 19, two = lines.length > 1, top = svg ? (two ? 24 : 26) : 40;
  swMeasure.font = `900 ${size}px "Segoe UI Black", "Arial Black", Inter, sans-serif`;
  const text = lines.map((s, i) => { const w = swMeasure.measureText(s).width, k = Math.min(1, 84 / w).toFixed(3); return `<text transform="translate(54 ${(svg ? top + 45 + (two ? -2 : 3) : 59) + i * 16}) scale(${k} 1.06)" font-size="${size}">${swEsc(s)}</text>`; }).join('');
  const ico = svg ? ['o', 'i'].map(c => `<svg class="${c}" x="${54 - 16}" y="${top - 8}" width="32" height="32" viewBox="0 0 32 32">${svg}</svg>`).join('') : '';
  return `<svg class="sw-face" viewBox="0 0 108 108" aria-hidden="true">${ico}${text}</svg>`;
}

/* ---------------- the balls: metaballs in WebGL ---------------- */
// Seen straight on, all centres in one plane: the shape's outline is the field at z = 0 (so its edge is smooth to the pixel),
// and its front is found by stepping the same field from the front. Without WebGL: plain shaded discs and necks.
const SW_FRAG = `#version 300 es
precision highp float;
uniform vec2 size; uniform float px; uniform vec3 b[16]; uniform int n; uniform vec3 orb; uniform vec3 hi, lo, o0, o1, o2, o3; uniform float t;
out vec4 col;
float map(vec3 p) {
  float hub = length(p - vec3(b[0].xy, 0.)) - b[0].z, sum = 0.;
  for (int i = 1; i < n; i++) {
    float s = length(p - vec3(b[i].xy, 0.)) - b[i].z, k = 62. * clamp(b[i].z / 54., 0.05, 1.), h = max(k - abs(hub - s), 0.) / k;
    float d = max(hub - (min(hub, s) - h * h * k * .25), 0.) / 64.;
    d *= d; d *= d; sum += d * d;
  }
  return hub - 64. * pow(sum, .125);
}
float hexline(vec2 p) {                                    // distance to the nearest edge of a hexagon of width 1
  p *= vec2(1., 1.1547); vec2 a = vec2(1., 1.732); p = vec2(p.x, p.y / 1.1547);
  vec4 c = floor(vec4(p, p - vec2(.5, .866)) / a.xyxy) + .5, g = vec4(p - c.xy * a, p - (c.zw + .5) * a);
  vec2 q = abs(dot(g.xy, g.xy) < dot(g.zw, g.zw) ? g.xy : g.zw);
  return .5 - max(q.x, dot(q, vec2(.5, .866)));
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, 0.) * px; p.y = size.y - gl_FragCoord.y * px;
  vec4 c = vec4(0.);
  float d0 = map(vec3(p, 0.));
  if (d0 < px) {
    float z = 112.;
    for (int i = 0; i < 48; i++) { float d = map(vec3(p, z)); if (d < .06 || z < 0.) break; z -= d * .92; }
    z = max(z, 0.);
    vec3 q = vec3(p, z); vec2 e = vec2(.5, 0.);
    vec3 N = normalize(vec3(map(q + e.xyy) - map(q - e.xyy), map(q + e.yxy) - map(q - e.yxy), max(map(q + e.yyx) - map(q - e.yyx), .02)));
    float l = dot(N, normalize(vec3(-.16, -.74, .5)));
    vec3 mid = mix(lo, hi, .56);
    vec3 k = l > .42 ? mix(mid, hi, smoothstep(.42, .98, l)) : mix(lo, mid, smoothstep(-.72, .42, l));
    k += .05 * pow(max(l, 0.), 10.);
    float a = clamp(.5 - d0 / px, 0., 1.);
    c = vec4(k * a, a);
  }
  vec2 v = (p - orb.xy) / max(orb.z, .001); float m = length(v), od = (m - 1.) * orb.z;
  if (od < px && orb.z > 1.) {
    vec3 N = vec3(v, sqrt(max(0., 1. - m * m)));
    float y = v.y * .5 + .5;
    vec3 k = y < .5 ? mix(o0, o1, smoothstep(.06, .52, y)) : mix(o1, o2, smoothstep(.5, .95, y));
    k += .2 * pow(max(dot(N, normalize(vec3(-.25, -.72, .64))), 0.), 5.);
    vec2 uv = v * (1.5 + .75 * m * m) + vec2(.06 * t, -.1 + .03 * t);
    float ln = smoothstep(.07, .035, hexline(uv)) * smoothstep(.35, .95, m);
    float rim = smoothstep(.74, .9, m) * smoothstep(-.25, .8, v.x);
    k = mix(k, o3, clamp(rim * .9 + ln * .3, 0., 1.));
    k = mix(k, o3 * .92, .35 * smoothstep(.86, 1., m));
    float a = clamp(.5 - od / px, 0., 1.);
    c = mix(c, vec4(k, 1.), a);
  }
  col = c;
}`;
const swGoo = { cv: null, gl: null, u: null, flat: null };
function swGooStart() {                           // made once, ahead of the first Tab (a shader takes a moment to build)
  if (swGoo.cv) return;
  const cv = swGoo.cv = document.createElement('canvas');
  cv.className = 'sw-goo'; cv.setAttribute('aria-hidden', 'true');
  let gl = null;
  try { gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' }); } catch (e) { /* drawn flat */ }
  if (gl) try {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*4.-1.;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, SW_FRAG));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) || 'shader');
    gl.useProgram(pr);
    swGoo.u = Object.fromEntries(['size', 'px', 'b', 'n', 'orb', 'hi', 'lo', 'o0', 'o1', 'o2', 'o3', 't'].map(k => [k, gl.getUniformLocation(pr, k)]));
    swGoo.gl = gl;
    cv.addEventListener('webglcontextlost', () => { swGoo.cv.remove(); swGoo.cv = swGoo.gl = null; });      // (made again the next time)
  } catch (e) { console.warn('Switcher skin: ' + e.message); swGoo.gl = null; }
  if (!swGoo.gl && gl) { const c2 = document.createElement('canvas'); c2.className = 'sw-goo'; swGoo.cv = c2; }
  if (!swGoo.gl) swGoo.flat = swGoo.cv.getContext('2d');
}
function swGooPaint(balls, orb, tint, t, scale) {
  const { cv, gl, u } = swGoo;
  if (!cv) return;                                // (its graphics context was lost: made again when the card is next drawn)
  const w = Math.round(SW_GOO_W * scale), h = Math.round(SW_H * scale);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  if (!gl) { swFlatPaint(balls, orb, tint, scale); return; }
  const b = new Float32Array(48);
  balls.slice(0, 16).forEach((q, i) => b.set(q, i * 3));
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(u.size, SW_GOO_W, SW_H); gl.uniform1f(u.px, 1 / scale); gl.uniform3fv(u.b, b); gl.uniform1i(u.n, Math.min(16, balls.length));
  gl.uniform3fv(u.orb, orb); gl.uniform3fv(u.hi, tint[0]); gl.uniform3fv(u.lo, tint[1]);
  ['o0', 'o1', 'o2', 'o3'].forEach((k, i) => gl.uniform3fv(u[k], tint[2 + i]));
  gl.uniform1f(u.t, t);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function swFlatPaint(balls, orb, tint, scale) {
  const g = swGoo.flat, css = c => `rgb(${c.map(v => Math.round(clamp(v, 0, 1) * 255)).join(',')})`;
  if (!g) return;
  g.setTransform(scale, 0, 0, scale, 0, 0); g.clearRect(0, 0, SW_GOO_W, SW_H);
  const [H, ...rest] = balls, mid = tint[0].map((v, i) => v * 0.62 + tint[1][i] * 0.38);
  const fill = (x, y, r) => { const f = g.createLinearGradient(0, y - r, 0, y + r); f.addColorStop(0, css(tint[0])); f.addColorStop(0.5, css(mid)); f.addColorStop(1, css(tint[1])); return f; };
  for (const [x, y, r] of rest) {                 // the neck: waisted between the two
    const a = Math.atan2(y - H[1], x - H[0]), w = r * 0.8, nx = -Math.sin(a), ny = Math.cos(a), p = (k, s) => [H[0] + Math.cos(a) * k + nx * s, H[1] + Math.sin(a) * k + ny * s], D = Math.hypot(x - H[0], y - H[1]);
    g.fillStyle = css(mid); g.beginPath(); g.moveTo(...p(H[2] * 0.85, w)); g.quadraticCurveTo(...p((H[2] + D - r) / 2, w * 0.12), ...p(D - r * 0.75, w * 0.7));
    g.lineTo(...p(D - r * 0.75, -w * 0.7)); g.quadraticCurveTo(...p((H[2] + D - r) / 2, -w * 0.12), ...p(H[2] * 0.85, -w)); g.fill();
  }
  for (const [x, y, r] of balls) { g.fillStyle = fill(x, y, r); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  const [x, y, r] = orb, f = g.createLinearGradient(0, y - r, 0, y + r);
  f.addColorStop(0, css(tint[2])); f.addColorStop(0.5, css(tint[3])); f.addColorStop(1, css(tint[4]));
  g.fillStyle = f; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, 7); g.fill();
}

/* ---------------- motion ---------------- */
const swSpring = (o, k, to, dt, stiff, damp) => { const v = k + 'v'; o[v] = (o[v] || 0) + ((to - o[k]) * stiff - (o[v] || 0) * damp) * dt; o[k] += o[v] * dt; if (Math.abs(to - o[k]) < 0.0005 && Math.abs(o[v]) < 0.005) { o[k] = to; o[v] = 0; } };
const swTintOf = i => { const s = SW_TINTS[i % SW_TINTS.length]; return [...s.goo, ...s.orb].map(swHex); };
function swTargets(h) {
  const n = h.list.length;
  return h.list.map((x, i) => { const s = swSlot(i, h.idx, n); return { a: s.a, o: s.seen && i !== h.idx ? 1 : 0, seen: s.seen }; });
}
function swStep(dt) {                             // moves everything on by dt seconds (Infinity: to where it is going)
  const T = SW.to, jump = !Number.isFinite(dt);
  SW.items.forEach((it, i) => {
    const hov = SW.hover === i && T[i].o ? 1 : 0;
    if (jump) { it.a = T[i].a; it.o = T[i].o; it.h = hov; it.av = it.ov = it.hv = 0; return; }
    swSpring(it, 'a', T[i].a, dt, 190, 21); swSpring(it, 'o', T[i].o, dt, T[i].o ? 170 : 320, T[i].o ? 15 : 30); swSpring(it, 'h', hov, dt, 300, 22);
  });
  const ra = T[wingHud.idx].a;
  if (jump) { SW.ring.a = ra; SW.ring.av = 0; SW.ring.s = 1; SW.tint = swTintOf(SW.tintTo); return; }
  swSpring(SW.ring, 'a', ra, dt, 330, 27); swSpring(SW.ring, 's', 1, dt, 300, 19);
  const to = swTintOf(SW.tintTo), k = 1 - Math.exp(-dt * 13);
  SW.tint = SW.tint.map((c, i) => c.map((v, j) => v + (to[i][j] - v) * k));
}
function swPaint(now) {
  const el = SW.el, still = swStill(), t = still ? 0 : now / 1000, wob = (k, s) => (still ? 0 : Math.sin(t * s + k) * 0.9);
  const balls = [[SW_HUB.x, SW_HUB.y, SW_HUB.r + wob(0, 1.3)]];
  SW.items.forEach((it, i) => { if (it.o > 0.02) { const [x, y] = swAt(it.a, SW_R * (0.3 + 0.7 * it.o) + wob(i * 2, 1.7)); balls.push([x, y, Math.max(1, SW_BALL * Math.min(1.12, 0.25 + 0.75 * it.o) + it.h * 4)]); } });
  const [rx, ry] = swAt(SW.ring.a), scale = SW.k * Math.min(2, window.devicePixelRatio || 1);
  swGooPaint(balls, [rx, ry, (SW_RING - 17) * clamp(SW.ring.s, 0, 1.2)], SW.tint, t, scale);
  const ring = el.querySelector('.sw-ring');
  ring.style.transform = `translate(${(rx - 110).toFixed(2)}px, ${(ry - 110).toFixed(2)}px) scale(${clamp(SW.ring.s, 0.2, 1.2).toFixed(4)})`;
  const deg = (Math.atan2(ry - SW_HUB.y, rx - SW_HUB.x) * 180 / Math.PI).toFixed(2);
  ring.querySelectorAll('.sw-point').forEach(p => p.setAttribute('transform', `rotate(${deg})`));
  ring.querySelector('.sw-spin').setAttribute('transform', `rotate(${(still ? 200 : (t * 16) % 360).toFixed(2)})`);
  // the names ride on their balls
  const kids = el.querySelector('.wh-list').children;
  SW.items.forEach((it, i) => {
    const bt = kids[i], on = i === wingHud.idx, seen = SW.to[i].seen, [x, y] = on && seen ? swAt(it.a) : swAt(it.a, SW_R * (0.3 + 0.7 * Math.max(it.o, on ? 1 : 0)));
    bt.style.transform = `translate(${(x - 54).toFixed(2)}px, ${(y - 54).toFixed(2)}px) scale(${(on ? 1 : clamp(0.35 + 0.65 * it.o, 0.35, 1.06)).toFixed(3)})`;
    bt.style.opacity = on ? 1 : clamp(it.o * 1.6 - 0.5, 0, 1).toFixed(3);
    bt.style.visibility = seen ? 'visible' : 'hidden';
  });
}
function swFrame(now) {
  SW.raf = 0;
  const el = SW.el;
  if (!wingHud || !el || el.hidden || !swSkinOn) return;
  let dt = Math.min(0.05, (now - SW.last) / 1000 || 0.016);
  SW.last = now;
  while (dt > 0) { const s = Math.min(dt, 1 / 120); swStep(s); dt -= s; }
  swPaint(now);
  SW.raf = requestAnimationFrame(swFrame);
}

/* ---------------- dressing the card (asked by wingHudDraw) ---------------- */
const swSample = (el, w, h) => { const c = el.querySelector('.wh-side canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } };
function swUndress(el) {
  el.classList.remove('sw-arc');
  cancelAnimationFrame(SW.raf); SW.raf = 0;
  el.querySelectorAll('.sw-part').forEach(x => x.remove());
  if (swGoo.cv) swGoo.cv.remove();
  el.style.transform = ''; el.querySelector('p').style.fontSize = '';
  swSample(el, 400, 224);
  const l = el.querySelector('.wh-list'); l._of = null; l._sw = null; l.replaceChildren();
  SW.list = null;
}
function swDress(el) {
  swGooStart();
  el.classList.add('sw-arc');
  const part = (cls, html, before) => { const d = document.createElement('div'); d.className = 'sw-part ' + cls; d.innerHTML = html; if (before) el.prepend(d); else el.append(d); return d; };
  part('sw-bg', swBackdrop(), true);
  part('sw-plate', '<i></i>').setAttribute('aria-hidden', 'true');
  part('sw-ringbox', swRingSvg());
  for (const c of ['sw-title', 'sw-nm', 'sw-cap', 'sw-no', 'sw-mark']) part(c, '');
  el.querySelector('.sw-cap').innerHTML = '<b class="c1">Scroll to select</b><b class="c2">Shift for the next</b>';
  el.querySelector('.sw-mark').innerHTML = `<span>${swText('tg', 7, 96, 1.5)}</span><small>TYPEGEN</small>`;
  for (const c of ['.sw-title', '.sw-nm', '.sw-cap', '.sw-no', '.sw-mark']) el.querySelector(c).setAttribute('aria-hidden', 'true');      // (said by the list, the tabs and the card's own name already)
  const list = el.querySelector('.wh-list');
  if (!list._swHover) {
    list._swHover = true;
    list.addEventListener('pointerover', e => { const b = e.target.closest('button'); SW.hover = b ? [...list.children].indexOf(b) : -1; });
    list.addEventListener('pointerleave', () => { SW.hover = -1; });
  }
}
const swFit = () => Math.min(0.92, (innerWidth - 24) / SW_W, (innerHeight - BAR_H - 24) / SW_H);
function switchSkinDraw(el, h, fresh) {
  if (!swSkinOn) { if (el.classList.contains('sw-arc')) swUndress(el); return; }
  if (!el.classList.contains('sw-arc')) swDress(el);
  if (!swGoo.cv) swGooStart();
  if (swGoo.cv.parentNode !== el) el.querySelector('.sw-bg').after(swGoo.cv);
  SW.el = el; SW.k = Math.max(0.4, swFit());
  const dp = SW.k * (window.devicePixelRatio || 1);
  swSample(el, Math.round(176 * dp), Math.round(98 * dp));      // drawn at the size it is seen: scaled down on screen, its thin lines would break up
  el.style.transform = SW.k === 1 ? '' : `scale(${SW.k})`;
  const cur = h.list[h.idx], cats = h.cats || [], ci = Math.max(0, cats.findIndex(c => c[0] === h.key)), list = el.querySelector('.wh-list');
  if (list._sw !== h.list || !list.querySelector('.sw-face')) {      // the faces, once per list
    list._sw = h.list;
    h.list.forEach(([, name, , svg], i) => { const bt = list.children[i]; bt.innerHTML = swFace(name, svg); bt.setAttribute('aria-label', name); bt.title = ''; });
  }
  SW.to = swTargets(h); SW.tintTo = ci;
  const start = fresh || SW.list !== h.list || !SW.ring;
  if (start) {                                    // another list: its balls grow out of the hub, the ring opens on its choice
    SW.list = h.list; SW.hover = -1;
    SW.items = SW.to.map(x => ({ a: x.a * 0.8, o: 0.3 * x.o, h: 0 }));
    SW.ring = { a: SW.to[h.idx].a, s: 0.7 };
    if (fresh || !SW.tint) SW.tint = swTintOf(ci);
  }
  // words
  const label = (cats[ci] && cats[ci][1]) || h.title;
  el.querySelector('.sw-title').innerHTML = `<svg class="sw-box" viewBox="0 0 36 36"><g fill="none" stroke="currentColor" stroke-width="5.4">${SW_MARKS[ci % SW_MARKS.length]}</g></svg><div>${swText(label, 6.3, 236)}${swText('select', 6.3, 236)}</div>`;
  el.querySelector('.sw-nm').innerHTML = swText(cur[1], 5.6, 246);
  el.querySelector('.sw-no').innerHTML = swText(String(h.idx + 1), 5.2, 38);
  el.querySelector('.sw-plate i').innerHTML = cur[3] ? `<svg viewBox="0 0 32 32">${cur[3]}</svg>` : '';
  el.querySelector('.c1').style.visibility = h.list.length > 1 ? '' : 'hidden';
  el.querySelector('.c2').style.visibility = cats.length > 1 ? '' : 'hidden';
  const tp = el.querySelector('.sw-spin textPath'), words = (h.title + ' ✦ ' + cur[1] + ' ✦ ').toUpperCase();
  tp.textContent = words.repeat(Math.max(1, Math.ceil(74 / words.length)));
  const len = Math.round(2 * Math.PI * (SW_RING - 16.5));
  tp.setAttribute('textLength', len); tp.parentNode.setAttribute('textLength', len); tp.parentNode.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  const p = el.querySelector('p');
  p.style.fontSize = cur[2].length > 280 ? '9.5px' : cur[2].length > 190 ? '10.5px' : cur[2].length > 130 ? '11.5px' : '';
  if (swStill()) { cancelAnimationFrame(SW.raf); SW.raf = 0; swStep(Infinity); swPaint(0); return; }
  if (start) swPaint(performance.now());
  if (!SW.raf) { SW.last = performance.now(); SW.raf = requestAnimationFrame(swFrame); }
}
// the words of the keys: the black pill
const switchSkinKeys = () => (!swSkinOn ? null : wingHudPinned ? '<b>Esc to close</b><span>or tap Tab</span>' : '<b>Let Tab go to draw</b><span>click to keep it open</span>');
setTimeout(() => { if (swSkinOn && !swRegress) onIdle(() => { if (swSkinOn) swGooStart(); }); }, 2500);
