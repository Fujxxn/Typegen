/* TGPsd: reads Photoshop files (.psd, .psb), written from Adobe's published file format document and the files themselves.
   A file is read by byte ranges, never whole, and every size in it is checked against its length before anything is made.
   What it does not know is skipped and counted (doc.notes); a broken file fails with what and where ("PSD: …").
     source(blob | Uint8Array)   -> { size, read(at, n) }
     open(source)                -> doc { w, h, depth, mode 'RGB' | 'CMYK' | 'Gray', layers (bottom first), tree, guides, light, links … }
     doc.pixels(layer, { max })  -> { l, t, w, h, rgba, scale } in 8-bit sRGB (the file's profile applied), null: none stored
     doc.maskPixels(layer)       -> { l, t, w, h, data, outside }
     doc.composite(side)         -> the merged picture Photoshop stored, made smaller, on white
     doc.read(layer, what)       -> fx | adjust | fill | stroke | path | artboard | smart | text: what its blocks hold, as plain objects
     doc.linkBytes(id), doc.pattern(id)
   A factory, so the same code runs in a worker (app-psd.js). No DOM. Test: node --test _test/psd.test.js */
function TGPsdFactory() {
  'use strict';
  const bad = (what, at) => new Error('PSD: ' + what + (at === undefined ? '' : ` (at byte ${at})`));
  const clamp8 = v => (v < 0 ? 0 : v > 255 ? 255 : v);
  const MODES = { 0: 'Bitmap', 1: 'Gray', 2: 'Indexed', 3: 'RGB', 4: 'CMYK', 7: 'Multichannel', 8: 'Duotone', 9: 'Lab' };
  const PLANES = { Gray: 1, Duotone: 1, RGB: 3, CMYK: 4 };
  // blocks whose length is 8 bytes in a PSB
  const LONG_TAGS = new Set(['LMsk', 'Lr16', 'Lr32', 'Layr', 'Mt16', 'Mt32', 'Mtrn', 'Alph', 'FMsk', 'lnk2', 'FEid', 'FXid', 'PxSD', 'cinf']);

  /* ---------------- bytes ---------------- */
  function source(b) {
    if (typeof Blob !== 'undefined' && b instanceof Blob) return { size: b.size, read: async (at, n) => new Uint8Array(await b.slice(at, at + n).arrayBuffer()) };
    const u = b instanceof Uint8Array ? b : new Uint8Array(b);
    return { size: u.length, read: async (at, n) => u.subarray(at, at + n) };
  }
  // a cursor over the source: fill(n) loads what the next reads take (they are plain calls)
  class Cursor {
    constructor(src, at, end) { this.src = src; this.at = at; this.end = Math.min(end === undefined ? src.size : end, src.size); this.buf = new Uint8Array(0); this.from = at; this.v = null; }
    async fill(n, what) {
      if (n < 0 || this.at + n > this.end) throw bad(`${what || 'the file'} is not complete`, this.at);
      const have = this.from + this.buf.length - this.at;
      if (this.at >= this.from && have >= n) return this;
      this.buf = await this.src.read(this.at, Math.min(Math.max(n, 65536), this.end - this.at));
      if (this.buf.length < n) throw bad(`${what || 'the file'} is not complete`, this.at);
      this.from = this.at; this.v = new DataView(this.buf.buffer, this.buf.byteOffset, this.buf.length);
      return this;
    }
    get o() { return this.at - this.from; }
    u8() { const r = this.v.getUint8(this.o); this.at += 1; return r; }
    u16() { const r = this.v.getUint16(this.o); this.at += 2; return r; }
    i16() { const r = this.v.getInt16(this.o); this.at += 2; return r; }
    u32() { const r = this.v.getUint32(this.o); this.at += 4; return r; }
    i32() { const r = this.v.getInt32(this.o); this.at += 4; return r; }
    f64() { const r = this.v.getFloat64(this.o); this.at += 8; return r; }
    u64() { const hi = this.u32(), lo = this.u32(); const r = hi * 4294967296 + lo; if (hi > 0x1fffff) throw bad('a length that makes no sense', this.at - 8); return r; }
    str(n) { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(this.u8()); return s; }
    len(psb) { return psb ? this.u64() : this.u32(); }
  }
  const view = u => new DataView(u.buffer, u.byteOffset, u.length);
  const latin = (u, at, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(u[at + i]); return s; };
  const utf16 = (u, at, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(u[at + i * 2] << 8 | u[at + i * 2 + 1]); return s; };
  const round3 = v => Math.round(v * 1000) / 1000;

  /* ---------------- descriptors ---------------- */
  // Photoshop's own object notation. -> { value, end }. Units: { unit, value }; enums: { enum, type }; objects carry $class
  function descriptor(u, at = 0) {
    const v = view(u), size = u.length;
    let p = at;
    const need = n => { if (n < 0 || p + n > size) throw bad('a settings block is not complete', p); };
    const u32 = () => { need(4); p += 4; return v.getUint32(p - 4); };
    const text = () => { const n = u32(); need(n * 2); p += n * 2; return utf16(u, p - n * 2, n).replace(/\0+$/, ''); };
    const key = () => { const n = u32(), k = n || 4; need(k); p += k; return latin(u, p - k, k); };
    const count = least => { const n = u32(); if (n * least > size - p) throw bad('a settings block has a count that makes no sense', p - 4); return n; };
    const obj = depth => {
      if (depth > 60) throw bad('a settings block is nested too deep', p);
      text();
      const o = { $class: key() }, n = count(9);
      for (let i = 0; i < n; i++) { const k = key(); o[k] = val(type(), depth + 1); }
      return o;
    };
    const type = () => { need(4); p += 4; return latin(u, p - 4, 4); };
    const val = (t, depth) => {
      if (depth > 60) throw bad('a settings block is nested too deep', p);
      switch (t) {
        case 'doub': need(8); p += 8; return v.getFloat64(p - 8);
        case 'UntF': { const unit = type(); need(8); p += 8; return { unit, value: v.getFloat64(p - 8) }; }
        case 'UnFl': { const unit = type(), n = count(8), out = []; for (let i = 0; i < n; i++) { p += 8; out.push(v.getFloat64(p - 8)); } return { unit, values: out }; }
        case 'TEXT': return text();
        case 'enum': { const ty = key(); return { enum: key(), type: ty }; }
        case 'long': need(4); p += 4; return v.getInt32(p - 4);
        case 'comp': need(8); p += 8; return Number(v.getBigInt64(p - 8));
        case 'bool': need(1); return !!u[p++];
        case 'Objc': case 'GlbO': return obj(depth);
        case 'VlLs': { const n = count(5), out = []; for (let i = 0; i < n; i++) out.push(val(type(), depth + 1)); return out; }
        case 'ObAr': { u32(); text(); const o = { $class: key() }, n = count(9); for (let i = 0; i < n; i++) { const k = key(); o[k] = val(type(), depth + 1); } return o; }
        case 'type': case 'GlbC': { text(); return { class: key() }; }
        case 'tdta': case 'alis': case 'Pth ': { const n = u32(); need(n); p += n; return u.subarray(p - n, p); }
        case 'obj ': {
          const n = count(4), out = [];
          for (let i = 0; i < n; i++) {
            const f = type();
            if (f === 'prop') { text(); key(); out.push({ prop: key() }); } else if (f === 'Clss') { text(); out.push({ class: key() }); }
            else if (f === 'Enmr') { text(); key(); key(); out.push({ enum: key() }); } else if (f === 'rele') { text(); key(); out.push({ offset: u32() }); }
            else if (f === 'Idnt' || f === 'indx') out.push({ [f]: u32() }); else if (f === 'name') { text(); key(); out.push({ name: text() }); } else throw bad(`a settings block holds “${f}”, which is not known`, p - 4);
          }
          return out;
        }
        default: throw bad(`a settings block holds “${t}”, which is not known`, p - 4);
      }
    };
    const value = obj(0);
    return { value, end: p };
  }
  const num = (x, d = 0) => (typeof x === 'number' ? x : x && typeof x.value === 'number' ? x.value : d);
  const enu = x => (x && x.enum) || '';
  // a colour object -> [r, g, b] 0-255 (colours in other spaces by the plain formulas)
  function colour(c) {
    if (!c || typeof c !== 'object') return [0, 0, 0];
    const r = v => Math.round(clamp8(v));
    if (c.$class === 'RGBC' || 'Rd  ' in c) return [r(num(c['Rd  '])), r(num(c['Grn '] !== undefined ? c['Grn '] : c['Grn'])), r(num(c['Bl  ']))];
    if ('Cyn ' in c) { const k = 1 - num(c['Blck']) / 100; return ['Cyn ', 'Mgnt', 'Ylw '].map(x => r(255 * (1 - num(c[x]) / 100) * k)); }
    if (c.$class === 'Grsc' || 'Gry ' in c) { const g = r(255 * (1 - num(c['Gry ']) / 100)); return [g, g, g]; }
    if ('Strt' in c || c.$class === 'HSBC') {
      const h = ((num(c['H   ']) % 360) + 360) % 360 / 60, s = num(c.Strt) / 100, b = num(c.Brgh) / 100 * 255, f = h - Math.floor(h), q = [b, b * (1 - s * f), b * (1 - s), b * (1 - s * (1 - f))];
      return [[0, 3, 2], [1, 0, 2], [2, 0, 3], [2, 1, 0], [3, 2, 0], [0, 2, 1]][Math.floor(h) % 6].map(i => r(q[i]));
    }
    if ('Lmnc' in c) return labRgb(num(c.Lmnc), num(c['A   ']), num(c['B   ']));
    return [0, 0, 0];
  }

  /* ---------------- text engine data ---------------- */
  // << /Key value … >> with numbers, true / false, lists, strings in UTF-16 (their bytes ( ) \ escaped)
  function engineData(u) {
    let p = 0;
    const ws = () => { while (p < u.length && (u[p] <= 32)) p++; };
    const end = () => bad('a text block is not complete', p);
    const word = () => { const s = p; while (p < u.length && u[p] > 32 && !'/<>[]()'.includes(String.fromCharCode(u[p]))) p++; return latin(u, s, p - s); };
    const str = () => {
      const out = [];
      for (p++; ; p++) { if (p >= u.length) throw end(); if (u[p] === 0x5c) { p++; if (p >= u.length) throw end(); out.push(u[p]); } else if (u[p] === 0x29) break; else out.push(u[p]); }
      p++;
      if (out[0] === 0xfe && out[1] === 0xff) return utf16(out, 2, (out.length - 2) >> 1);
      return latin(out, 0, out.length);
    };
    const val = depth => {
      ws();
      if (p >= u.length || depth > 100) throw end();
      if (u[p] === 0x3c && u[p + 1] === 0x3c) {
        p += 2;
        const o = {};
        for (;;) {
          ws();
          if (p >= u.length) throw end();
          if (u[p] === 0x3e && u[p + 1] === 0x3e) { p += 2; return o; }
          if (u[p] !== 0x2f) throw bad('a text block is not as expected', p);
          p++;
          const k = word();
          o[k] = val(depth + 1);
        }
      }
      if (u[p] === 0x5b) { p++; const a = []; for (;;) { ws(); if (p >= u.length) throw end(); if (u[p] === 0x5d) { p++; return a; } a.push(val(depth + 1)); } }
      if (u[p] === 0x28) return str();
      if (u[p] === 0x2f) { p++; return '/' + word(); }
      const w = word();
      if (!w) throw bad('a text block is not as expected', p);
      return w === 'true' ? true : w === 'false' ? false : Number.isFinite(+w) ? +w : w;
    };
    return val(0);
  }

  /* ---------------- vector paths ---------------- */
  const PATH_OPS = { 0: 'exclude', 1: 'add', 2: 'subtract', 3: 'intersect', 65535: 'add' };
  // vmsk / vsms -> subpaths in px; each knot [x before, y before, x, y, x after, y after]
  function path(u, w, h, at = 0) {
    const v = view(u);
    if (u.length < at + 8) throw bad('a path is not complete');
    const flags = v.getUint32(at + 4), out = { invert: !!(flags & 1), disabled: !!(flags & 4), whole: false, subpaths: [] };
    const fx = o => v.getInt32(o) / 16777216;
    let cur = null;
    for (let p = at + 8; p + 26 <= u.length; p += 26) {
      const t = v.getUint16(p);
      if (t === 0 || t === 3) { const op = v.getUint16(p + 4); cur = { closed: t === 0, op: PATH_OPS[op] || 'add', same: op === 65535, pts: [], left: v.getUint16(p + 2) }; out.subpaths.push(cur); }
      else if (t === 1 || t === 2 || t === 4 || t === 5) { if (cur) cur.pts.push([fx(p + 6) * w, fx(p + 2) * h, fx(p + 14) * w, fx(p + 10) * h, fx(p + 22) * w, fx(p + 18) * h]); }
      else if (t === 8) out.whole = !!v.getUint16(p + 2);      // (1: the fill starts with everything)
    }
    for (const s of out.subpaths) delete s.left;
    out.subpaths = out.subpaths.filter(s => s.pts.length);
    return out;
  }

  /* ---------------- colour profiles ---------------- */
  // a profile's own numbers -> sRGB. { name, kind, toRgb(planes, n, out: Uint8ClampedArray RGBA) }, or null (unusable)
  const D50 = [0.9642, 1, 0.8249];
  const XYZ_RGB = [3.1338561, -1.6168667, -0.4906146, -0.9787684, 1.9161415, 0.0334540, 0.0719453, -0.2289914, 1.4052427];      // (D50 to linear sRGB, Bradford)
  const encode = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  const decode = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const ENC = new Uint8Array(4097);
  for (let i = 0; i <= 4096; i++) ENC[i] = Math.round(encode(i / 4096) * 255);
  const enc8 = c => ENC[c <= 0 ? 0 : c >= 1 ? 4096 : Math.round(c * 4096)];
  // (dark tones need finer steps than the table has)
  const encFine = c => (c < 0.02 ? Math.round(encode(c < 0 ? 0 : c) * 255) : enc8(c));
  const xyzRgb = (x, y, z) => [0, 3, 6].map(i => encFine(XYZ_RGB[i] * x + XYZ_RGB[i + 1] * y + XYZ_RGB[i + 2] * z));
  const finv = t => (t > 6 / 29 ? t * t * t : 3 * 36 / 841 * (t - 4 / 29));
  const labXyz = (L, a, b) => { const fy = (L + 16) / 116; return [D50[0] * finv(fy + a / 500), finv(fy), D50[2] * finv(fy - b / 200)]; };
  const labRgb = (L, a, b) => xyzRgb(...labXyz(L, a, b));
  function profile(u, mode) {
    if (!u || u.length < 132) return null;
    const v = view(u), n = v.getUint32(128), tags = {};
    if (latin(u, 36, 4) !== 'acsp' || n > 200 || 132 + n * 12 > u.length) return null;
    for (let i = 0; i < n; i++) { const o = 132 + i * 12, at = v.getUint32(o + 4), size = v.getUint32(o + 8); if (at + size <= u.length && size >= 8) tags[latin(u, o, 4)] = { at, size }; }
    const space = latin(u, 16, 4), pcs = latin(u, 20, 4);
    let name = '';
    if (tags.desc) { const t = tags.desc; name = latin(u, t.at, 4) === 'desc' ? latin(u, t.at + 12, Math.min(v.getUint32(t.at + 8), t.size - 12, 80)).replace(/\0.*$/s, '') : t.size > 28 ? utf16(u, t.at + v.getUint32(t.at + 24), Math.min(40, v.getUint32(t.at + 20) >> 1)).replace(/\0/g, '') : ''; }
    const trc = k => {
      const t = tags[k];
      if (!t) return null;
      const kind = latin(u, t.at, 4), out = new Float64Array(256);
      if (kind === 'curv') {
        const m = v.getUint32(t.at + 8);
        if (m * 2 + 12 > t.size) return null;
        for (let i = 0; i < 256; i++) {
          const x = i / 255;
          if (!m) out[i] = x;
          else if (m === 1) out[i] = Math.pow(x, v.getUint16(t.at + 12) / 256);
          else { const p = x * (m - 1), a = Math.floor(p), b = Math.min(m - 1, a + 1); out[i] = (v.getUint16(t.at + 12 + a * 2) * (1 - p + a) + v.getUint16(t.at + 12 + b * 2) * (p - a)) / 65535; }
        }
        return out;
      }
      if (kind === 'para') {
        const f = v.getUint16(t.at + 8), P = [];
        for (let i = 0; i < [1, 3, 4, 5, 7][f]; i++) P.push(v.getInt32(t.at + 12 + i * 4) / 65536);
        const [g, a = 1, b = 0, c = 0, d = 0, e = 0, ff = 0] = P;
        for (let i = 0; i < 256; i++) { const x = i / 255; out[i] = f === 0 ? Math.pow(x, g) : f === 1 ? (x >= -b / a ? Math.pow(a * x + b, g) : 0) : f === 2 ? (x >= -b / a ? Math.pow(a * x + b, g) + c : c) : f === 3 ? (x >= d ? Math.pow(a * x + b, g) : c * x) : (x >= d ? Math.pow(a * x + b, g) + e : c * x + ff); }
        return out;
      }
      return null;
    };
    const xyz = k => { const t = tags[k]; return t && t.size >= 20 ? [8, 12, 16].map(o => v.getInt32(t.at + o) / 65536) : null; };
    if (mode === 'RGB' && space === 'RGB ') {
      if (/sRGB/i.test(name)) return { name, kind: 'sRGB', toRgb: null };
      const T = ['rTRC', 'gTRC', 'bTRC'].map(trc), C = ['rXYZ', 'gXYZ', 'bXYZ'].map(xyz);
      if (T.some(x => !x) || C.some(x => !x)) return null;
      const M = [0, 3, 6].flatMap(i => C.map(c => XYZ_RGB[i] * c[0] + XYZ_RGB[i + 1] * c[1] + XYZ_RGB[i + 2] * c[2]));
      return { name, kind: 'matrix', toRgb(P, n2, out) {
        for (let i = 0, o = 0; i < n2; i++, o += 4) {
          const r = T[0][P[0][i]], g = T[1][P[1][i]], b = T[2][P[2][i]];
          out[o] = encFine(M[0] * r + M[1] * g + M[2] * b); out[o + 1] = encFine(M[3] * r + M[4] * g + M[5] * b); out[o + 2] = encFine(M[6] * r + M[7] * g + M[8] * b);
        }
      } };
    }
    if (mode === 'Gray' && space === 'GRAY') {
      const T = trc('kTRC');
      if (!T) return null;
      const t8 = Uint8Array.from(T, encFine);
      return { name, kind: 'gray', toRgb(P, n2, out) { for (let i = 0, o = 0; i < n2; i++, o += 4) out[o] = out[o + 1] = out[o + 2] = t8[P[0][i]]; } };
    }
    if (mode === 'CMYK' && space === 'CMYK') {
      const lut = table(u, tags.A2B1 || tags.A2B0, pcs);
      if (!lut) return null;
      // black point compensation, as Photoshop converts: the darkest the inks make becomes black
      const dark = lut([1, 1, 1, 1]), bp = Math.min(dark[1], 0.2), k = 1 / (1 - bp);
      const G = 17, grid = new Uint8Array(G ** 4 * 3);
      let o = 0;
      for (let c = 0; c < G; c++) for (let m = 0; m < G; m++) for (let y = 0; y < G; y++) for (let b = 0; b < G; b++) {
        const q = lut([c / 16, m / 16, y / 16, b / 16]), rgb = xyzRgb((q[0] - bp * D50[0]) * k, (q[1] - bp) * k, (q[2] - bp * D50[2]) * k);
        grid[o++] = rgb[0]; grid[o++] = rgb[1]; grid[o++] = rgb[2];
      }
      const S = [G * G * G * 3, G * G * 3, G * 3, 3];
      return { name, kind: 'table', toRgb(P, n2, out) {
        let lc = -1, lm = -1, ly = -1, lk = -1, R = 0, Gr = 0, B = 0;
        for (let i = 0, p = 0; i < n2; i++, p += 4) {
          const c = P[0][i], m = P[1][i], y = P[2][i], b = P[3][i];
          if (c !== lc || m !== lm || y !== ly || b !== lk) {
            lc = c; lm = m; ly = y; lk = b;
            const f = [(255 - c) / 255 * 16, (255 - m) / 255 * 16, (255 - y) / 255 * 16, (255 - b) / 255 * 16], a = f.map(x => Math.min(15, Math.floor(x))), w = f.map((x, j) => x - a[j]);
            const at = a[0] * S[0] + a[1] * S[1] + a[2] * S[2] + a[3] * S[3];
            R = Gr = B = 0;
            for (let j = 0; j < 16; j++) {
              const q = (j & 8 ? w[0] : 1 - w[0]) * (j & 4 ? w[1] : 1 - w[1]) * (j & 2 ? w[2] : 1 - w[2]) * (j & 1 ? w[3] : 1 - w[3]);
              if (!q) continue;
              const g = at + (j & 8 ? S[0] : 0) + (j & 4 ? S[1] : 0) + (j & 2 ? S[2] : 0) + (j & 1 ? 3 : 0);
              R += grid[g] * q; Gr += grid[g + 1] * q; B += grid[g + 2] * q;
            }
          }
          out[p] = R; out[p + 1] = Gr; out[p + 2] = B;
        }
      } };
    }
    return null;
  }
  // an mft1 / mft2 table (device -> PCS) as a function of device values 0..1 -> XYZ (D50), or null
  function table(u, t, pcs) {
    if (!t) return null;
    const v = view(u), kind = latin(u, t.at, 4), two = kind === 'mft2';
    if (kind !== 'mft1' && !two) return null;
    const nIn = u[t.at + 8], nOut = u[t.at + 9], g = u[t.at + 10];
    if (nIn !== 4 || nOut !== 3 || g < 2) return null;
    const inN = two ? v.getUint16(t.at + 48) : 256, outN = two ? v.getUint16(t.at + 50) : 256, w = two ? 2 : 1, at = t.at + (two ? 52 : 48), inAt = at, clut = inAt + nIn * inN * w, cells = g ** 4, outAt = clut + cells * 3 * w;
    if (inN < 2 || outN < 2 || outAt + nOut * outN * w > t.at + t.size || outAt + nOut * outN * w > u.length) return null;
    const get = two ? o => v.getUint16(o) / 65535 : o => u[o] / 255;
    const curve = (base, n, x) => { const p = Math.max(0, Math.min(1, x)) * (n - 1), a = Math.floor(p), b = Math.min(n - 1, a + 1); return get(base + a * w) * (1 - p + a) + get(base + b * w) * (p - a); };
    const S = [g * g * g, g * g, g, 1];
    return dev => {
      const f = dev.map((x, i) => curve(inAt + i * inN * w, inN, x) * (g - 1)), a = f.map(x => Math.min(g - 2, Math.floor(x))), q = f.map((x, i) => x - a[i]), base = a.reduce((s, x, i) => s + x * S[i], 0), sum = [0, 0, 0];
      for (let j = 0; j < 16; j++) {
        let k = 1, o = base;
        for (let i = 0; i < 4; i++) if (j >> (3 - i) & 1) { k *= q[i]; o += S[i]; } else k *= 1 - q[i];
        if (k) for (let c = 0; c < 3; c++) sum[c] += get(clut + (o * 3 + c) * w) * k;
      }
      const r = sum.map((x, c) => curve(outAt + c * outN * w, outN, x));
      if (pcs === 'XYZ ') return r.map(x => x * 65535 / 32768);
      return two ? labXyz(r[0] * 65535 / 652.8, r[1] * 65535 / 256 - 128, r[2] * 65535 / 256 - 128) : labXyz(r[0] * 100, r[1] * 255 - 128, r[2] * 255 - 128);
    };
  }

  /* ---------------- pixels ---------------- */
  async function inflate(u, want) {
    const out = new Uint8Array(want), rd = new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    let at = 0;
    try {
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        const n = Math.min(value.length, want - at);
        out.set(n === value.length ? value : value.subarray(0, n), at);
        at += n;
        if (at >= want) { rd.cancel().catch(() => {}); break; }
      }
    } catch (e) { if (at < want) throw bad('packed pixels that cannot be read'); }
    if (at < want) throw bad('packed pixels that are not complete');
    return out;
  }
  // PackBits rows into out (rowBytes each)
  function unpack(u, counts, at, rowBytes, out) {
    let p = at, o = 0;
    for (let y = 0; y < counts.length; y++) {
      const stop = p + counts[y], rowEnd = o + rowBytes;
      if (stop > u.length) throw bad('packed pixels that are not complete');
      while (p < stop && o < rowEnd) {
        const n = u[p++];
        if (n < 128) { const k = Math.min(n + 1, rowEnd - o, stop - p); out.set(u.subarray(p, p + k), o); p += n + 1; o += k; }
        else if (n > 128) { const k = Math.min(257 - n, rowEnd - o); out.fill(u[p], o, o + k); p++; o += k; }
      }
      p = stop; o = rowEnd;
    }
    return out;
  }
  // a plane's raw bytes in this depth -> 8-bit values, brought down by f each way. colour: 32-bit colour is linear light
  function to8(raw, w, h, depth, f, colour32, div16 = 257) {      // (16-bit patterns run 0..32768, everything else 0..65535)
    const W = Math.ceil(w / f), H = Math.ceil(h / f), out = new Uint8Array(W * H);
    let at;
    if (depth === 8) { if (f === 1) return raw.length === W * H ? raw : raw.slice(0, W * H); at = i => raw[i]; }
    else if (depth === 16) { const g = i => Math.min(255, Math.round((raw[i * 2] << 8 | raw[i * 2 + 1]) / div16)); at = g; }
    else { const v = view(raw); at = i => { const x = v.getFloat32(i * 4); return Math.round((x <= 0 ? 0 : x >= 1 ? 1 : colour32 ? encode(x) : x) * 255); }; }
    if (f === 1) { for (let i = 0; i < out.length; i++) out[i] = at(i); return out; }
    for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
      let s = 0, n = 0;
      for (let y = Y * f; y < Math.min(h, (Y + 1) * f); y++) for (let x = X * f; x < Math.min(w, (X + 1) * f); x++) { s += at(y * w + x); n++; }
      out[Y * W + X] = Math.round(s / n);
    }
    return out;
  }
  // w × h values of a channel stored at `at` (size bytes) -> Uint8Array, brought down by f
  async function plane(src, psb, depth, at, size, w, h, f, colour32) {
    const bpp = depth / 8, row = w * bpp, want = row * h;
    if (!want) return new Uint8Array(0);
    if (size < 2 || at + size > src.size || want > (size + 64) * 1200 || want > 4e9) throw bad('pixels that are not complete', at);
    const u = await src.read(at, size);
    if (u.length < size) throw bad('pixels that are not complete', at);
    const comp = u[0] << 8 | u[1];
    let raw;
    if (comp === 0) { if (size - 2 < want) throw bad('pixels that are not complete', at); raw = u.subarray(2, 2 + want); }
    else if (comp === 1) {
      const k = psb ? 4 : 2;
      if (2 + h * k > size) throw bad('pixels that are not complete', at);
      const v = view(u), counts = new Array(h);
      for (let y = 0; y < h; y++) counts[y] = psb ? v.getUint32(2 + y * 4) : v.getUint16(2 + y * 2);
      raw = unpack(u, counts, 2 + h * k, row, new Uint8Array(want));
    } else if (comp === 2 || comp === 3) {
      raw = await inflate(u.subarray(2), want);
      if (comp === 3) for (let y = 0; y < h; y++) {
        const a = y * row;
        if (depth === 8) for (let x = 1; x < w; x++) raw[a + x] = raw[a + x] + raw[a + x - 1];
        else if (depth === 16) for (let x = 1; x < w; x++) { const p = a + x * 2, s = (raw[p] << 8 | raw[p + 1]) + (raw[p - 2] << 8 | raw[p - 1]); raw[p] = s >> 8 & 255; raw[p + 1] = s & 255; }
        else {
          for (let x = 1; x < row; x++) raw[a + x] = raw[a + x] + raw[a + x - 1];
          const t = raw.slice(a, a + row);
          for (let x = 0; x < w; x++) for (let b = 0; b < 4; b++) raw[a + x * 4 + b] = t[b * w + x];
        }
      }
    } else throw bad(`pixels packed in a way that is not known (${comp})`, at);
    return to8(raw, w, h, depth, f, colour32);
  }
  // colour planes -> RGBA. alpha: Uint8Array or null
  function toRgba(mode, prof, P, n, alpha) {
    const out = new Uint8ClampedArray(n * 4);
    if (prof && prof.toRgb) prof.toRgb(P, n, out);
    else if (mode === 'RGB') for (let i = 0, o = 0; i < n; i++, o += 4) { out[o] = P[0][i]; out[o + 1] = P[1][i]; out[o + 2] = P[2][i]; }
    else if (mode === 'CMYK') for (let i = 0, o = 0; i < n; i++, o += 4) { const k = P[3][i] / 255; out[o] = P[0][i] * k; out[o + 1] = P[1][i] * k; out[o + 2] = P[2][i] * k; }
    else for (let i = 0, o = 0; i < n; i++, o += 4) out[o] = out[o + 1] = out[o + 2] = P[0][i];
    if (alpha) for (let i = 0; i < n; i++) out[i * 4 + 3] = alpha[i]; else for (let i = 3; i < out.length; i += 4) out[i] = 255;
    return out;
  }

  /* ---------------- the file ---------------- */
  async function open(src) {
    const c = new Cursor(src, 0);
    if (src.size < 26) throw new Error('That is not a Photoshop file');
    await c.fill(26);
    if (c.str(4) !== '8BPS') throw new Error('That is not a Photoshop file');
    const ver = c.u16();
    if (ver !== 1 && ver !== 2) throw bad('a version that is not known');
    const psb = ver === 2, doc = { psb, notes: [], links: new Map(), patterns: new Map(), layers: [], tree: [], guides: [], light: { angle: 120, altitude: 30 }, ppi: 72, icc: null, hasComposite: true };
    c.at += 6;
    doc.channels = c.u16(); doc.h = c.u32(); doc.w = c.u32(); doc.depth = c.u16();
    const modeN = c.u16();
    doc.mode = MODES[modeN] || 'mode ' + modeN;
    const side = psb ? 300000 : 30000;
    if (!doc.w || !doc.h || doc.w > side || doc.h > side || doc.channels < 1 || doc.channels > 56) throw bad('a size that makes no sense');
    if (![8, 16, 32].includes(doc.depth) || !PLANES[doc.mode]) throw new Error(`PSD: ${doc.mode} files with ${doc.depth} bits are not read`);
    if (doc.mode === 'Duotone') doc.mode = 'Gray';
    await c.fill(4); { const n = c.u32(); if (c.at + n > src.size) throw bad('the file is not complete', c.at); c.at += n; }
    await resources(src, c, doc);
    doc.prof = null;
    if (doc.icc) { try { doc.prof = profile(doc.icc, doc.mode); } catch (e) { doc.prof = null; } if (!doc.prof) doc.notes.push('its colour profile could not be used'); }
    if (doc.mode === 'CMYK') doc.notes.push(doc.prof ? `CMYK colours were converted with ${doc.prof.name || 'the file’s profile'}` : 'CMYK colours were converted without a profile');
    if (doc.depth !== 8) doc.notes.push(`${doc.depth}-bit colours were converted to 8-bit`);
    // layers and masks
    await c.fill(psb ? 8 : 4, 'the layers');
    const secLen = c.len(psb), secEnd = c.at + secLen;
    if (secEnd > src.size) throw bad('the layers are not complete', c.at);
    doc.compositeAt = secEnd;
    if (secLen) {
      await c.fill(psb ? 8 : 4, 'the layers');
      const n = c.len(psb), end = c.at + n;
      if (end > secEnd) throw bad('the layers are not complete', c.at);
      if (n) await layerInfo(src, c.at, end, doc);
      c.at = end;
      if (c.at + 4 <= secEnd) { await c.fill(4); const g = c.u32(); c.at = Math.min(secEnd, c.at + g); }
      await globalTags(src, c.at, secEnd, doc);
    }
    doc.tree = tree(doc);
    return methods(src, doc);
  }
  async function resources(src, c, doc) {
    await c.fill(4);
    const n = c.u32(), end = c.at + n;
    if (end > src.size) throw bad('the file is not complete', c.at);
    while (c.at + 12 <= end) {
      await c.fill(8);
      const sig = c.str(4);
      if (!/^(8BIM|MeSa|AgHg|PHUT|DCSR)$/.test(sig)) break;
      const id = c.u16(), nl = c.u8();
      c.at += nl + ((nl + 1) & 1);
      if (c.at + 4 > end) break;
      await c.fill(4);
      const size = c.u32(), at = c.at;
      if (at + size > end) break;
      if (id === 1005 && size >= 16) { await c.fill(4); doc.ppi = round3(c.u32() / 65536) || 72; }
      else if (id === 1037 && size >= 4) { await c.fill(4); doc.light.angle = c.i32(); }
      else if (id === 1049 && size >= 4) { await c.fill(4); doc.light.altitude = c.i32(); }
      else if (id === 1039 && size < 32e6) doc.icc = (await src.read(at, size)).slice();
      else if (id === 1057 && size >= 5) { await c.fill(5); c.u32(); doc.hasComposite = !!c.u8(); }
      else if (id === 1032 && size >= 16) {
        const u = await src.read(at, Math.min(size, 16 + 5 * 2000)), v = view(u), k = Math.min(v.getUint32(12), Math.floor((u.length - 16) / 5));
        for (let i = 0; i < k; i++) doc.guides.push({ axis: u[16 + i * 5 + 4] ? 'y' : 'x', at: v.getInt32(16 + i * 5) / 32 });
      }
      c.at = at + size + (size & 1);
    }
    c.at = end;
  }
  async function layerInfo(src, at, end, doc) {
    const c = new Cursor(src, at, end);
    await c.fill(2, 'the layers');
    const count = Math.abs(c.i16());
    if (count * 34 > end - at) throw bad('a number of layers that makes no sense', at);
    const recs = [];
    for (let i = 0; i < count; i++) {
      await c.fill(18, 'a layer');
      const L = { t: c.i32(), l: c.i32(), b: c.i32(), r: c.i32(), channels: [], tags: {}, name: '', id: 0, fill: 255, locked: { transparency: false, pixels: false, position: false, all: false }, label: 0, mask: null, section: 0, groupBlend: 'pass', ranges: null };
      const nc = c.u16();
      if (nc > 64) throw bad('a layer with more channels than there can be', c.at);
      await c.fill(nc * (doc.psb ? 10 : 6) + 16, 'a layer');
      for (let k = 0; k < nc; k++) L.channels.push({ id: c.i16(), at: 0, size: c.len(doc.psb) });
      const sig = c.str(4);
      if (sig !== '8BIM' && sig !== '8B64') throw bad('a layer is not where it should be', c.at - 4);
      L.blend = c.str(4); L.opacity = c.u8(); L.clip = c.u8() === 1; L.flags = c.u8(); c.u8();
      L.visible = !(L.flags & 2);
      const extra = c.u32(), stop = c.at + extra;
      if (stop > end) throw bad('a layer is not complete', c.at);
      // mask
      await c.fill(4, 'a layer');
      const ml = c.u32(), mEnd = c.at + ml;
      if (mEnd > stop) throw bad('a layer is not complete', c.at);
      if (ml >= 18) {
        await c.fill(Math.min(ml, 80), 'a layer mask');
        const M = { t: c.i32(), l: c.i32(), b: c.i32(), r: c.i32(), outside: c.u8() }, fl = c.u8();
        M.off = !!(fl & 2); M.relative = !!(fl & 1); M.fromVector = !!(fl & 8); M.density = 255; M.feather = 0; M.vectorDensity = 255; M.vectorFeather = 0;
        if (ml >= 36 && mEnd - c.at >= 18) { const rf = c.u8(), bg = c.u8(); M.real = { outside: bg, t: c.i32(), l: c.i32(), b: c.i32(), r: c.i32(), off: !!(rf & 2) }; }
        if (fl & 16 && mEnd - c.at >= 1) {
          const p = c.u8(), left = () => mEnd - c.at;
          if (p & 1 && left() >= 1) M.density = c.u8();
          if (p & 2 && left() >= 8) M.feather = c.f64();
          if (p & 4 && left() >= 1) M.vectorDensity = c.u8();
          if (p & 8 && left() >= 8) M.vectorFeather = c.f64();
        }
        L.mask = M;
      }
      c.at = mEnd;
      await c.fill(4, 'a layer');
      const rl = c.u32();
      if (c.at + rl > stop) throw bad('a layer is not complete', c.at);
      if (rl && rl <= 4096) { await c.fill(rl); L.ranges = c.buf.slice(c.o, c.o + rl); }
      c.at += rl;
      await c.fill(1, 'a layer');
      const nl = c.u8();
      await c.fill(Math.min(nl, stop - c.at), 'a layer');
      L.name = c.str(Math.min(nl, stop - c.at));
      c.at += (4 - (nl + 1) % 4) % 4;
      while (c.at + 12 <= stop) {
        await c.fill(doc.psb ? 16 : 12);
        const s2 = c.str(4);
        if (s2 !== '8BIM' && s2 !== '8B64') break;
        const key = c.str(4), size = doc.psb && LONG_TAGS.has(key) ? c.u64() : c.u32(), ta = c.at;
        if (ta + size > stop) break;
        L.tags[key] = { at: ta, size };
        if (key === 'luni' && size >= 4) { await c.fill(Math.min(size, 4 + 2 * 1024)); const n = Math.min(c.u32(), (Math.min(size, 4 + 2 * 1024) - 4) >> 1); L.name = utf16(c.buf, c.o, n).replace(/\0+$/, ''); }
        else if (key === 'lyid' && size >= 4) { await c.fill(4); L.id = c.u32(); }
        else if (key === 'iOpa' && size >= 1) { await c.fill(1); L.fill = c.u8(); }
        else if (key === 'lspf' && size >= 4) { await c.fill(4); const b = c.u32(); L.locked = { transparency: !!(b & 1), pixels: !!(b & 2), position: !!(b & 4), all: b >>> 31 === 1 || (b & 7) === 7 }; }
        else if (key === 'lclr' && size >= 2) { await c.fill(2); L.label = c.u16(); }
        else if ((key === 'lsct' || key === 'lsdk') && size >= 4) { await c.fill(Math.min(size, 12)); L.section = c.u32(); if (size >= 12) { c.str(4); L.groupBlend = c.str(4); } }
        c.at = ta + size;
      }
      c.at = stop;
      recs.push(L);
    }
    // the channels' pixels follow, layer by layer
    let at2 = c.at;
    for (const L of recs) for (const k of L.channels) { k.at = at2; at2 += k.size; }
    if (at2 > src.size) throw bad('the layers’ pixels are not complete', c.at);
    doc.layers = recs;
  }
  async function globalTags(src, at, end, doc) {
    const c = new Cursor(src, at, end), seen = new Set();
    while (c.at + 12 <= end) {
      await c.fill(Math.min(doc.psb ? 16 : 12, end - c.at));
      const sig = c.str(4);
      if (sig !== '8BIM' && sig !== '8B64') { c.at -= 3; continue; }      // (blocks are padded: the next one is a little on)
      const key = c.str(4), size = doc.psb && LONG_TAGS.has(key) ? (await c.fill(8), c.u64()) : c.u32(), ta = c.at;
      if (ta + size > end) break;
      seen.add(key);
      if ((key === 'Lr16' || key === 'Lr32' || key === 'Layr') && !doc.layers.length && size) await layerInfo(src, ta, ta + size, doc);
      else if (/^lnk[23DE]$/.test(key)) await links(src, ta, ta + size, doc).catch(() => doc.notes.push('some embedded files could not be read'));
      else if (/^Pat[t23]$/.test(key)) await patternList(src, ta, ta + size, doc).catch(() => doc.notes.push('some patterns could not be read'));
      c.at = ta + size + (4 - size % 4) % 4;
    }
    doc.globals = [...seen];
  }
  async function links(src, at, end, doc) {
    const c = new Cursor(src, at, end);
    while (c.at + 8 <= end) {
      await c.fill(8);
      const n = c.u64(), a = c.at, stop = a + n;
      if (!n || stop > end) break;
      await c.fill(Math.min(n, 4096));
      const kind = c.str(4), ver = c.u32(), ul = c.u8(), id = c.str(ul), nn = c.u32();
      if (nn > 1000) break;
      const name = utf16(c.buf, c.o, nn).replace(/\0+$/, ''); c.at += nn * 2;
      const type = c.str(4); c.str(4);
      const size = c.u64(), has = c.u8();
      if (has) { const u = await src.read(c.at, Math.min(stop - c.at, 400000)); const d = descriptor(u, 4); c.at += d.end; }
      if (kind === 'liFD' && c.at + size <= stop) doc.links.set(id, { id, name, type, at: c.at, size, ver });
      else doc.links.set(id, { id, name, type, at: 0, size: 0, outside: true });
      c.at = stop + (4 - n % 4) % 4;
    }
  }
  async function patternList(src, at, end, doc) {
    const c = new Cursor(src, at, end);
    while (c.at + 4 <= end) {
      await c.fill(4);
      const n = c.u32(), a = c.at, stop = a + n;
      if (!n || stop > end) break;
      await c.fill(Math.min(n, 2048));
      c.u32(); const mode = c.u32(), h = c.u16(), w = c.u16(), nn = c.u32();
      if (nn > 500) break;
      const name = utf16(c.buf, c.o, nn).replace(/\0+$/, ''); c.at += nn * 2;
      const il = c.u8(), id = c.str(il);
      doc.patterns.set(id, { id, name, mode: MODES[mode], w, h, at: c.at, end: stop });
      c.at = stop + (4 - n % 4) % 4;
    }
  }
  // records are stored bottom first, a group as its closing record, its layers, then the group itself
  function tree(doc) {
    const root = [], stack = [root];
    let lost = 0;
    for (const L of doc.layers) {
      if (L.section === 3) { stack.push([]); continue; }
      if (L.section === 1 || L.section === 2) {
        let kids = [];
        if (stack.length > 1) kids = stack.pop(); else lost++;
        stack[stack.length - 1].push({ layer: L, children: kids });
      } else stack[stack.length - 1].push({ layer: L });
    }
    while (stack.length > 1) { const k = stack.pop(); stack[stack.length - 1].push(...k); lost++; }      // (a group that never opens: its layers stay)
    if (lost) doc.notes.push('a group was not complete: its layers were kept outside it');
    return root;
  }

  /* ---------------- what can be asked of an open file ---------------- */
  function methods(src, doc) {
    const nc = PLANES[doc.mode];
    const tag = async (L, key) => { const t = L.tags[key]; if (!t) return null; if (t.size > 64e6 || t.at + t.size > src.size) throw bad(`the block ${key} is not complete`, t.at); return src.read(t.at, t.size); };
    // a descriptor after its version number(s)
    const desc = async (L, key, skip) => { const u = await tag(L, key); return u && u.length > skip ? descriptor(u, skip).value : null; };
    doc.tag = tag;
    doc.pixels = async (L, o = {}) => {
      const w = L.r - L.l, h = L.b - L.t;
      if (w <= 0 || h <= 0 || !L.channels.some(k => k.id === 0)) return null;
      if (w > 300000 || h > 300000) throw bad('a layer with a size that makes no sense');
      let f = 1;
      while (w / f > (o.side || 16384) || h / f > (o.side || 16384) || (w / f) * (h / f) > (o.max || 100e6)) f++;
      const get = id => { const k = L.channels.find(x => x.id === id); return k && k.size > 2 ? plane(src, doc.psb, doc.depth, k.at, k.size, w, h, f, id >= 0) : null; };
      const W = Math.ceil(w / f), H = Math.ceil(h / f), P = [];
      for (let i = 0; i < nc; i++) { const p = await get(i); if (!p) return null; P.push(p); }
      const a = await get(-1);
      return { l: L.l, t: L.t, w: W, h: H, scale: f, rgba: toRgba(doc.mode, doc.prof, P, W * H, a) };
    };
    // the layer's own mask (with a vector mask beside it, the painted one)
    // (painted: only what was painted, for a layer whose vector mask is in its pixels already. Beside a vector mask Photoshop
    // keeps both: -3 what was painted, -2 the two together)
    doc.maskPixels = async (L, o = {}) => {
      const M = L.mask;
      if (!M) return null;
      const real = o.painted && M.real ? L.channels.find(k => k.id === -3) : null, k = real || L.channels.find(x => x.id === -2);
      if (!k) return null;
      const R = real ? M.real : M, w = R.r - R.l, h = R.b - R.t, out = { l: R.l, t: R.t, w: Math.max(0, w), h: Math.max(0, h), dw: Math.max(0, w), dh: Math.max(0, h), outside: R.outside, data: new Uint8Array(0) };
      if (w > 0 && h > 0) {
        if (w > 300000 || h > 300000) throw bad('a mask with a size that makes no sense');
        let f = 1;
        while (w / f > (o.side || 16384) || h / f > (o.side || 16384) || (w / f) * (h / f) > (o.max || 64e6)) f++;
        out.data = await plane(src, doc.psb, doc.depth, k.at, k.size, w, h, f, false);
        out.w = Math.ceil(w / f); out.h = Math.ceil(h / f);
      }
      return out;
    };
    doc.composite = async (side = 1024, max = 100e6) => {
      const { w, h, depth, psb } = doc, bpp = depth / 8, row = w * bpp;
      let f = Math.max(1, Math.ceil(Math.max(w, h) / side));
      while ((w / f) * (h / f) > max) f++;
      const W = Math.ceil(w / f), H = Math.ceil(h / f);      // (by a whole factor: every point an even average)
      const c = new Cursor(src, doc.compositeAt);
      await c.fill(2, 'the merged picture');
      const comp = c.u16(), sums = [], X = new Int32Array(w);
      for (let x = 0; x < w; x++) X[x] = Math.floor(x / f);
      if (comp > 1) throw bad('a merged picture packed in a way that is not known');
      let at = c.at, counts = null;
      if (comp === 1) { const n = h * doc.channels, kb = psb ? 4 : 2; const u = await src.read(at, n * kb); if (u.length < n * kb) throw bad('the merged picture is not complete'); const v = view(u); counts = new Uint32Array(n); for (let i = 0; i < n; i++) counts[i] = psb ? v.getUint32(i * 4) : v.getUint16(i * 2); at += n * kb; }
      // (the colour is already laid on white where the document is see-through)
      for (let p = 0; p < nc; p++) {
        const out = new Uint8Array(W * H), S = new Float64Array(W), N = new Float64Array(W);
        let Y = 0;
        const flush = () => { for (let x = 0, a = Y * W; x < W; x++) { out[a + x] = Math.round(S[x] / (N[x] || 1)); S[x] = N[x] = 0; } };
        for (let y0 = 0; y0 < h; y0 += 64) {
          const rows = Math.min(64, h - y0);
          let raw;
          if (comp === 0) { raw = await src.read(at + (p * h + y0) * row, rows * row); if (raw.length < rows * row) throw bad('the merged picture is not complete'); }
          else {
            const cs = Array.from(counts.subarray(p * h + y0, p * h + y0 + rows)), n = cs.reduce((a, b) => a + b, 0), u = await src.read(at, n);
            if (u.length < n) throw bad('the merged picture is not complete');
            raw = unpack(u, cs, 0, row, new Uint8Array(rows * row)); at += n;
          }
          const v8 = to8(raw, w, rows, depth, 1, true);
          if (f === 1) { out.set(v8.subarray(0, w * rows), y0 * w); continue; }
          for (let y = 0; y < rows; y++) {
            const q = Math.floor((y0 + y) / f), a = y * w;
            if (q !== Y) { flush(); Y = q; }
            for (let x = 0; x < w; x++) { S[X[x]] += v8[a + x]; N[X[x]]++; }
          }
        }
        if (f > 1) flush();
        sums.push(out);
      }
      return { w: W, h: H, scale: f, rgba: toRgba(doc.mode, doc.prof, sums, W * H, null) };
    };
    doc.linkBytes = async id => { const k = doc.links.get(id); if (!k || k.outside) return null; if (k.at + k.size > src.size) throw bad('an embedded file is not complete', k.at); return src.read(k.at, k.size); };
    doc.pattern = async id => {
      const p = doc.patterns.get(id);
      if (!p || !p.w || !p.h || p.w * p.h > 64e6) return null;
      const c = new Cursor(src, p.at, p.end), P = [];
      await c.fill(28);
      c.u32(); c.u32(); c.at += 16;
      const slots = c.u32() + 2;
      let alpha = null;
      for (let i = 0; i < Math.min(slots, 60) && c.at + 8 <= p.end; i++) {
        await c.fill(8);
        const on = c.u32(), n = c.u32(), a = c.at;
        if (!on || !n) { if (on) c.at = a + n; else c.at = a - 4; continue; }
        await c.fill(Math.min(n, 23));
        c.u32(); c.at += 16; const depth = c.u16(), comp = c.u8(), at = c.at, size = n - 23;
        if (size < 0 || at + size > p.end) break;
        const row = p.w * depth / 8;
        let raw;
        if (comp === 0) raw = await src.read(at, row * p.h);
        else { const u = await src.read(at, size), v = view(u), cs = []; for (let y = 0; y < p.h; y++) cs.push(v.getUint16(y * 2)); raw = unpack(u, cs, p.h * 2, row, new Uint8Array(row * p.h)); }
        if (raw.length >= row * p.h) { const v8 = to8(raw, p.w, p.h, depth, 1, false, 128.5); if (i < (PLANES[p.mode] || 3)) P.push(v8); else alpha = v8; }
        c.at = a + n;
      }
      if (P.length < (PLANES[p.mode] || 3)) return null;
      return { w: p.w, h: p.h, rgba: toRgba(p.mode || 'RGB', p.mode === doc.mode ? doc.prof : null, P, p.w * p.h, alpha) };
    };
    const READ = {
      fx: async L => {
        const key = ['lmfx', 'lfxs', 'lfx2'].find(k => L.tags[k]);
        if (!key) return null;
        const d = await desc(L, key, 8), list = [];
        const MULTI = { dropShadowMulti: 'DrSh', innerShadowMulti: 'IrSh', solidFillMulti: 'SoFi', gradientFillMulti: 'GrFl', frameFXMulti: 'FrFX' }, has = new Set();
        for (const k in MULTI) if (Array.isArray(d[k]) && d[k].length) { has.add(MULTI[k]); for (const v of d[k]) list.push({ key: MULTI[k], on: v.enab !== false, v }); }
        for (const k of ['DrSh', 'IrSh', 'OrGl', 'IrGl', 'ebbl', 'ChFX', 'SoFi', 'GrFl', 'patternFill', 'FrFX']) if (d[k] && typeof d[k] === 'object' && !has.has(k)) list.push({ key: k, on: d[k].enab !== false, v: d[k] });
        return { on: d.masterFXSwitch !== false, scale: num(d['Scl '], 100) / 100, list };
      },
      adjust: L => adjustment(L, tag),
      fill: async L => {
        const s = await desc(L, 'SoCo', 4); if (s) return paint({ ...s, $class: 'solidColorLayer' });
        const g = await desc(L, 'GdFl', 4); if (g) return paint({ ...g, $class: 'gradientLayer' });
        const p = await desc(L, 'PtFl', 4); if (p) return paint({ ...p, $class: 'patternLayer' });
        const v = await tag(L, 'vscg'); if (v && v.length > 12) return paint({ ...descriptor(v, 8).value, $class: { SoCo: 'solidColorLayer', GdFl: 'gradientLayer', PtFl: 'patternLayer' }[latin(v, 0, 4)] });
        return null;
      },
      stroke: async L => {
        const d = await desc(L, 'vstk', 4);
        if (!d) return null;
        const dash = Array.isArray(d.strokeStyleLineDashSet) ? d.strokeStyleLineDashSet.map(x => num(x)) : [];
        return { on: !!d.strokeEnabled, fill: d.fillEnabled !== false, width: num(d.strokeStyleLineWidth, 1), align: { strokeStyleAlignInside: 'inside', strokeStyleAlignOutside: 'outside' }[enu(d.strokeStyleLineAlignment)] || 'center',
          cap: { strokeStyleRoundCap: 'round', strokeStyleSquareCap: 'square' }[enu(d.strokeStyleLineCapType)] || 'butt', join: { strokeStyleRoundJoin: 'round', strokeStyleBevelJoin: 'bevel' }[enu(d.strokeStyleLineJoinType)] || 'miter',
          miter: num(d.strokeStyleMiterLimit, 100), dash, dashOffset: num(d.strokeStyleLineDashOffset), opacity: num(d.strokeStyleOpacity, 100) / 100, blend: enu(d.strokeStyleBlendMode), paint: paint(d.strokeStyleContent) };
      },
      path: async L => { const u = await tag(L, 'vmsk') || await tag(L, 'vsms'); if (!u) return null;
        const out = path(u, doc.w, doc.h);
        // what it was drawn as: { type: 1 rectangle, 2 rounded, 5 ellipse, radii: [top left, top right, bottom right, bottom left] }
        try {
          const o = await desc(L, 'vogk', 8), r = k => k.keyOriginRRectRadii;
          if (o && Array.isArray(o.keyDescriptorList)) out.origin = o.keyDescriptorList.map(k => ({ type: num(k.keyOriginType), radii: r(k) ? ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map(n => num(r(k)[n])) : null }));
        } catch (e) { /* not readable: the path alone */ }
        return out; },
      artboard: async L => {
        const d = await desc(L, 'artb', 4) || await desc(L, 'artd', 4);
        if (!d || !d.artboardRect) return null;
        const r = d.artboardRect, x = num(r.Left), y = num(r['Top ']);
        return { x, y, w: num(r.Rght) - x, h: num(r.Btom) - y, background: ['white', 'white', 'black', 'transparent', 'color'][num(d.artboardBackgroundType, 1)] || 'white', color: colour(d['Clr ']) };
      },
      smart: async L => {
        const key = ['SoLd', 'SoLE'].find(k => L.tags[k]);
        if (!key) return null;
        const d = await desc(L, key, 12);
        const q = Array.isArray(d.Trnf) && d.Trnf.length === 8 ? d.Trnf.map(x => num(x)) : null, w = d.warp && enu(d.warp.warpStyle);
        const mesh = d.warp && d.warp.customEnvelopeWarp && d.warp.customEnvelopeWarp.meshPoints;
        // (the grid is in its own box: laid over 0..w, 0..h)
        const bd = d.warp && d.warp.bounds, W = d['Sz  '] ? num(d['Sz  '].Wdth) : 0, H = d['Sz  '] ? num(d['Sz  '].Hght) : 0, L0 = bd ? num(bd.Left) : 0, T0 = bd ? num(bd['Top ']) : 0, bw = bd ? num(bd.Rght) - L0 : W, bh = bd ? num(bd.Btom) - T0 : H, list = (v, a, n, to) => Array.from(v && (v.values || v) || [], x => (num(x) - a) / (n || 1) * to);
        return { id: String(d.Idnt || ''), quad: q, w: d['Sz  '] ? num(d['Sz  '].Wdth) : 0, h: d['Sz  '] ? num(d['Sz  '].Hght) : 0, warp: w && w !== 'warpNone' ? w : null,
          mesh: mesh && mesh.Hrzn && mesh.Vrtc ? { x: list(mesh.Hrzn, L0, bw, W), y: list(mesh.Vrtc, T0, bh, H) } : null, filters: d.filterFX && d.filterFX.filterFXList ? d.filterFX.filterFXList.length : 0 };
      },
      text: L => text(L, tag),
    };
    doc.read = async (L, what) => READ[what](L);
    return doc;
  }
  // a fill: solid, gradient, pattern
  function paint(d) {
    if (!d || typeof d !== 'object') return null;
    if (d.$class === 'solidColorLayer' || d['Clr ']) return { kind: 'solid', color: colour(d['Clr ']) };
    if (d.$class === 'gradientLayer' || d.Grad) return { kind: 'gradient', ...gradient(d) };
    if (d.$class === 'patternLayer' || d.Ptrn) return { kind: 'pattern', id: d.Ptrn ? String(d.Ptrn.Idnt || '') : '', scale: num(d['Scl '], 100) / 100, angle: num(d.Angl), x: d.phase ? num(d.phase.Hrzn) : 0, y: d.phase ? num(d.phase.Vrtc) : 0, align: d.Algn !== false };
    return null;
  }
  function gradient(d) {
    const g = d.Grad || {}, at = s => num(s.Lctn) / 4096, stops = (Array.isArray(g.Clrs) ? g.Clrs : []).map(s => ({ at: at(s), mid: num(s.Mdpn, 50) / 100, color: colour(s['Clr ']), kind: enu(s.Type) })), alpha = (Array.isArray(g.Trns) ? g.Trns : []).map(s => ({ at: at(s), mid: num(s.Mdpn, 50) / 100, opacity: num(s.Opct, 100) / 100 }));
    return { style: { Lnr: 'linear', 'Lnr ': 'linear', Rdl: 'radial', 'Rdl ': 'radial', Angl: 'angle', Rflc: 'reflected', Dmnd: 'diamond', shapeburst: 'shapeburst' }[enu(d.Type)] || 'linear', angle: num(d.Angl, 90), scale: num(d['Scl '], 100) / 100, reverse: !!d.Rvrs, align: d.Algn !== false, dither: !!d.Dthr, method: { Smoo: 'smooth', Perc: 'perceptual', 'Lnr ': 'linear' }[enu(d.gradientsInterpolationMethod)] || 'classic',
      x: d.Ofst ? num(d.Ofst.Hrzn) / 100 : 0, y: d.Ofst ? num(d.Ofst.Vrtc) / 100 : 0, noise: enu(g.GrdF) === 'ClNs', stops, alpha };
  }
  async function adjustment(L, tag) {
    const has = k => !!L.tags[k], get = async k => { const u = await tag(L, k); return u && u.length ? [u, view(u)] : [new Uint8Array(0), null]; };
    const need = (u, n) => { if (u.length < n) throw bad('an adjustment is not complete'); };
    const d = async (k, at = 4) => { const [u] = await get(k); need(u, at + 8); return descriptor(u, at).value; };
    if (has('levl')) {
      const [u, v] = await get('levl'); need(u, 12);
      const ch = [];
      for (let i = 0; i < 29 && 2 + i * 10 + 10 <= u.length; i++) { const o = 2 + i * 10; ch.push({ inBlack: v.getUint16(o), inWhite: v.getUint16(o + 2), outBlack: v.getUint16(o + 4), outWhite: v.getUint16(o + 6), gamma: v.getUint16(o + 8) / 100 }); }
      return { type: 'levels', ch };
    }
    if (has('curv')) {
      const [u, v] = await get('curv'); need(u, 7);
      const isMap = u[0] === 1, ch = [], bits = v.getUint32(3);
      let p = 7;
      const points = () => { need(u, p + 2); const n = v.getUint16(p); p += 2; need(u, p + n * 4); const out = []; for (let i = 0; i < n; i++, p += 4) out.push([v.getUint16(p + 2), v.getUint16(p)]); return out; };
      const map = () => { need(u, p + 256); const out = []; for (let i = 0; i < 256; i += 15) out.push([i, u[p + i]]); p += 256; return out; };
      const extra = latin(u, 0, u.length).indexOf('Crv ');
      for (let i = 0; i < 32 && bits; i++) if (bits >>> i & 1) { ch[i] = isMap ? map() : points(); if (p >= u.length) break; }
      if (extra > 0 && extra + 10 <= u.length) {      // (newer files repeat them here, by channel)
        p = extra + 6; const n = v.getUint32(p); p += 4;
        if (n < 60) for (let i = 0; i < n && p + 2 <= u.length; i++) { const c = v.getUint16(p); p += 2; ch[c] = isMap ? map() : points(); }
      }
      return { type: 'curves', ch: Array.from(ch, x => x || [[0, 0], [255, 255]]) };
    }
    if (has('hue2')) {
      const [u, v] = await get('hue2'); need(u, 16);
      let ranges = false;
      for (let i = 0; i < 6 && 16 + i * 14 + 14 <= u.length; i++) for (let k = 4; k < 7; k++) if (v.getInt16(16 + i * 14 + k * 2)) ranges = true;
      const col = !!u[2], o = col ? 4 : 10;
      return { type: 'hue', colorize: col, hue: v.getInt16(o), saturation: v.getInt16(o + 2), lightness: v.getInt16(o + 4), ranges };
    }
    if (has('brit') || has('CgEd')) {
      let a = { type: 'brightness', brightness: 0, contrast: 0, legacy: true };
      if (has('brit')) { const [u, v] = await get('brit'); if (u.length >= 4) a = { ...a, brightness: v.getInt16(0), contrast: v.getInt16(2) }; }
      if (has('CgEd')) { const x = await d('CgEd'); if ('Brgh' in x) a = { ...a, brightness: num(x.Brgh), contrast: num(x.Cntr), legacy: !!x.useLegacy }; }
      return a;
    }
    if (has('nvrt')) return { type: 'invert' };
    if (has('post')) { const [u, v] = await get('post'); need(u, 2); return { type: 'posterize', levels: v.getUint16(0) }; }
    if (has('thrs')) { const [u, v] = await get('thrs'); need(u, 2); return { type: 'threshold', level: v.getUint16(0) }; }
    if (has('expA')) { const [u, v] = await get('expA'); need(u, 14); return { type: 'exposure', exposure: v.getFloat32(2), offset: v.getFloat32(6), gamma: v.getFloat32(10) }; }
    if (has('vibA')) { const x = await d('vibA'); return { type: 'vibrance', vibrance: num(x.vibrance), saturation: num(x.Strt) }; }
    if (has('blnc')) { const [u, v] = await get('blnc'); need(u, 18); const t = i => [0, 2, 4].map(k => v.getInt16(i * 6 + k)); return { type: 'balance', shadows: t(0), midtones: t(1), highlights: t(2), preserve: !!u[18] }; }
    if (has('blwh')) { const x = await d('blwh'); return { type: 'blackwhite', red: num(x['Rd  ']), yellow: num(x.Yllw), green: num(x['Grn ']), cyan: num(x['Cyn ']), blue: num(x['Bl  ']), magenta: num(x.Mgnt), tint: x.useTint ? colour(x.tintColor) : null }; }
    if (has('mixr')) { const [u, v] = await get('mixr'); need(u, 44); const row = i => [0, 1, 2, 3, 4].map(k => v.getInt16(4 + i * 10 + k * 2)); return { type: 'mixer', mono: !!v.getUint16(2), rows: [row(0), row(1), row(2), row(3)] }; }
    if (has('selc')) { const [u, v] = await get('selc'); need(u, 84); return { type: 'selective', relative: v.getUint16(2) === 0, rows: Array.from({ length: 9 }, (_, i) => [0, 1, 2, 3].map(k => v.getInt16(12 + i * 8 + k * 2))) }; }
    for (const [k, name] of [['phfl', 'Photo Filter'], ['grdm', 'Gradient Map'], ['clrL', 'Color Lookup']]) if (has(k)) return { type: 'unknown', name };
    return null;
  }
  // a text layer: its words, styles in runs, paragraphs, box or point, transform
  async function text(L, tag) {
    const u = await tag(L, 'TySh');
    if (!u) return null;
    const v = view(u);
    if (u.length < 60) throw bad('a text layer is not complete');
    const m = [0, 1, 2, 3, 4, 5].map(i => v.getFloat64(2 + i * 8)), D = descriptor(u, 56), d = D.value;
    let warp = null;
    try { const w = descriptor(u, D.end + 6).value, s = enu(w.warpStyle); if (s && s !== 'warpNone') warp = { style: s, value: num(w.warpValue), h: num(w.warpPerspective), v: num(w.warpPerspectiveOther), vertical: enu(w.warpRotate) === 'Vrtc' }; } catch (e) { /* no warp */ }
    const out = { text: String(d['Txt '] || '').replace(/\r$/, ''), m, warp, box: null, vertical: enu(d.Ornt) === 'Vrtc', runs: [], paragraphs: [], fonts: [] };
    if (!d.EngineData) return out;
    const e = engineData(d.EngineData), ed = e.EngineDict || {}, rd = e.ResourceDict || e.DocumentResources || {}, pick = (o, ...k) => k.reduce((x, y) => (x && typeof x === 'object' ? x[y] : undefined), o);
    const fonts = (rd.FontSet || []).map(f => String(f.Name || ''));
    const words = String(pick(ed, 'Editor', 'Text') || out.text);
    out.text = words.replace(/\r$/, '');
    const sheets = rd.StyleSheetSet || [], base = pick(sheets[rd.TheNormalStyleSheet || 0], 'StyleSheetData') || {};
    const paints = f => { const x = f && f.Values, t = f && f.Type; if (!Array.isArray(x)) return null; const r = y => Math.round(clamp8(y * 255)); return t === 2 && x.length >= 5 ? [1, 2, 3].map(i => r((1 - x[i]) * (1 - x[4]))) : t === 0 ? [r(x[1]), r(x[1]), r(x[1])] : [r(x[1]), r(x[2]), r(x[3])]; };
    let at = 0;
    const lens = pick(ed, 'StyleRun', 'RunLengthArray') || [];
    (pick(ed, 'StyleRun', 'RunArray') || []).forEach((r, i) => {
      const s = { ...base, ...(pick(r, 'StyleSheet', 'StyleSheetData') || {}) }, n = lens[i] || 0, run = { from: at, to: Math.min(at + n, out.text.length) };
      at += n;
      if (run.from >= out.text.length && out.text.length) return;
      Object.assign(run, { font: fonts[s.Font || 0] || '', size: s.FontSize || 12, tracking: s.Tracking || 0, leading: s.AutoLeading === false || (s.Leading && s.AutoLeading !== true) ? s.Leading : null, color: paints(s.FillColor) || [0, 0, 0], caps: s.FontCaps === 2 ? 'all' : s.FontCaps === 1 ? 'small' : null, bold: !!s.FauxBold, italic: !!s.FauxItalic,
        underline: !!s.Underline, strike: !!s.Strikethrough, baseline: s.BaselineShift || 0, script: s.FontBaseline === 1 ? 'super' : s.FontBaseline === 2 ? 'sub' : null, sx: s.HorizontalScale === undefined ? 1 : s.HorizontalScale, sy: s.VerticalScale === undefined ? 1 : s.VerticalScale, kern: s.AutoKern === false ? s.Kerning || 0 : null, fill: s.FillFlag !== false, stroke: !!s.StrokeFlag });
      const last = out.runs[out.runs.length - 1], same = last && JSON.stringify({ ...last, from: 0, to: 0 }) === JSON.stringify({ ...run, from: 0, to: 0 });
      if (same) last.to = run.to; else out.runs.push(run);
    });
    at = 0;
    const pl = pick(ed, 'ParagraphRun', 'RunLengthArray') || [];
    (pick(ed, 'ParagraphRun', 'RunArray') || []).forEach((r, i) => {
      const s = pick(r, 'ParagraphSheet', 'Properties') || {}, n = pl[i] || 0;
      out.paragraphs.push({ from: at, to: at + n, align: ['left', 'right', 'center', 'justify', 'justify-right', 'justify-center', 'justify-all'][s.Justification || 0] || 'left', first: s.FirstLineIndent || 0, start: s.StartIndent || 0, end: s.EndIndent || 0, before: s.SpaceBefore || 0, after: s.SpaceAfter || 0, hyphenate: s.AutoHyphenate !== false });
      at += n;
    });
    const shape = pick(ed, 'Rendered', 'Shapes', 'Children', 0, 'Cookie', 'Photoshop') || {};
    if (shape.ShapeType === 1 && Array.isArray(shape.BoxBounds)) out.box = shape.BoxBounds;
    out.fonts = [...new Set(out.runs.map(r => r.font))];
    return out;
  }

  return { source, open, descriptor, engineData, path, profile, colour };
}
const TGPsd = TGPsdFactory();
if (typeof module !== 'undefined' && module.exports) module.exports = TGPsd;
