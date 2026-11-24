/* TGModelIO: 3D models in and out of a 3D frame. OBJ (+ MTL) and glTF / GLB read into Typegen scene objects (Blender's
   axes: Z up), and a scene written as GLB that Blender opens unchanged. No DOM.
   Test (with real Blender round trips when it is installed): node --test _test/model-io.test.js */
(function () {
'use strict';

/* ---------------- colour ---------------- */
const toSrgb = c => c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
const toLinear = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
const clamp01 = v => Math.min(1, Math.max(0, +v || 0));
function hexFromLinear(rgb) {
  return '#' + [0, 1, 2].map(i => Math.round(toSrgb(clamp01(rgb[i])) * 255).toString(16).padStart(2, '0')).join('');
}
function linearFromHex(hex) {
  const h = String(hex || '#cccccc').replace('#', ''), f = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
  return [0, 2, 4].map(i => toLinear(parseInt(f.slice(i, i + 2), 16) / 255));
}

/* ---------------- axes ---------------- */
const yUpToZUp = (x, y, z) => [x, -z, y];
const zUpToYUp = (x, y, z) => [x, z, -y];

/* ---------------- matrices (column-major, as glTF) ---------------- */
const IDENT = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function fromTRS(t, q, s) {
  const [x, y, z, w] = q, [sx, sy, sz] = s;
  return [
    (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0,
    (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0,
    (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    t[0], t[1], t[2], 1,
  ];
}
const Y2Z = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
const Z2Y = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];
const det3 = m => m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
function quatFromBasis(m) {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const tr = a + e + i;
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; }
  else if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; }
  else if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; }
  else { const s = Math.sqrt(1 + i - a - e) * 2; q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s]; }
  const l = Math.hypot(...q) || 1;
  q = q.map(v => v / l);
  return q[3] < 0 ? q.map(v => -v) : q;
}
function decompose(m) {
  const cols = [0, 1, 2].map(c => [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]]);
  const s = cols.map(v => Math.hypot(...v));
  if (s.some(v => v < 1e-12)) return null;
  if (det3(m) < 0) s[0] = -s[0];
  const n = cols.map((v, k) => v.map(x => x / s[k]));
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  if (Math.abs(dot(n[0], n[1])) > 1e-5 || Math.abs(dot(n[0], n[2])) > 1e-5 || Math.abs(dot(n[1], n[2])) > 1e-5) return null;
  if (Math.abs(m[3]) + Math.abs(m[7]) + Math.abs(m[11]) > 1e-9 || Math.abs(m[15] - 1) > 1e-9) return null;
  const rot = quatFromBasis([n[0][0], n[0][1], n[0][2], 0, n[1][0], n[1][1], n[1][2], 0, n[2][0], n[2][1], n[2][2], 0, 0, 0, 0, 1]);
  return { pos: [m[12], m[13], m[14]], rot, scale: s };
}
function invTranspose3(m) {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g);
  const G = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d;
  const det = a * A + b * B + c * C || 1;
  return [A / det, B / det, C / det, D / det, E / det, F / det, G / det, H / det, I / det];
}

/* ---------------- mesh helpers ---------------- */
function smoothNormals(pos, idx, nrm, need) {
  const acc = new Float64Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const [i, j, k] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
    const ux = pos[j] - pos[i], uy = pos[j + 1] - pos[i + 1], uz = pos[j + 2] - pos[i + 2];
    const vx = pos[k] - pos[i], vy = pos[k + 1] - pos[i + 1], vz = pos[k + 2] - pos[i + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const p of [i, j, k]) for (let a = 0; a < 3; a++) acc[p + a] += n[a];
  }
  for (let v = 0; v < pos.length / 3; v++) {
    if (need && !need[v]) continue;
    const l = Math.hypot(acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]) || 1;
    for (let a = 0; a < 3; a++) nrm[v * 3 + a] = acc[v * 3 + a] / l;
  }
  return nrm;
}
function unweld(pos, idx) {
  const p = [], t = [];
  for (let k = 0; k < idx.length; k++) { const i = idx[k] * 3; p.push(pos[i], pos[i + 1], pos[i + 2]); t.push(k); }
  return { pos: p, idx: t };
}
let seq = 0;
const newId = () => 'imp' + (++seq).toString(36) + Math.random().toString(36).slice(2, 6);
function uniqueNamer() {
  const used = new Set();
  return base => {
    let name = base, n = 0;
    while (used.has(name)) name = base + '.' + String(++n).padStart(3, '0');
    used.add(name);
    return name;
  };
}
function meshObject(name, mesh, mat, trs) {
  const o = {
    id: newId(), type: 'mesh', name,
    pos: trs ? trs.pos : [0, 0, 0], rot: trs ? trs.rot : [0, 0, 0, 1], scale: trs ? trs.scale : [1, 1, 1],
    color: mat.color, rough: mat.rough, metal: mat.metal, mesh,
  };
  return wear(o, mat);
}
// a material's see-through and pictures on an object: tex (base colour), maps: { normal, rough, metal, emit } as
// { tex, ch?, scale? } (indices into textures), emissive (colour), material (its name)
function wear(o, mat) {
  if (mat.alpha != null && mat.alpha < 0.999) o.alpha = mat.alpha;
  if (mat.name) o.material = mat.name;
  if (!o.mesh.uv) { if (mat.emissive && !(mat.maps && mat.maps.emit)) o.emissive = mat.emissive; return o; }
  if (mat.tex != null) o.tex = mat.tex;
  if (mat.maps && Object.keys(mat.maps).length) o.maps = Object.fromEntries(Object.entries(mat.maps).map(([k, m]) => [k, { ...m }]));
  if (mat.emissive) o.emissive = mat.emissive;
  return o;
}
const DEFAULT_MAT = () => ({ color: hexFromLinear([0.8, 0.8, 0.8]), rough: 0.5, metal: 0 });

