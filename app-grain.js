/* Grain modifier: settings, controls and seeded texture over the incoming layer pixels. */
const GRAIN_PATTERNS = {
  film: 'Film', gaussian: 'Gaussian', speckle: 'Speckles', dust: 'Dust', salt: 'Salt & pepper',
  paper: 'Paper tooth', stipple: 'Stipple', fibres: 'Fibres', scratches: 'Scratches',
  cloud: 'Clouds', crystal: 'Crystals', weave: 'Woven', graphite: 'Graphite',
};
const GRAIN_PRESETS = {
  film: ['Fine film', { blend: 'texture', colorMode: 'single', amount: 0.44, size: 1.15, density: 0.66, contrast: 1.05, detail: 0.42 }],
  print: ['Duotone print', { pattern: 'stipple', size: 2.7, density: 0.71, amount: 0.67, contrast: 1.2, colorA: '#181b40', colorB: '#ff7a54' }],
  paper: ['Rough paper', { pattern: 'paper', size: 1.9, amount: 0.55, contrast: 1.1, detail: 0.55, clump: 0.26,
    blend: 'texture', colorMode: 'single', colorA: '#624634' }],
  dust: ['Vintage dust', { pattern: 'dust', size: 2.5, amount: 0.69, density: 0.55, contrast: 1.1, detail: 0.22, colorMode: 'single', colorA: '#fff1d0' }],
  fibres: ['Brushed fibres', { pattern: 'fibres', size: 1.45, amount: 0.43, stretch: 3.2, angle: -30, contrast: 1.05, blend: 'texture', colorMode: 'single' }],
  gradient: ['Gradient speckles', { pattern: 'speckle', size: 2.65, amount: 0.8, density: 0.72, contrast: 1.2,
    gradient: 'linear', endStrength: 1, startStrength: 0, colorMode: 'gradient', colorA: '#5545fd', colorB: '#ffa550' }],
  graphite: ['Graphite study', { ...TGMaterial.PRESETS.graphite, pattern: 'graphite', colorMode: 'single', colorA: TGMaterial.PRESETS.graphite.tint, amount: 1 }],
};
const GRAIN_STARTERS = {
  film: ['Subtle texture', 'Take the digital edge off'],
  paper: ['Printed paper', 'Give flat art a rough paper feel'],
  dust: ['Vintage wear', 'Add aged flecks and wear'],
  graphite: ['Pencil finish', 'Make ink look pencil-drawn'],
};
const GRAIN_TEXTURES = [
  ['Subtle finish', [
    ['film', 'Fine film grain', 'Fine, irregular grain'],
    ['gaussian', 'Soft even grain', 'Quiet, evenly spread noise'],
    ['paper', 'Rough paper', 'Uneven paper tooth'],
    ['graphite', 'Pencil shading', 'Sketchy edges and shading'],
  ]],
  ['Dots & flecks', [
    ['speckle', 'Scattered flecks', 'Mixed sizes and spacing'],
    ['dust', 'Dust flecks', 'Sparse, bold particles'],
    ['salt', 'Light & dark grit', 'Hard, high-contrast grain'],
    ['stipple', 'Printed dots', 'Rounded ink marks'],
    ['crystal', 'Angular flecks', 'Sharp, diamond-like specks'],
  ]],
  ['Lines & patches', [
    ['fibres', 'Fine fibres', 'Soft, directional streaks'],
    ['scratches', 'Scratch marks', 'Thin, broken lines'],
    ['cloud', 'Cloudy patches', 'Soft, uneven patches'],
    ['weave', 'Woven threads', 'Repeating, crossed strands'],
  ]],
];
const GRAIN_OPTIONS = {
  pattern: GRAIN_PATTERNS,
  blend: { normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', erode: 'Erode alpha', texture: 'Preserve artwork colour' },
  colorMode: { duo: 'Two colours', single: 'Single colour', gradient: 'Gradient colours', spectrum: 'Spectrum' },
  gradient: { none: 'Off', linear: 'Linear', radial: 'Radial', diamond: 'Diamond', reflected: 'Reflected', angular: 'Angular' },
  curve: { smooth: 'Smooth', linear: 'Linear', easeIn: 'Ease in', easeOut: 'Ease out', step: 'Hard step' },
  tonal: { all: 'All tones', shadows: 'Shadows', midtones: 'Midtones', highlights: 'Highlights' },
};
const GRAIN_NUMBERS = {
  amount: [0, 1, 0.65], size: [0.3, 80, 1.65], density: [0, 1, 0.62],
  contrast: [0.1, 5, 1.6], softness: [0, 1, 0.36], detail: [0, 1, 0.3],
  stretch: [1, 24, 1], angle: [-Infinity, Infinity, 0], seed: [0, Infinity, 23],
  offsetX: [-500, 500, 0], offsetY: [-500, 500, 0], jitter: [0, 1, 0.6],
  clump: [0, 1, 0], clumpSize: [2, 300, 24],
  startStrength: [0, 1, 0], endStrength: [0, 1, 1],
  startDensity: [0, 2, 1], endDensity: [0, 2, 1], startSize: [0.1, 4, 1], endSize: [0.1, 4, 1],
  gradientAngle: [-Infinity, Infinity, 0], centerX: [0, 1, 0.5], centerY: [0, 1, 0.5],
  start: [0, 1, 0], end: [0, 1, 1], repeat: [1, Infinity, 1],
  colorBias: [0, 1, 0.5], saturation: [0, 1, 0.85], lightness: [0, 1, 0.58], hue: [0, 360, 0],
  tonalStrength: [0, 1, 1],
};
const grainClamp = x => Math.max(0, Math.min(1, x));
const grainMix = (a, b, t) => a + (b - a) * t;
const grainSmooth = t => t * t * (3 - 2 * t);
const GRAIN_STOP_LIMIT = 16;
const GRAIN_CURVES = { smooth: grainSmooth, easeIn: t => t * t, easeOut: t => t * (2 - t), step: t => +(t >= 0.5), linear: t => t };
function lmGrainClean(v = {}) {
  v = v || {};
  const out = {};
  const preset = v.preset ?? (Object.keys(v).length ? 'custom' : 'film');
  out.preset = Object.hasOwn(GRAIN_PRESETS, preset) ? preset : 'custom';
  const defaults = out.preset === 'custom' ? {} : GRAIN_PRESETS[out.preset][1];
  for (const [key, options] of Object.entries(GRAIN_OPTIONS)) {
    out[key] = Object.hasOwn(options, v[key]) ? v[key] : defaults[key] ?? Object.keys(options)[0];
  }
  for (const [key, [lo, hi, fallback]] of Object.entries(GRAIN_NUMBERS)) {
    out[key] = lmN(v[key] ?? defaults[key] ?? fallback, fallback, lo, hi);
  }
  for (const [key, fallback] of [['colorA', '#242029'], ['colorB', '#fff0da']]) {
    const c = v[key] ?? defaults[key];
    out[key] = typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback;
  }
  if (Array.isArray(v.stops)) {
    const stops = v.stops.slice(0, GRAIN_STOP_LIMIT).filter(stop => stop && typeof stop === 'object').map(stop => ({
      at: lmN(stop.at ?? 0, 0, 0, 1),
      strength: lmN(stop.strength ?? 1, 1, 0, 1),
      color: typeof stop.color === 'string' && /^#[0-9a-f]{6}$/i.test(stop.color) ? stop.color : out.colorA,
    }));
    if (stops.length >= 2) out.stops = stops;
  }
  if (Array.isArray(v.points) && v.points.length === 2 && v.points.every(p =>
    Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) {
    out.points = v.points.map(p => p.map(n => lmN(n, 0, -100, 100)));
  }
  out.invert = v.invert === true;
  out.reverse = v.reverse === true;
  if (out.pattern === 'graphite') {
    if (out.colorMode !== 'gradient') out.colorMode = 'single';
    const look = v.gLook ?? defaults.gLook;
    if (Object.hasOwn(TGMaterial.GRAPHITE_LOOKS, look)) out.gLook = look;
    for (const [key, [lo, hi, fallback]] of Object.entries(TGMaterial.GRAPHITE)) {
      out[key] = lmN(v[key] ?? defaults[key] ?? fallback, fallback, lo, hi);
    }
    if (v.stipple?.on) out.stipple = { on: true, dot: lmN(v.stipple.dot ?? 0.6, 0.6, 0, 1), contrast: lmN(v.stipple.contrast ?? 1, 1, 0.3, 3) };
  }
  return out;
}

function lmGrainGraphiteMaterial(v) {
  const m = { type: 'graphite', tint: v.colorA };
  for (const key of Object.keys(TGMaterial.GRAPHITE)) m[key] = v[key];
  if (v.stipple) m.stipple = v.stipple;
  return m;
}
const lmGrainIsPlainGraphite = v => v.pattern === 'graphite' && v.amount === 1 && v.gradient === 'none' && v.colorMode === 'single';

// Map a gradient over the non-transparent bounds, so other modifiers' padding doesn't move its stops.
function lmGrainGradient(v, data, w, h, points) {
  const shape = v.gradient === 'none' && v.colorMode === 'gradient' ? 'linear' : v.gradient;
  if (shape === 'none') return () => 1;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0, o = 4 * y * w + 3; x < w; x++, o += 4) {
    if (!data[o]) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  if (x1 <= x0) return () => 0;
  const width = x1 - x0, height = y1 - y0;
  const a = (v.gradientAngle % 360) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const span = Math.max(1, Math.abs(ca) * width + Math.abs(sa) * height);
  const start = Math.min(v.start, v.end), end = Math.max(v.start, v.end);
  const repetitions = Math.round(v.repeat), flip = v.reverse !== (v.end < v.start);
  const ease = v.stops ? GRAIN_CURVES.linear : GRAIN_CURVES[v.curve];
  const [a0, b0] = points || [[0, 0], [0, 0]];
  const dxLine = b0[0] - a0[0], dyLine = b0[1] - a0[1], length2 = dxLine ** 2 + dyLine ** 2;
  return (x, y) => {
    const dx = x + 0.5 - x0 - v.centerX * width, dy = y + 0.5 - y0 - v.centerY * height;
    const along = (ca * dx + sa * dy) / span;
    let t = along + 0.5;
    if (shape === 'reflected') t = 2 * Math.abs(along);
    if (shape === 'radial') t = Math.hypot(2 * dx / width, 2 * dy / height);
    if (shape === 'diamond') t = Math.abs(2 * dx / width) + Math.abs(2 * dy / height);
    if (shape === 'angular') t = ((Math.atan2(dy, dx) - a) / (2 * Math.PI) + 2) % 1;
    if (length2 > 0.0001) {
      const px = x + 0.5 - a0[0], py = y + 0.5 - a0[1];
      const along = (px * dxLine + py * dyLine) / length2;
      const across = (py * dxLine - px * dyLine) / length2;
      t = along;
      if (shape === 'radial') t = Math.hypot(along, across);
      if (shape === 'diamond') t = Math.abs(along) + Math.abs(across);
      if (shape === 'reflected') t = Math.abs(along);
      if (shape === 'angular') t = (Math.atan2(across, along) / (2 * Math.PI) + 1) % 1;
    }
    t = end === start ? +(t >= start) : grainClamp((t - start) / (end - start));
    if (repetitions > 1 && t < 1) t = (t * repetitions) % 1;
    return ease(flip ? 1 - t : t);
  };
}

const grainRgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
function lmGrainStopLut(stops, ease) {
  const ordered = stops.map(s => ({ ...s, rgb: grainRgb(s.color) })).sort((a, b) => a.at - b.at);
  let index = 0;
  return Array.from({ length: 256 }, (_, i) => {
    const t = i / 255;
    while (index < ordered.length - 1 && t >= ordered[index + 1].at) index++;
    const a = ordered[index], b = ordered[Math.min(index + 1, ordered.length - 1)];
    const u = a === b || b.at === a.at ? 0 : ease(grainClamp((t - a.at) / (b.at - a.at)));
    return {
      strength: grainMix(a.strength, b.strength, u),
      color: a.rgb.map((c, k) => grainMix(c, b.rgb[k], u)),
    };
  });
}

function lmGrainRamp(v) {
  const lut = v.stops && lmGrainStopLut(v.stops, GRAIN_CURVES[v.curve]);
  const palette = lmGrainPalette(v);
  return {
    strength: lut ? t => lut[Math.round(t * 255)].strength : t => grainMix(v.startStrength, v.endStrength, t),
    color: lut && v.colorMode === 'gradient' ? t => lut[Math.round(t * 255)].color : palette,
  };
}

function lmGrainPalette(v) {
  const a = grainRgb(v.colorA), b = grainRgb(v.colorB);
  if (v.colorMode === 'single') return () => a;
  const colors = Array.from({ length: 256 }, (_, i) => {
    const t = i / 255;
    if (v.colorMode === 'spectrum') {
      const h = (v.hue / 60 + 6 * t) % 6;
      const chroma = (1 - Math.abs(2 * v.lightness - 1)) * v.saturation;
      const m = v.lightness - chroma / 2;
      return [1, 5, 3].map(n => {
        const k = (h + n) % 6;
        return 255 * (m + chroma * Math.max(0, Math.min(k, 4 - k, 1)));
      });
    }
    const bias = 2 ** ((0.5 - v.colorBias) * 6);
    return a.map((c, k) => grainMix(c, b[k], t ** bias));
  });
  return t => colors[Math.round(grainClamp(t) * 255)];
}

// Use a triangular noise lattice for continuous textures. It avoids the rectangular blobs of interpolated grid values.
const GRAIN_DX = [1, Math.SQRT1_2, 0, -Math.SQRT1_2, -1, -Math.SQRT1_2, 0, Math.SQRT1_2];
const GRAIN_DY = [0, Math.SQRT1_2, 1, Math.SQRT1_2, 0, -Math.SQRT1_2, -1, -Math.SQRT1_2];
const GRAIN_SKEW = (Math.sqrt(3) - 1) / 2, GRAIN_UNSKEW = (3 - Math.sqrt(3)) / 6;
function lmGrainPattern(v) {
  const seed = Math.round(v.seed), random = (x, y, salt = 0) => lbHash(x, y, seed + salt);
  const corner = (i, j, x, y, salt) => {
    const falloff = 0.5 - x * x - y * y;
    if (falloff <= 0) return 0;
    const direction = (random(i, j, salt) * 8) | 0;
    const weight = falloff * falloff;
    return weight * weight * (GRAIN_DX[direction] * x + GRAIN_DY[direction] * y);
  };
  const noise = (x, y, salt = 0) => {
    const skew = (x + y) * GRAIN_SKEW, i = Math.floor(x + skew), j = Math.floor(y + skew);
    const unskew = (i + j) * GRAIN_UNSKEW;
    const u = x - i + unskew, q = y - j + unskew, ix = +(u >= q), iy = 1 - ix;
    return 0.5 + 35 * (corner(i, j, u, q, salt) +
      corner(i + ix, j + iy, u - ix + GRAIN_UNSKEW, q - iy + GRAIN_UNSKEW, salt) +
      corner(i + 1, j + 1, u - 1 + 2 * GRAIN_UNSKEW, q - 1 + 2 * GRAIN_UNSKEW, salt));
  };
  const marks = (x, y, kind) => {
    // Search neighbouring cells too, so a displaced mark continues across a cell boundary.
    const i = Math.floor(x), j = Math.floor(y);
    let peak = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const gx = i + dx, gy = j + dy;
      const u = x - gx - (random(gx, gy, 13) - 0.5) * 0.72 * v.jitter;
      const q = y - gy - (random(gx, gy, 29) - 0.5) * 0.72 * v.jitter;
      const r = random(gx, gy, 43);
      const d = kind === 'crystal' ? Math.abs(u) + Math.abs(q) : Math.hypot(u, q);
      const radius = kind === 'dust' ? 0.24 + 0.36 * r : kind === 'stipple' ? 0.57 : 0.38 + 0.24 * r;
      const weight = kind === 'dust' ? r ** 2 : 1;
      peak = Math.max(peak, grainClamp((radius - d) / 0.2) * weight);
    }
    return peak;
  };
  const patterns = {
    film: (x, y) => noise(x * 1.32, y * 1.32) * 0.61 + noise(x * 2.45 + 9.2, y * 2.45, 31) * 0.31 +
      noise(x * 0.43, y * 0.43, 18) * 0.08,
    gaussian: (x, y) => (noise(x * 0.88, y * 0.88) + noise(x + 12.3, y + 9.1, 5) + noise(x - 17.3, y, 17)) / 3,
    speckle: (x, y) => marks(x, y, 'speckle'),
    dust: (x, y) => marks(x, y, 'dust'),
    salt: (x, y) => random(Math.floor(x), Math.floor(y)) > 0.5 ? 1 : 0,
    paper: (x, y) => {
      const tooth = noise(x * 1.37, y * 1.5);
      const pulp = noise(x * 0.48 + 4.7, y * 0.78, 41);
      const fibres = noise(x * 0.38 + 17.2, y * 2.6, 53);
      return grainClamp(0.12 + tooth * 0.49 + pulp * 0.18 + fibres * 0.26 - 0.25 * Math.max(0, 0.5 - tooth));
    },
    stipple: (x, y) => marks(x, y, 'stipple'),
    fibres: (x, y) => noise(x * 0.19, y * 1.5) * 0.77 + noise(x, y, 19) * 0.23,
    scratches: (x, y) => grainClamp((noise(x * 0.1, y * 1.7) - 0.58) * 3.5),
    cloud: (x, y) => noise(x * 0.28, y * 0.28) * 0.84 + noise(x * 0.8, y * 0.8, 67) * 0.16,
    crystal: (x, y) => marks(x, y, 'crystal'),
    weave: (x, y) => {
      const i = Math.floor(x), j = Math.floor(y);
      const strand = (i + j) % 2 ? x - i : y - j;
      return Math.sin(Math.PI * strand) * (0.6 + random(i, j) * 0.4);
    },
  };
  return { pattern: patterns[v.pattern], noise };
}

function lmGrainPass(data, w, h, v, k, transform, layer) {
  if (!v.amount || (v.pattern !== 'graphite' && !v.density &&
    (v.gradient === 'none' || (v.startDensity === 0 && v.endDensity === 0)))) return null;
  const gradient = lmGrainGradient(v, data, w, h, lmGrainPixelPoints(v, layer, transform)), { strength: strengthAt, color: palette } = lmGrainRamp(v);
  if (v.pattern === 'graphite') return lmGrainGraphitePass(data, w, h, v, k, gradient, palette, strengthAt);
  const { pattern, noise } = lmGrainPattern(v);
  const continuous = ['film', 'gaussian', 'paper', 'fibres', 'cloud'].includes(v.pattern);
  const shadeOnly = v.blend === 'texture';
  const out = new Uint8ClampedArray(data);
  const px = k / Z100, a = (v.angle % 360) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const span = (continuous ? 0.27 : 0.065) + v.softness * 0.34;
  const originX = w / 2 + v.offsetX * px - 0.5, originY = h / 2 + v.offsetY * px - 0.5;
  const ramp = v.gradient !== 'none';
  const tint = v.blend === 'erode' || shadeOnly ? null : {
    normal: (src, ink) => ink,
    multiply: (src, ink) => src * ink / 255,
    screen: (src, ink) => 255 - (255 - src) * (255 - ink) / 255,
    overlay: (src, ink) => src < 128 ? 2 * src * ink / 255 : 255 - 2 * (255 - src) * (255 - ink) / 255,
  }[v.blend];
  const tonal = {
    shadows: l => (1 - l) ** 2, midtones: l => 4 * l * (1 - l), highlights: l => l ** 2,
  }[v.tonal];
  const fixedSize = !ramp || v.startSize === v.endSize;
  const pitch = v.size * px * (ramp ? v.startSize : 1);
  const clumpPitch = Math.max(0.5, v.clumpSize * px);
  for (let y = 0; y < h; y++) for (let x = 0, o = 4 * y * w; x < w; x++, o += 4) {
    const alpha = data[o + 3];
    if (!alpha) continue;
    const t = gradient(x, y);
    let strength = v.amount * (ramp ? strengthAt(t) : 1);
    if (tonal) {
      const l = (0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]) / 255;
      strength *= grainMix(1, tonal(l), v.tonalStrength);
    }
    const density = grainClamp(v.density * (ramp ? grainMix(v.startDensity, v.endDensity, t) : 1));
    if (!strength || !density) continue;
    const size = fixedSize ? pitch : v.size * px * grainMix(v.startSize, v.endSize, t);
    const sx = x - originX, sy = y - originY;
    // A varying size changes the frequency perpendicular to the gradient too. Limit subpixel grain to avoid aliasing.
    const step = Math.max(0.45, size), u = (sx * ca + sy * sa) / (step * v.stretch), q = (-sx * sa + sy * ca) / step;
    let n = pattern(u, q);
    if (v.detail) {
      const detail = noise(u * 2.35 + 13.7, q * 2.35 - 5.9, 71);
      n = continuous ? grainClamp(n + (detail - 0.5) * v.detail * 0.38) : n * (1 - v.detail * 0.42 * (1 - detail));
    }
    if (v.invert) n = 1 - n;
    n = grainClamp((n - 0.5) * v.contrast + 0.5);
    const threshold = 1 - density;
    let coverage = grainSmooth(grainClamp((n - threshold + span) / (2 * span)));
    coverage *= Math.min(1, density * 12);
    coverage = grainMix(0.5 * density, coverage, grainClamp((size - 0.4) / 0.65));
    if (v.clump) coverage *= grainMix(1, grainClamp((noise(sx / clumpPitch, sy / clumpPitch, 91) - 0.18) * 1.65), v.clump);
    if (shadeOnly) {
      // Modulate the artwork's luminance around its existing tone. Keep light and dark grains balanced.
      const resolved = grainClamp((size - 0.27) / 0.65);
      const delta = (n - 0.5) * strength * density * resolved * (0.18 + coverage * 0.22);
      for (let ch = 0; ch < 3; ch++) {
        const src = data[o + ch];
        out[o + ch] = src + delta * (delta < 0 ? src : 255 - src);
      }
      continue;
    }
    const mix = coverage * strength;
    if (!tint) { out[o + 3] = alpha * (1 - mix); continue; }
    const colorT = v.colorMode === 'gradient' ? t : v.colorMode === 'single' ? 0 : noise(u + 16.2, q - 11.4, 59);
    const color = palette(colorT);
    for (let ch = 0; ch < 3; ch++) out[o + ch] = grainMix(data[o + ch], tint(data[o + ch], color[ch]), mix);
  }
  return { canvas: stkFrom(out, w, h), ox: 0, oy: 0 };
}

