/* Typegen app: depth for pictures. Each still picture file (media id) can get one depth map (TGDepth in depth.js: how
   near each pixel is, 1 = nearest), worked out once, kept in IndexedDB 'typegen-media' as 'depth:<id>' and carried
   inside saved project files. Any feature reads it through depthOf / depthFull / depthAt / depthSource.
   First use: a layer's depth mask (l.depthMask = { near, far, feather }) and Split by depth (Properties > Depth).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- depth ---------------- */
const DEPTH = new Map();                 // media id -> { status: 'none' | 'busy' | 'ready', map, full, p, gray, url, loading, checked }
const DEPTH_FULL_MAX = 2048;             // the full-size map's long side at most (sliders stay quick on a phone photo)
const depthEntry = id => DEPTH.get(id) || (DEPTH.set(id, { status: 'none' }), DEPTH.get(id));
const depthIsPic = l => !!l && l.kind === 'media' && l.media.type === 'image';

// the stored map of a picture file (model size), or null when it has none; loaded from IndexedDB the first time
async function depthOf(id) {
  const e = depthEntry(id);
  if (e.map) return e.map;
  if (!e.loading) e.loading = mediaGet('depth:' + id).then(rec => {
    if (rec && rec.data && !e.map) { e.map = TGDepth.unpack(rec); e.status = 'ready'; }
    e.checked = true;
    return e.map || null;
  }).catch(() => null);
  return e.loading;
}
const depthReady = l => depthIsPic(l) && DEPTH.get(l.media.id)?.status === 'ready';

// work out the depth of a layer's picture with the model; true when it has a map afterwards
async function detectDepth(l) {
  if (!depthIsPic(l)) return false;
  const id = l.media.id, e = depthEntry(id);
  if (await depthOf(id)) return true;
  if (e.status === 'busy') return false;
  const m = MEDIA.get(id);
  if (!m || m.status !== 'ready') { toast('The picture is still loading'); return false; }
  e.status = 'busy'; e.p = 0; e.ctrl = new AbortController();
  const signal = e.ctrl.signal;
  layersSoon();
  try {
    const map = await TGDepth.estimate(m.img, { signal, onProgress: p => { e.p = p; layersSoon(); } });
    if (signal.aborted) throw Object.assign(new Error('depth: cancelled'), { name: 'AbortError' });
    await mediaPut('depth:' + id, TGDepth.pack(map));
    Object.assign(e, { status: 'ready', map, full: null, gray: null, url: null });
    announce('Depth ready');
    return true;
  } catch (err) {
    e.status = 'none';
    if (err && err.name === 'AbortError') announce('Depth detection cancelled');
    else toast('Depth detection failed: ' + String(err && err.message || err).replace(/^depth:\s*/, ''), 5000);
    return false;
  } finally { delete e.ctrl; draw(); layersSoon(); }
}
// stop a detection in progress (the model may finish its pass, but its result is dropped)
function depthCancel(l) { const e = depthIsPic(l) && DEPTH.get(l.media.id); if (e && e.ctrl) e.ctrl.abort(); }

// the map brought up to the picture's size (at most DEPTH_FULL_MAX on the long side), edges following the picture
function depthFull(id) {
  const e = DEPTH.get(id), m = MEDIA.get(id);
  if (!e || !e.map || !m || m.status !== 'ready') return null;
  if (e.full) return e.full;
  const pw = m.img.naturalWidth || m.pw, ph = m.img.naturalHeight || m.ph, k = Math.min(1, DEPTH_FULL_MAX / Math.max(pw, ph));
  const W = Math.max(1, Math.round(pw * k)), H = Math.max(1, Math.round(ph * k));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m.img, 0, 0, W, H);
  e.full = TGDepth.upsample(e.map, { data: g.getImageData(0, 0, W, H).data, w: W, h: H }, W, H);
  return e.full;
}

// how near the picture is at a canvas point (0..1), or null off the picture, without a map, or on a distorted picture
function depthAt(l, x, y) {
  if (!depthReady(l) || warpOf(l)) return null;
  const f = depthFull(l.media.id);
  if (!f) return null;
  const [ux, uy] = tfBack(l, x, y);
  let u = (ux - l.x) / l.w, v = (uy - l.y) / l.h;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  if (l.flipX) u = 1 - u;
  if (l.flipY) v = 1 - v;
  return f.data[Math.min(f.h - 1, Math.floor(v * f.h)) * f.w + Math.min(f.w - 1, Math.floor(u * f.w))];
}

