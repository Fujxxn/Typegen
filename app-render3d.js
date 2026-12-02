/* The Rendered look's controls (render3d.js does the drawing; spec docs/superpowers/specs/2026-12-02-rendered-look-design.md):
   a 3D frame plugin with Properties › World (presets, colour, HDRI, light panels) and Properties › Render (samples, tone,
   bloom, AO, ray tracing, depth of field), shown while the frame is Rendered; HDRI files (.hdr, .exr) loaded or dropped,
   kept in the media store and carried in project files like a frame's pictures; material presets for objects.
   r3WorldRows / r3RenderRows are also used for the design's own world (chrome Volume lettering, app-volrender.js). */

/* ---------------- HDRI files ---------------- */
// decoded HDRIs by media id: { id, w, h, data } once read; 'loading' / 'error' meanwhile
const R3_HDRI = new Map();
function r3Hdri(world) {
  const h = world && world.hdri;
  if (!h || !h.id) return null;
  const got = R3_HDRI.get(h.id);
  if (got && typeof got === 'object') return got;
  if (got) return null;
  R3_HDRI.set(h.id, 'loading');
  (async () => {
    try {
      let blob = MEDIA.get(h.id) && MEDIA.get(h.id).blob;
      if (!blob) { const rec = await mediaGet(h.id); blob = rec && rec.blob; }
      if (!blob) throw new Error('not in this browser');
      const img = await TGHdr.read(new Uint8Array(await blob.arrayBuffer()), blob.name || 'HDRI');
      R3_HDRI.set(h.id, { id: h.id, ...img });
      f3dCache.clear(); if (F3D) F3D.vpKey = ''; draw();
    } catch (err) { R3_HDRI.set(h.id, 'error'); toast('The HDRI could not be read: ' + err.message); }
  })();
  return null;
}
// (gl3d.js asks render3d.js for the frame; render3d.js asks here for the world's picture)
if (typeof TGRender !== 'undefined') TGRender.hdriOf = r3Hdri;
// a file chosen or dropped: read once to check it, kept in the media store, set as the world's HDRI (one undo step)
async function r3SetHdri(world, file, after) {
  let img;
  try { img = await TGHdr.read(new Uint8Array(await file.arrayBuffer()), file.name); }
  catch (err) { toast(err.message); return false; }
  const id = layerId('h');
  MEDIA.set(id, { status: 'ready', blob: file });
  R3_HDRI.set(id, { id, ...img });
  mediaPut(id, { blob: file, name: file.name, kind: 'hdri' }).catch(() => toast('This HDRI is used but not kept for next time: browser storage is full or turned off'));
  checkpoint();
  world.hdri = { id, rot: 0, strength: 1, blur: 0, name: file.name.slice(0, 60) };
  if (after) after();
  return true;
}
const r3IsHdri = f => /\.(hdr|exr)$/i.test(f.name);
// an HDRI dropped: on the frame worked in, or the 3D frame it landed on (design point at); true if one took it
function r3DropHdri(files, at) {
  const f = files.find(r3IsHdri);
  let l = F3D ? f3dLayer() : null;
  if (!l && at && designing()) l = font.design.layers.slice().reverse().find(x => x.kind === 'frame3d' && x.visible !== false && at.x >= x.x && at.x <= x.x + x.w && at.y >= x.y && at.y <= x.y + x.h);
  if (!l) return false;
  if (!l.scene.world) l.scene.world = TGRender.cleanWorld(null);
  r3SetHdri(l.scene.world, f, () => { if (l.scene.look !== 'rendered') l.scene.look = 'rendered'; f3dCache.clear(); f3dChanged(); renderProps(); });
  return true;
}
// HDRIs travel in project files as the frame's pictures do (app-frame3d-planes.js)
const r3HdriIds = (design = font.design) => [...new Set([...(design.layers || []).filter(l => l.kind === 'frame3d' && l.scene && l.scene.world && l.scene.world.hdri).map(l => l.scene.world.hdri.id),
  ...(design.world && design.world.hdri ? [design.world.hdri.id] : []), ...(font.scene3d && font.scene3d.world && font.scene3d.world.hdri ? [font.scene3d.world.hdri.id] : [])])];
{
  const prep = mediaPrepareEmbed, emb = mediaEmbed, ids = mediaIds;
  mediaPrepareEmbed = async function (design = font.design) { await prep(design); for (const id of r3HdriIds(design)) await mediaReady(id); };
  mediaEmbed = function (design) {
    const o = emb(design) || {};
    for (const id of r3HdriIds(design)) { const url = mediaUrl(id); if (url && !o[id]) o[id] = { url, name: 'hdri', ...(mediaPack ? { type: mediaPack.get(id).type || 'application/octet-stream' } : {}) }; }
    return Object.keys(o).length ? o : null;
  };
  mediaIds = (design = font.design) => [...new Set([...ids(design), ...r3HdriIds(design)])];
}

