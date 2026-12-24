/* Typegen app: the stitch chart of a Tatreez piece (the deliverable a stitcher works from), as a PDF and a PNG.
   The chart is made from the same cell map the screen shows (tzPiece, app-tatreez.js): every cell is one stitch in the
   key's count, nothing between cells. One chart per drawing layer, or per artboard of Tatreez layers with the same
   stitch size (threads merged by tzMatchThread; the upper layer's stitch wins a shared cell); mixed sizes are refused
   with a word, never merged.
   A page: a symbol per thread (TZ_SYMBOLS, 40 shapes as paths: no font needed), its colour under it (both can be turned
   off), half stitches as a diagonal bar with the symbol small beside it, grid lines every cell, bold every 10 counted from
   the chart's first column / row, numbered every 10, centre arrows on all four sides. A chart too big for a page is split
   with a 3-cell overlap, each page labelled "Page 2 of 6 (rows 41–83, columns 1–58)". The last page(s): the key (symbol,
   colour, code / name, stitches, skeins), the stitch count, the finished size at the fabric count chosen, the motifs used
   and where they come from. Pages are SVG (tzChartPages) written as PDF by TGPdf (pdfwrite.js: text in Helvetica).
   The pure parts (symbols, tzChartJoin, tzChartLayout, tzChartPages, tzChartSvg, sizes, skeins) load in Node:
   node --test _test/tatreez-chart.test.js. App side: tzChartModel, exportStitchChart (its dialog), exportStitchChartPng,
   tzChartRows (layer, canvas and artboard menus, File › Export and the Export button). Check: node _test/regress/ui.js tatreez-chart */

