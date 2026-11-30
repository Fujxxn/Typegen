/* TGVecText: canvas text as vector outlines, for print (PDF export draws text this way: app-pdf.js).
   The app's own text drawing is recorded, not redone: every fillText / strokeText a text layer makes is kept as a run
   (its string, place, transform and the context's font settings, app side), and here each run is laid out the way the
   browser draws it (the font's advances, kerning from GPOS or kern, letter spacing after every letter, word spacing on
   spaces, ligatures only while the letters are not spaced) and turned into one SVG path in the layer's own units.
   The app checks every layer's outlines against the canvas pixel by pixel and keeps the picture when they differ, so a
   font the browser shaped otherwise (contextual forms, a fallback face for a missing letter) never reaches print.
   parseFont: a canvas font string → { style, weight, px, families }. No DOM; opentype.js fonts are passed in.
   Test: node --test _test/vectext.test.js */
'use strict';
(function (root) {
  const N = v => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? '0' : String(r); };

  // "italic 600 153.6px "Fam A", Inter, sans-serif" → { italic, weight, px, families: ['Fam A', 'Inter', 'sans-serif'] }
  function parseFont(s) {
    const m = /^\s*((?:(?:italic|oblique|normal|small-caps|bold|bolder|lighter|\d{3}|(?:semi-|extra-|ultra-)?(?:condensed|expanded))\s+)*)([\d.]+)px(?:\s*\/\s*\S+)?\s+(.+)$/i.exec(String(s));
    if (!m) return null;
    const words = m[1].trim().split(/\s+/).filter(Boolean);
    let weight = 400, italic = false;
    for (const w of words) { if (/^\d{3}$/.test(w)) weight = +w; else if (w === 'bold') weight = 700; else if (w === 'italic' || w === 'oblique') italic = true; }
    const families = m[3].match(/"[^"]*"|'[^']*'|[^,]+/g).map(f => f.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    return { italic, weight, px: +m[2], families };
  }

  // run: { t, x, y, m: [a, b, c, d, e, f] (text px → units), px, ls (letter spacing, px), ws (word spacing, px),
  //   kern: bool, alpha (how far below the run's y its alphabetic baseline is, px), vary: { v: variable(bytes), c: v.norm(values) },
  //   pos: where each letter (code point) starts, px from x, as the browser placed it (measureText of each prefix: kerning,
  //   letter and word spacing as it did them; letters then drawn one by one, no ligatures) }
  // → { d: SVG path data in units, w: the run's advance in px, glyphs, missing: letters the font has no glyph for }
  function runPath(font, run) {
    const scale = run.px / font.unitsPerEm, liga = !run.ls;      // (the browser joins no letters once they are spaced)
    if (run.pos) return placed(font, run, scale);
    const glyphs = font.stringToGlyphs(String(run.t), { features: { liga, rlig: true } });
    const [a, b, c, d, e, f] = run.m, T = (x, y) => [a * x + c * y + e, b * x + d * y + f];
    let x = run.x, out = '', missing = 0;
    for (const ch of String(run.t)) if (!/\s/.test(ch) && !font.charToGlyphIndex(ch)) missing++;      // (the browser would draw these from another face)
    const y = run.y + (run.alpha || 0);
    for (let i = 0; i < glyphs.length; i++) {
      const g = glyphs[i];
      if (i > 0 && run.kern !== false) x += font.getKerningValue(glyphs[i - 1], g) * scale;
      const vg = run.vary && run.vary.v.glyph(g.index, run.vary.c);
      if (run.vary && !vg) return { d: '', w: 0, glyphs: glyphs.length, missing: missing + 1 };      // (a glyph this reader cannot vary)
      if (vg) { out += ttPath(vg, x, y, scale, T); x += vg.adv * scale + (run.ls || 0) + (g.unicode === 32 || g.unicode === 160 ? run.ws || 0 : 0); continue; }
      const p = g.getPath(x, y, run.px);
      for (const cmd of p.commands) {
        if (cmd.type === 'Z') { out += 'Z'; continue; }
        const pts = cmd.type === 'C' ? [[cmd.x1, cmd.y1], [cmd.x2, cmd.y2], [cmd.x, cmd.y]] : cmd.type === 'Q' ? [[cmd.x1, cmd.y1], [cmd.x, cmd.y]] : [[cmd.x, cmd.y]];
        out += cmd.type + pts.map(q => T(q[0], q[1]).map(N).join(' ')).join(' ');
      }
      x += (g.advanceWidth || 0) * scale + (run.ls || 0) + (g.unicode === 32 || g.unicode === 160 ? run.ws || 0 : 0);
    }
    return { d: out, w: x - run.x, glyphs: glyphs.length, missing };
  }

  /* ----- variable TrueType fonts (glyf + gvar): a glyph's outline and advance at a place on the axes, as the browser
     draws it (fontTools' instancer is the reference: _test/tools/make-vartext-fixture.py). opentype.js draws only the
     default instance. ----- */
  // bytes → { axes: [{ tag, min, def, max }], norm(values), glyph(gid, coords) → { pts, ends, on, adv } | null } or null
  function variable(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const u16 = o => dv.getUint16(o), i16 = o => dv.getInt16(o), u32 = o => dv.getUint32(o), f2 = o => dv.getInt16(o) / 16384, fx = o => dv.getInt32(o) / 65536;
    const T = {}, n = u16(4);
    for (let i = 0; i < n; i++) { const r = 12 + 16 * i; T[String.fromCharCode(b[r], b[r + 1], b[r + 2], b[r + 3])] = u32(r + 8); }
    if (T.fvar == null || T.gvar == null || T.glyf == null || T.loca == null) return null;
    const axes = [], fo = T.fvar, ac = u16(fo + 8), as = u16(fo + 10);
    for (let i = 0; i < ac; i++) { const r = fo + u16(fo + 4) + i * as; axes.push({ tag: String.fromCharCode(b[r], b[r + 1], b[r + 2], b[r + 3]), min: fx(r + 4), def: fx(r + 8), max: fx(r + 12) }); }
    const avar = [];
    if (T.avar != null) { let r = T.avar + 8; for (let i = 0; i < ac; i++) { const m = u16(r), seg = []; for (let k = 0; k < m; k++) seg.push([f2(r + 2 + 4 * k), f2(r + 4 + 4 * k)]); avar.push(seg); r += 2 + 4 * m; } }
    // the user's values ({ wght: 600 }) → normalised coordinates, through avar
    const norm = vals => axes.map((a, i) => {
      const v = Math.min(a.max, Math.max(a.min, vals[a.tag] ?? a.def));
      let c = v < a.def ? (a.def === a.min ? 0 : (v - a.def) / (a.def - a.min)) : (a.max === a.def ? 0 : (v - a.def) / (a.max - a.def));
      const seg = avar[i];
      if (seg && seg.length) for (let k = 1; k < seg.length; k++) if (c <= seg[k][0]) { const [x0, y0] = seg[k - 1], [x1, y1] = seg[k]; c = x1 === x0 ? y1 : y0 + (c - x0) * (y1 - y0) / (x1 - x0); break; }
      return c;
    });
    const long = i16(T.head + 50) === 1, numGlyphs = u16(T.maxp + 4), nhm = u16(T.hhea + 34);
    const loca = g => (long ? u32(T.loca + 4 * g) : u16(T.loca + 2 * g) * 2);
    const adv0 = g => u16(T.hmtx + 4 * Math.min(g, nhm - 1));
    // gvar: the shared tuples and where each glyph's variations are
    const G = T.gvar, gAxes = u16(G + 4), nShared = u16(G + 6), sharedAt = G + u32(G + 8), gCount = u16(G + 12), gLong = u16(G + 14) & 1, dataAt = G + u32(G + 16);
    const gOff = g => (gLong ? u32(G + 20 + 4 * g) : u16(G + 20 + 2 * g) * 2);
    const shared = []; for (let i = 0; i < nShared; i++) { const t = []; for (let a = 0; a < gAxes; a++) t.push(f2(sharedAt + 2 * (i * gAxes + a))); shared.push(t); }
    const points = (o, total) => {      // packed point numbers → [list | null for all, new offset]
      let c = b[o++];
      if (c === 0) return [null, o];
      if (c & 0x80) c = ((c & 0x7f) << 8) | b[o++];
      const out = []; let last = 0;
      while (out.length < c) { const ctl = b[o++], words = ctl & 0x80, k = (ctl & 0x7f) + 1; for (let i = 0; i < k && out.length < c; i++) { last += words ? u16(o) : b[o]; o += words ? 2 : 1; out.push(last); } }
      return [out, o];
    };
    const deltas = (o, count) => {
      const out = new Array(count);
      let i = 0;
      while (i < count) { const ctl = b[o++], k = (ctl & 0x3f) + 1; for (let j = 0; j < k && i < count; j++) { if (ctl & 0x80) out[i++] = 0; else if (ctl & 0x40) { out[i++] = i16(o); o += 2; } else { out[i++] = (b[o] << 24) >> 24; o += 1; } } }
      return [out, o];
    };
    const scalar = (peak, lo, hi, c) => {
      let s = 1;
      for (let a = 0; a < peak.length; a++) {
        const p = peak[a]; if (p === 0) continue;
        const v = c[a], l = lo ? lo[a] : Math.min(p, 0), h = hi ? hi[a] : Math.max(p, 0);
        if (v === p) continue;
        if (v <= l || v >= h) return 0;
        s *= v < p ? (v - l) / (p - l) : (v - h) / (p - h);
      }
      return s;
    };
    // the deltas for glyph g at c, as [dx[], dy[]] over its points (+ 4 phantom points); orig/ends for IUP (null: a composite)
    function glyphDeltas(g, c, nPts, orig, ends) {
      const dx = new Float64Array(nPts), dy = new Float64Array(nPts);
      if (g >= gCount || gOff(g) === gOff(g + 1)) return [dx, dy];
      const base = dataAt + gOff(g), cnt = u16(base), off = u16(base + 2);
      let h = base + 4, d = base + off, sharedPts = null;
      if (cnt & 0x8000) [sharedPts, d] = points(d, nPts);
      for (let t = 0; t < (cnt & 0x0fff); t++) {
        const size = u16(h), idx = u16(h + 2);
        h += 4;
        let peak;
        if (idx & 0x8000) { peak = []; for (let a = 0; a < gAxes; a++) peak.push(f2(h + 2 * a)); h += 2 * gAxes; } else peak = shared[idx & 0x0fff];
        let lo = null, hi = null;
        if (idx & 0x4000) { lo = []; hi = []; for (let a = 0; a < gAxes; a++) lo.push(f2(h + 2 * a)); h += 2 * gAxes; for (let a = 0; a < gAxes; a++) hi.push(f2(h + 2 * a)); h += 2 * gAxes; }
        const s = scalar(peak, lo, hi, c), start = d;
        d += size;
        if (!s) continue;
        let o = start, pts = sharedPts;
        if (idx & 0x2000) [pts, o] = points(o, nPts);
        const k = pts ? pts.length : nPts;
        let xs, ys;
        [xs, o] = deltas(o, k); [ys] = deltas(o, k);
        if (!pts) { for (let i = 0; i < nPts; i++) { dx[i] += xs[i] * s; dy[i] += ys[i] * s; } continue; }
        const tx = new Float64Array(nPts), ty = new Float64Array(nPts), has = new Uint8Array(nPts);
        pts.forEach((p, i) => { if (p < nPts) { tx[p] += xs[i]; ty[p] += ys[i]; has[p] = 1; } });
        if (orig) iup(orig, ends, tx, ty, has);
        for (let i = 0; i < nPts; i++) { dx[i] += tx[i] * s; dy[i] += ty[i] * s; }
      }
      return [dx, dy];
    }
    // points a tuple leaves out move with their neighbours that it moves (interpolated between them, per contour)
    function iup(orig, ends, tx, ty, has) {
      let s = 0;
      for (const e of ends) {
        const idx = []; for (let i = s; i <= e; i++) if (has[i]) idx.push(i);
        if (idx.length && idx.length < e - s + 1) {
          if (idx.length === 1) { for (let i = s; i <= e; i++) if (!has[i]) { tx[i] = tx[idx[0]]; ty[i] = ty[idx[0]]; } }
          else for (let k = 0; k < idx.length; k++) {
            const a = idx[k], bb = idx[(k + 1) % idx.length];
            for (let i = a + 1; ; i++) {
              if (i > e) i = s;
              if (i === bb) break;
              for (const [d, ax] of [[tx, 0], [ty, 1]]) {
                let x1 = orig[a][ax], x2 = orig[bb][ax], d1 = d[a], d2 = d[bb];
                if (x1 > x2) { [x1, x2] = [x2, x1]; [d1, d2] = [d2, d1]; }
                const x = orig[i][ax];
                d[i] = x1 === x2 ? (d1 === d2 ? d1 : 0) : x <= x1 ? d1 : x >= x2 ? d2 : d1 + (x - x1) * (d2 - d1) / (x2 - x1);
              }
            }
          }
        }
        s = e + 1;
      }
    }
    // a glyph's points at c (font units, y up), its contour ends, on-curve flags and advance; null: not drawable here
    function glyph(g, c, depth = 0) {
      if (g >= numGlyphs || depth > 8) return null;
      const o = T.glyf + loca(g), len = loca(g + 1) - loca(g);
      if (len <= 0) {      // (an empty glyph, a space: only its advance varies)
        const [dx] = glyphDeltas(g, c, 4, null, []);
        return { pts: [], ends: [], on: [], adv: adv0(g) + dx[1] - dx[0] };
      }
      const nc = i16(o);
      if (nc >= 0) {
        const ends = []; for (let i = 0; i < nc; i++) ends.push(u16(o + 10 + 2 * i));
        const np = nc ? ends[nc - 1] + 1 : 0;
        let p = o + 10 + 2 * nc; p += 2 + u16(p);
        const flags = [];
        while (flags.length < np) { const f = b[p++]; flags.push(f); if (f & 8) { let r = b[p++]; while (r-- > 0) flags.push(f); } }
        const xs = [], ys = [];
        let v = 0;
        for (const f of flags) { if (f & 2) { const d = b[p++]; v += f & 16 ? d : -d; } else if (!(f & 16)) { v += i16(p); p += 2; } xs.push(v); }
        v = 0;
        for (const f of flags) { if (f & 4) { const d = b[p++]; v += f & 32 ? d : -d; } else if (!(f & 32)) { v += i16(p); p += 2; } ys.push(v); }
        const orig = xs.map((x, i) => [x, ys[i]]);
        const [dx, dy] = glyphDeltas(g, c, np + 4, orig, ends);
        return { pts: orig.map(([x, y], i) => [x + dx[i], y + dy[i]]), ends, on: flags.map(f => f & 1), adv: adv0(g) + dx[np + 1] - dx[np] };
      }
      // a composite: its parts, each varied, placed by its (varied) offset
      const comps = [];
      let p = o + 10, more = true;
      while (more) {
        const fl = u16(p), gi = u16(p + 2);
        p += 4;
        if (!(fl & 2)) return null;      // (parts placed by point numbers: not here)
        let ax, ay;
        if (fl & 1) { ax = i16(p); ay = i16(p + 2); p += 4; } else { ax = (b[p] << 24) >> 24; ay = (b[p + 1] << 24) >> 24; p += 2; }
        let m = [1, 0, 0, 1];
        if (fl & 8) { const s = f2(p); m = [s, 0, 0, s]; p += 2; } else if (fl & 0x40) { m = [f2(p), 0, 0, f2(p + 2)]; p += 4; } else if (fl & 0x80) { m = [f2(p), f2(p + 2), f2(p + 4), f2(p + 6)]; p += 8; }
        comps.push({ gi, ax, ay, m });
        more = !!(fl & 0x20);
      }
      const [dx, dy] = glyphDeltas(g, c, comps.length + 4, null, null), pts = [], ends = [], on = [];
      comps.forEach((k, i) => {
        const part = glyph(k.gi, c, depth + 1);
        if (!part) return;
        const ox = k.ax + dx[i], oy = k.ay + dy[i], base = pts.length;
        for (const [x, y] of part.pts) pts.push([k.m[0] * x + k.m[2] * y + ox, k.m[1] * x + k.m[3] * y + oy]);
        for (const e of part.ends) ends.push(base + e);
        on.push(...part.on);
      });
      const nC = comps.length;
      return { pts, ends, on, adv: adv0(g) + dx[nC + 1] - dx[nC] };
    }
    return { axes, norm, glyph };
  }
  // TrueType points (font units, y up) as path commands at x, y (y down), px a em: quadratic curves, implied on-curve points
  function ttPath(gl, x, y, k, T2) {
    let out = '', s = 0;
    const P = q => T2(x + q[0] * k, y - q[1] * k).map(N).join(' ');
    for (const e of gl.ends) {
      const pts = gl.pts.slice(s, e + 1), on = gl.on.slice(s, e + 1), n = pts.length;
      s = e + 1;
      if (!n) continue;
      const f = on.indexOf(1), start = f < 0 ? [(pts[0][0] + pts[n - 1][0]) / 2, (pts[0][1] + pts[n - 1][1]) / 2] : pts[f];
      const seq = f < 0 ? pts.map((q, i) => [q, 0]) : Array.from({ length: n }, (_, j) => { const i = (f + 1 + j) % n; return [pts[i], on[i]]; });
      out += 'M' + P(start);
      let ctrl = null;
      for (const [q, isOn] of seq) {
        if (isOn) { out += ctrl ? 'Q' + P(ctrl) + ' ' + P(q) : 'L' + P(q); ctrl = null; }
        else { if (ctrl) { const mid = [(ctrl[0] + q[0]) / 2, (ctrl[1] + q[1]) / 2]; out += 'Q' + P(ctrl) + ' ' + P(mid); } ctrl = q; }
      }
      if (ctrl) out += 'Q' + P(ctrl) + ' ' + P(start);
      out += 'Z';
    }
    return out;
  }

  /* ----- substitutions (GSUB) the browser makes by default: ccmp, locl, rlig, rclt, calt, and while letters are not
     spaced liga and clig (Chrome turns the optional ones off with letter spacing). Lookups in list order, each over the
     whole run, as shapers do: single, multiple, ligature, context and chained context (all formats), extension. Each
     glyph keeps the index of the letter it came from, so the browser's places still apply. (Lookup flags are not read:
     marks are rare in Latin type.) ----- */
  function covIndex(cov, gid) {
    if (!cov) return -1;
    if (cov.format === 1) return cov.glyphs.indexOf(gid);
    for (const r of cov.ranges) if (gid >= r.start && gid <= r.end) return r.index + gid - r.start;
    return -1;
  }
  function classOf(cd, gid) {
    if (!cd) return 0;
    if (cd.format === 1) { const i = gid - cd.startGlyph; return i >= 0 && i < cd.classes.length ? cd.classes[i] : 0; }
    for (const r of cd.ranges) if (gid >= r.start && gid <= r.end) return r.classId;
    return 0;
  }
  function gsubShape(font, text, spaced) {
    const gs = [];
    let ci = 0;
    for (const ch of String(text)) gs.push({ g: font.charToGlyphIndex(ch), ci: ci++ });
    const G = font.tables && font.tables.gsub;
    if (!G || !G.features || !G.lookups) return gs;
    const want = new Set(['ccmp', 'locl', 'rlig', 'rclt', 'calt', ...(spaced ? [] : ['liga', 'clig'])]);
    const sc = (G.scripts || []).find(s => s.tag === 'latn') || (G.scripts || []).find(s => s.tag === 'DFLT') || (G.scripts || [])[0];
    const ls = sc && sc.script && sc.script.defaultLangSys;
    const fidx = ls ? ls.featureIndexes : G.features.map((_, i) => i), lookups = new Set();
    for (const i of fidx) { const f = G.features[i]; if (f && want.has(f.tag)) for (const k of f.feature.lookupListIndexes) lookups.add(k); }
    const subs = L => (L.lookupType === 7 ? L.subtables.map(s => ({ ...s.extension, lookupType: s.extensionLookupType || s.lookupType })) : L.subtables.map(s => ({ ...s, lookupType: L.lookupType })));
    // one subtable at position i: the new glyphs and how many were taken, or null
    const at = (st, i) => {
      const gid = gs[i].g;
      switch (st.lookupType) {
        case 1: { const k = covIndex(st.coverage, gid); if (k < 0) return null; return { take: 1, out: [st.substFormat === 1 ? (gid + st.deltaGlyphId) & 0xffff : st.substitute[k]] }; }
        case 2: { const k = covIndex(st.coverage, gid); if (k < 0) return null; return { take: 1, out: st.sequences[k].slice() }; }
        case 4: {
          const k = covIndex(st.coverage, gid); if (k < 0) return null;
          for (const lig of st.ligatureSets[k]) {
            const n = lig.components.length;
            if (i + n < gs.length + 0 && lig.components.every((c, j) => gs[i + 1 + j] && gs[i + 1 + j].g === c)) return { take: n + 1, out: [lig.ligGlyph] };
          }
          return null;
        }
        case 5: case 6: {
          const chain = st.lookupType === 6, f = st.substFormat;
          let inLen = 0, recs = null;
          const seqOk = (list, from, dir, test) => list.every((x, j) => { const p = from + dir * j; return p >= 0 && p < gs.length && test(x, gs[p].g); });
          if (f === 3) {
            const inp = st.inputCoverage || st.coverages, back = st.backtrackCoverage || [], ahead = st.lookaheadCoverage || [];
            inLen = inp.length;
            if (!seqOk(inp, i, 1, (c, g) => covIndex(c, g) >= 0) || !seqOk(back, i - 1, -1, (c, g) => covIndex(c, g) >= 0) || !seqOk(ahead, i + inLen, 1, (c, g) => covIndex(c, g) >= 0)) return null;
            recs = st.lookupRecords || st.substLookupRecords;
          } else if (f === 1) {
            const k = covIndex(st.coverage, gid); if (k < 0) return null;
            const set = (chain ? st.chainRuleSets : st.ruleSets)[k] || [];
            for (const r of set) {
              const inp = r.input, back = r.backtrack || [], ahead = r.lookahead || [];
              inLen = inp.length + 1;
              if (seqOk(inp, i + 1, 1, (x, g) => x === g) && seqOk(back, i - 1, -1, (x, g) => x === g) && seqOk(ahead, i + inLen, 1, (x, g) => x === g)) { recs = r.lookupRecords; break; }
            }
            if (!recs) return null;
          } else {
            if (covIndex(st.coverage, gid) < 0) return null;
            const cl = classOf(chain ? st.inputClassDef : st.classDef, gid), set = (chain ? st.chainClassSet : st.classSets)[cl] || [];
            for (const r of set) {
              const inp = r.input || r.classes, back = r.backtrack || [], ahead = r.lookahead || [];
              inLen = inp.length + 1;
              if (seqOk(inp, i + 1, 1, (x, g) => classOf(chain ? st.inputClassDef : st.classDef, g) === x) && seqOk(back, i - 1, -1, (x, g) => classOf(st.backtrackClassDef, g) === x)
                && seqOk(ahead, i + inLen, 1, (x, g) => classOf(st.lookaheadClassDef, g) === x)) { recs = r.lookupRecords; break; }
            }
            if (!recs) return null;
          }
          for (const rec of recs) { const p = i + rec.sequenceIndex; if (p < gs.length) one(G.lookups[rec.lookupListIndex], p, true); }
          return { take: inLen, out: null };
        }
        default: return null;
      }
    };
    // a lookup at one place (nested: once; else it moves on past what it changed)
    function one(L, i, nested) {
      for (const st of subs(L)) {
        const r = at(st, i);
        if (!r) continue;
        if (r.out) { const ci0 = gs[i].ci; gs.splice(i, r.take, ...r.out.map(g => ({ g, ci: ci0 }))); return nested ? 1 : r.out.length; }
        return r.take;
      }
      return 0;
    }
    for (const k of [...lookups].sort((a, b) => a - b)) {
      const L = G.lookups[k];
      if (!L) continue;
      for (let i = 0; i < gs.length;) { const n = one(L, i, false); i += n > 0 ? n : 1; }
    }
    return gs;
  }

  // a run with its letters' places given: each glyph at the place of the letter it came from
  function placed(font, run, scale) {
    const [a, b, c, d, e, f] = run.m, T = (x, y) => [a * x + c * y + e, b * x + d * y + f], y = run.y + (run.alpha || 0);
    let out = '', missing = 0, w = 0;
    const ds = [], chars = Array.from(String(run.t)), shaped = gsubShape(font, run.t, !!run.ls), seen = new Map();
    for (const { g: gid, ci } of shaped) {
      const ch = chars[ci], n = seen.get(ci) || 0;
      seen.set(ci, n + 1);
      // (a letter that became two glyphs: the second right after the first's advance)
      const x = run.x + run.pos[ci] + (n ? shaped.filter(s => s.ci === ci).slice(0, n).reduce((s2, s) => s2 + (font.glyphs.get(s.g).advanceWidth || 0) * scale, 0) : 0);
      if (!gid) { if (!/\s/.test(ch)) missing++; continue; }
      if (run.vary) {
        const vg = run.vary.v.glyph(gid, run.vary.c);
        if (!vg) { missing++; continue; }
        const one = ttPath(vg, x, y, scale, T);
        out += one; if (one) ds.push(one);
        w = Math.max(w, x - run.x + vg.adv * scale);
        continue;
      }
      const g = font.glyphs.get(gid), p = g.getPath(x, y, run.px);
      let one = '';
      for (const cmd of p.commands) {
        if (cmd.type === 'Z') { one += 'Z'; continue; }
        const pts = cmd.type === 'C' ? [[cmd.x1, cmd.y1], [cmd.x2, cmd.y2], [cmd.x, cmd.y]] : cmd.type === 'Q' ? [[cmd.x1, cmd.y1], [cmd.x, cmd.y]] : [[cmd.x, cmd.y]];
        one += cmd.type + pts.map(q => T(q[0], q[1]).map(N).join(' ')).join(' ');
      }
      out += one; if (one) ds.push(one);
      w = Math.max(w, x - run.x + (g.advanceWidth || 0) * scale);
    }
    return { d: out, ds, w, glyphs: shaped.length, missing };
  }

  // the generic families as Chrome on Windows / macOS fills them in (the app tries these when a name is not installed)
  const GENERIC = { win: { 'system-ui': 'Segoe UI', 'sans-serif': 'Arial', serif: 'Times New Roman', monospace: 'Consolas', cursive: 'Comic Sans MS' },
    mac: { 'system-ui': 'SF Pro Text', 'sans-serif': 'Helvetica', serif: 'Times', monospace: 'Menlo', cursive: 'Apple Chancery' } };

  root.TGVecText = { parseFont, runPath, variable, ttPath, gsubShape, GENERIC };
  if (typeof module === 'object' && module.exports) module.exports = root.TGVecText;
})(typeof window !== 'undefined' ? window : globalThis);
