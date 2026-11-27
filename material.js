/* Typegen materials: turns flat ink (an alpha mask) into a lit, rounded object. Pure pixel maths, no DOM.
   1. The mask is inflated into a height map: every stroke becomes a round tube as tall as half its own width,
      so thick and thin strokes both dome across their whole width (no flat top with a bevelled rim).
   2. The slope of the height map is the surface normal.
   3. Each material lights that normal its own way: chrome mirrors a built-in sky and ground, liquid is
      clear water (see-through, a dark outline, dark mirror necks where drops join, sharp highlights), gel is jelly
      lit from inside with a glow, plastic is a flat colour with one sharp highlight,
      polycarbon is clear tinted hard plastic: see-through where thin, deeper in colour where thick, edges lit
      from inside (its alpha is below the ink's, so what is behind it shows through).
   Coordinates: x right, y down, z toward the viewer.
   Written as a factory (TGMaterialFactory) so its source can also run in a worker (app-stack.js shades there). */
function TGMaterialFactory() {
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
  // real materials (shadeReal): each has its own surface; scale = texture size
  gold:     { metal: 1, rough: 0.14, tint: '#ffd27a', scale: 0.5 },
  brushed:  { metal: 1, rough: 0.32, tint: '#c9cdd2', scale: 0.5 },
  patina:   { metal: 1, rough: 0.28, tint: '#e8956b', scale: 0.5 },
  carpaint: { metal: 0, rough: 0.35, tint: '#b0101c', scale: 0.5 },
  marble:   { metal: 0, rough: 0.1, tint: '#f0ede7', scale: 0.5 },
  walnut:   { metal: 0, rough: 0.45, tint: '#7c4c2b', scale: 0.5 },
  jade:     { metal: 0, rough: 0.12, tint: '#3c9a62', scale: 0.5 },
  leather:  { metal: 0, rough: 0.55, tint: '#6b3b21', scale: 0.5 },
  concrete: { metal: 0, rough: 0.9, tint: '#a3a09a', scale: 0.5 },
  velvet:   { metal: 0, rough: 0.8, tint: '#8a1240', scale: 0.5 },
  graphite: { tint: '#26262a', gLook: 'study', tone: 1, fade: 0.6, weight: 11, edgeLine: 0.4, edgeSize: 3, vein: 0.85, veinSize: 6, paper: 0.42, paperSize: 1.5, smudge: 0.5, smudgeSize: 34, streak: 0.3, streakAngle: -38, wear: 0.2, paperSeed: 23 },
  tar:      { metal: 0, rough: 0.05, depth: 0.6, tint: '#0c0c0d', fibres: 0.5, strands: 0.6, drips: 0.5, splash: 0.4, web: 0.5, gravity: 0.25, texture: 0.6, seed: 0 },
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
  return 1.2 + Math.max(0, reach) + glow + (m && m.type === 'tar' ? TAR_REACH : 0);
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

/* ----- Graphite: the ink drawn in pencil on paper (the Grain modifier's graphite pattern, app-grain.js; not in the material lists) -----
   The material's colour where the graphite is heaviest; how much there is follows the ink:
     tone follows how thick the ink is there (a distance transform): thin strands, tips and edges carry less graphite;
     wide parts go paler inside past an edge line, except down their centre lines (veins);
     the paper's tooth breaks it up, more where it is light (graphite catches only the tops of the tooth);
     smudges vary the tone in broad patches, streaks draw the tooth out in one direction, edge wear frays the outline.
   Sizes are px at 100 % zoom (GRAPHITE_PX100 px to a unit, the app's Z100), so a look stays the same at any zoom.
   GRAPHITE: key -> [lo, hi, default]; GRAPHITE_LOOKS: ready-made sets (gLook names one, 'custom' once a setting moves). */
const GRAPHITE_PX100 = 30;
const GRAPHITE = {
  tone: [0, 1, 1], fade: [0, 1, 0.6], weight: [0.5, 60, 11], edgeLine: [0, 1, 0.4], edgeSize: [0.3, 20, 3], vein: [0, 1, 0.85], veinSize: [1, 60, 6],
  paper: [0, 1, 0.42], paperSize: [0.3, 12, 1.5], smudge: [0, 1, 0.5], smudgeSize: [4, 400, 34], streak: [0, 1, 0.3], streakAngle: [-90, 90, -38], wear: [0, 1, 0.2], paperSeed: [0, 9999, 23],
};
const GRAPHITE_LOOKS = {
  study: { name: 'Graphite study', tone: 1, fade: 0.6, weight: 11, edgeLine: 0.4, edgeSize: 3, vein: 0.85, veinSize: 6, paper: 0.42, paperSize: 1.5, smudge: 0.5, smudgeSize: 34, streak: 0.3, streakAngle: -38, wear: 0.2 },
  soft: { name: 'Soft 2B', tone: 0.97, fade: 0.42, weight: 5, edgeLine: 0.2, edgeSize: 3, vein: 0.3, veinSize: 7, paper: 0.42, paperSize: 1.4, smudge: 0.55, smudgeSize: 60, streak: 0.12, streakAngle: -38, wear: 0.25 },
  hard: { name: 'Hard H', tone: 0.72, fade: 0.72, weight: 9, edgeLine: 0.55, edgeSize: 1.5, vein: 0.5, veinSize: 4, paper: 0.75, paperSize: 0.9, smudge: 0.2, smudgeSize: 35, streak: 0.55, streakAngle: -30, wear: 0.5 },
  charcoal: { name: 'Charcoal', tone: 1, fade: 0.3, weight: 4, edgeLine: 0.1, edgeSize: 3, vein: 0.15, veinSize: 8, paper: 0.8, paperSize: 2.2, smudge: 0.6, smudgeSize: 30, streak: 0.15, streakAngle: -45, wear: 0.7 },
  faint: { name: 'Faint sketch', tone: 0.6, fade: 0.8, weight: 10, edgeLine: 0.5, edgeSize: 1.5, vein: 0.5, veinSize: 5, paper: 0.7, paperSize: 1, smudge: 0.3, smudgeSize: 50, streak: 0.4, streakAngle: -35, wear: 0.55 },
};
let GRAPHITE_NOISE = null;
function shadeGraphite(alpha, w, h, ppu, m) {
  const N = w * h, out = new Uint8ClampedArray(N * 4);
  const v = {};
  for (const k in GRAPHITE) { const [lo, hi, d] = GRAPHITE[k], x = +m[k]; v[k] = Number.isFinite(x) && m[k] !== null ? Math.max(lo, Math.min(hi, x)) : d; }
  const tint = hex(m.tint || PRESETS.graphite.tint).map(c => Math.round(c * 255));
  if (!GRAPHITE_NOISE) {      // one tile of value noise, 256 x 256, sampled with offsets per seed and layer of noise
    GRAPHITE_NOISE = new Float32Array(65536);
    let x = 2463534242;
    for (let i = 0; i < 65536; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; GRAPHITE_NOISE[i] = (x >>> 0) / 4294967296; }
  }
  const T = GRAPHITE_NOISE, sm = t => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = sm(x - ix), fy = sm(y - iy), a = ix & 255, b = (ix + 1) & 255, c = (iy & 255) << 8, d = ((iy + 1) & 255) << 8;
    const p = T[c + a] + (T[c + b] - T[c + a]) * fx, q = T[d + a] + (T[d + b] - T[d + a]) * fx;
    return p + (q - p) * fy;
  };
  // inside distance in px (two-pass chamfer, 1 / 1.414), from the half-covered edge
  const D = new Float32Array(N), BIG = 1e9;
  for (let i = 0; i < N; i++) D[i] = alpha[i] >= 128 ? BIG : 0;
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    if (!D[i]) continue;
    let d = D[i];
    d = x > 0 ? Math.min(d, D[i - 1] + 1) : Math.min(d, 1);
    if (y > 0) { d = Math.min(d, D[i - w] + 1); if (x > 0) d = Math.min(d, D[i - w - 1] + 1.414); if (x < w - 1) d = Math.min(d, D[i - w + 1] + 1.414); } else d = Math.min(d, 1);
    D[i] = d;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1, i = y * w + x; x >= 0; x--, i--) {
    if (!D[i]) continue;
    let d = D[i];
    d = x < w - 1 ? Math.min(d, D[i + 1] + 1) : Math.min(d, 1);
    if (y < h - 1) { d = Math.min(d, D[i + w] + 1); if (x < w - 1) d = Math.min(d, D[i + w + 1] + 1.414); if (x > 0) d = Math.min(d, D[i + w - 1] + 1.414); } else d = Math.min(d, 1);
    D[i] = d;
  }
  // the ink's local width: the deepest inside distance within `weight` round each pixel (a square max filter, two passes)
  const s = Math.max(0.05, ppu / GRAPHITE_PX100), full = Math.max(0.5, v.weight * s), R = Math.min(24, Math.ceil(full / 2)), M = new Float32Array(N), M2 = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    if (!alpha[i]) continue;
    let mx = 0;
    for (let k = Math.max(0, x - R), e = Math.min(w - 1, x + R); k <= e; k++) if (D[y * w + k] > mx) mx = D[y * w + k];
    M[i] = mx;
  }
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    if (!alpha[i]) continue;
    let mx = 0;
    for (let k = Math.max(0, y - R), e = Math.min(h - 1, y + R); k <= e; k++) if (M[k * w + x] > mx) mx = M[k * w + x];
    M2[i] = mx;
  }
  const lineW = Math.max(0.5, v.edgeSize * s), line = v.edgeLine;
  // veins: where the inside distance stands above its neighbourhood's mean, the ink's centre lines; the mean is a box over
  // vein spacing (an integral image)
  const vein = v.vein, VR = Math.max(1, Math.round(v.veinSize * s)), V = vein ? new Float32Array(N) : null;
  if (vein) {
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += D[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
      if (D[i] < 1.5) continue;
      const x0 = Math.max(0, x - VR), x1 = Math.min(w, x + VR + 1), y0 = Math.max(0, y - VR), y1 = Math.min(h, y + VR + 1);
      const mean = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const r = (D[i] - mean) / VR, z = Math.min(1, Math.max(0, (r - 0.12) / 0.25));      // (a ridge stands about VR / 2 above)
      V[i] = z * z * (3 - 2 * z);
    }
    // a vein is a band, not a hairline: spread over half the spacing (box blur, two passes) and lifted back to full
    const B = Math.max(1, Math.round(VR / 2)), T2 = new Float32Array(N);
    for (let y = 0; y < h; y++) { let acc = 0; for (let x = -B; x < w; x++) { if (x + B < w) acc += V[y * w + x + B]; if (x - B - 1 >= 0) acc -= V[y * w + x - B - 1]; if (x >= 0) T2[y * w + x] = acc / (2 * B + 1); } }
    for (let x = 0; x < w; x++) { let acc = 0; for (let y = -B; y < h; y++) { if (y + B < h) acc += T2[(y + B) * w + x]; if (y - B - 1 >= 0) acc -= T2[(y - B - 1) * w + x]; if (y >= 0) V[y * w + x] = Math.min(1, 2.6 * acc / (2 * B + 1)); } }
  }
  const tooth = Math.max(0.35, v.paperSize * s), blot = Math.max(2, v.smudgeSize * s), seed = Math.round(v.paperSeed);
  const sx = (seed * 37) % 256, sy = (seed * 91) % 256, ang = v.streakAngle * Math.PI / 180, ca = Math.cos(ang), sa = Math.sin(ang);
  const fade = v.fade, tone = v.tone, grain = v.paper, smudge = v.smudge, streak = v.streak, edge = v.wear, wear = 1.6 * s;
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    const a0 = alpha[i];
    if (!a0) continue;
    // how wide the ink is here (0 a hairline, 1 `weight` across): thin strands and tips carry less graphite
    const th = Math.min(1, (M2[i] + 0.5) * 2 / full);
    let t = tone * (1 - fade * Math.pow(1 - th, 1.4));
    if (line || vein) {
      // inside a wide part the tone eases off past the edge line (and further with veins: the webbing is pale)...
      const z = Math.min(1, Math.max(0, (D[i] - 1.5 * lineW) / (3 * lineW))), zz = z * z * (3 - 2 * z);      // (only wide parts: a strand stays solid)
      const pale = Math.min(0.85, line + 0.45 * vein) * zz;
      // ...except along its veins, which stay dark
      t *= 1 - pale * (vein ? 1 - vein * V[i] : 1);
    }
    if (smudge) {
      const mm = 0.65 * noise(x / blot + sx, y / blot + sy) + 0.35 * noise(x / (blot * 0.37) + sy, y / (blot * 0.37) + sx);
      t *= 1 - smudge * 0.8 * Math.max(0, mm - 0.3) / 0.7;
    }
    let n = 0.62 * noise(x / tooth + sx + 40, y / tooth + sy + 40) + 0.38 * noise(x / (tooth * 0.5) + sx + 90, y / (tooth * 0.5) + sy + 90);
    if (streak) {
      const u = (x * ca + y * sa) / (tooth * 7), q = (-x * sa + y * ca) / (tooth * 0.9);
      n += streak * (noise(u + sx + 150, q + sy + 150) - n) * 0.75;
    }
    // graphite catches on the tooth: a heavy tone fills it nearly solid, a light one only its tops
    n = Math.min(1, Math.max(0, (n - 0.5) * 1.45 + 0.5));
    let dep = t * (1 - grain * Math.pow(n, 0.5 + 2.4 * t));
    if (edge && D[i] < 3 * wear) {
      const r = noise(x / (tooth * 2.5) + sx + 200, y / (tooth * 2.5) + sy + 200);
      dep *= Math.min(1, Math.max(0, (D[i] + 0.5 - edge * 2.2 * wear * r) / wear));
    }
    const o = i * 4;
    out[o] = tint[0]; out[o + 1] = tint[1]; out[o + 2] = tint[2]; out[o + 3] = a0 * Math.max(0, Math.min(1, dep));
  }
  return out;
}

