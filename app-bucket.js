/* Typegen app: the Paint bucket (G, design mode), as Photoshop's. What a press fills:
   - a picture's pixels: every pixel like the one pressed, kept as a new picture file (one undo step);
   - a drawing, text or shape: its colour (it stays editable), as a Photoshop shape layer takes a fill;
   - an area with nothing in it, closed by what is seen: a new drawing layer in the bucket's colour, its shape traced from
     the area, slipped under the lines round it; an artboard's edge closes an area; an open one: the canvas background;
   - a 3D frame: the object pressed takes the colour, empty space is the frame's background (inside it too);
   - a video, a wildstyle piece, a warped picture: asks to rasterize it first (rasterAsk, app-raster.js).
   Inside a pixel selection (app-select.js) only what is selected is filled. Alt + press takes the colour under the pointer. Options bar: colour, mode, opacity, tolerance, anti-alias, contiguous,
   all layers (a picture's fill is worked out on everything seen). The Colours window sets the bucket's colour while it is
   in hand. Pixel maths: bucket.js (TGBucket).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Checks: node --test _test/bucket.test.js, node _test/regress/ui.js bucket */
'use strict';

/* ---------------- the settings, and their bar ---------------- */
const BUCKET_KEY = 'typegen.bucket.v1';
const BUCKET = { color: '#e01e5a', tol: 32, opacity: 1, mode: 'source-over', aa: true, contiguous: true, all: false };
try { const s = JSON.parse(localStorage.getItem(BUCKET_KEY)) || {}; for (const k in BUCKET) if (typeof s[k] === typeof BUCKET[k]) BUCKET[k] = s[k]; } catch (e) { /* storage off, or not ours */ }
if (!isHex(BUCKET.color)) BUCKET.color = '#e01e5a';
if (!BLEND_IDS.includes(BUCKET.mode)) BUCKET.mode = 'source-over';
BUCKET.tol = clamp(Math.round(BUCKET.tol), 0, 255); BUCKET.opacity = clamp(BUCKET.opacity, 0.01, 1);
function bucketSet(o) { Object.assign(BUCKET, o); try { localStorage.setItem(BUCKET_KEY, JSON.stringify(BUCKET)); } catch (e) { /* storage off */ } syncBucketBar(); }
const bucketBar = document.createElement('div');
bucketBar.id = 'bucketBar'; bucketBar.hidden = true;
$('#optBar').append(bucketBar);
const BK_ICONS = {
  aa: '<path d="M2.5 13.5V9.8h3.7V6.2h3.6V2.5h3.7"/><path d="M2.5 9.8l11-7.3" stroke-dasharray="1.4 1.4"/>',
  contiguous: '<path d="M3 3h6v4h4v6H7V9H3z"/>',
  all: '<path d="M8 2l6 3-6 3-6-3z"/><path d="M2 8l6 3 6-3M2 11l6 3 6-3"/>',
};
let bucketWas = false;
function syncBucketBar() {
  const on = designing() && tool === 'bucket';
  bucketBar.hidden = !on;
  if (on !== bucketWas) { bucketWas = on; if (typeof renderColours === 'function') renderColours(); }      // (the Colours window shows the bucket's colour while it is in hand)
  if (!on || (bucketBar.contains(document.activeElement) && document.activeElement.matches('input, select'))) { const c = bucketBar.querySelector('input[type=color]'); if (on && c && c !== document.activeElement) c.value = BUCKET.color; return; }
  const num = (label, title, get, set, min, max) => {
    const input = mk('input', { type: 'number', step: 1, min, max, value: get(), title });
    input.setAttribute('aria-label', title);
    input.addEventListener('change', () => { const v = Math.round(input.valueAsNumber); if (Number.isFinite(v)) set(clamp(v, min, max)); input.value = get(); });
    input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') input.blur(); });
    return mk('label', { className: 'tb-num', title }, mk('span', { textContent: label }), input);
  };
  const tog = (k, title) => { const b = mk('button', { className: 'ly-tog' + (BUCKET[k] ? ' on' : ''), type: 'button', title, innerHTML: `<svg viewBox="0 0 16 16">${BK_ICONS[k]}</svg>`, onclick: () => bucketSet({ [k]: !BUCKET[k] }) }); b.setAttribute('aria-label', title); b.setAttribute('aria-pressed', BUCKET[k] ? 'true' : 'false'); return b; };
  const col = mk('input', { type: 'color', value: BUCKET.color, title: 'Fill colour (Alt + click on the canvas takes one)' });
  col.setAttribute('aria-label', 'Fill colour');
  col.addEventListener('input', () => bucketSet({ color: col.value }));
  col.addEventListener('change', () => { useRecent(col.value); if (typeof renderColours === 'function') renderColours(); });
  const mode = mk('select', { title: 'Mode' }, ...BLENDS.map(o => (o ? mk('option', { value: o[0], textContent: o[1] }) : mk('hr', {}))));
  mode.value = BUCKET.mode; mode.setAttribute('aria-label', 'Mode');
  mode.addEventListener('change', () => bucketSet({ mode: mode.value }));
  bucketBar.replaceChildren(col, mode,
    num('◐', 'Opacity (%)', () => Math.round(BUCKET.opacity * 100), v => bucketSet({ opacity: v / 100 }), 1, 100),
    num('±', 'Tolerance: how far a colour may be from the one pressed (0-255)', () => BUCKET.tol, v => bucketSet({ tol: v }), 0, 255),
    tog('aa', 'Anti-alias: smooth edges'), tog('contiguous', 'Contiguous: only pixels joined to the one pressed'), tog('all', 'All layers: a picture is filled by what is seen, not by its own pixels alone'));
}

