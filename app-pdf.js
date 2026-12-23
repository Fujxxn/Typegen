/* Typegen app: PDF export for print (design mode, an artboard at a time, or the whole canvas).
   The board is exported as SVG first (app-svg.js svgDesignBody, `flat`: what needs a filter or a gradient goes in as a
   picture) and that SVG is written as PDF by pdfwrite.js (TGPdf): drawings, vector shapes and live shapes stay vector;
   text is outlines where its font file is known and the outlines match the screen (vtPrepare, below), else a picture;
   pictures and layers with styles are pictures at PDF_DPI (as Adobe's Press Quality keeps them: 300 ppi, not
   downsampled under 450; 600 here so small type stays sharp).
   With a print size (app-boards.js b.print) the page is that size on paper: TrimBox = the board, BleedBox = the bleed
   round it, and with marks the MediaBox has room for trim marks outside the bleed. A board without one: 1 px = 1 pt.
   Colour: CMYK in the working profile (app-color.js colorPdf: flat colours through it, pure black as K only, pictures
   through a 65³ table, the profile embedded as Output Intent), or RGB when Colour Settings says so or there is no profile.
   Shares one scope with the other app files (see app.js).
*/
'use strict';

/* ---------------- PDF export ---------------- */
const PDF_DPI = 600;      // pictures inside the PDF: pixels per inch on paper
let pdfLast = null;       // the last export's text: { vec: Map(id → SVG), why: [layer: reason] } (checks read it)

