/* Typegen materials: turns flat ink (an alpha mask) into a lit, rounded object. Pure pixel maths, no DOM.
   1. The mask is inflated into a height map: every stroke becomes a round tube as tall as half its own width,
      so thick and thin strokes both dome across their whole width (no flat top with a bevelled rim).
   2. The slope of the height map is the surface normal.
   3. Each material lights that normal its own way: chrome mirrors a built-in sky and ground, liquid is
      clear water (see-through, a dark outline, dark mirror necks where drops join, sharp highlights), gel is jelly
      lit from inside with a glow, plastic is a flat colour with one sharp highlight,
      polycarbon is clear tinted hard plastic: see-through where thin, deeper in colour where thick, edges lit
      from inside (its alpha is below the ink's, so what is behind it shows through).
   Coordinates: x right, y down, z toward the viewer. */
(() => {
'use strict';

const sat = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// three box blurs: close to a Gaussian of the given sigma
function blur(src, w, h, sigma) {
  const r = Math.max(1, Math.round(sigma)), n = 2 * r + 1;
  let a = Float32Array.from(src), b = new Float32Array(w * h);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {                       // rows: a -> b
      const o = y * w; let s = 0;
      for (let x = -r; x <= r; x++) s += x >= 0 && x < w ? a[o + x] : 0;
      for (let x = 0; x < w; x++) { b[o + x] = s / n; s += (x + r + 1 < w ? a[o + x + r + 1] : 0) - (x - r >= 0 ? a[o + x - r] : 0); }
    }
    for (let x = 0; x < w; x++) {                       // columns: b -> a
      let s = 0;
      for (let y = -r; y <= r; y++) s += y >= 0 && y < h ? b[y * w + x] : 0;
      for (let y = 0; y < h; y++) { a[y * w + x] = s / n; s += (y + r + 1 < h ? b[(y + r + 1) * w + x] : 0) - (y - r >= 0 ? b[(y - r) * w + x] : 0); }
    }
  }
  return a;
}

// Separate pieces of ink (4-connected, alpha above half): a label per pixel, 0 outside.
function inkPieces(alpha, w, h) {
  const lab = new Int32Array(w * h), stack = new Int32Array(w * h);
  let next = 0;
  for (let s0 = 0; s0 < w * h; s0++) {
    if (lab[s0] || alpha[s0] <= 127) continue;
    lab[s0] = ++next; let top = 0; stack[top++] = s0;
    while (top) {
      const i = stack[--top], x = i % w;
      if (x > 0 && !lab[i - 1] && alpha[i - 1] > 127) { lab[i - 1] = next; stack[top++] = i - 1; }
      if (x < w - 1 && !lab[i + 1] && alpha[i + 1] > 127) { lab[i + 1] = next; stack[top++] = i + 1; }
      if (i >= w && !lab[i - w] && alpha[i - w] > 127) { lab[i - w] = next; stack[top++] = i - w; }
      if (i < w * (h - 1) && !lab[i + w] && alpha[i + w] > 127) { lab[i + w] = next; stack[top++] = i + w; }
    }
  }
  return lab;
}
// Liquid: ink that is close together pools into one body and sharp corners round off.
function pool(alpha, w, h, sigma) {
  const m = new Float32Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = alpha[i] / 255;
  if (!(sigma >= 0.75)) return m;
  const b = blur(m, w, h, sigma), e = Math.min(0.4, 0.2 / sigma);
  for (let i = 0; i < m.length; i++) m[i] = Math.max(m[i], smooth(0.46 - e, 0.46 + e, b[i]));     // ink is never lost, only bridged
  return m;
}

// Height in pixels. Solves laplacian(H) = -1 inside the ink with H = 0 outside (a soap film pushed up from below);
// sqrt(2H) of that is a circular arc across a stroke of any width. Solved coarse to fine so wide shapes settle fast.
function heightField(alpha, w, h, opts = {}) {
  const thr = opts.unit ? 0.5 : 127;
  const levels = [];
  let lw = w, lh = h, inside = new Uint8Array(w * h);
  for (let i = 0; i < inside.length; i++) inside[i] = alpha[i] > thr ? 1 : 0;
  levels.push({ w: lw, h: lh, inside });
  while (Math.min(lw, lh) > 12) {
    const cw = (lw + 1) >> 1, ch = (lh + 1) >> 1, c = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const x1 = Math.min(lw - 1, 2 * x + 1), y1 = Math.min(lh - 1, 2 * y + 1);
      c[y * cw + x] = inside[2 * y * lw + 2 * x] + inside[2 * y * lw + x1] + inside[y1 * lw + 2 * x] + inside[y1 * lw + x1] >= 2 ? 1 : 0;
    }
    levels.push({ w: cw, h: ch, inside: c });
    lw = cw; lh = ch; inside = c;
  }
  let H = null;
  for (let li = levels.length - 1; li >= 0; li--) {
    const L = levels[li], W = L.w, Hh = L.h, ins = L.inside, cur = new Float32Array(W * Hh);
    if (H) {                                            // start from the coarser answer (heights scale with pixel size squared)
      const C = levels[li + 1], cw = C.w, ch = C.h;
      for (let y = 0; y < Hh; y++) {
        const fy = Math.max(0, Math.min(ch - 1, (y - 0.5) / 2)), y0 = Math.floor(fy), y1 = Math.min(ch - 1, y0 + 1), ty = fy - y0;
        for (let x = 0; x < W; x++) {
          if (!ins[y * W + x]) continue;
          const fx = Math.max(0, Math.min(cw - 1, (x - 0.5) / 2)), x0 = Math.floor(fx), x1 = Math.min(cw - 1, x0 + 1), tx = fx - x0;
          cur[y * W + x] = 4 * ((H[y0 * cw + x0] * (1 - tx) + H[y0 * cw + x1] * tx) * (1 - ty) + (H[y1 * cw + x0] * (1 - tx) + H[y1 * cw + x1] * tx) * ty);
        }
      }
    }
    const iters = H ? (li === 0 ? 24 : 32) : 300, om = 1.55;
    for (let it = 0; it < iters; it++) {
      for (let colour = 0; colour < 2; colour++) {
        for (let y = 0; y < Hh; y++) {
          const o = y * W;
          for (let x = (y + colour) & 1; x < W; x += 2) {
            const i = o + x;
            if (!ins[i]) continue;
            const s = (x > 0 ? cur[i - 1] : 0) + (x < W - 1 ? cur[i + 1] : 0) + (y > 0 ? cur[i - W] : 0) + (y < Hh - 1 ? cur[i + W] : 0);
            cur[i] += om * ((s + 1) / 4 - cur[i]);
          }
        }
      }
    }
    H = cur;
  }
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = H[i] > 0 ? Math.sqrt(2 * H[i]) : 0;
  return out;
}

