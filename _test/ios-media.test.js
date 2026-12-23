// iPhone formats (ios-media.js): what a file is from its bytes, TIFF / DNG reading, HEVC, Live Photo pairs. node --test _test/ios-media.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const io = require('../ios-media.js');

// a little-endian TIFF: ifds = [{ tags: { tag: [type, values] }, data: { tag: Uint8Array } (an offset tag pointing at bytes), subs: [ifd] }]
function buildTiff(ifds) {
  const parts = [], at = { n: 8 };
  const push = u8 => { const o = at.n; parts.push([o, u8]); at.n += u8.length + (u8.length & 1); return o; };
  const write = ifd => {
    const tags = { ...ifd.tags };
    for (const [t, bytes] of Object.entries(ifd.data || {})) { const o = push(bytes); tags[t] = [4, [o]]; tags[+t === 273 ? 279 : +t === 513 ? 514 : 0] = [4, [bytes.length]]; }
    delete tags[0];
    if (ifd.subs) tags[330] = [4, ifd.subs.map(write)];
    const keys = Object.keys(tags).map(Number).sort((a, b) => a - b), buf = new Uint8Array(2 + keys.length * 12 + 4), dv = new DataView(buf.buffer);
    dv.setUint16(0, keys.length, true);
    keys.forEach((k, i) => {
      const [type, vals] = tags[k], e = 2 + i * 12, sz = type === 3 ? 2 : 4;
      dv.setUint16(e, k, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, vals.length, true);
      if (vals.length * sz <= 4) vals.forEach((v, j) => sz === 2 ? dv.setUint16(e + 8 + j * 2, v, true) : dv.setUint32(e + 8, v, true));
      else { const ex = new Uint8Array(vals.length * sz), xv = new DataView(ex.buffer); vals.forEach((v, j) => sz === 2 ? xv.setUint16(j * 2, v, true) : xv.setUint32(j * 4, v, true)); dv.setUint32(e + 8, push(ex), true); }
    });
    return push(buf);
  };
  const first = write(ifds[0]);
  const out = new Uint8Array(at.n), dv = new DataView(out.buffer);
  out.set([0x49, 0x49, 42, 0]); dv.setUint32(4, first, true);
  for (const [o, u8] of parts) out.set(u8, o);
  return out;
}
const ftyp = (major, ...compat) => { const b = Buffer.alloc(16 + compat.length * 4); b.writeUInt32BE(b.length, 0); b.write('ftyp', 4); b.write(major, 8); compat.forEach((c, i) => b.write(c, 16 + i * 4)); return new Uint8Array(Buffer.concat([b, Buffer.alloc(64)])); };

test('sniff: HEIC, AVIF, QuickTime and TIFF by their bytes', () => {
  const heic = fs.readFileSync(path.join(__dirname, 'regress', 'fixtures', 'example.heic'));
  assert.equal(io.sniff(heic.subarray(0, 4096)), 'heic');
  assert.equal(io.sniff(ftyp('heix', 'mif1', 'heic')), 'heic');
  assert.equal(io.sniff(ftyp('mif1', 'mif1', 'miaf', 'MA1B', 'avif')), 'avif');      // (AVIF also says mif1: the browser reads it)
  assert.equal(io.sniff(ftyp('qt  ', 'qt  ')), 'mov');
  assert.equal(io.sniff(ftyp('isom', 'mp41')), null);
  const t = buildTiff([{ tags: { 256: [3, [2]], 257: [3, [1]], 258: [3, [8]], 262: [3, [1]], 277: [3, [1]] }, data: { 273: new Uint8Array([1, 2]) } }]);
  assert.equal(io.sniff(t), 'tiff');
  const d = buildTiff([{ tags: { 256: [3, [2]], 257: [3, [1]], 50706: [1, [1, 4, 0, 0]] }, data: { 273: new Uint8Array([1, 2]) } }]);
  assert.equal(io.sniff(d), 'dng');
  assert.equal(io.sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), null);
});

test('tiffRGBA: uncompressed RGB, PackBits grey and LZW, orientation kept', () => {
  const rgb = buildTiff([{ tags: { 256: [3, [2]], 257: [3, [1]], 258: [3, [8, 8, 8]], 259: [3, [1]], 262: [3, [2]], 274: [3, [6]], 277: [3, [3]] }, data: { 273: new Uint8Array([255, 0, 0, 0, 0, 255]) } }]);
  const t = io.tiff(rgb);
  assert.equal(t.orientation, 6);
  const p = io.tiffRGBA(t, rgb);
  assert.deepEqual([p.w, p.h, ...p.rgba], [2, 1, 255, 0, 0, 255, 0, 0, 255, 255]);
  // PackBits: a run of 3 x 7, then 1 literal 9 -> 7 7 7 9 ; photometric 1 (black is zero)
  const pb = buildTiff([{ tags: { 256: [3, [4]], 257: [3, [1]], 258: [3, [8]], 259: [3, [32773]], 262: [3, [1]], 277: [3, [1]] }, data: { 273: new Uint8Array([0xfe, 7, 0, 9]) } }]);
  const q = io.tiffRGBA(io.tiff(pb), pb);
  assert.deepEqual([...q.rgba].filter((_, i) => i % 4 === 0), [7, 7, 7, 9]);
  // LZW with the predictor, a 4 x 3 picture as Photoshop or Pillow writes it
  const lzw = new Uint8Array(Buffer.from('SUkqACAAAACAAoKB4BQWDPyEQKCQaCwh+QqGQ2EQEAALAAABAwABAAAABAAAAAEBAwABAAAAAwAAAAIBAwADAAAAqgAAAAMBAwABAAAABQAAAAYBAwABAAAAAgAAABEBBAABAAAACAAAABUBAwABAAAAAwAAABYBAwABAAAAAwAAABcBBAABAAAAFwAAABwBAwABAAAAAQAAAD0BAwABAAAAAgAAAAAAAAAIAAgACAA=', 'base64'));
  const z = io.tiffRGBA(io.tiff(lzw), lzw), row = [10, 20, 30, 255, 12, 22, 32, 255, 14, 24, 34, 255, 10, 20, 30, 255];
  assert.deepEqual([z.w, z.h, ...z.rgba], [4, 3, ...row, ...row, ...row]);
  // 16-bit, in tiles, or LZW with nothing readable in it: not read here (null, so the caller looks for a JPEG preview instead)
  const odd = (bits, comp, data) => { const f = buildTiff([{ tags: { 256: [3, [1]], 257: [3, [1]], 258: [3, [bits]], 259: [3, [comp]], 262: [3, [1]] }, data: { 273: data } }]); return io.tiffRGBA(io.tiff(f), f); };
  assert.equal(odd(16, 1, new Uint8Array([0, 0])), null);
  assert.equal(odd(8, 5, new Uint8Array([255, 255])), null);
});