function lmGrainGraphitePass(data, w, h, v, k, gradient, palette, strengthAt) {
  const result = stkMaterial(data, w, h, lmGrainGraphiteMaterial(v), k);
  const { canvas, ox, oy } = result, ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height, img = ctx.getImageData(0, 0, W, H), out = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = x - ox, sy = y - oy, o = 4 * (y * W + x);
    const src = sx >= 0 && sy >= 0 && sx < w && sy < h ? 4 * (sy * w + sx) : -1;
    const before = src < 0 ? 0 : data[src + 3], after = out[o + 3];
    if (!before && !after) continue;
    const t = gradient(sx, sy), amount = v.amount * (v.gradient === 'none' ? 1 : strengthAt(t));
    const a = before * (1 - amount), b = after * amount, alpha = a + b;
    if (alpha) {
      const color = v.colorMode === 'gradient' ? palette(t) : null;
      for (let ch = 0; ch < 3; ch++) {
        out[o + ch] = ((a ? data[src + ch] * a : 0) + (color ? color[ch] : out[o + ch]) * b) / alpha;
      }
    }
    out[o + 3] = alpha;
  }
  ctx.putImageData(img, 0, 0);
  return result;
}
/* ----- Grain controls ----- */
const GRAIN_UI = new WeakMap();

