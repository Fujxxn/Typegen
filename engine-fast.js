/* ============================================================
   Faster engine parts, shared by every brush engine: the live one, the frozen copies brushes are locked to, and forks.
   Loaded before locks.js. A frozen engine keeps its bytes, its id and its look for ever, so speed work done in brushes.js
   never reached the brushes of an older project. Here the heavy functions live once, outside the engines:
     TGEngineFast.patch(src) -> src    an engine's source text as it is built (Locks.build / live): each function named in
                                       RULES whose text is one of the known ones hands its work to the kit instead.
                                       A text that is not known (a fork that changed it) is left alone.
     TGEngineFast.kit                  given to the engine as h.fast
     TGEngineFast.wire(engine)         tells the kit when a pass is a quick one (a stroke being drawn)
   What is replaced, and what it promises:
     boxBlur, isoLoops, meltContours,
     rimNoise                          the live engine's own: the same numbers to the last bit (_test/tools/engine-same.js)
     metaContours                      Metaball ink (the Liquid brush). A drawing on one small enough field is the same to
                                       the last bit; what is new is
                                         - a layer too big for one field (it was drawn ever coarser) and strokes drawn
                                           zoomed in are worked out cluster by cluster, each on a field fine enough for it
                                         - while a stroke is drawn, clusters it does not touch keep the outlines they have
     linkStrokes, measureStructure     strokes too far apart to matter to each other are told by their boxes: the same
                                       numbers to the last bit
     veilField                         Vesper Veil's ink, kept while the strands it is made of are the same
     run                               a brush with a Metaball node and a size under FINE is worked out at size FINE and
                                       scaled back: its nodes lay points at fixed distances (0.15, 0.12 ... of a cell),
                                       which turned a fine stroke into loose beads
   A factory, so its source text can be handed to the picture worker (app-pvwork.js). No DOM.
   Tests: node --test _test/engine-fast.test.js; node _test/tools/engine-same.js; node _test/regress/ui.js strokezoom
   ============================================================ */