/* ---------------- OBJ + MTL ---------------- */
// textures (optional): a list the pictures named are added to, one per file ({ name }); materials then get tex / maps
function parseMTL(text, textures) {
  const mats = {};
  const pic = rest => {                    // (the file's name comes after the options: -s 1 1 1, -bm 0.5, -clamp on…)
    const t = rest.slice();
    while (t.length && /^-/.test(t[0])) { t.shift(); while (t.length > 1 && (/^[-+.\d]/.test(t[0]) || /^(on|off)$/i.test(t[0]) || t[0].length === 1)) t.shift(); }
    const name = t.join(' ').split(/[\\/]/).pop();
    if (!name || !textures) return null;
    let i = textures.findIndex(x => x.name.toLowerCase() === name.toLowerCase());
    if (i < 0) { i = textures.length; textures.push({ name }); }
    return i;
  };
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const [key, ...rest] = line.split(/\s+/), nums = rest.map(Number);
    if (key === 'newmtl') { cur = mats[rest.join(' ')] = { Kd: null }; continue; }
    if (!cur) continue;
    if (key === 'Kd') cur.Kd = nums.slice(0, 3);
    else if (key === 'Ns') cur.Ns = nums[0];
    else if (key === 'Pr') cur.Pr = nums[0];
    else if (key === 'Pm') cur.Pm = nums[0];
    else if (key === 'Ka') cur.Ka = nums.slice(0, 3);
    else if (key === 'illum') cur.illum = nums[0];
    else if (key === 'd') cur.d = nums[nums.length - 1];
    else if (key === 'Tr') cur.d = 1 - nums[0];
    else if (key === 'Ke') cur.Ke = nums.slice(0, 3);
    else if (/^map_Kd$/i.test(key)) cur.tex = pic(rest);
    else if (/^(map_bump|bump|norm|map_kn)$/i.test(key)) { if (cur.nrm == null || /^(norm|map_kn)$/i.test(key)) { cur.nrm = pic(rest); cur.bump = /bump/i.test(key) && !/nor|nrm/i.test(rest.join(' ')); } }
    else if (/^map_Pr$/i.test(key)) cur.mr = pic(rest);
    else if (/^map_Pm$/i.test(key)) cur.mm = pic(rest);
    else if (/^map_Ke$/i.test(key)) cur.me = pic(rest);
  }
  const out = {};
  for (const [name, m] of Object.entries(mats)) {
    const d = DEFAULT_MAT();
    out[name] = {
      color: m.Kd && m.Kd.length === 3 ? hexFromLinear(m.Kd) : d.color,
      rough: m.Pr != null ? clamp01(m.Pr) : m.Ns != null ? clamp01(1 - Math.sqrt(clamp01(m.Ns / 1000))) : d.rough,
      metal: m.Pm != null ? clamp01(m.Pm) : m.illum === 3 && m.Ka && m.Ka.length === 3 ? clamp01((m.Ka[0] + m.Ka[1] + m.Ka[2]) / 3) : d.metal,
    };
    const o = out[name], maps = {};
    if (m.d != null && Number.isFinite(m.d) && m.d < 0.999) o.alpha = clamp01(m.d);
    if (textures) {
      o.name = name;
      if (m.tex != null) o.tex = m.tex;
      if (m.nrm != null && !m.bump) maps.normal = { tex: m.nrm };      // (a grey bump map is not a normal map)
      if (m.mr != null) { maps.rough = { tex: m.mr, ch: 'r' }; if (m.Pr == null) o.rough = 1; }
      if (m.mm != null) { maps.metal = { tex: m.mm, ch: 'r' }; if (m.Pm == null) o.metal = 1; }
      if (m.me != null) maps.emit = { tex: m.me };
      if (Object.keys(maps).length) o.maps = maps;
      if (m.me != null || (m.Ke && m.Ke.some(x => x > 0.001))) o.emissive = hexFromLinear(m.Ke && m.Ke.some(x => x > 0.001) ? m.Ke.map(clamp01) : [1, 1, 1]);
    }
  }
  return out;
}

