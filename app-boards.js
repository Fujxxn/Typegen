/* Typegen app: artboards in design mode: white frames on the endless canvas, each a fixed size in pixels.
   Shares one scope with the other app files (classic scripts, loaded in order by index.html; see app.js).
   font.design.boards = [{ id, name, x, y, w, h, locked }] in canvas units (1 unit = Z100 px at 100%), drawn behind
   every layer: app-design.js paintDesignBackground calls boardsBackground, drawDesignOverlay calls drawBoardsOverlay.
   The Artboard tool (Shift V): drag on empty canvas to draw one, click to place one at the size in the options bar, drag a
   board's body or name to move it, its handles to resize it (Shift: keep its shape). With the Move tool a board's
   name moves it. A locked board keeps its size (it can still be moved).
   The canvas round the boards looks as it always does: a board stands out by itself (white sheet, soft shadow, its
   name and size above it, a blue outline on hover), not by changing the canvas, unless Focus artboards (its button, or the View menu)
   turns the canvas round them into a flat dark pasteboard (boardFocusMask, screen only).
   A board owns the layers on it: layer.board = its id. A layer belongs to the board under the middle of its bounds
   (adoptLayers, after every change); a stroke started on a board goes onto a drawing layer of that board (inkForBoard).
   Owned layers move with the board, are cut at its edge (board.clip, on unless false), and sit under its row in the
   Layers panel; exporting a board draws its own layers only.
   Duplicate (Ctrl D), copy / paste (Ctrl C / Ctrl V) and Alt-drag a board: it and every layer on it, beside the original
   (boardSnap, boardPlace).
   Print (b.print, the bar's printer button or a print preset): units, resolution, bleed and safe zone, as Photoshop's New
   Document and Illustrator's artboards: the board is the trim, the bleed runs outside it (drawn, clipped, exported), the safe
   zone inside it (dashed); PNG / JPEG exports say their dpi, SVG its size on paper (printmeta.js).
*/
'use strict';

/* ---------------- artboards ---------------- */
let boardSel = null;                    // id of the selected artboard, or null
const BOARD_PRESETS = [
  [1080, 1080, 'Square'], [1080, 1350, 'Portrait 4:5'], [1080, 1920, 'Story 9:16'], [1920, 1080, 'HD'], [3840, 2160, '4K'],
  [1200, 630, 'Banner'], [512, 512, 'Icon'],
  // print, after Illustrator's Print presets (its PresetDocumentProfileDataV7.json: sizes, 300 ppi for raster effects) and
  // Photoshop's paper sizes (Default New Doc Sizes.json, Resolution "print" = 300): a size in the unit, made pixels at that dpi.
  // Illustrator starts every one with no bleed; a business card gets a printer's usual 1/8 in or 3 mm, as cards are cut.
  [0, 0, 'Business Card 3.5 × 2 in', { unit: 'in', dpi: 300, bleed: 0.125, safe: 0.125, size: [3.5, 2] }],
  [0, 0, 'Business Card 85 × 55 mm', { unit: 'mm', dpi: 300, bleed: 3, safe: 3, size: [85, 55] }],
  [0, 0, 'Business Card 90 × 50 mm', { unit: 'mm', dpi: 300, bleed: 3, safe: 3, size: [90, 50] }],
  [0, 0, 'Letter', { unit: 'in', dpi: 300, bleed: 0, safe: 0, size: [8.5, 11] }],
  [0, 0, 'Legal', { unit: 'in', dpi: 300, bleed: 0, safe: 0, size: [8.5, 14] }],
  [0, 0, 'Tabloid', { unit: 'in', dpi: 300, bleed: 0, safe: 0, size: [11, 17] }],
  [0, 0, 'A3', { unit: 'mm', dpi: 300, bleed: 0, safe: 0, size: [297, 420] }],
  [0, 0, 'A4', { unit: 'mm', dpi: 300, bleed: 0, safe: 0, size: [210, 297] }],
  [0, 0, 'A5', { unit: 'mm', dpi: 300, bleed: 0, safe: 0, size: [148, 210] }],
  [0, 0, 'A6', { unit: 'mm', dpi: 300, bleed: 0, safe: 0, size: [105, 148] }],
  [0, 0, 'DL', { unit: 'mm', dpi: 300, bleed: 0, safe: 0, size: [110, 220] }],
].map(p => p[3] ? [Math.round(TGPrintMeta.toPx(p[3].size[0], p[3].unit, p[3].dpi)), Math.round(TGPrintMeta.toPx(p[3].size[1], p[3].unit, p[3].dpi)), p[2], p[3]] : p);
/* ----- print: b.print = { unit: 'px' | 'mm' | 'in', dpi, bleed, safe } (bleed and safe in the unit; printmeta.js). The board is
   the trim: the bleed runs outside it (drawn, clipped and exported with it), the safe zone inside it (a dashed line, screen only).
   Without b.print a board is pixels only, as before. ----- */
const boardPrint = b => (b && b.print) || null;
const printUnitPx = pr => TGPrintMeta.unitPx(pr.unit, pr.dpi);
const boardBleed = b => { const pr = boardPrint(b); return pr ? pr.bleed * printUnitPx(pr) / Z100 : 0; };      // in canvas units
const boardSafe = b => { const pr = boardPrint(b); return pr ? pr.safe * printUnitPx(pr) / Z100 : 0; };
// what is drawn, clipped and exported for a board: [x, y, w, h] in units, the bleed round it (trim: the board alone)
function boardCut(b, trim) { const e = trim ? 0 : boardBleed(b); return [b.x - e, b.y - e, b.w + 2 * e, b.h + 2 * e]; }
// the pixel size of an export of the board
function boardOutPx(b, trim, scale = 1) { const r = boardCut(b, trim); return [Math.max(1, Math.round(r[2] * Z100 * scale)), Math.max(1, Math.round(r[3] * Z100 * scale))]; }
// its size as printed, e.g. "85 × 55 mm · 300 dpi"; '' for a board in pixels
function boardPhys(b) {
  const pr = boardPrint(b);
  if (!pr || pr.unit === 'px') return pr ? `${pr.dpi} dpi` : '';
  const f = v => TGPrintMeta.fmt(TGPrintMeta.fromPx(v * Z100, pr.unit, pr.dpi), pr.unit === 'in' ? 3 : 2);
  return `${f(b.w)} × ${f(b.h)} ${pr.unit} · ${pr.dpi} dpi`;
}
// colour labels, as Photoshop's, in light pastel shades; shown only on the board's row in the Layers panel.
// b.color is the key, none: no label
const BOARD_COLORS = [['red', 'Red', '#f4a7a3'], ['orange', 'Orange', '#f7c6a0'], ['yellow', 'Yellow', '#f3e3a1'], ['green', 'Green', '#b6deb0'],
  ['blue', 'Blue', '#a9cbf0'], ['violet', 'Violet', '#cbb8ee'], ['grey', 'Grey', '#cfcfcf']];
const boardColor = b => (b && BOARD_COLORS.find(c => c[0] === b.color) || [])[2] || null;
// withBoard: the board's own rows first (duplicate, copy, paste: a Layers row's right-click); the bar's swatch: colours only
function boardColorMenu(b, x, y, withBoard = true) {
  const sw = hex => `<svg viewBox="0 0 16 16"><rect x="3" y="3" width="10" height="10" rx="2.5" fill="${hex}"/></svg>`;
  openPop([
    ...(withBoard ? [...boardMenuRows(b), 'sep'] : []),
    { label: 'No colour', checked: !boardColor(b), run: () => setBoard(b, { color: null }) },
    ...BOARD_COLORS.map(([k, name, hex]) => ({ svg: sw(hex), label: name + (b.color === k ? '  ✓' : ''), run: () => setBoard(b, { color: k }) })),
  ], x, y);
}
const BOARD_UI_KEY = 'typegen.board.v1';
let boardNext = [1080, 1080];           // the size a click with the Artboard tool places
let boardNextPrint = null;              // and its print setting (a preset's), or null
try { const o = JSON.parse(localStorage.getItem(BOARD_UI_KEY)); if (o && o.w > 0 && o.h > 0) { boardNext = [o.w, o.h]; boardNextPrint = TGPrintMeta.clean(o.print); } } catch (e) { /* storage off */ }
const boardList = () => font.design.boards || (font.design.boards = []);
const boardById = id => boardList().find(b => b.id === id) || null;
const selBoard = () => (designing() && boardSel && boardById(boardSel)) || null;
const snapPx = v => Math.round(v * Z100) / Z100;
const boardPx = b => [Math.round(b.w * Z100), Math.round(b.h * Z100)];
function clearBoardSel() { if (boardSel) { boardSel = null; syncBoardBar(); layersSoon(); } }
function selectBoard(id) { boardSel = id; if (id && designSel) designSel = null; layersSoon(); syncBoardBar(); draw(); }
function boardName() {
  const names = new Set(boardList().map(b => b.name));
  let n = boardList().length + 1;
  while (names.has('Artboard ' + n)) n++;
  return 'Artboard ' + n;
}
// the board's rectangle on screen (CSS px), rounded so its edges fall on whole pixels
function boardScreen(b) {
  const x0 = Math.round(view.x + b.x * view.z), y0 = Math.round(view.y + b.y * view.z);
  return [x0, y0, Math.round(view.x + (b.x + b.w) * view.z) - x0, Math.round(view.y + (b.y + b.h) * view.z) - y0];
}
// the same with its bleed round it (inset: a rectangle that far inside the board instead, for the safe zone)
function boardScreenOut(b, by) {
  const x0 = Math.round(view.x + (b.x - by) * view.z), y0 = Math.round(view.y + (b.y - by) * view.z);
  return [x0, y0, Math.round(view.x + (b.x + b.w + by) * view.z) - x0, Math.round(view.y + (b.y + b.h + by) * view.z) - y0];
}

