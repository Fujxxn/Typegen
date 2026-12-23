/* TGIos: iPhone / iPad files made readable for the canvas. Chrome and Electron draw JPEG, PNG, GIF, WebP and AVIF
   themselves; the rest of what an iPhone makes is turned, once, at import, into a plain picture file, so storage,
   project files, depth and export never meet the original format:
   - HEIC / HEIF (photos since iOS 11, also .heics bursts: the main picture) -> JPEG (PNG when it has see-through parts),
     decoded by heic-to (libheif in WebAssembly, vendor/heic-to.iife.js, LGPL-3), loaded only the first time one comes;
   - DNG (ProRAW): the largest JPEG preview the file carries, turned the way the photo was taken;
   - TIFF (uncompressed, PackBits, LZW, or with JPEG inside): decoded here;
   - MOV (QuickTime) from the camera plays as it is; HEVC video needs the computer's own HEVC decoder (isHevc says so);
   - a Portrait photo's own depth map (its HEIF depth / disparity item, read by heif + heifDepth, decoded by the same
     reader: photoDepth) becomes the picture's depth at import, so the depth model never runs for it;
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

  /* ---------------- inside a HEIF file: items, their properties and bytes ---------------- */
  // ISO 23008-12 / 14496-12. { primary, items: Map(id -> { id, type, props: [index], refs: { auxl, dimg, ... }, extents,
  // method }), ipco: [{ type, start, end }], idat: [start, end] | null }. Only the boxes needed to find and copy an item.
  function heif(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const u16 = o => dv.getUint16(o), u32 = o => dv.getUint32(o);
    const uN = (o, n) => n === 0 ? 0 : n === 2 ? u16(o) : n === 4 ? u32(o) : n === 8 ? u32(o) * 4294967296 + u32(o + 4) : b[o];
    const s4 = o => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
    const boxes = (start, end) => {
      const out = [];
      for (let o = start; o + 8 <= end;) {
        let size = u32(o), hdr = 8;
        if (size === 1) { size = uN(o + 8, 8); hdr = 16; } else if (size === 0) size = end - o;
        if (size < hdr || o + size > end) break;
        out.push({ type: s4(o + 4), start: o, body: o + hdr, end: o + size });
        o += size;
      }
      return out;
    };
    const meta = boxes(0, b.length).find(x => x.type === 'meta');
    if (!meta) return null;
    const kids = boxes(meta.body + 4, meta.end), kid = t => kids.find(x => x.type === t);
    const out = { primary: 0, items: new Map(), ipco: [], idat: null };
    const item = id => out.items.get(id) || (out.items.set(id, { id, type: '', props: [], refs: {}, extents: [], method: 0 }), out.items.get(id));
    const pitm = kid('pitm');
    if (pitm) out.primary = b[pitm.body] === 0 ? u16(pitm.body + 4) : u32(pitm.body + 4);
    const iinf = kid('iinf');
    if (iinf) {
      const v = b[iinf.body];
      for (const e of boxes(iinf.body + 4 + (v === 0 ? 2 : 4), iinf.end).filter(x => x.type === 'infe')) {
        const ev = b[e.body];
        if (ev < 2) continue;
        const id = ev === 2 ? u16(e.body + 4) : u32(e.body + 4), at = e.body + 4 + (ev === 2 ? 2 : 4) + 2;
        item(id).type = s4(at);
      }
    }
    const iref = kid('iref');
    if (iref) {
      const v = b[iref.body], w = v === 0 ? 2 : 4;
      for (const r of boxes(iref.body + 4, iref.end)) {
        const from = uN(r.body, w), n = u16(r.body + w), to = [];
        for (let i = 0; i < n; i++) to.push(uN(r.body + w + 2 + i * w, w));
        (item(from).refs[r.type] = item(from).refs[r.type] || []).push(...to);
      }
    }
    const iprp = kid('iprp');
    if (iprp) {
      const pk = boxes(iprp.body, iprp.end), ipco = pk.find(x => x.type === 'ipco');
      if (ipco) out.ipco = boxes(ipco.body, ipco.end);
      for (const ipma of pk.filter(x => x.type === 'ipma')) {
        const v = b[ipma.body], wide = b[ipma.body + 3] & 1;
        let o = ipma.body + 4;
        const n = u32(o); o += 4;
        for (let i = 0; i < n && o < ipma.end; i++) {
          const id = v < 1 ? u16(o) : u32(o); o += v < 1 ? 2 : 4;
          const k = b[o++];
          for (let j = 0; j < k; j++) {
            const raw = wide ? u16(o) : b[o]; o += wide ? 2 : 1;
            item(id).props.push({ index: raw & (wide ? 0x7fff : 0x7f), essential: !!(raw & (wide ? 0x8000 : 0x80)) });
          }
        }
      }
    }
    const idat = kid('idat');
    if (idat) out.idat = [idat.body, idat.end];
    const iloc = kid('iloc');
    if (iloc) {
      const v = b[iloc.body];
      let o = iloc.body + 4;
      const offS = b[o] >> 4, lenS = b[o] & 15, baseS = b[o + 1] >> 4, idxS = v >= 1 ? b[o + 1] & 15 : 0;
      o += 2;
      const n = v < 2 ? u16(o) : u32(o); o += v < 2 ? 2 : 4;
      for (let i = 0; i < n && o < iloc.end; i++) {
        const id = v < 2 ? u16(o) : u32(o); o += v < 2 ? 2 : 4;
        const it = item(id);
        if (v >= 1) { it.method = u16(o) & 15; o += 2; }
        o += 2;                                       // (data_reference_index)
        const base = uN(o, baseS); o += baseS;
        const ec = u16(o); o += 2;
        for (let j = 0; j < ec; j++) {
          o += idxS;
          const off = uN(o, offS); o += offS;
          const len = uN(o, lenS); o += lenS;
          it.extents.push([base + off, len]);
        }
      }
    }
    // the bytes of an item, its extents joined
    out.data = id => {
      const it = out.items.get(id);
      if (!it) return null;
      const from = it.method === 1 && out.idat ? out.idat[0] : 0, parts = it.extents.map(([o, n]) => b.subarray(from + o, from + o + (n || (b.length - from - o))));
      const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
      let at = 0;
      for (const p of parts) { all.set(p, at); at += p.length; }
      return all;
    };
    // a property's type and payload (after the box header)
    out.prop = index => { const p = out.ipco[index - 1]; return p ? { type: p.type, body: b.subarray(p.body, p.end), box: b.subarray(p.start, p.end) } : null; };
    return out;
  }
  // the auxiliary type an item declares (its auxC property), or ''
  function auxType(h, it) {
    for (const p of it.props) {
      const q = h.prop(p.index);
      if (q && q.type === 'auxC') { const s = q.body.subarray(4), z = s.indexOf(0); return String.fromCharCode(...s.subarray(0, z < 0 ? s.length : z)); }
    }
    return '';
  }

  /* ----- the depth an iPhone Portrait photo carries ----- */
  const DEPTH_AUX = /^urn:(mpeg:hevc:2015:auxid:2|mpeg:mpegB:cicp:systems:auxiliary:depth)$|depth|disparity/i;
  // The depth (or disparity) picture of a HEIF, as a small HEIF file of its own whose primary picture it is, so a plain
  // HEIC reader decodes it: { file: Uint8Array, near: 'bright' | 'dark' } or null when the photo has none. A grid picture
  // takes its tiles along. near: Apple stores disparity (bright = near) unless its notes say 'depth' (bright = far).
  function heifDepth(bytes) {
    const h = heif(bytes);
    if (!h) return null;
    const aux = [...h.items.values()].find(it => (it.refs.auxl || []).includes(h.primary) && DEPTH_AUX.test(auxType(h, it)) && (it.type === 'hvc1' || it.type === 'grid' || it.type === 'av01'));
    if (!aux) return null;
    const notes = [...h.items.values()].find(it => (it.refs.cdsc || []).includes(aux.id) && it.type === 'mime');
    const xmp = notes ? String.fromCharCode(...h.data(notes.id).subarray(0, 8192)) : '';
    const near = /AuxiliaryImageType>\s*depth\s*</i.test(xmp) ? 'dark' : 'bright';
    const ids = [aux.id, ...(aux.type === 'grid' ? aux.refs.dimg || [] : [])];
    const datas = ids.map(id => h.data(id));
    // boxes
    const enc = s => [...s].map(c => c.charCodeAt(0));
    const be = (n, k) => { const a = []; for (let i = k - 1; i >= 0; i--) a.push(Math.floor(n / 2 ** (8 * i)) & 255); return a; };
    const box = (type, ...parts) => { const body = parts.flat(); return [...be(body.length + 8, 4), ...enc(type), ...body]; };
    const full = (type, v, flags, ...parts) => box(type, [v, ...be(flags, 3)], ...parts);
    const NEW = id => ids.indexOf(id) + 1;            // (items numbered 1.. in the new file)
    const ftyp = box('ftyp', enc('heic'), be(0, 4), enc('mif1'), enc('heic'));
    const hdlr = full('hdlr', 0, 0, be(0, 4), enc('pict'), be(0, 12), [0]);
    const pitm = full('pitm', 0, 0, be(1, 2));
    const iinf = full('iinf', 0, 0, be(ids.length, 2), ...ids.map(id => full('infe', 2, 0, be(NEW(id), 2), be(0, 2), enc(h.items.get(id).type), [0])));
    const iref = aux.type === 'grid' ? [full('iref', 0, 0, box('dimg', be(1, 2), be(ids.length - 1, 2), ...ids.slice(1).map(id => be(NEW(id), 2))))] : [];
    const ipco = box('ipco', ...h.ipco.map((_, i) => [...h.prop(i + 1).box]));
    const keep = id => h.items.get(id).props.filter(p => h.prop(p.index) && h.prop(p.index).type !== 'auxC');      // (as a primary picture it is no longer auxiliary)
    const ipma = full('ipma', 0, 1, be(ids.length, 4), ...ids.map(id => [...be(NEW(id), 2), keep(id).length, ...keep(id).flatMap(p => be(p.index | (p.essential ? 0x8000 : 0), 2))]));
    const iprp = box('iprp', ipco, ipma);
    const ilocFor = base => full('iloc', 0, 0, [0x44, 0x00], be(ids.length, 2), ...ids.map((id, i) => {
      const off = base + datas.slice(0, i).reduce((s, d) => s + d.length, 0);
      return [...be(NEW(id), 2), ...be(0, 2), ...be(1, 2), ...be(off, 4), ...be(datas[i].length, 4)];
    }));
    const metaFor = base => full('meta', 0, 0, hdlr, pitm, iinf, ...iref, iprp, ilocFor(base));
    const size = ftyp.length + metaFor(0).length + 8;                                       // (where the picture bytes start: after the mdat header)
    const head = [...ftyp, ...metaFor(size)], total = datas.reduce((s, d) => s + d.length, 0);
    const out = new Uint8Array(head.length + 8 + total);
    out.set(head); out.set([...be(total + 8, 4), ...enc('mdat')], head.length);
    let at = head.length + 8;
    for (const d of datas) { out.set(d, at); at += d.length; }
    return { file: out, near };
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
          strips: so.map((o, i) => [o, sc[i] || 0]).filter(s => s[0] + s[1] <= b.length), sub: !!sub, tiled: !!tags[324],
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
  // one LZW strip (codes from the high bit, 9 to 12 bits, each width left one code early, as TIFF has it) into out from at; → how
  // many bytes were written
  function lzw(b, o, n, out, at) {
    const from = new Uint16Array(4096), last = new Uint8Array(4096), len = new Uint16Array(4096), first = new Uint8Array(4096), end = o + n, a0 = at;
    for (let i = 0; i < 256; i++) { last[i] = first[i] = i; len[i] = 1; }
    let next = 258, bits = 9, hold = 0, have = 0, prev = -1;
    while (at < out.length) {
      while (have < bits && o < end) { hold = ((hold << 8) | b[o++]) & 0xffffff; have += 8; }
      if (have < bits) break;
      const c = (hold >> (have - bits)) & ((1 << bits) - 1);
      have -= bits;
      if (c === 257) break;
      if (c === 256) { next = 258; bits = 9; prev = -1; continue; }
      if (c >= next && !(c === next && prev >= 0)) break;      // (damaged: what came before it is kept)
      if (prev >= 0 && next < 4096) { from[next] = prev; first[next] = first[prev]; len[next] = len[prev] + 1; last[next] = c === next ? first[prev] : first[c]; next++; }
      for (let k = c, p = at + len[c] - 1; p >= at; p--) { if (p < out.length) out[p] = last[k]; k = from[k]; }
      at += len[c];
      prev = c;
      if (next + 1 >= 1 << bits && bits < 12) bits++;
    }
    return Math.min(at, out.length) - a0;
  }
  // A plain TIFF picture as RGBA: 8-bit grey, RGB or RGBA, uncompressed, PackBits or LZW (Photoshop's, with or without its predictor), chunky. null for anything else.
  function tiffRGBA(t, bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const im = t.images.filter(x => !x.sub && x.bits === 8 && (x.comp === 1 || x.comp === 32773 || x.comp === 5) && x.planar === 1 && !x.tiled && (x.photo <= 2) && x.strips.length)
      .sort((p, q) => q.w * q.h - p.w * p.h)[0];
    if (!im) return null;
    const spp = im.spp, raw = new Uint8Array(im.w * im.h * spp);
    let at = 0, got = 0;
    for (const [o, n] of im.strips) {
      if (im.comp === 5) { got += lzw(b, o, n, raw, at); at = im.rps ? at + im.rps * im.w * spp : got; continue; }      // (a damaged strip costs its own rows)
      if (im.comp === 1) { const part = b.subarray(o, o + n); raw.set(part.subarray(0, Math.min(part.length, raw.length - at)), at); at += part.length; continue; }
      for (let i = o, end = o + n; i < end && at < raw.length;) {      // PackBits
        const c = (b[i++] << 24) >> 24;
        if (c >= 0) { const k = Math.min(c + 1, raw.length - at); raw.set(b.subarray(i, i + k), at); at += k; i += c + 1; }
        else if (c !== -128) { raw.fill(b[i++], at, Math.min(raw.length, at + 1 - c)); at += 1 - c; }
      }
    }
    if (im.comp === 5 && !got) return null;
    if (im.comp === 5 && im.pred === 2) for (let y = 0; y < im.h; y++) for (let i = y * im.w * spp + spp, e = (y + 1) * im.w * spp; i < e; i++) raw[i] = (raw[i] + raw[i - spp]) & 255;      // (each value kept as the step from the one before it)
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
  // The depth map a Portrait photo (HEIC) carries, as Typegen keeps depth: { w, h, data: Float32Array 0..1, 1 = nearest },
  // turned like the photo; null when it has none. Read once at import, so the model never has to guess it.
  async function photoDepth(file) {
    const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    if (sniff(head) !== 'heic') return null;
    const d = heifDepth(new Uint8Array(await file.arrayBuffer()));
    if (!d) return null;
    const lib = await loadHeic(), bmp = await lib({ blob: new Blob([d.file], { type: 'image/heic' }), type: 'bitmap' });
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); bmp.close && bmp.close();
    const px = g.getImageData(0, 0, c.width, c.height).data, n = c.width * c.height, data = new Float32Array(n);
    let lo = 255, hi = 0;
    for (let i = 0; i < n; i++) { const v = px[i * 4]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const span = hi - lo || 1;
    for (let i = 0; i < n; i++) { const v = (px[i * 4] - lo) / span; data[i] = d.near === 'bright' ? v : 1 - v; }
    return { w: c.width, h: c.height, data };
  }
  async function videoProblem(file) {
    const head = new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer());
    return isHevc(head) ? 'it is HEVC video, which this computer cannot decode (on the iPhone: Settings › Camera › Formats › Most Compatible)' : '';
  }

  const api = { sniff, heif, auxType, heifDepth, photoDepth, tiff, jpegPreviews, tiffRGBA, isHevc, pairs, prepare, videoProblem, loadHeic };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TGIos = api;
})(typeof window !== 'undefined' ? window : globalThis);
