/* Typegen app: SVG and PDF files dropped or placed (design mode).
   SVG: read by svgimport.js into shapes and placed as vector layers (kind 'vec', free paths) in one group named after the
   file, so a logo stays sharp in exports (PDF keeps vector layers vector) and each part can be recoloured or edited.
   An SVG with what vector layers cannot hold (gradients, text, embedded pictures, filters, masks, clip paths) or very many
   parts is placed as a picture instead (app-media.js), with the reason in the toast.
   PDF: each page (up to PDF_PAGES) read by pdf.js (pinned, jsDelivr, loaded on the first PDF; PDF_LIB) as SVG
   (SVGGraphics) and placed the same way; a page with text or pictures (or when pdf.js cannot be loaded) as a picture at
   PDF_IN_DPI instead. Pages side by side.
   Size: true size where it lands on a print artboard (an SVG pixel is 1/96 in, a PDF point 1/72 in, at the board's dpi,
   app-boards.js b.print); else as a picture is placed (a pixel a pixel at 100 %, shrunk to fit 70 % of the view).
   Text in an SVG becomes outlines from the installed font (impTexts: by PostScript or family name, letters placed as the
   browser places them, vectext.js); a font not installed: the file as a picture, the toast says which font.
   Paste: Illustrator's copy carries an SVG beside its bitmap that browsers never hand a page; the watcher reads it
   (autoupdate.py GET /clipboard) and Ctrl V places that instead of the bitmap (impClipSvg; SVG code pasted as text too).
   Wraps addMediaFiles (app-media.js), so drops, File › Place and pasting all take these files, and pasteFiles.
   Shares one scope with the other app files (see app.js). Check: node _test/regress/ui.js import-vector
*/
'use strict';