/* ----- background: the canvas and its grid as always; each board a white sheet with a soft shadow on top ----- */
// a board's sheet: white, or nothing on a canvas with a transparent background (a logo's PNG or SVG with no ground; a board
// with a print size is paper all the same)
const boardSheet = b => (font.design.bg === 'transparent' && !boardPrint(b) ? null : '#ffffff');
function boardsBackground(c, dark) {
  if (boardFocusOn()) { c.fillStyle = pasteboardGrey(); c.fillRect(0, 0, cw, chh); }      // focus: a flat pasteboard, no grid
  else if (ui.showGrid) designGrid(c, dark);
  for (const b of boardList()) {
    const [x, y, w, h] = boardScreen(b), e = boardBleed(b), [ox, oy, ow, oh] = e ? boardScreenOut(b, e) : [x, y, w, h];
    if (ox > cw || oy > chh || ox + ow < 0 || oy + oh < 0) continue;
    c.save();
    c.shadowColor = dark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.16)'; c.shadowBlur = 14; c.shadowOffsetY = 2;
    c.fillStyle = '#ffffff';
    c.fillRect(ox, oy, ow, oh);      // (the bleed is paper too: what runs into it is printed and cut off)
    c.restore();
    if (!boardSheet(b)) { c.save(); c.beginPath(); c.rect(ox, oy, ow, oh); c.clip(); designChecker(c); c.restore(); }
    if (e) { c.fillStyle = 'rgba(0,0,0,0.045)'; c.beginPath(); c.rect(ox, oy, ow, oh); c.rect(x, y, w, h); c.fill('evenodd'); }      // the bleed band, a shade darker
    if (ui.showGrid && ui.frameGrid) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); designGrid(c, false); c.restore(); }
    c.strokeStyle = 'rgba(0,0,0,0.08)'; c.lineWidth = 1;      // a hairline: a white sheet still shows on a white canvas
    c.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  }
}

/* ----- focus mode (the Focus artboards button by the grid button, on the options bar while a board is selected, or View › Focus artboards): the canvas round the boards
   is a flat dark pasteboard, as in Photoshop and Figma; whatever reaches past a board is dimmed under it. Screen only: exports never draw it. ----- */
const boardFocusOn = () => (!!ui.boardFocus || !!ui.trimPreview) && designing() && boardList().length > 0;
const pasteboardGrey = () => getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim() || '#1e1e1e';      // the app's own dark canvas colour, on a light or dark design
const focusCvs = document.createElement('canvas');
let focusKey = '';
// over the layers, under the overlays: the grey (85%) everywhere but the boards (overlapping boards stay clear)
function boardFocusMask() {
  if (!boardFocusOn()) return;
  const dark = isDarkBg(), trim = !!ui.trimPreview, key = [cv.width, cv.height, dpr, view.x, view.y, view.z, dark, trim, JSON.stringify(boardList())].join('|');
  if (key !== focusKey) {
    focusKey = key;
    if (focusCvs.width !== cv.width || focusCvs.height !== cv.height) { focusCvs.width = cv.width; focusCvs.height = cv.height; }
    const g = focusCvs.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, focusCvs.width, focusCvs.height);
    g.globalAlpha = trim ? 1 : 0.85; g.fillStyle = pasteboardGrey(); g.fillRect(0, 0, focusCvs.width, focusCvs.height);
    g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const b of boardList()) { const [x, y, w, h] = trim ? boardScreen(b) : boardScreenOut(b, boardBleed(b)); g.fillRect(x, y, w, h); }      // (Trim preview: only what is left once cut)
    g.globalCompositeOperation = 'source-over';
  }
  if (!focusCvs.width || !focusCvs.height) return;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(focusCvs, 0, 0); ctx.restore();
}
function toggleBoardFocus() {
  setDesignUI({ boardFocus: !ui.boardFocus });
  syncDesignBar(); syncBoardBar();
  if (!boardList().length) toast(ui.boardFocus ? 'Focus artboards on (shows once there is an artboard)' : 'Focus artboards off');
}

