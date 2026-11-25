/* Typegen: fonts with enormous glyphs (traced textures, sigil letters: ten thousand points a letter and more). The browser
   takes seconds to measure such a font, again at every size it is drawn at, and nothing else runs meanwhile. They are never
   given to it: their letters are drawn here from their own outlines, at the detail that can be seen at the size they are
   drawn (a tolerance of a third of a screen pixel; specks smaller than that left out), each kept once made.
     TGHeavyFont.heavy(buf)         is a font file one of these? (its tables' sizes; nothing is parsed)
     TGHeavyFont.add(otf)           an opentype.js font -> its id; a canvas draws with it as family "TGHV<id>"
     TGHeavyFont.drop(id)
     TGHeavyFont.simplify(pts, eps) a closed line's points, fewer, none further than eps from where it was (pure)
   Canvas text (fillText, strokeText, measureText) is drawn here whenever the context's font names such a family: the
   font string is what says so, so save / restore, shadows, outlines and lent contexts work as for any font. Letter and word
   spacing, small caps (drawn), italic (slanted) and kerning by the font's kern table; no joined letters, no OpenType features.
   Test: node --test _test/heavyfont.test.js, node _test/regress/ui.js heavyfont
*/
'use strict';
(function (root) {
  const u16 = (v, p) => v.getUint16(p), u32 = (v, p) => v.getUint32(p);
  // a glyph of this many bytes on average, and one of this many points: a dense font with one odd ornament is not heavy
  const LIMIT = { avg: 1200, points: 1500, cff: 2500 };
  function heavy(buf) {
    try {
      const v = new DataView(buf), t = {};
      for (let i = 0, n = u16(v, 4); i < n; i++) { const p = 12 + i * 16; t[String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3))] = [u32(v, p + 8), u32(v, p + 12)]; }
      const n = u16(v, t.maxp[0] + 4) || 1;
      if (t.fvar) return false;      // (a variable font's letters change with its weight: the browser's)
      if (t.glyf) return t.glyf[1] / n > LIMIT.avg && u16(v, t.maxp[0] + 6) > LIMIT.points;
      return !!t['CFF '] && t['CFF '][1] / n > LIMIT.cff;
    } catch (e) { return false; }
  }
  // Ramer-Douglas-Peucker on a closed line, its two far points kept; pts: [x0, y0, x1, y1, …]
  function simplify(pts, eps) {
    const n = pts.length / 2;
    if (n < 4) return pts;
    let far = 0, fd = -1;
    for (let i = 1; i < n; i++) { const d = (pts[i * 2] - pts[0]) ** 2 + (pts[i * 2 + 1] - pts[1]) ** 2; if (d > fd) { fd = d; far = i; } }
    const keep = new Uint8Array(n + 1), e2 = eps * eps, stack = [[0, far], [far, n]];
    keep[0] = keep[far] = 1;
    const X = i => pts[(i % n) * 2], Y = i => pts[(i % n) * 2 + 1];
    while (stack.length) {
      const [a, b] = stack.pop();
      if (b - a < 2) continue;
      const ax = X(a), ay = Y(a), dx = X(b) - ax, dy = Y(b) - ay, L = dx * dx + dy * dy || 1e-12;
      let at = -1, md = e2;
      for (let i = a + 1; i < b; i++) {
        const px = X(i) - ax, py = Y(i) - ay, u = Math.max(0, Math.min(1, (px * dx + py * dy) / L)), d = (px - u * dx) ** 2 + (py - u * dy) ** 2;
        if (d > md) { md = d; at = i; }
      }
      if (at >= 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
    }
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
    return out;
  }
  // an opentype.js glyph's commands as closed lines in em (y down), curves cut finely enough for eps
  function lines(cmds, upm, eps) {
    const out = [];
    let cur = null, x = 0, y = 0;
    const put = (px, py) => { cur.push(px / upm, -py / upm); x = px; y = py; };
    const curve = (n, at) => { for (let i = 1; i <= n; i++) at(i / n); };
    const steps = len => Math.max(1, Math.min(24, Math.ceil(Math.sqrt(len / upm / Math.max(eps, 1e-5)) * 0.7)));
    for (const c of cmds) {
      if (c.type === 'M') { if (cur && cur.length > 4) out.push(cur); cur = []; put(c.x, c.y); }
      else if (!cur) continue;
      else if (c.type === 'L') put(c.x, c.y);
      else if (c.type === 'Q') { const x0 = x, y0 = y; curve(steps(Math.hypot(c.x1 - x0, c.y1 - y0) + Math.hypot(c.x - c.x1, c.y - c.y1)), t => { const s = 1 - t; put(s * s * x0 + 2 * s * t * c.x1 + t * t * c.x, s * s * y0 + 2 * s * t * c.y1 + t * t * c.y); }); }
      else if (c.type === 'C') { const x0 = x, y0 = y; curve(steps(Math.hypot(c.x1 - x0, c.y1 - y0) + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) + Math.hypot(c.x - c.x2, c.y - c.y2)), t => { const s = 1 - t; put(s * s * s * x0 + 3 * s * s * t * c.x1 + 3 * s * t * t * c.x2 + t * t * t * c.x, s * s * s * y0 + 3 * s * s * t * c.y1 + 3 * s * t * t * c.y2 + t * t * t * c.y); }); }
    }
    if (cur && cur.length > 4) out.push(cur);
    return out;
  }
  function boxOf(list) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const p of list) for (let i = 0; i < p.length; i += 2) { if (p[i] < a) a = p[i]; if (p[i] > c) c = p[i]; if (p[i + 1] < b) b = p[i + 1]; if (p[i + 1] > d) d = p[i + 1]; }
    return a <= c ? [a, b, c, d] : [0, 0, 0, 0];
  }
  const fonts = new Map();
  let nextId = 1;
  function add(otf) { const id = nextId++; fonts.set(id, { otf, upm: otf.unitsPerEm || 1000, asc: (otf.ascender || 800) / (otf.unitsPerEm || 1000), desc: -(otf.descender || -200) / (otf.unitsPerEm || 1000), glyphs: new Map() }); return id; }
  const drop = id => fonts.delete(id);
  // a letter: its width (em), its box, and its outline at a tolerance (Path2D at size 1, kept by tolerance: powers of two)
  function glyphOf(f, ch) {
    let q = f.glyphs.get(ch);
    if (!q) {
      const g = f.otf.charToGlyph(ch), cmds = (g && g.path && g.path.commands) || [];
      let none = false;
      try { none = f.otf.charToGlyphIndex(ch) === 0; } catch (e) { /* drawn as it is */ }
      q = { g, cmds: none ? [] : cmds, none, adv: ((g && g.advanceWidth) || 0) / f.upm, box: null, lod: new Map() };
      f.glyphs.set(ch, q);
    }
    return q;
  }
  const glyphBox = (f, q) => q.box || (q.box = boxOf(lines(q.cmds, f.upm, 0.004)));
  function glyphPath(f, q, eps) {
    const k = Math.round(Math.log2(Math.max(eps, 1 / 16384)));
    let p = q.lod.get(k);
    if (!p) {
      const e = 2 ** k;
      p = new Path2D();
      for (const raw of lines(q.cmds, f.upm, e)) {
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
        for (let i = 0; i < raw.length; i += 2) { if (raw[i] < a) a = raw[i]; if (raw[i] > c) c = raw[i]; if (raw[i + 1] < b) b = raw[i + 1]; if (raw[i + 1] > d) d = raw[i + 1]; }
        if (c - a < e && d - b < e) continue;      // (a speck no one can see at this size)
        const s = simplify(raw, e);
        if (s.length < 6) continue;
        p.moveTo(s[0], s[1]);
        for (let i = 2; i < s.length; i += 2) p.lineTo(s[i], s[i + 1]);
        p.closePath();
      }
      q.lod.set(k, p);
      if (q.lod.size > 6) q.lod.delete(q.lod.keys().next().value);
    }
    return p;
  }
  // what a context's font string says, when it names one of these: the font, the size, slanted or not
  const memo = new Map();
  function fontOf(css) {
    let m = memo.get(css);
    if (m === undefined) {
      const id = /TGHV(\d+)/.exec(css), px = /([\d.]+)px/.exec(css);
      m = id && px ? { id: +id[1], px: +px[1], slant: /\b(italic|oblique)\b/.test(css) } : null;
      if (memo.size > 500) memo.clear();
      memo.set(css, m);
    }
    return m && fonts.has(m.id) ? { f: fonts.get(m.id), px: m.px, slant: m.slant } : null;
  }
  // the letters of a line, each with its place (px) and size (small caps)
  function run(c, t, h) {
    const ls = parseFloat(c.letterSpacing) || 0, ws = parseFloat(c.wordSpacing) || 0, small = c.fontVariantCaps === 'small-caps', kern = c.fontKerning !== 'none', out = [];
    let x = 0, prev = null;
    for (const ch0 of t) {
      const up = small && ch0 !== ch0.toUpperCase() ? ch0.toUpperCase() : null, ch = up && up.length === ch0.length ? up : ch0, k = up ? 0.7 : 1, q = glyphOf(h.f, ch);
      if (prev && kern && h.f.otf.getKerningValue) { try { x += (h.f.otf.getKerningValue(prev.g, q.g) || 0) / h.f.upm * h.px; } catch (e) { /* no pairs */ } }
      out.push({ q, x, k, ch });
      // (a letter this font does not have: the next font's, as the browser does)
      x += (q.none ? (q.alt === undefined ? (q.alt = other(c, () => measure0.call(c, ch).width) / h.px) : q.alt) : q.adv) * h.px * k + ls + (ch0 === ' ' ? ws : 0);
      prev = q.none ? null : q;
    }
    return { out, w: x };
  }
  // run with the context in the fonts after this one, at the letters' own baseline
  let fill0, stroke0, measure0;
  function other(c, run) {
    c.save();
    c.font = c.font.replace(/"?TGHV\d+"?\s*,\s*/, '');
    c.letterSpacing = '0px'; c.wordSpacing = '0px'; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    try { return run(); } finally { c.restore(); }
  }
  const baseOf = (c, h) => { const b = c.textBaseline, em = h.f.asc + h.f.desc || 1; return (b === 'top' || b === 'hanging' ? h.f.asc / em : b === 'middle' ? h.f.asc / em - 0.5 : b === 'bottom' || b === 'ideographic' ? h.f.asc / em - 1 : 0) * h.px; };
  const alignOf = (c, w) => (c.textAlign === 'center' ? -w / 2 : c.textAlign === 'right' || c.textAlign === 'end' ? -w : 0);
  function drawText(c, t, x, y, how, h) {
    const r = run(c, t, h), x0 = x + alignOf(c, r.w), y0 = y + baseOf(c, h), M = c.getTransform(), scale = Math.max(Math.hypot(M.a, M.b), Math.hypot(M.c, M.d)) || 1;
    c.save();
    c.translate(x0, y0);
    // the line as one path, in the drawing's units: one shadow under all of it, an outline's width as it was set
    const all = new Path2D();
    for (const { q, x: gx, k } of r.out) { if (!q.cmds.length) continue; const s = h.px * k; all.addPath(glyphPath(h.f, q, 0.33 / (s * scale)), new DOMMatrix([s, 0, h.slant ? -0.21 * s : 0, s, gx, 0])); }
    if (how === 'fill') c.fill(all, 'nonzero'); else c.stroke(all);
    if (r.out.some(o => o.q.none && o.ch.trim())) other(c, () => { for (const o of r.out) if (o.q.none && o.ch.trim()) (how === 'fill' ? fill0 : stroke0).call(c, o.ch, o.x, 0); });
    c.restore();
  }
  function measure(c, t, h) {
    const r = run(c, t, h), base = baseOf(c, h), al = alignOf(c, r.w);
    let a = Infinity, b = Infinity, e = -Infinity, d = -Infinity;
    for (const { q, x, k } of r.out) { if (!q.cmds.length) continue; const g = glyphBox(h.f, q), s = h.px * k; a = Math.min(a, x + g[0] * s); e = Math.max(e, x + g[2] * s); b = Math.min(b, g[1] * s); d = Math.max(d, g[3] * s); }
    if (!(a <= e)) a = b = e = d = 0;
    const em = h.f.asc + h.f.desc || 1;
    return { width: r.w, actualBoundingBoxLeft: -(a + al), actualBoundingBoxRight: e + al, actualBoundingBoxAscent: -b - base, actualBoundingBoxDescent: d + base,
      fontBoundingBoxAscent: h.f.asc * h.px - base, fontBoundingBoxDescent: h.f.desc * h.px + base, emHeightAscent: h.f.asc / em * h.px - base, emHeightDescent: h.f.desc / em * h.px + base, alphabeticBaseline: -base, hangingBaseline: 0, ideographicBaseline: 0 };
  }
  if (typeof CanvasRenderingContext2D !== 'undefined') {
    const P = CanvasRenderingContext2D.prototype;
    fill0 = P.fillText; stroke0 = P.strokeText; measure0 = P.measureText;
    const of = c => (fonts.size ? fontOf(c.font) : null);
    P.fillText = function (t, x, y) { const h = of(this); return h ? drawText(this, String(t), x, y, 'fill', h) : fill0.apply(this, arguments); };
    P.strokeText = function (t, x, y) { const h = of(this); return h ? drawText(this, String(t), x, y, 'stroke', h) : stroke0.apply(this, arguments); };
    P.measureText = function (t) { const h = of(this); return h ? measure(this, String(t), h) : measure0.apply(this, arguments); };
  }
  root.TGHeavyFont = { heavy, add, drop, simplify, lines, LIMIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TGHeavyFont;
})(typeof window !== 'undefined' ? window : globalThis);
