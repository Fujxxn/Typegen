/* Typegen app: retouching pictures (design mode), from Picture tools: Clone stamp, Healing brush, Spot healing,
   Content-aware fill, Content-aware move and the Eraser (one retouch step, switched on its bar; the toolbar's Eraser on a
   picture starts it), Crop (its own tool too, C; with content-aware fill for
   a crop pulled past the picture) and Content-aware scale. The pixel maths is in retouch.js (TGRetouch); big jobs run
   in a worker made from its source, so the page stays live.
   Shares one scope with the other app files (classic scripts, loaded in order by index.html); loaded after app-vision.js
   (it uses its step bar, picture frame and menu rows).

   The retouch step paints on a full-size copy of the picture (RT.work), which the canvas draws in the picture's place
   (mediaFrame, app-media.js) while the step is on. Done (Enter) keeps it as a new picture file, one undo step, with the
   old file's depth map and cutout copied over (only small parts changed); Ctrl Z inside the step takes back one stroke;
   Esc keeps nothing. Crop and Content-aware scale change the picture's size: their result is a new file too, and the
   layer's box follows so what is kept stays where it was. Checks: node --test _test/retouch.test.js,
   node _test/regress/ui.js retouch */

let RT = null;                           // the step: { layer, mode, W, H, work, ... } (see rtStart, cropStart, scaleStart)
const RT_TOOLS = { eraser: 'rub', stamp: 'stamp', heal: 'heal', spot: 'spot' };      // the toolbar's tools that work on a picture, and the step each starts
const RT_PAINT_MODES = ['stamp', 'heal', 'spot', 'fill', 'move', 'rub'];
const RT_NAMES = { stamp: 'Clone stamp', heal: 'Healing brush', spot: 'Spot healing', fill: 'Content-aware fill', move: 'Content-aware move', rub: 'Eraser', crop: 'Crop', scale: 'Content-aware scale' };
Object.assign(VI, {
  stamp: '<path d="M6 2.5h4v3.5l2.5 2v1.5h-9V8L6 6z"/><path d="M3 12.5h10"/>',
  heal: '<rect x="2" y="5.5" width="12" height="5" rx="2.5" transform="rotate(-45 8 8)"/><path d="M7 7.2h.01M8.8 8.8h.01M7 8.8h.01M8.8 7.2h.01" stroke-width="1.6" stroke-linecap="round"/>',
  spot: '<rect x="2" y="5.5" width="12" height="5" rx="2.5" transform="rotate(-45 8 8)"/><path d="M12.5 2v2.5M11.3 3.2h2.5" stroke-width="1"/>',
  fill: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5" stroke-dasharray="1.6 1.4"/><path d="M5 11l2.5-3 1.8 2 1.2-1.4L12 11z" fill="currentColor" stroke="none"/>',
  move: '<rect x="2.5" y="6.5" width="6" height="6" rx="1" stroke-dasharray="1.6 1.4"/><rect x="7.5" y="3.5" width="6" height="6" rx="1"/>',
  crop: '<path d="M4.5 1.5v10h10M1.5 4.5h10v10"/>',
  rub: '<path d="M6 13L3 10l7-7 4 4-6 6z"/><path d="M6 13h8"/>',
  soft: '<circle cx="8" cy="8" r="2.6" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="5.6" stroke-dasharray="1.4 1.6"/>',
  scale: '<path d="M2 8h12M2 8l2.5-2.5M2 8l2.5 2.5M14 8l-2.5-2.5M14 8l-2.5 2.5"/><path d="M8 3v10" stroke-dasharray="1.4 1.4"/>',
  ok: '<path d="M3 8.5l3 3 7-7"/>',
  align: '<path d="M3 13l4-4M9 7l4-4"/><circle cx="8" cy="8" r="1.4"/>',
});

/* ---------------- the worker ---------------- */
function retouchHandle(R, m, post) {
  try {
    if (m.op === 'fill') {
      const out = R.fill({ w: m.w, h: m.h, data: new Uint8ClampedArray(m.data) }, new Uint8Array(m.hole), { seed: 7 });
      return post({ seq: m.seq, out: out ? out.buffer : null }, out ? [out.buffer] : []);
    }
    if (m.op === 'plan') {
      const plan = R.scalePlan({ w: m.w, h: m.h, data: new Uint8ClampedArray(m.data) }, m.prot ? new Uint8ClampedArray(m.prot) : null, m.w2, m.h2);
      return post({ seq: m.seq, plan }, [plan.preview.buffer]);
    }
    if (m.op === 'apply') {
      const out = R.scaleApply(new Uint8ClampedArray(m.data), m.W, m.H, m.plan, m.W2, m.H2);
      return post({ seq: m.seq, out: out.buffer }, [out.buffer]);
    }
    post({ seq: m.seq, err: 'unknown job' });
  } catch (err) { post({ seq: m.seq, err: String((err && err.message) || err) }); }
}
let rtWorker, rtSeq = 0;
const rtWait = new Map();
function rtCall(m, transfer = []) {
  m.seq = ++rtSeq;
  if (rtWorker === undefined && /[?&]regress/.test(location.search)) rtWorker = null;      // (tests: on the page, as headless Edge runs on virtual time)
  if (rtWorker === undefined) {
    try {
      const src = `const R = (${TGRetouchFactory})(), H = ${retouchHandle};\nonmessage = e => H(R, e.data, (r, t) => postMessage(r, t || []));`;
      rtWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      rtWorker.onmessage = e => { const w = rtWait.get(e.data.seq); if (w) { rtWait.delete(e.data.seq); w(e.data); } };
      rtWorker.onerror = () => { rtWorker = null; for (const w of rtWait.values()) w({ err: 'worker failed' }); rtWait.clear(); };
    } catch (err) { rtWorker = null; }
  }
  if (!rtWorker) return new Promise(res => retouchHandle(TGRetouch, m, res));
  return new Promise(res => { rtWait.set(m.seq, res); rtWorker.postMessage(m, transfer); });
}