/* ----- what prints, what is cut off, what is at risk (print boards; over the layers, under the handles) ----- */
// The bleed band is hatched red and named: it prints, then the knife cuts it off. The trim (the board's edge, where it is
// cut) is a solid line with crop-mark ticks outside the bleed. The safe zone is dashed and named. A layer that reaches past
// the safe line but stops before the edge may be cut into (orange); one that reaches the edge but stops short of the bleed
// leaves a white sliver when the cut wanders (red). View › Trim preview shows only what is left after cutting.
const PM_RED = 'rgba(232,48,40,', PM_SAFE = 'rgba(0,150,190,', PM_WARN = '#ff8a00';
// [x0, y0, x1, y1] of what a layer really covers (a text without its overhang allowance), or null
function printBounds(l) {
  if (l.kind === 'text') { const o = ownBounds(l), pad = (textLayout(l).pad || 0); return o && [o[0] + pad, o[1] + pad, o[2] - pad, o[3] - pad]; }
  return layerBounds(l);
}
// the layers of a print board at risk: [{ l, bb, kind: 'safe' | 'bleed' }]
function boardPrintRisks(b) {
  if (!boardPrint(b)) return [];
  const e = boardBleed(b), sf = boardSafe(b), tol = 1 / Z100;
  const T = [b.x, b.y, b.x + b.w, b.y + b.h], S = sf * 2 < Math.min(b.w, b.h) ? [T[0] + sf, T[1] + sf, T[2] - sf, T[3] - sf] : T, B = [T[0] - e, T[1] - e, T[2] + e, T[3] + e];
  const out = [];
  for (const l of font.design.layers) {
    if (l.board !== b.id || !l.visible || l.adjust || (l.kind === 'ink' && isEmpty(l))) continue;
    const bb = printBounds(l);
    if (!bb || bb[2] <= bb[0] || bb[3] <= bb[1]) continue;
    let kind = null;
    for (let side = 0; side < 4 && kind !== 'bleed'; side++) {
      const lo = side < 2, i = side % 2, v = bb[lo ? i : i + 2];      // (left, top, right, bottom)
      const past = lo ? v < S[i] - tol : v > S[i + 2] + tol;
      if (!past) continue;
      const atTrim = lo ? v <= T[i] + tol : v >= T[i + 2] - tol, atBleed = lo ? v <= B[i] + tol : v >= B[i + 2] - tol;
      if (atTrim && !atBleed && e > 0) kind = 'bleed';
      else if (!atTrim) kind = 'safe';
    }
    if (kind) out.push({ l, bb, kind });
  }
  return out;
}
function boardPrintMarks(b, dark) {
  const e = boardBleed(b), sf = boardSafe(b), T = boardScreen(b), B = e ? boardScreenOut(b, e) : T;
  const S = sf && sf * 2 < Math.min(b.w, b.h) ? boardScreenOut(b, -sf) : null, band = B[1] < T[1] ? T[1] - B[1] : 0;
  const label = (text, x, y, col) => {      // (a small word on a pale chip, so it reads over any art)
    ctx.font = '600 9px Inter, "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(text).width + 6;
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(x, y - 9, w, 12);
    ctx.fillStyle = col; ctx.fillText(text, x + 3, y);
  };
  ctx.save();
  ctx.lineWidth = 1;
  if (band > 0) {
    // the bleed band: printed, then cut off (hatched over the art)
    ctx.save();
    ctx.beginPath(); ctx.rect(B[0], B[1], B[2], B[3]); ctx.rect(T[0], T[1], T[2], T[3]); ctx.clip('evenodd');
    ctx.fillStyle = PM_RED + '0.08)'; ctx.fillRect(B[0], B[1], B[2], B[3]);
    ctx.strokeStyle = PM_RED + '0.32)'; ctx.beginPath();
    for (let k = -B[3]; k < B[2]; k += 7) { ctx.moveTo(B[0] + k, B[1] + B[3]); ctx.lineTo(B[0] + k + B[3], B[1]); }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = PM_RED + '0.9)'; ctx.strokeRect(B[0] + 0.5, B[1] + 0.5, B[2] - 1, B[3] - 1);
  }
  // the trim: where it is cut; crop-mark ticks just outside the bleed
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.8)'; ctx.strokeRect(T[0] + 0.5, T[1] + 0.5, T[2] - 1, T[3] - 1);
  const gap = (B[0] < T[0] ? T[0] - B[0] : 0) + 3, len = 10;
  ctx.beginPath();
  for (const [cx, sx] of [[T[0], -1], [T[0] + T[2], 1]]) for (const [cy, sy] of [[T[1], -1], [T[1] + T[3], 1]]) {
    ctx.moveTo(cx + 0.5, cy + sy * gap); ctx.lineTo(cx + 0.5, cy + sy * (gap + len));
    ctx.moveTo(cx + sx * gap, cy + 0.5); ctx.lineTo(cx + sx * (gap + len), cy + 0.5);
  }
  ctx.stroke();
  if (S) { ctx.strokeStyle = PM_SAFE + '0.9)'; ctx.setLineDash([4, 3]); ctx.strokeRect(S[0] + 0.5, S[1] + 0.5, S[2] - 1, S[3] - 1); ctx.setLineDash([]); }
  // names, where there is room
  if (band >= 12) label('BLEED · printed, then cut off', B[0] + 4, B[1] + B[3] - band / 2 + 4, PM_RED + '1)');      // (on the bottom band)
  if (T[2] > 140) label('TRIM', T[0] + T[2] - 34, T[1] + 13, dark ? '#000' : '#000');
  if (S && S[2] > 120 && S[3] > 40) label('SAFE · keep text inside', S[0] + 4, S[1] + 13, PM_SAFE + '1)');
  // layers at risk
  for (const k of boardPrintRisks(b)) {
    const x0 = view.x + k.bb[0] * view.z, y0 = view.y + k.bb[1] * view.z, x1 = view.x + k.bb[2] * view.z, y1 = view.y + k.bb[3] * view.z, col = k.kind === 'bleed' ? PM_RED + '1)' : PM_WARN;
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.setLineDash([5, 3]); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.setLineDash([]); ctx.lineWidth = 1;
    label(k.kind === 'bleed' ? '! stops short of the bleed: white edge after cutting' : '! past the safe line: may be cut', Math.max(x0, 4) + 2, y0 - 3 < 34 ? Math.max(y0, 22) + 13 : y0 - 3, col);      // (inside it near the top of the view, where the rulers are)
  }
  ctx.restore();
}
function toggleTrimPreview() { setDesignUI({ trimPreview: !ui.trimPreview }); toast(ui.trimPreview ? 'Trim preview: only what is left after cutting' : 'Trim preview off'); draw(); }

/* ----- overlay: names above the boards, the selected one's outline, handles and size ----- */
const BOARD_FONT = '11px Inter, "Segoe UI", system-ui, sans-serif';
const boardMarked = b => ui.showGuides !== false && boardPrint(b) && !ui.trimPreview;      // (its print marks are drawn: hidden with the guides, and in Trim preview)
const boardLabelUp = b => (boardMarked(b) ? 13 : 0);      // (over the corner's crop mark, which ran through the name)
function boardLabelRect(b) {
  const x = boardScreenOut(b, boardBleed(b))[0], y = boardScreenOut(b, boardBleed(b))[1] - boardLabelUp(b);      // (above the bleed)
  ctx.font = BOARD_FONT;
  return [x, y - 18, Math.max(ctx.measureText(b.name).width + (b.locked ? 14 : 0), 24) + 2, 16];
}
// 0-3: corners (top-left, top-right, bottom-right, bottom-left), 4-7: sides (top, right, bottom, left)
function boardHandles(b) {
  const [x, y, w, h] = boardScreen(b);
  return boxSpots([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);      // (clear of a board that is small on screen: app-design.js)
}
function drawBoardsOverlay() {
  const bs = boardList();
  if (!bs.length) return;
  const s = selBoard(), dark = isDarkBg();
  // hovered (Move or Artboard tool, nothing being dragged): a thin blue outline, as in Figma
  const hv = !drag && hover && (tool === 'board' || tool === 'move') ? (boardLabelAt(hover) || (tool === 'board' || !mediaAt(hover) ? boardAt(hover) : null)) : null;
  ctx.save();
  ctx.font = BOARD_FONT; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  for (const b of bs) {
    const [bx, by, w, h] = boardScreen(b), on = s === b, e = boardBleed(b), sf = boardSafe(b), [x, y] = boardScreenOut(b, e);
    if (x > cw || y - 20 > chh || x + w + 2 * (bx - x) < 0 || y + h + 2 * (by - y) < 0) continue;
    if (hv === b && !on) { ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1; ctx.strokeRect(bx - 0.5, by - 0.5, w + 1, h + 1); }
    if (boardMarked(b)) boardPrintMarks(b, dark);
    const ny = y - 6 - boardLabelUp(b);
    ctx.fillStyle = on || hv === b ? '#0d99ff' : dark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.6)';
    ctx.fillText(b.name, x, ny);
    let lx = x + ctx.measureText(b.name).width + 5;
    if (b.locked) {                     // a small padlock after the name
      const ly = ny - 8;
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1;
      ctx.fillRect(lx, ly + 3.5, 7, 5);
      ctx.beginPath(); ctx.arc(lx + 3.5, ly + 3.5, 2.2, Math.PI, 0); ctx.stroke();
      lx += 12;
    }
    const [pw, ph] = boardPx(b), size = boardPhys(b).split(' · ')[0] || `${pw} × ${ph}`;      // its size after the name, quieter (when there is room; as printed when it has a print size)
    if (ctx.measureText(size).width + lx - x <= Math.max(w, 60)) { ctx.fillStyle = dark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.35)'; ctx.fillText(size, lx + 1, ny); }
  }
  if (s) {
    const [x, y, w, h] = boardScreen(s);
    ctx.beginPath(); ctx.rect(x, y, w, h); strokeSel();
    if (!s.locked) {
      ctx.lineWidth = 1; ctx.fillStyle = '#fff';
      for (const [hx, hy] of boardHandles(s)) { ctx.fillRect(hx - HANDLE, hy - HANDLE, HANDLE * 2, HANDLE * 2); ctx.strokeRect(hx - HANDLE, hy - HANDLE, HANDLE * 2, HANDLE * 2); }
    }
    const [pw, ph] = boardPx(s), txt = `${pw} × ${ph}`;
    ctx.font = BOARD_FONT;
    const tw = ctx.measureText(txt).width + 10, tx = x + w / 2 - tw / 2, ty = Math.max(y + h, s.locked ? 0 : boardHandles(s)[2][1]) + 8 + Math.round(boardBleed(s) * view.z);      // (under the bleed)
    if (sizePillPlace(s, x + w / 2, ty, boardPhys(s))) { ctx.restore(); return; }      // (at rest the size is a field: app-status.js)
    ctx.fillStyle = '#0c77d8'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(tx, ty, tw, 16, 3) : ctx.rect(tx, ty, tw, 16); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(txt, tx + 5, ty + 12);
  }
  ctx.restore();
}
function isDarkBg() {
  const bg = font.design.bg || '#ffffff';
  return bg !== 'transparent' && (parseInt(bg.slice(1, 3), 16) * 0.3 + parseInt(bg.slice(3, 5), 16) * 0.59 + parseInt(bg.slice(5, 7), 16) * 0.11) < 128;
}

