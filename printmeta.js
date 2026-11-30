/* TGPrintMeta: print sizes and the resolution a picture file says it was made at.
   A PNG says it in a pHYs chunk (pixels per metre), a JPEG in its JFIF header (dots per inch). Canvas toBlob writes
   neither (or 1:1, read as 72 dpi), so a 1050 × 600 px card would open in Photoshop or at the print shop as
   14.6 × 8.3 in instead of 3.5 × 2 in. These put the real figure in, on the file's bytes, without re-encoding.
   Units, as Photoshop's and Illustrator's: 'px', 'mm', 'cm', 'in', 'pt' (1/72 in); a size in a unit is pixels at the
   given dpi (Photoshop's Resolution, pixels / inch).
   No DOM. Test: node --test _test/printmeta.test.js */
'use strict';
(function (root) {
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(bytes, from = 0, to = bytes.length) {
    let c = 0xffffffff;
    for (let i = from; i < to; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const put32 = (b, i, v) => { b[i] = v >>> 24 & 255; b[i + 1] = v >>> 16 & 255; b[i + 2] = v >>> 8 & 255; b[i + 3] = v & 255; };
  const isPng = b => b.length > 33 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isJpeg = b => b.length > 4 && b[0] === 0xff && b[1] === 0xd8;

  // a PNG with its pHYs chunk set to dpi (any old one taken out); not a PNG: the bytes as they were
  function pngDpi(bytes, dpi) {
    if (!isPng(bytes) || !(dpi > 0)) return bytes;
    const ppm = Math.round(dpi / 0.0254), keep = [];
    let i = 8, ihdrEnd = -1;
    while (i + 12 <= bytes.length) {
      const len = u32(bytes, i), type = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]), end = i + 12 + len;
      if (end > bytes.length) return bytes;      // (cut short: leave it alone)
      if (type === 'IHDR') ihdrEnd = end;
      if (type !== 'pHYs') keep.push([i, end]);
      i = end;
      if (type === 'IEND') break;
    }
    if (ihdrEnd < 0) return bytes;
    const chunk = new Uint8Array(21);
    put32(chunk, 0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4);      // length 9, 'pHYs'
    put32(chunk, 8, ppm); put32(chunk, 12, ppm); chunk[16] = 1;      // x, y, unit: metre
    put32(chunk, 17, crc32(chunk, 4, 17));
    const size = 8 + keep.reduce((s, [a, b]) => s + b - a, 0) + 21, out = new Uint8Array(size);
    out.set(bytes.subarray(0, 8));
    let o = 8;
    for (const [a, b] of keep) { out.set(bytes.subarray(a, b), o); o += b - a; if (b === ihdrEnd) { out.set(chunk, o); o += 21; } }
    return out;
  }
  // the dpi a PNG says, or null
  function pngReadDpi(bytes) {
    if (!isPng(bytes)) return null;
    for (let i = 8; i + 12 <= bytes.length;) {
      const len = u32(bytes, i), type = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]);
      if (type === 'pHYs' && len === 9 && bytes[i + 16] === 1) return Math.round(u32(bytes, i + 8) * 0.0254 * 100) / 100;
      if (type === 'IDAT' || type === 'IEND') return null;
      i += 12 + len;
    }
    return null;
  }

  // a JPEG whose JFIF header says dpi (a JFIF header put in when it has none)
  function jpegDpi(bytes, dpi) {
    if (!isJpeg(bytes) || !(dpi > 0)) return bytes;
    const d = Math.max(1, Math.min(65535, Math.round(dpi)));
    if (bytes[2] === 0xff && bytes[3] === 0xe0 && bytes[6] === 0x4a && bytes[7] === 0x46 && bytes[8] === 0x49 && bytes[9] === 0x46 && bytes[10] === 0) {
      const out = bytes.slice();      // JFIF: units at 13, x density 14-15, y density 16-17
      out[13] = 1; out[14] = d >> 8; out[15] = d & 255; out[16] = d >> 8; out[17] = d & 255;
      return out;
    }
    const app0 = new Uint8Array([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, d >> 8, d & 255, d >> 8, d & 255, 0, 0]);
    const out = new Uint8Array(bytes.length + app0.length);
    out.set(bytes.subarray(0, 2)); out.set(app0, 2); out.set(bytes.subarray(2), 2 + app0.length);
    return out;
  }
  function jpegReadDpi(bytes) {
    if (!isJpeg(bytes) || bytes[2] !== 0xff || bytes[3] !== 0xe0 || bytes[6] !== 0x4a) return null;
    const x = (bytes[14] << 8) | bytes[15];
    return bytes[13] === 1 ? x : bytes[13] === 2 ? Math.round(x * 2.54 * 100) / 100 : null;
  }

  // pixels in one unit at dpi
  const PER_INCH = { mm: 25.4, cm: 2.54, in: 1, pt: 72 };
  const unitPx = (unit, dpi) => PER_INCH[unit] ? dpi / PER_INCH[unit] : 1;
  const toPx = (v, unit, dpi) => v * unitPx(unit, dpi);
  const fromPx = (px, unit, dpi) => px / unitPx(unit, dpi);
  // a number as a person writes it: at most `places` decimals, no trailing zeros
  const fmt = (v, places = 3) => String(Math.round(v * 10 ** places) / 10 ** places);
  const UNITS = ['px', 'mm', 'cm', 'in', 'pt'];
  // a print setting as it may be saved: { unit, dpi, bleed, safe } (bleed and safe in the unit), or null
  function clean(p) {
    if (!p || typeof p !== 'object' || !UNITS.includes(p.unit)) return null;
    const n = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
    return { unit: p.unit, dpi: n(p.dpi, 1, 4800, 300), bleed: n(p.bleed, 0, 10000, 0), safe: n(p.safe, 0, 10000, 0) };
  }

  root.TGPrintMeta = { crc32, pngDpi, pngReadDpi, jpegDpi, jpegReadDpi, unitPx, toPx, fromPx, fmt, clean, UNITS };
  if (typeof module === 'object' && module.exports) module.exports = root.TGPrintMeta;
})(typeof window !== 'undefined' ? window : globalThis);
