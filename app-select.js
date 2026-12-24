/* Typegen app: pixel selections, as Photoshop's, in design mode. One selection for the whole canvas, on no layer, shown by
   marching ants, made with:
     marquee   rectangle, ellipse, single row, single column (M)
     lasso     freehand, polygonal, magnetic (Shift L)
     object    Object selection (hover lights a thing, click takes it; or a box or lasso round it), Quick selection,
               Magic wand, Selection brush (Shift W)
   Each: new, add (Shift), take away (Alt), keep the overlap (Shift Alt). Select menu: All, Deselect, Reselect, Inverse,
   Subject, Colour range, Modify, Grow, Similar, Transform selection, Select and mask, Save / Load selection, hide the edges.
   What it is for: a layer mask (the mask button), an adjustment layer's mask, Layer via copy / cut (Ctrl J, Ctrl Shift J),
   copy / cut / paste of pixels, Delete (hides them on any kind of layer: a mask, never destroyed), Fill, Stroke,
   Content-aware fill, and mask painting kept inside it.
   Data: a selection is immutable { id, cv (its alpha is how much is selected), hard (cv cut at half, for the ants), x, y (units),
   k (px per unit), w, h, b: its bounds }, kept for the session in PSEL; font.design.pxsel names the one in use, so undo and
   redo carry it like everything else. Saved selections (font.design.channels) and masks made from one keep their pixels
   in the media store as 'sel:<id>' (as picture selections do) and in project files.
   The pixels are read by pselSource: the layer under the press, or all layers as they show. Maths: pixsel.js (TGPixSel).
   Loaded early (its keys and presses come before the other tools'); what it wraps is wrapped once everything is loaded.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js pixsel,pixsel-object */
'use strict';

