/* TGIos: iPhone / iPad files made readable for the canvas. Chrome and Electron draw JPEG, PNG, GIF, WebP and AVIF
   themselves; the rest of what an iPhone makes is turned, once, at import, into a plain picture file, so storage,
   project files, depth and export never meet the original format:
   - HEIC / HEIF (photos since iOS 11, also .heics bursts: the main picture) -> JPEG (PNG when it has see-through parts),
     decoded by heic-to (libheif in WebAssembly, vendor/heic-to.iife.js, LGPL-3), loaded only the first time one comes;
   - DNG (ProRAW): the largest JPEG preview the file carries, turned the way the photo was taken;
   - TIFF (uncompressed, PackBits, or with JPEG inside): decoded here;
   - MOV (QuickTime) from the camera plays as it is; HEVC video needs the computer's own HEVC decoder (isHevc says so);
   - .AAE (the Photos app's edit notes) are skipped, and a Live Photo's .MOV next to its photo is left out (pairs()).
   The byte work (sniff, tiff, pairs, isHevc) also runs in Node for the tests (_test/ios-media.test.js).
*/
(function (root) {
  'use strict';

  /* ---------------- what a file is, from its first bytes ---------------- */
  const HEIF_BRANDS = /^(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1|mif2)$/;
  // 'heic' | 'avif' | 'dng' | 'tiff' | 'mov' | null, from the start of the file (at least 64 KB for a TIFF's tags)
  function sniff(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b.length < 12) return null;
    const s4 = o => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
    if (s4(4) === 'ftyp') {
      const size = Math.min(b.length, ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0 || 32);
      const brands = [s4(8)];
      for (let o = 16; o + 4 <= size; o += 4) brands.push(s4(o));
      if (brands.some(x => x === 'avif' || x === 'avis')) return 'avif';
      if (brands.some(x => HEIF_BRANDS.test(x))) return 'heic';
      if (brands.includes('qt  ')) return 'mov';
      return null;
    }
    if (s4(4) === 'moov' || s4(4) === 'wide' || s4(4) === 'mdat') return 'mov';
    if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 42 && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 42)) {
      const t = tiff(b);
      return t && t.dng ? 'dng' : 'tiff';
    }
    return null;
  }

  /* ---------------- TIFF / DNG ---------------- */
  // Every picture a TIFF file holds (IFD chain and SubIFDs), with what is needed to draw it:
  // { dng, orientation, images: [{ w, h, comp, photo, bits, spp, strips: [[offset, length]], jpeg: [offset, length] | null, sub }] }
  function tiff(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), le = b[0] === 0x49;
    const u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le);
    const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4, 16: 8 };
    const out = { dng: false, orientation: 1, images: [] }, seen = new Set();
    const vals = (type, count, at) => {
      const sz = SIZE[type] || 1, o = sz * count > 4 ? u32(at) : at, r = [];
      if (o + sz * count > b.length) return r;
      for (let i = 0; i < Math.min(count, 1 << 16); i++) r.push(type === 3 ? u16(o + i * 2) : type === 4 || type === 13 ? u32(o + i * 4) : b[o + i]);
      return r;
    };
    const walk = (off, sub, depth) => {
      while (off && off + 2 <= b.length && !seen.has(off) && depth < 8) {
        seen.add(off);
        const n = u16(off), tags = {};
        if (off + 2 + n * 12 > b.length) return;
        for (let i = 0; i < n; i++) { const e = off + 2 + i * 12; tags[u16(e)] = vals(u16(e + 2), u32(e + 4), e + 8); }
        if (tags[50706]) out.dng = true;
        if (!sub && tags[274]) out.orientation = tags[274][0] || 1;
        const so = tags[273] || tags[324] || [], sc = tags[279] || tags[325] || [];
        const img = { w: (tags[256] || [0])[0], h: (tags[257] || [0])[0], comp: (tags[259] || [1])[0], photo: (tags[262] || [2])[0],
          bits: (tags[258] || [8])[0], spp: (tags[277] || [1])[0], rps: (tags[278] || [0])[0], planar: (tags[284] || [1])[0], pred: (tags[317] || [1])[0],
          strips: so.map((o, i) => [o, sc[i] || 0]).filter(s => s[0] + s[1] <= b.length), sub: !!sub,
          jpeg: tags[513] && tags[514] && tags[513][0] + tags[514][0] <= b.length ? [tags[513][0], tags[514][0]] : null };
        if (img.w && img.h) out.images.push(img);
        for (const s of tags[330] || []) walk(s, true, depth + 1);
        off = off + 2 + n * 12 + 4 <= b.length ? u32(off + 2 + n * 12) : 0;
      }
    };
    walk(u32(4), false, 0);
    return out;
  }
  // the JPEG previews a TIFF / DNG carries, biggest first: [offset, length] each, every one starting FF D8
  function jpegPreviews(t, bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), list = [];
    for (const im of t.images) {
      const parts = im.jpeg ? [im.jpeg] : (im.comp === 7 || im.comp === 6) && im.strips.length === 1 ? im.strips : [];
      for (const [o, n] of parts) if (n > 2 && b[o] === 0xff && b[o + 1] === 0xd8 && !(im.photo === 32803 || im.photo === 34892)) list.push({ at: [o, n], px: im.w * im.h });
    }
    return list.sort((p, q) => q.px - p.px || q.at[1] - p.at[1]).map(p => p.at);
  }
  // A plain TIFF picture as RGBA: 8-bit grey, RGB or RGBA, uncompressed or PackBits, chunky. null for anything else.
  function tiffRGBA(t, bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const im = t.images.filter(x => !x.sub && x.bits === 8 && (x.comp === 1 || x.comp === 32773) && x.planar === 1 && (x.photo <= 2) && x.strips.length)
      .sort((p, q) => q.w * q.h - p.w * p.h)[0];
    if (!im) return null;
    const spp = im.spp, raw = new Uint8Array(im.w * im.h * spp);
    let at = 0;
    for (const [o, n] of im.strips) {
      if (im.comp === 1) { const part = b.subarray(o, o + n); raw.set(part.subarray(0, Math.min(part.length, raw.length - at)), at); at += part.length; continue; }
      for (let i = o, end = o + n; i < end && at < raw.length;) {      // PackBits
        const c = (b[i++] << 24) >> 24;
        if (c >= 0) { const k = Math.min(c + 1, raw.length - at); raw.set(b.subarray(i, i + k), at); at += k; i += c + 1; }
        else if (c !== -128) { raw.fill(b[i++], at, Math.min(raw.length, at + 1 - c)); at += 1 - c; }
      }
    }
    const rgba = new Uint8ClampedArray(im.w * im.h * 4);
    for (let p = 0; p < im.w * im.h; p++) {
      const s = p * spp, d = p * 4;
      if (spp < 3) { let v = raw[s]; if (im.photo === 0) v = 255 - v; rgba[d] = rgba[d + 1] = rgba[d + 2] = v; rgba[d + 3] = spp === 2 ? raw[s + 1] : 255; }
      else { rgba[d] = raw[s]; rgba[d + 1] = raw[s + 1]; rgba[d + 2] = raw[s + 2]; rgba[d + 3] = spp >= 4 ? raw[s + 3] : 255; }
    }
    return { w: im.w, h: im.h, rgba };
  }

  /* ---------------- video, Live Photos, sidecars ---------------- */
  // a QuickTime / MP4 file whose video is HEVC (H.265): its codec tag in the first bytes read
  function isHevc(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i + 4 <= b.length; i++) {
      if (b[i] !== 0x68 || b[i + 3] !== 0x31) continue;                       // h..1
      if ((b[i + 1] === 0x76 && b[i + 2] === 0x63) || (b[i + 1] === 0x65 && b[i + 2] === 0x76)) return true;      // 'hvc1' | 'hev1'
    }
    return false;
  }
  // The files worth placing from a set an iPhone gave: no .AAE edit notes, and a Live Photo (IMG_1234.HEIC + IMG_1234.MOV)
  // gives its photo only. Returns { keep, live } with live = how many Live Photo videos were left out.
  function pairs(files) {
    const base = f => f.name.replace(/\.[^.]+$/, '').toLowerCase();
    const photos = new Set(files.filter(f => /\.(heic|heif|jpe?g|dng)$/i.test(f.name)).map(base));
    let live = 0;
    const keep = files.filter(f => {
      if (/\.aae$/i.test(f.name)) return false;
      if (/\.mov$/i.test(f.name) && photos.has(base(f))) { live++; return false; }
      return true;
    });
    return { keep, live };
  }

  /* ---------------- in the browser: a readable file for each ---------------- */
  let heicLib = null;
  function loadHeic() {
    if (root.HeicTo) return Promise.resolve(root.HeicTo);
    return heicLib || (heicLib = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'vendor/heic-to.iife.js';
      s.onload = () => root.HeicTo ? res(root.HeicTo) : rej(new Error('the HEIC reader did not start'));
      s.onerror = () => { heicLib = null; rej(new Error('the HEIC reader is missing (vendor/heic-to.iife.js)')); };
      document.head.append(s);
    }));
  }
  const ORIENT = { 1: [1, 0, 0, 1], 2: [-1, 0, 0, 1], 3: [-1, 0, 0, -1], 4: [1, 0, 0, -1], 5: [0, 1, 1, 0], 6: [0, 1, -1, 0], 7: [0, -1, -1, 0], 8: [0, -1, 1, 0] };
  // a picture (bitmap / canvas) to a file: PNG when part of it is see-through, else a high-quality JPEG
  async function toFile(src, w, h, name, orientation = 1) {
    const turn = orientation >= 5, W = turn ? h : w, H = turn ? w : h;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), [a, bb, cc, d] = ORIENT[orientation] || ORIENT[1];
    g.setTransform(a, bb, cc, d, (a < 0 || cc < 0) ? W : 0, (bb < 0 || d < 0) ? H : 0);
    g.drawImage(src, 0, 0, w, h);
    const k = Math.min(1, 256 / Math.max(W, H)), t = document.createElement('canvas');      // (see-through anywhere? asked of a small copy)
    t.width = Math.max(1, Math.round(W * k)); t.height = Math.max(1, Math.round(H * k));
    const tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(c, 0, 0, t.width, t.height);
    const px = tg.getImageData(0, 0, t.width, t.height).data;
    let clear = false;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break; }
    const type = clear ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((res, rej) => c.toBlob(x => x ? res(x) : rej(new Error('the picture is too large to convert')), type, 0.95));
    return new File([blob], name.replace(/\.[^.]+$/, '') + (clear ? '.png' : '.jpg'), { type });
  }
  // the file as the canvas can read it: the same file when it already is, else a converted copy. Throws with a
  // message for the person when it cannot be read.
  async function prepare(file) {
    const head = new Uint8Array(await file.slice(0, 1 << 16).arrayBuffer());
    let kind = sniff(head) || (/\.(heic|heif|heics|heifs)$/i.test(file.name) ? 'heic' : null);
    if (kind === 'heic') {
      const lib = await loadHeic();
      const bmp = await lib({ blob: file, type: 'bitmap' });
      try { return await toFile(bmp, bmp.width, bmp.height, file.name); } finally { bmp.close && bmp.close(); }
    }
    if (kind === 'dng' || kind === 'tiff') {
      const bytes = new Uint8Array(await file.arrayBuffer()), t = tiff(bytes);
      if (t.dng || /\.dng$/i.test(file.name)) kind = 'dng';      // (its tags may lie past the first 64 KB)
      if (kind === 'tiff') {
        const p = tiffRGBA(t, bytes);
        if (p) { const c = document.createElement('canvas'); c.width = p.w; c.height = p.h; c.getContext('2d').putImageData(new ImageData(p.rgba, p.w, p.h), 0, 0); return toFile(c, p.w, p.h, file.name, t.orientation); }
      }
      for (const [o, n] of jpegPreviews(t, bytes)) {
        try {
          const bmp = await createImageBitmap(new Blob([bytes.subarray(o, o + n)], { type: 'image/jpeg' }), { imageOrientation: 'none' });
          try { return await toFile(bmp, bmp.width, bmp.height, file.name, t.orientation); } finally { bmp.close(); }
        } catch (err) { /* a raw (lossless) JPEG strip, not a preview: try the next */ }
      }
      throw new Error(kind === 'dng' ? 'this RAW file carries no picture preview' : 'this TIFF uses a compression Typegen does not read');
    }
    if (kind === 'mov' || /\.mov$/i.test(file.name)) return file.type === 'video/mp4' ? file : new File([file], file.name, { type: 'video/mp4' });      // (QuickTime is MP4's parent: Chromium plays it under that name)
    return file;
  }
  // why a video would not play: HEVC needs the computer's own decoder
  async function videoProblem(file) {
    const head = new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer());
    return isHevc(head) ? 'it is HEVC video, which this computer cannot decode (on the iPhone: Settings › Camera › Formats › Most Compatible)' : '';
  }

  const api = { sniff, tiff, jpegPreviews, tiffRGBA, isHevc, pairs, prepare, videoProblem, loadHeic };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TGIos = api;
})(typeof window !== 'undefined' ? window : globalThis);