function parseOBJ(text, mtlText, opts) {
  opts = opts || {};
  const textures = [], mats = parseMTL(mtlText, textures), name = uniqueNamer();
  const V = [], N = [], T = [], groups = [];
  let cur = null;
  const start = (label, mat = null) => { cur = { name: label, faces: [], mat }; groups.push(cur); };
  const lines = String(text || '').replace(/\\\r?\n/g, ' ').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const sp = line.indexOf(' '), key = sp < 0 ? line : line.slice(0, sp), rest = sp < 0 ? '' : line.slice(sp + 1).trim();
    if (key === 'v') { const a = rest.split(/\s+/).map(Number); V.push(yUpToZUp(a[0] || 0, a[1] || 0, a[2] || 0)); }
    else if (key === 'vn') { const a = rest.split(/\s+/).map(Number); N.push(yUpToZUp(a[0] || 0, a[1] || 0, a[2] || 0)); }
    else if (key === 'vt') { const a = rest.split(/\s+/).map(Number); T.push([a[0] || 0, a[1] || 0]); }
    else if (key === 'o' || (key === 'g' && opts.splitGroups)) start(rest || 'Object');
    // (another material part-way through: its faces are a part of their own, under the same name)
    else if (key === 'usemtl') { if (!cur) start(opts.name || 'Object'); if (!cur.mat) cur.mat = rest; else if (cur.mat !== rest) { const head = cur.part || cur, same = head.mat === rest ? head : groups.find(g => g.mat === rest && g.part === head); if (same) cur = same; else { start(head.name, rest); cur.part = head; head.split = true; } } }
    else if (key === 'f') {
      if (!cur) start(opts.name || 'Object');
      const corners = rest.split(/\s+/).map(tok => {
        const [v, t, n] = tok.split('/');
        const vi = parseInt(v, 10), ni = n ? parseInt(n, 10) : NaN;
        const ti = t ? parseInt(t, 10) : NaN;
        return [vi < 0 ? V.length + vi : vi - 1, isNaN(ni) ? -1 : ni < 0 ? N.length + ni : ni - 1, isNaN(ti) ? -1 : ti < 0 ? T.length + ti : ti - 1];
      });
      if (corners.length >= 3) cur.faces.push(corners);
    }
  }
  const objects = [];
  for (const g of groups) {
    if (!g.faces.length) continue;
    const map = new Map(), pos = [], nrm = [], idx = [], need = [], hasUV = T.length > 0 && g.faces.some(f => f.some(c => c[2] >= 0)), uv = [];
    const vert = ([v, n, t]) => {
      const key = v + '/' + n + (hasUV ? '/' + t : '');
      let k = map.get(key);
      if (k === undefined) {
        k = pos.length / 3; map.set(key, k);
        const p = V[v] || [0, 0, 0], q = n >= 0 && N[n];
        pos.push(p[0], p[1], p[2]);
        nrm.push(q ? q[0] : 0, q ? q[1] : 0, q ? q[2] : 0);
        need.push(!q);
        if (hasUV) { const w = T[t] || [0, 0]; uv.push(w[0], w[1]); }
      }
      return k;
    };
    for (const f of g.faces) {
      const ids = f.map(vert);
      for (let i = 1; i + 1 < ids.length; i++) idx.push(ids[0], ids[i], ids[i + 1]);
    }
    if (need.some(Boolean)) smoothNormals(pos, idx, nrm, need);
    const ob = meshObject(name(g.split || g.part ? g.name + '.' + (g.mat || 'part') : g.name), { pos, nrm, idx, ...(hasUV ? { uv } : {}) }, (g.mat && mats[g.mat]) || DEFAULT_MAT());
    if (N.length && !need.some(Boolean)) ob.smooth = true;      // (the file's own normals: smooth where it says so, hard edges where they part)
    objects.push(ob);
  }
  return { objects, textures };
}

