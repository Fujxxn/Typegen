/* Typegen app: see-through background removal. One click on a picture of glass, a plastic bag, cling film, ice or
   smoke: the backdrop goes and the thing keeps its own see-through-ness (TGSeeThru in seethru.js), so what is put
   behind it shows through, tinted and bent as through the real thing. Works without a model, on a plain or smoothly
   shaded backdrop (a studio shot, a sheet of paper, a wall); a busy backdrop needs the subject cut out first.
   - the picture's options bar: a glass icon beside Depth; right-click menus: "Remove backdrop (see-through)"
   - the result is a new picture layer right above, at the same place, turn and size; the original is hidden (Ctrl Z
     brings it back). Its menu: Solid (pull faint parts like labels toward solid) and Tolerance (how far from the
     backdrop's colour still counts as backdrop), worked out on a small copy while the slider moves, in full when let go
   - the result layer keeps l.seeThru = { src, tol, solid } (saved with the project): src is the original picture's media
     id, so the sliders work again in a later session (the backdrop is found again from the original, once)
   - the work runs in a worker made from TGSeeThruFactory's source (the page stays live on a 12 MP photo); it keeps the
     pixels of the last few pictures. Without workers it runs on the page
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- see-through background removal ---------------- */

const SEETHRU_ICON = '<path d="M5 2.5h6l-.6 5.2a2.4 2.4 0 01-4.8 0z"/><path d="M8 10.1v3.4M5.5 13.5h5"/><path d="M6.2 5h3.6" opacity=".55"/>';
const seeThruPic = l => !!(l && l.kind === 'media' && l.media && l.media.type === 'image');
const seeThruLabel = l => (l.seeThru ? 'See-through: Solid, Tolerance…' : 'Remove backdrop (see-through)');

/* ----- the work: in a worker, or on the page ----- */
// One handler for both: S is TGSeeThru, jobs keeps { full, small, an } per source media id (the last 3), post answers.
// An apply answers with a finished picture (an ImageBitmap) and, for the full size, its PNG file, both made here with an
// OffscreenCanvas, so the page only shows them; without OffscreenCanvas, the raw pixels.
async function seeThruHandle(S, jobs, m, post) {
  try {
    if (m.op === 'analyze') {
      // the picture as an ImageBitmap (read here at fw x fh and sw x sh), or as pixels already read on the page
      const read = (w, h) => { const oc = new OffscreenCanvas(w, h), g = oc.getContext('2d', { willReadFrequently: true }); g.drawImage(m.bmp, 0, 0, w, h); return { px: g.getImageData(0, 0, w, h).data, w, h }; };
      const full = m.bmp ? read(m.fw, m.fh) : { px: new Uint8ClampedArray(m.full), w: m.fw, h: m.fh };
      const small = m.sw ? (m.bmp ? read(m.sw, m.sh) : { px: new Uint8ClampedArray(m.small), w: m.sw, h: m.sh }) : full;
      if (m.bmp) m.bmp.close();
      const an = S.backdrop(full.px, full.w, full.h);
      jobs.delete(m.id); jobs.set(m.id, { full, small, an });
      while (jobs.size > 3) jobs.delete(jobs.keys().next().value);
      post({ seq: m.seq, found: an.found, tol: S.defaultTol(an) });
    } else if (m.op === 'apply') {
      const j = jobs.get(m.id);
      if (!j) return post({ seq: m.seq, gone: true });
      const src = m.small ? j.small : j.full, out = S.apply(src.px, src.w, src.h, j.an, { tol: m.tol, solid: m.solid });
      if (typeof OffscreenCanvas === 'undefined') return post({ seq: m.seq, out: out.buffer, w: src.w, h: src.h }, [out.buffer]);
      const oc = new OffscreenCanvas(src.w, src.h);
      oc.getContext('2d').putImageData(new ImageData(out, src.w, src.h), 0, 0);
      const png = m.small ? null : await oc.convertToBlob({ type: 'image/png' });
      const bmp = oc.transferToImageBitmap();
      post({ seq: m.seq, bmp, png, w: src.w, h: src.h }, [bmp]);
    }
  } catch (err) { post({ seq: m.seq, err: String((err && err.message) || err) }); }
}
let stWorker, stSeq = 0;
const stWait = new Map(), stJobsHere = new Map();
function stWorkerOn() {
  if (stWorker !== undefined) return stWorker;
  try {
    const src = `const S = (${TGSeeThruFactory})(), jobs = new Map(), H = ${seeThruHandle};\nonmessage = e => H(S, jobs, e.data, (r, t) => postMessage(r, t || []));`;
    stWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    stWorker.onmessage = e => { const w = stWait.get(e.data.seq); if (w) { stWait.delete(e.data.seq); w(e.data); } };
    stWorker.onerror = () => { stWorker = null; for (const w of stWait.values()) w({ err: 'worker failed' }); stWait.clear(); };
  } catch (err) { stWorker = null; }
  return stWorker;
}
function stCall(m, transfer = []) {
  m.seq = ++stSeq;
  const w = stWorkerOn();
  if (!w) return new Promise(res => { seeThruHandle(TGSeeThru, stJobsHere, m, res); });
  return new Promise(res => { stWait.set(m.seq, res); w.postMessage(m, transfer); });
}

