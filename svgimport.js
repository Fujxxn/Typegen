/* TGSvgIn: an SVG file read as vector shapes, so a dropped logo comes in as editable, sharp vector layers (app-import.js).
   What it reads: path (every command, arcs as curves: TGPdf.pathOps), rect (rounded too), circle, ellipse, line,
   polyline, polygon; groups and nested svg with transform, viewBox and preserveAspectRatio; presentation attributes,
   style="", and <style> rules by class, id and element (as Illustrator, Figma and Inkscape write them); fill, stroke,
   stroke-width / -linecap / -linejoin / -miterlimit / -dasharray, fill-rule, opacity, fill-opacity, stroke-opacity,
   display, visibility; <use> of a shape or group in the same file.
   Text (text, tspan: font family / PostScript name, size, weight, style, letter and word spacing, anchor, fill) comes
   back as { kind: 'text', runs, m }: the app turns it into outlines from the installed font (app-import.js).
   What it cannot hold as vector layers (gradient or pattern paint, text on a path, embedded pictures, masks, filters, clip paths)
   is listed in `unsupported`: the app then places the file as a picture instead.
   read(text) → { view: [x, y, w, h], shapes: [{ subs: [{ closed, pts: [[ix, iy, x, y, ox, oy], …] }], rule, fill, stroke,
   opacity, fade, name }], unsupported: [reasons] }. Points are in the SVG's own units with every transform applied.
   Needs TGPdf (pdfwrite.js) for XML and path data. No DOM. Test: node --test _test/svgimport.test.js */