/* ---------------- glTF / GLB reading ---------------- */
const COMP = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 0], 5126: [Float32Array, 0] };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
function bytesOf(b) {
  if (!b) return null;
  if (b instanceof Uint8Array) return b;
  if (b instanceof ArrayBuffer) return new Uint8Array(b);
  if (ArrayBuffer.isView(b)) return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  return null;
}
function decodeBase64(s) {
  if (typeof atob === 'function') { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  return new Uint8Array(Buffer.from(s, 'base64'));
}
function dataUri(uri) {
  const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(uri);
  if (!m) return null;
  return m[1] ? decodeBase64(m[2]) : new TextEncoder().encode(decodeURIComponent(m[2]));
}

const meshopt = () => (typeof require === 'function' && typeof module !== 'undefined' ? require('./meshopt.js') : typeof window !== 'undefined' ? window.TGMeshopt : null);
const GLTF_KNOWN = ['KHR_mesh_quantization', 'EXT_meshopt_compression', 'KHR_texture_transform', 'KHR_materials_unlit', 'KHR_materials_pbrSpecularGlossiness', 'EXT_texture_webp', 'EXT_texture_avif'];
const imageMime = b => (b[0] === 0xff ? 'image/jpeg' : b[0] === 0x52 && b[8] === 0x57 ? 'image/webp' : 'image/png');
function parseGLTF(json, getBuffer, binChunk) {
  const doc = typeof json === 'string' ? JSON.parse(json) : json;
  const odd = (doc.extensionsRequired || []).filter(x => !GLTF_KNOWN.includes(x) && !/^KHR_(materials|lights)_/.test(x));
  if (odd.includes('KHR_draco_mesh_compression')) throw new Error('this model is packed with Draco: export it without compression');
  if (odd.includes('KHR_texture_basisu')) throw new Error('its pictures are KTX2 files: export it with PNG or JPEG textures');
  const buffers = (doc.buffers || []).map((b, i) => {
    if (b.uri == null) return i === 0 ? bytesOf(binChunk) : null;
    if (/^data:/.test(b.uri)) return dataUri(b.uri);
    return getBuffer ? bytesOf(getBuffer(b.uri, i)) : null;
  });
  // a buffer view's bytes and stride, unpacked when it is packed with meshopt
  const viewCache = new Map();
  function viewBytes(i) {
    if (viewCache.has(i)) return viewCache.get(i);
    const bv = doc.bufferViews && doc.bufferViews[i];
    let r = null;
    if (bv) {
      const x = bv.extensions && bv.extensions.EXT_meshopt_compression;
      if (x) { const buf = buffers[x.buffer]; if (buf) r = { bytes: meshopt().decode(buf.subarray(x.byteOffset || 0, (x.byteOffset || 0) + x.byteLength), x), stride: x.byteStride }; }
      else { const buf = buffers[bv.buffer]; if (buf) r = { bytes: buf.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength), stride: bv.byteStride || 0 }; }
    }
    viewCache.set(i, r);
    return r;
  }
  const accCache = new Map();
  function accessor(i) {
    if (accCache.has(i)) return accCache.get(i);
    const a = doc.accessors && doc.accessors[i];
    if (!a) return null;
    const [T, max] = COMP[a.componentType] || [], n = SIZE[a.type];
    if (!T || !n) return null;
    const out = new Float64Array(a.count * n);
    if (a.bufferView != null) {
      const bv = viewBytes(a.bufferView);
      if (!bv) return null;
      const buf = bv.bytes;
      const el = T.BYTES_PER_ELEMENT, stride = bv.stride || el * n;
      const base = buf.byteOffset + (a.byteOffset || 0);
      const dv = new DataView(buf.buffer, 0, buf.byteOffset + buf.byteLength);
      const get = { 1: T === Int8Array ? 'getInt8' : 'getUint8', 2: T === Int16Array ? 'getInt16' : 'getUint16', 4: T === Float32Array ? 'getFloat32' : 'getUint32' }[el];
      const norm = a.normalized && max;
      for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
        let v = dv[get](base + k * stride + c * el, true);
        if (norm) v = Math.max(v / max, -1);
        out[k * n + c] = v;
      }
    }
    const r = { data: out, n, count: a.count };
    accCache.set(i, r);
    return r;
  }
  function triangles(prim, count) {
    const ind = prim.indices != null ? accessor(prim.indices) : null;
    const at = ind ? k => ind.data[k] : k => k, len = ind ? ind.count : count, mode = prim.mode == null ? 4 : prim.mode, out = [];
    if (mode === 4) for (let k = 0; k + 2 < len; k += 3) out.push(at(k), at(k + 1), at(k + 2));
    else if (mode === 5) for (let k = 0; k + 2 < len; k++) k % 2 ? out.push(at(k + 1), at(k), at(k + 2)) : out.push(at(k), at(k + 1), at(k + 2));
    else if (mode === 6) for (let k = 1; k + 1 < len; k++) out.push(at(0), at(k), at(k + 1));
    else return null;
    return out;
  }
  function material(i) {
    const m = doc.materials && doc.materials[i];
    if (!m) return DEFAULT_MAT();
    const p = m.pbrMetallicRoughness || {}, f = p.baseColorFactor || [1, 1, 1, 1];
    const sg = m.extensions && m.extensions.KHR_materials_pbrSpecularGlossiness;
    const out = { color: hexFromLinear(f), rough: p.roughnessFactor == null ? 1 : clamp01(p.roughnessFactor), metal: p.metallicFactor == null ? 1 : clamp01(p.metallicFactor) };
    if (m.name) out.name = m.name;
    if (sg) { const d = sg.diffuseFactor || [1, 1, 1, 1]; out.color = hexFromLinear(d); out.metal = 0; out.rough = clamp01(1 - (sg.glossinessFactor == null ? 1 : sg.glossinessFactor)); }
    if (m.alphaMode === 'BLEND' && f[3] != null && f[3] < 0.999) out.alpha = clamp01(f[3]);
    const maps = {}, use = t => { if (!t) return null; const i = texture(t.index); if (i != null && !out.uvOf) out.uvOf = { set: t.texCoord || 0, t: t.extensions && t.extensions.KHR_texture_transform }; return i; };
    const ti = use(sg ? sg.diffuseTexture : p.baseColorTexture);
    if (ti != null) out.tex = ti;
    const mr = sg ? null : use(p.metallicRoughnessTexture), nt = use(m.normalTexture), em = use(m.emissiveTexture);
    if (mr != null) { maps.rough = { tex: mr, ch: 'g' }; maps.metal = { tex: mr, ch: 'b' }; }
    if (nt != null) { maps.normal = { tex: nt }; if (m.normalTexture.scale != null && m.normalTexture.scale !== 1) maps.normal.scale = m.normalTexture.scale; }
    if (em != null) maps.emit = { tex: em };
    if (Object.keys(maps).length) out.maps = maps;
    const e = m.emissiveFactor;
    if (e && e.some(x => x > 0.001)) out.emissive = hexFromLinear(e.map(clamp01));
    return out;
  }
  // base colour pictures: one entry per image ({ name, bytes, mime }; no bytes for a picture in an outside file)
  const textures = [], texOfImage = new Map();
  function texture(i) {
    const t = doc.textures && doc.textures[i], tx = t && t.extensions || {}, src = t && (t.source != null ? t.source : (tx.EXT_texture_webp || tx.EXT_texture_avif || {}).source);
    const img = src != null && doc.images && doc.images[src];
    if (!img) return null;
    if (texOfImage.has(src)) return texOfImage.get(src);
    let bytes = null;
    if (img.bufferView != null) {
      const bv = viewBytes(img.bufferView);
      if (bv) bytes = bv.bytes.slice();
    } else if (img.uri && /^data:/.test(img.uri)) bytes = dataUri(img.uri);
    const name = img.name || (img.uri && !/^data:/.test(img.uri) ? decodeURIComponent(String(img.uri)).split(/[\\/]/).pop() : 'texture' + src);
    const e = { name };
    if (bytes) { e.bytes = bytes; e.mime = img.mimeType || imageMime(bytes); }
    texOfImage.set(src, textures.length); textures.push(e);
    return textures.length - 1;
  }
  function localMatrix(node) {
    if (node.matrix) return node.matrix.slice();
    return fromTRS(node.translation || [0, 0, 0], node.rotation || [0, 0, 0, 1], node.scale || [1, 1, 1]);
  }
  const nodes = doc.nodes || [];
  let roots;
  const sc = doc.scenes && doc.scenes[doc.scene != null ? doc.scene : 0];
  if (sc) roots = sc.nodes || [];
  else {
    const child = new Set();
    nodes.forEach(n => (n.children || []).forEach(c => child.add(c)));
    roots = nodes.map((_, i) => i).filter(i => !child.has(i));
  }
  const name = uniqueNamer(), objects = [], seen = new Set();
  let parents = null;
  function worldOf(ni) {
    if (!parents) { parents = new Map(); nodes.forEach((n, i) => (n.children || []).forEach(c => parents.set(c, i))); }
    let m = localMatrix(nodes[ni]);
    for (let p = parents.get(ni), k = 0; p != null && k < 200; p = parents.get(p), k++) m = mul(localMatrix(nodes[p]), m);
    return m;
  }
  function jointMatrices(skin) {
    const ib = skin.inverseBindMatrices != null ? accessor(skin.inverseBindMatrices) : null;
    return (skin.joints || []).map((j, k) => (nodes[j] ? mul(worldOf(j), ib ? Array.from(ib.data.slice(k * 16, k * 16 + 16)) : IDENT()) : IDENT()));
  }
  function skinPoints(prim, pose, count, pos, nrm) {
    const sets = [0, 1, 2, 3].map(k => [prim.attributes['JOINTS_' + k], prim.attributes['WEIGHTS_' + k]]).filter(([j, w]) => j != null && w != null).map(([j, w]) => [accessor(j), accessor(w)]).filter(([j, w]) => j && w);
    if (!sets.length) return;
    for (let v = 0; v < count; v++) {
      const m = new Array(16).fill(0);
      let sum = 0;
      for (const [J, Wt] of sets) for (let c = 0; c < 4; c++) { const w = Wt.data[v * 4 + c], jm = w > 0 && pose[J.data[v * 4 + c]]; if (!jm) continue; sum += w; for (let e = 0; e < 16; e++) m[e] += jm[e] * w; }
      if (sum < 1e-6) continue;
      const [x, y, z] = [pos[v * 3] , pos[v * 3 + 1], pos[v * 3 + 2]];
      for (let r = 0; r < 3; r++) pos[v * 3 + r] = (m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]) / sum;
      if (nrm) { const [a, b, c] = [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]], n = [0, 1, 2].map(r => m[r] * a + m[4 + r] * b + m[8 + r] * c), l = Math.hypot(...n) || 1; for (let r = 0; r < 3; r++) nrm[v * 3 + r] = n[r] / l; }
    }
  }
  function visit(ni, parent) {
    const node = nodes[ni];
    if (!node || seen.has(ni)) return;
    seen.add(ni);
    const world = mul(parent, localMatrix(node));
    const mesh = node.mesh != null && doc.meshes && doc.meshes[node.mesh];
    if (mesh) {
      // (a rigged mesh is shown in its rest pose: its points follow its joints, its own node's place does not count)
      const skin = node.skin != null && doc.skins && doc.skins[node.skin], pose = skin ? jointMatrices(skin) : null;
      const mb = pose ? IDENT() : mul(mul(Y2Z, world), Z2Y), trs = decompose(mb);
      (mesh.primitives || []).forEach((prim, pi) => {
        const pa = prim.attributes && prim.attributes.POSITION != null && accessor(prim.attributes.POSITION);
        if (!pa || pa.n !== 3) return;
        let tri = triangles(prim, pa.count);
        if (!tri || !tri.length) return;
        let pos = Array.from(pa.data), nrm;
        const mat = material(prim.material), uk = 'TEXCOORD_' + (mat.uvOf ? mat.uvOf.set : 0), tt = mat.uvOf && mat.uvOf.t;
        const ta = prim.attributes[uk] != null && accessor(prim.attributes[uk]);
        let uv = ta && ta.n === 2 && ta.count === pa.count ? Array.from(ta.data, (v, k) => k % 2 ? 1 - v : v) : null;   // (glTF counts v down, gl3d up)
        if (uv && tt) {                    // (KHR_texture_transform: offset, turn and scale of the picture)
          const [ox, oy] = tt.offset || [0, 0], [sx, sy] = tt.scale || [1, 1], c = Math.cos(tt.rotation || 0), s = Math.sin(tt.rotation || 0);
          for (let k = 0; k < uv.length; k += 2) { const u = uv[k] * sx, v = (1 - uv[k + 1]) * sy; uv[k] = c * u + s * v + ox; uv[k + 1] = 1 - (-s * u + c * v + oy); }
        }
        const na = prim.attributes.NORMAL != null && accessor(prim.attributes.NORMAL);
        const given = na && na.n === 3 && na.count === pa.count;
        if (pose) skinPoints(prim, pose, pa.count, pos, given ? (nrm = Array.from(na.data)) : null);
        if (given) { if (!nrm) nrm = Array.from(na.data); }
        else {
          if (uv) { const u2 = []; for (const k of tri) u2.push(uv[k * 2], uv[k * 2 + 1]); uv = u2; }
          const u = unweld(pos, tri); pos = u.pos; tri = u.idx; nrm = smoothNormals(pos, tri, new Array(pos.length).fill(0));
        }
        for (let k = 0; k < pos.length; k += 3) {
          const p = yUpToZUp(pos[k], pos[k + 1], pos[k + 2]), q = yUpToZUp(nrm[k], nrm[k + 1], nrm[k + 2]);
          pos[k] = p[0]; pos[k + 1] = p[1]; pos[k + 2] = p[2]; nrm[k] = q[0]; nrm[k + 1] = q[1]; nrm[k + 2] = q[2];
        }
        if (!trs) {
          const it = invTranspose3(mb);
          for (let k = 0; k < pos.length; k += 3) {
            const [x, y, z] = [pos[k], pos[k + 1], pos[k + 2]], [a, b, c] = [nrm[k], nrm[k + 1], nrm[k + 2]];
            for (let r = 0; r < 3; r++) {
              pos[k + r] = mb[r] * x + mb[4 + r] * y + mb[8 + r] * z + mb[12 + r];
              nrm[k + r] = it[r * 3] * a + it[r * 3 + 1] * b + it[r * 3 + 2] * c;
            }
            const l = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]) || 1;
            nrm[k] /= l; nrm[k + 1] /= l; nrm[k + 2] /= l;
          }
          if (det3(mb) < 0) for (let t = 0; t < tri.length; t += 3) { const s = tri[t + 1]; tri[t + 1] = tri[t + 2]; tri[t + 2] = s; }
        }
        const base = node.name || mesh.name || 'Mesh';
        const ob = meshObject(name(pi ? base + '.' + pi : base), { pos, nrm, idx: tri, ...(uv ? { uv } : {}) }, mat,
          trs && { pos: trs.pos, rot: trs.rot, scale: trs.scale });
        if (given) ob.smooth = true;      // (the file's own normals: smooth where it says so, hard edges where they part)
        objects.push(ob);
      });
    }
    (node.children || []).forEach(c => visit(c, world));
  }
  roots.forEach(r => visit(r, IDENT()));
  return { objects, textures };
}

