/* Typegen app: Photo Floor (was Photo match; what Blender's fSpy does), a 3D frame plugin. Started from menus: File › New
   Photo Floor…, the frame's own Photo Floor menu (its top row), right-click a picture or inside a frame; Properties shows
   its settings only while it is on. It gives a picture a floor: pin the corners of a real rectangle on the
   picture's floor (or two pairs of floor lines at right angles), enter its width, and the frame's camera is fitted to
   the picture (photomatch.js). The frame then sees through to the picture under it, objects stand on the floor
   (z = 0), Move slides them along it, and the floor catches their sun shadow and a soft contact shadow (gl3d.js).
   Start: right-click a picture › Photo match (a frame over it), or inside a frame: right-click › Photo match.
   The pins show while the sidebar's (N) Photo tab is open. Data: scene.match (pins, size, focal), scene.ground
   (shadow, contact), scene.light.soft. Registers itself in F3D_PLUGINS (app-frame3d.js); shares the app scope. */

/* ---------------- data ---------------- */
const PM_DEF = { mode: 'quad', W: 4, D: 4, lockD: false, autoF: true, fov: 50, scaleBy: 'width', camH: 1.6 };
function pmClean(m) {
  if (!m || typeof m !== 'object') return null;
  const n = (v, d, lo, hi) => Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d;
  const pt = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) ? [+(+p[0]).toFixed(5), +(+p[1]).toFixed(5)] : null;
  const corners = Array.isArray(m.corners) && m.corners.length === 4 ? m.corners.map(pt) : null;
  const out = {
    mode: m.mode === 'lines' ? 'lines' : 'quad', corners: corners && corners.every(Boolean) ? corners : TGPhotoMatch.defaultCorners(),
    W: n(m.W, 4, 0.01, 1e4), D: n(m.D, 4, 0.01, 1e4), lockD: !!m.lockD, autoF: m.autoF !== false, fov: n(m.fov, 50, 5, 120),
    scaleBy: m.scaleBy === 'height' ? 'height' : 'width', camH: n(m.camH, 1.6, 0.01, 1e4),
  };
  const lines = Array.isArray(m.lines) && m.lines.length === 4 ? m.lines.map(L => Array.isArray(L) && L.length === 2 ? L.map(pt) : null) : null;
  if (lines && lines.every(L => L && L.every(Boolean))) out.lines = lines;
  return out;
}
const pmOn = l => !!(l && l.kind === 'frame3d' && l.scene && l.scene.match);
const pmCache = new Map();      // layer id -> { key, r, cam, warm }
// the fitted camera for a frame (null when the pins fit no camera)
function pmSolve(l) {
  if (!pmOn(l)) return null;
  const m = l.scene.match, w = Math.max(1e-6, l.w), h = Math.max(1e-6, l.h), key = JSON.stringify(m) + '|' + (w / h).toFixed(6);
  const c = pmCache.get(l.id);
  if (c && c.key === key) return c;
  let px = m.corners.map(p => [p[0] * w, p[1] * h]);
  if (m.mode === 'lines' && m.lines) { const k = TGPhotoMatch.cornersFromLines(m.lines.map(L => L.map(p => [p[0] * w, p[1] * h])), w, h); if (k) px = k; }
  const r = TGPhotoMatch.solve({ corners: px, w, h, W: m.W, D: m.D, lockD: m.lockD, autoF: m.autoF, fov: m.fov, scaleBy: m.scaleBy, camHeight: m.camH, last: c && c.warm });
  const out = { key, r: r && isFinite(r.f) ? r : null, px, cam: null, warm: r ? r.warm : c && c.warm };
  if (out.r) out.cam = TGPhotoMatch.camera(out.r);
  pmCache.set(l.id, out);
  return out;
}
// after a change to the pins or sizes: the frame's camera follows, and so does the view while looking through it
function pmApply(l = f3dLayer()) {
  const s = pmSolve(l);
  if (!s || !s.cam) return s;
  l.scene.camera = { ...s.cam };
  if (F3D && F3D.id === l.id && l.scene.inCam !== false && F3D.cam) { Object.assign(F3D.cam, s.cam, { axis: null }); TGCam3D.update(F3D.cam); }
  return s;
}