'use strict';
(function (root) {
  const P = root.TGPdf || (typeof require === 'function' ? require('./pdfwrite.js') : null);
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const ID = [1, 0, 0, 1, 0, 0];
  function transform(t) {
    let m = ID;
    for (const [, f, args] of String(t || '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
      const a = args.split(/[\s,]+/).filter(Boolean).map(Number), r = (a[0] || 0) * Math.PI / 180;
      const op = f === 'matrix' ? a : f === 'translate' ? [1, 0, 0, 1, a[0] || 0, a[1] || 0] : f === 'scale' ? [a[0], 0, 0, a[1] ?? a[0], 0, 0]
        : f === 'rotate' ? (a.length > 2 ? mul(mul([1, 0, 0, 1, a[1], a[2]], [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -a[1], -a[2]]) : [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0])
        : f === 'skewX' ? [1, 0, Math.tan(r), 1, 0, 0] : f === 'skewY' ? [1, Math.tan(r), 0, 1, 0, 0] : null;
      if (op && op.length === 6 && op.every(Number.isFinite)) m = mul(m, op);
    }
    return m;
  }
  // <style> text → [{ sel: [{ tag, cls: [], id }, …], up: [' ' | '>', …], props, strong, spec }]: a tag, classes, an id, inside others
  // (`g .a`, `g > .a`); comma lists. What is in an @ block (print, a dark window) is not for here. said: selectors not read
  const simple = s => { const m = /^(\*|[a-zA-Z][\w-]*)?((?:\.[\w-]+)*)(#[\w-]+)?((?:\.[\w-]+)*)$/.exec(s); return m && s ? { tag: m[1] && m[1] !== '*' ? m[1] : null, cls: (m[2] + m[4]).split('.').filter(Boolean), id: m[3] ? m[3].slice(1) : null } : null; };
  function css(text, said) {
    const rules = [];
    text = String(text).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@[^{};]*(?:;|\{(?:[^{}]*\{[^{}]*\})*[^{}]*\})/g, '');
    for (const [, sels, body] of text.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const props = props_(body), strong = props_(String(body).split(';').filter(p => /!\s*important\s*$/.test(p)).join(';'));
      for (const s of sels.split(',').map(x => x.trim()).filter(Boolean)) {
        const t = s.replace(/\s*>\s*/g, ' > ').split(/\s+/), sel = t.filter(x => x !== '>').map(simple), up = [];
        t.forEach((x, i) => { if (i && x !== '>') up.push(t[i - 1] === '>' ? '>' : ' '); });
        if (!sel.every(Boolean)) { if (said && !/:(hover|focus|active|root|before|after)/.test(s)) said.add('styles of a kind not read here'); continue; }
        rules.push({ sel, up, props, strong, spec: sel.reduce((n, q) => n + (q.id ? 100 : 0) + q.cls.length * 10 + (q.tag ? 1 : 0), 0) });
      }
    }
    return rules;
  }
  const props_ = s => Object.fromEntries(String(s || '').split(';').map(p => { const i = p.indexOf(':'); return i < 0 ? null : [p.slice(0, i).trim(), p.slice(i + 1).trim().replace(/\s*!\s*important$/, '')]; }).filter(p => p && p[0]));
  const INHERIT = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'fill-rule', 'fill-opacity', 'stroke-opacity', 'visibility', 'color',
    'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'word-spacing', 'text-anchor', 'paint-order', 'marker-start', 'marker-mid', 'marker-end'];
    // a number, or a length in px: a unit of its own, a share (%) of `of`
  const UNIT = { mm: 96 / 25.4, cm: 96 / 2.54, q: 96 / 101.6, in: 96, pt: 4 / 3, pc: 16, em: 16, rem: 16, ex: 8 };
  const num = (v, d = 0, of = 0) => { const x = parseFloat(v); if (!Number.isFinite(x)) return d; const u = typeof v === 'string' ? (/^[-+\d.]+(?:e[-+]?\d+)?\s*([a-z]+|%)/i.exec(v.trim()) || [])[1] : ''; return !u ? x : u === '%' ? x * of / 100 : x * (UNIT[u.toLowerCase()] || 1); };
  // pathOps' PDF operators → sub-paths of cubic points, transformed
  function subsOf(ops, m) {
    const T = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], subs = [];
    let cur = null;
    for (const op of ops) {
      const p = op.split(' '), k = p[p.length - 1], v = p.slice(0, -1).map(Number);
      if (k === 'm') { cur = { closed: false, pts: [] }; subs.push(cur); const [x, y] = T(v[0], v[1]); cur.pts.push([x, y, x, y, x, y]); }
      else if (!cur) continue;
      else if (k === 'l') { const [x, y] = T(v[0], v[1]); cur.pts.push([x, y, x, y, x, y]); }
      else if (k === 'c') { const a = T(v[0], v[1]), b = T(v[2], v[3]), [x, y] = T(v[4], v[5]), last = cur.pts[cur.pts.length - 1]; last[4] = a[0]; last[5] = a[1]; cur.pts.push([b[0], b[1], x, y, x, y]); }
      else if (k === 'h') {
        cur.closed = true;
        const a = cur.pts[0], z = cur.pts[cur.pts.length - 1];
        if (cur.pts.length > 1 && Math.abs(a[2] - z[2]) < 1e-9 && Math.abs(a[3] - z[3]) < 1e-9) { a[0] = z[0]; a[1] = z[1]; cur.pts.pop(); }      // (the last point back on the first: one point)
        const s = { closed: false, pts: [[...a]] }; cur = s; s.pts[0][0] = s.pts[0][4] = a[2]; s.pts[0][1] = s.pts[0][5] = a[3]; subs.push(s);      // (drawing on after Z starts from the first point)
      }
    }
    return subs.filter(s => s.pts.length > 1 || (s.closed && s.pts.length));
  }
  // a basic shape as path data. vp: the size of the viewport it is in, for lengths in %
  function shapeD(el, vp = [0, 0]) {
    const a = k => num(el.attrs[k], 0, /^(x|w|cx|rx)/.test(k) ? vp[0] : /^(y|h|cy|ry)/.test(k) ? vp[1] : Math.hypot(...vp) / Math.SQRT2);
    switch (el.tag) {
      case 'rect': {
        const x = a('x'), y = a('y'), w = a('width'), h = a('height');
        if (!(w > 0 && h > 0)) return '';
        let rx = el.attrs.rx != null ? a('rx') : el.attrs.ry != null ? a('ry') : 0, ry = el.attrs.ry != null ? a('ry') : rx;
        rx = Math.min(Math.max(rx, 0), w / 2); ry = Math.min(Math.max(ry, 0), h / 2);
        if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
        return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
      }
      case 'circle': case 'ellipse': {
        const cx = a('cx'), cy = a('cy'), rx = el.tag === 'circle' ? a('r') : a('rx'), ry = el.tag === 'circle' ? a('r') : a('ry');
        return rx > 0 && ry > 0 ? `M${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx} ${cy + ry}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx} ${cy - ry}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}Z` : '';
      }
      case 'line': return `M${a('x1')} ${a('y1')}L${a('x2')} ${a('y2')}`;
      case 'polyline': case 'polygon': {
        const v = String(el.attrs.points || '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
        if (v.length < 4) return '';
        let d = `M${v[0]} ${v[1]}`;
        for (let i = 2; i + 1 < v.length; i += 2) d += `L${v[i]} ${v[i + 1]}`;
        return el.tag === 'polygon' ? d + 'Z' : d;
      }
      case 'path': return el.attrs.d || '';
    }
    return '';
  }
  // viewBox + preserveAspectRatio → a matrix from the box's units to the viewport (x, y, w, h)
  function viewMatrix(vb, par, x, y, w, h) {
    if (!vb || !(vb[2] > 0 && vb[3] > 0)) return [1, 0, 0, 1, x, y];
    let sx = w / vb[2], sy = h / vb[3];
    const p = String(par || 'xMidYMid meet').trim().split(/\s+/);
    if (p[0] !== 'none') {
      const s = p[1] === 'slice' ? Math.max(sx, sy) : Math.min(sx, sy);
      sx = sy = s;
      const al = p[0] || 'xMidYMid', ax = /xMid/.test(al) ? 0.5 : /xMax/.test(al) ? 1 : 0, ay = /YMid/.test(al) ? 0.5 : /YMax/.test(al) ? 1 : 0;
      x += (w - vb[2] * s) * ax; y += (h - vb[3] * s) * ay;
    }
    return [sx, 0, 0, sy, x - vb[0] * sx, y - vb[1] * sy];
  }
  const local = t => String(t).replace(/^[\w-]+:/, '');      // (svg:path, as pdf.js writes it, is a path)

  function read(text) {
    const doc = P.parseXml(String(text));
    const fix = el => { if (el.tag && el.tag[0] !== '#') el.tag = local(el.tag); for (const k of el.kids || []) fix(k); };
    fix(doc);
    const svg = doc.kids.find(k => k.tag === 'svg');
    if (!svg) throw new Error('not an SVG file');
    const ids = new Map(), rules = [], up = new Map(), unsupported = new Set();
    const walkAll = el => { if (el.attrs && el.attrs.id) ids.set(el.attrs.id, el); if (el.tag === 'style') rules.push(...css((el.kids || []).map(k => k.text || '').join(''), unsupported)); for (const k of el.kids || []) up.set(k, el); for (const k of el.kids || []) walkAll(k); };
    walkAll(svg);
    // the outer size: viewBox, else width / height (in px; physical units are left to the app)
    const vb = svg.attrs.viewBox ? svg.attrs.viewBox.split(/[\s,]+/).map(Number) : null;
    // (one side given: the other by the viewBox's shape; a share of the page (100%): the viewBox's own size)
    const side = k => { const v = svg.attrs[k]; return v == null || /%\s*$/.test(v) || !(num(v) > 0) ? 0 : num(v); }, w0 = side('width'), h0 = side('height'), ok = vb && vb[2] > 0 && vb[3] > 0;
    const W = w0 || (ok ? (h0 ? h0 * vb[2] / vb[3] : vb[2]) : 300), H = h0 || (ok ? (w0 ? w0 * vb[3] / vb[2] : vb[3]) : 150);
    const shapes = [];
    const is = (el, q) => (!q.tag || q.tag === el.tag) && (!q.id || q.id === el.attrs.id) && (!q.cls.length || (c => q.cls.every(k => c.includes(k)))(String(el.attrs.class || '').split(/\s+/)));
    const fits = (el, r, i = r.sel.length - 1) => {
      if (!is(el, r.sel[i])) return false;
      if (!i) return true;
      for (let p = up.get(el); p && p.attrs; p = up.get(p)) { if (fits(p, r, i - 1)) return true; if (r.up[i - 1] === '>') return false; }
      return false;
    };
    const styleOf = el => {
      const out = {}, mine = rules.filter(r => fits(el, r)).sort((a, b) => a.spec - b.spec);
      for (const r of mine) Object.assign(out, r.props);
      for (const k of [...INHERIT, 'opacity', 'display', 'transform', 'clip-path', 'mask', 'filter', 'vector-effect']) if (el.attrs[k] != null && out[k] == null) out[k] = el.attrs[k];      // (presentation attributes are weaker than CSS)
      Object.assign(out, props_(el.attrs.style));
      for (const r of mine) Object.assign(out, r.strong);
      return out;
    };
    // A clip that cuts nothing is none: Figma, Illustrator and this app put a whole frame's drawing inside one the size of
    // the frame. An upright rectangle is one when everything in it lies inside (text: when it holds the whole picture)
    const clips = new Map();
    const clipBox = (ref, m) => {
      const el = ids.get((/^url\(\s*["']?#([^"')]+)/.exec(ref) || [])[1]), kids = el && el.tag === 'clipPath' ? (el.kids || []).filter(k => k.tag && k.tag[0] !== '#') : [];
      if (kids.length !== 1 || el.attrs.clipPathUnits === 'objectBoundingBox') return null;
      const d = shapeD(kids[0]), st = styleOf(kids[0]);
      if (!d || st['clip-path']) return null;
      for (const t of [el.attrs.transform, kids[0].attrs.transform || st.transform]) if (t) m = mul(m, transform(t));
      const subs = subsOf(P.pathOps(d), m), b = subs.length === 1 && bounds(subs[0].pts);
      return b && subs[0].pts.every(q => [[0, 1], [2, 3], [4, 5]].every(([i, j]) => (near(q[i], b[0]) || near(q[i], b[2])) && (near(q[j], b[1]) || near(q[j], b[3])))) ? b : null;
    };
    const slack = Math.max(W, H) * 1e-3, near = (a, b) => Math.abs(a - b) <= slack;
    const bounds = pts => pts.reduce((b, q) => [Math.min(b[0], q[0], q[2], q[4]), Math.min(b[1], q[1], q[3], q[5]), Math.max(b[2], q[0], q[2], q[4]), Math.max(b[3], q[1], q[3], q[5])], [Infinity, Infinity, -Infinity, -Infinity]);
    const holds = (a, b, r = 0) => b[0] - r >= a[0] - slack && b[1] - r >= a[1] - slack && b[2] + r <= a[2] + slack && b[3] + r <= a[3] + slack;
    const walk = (el, ...a) => {
      const n0 = shapes.length;
      walkIn(el, ...a);
      if (!clips.has(el)) return;
      const box = clips.get(el);
      clips.delete(el);
      if (!box || !(holds(box, [0, 0, W, H]) || shapes.slice(n0).every(s => s.subs && !s.text && holds(box, bounds(s.subs.flatMap(u => u.pts)), s.stroke ? s.stroke.w / 2 : 0)))) unsupported.add('clip paths');
    };
    // what is inside a faded group is one thing to its opacity: parts apart from each other may each be faded, but where they lie
    // over each other they stay a group of their own (fade: the groups a shape is in, outermost first)
    const inGroup = (o, fn) => {
      const n0 = shapes.length;
      fn();
      if (!(o < 1)) return;
      const own = shapes.slice(n0), bs = own.map(s => s.kind === 'text' ? null : bounds(s.subs.flatMap(u => u.pts)).map((v, i) => v + (i < 2 ? -1 : 1) * (s.stroke ? s.stroke.w / 2 : 0)));
      const over = own.length > 400 || bs.some((a, i) => bs.some((b, j) => j > i && (!a || !b || (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3])))), g = { opacity: o };
      for (const s of own) if (over) s.fade = [g, ...(s.fade || [])]; else s.opacity *= o;
    };
    const walkIn = (el, m, inh, depth, vp) => {
      if (depth > 40 || !el.tag || el.tag[0] === '#') return;
      const t = el.tag;
      if (/^(defs|title|desc|metadata|style|script|symbol|clipPath|mask|marker|pattern|linearGradient|radialGradient|filter|foreignObject|sodipodi:namedview|namedview)$/.test(t)) return;
      const st = styleOf(el);
      if (st.display === 'none') return;
      const c = { ...inh };
      for (const k of INHERIT) if (st[k] != null && st[k] !== 'inherit') c[k] = st[k];
      for (const k of ['mask', 'filter']) if (st[k] && st[k] !== 'none') unsupported.add(k === 'filter' ? 'filters' : 'masks');
      if (st['clip-path'] && st['clip-path'] !== 'none') clips.set(el, clipBox(st['clip-path'], el.attrs.transform || st.transform ? mul(m, transform(el.attrs.transform || st.transform)) : m));
      const o = st.opacity != null ? Math.min(1, Math.max(0, num(st.opacity, 1, 1))) : 1;
      let mm = el.attrs.transform || st.transform ? mul(m, transform(el.attrs.transform || st.transform)) : m;
      let vp2 = vp;
      if (t === 'svg' && depth > 0) {      // (an svg inside: its own viewport)
        const v = el.attrs.viewBox ? el.attrs.viewBox.split(/[\s,]+/).map(Number) : null;
        const w = num(el.attrs.width, vp[0], vp[0]), h = num(el.attrs.height, vp[1], vp[1]);
        mm = mul(mm, viewMatrix(v, el.attrs.preserveAspectRatio, num(el.attrs.x, 0, vp[0]), num(el.attrs.y, 0, vp[1]), w, h));
        vp2 = v ? [v[2], v[3]] : [w, h];
      }
      if (t === 'svg' || t === 'g' || t === 'a') { inGroup(o, () => { for (const k of el.kids || []) walk(k, mm, c, depth + 1, vp2); }); return; }
      if (t === 'switch') {      // (the first that suits: not one for another language or program)
        const k = (el.kids || []).find(k => k.tag && k.tag[0] !== '#' && k.tag !== 'foreignObject' && !k.attrs.requiredExtensions && /^(en|$)/i.test(k.attrs.systemLanguage || ''));
        if (k) inGroup(o, () => walk(k, mm, c, depth + 1, vp2));
        return;
      }
      if (t === 'use') {
        const ref = ids.get(String(el.attrs.href || el.attrs['xlink:href'] || '').replace(/^#/, ''));
        if (!ref) return;
        let um = mul(mm, [1, 0, 0, 1, num(el.attrs.x, 0, vp[0]), num(el.attrs.y, 0, vp[1])]), uvp = vp;
        inGroup(o, () => {
          if (ref.tag !== 'symbol') return walk(ref, um, c, depth + 1, vp);
          const v = ref.attrs.viewBox ? ref.attrs.viewBox.split(/[\s,]+/).map(Number) : null, side = (k, i) => num(el.attrs[k] ?? ref.attrs[k], vp[i], vp[i]);
          if (v) { um = mul(um, viewMatrix(v, ref.attrs.preserveAspectRatio, 0, 0, side('width', 0), side('height', 1))); uvp = [v[2], v[3]]; }      // (a symbol is its own viewport, as big as the use says)
          for (const k of ref.kids || []) walk(k, um, c, depth + 1, uvp);
        });
        return;
      }
      if (t === 'text') { textShape(el, mm, c, o); return; }
      if (t === 'tspan' || t === 'textPath') { unsupported.add('text on a path'); return; }
      if (t === 'image') { unsupported.add('embedded pictures'); return; }
      const d = shapeD(el, vp);
      if (!d || c.visibility === 'hidden' || c.visibility === 'collapse') return;
      const fill = c.fill === undefined ? '#000000' : c.fill, stroke = c.stroke;
      const paint = v => (v == null || v === 'none' || v === 'transparent' ? null : /^url\(/.test(v) ? (unsupported.add('gradients or patterns'), null) : v === 'currentColor' ? (c.color || '#000000') : v);
      const f = t === 'line' ? null : paint(fill), s = paint(stroke), scale = Math.sqrt(Math.abs(mm[0] * mm[3] - mm[1] * mm[2]));
      const sw = num(c['stroke-width'], 1, Math.hypot(...vp) / Math.SQRT2) * (st['vector-effect'] === 'non-scaling-stroke' ? 1 : scale);
      if (!f && !(s && sw > 0)) return;
      const subs = subsOf(P.pathOps(d), mm);
      if (!subs.length) return;
      if (s && sw > 0 && /^(path|line|polyline|polygon)$/.test(t) && ['marker-start', 'marker-mid', 'marker-end'].some(k => /^url\(/.test(c[k] || ''))) unsupported.add('arrowheads (markers)');
      const made = { subs, rule: c['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero', fill: f, fillOpacity: num(c['fill-opacity'], 1), opacity: o,
        stroke: s && sw > 0 ? { color: s, w: sw, cap: c['stroke-linecap'] || 'butt', join: c['stroke-linejoin'] || 'miter', miter: num(c['stroke-miterlimit'], 4),
          dash: String(c['stroke-dasharray'] || '').split(/[\s,]+/).map(Number).filter(v => v > 0).map(v => v * scale), opacity: num(c['stroke-opacity'], 1) } : null,
        name: el.attrs.id || el.attrs['inkscape:label'] || ({ path: 'Path', rect: 'Rectangle', circle: 'Circle', ellipse: 'Ellipse', line: 'Line', polyline: 'Polyline', polygon: 'Polygon' })[t] || 'Shape' };
      // (its stroke painted first: a shape of its own under the fill)
      if (made.fill && made.stroke && /^\s*(markers\s+)?stroke/.test(c['paint-order'] || '')) shapes.push({ ...made, fill: null }, { ...made, stroke: null }); else shapes.push(made);
    };
    // a text element as runs of letters, each with its place (x / y where the file gives them, else after the last) and style
    function textShape(el, m, c0, o) {
      const runs = [];
      let pending = { x: el.attrs.x, y: el.attrs.y, dx: el.attrs.dx, dy: el.attrs.dy };
      const first = v => (v == null ? null : num(String(v).trim().split(/[\s,]+/)[0], null));
      const go = (node, c) => {
        for (const k of node.kids || []) {
          if (k.tag === '#text') {
            const t = k.text.replace(/\s+/g, ' ');
            if (!t.trim() && !runs.length) continue;
            const size = num(c['font-size'], 16), ls = c['letter-spacing'], wsp = c['word-spacing'];
            const len = v => (v == null || v === 'normal' ? 0 : /\dem$/.test(v) ? parseFloat(v) * size : num(v));
            const fill = c.fill === undefined ? '#000000' : c.fill;
            if (fill && /^url\(/.test(fill)) unsupported.add('gradients or patterns');
            if (c.stroke && c.stroke !== 'none') unsupported.add('outlined text');
            runs.push({ t, x: first(pending.x), y: first(pending.y), dx: first(pending.dx) || 0, dy: first(pending.dy) || 0,
              families: String(c['font-family'] || 'sans-serif').split(',').map(f => f.trim().replace(/^["']|["']$/g, '')).filter(Boolean),
              size, weight: /^\d+$/.test(c['font-weight'] || '') ? +c['font-weight'] : c['font-weight'] === 'bold' ? 700 : 400, italic: /italic|oblique/.test(c['font-style'] || ''),
              ls: len(ls), ws: len(wsp), anchor: c['text-anchor'] || 'start', fill: fill === 'none' ? null : fill === 'currentColor' ? (c.color || '#000000') : fill, fillOpacity: num(c['fill-opacity'], 1) });
            pending = {};
          } else if (k.tag === 'tspan') {
            const st = styleOf(k), c2 = { ...c };
            for (const key of INHERIT) if (st[key] != null && st[key] !== 'inherit') c2[key] = st[key];
            if (st.display === 'none') continue;
            pending = { x: k.attrs.x ?? pending.x, y: k.attrs.y ?? pending.y, dx: k.attrs.dx ?? pending.dx, dy: k.attrs.dy ?? pending.dy };
            if (k.attrs.rotate) unsupported.add('rotated letters');
            go(k, c2);
          } else if (k.tag === 'textPath') unsupported.add('text on a path');
        }
      };
      go(el, c0);
      if (runs.length && c0.visibility !== 'hidden') shapes.push({ kind: 'text', runs, m, opacity: o, name: runs.map(q => q.t).join('').trim().slice(0, 40) || 'Text' });
    }
    walk(svg, viewMatrix(vb, svg.attrs.preserveAspectRatio, 0, 0, W, H), {}, 0, vb && vb[2] > 0 ? [vb[2], vb[3]] : [W, H]);
    return { view: [0, 0, W, H], shapes, unsupported: [...unsupported] };
  }

  // path data (already placed) → sub-paths of cubic points, as shapes have them
  const pathSubs = (d, m = ID) => subsOf(P.pathOps(d), m);
  root.TGSvgIn = { read, transform, css, pathSubs };
  if (typeof module === 'object' && module.exports) module.exports = root.TGSvgIn;
})(typeof window !== 'undefined' ? window : globalThis);