/* ----- Acrylic: clear tinted acrylic cut into thick letters (the green glass type of poster lettering) -----
   Not a domed height map: a flat front face with a narrow bevel, and the letter pushed back away from the light,
   so its side walls show (references/materials/acrylic-green-poster.webp).
   Two parts, like real glass:
     transmission  what is behind is multiplied by the glass colour (out.refract.mul, drawn by paintMat under the picture):
                   white behind turns acid lime, black type stays black, and glass stacked on glass deepens.
     reflection    the picture itself: faint sheen on the face, bright edge lines, walls in crisp facets of bright lime
                   and deep green (the inner faces reflected), the back outline as a bright line seen through the face.
   Without a backdrop (a thumbnail, a transparent export) the picture alone still reads as green glass.
   The walls reach `ACRYLIC_REACH` units past the ink at most (inside padFor's 1.2). */
const ACRYLIC_REACH = 0.86;
function shadeAcrylic(alpha, w, h, ppu, material) {
  const n = w * h, out = new Uint8ClampedArray(n * 4), tint = hex(material.tint || PRESETS.acrylic.tint);
  const inside = new Uint8Array(n);
  for (let i = 0; i < n; i++) inside[i] = alpha[i] > 127 ? 1 : 0;
  const dIn = distanceTo(inside, w, h, 0);                                       // px to the paper
  const sm = blur(Array.from(alpha, v => v / 255), w, h, Math.max(1, 0.025 * ppu));   // smooth mask: its slope is the edge's outward direction
  const ang = material.light ?? -0.8, lx = Math.cos(ang), ly = Math.sin(ang);    // toward the light, on the page
  const D = Math.max(2, Math.round((0.1 + 0.75 * sat(material.depth ?? 0.6)) * ppu)), ex = -lx, ey = -ly;   // the walls go away from the light
  const bev = Math.max(1.5, 0.045 * ppu);
  const neon = tint.map(v => Math.pow(v, 0.5)), body = tint.map(v => Math.pow(v, 0.85));   // the acid bright colour, the body colour
  const deepC = tint.map(v => Math.pow(v, 2.2) * 0.4), pale = tint.map(v => mix(Math.pow(v, 0.6), 1, 0.55));
  const mulFace = tint.map(v => mix(1, Math.pow(v, 0.55), 0.8)), mulWall = tint.map(v => Math.pow(v, 1.1));
  const tCov = new Float32Array(n), tMul = new Float32Array(n * 3), zero = new Float32Array(n);
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : alpha[y * w + x] / 255; };
  const sAt = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : sm[y * w + x]; };
  const facing = (x, y) => {                                                     // how much the edge at (x, y) faces the light: -1..1
    const gx = sAt(x - 1, y) - sAt(x + 1, y), gy = sAt(x, y - 1) - sAt(x, y + 1), g = Math.hypot(gx, gy);
    return g > 1e-4 ? (gx * lx + gy * ly) / g : 0;
  };
  const fract = v => v - Math.floor(v);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4, ux = x / ppu, uy = y / ppu;
    // the side wall behind this pixel: the nearest step back along the push that is inside the letter
    let wr = 0, wg = 0, wb = 0, wa = 0, wall = 0;
    for (let t = 1; t <= D; t++) {
      if (at(x - ex * t, y - ey * t) <= 0.5) continue;
      const qx = x - ex * t, qy = y - ey * t, f = facing(qx + ex * 1.5, qy + ey * 1.5), back = t / D;
      // crisp facets: the inner faces reflected in the wall, in bands across it (bright lime, the body colour, deep green)
      const k = fract(0.45 * f + 0.55 * back + 0.25 * vnoise(qx / ppu * 1.2, qy / ppu * 1.2));
      const brightB = smooth(0, 0.04, k) * (1 - smooth(0.36, 0.4, k)), darkB = smooth(0.6, 0.64, k) * (1 - smooth(0.82, 0.86, k));
      let c = body.map((v, j) => mix(v, neon[j], brightB * (0.55 + 0.45 * Math.max(0, f))));
      c = c.map((v, j) => mix(v, deepC[j], darkB * (0.55 + 0.35 * Math.max(0, -f))));
      const front = 1 - smooth(0.8, 2 + 0.012 * ppu, t);                         // where the wall meets the face: a bright seam
      c = c.map((v, j) => mix(v, mix(neon[j], 1, 0.5), front * 0.85));
      wr = c[0]; wg = c[1]; wb = c[2]; wa = 0.5 + 0.2 * brightB + 0.15 * darkB + 0.3 * front; wall = 1;
      break;
    }
    // the back outline, seen through: a bright line where the letter's far end is
    const bx = x - ex * D, by = y - ey * D;
    if (at(bx, by) > 0.5) {
      const edge = 1 - Math.min(at(bx + 1, by), at(bx - 1, by), at(bx, by + 1), at(bx, by - 1));
      if (edge > 0.4) { wr = mix(wr, neon[0], 0.85); wg = mix(wg, neon[1], 0.85); wb = mix(wb, neon[2], 0.85); wa = Math.max(wa, 0.75); wall = 1; }
    }
    const cov = alpha[i] / 255;
    let r = wr, g = wg, b = wb, a = wa * (1 - 0.8 * cov);                        // behind the face the wall is seen through the body: fainter
    if (cov > 0) {
      const d = dIn[i] - 1 + cov, f = facing(x, y);
      let fr, fg, fb, fa;
      if (d < bev) {                                                              // the bevel: a bright line all round, white where it faces the light
        const edgeLine = 1 - smooth(0, Math.max(1.2, 0.012 * ppu), d);
        let c = f > 0 ? neon.map(v => mix(v, 1, 0.75 * f)) : body.map((v, j) => mix(v, deepC[j], -f * 0.75));
        c = c.map(v => mix(v, 1, edgeLine * (0.45 + 0.4 * Math.max(0, f))));
        fr = c[0]; fg = c[1]; fb = c[2]; fa = 0.8 + 0.2 * edgeLine;
      } else {                                                                    // the face: clear, a faint sheen and long diagonal streaks of sky
        const sheen = 0.5 + 0.5 * Math.sin((ux * 0.7 - uy * 1.1) * 2.2 + 0.6 * vnoise(ux * 1.5, uy * 1.5));
        const streak = smooth(0.8, 0.98, Math.sin((ux * 1.3 + uy * 0.9) * 1.4 + 2.2 * vnoise(ux * 0.6 + 4, uy * 0.6))) * vnoise(ux * 0.9 + 11, uy * 0.9);
        const inner = smooth(bev + 1.5 + 0.01 * ppu, bev, d);                    // a deep line just inside the bevel (the edge refracted)
        fr = mix(pale[0], 1, 0.3 * sheen + 0.6 * streak); fg = mix(pale[1], 1, 0.3 * sheen + 0.6 * streak); fb = mix(pale[2], 1, 0.3 * sheen + 0.6 * streak);
        fr = mix(fr, deepC[0], inner * 0.75); fg = mix(fg, deepC[1], inner * 0.75); fb = mix(fb, deepC[2], inner * 0.75);
        fa = 0.1 + 0.06 * sheen + 0.22 * streak + 0.45 * inner;
      }
      fa *= cov;
      const na = fa + a * (1 - fa);
      if (na > 0) { r = (fr * fa + r * a * (1 - fa)) / na; g = (fg * fa + g * a * (1 - fa)) / na; b = (fb * fa + b * a * (1 - fa)) / na; }
      a = na;
    }
    out[o] = Math.round(255 * sat(r)); out[o + 1] = Math.round(255 * sat(g)); out[o + 2] = Math.round(255 * sat(b)); out[o + 3] = Math.round(255 * sat(a));
    // transmission: the face and the walls both tint what is behind them (a wall seen through the face: both)
    if (cov > 0 || wall) {
      tCov[i] = Math.max(cov, wall);
      for (let j = 0; j < 3; j++) tMul[i * 3 + j] = (cov > 0 ? mix(1, mulFace[j], cov) : 1) * (wall ? mix(1, mulWall[j], cov > 0 ? 0.5 : 1) : 1);
    }
  }
  out.refract = { dx: zero, dy: zero, cover: tCov, mul: tMul, w, h };
  return out;
}