/* ---------------- symbols ---------------- */
// Each symbol: rings of points in the unit square (outer rings one way round, holes the other, so nonzero fill makes the
// holes), written as path data. Filled and outlined marks, line marks, then letters drawn as bars.
// the order threads take them: the plainest to tell apart on a coloured cell first (a filled square on its colour reads as a frame)
const TZC_ORDER = [10, 2, 4, 7, 9, 11, 1, 3, 6, 8, 12, 13, 14, 5, 0, ...Array.from({ length: 25 }, (_, k) => 15 + k)];
const TZ_SYMBOL_RINGS = (() => {
  const area = r => r.reduce((s, p, k) => { const q = r[(k + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  const ring = (r, hole) => ((area(r) > 0) === !hole ? r : r.slice().reverse());
  const ngon = (n, rad, cx = 0.5, cy = 0.5, a0 = -90) => Array.from({ length: n }, (_, k) => { const a = (a0 + 360 * k / n) * Math.PI / 180; return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)]; });
  const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const seg = (x0, y0, x1, y1, t = 0.15) => {      // a bar along a line, its ends out by half its width
    const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L, h = t / 2, nx = -uy * h, ny = ux * h;
    const a = [x0 - ux * h, y0 - uy * h], b = [x1 + ux * h, y1 + uy * h];
    return ring([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]);
  };
  const fill = r => [ring(r)], out = (o, i) => [ring(o), ring(i, true)];
  const disc = r => ngon(28, r), half = (r) => Array.from({ length: 15 }, (_, k) => { const a = Math.PI + Math.PI * k / 14; return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]; });
  const star = (n, r0, r1) => Array.from({ length: 2 * n }, (_, k) => { const a = (-90 + 180 * k / n) * Math.PI / 180, r = k % 2 ? r1 : r0; return [0.5 + r * Math.cos(a), 0.52 + r * Math.sin(a)]; });
  const sqRing = out(box(0.15, 0.15, 0.85, 0.85), box(0.3, 0.3, 0.7, 0.7)), ciRing = out(disc(0.36), disc(0.2)), diRing = out(ngon(4, 0.4), ngon(4, 0.2));
  const dot = ring(ngon(20, 0.1));
  const L = 0.15;      // a letter's bars
  return [
    fill(box(0.18, 0.18, 0.82, 0.82)), sqRing, fill(disc(0.34)), ciRing,
    fill(ngon(3, 0.38, 0.5, 0.58)), out(ngon(3, 0.42, 0.5, 0.6), ngon(3, 0.18, 0.5, 0.6)), fill(ngon(3, 0.38, 0.5, 0.42, 90)), fill(ngon(4, 0.38)), diRing,
    [seg(0.5, 0.18, 0.5, 0.82, 0.2), seg(0.18, 0.5, 0.82, 0.5, 0.2)], [seg(0.22, 0.22, 0.78, 0.78, 0.18), seg(0.78, 0.22, 0.22, 0.78, 0.18)],
    fill(star(5, 0.42, 0.18)), fill(ngon(6, 0.37, 0.5, 0.5, 0)), fill(ngon(3, 0.38, 0.58, 0.5, 180)), fill(ngon(3, 0.38, 0.42, 0.5, 0)),
    fill(box(0.34, 0.34, 0.66, 0.66)), fill(ngon(20, 0.15)),
    [...sqRing, ring(box(0.3, 0.3, 0.5, 0.7))], [...ciRing, ring(half(0.2))], [...sqRing, dot], [...ciRing, dot], [...diRing, dot],
    [seg(0.18, 0.5, 0.82, 0.5, 0.24)], [seg(0.5, 0.18, 0.5, 0.82, 0.24)], [0.24, 0.5, 0.76].map(y => seg(0.2, y, 0.8, y, 0.12)),
    [seg(0.38, 0.18, 0.38, 0.82, 0.1), seg(0.62, 0.18, 0.62, 0.82, 0.1), seg(0.18, 0.38, 0.82, 0.38, 0.1), seg(0.18, 0.62, 0.82, 0.62, 0.1)],
    [seg(0.2, 0.72, 0.5, 0.3, 0.16), seg(0.5, 0.3, 0.8, 0.72, 0.16)], [seg(0.35, 0.18, 0.35, 0.82, 0.15), seg(0.65, 0.18, 0.65, 0.82, 0.15)],
    [seg(0.5, 0.16, 0.5, 0.84, 0.1), seg(0.16, 0.5, 0.84, 0.5, 0.1), seg(0.26, 0.26, 0.74, 0.74, 0.1), seg(0.74, 0.26, 0.26, 0.74, 0.1)],
    out(ngon(6, 0.4, 0.5, 0.5, 0), ngon(6, 0.22, 0.5, 0.5, 0)),
    // letters: A E F H K L M N T Z
    [seg(0.24, 0.8, 0.5, 0.2, L), seg(0.5, 0.2, 0.76, 0.8, L), seg(0.35, 0.58, 0.65, 0.58, L)],
    [seg(0.3, 0.2, 0.3, 0.8, L), seg(0.3, 0.2, 0.74, 0.2, L), seg(0.3, 0.5, 0.68, 0.5, L), seg(0.3, 0.8, 0.74, 0.8, L)],
    [seg(0.3, 0.2, 0.3, 0.8, L), seg(0.3, 0.2, 0.74, 0.2, L), seg(0.3, 0.5, 0.68, 0.5, L)],
    [seg(0.26, 0.2, 0.26, 0.8, L), seg(0.74, 0.2, 0.74, 0.8, L), seg(0.26, 0.5, 0.74, 0.5, L)],
    [seg(0.28, 0.2, 0.28, 0.8, L), seg(0.74, 0.2, 0.32, 0.54, L), seg(0.42, 0.46, 0.76, 0.8, L)],
    [seg(0.3, 0.2, 0.3, 0.8, L), seg(0.3, 0.8, 0.74, 0.8, L)],
    [seg(0.2, 0.2, 0.2, 0.8, 0.13), seg(0.8, 0.2, 0.8, 0.8, 0.13), seg(0.2, 0.2, 0.5, 0.6, 0.13), seg(0.5, 0.6, 0.8, 0.2, 0.13)],
    [seg(0.25, 0.2, 0.25, 0.8, L), seg(0.75, 0.2, 0.75, 0.8, L), seg(0.25, 0.2, 0.75, 0.8, L)],
    [seg(0.2, 0.2, 0.8, 0.2, L), seg(0.5, 0.2, 0.5, 0.8, L)],
    [seg(0.24, 0.2, 0.76, 0.2, L), seg(0.24, 0.8, 0.76, 0.8, L), seg(0.76, 0.2, 0.24, 0.8, L)],
  ].map((_, k, all) => all[TZC_ORDER[k]]).map(rs => rs.map(r => r.map(p => [Math.min(1, Math.max(0, Math.round(p[0] * 1000) / 1000)), Math.min(1, Math.max(0, Math.round(p[1] * 1000) / 1000))])));
})();
const tzcNum = v => { const r = Math.round(v * 100) / 100; return Object.is(r, -0) ? '0' : String(r); };
// the symbols as path data in the unit square (one per thread, in the key's order)
const TZ_SYMBOLS = TZ_SYMBOL_RINGS.map(rs => rs.map(r => 'M' + r.map(p => p[0] + ' ' + p[1]).join('L') + 'Z').join(''));
// symbol k placed in a square of side s at (x, y), as path data
const tzSymAt = (k, x, y, s) => TZ_SYMBOL_RINGS[k].map(r => 'M' + r.map(p => tzcNum(x + p[0] * s) + ' ' + tzcNum(y + p[1] * s)).join('L') + 'Z').join('');

/* ---------------- the model ---------------- */
// the same thread as one there (within RGB distance 12), else added: tzMatchThread's rule, for Node
function tzChartSame(h, t) {
  const rgb = c => { const s = /^#[0-9a-f]{6}$/i.test(c) ? c : '#a3201d'; return [1, 3, 5].map(k => parseInt(s.slice(k, k + 2), 16)); };
  const c = rgb(t && t.color);
  for (let k = 0; k < h.tzThreads.length; k++) { const q = rgb(h.tzThreads[k].color); if (Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) <= 12) return k; }
  h.tzThreads.push({ ...t });
  return h.tzThreads.length - 1;
}
// parts: [{ w, cells: Map 'i,j' → { t, s }, threads: [{ color, code?, name? }], motifs: [{ name, region?, source }] }], lowest
// layer first. → { cells: Map 'c,r' (chart columns / rows from 0) → { t, s }, threads: [{ color, code?, name?, sym, full, half,
// stitches }] (only those stitched, in the layers' order), size: [cols, rows], origin: [i, j] (the layer cell of chart 0,0),
// w, motifs } | { error }
function tzChartJoin(parts, match) {
  match = match || (typeof tzMatchThread === 'function' ? tzMatchThread : tzChartSame);
  parts = (parts || []).filter(p => p && p.w && p.cells && p.cells.size);
  if (!parts.length) return { error: 'No Tatreez stitches to chart' };
  const ws = [...new Set(parts.map(p => p.w))];
  if (ws.length > 1) return { error: `The Tatreez layers have different stitch sizes (${ws.join(', ')}): chart each one from its own menu` };
  const own = p => (Array.isArray(p.threads) && p.threads.length ? p.threads : [{ color: '#a3201d' }]);
  const hold = { tzThreads: own(parts[0]).map(t => ({ ...t })) }, all = new Map();
  for (const p of parts) {
    // the first layer's threads are the key's first entries, one to one (two close colours in one layer stay two)
    const map = p === parts[0] ? hold.tzThreads.map((_, k) => k) : own(p).map(t => match(hold, t));
    for (const [k, v] of p.cells) all.set(k, { t: map[v.t] ?? map[0], s: v.s === '/' || v.s === '\\' ? v.s : 'x' });
  }
  let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
  const used = new Map();
  for (const [k, v] of all) {
    const c = k.indexOf(','), i = +k.slice(0, c), j = +k.slice(c + 1);
    if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
    const u = used.get(v.t) || { full: 0, half: 0 };
    if (v.s === 'x') u.full++; else u.half++;
    used.set(v.t, u);
  }
  if (used.size > TZ_SYMBOLS.length) return { error: `${used.size} threads: a chart has ${TZ_SYMBOLS.length} symbols, so at most ${TZ_SYMBOLS.length} threads` };
  const order = [...used.keys()].sort((a, b) => a - b), re = new Map(order.map((t, k) => [t, k]));
  const threads = order.map((t, k) => {
    const src = hold.tzThreads[t] || { color: '#a3201d' }, u = used.get(t), r = { color: src.color, sym: k, full: u.full, half: u.half, stitches: u.full + u.half };
    if (src.code) r.code = src.code;
    if (src.name) r.name = src.name;
    return r;
  });
  const cells = new Map();
  for (const [k, v] of all) { const c = k.indexOf(','); cells.set((+k.slice(0, c) - i0) + ',' + (+k.slice(c + 1) - j0), { t: re.get(v.t), s: v.s }); }
  const seen = new Set(), motifs = [];
  for (const p of parts) for (const m of p.motifs || []) { const key = m.name + '|' + m.source; if (!seen.has(key)) { seen.add(key); motifs.push({ name: m.name, region: m.region, source: m.source }); } }
  return { cells, threads, size: [i1 - i0 + 1, j1 - j0 + 1], origin: [i0, j0], w: ws[0], motifs };
}

/* ---------------- sizes and thread ---------------- */
const tzcCount = o => { const f = +(o && o.fabric) || 14; return o && o.overTwo ? f / 2 : f; };      // stitches per inch
// the finished piece: { in: [w, h], cm: [w, h] } (two decimals)
function tzChartFinished(m, o = {}) {
  const n = tzcCount(o), r = v => Math.round(v * 100) / 100;
  return { in: m.size.map(v => r(v / n)), cm: m.size.map(v => r(v / n * 2.54)) };
}
// Thread a full cross takes, in metres of a six-strand skein: its two diagonals and the two runs behind (2√2 + 2 cell
// sides), 20 % for starts, ends and travel, times the strands used out of six (3 up to 11 a inch, 2 up to 18, 1 finer).
const TZ_SKEIN_M = 8;
function tzChartThreadPerStitch(count) {
  const cell = 0.0254 / count, strands = count <= 11 ? 3 : count <= 18 ? 2 : 1;
  return cell * (2 * Math.SQRT2 + 2) * 1.2 * strands / 6;
}
// skeins for so many full crosses (a half stitch counts a half) at this many stitches a inch, rounded up
const tzChartSkeins = (stitches, count) => Math.ceil(Math.round(stitches * tzChartThreadPerStitch(count) / TZ_SKEIN_M * 1e6) / 1e6);

/* ---------------- pages ---------------- */
const TZC_A4 = [595.28, 841.89], TZC_M = 28, TZC_OVERLAP = 3, TZC_LINE = 17;
const tzcEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tzcText = (x, y, s, size = 8, anchor = 'start', fill = '#000000') => `<text x="${tzcNum(x)}" y="${tzcNum(y)}" font-size="${size}" font-family="Helvetica, Arial, sans-serif"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''} fill="${fill}">${tzcEsc(s)}</text>`;
const tzcFmt = n => n.toLocaleString('en');
const tzcLuma = c => { const v = [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16) / 255); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const tzcThreadName = t => [t.code, t.name].filter(Boolean).join(' · ') || t.color;
const TZC_SOURCE = { traditional: 'traditional form, charted fresh for Typegen', user: 'your own', photo: 'read from a photo of stitching' };
// where the grid sits on a page and how it is cut: { page, cell, area: [x0, y0] (grid's top left), per: [cols, rows],
// pages: [{ c0, c1, r0, r1 }] (ends exclusive), keyPages, keyLines }
function tzChartLayout(m, o = {}) {
  const page = o.page || TZC_A4, [W, H] = page, top = TZC_M + 46, left = TZC_M + 34, right = TZC_M + 16, bottom = TZC_M + 30;
  let cell = o.cell || 10, perC = 0, perR = 0;
  for (;;) { perC = Math.floor((W - left - right) / cell); perR = Math.floor((H - top - bottom) / cell); if ((perC >= 12 && perR >= 12) || cell <= 3) break; cell -= 0.5; }
  perC = Math.max(TZC_OVERLAP + 1, perC); perR = Math.max(TZC_OVERLAP + 1, perR);
  const starts = (n, per) => { const out = []; for (let s = 0; ; s += per - TZC_OVERLAP) { out.push([s, Math.min(n, s + per)]); if (s + per >= n) break; } return out; };
  const pages = [];
  for (const [r0, r1] of starts(m.size[1], perR)) for (const [c0, c1] of starts(m.size[0], perC)) pages.push({ c0, c1, r0, r1 });
  const keyLines = tzcKeyLines(m, o), perKey = Math.max(4, Math.floor((H - top - bottom) / TZC_LINE));
  return { page, cell, area: [left, top], per: [perC, perR], pages, keyPages: Math.ceil(keyLines.length / perKey), keyLines, perKey };
}
// the grid of one region (columns c0..c1, rows r0..r1 of the chart) with its top left at (x0, y0), cells of side s: cells,
// symbols, half stitches, grid lines, numbers every 10 and the centre arrows, as SVG
function tzChartGrid(m, p, o, x0, y0, s) {
  const symbols = o.symbols !== false || o.colour === false, colour = o.colour !== false, [cols, rows] = m.size;
  const X = c => x0 + (c - p.c0) * s, Y = r => y0 + (r - p.r0) * s, gw = (p.c1 - p.c0) * s, gh = (p.r1 - p.r0) * s;
  const box = new Map(), bar = new Map(), sym = new Map(), add = (mp, k, d) => { const a = mp.get(k); if (a) a.push(d); else mp.set(k, [d]); };
  for (let r = p.r0; r < p.r1; r++) for (let c = p.c0; c < p.c1; c++) {
    const v = m.cells.get(c + ',' + r);
    if (!v) continue;
    const t = m.threads[v.t], x = X(c), y = Y(r);
    if (v.s === 'x') {
      if (colour) add(box, t.color, `M${tzcNum(x)} ${tzcNum(y)}h${tzcNum(s)}v${tzcNum(s)}h${tzcNum(-s)}Z`);
      if (symbols) add(sym, colour && tzcLuma(t.color) < 0.5 ? '#ffffff' : '#000000', tzSymAt(t.sym, x + s * 0.1, y + s * 0.1, s * 0.8));
    } else {      // a half stitch: a bar along its slant (as the Chart look draws it), its symbol small in a free corner
      const k = s * 0.12;
      add(bar, colour ? t.color : '#555555', v.s === '/' ? `M${tzcNum(x + k)} ${tzcNum(y + s - k)}L${tzcNum(x + s - k)} ${tzcNum(y + k)}` : `M${tzcNum(x + k)} ${tzcNum(y + k)}L${tzcNum(x + s - k)} ${tzcNum(y + s - k)}`);
      if (symbols) add(sym, '#000000', tzSymAt(t.sym, v.s === '/' ? x + s * 0.04 : x + s * 0.56, y + s * 0.04, s * 0.4));
    }
  }
  const out = [];
  for (const [col, ds] of box) out.push(`<path d="${ds.join('')}" fill="${col}"/>`);
  for (const [col, ds] of bar) out.push(`<path d="${ds.join('')}" fill="none" stroke="${col}" stroke-width="${tzcNum(s * 0.26)}" stroke-linecap="round"/>`);
  for (const [col, ds] of sym) out.push(`<path d="${ds.join('')}" fill="${col}"/>`);
  // grid: thin every cell, bold every 10 from the chart's first column / row and at its edges
  const thin = [], bold = [];
  for (let c = p.c0; c <= p.c1; c++) (c % 10 === 0 || c === cols ? bold : thin).push(`M${tzcNum(X(c))} ${tzcNum(y0)}v${tzcNum(gh)}`);
  for (let r = p.r0; r <= p.r1; r++) (r % 10 === 0 || r === rows ? bold : thin).push(`M${tzcNum(x0)} ${tzcNum(Y(r))}h${tzcNum(gw)}`);
  out.push(`<path d="${thin.join('')}" fill="none" stroke="#a0a0a0" stroke-width="${tzcNum(Math.max(0.25, s * 0.035))}"/>`);
  out.push(`<path d="${bold.join('')}" fill="none" stroke="#000000" stroke-width="${tzcNum(Math.max(0.8, s * 0.11))}" stroke-linecap="square"/>`);
  const fs = Math.max(5, Math.min(s * 0.68, 11));
  for (let c = Math.ceil(p.c0 / 10) * 10; c <= p.c1; c += 10) if (c > 0) out.push(tzcText(X(c), y0 - fs * 0.45, c, fs, 'middle'));
  for (let r = Math.ceil(p.r0 / 10) * 10; r <= p.r1; r += 10) if (r > 0) out.push(tzcText(x0 - fs * 0.45, Y(r) + fs * 0.35, r, fs, 'end'));
  // centre arrows: at the middle column (top and bottom) and the middle row (left and right), where this region has them
  const a = Math.max(4, fs * 0.8), tri = pts => `<path d="M${pts.map(q => tzcNum(q[0]) + ' ' + tzcNum(q[1])).join('L')}Z" fill="#000000"/>`;
  const cx = cols / 2, cy = rows / 2;
  if (cx >= p.c0 && cx <= p.c1) {
    const x = X(cx), ty = y0 - fs * 1.6;
    out.push(tri([[x, ty], [x - a / 2, ty - a], [x + a / 2, ty - a]]), tri([[x, y0 + gh + 2], [x - a / 2, y0 + gh + 2 + a], [x + a / 2, y0 + gh + 2 + a]]));
  }
  if (cy >= p.r0 && cy <= p.r1) {
    const y = Y(cy), lx = x0 - fs * 2.6;
    out.push(tri([[lx, y], [lx - a, y - a / 2], [lx - a, y + a / 2]]), tri([[x0 + gw + 2, y], [x0 + gw + 2 + a, y - a / 2], [x0 + gw + 2 + a, y + a / 2]]));
  }
  return out.join('\n');
}
// the key and the totals as lines: { k: 'head' | 'thread' | 'text' | 'gap', … }
function tzcKeyLines(m, o) {
  const fab = +(o.fabric) || 14, n = tzcCount(o), f = tzChartFinished(m, o), L = [];
  const full = m.threads.reduce((s, t) => s + t.full, 0), half = m.threads.reduce((s, t) => s + t.half, 0);
  L.push({ k: 'head' });
  for (const t of m.threads) L.push({ k: 'thread', t, skeins: tzChartSkeins(t.full + t.half / 2, n) });
  L.push({ k: 'gap' });
  L.push({ k: 'text', s: `Stitches: ${tzcFmt(full + half)} (${tzcFmt(full)} full cross${full === 1 ? '' : 'es'}${half ? `, ${tzcFmt(half)} half` : ''})` });
  L.push({ k: 'text', s: `Design: ${m.size[0]} × ${m.size[1]} stitches (across × down)` });
  L.push({ k: 'text', s: `Finished size on ${fab}-count fabric${o.overTwo ? ', over two threads' : ''}: ${f.in[0]} × ${f.in[1]} in (${f.cm[0]} × ${f.cm[1]} cm)` });
  L.push({ k: 'text', s: `Skeins: 8 m six-strand skeins, ${n <= 11 ? 3 : n <= 18 ? 2 : 1} strand${n <= 18 ? 's' : ''}, 20 % for starts and ends.`, small: true });
  if (m.threads.some(t => t.half)) L.push({ k: 'text', s: 'A half stitch is a diagonal bar in its cell, its symbol small beside it.', small: true });
  L.push({ k: 'text', s: 'Bold lines every 10 stitches; arrows mark the centre.', small: true });
  if (m.motifs.length) {
    L.push({ k: 'gap' });
    L.push({ k: 'text', s: 'Motifs used' });
    for (const x of m.motifs) L.push({ k: 'text', s: `${x.name}${x.region ? ' (' + x.region + ')' : ''}: ${TZC_SOURCE[x.source] || TZC_SOURCE.user}`, small: true });
  }
  return L;
}
// the chart as pages: string[] of SVG (viewBox in points). o: { fabric, overTwo, symbols, colour, page: [w, h] pt, title }
function tzChartPages(m, o = {}) {
  const Lo = tzChartLayout(m, o), [W, H] = Lo.page, s = Lo.cell, n = Lo.pages.length + Lo.keyPages, title = o.title || 'Tatreez';
  const doc = (body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tzcNum(W)} ${tzcNum(H)}" width="${tzcNum(W)}" height="${tzcNum(H)}">\n` +
    `<rect x="0" y="0" width="${tzcNum(W)}" height="${tzcNum(H)}" fill="#ffffff"/>\n` +
    tzcText(TZC_M, TZC_M + 10, title, 11) + '\n' + tzcText(W - TZC_M, TZC_M + 10, label, 8.5, 'end') + '\n' +
    tzcText(TZC_M, H - TZC_M + 14, `${m.size[0]} × ${m.size[1]} stitches · ${m.threads.length} thread${m.threads.length > 1 ? 's' : ''} · Typegen stitch chart`, 7, 'start', '#666666') + '\n' + body + '\n</svg>';
  const out = Lo.pages.map((p, k) => doc(tzChartGrid(m, p, o, Lo.area[0], Lo.area[1], s), `Page ${k + 1} of ${n} (rows ${p.r0 + 1}–${p.r1}, columns ${p.c0 + 1}–${p.c1})`));
  const sw = 13, colX = [TZC_M, TZC_M + 20, TZC_M + 42, W - TZC_M - 64, W - TZC_M];
  for (let q = 0; q < Lo.keyPages; q++) {
    const lines = Lo.keyLines.slice(q * Lo.perKey, (q + 1) * Lo.perKey), body = [];
    let y = TZC_M + 40;
    body.push(tzcText(TZC_M, TZC_M + 32, q ? 'Key (continued)' : 'Key', 13));
    for (const ln of lines) {
      y += TZC_LINE;
      if (ln.k === 'head') {
        body.push(tzcText(colX[0], y, 'Symbol', 7, 'start', '#555555'), tzcText(colX[2], y, 'Thread', 7, 'start', '#555555'), tzcText(colX[3], y, 'Stitches', 7, 'end', '#555555'), tzcText(colX[4], y, 'Skeins', 7, 'end', '#555555'));
        body.push(`<path d="M${TZC_M} ${tzcNum(y + 4)}H${tzcNum(W - TZC_M)}" stroke="#000000" stroke-width="0.6" fill="none"/>`);
      } else if (ln.k === 'thread') {
        const t = ln.t, by = y - sw + 3, mini = { cells: new Map([['0,0', { t: 0, s: 'x' }]]), threads: [t], size: [1, 1] };
        body.push(`<rect x="${colX[0]}" y="${tzcNum(by)}" width="${sw}" height="${sw}" fill="#ffffff" stroke="#000000" stroke-width="0.5"/>`);
        body.push(...tzChartGridCell(mini, o, colX[0], by, sw));
        body.push(`<rect x="${colX[1]}" y="${tzcNum(by)}" width="${sw}" height="${sw}" fill="${t.color}" stroke="#000000" stroke-width="0.5"/>`);
        body.push(tzcText(colX[2], y, tzcThreadName(t), 9), tzcText(colX[3], y, tzcFmt(t.stitches), 9, 'end'), tzcText(colX[4], y, tzcFmt(ln.skeins), 9, 'end'));
      } else if (ln.k === 'text') body.push(tzcText(TZC_M, y, ln.s, ln.small ? 7.5 : 9.5, 'start', ln.small ? '#333333' : '#000000'));
    }
    out.push(doc(body.join('\n'), `Page ${Lo.pages.length + q + 1} of ${n} (key)`));
  }
  return out;
}
// one cell of a thread as the grid draws it (the key's symbol column)
function tzChartGridCell(mini, o, x, y, s) {
  const t = mini.threads[0], colour = o.colour !== false, symbols = o.symbols !== false || !colour, out = [];
  if (colour) out.push(`<rect x="${tzcNum(x)}" y="${tzcNum(y)}" width="${s}" height="${s}" fill="${t.color}"/>`);
  if (symbols) out.push(`<path d="${tzSymAt(t.sym, x + s * 0.1, y + s * 0.1, s * 0.8)}" fill="${colour && tzcLuma(t.color) < 0.5 ? '#ffffff' : '#000000'}"/>`);
  return out;
}
// the whole chart on one picture (the PNG): cells of s px, numbers and arrows round it. → { svg, w, h }
function tzChartSvg(m, o = {}, s = 20) {
  const pad = Math.round(s * 2.4), w = m.size[0] * s + 2 * pad, h = m.size[1] * s + 2 * pad;
  const grid = tzChartGrid(m, { c0: 0, c1: m.size[0], r0: 0, r1: m.size[1] }, o, pad, pad, s);
  return { w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#ffffff"/>\n${grid}\n</svg>` };
}

/* ---------------- the app: what is charted ---------------- */
// the drawing layers a target charts: a layer itself (with Tatreez strokes), or an artboard's visible ones, lowest first
function tzChartLayers(t) {
  if (!t) return [];
  if (t.kind) return tzOn(t) ? [t] : [];
  return ((font.design && font.design.layers) || []).filter(l => l.board === t.id && l.visible && tzOn(l));
}
// a layer as tzChartJoin takes it: its cells, threads, and the motifs whose stitches still show (and where they come from)
function tzChartPart(l) {
  const P = tzPiece(l), used = new Set();
  for (const v of P.cells.values()) used.add(v.from);
  const lib = new Map(tzLibrary().map(m => [m.id, m])), built = new Set((typeof TZ_MOTIFS !== 'undefined' ? TZ_MOTIFS : []).map(m => m.id)), motifs = [];
  (l.strokes || []).forEach((st, k) => {
    const m = tzIs(st) && st.tz && st.tz.m;
    if (!m || !used.has(k)) return;
    const rec = m.id ? lib.get(m.id) : null, mine = rec ? tzMine(rec) : !built.has(m.id);      // (never called traditional unless it is a built-in)
    motifs.push({ name: m.name || (rec && rec.name) || 'Untitled motif', region: rec && !mine && typeof rec.region === 'string' ? rec.region : undefined, source: mine ? (rec && rec.source === 'photo' ? 'photo' : 'user') : 'traditional' });
  });
  return { w: P.w, cells: P.cells, threads: Array.isArray(l.tzThreads) && l.tzThreads.length ? l.tzThreads : TZ_THREADS0, motifs };
}
// the chart of these layers (see tzChartJoin): one cell size, threads merged through tzMatchThread
function tzChartModel(layers) { return tzChartJoin((layers || []).filter(tzOn).map(tzChartPart), tzMatchThread); }
// the page: the artboard's print size (the target's, or the layer's board), else A4
function tzChartPage(t) {
  const bd = t && (t.kind ? boardOf(t) : t), pr = bd && boardPrint(bd);
  if (pr && bd.w > 0 && bd.h > 0) return { page: [bd.w * Z100 / pr.dpi * 72, bd.h * Z100 / pr.dpi * 72], label: `“${bd.name}” print size` };
  return { page: TZC_A4, label: 'A4' };
}
const tzChartName = t => fileWords(t && t.name, 'Tatreez');
// the settings last used (this session)
const TZC = { fabric: 14, overTwo: false, symbols: true, colour: true };

/* ---------------- export ---------------- */
// the PDF: with no o, the dialog asks first. Resolves with { name, pages, model } (or null)
async function exportStitchChart(t, o) {
  if (!o) { tzChartDialog(t); return null; }
  Object.assign(TZC, o);
  const m = tzChartModel(tzChartLayers(t));
  if (m.error) { toast('Not exported: ' + m.error); return null; }
  if (typeof CompressionStream !== 'function') { toast('This browser cannot write PDF files'); return null; }
  const pg = tzChartPage(t), title = (t && t.name) || 'Tatreez';
  const svgs = tzChartPages(m, { ...TZC, page: pg.page, title });
  try {
    const bytes = await TGPdf.build({ title: title + ' – stitch chart', pages: svgs.map(s => TGPdf.pageFromSvg(s, { ptPerUnit: 1 })) }, pdfDeflate);
    const name = tzChartName(t) + '-chart.pdf', f = tzChartFinished(m, TZC);
    download(bytes, name, 'application/pdf');
    toast(`Stitch chart: ${svgs.length} page${svgs.length > 1 ? 's' : ''}, ${m.size[0]} × ${m.size[1]} stitches, ${m.threads.length} thread${m.threads.length > 1 ? 's' : ''}, ${f.in[0]} × ${f.in[1]} in on ${TZC.fabric}-count, to ${name}`, 5000);
    return { name, bytes, pages: svgs.length, model: m };
  } catch (err) { toast('Could not write the chart: ' + (err && err.message || err)); return null; }
}
// the PNG: the whole grid at 20 px a cell (less when that would pass 16,000 px), with symbols and colours as last chosen
async function exportStitchChartPng(t, o = TZC) {
  const m = tzChartModel(tzChartLayers(t));
  if (m.error) { toast('Not exported: ' + m.error); return null; }
  const s = Math.max(4, Math.min(20, Math.floor(16000 / (Math.max(...m.size) + 5))));
  const { svg, w, h } = tzChartSvg(m, o, s);
  const img = new Image();
  await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('the chart picture did not load')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  if (!blob) { toast('Could not write the chart picture'); return null; }
  const bytes = new Uint8Array(await blob.arrayBuffer()), name = tzChartName(t) + '-chart.png';
  download(bytes, name, 'image/png');
  toast(`Stitch chart picture: ${m.size[0]} × ${m.size[1]} stitches at ${s} px a stitch, to ${name}`, 4000);
  return { name, bytes, w, h, cell: s, model: m };
}
// the dialog: fabric count, over two, symbols, colour; the page it prints on; PDF / PNG
function tzChartDialog(t) {
  document.querySelector('#tzChartDlg')?.remove();
  const pg = tzChartPage(t), d = document.createElement('dialog'), m = tzChartModel(tzChartLayers(t));      // (a dialog: it has the keys. As a plain card Delete under it deleted the piece)
  d.id = 'tzChartDlg'; d.setAttribute('aria-label', 'Stitch chart');
  d.innerHTML = `<b>Stitch chart</b>
    <label>Fabric <select class="tzc-fab">${[11, 14, 16, 18, 22, 25, 28, 32].map(v => `<option value="${v}"${v === +TZC.fabric ? ' selected' : ''}>${v}-count</option>`).join('')}</select></label>
    <label title="Each stitch covers two threads of the fabric each way: the piece comes out twice as large"><input type="checkbox" class="tzc-two"${TZC.overTwo ? ' checked' : ''}> Over two threads</label>
    <label title="A sign for each thread, to follow in black and white"><input type="checkbox" class="tzc-sym"${TZC.symbols ? ' checked' : ''}> Symbols</label>
    <label><input type="checkbox" class="tzc-col"${TZC.colour ? ' checked' : ''}> Colour</label>
    <span class="tzc-page"></span>
    <span class="tzc-btns"><button class="tzc-x">Cancel</button><button class="tzc-png">PNG</button><button class="tzc-pdf primary">PDF</button></span>`;
  document.body.append(d);
  d.showModal();
  const read = () => ({ fabric: +d.querySelector('.tzc-fab').value, overTwo: d.querySelector('.tzc-two').checked, symbols: d.querySelector('.tzc-sym').checked, colour: d.querySelector('.tzc-col').checked });
  const close = () => { d.close(); d.remove(); };
  d.addEventListener('close', () => d.remove());
  // what the fabric means: how large the piece comes out on it
  const say = () => { const f = m.error ? null : tzChartFinished(m, { ...TZC, ...read() }); d.querySelector('.tzc-page').textContent = (f ? `Stitched: ${f.cm[0]} × ${f.cm[1]} cm · ` : '') + 'Page: ' + pg.label; };
  d.addEventListener('change', say); say();
  d.querySelector('.tzc-pdf').onclick = () => { const o = read(); close(); exportStitchChart(t, o); };
  d.querySelector('.tzc-png').onclick = () => { const o = read(); Object.assign(TZC, o); close(); exportStitchChartPng(t, o); };
  d.querySelector('.tzc-x').onclick = close;
  d.querySelector('.tzc-pdf').focus();
}
// menu rows for a layer or artboard with Tatreez stitches (none otherwise)
function tzChartRows(t, prefix = '') {
  if (!t || typeof designing !== 'function' || !designing() || !tzChartLayers(t).length) return [];
  return [{ label: `${prefix}${prefix ? 's' : 'S'}titch chart PDF…`, run: () => exportStitchChart(t) }, { label: `${prefix}${prefix ? 's' : 'S'}titch chart PNG`, run: () => exportStitchChartPng(t) }];
}
// File › Export and the Export button: the artboard being exported if it has Tatreez layers, else the current drawing layer
function tzChartExportRows(prefix = '') {
  const bd = typeof boardToExport === 'function' ? boardToExport() : null, g = G();
  if (bd && tzChartLayers(bd).length) return tzChartRows(bd, `${prefix}“${bd.name}” `);
  return tzOn(g) ? tzChartRows(g, prefix) : [];
}

if (typeof module === 'object' && module.exports) module.exports = { TZ_SYMBOLS, tzChartJoin, tzChartFinished, tzChartThreadPerStitch, tzChartSkeins, tzChartLayout, tzChartPages, tzChartSvg };