/* ---------------- the selection ---------------- */
const PSEL = new Map();                 // id -> selection
const PSEL_MAX = 16e6, PSEL_KEEP = 80;
let pselSeq = 0, pselLast = null;       // (pselLast: for Reselect)
const pselUi = { mode: 'new', feather: 0, aa: true, tol: 32, contiguous: true, all: false, size: 40, hard: 0.8, objBy: 'rect', objAll: false, shown: true };
const pselNow = () => (designing() && font.design.pxsel && PSEL.get(font.design.pxsel)) || null;
const PSEL_SLOTS = { marquee: ['mrect', 'moval', 'mrow', 'mcol'], lassos: ['lasso', 'plasso', 'mlasso'], objects: ['osel', 'qsel', 'wand', 'sbrush'] };
const PSEL_TOOLS = Object.values(PSEL_SLOTS).flat();
const pselTool = () => designing() && PSEL_TOOLS.includes(tool);
const pselCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const pselCtx = c => c.getContext('2d', { willReadFrequently: true });
// px per unit: the 100 % size times a power of two (so selections made at one scale lie on one pixel grid), at least
// `want` where the area allows
function pselK(want, w, h) {
  let n = clamp(Math.ceil(Math.log2(Math.max(want, 0.5) / Z100) - 1e-6), -5, 6);
  while (n > -8 && w * h * Math.pow(Z100 * Math.pow(2, n), 2) > PSEL_MAX) n--;
  return Z100 * Math.pow(2, n);
}
// a box of units on the grid of k: { x, y, k, cv, g (units -> pixels already set) }
function pselRoom(b, k) {
  const x = Math.floor(b[0] * k - 1) / k, y = Math.floor(b[1] * k - 1) / k, cv = pselCanvas(b[2] * k - x * k + 1, b[3] * k - y * k + 1), g = pselCtx(cv);
  g.setTransform(k, 0, 0, k, -x * k, -y * k);
  g.imageSmoothingQuality = 'high';
  return { x, y, k, cv, g };
}
const pselAlpha = (c, n = c.width * c.height) => { const d = pselCtx(c).getImageData(0, 0, c.width, c.height).data, a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = d[i * 4 + 3]; return a; };
function pselFromBytes(a, w, h) { const c = pselCanvas(w, h), g = pselCtx(c), im = g.createImageData(w, h), d = im.data; for (let i = 0; i < a.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = a[i]; } g.putImageData(im, 0, 0); return c; }
// a canvas whose alpha is a selection -> the selection itself, cut to its pixels (null: nothing in it)
function pselMake(r) {
  const w = r.cv.width, h = r.cv.height, a = pselAlpha(r.cv), b = TGPixSel.bounds(a, w, h, 2);
  if (!b) return null;
  const W = b[2] - b[0], H = b[3] - b[1], out = new Uint8Array(W * H), hb = new Uint8Array(W * H);
  let soft = false, half = false;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = a[(y + b[1]) * w + x + b[0]], i = y * W + x; out[i] = v; hb[i] = v > 127 ? 255 : 0; if (v > 0 && v < 255) soft = true; if (v > 127) half = true; }
  const cv2 = pselFromBytes(out, W, H), s = { id: 'P' + Date.now().toString(36) + (pselSeq++).toString(36), cv: cv2, hard: soft ? pselFromBytes(hb, W, H) : cv2, x: r.x + b[0] / r.k, y: r.y + b[1] / r.k, k: r.k, w: W / r.k, h: H / r.k, faint: !half };
  s.b = [s.x, s.y, s.x + s.w, s.y + s.h];
  return s;
}
const pselDraw = (g, s, hard) => g.drawImage(hard ? s.hard : s.cv, s.x, s.y, s.w, s.h);
// the new area joined to the selection there is, by mode: 'new' | 'add' | 'sub' | 'int'
function pselJoin(cur, add, mode) {
  if (mode === 'new' || !cur) return mode === 'sub' || mode === 'int' ? null : add;
  if (!add) return mode === 'int' ? null : cur;
  const b = mode === 'add' ? [Math.min(cur.b[0], add.b[0]), Math.min(cur.b[1], add.b[1]), Math.max(cur.b[2], add.b[2]), Math.max(cur.b[3], add.b[3])] : cur.b;
  const r = pselRoom(b, pselK(Math.max(cur.k, add.k), b[2] - b[0], b[3] - b[1]));
  pselDraw(r.g, cur);
  r.g.globalCompositeOperation = mode === 'add' ? 'source-over' : mode === 'sub' ? 'destination-out' : 'destination-in';
  pselDraw(r.g, add);
  return pselMake(r);
}
// put it in use (one undo step); null: deselect
function pselPut(s, quiet) {
  const was = pselNow();
  if (!s && !was) return;
  if (was) pselLast = was.id;
  const same = POB && POB.stamp === fxRev;
  checkpoint();
  if (s) { PSEL.set(s.id, s); font.design.pxsel = s.id; } else delete font.design.pxsel;
  while (PSEL.size > PSEL_KEEP) { const k = PSEL.keys().next().value; if (k === font.design.pxsel || k === pselLast) { const v = PSEL.get(k); PSEL.delete(k); PSEL.set(k, v); } else PSEL.delete(k); }
  if (s && s.faint && !quiet) toast('Less than half selected: the edge is not shown');
  pselChanged();
  if (same && POB) POB.stamp = fxRev;   // (a selection changes no pixels: what was read still holds)
}
function pselChanged() { draw(); pselBar(); scheduleSave(); }
function pselAdd(area, mode) {
  const s = pselJoin(pselNow(), area, mode);
  if (!s && !area && mode === 'new') return pselPut(null);
  if (!s) { if (pselNow()) { pselPut(null); toast('No pixels are selected'); } return; }
  pselPut(s);
}
// an area drawn by `paint(g)` (units) inside box b
function pselArea(b, paint, feather = pselUi.feather) {
  const f = feather / Z100 * 2.2, B = [b[0] - f, b[1] - f, b[2] + f, b[3] + f], cur = pselNow();
  const r = pselRoom(B, pselK(Math.max(view.z * dpr, Z100, cur ? cur.k : 0), B[2] - B[0], B[3] - B[1]));
  r.g.fillStyle = '#fff';
  paint(r.g);
  if (!pselUi.aa) { const a = pselAlpha(r.cv), n = r.cv.width, m = pselFromBytes(a.map(v => (v > 127 ? 255 : 0)), n, r.cv.height); r.cv = m; }
  if (feather > 0) { const c = pselCanvas(r.cv.width, r.cv.height), g = pselCtx(c); g.filter = `blur(${feather / Z100 * r.k}px)`; g.drawImage(r.cv, 0, 0); r.cv = c; }
  return pselMake(r);
}
const pselPolyBox = p => { const xs = p.map(q => q[0]), ys = p.map(q => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const pselPoly = (pts, feather) => (pts.length < 3 ? null : pselArea(pselPolyBox(pts), g => { g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.fill('evenodd'); }, feather));
// bytes worked out on a source's pixels -> an area on the canvas
function pselOnSource(src, a, w = src.w, h = src.h) {
  const b = TGPixSel.bounds(a, w, h, 2);
  if (!b) return null;
  const M = src.M, sx = src.w / w, sy = src.h / h, at = (x, y) => [M[0] * x * sx + M[2] * y * sy + M[4], M[1] * x * sx + M[3] * y * sy + M[5]];
  const B = pselPolyBox([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(q => at(q[0], q[1])));
  const r = pselRoom(B, pselK(1 / Math.max(1e-9, Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) * Math.sqrt(sx * sy)), B[2] - B[0], B[3] - B[1]));
  r.g.transform(M[0] * sx, M[1] * sx, M[2] * sy, M[3] * sy, M[4], M[5]);
  r.g.drawImage(pselFromBytes(a, w, h), 0, 0);
  return pselMake(r);
}
// the selection as bytes on a source's pixels
function pselBytesOn(src, s, w = src.w, h = src.h) {
  const c = pselCanvas(w, h), g = pselCtx(c), M = src.M, det = M[0] * M[3] - M[1] * M[2] || 1e-9, kx = w / src.w, ky = h / src.h;
  g.setTransform(M[3] / det * kx, -M[1] / det * ky, -M[2] / det * kx, M[0] / det * ky, (M[2] * M[5] - M[3] * M[4]) / det * kx, (M[1] * M[4] - M[0] * M[5]) / det * ky);
  pselDraw(g, s);
  return pselAlpha(c);
}

/* ---------------- the pixels a tool reads ---------------- */
// { cv, w, h, M: [a b c d e f] its pixels -> units, key, layer (a picture read from its own file), data(), at(x, y) }
const PSRC = new Map();
const PSRC_SIDE = 2200;
function pselSrc(cv2, M, key, layer) {
  const det = M[0] * M[3] - M[1] * M[2] || 1e-9;
  const s = { cv: cv2, w: cv2.width, h: cv2.height, M, key, layer, at: (x, y) => { const dx = x - M[4], dy = y - M[5]; return [(M[3] * dx - M[2] * dy) / det, (M[0] * dy - M[1] * dx) / det]; }, data: () => s._d || (s._d = pselCtx(cv2).getImageData(0, 0, cv2.width, cv2.height).data) };
  PSRC.set(key, s);
  while (PSRC.size > 3) PSRC.delete(PSRC.keys().next().value);
  return s;
}
const pselPicOk = l => !!(l && l.kind === 'media' && l.media.type === 'image' && l.visible && (MEDIA.get(l.media.id) || {}).status === 'ready' && !warpOf(l) && !meshOf(l));
function pselPicSource(l) {
  const m = MEDIA.get(l.media.id), img = m.img, pw = img.naturalWidth || img.width, ph = img.naturalHeight || img.height, k = Math.min(1, PSRC_SIDE / Math.max(pw, ph));
  const key = ['pic', l.media.id, l.x, l.y, l.w, l.h, l.rot || 0, l.skx || 0, l.sky || 0, !!l.flipX, !!l.flipY].join('|');
  if (PSRC.has(key)) return PSRC.get(key);
  const c = pselCanvas(Math.round(pw * k), Math.round(ph * k)), at = (u, v) => tfPoint(l, l.x + (l.flipX ? 1 - u : u) * l.w, l.y + (l.flipY ? 1 - v : v) * l.h), o = at(0, 0), ex = at(1, 0), ey = at(0, 1);
  pselCtx(c).drawImage(img, 0, 0, c.width, c.height);
  return pselSrc(c, [(ex[0] - o[0]) / c.width, (ex[1] - o[1]) / c.width, (ey[0] - o[0]) / c.height, (ey[1] - o[1]) / c.height, o[0], o[1]], key, l);
}
// what shows, as one picture: the artboard at p, else the whole design, else (too big for its detail) the part in view
function pselAllSource(p) {
  const bd = p && typeof boardAt === 'function' ? boardAt(p) : null, d = designBox(), vis = [-view.x / view.z, -view.y / view.z, (cw - view.x) / view.z, (chh - view.y) / view.z];
  let b = bd ? [bd.x, bd.y, bd.x + bd.w, bd.y + bd.h] : d || vis;
  if (!bd) b = [b[0] - 1, b[1] - 1, b[2] + 1, b[3] + 1];
  let k = Math.min(PSRC_SIDE / Math.max(b[2] - b[0], b[3] - b[1]), Math.max(Z100 * 2, view.z * dpr));
  if (k < Math.min(Z100, view.z * dpr) * 0.5) { b = vis; k = Math.min(PSRC_SIDE / Math.max(b[2] - b[0], b[3] - b[1]), view.z * dpr); }
  const key = ['all', bd ? bd.id : '', b.join(), k, fxRev, hist.length].join('|');
  if (PSRC.has(key)) return PSRC.get(key);
  const c = pselCanvas((b[2] - b[0]) * k, (b[3] - b[1]) * k), g = pselCtx(c), bg = bd ? '#ffffff' : font.design.bg;
  if (bg && bg !== 'transparent') { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
  g.setTransform(k, 0, 0, k, -b[0] * k, -b[1] * k);
  drawDesignLayers(g, true, bd ? bd.id : undefined);
  return pselSrc(c, [1 / k, 0, 0, 1 / k, b[0], b[1]], key, null);
}
function pselLayerSource(l) {
  if (pselPicOk(l)) return pselPicSource(l);
  const key = ['lay', l.id, fxRev, hist.length].join('|');
  if (PSRC.has(key)) return PSRC.get(key);
  const pic = layersPicture([l.id]);
  if (!pic) return null;
  const k = Math.min(1, PSRC_SIDE / Math.max(pic.canvas.width, pic.canvas.height)), c = pselCanvas(Math.round(pic.canvas.width * k), Math.round(pic.canvas.height * k));
  pselCtx(c).drawImage(pic.canvas, 0, 0, c.width, c.height);
  return pselSrc(c, [pic.w / c.width, 0, 0, pic.h / c.height, pic.x, pic.y], key, l);
}
// Sample all layers: everything; else the current layer when it is pressed, the top layer there when it is not
function pselLayerAt(p) { const cur = currentLayer(), stack = pickStack(p).filter(l => l.visible && !l.adjust); return cur && !cur.adjust && cur.visible && stack.includes(cur) ? cur : stack[0] || null; }
function pselSource(p) {
  if (pselUi.all) return pselAllSource(p);
  const l = pselLayerAt(p);
  return (l && pselLayerSource(l)) || pselAllSource(p);
}

/* ---------------- marching ants ---------------- */
// on a canvas of their own over the design, so they move without the design being painted again
const antsCv = document.createElement('canvas');
antsCv.id = 'antsCv'; antsCv.setAttribute('aria-hidden', 'true'); antsCv.hidden = true;
cv.after(antsCv);
const antsEdge = document.createElement('canvas'), antsTmp = document.createElement('canvas');
let antsKey = '', antsTimer = 0, antsPhase = 0, antsPat = null;
function pselAnts() {
  const s = pselNow(), on = !!s && pselUi.shown && !s.faint && !PSM && !PST && !(typeof F3D !== 'undefined' && F3D);
  if (antsCv.hidden !== !on) antsCv.hidden = !on;
  if (!on) { antsKey = ''; clearInterval(antsTimer); antsTimer = 0; return; }
  const key = [s.id, view.x, view.y, view.z, cv.width, cv.height].join('|');
  if (key !== antsKey) {
    antsKey = key;
    for (const c of [antsCv, antsEdge, antsTmp]) if (c.width !== cv.width || c.height !== cv.height) { c.width = cv.width; c.height = cv.height; }
    const t = antsTmp.getContext('2d'), e = antsEdge.getContext('2d'), o = Math.max(1, Math.round(dpr));
    t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, antsTmp.width, antsTmp.height);
    t.setTransform(dpr * view.z, 0, 0, dpr * view.z, dpr * view.x, dpr * view.y);
    t.imageSmoothingEnabled = view.z * dpr < s.k * 1.01;
    pselDraw(t, s, true);
    e.setTransform(1, 0, 0, 1, 0, 0); e.globalCompositeOperation = 'source-over'; e.clearRect(0, 0, antsEdge.width, antsEdge.height);
    for (const [x, y] of [[o, 0], [-o, 0], [0, o], [0, -o]]) e.drawImage(antsTmp, x, y);
    e.globalCompositeOperation = 'destination-out'; e.drawImage(antsTmp, 0, 0);
    pselAntsPaint();
  }
  if (!antsTimer && !document.documentElement.classList.contains('no-motion') && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) antsTimer = setInterval(() => { if (document.hidden || !pselNow()) return; antsPhase = (antsPhase + 1) % 8; pselAntsPaint(); }, 110);
}
function pselAntsPaint() {
  const g = antsCv.getContext('2d'), n = 8 * Math.max(1, Math.round(dpr));
  if (!antsPat || antsPat.n !== n) { const c = pselCanvas(n, n), q = c.getContext('2d'), im = q.createImageData(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = (x + y) % n < n / 2 ? 0 : 255, i = (y * n + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } q.putImageData(im, 0, 0); antsPat = { n, p: g.createPattern(c, 'repeat') }; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy';
  antsPat.p.setTransform(new DOMMatrix([1, 0, 0, 1, antsPhase * n / 8, 0]));
  g.fillStyle = antsPat.p; g.fillRect(0, 0, antsCv.width, antsCv.height);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(antsEdge, 0, 0);
}

/* ---------------- the tools on the canvas ---------------- */
let PSD = null;                         // the drag in hand: { k, mode, p0, p, pts, … }
let PLY = null;                         // a polygonal or magnetic lasso being drawn: { tool, mode, pts, live, sc, src }
let POB = null;                         // Object selection: { key, src, who, embed, p, hover: the lit thing { a: its mask, u, v }, … }
const pselMode = (e, at) => (!pselNow() ? 'new' : e.shiftKey && e.altKey ? 'int' : e.shiftKey ? 'add' : e.altKey ? 'sub' : pselUi.mode);
function pselInside(p) {
  const s = pselNow();
  if (!s || p.x < s.b[0] || p.y < s.b[1] || p.x >= s.b[2] || p.y >= s.b[3]) return false;
  return pselCtx(s.hard).getImageData(Math.floor((p.x - s.x) * s.k), Math.floor((p.y - s.y) * s.k), 1, 1).data[3] > 127;
}
const pselBusy = () => !!((typeof RT !== 'undefined' && RT) || (typeof SEL !== 'undefined' && SEL) || (typeof ERASE !== 'undefined' && ERASE) || (typeof SURF !== 'undefined' && SURF) || LM || (typeof F3D !== 'undefined' && F3D) || textEd);
addEventListener('pointerdown', e => {
  if (e.target !== cv || spaceDown || zoomKey || e.button > 0 || !designing()) return;
  if (PCR) { e.stopImmediatePropagation(); e.preventDefault(); return pcrPick(e); }
  if (PST) { e.stopImmediatePropagation(); e.preventDefault(); return pstDown(e); }
  if (PSM) { e.stopImmediatePropagation(); e.preventDefault(); return; }
  if (!pselTool() || pselBusy()) return;
  e.stopImmediatePropagation(); e.preventDefault();
  closePop();
  const p = gpos(e), mode = pselMode(e);
  if (tool === 'plasso' || tool === 'mlasso') return plyClick(p, e, mode);
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* (a synthetic pointer, in the UI tests) */ }
  const s0 = [e.clientX, e.clientY];
  if (['mrect', 'moval', 'mrow', 'mcol', 'lasso'].includes(tool) && mode === 'new' && pselNow() && pselInside(p)) { PSD = { k: 'shift', s: pselNow(), p0: p, p, s0 }; return; }
  if (tool === 'mrow' || tool === 'mcol') { PSD = { k: 'line', mode, p0: p, p, s0 }; return draw(); }
  if (tool === 'mrect' || tool === 'moval') { PSD = { k: 'box', mode, p0: p, p, s0, sh0: e.shiftKey && !!pselNow(), al0: e.altKey && !!pselNow(), e }; return; }
  if (tool === 'lasso') { PSD = { k: 'lasso', mode, pts: [[p.x, p.y]], s0 }; return; }
  if (tool === 'osel') { PSD = { k: 'obj', mode, p0: p, p, pts: [[p.x, p.y]], s0 }; pobLoad(p); return; }
  if (tool === 'wand') return pselWand(p, mode);
  const src = tool === 'qsel' ? pselSource(p) : null;
  if (tool === 'qsel') { if (!src) return; qselStart(src, p, pselNow() && mode === 'new' ? 'add' : mode); return; }
  PSD = { k: 'paint', mode: mode === 'new' && pselNow() ? 'add' : mode, pts: [[p.x, p.y]], s0 };      // (the Selection brush adds; Alt takes away)
  draw();
}, true);
addEventListener('pointermove', e => {
  if (PST && PST.d) { e.stopImmediatePropagation(); return pstMove(e); }
  if (!PSD) {
    if (e.target !== cv || !pselTool() || pselBusy() || spaceDown || (typeof drag !== 'undefined' && drag)) return;
    const p = gpos(e);
    pselHover = p;
    if (PLY) { plyMove(p); return drawSoon(); }
    if (tool === 'osel') pobHover(p);
    if (tool === 'qsel' || tool === 'sbrush') drawSoon();
    return;                             // (the cursor: canvasCursor, app-cursors.js)
  }
  e.stopImmediatePropagation();
  const d = PSD;
  for (const ev of (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e])) {
    const p = gpos(ev);
    d.p = p;
    if (d.pts) { const q = d.pts[d.pts.length - 1]; if (Math.hypot(p.x - q[0], p.y - q[1]) * view.z >= 1.5) d.pts.push([p.x, p.y]); }
    if (d.k === 'quick') qselPaint(d, p);
  }
  d.e = e; d.moved = d.moved || Math.hypot(e.clientX - d.s0[0], e.clientY - d.s0[1]) > 3;
  pselHover = d.p;
  drawSoon();
}, true);
let pselHover = null;
function pselBoxOf(d) {
  const e = d.e || {};
  if (!e.shiftKey) d.sh0 = false;
  if (!e.altKey) d.al0 = false;
  let dx = d.p.x - d.p0.x, dy = d.p.y - d.p0.y;
  if (e.shiftKey && !d.sh0) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
  const mid = e.altKey && !d.al0, x0 = mid ? d.p0.x - dx : d.p0.x, y0 = mid ? d.p0.y - dy : d.p0.y, x1 = d.p0.x + dx, y1 = d.p0.y + dy;
  const sn = v => Math.round(v * Z100) / Z100;      // (whole pixels, as Photoshop's marquees)
  return [sn(Math.min(x0, x1)), sn(Math.min(y0, y1)), sn(Math.max(x0, x1)), sn(Math.max(y0, y1))];
}
// what single row / column runs across: the artboard, else the design
const pselSpan = p => { const b = typeof boardAt === 'function' && boardAt(p), d = b ? [b.x, b.y, b.x + b.w, b.y + b.h] : designBox(); return d || [-view.x / view.z, -view.y / view.z, (cw - view.x) / view.z, (chh - view.y) / view.z]; };
function pselLine(d) { const q = pselSpan(d.p), f = v => Math.floor(v * Z100) / Z100; return tool === 'mrow' ? [q[0], f(d.p.y), q[2], f(d.p.y) + 1 / Z100] : [f(d.p.x), q[1], f(d.p.x) + 1 / Z100, q[3]]; }
function pselUp(e) {
  if (PST && PST.d) { e.stopImmediatePropagation(); PST.d = null; return draw(); }
  const d = PSD;
  if (!d) return;
  e.stopImmediatePropagation();
  PSD = null;
  if (e.type === 'pointercancel') return draw();
  const still = !d.moved;
  if (d.k === 'shift') { if (still) return pselPut(null); return pselMove(d.s, d.p.x - d.p0.x, d.p.y - d.p0.y); }
  if (d.k === 'line') return pselAdd(pselArea(pselLine(d), g => { const b = pselLine(d); g.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); }, 0), d.mode);
  if (d.k === 'box') {
    if (still) { if (d.mode === 'new') pselPut(null); return draw(); }
    const b = pselBoxOf(d);
    if (b[2] - b[0] < 1e-6 || b[3] - b[1] < 1e-6) return draw();
    return pselAdd(pselArea(b, g => { if (tool === 'mrect') g.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); else { g.beginPath(); g.ellipse((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[2] - b[0]) / 2, (b[3] - b[1]) / 2, 0, 0, Math.PI * 2); g.fill(); } }), d.mode);
  }
  if (d.k === 'lasso') { if (still || d.pts.length < 3) { if (d.mode === 'new') pselPut(null); return draw(); } return pselAdd(pselPoly(d.pts), d.mode); }
  if (d.k === 'paint') return pselAdd(pselBrushArea(d.pts), d.mode);
  if (d.k === 'quick') return qselEnd(d);
  if (d.k === 'obj') return pobPick(d, still);
}
addEventListener('pointerup', pselUp, true);
addEventListener('pointercancel', pselUp, true);
// the outline alone moved
function pselMove(s, dx, dy) {
  if (!dx && !dy) return draw();
  const n = { ...s, id: 'P' + Date.now().toString(36) + (pselSeq++).toString(36), x: s.x + Math.round(dx * s.k) / s.k, y: s.y + Math.round(dy * s.k) / s.k };
  n.b = [n.x, n.y, n.x + n.w, n.y + n.h];
  pselPut(n, true);
}

