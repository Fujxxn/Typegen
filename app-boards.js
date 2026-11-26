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
*/
'use strict';

/* ---------------- artboards ---------------- */
let boardSel = null;                    // id of the selected artboard, or null
const BOARD_PRESETS = [
  [1080, 1080, 'Square'], [1080, 1350, 'Portrait 4:5'], [1080, 1920, 'Story 9:16'], [1920, 1080, 'HD'], [3840, 2160, '4K'],
  [1200, 630, 'Banner'], [512, 512, 'Icon'], [2480, 3508, 'A4 300 dpi'], [2550, 3300, 'Letter 300 dpi'],
];
// colour labels, as Photoshop's, in light pastel shades; shown only on the board's row in the Layers panel.
// b.color is the key, none: no label
const BOARD_COLORS = [['red', 'Red', '#f4a7a3'], ['orange', 'Orange', '#f7c6a0'], ['yellow', 'Yellow', '#f3e3a1'], ['green', 'Green', '#b6deb0'],
  ['blue', 'Blue', '#a9cbf0'], ['violet', 'Violet', '#cbb8ee'], ['grey', 'Grey', '#cfcfcf']];
const boardColor = b => (b && BOARD_COLORS.find(c => c[0] === b.color) || [])[2] || null;
function boardColorMenu(b, x, y) {
  const sw = hex => `<svg viewBox="0 0 16 16"><rect x="3" y="3" width="10" height="10" rx="2.5" fill="${hex}"/></svg>`;
  openPop([
    { label: 'No colour', checked: !boardColor(b), run: () => setBoard(b, { color: null }) },
    ...BOARD_COLORS.map(([k, name, hex]) => ({ svg: sw(hex), label: name + (b.color === k ? '  ✓' : ''), run: () => setBoard(b, { color: k }) })),
  ], x, y);
}
const BOARD_UI_KEY = 'typegen.board.v1';
let boardNext = [1080, 1080];           // the size a click with the Artboard tool places
try { const o = JSON.parse(localStorage.getItem(BOARD_UI_KEY)); if (o && o.w > 0 && o.h > 0) boardNext = [o.w, o.h]; } catch (e) { /* storage off */ }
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

/* ----- background: the canvas and its grid as always; each board a white sheet with a soft shadow on top ----- */
function boardsBackground(c, dark) {
  if (boardFocusOn()) { c.fillStyle = pasteboardGrey(); c.fillRect(0, 0, cw, chh); }      // focus: a flat pasteboard, no grid
  else if (ui.showGrid) designGrid(c, dark);
  for (const b of boardList()) {
    const [x, y, w, h] = boardScreen(b);
    if (x > cw || y > chh || x + w < 0 || y + h < 0) continue;
    c.save();
    c.shadowColor = dark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.16)'; c.shadowBlur = 14; c.shadowOffsetY = 2;
    c.fillStyle = '#ffffff';
    c.fillRect(x, y, w, h);
    c.restore();
    if (ui.showGrid && ui.frameGrid) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); designGrid(c, false); c.restore(); }
    c.strokeStyle = 'rgba(0,0,0,0.08)'; c.lineWidth = 1;      // a hairline: a white sheet still shows on a white canvas
    c.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  }
}

/* ----- focus mode (the Focus artboards button by the grid button, on the options bar while a board is selected, or View › Focus artboards): the canvas round the boards
   is a flat dark pasteboard, as in Photoshop and Figma; whatever reaches past a board is dimmed under it. Screen only: exports never draw it. ----- */
const boardFocusOn = () => !!ui.boardFocus && designing() && boardList().length > 0;
const pasteboardGrey = () => getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim() || '#1e1e1e';      // the app's own dark canvas colour, on a light or dark design
const focusCvs = document.createElement('canvas');
let focusKey = '';
// over the layers, under the overlays: the grey (85%) everywhere but the boards (overlapping boards stay clear)
function boardFocusMask() {
  if (!boardFocusOn()) return;
  const dark = isDarkBg(), key = [cv.width, cv.height, dpr, view.x, view.y, view.z, dark, JSON.stringify(boardList())].join('|');
  if (key !== focusKey) {
    focusKey = key;
    if (focusCvs.width !== cv.width || focusCvs.height !== cv.height) { focusCvs.width = cv.width; focusCvs.height = cv.height; }
    const g = focusCvs.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, focusCvs.width, focusCvs.height);
    g.globalAlpha = 0.85; g.fillStyle = pasteboardGrey(); g.fillRect(0, 0, focusCvs.width, focusCvs.height);
    g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const b of boardList()) { const [x, y, w, h] = boardScreen(b); g.fillRect(x, y, w, h); }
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

