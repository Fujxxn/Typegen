/* Typegen app: the 3D mode (font.mode '3d'): a full-window 3D view of the project's own scene, font.scene3d, worked
   with every tool a 3D frame has. It is not a frame: the frame code (app-frame3d*.js) runs on a stand-in frame layer
   (m3dHost, id M3D_ID) that f3dLayer() returns while F3D.id === M3D_ID, and the frame-only behaviour is off there (no
   leaving, no frame box or label, the design's view untouched, Photo match off, keys always 3D). Spec:
   docs/superpowers/specs/2026-11-23-3d-mode-design.md. Shares one scope with the other app files (classic scripts). */

/* ---------------- the scene host ---------------- */
const M3D_ID = '3d';
const m3dOn = () => !!(F3D && F3D.id === M3D_ID);
// the mode's scene as a frame layer: a fresh object each call, so an undo (a new font) is always read
function m3dHost() {
  if (!font.scene3d) font.scene3d = f3dClean(M3D_EMPTY());
  return { id: M3D_ID, kind: 'frame3d', name: '3D', visible: true, locked: false, opacity: 1, x: 0, y: 0, w: 1, h: 1, scene: font.scene3d };
}
function m3dEnter() {
  if (m3dOn()) return;
  if (!TGGL3D.available()) { toast('3D mode ' + GL_OFF, 7000); return; }
  f3dEnter(m3dHost());
  if (m3dOn() && layout.props && layout.props.open) renderProps();      // (Properties was drawn before the view opened: now with its object list)
}
function m3dLeave() { if (m3dOn()) f3dLeave(); }

/* ---------------- the mode ---------------- */
// its entry in the mode registry (app-modes.js): what the mode shows and handles
defineMode('3d', {
  windows: id => id === 'props',      // (Properties only: its scene's sections)
  preset: () => '3D',
  status() {                           // its scene; no pointer position (the view has its own)
    const n = font.scene3d ? font.scene3d.objects.length : 0, s = F3D ? F3D.sel.size : 0;
    if (F3D && F3D.id === M3D_ID && (F3D.modal || F3D.hint || F3D.me)) return { sel: F3D.text.textContent, count: '', pos: '' };      // (what a move measures, a hint, Edit Mode's counts)
    return { sel: `3D · ${n} object${n === 1 ? '' : 's'}` + (s ? ` · ${s} selected` : ''), count: '', pos: '' };
  },
  picture: scale => essCanvasBlob(m3dPicture(scale), 'Nothing to show: the 3D scene is empty'),      // (Print, Copy picture)
  quickExport: () => m3dExportPNG(),
  exportButton: () => ({ label: 'Export', title: 'Export' }),      // (PNG or .glb: its menu)
  exportItems: () => [...[1, 2, 4].map(k => ({ label: `PNG at ${k}×`, kbd: k === 2 ? 'Ctrl E' : '', run: () => m3dExportPNG(k) })), m3dExportItems()[1]],      // (the sizes, as Design and Lettering have them)
  fileExports: () => m3dExportItems(),
  svg: () => toast('The 3D mode exports PNG or a .glb model'),      // (no flat vector of a scene)
  menus: (name, items) => m3dMenus(name, items),
  canvasMenu: () => {},      // (the canvas lies under its view, which has its own: f3dMenu)
  ink: fontGlyph,      // (nothing is drawn on in the mode: the current glyph, as in Font, for code that asks)
  changed: (what, cp) => glyphsChanged(what, cp),      // (the glyphs and preview kept up, as in Font; saved)
  draw: () => m3dDraw(),      // (its view draws itself over the canvas)
  fit: () => {},      // (its own camera)
  inkBox: () => null,
  toolOk: t => !DESIGN_TOOLS.includes(t),      // (no tool works on its view: the tool is only kept for leaving, by Font's rule)
  pieTools: () => [], paletteTools: () => [],      // (its tools are the view's own shelf)
  ownsPlainKeys: () => true,      // (the view takes keys without Ctrl; m3dPassKey lets the app's own through)
});
// the view opens and closes with the mode (syncMode calls this after every mode change, load and undo)
function m3dSync() {
  if (in3d() && !TGGL3D.available()) { toast('Opened in Design: 3D mode ' + GL_OFF, 7000); return setMode('design'); }      // (a project saved in 3D, on a computer without it)
  syncOptRoom();                       // (the options bar's row: the view's in the mode, the tool options' out of it)
  if (in3d() && !m3dOn()) m3dEnter();
  else if (!in3d() && m3dOn()) m3dLeave();
}
// the canvas under the view: Typegen's canvas colour, nothing of the design
function m3dDraw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = F3D_BACKDROP; ctx.fillRect(0, 0, cv.width, cv.height);
  f3dWake();      // (a paint: the view is placed every frame again for a second, app-frame3d.js)
  if (m3dOn() && F3D.cam) f3dFullDraw(m3dHost());      // (F3D.cam: not while the view is still being set up)      // (the view itself: redrawn only when its key changes, never every frame)
}
// Properties in the mode: the scene's own sections (app-frame3d-props.js), nothing of a design layer
function m3dProps() {
  const out = typeof f3dPropSections === 'function' ? f3dPropSections(m3dHost()) : [];
  lyProps.replaceChildren(...out);
  if (!out.length !== emptyPanels.has('props')) { if (out.length) emptyPanels.delete('props'); else emptyPanels.add('props'); layoutSoon(); }
}
// what the other modes put round the canvas that means nothing here: the tool options bar, the zoom button, the glyph chip
{
  const st = document.createElement('style');
  st.textContent = 'body.mode3d #optBar > :not(.f3d-bar), body.mode3d #zoomBtn, body.mode3d #glyphChip { display: none !important; }';      // (the options bar keeps only the 3D menus)
  document.head.append(st);
}

