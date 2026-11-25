/* Typegen app: the pictures of the Modifier console (app-console.js), drawn in WebGL2: a modifier's card, after
   references/misc/modifier-card.webp (a see-through plastic cartridge: frosted shell that glows at its edges, the dark
   board and contacts seen through it, print on the front, a pressed-in thumb panel, its name sunk into the grip end), and
   the console's body (matte black, a bed and a slot per modifier). CON_GL.card(ctx, o) and CON_GL.deck(ctx, o) draw on a
   2D canvas; without WebGL2 both fall back to flat drawings. Shares one scope with the other app files. */

/* ---------------- the console's pictures ---------------- */
const CON_CARD = { h: 128, w: 96, pad: 0.66 };      // (css px; pad: half the drawn square, in card heights)
// a plastic per shelf of Add modifier: the shell, and the coloured ink printed on it
const CON_PLASTIC = {
  'Edges & depth': ['#ee0410', '#5a48ff'], 'Shadows': ['#6b7079', '#ff5436'], 'Glow & sheen': ['#f7a011', '#ff4a36'],
  'Fills': ['#1c46f2', '#ff5cc0'], 'Generate': ['#07b04c', '#eaff3d'], 'Deform': ['#e0127f', '#55e4ff'],
  'Surface': ['#7a2af0', '#79ffb4'], 'Colour & light': ['#a9cbe0', '#3f63ff'], 'Brush nodes': ['#06adad', '#ffb545'],
};
const conPlastic = shelf => CON_PLASTIC[shelf] || CON_PLASTIC['Brush nodes'];

/* ----- the print: white ink, sunk lettering and coloured ink, a channel each ----- */
const CON_PW = 256, CON_PH = 340, CON_FACE = 'Bahnschrift, "Segoe UI", system-ui, sans-serif', CON_SUNK = '"Non Bureau Extended", "Lama Sans Expanded", "Swiss 721 Black Extended", Bahnschrift, "Segoe UI", sans-serif';
function conPrint(o) {
  const c = document.createElement('canvas'); c.width = CON_PW; c.height = CON_PH;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, CON_PW, CON_PH);
  g.globalCompositeOperation = 'lighter';
  const fit = (t, face, size, max) => {
    g.font = face.replace('%', size);
    const w = g.measureText(t).width;
    if (w > max) size = size * max / w;
    g.font = face.replace('%', size);
    return size;
  };
  // coloured ink: the modifier's mark and its shelf
  g.strokeStyle = g.fillStyle = '#00f'; g.textBaseline = 'middle'; g.textAlign = 'left';
  if (o.icon) { g.save(); g.translate(34, 66); g.scale(2.7, 2.7); g.lineWidth = 1.7; g.lineJoin = g.lineCap = 'round'; conIcon(g, o.icon); g.restore(); }
  fit(o.shelf, `600 %px ${CON_FACE}`, 25, 132); g.fillText(o.shelf, 88, 90);
  // white ink: its name
  g.fillStyle = '#f00';
  const words = o.name.split(' '), two = o.name.length > 11 && words.length > 1, half = Math.ceil(words.length / 2);
  const lines = two ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [o.name];
  let size = two ? 33 : 46;
  for (const t of lines) size = Math.min(size, fit(t, `700 %px ${CON_FACE}`, size, 186));
  g.font = `700 ${size}px ${CON_FACE}`;
  lines.forEach((t, i) => g.fillText(t, 36, two ? 122 + i * size * 0.92 : 134));
  // sunk into the grip end: the name again, as wide as the grip allows
  g.fillStyle = '#0f0'; g.textAlign = 'center'; g.filter = 'blur(0.6px)';
  g.letterSpacing = '1.5px';
  lines.forEach((t, i) => {
    const up = t.toUpperCase();
    g.font = `800 ${two ? 23 : 31}px ${CON_SUNK}`;
    const k = Math.min(1, (two ? 178 : 190) / g.measureText(up).width);
    g.save(); g.translate(CON_PW / 2, two ? 290 + i * 22 : 300); g.scale(k, Math.max(k, Math.min(1, k * 1.25))); g.fillText(up, 0, 0); g.restore();
  });
  g.letterSpacing = '0px';
  g.filter = 'none';
  return c;
}
// an icon's SVG markup drawn on a canvas (paths, rects, circles of the app's 16 px icons)
function conIcon(g, svg) {
  const box = document.createElement('div'); box.innerHTML = '<svg>' + svg + '</svg>';
  for (const e of box.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon')) {
    const a = k => +e.getAttribute(k) || 0, t = e.tagName.toLowerCase(), p = new Path2D();
    if (t === 'path') p.addPath(new Path2D(e.getAttribute('d')));
    else if (t === 'rect') p.roundRect(a('x'), a('y'), a('width'), a('height'), a('rx'));
    else if (t === 'circle') p.arc(a('cx'), a('cy'), a('r'), 0, 7);
    else if (t === 'ellipse') p.ellipse(a('cx'), a('cy'), a('rx'), a('ry'), 0, 0, 7);
    else if (t === 'line') { p.moveTo(a('x1'), a('y1')); p.lineTo(a('x2'), a('y2')); }
    else { const n = (e.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number); for (let i = 0; i + 1 < n.length; i += 2) p.lineTo(n[i], n[i + 1]); if (t === 'polygon') p.closePath(); }
    const f = e.getAttribute('fill');
    if (f && f !== 'none') { g.save(); g.globalAlpha = +(e.getAttribute('fill-opacity') || 1); g.fill(p); g.restore(); }
    if (e.getAttribute('stroke') !== 'none') {
      g.save();
      const sw = a('stroke-width'), da = e.getAttribute('stroke-dasharray');
      if (sw) g.lineWidth = sw * 1.2;
      if (da) g.setLineDash(da.trim().split(/[\s,]+/).map(Number));
      g.stroke(p); g.restore();
    }
  }
}