/* ----- the brush's size: [ ] and Alt + scroll ----- */
const sizeSaid = px => { if (typeof cueSay === 'function') cueSay('Size ' + Math.round(px) + ' px', 'size', { ms: 800 }); };
const sizeStep = (w, d, lo, hi) => clamp(Math.round(w + d * Math.max(1, Math.round(w * 0.12))), lo, hi);
function pselSize(d) { pselUi.size = sizeStep(pselUi.size, d, 1, 600); pselBar(); draw(); sizeSaid(pselUi.size); }
// Alt + scroll over the canvas sizes the brush in hand, whichever that is: a mask's, a retouch step's (Clone stamp, Healing,
// Spot healing, Eraser on a picture, Content-aware), Erase's, Quick selection's, the Selection brush's. A tool or a step with
// no brush takes the scroll and does nothing; only a tool that draws ink (or Move, shapes, text…) goes on to the drawing
// brush (app-finish.js). true: the scroll is taken.
function sizeWheel(d) {
  if (LM) { if (LM.tool === 'brush') { LM.w = sizeStep(LM.w, d, 1, 600); lmBar(); draw(); sizeSaid(LM.w); } return true; }
  if (RT) { if (RT_PAINT_MODES.includes(RT.mode)) rtResize(d); return true; }
  if (ERASE) { if (!ERASE.object) { ERASE.size = sizeStep(ERASE.size, d, 3, 300); draw(); sizeSaid(ERASE.size * 2); } return true; }
  if (SEL || SURF) return true;
  if (tool === 'qsel' || tool === 'sbrush') { pselSize(d); return true; }
  if (RT_TOOLS[tool]) { if (tool !== 'eraser' || selMedia()) rtResize(d); return true; }      // (no picture pressed yet: the size it starts with)
  return pselTool() || tool === 'bucket' || tool === 'crop';
}
cv.addEventListener('wheel', e => {
  if (!designing() || !e.altKey || e.ctrlKey || e.metaKey || textEd || (typeof F3D !== 'undefined' && F3D)) return;
  const by = e.deltaY || e.deltaX;      // (some systems turn Alt + scroll sideways)
  if (!sizeWheel(by < 0 ? 1 : by > 0 ? -1 : 0)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (tool === 'qsel' || tool === 'sbrush') pselHover = gpos(e);
}, { capture: true, passive: false });
/* ----- selection brush ----- */
function pselBrushArea(pts) {
  const r = pselUi.size / Z100 / 2, b = pselPolyBox(pts), soft = r * 2 * (1 - pselUi.hard) / 4;
  return pselArea([b[0] - r * 1.5, b[1] - r * 1.5, b[2] + r * 1.5, b[3] + r * 1.5], g => {
    const k = g.getTransform().a;
    g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = Math.max(r * 2 - 2 * soft, r * 0.4);
    if (soft * k > 0.4) g.filter = `blur(${soft * k}px)`;
    g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); if (pts.length === 1) g.lineTo(pts[0][0] + 1e-4, pts[0][1]); g.stroke(); g.filter = 'none';
  }, 0);
}

/* ----- magic wand ----- */
function pselWand(p, mode) {
  const src = pselSource(p), q = src && src.at(p.x, p.y);
  if (!src || q[0] < 0 || q[1] < 0 || q[0] >= src.w || q[1] >= src.h) return mode === 'new' ? pselPut(null) : undefined;
  pselAdd(pselOnSource(src, TGPixSel.flood(src.data(), src.w, src.h, q[0], q[1], pselUi.tol, { contiguous: pselUi.contiguous, antialias: pselUi.aa })), mode);
}

/* ----- quick selection ----- */
const QSEL_SIDE = 720;
function qselStart(src, p, mode) {
  const k = Math.min(1, QSEL_SIDE / Math.max(src.w, src.h)), c = pselCanvas(Math.round(src.w * k), Math.round(src.h * k)), g = pselCtx(c);
  g.drawImage(src.cv, 0, 0, c.width, c.height);
  const cur = pselNow();
  PSD = { k: 'quick', mode, src, kq: c.width / src.w, w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data, fg: new Uint8Array(c.width * c.height), bg: null, s0: [0, 0], moved: true, out: null, last: p, p };
  // taking away: what is not selected already is no use to it
  if (mode === 'sub' && cur) PSD.bg = pselBytesOn(src, cur, c.width, c.height).map(v => (v > 60 ? 0 : 1));
  qselPaint(PSD, p);
}
function qselPaint(d, p) {
  const unit = Math.sqrt(Math.abs(d.src.M[0] * d.src.M[3] - d.src.M[1] * d.src.M[2])), r = Math.max(1, pselUi.size / Z100 / 2 / unit * d.kq), a = d.src.at(d.last.x, d.last.y), b = d.src.at(p.x, p.y), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * d.kq / Math.max(1, r * 0.5)));
  for (let i = 0; i <= n; i++) {
    const cx = (a[0] + (b[0] - a[0]) * i / n) * d.kq, cy = (a[1] + (b[1] - a[1]) * i / n) * d.kq;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(d.h - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(d.w - 1, cx + r); x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r && !(d.bg && d.bg[y * d.w + x])) d.fg[y * d.w + x] = 1;
  }
  d.last = p; d.r = r;
  if (!d.job) d.job = requestAnimationFrame(() => { d.job = 0; qselWork(d); drawSoon(); });
}
function qselWork(d) { d.out = TGPixSel.quick(d.data, d.w, d.h, d.fg, d.bg, Math.round(clamp(d.r * 5, 30, 320))); d.tint = null; }
function qselEnd(d) {
  if (d.job) cancelAnimationFrame(d.job);
  qselWork(d);
  // brought up to the source's size along its own edges
  let a = d.out, w = d.w, h = d.h;
  if (d.src.w > d.w * 1.2) { const up = maskUpsample({ w, h, data: a }, d.src.cv, Math.min(1600, Math.max(d.src.w, d.src.h))); a = TGPixSel.contrast(up.data, 0.5); w = up.w; h = up.h; }
  pselAdd(pselOnSource(d.src, a, w, h), d.mode);
}

/* ----- polygonal and magnetic lasso ----- */
function plyClick(p, e, mode) {
  if (!PLY || PLY.tool !== tool) {
    PLY = { tool, mode, pts: [[p.x, p.y]], marks: [0], live: null };
    if (tool === 'mlasso') {
      const src = pselSource(p) || pselAllSource(p), k = Math.min(1, 1400 / Math.max(src.w, src.h)), c = pselCanvas(Math.round(src.w * k), Math.round(src.h * k)), g = pselCtx(c);
      g.drawImage(src.cv, 0, 0, c.width, c.height);
      PLY.src = src; PLY.k = c.width / src.w;
      PLY.sc = new TGPixSel.Scissors(TGPixSel.edges(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height), c.width, c.height);
      const q = plySnap(p);
      PLY.pts = [plyUnits(q)]; PLY.sc.seed(q[0], q[1]);
    }
    return draw();
  }
  const first = PLY.pts[0];
  if (PLY.pts.length > 2 && Math.hypot(p.x - first[0], p.y - first[1]) * view.z < 8) return plyDone();      // (or a double-click: a press does not say it is one, so below)
  plyFix(p);
  draw();
}
const plyPx = p => { const q = PLY.src.at(p.x, p.y); return [q[0] * PLY.k, q[1] * PLY.k]; };
const plyUnits = q => { const M = PLY.src.M, x = (q[0] + 0.5) / PLY.k, y = (q[1] + 0.5) / PLY.k; return [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; };
const plySnap = p => { const q = plyPx(p), M = PLY.src.M, r = clamp(Math.round(10 / view.z / Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) * PLY.k), 1, 24); return PLY.sc.snap(Math.round(q[0]), Math.round(q[1]), r); };
function plyMove(p) {
  if (PLY.tool === 'plasso') { PLY.live = [[p.x, p.y]]; return; }
  const q = plySnap(p), path = PLY.sc.path(q[0], q[1]);
  PLY.live = path ? path.slice(1).map(plyUnits) : [[p.x, p.y]];
  // far along: an anchor set by itself where the line has settled
  if (path && path.length > 70) { const i = Math.round(path.length * 0.7), a = path[i]; PLY.pts.push(...path.slice(1, i + 1).map(plyUnits)); PLY.marks.push(PLY.pts.length - 1); PLY.sc.seed(a[0], a[1]); PLY.live = path.slice(i + 1).map(plyUnits); }
}
function plyFix(p) {
  if (PLY.tool === 'plasso') PLY.pts.push([p.x, p.y]);
  else { const q = plySnap(p), path = PLY.sc.path(q[0], q[1]); PLY.pts.push(...(path ? path.slice(1).map(plyUnits) : [plyUnits(q)])); PLY.sc.seed(q[0], q[1]); }
  PLY.marks.push(PLY.pts.length - 1); PLY.live = null;
}
function plyBack() {
  if (PLY.marks.length < 2) { PLY = null; return draw(); }
  PLY.marks.pop(); PLY.pts.length = PLY.marks[PLY.marks.length - 1] + 1; PLY.live = null;
  if (PLY.sc) { const q = PLY.src.at(...PLY.pts[PLY.pts.length - 1]); PLY.sc.seed(q[0] * PLY.k, q[1] * PLY.k); }
  draw();
}
cv.addEventListener('dblclick', () => plyDone());
function plyDone() {
  const y = PLY;
  if (!y) return;
  if (y.sc && y.pts.length > 2) { const q = y.src.at(...y.pts[0]), path = y.sc.path(q[0] * y.k, q[1] * y.k); if (path) y.pts.push(...path.slice(1, -1).map(plyUnits)); }      // (closed along the edge)
  PLY = null;
  if (y.pts.length < 3) { if (y.mode === 'new') pselPut(null); return draw(); }
  pselAdd(pselPoly(y.pts), y.mode);
}

