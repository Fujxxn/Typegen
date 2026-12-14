/* TGTatreez: the maths of Tatreez (Palestinian cross-stitch) charts, on a grid of cells. Cell (i, j) covers
   [i*w, (i+1)*w) x [j*w, (j+1)*w); y runs down. Pure: no DOM, nothing outside the factory, so the whole factory can be
   sent to a worker as source (TGTatreezFactory.toString()).

     cellOf(x, y, w)              the cell holding a point
     lineCells(a, b)              the cells a line between two cells crosses, each sharing an edge with the last
     motifCells(m, rot, flip)     a motif turned clockwise (0 / 90 / 180 / 270) and/or flipped left-right, re-based to 0,0
     symComplete(cells, size, s)  cells drawn in the wedge, mirrored into the whole frame (none, mirrorX, mirrorY, four, eight)
     symWedge(i, j, size, s)      is a cell in the wedge you draw in
     cleanMotif(o)                a motif record with its defaults filled in, or null

   A cell is [i, j, t, s]: t the thread, s 'x' (full cross) or a half stitch '/' '\'. A backstitch is [i0, j0, i1, j1, t]
   on cell corners (0..w, 0..h). Test: node --test _test/tatreez.test.js */
function TGTatreezFactory() {
  'use strict';

  const key = (i, j) => i + ',' + j;
  const cellOf = (x, y, w) => [Math.floor(x / w) + 0, Math.floor(y / w) + 0];
  const SWAP = { '/': '\\', '\\': '/' };
  const swap = s => SWAP[s] || s;

  /* ---------------- lines ---------------- */
  // Supercover: walk from a to b one edge at a time, so a diagonal step is two steps and the line never has a gap.
  // When the line runs exactly through a corner, the horizontal step goes first.
  function lineCells(a, b) {
    let i = a[0], j = a[1];
    const dx = b[0] - i, dy = b[1] - j, nx = Math.abs(dx), ny = Math.abs(dy), sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
    const out = [[i, j]];
    for (let ix = 0, iy = 0; ix < nx || iy < ny;) {
      const d = (1 + 2 * ix) * ny - (1 + 2 * iy) * nx;      // < 0: the next crossing is a vertical edge, > 0: a horizontal one
      if (iy >= ny || (ix < nx && d <= 0)) { i += sx; ix++; } else { j += sy; iy++; }
      out.push([i, j]);
    }
    return out;
  }

  /* ---------------- motif turns ---------------- */
  // Order: flip left-right first, then turn clockwise. A cell (i, j) of a w x h box turns to (h-1-j, i); a corner point
  // (x, y) turns to (h-y, x). A single turn (90 / 270) or a flip swaps the slant of half stitches.
  function motifCells(m, rot, flip) {
    let w = m.w, h = m.h;
    let cells = (m.cells || []).map(c => [c[0], c[1], c[2] || 0, c[3] || 'x']);
    let back = (m.back || []).map(b => b.slice());
    if (flip) {
      cells = cells.map(c => [w - 1 - c[0], c[1], c[2], swap(c[3])]);
      back = back.map(b => [w - b[0], b[1], w - b[2], b[3], b[4]]);
    }
    const turns = (((rot | 0) / 90) % 4 + 4) % 4;
    for (let k = 0; k < turns; k++) {
      cells = cells.map(c => [h - 1 - c[1], c[0], c[2], swap(c[3])]);
      back = back.map(b => [h - b[1], b[0], h - b[3], b[2], b[4]]);
      const t = w; w = h; h = t;
    }
    return { w, h, cells, back };
  }

  /* ---------------- symmetry ---------------- */
  // The images of one cell under a symmetry: [i, j, swapSlant]. Mirroring across one axis turns / into \ ; across both
  // (a half turn) or the diagonal it stays. Eight-way needs a square frame (otherwise it falls back to four-way).
  function images(i, j, w, h, sym) {
    const mx = sym === 'mirrorX' || sym === 'four' || sym === 'eight', my = sym === 'mirrorY' || sym === 'four' || sym === 'eight';
    const out = [[i, j, false]];
    if (mx) out.push([w - 1 - i, j, true]);
    if (my) out.push([i, h - 1 - j, true]);
    if (mx && my) out.push([w - 1 - i, h - 1 - j, false]);
    if (sym === 'eight' && w === h) for (const o of out.slice()) out.push([o[1], o[0], o[2]]);
    return out;
  }

  function symComplete(cells, size, sym) {
    const w = size[0], h = size[1], seen = new Set(), out = [];
    for (const c of cells) {
      for (const [i, j, sw] of images(c[0], c[1], w, h, sym)) {
        if (i < 0 || j < 0 || i >= w || j >= h || seen.has(key(i, j))) continue;
        seen.add(key(i, j));
        out.push([i, j, c[2], sw ? swap(c[3] || 'x') : (c[3] || 'x')]);
      }
    }
    return out;
  }

  function symWedge(i, j, size, sym) {
    const w = size[0], h = size[1];
    const left = i <= Math.floor((w - 1) / 2), top = j <= Math.floor((h - 1) / 2);
    if (sym === 'mirrorX') return left;
    if (sym === 'mirrorY') return top;
    if (sym === 'four') return left && top;
    if (sym === 'eight') return w === h ? left && top && j <= i : left && top;
    return true;
  }

  /* ---------------- motif record ---------------- */
  function cleanMotif(o) {
    if (!o || typeof o !== 'object') return null;
    const w = Math.floor(o.w), h = Math.floor(o.h);
    if (!(w >= 1) || !(h >= 1)) return null;
    const m = Object.assign({}, o, { w, h });
    m.cells = (Array.isArray(o.cells) ? o.cells : []).filter(c => Array.isArray(c) && Number.isInteger(c[0]) && Number.isInteger(c[1]) &&
      c[0] >= 0 && c[1] >= 0 && c[0] < w && c[1] < h).map(c => [c[0], c[1], Number.isInteger(c[2]) && c[2] >= 0 ? c[2] : 0, c[3] === '/' || c[3] === '\\' ? c[3] : 'x']);
    if (Array.isArray(o.back)) m.back = o.back.filter(b => Array.isArray(b) && b.slice(0, 4).every(Number.isFinite) &&
      b[0] >= 0 && b[2] >= 0 && b[0] <= w && b[2] <= w && b[1] >= 0 && b[3] >= 0 && b[1] <= h && b[3] <= h).map(b => [b[0], b[1], b[2], b[3], Number.isInteger(b[4]) && b[4] >= 0 ? b[4] : 0]);
    m.sym = ['none', 'mirrorX', 'mirrorY', 'four', 'eight'].includes(o.sym) ? o.sym : 'none';
    const r = o.repeat;
    m.repeat = Array.isArray(r) && r.length >= 2 && r[0] >= 1 && r[1] >= 1 ? [r[0] | 0, r[1] | 0, r[2] | 0] : [w + 1, h + 1, 0];
    return m;
  }

  return { key, cellOf, lineCells, motifCells, symComplete, symWedge, cleanMotif };
}
var TGTatreez = TGTatreezFactory();
if (typeof module === 'object' && module.exports) { module.exports = TGTatreez; module.exports.factory = TGTatreezFactory; }
