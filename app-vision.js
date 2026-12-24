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

// (a picture whose map is being worked out again keeps using the one it has)
MASK_PART_KINDS.depth = {
  alpha(l, p) {
    const id = l.media.id, e = DEPTH.get(id);
    if (!e || !e.map) {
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
    if (!a) return false;                // (a part with no data leaves the whole mask off: the plain picture, never a wrong one)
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
  if (typeof relightSource === 'function' && l.relight && l.relight.on) pic = relightSource(l, src, forExport) || src;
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
  const ls = font.design.layers;
  let i = layerIndex(l.id), moved = null;
  if (!l.clip) while (ls[i + 1] && ls[i + 1].clip) i++;      // (over what is clipped to the picture, which stays its own)
  ls.splice(i + 1, 0, copy);
  if (ending === 'behind') {
    moved = ls.slice(i + 2).find(x => x.visible && (x.kind === 'text' || (isInk(x) && !isEmpty(x))));      // (never an adjustment or an empty layer)
    if (moved) { ls.splice(ls.indexOf(moved), 1); ls.splice(i + 1, 0, moved); }
    else toast(`No text or drawing is above the picture yet: put one under “${copy.name}” in Layers and it goes behind`, 5000);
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
// what a model's job is doing just now: getting the model, starting it, or the job itself
function visStep(task, what, plain) { const j = TGVision.loading(task); return !j ? what : j.stage !== 'download' ? 'Starting the model' : 'Getting the model' + (plain ? '' : ' ' + Math.floor(j.got / Math.max(1, j.total) * 100) + '%'); }
function picBusy(l) { for (const f of PIC_BUSY) { const b = f(l); if (b) return b; } return null; }

function picButton(l) {
  const e = DEPTH.get(l.media.id);
  if (!e || !e.checked) depthOf(l.media.id).then(m => { if (m) layersSoon(); });
  const busy = picBusy(l);
  const title = busy ? busy.what + ': click to cancel' : 'Picture: background, select, erase, crop, depth, relight (opens Layer Style)';
  const b = mk('button', { className: 'ly-tog pic-btn', title, innerHTML: picSvg(busy ? 'cancel' : 'pic') + (busy ? `<span class="pic-p">${Math.round((busy.p || 0) * 100)}%</span>` : '<span class="pic-l">Picture</span>') });
  b.setAttribute('aria-label', title);
  b.onclick = () => {
    if (busy) return busy.cancel();
    openFx({ kind: 'layer', layer: l }, 'picture');
  };
  return b;
}
// where a menu that opens after a model run goes: under the button (the bar may have moved while it worked)
function picAt(x, y) { const btn = $('#tfBar .pic-btn'); if (btn) { const r = btn.getBoundingClientRect(); return [r.left, r.bottom + 4]; } return [x, y]; }


/* ---------------- depth ---------------- */
// (its settings: Depth Map in the Layer Style window, app-depthfx.js)
PIC_BUSY.push(l => { const e = DEPTH.get(l.media.id); return e && e.status === 'busy' ? { p: e.p, what: visStep('depth', 'Detecting depth', true), cancel: () => depthCancel(l) } : null; });

/* ---------------- background removal ---------------- */
// One cutout per picture file (media id): the subject's alpha from the cutout model, worked out once, kept in IndexedDB
// 'typegen-media' as 'cut:<id>' ({ w, h, data: Uint8Array }) and carried inside saved project files.
const CUT = new Map();                   // media id -> { status: 'none' | 'busy' | 'ready', map, p, ctrl, url, loading, checked }
const cutEntry = id => CUT.get(id) || (CUT.set(id, { status: 'none' }), CUT.get(id));
// the stored cutout of a picture file, or null when it has none; loaded from IndexedDB the first time
async function cutoutOf(id) {
  const e = cutEntry(id);
  if (e.map) return e.map;
  if (!e.loading) e.loading = mediaGet('cut:' + id).then(rec => {
    if (rec && rec.data && !e.map) { e.map = { w: rec.w, h: rec.h, data: new Uint8ClampedArray(rec.data) }; e.status = 'ready'; }
    e.checked = true;
    return e.map || null;
  }).catch(() => { e.checked = true; return null; });      // (a failed read: left without one, never waiting forever)
  return e.loading;
}
// remove the background of a layer's picture with the model; true when it has a cutout afterwards. force: work it out
// again even when it has one (that one stays until the new one is ready)
async function detectCutout(l, force) {
  if (!depthIsPic(l)) return false;
  const id = l.media.id, e = cutEntry(id);
  if ((await cutoutOf(id)) && !force) return true;
  if (e.status === 'busy') return false;
  const m = MEDIA.get(id);
  if (!m || m.status !== 'ready') { toast('The picture is still loading'); return false; }
  e.status = 'busy'; e.p = 0; e.ctrl = new AbortController();
  const signal = e.ctrl.signal;
  layersSoon();
  try {
    const small = await TGVision.run('cutout', m.img, { signal, onProgress: p => { e.p = p; layersSoon(); } });
    if (signal.aborted) throw Object.assign(new Error('vision: cancelled'), { name: 'AbortError' });
    const map = maskUpsample(small, m.img);
    await mediaPut('cut:' + id, { w: map.w, h: map.h, data: new Uint8Array(map.data) });
    Object.assign(e, { status: 'ready', map, url: null });
    maskVer++;
    announce('Background removed');
    return true;
  } catch (err) {
    e.status = e.map ? 'ready' : 'none';
    if (err && err.name === 'AbortError') announce('Background removal cancelled');
    else toast('Background removal failed: ' + String(err && err.message || err).replace(/^vision:\s*/, ''), 5000);
    return false;
  } finally { delete e.ctrl; draw(); layersSoon(); }
}
// a model's small mask brought up to the picture's size (at most MASK_MAX on the long side), its edges following the
// photo's own edges (the same joint-bilateral upsample depth uses)
function maskUpsample(small, img, max = MASK_MAX) {
  const pw = img.naturalWidth || img.width, ph = img.naturalHeight || img.height, k = Math.min(1, max / Math.max(pw, ph));
  const W = Math.max(1, Math.round(pw * k)), H = Math.max(1, Math.round(ph * k));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H);
  const f = new Float32Array(small.w * small.h);
  for (let i = 0; i < f.length; i++) f[i] = small.data[i] / 255;
  const up = TGDepth.upsample({ w: small.w, h: small.h, data: f }, { data: g.getImageData(0, 0, W, H).data, w: W, h: H }, W, H);
  const data = new Uint8ClampedArray(W * H);
  for (let i = 0; i < data.length; i++) data[i] = up.data[i] * 255;
  return { w: W, h: H, data };
}
// The select model's mask settled on the picture's own edges (pixedge.js), at the picture's size (at most `max` on the long
// side): worked out in a worker, on the page when there is none. Kept on the mask, so asking again costs nothing.
let edgeWorker, edgeSeq = 0;
const edgeWait = new Map();
function edgeWork(px, w, h, soft) {
  const here = () => TGPixEdge.refine(px, w, h, soft);
  if (edgeWorker === undefined && /[?&]regress\b/.test(location.search)) edgeWorker = null;      // (the UI scenes run on virtual time)
  if (edgeWorker === undefined) {
    try {
      const src = `const E = (${TGPixEdgeFactory})();\nonmessage = e => { const j = e.data; let out = null; try { out = E.refine(j.px, j.w, j.h, j.soft); } catch (er) { /* done on the page instead */ } postMessage({ seq: j.seq, out }, out ? [out.buffer] : []); };`;
      edgeWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      edgeWorker.onmessage = e => { const f = edgeWait.get(e.data.seq); edgeWait.delete(e.data.seq); if (f) f(e.data.out); };
      edgeWorker.onerror = () => { edgeWorker = null; for (const f of edgeWait.values()) f(null); edgeWait.clear(); };
    } catch (err) { edgeWorker = null; }
  }
  if (!edgeWorker) return Promise.resolve(here());
  return new Promise(res => { const seq = ++edgeSeq; edgeWait.set(seq, out => res(out || here())); edgeWorker.postMessage({ seq, px, w, h, soft }); });
}
function maskFine(a, img, max = MASK_MAX) {
  if (a.fine && a.fineOf === img) return a.fine;
  const pw = img.naturalWidth || img.width, ph = img.naturalHeight || img.height, k = Math.min(1, max / Math.max(pw, ph)), W = Math.max(1, Math.round(pw * k)), H = Math.max(1, Math.round(ph * k));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, W, H);
  const soft = a.soft || { w: a.w, h: a.h, data: Float32Array.from(a.data, v => (v - 127.5) / 32) };      // (a hard mask: ±4)
  a.fineOf = img;
  return (a.fine = edgeWork(g.getImageData(0, 0, W, H).data, W, H, soft).then(data => ({ w: W, h: H, data, score: a.score })));
}
function cutoutCancel(l) { const e = depthIsPic(l) && CUT.get(l.media.id); if (e && e.ctrl) e.ctrl.abort(); }
MASK_PART_KINDS.cutout = {
  alpha(l) {
    const id = l.media.id, e = CUT.get(id);
    if (!e || !e.map) {
      if (!e || !e.loading) cutoutOf(id).then(m => { if (m) maskBump(); });
      return e && e.checked ? false : null;
    }
    return e.map;
  },
};
VI.cutout = '<path d="M8 3.2a2 2 0 110 4 2 2 0 010-4zM4.5 13c0-2.4 1.6-4.2 3.5-4.2s3.5 1.8 3.5 4.2"/><rect x="1.5" y="1.5" width="13" height="13" rx="1.5" stroke-dasharray="1.6 1.4"/>';
PIC_BUSY.push(l => { const e = CUT.get(l.media.id); return e && e.status === 'busy' ? { p: e.p, what: visStep('cutout', 'Removing the background', true), cancel: () => cutoutCancel(l) } : null; });
picAddRow(20, l => ({ svg: picSvg('cutout'), label: 'Remove background', hint: CUT.get(l.media.id)?.status === 'ready' ? 'Keep only the subject: mask, cut out, or put text behind it' : 'Find the subject and drop the background (the first time downloads a ' + TGVision.MODELS.cutout.sizeMB + ' MB model)', run: () => cutoutOpen(l) }));
async function cutoutOpen(l) {
  if (!(await detectCutout(l))) return;
  if (currentLayer() !== l) return;      // (another layer was picked while it worked)
  const [x, y] = picAt(0, 0);
  openPop(endingRows(l, () => ({ kind: 'cutout' }), x, y), x, y, false, 'picMenu');
}

/* ---------------- select object ---------------- */
// Picture tools > Select object starts a short picking step on the canvas: click adds a point, Alt+click a minus point,
// a drag draws a box; the mask shows live as a tint. Enter masks the layer, Esc cancels, the bar at the top of the canvas
// has the three endings and Undo point. Each finished selection is a mask part { kind: 'select', id, points, box } whose
// pixels are kept in 'typegen-media' as 'sel:<id>' and inside project files.
const SELMAP = new Map();                // part id -> mask
const EMBED = new Map();                 // media id -> Promise of the model's reading of that picture (this session only)
const EMBED_KEEP = 3;                    // (about 16 MB each: only the last few pictures are kept)
function embedKeep(id, job) { EMBED.delete(id); EMBED.set(id, job); while (EMBED.size > EMBED_KEEP) EMBED.delete(EMBED.keys().next().value); }
const selLoading = new Set(), selMissing = new Set();
let SEL = null;                          // the picking step: { layer, embed, points, box, alpha, busy, seq, ctrl, p, drag, overlay }
const selId = () => 'S' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
async function selOf(id) {
  if (SELMAP.has(id)) return SELMAP.get(id);
  const rec = await mediaGet('sel:' + id).catch(() => null);
  if (SELMAP.has(id)) return SELMAP.get(id);      // (a project file brought it while the store was asked)
  const m = rec && rec.data ? { w: rec.w, h: rec.h, data: new Uint8ClampedArray(rec.data) } : null;
  if (m) SELMAP.set(id, m);
  return m;
}
MASK_PART_KINDS.select = {
  alpha(l, p) {
    const m = SELMAP.get(p.id);
    if (m) return m;
    if (selMissing.has(p.id)) return false;
    if (!selLoading.has(p.id)) { selLoading.add(p.id); selOf(p.id).then(r => { selLoading.delete(p.id); if (!r) selMissing.add(p.id); maskBump(); }); }
    return null;
  },
};
// a canvas point (design units) → where it is on the picture itself (0..1, before flips), or null off the picture;
// clamp: always a point, held to the picture's edge. A distorted picture uses its box before the distortion.
function picPoint(l, x, y, clamp) {
  const [ux, uy] = tfBack(l, x, y);
  let u = (ux - l.x) / l.w, v = (uy - l.y) / l.h;
  if (!clamp && (u < 0 || u > 1 || v < 0 || v > 1)) return null;
  u = Math.max(0, Math.min(1, u)); v = Math.max(0, Math.min(1, v));
  if (l.flipX) u = 1 - u;
  if (l.flipY) v = 1 - v;
  return { u, v };
}
// the other way: a point on the picture (0..1) → on the screen canvas, and the picture's own frame there (its box with
// its turn and slant, before any distortion: the same frame picPoint reads clicks in)
function picFrame(l) {
  const bx = boxOf(l), fx = !!l.flipX, fy = !!l.flipY;
  const k = [[bx.x, bx.y], [bx.x + bx.w, bx.y], [bx.x + bx.w, bx.y + bx.h], [bx.x, bx.y + bx.h]].map(([x, y]) => { const q = tfPoint(l, x, y); return [view.x + q[0] * view.z, view.y + q[1] * view.z]; });
  const a = [k[1][0] - k[0][0], k[1][1] - k[0][1]], b = [k[3][0] - k[0][0], k[3][1] - k[0][1]];
  const o = [k[0][0] + (fx ? a[0] : 0) + (fy ? b[0] : 0), k[0][1] + (fx ? a[1] : 0) + (fy ? b[1] : 0)];
  const ex = fx ? [-a[0], -a[1]] : a, ey = fy ? [-b[0], -b[1]] : b;
  return { o, ex, ey, at: (u, v) => [o[0] + ex[0] * u + ey[0] * v, o[1] + ex[1] * u + ey[1] * v] };
}

async function selStart(l) {
  if (SEL) selEnd(null);
  const id = l.media.id, m = MEDIA.get(id);
  if (!m || m.status !== 'ready') { toast('The picture is still loading'); return; }
  const st = { layer: l, points: [], box: null, alpha: null, busy: true, seq: 0, ctrl: new AbortController(), p: 0 };
  SEL = st; selBar(); draw(); layersSoon();
  try {
    if (!EMBED.has(id)) {
      const job = TGVision.run('selectEmbed', m.img, { signal: st.ctrl.signal, onProgress: v => { st.p = v; selBar(); layersSoon(); } });
      embedKeep(id, job);
      job.catch(() => { if (EMBED.get(id) === job) EMBED.delete(id); });
    }
    st.embed = await EMBED.get(id);
  } catch (err) {
    if (SEL === st) selEnd(null);
    if (!(err && err.name === 'AbortError')) toast('Select object failed: ' + String(err && err.message || err).replace(/^vision:\s*/, ''), 5000);
    return;
  }
  if (SEL !== st) return;
  st.busy = false; selBar(); draw(); layersSoon();
  if (warpOf(l)) toast('This picture is distorted: points go on its box before the distortion', 4000);
}
// the mask for the points and box so far (only the newest answer counts)
async function selUpdate() {
  const st = SEL;
  if (!st || !st.embed) return;
  const seq = ++st.seq;
  st.busy = true; selBar();
  try {
    let a = st.points.length || st.box ? await TGVision.run('selectMask', { embed: st.embed, points: st.points, box: st.box || undefined, whole: true }) : null;
    if (a && SEL === st && seq === st.seq) { const m = MEDIA.get(st.layer.media.id); if (m && m.img) a = await maskFine(a, m.img); }
    if (SEL !== st || seq !== st.seq) return;
    st.alpha = a; st.overlay = null;
  } catch (err) {
    if (SEL === st) toast('Select object failed: ' + String(err && err.message || err).replace(/^vision:\s*/, ''), 5000);
  } finally {
    if (SEL === st && seq === st.seq) { st.busy = false; selBar(); draw(); }
  }
}
function selUndoPoint() {
  const st = SEL;
  if (!st) return;
  if (st.points.length) (st.gone = st.gone || []).push(st.points.pop()); else st.box = null;
  selUpdate();
}
// end the step: ending 'mask' | 'layer' | 'behind' (see maskEnding), or null to cancel. Returns the layer with the mask.
function selEnd(ending) {
  const st = SEL;
  if (!st) return null;
  SEL = null;
  if (!st.embed && st.ctrl) st.ctrl.abort();
  selBar(); draw(); layersSoon();
  if (!ending || !st.alpha || !font.design.layers.includes(st.layer)) return null;
  const id = selId();
  SELMAP.set(id, st.alpha);
  mediaPut('sel:' + id, { w: st.alpha.w, h: st.alpha.h, data: new Uint8Array(st.alpha.data) });
  const part = { kind: 'select', id, points: st.points.map(p => ({ ...p })), ...(st.box ? { box: [...st.box] } : {}) };
  return maskEnding(st.layer, part, ending);
}

/* ----- the step's bar and what it draws ----- */
let visBar = null;
// over the canvas between the windows, clear of the menus and the options bar (its height is CSS: styles.css › .vis-bar)
function visBarPlace() {
  const r = cv.getBoundingClientRect(), s = insets(), x0 = s.l + 50, x1 = cw - s.r;      // (50: the tools)
  visBar.style.left = Math.round(r.left + (x0 + x1) / 2) + 'px'; visBar.style.maxWidth = Math.max(260, x1 - x0) + 'px';
}
function selBar() {
  if (!visBar) {
    visBar = mk('div', { id: 'visBar', className: 'vis-bar', hidden: true });
    visBar.addEventListener('pointerdown', e => e.stopPropagation());
    document.body.append(visBar);
  }
  const st = SEL;
  visBar.hidden = !st;
  if (!st) return;
  visBarPlace();
  const ready = !!st.embed, any = !!st.alpha;
  const btn = (svg, label, title, run, off) => { const b = mk('button', { className: 'ly-tog', title, innerHTML: picSvg(svg) + (label ? `<span>${label}</span>` : ''), disabled: !!off }); b.setAttribute('aria-label', title); barWord(b, title); b.onclick = run; return b; };
  const msg = mk('span', { className: 'vis-msg', textContent: !ready ? visStep('selectEmbed', 'Reading the picture') + '…' : st.busy ? 'Working…' : 'Click the object · Alt+click to take away · drag a box' });
  visBar.replaceChildren(msg,
    btn('mask', '', 'Mask this layer (Enter)', () => selEnd('mask'), !any),
    btn('split', '', 'Cut out to a new layer', () => selEnd('layer'), !any),
    btn('behind', '', 'Put text behind it', () => selEnd('behind'), !any),
    btn('undo', '', 'Undo point (Backspace)', selUndoPoint, !(st.points.length || st.box)),
    btn('cancel', '', 'Cancel (Esc)', () => selEnd(null)));
}
// drawn over the canvas while the step is on: the mask as a tint, the points, the box
function visionOverlay() {
  relightOverlay();
  surfaceOverlay();
  eraseOverlay();
  if (typeof retouchOverlay === 'function') retouchOverlay();
  const st = SEL;
  if (!st) return;
  if (!font.design.layers.includes(st.layer) || currentLayer() !== st.layer) { setTimeout(() => { if (SEL === st) selEnd(null); }); return; }
  const l = st.layer, F = picFrame(l);
  ctx.save();
  if (st.alpha) {
    const a = st.alpha;
    if (!st.overlay) {
      const c = document.createElement('canvas'); c.width = a.w; c.height = a.h;
      const g = c.getContext('2d'), im = g.createImageData(a.w, a.h);
      for (let i = 0; i < a.data.length; i++) { const k = i * 4; im.data[k] = 13; im.data[k + 1] = 153; im.data[k + 2] = 255; im.data[k + 3] = a.data[i] * 0.45; }
      g.putImageData(im, 0, 0); st.overlay = c;
    }
    ctx.save();
    ctx.transform(F.ex[0] / a.w, F.ex[1] / a.w, F.ey[0] / a.h, F.ey[1] / a.h, F.o[0], F.o[1]);
    ctx.drawImage(st.overlay, 0, 0);
    ctx.restore();
  }
  const box = st.drag && st.drag.moved ? st.drag.box : st.box;
  if (box) {
    ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
    ctx.beginPath(); [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].forEach(([u, v], i) => { const [x, y] = F.at(u, v); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const p of st.points) {
    const [x, y] = F.at(p.x, p.y);
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = p.on ? '#2ecc71' : '#e74c3c'; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.restore();
}
// the canvas belongs to the step while it is on: points, boxes, and its keys
addEventListener('pointerdown', e => {
  const st = SEL;
  if (!st || e.target !== cv || e.button === 1 || spaceDown || tool === 'hand') return;      // (a pan stays a pan)
  e.stopImmediatePropagation(); e.preventDefault();
  if (!st.embed || e.button !== 0) return;
  const g = gpos(e), p = picPoint(st.layer, g.x, g.y);
  if (!p) { selEnd(null); return; }      // (a click off the picture ends the step, keeping nothing)
  st.drag = { x0: e.clientX, y0: e.clientY, p0: p, alt: e.altKey, moved: false, box: null };
}, true);
addEventListener('pointermove', e => {
  const st = SEL;
  if (!st || !st.drag) return;
  e.stopImmediatePropagation();
  const d = st.drag;
  if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
  const g = gpos(e), q = picPoint(st.layer, g.x, g.y, true);
  d.moved = true;
  d.box = [Math.min(d.p0.u, q.u), Math.min(d.p0.v, q.v), Math.max(d.p0.u, q.u), Math.max(d.p0.v, q.v)];
  draw();
}, true);
addEventListener('pointerup', e => {
  const st = SEL;
  if (!st || !st.drag) return;
  e.stopImmediatePropagation();
  const d = st.drag;
  st.drag = null;
  if (d.moved && d.box && d.box[2] - d.box[0] > 0.005 && d.box[3] - d.box[1] > 0.005) st.box = d.box;
  else { st.points.push({ x: d.p0.u, y: d.p0.v, on: !d.alt }); st.gone = []; }
  selUpdate(); draw();
}, true);
// a key typed into a field (Properties, a menu's value) belongs to the field, not to a picture tool's step
const typingIn = e => { const t = e.target; return !!document.querySelector('dialog[open]') || !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '')); };
addEventListener('keydown', e => {
  if (!SEL || typingIn(e)) return;
  const k = e.key;
  if (k === 'Enter') selEnd('mask');
  else if (k === 'Escape') selEnd(null);
  else if ((e.ctrlKey || e.metaKey) && (k.toLowerCase() === 'y' || (e.shiftKey && k.toLowerCase() === 'z'))) { if (SEL.gone && SEL.gone.length) { SEL.points.push(SEL.gone.pop()); selUpdate(); } }      // (a point taken back put on again; never the drawing's own redo under an open step)
  else if (k === 'Backspace' || k === 'Delete' || ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z')) selUndoPoint();
  else return;
  e.preventDefault(); e.stopImmediatePropagation();
}, true);
VI.select = '<path d="M3 2.5l9 4-3.8 1.3L6.8 12z"/><path d="M9.2 8.8l3.3 3.3" stroke-width="1.6"/>';
VI.undo = '<path d="M5.5 4L2.5 7l3 3"/><path d="M2.5 7h7a4 4 0 010 8H7"/>';
PIC_BUSY.push(l => SEL && SEL.layer === l && !SEL.embed ? { p: SEL.p, what: visStep('selectEmbed', 'Reading the picture', true), cancel: () => selEnd(null) } : null);
picAddRow(10, l => ({ svg: picSvg('select'), label: 'Select object…', hint: 'Click the thing you want in the picture; Alt+click takes away, drag a box (the first time downloads a ' + TGVision.MODELS.selectEmbed.sizeMB + ' MB model)', run: () => selStart(l) }));

/* ---------------- relight ---------------- */
// A picture can take a new light: l.relight = { on, type: 'sun' | 'point', angle, height (radians), x, y (a point
// light's place, 0..1 on the picture), strength 0..2, colour, ambient 0..1, shadows 0..1, softness 0..1, relief (how deep
// the scene is), detail 0..1, delight 0..1 (how much of the photo's own light is taken out first), found: the photo's own
// light (Find light) }. Shading comes from the picture's depth map,
// cleaned of its grain and lit with cast shadows and contact shadow (TGVisionMath.relightShade); the picture is darkened
// where the light misses and brightened where it hits, in linear light, at most RELIGHT_MAX px (RELIGHT_LIVE while the
// light is being changed) and stretched, so every pixel of the photo is kept. The file never changes.
// Text and drawings above it can take the same light (the Light from picture effect, l.lightFrom).
const RELIGHT_DEF = { on: true, type: 'sun', angle: -0.8, height: 50 * Math.PI / 180, x: 0.3, y: 0.3, strength: 0.8, colour: '#ffffff', ambient: 0.3, shadows: 0.8, softness: 0.4, relief: 2, detail: 0.25, delight: 0.5 };
const NORMALS = new Map();               // media id -> { ver, n } (made again when the depth map changes)
function normalsOf(id) {
  const f = depthFull(id);
  if (!f) return null;
  const kept = NORMALS.get(id);
  if (kept && kept.f === f) return kept.n;
  const k = Math.min(1, MASK_MAX / Math.max(f.w, f.h));
  const d = k < 1 ? TGDepth.resize(f, Math.max(1, Math.round(f.w * k)), Math.max(1, Math.round(f.h * k))) : f;
  const n = TGVisionMath.normals(d, 2.5);      // (gentle: a photo's depth map has a fine grain that a steeper relief turns into plaster)
  NORMALS.set(id, { f, n });
  return n;
}
// the light-independent part of a relight, once per depth map and size: the cleaned height field, its broad form, contact
// shadow, the photo's own light (fitted from its brightness), and which pixels of the photo are there
// Shading is worked out small while a light is being changed (RELIGHT_LIVE on the long side: every step of a drag stays
// quick) and at RELIGHT_MAX once it has rested for RELIGHT_REST ms, or at once for an export; the result is stretched over
// the photo either way. A shadow's edge is as sharp as that size allows: 1 px of it is ~3 px of a 12 MP photo.
const RELIGHT_MAX = 1280, RELIGHT_LIVE = 512, RELIGHT_REST = 220;
const RELIGHT_PREP = new Map();          // media id -> { f, img, by: { '<w>x<h>': { prep, alpha } } }
const RELIGHT_LIN = new Float32Array(256).map((_, i) => Math.pow(i / 255, 2.2));
const relightStats = { live: 0, sharp: 0, prep: 0 };      // (ms of the last of each: perf.js relight reads them)
function relightPrepOf(id, size = RELIGHT_MAX) {
  const f = depthFull(id), m = MEDIA.get(id);
  if (!f || !m || m.status !== 'ready') return null;
  let kept = RELIGHT_PREP.get(id);
  if (!kept || kept.f !== f || kept.img !== m.img) { kept = { f, img: m.img, by: {} }; RELIGHT_PREP.set(id, kept); }
  const k = Math.min(1, size / Math.max(f.w, f.h)), w = Math.max(1, Math.round(f.w * k)), h = Math.max(1, Math.round(f.h * k)), tag = w + 'x' + h;
  if (kept.by[tag]) return kept.by[tag];
  const t0 = performance.now();
  const d = k < 1 || f.w !== w ? TGDepth.resize(f, w, h) : f;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m.img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, alpha = new Float32Array(w * h), lum = new Float32Array(w * h);
  for (let i = 0; i < alpha.length; i++) { alpha[i] = px[i * 4 + 3] / 255; lum[i] = 0.2126 * RELIGHT_LIN[px[i * 4]] + 0.7152 * RELIGHT_LIN[px[i * 4 + 1]] + 0.0722 * RELIGHT_LIN[px[i * 4 + 2]]; }      // (linear light: what the own-light fit reads)
  const e = { prep: TGVisionMath.relightPrep(d, { lum, alpha }), alpha, file: kept };
  kept.by[tag] = e;
  relightStats.prep = performance.now() - t0;
  return e;
}
const relightOf = l => ({ ...RELIGHT_DEF, ...l.relight });      // (older projects: the settings added since take their defaults)
const relightKept = new WeakMap();       // layer -> { key, src, P, canvas, small, lit, sharp }
const relightDue = new Set();            // layers whose light has rested: their next paint is the sharp one
let relightTimer = 0;
function relightRest(l) {
  relightDue.delete(l);
  clearTimeout(relightTimer);
  relightTimer = setTimeout(() => {
    const ls = font.design.layers.filter(x => { const k = relightKept.get(x); return k && !k.sharp; });
    if (!ls.length) return;
    if (drag || relightDrag) return relightRest(ls[0]);      // (still in the hand: later)
    for (const x of ls) relightDue.add(x);
    maskBump();
  }, RELIGHT_REST);
}
// exact: an export, which never waits for the light to rest
function relightSource(l, src, exact) {
  const r = l.relight, id = l.media.id;
  if (!r || !r.on || l.depthOff) return null;
  if (!depthReady(l)) { depthOf(id).then(m => { if (m) maskBump(); }); return null; }
  const f = depthFull(id), R = relightOf(l), key = JSON.stringify(R), kept = relightKept.get(l), sharp = !!exact || relightDue.has(l);
  const same = kept && kept.key === key && kept.src === src && kept.P.file.f === f;
  if (same && (kept.sharp || !sharp)) return kept.canvas;
  const P = relightPrepOf(id, sharp ? RELIGHT_MAX : RELIGHT_LIVE);
  if (!P) return null;
  relightDue.delete(l);
  const t0 = performance.now(), isSharp = sharp || Math.max(P.prep.w, P.prep.h) >= Math.min(RELIGHT_MAX, Math.max(f.w, f.h));      // (a small picture: the quick size is all there is)
  const { w, h } = P.prep, col = [1, 3, 5].map(i => parseInt(R.colour.slice(i, i + 2), 16) / 255);
  const F = TGVisionMath.relightShade(P.prep, { ...R, colour: col }, P.alpha);
  const dark = new ImageData(w, h), bright = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) {
      const v = F[i * 3 + c];
      dark.data[i * 4 + c] = Math.min(v, 1) * 255;
      bright.data[i * 4 + c] = Math.min(Math.max(v - 1, 0), 1) * 255;
    }
    dark.data[i * 4 + 3] = bright.data[i * 4 + 3] = 255;
  }
  const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
  // (the working canvases are kept with the layer and used again; only the result is new each time, because the mask's
  // cache knows it by identity)
  const small = (kept && kept.small) || document.createElement('canvas'); small.width = w; small.height = h;
  const sg = small.getContext('2d');
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  // out = picture × min(F, 1) + picture × max(F − 1, 0), keeping the picture's own transparency
  g.drawImage(src, 0, 0, W, H);
  sg.putImageData(dark, 0, 0);
  g.globalCompositeOperation = 'multiply'; g.drawImage(small, 0, 0, W, H);
  const lit = (kept && kept.lit) || document.createElement('canvas'); lit.width = W; lit.height = H;      // (setting the size clears it)
  const lg = lit.getContext('2d');
  lg.imageSmoothingEnabled = true; lg.imageSmoothingQuality = 'high';
  lg.drawImage(src, 0, 0, W, H);
  sg.putImageData(bright, 0, 0);
  lg.globalCompositeOperation = 'multiply'; lg.drawImage(small, 0, 0, W, H);
  lg.globalCompositeOperation = 'destination-in'; lg.drawImage(src, 0, 0, W, H);
  g.globalCompositeOperation = 'lighter'; g.drawImage(lit, 0, 0);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(src, 0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  relightKept.set(l, { key, src, P, canvas: out, small, lit, sharp: isSharp });
  relightStats[isSharp ? 'sharp' : 'live'] = performance.now() - t0;
  if (!isSharp) relightRest(l);      // (worked out small: the sharp one follows once the light rests)
  return out;
}
// the photo's own light, from how bright it is where its surfaces face each way (TGVisionMath.estimateLight)
async function findLight(l) {
  if (!depthReady(l) && !(await detectDepth(l))) return null;
  const n = normalsOf(l.media.id), m = MEDIA.get(l.media.id);
  if (!n || !m || m.status !== 'ready') return null;
  const c = document.createElement('canvas'); c.width = n.w; c.height = n.h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m.img, 0, 0, n.w, n.h);
  const px = g.getImageData(0, 0, n.w, n.h).data, lum = new Float32Array(n.w * n.h);
  for (let i = 0; i < lum.length; i++) lum[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
  const e = TGVisionMath.estimateLight(n, lum);
  return { angle: e.angle, height: Math.max(0.1, Math.min(1.5, e.height)) };
}
// the light a text or drawing takes: the nearest picture below it on the same artboard that has one
function pictureLightBelow(layer) {
  const ls = font.design.layers, i = ls.indexOf(layer);
  for (let j = i - 1; j >= 0; j--) {
    const p = ls[j];
    if (p.kind !== 'media' || !p.visible || (p.board || null) !== (layer.board || null) || !p.relight || p.depthOff) continue;
    const r = p.relight;
    if (r.on) return r.type === 'point' ? seenLight(p, (r.x - 0.5) * p.w, (r.y - 0.5) * p.h, r.height) : seenLight(p, Math.cos(r.angle), Math.sin(r.angle), r.height);
    if (r.found) return seenLight(p, Math.cos(r.found.angle), Math.sin(r.found.angle), r.found.height);
  }
  return null;
}
// a light direction in the picture's own frame (dx, dy) → as the eye sees it on the canvas: through the picture's flips
// and its turn and slant
function seenLight(p, dx, dy, height) {
  if (p.flipX) dx = -dx;
  if (p.flipY) dy = -dy;
  if (tfOn(p)) { const m = tfMat(p); [dx, dy] = [m[0] * dx + m[2] * dy, m[1] * dx + m[3] * dy]; }
  return { angle: Math.atan2(dy, dx), height };
}
// before every draw: each layer with Light from picture takes that light into its material and its drop shadow
function visionLightSync() {
  for (const l of font.design.layers) {
    if (!l.lightFrom || !l.lightFrom.on || l.depthOff) { if (l.material && 'lightH' in l.material) delete l.material.lightH; continue; }      // (off or removed: back to the usual light height)
    const L = pictureLightBelow(l);
    if (!L) continue;
    const m = l.material;
    if (m && m.type && m.type !== 'none' && (m.light !== L.angle || m.lightH !== L.height)) { m.light = L.angle; m.lightH = L.height; }
    const s = fxFirst(l, 'dropShadow');      // (Layer Style: its first drop shadow falls away from the picture's light)
    if (s && s.on !== false) {
      const d = s.distance || Math.hypot(SHADOW_DEF.x, SHADOW_DEF.y), x = -Math.cos(L.angle) * d, y = -Math.sin(L.angle) * d, [sx, sy] = fxShadowXY(s);
      if (Math.abs(sx - x) > 1e-9 || Math.abs(sy - y) > 1e-9) fxSetShadowXY(s, x, y);
    }
  }
}

VI.relight = '<circle cx="5.5" cy="5.5" r="2.2"/><path d="M5.5 1.2v1M1.2 5.5h1M2.4 2.4l.7.7M8.6 2.4l-.7.7M2.4 8.6l.7-.7"/><path d="M14 14a6 6 0 00-7-5.5" stroke-width="1.8"/>';
// (its settings: Depth Map › Relight in the Layer Style window, app-depthfx.js)
// a point light's handle on the canvas (while its picture is selected): drag to move the light, one undo step
const HANDLE_R = 7;
function relightHandle(l) { if (!l || l.kind !== 'media' || !l.relight || !l.relight.on || l.relight.type !== 'point' || !l.visible) return null; return picFrame(l).at(l.relight.x, l.relight.y); }
let relightDrag = null;
function relightOverlay() {
  const l = currentLayer(), p = relightHandle(l);
  if (!p) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(p[0], p[1], HANDLE_R, 0, Math.PI * 2);
  ctx.fillStyle = l.relight.colour || '#fff'; ctx.fill();
  ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}
addEventListener('pointerdown', e => {
  if (SEL || ERASE || SURF || e.target !== cv || e.button !== 0) return;
  const l = currentLayer(), p = relightHandle(l);
  if (!p) return;
  const r = cv.getBoundingClientRect();
  if (Math.hypot(e.clientX - r.left - p[0], e.clientY - r.top - p[1]) > HANDLE_R + 3) return;
  e.stopImmediatePropagation(); e.preventDefault();
  relightDrag = { l, moved: false };     // (the undo step comes with the first move: a click alone changes nothing)
}, true);
addEventListener('pointermove', e => {
  if (!relightDrag) return;
  e.stopImmediatePropagation();
  if (!relightDrag.moved) { relightDrag.moved = true; checkpoint(); }
  const l = relightDrag.l, g = gpos(e), q = picPoint(l, g.x, g.y, true);
  l.relight.x = q.u; l.relight.y = q.v;
  draw();
}, true);
addEventListener('pointerup', e => {
  if (!relightDrag) return;
  e.stopImmediatePropagation();
  relightDrag = null;
  scheduleSave(); layersSoon();
}, true);

/* ---------------- text on a surface ---------------- */
// Put text on a surface: a click on a picture finds the flat surface there in its depth map (TGVisionMath.fitPlane) and
// sets the text's perspective corners (l.warp) so it lies on that surface, keeping its width; after that it is ordinary
// distortion. Hide behind nearer things (l.occlude = { layer: picture id, plane }) leaves the text out where the photo is
// nearer than that surface; the plane is in the picture's own 0..1 frame, so it moves with the picture.
let SURF = null;                         // the step: { pic (or null: any picture), text (or null: a new text layer) }
let surfFlash = null;                    // the surface just found, outlined for a moment: { pic, region, until }
// a point on the picture itself (0..1, before flips) → the canvas (design units)
function picToDesign(pic, u, v) {
  const U = pic.flipX ? 1 - u : u, V = pic.flipY ? 1 - v : v;
  return tfPoint(pic, pic.x + U * pic.w, pic.y + V * pic.h);
}
// the text a picture's Put text on a surface moves: the nearest text above it
const textAbove = pic => { const ls = font.design.layers; return ls.slice(ls.indexOf(pic) + 1).find(x => x.kind === 'text') || null; };
async function surfaceStart(pic, text) {
  if (pic && !depthReady(pic) && !(await detectDepth(pic))) return;
  SURF = { pic, text };
  toast('Click a flat surface in the picture: a wall, a floor, a sign (Esc cancels)', 4000);
  draw();
}
function surfacePlace(pic, u, v, text) {
  const f = depthFull(pic.media.id);
  if (!f) return false;
  const k = Math.min(1, 512 / Math.max(f.w, f.h)), d = k < 1 ? TGDepth.resize(f, Math.max(1, Math.round(f.w * k)), Math.max(1, Math.round(f.h * k))) : f;
  const p = TGVisionMath.fitPlane(d, u, v);
  const t = text || newTextLayer('Text', pic.x + u * pic.w, pic.y + v * pic.h);
  const b0 = boxOf(t), q = p && p.confidence >= 0.5 && TGVisionMath.planeQuad(p, u, v, b0.w / pic.w, b0.h / pic.w, 1, pic.h / pic.w);
  if (!q) { toast(p && p.confidence >= 0.5 ? 'The text does not fit on that surface: make it smaller or click nearer' : 'No flat surface there: try a wall, a floor or a sign', 4000); return false; }
  checkpoint();                          // (only now: a placement that cannot happen leaves no undo step)
  if (!text) font.design.layers.splice(font.design.layers.indexOf(pic) + 1, 0, t);
  delete t.rot; delete t.skx; delete t.sky; delete t.warp;      // (on a surface its four corners say it all)
  const Q = q.map(([qu, qv]) => picToDesign(pic, qu, qv));
  const cx = Q.reduce((s, c) => s + c[0], 0) / 4, cy = Q.reduce((s, c) => s + c[1], 0) / 4;
  t.x += cx - (b0.x + b0.w / 2); t.y += cy - (b0.y + b0.h / 2);
  const b = boxOf(t), base = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
  t.warp = Q.flatMap((c, i) => [c[0] - base[i][0], c[1] - base[i][1]]);
  const plane = { a: p.a, b: p.b, c: p.c };
  t.plane = { layer: pic.id, plane, occlude: !!(t.occlude || (t.plane && t.plane.occlude)) };      // (attached: its corners follow the surface from now on, app-depthfx.js)
  delete t._surf; delete t.occlude;
  surfFlash = { pic, region: p.region, until: performance.now() + 1000 };
  setTimeout(() => draw(), 1050);
  designSel = t.id;
  propDone();
  if (/^Click a flat surface/.test($('#toast').textContent)) $('#toast').hidden = true;      // (done: it went on asking)
  announce('The text lies on the surface');
  return t;
}
// where the photo is nearer than the surface: a mask in the picture's frame (255 = nearer), kept per picture and plane
const nearKept = new Map();              // picture layer id + plane -> { f, canvas } (a few at most: two signs on one photo each keep theirs)
function nearMask(pic, plane) {
  const f = depthReady(pic) ? depthFull(pic.media.id) : (depthOf(pic.media.id).then(m => { if (m) draw(); }), null);
  if (!f) return null;
  const key = pic.id + ':' + JSON.stringify(plane), kept = nearKept.get(key);
  if (kept && kept.f === f) return kept.canvas;
  if (nearKept.size >= 8) nearKept.delete(nearKept.keys().next().value);
  const k = Math.min(1, MASK_MAX / Math.max(f.w, f.h)), d = k < 1 ? TGDepth.resize(f, Math.max(1, Math.round(f.w * k)), Math.max(1, Math.round(f.h * k))) : f;
  const c = document.createElement('canvas'); c.width = d.w; c.height = d.h;
  const g = c.getContext('2d'), im = g.createImageData(d.w, d.h), E0 = 0.02, E1 = 0.05;
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) {
    const i = y * d.w + x, over = d.data[i] - TGVisionMath.planeDepthAt(plane, x / (d.w - 1 || 1), y / (d.h - 1 || 1));
    const t = over <= E0 ? 0 : over >= E1 ? 1 : (over - E0) / (E1 - E0);
    im.data[i * 4 + 3] = t * t * (3 - 2 * t) * 255;
  }
  g.putImageData(im, 0, 0);
  nearKept.set(key, { f, canvas: c });
  return c;
}
// called by paintWarped (app-design.js) on the text drawn through its corners, before it goes on the canvas: g has the
// canvas's transform (design units)
function occludeCut(g, t) {
  const o = t.plane && t.plane.occlude ? t.plane : t.occlude, pic = o && font.design.layers.find(x => x.id === o.layer);
  if (!pic || !pic.visible || pic.kind !== 'media') return;
  const nm = nearMask(pic, o.plane);
  if (!nm) return;
  picMaskCut(g, pic, nm);                // (app-depthfx.js; called only while drawing, after every file has loaded)
}
function surfaceOverlay() {
  if (!surfFlash) return;
  if (performance.now() > surfFlash.until || !font.design.layers.includes(surfFlash.pic)) { surfFlash = null; return; }
  const { pic, region } = surfFlash, F = picFrame(pic);
  if (!surfFlash.canvas) {
    const c = document.createElement('canvas'); c.width = region.w; c.height = region.h;
    const g = c.getContext('2d'), im = g.createImageData(region.w, region.h);
    for (let i = 0; i < region.data.length; i++) if (region.data[i]) { im.data[i * 4] = 255; im.data[i * 4 + 1] = 61; im.data[i * 4 + 2] = 154; im.data[i * 4 + 3] = 70; }
    g.putImageData(im, 0, 0); surfFlash.canvas = c;
  }
  ctx.save();
  ctx.transform(F.ex[0] / region.w, F.ex[1] / region.w, F.ey[0] / region.h, F.ey[1] / region.h, F.o[0], F.o[1]);
  ctx.drawImage(surfFlash.canvas, 0, 0);
  ctx.restore();
}
addEventListener('pointerdown', e => {
  const st = SURF;
  if (!st || e.target !== cv) return;
  if (e.button === 1 || spaceDown || tool === 'hand') return;      // (a pan stays a pan)
  e.stopImmediatePropagation(); e.preventDefault();
  SURF = null;
  const g = gpos(e), ls = font.design.layers;
  if (st.pic && !ls.includes(st.pic)) { toast('That picture is gone'); draw(); return; }      // (deleted or undone during the step)
  let pic = st.pic, uv = pic ? picPoint(pic, g.x, g.y) : null;
  if (!pic) for (let i = ls.length - 1; i >= 0 && !uv; i--) { const x = ls[i]; if (depthIsPic(x) && x.visible) { uv = picPoint(x, g.x, g.y); if (uv) pic = x; } }
  if (!pic || !uv) { toast('That is not on a picture'); draw(); return; }
  (async () => {
    if (!depthReady(pic) && !(await detectDepth(pic))) return;
    const t = surfacePlace(pic, uv.u, uv.v, st.text && font.design.layers.includes(st.text) ? st.text : null);
    // (its Hide behind nearer things: Layer Style › Depth Map › Plane Projection, which comes back after the click)
  })();
}, true);
addEventListener('keydown', e => {
  if (!SURF || !(e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key))) || typingIn(e)) return;
  SURF = null; draw();
  e.preventDefault(); e.stopImmediatePropagation();
}, true);
VI.surface = '<path d="M1.5 13.5l4-9h9l-4 9z"/><path d="M6.5 10.5h4M7.3 8.5h4" stroke-width="1.6"/>';

