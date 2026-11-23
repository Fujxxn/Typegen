/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): the axis a Move / Rotate / Scale is locked to, drawn as a
   bright glowing line in Blender's axis colours across the whole view, through the selection's centre, on a layer of its
   own over the frame. Shares one scope with the other app files (classic scripts, loaded in order). */

const F3D_GLOW = { x: '#ff3352', y: '#8bdc00', z: '#2890ff' };

function f3dGlowCanvas() {
  if (F3D.glow && F3D.glow.isConnected) return F3D.glow;
  const c = document.createElement('canvas');
  c.className = 'f3d-glow';
  Object.assign(c.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 });
  F3D.el.insertBefore(c, F3D.el.firstChild);
  return (F3D.glow = c);
}
function f3dClipToScreen(cam, a, b) {
  const M = cam.viewProj, h = p => TGCam3D.math.mApply(M, [p[0], p[1], p[2], 1]), e = 1e-4;
  let A = h(a), B = h(b);
  if (A[3] < e && B[3] < e) return null;
  if (A[3] < e || B[3] < e) { const t = (e - A[3]) / (B[3] - A[3]), C = A.map((v, i) => v + (B[i] - v) * t); if (A[3] < e) A = C; else B = C; }
  const s = q => [cam.w / 2 * (1 + q[0] / q[3]), cam.h / 2 * (1 - q[1] / q[3])];
  return [s(A), s(B)];
}
function f3dGlowDraw() {
  if (!F3D) return;
  const c = f3dGlowCanvas(), cam = F3D.cam, k = window.devicePixelRatio || 1, w = Math.max(1, Math.round(cam.w * k)), h = Math.max(1, Math.round(cam.h * k));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
  const lines = F3D.modal && typeof f3dModalLines === 'function' ? f3dModalLines() : null;
  if (!lines || !lines.length) return;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.lineCap = 'round';
  const reach = Math.max(cam.far, cam.dist * 100);
  for (const L of lines) {
    const s = f3dClipToScreen(cam, L.at.map((v, i) => v - L.dir[i] * reach), L.at.map((v, i) => v + L.dir[i] * reach));
    if (!s) continue;
    const col = F3D_GLOW[L.axis] || '#ffffff';
    g.save();
    g.strokeStyle = col; g.shadowColor = col;
    g.globalAlpha = 0.35; g.lineWidth = 7; g.shadowBlur = 14;
    g.beginPath(); g.moveTo(...s[0]); g.lineTo(...s[1]); g.stroke();
    g.globalAlpha = 1; g.lineWidth = 2; g.shadowBlur = 6;
    g.beginPath(); g.moveTo(...s[0]); g.lineTo(...s[1]); g.stroke();
    g.shadowBlur = 0; g.globalAlpha = 0.9; g.strokeStyle = '#ffffff'; g.lineWidth = 0.75;
    g.beginPath(); g.moveTo(...s[0]); g.lineTo(...s[1]); g.stroke();
    g.restore();
  }
  const ctr = TGCam3D.toScreen(cam, lines[0].at);
  if (ctr) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(ctr[0], ctr[1], 2.5, 0, Math.PI * 2); g.fill(); }
}

F3D_PLUGINS.push({
  tag() { f3dGlowDraw(); },
  leave(f) { if (f && f.glow) f.glow.remove(); },
});