// a picture (a data URL) as raw RGB (or CMYK through cm.image) and alpha for the PDF
async function pdfPixels(href, cm) {
  // (createImageBitmap, not Image.decode: decode can wait for the page to be painted, which a hidden window never is)
  const img = await createImageBitmap(await (await fetch(href)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data, n = c.width * c.height, rgb = new Uint8Array(n * 3), alpha = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const a = px[j + 3];
    alpha[i] = a;
    if (a) { rgb[i * 3] = px[j]; rgb[i * 3 + 1] = px[j + 1]; rgb[i * 3 + 2] = px[j + 2]; }      // (canvas gives colours un-premultiplied: as the soft mask wants)
  }
  return cm ? { w: c.width, h: c.height, cmyk: cm.image(px), alpha } : { w: c.width, h: c.height, rgb, alpha };
}
// zlib deflate (PDF's FlateDecode) through the browser's own CompressionStream
async function pdfDeflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

// bd: the artboard, or null: the whole canvas, cropped as its PNG and SVG are (1 px = 1 pt).
// o: { trim: cut at the board's edge (no bleed), marks: trim marks outside the bleed }
function exportBoardPDF(bd, o = {}) { return expRun(job => boardPDF(bd, o, job)); }      // (job: app-export.js, one file at a time, Esc stops it)
async function boardPDF(bd, o, job) {
  if (typeof CompressionStream !== 'function') return toast('This browser cannot write PDF files');
  if (await mediaAllReady() < 0) return toast('Not exported: some pictures are still loading, try again in a moment');
  const pr = boardPrint(bd), dpi = pr ? pr.dpi : 72, ptPerUnit = Z100 / dpi * 72;
  expSnap(job);
  const pic = bd ? null : await job.steps(designPNGSteps(1));
  if (!bd && !pic) return toast('Draw something before exporting');
  const e = !bd || o.trim ? 0 : boardBleed(bd), r = bd ? boardCut(bd, o.trim) : [pic.x0, pic.y0, pic.width / pic.ppu, pic.height / pic.ppu], area = [r[0], r[1], r[0] + r[2], r[1] + r[3]], defs = [];
  toast('Writing PDF…');
  adoptLayers();
  const on = bd ? svgOnBoard(bd) : null, vt = await vtPrepare((job.snap ? job.snap.d : font.design).layers.filter(on || (() => true)));      // (text as outlines where it can be)
  if (job.stop) return;
  const { body, lost, bg } = await job.draw(() => {
    defs.length = 0;
    const out = svgDesignBody(area, on, defs, { board: bd && expBoard(bd), flat: true, ppu: Z100 * PDF_DPI / dpi, vec: vt.vec });
    if (!bd) out.body.unshift(...boardSheets().map(b => `<rect x="${svgN(b[0])}" y="${svgN(b[1])}" width="${svgN(b[2])}" height="${svgN(b[3])}" fill="#ffffff"/>`));
    return { ...out, bg: bd ? '#ffffff' : font.design.bg && font.design.bg !== 'transparent' ? font.design.bg : null };
  });
  const svg = svgDoc(r[0], r[1], r[2], r[3], body, defs, bg);
  try {
    const cm = typeof colorPdf === 'function' ? await colorPdf() : null;      // (CMYK: app-color.js; null: RGB)
    const page = TGPdf.pageFromSvg(svg, { ptPerUnit, bleed: e, marks: !!o.marks, ink: cm && cm.ink });
    page.images = await Promise.all(page.images.map(h => pdfPixels(h, cm)));
    const bytes = await TGPdf.build({ title: (font.name.trim() || 'Typegen') + (bd ? ' – ' + bd.name : ''), cmyk: cm && { icc: cm.icc, name: cm.name }, pages: [page] }, pdfDeflate);
    const name = (bd ? boardFileName(bd, o.trim) : fileBase()) + (o.marks ? '-marks' : '') + '.pdf';
    if (job.stop) return;
    download(bytes, name, 'application/pdf');
    const size = pr && pr.unit !== 'px' ? boardPhys(bd).split(' · ')[0] : `${(bd ? boardPx(bd) : [pic.width, pic.height]).join(' × ')} pt`;
    const txt = vt.vec.size || vt.why.length ? `; text: ${vt.vec.size} as outlines${vt.why.length ? `, ${vt.why.length} as pictures (${vt.why[0]}${vt.why.length > 1 ? ', …' : ''})` : ''}` : '';
    pdfLast = vt;
    toast(`Exported ${size}${e ? ' with bleed' : ''}${o.marks ? ' and trim marks' : ''}, ${cm ? 'CMYK ' + cm.name : 'RGB'}, to ${name}${txt}` + svgLostNote({ lost }), 6000);
  } catch (err) { toast('Could not write the PDF: ' + (err && err.message || err)); }
}
/* ----- vector text: text layers as outlines (vectext.js), checked against the canvas ----- */
// A plain text layer (no layer style, mask, material, growth, background panel, shadow or warp) is drawn once into a
// context that records instead of drawing (vtRecord): its runs come back with their place, transform, font and colour.
// Each run's font is found from the canvas font string (vtFont: This font, an installed face by the name it was
// registered under, or a family by name, generic names as the browser fills them in) and laid out as outlines. The
// outlines are then painted and compared with the canvas's own drawing of the layer (vtCheck); a layer that differs
// by more than VT_TOLERANCE of its pixels stays a picture, with the reason kept for the toast.
const VT_TOLERANCE = 0.02;
const vtFonts = new Map();              // a face's css name → Promise<{ font: opentype font, v: TGVecText.variable or null } | null>
const vtExtra = new Map();              // css family → opentype font, given directly (the color / vectext UI scenes)
const vtEligible = l => l.kind === 'text' && l.visible && !maskOn(l) && filterOf(l, 1) === 'none' && !fxWants(l) && !(l.behind && l.behind.on) && !growOn(l)
  && !matOn(l) && !l.bg && !layerShadow(l).on && !(isBox(l) && (warpOf(l) || meshOf(l))) && l.caps !== 'small' && !(l.ot && l.ot.length);
// K: how many of the recording's units go into one of the canvas's (outlines kept to more decimals: app-vector.js textToPath)
function vtRecord(l, K = 1) {
  const cvs = document.createElement('canvas'); cvs.width = cvs.height = 8;
  const g = cvs.getContext('2d'), ops = [];
  let bad = '';
  g.setTransform(K, 0, 0, K, 0, 0);
  const M = () => { const t = g.getTransform(); return [t.a, t.b, t.c, t.d, t.e, t.f]; };
  // how far below the run's y its alphabetic baseline lies, in this font and baseline (measured as the browser lays it)
  const alpha = t => (g.textBaseline === 'alphabetic' ? 0 : -g.measureText(t).alphabeticBaseline);
  // where each letter starts, as the browser lays the run out (its kerning, spacing): the width up to and with the letter
  // (that has its kerning with the one before) less the letter's own width
  const pos = t => { const out = [], one = new Map(); let pre = ''; for (const ch of Array.from(t)) { pre += ch; if (!one.has(ch)) one.set(ch, g.measureText(ch).width); out.push(g.measureText(pre).width - one.get(ch)); } return out; };
  const run = (kind, t, x, y) => ({ kind, t: String(t), x, y, m: M(), alpha: g.globalAlpha, base: alpha(String(t)), pos: pos(String(t)), font: g.font, ls: parseFloat(g.letterSpacing) || 0,
    ws: parseFloat(g.wordSpacing) || 0, kern: g.fontKerning !== 'none', caps: g.fontVariantCaps, color: kind === 'fill' ? g.fillStyle : g.strokeStyle, lw: g.lineWidth, join: g.lineJoin });
  // letters that read right to left are given as they stand from left to right (app-text-rtl.js draws each piece in one direction)
  const seen = t => { if (TGBidi.hasJoined(String(t))) bad = bad || 'joined script'; return g.direction === 'rtl' ? TGBidi.visual(String(t), 1) : t; };
  g.fillText = (t, x, y) => { ops.push(run('fill', seen(t), x, y)); };
  g.strokeText = (t, x, y) => { ops.push(run('stroke', seen(t), x, y)); };
  g.fillRect = (x, y, w, h) => { ops.push({ kind: 'rect', x, y, w, h, m: M(), alpha: g.globalAlpha, color: g.fillStyle }); };
  for (const k of ['fill', 'stroke', 'drawImage', 'putImageData', 'strokeRect', 'fillPath']) g[k] = () => { bad = bad || k; };
  try { paintLayer(g, l, true); } catch (e) { bad = 'error'; }
  if (ops.some(o => o.kind !== 'rect' && o.caps && o.caps !== 'normal')) bad = bad || 'small caps';
  if (ops.some(o => typeof o.color !== 'string')) bad = bad || 'a gradient';
  return { ops, bad };
}
function vtFace(e) {
  if (!vtFonts.has(e.css)) vtFonts.set(e.css, (async () => { try { const buf = await sysFaceBytes(e); return { font: opentype.parse(buf), v: e.v ? TGVecText.variable(new Uint8Array(buf)) : null }; } catch (err) { return null; } })());
  return vtFonts.get(e.css);
}
// a face as candidates: a variable one at the weight asked and, for an optical size axis, at the size drawn (the browser's
// automatic optical sizing) or at its default
function vtFaceCands(e, spec) {
  if (!e.v) return [vtFace(e).then(f => f && { font: f.font })];
  const at = opsz => vtFace(e).then(f => f && f.v && { font: f.font, vary: { v: f.v, c: f.v.norm({ wght: spec.weight, ...(opsz ? { opsz } : {}) }) } });
  return [at(spec.px), at(0)];
}
// the fonts a canvas font string may have been drawn with, most likely first (each a Promise of an opentype font or null)
function vtCandidates(fontStr) {
  const spec = TGVecText.parseFont(fontStr);
  if (!spec) return [];
  const out = [], gen = TGVecText.GENERIC[/Mac/i.test(navigator.platform) ? 'mac' : 'win'], fams = (typeof sysFonts === 'object' && sysFonts.fams) || new Map();
  for (const fam of spec.families) {
    if (fam === 'TG Own') { if (ownOtf) out.push(Promise.resolve({ font: ownOtf })); continue; }
    if (vtExtra.has(fam)) { out.push(Promise.resolve({ font: vtExtra.get(fam) })); continue; }
    let reg = null;
    for (const faces of fams.values()) { reg = faces.find(e => e.css === fam); if (reg) break; }
    if (reg) { out.push(...vtFaceCands(reg, spec)); continue; }
    const name = gen[fam] || fam, e = fams.has(name) ? sysFaceOf('sys:' + name, null, spec.weight, spec.italic) : null;
    if (e) out.push(...vtFaceCands(e, spec));
  }
  return out;
}
// the recorded runs as SVG paths in units, with these fonts (font string → opentype font)
function vtSvg(l, ops, fonts) {
  const parts = [], runs = [];          // (runs: the same, a path per letter, for textToPath)
  let missing = 0;
  for (const o of ops) {
    const op = o.alpha < 1 ? ` fill-opacity="${svgN(o.alpha)}"` : '';
    if (o.kind === 'rect') {
      const [a, b, c, d, e, f] = o.m, P = (x, y) => `${svgN(a * x + c * y + e)} ${svgN(b * x + d * y + f)}`, box = `M${P(o.x, o.y)}L${P(o.x + o.w, o.y)}L${P(o.x + o.w, o.y + o.h)}L${P(o.x, o.y + o.h)}Z`;
      parts.push(`<path d="${box}" fill="${svgEsc(o.color)}"${op}/>`);
      runs.push({ ds: [box], color: o.color, alpha: o.alpha, w: 0 });
      continue;
    }
    const face = fonts.get(o.font);
    if (!face) return { svg: null, why: 'no font file for ' + (TGVecText.parseFont(o.font) || { families: ['?'] }).families[0] };
    const r = TGVecText.runPath(face.font, { t: o.t, x: o.x, y: o.y, m: o.m, px: TGVecText.parseFont(o.font).px, ls: o.ls, ws: o.ws, kern: o.kern, alpha: o.base, vary: face.vary, pos: o.pos });
    missing += r.missing;
    if (!r.d) continue;
    runs.push({ ds: r.ds, color: o.color, alpha: o.alpha, w: o.kind === 'fill' ? 0 : o.lw * Math.sqrt(Math.abs(o.m[0] * o.m[3] - o.m[1] * o.m[2])), join: o.join });
    if (o.kind === 'fill') parts.push(`<path d="${r.d}" fill="${svgEsc(o.color)}"${op}/>`);
    else {
      const sw = o.lw * Math.sqrt(Math.abs(o.m[0] * o.m[3] - o.m[1] * o.m[2]));
      parts.push(`<path d="${r.d}" fill="none" stroke="${svgEsc(o.color)}" stroke-width="${svgN(sw)}" stroke-linejoin="${o.join}"${o.alpha < 1 ? ` stroke-opacity="${svgN(o.alpha)}"` : ''}/>`);
    }
  }
  if (missing) return { svg: null, why: `${missing} letter${missing > 1 ? 's' : ''} not in the font` };
  return { svg: `<g data-name="${svgEsc(l.name || 'Text')}"${svgBlend(l)}>\n${parts.join('\n')}\n</g>`, runs, why: '' };
}
// the outlines against the canvas's own drawing: the share of pixels where one has ink and the other not
function vtCheck(l, svg) {
  return vtDiff(l, ownBounds(l), g => paintLayer(g, l, true), g => {
    for (const m of svg.matchAll(/<path d="([^"]*)"([^>]*)\/>/g)) {
      const at = k2 => (new RegExp(k2 + '="([^"]*)"').exec(m[2]) || [])[1], p = new Path2D(m[1]);
      g.globalAlpha = +(at('fill-opacity') || at('stroke-opacity') || 1);
      if (at('stroke')) { g.lineWidth = +at('stroke-width'); g.lineJoin = at('stroke-linejoin') || 'miter'; g.strokeStyle = '#000'; g.stroke(p); }
      else { g.fillStyle = '#000'; g.fill(p, 'nonzero'); }
    }
  });
}
// the same share for any two paintings of the text l within the box b (units)
function vtDiff(l, b, paintA, paintB) {
  if (!b) return 1;
  const pad = (l.size || 1) * 0.6, x0 = b[0] - pad, y0 = b[1] - pad, w = b[2] - b[0] + 2 * pad, h = b[3] - b[1] + 2 * pad;
  const k = Math.min(Z100 * 8, 1400 / Math.max(w, h)), W = Math.max(1, Math.ceil(w * k)), H = Math.max(1, Math.ceil(h * k));
  const pic = paint => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); paint(g); return g.getImageData(0, 0, W, H).data; };
  const A = pic(paintA), B = pic(paintB);
  let top = 0;
  for (let i = 3; i < A.length; i += 4) if (A[i] > top) top = A[i];
  const cut = Math.max(1, top / 2), a = new Uint8Array(W * H), bb = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) { a[i] = A[4 * i + 3] >= cut; bb[i] = B[4 * i + 3] >= cut; }
  // (a pixel differs only when the other has no ink within one pixel of it: edges a hair apart, from the browser's own
  // rasteriser and anti-aliasing, are not a difference; a letter misplaced or a different glyph is)
  const near = (m, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && m[Y * W + X]) return true; } return false; };
  let diff = 0, any = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (a[i] || bb[i]) { any++; if ((a[i] && !near(bb, x, y)) || (bb[i] && !near(a, x, y))) diff++; } }
  return any ? diff / any : 0;
}
// each installed face these layers use, loaded first: until it is, the screen draws a stand-in and nothing would match
async function vtFacesReady(layers) {
  const faces = layers.filter(l => l.kind === 'text').flatMap(l => [l, ...(l.spans || []).map(s => ({ ...l, ...s }))]).filter(q => typeof isSysFont === 'function' && isSysFont(q.family)).map(q => sysFaceOf(q.family, q.style, q.weight, q.italic)).filter(Boolean);
  await Promise.all(faces.map(e => loadSysFace(e)));
}
// one text layer's outlines, trying the fonts it may be drawn with until one matches the screen. make(ops, fonts) gives
// { got, off } (off: how far from the screen, 0-1) or { why }. → { got } or { why }
async function vtTry(l, make, K) {
  const { ops, bad } = vtRecord(l, K);
  if (bad) return { why: bad };
  const strs = [...new Set(ops.filter(o => o.kind !== 'rect').map(o => o.font))], cands = new Map(strs.map(s => [s, vtCandidates(s)]));
  let last = 'no font file', best = 1;
  for (let tryN = 0; tryN < 6; tryN++) {
    const fonts = new Map();
    for (const s of strs) { const list = cands.get(s); fonts.set(s, list.length ? await list[Math.min(tryN, list.length - 1)] : null); }
    const r = make(ops, fonts);
    if (r.why) last = r.why;
    else if (r.off <= VT_TOLERANCE) return { got: r.got };
    else { best = Math.min(best, r.off); last = `differs from the screen by ${Math.max(1, Math.round(best * 100))} %`; }
    if (strs.every(s => cands.get(s).length <= tryN + 1)) break;
  }
  return { why: last };
}
// every text layer of these as outlines where they can be and match: Map(id → SVG), and why the others stay pictures
async function vtPrepare(layers) {
  const out = new Map(), why = [];
  await vtFacesReady(layers);
  for (const l of layers) {
    if (l.kind !== 'text' || !l.visible) continue;
    if (!vtEligible(l)) { why.push(`${l.name}: effects`); continue; }
    const r = await vtTry(l, (ops, fonts) => { const v = vtSvg(l, ops, fonts); return v.svg ? { got: v.svg, off: vtCheck(l, v.svg) } : { why: v.why }; });
    if (r.why) why.push(`${l.name}: ${r.why}`); else out.set(l.id, r.got);
  }
  return { vec: out, why };
}

// the PDF rows of an artboard's export menus
function pdfMenuRows(bd, prefix = '') {
  return [{ label: `${prefix}PDF${boardBleed(bd) ? ' with bleed' : ''}`, run: () => exportBoardPDF(bd) },
    { label: `${prefix}PDF with trim marks`, run: () => exportBoardPDF(bd, { marks: true }) }];
}
