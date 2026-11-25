// Small PSD files for tests, written from the published file format. require('./make-psd.js')(spec) -> Buffer
// spec: { w, h, mode: 3 RGB | 4 CMYK | 1 Gray, depth: 8 | 16 | 32, psb, icc, ppi, guides: [[axis, px]], light: [angle, altitude], noComposite, composite: rgba | planes,
//   layers (bottom first): [{ name, l, t, w, h, px: (x, y) => [r, g, b, a 0-255] | null, comp: 0 raw | 1 RLE | 2 zip | 3 zip with prediction, blend, opacity, fill, clip, hidden,
//   mask: { l, t, w, h, px: (x, y) => 0-255, outside: 0 | 255, off, density, feather, real: { the painted one: l t w h px outside } }, tags: { key: Buffer }, start: true (group's closing record), group: { open, blend }, protect, label }] }
// Also: .desc(obj) a descriptor's bytes, .u(...) number helpers, used by the tests for tags.
'use strict';
const zlib = require('zlib');
const u8 = v => Buffer.from([v & 255]);
const u16 = v => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; };
const i16 = v => { const b = Buffer.alloc(2); b.writeInt16BE(v); return b; };
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const i32 = v => { const b = Buffer.alloc(4); b.writeInt32BE(v); return b; };
const u64 = v => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v)); return b; };
const f64 = v => { const b = Buffer.alloc(8); b.writeDoubleBE(v); return b; };
const f32 = v => { const b = Buffer.alloc(4); b.writeFloatBE(v); return b; };
const cat = (...a) => Buffer.concat(a.flat(Infinity).filter(Boolean));
const str = s => Buffer.from(s, 'latin1');
const uni = s => cat(u32(s.length), Buffer.from(s, 'utf16le').swap16());
const pad = (b, n) => (b.length % n ? cat(b, Buffer.alloc(n - b.length % n)) : b);
const pascal = (s, n) => pad(cat(u8(Buffer.byteLength(s, 'latin1')), str(s)), n);

/* ----- descriptors ----- */
// values: number -> doub, { $unit: ['#Pxl', 5] } -> UntF, string -> TEXT, boolean -> bool, { $enum: ['BlnM', 'Mltp'] }, { $long: 3 }, array -> VlLs, Buffer -> tdta, { $class: 'RGBC', ... } -> Objc
const id = s => (s.length === 4 ? cat(u32(0), str(s)) : cat(u32(s.length), str(s)));
function val(v) {
  if (typeof v === 'number') return cat(str('doub'), f64(v));
  if (typeof v === 'string') return cat(str('TEXT'), uni(v + '\0'));
  if (typeof v === 'boolean') return cat(str('bool'), u8(v ? 1 : 0));
  if (Buffer.isBuffer(v)) return cat(str('tdta'), u32(v.length), v);
  if (Array.isArray(v)) return cat(str('VlLs'), u32(v.length), v.map(val));
  if (v.$unit) return cat(str('UntF'), str(v.$unit[0]), f64(v.$unit[1]));
  if (v.$enum) return cat(str('enum'), id(v.$enum[0]), id(v.$enum[1]));
  if (v.$long !== undefined) return cat(str('long'), i32(v.$long));
  return cat(str('Objc'), desc(v));
}
function desc(o) {
  const keys = Object.keys(o).filter(k => k !== '$class');
  return cat(uni('\0'), id(o.$class || 'null'), u32(keys.length), keys.map(k => [id(k), val(o[k])]));
}
const rgb = (r, g, b) => ({ $class: 'RGBC', 'Rd  ': r, 'Grn ': g, 'Bl  ': b });

