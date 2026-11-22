/* Typegen materials: turns flat ink (an alpha mask) into a lit, rounded object. Pure pixel maths, no DOM.
   1. The mask is inflated into a height map: every stroke becomes a round tube as tall as half its own width,
      so thick and thin strokes both dome across their whole width (no flat top with a bevelled rim).
   2. The slope of the height map is the surface normal.
   3. Each material lights that normal its own way: chrome mirrors a built-in sky and ground, liquid is a
      tinted gel with a fresnel rim and hard highlights, plastic is a flat colour with one sharp highlight,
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
  liquid:  { metal: 0, rough: 0.05, tint: '#2f7cf6' },
  polycarbon: { metal: 0, rough: 0.07, tint: '#ff7a1c' },
  pencil:  { tint: '#e8380d', halo: '#ff9ff0', haloW: 0.45, line: 0.5, grain: 0.6 },
};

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

// Physically based shading of the height map. One model for everything:
//   base colour (tint), metalness, roughness -> Cook-Torrance (GGX, Smith, Schlick fresnel) for the key light,
//   a roughness-blurred environment for reflections, hemisphere light for diffuse.
// Chrome and plastic are just settings of it. Liquid adds what a clear body does: ink pools together, light is
// absorbed with thickness and focused onto the side away from the light.
function shade(alpha, w, h, pxPerUnit, material) {
  const n = w * h, out = new Uint8ClampedArray(n * 4), type = material.type;
  if (type === 'none' || !type) {
    for (let i = 0; i < n; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 17; out[i * 4 + 3] = alpha[i]; }
    return out;
  }
  if (type === 'pencil') return shadePencil(alpha, w, h, pxPerUnit, material);
  const liquid = type === 'liquid', poly = type === 'polycarbon', preset = PRESETS[type] || PRESETS.plastic;
  const metal = sat(material.metal ?? preset.metal), rough = Math.max(0.03, sat(material.rough ?? preset.rough));
  let cover = null, height;
  if (liquid) { cover = pool(alpha, w, h, 0.15 * pxPerUnit); height = heightField(cover, w, h, { unit: true }); }
  else height = heightField(alpha, w, h);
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
      const hgt = height[i], ao = 0.7 + 0.3 * sat(hgt / (0.18 * pxPerUnit));           // creases and edges sit a little darker
      const hemi = (0.5 + 0.5 * -ny) * 0.55 + 0.25;                                    // sky light from above, bounce from below
      const o = i * 4;
      for (let c = 0; c < 3; c++) {
        const F = f0[c] + (1 - f0[c]) * fe, Fl = f0[c] + (1 - f0[c]) * fh;
        let diffuse = (1 - metal) * tint[c] * (ndl * LIGHT / Math.PI + hemi) * ao;
        if (liquid) {
          const deep = sat(hgt / thick), toward = nx * sx + ny * sy;
          let body = tint[c] * mix(1.0, 0.28, deep * 0.85) * (0.55 + 0.45 * hemi);     // light is absorbed on its way through
          body *= 1 - 0.5 * Math.max(0, toward);                                       // the side the light enters is dark...
          body += Math.pow(Math.max(0, -toward), 1.5) * 0.9 * mix(tint[c], 1, 0.35);   // ...and it is focused onto the far side
          diffuse = body;
        }
        if (poly) {                                                                    // clear body: colour by thickness (Beer-Lambert)
          const deep = sat(hgt / thick), toward = nx * sx + ny * sy;
          let body = Math.pow(tint[c], 0.9 + 1.3 * deep) * (0.85 + 0.35 * hemi);
          body += Math.pow(Math.max(0, -toward), 1.5) * 0.75 * Math.pow(tint[c], 0.5);     // light gathers on the side away from it (the bright core)
          body = mix(body, Math.pow(tint[c], 2.4) * 0.3, smooth(0.6, 0.12, nz) * 0.85);   // at the silhouette it bends the dark room in: a deep rim
          diffuse = body;
        }
        const lin = diffuse * (1 - F) + env[c] * env[c] * F * (metal > 0.5 ? 1.45 : 1.2) + spec * Fl;   // env colours are display values: squared ~ linear
        out[o + c] = LUT[Math.min(4095, (toneMap(lin) * 4095) | 0)];
      }
      if (poly) {                                                                      // see-through: thin parts let more through; reflections are opaque
        const deep = sat(height[i] / thick), rim = smooth(0.6, 0.12, nz);
        const shine = sat(Math.max(spec * 0.35, (fe + 0.04) * 1.6));
        out[o + 3] = Math.round(a * sat(Math.max(0.6 + 0.3 * deep + 0.35 * rim, shine)));
      } else out[o + 3] = a;
    }
  }
  return out;
}

const TGMaterial = { shade, heightField, pool, blur, PRESETS, PENCIL_REACH };
if (typeof module !== 'undefined') module.exports = TGMaterial; else window.TGMaterial = TGMaterial;
})();
