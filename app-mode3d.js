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
  if (!TGGL3D.available()) { toast('3D mode needs WebGL 2'); return; }
  f3dEnter(m3dHost());
  if (m3dOn() && layout.props && layout.props.open) renderProps();      // (Properties was drawn before the view opened: now with its object list)
}
function m3dLeave() { if (m3dOn()) f3dLeave(); }

/* ---------------- the mode ---------------- */
// the view opens and closes with the mode (syncMode calls this after every mode change, load and undo)
function m3dSync() {
  syncOptRoom();                       // (the options bar's row: the view's in the mode, the tool options' out of it)
  if (in3d() && !m3dOn()) m3dEnter();
  else if (!in3d() && m3dOn()) m3dLeave();
}
// the canvas under the view: Blender's grey, nothing of the design
function m3dDraw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#3d3d3d'; ctx.fillRect(0, 0, cv.width, cv.height);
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
  st.textContent = 'body.mode3d #optBar, body.mode3d #zoomBtn, body.mode3d #glyphChip { display: none !important; }';
  document.head.append(st);
}
