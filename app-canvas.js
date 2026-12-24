/* Typegen app: glyph overview (left panel) and the editor canvas: resize, fit, draw, vector overlay.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- glyph overview (left panel) ---------------- */

const tiles = new Map();
const SVG_NS = 'http://www.w3.org/2000/svg';

function customCps() {
  return Object.keys(font.glyphs).map(Number).filter(cp => !SET_CPS.has(cp)).sort((a, b) => a - b);
}

const GROUP_SHORT = { Uppercase: 'A–Z', Lowercase: 'a–z', Numbers: '0–9', Punctuation: '!?&', Custom: '★' };
function buildGlyphPanel() {
  const list = $('#glyphList');
  list.replaceChildren();
  tiles.clear();
  const groups = SETS.map(s => ({ name: s.name, cps: [...s.chars].map(c => c.codePointAt(0)) }));
  const custom = customCps();
  if (custom.length) groups.push({ name: 'Custom', cps: custom });
  for (const grp of groups) {
    const t = document.createElement('div');
    t.className = 'set-title';
    t.title = grp.name;                     // a range for Icons only, the name otherwise (styles.css, labels)
    t.append(Object.assign(document.createElement('span'), { className: 'g-short', textContent: GROUP_SHORT[grp.name] || grp.name }),
      Object.assign(document.createElement('span'), { className: 'g-long', textContent: grp.name }));
    const wrap = document.createElement('div');
    wrap.className = 'tiles';
    for (const cp of grp.cps) {
      const b = document.createElement('button');
      b.className = 'tile';
      b.dataset.cp = cp;
      tiles.set(cp, b);
      wrap.append(b);
      updateTile(cp);
    }
    list.append(t, wrap);
  }
}

function tileName(cp) {
  const g = font.glyphs[cp];
  if (cp === 32) return 'space';
  if (isPUA(cp)) return g?.label || 'symbol';
  return String.fromCodePoint(cp);
}

function updateTile(cp) {
  const el = tiles.get(cp);
  if (!el) return;
  const g = font.glyphs[cp], m = font.metrics, s = font.style;
  el.replaceChildren();
  el.classList.toggle('on', cp === curCp);
  el.title = `${tileName(cp)}  ${cpLabel(cp)}`;
  if (g && !isEmpty(g)) {
    const tan = slantTan();
    const w = g.adv * s.width + tan * m.ascent, h = rows();
    const side = Math.max(w, h) + 2;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `${(w - side) / 2} ${-m.ascent - (side - h) / 2} ${side} ${side}`);
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', gpath(cp).d);
    path.setAttribute('transform', `matrix(${s.width} 0 ${-tan} 1 0 0)`);
    svg.append(path);
    el.append(svg);
    if (isPUA(cp) || cp === 32) return;
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = String.fromCodePoint(cp);
    el.append(tag);
  } else {
    const ph = document.createElement('span');
    ph.className = 'ph';
    ph.textContent = cp === 32 ? '␣' : isPUA(cp) ? (g?.label || '◇').slice(0, 4) : String.fromCodePoint(cp);
    if (isPUA(cp)) ph.style.fontSize = '10px';
    el.append(ph);
  }
}

function selectGlyph(cp) {
  finishPen();
  sel = null;
  const prev = curCp;
  curCp = cp;
  G();
  tiles.get(prev)?.classList.remove('on');
  const el = tiles.get(cp);
  if (el) { el.classList.add('on'); el.scrollIntoView({ block: 'nearest' }); }
  syncGlyphUI();
  fitView();
  draw();
}