const GRAIN_PRESET_SWATCHES = new Map();
function lmGrainSwatch(id, settings) {
  if (!GRAIN_PRESET_SWATCHES.has(id)) {
    const w = 84, h = 32;
    const data = new Uint8ClampedArray(w * h * 4);
    const base = [120, 139, 182, 255];
    for (let i = 0; i < data.length; i += 4) data.set(base, i);
    const result = lmGrainPass(data, w, h, lmGrainClean(settings), Z100);
    const swatch = stkCanvas(w, h);
    swatch.getContext('2d').drawImage(result.canvas, -result.ox, -result.oy);
    GRAIN_PRESET_SWATCHES.set(id, swatch);
  }
  const canvas = stkCanvas(84, 32);
  canvas.getContext('2d').drawImage(GRAIN_PRESET_SWATCHES.get(id), 0, 0);
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

function lmGrainStopEditor(v, state, { set, row, ramp, showColour }) {
  const defaults = () => [
    { at: 0, strength: v.startStrength, color: v.colorA },
    { at: 1, strength: v.endStrength, color: v.colorMode === 'gradient' ? v.colorB : v.colorA },
  ];
  const stops = v.stops || defaults();
  let selected = Math.min(state.stop ?? 0, stops.length - 1);
  const strip = mk('div', { className: 'grain-stop-strip' });
  const track = mk('div', { className: 'grain-stop-track' });
  const canvas = mk('canvas', { width: 256, height: 1 });
  canvas.setAttribute('aria-hidden', 'true');
  track.append(canvas);
  strip.append(track);
  const handles = stops.map((stop, i) => {
    const handle = mk('button', { type: 'button', className: 'grain-stop' });
    handle.onclick = e => { e.stopPropagation(); select(i); };
    handle.onkeydown = e => {
      if (!['ArrowLeft', 'ArrowRight', 'Delete', 'Backspace'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      select(i);
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!remove.disabled) remove.click();
        return;
      }
      checkpoint();
      commit('at', stop.at + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.1 : 0.01));
      propDone();
    };
    let pointer = null;
    handle.onpointerdown = e => {
      if (e.button !== 0 || pointer !== null) return;
      e.preventDefault();
      select(i);
      handle.focus();
      pointer = { id: e.pointerId, x: e.clientX, at: stop.at, moved: false };
      handle.setPointerCapture(e.pointerId);
    };
    handle.onpointermove = e => {
      if (pointer?.id !== e.pointerId) return;
      const delta = e.clientX - pointer.x;
      if (!pointer.moved && Math.abs(delta) < 2) return;
      if (!pointer.moved) propStart();
      pointer.moved = true;
      commit('at', pointer.at + delta / track.getBoundingClientRect().width);
      drawSoon();
    };
    handle.onlostpointercapture = e => {
      if (pointer?.id !== e.pointerId) return;
      if (pointer.moved) propEnd();
      pointer = null;
    };
    strip.append(handle);
    return handle;
  });
  const values = mk('div', { className: 'grain-stop-values' });
  const remove = mk('button', { type: 'button', className: 'grain-stop-action', textContent: 'Remove stop', disabled: stops.length <= 2 });
  remove.onclick = () => {
    if (stops.length <= 2) return;
    checkpoint();
    stops.splice(selected, 1);
    state.stop = Math.min(selected, stops.length - 1);
    set('stops', stops);
    propDone();
  };
  const add = at => {
    if (stops.length >= GRAIN_STOP_LIMIT) return;
    checkpoint();
    const current = lmGrainRamp(v);
    const sampleAt = v.stops ? at : GRAIN_CURVES[v.curve](at);
    const color = current.color(sampleAt).map(c => Math.round(c).toString(16).padStart(2, '0')).join('');
    state.stop = stops.length;
    stops.push({ at, strength: current.strength(sampleAt), color: v.colorMode === 'gradient' ? '#' + color : v.colorA });
    set('stops', stops);
    propDone();
    stkFill();
    stkPop.querySelector('.grain-stop[aria-pressed="true"]')?.focus();
  };
  track.title = 'Click the bar to add a stop';
  track.onclick = e => {
    const bounds = track.getBoundingClientRect();
    add(Math.round(100 * grainClamp((e.clientX - bounds.left) / bounds.width)) / 100);
  };
  const addButton = mk('button', { type: 'button', className: 'grain-stop-action', textContent: 'Add stop', disabled: stops.length >= GRAIN_STOP_LIMIT });
  addButton.onclick = () => {
    const points = [0, ...stops.map(s => s.at).sort((a, b) => a - b), 1];
    let best = 0;
    for (let i = 1; i < points.length - 1; i++) if (points[i + 1] - points[i] > points[best + 1] - points[best]) best = i;
    add(Math.round(50 * (points[best] + points[best + 1])) / 100);
  };
  const context = canvas.getContext('2d'), pixels = context.createImageData(256, 1);
  const refresh = () => {
    const sample = lmGrainRamp(v);
    for (let i = 0; i < 256; i++) {
      const t = v.stops ? i / 255 : GRAIN_CURVES[v.curve](i / 255);
      const color = v.colorMode === 'gradient' ? sample.color(t) : showColour ? grainRgb(v.colorA) : [167, 193, 255];
      pixels.data.set(color, i * 4);
      pixels.data[i * 4 + 3] = (ramp ? sample.strength(t) : 1) * 255;
    }
    context.putImageData(pixels, 0, 0);
    handles.forEach((handle, i) => {
      const stop = stops[i];
      handle.style.left = (stop.at * 100) + '%';
      handle.style.setProperty('--stop-color', showColour ? stop.color : '#a7c1ff');
      const label = 'Gradient stop ' + (i + 1);
      handle.setAttribute('aria-label', label);
      handle.setAttribute('aria-pressed', String(selected === i));
      handle.title = label + ' · ' + Math.round(stop.at * 100) + '%';
    });
  };
  const commit = (key, value) => {
    const stop = stops[selected];
    const next = key === 'at' ? Math.round(grainClamp(value) * 100) / 100 : value;
    if (stop[key] === next) return;
    if (key === 'color') {
      if (v.blend === 'texture') set('blend', 'normal');
      set('colorMode', 'gradient');
    }
    stop[key] = next;
    set('stops', stops);
    refresh();
    const field = values.querySelector('[aria-label="Stop position"]');
    if (field && key === 'at') {
      field.value = next;
      field.setAttribute('aria-valuetext', Math.round(next * 100) + '%');
      field.nextElementSibling.value = Math.round(next * 100) + '%';
    }
  };
  function select(index) {
    selected = state.stop = index;
    const stop = stops[index];
    values.replaceChildren(
      row('size', 'Stop position', 'at', stop, commit),
      ...(ramp ? [row('opacity', 'Stop strength', 'strength', stop, commit)] : []),
      ...(showColour ? [pRow('colour', 'Stop colour', pColor(() => stop.color, x => commit('color', x), 'Stop colour'))] : []),
    );
    refresh();
  }
  select(selected);
  return mk('div', { className: 'grain-stop-editor' }, strip, values,
    mk('div', { className: 'grain-stop-actions' }, addButton, remove));
}