/* ---------------- what is seen, as pixels ---------------- */
// the part R of the canvas (units) as it shows: { d: its pixels, w, h, ppu }. board: that artboard alone, on its white sheet
function bucketSeen(R, ppu, board) {
  const c = rtCanvas(Math.ceil((R[2] - R[0]) * ppu), Math.ceil((R[3] - R[1]) * ppu)), g = rtCtx(c), bg = font.design.bg;
  if (board) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); }
  else if (bg !== 'transparent') { g.fillStyle = bg || '#ffffff'; g.fillRect(0, 0, c.width, c.height); }
  g.setTransform(ppu, 0, 0, ppu, -R[0] * ppu, -R[1] * ppu);
  if (!board) for (const b of font.design.boards || []) { g.fillStyle = '#ffffff'; g.fillRect(b.x, b.y, b.w, b.h); }
  drawDesignLayers(g, true, board ? board.id : undefined);
  return { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height, ppu };
}
function bucketPick(p) {
  const ppu = Math.max(view.z, 8), r = 0.5 / ppu, b = boardAt(p), s = bucketSeen([p.x - r, p.y - r, p.x + r, p.y + r], ppu, b);
  if (s.d[3] < 8) return toast('Nothing to take a colour from there');
  const hex = rgbToHex(s.d[0], s.d[1], s.d[2]);
  bucketSet({ color: hex }); useRecent(hex); renderColours();
  toast('Colour ' + hex);
}

