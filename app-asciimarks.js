/* Typegen app: the ASCII modifier's poster tools (Add modifier › Surface › ASCII; the modifier itself is in app-layermods.js).
   Adds to its card, without changing how an old card draws:
   - Output › Cut out: the layer stays solid and each mark is punched out of it, so what is under it shows through.
   - Seed type › Shapes: geometric marks drawn as paths (dot, square, open square, cross, plus, ring, diamond, bars),
     typed as symbols (`AM_MARKS`), with a stroke weight; sharp at any zoom.
   - Tone from: the artwork (as before), a linear or radial gradient across the layer's box, or the distance in from its
     outline; Reverse flips it.
   - Smallest size: marks grow with their tone, from that share of the tile size up to the full size.
   - Blend: where one mark gives way to the next, the two are mixed (random or ordered dither) over that share of a band.
   - The Blueprint look sets all of these at once (white letters, marks from dots to crosses to open squares).
   A card uses the new pass (`amPass`) only when one of these is on (`amWanted`); otherwise app-layermods.js's lmAscii
   draws it, unchanged. Data: extra fields on the card's `v` (`amClean`). Shares one scope with the other app files. */

/* ---------------- the marks ---------------- */
// symbol → how it is drawn, in a box of side s centred on the cell (lw: the stroke weight)
const AM_MARKS = {
  '·': { name: 'Dot', add: (p, x, y, s) => amDisc(p, x, y, s * 0.17) },
  '•': { name: 'Big dot', add: (p, x, y, s) => amDisc(p, x, y, s * 0.31) },
  '▪': { name: 'Small square', add: (p, x, y, s) => amRect(p, x, y, s * 0.36, s * 0.36) },
  '■': { name: 'Square', add: (p, x, y, s) => amRect(p, x, y, s * 0.62, s * 0.62) },
  '□': { name: 'Open square', add: (p, x, y, s, lw) => amFrame(p, x, y, s * 0.62, lw) },
  '×': { name: 'Cross', add: (p, x, y, s, lw) => { amBar(p, x, y, s * 0.68, lw, Math.PI / 4); amBar(p, x, y, s * 0.68, lw, -Math.PI / 4); } },
  '+': { name: 'Plus', add: (p, x, y, s, lw) => { amBar(p, x, y, s * 0.62, lw, 0); amBar(p, x, y, s * 0.62, lw, Math.PI / 2); } },
  '○': { name: 'Ring', add: (p, x, y, s, lw) => amRing(p, x, y, s * 0.31, lw) },
  '◆': { name: 'Diamond', add: (p, x, y, s) => { const r = s * 0.36; p.moveTo(x, y - r); p.lineTo(x + r, y); p.lineTo(x, y + r); p.lineTo(x - r, y); p.closePath(); } },
  '-': { name: 'Dash', add: (p, x, y, s, lw) => amBar(p, x, y, s * 0.66, lw, 0) },
  '|': { name: 'Upright bar', add: (p, x, y, s, lw) => amBar(p, x, y, s * 0.66, lw, Math.PI / 2) },
  '/': { name: 'Slash', add: (p, x, y, s, lw) => amBar(p, x, y, s * 0.72, lw, -Math.PI / 4) },
};
// other ways of typing the same marks
const AM_ALIAS = { '.': '·', '∙': '·', '⋅': '·', 'o': '○', 'O': '○', 'x': '×', 'X': '×', '✕': '×', '#': '■', '█': '■', '◻': '□', '☐': '□', '▫': '▪', '◇': '◆', '♦': '◆', '—': '-', '–': '-', '_': '-', '\\': '/' };
const amDisc = (p, x, y, r) => { p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2); };
const amRect = (p, x, y, w, h) => { p.moveTo(x - w / 2, y - h / 2); p.lineTo(x + w / 2, y - h / 2); p.lineTo(x + w / 2, y + h / 2); p.lineTo(x - w / 2, y + h / 2); p.closePath(); };
// an open square as two rectangles wound opposite ways (filled nonzero: the middle stays empty)
function amFrame(p, x, y, side, lw) {
  const o = side / 2, i = Math.max(0, o - lw);
  amRect(p, x, y, side, side);
  if (i <= 0) return;
  p.moveTo(x - i, y - i); p.lineTo(x - i, y + i); p.lineTo(x + i, y + i); p.lineTo(x + i, y - i); p.closePath();
}
function amRing(p, x, y, r, lw) {
  amDisc(p, x, y, r + lw / 2);
  const ri = r - lw / 2;
  if (ri > 0) { p.moveTo(x + ri, y); p.arc(x, y, ri, 0, Math.PI * 2, true); }
}
function amBar(p, x, y, len, lw, a) {
  const c = Math.cos(a), s = Math.sin(a), hx = c * len / 2, hy = s * len / 2, nx = -s * lw / 2, ny = c * lw / 2;
  p.moveTo(x - hx + nx, y - hy + ny); p.lineTo(x + hx + nx, y + hy + ny); p.lineTo(x + hx - nx, y + hy - ny); p.lineTo(x - hx - nx, y - hy - ny); p.closePath();
}
// the marks typed in a Shapes field, in order, unknown symbols left out
const amShapes = text => Array.from(text || '').map(ch => AM_ALIAS[ch] || ch).filter(ch => AM_MARKS[ch]).slice(0, 32);