/* ----- object selection: the select model (vision.js), read once per picture ----- */
// The picture under the pointer is read by itself when the pointer rests on it (a press reads it too); then the thing under
// the pointer is lit: its outline and a fill in the colour of what a press would do (blue takes, red takes away; subtract and
// overlap fill only what they would change). Show all objects (N, the bar): everything the model finds in the picture, at once.
// Drawn on a canvas of its own (pobCv), so the design is not painted again for it; the words at the pointer, the spinner and
// the moving outline while an object is looked for are cues (app-cues.js).
let POA = null;                         // what is being looked for: { b: its box, pts: a box's or lasso's outline | at: a click's place }
let pobSay = null;                      // { text, until }: said at the pointer for a moment
let pobAt = null, pobTimer = 0;
const POBBAD = new Set();               // pictures the model failed on: not tried again by a hover, only by a press
const POB_REST = 70, POB_READ = 220;    // (ms the pointer rests before a thing is looked for; more before a picture is read)
// what a press at p would read: { who, l } (l null: all layers), or null where a hover reads nothing
function pobWho(p) {
  if (pselUi.all) { const b = typeof boardAt === 'function' && boardAt(p); return { who: 'all:' + (b ? b.id : ''), l: null }; }
  const l = pselLayerAt(p);
  return l ? { who: l.id, l } : null;
}
// the same pixels are the same reading, whatever was selected or undone meanwhile
function pobHash(src) {
  if (src.hash) return src.hash;
  const c = pselCanvas(64, 64), g = pselCtx(c);
  g.imageSmoothingQuality = 'high'; g.drawImage(src.cv, 0, 0, 64, 64);
  let h = 2166136261;
  for (const v of g.getImageData(0, 0, 64, 64).data) h = Math.imul(h ^ v, 16777619);
  return (src.hash = [src.w, src.h, h >>> 0].join('-'));
}
async function pobLoad(p, quiet) {
  const w = pobWho(p), src = pselSource(p);
  if (!src) return null;
  const key = src.layer && pselPicOk(src.layer) ? src.layer.media.id : 'psel:' + pobHash(src), who = w ? w.who : 'all:';
  if (POB && POB.key === key) { Object.assign(POB, { src, who, stamp: fxRev, seen: pobSeen(), quiet: POB.quiet && quiet }); return POB.job; }
  pobStop();
  const st = (POB = { key, src, who, stamp: fxRev, seen: pobSeen(), quiet, embed: null, p: 0, hover: null, seq: 0, seek: 0, scan: null });
  st.job = (async () => {
    try {
      if (!EMBED.has(key)) {
        const job = TGVision.run('selectEmbed', src.cv, { quiet });
        embedKeep(key, job);
        job.catch(() => { if (EMBED.get(key) === job) EMBED.delete(key); });
      }
      pselBar(); pobCue();
      st.embed = await EMBED.get(key);
      POBBAD.delete(st.who);
      pselBar(); pobCue();
      if (POB === st) { pobPaint(); pobScan(); }
      return st;
    } catch (err) {
      POBBAD.add(st.who);
      if (POB === st) POB = null;
      pselBar(); pobCue();
      if (!st.quiet && !(err && err.name === 'DownloadError')) toast('Object selection failed: ' + String(err && err.message || err).replace(/^vision:\s*/, ''), 5000);
      return null;
    }
  })();
  return st.job;
}
const pobReading = () => visStep('selectEmbed', 'Reading the picture');
const pobSeen = () => (designing() ? font.design.layers.filter(l => l.visible !== false).length : 0);
// the picture that was read is gone (deleted, hidden, undone, another project): nothing is read, looked for or said about it
function pobGone() {
  const st = POB;
  if (!st) return;
  const n = pobSeen();
  if (n && (st.src.layer || n >= st.seen) && (st.who.startsWith('all:') || font.design.layers.some(l => l.id === st.who && l.visible !== false))) return;      // (no layer of its own: everything as it shows was read)
  pobStop(); st.seq++; st.gone = true; POB = null; POA = null; clearTimeout(pobTimer);
  pselBar(); pobCue();
}
const pobCue = () => { if (typeof cueSync === 'function') cueSync(); };
const pobIn = (st, p) => { const q = st.src.at(p.x, p.y); return [q[0] / st.src.w, q[1] / st.src.h]; };
const pobIdx = (a, u, v) => clamp((v * a.h) | 0, 0, a.h - 1) * a.w + clamp((u * a.w) | 0, 0, a.w - 1);
const pobOn = (h, u, v) => !!(h && h.a && u >= 0 && v >= 0 && u <= 1 && v <= 1 && h.a.data[pobIdx(h.a, u, v)] > 127);
const pobLive = st => !!st && POB === st && !!st.embed && designing() && tool === 'osel' && !pselBusy() && !PSM && !PST && !PCR;
// what a press does now, with the keys held
const pobMode = () => { const k = typeof CUE_KEYS !== 'undefined' ? CUE_KEYS : {}; return !pselNow() ? 'new' : k.shift && k.alt ? 'int' : k.shift ? 'add' : k.alt ? 'sub' : pselUi.mode; };
// an object's bounds on the canvas (units)
function pobBox(st, h) {
  if (!h.px) h.px = TGPixSel.bounds(h.a.data, h.a.w, h.a.h, 128);
  const M = st.src.M, kx = st.src.w / h.a.w, ky = st.src.h / h.a.h, b = h.px;
  return pselPolyBox([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => [M[0] * x * kx + M[2] * y * ky + M[4], M[1] * x * kx + M[3] * y * ky + M[5]]));
}
const pobSrcCorners = src => [[0, 0], [src.w, 0], [src.w, src.h], [0, src.h]].map(([x, y]) => [src.M[0] * x + src.M[2] * y + src.M[4], src.M[1] * x + src.M[3] * y + src.M[5]]);
function pobLight(st, h) { if (!st) return; st.hover = h; if (h && h.a && h.a.soft) pobFineHover(st, h); pobPaint(); if (typeof cueChip === 'function') cueChip(); }
// the pointer moved: still on the lit thing, on another one already found, or a new one to look for once it rests
function pobHover(p) {
  clearTimeout(pobTimer);
  pobAt = p;
  const st = POB;
  if (pobLive(st) && st.stamp === fxRev) {
    const [u, v] = pobIn(st, p);
    if (pobOn(st.hover, u, v)) return pobPaint();
    const f = pobFound(st, u, v);
    if (f) { st.seq++; st.seek = 0; return pobLight(st, f); }
    if (st.hover) pobLight(st, null);
  }
  pobTimer = setTimeout(() => pobSeek(p), POB_REST);
}
async function pobSeek(p) {
  const can = () => pobAt === p && designing() && tool === 'osel' && !PSD && !POA && !pselBusy();
  if (!can()) return;
  const w = pobWho(p);
  let st = POB;
  if (!w) { if (st) { st.seq++; pobLight(st, null); } return; }
  if (!st || st.who !== w.who || st.stamp !== fxRev) {
    if (POBBAD.has(w.who)) return;
    if (!st || st.who !== w.who) { await new Promise(r => setTimeout(r, POB_READ)); if (!can()) return; }
    if (st) { st.seq++; st.hover = null; pobPaint(); }
    st = await pobLoad(p, true);
  } else if (!st.embed) st = await st.job;
  if (!st || !can() || !pobLive(st)) return;
  const [u, v] = pobIn(st, p);
  if (u < 0 || v < 0 || u > 1 || v > 1) return pobLight(st, null);
  const f = pobFound(st, u, v);
  if (f) return pobLight(st, f);
  const seq = ++st.seq;
  st.seek = performance.now();
  const a = await TGVision.run('selectMask', { embed: st.embed, points: [{ x: u, y: v, on: true }], whole: true }).catch(() => null);
  const fine = a && seq === st.seq ? await pobFine(st, a) : null;
  if (seq === st.seq) st.seek = 0;
  if (!pobLive(st) || seq !== st.seq || pobAt === null || !fine) return;
  const h = { a: fine, u, v };
  h.px = TGPixSel.bounds(fine.data, fine.w, fine.h, 128);
  pobLight(st, h.px ? h : { none: true, u, v });
}
cv.addEventListener('pointerleave', () => { clearTimeout(pobTimer); pobAt = null; if (POB && !PSD) { POB.seq++; POB.seek = 0; POB.hover = null; pobPaint(); } });
/* ----- show all objects ----- */
const pobFound = (st, u, v) => { const l = pselUi.objAll && st.embed && st.embed.all; return l ? l.list.filter(o => pobOn(o, u, v)).sort((a, b) => a.area - b.area)[0] || null : null; };
function pobStop() { if (POB && POB.scan) POB.scan.ctrl.abort(); }
async function pobScan() {
  const st = POB;
  if (!pselUi.objAll || !pobLive(st) || st.embed.all || st.scan) return;
  const job = (st.scan = { p: 0, ctrl: new AbortController() });
  pselBar();
  try {
    const all = await TGVision.run('selectAll', { embed: st.embed }, { signal: job.ctrl.signal, onProgress: v => { job.p = v; pselBar(); } });
    st.embed.all = { list: all.map(a => ({ a, area: a.area, px: a.box })) };
  } catch (err) {
    if (!(err && err.name === 'AbortError')) { pselUi.objAll = false; toast('The objects could not be found: ' + String(err && err.message || err).replace(/^vision:\s*/, ''), 5000); }
  } finally { st.scan = null; pselBar(); pobPaint(); pobCue(); }
}
function pobAllToggle() { pselUi.objAll = !pselUi.objAll; if (pselUi.objAll) { if (pobLive(POB)) pobScan(); else if (pobAt && !POB) pobSeek(pobAt); } else pobStop(); pselBar(); pobPaint(); }
// every object as one picture: a fill each, a line where one ends
function pobAllCv(all) {
  if (all.cv || !all.list.length) return all.cv;
  const flat = o => o.flat || o.a, { w, h } = flat(all.list[0]), ids = new Uint8Array(w * h), c = pselCanvas(w, h), g = pselCtx(c), im = g.createImageData(w, h), d = im.data;
  [...all.list].sort((a, b) => b.area - a.area).forEach((o, n) => { const m = flat(o).data; for (let i = 0; i < m.length; i++) if (m[i] > 127) ids[i] = n + 1; });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, n = ids[i];
    if (!n) continue;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || ids[i - 1] !== n || ids[i + 1] !== n || ids[i - w] !== n || ids[i + w] !== n) d.set([255, 255, 255, 235], i * 4); else d.set([13, 153, 255, 84], i * 4);
  }
  g.putImageData(im, 0, 0);
  return (all.cv = c);
}
/* ----- what is lit ----- */
const pobCv = document.createElement('canvas'), pobMask = document.createElement('canvas'), pobRing = document.createElement('canvas');
pobCv.id = 'pobCv'; pobCv.setAttribute('aria-hidden', 'true'); pobCv.hidden = true;
antsCv.before(pobCv);
let pobSig = '', pobIds = 0;
function pobPaint() {
  const st = POB, on = pobLive(st) && !(typeof F3D !== 'undefined' && F3D), drag = PSD && PSD.k === 'obj' && PSD.moved;
  const all = on && pselUi.objAll && st.embed.all && !drag ? st.embed.all : null, mode = pobMode(), sel = pselNow();
  let h = on && !drag && !POA && st.hover && st.hover.a ? st.hover : null;
  if (h && h.taken && sel && sel.id === h.taken && mode === 'new') h = null;      // (just taken: its ants show it)
  if (!h && !all) { if (!pobCv.hidden) pobCv.hidden = true; pobSig = ''; return; }
  if (h && !h.id) h.id = ++pobIds;
  const sig = [h ? h.id : 0, mode, sel ? sel.id : '', all ? st.key : '', st.src.M.join(), view.x, view.y, view.z, cv.width, cv.height].join('|');
  if (sig === pobSig) return;
  pobSig = sig; pobCv.hidden = false;
  if (pobCv.width !== cv.width || pobCv.height !== cv.height) { pobCv.width = cv.width; pobCv.height = cv.height; }
  const g = pobCv.getContext('2d'), M = st.src.M, K = dpr * view.z, X = x => dpr * (view.x + x * view.z), Y = y => dpr * (view.y + y * view.z);
  const place = (q, img, ox, oy) => { const kx = st.src.w / img.width, ky = st.src.h / img.height; q.setTransform(K, 0, 0, K, dpr * view.x - ox, dpr * view.y - oy); q.transform(M[0] * kx, M[1] * kx, M[2] * ky, M[3] * ky, M[4], M[5]); q.imageSmoothingQuality = 'high'; q.drawImage(img, 0, 0); q.setTransform(1, 0, 0, 1, 0, 0); };
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, pobCv.width, pobCv.height);
  // the corners of the picture that is read
  const cs = pobSrcCorners(st.src).map(([x, y]) => [X(x), Y(y)]);
  const toward = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = Math.min(12 * dpr, l / 3) / l; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  for (const [color, w] of [['rgba(0, 0, 0, 0.5)', 3.5], ['#fff', 1.75]]) {
    g.strokeStyle = color; g.lineWidth = w * dpr; g.beginPath();
    cs.forEach((a, i) => { const u = toward(a, cs[(i + 3) % 4]), v = toward(a, cs[(i + 1) % 4]); g.moveTo(u[0], u[1]); g.lineTo(a[0], a[1]); g.lineTo(v[0], v[1]); });
    g.stroke();
  }
  if (all) { const c = pobAllCv(all); if (c) place(g, c, 0, 0); }
  if (!h) return;
  if (!h.cv) h.cv = pselFromBytes(h.a.data, h.a.w, h.a.h);
  // the lit thing: its fill, then a line in its colour inside a white one, so it shows on any picture
  const b = pobBox(st, h), pad = Math.ceil(5 * dpr), x0 = Math.max(0, Math.floor(X(b[0])) - pad), y0 = Math.max(0, Math.floor(Y(b[1])) - pad), x1 = Math.min(pobCv.width, Math.ceil(X(b[2])) + pad), y1 = Math.min(pobCv.height, Math.ceil(Y(b[3])) + pad);
  if (x1 <= x0 || y1 <= y0) return;
  const W = x1 - x0, H = y1 - y0, m = pobMask.getContext('2d'), e = pobRing.getContext('2d'), color = mode === 'sub' ? '#ff5a4d' : '#0d99ff';
  for (const c of [pobMask, pobRing]) { c.width = W; c.height = H; }
  const flood = c => { e.globalCompositeOperation = 'source-in'; e.fillStyle = c; e.fillRect(0, 0, W, H); e.globalCompositeOperation = 'source-over'; };
  place(m, h.cv, x0, y0);
  e.drawImage(pobMask, 0, 0);
  if ((mode === 'sub' || mode === 'int') && sel) { e.globalCompositeOperation = 'destination-in'; e.setTransform(K, 0, 0, K, dpr * view.x - x0, dpr * view.y - y0); pselDraw(e, sel, true); e.setTransform(1, 0, 0, 1, 0, 0); e.globalCompositeOperation = 'source-over'; }
  flood(color);
  g.globalAlpha = all ? 0.6 : 0.42; g.drawImage(pobRing, x0, y0); g.globalAlpha = 1;
  for (const [r, c] of [[3.2, 'rgba(255, 255, 255, 0.95)'], [2, color]]) {
    e.clearRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) e.drawImage(pobMask, Math.cos(i * Math.PI / 8) * r * dpr, Math.sin(i * Math.PI / 8) * r * dpr);
    e.globalCompositeOperation = 'destination-out'; e.drawImage(pobMask, 0, 0); e.globalCompositeOperation = 'source-over';
    flood(c);
    g.drawImage(pobRing, x0, y0);
  }
}
async function pobPick(d, still) {
  const outline = still ? null : pselUi.objBy === 'lasso' ? d.pts : [[d.p0.x, d.p0.y], [d.p.x, d.p0.y], [d.p.x, d.p.y], [d.p0.x, d.p.y]];
  const ask = (POA = outline ? { pts: outline, b: pselPolyBox(outline) } : { at: [d.p0.x, d.p0.y], b: null });
  const none = b => { pobSay = { text: 'No object here', until: performance.now() + 1400 }; if (typeof cueOn === 'function' && cueOn()) { if (b) cueFlash({ boxes: [b], color: CUE_RED, ms: 700 }); } else toast('No object here'); };
  pobPaint(); pobCue();
  try {
    const st = await pobLoad(d.p0);
    if (!st || !st.embed || st.gone) return;
    const [u, v] = pobIn(st, d.p0);
    let a, pts = null, lit = null;
    if (still) {
      if (u < 0 || v < 0 || u > 1 || v > 1) return d.mode === 'new' ? pselPut(null) : undefined;
      if (pobOn(st.hover, u, v)) { lit = await pobFineHover(st, st.hover); a = lit.a; }
      else { a = await pobAsk({ embed: st.embed, points: [{ x: u, y: v, on: true }], whole: true }); if (a) { a = await pobFine(st, a); lit = { a, u, v }; } }
    } else {
      const b = pselPolyBox(outline.map(([x, y]) => pobIn(st, { x, y }))).map(t => clamp(t, 0, 1));
      if (b[2] - b[0] < 0.005 || b[3] - b[1] < 0.005) return none(ask.b);
      if (pselUi.objBy === 'lasso') pts = d.pts;
      a = await pobAsk({ embed: st.embed, points: [], box: b });
      if (a) a = await pobFine(st, a);
    }
    if (!a || st.gone) return;
    let area = pselOnSource(st.src, a.data, a.w, a.h);      // (what was lit is what is taken, pixel for pixel)
    if (area && pts) area = pselJoin(area, pselPoly(pts, 0), 'int');      // (a lasso: nothing outside it)
    if (!area) { none(ask.b); if (still && d.mode === 'new') pselPut(null); return; }
    pselAdd(area, d.mode);
    if (lit && pselNow()) { lit.taken = pselNow().id; st.hover = lit; }
  } finally { if (POA === ask) POA = null; pobPaint(); pobCue(); }
}
// the model's mask on the picture's own edges, at the size it is read at
const pobFine = (st, a) => Promise.resolve(maskFine(a, st.src.cv, 1e6)).catch(() => a);
// one of Show all objects' finds: its edge is worked out when it is first lit or taken
async function pobFineHover(st, h) {
  if (!h.a.soft) return h;
  const a = await pobFine(st, h.a);
  if (h.a !== a) { h.flat = h.a; h.a = a; h.cv = null; h.id = 0; h.px = TGPixSel.bounds(a.data, a.w, a.h, 128) || h.px; }
  if (POB === st && st.hover === h) { pobSig = ''; pobPaint(); }
  return h;
}
async function pobAsk(job) { try { return await TGVision.run('selectMask', job); } catch (err) { toast('Object selection failed: ' + String(err && err.message || err).replace(/^vision:\s*/, ''), 5000); return null; } }
// Select › Subject: what stands out, by the background-removal model
async function pselSubject() {
  const l = currentLayer(), pic = pselPicOk(l) ? l : null;
  let src, map;
  pselWorking = true; pselBar();
  try {
    if (pic) { src = pselPicSource(pic); if (!(await detectCutout(pic))) return; map = CUT.get(pic.media.id).map; }
    else { const b = typeof selBoard === 'function' && selBoard() || boardOf(l), d = designBox(); if (!d) return toast('There is nothing to look at yet: place a picture or draw something first'); src = pselAllSource(b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null); map = maskUpsample(await TGVision.run('cutout', src.cv), src.cv); }
  } catch (err) { return toast('Select subject failed: ' + String(err && err.message || err).replace(/^vision:\s*/, ''), 5000); } finally { pselWorking = false; pselBar(); }
  const area = pselOnSource(src, map.data, map.w, map.h);
  if (!area) return toast('No subject was found');
  pselAdd(area, pselNow() ? pselUi.mode : 'new');
}
let pselWorking = false;