/* ---------------- SVG and PDF in ---------------- */
const SVG_MAX_SHAPES = 600;             // more parts than this: the file as one picture (a traced photo, say)
const PDF_PAGES = 12, PDF_IN_DPI = 300;
const PDF_LIB = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/';      // (3.x: the last with SVGGraphics)
const isSvgFile = f => /\.svgz?$/i.test(f.name) || f.type === 'image/svg+xml';
const isPdfFile = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
// a colour as #rrggbb (and its alpha), as a canvas reads it
const impG = document.createElement('canvas').getContext('2d');
function impColor(v) {
  impG.fillStyle = '#000000'; impG.fillStyle = String(v);
  const s = impG.fillStyle;
  if (s[0] === '#') return { hex: s, a: 1 };
  const m = /rgba?\(([^)]+)\)/.exec(s), p = m ? m[1].split(',').map(Number) : [0, 0, 0, 1];
  return { hex: '#' + p.slice(0, 3).map(x => Math.round(x).toString(16).padStart(2, '0')).join(''), a: p.length > 3 ? p[3] : 1 };
}
// units per one of the file's own units (SVG px or PDF pt) where it lands: true size on a print board, else 1 px a pixel
function impScale(at, perInch) {
  const bd = typeof boardAt === 'function' ? boardAt({ x: at[0], y: at[1] }) : null, pr = bd && boardPrint(bd);
  return pr ? { k: pr.dpi / perInch / Z100, fit: false } : { k: 1 / Z100, fit: true };
}
// shapes (TGSvgIn.read) → a group of vector layers centred on `at`. → the group, or null
function impShapes(r, name, at, perInch) {
  const [, , W, H] = r.view, s = impScale(at, perInch);
  let k = s.k;
  if (s.fit) k *= Math.min(1, 0.7 * cw / view.z / (W * k || 1), 0.7 * chh / view.z / (H * k || 1));
  const x0 = at[0] - W * k / 2, y0 = at[1] - H * k / 2, P = ([ix, iy, x, y, ox, oy]) => [x0 + ix * k, y0 + iy * k, x0 + x * k, y0 + y * k, x0 + ox * k, y0 + oy * k];
  const made = [], fades = new Map();
  // (vector layers fill even-odd: a nonzero path whose pieces overlap is joined into one outline first, its stroke, if it has
  // one, a shape of its own over it, as every piece's edge was stroked)
  const shapes = r.shapes.flatMap(sh => {
    if (sh.stroke && sh.fill && sh.fillOpacity * impColor(sh.fill).a < 1) return [{ ...sh, stroke: null }, { ...sh, fill: null }];      // (a layer's opacity is its stroke's too: a see-through fill is a layer of its own)
    const subs = sh.fill && sh.rule === 'nonzero' ? TGShapeBuild.nonzero(sh.subs) : sh.subs;
    return subs === sh.subs ? [sh] : sh.stroke ? [{ ...sh, subs, stroke: null }, { ...sh, fill: null }] : [{ ...sh, subs }];
  });
  for (const sh of shapes) {
    // (one shape's sub-paths are one part, `same`: counters such as an O's hole cut through, as in the file)
    const u = TGVec.fromUnits(sh.subs.map((sub, i) => ({ op: 'add', closed: sub.closed, ...(i && !sub.part ? { same: true } : {}), pts: sub.pts.map(P) })));      // (part: a glyph of a text, a part of its own)
    if (!u) continue;
    const f = sh.fill && impColor(sh.fill), l = { id: layerId('V'), kind: 'vec', name: String(sh.name).slice(0, 40), visible: true, locked: false, opacity: +(sh.opacity * (f ? f.a * sh.fillOpacity : 1)).toFixed(4), ...u.box, vec: u.v, color: f ? f.hex : '#000000' };
    if (!f) l.paint = { kind: 'none' };
    if (sh.stroke) {
      const c = impColor(sh.stroke.color), w = sh.stroke.w * k;
      l.stroke = strokeClean({ on: true, w, color: c.hex, cap: sh.stroke.cap, join: sh.stroke.join, miter: sh.stroke.miter, opacity: c.a * sh.stroke.opacity, dash: sh.stroke.dash.map(d => d * k / w) });
    }
    made.push(l);
    if (sh.fade) fades.set(l, sh.fade);
  }
  if (!made.length) return null;
  if (!designing()) setMode('design');
  checkpoint();
  for (const l of made) { insertLayer(l); selectLayer(l.id); }      // (each above the last: the file's order, bottom first)
  placeInSight(made);      // (app-pick.js)
  const g = { id: layerId('G'), name: name.slice(0, 40), visible: true, opacity: 1, open: false };
  groupList().push(g);
  for (const l of made) l.group = g.id;
  for (const [l, fs] of fades) for (const f of fs) {      // (parts faded as one in the file: a group in the group)
    if (!f.id) { f.id = layerId('G'); groupList().push({ id: f.id, name: 'Group', parent: l.group, visible: true, opacity: +f.opacity.toFixed(4), open: false }); }
    l.group = f.id;
  }
  groupsTogether(); adoptLayers();
  selectGroup(g.id);
  moveToolFor(); renderLayers(); draw(); scheduleSave();
  return { g, n: made.length };
}
/* ----- text in an SVG: outlines from the installed font ----- */
// a run's face: by PostScript name (Illustrator writes "Montserrat-Bold, Montserrat"), else by family; null: not installed
function impFace(q) {
  const fams = (typeof sysFonts === 'object' && sysFonts.fams) || new Map(), gen = TGVecText.GENERIC[/Mac/i.test(navigator.platform) ? 'mac' : 'win'];
  for (const name of q.families) {
    if (typeof vtExtra !== 'undefined' && vtExtra.has(name)) return { css: name, extra: vtExtra.get(name) };      // (a font given directly: the UI scenes)
    for (const faces of fams.values()) { const e = faces.find(f => f.p === name); if (e) return e; }
    const n2 = gen[name] || name;
    if (fams.has(n2)) return sysFaceOf('sys:' + n2, null, q.weight, q.italic);
  }
  return null;
}
const impMeasure = document.createElement('canvas').getContext('2d');
// every text shape of r becomes path shapes (one per run of one colour), letters as the browser places them in that font.
// → '' when done, else why not (a font not installed, letters it lacks)
async function impTexts(r) {
  if (!r.shapes.some(sh => sh.kind === 'text')) return '';
  if (typeof sysFonts === 'object' && sysFonts.src === '' && typeof pollFonts === 'function') { sysFonts.wait = 0; await pollFonts(true); }      // (the font list, if not read yet)
  const out = [];
  for (const sh of r.shapes) {
    if (sh.kind !== 'text') { out.push(sh); continue; }
    let pen = 0, penY = 0, cur = null;
    for (const q of sh.runs) {
      const e = impFace(q);
      if (!e) return `the font ${q.families[0]}, not installed here`;
      if (!e.extra) await loadSysFace(e);
      const face = e.extra ? { font: e.extra } : await vtFace(e);
      if (!face) return `the font ${q.families[0]}, unreadable`;
      if (q.x != null) pen = q.x;
      if (q.y != null) penY = q.y;
      pen += q.dx; penY += q.dy;
      const g = impMeasure;
      g.font = `${q.italic && !e.i ? 'italic ' : ''}${e.v ? q.weight : 'normal'} ${q.size}px "${e.css}"`;
      g.letterSpacing = q.ls + 'px'; g.wordSpacing = q.ws + 'px'; g.fontKerning = 'normal';
      const pos = [], one = new Map();
      let pre = '';
      for (const ch of Array.from(q.t)) { pre += ch; if (!one.has(ch)) one.set(ch, g.measureText(ch).width); pos.push(g.measureText(pre).width - one.get(ch)); }
      const w = g.measureText(q.t).width, x0 = q.anchor === 'middle' ? pen - w / 2 : q.anchor === 'end' ? pen - w : pen;
      const rp = TGVecText.runPath(face.font, { t: q.t, x: x0, y: penY, m: sh.m, px: q.size, pos, ls: q.ls, ws: q.ws, alpha: 0, vary: face.v ? { v: face.v, c: face.v.norm({ wght: q.weight }) } : null });
      if (rp.missing) return `${rp.missing} letter${rp.missing > 1 ? 's' : ''} not in ${q.families[0]}`;
      pen += w;
      if (!q.fill) continue;
      if (!cur || cur.fill !== q.fill || cur.fillOpacity !== q.fillOpacity) { cur = { subs: [], rule: 'nonzero', fill: q.fill, fillOpacity: q.fillOpacity, opacity: sh.opacity, stroke: null, name: sh.name }; out.push(cur); }
      for (const d of rp.ds) TGSvgIn.pathSubs(d).forEach((sub, k) => { if (!k) sub.part = true; cur.subs.push(sub); });
    }
  }
  r.shapes = out.filter(sh => sh.subs && sh.subs.length);
  return '';
}

