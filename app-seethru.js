/* Typegen app: see-through background removal. One click on a picture of glass, a plastic bag, cling film, ice or
   smoke: the backdrop goes and the thing keeps its own see-through-ness (TGSeeThru in seethru.js), so what is put
   behind it shows through, tinted and bent as through the real thing. Works without a model, on a plain or smoothly
   shaded backdrop (a studio shot, a sheet of paper, a wall); a busy backdrop needs the subject cut out first.
   - the picture's options bar: a glass icon beside Depth; right-click menus: "Remove backdrop (see-through)"
   - the result is a new picture layer right above, at the same place, turn and size; the original is hidden (Ctrl Z
     brings it back). Its menu: Solid (pull faint parts like labels toward solid) and Tolerance (how far from the
     backdrop's colour still counts as backdrop), worked out on a small copy while the slider moves, in full when let go
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- see-through background removal ---------------- */

const SEETHRU = new Map();              // result media id -> { px, w, h, small, an, tol, solid } (this session only)
const SEETHRU_ICON = '<path d="M5 2.5h6l-.6 5.2a2.4 2.4 0 01-4.8 0z"/><path d="M8 10.1v3.4M5.5 13.5h5"/><path d="M6.2 5h3.6" opacity=".55"/>';
const seeThruPic = l => !!(l && l.kind === 'media' && l.media && l.media.type === 'image');

function seeThruButton(l) {
  const done = SEETHRU.has(l.media.id);
  const title = done ? 'See-through: Solid and Tolerance' : 'Remove backdrop, keep see-through parts (glass, plastic, film)';
  const b = mk('button', { className: 'ly-tog seethru-btn', title, innerHTML: `<svg viewBox="0 0 16 16">${SEETHRU_ICON}</svg>` });
  b.setAttribute('aria-label', title);
  b.onclick = () => {
    if (justClosed('seeThruMenu')) return;
    const r = b.getBoundingClientRect();
    if (done) seeThruMenu(l, r.left, r.bottom + 4); else seeThru(l, r.left, r.bottom + 4);
  };
  return b;
}

// the picture's pixels at full size (at most 16 MP), and a small copy (at most 1.2 MP) for slider moves
function seeThruPixels(img, pw, ph) {
  const grab = (s) => {
    const w = Math.max(1, Math.round(pw * s)), h = Math.max(1, Math.round(ph * s)), c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    return { px: g.getImageData(0, 0, w, h).data, w, h };
  };
  const full = grab(Math.min(1, Math.sqrt(16e6 / (pw * ph))));
  const small = full.w * full.h > 1.2e6 ? grab(Math.sqrt(1.2e6 / (pw * ph))) : full;
  return { full, small };
}
function seeThruCanvas(src, job) {
  const c = document.createElement('canvas');
  c.width = src.w; c.height = src.h;
  c.getContext('2d').putImageData(new ImageData(TGSeeThru.apply(src.px, src.w, src.h, job.an, { tol: job.tol, solid: job.solid }), src.w, src.h), 0, 0);
  return c;
}
// the full result into the media entry, the store and the next project save
function seeThruKeep(id, job, name) {
  const e = MEDIA.get(id);
  if (!e) return Promise.resolve();
  const c = seeThruCanvas(job.full, job);
  e.img = c; e.dataUrl = null;
  draw();
  return new Promise(res => c.toBlob(blob => {
    if (blob) {
      e.blob = new File([blob], name, { type: 'image/png' });
      mediaPut(id, { blob: e.blob, name, kind: 'image' }).catch(() => toast('Shown but not kept for next time: browser storage is full or turned off'));
      scheduleSave();
    }
    res();
  }, 'image/png'));
}

async function seeThru(l, x, y) {
  const e = seeThruPic(l) && MEDIA.get(l.media.id);
  if (!e || e.status !== 'ready' || !e.img) return toast('Wait for the picture to load first');
  toast('Taking out the backdrop…', 8000);
  await new Promise(r => setTimeout(r, 30));            // (let the toast show before the work)
  let px;
  try { px = seeThruPixels(e.img, e.pw, e.ph); } catch (err) { return toast('This picture can’t be read here'); }
  const an = TGSeeThru.backdrop(px.full.px, px.full.w, px.full.h);
  const job = { full: px.full, small: px.small, an, tol: TGSeeThru.defaultTol(an), solid: 0 };
  const id = layerId('m'), name = (l.media.name.replace(/\.[^.]+$/, '') || 'picture').slice(0, 30) + ' see-through.png';
  MEDIA.set(id, { status: 'ready', type: 'image', img: seeThruCanvas(px.full, job), pw: px.full.w, ph: px.full.h, blob: null });
  SEETHRU.set(id, job);
  checkpoint();
  const copy = JSON.parse(JSON.stringify(l, (k, v) => (k.startsWith('_') || k === 'depthMask' ? undefined : v)));
  Object.assign(copy, { id: layerId('M'), name: l.name.replace(/ \(see-through\)$/, '').slice(0, 30) + ' (see-through)', visible: true,
    media: { id, type: 'image', name, pw: px.full.w, ph: px.full.h } });
  l.visible = false;
  font.design.layers.splice(layerIndex(l.id) + 1, 0, copy);
  designSel = copy.id;
  renderLayers(); draw();
  await seeThruKeep(id, job, name);
  const weak = an.found < 0.08;
  toast(weak ? 'Little plain backdrop found: this works best on a plain or smoothly shaded backdrop. Original hidden (Ctrl Z brings it back)'
    : 'Backdrop removed, see-through parts kept. Original hidden below it (Ctrl Z brings it back)', weak ? 6000 : 3500);
  announce('See-through: ' + copy.name);
  if (currentLayer() === copy) seeThruMenu(copy, x, y);
}

function seeThruMenu(l, x, y) {
  const id = l.media.id, job = SEETHRU.get(id);
  if (!job) return;
  let t = 0;
  const live = () => {                  // the small copy while the slider moves (one paint per frame at most)
    if (t) return;
    t = requestAnimationFrame(() => { t = 0; const e = MEDIA.get(id); if (e) { e.img = seeThruCanvas(job.small, job); draw(); } });
  };
  const end = () => { if (t) { cancelAnimationFrame(t); t = 0; } seeThruKeep(id, job, l.media.name); };
  openPop([
    { slider: true, label: 'Solid', min: 0, max: 100, step: 1, fmt: v => v + '%', get: () => Math.round(job.solid * 100), set: v => { job.solid = v / 100; live(); }, end },
    { slider: true, label: 'Tolerance', min: 0, max: 60, step: 1, fmt: v => String(v), get: () => job.tol, set: v => { job.tol = v; live(); }, end },
    'sep',
    { label: 'Reset', run: () => { job.solid = 0; job.tol = TGSeeThru.defaultTol(job.an); seeThruKeep(id, job, l.media.name); } },
  ], x, y, false, 'seeThruMenu');
}