/* ---------------- start, stop ---------------- */
function pmStart() {
  const l = f3dLayer();
  if (!l) return;
  checkpoint();
  const L = f3dLayer(), sc = L.scene;
  if (!sc.match) sc.match = pmClean({ ...PM_DEF });
  sc.ground = sc.ground || { shadow: 0.6, contact: 0.6 };
  sc.light = { strength: 1, azimuth: 35, elevation: 50, soft: 0.3, ...(sc.light || {}), type: 'sun' };
  sc.background = null; sc.inCam = true; sc.camLock = true;
  for (const o of sc.objects) pmToGround(o, true);
  pmApply(L);
  f3dChanged(); pmShowSection();
  f3dHint('Drag the four corners onto a rectangle on the floor, then enter its size');
}
function pmStop() {
  checkpoint();
  const sc = f3dLayer().scene;
  delete sc.match; delete sc.ground;
  pmCache.delete(F3D.id);
  f3dChanged(); f3dPropsSoon();
}
// a picture layer's menu: a new 3D frame over the picture, matched to it
function pmFromPicture(pic) {
  if (!designing() || !pic) return;
  selectLayer(pic.id);
  const b = boxOf(pic);
  checkpoint();
  inStep(() => {                         // (the frame, the floor and the light: one undo step)
    newFrame3d({ x: b.x, y: b.y, w: b.w, h: b.h });
    const l = f3dLayer();
    if (!l) return;
    l.name = 'Photo Floor';
    const cube = l.scene.objects[0];
    if (cube) cube.scale = [0.5, 0.5, 0.5];
    pmStart();
    pmLightFromPicture();      // (a picture's own light colours, when it has loaded)
  });
}
// a photo from a file, or dropped on the frame: it goes under the frame, as wide as the frame, and the frame takes the
// photo's shape (same centre), so the photo fills it exactly; Photo match starts when it is off
function pmUploadPick() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*,.heic,.heif,.dng,.tif,.tiff' });
  input.addEventListener('change', () => { if (input.files[0]) pmUpload(input.files[0]); });
  input.click();
}
async function pmUpload(file) {
  const l = f3dLayer() || selMedia();
  if (!l || l.kind !== 'frame3d' || !file || !/^image\/|\.(heic|heif|dng|tiff?)$/i.test(file.type + ' ' + file.name)) return false;
  const id = l.id;
  if (F3D) f3dLeave();
  selectLayer(id);
  const before = new Set(font.design.layers.map(x => x.id));
  await addMediaFiles([file], [l.x + l.w / 2, l.y + l.h / 2]);
  const ls = font.design.layers, pic = ls.find(x => !before.has(x.id) && x.kind === 'media'), fr = layerById(id);
  if (!pic || !fr) return false;
  if (pic.media.type !== 'image') { toast('Photo Floor needs a still picture'); return false; }
  const cx = fr.x + fr.w / 2, cy = fr.y + fr.h / 2, h = fr.w * pic.media.ph / pic.media.pw;
  Object.assign(fr, { y: cy - h / 2, h });
  Object.assign(pic, { x: fr.x, y: fr.y, w: fr.w, h });
  ls.splice(ls.indexOf(pic), 1); ls.splice(ls.indexOf(fr), 0, pic);      // (just under the frame)
  if (fr.scene.match) pmCache.delete(id);
  selectLayer(id); renderLayers(); scheduleSave(); draw();
  f3dEnter(fr);
  if (!F3D || F3D.id !== id) return false;
  inStep(() => {                         // (part of the photo's own step)
    if (!fr.scene.match) pmStart(); else { pmApply(fr); f3dChanged(); }
    pmLightFromPicture();
  });
  return true;
}
const pmPicItem = l => l && l.kind === 'media' && l.media && l.media.type === 'image' && !l.locked && designing()
  && { label: 'Photo Floor: stand 3D objects on this photo…', hint: 'Photo match: pin a rectangle on the floor; 3D objects stand on it, with shadows', run: () => pmFromPicture(l) };
// File › New Photo Floor: on the selected picture, else a new frame that asks for a photo
function pmNew() {
  const l = selMedia();
  if (l && l.kind === 'media' && l.media && l.media.type === 'image') return pmFromPicture(l);
  newFrame3d();
  if (f3dLayer()) pmUploadPick();
}
// rest an object on the floor (only = lift it only when it sinks below)
function pmToGround(o, only) {
  const b = TGGL3D.bounds([o]);
  if (!b || (only && b[0][2] >= -1e-6)) return;
  o.pos[2] -= b[0][2];
}