// the picture's pixels at full size (at most 16 MP), and a small copy (at most 1.2 MP) for slider moves
function seeThruPixels(img, pw, ph) {
  const grab = s => {
    const w = Math.max(1, Math.round(pw * s)), h = Math.max(1, Math.round(ph * s)), c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    return { px: g.getImageData(0, 0, w, h).data, w, h };
  };
  const full = grab(Math.min(1, Math.sqrt(16e6 / (pw * ph))));
  const small = full.w * full.h > 1.2e6 ? grab(Math.sqrt(1.2e6 / (pw * ph))) : null;
  return { full, small };
}
// the original picture, decoded (it may not be on the canvas any more: read from the store then)
async function seeThruSource(id) {
  const e = MEDIA.get(id);
  if (e && e.status === 'ready' && e.img) return e;
  try {
    const rec = await mediaGet(id);
    if (rec && rec.blob) return await decodeMedia(rec.blob, 'image', rec.name);
  } catch (err) { /* gone */ }
  return null;
}
// find the backdrop of a source picture (in the worker); { found, tol } or null
async function seeThruAnalyze(id) {
  const e = await seeThruSource(id);
  if (!e) return null;
  const k = Math.min(1, Math.sqrt(16e6 / (e.pw * e.ph))), fw = Math.max(1, Math.round(e.pw * k)), fh = Math.max(1, Math.round(e.ph * k));
  const ks = fw * fh > 1.2e6 ? Math.sqrt(1.2e6 / (e.pw * e.ph)) : 0;
  if (typeof OffscreenCanvas !== 'undefined' && window.createImageBitmap) {      // (decoded and read off the page)
    try {
      const bmp = await createImageBitmap(e.img);
      const m = { op: 'analyze', id, bmp, fw, fh };
      if (ks) Object.assign(m, { sw: Math.max(1, Math.round(e.pw * ks)), sh: Math.max(1, Math.round(e.ph * ks)) });
      const r = await stCall(m, [bmp]);
      if (!r.err) return r;
    } catch (err) { /* read on the page below */ }
  }
  let px;
  try { px = seeThruPixels(e.img, e.pw, e.ph); } catch (err) { return null; }
  const m = { op: 'analyze', id, full: px.full.px.buffer, fw: px.full.w, fh: px.full.h };
  if (px.small) Object.assign(m, { small: px.small.px.buffer, sw: px.small.w, sh: px.small.h });
  const r = await stCall(m, px.small ? [m.full, m.small] : [m.full]);
  return r.err ? null : r;
}
// the result: { img, w, h, png } (png for the full size); the backdrop is found again first when the worker no longer
// has the picture
async function seeThruRender(st, small) {
  let r = await stCall({ op: 'apply', id: st.src, small, tol: st.tol, solid: st.solid });
  if (r.gone) { if (!(await seeThruAnalyze(st.src))) return null; r = await stCall({ op: 'apply', id: st.src, small, tol: st.tol, solid: st.solid }); }
  if (r.bmp) return { img: r.bmp, w: r.w, h: r.h, png: r.png };
  if (!r.out) return null;
  const c = document.createElement('canvas');
  c.width = r.w; c.height = r.h;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.out), r.w, r.h), 0, 0);
  return { img: c, w: r.w, h: r.h, png: small ? null : await new Promise(res => c.toBlob(res, 'image/png')) };
}
// the full result into the media entry, the store and the next project save (got: a full result already worked out)
async function seeThruKeep(l, got) {
  const st = l.seeThru, id = l.media.id, r = got || await seeThruRender(st, false), e = MEDIA.get(id);
  if (!r || !e) return false;
  e.img = r.img; e.dataUrl = null;
  draw();
  const blob = r.png;
  if (blob) {
    e.blob = new File([blob], l.media.name, { type: 'image/png' });
    mediaPut(id, { blob: e.blob, name: l.media.name, kind: 'image' }).catch(() => toast('Shown but not kept for next time: browser storage is full or turned off'));
    scheduleSave();
  }
  return true;
}