/* ---------------- settings ---------------- */
const AM_TONES = ['art', 'linear', 'radial', 'edge'];
const AM_BLUEPRINT = { output: 'cut', seedType: 'marks', shapes: '·▪×□', weight: 0.15, tone: 'linear', angle: 0, from: 0.08, to: 0.92,
  invert: false, sizeMin: 0.55, size: 0.95, blend: 0.55, dither: 'random', cell: 14, opacity: 1, shuffle: false, edge: 'clip',
  grid: true, gridEvery: 2, gridMargin: 4, gridWeight: 1, gridOpacity: 0.22, gridColor: '#ffffff' };
function amClean(v, base) {
  const n = (x, d, lo, hi) => lmN(x ?? d, d, lo, hi);
  const seedType = ['chars', 'images', 'marks'].includes(v?.seedType) ? v.seedType : base.images ? 'images' : 'chars';
  const output = ['overlay', 'rebuild', 'cut'].includes(v?.output) ? v.output : base.rebuild ? 'rebuild' : 'overlay';
  const shapes = amShapes(v?.shapes).join('');
  return {
    ...base, seedType, output,
    images: seedType === 'images', rebuild: output === 'rebuild',      // (kept in step, so lmAscii and old readers agree)
    shapes: shapes || '·▪×□',
    weight: n(v?.weight, 0.15, 0.02, 0.5),
    tone: AM_TONES.includes(v?.tone) ? v.tone : 'art',
    angle: n(v?.angle, 0, -360, 360), from: n(v?.from, 0, -1, 2), to: n(v?.to, 1, -1, 2),
    cx: n(v?.cx, 0.5, -1, 2), cy: n(v?.cy, 0.5, -1, 2), depth: n(v?.depth, 40, 1, 4000),
    invert: v?.invert === true,
    sizeMin: n(v?.sizeMin, 1, 0.05, 1),
    blend: n(v?.blend, 0, 0, 1),
    dither: v?.dither === 'ordered' ? 'ordered' : 'random',
    // marks at the outline: 'free' they may spill past it (laid over) / are cut by it (cut out), 'clip' cut at it, 'whole' only whole cells
    edge: ['free', 'clip', 'whole'].includes(v?.edge) ? v.edge : 'free',
    // grid lines under the layer, on the marks' grid: every n cells, round the layer's box and `gridMargin` cells past it
    grid: v?.grid === true, gridEvery: Math.round(n(v?.gridEvery, 2, 1, 40)), gridMargin: Math.round(n(v?.gridMargin, 4, 0, 60)),
    gridWeight: n(v?.gridWeight, 1, 0.25, 40), gridOpacity: n(v?.gridOpacity, 0.22, 0, 1),
    gridColor: typeof v?.gridColor === 'string' && /^#[0-9a-f]{6}$/i.test(v.gridColor) ? v.gridColor : '#ffffff',
  };
}
// does the card need the new pass?
const amWanted = v => v.seedType === 'marks' || v.output === 'cut' || v.tone !== 'art' || v.blend > 0 || v.sizeMin < 1 || v.grid || v.edge !== 'free';