/* ---------------- shared: starting, ending, keeping ---------------- */
Object.assign(ICONS, { stamp: VI.stamp, heal: VI.heal, spot: VI.spot });
const rtCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const rtCtx = c => c.getContext('2d', { willReadFrequently: true });
// the working copy as it is before a stroke (for its undo, and what the stamp copies from): one canvas per step, used
// again by every stroke, so a press on a big photo does not wait for a new full-size canvas
function rtSnap(st) {
  const c = st.snapKept || (st.snapKept = rtCanvas(st.W, st.H)), g = c.getContext('2d');
  g.globalCompositeOperation = 'copy'; g.drawImage(st.work, 0, 0); g.globalCompositeOperation = 'source-over';
  return c;
}
// the picture file of a layer, ready, as { m, img, W, H }; null (with a note) when it can't be retouched
function rtPicture(l) {
  const m = MEDIA.get(l.media.id);
  if (!m || m.status !== 'ready') { toast('The picture is still loading'); return null; }
  if (m.type !== 'image') { toast('Retouching works on still pictures'); return null; }
  return { m, img: m.img, W: m.img.naturalWidth || m.pw, H: m.img.naturalHeight || m.ph };
}
function rtOthersOff() { if (typeof SEL !== 'undefined' && SEL) selEnd(null); if (typeof ERASE !== 'undefined' && ERASE) eraseEnd(); SURF = null; }
function rtEnd() {
  const st = RT;
  if (!st) return;
  rtSrcKeep(st);
  if (st.restore) st.restore();
  RT = null;
  if (visBar) visBar.hidden = true;
  cropToolBack(st);
  draw();
}
// the result kept as a new picture file and the layer switched to it, one undo step.
// keepMaps: the old file's depth map and cutout still fit (same size); change(l): the layer's other changes (box)
async function rtKeep(st, canvas, suffix, keepMaps, change) {
  const l = st.layer;
  st.busy = true; rtBar();
  let id = null;
  const forget = () => { if (!id) return; MEDIA.delete(id); for (const k of ['', 'depth:', 'cut:']) mediaPut(k + id, null).catch(() => {}); };
  try {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    if (RT !== st || !blob) return false;
    id = layerId('m');
    const name = (l.media.name.replace(/\.[^.]+$/, '').replace(/ (retouched|cropped|scaled|erased)$/, '') + ' ' + suffix).slice(0, 34) + '.png';
    const e = await decodeMedia(blob, 'image', name);
    Object.assign(e, { status: 'ready', blob });
    if (RT !== st) { id = null; return false; }
    MEDIA.set(id, e);
    await mediaPut(id, { blob, name, kind: 'image' });
    if (keepMaps) for (const k of ['depth:', 'cut:']) { const rec = await mediaGet(k + l.media.id).catch(() => null); if (rec && rec.data) await mediaPut(k + id, rec); }
    if (RT !== st || !font.design.layers.includes(l)) { forget(); return false; }
    if (st.restore) st.restore();
    RT = null; if (visBar) visBar.hidden = true;
    cropToolBack(st);
    checkpoint();
    l.media = { ...l.media, id, name, pw: e.pw, ph: e.ph };
    if (!keepMaps) delete l.mask;        // (its parts were worked out on the old picture's pixels)
    const was = l.userMask ? { ...l } : null;
    if (change) change(l);
    if (was) lmCarry(was, l);            // (a crop: its layer mask stays where it was, app-layermask.js)
    maskVer++;
    propDone();
    announce(RT_NAMES[st.mode] + ' done');
    return true;
  } catch (err) {
    forget();
    if (RT === st) toast('Could not keep it: ' + String(err && err.message || err), 5000);
    return false;
  } finally { if (RT === st) { st.busy = false; rtBar(); draw(); } }
}
// a pointer on the canvas -> the picture's own pixels (not held to the picture)
function rtPx(st, e) {
  const g = gpos(e), l = st.layer, [ux, uy] = tfBack(l, g.x, g.y);
  let u = (ux - l.x) / l.w, v = (uy - l.y) / l.h;
  if (l.flipX) u = 1 - u;
  if (l.flipY) v = 1 - v;
  return { u, v, X: u * st.W, Y: v * st.H };
}
const rtScreen = (st, X, Y) => picFrame(st.layer).at(X / st.W, Y / st.H);
// a brush radius in screen px -> in the picture's pixels
function rtRadius(st) { const F = picFrame(st.layer); return Math.max(1, st.size * (st.W / (Math.hypot(F.ex[0], F.ex[1]) || 1) + st.H / (Math.hypot(F.ey[0], F.ey[1]) || 1)) / 2); }

/* ---------------- the retouch step: stamp, heal, spot, fill, move ---------------- */
function rtStart(l, mode) {
  if (RT && RT.layer === l && RT_PAINT_MODES.includes(RT.mode)) { RT.mode = mode; rtBar(); draw(); return; }
  if (RT) rtEnd();
  rtOthersOff();
  const p = rtPicture(l);
  if (!p) return;
  const work = rtCanvas(p.W, p.H);
  rtCtx(work).drawImage(p.img, 0, 0);
  const k = Math.min(1, 1024 / Math.max(p.W, p.H));
  RT = { layer: l, mode, W: p.W, H: p.H, img: p.img, work, paint: rtCanvas(p.W * k, p.H * k), size: rtSize, hard: 0.35, aligned: true, src: null, offset: null, undo: [], edits: 0, busy: false };
  rtBar(); draw();
}
// the brush's size (its radius on screen): [ ] and Alt + scroll (sizeWheel, app-select.js). Before a picture is pressed:
// the size the next step starts with
let rtSize = 20;
function rtResize(d) {
  const r = clamp((RT ? RT.size : rtSize) * Math.pow(1.12, d), 2, 300);
  if (RT) RT.size = r; else rtSize = r;
  draw(); sizeSaid(r * 2);
}
function rtBar() {
  const st = RT;
  if (!visBar) selBar();
  visBar.hidden = !st;
  if (!st) return;
  visBarPlace();
  const btn = (svg, title, run, on, off, label) => { const b = mk('button', { className: 'ly-tog' + (on ? ' on' : ''), title, innerHTML: picSvg(svg) + (label ? `<span>${label}</span>` : ''), disabled: !!off }); b.setAttribute('aria-label', title); barWord(b, title); b.onclick = run; return b; };
  if (st.mode === 'crop') return cropBar(st, btn);
  if (st.mode === 'scale') return scaleBar(st, btn);
  const painted = rtPainted(st);
  const tip = st.busy ? 'Working…'
    : st.mode === 'stamp' ? (st.src ? 'Paint to copy · Alt+click: copy from elsewhere · [ ] or Alt + scroll: size' : 'Alt+click where to copy from')
    : st.mode === 'heal' ? (st.src ? 'Paint: blends in when you let go · Alt+click: copy from elsewhere' : 'Alt+click where to copy from')
    : st.mode === 'spot' ? 'Paint over a spot: healed when you let go · [ ] or Alt + scroll: size'
    : st.mode === 'fill' ? 'Paint what should go · Alt paints back · Enter fills it'
    : st.mode === 'rub' ? 'Rub the picture away · Alt paints it back · [ ] or Alt + scroll: size · kept when you move on'
    : painted ? 'Drag the painted part to move it · Shift paints more · Alt paints back' : 'Paint round what to move, then drag it';
  const modes = RT_PAINT_MODES.map(m => btn(m, RT_NAMES[m], () => { st.mode = m; if (st.viaTool) rtToolShow(m); rtBar(); draw(); }, st.mode === m, st.busy));
  const extra = (st.mode === 'stamp' || st.mode === 'heal') ? [btn('align', 'Aligned: the source follows each stroke (off: every stroke starts from the source again)', () => { st.aligned = !st.aligned; st.offset = null; rtBar(); }, st.aligned, st.busy)]
    : st.mode === 'fill' ? [btn('fill', 'Fill it (Enter)', () => rtFillRun(st), false, st.busy || !painted)]
    : st.mode === 'rub' ? [btn('soft', 'Soft edge (off: a hard edge)', () => { st.rubHard = !st.rubHard; rtBar(); }, !st.rubHard, st.busy)] : [];
  visBar.replaceChildren(mk('span', { className: 'vis-msg', textContent: tip }), ...modes, mk('span', { className: 'vis-sep' }), ...extra,
    btn('undo', 'Undo stroke (Ctrl Z; Ctrl Y puts it back)', () => rtUndo(st), false, st.busy || !st.undo.length),
    btn('ok', 'Done (Enter)', () => rtDone(st), false, st.busy),
    btn('cancel', 'Cancel (Esc)', rtEnd));
}
function rtPainted(st) {
  if (st._paintedVer === st.paintVer) return st._painted;
  const pm = st.paint, d = rtCtx(pm).getImageData(0, 0, pm.width, pm.height).data;
  let any = false;
  for (let i = 3; i < d.length; i += 16) if (d[i] >= 64) { any = true; break; }
  st._paintedVer = st.paintVer; st._painted = any;
  return any;
}
const rtClearPaint = st => { st.pBack = []; st.pFwd = []; rtCtx(st.paint).clearRect(0, 0, st.paint.width, st.paint.height); st.paintVer = (st.paintVer || 0) + 1; };
// undo: a group of { x, y, w, h, data } taken before a change
const rtGrab = (st, x, y, w, h) => { x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y)); w = Math.min(st.W - x, Math.ceil(w)); h = Math.min(st.H - y, Math.ceil(h)); return w > 0 && h > 0 ? { x, y, data: rtCtx(st.work).getImageData(x, y, w, h) } : null; };
function rtPush(st, group) { group = group.filter(Boolean); if (!group.length) return; st.undo.push(group); st.redo = []; if (st.undo.length > 30) st.undo.shift(); st.edits++; }
// back: a stroke taken back put on again (Ctrl Y, Ctrl Shift Z)
function rtUndo(st, back) {
  const from = back ? st.redo || [] : st.undo, g = !st.busy && from.pop();
  if (!g) return;
  const c = rtCtx(st.work);
  // (what is there now, first: the other way gets it back)
  const other = g.map(q => ({ x: q.x, y: q.y, data: c.getImageData(q.x, q.y, q.data.width, q.data.height) }));
  if (back) st.undo.push(other); else (st.redo = st.redo || []).push(other);
  for (let i = g.length - 1; i >= 0; i--) c.putImageData(g[i].data, g[i].x, g[i].y);
  st.edits = Math.max(0, st.edits + (back ? 1 : -1));
  rtBar(); draw();
}
async function rtDone(st) {
  if (st.busy) return;
  if (st.mode === 'fill' && rtPainted(st)) { await rtFillRun(st); return; }
  if (!st.edits) { rtEnd(); return; }
  rtKeep(st, st.work, st.mode === 'rub' ? 'erased' : 'retouched', true);
}

