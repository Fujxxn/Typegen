/* Typegen app: action highlights in design mode: what is about to happen, what is happening, what just happened. Nothing
   stays on screen: each shows while it is true, or flashes and goes.
   - before: the layer the Move tool would take is outlined under the pointer, and its row lit in Layers; a row (or a group's)
     under the pointer outlines its layers on the canvas
   - at the pointer (the chip): what the press will do (+ add, − subtract, overlap, hide, reveal, move), live as Shift / Alt
     go down; while dragging: the size, how far, how much; "Close" when a lasso is about to close
   - the canvas edge: a coloured frame with a name while a step owns the canvas (mask painting, Select and mask, transforms,
     retouching, picking), so it is always plain which state the app is in
   - working: a spinner at the pointer with what is being worked out and how far, and a pulse round what it is worked out for
   - after: the layers an action changed flash on the canvas and in Layers with its name ("Grouped 3 layers"); the pixels a
     selection gained flash blue, the ones it lost red; undo and redo flash what came back or changed
   - refused: a locked or hidden layer that stopped a press flashes red and its row shakes
   Drawn on a canvas of its own (cueCv) over the design, so nothing is painted again for it. View › Action highlights turns
   them off (kept in this browser). Reduced motion: shown still, then gone.
   Wraps the commands by name once everything is loaded (CUE_ACTIONS): a new command that should say what it did gets a row.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js cues */
'use strict';

/* ---------------- on, off, and the canvas it is drawn on ---------------- */
const CUES_KEY = 'typegen.cues.v1';
const CUE = { on: true, flashes: [], over: null, row: null, last: null, chip: '', frame: '', busy: null };      // (last: the last action said, read by the UI scene)
try { CUE.on = localStorage.getItem(CUES_KEY) !== 'off'; } catch (e) { /* storage off */ }
function cuesToggle() { CUE.on = !CUE.on; try { localStorage.setItem(CUES_KEY, CUE.on ? 'on' : 'off'); } catch (e) { /* storage off */ } CUE.flashes.length = 0; CUE.over = CUE.row = null; cueSync(); cuePaint(); }
const cueStill = () => document.documentElement.classList.contains('no-motion') || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const cueOn = () => CUE.on && designing() && !(typeof F3D !== 'undefined' && F3D);
const cueCv = document.createElement('canvas');
cueCv.id = 'cueCv'; cueCv.setAttribute('aria-hidden', 'true');
antsCv.after(cueCv);
const CUE_BLUE = '#0d99ff', CUE_RED = '#ff5a4d', CUE_GREEN = '#2ecc71';

/* ---------------- flashes: what just happened ---------------- */
// { t0, ms, color, boxes: [[x0, y0, x1, y1] …] (units), label, img: { cv, x, y, w, h } }
let cueRaf = 0;
function cueFlash(f) {
  if (!cueOn()) return;
  CUE.flashes.push({ t0: performance.now(), ms: f.label ? 1100 : 600, boxes: [], ...f, color: f.color || CUE_BLUE });
  while (CUE.flashes.length > 6) CUE.flashes.shift();
  if (!cueRaf) cueRaf = requestAnimationFrame(cueTick);
}
function cueTick() {
  cueRaf = 0;
  const now = performance.now();
  CUE.flashes = CUE.flashes.filter(f => now - f.t0 < f.ms);
  cuePaint();
  if (CUE.flashes.length || CUE.busy) cueRaf = requestAnimationFrame(cueTick);
}
// what an action did to these layers: they flash on the canvas and in Layers
function cueAction(label, ids, o = {}) {
  CUE.last = { label, ids: ids.slice() };
  if (!cueOn()) return;
  const ls = ids.map(layerById).filter(Boolean), boxes = o.boxes || (ls.length > 24 ? [boundsOf(ls)] : ls.map(layerBounds)).filter(Boolean);
  cueFlash({ label, boxes, color: o.color });
  setTimeout(() => cueRows(ids, o.color), 170);      // (the list is built again a moment after a change)
}
function cueRows(ids, color = CUE_BLUE, shake) {
  if (!CUE.on || !layout.layers.open) return;
  let first = null;
  for (const id of ids.slice(0, 60)) {
    const l = layerById(id);
    let row = lyList.querySelector(`.ly-row[data-id="${id}"], .ly-grp[data-group="${id}"]`);
    if (!row && l && l.group) for (const g of groupChain(l)) { const q = lyList.querySelector(`.ly-grp[data-group="${g.id}"]`); if (q) row = q; }      // (in a folded group: the group's row)
    if (!row) continue;
    first = first || row;
    if (cueStill() || !row.animate) continue;
    row.animate([{ backgroundColor: color, offset: 0 }, { backgroundColor: color + '99', offset: 0.35 }, { backgroundColor: 'transparent', offset: 1 }], { duration: 900, easing: 'ease-out', composite: 'add' });
    if (shake) row.animate([0, -4, 4, -3, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 320 });
  }
  if (first && first.scrollIntoView) { const a = first.getBoundingClientRect(), b = lyList.getBoundingClientRect(); if (a.bottom < b.top || a.top > b.bottom) first.scrollIntoView({ block: 'nearest' }); }
}
// a selection changed: what it gained in blue, what it lost in red
function cueSelection(was, now) {
  if (!cueOn() || was === now) return;
  const b = [was, now].filter(Boolean).map(s => s.b).reduce((a, q) => (a ? [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.max(a[2], q[2]), Math.max(a[3], q[3])] : q.slice()), null);
  if (!b) return;
  const w = b[2] - b[0], h = b[3] - b[1], k = Math.min(Math.max(view.z * dpr, 1), 900 / Math.max(w, h)), side = (a, o, color) => {
    const c = pselCanvas(w * k + 1, h * k + 1), g = c.getContext('2d');
    if (!a) return null;
    g.setTransform(k, 0, 0, k, -b[0] * k, -b[1] * k);
    pselDraw(g, a, true);
    g.globalCompositeOperation = 'destination-out'; if (o) pselDraw(g, o, true);
    g.globalCompositeOperation = 'source-in'; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    return c;
  };
  const gain = side(now, was, CUE_BLUE), loss = side(was, now, CUE_RED), img = c => c && { cv: c, x: b[0], y: b[1], w: c.width / k, h: c.height / k };
  CUE.last = { label: !now ? 'Deselected' : !was ? 'Selected' : 'Selection changed', ids: [] };
  if (gain) cueFlash({ img: img(gain), ms: 480 });
  if (loss) cueFlash({ img: img(loss), ms: 480 });
}
// something refused: the layer that stopped it
function cueRefuse(l) {
  CUE.last = { label: 'Refused', ids: [l.id] };
  if (!cueOn()) return;
  const b = layerBounds(l);
  if (b) cueFlash({ boxes: [b], color: CUE_RED, ms: 700 });
  cueRows([l.id], CUE_RED, true);
}

