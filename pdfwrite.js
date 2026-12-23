/* TGPdf: PDF files for print, written from the SVG the app already exports (app-svg.js), so one walk of the layers
   serves both. Vector paths stay vector (fills, strokes, dashes, even-odd, clip paths, groups with opacity and blend
   modes as transparency groups); PNG pictures go in as images with their alpha as a soft mask.
   A page carries the boxes a print shop reads, as Adobe's Press Quality / PDF/X presets write them: MediaBox (the
   sheet, with room for marks), BleedBox (trim + bleed), TrimBox (the card); trim marks as Photoshop's and Illustrator's
   Marks & Bleeds draw them (0.25 pt lines, outside the bleed).
   Colour: RGB (DeviceRGB), or CMYK (DeviceCMYK) when the caller gives a converter (o.ink, icc.js through app-pdf.js):
   every fill and stroke colour, the pictures (already converted by the caller), the transparency groups' blending space,
   trim marks in registration (all four inks), and the CMYK profile embedded as the document's Output Intent.
   Text (<text>: x, y, font-size, text-anchor, fill) is written in Helvetica, a standard PDF font (no file embedded, WinAnsi
   letters; others become '?'), used by the stitch chart (app-tatreez-chart.js).
   Parts: parseXml (only what the app's SVG uses), pathOps (every SVG path command, arcs as curves), svgToPage
   (SVG → content stream, its images, forms and graphics states), build (the file; deflate given by the caller:
   CompressionStream in the browser, zlib in Node). No DOM. Test: node --test _test/pdfwrite.test.js */