test('DNG: the biggest JPEG preview, never the raw (lossless JPEG) picture', () => {
  const jpg = n => { const b = new Uint8Array(n); b[0] = 0xff; b[1] = 0xd8; return b; };
  const dng = buildTiff([{
    tags: { 256: [3, [256]], 257: [3, [171]], 258: [3, [8, 8, 8]], 259: [3, [1]], 262: [3, [2]], 274: [3, [8]], 50706: [1, [1, 6, 0, 0]] },
    data: { 273: new Uint8Array(30) },                                                                   // (the small uncompressed thumbnail)
    subs: [
      { tags: { 254: [4, [0]], 256: [4, [4032]], 257: [4, [3024]], 259: [3, [7]], 262: [3, [34892]] }, data: { 273: jpg(500) } },     // ProRAW: LinearRaw, lossless JPEG
      { tags: { 254: [4, [1]], 256: [3, [1024]], 257: [3, [768]], 259: [3, [7]], 262: [3, [6]] }, data: { 273: jpg(120) } },        // preview
      { tags: { 254: [4, [1]], 256: [3, [2016]], 257: [3, [1512]], 259: [3, [7]], 262: [3, [6]] }, data: { 273: jpg(200) } },       // larger preview
    ],
  }]);
  const t = io.tiff(dng);
  assert.ok(t.dng);
  assert.equal(t.orientation, 8);
  const list = io.jpegPreviews(t, dng);
  assert.equal(list.length, 2);
  assert.deepEqual(list.map(x => x[1]), [200, 120]);
  // JPEGInterchangeFormat (513 / 514) counts too
  const old = buildTiff([{ tags: { 256: [3, [10]], 257: [3, [10]], 50706: [1, [1, 1, 0, 0]] }, data: { 513: jpg(40) } }]);
  assert.deepEqual(io.jpegPreviews(io.tiff(old), old).map(x => x[1]), [40]);
});

test('a broken TIFF never throws or loops', () => {
  const loop = buildTiff([{ tags: { 256: [3, [1]], 257: [3, [1]] }, data: { 273: new Uint8Array(2) } }]);
  new DataView(loop.buffer).setUint32(4, 8, true);
  assert.doesNotThrow(() => io.tiff(loop));
  assert.doesNotThrow(() => io.tiff(new Uint8Array([0x49, 0x49, 42, 0, 0xff, 0xff, 0xff, 0x0f, 0, 0, 0, 0])));
});

test('isHevc: hvc1 / hev1 codec tags', () => {
  const box = s => new Uint8Array(Buffer.concat([Buffer.alloc(40), Buffer.from(s), Buffer.alloc(40)]));
  assert.ok(io.isHevc(box('stsd....hvc1')));
  assert.ok(io.isHevc(box('stsd....hev1')));
  assert.ok(!io.isHevc(box('stsd....avc1')));
});

test('pairs: no .AAE, a Live Photo gives its photo', () => {
  const f = name => ({ name });
  const r = io.pairs([f('IMG_0001.HEIC'), f('IMG_0001.MOV'), f('IMG_0001.AAE'), f('IMG_0002.MOV'), f('IMG_0003.JPG'), f('img_0003.mov')]);
  assert.deepEqual(r.keep.map(x => x.name), ['IMG_0001.HEIC', 'IMG_0002.MOV', 'IMG_0003.JPG']);
  assert.equal(r.live, 2);
});

test('heifDepth: a Portrait photo\'s depth picture becomes a HEIC of its own; a photo without one gives null', () => {
  const fx = n => fs.readFileSync(path.join(__dirname, 'regress', 'fixtures', n));
  const pug = io.heif(fx('portrait-pug.heic'));
  const aux = [...pug.items.values()].find(it => io.auxType(pug, it) === 'urn:mpeg:hevc:2015:auxid:2');
  assert.ok(aux && aux.refs.auxl.includes(pug.primary), 'no depth item tied to the main picture');
  const d = io.heifDepth(fx('portrait-pug.heic'));
  assert.equal(d.near, 'bright');                                  // (Apple: disparity)
  assert.equal(io.sniff(d.file), 'heic');
  const h = io.heif(d.file), it = h.items.get(h.primary);
  assert.equal(it.type, 'hvc1');
  assert.deepEqual(it.props.map(p => h.prop(p.index).type).sort(), ['hvcC', 'irot', 'ispe', 'pixi']);      // (its own rotation kept, auxC dropped)
  assert.deepEqual(h.data(h.primary), pug.data(aux.id));          // (the coded picture copied byte for byte)
  assert.equal(io.heifDepth(fx('example.heic')), null);
  assert.equal(io.heifDepth(new Uint8Array(64)), null);
});
