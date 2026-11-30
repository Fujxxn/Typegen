'use strict';
// TGPrintMeta: dpi written into PNG / JPEG bytes, units and print settings
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const P = require('../printmeta.js');

// a tiny valid PNG (1 × 1 px, RGBA), optionally with a pHYs chunk already in it
function png(withPhys) {
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8);
    b.writeUInt32BE(P.crc32(b, 4, 8 + data.length), 8 + data.length);
    return b;
  };
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  const phys = Buffer.alloc(9); phys.writeUInt32BE(2835, 0); phys.writeUInt32BE(2835, 4); phys[8] = 1;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    ...(withPhys ? [chunk('pHYs', phys)] : []), chunk('IDAT', zlib.deflateSync(Buffer.from([0, 255, 0, 0, 255]))), chunk('IEND', Buffer.alloc(0))]));
}
function chunks(b) {
  const out = [];
  for (let i = 8; i < b.length;) {
    const len = Buffer.from(b.buffer, b.byteOffset).readUInt32BE(i), type = Buffer.from(b.subarray(i + 4, i + 8)).toString('latin1');
    assert.strictEqual(Buffer.from(b.subarray(i + 8 + len, i + 12 + len)).readUInt32BE(0), P.crc32(b, i + 4, i + 8 + len), type + ' CRC');
    out.push(type); i += 12 + len;
  }
  return out;
}

test('crc32 matches the PNG specification value', () => {
  assert.strictEqual(P.crc32(new TextEncoder().encode('IEND')), 0xae426082);
});

test('pngDpi puts one pHYs right after IHDR, with valid CRCs', () => {
  const out = P.pngDpi(png(false), 300);
  assert.deepStrictEqual(chunks(out), ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  assert.strictEqual(P.pngReadDpi(out), 300);
  assert.strictEqual(P.pngReadDpi(png(false)), null);
});

test('pngDpi replaces an old pHYs instead of adding a second', () => {
  const old = png(true);
  assert.strictEqual(P.pngReadDpi(old), 72.01);
  const out = P.pngDpi(old, 600);
  assert.deepStrictEqual(chunks(out), ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  assert.strictEqual(P.pngReadDpi(out), 600);
  assert.strictEqual(out.length, old.length);
});

test('pngDpi leaves bytes that are not a PNG alone', () => {
  const junk = new Uint8Array([1, 2, 3]);
  assert.strictEqual(P.pngDpi(junk, 300), junk);
});

test('jpegDpi sets the JFIF density, or inserts a JFIF header', () => {
  const jfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
  const a = P.jpegDpi(jfif, 300);
  assert.strictEqual(a.length, jfif.length);
  assert.strictEqual(P.jpegReadDpi(a), 300);
  assert.strictEqual(P.jpegReadDpi(jfif), null);      // (units 0: an aspect ratio, no dpi)
  const bare = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0, 2, 0xff, 0xd9]);
  const b = P.jpegDpi(bare, 350);
  assert.strictEqual(b.length, bare.length + 18);
  assert.strictEqual(P.jpegReadDpi(b), 350);
  assert.deepStrictEqual([...b.subarray(20)], [0xff, 0xdb, 0, 2, 0xff, 0xd9]);
});

test('units: a business card at 300 dpi', () => {
  assert.strictEqual(Math.round(P.toPx(3.5, 'in', 300)), 1050);
  assert.strictEqual(Math.round(P.toPx(85, 'mm', 300)), 1004);
  assert.strictEqual(P.fmt(P.fromPx(1050, 'in', 300)), '3.5');
  assert.strictEqual(P.fmt(P.fromPx(P.toPx(3, 'mm', 300), 'mm', 300)), '3');
  assert.strictEqual(P.toPx(12, 'px', 300), 12);
  assert.strictEqual(P.toPx(252, 'pt', 300), 1050);      // (Illustrator's Business Card: 252 × 144 pt)
  assert.strictEqual(Math.round(P.toPx(8.5, 'cm', 300)), 1004);
});

test('clean keeps a valid print setting and refuses others', () => {
  assert.deepStrictEqual(P.clean({ unit: 'mm', dpi: '300', bleed: 3, safe: 4, junk: 1 }), { unit: 'mm', dpi: 300, bleed: 3, safe: 4 });
  assert.deepStrictEqual(P.clean({ unit: 'in', dpi: -5, bleed: 'x' }), { unit: 'in', dpi: 1, bleed: 0, safe: 0 });
  assert.strictEqual(P.clean({ unit: 'yd' }), null);
  assert.strictEqual(P.clean(null), null);
});
