/* Typegen app: pictures, animated GIFs and videos on the design canvas: dropping and placing files, decoding them,
   keeping them between sessions (IndexedDB) and inside project files.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- media ---------------- */
// A media layer (app.js) names its file by media.id. The file itself (a Blob) lives in IndexedDB 'typegen-media', so
// the autosave and the undo history stay small; a saved project file carries every file it uses as a data: URL
// (projectFile: mediaPrepareEmbed + mediaEmbed), and opening one stores them again (openProjectFile, mediaImport).
// Kinds: 'image' (any still the browser reads: PNG, JPEG, WebP, AVIF, SVG, BMP, ICO...), 'anim' (an animated GIF,
// WebP, PNG or AVIF, decoded frame by frame with the browser's ImageDecoder and played on the canvas) and 'video'
// (MP4, WebM, MOV, Ogg... whatever this browser plays; muted and looping).

defineKind('media', { noun: 'Picture', base: 'Picture', letter: 'M', box: true,
  read(l, { num, txt }) {
    const m = l.media || {};
    if (typeof m.id !== 'string' || !/^[\w-]{1,40}$/.test(m.id) || !['image', 'anim', 'video'].includes(m.type)) return null;
    return { paused: !!l.paused, ...(l.paused && Number.isFinite(l.at) ? { at: Math.max(0, Math.round(l.at)) } : {}), media: { id: m.id, type: m.type, name: txt(m.name, 'media'), pw: Math.max(1, num(m.pw, 100)), ph: Math.max(1, num(m.ph, 100)) }, x: num(l.x, 0), y: num(l.y, 0), w: Math.max(0.01, num(l.w, 10)), h: Math.max(0.01, num(l.h, 10)) };
  },
  write: l => ({ paused: !!l.paused, ...(l.paused && l.at !== undefined ? { at: l.at } : {}), media: l.media, x: l.x, y: l.y, w: l.w, h: l.h }),
  copy: l => ({ media: { ...l.media }, ...(l.at !== undefined ? { at: l.at } : {}) }),
  paint(l, c, { forExport, k, sh, shadowOn }) {
    let moving = false;
    const src = mediaFrame(l, forExport);
    if (src) {
      if (sh.on) shadowOn();
      c.translate(l.x + l.w / 2, l.y + l.h / 2);
      c.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
      c.drawImage(src, -l.w / 2, -l.h / 2, l.w, l.h);
      moving = mediaMoves(l);
    } else if (!forExport) {
      c.filter = 'none';
      const px = dprOf(c) / k, err = mediaError(l);
      c.fillStyle = err ? 'rgba(242,72,34,0.06)' : 'rgba(13,153,255,0.06)';
      c.fillRect(l.x, l.y, l.w, l.h);
      c.setLineDash([4 * px, 4 * px]); c.lineWidth = px; c.strokeStyle = err ? '#f24822' : '#0d99ff';
      c.strokeRect(l.x, l.y, l.w, l.h); c.setLineDash([]);
      c.font = `${12 * px}px Inter, system-ui, sans-serif`; c.fillStyle = err ? '#f24822' : '#0d99ff';
      c.fillText((err ? 'Missing: ' : 'Loading ') + l.media.name, l.x + 6 * px, l.y + 16 * px);
    }
    return moving;
  },
  texture(l, k, forExport) { const tex = mediaFrame(l, forExport); return tex ? { tex, moving: mediaMoves(l) } : null; },
  count: 'media',
  title: l => ({ image: 'Picture', anim: 'Animation', video: 'Video' }[l.media.type] + ': ' + l.media.name),
  menu: l => [mediaReplaceRow(l), ...(l.media.type === 'image' ? [] : [{ svg: cmSvg(l.paused ? 'play' : 'pause'), label: l.paused ? 'Play' : 'Pause', run: () => setLayer(l.id, { paused: !l.paused }, false) }])].filter(Boolean),
  rasterName: l => (l.media.type === 'image' ? 'Picture' : l.media.type === 'video' ? 'Video (this frame)' : 'Animation (this frame)'),
  thumb(l, g) { const src = mediaFrame(l); if (src) g.drawImage(src, l.x, l.y, l.w, l.h); return src ? 'ok' : 'missing'; },
  fxKey: l => { const f = mediaFrame(l, false); return [(f ? tokenOf(f) : 'none') + (l.paused ? '@' + (l.at || 0) : '')]; },
});
const MEDIA = new Map();                // media id -> { status: 'loading' | 'ready' | 'error', type, img | frames + total | video, pw, ph, blob, dataUrl }
const VIDEO_EXT = /\.(mp4|m4v|webm|ogv|ogg|mov|mkv|avi|3gp|mpe?g)$/i;
const IMAGE_EXT = /\.(png|apng|jpe?g|jfif|pjpeg|pjp|gif|webp|avif|svg|bmp|ico|cur|tiff?|heic|heif|heics|heifs|dng|jxl)$/i;
const MIME_OF = { gif: 'image/gif', webp: 'image/webp', png: 'image/png', apng: 'image/apng', avif: 'image/avif', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', bmp: 'image/bmp', ico: 'image/x-icon' };
const extOf = name => (/\.([a-z0-9]+)$/i.exec(name || '') || [])[1]?.toLowerCase() || '';
const mimeOf = (name, type) => (/^image\//.test(type || '') ? type : MIME_OF[extOf(name)] || type || '');      // (a server may label any file application/octet-stream)
function mediaKindOf(file) {
  const t = file.type || '';
  if (t.startsWith('video/') || VIDEO_EXT.test(file.name)) return 'video';
  if (t.startsWith('image/') || IMAGE_EXT.test(file.name)) return 'image';
  return null;
}

/* ----- decoding ----- */
const ANIM_BYTES = 768 * 1024 * 1024;   // most decoded frames one animation keeps (RGBA bytes): a 20 s 1080p GIF at 30 fps would be 4.6 GiB
async function decodeMedia(blob, kind, name) {
  // (an SVG is drawn only when its blob says image/svg+xml: one dragged in from Explorer often comes with no type at all)
  if (kind === 'image' && mimeOf(name, '') === 'image/svg+xml' && blob.type !== 'image/svg+xml') blob = new Blob([blob], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  if (kind === 'video') {
    const v = document.createElement('video');
    Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'auto' });
    v.src = url;
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('video')); });
    return { type: 'video', video: v, pw: v.videoWidth || 320, ph: v.videoHeight || 180 };
  }
  const mime = mimeOf(name, blob.type);
  if (window.ImageDecoder && /gif|webp|png|avif/.test(mime) && await ImageDecoder.isTypeSupported(mime).catch(() => false)) {
    // (a still PNG never settles dec.completed: ask whether it is animated first, and never wait more than 4 s)
    const within = (p, ms) => Promise.race([p, new Promise((res, rej) => setTimeout(() => rej(new Error('decoder timed out')), ms))]);
    let dec = null;
    try {
      dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: mime });
      await within(dec.tracks.ready, 4000);
      let tr = dec.tracks.selectedTrack;
      if (tr && tr.animated) { await within(dec.completed, 4000); tr = dec.tracks.selectedTrack; }
      if (tr && tr.animated && tr.frameCount > 1) {
        // Every frame is kept decoded, so an animation gets a memory budget (ANIM_BYTES): past it the frames are kept
        // smaller (down to a quarter across), and past that only every step-th frame, held for the ones it stands for.
        // The layer keeps the file's own size (pw, ph); the frames are drawn into it.
        const frames = [], n = Math.min(tr.frameCount, 1500);
        const f0 = (await dec.decode({ frameIndex: 0 })).image, W = f0.displayWidth || f0.codedWidth, H = f0.displayHeight || f0.codedHeight;
        f0.close();
        const full = n * W * H * 4;
        let s = Math.min(1, Math.sqrt(ANIM_BYTES / full)), step = 1;
        if (s < 0.25) { s = 0.25; step = Math.ceil(full * s * s / ANIM_BYTES); }
        const size = s < 1 ? { resizeWidth: Math.max(1, Math.round(W * s)), resizeHeight: Math.max(1, Math.round(H * s)), resizeQuality: 'medium' } : undefined;
        let total = 0;
        for (let i = 0; i < n; i++) {
          const { image } = await dec.decode({ frameIndex: i });
          const us = image.duration || 0, d = us > 10000 ? us / 1000 : 100;      // (like browsers: a delay under 20 ms plays at 100 ms)
          if (i % step === 0) frames.push({ bmp: await createImageBitmap(image, size), at: total });
          total += d;
          image.close();
        }
        dec.close();
        URL.revokeObjectURL(url);
        return { type: 'anim', frames, total, pw: W, ph: H, ...(s < 1 ? { reduced: { scale: s, step } } : {}) };
      }
      dec.close();
    } catch (e) { try { dec && dec.close(); } catch (e2) { /* closed */ } /* not animated after all, or the decoder failed: shown as a still */ }
  }
  const img = new Image();
  // onload / onerror, not img.decode(): decode() can stay pending while the window is in the background.
  // onerror: this browser cannot read the format (TIFF and HEIC in most)
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('unreadable')); img.src = url; });
  return { type: 'image', img, pw: img.naturalWidth || 300, ph: img.naturalHeight || 150 };
}