/* ---------------- Select menu: all, inverse, modify, grow, transform… ---------------- */
function pselAllBox() {
  const b = typeof boardHere === 'function' && boardById(boardHere()), l = currentLayer();
  return b ? [b.x, b.y, b.x + b.w, b.y + b.h] : designBox() || null;
}
const pselRectArea = b => pselArea(b, g => g.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]), 0);
function pselAll() { const b = pselAllBox(); if (!b) return toast('There is nothing to select'); pselPut(pselRectArea(b)); }
function pselNone() { PLY = null; pselPut(null); }
function pselAgain() { const s = !pselNow() && pselLast && PSEL.get(pselLast); if (s) pselPut(s); }
function pselInverse() {
  const s = pselNow(), b = pselAllBox();
  if (!s) return pselAll();
  if (!b) return;
  pselAdd(pselJoin(pselRectArea([Math.min(b[0], s.b[0]), Math.min(b[1], s.b[1]), Math.max(b[2], s.b[2]), Math.max(b[3], s.b[3])]), s, 'sub'), 'new');
}
// a change worked out on the selection's bytes, with `room` px (at 100 %) round it
function pselBytes(s, room, f) {
  const R = room / Z100, r = pselRoom([s.b[0] - R, s.b[1] - R, s.b[2] + R, s.b[3] + R], pselK(s.k, s.w + 2 * R, s.h + 2 * R));
  pselDraw(r.g, s);
  r.cv = pselFromBytes(f(pselAlpha(r.cv), r.cv.width, r.cv.height, r.k / Z100), r.cv.width, r.cv.height);
  return pselMake(r);
}
const PSEL_MODIFY = {
  border: ['Border', 'px', 10, (s, v) => pselBytes(s, v, (a, w, h, k) => TGPixSel.border(a, w, h, v * k))],
  smooth: ['Smooth', 'px', 5, (s, v) => pselBytes(s, 2, (a, w, h, k) => TGPixSel.smooth(a, w, h, v * k))],
  expand: ['Expand', 'px', 5, (s, v) => pselBytes(s, v + 2, (a, w, h, k) => TGPixSel.resize(a, w, h, v * k))],
  contract: ['Contract', 'px', 5, (s, v) => pselBytes(s, 2, (a, w, h, k) => TGPixSel.resize(a, w, h, -v * k))],
  feather: ['Feather', 'px', 5, (s, v) => pselBytes(s, v * 2.4, (a, w, h, k) => TGPixSel.blur(a, w, h, v * k * 1.7))],
};
function pselModify(key, v) {
  const s = pselNow();
  if (!s || !(v > 0)) return;
  PSEL_MODIFY[key][2] = v;
  const n = PSEL_MODIFY[key][3](s, v);
  if (!n) return toast('Nothing would be left selected');
  pselPut(n);
}
const pselModifyAsk = (key, x, y) => openPop([{ input: true, label: PSEL_MODIFY[key][0] + ' by', value: PSEL_MODIFY[key][2], suffix: PSEL_MODIFY[key][1], apply: v => pselModify(key, v) }], x, y);
function pselGrow(contiguous) {
  const s = pselNow();
  if (!s) return;
  const mid = { x: (s.b[0] + s.b[2]) / 2, y: (s.b[1] + s.b[3]) / 2 }, cur = currentLayer(), src = !pselUi.all && cur && cur.visible && !cur.adjust && layerBounds(cur) ? pselLayerSource(cur) || pselAllSource(mid) : pselAllSource(mid);
  const had = pselBytesOn(src, s), got = TGPixSel.inRange(src.data(), src.w, src.h, had, pselUi.tol, contiguous);
  if (!got.some((v, i) => v > 127 && had[i] <= 127)) return toast(contiguous ? 'Nothing next to the selection is close enough in colour' : 'No more pixels of these colours');      // (it said nothing, and took an undo step)
  pselAdd(pselOnSource(src, got), 'add');
}
// what a layer paints, as a selection (Ctrl + click on its thumbnail); with a mask thumbnail: the mask
function pselFromLayer(l, mode = 'new') {
  const pic = layersPicture([l.id]);
  if (!pic) return toast(`“${l.name}” shows nothing to select`);
  const b = [pic.x, pic.y, pic.x + pic.w, pic.y + pic.h], r = pselRoom(b, pselK(pic.canvas.width / pic.w, pic.w, pic.h));
  r.g.drawImage(pic.canvas, pic.x, pic.y, pic.w, pic.h);
  pselAdd(pselMake(r), mode);
}
function pselFromMask(o, mode = 'new') {
  if (!o.userMask) return;
  const b = (lmIsGroup(o) ? groupBounds(o.id) : o.adjust ? null : layerBounds(o)) || pselAllBox();
  if (!b) return;
  const r = pselRoom(b, pselK(Math.max(Z100, view.z * dpr), b[2] - b[0], b[3] - b[1])), m = maskCanvas(r.g, { ...o, userMask: { ...o.userMask, on: true } }, true);
  r.g.setTransform(1, 0, 0, 1, 0, 0); r.g.drawImage(m, 0, 0);
  pselAdd(pselMake(r), mode);
}

/* ----- saved selections ----- */
function pselStore(s) {                 // its pixels kept in the media store; -> { id, x, y, w, h (units) }
  if (!SELMAP.has(s.id)) {
    const m = { w: s.cv.width, h: s.cv.height, data: new Uint8ClampedArray(pselAlpha(s.cv)) };
    SELMAP.set(s.id, m);
    mediaPut('sel:' + s.id, { w: m.w, h: m.h, data: new Uint8Array(m.data) }).catch(() => toast('Shown but not kept for next time: browser storage is full or turned off'));
  }
  return { id: s.id, x: s.x, y: s.y, w: s.w, h: s.h };
}
function pselSave(name) {
  const s = pselNow();
  if (!s) return;
  checkpoint();
  const list = font.design.channels || (font.design.channels = []);
  list.push({ name: String(name || 'Selection ' + (list.length + 1)).slice(0, 40), ...pselStore(s) });
  scheduleSave(); toast(`Saved as “${list[list.length - 1].name}”: Select › Load selection`);
}
async function pselLoad(c, mode = 'new') {
  const m = await selOf(c.id);
  if (!m) return toast('Its pixels are gone from this browser’s storage');
  const s = { id: 'P' + Date.now().toString(36) + (pselSeq++).toString(36), cv: pselFromBytes(m.data, m.w, m.h), x: c.x, y: c.y, w: c.w, h: c.h, k: m.w / c.w };
  pselAdd(pselMake({ cv: s.cv, x: s.x, y: s.y, k: s.k }), mode);
}
const cleanChannels = list => (Array.isArray(list) ? list : []).slice(0, 200).filter(c => c && typeof c.id === 'string' && /^[\w-]{1,40}$/.test(c.id) && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(+c[k])) && +c.w > 0 && +c.h > 0)
  .map(c => ({ name: typeof c.name === 'string' ? c.name.slice(0, 40) : 'Selection', id: c.id, x: +c.x, y: +c.y, w: +c.w, h: +c.h }));

