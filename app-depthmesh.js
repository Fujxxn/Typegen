/* Typegen app: a picture's depth made into a real 3D model (TGDepthMesh, depthmesh.js). Layer Style › Depth Map › 3D Model
   on a photo with a depth map: a displaced grid with the picture on it, its settings (Depth, Detail, Smooth, Drop far
   parts, Split at depth jumps, only the masked part, Back: open, mirrored = a full object, flat) shown live in a preview that a drag turns; then
   Put in a new 3D frame (beside the picture, the model standing, seen through the frame's camera), or export it as .glb
   (with the picture as its texture), .obj (with UVs) or .stl (closed for printing: lying front up, 100 mm tall).
   Inside a 3D frame Shift A › Depth Model adds one from any picture layer (a frame plugin, F3D_PLUGINS). The model is an
   ordinary mesh object with UVs and o.image (as Image as Plane's, app-frame3d-planes.js): saved, drawn and exported as
   those are. Settings are kept per picture file for the session. Shares one scope with the other app files. */
'use strict';

/* ---------------- the model of a picture ---------------- */
const DMESH = new Map();                 // media id -> settings (TGDepthMesh.clean) and the preview's turn
const DMESH_MAX_RES = 384;               // grid cells along the long side at most (a solid stays under a frame's 300 000 points)
// (a cut-out, see-through or masked, starts as a full object: its front mirrored at the back)
const dmCut = l => { const m = MEDIA.get(l.media.id); return dmHasMask(l) || !!(m && m.status === 'ready' && dmPicAlpha(l.media.id, 128, 128)); };
const dmSet = l => DMESH.get(l.media.id) || (DMESH.set(l.media.id, { ...TGDepthMesh.clean({ back: dmCut(l) ? 'mirror' : 'open', smooth: dmCut(l) ? 2 : 1 }), spin: 0.5 }), DMESH.get(l.media.id));
const dmHasMask = l => !!(l.mask && l.mask.parts && l.mask.parts.length);
const dmKept = new Map();                // media id -> { key, mesh }
const dmAlphaKept = new Map();           // media id + size -> the picture's own see-through as a 0..1 mask, or false (none)