/* ----- hit tests ----- */
function boardHandleAt(p, b) {
  if (!b || b.locked) return -1;
  return spotAt(boardHandles(b), p);
}
function boardLabelAt(p) {
  const bs = boardList();
  for (let i = bs.length - 1; i >= 0; i--) { const [x, y, w, h] = boardLabelRect(bs[i]); if (p.sx >= x && p.sx <= x + w && p.sy >= y && p.sy <= y + h) return bs[i]; }
  return null;
}
function boardAt(p) {
  const bs = boardList();
  for (let i = bs.length - 1; i >= 0; i--) { const b = bs[i]; if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b; }
  return null;
}
const HANDLE_CURSORS = ['nwse-resize', 'nesw-resize', 'nwse-resize', 'nesw-resize', 'ns-resize', 'ew-resize', 'ns-resize', 'ew-resize'];
// the cursor over p, or null to leave it to the tool
function boardCursor(p) {
  if (!designing() || (tool !== 'board' && tool !== 'move')) return null;
  const h = boardHandleAt(p, selBoard());
  if (h >= 0) return HANDLE_CURSORS[h];
  if (boardLabelAt(p)) return 'move';
  if (tool === 'board') return boardAt(p) ? 'move' : 'crosshair';
  return null;
}

/* ----- ownership: the layers on a board belong to it ----- */
const boardOf = l => (l && l.board && boardById(l.board)) || null;
const boardKids = id => font.design.layers.filter(l => l.board === id);
// [x0, y0, x1, y1] round a layer as it sits on the canvas, or null (an empty drawing layer)
function layerBounds(l) {
  return isBox(l) ? quadBounds(l) : inkFrame(l);      // (ink bounds are kept with the ink: app-design.js)
}
// A pinned layer (l.pin) keeps its artboard wherever its middle is: a design opened from a PSD, whose layers run past the
// edge. It lets go only when it touched its board and is moved on it so far that it no longer does (a board moved, resized
// or scaled takes it along; one that never touched stays), or its board is gone. PIN_AT: where it was on its board when last
// seen, and whether it touched. true: keep its board
const PIN_AT = new WeakMap();
function pinHolds(l) {
  if (!l.pin) return false;
  const b = l.board && boardById(l.board);
  if (!b) { delete l.pin; return false; }
  const bb = !isBox(l) && isEmpty(l) ? null : layerBounds(l), was = PIN_AT.get(l);
  if (!bb) return true;
  const r = v => Math.round(v * 1e3), at = [r(bb[0] - b.x), r(bb[1] - b.y)].join(), size = [r(b.w), r(b.h)].join(), touch = bb[2] > b.x && bb[0] < b.x + b.w && bb[3] > b.y && bb[1] < b.y + b.h;
  if (!touch && was && was.touch && was.size === size && was.at !== at) { delete l.pin; PIN_AT.delete(l); return false; }
  PIN_AT.set(l, { at, size, touch });
  return true;
}
// a picture that takes a layer's place takes its artboard, pinned or not
function boardCarry(from, to) { for (const k of ['board', 'pin']) if (from[k] !== undefined) to[k] = from[k]; }
// every layer joins the top board under the middle of its bounds, or none; an empty drawing layer keeps its board
// (it is where the next stroke on that board goes). true: something changed
function adoptLayers() {
  if (!designing() || drag) return false;
  const left = new Set();                // (just taken off an artboard)
  let changed = groupsTogether(), base;      // (a group's layers are one run: app-groups.js)
  groupBoardReset();
  const held = new Set(font.design.layers.filter(pinHolds));
  for (const l of font.design.layers) {
    let id = l.board && boardById(l.board) ? l.board : undefined;
    if (held.has(l) && !(l.clip && base)) { base = l; continue; }
    const bb = l.kind === 'ink' && isEmpty(l) ? null : layerBounds(l);
    if (bb) { const f = boardAt({ x: (bb[0] + bb[2]) / 2, y: (bb[1] + bb[3]) / 2 }); id = f ? f.id : undefined; }
    const gb = groupBoardOf(l);      // (a group's layers are all on the group's artboard)
    if (gb !== undefined) id = gb || undefined;
    if (l.clip && base) id = base.board;      // (a clipped layer goes with the layer it is clipped to)
    else base = l;
    if (l.board !== id) { if (id) l.board = id; else { delete l.board; left.add(l); } changed = true; }
  }
  if (boardsTogether(left)) changed = true;
  if (changed) layersSoon();
  return changed;
}
// A board's layers sit together in the stack, as in Photoshop's artboard groups, so the Layers panel shows each board
// once with all its layers under it. Layers left apart (one moved onto another board, an old project) join their
// board's topmost layer, keeping their order; layers on no board stay where they are. A clip group moves whole, on
// its base's board. true: the stack changed
function boardsTogether(left = new Set()) {
  const ls = font.design.layers, units = [];
  let lastRoot = null;
  for (const l of ls) { const r = l.group ? rootGroup(l) : null; if (units.length && (l.clip || (r && r === lastRoot))) units[units.length - 1].push(l); else units.push([l]); lastRoot = r; }      // (a group moves whole: app-groups.js)
  const top = new Map(), kids = new Map();
  units.forEach((u, i) => { const b = u[0].board; if (b) { top.set(b, i); if (!kids.has(b)) kids.set(b, []); kids.get(b).push(...u); } });
  // (one just dragged off a board, from among its own: over them all, not under. A picture on no board stays under what was drawn on it)
  const low = new Map(), out = [], after = new Map();
  units.forEach((u, i) => { const b = u[0].board; if (b && !low.has(b)) low.set(b, i); });
  units.forEach((u, i) => { if (u[0].board || !left.has(u[0])) return; let to = -1; for (const [b, hi] of top) if (low.get(b) < i && i < hi) to = Math.max(to, hi); if (to >= 0) { if (!after.has(to)) after.set(to, []); after.get(to).push(u); } });
  const late = new Set([...after.values()].flat());
  units.forEach((u, i) => { const b = u[0].board; if (!b) { if (!late.has(u)) out.push(...u); } else if (top.get(b) === i) out.push(...kids.get(b)); if (after.has(i)) out.push(...after.get(i).flat()); });
  if (out.every((l, i) => l === ls[i])) return false;
  ls.splice(0, ls.length, ...out);
  return true;
}
// Layers dragged (moved: them) onto another artboard come on top of what is on it, with what is clipped to them; whole groups as
// they are. (They kept their place in the stack, and one from a board further down went under the photo it was dropped on)
function adoptMoved(moved) {
  const all = font.design.layers, was = new Map(moved.filter(Boolean).map(l => [l, l.board]));
  adoptLayers();
  const inn = new Set([...was.keys()].filter(l => l.board && l.board !== was.get(l)));
  all.forEach((l, i) => { if (l.clip && i && inn.has(all[i - 1])) inn.add(l); });
  for (const l of inn) { const r = l.group && rootGroup(l); if (r && !groupLayers(r.id).every(x => inn.has(x))) return; }
  if (!inn.size) return;
  for (const id of new Set([...inn].map(l => l.board))) {
    const up = all.filter(l => inn.has(l) && l.board === id), rest = all.filter(l => !up.includes(l)), at = rest.map(l => l.board).lastIndexOf(id);
    if (at >= 0) all.splice(0, all.length, ...rest.slice(0, at + 1), ...up, ...rest.slice(at + 1));
  }
}
// A stroke started on a board goes onto a drawing layer of that board, one started off every board onto a free one:
// the current layer when it already belongs there (or is empty), else the top such layer, else a new one (put right
// above the board's own layers, so they stay together in the Layers panel)
function inkForBoard(p) {
  if (!designing() || penPath || !boardList().length) return;
  const cur = designInk(), f = boardAt(p), id = f ? f.id : undefined;
  if (!cur || cur.board === id) return;
  if (isEmpty(cur) && cur.visible && !cur.locked) { if (id) cur.board = id; else delete cur.board; layersSoon(); return; }
  const ls = font.design.layers;
  let to = null;
  for (let i = ls.length - 1; i >= 0 && !to; i--) if (isInk(ls[i]) && ls[i].board === id && ls[i].visible && !ls[i].locked) to = ls[i];
  if (!to) {
    inkCheckpoint();
    to = newInkLayer(layerName('ink'));
    inkLike(to, cur);      // (the colour in hand)
    if (id) to.board = id;
    let at = ls.length;
    if (id) for (let i = ls.length - 1; i >= 0; i--) if (ls[i].board === id) { at = i + 1; break; }
    ls.splice(at, 0, to);
    toast(id ? 'Drawing on a new layer in ' + f.name : 'Drawing on a new layer outside the artboards');
  }
  font.design.active = to.id; designSel = null;
  renderLayers(); scheduleSave();
}
// what moves with a board: its picture and text layers by their box, its drawing layers (shifted when the move ends;
// painted shifted meanwhile, see paintLayer). Grid cells only move by whole units, so a board whose layers have
// cells moves by whole units too.
// made: the layers of an Alt-drag's copy, by id (they move with it, locked ones too, whoever owns them for now)
function boardCargo(id, made) {
  const kids = made ? font.design.layers.filter(l => made.includes(l.id)) : boardKids(id).filter(l => !l.locked);
  return {
    box: kids.filter(isBox).map(l => ({ l, x: l.x, y: l.y })),
    ink: kids.filter(l => l.kind === 'ink' && !isEmpty(l)).map(l => ({ l, base: { cells: [...l.cells], strokes: l.strokes, paths: l.paths } })),
    whole: kids.some(l => l.kind === 'ink' && l.cells.size),
  };
}
function cargoShift(cg, dx, dy, done) {
  for (const k of cg.box) { k.l.x = k.x + dx; k.l.y = k.y + dy; }
  if (!done) return;
  for (const k of cg.ink) { shiftGlyph(k.l, dx, dy, k.base); designCache.delete(k.l); }
}