function lmGrainRows(v, { live, card, layer }) {
  if (!GRAIN_UI.has(card)) GRAIN_UI.set(card, { open: new Set(v.gradient !== 'none' || v.colorMode === 'gradient' ? ['Gradient'] : []) });
  const state = GRAIN_UI.get(card);
  const graphite = v.pattern === 'graphite', ramp = v.gradient !== 'none';
  let graphiteLookField;
  const presetButtons = [], textureButtons = [];
  const syncChoices = () => {
    for (const [id, button] of presetButtons) button.setAttribute('aria-pressed', String(v.preset === id));
    for (const [id, button] of textureButtons) button.setAttribute('aria-pressed', String(v.pattern === id));
  };
  const set = (key, x) => {
    v[key] = x;
    v.preset = 'custom';
    syncChoices();
    if (Object.hasOwn(TGMaterial.GRAPHITE, key)) {
      v.gLook = 'custom';
      if (graphiteLookField) graphiteLookField.value = 'custom';
    }
    live();
  };
  const options = (icon, title, key, values = GRAIN_OPTIONS[key]) =>
    pSelect(icon, title, Object.entries(values), () => v[key], x => set(key, x));
  const pc = x => Math.round(x * 100) + '%', px = x => (+x.toFixed(1)) + ' px';
  const mult = x => (+x.toFixed(2)) + 'x', degrees = x => Math.round(x) + '\u00b0';
  const integer = x => String(Math.round(x));
  // Stops can rebuild their controls after the modifier panel was first created.
  const limit = modifierLimit, scrub = (...args) => withModifierFields(() => pSlider(...args), limit);
  const row = (icon, title, key, step = 0.01, fmt = pc, spec = GRAIN_NUMBERS) =>
    scrub(icon, title, spec[key][0], spec[key][1], step,
      () => v[key] ?? spec[key][2], x => set(key, x), fmt);
  const color = (title, key) => pRow('colour', title, pColor(() => v[key], x => set(key, x), title));
  const toggle = (title, key) => {
    const input = mk('input', { type: 'checkbox', checked: v[key] });
    input.setAttribute('aria-label', title);
    input.addEventListener('change', () => { checkpoint(); set(key, input.checked); propDone(); });
    return mk('label', { className: 'grain-check' }, input, title);
  };
  const group = (name, ...rows) => {
    const details = mk('details', { className: 'grain-group', open: state.open.has(name) },
      mk('summary', { textContent: name }), ...rows);
    details.addEventListener('toggle', () => {
      if (!details.isConnected) return;
      if (details.open) state.open.add(name);
      else state.open.delete(name);
    });
    return details;
  };
  const tiles = (label, className) => {
    const grid = mk('div', { className: 'grain-presets ' + className });
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', label);
    return grid;
  };
  const tile = (name, description, swatch, apply) => {
    const button = mk('button', { type: 'button', title: description }, swatch,
      mk('strong', { textContent: name }), mk('span', { textContent: description }));
    button.setAttribute('aria-label', name);
    button.onclick = apply;
    return button;
  };
  const starters = tiles('Starting looks', 'grain-starters');
  const effects = tiles('Specialty presets', 'grain-specialty');
  for (const [id, [name]] of Object.entries(GRAIN_PRESETS)) {
    const starter = GRAIN_STARTERS[id];
    const [label, description] = starter || [name, {
      print: 'Two-colour ink dots', fibres: 'Soft brushed streaks', gradient: 'Speckles that fade across the layer',
    }[id]];
    const button = tile(label, description, lmGrainSwatch('preset:' + id, { preset: id }), () => {
      if (v.preset === id) return;
      checkpoint();
      const next = lmGrainClean({ preset: id });
      for (const key of Object.keys(v)) delete v[key];
      Object.assign(v, next);
      if (v.gradient !== 'none' || v.colorMode === 'gradient') state.open.add('Gradient');
      else lmGrainCanvasEnd();
      syncChoices();
      live();
      propDone();
    });
    presetButtons.push([id, button]);
    (starter ? starters : effects).append(button);
  }
  const families = GRAIN_TEXTURES.map(([family, choices]) => {
    const grid = tiles(family, 'grain-textures');
    for (const [id, name, description] of choices) {
      const preview = { pattern: id, size: 3, amount: 0.9, detail: 0,
        colorMode: 'single', colorA: '#25232a', ...(id === 'graphite' && { amount: 1 }) };
      const button = tile(name, description, lmGrainSwatch('texture:' + id, preview), () => {
        if (v.pattern === id) return;
        checkpoint();
        set('pattern', id);
        if (id === 'graphite' && v.colorMode !== 'gradient') v.colorMode = 'single';
        propDone();
      });
      textureButtons.push([id, button]);
      grid.append(button);
    }
    return mk('div', { className: 'grain-texture-family' }, mk('h4', { textContent: family }), grid);
  });
  const textureName = GRAIN_TEXTURES.flatMap(([, choices]) => choices).find(([id]) => id === v.pattern)[1];
  const gallery = group('Browse textures',
    mk('p', { className: 'grain-hint', textContent: 'Pick a texture to keep your amount and gradient. Presets apply a complete look.' }),
    ...families, mk('h4', { textContent: 'Specialty presets' }), effects);
  gallery.classList.add('grain-gallery');
  gallery.querySelector('summary').append(mk('span', { className: 'grain-current-texture', textContent: textureName }));
  syncChoices();
  const g = (icon, title, key, step, fmt) => row(icon, title, key, step, fmt, TGMaterial.GRAPHITE);
  const basic = [
    starters,
    gallery,
    mk('p', { className: 'grain-hint', textContent: 'Drag values to adjust. Alt-drag for finer steps, or double-click to type.' }),
    row('opacity', 'Amount: overall strength of the grain', 'amount'),
    ...(graphite ? [
      g('opacity', 'Tone', 'tone'), g('stipple', 'Paper tooth', 'paper'), g('size', 'Paper scale', 'paperSize', 0.1, px),
    ] : [
      row('size', 'Size: grain spacing at 100% zoom', 'size', 0.1, px),
      row('stipple', 'Density: how much of the layer carries grain', 'density'),
    ]),
  ];
  if (!ramp && (graphite || !['erode', 'texture'].includes(v.blend))) {
    if (v.colorMode !== 'gradient' && v.colorMode !== 'spectrum') basic.push(color('Grain colour', 'colorA'));
    if (v.colorMode === 'duo') basic.push(color('Second colour', 'colorB'));
  }

  const colourRamp = v.colorMode === 'gradient' && (graphite || !['erode', 'texture'].includes(v.blend));
  const { none, ...shapes } = GRAIN_OPTIONS.gradient;
  const gradientModes = { off: 'Off', ...shapes, ...(colourRamp && !ramp ? { none: 'Colour only (linear)' } : {}) };
  const gradient = [pSelect('width', 'Gradient shape', Object.entries(gradientModes), () =>
    ramp || colourRamp ? v.gradient : 'off', x => {
    if (x === 'off') {
      lmGrainCanvasEnd();
      if (colourRamp) {
        if (v.stops) v.colorA = [...v.stops].sort((a, b) => a.at - b.at)[0].color;
        set('colorMode', 'single');
      }
    }
    set('gradient', x === 'off' ? 'none' : x);
  })];
  const directions = mk('div', { className: 'grain-directions' });
  directions.setAttribute('role', 'group');
  directions.setAttribute('aria-label', 'Quick fades');
  for (const [label, shape, angle] of [
    ['Left → Right', 'linear', 0], ['Top → Bottom', 'linear', 90], ['Centre → Edge', 'radial', 0],
  ]) {
    const button = mk('button', { type: 'button', textContent: label });
    button.setAttribute('aria-label', label);
    button.onclick = () => {
      checkpoint();
      Object.assign(v, { gradient: shape, gradientAngle: angle, centerX: 0.5, centerY: 0.5,
        start: 0, end: 1, startStrength: 0, endStrength: 1, repeat: 1, reverse: false });
      delete v.points;
      if (v.stops) {
        v.stops = v.stops.map(stop => ({ ...stop, strength: stop.at }));
      }
      set('curve', 'smooth');
      propDone();
    };
    directions.append(button);
  }
  gradient.unshift(directions);
  if (ramp || colourRamp) {
    const stopEditor = lmGrainStopEditor(v, state, { ramp, showColour: graphite || v.blend !== 'erode', set,
      row: (icon, title, key, stop, change) => scrub(icon, title, 0, 1, 0.01, () => stop[key], x => change(key, x), pc) });
    const onCanvas = mk('input', { type: 'checkbox', checked: lmGrainCanvasActive(card) });
    onCanvas.setAttribute('aria-label', 'Draw on canvas');
    onCanvas.onchange = () => {
      GRAIN_CANVAS = onCanvas.checked ? { layer, card } : null;
      syncCursor();
      draw();
    };
    gradient.push(stopEditor, mk('label', { className: 'grain-check' }, onCanvas, 'Draw on canvas'),
      ...(onCanvas.checked ? [mk('p', { className: 'grain-hint', textContent: 'Drag from where the gradient starts to where it ends. Drag either point to move it.' })] : []));
    gradient.push(toggle('Reverse gradient', 'reverse'),
      group('More gradient settings',
        ...(!v.points && !['radial', 'diamond'].includes(v.gradient) ? [row('turns', 'Angle', 'gradientAngle', 1, degrees)] : []),
        ...(!v.points ? [row('offx', 'Centre left to right', 'centerX'), row('offy', 'Centre top to bottom', 'centerY')] : []),
        row('size', 'Start position', 'start'), row('size', 'End position', 'end'),
        row('stipple', 'Repeats', 'repeat', 1, integer), options('opacity', 'Fade style', 'curve'),
        ...(ramp && !graphite ? [
          row('stipple', 'Start density', 'startDensity', 0.01, mult),
          row('stipple', 'End density', 'endDensity', 0.01, mult),
          row('size', 'Start size', 'startSize', 0.01, mult),
          row('size', 'End size', 'endSize', 0.01, mult),
        ] : []),
        ...(colourRamp && !v.stops ? [row('colour', 'Colour balance', 'colorBias')] : [])));
  } else {
    gradient.push(mk('p', { className: 'grain-hint', textContent: 'Choose a direction or shape to turn on the gradient.' }));
  }

  const advanced = graphite ? [
    pSelect('stipple', 'Graphite look', [...Object.entries(TGMaterial.GRAPHITE_LOOKS).map(([id, o]) => [id, o.name]), ['custom', 'Custom']],
      () => v.gLook || 'custom', x => {
        const look = TGMaterial.GRAPHITE_LOOKS[x];
        if (look) for (const key of Object.keys(TGMaterial.GRAPHITE)) if (look[key] !== undefined) v[key] = look[key];
        set('gLook', x);
      }),
    group('Strands & edges',
      g('opacity', 'Thin-strand fade', 'fade'), g('size', 'Graphite weight', 'weight', 0.5, px),
      g('stroke', 'Edge line', 'edgeLine'), g('size', 'Edge width', 'edgeSize', 0.1, px),
      g('stroke', 'Veins', 'vein'), g('size', 'Vein spacing', 'veinSize', 0.5, px),
      g('stipple', 'Edge wear', 'wear')),
    group('Marks & variation',
      g('blur', 'Smudge', 'smudge'), g('size', 'Smudge size', 'smudgeSize', 1, px),
      g('stipple', 'Streaks', 'streak'), g('turns', 'Streak angle', 'streakAngle', 1, degrees),
      g('rotate', 'Paper seed', 'paperSeed', 1, integer)),
  ] : [
    options('opacity', 'Blend mode', 'blend'), options('brightness', 'Where grain shows', 'tonal'),
    ...(v.tonal !== 'all' ? [row('opacity', 'Limit to selected tones', 'tonalStrength')] : []),
    group('Texture',
      row('contrast', 'Contrast: separation between grain peaks and valleys', 'contrast', 0.05, mult),
      row('blur', 'Softness: how gently grains meet the artwork', 'softness'),
      row('stipple', 'Fine detail: add a second, finer grain', 'detail'),
      row('rotate', 'Seed: change the grain pattern', 'seed', 1, integer),
      toggle('Invert texture', 'invert')),
    group('Grain shape & position',
      row('width', 'Stretch: elongate grains along the texture angle', 'stretch', 0.1, mult),
      row('turns', 'Texture angle', 'angle', 1, degrees),
      row('offx', 'Texture offset X', 'offsetX', 1, px), row('offy', 'Texture offset Y', 'offsetY', 1, px),
      ...(['speckle', 'stipple', 'dust', 'crystal'].includes(v.pattern) ?
        [row('stipple', 'Jitter: move grains away from the grid', 'jitter')] : []),
      row('stipple', 'Clumping: gather grain into patches', 'clump'),
      row('size', 'Clump size: average size of the patches', 'clumpSize', 1, px)),
  ];
  if (graphite) graphiteLookField = advanced[0].querySelector('select');
  if (!graphite && !ramp && !colourRamp && !['erode', 'texture'].includes(v.blend)) advanced.unshift(
    options('colour', 'Grain colours', 'colorMode', { duo: 'Two colours', single: 'Single colour', spectrum: 'Spectrum' }),
    ...(v.colorMode === 'duo' ? [row('colour', 'Colour balance', 'colorBias')] : []),
    ...(v.colorMode === 'spectrum' ? [row('colour', 'Hue shift', 'hue', 1, degrees),
      row('colour', 'Saturation', 'saturation'), row('brightness', 'Lightness', 'lightness')] : []));
  return [mk('div', { className: 'grain-panel' }, ...basic, group('Gradient', ...gradient), group('More texture settings', ...advanced))];
}
/* ----- Draw the gradient directly on the design ----- */
let GRAIN_CANVAS = null;