/* ---------------- painting ---------------- */
function cuePaint() {
  if (cueCv.width !== cv.width || cueCv.height !== cv.height) { cueCv.width = cv.width; cueCv.height = cv.height; }
  const g = cueCv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cueCv.width, cueCv.height);
  if (!cueOn()) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const X = x => view.x + x * view.z, Y = y => view.y + y * view.z, still = cueStill(), now = performance.now();
  const outline = (l, color, width, dash) => {
    g.beginPath();
    if (isBox(l)) { worldOutline(l).forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); g.closePath(); }
    else { const b = layerBounds(l); if (!b) return; g.rect(X(b[0]), Y(b[1]), (b[2] - b[0]) * view.z, (b[3] - b[1]) * view.z); }
    if (!dash) { g.strokeStyle = 'rgba(255, 255, 255, 0.7)'; g.lineWidth = width + 1.5; g.stroke(); }      // (a pale edge: it shows on blue and busy pictures too, as the selection's does)
    g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]);
  };
  // under the pointer: the layer a press would take; a row's layers
  const over = CUE.over && layerById(CUE.over);
  if (over && over.visible && !drag) outline(over, CUE_BLUE, 2);
  if (CUE.row && !drag) for (const id of CUE.row.slice(0, 80)) { const l = layerById(id); if (l) outline(l, l.visible ? CUE_BLUE : 'rgba(13, 153, 255, 0.6)', 2, l.visible ? null : [5, 4]); }
  cueToolPaint(g, X, Y, outline);       // what the tool in hand points at (app-cues-tools.js)
  // a lasso about to close: its first point ringed
  if (PLY && cueClosing()) { const q = PLY.pts[0]; g.beginPath(); g.arc(X(q[0]), Y(q[1]), 8, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = CUE_GREEN; g.fillStyle = 'rgba(46, 204, 113, 0.3)'; g.fill(); g.stroke(); }
  // what is being worked on
  if (CUE.busy && CUE.busy.at) {
    const [x, y] = CUE.busy.at;
    for (const o of [0, 0.5]) { const t = still ? 0.5 : (now / 900 + o) % 1; g.globalAlpha = 1 - t; g.beginPath(); g.arc(X(x), Y(y), 4 + t * 18, 0, Math.PI * 2); g.lineWidth = 2.5; g.strokeStyle = CUE_BLUE; g.stroke(); }
    g.globalAlpha = 1; g.beginPath(); g.arc(X(x), Y(y), 3.5, 0, Math.PI * 2); g.fillStyle = CUE_BLUE; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.stroke();
  }
  if (CUE.busy && (CUE.busy.box || CUE.busy.pts)) {
    const b = CUE.busy.box, pts = CUE.busy.pts || [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], a = still ? 0.8 : 0.45 + 0.4 * Math.sin(now / 220);
    g.globalAlpha = a; g.strokeStyle = CUE_BLUE; g.lineWidth = 3; g.setLineDash([10, 8]); g.lineDashOffset = still ? 0 : -now / 40;
    g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); g.closePath(); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  }
  for (const f of CUE.flashes) {
    const t = (now - f.t0) / f.ms, a = still ? 1 : t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.12) / 0.88);
    if (f.img) { g.globalAlpha = a * 0.5; g.drawImage(f.img.cv, X(f.img.x), Y(f.img.y), f.img.w * view.z, f.img.h * view.z); g.globalAlpha = 1; }
    for (const b of f.boxes) {
      const x = X(b[0]), y = Y(b[1]), w = (b[2] - b[0]) * view.z, h = (b[3] - b[1]) * view.z, out = still ? 0 : (1 - a) * 5;
      if (!f.thin) { g.globalAlpha = a * 0.16; g.fillStyle = f.color; g.fillRect(x, y, w, h); }
      g.globalAlpha = a; g.strokeStyle = f.color; g.lineWidth = f.thin ? 1.5 : 2.5; g.strokeRect(x - out, y - out, w + 2 * out, h + 2 * out);
    }
    if (f.label) cueLabel(g, f, Math.min(1, a * 1.6));
    g.globalAlpha = 1;
  }
}
// the action's name above what it changed, kept in view
function cueLabel(g, f, a) {
  g.font = '600 12px Inter, system-ui, sans-serif';
  const s = insets(), tw = Math.ceil(g.measureText(f.label).width) + 20, h = 24, bs = f.boxes, x0 = bs.length ? view.x + Math.min(...bs.map(b => b[0])) * view.z : cw / 2 - tw / 2, y0 = bs.length ? view.y + Math.min(...bs.map(b => b[1])) * view.z - h - 8 : s.t + 8, x1 = bs.length ? view.x + Math.max(...bs.map(b => b[2])) * view.z : x0 + tw;
  const x = Math.round(clamp((x0 + x1) / 2 - tw / 2, s.l + 4, Math.max(s.l + 4, cw - s.r - tw - 4))), y = Math.round(clamp(y0, s.t + 4, Math.max(s.t + 4, chh - s.b - h)));
  f.at = [x, y, tw];
  g.globalAlpha = a; g.fillStyle = f.color === CUE_BLUE ? '#0c77d8' : f.color === CUE_RED ? '#c0392b' : f.color;
  g.beginPath(); g.roundRect(x, y, tw, h, 12); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.label, x + tw / 2, y + h / 2 + 0.5);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}