/* ----- Tar: black glossy goo that strings, drips and spatters (references/tar/ink-web.png) -----
   Unlike the other materials it changes the shape before lighting it (tarShape), all in this raster's pixels, sized by
   the ink's own mean stroke width W (so a small word and a big one look alike):
     fibres   a thick stroke rebuilt as a bundle of tubes lying along it, parting and touching (the eyes between them)
     strands  from points on the edge, rays out across the paper; where one lands on ink within reach, a string is
              stretched between them: wide fillets where it leaves the ink, a thin neck in the middle, a little sag;
              now and then one has snapped and hangs as two stubs with a bead on each
     drips    from edges facing down, a run that narrows and ends in a bead, sometimes a drop below it
     spatter  drops thrown off the edge, a few in a line, smaller further out
   Everything is placed on a grid of cells measured in W, each cell with its own random numbers, so the goo stays put
   while the view zooms (W grows with the zoom, the cells with it). `seed` gives another arrangement.
   Threads hang under gravity: thread / settle, see the comment above them.
   tarShade lights it as black lacquer: near-black body, sharp white highlights on the tubes, the room mirrored at
   glancing angles. */
// a wide blur of a smooth field (a direction, where the bundles are) worked out on a smaller copy and scaled back up:
// the same result to the eye, a fraction of the time on a big canvas
function blurWide(src, w, h, sigma) {
  const k = Math.floor(sigma / 3);
  if (k < 2) return blur(src, w, h, sigma);
  const sw = Math.ceil(w / k), sh = Math.ceil(h / k), small = new Float32Array(sw * sh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) small[((y / k) | 0) * sw + ((x / k) | 0)] += src[y * w + x] / (k * k);
  const b = blur(small, sw, sh, sigma / k), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / k - 0.5)), y0 = fy | 0, y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / k - 0.5)), x0 = fx | 0, x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      out[y * w + x] = (b[y0 * sw + x0] * (1 - tx) + b[y0 * sw + x1] * tx) * (1 - ty) + (b[y1 * sw + x0] * (1 - tx) + b[y1 * sw + x1] * tx) * ty;
    }
  }
  return out;
}
const TAR_REACH = 0.9;                                  // units past the ink drips and spatter may need (padFor)
function tarShape(alpha, w, h, m) {
  const n = w * h, cover = new Float32Array(n);
  for (let i = 0; i < n; i++) cover[i] = alpha[i] / 255;
  const ins0 = new Uint8Array(n); let cnt = 0;
  for (let i = 0; i < n; i++) if (alpha[i] > 127) { ins0[i] = 1; cnt++; }
  if (!cnt) return { cover, W: 4, tubeH: null };
  const dIn0 = distanceTo(ins0, w, h, 0);
  let sum = 0; for (let i = 0; i < n; i++) if (ins0[i]) sum += dIn0[i];
  const W = Math.max(3, 4 * sum / cnt);                 // a bar of half-width r: mean distance r / 2, so W = 4 x mean
  const seed = (m.seed ?? 0) * 17.31 + 3.7;
  const rnd = (cx, cy, k) => hash(cx * 1.731 + k * 37.17 + seed, cy * 2.113 - k * 11.9 + seed * 0.37);
  const amt = (k, d) => sat(m[k] ?? PRESETS.tar[k] ?? d);
  const fibres = amt('fibres', 0.5), strands = amt('strands', 0.6), drips = amt('drips', 0.5), splash = amt('splash', 0.4), web = amt('web', 0.5);

  // pooling first: ink close together webs over (a membrane), sharp inner corners round off
  if (web > 0.02 && !(fibres > 0.02 && W >= 8)) {      // (with fibres the tubes web over each other later)
    const pooled = pool(alpha, w, h, web * 0.12 * W);
    for (let i = 0; i < n; i++) cover[i] = Math.max(cover[i], pooled[i]);
  }
  const disk = (cx, cy, r, v = 1) => {                  // anti-aliased disc, max into cover (v = 0: carve)
    if (r < 0.3) return;
    const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(w - 1, Math.ceil(cx + r + 1));
    const y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(h - 1, Math.ceil(cy + r + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = sat(r + 0.5 - Math.hypot(x - cx, y - cy));
      if (c > 0) { const i = y * w + x; cover[i] = Math.max(cover[i], c * v); }
    }
  };
  // a tube along a quadratic curve a -> c -> b, radius rad(t)
  const tube = (ax, ay, cx, cy, bx, by, rad, t0 = 0, t1 = 1) => {
    const len = Math.hypot(cx - ax, cy - ay) + Math.hypot(bx - cx, by - cy);
    const steps = Math.max(2, Math.ceil(len * (t1 - t0) / 0.6));
    for (let s = 0; s <= steps; s++) {
      const t = t0 + (t1 - t0) * s / steps, u = 1 - t;
      disk(u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by, rad(t));
    }
  };

  // the edge: normals from the slope of the softened ink
  const soft = blur(cover, w, h, Math.max(1, 0.06 * W));
  const ins = new Uint8Array(n); for (let i = 0; i < n; i++) ins[i] = cover[i] > 0.5 ? 1 : 0;
  const dIn = distanceTo(ins, w, h, 0);
  const normal = i => {
    const x = i % w, y = (i / w) | 0;
    const gx = (x < w - 1 ? soft[i + 1] : 0) - (x > 0 ? soft[i - 1] : 0), gy = (y < h - 1 ? soft[i + w] : 0) - (y > 0 ? soft[i - w] : 0);
    const l = Math.hypot(gx, gy) || 1; return [-gx / l, -gy / l];                 // outward
  };
  const halfAt = (x, y, nx, ny) => {                    // half the stroke's width here: walk inward while the distance grows
    let best = 0;
    for (let t = 0; t < 1.2 * W; t += 1) {
      const qx = Math.round(x - nx * t), qy = Math.round(y - ny * t);
      if (qx < 0 || qy < 0 || qx >= w || qy >= h || !ins[qy * w + qx]) break;
      const d = dIn[qy * w + qx]; if (d < best - 1) break; if (d > best) best = d;
    }
    return Math.max(1, best);
  };

  // fibres: a thick stroke rebuilt as a bundle of tubes lying along it (the reference's body). The stroke's direction
  // at every point comes from the slopes of its edges (structure tensor, blurred over half a stroke width, so the middle
  // of a thick stroke knows it too). Lines are traced along that direction from seeds spread across the ink, a new one
  // only where no other runs (evenly spaced streamlines, Jobard and Lefer); each is drawn as its own tube, drifting a
  // little sideways so tubes cross at shallow angles, thinner and thicker along its length, tapering at its ends, never
  // wider than the ink allows. Where tubes part, daylight eyes open between them; tubeH keeps each tube's own round top,
  // so a bundle reads as tubes even where they touch.
  const tubeH = new Float32Array(n), bundle = new Float32Array(n);     // (bundle: 1 where a thick stroke became tubes, for the lighting)
  if (fibres > 0.02 && W >= 8) {
    const sg = Math.max(1, 0.06 * W), bx = new Float32Array(n), by = new Float32Array(n), bxy = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, gx = soft[i + 1] - soft[i - 1], gy = soft[i + w] - soft[i - w];
      bx[i] = gx * gx; by[i] = gy * gy; bxy[i] = gx * gy;
    }
    const Txx = blurWide(bx, w, h, 0.45 * W), Tyy = blurWide(by, w, h, 0.45 * W), Txy = blurWide(bxy, w, h, 0.45 * W);
    const dirAt = (x, y) => {                          // along the stroke (unsigned), from the tensor at the nearest pixel
      const i = Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)));
      const th = 0.5 * Math.atan2(2 * Txy[i], Txx[i] - Tyy[i]) + Math.PI / 2;
      return [Math.cos(th), Math.sin(th)];
    };
    const inAt = (x, y) => { const qx = Math.round(x), qy = Math.round(y); return qx < 0 || qy < 0 || qx >= w || qy >= h ? 0 : dIn0[qy * w + qx]; };
    const sep = W * (0.38 - 0.22 * fibres), CS = Math.max(1, sep / 2), cw = Math.ceil(w / CS), chh = Math.ceil(h / CS), claim = new Uint8Array(cw * chh);
    const claimed = (x, y) => claim[Math.min(chh - 1, Math.max(0, Math.floor(y / CS))) * cw + Math.min(cw - 1, Math.max(0, Math.floor(x / CS)))];
    // half the stroke's width at every pixel of it, edge included: the largest distance to the paper nearby (a max filter)
    // (taken downhill from its middle line, pixel by pixel from the deepest, so it never leaks across a gap to another stroke)
    let dMax = 1; for (let i = 0; i < n; i++) if (dIn0[i] > dMax) dMax = dIn0[i];                 // (a loop: a spread of millions of pixels overflows the stack)
    const wide = Float32Array.from(dIn0), Q = 4, top = Math.ceil(dMax * Q) + 1, cntB = new Int32Array(top + 2);
    for (let i = 0; i < n; i++) if (alpha[i] > 0) cntB[Math.min(top, Math.floor(dIn0[i] * Q))]++;
    for (let b = top - 1; b >= 0; b--) cntB[b] += cntB[b + 1];                      // (a bucket sort by depth, deepest first: fast on a big canvas)
    const ordr = new Int32Array(cntB[0]), fill = cntB.slice();
    for (let i = 0; i < n; i++) if (alpha[i] > 0) { const b = Math.min(top, Math.floor(dIn0[i] * Q)); ordr[--fill[b]] = i; }
    for (const i of ordr) {
      const x = i % w, d = dIn0[i]; let v = wide[i];
      if (x > 0 && dIn0[i - 1] > d && wide[i - 1] > v) v = wide[i - 1];
      if (x < w - 1 && dIn0[i + 1] > d && wide[i + 1] > v) v = wide[i + 1];
      if (i >= w && dIn0[i - w] > d && wide[i - w] > v) v = wide[i - w];
      if (i < n - w && dIn0[i + w] > d && wide[i + w] > v) v = wide[i + w];
      wide[i] = v;
    }
    const thick = (x, y) => { const qx = Math.round(x), qy = Math.round(y); return qx >= 0 && qy >= 0 && qx < w && qy < h && wide[qy * w + qx] > 0.16 * W; };   // (room for a bundle; a thin stroke stays one tube)
    for (let i = 0; i < n; i++) bundle[i] = smooth(0.12 * W, 0.15 * W, wide[i]);
    const fib = new Float32Array(n), step = Math.max(1, 0.04 * W);
    const trace = (x0, y0, d0x, d0y) => {               // one way from the seed: points until the ink ends or the line turns hard
      const P = []; let x = x0, y = y0, px = d0x, py = d0y;
      for (let k = 0; k < 40 * W / step; k++) {
        let [dx, dy] = dirAt(x, y); if (dx * px + dy * py < 0) { dx = -dx; dy = -dy; }
        if (dx * px + dy * py < 0.7) break;             // (a corner: the next part of the letter is another bundle)
        x += dx * step; y += dy * step; px = dx; py = dy;
        if (inAt(x, y) < 0.8) break;
        P.push([x, y, dx, dy]);
      }
      return P;
    };
    const order = [];
    const SC = Math.max(1, sep * 0.7);
    for (let gy = 0; gy * SC < h; gy++) for (let gx = 0; gx * SC < w; gx++) order.push([gx, gy, rnd(gx, gy, 61)]);
    order.sort((a, b) => a[2] - b[2]);
    for (const [gx, gy] of order) {
      const sx = Math.min(w - 1, (gx + rnd(gx, gy, 62)) * SC), sy = Math.min(h - 1, (gy + rnd(gx, gy, 63)) * SC);
      if (inAt(sx, sy) < 1.5 || claimed(sx, sy) || !thick(sx, sy)) continue;
      const [d0x, d0y] = dirAt(sx, sy), back = trace(sx, sy, -d0x, -d0y).reverse(), fwd = trace(sx, sy, d0x, d0y);
      const P = [...back, [sx, sy, d0x, d0y], ...fwd];
      if (P.length < 3) continue;
      const len = P.length * step, r = k => rnd(gx, gy, 64 + k);
      const r0 = sep * (r(1) > 0.75 ? 0.8 + 0.3 * r(7) : 0.42 + 0.33 * r(6));                     // its own thickness: most leave daylight beside them, a few are thick
      const ends = Math.min(len * 0.35, W * (0.6 + 1.2 * r(2)));                     // how far it tapers at each end
      const wob = sep * 0.9 * (0.3 + r(3)), wl = W * (2 + 3 * r(4)), ph = 10 * r(5);
      let prevR = 0, last = null; const Q = [];
      for (let k = 0; k < P.length; k++) {
        const [x, y, dx, dy] = P[k], s = k * step;
        const cx = Math.floor(x / CS), cy = Math.floor(y / CS), cr = Math.ceil(0.6 * sep / CS);   // keep later seeds off it
        for (let qy = Math.max(0, cy - cr); qy <= Math.min(chh - 1, cy + cr); qy++) for (let qx = Math.max(0, cx - cr); qx <= Math.min(cw - 1, cx + cr); qx++) claim[qy * cw + qx] = 1;
        const wq = wide[Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))];
        const lim = Math.max(0, inAt(x, y) - 0.9 * r0) * smooth(0.2 * W, 0.45 * W, wq), off = Math.max(-lim, Math.min(lim, wob * (vnoise(s / wl + ph, ph) - 0.5) * 2));   // a slow drift sideways, never past the ink
        const ox = x - dy * off, oy = y + dx * off, room = inAt(ox, oy);
        const taper = smooth(0, 1, Math.min(s, len - s) / ends);
        const own = r0 * (0.75 + 0.5 * vnoise(s / (1.2 * W) + ph * 3, 1.7)), solo = 1 - smooth(0.2 * W, 0.45 * W, wq);   // (solo: a stroke with room for one tube, which fills it)
        const rr = Math.min(room, prevR + 0.3 * step + (k ? 0 : 1e9), mix(own, Math.max(own, room), solo) * (0.25 + 0.75 * taper));   // (grows no faster than a slope: no teeth)
        prevR = rr;
        Q.push([ox, oy, rr]);
      }
      // the radius and the line smoothed along the tube (the room in the ink is measured on whole pixels: unsmoothed,
      // the edge would step, and its highlight with it)
      const SW = Math.max(2, Math.round(0.08 * W / step));
      const Qs = Q.map((_, k) => { let sx2 = 0, sy2 = 0, sr = 0, c = 0; for (let j = Math.max(0, k - SW); j <= Math.min(Q.length - 1, k + SW); j++) { sx2 += Q[j][0]; sy2 += Q[j][1]; sr += Q[j][2]; c++; } return [sx2 / c, sy2 / c, Math.min(sr / c, Q[k][2] + 0.5)]; });
      for (let k = 0; k < Qs.length; k++) {
        const [ox, oy, rr] = Qs[k];
        if (rr < 0.4) { last = null; continue; }
        // a piece of tube from the last point to this one (a capsule whose radius runs from one to the other): its
        // cover and its own round top, exact between the points, so the surface has no ripples
        const [ax, ay, ar] = last || [ox, oy, rr], R = Math.max(ar, rr) + 1, sdx = ox - ax, sdy = oy - ay, sl = sdx * sdx + sdy * sdy || 1e-9;
        const x0 = Math.max(0, Math.floor(Math.min(ax, ox) - R)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, ox) + R)), y0 = Math.max(0, Math.floor(Math.min(ay, oy) - R)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, oy) + R));
        for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
          const t = Math.max(0, Math.min(1, ((xx - ax) * sdx + (yy - ay) * sdy) / sl)), q = ar + (rr - ar) * t;
          const d = Math.hypot(xx - ax - sdx * t, yy - ay - sdy * t), c = sat(q + 0.5 - d), j = yy * w + xx;
          if (c <= 0) continue;
          if (c > fib[j]) fib[j] = c;
          const hh = q * Math.max(0, 1 - (d / q) * (d / q));                        // the tube's own round top (meets the paper at a slope, not upright: no pixel stairs in the light)
          if (hh > tubeH[j]) tubeH[j] = hh;
        }
        last = [ox, oy, rr];
      }
    }
    // the bundle replaces the ink where it is thick; thin ink (no room for two tubes) stays as it was
    const near = blurWide(fib, w, h, Math.max(1, 0.35 * sep));                          // (ink no tube runs near stays as it was)
    for (let i = 0; i < n; i++) cover[i] = Math.max(fib[i], wide[i] > 0.135 * W && near[i] > 0.07 ? 0 : cover[i]);      // (kept or not, never half: the height of the ink is solved where it is over half)
    {                                                   // hairline gaps between tubes that nearly touch close up (a dark crease, never a white sliver); real eyes stay open
      const g = Math.max(1.5, 0.08 * W), inn = new Uint8Array(n); for (let i = 0; i < n; i++) inn[i] = cover[i] > 0.5 ? 1 : 0;
      const dOut = distanceTo(inn, w, h, 1), dil = new Uint8Array(n); for (let i = 0; i < n; i++) dil[i] = dOut[i] <= g ? 1 : 0;
      const dEr = distanceTo(dil, w, h, 0);
      for (let i = 0; i < n; i++) if (dil[i] && dEr[i] > g) cover[i] = 1;
      // inside the drawn ink a gap must be broad to stay open (an eye); a narrow seam down a stroke is closed
      const g2 = Math.max(2, 0.13 * W), dil2 = new Uint8Array(n); for (let i = 0; i < n; i++) dil2[i] = dOut[i] <= g2 ? 1 : 0;
      const dEr2 = distanceTo(dil2, w, h, 0);
      for (let i = 0; i < n; i++) if (alpha[i] > 127 && dil2[i] && dEr2[i] > g2) cover[i] = 1;
      // small enclosed holes fill (a white dot in goo reads as a fault); eyes, long and broad, stay
      const minA = (0.5 * W) ** 2, lab = new Int32Array(n), stk = new Int32Array(n);
      for (let s0 = 0; s0 < n; s0++) {
        if (lab[s0] || cover[s0] > 0.5) continue;
        let top = 0, edge = false; const got = []; lab[s0] = 1; stk[top++] = s0;
        while (top) {
          const i = stk[--top], x = i % w; got.push(i);
          if (x === 0 || x === w - 1 || i < w || i >= n - w) { edge = true; }
          if (x > 0 && !lab[i - 1] && cover[i - 1] <= 0.5) { lab[i - 1] = 1; stk[top++] = i - 1; }
          if (x < w - 1 && !lab[i + 1] && cover[i + 1] <= 0.5) { lab[i + 1] = 1; stk[top++] = i + 1; }
          if (i >= w && !lab[i - w] && cover[i - w] <= 0.5) { lab[i - w] = 1; stk[top++] = i - w; }
          if (i < n - w && !lab[i + w] && cover[i + w] <= 0.5) { lab[i + w] = 1; stk[top++] = i + w; }
        }
        if (!edge && got.length <= minA) for (const i of got) cover[i] = 1;
      }
    }
    if (web > 0.02) {                                   // tubes close together web over
      const a8 = new Uint8ClampedArray(n); for (let i = 0; i < n; i++) a8[i] = cover[i] * 255;
      const pooled = pool(a8, w, h, web * 0.035 * W);
      for (let i = 0; i < n; i++) cover[i] = Math.max(cover[i], pooled[i]);
    }
    const s2 = blur(cover, w, h, sg); soft.set(s2);
    for (let i = 0; i < n; i++) ins[i] = cover[i] > 0.5 ? 1 : 0;
    dIn.set(distanceTo(ins, w, h, 0));
  }

  // Threads under gravity (y down the page). A thread is a chain of points (Verlet: each point keeps its velocity as the
  // difference of its last two places, then every link is put back to its length, the heavier side moving less). Its
  // ends are held where they sit in the ink and it is given slack, so it hangs: a catenary when even, a V where a bead
  // weighs it down. The goo in a thin thread drains to its lowest point and gathers in a bead there; a long thin one
  // breaks up into beads on a string (Plateau-Rayleigh: beads about 9 thread radii apart); a snapped one hangs down
  // from where it is still held, a drop at its tip. Gravity 0: threads pulled taut, stubs sticking straight out.
  const G = sat(m.gravity ?? PRESETS.tar.gravity);
  function settle(P, inv, link, steps) {               // P: [x, y] per point, inv: 1 / mass (0: held), link: rest length per link
    const N = P.length, Q = P.map(p => [p[0], p[1]]), g = 0.35;
    for (let st = 0; st < steps; st++) {
      for (let i = 0; i < N; i++) {
        if (!inv[i]) continue;
        const p = P[i], vx = (p[0] - Q[i][0]) * 0.9, vy = (p[1] - Q[i][1]) * 0.9;
        Q[i][0] = p[0]; Q[i][1] = p[1]; p[0] += vx; p[1] += vy + g;
      }
      for (let it = 0; it < 6; it++) for (let i = 0; i < N - 1; i++) {
        const a = P[i], b = P[i + 1], wa = inv[i], wb = inv[i + 1], ws = wa + wb;
        if (!ws) continue;
        const ddx = b[0] - a[0], ddy = b[1] - a[1], d = Math.hypot(ddx, ddy) || 1e-6, k = (d - link[i]) / (d * ws);
        a[0] += ddx * k * wa; a[1] += ddy * k * wa; b[0] -= ddx * k * wb; b[1] -= ddy * k * wb;
      }
    }
  }
  function polyTube(P, R) {                             // disks along a polyline, radius R[i] at point i
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, ay] = P[i], [bx, by] = P[i + 1], L = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.ceil(L / 0.6));
      for (let j = 0; j < k; j++) { const t = j / k; disk(ax + (bx - ax) * t, ay + (by - ay) * t, mix(R[i], R[i + 1], t)); }
    }
    const l = P.length - 1; disk(P[l][0], P[l][1], R[l]);
  }
  function thread(ax, ay, bx, by, len, e, fl, mw, base, snap, r) {
    const N = Math.max(8, Math.min(40, Math.round(len / Math.max(2, 1.5 * mw)))), d = Math.hypot(bx - ax, by - ay) || 1;
    const ux = (bx - ax) / d, uy = (by - ay) / d, thin = sat(1 - mw / (0.08 * W));
    if (snap) {                                                                      // two stubs, each hanging from its own end
      for (const [px, py, sx, sy, k] of [[ax, ay, ux, uy, 0.3 + 0.15 * r(19)], [bx, by, -ux, -uy, 0.3 + 0.15 * r(20)]]) {
        const n = Math.max(5, Math.round(N * k)), L = len * k, bead = Math.max(mw * 1.6, 0.045 * W) * (1 + 0.6 * G);
        const P = [], inv = [], R = [];
        for (let i = 0; i < n; i++) {
          const q = L * i / (n - 1); P.push([px + sx * q, py + sy * q]); R.push(base(q));
          inv.push(q < 0.9 * e ? 0 : 1 / (base(q) ** 2 + (i === n - 1 ? 3 * bead * bead : 0)));      // the drop at the tip is the weight
        }
        R[n - 1] = Math.max(R[n - 1], bead * 0.5);
        if (G > 0.01) settle(P, inv, P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1]) * (1 + 0.25 * G)), Math.round(60 + 140 * G));
        polyTube(P, R);
        const t = P[n - 1], q = P[n - 2], tx = t[0] - q[0], ty = t[1] - q[1], tl = Math.hypot(tx, ty) || 1;
        disk(t[0] + tx / tl * bead * 0.6, t[1] + ty / tl * bead * 0.6, bead);
      }
      return;
    }
    const S = Array.from({ length: N }, (_, i) => len * i / (N - 1));               // arc length of each point at rest
    const R = S.map(q => base(Math.min(q, len - q)));
    const held = S.map(q => Math.min(q, len - q) < 0.9 * e);                         // the part inside the ink stays put
    // slack: a thin thread has drained and stretched, so it hangs more; a thick string is nearly taut
    const slack = G * (0.003 + 0.045 * thin * thin + 0.015 * Math.min(1, d / (6 * W))) * (0.6 + 0.8 * r(21));
    const sag = d * Math.sqrt(1.5 * slack) * 0.5;                                    // start from a parabola of about that length
    const P = S.map((q, i) => { const t = i / (N - 1); return [ax + ux * d * t, ay + uy * d * t + (held[i] ? 0 : 4 * sag * t * (1 - t))]; });
    const link = new Array(N - 1).fill(d * (1 + slack) / (N - 1));
    const inv = R.map((rr, i) => (held[i] ? 0 : 1 / (rr * rr)));
    if (G > 0.01) {
      settle(P, inv, link, 70);
      if (thin > 0.3 && d > 1.5 * W) {
        // the goo drains to the lowest free point and gathers there; its weight pulls the thread into a V
        let lo = -1; for (let i = 0; i < N; i++) if (!held[i] && (lo < 0 || P[i][1] > P[lo][1])) lo = i;
        if (S[lo] > 0.3 * len && S[lo] < 0.7 * len && r(22) < 0.3 + 0.5 * G) {
          const rb = mw * (1.2 + 1.8 * G * thin * r(28));
          for (let i = 0; i < N; i++) if (!held[i]) { R[i] = Math.max(R[i], rb * Math.exp(-(((S[i] - S[lo]) / (1.6 * rb)) ** 2))); inv[i] = 1 / (R[i] * R[i]); }
          settle(P, inv, link, 50);
        }
        // a long thin thread breaks up into beads on a string
        if (mw < 0.035 * W && d > 3 * W && r(23) < 0.7 * G) {
          const lam = 9 * mw * (0.8 + 0.4 * r(24)), edge = 0.9 * e + fl;
          for (let q = edge + lam * r(25), j = 0; q < len - edge; q += lam * (0.8 + 0.4 * hash(j, r(26))), j++) {
            const u = q / len * (N - 1), i = Math.min(N - 2, Math.floor(u)), f = u - i;
            const big = hash(j * 1.3, r(27)) < 0.6;
            disk(mix(P[i][0], P[i + 1][0], f), mix(P[i][1], P[i + 1][1], f) + 0.3 * mw, mw * (big ? 1.9 + 0.8 * G : 1.3));   // (hanging a little below the thread)
          }
        }
      }
    }
    polyTube(P, R);
  }
  // anchors on the edge: one per cell of the grid (the edge pixel nearest the cell's own random point)
  const edges = [], C2 = 0.42 * W, gw2 = Math.ceil(w / C2), best = new Map();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!ins[i] || (ins[i - 1] && ins[i + 1] && ins[i - w] && ins[i + w])) continue;
    const cx = Math.floor(x / C2), cy = Math.floor(y / C2), key = cy * gw2 + cx;
    const d = Math.hypot(x - (cx + rnd(cx, cy, 7)) * C2, y - (cy + rnd(cx, cy, 8)) * C2), b = best.get(key);
    if (!b || d < b.d) best.set(key, { i, d, cx, cy });
  }
  for (const b of best.values()) edges.push(b);
  const inkAt = (x, y) => { const qx = Math.round(x), qy = Math.round(y); return qx >= 0 && qy >= 0 && qx < w && qy < h && ins[qy * w + qx]; };
  const adds = [];                                      // drawn after all rays are cast, so strings never land on strings

  for (const { i, cx, cy } of edges) {
    const x = i % w, y = (i / w) | 0, [nx, ny] = normal(i), hw = halfAt(x, y, nx, ny);
    const r = k => rnd(cx, cy, k);
    // strands
    for (let ray = 0; ray < 2; ray++) if (r(10 + ray * 100) < strands * (ray ? 0.45 : 0.8)) {
      const r = k => rnd(cx, cy, k + ray * 100);
      // mostly at a shallow angle to the stroke, so strings run along the flow and cross it slowly (the reference's
      // long threads); some straight across, the short webs between strokes side by side
      const along = r(11) < 0.85, a = (along ? 0.75 + 0.6 * r(9) : (r(9) - 0.5) * 0.8) * (r(8) < 0.5 ? -1 : 1);
      const ca = Math.cos(a), sa = Math.sin(a), dx = nx * ca - ny * sa, dy = nx * sa + ny * ca;
      const maxL = W * (1.5 + (along ? 9 : 4) * strands * r(12));
      let hit = 0;
      for (let t = 2; t < maxL; t += 1) if (inkAt(x + dx * t, y + dy * t)) { hit = t; break; }
      if (hit > 2.5 && hit > (along ? 1.4 : 1) * W) {                             // (no short rungs between tubes side by side)
        const e = Math.min(hw * 0.6, W * 0.25) * (0.4 + 0.6 * r(13)), mw = Math.max(0.45, W * (0.01 + 0.1 * Math.pow(r(14), 3)));
        // both ends start inside the ink, so the flare joins the body as a fillet, never a knob on its edge
        const sx0 = x - dx * e * 0.9, sy0 = y - dy * e * 0.9, bx = x + dx * (hit + e * 0.9), by = y + dy * (hit + e * 0.9), len = hit + 1.8 * e;
        const fl = Math.min(0.35 * hit, e * (3 + 4 * r(17)));                     // how far the flare runs along the string
        const base = q => { const f = Math.max(0, 1 - Math.max(0, q - 0.9 * e) / fl); return mw + (e - mw) * f * f * (3 - 2 * f); };   // radius q px from an end (a smooth fillet)
        const snap = len > 2 * W && r(18) < 0.07;
        adds.push(() => thread(sx0, sy0, bx, by, len, e, fl, mw, base, snap, r));
      }
    }
    // drips: from edges facing down
    if (ny > 0.5 && r(30) < drips * 0.17) {
      const L = W * (0.3 + 2.8 * Math.pow(r(31), 2)) * (0.4 + drips) * (0.3 + 1.2 * G), e = Math.min(hw, W * 0.3) * (0.5 + 0.5 * r(32));
      const room = h - 2 - y; let len = Math.min(L, room - e);
      if (len > 2) {
        const lean = nx * 0.15 * len, bead = Math.max(0.8, e * (0.35 + 0.2 * r(33))), neck = Math.max(0.5, e * 0.18);
        const ex = x + lean, ey = y + len;
        adds.push(() => {
          tube(x, y - e * 0.8, x + lean * 0.3, y + len * 0.5, ex, ey - bead, t => (t < 0.35 ? mix(e, neck, smooth(0, 0.35, t)) : mix(neck, bead * 0.8, smooth(0.6, 1, t))));
          disk(ex, ey, bead);
          if (r(34) < 0.35 && ey + 4 * bead < h - 2) disk(ex, ey + bead * (2.2 + 3 * r(35)), bead * (0.5 + 0.3 * r(36)));
        });
      }
    }
    // spatter: drops thrown out along the normal
    if (r(40) < splash * 0.14) {
      const k = 1 + Math.floor(r(41) * 2.2), a = (r(42) - 0.5) * 0.7, dx = nx * Math.cos(a) - ny * Math.sin(a), dy = nx * Math.sin(a) + ny * Math.cos(a);
      let d = W * (0.35 + 1.2 * r(43)) * (0.5 + splash);
      for (let j = 0; j < k; j++) {
        const rr = W * (0.025 + 0.1 * Math.pow(r(44 + j), 2.5)) * (1 - 0.18 * j), px = x + dx * d, py = y + dy * d;
        if (px < rr + 1 || py < rr + 1 || px > w - rr - 2 || py > h - rr - 2) break;
        const tl = rr * (2.5 + 4 * r(56 + j));
        adds.push(() => { tube(px - dx * tl, py - dy * tl, px - dx * tl / 2, py - dy * tl / 2, px, py, t => rr * (0.12 + 0.88 * t * t)); disk(px, py, rr); });   // a teardrop: the tail toward where it came from
        d += W * (0.25 + 0.9 * r(50 + j));
      }
    }
  }
  for (const f of adds) f();
  if (web > 0.02) {
    const a8 = new Uint8ClampedArray(n); for (let i = 0; i < n; i++) a8[i] = cover[i] * 255;
    const pooled = pool(a8, w, h, (0.02 + 0.03 * web) * W);
    for (let i = 0; i < n; i++) cover[i] = Math.max(cover[i], pooled[i]);
  }
  return { cover, W, tubeH, bundle: blurWide(bundle, w, h, Math.max(1, 0.12 * W)) };
}

