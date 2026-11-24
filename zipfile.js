/* TGZip: the container of large project files: a zip with everything stored as it is (pictures and videos are packed
   already). Written as a Blob of parts and read by ranges, so a file of any size is never whole in memory. ZIP64 past 4 GB.
     write([{ name, blob }])  -> Promise<Blob>
     open(blob)               -> Promise<{ names, has(name), blob(name, { check }) }>   (check: its CRC is worked out and compared)
   No DOM (Blob only). Test: node --test _test/zipfile.test.js */
(function (root) {
  'use strict';
  const CHUNK = 4 << 20, BIG = 0xffffffff;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const bad = msg => new Error(msg);

  /* ---------------- CRC-32 ---------------- */
  const TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[i] = c >>> 0; }
  function crcMore(c, u) { for (let i = 0; i < u.length; i++) c = TABLE[(c ^ u[i]) & 255] ^ (c >>> 8); return c; }
  const crc32 = u => (crcMore(BIG, u) ^ BIG) >>> 0;
  async function crcBlob(b) {
    let c = BIG;
    for (let at = 0; at < b.size; at += CHUNK) c = crcMore(c, new Uint8Array(await b.slice(at, at + CHUNK).arrayBuffer()));
    return (c ^ BIG) >>> 0;
  }

  /* ---------------- bytes ---------------- */
  // fields as [bytes, value] pairs, little-endian, or raw bytes
  function pack(...f) {
    const u = new Uint8Array(f.reduce((n, x) => n + (Array.isArray(x) ? x[0] : x.length), 0)), v = new DataView(u.buffer);
    let at = 0;
    for (const x of f) {
      if (!Array.isArray(x)) { u.set(x, at); at += x.length; continue; }
      if (x[0] === 2) v.setUint16(at, x[1], true);
      else if (x[0] === 4) v.setUint32(at, x[1] >>> 0, true);
      else v.setBigUint64(at, BigInt(x[1]), true);
      at += x[0];
    }
    return u;
  }
  const nameOk = n => typeof n === 'string' && n.length > 0 && n.length < 400 && !/^[\\/]|[\\\0]|^[a-z]:/i.test(n) && !n.split('/').some(p => p === '..' || p === '.');

  /* ---------------- writing ---------------- */
  // the records round the files: local headers, where each file starts, the directory. list: [{ name, size, crc }]
  function records(list) {
    const seen = new Set(), heads = [], at = [], dir = [];
    let pos = 0, zip64 = list.length > 0xfffe;
    for (const e of list) {
      if (!nameOk(e.name) || seen.has(e.name)) throw bad(`That name cannot go in the file: ${e.name}`);
      seen.add(e.name);
      const name = enc.encode(e.name), wide = e.size >= BIG;
      const extra = wide ? pack([2, 1], [2, 16], [8, e.size], [8, e.size]) : new Uint8Array(0);
      const h = pack([4, 0x04034b50], [2, wide ? 45 : 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, e.crc], [4, wide ? BIG : e.size], [4, wide ? BIG : e.size], [2, name.length], [2, extra.length], name, extra);
      heads.push(h); at.push(pos);
      const far = pos >= BIG;
      const f64 = [...(wide ? [[8, e.size], [8, e.size]] : []), ...(far ? [[8, pos]] : [])];
      const cx = f64.length ? pack([2, 1], [2, f64.length * 8], ...f64) : new Uint8Array(0);
      if (f64.length) zip64 = true;
      dir.push(pack([4, 0x02014b50], [2, f64.length ? 45 : 20], [2, f64.length ? 45 : 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, e.crc], [4, wide ? BIG : e.size], [4, wide ? BIG : e.size],
        [2, name.length], [2, cx.length], [2, 0], [2, 0], [2, 0], [4, 0], [4, far ? BIG : pos], name, cx));
      pos += h.length + e.size;
    }
    const cdAt = pos, cdSize = dir.reduce((n, d) => n + d.length, 0);
    if (cdAt >= BIG || cdSize >= BIG) zip64 = true;
    const end = [];
    if (zip64) end.push(pack([4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, list.length], [8, list.length], [8, cdSize], [8, cdAt]), pack([4, 0x07064b50], [4, 0], [8, cdAt + cdSize], [4, 1]));
    end.push(pack([4, 0x06054b50], [2, 0], [2, 0], [2, Math.min(list.length, 0xffff)], [2, Math.min(list.length, 0xffff)], [4, Math.min(cdSize, BIG)], [4, zip64 ? BIG : cdAt], [2, 0]));
    return { heads, at, tail: [...dir, ...end], zip64 };
  }
  async function write(entries) {
    const list = [];
    for (const e of entries) list.push({ name: e.name, size: e.blob.size, crc: await crcBlob(e.blob) });
    const r = records(list), parts = [];
    entries.forEach((e, i) => parts.push(r.heads[i], e.blob));
    return new Blob([...parts, ...r.tail], { type: 'application/zip' });
  }

  /* ---------------- reading ---------------- */
  async function open(blob) {
    const size = blob.size;
    const view = async (at, n) => { if (at < 0 || at + n > size) throw bad('The file is not complete'); return new DataView(await blob.slice(at, at + n).arrayBuffer()); };
    const big = (v, at) => { const n = v.getBigUint64(at, true); if (n > 0x1fffffffffffffn) throw bad('The file is not complete'); return Number(n); };
    if (size < 22) throw bad('That is not a Typegen project file');
    // the end record is in the last 64 KB
    const tail = Math.min(size, 65557), tv = await view(size - tail, tail);
    let e = -1;
    for (let i = tail - 22; i >= 0; i--) if (tv.getUint32(i, true) === 0x06054b50 && i + 22 + tv.getUint16(i + 20, true) <= tail) { e = i; break; }
    if (e < 0) { const h = await view(0, 4); throw bad(h.getUint32(0, true) === 0x04034b50 ? 'The file is not complete' : 'That is not a Typegen project file'); }
    let count = tv.getUint16(e + 10, true), cdSize = tv.getUint32(e + 12, true), cdAt = tv.getUint32(e + 16, true);
    if (e >= 20 && tv.getUint32(e - 20, true) === 0x07064b50) {
      const z = await view(big(tv, e - 12), 56);
      if (z.getUint32(0, true) !== 0x06064b50) throw bad('The file is not complete');
      count = big(z, 32); cdSize = big(z, 40); cdAt = big(z, 48);
    }
    if (cdSize > 64 << 20 || cdAt + cdSize > size || count * 46 > cdSize) throw bad('The file is not complete');
    const d = await view(cdAt, cdSize), files = new Map();
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cdSize || d.getUint32(p, true) !== 0x02014b50) throw bad('The file is not complete');
      const method = d.getUint16(p + 10, true), crc = d.getUint32(p + 16, true), nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true);
      let packed = d.getUint32(p + 20, true), full = d.getUint32(p + 24, true), at = d.getUint32(p + 42, true);
      if (p + 46 + nl + xl + cl > cdSize) throw bad('The file is not complete');
      const name = dec.decode(new Uint8Array(d.buffer, p + 46, nl));
      for (let x = p + 46 + nl, xe = x + xl; x + 4 <= xe;) {
        const id = d.getUint16(x, true), n = d.getUint16(x + 2, true), stop = Math.min(xe, x + 4 + n);
        let q = x + 4;
        if (id === 1) {
          const next = v => { if (v !== BIG) return v; if (q + 8 > stop) throw bad('The file is not complete'); q += 8; return big(d, q - 8); };
          full = next(full); packed = next(packed); at = next(at);
        }
        x += 4 + n;
      }
      p += 46 + nl + xl + cl;
      if (name.endsWith('/')) continue;
      if (!nameOk(name) || files.has(name)) throw bad(`The file holds a name that is not allowed: ${name}`);
      if (method !== 0 || packed !== full) throw bad('That is not a Typegen project file: it is packed');
      if (at + 30 + full > size) throw bad('The file is not complete');
      files.set(name, { at, size: full, crc });
    }
    return {
      names: [...files.keys()], has: n => files.has(n),
      async blob(name, o = {}) {
        const f = files.get(name);
        if (!f) throw bad(`The file holds no “${name}”`);
        const h = await view(f.at, 30);
        if (h.getUint32(0, true) !== 0x04034b50) throw bad('The file is damaged');
        const at = f.at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
        if (at + f.size > size) throw bad('The file is not complete');
        const b = blob.slice(at, at + f.size);
        if (o.check && await crcBlob(b) !== f.crc) throw bad(`The file is damaged: “${name}” does not read back as it was saved`);
        return b;
      },
    };
  }

  const TGZip = { write, open, records, crc32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = TGZip;
  else root.TGZip = TGZip;
})(typeof self !== 'undefined' ? self : this);