const hex = c => [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
const mix = (a, b, t) => a + (b - a) * t;

// What a mirror facing direction (rx, ry, rz) sees: a studio sky above a hard horizon, dark ground below it
// lightening toward the feet. This is what gives chrome its bands. A rough surface sees a blurred version of
// the same room: the horizon widens and everything pulls toward the room's average colour.
const ENV_MEAN = [0.52, 0.55, 0.60];
function environment(rx, ry, rz, lx, ly, rough, out) {
  const up = -ry + (1 - rough) * 0.05 * Math.sin(rx * 4 + 1.3) - 0.03;   // a slightly uneven horizon reads as a place, not a gradient
  let r, g, b;
  {
    const t = Math.pow(sat(up), 0.75);                              // sky: horizon white -> pale blue -> deep blue overhead
    if (t < 0.35) { const k = t / 0.35; r = mix(1.0, 0.66, k); g = mix(1.0, 0.78, k); b = mix(1.0, 0.93, k); }
    else { const k = (t - 0.35) / 0.65; r = mix(0.66, 0.13, k); g = mix(0.78, 0.20, k); b = mix(0.93, 0.36, k); }
  }
  const band = 0.035 + rough * 0.9;
  if (up < band) {
    const t = Math.pow(sat(-up), 0.6);                              // ground: near black just under the horizon, lighter toward the feet
    let gr, gg, gb;
    if (t < 0.5) { const k = t / 0.5; gr = mix(0.03, 0.33, k); gg = mix(0.03, 0.31, k); gb = mix(0.05, 0.31, k); }
    else { const k = (t - 0.5) / 0.5; gr = mix(0.33, 0.86, k); gg = mix(0.31, 0.83, k); gb = mix(0.31, 0.80, k); }
    const e = smooth(band, -band, up);                              // the horizon is a crisp line, not a pixel-hard one
    r = mix(r, gr, e); g = mix(g, gg, e); b = mix(b, gb, e);
  }
  const gain = 0.82 + 0.3 * (0.5 + 0.5 * (rx * lx + ry * ly));      // the side the light is on is brighter
  const back = smooth(-0.15, -0.95, rz) * (1 - rough);              // facing away from the viewer: the dark far side of the room,
  r = mix(r * gain, 0.05, back); g = mix(g * gain, 0.06, back); b = mix(b * gain, 0.09, back);   // which draws the object's edge
  const m = rough * rough * 0.85;
  out[0] = mix(r, ENV_MEAN[0], m); out[1] = mix(g, ENV_MEAN[1], m); out[2] = mix(b, ENV_MEAN[2], m);
}

// sRGB <-> linear light. All lighting is done in linear light and tone-mapped at the end.
const toLin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const LUT = new Uint8ClampedArray(4096);
for (let i = 0; i < 4096; i++) { const v = i / 4095; LUT[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); }
const toneMap = v => { v = v < 0 ? 0 : v; return v < 0.6 ? v : 0.6 + (v - 0.6) / (1 + (v - 0.6) * 2.2); };   // highlights roll off, mid-tones untouched

const PRESETS = {
  chrome:  { metal: 1, rough: 0.06, tint: '#dfe5ea' },
  plastic: { metal: 0, rough: 0.32, tint: '#ff3b6b' },
  liquid:  { metal: 0, rough: 0.05, tint: '#f4f6f8', refract: 0.6 },
  polycarbon: { metal: 0, rough: 0.07, tint: '#ff7a1c' },
  pencil:  { tint: '#e8380d', halo: '#ff9ff0', haloW: 0.45, line: 0.5, grain: 0.6 },
  gel:     { metal: 0, rough: 0.2, tint: '#1ed82a', glow: 0.5 },
  acrylic: { tint: '#86e01a' },
  bone:    { metal: 0, rough: 0.55, tint: '#d8d2c4' },
};

/* ----- Growth surfaces: part heights and creases (growth.js parts), glow, stipple ----- */
// Height of a part at distance d from its axis, t along it (0 root .. 1 tip), in px. Each kind tapers its own way.
function profileAt(pr, d, t) {
  const taper = pr.type === 'blade' ? 1 - t : pr.type === 'knob' ? 1 - t * 0.85 : pr.type === 'ridge' ? Math.sqrt(Math.max(0, 1 - t)) : 1;
  const hw = (pr.w / 2) * Math.max(0.05, taper);
  if (d >= hw) return 0;
  return pr.h * Math.sqrt(1 - (d / hw) * (d / hw)) * (pr.type === 'knob' ? 1 - 0.5 * t : pr.type === 'blade' ? 0.4 + 0.6 * (1 - t) : 1);
}
// The letter's soap-film height (scaled by `base`) with every part raised on it. Where two surfaces are about equally
// high (a seam: parts crossing, a part sunk into the letter) a narrow crease is carved. Heights in px, 0 outside the ink.
function heightWithParts(alpha, w, h, ppu, ops, opts = {}) {
  const base = heightField(alpha, w, h), k = opts.base ?? 0.3, n = w * h;
  const t1 = new Float32Array(n), t2 = new Float32Array(n);
  for (let i = 0; i < n; i++) t1[i] = base[i] * k;
  const put = (i, v) => { if (v > t1[i]) { t2[i] = t1[i]; t1[i] = v; } else if (v > t2[i]) t2[i] = v; };
  const seg = (pr, ax, ay, bx, by, t0, t1s) => {
    const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, pad = pr.w / 2 + 1;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - pad)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + pad));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - pad)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + pad));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      if (alpha[i] <= 127) continue;
      const px = x + 0.5, py = y + 0.5, u = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L2));
      const v = profileAt(pr, Math.hypot(px - ax - u * (bx - ax), py - ay - u * (by - ay)), t0 + (t1s - t0) * u);
      if (v > 0) put(i, v);
    }
  };
  for (const op of ops || []) {
    const pr = op.profile;
    if (!pr || pr.type === 'hole') continue;
    if (pr.along) seg(pr, pr.along[0], pr.along[1], pr.along[2], pr.along[3], 0, 1);
    else if (pr.line) {                                  // a band (the rim cord): the same tube all the way round
      const L = pr.line, m = L.length / 2;
      for (let j = 0; j < m; j++) { const q = (j + 1) % m; seg(pr, L[2 * j], L[2 * j + 1], L[2 * q], L[2 * q + 1], 0, 0); }
    }
  }
  const out = new Float32Array(n), det = opts.detail;
  for (let i = 0; i < n; i++) {
    if (alpha[i] <= 127) continue;
    const a = t1[i], b = t2[i];
    let v = a;
    if (b > 0) v -= 0.45 * b * Math.exp(-(((a - b) / (0.12 * a + 0.5)) ** 2));      // the crease along a seam
    if (det) {
      const x = i % w, y = (i / w) | 0, s = ppu * 0.06;
      if (det.pits) v -= det.pits * 0.18 * ppu * 0.05 * Math.max(0, vnoise(x / s, y / s) - 0.62) * 4;
      if (det.wrinkles) v += det.wrinkles * 0.02 * ppu * (vnoise(x / (s * 0.5), y / (s * 3)) - 0.5);
      if (det.scratches) v -= det.scratches * 0.03 * ppu * (vnoise(x / (s * 0.15), y / (s * 6)) > 0.93 ? 1 : 0);
    }
    out[i] = Math.max(0, v);
  }
  return out;
}
// how much margin (units) a render needs round the ink: the old materials 1.2 (Pencil's halo), more for glow and parts
function padFor(m, reach = 0) {
  const glow = m && m.type === 'gel' ? 0.75 * (0.5 + (m.glow ?? PRESETS.gel.glow)) : 0;
  return 1.2 + Math.max(0, reach) + glow;
}