function TGEngineFastFactory() {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let QUICK = false;

  /* ---------------- shared with the live engine: copied from brushes.js, same output ---------------- */
  let blurRow = null, blurAcc = null, blurOut = null;
  function boxBlur(F, W, H, r) {
    const n = 2 * r + 1, N = W * H;
    if (!blurRow || blurRow.length < W) { blurRow = new Float32Array(W); blurAcc = new Float64Array(W); }
    if (!blurOut || blurOut.length < N) blurOut = new Float32Array(N);
    const tmp = blurRow, col = blurAcc, O = blurOut, wide = W > 2 * r + 1;
    for (let y = 0; y < H; y++) {
      const base = y * W;
      let acc = 0;
      for (let x = 0; x <= r && x < W; x++) acc += F[base + x];
      if (wide) {
        const xb = W - r - 1;
        for (let x = 0; x < r; x++) { tmp[x] = acc / n; acc += F[base + x + r + 1]; }
        for (let x = r; x < xb; x++) { tmp[x] = acc / n; acc += F[base + x + r + 1]; acc -= F[base + x - r]; }
        for (let x = xb; x < W; x++) { tmp[x] = acc / n; acc -= F[base + x - r]; }
      } else for (let x = 0; x < W; x++) { tmp[x] = acc / n; if (x + r + 1 < W) acc += F[base + x + r + 1]; if (x - r >= 0) acc -= F[base + x - r]; }
      for (let x = 0; x < W; x++) F[base + x] = tmp[x];
    }
    for (let x = 0; x < W; x++) col[x] = 0;
    for (let y = 0; y <= r && y < H; y++) { const b = y * W; for (let x = 0; x < W; x++) col[x] += F[b + x]; }
    for (let y = 0; y < H; y++) {
      const b = y * W, add = y + r + 1 < H ? (y + r + 1) * W : -1, sub = y - r >= 0 ? (y - r) * W : -1;
      if (add >= 0 && sub >= 0) for (let x = 0; x < W; x++) { const a = col[x]; O[b + x] = a / n; col[x] = a + F[add + x] - F[sub + x]; }
      else if (add >= 0) for (let x = 0; x < W; x++) { const a = col[x]; O[b + x] = a / n; col[x] = a + F[add + x]; }
      else if (sub >= 0) for (let x = 0; x < W; x++) { const a = col[x]; O[b + x] = a / n; col[x] = a - F[sub + x]; }
      else for (let x = 0; x < W; x++) O[b + x] = col[x] / n;
    }
    for (let i = 0; i < N; i++) F[i] = O[i];
  }

  let isoA = null, isoB = null;
  const ISO_DX = [1, 0, -1, 0], ISO_DY = [0, 1, 0, -1], ISO_NC = [0, 1, 0, -1], ISO_NR = [-1, 0, 1, 0];
  function isoLoops(F, W, H) {
    const S = W + 1, NV = S * (H + 1), ENDK = [1, S, -1, -S];
    if (!isoA || isoA.length < NV) { isoA = new Int32Array(NV); isoB = new Int32Array(NV); }
    const VA = isoA, VB = isoB;
    let cap = 4096, ne = 0, EC = new Int32Array(cap), EK = new Int32Array(cap), ES = new Uint8Array(cap);
    const add = (i, side, k) => {
      if (ne === cap) { cap *= 2; const c2 = new Int32Array(cap), k2 = new Int32Array(cap), s2 = new Uint8Array(cap); c2.set(EC); k2.set(EK); s2.set(ES); EC = c2; EK = k2; ES = s2; }
      EC[ne] = i; EK[ne] = k; ES[ne] = side;
      if (!VA[k]) VA[k] = ne + 1; else VB[k] = ne + 1;
      ne++;
    };
    for (let r = 0; r < H; r++) for (let c = 0, i = r * W, k = r * S; c < W; c++, i++, k++) {
      if (!(F[i] >= 1)) continue;
      if (r === 0 || !(F[i - W] >= 1)) add(i, 0, k);
      if (c === W - 1 || !(F[i + 1] >= 1)) add(i, 1, k + 1);
      if (r === H - 1 || !(F[i + W] >= 1)) add(i, 2, k + S + 1);
      if (c === 0 || !(F[i - 1] >= 1)) add(i, 3, k + S);
    }
    const used = new Uint8Array(ne), loops = [];
    const walk = start => {
      if (used[start]) return;
      const pts = [];
      let cur = start;
      while (cur >= 0 && !used[cur]) {
        used[cur] = 1;
        const i = EC[cur], sd = ES[cur], c = i % W, r = (i - c) / W, dc = ISO_NC[sd], dr = ISO_NR[sd], nc = c + dc, nr = r + dr;
        const va = Math.log(Math.max(F[i], 1e-9)), vb = (nc >= 0 && nr >= 0 && nc < W && nr < H) ? Math.log(Math.max(F[nr * W + nc], 1e-9)) : -20, t = clamp(va / (va - vb || 1), 0.02, 0.98);
        pts.push([c + 0.5 + dc * t, r + 0.5 + dr * t]);
        const k2 = EK[cur] + ENDK[sd], a = VA[k2] - 1, b = VB[k2] - 1;
        if (b < 0) { cur = a; continue; }
        const rx = -ISO_DY[sd], ry = ISO_DX[sd];
        cur = ISO_DX[ES[a]] === rx && ISO_DY[ES[a]] === ry ? a : ISO_DX[ES[b]] === rx && ISO_DY[ES[b]] === ry ? b : !used[a] ? a : !used[b] ? b : -1;
      }
      if (pts.length >= 4) loops.push(pts);
    };
    for (let e = 0; e < ne; e++) {
      const k = EK[e];
      if (VA[k] - 1 !== e) continue;                 // (the second edge of a corner comes right after the first, as it did in its list)
      walk(e);
      if (VB[k]) walk(VB[k] - 1);
    }
    for (let e = 0; e < ne; e++) { VA[EK[e]] = 0; VB[EK[e]] = 0; }
    return loops;
  }

  function meltContours(caps, out, smoothLoop) {
    if (!caps.length) return;
    const groups = new Map();                        // strokes of similar softness melt together
    for (const c of caps) {
      const key = Math.round(c.sigma / 0.04) + ':' + c.level;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(c);
    }
    for (const list of groups.values()) {
      const sigma = list.reduce((s, c) => s + c.sigma, 0) / list.length, level = list[0].level;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of list) {
        const r = Math.max(c.ar, c.br) + 3.2 * sigma;
        x0 = Math.min(x0, c.ax - r, c.bx - r); x1 = Math.max(x1, c.ax + r, c.bx + r);
        y0 = Math.min(y0, c.ay - r, c.by - r); y1 = Math.max(y1, c.ay + r, c.by + r);
      }
      let step = clamp(sigma / 3, 0.025, 0.08);
      while (((x1 - x0) / step + 3) * ((y1 - y0) / step + 3) > 700000) step *= 1.2;
      const W = Math.ceil((x1 - x0) / step) + 3, H = Math.ceil((y1 - y0) / step) + 3, ox = x0 - step, oy = y0 - step;
      const F = new Float32Array(W * H);
      for (const c of list) {                        // paint each piece of line, soft-edged to a fraction of a grid square
        const r = Math.max(c.ar, c.br) + step, dx = c.bx - c.ax, dy = c.by - c.ay, l2 = dx * dx + dy * dy;
        const c0 = Math.max(0, Math.floor((Math.min(c.ax, c.bx) - r - ox) / step)), c1 = Math.min(W - 1, Math.ceil((Math.max(c.ax, c.bx) + r - ox) / step));
        const r0 = Math.max(0, Math.floor((Math.min(c.ay, c.by) - r - oy) / step)), r1 = Math.min(H - 1, Math.ceil((Math.max(c.ay, c.by) + r - oy) / step));
        // (a square beyond the widest end's reach + half a square takes no ink: it is passed over before the square root.
        //  The margin keeps every square that could take ink; those are worked out exactly as they always were)
        const far = Math.max(c.ar, c.br) + step * 0.5, far2 = far * far * (1 + 1e-6) + 1e-12;
        // each row is walked only across the stretch the piece can reach there: its two round ends and the band between
        // them, grown a little (R) and by a square each side; the test above still decides every square in that stretch
        const R = far * 1.000001 + 1e-9, R2 = R * R, L = Math.sqrt(l2), sxl = Math.min(c.ax, c.bx) - R, sxr = Math.max(c.ax, c.bx) + R;
        for (let gy = r0; gy <= r1; gy++) {
          const py = oy + (gy + 0.5) * step, row = gy * W, ya = py - c.ay, yb = py - c.by;
          let xl = Infinity, xr = -Infinity;
          if (ya * ya <= R2) { const hw = Math.sqrt(R2 - ya * ya); xl = c.ax - hw; xr = c.ax + hw; }
          if (yb * yb <= R2) { const hw = Math.sqrt(R2 - yb * yb); xl = Math.min(xl, c.bx - hw); xr = Math.max(xr, c.bx + hw); }
          if (l2) {
            let bl = sxl, bh = sxr;
            if (Math.abs(dy) > 1e-12) { const xc = c.ax + ya * dx / dy, hw = R * L / Math.abs(dy); bl = Math.max(bl, xc - hw); bh = Math.min(bh, xc + hw); }
            else if (ya * ya > R2) bh = -Infinity;
            if (bl <= bh) { xl = Math.min(xl, bl); xr = Math.max(xr, bh); }
          }
          if (!(xl <= xr)) continue;
          const g0 = Math.max(c0, Math.floor((xl - ox) / step - 0.5) - 1), g1 = Math.min(c1, Math.ceil((xr - ox) / step - 0.5) + 1);
          for (let gx = g0; gx <= g1; gx++) {
            if (F[row + gx] >= 1) continue;            // (full already: no piece can add to it - the pieces of a line overlap a lot)
            const px = ox + (gx + 0.5) * step;
            let t = 0;
            if (l2) { t = ((px - c.ax) * dx + (py - c.ay) * dy) / l2; t = Math.min(1, Math.max(0, t)); }      // (clamp, written out)
            const ex = px - c.ax - t * dx, ey = py - c.ay - t * dy;
            if (ex * ex + ey * ey > far2) continue;
            const d = Math.hypot(ex, ey), cov = Math.min(1, Math.max(0, (c.ar + (c.br - c.ar) * t - d) / step + 0.5));
            if (cov > F[row + gx]) F[row + gx] = cov;
          }
        }
      }
      const sg = sigma / step, br = Math.max(1, Math.round((Math.sqrt(4 * sg * sg + 1) - 1) / 2));
      for (let k = 0; k < 3; k++) boxBlur(F, W, H, br);
      for (let i = 0; i < F.length; i++) F[i] /= level;          // so the outline sits where the ink is at `level`
      for (const loop of isoLoops(F, W, H)) {
        const pts = [];
        for (const [gx, gy] of loop) {
          const x = ox + gx * step, y = oy + gy * step, last = pts[pts.length - 1];
          if (!last || Math.hypot(x - last[0], y - last[1]) > step * 0.3) pts.push([x, y]);
        }
        if (pts.length >= 4) out.push(smoothLoop(pts));
      }
    }
  }

  const rimNoiseLat = new Map();         // seed -> { I0, J0, NW, NH, L }
  const rimNoiseCell = (seed, i, j) => { const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  function rimNoise(seed, x0, y0, x1, y1) {
    const i0 = Math.floor(x0) - 1, j0 = Math.floor(y0) - 1, nw = Math.ceil(x1) - i0 + 3, nh = Math.ceil(y1) - j0 + 3;
    let G = rimNoiseLat.get(seed);
    if (!G || i0 < G.I0 || j0 < G.J0 || i0 + nw > G.I0 + G.NW || j0 + nh > G.J0 + G.NH) {
      // a bigger one: what it held and what is asked for, with a quarter more room each way
      let I0 = i0, J0 = j0, I1 = i0 + nw, J1 = j0 + nh;
      if (G) { I0 = Math.min(I0, G.I0); J0 = Math.min(J0, G.J0); I1 = Math.max(I1, G.I0 + G.NW); J1 = Math.max(J1, G.J0 + G.NH); }
      const mx = Math.ceil((I1 - I0) / 4) + 2, my = Math.ceil((J1 - J0) / 4) + 2;
      if ((I1 - I0 + 2 * mx) * (J1 - J0 + 2 * my) <= 6e6) { I0 -= mx; J0 -= my; I1 += mx; J1 += my; }
      const NW = I1 - I0, NH = J1 - J0;
      if (NW * NH > 6e6) { I0 = i0; J0 = j0; }      // (too big to keep: just this window, not kept)
      const nW = NW * NH > 6e6 ? nw : NW, nH = NW * NH > 6e6 ? nh : NH, L = new Float32Array(nW * nH);
      for (let j = 0; j < nH; j++) for (let i = 0; i < nW; i++) L[j * nW + i] = rimNoiseCell(seed, i + I0, j + J0);
      G = { I0, J0, NW: nW, NH: nH, L };
      if (nW === NW) {
        rimNoiseLat.delete(seed);
        if (rimNoiseLat.size >= 300) rimNoiseLat.delete(rimNoiseLat.keys().next().value);
        rimNoiseLat.set(seed, G);
      }
    } else { rimNoiseLat.delete(seed); rimNoiseLat.set(seed, G); }      // (newest last)
    const L = G.L, NW = G.NW, off = (j0 - G.J0) * NW + (i0 - G.I0);
    return (x, y) => {
      const fi = Math.floor(x), fj = Math.floor(y), u = x - fi, v = y - fj, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const k = Math.min(nh - 2, Math.max(0, fj - j0)) * NW + Math.min(nw - 2, Math.max(0, fi - i0)) + off;      // (clamp to the window asked for, written out)
      return (L[k] * (1 - su) + L[k + 1] * su) * (1 - sv) + (L[k + NW] * (1 - su) + L[k + NW + 1] * su) * sv;
    };
  }

  /* ---------------- metaballs ---------------- */
  // Each blob adds g * exp(-(distance - radius) / blend) over the square it reaches; where the total is 1 is the surface.
  // b.s: how much finer than FINE the stroke was (run, below); none on a blob of an ordinary stroke.
  const MAX_CELLS = 420000;
  const QUICK_PAIRS = 900000;        // most blob x cell sums one cluster may cost while a stroke is being drawn
  const REACH = 5;

  // e^-v by table, linear between entries (worst relative error 5e-7)
  const TS = 512, TLOW = 40, THIGH = 25, TN = (TLOW + THIGH) * TS;
  let EXP = null;
  const expTable = () => { if (!EXP) { EXP = new Float64Array(TN + 2); for (let i = 0; i < TN + 2; i++) EXP[i] = Math.exp(TLOW - i / TS); } return EXP; };

  // the box round a list of blobs' reach, and their thinnest radius
  function extent(blobs) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, thin = Infinity, s = 1, smin = Infinity;
    for (const b of blobs) {
      const reach = b.r + REACH * b.k;
      if (b.x - reach < x0) x0 = b.x - reach; if (b.x + reach > x1) x1 = b.x + reach;
      if (b.y - reach < y0) y0 = b.y - reach; if (b.y + reach > y1) y1 = b.y + reach;
      if (b.r < thin) thin = b.r;
      const f = b.s || 1; if (f > s) s = f; if (f < smin) smin = f;
    }
    return { x0, y0, x1, y1, thin, s, smin };
  }
  const cellsAt = (e, step) => ((e.x1 - e.x0) / step + 3) * ((e.y1 - e.y0) / step + 3);

  // The field of `blobs` on a grid, by table: right to about a millionth wherever the border can be. First tiles of 4 x 4
  // squares: the least and the most the field can be anywhere in one, from each blob at the tile's middle and how fast it can
  // change over the tile. A tile all inside or all outside is not worked out square by square: 2 or 0 stands for it (exactBorder, or
  // `settle` here, puts the true number wherever the outline passes).
  const TILE = 4;
  function splat(F, W, H, ox, oy, step, blobs, settle) {
    const E = expTable(), TW = Math.ceil(W / TILE), TH = Math.ceil(H / TILE), NT = TW * TH;
    const lo = new Float32Array(NT), hi = new Float32Array(NT), half = TILE * step / 2, diag = half * Math.SQRT2 * 1.0001, side = TILE * step;
    const val = v => { const u = (v + TLOW) * TS; if (u >= TN) return 0; if (u <= 0) return E[0]; const i = u | 0; return E[i]; };      // (never less than e^-v by more than 0.2 %)
    for (const b of blobs) {
      const reach = b.r + REACH * b.k + step, bx = b.x, g = b.g, k = b.k, far = reach + half;
      const a0 = Math.max(0, Math.floor((bx - reach - ox) / side)), a1 = Math.min(TW - 1, Math.floor((bx + reach - ox) / side));
      const b0 = Math.max(0, Math.floor((b.y - reach - oy) / side)), b1 = Math.min(TH - 1, Math.floor((b.y + reach - oy) / side));
      const whole = reach - 2 * step - half;      // (a tile whose middle is this near, both ways, lies in the square the blob is summed over)
      for (let r = b0; r <= b1; r++) {
        const dy = oy + r * side + half - b.y;
        for (let c = a0; c <= a1; c++) {
          const dx = ox + c * side + half - bx;
          const d = Math.sqrt(dx * dx + dy * dy), t = r * TW + c;
          hi[t] += g * val((Math.max(0, d - diag) - b.r) / k);
          if (Math.abs(dx) <= whole && Math.abs(dy) <= whole) lo[t] += g * val((d + diag - b.r) / k);
        }
      }
    }
    const on = new Uint8Array(NT);
    let any = 0;
    for (let t = 0; t < NT; t++) if (hi[t] > 0.98 && lo[t] < 1.02) { on[t] = 1; any++; }
    for (let t = 0; t < NT; t++) if (!on[t] && lo[t] >= 1.02) {
      const c0 = (t % TW) * TILE, r0 = ((t / TW) | 0) * TILE;
      for (let r = r0; r < Math.min(H, r0 + TILE); r++) F.fill(2, r * W + c0, r * W + Math.min(W, c0 + TILE));
    }
    if (!any) return;
    tiles(F, W, H, ox, oy, step, blobs, on, TW, TH, 1);
    if (!settle) return;
    // where a tile told by its bounds lies beside a square of the other kind, the outline runs along it: worked out after all
    let more = 0;
    const is = (r, c) => F[r * W + c] >= 1;
    for (let r = 0; r < TH; r++) for (let c = 0; c < TW; c++) {
      const t = r * TW + c;
      if (c < TW - 1 && (!on[t] || !on[t + 1])) { const x = (c + 1) * TILE; for (let y = r * TILE; y < Math.min(H, (r + 1) * TILE); y++) if (is(y, x - 1) !== is(y, x)) { if (!on[t]) { on[t] = 2; more++; } if (!on[t + 1]) { on[t + 1] = 2; more++; } break; } }
      if (r < TH - 1 && (!on[t] || !on[t + TW])) { const y = (r + 1) * TILE; for (let x = c * TILE; x < Math.min(W, (c + 1) * TILE); x++) if (is(y - 1, x) !== is(y, x)) { if (!on[t]) { on[t] = 2; more++; } if (!on[t + TW]) { on[t + TW] = 2; more++; } break; } }
    }
    if (!more) return;
    for (let t = 0; t < NT; t++) if (on[t] === 2) { const c0 = (t % TW) * TILE, r0 = ((t / TW) | 0) * TILE; for (let r = r0; r < Math.min(H, r0 + TILE); r++) F.fill(0, r * W + c0, r * W + Math.min(W, c0 + TILE)); }
    tiles(F, W, H, ox, oy, step, blobs, on, TW, TH, 2);
  }
  // the squares of the tiles marked `mark`
  function tiles(F, W, H, ox, oy, step, blobs, on, TW, TH, mark) {
    const E = expTable(), nextOn = new Int32Array(TW * TH);
    for (let r = 0; r < TH; r++) { let n = TW; for (let c = TW - 1; c >= 0; c--) { if (on[r * TW + c] === mark) n = c; nextOn[r * TW + c] = n; } }
    for (const b of blobs) {
      const reach = b.r + REACH * b.k, bx = b.x, g = b.g, ik = TS / b.k, off = (TLOW - b.r / b.k) * TS;
      const c0 = Math.max(0, Math.floor((bx - reach - ox) / step)), c1 = Math.min(W - 1, Math.ceil((bx + reach - ox) / step));
      const r0 = Math.max(0, Math.floor((b.y - reach - oy) / step)), r1 = Math.min(H - 1, Math.ceil((b.y + reach - oy) / step));
      if (c0 > c1) continue;
      const tFrom = (c0 / TILE) | 0, tEnd = (c1 / TILE) | 0;
      for (let tr = (r0 / TILE) | 0; tr <= ((r1 / TILE) | 0); tr++) for (let tc = nextOn[tr * TW + tFrom]; tc <= tEnd; tc = tc + 1 < TW ? nextOn[tr * TW + tc + 1] : TW) {
        const a = Math.max(c0, tc * TILE), z = Math.min(c1, tc * TILE + TILE - 1), y1 = Math.min(r1, tr * TILE + TILE - 1);
        for (let r = Math.max(r0, tr * TILE); r <= y1; r++) {
          const dy = oy + (r + 0.5) * step - b.y, dy2 = dy * dy, row = r * W;
          for (let c = a; c <= z; c++) {
            const dx = ox + (c + 0.5) * step - bx, u = Math.sqrt(dx * dx + dy2) * ik + off;
            if (u >= TN) continue;
            if (u <= 0) { F[row + c] += g * E[0]; continue; }
            const i = u | 0, e = E[i];
            F[row + c] += g * (e + (E[i + 1] - e) * (u - i));
          }
        }
      }
    }
  }
  // ... and then the squares on the border (all the outline is read from) as the engine always worked them out, in the
  // same order, so every number the outline uses is the same to the last bit
  function exactBorder(F, W, H, ox, oy, step, blobs) {
    const N = W * H, need = new Uint8Array(N), cls = new Uint8Array(N);      // cls: 1 inside, 2 too close to call
    for (let i = 0; i < N; i++) { const v = F[i]; cls[i] = v > 0.998 && v < 1.002 ? 2 : v >= 1 ? 1 : 0; }
    for (let r = 0, i = 0; r < H; r++) for (let c = 0; c < W; c++, i++) {
      const v = cls[i];
      if (v === 2) { need[i] = 1; if (c) need[i - 1] = 1; if (c < W - 1) need[i + 1] = 1; if (r) need[i - W] = 1; if (r < H - 1) need[i + W] = 1; continue; }
      if (c < W - 1 && cls[i + 1] !== v) need[i] = need[i + 1] = 1;
      if (r < H - 1 && cls[i + W] !== v) need[i] = need[i + W] = 1;
    }
    const next = new Int32Array(N);      // the next square of the row that is needed (W: none)
    for (let r = 0; r < H; r++) { let n = W; for (let c = W - 1, i = r * W + c; c >= 0; c--, i--) { if (need[i]) { n = c; F[i] = 0; } next[i] = n; } }
    for (const b of blobs) {
      const reach = b.r + REACH * b.k;
      const c0 = Math.max(0, Math.floor((b.x - reach - ox) / step)), c1 = Math.min(W - 1, Math.ceil((b.x + reach - ox) / step));
      const r0 = Math.max(0, Math.floor((b.y - reach - oy) / step)), r1 = Math.min(H - 1, Math.ceil((b.y + reach - oy) / step));
      for (let r = r0; r <= r1; r++) {
        const dy = oy + (r + 0.5) * step - b.y, row = r * W;
        for (let c = next[row + c0]; c <= c1; c = c + 1 < W ? next[row + c + 1] : W) {
          const dx = ox + (c + 0.5) * step - b.x;
          F[row + c] += b.g * Math.exp(-(Math.hypot(dx, dy) - b.r) / b.k);
        }
      }
    }
  }
  function outlines(F, W, H, ox, oy, step, smoothLoop, each) {
    for (const loop of isoLoops(F, W, H)) {
      const pts = [];
      for (const [gx, gy] of loop) {
        const x = ox + gx * step, y = oy + gy * step, last = pts[pts.length - 1];
        if (!last || Math.hypot(x - last[0], y - last[1]) > step * 0.3) pts.push([x, y]);
      }
      if (pts.length >= 4) each(smoothLoop(pts), pts[0]);
    }
  }
  // one field for everything, as the engine always did it
  function oneField(blobs, e, step, smoothLoop, each) {
    const W = Math.ceil((e.x1 - e.x0) / step) + 3, H = Math.ceil((e.y1 - e.y0) / step) + 3, ox = e.x0 - step, oy = e.y0 - step;
    const F = new Float32Array(W * H);
    splat(F, W, H, ox, oy, step, blobs);
    exactBorder(F, W, H, ox, oy, step, blobs);
    outlines(F, W, H, ox, oy, step, smoothLoop, each);
  }
  // the field step a cluster takes, and how many blob x square sums its field costs at a step
  function stepOf(e) {
    let step = clamp(e.thin * 1.2, 0.035 / e.s, 0.1 / (Number.isFinite(e.smin) ? e.smin : 1));
    while (cellsAt(e, step) > MAX_CELLS) step *= 1.25;
    return step;
  }
  const costAt = (blobs, step) => { let n = 0; for (const b of blobs) { const q = 2 * (b.r + REACH * b.k) / step + 1; n += q * q; } return n; };
  // a cluster on a field of its own
  function ownField(blobs, smoothLoop, quick) {
    const e = extent(blobs), out = [];
    let step = stepOf(e);
    if (quick) while (costAt(blobs, step) > QUICK_PAIRS) step *= 1.25;
    const ox = e.x0 - step, oy = e.y0 - step;      // (from its own corner: a cluster moved is the same cluster, moved)
    const W = Math.ceil((e.x1 - e.x0) / step) + 3, H = Math.ceil((e.y1 - e.y0) / step) + 3;
    const F = new Float32Array(W * H);
    splat(F, W, H, ox, oy, step, blobs, true);
    outlines(F, W, H, ox, oy, step, smoothLoop, c => { if (e.s > 1) c.fine = e.s; out.push(c); });
    return out;
  }

  /* ----- the cluster a stroke in hand is part of: its field is kept from one move to the next ----- */
  // Only the blobs that came or went since are added or taken off (the pen's own stroke, and an end that now joins it); the
  // rest of a big connected drawing is neither worked out again nor drawn coarser. null: a small cluster, or one whose blobs
  // are too hard-edged to be taken off again cleanly: ownField draws it.
  const LIVE = [];
  const SMALL_PAIRS = 350000, LIVE_PAIRS = 6000000;
  function liveField(blobs, smoothLoop) {
    const e = extent(blobs);
    let want = stepOf(e);
    if (costAt(blobs, want) < SMALL_PAIRS || blobs.some(b => b.r > 20 * b.k)) return null;
    while (costAt(blobs, want) > LIVE_PAIRS) want *= 1.25;
    const keys = blobs.map(keyOf);
    // the field that holds the most of these already
    let S = null, most = 0;
    for (const q of LIVE) { let n = 0; for (let i = 0; i < keys.length; i += 7) if (q.map.has(keys[i])) n++; if (n > most) { most = n; S = q; } }
    if (S && (want < S.step * 0.7 || cellsAt(e, S.step) > MAX_CELLS * 1.3)) S = null;
    const add = [], gone = [];
    if (S) {
      const left = new Map(S.map);
      blobs.forEach((b, i) => { const n = left.get(keys[i]); if (n) left.set(keys[i], n - 1); else add.push(b); });
      for (const b of S.blobs) { const k = keyOf(b), n = left.get(k); if (n) { gone.push(b); left.set(k, n - 1); } }
      if (costAt(add, S.step) + costAt(gone, S.step) > 0.8 * costAt(blobs, S.step)) S = null;
    }
    if (!S) {
      S = { step: want, ox: 0, oy: 0, W: 0, H: 0, F: null, map: null, blobs: null };
      add.length = gone.length = 0; for (const b of blobs) add.push(b);
      LIVE.unshift(S); if (LIVE.length > 3) LIVE.pop();
    }
    // room for all of it: the grid stands on the page's own lines, so growing it moves nothing
    const c0 = Math.floor(e.x0 / S.step) - 1, r0 = Math.floor(e.y0 / S.step) - 1, c1 = Math.ceil(e.x1 / S.step) + 1, r1 = Math.ceil(e.y1 / S.step) + 1;
    if (!S.F || c0 < S.c0 || r0 < S.r0 || c1 > S.c0 + S.W || r1 > S.r0 + S.H) {
      const pad = S.F ? 24 : 8, n0 = Math.min(S.F ? S.c0 : c0, c0 - pad), m0 = Math.min(S.F ? S.r0 : r0, r0 - pad);
      const W = Math.max(S.F ? S.c0 + S.W : c1, c1 + pad) - n0, H = Math.max(S.F ? S.r0 + S.H : r1, r1 + pad) - m0, F = new Float64Array(W * H);
      if (S.F) for (let r = 0; r < S.H; r++) F.set(S.F.subarray(r * S.W, (r + 1) * S.W), (r + S.r0 - m0) * W + S.c0 - n0);
      S.F = F; S.W = W; S.H = H; S.c0 = n0; S.r0 = m0; S.ox = n0 * S.step; S.oy = m0 * S.step;
    }
    lay(S.F, S.W, S.H, S.ox, S.oy, S.step, gone, -1);
    lay(S.F, S.W, S.H, S.ox, S.oy, S.step, add, 1);
    S.map = new Map(); for (const k of keys) S.map.set(k, (S.map.get(k) || 0) + 1);
    S.blobs = blobs;
    const out = [];
    outlines(S.F, S.W, S.H, S.ox, S.oy, S.step, smoothLoop, c => { if (e.s > 1) c.fine = e.s; out.push(c); });
    return out;
  }
  // blobs laid onto (or, sign -1, taken off) a field, every square of their reach
  function lay(F, W, H, ox, oy, step, blobs, sign) {
    const E = expTable();
    for (const b of blobs) {
      const reach = b.r + REACH * b.k, bx = b.x, g = b.g * sign, ik = TS / b.k, off = (TLOW - b.r / b.k) * TS;
      const c0 = Math.max(0, Math.floor((bx - reach - ox) / step)), c1 = Math.min(W - 1, Math.ceil((bx + reach - ox) / step));
      const r0 = Math.max(0, Math.floor((b.y - reach - oy) / step)), r1 = Math.min(H - 1, Math.ceil((b.y + reach - oy) / step));
      for (let r = r0; r <= r1; r++) {
        const dy = oy + (r + 0.5) * step - b.y, dy2 = dy * dy, row = r * W;
        for (let c = c0; c <= c1; c++) {
          const dx = ox + (c + 0.5) * step - bx, u = Math.sqrt(dx * dx + dy2) * ik + off;
          if (u >= TN) continue;
          const i = u | 0, a = E[i];
          F[row + c] += g * (a + (E[i + 1] - a) * (u - i));
        }
      }
    }
  }

  // Blobs whose reach squares meet, however many steps apart: they and nothing else make up one stretch of field.
  // (Blobs come in the order of their lines, so up to eight of one size in a row that meet go as one run with a box; the
  //  runs are found through a grid of buckets per power of two of their size, so a hairline beside a fat stroke stays apart.)
  function clustersOf(blobs) {
    const runs = [];
    let cur = null;
    blobs.forEach(b => {
      const q = b.r + REACH * b.k, p = cur && cur.list[cur.list.length - 1];
      if (cur && cur.list.length < 8 && (p.s || 1) === (b.s || 1) && q < 2 * cur.q && q > cur.q / 2 && Math.abs(p.x - b.x) <= p.r + REACH * p.k + q && Math.abs(p.y - b.y) <= p.r + REACH * p.k + q) {
        cur.list.push(b);
        if (b.x - q < cur.x0) cur.x0 = b.x - q; if (b.x + q > cur.x1) cur.x1 = b.x + q; if (b.y - q < cur.y0) cur.y0 = b.y - q; if (b.y + q > cur.y1) cur.y1 = b.y + q;
      } else runs.push(cur = { list: [b], q, x0: b.x - q, y0: b.y - q, x1: b.x + q, y1: b.y + q });
    });
    const n = runs.length, up = new Int32Array(n), levels = new Map(), key = (c, r) => c * 94906267 + r;
    const root = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    runs.forEach((u, i) => {
      up[i] = i;
      u.h = Math.max(u.x1 - u.x0, u.y1 - u.y0, 1e-6) / 2; u.x = (u.x0 + u.x1) / 2; u.y = (u.y0 + u.y1) / 2; u.L = Math.ceil(Math.log2(u.h));
      const s = 2 * Math.pow(2, u.L);
      let m = levels.get(u.L); if (!m) levels.set(u.L, m = new Map());
      const k = key(Math.floor(u.x / s), Math.floor(u.y / s)), a = m.get(k);
      if (a) a.push(i); else m.set(k, [i]);
    });
    const meet = (a, b) => {
      for (const p of a.list) {
        const q = p.r + REACH * p.k;
        if (p.x + q < b.x0 || p.x - q > b.x1 || p.y + q < b.y0 || p.y - q > b.y1) continue;
        for (const o of b.list) { const d = q + o.r + REACH * o.k; if (Math.abs(o.x - p.x) <= d && Math.abs(o.y - p.y) <= d) return true; }
      }
      return false;
    };
    for (let i = 0; i < n; i++) {
      const u = runs[i];
      for (const [L, m] of levels) {
        if (L < u.L) continue;
        const s = 2 * Math.pow(2, L), far = u.h + s / 2;      // (a run of level L reaches s / 2 at most from its middle)
        const c0 = Math.floor((u.x - far) / s), c1 = Math.floor((u.x + far) / s), r0 = Math.floor((u.y - far) / s), r1 = Math.floor((u.y + far) / s);
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
          const a = m.get(key(c, r));
          if (a) for (const j of a) {
            if (L === u.L && j <= i) continue;
            const o = runs[j];
            if (o.x0 > u.x1 || o.x1 < u.x0 || o.y0 > u.y1 || o.y1 < u.y0) continue;
            const A = root(i), B = root(j);
            if (A !== B && meet(u, o)) { if (A < B) up[B] = A; else up[A] = B; }
          }
        }
      }
    }
    const at = new Map(), list = [];
    for (let i = 0; i < n; i++) { const k = root(i); let c = at.get(k); if (!c) { at.set(k, c = []); list.push(c); } for (const b of runs[i].list) c.push(b); }
    return list;
  }
  // what a cluster is: two 32-bit mixes of every number in it; what a blob is: the same, as one number
  const f64 = new Float64Array(5), i32 = new Int32Array(f64.buffer);
  function keyOf(q) {
    let a = 0x811c9dc5, b = 0x2f0b4c47;
    f64[0] = q.x; f64[1] = q.y; f64[2] = q.r; f64[3] = q.k; f64[4] = q.g;
    for (let i = 0; i < 10; i++) { a = Math.imul(a ^ i32[i], 16777619); b = Math.imul(b ^ i32[i], 1597334677); a ^= a >>> 15; b ^= b >>> 13; }
    return (a >>> 0) * 2097152 + (b >>> 11);
  }
  function sigOf(blobs) {
    let a = 0x811c9dc5, b = 0x2f0b4c47;
    for (const q of blobs) {
      f64[0] = q.x; f64[1] = q.y; f64[2] = q.r; f64[3] = q.k; f64[4] = q.g;
      for (let i = 0; i < 10; i++) { a = Math.imul(a ^ i32[i], 16777619); b = Math.imul(b ^ i32[i], 1597334677); a ^= a >>> 15; b ^= b >>> 13; }
    }
    return blobs.length + ':' + (a >>> 0) + ':' + (b >>> 0);
  }
  // outlines of clusters as last drawn: the finished ones (what a quick pass shows of every cluster the hand does not
  // touch), and the quick ones
  const KEPT = new Map(), KEPT_QUICK = new Map();
  const keep = (m, k, v, most) => { m.delete(k); m.set(k, v); while (m.size > most) m.delete(m.keys().next().value); return v; };

  function metaContours(blobs, out, smoothLoop) {
    if (!blobs.length) return;
    const quick = QUICK, plain = blobs.some(b => b.s > 1) ? blobs.filter(b => !(b.s > 1)) : blobs;
    let small = false, e = null, step = 0;
    if (plain.length) { e = extent(plain); step = clamp(e.thin * 1.2, 0.035, 0.1); small = cellsAt(e, step) <= MAX_CELLS; }
    if (small && !quick && plain === blobs && blobs.length < 2) return oneField(blobs, e, step, smoothLoop, c => out.push(c));
    const list = clustersOf(blobs), whole = [];
    for (const c of list) {
      const fine = c.some(b => b.s > 1);
      if (small && !quick && !fine) { whole.push(c); continue; }
      const k = sigOf(c);
      let v = KEPT.get(k);
      if (v) keep(KEPT, k, v, 600);
      else if (quick && (v = KEPT_QUICK.get(k))) keep(KEPT_QUICK, k, v, 200);
      else {
        v = quick && liveField(c, smoothLoop) || ownField(c, smoothLoop, quick);
        if (quick) keep(KEPT_QUICK, k, v, 200); else keep(KEPT, k, v, 600);
      }
      for (const q of v) out.push(q);
    }
    if (!whole.length) return;
    // the rest on one field, as ever; its outlines are kept by the cluster they came from
    let rest = plain;
    if (whole.length < list.length) { const s = new Set(whole.flat()); rest = blobs.filter(b => s.has(b)); e = extent(rest); step = clamp(e.thin * 1.2, 0.035, 0.1); }
    const by = whole.map(() => []), boxes = whole.map(extent);
    oneField(rest, e, step, smoothLoop, (c, p) => {
      out.push(c);
      let hit = -1, n = 0;
      for (let i = 0; i < whole.length; i++) { const b = boxes[i]; if (p[0] < b.x0 || p[0] > b.x1 || p[1] < b.y0 || p[1] > b.y1) continue; hit = i; n++; }
      if (n > 1) hit = -1;
      for (let i = 0; n > 1 && i < whole.length && hit < 0; i++) {
        const b = boxes[i];
        if (p[0] < b.x0 || p[0] > b.x1 || p[1] < b.y0 || p[1] > b.y1) continue;
        if (whole[i].some(q => { const d = q.r + REACH * q.k; return Math.abs(q.x - p[0]) <= d && Math.abs(q.y - p[1]) <= d; })) hit = i;
      }
      if (hit >= 0) by[hit].push(c);
    });
    whole.forEach((c, i) => keep(KEPT, sigOf(c), by[i], 600));
  }

  /* ---------------- run: a fine Metaball stroke worked out at a size its nodes are made for ---------------- */
  const FINE = 0.3;
  const isMeta = b => !!b && Array.isArray(b.nodes) && b.nodes.some(n => n && n.type === 'blobs');
  function run(run0, brush, input, w, seed, probe, ctx) {
    // Vesper Veil's neighbors and bridge samplers use the glyph's coordinates.
    if (probe || ctx?.veil || !(w > 0 && w < FINE) || !isMeta(brush)) return run0(brush, input, w, seed, probe, ctx);
    const s = FINE / w, up = v => (typeof v === 'number' ? v * s : v), list = v => (Array.isArray(v) ? v.map(up) : v);
    let c = ctx;
    if (ctx) {
      c = { ...ctx };
      for (const k of ['host', 'room', 'roomW', 'load']) if (c[k]) c[k] = list(c[k]);
      if (Array.isArray(c.webs)) c.webs = c.webs.map(q => ({ ...q, w: up(q.w) }));
      if (c.heel) c.heel = null;
    }
    const r = run0(brush, input.map(q => ({ ...q, pts: q.pts.map(p => [p[0] * s, p[1] * s]) })), FINE, seed, probe, c);
    if ((r.rims && r.rims.length) || (r.caps && r.caps.length)) return run0(brush, input, w, seed, probe, ctx);      // (ink with a pen or a blur of its own: as it was)
    const down = cs => cs.map(q => { const o = q.map(g => { const t = [g[0]]; for (let i = 1; i < g.length; i++) t.push(g[i] / s); return t; }); o.fine = s; return o; });
    return { contours: down(r.contours), holes: down(r.holes || []), caps: [], rims: [], blobs: r.blobs.map(b => ({ x: b.x / s, y: b.y / s, r: b.r / s, k: b.k / s, g: b.g, s })) };
  }

  /* ---------------- veilField: Vesper Veil's ink, kept while nothing about it changed ---------------- */
  // Its ink is a function of the numbers it is given (its own strands, those round it, its windows) and of nothing else, and
  // it is most of what the brush costs: every finished stroke of a layer was inked again at every move of the pen, whatever
  // brush was in hand. Told by every number, not only by the hash of them. (own, others: [{ segs: [{ ax, ay, ra, bx, by, rb }], k }])
  const VEIL = new Map(), VEIL_QUICK = new Map();
  function veilField(field0, own, others, u, out, holes = []) {
    let n = 4;
    for (const L of [own, others]) for (const ch of L) n += 2 + 6 * ch.segs.length;
    const a = new Float64Array(n + 6 * holes.length);
    let i = 0;
    a[i++] = u; a[i++] = own.length; a[i++] = others.length; a[i++] = holes.length;
    for (const L of [own, others]) for (const ch of L) { a[i++] = ch.k; a[i++] = ch.segs.length; for (const p of ch.segs) { a[i++] = p.ax; a[i++] = p.ay; a[i++] = p.ra; a[i++] = p.bx; a[i++] = p.by; a[i++] = p.rb; } }
    for (const h of holes) { a[i++] = h.x; a[i++] = h.y; a[i++] = h.a; a[i++] = h.b; a[i++] = h.c; a[i++] = h.s; }
    let h = 0x811c9dc5;
    for (const v of new Uint32Array(a.buffer)) h = Math.imul(h ^ v, 16777619);
    const key = (h >>> 0) + ':' + a.length;
    for (const M of [VEIL, VEIL_QUICK]) {
      const hit = M.get(key);
      if (!hit || !hit.a.every((v, j) => v === a[j])) continue;
      M.delete(key); M.set(key, hit);      // (newest last)
      for (const c of hit.ink) out.push(c);
      return;
    }
    const ink = [];
    field0(own, others, u, ink, holes);
    if (QUICK) keep(VEIL_QUICK, key, { a, ink }, 60); else keep(VEIL, key, { a, ink }, 600);
    for (const c of ink) out.push(c);
  }

  /* ---------------- strokes far apart are told by their boxes (linkStrokes, measureStructure) ---------------- */
  // Every stroke was measured against every point of every other one, at every move of the pen, whatever the brush. A pair
  // too far apart for any of the rules to hold is passed over; the rest are measured as they always were. (The margins are
  // far wider than a rounding: what is passed over could never have counted.)
  const boxOf = p => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i + 1 < p.length; i += 2) { const x = p[i], y = p[i + 1]; if (!(x >= x0)) x0 = x; if (!(x <= x1)) x1 = x; if (!(y >= y0)) y0 = y; if (!(y <= y1)) y1 = y; } return [x0, y0, x1, y1]; };
  const boxOfPts = p => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of p) { if (!(x >= x0)) x0 = x; if (!(x <= x1)) x1 = x; if (!(y >= y0)) y0 = y; if (!(y <= y1)) y1 = y; } return [x0, y0, x1, y1]; };
  const gapOf = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
  const gapOver = (a, b, d) => gapOf(a, b) > d + 1e-6;
  const farFrom = (x, y, b, d) => { const ex = Math.max(0, b[0] - x, x - b[2]), ey = Math.max(0, b[1] - y, y - b[3]); return ex * ex + ey * ey > d * d * 1.000001 + 1e-9; };

  /* ---------------- plugging in ---------------- */
  // Cuts (holes, carves) are traced on a picture of 10 to 110 pixels a drawing unit: a drawing a few hundredths of a unit
  // across lost them in its pixels, and one of thousands asked for a picture no browser makes. Outside 2 to 400 units
  // across, the ink and its cuts are brought to that size, cut, and put back.
  // outlines and cuts in groups whose boxes come within a unit of each other
  function boxParts(ink, cuts) {
    const all = [...ink.map(c => ({ c, k: 0 })), ...cuts.map(c => ({ c, k: 1 }))];
    for (const o of all) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const g of o.c) for (let i = 1; i + 1 < g.length; i += 2) { if (g[i] < x0) x0 = g[i]; if (g[i] > x1) x1 = g[i]; if (g[i + 1] < y0) y0 = g[i + 1]; if (g[i + 1] > y1) y1 = g[i + 1]; } o.b = [x0, y0, x1, y1]; }
    const parts = [];
    for (const o of all.slice().sort((a, b) => a.b[0] - b.b[0])) {
      const p = { b: o.b.slice(), has: [o] };
      for (let i = parts.length - 1; i >= 0; i--) { const q = parts[i]; if (q.b[0] <= p.b[2] + 1 && q.b[2] >= p.b[0] - 1 && q.b[1] <= p.b[3] + 1 && q.b[3] >= p.b[1] - 1) { p.b = [Math.min(p.b[0], q.b[0]), Math.min(p.b[1], q.b[1]), Math.max(p.b[2], q.b[2]), Math.max(p.b[3], q.b[3])]; p.has = q.has.concat(p.has); parts.splice(i, 1); i = parts.length; } }
      parts.push(p);
    }
    const nth = new Map(all.map((o, i) => [o, i]));
    return parts.map(p => { p.has.sort((a, b) => nth.get(a) - nth.get(b)); return { b: p.b, ink: p.has.filter(o => !o.k).map(o => o.c), cuts: p.has.filter(o => o.k).map(o => o.c) }; });
  }
  function carve(carve0, ink, cuts, pixels, crisp, mayEmpty) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    if (ink && cuts && cuts.length) for (const c of ink) for (const g of c) for (let i = 1; i + 1 < g.length; i += 2) { if (g[i] < x0) x0 = g[i]; if (g[i] > x1) x1 = g[i]; if (g[i + 1] < y0) y0 = g[i + 1]; if (g[i + 1] > y1) y1 = g[i + 1]; }
    const D = Math.max(x1 - x0, y1 - y0);
    // (one picture of it all is no finer than its room allows: pieces far apart are cut each by itself, those no cut is near not at all)
    if (D > 0 && (x1 - x0 + 1) * (y1 - y0 + 1) > (pixels || 2.5e6) / 1296) {
      const parts = boxParts(ink, cuts);
      if (parts.length > 1 && Math.max(...parts.map(q => (q.b[2] - q.b[0] + 1) * (q.b[3] - q.b[1] + 1))) < (x1 - x0 + 1) * (y1 - y0 + 1) / 3) {
        const out = [];
        let ok = true;
        for (const q of parts) { if (!q.cuts.length) { out.push(...q.ink); continue; } if (!q.ink.length) continue; const r = carve(carve0, q.ink, q.cuts, pixels, crisp, mayEmpty); if (!Array.isArray(r)) { ok = false; break; } for (const c of r) out.push(c); }
        if (ok) return out;
      }
    }
    if (!(D > 0) || (D >= 2 && D <= 400)) return carve0(ink, cuts, pixels, crisp, mayEmpty);
    const s = D < 2 ? 2 / D : 400 / D, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const move = (cs, f, b) => cs.map(c => { const o = c.map(g => { const t = [g[0]]; for (let i = 1; i + 1 < g.length; i += 2) t.push((g[i] - cx) * f + b[0], (g[i + 1] - cy) * f + b[1]); return t; }); return o; });
    const r = carve0(move(ink, s, [0, 0]), move(cuts, s, [0, 0]), pixels, crisp, mayEmpty);
    if (r === undefined || !Array.isArray(r)) return r;
    const back = r.map(c => { const o = c.map(g => { const t = [g[0]]; for (let i = 1; i + 1 < g.length; i += 2) t.push(g[i] / s + cx, g[i + 1] / s + cy); return t; }); if (s > 1) o.fine = s; return o; });
    return back;
  }

  const kit = { carve, boxBlur, isoLoops, meltContours, rimNoise, metaContours, run, veilField, boxOf, boxOfPts, gapOf, gapOver, farFrom };
  // name -> the texts it may have (hash of the function, line ends as \n) and what takes its place
  const RULES = {
    boxBlur: { known: ['edaa1f9e376b4586', 'ba6461779aa265b1'], body: 'return h.fast.boxBlur(F, W, H, r);' },
    isoLoops: { known: ['3054d9e3b2cffdd3', 'd6f0e001817fc8c'], body: 'return h.fast.isoLoops(F, W, H);' },
    meltContours: { known: ['5e0356874147a4c1', 'a34b354f524580d7'], body: 'return h.fast.meltContours(caps, out, smoothLoop);' },
    metaContours: { known: ['490d1e5666b94334'], body: 'return h.fast.metaContours(blobs, out, smoothLoop);' },
    rimNoise: { known: ['18d9b6c7903eb327', '45a5b0d8b0a97e6'], body: 'return h.fast.rimNoise(seed, x0, y0, x1, y1);' },
    // (the older Outline: what today's does, in the few places they differ)
    rimContours: { known: ['a3ca31fe34e96372'], edits: [
      ['for (let x = 0; x < R.w; x++) {\n        const v = R.d[y * R.w + x];', 'const d = R.d, ro = y * R.w, go = gy * W + R.i0 - ci;\n      for (let x = Math.max(0, ci - R.i0), xb = Math.min(R.w, W + ci - R.i0); x < xb; x++) {\n        const v = d[ro + x];'],
      ['const gx = R.i0 + x - ci;\n        if (gx >= 0 && gx < W) { cnt[gy * W + gx] += v / 255; if (body) cntB[gy * W + gx] += v / 255; }', 'cnt[go + x] += v / 255; if (body) cntB[go + x] += v / 255;'],
      ['const lab = new Uint8Array(N), stack = [], lim', 'const lab = new Uint8Array(N), stack = new Int32Array(N), lim'],
      ['let edge = false;\n      lab[i0] = 1; stack.push(i0);\n      while (stack.length) {\n        const i = stack.pop(), x = i % W;\n        cells.push(i);', 'let edge = false, sp = 0, got = 0;\n      lab[i0] = 1; stack[sp++] = i0;\n      while (sp) {\n        const i = stack[--sp], x = i % W;\n        if (++got <= lim) cells.push(i);'],
      ['for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < N && !lab[j] && A[j] < 0.5 && Math.abs((j % W) - x) <= 1) { lab[j] = 1; stack.push(j); }\n        if (cells.length > lim) { edge = true; }', `if (x > 0 && !lab[i - 1] && A[i - 1] < 0.5) { lab[i - 1] = 1; stack[sp++] = i - 1; }
        if (x < W - 1 && !lab[i + 1] && A[i + 1] < 0.5) { lab[i + 1] = 1; stack[sp++] = i + 1; }
        if (i >= W && !lab[i - W] && A[i - W] < 0.5) { lab[i - W] = 1; stack[sp++] = i - W; }
        if (i + W < N && !lab[i + W] && A[i + W] < 0.5) { lab[i + W] = 1; stack[sp++] = i + W; }
        if (got > lim) { edge = true; }`],
      ['if (!edge && cells.length <= lim) {', 'if (!edge && got <= lim) {'],
    ] },
    carveInk: { known: ['cb8c3dd05e5221ca'], around: true, body: 'return h.fast.carve(carveInk__0, ink, cuts, pixels, crisp, mayEmpty);' },
    run: { known: ['806349273fff6715', 'fa370621caa5c61d'], around: true, body: 'return h.fast.run(run__0, brush, input, w, seed, probe, ctx);' },
    veilField: { known: ['f44b80b08914ba10'], around: true, body: 'return h.fast.veilField(veilField__0, own, others, u, out, holes);' },
    linkStrokes: { known: ['c79f6afcb8a41d9'], edits: [
      ['const over = strokes.map(s => {', 'const FA = h.fast, bx = strokes.map(o => FA.boxOf(o.pts));\n  const over = strokes.map((s, si0) => {'],
      ['let near = 0, tot = 0;', 'const apart = 0.25 * (s.w + o.w), few = 0.4 * Math.ceil(n / step) + 1e-6;\n      if (FA.gapOver(bx[si0], bx[oi], apart)) return;\n      let near = 0, tot = 0;'],
      // (over for 60 % of its length: once more than 40 % of it is known to be away, it is not)
      ['{ tot++; const h = nearest(', '{ if (tot - near > few) return; tot++; if (FA.farFrom(s.pts[i], s.pts[i + 1], bx[oi], apart)) continue; const h = nearest('],
      ['const hit = nearest(x, y, o);', 'if (h.fast.farFrom(x, y, bx[oi], o.w * 0.5 + (s.thread ? Math.max(0.35, s.w * 0.9) : s.w * 0.9))) continue;\n        const hit = nearest(x, y, o);'],
    ] },
    measureStructure: { known: ['7e5774ebf485ca17'], edits: [
      ['const lightPair =', 'const BX = S.map(s => h.fast.boxOfPts(s.pts));\n  const lightPair ='],
      ['let best = Infinity, ba = 0, bb = 0;', 'if (h.fast.gapOver(BX[i], BX[j], Math.max(A.w, Bq.w) * 0.6 + 0.16)) continue;\n    let best = Infinity, ba = 0, bb = 0;'],
      // Room: the nearest strokes first, so the rest are known to be further by their boxes (the same nearest one is found)
      ['const room = [], roomW = [];', `const room = [], roomW = [], near = [];
    S.forEach((o, j) => { if (j === i || o.pts.length < 2 || o.w < 0.4 * s.w || o.grown || (links[i].over && links[i].over.has(j)) || (links[j].over && links[j].over.has(i))) return; near.push([h.fast.gapOf(BX[i], BX[j]), j]); });
    near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);`],
      ['let best = 1e9, bw = s.w;', 'let best = 1e9, bw = s.w, bj = -1;'],
      ['S.forEach((o, j) => {\n        if (j === i || o.pts.length < 2 || o.w < 0.4 * s.w || o.grown) return;      // a grown piece squeezes nothing\n        if ((links[i].over && links[i].over.has(j)) || (links[j].over && links[j].over.has(i))) return;',
        'near.forEach(q => {\n        const j = q[1], o = S[j];\n        if (h.fast.farFrom(p[0], p[1], BX[j], best)) return;'],
      ['if (d >= best) return;', 'if (d > best || (d === best && (bj < 0 || j > bj))) return;'],
      ['best = d; bw = o.w;\n', 'best = d; bw = o.w; bj = j;\n'],
    ] },
  };
  const hashOf = t => { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; } return (a >>> 0).toString(16) + (b >>> 0).toString(16); };
  // the text of the top-level function `name` in an engine's source: [from, to), or null
  function find(src, name) {
    const i = src.indexOf('\nfunction ' + name + '(');
    if (i < 0) return null;
    let j = src.indexOf('\n}', i);
    if (j < 0) return null;
    return [i + 1, j + 2];
  }
  const textOf = (src, name) => { const f = find(src, name); return f && src.slice(f[0], f[1]).replace(/\r/g, ''); };
  function patch(src) {
    const did = [];
    for (const name in RULES) {
      const R = RULES[name], f = find(src, name);
      if (!f) continue;
      const text = src.slice(f[0], f[1]);
      if (!R.known.includes(hashOf(text.replace(/\r/g, '')))) continue;
      if (R.edits) {
        let t = text.replace(/\r/g, ''), ok = true;
        for (const [a, b] of R.edits) { const k = t.indexOf(a); if (k < 0 || t.indexOf(a, k + 1) >= 0) { ok = false; break; } t = t.slice(0, k) + b + t.slice(k + a.length); }
        if (!ok) continue;
        src = src.slice(0, f[0]) + t + src.slice(f[1]);
        did.push(name);
        continue;
      }
      const head = text.slice(0, text.indexOf('{') + 1);
      const now = head + ' ' + R.body + ' }' + (R.around ? '\n' + text.replace('function ' + name + '(', 'function ' + name + '__0(') : '');
      src = src.slice(0, f[0]) + now + src.slice(f[1]);
      did.push(name);
    }
    patch.did = did;
    return src;
  }
  /* ---------------- any size: strokes outside the sizes a brush was made for are drawn at one it was, and scaled ---------------- */
  // Every engine measures in drawing units: points laid 0.15 apart, grids no finer than 0.035, reaches of 0.3, seeds of a
  // set size. A brush looks like itself only near the size it was tuned at (WIDTH: the size its regression cases are drawn
  // at; a brush of one's own by the node that makes it). Sizes have no limit and neither has the zoom, so a stroke far
  // outside that (a hairline drawn at 1600 %, a broad one drawn at 10 %) fell apart or took seconds.
  // drawGlyph is now given the strokes grouped by what can reach each other; a group whose broadest stroke is outside its
  // brush's band [WIDTH / BAND, WIDTH * BAND] is drawn scaled so that stroke sits on the band's edge, and its ink is scaled
  // back (with more decimals, `fine`, when it was scaled up). Inside the band nothing changes at all: every locked look stays.
  const WIDTH = { liquid: 1.2, cybersigil: 0.6, signscript: 0.5, sigil: 0.45, ironwork: 0.3, wingblade: 0.8, outlinesketch: 0.8, ribcage: 1, pencil: 0.3, dotmatrix: 1 };
  const STY_WIDTH = { bramble: 0.3, spire: 0.3 };
  const BAND = 2.5, REACH_W = 10;
  const nodeWidth = b => { const has = t => b.nodes.some(n => n && n.type === t); return has('flow') ? 0.6 : has('ribs') ? 1 : has('iron') ? 0.3 : has('wing') ? 0.8 : has('circuit') ? 0.45 : has('blobs') ? 1.2 : has('outline') ? 0.8 : 1; };
  function widthOf(st, brushes) {
    const id = st.brush, sty = typeof st.sty === 'string' ? st.sty.split('|')[0] : '';
    if (id && Object.prototype.hasOwnProperty.call(STY_WIDTH, sty)) return STY_WIDTH[sty];
    if (id && Object.prototype.hasOwnProperty.call(WIDTH, id)) return WIDTH[id];
    const b = id && Array.isArray(brushes) && brushes.find(x => x && x.id === id);
    return b && Array.isArray(b.nodes) ? nodeWidth(b) : 1.2;
  }
  // the factor a group is drawn at: 1 while its broadest stroke is inside its band
  function factorOf(group, brushes) {
    let top = null;
    for (const st of group) if (st.w > 0 && (!top || st.w > top.w)) top = st;
    if (!top) return 1;
    const w0 = widthOf(top, brushes), lo = w0 / BAND, hi = w0 * BAND;
    return top.w < lo ? lo / top.w : top.w > hi ? hi / top.w : 1;
  }
  // strokes that can reach each other (boxes within REACH_W widths of the broader one), as lists of indices
  function strokeGroups(strokes) {
    const n = strokes.length, up = new Int32Array(n), box = [];
    const root = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let i = 0; i < n; i++) {
      up[i] = i;
      const st = strokes[i], p = st.pts || [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k + 1 < p.length; k += 2) { if (p[k] < x0) x0 = p[k]; if (p[k] > x1) x1 = p[k]; if (p[k + 1] < y0) y0 = p[k + 1]; if (p[k + 1] > y1) y1 = p[k + 1]; }
      box.push([x0, y0, x1, y1, Math.max(0, +st.w || 0)]);
    }
    const order = box.map((b, i) => i).sort((a, b) => box[a][0] - box[b][0]);
    let widest = 0; for (const b of box) widest = Math.max(widest, b[4]);
    for (let a = 0; a < n; a++) {
      const i = order[a], A = box[i];
      for (let c = a + 1; c < n; c++) {
        const j = order[c], B = box[j];
        if (B[0] > A[2] + REACH_W * widest) break;
        const m = REACH_W * Math.max(A[4], B[4]);
        if (B[0] > A[2] + m || A[0] > B[2] + m || B[1] > A[3] + m || A[1] > B[3] + m) continue;
        const x = root(i), y = root(j); if (x !== y) up[Math.max(x, y)] = Math.min(x, y);
      }
    }
    const at = new Map(), out = [];
    for (let i = 0; i < n; i++) { const r = root(i); let g = at.get(r); if (!g) { at.set(r, g = []); out.push(g); } g.push(i); }
    return out;
  }
  const UNIT_KEYS = ['cr'];      // stroke fields in drawing units besides w and pts
  const scaleStroke = (st, s) => { const o = { ...st, w: st.w * s, pts: st.pts.map(v => v * s) }; for (const k of UNIT_KEYS) if (typeof o[k] === 'number') o[k] *= s; return o; };
  const scaleBack = (cs, s) => cs.map(c => { const o = c.map(g => { const t = [g[0]]; for (let i = 1; i < g.length; i++) t.push(g[i] / s); return t; }); const f = (c.fine || 1) * s; if (f > 1) o.fine = f; return o; });
  const DRAG_VIEWS = new WeakMap();      // the drag -> per group, a view of it (what an engine keeps on the drag stays with it)
  // A stroke thousands of times as long as it is wide (drawn with a tiny brush while zoomed far out) takes a brush minutes, and
  // the page stands still meanwhile, at every start again. Past LONG widths it is drawn as a plain line of its width.
  const LONG = 20000, LONG_FINE = 1000, IN_HAND = 5;      // (LONG_FINE: brushes that cost milliseconds a width; while it is drawn: a fifth)
  const hasNode = (b, t) => !!b && Array.isArray(b.nodes) && b.nodes.some(n => n && t.includes(n.type));
  const brushOf = (st, brushes) => (st.brush && Array.isArray(brushes) ? brushes.find(x => x && x.id === st.brush) : null);
  function tooLong(st, brushes, quick) {
    const p = st.pts;
    if (!st.brush || !p || !(st.w > 0)) return false;
    let L = 0;
    for (let i = 3; i < p.length; i += 2) L += Math.hypot(p[i - 1] - p[i - 3], p[i] - p[i - 2]);
    L *= quick ? IN_HAND / st.w : 1 / st.w;
    return L > LONG_FINE && (L > LONG || hasNode(brushOf(st, brushes), ['ribs', 'ribwork', 'outline']));
  }
  // Outline ink is joined on one page grid that covers every stroke of the drawing: two sketches far apart, or one in the other
  // corner of a poster, made the grid coarse and both of them blunt, thick blots. Groups that cannot reach each other are drawn
  // by themselves where that page would be too big (PAGE: in line widths, about where the grid stops being fine) and mostly empty.
  const PAGE = 1e5;
  function pagesApart(groups, strokes, brushes) {
    const mine = groups.map(g => g.some(i => hasNode(brushOf(strokes[i], brushes), ['outline'])));
    if (mine.filter(Boolean).length < 2) return null;
    const area = b => (b[2] - b[0]) * (b[3] - b[1]);
    let all = null, big = 0, lw = Infinity;
    groups.forEach((g, k) => {
      if (!mine[k]) return;
      let b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const i of g) {
        const st = strokes[i], q = boxOf(st.pts), n = (brushOf(st, brushes) || { nodes: [] }).nodes.find(n => n && n.type === 'outline'), line = n && n.params && +n.params.line || 0.07;
        b = [Math.min(b[0], q[0] - st.w), Math.min(b[1], q[1] - st.w), Math.max(b[2], q[2] + st.w), Math.max(b[3], q[3] + st.w)];
        if (n) lw = Math.min(lw, line * st.w);
      }
      big = Math.max(big, area(b));
      all = all ? [Math.min(all[0], b[0]), Math.min(all[1], b[1]), Math.max(all[2], b[2]), Math.max(all[3], b[3])] : b;
    });
    return all && area(all) > PAGE * 2 * lw * lw && area(all) > 3 * big ? mine : null;
  }
  // what a finished group looked like while another is drawn: the coarse pass makes only the group in hand anew
  const APART = new Map(), APART_KEEP = 200;
  function anySize(orig, self, input) {
    const strokes = input && input.strokes;
    if (!Array.isArray(strokes) || !strokes.length || input.links) return orig.call(self, input);
    if (typeof input.plain === 'function') {
      const long = new Set();
      strokes.forEach((st, i) => { if (tooLong(st, input.brushes, input.quick)) long.add(i); });
      if (long.size) {
        const idx = strokes.map((st, i) => i).filter(i => !long.has(i)), back = o => (o >= 0 && o < idx.length ? idx[o] : o === idx.length + 1 ? strokes.length + 1 : o);
        const r = idx.length ? anySize(orig, self, { ...input, strokes: idx.map(i => strokes[i]), mine: input.mine ? idx.map(i => input.mine[i]) : undefined }) : { pieces: [], cuts: [], drilled: false };
        const pieces = r.pieces.map(p => ({ ...p, order: back(p.order) })), cuts = r.cuts.map(q => ({ ...q, at: back(q.at) }));
        for (const i of long) {
          if (input.mine && !input.mine[i]) continue;
          const out = []; input.plain(strokes[i], out);
          if (strokes[i].neg || strokes[i].kind === 'carve') cuts.push({ at: i, crisp: true, cut: out }); else pieces.push({ order: i, contours: out });
        }
        return { pieces: pieces.map((p, i) => [p, i]).sort((a, b) => a[0].order - b[0].order || a[1] - b[1]).map(x => x[0]), cuts, drilled: r.drilled };
      }
    }
    const groups = strokeGroups(strokes), fs = groups.map(g => factorOf(g.map(i => strokes[i]), input.brushes)), apart = pagesApart(groups, strokes, input.brushes);
    if (!apart && fs.every(f => f === 1)) return orig.call(self, input);
    // one call for the groups drawn as they are, one for each group drawn at another size
    const calls = [], same = [];
    groups.forEach((g, k) => { if (fs[k] !== 1 || (apart && apart[k])) calls.push({ idx: g, s: fs[k], alone: !!apart && apart[k] }); else same.push(...g); });
    if (same.length) calls.unshift({ idx: same.sort((a, b) => a - b), s: 1 });
    const pieces = [], cuts = [];
    let drilled = false;
    for (const c of calls) {
      const idx = c.idx, s = c.s, sub = idx.map(i => (s === 1 ? strokes[i] : scaleStroke(strokes[i], s)));
      let drag = input.drag || null;
      if (drag) {
        let views = DRAG_VIEWS.get(drag); if (!views) DRAG_VIEWS.set(drag, views = new Map());
        const key = idx[0] + ':' + s;
        let v = views.get(key); if (!v) views.set(key, v = Object.create(drag, { ironKeep: { value: undefined, writable: true, enumerable: true, configurable: true }, st: { value: null, writable: true, enumerable: true, configurable: true } }));
        const h = idx.indexOf(strokes.indexOf(drag.st));
        v.st = h >= 0 ? sub[h] : drag.st;
        drag = v;
      }
      const m = input.metrics && s !== 1 ? Object.fromEntries(Object.entries(input.metrics).map(([k, v]) => [k, typeof v === 'number' ? v * s : v])) : input.metrics;
      const hold = c.alone && input.quick && !(input.drag && idx.includes(strokes.indexOf(input.drag.st))) ? JSON.stringify([sub, idx.map(i => !input.mine || !!input.mine[i]), idx.map(i => brushOf(strokes[i], input.brushes)), m, s]) : '';
      const kept = hold && APART.get(hold), r = kept && kept.by === orig ? kept.r : orig.call(self, { ...input, strokes: sub, mine: input.mine ? idx.map(i => input.mine[i]) : undefined, drag, metrics: m });
      if (hold) { APART.delete(hold); APART.set(hold, { by: orig, r }); if (APART.size > APART_KEEP) APART.delete(APART.keys().next().value); }
      const back = o => (o >= 0 && o < idx.length ? idx[o] : o === idx.length + 1 ? strokes.length + 1 : o);
      for (const p of r.pieces) pieces.push({ order: back(p.order), contours: s === 1 ? p.contours : scaleBack(p.contours, s) });
      for (const q of r.cuts) cuts.push({ ...q, at: back(q.at), cut: s === 1 ? q.cut : scaleBack(q.cut, s) });
      if (r.drilled) drilled = true;
    }
    const sorted = pieces.map((p, i) => [p, i]).sort((a, b) => a[0].order - b[0].order || a[1] - b[1]).map(x => x[0]);
    return { pieces: sorted, cuts, drilled };
  }

  function wire(e) {
    if (!e || typeof e.drawGlyph !== 'function' || e.drawGlyph.__fast) return e;
    const plain = e.drawGlyph, orig = function (input) { return anySize(plain, this, input); };
    const f = function (input) { const was = QUICK; QUICK = !!(input && input.quick); try { return orig.call(this, input); } finally { QUICK = was; } };
    f.__fast = true;
    try { e.drawGlyph = f; } catch (x) { /* a frozen engine object: always the full pass */ }
    return e;
  }
  return { kit, patch, wire, isMeta, FINE, textOf, hashOf, RULES, clustersOf, strokeGroups, factorOf, widthOf, tooLong, pagesApart, BAND, setQuick: v => { QUICK = !!v; }, forget: () => { APART.clear(); KEPT.clear(); KEPT_QUICK.clear(); VEIL.clear(); VEIL_QUICK.clear(); LIVE.length = 0; } };
}
if (typeof window !== 'undefined') window.TGEngineFast = TGEngineFastFactory();
if (typeof module !== 'undefined') module.exports = { TGEngineFastFactory };