/* ---------------- tone per cell ---------------- */
// the box of the layer's painted pixels in the work canvas
function amBox(data, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w * 4 + 3; x < w; x++, i += 4) if (data[i] > 8) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}
// distance in from the outline, on a grid at most ~1 MP (f: work pixels per grid pixel)
function amEdgeField(data, w, h) {
  const f = Math.max(1, Math.ceil(Math.sqrt(w * h / 1e6))), W = Math.ceil(w / f) + 2, H = Math.ceil(h / f) + 2;
  const site = new Uint8Array(W * H).fill(1);
  for (let y = 0; y < H - 2; y++) for (let x = 0; x < W - 2; x++) {
    const i = (Math.min(h - 1, y * f + (f >> 1)) * w + Math.min(w - 1, x * f + (f >> 1))) * 4 + 3;
    if (data[i] >= 128) site[(y + 1) * W + x + 1] = 0;
  }
  const { d } = lmEdt(site, W, H);
  return (x, y) => {
    const gx = Math.max(0, Math.min(W - 1, Math.round(x / f) + 1)), gy = Math.max(0, Math.min(H - 1, Math.round(y / f) + 1));
    return d[gy * W + gx] * f;
  };
}
// a function (cell centre in work px) → tone 0..1 for the gradient and edge sources
function amToneField(data, w, h, v, k) {
  const box = amBox(data, w, h);
  if (!box) return null;
  const span = (p, a, b) => (b - a ? (p - a) / (b - a) : 0);
  const map = p => Math.max(0, Math.min(1, span(p, v.from, v.to)));
  if (v.tone === 'linear') {
    const a = v.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const ps = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => x * c + y * s);
    const lo = Math.min(...ps), hi = Math.max(...ps);
    return (x, y) => map(span(x * c + y * s, lo, hi));
  }
  if (v.tone === 'radial') {
    const cx = box[0] + (box[2] - box[0]) * v.cx, cy = box[1] + (box[3] - box[1]) * v.cy;
    const R = Math.max(...[[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => Math.hypot(x - cx, y - cy))) || 1;
    return (x, y) => map(Math.hypot(x - cx, y - cy) / R);
  }
  const at = amEdgeField(data, w, h), depth = Math.max(1, v.depth * k / Z100);
  return (x, y) => Math.max(0, Math.min(1, at(x, y) / depth));
}
const AM_BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
const amDither = (v, gx, gy) => (v.dither === 'ordered' ? (AM_BAYER[((gy & 7) << 3) | (gx & 7)] + 0.5) / 64 : lbHash(gx, gy, 7919));
// which seed a cell takes: its tone spread over the seeds, mixed with the next one over `blend` of a band
function amPick(v, tone, n, gx, gy) {
  if (n < 2) return 0;
  if (v.shuffle) return Math.floor(lbHash(gx, gy, v.seed) * n);
  if (v.tone === 'art' && n === 2 && !v.blend) return Number(tone >= v.split);
  const f = Math.max(0, Math.min(n - 1, tone * n - 0.5)), b = Math.floor(f), frac = f - b;
  if (b >= n - 1) return n - 1;
  const up = v.blend > 0 ? Math.max(0, Math.min(1, (frac - 0.5) / v.blend + 0.5)) : Number(frac >= 0.5);
  return b + Number(up > amDither(v, gx, gy));
}

