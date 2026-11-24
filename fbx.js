// TGFbx: binary FBX (7.x, the kind Blender, Maya, 3ds Max and the Revit converter write) to Typegen 3D objects,
// with their materials (colour, opacity, roughness, metal) and colour textures. No DOM.
//   TGFbx.parse(arrayBuffer, { name }) -> Promise<{ objects, textures, notes }>
// objects: the shape TGModelIO.parseGLB gives ({ type:'mesh', name, pos, rot, scale, color, rough, metal, mesh }),
// plus alpha (only when < 1) and tex (index into textures). textures: { name, bytes?, mime? } (bytes when the FBX
// carries the picture). Z up, metres, UVs with v up (as gl3d.js draws them).
// Written after studying how Blender's importer reads FBX (io_scene_fbx; own code, no GPL): the behaviours it
// matches are listed in docs/superpowers/plans/2026-11-24-fbx-import.md. ASCII FBX is not read (Blender neither).
(function () {
'use strict';
const IO = typeof TGModelIO !== 'undefined' ? TGModelIO : require('./model-io.js');

/* ---------------- reading the node tree ---------------- */
const MAGIC = 'Kaydara FBX Binary  \0';
async function inflate(bytes, size) {
  if (typeof DecompressionStream !== 'undefined') {
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  return new Uint8Array(require('zlib').inflateSync(bytes));
}
const ARR = { f: [Float32Array, 4], d: [Float64Array, 8], i: [Int32Array, 4], l: [BigInt64Array, 8], b: [Uint8Array, 1], c: [Uint8Array, 1] };

async function readTree(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  if (u8.length < 27 || new TextDecoder('latin1').decode(u8.subarray(0, 21)) !== MAGIC) {
    if (/^\s*;\s*FBX/.test(new TextDecoder().decode(u8.subarray(0, 64)))) throw new Error('This is a text (ASCII) FBX: save it as binary FBX');
    throw new Error('Not an FBX file');
  }
  const version = dv.getUint32(23, true), wide = version >= 7500, HL = wide ? 25 : 13, pending = [];
  const utf8 = new TextDecoder();
  function node(off) {
    const end = wide ? Number(dv.getBigUint64(off, true)) : dv.getUint32(off, true);
    if (end === 0) return null;
    const n = wide ? Number(dv.getBigUint64(off + 8, true)) : dv.getUint32(off + 4, true);
    const nl = u8[off + HL - 1], name = utf8.decode(u8.subarray(off + HL, off + HL + nl));
    let p = off + HL + nl;
    const props = [];
    for (let i = 0; i < n; i++) {
      const t = String.fromCharCode(u8[p++]);
      switch (t) {
        case 'Z': props.push(dv.getInt8(p)); p += 1; break;
        case 'Y': props.push(dv.getInt16(p, true)); p += 2; break;
        case 'B': case 'C': props.push(u8[p]); p += 1; break;
        case 'I': props.push(dv.getInt32(p, true)); p += 4; break;
        case 'F': props.push(dv.getFloat32(p, true)); p += 4; break;
        case 'D': props.push(dv.getFloat64(p, true)); p += 8; break;
        case 'L': props.push(dv.getBigInt64(p, true)); p += 8; break;
        case 'S': { const l = dv.getUint32(p, true); props.push(utf8.decode(u8.subarray(p + 4, p + 4 + l))); p += 4 + l; break; }
        case 'R': { const l = dv.getUint32(p, true); props.push(u8.slice(p + 4, p + 4 + l)); p += 4 + l; break; }
        default: {
          const A = ARR[t];
          if (!A) throw new Error(`FBX: unknown property type ${t}`);
          const len = dv.getUint32(p, true), enc = dv.getUint32(p + 4, true), cl = dv.getUint32(p + 8, true);
          const raw = u8.subarray(p + 12, p + 12 + cl), slot = props.length;
          props.push(null);
          const make = bytes => { const c = new Uint8Array(len * A[1]); c.set(bytes.subarray(0, len * A[1])); return new A[0](c.buffer); };
          if (enc === 1) pending.push(inflate(raw, len * A[1]).then(b => { props[slot] = make(b); }));
          else props[slot] = make(raw);
          p += 12 + cl;
        }
      }
    }
    const kids = [];
    while (p < end - HL) {
      const k = node(p);
      if (!k) break;
      kids.push(k.node); p = k.end;
    }
    return { node: { name, props, kids }, end };
  }
  const root = [];
  let off = 27;
  while (off < u8.length - HL) {
    const r = node(off);
    if (!r) break;
    root.push(r.node); off = r.end;
  }
  await Promise.all(pending);
  return { version, root };
}
const kid = (n, name) => n && n.kids.find(k => k.name === name);
const kidVal = (n, name) => { const k = kid(n, name); return k ? k.props[0] : undefined; };
const idOf = v => typeof v === 'bigint' ? v.toString() : String(v);
const baseName = s => String(s || '').split('\0')[0].split(/[\\/]/).pop();
const objName = s => String(s || '').split('\0')[0].replace(/^(Model|Material|Geometry|Texture|Video)::/, '');

// Properties70 -> { name: [values] }
function props70(n, into = {}) {
  const P = kid(n, 'Properties70');
  if (P) for (const p of P.kids) if (p.name === 'P') into[p.props[0]] = p.props.slice(4);
  return into;
}

/* ---------------- matrices (column-major) ---------------- */
const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
const T = v => { const m = I4(); m[12] = v[0]; m[13] = v[1]; m[14] = v[2]; return m; };
const S = v => { const m = I4(); m[0] = v[0]; m[5] = v[1]; m[10] = v[2]; return m; };
function R1(axis, deg) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), m = I4();
  if (axis === 0) { m[5] = c; m[6] = s; m[9] = -s; m[10] = c; }
  else if (axis === 1) { m[0] = c; m[2] = -s; m[8] = s; m[10] = c; }
  else { m[0] = c; m[1] = s; m[4] = -s; m[5] = c; }
  return m;
}
const ORDERS = ['XYZ', 'XZY', 'YZX', 'YXZ', 'ZXY', 'ZYX'];
// Euler in degrees, order as named (first axis applied first): XYZ -> Rz * Ry * Rx
function euler(v, order = 'XYZ') {
  let m = I4();
  for (const ch of order) { const a = 'XYZ'.indexOf(ch); m = mul(R1(a, v[a]), m); }
  return m;
}
function invert(m) {
  const inv = new Array(16), [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06 || 1e-30);
  inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
  inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
  inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
  inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
  inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return inv;
}
const apply = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const applyN = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
const det3 = m => m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);

