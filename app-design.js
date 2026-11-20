/* Typegen app: design mode: one endless canvas to draw on with every brush and tool, no glyph frame.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- design mode ---------------- */
// font.design is one drawing like a glyph (cells, strokes, paths) with no frame, no metrics guides and no edges: pan
// and zoom anywhere and draw. While this mode is on G() is font.design, so every brush and tool works on it unchanged;
// the pixel tools (pencil, rectangle, fill) belong to the font and are swapped for the brush, as in lettering mode.
// designing() and newDesign() live in app.js (G() and newFont() need them while the app files load).

let designCache = null;                 // { cs, p }: the canvas's contours and their Path2D, dropped on every change
function designPath() {
  if (!designCache) {
    // (a contour with a NaN in it is dropped, as in gpath: one bad number blanks every outline after it)
    const cs = buildContours(font.design).filter(c => c.every(s => s.every((v, i) => i === 0 || Number.isFinite(v))));
    designCache = { cs, p: new Path2D(toD(cs)) };
  }
  return designCache;
}
function designChanged(save = true) {
  designCache = null;
  if (drag) { if (save) saveDirty = true; drawSoon(); return; }     // mid-drag: paint at the next frame, save when the pen lifts
  draw();
  if (save) scheduleSave();
}

// Fit: the whole drawing in view; an empty canvas puts its origin in the middle at 100%.
function fitDesign() {
  const b = inkBox(), ins = insets(), aw = cw - ins.l - ins.r, ah = chh - ins.t - ins.b;
  view.user = false;
  if (!b) {
    view.z = Z100;
    view.x = Math.round(ins.l + aw / 2); view.y = Math.round(ins.t + ah / 2);
  } else {
    const w = Math.max(b[2] - b[0], 1), h = Math.max(b[3] - b[1], 1);
    view.z = clamp(Math.min((aw - 160) / w, (ah - 160) / h), 3, 70);
    view.x = Math.round(ins.l + aw / 2 - (b[0] + b[2]) / 2 * view.z);
    view.y = Math.round(ins.t + ah / 2 - (b[1] + b[3]) / 2 * view.z);
  }
  syncZoom();
}

/* ----- the endless background: paper, a grid that keeps its spacing on screen at any zoom, the origin ----- */
// Painted into bgCvs (app-canvas.js) when the view changes, like the font frame's background.
function paintDesignBackground() {
  const z = view.z, key = ['design', cv.width, cv.height, dpr, cw, chh, view.x, view.y, z, ui.showGrid].join('|');
  if (key !== bgKey) {
    bgKey = key; bgTrace = ui.traceImg;
    if (bgCvs.width !== cv.width || bgCvs.height !== cv.height) { bgCvs.width = cv.width; bgCvs.height = cv.height; }
    const c = bgCtx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, bgCvs.width, bgCvs.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#fff';
    c.fillRect(0, 0, cw, chh);
    if (ui.showGrid) {
      // minor lines: 1 unit, doubled or halved to stay 10-40 px apart; every 8th is a major line
      let step = 1;
      while (step * z < 10) step *= 2;
      while (step > 1 / 16 && step * z >= 40) step /= 2;
      const lines = (every, color) => {
        const s = step * every, x0 = Math.floor(-view.x / z / s) * s, y0 = Math.floor(-view.y / z / s) * s;
        c.beginPath();
        for (let u = x0; view.x + u * z <= cw; u += s) { const x = Math.round(view.x + u * z) + 0.5; c.moveTo(x, 0); c.lineTo(x, chh); }
        for (let u = y0; view.y + u * z <= chh; u += s) { const y = Math.round(view.y + u * z) + 0.5; c.moveTo(0, y); c.lineTo(cw, y); }
        c.strokeStyle = color;
        c.lineWidth = 1;
        c.stroke();
      };
      lines(1, '#f0f0f0');
      lines(8, '#e0e0e0');
    }
    // the origin: where a new canvas starts
    const ox = Math.round(view.x) + 0.5, oy = Math.round(view.y) + 0.5;
    c.beginPath();
    c.moveTo(ox - 8, oy); c.lineTo(ox + 8, oy); c.moveTo(ox, oy - 8); c.lineTo(ox, oy + 8);
    c.strokeStyle = 'rgba(13,153,255,0.5)';
    c.stroke();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (bgCvs.width && bgCvs.height) ctx.drawImage(bgCvs, 0, 0);      // (a canvas of no size yet, at boot in a hidden window, cannot be copied)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.font = '11px Inter, "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
}

/* ----- right-click menu, clearing, PNG export ----- */
// File > New design canvas: an empty canvas in design mode; the font and the lettering piece are kept (undo brings it back)
function newDesignCanvas() {
  if (!isEmpty(font.design) && !confirm('Start a new design canvas? The current drawing goes (Undo brings it back).')) return;
  checkpoint();
  font.design = newDesign(); designCache = null;
  if (!designing()) setMode('design');
  fitView(); draw(); scheduleSave();
}

function designMenu(e) {
  const empty = isEmpty(font.design);
  openPop([
    { label: 'Copy drawing', kbd: 'Ctrl C', disabled: empty, run: () => runAct('copy') },
    { label: 'Paste glyph here', kbd: 'Ctrl V', disabled: !clipboard, run: () => runAct('paste') },
    'sep',
    { label: 'Zoom to drawing', kbd: 'Shift 2', disabled: empty, run: zoomToInk },
    { label: 'Zoom to 100%', kbd: 'Shift 0', run: () => zoomToPct(100) },
    'sep',
    { label: 'Export PNG at 2×', disabled: empty, run: () => exportDesignPNG(2) },
    { label: 'Clear canvas', kbd: 'Del', disabled: empty, run: () => runAct('clear') },
  ], e.clientX, e.clientY);
}

// The ink only, on a transparent background, cropped to the drawing with a small margin. scale 1 = 100% zoom.
function exportDesignPNG(scale) {
  const b = inkBox();
  if (!b) return toast('Draw something before exporting');
  const pad = 1, w = b[2] - b[0] + pad * 2, h = b[3] - b[1] + pad * 2;
  let ppu = Z100 * scale;
  const maxPx = 16e6;
  if (w * h * ppu * ppu > maxPx) ppu = Math.sqrt(maxPx / (w * h));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.ceil(w * ppu)); out.height = Math.max(1, Math.ceil(h * ppu));
  const g = out.getContext('2d');
  g.setTransform(ppu, 0, 0, ppu, (pad - b[0]) * ppu, (pad - b[1]) * ppu);
  g.fillStyle = '#111';
  g.fill(designPath().p, 'nonzero');
  const got = ppu / Z100;
  out.toBlob(blob => {
    download(blob, fileBase() + '.png', 'image/png');
    toast(got < scale - 0.01 ? `Exported at ${got.toFixed(1)}× to stay within size limits` : `Exported ${out.width} × ${out.height} px to ${fileBase()}.png`);
  }, 'image/png');
}