/* ----- pointer: create, move, resize ----- */
// true: an artboard took the press. With the Move tool only a board's name and the selected board's handles do.
function boardDown(p, e) {
  if (!designing()) return false;
  const s = selBoard(), h = boardHandleAt(p, s);
  if (h >= 0) {
    checkpoint();
    drag = { k: 'board', id: s.id, handle: h, at: [p.x, p.y], r0: { x: s.x, y: s.y, w: s.w, h: s.h },
      grab: [(h === 0 || h === 3 || h === 7 ? s.x : s.x + s.w) - p.x, (h < 2 || h === 4 ? s.y : s.y + s.h) - p.y] };      // (where on the handle it was pressed: the edge does not hop to the pointer)
    return true;
  }
  let b = boardLabelAt(p) || (tool === 'board' ? boardAt(p) : null);
  if (b) {
    selectBoard(b.id);
    checkpoint();
    if (e && e.altKey) return boardAltDrag(b, p, true);
    drag = { k: 'board', id: b.id, handle: -1, at: [p.x, p.y], r0: { x: b.x, y: b.y, w: b.w, h: b.h }, cargo: boardCargo(b.id) };
    return true;
  }
  if (tool !== 'board') { clearBoardSel(); return false; }
  checkpoint();
  const nb = { id: layerId('B'), name: boardName(), x: snapPx(p.x), y: snapPx(p.y), w: 0, h: 0, locked: false, ...(boardNextPrint ? { print: { ...boardNextPrint } } : {}) };
  boardList().push(nb);
  selectBoard(nb.id);
  drag = { k: 'board', id: nb.id, create: true, at: [nb.x, nb.y], r0: { x: nb.x, y: nb.y, w: 0, h: 0 } };
  return true;
}
// Alt-drag a board (its name, its body with the Artboard tool, or an empty part of it with the Move tool: app-multisel.js):
// a copy laid on it and dragged off, one undo step with the move (made: its history step is already taken)
function boardAltDrag(b, p, made) {
  selectBoard(b.id);
  if (!made) checkpoint();
  const nb = boardPlace(boardSnap(b), b.x, b.y, false, b);
  drag = { k: 'board', id: nb.id, handle: -1, at: [p.x, p.y], r0: { x: nb.x, y: nb.y, w: nb.w, h: nb.h }, cargo: boardCargo(nb.id, nb.made), dupe: nb.made };
  return true;
}
function boardDragMove(p, e) {
  const b = boardById(drag.id), r = drag.r0;
  if (!b) return;
  if (drag.handle >= 0) p = { ...p, x: p.x + drag.grab[0], y: p.y + drag.grab[1] };
  if (drag.create || drag.handle >= 0) p = boardSnapPt(p, e, b.id, drag.create ? -1 : drag.handle);      // a corner or side drawn onto a guide or another board's edge (app-guides.js)
  if (drag.create) {
    let x1 = snapPx(p.x), y1 = snapPx(p.y);
    if (e.shiftKey) { const d = Math.max(Math.abs(x1 - r.x), Math.abs(y1 - r.y)); x1 = r.x + Math.sign(x1 - r.x || 1) * d; y1 = r.y + Math.sign(y1 - r.y || 1) * d; }
    b.x = Math.min(r.x, x1); b.y = Math.min(r.y, y1); b.w = Math.abs(x1 - r.x); b.h = Math.abs(y1 - r.y);
  } else if (drag.handle < 0) {
    let dx = snapPx(r.x + p.x - drag.at[0]) - r.x, dy = snapPx(r.y + p.y - drag.at[1]) - r.y;
    if (drag.cargo.whole) { dx = Math.round(dx); dy = Math.round(dy); }
    b.x = r.x + dx; b.y = r.y + dy;
    if (!drag.cargo.whole) { const s = boardSnapShift(b, e); dx += s[0]; dy += s[1]; b.x = r.x + dx; b.y = r.y + dy; }      // an edge or its middle onto a guide
    cargoShift(drag.cargo, dx, dy);
    drag.inkOff = [dx, dy];             // (its drawing layers are painted shifted until the pen lifts)
  } else {
    const hd = drag.handle, min = 1 / Z100;
    let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
    const L = hd === 0 || hd === 3 || hd === 7, R = hd === 1 || hd === 2 || hd === 5, T = hd === 0 || hd === 1 || hd === 4, B = hd === 2 || hd === 3 || hd === 6;
    if (L) x0 = Math.min(snapPx(p.x), x1 - min); if (R) x1 = Math.max(snapPx(p.x), x0 + min);
    if (T) y0 = Math.min(snapPx(p.y), y1 - min); if (B) y1 = Math.max(snapPx(p.y), y0 + min);
    if (e.shiftKey && hd < 4 && r.w && r.h) {      // a corner with Shift: the board keeps its shape, the opposite corner stays
      const k = Math.max((x1 - x0) / r.w, (y1 - y0) / r.h), w = snapPx(r.w * k), h = snapPx(r.h * k);
      if (L) x0 = x1 - w; else x1 = x0 + w;
      if (T) y0 = y1 - h; else y1 = y0 + h;
    }
    b.x = x0; b.y = y0; b.w = x1 - x0; b.h = y1 - y0;
  }
  if (drag.create || drag.handle >= 0) boardSnapSay(b);
  syncBoardBar();
  drawSoon();
}
function boardDragEnd(d) {
  const b = boardById(d.id), r = d.r0;
  if (b && d.create && (b.w * Z100 < 4 || b.h * Z100 < 4)) {      // a click: a board at the size in the options bar, its corner at the click
    b.w = boardNext[0] / Z100; b.h = boardNext[1] / Z100;
    const ins = insets(), c = boardCut(b), z = view.z;      // (most sizes run out of the window at 100 %: the view goes to the first one, so what comes next lands on it)
    if (boardList().length === 1 && (view.x + (c[0] + c[2]) * z > cw - ins.r || view.y + (c[1] + c[3]) * z > chh - ins.b)) zoomToBox([c[0], c[1], c[0] + c[2], c[1] + c[3]]);
  } else if (b && d.dupe && b.x === r.x && b.y === r.y) {      // an Alt-click that did not move: no copy after all
    const made = new Set(d.dupe);
    font.design.layers = font.design.layers.filter(l => !made.has(l.id));
    boardList().splice(boardList().indexOf(b), 1);
    stepBack();
    selectBoard(null);
  } else if (!b || (b.x === r.x && b.y === r.y && b.w === r.w && b.h === r.h)) { stepBack(); }      // a click only: no history step
  else if (d.cargo) cargoShift(d.cargo, b.x - r.x, b.y - r.y, true);
  else if (d.handle >= 0 && !d.create) boardHold(b, r);
  adoptLayers();
  syncBoardBar(); draw(); layersSoon(); scheduleSave();
}
function nudgeBoard(dx, dy, big) {
  const b = selBoard();
  if (!b) return false;
  nudgeStep1(b.id);
  const cg = boardCargo(b.id), k = (big ? 10 : 1) / (cg.whole ? 1 : Z100);      // (grid cells: whole units)
  b.x += dx * k; b.y += dy * k;
  cargoShift(cg, dx * k, dy * k, true);
  syncBoardBar(); draw(); scheduleSave();
  return true;
}
// Properties of the artboard selected: its place, with everything on it (the rest is on the options bar). (With nothing here
// the window folded away and Layers sprang up from under the pointer at every click on an artboard's row)
function boardProps(b) {
  const cur = () => boardById(b.id) || b, px = v => v + 'px';
  const to = (k, v) => {
    const bd = cur(), cg = boardCargo(bd.id), d0 = v / Z100 - bd[k], d = cg.whole ? Math.round(d0) : d0;      // (grid cells: whole units)
    if (!d) return;
    bd[k] += d; cargoShift(cg, k === 'x' ? d : 0, k === 'y' ? d : 0, true); syncBoardBar();
  };
  return withModifierFields(() => mk('section', { className: 'ly-sec2' }, propHead('board', 'Artboard: where it is on the canvas', 'canvas'), lyFolded.has('board') ? '' : mk('div', { className: 'ly-pbody' },
    pSlider('offx', 'X position: the artboard and all on it (px)', -Infinity, Infinity, 1, () => Math.round(cur().x * Z100), v => to('x', v), px),
    pSlider('offy', 'Y position: the artboard and all on it (px)', -Infinity, Infinity, 1, () => Math.round(cur().y * Z100), v => to('y', v), px))));
}
function deleteBoard(id) {
  const bs = boardList(), i = bs.findIndex(b => b.id === id);
  if (i < 0) return;
  checkpoint();
  const [gone] = bs.splice(i, 1);
  if (boardSel === id) boardSel = null;
  adoptLayers();                        // (its layers stay, on the canvas)
  toast(`Deleted “${gone.name}”; its layers stay (Ctrl Z brings it back)`);
  syncBoardBar(); draw(); scheduleSave();
}
/* ----- duplicate, copy and paste an artboard with everything on it ----- */
// A snapshot is the board and every layer on it (locked ones too) with the groups wholly on it (layersOut, app-groups.js).
// Placing one makes new ids, moves the layers with the board (a drawing on the grid only by whole cells) and puts the board
// to the right of `near`, past any board in the way. Ctrl D / Ctrl C / Ctrl V while a board is selected, Alt-drag a board,
// and the board menus (canvas, Layers row).
let boardClip = null;                   // { snap, n: pastes so far }: an artboard copied here (cleared by any other copy)
function boardSnap(b) {
  adoptLayers();
  const ls = font.design.layers.filter(l => l.board === b.id), ids = new Set(ls.map(l => l.id));
  const gs = groupList().filter(g => { const k = groupLayers(g.id); return k.length && k.every(l => ids.has(l.id)); });
  return { board: JSON.parse(JSON.stringify(b)), set: layersOut(ls, gs) };
}
// a free place for a w × h board right of `near` (same top), the gap a tenth of its width
function boardFreeX(near, w, h) {
  const gap = Math.max(2, w * 0.1);
  let x = near.x + near.w + gap;
  for (let guard = 0; guard < 500; guard++) {
    const hit = boardList().find(o => o.x < x + w + gap && o.x + o.w + gap > x && o.y < near.y + h && o.y + o.h > near.y);
    if (!hit) return x;
    x = hit.x + hit.w + gap;
  }
  return x;
}
const boardCopyName = name => copyName(name, new Set(boardList().map(b => b.name)));      // (copyName: app-design.js)
// a snapshot placed with its corner at x, y. history: false when the caller has made the undo step. under: the board it
// lies on (an Alt-drag's copy starts on its original): put below it, so the original keeps its layers until the copy is
// dragged off (each layer goes to the top board under its middle). → the new board (its layers' ids in .made)
function boardPlace(snap, x, y, history = true, under = null) {
  const s = snap.board, set = snap.set;
  const grid = set.layers.some(l => l.kind === 'ink' && Array.isArray(l.cells) && l.cells.length);
  if (grid) { x = s.x + Math.round(x - s.x); y = s.y + Math.round(y - s.y); }      // (grid cells move by whole units only)
  const dx = x - s.x, dy = y - s.y;
  if (history) checkpoint();
  const nb = { ...JSON.parse(JSON.stringify(s)), id: layerId('B'), name: boardCopyName(s.name), x, y };
  const gid = new Map(set.groups.map(g => [g.id, layerId('G')])), lid = new Map(set.layers.map(l => [l.id, layerId(kindHook(l, 'letter'))]));
  const groups = set.groups.map(g => { const c = { ...g, id: gid.get(g.id) }; if (gid.has(g.parent)) c.parent = gid.get(g.parent); else delete c.parent; return c; });
  const out = set.layers.map(l => {
    const c = { ...JSON.parse(JSON.stringify(l)), id: lid.get(l.id), board: nb.id, ...(l.cells ? { cells: new Set(l.cells) } : {}) };
    if (gid.has(l.group)) c.group = gid.get(l.group); else delete c.group;
    for (const k of ['plane', 'behind', 'occlude']) if (c[k] && lid.has(c[k].layer)) c[k] = { ...c[k], layer: lid.get(c[k].layer) };
    lookCopy(l, c);
    if (isBox(c)) { c.x += dx; c.y += dy; } else if (!isEmpty(c)) shiftGlyph(c, dx, dy); else lmShift(c, dx, dy);
    return c;
  });
  const bl = boardList(), at = under ? bl.indexOf(under) : -1;
  if (at >= 0) bl.splice(at, 0, nb); else bl.push(nb);
  groupList().push(...groups);
  font.design.layers.push(...out);
  groupsTogether();
  if (!under) adoptLayers();
  for (const l of out) designCache.delete(l);
  selectBoard(nb.id);
  renderLayers(); draw(); scheduleSave();
  Object.defineProperty(nb, 'made', { value: out.map(l => l.id), enumerable: false });      // (not saved)
  return nb;
}
function duplicateBoard(b) {
  if (!b) return null;
  const nb = boardPlace(boardSnap(b), boardFreeX(b, b.w, b.h), b.y);
  toast(`Duplicated “${b.name}” as “${nb.name}”`);
  return nb;
}
function copyBoard(b) {
  if (!b) return;
  boardClip = { snap: boardSnap(b), n: 0 };
  clipOurs = true; layerClip = null;
  if (typeof layersClip !== 'undefined') layersClip = null;
  toast(`Copied “${b.name}” with its ${boardClip.snap.set.layers.length} layer${boardClip.snap.set.layers.length === 1 ? '' : 's'}`);
}
function pasteBoard() {
  if (!boardClip) return null;
  const s = boardClip.snap.board, near = boardById(s.id) || s;      // (beside the original while it is there)
  boardClip.n++;
  const nb = boardPlace(boardClip.snap, boardFreeX(near, s.w, s.h), near.y);
  toast(`Pasted “${nb.name}”`);
  return nb;
}
// the keys: Ctrl D or Ctrl J, Ctrl C, Ctrl V with a board selected (Ctrl V: while the last copy made here was a board)
window.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
  if (!mod || e.altKey || e.shiftKey || !designing() || (e.target.matches && e.target.matches('input, textarea, select, [contenteditable="true"]'))) return;
  const b = selBoard();
  if ((k === 'd' || k === 'j') && b) { e.preventDefault(); e.stopImmediatePropagation(); duplicateBoard(b); }
  else if (k === 'c' && b) { e.preventDefault(); e.stopImmediatePropagation(); copyBoard(b); }
  else if (k === 'v' && boardClip && clipOurs) { e.preventDefault(); e.stopImmediatePropagation(); pasteBoard(); }
}, true);
// any other copy made here: Ctrl V pastes that, not the board
document.addEventListener('DOMContentLoaded', () => {
  for (const name of ['copyAny', 'copyLayers']) {
    const f = window[name];
    if (typeof f === 'function') window[name] = function () { boardClip = null; return f.apply(this, arguments); };
  }
});
const boardMenuRows = b => [{ label: 'Duplicate artboard', kbd: 'Ctrl D', run: () => duplicateBoard(b) }, { label: 'Copy artboard', kbd: 'Ctrl C', run: () => copyBoard(b) },
  boardClip && { label: 'Paste artboard', kbd: 'Ctrl V', run: pasteBoard },
  boardPrint(b) && { label: 'Trim preview', checked: !!ui.trimPreview, run: toggleTrimPreview }];