/* ---------------- the press ---------------- */
let bucketJob = Promise.resolve(), bucketJobs = 0;      // (a picture is kept in the background: the next press waits its turn)
function bucketDown(e) {
  if (tool !== 'bucket' || !designing() || e.button !== 0 || spaceDown || zoomKey) return false;
  if (bucketInFrame(e)) return true;      // (working inside a 3D frame: the press is on its view, not on the canvas)
  if (e.target !== cv) return false;
  if (RT || (typeof ERASE !== 'undefined' && ERASE) || (typeof SEL !== 'undefined' && SEL) || (typeof LM !== 'undefined' && LM)) return false;
  const p = gpos(e);
  if (e.altKey) { bucketPick(p); return true; }
  const at = { clientX: e.clientX, clientY: e.clientY };
  if (bucketJobs) { bucketJob = bucketJob.then(() => bucketAt(p, at)); return true; }
  bucketAt(p, at);
  return true;
}
function bucketAt(p, at) {
  const top = pickStack(p)[0], cur = selMedia(), frame = bucketFrameAt(p, top);
  if (frame) return bucketFrame(frame, bucketFrameRay(frame, p));
  const hit = top && pickHits(top, p) ? top : top && typeof lmodMaps === 'function' && lmodMaps(top).length > 1 ? top : null;      // (not the empty room between a text's letters)
  const l = hit && !hit.locked ? hit : !hit && cur && cur.kind === 'media' && cur.visible && !cur.locked && inOutline(cur, p.x, p.y) ? cur : null;
  if (!l) return bucketArea(p, hit);
  if (kindHook(l, 'fill')) return bucketColour(l);
  const still = l.kind === 'media' && MEDIA.get(l.media.id)?.type === 'image' && !warpOf(l) && !meshOf(l);
  if (!still) { rasterAsk(l, 'The Paint bucket').then(nl => { if (nl) bucketPicture(nl, at); }); return; }
  return bucketPicture(l, at);
}
/* ----- 3D frames: an object's colour, the frame's background ----- */
// the top frame the press is in, unless another layer is painted over it there
function bucketFrameAt(p, top) {
  const ls = font.design.layers, l = ls.filter(x => x.kind === 'frame3d' && x.visible && !x.locked && inOutline(x, p.x, p.y)).pop();
  return l && (!top || top === l || ls.indexOf(top) < ls.indexOf(l)) ? l : null;
}
// the ray into the frame's scene at canvas point p, as the frame shows it
function bucketFrameRay(l, p) {
  const q = tfBack(l, p.x, p.y), u = (q[0] - l.x) / l.w, v = (q[1] - l.y) / l.h;
  return TGCam3D.rayAt(TGCam3D.create({ ...(f3dPlug('camera', l) || l.scene.camera), w: l.w * Z100, h: l.h * Z100, set: {} }), (l.flipX ? 1 - u : u) * l.w * Z100, (l.flipY ? 1 - v : v) * l.h * Z100);
}
function bucketFrame(l, ray) {
  const id = TGGL3D.pick(l.scene, ray), o = id && l.scene.objects.find(x => x.id === id);
  if (o && o.image) return toast(`“${o.name}” wears a picture: remove it in Properties to give it a colour`);
  if (!o && l.scene.match) return toast('This frame looks through to its picture: press an object, or the picture itself');      // (Photo match)
  const was = (o ? o.color : l.scene.background) || '', hex = BUCKET.opacity < 1 && isHex(was) ? rgbToHex(...hexToRgb(was).map((v, i) => Math.round(v + (hexToRgb(BUCKET.color)[i] - v) * BUCKET.opacity))) : BUCKET.color;
  if (was === hex) return;
  checkpoint();
  if (o) o.color = hex; else l.scene.background = hex;
  if (F3D && F3D.id === l.id) f3dChanged(false);
  useRecent(BUCKET.color); draw(); renderLayers(); renderColours(); scheduleSave();
}
// a press on the open frame's own view (f3dEnter): its camera says what is under it
function bucketInFrame(e) {
  if (!F3D || F3D.id === M3D_ID || F3D.modal || e.altKey || !(e.target === F3D.el || (F3D.el.contains(e.target) && e.target.tagName === 'CANVAS'))) return false;
  const l = layerById(F3D.id), r = F3D.el.getBoundingClientRect();
  if (!l || l.kind !== 'frame3d') return false;
  if (l.locked) { toast(`“${l.name}” is locked`); return true; }
  bucketFrame(l, TGCam3D.rayAt(F3D.cam, e.clientX - r.left, e.clientY - r.top));
  return true;
}
// a drawing, text or shape: its colour (its Colour Overlay's, when one covers it)
function bucketColour(l) {
  const mix = was => { const a = hexToRgb(isHex(was) ? was : '#111111'), b = hexToRgb(BUCKET.color); return rgbToHex(...a.map((v, i) => Math.round(v + (b[i] - v) * BUCKET.opacity))); };
  const over = l.fx && ['layer', 'element'].flatMap(k => l.fx[k] || []).filter(s => s.type === 'colorOverlay' && s.on !== false).pop();
  const was = over ? over.color : l.color || '#111111', hex = mix(was);
  if (was === hex && (over || !l.paint)) return;
  checkpoint();
  if (over) over.color = hex; else { l.color = hex; if (l.paint) delete l.paint; }
  fxRev++;
  useRecent(BUCKET.color); draw(); renderLayers(); renderColours(); scheduleSave();
}