function shadeTar(alpha, w, h, pxPerUnit, material) {
  const n = w * h, out = new Uint8ClampedArray(n * 4), preset = PRESETS.tar;
  const { cover, W, tubeH, bundle } = tarShape(alpha, w, h, material);
  let height = heightField(cover, w, h, { unit: true });
  const groove = tubeH ? new Float32Array(n) : null;
  if (tubeH) {                                                                      // each tube's own round top over the film of the whole: valleys between tubes
    for (let i = 0; i < n; i++) {
      const hf = height[i]; if (hf <= 0) continue;
      const x = i % w, y = (i / w) | 0, t = tubeH[i], hh = mix(hf, Math.max(t, 0.25 * Math.min(hf, 0.05 * W)), bundle[i]);      // (in a bundle the film between tubes stays low, so the tubes stand out of it; elsewhere the plain dome)
      groove[i] = t > 0 ? sat(1 - t / (0.35 * hf + 1e-6)) * 0.6 : 0.4 * sat(1 - hf / (0.1 * W));
      height[i] = hh;
    }
  }
  height = blur(height, w, h, Math.max(1, 0.03 * W));
  if (groove) groove.set(blur(groove, w, h, Math.max(1.5, 0.05 * W)));        // (smooth: a pixel staircase must not show in it)
  // the wet surface: soft swellings of goo, stretched along the tubes where the flow is clear; they break the
  // highlights into streaks and glints as on the reference. Laid out in the flow's own axes (the
  // direction of the strokes from the slopes of their edges), sized in W, never finer than a pixel and a half.
  const tex = sat(material.texture ?? preset.texture);
  if (tex > 0.01) {
    const sf = blur(cover, w, h, Math.max(1, 0.04 * W)), qx = new Float32Array(n), qy = new Float32Array(n), qxy = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, gx = sf[i + 1] - sf[i - 1], gy = sf[i + w] - sf[i - w];
      qx[i] = gx * gx; qy[i] = gy * gy; qxy[i] = gx * gy;
    }
    const sT = Math.max(1, 0.4 * W), Tx = blurWide(qx, w, h, sT), Ty = blurWide(qy, w, h, sT), Txy = blurWide(qxy, w, h, sT);
    const sz = v => Math.max(2, v * W), Ll = sz(1.1), Vl = sz(0.35);
    const seed = (material.seed ?? 0) * 7.3;
    for (let i = 0; i < n; i++) {
      const hh = height[i]; if (hh <= 0) continue;
      const x = i % w, y = (i / w) | 0, th = 0.5 * Math.atan2(2 * Txy[i], Tx[i] - Ty[i]) + Math.PI / 2, c = Math.cos(th), sn = Math.sin(th);
      const u = x * c + y * sn, v = -x * sn + y * c, on = sat(hh / Math.max(1, 0.06 * W));       // (fades out at the very edge)
      const coh = Math.sqrt((Tx[i] - Ty[i]) ** 2 + 4 * Txy[i] * Txy[i]) / (Tx[i] + Ty[i] + 1e-9);       // how sure the direction is (1: one clear flow)
      const lump = mix(vnoise(x / Ll + 13 + seed, y / Ll + 5), vnoise(u / Ll + 13 + seed, v / Vl + 5), smooth(0.4, 1, coh)) - 0.5;   // broad swellings, stretched where the flow is clear
      height[i] = hh + tex * on * W * 0.03 * lump;
    }
  }
  const tint = hex(material.tint || preset.tint).map(toLin), rough = Math.max(0.03, sat(material.rough ?? preset.rough));
  const k = mix(0.8, 3.4, sat(material.depth ?? preset.depth));
  const ang = material.light ?? -0.8, el = 50 * Math.PI / 180;
  const lights = [[ang, el, 3.2], [ang + Math.PI * 0.9, 25 * Math.PI / 180, 1.1]].map(([a, e, s]) => {
    const lx = Math.cos(a) * Math.cos(e), ly = Math.sin(a) * Math.cos(e), lz = Math.sin(e), hl = Math.hypot(lx, ly, lz + 1);
    return { lx, ly, lz, hx: lx / hl, hy: ly / hl, hz: (lz + 1) / hl, s };
  });
  const sx = Math.cos(ang), sy = Math.sin(ang), a2 = Math.pow(rough, 4), a2b = Math.pow(Math.min(1, rough * 3.5), 4), a2m = Math.pow(Math.min(1, rough * 2.2), 4), env = [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = cover[i];
    if (a <= 0.003) continue;
    const xl = x > 0 ? height[i - 1] : 0, xr = x < w - 1 ? height[i + 1] : 0, yu = y > 0 ? height[i - w] : 0, yd = y < h - 1 ? height[i + w] : 0;
    let nx = -(xr - xl) * 0.5 * k, ny = -(yd - yu) * 0.5 * k, nz = 1;
    const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    let spec = 0, sheen = 0;
    for (const L of lights) {
      const ndl = Math.max(0, nx * L.lx + ny * L.ly + nz * L.lz), ndh = Math.max(0, nx * L.hx + ny * L.hy + nz * L.hz);
      const dd = ndh * ndh * (a2 - 1) + 1, d2 = ndh * ndh * (a2b - 1) + 1;
      const sp = Math.min(a2 / (Math.PI * dd * dd), 40) * ndl * L.s * 0.25;
      const dm = ndh * ndh * (a2m - 1) + 1, sm = Math.min(a2m / (Math.PI * dm * dm), 12) * ndl * L.s;
      spec += sp * 0.3 + 1.4 * smooth(0.15, 0.7, sp) + 0.22 * sm;                     // the window highlight: bright, a soft-edged streak along each tube, as on wet tar
      sheen += Math.min(a2b / (Math.PI * d2 * d2), 4) * ndl * L.s * 0.09;          // a broad wet sheen round it
    }
    const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;
    environment(rx, ry, rz, sx, sy, rough, env);
    const fe = 0.04 + 0.96 * Math.pow(1 - nz, 5);
    const lum = (env[0] + env[1] + env[2]) / 3, mirror = Math.pow(lum, 3.5) * (0.1 + fe) * 0.9;   // only the room's bright parts survive in black
    const o = i * 4;
    for (let c = 0; c < 3; c++) {
      const lin = tint[c] * (0.12 + 0.4 * Math.max(0, nx * sx + ny * sy + nz * 0.5)) * (1 - 0.6 * (groove ? groove[i] : 0)) + mirror * mix(env[c], 1, 0.5) + spec + sheen * mix(tint[c], 1, 0.6);
      out[o + c] = LUT[Math.min(4095, (toneMap(lin) * 4095) | 0)];
    }
    out[o + 3] = Math.round(255 * sat(a));
  }
  return out;
}

