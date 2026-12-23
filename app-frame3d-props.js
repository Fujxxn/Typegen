/* Typegen app: a 3D frame's settings in Properties, like every other layer's: foldable sections of value fields
   (drag the name or the box, double-click to type), icon switches and actions, nothing over the scene. Sections: Object
   (the active object, while working inside), Light, each plugin's own (props hook, e.g. Photo match), View, Objects.
   N folds or opens them. renderProps (app-layers.js) asks f3dPropSections; f3dSideSync (app-frame3d-edit.js) refreshes.
   Shares one scope with the other app files (classic scripts, loaded in order by index.html). */

Object.assign(PI, {
  f3dobj: '<path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5z"/><path d="M2.5 5 8 8.2 13.5 5M8 8.2v6"/>',
  f3dlight: '<circle cx="8" cy="8" r="3"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
  f3dview: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  f3dlist: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.5M2.5 8h.5M2.5 12h.5"/>',
  f3dx: '<path d="M5 4.5l6 7M11 4.5l-6 7"/>', f3dy: '<path d="M5 4.5 8 8l3-3.5M8 8v3.5"/>', f3dz: '<path d="M5 4.5h6l-6 7h6"/>',
  f3dturn: '<path d="M12.5 8a4.5 4.5 0 1 1-1.3-3.2"/><path d="M12.5 2.8v2.4h-2.4"/>',
  f3dsize: '<path d="M2.5 13.5h11v-11"/><path d="M5 11l6-6M8 5h3v3"/>',
  f3dsmooth: '<path d="M2.5 11c2-5 9-5 11 0"/>', f3dmetal: '<path d="M3 13 13 3M6 13l7-7M3 10l7-7"/>', f3drough: '<path d="M2.5 10.5l2-3 2 3 2-3 2 3 2-3 1 1.5"/>', f3dalpha: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M2.5 13.5 13.5 2.5M6 13.5l7.5-7.5M2.5 10l7.5-7.5" opacity=".55"/>',
  f3dsun: '<circle cx="8" cy="8" r="2.6"/><path d="M8 2v1.5M8 12.5V14M2 8h1.5M12.5 8H14"/>', f3dheight: '<path d="M8 13.5v-11M5 5l3-3 3 3"/>',
  f3dsoft: '<circle cx="8" cy="8" r="5" stroke-dasharray="2 1.6"/>', f3dshadow: '<path d="M2 12.5h12"/><path d="M5 12.5 8 4l5 8.5" opacity=".6"/>', f3dcontact: '<path d="M3 11.5h10"/><path d="M5 11.5a3 3 0 0 1 6 0"/>',
  f3dstrength: '<path d="M8 2v4M5 3.5l1.5 3M11 3.5l-1.5 3"/><circle cx="8" cy="10.5" r="3"/>',
  f3dlens: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2"/>', f3dbg: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.5"/>',
  f3deye: '<path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z"/><circle cx="8" cy="8" r="1.6"/>', f3deyeoff: '<path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z" opacity=".45"/><path d="M3 13 13 3"/>',
});
const F3P_CSS = `#lyProps .ly-pair.f3p-3{grid-template-columns:repeat(3,minmax(0,1fr))}#lyProps .f3p-stack{display:grid;gap:4px}
#lyProps .f3p-cap{font-size:var(--fs-small);line-height:14px;margin:2px 0 -2px 2px;color:var(--muted)}
#lyProps .f3p-read{font-size:var(--fs-small);color:var(--muted);line-height:16px;padding:2px 2px 4px}#lyProps .f3p-read b{font-weight:500;color:var(--text)}
#lyProps .f3p-warn{font-size:var(--fs-small);color:#ffb547;line-height:15px;padding:2px 2px 4px}
#lyProps .f3p-ob{display:flex;align-items:center;gap:6px;height:24px;padding:0 4px 0 8px;border-radius:6px;cursor:pointer;font-size:var(--fs-body)}#lyProps .f3p-ob:hover{background:var(--panel-2)}
#lyProps .f3p-ob.on{background:rgba(12,119,216,.35)}#lyProps .f3p-ob.act{background:var(--accent-fill)}#lyProps .f3p-ob span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#lyProps .f3p-ob button{width:22px;height:20px;padding:0;display:grid;place-items:center;color:var(--muted)}#lyProps .f3p-ob button svg{width:14px;height:14px}
#lyProps .f3p-name{width:100%;height:22px;padding:0 8px;background:var(--field);border:1px solid var(--line);border-radius:5px;color:var(--text);font:inherit;font-size:var(--fs-body);user-select:text}#lyProps .f3p-name:focus{outline:none;border-color:var(--accent)}`;
function f3pCss() { if (!document.getElementById('f3pCss')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'f3pCss', textContent: F3P_CSS })); }