/* ---------------- app-wide controls in the mode ---------------- */
// the 3D picture: through the camera at its shot size, or the view as it is on screen; 2x, at most 4096 px a side
// [width, height, scale]: how large that picture is
const m3dShot = () => { const sc = font.scene3d; return sc && sc.shot || { w: (F3D && F3D.el.clientWidth) || 1200, h: (F3D && F3D.el.clientHeight) || 800 }; };
function m3dPx(k) {
  const sc = font.scene3d, s = sc && sc.inCam ? m3dShot() : { w: (F3D && F3D.el.clientWidth) || 1200, h: (F3D && F3D.el.clientHeight) || 800 }, fit = Math.min(1, 4096 / (Math.max(s.w, s.h) * k));
  return [Math.max(1, Math.round(s.w * k * fit)), Math.max(1, Math.round(s.h * k * fit)), k * fit];
}
function m3dPicture(k = 2) {
  const sc = font.scene3d;
  if (!sc || !sc.objects.some(o => !o.hidden)) return null;
  const cam = sc.inCam ? sc.camera : (m3dOn() ? f3dState(F3D.cam) : sc.view || sc.camera);
  const [pw, ph, scale] = m3dPx(k);
  const gcv = TGGL3D.render(sc, cam, pw, ph, { scale });
  if (!gcv) return null;
  const c = document.createElement('canvas'); c.width = pw; c.height = ph;
  c.getContext('2d').drawImage(gcv, 0, 0);
  return c;
}
// Export: the picture as PNG, or the model as .glb (f3dExportGLB)
function m3dExportPNG(k = 2) {
  const c = m3dPicture(k);
  if (!c) return toast(font.scene3d && font.scene3d.objects.some(o => !o.hidden) ? '3D export needs WebGL 2' : 'Nothing to export');
  const name = fileBase() + '-3d.png';
  c.toBlob(b => { if (b) { download(b, name, 'image/png'); toast(`Exported ${c.width} × ${c.height} px to ${name}`); } }, 'image/png');
}
const m3dExportItems = () => [{ label: 'Export PNG', kbd: 'Ctrl E', run: () => m3dExportPNG() }, { label: 'Export model (.glb)', run: f3dExportGLB }];
// menus: only what means something with no design or glyphs in view (File: projects, snapshots, print, the mode's
// exports; Edit: undo, history, preferences; View: full screen); Window and Help as they are
const M3D_MENU_KEEP = { file: /^(Open project|Save project|Take snapshot|Restore snapshot|Export PNG|Export model|Print)/, edit: /^(Undo|Redo|History|Preferences)/, view: /^Full screen/ };
function m3dMenus(name, items) {      // its menus hook: the rows kept, File's own first (its exports are its fileExports)
  if (!M3D_MENU_KEEP[name]) return items;
  const out = items.filter(i => i === 'sep' || (i && M3D_MENU_KEEP[name].test(i.label || '')));
  if (name === 'file') out.unshift({ label: 'New 3D scene', run: m3dNew }, { label: 'Import model (.obj, .glb, .fbx)…', run: f3dImportPick }, 'sep', { label: 'Place in design', run: m3dPlace }, 'sep');      // (it was only in the Object and right-click menus, and the search did not know it)
  return out.filter((i, k, a) => i !== 'sep' || (k > 0 && k < a.length - 1 && a[k - 1] !== 'sep'));
}
// keys the 3D view lets through to the app in the mode (cam3d attach passKey): open, export, palette, preferences,
// save as, snapshot, full screen, the Command deck (F4); everything else stays the view's
const m3dPassKey = e => {
  if (e.key === 'F11' || e.key === 'F4' || (e.key === 'Escape' && !$('#help').hidden)) return true;
  if (!(e.ctrlKey || e.metaKey)) return false;
  const k = e.key.toLowerCase();
  return ['o', 'e', 'p', 'k'].includes(k) && !e.shiftKey && !e.altKey || k === 's' && (e.shiftKey || e.altKey);
};

