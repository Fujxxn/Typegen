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
   Wraps addMediaFiles (app-media.js), so drops, File › Place and pasting all take these files.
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
  const made = [];
  for (const sh of r.shapes) {
    // (one shape's sub-paths are one part, `same`: counters such as an O's hole cut through, as in the file)
    const u = TGVec.fromUnits(sh.subs.map((sub, i) => ({ op: 'add', closed: sub.closed, ...(i ? { same: true } : {}), pts: sub.pts.map(P) })));
    if (!u) continue;
    const f = sh.fill && impColor(sh.fill), l = { id: layerId('V'), kind: 'vec', name: String(sh.name).slice(0, 40), visible: true, locked: false, opacity: +(sh.opacity * (f ? f.a * sh.fillOpacity : 1)).toFixed(4), ...u.box, vec: u.v, color: f ? f.hex : '#000000' };
    if (!f) l.paint = { kind: 'none' };
    if (sh.stroke) {
      const c = impColor(sh.stroke.color), w = sh.stroke.w * k;
      l.stroke = strokeClean({ on: true, w, color: c.hex, cap: sh.stroke.cap, join: sh.stroke.join, miter: sh.stroke.miter, opacity: c.a * sh.stroke.opacity, dash: sh.stroke.dash.map(d => d * k / w) });
    }
    made.push(l);
  }
  if (!made.length) return null;
  if (!designing()) setMode('design');
  checkpoint();
  for (const l of made) { insertLayer(l); selectLayer(l.id); }      // (each above the last: the file's order, bottom first)
  const g = { id: layerId('G'), name: name.slice(0, 40), visible: true, opacity: 1, open: false };
  groupList().push(g);
  for (const l of made) l.group = g.id;
  groupsTogether(); adoptLayers();
  selectGroup(g.id);
  moveToolFor(); renderLayers(); draw(); scheduleSave();
  return { g, n: made.length };
}
async function importSvgFile(f, at) {
  let r = null, why = '';
  try { r = TGSvgIn.read(await f.text()); } catch (e) { why = e.message; }
  if (r && r.unsupported.length) why = r.unsupported.join(', ');
  else if (r && r.shapes.length > SVG_MAX_SHAPES) why = r.shapes.length + ' parts';
  else if (r && !r.shapes.length) why = 'nothing drawn in it';
  const got = !why && impShapes(r, f.name.replace(/\.svgz?$/i, ''), at, 96);
  if (got) { toast(`Placed ${f.name} as ${got.n} vector shape${got.n > 1 ? 's' : ''} in a group (its parts are in Layers)`, 4000); return true; }
  const ok = await impPicture([new File([f], f.name, { type: 'image/svg+xml' })], at);
  if (ok) toast(`Placed ${f.name} as a picture${why ? ` (it has ${why}, which vector layers cannot hold)` : ''}`, 6000);
  return ok;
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
    at = at || [(cw / 2 - view.x) / view.z, (chh / 2 - view.y) / view.z];
    for (const f of svg) await importSvgFile(f, at);
    for (const f of pdf) await importPdfFile(f, at);
    if (rest.length) await impMediaFiles(rest, at);
    return true;
  };
  const inp = $('#mediaIn');
  if (inp && !/\.pdf/.test(inp.accept)) inp.accept += ',.pdf,application/pdf';
});