// the lit picture turned into dots: ink where it is dark, nothing where it is light
function stippleOver(out, w, h, st) {
  const cell = 1 + Math.round((st.dot ?? 0.6) * 2), con = st.contrast ?? 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    if (out[o + 3] < 128) { out[o + 3] = 0; continue; }
    const L = (0.299 * out[o] + 0.587 * out[o + 1] + 0.114 * out[o + 2]) / 255;
    // (levels first: a pale material's light range is spread over the whole ink-to-paper range, so form reads in dots)
    const dark = Math.pow(sat((0.98 - L) / 0.5), 1 / Math.max(0.2, con));
    const ink = dark > hash(Math.floor(x / cell) + 0.37, Math.floor(y / cell) + 0.61);      // (white noise: no stripes)
    out[o] = out[o + 1] = out[o + 2] = 20; out[o + 3] = ink ? 255 : 0;
  }
  return out;
}

/* ----- Pencil: flat colour, a scribbled graphite line round the ink, and a halo round everything -----
   Not lit at all. From the ink mask and how far every pixel is from its edge:
     halo   the ink grown outward by `haloW` (in letter units), in the halo colour, small gaps between letters closed over
     fill   the ink itself, in the tint
     line   graphite along the ink's edge (`line` = how heavy) and a thinner one along the halo's edge
   `grain` is the paper: how much of the graphite is missing, and how ragged its edges are.
   The halo reaches `PENCIL_REACH` units past the ink at most; the image must have that much margin. */
const PENCIL_REACH = 1;

// distance to the nearest pixel where inside[i] === want (two chamfer passes; a few percent off true distance)
function distanceTo(inside, w, h, want) {
  const d = new Float32Array(w * h), A = 1, B = 1.4142, BIG = 1e9;
  for (let i = 0; i < d.length; i++) d[i] = inside[i] === want ? 0 : BIG;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = d[i];
    if (v === 0) continue;
    if (x > 0 && d[i - 1] + A < v) v = d[i - 1] + A;
    if (y > 0) {
      if (d[i - w] + A < v) v = d[i - w] + A;
      if (x > 0 && d[i - w - 1] + B < v) v = d[i - w - 1] + B;
      if (x < w - 1 && d[i - w + 1] + B < v) v = d[i - w + 1] + B;
    }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; let v = d[i];
    if (v === 0) continue;
    if (x < w - 1 && d[i + 1] + A < v) v = d[i + 1] + A;
    if (y < h - 1) {
      if (d[i + w] + A < v) v = d[i + w] + A;
      if (x < w - 1 && d[i + w + 1] + B < v) v = d[i + w + 1] + B;
      if (x > 0 && d[i + w - 1] + B < v) v = d[i + w - 1] + B;
    }
    d[i] = v;
  }
  return d;
}
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, y) {                                  // smooth random value in 0..1
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(ix, iy), hash(ix + 1, iy), ux), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), ux), uy);
}