// View › Trim preview (with print boards)
document.addEventListener('DOMContentLoaded', () => {
  const em = essentialsMenu;
  essentialsMenu = function (name) { const out = em.apply(this, arguments); return name === 'view' && designing() && boardList().some(b => boardPrint(b)) ? [...out, { label: 'Trim preview', checked: !!ui.trimPreview, run: toggleTrimPreview }] : out; };
});

// A board made another size keeps the layers on it, as Figma's frames do: one whose middle the new edge leaves out is
// pinned (l.pin above), else a poster made an Instagram post let everything on it fall off. was: its box before
function boardHold(b, was) {
  const on = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  for (const l of boardKids(b.id)) {
    const bb = !isBox(l) && isEmpty(l) ? null : layerBounds(l);
    if (!bb) continue;
    const x = (bb[0] + bb[2]) / 2, y = (bb[1] + bb[3]) / 2;
    if (on(was, x, y) && !on(b, x, y)) l.pin = true;
  }
}
function setBoard(b, props) { checkpoint(); const was = { ...b }; Object.assign(b, props); if ('w' in props || 'h' in props) boardHold(b, was); if (props.clip === true) delete b.clip; if ('color' in props && !props.color) delete b.color; if ('print' in props && !props.print) delete b.print; adoptLayers(); stepIdle(); syncBoardBar(); draw(); layersSoon(); scheduleSave(); }

