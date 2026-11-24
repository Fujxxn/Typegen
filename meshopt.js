/* TGMeshopt: reads glTF buffers packed with EXT_meshopt_compression (Tripo, gltfpack and many web models), written from the
   extension's specification. decode(bytes, { count, byteStride, mode, filter }) -> Uint8Array of count * byteStride bytes.
   Modes: ATTRIBUTES (bytes of each column as zigzag deltas in groups of 16), TRIANGLES (edge / vertex fifos), INDICES;
   filters: OCTAHEDRAL (normals), QUATERNION, EXPONENTIAL. No DOM. Test: node --test _test/meshopt.test.js */
(function () {
'use strict';

const unzig = v => (v & 1 ? ~(v >>> 1) : v >>> 1);

function attributes(src, count, stride) {
  if (src[0] !== 0xa0) throw new Error('meshopt: an unknown vertex stream');
  const out = new Uint8Array(count * stride), most = Math.min(Math.floor(0x2000 / stride) & ~15, 256), deltas = new Uint8Array(most * stride);
  const last = src.slice(src.length - stride);      // (the stream ends with the first element's own bytes)
  let at = 1;
  for (let first = 0; first < count; first += most) {
    const n = Math.min(count - first, most), groups = (n + 15) >> 4, head = (groups + 3) >> 2;
    for (let b = 0; b < stride; b++) {
      const bits = at;
      at += head;
      for (let g = 0; g < groups; g++) {
        const mode = (src[bits + (g >> 2)] >>> ((g & 3) << 1)) & 3, base = at;
        if (mode === 1) at += 4; else if (mode === 2) at += 8; else if (mode === 3) at += 16;
        for (let m = 0; m < 16; m++) {
          let d = 0;
          if (mode === 1) { d = (src[base + (m >> 2)] >>> (6 - ((m & 3) << 1))) & 3; if (d === 3) d = src[at++]; }
          else if (mode === 2) { d = (src[base + (m >> 1)] >>> (4 - ((m & 1) << 2))) & 15; if (d === 15) d = src[at++]; }
          else if (mode === 3) d = src[base + m];
          const e = (g << 4) + m;
          if (e < n) deltas[e * stride + b] = d;
        }
      }
    }
    for (let e = 0; e < n; e++) for (let b = 0; b < stride; b++) {
      last[b] = (last[b] + unzig(deltas[e * stride + b])) & 255;
      out[(first + e) * stride + b] = last[b];
    }
  }
  return out;
}

function leb(src, st) {
  let n = 0;
  for (let i = 0; ; i += 7) { const b = src[st.at++]; n |= (b & 127) << i; if (b < 128) return n >>> 0; }
}
function indicesOut(count, stride) {
  const out = new Uint8Array(count * stride), dv = new DataView(out.buffer);
  return { out, put: stride === 2 ? (i, v) => dv.setUint16(i * 2, v, true) : (i, v) => dv.setUint32(i * 4, v, true) };
}
function triangles(src, count, stride) {
  if (src[0] !== 0xe1) throw new Error('meshopt: an unknown triangle stream');
  const { out, put } = indicesOut(count, stride), tri = count / 3, st = { at: 1 + tri }, aux = src.length - 16;
  const edges = new Uint32Array(32), verts = new Uint32Array(16);
  const push = (fifo, v) => { fifo.copyWithin(1, 0); fifo[0] = v; };
  let next = 0, last = 0;
  const free = () => (last = (last + unzig(leb(src, st))) >>> 0);
  for (let t = 0; t < tri; t++) {
    const code = src[1 + t], hi = code >>> 4, lo = code & 15;
    let a, b, c;
    if (hi < 15) {
      a = edges[hi * 2]; b = edges[hi * 2 + 1];
      if (lo === 0) { c = next++; push(verts, c); }
      else if (lo < 13) c = verts[lo];
      else { c = lo === 13 ? (last = (last - 1) >>> 0) : lo === 14 ? (last = (last + 1) >>> 0) : free(); push(verts, c); }
      push(edges, b); push(edges, c); push(edges, c); push(edges, a);
    } else {
      const e = lo < 14 ? src[aux + lo] : src[st.at++], z = e >>> 4, w = e & 15;
      if (lo < 14) {
        a = next++; b = z === 0 ? next++ : verts[z - 1]; c = w === 0 ? next++ : verts[w - 1];
        push(verts, a); if (z === 0) push(verts, b); if (w === 0) push(verts, c);
      } else {
        if (e === 0) next = 0;
        a = lo === 14 ? next++ : free();
        b = z === 0 ? next++ : z === 15 ? free() : verts[z - 1];
        c = w === 0 ? next++ : w === 15 ? free() : verts[w - 1];
        push(verts, a); if (z === 0 || z === 15) push(verts, b); if (w === 0 || w === 15) push(verts, c);
      }
      push(edges, a); push(edges, b); push(edges, b); push(edges, c); push(edges, c); push(edges, a);
    }
    put(t * 3, a); put(t * 3 + 1, b); put(t * 3 + 2, c);
  }
  return out;
}
function sequence(src, count, stride) {
  if (src[0] !== 0xd1) throw new Error('meshopt: an unknown index stream');
  const { out, put } = indicesOut(count, stride), st = { at: 1 }, last = [0, 0];
  for (let i = 0; i < count; i++) { const v = leb(src, st), k = v & 1; last[k] = (last[k] + unzig(v >>> 1)) >>> 0; put(i, last[k]); }
  return out;
}

function octahedral(out, count, stride) {
  const A = stride === 4 ? new Int8Array(out.buffer) : new Int16Array(out.buffer), max = stride === 4 ? 127 : 32767;
  for (let i = 0; i < count * 4; i += 4) {
    const one = A[i + 2] || 1;
    let x = A[i] / one, y = A[i + 1] / one;
    const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0);
    x -= x >= 0 ? t : -t; y -= y >= 0 ? t : -t;
    const h = max / (Math.hypot(x, y, z) || 1);
    A[i] = Math.round(x * h); A[i + 1] = Math.round(y * h); A[i + 2] = Math.round(z * h);
  }
}
function quaternion(out, count) {
  const A = new Int16Array(out.buffer);
  for (let i = 0; i < count * 4; i += 4) {
    const w = A[i + 3], most = w & 3, s = Math.SQRT1_2 / (w | 3), x = A[i] * s, y = A[i + 1] * s, z = A[i + 2] * s, q = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
    A[i + ((most + 1) & 3)] = Math.round(x * 32767); A[i + ((most + 2) & 3)] = Math.round(y * 32767); A[i + ((most + 3) & 3)] = Math.round(z * 32767); A[i + most] = Math.round(q * 32767);
  }
}
function exponential(out) {
  const dv = new DataView(out.buffer);
  for (let i = 0; i + 3 < out.length; i += 4) { const v = dv.getInt32(i, true); dv.setFloat32(i, Math.pow(2, v >> 24) * ((v << 8) >> 8), true); }
}

function decode(src, o) {
  const { count, byteStride, mode, filter } = o;
  const out = mode === 'TRIANGLES' ? triangles(src, count, byteStride) : mode === 'INDICES' ? sequence(src, count, byteStride) : attributes(src, count, byteStride);
  if (filter === 'OCTAHEDRAL') octahedral(out, count, byteStride);
  else if (filter === 'QUATERNION') quaternion(out, count);
  else if (filter === 'EXPONENTIAL') exponential(out);
  return out;
}

const TGMeshopt = { decode };
if (typeof module !== 'undefined') module.exports = TGMeshopt; else window.TGMeshopt = TGMeshopt;
})();
