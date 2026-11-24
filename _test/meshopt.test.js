// TGMeshopt (meshopt.js): streams packed as EXT_meshopt_compression describes are read back. Run: node --test _test/meshopt.test.js
const test = require('node:test'), assert = require('node:assert');
const M = require('../meshopt.js'), IO = require('../model-io.js');

const zig = d => ((d << 1) ^ (d >> 7)) & 255;
// a packer for the test: every group raw (mode 3), zero (0), or as 4-bit values (2) when they fit
function pack(bytes, count, stride) {
  const out = [0xa0], most = Math.min(Math.floor(0x2000 / stride) & ~15, 256), last = Array.from(bytes.slice(0, stride)), first = last.slice();
  for (let at = 0; at < count; at += most) {
    const n = Math.min(count - at, most), groups = (n + 15) >> 4, cols = [];
    for (let b = 0; b < stride; b++) { const d = new Array(groups * 16).fill(0); for (let e = 0; e < n; e++) { const v = bytes[(at + e) * stride + b]; d[e] = zig(((v - last[b] + 128) & 255) - 128); last[b] = v; } cols.push(d); }
    for (const d of cols) {
      const modes = [], data = [];
      for (let g = 0; g < groups; g++) {
        const x = d.slice(g * 16, g * 16 + 16);
        if (x.every(v => v === 0)) { modes.push(0); continue; }
        const big = x.filter(v => v >= 15).length;
        if (big < 4) { modes.push(2); for (let m = 0; m < 16; m += 2) data.push((Math.min(15, x[m]) << 4) | Math.min(15, x[m + 1])); for (const v of x) if (v >= 15) data.push(v); }
        else { modes.push(3); data.push(...x); }
      }
      for (let k = 0; k < (groups + 3) >> 2; k++) { let v = 0; for (let j = 0; j < 4; j++) v |= (modes[k * 4 + j] || 0) << (j * 2); out.push(v); }
      out.push(...data);
    }
  }
  return Uint8Array.from([...out, ...first]);
}
test('attributes: several blocks, every byte comes back', () => {
  const count = 700, stride = 12, src = new Uint8Array(count * stride), dv = new DataView(src.buffer);
  for (let i = 0; i < count; i++) { dv.setFloat32(i * 12, Math.sin(i / 9) * 5, true); dv.setUint32(i * 12 + 4, i * 3, true); }
  assert.deepStrictEqual(M.decode(pack(src, count, stride), { count, byteStride: stride, mode: 'ATTRIBUTES' }), src);
});
test('triangles: new points, a shared edge, a restart', () => {
  const codes = [0xf0, 0x00, 0xfe], data = [0x00], aux = new Array(16).fill(0);
  const out = M.decode(Uint8Array.from([0xe1, ...codes, ...data, ...aux]), { count: 9, byteStride: 2, mode: 'TRIANGLES' });
  assert.deepStrictEqual([...new Uint16Array(out.buffer)], [0, 1, 2, 0, 2, 3, 0, 1, 2]);
});
test('indices and the octahedral filter', () => {
  const out = M.decode(Uint8Array.from([0xd1, 2 << 1, 2 << 1, 6 << 1, 0, 0, 0, 0]), { count: 3, byteStride: 4, mode: 'INDICES' });
  assert.deepStrictEqual([...new Uint32Array(out.buffer)], [1, 2, 5]);
  const n = M.decode(pack(Uint8Array.from([0, 0, 127, 0, 127, 0, 127, 0]), 2, 4), { count: 2, byteStride: 4, mode: 'ATTRIBUTES', filter: 'OCTAHEDRAL' });
  assert.deepStrictEqual([...new Int8Array(n.buffer)], [0, 0, 127, 0, 127, 0, 0, 0]);
});
test('a glTF packed with meshopt reads as the plain one; Draco says so', () => {
  const pos = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], P = new Uint8Array(Float32Array.from(pos).buffer), pk = pack(P, 4, 12);
  const ix = Uint8Array.from([0xe1, 0xf0, 0x00, ...new Array(16).fill(0)]), off = (pk.length + 3) & ~3, bin = new Uint8Array(off + ix.length);
  bin.set(pk, 0); bin.set(ix, off);
  const x = (byteOffset, byteLength, byteStride, count, mode) => ({ buffer: 1, byteLength: count * byteStride, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset, byteLength, byteStride, count, mode } } });
  const doc = { asset: { version: '2.0' }, extensionsRequired: ['EXT_meshopt_compression'], buffers: [{ byteLength: bin.length }, { byteLength: 64 }], bufferViews: [x(0, pk.length, 12, 4, 'ATTRIBUTES'), x(off, ix.length, 2, 6, 'TRIANGLES')],
    accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3' }, { bufferView: 1, componentType: 5123, count: 6, type: 'SCALAR' }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0 };
  const o = IO.parseGLTF(doc, null, bin).objects[0];
  assert.strictEqual(o.mesh.idx.length, 6);
  assert.deepStrictEqual([...new Set(o.mesh.pos.map(v => Math.abs(v)))].sort(), [0, 1]);
  assert.throws(() => IO.parseGLTF({ ...doc, extensionsRequired: ['KHR_draco_mesh_compression'] }), /Draco/);
});