/* ----- clone stamp and healing brush ----- */
let rtBrushKept = null;
function rtBrush(r, hard) {
  const D = Math.ceil(r * 2) + 2;
  if (rtBrushKept && rtBrushKept.D === D && rtBrushKept.hard === hard) return rtBrushKept.c;
  const c = rtCanvas(D, D), g = c.getContext('2d'), gr = g.createRadialGradient(D / 2, D / 2, 0, D / 2, D / 2, r);
  gr.addColorStop(0, '#fff'); gr.addColorStop(hard, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, D, D);
  rtBrushKept = { D, hard, c };
  return c;
}
const rtTmp = rtCanvas(8, 8);
function stampDab(st, X, Y) {
  const s = st.stroke, r = s.r, br = rtBrush(r, s.hard === undefined ? st.hard : s.hard), D = br.width;
  const mark = () => { s.dabs.push([X, Y]); const b = s.box; b[0] = Math.min(b[0], X - D / 2); b[1] = Math.min(b[1], Y - D / 2); b[2] = Math.max(b[2], X + D / 2); b[3] = Math.max(b[3], Y + D / 2); };
  if (s.rub) {                          // the Eraser: the picture rubbed away to see-through
    const wg = st.work.getContext('2d');
    wg.globalCompositeOperation = 'destination-out'; wg.drawImage(br, X - D / 2, Y - D / 2); wg.globalCompositeOperation = 'source-over';
    return mark();
  }
  if (rtTmp.width < D || rtTmp.height < D) { rtTmp.width = rtTmp.height = D; }
  const tg = rtTmp.getContext('2d');
  tg.clearRect(0, 0, rtTmp.width, rtTmp.height);
  tg.globalCompositeOperation = 'source-over';
  tg.drawImage(s.from || s.snap, X + s.off[0] - D / 2, Y + s.off[1] - D / 2, D, D, 0, 0, D, D);
  tg.globalCompositeOperation = 'destination-in';
  tg.drawImage(br, 0, 0);
  tg.globalCompositeOperation = 'source-over';
  st.work.getContext('2d').drawImage(rtTmp, 0, 0, D, D, X - D / 2, Y - D / 2, D, D);
  mark();
}
function stampLine(st, X, Y) {
  const s = st.stroke, [lx, ly] = s.last, d = Math.hypot(X - lx, Y - ly), step = Math.max(1, s.r * 0.25);
  if (d < step) return;
  const n = Math.floor(d / step);
  for (let i = 1; i <= n; i++) stampDab(st, lx + (X - lx) * i / n, ly + (Y - ly) * i / n);
  s.last = [X, Y];
}
function stampEnd(st) {
  const s = st.stroke;
  st.stroke = null;
  if (!s.dabs.length) return;
  const pad = 2, x = Math.max(0, Math.floor(s.box[0]) - pad), y = Math.max(0, Math.floor(s.box[1]) - pad);
  const w = Math.min(st.W, Math.ceil(s.box[2]) + pad) - x, h = Math.min(st.H, Math.ceil(s.box[3]) + pad) - y;
  if (w <= 0 || h <= 0) return;
  const before = rtCtx(s.snap).getImageData(x, y, w, h);
  if (st.mode === 'heal') {
    // the copied texture, laid in with the colour and light round the stroke
    const src = rtCtx(s.snap).getImageData(Math.round(x + s.off[0]), Math.round(y + s.off[1]), w, h);
    const mc = rtCanvas(w, h), mg = mc.getContext('2d'), br = rtBrush(s.r, st.hard), D = br.width;
    for (const [X, Y] of s.dabs) mg.drawImage(br, X - D / 2 - x, Y - D / 2 - y);
    const md = rtCtx(mc).getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = md[i * 4 + 3];
    const out = TGRetouch.heal(before.data, src.data, a, w, h);
    rtCtx(st.work).putImageData(new ImageData(out, w, h), x, y);
  }
  rtPush(st, [{ x, y, data: before }]);
}

/* ----- spot healing and content-aware fill: patches from the surroundings ----- */
// one painted spot (a box in the paint's pixels) filled in on the full-size copy; returns its undo part
async function rtFillBox(st, b, s) {
  const W = st.W, H = st.H, pm = st.paint;
  const bx0 = b.x0 * s, by0 = b.y0 * s, bx1 = b.x1 * s, by1 = b.y1 * s, m = Math.max(24, 0.75 * Math.max(bx1 - bx0, by1 - by0));
  const X0 = Math.max(0, Math.floor(bx0 - m)), Y0 = Math.max(0, Math.floor(by0 - m)), X1 = Math.min(W, Math.ceil(bx1 + m)), Y1 = Math.min(H, Math.ceil(by1 + m));
  const Wc = X1 - X0, Hc = Y1 - Y0, k = Math.min(1, 560 / Math.max(Wc, Hc)), w = Math.max(8, Math.round(Wc * k)), h = Math.max(8, Math.round(Hc * k));
  const ic = rtCanvas(w, h), ig = rtCtx(ic);
  ig.drawImage(st.work, X0, Y0, Wc, Hc, 0, 0, w, h);
  const img = ig.getImageData(0, 0, w, h);
  const mc = rtCanvas(w, h), mg = rtCtx(mc);
  mg.drawImage(pm, X0 / s, Y0 / s, Wc / s, Hc / s, 0, 0, w, h);
  const md = mg.getImageData(0, 0, w, h).data;
  let hole = { w, h, data: new Uint8ClampedArray(w * h) };
  for (let i = 0; i < w * h; i++) hole.data[i] = md[i * 4 + 3] >= 64 ? 255 : 0;
  hole = TGVisionMath.grow(hole, 2);
  const r = await rtCall({ op: 'fill', w, h, data: img.data.buffer, hole: new Uint8Array(hole.data).buffer }, [img.data.buffer]);
  if (r.err) throw new Error(r.err);
  if (!r.out) throw new Error('nothing round it to fill from');
  if (RT !== st) return null;
  const oc = rtCanvas(w, h); oc.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.out), w, h), 0, 0);
  const hm = rtCanvas(w, h), hg = hm.getContext('2d'), him = hg.createImageData(w, h);
  for (let i = 0; i < w * h; i++) him.data[i * 4 + 3] = hole.data[i];
  hg.putImageData(him, 0, 0);
  const tmp = rtCanvas(Wc, Hc), tg = tmp.getContext('2d');
  tg.imageSmoothingQuality = 'high';
  tg.drawImage(oc, 0, 0, Wc, Hc);
  tg.globalCompositeOperation = 'destination-in';
  tg.filter = `blur(${Math.max(0.8, 1.2 / k).toFixed(1)}px)`; tg.drawImage(hm, 0, 0, Wc, Hc); tg.filter = 'none';
  const undo = rtGrab(st, X0, Y0, Wc, Hc);
  st.work.getContext('2d').drawImage(tmp, X0, Y0);
  return undo;
}
async function rtFillRun(st) {
  if (st.busy) return;
  const s = st.W / st.paint.width, spots = eraseSpots({ paint: st.paint }, s);
  if (!spots.length) { if (st.mode === 'fill') toast('Paint over what should go first'); return; }
  st.busy = true; rtBar();
  const group = [];
  try {
    for (const b of spots) { const u = await rtFillBox(st, b, s); if (RT !== st) return; group.push(u); }
    rtClearPaint(st);
    rtPush(st, group);
  } catch (err) {
    for (let i = group.length - 1; i >= 0; i--) if (group[i]) rtCtx(st.work).putImageData(group[i].data, group[i].x, group[i].y);
    if (RT === st) toast('Could not fill it: ' + String(err && err.message || err), 4000);
  } finally { if (RT === st) { st.busy = false; rtBar(); draw(); } }
}