/* ----- IndexedDB: one record per file { blob, name, kind } ----- */
let mediaDbP = null;
function mediaDb() {
  return mediaDbP || (mediaDbP = new Promise((res, rej) => {
    const r = indexedDB.open('typegen-media', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function mediaStore(mode, fn) {
  const db = await mediaDb();
  return new Promise((res, rej) => {
    const t = db.transaction('files', mode), req = fn(t.objectStore('files'));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('storage stopped'));      // (no room: told at the end, with no request’s error)
  });
}
const mediaComes = new Map();           // the files on their way into the store: id → how many times (a page closed now loses them: saveRisk, app.js)
let mediaPut = async (id, rec) => {
  mediaComes.set(id, (mediaComes.get(id) || 0) + 1);
  try { return await mediaStore('readwrite', s => s.put(rec, id)); } finally { const n = mediaComes.get(id) - 1; if (n) mediaComes.set(id, n); else mediaComes.delete(id); }
};
const mediaGet = id => mediaStore('readonly', s => s.get(id));

async function mediaLoad(id) {
  MEDIA.set(id, { status: 'loading' });
  try {
    const rec = await mediaGet(id);
    if (!rec || !rec.blob) throw new Error('not stored here');
    const e = await decodeMedia(rec.blob, rec.kind, rec.name);
    Object.assign(e, { status: 'ready', blob: rec.blob, stored: true });
    MEDIA.set(id, e);
    if (e.type === 'video') mediaPlayState({ media: { id } });
  } catch (err) { MEDIA.set(id, { status: 'error' }); }
  draw();
  layersSoon();
}

/* ----- what the canvas draws ----- */
// the picture to draw for a media layer now (a GIF's frame for this moment, the video element), or null while loading
function mediaFrame(l, forExport) {
  const e = MEDIA.get(l.media.id);
  if (!e) { mediaLoad(l.media.id); return null; }
  if (e.status !== 'ready') return null;
  if (!forExport && typeof retouchFrame === 'function') { const w = retouchFrame(l); if (w) return w; }      // (a retouch step's working copy: app-retouch.js)
  if (e.type === 'image') return maskSource(l, e.img, forExport);      // (relit, through its mask, or as its depth view: app-vision.js)
  if (e.type === 'video') return e.video.readyState >= 2 ? e.video : null;
  const t = (l.paused ? (l.at || 0) : performance.now()) % e.total, fs = e.frames;
  let lo = 0, hi = fs.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (fs[mid].at <= t) lo = mid; else hi = mid - 1; }
  return fs[lo].bmp;
}
const mediaError = l => MEDIA.get(l.media.id)?.status === 'error';
// Exports wait for this: every picture the design uses loaded (or failed), so none is left out because it was still on its
// way. Resolves with how many could not be read; -1 when some were still loading after ms.
async function mediaAllReady(ms = 20000) {
  const t0 = Date.now();
  for (;;) {
    const ids = mediaIds();
    for (const id of ids) if (!MEDIA.has(id)) mediaLoad(id);
    if (!ids.some(id => MEDIA.get(id).status === 'loading' || (MEDIA.get(id).video && MEDIA.get(id).video.seeking))) return ids.filter(id => MEDIA.get(id).status === 'error').length;
    if (Date.now() - t0 > ms) return -1;
    await new Promise(r => setTimeout(r, 40));
  }
}
// what a decoded file holds in memory let go (an animation's frames are full-size bitmaps)
function mediaDrop(e) {
  if (!e) return;
  if (e.frames) for (const f of e.frames) try { f.bmp.close(); } catch (err) { /* closed */ }
  if (e.video) { try { e.video.pause(); URL.revokeObjectURL(e.video.src); e.video.removeAttribute('src'); e.video.load(); } catch (err) { /* gone */ } }
}
// After another project opens: decoded files it does not use are let go. Only those kept in the store (they load again
// from it when undo brings the old project back, as at startup); one that could not be stored stays, it is the only copy.
function mediaForget() {
  if (EXP) return;                      // (a file of the project before is still being written: app-export.js)
  const used = new Set(mediaIds());
  for (const [id, e] of MEDIA) if (!used.has(id) && (e.stored || e.status === 'error')) { mediaDrop(e); MEDIA.delete(id); }
}
function mediaMoves(l) {
  const e = MEDIA.get(l.media.id);
  return !!e && e.status === 'ready' && ((e.type === 'anim' && !l.paused) || (e.type === 'video' && !e.video.paused));
}
let mediaRaf = 0;
function mediaAnimate() {               // one more paint at the next frame; drawing a moving layer asks again
  if (!mediaRaf) mediaRaf = requestAnimationFrame(() => { mediaRaf = 0; if (designing() && !document.hidden) drawSoon(); });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && designing()) draw(); });
// the layers that show a file: the design's own and those inside its smart objects (a video in one stood still after the project was opened again)
const mediaUsers = id => [font.design, ...[...smartAll(font.design).values()].filter(Boolean).map(smartDesign)].flatMap(d => d.layers.filter(l => l.kind === 'media' && l.media.id === id));
// play / pause follows the layer (it keeps the moment it was paused, l.at in ms, saved with it: an undo or opening the file again showed
// another frame; a video's element is shared by its copies)
function mediaPlayState(l) {
  const e = MEDIA.get(l.media.id);
  if (l.kind === 'media' && l.paused && l.at === undefined && e && e.status === 'ready' && e.type !== 'image') l.at = Math.round(e.type === 'video' ? e.video.currentTime * 1000 : performance.now() % e.total);
  if (l.kind === 'media' && !l.paused) delete l.at;
  if (!e || e.type !== 'video' || e.status !== 'ready') return;
  const users = mediaUsers(l.media.id);
  if (users.some(x => !x.paused)) { if (e.video.paused) e.video.play().catch(() => {}); return; }
  if (!e.video.paused) e.video.pause();
  const at = users[0] && users[0].at !== undefined ? users[0].at / 1000 : null;
  if (at !== null && Math.abs(e.video.currentTime - at) > 0.02) { e.video.onseeked = () => { fxRev++; for (const s of SMART.values()) s.pics.clear(); draw(); layersSoon(); };      // (a smart object keeps a picture of it)
    e.video.currentTime = at; }
}
// after an undo or another project: each video plays or stands as its layers say
function mediaPlaySync() { for (const [id, e] of MEDIA) if (e.type === 'video' && e.status === 'ready' && mediaUsers(id).length) mediaPlayState({ media: { id } }); }

/* ----- placing files ----- */
// at: the canvas point (units) to centre the first file on; null = the middle of the view
async function addMediaFiles(files, at) {
  const psd = [...files].filter(isPsdFile);      // (Photoshop files: as groups, app-psd.js)
  if (psd.length) { for (const f of psd) await psdImport(f, { place: true, at }); files = [...files].filter(f => !psd.includes(f)); if (!files.length) return true; }
  const { keep, live } = TGIos.pairs(files);      // (no .AAE edit notes; a Live Photo gives its photo: ios-media.js)
  const ok = keep.map(f => [f, mediaKindOf(f)]).filter(x => x[1]);
  if (!ok.length) return files.some(f => /\.aae$/i.test(f.name)) ? (toast('.AAE files only hold Photos edits: drop the photo itself'), true) : false;
  if (!designing()) { setMode('design'); at = null; }
  const c = at || viewMid();
  let n = 0, gone = false, smaller = 0;
  const made = [];
  const bad = [], opens = projectOpens;      // (another project opened while a file converts or decodes: the rest stops, nothing lands in it)
  for (const [orig, kind] of ok) {
    if (projectOpens !== opens) { gone = true; break; }
    let e, f = orig;
    // iPhone formats (HEIC, ProRAW DNG, TIFF, QuickTime) become a plain picture or MP4 here, once: storage and project
    // files keep the converted file
    const slow = setTimeout(() => toast('Converting ' + orig.name + '…', 8000), 400);
    try { f = await TGIos.prepare(orig); } catch (err) { clearTimeout(slow); bad.push([orig.name, String(err && err.message || err)]); continue; }
    const photoDepth = kind === 'image' ? await TGIos.photoDepth(orig).catch(() => null) : null;      // (an iPhone Portrait photo's own depth map)
    clearTimeout(slow);
    try { e = await decodeMedia(f, kind, f.name); } catch (err) { bad.push([orig.name, kind === 'video' ? await TGIos.videoProblem(orig).catch(() => '') : '']); continue; }
    if (projectOpens !== opens) { mediaDrop(e); gone = true; break; }
    if (e.reduced) smaller++;
    const id = layerId('m');
    Object.assign(e, { status: 'ready', blob: f });
    MEDIA.set(id, e);
    mediaPut(id, { blob: f, name: f.name, kind }).then(() => { e.stored = true; }, () => toast('This file is shown but not kept for next time: browser storage is full or turned off'));
    if (photoDepth) depthAdopt(id, photoDepth, 'iphone');
    // 1:1 at 100% zoom, shrunk to fit in 80% of the view between the windows
    let w = e.pw / Z100, h = e.ph / Z100;
    const s = insets(), k = Math.min(1, 0.8 * (cw - s.l - s.r) / view.z / w, 0.8 * (chh - s.t - s.b) / view.z / h);
    w *= k; h *= k;
    if (!n) checkpoint();
    const l = { id: layerId('M'), kind: 'media', name: orig.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Picture', visible: true, locked: false, opacity: 1, paused: false,
      media: { id, type: e.type, name: f.name.slice(0, 40), pw: e.pw, ph: e.ph }, x: c[0] - w / 2 + n, y: c[1] - h / 2 + n, w, h };
    insertLayer(l); made.push(l);
    designSel = l.id;
    if (e.type === 'video') e.video.play().catch(() => {});
    n++;
  }
  const ext0 = bad.length ? extOf(bad[0][0]) : '';
  const cant = !bad.length ? '' : bad.length === 1 ? `Can’t open ${bad[0][0]}: ${bad[0][1] || (/^(png|jpe?g|gif|webp|bmp|svg)$/.test(ext0) ? 'the file is damaged, empty or not really a .' + ext0 : 'this browser can’t read .' + (ext0 || 'that') + ' files')}`
    : `Can’t open ${bad.map(b => b[0]).join(', ')}` + (bad.some(b => b[1]) ? ': ' + [...new Set(bad.map(b => b[1]).filter(Boolean))].join('; ') : ': this browser can’t read those formats');
  const liveNote = (live ? ` · Live Photo: placed the photo${live > 1 ? 's' : ''} (drop the .MOV alone for the motion)` : '') + (gone ? ' · another project was opened: the rest was not placed' : '')
    + (smaller ? ` · ${smaller > 1 ? 'animations' : 'animation'} too long to keep every frame at full size: played smaller` : '');
  if (gone && !n) { toast('Another project was opened: the import stopped', 5000); return true; }
  if (n) {
    placeInSight(made);                 // (over a picture that would hide them: app-pick.js)
    moveToolFor();
    renderLayers(); draw(); scheduleSave();
    toast((n === 1 ? 'Placed. Drag to move it, Ctrl T to resize or turn it' : `Placed ${n} files`) + liveNote + (cant ? ' · ' + cant : ''), cant || live || gone || smaller ? 6000 : 3000);
  } else if (cant) toast(cant, 5000);
  return true;
}
$('#mediaIn').addEventListener('change', e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length) addMediaFiles(files, null);
});

