/* Typegen app: SVG export, in every mode.
   Ink is written as vector paths: the same outlines the canvas fills (layerPath / gpath / lpath, through toD), so an
   SVG opens in Illustrator, Figma or a cutter as clean shapes. What is not an outline goes in as a PNG picture in its
   place: text layers, pictures, and ink with a material or adjustments on it (each layer drawn alone with paintLayer,
   cropped to its own pixels). 1 unit = 30 px, as at 100% zoom; the viewBox is in units.
   - design mode: every visible layer, bottom to top, with opacity, blend (mix-blend-mode), outline, shadow
     (feDropShadow), clipping (a clipPath of the base's ink) and artboard cuts; or one artboard at its own size
   - lettering mode: the word, each letter placed by its own matrix (flat ink: the material is in the PNG export)
   - font mode: the preview text, or the glyph being edited
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- SVG export ---------------- */

const svgEsc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const svgN = v => String(Math.round(v * 1000) / 1000);
// paper: [width, height] with units ("91mm"), the page's size when printed; else its pixels
function svgDoc(x0, y0, w, h, body, defs, bg, paper) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${paper ? paper[0] : svgN(w * Z100)}" height="${paper ? paper[1] : svgN(h * Z100)}" viewBox="${svgN(x0)} ${svgN(y0)} ${svgN(w)} ${svgN(h)}">\n` +
    `<title>${svgEsc(font.name.trim() || 'Typegen')}</title>\n` +
    (defs.length ? `<defs>\n${defs.join('\n')}\n</defs>\n` : '') +
    (bg ? `<rect x="${svgN(x0)}" y="${svgN(y0)}" width="${svgN(w)}" height="${svgN(h)}" fill="${svgEsc(bg)}"/>\n` : '') +
    body.join('\n') + '\n</svg>\n';
}
function svgSave(text, name, what, note = '') {
  download(text, name, 'image/svg+xml');
  toast(`Exported ${what} to ${name}${note}`, note || /\)$/.test(what) ? 7000 : undefined);
}

/* ----- design mode ----- */

const svgVector = l => !maskOn(l) && !(l.kind === 'ink' && tzOn(l) && tzLookOf(l).look === 'stitched') && !!kindHook(l, 'svgPath') && filterOf(l, 1) === 'none' && !fxWants(l) && !(l.behind && l.behind.on);
const svgD = l => (kindHook(l, 'svgPath') || { d: '' }).d, svgRule = l => (kindHook(l, 'svgPath') || { rule: 'nonzero' }).rule;      // (a live shape: its contours, app-shapes.js)      // (Layer Style beyond a plain shadow and outline, or a Tatreez piece as it is stitched: a picture)
const svgMode = b => { const m = TGBlend.NEAREST[b] || b; return m === 'source-over' ? 'normal' : m; };      // (CSS has no more: the nearest)
const svgBlend = l => (l.blend && l.blend !== 'source-over' ? ` style="mix-blend-mode:${svgMode(l.blend)}"` : '');