/* ----- a picture's pixels ----- */
function bucketPicture(l, at) {
  const job = async () => {
    bucketJobs++;
    const cur0 = cv.style.cursor; cv.style.cursor = 'progress';
    try { await bucketPictureRun(l, at); } catch (e) { toast('Could not fill it: ' + (e && e.message || e)); } finally { bucketJobs--; if (cv.style.cursor === 'progress') cv.style.cursor = cur0; }
  };
  return (bucketJob = bucketJob.then(job));
}
async function bucketPictureRun(l, at) {
  if (!font.design.layers.includes(l)) return;
  const P = rtPicture(l);
  if (!P) return;
  const { W, H } = P, q = rtPx({ layer: l, W, H }, at), X = Math.floor(q.X), Y = Math.floor(q.Y);
  if (X < 0 || Y < 0 || X >= W || Y >= H) return;
  const c = rtCanvas(W, H), g = rtCtx(c);
  g.drawImage(P.img, 0, 0, W, H);
  const own = g.getImageData(0, 0, W, H), a0 = typeof alphaLocked === 'function' && alphaLocked(l) ? own.data.slice() : null;      // (its transparent pixels locked: app-alphalock.js)
  // the canvas's units -> the picture's own pixels
  const sel = typeof pselNow === 'function' ? pselNow() : null;
  let M = null, ref = own.data;
  if (BUCKET.all || sel) {
    const F = picFrame(l), toW = (x, y) => [(x - view.x) / view.z, (y - view.y) / view.z], o = toW(...F.o), ex = F.ex.map(v => v / view.z / W), ey = F.ey.map(v => v / view.z / H), det = ex[0] * ey[1] - ex[1] * ey[0];
    if (Math.abs(det) < 1e-12) return;
    M = [ey[1] / det, -ex[1] / det, -ey[0] / det, ex[0] / det, (ey[0] * o[1] - ey[1] * o[0]) / det, (ex[1] * o[0] - ex[0] * o[1]) / det];
  }
  if (BUCKET.all) {                      // everything seen
    const s = rtCanvas(W, H), sg = rtCtx(s), b = boardOf(l), bg = font.design.bg;
    if (b || bg !== 'transparent') { sg.fillStyle = b ? '#ffffff' : bg || '#ffffff'; sg.fillRect(0, 0, W, H); }
    sg.setTransform(...M);
    drawDesignLayers(sg, true);
    ref = sg.getImageData(0, 0, W, H).data;
  }
  const r = TGBucket.flood(ref, W, H, X, Y, { tol: BUCKET.tol, contiguous: BUCKET.contiguous });
  if (!r || !r.n) return;
  const cov = TGBucket.cover(ref, r, BUCKET.aa), rgb = hexToRgb(BUCKET.color);
  if (sel) {                             // only inside the selection (app-select.js)
    const a = bucketSel(sel, W, H, M);
    for (let p = 0; p < cov.length; p++) cov[p] = Math.round(cov[p] * a[p * 4 + 3] / 255);
  }
  if (BUCKET.mode === 'source-over' && BUCKET.opacity >= 1) {
    const i = (Y * W + X) * 4, a = own.data[i + 3] / 255, seed = [own.data[i] * a, own.data[i + 1] * a, own.data[i + 2] * a, own.data[i + 3]];
    TGBucket.paint(own.data, cov, seed, rgb);
    g.putImageData(own, 0, 0);
  } else {                               // a mode or an opacity: the colour laid over the picture
    const t = rtCanvas(W, H), tg = rtCtx(t), im = tg.createImageData(W, H);
    for (let p = 0, i = 0; p < cov.length; p++, i += 4) if (cov[p]) { im.data[i] = rgb[0]; im.data[i + 1] = rgb[1]; im.data[i + 2] = rgb[2]; im.data[i + 3] = cov[p]; }
    tg.putImageData(im, 0, 0);
    if (TGBlend.isOwn(BUCKET.mode)) {      // (not a canvas's own: blend.js)
      for (let i = 3; i < im.data.length; i += 4) im.data[i] = Math.round(im.data[i] * BUCKET.opacity);
      TGBlend.top(im.data, g.getImageData(0, 0, W, H).data, W, H, BUCKET.mode);
      tg.putImageData(im, 0, 0);
    } else { g.globalCompositeOperation = BUCKET.mode; g.globalAlpha = BUCKET.opacity; }
    g.drawImage(t, 0, 0);
  }
  if (a0) alphaKeep(g, W, H, a0);
  if (await picKeep(l, c, 'filled')) { useRecent(BUCKET.color); renderColours(); }
}

