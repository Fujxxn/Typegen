/* TGTatreez: the maths of Tatreez (Palestinian cross-stitch) charts, on a grid of cells. Cell (i, j) covers
   [i*w, (i+1)*w) x [j*w, (j+1)*w); y runs down. Pure: no DOM, nothing outside the factory, so the whole factory can be
   sent to a worker as source (TGTatreezFactory.toString()).

     cellOf(x, y, w)              the cell holding a point
     lineCells(a, b)              the cells a line between two cells crosses, each sharing an edge with the last
     motifCells(m, rot, flip)     a motif turned clockwise (0 / 90 / 180 / 270) and/or flipped left-right, re-based to 0,0
     symComplete(cells, size, s)  cells drawn in the wedge, mirrored into the whole frame (none, mirrorX, mirrorY, four, eight)
     symWedge(i, j, size, s)      is a cell in the wedge you draw in
     trimFrame(cells, n, s)       the builder's n x n frame cut to its cells, the symmetry's centre kept in the middle
     cleanMotif(o)                a motif record with its defaults filled in, or null
     compose(strokes, w)          strokes -> { cells: Map, fills }: stitch, erase, place (rhythm, clearing), fill, text
     textCells(mask, cols, rows)  a typed text's mask as cells (more than half covered; spurs, lone cells and holes cleaned)
     inkOf(cells, w)              the cells as engine contours (an X of two bars per cell)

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

  // The builder's square frame (n cells, its centre cell n >> 1) cut down to the cells stitched in it, so a saved motif is
  // as big as what was drawn and its rhythm follows it. Along an axis its symmetry mirrors, the cut reaches as far either
  // side of the centre as the farthest cell (the centre stays the middle cell); eight-way stays square; along the others,
  // the cells' extent. -> { cells (moved into the cut), w, h, x0, y0 (the cut's corner in the frame) }; none: the frame.
  function trimFrame(cells, n, sym) {
    const list = (cells || []).filter(q => Array.isArray(q) && Number.isInteger(q[0]) && Number.isInteger(q[1]));
    if (!list.length) return { cells: [], w: n, h: n, x0: 0, y0: 0 };
    const c = n >> 1, mx = sym === 'mirrorX' || sym === 'four' || sym === 'eight', my = sym === 'mirrorY' || sym === 'four' || sym === 'eight';
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (const q of list) { i0 = Math.min(i0, q[0]); i1 = Math.max(i1, q[0]); j0 = Math.min(j0, q[1]); j1 = Math.max(j1, q[1]); }
    let rx = Math.max(c - i0, i1 - c), ry = Math.max(c - j0, j1 - c);
    if (sym === 'eight') rx = ry = Math.max(rx, ry);
    const x0 = mx ? c - rx : i0, y0 = my ? c - ry : j0, w = mx ? 2 * rx + 1 : i1 - i0 + 1, h = my ? 2 * ry + 1 : j1 - j0 + 1;
    return { cells: list.map(q => [q[0] - x0, q[1] - y0, ...q.slice(2)]), w, h, x0, y0 };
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

  /* ---------------- typed letters ---------------- */
  // A mask (one alpha byte per pixel, w x h) laid on cols x rows cells, the pixels shared out evenly: a cell is on when more
  // than half of its pixels are covered (alpha 128 or more). Then, all read from that first map: a single-cell spur goes
  // (one 4-neighbour, itself set on a solid part: that neighbour has all four on), and so does a lone cell (no neighbour,
  // diagonals included); the end of a line one cell thick, a diagonal step and a peak on a thin top stay, as at small
  // heights they are the letter. An empty cell with all four neighbours on is a hole and is stitched. -> [[i, j]], row by row.
  function textCells(mask, cols, rows) {
    const W = mask && mask.w | 0, H = mask && mask.h | 0, D = mask && mask.data, out = [];
    cols = cols | 0; rows = rows | 0;
    if (!W || !H || !D || cols < 1 || rows < 1) return out;
    const on = new Uint8Array(cols * rows);
    for (let j = 0; j < rows; j++) {
      const y0 = Math.floor(j * H / rows), y1 = Math.floor((j + 1) * H / rows);
      for (let i = 0; i < cols; i++) {
        const x0 = Math.floor(i * W / cols), x1 = Math.floor((i + 1) * W / cols), n = (x1 - x0) * (y1 - y0);
        if (n <= 0) continue;
        let k = 0;
        for (let y = y0; y < y1; y++) for (let x = x0, r = y * W; x < x1; x++) if (D[r + x] >= 128) k++;
        if (k * 2 > n) on[j * cols + i] = 1;
      }
    }
    const at = (i, j) => (i >= 0 && j >= 0 && i < cols && j < rows ? on[j * cols + i] : 0);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const n4 = (a, b) => at(a - 1, b) + at(a + 1, b) + at(a, b - 1) + at(a, b + 1), nb = n4(i, j);
      if (!on[j * cols + i]) { if (nb === 4) out.push([i, j]); continue; }
      if (nb === 0 && !(at(i - 1, j - 1) + at(i + 1, j - 1) + at(i - 1, j + 1) + at(i + 1, j + 1))) continue;      // lone
      if (nb === 1 && n4(...(at(i - 1, j) ? [i - 1, j] : at(i + 1, j) ? [i + 1, j] : at(i, j - 1) ? [i, j - 1] : [i, j + 1])) === 4) continue;      // spur
      out.push([i, j]);
    }
    return out;
  }

  /* ---------------- compose ---------------- */
  // Strokes -> the piece: a cell map and the fills (kept so a later motif can clear room in them). Strokes are applied in
  // order, so a later one wins. A stroke is { pts: flat x,y in design units, w, tz }; tz.op: stitch, erase, place, fill, text.
  const thr = t => (Number.isInteger(t) && t >= 0 ? t : 0);
  function polyHas(P, x, y) {                                 // even-odd point in polygon, P flat
    let inside = false;
    for (let a = 0, b = P.length - 2; a < P.length; b = a, a += 2) {
      const xa = P[a], ya = P[a + 1], xb = P[b], yb = P[b + 1];
      if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) inside = !inside;
    }
    return inside;
  }
  const mapThread = (t, map) => thr(map && typeof map === 'object' ? (map[t] !== undefined ? map[t] : t) : Number.isInteger(map) ? map : t);

  function compose(strokes, w) {
    const cells = new Map(), fills = [], polys = [];
    (strokes || []).forEach((st, from) => {
      const tz = (st && st.tz) || {}, P = (st && st.pts) || [];
      if (P.length < 2) return;
      const first = cellOf(P[0], P[1], w), last = cellOf(P[P.length - 2], P[P.length - 1], w);
      const put = (i, j, t, s) => cells.set(key(i, j), { t, s, from });

      // clear whole copies of earlier fills that come within `gap` cells of these cells
      const clearFor = list => {
        if (!list.length) return;
        const gap = Number.isFinite(tz.gap) ? tz.gap : 1;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const c of list) { x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]); }
        for (const f of fills) {
          f.copies = f.copies.filter(cp => {
            if (cp.bb[0] > x1 + gap || cp.bb[2] < x0 - gap || cp.bb[1] > y1 + gap || cp.bb[3] < y0 - gap) return true;
            const hit = cp.cl.some(([a, b]) => list.some(c => Math.abs(a - c[0]) <= gap && Math.abs(b - c[1]) <= gap));
            if (hit) for (const k of cp.keys) { const v = cells.get(k); if (v && v.from === f.from && !f.copies.some(o => o !== cp && o.keys.includes(k))) cells.delete(k); }
            return !hit;
          });
        }
      };
      const lay = (list, origin, tmap) => {
        for (const c of list) put(origin[0] + c[0], origin[1] + c[1], mapThread(thr(c[2]), tmap), c[3] === '/' || c[3] === '\\' ? c[3] : 'x');
      };

      if (tz.op === 'stitch' || tz.op === 'erase') {
        let prev = null;
        for (let k = 0; k < P.length - 1; k += 2) {
          const c = cellOf(P[k], P[k + 1], w);
          for (const [i, j] of prev ? lineCells(prev, c) : [c]) {
            if (tz.op === 'erase') cells.delete(key(i, j)); else put(i, j, thr(tz.thread), 'x');
          }
          prev = c;
        }
      } else if (tz.op === 'place') {
        const m0 = cleanMotif(tz.m);
        if (!m0) return;
        const m = motifCells(m0, tz.rot, tz.flip), cx = m.w >> 1, cy = m.h >> 1;
        let at = [last[0] - cx, last[1] - cy];
        if (!tz.free) {
          for (let q = fills.length - 1; q >= 0; q--) {
            const f = fills[q];
            if (!polyHas(polys[f.from], (last[0] + 0.5) * w, (last[1] + 0.5) * w)) continue;
            const [dx, dy, ox] = f.step, fc = f.centre, C = f.cols;
            // nearest lattice copy by its centre cell (the half-drop runs along rows, or along columns for a copy turned 90 / 270)
            const sp = C ? dx : dy, ss = C ? dy : dx;
            let best = null, bd = Infinity;
            const p0 = Math.round(((C ? last[0] - fc[0] - f.origin[0] : last[1] - fc[1] - f.origin[1])) / sp);
            for (let p = p0 - 1; p <= p0 + 1; p++) {
              const off = ((p % 2) + 2) % 2 ? ox : 0, s0 = Math.round((C ? last[1] - fc[1] - f.origin[1] - off : last[0] - fc[0] - f.origin[0] - off) / ss);
              for (let q2 = s0 - 2; q2 <= s0 + 2; q2++) {
                const ci = f.origin[0] + fc[0] + (C ? p * sp : off + q2 * ss), cj = f.origin[1] + fc[1] + (C ? off + q2 * ss : p * sp), d = (ci - last[0]) ** 2 + (cj - last[1]) ** 2;
                if (d < bd) { bd = d; best = [ci, cj]; }
              }
            }
            if (best) at = [best[0] - cx, best[1] - cy];
            break;
          }
        }
        clearFor(m.cells.map(c => [at[0] + c[0], at[1] + c[1]]));
        lay(m.cells, at, tz.thread);
      } else if (tz.op === 'fill') {
        const m0 = cleanMotif(tz.m);
        if (!m0) return;
        const m = motifCells(m0, tz.rot, tz.flip), turned = (((tz.rot | 0) / 90) % 2 + 2) % 2 === 1;
        // a quarter turn turns the rhythm too: the steps swap and the half-drop runs along columns
        const [dx, dy, ox] = turned ? [m0.repeat[1], m0.repeat[0], m0.repeat[2]] : m0.repeat;
        polys[from] = P;
        // the lattice's origin: the first point's cell, moved by tz.at (whole cells; a quarter turn or flip of the stroke
        // sets it, so the copies land where the turned copies were: app-tatreez.js › countable transforms)
        const org = Array.isArray(tz.at) && Number.isInteger(tz.at[0]) && Number.isInteger(tz.at[1]) ? [first[0] + tz.at[0], first[1] + tz.at[1]] : first;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let k = 0; k < P.length; k += 2) { x0 = Math.min(x0, P[k]); x1 = Math.max(x1, P[k]); y0 = Math.min(y0, P[k + 1]); y1 = Math.max(y1, P[k + 1]); }
        const lo = cellOf(x0, y0, w), hi = cellOf(x1, y1, w);
        const C = turned, f = { from, origin: org, step: [dx, dy, ox], cols: C, copies: [], centre: [m.w >> 1, m.h >> 1] };
        const sp = C ? dx : dy, ss = C ? dy : dx, pl = C ? lo[0] - org[0] : lo[1] - org[1], ph = C ? hi[0] - org[0] : hi[1] - org[1];
        const sl = C ? lo[1] - org[1] : lo[0] - org[0], sh = C ? hi[1] - org[1] : hi[0] - org[0], pm = C ? m.w : m.h, sm = C ? m.h : m.w;
        const claimed = new Set();                                   // copies of one fill never share a cell
        for (let pp = Math.floor((pl - pm) / sp); pp <= Math.ceil(ph / sp); pp++) {
          const off = ((pp % 2) + 2) % 2 ? ox : 0;
          for (let q2 = Math.floor((sl - off - sm) / ss); q2 <= Math.ceil((sh - off) / ss); q2++) {
            const at = C ? [org[0] + pp * sp, org[1] + off + q2 * ss] : [org[0] + off + q2 * ss, org[1] + pp * sp], keys = [], cl = [];
            let bb = [Infinity, Infinity, -Infinity, -Infinity];
            for (const c of m.cells) {
              const i = at[0] + c[0], j = at[1] + c[1], k = key(i, j);
              if (claimed.has(k) || !polyHas(P, (i + 0.5) * w, (j + 0.5) * w)) continue;
              claimed.add(k);
              put(i, j, thr(c[2]) === c[2] ? mapThread(c[2], tz.thread) : 0, c[3] === '/' || c[3] === '\\' ? c[3] : 'x');
              keys.push(k); cl.push([i, j]);
              bb = [Math.min(bb[0], i), Math.min(bb[1], j), Math.max(bb[2], i), Math.max(bb[3], j)];
            }
            if (keys.length) f.copies.push({ at, keys, cl, bb });
          }
        }
        fills.push(f);
      } else if (tz.op === 'text') {
        const list = (Array.isArray(tz.cells) ? tz.cells : []).filter(c => Array.isArray(c) && Number.isInteger(c[0]) && Number.isInteger(c[1]));
        clearFor(list.map(c => [first[0] + c[0], first[1] + c[1]]));
        lay(list, first, null);
      } else return;

      if ((tz.op === 'text' || tz.op === 'fill') && Array.isArray(tz.edits)) {
        for (const e of tz.edits) {
          if (!Array.isArray(e) || !Number.isInteger(e[0]) || !Number.isInteger(e[1])) continue;
          const i = first[0] + e[0], j = first[1] + e[1];      // (relative to the first point's cell, as a text's cells: they move with the stroke)
          if (e[2] === null || e[2] === undefined) cells.delete(key(i, j)); else put(i, j, thr(e[2]), 'x');
        }
      }
    });
    // the fills as plain data (no scratch fields)
    return { cells, fills: fills.map(f => ({ from: f.from, origin: f.origin, step: f.step, cols: f.cols, copies: f.copies.map(c => ({ at: c.at, keys: c.keys })) })) };
  }

  /* ---------------- ink ---------------- */
  // Contours for the engine: clockwise on the page = ink. Each cell an X of two bars inset 12 % of w, 0.18 w wide.
  const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const cw = P => (area(P) > 0 ? P : P.slice().reverse());
  const toContour = P => P.map((c, k) => [k ? 'L' : 'M', c[0], c[1]]);
  function bar(x0, y0, x1, y1, half) {
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, nx = -dy / d * half, ny = dx / d * half;
    return toContour(cw([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]));
  }
  function inkOf(cells, w) {
    const out = [], ins = 0.12 * w, half = 0.09 * w;
    for (const [k, v] of cells) {
      const [i, j] = k.split(',').map(Number), x = i * w, y = j * w;
      if (v.s !== '/') out.push(bar(x + ins, y + ins, x + w - ins, y + w - ins, half));
      if (v.s !== '\\') out.push(bar(x + ins, y + w - ins, x + w - ins, y + ins, half));
    }
    return out;
  }

  /* ---------------- the brush ---------------- */
  // The node: a stroke's own cells as ink (previews only; the piece's threads come from compose on the layer).
  const NODE_DEFS = {
    tzStitch: {
      name: 'Tatreez stitch', in: 'path', out: 'shape',
      hint: 'The line becomes cross-stitches on a grid: each stroke sits on its own cells, one X per cell',
      params: {},
      fn: (paths, p, w) => {
        const contours = [];
        for (const q of paths) if (q && q.pts && q.pts.length) for (const c of inkOf(compose([{ pts: q.pts.flat(), w, tz: { op: 'stitch' } }], w).cells, w)) contours.push(c);
        return { contours, blobs: [] };
      },
    },
  };
  const NODE_MENU = [['Draw the line', ['tzStitch']]];
  // Plug the node into an engine (a TGBrush instance): only types it lacks are added. Safe to call more than once.
  function install(e) {
    if (!e || !e.NODE_DEFS || e.__tzNodes) return e;
    for (const k in NODE_DEFS) if (!Object.prototype.hasOwnProperty.call(e.NODE_DEFS, k)) e.NODE_DEFS[k] = NODE_DEFS[k];
    if (Array.isArray(e.NODE_MENU)) for (const [g, types] of NODE_MENU) {
      let row = e.NODE_MENU.find(x => x[0] === g);
      if (!row) e.NODE_MENU.push(row = [g, []]);
      for (const ty of types) if (!row[1].includes(ty) && e.NODE_DEFS[ty] === NODE_DEFS[ty]) row[1].push(ty);
    }
    try { Object.defineProperty(e, '__tzNodes', { value: true }); } catch (x) { /* a frozen engine object */ }
    return e;
  }
  const BN = (id, type, x, y, params) => ({ id, type, x, y, params: params || {} }), BL = (from, to) => ({ from, to });
  const BRUSHES = [{
    id: 'tatreez', name: 'Tatreez',
    note: 'Tatreez (Palestinian cross-stitch): the line is stitched on a grid, one cross per cell; motifs, symmetry and fills are made on the layer.',
    nodes: [BN('n1', 'stroke', 20, 110), BN('n3', 'tzStitch', 240, 90), BN('n5', 'output', 460, 110)],
    links: [BL('n1', 'n3'), BL('n3', 'n5')],
  }];

  return { key, cellOf, lineCells, motifCells, symComplete, symWedge, trimFrame, cleanMotif, textCells, compose, inkOf, NODE_DEFS, NODE_MENU, install, BRUSHES };
}
var TGTatreez = TGTatreezFactory();
if (typeof module === 'object' && module.exports) { module.exports = TGTatreez; module.exports.factory = TGTatreezFactory; }
