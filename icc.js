/* TGIcc: colour management for print. Reads ICC profiles (v2 / v4: lut8 'mft1', lut16 'mft2', lutAtoB 'mAB ',
   lutBtoA 'mBA ', matrix + curves) and converts sRGB (built in, as littleCMS's) to a CMYK output profile and back,
   the way Photoshop and littleCMS do: PCS Lab or XYZ at D50, 3D tables interpolated tetrahedrally (4D: two K slices),
   rendering intents perceptual / relative colorimetric / saturation, black point compensation for relative.
   Gamut: the profile's own 'gamt' table (what Photoshop's Gamut Warning reads), else a round trip.
   For speed, `bake` makes a 33³ table of any RGB → n-channel function and `lut3` reads it (images, the screen proof).
   No DOM. Test (against littleCMS on Adobe's installed profiles): node --test _test/icc.test.js */
'use strict';
(function (root) {
  const D50 = [0.9642, 1, 0.8249];

  /* ----- reading ----- */
  const u8 = (b, i) => b[i], u16 = (b, i) => (b[i] << 8) | b[i + 1], u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const s15 = (b, i) => ((u32(b, i) | 0) / 65536);
  const sig = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  const CHANNELS = { 'RGB ': 3, 'CMYK': 4, GRAY: 1, 'Lab ': 3, 'XYZ ': 3, CMY: 3 };

  // a 1D curve as a function of 0..1 (a table, a gamma, or a parametric curve)
  function curveAt(b, o) {
    const t = sig(b, o);
    if (t === 'curv') {
      const n = u32(b, o + 8);
      if (n === 0) return x => x;
      if (n === 1) { const g = u16(b, o + 12) / 256; return x => Math.pow(Math.max(0, x), g); }
      const tab = new Float64Array(n);
      for (let i = 0; i < n; i++) tab[i] = u16(b, o + 12 + 2 * i) / 65535;
      return { fn: table(tab), len: 12 + 2 * n };
    }
    if (t === 'para') {
      const type = u16(b, o + 8), np = [1, 3, 4, 5, 7][type], p = [];
      for (let i = 0; i < np; i++) p.push(s15(b, o + 12 + 4 * i));
      const [g, a, bb, c, d, e, f] = p;
      const fn = [x => Math.pow(x, g),
        x => (x >= -bb / a ? Math.pow(a * x + bb, g) : 0),
        x => (x >= -bb / a ? Math.pow(a * x + bb, g) + c : c),
        x => (x >= d ? Math.pow(a * x + bb, g) : c * x),
        x => (x >= d ? Math.pow(a * x + bb, g) + e : c * x + f)][type];
      return { fn: x => Math.max(0, Math.min(1, fn(Math.max(0, x)))), len: 12 + 4 * np };
    }
    throw new Error('unknown curve type ' + t);
  }
  const curve = (b, o) => { const c = curveAt(b, o); return typeof c === 'function' ? { fn: c, len: 16 } : c; };
  // a table over 0..1, read linearly
  function table(tab) {
    const n = tab.length - 1;
    return x => { if (!(x > 0)) return tab[0]; if (x >= 1) return tab[n]; const p = x * n, i = Math.floor(p), f = p - i; return tab[i] + (tab[i + 1] - tab[i]) * f; };
  }
  // a multidimensional table: grid[k] points per input, out channels, values 0..1 → a function of inputs 0..1
  // tri: trilinear instead of tetrahedral (littleCMS reads 8-bit tables of Lab that way)
  function clut(vals, grid, nIn, nOut, tri) {
    const strides = new Array(nIn);
    let s = nOut;
    for (let k = nIn - 1; k >= 0; k--) { strides[k] = s; s *= grid[k]; }
    const out = new Float64Array(nOut);
    // tetrahedral over three inputs (offset base: where the other inputs sit), as littleCMS for 3 inputs
    const tetra = (x, y, z, base, res, add, w) => {
      const gx = grid[nIn - 3] - 1, gy = grid[nIn - 2] - 1, gz = grid[nIn - 1] - 1;
      const px = Math.min(1, Math.max(0, x)) * gx, py = Math.min(1, Math.max(0, y)) * gy, pz = Math.min(1, Math.max(0, z)) * gz;
      const x0 = Math.min(gx - 1, Math.floor(px)), y0 = Math.min(gy - 1, Math.floor(py)), z0 = Math.min(gz - 1, Math.floor(pz));
      const rx = gx ? px - x0 : 0, ry = gy ? py - y0 : 0, rz = gz ? pz - z0 : 0;
      const sx = strides[nIn - 3], sy = strides[nIn - 2], sz = strides[nIn - 1];
      const X0 = base + Math.max(0, x0) * sx, Y0 = Math.max(0, y0) * sy, Z0 = Math.max(0, z0) * sz;
      const X1 = gx ? sx : 0, Y1 = gy ? sy : 0, Z1 = gz ? sz : 0;
      const c0 = X0 + Y0 + Z0;
      if (tri) {
        for (let o = 0; o < nOut; o++) {
          const at = (a, b2, c) => vals[c0 + (a ? X1 : 0) + (b2 ? Y1 : 0) + (c ? Z1 : 0) + o];
          const l = (a, b2, t) => a + (b2 - a) * t;
          const v = l(l(l(at(0, 0, 0), at(0, 0, 1), rz), l(at(0, 1, 0), at(0, 1, 1), rz), ry), l(l(at(1, 0, 0), at(1, 0, 1), rz), l(at(1, 1, 0), at(1, 1, 1), rz), ry), rx);
          res[o] = add ? res[o] + v * w : v;
        }
        return;
      }
      for (let o = 0; o < nOut; o++) {
        const v0 = vals[c0 + o];
        let c1, c2, c3;
        if (rx >= ry && ry >= rz) { c1 = vals[c0 + X1 + o] - v0; c2 = vals[c0 + X1 + Y1 + o] - vals[c0 + X1 + o]; c3 = vals[c0 + X1 + Y1 + Z1 + o] - vals[c0 + X1 + Y1 + o]; }
        else if (rx >= rz && rz >= ry) { c1 = vals[c0 + X1 + o] - v0; c3 = vals[c0 + X1 + Z1 + o] - vals[c0 + X1 + o]; c2 = vals[c0 + X1 + Y1 + Z1 + o] - vals[c0 + X1 + Z1 + o]; }
        else if (rz >= rx && rx >= ry) { c3 = vals[c0 + Z1 + o] - v0; c1 = vals[c0 + X1 + Z1 + o] - vals[c0 + Z1 + o]; c2 = vals[c0 + X1 + Y1 + Z1 + o] - vals[c0 + X1 + Z1 + o]; }
        else if (ry >= rx && rx >= rz) { c2 = vals[c0 + Y1 + o] - v0; c1 = vals[c0 + X1 + Y1 + o] - vals[c0 + Y1 + o]; c3 = vals[c0 + X1 + Y1 + Z1 + o] - vals[c0 + X1 + Y1 + o]; }
        else if (ry >= rz && rz >= rx) { c2 = vals[c0 + Y1 + o] - v0; c3 = vals[c0 + Y1 + Z1 + o] - vals[c0 + Y1 + o]; c1 = vals[c0 + X1 + Y1 + Z1 + o] - vals[c0 + Y1 + Z1 + o]; }
        else { c3 = vals[c0 + Z1 + o] - v0; c2 = vals[c0 + Y1 + Z1 + o] - vals[c0 + Z1 + o]; c1 = vals[c0 + X1 + Y1 + Z1 + o] - vals[c0 + Y1 + Z1 + o]; }
        const v = v0 + c1 * rx + c2 * ry + c3 * rz;
        res[o] = add ? res[o] + v * w : v;
      }
    };
    const tmp = new Float64Array(nOut);
    if (nIn === 3) return inp => { tetra(inp[0], inp[1], inp[2], 0, out, false); return out; };
    if (nIn === 4) return inp => {      // K (the first input) between two slices, CMY tetrahedral in each
      const g = grid[0] - 1, p = Math.min(1, Math.max(0, inp[0])) * g, k0 = Math.min(g - 1, Math.floor(p)), f = g ? p - k0 : 0;
      tetra(inp[1], inp[2], inp[3], Math.max(0, k0) * strides[0], out, false);
      if (f > 0) { tetra(inp[1], inp[2], inp[3], (k0 + 1) * strides[0], tmp, false); for (let o = 0; o < nOut; o++) out[o] += (tmp[o] - out[o]) * f; }
      return out;
    };
    if (nIn === 1) return inp => { const g = grid[0] - 1, p = Math.min(1, Math.max(0, inp[0])) * g, i = Math.min(g - 1, Math.floor(p)), f = p - i; for (let o = 0; o < nOut; o++) out[o] = vals[i * nOut + o] + (vals[(i + 1) * nOut + o] - vals[i * nOut + o]) * f; return out; };
    throw new Error(nIn + ' inputs are not supported');
  }

  // lut8 / lut16: input curves, (matrix), table, output curves. Values 0..1 in and out (the PCS encoding is the caller's).
  function readLut(b, o, labIn8) {
    const t = sig(b, o), nIn = u8(b, o + 8), nOut = u8(b, o + 9), g = u8(b, o + 10);
    const m = []; for (let i = 0; i < 9; i++) m.push(s15(b, o + 12 + 4 * i));
    const wide = t === 'mft2', nInE = wide ? u16(b, o + 48) : 256, nOutE = wide ? u16(b, o + 50) : 256, bytes = wide ? 2 : 1, max = wide ? 65535 : 255;
    let p = o + (wide ? 52 : 48);
    const rd = () => { const v = wide ? u16(b, p) : b[p]; p += bytes; return v / max; };
    const ins = [], outs = [];
    for (let c = 0; c < nIn; c++) { const tab = new Float64Array(nInE); for (let i = 0; i < nInE; i++) tab[i] = rd(); ins.push(table(tab)); }
    const n = Math.pow(g, nIn) * nOut, vals = new Float64Array(n);
    for (let i = 0; i < n; i++) vals[i] = rd();
    for (let c = 0; c < nOut; c++) { const tab = new Float64Array(nOutE); for (let i = 0; i < nOutE; i++) tab[i] = rd(); outs.push(table(tab)); }
    const cl = clut(vals, new Array(nIn).fill(g), nIn, nOut, !wide && labIn8), v = new Float64Array(nIn), r = new Array(nOut);
    return { nIn, nOut, wide, matrix: m, fn: x => { for (let c = 0; c < nIn; c++) v[c] = ins[c](x[c]); const y = cl(v); for (let c = 0; c < nOut; c++) r[c] = outs[c](y[c]); return r; } };
  }
  // lutAtoB / lutBtoA (v4): A curves, table, M curves, matrix, B curves (BtoA: the other way round)
  function readMab(b, o) {
    const t = sig(b, o), nIn = u8(b, o + 8), nOut = u8(b, o + 9), ab = t === 'mAB ';
    const off = [12, 16, 20, 24, 28].map(k => u32(b, o + k));      // B, matrix, M, CLUT, A
    const curves = (at, n) => { const fs = []; let p = o + at; for (let i = 0; i < n; i++) { const c = curve(b, p); fs.push(c.fn); p += (c.len + 3) & ~3; } return fs; };
    const B = off[0] ? curves(off[0], ab ? nOut : nIn) : null, M = off[2] ? curves(off[2], ab ? nOut : nIn) : null, A = off[4] ? curves(off[4], ab ? nIn : nOut) : null;
    let mat = null;
    if (off[1]) { mat = []; for (let i = 0; i < 12; i++) mat.push(s15(b, o + off[1] + 4 * i)); }
    let cl = null;
    if (off[3]) {
      const q = o + off[3], gin = ab ? nIn : nIn, grid = []; for (let i = 0; i < gin; i++) grid.push(b[q + i]);
      const prec = b[q + 16], nO = ab ? nOut : nOut, n = grid.reduce((s, x) => s * x, 1) * nO, vals = new Float64Array(n);
      for (let i = 0; i < n; i++) vals[i] = prec === 2 ? u16(b, q + 20 + 2 * i) / 65535 : b[q + 20 + i] / 255;
      cl = clut(vals, grid, gin, nO);
    }
    const ap = (fs, v) => (fs ? v.map((x, i) => fs[i](x)) : v);
    const mx = v => (mat ? [0, 1, 2].map(r => Math.min(1, Math.max(0, mat[3 * r] * v[0] + mat[3 * r + 1] * v[1] + mat[3 * r + 2] * v[2] + mat[9 + r]))) : v);
    const fn = ab ? x => { let v = ap(A, Array.from(x)); if (cl) v = Array.from(cl(v)); v = ap(M, v); v = mx(v); return ap(B, v); }
      : x => { let v = ap(B, Array.from(x)); v = mx(v); v = ap(M, v); if (cl) v = Array.from(cl(v)); return ap(A, v); };
    return { nIn, nOut, v4: true, fn };
  }
  function lutTag(b, o, labIn8) { const t = sig(b, o); if (t === 'mft1' || t === 'mft2') return readLut(b, o, labIn8); if (t === 'mAB ' || t === 'mBA ') return readMab(b, o); throw new Error('unsupported table type ' + t); }

  // bytes (Uint8Array / ArrayBuffer) → a profile
  function parse(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b.length < 132 || sig(b, 36) !== 'acsp') throw new Error('not an ICC profile');
    const p = { bytes: b, version: b[8] + b[9] / 16 / 10, cls: sig(b, 12), space: sig(b, 16).trim() === 'CMYK' ? 'CMYK' : sig(b, 16), pcs: sig(b, 20), tags: {} };
    const n = u32(b, 128);
    for (let i = 0; i < n; i++) { const t = sig(b, 132 + 12 * i), off = u32(b, 136 + 12 * i), sz = u32(b, 140 + 12 * i); p.tags[t] = [off, sz]; }
    const xyz = t => p.tags[t] && [s15(b, p.tags[t][0] + 8), s15(b, p.tags[t][0] + 12), s15(b, p.tags[t][0] + 16)];
    p.white = xyz('wtpt') || D50;
    p.name = (() => { const d = p.tags.desc; if (!d) return ''; const o = d[0]; if (sig(b, o) === 'desc') { const len = u32(b, o + 8); return String.fromCharCode(...b.subarray(o + 12, o + 12 + Math.max(0, len - 1))); }
      if (sig(b, o) === 'mluc') { const cnt = u32(b, o + 8), len = u32(b, o + 20), at = u32(b, o + 24); let s = ''; for (let i = 0; i < len; i += 2) s += String.fromCharCode(u16(b, o + at + i)); return cnt ? s : ''; } return ''; })();
    const cache = {};
    p.lut = t => (t in cache ? cache[t] : (cache[t] = p.tags[t] ? lutTag(b, p.tags[t][0], p.pcs === 'Lab ' && (t.startsWith('B2A') || t === 'gamt')) : null));
    p.channels = CHANNELS[p.space] || CHANNELS[p.space + ' '] || 3;
    return p;
  }

  /* ----- colour maths ----- */
  const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116), fi = t => (t * t * t > 216 / 24389 ? t * t * t : (116 * t - 16) / (24389 / 27));
  const xyz2lab = ([X, Y, Z]) => { const fx = f(X / D50[0]), fy = f(Y / D50[1]), fz = f(Z / D50[2]); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
  const lab2xyz = ([L, a, b]) => { const fy = (L + 16) / 116; return [D50[0] * fi(fy + a / 500), D50[1] * fi(fy), D50[2] * fi(fy - b / 200)]; };
  // PCS encodings, as values 0..1 for a table: v2 tables (lut8 / lut16) use the legacy Lab encoding, v4 the new one
  const labIn = (lab, lut) => (lut.v4 ? [lab[0] / 100, (lab[1] + 128) / 255, (lab[2] + 128) / 255]
    : lut.wide ? [lab[0] / 100 * 65280 / 65535, (lab[1] + 128) * 256 / 65535, (lab[2] + 128) * 256 / 65535] : [lab[0] / 100, (lab[1] + 128) / 255, (lab[2] + 128) / 255]);
  const labOut = (v, lut) => (lut.v4 ? [v[0] * 100, v[1] * 255 - 128, v[2] * 255 - 128]
    : lut.wide ? [v[0] * 65535 / 65280 * 100, v[1] * 65535 / 256 - 128, v[2] * 65535 / 256 - 128] : [v[0] * 100, v[1] * 255 - 128, v[2] * 255 - 128]);
  const XYZ_MAX = 1 + 32767 / 32768;      // (PCS XYZ in a table: 0..1.99997)
  // sRGB as littleCMS builds it (D65 primaries adapted to D50 by Bradford, the sRGB curve)
  const SRGB_M = [[0.4360747, 0.3850649, 0.1430804], [0.2225045, 0.7168786, 0.0606169], [0.0139322, 0.0971045, 0.7141733]];
  const inv3 = m => { const [a, b, c] = m[0], [d, e, g] = m[1], [h, i, k] = m[2], A = e * k - g * i, B = -(d * k - g * h), C = d * i - e * h, det = a * A + b * B + c * C;
    return [[A / det, -(b * k - c * i) / det, (b * g - c * e) / det], [B / det, (a * k - c * h) / det, -(a * g - c * d) / det], [C / det, -(a * i - b * h) / det, (a * e - b * d) / det]]; };
  const SRGB_MI = inv3(SRGB_M);
  const lin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)), gam = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  const srgbToXyz = rgb => { const l = rgb.map(lin); return SRGB_M.map(r => r[0] * l[0] + r[1] * l[1] + r[2] * l[2]); };
  const xyzToSrgb = xyz => SRGB_MI.map(r => Math.min(1, Math.max(0, gam(Math.max(0, r[0] * xyz[0] + r[1] * xyz[1] + r[2] * xyz[2])))));

  const INTENT = { perceptual: 0, relative: 1, saturation: 2 };
  // the profile's table for an intent and direction ('A2B' device → PCS, 'B2A' PCS → device), falling back to 0
  const tagFor = (p, dir, intent) => p.lut(dir + (INTENT[intent] ?? 0)) || p.lut(dir + '0');
  // PCS (as XYZ) of a device value, and back
  function toPcs(p, dev, intent) {
    const L = tagFor(p, 'A2B', intent), v = L.fn(dev);
    return p.pcs === 'Lab ' ? lab2xyz(labOut(v, L)) : v.slice(0, 3).map(x => x * XYZ_MAX);
  }
  function fromPcs(p, xyz, intent) {
    const L = tagFor(p, 'B2A', intent);
    return Array.from(L.fn(p.pcs === 'Lab ' ? labIn(xyz2lab(xyz), L) : xyz.map(x => x / XYZ_MAX))).map(x => Math.min(1, Math.max(0, x)));
  }
  // the darkest the profile prints for relative colorimetric (Lab L of black there and back, a and b set to 0, as littleCMS)
  function blackPoint(p) {
    if (p._bp) return p._bp;
    const dev = fromPcs(p, [0, 0, 0], 'relative'), lab = xyz2lab(toPcs(p, dev, 'relative'));
    return (p._bp = lab2xyz([Math.max(0, lab[0]), 0, 0]));
  }

  // sRGB → device (CMYK). o: { intent: 'perceptual' | 'relative' | 'saturation', bpc } → rgb (0..1) => [c, m, y, k] (0..1)
  function fromSrgb(p, o = {}) {
    const intent = o.intent || 'perceptual', bpc = o.bpc && intent === 'relative', bp = bpc ? blackPoint(p) : null;
    return rgb => {
      let xyz = srgbToXyz(rgb);
      if (bp) xyz = xyz.map((v, i) => v * (1 - bp[i] / D50[i]) + bp[i]);      // (black point compensation: sRGB's black onto the paper's)
      return fromPcs(p, xyz, intent);
    };
  }
  // device → sRGB (the proof: how it prints, seen on screen). o: { intent }. Paper white stays white (relative)
  function toSrgb(p, o = {}) {
    const intent = o.intent || 'relative';
    return dev => xyzToSrgb(toPcs(p, dev, intent));
  }
  // out of gamut? (the profile's 'gamt' table: 0 in gamut; else a round trip further than dE 3)
  function gamut(p) {
    const g = p.lut('gamt'), back = toSrgb(p, { intent: 'relative' }), to = fromSrgb(p, { intent: 'relative' });
    if (g) return rgb => { const lab = xyz2lab(srgbToXyz(rgb)), v = g.fn(p.pcs === 'Lab ' ? labIn(lab, g) : srgbToXyz(rgb).map(x => x / XYZ_MAX)); return v[0] > 0.5; };
    return rgb => { const a = xyz2lab(srgbToXyz(rgb)), b = xyz2lab(srgbToXyz(back(to(rgb)))); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 3; };
  }

  /* ----- tables for speed: any RGB → n-channel function as an n³ grid (Float32, 0..1), read tetrahedrally ----- */
  function bake(fn, nOut, n = 33) {
    const t = new Float32Array(n * n * n * nOut), rgb = [0, 0, 0];
    let i = 0;
    for (let r = 0; r < n; r++) for (let g = 0; g < n; g++) for (let b = 0; b < n; b++) {
      rgb[0] = r / (n - 1); rgb[1] = g / (n - 1); rgb[2] = b / (n - 1);
      const v = fn(rgb);
      for (let o = 0; o < nOut; o++) t[i++] = +v[o];
    }
    return { n, nOut, t };
  }
  function lut3(L) { const c = clut(L.t, [L.n, L.n, L.n], 3, L.nOut), v = [0, 0, 0]; return (r, g, b) => { v[0] = r; v[1] = g; v[2] = b; return c(v); }; }
  // RGBA bytes through a baked table: out gets nOut bytes per pixel (alpha left out)
  function applyRgba(L, rgba, out) {
    const read = lut3(L), n = rgba.length >> 2, k = L.nOut;
    out = out || new Uint8Array(n * k);
    let pr = -1, pg = -1, pb = -1, last = null;
    for (let i = 0; i < n; i++) {
      const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2];
      if (r !== pr || g !== pg || b !== pb) { last = read(r / 255, g / 255, b / 255); pr = r; pg = g; pb = b; }
      for (let o = 0; o < k; o++) out[i * k + o] = Math.round(Math.min(1, Math.max(0, last[o])) * 255);
    }
    return out;
  }

  root.TGIcc = { parse, fromSrgb, toSrgb, gamut, blackPoint, bake, lut3, applyRgba, xyz2lab, lab2xyz, srgbToXyz, xyzToSrgb, D50 };
  if (typeof module === 'object' && module.exports) module.exports = root.TGIcc;
})(typeof window !== 'undefined' ? window : globalThis);
