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
// a row of choices, the one in force lit: [label, title, on, run]
const r3Chips = items => mk('div', { className: 'r3-chips' }, ...items.map(([label, title, on, run]) => mk('button', { type: 'button', className: 'r3-chip' + (on ? ' on' : ''), textContent: label, title, onclick: run })));
// a folded group that stays as it was left while the panel is drawn again after each change
const R3_OPEN = new Set();
function r3Group(id, title, hint, rows) {
  const d = mk('details', { className: 'r3-group', open: R3_OPEN.has(id) }, mk('summary', { textContent: title, title: hint }));
  const fill = () => { if (d.childElementCount === 1) d.append(...(typeof rows === 'function' ? rows() : rows)); };
  if (d.open) fill();
  d.addEventListener('toggle', () => { if (d.open) { R3_OPEN.add(id); fill(); } else R3_OPEN.delete(id); });
  return d;
}
const r3Pair = (...xs) => mk('div', { className: 'ly-pair' }, ...xs.filter(Boolean));

/* ----- the lights dial ----- */
// Every light panel of a world as a dot on one round map of all directions (the middle: straight ahead / overhead, the dashed
// ring: the horizon, the rim: behind): drag a dot to move its light, click one to set its colour, strength and size under the
// dial, double-click an empty place to add a light there. Dot size: the light's size; its glow: how strong it is.
const R3_SEL = new WeakMap();
function r3LightDial(world, touch, redo) {
  const S = 132, R = S / 2 - 7, wrap = mk('div', { className: 'r3-dial' }), cv = mk('canvas', { title: 'Lights: drag a dot to move a light, click one to change it, double-click an empty place to add one' });
  const d = window.devicePixelRatio || 1; cv.width = S * d; cv.height = S * d; cv.style.width = cv.style.height = S + 'px';
  const detail = mk('div', { className: 'r3-light' });
  const sel = () => { const n = R3_SEL.get(world()) ?? 0; return Math.min(n, world().panels.length - 1); };
  const at = p => { const [az, el] = r3AzEl(p.dir), r = (90 - el) / 180 * R; return [S / 2 + Math.cos(az * R3_DEG) * r, S / 2 - Math.sin(az * R3_DEG) * r]; };
  const dirAt = (x, y) => { const dx = x - S / 2, dy = S / 2 - y, r = Math.min(R, Math.hypot(dx, dy)); return r3Dir(Math.atan2(dy, dx) / R3_DEG, 90 - r / R * 180); };
  const paint = () => {
    const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, S, S);
    const w = world(), bg = TGRender.hexLin(w.color).map(v => Math.round(Math.min(1, v * w.strength) * 255 * 0.6 + 26));
    g.fillStyle = `rgb(${bg})`; g.beginPath(); g.arc(S / 2, S / 2, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.setLineDash([3, 3]); g.beginPath(); g.arc(S / 2, S / 2, R / 2, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.font = '9px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('ahead', S / 2, S / 2 + 3);
    w.panels.forEach((p, i) => {
      const [x, y] = at(p), rr = 3 + Math.min(9, (p.size[0] + p.size[1]) / R3_DEG / 14);
      const glow = Math.min(1, p.strength / 10);
      g.shadowColor = p.color; g.shadowBlur = 4 + glow * 10;
      g.fillStyle = p.spectral ? (() => { const gr = g.createLinearGradient(x - rr, y, x + rr, y); ['#ff3030', '#ffd030', '#30ff60', '#3080ff', '#c040ff'].forEach((c, k) => gr.addColorStop(k / 4, c)); return gr; })() : p.color;
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
      if (i === sel()) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, rr + 3, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1; }
    });
  };
  const hit = (x, y) => { let best = -1, bd = 12; world().panels.forEach((p, i) => { const [px, py] = at(p), dd = Math.hypot(px - x, py - y); if (dd < bd) { bd = dd; best = i; } }); return best; };
  const fillDetail = () => {
    const w = world(), i = sel(), P = () => world().panels[sel()];
    if (i < 0) { detail.replaceChildren(mk('div', { className: 'r3-note', textContent: 'No lights: double-click the dial to add one' })); return; }
    const p = w.panels[i], deg = v => Math.round(v) + '°';
    detail.replaceChildren(
      mk('div', { className: 'r3-lhead' }, mk('span', { textContent: (p.name ? p.name.replace(/([a-z])([A-Z])/g, (m, a, b) => a + ' ' + b.toLowerCase()).replace(/^./, c => c.toUpperCase()).replace(/(D)(d+)$/, '$1 $2') : 'Light ' + (i + 1)) }),
        mk('button', { type: 'button', className: 'r3-x', title: 'Remove this light', textContent: '×', onclick: () => { touch(); world().panels.splice(sel(), 1); R3_SEL.set(world(), Math.max(0, sel() - 1)); redo(); } })),
      pRow('colour', 'Colour: of this light', pColor(() => P().color, v => { P().color = v; paint(); }, 'Colour of this light')),
      pSlider('f3dstrength', 'Strength: how bright this light is', 0, 50, 0.1, () => P().strength, v => { P().strength = v; paint(); }, v => (+v).toFixed(1)),
      pSlider('size', 'Width: of this light, in degrees', 1, 150, 1, () => P().size[0] / R3_DEG, v => { P().size[0] = v * R3_DEG; paint(); }, deg),
      pSlider('size', 'Length: of this light, in degrees', 1, 150, 1, () => P().size[1] / R3_DEG, v => { P().size[1] = v * R3_DEG; paint(); }, deg));
  };
  let drag = null;
  cv.addEventListener('pointerdown', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, i = hit(x, y);
    if (i < 0) return;
    R3_SEL.set(world(), i); paint(); fillDetail();
    drag = { i, moved: false }; cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved) { touch(); drag.moved = true; }
    const r = cv.getBoundingClientRect();
    world().panels[drag.i].dir = dirAt(e.clientX - r.left, e.clientY - r.top);
    paint(); draw();
  });
  const end = () => { if (drag && drag.moved) redo(); drag = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('dblclick', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (hit(x, y) >= 0 || world().panels.length >= 32) return;
    touch(); world().panels.push(TGRender.cleanPanel({ dir: dirAt(x, y), size: [0.3, 0.8], color: '#ffffff', strength: 5 })); R3_SEL.set(world(), world().panels.length - 1); redo();
  });
  paint(); fillDetail();
  const add = mk('button', { type: 'button', className: 'r3-chip', textContent: '+ Light', title: 'Add a light', onclick: () => { if (world().panels.length >= 32) return; touch(); world().panels.push(TGRender.cleanPanel({ dir: [0.3, -0.8, 0.5], size: [0.3, 0.8], color: '#ffffff', strength: 5 })); R3_SEL.set(world(), world().panels.length - 1); redo(); } });
  wrap.append(cv, mk('div', { className: 'r3-dialside' }, detail, add));
  return wrap;
}

