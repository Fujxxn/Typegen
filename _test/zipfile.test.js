// TGZip (zipfile.js): the container of large project files. node --test _test/zipfile.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const TGZip = require('../zipfile.js');

const bytes = (n, s = 7) => { const a = new Uint8Array(n); for (let i = 0, x = s; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; a[i] = x >> 16; } return a; };
const read = async (zip, name) => new Uint8Array(await (await zip.blob(name)).arrayBuffer());
const make = list => TGZip.write(list.map(([name, data]) => ({ name, blob: new Blob([data]) })));

test('what goes in comes out: empty, one byte, past 64 KB, a name in Arabic, text', async () => {
  const list = [['project.json', '{"app":"typegen"}'], ['media/empty', bytes(0)], ['media/one', bytes(1)], ['media/big', bytes(70000)], ['media/صورة.png', bytes(300, 3)]];
  const zip = await TGZip.open(await make(list));
  assert.deepStrictEqual(zip.names, list.map(x => x[0]));
  for (const [name, data] of list) assert.deepStrictEqual(await read(zip, name), typeof data === 'string' ? new TextEncoder().encode(data) : data, name);
});

test('the pictures are kept as parts, not joined in memory', async () => {
  const big = new Blob([bytes(50000)]);
  let whole = 0;
  const ab = Blob.prototype.arrayBuffer;
  big.arrayBuffer = function () { whole++; return ab.call(this); };
  await TGZip.write([{ name: 'a', blob: big }]);
  assert.strictEqual(whole, 0, 'the whole file was read at once');
});

test('CRC-32 is the usual one', () => { assert.strictEqual(TGZip.crc32(new TextEncoder().encode('123456789')), 0xcbf43926); });

test('a changed byte is found', async () => {
  const u = new Uint8Array(await (await make([['project.json', '{}'], ['media/x', bytes(5000)]])).arrayBuffer());
  u[2000] ^= 1;
  const zip = await TGZip.open(new Blob([u]));
  await assert.rejects(() => zip.blob('media/x', { check: true }), /damaged/);
});

test('a file cut short, and one that is no zip, are refused', async () => {
  const u = new Uint8Array(await (await make([['project.json', '{}'], ['media/x', bytes(5000)]])).arrayBuffer());
  await assert.rejects(() => TGZip.open(new Blob([u.slice(0, 3000)])), /not complete|not a/i);
  await assert.rejects(() => TGZip.open(new Blob([bytes(400)])), /not a/i);
  await assert.rejects(() => TGZip.open(new Blob([])), /not a/i);
});

test('a name that climbs out of the file, or comes twice, is refused', async () => {
  await assert.rejects(() => make([['../x', 'a']]), /name/);
  await assert.rejects(() => make([['a', 'a'], ['a', 'b']]), /name/);
  const good = new Uint8Array(await (await make([['ab/x', 'a']])).arrayBuffer());
  const t = Buffer.from(good).toString('latin1').split('ab/x').join('../x');
  await assert.rejects(() => TGZip.open(new Blob([Buffer.from(t, 'latin1')])), /name/);
});

test('an entry that is said to run past the end is refused', async () => {
  const u = Buffer.from(await (await make([['project.json', '{}']])).arrayBuffer());
  const at = u.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  u.writeUInt32LE(900000, at + 20); u.writeUInt32LE(900000, at + 24);
  await assert.rejects(() => TGZip.open(new Blob([u])), /not complete/i);
});

test('a name that is not there', async () => {
  const zip = await TGZip.open(await make([['a', 'x']]));
  assert.strictEqual(zip.has('b'), false);
  await assert.rejects(() => zip.blob('b'), /no “b”/);
});

test('ZIP64 records are read', async () => {
  // a stored zip whose directory says every size and place through the 64-bit extra field
  const data = bytes(1000), name = Buffer.from('media/x'), crc = TGZip.crc32(data), out = [];
  const u16 = v => { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b; }, u32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; }, u64 = v => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b; };
  const local = Buffer.concat([u32(0x04034b50), u16(45), u16(0x800), u16(0), u32(0), u32(crc), u32(0xffffffff), u32(0xffffffff), u16(name.length), u16(20), name, u16(1), u16(16), u64(1000), u64(1000)]);
  out.push(local, Buffer.from(data));
  const cd = Buffer.concat([u32(0x02014b50), u16(45), u16(45), u16(0x800), u16(0), u32(0), u32(crc), u32(0xffffffff), u32(0xffffffff), u16(name.length), u16(28), u16(0), u16(0), u16(0), u32(0), u32(0xffffffff), name, u16(1), u16(24), u64(1000), u64(1000), u64(0)]);
  const at = local.length + 1000, end64 = at + cd.length;
  out.push(cd, Buffer.concat([u32(0x06064b50), u64(44), u16(45), u16(45), u32(0), u32(0), u64(1), u64(1), u64(cd.length), u64(at)]), Buffer.concat([u32(0x07064b50), u32(0), u64(end64), u32(1)]),
    Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(0xffff), u16(0xffff), u32(0xffffffff), u32(0xffffffff), u16(0)]));
  const zip = await TGZip.open(new Blob(out));
  assert.deepStrictEqual(await read(zip, 'media/x'), data);
});

test('ZIP64 is written when a place needs it', () => {
  const r = TGZip.records([{ name: 'a', size: 5e9, crc: 1 }, { name: 'b', size: 10, crc: 2 }]);
  assert.ok(r.zip64, 'not a ZIP64 file');
  assert.strictEqual(r.at[1] > 5e9, true);
});

test('Windows\' own tar reads it', async t => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tgz-')), 'p.zip');
  fs.writeFileSync(f, Buffer.from(await (await make([['project.json', '{}'], ['media/x', bytes(900)]])).arrayBuffer()));
  const r = cp.spawnSync(process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'tar', ['-tf', f], { encoding: 'utf8' });
  if (r.error || (process.platform !== 'win32' && /not look like a tar/.test(r.stderr))) return t.skip('no tar that reads zips here');      // (GNU tar does not; Windows' bsdtar does)
  assert.deepStrictEqual(r.stdout.trim().split(/\r?\n/), ['project.json', 'media/x'], r.stderr);
});