/* ----- another picture in a layer's place (Photoshop's Replace contents, Illustrator's Relink) ----- */
// Its place, size, turn, Layer Style, mask, clipping and order stay. A picture of another shape is fitted into the old
// one's box about its middle; one clipped to a shape covers it, so the shape stays full.
async function mediaReplace(l, orig) {
  const was = l.media, kind = mediaKindOf(orig), no = why => toast(`Can’t open ${orig.name}${why ? ': ' + why : ''}`, 5000);
  if (!kind) return no('it is not a picture or a video');
  try {
    const f = await TGIos.prepare(orig), e = await decodeMedia(f, kind, f.name), id = layerId('m');
    if (!font.design.layers.includes(l) || l.media !== was) { mediaDrop(e); return; }      // (undone or changed meanwhile)
    Object.assign(e, { status: 'ready', blob: f });
    MEDIA.set(id, e);
    mediaPut(id, { blob: f, name: f.name, kind }).then(() => { e.stored = true; }, () => toast('This file is shown but not kept for next time: browser storage is full or turned off'));
    checkpoint();
    const a = e.pw / e.ph / (was.pw / was.ph), cx = l.x + l.w / 2, cy = l.y + l.h / 2, wide = (a > 1) !== !!l.clip;      // (a: how much wider in shape; a stretched picture stays stretched)
    if (Math.abs(a - 1) > 0.005) { if (wide) l.h /= a; else l.w *= a; l.x = cx - l.w / 2; l.y = cy - l.h / 2; }
    if (l.name === was.name.replace(/\.[^.]+$/, '')) l.name = orig.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Picture';
    l.media = { id, type: e.type, name: f.name.slice(0, 40), pw: e.pw, ph: e.ph };
    for (const k of ['mask', 'seeThru', 'psd']) delete l[k];      // (made from the picture that was there)
    maskVer++;
    if (e.type === 'video') e.video.play().catch(() => {});
    selectLayer(l.id); renderLayers(); draw(); scheduleSave();
    toast('Picture replaced: its size, place and effects are kept');
  } catch (err) { const m = String(err && err.message || ''); no(m && m !== 'unreadable' ? m : 'the file is damaged or in a format this browser can’t read'); }
}
function mediaReplacePick(l) {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: $('#mediaIn').accept.replace(/,\.(pdf|psd|psb)|,application\/pdf/g, '') });
  inp.onchange = () => { if (inp.files[0]) mediaReplace(l, inp.files[0]); };
  inp.click();
}
const mediaReplaceRow = l => (l && l.kind === 'media' && !l.locked ? { label: 'Replace picture…', run: () => mediaReplacePick(l) } : null);