/* ----- World and Picture ----- */
// world(): the world object to edit (made if missing); touch: before a click changes it (an undo step); redo: after it
function r3WorldRows(world, touch = checkpoint, redo = propDone) {
  const W = world(), f2 = v => (+v).toFixed(2);
  const rows = [r3Chips(Object.keys(TGRender.WORLDS).map(k => [TGRender.PRESET_NAMES[k], 'Environment: ' + TGRender.PRESET_NAMES[k] + ' (its lights replace these)', W.preset === k,
    () => { touch(); const w = world(), keep = w.hdri; Object.assign(w, JSON.parse(JSON.stringify(TGRender.WORLDS[k])), { hdri: keep }); R3_SEL.set(w, 0); redo(); }])),
    pRow('colour', 'Ambient colour: the environment between the lights', pColor(() => world().color, v => { world().color = v; }, 'Ambient colour')),
    pSlider('f3dstrength', 'Ambient strength', 0, 10, 0.05, () => world().strength, v => { world().strength = v; }, f2)];
  if (W.hdri) rows.push(mk('div', { className: 'r3-hdri' },
    mk('span', { className: 'r3-hname', textContent: W.hdri.name || 'HDRI', title: 'The picture round the scene (as Blender\'s Environment Texture)' }),
    mk('button', { type: 'button', className: 'r3-x', title: 'Remove the HDRI', textContent: '×', onclick: () => { touch(); world().hdri = null; redo(); } })),
    pSlider('f3dturn', 'HDRI turn: round the scene, in degrees', -180, 180, 1, () => world().hdri.rot, v => { world().hdri.rot = v; }, v => Math.round(v) + '°'),
    pSlider('f3dstrength', 'HDRI strength', 0, 10, 0.05, () => world().hdri.strength, v => { world().hdri.strength = v; }, f2));
  else rows.push(r3Chips([['Load HDRI…', 'Light it with a picture of a real place (.hdr or .exr)', false, () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.hdr,.exr';
    i.onchange = () => { const f = i.files[0]; if (f) r3SetHdri(world(), f, redo); };
    i.click();
  }]]));
  rows.push(r3LightDial(world, touch, redo));
  return rows;
}
function r3RenderRows(render, touch = checkpoint, redo = propDone) {
  const R = render(), sub = (k, f) => { const r = render(); r[k] = { ...r[k] }; f(r[k]); };
  const NAMES = { base: 'Base contrast', punchy: 'Punchy', high: 'High contrast', veryhigh: 'Very high contrast' };
  const tog = (label, title, on, set) => [label, title, on, () => { touch(); set(!on); redo(); }];
  const rows = [
    r3Chips(TGRender.LOOKS.map(k => [NAMES[k], 'Tone mapping (AgX look): ' + NAMES[k], R.look === k, () => { touch(); render().look = k; redo(); }])),
    pSlider('f3dsoft', 'Exposure: brighter or darker, in stops', -5, 5, 0.1, () => render().exposure, v => { render().exposure = v; }, v => (v > 0 ? '+' : '') + (+v).toFixed(1)),
    r3Chips([tog('Bloom', 'Bloom: light spreads from the brightest parts', R.bloom.on, v => sub('bloom', b => { b.on = v; })),
      tog('Reflections', 'Reflections of the other objects (ray tracing)', R.rt.on, v => sub('rt', t => { t.on = v; })),
      tog('Ambient occlusion', 'Ambient occlusion: soft shadow in crevices and contacts', R.ao.on, v => sub('ao', a => { a.on = v; })),
      tog('Depth of field', 'Depth of field: what is out of focus blurs', R.dof.on, v => sub('dof', d => { d.on = v; }))]),
  ];
  if (R.bloom.on) rows.push(pSlider('f3dstrength', 'Bloom intensity', 0, 1, 0.01, () => render().bloom.intensity, v => sub('bloom', b => { b.intensity = v; }), v => Math.round(v * 100) + '%'),
    pSlider('size', 'Bloom radius', 0, 10, 0.1, () => render().bloom.radius, v => sub('bloom', b => { b.radius = v; }), v => (+v).toFixed(1)));
  if (R.dof.on) rows.push(pSlider('f3dsoft', 'F-stop: lower blurs more', 0.5, 32, 0.1, () => render().dof.fstop, v => sub('dof', d => { d.fstop = v; }), v => 'f/' + (+v).toFixed(1)));
  rows.push(pSlider('f3dstrength', 'Samples: frames a still image is accumulated over (more: smoother, slower to settle)', 1, 128, 1, () => render().samples, v => { render().samples = v; }, v => String(Math.round(v))));
  return rows;
}
// material presets for an object (Properties › Object while Rendered, or any time)
const R3_MATERIALS = {
  'Polished metal': { color: '#bfc3ca', metal: 1, rough: 0.05 }, 'Dark metal': { color: '#34373f', metal: 1, rough: 0.08 }, Silver: { color: '#c9cbcf', metal: 1, rough: 0.15 },
  Gold: { color: '#e6bf6b', metal: 1, rough: 0.18 }, Emissive: { color: '#000000', metal: 0, rough: 0.3, emissive: '#ff1a1a', emitStrength: 12 }, 'Gloss plastic': { color: '#e8e8e8', metal: 0, rough: 0.12 },
};
function r3MaterialRows(objs, touch = checkpoint, redo = propDone) {
  const o = objs()[0] || {}, f2 = v => (+v).toFixed(2);
  const apply = m => { touch(); for (const x of objs()) { delete x.emissive; delete x.emitStrength; Object.assign(x, m); } f3dCache.clear(); redo(); };
  return [r3Chips(Object.entries(R3_MATERIALS).map(([k, m]) => [k, 'Material: ' + k, o.color === m.color && (o.metal ?? 0) === m.metal && (o.rough ?? 0.5) === m.rough, () => apply(m)])),
    mk('div', { className: 'ly-pair' }, pSlider('f3dmetal', 'Thin film thickness (nm): soap-bubble colours, 0 off', 0, 2000, 10, () => (objs()[0] && objs()[0].film ? objs()[0].film.nm : 0), v => { for (const x of objs()) { if (v > 0) x.film = { nm: v, ior: (x.film && x.film.ior) || 1.45 }; else delete x.film; } }, v => Math.round(v) + ' nm'),
      pSlider('f3drough', 'Thin film index of refraction', 1, 3, 0.01, () => (objs()[0] && objs()[0].film ? objs()[0].film.ior : 1.45), v => { for (const x of objs()) if (x.film) x.film.ior = v; }, f2),
      pSlider('f3dalpha', 'Dispersion: rainbow fringes through see-through parts', 0, 1, 0.01, () => (objs()[0] && objs()[0].dispersion) || 0, v => { for (const x of objs()) { if (v > 0) x.dispersion = v; else delete x.dispersion; } }, f2)),
    mk('div', { className: 'ly-pair' }, pSlider('f3dstrength', 'Emission strength', 0, 100, 0.5, () => (objs()[0] && objs()[0].emitStrength) ?? 2, v => { for (const x of objs()) if (x.emissive) x.emitStrength = v; }, v => (+v).toFixed(1)))];
}

/* ---------------- the frame plugin ---------------- */
F3D_PLUGINS.push({
  props(l, K) {
    const L = () => (l.id === M3D_ID ? m3dHost() : layerById(l.id) || l), out = [];
    if (F3D && F3D.id === l.id && typeof f3pActive === 'function' && f3pActive()) out.push(K.sec('f3d-mat', 'Material: presets, thin film, emission', 'f3dmetal', () => r3MaterialRows(() => f3dSelObjs().length ? f3dSelObjs() : [f3pActive()])));
    if (L().scene.look !== 'rendered') return out;
    const world = () => { const sc = L().scene; if (!sc.world) sc.world = TGRender.cleanWorld(null); return sc.world; };
    const render = () => { const sc = L().scene; if (!sc.render) sc.render = TGRender.cleanRender(null); return sc.render; };
    out.push(K.sec('f3d-world', 'Lighting: environment and area lights', 'f3dlight', () => r3WorldRows(world)));
    out.push(K.sec('f3d-render', 'Output: tone mapping, exposure, bloom, reflections, AO, depth of field, samples', 'f3dview', () => r3RenderRows(render)));
    return out;
  },
});