/* ----- export: one board at its own pixel size, white, with its own visible layers ----- */
// the board PNG / SVG exports take when the design has any: the selected one, else the one worked on or looked at (layoutBoard, app-guides.js)
// (none selected: an empty one gives way to one with something on it; all of them empty and the drawing beside them: null, the whole canvas)
function boardToExport() {
  const bs = font.design.boards || [], drawn = l => l.visible && !l.adjust && (isBox(l) || !isEmpty(l));
  if (!bs.length) return null;
  const b = layoutBoard(), holds = x => { const on = boardShown(x); return font.design.layers.some(l => on.has(l.id) && drawn(l)); };
  if (selBoard() || holds(b)) return b;
  return boardsByView().find(holds) || (font.design.layers.some(drawn) ? null : b);
}
// the white sheets under a file of the whole canvas, as on screen: on a coloured canvas only (on a white one a sheet is not seen
// and would be a blank frame; a transparent one keeps just what is drawn). → [[x, y, w, h]] in units; painted when g is given
function boardSheets(g) {
  const bg = font.design.bg, on = !!bg && bg !== 'transparent' && !/^#f{3,8}$/i.test(bg) && bg !== 'white', out = on ? boardList().map(b => boardCut(b)) : [];
  if (g) { g.save(); g.fillStyle = '#ffffff'; for (const r of out) g.fillRect(...r); g.restore(); }
  return out;
}
// The ids of the layers that show on a board, which is what a file of it holds: its own, and those of no artboard (or of one
// that lets them past its edge) that lie over it. A drawing whose middle is off the board belongs to none, yet it is seen
// there: a board moved half off it came out blank.
function boardShown(b) {
  const r = boardCut(b), m = fxReachAll() + 1, out = new Set();
  const over = l => { const q = l.adjust ? r : !isBox(l) && isEmpty(l) ? null : layerBounds(l); return !!q && q[2] + m > r[0] && q[0] - m < r[0] + r[2] && q[3] + m > r[1] && q[1] - m < r[1] + r[3]; };
  const own = l => { const o = boardOf(l); return l.visible && (o === b || ((!o || o.clip === false) && over(l))); };
  // (as drawItems walks them: a clipped layer goes with what it lies on, a layer or a whole group; first in its group, or on
  // an adjustment, it is drawn by itself)
  const walk = items => {
    for (let i = 0; i < items.length;) {
      const it = items[i++];
      if (it.items) walk(it.items); else if (own(it)) out.add(it.id);
      const on = treeLayers(it).some(l => out.has(l.id));
      while (i < items.length && items[i].clip && !it.adjust) { if (on) out.add(items[i].id); i++; }
    }
  };
  walk(layerTree());
  return out;
}
// With a print size: the bleed round it (trim: cut at the board's edge), the file saying its dpi (times the scale, so it
// prints at the same size), named after the board (+ "-bleed" / "-trim").
function exportBoardPNG(b, scale = 1, trim = false) { return expRun(function* () {      // (app-export.js)
  const r = boardCut(b, trim), [pw, ph] = boardOutPx(b, trim), name = boardFileName(b, trim) + '.png', sheet = boardSheet(b);
  const [w, h] = boardOutPx(b, trim, scale), ppu = Z100 * scale, pr = boardPrint(b), dpi = pr ? pr.dpi * scale : 0;
  if ((yield mediaAllReady()) < 0) return expSay('Not exported: some pictures are still loading, try again in a moment');      // (none left out)
  const paint = (w, h, k) => {
    const out = document.createElement('canvas'), g = out.getContext('2d');
    out.width = w; out.height = h;
    if (sheet) { g.fillStyle = sheet; g.fillRect(0, 0, w, h); }
    g.setTransform(k, 0, 0, k, -r[0] * k, -r[1] * k);
    adoptLayers();
    matAt(ppu, () => drawDesignLayers(g, true, boardShown(expBoard(b))));
    return out;
  };
  if (EXP.later && font.design.layers.some(matOn)) yield () => paint(8, 8, 8 / Math.max(r[2], r[3]));      // (tiny: only to see which materials it lacks)
  const out = yield () => paint(w, h, ppu);
  let blob = yield expBlob(out);
  if (!blob) return expSay('Could not export: a picture on the canvas blocks it');
  if (dpi) blob = new Blob([TGPrintMeta.pngDpi(new Uint8Array(yield blob.arrayBuffer()), dpi)], { type: 'image/png' });
  expSave(blob, name, 'image/png');
  expSay(`Exported ${w} × ${h} px${dpi ? ` at ${TGPrintMeta.fmt(dpi, 1)} dpi` : ''} to ${name}`);
}); }
function boardFileName(b, trim) {
  return fileBase() + '-' + fileWords(b.name, 'Artboard') + (boardBleed(b) ? trim ? '-trim' : '-bleed' : '');
}