/* ---------------- the pins ---------------- */
const PM_LINE_COL = ['#ff7a7a', '#ff7a7a', '#62b0ff', '#62b0ff'];
// the shot's rectangle in the frame's px (the full-screen view draws it inside a larger viewport: app-frame3d.js f3dShot)
const pmShot = () => typeof f3dShot === 'function' ? f3dShot() : { x: 0, y: 0, w: F3D.el.clientWidth, h: F3D.el.clientHeight };
// the pins show while the Photo match section is open in Properties, looking through the matched camera
const pmPinning = () => !!(F3D && pmOn(f3dLayer()) && f3dLayer().scene.inCam !== false && layout.props && layout.props.open && !lyFolded.has('f3d-photo'));
function pmHandles(m) {
  if (m.mode === 'lines') return (m.lines || []).flatMap((L, i) => L.map((p, j) => ({ p, li: i, ei: j })));
  return m.corners.map((p, i) => ({ p, ci: i }));
}
function pmEnsureLines(m) { if (!m.lines) m.lines = TGPhotoMatch.linesFromCorners(m.corners); }
// redrawn when anything it shows changes (pins, size, the sidebar's tab, the frame's size), checked every frame while inside
function pmLoop() {
  if (!F3D) return;
  const l = f3dLayer(), S = pmShot(), key = pmPinning() ? [JSON.stringify(l.scene.match), l.w / l.h, F3D.el.clientWidth, F3D.el.clientHeight, S.x, S.y, S.w, S.h,
    JSON.stringify(F3D.pmHot || null), JSON.stringify(F3D.pmSun || null), JSON.stringify(l.scene.camera)].join('|') : '';
  if (key !== F3D.pmKey) { F3D.pmKey = key; pmOverlay(); }
  F3D.pmRaf = requestAnimationFrame(pmLoop);
}
function pmOverlay() {
  if (!F3D) return;
  const on = pmPinning();
  if (!on) { if (F3D.pmSvg) { F3D.pmSvg.remove(); F3D.pmSvg = null; } return; }
  if (!F3D.pmSvg) {
    F3D.pmSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.assign(F3D.pmSvg.style, { position: 'absolute', pointerEvents: 'none', overflow: 'visible', zIndex: 2 });      // (above the sidebar: pins under it stay in reach)
    F3D.el.appendChild(F3D.pmSvg);
  }
  const l = f3dLayer(), m = l.scene.match, S = pmShot(), W = S.w, H = S.h, s = pmSolve(l), r = s && s.r;      // (drawn over the shot: the whole frame, or its rectangle at full screen)
  Object.assign(F3D.pmSvg.style, { left: S.x + 'px', top: S.y + 'px', width: W + 'px', height: H + 'px' });
  const P = p => [p[0] * W, p[1] * H], kx = W / l.w, ky = H / l.h, PX = p => [p[0] * kx, p[1] * ky];
  // lines and labels stop at the sidebar; the pins (drawn last, unclipped) show and take presses over it
  const clipW = Math.max(0, F3D.el.clientWidth - S.x);
  let g = `<defs><clipPath id="pmClip"><rect x="${-S.x}" y="${-S.y}" width="${clipW + S.x}" height="${F3D.el.clientHeight}"/></clipPath></defs><g clip-path="url(#pmClip)">`;
  if (r) {
    const hz = TGPhotoMatch.horizon(r);
    if (hz) { const [a, b] = hz.map(PX); g += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#ffb547" stroke-opacity=".8" stroke-dasharray="8 6"/>`; }
  }
  const C = s ? s.px.map(PX) : m.corners.map(P);
  g += `<polygon points="${C.map(c => c.join(',')).join(' ')}" fill="rgba(13,153,255,.10)" stroke="#0d99ff" stroke-width="${m.mode === 'lines' ? 1 : 1.6}" ${m.mode === 'lines' ? 'stroke-opacity=".45"' : ''}/>`;
  if (r && r.err > 2.5) g += `<polygon points="${r.proj.filter(Boolean).map(p => PX(p).join(',')).join(' ')}" fill="none" stroke="#fff" stroke-width="1.4" stroke-dasharray="6 4"/>`;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], lbl = (p, t, anchor = 'middle') => `<text x="${p[0]}" y="${p[1]}" fill="#fff" font-size="11" font-family="Inter, system-ui, sans-serif" text-anchor="${anchor}" dominant-baseline="middle" paint-order="stroke" stroke="rgba(0,0,0,.75)" stroke-width="3">${t}</text>`;
  const Wv = r ? r.W : m.W, Dv = r ? r.D : m.D, m1 = mid(C[0], C[1]), m2 = mid(C[1], C[2]);
  g += lbl([m1[0], m1[1] - 12], `W ${Wv.toFixed(2)} m`) + lbl([m2[0] + 10, m2[1]], `D ${Dv.toFixed(2)} m${m.lockD ? '' : ' (solved)'}`, 'start');
  if (m.mode === 'lines' && m.lines) {
    m.lines.forEach((L, i) => {
      const [a, b] = L.map(P), dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, E = Math.max(W, H) * 3;
      g += `<line x1="${a[0] - dx / n * E}" y1="${a[1] - dy / n * E}" x2="${b[0] + dx / n * E}" y2="${b[1] + dy / n * E}" stroke="${PM_LINE_COL[i]}" stroke-opacity=".35" stroke-dasharray="5 5"/>`;
      g += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${PM_LINE_COL[i]}" stroke-width="2.4" stroke-linecap="round"/>`;
    });
  }
  g += pmSunMarks(S) + '</g>';
  const hot = F3D.pmHot;
  if (!F3D.pmSun) for (const h of pmHandles(m)) {
    const [x, y] = P(h.p), on2 = hot && hot.li === h.li && hot.ei === h.ei && hot.ci === h.ci;
    g += `<circle cx="${x}" cy="${y}" r="7" style="pointer-events:all;cursor:crosshair" fill="${on2 ? 'rgba(13,153,255,.45)' : 'rgba(20,20,20,.45)'}" stroke="${h.li != null ? PM_LINE_COL[h.li] : '#0d99ff'}" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="1.5" fill="#fff"/>`;
    if (h.ci != null) g += lbl([x + 11, y - 11], String(h.ci + 1));
  }
  F3D.pmSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  F3D.pmSvg.innerHTML = g;
}
const pmSegDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
function pmHit(xy) {
  const l = f3dLayer(), m = l.scene.match, S = pmShot(), W = S.w, H = S.h, P = p => [S.x + p[0] * W, S.y + p[1] * H];
  let best = null, bd = 12;
  for (const h of pmHandles(m)) { const q = P(h.p), d = Math.hypot(q[0] - xy[0], q[1] - xy[1]); if (d < bd) { bd = d; best = h; } }
  if (best) return best;
  if (m.mode === 'lines' && m.lines) for (let i = 0; i < 4; i++) { const [a, b] = m.lines[i].map(P); if (pmSegDist(xy, a, b) < 6) return { li: i, whole: true }; }
  return null;
}
/* ----- the magnifier: the canvas under the pointer, four times, while a pin is dragged ----- */
function pmLoupe(e) {
  if (!F3D) return;
  if (!e) { if (F3D.pmLoupe) F3D.pmLoupe.style.display = 'none'; return; }
  let lp = F3D.pmLoupe;
  if (!lp) {
    lp = F3D.pmLoupe = document.createElement('canvas');
    lp.width = lp.height = 240;
    Object.assign(lp.style, { position: 'absolute', width: '120px', height: '120px', borderRadius: '50%', border: '2px solid #0d99ff', boxShadow: '0 6px 20px rgba(0,0,0,.5)', pointerEvents: 'none', zIndex: 6, background: '#000' });
    cv.parentElement.appendChild(lp);
  }
  const r = cv.getBoundingClientRect(), k = cv.width / Math.max(1, r.width), sx = (e.clientX - r.left) * k, sy = (e.clientY - r.top) * k, half = 15 * k;
  const g = lp.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#000'; g.fillRect(0, 0, 240, 240);
  g.drawImage(cv, sx - half, sy - half, half * 2, half * 2, 0, 0, 240, 240);
  if (F3D.vp && F3D.fit) g.drawImage(F3D.vp, sx - half - (F3D.el.offsetLeft - cv.offsetLeft) * k, sy - half - (F3D.el.offsetTop - cv.offsetTop) * k, half * 2, half * 2, 0, 0, 240, 240);
  // (the photo itself, over the 3D objects that stand on it: the corner looked for is often behind one)
  const l = f3dLayer(), pic = pmPicture(l), im = pic && !pic.rot && !pic.skx && !pic.sky && !pic.warp && !pic.mesh && !pic.flipX && !pic.flipY && MEDIA.get(pic.media.id), src = im && im.status === 'ready' && im.img;
  if (src) {
    const s = pmShot(), fr = F3D.el.getBoundingClientRect(), u = l.w / s.w, x = l.x + (e.clientX - fr.left - s.x) * u, y = l.y + (e.clientY - fr.top - s.y) * u;      // (the pointer on the design)
    const kx = src.width / pic.w, ky = src.height / pic.h;
    g.fillStyle = '#1e1e1e'; g.fillRect(0, 0, 240, 240);
    g.drawImage(src, (x - 15 * u - pic.x) * kx, (y - 15 * u - pic.y) * ky, 30 * u * kx, 30 * u * ky, 0, 0, 240, 240);
  }
  g.strokeStyle = '#0d99ff'; g.lineWidth = 2; g.beginPath(); g.moveTo(120, 96); g.lineTo(120, 144); g.moveTo(96, 120); g.lineTo(144, 120); g.stroke();
  const px = cv.offsetLeft + e.clientX - r.left, py = cv.offsetTop + e.clientY - r.top, up = py - 150 > cv.offsetTop;
  Object.assign(lp.style, { display: 'block', left: (px - 60) + 'px', top: (up ? py - 150 : py + 30) + 'px' });
}