function stepGlyph(dir) {
  const order = [...tiles.keys()];
  const i = order.indexOf(curCp);
  selectGlyph(order[(i + dir + order.length) % order.length]);
}
// the next one with nothing drawn, in the Glyphs window's order, round to the start (the space is meant to be empty)
function nextEmptyGlyph() {
  const order = [...tiles.keys()], i = order.indexOf(curCp), cp = order.map((_, k) => order[(i + 1 + k) % order.length]).find(c => c !== 32 && isEmpty(font.glyphs[c]));
  if (cp === undefined || cp === curCp) return toast(cp === undefined ? 'Every glyph is drawn' : 'This is the only empty glyph left');
  selectGlyph(cp);
}

/* ---------------- editor canvas ---------------- */

const cv = $('#cv'), ctx = cv.getContext('2d');
let cw = 0, chh = 0, dpr = 1;
let drag = null, hover = null, spaceDown = false;
let booted = false;      // (app-boot.js: a size watcher can fire while the later files are still loading; nothing is fitted or painted before they are in)

function resizeCanvas() {
  const r = $('#canvasWrap').getBoundingClientRect();
  dpr = window.devicePixelRatio || 1;
  cw = r.width; chh = r.height;
  cv.width = Math.round(cw * dpr); cv.height = Math.round(chh * dpr);
}

// fit the view: each mode's `fit` hook (app-modes.js): Design fitDesign, Lettering fitLettering, 3D none (its own
// camera, app-mode3d.js), Font the glyph below
function fitView() { return booted ? modeHook('fit') : undefined; }
defineMode('font', { fit: fitGlyph });
defineMode('design', { fit: () => fitDesign() });
defineMode('lettering', { fit: () => fitLettering() });
function fitGlyph() {
  const g = G(), m = font.metrics, h = rows();
  const ins = insets(); if (optBar.hidden) ins.t += OPT_H;      // (room for the options bar whether it shows or not: a tool that brings it hid the glyph's name line)
  const aw = cw - ins.l - ins.r, ah = chh - ins.t - ins.b;   // area not covered by docked UI
  view.z = clamp(Math.min((aw - 220) / g.adv, (ah - 60) / h), 4, 70);
  view.user = false;                     // fitted by the app: keep fitting when the window changes size
  view.x = Math.round(ins.l + (aw - g.adv * view.z) / 2);
  view.y = Math.round(ins.t + (ah - h * view.z) / 2 + m.ascent * view.z);
  syncZoom();
}
const syncZoom = () => { const p = view.z / 30 * 100; $('#zoomBtn').textContent = $('#dZoom').textContent = (p < 1 ? +p.toPrecision(2) : Math.abs(p - Math.round(p)) < 0.05 || p >= 1000 ? Math.round(p) : p.toFixed(1)) + '%'; };

