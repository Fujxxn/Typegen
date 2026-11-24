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
}
function m3dLeave() { if (m3dOn()) f3dLeave(); }