/* ---------------- erase ---------------- */
// Erase: paint over what should go (Alt paints back, [ ] change the brush), or switch to Object and click a thing (the
// select model finds it). Enter fills it in with LaMa: a crop round the paint goes to the model at 512 × 512 and comes back
// into a full-size copy through a soft edge, so the rest of the photo keeps every pixel. The result is a new picture file;
// the layer switches to it in one undo step, and the old file's depth map and cutout are copied over (nearly right still:
// only the painted part changed). Esc stops it, keeping nothing.
let ERASE = null;                        // { layer, paint (canvas: the painted mask at most 1024 px), size (brush radius, screen px), object, busy, ctrl, p, last, hover }
const ERASE_MAX = 1024;
function eraseStart(l) {
  if (SEL) selEnd(null);
  SURF = null;
  const m = MEDIA.get(l.media.id);
  if (!m || m.status !== 'ready') { toast('The picture is still loading'); return; }
  const pw = m.img.naturalWidth || m.pw, ph = m.img.naturalHeight || m.ph, k = Math.min(1, ERASE_MAX / Math.max(pw, ph));
  const paint = document.createElement('canvas'); paint.width = Math.max(1, Math.round(pw * k)); paint.height = Math.max(1, Math.round(ph * k));
  ERASE = { layer: l, paint, size: 24, object: false, busy: false, p: 0 };
  eraseBar(); draw();
}
function eraseEnd() {
  const st = ERASE;
  if (!st) return;
  if (st.ctrl) st.ctrl.abort();
  ERASE = null;
  if (visBar) visBar.hidden = true;
  draw();
}
function eraseBar() {
  const st = ERASE;
  if (!visBar) selBar();
  visBar.hidden = !st;
  if (!st) return;
  visBarPlace();
  const btn = (svg, title, run, on, off) => { const b = mk('button', { className: 'ly-tog' + (on ? ' on' : ''), title, innerHTML: picSvg(svg), disabled: !!off }); b.setAttribute('aria-label', title); barWord(b, title); b.onclick = run; return b; };
  const msg = mk('span', { className: 'vis-msg', textContent: st.busy ? 'Filling in… ' + Math.round((st.p || 0) * 100) + '%' : st.object ? 'Click the thing to erase' : 'Paint over what should go · Alt paints back · [ ] brush size' });
  visBar.replaceChildren(msg,
    btn('erase', 'Erase it (Enter)', eraseRun, false, st.busy),
    btn('select', 'Object: click a thing to erase it', () => { st.object = !st.object; eraseBar(); }, st.object, st.busy),
    btn('cancel', 'Cancel (Esc)', eraseEnd));
}
// the paint as a mask { w, h, data }
function erasePainted(st) {
  const pm = st.paint, d = pm.getContext('2d').getImageData(0, 0, pm.width, pm.height).data, a = new Uint8ClampedArray(pm.width * pm.height);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return { w: pm.width, h: pm.height, data: a };
}
// a dab or a line of the brush on the paint, at a picture point (0..1)
// (the brush is round on the screen: on a picture stretched unevenly that is an ellipse on the picture itself)
// what is painted of what should go, stroke by stroke: Ctrl Z takes the last one back, Ctrl Y puts it on again (Erase, and
// Content-aware fill and move: app-retouch.js). true: there was one
const paintGet = st => st.paint.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, st.paint.width, st.paint.height);
function paintMark(st) { (st.pBack = st.pBack || []).push(paintGet(st)); st.pFwd = []; if (st.pBack.length > 20) st.pBack.shift(); }
function paintStep(st, fwd) {
  const from = (fwd ? st.pFwd : st.pBack) || [];
  if (!from.length) return false;
  (fwd ? st.pBack : st.pFwd).push(paintGet(st));
  st.paint.getContext('2d').putImageData(from.pop(), 0, 0);
  st.paintVer = (st.paintVer || 0) + 1;
  return true;
}
function eraseDab(st, q, from, back) {
  const pm = st.paint, g = pm.getContext('2d'), F = picFrame(st.layer);
  const rx = st.size * pm.width / (Math.hypot(F.ex[0], F.ex[1]) || 1), ry = st.size * pm.height / (Math.hypot(F.ey[0], F.ey[1]) || 1), k = ry / rx;
  g.save();
  g.globalCompositeOperation = back ? 'destination-out' : 'source-over';
  g.scale(1, k);                         // (drawn as a circle of radius rx in a frame squashed by k)
  g.strokeStyle = g.fillStyle = '#ff2d55'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = rx * 2;
  g.beginPath();
  if (from) { g.moveTo(from.u * pm.width, from.v * pm.height / k); g.lineTo(q.u * pm.width, q.v * pm.height / k); g.stroke(); }
  else { g.arc(q.u * pm.width, q.v * pm.height / k, rx, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
// Object: the select model's mask of the clicked thing, a little bigger, added to the paint
async function eraseObject(st, q) {
  const id = st.layer.media.id, m = MEDIA.get(id);
  st.busy = true; eraseBar();
  try {
    if (!EMBED.has(id)) { const job = TGVision.run('selectEmbed', m.img); embedKeep(id, job); job.catch(() => { if (EMBED.get(id) === job) EMBED.delete(id); }); }
    const embed = await EMBED.get(id);
    if (ERASE !== st) return;
    let a = await TGVision.run('selectMask', { embed, points: [{ x: q.u, y: q.v, on: true }] });
    if (ERASE !== st) return;
    a = TGVisionMath.grow(a, Math.max(2, Math.round(a.w / 120)));
    const c = document.createElement('canvas'); c.width = a.w; c.height = a.h;
    const g = c.getContext('2d'), im = g.createImageData(a.w, a.h);
    for (let i = 0; i < a.data.length; i++) { im.data[i * 4] = 255; im.data[i * 4 + 1] = 45; im.data[i * 4 + 2] = 85; im.data[i * 4 + 3] = a.data[i]; }
    g.putImageData(im, 0, 0);
    paintMark(st);
    st.paint.getContext('2d').drawImage(c, 0, 0, st.paint.width, st.paint.height);
  } catch (err) {
    if (ERASE === st) toast('Could not find that thing: ' + String(err && err.message || err).replace(/^vision:\s*/, ''), 4000);
  } finally { if (ERASE === st) { st.busy = false; eraseBar(); draw(); } }
}
// The painted spots, each as a box in the paint's pixels: parts of the paint that touch are one spot, and spots whose
// crops (below) would overlap are filled together. Far-apart spots each get their own crop, so each is filled at the
// best resolution the model has.
function eraseSpots(st, s) {
  const m = erasePainted(st), { w, h } = m, k = Math.min(1, 128 / Math.max(w, h));
  const gw = Math.max(1, Math.ceil(w * k)), gh = Math.max(1, Math.ceil(h * k)), grid = new Uint8Array(gw * gh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m.data[y * w + x] >= 64) grid[Math.min(gh - 1, Math.floor(y * k)) * gw + Math.min(gw - 1, Math.floor(x * k))] = 1;
  const seen = new Uint8Array(gw * gh), boxes = [];
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || seen[i]) continue;
    let x0 = gw, y0 = gh, x1 = -1, y1 = -1;
    const stack = [i]; seen[i] = 1;
    while (stack.length) {
      const j = stack.pop(), x = j % gw, y = (j - x) / gw;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy, n = yy * gw + xx;
        if (xx >= 0 && yy >= 0 && xx < gw && yy < gh && grid[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
      }
    }
    boxes.push({ x0: x0 / k, y0: y0 / k, x1: Math.min(w, (x1 + 1) / k), y1: Math.min(h, (y1 + 1) / k) });
  }
  // the crop round a box, in the picture's pixels: grown by half (at least 64 px)
  const crop = b => { const side = Math.max(64, (b.x1 - b.x0) * s, (b.y1 - b.y0) * s) * 1.5, cx = (b.x0 + b.x1) / 2 * s, cy = (b.y0 + b.y1) / 2 * s; return [cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2]; };
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < boxes.length && !merged; i++) for (let j = i + 1; j < boxes.length && !merged; j++) {
      const a = crop(boxes[i]), b = crop(boxes[j]);
      if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) {
        const A = boxes[i], B = boxes[j];
        boxes[i] = { x0: Math.min(A.x0, B.x0), y0: Math.min(A.y0, B.y0), x1: Math.max(A.x1, B.x1), y1: Math.max(A.y1, B.y1) };
        boxes.splice(j, 1); merged = true;
      }
    }
  }
  return boxes;
}
// one crop filled in: from the full-size canvas (so spots filled before are part of the surroundings), through the model
// at 512 × 512, back into the canvas through a soft edge
async function eraseCrop(st, full, bb, s, onProgress) {
  const pm = st.paint, W = full.width, H = full.height;
  const bx0 = bb.x0 * s, by0 = bb.y0 * s, bx1 = bb.x1 * s, by1 = bb.y1 * s;
  const side = Math.max(64, bx1 - bx0, by1 - by0) * 1.5, Wc = Math.round(Math.min(side, W)), Hc = Math.round(Math.min(side, H));
  const X0 = Math.round(Math.max(0, Math.min(W - Wc, (bx0 + bx1) / 2 - Wc / 2))), Y0 = Math.round(Math.max(0, Math.min(H - Hc, (by0 + by1) / 2 - Hc / 2)));
  const S = 512, ic = document.createElement('canvas'); ic.width = ic.height = S;
  const ig = ic.getContext('2d', { willReadFrequently: true }); ig.drawImage(full, X0, Y0, Wc, Hc, 0, 0, S, S);
  const mc = document.createElement('canvas'); mc.width = mc.height = S;
  const mg = mc.getContext('2d', { willReadFrequently: true }); mg.drawImage(pm, X0 / s, Y0 / s, Wc / s, Hc / s, 0, 0, S, S);
  const md = mg.getImageData(0, 0, S, S).data;
  let mask = { w: S, h: S, data: new Uint8ClampedArray(S * S) };
  for (let i = 0; i < S * S; i++) mask.data[i] = md[i * 4 + 3] >= 64 ? 255 : 0;
  mask = TGVisionMath.grow(mask, 3);     // (a little past the paint: LaMa fills best from clean surroundings)
  const out = await TGVision.run('erase', { image: ig.getImageData(0, 0, S, S), mask: mask.data }, { signal: st.ctrl.signal, onProgress });
  if (ERASE !== st) return false;
  const oc = document.createElement('canvas'); oc.width = oc.height = S; oc.getContext('2d').putImageData(out, 0, 0);
  const soft = document.createElement('canvas'); soft.width = Wc; soft.height = Hc;
  const sg = soft.getContext('2d'), mm = document.createElement('canvas'); mm.width = mm.height = S;
  const mmg = mm.getContext('2d'), mim = mmg.createImageData(S, S);
  for (let i = 0; i < S * S; i++) mim.data[i * 4 + 3] = mask.data[i];
  mmg.putImageData(mim, 0, 0);
  sg.filter = `blur(${Math.max(1, 3 * Wc / S).toFixed(1)}px)`; sg.drawImage(mm, 0, 0, Wc, Hc); sg.filter = 'none';
  const tmp = document.createElement('canvas'); tmp.width = Wc; tmp.height = Hc;
  const tg = tmp.getContext('2d'); tg.imageSmoothingQuality = 'high'; tg.drawImage(oc, 0, 0, Wc, Hc);
  tg.globalCompositeOperation = 'destination-in'; tg.drawImage(soft, 0, 0);
  full.getContext('2d').drawImage(tmp, X0, Y0);
  return true;
}
async function eraseRun() {
  const st = ERASE;
  if (!st || st.busy) return;
  const pm = st.paint, l = st.layer, m = MEDIA.get(l.media.id), img = m.img, W = img.naturalWidth || m.pw, H = img.naturalHeight || m.ph, s = W / pm.width;
  const spots = eraseSpots(st, s);
  if (!spots.length) { toast('Paint over what should go first'); return; }
  st.busy = true; st.p = 0; st.ctrl = new AbortController(); eraseBar();
  let id = null;
  const forget = () => { if (!id) return; MEDIA.delete(id); for (const k of ['', 'depth:', 'cut:']) mediaPut(k + id, null).catch(() => {}); };
  try {
    const full = document.createElement('canvas'); full.width = W; full.height = H;
    full.getContext('2d').drawImage(img, 0, 0);
    for (let i = 0; i < spots.length; i++) {
      if (!(await eraseCrop(st, full, spots[i], s, p => { st.p = (i + p) / spots.length; eraseBar(); }))) return;
    }
    const blob = await new Promise(r => full.toBlob(r, 'image/png'));
    if (ERASE !== st || !blob) return;
    id = layerId('m');
    const name = (l.media.name.replace(/\.[^.]+$/, '').replace(/ erased$/, '') + ' erased').slice(0, 34) + '.png';
    const e = await decodeMedia(blob, 'image', name);
    Object.assign(e, { status: 'ready', blob });
    if (ERASE !== st) { id = null; return; }
    MEDIA.set(id, e);
    await mediaPut(id, { blob, name, kind: 'image' });
    for (const k of ['depth:', 'cut:']) { const rec = await mediaGet(k + l.media.id).catch(() => null); if (rec && rec.data) await mediaPut(k + id, rec); }
    if (ERASE !== st || !font.design.layers.includes(l)) { forget(); return; }      // (stopped, or the picture deleted, while it was being kept: nothing left behind)
    ERASE = null; visBar.hidden = true;
    checkpoint();
    l.media = { ...l.media, id, name, pw: e.pw, ph: e.ph };
    maskVer++;
    propDone();
    announce('Erased');
  } catch (err) {
    forget();
    if (ERASE === st && !(err && err.name === 'AbortError')) toast('Erase failed: ' + String(err && err.message || err).replace(/^vision:\s*/, ''), 5000);
  } finally {
    if (ERASE === st) { st.busy = false; delete st.ctrl; eraseBar(); draw(); }
  }
}
function eraseOverlay() {
  const st = ERASE;
  if (!st) return;
  if (!font.design.layers.includes(st.layer) || currentLayer() !== st.layer) { setTimeout(() => { if (ERASE === st) eraseEnd(); }); return; }
  const F = picFrame(st.layer), pm = st.paint;
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.transform(F.ex[0] / pm.width, F.ex[1] / pm.width, F.ey[0] / pm.height, F.ey[1] / pm.height, F.o[0], F.o[1]);
  ctx.drawImage(pm, 0, 0);
  ctx.restore();
  if (st.hover && !st.object) {
    ctx.save();
    ctx.beginPath(); ctx.arc(st.hover[0], st.hover[1], st.size, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 0.75; ctx.stroke();
    ctx.restore();
  }
}
addEventListener('pointerdown', e => {
  const st = ERASE;
  if (!st || e.target !== cv || e.button === 1 || spaceDown || tool === 'hand') return;      // (a pan stays a pan)
  e.stopImmediatePropagation(); e.preventDefault();
  if (st.busy || e.button !== 0) return;
  const g = gpos(e), q = picPoint(st.layer, g.x, g.y);
  if (!q) return;
  if (st.object) { eraseObject(st, q); return; }
  paintMark(st);
  st.stroke = { last: q, back: e.altKey };
  eraseDab(st, q, null, e.altKey); draw();
}, true);
addEventListener('pointermove', e => {
  const st = ERASE;
  if (!st || (e.target !== cv && !st.stroke)) return;
  const r = cv.getBoundingClientRect();
  st.hover = [e.clientX - r.left, e.clientY - r.top];
  if (st.stroke) {
    e.stopImmediatePropagation();
    const g = gpos(e), q = picPoint(st.layer, g.x, g.y, true);
    eraseDab(st, q, st.stroke.last, st.stroke.back);
    st.stroke.last = q;
  }
  draw();
}, true);
addEventListener('pointerup', e => {
  const st = ERASE;
  if (!st || !st.stroke) return;
  e.stopImmediatePropagation();
  st.stroke = null;
}, true);
addEventListener('keydown', e => {
  const st = ERASE;
  if (!st || typingIn(e)) return;
  const k = e.key;
  if (k === 'Enter') eraseRun();
  else if (k === 'Escape') eraseEnd();
  else if (k === ']') { st.size = Math.min(300, st.size * 1.25); draw(); }
  else if (k === '[') { st.size = Math.max(3, st.size / 1.25); draw(); }
  else if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(k)) { if (!st.busy && !st.stroke) { paintStep(st, e.shiftKey || k.toLowerCase() === 'y'); eraseBar(); draw(); } }      // (never the drawing's own undo under an open step)
  else return;
  e.preventDefault(); e.stopImmediatePropagation();
}, true);
VI.erase = '<path d="M9.5 2.5l4 4-6.5 6.5H3.5l-1-1v-2.5z"/><path d="M6 6l4 4M7 13h6.5"/>';
VI.again = '<path d="M13 8a5 5 0 11-1.5-3.6"/><path d="M13 2.5v3h-3"/>';
picAddRow(60, l => ({ svg: picSvg('erase'), label: 'Erase…', hint: 'Paint over a thing or old text, or click it, and it is filled in from its surroundings (the first time downloads a ' + TGVision.MODELS.erase.sizeMB + ' MB model)', run: () => eraseStart(l) }));
picAddRow(65, l => (depthReady(l) || CUT.get(l.media.id)?.status === 'ready') && { svg: picSvg('again'), label: 'Detect again', hint: 'Work out the depth (and the background) of this picture afresh, e.g. after an erase', run: () => detectAgain(l) });
// the stored maps are replaced only when a new one is ready: a cancel, a failure or no network keeps the old ones
async function detectAgain(l) {
  const hadCut = CUT.get(l.media.id)?.status === 'ready';
  if (await detectDepth(l, true) && hadCut) await detectCutout(l, true);
  maskVer++; draw();
}