/* ----- the sun from a shadow in the picture: three clicks (an upright thing's foot, its top, the tip of its shadow) ----- */
// the sun is where the shadow's tip sees the top: its direction and height are set so 3D shadows fall like the picture's
function pmSunStart() {
  if (!pmOn(f3dLayer())) return;
  pmShowSection();
  F3D.pmSun = { pts: [], hover: null };
  f3dHint('Sun from a shadow: click the foot of something upright in the picture (right-click: cancel)');
}
function pmFloorAt(xy) {
  const ray = TGCam3D.rayAt(F3D.cam, xy[0], xy[1]);
  if (ray.dir[2] > -1e-6) return null;
  const t = -ray.from[2] / ray.dir[2];
  return [ray.from[0] + ray.dir[0] * t, ray.from[1] + ray.dir[1] * t, 0];
}
// the point straight above the foot b nearest the pointer's ray
function pmAbove(b, xy) {
  const ray = TGCam3D.rayAt(F3D.cam, xy[0], xy[1]), d = ray.dir, w0 = [ray.from[0] - b[0], ray.from[1] - b[1], ray.from[2] - b[2]];
  const B = d[2], C = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], D = w0[2], E = d[0] * w0[0] + d[1] * w0[1] + d[2] * w0[2], den = C - B * B;
  if (Math.abs(den) < 1e-12) return null;
  const s = (C * D - B * E) / den;
  return s > 1e-6 ? [b[0], b[1], s] : null;
}
function pmSunPoint(xy) { const P = F3D.pmSun.pts; return P.length === 1 ? pmAbove(P[0], xy) : pmFloorAt(xy); }
const PM_SUN_HINTS = ['Click the foot of something upright in the picture (a post, a corner, a person’s feet)', 'Click its top, straight above', 'Click the tip of its shadow on the floor'];
function pmSunPointer(type, e, xy) {
  const st = F3D.pmSun;
  if (type === 'down' && e.button === 2) { F3D.pmSun = null; F3D.noMenu = true; f3dHint('Sun from a shadow: cancelled'); return true; }
  if (type === 'move') { st.hover = pmSunPoint(xy); return true; }
  if (type !== 'down' || e.button !== 0) return type === 'up';
  const p = pmSunPoint(xy);
  if (!p) { f3dHint(st.pts.length === 1 ? 'Click above the foot' : 'Click on the floor, below the horizon'); return true; }
  st.pts.push(p); st.hover = null;
  if (st.pts.length < 3) { f3dHint(PM_SUN_HINTS[st.pts.length]); return true; }
  const [, top, tip] = st.pts, d = [top[0] - tip[0], top[1] - tip[1], top[2] - tip[2]], n = Math.hypot(...d);
  F3D.pmSun = null;
  if (n < 1e-9 || d[2] <= 0) { f3dHint('That shadow can’t come from a sun above the floor'); return true; }
  checkpoint();
  const sc = f3dLayer().scene, az = Math.atan2(d[1], d[0]) * 180 / Math.PI, el = Math.asin(d[2] / n) * 180 / Math.PI;
  sc.light = { ...(sc.light || {}), type: 'sun', azimuth: +az.toFixed(1), elevation: +Math.max(1, el).toFixed(1) };
  f3dChanged();
  f3dHint(`Sun set: ${az.toFixed(0)}° around, ${el.toFixed(0)}° high`);
  return true;
}
function pmSunMarks(S) {
  const st = F3D.pmSun;
  if (!st) return '';
  const pts = [...st.pts, ...(st.hover ? [st.hover] : [])], at = p => { const s = TGCam3D.toScreen(F3D.cam, p); return s ? [s[0] - S.x, s[1] - S.y] : null; };
  const q = pts.map(at);
  let g = '';
  const line = (a, b, col, dash) => a && b ? `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col}" stroke-width="2" ${dash ? 'stroke-dasharray="6 4"' : ''}/>` : '';
  if (q.length > 1) g += line(q[0], q[1], '#62b0ff');                 // upright
  if (q.length > 2) g += line(q[0], q[2], '#333', true) + line(q[2], q[1], '#ffd54a', true);      // shadow, sun ray
  q.forEach((p, i) => { if (p) g += `<circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="${['#62b0ff', '#62b0ff', '#ffd54a'][i]}" stroke="#000" stroke-width="1"/>`; });
  return g;
}