/* ----- Real materials: gold, brushed steel, copper patina, car paint, marble, walnut, jade, leather, concrete, velvet -----
   The same lit dome as the other lit materials, plus what makes the real thing read as real:
     a surface texture (a bump on top of the dome), colour that varies across the surface, roughness that varies
     (smudges, polish, crust), and the material's own light lobe: brushed steel stretches its highlight across the
     grain, car paint has metal flakes under a clear coat, walnut has lacquer over open grain, jade and marble let light
     in under the surface, velvet lights up at its edges and goes dark where it faces you.
   Texture is fixed to the canvas, sized in letter units times `scale` (0..1, 0.5 = one unit), so every letter is cut
   from one sheet of the material. The colour picker sets the material's main colour; the rest is derived from it. */
const REAL = { gold: 1, brushed: 1, patina: 1, carpaint: 1, marble: 1, walnut: 1, jade: 1, leather: 1, concrete: 1, velvet: 1 };
function fbm(x, y, oct) {                               // fractal value noise in 0..1
  let s = 0, a = 0.5, t = 0, f = 1;
  for (let o = 0; o < oct; o++) { s += a * vnoise(x * f + o * 17.3, y * f + o * 9.1); t += a; a *= 0.5; f *= 2.03; }
  return s / t;
}
let WF1 = 0, WF2 = 0;                                   // cellular noise: distance to the nearest and second nearest cell point
function worley(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); WF1 = WF2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j, d = Math.hypot(cx + hash(cx, cy) - x, cy + hash(cx + 57.2, cy + 11.9) - y);
    if (d < WF1) { WF2 = WF1; WF1 = d; } else if (d < WF2) WF2 = d;
  }
}
const ridge = (t, p) => Math.pow(1 - Math.abs(Math.sin(t * Math.PI)), p);   // thin bright lines where sin crosses zero
// extra.normals: the surface's own normals, given (a Volume's turned mesh: RGBA, rgb = n * 0.5 + 0.5 with x right, y down,
// z toward the viewer; a = cover), used where given in place of the ones the height field gives
const givenNormals = (extra, w, h) => (extra && extra.normals && extra.normals.length === w * h * 4 ? extra.normals : null);
function normalAt(NR, i, out) {
  const x = NR[i * 4] / 127.5 - 1, y = NR[i * 4 + 1] / 127.5 - 1, z = NR[i * 4 + 2] / 127.5 - 1, l = Math.hypot(x, y, z) || 1;
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return out;
}
function shadeReal(alpha, w, h, ppu, material, extra) {
  const n = w * h, out = new Uint8ClampedArray(n * 4), type = material.type, preset = PRESETS[type];
  const r0 = Math.max(0.03, sat(material.rough ?? preset.rough));
  const S = ppu * (0.4 + 1.2 * sat(material.scale ?? 0.5));                 // px per texture unit
  const T = hex(material.tint || preset.tint).map(toLin);
  const ops = extra ? [...(extra.heightOps || []), ...(extra.fromPaths || []).map(p => ({ kind: p.grow.kind, profile: p.grow.profile }))] : null;
  let height = ops && ops.length ? heightWithParts(alpha, w, h, ppu, ops, { base: 0.75, detail: extra.detail }) : heightField(alpha, w, h);
  height = blur(height, w, h, Math.max(1, ppu * (0.03 + 0.03 * (1 - r0))));

  // 1. the surface: bump (px), colour (linear), roughness, metalness and one extra value per pixel
  const bump = new Float32Array(n), alb = new Float32Array(n * 3), rgh = new Float32Array(n), mtl = new Float32Array(n), aux = new Float32Array(n), aux2 = new Float32Array(n);
  const thick = 0.55 * ppu, brown = [0.09, 0.035, 0.018], verd = hex('#6cb8a0').map(toLin), verdD = hex('#2f6f5c').map(toLin);
  const fcell = Math.max(1, ppu * 0.016);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (alpha[i] <= 0) continue;
    const u = x / S, v = y / S, hn = sat(height[i] / (0.25 * ppu));
    let c0 = T[0], c1 = T[1], c2 = T[2], ro = r0, me = 0, b = 0;
    if (type === 'gold') {                                                     // polished gold: smudges and fine scratches
      me = 1;
      ro = r0 * (0.65 + 0.9 * fbm(u * 2.5, v * 2.5, 3));
      for (const an of [0.35, 2.2, 1.1]) {
        const ca = Math.cos(an), sa = Math.sin(an), ru = u * ca - v * sa, rv = u * sa + v * ca;
        const s = vnoise(ru * 0.35 + an * 5, rv * 140) * (0.6 + 0.4 * vnoise(ru * 0.8, rv * 3 + an));
        if (s > 0.86) b -= (s - 0.86) / 0.14 * 0.3;
      }
    } else if (type === 'brushed') {                                           // brushed steel: long streaks along the grain
      me = 1;
      const st = fbm(u * 0.4, v * 90, 3), st2 = vnoise(u * 1.5, v * 260);
      c0 *= 0.94 + 0.12 * st; c1 *= 0.94 + 0.12 * st; c2 *= 0.94 + 0.12 * st;
      b = (st - 0.5) * 0.3 + (st2 - 0.5) * 0.15;
      ro = r0 * (0.85 + 0.3 * st);
    } else if (type === 'patina') {                                            // old copper: tarnished brown, green crust in the hollows
      const tn = fbm(u * 1.1, v * 1.1, 4), crev = 1 - hn;
      // the crust gathers in the hollows and runs down the surface in streaks (rain), with ragged powdery edges
      const runs = fbm(u * 3.2 + 7, v * 0.32, 4), blot = fbm(u * 1.6 + 7, v * 1.6, 5);
      const p = smooth(0.47, 0.66, blot * 0.5 + runs * 0.42 + crev * 0.32 + (fbm(u * 7, v * 7, 2) - 0.5) * 0.24);
      const vc = fbm(u * 6, v * 6, 3), grit = fbm(u * 14, v * 14, 3);
      const dk = 0.25 + 0.55 * tn;
      for (let c = 0; c < 3; c++) {
        const cu = mix(T[c], brown[c] * 3, dk), vg = mix(verdD[c], verd[c], vc);
        if (c === 0) c0 = mix(cu, vg, p); else if (c === 1) c1 = mix(cu, vg, p); else c2 = mix(cu, vg, p);
      }
      me = 1 - p;
      ro = mix(r0 + 0.25 * tn, 0.9, p);
      b = p * (grit - 0.35) * 1.6 + (1 - p) * (fbm(u * 18, v * 18, 2) - 0.5) * 0.08;   // (bare copper: only a faint unevenness)
      aux[i] = p;
    } else if (type === 'carpaint') {                                          // metallic paint: flakes, each tipped its own way
      const cx = Math.floor(x / fcell), cy = Math.floor(y / fcell);
      aux[i] = (hash(cx + 0.31, cy + 0.73) - 0.5) * 0.9; aux2[i] = (hash(cx + 5.1, cy + 2.7) - 0.5) * 0.9;
      b = (fbm(u * 9, v * 9, 2) - 0.5) * 0.25;                                 // orange peel in the clear coat
    } else if (type === 'marble') {                                            // polished white marble: clouds and veins
      const cl = fbm(u * 1.4, v * 1.4, 4);
      const wv = u * 0.45 + v * 0.25 + 2.6 * fbm(u * 0.6, v * 0.6, 5);
      // Carrara: soft grey veins that fade in and out, a wide haze round them, and faint branches (not dark cracks)
      const fade = smooth(0.3, 0.7, fbm(u * 0.9 + 11, v * 0.9, 3));
      const v1 = (ridge(wv, 4) * 0.5 + ridge(wv, 1.3) * 0.2) * (0.35 + 0.65 * fade);
      const v2 = ridge(u * 1.3 - v * 0.9 + 2.2 * fbm(u * 1.6 + 5, v * 1.6, 4), 9) * 0.22 * smooth(0.45, 0.7, fbm(u * 1.2 + 3, v * 1.2 + 8, 3));
      const vn = sat(v1 + v2) * (0.55 + 0.5 * fbm(u * 3 + 2, v * 3, 3));
      const k0 = 0.88 + 0.12 * cl;
      c0 = mix(T[0] * k0, T[0] * 0.42, vn); c1 = mix(T[1] * k0, T[1] * 0.45, vn); c2 = mix(T[2] * k0, T[2] * 0.5, vn);   // (veins a cool blue-grey)
      ro = r0 * (0.8 + 0.5 * fbm(u * 4, v * 4, 2)) + vn * 0.05;
    } else if (type === 'walnut') {                                            // lacquered walnut: rings, figure and open pores
      // flat-sawn walnut: close, uneven growth lines that wander, long fine streaks along the grain, darker figure in patches
      const g = v * 4.6 + 3.4 * fbm(u * 0.28, v * 0.5, 4) + 1.4 * Math.abs(Math.sin(u * 0.3 + 2 * fbm(u * 0.1 + 4, v * 0.1, 2))) + 0.25 * fbm(u * 3, v * 3, 2);
      const ring = g - Math.floor(g), lw = 0.62 + 0.25 * fbm(u * 0.4 + 9, v * 0.4, 2);   // (each year's late wood its own width)
      const late = smooth(lw, 0.96, ring) * (1 - smooth(0.975, 1, ring)) * (0.55 + 0.45 * fbm(u * 0.8, v * 0.8 + 5, 2)), fig = fbm(u * 0.5, v * 3, 3);
      const streak = fbm(u * 0.35, v * 28, 3);
      const pore = smooth(0.8, 0.9, vnoise(u * 3 + 0.5 * vnoise(u, v * 9), v * 110)) * (0.4 + 0.6 * late);
      const k = mix(1.18, 0.6, late) * (0.78 + 0.42 * fig) * (0.88 + 0.24 * streak) * (1 - 0.4 * pore);
      c0 = T[0] * k; c1 = T[1] * k * mix(1, 0.92, late); c2 = T[2] * k * mix(1, 0.85, late);
      b = -pore * 0.5 - late * 0.15;
      ro = mix(r0, 0.75, pore);
    } else if (type === 'jade') {                                              // jade: cloudy, with pale wisps
      // nephrite: deep cloudy green, soft pale mist (no bright lines) and a few dark mossy inclusions
      const cl = fbm(u * 1.3, v * 1.3, 5), wi = ridge(u * 0.8 + 2.2 * fbm(u * 0.7 + 3, v * 0.7, 4), 2.2);
      const t = sat(cl * 0.95 + wi * 0.14 - 0.22), inc = smooth(0.64, 0.8, fbm(u * 2.6 + 9, v * 2.6, 4)) * 0.3;
      c0 = mix(T[0] * 0.5, Math.pow(T[0], 0.6), t) * (1 - inc); c1 = mix(T[1] * 0.5, Math.pow(T[1], 0.6), t) * (1 - 0.8 * inc); c2 = mix(T[2] * 0.5, Math.pow(T[2], 0.6), t) * (1 - inc);
      ro = r0 * (0.8 + 0.4 * fbm(u * 5, v * 5, 2));
    } else if (type === 'leather') {                                           // pebbled leather: grains and the creases between them
      worley(u * 8, v * 8);
      const crease = 1 - smooth(0, 0.14, WF2 - WF1), peb = sat(1 - WF1 * 1.3), fine = fbm(u * 45, v * 45, 2);
      const k = (0.82 + 0.3 * fbm(u * 1.5, v * 1.5, 3)) * (1 - 0.4 * crease) * (0.95 + 0.1 * fine);
      c0 = T[0] * k; c1 = T[1] * k; c2 = T[2] * k;
      b = peb * 0.7 - crease * 0.9 + (fine - 0.5) * 0.2;
      ro = mix(r0 * 0.75, 0.85, crease);
      aux[i] = crease;
    } else if (type === 'concrete') {                                          // cast concrete: mottled, specks of stone, air holes
      // specks of sand and stone (round grains a couple of px across, not square pixels) and round air holes in clusters
      const mo = fbm(u * 1.4, v * 1.4, 5), sp = vnoise(x / 1.9 + 31, y / 1.9 + 7), sp2 = vnoise(x / 1.3 + 3, y / 1.3 + 50);
      let k = (0.78 + 0.38 * mo) * (1 + 0.28 * smooth(0.8, 0.9, sp) - 0.32 * smooth(0.2, 0.1, sp2)) * (0.96 + 0.08 * fbm(u * 9, v * 9, 2));
      worley(u * 2.4, v * 2.4);
      const pd = (1 - smooth(0.06, 0.13, WF1)) * smooth(0.5, 0.68, vnoise(u * 0.9 + 3, v * 0.9 + 1));
      k *= 1 - 0.7 * pd;
      c0 = T[0] * k; c1 = T[1] * k; c2 = T[2] * k * 0.98;
      b = (fbm(u * 28, v * 28, 2) - 0.5) * 0.9 - pd * 1.8;
      aux[i] = pd;
    } else if (type === 'velvet') {                                            // velvet: pile pressed in patches, fibres
      const cr = fbm(u * 0.7, v * 0.7, 4), fib = hash(x + 0.17, y + 0.83);
      const k = 0.88 + 0.24 * fib;
      c0 = T[0] * k; c1 = T[1] * k; c2 = T[2] * k;
      aux[i] = cr;
      b = (fib - 0.5) * 0.15;
    }
    bump[i] = b; alb[i * 3] = c0; alb[i * 3 + 1] = c1; alb[i * 3 + 2] = c2; rgh[i] = Math.max(0.03, Math.min(1, ro)); mtl[i] = me;
  }

  // 2. light it
  const k = mix(0.22, 1.25, sat(material.depth ?? 0.6));
  const ang = material.light ?? -0.8, el = material.lightH ?? 50 * Math.PI / 180;
  const lx = Math.cos(ang) * Math.cos(el), ly = Math.sin(ang) * Math.cos(el), lz = Math.sin(el);
  const hl = Math.hypot(lx, ly, lz + 1), hx = lx / hl, hy = ly / hl, hz = (lz + 1) / hl;
  const l2 = Math.hypot(lx, ly) || 1, sx = lx / l2, sy = ly / l2;
  const env = [0, 0, 0], env2 = [0, 0, 0], LIGHT = 3.0, fh = Math.pow(1 - hz, 5);
  const ggx = (ndh, ndl, ndv, ro) => {                                         // Cook-Torrance for the key light
    const a2 = Math.pow(ro, 4), kd = (ro + 1) * (ro + 1) / 8, dd = ndh * ndh * (a2 - 1) + 1, D = a2 / (Math.PI * dd * dd);
    const G = (ndl / (ndl * (1 - kd) + kd)) * (ndv / (ndv * (1 - kd) + kd));
    return Math.min(D * G / (4 * ndv * Math.max(ndl, 0.02)), 60) * ndl * LIGHT;
  };
  const NR = givenNormals(extra, w, h), NV = [0, 0, 1];
  const B = (i, j) => height[j] * k + bump[j] * 0.8 * (alpha[j] > 0 ? 1 : 0) + (alpha[j] > 0 ? 0 : bump[i] * 0.8);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = alpha[i];
    if (a <= 0) continue;
    const xl = x > 0 ? B(i, i - 1) : 0, xr = x < w - 1 ? B(i, i + 1) : 0, yu = y > 0 ? B(i, i - w) : 0, yd = y < h - 1 ? B(i, i + w) : 0;
    let nx = -(xr - xl) * 0.5, ny = -(yd - yu) * 0.5, nz = 1;
    const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    const own = NR && NR[i * 4 + 3] > 8;
    if (own) [nx, ny, nz] = normalAt(NR, i, NV);
    const ndl = Math.max(0, nx * lx + ny * ly + nz * lz), ndh = Math.max(0, nx * hx + ny * hy + nz * hz), ndv = Math.max(0.02, nz);
    const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;
    const ro = rgh[i], me = mtl[i], hgt = height[i], o = i * 4;
    const deep = sat(hgt / thick), toward = nx * sx + ny * sy;
    const ao = own ? 1 : type === 'concrete' || type === 'leather' ? 0.5 + 0.5 * sat(hgt / (0.2 * ppu)) : 0.7 + 0.3 * sat(hgt / (0.18 * ppu));
    const hemi = (0.5 + 0.5 * -ny) * 0.55 + 0.25;
    const fe = Math.pow(1 - ndv, 5);
    let spec, aniso = type === 'brushed';
    if (aniso) {                                                               // grooves run along x: the highlight spreads across them (along y)
      let tx = 1 - nx * nx, ty = -nx * ny, tz = -nx * nz; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
      const ax = Math.max(0.02, ro * ro * 0.25), ay = Math.max(0.05, Math.min(1, ro * ro * 2.2));
      const th = hx * tx + hy * ty + hz * tz, bh = hx * bx + hy * by + hz * bz;
      const dd = (th / ax) ** 2 + (bh / ay) ** 2 + ndh * ndh, D = 1 / (Math.PI * ax * ay * dd * dd);
      spec = Math.min(D / (4 * Math.max(ndl, 0.05) * ndv + 0.5), 40) * ndl * LIGHT * 0.5;
      env[0] = env[1] = env[2] = 0;                                            // the room smeared across the grain: five looks spread along y
      for (let s = -2; s <= 2; s++) {
        const ty2 = ny + s * ay * 0.35, l = Math.hypot(nx, ty2, nz), mx = nx / l, my = ty2 / l, mz = nz / l;
        environment(2 * mz * mx, 2 * mz * my, 2 * mz * mz - 1, sx, sy, Math.max(0.04, ax * 2), env2);
        env[0] += env2[0] / 5; env[1] += env2[1] / 5; env[2] += env2[2] / 5;
      }
    } else {
      spec = ggx(ndh, ndl, ndv, ro);
      environment(rx, ry, rz, sx, sy, ro, env);
    }
    if (me > 0) {                                                              // metals reflect a neutral studio, not the blue sky: blue times
      const L = (env[0] + env[1] + env[2]) / 3, q = 0.7 * me;                 // gold's yellow turns olive, and steel turns blue
      env[0] = mix(env[0], L * 1.02, q); env[1] = mix(env[1], L, q); env[2] = mix(env[2], L * 0.97, q);
    }
    const c = [alb[i * 3], alb[i * 3 + 1], alb[i * 3 + 2]], lin = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
      const f0 = mix(0.04, c[ch], me), F = f0 + (1 - f0) * fe * (1 - ro * 0.6), Fl = f0 + (1 - f0) * fh;
      let diffuse = (1 - me) * c[ch] * (ndl * LIGHT / Math.PI + hemi) * ao;
      if (type === 'marble' || type === 'jade') {                              // light gets in under the surface: wrapped, softened, glowing in thin parts
        const wrap = sat((ndl + 0.5) / 1.5);
        diffuse = c[ch] * (wrap * LIGHT * (type === 'marble' ? 0.26 : 0.32) + hemi * (type === 'marble' ? 0.8 : 1)) * mix(1, ao, 0.4);
        if (type === 'jade') {
          diffuse *= mix(1.25, 0.75, deep);
          diffuse += Math.pow(Math.max(0, -toward), 1.3) * 0.55 * Math.pow(c[ch], 0.7) * (1 - 0.5 * deep);   // light through to the far side
        } else diffuse += 0.06 * Math.pow(c[ch], 0.8) * (1 - deep);
      }
      if (type === 'velvet') {                                                 // fibres stand toward you: dark face, bright rim (sheen)
        const g = 1 - ndv, sheen = sat(Math.pow(g, 0.9) * 1.6) * (0.45 + 1.0 * aux[i]);
        diffuse = c[ch] * (ndl * LIGHT / Math.PI * 0.4 + hemi * 0.45) * ao * (1 - 0.6 * sheen) + Math.pow(c[ch], 0.45) * sheen * (0.35 + 0.65 * ndl) * 1.3;
      }
      let v = diffuse * (1 - F) + env[ch] * env[ch] * F * (me > 0.5 ? 1.45 : 1.2) * (type === 'velvet' ? 0.15 : 1) + spec * Fl;
      if (type === 'carpaint') {                                               // a metallic base coat under a clear coat
        const base = c[ch] * (ndl * LIGHT / Math.PI + hemi) * ao * 0.55;
        environment(rx, ry, rz, sx, sy, 0.42, env2);
        let metalB = c[ch] * env2[ch] * env2[ch] * 1.1 + ggx(ndh, ndl, ndv, 0.4) * c[ch] * 0.6;
        let fxn = nx + aux[i], fyn = ny + aux2[i]; const fl = Math.hypot(fxn, fyn, nz), fdh = Math.max(0, (fxn * hx + fyn * hy + nz * hz) / fl);
        // flakes catching the light: many, fine, in the paint's own colour (a broad glitter round the highlight, not white dots)
        metalB += (Math.pow(fdh, 70) * 1.1 + Math.pow(fdh, 400) * 0.7) * Math.pow(c[ch], 0.6) * (hash(x * 0.37 + 1, y * 0.91) > 0.35 ? 1 : 0.25);
        const flop = mix(0.3, 1.15, Math.pow(ndv, 1.4));                       // metallic flop: bright face-on, deep and dark toward the edges
        const Fc = 0.04 + 0.96 * fe;
        environment(rx, ry, rz, sx, sy, 0.035, env2);
        v = (base + metalB) * flop * (1 - Fc) + env2[ch] * env2[ch] * Fc * 1.5 + ggx(ndh, ndl, ndv, 0.05) * (0.04 + 0.96 * fh);
      } else if (type === 'walnut') {                                          // lacquer over the wood
        const Fc = 0.04 + 0.96 * fe;
        if (ch === 0) environment(rx, ry, rz, sx, sy, 0.06, env2);
        v = v * (1 - Fc) + env2[ch] * env2[ch] * Fc * 1.2 + ggx(ndh, ndl, ndv, 0.07) * (0.04 + 0.96 * fh) * (1 - 0.6 * smooth(0.6, 0.9, ro));
      }
      lin[ch] = v;
    }
    for (let ch = 0; ch < 3; ch++) out[o + ch] = LUT[Math.min(4095, (toneMap(lin[ch]) * 4095) | 0)];
    out[o + 3] = type === 'jade' ? Math.round(a * mix(0.86, 1, smooth(0, 0.4, deep))) : a;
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
  else if (type === 'graphite') out = shadeGraphite(alpha, w, h, pxPerUnit, material);
  else if (type === 'tar') out = shadeTar(alpha, w, h, pxPerUnit, material);
  else if (type === 'acrylic') out = shadeAcrylic(alpha, w, h, pxPerUnit, material);
  else if (REAL[type]) out = shadeReal(alpha, w, h, pxPerUnit, material, extra);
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
  const gelDx = gel ? new Float32Array(n) : null, gelDy = gel ? new Float32Array(n) : null, gelCov = gel ? new Float32Array(n) : null;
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
  const fh = Math.pow(1 - hz, 5), NR = givenNormals(extra, w, h), NV = [0, 0, 1];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, a = liquid ? cover[i] * 255 : alpha[i];
      if (a <= 0) continue;
      const xl = x > 0 ? height[i - 1] : 0, xr = x < w - 1 ? height[i + 1] : 0, yu = y > 0 ? height[i - w] : 0, yd = y < h - 1 ? height[i + w] : 0;
      let nx = -(xr - xl) * 0.5 * k, ny = -(yd - yu) * 0.5 * k, nz = 1;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const own = NR && NR[i * 4 + 3] > 8;
      if (own) [nx, ny, nz] = normalAt(NR, i, NV);
      const ndl = Math.max(0, nx * lx + ny * ly + nz * lz), ndh = Math.max(0, nx * hx + ny * hy + nz * hz), ndv = Math.max(0.02, nz);
      const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;                  // the viewer's ray, mirrored
      // key light: Cook-Torrance
      const dd = ndh * ndh * (a2 - 1) + 1, D = a2 / (Math.PI * dd * dd);
      const G = (ndl / (ndl * (1 - kd) + kd)) * (ndv / (ndv * (1 - kd) + kd));
      const spec = Math.min(D * G / (4 * ndv * Math.max(ndl, 0.02)), 60) * ndl * LIGHT;
      let sheen = 0;
      if (gel) { const dd2 = ndh * ndh * (0.026 - 1) + 1; sheen = Math.min(0.026 / (Math.PI * dd2 * dd2), 6) * ndl * 0.09; }   // (a second, wide lobe: roughness 0.4)
      // reflections: the room, blurred by roughness, weighted by fresnel at this angle
      environment(rx, ry, rz, sx, sy, rough, env);
      const fe = Math.pow(1 - ndv, 5) * (1 - rough * 0.6);
      const hgt = height[i], ao = own ? 1 : bone ? 0.4 + 0.6 * sat(hgt / (0.22 * pxPerUnit))      // dried bone: deep creases go dark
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
          let body = Math.pow(tint[c], 1.8 - 0.8 * deep) * (0.35 + 0.9 * wrap) * (0.65 + 0.7 * deep);   // thin edges deep and saturated, the thick middle lit up
          body += Math.pow(Math.max(0, -toward), 1.6) * (0.35 + 0.6 * deep) * mix(tint[c], 1, 0.25);   // light gathered inside, coming out on the far side
          diffuse = body;
        }
        if (poly) {                                                                    // clear body: colour by thickness (Beer-Lambert)
          const deep = sat(hgt / thick), toward = nx * sx + ny * sy;
          let body = Math.pow(tint[c], 0.9 + 1.3 * deep) * (0.85 + 0.35 * hemi);
          body += Math.pow(Math.max(0, -toward), 1.5) * 0.75 * Math.pow(tint[c], 0.5);     // light gathers on the side away from it (the bright core)
          body = mix(body, Math.pow(tint[c], 2.4) * 0.3, smooth(0.6, 0.12, nz) * 0.85);   // at the silhouette it bends the dark room in: a deep rim
          diffuse = body;
        }
        const lin = diffuse * (1 - F) + env[c] * env[c] * F * (metal > 0.5 ? 1.45 : gel ? 0.7 : 1.2) + spec * Fl + (gel ? sheen * mix(1, tint[c], 0.25) : 0);   // (gel: a broad wet sheen as well)   // env colours are display values: squared ~ linear (gel: soft, half the mirror)
        out[o + c] = LUT[Math.min(4095, (toneMap(lin) * 4095) | 0)];
      }
      if (gel) {                                                                       // jelly: translucent, denser where thick; what is behind shows faintly, bent and tinted
        const deep = sat(hgt / thick);
        out[o + 3] = Math.round(a * sat(Math.max(0.62 + 0.3 * deep, spec * 0.5, sheen * 2)));
        const bend = hgt * 0.5;
        gelDx[i] = -nx * bend; gelDy[i] = -ny * bend; gelCov[i] = a / 255;
      }
      else if (poly) {                                                                      // see-through: thin parts let more through; reflections are opaque
        const deep = sat(height[i] / thick), rim = smooth(0.6, 0.12, nz);
        const shine = sat(Math.max(spec * 0.35, (fe + 0.04) * 1.6));
        out[o + 3] = Math.round(a * sat(Math.max(0.6 + 0.3 * deep + 0.35 * rim, shine)));
      } else out[o + 3] = a;
    }
  }
  // water: where the canvas behind it is to be drawn bent (offsets in px of this raster; cover 0..1). See TGMaterial.refractOver
  if (water && refAmt > 0) out.refract = { dx: refDx, dy: refDy, cover: refCov, w, h };
  if (gel) {                                                                           // jelly: the backdrop seen through it, bent a little and times its deep colour
    const mc = tint.map(v => Math.pow(v, 0.9)), mul = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) if (gelCov[i] > 0) for (let j = 0; j < 3; j++) mul[i * 3 + j] = LUT[Math.min(4095, (mc[j] * 4095) | 0)] / 255;
    out.refract = { dx: gelDx, dy: gelDy, cover: gelCov, mul, w, h };
  }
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
  const { dx, dy, cover, mul, w, h } = r, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, cv = cover[i];
    if (cv <= 0) continue;
    let fx = x + dx[i], fy = y + dy[i];
    fx = fx < 0 ? 0 : fx > w - 1.001 ? w - 1.001 : fx; fy = fy < 0 ? 0 : fy > h - 1.001 ? h - 1.001 : fy;
    const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, a = (y0 * w + x0) * 4, b = a + 4, c = a + w * 4, d = c + 4, o = i * 4;
    for (let k = 0; k < 4; k++) out[o + k] = (src[a + k] * (1 - tx) + src[b + k] * tx) * (1 - ty) + (src[c + k] * (1 - tx) + src[d + k] * tx) * ty;
    if (mul) for (let k = 0; k < 3; k++) out[o + k] *= mul[i * 3 + k];             // (glass: what is behind, times the glass colour)
    out[o + 3] = Math.round(out[o + 3] * cv);
  }
  return out;
}

const TGMaterial = { shade, refractOver, heightField, heightWithParts, padFor, pool, blur, PRESETS, PENCIL_REACH, REAL, GRAPHITE, GRAPHITE_LOOKS };
return TGMaterial;
}
if (typeof module !== 'undefined') module.exports = TGMaterialFactory(); else window.TGMaterial = TGMaterialFactory();