// the picture's own see-through parts (a cut-out PNG) at the depth map's size; false when it has none
function dmPicAlpha(id, w, h) {
  const key = id + ':' + w + 'x' + h, k = dmAlphaKept.get(key);
  if (k !== undefined) return k;
  const m = MEDIA.get(id), c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m.img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, a = new Float32Array(w * h);
  let any = false;
  for (let i = 0; i < a.length; i++) { a[i] = px[i * 4 + 3] / 255; if (px[i * 4 + 3] < 128) any = true; }
  const out = any ? { w, h, data: a } : false;
  dmAlphaKept.set(key, out);
  return out;
}
// what the model is cut to: the layer's mask (Layer Style › Picture › Mask) times the picture's own see-through
const dmMaskKept = new Map();
function dmMask(l, f) {
  const key = JSON.stringify([maskVer, l.mask || null, f.w, f.h]), kept = dmMaskKept.get(l.media.id);
  if (kept && kept.key === key) return kept.mask;
  const mask = dmMaskMake(l, f);
  dmMaskKept.set(l.media.id, { key, mask });
  return mask;
}
function dmMaskMake(l, f) {
  const pic = dmPicAlpha(l.media.id, f.w, f.h), mk = dmHasMask(l) ? maskAlpha(l) : false;
  if (!mk) return pic || null;
  const k = mk.w / f.w, out = new Float32Array(f.w * f.h);
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const v = mk.data[Math.min(mk.h - 1, Math.floor(y * k)) * mk.w + Math.min(mk.w - 1, Math.floor(x * k))] / 255;
    out[y * f.w + x] = pic ? Math.min(v, pic.data[y * f.w + x]) : v;
  }
  return { w: f.w, h: f.h, data: out };
}
// the model of a picture layer with its settings now, or null (no map yet, or nothing left after the cuts)
function dmBuild(l, over) {
  if (!depthReady(l)) return null;
  const id = l.media.id, f = depthFull(id), m = MEDIA.get(id);
  if (!f || !m) return null;
  const s = { ...dmSet(l), ...(over || {}) }, key = JSON.stringify([s, maskVer, l.mask || null, f.w, f.h]), kept = dmKept.get(id);
  if (kept && kept.key === key) return kept.mesh;
  const pw = m.img.naturalWidth || m.pw, ph = m.img.naturalHeight || m.ph;
  const mesh = TGDepthMesh.build(f, { ...s, res: Math.min(s.res, DMESH_MAX_RES), aspect: pw / ph,  mask: s.useMask ? dmMask(l, f) : null });
  dmKept.set(id, { key, mesh });
  return mesh;
}
const dmQ = (spin = 0) => { const M = TGCam3D.math; return M.qUnit(M.qMul(M.qAxis([0, 0, 1], spin), M.qAxis([1, 0, 0], Math.PI / 2))); };      // (standing up, facing -Y: Blender's front view; then turned about Z)
const dmName = l => (String(l.name || 'Picture').replace(/\.[^.]+$/, '').slice(0, 50) || 'Picture') + ' 3D';
// the model as a 3D frame object: a mesh with UVs and the picture (drawn as Image as Plane's are), smooth shaded
function dmObject(l, mesh, at, spin, texId) {
  return { id: f3dId(), type: 'mesh', name: dmName(l), pos: (at || [0, 0, 0]).slice(), rot: dmQ(spin), scale: [1, 1, 1], color: '#ffffff', rough: 0.8, smooth: true,
    image: { id: texId || dmPreviewId(l), name: String(l.name || '').slice(0, 60) }, mesh: { pos: Array.from(mesh.pos, v => +v.toFixed(4)), idx: Array.from(mesh.idx), uv: Array.from(mesh.uv, v => +v.toFixed(4)) } };      // (a ten-thousandth of the height: enough, and a lighter project)
}
// a camera that frames the standing model from the front, a little above, whichever way it is turned
function dmCamera(w, h, mesh) {
  const cam = TGCam3D.create({ w, h }), P = mesh.pos;
  let x = 0, y = 0;
  for (let i = 0; i < P.length; i += 3) { x = Math.max(x, Math.hypot(P[i], P[i + 2])); y = Math.max(y, Math.abs(P[i + 1])); }
  cam.rot = TGCam3D.math.qAxis([1, 0, 0], 0.14 - Math.PI / 2);
  TGCam3D.frameBox(cam, [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]);
  TGCam3D.stopAnim(cam, true);
  // (frameBox fits a 1 m cube into the view's shorter side with its margin; here the width fits the width, the height the height)
  cam.dist = cam.dist / cam.set.frameMargin * Math.max(2 * x / w, 2 * y / h) * Math.min(w, h) * 1.12 + x * 0.5;
  return { target: cam.target.slice(), rot: cam.rot.slice(), dist: cam.dist, ortho: false, lens: cam.lens };
}