/* ---------------- between the mode and the design: copies both ways ---------------- */
// objects copied with fresh ids (a link to a design layer, o.src.layer, and a plane's picture, o.image, are kept)
const m3dCopyObjects = objs => structuredClone(objs).map(o => ({ ...o, id: f3dId() }));
// a scene as it goes across: Photo match's floor never does (scene.match / scene.ground belong to their frame)
function m3dSceneCopy(sc) { const s = structuredClone(sc); delete s.match; delete s.ground; s.objects = m3dCopyObjects(sc.objects); return s; }
// Place in design: a new 3D frame holding a copy of the scene, looking through the camera; with no camera view in
// use, what is on screen becomes the frame's camera. The frame takes the shot's shape. One undo step
function m3dPlace() {
  const sc = font.scene3d;
  if (!sc || !sc.objects.length) return toast('Nothing to place: the scene is empty');
  checkpoint();
  if (!sc.shot) sc.shot = { w: (F3D && F3D.el.clientWidth) || 480, h: (F3D && F3D.el.clientHeight) || 320 };
  const s = m3dSceneCopy(sc);
  if (!sc.inCam) s.camera = structuredClone(m3dOn() ? f3dState(F3D.cam) : sc.view || sc.camera);
  delete s.view; s.inCam = true; s.camLock = true;
  setMode('design');
  const wpx = Math.min(480, cw * 0.5), w = wpx / view.z, h = w * sc.shot.h / sc.shot.w;
  const c = viewMid();
  const l = { id: layerId('F'), kind: 'frame3d', name: '3D frame', visible: true, locked: false, opacity: 1, x: c[0] - w / 2, y: c[1] - h / 2, w, h, scene: f3dClean(s) };
  insertLayer(l); placeInSight([l]);
  setTool('move'); selectLayer(l.id);
  renderLayers(); scheduleSave(); draw();
  toast('Placed the 3D scene in the design as a 3D frame');
}
// Replace / Add to it / Cancel (Esc)
function m3dAsk(n) {
  return new Promise(res => {
    const d = document.createElement('dialog');
    d.className = 'ask';
    d.innerHTML = '<form method="dialog"><p></p><div class="dlg-actions"><button value="">Cancel</button><button value="add">Add to it</button><button value="replace" class="primary">Replace</button></div></form>';
    d.querySelector('p').textContent = `The 3D mode's scene has ${n} object${n === 1 ? '' : 's'}. Replace it with this frame's scene, or add the frame's objects to it?`;
    d.addEventListener('close', () => { const v = d.returnValue; d.remove(); res(v === 'replace' || v === 'add' ? v : null); });
    document.body.append(d);
    d.showModal();
    d.querySelector('button[value="replace"]').focus();
  });
}
// Open in 3D mode: the frame's objects into the mode's scene (an empty scene is replaced without asking); Replace also
// takes its camera (as the view to start from), light and background. The frame is left as it was. One undo step
async function m3dOpenFrame(l) {
  if (!l || l.kind !== 'frame3d' || !l.scene) return;
  if (!TGGL3D.available()) return toast('3D mode ' + GL_OFF, 7000);
  const n = font.scene3d ? font.scene3d.objects.length : 0;
  const how = n ? await m3dAsk(n) : 'replace';
  if (!how) return;
  if (F3D) f3dLeave();
  checkpoint();
  if (how === 'replace') {
    const s = m3dSceneCopy(l.scene);
    s.view = structuredClone(f3dPlug('camera', l) || l.scene.camera); s.inCam = false; s.camLock = false;
    font.scene3d = f3dClean(s);
  } else {
    if (!font.scene3d) font.scene3d = f3dClean(M3D_EMPTY());
    font.scene3d.objects.push(...m3dCopyObjects(l.scene.objects));
  }
  if (!in3d()) setMode('3d'); else m3dSync();
  scheduleSave();
  toast(how === 'replace' ? 'Opened the frame in the 3D mode' : `Added ${l.scene.objects.length} object${l.scene.objects.length === 1 ? '' : 's'} to the 3D mode`);
}
// the rows: in the view's right-click and Object menus, Place in design; inside a frame, Open in 3D mode
F3D_PLUGINS.push({
  name: '3D mode',
  menu() { return m3dOn() ? [{ label: 'Place in design', run: m3dPlace }, { label: 'Rasterize into the design', run: rasterToDesign }] : [{ label: 'Open in 3D mode', run: () => m3dOpenFrame(f3dLayer()) }]; },
  objectMenu() { return this.menu(); },
});
// File › New 3D scene: the mode's scene back to Blender's cube (one undo step; the design and the font are untouched)
function m3dNew() {
  checkpoint();
  m3dLeave();
  font.scene3d = f3dClean(M3D_EMPTY());
  if (in3d()) m3dEnter();
  scheduleSave(); draw();
}