/* ----- the options bar: size of the selected board (or of the next one placed), lock, export, delete ----- */
const boardBar = document.createElement('div');
boardBar.id = 'boardBar'; boardBar.hidden = true;
$('#optBar').append(boardBar);
const BB_ICONS = {
  swap: '<path d="M4 2.5v11M2 11.5l2 2 2-2M12 13.5v-11M10 4.5l2-2 2 2"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/>',
  unlock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 014.8-1"/>',
  clip: '<rect x="3.5" y="3.5" width="9" height="9" rx="0.5" stroke-dasharray="2 1.6"/><path d="M1.5 5.5h2M12.5 10.5h2M5.5 1.5v2M10.5 12.5v2"/>',
  export: '<path d="M8 2v8M5 5l3-3 3 3"/><path d="M2.5 10v3.5h11V10"/>',
  color: '<rect x="3" y="3" width="10" height="10" rx="2.5"/>',
  remove: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9"/>',
  focus: '<path d="M1.5 5V1.5H5M11 1.5h3.5V5M14.5 11v3.5H11M5 14.5H1.5V11"/><rect x="4.5" y="4.5" width="7" height="7" rx=".5"/>',
  print: '<path d="M4.5 6V2h7v4M4.5 11.5h-2v-5.5h11v5.5h-2"/><rect x="4.5" y="9.5" width="7" height="4.5"/>',
};
function bbButton(icon, title, run, on, disabled) {
  const b = document.createElement('button');
  b.className = 'ly-tog' + (on ? ' on' : ''); b.title = title; b.disabled = !!disabled;
  b.innerHTML = `<svg viewBox="0 0 16 16">${BB_ICONS[icon]}</svg>`;
  b.setAttribute('aria-label', title);
  if (on !== undefined) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.onclick = run;
  return b;
}
// set(w, h, print): w, h in px (exact for a print size), print the preset's or null (a screen size: pixels only).
// pr: the print setting now; a print preset is shown as chosen only at its own unit and dpi, a screen one only without one
function bbPreset(w, h, set, disabled, pr) {
  const sel = document.createElement('select');
  sel.title = 'Size'; sel.setAttribute('aria-label', 'Size'); sel.disabled = !!disabled;
  w = Math.round(w); h = Math.round(h);
  const match = BOARD_PRESETS.findIndex(([pw, ph, , q]) => ((pw === w && ph === h) || (pw === h && ph === w)) && (q ? !!pr && pr.unit === q.unit && pr.dpi === q.dpi : !pr));
  const opt = (v, t) => Object.assign(document.createElement('option'), { value: v, textContent: t });
  if (match < 0) sel.append(opt('', 'Custom'));
  BOARD_PRESETS.forEach(([pw, ph, name, pr], i) => sel.append(opt(i, pr ? (name.includes('×') ? name : `${name}  ${pr.size.join(' × ')} ${pr.unit}`) : `${name}  ${pw}×${ph}`)));
  sel.value = match < 0 ? '' : String(match);
  sel.addEventListener('change', () => {
    const p = BOARD_PRESETS[+sel.value]; if (!p) return;
    const q = p[3], pr = q ? { unit: q.unit, dpi: q.dpi, bleed: q.bleed, safe: q.safe } : null;
    const [pw, ph] = q ? q.size.map(v => TGPrintMeta.toPx(v, q.unit, q.dpi)) : p, port = !!q && h > w && pw > ph;      // (a card stays upright; a screen size is what its name says: 4K 3840×2160)
    set(port ? ph : pw, port ? pw : ph, pr);
  });
  return sel;
}
const UNIT_WORDS = { px: 'pixels', mm: 'millimetres', cm: 'centimetres', in: 'inches', pt: 'points' };
const unitPlaces = u => u === 'mm' || u === 'pt' ? 2 : 3;
// a length field in the print unit (px when there is none): get / set in px
function bbLen(label, title, get, set, pr, disabled) {
  const u = pr ? pr.unit : 'px', show = () => u === 'px' ? String(Math.round(get())) : TGPrintMeta.fmt(TGPrintMeta.fromPx(get(), u, pr.dpi), unitPlaces(u));
  const input = Object.assign(document.createElement('input'), { type: 'text', inputMode: 'decimal', value: show(), title: `${title} (${u})`, disabled: !!disabled });
  input.setAttribute('aria-label', `${title} in ${UNIT_WORDS[u]}`);
  input.addEventListener('change', () => {
    const v = parseFloat(input.value), px = u === 'px' ? Math.round(v) : TGPrintMeta.toPx(v, u, pr.dpi);
    if (!Number.isFinite(px) || px < 1) { input.value = show(); return; }
    set(Math.min(px, 30000));
  });
  input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') input.blur(); });
  const lab = document.createElement('label'); lab.className = 'tb-num'; lab.title = input.title;
  const sp = document.createElement('span'); sp.textContent = label;
  lab.append(sp, input);
  return lab;
}
// a print setting's own fields, as Photoshop's New Document (Units, Resolution) and Illustrator's (Bleed, linked on all
// four sides): unit, dpi, bleed, safe zone. setPr(the next print setting)
function bbPrintParts(pr, setPr, disabled) {
  const unit = document.createElement('select');
  unit.title = 'Units'; unit.setAttribute('aria-label', 'Units'); unit.disabled = !!disabled;
  for (const v of ['mm', 'cm', 'in', 'pt', 'px']) unit.append(Object.assign(document.createElement('option'), { value: v, textContent: v }));
  unit.value = pr.unit;
  unit.addEventListener('change', () => {      // the bleed and safe zone stay the same size on paper
    const to = unit.value, k = v => +TGPrintMeta.fmt(TGPrintMeta.fromPx(TGPrintMeta.toPx(v, pr.unit, pr.dpi), to, pr.dpi), 4);
    setPr({ ...pr, unit: to, bleed: k(pr.bleed), safe: k(pr.safe) });
  });
  const num = (label, title, v, put, lo) => {
    const input = Object.assign(document.createElement('input'), { type: 'text', inputMode: 'decimal', value: TGPrintMeta.fmt(v, 3), title, disabled: !!disabled });
    input.setAttribute('aria-label', title);
    input.addEventListener('change', () => { const n = parseFloat(input.value); if (!Number.isFinite(n) || n < lo) { input.value = TGPrintMeta.fmt(v, 3); return; } put(n); });
    input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') input.blur(); });
    const lab = document.createElement('label'); lab.className = 'tb-num bb-wide'; lab.title = title;
    const sp = document.createElement('span'); sp.textContent = label;
    lab.append(sp, input);
    return lab;
  };
  return [unit,
    num('dpi', 'Resolution (pixels / inch): the pixels stay, the printed size follows', pr.dpi, n => setPr({ ...pr, dpi: Math.min(4800, Math.max(1, n)) }), 1),
    num('Bleed', `Bleed (${pr.unit}), all four sides: printed past the edge and cut off; the red line`, pr.bleed, n => setPr({ ...pr, bleed: n }), 0),
    num('Safe', `Safe zone (${pr.unit}): keep text inside it; the dashed line`, pr.safe, n => setPr({ ...pr, safe: n }), 0)];
}
const PRINT_DEFAULT = { unit: 'mm', dpi: 300, bleed: 3, safe: 3 };
function syncBoardBar() {
  const b = selBoard(), show = designing() && (tool === 'board' || (tool === 'move' && !!b));
  boardBar.hidden = !show;
  const df = $('#dFocus'); if (df) df.hidden = show && !!b;      // a selected board carries Focus on this bar; the bottom bar's button comes back otherwise
  if (!show || (boardBar.contains(document.activeElement) && document.activeElement.matches('input, select'))) return;
  const remember = (w, h, pr) => {
    boardNext = [+w.toFixed(4), +h.toFixed(4)]; if (pr !== undefined) boardNextPrint = pr;      // (a print size exactly, not rounded to pixels)
    try { localStorage.setItem(BOARD_UI_KEY, JSON.stringify({ w: boardNext[0], h: boardNext[1], ...(boardNextPrint ? { print: boardNextPrint } : {}) })); } catch (e) { /* storage off */ }
  };
  const printToggle = (pr, setPr, disabled) => bbButton('print', pr ? 'Print size: on (click for pixels only)' : 'Print size: units, resolution, bleed and safe zone',
    () => setPr(pr ? null : { ...PRINT_DEFAULT }), !!pr, disabled);
  if (!b) {                             // no board selected: the size a click places
    const [w, h] = boardNext, pr = boardNextPrint, set = (nw, nh, p) => { remember(nw, nh, p); syncBoardBar(); };
    const setPr = p => { remember(w, h, p); syncBoardBar(); };
    boardBar.replaceChildren(bbPreset(w, h, set, false, pr),
      bbLen('W', 'New artboard width', () => w, v => set(v, h), pr), bbLen('H', 'New artboard height', () => h, v => set(w, v), pr),
      bbButton('swap', 'Portrait / landscape', () => set(h, w)),
      printToggle(pr, setPr), ...(pr ? bbPrintParts(pr, setPr) : []));
    return;
  }
  const w = b.w * Z100, h = b.h * Z100, lk = b.locked, pr = boardPrint(b);
  const cur = () => boardById(b.id) || b;      // (an undo makes new board objects: the board as it is when a control is used)
  const size = (nw, nh, p) => { remember(nw, nh, p); setBoard(cur(), { w: nw / Z100, h: nh / Z100, ...(p !== undefined ? { print: p } : {}) }); };
  const setPr = p => { remember(w, h, p); setBoard(cur(), { print: p }); };
  const name = Object.assign(document.createElement('input'), { type: 'text', value: b.name, title: 'Artboard name', maxLength: 40, className: 'bb-name' });
  name.setAttribute('aria-label', 'Artboard name');
  name.addEventListener('change', () => { const v = name.value.trim(); if (v && v !== b.name) setBoard(cur(), { name: v }); else name.value = b.name; });
  name.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') name.blur(); });
  const cb = bbButton('color', 'Colour label: ' + ((BOARD_COLORS.find(c => c[0] === b.color) || [])[1] || 'none'), () => { const r = cb.getBoundingClientRect(); boardColorMenu(cur(), r.left, r.bottom + 4, false); });
  cb.classList.add('bb-color');
  boardBar.replaceChildren(name, cb, bbPreset(w, h, size, lk, pr),
    bbLen('W', 'Width', () => w, v => size(v, h), pr, lk), bbLen('H', 'Height', () => h, v => size(w, v), pr, lk),
    bbButton('swap', 'Portrait / landscape', () => size(h, w), undefined, lk),
    printToggle(pr, setPr), ...(pr ? bbPrintParts(pr, setPr) : []),
    bbButton('clip', b.clip !== false ? 'Clip content: its layers are cut at the edge (click to let them show past it)' : 'Clip content', () => setBoard(cur(), { clip: b.clip === false }), b.clip !== false),
    bbButton(lk ? 'lock' : 'unlock', lk ? 'Size locked: click to allow resizing' : 'Lock size', () => setBoard(cur(), { locked: !lk }), lk),
    bbButton('focus', 'Focus artboards: dark canvas round them', toggleBoardFocus, !!ui.boardFocus),
    bbButton('export', `Export PNG (${boardOutPx(b).join(' × ')} px${pr ? (boardBleed(b) ? ', with bleed' : '') + `, ${pr.dpi} dpi` : ''})`, () => exportBoardPNG(cur())),
    bbButton('remove', 'Delete artboard', () => deleteBoard(b.id)));
}