function shadePencil(alpha, w, h, ppu, material) {
  const n = w * h, out = new Uint8ClampedArray(n * 4), preset = PRESETS.pencil;
  const inside = new Uint8Array(n);
  for (let i = 0; i < n; i++) inside[i] = alpha[i] > 127 ? 1 : 0;
  const dOut = distanceTo(inside, w, h, 1), dIn = distanceTo(inside, w, h, 0);       // px to the ink / px to the paper
  const fill = hex(material.tint || preset.tint).map(v => v * 255), halo = hex(material.halo || preset.halo).map(v => v * 255), lead = [26, 24, 28];
  const grain = sat(material.grain ?? preset.grain), heavy = sat(material.line ?? preset.line);
  const haloW = Math.min(PENCIL_REACH - 0.12, sat(material.haloW ?? preset.haloW)) * ppu;
  const lw = (0.035 + 0.11 * heavy) * ppu, rim = Math.min(Math.max(0.8, lw * 0.4), haloW * 0.22), soft = Math.max(0.75, 0.02 * ppu);   // half width of the ink line, of the halo line
  const tooth = Math.max(1.2, 0.045 * ppu);                     // one grain of paper, in pixels
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = i * 4;
      const sd = inside[i] ? -(dIn[i] - 0.5) : dOut[i] - 0.5;   // signed distance to the ink's edge, px (negative inside)
      const ux = x / ppu, uy = y / ppu;                         // letter units: the texture stays put when zooming
      // the hand: the edges wander a little, and the pencil presses harder in places
      const wander = (vnoise(ux * 2.3 + 7, uy * 2.3) - 0.5) * 0.12 * ppu * (0.4 + grain), press = 0.75 + 0.5 * vnoise(ux * 1.1 + 31, uy * 1.1 + 5);
      const edge = haloW + wander;                              // where the halo ends here
      let r = 0, g = 0, b = 0, a = 0;
      if (haloW > 0.5 && sd < edge + soft) { a = sat((edge + soft - sd) / (2 * soft)); r = halo[0]; g = halo[1]; b = halo[2]; }
      if (sd < soft) { const k = sat((soft - sd) / (2 * soft)); r = mix(r, fill[0], k); g = mix(g, fill[1], k); b = mix(b, fill[2], k); a = Math.max(a, k); }
      // graphite: full in the middle of the line, breaking up toward its sides and wherever the paper has a hollow
      const paper = vnoise(x / tooth, y / tooth) * 0.6 + hash(x, y) * 0.4;
      const pen = (dist, half) => {
        const t = 1 - Math.abs(dist) / (half * press);          // 1 on the line, 0 at its side
        if (t <= 0) return 0;
        return sat((t * 1.6 + 0.35 - paper * (0.5 + 1.1 * grain)) * 3) * (1 - 0.25 * grain * paper);
      };
      let k = pen(sd + wander * 0.25, lw);
      if (haloW > 0.5) k = Math.max(k, 0.8 * pen(sd - edge, rim));
      if (k > 0) { r = mix(r, lead[0], k); g = mix(g, lead[1], k); b = mix(b, lead[2], k); a = Math.max(a, k); }
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = Math.round(a * 255);
    }
  }
  return out;
}

/* ----- Acrylic: clear tinted acrylic cut into thick letters (the green glass type of poster lettering) -----
   Not a domed height map: a flat front face with a narrow bevel, and the letter pushed back away from the light,
   so its side walls show. The face is pale and see-through (what is behind shows, tinted); the walls and bevel hold
   the colour, bright where they face the light and deep where they don't; the back outline shows through the face.
   The walls reach `ACRYLIC_REACH` units past the ink at most (inside padFor's 1.2). */
