/* TGSeeThru: take the backdrop out of a photo of a see-through thing (glass, a plastic bag, cling film, smoke, ice) and
   keep the thing at its real see-through-ness, so it shows whatever is put behind it. Pure pixel maths, no DOM: the app
   side is app-seethru.js. Test: node --test _test/seethru.test.js

   Every pixel is taken to be the thing's colour F laid over the backdrop B at some cover a:  I = a F + (1 - a) B.
   1. backdrop(): B is found from the picture itself, on a small grid (at most GRID cells along the long side):
      a smooth surface (a quadratic in x and y per channel) is fitted to the picture's border, outliers thrown out, and
      the cells that match it and are reached from the border are the backdrop. Their colours are spread into the
      rest (push-pull), so B follows a gradient, a vignette or uneven light, and runs on smoothly behind the thing.
      How much the border wobbles round the fit is the picture's noise: it sets the default tolerance.
   2. apply(): at each pixel the smallest a that explains I with F still a real colour (0..255 in every channel):
      a = max over r, g, b of (I - B) / (255 - B) where I is lighter than B, (B - I) / B where darker. Then
      F = B + (I - B) / a. Clear glass on white comes out as a faint dark film with dark edges (as "colour to alpha"
      does for white, here for any backdrop and one that changes across the picture); a highlight on a dark backdrop as
      white at part cover; a solid label or cap as solid. tol: differences under it are noise (cover 0); solid: pulls
      faint parts toward solid, for prints and labels close to the backdrop's colour.
*/
'use strict';
// (a named factory, so app-seethru.js can start a worker from its source: new Worker from a Blob works under file:// too)
function TGSeeThruFactory() {
  const GRID = 192;

  // the picture as a small grid of average colours (sums of whole source pixels per cell)
  function shrink(px, w, h) {
    const s = Math.min(1, GRID / Math.max(w, h)), gw = Math.max(1, Math.round(w * s)), gh = Math.max(1, Math.round(h * s));
    const sum = new Float64Array(gw * gh * 4), cnt = new Float64Array(gw * gh);
    for (let y = 0; y < h; y++) {
      const gy = Math.min(gh - 1, (y * gh / h) | 0);
      for (let x = 0; x < w; x++) {
        const gx = Math.min(gw - 1, (x * gw / w) | 0), i = (y * w + x) * 4, a = px[i + 3] / 255, j = gy * gw + gx;
        sum[j * 4] += px[i] * a; sum[j * 4 + 1] += px[i + 1] * a; sum[j * 4 + 2] += px[i + 2] * a; sum[j * 4 + 3] += a; cnt[j]++;
      }
    }
    const g = new Float32Array(gw * gh * 3), op = new Float32Array(gw * gh);
    for (let j = 0; j < gw * gh; j++) {
      const a = sum[j * 4 + 3];
      op[j] = cnt[j] ? a / cnt[j] : 0;
      for (let c = 0; c < 3; c++) g[j * 3 + c] = a > 0 ? sum[j * 4 + c] / a : 0;
    }
    return { g, op, gw, gh };
  }

  // least squares for a quadratic in (u, v) through the samples (u, v, value) with weights; 6 numbers
  const terms = (u, v) => [1, u, v, u * u, u * v, v * v];
  function fitQuad(us, vs, vals, wts) {
    const A = Array.from({ length: 6 }, () => new Float64Array(7));
    for (let k = 0; k < us.length; k++) {
      if (!wts[k]) continue;
      const t = terms(us[k], vs[k]);
      for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) A[i][j] += t[i] * t[j] * wts[k]; A[i][6] += t[i] * vals[k] * wts[k]; }
    }
    for (let i = 0; i < 6; i++) A[i][i] += 1e-6;         // (a flat border still solves)
    for (let i = 0; i < 6; i++) {                          // Gauss-Jordan with partial pivoting
      let p = i;
      for (let r = i + 1; r < 6; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]];
      const d = A[i][i] || 1e-12;
      for (let j = i; j < 7; j++) A[i][j] /= d;
      for (let r = 0; r < 6; r++) if (r !== i && A[r][i]) { const f = A[r][i]; for (let j = i; j < 7; j++) A[r][j] -= f * A[i][j]; }
    }
    return A.map(r => r[6]);
  }
  const evalQuad = (q, u, v) => { const t = terms(u, v); let s = 0; for (let i = 0; i < 6; i++) s += q[i] * t[i]; return s; };
  const median = a => { const s = Float64Array.from(a).sort(); return s.length ? s[s.length >> 1] : 0; };

  // push-pull: known cells keep their colour, the rest get a smooth blend of the known ones round them
  function pushPull(val, known, gw, gh) {
    if (gw <= 1 && gh <= 1) return val;
    const cw = Math.ceil(gw / 2), ch = Math.ceil(gh / 2), cv = new Float32Array(cw * ch * 3), ck = new Float32Array(cw * ch);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const k = known[y * gw + x];
      if (!k) continue;
      const j = (y >> 1) * cw + (x >> 1);
      ck[j] += k;
      for (let c = 0; c < 3; c++) cv[j * 3 + c] += val[(y * gw + x) * 3 + c] * k;
    }
    for (let j = 0; j < cw * ch; j++) if (ck[j]) { for (let c = 0; c < 3; c++) cv[j * 3 + c] /= ck[j]; ck[j] = Math.min(1, ck[j]); }
    const coarse = pushPull(cv, ck, cw, ch);
    const out = new Float32Array(gw * gh * 3);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x, k = known[i];
      // the coarse colour here, bilinear between coarse cell centres
      const fx = Math.min(cw - 1, Math.max(0, (x - 0.5) / 2)), fy = Math.min(ch - 1, Math.max(0, (y - 0.5) / 2));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(cw - 1, x0 + 1), y1 = Math.min(ch - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      for (let c = 0; c < 3; c++) {
        const a = coarse[(y0 * cw + x0) * 3 + c] * (1 - tx) + coarse[(y0 * cw + x1) * 3 + c] * tx;
        const b = coarse[(y1 * cw + x0) * 3 + c] * (1 - tx) + coarse[(y1 * cw + x1) * 3 + c] * tx;
        const cc = a * (1 - ty) + b * ty;
        out[i * 3 + c] = k ? val[i * 3 + c] * k + cc * (1 - k) : cc;
      }
    }
    return out;
  }

  // The backdrop on the grid, and the picture's noise (0..255) as seen on the border.
  function backdrop(px, w, h) {
    const { g, op, gw, gh } = shrink(px, w, h);
    const ring = Math.max(1, Math.round(Math.min(gw, gh) * 0.04));
    const us = [], vs = [], idx = [];
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      if (x >= ring && y >= ring && x < gw - ring && y < gh - ring) continue;
      const j = y * gw + x;
      if (op[j] < 0.5) continue;                           // (already see-through in the file: says nothing about the backdrop)
      us.push(x / gw - 0.5); vs.push(y / gh - 0.5); idx.push(j);
    }
    const q = [[], [], []], wts = new Float64Array(idx.length).fill(1);
    let noise = 2;
    // first close to a least-absolute fit (weights 1 / residual), which a thing covering part of the border cannot drag
    // far; then the samples that stray are thrown out and the rest fitted plainly
    for (let it = 0; it < 12; it++) {
      for (let c = 0; c < 3; c++) q[c] = fitQuad(us, vs, idx.map(j => g[j * 3 + c]), wts);
      const res = idx.map((j, k) => Math.max(...[0, 1, 2].map(c => Math.abs(g[j * 3 + c] - evalQuad(q[c], us[k], vs[k])))));
      if (it < 8) { for (let k = 0; k < res.length; k++) wts[k] = 1 / Math.max(res[k], 1); continue; }
      const kept = res.filter((r, k) => it === 8 || wts[k]);
      noise = Math.max(1, median(kept) * 1.4826);
      const cut = Math.max(6, noise * 3);
      for (let k = 0; k < res.length; k++) wts[k] = res[k] <= cut ? 1 : 0;     // the thing touching the edge is thrown out
    }
    // cells that match the surface and are reached from the border through such cells are the backdrop
    const thr = Math.max(10, noise * 4), like = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const j = y * gw + x, u = x / gw - 0.5, v = y / gh - 0.5;
      let d = 0;
      for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(g[j * 3 + c] - evalQuad(q[c], u, v)));
      like[j] = op[j] < 0.5 ? 0 : d <= thr ? 1 : 0;
    }
    const bg = new Uint8Array(gw * gh), stack = [];
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if ((x === 0 || y === 0 || x === gw - 1 || y === gh - 1) && like[y * gw + x]) { bg[y * gw + x] = 1; stack.push(y * gw + x); }
    while (stack.length) {
      const j = stack.pop(), x = j % gw, y = (j / gw) | 0;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const n = ny * gw + nx;
        if (!bg[n] && like[n]) { bg[n] = 1; stack.push(n); }
      }
    }
    // one cell in from the thing's edge (the cells on the edge mix the two), then spread into the rest
    const known = new Float32Array(gw * gh);
    let nBg = 0;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const j = y * gw + x;
      if (!bg[j]) continue;
      let edge = false;
      for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < gw && ny < gh && !bg[ny * gw + nx]) { edge = true; break; }
      }
      if (!edge) { known[j] = 1; nBg++; }
    }
    let B;
    if (nBg < 8) {                                         // hardly any backdrop seen: the fitted surface alone
      B = new Float32Array(gw * gh * 3);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) for (let c = 0; c < 3; c++) B[(y * gw + x) * 3 + c] = evalQuad(q[c], x / gw - 0.5, y / gh - 0.5);
    } else B = pushPull(g, known, gw, gh);
    for (let i = 0; i < B.length; i++) B[i] = Math.min(255, Math.max(0, B[i]));
    let cover = 0;
    for (let j = 0; j < gw * gh; j++) cover += bg[j];
    const an = { B, gw, gh, found: cover / (gw * gh) };
    // the noise of single pixels (the grid's averages hide it): how far border pixels on the backdrop stray from B
    const devs = [], step = Math.max(1, Math.round((w + h) * 2 / 4000));
    const look = (x, y) => {
      const gx = Math.min(gw - 1, (x * gw / w) | 0), gy = Math.min(gh - 1, (y * gh / h) | 0);
      if (!bg[gy * gw + gx]) return;
      const i = (y * w + x) * 4, b = sampleB(an, x, y, w, h);
      devs.push(Math.max(Math.abs(px[i] - b[0]), Math.abs(px[i + 1] - b[1]), Math.abs(px[i + 2] - b[2])));
    };
    for (let x = 0; x < w; x += step) { look(x, 0); look(x, h - 1); }
    for (let y = 0; y < h; y += step) { look(0, y); look(w - 1, y); }
    an.noise = devs.length ? Math.max(0.5, median(devs) * 1.4826) : noise;
    return an;
  }
  function sampleB(an, x, y, w, h) {
    const { B, gw, gh } = an, b = [0, 0, 0];
    const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) * gw / w - 0.5)), x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0;
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) * gh / h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
    for (let c = 0; c < 3; c++) {
      const p = B[(y0 * gw + x0) * 3 + c] * (1 - tx) + B[(y0 * gw + x1) * 3 + c] * tx;
      const r = B[(y1 * gw + x0) * 3 + c] * (1 - tx) + B[(y1 * gw + x1) * 3 + c] * tx;
      b[c] = p * (1 - ty) + r * ty;
    }
    return b;
  }

  // default tolerance, in colour levels (0..255): differences this small are the picture's own noise
  const defaultTol = an => Math.min(40, Math.max(3, Math.ceil(an.noise * 3.5)));

  // The see-through picture: rgba out (not premultiplied). opt.tol in colour levels, opt.solid 0..1.
  function apply(px, w, h, an, opt = {}) {
    const tol = opt.tol == null ? defaultTol(an) : opt.tol, gain = 1 + 5 * (opt.solid || 0);
    const { B, gw, gh } = an, out = new Uint8ClampedArray(w * h * 4);
    const sx = gw / w, sy = gh / h, b = [0, 0, 0];
    for (let y = 0; y < h; y++) {
      const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) * sy - 0.5)), y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) * sx - 0.5)), x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0;
        const i = (y * w + x) * 4;
        let a = 0;
        for (let c = 0; c < 3; c++) {
          const p = B[(y0 * gw + x0) * 3 + c] * (1 - tx) + B[(y0 * gw + x1) * 3 + c] * tx;
          const r = B[(y1 * gw + x0) * 3 + c] * (1 - tx) + B[(y1 * gw + x1) * 3 + c] * tx;
          const bc = b[c] = p * (1 - ty) + r * ty, v = px[i + c];
          // (the tolerance comes off the difference first: near a white backdrop a step of 2 levels lighter is a fifth
          //  of the room left above it, and noise would show as cover)
          const ac = v > bc ? Math.max(0, v - bc - tol) / Math.max(1, 255 - bc - tol) : Math.max(0, bc - v - tol) / Math.max(1, bc - tol);
          if (ac > a) a = ac;
        }
        a = Math.min(1, a * gain);
        const cover = a * (px[i + 3] / 255);              // (a pixel already see-through in the file stays so)
        if (cover <= 1 / 255) continue;
        const k = 1 / a;
        for (let c = 0; c < 3; c++) out[i + c] = b[c] + (px[i + c] - b[c]) * k;
        out[i + 3] = Math.round(cover * 255);
      }
    }
    return out;
  }

  return { backdrop, apply, defaultTol, GRID };
}
const TGSeeThru = TGSeeThruFactory();
if (typeof module !== 'undefined') module.exports = TGSeeThru;