/* ---------------- Properties rows ---------------- */
const R3_DEG = Math.PI / 180;
const r3AzEl = d => [Math.atan2(d[1], d[0]) / R3_DEG, Math.asin(Math.max(-1, Math.min(1, d[2]))) / R3_DEG];
const r3Dir = (az, el) => [Math.cos(el * R3_DEG) * Math.cos(az * R3_DEG), Math.cos(el * R3_DEG) * Math.sin(az * R3_DEG), Math.sin(el * R3_DEG)].map(v => +v.toFixed(6));
const r3Chips = (items, cls = 'ly-tools r3-chips') => mk('div', { className: cls }, ...items.map(([label, title, on, run]) => mk('button', { type: 'button', className: 'ly-chip' + (on ? ' on' : ''), textContent: label, title, onclick: run })));
// world(): the world object to edit (made if missing); touch: before a click changes it (an undo step); redo: after it
function r3WorldRows(world, touch = checkpoint, redo = propDone) {
  const W = world(), f2 = v => (+v).toFixed(2), deg = v => Math.round(v) + '°';
  const rows = [r3Chips(Object.keys(TGRender.WORLDS).map(k => [TGRender.PRESET_NAMES[k], 'World: ' + TGRender.PRESET_NAMES[k], W.preset === k,
    () => { touch(); const w = world(), keep = w.hdri; Object.assign(w, JSON.parse(JSON.stringify(TGRender.WORLDS[k])), { hdri: keep }); redo(); }]))];
  rows.push(mk('div', { className: 'ly-pair' }, pColor(() => world().color, v => { world().color = v; }, 'World colour (round everything)'),
    pSlider('f3dstrength', 'World strength', 0, 10, 0.05, () => world().strength, v => { world().strength = v; }, f2)));
  if (W.hdri) {
    rows.push(mk('div', { className: 'r3-hdri', textContent: 'HDRI: ' + (W.hdri.name || 'picture'), title: 'The world picture (as Blender\'s Environment Texture)' }));
    rows.push(mk('div', { className: 'ly-pair' }, pSlider('f3dturn', 'HDRI turn (degrees)', -180, 180, 1, () => world().hdri.rot, v => { world().hdri.rot = v; }, deg),
      pSlider('f3dstrength', 'HDRI strength', 0, 10, 0.05, () => world().hdri.strength, v => { world().hdri.strength = v; }, f2),
      pAction('f3dx', 'Remove the HDRI', () => { touch(); delete world().hdri; world().hdri = null; redo(); })));
  } else rows.push(pAction('f3dlight', 'Load an HDRI (.hdr, .exr)…', () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.hdr,.exr';
    i.onchange = () => { const f = i.files[0]; if (f) r3SetHdri(world(), f, redo); };
    i.click();
  }));
  W.panels.forEach((p, n) => {
    const P = () => world().panels[n] || p, ae = () => r3AzEl(P().dir);
    const row = mk('div', { className: 'r3-panel', title: 'Light panel ' + (n + 1) + (p.name ? ' (' + p.name + ')' : '') + ': seen in reflections, lights the scene' },
      pColor(() => P().color, v => { P().color = v; }, 'Panel ' + (n + 1) + ' colour'),
      pSlider('f3dstrength', 'Panel ' + (n + 1) + ' strength', 0, 50, 0.1, () => P().strength, v => { P().strength = v; }, v => (+v).toFixed(1)),
      pSlider('f3dturn', 'Panel ' + (n + 1) + ' around (degrees)', -180, 180, 1, () => ae()[0], v => { P().dir = r3Dir(v, ae()[1]); }, deg),
      pSlider('f3dheight', 'Panel ' + (n + 1) + ' height (degrees)', -90, 90, 1, () => ae()[1], v => { P().dir = r3Dir(ae()[0], v); }, deg),
      pSlider('size', 'Panel ' + (n + 1) + ' width (degrees)', 1, 150, 1, () => P().size[0] / R3_DEG, v => { P().size[0] = v * R3_DEG; }, deg),
      pSlider('size', 'Panel ' + (n + 1) + ' length (degrees)', 1, 150, 1, () => P().size[1] / R3_DEG, v => { P().size[1] = v * R3_DEG; }, deg),
      pAction('f3dx', 'Remove panel ' + (n + 1), () => { touch(); world().panels.splice(n, 1); redo(); }));
    row.dataset.panel = n;
    rows.push(row);
  });
  if (W.panels.length < 32) rows.push(pAction('f3dlight', 'Add a light panel', () => { touch(); world().panels.push(TGRender.cleanPanel({ dir: [0.3, -0.8, 0.5], size: [0.3, 0.8], color: '#ffffff', strength: 5 })); redo(); }));
  return rows;
}
function r3RenderRows(render, touch = checkpoint, redo = propDone) {
  const R = render(), f2 = v => (+v).toFixed(2), sub = (k, f) => { const r = render(); r[k] = { ...r[k] }; f(r[k]); };
  const LOOK_NAMES = { base: 'Base', punchy: 'Punchy', high: 'High contrast', veryhigh: 'Very high contrast' };
  return [
    r3Chips(TGRender.LOOKS.map(k => [LOOK_NAMES[k], 'AgX look: ' + LOOK_NAMES[k], R.look === k, () => { touch(); render().look = k; redo(); }])),
    mk('div', { className: 'ly-pair' }, pSlider('f3dstrength', 'Samples: how many passes a still picture settles over', 1, 128, 1, () => render().samples, v => { render().samples = v; }, v => String(Math.round(v))),
      pSlider('f3dsoft', 'Exposure (stops)', -5, 5, 0.1, () => render().exposure, v => { render().exposure = v; }, v => (+v).toFixed(1))),
    mk('div', { className: 'ly-pair' }, pToggle('f3dsun', 'Bloom: bright parts glow', () => render().bloom.on, v => sub('bloom', b => { b.on = v; })),
      pSlider('f3dstrength', 'Bloom strength', 0, 1, 0.01, () => render().bloom.intensity, v => sub('bloom', b => { b.intensity = v; }), f2),
      pSlider('f3dsoft', 'Bloom threshold: how bright before it glows', 0, 10, 0.05, () => render().bloom.threshold, v => sub('bloom', b => { b.threshold = v; }), f2),
      pSlider('size', 'Bloom radius', 0, 10, 0.1, () => render().bloom.radius, v => sub('bloom', b => { b.radius = v; }), v => (+v).toFixed(1))),
    mk('div', { className: 'ly-pair' }, pToggle('f3dcontact', 'Ambient occlusion: crevices darken', () => render().ao.on, v => sub('ao', a => { a.on = v; })),
      pSlider('size', 'AO distance (metres)', 0.01, 5, 0.01, () => render().ao.distance, v => sub('ao', a => { a.distance = v; }), f2)),
    mk('div', { className: 'ly-pair' }, pToggle('f3dmetal', 'Ray tracing: reflections of the other objects', () => render().rt.on, v => sub('rt', t => { t.on = v; })),
      pSlider('f3drough', 'Ray tracing up to this roughness (rougher: the world only)', 0, 1, 0.05, () => render().rt.maxRough, v => sub('rt', t => { t.maxRough = v; }), f2)),
    mk('div', { className: 'ly-pair' }, pToggle('f3dshadow', 'Depth of field', () => render().dof.on, v => sub('dof', d => { d.on = v; })),
      pSlider('f3dsoft', 'F-stop: lower blurs more', 0.5, 32, 0.1, () => render().dof.fstop, v => sub('dof', d => { d.fstop = v; }), v => 'f/' + (+v).toFixed(1))),
  ];
}
// material presets for an object (Properties › Object while Rendered, or any time)
const R3_MATERIALS = {
  Chrome: { color: '#34373f', metal: 1, rough: 0.08 }, 'Dark chrome': { color: '#1e2026', metal: 1, rough: 0.05 }, Silver: { color: '#c9cbcf', metal: 1, rough: 0.15 },
  Gold: { color: '#e6bf6b', metal: 1, rough: 0.18 }, Neon: { color: '#000000', metal: 0, rough: 0.3, emissive: '#ff1a1a', emitStrength: 12 }, 'Glossy plastic': { color: '#e8e8e8', metal: 0, rough: 0.12 },
};
function r3MaterialRows(objs, touch = checkpoint, redo = propDone) {
  const o = objs()[0] || {}, f2 = v => (+v).toFixed(2);
  const apply = m => { touch(); for (const x of objs()) { delete x.emissive; delete x.emitStrength; Object.assign(x, m); } f3dCache.clear(); redo(); };
  return [r3Chips(Object.entries(R3_MATERIALS).map(([k, m]) => [k, 'Material: ' + k, o.color === m.color && (o.metal ?? 0) === m.metal && (o.rough ?? 0.5) === m.rough, () => apply(m)])),
    mk('div', { className: 'ly-pair' }, pSlider('f3dmetal', 'Thin film thickness (nm): soap-bubble colours, 0 off', 0, 2000, 10, () => (objs()[0] && objs()[0].film ? objs()[0].film.nm : 0), v => { for (const x of objs()) { if (v > 0) x.film = { nm: v, ior: (x.film && x.film.ior) || 1.45 }; else delete x.film; } }, v => Math.round(v) + ' nm'),
      pSlider('f3drough', 'Thin film index of refraction', 1, 3, 0.01, () => (objs()[0] && objs()[0].film ? objs()[0].film.ior : 1.45), v => { for (const x of objs()) if (x.film) x.film.ior = v; }, f2),
      pSlider('f3dalpha', 'Dispersion: rainbow fringes through see-through parts', 0, 1, 0.01, () => (objs()[0] && objs()[0].dispersion) || 0, v => { for (const x of objs()) { if (v > 0) x.dispersion = v; else delete x.dispersion; } }, f2)),
    mk('div', { className: 'ly-pair' }, pSlider('f3dstrength', 'Glow strength', 0, 100, 0.5, () => (objs()[0] && objs()[0].emitStrength) ?? 2, v => { for (const x of objs()) if (x.emissive) x.emitStrength = v; }, v => (+v).toFixed(1)))];
}

/* ---------------- the frame plugin ---------------- */
F3D_PLUGINS.push({
  props(l, K) {
    const L = () => (l.id === M3D_ID ? m3dHost() : layerById(l.id) || l), out = [];
    if (F3D && F3D.id === l.id && typeof f3pActive === 'function' && f3pActive()) out.push(K.sec('f3d-mat', 'Material: presets, thin film, glow', 'f3dmetal', () => r3MaterialRows(() => f3dSelObjs().length ? f3dSelObjs() : [f3pActive()])));
    if (L().scene.look !== 'rendered') return out;
    const world = () => { const sc = L().scene; if (!sc.world) sc.world = TGRender.cleanWorld(null); return sc.world; };
    const render = () => { const sc = L().scene; if (!sc.render) sc.render = TGRender.cleanRender(null); return sc.render; };
    out.push(K.sec('f3d-world', 'World: what the scene reflects and is lit by', 'f3dlight', () => r3WorldRows(world)));
    out.push(K.sec('f3d-render', 'Render: samples, tone, bloom, AO, ray tracing, depth of field', 'f3dview', () => r3RenderRows(render)));
    return out;
  },
});