'use strict';
(function (root) {
  /* ----- a small XML reader: elements, attributes, text; enough for the SVG the app writes ----- */
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const unent = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m);
  function parseXml(text) {
    const top = { tag: '#root', attrs: {}, kids: [] }, stack = [top];
    let i = 0;
    while (i < text.length) {
      const lt = text.indexOf('<', i);
      if (lt < 0) break;
      if (lt > i) { const t = text.slice(i, lt); if (t.trim()) stack[stack.length - 1].kids.push({ tag: '#text', text: unent(t) }); }
      if (text.startsWith('<!--', lt)) { i = text.indexOf('-->', lt) + 3; if (i < 3) break; continue; }
      if (text.startsWith('<?', lt) || text.startsWith('<!', lt)) { i = text.indexOf('>', lt) + 1; if (!i) break; continue; }
      if (text[lt + 1] === '/') { i = text.indexOf('>', lt) + 1; if (stack.length > 1) stack.pop(); if (!i) break; continue; }
      let j = lt + 1;
      while (j < text.length && !/[\s/>]/.test(text[j])) j++;
      const el = { tag: text.slice(lt + 1, j), attrs: {}, kids: [] };
      const re = /\s*([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')|\s*(\/?)>/y;
      re.lastIndex = j;
      let m, closed = false;
      while ((m = re.exec(text))) {
        if (m[1]) el.attrs[m[1]] = unent(m[3] ?? m[4]);
        else { closed = m[5] === '/'; break; }
      }
      if (!m) break;
      i = re.lastIndex;
      stack[stack.length - 1].kids.push(el);
      if (!closed) stack.push(el);
    }
    return top;
  }

  /* ----- numbers, colours ----- */
  const N = v => { const r = Math.round(v * 10000) / 10000; return Object.is(r, -0) ? '0' : String(r); };
  const NAMED = { black: [0, 0, 0], white: [1, 1, 1], red: [1, 0, 0], green: [0, 128 / 255, 0], blue: [0, 0, 1], gray: [128 / 255, 128 / 255, 128 / 255], grey: [128 / 255, 128 / 255, 128 / 255] };
  // an SVG paint as [r, g, b, a] (0-1), null for none, 'url' for a gradient or pattern (not handled here)
  function colour(s) {
    if (s == null) return undefined;
    s = String(s).trim().toLowerCase();
    if (!s || s === 'none' || s === 'transparent') return null;
    if (s.startsWith('url(')) return 'url';
    if (NAMED[s]) return [...NAMED[s], 1];
    let m = /^#([0-9a-f]{3,8})$/.exec(s);
    if (m) {
      let h = m[1];
      if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
      const v = i => parseInt(h.slice(i, i + 2), 16) / 255;
      return [v(0), v(2), v(4), h.length === 8 ? v(6) : 1];
    }
    m = /^rgba?\(([^)]*)\)$/.exec(s);
    if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(x => x.endsWith('%') ? parseFloat(x) / 100 * 255 : +x); return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? (m[1].includes('%') && String(p[3]).includes('.') ? p[3] : p[3] > 1 ? p[3] / 255 : p[3]) : 1]; }
    return [0, 0, 0, 1];
  }

  /* ----- SVG path data → PDF path operators (m l c h), every command, arcs as cubic curves ----- */
  function pathOps(d) {
    const tok = String(d).match(/[a-df-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    const out = [];
    // (an arc's two flags are one digit each and may stand against what follows, as every minifier writes them: "0 01.5.5")
    const flag = () => { const t = tok[i] || ''; if (t.length > 1 && /^[01]/.test(t)) { tok[i] = t.slice(1); return +t[0]; } return num(); };
    let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, qx = 0, qy = 0, prev = '';
    const num = () => +tok[i++];
    const more = () => i < tok.length && !/^[a-z]$/i.test(tok[i]);
    const L = (nx, ny) => { out.push(`${N(nx)} ${N(ny)} l`); x = nx; y = ny; };
    const C = (x1, y1, x2, y2, nx, ny) => { out.push(`${N(x1)} ${N(y1)} ${N(x2)} ${N(y2)} ${N(nx)} ${N(ny)} c`); cx = x2; cy = y2; x = nx; y = ny; };
    while (i < tok.length) {
      if (/^[a-z]$/i.test(tok[i])) cmd = tok[i++];
      else if (!cmd) { i++; continue; }
      const rel = cmd === cmd.toLowerCase() && cmd !== 'z' && cmd !== 'Z', ox = rel ? x : 0, oy = rel ? y : 0, C1 = cmd.toUpperCase();
      if (C1 === 'Z') { out.push('h'); x = sx; y = sy; prev = 'Z'; continue; }
      if (!more()) { i++; continue; }
      if (C1 === 'M') {
        x = num() + ox; y = num() + oy; sx = x; sy = y; out.push(`${N(x)} ${N(y)} m`);
        cmd = rel ? 'l' : 'L'; prev = 'M'; continue;      // (pairs after a move are lines)
      }
      if (C1 === 'L') L(num() + ox, num() + oy);
      else if (C1 === 'H') L(num() + ox, y);
      else if (C1 === 'V') L(x, num() + oy);
      else if (C1 === 'C') { const a = [num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy]; C(...a); }
      else if (C1 === 'S') {
        const x1 = prev === 'C' || prev === 'S' ? 2 * x - cx : x, y1 = prev === 'C' || prev === 'S' ? 2 * y - cy : y;
        const a = [num() + ox, num() + oy, num() + ox, num() + oy]; C(x1, y1, ...a);
      } else if (C1 === 'Q' || C1 === 'T') {
        let px, py;
        if (C1 === 'Q') { px = num() + ox; py = num() + oy; } else { px = prev === 'Q' || prev === 'T' ? 2 * x - qx : x; py = prev === 'Q' || prev === 'T' ? 2 * y - qy : y; }
        const nx = num() + ox, ny = num() + oy;
        C(x + 2 / 3 * (px - x), y + 2 / 3 * (py - y), nx + 2 / 3 * (px - nx), ny + 2 / 3 * (py - ny), nx, ny);
        qx = px; qy = py;
      } else if (C1 === 'A') {
        const rx = num(), ry = num(), rot = num(), large = flag(), sweep = flag(), nx = num() + ox, ny = num() + oy;
        for (const c of arc(x, y, rx, ry, rot, large, sweep, nx, ny)) C(...c);
        x = nx; y = ny;
      } else { i++; continue; }
      prev = C1;
    }
    return out;
  }
  // an elliptical arc as cubic curves (the SVG implementation notes' endpoint → centre conversion)
  function arc(x1, y1, rx, ry, rotDeg, large, sweep, x2, y2) {
    if (x1 === x2 && y1 === y2) return [];
    rx = Math.abs(rx); ry = Math.abs(ry);
    if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
    const phi = rotDeg * Math.PI / 180, cs = Math.cos(phi), sn = Math.sin(phi);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = cs * dx + sn * dy, yp = -sn * dx + cs * dy;
    const lam = xp * xp / (rx * rx) + yp * yp / (ry * ry);
    if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
    const sign = (+large === +sweep) ? -1 : 1, num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
    const co = sign * Math.sqrt(Math.max(0, num / (rx * rx * yp * yp + ry * ry * xp * xp)));
    const cxp = co * rx * yp / ry, cyp = -co * ry * xp / rx;
    const cx = cs * cxp - sn * cyp + (x1 + x2) / 2, cy = sn * cxp + cs * cyp + (y1 + y2) / 2;
    const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
    const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
    let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
    if (!+sweep && dt > 0) dt -= 2 * Math.PI; else if (+sweep && dt < 0) dt += 2 * Math.PI;
    const n = Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9), step = dt / n, k = 4 / 3 * Math.tan(step / 4), out = [];
    const P = t => [cx + rx * Math.cos(t) * cs - ry * Math.sin(t) * sn, cy + rx * Math.cos(t) * sn + ry * Math.sin(t) * cs];
    const D = t => [-rx * Math.sin(t) * cs - ry * Math.cos(t) * sn, -rx * Math.sin(t) * sn + ry * Math.cos(t) * cs];
    for (let s = 0, t = t1; s < n; s++, t += step) {
      const p0 = P(t), p3 = P(t + step), d0 = D(t), d3 = D(t + step);
      out.push([p0[0] + k * d0[0], p0[1] + k * d0[1], p3[0] - k * d3[0], p3[1] - k * d3[1], ...(s === n - 1 ? [x2, y2] : p3)]);
    }
    return out;
  }

  /* ----- SVG → one page's content ----- */
  // CSS blend names (app-svg.js svgMode) → PDF's
  const BM = { normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'ColorDodge',
    'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight', difference: 'Difference', exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Luminosity' };
  const CAP = { butt: 0, round: 1, square: 2 }, JOIN = { miter: 0, round: 1, bevel: 2 };
  /* ----- text: <text> as Helvetica, one of the PDF's standard fonts (no file embedded), in WinAnsi ----- */
  // Helvetica's advance widths (its AFM, per 1000) for ASCII 32-126; WinAnsi's others taken as 556
  const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const WINANSI = { '\u20ac': 0x80, '\u2026': 0x85, '\u2018': 0x91, '\u2019': 0x92, '\u201c': 0x93, '\u201d': 0x94, '\u2022': 0x95, '\u2013': 0x96, '\u2014': 0x97 };
  const ansiCode = ch => { const u = ch.codePointAt(0); return u >= 32 && u <= 126 ? u : u >= 0xa0 && u <= 0xff ? u : WINANSI[ch] || 63; };      // (63: '?', for what WinAnsi lacks)
  // a string's width in Helvetica at this size, and the string as a PDF literal (octal escapes past ASCII)
  const textWidth = (s, size) => Array.from(String(s)).reduce((w, ch) => { const c = ansiCode(ch); return w + (c >= 32 && c <= 126 ? HELV[c - 32] : 556); }, 0) * size / 1000;
  const ansiStr = s => '(' + Array.from(String(s)).map(ch => { const c = ansiCode(ch); return c === 40 || c === 41 || c === 92 ? '\\' + ch : c > 126 ? '\\' + c.toString(8) : String.fromCharCode(c); }).join('') + ')';
  function transformOf(t) {
    if (!t) return null;
    let m = [1, 0, 0, 1, 0, 0];
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    for (const [, f, args] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
      const a = args.split(/[\s,]+/).filter(Boolean).map(Number);
      const r = (a[0] || 0) * Math.PI / 180;
      const op = f === 'matrix' ? a : f === 'translate' ? [1, 0, 0, 1, a[0] || 0, a[1] || 0] : f === 'scale' ? [a[0], 0, 0, a[1] ?? a[0], 0, 0]
        : f === 'rotate' ? (a.length > 2 ? mul(mul([1, 0, 0, 1, a[1], a[2]], [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -a[1], -a[2]]) : [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0])
        : f === 'skewX' ? [1, 0, Math.tan(r), 1, 0, 0] : f === 'skewY' ? [1, Math.tan(r), 0, 1, 0, 0] : null;
      if (op) m = mul(m, op);
    }
    return m;
  }
  const styleProps = s => Object.fromEntries(String(s || '').split(';').map(p => p.split(':').map(x => x.trim())).filter(p => p[0] && p[1] != null));

  // svg: the SVG's text (or a parsed tree). Returns { view: [x, y, w, h], content, images: [href], forms: [{ name, content }],
  // gstates: { name: { ca, CA, BM } }, skipped: n (gradients, patterns, filters: what the caller should send as pictures) }
  // o.ink: [r, g, b] (0-1) => [c, m, y, k] (0-1): colours written as CMYK
  function svgToPage(svg, o = {}) {
    const doc = typeof svg === 'string' ? parseXml(svg) : svg;
    const root = doc.tag === 'svg' ? doc : doc.kids.find(k => k.tag === 'svg');
    if (!root) throw new Error('no <svg> element');
    const vb = (root.attrs.viewBox || `0 0 ${parseFloat(root.attrs.width) || 0} ${parseFloat(root.attrs.height) || 0}`).split(/[\s,]+/).map(Number);
    const defs = new Map(), images = [], forms = [], gstates = {}, gkey = new Map();
    let skipped = 0, fonts = false;
    const collect = el => { if (el.attrs && el.attrs.id && el.tag !== 'g' && el.tag !== 'path') defs.set(el.attrs.id, el); for (const k of el.kids || []) collect(k); };
    collect(root);
    const gs = (ca, CA, bm) => {
      const key = [N(ca), N(CA), bm || 'Normal'].join('|');
      if (!gkey.has(key)) { const name = 'GS' + gkey.size; gkey.set(key, name); gstates[name] = { ca, CA, ...(bm && bm !== 'Normal' ? { BM: bm } : {}) }; }
      return gkey.get(key);
    };
    const idOf = v => { const m = /url\(\s*#([^)\s]+)\s*\)/.exec(v || ''); return m ? m[1] : null; };
    const clipOps = el => {
      const cp = defs.get(idOf(el.attrs['clip-path']));
      if (!cp) return '';
      const parts = [];
      let rule = 'W';
      for (const k of cp.kids || []) {
        if (k.tag === 'path') { parts.push(...pathOps(k.attrs.d || '')); if ((k.attrs['clip-rule'] || '') === 'evenodd') rule = 'W*'; }
        else if (k.tag === 'rect') parts.push(`${N(+k.attrs.x || 0)} ${N(+k.attrs.y || 0)} ${N(+k.attrs.width || 0)} ${N(+k.attrs.height || 0)} re`);
      }
      return parts.length ? parts.join('\n') + `\n${rule} n\n` : '0 0 0 0 re W n\n';      // (an empty clip hides all)
    };
    const inherit = (el, ctx) => {
      const st = styleProps(el.attrs.style), a = k => st[k] ?? el.attrs[k];
      const c = { ...ctx };
      for (const k of ['fill', 'stroke', 'fill-rule', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'fill-opacity', 'stroke-opacity', 'visibility']) if (a(k) != null) c[k] = a(k);
      return c;
    };
    const draw = (el, ctx) => {
      if (el.tag === '#text' || el.tag === 'defs' || el.tag === 'title' || el.tag === 'clipPath' || el.tag === 'filter' || /Gradient$|^pattern$|^mask$/.test(el.tag)) return '';
      const st = styleProps(el.attrs.style), a = k => st[k] ?? el.attrs[k];
      if (a('display') === 'none') return '';
      const c = inherit(el, ctx);
      if (a('filter') && a('filter') !== 'none') skipped++;      // (a shadow filter: drawn without it; the app sends these as pictures)
      const op = a('opacity') != null ? +a('opacity') : 1, bm = BM[a('mix-blend-mode')] || null, tf = transformOf(el.attrs.transform);
      let body;
      if (el.tag === 'svg' || el.tag === 'g' || el.tag === 'a') body = (el.kids || []).map(k => draw(k, c)).join('');
      else if (c.visibility === 'hidden') return '';
      else if (el.tag === 'path') body = shape(pathOps(el.attrs.d || ''), c);
      else if (el.tag === 'rect') {
        const x = +el.attrs.x || 0, y = +el.attrs.y || 0, w = +el.attrs.width || 0, h = +el.attrs.height || 0;
        body = w > 0 && h > 0 ? shape([`${N(x)} ${N(y)} ${N(w)} ${N(h)} re`], c) : '';
      } else if (el.tag === 'circle' || el.tag === 'ellipse') {
        const cx = +el.attrs.cx || 0, cy = +el.attrs.cy || 0, rx = +(el.attrs.r ?? el.attrs.rx) || 0, ry = +(el.attrs.r ?? el.attrs.ry) || 0;
        body = rx > 0 && ry > 0 ? shape(pathOps(`M${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}Z`), c) : '';
      } else if (el.tag === 'line' || el.tag === 'polyline' || el.tag === 'polygon') {
        const v = el.tag === 'line' ? ['x1', 'y1', 'x2', 'y2'].map(k => +el.attrs[k] || 0) : String(el.attrs.points || '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
        if (v.length < 4) return '';
        let d = `M${v[0]} ${v[1]}`;
        for (let i = 2; i + 1 < v.length; i += 2) d += `L${v[i]} ${v[i + 1]}`;
        body = shape(pathOps(el.tag === 'polygon' ? d + 'Z' : d), el.tag === 'line' ? { ...c, fill: 'none' } : c);      // (a line has no inside)
      } else if (el.tag === 'text') {
        const str = (el.kids || []).filter(k => k.tag === '#text').map(k => k.text).join('').replace(/\s+/g, ' ').trim();
        const size = +(a('font-size') || 0) || 16, f = colour(c.fill === undefined ? 'black' : c.fill);
        if (!str || !Array.isArray(f)) return '';
        const anchor = a('text-anchor'), w = textWidth(str, size), x = (+el.attrs.x || 0) - (anchor === 'middle' ? w / 2 : anchor === 'end' ? w : 0), y = +el.attrs.y || 0;
        fonts = true;
        body = `q\n${f[3] < 1 ? `/${gs(f[3], 1)} gs\n` : ''}${o.ink ? `${o.ink(f.slice(0, 3)).map(N).join(' ')} k` : `${N(f[0])} ${N(f[1])} ${N(f[2])} rg`}\nBT /F1 ${N(size)} Tf 1 0 0 -1 ${N(x)} ${N(y)} Tm ${ansiStr(str)} Tj ET\nQ\n`;      // (the page is y-down: the text matrix turns the letters upright)
      } else if (el.tag === 'image') {
        const href = el.attrs['xlink:href'] || el.attrs.href;
        if (!href) return '';
        const x = +el.attrs.x || 0, y = +el.attrs.y || 0, w = +el.attrs.width || 0, h = +el.attrs.height || 0;
        let k = images.indexOf(href);
        if (k < 0) { k = images.length; images.push(href); }
        body = `q ${N(w)} 0 0 ${N(-h)} ${N(x)} ${N(y + h)} cm /Im${k} Do Q\n`;      // (the page is y-down: the picture's top row at y)
      } else return '';
      if (!body) return '';
      const clip = el.attrs['clip-path'] ? clipOps(el) : '';
      const cm = tf ? `${tf.map(N).join(' ')} cm\n` : '';
      if (op < 1 || bm) {      // a transparency group: the whole thing faded or blended as one, as SVG does (isolated: /I)
        const name = 'Fm' + forms.length;
        forms.push({ name, content: body });
        return `q\n${cm}${clip}/${gs(op, op, bm)} gs\n/${name} Do\nQ\n`;
      }
      return cm || clip ? `q\n${cm}${clip}${body}Q\n` : body;
    };
    const shape = (ops, c) => {
      if (!ops.length) return '';
      const fill = colour(c.fill === undefined ? 'black' : c.fill), stroke = colour(c.stroke);
      if (fill === 'url' || stroke === 'url') skipped++;
      const f = Array.isArray(fill) ? fill : null, s = Array.isArray(stroke) ? stroke : null, sw = c['stroke-width'] != null ? +c['stroke-width'] : 1;
      if (!f && !(s && sw > 0)) return '';
      let pre = '';
      const fa = f ? f[3] * (c['fill-opacity'] != null ? +c['fill-opacity'] : 1) : 1, sa = s ? s[3] * (c['stroke-opacity'] != null ? +c['stroke-opacity'] : 1) : 1;
      if ((f && fa < 1) || (s && sa < 1)) pre += `/${gs(fa, sa)} gs\n`;
      const col = (c, op) => (o.ink ? `${o.ink(c.slice(0, 3)).map(N).join(' ')} ${op === 'rg' ? 'k' : 'K'}` : `${N(c[0])} ${N(c[1])} ${N(c[2])} ${op}`);
      if (f) pre += col(f, 'rg') + '\n';
      if (s) {
        pre += `${col(s, 'RG')} ${N(sw)} w ${CAP[c['stroke-linecap']] ?? 0} J ${JOIN[c['stroke-linejoin']] ?? 0} j ${N(+(c['stroke-miterlimit'] ?? 4))} M\n`;
        const dash = String(c['stroke-dasharray'] || 'none').split(/[\s,]+/).filter(x => x && x !== 'none').map(Number);
        if (dash.length && dash.some(v => v > 0)) pre += `[${(dash.length % 2 ? [...dash, ...dash] : dash).map(N).join(' ')}] ${N(+(c['stroke-dashoffset'] || 0))} d\n`;
      }
      const eo = c['fill-rule'] === 'evenodd';
      const paint = f && s ? (eo ? 'B*' : 'B') : f ? (eo ? 'f*' : 'f') : 'S';
      return `q\n${pre}${ops.join('\n')}\n${paint}\nQ\n`;
    };
    const content = (root.kids || []).map(k => draw(k, {})).join('');
    return { view: vb, content, images, forms, gstates, skipped, fonts };
  }

  /* ----- trim marks: eight short lines at the corners, outside the bleed (Photoshop's / Illustrator's Marks & Bleeds) ----- */
  // trim: [x0, y0, x1, y1] in page points (y up); offset: from the trim to where a mark starts; len: its length
  function trimMarks(trim, offset, len, weight = 0.25, cmyk = false) {
    const [x0, y0, x1, y1] = trim, L = [];
    for (const x of [x0, x1]) for (const y of [y0, y1]) {
      const sx = x === x0 ? -1 : 1, sy = y === y0 ? -1 : 1;
      L.push([x + sx * offset, y, x + sx * (offset + len), y]);      // across, level with the trim
      L.push([x, y + sy * offset, x, y + sy * (offset + len)]);      // up / down, in line with the trim
    }
    // (registration: a mark must show on every plate, so all four inks; in RGB that is plain black)
    return `q ${cmyk ? '1 1 1 1 K' : '0 0 0 RG'} ${N(weight)} w 0 J\n` + L.map(l => `${N(l[0])} ${N(l[1])} m ${N(l[2])} ${N(l[3])} l S`).join('\n') + '\nQ\n';
  }

  /* ----- the file ----- */
  const enc = s => new TextEncoder().encode(s);
  // a text string: plain ASCII as (…), anything else as UTF-16BE with its byte order mark, as PDF wants
  const pdfStr = s => {
    s = String(s);
    if (/^[\x20-\x7e]*$/.test(s)) return '(' + s.replace(/[\\()]/g, m => '\\' + m) + ')';
    let h = 'FEFF';
    for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
    return '<' + h + '>';
  };
  const box = b => `[${b.map(N).join(' ')}]`;
  // spec: { title, cmyk: { icc: profile bytes, name } | null, pages: [{ media: [w, h] (pt), bleed: [x0, y0, x1, y1], trim: [...],
  //   content, forms: [{ name, content, bbox }], gstates, images: [{ w, h, rgb: Uint8Array (w*h*3) | cmyk: (w*h*4), alpha: Uint8Array (w*h) | null }] }] }
  // deflate(bytes) → bytes or a Promise of them (zlib format: FlateDecode). → Promise<Uint8Array>
  async function build(spec, deflate) {
    const objs = [];      // [bytes...] per object number - 1
    const add = () => { objs.push(null); return objs.length; };
    const set = (n, ...parts) => { objs[n - 1] = parts; };
    const stream = async (n, dict, data, compress = true) => {
      const bytes = typeof data === 'string' ? enc(data) : data;
      const z = compress ? await deflate(bytes) : bytes;
      set(n, enc(`${n} 0 obj\n<< ${dict}${compress ? ' /Filter /FlateDecode' : ''} /Length ${z.length} >>\nstream\n`), z, enc('\nendstream\nendobj\n'));
    };
    const plain = (n, body) => set(n, enc(`${n} 0 obj\n${body}\nendobj\n`));
    const catalog = add(), pages = add(), info = add();
    const kids = [], CS = spec.cmyk ? '/DeviceCMYK' : '/DeviceRGB';
    let helv = 0;      // (Helvetica, once for every page that has text)
    if (spec.pages.some(p => p.fonts)) { helv = add(); plain(helv, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); }
    for (const pg of spec.pages) {
      const page = add(), contents = add(), xo = [];
      kids.push(page);
      for (let k = 0; k < (pg.images || []).length; k++) {
        const im = pg.images[k], n = add();
        let smask = '';
        if (im.alpha && im.alpha.some(v => v !== 255)) { const m = add(); await stream(m, `/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceGray /BitsPerComponent 8`, im.alpha); smask = ` /SMask ${m} 0 R`; }
        await stream(n, `/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace ${im.cmyk ? '/DeviceCMYK' : '/DeviceRGB'} /BitsPerComponent 8${smask}`, im.cmyk || im.rgb);
        xo.push(`/Im${k} ${n} 0 R`);
      }
      const res = add();
      for (const fm of pg.forms || []) {
        const n = add();
        await stream(n, `/Type /XObject /Subtype /Form /BBox ${box(fm.bbox)} /Group << /S /Transparency /I true /CS ${CS} >> /Resources ${res} 0 R`, fm.content);
        xo.push(`/${fm.name} ${n} 0 R`);
      }
      const gsd = Object.entries(pg.gstates || {}).map(([k, g]) => `/${k} << /Type /ExtGState /ca ${N(g.ca)} /CA ${N(g.CA)}${g.BM ? ` /BM /${g.BM}` : ''} >>`).join(' ');
      plain(res, `<< /ProcSet [/PDF /ImageC /ImageB${pg.fonts ? ' /Text' : ''}] /XObject << ${xo.join(' ')} >> /ExtGState << ${gsd} >>${pg.fonts ? ` /Font << /F1 ${helv} 0 R >>` : ''} >>`);
      await stream(contents, '', pg.content);
      plain(page, `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${N(pg.media[0])} ${N(pg.media[1])}]` +
        (pg.bleed ? ` /BleedBox ${box(pg.bleed)}` : '') + (pg.trim ? ` /TrimBox ${box(pg.trim)}` : '') +
        ` /Resources ${res} 0 R /Contents ${contents} 0 R /Group << /S /Transparency /CS ${CS} >> >>`);
    }
    let intent = '';
    if (spec.cmyk && spec.cmyk.icc) {      // the press condition the colours were made for: the CMYK profile, as Adobe's PDF/X presets embed it
      const icc = add(), name = pdfStr(spec.cmyk.name || 'CMYK');
      await stream(icc, '/N 4', spec.cmyk.icc);
      intent = ` /OutputIntents [<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier ${name} /Info ${name} /DestOutputProfile ${icc} 0 R >>]`;
    }
    plain(catalog, `<< /Type /Catalog /Pages ${pages} 0 R${intent} >>`);
    plain(pages, `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`);
    const d = new Date(), p2 = v => String(v).padStart(2, '0');
    const when = `D:${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}Z`;
    plain(info, `<< /Title ${pdfStr(spec.title || 'Typegen')} /Creator (Typegen) /Producer (Typegen) /CreationDate (${when}) >>`);
    // the file: header, objects, cross-reference table, trailer
    const bin = new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);      // (a binary comment line: marks the file as binary)
    const parts = [enc('%PDF-1.6\n'), bin], offs = [];
    let at = parts[0].length + bin.length;
    for (const o of objs) { offs.push(at); for (const p of o) { parts.push(p); at += p.length; } }
    const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
      `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${at}\n%%EOF\n`;
    parts.push(enc(xref));
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  // One page from an exported SVG: its viewBox placed so that `cut` (the trim + bleed in SVG units) fills the BleedBox.
  // o: { ptPerUnit, bleed (SVG units), marks: bool, ink: CMYK converter (svgToPage) } → the page part of build's spec (images still as hrefs)
  function pageFromSvg(svg, o) {
    const pg = svgToPage(svg, { ink: o.ink }), [vx, vy, vw, vh] = pg.view, k = o.ptPerUnit, e = o.bleed || 0;
    const MARK_LEN = 18, MARK_GAP = 6;      // pt: a quarter-inch mark, 6 pt (2.117 mm) from the trim (Adobe's default offset), never inside the bleed
    const off = Math.max(MARK_GAP, e * k + 1.5), slug = o.marks ? off + MARK_LEN + 6 : 0;
    const W = vw * k + 2 * slug, H = vh * k + 2 * slug;
    const bleed = [slug, slug, slug + vw * k, slug + vh * k], trim = [bleed[0] + e * k, bleed[1] + e * k, bleed[2] - e * k, bleed[3] - e * k];
    // SVG units (y down) → page points (y up), the viewBox's corner at the bleed's top left
    let content = `q\n${N(k)} 0 0 ${N(-k)} ${N(slug - vx * k)} ${N(slug + vh * k + vy * k)} cm\n${pg.content}Q\n`;
    if (o.marks) content += trimMarks(trim, off, MARK_LEN, 0.25, !!o.ink);
    return { media: [W, H], bleed, trim, content, forms: pg.forms.map(f => ({ ...f, bbox: [vx, vy, vx + vw, vy + vh] })), gstates: pg.gstates, images: pg.images, skipped: pg.skipped, fonts: pg.fonts };
  }

  root.TGPdf = { parseXml, pathOps, colour, svgToPage, trimMarks, pageFromSvg, build, textWidth };
  if (typeof module === 'object' && module.exports) module.exports = root.TGPdf;
})(typeof window !== 'undefined' ? window : globalThis);