/* ---------------- the pass ---------------- */
function amPass(data, w, h, v, k, t) {
  const art = v.tone === 'art', cut = v.output === 'cut', rebuild = v.output === 'rebuild';
  const seeds = v.seedType === 'marks' ? amShapes(v.shapes) : v.seedType === 'images' ? v.tiles : lmAsciiCharacters(v.characters);
  const [pitch, phaseX, phaseY, firstCol, firstRow] = lmAsciiGrid(v, k, t);
  const baseCell = typeof lmAsciiCell === 'function' ? lmAsciiCell(v, k) : Math.max(3, v.cell * k / Z100);
  const hasTiles = v.opacity && seeds.length, box = v.grid ? amBox(data, w, h) : null;
  const pad = Math.max(hasTiles ? Math.ceil(baseCell) : 0, box ? Math.ceil((v.gridMargin + 1) * pitch) : 0);
  const W = w + 2 * pad, H = h + 2 * pad, canvas = stkCanvas(W, H), g = canvas.getContext('2d');
  if (box) amGridLines(g, v, k, box, pad, pitch, phaseX, phaseY, firstCol, firstRow, W, H);
  // the layer itself, on its own canvas (cut out: the marks are taken out of it, so the grid shows through the holes)
  const layer = stkCanvas(W, H), lg = layer.getContext('2d');
  const source = cut ? 1 : rebuild ? 0 : v.source;
  if (source) { lg.globalAlpha = source; lg.drawImage(stkFrom(data, w, h), pad, pad); lg.globalAlpha = 1; }
  const field = !hasTiles || art ? null : amToneField(data, w, h, v, k);
  if (hasTiles && (art || field)) {
    const marks = amMarks(data, w, h, v, { seeds, pitch, phaseX, phaseY, firstCol, firstRow, baseCell, pad, W, H, field, cut, rebuild, art });
    if (cut) { lg.globalCompositeOperation = 'destination-out'; lg.globalAlpha = v.opacity; lg.drawImage(marks, 0, 0); }
    else {
      if (v.edge === 'clip') { const mg = marks.getContext('2d'); mg.globalCompositeOperation = 'destination-in'; mg.drawImage(stkFrom(data, w, h), pad, pad); }
      lg.globalAlpha = rebuild ? 1 : v.opacity; lg.drawImage(marks, 0, 0);
    }
    lg.globalAlpha = 1; lg.globalCompositeOperation = 'source-over';
  }
  g.drawImage(layer, 0, 0);
  return { canvas, ox: pad, oy: pad };
}

// grid lines on the marks' grid, every `gridEvery` cells, over the layer's box and `gridMargin` cells round it
function amGridLines(g, v, k, box, pad, pitch, phaseX, phaseY, firstCol, firstRow, W, H) {
  const step = v.gridEvery, lw = Math.max(1, Math.round(v.gridWeight * k / Z100)), m = v.gridMargin + 0.5, o = lw >> 1;
  const x0 = Math.max(0, box[0] - m * pitch + pad), x1 = Math.min(W, box[2] + m * pitch + pad);
  const y0 = Math.max(0, box[1] - m * pitch + pad), y1 = Math.min(H, box[3] + m * pitch + pad);
  // (cell j's left edge is at -phase + j * pitch in the layer's pixels; its grid column is first + j)
  const lines = (lo, hi, phase, first) => {
    const out = [], j0 = Math.ceil((lo - pad + phase) / pitch), j1 = Math.floor((hi - pad + phase) / pitch);
    for (let j = j0; j <= j1; j++) if ((((first + j) % step) + step) % step === 0) out.push(Math.round(-phase + j * pitch + pad));
    return out;
  };
  const xs = lines(x0, x1, phaseX, firstCol), ys = lines(y0, y1, phaseY, firstRow);
  if (!xs.length || !ys.length) return;
  const L = xs[0], R = xs[xs.length - 1], T = ys[0], B = ys[ys.length - 1];      // (the grid ends on its own lines)
  const p = new Path2D();
  for (const x of xs) p.rect(x - o, T - o, lw, B - T + lw);
  for (const y of ys) p.rect(L - o, y - o, R - L + lw, lw);
  g.globalAlpha = v.gridOpacity; g.fillStyle = v.gridColor; g.fill(p); g.globalAlpha = 1;
}