/* ----- content-aware move ----- */
// the painted part of the copy at full size: { x, y, w, h, patch (canvas: its pixels, soft edge), mask (canvas) }
function movePiece(st) {
  const pm = st.paint, s = st.W / pm.width, d = rtCtx(pm).getImageData(0, 0, pm.width, pm.height).data;
  let x0 = pm.width, y0 = pm.height, x1 = -1, y1 = -1;
  for (let y = 0; y < pm.height; y++) for (let x = 0; x < pm.width; x++) if (d[(y * pm.width + x) * 4 + 3] >= 64) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const pad = 3, x = Math.max(0, Math.floor(x0 * s) - pad), y = Math.max(0, Math.floor(y0 * s) - pad);
  const w = Math.min(st.W, Math.ceil((x1 + 1) * s) + pad) - x, h = Math.min(st.H, Math.ceil((y1 + 1) * s) + pad) - y;
  const mask = rtCanvas(w, h), mg = mask.getContext('2d');
  mg.imageSmoothingQuality = 'high'; mg.filter = 'blur(1px)';
  mg.drawImage(pm, x / s, y / s, w / s, h / s, 0, 0, w, h); mg.filter = 'none';
  const patch = rtCanvas(w, h), pg = patch.getContext('2d');
  pg.drawImage(st.work, x, y, w, h, 0, 0, w, h);
  pg.globalCompositeOperation = 'destination-in'; pg.drawImage(mask, 0, 0);
  return { x, y, w, h, patch, mask };
}
async function moveApply(st) {
  const mv = st.moving;
  st.moving = null;
  const dx = Math.round(mv.d[0]), dy = Math.round(mv.d[1]);
  if (Math.hypot(dx, dy) < 2) { draw(); return; }
  st.busy = true; rtBar();
  const snap = rtCanvas(st.W, st.H); snap.getContext('2d').drawImage(st.work, 0, 0);
  const group = [];
  try {
    // 1 the old place filled from its surroundings
    const s = st.W / st.paint.width;
    for (const b of eraseSpots({ paint: st.paint }, s)) { const u = await rtFillBox(st, b, s); if (RT !== st) return; group.push(u); }
    // 2 the piece laid in at its new place, blended into the colour and light there
    const P = mv.piece, ring = 2, x = P.x + dx - ring, y = P.y + dy - ring, w = P.w + ring * 2, h = P.h + ring * 2;
    const X = Math.max(0, x), Y = Math.max(0, y), X1 = Math.min(st.W, x + w), Y1 = Math.min(st.H, y + h);
    if (X1 > X && Y1 > Y) {
      const ww = X1 - X, hh = Y1 - Y;
      group.push(rtGrab(st, X, Y, ww, hh));
      const before = rtCtx(st.work).getImageData(X, Y, ww, hh);
      const src = rtCtx(snap).getImageData(X - dx, Y - dy, ww, hh);
      const mc = rtCanvas(ww, hh); mc.getContext('2d').drawImage(P.mask, P.x + dx - X, P.y + dy - Y);
      const md = rtCtx(mc).getImageData(0, 0, ww, hh).data, a = new Uint8Array(ww * hh);
      for (let i = 0; i < a.length; i++) a[i] = md[i * 4 + 3];
      rtCtx(st.work).putImageData(new ImageData(TGRetouch.heal(before.data, src.data, a, ww, hh), ww, hh), X, Y);
    }
    rtClearPaint(st);
    rtPush(st, group);
  } catch (err) {
    for (let i = group.length - 1; i >= 0; i--) if (group[i]) rtCtx(st.work).putImageData(group[i].data, group[i].x, group[i].y);
    if (RT === st) toast('Could not move it: ' + String(err && err.message || err), 4000);
  } finally { if (RT === st) { st.busy = false; rtBar(); draw(); } }
}