/* ----- pixels ----- */
function packbits(row) {
  const out = [];
  for (let i = 0; i < row.length;) {
    let n = 1;
    while (i + n < row.length && n < 128 && row[i + n] === row[i]) n++;
    if (n > 2) { out.push(257 - n, row[i]); i += n; continue; }
    let j = i;
    while (j < row.length && j - i < 128 && !(j + 2 < row.length && row[j] === row[j + 1] && row[j] === row[j + 2])) j++;
    out.push(j - i - 1, ...row.subarray(i, j)); i = j;
  }
  return Buffer.from(out);
}
// one plane (values 0-255, w × h) as a channel's bytes in this depth and compression
function plane(vals, w, h, depth, comp, psb) {
  const bpp = depth / 8, raw = Buffer.alloc(w * h * bpp);
  for (let i = 0; i < w * h; i++) {
    if (depth === 8) raw[i] = vals[i];
    else if (depth === 16) raw.writeUInt16BE(Math.round(vals[i] / 255 * 65535), i * 2);
    else { const c = vals[i] / 255; raw.writeFloatBE(vals.linear === false ? c : c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4), i * 4); }
  }
  if (comp === 0) return cat(u16(0), raw);
  if (comp === 1) {
    const rows = [];
    for (let y = 0; y < h; y++) rows.push(packbits(raw.subarray(y * w * bpp, (y + 1) * w * bpp)));
    return cat(u16(1), rows.map(r => (psb ? u32(r.length) : u16(r.length))), rows);
  }
  if (comp === 2) return cat(u16(2), zlib.deflateSync(raw));
  const p = Buffer.from(raw);
  for (let y = 0; y < h; y++) {
    const at = y * w * bpp;
    if (depth === 8) for (let x = w - 1; x > 0; x--) p[at + x] = (p[at + x] - p[at + x - 1]) & 255;
    else if (depth === 16) for (let x = w - 1; x > 0; x--) p.writeUInt16BE((p.readUInt16BE(at + x * 2) - p.readUInt16BE(at + x * 2 - 2)) & 0xffff, at + x * 2);
    else {
      const row = raw.subarray(at, at + w * 4), split = Buffer.alloc(w * 4);
      for (let x = 0; x < w; x++) for (let b = 0; b < 4; b++) split[b * w + x] = row[x * 4 + b];
      for (let x = w * 4 - 1; x > 0; x--) split[x] = (split[x] - split[x - 1]) & 255;
      split.copy(p, at);
    }
  }
  return cat(u16(3), zlib.deflateSync(p));
}
const toPlanes = (mode, rgba, n) => {
  const P = { 3: 3, 4: 4, 1: 1 }[mode], out = Array.from({ length: P }, () => new Uint8Array(n)), a = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const [r, g, b, al] = rgba(i); a[i] = al;
    if (mode === 3) { out[0][i] = r; out[1][i] = g; out[2][i] = b; }
    else if (mode === 1) out[0][i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    else { out[0][i] = r; out[1][i] = g; out[2][i] = b; out[3][i] = 255; }      // (stored turned over: 255 = no ink; the plain formula gives the colour back)
  }
  return { planes: out, a };
};