/* ----- the button, the first click, the sliders ----- */
function seeThruButton(l) {
  const title = l.seeThru ? 'See-through: Solid and Tolerance' : 'Remove backdrop, keep see-through parts (glass, plastic, film)';
  const b = mk('button', { className: 'ly-tog seethru-btn', title, innerHTML: `<svg viewBox="0 0 16 16">${SEETHRU_ICON}</svg>` });
  b.setAttribute('aria-label', title);
  b.onclick = () => {
    if (justClosed('seeThruMenu')) return;
    const r = b.getBoundingClientRect();
    seeThru(l, r.left, r.bottom + 4);
  };
  return b;
}

let seeThruBusy = false;
async function seeThru(l, x, y) {
  if (l.seeThru) return seeThruMenu(l, x, y);            // a result already: its sliders
  const e = seeThruPic(l) && MEDIA.get(l.media.id);
  if (!e || e.status !== 'ready' || !e.img) return toast('Wait for the picture to load first');
  if (seeThruBusy) return;
  seeThruBusy = true;
  toast('Taking out the backdrop…', 15000);
  try {
    const an = await seeThruAnalyze(l.media.id);
    if (!an) return toast('This picture can’t be read here');
    const st = { src: l.media.id, tol: an.tol, solid: 0 };
    const r = await seeThruRender(st, false);
    if (!r) return toast('Could not take the backdrop out of this picture');
    const id = layerId('m'), name = (l.media.name.replace(/\.[^.]+$/, '') || 'picture').slice(0, 30) + ' see-through.png';
    MEDIA.set(id, { status: 'ready', type: 'image', img: r.img, pw: r.w, ph: r.h, blob: null });
    checkpoint();
    const copy = JSON.parse(JSON.stringify(l, (k, v) => (k.startsWith('_') || k === 'depthMask' || k === 'mask' ? undefined : v)));
    Object.assign(copy, { id: layerId('M'), name: l.name.slice(0, 30) + ' (see-through)', visible: true, seeThru: st,
      media: { id, type: 'image', name, pw: r.w, ph: r.h } });
    l.visible = false;
    font.design.layers.splice(layerIndex(l.id) + 1, 0, copy);
    designSel = copy.id;
    renderLayers(); draw();
    await seeThruKeep(copy, r);
    const weak = an.found < 0.08;
    toast(weak ? 'Little plain backdrop found: this works best on a plain or smoothly shaded backdrop. Original hidden (Ctrl Z brings it back)'
      : 'Backdrop removed, see-through parts kept. Original hidden below it (Ctrl Z brings it back)', weak ? 6000 : 3500);
    announce('See-through: ' + copy.name);
    if (currentLayer() === copy) seeThruMenu(copy, x, y);
  } finally { seeThruBusy = false; }
}

function seeThruMenu(l, x, y) {
  const st = l.seeThru;
  if (!st) return;
  let busy = false, again = false;
  const live = async () => {            // the small copy while the slider moves; one job at a time, the latest values win
    if (busy) { again = true; return; }
    busy = true;
    do { again = false; const r = await seeThruRender(st, true), e = MEDIA.get(l.media.id); if (r && e) { e.img = r.img; draw(); } } while (again);
    busy = false;
  };
  // (no undo step: Ctrl Z would bring the numbers back but not the pixels; Reset and the sliders are the way back)
  const set = (k, v) => { st[k] = v; live(); };
  const end = async () => {
    while (busy) await new Promise(r => setTimeout(r, 16));
    if (!(await seeThruKeep(l))) toast('The original picture is gone: the sliders can’t work this one out again');
  };
  openPop([
    { slider: true, label: 'Solid', min: 0, max: 100, step: 1, fmt: v => v + '%', get: () => Math.round(st.solid * 100), set: v => set('solid', v / 100), end },
    { slider: true, label: 'Tolerance', min: 0, max: 60, step: 1, fmt: v => String(v), get: () => st.tol, set: v => set('tol', v), end },
    'sep',
    { label: 'Reset', run: async () => { const an = await seeThruAnalyze(st.src); Object.assign(st, { solid: 0 }, an ? { tol: an.tol } : {}); seeThruKeep(l); } },
  ], x, y, false, 'seeThruMenu');
}