/* ----- the shaders ----- */
const CON_NOISE = `
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float rbox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }
`;
const CON_VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p; gl_Position = vec4(p, 0., 1.); }`;
// units: the card's height is 1; its face looks at +z
const CON_CARD_FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform float uPad, uSeed, uOn, uGlow; uniform mat3 uR; uniform vec3 uCol, uInk; uniform sampler2D uT;
${CON_NOISE}
const float TH = .060;
float sq(float x){ return x * x; }
// the outline: wider at the grip end, shallow scallops down both sides, big round bottom corners, top corners cut
float outl(vec2 p){
  float t = (-.03 - p.y) / .064, w = .357 + .026 * smoothstep(.05, -.34, p.y);
  if (t > 0. && t < 4.) w -= .0075 * (.5 - .5 * cos(6.2832 * fract(t)));
  float r = p.y < 0. ? .112 : .008;
  vec2 q = vec2(abs(p.x) - w, abs(p.y) - .5 + .010 * sq(p.x / .38) * step(p.y, 0.)) + r;
  float d = min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r;
  d = max(d, (p.x + p.y - .857 + .026) * .7071);
  return max(d, (-p.x + p.y - .857 + .016) * .7071);
}
float map(vec3 p){
  float d = outl(p.xy);
  d += .005 * exp(-sq((p.z + .010) / .005));      // (the seam: the two halves of the shell meet)
  float t = (-.03 - p.y) / .064;                  // (below it the sides are cut into chunky ridges)
  if (t > 0. && t < 4. && p.z < -.004) d += .012 * smoothstep(.42, .62, fract(t)) * smoothstep(1., .9, fract(t)) * smoothstep(-.004, -.016, p.z);
  vec2 w = vec2(d, abs(p.z) - TH) + .016;
  return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - .016;
}
vec2 tuv(vec2 p){ return vec2(p.x / .7529 + .5, .5 - p.y); }
// the polished thumb panel, pressed into the textured face; the sunk name
float panel(vec2 p){ return rbox(p - vec2(.004, -.147), vec2(.327 + .02 * smoothstep(0., -.32, p.y), .171), .022); }
float relief(vec2 p){ return -.0045 * (1. - smoothstep(-.0035, .0035, panel(p))) - .0075 * texture(uT, tuv(p)).g; }
float soft(float d, float w){ return 1. - smoothstep(-w, w, d); }
// what is inside, through the frosted shell: 1 where the dark board is, its edges blurred by how far below the shell they lie
float board(vec2 q){
  float k = soft(rbox(q - vec2(.004, .083), vec2(.302, .250), .01), .020);
  k = max(k, soft(rbox(q - vec2(.030, -.10), vec2(.260, .104), .008), .014));
  k = max(k, soft(rbox(q - vec2(-.143, .385), vec2(.071, .072), .006), .016));
  k = max(k, soft(rbox(q - vec2(.040, .385), vec2(.071, .072), .006), .016));
  k = max(k, soft(rbox(q - vec2(.200, .385), vec2(.052, .072), .006), .016));
  // the two bars of light between the contacts reach down into the board
  k *= 1. - .62 * soft(rbox(q - vec2(-.052, .36), vec2(.013, .085), .008), .015) - .70 * soft(rbox(q - vec2(.130, .36), vec2(.012, .095), .008), .015);
  return k;
}
// hairlines worn into the polished panel
float hair(vec2 p){
  float s = 0.;
  for (int i = 0; i < 16; i++) {
    float k = float(i) + floor(uSeed * 97.) * 17.;
    vec2 a = vec2(hash(vec2(k, 1.7)) - .5, hash(vec2(k, 2.3)) - .5) * vec2(.60, .30) + vec2(0., -.147), d = normalize(vec2(hash(vec2(k, 3.1)) - .5, (hash(vec2(k, 4.9)) - .5) * .8));
    vec2 q = p - a;
    float l = .015 + .10 * sq(hash(vec2(k, 5.3))), t = dot(q, d), b = (hash(vec2(k, 6.1)) - .5) * .9;
    float w = abs(dot(q, vec2(-d.y, d.x)) - b * t * t / l);
    s += (1. - smoothstep(0., .0016, w)) * max(0., 1. - sq(t / l)) * (.25 + .75 * hash(vec2(k, 7.7)));
  }
  return s;
}
const mat2 ROT = mat2(.8, .6, -.6, .8);
float leather(vec2 v){ return noise(v) * .55 + noise(ROT * v * 2.1 + 3.) * .30 + noise(v * 4.3) * .15; }
void main(){
  vec3 ro = vec3(0., 0., 3.4), px = vec3(uv * uPad, 0.), rd = normalize(px - ro);
  ro = ro * uR; rd = rd * uR;      // (into the card's own frame: v * R is R's transpose)
  vec3 ir = 1. / rd, n1 = ir * ro, k = abs(ir) * vec3(.395, .515, TH + .005);
  float t0 = max(max(-n1.x - k.x, -n1.y - k.y), -n1.z - k.z), t1 = min(min(-n1.x + k.x, -n1.y + k.y), -n1.z + k.z);
  float t = t0, d = 1., hit = 0.;
  if (t0 < t1) for (int i = 0; i < 72; i++) { d = map(ro + rd * t); if (d < .0005) { hit = 1.; break; } t += d * .8; if (t > t1) break; }
  if (hit < .5) {
    // the plastic throws a little of its colour round it
    vec3 q = ro + rd * (-ro.z / rd.z);
    float g = outl(q.xy), a = exp(-max(g, 0.) * 22.) * .07 * uGlow * uOn * smoothstep(uPad, uPad * .8, max(abs(uv.x), abs(uv.y)) * uPad);
    o = vec4(pow(uCol, vec3(.45)) * a, a * .5); return;
  }
  vec3 p = ro + rd * t; vec2 e = vec2(.0012, -.0012);
  vec3 n = normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx)), n0 = n;
  float face = smoothstep(.72, .98, n.z);
  vec4 ink = texture(uT, tuv(p.xy)) * face;
  float pn = panel(p.xy), polish = soft(pn, .003) * face;
  // the moulded texture: a fine leather grain everywhere but on the panel and in the sunk letters
  vec2 gp = p.xy * 235. + uSeed * 7.;
  float gr = leather(gp) - .5, rough = face * (1. - .92 * polish) * (1. - .6 * ink.g);
  vec2 gg = vec2(leather(gp + vec2(.45, 0.)) - leather(gp - vec2(.45, 0.)), leather(gp + vec2(0., .45)) - leather(gp - vec2(0., .45)));
  float s = .0028; vec2 rg = vec2(relief(p.xy + vec2(s, 0.)) - relief(p.xy - vec2(s, 0.)), relief(p.xy + vec2(0., s)) - relief(p.xy - vec2(0., s))) / (2. * s);
  n = normalize(n - vec3(rg * .62 * face + gg * .24 * rough, 0.));
  float tex = dot(gg, vec2(.62, .78));      // (each grain lit on one side, shaded on the other)
  // --- what comes through the shell: the plastic's own colour and nothing else, lit from behind and from the right
  vec3 c = uCol, ri = refract(rd, n, .67);
  vec2 q = p.xy + ri.xy / max(abs(ri.z), .25) * .045 + gg * .0026 * rough;      // (the grain breaks up the edges of what is inside)
  float dE = max(-outl(p.xy), 0.), dQ = -outl(q), across = smoothstep(-.42, .40, p.x - .10 * p.y), low = smoothstep(.16, -.46, p.y);
  float lit = mix(.13, 1.02, low) * mix(.50, 1.20, across) + .42 * smoothstep(.24, .46, p.y) * mix(.05, .95, across);
  lit += .55 * smoothstep(.27, .36, p.x) + .16 * smoothstep(-.24, -.31, p.x) * smoothstep(-.28, -.40, p.y) - .05 * smoothstep(-.28, -.33, p.x) * smoothstep(-.3, 0., p.y);
  lit = max(lit, .02);
  // the frame in the grip end: lighter inside, dark soft walls round it, a paler block at the left
  float fr = rbox(q - vec2(.040, -.326), vec2(.290, .119), .010);
  lit *= mix(1., mix(.60, 1.10, soft(fr, .010)), smoothstep(-.17, -.23, p.y));
  lit *= 1. - .42 * exp(-sq((fr - .004) / .009)) * smoothstep(-.17, -.22, p.y);
  lit += .22 * soft(rbox(q - vec2(-.295, -.245), vec2(.026, .072), .008), .007);
  // the shell's own wall: a dark line just inside, then the edge, where light runs along the plastic and out
  lit *= 1. - .50 * exp(-sq((dQ - .034) / .011)) * mix(1., .35, across);
  float edge = exp(-dE / .0105), lip = exp(-sq((dE - .010) / .005));
  lit += edge * mix(.85, .40, across) + .80 * lip * mix(smoothstep(.1, -.5, p.y), 1., .22);
  float dark = board(q) * face;
  vec3 through = c * lit;
  vec3 deep = c * mix(.014, .125, across * across) * mix(.7, 1.3, low) + c * .04 * exp(-dE * 18.) + vec3(.0002);
  through = mix(through, deep, dark * .965);
  // posts: two pins at the left, one at the right and its spot of shadow
  for (int i = 0; i < 4; i++) {
    vec2 a = i == 0 ? vec2(-.291, .432) : i == 1 ? vec2(-.284, .374) : i == 2 ? vec2(.296, .420) : vec2(.287, .368);
    float r = i == 0 || i == 2 ? .0215 : .0150, h = length(q - a), dk = i == 2 ? .42 : i == 3 ? .55 : .86;
    through *= 1. - dk * (1. - smoothstep(r - (i == 3 ? .014 : .005), r + .002, h)) * face;
    if (i != 3) through += c * (i == 2 ? .20 : .16) * exp(-sq((h - r - .001) / .0026)) * face;
  }
  through *= 1. + (gr * .22 + tex * .42) * rough + (leather(p.xy * 420. + 9.) - .5) * .30 * polish * (1. - .55 * rough);
  // --- side walls: thick bright plastic, the seam a dark line
  float side = 1. - smoothstep(.25, .85, abs(n0.z));
  vec3 wall = c * (.30 + .55 * smoothstep(-.2, .9, dot(n0, normalize(vec3(.25, -.75, .3)))) + .40 * smoothstep(.035, .055, p.z));
  wall *= 1. - .75 * exp(-sq((p.z + .010) / .0045)); wall *= 1. - .30 * smoothstep(-.02, -.06, p.z);
  through = mix(through, wall, side);
  // --- what bounces off it: the grain catches a broad light from the right and lays a pale veil over the face; the
  // polished panel and the sunk letters do not, so they are deeper
  vec3 wn = uR * n, wp = uR * p, v = normalize(vec3(0., 0., 3.4) - wp);
  vec3 l1 = normalize(vec3(1.15, .10, .72) - wp), l2 = normalize(vec3(.25, 1.25, .55) - wp), l3 = normalize(vec3(-1.1, .5, .5) - wp);
  float h1 = max(dot(wn, normalize(l1 + v)), 0.), h2 = max(dot(wn, normalize(l2 + v)), 0.), h3 = max(dot(wn, normalize(l3 + v)), 0.);
  float fres = .04 + .96 * pow(1. - max(dot(wn, v), 0.), 5.);
  vec3 ghost = mix(c, vec3(1., .95, 1.14), .27);      // (a veil over see-through plastic is tinted by it)
  float bars = soft(abs(p.x + .052) - .014, .004) + soft(abs(p.x - .130) - .014, .004);
  float topLit = smoothstep(.43, .475, p.y) * smoothstep(.52, .49, p.y) * smoothstep(-.28, -.05, p.x) * (1. - .75 * bars);
  float veil = (pow(h1, 5.) * .62 * across * across * mix(.75, 1.25, low) + pow(h2, 14.) * .05 * across) * max(0., 1. + tex * 2.1 + gr * .9) * (1. - .75 * smoothstep(-.442, -.472, p.y));
  veil *= mix(1., .16, polish) * mix(1., .23, dark) * (1. - .30 * ink.g);
  vec3 col = through + ghost * veil * face + ghost * .20 * topLit * face * (1. + tex * 1.2);
  float gloss = (mix(.030, .10, polish) * pow(h1, 60.) + mix(.008, .04, polish) * pow(h2, 90.)) * across + .012 * pow(h3, 70.);
  col += vec3(gloss) * max(0., 1. + tex * 2.5 * rough) * face;
  // the rounded edge: a hard thin highlight at the right and along the top right cut, the lip glowing at the left and below
  float turn = smoothstep(.95, .75, n0.z) * smoothstep(.2, .5, n0.z);
  col += mix(vec3(1.), ghost, .25) * turn * (pow(h1, 24.) + pow(h2, 30.) * .55) + c * turn * .45 * smoothstep(.2, -.8, n0.x + n0.y);
  col += ghost * fres * .16 * (1. - face);
  // the panel's edge: a hairline
  float pe = exp(-sq(pn / .0022)) * face; col *= 1. - .35 * pe; col += c * pe * .20 + ghost * pe * .03;
  // the sunk name: its walls by the relief above, its upper left one in shadow; its floor a shade deeper
  col *= 1. - .74 * ink.g;
  col *= 1. - .55 * clamp(dot(rg, vec2(-.55, .83)), 0., 1.) * face * step(.02, ink.g + texture(uT, tuv(p.xy + vec2(.004, 0.))).g);
  col += ghost * hair(p.xy) * polish * mix(.018, .075, across);
  // print, on the surface: flat white, and an ink that lets a little through
  col = mix(col, uInk * (.95 + .5 * gr) + col * .15, smoothstep(.25, .7, ink.b) * .96);
  col = mix(col, vec3(.93, .94, .96) * (1. + gr * .22), smoothstep(.25, .7, ink.r) * .98);
  col = mix(vec3(dot(col, vec3(.3, .5, .2))), col, mix(.40, 1., uOn)) * mix(.22, 1., uOn);
  col = max(col, 0.); col = mix(col, 1. - exp(-col * 1.5), .85);
  o = vec4(pow(min(col, 1.), vec3(.4545)), 1.);
}`;
// units: css px, y down
const CON_DECK_FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec2 uSize; uniform vec4 uHead; uniform vec4 uBed; uniform float uN, uPitch;
${CON_NOISE}
float slot(vec2 p, float i){ return rbox(p - vec2(uBed.x + uBed.z * .5, uBed.y + i * uPitch + 8.), vec2(uBed.z * .5 - 2., 6.), 2.5); }
float bed(vec2 p, float i){ return rbox(p - vec2(uBed.x + uBed.z * .5, uBed.y + i * uPitch + uBed.w * .5 + 1.), vec2(uBed.z * .5 + 2., uBed.w * .5), 9.); }
float H(vec2 p){
  float d = rbox(p - uSize * .5, uSize * .5 - 1., 15.), h = 0.;
  h -= 5. * pow(clamp(1. + d / 6., 0., 1.), 2.2);
  h -= 2.2 * exp(-pow(d + 8.5, 2.));      // (a groove all round: the lid)
  float s = rbox(p - uHead.xy - uHead.zw * .5, uHead.zw * .5 + 4., 8.);
  h -= 3.5 * (1. - smoothstep(-2.5, 1.5, s));
  for (float i = 0.; i < uN; i++) {
    h -= 5. * (1. - smoothstep(-3., 1.5, bed(p, i)));
    h -= 8. * (1. - smoothstep(-1.5, .5, slot(p, i)));
    float y = p.y - (uBed.y + i * uPitch + 26.);      // (finger ribs at the left of each bed)
    if (p.x < uBed.x - 4. && p.x > 11. && y > 0. && y < 24.) h += .9 * (.5 + .5 * cos(y * 6.2832 / 4.));
  }
  return h;
}
void main(){
  vec2 p = vec2(uv.x * .5 + .5, .5 - uv.y * .5) * uSize;
  float d = rbox(p - uSize * .5, uSize * .5 - 1., 15.), a = 1. - smoothstep(-.7, .7, d), e = .7;
  vec2 g = vec2(H(p + vec2(e, 0.)) - H(p - vec2(e, 0.)), H(p + vec2(0., e)) - H(p - vec2(0., e))) / (2. * e);
  float gr = noise(p * 1.7) * .6 + noise(p * 3.1 + 7.) * .4;
  vec2 f = vec2(noise(p * 1.7 + vec2(.6, 0.)) - noise(p * 1.7 - vec2(.6, 0.)), noise(p * 1.7 + vec2(0., .6)) - noise(p * 1.7 - vec2(0., .6)));
  vec3 n = normalize(vec3(-g - f * .09, 1.));
  vec3 l1 = normalize(vec3(-.35, -.8, .62)), l2 = normalize(vec3(.8, .3, .5)), v = vec3(0., 0., 1.);
  float df = max(dot(n, l1), 0.), s1 = pow(max(dot(n, normalize(l1 + v)), 0.), 26.), s2 = pow(max(dot(n, normalize(l2 + v)), 0.), 34.);
  vec3 col = vec3(.0075, .0075, .0088) * (.35 + df * 1.1) + vec3(.9, .94, 1.) * (s1 * .05 + s2 * .03) * (.55 + .8 * gr);
  col += vec3(.006) * (1. - p.y / uSize.y);
  for (float i = 0.; i < uN; i++) {
    float b = bed(p, i), top = p.y - (uBed.y + i * uPitch);
    col *= mix(1., .42 + .5 * smoothstep(14., uBed.w, top), 1. - smoothstep(-2., 2., b));
    float s = slot(p, i); col = mix(col, vec3(.0006), 1. - smoothstep(-1.2, .6, s));
    col += vec3(.05, .055, .065) * exp(-pow((s - .8) / .8, 2.)) * smoothstep(2., 10., top);      // (light on the slot's lip)
    col *= 1. - .25 * exp(-max(b, 0.) * .35) * step(0., b);
  }
  float s = rbox(p - uHead.xy - uHead.zw * .5, uHead.zw * .5, 5.);
  col = mix(col, vec3(.0012, .0014, .002), 1. - smoothstep(-.6, .8, s));
  col = 1. - exp(-col * 2.1);
  o = vec4(pow(col, vec3(.4545)) * a, a);
}`;

/* ----- drawing ----- */
const conLin = hex => [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
const CON_GL = (() => {
  let gl = null, cv = null, tried = false;
  const progs = {}, prints = new Map();      // prints: key -> texture; the last few dozen (a baked card keeps its own picture)
  function start() {
    if (tried) return !!gl && !gl.isContextLost();
    tried = true;
    try {
      cv = document.createElement('canvas');
      gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
      if (!gl) return false;
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; });
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      for (const [name, frag] of [['card', CON_CARD_FRAG], ['deck', CON_DECK_FRAG]]) {
        const pr = gl.createProgram();
        for (const [type, src] of [[gl.VERTEX_SHADER, CON_VERT], [gl.FRAGMENT_SHADER, frag]]) {
          const s = gl.createShader(type);
          gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        }
        gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
        const u = {};
        for (let i = 0, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i < n; i++) { const nm = gl.getActiveUniform(pr, i).name; u[nm] = gl.getUniformLocation(pr, nm); }
        progs[name] = { pr, u };
      }
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    } catch (e) { console.warn('Modifier console: ' + e.message); gl = null; }
    return !!gl;
  }
  const size = (w, h) => { if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); } gl.viewport(0, cv.height - h, w, h); gl.disable(gl.BLEND); };
  const put = (ctx, w, h) => { const c = ctx.canvas; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(cv, 0, 0, w, h, 0, 0, c.width, c.height); };
  function printOf(o) {
    const key = o.name + '|' + o.shelf + '|' + (o.icon || ''), had = prints.get(key);
    if (had) { prints.delete(key); prints.set(key, had); return had; }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, conPrint(o));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    prints.set(key, tex);
    if (prints.size > 24) { const [k, old] = prints.entries().next().value; gl.deleteTexture(old); prints.delete(k); }
    return tex;
  }
  // o: { name, shelf, icon, seed, on, pose: { x, y, z } (turns, radians), glow, fast }; ctx's canvas is the drawn square
  function card(ctx, o) {
    const c = ctx.canvas, pl = conPlastic(o.shelf);
    if (!start()) return flatCard(ctx, o, pl);
    const w = c.width * (o.fast ? 1 : 2), { pr, u } = progs.card, { x = 0, y = 0, z = 0 } = o.pose || {};
    size(w, w); gl.useProgram(pr);
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    const R = [[cy * cz, -cy * sz, sy], [sx * sy * cz + cx * sz, -sx * sy * sz + cx * cz, -sx * cy], [-cx * sy * cz + sx * sz, cx * sy * sz + sx * cz, cx * cy]];      // (Rx · Ry · Rz)
    gl.uniformMatrix3fv(u.uR, false, [R[0][0], R[1][0], R[2][0], R[0][1], R[1][1], R[2][1], R[0][2], R[1][2], R[2][2]]);
    gl.uniform1f(u.uPad, CON_CARD.pad); gl.uniform1f(u.uSeed, o.seed || 0); gl.uniform1f(u.uOn, o.on === false ? 0 : 1); gl.uniform1f(u.uGlow, o.glow == null ? 1 : o.glow);
    gl.uniform3fv(u.uCol, conLin(pl[0])); gl.uniform3fv(u.uInk, conLin(pl[1]));
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, printOf(o)); gl.uniform1i(u.uT, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    put(ctx, w, w);
  }
  // o: { w, h (css px), head: [x, y, w, h], bed: [x, y, w, h], n, pitch }
  function deck(ctx, o) {
    const c = ctx.canvas;
    if (!start()) return flatDeck(ctx, o);
    const { pr, u } = progs.deck;
    size(c.width, c.height); gl.useProgram(pr);
    gl.uniform2f(u.uSize, o.w, o.h); gl.uniform4fv(u.uHead, o.head); gl.uniform4fv(u.uBed, o.bed); gl.uniform1f(u.uN, o.n); gl.uniform1f(u.uPitch, o.pitch);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    put(ctx, c.width, c.height);
  }
  function flatCard(ctx, o, pl) {
    const c = ctx.canvas, k = c.width / (2 * CON_CARD.pad), w = k * 0.75, x = (c.width - w) / 2, y = (c.height - k) / 2, r = [k * 0.02, k * 0.04, k * 0.09, k * 0.09];
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
    ctx.globalAlpha = o.on === false ? 0.4 : 1;
    ctx.fillStyle = pl[0]; ctx.beginPath(); ctx.roundRect(x, y, w, k, r); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x + w * 0.13, y + k * 0.09, w * 0.74, k * 0.62);
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = Math.max(1, k * 0.008); ctx.beginPath(); ctx.roundRect(x, y, w, k, r); ctx.stroke();
    const pr = conPrint(o), g = pr.getContext('2d'), d = g.getImageData(0, 0, pr.width, pr.height), ink = [1, 3, 5].map(i => parseInt(pl[1].slice(i, i + 2), 16));
    for (let i = 0; i < d.data.length; i += 4) {
      const R = d.data[i], S = d.data[i + 1], B = d.data[i + 2], white = R >= B && R >= S;
      d.data[i + 3] = Math.max(R, S * 0.7, B);
      for (let j = 0; j < 3; j++) d.data[i + j] = white ? 245 : B > S ? ink[j] : 0;
    }
    g.putImageData(d, 0, 0); ctx.drawImage(pr, x, y, w, k); ctx.globalAlpha = 1;
  }
  function flatDeck(ctx, o) {
    const k = ctx.canvas.width / o.w;
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, o.w, o.h);
    ctx.fillStyle = '#1b1c1f'; ctx.beginPath(); ctx.roundRect(0.5, 0.5, o.w - 1, o.h - 1, 15); ctx.fill(); ctx.strokeStyle = '#3a3c41'; ctx.stroke();
    ctx.fillStyle = '#050506'; ctx.beginPath(); ctx.roundRect(...o.head, 5); ctx.fill();
    for (let i = 0; i < o.n; i++) {
      const y = o.bed[1] + i * o.pitch;
      ctx.fillStyle = '#101113'; ctx.beginPath(); ctx.roundRect(o.bed[0] - 2, y + 1, o.bed[2] + 4, o.bed[3], 9); ctx.fill();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.roundRect(o.bed[0] + 2, y + 2, o.bed[2] - 4, 12, 2.5); ctx.fill();
    }
  }
  return { card, deck, ready: () => start() };
})();