function makePsd(spec) {
  const { w, h, mode = 3, depth = 8, psb = false, layers = [] } = spec;
  const len = v => (psb ? u64(v) : u32(v)), nc = { 3: 3, 4: 4, 1: 1 }[mode];
  const res = (n, b) => cat(str('8BIM'), u16(n), u16(0), u32(b.length), pad(b, 2));
  const R = [res(1005, cat(u32((spec.ppi || 72) * 65536), u16(1), u16(1), u32((spec.ppi || 72) * 65536), u16(1), u16(1)))];
  if (spec.guides) R.push(res(1032, cat(u32(1), u32(576), u32(576), u32(spec.guides.length), spec.guides.map(([a, v]) => [u32(Math.round(v * 32)), u8(a === 'x' ? 0 : 1)]))));
  if (spec.light) R.push(res(1037, i32(spec.light[0])), res(1049, i32(spec.light[1])));
  if (spec.icc) R.push(res(1039, spec.icc));
  R.push(res(1057, cat(u32(1), u8(spec.noComposite ? 0 : 1), uni('t'), uni('t'), u32(1))));
  const recs = [], data = [];
  for (const L of layers) {
    const lw = L.w || 0, lh = L.h || 0, n = lw * lh, comp = L.comp === undefined ? 1 : L.comp, chans = [];
    if (L.start || L.group || (!L.px && !L.mask && !n)) for (let c = -1; c < nc; c++) chans.push([c, u16(0)]);
    else {
      const P = toPlanes(mode, i => (L.px ? L.px(i % lw, Math.floor(i / lw)) : [0, 0, 0, 0]), n);
      chans.push([-1, plane(P.a, lw, lh, depth, comp, psb)]);
      P.a.linear = false;
      P.planes.forEach((p, c) => chans.push([c, plane(p, lw, lh, depth, comp, psb)]));
      if (depth === 32) { const A = new Uint8Array(P.a); A.linear = false; chans[0] = [-1, plane(A, lw, lh, depth, comp, psb)]; }
    }
    let mask = u32(0);
    if (L.mask) {
      const M = L.mask, mv = new Uint8Array(M.w * M.h);
      for (let i = 0; i < mv.length; i++) mv[i] = M.px(i % M.w, Math.floor(i / M.w));
      mv.linear = false;
      chans.push([-2, plane(mv, M.w, M.h, depth, comp, psb)]);
      const par = M.density !== undefined || M.feather !== undefined;
      const extra = par ? cat(u8((M.density !== undefined ? 1 : 0) | (M.feather !== undefined ? 2 : 0)), M.density !== undefined && u8(M.density), M.feather !== undefined && f64(M.feather)) : Buffer.alloc(2);
      const R = M.real;      // (what was painted, beside a vector mask: the mask itself is then the two together)
      if (R) { const rv = new Uint8Array(R.w * R.h); for (let i = 0; i < rv.length; i++) rv[i] = R.px(i % R.w, Math.floor(i / R.w)); rv.linear = false; chans.push([-3, plane(rv, R.w, R.h, depth, comp, psb)]); }
      const body = pad(cat(i32(M.t), i32(M.l), i32(M.t + M.h), i32(M.l + M.w), u8(M.outside), u8((M.off ? 2 : 0) | (par ? 16 : 0) | (R ? 8 : 0)), R && !par ? null : extra, R && cat(u8(0), u8(R.outside), i32(R.t), i32(R.l), i32(R.t + R.h), i32(R.l + R.w))), 4);
      mask = cat(u32(body.length), body);
    }
    const tags = { luni: uni(L.name || 'Layer'), ...(L.tags || {}) };
    if (L.fill !== undefined) tags.iOpa = cat(u8(L.fill), Buffer.alloc(3));
    if (L.protect) tags.lspf = u32(L.protect);
    if (L.label) tags.lclr = cat(u16(L.label), Buffer.alloc(6));
    if (L.start) tags.lsct = u32(3);
    if (L.group) tags.lsct = cat(u32(L.group.open === false ? 2 : 1), str('8BIM'), str(L.group.blend || 'pass'));
    const tagBytes = Object.entries(tags).map(([k, b]) => { const p = pad(b, 4); return cat(str('8BIM'), str(k), u32(p.length), p); });
    const ranges = cat(u32(0)), extra = cat(mask, ranges, pascal(L.name ? L.name.replace(/[^\x20-\x7e]/g, '?') : 'Layer', 4), tagBytes);
    recs.push(cat(i32(L.t || 0), i32(L.l || 0), i32((L.t || 0) + lh), i32((L.l || 0) + lw), u16(chans.length), chans.map(([c, b]) => [i16(c), len(b.length)]),
      str('8BIM'), str(L.group ? (L.group.blend || 'pass') : L.blend || 'norm'), u8(L.opacity === undefined ? 255 : L.opacity), u8(L.clip ? 1 : 0), u8((L.hidden ? 2 : 0) | 8), u8(0), u32(extra.length), extra));
    data.push(...chans.map(c => c[1]));
  }
  let info = layers.length ? pad(cat(i16(layers.length), recs, data), 4) : Buffer.alloc(0);
  const globals = Object.entries(spec.globals || {}).map(([k, b]) => { const big = psb && ['lnk2', 'Lr16', 'Lr32', 'FMsk'].includes(k), p = pad(b, 4); return cat(str('8BIM'), str(k), big ? u64(b.length) : u32(b.length), p); });
  let section;
  if (depth === 8 || !layers.length) section = cat(len(info.length), info, u32(0), globals);
  else { const key = depth === 16 ? 'Lr16' : 'Lr32'; section = cat(len(0), u32(0), str('8BIM'), str(key), len(info.length), info, globals); }
  const all = section.length ? cat(len(section.length), section) : len(0);
  const C = toPlanes(mode, i => (spec.composite ? spec.composite(i % w, Math.floor(i / w)) : [255, 255, 255, 255]), w * h), ccomp = spec.compositeComp === undefined ? 1 : spec.compositeComp;
  const cps = spec.compositeAlpha ? [...C.planes, Object.assign(C.a, { linear: false })] : C.planes;
  let comp;
  if (ccomp === 0) comp = cat(u16(0), cps.map(p => plane(p, w, h, depth, 0, psb).subarray(2)));
  else { const pl = cps.map(p => plane(p, w, h, depth, 1, psb).subarray(2)), k = psb ? 4 : 2; comp = cat(u16(1), pl.map(b => b.subarray(0, h * k)), pl.map(b => b.subarray(h * k))); }
  return cat(str('8BPS'), u16(psb ? 2 : 1), Buffer.alloc(6), u16(cps.length), u32(h), u32(w), u16(depth), u16(mode), u32(0), u32(cat(R).length), cat(R), all, comp);
}

/* ----- vector paths: [{ op, closed, pts: [[before], [anchor], [after]] in px as [x, y] }] ----- */
function pathTag(paths, w, h, flags = 0) {
  const fx = v => i32(Math.round(v * 16777216)), rec = (t, b) => { const o = Buffer.alloc(26); o.writeUInt16BE(t); b.copy(o, 2); return o; };
  return cat(u32(3), u32(flags), rec(6, Buffer.alloc(24)), rec(8, u16(0)), paths.map(p => [rec(p.closed === false ? 3 : 0, cat(u16(p.pts.length), u16(p.op === undefined ? 1 : p.op & 0xffff), u16(1))),
    p.pts.map(k => rec(p.closed === false ? 4 : 1, cat(k.map(([x, y]) => [fx(y / h), fx(x / w)]))))]));
}

module.exports = Object.assign(makePsd, { desc, rgb, pathTag, uni, pascal, cat, u8, u16, i16, u32, i32, u64, f64, f32, str, pad });