// folded by default: the less used ones (this session)
for (const k of ['f3d-view', 'f3d-list']) lyFolded.add(k);
const f3pFolded = k => lyFolded.has(k);

/* ---------------- the kit: Properties' own controls, wired to a frame ---------------- */
function f3pKit(l) {
  const L = () => l.id === M3D_ID ? m3dHost() : layerById(l.id) || l;      // (the 3D mode's scene: read afresh, an undo replaces it)
  const sec = (key, title, icon, rows) => {
    const folded = lyFolded.has(key);
    const head = mk('button', { className: 'ly-sechead' + (folded ? ' folded' : ''), title, type: 'button', innerHTML: `<svg viewBox="0 0 16 16">${PI[icon]}</svg>` });
    head.dataset.label = shortName(title); head.setAttribute('aria-expanded', folded ? 'false' : 'true');
    head.onclick = () => { if (lyFolded.has(key)) lyFolded.delete(key); else lyFolded.add(key); renderProps(); };
    const body = folded ? [] : [mk('div', { className: 'ly-pbody' }, ...(typeof rows === 'function' ? rows() : rows).filter(Boolean))];
    const el = mk('section', { className: 'ly-sec2 f3p-sec' }, head, ...body);
    el.dataset.key = key;
    return el;
  };
  // a value field; after(): what must follow a change (a camera refit, ...); draw() always follows
  const slider = (icon, title, min, max, step, get, set, fmt, after) => pSlider(icon, title, min, max, step, () => +get(), v => { set(v); if (after) after(); }, fmt || (v => String(v)));
  // an unbounded value (a place, a size): the field's range is centred on the value each time Properties is drawn
  const free = (icon, title, step, get, set, fmt, after) => {
    if (modifierFields) return slider(icon, title, -Infinity, Infinity, step, get, set, fmt, after);
    const v = +get(), span = Math.max(1000 * step, Math.abs(v) * 4);
    const lo = +(Math.floor((v - span) / step) * step).toFixed(6), hi = +(Math.ceil((v + span) / step) * step).toFixed(6);
    return slider(icon, title, lo, hi, step, get, set, fmt, after);
  };
  const pair = (...rows) => mk('div', { className: 'f3p-stack' }, ...rows.filter(Boolean));      // (a row each, so every one shows its name)
  const cap = text => mk('div', { className: 'f3p-cap', textContent: text });      // (what an X Y Z row is of)
  const three = (...rows) => mk('div', { className: 'ly-pair f3p-3' }, ...rows.filter(Boolean));
  const tog = (icon, title, get, set, after) => pToggle(icon, title, get, v => { set(v); if (after) after(); });
  const act = (icon, title, run) => pAction(icon, title, run);
  const color = (title, get, set, after) => pColor(get, v => { set(v); if (after) after(); }, title);
  const colorRow = (title, get, set, after) => pRow('colour', title, color(title, get, set, after));      // (named, as every other colour in Properties)
  const read = (html, warn) => mk('div', { className: warn ? 'f3p-warn' : 'f3p-read', innerHTML: html });
  const strip = (...b) => tools(...b);
  return { L, sec, slider, free, pair, cap, three, tog, act, color, colorRow, read, strip, mk, select: pSelect };
}