/* ---------------- crop ---------------- */
// the box is in the picture's own frame (0..1 is the picture; past it the crop grows the picture, filled in or clear)
function cropStart(l) {
  if (RT) rtEnd();
  rtOthersOff();
  const p = rtPicture(l);
  if (!p) return;
  if (warpOf(l) || (typeof meshOf === 'function' && meshOf(l))) { toast('Reset its distort or warp first (right-click › Transform › Reset shape)', 4000); return; }
  RT = { layer: l, mode: 'crop', W: p.W, H: p.H, img: p.img, c: { u0: 0, v0: 0, u1: 1, v1: 1 }, ratio: 0, fill: true, busy: false };
  rtBar(); draw();
}
const CROP_RATIOS = [['Free', 0], ['Original', -1], ['1:1', 1], ['4:5', 4 / 5], ['3:2', 3 / 2], ['16:9', 16 / 9]];
function cropBar(st, btn) {
  const c = st.c, w = Math.round((c.u1 - c.u0) * st.W), h = Math.round((c.v1 - c.v0) * st.H);
  const past = c.u0 < 0 || c.v0 < 0 || c.u1 > 1 || c.v1 > 1;
  const chip = (label, r) => { const b = mk('button', { className: 'ly-tog rt-chip' + (st.ratioName === label || (!st.ratioName && !r) ? ' on' : ''), textContent: label, title: r ? 'Keep the box at ' + label : 'Any shape (Shift keeps the shape while dragging a corner)', disabled: st.busy }); b.onclick = () => cropRatio(st, label, r); return b; };
  visBar.replaceChildren(
    mk('span', { className: 'vis-msg', textContent: st.busy ? 'Working…' : `${w} × ${h} px · drag the handles (past the picture grows it) · Enter or double-click crops` }),
    ...CROP_RATIOS.map(([n, r]) => chip(n, r)), mk('span', { className: 'vis-sep' }),
    btn('fill', 'Content-aware: fill what the crop adds past the picture (off: leave it clear)', () => { st.fill = !st.fill; rtBar(); }, st.fill, st.busy || !past),
    btn('again', 'Reset the box', () => { st.c = { u0: 0, v0: 0, u1: 1, v1: 1 }; rtBar(); draw(); }, false, st.busy),
    btn('ok', 'Crop (Enter)', () => cropApply(st), false, st.busy || w < 1 || h < 1),
    btn('cancel', 'Cancel (Esc)', rtEnd));
}
function cropRatio(st, name, r) {
  st.ratioName = name; st.ratio = r < 0 ? st.W / st.H : r;
  if (!st.ratio) { rtBar(); return; }
  const c = st.c, cx = (c.u0 + c.u1) / 2, cy = (c.v0 + c.v1) / 2;
  let w = (c.u1 - c.u0) * st.W, h = (c.v1 - c.v0) * st.H;
  if (w / h > st.ratio) w = h * st.ratio; else h = w / st.ratio;
  st.c = { u0: cx - w / 2 / st.W, u1: cx + w / 2 / st.W, v0: cy - h / 2 / st.H, v1: cy + h / 2 / st.H };
  rtBar(); draw();
}
// handles: which edges each one moves (in the picture's frame)
const CROP_H = { nw: [1, 1, 0, 0], n: [0, 1, 0, 0], ne: [0, 1, 1, 0], e: [0, 0, 1, 0], se: [0, 0, 1, 1], s: [0, 0, 0, 1], sw: [1, 0, 0, 1], w: [1, 0, 0, 0] };   // u0 v0 u1 v1
function cropHandles(st) {
  const c = st.c, mu = (c.u0 + c.u1) / 2, mv = (c.v0 + c.v1) / 2, at = (u, v) => rtScreen(st, u * st.W, v * st.H);
  return { nw: at(c.u0, c.v0), n: at(mu, c.v0), ne: at(c.u1, c.v0), e: at(c.u1, mv), se: at(c.u1, c.v1), s: at(mu, c.v1), sw: at(c.u0, c.v1), w: at(c.u0, mv) };
}
function cropHit(st, sx, sy) {
  const H = cropHandles(st);
  for (const k in H) if (Math.hypot(H[k][0] - sx, H[k][1] - sy) < 10) return k;
  const q = [H.nw, H.ne, H.se, H.sw];
  const near = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((sx - a[0]) * dx + (sy - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - sx, a[1] + dy * t - sy) < 5; };
  for (const [k, a, b] of [['n', q[0], q[1]], ['e', q[1], q[2]], ['s', q[3], q[2]], ['w', q[0], q[3]]]) if (near(a, b)) return k;      // anywhere along an edge moves it, as in Photoshop
  let inside = false;
  for (let i = 0, j = 3; i < 4; j = i++) if ((q[i][1] > sy) !== (q[j][1] > sy) && sx < (q[j][0] - q[i][0]) * (sy - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) inside = !inside;
  return inside ? 'move' : null;
}
function cropDrag(st, p, shift) {
  const dg = st.drag, c0 = dg.c0, lim = v => Math.max(-1, Math.min(2, v));
  if (dg.h === 'move') {
    const du = p.u - dg.p0.u, dv = p.v - dg.p0.v;
    st.c = { u0: c0.u0 + du, u1: c0.u1 + du, v0: c0.v0 + dv, v1: c0.v1 + dv };
    return;
  }
  const m = CROP_H[dg.h], c = { ...c0 };
  if (m[0]) c.u0 = lim(p.u); if (m[2]) c.u1 = lim(p.u); if (m[1]) c.v0 = lim(p.v); if (m[3]) c.v1 = lim(p.v);
  const ratio = st.ratio || (shift && (m[0] || m[2]) && (m[1] || m[3]) ? (c0.u1 - c0.u0) * st.W / ((c0.v1 - c0.v0) * st.H) : 0);
  if (ratio) {
    const W = st.W, H = st.H;
    if ((m[0] || m[2]) && (m[1] || m[3])) {        // corner: the far corner stays
      const w = Math.abs(c.u1 - c.u0) * W, h = Math.abs(c.v1 - c.v0) * H, nw = Math.max(w, h * ratio), nh = nw / ratio;
      if (m[0]) c.u0 = c.u1 - Math.sign(c.u1 - c.u0 || 1) * nw / W; else c.u1 = c.u0 + Math.sign(c.u1 - c.u0 || 1) * nw / W;
      if (m[1]) c.v0 = c.v1 - Math.sign(c.v1 - c.v0 || 1) * nh / H; else c.v1 = c.v0 + Math.sign(c.v1 - c.v0 || 1) * nh / H;
    } else if (m[0] || m[2]) { const nh = Math.abs(c.u1 - c.u0) * W / ratio / H, cy = (c0.v0 + c0.v1) / 2; c.v0 = cy - nh / 2; c.v1 = cy + nh / 2; }
    else { const nw = Math.abs(c.v1 - c.v0) * H * ratio / W, cx = (c0.u0 + c0.u1) / 2; c.u0 = cx - nw / 2; c.u1 = cx + nw / 2; }
  }
  st.c = { u0: Math.min(c.u0, c.u1), u1: Math.max(c.u0, c.u1), v0: Math.min(c.v0, c.v1), v1: Math.max(c.v0, c.v1) };
}
// (a large picture takes seconds to write: what was clicked meanwhile was done before the crop landed, and Undo took them back
// in the wrong order. Nothing else is taken until it is in: appWait, app.js)
async function cropApply(st) {
  if (st.busy) return;
  const over = appWait('Cropping…', rtEnd);
  try { await cropRun(st); } finally { over(); }
}
async function cropRun(st) {
  const c = st.c, W = st.W, H = st.H, nw = Math.max(1, Math.round((c.u1 - c.u0) * W)), nh = Math.max(1, Math.round((c.v1 - c.v0) * H));
  const ox = -c.u0 * W, oy = -c.v0 * H, out = rtCanvas(nw, nh), og = out.getContext('2d');
  const past = c.u0 < 0 || c.v0 < 0 || c.u1 > 1 || c.v1 > 1;
  if (past && st.fill) {
    // the new margins filled from the picture, worked out on a copy at most 640 px (the picture's own pixels go back on top)
    st.busy = true; rtBar();
    try {
      const k = Math.min(1, 640 / Math.max(nw, nh)), w = Math.max(8, Math.round(nw * k)), h = Math.max(8, Math.round(nh * k));
      const sc = rtCanvas(w, h), sg = rtCtx(sc);
      sg.drawImage(st.img, ox * k, oy * k, W * k, H * k);
      const img = sg.getImageData(0, 0, w, h), hole = new Uint8Array(w * h);
      const px0 = ox * k + 1, py0 = oy * k + 1, px1 = (ox + W) * k - 1, py1 = (oy + H) * k - 1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) hole[y * w + x] = x + 0.5 < px0 || x + 0.5 > px1 || y + 0.5 < py0 || y + 0.5 > py1 ? 1 : 0;
      const r = await rtCall({ op: 'fill', w, h, data: img.data.buffer, hole: hole.buffer }, [img.data.buffer, hole.buffer]);
      if (RT !== st) return;
      if (r.err || !r.out) throw new Error(r.err || 'nothing to fill from');
      const fc = rtCanvas(w, h); fc.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.out), w, h), 0, 0);
      og.imageSmoothingQuality = 'high';
      og.drawImage(fc, 0, 0, nw, nh);
    } catch (err) { if (RT === st) toast('Could not fill the new margins: ' + String(err && err.message || err), 4000); }
    finally { if (RT === st) { st.busy = false; rtBar(); } }
    if (RT !== st) return;
  }
  og.drawImage(st.img, ox, oy);
  const l = st.layer, fx0 = l.flipX ? 1 - c.u1 : c.u0, fx1 = l.flipX ? 1 - c.u0 : c.u1, fy0 = l.flipY ? 1 - c.v1 : c.v0, fy1 = l.flipY ? 1 - c.v0 : c.v1;
  await rtKeep(st, out, 'cropped', false, l => {
    // the kept part stays exactly where it was: the new box is centred where the old turn and slant put its middle
    const b = boxOf(l), cx = b.x + (fx0 + fx1) / 2 * b.w, cy = b.y + (fy0 + fy1) / 2 * b.h, Wc = tfPoint(l, cx, cy);
    const w = (fx1 - fx0) * b.w, h = (fy1 - fy0) * b.h;
    Object.assign(l, { x: Wc[0] - w / 2, y: Wc[1] - h / 2, w, h });
  });
}