// One layer (or a clip group, when `group` is given) drawn alone at ppu, cropped to the pixels it covers: an <image>.
// area: [x0, y0, x1, y1] in units that surely holds it. '': nothing showed; null: a picture blocks reading the canvas.
function svgRaster(area, paint, ppu) {
  return expRaster(() => svgRasterNow(area, paint, ppu), () => { const g = svgTiny.getContext('2d'); g.setTransform(1e-3, 0, 0, 1e-3, 0, 0); paint(g); });      // (a big file's: one after another, app-export.js)
}
const svgTiny = document.createElement('canvas');
function svgRasterNow(area, paint, ppu) {
  const w = area[2] - area[0], h = area[3] - area[1];
  ppu = Math.min(ppu, Math.sqrt(16e6 / Math.max(w * h, 1e-6)));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * ppu)); c.height = Math.max(1, Math.ceil(h * ppu));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(ppu, 0, 0, ppu, -area[0] * ppu, -area[1] * ppu);
  paint(g);
  let px;
  try { px = g.getImageData(0, 0, c.width, c.height).data; } catch (e) { return null; }
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) {
    const row = y * c.width * 4;
    for (let x = 0; x < c.width; x++) if (px[row + x * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return '';
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, out = document.createElement('canvas');
  out.width = cw; out.height = ch;
  out.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
  return `<image x="${svgN(area[0] + x0 / ppu)}" y="${svgN(area[1] + y0 / ppu)}" width="${svgN(cw / ppu)}" height="${svgN(ch / ppu)}" preserveAspectRatio="none" xlink:href="${out.toDataURL('image/png')}"/>`;
}

// An ink layer as paths: outline under the fill, shadow as a filter on the group, opacity on the group.
function svgInk(l, defs, id) {
  const d = svgD(l);
  if (!d) return '';
  const ol = layerOutline(l), sh = layerShadow(l), parts = [];
  let filt = '';
  if (sh.on) {
    const fid = `sh${id}`;
    defs.push(`<filter id="${fid}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">` +
      `<feDropShadow dx="${svgN(sh.x)}" dy="${svgN(sh.y)}" stdDeviation="${svgN(sh.blur / 2)}" flood-color="${svgEsc(sh.color)}" flood-opacity="${svgN(sh.opacity)}"/></filter>`);
    filt = ` filter="url(#${fid})"`;
  }
  if (ol.on) parts.push(`<path d="${d}" fill="none" stroke="${svgEsc(ol.color)}" stroke-width="${svgN(ol.width * 2)}" stroke-linejoin="round" stroke-linecap="round"/>`);
  if (l.kind === 'ink' && tzOn(l)) parts.push(...tzSvgFill(l, svgEsc));      // (a Tatreez piece: its cells in their threads, app-tatreez.js)
  else parts.push(`<path d="${d}" ${l.kind === 'vec' || l.kind === 'shape' ? vecSvgLook(l, defs, id) : `fill="${svgEsc(l.color || '#111111')}"`} fill-rule="${svgRule(l)}"/>`);
  const op = l.opacity < 1 ? ` opacity="${svgN(l.opacity)}"` : '';
  return `<g id="ink${id}" data-name="${svgEsc(l.name || 'Layer')}"${op}${filt}${svgBlend(l)}>\n${parts.join('\n')}\n</g>`;
}

// The body of a design export: area is the exported region in units (rasters are drawn within it, with room to spare).
// only: a test on a group's base layer (Copy as SVG; an artboard's file: what shows on it), or null for every layer.
// o.board: the artboard the file is of: its white sheet lies under all, and what another or none owns is cut at its edge.
// o.flat: what needs an SVG filter or gradient goes in as a picture instead (PDF: app-pdf.js); o.ppu: pictures' pixels per unit;
// o.vec: Map(layer id → SVG) of text layers already turned into outlines (app-pdf.js vtPrepare)
const svgDesignBody = (area, only, defs, o = {}) => matAt(o.ppu || Z100 * 2, () => svgLayers(area, only, defs, o));      // (materials at the file's resolution)
function svgLayers(area, only, defs, o) {
  const ls = font.design.layers, body = [], rm = 4 + fxReachAll(), room = [area[0] - rm, area[1] - rm, area[2] + rm, area[3] + rm];      // (room for styles that reach out: glows, shadows)
  const ppu = o.ppu || Z100 * 2;
  let n = 0, lost = 0;
  const raster = (paint, blendOf) => {
    const img = svgRaster(room, paint, ppu);
    if (img === null) { lost++; return ''; }
    return blendOf ? img.replace('<image ', `<image${svgBlend(blendOf)} `) : img;
  };
  // (a grown layer goes in as its picture, with its grown outline as paths in a hidden group above it: app-growth.js)
  const one = l => (o.vec && o.vec.has(l.id) ? o.vec.get(l.id) : growOn(l) ? [raster(g => paintLayer(g, l, true), l), growSvgGroup(l)].filter(Boolean).join('\n')
    : svgVector(l) ? svgFlat(svgInk(l, defs, ++n), l) : raster(g => paintLayer(g, l, true), l));
  // (flat: an ink layer whose paths ask for a filter or a gradient is sent as its picture)
  const svgFlat = (s, l) => (o.flat && /url\(#/.test(s) ? raster(g => paintLayer(g, l, true), l) : s);
  adoptLayers();
  const inOnly = l => !only || only(l);
  // An adjustment layer changes the colours under it, which vector shapes cannot say, and a PDF has no word for a blend mode of
  // our own (app-blend.js; an SVG takes the nearest): that layer and all below it as one picture, what lies above as ever
  const tree = layerTree(), own = it => (it.adjust || o.flat && blendOwn(it)), whole = it => (it.items ? it.g.visible && (o.flat && blendOwn(it.g) || it.items.some(whole)) : it.visible && it.opacity > 0 && inOnly(it) && own(it));
  let top = tree.length;
  while (top && !whole(tree[top - 1])) top--;
  while (top && top < tree.length && tree[top].clip) top++;
  if (top) {
    const under = tree.slice(0, top), keep = new Set(under.flatMap(treeLayers).filter(inOnly).map(l => l.id)), img = svgRaster(area, g => { const bg = o.board ? (o.flat ? '#ffffff' : boardSheet(o.board)) : only ? '' : font.design.bg; if (bg && bg !== 'transparent') { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = bg; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); } if (!only) boardSheets(g); drawItems(g, under, { forExport: true, keep, opaque: !!o.board && !!(o.flat || boardSheet(o.board)) }); }, ppu);
    if (img === null) lost++;
    if (img) body.push(img);
  }
  const walk = items => {
  for (let i = 0; i < items.length;) {
    const base = items[i];
    let j = i + 1;
    while (j < items.length && items[j].clip) j++;
    const clips = items.slice(i + 1, j).filter(l => l.visible);
    i = j;
    if (base.items) {                    // a group: its layers one by one, unless it blends, fades, is masked or clipped to as one
      const g = base.g;
      if (!g.visible || !treeLayers(base).some(l => l.visible && inOnly(l))) continue;
      if (!g.blend && g.opacity >= 1 && !maskOn(g) && !clips.length) { walk(base.items); continue; }
      const keep = new Set([...treeLayers(base).filter(inOnly), ...clips].map(l => l.id)), im = raster(g2 => drawGroup(g2, base, clips, { forExport: true, keep, opaque: false }), g.blend ? g : null);
      if (im) body.push(im);
      continue;
    }
    if (!base.visible || !inOnly(base)) continue;
    let out;
    if (!clips.length) out = one(base);
    else if (svgVector(base) && base.opacity >= 1 && !layerOutline(base).on) {
      // clipped layers show only on the base's ink: a clipPath of that ink (each clipped layer keeps its own look)
      const cid = `clip${++n}`;
      defs.push(`<clipPath id="${cid}"><path d="${svgD(base)}" clip-rule="${svgRule(base)}"/></clipPath>`);
      // (a clip-path makes a group its own page, where a blend mode inside finds nothing below it: the mode goes on the clipped
      // group itself, and the base's on the whole)
      out = [svgFlat(svgInk(base, defs, ++n), base), ...clips.map(l => `<g clip-path="url(#${cid})"${svgBlend(l)}>\n${one(l)}\n</g>`)].join('\n');
      if ([base, ...clips].some(svgBlend)) out = `<g${svgBlend(base) || ' style="isolation:isolate"'}>\n${out}\n</g>`;
    } else {                            // a picture or text base: the group as one picture, as the canvas draws it
      out = raster(g => {
        paintLayer(g, base, true);
        for (const l of clips) drawClipped(g, l, true);
      }, base);
    }
    if (!out) continue;
    const own = typeof boardOf === 'function' ? boardOf(base) : null, bd = own && own.clip !== false ? own : o.board && own !== o.board ? o.board : null;
    if (bd) {      // cut at its artboard's edge
      const cid = `board${++n}`;
      const r = boardCut(bd);      // (at its bleed's edge)
      defs.push(`<clipPath id="${cid}"><rect x="${svgN(r[0])}" y="${svgN(r[1])}" width="${svgN(r[2])}" height="${svgN(r[3])}"/></clipPath>`);
      out = `<g clip-path="url(#${cid})"${svgBlend(base)}>\n${out}\n</g>`;
    }
    body.push(out);
  }
  };
  const over = tree.slice(top), near = o.flat ? 0 : over.flatMap(treeLayers).filter(l => l.visible && inOnly(l) && TGBlend.isOwn(l.blend)).length;
  walk(over);
  return { body, lost, near };
}
const svgLostNote = ({ lost, near }) => (lost ? ` (${lost} layer${lost > 1 ? 's' : ''} left out: a picture there blocks reading it)` : '') + (near ? ` (${near} layer${near > 1 ? 's' : ''} in the nearest blend mode an SVG has: PNG and PDF are exact)` : '');

function exportDesignSVG() { return expRun(function* () {
  const name = fileBase() + '.svg', pic = yield* designPNGSteps(1);
  if (!pic) return expSay('Draw something before exporting');
  const area = [pic.x0, pic.y0, pic.x0 + pic.width / pic.ppu, pic.y0 + pic.height / pic.ppu];      // (the same box as the PNG: no frame of background round it)
  const { svg, ...note } = yield () => {
    const defs = [], { body, ...note } = svgDesignBody(area, null, defs), bg = font.design.bg && font.design.bg !== 'transparent' ? font.design.bg : null;
    body.unshift(...boardSheets().map(r => `<rect x="${svgN(r[0])}" y="${svgN(r[1])}" width="${svgN(r[2])}" height="${svgN(r[3])}" fill="#ffffff"/>`));
    return { svg: svgDoc(area[0], area[1], area[2] - area[0], area[3] - area[1], body, defs, bg), ...note };
  };
  svgSave(svg, name, 'the canvas' + svgLostNote(note));
}); }
// With a print size: the bleed round it (trim: cut at the board's edge) and width / height in its unit, so Illustrator
// opens it at its size on paper (pt, mm, cm, in as they are; px as points at its dpi).
const svgOnBoard = bd => { adoptLayers(); const on = boardShown(bd); return l => on.has(l.id); };
function exportBoardSVG(bd, trim = false) { return expRun(function* () {
  const r = boardCut(bd, trim), area = [r[0], r[1], r[0] + r[2], r[1] + r[3]], pr = boardPrint(bd), name = boardFileName(bd, trim) + '.svg', of = `“${bd.name}”`, sheet = boardSheet(bd);
  const { body, defs, ...note } = yield () => { const defs = [], b = expBoard(bd); return { ...svgDesignBody(area, svgOnBoard(b), defs, { board: b }), defs }; };
  const u = pr && (pr.unit === 'px' ? 'pt' : pr.unit), paper = pr && [r[2], r[3]].map(v => TGPrintMeta.fmt(TGPrintMeta.fromPx(v * Z100, u, pr.dpi), 4) + u);
  svgSave(svgDoc(r[0], r[1], r[2], r[3], body, defs, sheet, paper), name, of + svgLostNote(note));
}); }

/* ----- Copy as SVG: one layer (with the layers clipped to it), or the whole drawing, onto the clipboard ----- */
// Illustrator, Figma and Inkscape take SVG markup pasted as text, as editable shapes. No background: it lands on theirs.
function svgLayerBox(l) {
  if (isBox(l)) return quadBounds(l);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of layerPath(l).cs) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) {
    if (s[i] < x0) x0 = s[i]; if (s[i] > x1) x1 = s[i]; if (s[i + 1] < y0) y0 = s[i + 1]; if (s[i + 1] > y1) y1 = s[i + 1];
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}
function svgGroupBase(l) {
  const ls = font.design.layers;
  let i = ls.indexOf(l);
  while (i > 0 && ls[i].clip) i--;
  return ls[i];
}
function copySVG(l) { return expRun(function* () {
  let b, pick = null, what;
  if (l) {
    const base = svgGroupBase(l);
    b = svgLayerBox(base);
    if (!b || !base.visible) return toast(base.visible ? 'This layer is empty' : 'Show the layer to copy it');
    pick = x => x.id === base.id; what = `“${base.name}”`;
  } else {
    b = designBox();
    if (!b) return toast('Draw something before copying');
    what = 'the drawing';
  }
  const pad = 0.5 + strokeReachAll(), area = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
  const { body, defs, ...note } = yield () => { const defs = []; return { ...svgDesignBody(area, pick, defs), defs }; };
  if (!body.length) return toast('Nothing to copy there');
  const svg = svgDoc(area[0], area[1], area[2] - area[0], area[3] - area[1], body, defs, null);
  try {
    if (window.ClipboardItem && ClipboardItem.supports && ClipboardItem.supports('image/svg+xml'))
      yield navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([svg], { type: 'text/plain' }), 'image/svg+xml': new Blob([svg], { type: 'image/svg+xml' }) })]);
    else yield navigator.clipboard.writeText(svg);
  } catch (err) { return toast('The clipboard is not available here: use Export SVG'); }
  toast(`Copied ${what} as SVG: paste it into Illustrator, Figma or Inkscape` + svgLostNote(note), 3500);
}); }