/* ----- what the canvas draws ----- */
// The picture a layer draws: as its grey depth map while "Show depth" is on (l._depthView, never exported, never
// saved), through its depth mask when it has one, else the picture itself. null while a mask's map is still loading.
const depthMasked = new WeakMap();       // layer -> { key, canvas }: one mask canvas per layer, made again when its settings change
function depthSource(l, src, forExport) {
  const id = l.media.id, e = DEPTH.get(id);
  const wantView = l._depthView && !forExport, wantMask = !!l.depthMask;
  if (!wantView && !wantMask) return src;
  if (!e || e.status !== 'ready') {
    if (!e || !e.loading) depthOf(id).then(m => { if (m) draw(); });
    return wantMask && !(e && e.checked) ? null : src;     // (a mask waits for its map; a picture with no map draws plain)
  }
  const f = depthFull(id);
  if (!f) return src;
  if (wantView) {
    if (!e.gray) {
      const c = document.createElement('canvas'); c.width = f.w; c.height = f.h;
      const g = c.getContext('2d'), im = g.createImageData(f.w, f.h);
      for (let i = 0; i < f.data.length; i++) { const v = f.data[i] * 255, k = i * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; }
      g.putImageData(im, 0, 0); e.gray = c;
    }
    return e.gray;
  }
  const dm = l.depthMask, key = id + ':' + dm.near + ':' + dm.far + ':' + dm.feather;
  let kept = depthMasked.get(l);
  if (kept && kept.key === key) return kept.canvas;
  // the mask is worked out at the map's size, stretched (smoothly) to the picture's own size, and the picture goes in 1:1,
  // so the kept part keeps every pixel of a photo larger than the map
  const c = kept ? kept.canvas : document.createElement('canvas'), am = kept ? kept.alpha : document.createElement('canvas');
  am.width = f.w; am.height = f.h;
  const ga = am.getContext('2d'), a = TGDepth.mask(f, dm), im = ga.createImageData(f.w, f.h);
  for (let i = 0; i < a.length; i++) im.data[i * 4 + 3] = a[i];
  ga.putImageData(im, 0, 0);
  const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(am, 0, 0, W, H);
  g.globalCompositeOperation = 'source-in';
  g.drawImage(src, 0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  depthMasked.set(l, { key, canvas: c, alpha: am });
  return c;
}

/* ----- Split by depth ----- */
// a copy of the picture right above it, in the same place, keeping only its near part: a text put between the two
// sits behind the subject. One undo step.
function depthSplit(l) {
  if (!depthReady(l)) return null;
  checkpoint();
  const copy = JSON.parse(JSON.stringify(l, (k, v) => k === '_depthView' ? undefined : v));      // (its own shadow, adjustments, warp: nothing shared with the original)
  Object.assign(copy, { id: layerId('M'), name: l.name.replace(/ \(near\)$/, '') + ' (near)', depthMask: { near: 1, far: 0.5, feather: 0.05 } });
  font.design.layers.splice(layerIndex(l.id) + 1, 0, copy);
  designSel = copy.id;
  renderLayers(); draw(); scheduleSave();
  announce('Split by depth: ' + copy.name);
  return copy;
}

/* ----- project files ----- */
// before a save: each picture's stored map as a PNG data URL (16 bits in red and green), kept for the next save
async function depthPrepareEmbed(ids) {
  for (const id of ids) {
    const e = depthEntry(id);
    if (e.url) continue;
    const map = await depthOf(id);
    if (!map) continue;
    const p = TGDepth.toPng16(map), c = document.createElement('canvas');
    c.width = p.w; c.height = p.h;
    c.getContext('2d').putImageData(new ImageData(p.rgba, p.w, p.h), 0, 0);
    e.url = c.toDataURL('image/png');
  }
}
const depthEmbedUrl = id => DEPTH.get(id)?.url || null;
// after an open: store the map a project carries for a picture
async function depthImport(id, url) {
  if (typeof url !== 'string' || !url.startsWith('data:image/png')) return;
  try {
    const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    const map = TGDepth.fromPng16(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    await mediaPut('depth:' + id, TGDepth.pack(map));
    DEPTH.delete(id);                    // read again from the store on the next draw
  } catch (err) { /* left without depth: Detect works it out again */ }
}
