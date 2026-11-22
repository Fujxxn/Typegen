/* Typegen app: picture vision. What the picture models (vision.js) and their maths (vision-math.js) do for picture layers:
   - one layer mask per picture, l.mask = { parts: [...], grow, feather, invert }, every part made by a feature (a depth band,
     the removed background, a selected object), applied in order (add / subtract / intersect); never changes the file
   - the Picture tools button on the options bar and its menu: every feature's row, the Depth menu, the mask's rows
   - the three endings of anything that makes a mask: mask this layer, cut out to a new layer, put the text behind it
   The depth store itself (one map per picture file) is in app-depth.js.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- layer masks ---------------- */
// One kind per part: alpha(l, part) gives its mask { w, h, data }, null while its data is still loading (the picture
// waits), or false when it has none (the part is left out). Features add their kind here.
const MASK_PART_KINDS = {};
const MASK_NAMES = { depth: 'Depth band', cutout: 'Background removed', select: 'Selected object' };
const MASK_MAX = 1024;                   // grow and soft edge are worked out at most this size (the result is stretched)
const DEPTH_PART_DEF = { kind: 'depth', near: 1, far: 0.5, feather: 0.05 };
const newMask = () => ({ parts: [], grow: 0, feather: 0, invert: false });
let maskVer = 0;                         // bumped when a part's data arrives, so every cached mask is made again
const maskBump = () => { maskVer++; draw(); };

MASK_PART_KINDS.depth = {
  alpha(l, p) {
    const id = l.media.id, e = DEPTH.get(id);
    if (!e || e.status !== 'ready') {
      if (!e || !e.loading) depthOf(id).then(m => { if (m) maskBump(); });
      return e && e.checked ? false : null;
    }
    const f = depthFull(id);
    return f ? { w: f.w, h: f.h, data: TGDepth.mask(f, p) } : null;
  },
};

// the layer's whole mask (its parts combined, then grow, soft edge, invert), false without one, null while loading
const maskKept = new WeakMap();          // layer -> { key, alpha }
function maskAlpha(l) {
  const mk = l.mask;
  if (!mk || !mk.parts || !mk.parts.length) return false;
  const key = maskVer + ':' + l.media.id + ':' + JSON.stringify(mk), kept = maskKept.get(l);
  if (kept && kept.key === key) return kept.alpha;
  const VM = TGVisionMath;
  let acc = null;
  for (const p of mk.parts) {
    const kind = MASK_PART_KINDS[p.kind];
    if (!kind) continue;
    const a = kind.alpha(l, p);
    if (a === null) return null;
    if (!a) continue;
    acc = acc ? VM.combine(acc, a, p.op || 'add') : a;
  }
  if (!acc) return false;
  if (mk.grow || mk.feather) {
    const m = MEDIA.get(l.media.id), pw = (m && m.img && m.img.naturalWidth) || (m && m.pw) || acc.w;
    if (Math.max(acc.w, acc.h) > MASK_MAX) { const k = MASK_MAX / Math.max(acc.w, acc.h); acc = VM.resizeMask(acc, Math.max(1, Math.round(acc.w * k)), Math.max(1, Math.round(acc.h * k))); }
    const k = acc.w / pw;                // (grow and soft edge are in the picture's own pixels)
    if (mk.grow) acc = VM.grow(acc, Math.round(mk.grow * k) || Math.sign(mk.grow));
    if (mk.feather) acc = VM.feather(acc, Math.max(0.5, mk.feather * k));
  }
  if (mk.invert) acc = VM.invert(acc);
  maskKept.set(l, { key, alpha: acc });
  return acc;
}

