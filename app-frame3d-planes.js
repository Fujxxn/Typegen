/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): Images as Planes, as Blender's. Shift A > Image as Plane
   puts a picture layer of the design, or picture files, into the scene as a plane 1 m tall and as wide as the picture,
   at the 3D cursor, facing the view's main axis; several files sit side by side along +X, 0.1 apart. The object is a
   mesh with UVs and o.image = { id, name } (a picture file of the media store, app-media.js); gl3d.js draws it through
   the picture, see-through where the picture is, both sides; o.shadeless draws the picture's own colours, unlit.
   Project files carry the pictures of planes too. Shares one scope with the other app files. */

const F3D_PLANE_ROT = { '+Z': [0, 0, 0], '-Y': [90, 0, 0], '+Y': [90, 0, 180], '+X': [90, 0, 90], '-X': [90, 0, -90], '-Z': [0, 180, 0] };

function f3dPlaneAxis() {
  const b = TGGL3D.qApply(TGCam3D.math.qInv(F3D.cam.rot), [0, 0, 1]);
  const k = [0, 1, 2].reduce((m, i) => Math.abs(b[i]) > Math.abs(b[m]) ? i : m, 0);
  return (b[k] < 0 ? '-' : '+') + 'XYZ'[k];
}
function f3dPlaneMesh(pw, ph) {
  const w = (pw > 0 && ph > 0 ? pw / ph : 1) / 2;
  return { pos: [-w, -0.5, 0, w, -0.5, 0, -w, 0.5, 0, w, 0.5, 0], nrm: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], idx: [0, 1, 3, 0, 3, 2], uv: [0, 0, 1, 0, 0, 1, 1, 1] };
}
// pictures: [{ id, name, pw, ph }]
function f3dPlanesAdd(pics) {
  const L = f3dLayer();
  if (!L || !pics.length) return;
  checkpoint();
  const rot = f3dQuatXYZ(F3D_PLANE_ROT[f3dPlaneAxis()].map(d => d * Math.PI / 180)), c = f3dCursor(), along = TGGL3D.qApply(rot, [1, 0, 0]);
  let x = 0;
  const added = pics.map((p, i) => {
    const w = p.pw > 0 && p.ph > 0 ? p.pw / p.ph : 1;
    if (i) x += w / 2;
    const o = { id: f3dId(), type: 'mesh', name: String(p.name || 'Image').replace(/\.[^.]+$/, '').slice(0, 60) || 'Image', pos: c.map((v, k) => v + along[k] * x), rot, scale: [1, 1, 1], color: '#ffffff', image: { id: p.id, name: String(p.name || '').slice(0, 60) }, mesh: f3dPlaneMesh(p.pw, p.ph) };
    x += w / 2 + 0.1;
    L.scene.objects.push(o);
    for (const pl of F3D_PLUGINS) if (pl.added) pl.added(o);
    return o;
  });
  F3D.sel = new Set(added.map(o => o.id)); F3D.active = added[added.length - 1].id;
  f3dChanged(); f3dSideSync();
}
const f3dPicLayers = () => font.design.layers.filter(l => l.kind === 'media' && l.media && l.media.type !== 'video');
function f3dPlaneFromLayer(id) {
  const l = layerById(id);
  if (!l || !F3D) return;
  f3dPlanesAdd([{ id: l.media.id, name: l.name, pw: l.media.pw || l.w, ph: l.media.ph || l.h }]);
}
function f3dPlanePick() {
  const input = document.createElement('input');
  input.type = 'file'; input.multiple = true; input.accept = 'image/*';
  input.onchange = () => f3dPlaneFiles([...input.files]);
  input.click();
}
// a picture file into the media store (shown now, kept for next time): { id, pw, ph }, or null when it can't be read
async function f3dStorePicture(orig) {
  if (mediaKindOf(orig) !== 'image') return null;
  try {
    const f = await TGIos.prepare(orig), e = await decodeMedia(f, 'image', f.name), id = layerId('m');
    Object.assign(e, { status: 'ready', blob: f });
    MEDIA.set(id, e);
    mediaPut(id, { blob: f, name: f.name, kind: 'image' }).catch(() => toast('This picture is shown but not kept for next time: browser storage is full or turned off'));
    return { id, pw: e.pw, ph: e.ph };
  } catch (err) { return null; }
}
async function f3dPlaneFiles(files) {
  const pics = [];
  for (const orig of files) {
    if (mediaKindOf(orig) !== 'image') continue;
    const p = await f3dStorePicture(orig);
    if (p) pics.push({ ...p, name: orig.name }); else toast('Could not read ' + orig.name);
  }
  if (F3D && pics.length) f3dPlanesAdd(pics);
}

// a material's other pictures (o.maps): { id, name, ch: the channel read, scale: a normal map's strength }
const F3D_MAPS = ['normal', 'rough', 'metal', 'emit'];

