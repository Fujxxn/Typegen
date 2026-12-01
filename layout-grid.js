/* TGLayout: guide layouts (columns, rows, margins, baseline) and reading a layout grid out of a picture of a design.
   No DOM, no model: pure maths, tested with `node --test _test/layout-grid.test.js`.
   Layouts work in any unit (the app uses canvas units). Extraction works in the picture's pixels:
     backgroundOf -> inkMask -> textLines (glyph-sized pieces joined into lines) -> blocksOf (lines into paragraphs)
     -> inferGrid (margins, the column count and gutter that best explain the block edges, row guides, baseline).
   Lines read by text recognition (OCR) go through blocksOf / inferGrid the same way, with their words. */
(function (root) {
'use strict';

const median = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/* ---------------- layouts ---------------- */
// L = { cols, colGut, rows, rowGut, m: [top, right, bottom, left], base, baseOff } on box [x, y, w, h].
// -> { inner: [x0, y0, x1, y1], cols: [[x0, x1]], rows: [[y0, y1]], xs, ys (every edge, the box's own too), base: [y] }
function layoutLines(box, L) {
  const [bx, by, bw, bh] = box, m = (L && L.m) || [0, 0, 0, 0];
  const x0 = bx + (m[3] || 0), x1 = bx + bw - (m[1] || 0), y0 = by + (m[0] || 0), y1 = by + bh - (m[2] || 0);
  const split = (a, b, n, g) => {
    n = Math.max(1, Math.min(200, Math.round(n || 1)));
    g = Math.max(0, g || 0);
    let size = (b - a - (n - 1) * g) / n;
    if (!(size > 0)) { n = 1; g = 0; size = b - a; }
    const out = [];
    for (let i = 0; i < n; i++) out.push([a + i * (size + g), a + i * (size + g) + size]);
    return out;
  };
  const cols = x1 > x0 ? split(x0, x1, L && L.cols, L && L.colGut) : [], rows = y1 > y0 ? split(y0, y1, L && L.rows, L && L.rowGut) : [];
  const uniq = a => [...new Set(a.map(v => Math.round(v * 1e6) / 1e6))].sort((p, q) => p - q);
  const xs = uniq([bx, bx + bw, bx + bw / 2, ...cols.flat()]), ys = uniq([by, by + bh, by + bh / 2, ...rows.flat()]);
  const base = [];
  if (L && L.base > 0 && y1 > y0) {
    const step = L.base, off = ((L.baseOff || 0) % step + step) % step;
    for (let y = y0 + off; y <= y1 + 1e-9 && base.length < 4000; y += step) base.push(y);
  }
  return { inner: [x0, y0, x1, y1], cols, rows, xs, ys, base };
}

// ready-made layouts, sized from the box (w, h in the caller's units; px: units per design pixel)
const PRESETS = {
  'cols12': (w, h, px) => ({ cols: 12, colGut: 20 * px, rows: 1, rowGut: 0, m: [40 * px, 40 * px, 40 * px, 40 * px] }),
  'cols6': (w, h, px) => ({ cols: 6, colGut: 24 * px, rows: 1, rowGut: 0, m: [48 * px, 48 * px, 48 * px, 48 * px] }),
  'cols4': (w, h, px) => ({ cols: 4, colGut: 24 * px, rows: 1, rowGut: 0, m: [48 * px, 48 * px, 48 * px, 48 * px] }),
  'thirds': () => ({ cols: 3, colGut: 0, rows: 3, rowGut: 0, m: [0, 0, 0, 0] }),
  'modular': (w, h, px) => ({ cols: 6, colGut: 16 * px, rows: 6, rowGut: 16 * px, m: [48 * px, 48 * px, 48 * px, 48 * px] }),
  'baseline': (w, h, px) => ({ cols: 1, colGut: 0, rows: 1, rowGut: 0, m: [48 * px, 48 * px, 48 * px, 48 * px], base: 8 * px }),
};

/* ---------------- reading a picture ---------------- */
// px: RGBA bytes, w x h. The backdrop colour: the median of the border pixels.
function backgroundOf(px, w, h) {
  const r = [], g = [], b = [];
  const take = i => { r.push(px[i]); g.push(px[i + 1]); b.push(px[i + 2]); };
  const sx = Math.max(1, Math.floor(w / 200)), sy = Math.max(1, Math.floor(h / 200));
  for (let x = 0; x < w; x += sx) { take(x * 4); take(((h - 1) * w + x) * 4); }
  for (let y = 0; y < h; y += sy) { take(y * w * 4); take((y * w + w - 1) * 4); }
  return [median(r), median(g), median(b)];
}
// 1 where a pixel stands out from the backdrop (see-through pixels count as backdrop)
function inkMask(px, w, h, bg, thr = 60) {
  const m = new Uint8Array(w * h), t2 = thr * thr;
  for (let i = 0, k = 0; i < m.length; i++, k += 4) {
    if (px[k + 3] < 128) continue;
    const dr = px[k] - bg[0], dg = px[k + 1] - bg[1], db = px[k + 2] - bg[2];
    if (dr * dr + dg * dg + db * db > t2) m[i] = 1;
  }
  return m;
}
// 1 where a pixel stands out from the backdrop right round it, for backdrops that are not one flat colour (a gradient,
// grain, paper, a textured panel). On the brightness, smoothed a little so grain averages out: the backdrop of dark type is
// the picture with everything darker and narrower than a window taken away (a grey closing: max, then min, over a square
// about 1/30 of the picture across), of light type the same the other way (an opening); a pixel is ink where it is farther
// from it than the grain reaches. Anything wider than the window (panels, frames, a gradient) is backdrop
function localInkMask(px, w, h, thr = 60, want) {
  const n = w * h, Y = new Float32Array(n), S = new Float32Array(n);
  for (let i = 0; i < n; i++) Y[i] = px[i * 4 + 3] < 128 ? 255 : 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  {      // (3 x 3 mean: rows, then columns; edges repeat)
    const T = new Float32Array(n);
    for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) T[o + x] = (Y[o + (x ? x - 1 : 0)] + Y[o + x] + Y[o + (x < w - 1 ? x + 1 : x)]) / 3; }
    for (let y = 0; y < h; y++) { const a = (y ? y - 1 : 0) * w, b = y * w, c = (y < h - 1 ? y + 1 : y) * w; for (let x = 0; x < w; x++) S[b + x] = (T[a + x] + T[b + x] + T[c + x]) / 3; }
  }
  const r = Math.max(4, Math.round(Math.max(w, h) / 60));      // (window 2r + 1)
  const close = slide(slide(S, w, h, r, true), w, h, r, false), open = slide(slide(S, w, h, r, false), w, h, r, true);
  // dark type on a lighter backdrop, or light type on a darker one: the one whose ink is farthest in brightness from the
  // picture's typical brightness (read the wrong way round, the "ink" is the backdrop between letters: typical)
  const read = (D) => {
    // (the closing rides on the tips of the grain: the typical distance is that, and ink is well past its spread)
    const sample = []; for (let i = 0; i < n; i += 32) sample.push(D(i));
    const med = median(sample), mad = median(sample.map(v => Math.abs(v - med))) * 1.4826;
    const t = med + Math.max(thr * 0.4, mad * 5), m = new Uint8Array(n);
    let k = 0; for (let i = 0; i < n; i++) if (px[i * 4 + 3] >= 128 && D(i) > t) { m[i] = 1; k++; }
    return { m, k };
  };
  const dark = read(i => close[i] - S[i]), light = read(i => S[i] - open[i]);
  if (want) return (want === 'light' ? light : dark).m;      // (one of them, asked for: tests)
  const all = [], at = mm => { const v = []; for (let i = 0; i < n; i += 7) if (mm[i]) v.push(S[i]); return v; };
  for (let i = 0; i < n; i += 31) all.push(S[i]);
  const mid = median(all), dv = at(dark.m), lv = at(light.m), cd = dv.length ? mid - median(dv) : 0, cl = lv.length ? median(lv) - mid : 0;
  return (cl > cd ? light : dark).m;
}
// the max (big) or min of a (2r + 1) square round each pixel: rows, then columns (as rows of the picture turned), each in
// linear time (van Herk / Gil-Werman: running extremes forward within blocks of 2r + 1 and backward, any window is one of
// each); edges repeat
function slide(a, w, h, r, big) {
  const k = 2 * r + 1, N = Math.max(w, h) + 2 * r, v = new Float32Array(N), g = new Float32Array(N), hh = new Float32Array(N);
  const rows = (src, len, lines) => {
    const dst = new Float32Array(len * lines), L = len + 2 * r;
    for (let ln = 0, o = 0; ln < lines; ln++, o += len) {
      for (let i = 0; i < L; i++) { const j = i - r; v[i] = src[o + (j < 0 ? 0 : j >= len ? len - 1 : j)]; }
      if (big) {
        for (let i = 0; i < L; i++) g[i] = i % k && g[i - 1] > v[i] ? g[i - 1] : v[i];
        hh[L - 1] = v[L - 1]; for (let i = L - 2; i >= 0; i--) hh[i] = (i + 1) % k && hh[i + 1] > v[i] ? hh[i + 1] : v[i];
        for (let i = 0; i < len; i++) { const p = hh[i], q = g[i + 2 * r]; dst[o + i] = p > q ? p : q; }
      } else {
        for (let i = 0; i < L; i++) g[i] = i % k && g[i - 1] < v[i] ? g[i - 1] : v[i];
        hh[L - 1] = v[L - 1]; for (let i = L - 2; i >= 0; i--) hh[i] = (i + 1) % k && hh[i + 1] < v[i] ? hh[i + 1] : v[i];
        for (let i = 0; i < len; i++) { const p = hh[i], q = g[i + 2 * r]; dst[o + i] = p < q ? p : q; }
      }
    }
    return dst;
  };
  const turn = (src, cw, ch) => { const t = new Float32Array(cw * ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) t[x * ch + y] = src[y * cw + x]; return t; };
  return turn(rows(turn(rows(a, w, h), w, h), h, w), h, w);
}
// connected pieces of the mask (8-neighbour), each as a box with its pixel count
function pieces(m, w, h) {
  const lab = new Int32Array(w * h), out = [], st = new Int32Array(w * h);
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || lab[s]) continue;
    const id = out.length + 1;
    let n = 0, sp = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    st[sp++] = s; lab[s] = id;
    while (sp) {
      const i = st[--sp], x = i % w, y = (i - x) / w;
      n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (m[j] && !lab[j]) { lab[j] = id; st[sp++] = j; }
      }
    }
    out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n });
  }
  return out;
}
// A piece too big for a letter that is lines of type touching (heavy display type, tight leading): its rows of ink fall
// into bands split by thin rows, the bands of like height, each band broken into several letters along it. Its lines, or null
function stackLines(m, w, p) {
  const rows = new Float32Array(p.h);
  let ink = 0;
  for (let y = 0; y < p.h; y++) { let k = 0; const o = (p.y + y) * w + p.x; for (let x = 0; x < p.w; x++) k += m[o + x]; rows[y] = k; ink += k; }
  const dens = ink / (p.w * p.h);
  if (dens < 0.12 || dens > 0.8) return null;
  const peak = median(Array.from(rows).filter(v => v > 0)), low = peak * 0.3, bands = [];
  let y0 = -1;
  for (let y = 0; y <= p.h; y++) {
    const on = y < p.h && rows[y] > low;
    if (on && y0 < 0) y0 = y;
    if (!on && y0 >= 0) { if (y - y0 >= 4) bands.push([y0, y]); y0 = -1; }
  }
  if (bands.length < 2) return null;
  const hs = bands.map(b => b[1] - b[0]);
  if (Math.max(...hs) / Math.min(...hs) > 2.5) return null;
  const out = [];
  for (const [b0, b1] of bands) {
    let runs = 0, inRun = false, x0 = -1, x1 = -1;
    for (let x = 0; x < p.w; x++) {
      let k = 0; for (let y = b0; y < b1; y++) k += m[(p.y + y) * w + p.x + x];
      const on = k > (b1 - b0) * 0.08;
      if (on) { if (x0 < 0) x0 = x; x1 = x; }
      if (on && !inRun) runs++;
      inRun = on;
    }
    if (runs < 2 || x0 < 0) return null;      // (a band with no gaps along it is a shape, not letters)
    out.push({ x: p.x + x0, y: p.y + b0, w: x1 - x0 + 1, h: b1 - b0, kind: 'text' });
  }
  return out;
}
// Glyph-sized pieces joined into text lines (side by side, overlapping in height, a small gap apart). Pieces too big to
// be letters are kept as picture blocks (kind 'image').
function textLines(m, w, h) {
  const ps = pieces(m, w, h), glyphs = [], images = [], stacked = [];
  const minH = Math.max(3, h * 0.004), maxH = h * 0.25;
  for (const p of ps) {
    if (p.n < 3) continue;
    if (p.h > maxH || p.w > w * 0.5) {
      const st = stackLines(m, w, p);      // (display type set so tight that its lines touch: one piece, read as its lines)
      if (st) { stacked.push(...st); continue; }
      if (p.w * p.h > w * h * 0.004) images.push({ x: p.x, y: p.y, w: p.w, h: p.h, kind: 'image' });
      continue;
    }
    if (p.h < minH && p.w < minH) continue;      // (specks; dots of i and j join their letters below)
    glyphs.push(p);
  }
  glyphs.sort((a, b) => a.x - b.x);
  const lines = [];
  for (const g of glyphs) {
    let best = null, bd = Infinity;
    for (const L of lines) {
      const ov = Math.min(L.y + L.h, g.y + g.h) - Math.max(L.y, g.y), hh = Math.max(L.mh, Math.min(L.h, g.h));
      const gap = g.x - (L.x + L.w);
      if (ov < Math.min(L.mh, g.h) * 0.4 || gap > L.mh * 1.6 || gap < -L.mh) continue;
      if (g.h > L.mh * 3 && g.h > 8) continue;      // (a much taller piece is not a letter of this line)
      if (gap < bd) { bd = gap; best = L; }
      void hh;
    }
    if (best) {
      const x1 = Math.max(best.x + best.w, g.x + g.w), y1 = Math.max(best.y + best.h, g.y + g.h);
      best.x = Math.min(best.x, g.x); best.y = Math.min(best.y, g.y); best.w = x1 - best.x; best.h = y1 - best.y;
      best.hs.push(g.h); best.n++;
      if (best.n <= 9 || best.n % 4 === 0) best.mh = median(best.hs);
    } else lines.push({ x: g.x, y: g.y, w: g.w, h: g.h, hs: [g.h], mh: g.h, n: 1 });
  }
  const out = lines.filter(L => L.n >= 2 || L.w > L.h * 1.5).map(L => ({ x: L.x, y: L.y, w: L.w, h: L.h, kind: 'text' })).concat(stacked);
  return { lines: out, images };
}
// Lines into paragraph blocks: lines of about the same height, stacked closely, overlapping across.
// lines: [{ x, y, w, h, text? }] -> [{ x, y, w, h, kind: 'text', lines, lineH, pitch, align, text }]
function blocksOf(lines) {
  const ls = lines.filter(l => l.w > 0 && l.h > 0).slice().sort((a, b) => a.y - b.y || a.x - b.x), blocks = [];
  for (const l of ls) {
    let into = null;
    for (const b of blocks) {
      const last = b.lines[b.lines.length - 1], hh = Math.max(last.h, l.h);
      const gap = l.y - (last.y + last.h), ov = Math.min(b.x + b.w, l.x + l.w) - Math.max(b.x, l.x);
      if (gap < -hh * 0.3 || gap > hh * 1.1) continue;
      if (Math.max(last.h, l.h) / Math.min(last.h, l.h) > 1.45) continue;
      if (ov < Math.min(b.w, l.w) * 0.3) continue;
      into = b; break;
    }
    if (into) {
      into.lines.push(l);
      const x1 = Math.max(into.x + into.w, l.x + l.w), y1 = Math.max(into.y + into.h, l.y + l.h);
      into.x = Math.min(into.x, l.x); into.y = Math.min(into.y, l.y); into.w = x1 - into.x; into.h = y1 - into.y;
    } else blocks.push({ x: l.x, y: l.y, w: l.w, h: l.h, kind: 'text', lines: [l] });
  }
  for (const b of blocks) {
    const L = b.lines;
    b.lineH = median(L.map(l => l.h));
    const pitches = []; for (let i = 1; i < L.length; i++) pitches.push(L[i].y + L[i].h - (L[i - 1].y + L[i - 1].h));
    b.pitch = pitches.length ? median(pitches) : b.lineH * 1.2;
    const spread = f => { const v = L.map(f), mu = v.reduce((s, x) => s + x, 0) / v.length; return Math.sqrt(v.reduce((s, x) => s + (x - mu) ** 2, 0) / v.length); };
    if (L.length < 2) b.align = 'left';
    else {
      const sl = spread(l => l.x), sr = spread(l => l.x + l.w), sc = spread(l => l.x + l.w / 2), tol = b.lineH * 0.35;
      b.align = sl < tol && sr < tol && L.length >= 3 ? 'justify' : sl <= sr && sl <= sc ? 'left' : sr <= sc ? 'right' : 'center';
    }
    if (L.some(l => typeof l.text === 'string')) b.text = L.map(l => (l.text || '').trim()).join('\n');
  }
  return blocks;
}
// The layout grid that explains the blocks: margins from the outermost blocks, the column count and gutter whose column
// edges sit nearest the blocks' left and right edges (each block counted by the square root of its lines) (fewer columns win a near tie), row guides where block tops line
// up, and the baseline step of the body text. W x H: the picture.
function inferGrid(blocks, W, H) {
  const bs = blocks.filter(b => b.w > 0 && b.h > 0);
  if (!bs.length) return { W, H, m: [0, 0, 0, 0], cols: 1, colGut: 0, rows: 1, rowGut: 0, base: 0, baseOff: 0, vGuides: [], hGuides: [], blocks: [] };
  const ml = Math.min(...bs.map(b => b.x)), mr = W - Math.max(...bs.map(b => b.x + b.w));
  const mt = Math.min(...bs.map(b => b.y)), mb = H - Math.max(...bs.map(b => b.y + b.h));
  const C = W - ml - mr;
  let best = { score: Infinity, n: 1, g: 0 };
  const cap = C / 8;
  for (let n = 1; n <= 12; n++) {
    for (let gi = 0; gi <= (n === 1 ? 0 : 40); gi++) {
      const g = gi / 40 * (C / n) * 0.6, cw = (C - (n - 1) * g) / n;
      if (cw < C * 0.04) continue;
      let err = 0, wt = 0;
      for (const b of bs) {
        const k = b.lines ? Math.sqrt(b.lines.length) : 2;      // (a column of body text says more about the grid than a one-line heading)
        const i0 = Math.round((b.x - ml) / (cw + g)), i1 = Math.round((b.x + b.w - ml - cw) / (cw + g));
        const s = ml + Math.max(0, Math.min(n - 1, i0)) * (cw + g), e = ml + Math.max(0, Math.min(n - 1, i1)) * (cw + g) + cw;
        err += k * (Math.min(Math.abs(b.x - s), cap) + Math.min(Math.abs(b.x + b.w - e), cap)); wt += k;
      }
      const score = err / (wt * 2) / C + 0.004 * n + (g > 0 ? 0 : 0.0005 * (n - 1));
      if (score < best.score - 1e-9) best = { score, n, g, cw };
    }
  }
  // row guides: block tops (and picture tops) within 1% of the height of each other, one guide per group
  const tops = bs.map(b => b.y).sort((a, b) => a - b), hGuides = [];
  for (const t of tops) { const last = hGuides[hGuides.length - 1]; if (last && t - last.v[last.v.length - 1] <= H * 0.01) last.v.push(t); else hGuides.push({ v: [t] }); }
  const vEdges = [];
  for (let i = 0; i < best.n; i++) { const s = ml + i * (best.cw + best.g); vEdges.push(s, s + best.cw); }
  // baseline: the line step of the block with the most lines (the body text), lined up with its first line's foot
  const body = bs.filter(b => b.kind === 'text' && b.lines && b.lines.length >= 2).sort((a, b) => b.lines.length - a.lines.length)[0];
  const base = body ? body.pitch : 0, baseOff = body ? ((body.lines[0].y + body.lines[0].h - mt) % base + base) % base : 0;
  return {
    W, H, m: [mt, mr, mb, ml], cols: best.n, colGut: best.n > 1 ? best.g : 0, rows: 1, rowGut: 0, base, baseOff,
    vGuides: [...new Set(vEdges.map(v => Math.round(v * 100) / 100))], hGuides: hGuides.map(gr => median(gr.v)).concat([H - mb]),
    blocks: bs,
  };
}
// the mean of the middle half of the values: steady on a pattern of two tones (a median flips between them), and type
// in a cell (the fewer pixels) stays out of it
function midMean(v) { const a = v.slice().sort((x, y) => x - y), q = Math.floor(a.length / 4), b = a.slice(q, a.length - q || 1); return b.reduce((s, x) => s + x, 0) / b.length; }
// Picture blocks and panels on a backdrop that is not flat: the picture in cells (about 1/50 across), each cell the mean of
// its middle colours (midMean: type in it is the fewer pixels), cells joined while neighbours are close in colour (a gradient stays one
// region); the region holding most of the picture's edge is the backdrop, every other one of some size a block
function regionBlocks(px, w, h, thr) {
  const cs = Math.max(4, Math.round(Math.max(w, h) / 50)), cw = Math.ceil(w / cs), ch = Math.ceil(h / cs), C = new Float32Array(cw * ch * 3), see = new Uint8Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    const v = [[], [], []], step = Math.max(1, Math.floor(cs / 8));
    for (let y = cy * cs; y < Math.min(h, cy * cs + cs); y += step) for (let x = cx * cs; x < Math.min(w, cx * cs + cs); x += step) { const k = (y * w + x) * 4; if (px[k + 3] < 128) continue; for (let c = 0; c < 3; c++) v[c].push(px[k + c]); }
    const i = cy * cw + cx;
    if (v[0].length) { see[i] = 1; for (let c = 0; c < 3; c++) C[i * 3 + c] = midMean(v[c]); }
  }
  const lab = new Int32Array(cw * ch).fill(-1), regs = [], t2 = (thr / 4) ** 2;      // (small steps: a gradient's cells differ by a few levels, a cell across an edge by half the edge)
  for (let s0 = 0; s0 < lab.length; s0++) {
    if (lab[s0] >= 0 || !see[s0]) continue;
    const r = { x0: cw, y0: ch, x1: -1, y1: -1, n: 0, edge: 0 }, st = [s0]; lab[s0] = regs.length;
    while (st.length) {
      const i = st.pop(), x = i % cw, y = (i - x) / cw;
      r.n++; if (x < r.x0) r.x0 = x; if (x > r.x1) r.x1 = x; if (y < r.y0) r.y0 = y; if (y > r.y1) r.y1 = y;
      if (!x || !y || x === cw - 1 || y === ch - 1) r.edge++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, j = ny * cw + nx;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch || lab[j] >= 0 || !see[j]) continue;
        const d = (C[i * 3] - C[j * 3]) ** 2 + (C[i * 3 + 1] - C[j * 3 + 1]) ** 2 + (C[i * 3 + 2] - C[j * 3 + 2]) ** 2;
        if (d <= t2) { lab[j] = regs.length; st.push(j); }
      }
    }
    r.id = regs.length; regs.push(r);
  }
  const back = regs.reduce((a, r) => (r.edge > a.edge ? r : a), regs[0]);
  const mean = (id, box) => { const c = [0, 0, 0]; let k = 0; for (let i = 0; i < lab.length; i++) { const x = i % cw, y = (i - x) / cw; if (lab[i] !== id || (box && (x < box[0] || y < box[1] || x > box[2] || y > box[3]))) continue; k++; for (let j = 0; j < 3; j++) c[j] += C[i * 3 + j]; } return k ? c.map(v => v / k) : null; };
  // (a strip one cell thin is cells across an edge, not a block)
  return regs.filter(r => r !== back && r.n >= 4 && r.x1 > r.x0 && r.y1 > r.y0 && r.n * cs * cs > w * h * 0.004).map(r => {
    // its edges to the pixel: in the box one cell wider all round, the rows and columns where most pixels are nearer the
    // region's colour than the backdrop's
    const cr = mean(r.id), cb = (back && (mean(back.id, [r.x0 - 2, r.y0 - 2, r.x1 + 2, r.y1 + 2]) || mean(back.id))) || [0, 0, 0], X0 = Math.max(0, (r.x0 - 1) * cs), Y0 = Math.max(0, (r.y0 - 1) * cs), X1 = Math.min(w, (r.x1 + 2) * cs), Y1 = Math.min(h, (r.y1 + 2) * cs);
    const rows = new Float32Array(Y1 - Y0), cols = new Float32Array(X1 - X0);
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
      const k = (y * w + x) * 4; if (px[k + 3] < 128) continue;
      const a = (px[k] - cr[0]) ** 2 + (px[k + 1] - cr[1]) ** 2 + (px[k + 2] - cr[2]) ** 2, b = (px[k] - cb[0]) ** 2 + (px[k + 1] - cb[1]) ** 2 + (px[k + 2] - cb[2]) ** 2;
      if (a < b) { rows[y - Y0]++; cols[x - X0]++; }
    }
    const span = (v, len, o) => { let i0 = -1, i1 = -1; for (let i = 0; i < v.length; i++) if (v[i] > len / 2) { if (i0 < 0) i0 = i; i1 = i; } return i0 < 0 ? null : [o + i0, o + i1 + 1]; };
    const sx = span(cols, Math.min(Y1 - Y0, (r.y1 - r.y0 + 1) * cs), X0), sy = span(rows, Math.min(X1 - X0, (r.x1 - r.x0 + 1) * cs), Y0);
    const x0 = sx ? sx[0] : r.x0 * cs, x1 = sx ? sx[1] : Math.min(w, (r.x1 + 1) * cs), y0 = sy ? sy[0] : r.y0 * cs, y1 = sy ? sy[1] : Math.min(h, (r.y1 + 1) * cs);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, kind: 'image' };
  });
}
// the picture's edge is one flat colour: nine in ten of its pixels near the backdrop colour
function flatEdge(px, w, h, bg, thr) {
  let far = 0, all = 0;
  const at = (x, y) => { const k = (y * w + x) * 4; if (px[k + 3] < 128) return; all++; if (Math.hypot(px[k] - bg[0], px[k + 1] - bg[1], px[k + 2] - bg[2]) > thr / 2) far++; };
  const sx = Math.max(1, Math.floor(w / 200)), sy = Math.max(1, Math.floor(h / 200));
  for (let x = 0; x < w; x += sx) { at(x, 0); at(x, h - 1); }
  for (let y = 0; y < h; y += sy) { at(0, y); at(w - 1, y); }
  return !all || far <= all * 0.1;
}
// a backdrop that is not flat inside the picture (a glow, a gradient): under half of the picture near the backdrop colour,
// or more of it a little off the backdrop colour than far off it (type and pictures mostly stand far out, a glow does not)
function softBackdrop(px, w, h, bg, thr) {
  let near = 0, weak = 0, strong = 0, all = 0;
  for (let i = 0; i < w * h; i += 13) {
    const q = i * 4; if (px[q + 3] < 128) continue;
    all++;
    const d = Math.hypot(px[q] - bg[0], px[q + 1] - bg[1], px[q + 2] - bg[2]);
    if (d <= thr / 2) near++; else if (d < thr * 2) weak++; else strong++;      // (weak: a little off the backdrop, as a glow is)
  }
  return all > 0 && (near < all * 0.5 || (weak > strong && weak > all * 0.1));
}
// the whole picture read without text recognition: blocks of text lines and picture blocks, and their grid
// A backdrop that is not one flat colour (a gradient, grain, a textured panel: the picture's edge is not one colour, or
// the flat reading finds one block as big as most of it) is read again against the backdrop round each pixel
// (localInkMask), and that reading is kept when it finds text lines
function readPicture(px, w, h, opt = {}) {
  const bg = opt.bg || backgroundOf(px, w, h), thr = opt.thr || 60;
  let m = inkMask(px, w, h, bg, thr), local = false;
  let { lines, images } = textLines(m, w, h);
  if (opt.local !== false && (opt.local || !flatEdge(px, w, h, bg, thr) || softBackdrop(px, w, h, bg, thr) || images.some(im => im.w * im.h > w * h * 0.45))) {
    const m2 = localInkMask(px, w, h, thr), r = textLines(m2, w, h);
    if (opt.local || r.lines.length >= 2) { m = m2; lines = r.lines; images = r.images.concat(regionBlocks(px, w, h, thr)); local = true; }
  }
  // (opt.lines: lines read by text recognition, with their words. A picture block that holds a text line is a panel
  // behind text, not a picture of its own: with recognised lines, or on a backdrop read round each pixel)
  const tl = opt.lines || lines, inside = (l, im) => l.x >= im.x && l.y >= im.y && l.x + l.w <= im.x + im.w && l.y + l.h <= im.y + im.h;
  const tb = blocksOf(tl), over = im => tb.reduce((s, b) => s + Math.max(0, Math.min(im.x + im.w, b.x + b.w) - Math.max(im.x, b.x)) * Math.max(0, Math.min(im.y + im.h, b.y + b.h) - Math.max(im.y, b.y)), 0) / (im.w * im.h);
  const blocks = tb.concat(images.filter(im => !(opt.lines || local) || (!tl.some(l => inside(l, im)) && over(im) < 0.5)));      // (and on such a backdrop, dense type read as a region is not a block)
  for (const b of blocks) if (b.kind === 'text') b.color = inkColour(px, w, m, b, bg);
  return { bg, local, ...inferGrid(blocks, w, h) };
}
// the colour of a block's ink: the median of its marked pixels, as #rrggbb
function inkColour(px, w, m, b, bg) {
  const r = [], g = [], bl = [];
  const step = Math.max(1, Math.floor(Math.sqrt(b.w * b.h / 4000)));
  for (let y = Math.max(0, b.y | 0); y < b.y + b.h; y += step) for (let x = Math.max(0, b.x | 0); x < b.x + b.w && x < w; x += step) {
    const i = y * w + x;
    if (!m[i]) continue;
    r.push(px[i * 4]); g.push(px[i * 4 + 1]); bl.push(px[i * 4 + 2]);
  }
  const c = r.length ? [median(r), median(g), median(bl)] : (bg[0] + bg[1] + bg[2] > 382 ? [17, 17, 17] : [240, 240, 240]);
  return '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}

const api = { layoutLines, PRESETS, backgroundOf, inkMask, localInkMask, flatEdge, regionBlocks, pieces, textLines, blocksOf, inferGrid, readPicture, inkColour, median };
if (typeof module === 'object' && module.exports) module.exports = api;
else root.TGLayout = api;
})(typeof self !== 'undefined' ? self : this);