// Drop files anywhere on the window: pictures, GIFs and videos go on the canvas where they land; a .typegen.json opens,
// a font file is imported (as File > Import a font).
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
let dropDepth = 0;
// where they land: under the pointer on the canvas that is seen; over a window or a bar, in the middle of the view
function dropPoint(e) {
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, s = insets();
  return !designing() || x < s.l - 12 || x > cw - s.r + 12 || y < s.t - 16 || y > chh - s.b + 16 ? null : [(x - view.x) / view.z, (y - view.y) / view.z];
}
// while they are held over the window: a mark where they will land, and what letting go does (the browser tells the kinds of
// the files before the drop, not their names or sizes)
const dropMark = mk('div', { id: 'dropMark', hidden: true, innerHTML: '<i></i><b></b>' });
document.body.append(dropMark);
function dropSay(e) {
  const its = [...(e.dataTransfer?.items || [])].filter(i => i.kind === 'file'), n = its.length, all = re => n && its.every(i => re.test(i.type)), at = dropPoint(e), b = at && boardAt({ x: at[0], y: at[1] });
  if (F3D && !(in3d() && all(/^(image|video)\//))) return [null, all(/^image\//) ? 'Drop: the photo the 3D stands on' : 'Drop to add to the 3D scene'];
  if (all(/json/)) return [null, 'Drop to open the project'];
  if (all(/font|opentype|truetype/)) return [null, 'Drop to import the font'];
  if (!all(/^(image|video)\/|pdf|photoshop/)) return [at, 'Drop to open'];
  return [at, `Drop to place${n > 1 ? ' ' + n + ' files' : ''}${!designing() ? ' in Design' : b ? ' on ' + b.name : at ? '' : ' in the middle of the view'}`];
}
function dropShow(e) {
  const [at, text] = dropSay(e), r = cv.getBoundingClientRect(), s = insets(), x = at ? e.clientX : r.left + (s.l + cw - s.r) / 2, y = at ? e.clientY : r.top + (s.t + chh - s.b) / 2;
  dropMark.hidden = false; dropMark.classList.toggle('here', !!at);
  dropMark.lastChild.textContent = text;
  dropMark.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function dropOver() { dropDepth = 0; document.body.classList.remove('dropping'); dropMark.hidden = true; }
window.addEventListener('dragenter', e => { if (hasFiles(e)) { dropDepth++; document.body.classList.add('dropping'); } });
window.addEventListener('dragleave', e => { if (hasFiles(e) && --dropDepth <= 0) dropOver(); });
window.addEventListener('dragover', e => { if (!hasFiles(e)) return; dropShow(e); }, true);      // (these two before a 3D frame takes the files for itself: app-frame3d-match.js)
window.addEventListener('drop', e => { if (hasFiles(e)) dropOver(); }, true);
window.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
window.addEventListener('drop', async e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  const at = dropPoint(e);
  const files = await f3dDropped(e.dataTransfer);                   // (a folder dropped: what is in it)
  if (typeof r3DropHdri === 'function' && files.some(r3IsHdri) && r3DropHdri(files, at)) return;      // (an HDRI on a 3D frame: its world, app-render3d.js)
  if (files.some(f3dIsModel)) return f3dDropModels(files, at);      // (3D models, with their .mtl and picture files: app-frame3d-edit.js)
  const proj = files.find(f => /\.(json|typegen)$/i.test(f.name)), fnt = files.find(f => /\.(otf|ttf|woff)$/i.test(f.name));
  if (proj) {
    try { await openProjectFile(proj); toast('Opened ' + proj.name); } catch (err) { toast(projectSays(err, proj), 6000); }
    return;
  }
  if (fnt) {
    const dt = new DataTransfer();
    dt.items.add(fnt);
    $('#fontIn').files = dt.files;
    $('#fontIn').dispatchEvent(new Event('change'));
    return;
  }
  if (!await addMediaFiles(files, at)) toast('Drop pictures (PNG, JPEG, HEIC, GIF, WebP, AVIF, DNG, TIFF…), SVG or PDF (as vector shapes), videos (MOV, MP4, WebM…) or 3D models (OBJ, GLB, FBX)');
});

/* ----- project files ----- */
const blobToDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
// A project file carries its pictures and videos in one of two forms. Small: a .typegen.json, the files as data: URLs inside
// the JSON. Past PROJECT_PACK_MIN bytes of them a JSON string would not hold them: a .typegen, a zip (zipfile.js) with
// project.json and the files beside it (media/<id>), where an entry's url is the file's name in the zip.
// mediaPack: while such a file is being written, the files it takes (id → blob); null: data: URLs.
const PROJECT_PACK_MIN = 50e6, PACK_INLINE = 64e3;
let mediaPack = null;
// media file `id` ready to go into a project file: its bytes in the pack, or as a data: URL (serialize is synchronous)
async function mediaReady(id) {
  let e = MEDIA.get(id);
  // (a file on disk that was moved or changed since cannot be read any more: the stored copy)
  if (e && e.blob && !(mediaPack ? mediaPack.has(id) : e.dataUrl)) { try { await e.blob.slice(0, 1).arrayBuffer(); } catch (err) { e.blob = null; } }
  if (!e || !e.blob) { const rec = await mediaGet(id).catch(() => null); if (!rec || !rec.blob) return; e = e || {}; e.blob = rec.blob; if (!MEDIA.has(id)) MEDIA.set(id, Object.assign(e, { status: 'error' })); }
  if (mediaPack) mediaPack.set(id, e.blob);
  else if (!e.dataUrl) e.dataUrl = await blobToDataUrl(e.blob);
}
const mediaUrl = id => { if (mediaPack) return mediaPack.has(id) ? 'media/' + id : null; const e = MEDIA.get(id); return (e && e.dataUrl) || null; };
// before a project is written: every file the canvas uses
async function mediaPrepareEmbed(design = font.design) {
  for (const l of design.layers) if (l.kind === 'media') await mediaReady(l.media.id);
  await visionPrepareEmbed(design.layers);      // (each picture's depth map, cutout, selections: app-vision.js)
}
function mediaEmbed(design) {
  const o = {};
  let any = false;
  for (const l of design.layers) {
    const url = l.kind === 'media' && mediaUrl(l.media.id);
    if (url) { o[l.media.id] = { url, name: l.media.name, ...(mediaPack ? { type: mediaPack.get(l.media.id).type } : {}), ...o[l.media.id], ...visionEmbedFor(l, o[l.media.id]) }; any = true; }
  }
  return any ? o : null;
}
// the project as a file: { blob, ext, mark: what essChanges was when it was read }. One at a time: a second save waits for
// the first. Waits for pictures an opened file is still bringing in; throws when a picture cannot be read or another
// project is opened meanwhile (a file without some of its pictures is never made)
let projectBusy = null, mediaComing = null, projectOpens = 0;      // (projectOpens: openProject counts)
function projectFile() { return (projectBusy = (projectBusy || Promise.resolve()).catch(() => {}).then(projectFileNow)); }
async function projectFileNow() {
  const n0 = projectOpens, same = () => { if (projectOpens !== n0) throw new Error('another project was opened while it was being saved'); };
  while (mediaComing) await mediaComing;
  await Locks.preload(font);
  const pack = mediaPack = new Map();
  try {
    await mediaGather();
    same();
    const bytes = [...pack.values()].reduce((n, b) => n + b.size, 0);
    if (bytes > (window.TYPEGEN_PACK_MIN ?? PROJECT_PACK_MIN)) {      // (TYPEGEN_PACK_MIN: for checks)
      const mark = essChanges, o = JSON.parse(projectText(true)), files = [...pack].map(([id, blob]) => ({ name: 'media/' + id, blob }));
      mediaPack = null;
      // what else is long in an entry (a depth map, a cutout, a selection's pixels) goes beside the JSON too
      const out = async (h, k, name) => { if (typeof h[k] === 'string' && h[k].length > PACK_INLINE && h[k].startsWith('data:')) { files.push({ name, blob: await (await fetch(h[k])).blob() }); h[k] = name; } };
      for (const id in o.media || {}) { const m = o.media[id]; for (const k of ['depth', 'cut']) await out(m, k, `media/${id}.${k}`); for (const s in m.sel || {}) await out(m.sel, s, `media/${id}.sel.${s}`); }
      return { blob: await TGZip.write([{ name: 'project.json', blob: new Blob([JSON.stringify(o)]) }, ...files]), ext: '.typegen', mark, lost: mediaLostNow() };
    }
  } finally { if (mediaPack === pack) mediaPack = null; }
  await mediaGather();
  same();
  return { mark: essChanges, blob: new Blob([projectJSON()], { type: 'application/json' }), ext: '.typegen.json', lost: mediaLostNow() };
}
const mediaLostNow = () => mediaIds().filter(id => MEDIA_LOST.has(id) && !mediaUrl(id)).length;      // (pictures the file goes without: saveProject says so)
// every file the project uses made ready, again while one more came in meanwhile (a picture dropped during a save)
async function mediaGather() {
  for (let n = 0; n < 20; n++) {
    await mediaPrepareEmbed();
    const miss = mediaIds().filter(id => !mediaUrl(id));
    if (!miss.length) return;
    for (const id of miss) {
      const e = MEDIA.get(id), rec = e && e.blob ? null : await mediaGet(id).catch(() => null);
      if (!(e && e.blob) && !(rec && rec.blob) && !MEDIA_LOST.has(id)) { MEDIA_LOST.add(id); toast('A picture of this project is not in this browser any more: it is saved without it', 6000); }
    }
    if (miss.every(id => MEDIA_LOST.has(id))) return;
  }
}
const MEDIA_LOST = new Set();           // (pictures that were missing before: said once)
let mediaIds = (design = font.design) => [...new Set([...design.layers.filter(l => l.kind === 'media').map(l => l.media.id), ...(typeof f3dPlaneIds === 'function' ? f3dPlaneIds(design) : [])])];
// (a JSON error, or any other that is not about the file, says only that it is not a project)
// file: which it was, so that a project cut short is not told it is none, and a picture is told where pictures go
const projectSays = (err, file) => {
  const m = err && err.message || '', n = file && file.name ? `“${file.name}”` : '';
  if (/^The file/.test(m)) return n ? m.replace(/^The file/, n) : m;
  if (n && /\.typegen(\.json)?$/i.test(file.name)) return `${n} is damaged or only part of it was saved, so it can’t be opened. File › Snapshots › Restore snapshot may have an earlier copy`;
  if (n && mediaKindOf(file)) return `${n} is a picture or video, not a project: File › Import › Place image puts it in this one`;
  return n ? `${n} is not a Typegen project` : 'That file is not a Typegen project';
};
// A project file opened: either form. Throws, with a message to show, when it is neither; what is open is not touched then
async function openProjectFile(file) {
  const h = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!(h[0] === 0x50 && h[1] === 0x4b)) return openProjectChecked(await file.text());
  const zip = await TGZip.open(file);
  if (!zip.has('project.json')) throw new Error('That file is not a Typegen project');
  const text = await (await zip.blob('project.json', { check: true })).text(), o = JSON.parse(text);
  for (const id in o.media || {}) if (/^media\//.test(o.media[id].url || '') && !zip.has(o.media[id].url)) throw new Error('The file is not complete: the picture “' + String(o.media[id].name || id).slice(0, 40) + '” is missing');
  return openProjectChecked(text, zip);
}
// after openProject: store the files a project carries, then draw them. zip: the container they are in (TGZip.open)
async function mediaImport(map, zip) {
  const bad = [], file = async (ref, type) => { const b = await zip.blob(ref, { check: true }); return new Blob([b], { type: type || b.type }); };
  for (const id in map) {
    const m = map[id], packed = zip && m && typeof m.url === 'string' && m.url.startsWith('media/');
    if (!/^[\w-]{1,40}$/.test(id) || !m || typeof m.url !== 'string' || !(packed || m.url.startsWith('data:'))) continue;
    try {
      const blob = packed ? await file(m.url, typeof m.type === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(m.type) ? m.type : '') : await (await fetch(m.url)).blob();
      await mediaPut(id, { blob, name: String(m.name || 'media').slice(0, 40), kind: blob.type.startsWith('video/') ? 'video' : 'image' });
      MEDIA.delete(id);                 // loaded again from the store on the next draw
      if (zip) {                        // (what was put beside the JSON, back as it is in the other form)
        const back = async (h, k) => { if (typeof h[k] === 'string' && h[k].startsWith('media/')) h[k] = await blobToDataUrl(await file(h[k], 'image/png')); };
        for (const k of ['depth', 'cut']) await back(m, k);
        for (const s in (m.sel && typeof m.sel === 'object' ? m.sel : {})) await back(m.sel, s);
      }
      await visionImport(id, m);         // (its depth map, cutout, selections: app-vision.js)
      if (m.smart && typeof m.smart === 'object') await smartImport(m.smart);      // (the contents of smart objects: app-smart.js)
      if (m.live && typeof m.live === 'object') await psdImportLive(m.live);      // (what Photoshop knew about layers: app-psd.js)
    } catch (err) { bad.push(String(m.name || id).slice(0, 40)); }
  }
  if (bad.length) toast(`Could not read ${bad.length === 1 ? `“${bad[0]}”` : bad.length + ' pictures'} from the project file`, 7000);
  draw();
}

/* ----- copy and paste ----- */
// Ctrl C on a selected picture (or text) layer remembers the layer, and a picture also goes to the computer's clipboard
// as a PNG, for other programs. Ctrl V: a picture copied in another program (a screenshot, an image from a web page, a
// file from a folder) is placed on the canvas; a layer copied here comes back as a copy of itself (a GIF still moves,
// its size and effects are kept). With an ink layer in hand both keys do what they always did (the drawing).
let layerClip = null;       // { layer: its JSON, n: copies pasted so far }
let clipOurs = false;       // the last copy was made here, and the window has not been left since
let pasteArmed = 0;         // when Ctrl V was pressed on the canvas (the keyboard handler in app-ui.js sets it)
window.addEventListener('blur', () => { clipOurs = false; });
document.addEventListener('copy', () => { clipOurs = false; });      // (text copied from a field of the app)

function copyAny() {
  const l = designing() && selMedia();
  if (designing() && !l && isEmpty(designInk())) return toast('Nothing is drawn on this layer to copy');
  clipOurs = true;
  if (!l) { layerClip = null; return runAct('copy'); }
  layerClip = { layer: JSON.stringify(l, (k, v) => k === '_depthView' ? undefined : v), n: 0 };      // (Show depth is a view, not part of the layer)
  const src = l.kind === 'media' && mediaFrame(l, true);
  if (src && navigator.clipboard && window.ClipboardItem) {
    try {
      const c = document.createElement('canvas');
      c.width = l.media.pw; c.height = l.media.ph;
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise(done => c.toBlob(done, 'image/png')) })]).catch(() => {});
    } catch (err) { /* the copy inside the app still works */ }
  }
  toast(`Copied “${l.name}”`);
}
function pasteLayerClip() {
  const l = JSON.parse(layerClip.layer), n = ++layerClip.n;
  checkpoint();
  Object.assign(l, { id: layerId(kindHook(l, 'letter')), name: copyName(l.name), x: l.x + n, y: l.y + n, visible: true, locked: false });
  if (l.kind === 'text') l.autoName = false;
  insertLayer(l); placeInSight([l]);
  designSel = l.id;
  moveToolFor();
  renderLayers(); draw(); scheduleSave();
}
// what was copied here: a layer, or a drawing
function pasteOurs() { if (layerClip && designing()) pasteLayerClip(); else runAct('paste'); }
// Paste from a menu: there is no paste event to read, so the clipboard is asked for (the browser may ask first)
async function pasteMenu() {
  if (clipOurs || !designing() || !navigator.clipboard || !navigator.clipboard.read) return pasteOurs();
  let files = [];
  try {
    for (const it of await navigator.clipboard.read()) {
      const t = it.types.find(x => x.startsWith('image/'));
      if (t) files.push(new File([await it.getType(t)], 'Pasted.' + (t.split('/')[1] || 'png').replace('+xml', ''), { type: t }));
    }
  } catch (err) { files = []; }
  pasteFiles(files);
}
async function pasteFiles(files) {
  files = files.filter(f => mediaKindOf(f));
  if (!files.length) return pasteOurs();
  // our own picture, read back from the clipboard: paste the layer itself (it keeps its size, motion and effects)
  const mine = layerClip && JSON.parse(layerClip.layer);
  if (mine && mine.kind === 'media' && files.length === 1) {
    try { const b = await createImageBitmap(files[0]); const same = b.width === mine.media.pw && b.height === mine.media.ph; b.close(); if (same) return pasteLayerClip(); } catch (err) { /* not a picture this can measure */ }
  }
  layerClip = null;
  addMediaFiles(files.map(f => f.name === 'image.png' ? new File([f], 'Pasted.png', { type: f.type }) : f), null);
}
// Ctrl V on the canvas. The paste event that follows carries the clipboard; where none comes (some shells send the key
// without it) the clipboard is asked for instead.
function pasteKey() {
  const at = pasteArmed = performance.now();
  setTimeout(() => { if (pasteArmed === at) { pasteArmed = 0; pasteMenu(); } }, 150);
}
document.addEventListener('paste', e => {
  if (performance.now() - pasteArmed > 1000) return;      // typed into a field, or not from the keyboard: not ours
  pasteArmed = 0;
  e.preventDefault();
  if (clipOurs || !designing()) return pasteOurs();
  pasteFiles([...(e.clipboardData?.files || [])]);
});