/* ---------------- project files ---------------- */
// A project file carries, per picture file, what was worked out for it, so it opens anywhere without the models:
// depth (16-bit PNG, app-depth.js) and the cutout (8-bit grey PNG).
function maskToPng(m) {
  const c = document.createElement('canvas'); c.width = m.w; c.height = m.h;
  const g = c.getContext('2d'), im = g.createImageData(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) { const k = i * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = m.data[i]; im.data[k + 3] = 255; }
  g.putImageData(im, 0, 0);
  return c.toDataURL('image/png');
}
async function maskFromPng(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data, data = new Uint8ClampedArray(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
  return { w: c.width, h: c.height, data };
}
// before a save: each picture's maps as PNG data URLs, kept for the next save
async function visionPrepareEmbed(layers) {
  const ids = [...new Set(layers.filter(depthIsPic).map(l => l.media.id))];
  await depthPrepareEmbed(ids);
  for (const id of ids) {
    const e = cutEntry(id);
    if (e.url) continue;
    const m = await cutoutOf(id);
    if (m) e.url = maskToPng(m);
  }
  for (const l of layers) for (const p of (l.mask && l.mask.parts) || []) {
    if (p.kind !== 'select' || SELURL.has(p.id)) continue;
    const m = await selOf(p.id);
    if (m) SELURL.set(p.id, maskToPng(m));
  }
}
const SELURL = new Map();                // select part id -> PNG data URL (a selection never changes once made)
// what a picture layer's file entry carries besides the picture itself (prev: what an earlier layer of the same file
// already put there, so every layer's selections are kept)
function visionEmbedFor(l, prev) {
  const o = {}, id = l.media.id, d = depthEmbedUrl(id), c = CUT.get(id)?.url;
  if (d) o.depth = d;
  if (c) o.cut = c;
  const sel = { ...(prev && prev.sel) };
  for (const p of (l.mask && l.mask.parts) || []) if (p.kind === 'select' && SELURL.has(p.id)) sel[p.id] = SELURL.get(p.id);
  if (Object.keys(sel).length) o.sel = sel;
  return o;
}
// after an open: store what a project carries for a picture file
async function visionImport(id, m) {
  if (m.depth) await depthImport(id, m.depth);
  if (typeof m.cut === 'string' && m.cut.startsWith('data:image/png')) {
    try {
      const map = await maskFromPng(m.cut);
      await mediaPut('cut:' + id, { w: map.w, h: map.h, data: new Uint8Array(map.data) });
      CUT.delete(id);                    // read again from the store on the next draw
      maskVer++;
    } catch (err) { /* left without a cutout: Remove background works it out again */ }
  }
  if (m.sel && typeof m.sel === 'object') for (const sid in m.sel) {
    const url = m.sel[sid];
    if (!/^[\w-]{1,40}$/.test(sid) || typeof url !== 'string' || !url.startsWith('data:image/png')) continue;
    try {
      const map = await maskFromPng(url);
      await mediaPut('sel:' + sid, { w: map.w, h: map.h, data: new Uint8Array(map.data) });
      SELMAP.set(sid, map); selMissing.delete(sid); SELURL.set(sid, url);      // (in hand at once: a paint may have asked before it was stored, and been told there is none)
      LM_BMP.delete(sid); LM_KEPT.clear();      // (layer masks drawn without it: app-layermask.js)
      maskVer++;
    } catch (err) { /* that part is left out */ }
  }
}
