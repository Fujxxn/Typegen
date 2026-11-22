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
// Glyph-sized pieces joined into text lines (side by side, overlapping in height, a small gap apart). Pieces too big to
// be letters are kept as picture blocks (kind 'image').
function textLines(m, w, h) {
  const ps = pieces(m, w, h), glyphs = [], images = [];
  const minH = Math.max(3, h * 0.004), maxH = h * 0.25;
  for (const p of ps) {
    if (p.n < 3) continue;
    if (p.h > maxH || p.w > w * 0.5) { if (p.w * p.h > w * h * 0.004) images.push({ x: p.x, y: p.y, w: p.w, h: p.h, kind: 'image' }); continue; }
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
  const out = lines.filter(L => L.n >= 2 || L.w > L.h * 1.5).map(L => ({ x: L.x, y: L.y, w: L.w, h: L.h, kind: 'text' }));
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
// edges sit nearest the blocks' left and right edges (fewer columns win a near tie), row guides where block tops line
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
      let err = 0;
      for (const b of bs) {
        const i0 = Math.round((b.x - ml) / (cw + g)), i1 = Math.round((b.x + b.w - ml - cw) / (cw + g));
        const s = ml + Math.max(0, Math.min(n - 1, i0)) * (cw + g), e = ml + Math.max(0, Math.min(n - 1, i1)) * (cw + g) + cw;
        err += Math.min(Math.abs(b.x - s), cap) + Math.min(Math.abs(b.x + b.w - e), cap);
      }
      const score = err / (bs.length * 2) / C + 0.004 * n + (g > 0 ? 0 : 0.0005 * (n - 1));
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
// the whole picture read without text recognition: blocks of text lines and picture blocks, and their grid
function readPicture(px, w, h, opt = {}) {
  const bg = opt.bg || backgroundOf(px, w, h), m = inkMask(px, w, h, bg, opt.thr || 60);
  const { lines, images } = textLines(m, w, h);
  // (opt.lines: lines read by text recognition, with their words; a picture block that holds one of them is a panel
  // behind text, not a picture of its own)
  const tl = opt.lines || lines, inside = (l, im) => l.x >= im.x && l.y >= im.y && l.x + l.w <= im.x + im.w && l.y + l.h <= im.y + im.h;
  const blocks = blocksOf(tl).concat(images.filter(im => !opt.lines || !tl.some(l => inside(l, im))));
  for (const b of blocks) if (b.kind === 'text') b.color = inkColour(px, w, m, b, bg);
  return { bg, ...inferGrid(blocks, w, h) };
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

const api = { layoutLines, PRESETS, backgroundOf, inkMask, pieces, textLines, blocksOf, inferGrid, readPicture, inkColour, median };
if (typeof module === 'object' && module.exports) module.exports = api;
else root.TGLayout = api;
})(typeof self !== 'undefined' ? self : this);
