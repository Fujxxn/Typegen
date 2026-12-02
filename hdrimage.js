/* TGHdr: HDRI pictures (the world of the Rendered look, as Blender's Environment Texture) read to half floats, RGB, rows
   from the top: Radiance .hdr (RGBE, flat or run-length rows) and OpenEXR scanline files with no compression, RLE, ZIPS
   or ZIP, half or float channels. Tiled and multi-part EXRs and the other compressions (PIZ, PXR24, B44, DWA) are
   refused with a message that names them. A picture wider than maxW is brought down by whole rows while it is read
   (boxes of f x f pixels averaged), so an 8k file never sits in memory as floats. No DOM: Node (zlib) and the browser
   (DecompressionStream). Test: node --test _test/hdrimage.test.js */
(function () {
'use strict';
const T = { _alloc: null };
const alloc = (n, Type) => (T._alloc ? T._alloc(n, Type) : new Type(n));

/* ----- half floats ----- */
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function floatToHalf(v) {
  f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = (x >>> 23) & 0xff, m = x & 0x7fffff;
  if (e === 0xff) return s | 0x7c00 | (m ? 0x200 : 0);
  const h = e - 127 + 15;
  if (h >= 0x1f) return s | 0x7c00;
  if (h <= 0) { if (h < -10) return s; const mm = (m | 0x800000) >> (1 - h); return s | ((mm + 0x1000) >> 13); }
  return s | (h << 10) | ((m + 0x1000) >> 13);      // (rounded; a carry rolls into the exponent, as it should)
}
function halfToFloat(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

/* ----- rows to the picture, brought down by f ----- */
function sink(w, h, maxW) {
  const f = Math.max(1, Math.ceil(w / maxW)), ow = Math.max(1, Math.floor(w / f)), oh = Math.max(1, Math.floor(h / f));
  const data = alloc(ow * oh * 3, Uint16Array), acc = alloc(ow * 3, Float32Array), k = 1 / (f * f);
  return {
    w: ow, h: oh,
    // a row y of the file: get(x, c) its value
    row(y, get) {
      const oy = Math.floor(y / f);
      if (oy >= oh) return;
      for (let ox = 0; ox < ow; ox++) for (let c = 0; c < 3; c++) {
        let s = 0; for (let i = 0; i < f; i++) s += get(ox * f + i, c);
        acc[ox * 3 + c] += s;
      }
      if (y % f === f - 1) {
        const o = oy * ow * 3;
        for (let i = 0; i < ow * 3; i++) { data[o + i] = floatToHalf(acc[i] * k); acc[i] = 0; }
      }
    },
    done: () => ({ w: ow, h: oh, data }),
  };
}

/* ----- Radiance .hdr ----- */
function readRgbe(b, maxW) {
  let p = 0;
  const line = () => { let s = ''; while (p < b.length && b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s; };
  if (!line().startsWith('#?')) throw new Error('not an .hdr or .exr file');
  for (let l = line(); l !== ''; l = line()) {
    if (p >= b.length) throw new Error('.hdr file ends in its header');
    const m = /^FORMAT=(.*)$/.exec(l);
    if (m && m[1].trim() !== '32-bit_rle_rgbe') throw new Error('.hdr format ' + m[1].trim() + ' is not supported');
  }
  const size = /^-Y (\d+) \+X (\d+)$/.exec(line().trim());
  if (!size) throw new Error('.hdr orientation is not supported (only -Y h +X w)');
  const h = +size[1], w = +size[2], out = sink(w, h, maxW), scan = new Uint8Array(w * 4);
  const val = (x, c) => { const e = scan[x * 4 + 3]; return e ? scan[x * 4 + c] * 2 ** (e - 136) : 0; };
  for (let y = 0; y < h; y++) {
    if (w >= 8 && w < 32768 && b[p] === 2 && b[p + 1] === 2 && ((b[p + 2] << 8) | b[p + 3]) === w) {      // new run-length rows: each channel in turn
      p += 4;
      for (let c = 0; c < 4; c++) for (let x = 0; x < w;) {
        let n = b[p++];
        if (n > 128) { n -= 128; const v = b[p++]; while (n--) scan[(x++) * 4 + c] = v; }
        else while (n--) scan[(x++) * 4 + c] = b[p++];
      }
    } else { scan.set(b.subarray(p, p + w * 4)); p += w * 4; }
    if (p > b.length) throw new Error('.hdr file ends early');
    out.row(y, val);
  }
  return out.done();
}

/* ----- OpenEXR ----- */
const COMPRESSION = ['NONE', 'RLE', 'ZIPS', 'ZIP', 'PIZ', 'PXR24', 'B44', 'B44A', 'DWAA', 'DWAB', 'HTJ2K'];
async function inflate(bytes) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate'), s = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  return new Uint8Array(require('zlib').inflateSync(bytes));
}
// ZIP and RLE store bytes differenced and split in two halves
function unpredict(t) {
  for (let i = 1; i < t.length; i++) t[i] = (t[i - 1] + t[i] - 128) & 255;
  const out = new Uint8Array(t.length), half = (t.length + 1) >> 1;
  for (let i = 0, a = 0, b = half; i < t.length;) { out[i++] = t[a++]; if (i < t.length) out[i++] = t[b++]; }
  return out;
}
function unRle(src, size) {
  const t = new Uint8Array(size); let p = 0, o = 0;
  while (p < src.length && o < size) {
    const n = (src[p++] << 24) >> 24;
    if (n < 0) { for (let i = 0; i < -n; i++) t[o++] = src[p++]; }
    else { const v = src[p++]; for (let i = 0; i <= n; i++) t[o++] = v; }
  }
  return t;
}
async function readExr(b, maxW) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ver = dv.getUint32(4, true);
  if (ver & 0x200) throw new Error('tiled EXR is not supported');
  if (ver & 0x1000) throw new Error('multi-part EXR is not supported');
  if (ver & 0x800) throw new Error('deep EXR is not supported');
  let p = 8;
  const str = () => { let s = ''; while (b[p] !== 0) s += String.fromCharCode(b[p++]); p++; return s; };
  let channels = null, comp = 0, win = null;
  for (;;) {
    const name = str();
    if (!name) break;
    const type = str(), size = dv.getInt32(p, true); p += 4;
    const end = p + size;
    if (name === 'channels') {
      channels = [];
      while (b[p] !== 0) { const n = str(); channels.push({ n, t: dv.getInt32(p, true), xs: dv.getInt32(p + 8, true), ys: dv.getInt32(p + 12, true) }); p += 16; }
    } else if (name === 'compression') comp = b[p];
    else if (name === 'dataWindow') win = [0, 4, 8, 12].map(o => dv.getInt32(p + o, true));
    void type; p = end;
  }
  if (!channels || !win) throw new Error('EXR header has no channels or data window');
  if (comp !== 0 && comp !== 1 && comp !== 2 && comp !== 3) throw new Error('EXR compression ' + (COMPRESSION[comp] || comp) + ' is not supported');
  if (channels.some(c => c.xs !== 1 || c.ys !== 1)) throw new Error('subsampled EXR channels are not supported');
  const w = win[2] - win[0] + 1, h = win[3] - win[1] + 1;
  const idx = ['R', 'G', 'B'].map(n => channels.findIndex(c => c.n === n));
  if (idx.some(i => i < 0)) throw new Error('EXR has no R, G, B channels');
  const bytesOf = t => (t === 1 ? 2 : 4), lineBytes = channels.reduce((s, c) => s + w * bytesOf(c.t), 0);
  const chOff = []; { let o = 0; for (const c of channels) { chOff.push(o); o += w * bytesOf(c.t); } }
  const lpc = comp === 3 ? 16 : 1, chunks = Math.ceil(h / lpc), out = sink(w, h, maxW);
  const offs = []; for (let i = 0; i < chunks; i++) offs.push(dv.getUint32(p + i * 8, true) + dv.getUint32(p + i * 8 + 4, true) * 4294967296);
  const order = offs.map((o, i) => [dv.getInt32(o, true), o]).sort((a, c) => a[0] - c[0]);
  for (const [y0f, o] of order) {
    const y0 = y0f - win[1], n = Math.min(lpc, h - y0), size = dv.getInt32(o + 4, true), want = n * lineBytes;
    let raw = b.subarray(o + 8, o + 8 + size);
    if (size < want) raw = comp === 1 ? unpredict(unRle(raw, want)) : comp >= 2 ? unpredict(await inflate(raw)) : raw;
    const rdv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    for (let l = 0; l < n; l++) {
      const base = l * lineBytes;
      out.row(y0 + l, (x, c) => {
        const ch = channels[idx[c]], at = base + chOff[idx[c]] + x * bytesOf(ch.t);
        return ch.t === 1 ? halfToFloat(rdv.getUint16(at, true)) : ch.t === 2 ? rdv.getFloat32(at, true) : rdv.getUint32(at, true);
      });
    }
  }
  return out.done();
}

async function read(bytes, name = '', { maxW = 4096 } = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length >= 8 && b[0] === 0x76 && b[1] === 0x2f && b[2] === 0x31 && b[3] === 0x01) return readExr(b, maxW);
  if (b.length >= 2 && b[0] === 0x23 && b[1] === 0x3f) return readRgbe(b, maxW);
  throw new Error((name || 'this file') + ' is not an .hdr or .exr picture');
}
Object.assign(T, { read, floatToHalf, halfToFloat });
if (typeof module !== 'undefined') module.exports = T; else window.TGHdr = T;
})();