function pmPointer(type, e, xy) {
  if (!pmPinning()) { if (F3D && F3D.pmDrag) { F3D.pmDrag = null; pmLoupe(null); } if (F3D) F3D.pmSun = null; return false; }
  if (F3D.pmSun) return pmSunPointer(type, e, xy);
  const S = pmShot(), W = S.w, H = S.h, f = [(xy[0] - S.x) / W, (xy[1] - S.y) / H];
  if (type === 'down') {
    if (e.button !== 0) return false;
    const h = pmHit(xy);
    if (!h) return false;
    checkpoint();
    const m = f3dLayer().scene.match;
    F3D.pmDrag = { h, from: f, orig: JSON.parse(JSON.stringify(m.mode === 'lines' ? m.lines : m.corners)), fine: false };
    try { F3D.el.setPointerCapture(e.pointerId); } catch (err) { }
    return true;
  }
  if (type === 'move') {
    const d = F3D.pmDrag;
    if (!d) {
      const h = pmHit(xy), was = F3D.pmHot;
      F3D.pmHot = h; F3D.el.style.cursor = h ? (h.whole ? 'move' : 'crosshair') : '';
      if (!!h !== !!was || (h && was && (h.ci !== was.ci || h.li !== was.li || h.ei !== was.ei))) pmOverlay();
      return false;
    }
    const k = e.shiftKey ? 0.2 : 1, dx = (f[0] - d.from[0]) * k, dy = (f[1] - d.from[1]) * k, m = f3dLayer().scene.match, cl = v => Math.max(-0.5, Math.min(1.5, v));
    if (m.mode === 'lines') {
      const L = JSON.parse(JSON.stringify(d.orig));
      if (d.h.whole) L[d.h.li] = L[d.h.li].map(p => [cl(p[0] + dx), cl(p[1] + dy)]);
      else L[d.h.li][d.h.ei] = [cl(L[d.h.li][d.h.ei][0] + dx), cl(L[d.h.li][d.h.ei][1] + dy)];
      m.lines = L;
      const l = f3dLayer(), k2 = TGPhotoMatch.cornersFromLines(L.map(S => S.map(p => [p[0] * l.w, p[1] * l.h])), l.w, l.h);
      if (k2) m.corners = k2.map(p => [+(p[0] / l.w).toFixed(5), +(p[1] / l.h).toFixed(5)]);
    } else {
      const c = d.orig[d.h.ci];
      m.corners[d.h.ci] = [cl(c[0] + dx), cl(c[1] + dy)];
    }
    pmApply(); f3dChanged(false); pmOverlay(); pmLoupe(e);
    return true;
  }
  if (type === 'up' && F3D.pmDrag) {
    F3D.pmDrag = null; pmLoupe(null);
    try { F3D.el.releasePointerCapture(e.pointerId); } catch (err) { }
    scheduleSave(); renderLayers();
    return true;
  }
  return false;
}