/* ----- the canvas background: kept in its own canvas, copied in each frame ----- */
// Fill, frame label, white frame, tracing image, reference letter and grid sit under the ink and only change when the
// view, the glyph, its width or a View setting changes. They are painted into bgCvs when its key changes, and each frame
// copies that canvas in 1:1 (same pixels as painting them here). Then the canvas state is set as painting them leaves it.
const bgCvs = document.createElement('canvas'), bgCtx = bgCvs.getContext('2d');
let bgKey = '', bgTrace = null;
function paintBackground(g, m, z, fx, fy, fw, fh) {
  const label = `${tileName(curCp)}   ${cpLabel(curCp)}   ` + (labelsMode === 'icons' ? `↔ ${g.adv}` : `${g.adv} wide`);
  const ref = ui.showRef && !ui.traceImg && !isPUA(curCp) && curCp !== 32, grid = ui.showGrid && z >= 5;
  const key = [cv.width, cv.height, dpr, cw, chh, fx, fy, fw, fh, z, view.y, label, ref ? curCp + ':' + m.cap : '', grid ? g.adv + 'x' + rows() : ''].join('|');
  if (key !== bgKey || bgTrace !== ui.traceImg) {
    bgKey = key; bgTrace = ui.traceImg;
    if (bgCvs.width !== cv.width || bgCvs.height !== cv.height) { bgCvs.width = cv.width; bgCvs.height = cv.height; }
    const c = bgCtx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, bgCvs.width, bgCvs.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#1e1e1e';
    c.fillRect(0, 0, cw, chh);
    // frame label, like a design-tool frame title
    c.font = '11px Inter, "Segoe UI", system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.fillText(label, fx, fy - 12);
    // frame
    c.fillStyle = '#fff';
    c.fillRect(fx, fy, fw, fh);
    c.save();
    c.beginPath();
    c.rect(fx, fy, fw, fh);
    c.clip();
    // an image of your own to trace over: fitted to the height of the frame, top-left corner on the frame's corner
    if (ui.traceImg) {
      c.globalAlpha = 0.35;
      c.drawImage(ui.traceImg, fx, fy, fh * ui.traceImg.width / ui.traceImg.height, fh);
      c.globalAlpha = 1;
    }
    // faint reference letter to trace over: its ink centred across the frame, standing on the baseline
    if (ref) {
      const ch = String.fromCodePoint(curCp);
      c.font = `${m.cap * z / 0.716}px Arial, Helvetica, sans-serif`;
      c.fillStyle = 'rgba(13,153,255,0.13)';
      const tm = c.measureText(ch), il = tm.actualBoundingBoxLeft || 0, ir = tm.actualBoundingBoxRight || tm.width;
      c.fillText(ch, fx + fw / 2 - (ir - il) / 2, view.y);
    }
    // grid
    if (grid) {
      c.beginPath();
      for (let i = 1; i < g.adv; i++) { const x = Math.round(fx + i * z) + 0.5; c.moveTo(x, fy); c.lineTo(x, fy + fh); }
      for (let r = 1; r < rows(); r++) { const y = Math.round(fy + r * z) + 0.5; c.moveTo(fx, y); c.lineTo(fx + fw, y); }
      c.strokeStyle = '#e4e4e4';
      c.lineWidth = 1;
      c.stroke();
    }
    c.restore();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (bgCvs.width && bgCvs.height) ctx.drawImage(bgCvs, 0, 0);      // (a canvas of no size yet, at boot in a hidden window, cannot be copied)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.font = '11px Inter, "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
}

// The pointer moves over a design at rest: the nib, the rulers' marks and the outlines follow it, the artwork does not change.
// It was painted whole for each move, 15 ms and more with some hundreds of layers. The first move keeps a picture of it and the
// next ones start from that; any other paint (draw) drops it, and it is made again after ART_MS whatever happens.
const ART_MS = 500;
let artCv = null, artKey = '', artAt = 0, artKeep = false;
const artNow = () => [cv.width, cv.height, dpr, view.x, view.y, view.z, fxRev, hist.length, designSel, font.design.active, font.design.layers.length, tool, tokenOf(font.design)].join('|');
function hoverDraw() {
  if (!designing() || drag || !booted || TZB) return draw();
  if (artKey && artKey === artNow() && performance.now() - artAt < ART_MS) { statusSoon(); return drawEditor(true); }
  artKeep = true;
  try { return draw(); } finally { artKeep = false; }
}
function artTake() {
  if (!cv.width || !cv.height) return;
  if (!artCv) artCv = document.createElement('canvas');
  if (artCv.width !== cv.width || artCv.height !== cv.height) { artCv.width = cv.width; artCv.height = cv.height; }
  const c = artCv.getContext('2d');
  c.globalCompositeOperation = 'copy'; c.drawImage(cv, 0, 0);
  artKey = artNow(); artAt = performance.now();
}

function draw() {
  if (!booted) return;
  artKey = '';
  if (drawDefer) return drawSoon();                 // (a dragged value: one paint per screen frame, however many input events arrive)
  cancelFrame();                                   // (a paint waiting for its frame is replaced by this one)
  if (typeof statusSoon === 'function') statusSoon();      // (status bar and window counts, at most ten times a second)
  if (typeof syncToolRoom === 'function') syncToolRoom();      // (the floating tools stand clear of the rulers when those are shown)
  procSync();
  if (Locks.warnings.size) lockWarnCheck();         // (a locked key draws with the current code: one toast a session)
  const r = modeHook('draw');                       // the mode's own paint (app-modes.js): Lettering drawLettering, 3D m3dDraw, Font and Design below
  if (pvLook !== null && pvLook !== pvLookNow()) drawPreview();      // (the typeface's styles or Volume changed: the preview strip wears them too)
  return r;
}
defineMode('font', { draw: () => drawEditor() });
defineMode('design', { draw: () => drawEditor() });
defineMode('lettering', { draw: () => drawLettering() });
// the glyph editor (Font) or the design canvas (Design): one paint, design mode's layers where it differs
// (still: over the picture of the artwork just kept, hoverDraw)
function drawEditor(still) {
  const g = G(), m = font.metrics, z = view.z, des = designing();
  if (des && propGesture) textEdgeKeep();      // (a text that starts on the right, made wider in Properties: app-text-rtl.js)
  const fx = view.x, fy = view.y - m.ascent * z, fw = g.adv * z, fh = rows() * z;
  if (still) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(artCv, 0, 0); designPen(); }
  else if (des) paintDesignBackground(); else paintBackground(g, m, z, fx, fy, fw, fh);

  // ink
  if (!still) {
  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(z, z);
  ctx.fillStyle = '#111';
  if (!des) drawStyleGhost(g, z);
  if (des) { fxFrameStart(); drawDesignLayers(ctx); }      // (fxFrameStart: this paint's time for new effect passes, app-fx.js)
  else if (ui.fxEdit !== false && fontFxOn()) typefaceFxPaint(ctx, g => { g.fillStyle = '#111'; g.fill(gpath(curCp).p, 'nonzero'); }, false, 'ed|' + curCp + '|' + tokenOf(gpath(curCp)));      // (the typeface's styles, app-fx.js; View › Show effects while editing)
  else {
    const ink = gpath(curCp).p;
    ctx.fill(ink, 'nonzero');
    // where it leaves the letter's frame it is light on the dark ground: an accent above the frame, a tail beside it were black on near black
    ctx.beginPath(); ctx.rect(-1e5, -1e5, 2e5, 2e5); ctx.rect((fx - view.x) / z, (fy - view.y) / z, fw / z, fh / z); ctx.clip('evenodd');
    ctx.fillStyle = '#c4c4c4'; ctx.fill(ink, 'nonzero');
  }
  if (drag?.k === 'line') {
    const tmp = [];
    strokeContours({ w: ui.brushW, pts: [drag.a.x, drag.a.y, drag.b.x, drag.b.y] }, tmp);
    ctx.fillStyle = 'rgba(13,153,255,0.7)';
    ctx.fill(new Path2D(toD(tmp)));
  }
  ctx.restore();
  if (des) boardFocusMask();                       // View › Focus artboards: grey over the canvas round the boards (app-boards.js)
  if (des && artKeep) artTake();
  }

  if (tool === 'pen' || tool === 'node') drawVectorOverlay(g);
  if (tool === 'shape') { drawShapeGuides(g); drawSweepGuides(g); drawPaintGuides(g); }
  if (tool === 'sweep') { drawShapeGuides(g); drawSweepGuides(g); }
  if (tool === 'paint') { drawShapeGuides(g); drawPaintGuides(g); }
  if (tool === 'width') drawStrokeLines(g);

  // guides
  const guide = (row, label, color) => {
    const y = Math.round(view.y - row * z) + 0.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(fx - 26, y); ctx.lineTo(fx + fw + 26, y); ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = '10px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(label, fx - 32, y + 3);
  };
  if (!des) {
    guide(m.cap, 'Cap', 'rgba(13,153,255,0.75)');
    guide(m.xh, 'x-height', 'rgba(13,153,255,0.75)');
    guide(0, 'Baseline', '#f24822');
  }
  ctx.textAlign = 'left';

  // hover cell / rectangle preview
  ctx.strokeStyle = '#0d99ff';
  ctx.lineWidth = 1.5;
  if (drag?.k === 'rect') {
    const c0 = Math.min(drag.c0, drag.c1), c1 = Math.max(drag.c0, drag.c1);
    const r0 = Math.min(drag.r0, drag.r1), r1 = Math.max(drag.r0, drag.r1);
    ctx.fillStyle = drag.erase ? 'rgba(242,72,34,0.3)' : 'rgba(13,153,255,0.3)';
    ctx.fillRect(view.x + c0 * z, view.y + r0 * z, (c1 - c0 + 1) * z, (r1 - r0 + 1) * z);
    ctx.strokeRect(view.x + c0 * z, view.y + r0 * z, (c1 - c0 + 1) * z, (r1 - r0 + 1) * z);
  } else if (hover && !drag && ['pencil', 'rect', 'fill'].includes(tool) && inFrame(hover.c, hover.r)) {
    ctx.strokeRect(view.x + hover.c * z + 0.5, view.y + hover.r * z + 0.5, z - 1, z - 1);
  } else if (hover && ['brush', 'line', 'eraser'].includes(tool)) {
    const rad = (tool === 'eraser' ? 0.5 : ui.brushW / 2) * z, kindOn = tool !== 'eraser' && brushId() ? (ironBrush() ? ui.iron : (flowBrush() && ui.kind) || (circuitBrush() ? ui.element : wingBrush() ? ui.wing : '')) : '', threadMode = kindOn === 'thread';
    ctx.beginPath();
    if (kindOn) ctx.setLineDash([3, 3]);
    ctx.arc(view.x + hover.x * z, view.y + hover.y * z, Math.max(rad, 2), 0, Math.PI * 2);
    strokeSel();                        // (seen on blue, dark and busy pictures too: app-design.js)
    ctx.setLineDash([]);
    if (threadMode) { ctx.beginPath(); ctx.arc(view.x + hover.x * z, view.y + hover.y * z, Math.max(threadW() / 2 * z, 1.5), 0, Math.PI * 2); ctx.fill(); }
    if (kindOn) { const cutting = wingBrush() && tool === 'brush' && (altDown || ui.neg); ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = cutting ? '#f24822' : '#0d99ff'; ctx.fillText((cutting ? 'Cut · ' : '') + KIND_NAMES[kindOn], view.x + hover.x * z + Math.max(rad, 2) + 8, view.y + hover.y * z - 8); }
    if (tool === 'brush' && flowBrush() && (ui.sigilStyle !== 'blade' || ui.precise)) { ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#0d99ff'; ctx.fillText(snapFinLabel() || sigilLabel(), view.x + hover.x * z + Math.max(rad, 2) + 8, view.y + hover.y * z + (kindOn ? 6 : -8)); }
    if (drag && drag.k === 'size') {
      ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#0d99ff';
      ctx.fillText(fmtSize(ui.brushW), view.x + hover.x * z + Math.max(rad, 2) + 8, view.y + hover.y * z + 4);
    }
  }

  ctx.save();                                            // onion skin of the wing blade stroke in hand, or of the click to come
  ctx.translate(view.x, view.y); ctx.scale(z, z);
  paintWingGhost(z);
  ctx.restore();

  // frame outline + width handle (design mode: no frame)
  if (des) { drawDesignOverlay(); return syncBar(); }
  ctx.strokeStyle = '#0d99ff';
  ctx.lineWidth = 1;
  ctx.strokeRect(fx - 0.5, fy - 0.5, fw + 1, fh + 1);
  ctx.fillStyle = '#fff';
  const handle = (x, y, w, h) => { ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); };
  handle(fx + fw - 3.5, fy + fh / 2 - 9.5, 7, 19);          // glyph width
  handle(fx + fw / 2 - 9.5, fy - 4.5, 19, 7);               // ascender
  handle(fx + fw / 2 - 9.5, fy + fh - 3.5, 19, 7);          // descender
  syncBar();
}