// SVG markup (a file's or the clipboard's) placed: vector layers, else a picture with the reason. name: for the group
async function importSvgText(text, name, at) {
  let r = null, why = '';
  try { r = TGSvgIn.read(text); } catch (e) { why = e.message; }
  if (r && r.unsupported.length) why = r.unsupported.join(', ');
  else if (r) why = await impTexts(r);
  if (!why && r && r.shapes.length > SVG_MAX_SHAPES) why = r.shapes.length + ' parts';
  else if (!why && r && !r.shapes.length) why = 'nothing drawn in it';
  if (!designing()) { setMode('design'); at = null; }
  at = at || viewMid();
  const got = !why && impShapes(r, name, at, 96);
  if (got) { toast(`Placed ${name} as ${got.n} vector shape${got.n > 1 ? 's' : ''} in a group (its parts are in Layers)`, 4000); return true; }
  const had = font.design.layers.length, ok = await impPicture([new File([text], name + '.svg', { type: 'image/svg+xml' })], at);
  if (ok && font.design.layers.length > had) toast(`Placed ${name} as a picture${why ? ` (${/^the font/.test(why) ? 'it uses ' : 'it has '}${why}${/^the font/.test(why) ? '' : ', which vector layers cannot hold'})` : ''}`, 6000);
  return ok;
}
const importSvgFile = async (f, at) => {
  const zip = new Uint8Array(await f.slice(0, 2).arrayBuffer());      // (.svgz: gzip)
  if (zip[0] === 0x1f && zip[1] === 0x8b) try { f = new File([await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).blob()], f.name, { type: f.type }); } catch (e) { /* damaged: said as any other */ }
  return importSvgText(await f.text(), f.name.replace(/\.svgz?$/i, ''), at);
};

/* ----- paste: a vector copy before its bitmap ----- */
// Illustrator (and Inkscape, Affinity…) put an SVG on the clipboard beside a bitmap, under a name browsers never pass on:
// the watcher reads it (autoupdate.py GET /clipboard). SVG markup pasted as text (Figma's Copy as SVG) is taken as it is.
let impPasteText = '';
document.addEventListener('paste', e => { impPasteText = (e.clipboardData && e.clipboardData.getData('text/plain')) || ''; }, true);
const looksSvg = t => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(t);
async function impClipSvg() {
  const t = impPasteText;
  impPasteText = '';
  if (looksSvg(t)) return t;
  if (typeof FONT_BASE !== 'string' || !FONT_BASE) return null;
  try {
    const r = await Promise.race([fontFetch('/clipboard'), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 1200))]);
    const j = r.ok ? await r.json() : null;
    return j && typeof j.svg === 'string' && looksSvg(j.svg) ? j.svg : null;
  } catch (e) { return null; }
}
const impPicture = (files, at) => impMediaFiles(files, at);