const ACRYLIC_REACH = 0.42;
function shadeAcrylic(alpha, w, h, ppu, material) {
  const n = w * h, out = new Uint8ClampedArray(n * 4), tint = hex(material.tint || PRESETS.acrylic.tint);
  const inside = new Uint8Array(n);
  for (let i = 0; i < n; i++) inside[i] = alpha[i] > 127 ? 1 : 0;
  const dIn = distanceTo(inside, w, h, 0);                                       // px to the paper
  const sm = blur(Array.from(alpha, v => v / 255), w, h, Math.max(1, 0.025 * ppu));   // smooth mask: its slope is the edge's outward direction
  const ang = material.light ?? -0.8, lx = Math.cos(ang), ly = Math.sin(ang);    // toward the light, on the page
  const D = Math.max(2, Math.round((0.06 + 0.36 * sat(material.depth ?? 0.6)) * ppu)), ex = -lx, ey = -ly;   // the walls go away from the light
  const bev = Math.max(1.5, 0.05 * ppu), soft = Math.max(0.6, 0.008 * ppu);
  const tsat = tint.map(v => Math.pow(v, 1.15));                                 // the colour, a little deeper
  const deepC = tint.map(v => Math.pow(v, 2) * 0.32), pale = tint.map(v => mix(v, 1, 0.6)), lit = tint.map(v => mix(Math.pow(v, 0.6), 1, 0.25));
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : alpha[y * w + x] / 255; };
  const sAt = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : sm[y * w + x]; };
  const facing = (x, y) => {                                                     // how much the edge at (x, y) faces the light: -1..1
    const gx = sAt(x - 1, y) - sAt(x + 1, y), gy = sAt(x, y - 1) - sAt(x, y + 1), g = Math.hypot(gx, gy);
    return g > 1e-4 ? (gx * lx + gy * ly) / g : 0;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4;
    // the side wall behind this pixel: the nearest step back along the push that is inside the letter
    let wr = 0, wg = 0, wb = 0, wa = 0;
    for (let t = 1; t <= D; t++) {
      const v = at(x - ex * t, y - ey * t);
      if (v <= 0.5) continue;
      const qx = x - ex * t, qy = y - ey * t, f = facing(qx + ex * 1.5, qy + ey * 1.5), back = t / D;
      const c = f > 0 ? tint.map((v0, k) => mix(tsat[k], lit[k], f)) : tsat.map((v0, k) => mix(v0, deepC[k], -f * 0.65));
      const fade = 1 - 0.35 * back;                                                // the far end of the wall a little darker
      const front = 1 - smooth(1, 2.5 + 0.02 * ppu, t);                               // where the wall meets the face: a bright seam
      wr = mix(c[0] * fade, lit[0], front * 0.7); wg = mix(c[1] * fade, lit[1], front * 0.7); wb = mix(c[2] * fade, lit[2], front * 0.7); wa = 0.66 + 0.25 * Math.abs(f) + 0.1 * front;
      break;
    }
    // the back outline, seen through: an edge of the letter pushed all the way back
    const bx = x - ex * D, by = y - ey * D, bv = at(bx, by);
    if (bv > 0.5) {
      const edge = 1 - Math.min(at(bx + 1, by), at(bx - 1, by), at(bx, by + 1), at(bx, by - 1));
      if (edge > 0.4) { const k = 0.85; wr = mix(wr, tsat[0] * 0.55, k); wg = mix(wg, tsat[1] * 0.55, k); wb = mix(wb, tsat[2] * 0.55, k); wa = Math.max(wa, 0.8); }
    }
    const cov = alpha[i] / 255;
    let r = wr, g = wg, b = wb, a = wa * (1 - 0.6 * cov);                         // behind the face the wall is seen through the body: fainter
    // the front face over it
    if (cov > 0) {
      const d = dIn[i] - 0.5, f = facing(x, y), ux = x / ppu, uy = y / ppu;
      let fr, fg, fb, fa;
      if (d < bev) {                                                              // the bevel: lit like a wall, a white glint where it faces the light
        const c = f > 0 ? tint.map((v0, k) => mix(tsat[k], 1, f * 0.8)) : tsat.map((v0, k) => mix(v0, deepC[k], -f * 0.9));
        const glint = Math.pow(Math.max(0, f), 6) * smooth(bev, bev * 0.3, d);
        fr = mix(c[0], 1, glint); fg = mix(c[1], 1, glint); fb = mix(c[2], 1, glint); fa = 0.85 + 0.15 * glint;
      } else {                                                                    // the face: pale and clear, a faint sky sheen across it
        const sheen = 0.5 + 0.5 * Math.sin((ux * 0.7 - uy * 1.1) * 2.2 + 0.6 * vnoise(ux * 1.5, uy * 1.5));
        const inner = smooth(bev + 2 * soft + 0.012 * ppu, bev, d);              // a dark line just inside the bevel (the edge refracted)
        fr = mix(pale[0], 1, 0.25 * sheen); fg = mix(pale[1], 1, 0.25 * sheen); fb = mix(pale[2], 1, 0.25 * sheen);
        fr = mix(fr, deepC[0], inner * 0.7); fg = mix(fg, deepC[1], inner * 0.7); fb = mix(fb, deepC[2], inner * 0.7);
        fa = 0.22 + 0.1 * sheen + 0.35 * inner;
      }
      fa *= cov;
      const na = fa + a * (1 - fa);
      if (na > 0) { r = (fr * fa + r * a * (1 - fa)) / na; g = (fg * fa + g * a * (1 - fa)) / na; b = (fb * fa + b * a * (1 - fa)) / na; }
      a = na;
    }
    out[o] = Math.round(255 * sat(r)); out[o + 1] = Math.round(255 * sat(g)); out[o + 2] = Math.round(255 * sat(b)); out[o + 3] = Math.round(255 * sat(a));
  }
  return out;
}