/* ----- lettering mode: the word ----- */
// (an SVG of the word or of the font holds the outlines only: what else is on show is named, not left out without a word)
const svgPlain = mat => { const w = [mat && piece().material && piece().material.type !== 'none' && !piece().material.off && 'material', font.fx && font.fx.some(s => s.on !== false) && 'Layer Style', fontVolOn() && 'Volume'].filter(Boolean); return w.length ? ` as plain ink: its ${w.join(', ').replace(/, ([^,]*)$/, ' and $1')} ${w.length > 1 ? 'are' : 'is'} not in an SVG` + (mat ? ' (Export PNG has all of it)' : '') : ''; };
function exportLetteringSVG() {
  const b = pieceBounds();
  if (!b) return toast('Draw something before exporting');
  const pad = 0, body = [];      // (no frame round the word, as in its PNG)
  for (const L of piece().letters) {
    const d = toD(lpath(L).cs);
    if (d) body.push(`<path transform="matrix(${LT.matrix(L).map(svgN).join(' ')})" d="${d}" fill="#111111" fill-rule="nonzero"/>`);
  }
  const gr = typeof pieceGrowth === 'function' ? pieceGrowth() : null;      // the word's grown parts (app-growth.js): ink too, holes as a mask
  if (gr && gr.paths.length) {
    const adds = gr.paths.filter(p => !p.cut), cuts = gr.paths.filter(p => p.cut), dd = ps => toD(ps.map(p => pathContour(p.nodes)));
    body.push(`<path d="${dd(adds)}" fill="#111111" fill-rule="nonzero"/>`);
    if (cuts.length) {
      const all = body.splice(0);
      body.push(`<mask id="growHoles" maskUnits="userSpaceOnUse" x="${svgN(b[0] - pad)}" y="${svgN(b[1] - pad)}" width="${svgN(b[2] - b[0] + 2 * pad)}" height="${svgN(b[3] - b[1] + 2 * pad)}"><rect x="${svgN(b[0] - pad)}" y="${svgN(b[1] - pad)}" width="${svgN(b[2] - b[0] + 2 * pad)}" height="${svgN(b[3] - b[1] + 2 * pad)}" fill="#fff"/><path d="${dd(cuts)}" fill="#000"/></mask>`,
        '<g mask="url(#growHoles)">', ...all, '</g>');
    }
  }
  svgSave(svgDoc(b[0] - pad, b[1] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad, body, [], null), fileBase() + '.svg', 'the word', svgPlain(true));
}

