/* Typegen: OpenType features of a font file. A canvas has no font-feature-settings, so a feature that is off by default
   (discretionary ligatures, swashes, old-style figures…) is turned on by writing a copy of the font in which the feature's
   lookups belong to a feature the browser always applies ('rlig'). Glyphs and outlines are untouched.
     TGFontFeat.tags(buf)      the GSUB feature tags of the font, sorted
     TGFontFeat.axes(buf)      a variable font's axes [{ tag, min, def, max }], else []
     TGFontFeat.bake(buf, on)  a copy of the font (ArrayBuffer) with those tags always on; null when there is nothing to do
   No DOM. Test: node --test _test/fontfeat.test.js
*/
'use strict';
(function (root) {
  const tagAt = (v, p) => String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3));
  function tables(buf) {
    const v = new DataView(buf), n = v.getUint16(4), out = new Map();
    for (let i = 0; i < n; i++) { const p = 12 + i * 16; out.set(tagAt(v, p), { off: v.getUint32(p + 8), len: v.getUint32(p + 12) }); }
    return out;
  }
  function gsub(buf) {
    const t = tables(buf).get('GSUB');
    if (!t || t.len < 10) return null;
    const v = new DataView(buf, t.off, t.len), S = v.getUint16(4), F = v.getUint16(6), L = v.getUint16(8);
    if (!S || !F || !L) return null;
    const feats = [];
    for (let i = 0, n = v.getUint16(F); i < n; i++) {
      const p = F + 2 + i * 6, at = F + v.getUint16(p + 4), lookups = [];
      for (let k = 0, m = v.getUint16(at + 2); k < m; k++) lookups.push(v.getUint16(at + 4 + k * 2));
      feats.push({ tag: tagAt(v, p), lookups });
    }
    const lang = at => { const list = []; for (let k = 0, m = v.getUint16(at + 4); k < m; k++) list.push(v.getUint16(at + 6 + k * 2)); return { req: v.getUint16(at + 2), list }; };
    const scripts = [];
    for (let i = 0, n = v.getUint16(S); i < n; i++) {
      const p = S + 2 + i * 6, at = S + v.getUint16(p + 4), d = v.getUint16(at), langs = [];
      for (let k = 0, m = v.getUint16(at + 2); k < m; k++) { const q = at + 4 + k * 6; langs.push({ tag: tagAt(v, q), ...lang(at + v.getUint16(q + 4)) }); }
      scripts.push({ tag: tagAt(v, p), def: d ? lang(at + d) : null, langs });
    }
    return { t, v, L, feats, scripts };
  }
  const tags = buf => { try { const g = gsub(buf); return g ? [...new Set(g.feats.map(f => f.tag))].sort() : []; } catch (e) { return []; } };
  function axes(buf) {
    try {
      const t = tables(buf).get('fvar');
      if (!t) return [];
      const v = new DataView(buf, t.off, t.len), at = v.getUint16(4), n = v.getUint16(8), size = v.getUint16(10), fx = p => v.getInt32(p) / 65536, out = [];
      for (let i = 0; i < n; i++) { const p = at + i * size; out.push({ tag: tagAt(v, p), min: fx(p + 4), def: fx(p + 8), max: fx(p + 12) }); }
      return out;
    } catch (e) { return []; }
  }
  function bake(buf, on) {
    const g = gsub(buf), want = new Set(on || []);
    if (!g || !g.feats.some(f => want.has(f.tag))) return null;
    // each language system gets feature records of its own (shared when alike), the wanted ones gathered into its 'rlig'
    const recs = [], byKey = new Map();
    const rec = (tag, lookups) => { const key = tag + ':' + lookups.join(','); if (!byKey.has(key)) { byKey.set(key, recs.length); recs.push({ tag, lookups }); } return byKey.get(key); };
    const redo = sys => {
      const put = new Set(), out = [];
      for (const i of sys.list) {
        const f = g.feats[i];
        if (!f) continue;
        if (want.has(f.tag) || f.tag === 'rlig') f.lookups.forEach(k => put.add(k));
        else out.push(rec(f.tag, f.lookups));
      }
      if (put.size) out.push(rec('rlig', [...put].sort((a, b) => a - b)));
      const r = g.feats[sys.req];
      return { req: r ? rec(r.tag, r.lookups) : 0xFFFF, list: out };
    };
    const scripts = g.scripts.map(s => ({ tag: s.tag, def: s.def && redo(s.def), langs: s.langs.map(l => ({ tag: l.tag, ...redo(l) })) }));
    const order = recs.map((r, i) => i).sort((a, b) => (recs[a].tag < recs[b].tag ? -1 : recs[a].tag > recs[b].tag ? 1 : a - b)), place = [];
    order.forEach((i, k) => { place[i] = k; });      // (feature records are kept in tag order)
    const bytes = [], u16 = n => bytes.push(n >> 8 & 255, n & 255), str = s => { for (let i = 0; i < 4; i++) bytes.push(s.charCodeAt(i)); };
    const put16 = (p, n) => { if (n > 0xFFFF) throw new Error('too big'); bytes[p] = n >> 8 & 255; bytes[p + 1] = n & 255; };
    u16(1); u16(0); u16(10); u16(0); u16(0);      // header 1.0: script list, feature list, lookup list
    const S = bytes.length;
    u16(scripts.length);
    const sAt = scripts.map(s => { str(s.tag); u16(0); return bytes.length - 2; });
    const sys = y => { u16(0); u16(y.req === 0xFFFF ? 0xFFFF : place[y.req]); const l = y.list.map(i => place[i]).sort((a, b) => a - b); u16(l.length); l.forEach(u16); };
    scripts.forEach((s, i) => {
      const at = bytes.length;
      put16(sAt[i], at - S);
      u16(0); u16(s.langs.length);
      const lAt = s.langs.map(l => { str(l.tag); u16(0); return bytes.length - 2; });
      if (s.def) { put16(at, bytes.length - at); sys(s.def); }
      s.langs.forEach((l, k) => { put16(lAt[k], bytes.length - at); sys(l); });
    });
    const F = bytes.length;
    put16(6, F);
    u16(recs.length);
    const fAt = order.map(i => { str(recs[i].tag); u16(0); return bytes.length - 2; });
    order.forEach((i, k) => { put16(fAt[k], bytes.length - F); u16(0); u16(recs[i].lookups.length); recs[i].lookups.forEach(u16); });
    while (bytes.length & 3) bytes.push(0);
    put16(8, bytes.length);
    // (the lookups as they were: everything inside them is measured from inside them)
    const tail = new Uint8Array(buf, g.t.off + g.L, g.t.len - g.L), table = new Uint8Array(bytes.length + tail.length);
    table.set(bytes); table.set(tail, bytes.length);
    return withTable(buf, 'GSUB', table);
  }
  // the font with one table replaced (the others copied, the directory written again)
  function withTable(buf, tag, data) {
    const v = new DataView(buf), n = v.getUint16(4), list = [];
    for (let i = 0; i < n; i++) { const p = 12 + i * 16, t = tagAt(v, p); list.push({ tag: t, data: t === tag ? data : new Uint8Array(buf, v.getUint32(p + 8), v.getUint32(p + 12)) }); }
    let at = 12 + n * 16;
    for (const t of list) { t.off = at; at += t.data.length + 3 & ~3; }
    const out = new Uint8Array(at), w = new DataView(out.buffer);
    out.set(new Uint8Array(buf, 0, 12));
    const sum = (off, len) => { let s = 0; for (let i = off; i < off + len; i += 4) s = s + w.getUint32(i) >>> 0; return s; };
    list.forEach((t, i) => {
      out.set(t.data, t.off);
      const p = 12 + i * 16;
      for (let k = 0; k < 4; k++) out[p + k] = t.tag.charCodeAt(k);
      if (t.tag === 'head') w.setUint32(t.off + 8, 0);
      w.setUint32(p + 4, sum(t.off, t.data.length + 3 & ~3)); w.setUint32(p + 8, t.off); w.setUint32(p + 12, t.data.length);
    });
    const head = list.find(t => t.tag === 'head');
    if (head) w.setUint32(head.off + 8, 0xB1B0AFBA - sum(0, at) >>> 0);
    return out.buffer;
  }
  root.TGFontFeat = { tags, axes, bake };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TGFontFeat;
})(typeof window !== 'undefined' ? window : globalThis);
