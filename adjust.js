/* TGAdjust: adjustment layers as data and as pixel maths (Photoshop's Adjustments, by the same names).
   An adjustment is { type, ...settings }; `map(adj)` turns it into one plain colour function, (r, g, b) 0..1 -> [r, g, b],
   and `make(adj)` bakes that function into what a renderer needs:
     kind 'curves'  three 256-entry tables, one per channel (Levels, Curves, Exposure, Brightness / Contrast, Invert, Posterize)
     kind 'tone'    one 256-entry RGB table looked up by brightness (Threshold, Gradient Map)
     kind 'cube'    a CUBE³ colour cube, read trilinearly (everything that mixes the channels)
   so the processor (`apply`) and the graphics card (adjust-gpu.js) read the same tables and agree.
   The formulas are written from Photoshop's documented behaviour and the settings' ranges, not from its code.
   No DOM. App side: app-adjust.js. Test: node --test _test/adjust.test.js */
(function (root) {
  'use strict';
  const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
  const num = (v, lo, hi, d) => (Number.isFinite(+v) ? clamp(+v, lo, hi) : d);
  const CUBE = 33;

  /* ---------------- the adjustments: names, settings, defaults ---------------- */
  // each setting: [key, name, min, max, default, unit]; `extra` settings are cleaned by the type itself
  const TYPES = {
    brightnessContrast: { name: 'Brightness/Contrast', set: [['brightness', 'Brightness', -150, 150, 0, ''], ['contrast', 'Contrast', -50, 100, 0, '']] },
    levels: { name: 'Levels', set: [['inBlack', 'Shadows in', 0, 253, 0, ''], ['gamma', 'Midtones', 0.1, 9.99, 1, ''], ['inWhite', 'Highlights in', 2, 255, 255, ''], ['outBlack', 'Shadows out', 0, 255, 0, ''], ['outWhite', 'Highlights out', 0, 255, 255, '']], channel: true },
    curves: { name: 'Curves', set: [], channel: true },
    exposure: { name: 'Exposure', set: [['exposure', 'Exposure', -20, 20, 0, ''], ['offset', 'Offset', -0.5, 0.5, 0, ''], ['gamma', 'Gamma', 0.01, 9.99, 1, '']] },
    vibrance: { name: 'Vibrance', set: [['vibrance', 'Vibrance', -100, 100, 0, ''], ['saturation', 'Saturation', -100, 100, 0, '']] },
    hueSaturation: { name: 'Hue/Saturation', set: [['hue', 'Hue', -180, 180, 0, '°'], ['saturation', 'Saturation', -100, 100, 0, ''], ['lightness', 'Lightness', -100, 100, 0, '']], flags: [['colorize', 'Colourize', false]] },
    colorBalance: { name: 'Colour Balance', set: [['shC', 'Shadows: cyan to red', -100, 100, 0, ''], ['shM', 'Shadows: magenta to green', -100, 100, 0, ''], ['shY', 'Shadows: yellow to blue', -100, 100, 0, ''],
      ['miC', 'Midtones: cyan to red', -100, 100, 0, ''], ['miM', 'Midtones: magenta to green', -100, 100, 0, ''], ['miY', 'Midtones: yellow to blue', -100, 100, 0, ''],
      ['hiC', 'Highlights: cyan to red', -100, 100, 0, ''], ['hiM', 'Highlights: magenta to green', -100, 100, 0, ''], ['hiY', 'Highlights: yellow to blue', -100, 100, 0, '']], flags: [['preserveLuminosity', 'Preserve luminosity', true]] },
    blackAndWhite: { name: 'Black & White', set: [['red', 'Reds', -200, 300, 40, '%'], ['yellow', 'Yellows', -200, 300, 60, '%'], ['green', 'Greens', -200, 300, 40, '%'], ['cyan', 'Cyans', -200, 300, 60, '%'], ['blue', 'Blues', -200, 300, 20, '%'], ['magenta', 'Magentas', -200, 300, 80, '%']],
      flags: [['useTint', 'Tint', false]], colors: [['tint', 'Tint colour', '#e1d3b3']] },
    photoFilter: { name: 'Photo Filter', set: [['density', 'Density', 1, 100, 25, '%']], flags: [['preserveLuminosity', 'Preserve luminosity', true]], colors: [['color', 'Filter colour', '#ec8a00']] },
    channelMixer: { name: 'Channel Mixer', set: ['r', 'g', 'b'].flatMap(o => ['r', 'g', 'b', 'k'].map(i => [o + i, { r: 'Red', g: 'Green', b: 'Blue' }[o] + ' out: ' + { r: 'from red', g: 'from green', b: 'from blue', k: 'constant' }[i], -200, 200, o === i ? 100 : 0, '%'])), flags: [['monochrome', 'Monochrome', false]] },
    invert: { name: 'Invert', set: [] },
    posterization: { name: 'Posterize', set: [['levels', 'Levels', 2, 255, 4, '']] },
    thresholdClassEvent: { name: 'Threshold', set: [['level', 'Threshold level', 1, 255, 128, '']] },
    gradientMapClass: { name: 'Gradient Map', set: [], flags: [['reverse', 'Reverse', false]], colors: [['from', 'Shadows colour', '#000000'], ['to', 'Highlights colour', '#ffffff']] },
    selectiveColor: { name: 'Selective Colour', set: ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas', 'whites', 'neutrals', 'blacks'].flatMap(c => ['C', 'M', 'Y', 'K'].map(i => [c + i, c[0].toUpperCase() + c.slice(1) + ': ' + { C: 'cyan', M: 'magenta', Y: 'yellow', K: 'black' }[i], -100, 100, 0, '%'])), flags: [['absolute', 'Absolute', false]] },
  };
  const CHANNELS = ['rgb', 'r', 'g', 'b'];
  const LEVEL_DEF = Object.fromEntries(TYPES.levels.set.map(s => [s[0], s[4]]));
  const CURVE_DEF = [[0, 0], [255, 255]];
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const isHex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

  function cleanCurve(c) {
    const pts = (Array.isArray(c) ? c : []).filter(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1])).map(p => [Math.round(clamp(+p[0], 0, 255)), Math.round(clamp(+p[1], 0, 255))]).sort((a, b) => a[0] - b[0]);
    const all = pts.filter((p, i) => !i || p[0] > pts[i - 1][0]), out = all.length > 20 ? [...all.slice(0, 19), all[all.length - 1]] : all;      // (the editor makes 14 at most, as Photoshop’s; a drawn one brings 18. The last one stays)
    return out.length >= 2 ? out : CURVE_DEF.map(p => p.slice());
  }
  // an adjustment read from a file, every value checked; null: not one
  function clean(a) {
    const T = a && Object.hasOwn(TYPES, a.type) && TYPES[a.type];
    if (!T) return null;
    const out = { type: a.type };
    if (a.type === 'levels') for (const ch of CHANNELS) { const c = (a.ch && a.ch[ch]) || {}, o = {}; for (const [k, , lo, hi, d] of T.set) o[k] = num(c[k], lo, hi, d); (out.ch || (out.ch = {}))[ch] = o; }
    else if (a.type === 'curves') for (const ch of CHANNELS) (out.ch || (out.ch = {}))[ch] = cleanCurve(a.ch && a.ch[ch]);
    if (a.type === 'curves' && a.spline === 'natural') out.spline = 'natural';      // (how it runs between its points: curveFn)
    else for (const [k, , lo, hi, d] of T.set) out[k] = num(a[k], lo, hi, d);
    for (const [k, , d] of T.flags || []) out[k] = a[k] === undefined ? d : !!a[k];
    for (const [k, , d] of T.colors || []) out[k] = isHex(a[k]) ? a[k] : d;
    return out;
  }
  const create = type => clean({ type, ...(type === 'curves' ? { spline: 'natural' } : {}) });

  /* ---------------- one-channel curves ---------------- */
  // Through the points, flat past the ends. natural: a natural cubic spline held to 0..1, what Photoshop draws (measured on
  // files it made); else with no overshoot past a point (monotone cubic where it can be, Fritsch-Carlson), as curves made
  // before 25 November 2026 were drawn: they keep their look.
  function curveFn(points, natural) {
    const P = points.map(p => [p[0] / 255, p[1] / 255]), n = P.length;
    const at = f => x => {
      if (x <= P[0][0]) return P[0][1];
      if (x >= P[n - 1][0]) return P[n - 1][1];
      let i = 0;
      while (x > P[i + 1][0]) i++;
      return clamp(f(i, x));
    };
    if (natural) {
      const h = [], M = new Array(n).fill(0), al = new Array(n).fill(0), be = new Array(n).fill(0);
      for (let i = 0; i < n - 1; i++) h.push(P[i + 1][0] - P[i][0]);
      for (let i = 1; i < n - 1; i++) {
        const w = 2 * (h[i - 1] + h[i]) - h[i - 1] * al[i - 1];
        al[i] = h[i] / w;
        be[i] = (6 * ((P[i + 1][1] - P[i][1]) / h[i] - (P[i][1] - P[i - 1][1]) / h[i - 1]) - h[i - 1] * be[i - 1]) / w;
      }
      for (let i = n - 2; i > 0; i--) M[i] = be[i] - al[i] * M[i + 1];
      return at((i, x) => { const A = (P[i + 1][0] - x) / h[i], B = 1 - A; return A * P[i][1] + B * P[i + 1][1] + ((A * A * A - A) * M[i] + (B * B * B - B) * M[i + 1]) * h[i] * h[i] / 6; });
    }
    const d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (!d[i]) { m[i] = m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return at((i, x) => { const h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * P[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * P[i + 1][1] + (t3 - t2) * h * m[i + 1]; });
  }
  function levelsFn(c) {
    const b = c.inBlack / 255, w = Math.max(c.inWhite / 255, b + 1 / 255), g = 1 / c.gamma, o = c.outBlack / 255, p = c.outWhite / 255;
    return x => o + Math.pow(clamp((x - b) / (w - b)), g) * (p - o);
  }
  // per-channel function of a 'curves' kind adjustment: channel 0..2
  function channelFn(a, i) {
    switch (a.type) {
      case 'levels': { const own = levelsFn(a.ch[CHANNELS[i + 1]]), all = levelsFn(a.ch.rgb); return x => all(own(x)); }
      case 'curves': { const k = a.spline === 'natural', own = curveFn(a.ch[CHANNELS[i + 1]], k), all = curveFn(a.ch.rgb, k); return x => all(own(x)); }
      case 'exposure': { const k = Math.pow(2, a.exposure), g = 1 / a.gamma; return x => { const lin = Math.pow(x, 2.2); return clamp(Math.pow(Math.max(0, lin * k + a.offset), g / 2.2)); }; }
      // brightness moves the midtones and holds black and white (not the legacy shift); contrast is an S about the middle
      case 'brightnessContrast': {
        const g = Math.pow(2, -a.brightness / 100), k = a.contrast / 100;
        return x => {
          const y = Math.pow(x, g);
          if (k >= 0) { const s = y * y * (3 - 2 * y), s2 = s * s * (3 - 2 * s); return clamp(y + (k <= 0.5 ? (s - y) * k * 2 : (s - y) + (s2 - s) * (k - 0.5) * 2)); }
          return clamp(0.5 + (y - 0.5) * (1 + k));
        };
      }
      case 'invert': return x => 1 - x;
      case 'posterization': { const n = Math.round(a.levels); return x => Math.min(n - 1, Math.floor(x * 255 / 256 * n)) / (n - 1); }
      default: return null;
    }
  }

  /* ---------------- colour helpers ---------------- */
  const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
  // back into range round its own brightness (so a colour pushed past white keeps its brightness)
  function clip(r, g, b) {
    const l = lum(r, g, b), lo = Math.min(r, g, b), hi = Math.max(r, g, b);
    if (lo < 0) { const k = l / (l - lo || 1e-9); r = l + (r - l) * k; g = l + (g - l) * k; b = l + (b - l) * k; }
    if (hi > 1) { const k = (1 - l) / (hi - l || 1e-9); r = l + (r - l) * k; g = l + (g - l) * k; b = l + (b - l) * k; }
    return [clamp(r), clamp(g), clamp(b)];
  }
  const withLum = (r, g, b, l) => { const d = l - lum(r, g, b); return clip(r + d, g + d, b + d); };
  function toHsl(r, g, b) {
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1) || 1e-9);
    const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, clamp(s), l];
  }
  function fromHsl(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = h * 6, m = l - c / 2, k = c * (1 - Math.abs((x % 2) - 1));
    const t = x < 1 ? [c, k, 0] : x < 2 ? [k, c, 0] : x < 3 ? [0, c, k] : x < 4 ? [0, k, c] : x < 5 ? [k, 0, c] : [c, 0, k];
    return [t[0] + m, t[1] + m, t[2] + m];
  }

  /* ---------------- the colour function of each adjustment ---------------- */
  function map(adj) {
    const a = clean(adj);
    if (!a) return (r, g, b) => [r, g, b];
    const f0 = channelFn(a, 0);
    if (f0) { const f1 = channelFn(a, 1), f2 = channelFn(a, 2); return (r, g, b) => [f0(r), f1(g), f2(b)]; }
    switch (a.type) {
      case 'thresholdClassEvent': return (r, g, b) => { const v = Math.round(lum(r, g, b) * 255) >= a.level ? 1 : 0; return [v, v, v]; };
      case 'gradientMapClass': { const A = hexRgb(a.reverse ? a.to : a.from), B = hexRgb(a.reverse ? a.from : a.to); return (r, g, b) => { const t = lum(r, g, b); return [0, 1, 2].map(i => A[i] + (B[i] - A[i]) * t); }; }
      case 'hueSaturation': return (r, g, b) => {
        let [h, s, l] = toHsl(r, g, b);
        const sat = a.saturation / 100, li = a.lightness / 100;
        if (a.colorize) { h = ((a.hue % 360) + 360) % 360 / 360; s = clamp((a.saturation + 100) / 200); l = lum(r, g, b); }
        else { h = (((h + a.hue / 360) % 1) + 1) % 1; s = sat <= 0 ? s * (1 + sat) : s + (1 - s) * s * sat * (sat >= 1 ? 2 : 1 + sat); s = clamp(s); }
        l = li < 0 ? l * (1 + li) : l + (1 - l) * li;
        return fromHsl(h, s, l).map(v => clamp(v));
      };
      // vibrance: more for dull colours, less for skin tones; saturation: the same for all
      case 'vibrance': return (r, g, b) => {
        const hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = lum(r, g, b), cur = hi ? (hi - lo) / hi : 0;
        const h = toHsl(r, g, b)[0] * 360, skin = 1 - 0.5 * clamp(1 - Math.abs(h - 25) / 35);
        const k = (1 + a.saturation / 100) * (1 + a.vibrance / 100 * (a.vibrance > 0 ? (1 - cur) * skin : 1 - 0.4 * cur));
        return clip(l + (r - l) * k, l + (g - l) * k, l + (b - l) * k);
      };
      case 'colorBalance': return (r, g, b) => {
        const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
        const sh = clamp((1 / 3 - l) / 0.5 + 0.5) * 0.7, hi = clamp((l - 2 / 3) / 0.5 + 0.5) * 0.7, mi = clamp((l - 1 / 3) / 0.25 + 0.5) * clamp((2 / 3 - l) / 0.25 + 0.5) * 0.7;
        const add = (s, m, h) => (a[s] * sh + a[m] * mi + a[h] * hi) / 100;
        const R = r + add('shC', 'miC', 'hiC'), G = g + add('shM', 'miM', 'hiM'), B = b + add('shY', 'miY', 'hiY');
        return a.preserveLuminosity ? withLum(R, G, B, lum(r, g, b)) : [clamp(R), clamp(G), clamp(B)];
      };
      // each colour is grey plus a secondary (two channels share the top) plus a primary (the top one alone): each part
      // is weighted by its own slider
      case 'blackAndWhite': { const t = hexRgb(a.tint); return (r, g, b) => {
        const v = [[r, 'red'], [g, 'green'], [b, 'blue']].sort((x, y) => y[0] - x[0]), lo = v[2][0], mid = v[1][0], hi = v[0][0];
        const sec = { red: 'cyan', green: 'magenta', blue: 'yellow' }[v[2][1]];
        const y = clamp(lo + (mid - lo) * a[sec] / 100 + (hi - mid) * a[v[0][1]] / 100);
        return a.useTint ? withLum(t[0], t[1], t[2], y) : [y, y, y];
      }; }
      case 'photoFilter': { const c = hexRgb(a.color), d = a.density / 100; return (r, g, b) => {
        const R = r * (1 - d + d * c[0]), G = g * (1 - d + d * c[1]), B = b * (1 - d + d * c[2]);
        return a.preserveLuminosity ? withLum(R, G, B, lum(r, g, b)) : [R, G, B];
      }; }
      case 'channelMixer': return (r, g, b) => { const o = k => clamp((r * a[k + 'r'] + g * a[k + 'g'] + b * a[k + 'b'] + a[k + 'k']) / 100); const R = o('r'); return a.monochrome ? [R, R, R] : [R, o('g'), o('b')]; };
      // each colour range weighs in by how far the pixel is in it; the CMYK parts are moved by that much
      case 'selectiveColor': return (r, g, b) => {
        const hi = Math.max(r, g, b), lo = Math.min(r, g, b), mid = r + g + b - hi - lo, w = {};
        const top = hi === r ? 'reds' : hi === g ? 'greens' : 'blues', sec = lo === r ? 'cyans' : lo === g ? 'magentas' : 'yellows';
        w[top] = hi - mid; w[sec] = mid - lo;
        w.whites = clamp((lo - 0.5) * 2); w.blacks = clamp((0.5 - hi) * 2); w.neutrals = clamp(1 - (Math.abs(hi - 0.5) + Math.abs(lo - 0.5)));
        const out = [r, g, b].map((v, i) => {
          const c = 1 - v;
          let d = 0;
          for (const k in w) if (w[k] > 0) { const ink = a[k + 'CMY'[i]] / 100, kk = a[k + 'K'] / 100, t = (1 + ink) * kk + ink; d += w[k] * (a.absolute ? t : t * c); }
          return clamp(1 - clamp(c + d));
        });
        return out;
      };
    }
    return (r, g, b) => [r, g, b];
  }

  /* ---------------- baked: what a renderer reads ---------------- */
  const kindOf = a => (channelFn(a, 0) ? 'curves' : a.type === 'thresholdClassEvent' || a.type === 'gradientMapClass' ? 'tone' : 'cube');
  const kept = new Map();      // JSON -> baked, the last few
  function make(adj) {
    const a = clean(adj), key = JSON.stringify(a);
    if (kept.has(key)) return kept.get(key);
    const kind = kindOf(a), f = map(a), b8 = v => Math.round(clamp(v) * 255), out = { kind, key };
    if (kind === 'curves') {
      const t = (out.table = new Uint8Array(256 * 4)), fs = [0, 1, 2].map(i => channelFn(a, i));
      for (let i = 0; i < 256; i++) { for (let c = 0; c < 3; c++) t[i * 4 + c] = b8(fs[c](i / 255)); t[i * 4 + 3] = 255; }
    } else if (kind === 'tone') {
      const t = (out.table = new Uint8Array(256 * 4));
      for (let i = 0; i < 256; i++) { const v = f(i / 255, i / 255, i / 255); for (let c = 0; c < 3; c++) t[i * 4 + c] = b8(v[c]); t[i * 4 + 3] = 255; }
    } else {
      const n = CUBE, t = (out.cube = new Uint8Array(n * n * n * 4));
      let k = 0;
      for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = f(x / (n - 1), y / (n - 1), z / (n - 1)); t[k++] = b8(v[0]); t[k++] = b8(v[1]); t[k++] = b8(v[2]); t[k++] = 255; }
      out.size = n;
    }
    kept.set(key, out);
    while (kept.size > 24) kept.delete(kept.keys().next().value);
    return out;
  }
  // straight-alpha RGBA in place; alpha is left alone
  function apply(adj, d) {
    const B = make(adj);
    if (B.kind === 'curves') { const t = B.table; for (let i = 0; i < d.length; i += 4) { d[i] = t[d[i] * 4]; d[i + 1] = t[d[i + 1] * 4 + 1]; d[i + 2] = t[d[i + 2] * 4 + 2]; } return d; }
    if (B.kind === 'tone') { const t = B.table; for (let i = 0; i < d.length; i += 4) { const y = Math.min(255, Math.round(0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2])) * 4; d[i] = t[y]; d[i + 1] = t[y + 1]; d[i + 2] = t[y + 2]; } return d; }
    const t = B.cube, n = B.size, s = (n - 1) / 255, n2 = n * n;
    let lr = -1, lg = -1, lb = -1, or = 0, og = 0, ob = 0;      // (a run of one colour is worked out once)
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (r !== lr || g !== lg || b !== lb) {
        lr = r; lg = g; lb = b;
        const x = r * s, y = g * s, z = b * s, x0 = Math.min(n - 2, x | 0), y0 = Math.min(n - 2, y | 0), z0 = Math.min(n - 2, z | 0), fx = x - x0, fy = y - y0, fz = z - z0, p = (x0 + y0 * n + z0 * n2) * 4;
        const at = c => {
          const q = p + c, a = t[q] + (t[q + 4] - t[q]) * fx, e = t[q + n * 4] + (t[q + n * 4 + 4] - t[q + n * 4]) * fx;
          const q2 = q + n2 * 4, f = t[q2] + (t[q2 + 4] - t[q2]) * fx, h = t[q2 + n * 4] + (t[q2 + n * 4 + 4] - t[q2 + n * 4]) * fx;
          const u = a + (e - a) * fy, v = f + (h - f) * fy;
          return Math.round(u + (v - u) * fz);
        };
        or = at(0); og = at(1); ob = at(2);
      }
      d[i] = or; d[i + 1] = og; d[i + 2] = ob;
    }
    return d;
  }

  const api = { TYPES, CHANNELS, LEVEL_DEF, clean, create, map, make, apply, curveFn, cleanCurve, CUBE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TGAdjust = api;
})(typeof window !== 'undefined' ? window : globalThis);
