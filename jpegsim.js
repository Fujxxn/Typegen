/* TGJpeg: a picture made to look saved as a low-quality JPEG, as a real encoder would spoil it (no file is written).
   degrade(rgba, w, h, { q, px, matte, gens }) returns a new RGBA array of the same size:
     q      quality 1..100, the IJG (libjpeg / Photoshop "Save for web") scale of the standard quantization tables
     px     size of one picture pixel in canvas pixels (the picture is shrunk by it, encoded, enlarged back smoothly)
     matte  'white' | 'black' | 'own': what see-through parts are flattened on before encoding (JPEG has no alpha);
            'own' fills them with the nearby colour, so only the edge itself rings
     gens   how many times it was saved again (each time a little worse, as a picture passed around)
   Steps: RGB → YCbCr (JFIF), colour at half size (4:2:0, its bleed round edges), 8 × 8 DCT per block, quantized and
   back, colour enlarged, YCbCr → RGB. The alpha goes through as a second luma plane, so outlines get the same grit.
   No DOM. Test: node --test _test/jpegsim.test.js */
(function (root) {
  const LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
  const CHROMA = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99];
  // the DCT basis: COS[x * 8 + u] = c(u) cos((2x + 1) u π / 16) / 2
  const COS = new Float32Array(64);
  for (let x = 0; x < 8; x++) for (let u = 0; u < 8; u++) COS[x * 8 + u] = (u ? 1 : Math.SQRT1_2) * Math.cos((2 * x + 1) * u * Math.PI / 16) / 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function table(base, q) {
    q = clamp(Math.round(q), 1, 100);
    const s = q < 50 ? 5000 / q : 200 - 2 * q, t = new Float32Array(64);
    for (let i = 0; i < 64; i++) t[i] = clamp(Math.floor((base[i] * s + 50) / 100), 1, 255);
    return t;
  }
  // one plane (values 0..255, w × h) through the DCT and the table, in place; the edge blocks repeat their last row / column
  const blk = new Float32Array(64), tmp = new Float32Array(64);
  function plane(P, w, h, T) {
    for (let by = 0; by < h; by += 8) for (let bx = 0; bx < w; bx += 8) {
      for (let y = 0; y < 8; y++) { const r = Math.min(by + y, h - 1) * w; for (let x = 0; x < 8; x++) blk[y * 8 + x] = P[r + Math.min(bx + x, w - 1)] - 128; }
      // forward: rows then columns
      for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += blk[y * 8 + x] * COS[x * 8 + u]; tmp[y * 8 + u] = s; }
      for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) {
        let s = 0; for (let y = 0; y < 8; y++) s += tmp[y * 8 + u] * COS[y * 8 + v];
        const t = T[v * 8 + u]; blk[v * 8 + u] = Math.round(s / t) * t;
      }
      // back: columns then rows
      for (let u = 0; u < 8; u++) for (let y = 0; y < 8; y++) { let s = 0; for (let v = 0; v < 8; v++) s += blk[v * 8 + u] * COS[y * 8 + v]; tmp[y * 8 + u] = s; }
      for (let y = 0; y < 8 && by + y < h; y++) for (let x = 0; x < 8 && bx + x < w; x++) {
        let s = 0; for (let u = 0; u < 8; u++) s += tmp[y * 8 + u] * COS[x * 8 + u];
        P[(by + y) * w + bx + x] = clamp(s + 128, 0, 255);
      }
    }
  }
  // smooth resample of planes (bilinear, pixel centres matched)
  function resize(S, sw, sh, dw, dh) {
    const D = new Float32Array(dw * dh), fx = sw / dw, fy = sh / dh;
    for (let j = 0; j < dh; j++) {
      const v = clamp((j + 0.5) * fy - 0.5, 0, sh - 1), r = Math.min(Math.floor(v), sh - 2 < 0 ? 0 : sh - 2), ty = sh > 1 ? v - r : 0;
      for (let i = 0; i < dw; i++) {
        const u = clamp((i + 0.5) * fx - 0.5, 0, sw - 1), c = Math.min(Math.floor(u), sw - 2 < 0 ? 0 : sw - 2), tx = sw > 1 ? u - c : 0;
        const q = r * sw + c, c1 = sw > 1 ? 1 : 0, r1 = sh > 1 ? sw : 0;
        D[j * dw + i] = (S[q] * (1 - tx) + S[q + c1] * tx) * (1 - ty) + (S[q + r1] * (1 - tx) + S[q + r1 + c1] * tx) * ty;
      }
    }
    return D;
  }
  // shrink by area averaging (a real downscale, so thin lines grey out instead of vanishing)
  function shrink(S, sw, sh, dw, dh) {
    const D = new Float32Array(dw * dh), N = new Float32Array(dw * dh);
    for (let y = 0; y < sh; y++) { const j = Math.min(dh - 1, (y * dh / sh) | 0); for (let x = 0; x < sw; x++) { const k = j * dw + Math.min(dw - 1, (x * dw / sw) | 0); D[k] += S[y * sw + x]; N[k]++; } }
    for (let i = 0; i < D.length; i++) D[i] = N[i] ? D[i] / N[i] : 0;
    return D;
  }
  function degrade(rgba, w, h, o) {
    o = o || {};
    const q = clamp(+o.q || 75, 1, 100), px = clamp(+o.px || 1, 1, 64), gens = clamp(Math.round(+o.gens || 1), 1, 8), matte = o.matte || 'white';
    const n = w * h, R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A = new Float32Array(n);
    let sr = 0, sg = 0, sb = 0, sa = 0;
    for (let i = 0; i < n; i++) { const a = rgba[i * 4 + 3]; A[i] = a; sr += rgba[i * 4] * a; sg += rgba[i * 4 + 1] * a; sb += rgba[i * 4 + 2] * a; sa += a; }
    const own = sa ? [sr / sa, sg / sa, sb / sa] : [255, 255, 255], bg = matte === 'black' ? [0, 0, 0] : matte === 'own' ? own : [255, 255, 255];
    for (let i = 0; i < n; i++) {
      const a = A[i] / 255;
      R[i] = rgba[i * 4] * a + bg[0] * (1 - a); G[i] = rgba[i * 4 + 1] * a + bg[1] * (1 - a); B[i] = rgba[i * 4 + 2] * a + bg[2] * (1 - a);
    }
    // the picture's own size
    const W = Math.max(1, Math.round(w / px)), H = Math.max(1, Math.round(h / px)), small = W !== w || H !== h;
    let r = small ? shrink(R, w, h, W, H) : R, g = small ? shrink(G, w, h, W, H) : G, b = small ? shrink(B, w, h, W, H) : B, al = small ? shrink(A, w, h, W, H) : A;
    const TL = table(LUMA, q), TC = table(CHROMA, q), CW = Math.ceil(W / 2), CH = Math.ceil(H / 2);
    const Y = new Float32Array(W * H), Cb = new Float32Array(W * H), Cr = new Float32Array(W * H);
    for (let gen = 0; gen < gens; gen++) {
      for (let i = 0; i < W * H; i++) {
        Y[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
        Cb[i] = 128 - 0.168736 * r[i] - 0.331264 * g[i] + 0.5 * b[i];
        Cr[i] = 128 + 0.5 * r[i] - 0.418688 * g[i] - 0.081312 * b[i];
      }
      const cb = shrink(Cb, W, H, CW, CH), cr = shrink(Cr, W, H, CW, CH);
      plane(Y, W, H, TL); plane(cb, CW, CH, TC); plane(cr, CW, CH, TC); plane(al, W, H, TL);
      const ub = resize(cb, CW, CH, W, H), ur = resize(cr, CW, CH, W, H);
      if (r === R) { r = new Float32Array(W * H); g = new Float32Array(W * H); b = new Float32Array(W * H); }
      for (let i = 0; i < W * H; i++) {
        const y = Y[i], u = ub[i] - 128, v = ur[i] - 128;
        r[i] = clamp(y + 1.402 * v, 0, 255); g[i] = clamp(y - 0.344136 * u - 0.714136 * v, 0, 255); b[i] = clamp(y + 1.772 * u, 0, 255);
      }
    }
    if (small) { r = resize(r, W, H, w, h); g = resize(g, W, H, w, h); b = resize(b, W, H, w, h); al = resize(al, W, H, w, h); }
    const out = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      // the matte taken back out by the decoded alpha (so a shadow stays as dark): where the alpha came back wrong the
      // matte shows through as specks, as round a JPEG cut out of its background
      const a = al[i] < 6 ? 0 : al[i] / 255, k = a > 0.08 ? 1 / a : 0;
      out[i * 4] = k ? (r[i] - bg[0] * (1 - a)) * k : r[i];
      out[i * 4 + 1] = k ? (g[i] - bg[1] * (1 - a)) * k : g[i];
      out[i * 4 + 2] = k ? (b[i] - bg[2] * (1 - a)) * k : b[i];
      out[i * 4 + 3] = a * 255;
    }
    return out;
  }
  const api = { degrade, table };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TGJpeg = api;
})(typeof window !== 'undefined' ? window : globalThis);