/* ---------------- content-aware scale ---------------- */
// Width and height change, the picture's important parts keep their shape (seams of least change are taken out or
// doubled). Worked out on a copy at most 560 px; the preview is that copy, the result the same map on the full picture.
async function scaleStart(l) {
  if (RT) rtEnd();
  rtOthersOff();
  const p = rtPicture(l);
  if (!p) return;
  if (warpOf(l) || (typeof meshOf === 'function' && meshOf(l))) { toast('Reset its distort or warp first (right-click › Transform › Reset shape)', 4000); return; }
  const k = Math.min(1, 560 / Math.max(p.W, p.H)), w = Math.max(8, Math.round(p.W * k)), h = Math.max(8, Math.round(p.H * k));
  const sc = rtCanvas(w, h), sg = rtCtx(sc);
  sg.drawImage(p.img, 0, 0, w, h);
  const orig = { x: l.x, y: l.y, w: l.w, h: l.h };
  const st = RT = { layer: l, mode: 'scale', W: p.W, H: p.H, img: p.img, small: { w, h, data: sg.getImageData(0, 0, w, h).data }, sx: 1, sy: 1, protect: false, prot: null, orig, plan: null, busy: false, seq: 0,
    restore: () => Object.assign(l, orig) };
  rtBar(); draw();
  const cut = typeof cutoutOf === 'function' ? await cutoutOf(l.media.id).catch(() => null) : null;
  if (RT !== st || !cut) return;
  const cc = rtCanvas(cut.w, cut.h), cg = cc.getContext('2d'), im = cg.createImageData(cut.w, cut.h);
  for (let i = 0; i < cut.data.length; i++) { im.data[i * 4] = cut.data[i]; im.data[i * 4 + 3] = 255; }
  cg.putImageData(im, 0, 0);
  const pc = rtCanvas(w, h), pg = rtCtx(pc); pg.drawImage(cc, 0, 0, w, h);
  st.prot = pg.getImageData(0, 0, w, h).data; st.protect = true;
  rtBar();
}
function scaleBar(st, btn) {
  const sl = (label, key) => {
    const wrap = mk('label', { className: 'rt-sl', title: label + ' (the important parts keep their shape)' });
    const v = mk('span', { textContent: Math.round(st[key] * 100) + '%' });
    const inp = mk('input', { type: 'range', min: 30, max: 150, step: 1, value: Math.round(st[key] * 100), disabled: st.busy && !st.plan });
    inp.oninput = () => { v.textContent = inp.value + '%'; };
    inp.onchange = () => { st[key] = +inp.value / 100; scalePlan(st); };
    wrap.append(mk('span', { textContent: label }), inp, v);
    return wrap;
  };
  visBar.replaceChildren(mk('span', { className: 'vis-msg', textContent: st.busy ? 'Working…' : 'Content-aware scale: drag W or H' }), sl('W', 'sx'), sl('H', 'sy'),
    btn('select', st.prot ? 'Protect the subject (from Remove background)' : 'Protect the subject: run Picture tools › Remove background first', () => { st.protect = !st.protect; scalePlan(st); }, st.protect, !st.prot),
    btn('ok', 'Apply (Enter)', () => scaleApply(st), false, st.busy || !st.plan),
    btn('cancel', 'Cancel (Esc)', rtEnd));
}
async function scalePlan(st) {
  const seq = ++st.seq, s = st.small;
  const w2 = Math.max(4, Math.round(s.w * st.sx)), h2 = Math.max(4, Math.round(s.h * st.sy));
  st.busy = true; rtBar();
  const r = await rtCall({ op: 'plan', w: s.w, h: s.h, data: s.data.slice().buffer, prot: st.protect && st.prot ? st.prot.slice().buffer : null, w2, h2 });
  if (RT !== st || seq !== st.seq) return;
  st.busy = false;
  if (r.err) { toast('Could not scale it: ' + r.err, 4000); rtBar(); return; }
  st.plan = r.plan;
  const c = rtCanvas(w2, h2); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.plan.preview), w2, h2), 0, 0);
  st.work = c;
  const l = st.layer, o = st.orig, cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  Object.assign(l, { w: o.w * st.sx, h: o.h * st.sy }); l.x = cx - l.w / 2; l.y = cy - l.h / 2;
  rtBar(); draw();
}
async function scaleApply(st) {
  if (st.busy || !st.plan) return;
  st.busy = true; rtBar();
  try {
    const W = st.W, H = st.H, W2 = Math.max(1, Math.round(W * st.sx)), H2 = Math.max(1, Math.round(H * st.sy));
    const fc = rtCanvas(W, H), fg = rtCtx(fc); fg.drawImage(st.img, 0, 0);
    const data = fg.getImageData(0, 0, W, H).data;
    const r = await rtCall({ op: 'apply', data: data.buffer, W, H, plan: st.plan, W2, H2 }, [data.buffer]);
    if (RT !== st) return;
    if (r.err) throw new Error(r.err);
    const out = rtCanvas(W2, H2); out.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.out), W2, H2), 0, 0);
    const box = { x: st.layer.x, y: st.layer.y, w: st.layer.w, h: st.layer.h };
    st.busy = false;
    await rtKeep(st, out, 'scaled', false, l => Object.assign(l, box));
  } catch (err) {
    if (RT === st) { st.busy = false; toast('Could not scale it: ' + String(err && err.message || err), 4000); rtBar(); }
  }
}

/* ---------------- what the canvas shows ---------------- */
// the picture a layer draws while the step works on it (app-media.js mediaFrame asks)
const retouchFrame = l => (RT && RT.layer === l && RT.work ? RT.work : null);
function retouchOverlay() {
  const st = RT;
  if (!st) return;
  if (!font.design.layers.includes(st.layer) || currentLayer() !== st.layer || (typeof ERASE !== 'undefined' && ERASE) || (typeof SEL !== 'undefined' && SEL)) { setTimeout(() => { if (RT === st) rubLeave(st); }); return; }
  ctx.save();
  if (st.mode === 'crop') cropOverlay(st);
  else if (RT_PAINT_MODES.includes(st.mode)) paintOverlay(st);
  ctx.restore();
}
function ring(x, y, r) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = '#000'; ctx.lineWidth = 0.75; ctx.stroke();
}
function paintOverlay(st) {
  const F = picFrame(st.layer), pm = st.paint;
  if (st.mode === 'spot' || st.mode === 'fill' || st.mode === 'move') {
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.transform(F.ex[0] / pm.width, F.ex[1] / pm.width, F.ey[0] / pm.height, F.ey[1] / pm.height, F.o[0], F.o[1]);
    if (!st.moving) ctx.drawImage(pm, 0, 0);
    ctx.restore();
  }
  if (st.moving) {
    const P = st.moving.piece;
    ctx.save();
    ctx.transform(F.ex[0] / st.W, F.ex[1] / st.W, F.ey[0] / st.H, F.ey[1] / st.H, F.o[0], F.o[1]);
    ctx.drawImage(P.patch, P.x + st.moving.d[0], P.y + st.moving.d[1]);
    ctx.restore();
  }
  if (!st.hover || st.moving) return;
  ring(st.hover[0], st.hover[1], st.size);
  if ((st.mode === 'stamp' || st.mode === 'heal') && st.src) {
    // where it copies from: the source point, or where the next dab will take from
    let p;
    if (st.stroke) p = rtScreen(st, st.stroke.last[0] + st.stroke.off[0], st.stroke.last[1] + st.stroke.off[1]);
    else if (st.offset && st.aligned && st.hoverPx) p = rtScreen(st, st.hoverPx.X + st.offset[0], st.hoverPx.Y + st.offset[1]);
    else p = rtScreen(st, st.src.X, st.src.Y);
    ring(p[0], p[1], st.size);
    ctx.beginPath(); ctx.moveTo(p[0] - 5, p[1]); ctx.lineTo(p[0] + 5, p[1]); ctx.moveTo(p[0], p[1] - 5); ctx.lineTo(p[0], p[1] + 5);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.strokeStyle = '#000'; ctx.lineWidth = 0.75; ctx.stroke();
  }
}
function cropOverlay(st) {
  const H = cropHandles(st), q = [H.nw, H.ne, H.se, H.sw];
  ctx.beginPath();
  ctx.rect(-1e5, -1e5, 2e5, 2e5);
  ctx.moveTo(q[0][0], q[0][1]); for (let i = 3; i >= 1; i--) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath();
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill('evenodd');
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  ctx.beginPath();
  for (const t of [1 / 3, 2 / 3]) {
    let a = lerp(q[0], q[1], t), b = lerp(q[3], q[2], t); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    a = lerp(q[0], q[3], t); b = lerp(q[1], q[2], t); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.75; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
  // Photoshop's handles: a bracket on each corner, a bar on each side, along the picture's own axes
  const unit = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d, d]; };
  const ux = unit(q[0], q[1]), uy = unit(q[0], q[3]), L = Math.max(5, Math.min(18, ux[2] / 4, uy[2] / 4));
  ctx.beginPath();
  for (const [k, sx, sy] of [['nw', 1, 1], ['ne', -1, 1], ['se', -1, -1], ['sw', 1, -1]]) {
    const [x, y] = H[k];
    ctx.moveTo(x + ux[0] * sx * L, y + ux[1] * sx * L); ctx.lineTo(x, y); ctx.lineTo(x + uy[0] * sy * L, y + uy[1] * sy * L);
  }
  for (const [k, u] of [['n', ux], ['s', ux], ['e', uy], ['w', uy]]) { const [x, y] = H[k]; ctx.moveTo(x - u[0] * L / 2, y - u[1] * L / 2); ctx.lineTo(x + u[0] * L / 2, y + u[1] * L / 2); }
  ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 5; ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
}