/* ----- font mode: the preview text (one line per line of text), or one glyph ----- */
// b grown to take in glyph cp's ink set down at x, y: a swash, a slant or a deep tail past the glyph's own box was cut off
function svgGlyphBox(b, cp, x, y) {
  for (const c of gpath(cp).cs) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) {
    const px = x + s[i] * font.style.width - s[i + 1] * slantTan(), py = y + s[i + 1];
    b[0] = Math.min(b[0], px); b[1] = Math.min(b[1], py); b[2] = Math.max(b[2], px); b[3] = Math.max(b[3], py);
  }
}
const svgGlyphTf = () => `matrix(${svgN(font.style.width)} 0 ${svgN(-slantTan())} 1 0 0)`;
function exportFontSVG() {
  const s = font.style, m = font.metrics, lh = rows() * 1.12, body = [], b = [0, 0, 0, 0];
  let x1 = 0, y = m.ascent, any = false;
  for (const line of $('#pvText').value.split('\n')) {
    let x = 0;
    for (const ch of line) {
      const cp = ch.codePointAt(0), g = font.glyphs[cp], has = g && !isEmpty(g);
      if (has && cp !== 32) {
        const d = gpath(cp).d;
        if (d) { body.push(`<path transform="translate(${svgN(x)} ${svgN(y)}) ${svgGlyphTf()}" d="${d}" fill="#111111" fill-rule="nonzero"/>`); svgGlyphBox(b, cp, x, y); any = true; }
      }
      x += Math.max(0, (g && (has || cp === 32) ? g.adv : cp === 32 ? 4 : 6) * s.width + s.tracking);
    }
    x1 = Math.max(x1, x);
    y += lh;
  }
  if (!any) return toast('Type text the font has glyphs for in the preview before exporting');
  const pad = 1; b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], y - lh + m.descent);
  svgSave(svgDoc(b[0] - pad, b[1] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad, body, [], null), fileBase() + '.svg', 'the preview text', svgPlain());
}
function exportGlyphSVG() {
  const g = font.glyphs[curCp], m = font.metrics;
  if (!g || isEmpty(g)) return toast('Draw this glyph before exporting it');
  const d = gpath(curCp).d, w = Math.max(0, g.adv * font.style.width + font.style.tracking), pad = 1, b = [0, 0, w, m.ascent + m.descent];
  svgGlyphBox(b, curCp, 0, m.ascent);
  const body = [`<path transform="translate(0 ${svgN(m.ascent)}) ${svgGlyphTf()}" d="${d}" fill="#111111" fill-rule="nonzero"/>`];
  const name = fileBase() + '-' + (String.fromCodePoint(curCp).match(/[\w]/) ? String.fromCodePoint(curCp) : 'U+' + curCp.toString(16).toUpperCase().padStart(4, '0')) + '.svg';
  svgSave(svgDoc(b[0] - pad, b[1] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad, body, [], null), name, 'the glyph', svgPlain());
}

// SVG export: each mode's `svg` hook (app-modes.js): the design, the word, Font's preview text; 3D has none (PNG / .glb)
function exportSVG() { return modeHook('svg'); }
defineMode('design', { svg: () => boardToExport() ? exportBoardSVG(boardToExport()) : exportDesignSVG() });      // (a design with artboards: one artboard alone)
defineMode('lettering', { svg: () => exportLetteringSVG() });
defineMode('font', { svg: () => exportFontSVG() });