/* ---------------- the sidebar's Photo tab ---------------- */
/* ---------------- Properties: the Photo match section ---------------- */
Object.assign(PI, {
  pmphoto: '<rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="M2.5 11 6 7.5l2.5 2.5L10 8.5l3.5 3"/>',
  pmup: '<path d="M8 10.5V2.5M5 5.5l3-3 3 3"/><path d="M2.5 10v3h11v-3"/>',
  pmshadow: '<circle cx="11.5" cy="4" r="1.8"/><path d="M4 13V6M4 13l6 0" /><path d="M4 6l7.5-2" stroke-dasharray="1.5 1.5"/>',
  pmreset: '<path d="M3 8a5 5 0 1 0 1.5-3.6"/><path d="M3 2.5v2.6h2.6"/>',
  pmfloor: '<path d="M2 12.5h12"/><rect x="5.5" y="5" width="5" height="5" rx=".5"/><path d="M8 3v1.5" />',
  pmoff: '<path d="M4 4l8 8M12 4l-8 8"/>',
  pmlines: '<path d="M2 5h12M2 11h12M5 2v12M11 2v12" opacity=".9"/>',
  pmdepth: '<path d="M3 12.5 7 4.5h6l-4 8z"/>',
  pmfocal: '<path d="M2 8h3M11 8h3"/><circle cx="8" cy="8" r="3"/><path d="M8 5v6"/>',
  pmcam: '<rect x="2" y="5" width="9" height="7" rx="1"/><path d="M11 7.5 14 6v5l-3-1.5M6.5 2.5v2.5"/>',
  pmread: '<path d="M2.5 13.5 9 7M9 7l1.5-1.5 2 2L11 9zM10.5 5.5 12 4l2 2-1.5 1.5"/>',
});
// the section: what is needed every time on top (the rectangle's size, how well it fits), the rest one fold away
function pmProps(l, K) {
  const { L, sec, free, slider, pair, tog, act, read, strip } = K;
  if (!pmOn(L())) return [];      // (off: started from a menu: the frame's Photo Floor menu, File › New Photo Floor, a picture's menu)
  return [sec('f3d-photo', 'Photo Floor: a floor for 3D objects, fitted to the picture', 'pmphoto', () => {
    const fr = L();
    if (!pmOn(fr)) return [];
    const m = fr.scene.match, s = pmSolve(fr), r = s && s.r, M = () => L().scene.match, re = () => { pmApply(L()); f3dTag(); };
    const rows = [pair(free('pmlines', 'Width W: corner 1 → 2 (metres)', 0.01, () => M().W, v => { M().W = Math.max(0.01, v); }, v => (+v).toFixed(2) + ' m', re),
      free('pmdepth', 'Depth D: corner 2 → 3 (metres)' + (m.lockD ? '' : ', solved'), 0.01, () => (r && !M().lockD ? r.D : M().D), v => { M().D = Math.max(0.01, v); M().lockD = true; }, v => (+v).toFixed(2) + ' m', re))];
    if (r) {
      const v = PM_view(r), col = r.err > 8 ? '#ff5d6c' : r.err > 2.5 ? '#ffb547' : '#6fd3a8';
      rows.push(read(`<b>${v.lensFF.toFixed(0)} mm</b> · camera <b>${v.height.toFixed(2)} m</b> up, <b>${v.tilt.toFixed(0)}°</b> down · fit <b style="color:${col}">${r.err.toFixed(1)} px</b>`));
      if (r.err > 2.5) rows.push(read(`No floor rectangle${m.lockD ? ' of this size' : ''} fits these pins (dashed: the nearest).` + (r.infeasible ? ' A corner may be on a curve, not a right angle.' : '') + (m.mode === 'quad' ? ' Try floor lines.' : ''), true));
      else if (r.weak) rows.push(read('Seen nearly square-on: type the depth, or the view, to pin the scale.', true));
    } else rows.push(read('These pins fit no camera above a floor.', true));
    rows.push(strip(act('pmup', 'Another photo…', pmUploadPick), act('pmshadow', 'Sun from a shadow in the picture: click a foot, its top, its shadow’s tip', pmSunStart),
      act('pmfloor', 'Selected onto the floor', pmDropSelected), act('pmreset', 'Reset the pins', () => { checkpoint(); const N = M(); N.corners = TGPhotoMatch.defaultCorners(); N.lines = TGPhotoMatch.linesFromCorners(N.corners); re(); propDone(); }),
      act('pmoff', 'Turn Photo Floor off', pmStop)));
    if (!lyFolded.has('f3d-photo-more')) {
      const t = (icon, title, get, set) => tog(icon, title, get, v => { set(v); re(); }, () => renderProps());
      rows.push(strip(t('pmlines', 'Pin with floor lines at right angles (off: a rectangle’s corners)', () => M().mode === 'lines', v => { M().mode = v ? 'lines' : 'quad'; if (v) pmEnsureLines(M()); }),
        t('pmdepth', 'Depth known (off: solved)', () => !!M().lockD, v => { M().lockD = v; }),
        t('pmfocal', 'Solve the focal length (off: type the view)', () => M().autoF !== false, v => { M().autoF = v; }),
        t('pmcam', 'Scale from the camera’s height (off: from the width)', () => M().scaleBy === 'height', v => { M().scaleBy = v ? 'height' : 'width'; })));
      rows.push(pair(M().autoF === false ? slider('pmfocal', 'View, top to bottom (degrees)', 5, 120, 0.5, () => M().fov, v => { M().fov = v; }, v => (+v).toFixed(1) + '°', re) : null,
        M().scaleBy === 'height' ? free('pmcam', 'Camera height (metres)', 0.01, () => M().camH, v => { M().camH = Math.max(0.01, v); }, v => (+v).toFixed(2) + ' m', re) : null));
    }
    const more = K.mk('button', { type: 'button', className: 'ly-tog', textContent: lyFolded.has('f3d-photo-more') ? 'More…' : 'Less', title: 'Pin with lines, depth known, focal, scale by height', onclick: () => { if (lyFolded.has('f3d-photo-more')) lyFolded.delete('f3d-photo-more'); else lyFolded.add('f3d-photo-more'); renderProps(); } });
    rows.push(strip(more));
    return rows;
  })];
}
lyFolded.add('f3d-photo-more');
// Light's colour row gets Read (from the picture) while the frame is matched
function f3pLightMore(K) { return pmOn(K.L()) ? [K.act('pmread', 'Read the light colours from the picture', pmLightFromPicture)] : []; }
// Properties shows the Photo match section, opened
function pmShowSection() {
  if (!layout.props.open) togglePanel('props', true);
  lyFolded.delete('f3d-photo');
  renderProps();
}
const PM_view = r => TGPhotoMatch.view(r);
// the picture the frame is matched to: the topmost visible still picture under it that overlaps it most
function pmPicture(l) {
  const ls = font.design.layers, i = ls.indexOf(l), b = boxOf(l);
  let best = null, area = 0;
  for (let j = i - 1; j >= 0; j--) {
    const p = ls[j];
    if (!p.visible || p.kind !== 'media' || !p.media || p.media.type !== 'image') continue;
    const q = boxOf(p), a = Math.max(0, Math.min(b.x + b.w, q.x + q.w) - Math.max(b.x, q.x)) * Math.max(0, Math.min(b.y + b.h, q.y + q.h) - Math.max(b.y, q.y));
    if (a > area * 1.01) { area = a; best = p; }
  }
  return best;
}
// the sun's colour from the picture's brightest parts, the sky's from all of it (each kept at full brightness: Strength sets that)
function pmLightFromPicture() {
  const l = f3dLayer(), pic = l && pmPicture(l), src = pic && mediaFrame(pic, true);
  if (!src) return f3dHint('No picture under the frame to read');
  const c = document.createElement('canvas'), w = 64, h = Math.max(1, Math.round(64 * (pic.h / pic.w)));
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
  if (!px.length) return;
  const mean = a => [0, 1, 2].map(k => a.reduce((s, p) => s + p[k], 0) / a.length);
  const lum = p => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
  const bright = px.slice().sort((a, b) => lum(b) - lum(a)).slice(0, Math.max(1, Math.round(px.length * 0.08)));
  const tint = (m, k) => { const mx = Math.max(...m, 1); return '#' + m.map(v => Math.round(255 * (1 - k + k * v / mx)).toString(16).padStart(2, '0')).join(''); };
  checkpoint();
  const sc = f3dLayer().scene;
  sc.light = { ...(sc.light || {}), type: 'sun', color: tint(mean(bright), 0.6), sky: tint(mean(px), 0.7) };
  f3dChanged();
  f3dHint('Light colours read from the picture');
}
function pmDropSelected() {
  if (!f3dSelObjs().length) return f3dHint();
  checkpoint();
  for (const o of f3dSelObjs()) pmToGround(o, false);
  f3dChanged();
}