// every cell's mark on a canvas of its own: in the mark colour (black to cut with; each cell's own colour when rebuilt)
function amMarks(data, w, h, v, o) {
  const { seeds, pitch, phaseX, phaseY, firstCol, firstRow, baseCell, pad, W, H, field, cut, rebuild, art } = o;
  const canvas = stkCanvas(W, H), g = canvas.getContext('2d');
  const full = baseCell * v.size, n = seeds.length;
  g.fillStyle = cut ? '#000' : v.color;
  // how each kind of seed is drawn: marks go into one path (or one per cell when each has its own colour)
  let path = new Path2D(), drawSeed;
  if (v.seedType === 'marks') {
    drawSeed = (i, x, y, s, colour) => {
      if (!colour) { AM_MARKS[seeds[i]].add(path, x, y, s, Math.max(0.6, v.weight * s)); return; }
      const p = new Path2D(); AM_MARKS[seeds[i]].add(p, x, y, s, Math.max(0.6, v.weight * s)); g.fillStyle = colour; g.fill(p);
    };
  } else if (v.seedType === 'images') {
    const painters = new Map();      // (lmAsciiImagePainter draws at one size: one painter per size step)
    drawSeed = (i, x, y, s, colour, rgb) => {
      const key = Math.round(s * 4) / 4;
      let paint = painters.get(key);
      if (!paint) { paint = lmAsciiImagePainter(g, seeds, key, rebuild); painters.set(key, paint); }
      paint(i, x, y, ...(rgb || [0, 0, 0]));
    };
  } else {
    const lift = new Map();
    drawSeed = (i, x, y, s, colour) => {
      const px = Math.max(1, Math.round(s * 4) / 4);
      g.font = `600 ${px}px monospace`; g.textAlign = 'center';
      const key = i + '|' + px;
      if (!lift.has(key)) { const m = g.measureText(seeds[i]); lift.set(key, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); }
      if (colour) g.fillStyle = colour;
      g.fillText(seeds[i], x, y + lift.get(key));
    };
  }

  for (let y = -phaseY, gy = firstRow; y < h; y += pitch, gy++) {
    const top = Math.max(0, Math.round(y)), bottom = Math.min(h, Math.round(y + pitch));
    for (let x = -phaseX, gx = firstCol; x < w; x += pitch, gx++) {
      const left = Math.max(0, Math.round(x)), right = Math.min(w, Math.round(x + pitch));
      if (left >= right || top >= bottom) continue;
      let total = 0, peak = 0, coverage = 0, peakAlpha = 0, red = 0, green = 0, blue = 0;
      for (let row = top; row < bottom; row++) {
        for (let i = (row * w + left) * 4, end = (row * w + right) * 4; i < end; i += 4) {
          const alpha = data[i + 3];
          if (!alpha) continue;
          coverage += alpha; if (alpha > peakAlpha) peakAlpha = alpha;
          red += data[i] * alpha; green += data[i + 1] * alpha; blue += data[i + 2] * alpha;
          if (art) {
            const tone = (255 - (2126 * data[i] + 7152 * data[i + 1] + 722 * data[i + 2]) / 10000) * alpha / (255 * 255);
            total += tone; if (tone > peak) peak = tone;
          }
        }
      }
      if (!coverage) continue;
      const area = (right - left) * (bottom - top), cover = coverage / (area * 255);
      if (v.edge === 'whole' && (cover < 0.97 || area < pitch * pitch * 0.9)) continue;      // (a cell the outline or the layer's border crosses)
      const cx = x + pitch / 2, cy = y + pitch / 2;
      let tone;
      if (art) {
        tone = 0.75 * total / area + 0.25 * peak;
        if (rebuild) tone = 1 - (2126 * red / coverage + 7152 * green / coverage + 722 * blue / coverage) / (255 * 10000);
        else { if (tone <= v.cutoff) continue; tone = (tone - v.cutoff) / (1 - v.cutoff || 1); }
      } else {
        if (!cut && v.edge === 'free' && cover < 0.45) continue;      // (laid over and free: only cells mostly inside; clipped or cut: the outline cuts them)
        tone = field(cx, cy);
      }
      if (v.invert) tone = 1 - tone;
      const i = amPick(v, tone, n, gx, gy);
      const s = full * (v.sizeMin + (1 - v.sizeMin) * tone);
      let colour = null, rgb = null;
      if (rebuild) {
        rgb = [Math.round(red / coverage), Math.round(green / coverage), Math.round(blue / coverage)];
        colour = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        g.globalAlpha = v.opacity * (0.80 * cover + 0.20 * peakAlpha / 255);
      }
      drawSeed(i, cx + pad, cy + pad, s, colour, rgb);
    }
  }
  if (v.seedType === 'marks' && !rebuild) g.fill(path);
  return canvas;
}