/* ----- what the canvas draws ----- */
// The picture a layer draws: its grey depth map while "Show depth map" is on, else the picture (relit when it has a light,
// app-vision relight) through its mask. The mask is stretched (smoothly) to the picture's own size and the picture goes in
// 1:1, so every pixel of a large photo is kept. null while a mask's data is still loading.
const maskOut = new WeakMap();           // layer -> { alpha, pic, canvas, am }
function maskSource(l, src, forExport) {
  if (l._depthView && !forExport) return depthView(l) || src;
  let pic = src;
  if (typeof relightSource === 'function' && l.relight && l.relight.on) pic = relightSource(l, src) || src;
  const a = maskAlpha(l);
  if (a === null) return null;
  if (!a) return pic;
  const kept = maskOut.get(l);
  if (kept && kept.alpha === a && kept.pic === pic) return kept.canvas;
  const c = kept ? kept.canvas : document.createElement('canvas'), am = kept ? kept.am : document.createElement('canvas');
  am.width = a.w; am.height = a.h;
  const ga = am.getContext('2d'), im = ga.createImageData(a.w, a.h);
  for (let i = 0; i < a.data.length; i++) im.data[i * 4 + 3] = a.data[i];
  ga.putImageData(im, 0, 0);
  const W = pic.naturalWidth || pic.width, H = pic.naturalHeight || pic.height;
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(am, 0, 0, W, H);
  g.globalCompositeOperation = 'source-in';
  g.drawImage(pic, 0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  maskOut.set(l, { alpha: a, pic, canvas: c, am });
  return c;
}

/* ----- the three endings ----- */
function maskAddPart(l, part) {
  if (!l.mask) l.mask = newMask();
  l.mask.parts.push({ ...part, op: l.mask.parts.length ? (part.op || 'add') : 'add' });
}
// What a new mask part becomes, one undo step:
//   'mask'   the part is added to this layer's mask
//   'layer'  a copy right above, in the same place, with only this part as its mask ("<name> (cut out)")
//   'behind' that copy, and the nearest text or drawing layer above the picture moved between the two, so it reads as
//            behind the subject
// Returns the layer that has the new mask.
function maskEnding(l, part, ending = 'mask') {
  checkpoint();
  if (ending === 'mask') { maskAddPart(l, part); propDone(); announce(MASK_NAMES[part.kind] + ': mask added'); return l; }
  const copy = JSON.parse(JSON.stringify(l, (k, v) => k[0] === '_' ? undefined : v));      // (its own shadow, adjustments, warp: nothing shared)
  Object.assign(copy, { id: layerId('M'), name: l.name.replace(/ \(cut out\)$/, '') + ' (cut out)', mask: { ...newMask(), parts: [{ ...part, op: 'add' }] } });
  const ls = font.design.layers, i = layerIndex(l.id);
  ls.splice(i + 1, 0, copy);
  let moved = null;
  if (ending === 'behind') {
    moved = ls.slice(i + 2).find(x => x.kind === 'text' || x.kind === 'ink');
    if (moved) { ls.splice(ls.indexOf(moved), 1); ls.splice(i + 1, 0, moved); }
    else toast('No text or drawing above the picture to put behind it');
  }
  designSel = copy.id;
  renderLayers(); draw(); scheduleSave();
  announce(moved ? '“' + moved.name + '” is now behind ' + copy.name : 'Cut out: ' + copy.name);
  return copy;
}
// the three endings as menu rows, for a part that is ready (make() gives the part, or null when it is not ready)
function endingRows(l, make, x, y, after) {
  const go = ending => { const p = make(); if (!p) return; const r = maskEnding(l, p, ending); if (after) after(r, ending); };
  return [
    { svg: picSvg('mask'), label: 'Mask this layer', hint: 'Keep only this part of the picture (change or clear it later in Picture tools)', run: () => go('mask') },
    { svg: picSvg('split'), label: 'Cut out to a new layer', hint: 'A copy right above that keeps only this part', run: () => go('layer') },
    { svg: picSvg('behind'), label: 'Put text behind it', hint: 'Cut out to a new layer and move the nearest text above the picture between the two', run: () => go('behind') },
  ];
}

/* ---------------- the Picture tools button and menu ---------------- */
// Rows of the menu, by order: features add theirs (row(l, x, y) gives a menu item or null). Busy: features say here when
// a model is working on a layer's picture (the button shows how far it is, and a click cancels it).
const PIC_ROWS = [];                     // { order, row }
const PIC_BUSY = [];                     // l => { p, what, cancel } | null
const VI = {                             // icons, 16 x 16, drawn like the toolbar's
  pic: '<path d="M2.5 13.5l7-7"/><path d="M9.5 6.5l1.5-1.5 1 1-1.5 1.5z"/><path d="M12 2v2M13 3h-2M5 2.5v1.6M5.8 3.3H4.2M13.5 8.5v1.6M14.3 9.3h-1.6" stroke-width="1"/>',
  mask: '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><circle cx="8" cy="8" r="3" fill="currentColor" stroke="none"/>',
  behind: '<rect x="5.5" y="2.5" width="8" height="8" rx="1"/><path d="M2.5 6v6.5a1 1 0 001 1H10" stroke-dasharray="1.6 1.4"/>',
};
const picSvg = k => `<svg viewBox="0 0 16 16">${PI[k] || VI[k] || ''}</svg>`;
const picAddRow = (order, row) => { PIC_ROWS.push({ order, row }); PIC_ROWS.sort((a, b) => a.order - b.order); };
function picBusy(l) { for (const f of PIC_BUSY) { const b = f(l); if (b) return b; } return null; }

function picButton(l) {
  const e = DEPTH.get(l.media.id);
  if (!e || !e.checked) depthOf(l.media.id).then(m => { if (m) layersSoon(); });
  const busy = picBusy(l);
  const title = busy ? busy.what + ': click to cancel' : 'Picture tools: select an object, remove the background, depth, mask';
  const b = mk('button', { className: 'ly-tog pic-btn', title, innerHTML: picSvg(busy ? 'cancel' : 'pic') + (busy ? `<span class="pic-p">${Math.round((busy.p || 0) * 100)}%</span>` : '') });
  b.setAttribute('aria-label', title);
  b.onclick = () => {
    if (justClosed('picMenu')) return;
    if (busy) return busy.cancel();
    const r = b.getBoundingClientRect();
    picMenu(l, r.left, r.bottom + 4);
  };
  return b;
}
// where a menu that opens after a model run goes: under the button (the bar may have moved while it worked)
function picAt(x, y) { const btn = $('#tfBar .pic-btn'); if (btn) { const r = btn.getBoundingClientRect(); return [r.left, r.bottom + 4]; } return [x, y]; }

function picMenu(l, x, y) {
  const items = [];
  for (const { row } of PIC_ROWS) { const it = row(l, x, y); if (it) items.push(it); }
  const mk = l.mask;
  if (mk && mk.parts.length) {
    items.push('sep');
    mk.parts.forEach((p, i) => items.push({ svg: picSvg('mask'), label: MASK_NAMES[p.kind] || p.kind, kbd: i ? p.op : 'add',
      hint: i ? 'Click to change how this part joins the ones before it: add, subtract, intersect' : 'The first part of the mask',
      run: () => { if (i) { checkpoint(); p.op = { add: 'subtract', subtract: 'intersect', intersect: 'add' }[p.op] || 'add'; propDone(); } picMenu(l, x, y); } }));
    const sl = (label, k, min, max) => ({ slider: true, label, min, max, step: 1, fmt: v => v + ' px', get: () => l.mask[k], set: v => { propStart(); l.mask[k] = v; draw(); }, end: propEnd });
    items.push(sl('Grow', 'grow', -50, 50), sl('Soft edge', 'feather', 0, 50));
    items.push({ label: 'Invert mask', checked: !!mk.invert, run: () => { checkpoint(); l.mask.invert = !l.mask.invert; propDone(); } });
    items.push({ label: 'Clear mask', hint: 'Show the whole picture again', run: () => { checkpoint(); delete l.mask; propDone(); } });
  }
  openPop(items, x, y, false, 'picMenu');
}

/* ---------------- depth ---------------- */
PIC_BUSY.push(l => { const e = DEPTH.get(l.media.id); return e && e.status === 'busy' ? { p: e.p, what: 'Detecting depth', cancel: () => depthCancel(l) } : null; });
picAddRow(30, l => ({ svg: picSvg('depth'), label: 'Depth…', hint: depthReady(l) ? 'Keep a depth band, cut out the near part, show the depth map' : 'Find what is near and far (the first time downloads a ' + TGVision.MODELS.depth.sizeMB + ' MB model)', run: () => depthOpen(l) }));
// open the Depth menu, detecting the picture's depth first when it has none
async function depthOpen(l) {
  if (!depthReady(l) && !(await detectDepth(l))) return;
  if (currentLayer() !== l) return;      // (another layer was picked while it worked)
  depthMenu(l, ...picAt(0, 0));
}
function depthMenu(l, x, y) {
  const dp = () => l.mask && l.mask.parts.find(p => p.kind === 'depth');
  const band = (label, k, max) => ({ slider: true, label, min: 0, max, step: 1, fmt: v => v + '%',
    get: () => Math.round(dp()[k] * 100), set: v => { propStart(); dp()[k] = v / 100; draw(); }, end: propEnd });
  const near = () => ({ ...DEPTH_PART_DEF });
  openPop([
    { svg: picSvg('split'), label: 'Cut out subject to a new layer', hint: 'A copy above keeps only the near part: put text between the two and it goes behind the subject', run: () => { const c = maskEnding(l, near(), 'layer'); depthMenu(c, x, y); } },
    { svg: picSvg('behind'), label: 'Put text behind the subject', hint: 'Cut out the near part to a new layer and move the nearest text above the picture between the two', run: () => maskEnding(l, near(), 'behind') },
    { label: 'Keep only the near part', checked: !!dp(), run: () => {
      checkpoint();
      if (dp()) { l.mask.parts.splice(l.mask.parts.indexOf(dp()), 1); if (!l.mask.parts.length) delete l.mask; else l.mask.parts[0].op = 'add'; }
      else maskAddPart(l, near());
      propDone();
      if (dp()) depthMenu(l, x, y);
    } },
    ...(dp() ? [band('Nearest', 'near', 100), band('Farthest', 'far', 100), band('Soft edge', 'feather', 50)] : []),
    'sep',
    { label: 'Show depth map', hint: 'View only: light is near, dark is far. Never exported', checked: !!l._depthView, run: () => { if (l._depthView) delete l._depthView; else l._depthView = true; draw(); renderLayers(); } },
  ], x, y, false, 'picMenu');
}
