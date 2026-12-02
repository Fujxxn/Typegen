// hdrimage.js: HDRI files read to half floats (Radiance .hdr, OpenEXR scanline NONE / ZIP / ZIPS, half or float), wide
// ones brought down by rows while reading. Fixtures: blender -b -P _test/tools/make-hdr-fixtures.py
// node --test _test/hdrimage.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const T = require('../hdrimage.js');
const FX = path.join(__dirname, 'regress', 'fixtures', 'hdr');
const file = n => new Uint8Array(fs.readFileSync(path.join(FX, n)));
// the fixture's pixels, y from the top
const want = (x, y) => [(x + 1) / 8, (y + 1) / 2, 0.01 * (x + y) + 0.002];
const at = (img, x, y, c) => T.halfToFloat(img.data[(y * img.w + x) * 3 + c]);
function same(img, tol) {
  assert.equal(img.w, 24); assert.equal(img.h, 12);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 24; x++) for (let c = 0; c < 3; c++) {
    const e = want(x, y)[c], g = at(img, x, y, c);
    assert.ok(Math.abs(g - e) <= tol(e, Math.max(...want(x, y))), `(${x}, ${y}) channel ${c}: ${g} vs ${e}`);
  }
}
const halfTol = e => Math.max(Math.abs(e) * 2 ** -10, 1e-4) * 1.01;

// (RGBE shares one exponent per pixel: a channel is as precise as 1/256 of the pixel's brightest one)
test('rgbe reads known pixels', async () => same(await T.read(file('rgbe.hdr'), 'rgbe.hdr'), (e, top) => top / 128 + 1e-4));
for (const n of ['none', 'zip', 'zips', 'float']) {
  test(`exr ${n} reads known pixels`, async () => same(await T.read(file(n + '.exr'), n + '.exr'), halfTol));
}
test('exr piz says it is not supported', async () => {
  await assert.rejects(T.read(file('piz.exr'), 'piz.exr'), /EXR compression PIZ is not supported/);
});
test('exr unsupported compression names it', async () => {
  const b = file('none.exr'), s = Buffer.from(b).toString('latin1'), i = s.indexOf('compression\0compression\0') + 'compression\0compression\0'.length + 4;
  b[i] = 5;      // PXR24
  await assert.rejects(T.read(b, 'x.exr'), /EXR compression PXR24 is not supported/);
});
test('not an hdri says so', async () => {
  await assert.rejects(T.read(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), 'x.png'), /not an \.hdr or \.exr/);
});

// a scanline EXR with no compression, half RGB, written here
function exrNone(w, h, px) {
  const parts = [], str = s => Buffer.from(s + '\0', 'latin1');
  const attr = (name, type, val) => { const sz = Buffer.alloc(4); sz.writeInt32LE(val.length); parts.push(str(name), str(type), sz, val); };
  const ch = Buffer.concat(['B', 'G', 'R'].map(c => { const b = Buffer.alloc(16); b.writeInt32LE(1, 0); b.writeInt32LE(1, 8); b.writeInt32LE(1, 12); return Buffer.concat([str(c), b]); }).concat([Buffer.from([0])]));
  const box = Buffer.alloc(16); box.writeInt32LE(0, 0); box.writeInt32LE(0, 4); box.writeInt32LE(w - 1, 8); box.writeInt32LE(h - 1, 12);
  attr('channels', 'chlist', ch); attr('compression', 'compression', Buffer.from([0])); attr('dataWindow', 'box2i', box); attr('displayWindow', 'box2i', box);
  attr('lineOrder', 'lineOrder', Buffer.from([0])); attr('pixelAspectRatio', 'float', Buffer.from(new Float32Array([1]).buffer));
  const c2 = Buffer.alloc(8); c2.writeFloatLE(0, 0); c2.writeFloatLE(0, 4); attr('screenWindowCenter', 'v2f', c2); attr('screenWindowWidth', 'float', Buffer.from(new Float32Array([1]).buffer));
  const head = Buffer.concat([Buffer.from([0x76, 0x2f, 0x31, 0x01, 2, 0, 0, 0]), ...parts, Buffer.from([0])]);
  const line = 8 + w * 3 * 2, table = Buffer.alloc(8 * h), body = [];
  for (let y = 0; y < h; y++) {
    table.writeBigUInt64LE(BigInt(head.length + 8 * h + y * line), y * 8);
    const b = Buffer.alloc(line); b.writeInt32LE(y, 0); b.writeInt32LE(w * 6, 4);
    for (let c = 0; c < 3; c++) for (let x = 0; x < w; x++) b.writeUInt16LE(T.floatToHalf(px(x, y)[2 - c]), 8 + (c * w + x) * 2);
    body.push(b);
  }
  return new Uint8Array(Buffer.concat([head, table, ...body]));
}
test('exr-big-rows: a wide picture is brought down while reading, never held whole as floats', async () => {
  const W = 8192, H = 16, bytes = exrNone(W, H, (x, y) => [x / W, y / H, 0.5]);
  let most = 0;
  T._alloc = (n, Type) => { if (Type === Float32Array) most = Math.max(most, n); return new Type(n); };
  try {
    const img = await T.read(bytes, 'big.exr', { maxW: 4096 });
    assert.equal(img.w, 4096); assert.equal(img.h, 8);
    assert.ok(Math.abs(T.halfToFloat(img.data[(3 * 4096 + 1000) * 3]) - (2000.5 / W)) < 2e-3, 'averaged across');
    assert.ok(Math.abs(T.halfToFloat(img.data[(3 * 4096 + 1000) * 3 + 1]) - (6.5 / H)) < 2e-3, 'averaged down');
    assert.ok(most > 0 && most < W * H * 3, 'largest float array ' + most);
  } finally { T._alloc = null; }
});