/* ---------------- the Eraser and Crop tools on a picture ---------------- */
// The toolbar's Eraser (E) on a picture rubs it to see-through: the first press starts the retouch step in its Eraser
// mode. The Crop tool (C, design mode) puts the crop frame on the selected picture, or on the one clicked; when the crop
// is kept or cancelled the Move tool comes back. Which layer a press means is worked out in app-pick.js (toolAutoSelect, there).
const rtToolPic = l => (l && l.kind === 'media' && l.visible !== false && !l.locked && rtImage(l) ? l : null);
function rubWanted(e) {
  if (RT || e.target !== cv || e.button !== 0 || spaceDown || !designing() || !RT_TOOLS[tool]) return false;
  if ((typeof ERASE !== 'undefined' && ERASE) || (typeof SEL !== 'undefined' && SEL)) return false;
  const l = rtToolPic(currentLayer()), p = gpos(e);
  return !!l && inOutline(l, p.x, p.y);      // (a press off the picture is not a rub of it)
}
// The toolbar's tools need no Done: what was rubbed, stamped or healed is kept when the work moves on (another layer,
// another tool). Steps started from the picture menus end as before, keeping nothing.
function rubLeave(st) {
  if (st.busy) return;
  rtSrcKeep(st);
  if ((st.mode === 'rub' || st.viaTool) && st.edits && font.design.layers.includes(st.layer)) rtKeep(st, st.work, rtSuffix(st), true); else rtEnd();
}
const rtSuffix = st => (st.mode === 'rub' ? 'erased' : 'retouched');
// where the Clone stamp / Healing brush copies from, per layer: still there when the tool comes back to it
let rtSrcLast = null;
function rtSrcKeep(st) { if (st && st.src) rtSrcLast = { id: st.layer.id, W: st.W, H: st.H, src: st.src }; }
function rtToolStart(l, mode) {
  rtStart(l, mode);
  const st = RT;
  if (!st || st.layer !== l || !RT_PAINT_MODES.includes(st.mode)) return null;
  st.viaTool = true;
  const k = rtSrcLast;
  if (!st.src && k && k.id === l.id && k.W === st.W && k.H === st.H) { st.src = k.src; rtBar(); }
  return st;
}
// the bar's mode buttons, in a step a toolbar tool started: the toolbar follows
function rtToolShow(m) { const t = Object.keys(RT_TOOLS).find(k => RT_TOOLS[k] === m); if (t && t !== tool) setTool(t); }
// a press with the Clone stamp or a Healing brush where there is no picture to work on. true: taken (nothing is drawn)
function rtNoPic(e) {
  if (RT || !['stamp', 'heal', 'spot'].includes(tool) || !designing() || e.target !== cv || e.button !== 0 || spaceDown || zoomKey) return false;
  toast(`Click a picture to use the ${RT_NAMES[RT_TOOLS[tool]]}`);
  return true;
}
// rubbing one picture, the Eraser pressed on another layer's pixels: the first is kept, the pressed one becomes the
// current layer, and a picture takes the press's dab
async function rubHop(l, e) {
  const st = RT, at = { clientX: e.clientX, clientY: e.clientY }, alt = e.altKey;
  if (!st) return;
  for (let i = 0; st.busy && RT === st && i < 300; i++) await new Promise(r => setTimeout(r, 30));      // (it is being kept already: after that)
  if (RT === st) {
    if (st.busy) return;
    rtSrcKeep(st);
    if (st.edits) { if (!await rtKeep(st, st.work, rtSuffix(st), true)) return; } else rtEnd();
  }
  if (RT || RT_TOOLS[tool] !== st.mode || !designing() || !font.design.layers.includes(l) || l.locked) return;
  selectLayer(l.id);
  if (l.kind !== 'media') return;
  const n = rtToolStart(l, st.mode);
  if (!n) return;
  if (alt && n.mode !== 'rub') { const p = rtPx(n, at); n.src = { X: p.X, Y: p.Y }; n.offset = null; rtBar(); draw(); return; }
  if (alt || n.mode !== 'rub') return;
  const p = rtPx(n, at), snap = rtSnap(n);
  n.stroke = { snap, rub: true, from: null, hard: n.rubHard ? 0.92 : 0.35, off: [0, 0], r: rtRadius(n), last: [p.X, p.Y], dabs: [], box: [Infinity, Infinity, -Infinity, -Infinity] };
  stampDab(n, p.X, p.Y); stampEnd(n); rtBar(); draw();
}
function cropToolStart(l) { cropStart(l); if (RT && RT.mode === 'crop' && RT.layer === l) RT.viaTool = true; }
function cropToolBack(st) { if (st && st.mode === 'crop' && tool === 'crop') setTool('move'); }
// the tool changed (setTool, app-ui.js)
function rtToolChanged(t) {
  if (t === 'crop') { const l = rtToolPic(currentLayer()); if (l && !(RT && RT.mode === 'crop')) cropToolStart(l); return; }
  if (RT && RT.mode === 'crop' && RT.viaTool && !RT.busy) rtEnd();
  else if (RT && RT_PAINT_MODES.includes(RT.mode) && (RT.viaTool || RT.mode === 'rub') && t !== 'hand') {
    if (RT_TOOLS[t]) { if (RT.mode !== RT_TOOLS[t] && !RT.busy) { RT.mode = RT_TOOLS[t]; RT.viaTool = true; rtBar(); draw(); } }      // (from one to the next: the same step goes on)
    else rubLeave(RT);                  // (another tool: what was done is kept)
  }
}
// a press with the Crop tool and no crop on: the picture under it gets the frame. true: the press is taken
function cropToolDown(e) {
  if (RT || e.target !== cv || e.button !== 0 || spaceDown || !designing() || tool !== 'crop') return false;
  const p = gpos(e), l = rtToolPic(pickStack(p).find(x => rtToolPic(x))) || rtToolPic(currentLayer());
  if (!l) { toast('Click a picture to crop it'); return true; }
  selectLayer(l.id);
  cropToolStart(l);
  return true;
}
addEventListener('dblclick', e => {
  const st = RT;
  if (!st || st.mode !== 'crop' || st.busy || e.target !== cv) return;
  const r = cv.getBoundingClientRect();
  if (cropHit(st, e.clientX - r.left, e.clientY - r.top) !== 'move') return;
  e.stopImmediatePropagation(); e.preventDefault();
  cropApply(st);
}, true);