// Physically based shading of the height map. One model for everything:
//   base colour (tint), metalness, roughness -> Cook-Torrance (GGX, Smith, Schlick fresnel) for the key light,
//   a roughness-blurred environment for reflections, hemisphere light for diffuse.
// Chrome and plastic are just settings of it. Liquid adds what a clear body does: ink pools together, light is
// absorbed with thickness and focused onto the side away from the light.
// extra (Growth): { heightOps: parts from growth.grow, in px of this raster; fromPaths: baked parts (paths with a `grow`
// tag, profiles in px of this raster); detail: { pits, wrinkles, scratches } }. Without extra, gel and bone, the old
// materials render exactly as before.
function shade(alpha, w, h, pxPerUnit, material, extra) {
  const n = w * h, type = material.type;
  let out;
  if (type === 'none' || !type) {
    out = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 17; out[i * 4 + 3] = alpha[i]; }
  } else if (type === 'pencil') out = shadePencil(alpha, w, h, pxPerUnit, material);
  else if (type === 'acrylic') out = shadeAcrylic(alpha, w, h, pxPerUnit, material);
  else out = shadeLit(alpha, w, h, pxPerUnit, material, extra);
  return material.stipple && material.stipple.on ? stippleOver(out, w, h, material.stipple) : out;
}
function shadeLit(alpha, w, h, pxPerUnit, material, extra) {
  const n = w * h, out = new Uint8ClampedArray(n * 4), type = material.type;
  const gel = type === 'gel', bone = type === 'bone';
  const liquid = type === 'liquid' || gel, poly = type === 'polycarbon', preset = PRESETS[type] || PRESETS.plastic;
  const metal = sat(material.metal ?? preset.metal), rough = Math.max(0.03, sat(material.rough ?? preset.rough));
  const ops = extra ? [...(extra.heightOps || []), ...(extra.fromPaths || []).map(p => ({ kind: p.grow.kind, profile: p.grow.profile }))] : null;
  let cover = null, height;
  // water is sized by its own strokes, not by the letter unit: small text and a big word pool, shade and bend alike
  // (Pw: px per "water unit", about 3.8 stroke half-widths; a bar of half-width r has a mean distance to its edge of r / 2)
  let Pw = pxPerUnit;
  if (type === 'liquid') {
    const ins0 = new Uint8Array(n); for (let i = 0; i < n; i++) ins0[i] = alpha[i] > 127 ? 1 : 0;
    const d0 = distanceTo(ins0, w, h, 0); let sum = 0, cnt = 0;
    for (let i = 0; i < n; i++) if (ins0[i]) { sum += d0[i]; cnt++; }
    if (cnt) Pw = Math.max(4, Math.min(4 * pxPerUnit, 7.6 * sum / cnt));
  }
  if (ops || gel || bone) {
    height = heightWithParts(alpha, w, h, pxPerUnit, ops || [], { base: ops && ops.length ? (bone ? 0.3 : 0.75) : 1, detail: extra && extra.detail });
    if (liquid) { cover = new Float32Array(n); for (let i = 0; i < n; i++) cover[i] = alpha[i] / 255; }
  } else if (liquid) { cover = pool(alpha, w, h, 0.15 * Pw); height = heightField(cover, w, h, { unit: true }); }
  else height = heightField(alpha, w, h);
  const water = liquid && !gel;
  let neck = null, dEdge = null;
  if (water) {                                                                         // where pooling joined ink: the necks between drops, inner corners
    neck = new Float32Array(n);
    // (only water added between two separate pieces of ink counts: the fillet pooling puts in a letter's own inner corner,
    // where its strokes meet, is not a neck and stays clear)
    const lab = inkPieces(alpha, w, h), R = Math.max(3, Math.ceil(0.4 * Pw)), DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.71, 0.71], [-0.71, 0.71], [0.71, -0.71], [-0.71, -0.71]];
    for (let i = 0; i < n; i++) {
      const b = cover[i] - alpha[i] / 255;
      if (b <= 0.05) continue;
      const x = i % w, y = (i / w) | 0;
      let first = 0, two = false;
      for (const [dx, dy] of DIRS) {
        for (let t = 1; t <= R; t++) {
          const qx = Math.round(x + dx * t), qy = Math.round(y + dy * t);
          if (qx < 0 || qy < 0 || qx >= w || qy >= h) break;
          const L = lab[qy * w + qx];
          if (!L) continue;
          if (!first) first = L; else if (L !== first) two = true;
          break;
        }
        if (two) break;
      }
      if (two) neck[i] = b;
    }
    neck = blur(neck, w, h, Math.max(1, 0.1 * Pw));
    const ins = new Uint8Array(n); for (let i = 0; i < n; i++) ins[i] = cover[i] > 0.5 ? 1 : 0;
    dEdge = distanceTo(ins, w, h, 0);
  }
  const film = water && !!material.film, filmK = 0.7, filmSpan = h / Pw;      // (filmSpan: the raster's height in units, for the drainage)
  const refAmt = water ? sat(material.refract ?? preset.refract ?? 0.6) : 0;
  const refDx = water ? new Float32Array(n) : null, refDy = water ? new Float32Array(n) : null, refCov = water ? new Float32Array(n) : null;
  height = blur(height, w, h, Math.max(1, pxPerUnit * (0.03 + 0.03 * (1 - rough))));   // takes the stair-steps off the pixel edge

  const tint = hex(material.tint || preset.tint).map(toLin);
  const k = mix(0.22, 1.25, sat(material.depth ?? 0.6));                               // how steep the form is
  const ang = material.light ?? -0.8, el = material.lightH ?? 50 * Math.PI / 180;      // (lightH: the light's height, radians; set from a picture's light, app-vision.js)
  const lx = Math.cos(ang) * Math.cos(el), ly = Math.sin(ang) * Math.cos(el), lz = Math.sin(el);
  const hl = Math.hypot(lx, ly, lz + 1), hx = lx / hl, hy = ly / hl, hz = (lz + 1) / hl;   // half vector (viewer straight on)
  const l2 = Math.hypot(lx, ly) || 1, sx = lx / l2, sy = ly / l2;
  const f0 = [mix(0.04, tint[0], metal), mix(0.04, tint[1], metal), mix(0.04, tint[2], metal)];
  const a2 = Math.pow(rough, 4), kd = (rough + 1) * (rough + 1) / 8;                   // GGX alpha squared, Smith k for direct light
  const env = [0, 0, 0], LIGHT = 3.0, thick = 0.55 * pxPerUnit;
  const fh = Math.pow(1 - hz, 5);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, a = liquid ? cover[i] * 255 : alpha[i];
      if (a <= 0) continue;
      const xl = x > 0 ? height[i - 1] : 0, xr = x < w - 1 ? height[i + 1] : 0, yu = y > 0 ? height[i - w] : 0, yd = y < h - 1 ? height[i + w] : 0;
      let nx = -(xr - xl) * 0.5 * k, ny = -(yd - yu) * 0.5 * k, nz = 1;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const ndl = Math.max(0, nx * lx + ny * ly + nz * lz), ndh = Math.max(0, nx * hx + ny * hy + nz * hz), ndv = Math.max(0.02, nz);
      const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;                  // the viewer's ray, mirrored
      // key light: Cook-Torrance
      const dd = ndh * ndh * (a2 - 1) + 1, D = a2 / (Math.PI * dd * dd);
      const G = (ndl / (ndl * (1 - kd) + kd)) * (ndv / (ndv * (1 - kd) + kd));
      const spec = Math.min(D * G / (4 * ndv * Math.max(ndl, 0.02)), 60) * ndl * LIGHT;
      // reflections: the room, blurred by roughness, weighted by fresnel at this angle
      environment(rx, ry, rz, sx, sy, rough, env);
      const fe = Math.pow(1 - ndv, 5) * (1 - rough * 0.6);
      const hgt = height[i], ao = bone ? 0.4 + 0.6 * sat(hgt / (0.22 * pxPerUnit))      // dried bone: deep creases go dark
        : 0.7 + 0.3 * sat(hgt / (0.18 * pxPerUnit));                                   // creases and edges sit a little darker
      const hemi = (0.5 + 0.5 * -ny) * 0.55 + 0.25;                                    // sky light from above, bounce from below
      const o = i * 4;
      if (water) {                                                                     // clear water (the droplet reference): the backdrop shows through;
        const P = Pw, al0 = a / 255, thickW = 0.55 * Pw;                                            // the edge, the necks and the highlights carry the form
        const d = dEdge[i] - 1 + cover[i];                                             // px to the water's edge (crisp, not the blurred height; the edge pixel's cover gives the part of a pixel)
        const toward = nx * sx + ny * sy, lit = sat(toward * 1.4), away = sat(-toward * 1.4);   // which side of the drop: facing the light or away
        const line = 1 - smooth(0.2, 1.1 + 0.006 * P + Math.min(1.2, 0.03 * P) * away, d);                 // a thin dark outline, heavier on the side away from the light
        const shade = 1 - smooth(0, (0.1 + 0.08 * away) * P, d);                       // grey toward the edge (the room seen at a glancing angle), deeper away from the light
        const ring = smooth(0.025 * P, 0.05 * P, d) * (1 - smooth(0.06 * P, 0.11 * P, d));   // a soft darker ring inside it (light bent out of the drop)
        const band = smooth(1.2, 2.4 + 0.006 * P, d) * (1 - smooth(Math.max(3.5, 0.022 * P), Math.max(4.5, 0.03 * P), d));   // the bright backdrop bent in just inside the edge
        const glint = Math.pow(lit, 2) * smooth(0.8, 1.8 + 0.006 * P, d) * (1 - smooth(0.025 * P, 0.055 * P, d));   // a crisp white glint along the lit rim
        const mir = smooth(0.08, 0.12, neck[i]);                                       // where drops join, the thick neck mirrors the dark room (a crisp edge)
        const hb = (c0, wd) => Math.max(0, 1 - Math.abs(hgt - c0 * P) / (wd * P)), streak = mir * Math.max(smooth(0.35, 0.8, hb(0.13, 0.03)), 0.7 * smooth(0.35, 0.8, hb(0.24, 0.02)));   // window light in the neck, following the surface
        const e = Math.pow((env[0] + env[1] + env[2]) / 3, 8);                         // (the room without its colour: only its brightest part survives)
        // thin film (a toggle): interference only tints what the surface reflects (the rim band, the glancing edge, highlights),
        // pastel, in broad bands; the film drains thinner toward the top. fm is 1 without it.
        let fm = [1, 1, 1];
        if (film) {
          const ux = x / P, uy = y / P;
          const nm = 330 + 260 * smooth(-0.3, 1.3, uy / filmSpan) + 150 * (vnoise(ux * 0.9 + 3, uy * 0.9) - 0.5) + 60 * (vnoise(ux * 2.4, uy * 2.4 + 9) - 0.5) + 60 * sat(hgt / thickW);
          const path = 2 * 1.33 * nm * Math.sqrt(1 - (1 - nz * nz) / (1.33 * 1.33));   // 2 n t cos(refracted angle)
          // each channel is a band of wavelengths, not one: the colours come out soft, as real films are
          const ch = [[610, 650, 690], [510, 545, 580], [430, 455, 480]].map(ls => ls.reduce((s, l) => s + 0.5 + 0.5 * Math.cos(2 * Math.PI * path / l), 0) / 3);
          const mean = (ch[0] + ch[1] + ch[2]) / 3;
          fm = ch.map(v => Math.max(0, 1 + filmK * 1.6 * (v - mean)));
        }
        let r = tint.map(v => mix(v, 1, 0.5)), al = 0.035;                              // (clear: only a breath of the room on the body)
        const over = (col, k) => { if (k <= 0) return; const na = k + al * (1 - k); for (let c = 0; c < 3; c++) r[c] = (col[c] * k + r[c] * al * (1 - k)) / na; al = na; };
        if (film) r = r.map((v, c) => v * mix(1, fm[c], 0.2));                       // (the faint reflection on the clear body)
        over(tint.map((v, c) => v * 0.3 * mix(1, fm[c], 0.25)), shade * shade * (0.45 + 0.25 * away));
        over(tint.map(v => v * 0.45), ring * (0.12 + 0.1 * away));
        over(tint.map((v, c) => mix(v, 1, 0.8) * fm[c]), band * (0.3 + 0.35 * lit));
        over(tint.map(v => v * (0.006 + 0.8 * e)), mir * 0.97);                       // the dark neck, the room's brightest part as streaks
        over(tint.map(v => mix(v, 1, 0.7)), streak * 0.75);
        over(tint.map(v => v * v * 0.04), line * (0.6 + 0.3 * away));
        over(fm.map(v => mix(1, v, 0.5)), glint);
        const sp = sat(spec * 0.7); over(fm.map(v => mix(1, v, 0.5)), sp);
        for (let c = 0; c < 3; c++) out[o + c] = LUT[Math.min(4095, (toneMap(r[c]) * 4095) | 0)];
        out[o + 3] = Math.round(255 * al0 * sat(al));
        // the backdrop seen through the dome: each pixel shows what lies a little toward the middle (a lens: magnified, bent at the rim)
        const bend = hgt * refAmt * 1.4 + refAmt * 0.1 * P * (1 - nz);
        refDx[i] = -nx * bend; refDy[i] = -ny * bend; refCov[i] = al0;
        continue;
      }
      for (let c = 0; c < 3; c++) {
        const F = f0[c] + (1 - f0[c]) * fe, Fl = f0[c] + (1 - f0[c]) * fh;
        let diffuse = (1 - metal) * tint[c] * (ndl * LIGHT / Math.PI + hemi) * ao;
        if (gel) {                                                                     // jelly: light scatters inside, so it glows from within
          const deep = sat(hgt / thick), toward = nx * sx + ny * sy, wrap = sat((ndl + 0.6) / 1.6);
          let body = Math.pow(tint[c], 1.7 - 0.9 * deep) * (0.35 + 0.9 * wrap) * (0.65 + 0.7 * deep);   // thin edges deep and saturated, the thick middle lit up
          body += Math.pow(Math.max(0, -toward), 1.2) * 0.45 * tint[c];                // light coming out on the far side
          diffuse = body;
        }
        if (poly) {                                                                    // clear body: colour by thickness (Beer-Lambert)
          const deep = sat(hgt / thick), toward = nx * sx + ny * sy;
          let body = Math.pow(tint[c], 0.9 + 1.3 * deep) * (0.85 + 0.35 * hemi);
          body += Math.pow(Math.max(0, -toward), 1.5) * 0.75 * Math.pow(tint[c], 0.5);     // light gathers on the side away from it (the bright core)
          body = mix(body, Math.pow(tint[c], 2.4) * 0.3, smooth(0.6, 0.12, nz) * 0.85);   // at the silhouette it bends the dark room in: a deep rim
          diffuse = body;
        }
        const lin = diffuse * (1 - F) + env[c] * env[c] * F * (metal > 0.5 ? 1.45 : gel ? 0.7 : 1.2) + spec * Fl;   // env colours are display values: squared ~ linear (gel: soft, half the mirror)
        out[o + c] = LUT[Math.min(4095, (toneMap(lin) * 4095) | 0)];
      }
      if (gel) out[o + 3] = Math.round(a * sat(Math.max(0.8 + 0.2 * sat(hgt / thick), spec * 0.5)));   // jelly: nearly solid, a touch see-through at thin edges
      else if (poly) {                                                                      // see-through: thin parts let more through; reflections are opaque
        const deep = sat(height[i] / thick), rim = smooth(0.6, 0.12, nz);
        const shine = sat(Math.max(spec * 0.35, (fe + 0.04) * 1.6));
        out[o + 3] = Math.round(a * sat(Math.max(0.6 + 0.3 * deep + 0.35 * rim, shine)));
      } else out[o + 3] = a;
    }
  }
  // water: where the canvas behind it is to be drawn bent (offsets in px of this raster; cover 0..1). See TGMaterial.refractOver
  if (water && refAmt > 0) out.refract = { dx: refDx, dy: refDy, cover: refCov, w, h };
  if (gel) {                                                                           // glow: the tint, soft, round the shape
    const g = sat(material.glow ?? preset.glow), m = new Float32Array(n);
    for (let i = 0; i < n; i++) m[i] = alpha[i] / 255;
    const b = blur(m, w, h, Math.max(1, 0.25 * pxPerUnit * (0.5 + g))), col = hex(material.tint || preset.tint);
    for (let i = 0; i < n; i++) {
      if (alpha[i] > 0) continue;
      const v = sat(b[i] * g * 1.6);
      if (v <= 0.004) continue;
      const o = i * 4;
      out[o] = Math.round(255 * col[0]); out[o + 1] = Math.round(255 * col[1]); out[o + 2] = Math.round(255 * col[2]); out[o + 3] = Math.round(255 * v);
    }
  }
  return out;
}