/* ---------------- polygons to triangles ---------------- */
// ear clipping in the polygon's own plane (Newell normal); returns corner positions within the polygon
function triangulate(P) {
  const n = P.length;
  if (n === 3) return [0, 1, 2];
  if (n === 4) {                                  // the shorter diagonal, unless that one folds the quad
    const d02 = dist2(P[0], P[2]), d13 = dist2(P[1], P[3]);
    const nn = newell(P), ok = (a, b, c) => dot(cross(sub(P[b], P[a]), sub(P[c], P[a])), nn) > 0;
    if (d02 <= d13 && ok(0, 1, 2) && ok(0, 2, 3)) return [0, 1, 2, 0, 2, 3];
    if (ok(1, 2, 3) && ok(1, 3, 0)) return [1, 2, 3, 1, 3, 0];
    return [0, 1, 2, 0, 2, 3];
  }
  const N = newell(P), k = Math.abs(N[0]) > Math.abs(N[1]) ? (Math.abs(N[0]) > Math.abs(N[2]) ? 0 : 2) : (Math.abs(N[1]) > Math.abs(N[2]) ? 1 : 2);
  const u = (k + 1) % 3, v = (k + 2) % 3, sg = N[k] >= 0 ? 1 : -1;
  const q = P.map(p => [p[u], p[v]]);
  const area = (a, b, c) => sg * ((q[b][0] - q[a][0]) * (q[c][1] - q[a][1]) - (q[b][1] - q[a][1]) * (q[c][0] - q[a][0]));
  const inside = (p, a, b, c) => {
    const s = (i, j) => sg * ((q[j][0] - q[i][0]) * (q[p][1] - q[i][1]) - (q[j][1] - q[i][1]) * (q[p][0] - q[i][0]));
    return s(a, b) >= -1e-12 && s(b, c) >= -1e-12 && s(c, a) >= -1e-12;
  };
  const idx = [...Array(n).keys()], out = [];
  let guard = n * n;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (area(a, b, c) <= 1e-14) continue;
      if (idx.some(p => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      out.push(a, b, c); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;                              // degenerate: fan the rest
  }
  for (let i = 1; i + 1 < idx.length; i++) out.push(idx[0], idx[i], idx[i + 1]);
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist2 = (a, b) => { const d = sub(a, b); return dot(d, d); };
function newell(P) {
  const n = [0, 0, 0];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}

/* ---------------- geometry layers ---------------- */
// a layer's value for polygon-corner c (corner index), vertex vi, polygon pi
function layerReader(L, dataName, indexName, stride) {
  if (!L) return null;
  const data = kidVal(L, dataName), index = kidVal(L, indexName);
  if (!data) return null;
  const map = kidVal(L, 'MappingInformationType') || 'ByPolygonVertex', ref = kidVal(L, 'ReferenceInformationType') || 'Direct';
  const useIndex = index && /Index/.test(ref);
  return (c, vi, pi) => {
    let k = map === 'ByPolygonVertex' ? c : /^ByVert/.test(map) || map === 'ByControlPoint' ? vi : map === 'ByPolygon' ? pi : 0;
    if (useIndex) k = index[k];
    if (k == null || k < 0) return null;
    const o = k * stride;
    return stride === 1 ? data[o] : Array.from(data.subarray(o, o + stride));
  };
}

/* ---------------- the scene ---------------- */
async function parse(buf, opts = {}) {
  const { root } = await readTree(buf instanceof ArrayBuffer ? buf : new Uint8Array(buf).slice().buffer);
  const notes = [];
  const top = name => root.find(n => n.name === name);

  // axes and units (missing settings: Y up, centimetres, as the FBX SDK)
  const gs = props70(top('GlobalSettings'));
  const g = k => gs[k] ? Number(gs[k][0]) : undefined;
  const up = [g('UpAxis') ?? 1, g('UpAxisSign') ?? 1], front = [g('FrontAxis') ?? 2, g('FrontAxisSign') ?? 1], coord = [g('CoordAxis') ?? 0, g('CoordAxisSign') ?? 1];
  const unit = (g('UnitScaleFactor') ?? 1) / 100;
  // file vector -> Typegen: X = coord, Y = -front, Z = up (then metres)
  const A = new Array(16).fill(0);
  A[coord[0] * 4 + 0] = coord[1] * unit; A[front[0] * 4 + 1] = -front[1] * unit; A[up[0] * 4 + 2] = up[1] * unit; A[15] = 1;
  if (Math.abs(unit - 1) > 1e-9 && Math.abs(unit - 0.01) < 1e-9) notes.push('centimetres turned into metres');
  const Ainv = invert(A);

  // property templates per class
  const tmpl = {};
  for (const ot of (top('Definitions') || { kids: [] }).kids.filter(k => k.name === 'ObjectType')) {
    const pt = kid(ot, 'PropertyTemplate');
    if (pt) tmpl[ot.props[0]] = props70(pt);
  }
  const propsOf = (n, cls) => props70(n, Object.assign({}, tmpl[cls] || {}));

  // objects and connections
  const objs = new Map();
  for (const n of (top('Objects') || { kids: [] }).kids) objs.set(idOf(n.props[0]), n);
  const parentsOf = new Map(), childrenOf = new Map(), opLinks = [];
  for (const c of (top('Connections') || { kids: [] }).kids) {
    if (c.name !== 'C') continue;
    const [type, ch, pa, prop] = [c.props[0], idOf(c.props[1]), idOf(c.props[2]), c.props[3]];
    if (!parentsOf.has(ch)) parentsOf.set(ch, []);
    parentsOf.get(ch).push(pa);
    if (!childrenOf.has(pa)) childrenOf.set(pa, []);
    childrenOf.get(pa).push({ id: ch, type, prop });
    if (type === 'OP') opLinks.push({ ch, pa, prop });
  }
  const kidsOfClass = (id, cls) => (childrenOf.get(id) || []).filter(k => objs.get(k.id) && objs.get(k.id).name === cls);

  // models: local and world matrices
  const local = new Map(), world = new Map();
  function localOf(id) {
    if (local.has(id)) return local.get(id);
    const n = objs.get(id), p = propsOf(n, 'Model'), v = (k, d) => p[k] ? p[k].slice(0, 3).map(Number) : d;
    const active = p.RotationActive ? !!Number(p.RotationActive[0]) : false;
    const order = active ? ORDERS[Number(p.RotationOrder ? p.RotationOrder[0] : 0)] || 'XYZ' : 'XYZ';
    const Rp = T(v('RotationPivot', [0, 0, 0])), Sp = T(v('ScalingPivot', [0, 0, 0]));
    let m = T(v('Lcl Translation', [0, 0, 0]));
    m = mul(m, T(v('RotationOffset', [0, 0, 0]))); m = mul(m, Rp);
    if (active) m = mul(m, euler(v('PreRotation', [0, 0, 0])));
    m = mul(m, euler(v('Lcl Rotation', [0, 0, 0]), order));
    if (active) m = mul(m, invert(euler(v('PostRotation', [0, 0, 0]))));
    m = mul(m, invert(Rp)); m = mul(m, T(v('ScalingOffset', [0, 0, 0]))); m = mul(m, Sp);
    m = mul(m, S(v('Lcl Scaling', [1, 1, 1]))); m = mul(m, invert(Sp));
    const geo = mul(mul(T(v('GeometricTranslation', [0, 0, 0])), euler(v('GeometricRotation', [0, 0, 0]))), S(v('GeometricScaling', [1, 1, 1])));
    const r = { m, geo };
    local.set(id, r);
    return r;
  }
  function worldOf(id, depth = 0) {
    if (world.has(id)) return world.get(id);
    const parent = (parentsOf.get(id) || []).find(p => objs.get(p) && objs.get(p).name === 'Model');
    const w = mul(parent && depth < 64 ? worldOf(parent, depth + 1) : I4(), localOf(id).m);
    world.set(id, w);
    return w;
  }

  // materials
  const matCache = new Map();
  function material(id) {
    if (matCache.has(id)) return matCache.get(id);
    const n = objs.get(id), p = propsOf(n, 'Material'), own = props70(n);
    const num = (k, d) => p[k] != null && Number.isFinite(Number(p[k][0])) ? Number(p[k][0]) : d;
    const col = (k, d) => p[k] && p[k].length >= 3 ? p[k].slice(0, 3).map(Number) : d;
    const diff = col('DiffuseColor', null) || col('Diffuse', [0.8, 0.8, 0.8]), df = num('DiffuseFactor', 1);
    let alpha = 1 - num('TransparencyFactor', 0);
    if (alpha === 1 || alpha === 0) alpha = own.Opacity != null ? Number(own.Opacity[0]) : 1 - col('TransparentColor', [0, 0, 0])[0];
    const shin = Math.max(0, num('Shininess', num('ShininessExponent', 20)));
    const m = {
      name: objName(n.props[1]),
      color: IO.hexFromLinear(diff.map(c => c * (df > 0 ? Math.min(df, 1) : 1))),
      rough: Math.min(1, Math.max(0, 1 - Math.sqrt(shin) / 10)),
      metal: Math.min(1, Math.max(0, num('ReflectionFactor', 0))),
      alpha: Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1)),
      tex: textureOf(id),
    };
    // normal, roughness, metal and emissive pictures, by the names Blender, Maya and 3ds Max write
    const maps = {}, N = textureOf(id, ['NormalMap', 'Maya|normalCamera', '3dsMax|Parameters|bump_map', 'Maya|TEX_normal_map']), E = textureOf(id, ['EmissiveColor', 'Maya|emissionColor', '3dsMax|Parameters|emit_color_map', 'Maya|TEX_emissive_map']);
    const Rg = textureOf(id, ['3dsMax|Parameters|roughness_map', 'Maya|specularRoughness', 'Maya|TEX_roughness_map']), Mt = textureOf(id, ['3dsMax|Parameters|metalness_map', 'Maya|metalness', 'Maya|TEX_metallic_map']);
    if (N != null) maps.normal = { tex: N };
    if (Rg != null) { maps.rough = { tex: Rg, ch: 'r' }; m.rough = 1; }
    if (Mt != null) { maps.metal = { tex: Mt, ch: 'r' }; m.metal = 1; }
    if (E != null) { maps.emit = { tex: E }; m.emissive = '#ffffff'; }
    else { const ec = col('EmissiveColor', null), ef = num('EmissiveFactor', 1); if (ec && ef > 0 && ec.some(c => c * ef > 0.02)) m.emissive = IO.hexFromLinear(ec.map(c => Math.min(1, c * ef))); }
    if (Object.keys(maps).length) m.maps = maps;
    matCache.set(id, m);
    return m;
  }

  // textures: one entry per picture file (embedded bytes shared)
  const textures = [], texByKey = new Map();
  function textureOf(matId, props = ['DiffuseColor', '3dsMax|maps|texmap_diffuse', '3dsMax|Parameters|base_color_map', 'Maya|baseColor', 'Maya|TEX_color_map']) {
    const link = opLinks.find(l => l.pa === matId && props.includes(l.prop) && objs.get(l.ch) && objs.get(l.ch).name === 'Texture');
    if (!link) return undefined;
    const tn = objs.get(link.ch), video = kidsOfClass(link.ch, 'Video').map(k => objs.get(k.id))[0];
    const file = baseName(kidVal(tn, 'RelativeFilename') || kidVal(tn, 'FileName') || (video && (kidVal(video, 'RelativeFilename') || kidVal(video, 'Filename'))) || objName(tn.props[1]));
    const key = file.toLowerCase();
    let i = texByKey.get(key);
    if (i == null) { i = textures.length; textures.push({ name: file }); texByKey.set(key, i); }
    const content = video && kidVal(video, 'Content');
    if (content instanceof Uint8Array && content.length && !textures[i].bytes) { textures[i].bytes = content; textures[i].mime = mimeOf(content); }
    return i;
  }

  // meshes
  const used = new Set(), uniq = base => { let s = base || 'Mesh', k = 0; while (used.has(s)) s = `${base}.${String(++k).padStart(3, '0')}`; used.add(s); return s; };
  const objects = [];
  let seq = 0;
  for (const [id, n] of objs) {
    if (n.name !== 'Model') continue;
    const geoms = kidsOfClass(id, 'Geometry').map(k => objs.get(k.id)).filter(gn => gn.props[2] === 'Mesh' && kid(gn, 'Vertices'));
    if (!geoms.length) continue;
    const mats = kidsOfClass(id, 'Material').map(k => material(k.id));
    const W = mul(worldOf(id), localOf(id).geo);
    const M = mul(mul(A, W), Ainv);                     // the object's matrix in Typegen space
    const trs = IO.decompose(M);
    const bake = trs ? null : M;                        // a sheared matrix: vertices baked, object at rest
    const nm = bake ? (m => { const r = invert(m); return [r[0], r[4], r[8], 0, r[1], r[5], r[9], 0, r[2], r[6], r[10], 0, 0, 0, 0, 1]; })(bake) : null;
    const flip = bake && det3(bake) < 0;
    const modelName = objName(n.props[1]);
    for (const gn of geoms) {
      const V = kidVal(gn, 'Vertices'), PVI = kidVal(gn, 'PolygonVertexIndex');
      if (!V || !PVI) continue;
      const L0 = name => gn.kids.find(k => k.name === name && (k.props[0] ?? 0) === 0) || kid(gn, name);
      const nrmAt = layerReader(L0('LayerElementNormal'), 'Normals', 'NormalsIndex', 3);
      const uvAt = layerReader(L0('LayerElementUV'), 'UV', 'UVIndex', 2);
      const matAt = layerReader(L0('LayerElementMaterial'), 'Materials', null, 1);
      const parts = new Map();                         // material slot -> { pos, nrm, uv, idx, keys }
      const part = slot => {
        if (!parts.has(slot)) parts.set(slot, { pos: [], nrm: [], uv: [], idx: [], keys: new Map(), polys: 0, bent: 0 });
        return parts.get(slot);
      };
      let start = 0, pi = 0;
      for (let c = 0; c < PVI.length; c++) {
        if (PVI[c] >= 0) continue;
        const corners = [];
        for (let k = start; k <= c; k++) corners.push(k);
        const verts = corners.map(k => { const vi = PVI[k] < 0 ? ~PVI[k] : PVI[k]; return vi; });
        const P = verts.map(vi => [V[vi * 3], V[vi * 3 + 1], V[vi * 3 + 2]]);
        const slot = matAt ? (matAt(c, verts[0], pi) ?? 0) : 0, pt = part(slot);
        const fn = newell(P), fl = Math.hypot(...fn) || 1;
        // a sliver (area tiny against its longest side) has no trustworthy face direction to compare normals with
        const sliver = fl < 1e-3 * Math.max(...P.map((p, j) => dist2(p, P[(j + 1) % P.length])));
        let bent = false;
        const ids = corners.map((k, j) => {
          const vi = verts[j];
          let nr = nrmAt ? nrmAt(k, vi, pi) : null;
          if (!nr) nr = fn.map(x => x / fl);
          else if (!sliver && !bent && (fn[0] * nr[0] + fn[1] * nr[1] + fn[2] * nr[2]) / (fl * (Math.hypot(...nr) || 1)) < 0.999) bent = true;
          const uv = uvAt ? uvAt(k, vi, pi) : null;
          const key = `${vi}|${nr[0].toFixed(4)},${nr[1].toFixed(4)},${nr[2].toFixed(4)}|${uv ? uv[0].toFixed(5) + ',' + uv[1].toFixed(5) : ''}`;
          let at = pt.keys.get(key);
          if (at == null) {
            at = pt.pos.length / 3; pt.keys.set(key, at);
            let p = A === null ? P[j] : apply(A, ...P[j]), q = applyN(A, ...nr);
            // A maps file space to Typegen space; the object matrix M = A W A^-1 then places it
            if (bake) { p = apply(bake, ...p); q = applyN(nm, ...q); }
            const ql = Math.hypot(...q) || 1;
            pt.pos.push(p[0], p[1], p[2]); pt.nrm.push(q[0] / ql, q[1] / ql, q[2] / ql);
            if (uv) pt.uv.push(uv[0], uv[1]); else pt.uv.push(NaN, NaN);
          }
          return at;
        });
        const tri = triangulate(P);
        for (let t = 0; t < tri.length; t += 3) {
          const a = ids[tri[t]], b = ids[tri[t + 1]], d = ids[tri[t + 2]];
          if (flip) pt.idx.push(a, d, b); else pt.idx.push(a, b, d);
        }
        pt.polys++; if (bent) pt.bent++;
        start = c + 1; pi++;
      }
      const many = parts.size > 1;
      for (const [slot, pt] of parts) {
        if (!pt.idx.length) continue;
        const mat = mats[slot] || mats[0] || { name: '', color: IO.hexFromLinear([0.8, 0.8, 0.8]), rough: 0.5, metal: 0, alpha: 1 };
        const hasUV = pt.uv.every(Number.isFinite);
        const mesh = { pos: pt.pos, nrm: pt.nrm, idx: pt.idx, ...(hasUV ? { uv: pt.uv } : {}) };
        const o = {
          id: 'fbx' + (++seq).toString(36) + Math.random().toString(36).slice(2, 6), type: 'mesh',
          name: uniq(many && mat.name ? `${modelName}.${mat.name}` : modelName),
          pos: bake ? [0, 0, 0] : trs.pos, rot: bake ? [0, 0, 0, 1] : trs.rot, scale: bake ? [1, 1, 1] : trs.scale,
          color: mat.color, rough: mat.rough, metal: mat.metal, mesh,
        };
        // the file's normals bend across faces (more than a stray rounding leftover): drawn smooth, else gl3d draws flat
        if (pt.bent > 2 && pt.bent > pt.polys * 0.02) o.smooth = true;
        if (mat.alpha < 0.999) o.alpha = mat.alpha;
        if (mat.tex != null && hasUV) o.tex = mat.tex;
        if (mat.maps && hasUV) o.maps = Object.fromEntries(Object.entries(mat.maps).map(([k, x]) => [k, { ...x }]));
        if (mat.emissive) o.emissive = mat.emissive;
        if (mat.name) o.material = mat.name;
        objects.push(o);
      }
    }
  }
  return { objects, textures, notes };
}

function mimeOf(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp';
  return 'application/octet-stream';
}

const TGFbx = { parse, readTree, triangulate };
if (typeof module !== 'undefined') module.exports = TGFbx; else window.TGFbx = TGFbx;
})();