/* ---------------- what a selection does to layers ---------------- */
// a layer mask's op made of the selection, in the owner's frame: v 1 reveals, 0 hides
function pselOp(o, s, v) {
  const F = lmFrame(o), t = pselStore(s);
  return { k: 'm', v, o: 1, id: t.id, p: [...F.from(t.x, t.y), ...F.from(t.x + t.w, t.y), ...F.from(t.x, t.y + t.h)] };
}
// the mask a selection makes (reveal: only what is selected shows)
const pselMask = (o, hide) => ({ ...lmNew(hide ? 'reveal' : 'hide'), ops: [pselOp(o, pselNow(), hide ? 0 : 1)] });
// Delete: those pixels hidden on the selected layers, of any kind
function pselClear(quiet) {
  const s = pselNow(), ls = selLayers().filter(l => !l.locked && !l.adjust);
  if (!s || !ls.length) return false;
  checkpoint();
  for (const l of ls) { const m = l.userMask || lmNew('reveal'); l.userMask = { ...m, on: true, ops: [...m.ops, pselOp(l, s, 0)] }; }
  lmChanged();
  if (!quiet) toast('Hidden by the layer mask: Reveal paints it back');
  return true;
}
// the selected pixels of these layers as a picture, or null
function pselPixels(ids) {
  const s = pselNow(), pic = s && layersPicture(ids);
  if (!pic) return null;
  const b = [Math.max(pic.x, s.b[0]), Math.max(pic.y, s.b[1]), Math.min(pic.x + pic.w, s.b[2]), Math.min(pic.y + pic.h, s.b[3])], k = pic.canvas.width / pic.w;
  if (b[2] <= b[0] || b[3] <= b[1]) return null;
  const x0 = Math.floor((b[0] - pic.x) * k), y0 = Math.floor((b[1] - pic.y) * k), x1 = Math.min(pic.canvas.width, Math.ceil((b[2] - pic.x) * k)), y1 = Math.min(pic.canvas.height, Math.ceil((b[3] - pic.y) * k)), c = pselCanvas(x1 - x0, y1 - y0), g = pselCtx(c);
  g.drawImage(pic.canvas, -x0, -y0);
  g.setTransform(k, 0, 0, k, -(pic.x * k + x0), -(pic.y * k + y0)); g.globalCompositeOperation = 'destination-in'; pselDraw(g, s);
  return { canvas: c, x: pic.x + x0 / k, y: pic.y + y0 / k, w: c.width / k, h: c.height / k };
}
let pselDoing = false;
async function pselVia(cut, stepped) {      // Layer via copy / cut (stepped: its undo step is taken)
  const ls = selLayers().filter(l => l.visible && !l.adjust);
  if (pselDoing || !pselNow() || !ls.length) return;
  if (cut && ls.some(l => l.locked)) return toast('That layer is locked');
  pselDoing = true;
  try {
    const top = ls[ls.length - 1], pic = pselPixels(ls.map(l => l.id));
    if (!pic) return toast('No pixels of this layer are selected');
    const put = await pictureLayer(pic, cut ? top.name.slice(0, 34) + ' cut' : copyName(top.name));
    if (!font.design.layers.includes(top)) return;
    const hold = pselNow(), step = hist.length;
    if (cut) pselClear(true); else if (!stepped) checkpoint();
    if (top.group) put.group = top.group;
    boardCarry(top, put);
    font.design.layers.splice(font.design.layers.indexOf(top) + 1, 0, put);
    if (hold) pselLast = hold.id;
    delete font.design.pxsel;
    moveToolFor(); selectLayer(put.id);
    renderLayers(); pselChanged();
  } catch (e) { toast('Could not make the layer: ' + (e && e.message || e)); } finally { pselDoing = false; }
}
let pselClip = null;                    // { pic } copied here
async function pselCopy(merged, cut) {
  const ids = merged ? font.design.layers.filter(l => l.visible).map(l => l.id) : selLayers().filter(l => l.visible && !l.adjust).map(l => l.id), pic = pselPixels(ids);
  if (!pic) return toast('No pixels are selected there');
  pselClip = { pic, n: 0 }; layersClip = null; layerClip = null; clipOurs = true;
  if (navigator.clipboard && window.ClipboardItem) try { navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise(done => pic.canvas.toBlob(done, 'image/png')) })]).catch(() => {}); } catch (err) { /* the copy inside the app still works */ }
  if (cut) pselClear(true);
  toast(cut ? 'Cut' : merged ? 'Copied what shows' : 'Copied');
}
async function pselPaste() {
  const c = pselClip;
  if (!c) return;
  const put = await pictureLayer(c.pic, 'Pasted');
  checkpoint();
  insertLayer(put);
  if (pselNow()) pselLast = font.design.pxsel;
  delete font.design.pxsel;
  moveToolFor(); selectLayer(put.id);
  renderLayers(); pselChanged();
}
// a colour in the selection, as a picture layer above; stroke: only a line along its edge
async function pselFill(color, stroke) {
  const s = pselNow();
  if (!s) return;
  const t = stroke ? PSEL_MODIFY.border[3](s, stroke) : s;
  if (!t) return;
  const c = pselCanvas(t.cv.width, t.cv.height), g = pselCtx(c);
  g.drawImage(t.cv, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  const put = await pictureLayer({ canvas: c, x: t.x, y: t.y, w: t.w, h: t.h }, stroke ? 'Stroke' : 'Fill');
  checkpoint();
  insertLayer(put); designSel = put.id;
  renderLayers(); pselChanged();
}
function pselColor(run) {
  const i = document.createElement('input');
  i.type = 'color'; i.value = isHex(currentLayer().color) ? currentLayer().color : '#111111';
  i.style.cssText = 'position:fixed;left:50%;top:40%;opacity:0;pointer-events:none';
  document.body.append(i);
  i.addEventListener('change', () => { run(i.value); i.remove(); });
  i.addEventListener('blur', () => setTimeout(() => i.remove(), 400));
  i.click();
}
// the selected part of a picture filled from what is round it (the retouch step, app-retouch.js)
async function pselAware() {
  const l = currentLayer(), s = pselNow();
  if (!s || !pselPicOk(l) || l.locked) return toast('Content-aware fill works on a picture: select one in Layers');
  const grown = pselBytes(s, 4, (a, w, h, k) => TGPixSel.resize(a, w, h, 2 * k)) || s;
  rtStart(l, 'fill');
  if (!RT || RT.layer !== l) return;
  const src = pselPicSource(l), pm = RT.paint, a = pselBytesOn(src, grown, pm.width, pm.height);
  rtCtx(pm).drawImage(pselFromBytes(a, pm.width, pm.height), 0, 0);
  RT.paintVer = (RT.paintVer || 0) + 1;
  rtBar(); draw();
  await rtFillRun(RT);
}

/* ---------------- Colour range ---------------- */
// PCR: { src, plus, minus, fuzz, was: the selection before }
let PCR = null;
function pcrStart() {
  const cur = currentLayer(), src = pselPicOk(cur) ? pselPicSource(cur) : pselAllSource(null);
  PLY = null;
  PCR = { src, plus: [], minus: [], fuzz: 60, was: pselNow() };
  pselBar(); draw();
}
function pcrPick(e) {
  const p = gpos(e), q = PCR.src.at(p.x, p.y), x = q[0] | 0, y = q[1] | 0;
  if (q[0] < 0 || q[1] < 0 || x >= PCR.src.w || y >= PCR.src.h) return;
  const i = (y * PCR.src.w + x) * 4, d = PCR.src.data(), c = [d[i], d[i + 1], d[i + 2]];
  if (e.altKey) PCR.minus.push(c); else if (e.shiftKey) PCR.plus.push(c); else { PCR.plus = [c]; PCR.minus = []; }
  pcrWork();
}
function pcrWork() {
  const c = PCR;
  if (!c.plus.length) return;
  c.a = TGPixSel.range(c.src.data(), c.src.w, c.src.h, c.plus, c.fuzz, c.minus);
  c.tint = null;
  drawSoon(); pselBar();
}
function pcrEnd(keep) {
  const c = PCR;
  if (!c) return;
  PCR = null;
  if (keep && c.a) { let area = pselOnSource(c.src, c.a); if (area && c.was) area = pselJoin(c.was, area, 'int'); pselAdd(area, 'new'); }      // (within a selection: only there, as Photoshop)
  pselBar(); draw();
}

/* ---------------- Select and mask ---------------- */
let PSM = null;                         // { s: the selection, smooth, feather, contrast, shift, out, cur }
function psmStart() {
  const s = pselNow();
  if (!s) return toast('Make a selection first');
  PLY = null;
  PSM = { s, smooth: 0, feather: 0, contrast: 0, shift: 0, out: 'mask', cur: s };
  psmBar(); draw();
}
function psmWork(m, most) {
  const { s, smooth, feather, contrast, shift } = m;
  if (!smooth && !feather && !contrast && !shift) return s;
  const room = Math.max(0, shift) + feather * 2.4 + smooth + 4;
  const R = room / Z100, b = [s.b[0] - R, s.b[1] - R, s.b[2] + R, s.b[3] + R];
  let k = pselK(s.k, b[2] - b[0], b[3] - b[1]);
  while (most && (b[2] - b[0]) * (b[3] - b[1]) * k * k > most) k /= 2;
  const r = pselRoom(b, k), u = k / Z100;
  pselDraw(r.g, s);
  const w = r.cv.width, h = r.cv.height;
  let a = pselAlpha(r.cv);
  if (smooth) a = TGPixSel.smooth(a, w, h, smooth * u);
  if (shift) a = TGPixSel.resize(a, w, h, shift * u);
  if (feather) a = TGPixSel.blur(a, w, h, feather * u * 1.7);
  if (contrast) a = TGPixSel.contrast(a, contrast / 100);
  r.cv = pselFromBytes(a, w, h);
  return pselMake(r);
}
let psmEl = null;
function psmBar() {
  if (!PSM) { if (psmEl) psmEl.hidden = true; return; }
  if (!psmEl) { psmEl = mk('div', { id: 'psmBar', className: 'vis-bar' }); psmEl.addEventListener('pointerdown', e => e.stopPropagation()); document.body.append(psmEl); }
  psmEl.hidden = false;
  const r = cv.getBoundingClientRect();
  barPlace(psmEl);
  let job = 0;
  const sl = (name, key, min, max, unit) => { const out = mk('span', { textContent: PSM[key] + unit }), i = mk('input', { type: 'range', min, max, value: PSM[key], title: name }); i.setAttribute('aria-label', name); i.oninput = () => { PSM[key] = +i.value; out.textContent = i.value + unit; if (!job) job = requestAnimationFrame(() => { job = 0; if (PSM) { PSM.cur = psmWork(PSM, 2e6); drawSoon(); } }); }; return mk('label', { className: 'rt-sl', title: name }, mk('span', { textContent: name }), i, out); };
  const outSel = mk('select', { title: 'Output to' }, ...[['sel', 'Selection'], ['mask', 'Layer mask'], ['layer', 'New layer'], ['layermask', 'New layer with mask']].map(([v, t]) => mk('option', { value: v, textContent: t })));
  outSel.value = PSM.out; outSel.setAttribute('aria-label', 'Output to'); outSel.onchange = () => { PSM.out = outSel.value; };
  const btn = (word, title, run) => { const b = mk('button', { className: 'ly-btn rt-chip' + (word === 'OK' ? ' go' : ''), type: 'button', title, textContent: word }); b.onclick = run; return b; };
  psmEl.replaceChildren(mk('span', { className: 'vis-msg', textContent: 'Select and mask' }), sl('Smooth', 'smooth', 0, 100, ''), sl('Feather', 'feather', 0, 100, ' px'), sl('Contrast', 'contrast', 0, 100, '%'), sl('Shift edge', 'shift', -50, 50, ' px'), mk('span', { className: 'vis-sep' }), mk('label', { className: 'psm-out' }, mk('span', { textContent: 'Output to' }), outSel), btn('OK', 'OK (Enter)', () => psmEnd(true)), btn('Cancel', 'Cancel (Esc)', () => psmEnd(false)));
}
async function psmEnd(keep) {
  const m = PSM;
  if (!m) return;
  PSM = null; psmBar();
  const s = keep && psmWork(m);
  if (!keep) return draw();
  if (!s) { draw(); return toast('Nothing would be left selected'); }
  if (m.out === 'sel') return pselPut(s, true);
  checkpoint();                          // (the selection and what is made of it: one undo step)
  inStep(() => pselPut(s, true));
  const l = currentLayer();
  if (m.out === 'mask') { const o = lmTarget(); o.userMask = pselMask(o); pselLast = s.id; delete font.design.pxsel; lmChanged(); return pselChanged(); }
  if (m.out === 'layer') return pselVia(false, true);
  inStep(() => duplicateLayer(l.id));
  const c = currentLayer();
  if (c === l) return;
  if (isBox(c)) { c.x = l.x; c.y = l.y; }
  c.userMask = pselMask(c); pselLast = s.id; delete font.design.pxsel; lmChanged(); pselChanged();
}

/* ---------------- Transform selection ---------------- */
// PST: { s, c: the middle, k: scale, kx, ky, rot (degrees), dx, dy, d: the drag }
let PST = null;
function pstStart() { const s = pselNow(); if (!s) return; PLY = null; PST = { s, c: [(s.b[0] + s.b[2]) / 2, (s.b[1] + s.b[3]) / 2], kx: 1, ky: 1, rot: 0, dx: 0, dy: 0, d: null }; draw(); pselBar(); }
const pstAt = (x, y, t = PST) => { const a = t.rot * Math.PI / 180, ux = (x - t.c[0]) * t.kx, uy = (y - t.c[1]) * t.ky; return [t.c[0] + t.dx + Math.cos(a) * ux - Math.sin(a) * uy, t.c[1] + t.dy + Math.sin(a) * ux + Math.cos(a) * uy]; };
const pstCorners = () => { const b = PST.s.b; return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(q => pstAt(q[0], q[1])); };
function pstDown(e) {
  const p = gpos(e), cs = pstCorners(), mids = cs.map((q, i) => [(q[0] + cs[(i + 1) % 4][0]) / 2, (q[1] + cs[(i + 1) % 4][1]) / 2]), all = [...cs, ...mids], ds = all.map(q => Math.hypot(q[0] - p.x, q[1] - p.y) * view.z), i = ds.indexOf(Math.min(...ds));
  const k = ds[i] < 9 ? 'scale' : inQuad(cs, p.x, p.y) ? 'move' : 'turn';
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* (a synthetic pointer, in the UI tests) */ }
  PST.d = { k, i, p0: p, t0: { ...PST, d: null } };
}
function pstMove(e) {
  const p = gpos(e), d = PST.d, t = d.t0, b = PST.s.b;
  if (d.k === 'move') { PST.dx = t.dx + p.x - d.p0.x; PST.dy = t.dy + p.y - d.p0.y; }
  else if (d.k === 'turn') { const o = [t.c[0] + t.dx, t.c[1] + t.dy]; let a = t.rot + (Math.atan2(p.y - o[1], p.x - o[0]) - Math.atan2(d.p0.y - o[1], d.p0.x - o[0])) * 180 / Math.PI; if (e.shiftKey) a = Math.round(a / 15) * 15; PST.rot = a; }
  else {
    // in the box's own frame, from the corner or side across (Alt: from the middle); corners keep the shape (Shift: free)
    const H = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [t.c[0], b[1]], [b[2], t.c[1]], [t.c[0], b[3]], [b[0], t.c[1]]], h = H[d.i], o = e.altKey ? t.c : H[d.i < 4 ? (d.i + 2) % 4 : 4 + (d.i - 4 + 2) % 4], a = -t.rot * Math.PI / 180;
    const O = pstAt(o[0], o[1], t), vx = p.x - O[0], vy = p.y - O[1], lx = Math.cos(a) * vx - Math.sin(a) * vy, ly = Math.sin(a) * vx + Math.cos(a) * vy;
    let kx = d.i === 4 || d.i === 6 ? t.kx : lx / (h[0] - o[0] || 1e-9), ky = d.i === 5 || d.i === 7 ? t.ky : ly / (h[1] - o[1] || 1e-9);
    if (d.i < 4 && !e.shiftKey) { const m = Math.max(Math.abs(kx / t.kx), Math.abs(ky / t.ky)); kx = t.kx * m; ky = t.ky * m; }
    const lim = v => (Math.abs(v) < 0.01 ? 0.01 : v);
    PST.kx = lim(kx); PST.ky = lim(ky);
    const n = pstAt(o[0], o[1]); PST.dx += O[0] - n[0]; PST.dy += O[1] - n[1];      // (the far side stays where it is)
  }
  drawSoon();
}
function pstEnd(keep) {
  const t = PST;
  if (!t) return;
  const cs = pstCorners();
  PST = null;
  if (keep && (t.kx !== 1 || t.ky !== 1 || t.rot || t.dx || t.dy)) {
    const B = pselPolyBox(cs), r = pselRoom(B, pselK(t.s.k, B[2] - B[0], B[3] - B[1])), o = pstAt(t.s.x, t.s.y, t), ex = pstAt(t.s.x + t.s.w, t.s.y, t), ey = pstAt(t.s.x, t.s.y + t.s.h, t);
    r.g.transform((ex[0] - o[0]) / t.s.w, (ex[1] - o[1]) / t.s.w, (ey[0] - o[0]) / t.s.h, (ey[1] - o[1]) / t.s.h, o[0], o[1]);
    r.g.drawImage(t.s.cv, 0, 0, t.s.w, t.s.h);
    const n = pselMake(r);
    if (n) return pselPut(n);
  }
  draw(); pselBar();
}