/* ----- overlay: names above the boards, the selected one's outline, handles and size ----- */
const BOARD_FONT = '11px Inter, "Segoe UI", system-ui, sans-serif';
function boardLabelRect(b) {
  const [x, y] = boardScreen(b);
  ctx.font = BOARD_FONT;
  return [x, y - 18, Math.max(ctx.measureText(b.name).width + (b.locked ? 14 : 0), 24) + 2, 16];
}
// 0-3: corners (top-left, top-right, bottom-right, bottom-left), 4-7: sides (top, right, bottom, left)
function boardHandles(b) {
  const [x, y, w, h] = boardScreen(b);
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]];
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
    const [x, y, w, h] = boardScreen(b), on = s === b;
    if (x > cw || y - 20 > chh || x + w < 0 || y + h < 0) continue;
    if (hv === b && !on) { ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1; ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1); }
    ctx.fillStyle = on || hv === b ? '#0d99ff' : dark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.6)';
    ctx.fillText(b.name, x, y - 6);
    let lx = x + ctx.measureText(b.name).width + 5;
    if (b.locked) {                     // a small padlock after the name
      const ly = y - 14;
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1;
      ctx.fillRect(lx, ly + 3.5, 7, 5);
      ctx.beginPath(); ctx.arc(lx + 3.5, ly + 3.5, 2.2, Math.PI, 0); ctx.stroke();
      lx += 12;
    }
    const [pw, ph] = boardPx(b), size = `${pw} × ${ph}`;      // its size after the name, quieter (when there is room)
    if (ctx.measureText(size).width + lx - x <= Math.max(w, 60)) { ctx.fillStyle = dark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.35)'; ctx.fillText(size, lx + 1, y - 6); }
  }
  if (s) {
    const [x, y, w, h] = boardScreen(s);
    ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
    if (!s.locked) {
      ctx.lineWidth = 1; ctx.fillStyle = '#fff';
      for (const [hx, hy] of boardHandles(s)) { ctx.fillRect(hx - HANDLE, hy - HANDLE, HANDLE * 2, HANDLE * 2); ctx.strokeRect(hx - HANDLE, hy - HANDLE, HANDLE * 2, HANDLE * 2); }
    }
    const [pw, ph] = boardPx(s), txt = `${pw} × ${ph}`;
    ctx.font = BOARD_FONT;
    const tw = ctx.measureText(txt).width + 10, tx = x + w / 2 - tw / 2, ty = y + h + 8;
    if (sizePillPlace(s, x + w / 2, ty)) { ctx.restore(); return; }      // (at rest the size is a field: app-status.js)
    ctx.fillStyle = '#0d99ff'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(tx, ty, tw, 16, 3) : ctx.rect(tx, ty, tw, 16); ctx.fill();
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
  return boardHandles(b).findIndex(([x, y]) => Math.abs(p.sx - x) <= HANDLE + 3 && Math.abs(p.sy - y) <= HANDLE + 3);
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
  return isBox(l) ? quadBounds(l) : inkBounds(l);      // (ink bounds are kept with the ink: app-design.js)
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
    if (l.board !== id) { if (id) l.board = id; else delete l.board; changed = true; }
  }
  if (boardsTogether()) changed = true;
  if (changed) layersSoon();
  return changed;
}
// A board's layers sit together in the stack, as in Photoshop's artboard groups, so the Layers panel shows each board
// once with all its layers under it. Layers left apart (one moved onto another board, an old project) join their
// board's topmost layer, keeping their order; layers on no board stay where they are. A clip group moves whole, on
// its base's board. true: the stack changed
function boardsTogether() {
  const ls = font.design.layers, units = [];
  let lastRoot = null;
  for (const l of ls) { const r = l.group ? rootGroup(l) : null; if (units.length && (l.clip || (r && r === lastRoot))) units[units.length - 1].push(l); else units.push([l]); lastRoot = r; }      // (a group moves whole: app-groups.js)
  const top = new Map(), kids = new Map();
  units.forEach((u, i) => { const b = u[0].board; if (b) { top.set(b, i); if (!kids.has(b)) kids.set(b, []); kids.get(b).push(...u); } });
  const out = [];
  units.forEach((u, i) => { const b = u[0].board; if (!b) out.push(...u); else if (top.get(b) === i) out.push(...kids.get(b)); });
  if (out.every((l, i) => l === ls[i])) return false;
  ls.splice(0, ls.length, ...out);
  return true;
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
    checkpoint();
    to = newInkLayer(layerName('ink'));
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
function boardCargo(id) {
  const kids = boardKids(id).filter(l => !l.locked);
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
    drag = { k: 'board', id: s.id, handle: h, at: [p.x, p.y], r0: { x: s.x, y: s.y, w: s.w, h: s.h } };
    return true;
  }
  const b = boardLabelAt(p) || (tool === 'board' ? boardAt(p) : null);
  if (b) {
    selectBoard(b.id);
    checkpoint();
    drag = { k: 'board', id: b.id, handle: -1, at: [p.x, p.y], r0: { x: b.x, y: b.y, w: b.w, h: b.h }, cargo: boardCargo(b.id) };
    return true;
  }
  if (tool !== 'board') { clearBoardSel(); return false; }
  checkpoint();
  const nb = { id: layerId('B'), name: boardName(), x: snapPx(p.x), y: snapPx(p.y), w: 0, h: 0, locked: false };
  boardList().push(nb);
  selectBoard(nb.id);
  drag = { k: 'board', id: nb.id, create: true, at: [nb.x, nb.y], r0: { x: nb.x, y: nb.y, w: 0, h: 0 } };
  return true;
}
function boardDragMove(p, e) {
  const b = boardById(drag.id), r = drag.r0;
  if (!b) return;
  if (drag.create || drag.handle >= 0) p = boardSnapPt(p, e, b.id);      // a corner or side drawn onto a guide or another board's edge (app-guides.js)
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
  syncBoardBar();
  drawSoon();
}
function boardDragEnd(d) {
  const b = boardById(d.id), r = d.r0;
  if (b && d.create && (b.w * Z100 < 4 || b.h * Z100 < 4)) {      // a click: a board at the size in the options bar, its corner at the click
    b.w = boardNext[0] / Z100; b.h = boardNext[1] / Z100;
  } else if (!b || (b.x === r.x && b.y === r.y && b.w === r.w && b.h === r.h)) { hist.pop(); syncUndo(); }      // a click only: no history step
  else if (d.cargo) cargoShift(d.cargo, b.x - r.x, b.y - r.y, true);
  adoptLayers();
  syncBoardBar(); draw(); layersSoon(); scheduleSave();
}
function nudgeBoard(dx, dy, big) {
  const b = selBoard();
  if (!b) return false;
  checkpoint();
  const cg = boardCargo(b.id), k = (big ? 10 : 1) / (cg.whole ? 1 : Z100);      // (grid cells: whole units)
  b.x += dx * k; b.y += dy * k;
  cargoShift(cg, dx * k, dy * k, true);
  syncBoardBar(); draw(); scheduleSave();
  return true;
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
function setBoard(b, props) { checkpoint(); Object.assign(b, props); if (props.clip === true) delete b.clip; if ('color' in props && !props.color) delete b.color; adoptLayers(); syncBoardBar(); draw(); layersSoon(); scheduleSave(); }

/* ----- export: one board at its own pixel size, white, with its own visible layers ----- */
// the board PNG / SVG exports take when the design has any: the selected one, else the one in the middle of the view, else the first
function boardToExport() { return (font.design.boards || []).length ? layoutBoard() : null; }
async function exportBoardPNG(b, scale = 1) {
  if (await mediaAllReady() < 0) return toast('Not exported: some pictures are still loading, try again in a moment');      // (none left out)
  const [pw, ph] = boardPx(b), out = document.createElement('canvas');
  if (pw * ph * scale * scale > 64e6) scale = Math.sqrt(64e6 / (pw * ph));      // (a canvas this browser can still make)
  out.width = Math.max(1, Math.round(pw * scale)); out.height = Math.max(1, Math.round(ph * scale));
  const g = out.getContext('2d'), ppu = Z100 * scale;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, out.width, out.height);
  g.setTransform(ppu, 0, 0, ppu, -b.x * ppu, -b.y * ppu);
  adoptLayers();
  drawDesignLayers(g, true, b.id);
  const name = fileBase() + '-' + b.name.replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-') + '.png';
  out.toBlob(blob => {
    if (!blob) return toast('Could not export: a picture on the canvas blocks it');
    download(blob, name, 'image/png');
    toast(`Exported ${out.width} × ${out.height} px to ${name}`);
  }, 'image/png');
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
function bbNum(label, title, get, set, disabled) {
  const input = Object.assign(document.createElement('input'), { type: 'number', min: 1, step: 1, value: get(), title, disabled: !!disabled });
  input.setAttribute('aria-label', title);
  input.addEventListener('change', () => { const v = Math.round(+input.value); if (!Number.isFinite(v) || v < 1) { input.value = get(); return; } set(Math.min(v, 30000)); });
  input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') input.blur(); });
  const lab = document.createElement('label'); lab.className = 'tb-num'; lab.title = title;
  const s = document.createElement('span'); s.textContent = label;
  lab.append(s, input);
  return lab;
}
function bbPreset(w, h, set, disabled) {
  const sel = document.createElement('select');
  sel.title = 'Resolution'; sel.setAttribute('aria-label', 'Resolution'); sel.disabled = !!disabled;
  const match = BOARD_PRESETS.findIndex(([pw, ph]) => (pw === w && ph === h) || (pw === h && ph === w));
  const opt = (v, t) => Object.assign(document.createElement('option'), { value: v, textContent: t });
  if (match < 0) sel.append(opt('', 'Custom'));
  BOARD_PRESETS.forEach(([pw, ph, name], i) => sel.append(opt(i, `${name}  ${pw}×${ph}`)));
  sel.value = match < 0 ? '' : String(match);
  sel.addEventListener('change', () => { const p = BOARD_PRESETS[+sel.value]; if (!p) return; const port = h > w && p[0] > p[1]; set(port ? p[1] : p[0], port ? p[0] : p[1]); });
  return sel;
}
function syncBoardBar() {
  const b = selBoard(), show = designing() && (tool === 'board' || (tool === 'move' && !!b));
  boardBar.hidden = !show;
  const df = $('#dFocus'); if (df) df.hidden = show && !!b;      // a selected board carries Focus on this bar; the bottom bar's button comes back otherwise
  if (!show || (boardBar.contains(document.activeElement) && document.activeElement.matches('input, select'))) return;
  const remember = (w, h) => { boardNext = [w, h]; try { localStorage.setItem(BOARD_UI_KEY, JSON.stringify({ w, h })); } catch (e) { /* storage off */ } };
  if (!b) {                             // no board selected: the size a click places
    const [w, h] = boardNext, set = (nw, nh) => { remember(nw, nh); syncBoardBar(); };
    boardBar.replaceChildren(bbPreset(w, h, set),
      bbNum('W', 'New artboard width (px)', () => w, v => set(v, h)), bbNum('H', 'New artboard height (px)', () => h, v => set(w, v)),
      bbButton('swap', 'Portrait / landscape', () => set(h, w)));
    return;
  }
  const [w, h] = boardPx(b), lk = b.locked;
  const size = (nw, nh) => { remember(nw, nh); setBoard(b, { w: nw / Z100, h: nh / Z100 }); };
  const name = Object.assign(document.createElement('input'), { type: 'text', value: b.name, title: 'Artboard name', maxLength: 40, className: 'bb-name' });
  name.setAttribute('aria-label', 'Artboard name');
  name.addEventListener('change', () => { const v = name.value.trim(); if (v && v !== b.name) setBoard(b, { name: v }); else name.value = b.name; });
  name.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') name.blur(); });
  const cb = bbButton('color', 'Colour label: ' + ((BOARD_COLORS.find(c => c[0] === b.color) || [])[1] || 'none'), () => { const r = cb.getBoundingClientRect(); boardColorMenu(b, r.left, r.bottom + 4); });
  cb.classList.add('bb-color');
  boardBar.replaceChildren(name, cb, bbPreset(w, h, size, lk),
    bbNum('W', 'Width (px)', () => w, v => size(v, h), lk), bbNum('H', 'Height (px)', () => h, v => size(w, v), lk),
    bbButton('swap', 'Portrait / landscape', () => size(h, w), undefined, lk),
    bbButton('clip', b.clip !== false ? 'Clip content: its layers are cut at the edge (click to let them show past it)' : 'Clip content', () => setBoard(b, { clip: b.clip === false }), b.clip !== false),
    bbButton(lk ? 'lock' : 'unlock', lk ? 'Size locked: click to allow resizing' : 'Lock size', () => setBoard(b, { locked: !lk }), lk),
    bbButton('focus', 'Focus artboards: dark canvas round them', toggleBoardFocus, !!ui.boardFocus),
    bbButton('export', `Export PNG (${w} × ${h} px)`, () => exportBoardPNG(b)),
    bbButton('remove', 'Delete artboard', () => deleteBoard(b.id)));
}