function lmGrainCanvasActive(card = stkOpen?.s) {
  return !!GRAIN_CANVAS && GRAIN_CANVAS.card === card && card.on !== false;
}

function lmGrainCanvasEnd() {
  if (!GRAIN_CANVAS) return false;
  GRAIN_CANVAS = null;
  syncCursor();
  drawSoon();
  return true;
}

function lmGrainWorldPoints(v, bounds) {
  return v.points?.map(([x, y]) => [
    grainMix(bounds[0], bounds[2], x), grainMix(bounds[1], bounds[3], y),
  ]);
}

function lmGrainPixelPoints(v, layer, transform) {
  if (!v.points || !layer || !fxPassAt || fxPassAt.t !== transform) return null;
  const bounds = layerBounds(layer);
  if (!bounds) return null;
  const { t, R, s, x0, y0, ox, oy } = fxPassAt;
  return lmGrainWorldPoints(v, bounds).map(([x, y]) => [
    (t.a * x + t.c * y + t.e - R[0]) * s - x0 + ox,
    (t.b * x + t.d * y + t.f - R[1]) * s - y0 + oy,
  ]);
}

function lmGrainCanvasDown(p, e) {
  if (!lmGrainCanvasActive()) return false;
  const mode = GRAIN_CANVAS, { layer, card } = mode, bounds = layerBounds(layer);
  if (!bounds || bounds[2] <= bounds[0] || bounds[3] <= bounds[1] || !layer.visible || layer.locked) {
    toast('Select an unlocked layer with artwork to draw a gradient.');
    return true;
  }
  e.preventDefault();
  if (stkPop.contains(document.activeElement)) document.activeElement.blur();
  const hit = lmGrainWorldPoints(card.v, bounds);
  const handle = hit?.findIndex(([x, y]) => Math.hypot(x - p.x, y - p.y) * view.z <= 11) ?? -1;
  const line = handle >= 0 ? hit : [[p.x, p.y], [p.x, p.y]];
  const index = handle >= 0 ? handle : 1;
  mode.line = line;
  const move = ev => {
    if (ev.pointerId !== e.pointerId || GRAIN_CANVAS !== mode) return;
    const point = gpos(ev);
    line[index] = [point.x, point.y];
    drawSoon();
  };
  const finish = ev => {
    if (ev.pointerId !== e.pointerId) return;
    removeEventListener('pointermove', move, true);
    removeEventListener('pointerup', finish, true);
    removeEventListener('pointercancel', finish, true);
    if (GRAIN_CANVAS !== mode || !lmGrainCanvasActive(card)) return;
    mode.line = null;
    const point = gpos(ev);
    line[index] = [point.x, point.y];
    if (ev.type === 'pointercancel' || Math.hypot(line[0][0] - line[1][0], line[0][1] - line[1][1]) * view.z < 4 ||
      Math.hypot(point.x - p.x, point.y - p.y) * view.z < 2) {
      drawSoon();
      return;
    }
    checkpoint();
    card.v.points = line.map(([x, y]) => [
      (x - bounds[0]) / (bounds[2] - bounds[0]), (y - bounds[1]) / (bounds[3] - bounds[1]),
    ]);
    card.v = lmGrainClean({ ...card.v, preset: 'custom', start: 0, end: 1 });
    fxRev++;
    propDone();
    stkFill();
  };
  addEventListener('pointermove', move, true);
  addEventListener('pointerup', finish, true);
  addEventListener('pointercancel', finish, true);
  drawSoon();
  return true;
}

function lmGrainCanvasOverlay() {
  if (!lmGrainCanvasActive()) return;
  const { card, layer, line } = GRAIN_CANVAS, bounds = layerBounds(layer);
  if (!bounds) return;
  const points = line || lmGrainWorldPoints(card.v, bounds);
  if (!points) return;
  const screen = points.map(([x, y]) => [view.x + x * view.z, view.y + y * view.z]);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...screen[0]);
  ctx.lineTo(...screen[1]);
  ctx.strokeStyle = '#1b1e27';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const palette = card.v.colorMode === 'gradient' ? lmGrainRamp(card.v).color : null;
  screen.forEach(([x, y], i) => {
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = palette ? 'rgb(' + palette(card.v.reverse ? 1 - i : i).join(',') + ')' : '#548aff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  ctx.restore();
}