/* ----- endings: a new 3D frame, files ----- */
async function dmToFrame(l) {
  const mesh = dmBuild(l);
  if (!mesh) { toast('Nothing is left of the model: lower Drop far parts, or clear the mask'); return null; }
  const tex = await dmStoredId(l);
  if (fxWin) closeFx(true);
  checkpoint();
  const gap = 24 / view.z, box = { x: l.x + l.w + gap, y: l.y, w: l.w, h: l.h };
  const o = dmObject(l, mesh, [0, 0, 0], 0.45, tex);
  const F = { id: layerId('F'), kind: 'frame3d', name: dmName(l), visible: true, locked: false, opacity: 1, ...box,
    scene: { objects: [o], camera: dmCamera(Math.max(1, box.w * view.z), Math.max(1, box.h * view.z), mesh), inCam: true, camLock: true, background: null } };
  insertLayer(F);
  setTool('move');
  selectLayer(F.id);
  if ((F.x + F.w) * view.z + view.x > cw) { view.x = cw / 2 - (F.x + F.w / 2) * view.z; view.user = true; }      // (off to the side: the view goes there)
  renderLayers(); scheduleSave(); draw();
  announce('3D model made: double-click the frame to work inside it');
  return F;
}
// The picture a closed or cut model wears: opaque, its cut-out's own colours running on past the outline (a little in from it, so a
// light fringe in the picture's edge is left out), at most 2048 px. A whole picture is used as it is.
const dmTexKept = new Map();
function dmTexCanvas(l) {
  const key = JSON.stringify([maskVer, dmSet(l).useMask && l.mask || null]), kept = dmTexKept.get(l.media.id);
  if (kept && kept.key === key) return kept.canvas;
  const m = MEDIA.get(l.media.id), pw = m.img.naturalWidth || m.pw, ph = m.img.naturalHeight || m.ph, k = Math.min(1, 2048 / Math.max(pw, ph));
  const W = Math.max(1, Math.round(pw * k)), H = Math.max(1, Math.round(ph * k));
  const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const c = make(), g = c.getContext('2d'), cut = dmCut(l);
  if (!cut) { g.fillStyle = '#808080'; g.fillRect(0, 0, W, H); g.drawImage(m.img, 0, 0, W, H); dmTexKept.set(l.media.id, { key, canvas: c }); return c; }
  const src = make(), s = src.getContext('2d');
  s.drawImage(m.img, 0, 0, W, H);
  const mk = dmSet(l).useMask && dmHasMask(l) ? maskAlpha(l) : false;
  if (mk) {                                // (the layer's mask cuts it too)
    const a = document.createElement('canvas'); a.width = mk.w; a.height = mk.h;
    const ag = a.getContext('2d'), id = ag.createImageData(mk.w, mk.h);
    for (let i = 0; i < mk.data.length; i++) id.data[i * 4 + 3] = mk.data[i];
    ag.putImageData(id, 0, 0);
    s.globalCompositeOperation = 'destination-in'; s.drawImage(a, 0, 0, W, H); s.globalCompositeOperation = 'source-over';
  }
  const inner = make(), n = inner.getContext('2d'), e = Math.max(2, H * 0.005);
  n.drawImage(src, 0, 0);
  n.globalCompositeOperation = 'destination-in';
  for (let q = 0; q < 8; q++) n.drawImage(src, Math.cos(q * Math.PI / 4) * e, Math.sin(q * Math.PI / 4) * e);
  // farther out first: small copies blown up (their colours reach far), then rings, then the picture itself
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  for (let f = 64; f >= 4; f /= 2) {
    const t = document.createElement('canvas'); t.width = Math.max(1, Math.round(W / f)); t.height = Math.max(1, Math.round(H / f));
    const tg = t.getContext('2d'); tg.imageSmoothingQuality = 'high'; tg.drawImage(inner, 0, 0, t.width, t.height);
    for (let q = 0; q < 6; q++) g.drawImage(t, 0, 0, W, H);      // (again and again: a thin cover adds up)
  }
  for (const r of [6, 4, 2]) for (let q = 0; q < 12; q++) g.drawImage(inner, Math.cos(q * Math.PI / 6) * r * e / 2, Math.sin(q * Math.PI / 6) * r * e / 2);
  g.drawImage(inner, 0, 0);
  dmTexKept.set(l.media.id, { key, canvas: c });
  return c;
}
async function dmTexture(l) {
  const blob = await new Promise(r => dmTexCanvas(l).toBlob(r, 'image/jpeg', 0.92));
  return new Uint8Array(await blob.arrayBuffer());
}
// the picture file a model's object names: the layer's own, or (a cut-out) its texture: kept in the media store once made, as a
// picture put in a frame is; only in memory for the preview
const dmOwnTex = l => dmCut(l);
function dmPreviewId(l) {
  if (!dmOwnTex(l)) return l.media.id;
  const id = 'dmtex-' + l.media.id, c = dmTexCanvas(l), e = MEDIA.get(id);
  if (!e || e.img !== c) MEDIA.set(id, { status: 'ready', img: c, pw: c.width, ph: c.height });
  return id;
}
const dmStored = new Map();                // media id -> { canvas, id }: the same texture is stored once
async function dmStoredId(l) {
  if (!dmOwnTex(l)) return l.media.id;
  const c = dmTexCanvas(l), was = dmStored.get(l.media.id);
  if (was && was.canvas === c && MEDIA.get(was.id)) return was.id;
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92)), p = await f3dStorePicture(new File([blob], dmName(l) + '.jpg', { type: 'image/jpeg' }));
  if (!p) return l.media.id;
  dmStored.set(l.media.id, { canvas: c, id: p.id });
  return p.id;
}
const dmFile = l => (String(l.name || 'picture').replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'picture') + '-3d';
async function dmExport(l, kind) {
  const mesh = dmBuild(l);
  if (!mesh) { toast('Nothing is left of the model: lower Drop far parts, or clear the mask'); return null; }
  const name = dmFile(l), s = dmSet(l);
  if (kind === 'glb') {
    const o = { type: 'mesh', name: dmName(l), pos: [0, 0, 0], rot: dmQ(0), scale: [1, 1, 1], color: '#ffffff', rough: 0.8, metal: 0, mesh };
    const bytes = await dmTexture(l);
    const buf = TGModelIO.writeGLB([o], x => TGGL3D.geometry({ type: 'mesh', mesh: x.mesh }), { generator: 'Typegen', sceneName: dmName(l), textureOf: () => ({ bytes, mime: 'image/jpeg', doubleSided: s.back === 'open' }) });
    download(buf, name + '.glb', 'model/gltf-binary');
    return buf;
  }
  if (kind === 'obj') { const t = TGDepthMesh.toOBJ(mesh, { name: dmName(l).replace(/\s+/g, '_'), upright: true }); download(t, name + '.obj', 'text/plain'); return t; }
  if (kind === 'stl') {
    if (s.back === 'open') toast('Tip: set Back to Flat or Mirrored for a closed model a printer can use', 4000);
    const b = TGDepthMesh.toSTL(mesh, { scale: 100 }); download(b, name + '.stl', 'model/stl'); return b;
  }
  return null;
}