/* ---------------- over the canvas: what is in hand ---------------- */
function pselOverlay() {
  if (PLY && (!designing() || tool !== PLY.tool)) PLY = null;
  if ((PSM || PCR || PST) && !designing()) { PSM = PCR = PST = null; psmBar(); }
  if (PSM && pselNow() !== PSM.s) { PSM = null; psmBar(); }
  if (PST && pselNow() !== PST.s) PST = null;
  pobGone(); pselAnts(); pobPaint();
  if (!designing()) return;
  const X = q => [view.x + q[0] * view.z, view.y + q[1] * view.z];
  const twice = path => { ctx.beginPath(); path(); ctx.setLineDash([]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.stroke(); ctx.setLineDash([4, 4]); ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.setLineDash([]); };
  const line = (pts, shut) => twice(() => { pts.forEach((p, i) => { const q = X(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); if (shut) ctx.closePath(); });
  const tint = (o, src, color) => { if (!o.tint) { const c = pselFromBytes(o.a || o.out, o.w || src.w, o.h || src.h), g = pselCtx(c); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); o.tint = c; } const M = src.M, kx = src.w / o.tint.width, ky = src.h / o.tint.height; ctx.save(); ctx.translate(view.x, view.y); ctx.scale(view.z, view.z); ctx.transform(M[0] * kx, M[1] * kx, M[2] * ky, M[3] * ky, M[4], M[5]); ctx.drawImage(o.tint, 0, 0); ctx.restore(); };
  ctx.save();
  if (PSM && PSM.cur) {                  // what is out, veiled
    const g = scratchFor(ctx, 5);
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = 'rgba(255, 40, 40, 0.5)'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.globalCompositeOperation = 'destination-out'; g.setTransform(dpr * view.z, 0, 0, dpr * view.z, dpr * view.x, dpr * view.y); pselDraw(g, PSM.cur);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(g.canvas, 0, 0); ctx.restore();
  }
  if (PCR && PCR.a) tint(PCR, PCR.src, 'rgba(13, 153, 255, 0.6)');
  if (PST) {
    const t = PST, cs = pstCorners(), o = pstAt(t.s.x, t.s.y), ex = pstAt(t.s.x + t.s.w, t.s.y), ey = pstAt(t.s.x, t.s.y + t.s.h);
    ctx.save(); ctx.translate(view.x, view.y); ctx.scale(view.z, view.z); ctx.transform((ex[0] - o[0]) / t.s.w, (ex[1] - o[1]) / t.s.w, (ey[0] - o[0]) / t.s.h, (ey[1] - o[1]) / t.s.h, o[0], o[1]); ctx.globalAlpha = 0.35; ctx.drawImage(t.s.hard, 0, 0, t.s.w, t.s.h); ctx.restore();
    line(cs, true);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1;
    for (const q of [...cs, ...cs.map((c, i) => [(c[0] + cs[(i + 1) % 4][0]) / 2, (c[1] + cs[(i + 1) % 4][1]) / 2])]) { const [x, y] = X(q); ctx.fillRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); ctx.strokeRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); }
  }
  const d = PSD;
  if (d && d.k === 'box' && d.moved) { const b = pselBoxOf(d); if (tool === 'mrect') line([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], true); else { const a = X([b[0], b[1]]), z = X([b[2], b[3]]); twice(() => ctx.ellipse((a[0] + z[0]) / 2, (a[1] + z[1]) / 2, Math.max(0, (z[0] - a[0]) / 2), Math.max(0, (z[1] - a[1]) / 2), 0, 0, Math.PI * 2)); } }
  else if (d && d.k === 'line') { const b = pselLine(d); line([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], true); }
  else if (d && d.k === 'lasso') line(d.pts);
  else if (d && d.k === 'obj' && d.moved) line(pselUi.objBy === 'lasso' ? d.pts : [[d.p0.x, d.p0.y], [d.p.x, d.p0.y], [d.p.x, d.p.y], [d.p0.x, d.p.y]], true);
  else if (d && d.k === 'shift' && d.moved) { const dx = d.p.x - d.p0.x, dy = d.p.y - d.p0.y, b = d.s.b; ctx.save(); ctx.globalAlpha = 0.3; const q = X([b[0] + dx, b[1] + dy]); ctx.drawImage(d.s.hard, q[0], q[1], d.s.w * view.z, d.s.h * view.z); ctx.restore(); line([[b[0] + dx, b[1] + dy], [b[2] + dx, b[1] + dy], [b[2] + dx, b[3] + dy], [b[0] + dx, b[3] + dy]], true); }
  else if (d && d.k === 'paint') { ctx.save(); ctx.globalAlpha = 0.45; ctx.strokeStyle = d.mode === 'sub' ? '#ff5a4d' : '#0d99ff'; ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = pselUi.size / Z100 * view.z; ctx.beginPath(); d.pts.forEach((p, i) => { const q = X(p); if (i) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0] + 0.01, q[1]); } }); ctx.stroke(); ctx.restore(); }
  else if (d && d.k === 'quick' && d.out) tint(d, d.src, d.mode === 'sub' ? 'rgba(255, 90, 77, 0.5)' : 'rgba(13, 153, 255, 0.5)');
  if (PLY) {
    line([...PLY.pts, ...(PLY.live || [])]);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111';
    for (const i of PLY.marks) { const [x, y] = X(PLY.pts[i]); ctx.fillRect(x - 2.5, y - 2.5, 5, 5); ctx.strokeRect(x - 2.5, y - 2.5, 5, 5); }
  }
  if ((tool === 'qsel' || tool === 'sbrush') && pselHover && pselTool() && !pselBusy()) { const q = X([pselHover.x, pselHover.y]), r = Math.max(1, pselUi.size / Z100 * view.z / 2); ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.stroke(); ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke(); }
  ctx.restore();
}

/* ---------------- the options bar ---------------- */
const pselBarEl = document.createElement('div');
pselBarEl.id = 'pselBar'; pselBarEl.hidden = true;
$('#optBar').append(pselBarEl);
const PS_MODES = [['new', 'New selection', '<rect x="3" y="3" width="10" height="10" fill="currentColor" fill-opacity=".35"/>'], ['add', 'Add to selection (Shift)', '<path d="M2.5 2.5h7v4h4v7h-7v-4h-4z" fill="currentColor" fill-opacity=".35"/>'], ['sub', 'Subtract from selection (Alt)', '<path d="M2.5 2.5h7v4h-3v3h-4z" fill="currentColor" fill-opacity=".35"/><path d="M9.5 6.5h4v7h-7v-4" stroke-dasharray="1.6 1.4"/>'], ['int', 'Keep the overlap (Shift Alt)', '<rect x="2.5" y="2.5" width="7" height="7"/><rect x="6.5" y="6.5" width="7" height="7"/><rect x="6.5" y="6.5" width="3" height="3" fill="currentColor"/>']];
function pselBar() {
  const on = designing() && (pselTool() || !!PCR || !!PST);
  if (pselBarEl.hidden !== !on) pselBarEl.hidden = !on;
  if (!on || (pselBarEl.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox])'))) return;
  const btn = (svg, title, act, run, off) => { const b = mk('button', { className: 'ly-tog' + (act ? ' on' : ''), type: 'button', title, disabled: !!off, innerHTML: `<svg viewBox="0 0 16 16">${svg}</svg>` }); b.setAttribute('aria-label', title); b.onclick = () => { run(); pselBar(); }; return b; };
  const chip = (word, title, run, off, act) => { const b = mk('button', { className: 'ps-chip' + (act ? ' on' : '') + (word === 'OK' ? ' go' : ''), type: 'button', title, textContent: word, disabled: !!off }); b.onclick = () => { run(); pselBar(); }; return b; };
  const num = (label, title, key, lo, hi, scale = 1) => { const i = mk('input', { type: 'number', min: lo, max: hi, step: 1, value: Math.round(pselUi[key] * scale), title }); i.setAttribute('aria-label', title); i.addEventListener('input', () => { const v = +i.value; if (i.value !== '' && Number.isFinite(v)) { pselUi[key] = clamp(v, lo, hi) / scale; draw(); } }); i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); }); return mk('label', { className: 'tb-num', title }, tbWord(label, title), i); };
  const flag = (word, title, key) => { const i = mk('input', { type: 'checkbox', checked: !!pselUi[key] }); i.onchange = () => { pselUi[key] = i.checked; draw(); }; return mk('label', { className: 'ps-flag', title }, i, mk('span', { textContent: word })); };
  const s = pselNow();
  if (PCR) {
    // (the bar of this step stays as it is while its value is dragged or typed: made again, the drag went on in a slider no longer there)
    const had = pselBarEl.querySelector('.ps-fuzz');
    if (had && had.of === PCR) { pselBarEl.querySelector('.go').disabled = !PCR.a; return; }
    const i = mk('input', { type: 'range', min: 5, max: 200, value: PCR.fuzz, title: 'Fuzziness' }), v = mk('span', { textContent: PCR.fuzz }); i.setAttribute('aria-label', 'Fuzziness'); i.oninput = () => { PCR.fuzz = +i.value; v.textContent = i.value; pcrWork(); };
    return pselBarEl.replaceChildren(mk('span', { className: 'ps-msg', textContent: 'Click a colour · Shift adds · Alt takes away' }), mk('label', { className: 'ps-flag ps-fuzz rt-sl', title: 'Fuzziness: how unlike the colour a pixel may be and still be taken', of: PCR }, mk('span', { textContent: 'Fuzziness' }), i, v), chip('OK', 'OK (Enter)', () => pcrEnd(true), !PCR.a), chip('Cancel', 'Cancel (Esc)', () => pcrEnd(false)));
  }
  if (PST) return pselBarEl.replaceChildren(mk('span', { className: 'ps-msg', textContent: 'Transform selection' }), chip('OK', 'Apply (Enter)', () => pstEnd(true)), chip('Cancel', 'Cancel (Esc)', () => pstEnd(false)));
  const reading = tool === 'osel' && POB && !POB.embed, out = PS_MODES.map(([k, t, svg]) => btn(svg, t, pselUi.mode === k, () => { pselUi.mode = k; }));
  if (tool === 'osel') out.push(btn('<rect x="2.5" y="3.5" width="11" height="9" stroke-dasharray="2 1.5"/>', 'A dragged box', pselUi.objBy === 'rect', () => { pselUi.objBy = 'rect'; }), btn(ICONS.lasso, 'A dragged lasso', pselUi.objBy === 'lasso', () => { pselUi.objBy = 'lasso'; }), btn('<rect x="1.5" y="2.5" width="6" height="6" rx="1.5" fill="currentColor" fill-opacity=".35"/><circle cx="11.6" cy="5.4" r="2.6" fill="currentColor" fill-opacity=".35"/><path d="M5.5 14l3.2-4.6 3.2 4.6z" fill="currentColor" fill-opacity=".35"/>', 'Show all objects (N)', pselUi.objAll, pobAllToggle));
  if (['mrect', 'moval', 'lasso', 'plasso', 'mlasso'].includes(tool)) out.push(num('F', 'Feather (px)', 'feather', 0, 250));
  if (tool === 'wand') out.push(num('T', 'Tolerance (0 to 255)', 'tol', 0, 255), flag('Contiguous', 'Only what is joined to the press', 'contiguous'));
  if (tool === 'qsel' || tool === 'sbrush') out.push(num('◯', 'Brush size, px (Alt + scroll, or [ and ])', 'size', 1, 600));
  if (tool === 'sbrush') out.push(num('H', 'Hardness % (Shift [ and ])', 'hard', 0, 100, 100));
  if (['moval', 'lasso', 'plasso', 'mlasso', 'wand'].includes(tool)) out.push(flag('Anti-alias', 'Smooth the edge', 'aa'));
  if (['wand', 'qsel', 'osel', 'mlasso'].includes(tool)) out.push(flag('All layers', 'Read everything as it shows, not one layer', 'all'));
  const all = tool === 'osel' && pselUi.objAll && POB && POB.embed && POB.embed.all, finding = tool === 'osel' && POB && POB.scan, msg = reading ? pobReading() + '…' : finding ? 'Finding objects… ' + Math.round(finding.p * 100) + '%' : all ? all.list.length + (all.list.length === 1 ? ' object' : ' objects') : '';
  if (msg) out.push(mk('span', { className: 'ps-msg' }, ...(reading || finding ? [mk('i', { className: 'cue-spin' })] : []), msg));
  out.push(chip(pselWorking ? 'Working…' : 'Select subject', 'Select what stands out in the picture (the first time downloads a ' + TGVision.MODELS.cutout.sizeMB + ' MB model)', pselSubject, pselWorking), chip('Select and mask…', 'Refine the edge (Ctrl Alt R)', psmStart, !s));
  pselBarEl.replaceChildren(...out);
}

