/* Grain modifier: settings, controls and seeded texture over the incoming layer pixels. */
const GRAIN_PATTERNS = {
  film: 'Film', gaussian: 'Gaussian', speckle: 'Speckles', dust: 'Dust', salt: 'Salt & pepper',
  paper: 'Paper tooth', stipple: 'Stipple', fibres: 'Fibres', scratches: 'Scratches',
  cloud: 'Clouds', crystal: 'Crystals', weave: 'Woven', graphite: 'Graphite',
};
const GRAIN_PRESETS = {
  film: ['Fine film', {}],
  print: ['Duotone print', { pattern: 'stipple', size: 3, density: 0.66, amount: 0.8, colorA: '#181b40', colorB: '#ff7a54' }],
  paper: ['Rough paper', { pattern: 'paper', size: 2.8, detail: 0.7, clump: 0.35, colorMode: 'single', colorA: '#624634' }],
  dust: ['Vintage dust', { pattern: 'dust', size: 4, amount: 0.85, density: 0.7, colorMode: 'single', colorA: '#fff1d0' }],
  fibres: ['Brushed fibres', { pattern: 'fibres', size: 2, stretch: 6, angle: -30, blend: 'screen' }],
  gradient: ['Gradient speckles', { pattern: 'speckle', size: 3.5, amount: 0.95, density: 0.75,
    gradient: 'linear', endStrength: 1, startStrength: 0, colorMode: 'gradient', colorA: '#5545fd', colorB: '#ffa550' }],
  graphite: ['Graphite study', { ...TGMaterial.PRESETS.graphite, pattern: 'graphite', colorMode: 'single', colorA: TGMaterial.PRESETS.graphite.tint, amount: 1 }],
};
const GRAIN_OPTIONS = {
  pattern: GRAIN_PATTERNS,
  blend: { normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', erode: 'Erode alpha' },
  colorMode: { duo: 'Two colours', single: 'Single colour', gradient: 'Gradient colours', spectrum: 'Spectrum' },
  gradient: { none: 'Off', linear: 'Linear', radial: 'Radial', diamond: 'Diamond', reflected: 'Reflected', angular: 'Angular' },
  curve: { smooth: 'Smooth', linear: 'Linear', easeIn: 'Ease in', easeOut: 'Ease out', step: 'Hard step' },
  tonal: { all: 'All tones', shadows: 'Shadows', midtones: 'Midtones', highlights: 'Highlights' },
};
const GRAIN_NUMBERS = {
  amount: [0, 1, 0.65], size: [0.3, 80, 1.65], density: [0, 1, 0.62],
  contrast: [0.1, 5, 1.6], softness: [0, 1, 0.36], detail: [0, 1, 0.3],
  stretch: [1, 24, 1], angle: [-180, 180, 0], seed: [0, 9999, 23],
  offsetX: [-500, 500, 0], offsetY: [-500, 500, 0], jitter: [0, 1, 0.6],
  clump: [0, 1, 0], clumpSize: [2, 300, 24],
  startStrength: [0, 1, 0], endStrength: [0, 1, 1],
  startDensity: [0, 2, 1], endDensity: [0, 2, 1], startSize: [0.1, 4, 1], endSize: [0.1, 4, 1],
  gradientAngle: [-180, 180, 0], centerX: [0, 1, 0.5], centerY: [0, 1, 0.5],
  start: [0, 1, 0], end: [0, 1, 1], repeat: [1, 8, 1],
  colorBias: [0, 1, 0.5], saturation: [0, 1, 0.85], lightness: [0, 1, 0.58], hue: [0, 360, 0],
  tonalStrength: [0, 1, 1],
};
const grainClamp = x => Math.max(0, Math.min(1, x));
const grainMix = (a, b, t) => a + (b - a) * t;
const grainSmooth = t => t * t * (3 - 2 * t);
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
function lmGrainGradient(v, data, w, h) {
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
  const a = v.gradientAngle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const span = Math.max(1, Math.abs(ca) * width + Math.abs(sa) * height);
  const start = Math.min(v.start, v.end), end = Math.max(v.start, v.end);
  const repetitions = Math.round(v.repeat), flip = v.reverse !== (v.end < v.start);
  const ease = { smooth: grainSmooth, easeIn: t => t * t, easeOut: t => t * (2 - t), step: t => +(t >= 0.5), linear: t => t }[v.curve];
  return (x, y) => {
    const dx = x + 0.5 - x0 - v.centerX * width, dy = y + 0.5 - y0 - v.centerY * height;
    const along = (ca * dx + sa * dy) / span;
    let t = along + 0.5;
    if (shape === 'reflected') t = 2 * Math.abs(along);
    if (shape === 'radial') t = Math.hypot(2 * dx / width, 2 * dy / height);
    if (shape === 'diamond') t = Math.abs(2 * dx / width) + Math.abs(2 * dy / height);
    if (shape === 'angular') t = ((Math.atan2(dy, dx) - a) / (2 * Math.PI) + 2) % 1;
    t = end === start ? +(t >= start) : grainClamp((t - start) / (end - start));
    if (repetitions > 1 && t < 1) t = (t * repetitions) % 1;
    return ease(flip ? 1 - t : t);
  };
}

const grainRgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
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

// The patterns share a seeded grid. Smooth patterns interpolate the grid; sparse patterns use individual jittered marks.
function lmGrainPattern(v) {
  const seed = Math.round(v.seed), random = (x, y, salt = 0) => lbHash(x, y, seed + salt);
  const noise = (x, y, salt = 0) => {
    const i = Math.floor(x), j = Math.floor(y), a = grainSmooth(x - i), b = grainSmooth(y - j);
    return grainMix(grainMix(random(i, j, salt), random(i + 1, j, salt), a),
      grainMix(random(i, j + 1, salt), random(i + 1, j + 1, salt), a), b);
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
    film: (x, y) => noise(x, y) * 0.72 + noise(x * 1.9, y * 1.9, 31) * 0.28,
    gaussian: (x, y) => (noise(x, y) + noise(x + 12.3, y + 9.1, 5) + noise(x - 17.3, y, 17)) / 3,
    speckle: (x, y) => marks(x, y, 'speckle'),
    dust: (x, y) => marks(x, y, 'dust'),
    salt: (x, y) => noise(Math.floor(x), Math.floor(y)) > 0.5 ? 1 : 0,
    paper: (x, y) => grainClamp(Math.abs(noise(x, y) - noise(x * 0.48, y * 0.48, 41)) * 2.6),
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

function lmGrainPass(data, w, h, v, k) {
  if (!v.amount || (v.pattern !== 'graphite' && !v.density &&
    (v.gradient === 'none' || (v.startDensity === 0 && v.endDensity === 0)))) return null;
  const gradient = lmGrainGradient(v, data, w, h), palette = lmGrainPalette(v);
  if (v.pattern === 'graphite') return lmGrainGraphitePass(data, w, h, v, k, gradient, palette);
  const { pattern, noise } = lmGrainPattern(v);
  const out = new Uint8ClampedArray(data);
  const px = k / Z100, a = v.angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const span = v.softness * 0.34 + 0.01;
  const originX = w / 2 + v.offsetX * px - 0.5, originY = h / 2 + v.offsetY * px - 0.5;
  const ramp = v.gradient !== 'none';
  const tint = v.blend === 'erode' ? null : {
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
    let strength = v.amount * (ramp ? grainMix(v.startStrength, v.endStrength, t) : 1);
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
    if (v.detail) n = grainMix(n, noise(u * 2.35, q * 2.35, 71), v.detail * 0.46);
    if (v.invert) n = 1 - n;
    n = grainClamp((n - 0.5) * v.contrast + 0.5);
    const threshold = 1 - density;
    let coverage = grainSmooth(grainClamp((n - threshold + span) / (2 * span)));
    coverage *= Math.min(1, density * 12);
    coverage = grainMix(0.5 * density, coverage, grainClamp((size - 0.4) / 0.65));
    if (v.clump) coverage *= grainMix(1, grainClamp((noise(sx / clumpPitch, sy / clumpPitch, 91) - 0.18) * 1.65), v.clump);
    const mix = coverage * strength;
    if (!tint) { out[o + 3] = alpha * (1 - mix); continue; }
    const colorT = v.colorMode === 'gradient' ? t : v.colorMode === 'single' ? 0 : noise(u + 16.2, q - 11.4, 59);
    const color = palette(colorT);
    for (let ch = 0; ch < 3; ch++) out[o + ch] = grainMix(data[o + ch], tint(data[o + ch], color[ch]), mix);
  }
  return { canvas: stkFrom(out, w, h), ox: 0, oy: 0 };
}

function lmGrainGraphitePass(data, w, h, v, k, gradient, palette) {
  const result = stkMaterial(data, w, h, lmGrainGraphiteMaterial(v), k);
  const { canvas, ox, oy } = result, ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height, img = ctx.getImageData(0, 0, W, H), out = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = x - ox, sy = y - oy, o = 4 * (y * W + x);
    const src = sx >= 0 && sy >= 0 && sx < w && sy < h ? 4 * (sy * w + sx) : -1;
    const before = src < 0 ? 0 : data[src + 3], after = out[o + 3];
    if (!before && !after) continue;
    const t = gradient(sx, sy), amount = v.amount * (v.gradient === 'none' ? 1 : grainMix(v.startStrength, v.endStrength, t));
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
const GRAIN_OPEN = new Set(['Texture']);
function lmGrainRows(v, { live }) {
  const graphite = v.pattern === 'graphite', ramp = v.gradient !== 'none';
  const set = (key, x) => {
    v[key] = x;
    v.preset = 'custom';
    if (Object.hasOwn(TGMaterial.GRAPHITE, key)) v.gLook = 'custom';
    live();
  };
  const options = (icon, title, key, values = GRAIN_OPTIONS[key]) =>
    pSelect(icon, title, Object.entries(values), () => v[key], x => {
      set(key, x);
      if (key === 'pattern' && x === 'graphite' && v.colorMode !== 'gradient') v.colorMode = 'single';
    });
  const pc = x => Math.round(x * 100) + '%', px = x => (+x.toFixed(1)) + ' px';
  const mult = x => (+x.toFixed(2)) + '×', degrees = x => Math.round(x) + '°';
  const row = (icon, title, key, step = 0.01, fmt = pc, spec = GRAIN_NUMBERS) =>
    pSlider(icon, title, spec[key][0], spec[key][1], step,
      () => v[key] ?? spec[key][2], x => set(key, x), fmt);
  const toggle = (icon, title, key) => pToggle(icon, title, () => v[key], x => set(key, x));
  const color = (title, key) => pRow('colour', title, pColor(() => v[key], x => set(key, x), title));
  const group = (name, ...rows) => {
    const details = mk('details', { className: 'grain-group', open: GRAIN_OPEN.has(name) },
      mk('summary', { textContent: name }), ...rows);
    details.addEventListener('toggle', () => {
      if (details.open) GRAIN_OPEN.add(name);
      else GRAIN_OPEN.delete(name);
    });
    return details;
  };
  const choices = [...Object.entries(GRAIN_PRESETS).map(([id, [name]]) => [id, name]), ['custom', 'Custom']];
  const rows = [
    pSelect('stipple', 'Preset', choices, () => v.preset, x => {
      if (x === 'custom') return set('preset', x);
      // Clear fields from the previous preset, including optional graphite settings.
      const next = lmGrainClean({ preset: x });
      for (const key of Object.keys(v)) delete v[key];
      Object.assign(v, next); live();
    }),
    options('stipple', 'Grain type', 'pattern'),
    row('opacity', 'Amount: overall strength of the grain', 'amount'),
  ];
  if (!graphite) {
    rows.push(group('Texture',
      row('size', 'Size: grain spacing at 100% zoom', 'size', 0.1, px),
      row('stipple', 'Density: how much of the layer carries grain', 'density'),
      row('contrast', 'Contrast: separation between grain peaks and valleys', 'contrast', 0.05, mult),
      row('blur', 'Softness: how gently grains meet the artwork', 'softness'),
      row('stipple', 'Fine detail: add a second, finer grain', 'detail'),
      row('rotate', 'Seed: change the grain pattern', 'seed', 1, x => String(Math.round(x))),
      toggle('opacity', 'Invert the texture', 'invert')),
    group('Shape & placement',
      row('width', 'Stretch: elongate grains along the texture angle', 'stretch', 0.1, mult),
      row('turns', 'Texture angle', 'angle', 1, degrees),
      row('offx', 'Texture offset X', 'offsetX', 1, px),
      row('offy', 'Texture offset Y', 'offsetY', 1, px),
      ...(['speckle', 'stipple', 'dust', 'crystal'].includes(v.pattern) ?
        [row('stipple', 'Jitter: move individual grains away from the grid', 'jitter')] : []),
      row('stipple', 'Clumping: gather grain into irregular patches', 'clump'),
      row('size', 'Clump size: average size of the patches', 'clumpSize', 1, px)));
  } else {
    const G = TGMaterial.GRAPHITE;
    const g = (icon, title, key, step, fmt) => row(icon, title, key, step, fmt, G);
    rows.push(group('Graphite',
      pSelect('stipple', 'Graphite look', [...Object.entries(TGMaterial.GRAPHITE_LOOKS).map(([id, o]) => [id, o.name]), ['custom', 'Custom']],
        () => v.gLook || 'custom', x => {
          const look = TGMaterial.GRAPHITE_LOOKS[x];
          if (look) for (const key of Object.keys(G)) if (look[key] !== undefined) v[key] = look[key];
          set('gLook', x);
        }),
      g('opacity', 'Tone', 'tone'), g('opacity', 'Thin-strand fade', 'fade'), g('size', 'Graphite weight', 'weight', 0.5, px),
      g('stroke', 'Edge line', 'edgeLine'), g('size', 'Edge width', 'edgeSize', 0.1, px),
      g('stroke', 'Veins', 'vein'), g('size', 'Vein spacing', 'veinSize', 0.5, px),
      g('stipple', 'Paper tooth', 'paper'), g('size', 'Paper scale', 'paperSize', 0.1, px),
      g('blur', 'Smudge', 'smudge'), g('size', 'Smudge size', 'smudgeSize', 1, px),
      g('stipple', 'Streaks', 'streak'), g('turns', 'Streak angle', 'streakAngle', 1, degrees),
      g('stipple', 'Edge wear', 'wear'), g('rotate', 'Paper seed', 'paperSeed', 1, x => String(Math.round(x)))));
  }
  rows.push(group('Colour & blend',
    ...(!graphite ? [options('opacity', 'Blend mode', 'blend')] : []),
    ...(v.blend === 'erode' && !graphite ? [] : [
      options('colour', 'Colour mode', 'colorMode', graphite ? { single: 'Single colour', gradient: 'Gradient colours' } : GRAIN_OPTIONS.colorMode),
      ...(v.colorMode !== 'spectrum' ? [color(v.colorMode === 'gradient' ? 'Start colour' : 'Grain colour', 'colorA')] : []),
      ...(['duo', 'gradient'].includes(v.colorMode) ? [
        color(v.colorMode === 'gradient' ? 'End colour' : 'Second colour', 'colorB'),
        row('colour', 'Colour bias: shift the balance between the two colours', 'colorBias')] : []),
      ...(v.colorMode === 'spectrum' ? [
        row('colour', 'Hue shift', 'hue', 1, degrees), row('colour', 'Saturation', 'saturation'),
        row('brightness', 'Lightness', 'lightness')] : []),
    ]),
    ...(!graphite ? [options('brightness', 'Tonal range', 'tonal'),
      ...(v.tonal !== 'all' ? [row('opacity', 'Tonal isolation: how much grain is confined to the selected range', 'tonalStrength')] : [])] : [])));
  const colorRamp = v.colorMode === 'gradient' && (graphite || v.blend !== 'erode');
  rows.push(group('Gradient',
    options('gradientOverlay', 'Gradient shape: fade the grain across the layer', 'gradient'),
    ...(ramp || colorRamp ? [
      ...(ramp ? [row('opacity', 'Start strength', 'startStrength'), row('opacity', 'End strength', 'endStrength')] : []),
      ...(ramp && !graphite ? [
        row('stipple', 'Start density multiplier', 'startDensity', 0.01, mult),
        row('stipple', 'End density multiplier', 'endDensity', 0.01, mult),
        row('size', 'Start size multiplier', 'startSize', 0.01, mult),
        row('size', 'End size multiplier', 'endSize', 0.01, mult),
      ] : []),
      ...(!['radial', 'diamond'].includes(v.gradient) ? [row('turns', 'Gradient angle', 'gradientAngle', 1, degrees)] : []),
      row('offx', 'Gradient centre X', 'centerX'), row('offy', 'Gradient centre Y', 'centerY'),
      row('size', 'Start position', 'start'), row('size', 'End position', 'end'),
      row('stipple', 'Gradient repeats', 'repeat', 1, x => String(Math.round(x))),
      options('opacity', 'Falloff curve', 'curve'),
      toggle('rotate', 'Reverse the gradient', 'reverse'),
    ] : [])));
  return rows;
}