function parseGLB(arrayBuffer) {
  const u8 = bytesOf(arrayBuffer), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) {
    return parseGLTF(new TextDecoder().decode(u8));
  }
  let off = 12, json = null, bin = null;
  const end = Math.min(dv.getUint32(8, true), u8.byteLength);
  while (off + 8 <= end) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true), body = u8.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = new TextDecoder().decode(body);
    else if (type === 0x004e4942 && !bin) bin = body;
    off += 8 + len;
  }
  if (!json) throw new Error('GLB has no JSON chunk');
  return parseGLTF(json, null, bin);
}

/* ---------------- GLB writing ---------------- */
function writeGLB(objects, meshOf, opts) {
  opts = opts || {};
  const parts = [], views = [], accessors = [], meshes = [], materials = [], nodes = [], images = [], textures = [], texOf = new Map();
  let size = 0;
  const addView = (typed, target) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    parts.push({ at: size, bytes });
    views.push({ buffer: 0, byteOffset: size, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
    size += (bytes.byteLength + 3) & ~3;
    return views.length - 1;
  };
  for (const o of objects || []) {
    const m = meshOf(o);
    if (!m || !m.idx || !m.idx.length || !m.pos || !m.pos.length) continue;
    const vc = m.pos.length / 3, pos = new Float32Array(vc * 3), nrm = new Float32Array(vc * 3);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < vc; k++) {
      const p = zUpToYUp(m.pos[k * 3], m.pos[k * 3 + 1], m.pos[k * 3 + 2]);
      const q = m.nrm && m.nrm.length === m.pos.length ? zUpToYUp(m.nrm[k * 3], m.nrm[k * 3 + 1], m.nrm[k * 3 + 2]) : [0, 1, 0];
      const l = Math.hypot(q[0], q[1], q[2]) || 1;
      for (let a = 0; a < 3; a++) {
        pos[k * 3 + a] = p[a]; nrm[k * 3 + a] = q[a] / l;
        lo[a] = Math.min(lo[a], pos[k * 3 + a]); hi[a] = Math.max(hi[a], pos[k * 3 + a]);
      }
    }
    const big = vc > 65535, idx = big ? Uint32Array.from(m.idx) : Uint16Array.from(m.idx);
    const pv = addView(pos, 34962), nv = addView(nrm, 34962), iv = addView(idx, 34963);
    accessors.push({ bufferView: pv, componentType: 5126, count: vc, type: 'VEC3', min: lo, max: hi });
    accessors.push({ bufferView: nv, componentType: 5126, count: vc, type: 'VEC3' });
    accessors.push({ bufferView: iv, componentType: big ? 5125 : 5123, count: idx.length, type: 'SCALAR' });
    const a0 = accessors.length - 3, lin = linearFromHex(o.color), alpha = o.alpha != null && o.alpha < 0.999 ? clamp01(o.alpha) : 1;
    const attributes = { POSITION: a0, NORMAL: a0 + 1 };
    const pbr = { baseColorFactor: [lin[0], lin[1], lin[2], alpha], metallicFactor: clamp01(o.metal), roughnessFactor: o.rough == null ? 0.5 : clamp01(o.rough) };
    const pic = m.uv && m.uv.length === vc * 2 && opts.textureOf ? opts.textureOf(o) : null;
    if (pic && pic.bytes) {
      const uv = new Float32Array(vc * 2);
      for (let k = 0; k < vc * 2; k++) uv[k] = k % 2 ? 1 - m.uv[k] : m.uv[k];
      accessors.push({ bufferView: addView(uv, 34962), componentType: 5126, count: vc, type: 'VEC2' });
      attributes.TEXCOORD_0 = accessors.length - 1;
      let ti = texOf.get(pic.bytes);
      if (ti == null) {
        images.push({ bufferView: addView(pic.bytes), mimeType: pic.mime || 'image/png', ...(pic.name ? { name: pic.name } : {}) });
        textures.push({ source: images.length - 1, sampler: 0 });
        ti = textures.length - 1; texOf.set(pic.bytes, ti);
      }
      pbr.baseColorTexture = { index: ti };
      pbr.baseColorFactor = [1, 1, 1, alpha];                 // (the picture replaces the colour, as Typegen draws it)
    }
    // its other pictures (opts.mapOf(o, kind)): normal, emissive, and roughness + metal when they share one picture (glTF's G and B)
    const extra = {}, put = p => {
      if (!p || !p.bytes || !m.uv || m.uv.length !== vc * 2) return null;
      if (attributes.TEXCOORD_0 == null) {
        const uv = new Float32Array(vc * 2);
        for (let k = 0; k < vc * 2; k++) uv[k] = k % 2 ? 1 - m.uv[k] : m.uv[k];
        accessors.push({ bufferView: addView(uv, 34962), componentType: 5126, count: vc, type: 'VEC2' });
        attributes.TEXCOORD_0 = accessors.length - 1;
      }
      let ti = texOf.get(p.bytes);
      if (ti == null) {
        images.push({ bufferView: addView(p.bytes), mimeType: p.mime || 'image/png', ...(p.name ? { name: p.name } : {}) });
        textures.push({ source: images.length - 1, sampler: 0 });
        ti = textures.length - 1; texOf.set(p.bytes, ti);
      }
      return ti;
    };
    if (opts.mapOf && o.maps) {
      const n = put(opts.mapOf(o, 'normal')), e = put(opts.mapOf(o, 'emit')), rg = o.maps.rough, mt = o.maps.metal;
      if (n != null) extra.normalTexture = { index: n, ...(o.maps.normal.scale != null ? { scale: o.maps.normal.scale } : {}) };
      if (e != null) extra.emissiveTexture = { index: e };
      if (rg && mt && rg.id === mt.id && rg.ch === 'g' && mt.ch === 'b') { const t = put(opts.mapOf(o, 'rough')); if (t != null) pbr.metallicRoughnessTexture = { index: t }; }
    }
    if (o.emissive) extra.emissiveFactor = linearFromHex(o.emissive);
    materials.push({ name: o.material || o.name || 'Material', pbrMetallicRoughness: pbr, ...extra, ...(alpha < 1 ? { alphaMode: 'BLEND' } : {}), ...(pic && pic.doubleSided ? { doubleSided: true } : {}) });
    meshes.push({ name: o.name || 'Mesh', primitives: [{ attributes, indices: a0 + 2, material: materials.length - 1, mode: 4 }] });
    const t = o.pos || [0, 0, 0], r = o.rot || [0, 0, 0, 1], s = o.scale || [1, 1, 1], rl = Math.hypot(r[0], r[1], r[2], r[3]) || 1;
    const node = { name: o.name || 'Object', mesh: meshes.length - 1 };
    if (t[0] || t[1] || t[2]) node.translation = zUpToYUp(t[0], t[1], t[2]).map(v => v + 0);
    if (r[0] || r[1] || r[2]) node.rotation = [r[0] / rl, r[2] / rl, -r[1] / rl, r[3] / rl].map(v => v + 0);
    if (s[0] !== 1 || s[1] !== 1 || s[2] !== 1) node.scale = [s[0], s[2], s[1]];
    nodes.push(node);
  }
  const doc = { asset: { version: '2.0', generator: opts.generator || 'Typegen' }, scene: 0, scenes: [{ name: opts.sceneName || 'Scene', nodes: nodes.map((_, i) => i) }], nodes };
  if (meshes.length) Object.assign(doc, { meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: size }] });
  if (images.length) Object.assign(doc, { images, textures, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] });
  let jsonBytes = new TextEncoder().encode(JSON.stringify(doc));
  const jsonLen = (jsonBytes.length + 3) & ~3, binLen = size, total = 12 + 8 + jsonLen + (binLen ? 8 + binLen : 0);
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jsonLen); out.set(jsonBytes, 20);
  if (binLen) {
    const b = 20 + jsonLen;
    dv.setUint32(b, binLen, true); dv.setUint32(b + 4, 0x004e4942, true);
    for (const p of parts) out.set(p.bytes, b + 8 + p.at);
  }
  return out.buffer;
}