/* ----- PDF: pdf.js, loaded on the first PDF ----- */
let pdfjsP = null;
function pdfjs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  return pdfjsP || (pdfjsP = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = PDF_LIB + 'pdf.min.js';
    s.onload = () => { if (!window.pdfjsLib) return no(new Error('pdf.js did not load')); window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_LIB + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
    s.onerror = () => { pdfjsP = null; no(new Error('pdf.js could not be loaded (no internet?)')); };
    document.head.append(s);
  }));
}
async function importPdfFile(f, at) {
  let lib;
  try { lib = await pdfjs(); } catch (e) { toast(`Can’t open ${f.name}: ${e.message}`, 6000); return true; }
  const slow = setTimeout(() => toast('Reading ' + f.name + '…', 8000), 300);
  let doc;
  try { doc = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise; }
  catch (e) { clearTimeout(slow); toast(`Can’t open ${f.name}: ${e && e.message || e}`, 6000); return true; }
  const n = Math.min(doc.numPages, PDF_PAGES), base = f.name.replace(/\.pdf$/i, ''), said = [];
  let x = at[0];
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i), vp = page.getViewport({ scale: 1 }), s = impScale([x, at[1]], 72), wUnits = vp.width * s.k;
    const pAt = [n > 1 ? x + wUnits / 2 : x, at[1]], name = base + (n > 1 ? ' p' + i : '');
    let why = '';
    try {
      const svgEl = await new lib.SVGGraphics(page.commonObjs, page.objs).getSVG(await page.getOperatorList(), vp);
      const r = TGSvgIn.read(new XMLSerializer().serializeToString(svgEl));
      why = r.unsupported.length ? r.unsupported.join(', ') : r.shapes.length > SVG_MAX_SHAPES ? r.shapes.length + ' parts' : !r.shapes.length ? 'nothing drawn' : '';
      if (!why) { r.view = [0, 0, vp.width, vp.height]; const got = impShapes(r, name, pAt, 72); if (got) { said.push(`page ${i}: ${got.n} vector shapes`); x += wUnits * 1.1; continue; } }
    } catch (e) { why = 'pdf.js could not read it as vector'; }
    // the page as a picture at PDF_IN_DPI, sized to the page
    const sc = Math.min(PDF_IN_DPI / 72, Math.sqrt(64e6 / (vp.width * vp.height))), v2 = page.getViewport({ scale: sc });
    const c = document.createElement('canvas'); c.width = Math.ceil(v2.width); c.height = Math.ceil(v2.height);
    const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: v2 }).promise;
    const blob = await new Promise(r2 => c.toBlob(r2, 'image/png'));
    const before = new Set(font.design.layers.map(l => l.id));
    if (await impPicture([new File([blob], name + '.png', { type: 'image/png' })], pAt)) {
      const l = font.design.layers.find(q => !before.has(q.id) && q.kind === 'media');
      if (l && !s.fit) { const w = vp.width * s.k, h = vp.height * s.k; Object.assign(l, { x: pAt[0] - w / 2, y: pAt[1] - h / 2, w, h }); adoptLayers(); draw(); scheduleSave(); }      // (true size on a print board)
      said.push(`page ${i}: a picture${why ? ' (' + why + ')' : ''}`);
    }
    x += wUnits * 1.1;
  }
  clearTimeout(slow);
  doc.destroy();
  toast(`Placed ${f.name}: ${said.join('; ')}${doc.numPages > n ? ` (first ${n} of ${doc.numPages} pages)` : ''}`, 7000);
  return true;
}

// addMediaFiles (app-media.js) takes SVG and PDF files here first (drops, File › Place, paste)
let impMediaFiles = null;
document.addEventListener('DOMContentLoaded', () => {
  impMediaFiles = addMediaFiles;
  addMediaFiles = async function (files, at) {
    files = [...files];
    const svg = files.filter(isSvgFile), pdf = files.filter(isPdfFile), rest = files.filter(f => !svg.includes(f) && !pdf.includes(f));
    if (!svg.length && !pdf.length) return impMediaFiles(files, at);
    if (!designing()) { setMode('design'); at = null; }
    at = at || viewMid();
    for (const f of svg) await importSvgFile(f, at);
    for (const f of pdf) await importPdfFile(f, at);
    if (rest.length) await impMediaFiles(rest, at);
    return true;
  };
  // Ctrl V and Edit › Paste: the clipboard's vector copy first (app-media.js pasteFiles gets the pictures)
  const pf = pasteFiles;
  pasteFiles = async function (files) { const svg = await impClipSvg(); if (svg) return importSvgText(svg, 'Pasted', null); return pf.apply(this, arguments); };
  const inp = $('#mediaIn');
  if (inp && !/\.pdf/.test(inp.accept)) inp.accept += ',.pdf,application/pdf';
});