/* ---------------- pointer and keys ---------------- */
addEventListener('pointerdown', e => {
  if (rasterPress(e)) { e.stopImmediatePropagation(); e.preventDefault(); return; }      // text, a shape, a 3D frame…: asks to rasterize it (app-raster.js)
  if (toolAutoSelect(e)) { e.stopImmediatePropagation(); e.preventDefault(); return; }      // the Eraser, Edit points or Thickness pressed on another layer's pixels: that layer first (app-pick.js)
  if (cropToolDown(e)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
  if (rubWanted(e)) rtToolStart(currentLayer(), RT_TOOLS[tool]);
  if (rtNoPic(e)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
  const st = RT;
  if (!st || e.target !== cv || e.button === 1 || spaceDown || tool === 'hand') return;      // (a pan stays a pan)
  if (st.mode === 'scale') { if (e.button === 0) { e.stopImmediatePropagation(); e.preventDefault(); } return; }      // (its sliders do the work: a drag would move the picture under the step)
  e.stopImmediatePropagation(); e.preventDefault();
  if (st.busy || e.button !== 0) return;
  const p = rtPx(st, e);
  if (st.mode === 'crop') {
    const r = cv.getBoundingClientRect(), h = cropHit(st, e.clientX - r.left, e.clientY - r.top);
    st.drag = h ? { h, p0: p, c0: { ...st.c } } : { h: 'se', p0: p, c0: { u0: p.u, v0: p.v, u1: p.u, v1: p.v } };
    return;
  }
  const inPic = p.u >= 0 && p.u <= 1 && p.v >= 0 && p.v <= 1;
  if (st.mode === 'rub') {               // Alt paints the picture back from the file it started as
    const snap = rtSnap(st);
    st.stroke = { snap, rub: !e.altKey, from: e.altKey ? st.img : null, hard: st.rubHard ? 0.92 : 0.35, off: [0, 0], r: rtRadius(st), last: [p.X, p.Y], dabs: [], box: [Infinity, Infinity, -Infinity, -Infinity] };
    stampDab(st, p.X, p.Y); draw();
    return;
  }
  if (st.mode === 'stamp' || st.mode === 'heal') {
    if (e.altKey) { if (inPic) { st.src = { X: p.X, Y: p.Y }; st.offset = null; rtBar(); draw(); } return; }
    if (!st.src) { toast('Alt+click where to copy from first'); return; }
    if (!st.offset || !st.aligned) st.offset = [st.src.X - p.X, st.src.Y - p.Y];
    const snap = rtSnap(st);
    st.stroke = { snap, off: st.offset.slice(), r: rtRadius(st), last: [p.X, p.Y], dabs: [], box: [Infinity, Infinity, -Infinity, -Infinity] };
    stampDab(st, p.X, p.Y); draw();
    return;
  }
  // spot, fill, move: paint (move: a drag that starts on the painted part moves it, with Shift it paints on)
  if (st.mode === 'move' && !e.altKey && !e.shiftKey && rtPainted(st)) {
    const pm = st.paint, px = Math.floor(p.u * pm.width), py = Math.floor(p.v * pm.height);
    const on = px >= 0 && py >= 0 && px < pm.width && py < pm.height && rtCtx(pm).getImageData(px, py, 1, 1).data[3] >= 64;
    if (on) { const piece = movePiece(st); if (piece) { st.moving = { piece, p0: p, d: [0, 0] }; draw(); return; } }
  }
  const q = { u: Math.max(0, Math.min(1, p.u)), v: Math.max(0, Math.min(1, p.v)) };
  if (st.mode !== 'spot') paintMark(st);
  st.pstroke = { last: q, back: e.altKey };
  eraseDab(st, q, null, e.altKey); st.paintVer = (st.paintVer || 0) + 1; draw();
}, true);
addEventListener('pointermove', e => {
  const st = RT;
  if (!st || st.mode === 'scale' || (e.target !== cv && !st.stroke && !st.pstroke && !st.drag && !st.moving)) return;
  const r = cv.getBoundingClientRect();
  st.hover = [e.clientX - r.left, e.clientY - r.top];
  const p = rtPx(st, e);
  st.hoverPx = p;
  if (st.drag) { e.stopImmediatePropagation(); cropDrag(st, p, e.shiftKey); rtBar(); }
  else if (st.stroke) { e.stopImmediatePropagation(); stampLine(st, p.X, p.Y); }
  else if (st.moving) { e.stopImmediatePropagation(); st.moving.d = [p.X - st.moving.p0.X, p.Y - st.moving.p0.Y]; }
  else if (st.pstroke) {
    e.stopImmediatePropagation();
    const q = { u: Math.max(0, Math.min(1, p.u)), v: Math.max(0, Math.min(1, p.v)) };
    eraseDab(st, q, st.pstroke.last, st.pstroke.back);
    st.pstroke.last = q; st.paintVer = (st.paintVer || 0) + 1;
  }
  if (st.mode === 'crop' && !st.drag) {
    const h = cropHit(st, st.hover[0], st.hover[1]);
    cv.style.cursor = h === 'move' ? 'move' : h ? ({ n: 'ns', s: 'ns', e: 'ew', w: 'ew', nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw' }[h] + '-resize') : 'crosshair';
  }
  drawSoon();                           // (one paint a frame, however many moves the mouse sends)
}, true);
addEventListener('pointerup', e => {
  const st = RT;
  if (!st) return;
  if (st.drag) { e.stopImmediatePropagation(); const c = st.c; st.drag = null; if ((c.u1 - c.u0) * st.W < 2 || (c.v1 - c.v0) * st.H < 2) st.c = { u0: 0, v0: 0, u1: 1, v1: 1 }; rtBar(); draw(); return; }
  if (st.stroke) { e.stopImmediatePropagation(); stampEnd(st); rtBar(); draw(); return; }
  if (st.moving) { e.stopImmediatePropagation(); moveApply(st); return; }
  if (st.pstroke) {
    e.stopImmediatePropagation();
    st.pstroke = null;
    if (st.mode === 'spot') rtFillRun(st); else rtBar();
  }
}, true);
addEventListener('keydown', e => {
  const st = RT;
  if (!st || typingIn(e)) return;
  const k = e.key, mod = e.ctrlKey || e.metaKey;
  if (k === 'Enter') { if (st.mode === 'crop') cropApply(st); else if (st.mode === 'scale') scaleApply(st); else rtDone(st); }
  else if (k === 'Escape') rtEnd();
  else if (mod && !e.altKey && /^[zy]$/i.test(k)) {      // (never the drawing's own undo under an open step: crop and scale have no strokes, there it ends the step)
    const back = k.toLowerCase() === 'y' || e.shiftKey;
    if ((st.mode === 'fill' || st.mode === 'move') && !st.busy && !st.pstroke && paintStep(st, back)) { rtBar(); draw(); }      // (what is painted first, then what was filled)
    else if (st.edits !== undefined) rtUndo(st, back); else if (!back && !st.busy) rtEnd();
  }
  else if ((k === ']' || k === '[') && RT_PAINT_MODES.includes(st.mode)) rtResize(k === ']' ? 2 : -2);
  else return;
  e.preventDefault(); e.stopImmediatePropagation();
}, true);

/* ---------------- Picture tools rows ---------------- */
const rtImage = l => MEDIA.get(l.media.id)?.type === 'image';
picAddRow(61, l => rtImage(l) && { svg: picSvg('stamp'), label: 'Clone stamp…', hint: 'Alt+click where to copy from, then paint it elsewhere; the bar also has the Healing brush (copies and blends in)', run: () => rtStart(l, 'stamp') });
picAddRow(62, l => rtImage(l) && { svg: picSvg('spot'), label: 'Spot healing…', hint: 'Paint over a spot, a hair or a crease: it is filled from round it when you let go', run: () => rtStart(l, 'spot') });
picAddRow(63, l => rtImage(l) && { svg: picSvg('fill'), label: 'Content-aware fill…', hint: 'Paint what should go and it is filled in from the rest of the picture (no download); the bar also has Content-aware move', run: () => rtStart(l, 'fill') });
picAddRow(60.5, l => rtImage(l) && { svg: picSvg('rub'), label: 'Eraser…', hint: 'Rub parts of the picture away to see-through; Alt paints them back (also the Eraser tool, E, on a picture)', run: () => rtStart(l, 'rub') });
picAddRow(64, l => rtImage(l) && { svg: picSvg('crop'), label: 'Crop…', hint: 'Drag the edges in to crop, or out past the picture to grow it (the new margins are filled in)', run: () => cropStart(l) });
picAddRow(64.5, l => rtImage(l) && { svg: picSvg('scale'), label: 'Content-aware scale…', hint: 'Change its width or height while people and things keep their shape', run: () => scaleStart(l) });