/* ---------------- the card ---------------- */
function amRows(v, controls) {
  const { live, redo } = controls, pct = x => Math.round(x * 100) + '%';
  const set = (key, x) => { v[key] = x; live(); };
  const row = (icon, title, key, lo, hi, step, fmt = pct) => pSlider(icon, title, lo, hi, step, () => v[key], x => set(key, x), fmt);
  const choose = (title, key, options, after) => pSelect('stipple', title, options, () => String(v[key]), x => {
    v[key] = x; if (after) after(x); live(); redo(); });
  const yesNo = (title, key) => choose(title, key, [['false', 'Off'], ['true', 'On']], x => { v[key] = x === 'true'; });
  const button = (text, title, run) => {
    const b = mk('button', { type: 'button', textContent: text, title });
    b.onclick = e => { e.stopPropagation(); checkpoint(); run(); redo(); };
    return b;
  };
  const text = (value, title, apply) => {
    const input = mk('input', { type: 'text', value, maxLength: 256, spellcheck: false, title });
    input.setAttribute('aria-label', title);
    input.onchange = () => { checkpoint(); apply(input.value); redo(); };
    input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
    return input;
  };
  const shapes = amShapes(v.shapes), chars = lmAsciiCharacters(v.characters);
  const count = v.seedType === 'marks' ? shapes.length : v.seedType === 'images' ? v.tiles.length : chars.length;
  const seedRows = v.seedType === 'images' ? lmAsciiImageRows(v, controls)
    : v.seedType === 'marks' ? [
      pRow('stipple', 'Shapes: in order from light to dark', text(v.shapes, 'Shapes in order from light to dark: type or click the symbols below',
        x => { v.shapes = amShapes(x).join('') || '·▪×□'; })),
      pRow('stipple', 'Add a shape', mk('div', { className: 'stk-ascii-tiles am-marks' }, ...Object.entries(AM_MARKS).map(([ch, m]) =>
        button(ch, 'Add ' + m.name, () => { v.shapes = amShapes(v.shapes + ch).join(''); })),
        button('⌫', 'Remove the last shape', () => { v.shapes = shapes.slice(0, -1).join('') || '·'; }))),
      row('width', 'Stroke weight: thickness of crosses, frames and rings, as a share of the mark', 'weight', 0.02, 0.5, 0.01),
    ] : [pRow('stipple', 'Characters: order from light to dark', text(v.characters, 'Enter up to 32 characters in order from light to dark',
      x => { v.characters = lmAsciiCharacters(x).join('') || '10'; }))];
  const toneRows = v.tone === 'linear' ? [
    row('turns', 'Gradient angle: 0° runs left to right, 90° top to bottom', 'angle', -360, 360, 1, x => Math.round(x) + '°'),
    row('size', 'Gradient start: where the lightest mark ends, across the layer', 'from', -1, 2, 0.01),
    row('size', 'Gradient end: where the darkest mark begins, across the layer', 'to', -1, 2, 0.01),
  ] : v.tone === 'radial' ? [
    row('offx', 'Centre across: share of the layer\'s width', 'cx', -1, 2, 0.01),
    row('offy', 'Centre down: share of the layer\'s height', 'cy', -1, 2, 0.01),
    row('size', 'Gradient start: distance from the centre where it begins', 'from', -1, 2, 0.01),
    row('size', 'Gradient end: distance from the centre where it reaches the last mark', 'to', -1, 2, 0.01),
  ] : v.tone === 'edge' ? [
    row('size', 'Depth: how far in from the outline the last mark is reached', 'depth', 1, 4000, 1, x => Math.round(x) + ' px'),
  ] : [];
  return [
    pRow('look', 'Looks', mk('div', { className: 'stk-ascii-tiles' },
      button('Blueprint', 'Blueprint: the shape stays solid, marks from dots to crosses to open squares are cut through it along a gradient',
        () => Object.assign(v, AM_BLUEPRINT, { images: false, rebuild: false })))),
    choose('Output', 'output', [['overlay', 'Overlay'], ['rebuild', 'Rebuild image'], ['cut', 'Cut out']], x => { v.rebuild = x === 'rebuild'; }),
    choose('Seed type', 'seedType', [['chars', 'Characters'], ['images', 'Images'], ['marks', 'Shapes']], x => { v.images = x === 'images'; }),
    ...seedRows,
    choose('Tone from: what decides which seed goes where', 'tone', [['art', 'Artwork'], ['linear', 'Linear gradient'], ['radial', 'Radial gradient'], ['edge', 'Distance from edge']]),
    ...toneRows,
    yesNo('Reverse: swap the light and dark ends', 'invert'),
    choose('Placement: reordering seeds changes their assigned tones', 'shuffle', [['false', 'By tone'], ['true', 'Seeded shuffle']], x => { v.shuffle = x === 'true'; }),
    ...(v.shuffle ? [row('stipple', 'Random seed', 'seed', 0, 9999, 1, String)] : []),
    row('size', 'Grid size: base spacing and tile size at 100% zoom', 'cell', 4, 120, 1, x => Math.round(x) + ' px'),
    ...('tightness' in v ? [row('size', 'Tightness: pack tiles closer without shrinking them', 'tightness', 0, Infinity, 0.01)] : []),
    row('size', 'Tile size: percentage of the base grid size', 'size', 0.25, 1, 0.01),
    row('size', 'Smallest size: the lightest marks shrink to this share and grow with their tone (100%: all the same)', 'sizeMin', 0.05, 1, 0.01),
    ...(!v.shuffle && count > 1 ? [
      row('stipple', 'Blend: mix neighbouring seeds where one gives way to the next', 'blend', 0, 1, 0.01),
      ...(v.blend > 0 ? [choose('Mix pattern', 'dither', [['random', 'Random'], ['ordered', 'Ordered']])] : []),
    ] : []),
    ...(v.tone === 'art' && v.output !== 'rebuild' ? [row('stipple', 'Highlight cutoff: leave brighter areas blank', 'cutoff', 0, 1, 0.01)] : []),
    ...(v.tone === 'art' && !v.shuffle && !v.blend && count === 2 ? [row('stipple', 'Tone threshold: above this darkness, use the second seed', 'split', 0, 1, 0.01)] : []),
    row('opacity', v.output === 'cut' ? 'Cut strength: how fully the marks cut through' : 'Tile opacity', 'opacity', 0, 1, 0.01),
    ...(v.output === 'overlay' ? [row('opacity', 'Artwork opacity', 'source', 0, 1, 0.01)] : []),
    ...(v.output === 'overlay' && v.seedType !== 'images' ? [pRow('colour', 'Mark colour', pColor(() => v.color, x => set('color', x), 'Mark colour'))] : []),
    v.output === 'cut'
      ? choose('Edge cells: marks the outline crosses', 'edge', [['clip', 'Cut at outline'], ['whole', 'Whole marks only']], x => { if (x === 'clip') v.edge = 'clip'; })
      : choose('Edge cells: marks the outline crosses', 'edge', [['free', 'Let marks spill'], ['clip', 'Cut at outline'], ['whole', 'Whole marks only']]),
    yesNo('Grid lines: a grid under the layer, on the same grid as the marks', 'grid'),
    ...(v.grid ? [
      row('size', 'Grid every: a line every so many cells', 'gridEvery', 1, 40, 1, x => Math.round(x) + (Math.round(x) === 1 ? ' cell' : ' cells')),
      row('size', 'Grid margin: how many cells past the layer the grid runs', 'gridMargin', 0, 60, 1, x => Math.round(x) + ' cells'),
      row('width', 'Grid weight: line thickness at 100% zoom', 'gridWeight', 0.25, 40, 0.25, x => Math.round(x * 100) / 100 + ' px'),
      row('opacity', 'Grid opacity', 'gridOpacity', 0, 1, 0.01),
      pRow('colour', 'Grid color', pColor(() => v.gridColor, x => set('gridColor', x), 'Grid color')),
    ] : []),
  ];
}

/* ---------------- wired into the ASCII modifier ---------------- */
{
  const m = LMOD.ascii, clean = m.clean, pass = m.pass, key = m.key, reach = m.reach;
  m.reach = v => Math.max(reach(v), v.grid ? (v.gridMargin + 1) * v.cell / Z100 : 0);
  m.clean = v => amClean(v, clean(v));
  m.pass = (data, w, h, v, k, t, l) => (amWanted(v) ? amPass(data, w, h, v, k, t) : pass(data, w, h, v, k, t, l));
  // (a mix by grid place needs the grid's first column and row in the cache key, as a shuffle does)
  m.key = (l, v, k, t) => (amWanted(v) ? lmAsciiGrid(v, k, t).slice(0, 5).join(',') : key(l, v, k, t));
  m.rows = amRows;
  m.words += ' blueprint halftone cut out knockout marks dots crosses squares gradient poster grid';
}
