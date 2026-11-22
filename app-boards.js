/* Typegen app: artboards in design mode: white frames on the endless canvas, each a fixed size in pixels.
   Shares one scope with the other app files (classic scripts, loaded in order by index.html; see app.js).
   font.design.boards = [{ id, name, x, y, w, h, locked }] in canvas units (1 unit = Z100 px at 100%), drawn behind
   every layer: app-design.js paintDesignBackground calls boardsBackground, drawDesignOverlay calls drawBoardsOverlay.
   The Artboard tool (F): drag on empty canvas to draw one, click to place one at the size in the options bar, drag a
   board's body or name to move it, its handles to resize it (Shift: keep its shape). With the Move tool a board's
   name moves it. A locked board keeps its size (it can still be moved).
*/
'use strict';

/* ---------------- artboards ---------------- */
let boardSel = null;                    // id of the selected artboard, or null
const BOARD_PRESETS = [
  [1080, 1080, 'Square'], [1080, 1350, 'Portrait 4:5'], [1080, 1920, 'Story 9:16'], [1920, 1080, 'HD'], [3840, 2160, '4K'],
  [1200, 630, 'Banner'], [512, 512, 'Icon'], [2480, 3508, 'A4 300 dpi'], [2550, 3300, 'Letter 300 dpi'],
];
const BOARD_UI_KEY = 'typegen.board.v1';
let boardNext = [1080, 1080];           // the size a click with the Artboard tool places
try { const o = JSON.parse(localStorage.getItem(BOARD_UI_KEY)); if (o && o.w > 0 && o.h > 0) boardNext = [o.w, o.h]; } catch (e) { /* storage off */ }
const boardList = () => font.design.boards || (font.design.boards = []);
const boardById = id => boardList().find(b => b.id === id) || null;
const selBoard = () => (designing() && boardSel && boardById(boardSel)) || null;
const snapPx = v => Math.round(v * Z100) / Z100;
const boardPx = b => [Math.round(b.w * Z100), Math.round(b.h * Z100)];
function clearBoardSel() { if (boardSel) { boardSel = null; syncBoardBar(); } }
function selectBoard(id) { boardSel = id; if (id && designSel) { designSel = null; layersSoon(); } syncBoardBar(); draw(); }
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

/* ----- background: darker pasteboard with the grid drawn light outside, white boards with the line grid inside ----- */
function boardsBackground(c, dark) {
  c.fillStyle = dark ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.16)';
  c.fillRect(0, 0, cw, chh);
  if (ui.showGrid) designGrid(c, dark, 'outside');
  for (const b of boardList()) {
    const [x, y, w, h] = boardScreen(b);
    if (x > cw || y > chh || x + w < 0 || y + h < 0) continue;
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.22)'; c.shadowBlur = 8; c.shadowOffsetY = 1;
    c.fillStyle = '#ffffff';
    c.fillRect(x, y, w, h);
    c.restore();
    if (ui.showGrid) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); designGrid(c, false, 'lines'); c.restore(); }
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1;      // a crisp edge: where the frame ends, grid on or off
    c.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  }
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
  ctx.save();
  ctx.font = BOARD_FONT; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  for (const b of bs) {
    const [x, y, w, h] = boardScreen(b), on = s === b;
    if (x > cw || y - 20 > chh || x + w < 0 || y + h < 0) continue;
    ctx.fillStyle = on ? '#0d99ff' : dark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.55)';
    ctx.fillText(b.name, x, y - 6);
    if (b.locked) {                     // a small padlock after the name
      const lx = x + ctx.measureText(b.name).width + 5, ly = y - 14;
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1;
      ctx.fillRect(lx, ly + 3.5, 7, 5);
      ctx.beginPath(); ctx.arc(lx + 3.5, ly + 3.5, 2.2, Math.PI, 0); ctx.stroke();
    }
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
    drag = { k: 'board', id: b.id, handle: -1, at: [p.x, p.y], r0: { x: b.x, y: b.y, w: b.w, h: b.h } };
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
  if (drag.create) {
    let x1 = snapPx(p.x), y1 = snapPx(p.y);
    if (e.shiftKey) { const d = Math.max(Math.abs(x1 - r.x), Math.abs(y1 - r.y)); x1 = r.x + Math.sign(x1 - r.x || 1) * d; y1 = r.y + Math.sign(y1 - r.y || 1) * d; }
    b.x = Math.min(r.x, x1); b.y = Math.min(r.y, y1); b.w = Math.abs(x1 - r.x); b.h = Math.abs(y1 - r.y);
  } else if (drag.handle < 0) {
    b.x = snapPx(r.x + p.x - drag.at[0]); b.y = snapPx(r.y + p.y - drag.at[1]);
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
  syncBoardBar(); draw(); scheduleSave();
}
function nudgeBoard(dx, dy, big) {
  const b = selBoard();
  if (!b) return false;
  checkpoint();
  b.x += dx * (big ? 10 : 1) / Z100; b.y += dy * (big ? 10 : 1) / Z100;
  syncBoardBar(); draw(); scheduleSave();
  return true;
}
function deleteBoard(id) {
  const bs = boardList(), i = bs.findIndex(b => b.id === id);
  if (i < 0) return;
  checkpoint();
  const [gone] = bs.splice(i, 1);
  if (boardSel === id) boardSel = null;
  toast(`Deleted “${gone.name}” (Ctrl Z brings it back)`);
  syncBoardBar(); draw(); scheduleSave();
}
function setBoard(b, props) { checkpoint(); Object.assign(b, props); syncBoardBar(); draw(); scheduleSave(); }

/* ----- export: one board at its own pixel size, white, with every visible layer cut to it ----- */
function exportBoardPNG(b, scale = 1) {
  const [pw, ph] = boardPx(b), out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(pw * scale)); out.height = Math.max(1, Math.round(ph * scale));
  const g = out.getContext('2d'), ppu = Z100 * scale;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, out.width, out.height);
  g.setTransform(ppu, 0, 0, ppu, -b.x * ppu, -b.y * ppu);
  drawDesignLayers(g, true);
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
  export: '<path d="M8 2v8M5 5l3-3 3 3"/><path d="M2.5 10v3.5h11V10"/>',
  remove: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9"/>',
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
  boardBar.replaceChildren(name, bbPreset(w, h, size, lk),
    bbNum('W', 'Width (px)', () => w, v => size(v, h), lk), bbNum('H', 'Height (px)', () => h, v => size(w, v), lk),
    bbButton('swap', 'Portrait / landscape', () => size(h, w), undefined, lk),
    bbButton(lk ? 'lock' : 'unlock', lk ? 'Size locked: click to allow resizing' : 'Lock size', () => setBoard(b, { locked: !lk }), lk),
    bbButton('export', `Export PNG (${w} × ${h} px)`, () => exportBoardPNG(b)),
    bbButton('remove', 'Delete artboard', () => deleteBoard(b.id)));
}