/* ---------------- too many points ---------------- */
// a mesh of at most `most` points: points close together, facing alike and near in the picture become one (a finer grid is
// tried until it just fits). Returns the mesh itself when it fits already
function reduce(mesh, most) {
  const n = mesh.pos.length / 3;
  if (n <= most) return mesh;
  const P = mesh.pos, N = mesh.nrm, U = mesh.uv, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { const c = i % 3; if (P[i] < lo[c]) lo[c] = P[i]; if (P[i] > hi[c]) hi[c] = P[i]; }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const run = res => {
    const map = new Map(), to = new Uint32Array(n), k = res / size;
    for (let i = 0; i < n; i++) {
      const a = Math.floor((P[i * 3] - lo[0]) * k), b = Math.floor((P[i * 3 + 1] - lo[1]) * k), c = Math.floor((P[i * 3 + 2] - lo[2]) * k);
      let f = 0;
      if (N) { const x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); f = ax >= ay && ax >= az ? (x > 0 ? 0 : 1) : ay >= az ? (y > 0 ? 2 : 3) : (z > 0 ? 4 : 5); }
      const u = U ? Math.floor(U[i * 2] * 24) * 64 + Math.floor(U[i * 2 + 1] * 24) : 0, key = ((a * 4099 + b) * 4099 + c) * 6 + f + ',' + u;
      let t = map.get(key);
      if (t === undefined) map.set(key, t = map.size);
      to[i] = t;
      if (map.size > most) return null;
    }
    return { to, count: map.size };
  };
  let best = null, a = 8, b = 2048;
  while (b - a > Math.max(2, a * 0.04)) { const m = Math.round((a + b) / 2), r = run(m); if (r) { best = r; a = m; } else b = m; }
  if (!best) best = run(a);
  if (!best) return mesh;
  const { to, count } = best, pos = new Float64Array(count * 3), nrm = new Float64Array(count * 3), uv = U ? new Float64Array(count * 2) : null, w = new Uint32Array(count);
  for (let i = 0; i < n; i++) {
    const t = to[i];
    for (let c = 0; c < 3; c++) { pos[t * 3 + c] += P[i * 3 + c]; if (N) nrm[t * 3 + c] += N[i * 3 + c]; }
    if (U) { uv[t * 2] += U[i * 2]; uv[t * 2 + 1] += U[i * 2 + 1]; }
    w[t]++;
  }
  for (let t = 0; t < count; t++) {
    for (let c = 0; c < 3; c++) pos[t * 3 + c] /= w[t];
    if (uv) { uv[t * 2] /= w[t]; uv[t * 2 + 1] /= w[t]; }
    if (N) { const l = Math.hypot(nrm[t * 3], nrm[t * 3 + 1], nrm[t * 3 + 2]) || 1; for (let c = 0; c < 3; c++) nrm[t * 3 + c] /= l; }
  }
  const idx = [], seen = new Set();
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const x = to[mesh.idx[t]], y = to[mesh.idx[t + 1]], z = to[mesh.idx[t + 2]];
    if (x === y || y === z || z === x) continue;
    const s = x < y && x < z ? [x, y, z] : y < z ? [y, z, x] : [z, x, y], key = (s[0] * count + s[1]) * 1 + ',' + s[2];
    if (seen.has(key)) continue;
    seen.add(key);
    idx.push(x, y, z);
  }
  return { pos: Array.from(pos), nrm: N ? Array.from(nrm) : undefined, idx, ...(uv ? { uv: Array.from(uv) } : {}) };
}

const TGModelIO = { reduce, parseOBJ, parseMTL, parseGLB, parseGLTF, writeGLB, hexFromLinear, linearFromHex, decompose };
if (typeof module !== 'undefined') module.exports = TGModelIO; else window.TGModelIO = TGModelIO;
})();