// the Photo Floor menu: the frame's top row (and right-click › Photo Floor)
function pmMenuItems() {
  const l = f3dLayer(), on = pmOn(l);
  return [
    { label: 'Upload a photo…', hint: 'It goes under the frame, which takes its shape', run: pmUploadPick },
    { label: on ? 'Pins and size…' : 'Fit to the picture under the frame', checked: on, run: () => { if (on) pmShowSection(); else pmStart(); } },
    on && 'sep',
    on && { label: 'Selected onto the floor', disabled: !f3dSelObjs().length, run: pmDropSelected },
    on && { label: 'Sun from a shadow in the picture…', run: pmSunStart },
    on && { label: 'Light colours from the picture', run: pmLightFromPicture },
    on && { label: 'Reset the pins', run: () => { checkpoint(); const N = f3dLayer().scene.match; N.corners = TGPhotoMatch.defaultCorners(); N.lines = TGPhotoMatch.linesFromCorners(N.corners); pmApply(f3dLayer()); f3dChanged(); } },
    on && 'sep',
    on && { label: 'Turn Photo Floor off', run: pmStop },
  ].filter(Boolean);
}

/* ---------------- the plugin ---------------- */
F3D_PLUGINS.unshift({      // (first: a press on a pin is the pin's, before box select)
  name: 'Photo Floor',
  frameOnly: true,      // (needs a picture under a frame on the design: never in the 3D mode)
  clean(raw, out) {
    const m = pmClean(raw.match);
    if (m) out.match = m;
    const g = raw.ground;
    if (g && typeof g === 'object') { const n = (v, d) => Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : d; out.ground = { shadow: n(g.shadow, 0.6), contact: n(g.contact, 0.6) }; }
    if (out.light && raw.light && Number.isFinite(+raw.light.soft)) out.light.soft = Math.max(0, Math.min(1, +raw.light.soft));
    for (const k of ['color', 'sky']) if (out.light && raw.light && typeof raw.light[k] === 'string' && /^#[0-9a-f]{6}$/i.test(raw.light[k])) out.light[k] = raw.light[k];
  },
  camera(l) { const s = pmSolve(l); return s && s.cam ? { ...s.cam } : null; },
  enter(l) {
    if (pmOn(l)) pmApply(l);
    pmLoop();
    const el = F3D.el, isImg = e => [...(e.dataTransfer?.items || [])].some(i => i.kind === 'file' && /^image\//.test(i.type));
    el.addEventListener('dragover', e => { if (isImg(e)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } });
    el.addEventListener('drop', e => { if ([...(e.dataTransfer?.files || [])].some(f3dIsModel) || [...(e.dataTransfer?.items || [])].some(i => i.webkitGetAsEntry && i.webkitGetAsEntry()?.isDirectory)) return;      /* (a model with its pictures: the window's drop imports it) */
      const f =[...(e.dataTransfer?.files || [])].find(x => /^image\//.test(x.type) || /\.(heic|heif|dng|tiff?)$/i.test(x.name)); if (!f) return; e.preventDefault(); e.stopPropagation(); pmUpload(f); });
  },
  leave(f) { cancelAnimationFrame(f.pmRaf); if (f.pmSvg) f.pmSvg.remove(); if (f.pmLoupe) f.pmLoupe.remove(); },
  // looking through the matched camera, navigation can't move it (it belongs to the picture): Numpad 0 looks around
  camLock(cam) {
    const l = f3dLayer();
    if (!pmOn(l) || l.scene.inCam === false || (F3D && F3D.camMoving)) return false;
    const s = pmSolve(l);
    if (!s || !s.cam) return false;
    const moved = Math.abs(cam.dist - s.cam.dist) > 1e-6 * s.cam.dist || cam.rot.some((v, i) => Math.abs(v - s.cam.rot[i]) > 1e-6) || cam.ortho;
    Object.assign(cam, s.cam, { axis: null });
    TGCam3D.update(cam);
    if (moved) f3dHint('The camera is matched to the picture: Num 0 or Alt 0 to look around');
    return false;
  },
  pointer: pmPointer,
  menu() { return ['sep', { label: 'Photo Floor', more: true, run: () => { const r = F3D.el.getBoundingClientRect(); openPop(pmMenuItems(), r.left + F3D.last[0], r.top + F3D.last[1]); } }]; },
  headerMenus() { return { 'Photo Floor': pmMenuItems }; },      // (the frame's top row, beside View Select Add Object)
  added(o) { if (pmOn(f3dLayer())) pmToGround(o, true); },
  moveCon(kind) { return kind === 'move' && pmOn(f3dLayer()) ? { axis: 'z', plane: true, local: false } : null; },
  editOpts() { return pmOn(f3dLayer()) ? { backdrop: null } : {}; },
  props: pmProps,
});