/* ----- the Layer Style pane ----- */
function dmPreview(l) {
  const wrap = fxEl('div', { className: 'dm-preview' }), cv = fxEl('canvas', { title: 'Drag to turn the model' });
  wrap.append(cv);
  let raf = 0, shape = null, shown = null;      // (the object drawn, made again only when the model changes: a turn is free)
  const paint = () => {
    raf = 0;
    const W = Math.max(120, Math.round(wrap.clientWidth || 260)), H = Math.round(Math.min(W * 0.5, 210)), d = window.devicePixelRatio || 1;
    cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    const g = cv.getContext('2d'), mesh = dmBuild(l);
    g.fillStyle = '#1e1e1e'; g.fillRect(0, 0, cv.width, cv.height);
    if (!mesh) { g.fillStyle = '#aaa'; g.font = 12 * d + 'px Inter, system-ui, sans-serif'; g.fillText('Nothing is left of the model', 10 * d, 20 * d); return; }
    if (shape !== mesh) { shape = mesh; shown = dmObject(l, mesh); } else shown.image.id = dmPreviewId(l);
    const o = { ...shown, rot: dmQ(dmSet(l).spin) }, sc = { objects: [o], background: '#1e1e1e' };
    const out = TGGL3D.render(sc, dmCamera(cv.width, cv.height, mesh), cv.width, cv.height, { scale: d });
    if (out) g.drawImage(out, 0, 0);
    else { g.fillStyle = '#aaa'; g.fillText('3D needs WebGL 2', 10 * d, 20 * d); }
  };
  const soon = () => { if (!raf) raf = requestAnimationFrame(paint); };
  let from = null;
  cv.addEventListener('pointerdown', e => { from = { x: e.clientX, spin: dmSet(l).spin }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (!from) return; dmSet(l).spin = from.spin + (e.clientX - from.x) * 0.012; soon(); });
  cv.addEventListener('pointerup', () => { from = null; });
  wrap.soon = soon;
  requestAnimationFrame(soon);
  return wrap;
}
function fxDmeshPane(pane, l, sh) {
  pane.append(fxEl('h4', { textContent: '3D Model' }));
  if (!depthReady(l)) {                    // (the model is the depth: worked out first, once; a failure or a cancel waits for the button)
    const e = DEPTH.get(l.media.id), id = l.media.id, tried = fxWin.tried || (fxWin.tried = new Map());
    const go = inRender => { tried.set(id, 'on'); detectDepth(l).finally(() => { tried.set(id, 'done'); if (fxWin && fxWin.shown && fxWin.shown.key === 'dmesh') fxRender(); }); if (!inRender) fxRender(); };
    const again = () => setTimeout(() => { if (fxWin && fxWin.shown === sh) fxRender(); }, 250);
    if (!(e && e.status === 'busy') && !tried.has(id)) go(true);
    if ((e && e.status === 'busy') || tried.get(id) === 'on') {
      pane.append(dfNote('Finding what is near and far first… ' + Math.round((e && e.p || 0) * 100) + '%'), dfBtn('Cancel detection', () => depthCancel(l)));
      again();
    } else pane.append(dfNote(e && e.error ? 'Depth detection failed: ' + e.error : 'Find what is near and far in the photo' + (e && e.stopped ? ' (cancelled)' : '') + '.'),
      dfBtn(e && e.error ? 'Try again' : 'Find depth', () => go()));
    return;
  }
  const s = dmSet(l), pv = dmPreview(l), stats = dfNote('');
  const upd = () => { const m = dmBuild(l); stats.textContent = m ? (m.pos.length / 3).toLocaleString() + ' points, ' + (m.idx.length / 3).toLocaleString() + ' triangles' : 'Nothing is left of the model'; pv.soon(); };
  const sl = (title, k, min, max, toV, fromV, fmt) => pSlider('', title, min, max, 1, () => toV(s[k]), v => { s[k] = fromV(v); upd(); }, fmt);
  const pct = v => v + '%', same = v => v;
  pane.append(dfNote('The photo as a 3D model: nearer parts stand out. Drag the preview to turn it.'), pv,
    pSelect('', 'Back', [['open', 'Open (front only)'], ['mirror', 'Mirrored (full object)'], ['flat', 'Flat (for printing)']], () => s.back, v => { s.back = v; fxRender(); }),
    sl('Depth', 'strength', 0, 150, v => Math.round(v * 100), v => v / 100, pct),
    sl('Detail', 'res', 32, DMESH_MAX_RES, same, same, v => v + ' cells'),
    sl('Smooth', 'smooth', 0, 8, same, same, String),
    sl('Drop far parts', 'cut', 0, 100, v => Math.round(v * 100), v => v / 100, v => v ? v + '%' : 'off'),
    ...(s.back !== 'open' ? [] : [sl('Split at depth jumps', 'tear', 0, 100, v => Math.round(v * 100), v => v / 100, v => v ? v + '%' : 'off')]));      // (a closed model is never split)
  if (dmHasMask(l)) pane.append(dfCheck('Only the masked part', () => s.useMask, v => { s.useMask = v; }, 'Mask'));
  if (s.back === 'flat') pane.append(sl('Back thickness', 'base', 1, 50, v => Math.round(v * 100), v => v / 100, pct));
  if (s.back === 'mirror') pane.append(sl('Thickness', 'body', 5, 200, v => Math.round(v * 100), v => v / 100, pct), sl('Round edge', 'rim', 1, 40, v => Math.round(v * 100), v => v / 100, pct));
  pane.append(stats,
    pRow('', '3D frame', dfBtn('Put in a new 3D frame', () => dmToFrame(l), 'A 3D frame beside the picture with the model in it: turn it, light it, add more')),
    pRow('', 'Export', fxEl('span', { className: 'dm-exports' },
      dfBtn('.glb', () => dmExport(l, 'glb'), 'glTF binary with the picture on it: Blender, Windows 3D Viewer, the web'),
      dfBtn('.obj', () => dmExport(l, 'obj'), 'Wavefront OBJ with UVs (shape only)'),
      dfBtn('.stl', () => dmExport(l, 'stl'), 'STL for 3D printing, 100 mm tall, lying front up (Back: Flat or Mirrored)'))));
  upd();
}