// a picture's new pixels (canvas c, its own size) kept as a new picture file, the layer switched to it in one undo step;
// its depth map and cutout still fit. false: undone or changed meanwhile
async function picKeep(l, c, suffix) {
  const blob = await new Promise(res => c.toBlob(res, 'image/png'));
  if (!blob) throw new Error('the picture blocks reading it');
  const was = l.media.id, id = layerId('m'), name = (l.media.name.replace(/\.[^.]+$/, '').replace(/ (retouched|cropped|scaled|erased|filled|gradient)$/, '') + ' ' + suffix).slice(0, 34) + '.png';
  const e = await decodeMedia(blob, 'image', name);
  Object.assign(e, { status: 'ready', blob });
  MEDIA.set(id, e);
  for (const k of ['depth:', 'cut:']) { const rec = await mediaGet(k + was).catch(() => null); if (rec && rec.data) await mediaPut(k + id, rec).catch(() => {}); }      // (before the layer asks for them)
  if (!font.design.layers.includes(l) || l.media.id !== was) { MEDIA.delete(id); return false; }      // (undone meanwhile)
  mediaPut(id, { blob, name, kind: 'image' }).catch(() => toast('Shown but not kept for next time: browser storage is full or turned off'));
  checkpoint();
  l.media = { ...l.media, id, name, pw: e.pw, ph: e.ph };
  delete l.seeThru;                      // (its sliders would work the picture out again from the unfilled one)
  maskVer++;
  selectLayer(l.id); propDone();
  return true;
}

// the selection's alpha on w x h pixels (RGBA), M: units -> pixels
function bucketSel(sel, w, h, M) {
  const c = rtCanvas(w, h), g = rtCtx(c);
  g.setTransform(...M);
  g.drawImage(sel.cv, sel.x, sel.y, sel.cv.width / sel.k, sel.cv.height / sel.k);
  return g.getImageData(0, 0, w, h).data;
}