/* ---------------- the sections ---------------- */
function f3dPropSections(l) {
  if (!l || l.kind !== 'frame3d' || !l.scene) return [];
  f3pCss();
  const K = f3pKit(l), { L, sec } = K, inside = F3D && F3D.id === l.id, out = [];
  if (inside) { const a = f3pActive(); if (a) out.push(sec('f3d-obj', 'Object: the active object (Item)', 'f3dobj', () => f3pObject(K, a.id))); }
  out.push(sec('f3d-light', 'Light: sun, shadows and colours', 'f3dlight', () => f3pLight(K)));
  for (const p of (l.id === M3D_ID ? F3D_PLUGINS.filter(p => !p.frameOnly) : F3D_PLUGINS)) if (typeof p.props === 'function') out.push(...(p.props(l, K) || []));
  out.push(sec('f3d-view', 'View and world: lens, projection, background', 'f3dview', () => f3pView(K, inside)));
  if (inside) out.push(sec('f3d-list', `Objects (${L().scene.objects.length})`, 'f3dlist', () => f3pList(K)));
  // what is the object's own stands together, before the scene's light (its material was under the light and the modifiers)
  const own = ['f3d-obj', 'f3d-mat', 'f3d-mods'], at = s => (own.indexOf(s.dataset.key) + 1) || 9;
  return out.sort((a, b) => at(a) - at(b));
}
function f3pActive() {
  const l = f3dLayer();
  if (!l || !F3D) return null;
  return l.scene.objects.find(o => o.id === F3D.active && F3D.sel.has(o.id)) || f3dSelObjs().slice(-1)[0] || null;
}
function f3pObject(K, id) {
  const { L, free, slider, three, pair, cap, tog, mk } = K, O = () => L().scene.objects.find(o => o.id === id) || {};
  const a = O(), done = () => { f3dTag(); };
  const nm = mk('input', { className: 'f3p-name', value: a.name, title: 'Name' });
  nm.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); });
  nm.addEventListener('change', () => { checkpoint(); const o = O(); o.name = nm.value.slice(0, 60) || o.name; propDone(); });
  const f2 = v => (+v).toFixed(2), deg = v => Math.round(v) + '°';
  const ax = ['f3dx', 'f3dy', 'f3dz'], XYZ = 'XYZ';
  const eul = () => f3dEuler(O().rot).map(f3dDeg);
  return [
    nm,
    cap('Location'), three(...[0, 1, 2].map(k => free(ax[k], 'Location ' + XYZ[k] + ' (metres)', 0.01, () => O().pos[k], v => { O().pos[k] = v; }, f2, done))),
    cap('Rotation'), three(...[0, 1, 2].map(k => slider(ax[k], 'Turn about ' + XYZ[k] + ' (degrees)', -180, 180, 1, () => eul()[k], v => { const o = O(), e = f3dEuler(o.rot); e[k] = f3dRad(v); o.rot = f3dQuatXYZ(e); }, deg, done))),
    cap('Size'), three(...[0, 1, 2].map(k => free(ax[k], 'Size ' + XYZ[k] + ' (metres)', 0.01, () => TGGL3D.dimensions(O())[k], v => { const o = O(), d = TGGL3D.dimensions(o)[k]; if (d > 1e-9 && v > 0) o.scale[k] *= v / d; }, f2, done))),
    pair(slider('f3dmetal', 'Metallic', 0, 1, 0.05, () => O().metal ?? 0, v => { O().metal = v; }, f2), slider('f3drough', 'Roughness', 0, 1, 0.05, () => O().rough ?? 0.5, v => { O().rough = v; }, f2)),
    // opacity: see-through parts (imported glass); 100 % keeps no alpha at all
    slider('f3dalpha', 'Opacity', 0, 100, 1, () => Math.round((O().alpha ?? 1) * 100), v => { const o = O(); if (v >= 100) delete o.alpha; else o.alpha = Math.max(2, v) / 100; }, v => Math.round(v) + '%'),
    K.colorRow('Colour', () => O().color || '#cccccc', v => { for (const o of f3dSelObjs()) o.color = v; }), K.strip(tog('f3dsmooth', 'Shade smooth', () => !!O().smooth, v => { const o = O(); if (v) o.smooth = true; else delete o.smooth; })),
    ...f3pPictures(K, id),
    ...(a.src ? f3pExtrude(K, id) : []),
  ];
}
// the material's pictures: one tile each, as the model wears them (empty ones dashed); a click picks another or takes it off
const F3P_PICS = [['image', 'Colour', 'Base colour'], ['normal', 'Normal', 'Normal map: fine bumps'], ['rough', 'Rough', 'Roughness map'], ['metal', 'Metal', 'Metal map'], ['emit', 'Glow', 'Emissive map: what shines by itself']];
function f3pPictures(K, id) {
  const { L, mk } = K, O = () => L().scene.objects.find(o => o.id === id) || {}, a = O();
  if (a.type !== 'mesh' || !a.mesh || !a.mesh.uv) return [];
  const of = k => (k === 'image' ? O().image : O().maps && O().maps[k]), row = mk('div', { className: 'f3p-pics' });
  const set = (k, v) => {
    checkpoint();
    const o = O();
    if (k === 'image') { if (v) o.image = v; else delete o.image; } else {
      o.maps = { ...(o.maps || {}) };
      if (v) { o.maps[k] = { ...v, ...(k === 'rough' || k === 'metal' ? { ch: 'r' } : {}) }; if (k === 'rough') o.rough = 1; if (k === 'metal') o.metal = 1; if (k === 'emit') o.emissive = o.emissive || '#ffffff'; }
      else { delete o.maps[k]; if (k === 'metal') o.metal = 0; if (k === 'emit') delete o.emissive; if (!Object.keys(o.maps).length) delete o.maps; }
    }
    f3dCache.clear(); f3dChanged(); renderProps();
  };
  const pick = k => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async () => { const f = i.files[0], p = f && await f3dStorePicture(f); if (p) set(k, { id: p.id, name: f.name.slice(0, 60) }); else if (f) toast('Could not read ' + f.name); }; i.click(); };
  for (const [k, label, title] of F3P_PICS) {
    const m = of(k), e = m && MEDIA.get(m.id), img = e && e.status === 'ready' && e.img;
    const b = mk('button', { type: 'button', className: 'f3p-pic' + (m ? '' : ' none'), title: title + (m ? ': ' + (m.name || 'picture') : ': none, click to choose a picture') }), c = mk('canvas', { width: 64, height: 64 });
    if (img) { const g = c.getContext('2d'), w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, q = Math.max(64 / w, 64 / h); g.drawImage(img, (64 - w * q) / 2, (64 - h * q) / 2, w * q, h * q); }
    else if (m) { if (typeof f3dPlaneImage === 'function') f3dPlaneImage({ image: m }); setTimeout(() => { if (b.isConnected && MEDIA.get(m.id)?.status === 'ready') renderProps(); }, 600); }
    b.append(c, mk('span', { textContent: label }));
    b.onclick = () => { if (!m) return pick(k); const r = b.getBoundingClientRect(); openPop([{ label: 'Replace…', run: () => pick(k) }, { label: 'Remove', run: () => set(k, null) }], r.left, r.bottom + 2); };
    row.append(b);
  }
  return [...(a.material ? [mk('div', { className: 'f3p-mat', textContent: a.material, title: 'Material' })] : []), row];
}
function f3pExtrude(K, id) {
  const { L, slider, pair } = K, S = () => (L().scene.objects.find(o => o.id === id) || {}).src || {};
  const re = () => { const o = L().scene.objects.find(x => x.id === id); if (o && o.src) o.mesh = f3dExtrudeMesh(o.src); };
  const f2 = v => (+v).toFixed(2);
  return [pair(slider('f3dsize', 'Extrude depth', 0, 2, 0.01, () => S().extrude ?? 0.1, v => { S().extrude = v; }, f2, re), slider('f3dsoft', 'Bevel', 0, 0.5, 0.005, () => S().bevelDepth ?? 0.02, v => { S().bevelDepth = v; }, f2, re))];
}
function f3pLight(K) {
  const { L, slider, pair, tog, colorRow } = K, lt = () => L().scene.light || {}, set = (k, v) => { const sc = L().scene; sc.light = { type: 'studio', strength: 1, azimuth: 45, elevation: 45, ...(sc.light || {}), [k]: v }; };      // (whole, as the loader reads it back)
  const sun = lt().type === 'sun', gr = () => L().scene.ground;
  const rows = [K.strip(tog('f3dsun', 'Sun (off: soft studio light)', () => lt().type === 'sun', v => { set('type', v ? 'sun' : 'studio'); }, () => renderProps()))];
  if (sun) rows.push(pair(slider('f3dturn', 'Sun around (degrees)', -180, 180, 1, () => lt().azimuth ?? 45, v => set('azimuth', v), v => Math.round(v) + '°'),
    slider('f3dheight', 'Sun height (degrees)', 1, 90, 1, () => lt().elevation ?? 45, v => set('elevation', v), v => Math.round(v) + '°')));
  rows.push(pair(slider('f3dstrength', 'Strength', 0, 4, 0.05, () => lt().strength ?? 1, v => set('strength', v), v => (+v).toFixed(2)),
    sun ? slider('f3dsoft', 'Softness: 0 sharp, 1 overcast', 0, 1, 0.05, () => lt().soft ?? 0.3, v => set('soft', v), v => Math.round(v * 100) + '%') : null));
  if (gr()) rows.push(pair(sun ? slider('f3dshadow', 'Floor shadow', 0, 1, 0.05, () => gr().shadow ?? 0.6, v => { gr().shadow = v; }, v => Math.round(v * 100) + '%') : null,
    slider('f3dcontact', 'Contact shadow: the soft dark right under things', 0, 1, 0.05, () => gr().contact ?? 0.6, v => { gr().contact = v; }, v => Math.round(v * 100) + '%')));
  if (sun) rows.push(colorRow('Sun colour', () => lt().color || '#ffffff', v => set('color', v)));
  if (L().scene.look !== 'rendered') rows.push(colorRow('Sky colour (shaded sides)', () => lt().sky || '#ffffff', v => set('sky', v)));      // (Rendered takes it from Lighting › Ambient colour: here it did nothing)
  const more = typeof f3pLightMore === 'function' ? f3pLightMore(K) : [];
  if (more.length) rows.push(K.strip(...more));
  return rows;
}
function f3pView(K, inside) {
  const { L, slider, pair, tog, colorRow } = K, sc = () => L().scene;
  const rows = [K.strip(tog('f3dbg', 'Background (off: see-through)', () => !!sc().background, v => { sc().background = v ? (sc().bgKeep || '#3d3d3d') : null; }, () => renderProps())),
    sc().background ? colorRow('Background colour', () => sc().background, v => { sc().background = v; sc().bgKeep = v; }) : null];
  if (L().id === M3D_ID) {      // (its shape is the camera frame's, its size what Export at 1× writes: it was the window's, whatever that was)
    const setShot = (k, v) => { sc().shot = { w: Math.round(m3dShot().w), h: Math.round(m3dShot().h), [k]: Math.round(v) }; }, px = v => Math.round(v) + ' px';
    rows.push(pair(slider('f3dview', 'Picture width: of the camera\'s picture', 16, 4096, 1, () => m3dShot().w, v => setShot('w', v), px), slider('f3dview', 'Picture height: of the camera\'s picture', 16, 4096, 1, () => m3dShot().h, v => setShot('h', v), px)));
  }
  if (inside && F3D.cam) {
    const cam = F3D.cam, apply = () => { TGCam3D.update(cam); f3dCamChanged(cam); };
    rows.push(pair(slider('f3dlens', 'Focal length (mm)', 8, 200, 1, () => cam.lens, v => { cam.lens = v; }, v => Math.round(v) + ' mm', apply),
      null));
    rows.push(K.strip(tog('f3dview', 'Orthographic', () => !!cam.ortho, v => { cam.ortho = v; apply(); }),
      tog('f3dlens', 'Lock camera to view: navigating in the camera view moves the camera', () => sc().camLock !== false, v => { sc().camLock = v; })));
  }
  return rows;
}
function f3pList(K) {
  const { L, mk } = K;
  return L().scene.objects.map(o => {
    const eye = mk('button', { type: 'button', title: o.hidden ? 'Show' : 'Hide', innerHTML: `<svg viewBox="0 0 16 16">${PI[o.hidden ? 'f3deyeoff' : 'f3deye']}</svg>` });
    eye.onclick = e => { e.stopPropagation(); checkpoint(); const x = L().scene.objects.find(y => y.id === o.id); if (x.hidden) delete x.hidden; else { x.hidden = true; F3D.sel.delete(x.id); } f3dChanged(); };
    const row = mk('div', { className: 'f3p-ob' + (F3D.sel.has(o.id) ? ' on' : '') + (F3D.active === o.id ? ' act' : '') }, mk('span', { textContent: o.name }), eye);
    row.onclick = e => { if (o.hidden) return; if (e.shiftKey || e.ctrlKey) { if (F3D.sel.has(o.id)) F3D.sel.delete(o.id); else F3D.sel.add(o.id); } else F3D.sel = new Set([o.id]); F3D.active = o.id; f3dChanged(false); };
    return row;
  });
}

/* ---------------- keeping it current ---------------- */
// while a field is dragged or typed in, Properties is not redrawn under the pointer: once it is let go
let f3pT = 0;
function f3dPropsSoon() {
  clearTimeout(f3pT);
  f3pT = setTimeout(() => {
    if (!(designing() || in3d()) || !layout.props || !layout.props.open || propGesture) return;
    const a = document.activeElement;
    if (a && lyProps.contains(a) && a.matches('input:not([type=range]):not([type=color]), select')) return;
    renderProps();
  }, 60);
}
// N: Properties opens on the frame's sections (or folds back)
function f3dPropsToggle() {
  if (!layout.props.open) { togglePanel('props', true); for (const k of ['f3d-obj', 'f3d-light']) lyFolded.delete(k); renderProps(); return; }
  const open = ['f3d-obj', 'f3d-light'].some(k => !lyFolded.has(k));
  for (const k of ['f3d-obj', 'f3d-light']) if (open) lyFolded.add(k); else lyFolded.delete(k);
  renderProps();
}