/* ---------------- menus and keys ---------------- */
function selectMenuItems() {
  if (!designing()) return [];
  const s = pselNow(), at = () => cmdAt, sub = items => Object.assign(() => { const [x, y] = at(); setTimeout(() => openPop(items, x, y, false, 'selSub'), 0); }, { items }), ch = font.design.channels || [];
  return [
    { label: 'All', inline: 'Select', kbd: pselTool() || selMedia() ? 'Ctrl A' : '',      // (on a drawing Ctrl A takes its strokes)
      run: pselAll },
    { label: 'Deselect', inline: 'Select', short: 'None', kbd: 'Ctrl D', disabled: !s, run: pselNone },
    { label: 'Reselect', inline: 'Select', kbd: 'Ctrl Shift D', disabled: !!s || !PSEL.has(pselLast), run: pselAgain },
    { label: 'Inverse', inline: 'Select', kbd: 'Ctrl Shift I', run: pselInverse },
    { label: 'All layers', inline: 'Select', short: 'Layers', kbd: 'Ctrl Alt A', run: selectAllLayers },
    'sep',
    { label: 'Subject', run: pselSubject },
    { label: 'Colour range…', run: pcrStart },
    { label: 'This layer’s pixels', run: () => pselFromLayer(currentLayer()) },
    'sep',
    { label: 'Select and mask…', kbd: 'Ctrl Alt R', disabled: !s, run: psmStart },
    { label: 'Modify', more: true, disabled: !s, run: sub(Object.entries(PSEL_MODIFY).map(([k, v]) => ({ label: v[0] + '…', kbd: k === 'feather' ? 'Shift F6' : undefined, run: () => { const [x, y] = at(); setTimeout(() => pselModifyAsk(k, x, y), 0); } }))) },
    { label: 'Grow', inline: 'Expand', disabled: !s, run: () => pselGrow(true) },
    { label: 'Similar', inline: 'Expand', disabled: !s, run: () => pselGrow(false) },
    { label: 'Transform selection', disabled: !s, run: pstStart },
    'sep',
    { label: 'Layer via copy', fold: 'To a layer', kbd: 'Ctrl J', disabled: !s, run: () => pselVia(false) },
    { label: 'Layer via cut', fold: 'To a layer', kbd: 'Ctrl Shift J', disabled: !s, run: () => pselVia(true) },
    { label: 'Layer mask from selection', fold: 'To a layer', disabled: !s, run: () => lmAdd(lmTarget(), 'reveal') },
    { label: 'Hide selected pixels', fold: 'Fill', kbd: 'Del', disabled: !s, run: () => pselClear() },
    { label: 'Fill…', fold: 'Fill', kbd: 'Shift F5', disabled: !s, run: () => pselColor(c => pselFill(c)) },
    { label: 'Stroke…', fold: 'Fill', disabled: !s, run: () => { const [x, y] = at(); setTimeout(() => openPop([{ input: true, label: 'Width', value: 6, suffix: 'px', apply: v => v > 0 && pselColor(c => pselFill(c, v)) }], x, y), 0); } },
    { label: 'Content-aware fill', fold: 'Fill', disabled: !s || !pselPicOk(currentLayer()), run: pselAware },
    'sep',
    { label: 'Save selection', fold: 'Saved selections', disabled: !s, run: () => pselSave() },
    { label: 'Load selection', fold: 'Saved selections', more: true, disabled: !ch.length, run: sub(ch.map(c => ({ label: c.name, run: () => pselLoad(c) }))) },
    { label: 'Show edges', kbd: 'Ctrl H', checked: pselUi.shown, run: () => { pselUi.shown = !pselUi.shown; draw(); } },
  ];
}
addEventListener('contextmenu', e => {
  if (e.target !== cv || !pselTool() || pselBusy()) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (PLY) return plyDone();
  const s = pselNow(), keep = s ? /^(Deselect|Inverse|Select and mask|Modify|Transform selection|Layer via|Layer mask|Hide selected|Fill|Stroke|Content-aware|Save selection)/ : /^(All$|Reselect|Subject|Colour range|This layer|Load selection)/;
  openPop(selectMenuItems().filter(i => i !== 'sep' && keep.test(i.label)), e.clientX, e.clientY);
}, true);
// the next tool of a slot when one of it is in hand (Photoshop's Shift + letter), else the one last used
function pselCycle(slot) { const list = PSEL_SLOTS[slot]; setTool(list.includes(tool) ? list[(list.indexOf(tool) + 1) % list.length] : slotTool[slot]); }
// Ctrl D: lets the selection go whenever there is one, whatever the tool, and with strokes or layers selected too. With a
// selection tool in hand and nothing selected, or in the middle of a step, it does nothing: never a copy of the layer by
// surprise (Ctrl J copies it). Otherwise the key is Duplicate's (app-commands.js). true: taken
function pselDeselectKey(e, run) {
  if (textEd || (typeof F3D !== 'undefined' && F3D)) return false;
  const step = PSM || PCR || PST || PSD || (pselBusy() && !LM), none = () => {
    if (PLY) { PLY = null; draw(); }
    if (POB) { POB.hover = null; pobPaint(); if (typeof cueChip === 'function') cueChip(); }      // (what is only lit can look selected)
  };
  if (step) run(() => {});
  else if (pselNow()) run(() => { none(); pselNone(); });
  else if (LM || pselTool()) run(() => { const was = !!PLY; none(); if (!was) { const w = 'Nothing is selected. Ctrl J copies the layer'; if (typeof cueOn === 'function' && cueOn()) cueSay(w, 'no', { ms: 1400 }); else toast(w); } });
  else return false;
  return true;
}
addEventListener('keydown', e => {
  if (!designing() || e.defaultPrevented || document.querySelector('dialog[open]')) return;      // (defaultPrevented: the node editor took it)
  const t = e.target;
  if (t && (t.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range' && t.type !== 'checkbox'))) return;
  if (t && t.closest && t.closest('#p-brush')) return;      // (a node in hand by the keyboard: its own Del, Ctrl D, arrows)
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), sh = e.shiftKey, al = e.altKey;
  const run = f => { e.preventDefault(); e.stopImmediatePropagation(); if (typeof closeMenu === 'function') closeMenu(); closePop(); f(); };
  if (PSM && (k === 'enter' || k === 'escape')) return run(() => psmEnd(k === 'enter'));
  if (PCR && (k === 'enter' || k === 'escape')) return run(() => pcrEnd(k === 'enter'));
  if (PST && (k === 'enter' || k === 'escape')) return run(() => pstEnd(k === 'enter'));
  // (undo in an open step ends the step: it took the change before it, and the step went without a word)
  if ((PSM || PCR || PST) && mod && !al && (k === 'z' || k === 'y')) return run(() => { if (k === 'z' && !sh) (PSM ? psmEnd : PCR ? pcrEnd : pstEnd)(false); });
  if (mod && k === 'd' && !sh && !al && pselDeselectKey(e, run)) return;
  if (pselBusy()) return;
  if (PLY) {
    if (k === 'enter') return run(plyDone);
    if (k === 'escape') return run(() => { PLY = null; draw(); });
    if (k === 'backspace' || k === 'delete') return run(plyBack);
  }
  if (PSD && k === 'escape') return run(() => { PSD = null; draw(); });
  if (tool === 'move' && typeof strokeSelCount === 'function' && strokeSelCount()) return;      // (strokes selected in a drawing take the keys)
  const s = pselNow(), st = pselTool();
  if (mod) {
    if (k === 'a' && !sh && !al && (st || selMedia())) return run(pselAll);
    if (k === 'd' && sh && !al) return run(pselAgain);
    if (k === 'i' && sh && !al) return run(pselInverse);
    if (k === 'h' && !sh && !al && s) return run(() => { pselUi.shown = !pselUi.shown; draw(); });
    if (!s) return;
    if (k === 'r' && al && !sh) return run(psmStart);
    if (k === 'j' && !al) return run(() => pselVia(sh));
    if (k === 'c' && !al) return run(() => pselCopy(sh));
    if (k === 'x' && !al && !sh) return run(() => pselCopy(false, true));
    return;
  }
  if (e.key === 'F6' && sh && s) return run(() => pselModifyAsk('feather', cmdAt[0], cmdAt[1]));
  if (e.key === 'F5' && sh && s) return run(() => pselColor(c => pselFill(c)));
  if (al) return;
  if (k === 'm') return run(() => (sh ? pselCycle('marquee') : PSEL_SLOTS.marquee.includes(tool) ? undefined : setTool(slotTool.marquee)));
  if (k === 'l' && sh) return run(() => pselCycle('lassos'));
  if (k === 'w' && sh) return run(() => pselCycle('objects'));
  if ((k === 'delete' || k === 'backspace') && s && !['node', 'pen'].includes(tool)) return run(() => pselClear());
  if (!st) return;
  if (tool === 'osel' && k === 'n' && !sh) return run(pobAllToggle);
  if (tool === 'qsel' || tool === 'sbrush') {
    if (k === '[' || k === ']') return run(() => pselSize(k === ']' ? 1 : -1));
    if (tool === 'sbrush' && (k === '{' || k === '}')) return run(() => { pselUi.hard = clamp(Math.round((pselUi.hard + (k === '}' ? 0.1 : -0.1)) * 10) / 10, 0, 1); pselBar(); });
  }
  const a = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (a && s) return run(() => pselMove(s, a[0] * (sh ? 10 : 1) / Z100, a[1] * (sh ? 10 : 1) / Z100));
}, true);
// Ctrl + click a thumbnail in Layers: what that layer paints (its mask's thumbnail: the mask) as the selection
lyList.addEventListener('click', ev => {
  const th = ev.target && ev.target.closest && ev.target.closest('.ly-thumb'), row = th && th.closest('.ly-row, .ly-grp');
  if (!row || !(ev.ctrlKey || ev.metaKey)) return;
  const o = row.dataset.id ? layerById(row.dataset.id) : groupById(row.dataset.group);
  if (!o) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  const mode = !pselNow() ? 'new' : ev.shiftKey && ev.altKey ? 'int' : ev.shiftKey ? 'add' : ev.altKey ? 'sub' : 'new';
  if (th.classList.contains('ly-mask')) pselFromMask(o, mode); else if (o.kind && !o.adjust) pselFromLayer(o, mode);
}, true);

/* ---------------- once everything is loaded: what it adds to other parts ---------------- */
document.addEventListener('DOMContentLoaded', () => {
  const draw0 = msDraw, opt0 = syncOptBar, add0 = lmAdd, adj0 = newAdjust, paste0 = pasteOurs, copy0 = copyAny, prep0 = mediaPrepareEmbed, emb0 = mediaEmbed, scale0 = scaleDesign, push0 = lmPush, mode0 = syncMode;
  msDraw = function () { const r = draw0.apply(this, arguments); pselOverlay(); return r; };
  syncOptBar = function () { if (POB && tool !== 'osel') { POB.hover = null; pobStop(); pobPaint(); } if (PLY && tool !== PLY.tool) PLY = null; const r = opt0.apply(this, arguments); pselBar(); return r; };
  // another mode: its tools, no ants, no step of a selection under way
  syncMode = function () { const r = mode0.apply(this, arguments); if (!designing()) { PLY = PSD = PSM = PCR = PST = null; psmBar(); if (PSEL_TOOLS.includes(tool)) setTool('move'); } pselAnts(); pselBar(); return r; };
  // the mask button, the Layer menu: from the selection when there is one (hide: what is selected goes)
  lmAdd = function (o = lmTarget(), base = 'reveal') {
    if (!pselNow() || !o || o.userMask || o.locked) return add0.call(this, o, base);
    checkpoint();
    o.userMask = pselMask(o, base === 'hide');
    pselLast = font.design.pxsel; delete font.design.pxsel;
    lmChanged(); pselChanged();
  };
  newAdjust = function () {
    const s = pselNow(), l = adj0.apply(this, arguments);
    if (s && l) { l.userMask = pselMask(l); pselLast = s.id; delete font.design.pxsel; lmChanged(); pselChanged(); }
    return l;
  };
  // painting a mask stays inside the selection
  lmPush = function (o, op) {
    const s = pselNow();
    if (s && op.k === 'f') op = pselOp(o, s, op.v);
    else if (s && (op.k === 'b' || (op.k === 'a' && !op.only))) { const m = pselOp(o, s, 1); op = { ...op, in: { id: m.id, p: m.p } }; }
    return push0.call(this, o, op);
  };
  copyAny = function () { pselClip = null; return copy0.apply(this, arguments); };
  pasteOurs = function () { if (pselClip && designing()) return pselPaste(); return paste0.apply(this, arguments); };
  scaleDesign = function () { delete font.design.pxsel; const r = scale0.apply(this, arguments); for (const c of font.design.channels || []) for (const k of ['x', 'y', 'w', 'h']) c[k] *= arguments[0]; return r; };
  // project files carry the pixels of masks and saved selections, beside the pictures
  const ids = d => [...new Set([...[...d.layers, ...(d.groups || [])].flatMap(o => ((o.userMask && o.userMask.ops) || []).flatMap(op => [op.k === 'm' ? op.id : null, op.in ? op.in.id : null])), ...(d.channels || []).map(c => c.id)].filter(Boolean))];
  mediaPrepareEmbed = async function (design = font.design) { await prep0.call(this, design); for (const id of ids(design)) if (!SELURL.has(id)) { const m = await selOf(id); if (m) SELURL.set(id, maskToPng(m)); } };
  mediaEmbed = function (design) {
    const o = emb0.apply(this, arguments), sel = {};
    for (const id of ids(design)) if (SELURL.has(id)) sel[id] = SELURL.get(id);
    if (!Object.keys(sel).length) return o;
    return { ...(o || {}), 'psel-store': { url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', name: 'selections', sel } };
  };
});