/* ----- an area closed by what is seen ----- */
const BUCKET_PX = 6e6, BUCKET_UNDER = 1.5;      // the most pixels looked at; how far a fill slips under the lines round it (px)
// under: what lies there and cannot take a fill itself (a locked layer): the area goes above it
function bucketArea(p, under) {
  const b = boardAt(p), box = b ? [b.x, b.y, b.x + b.w, b.y + b.h] : designBox(), m = 1;
  const R = !box ? null : b ? box : [box[0] - m, box[1] - m, box[2] + m, box[3] + m];
  if (!R || p.x <= R[0] || p.y <= R[1] || p.x >= R[2] || p.y >= R[3]) return bucketCanvas();
  const w = R[2] - R[0], h = R[3] - R[1], ppu = Math.min(Z100 * 2, Math.sqrt(BUCKET_PX / (w * h)), 6000 / Math.max(w, h)), s = bucketSeen(R, ppu, b);
  const x = clamp(Math.floor((p.x - R[0]) * ppu), 0, s.w - 1), y = clamp(Math.floor((p.y - R[1]) * ppu), 0, s.h - 1);
  const r = TGBucket.flood(s.d, s.w, s.h, x, y, { tol: BUCKET.tol });
  if (!r || !r.n) return;
  const sel = typeof pselNow === 'function' ? pselNow() : null;
  if (sel) {                             // only inside the selection, which closes an open area too
    const a = bucketSel(sel, s.w, s.h, [ppu, 0, 0, ppu, -R[0] * ppu, -R[1] * ppu]);
    let n = 0;
    for (let q = 0; q < r.mask.length; q++) if (r.mask[q]) { if (a[q * 4 + 3] < 128) r.mask[q] = 0; else n++; }
    if (!n) return toast('The selection leaves that area out');
  } else if (!b && r.open) return bucketCanvas(true);
  // traced, with room round it so an edge of the sheet is an edge like any other
  const g = TGBucket.grow(r.mask, s.w, s.h, sel ? 0 : BUCKET_UNDER), pad = 2, pw = s.w + pad * 2, ph = s.h + pad * 2, alpha = new Uint8Array(pw * ph);
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) if (g[j * s.w + i]) alpha[(j + pad) * pw + i + pad] = 255;
  const paths = TGGrowth.outline(alpha, pw, ph, { x0: R[0] - pad / ppu, y0: R[1] - pad / ppu, ppu });
  if (!paths.length) return toast('That area is too small to fill');
  // under the lines that close it, above what it is drawn on
  const ls = font.design.layers, tops = [];
  for (const [i, j] of TGBucket.rim(r.mask, s.w, s.h, 14)) {
    const q = { x: R[0] + (i + 0.5) / ppu, y: R[1] + (j + 0.5) / ppu }, t = pickStack(q).find(l => !l.locked && l !== under);
    if (t) tops.push(ls.indexOf(t));
  }
  let k = Math.max(under ? ls.indexOf(under) + 1 : 0, tops.length ? Math.min(...tops) : ls.length);
  while (k > 0 && k < ls.length && ls[k].clip) k--;      // (never between a base and what is clipped to it)
  const put = newInkLayer(bucketName()), by = ls[k] || ls[k - 1];
  put.color = BUCKET.color; put.paths = paths;
  if (BUCKET.opacity < 1) put.opacity = BUCKET.opacity;
  if (BUCKET.mode !== 'source-over') put.blend = BUCKET.mode;
  if (b) put.board = b.id;
  if (by && by.group && (!by.board || by.board === put.board)) put.group = by.group;
  checkpoint();
  ls.splice(k, 0, put);
  if (typeof adoptLayers === 'function') adoptLayers();
  useRecent(BUCKET.color);
  renderLayers(); draw(); renderColours(); scheduleSave();
}
function bucketName() { const names = new Set(font.design.layers.map(l => l.name)); let n = 1; while (names.has('Fill ' + n)) n++; return 'Fill ' + n; }
function bucketCanvas(open) {
  const was = font.design.bg || '#ffffff';
  if (was === BUCKET.color) return;
  checkpoint();
  font.design.bg = BUCKET.color;
  useRecent(BUCKET.color); draw(); renderLayers(); renderColours(); scheduleSave();
  toast(open ? 'That area is open: the canvas background takes the colour' : 'Canvas background filled');
}
addEventListener('pointerdown', e => { if (bucketDown(e)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