// The backdrop bent through a shaded liquid: src is the canvas behind the raster (RGBA, same size), resampled at the
// offsets of out.refract (bilinear, edges clamped), kept only where the water is. Returns new RGBA pixels to draw under it.
function refractOver(src, r) {
  const { dx, dy, cover, w, h } = r, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, cv = cover[i];
    if (cv <= 0) continue;
    let fx = x + dx[i], fy = y + dy[i];
    fx = fx < 0 ? 0 : fx > w - 1.001 ? w - 1.001 : fx; fy = fy < 0 ? 0 : fy > h - 1.001 ? h - 1.001 : fy;
    const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, a = (y0 * w + x0) * 4, b = a + 4, c = a + w * 4, d = c + 4, o = i * 4;
    for (let k = 0; k < 4; k++) out[o + k] = (src[a + k] * (1 - tx) + src[b + k] * tx) * (1 - ty) + (src[c + k] * (1 - tx) + src[d + k] * tx) * ty;
    out[o + 3] = Math.round(out[o + 3] * cv);
  }
  return out;
}

const TGMaterial = { shade, refractOver, heightField, heightWithParts, padFor, pool, blur, PRESETS, PENCIL_REACH };
if (typeof module !== 'undefined') module.exports = TGMaterial; else window.TGMaterial = TGMaterial;
})();