/* ----- the picture a plane draws ----- */
const F3D_PLANE_WAIT = new Set();
function f3dPlaneImage(o) {
  const id = o.image && o.image.id, e = id && MEDIA.get(id);
  if (e && e.status === 'ready') return e.img || (e.frames && e.frames[0] && e.frames[0].bmp) || null;
  if (!id || (e && e.status === 'error') || F3D_PLANE_WAIT.has(id)) return null;
  F3D_PLANE_WAIT.add(id);
  (e ? Promise.resolve() : mediaLoad(id)).then(function wait() {
    const s = MEDIA.get(id);
    if (s && s.status === 'loading') return new Promise(r => setTimeout(r, 150)).then(wait);
    F3D_PLANE_WAIT.delete(id);
    f3dCache.clear(); if (F3D) F3D.vpKey = '';
    draw();
  });
  return null;
}
TGGL3D.setTextureSource(f3dPlaneImage);

/* ----- project files carry the pictures of planes ----- */
// picture files the planes use: every frame's, and the 3D mode's scene (font.scene3d)
const f3dPlaneIds = (design, scene3d = font.scene3d) => [...new Set([...(design.layers || []).flatMap(l => l.kind === 'frame3d' && l.scene ? l.scene.objects : []), ...(scene3d && scene3d.objects || [])].flatMap(o => [o.image, ...(o.maps ? F3D_MAPS.map(k => o.maps[k]) : [])]).filter(m => m && m.id).map(m => m.id))];
{
  const prep = mediaPrepareEmbed, emb = mediaEmbed;
  mediaPrepareEmbed = async function () {
    await prep();
    for (const id of f3dPlaneIds(font.design)) {
      let e = MEDIA.get(id);
      if (!e || !e.blob) { const rec = await mediaGet(id).catch(() => null); if (!rec) continue; e = e || {}; e.blob = rec.blob; if (!MEDIA.has(id)) MEDIA.set(id, Object.assign(e, { status: 'error' })); }
      if (!e.dataUrl) e.dataUrl = await blobToDataUrl(e.blob);
    }
  };
  mediaEmbed = function (design) {
    const o = emb(design) || {};
    for (const id of f3dPlaneIds(design)) { const e = MEDIA.get(id); if (e && e.dataUrl && !o[id]) o[id] = { url: e.dataUrl, name: 'plane' }; }
    return Object.keys(o).length ? o : null;
  };
}

F3D_PLUGINS.push({
  clean(raw, out) {
    const byId = new Map((Array.isArray(raw.objects) ? raw.objects : []).filter(o => o && (o.image || o.maps || o.emissive || o.material)).map(o => [o.id, o]));
    const okId = x => x && typeof x.id === 'string' && /^[\w-]{1,40}$/.test(x.id), nm = x => (typeof x.name === 'string' ? x.name.slice(0, 60) : '');
    for (const o of out.objects) {
      const r = byId.get(o.id);
      if (!r || o.type !== 'mesh' || !o.mesh) continue;
      if (typeof r.material === 'string') o.material = r.material.slice(0, 60);
      if (typeof r.emissive === 'string' && /^#[0-9a-f]{6}$/i.test(r.emissive)) o.emissive = r.emissive;
      const maps = {};
      for (const k of F3D_MAPS) { const m = r.maps && r.maps[k]; if (okId(m)) maps[k] = { id: m.id, name: nm(m), ...(/^[rgb]$/.test(m.ch || '') ? { ch: m.ch } : {}), ...(Number.isFinite(+m.scale) && m.scale != null ? { scale: +m.scale } : {}) }; }
      if (!okId(r.image) && !Object.keys(maps).length) continue;
      const uv = r.mesh && (Array.isArray(r.mesh.uv) || ArrayBuffer.isView(r.mesh.uv)) ? Array.from(r.mesh.uv, Number) : null;
      if (!uv || uv.length * 3 !== o.mesh.pos.length * 2 || !uv.every(Number.isFinite)) continue;
      o.mesh.uv = uv.map(v => +v.toFixed(5));
      if (okId(r.image)) o.image = { id: r.image.id, name: nm(r.image) };
      if (Object.keys(maps).length) o.maps = maps;
      if (r.shadeless) o.shadeless = true;
    }
  },
  add(x, y) {
    const pics = f3dPicLayers();
    return [{ label: 'Image as Plane', more: true, run: () => openPop([
      ...pics.slice().reverse().map(l => ({ label: l.name, run: () => f3dPlaneFromLayer(l.id) })),
      ...(pics.length ? ['sep'] : []),
      { label: 'From file…', run: f3dPlanePick },
    ], x, y) }];
  },
  menu() {
    const os = F3D ? f3dSelObjs().filter(o => o.image) : [];
    if (!os.length) return [];
    const on = os.every(o => o.shadeless);
    return [{ label: 'Shadeless', checked: on, run: () => { checkpoint(); for (const o of f3dSelObjs()) if (o.image) { if (on) delete o.shadeless; else o.shadeless = true; } f3dChanged(); } }];
  },
});
