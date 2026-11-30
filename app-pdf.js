/* Typegen app: PDF export for print (design mode, an artboard at a time).
   The board is exported as SVG first (app-svg.js svgDesignBody, `flat`: what needs a filter or a gradient goes in as a
   picture) and that SVG is written as PDF by pdfwrite.js (TGPdf): drawings, vector shapes and live shapes stay vector;
   text, pictures and layers with styles are pictures at PDF_DPI (as Adobe's Press Quality keeps them: 300 ppi, not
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

// a picture (a data URL) as raw RGB (or CMYK through cm.image) and alpha for the PDF
async function pdfPixels(href, cm) {
  const img = new Image();
  img.src = href;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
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

// o: { trim: cut at the board's edge (no bleed), marks: trim marks outside the bleed }
async function exportBoardPDF(bd, o = {}) {
  if (typeof CompressionStream !== 'function') return toast('This browser cannot write PDF files');
  if (await mediaAllReady() < 0) return toast('Not exported: some pictures are still loading, try again in a moment');
  const pr = boardPrint(bd), dpi = pr ? pr.dpi : 72, ptPerUnit = Z100 / dpi * 72;
  const e = o.trim ? 0 : boardBleed(bd), r = boardCut(bd, o.trim), area = [r[0], r[1], r[0] + r[2], r[1] + r[3]], defs = [];
  toast('Writing PDF…');
  const { body, lost } = svgDesignBody(area, bd.id, defs, { flat: true, ppu: Z100 * PDF_DPI / dpi });
  const svg = svgDoc(r[0], r[1], r[2], r[3], body, defs, '#ffffff');
  try {
    const cm = typeof colorPdf === 'function' ? await colorPdf() : null;      // (CMYK: app-color.js; null: RGB)
    const page = TGPdf.pageFromSvg(svg, { ptPerUnit, bleed: e, marks: !!o.marks, ink: cm && cm.ink });
    page.images = await Promise.all(page.images.map(h => pdfPixels(h, cm)));
    const bytes = await TGPdf.build({ title: (font.name.trim() || 'Typegen') + ' – ' + bd.name, cmyk: cm && { icc: cm.icc, name: cm.name }, pages: [page] }, pdfDeflate);
    const name = boardFileName(bd, o.trim) + (o.marks ? '-marks' : '') + '.pdf';
    download(bytes, name, 'application/pdf');
    const size = pr && pr.unit !== 'px' ? boardPhys(bd).split(' · ')[0] : `${boardPx(bd).join(' × ')} pt`;
    toast(`Exported ${size}${e ? ' with bleed' : ''}${o.marks ? ' and trim marks' : ''}, ${cm ? 'CMYK ' + cm.name : 'RGB'}, to ${name}` + svgLostNote(lost));
  } catch (err) { toast('Could not write the PDF: ' + (err && err.message || err)); }
}
// the PDF rows of an artboard's export menus
function pdfMenuRows(bd, prefix = '') {
  return [{ label: `${prefix}PDF${boardBleed(bd) ? ' with bleed' : ''}`, run: () => exportBoardPDF(bd) },
    { label: `${prefix}PDF with trim marks`, run: () => exportBoardPDF(bd, { marks: true }) }];
}