/* ----- inside a 3D frame: Shift A › Depth Model ----- */
async function dmAddToFrame(id) {
  const l = layerById(id), L = f3dLayer();
  if (!l || !L) return;
  await depthOf(l.media.id);
  if (!depthReady(l)) { toast('“' + l.name + '” has no depth yet: Layer Style › Depth Map › 3D Model finds it'); return; }
  const mesh = dmBuild(l);
  if (!mesh) { toast('Nothing is left of the model: lower Drop far parts in its 3D Model settings'); return; }
  const tex = await dmStoredId(l);
  if (f3dLayer() !== L) return;
  checkpoint();
  const o = dmObject(l, mesh, f3dCursor(), 0, tex);
  L.scene.objects.push(o);
  for (const pl of F3D_PLUGINS) if (pl.added) pl.added(o);
  F3D.sel = new Set([o.id]); F3D.active = o.id;
  f3dChanged(); f3dSideSync();
}
F3D_PLUGINS.push({
  add(x, y) {
    const pics = font.design.layers.filter(depthIsPic);
    if (!pics.length) return [];
    return [{ label: 'Depth Model', more: true, run: () => openPop(pics.slice().reverse().map(l => ({ label: l.name, run: () => dmAddToFrame(l.id) })), x, y) }];
  },
});