// Font mode: the letter as Stretch and Slant make it in Preview and in the exported font, a faint outline behind the one being
// drawn (which stays upright, so the pen draws where it points), with its right edge
function drawStyleGhost(g, z) {
  const s = font.style, tan = slantTan();
  if ((s.width === 1 && !tan) || isEmpty(g)) return;
  const p = new Path2D(), m = font.metrics, x = g.adv * s.width;
  p.addPath(gpath(curCp).p, new DOMMatrix([s.width, 0, -tan, 1, 0, 0]));
  ctx.save();
  ctx.fillStyle = 'rgba(13,153,255,0.14)'; ctx.fill(p, 'nonzero');
  ctx.strokeStyle = 'rgba(13,153,255,0.6)'; ctx.lineWidth = 1 / z; ctx.stroke(p);
  if (s.width !== 1) { ctx.setLineDash([4 / z, 3 / z]); ctx.beginPath(); ctx.moveTo(x, -m.ascent); ctx.lineTo(x, rows() - m.ascent); ctx.stroke(); }
  ctx.restore();
}

function drawVectorOverlay(g) {
  const z = view.z, X = x => view.x + x * z, Y = y => view.y + y * z;
  const trace = (nodes, closed) => {
    ctx.beginPath();
    ctx.moveTo(X(nodes[0].x), Y(nodes[0].y));
    const n = nodes.length;
    for (let i = 1; i <= (closed ? n : n - 1); i++) {
      const a = nodes[i - 1], b = nodes[i % n];
      ctx.bezierCurveTo(X(a.ox), Y(a.oy), X(b.ix), Y(b.iy), X(b.x), Y(b.y));
    }
  };
  const handles = n => {
    ctx.strokeStyle = '#0d99ff';
    ctx.fillStyle = '#fff';
    for (const [hx, hy] of [[n.ix, n.iy], [n.ox, n.oy]]) {
      if (hx === n.x && hy === n.y) continue;
      ctx.beginPath(); ctx.moveTo(X(n.x), Y(n.y)); ctx.lineTo(X(hx), Y(hy)); ctx.stroke();
      ctx.beginPath(); ctx.arc(X(hx), Y(hy), 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  };
  ctx.lineWidth = 1.2;
  for (const pt of g.paths) {
    const active = pt === penPath || sel?.path === pt;
    trace(pt.nodes, pt.closed);
    ctx.strokeStyle = active ? '#0d99ff' : 'rgba(13,153,255,0.6)';
    ctx.stroke();
  }
  if (penPath && hover && !drag) {       // rubber band to where the next point would go
    const last = penPath.nodes[penPath.nodes.length - 1];
    ctx.beginPath();
    ctx.moveTo(X(last.x), Y(last.y));
    ctx.bezierCurveTo(X(last.ox), Y(last.oy), X(hover.x), Y(hover.y), X(hover.x), Y(hover.y));
    ctx.strokeStyle = 'rgba(13,153,255,0.6)';
    ctx.stroke();
  }
  if (sel?.node) handles(sel.node);
  if (drag?.k === 'pen') handles(drag.node);
  for (const pt of g.paths) {
    pt.nodes.forEach((n, i) => {
      const first = pt === penPath && i === 0;
      ctx.fillStyle = sel?.node === n ? '#0d99ff' : '#fff';
      ctx.strokeStyle = '#0d99ff';
      ctx.beginPath();
      if (first) ctx.arc(X(n.x), Y(n.y), 5, 0, Math.PI * 2); else ctx.rect(X(n.x) - 3.5, Y(n.y) - 3.5, 7, 7);
      ctx.fill(); ctx.stroke();
    });
  }
}