/* ---------------- at the pointer: the chip ---------------- */
const cueChipEl = document.createElement('div');
cueChipEl.className = 'cue-chip'; cueChipEl.hidden = true; cueChipEl.setAttribute('aria-hidden', 'true');
document.body.append(cueChipEl);
const CUE_KEYS = { shift: false, alt: false };
const CUE_SVG = { add: '<path d="M8 3v10M3 8h10"/>', sub: '<path d="M3 8h10"/>', int: '<rect x="2.5" y="2.5" width="7.5" height="7.5"/><rect x="6" y="6" width="7.5" height="7.5"/>', move: '<path d="M8 2v12M2 8h12M8 2L6 4M8 2l2 2M8 14l-2-2M8 14l2-2M2 8l2-2M2 8l2 2M14 8l-2-2M14 8l-2 2"/>', hide: '<path d="M2 2l12 12M6.6 3.7A6.6 6.6 0 018 3.5c4.1 0 6.5 4.5 6.5 4.5a11 11 0 01-1.9 2.4M10 12.2a6 6 0 01-2 .3C3.9 12.5 1.5 8 1.5 8a11 11 0 012.6-3"/>', show: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>', close: '<circle cx="8" cy="8" r="5.5"/><path d="M5.5 8.2l1.8 1.8 3.2-3.6"/>', no: '<circle cx="8" cy="8" r="5.5"/><path d="M4.2 4.2l7.6 7.6"/>', pick: '<path d="M3 2.5l9 4-3.8 1.3L6.8 12z"/>' };
const cuePx = v => Math.round(v * Z100);
const cueClosing = () => !!(PLY && PLY.pts.length > 2 && pselHover && Math.hypot(pselHover.x - PLY.pts[0][0], pselHover.y - PLY.pts[0][1]) * view.z < 8);
// what the chip says now: { svg, text, tone } or null
function cueChipNow() {
  if (CUE.busy) return { svg: 'spin', text: CUE.busy.text };
  if (cueDrop) return cueDrop;          // a row dragged in Layers (app-cues-tools.js)
  const said = !drag && !PSD ? cueSaidNow() : null;
  if (said) return said;                // the tool just picked, the zoom, a size (app-cues-tools.js)
  if (PSD) {
    const d = PSD, word = { add: 'add', sub: 'sub', int: 'int' }[d.mode];
    if (d.k === 'box' && d.moved) { const b = pselBoxOf(d); return { svg: word, text: `${cuePx(b[2] - b[0])} × ${cuePx(b[3] - b[1])}` }; }
    if (d.k === 'obj' && d.moved) return { svg: word || 'pick', text: pselUi.objBy === 'lasso' ? 'Find the object in here' : `${cuePx(Math.abs(d.p.x - d.p0.x))} × ${cuePx(Math.abs(d.p.y - d.p0.y))}` };
    if (d.k === 'shift' && d.moved) return { svg: 'move', text: `${cuePx(d.p.x - d.p0.x)}, ${cuePx(d.p.y - d.p0.y)}` };
    if (word) return { svg: word, text: { add: 'Add', sub: 'Subtract', int: 'Overlap' }[word] };
    return null;
  }
  if (PST && PST.d) { const t = PST; return t.d.k === 'move' ? { svg: 'move', text: `${cuePx(t.dx)}, ${cuePx(t.dy)}` } : t.d.k === 'turn' ? { text: `${Math.round((((t.rot + 180) % 360 + 360) % 360 - 180) * 10) / 10}°` } : { text: `${Math.round(Math.abs(t.kx) * 100)}% × ${Math.round(Math.abs(t.ky) * 100)}%` }; }
  if (PLY) return cueClosing() ? { svg: 'close', text: 'Close', tone: 'ok' } : null;
  if (PCR) return CUE_KEYS.alt ? { svg: 'sub', text: 'Take this colour away' } : CUE_KEYS.shift ? { svg: 'add', text: 'Add this colour' } : null;
  if (LM && !LM.live) {
    if (LM.tool === 'grad') return null;
    if (LM.only) return { svg: 'int', text: 'Keep only' };
    return { svg: LM.v ? 'show' : 'hide', text: (LM.v ? 'Reveal' : 'Hide') + (LM.o < 1 ? ' ' + Math.round(LM.o * 100) + '%' : ''), tone: LM.v ? 'ok' : 'no' };
  }
  if (drag && drag.k === 'multi' && (drag.off[0] || drag.off[1])) return { svg: 'move', text: `${cuePx(drag.off[0])}, ${cuePx(drag.off[1])}` };
  if (drag && drag.k === 'band' && typeof msBandHits === 'function') { const n = msBandHits(drag).length; return n ? { svg: 'pick', text: n + (n > 1 ? ' layers' : ' layer') } : null; }
  if (drag) return cueDragChip(drag);   // (app-cues-tools.js)
  if (pselTool() && !pselBusy()) {
    const has = !!pselNow(), mode = !has ? 'new' : CUE_KEYS.shift && CUE_KEYS.alt ? 'int' : CUE_KEYS.shift ? 'add' : CUE_KEYS.alt ? 'sub' : pselUi.mode;
    if (tool === 'osel') return cueObject(mode);
    if (mode !== 'new') return { svg: mode, text: { add: 'Add', sub: 'Subtract', int: 'Overlap' }[mode], tone: mode === 'sub' ? 'no' : undefined };
    if (has && pselHover && ['mrect', 'moval', 'lasso'].includes(tool) && pselInside(pselHover)) return { svg: 'move', text: 'Move the selection' };
    return null;
  }
  const own = cueToolChip();            // what the tool in hand points at (app-cues-tools.js)
  if (own) return own;
  if (tool === 'move' && CUE.over) { const l = layerById(CUE.over); if (l && l.locked) return { svg: 'no', text: 'Locked', tone: 'no' }; if (l && (CUE_KEYS.shift || CUE_KEYS.ctrl)) { const on = msIds().includes(l.id); return { svg: on ? 'sub' : 'add', text: on ? 'Take out of the selection' : 'Add ' + l.name }; } }
  return null;
}
// Object selection: what a press would take and how big it is, being looked for, or nothing there
function cueObject(mode) {
  if (pobSay) { if (performance.now() < pobSay.until) return { svg: 'no', text: pobSay.text, tone: 'no' }; pobSay = null; }
  const st = POB, h = st && st.embed && st.hover, word = { new: 'Select', add: 'Add', sub: 'Subtract', int: 'Overlap' }[mode], tone = mode === 'sub' ? 'no' : undefined;
  if (h && h.a) { if (h.taken && pselNow() && pselNow().id === h.taken && mode === 'new') return null; const b = pobBox(st, h); return { svg: mode === 'new' ? 'pick' : mode, text: `${word} ${cuePx(b[2] - b[0])} × ${cuePx(b[3] - b[1])}`, tone }; }
  if (st && st.seek && performance.now() - st.seek > 250) return { svg: 'spin', text: 'Looking' };
  if (st && st.scan) return { svg: 'spin', text: 'Finding objects ' + Math.round(st.scan.p * 100) + '%' };
  if (h && h.none) return { svg: 'no', text: 'No object here' };
  return mode === 'new' ? null : { svg: mode, text: word, tone };
}
let cueAt = [0, 0], cueIn = false;
function cueChip() {
  const c = CUE.on && (cueIn || cueDrop) && !in3d() && !(typeof F3D !== 'undefined' && F3D) ? cueChipNow() : null, key = c ? [c.svg, c.icon, c.text, c.tone, c.color].join('|') : '';
  if (key !== CUE.chip) {
    CUE.chip = key;
    cueChipEl.hidden = !c;
    if (c) { cueChipEl.className = 'cue-chip' + (c.tone ? ' ' + c.tone : ''); cueChipEl.innerHTML = (c.color ? `<i class="cue-sw" style="background:${c.color}"></i>` : '') + (c.svg === 'spin' ? '<i class="cue-spin"></i>' : c.icon && ICONS[c.icon] ? icon(c.icon) : c.svg ? `<svg viewBox="0 0 16 16">${CUE_SVG[c.svg]}</svg>` : ''); cueChipEl.append(c.text); }
  }
  if (c) { const w = cueChipEl.offsetWidth; cueChipEl.style.transform = `translate(${Math.round(Math.min(cueAt[0] + 18, innerWidth - w - 8))}px, ${Math.round(Math.min(cueAt[1] + 20, innerHeight - 32))}px)`; }
}

/* ---------------- the canvas edge: which state owns the canvas ---------------- */
const cueFrameEl = document.createElement('div');
cueFrameEl.className = 'cue-frame'; cueFrameEl.hidden = true; cueFrameEl.setAttribute('aria-hidden', 'true');
cueFrameEl.append(document.createElement('span'));
document.body.append(cueFrameEl);
function cueFrameNow() {
  const name = id => { const o = lmOwner(id); return o ? ' · ' + o.name : ''; };
  if (LM) return ['mask', 'Layer mask' + name(LM.id)];
  if (PSM) return ['sel', 'Select and mask'];
  if (PCR) return ['sel', 'Color range'];
  if (PST) return ['sel', 'Transform selection'];
  if (MT) return ['tf', 'Free transform · ' + MT.ids.length + (MT.ids.length > 1 ? ' layers' : ' layer')];
  if (typeof RT !== 'undefined' && RT) return ['edit', (RT_NAMES[RT.mode] || 'Retouch') + ' · ' + RT.layer.name];
  if (typeof SEL !== 'undefined' && SEL) return ['sel', 'Select object · ' + SEL.layer.name];
  if (typeof ERASE !== 'undefined' && ERASE) return ['edit', 'Erase · ' + ERASE.layer.name];
  if (typeof SURF !== 'undefined' && SURF) return ['edit', 'Click a surface'];
  const s = selMedia();
  if (s && tfActive(s)) return ['tf', 'Transform · ' + s.name];
  return null;
}
function cueFrame() {
  const f = CUE.on && designing() && !(typeof F3D !== 'undefined' && F3D) ? cueFrameNow() : null, r = cv.getBoundingClientRect(), s = insets();
  const key = f ? f.join('|') + [s.l, s.r, s.t, s.b, r.width, r.height].join() : '';
  if (key === CUE.frame) return;
  CUE.frame = key;
  cueFrameEl.hidden = !f;
  if (!f) return;
  cueFrameEl.className = 'cue-frame ' + f[0];
  cueFrameEl.firstChild.textContent = f[1];
  const rul = ui.rulers ? RULER : 0;
  Object.assign(cueFrameEl.style, { left: Math.round(r.left + Math.max(0, s.l - 12) + rul) + 'px', right: Math.round(innerWidth - r.right + Math.max(0, s.r - 12)) + 'px', top: Math.round(r.top + s.t - 16) + 'px', bottom: Math.round(innerHeight - r.bottom + s.b - 16) + 'px' });
}

/* ---------------- working ---------------- */
// what the app is working out, if anything: { text, box } (box: what it is worked out for)
function cueBusyNow() {
  const l = currentLayer(), box = x => (x ? layerBounds(x) : null);
  if (tool === 'osel' && POB && !POB.embed) return { text: pobReading(), pts: pobSrcCorners(POB.src) };
  if (POA) return { text: 'Finding the object', pts: POA.pts, at: POA.at };
  if (pselWorking) return { text: 'Finding the subject', box: box(l) };
  if (pselDoing) return { text: 'Making a layer', box: pselNow() ? pselNow().b : null };
  if (mergeBusy) return { text: 'Merging', box: boundsOf(selLayers()) };
  if (typeof bucketJobs !== 'undefined' && bucketJobs) return { text: 'Filling', box: box(l) };
  if (typeof RT !== 'undefined' && RT && RT.busy) return { text: 'Working', box: box(RT.layer) };
  if (typeof SEL !== 'undefined' && SEL && SEL.embed && SEL.busy) return { text: 'Finding the object', box: box(SEL.layer) };
  for (const x of font.design.layers) if (x.kind === 'media') { const b = picBusy(x); if (b) return { text: b.what + (b.p ? ' ' + Math.round(b.p * 100) + '%' : ''), box: box(x) }; }
  return null;
}
function cueSync() {
  const b = cueOn() ? cueBusyNow() : null;
  if (!!b !== !!CUE.busy) { document.body.classList.toggle('cue-busy', !!b); if (b && !cueRaf) cueRaf = requestAnimationFrame(cueTick); else if (!b) cuePaint(); }
  CUE.busy = b;
  cueFrame();
  cueChip();
}
setInterval(() => { if (!document.hidden && typeof layout !== 'undefined') cueSync(); }, 150);

/* ---------------- before: what a press would take ---------------- */
let cueNext = 0;
function cueOverSet(id) {
  if (CUE.over === id) return;
  CUE.over = id;
  for (const r of lyList.querySelectorAll('.cue-over')) r.classList.remove('cue-over');
  if (id) { const l = layerById(id); let row = lyList.querySelector(`.ly-row[data-id="${id}"]`); if (!row && l && l.group) for (const g of groupChain(l)) row = lyList.querySelector(`.ly-grp[data-group="${g.id}"]`) || row; if (row) row.classList.add('cue-over'); }
  cuePaint();
}
// called first of all (the listener is in app-layermask.js, the first file that stops pointer moves on their way)
function cueMove(e) {
  cueAt = [e.clientX, e.clientY];
  cueIn = e.target === cv;
  Object.assign(CUE_KEYS, { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });
  if (!cueOn()) { cueToolMove(e); setTimeout(cueChip, 0); return; }
  const can = cueIn && tool === 'move' && !drag && !spaceDown && !zoomKey && !textEd && !MT && !PST && !PSM && !PCR && !LM && !(typeof RT !== 'undefined' && RT) && !(typeof SEL !== 'undefined' && SEL) && !(typeof pickEl !== 'undefined' && !pickEl.hidden);
  if (!can) cueOverSet(null);
  else if (performance.now() >= cueNext) {
    const t0 = performance.now(), l = inkHeld(gpos(e)) || moveStack(gpos(e))[0] || null, took = performance.now() - t0, s = selMedia();
    cueNext = t0 + (took > 20 ? took * 12 : 45);      // (a heavy design: asked less often, never in the way of the pointer)
    cueOverSet(l && l !== s && !msIds().includes(l.id) ? l.id : null);
  }
  cueToolMove(e);
  setTimeout(cueChip, 0);               // (after the tool in hand has taken the move)
}
addEventListener('pointerdown', () => { cueOverSet(null); cueToolSet(null); setTimeout(cueChip, 0); }, true);
addEventListener('pointerup', () => setTimeout(cueSync, 0), true);
for (const type of ['keydown', 'keyup']) addEventListener(type, e => {
  const was = JSON.stringify(CUE_KEYS);
  Object.assign(CUE_KEYS, { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });
  if (was !== JSON.stringify(CUE_KEYS) || !e.repeat) setTimeout(cueChip, 0);
  if (was !== JSON.stringify(CUE_KEYS)) pobPaint();      // (what a press would do to the lit object)
}, true);
addEventListener('blur', () => { Object.assign(CUE_KEYS, { shift: false, alt: false, ctrl: false }); cueChip(); });
// a row under the pointer: its layers on the canvas
// a menu command pointed at (its item's preview(), popPreview in app-ui.js): the layers it would change are lit in Layers
// (always) and outlined on the canvas (with Action highlights on; hidden ones dashed); null: over
function menuPreview(ids) {
  for (const r of lyList.querySelectorAll('.pre-hit')) r.classList.remove('pre-hit');
  ids = ids && ids.length ? ids : null;
  if (ids) for (const id of ids) {
    const l = layerById(id);
    let row = lyList.querySelector(`.ly-row[data-id="${id}"]`);
    if (!row && l && l.group) for (const g of groupChain(l)) row = lyList.querySelector(`.ly-grp[data-group="${g.id}"]`) || row;      // (in a folded group: the group's row)
    if (row) row.classList.add('pre-hit');
  }
  CUE.row = ids; cuePaint();
}
function cueRowSet(ids) { const key = ids ? ids.join() : ''; if ((CUE.row ? CUE.row.join() : '') === key) return; CUE.row = ids; cuePaint(); }
lyList.addEventListener('pointerover', e => {
  const row = e.target.closest && e.target.closest('.ly-row, .ly-grp');
  if (!cueOn() || !row) return cueRowSet(null);
  cueRowSet(row.dataset.id ? [row.dataset.id] : groupLayers(row.dataset.group).map(l => l.id));
});
lyList.addEventListener('pointerleave', () => cueRowSet(null));

/* ---------------- after: what an action did ---------------- */
const cueSel = () => selLayers().map(l => l.id), cueNames = ids => (ids.length === 1 ? `“${(layerById(ids[0]) || {}).name || 'layer'}”` : ids.length + ' layers');
// name -> [(args) => what it is about, taken before it runs; (was, args, result) => [label, ids, { color, boxes }] or null]
const CUE_ACTIONS = {
  groupSelected: [cueSel, was => ['Grouped ' + cueNames(was), was]],
  ungroupSelected: [cueSel, was => ['Ungrouped', was]],
  duplicateLayer: [null, () => ['Duplicated', cueSel()]],
  duplicateGroup: [null, () => ['Group duplicated', cueSel()]],
  deleteLayer: [id => { const ids = msIds().includes(id) ? msIds() : [id]; return { ids, names: cueNames(ids), boxes: ids.map(layerById).filter(Boolean).map(layerBounds).filter(Boolean) }; }, was => ['Deleted ' + was.names, [], { color: CUE_RED, boxes: was.boxes.slice(0, 24) }]],
  msDelete: [() => ({ names: cueNames(msIds()), boxes: msLayers().map(layerBounds).filter(Boolean) }), was => ['Deleted ' + was.names, [], { color: CUE_RED, boxes: was.boxes.slice(0, 24) }]],
  mergeLayers: [ls => ls.length, (n, a, put) => (put ? [n > 1 ? `Merged ${n} layers` : 'Rasterized', [put.id]] : null)],
  stampVisible: [null, () => ['Stamped what shows', [currentLayer().id]]],
  rasterizeLayers: [null, () => ['Rasterized', cueSel()]],
  arrangeSel: [cueSel, (was, a) => [{ front: 'Brought to front', forward: 'Brought forward', backward: 'Sent backward', back: 'Sent to back' }[a[0]], was]],
  alignSel: [cueSel, (was, a) => ['Aligned ' + { left: 'left', centre: 'centres', right: 'right', top: 'top', middle: 'middles', bottom: 'bottom' }[a[0]], was]],
  distributeSel: [cueSel, (was, a) => ['Distributed ' + (a[0] === 'x' ? 'across' : 'down'), was]],
  clipSel: [cueSel, was => [layerById(was[0]) && layerById(was[0]).clip ? 'Clipped to the layer below' : 'Clipping released', was]],
  hideSel: [cueSel, was => [was.some(id => (layerById(id) || {}).visible) ? 'Shown' : 'Hidden', was]],
  lockSel: [cueSel, was => [was.some(id => (layerById(id) || {}).locked) ? 'Locked' : 'Unlocked', was]],
  groupToggle: [g => groupLayers(g.id).map(l => l.id), (was, a) => [a[0].visible ? 'Group shown' : 'Group hidden', was]],
  groupLock: [g => groupLayers(g.id).map(l => l.id), was => [was.every(id => layerById(id).locked) ? 'Group locked' : 'Group unlocked', was]],
  addInkLayer: [null, () => ['New layer', [currentLayer().id]]],
  newAdjust: [null, (w, a, l) => (l ? ['New adjustment: ' + TGAdjust.TYPES[a[0]].name, [l.id]] : null)],
  lmAdd: [null, (w, a) => { const o = a[0] || lmTarget(); return o ? ['Layer mask added', lmIsGroup(o) ? groupLayers(o.id).map(l => l.id) : [o.id]] : null; }],
  lmDelete: [null, (w, a) => { const o = a[0]; return ['Layer mask deleted', o && o.kind ? [o.id] : [], { color: CUE_RED }]; }],
  lmToggle: [null, (w, a) => { const o = a[0]; return [o && o.userMask && o.userMask.on === false ? 'Mask off' : 'Mask on', o && o.kind ? [o.id] : []]; }],
  lyDrop: [null, (w, a) => ['Moved', a[0].startsWith('group:') ? groupLayers(a[0].slice(6)).map(l => l.id) : msIds().includes(a[0]) ? msIds() : [a[0]]]],
  pasteLayers: [null, () => ['Pasted', cueSel()]],
  pasteLayerClip: [null, () => ['Pasted', cueSel()]],
  pselVia: [null, (w, a) => [a[0] ? 'Cut to a new layer' : 'Copied to a new layer', cueSel()]],
  pselPaste: [null, () => ['Pasted', cueSel()]],
  pselFill: [null, (w, a) => [a[1] ? 'Stroked' : 'Filled', [currentLayer().id]]],
  pselClear: [cueSel, (was, a) => (a[0] ? null : ['Hidden by the mask', was, { color: CUE_RED }])],      // (quiet: part of a cut)
  pselSave: [null, () => ['Selection saved', []]],
  selectAllLayers: [null, () => ['Selected ' + cueNames(msIds()), msIds(), { always: true }]],
  copyLayers: [cueSel, was => ['Copied ' + cueNames(was), was, { always: true }]],
  bucketColour: [null, (w, a) => ['Filled', [a[0].id]]],
  bucketFrame: [null, (w, a) => ['Filled', [a[0].id]]],
  bucketCanvas: [null, () => ['Canvas filled', []]],
};
let cueDepth = 0;
function cueWrap(f, name) {
  const [before, after] = CUE_ACTIONS[name];
  return function (...a) {
    const outer = cueDepth === 0, step = fxRev;      // (fxRev: up with every undo step)
    let was = null;
    if (outer && before && cueOn()) try { was = before(...a); } catch (e) { was = null; }
    cueDepth++;
    let r;
    try { r = f.apply(this, a); } finally { cueDepth--; }
    const done = v => { if (!outer || (before && was === null && cueOn())) return; try { const c = after(was, a, v); if (c && c[0] && (fxRev !== step || (c[2] && c[2].always))) cueAction(c[0], c[1], c[2] || {}); } catch (e) { /* a cue never stops the action it is about */ } };
    if (r && typeof r.then === 'function') r.then(done, () => {}); else done(r);
    return r;
  };
}
// undo and redo: what they changed
function cueHistory(f, word) {
  return function () {
    if (!cueOn() || cueDepth) return f.apply(this, arguments);
    const many = font.design.layers.length > 400, saved = () => new Map(many ? font.design.layers.map(l => [l.id, '']) : JSON.parse(serialize()).design.layers.map(l => [l.id, JSON.stringify(l)])), was = saved(),      // (as saved: the same fields in the same order, whether drawn or read back)
      boxes = new Map(font.design.layers.map(l => [l.id, layerBounds(l)])), order = font.design.layers.map(l => l.id).join(), sel = pselNow(), step = hist.length, left = fut.length;
    cueDepth++;
    let r;
    try { r = f.apply(this, arguments); } finally { cueDepth--; }
    if (hist.length === step && fut.length === left || !designing()) return r;
    const now = font.design.layers, after = saved(), hit = many ? [] : now.filter(l => was.get(l.id) !== after.get(l.id)).map(l => l.id), gone = [...was.keys()].filter(id => !now.some(l => l.id === id));
    if (pselNow() !== sel && !hit.length && !gone.length) cueSelection(sel, pselNow());
    cueAction(word, hit, { color: undefined, boxes: [...hit.map(layerById).map(layerBounds), ...gone.map(id => boxes.get(id))].filter(Boolean).slice(0, 24) });
    CUE.last.order = order !== now.map(l => l.id).join();
    return r;
  };
}
document.addEventListener('DOMContentLoaded', () => {
  const put0 = pselPut, msd = msDraw, toast0 = toast, undo0 = undo, redo0 = redo;
  pselPut = function () { const was = pselNow(), r = put0.apply(this, arguments); cueSelection(was, pselNow()); return r; };
  msDraw = function () { const r = msd.apply(this, arguments); if (CUE.flashes.length || CUE.over || CUE.row || CUE.busy || PLY || cueTool || (drag && drag.k === 'multi')) { if (!cueRaf) cueRaf = requestAnimationFrame(cueTick); } cueFrame(); cueChip(); return r; };
  undo = cueHistory(undo0, 'Undo'); redo = cueHistory(redo0, 'Redo');
  // a message that a layer is locked or hidden: that layer flashes
  toast = function (msg) {
    const r = toast0.apply(this, arguments), m = /“([^”]+)”.*\b(locked|hidden)\b/.exec(String(msg));
    if (m && designing()) { const cur = currentLayer(), l = cur && cur.name === m[1] ? cur : font.design.layers.find(x => x.name === m[1]); if (l && (l.locked || !l.visible)) cueRefuse(l); }
    return r;
  };
  groupSelected = cueWrap(groupSelected, 'groupSelected'); ungroupSelected = cueWrap(ungroupSelected, 'ungroupSelected');
  duplicateLayer = cueWrap(duplicateLayer, 'duplicateLayer'); duplicateGroup = cueWrap(duplicateGroup, 'duplicateGroup');
  deleteLayer = cueWrap(deleteLayer, 'deleteLayer'); msDelete = cueWrap(msDelete, 'msDelete');
  mergeLayers = cueWrap(mergeLayers, 'mergeLayers'); stampVisible = cueWrap(stampVisible, 'stampVisible');
  if (typeof rasterizeLayers === 'function') rasterizeLayers = cueWrap(rasterizeLayers, 'rasterizeLayers');
  arrangeSel = cueWrap(arrangeSel, 'arrangeSel'); alignSel = cueWrap(alignSel, 'alignSel'); distributeSel = cueWrap(distributeSel, 'distributeSel');
  clipSel = cueWrap(clipSel, 'clipSel'); hideSel = cueWrap(hideSel, 'hideSel'); lockSel = cueWrap(lockSel, 'lockSel');
  groupToggle = cueWrap(groupToggle, 'groupToggle'); groupLock = cueWrap(groupLock, 'groupLock');
  addInkLayer = cueWrap(addInkLayer, 'addInkLayer'); newAdjust = cueWrap(newAdjust, 'newAdjust');
  lmAdd = cueWrap(lmAdd, 'lmAdd'); lmDelete = cueWrap(lmDelete, 'lmDelete'); lmToggle = cueWrap(lmToggle, 'lmToggle');
  lyDrop = cueWrap(lyDrop, 'lyDrop'); pasteLayers = cueWrap(pasteLayers, 'pasteLayers'); pasteLayerClip = cueWrap(pasteLayerClip, 'pasteLayerClip');
  pselVia = cueWrap(pselVia, 'pselVia'); pselPaste = cueWrap(pselPaste, 'pselPaste'); pselFill = cueWrap(pselFill, 'pselFill'); pselClear = cueWrap(pselClear, 'pselClear'); pselSave = cueWrap(pselSave, 'pselSave');
  selectAllLayers = cueWrap(selectAllLayers, 'selectAllLayers'); copyLayers = cueWrap(copyLayers, 'copyLayers');
  if (typeof bucketColour === 'function') { bucketColour = cueWrap(bucketColour, 'bucketColour'); bucketFrame = cueWrap(bucketFrame, 'bucketFrame'); bucketCanvas = cueWrap(bucketCanvas, 'bucketCanvas'); }
  // handlers that kept the old function
  $('#lyAdd').onclick = () => addInkLayer(); $('#dUndo').onclick = () => undo(); $('#dRedo').onclick = () => redo();
  $('#lyUp').onclick = () => arrangeSel('forward'); $('#lyDown').onclick = () => arrangeSel('backward');
});
