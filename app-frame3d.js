/* Typegen app: 3D frames in design mode. A 3D frame is a box layer (kind 'frame3d', like a picture) holding a scene:
   { objects: [{ id, type, name, pos, rot, scale, color }], camera: { target, rot, dist, ortho, lens }, background }.
   It is drawn by gl3d.js into its box; double-click it (or Enter) to work inside: the camera of cam3d.js, Shift A to
   add, click to select, G / R / S with X / Y / Z and typed numbers, Shift D, X / Delete, A / Alt A. Esc or a click
   outside leaves. Shares one scope with the other app files (classic scripts, loaded in order by index.html). */

/* ---------------- plugins ---------------- */
// A plugin is an object pushed onto F3D_PLUGINS by a later file (e.g. app-frame3d-match.js). Every hook is optional:
// clean(raw, out) keeps its own scene data through f3dClean; camera(l) the camera a frame is drawn with; enter(l) / leave(f);
// camLock(cam) puts the navigation camera back (true: it changed); tag(); pointer(type, e, xy) / key(e) (true: handled);
// menu() right-click rows; added(o) a new object; moveCon(kind) the default Move constraint; editOpts() / editKey() drawing
// options while working inside; tabs() + side(tab, kit) its own sidebar (N) tabs.
// A plugin with frameOnly: true (Photo match) works only in a frame on the design, never in the 3D mode (app-mode3d.js).
const F3D_PLUGINS = [];
// what a browser without 3D graphics is told: '3D mode' → '3D mode needs WebGL 2, …'
const GL_OFF = 'needs WebGL 2, which this browser has turned off. Turn on graphics acceleration in its settings and restart it';
const f3dPlugins = () => F3D && F3D.id === M3D_ID ? F3D_PLUGINS.filter(p => !p.frameOnly) : F3D_PLUGINS;
function f3dPlug(name, ...args) { for (const p of f3dPlugins()) { const r = typeof p[name] === 'function' && p[name](...args); if (r) return r; } return null; }
const f3dPlugAll = (name, ...args) => f3dPlugins().flatMap(p => typeof p[name] === 'function' ? p[name](...args) || [] : []);

/* ---------------- the layer ---------------- */
const F3D_COLOR = '#cccccc';
const F3D_BACKDROP = '#1e1e1e';      // the view behind a scene while working in it: Typegen's canvas (styles.css --canvas), not Blender's grey
const f3dId = () => 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const f3dCamDefault = () => { const c = TGCam3D.create(); return { target: c.target, rot: c.rot, dist: c.dist, ortho: false, lens: c.lens }; };
const f3dShape = (type, pos = [0, 0, 0]) => ({ id: f3dId(), type, name: TGGL3D.SHAPE_NAMES[type] || 'Object', pos: pos.slice(), rot: [0, 0, 0, 1], scale: [1, 1, 1], color: F3D_COLOR });
// the 3D mode's starting scene (app-mode3d.js): Blender's cube, seen in the free view (no camera view, no lock)
const M3D_EMPTY = () => ({ objects: [f3dShape('cube')], camera: f3dCamDefault(), inCam: false, camLock: false, background: null });
function f3dClean(sc) {
  sc = sc && typeof sc === 'object' ? sc : {};
  const n3 = (a, d) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? a.map(Number) : d.slice();
  const q4 = a => { if (!(Array.isArray(a) && a.length === 4 && a.every(Number.isFinite))) return [0, 0, 0, 1]; const l = Math.hypot(...a); return l > 1e-9 ? a.map(v => v / l) : [0, 0, 0, 1]; };
  const col = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : F3D_COLOR;
  const objects = (Array.isArray(sc.objects) ? sc.objects : []).slice(0, 2000).filter(o => o && (TGGL3D.SHAPES.includes(o.type) || o.type === 'mesh')).map(o => {
    const out = { id: typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) ? o.id : f3dId(), type: o.type,
      name: typeof o.name === 'string' ? o.name.slice(0, 60) : TGGL3D.SHAPE_NAMES[o.type] || 'Mesh',
      pos: n3(o.pos, [0, 0, 0]), rot: q4(o.rot), scale: n3(o.scale, [1, 1, 1]).map(v => Math.abs(v) < 1e-6 ? 1e-6 : v), color: col(o.color), ...(o.hidden ? { hidden: true } : {}) };
    if (o.smooth) out.smooth = true;
    if (typeof o.emissive === 'string' && /^#[0-9a-f]{6}$/i.test(o.emissive)) out.emissive = o.emissive;      // (glow, any object: Rendered's neon)
    if (out.emissive && Number.isFinite(+o.emitStrength) && o.emitStrength !== null) out.emitStrength = Math.max(0, Math.min(1000, +o.emitStrength));
    if (o.film && Number.isFinite(+o.film.nm) && +o.film.nm > 0) out.film = { nm: Math.min(2000, +o.film.nm), ior: Number.isFinite(+o.film.ior) ? Math.max(1, Math.min(3, +o.film.ior)) : 1.45 };      // (Rendered's thin film, Blender's Principled)
    if (Number.isFinite(+o.dispersion) && +o.dispersion > 0) out.dispersion = Math.min(1, +o.dispersion);
    if (Number.isFinite(+o.rough)) out.rough = Math.max(0, Math.min(1, +o.rough));
    if (Number.isFinite(+o.metal)) out.metal = Math.max(0, Math.min(1, +o.metal));
    if (o.alpha != null && Number.isFinite(+o.alpha) && +o.alpha < 0.999) out.alpha = +Math.max(0.02, Math.min(1, +o.alpha)).toFixed(3);   // see-through (imported glass; Properties › Opacity)
    if (o.type === 'mesh') {
      const src = f3dCleanExtrude(o.src);
      if (src) { out.src = src; out.mesh = f3dExtrudeMesh(src); out.smooth = true; }
      else { const m = f3dCleanMesh(o.mesh); if (!m) return null; out.mesh = m; }
    }
    return out;
  }).filter(Boolean);
  const c = sc.camera && typeof sc.camera === 'object' ? sc.camera : {}, d = f3dCamDefault();
  const camera = { target: n3(c.target, d.target), rot: q4(c.rot), dist: Number.isFinite(+c.dist) && +c.dist > 0 ? +c.dist : d.dist, ortho: !!c.ortho, lens: Number.isFinite(+c.lens) && +c.lens > 1 ? +c.lens : 50 };
  if (!c.rot) camera.rot = d.rot;
  if (TGCam3D.AXIS_VIEWS[c.axis]) camera.axis = c.axis;
  const shot = f3dCleanShot(sc);
  const out = { objects, camera, ...shot, background: typeof sc.background === 'string' && /^#[0-9a-f]{6}$/i.test(sc.background) ? sc.background : null };
  if (sc.look === 'material') out.look = 'material';      // (Material Preview: drawn in a studio, gl3d.js; absent: Solid)
  if (sc.look === 'rendered') out.look = 'rendered';      // (Rendered: EEVEE's way, render3d.js)
  if (sc.world && typeof sc.world === 'object') out.world = TGRender.cleanWorld(sc.world);      // (the world Rendered lights it with; absent: Studio)
  if (sc.render && typeof sc.render === 'object') out.render = TGRender.cleanRender(sc.render);
  if (sc.shot && +sc.shot.w > 0 && +sc.shot.h > 0) out.shot = { w: +sc.shot.w, h: +sc.shot.h };      // (the camera picture's size: the 3D mode's camera frame, Place in design, PNG)
  const lt = sc.light && typeof sc.light === 'object' ? sc.light : null;
  if (lt) out.light = { type: lt.type === 'sun' ? 'sun' : 'studio', strength: Number.isFinite(+lt.strength) ? Math.max(0, Math.min(10, +lt.strength)) : 1, azimuth: Number.isFinite(+lt.azimuth) ? +lt.azimuth : 45, elevation: Number.isFinite(+lt.elevation) ? +lt.elevation : 45 };
  if (Array.isArray(sc.cursor) && sc.cursor.length === 3 && sc.cursor.every(Number.isFinite)) out.cursor = sc.cursor.map(Number);
  for (const p of F3D_PLUGINS) if (p.clean) p.clean(sc, out);
  return out;
}
function f3dCleanMesh(m) {
  if (!m || !Array.isArray(m.pos) && !ArrayBuffer.isView(m.pos)) return null;
  const pos = Array.from(m.pos, Number), n = pos.length / 3;
  if (!n || pos.length % 3 || n > 300000 || !pos.every(Number.isFinite)) return null;
  const idx = Array.from(m.idx || [], Number);
  if (idx.length % 3 || !idx.every(i => Number.isInteger(i) && i >= 0 && i < n)) return null;
  const nrm = m.nrm && m.nrm.length === pos.length ? Array.from(m.nrm, Number) : null;
  return { pos: pos.map(v => +v.toFixed(5)), ...(nrm && nrm.every(Number.isFinite) ? { nrm: nrm.map(v => +v.toFixed(4)) } : {}), idx };
}
function f3dCleanExtrude(s) {
  if (!s || !Array.isArray(s.rings)) return null;
  const rings = s.rings.slice(0, 2000).filter(r => Array.isArray(r) && r.length >= 3 && r.length <= 20000 && r.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)));
  if (!rings.length) return null;
  const n = (v, d, lo, hi) => Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d;
  return { rings: rings.map(r => r.map(p => [+(+p[0]).toFixed(4), +(+p[1]).toFixed(4)])), extrude: n(s.extrude, 0.1, 0, 100), bevelDepth: n(s.bevelDepth, 0.02, 0, 100), bevelResolution: Math.round(n(s.bevelResolution, 2, 0, 16)), offset: n(s.offset, 0, -10, 10) };
}
function f3dExtrudeMesh(src) {
  const m = TGMesh3D.extrude(src.rings, src);
  return { pos: Array.from(m.pos), nrm: Array.from(m.nrm), idx: Array.from(m.idx) };
}
// box: { x, y, w, h } in units; none: 480 x 320 px on screen, in the middle of the view (or centred on at)
function newFrame3d(box, at) {
  if (!designing()) return;
  if (!box || !box.w) {
    const wpx = Math.min(480, cw * 0.5), hpx = wpx * 2 / 3, w = wpx / view.z, h = hpx / view.z;
    const c = at || viewMid();
    box = { x: c[0] - w / 2, y: c[1] - h / 2, w, h };
  }
  checkpoint();
  const l = { id: layerId('F'), kind: 'frame3d', name: '3D frame', visible: true, locked: false, opacity: 1, x: box.x, y: box.y, w: box.w, h: box.h,
    scene: { objects: [f3dShape('cube')], camera: f3dCamDefault(), inCam: true, camLock: true, background: null } };
  insertLayer(l); placeInSight([l]);
  setTool('move');
  selectLayer(l.id);
  renderLayers(); scheduleSave(); draw();
  f3dEnter(l);
  if (F3D && F3D.id === l.id) { const c = l.scene.objects[0]; F3D.sel = new Set([c.id]); F3D.active = c.id; f3dChanged(false); }      // (Blender's start cube comes selected)
}
// the 3D frame tool (held artboard icon): drag a box (Shift: 3 : 2), or click for 480 x 320 px there
function f3dNewDown(p) { drag = { k: 'f3dnew', at: [p.x, p.y], to: [p.x, p.y] }; draw(); }
function f3dNewMove(p, e) {
  let dx = p.x - drag.at[0], dy = p.y - drag.at[1];
  if (e.shiftKey) { const w = Math.max(Math.abs(dx), Math.abs(dy) * 1.5); dx = Math.sign(dx || 1) * w; dy = Math.sign(dy || 1) * w / 1.5; }
  drag.to = [drag.at[0] + dx, drag.at[1] + dy];
  draw();
}
const f3dNewBox = d => ({ x: Math.min(d.at[0], d.to[0]), y: Math.min(d.at[1], d.to[1]), w: Math.abs(d.to[0] - d.at[0]), h: Math.abs(d.to[1] - d.at[1]) });
function f3dNewEnd(d) {
  const b = f3dNewBox(d), small = b.w * view.z < 8 || b.h * view.z < 8;
  newFrame3d(small ? null : b, small ? d.at : null);
}
function f3dNewOverlay() {
  const b = f3dNewBox(drag), x = Math.round(view.x + b.x * view.z) + 0.5, y = Math.round(view.y + b.y * view.z) + 0.5;
  ctx.save();
  ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
  ctx.strokeRect(x, y, Math.round(b.w * view.z), Math.round(b.h * view.z));
  ctx.setLineDash([]); ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#0d99ff';
  ctx.fillText(`3D frame ${Math.round(b.w * Z100)} × ${Math.round(b.h * Z100)}`, x, y - 5);
  ctx.restore();
}
defineKind('frame3d', { noun: '3D frame', base: '3D frame', letter: 'F', box: true,
  read: (l, { num }) => ({ scene: f3dClean(l.scene), x: num(l.x, 0), y: num(l.y, 0), w: Math.max(0.01, num(l.w, 10)), h: Math.max(0.01, num(l.h, 10)) }),
  write: l => ({ x: l.x, y: l.y, w: l.w, h: l.h, scene: typeof vxSaved === 'function' ? vxSaved(l.scene) : l.scene }),      // (a chrome vortex saves its settings and edits, not its parts: app-vortex.js)
  copy: l => ({ scene: l.scene.vortex && typeof vxCopy === 'function' ? vxCopy(l.scene) : JSON.parse(JSON.stringify(l.scene)) }),
  paint: (l, c, { forExport, k, sh, shadowOn }) => f3dPaint(c, l, forExport, k, sh.on ? shadowOn : null),
  texture(l, k, forExport) { const tex = f3dImage(l, Math.max(k, 1), forExport); return tex ? { tex } : null; },
  count: '3D frame',
  title: () => '3D frame (double-click it on the canvas to work inside)',
  menu: (l, sub) => [
    !l.locked && { label: 'Work inside the 3D frame', kbd: 'Enter', run: () => f3dEnter(l) },
    { label: 'Open in 3D mode', run: () => m3dOpenFrame(l) },      // (a copy of its objects: app-mode3d.js)
    !l.locked && { label: 'Background', more: true, run: sub([null, '#ffffff', '#d9d9d9', '#3d3d3d', '#111111'].map(c => ({ label: c ? c : 'None (see-through)', checked: (l.scene.background || null) === c, run: () => { checkpoint(); layerById(l.id).scene.background = c; draw(); scheduleSave(); renderLayers(); } }))) },
  ].filter(Boolean),
  thumb(l, g, k, d) { const src = f3dImage(l, k * d, true); if (src) g.drawImage(src, l.x, l.y, l.w, l.h); return 'ok'; },
  fxKey: l => [f3dStateKey(l)],
});
const f3dAt = p => { const ls = font.design.layers; for (let i = ls.length - 1; i >= 0; i--) { const l = ls[i]; if (l.visible && l.kind === 'frame3d' && inOutline(l, p.x, p.y)) return l; } return null; };

/* ---------------- drawing ---------------- */
const f3dCache = new Map();
const f3dUpright = l => !tfOn(l) && !warpOf(l) && !(typeof meshOf === 'function' && meshOf(l));
// A scene as a key for what is kept of it. A mesh (an imported model, a converted shape: tens of thousands of numbers) goes
// in as two running sums over every number of its arrays, not as text: writing megabytes of digits on every paint made
// panning past a frame with a model slow. Every number counts, so a vertex moved in Edit Mode still changes the key.
// Outside a frame nothing changes a mesh in place: its sums are kept then, with a few of its numbers to know it by (a drawing
// stroke beside a scanned model added them all up at every move)
let f3dSigs = new WeakMap();
const f3dFew = m => { let s = ''; for (const key in m) { const v = m[key]; if (v && v.length > 0) for (let i = 0, d = Math.max(1, v.length >> 4); i < v.length; i += d) s += v[i] + ','; } return s; };
function f3dMeshSig(m) {
  if (F3D) { f3dSigs = new WeakMap(); return f3dMeshSum(m); }
  const few = f3dFew(m);
  let e = f3dSigs.get(m);
  if (!e || e.few !== few) f3dSigs.set(m, e = { few, sig: f3dMeshSum(m) });
  return e.sig;
}
function f3dMeshSum(m) {
  let a = 2166136261, b = 5381;
  const rest = [];
  for (const key in m) {
    const v = m[key];
    if (v && typeof v === 'object' && v.length > 0 && typeof v[0] === 'number') {
      for (let i = 0; i < v.length; i++) { const x = Math.round(v[i] * 65536); a = Math.imul(a ^ x, 16777619); b = (Math.imul(b, 33) + x) | 0; }
      rest.push(key + v.length);
    } else rest.push(key + JSON.stringify(v));
  }
  return 'mesh:' + (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + rest.join(',');
}
const f3dSceneKey = sc => JSON.stringify(sc, (k, v) => (k === 'mesh' && v && v.pos ? f3dMeshSig(v) : v));
function f3dStateKey(l) { return F3D && F3D.id === l.id ? 'e' + [...F3D.sel].join(',') + '|' + F3D.active + '|' + f3dEditKey() : ''; }
// the scene drawn at k device pixels per unit, as a canvas the size of the box; null when WebGL is missing
/* ----- settling (the Rendered look) ----- */
// A Rendered frame adds one sample per paint until its render.samples (render3d.js keeps the running average under the
// picture's key); while its key keeps changing (a turn, a drag) it draws one plain sample. A picture still settling asks
// for another paint: the next animation frame, or 160 ms after the last change while it moves.
const F3D_MOVED = new Map();
function f3dMoving(id, key) {
  const m = F3D_MOVED.get(id), now = performance.now();
  if (m && m.key === key) return false;
  F3D_MOVED.set(id, { key, t: now });
  if (F3D_MOVED.size > 64) F3D_MOVED.delete(F3D_MOVED.keys().next().value);
  return !!m && now - m.t < 150;
}
let f3dSettleAsked = 0;
function f3dSettleSoon(moving, paint = draw) {
  if (f3dSettleAsked) return;
  const go = () => { f3dSettleAsked = 0; paint(); };
  f3dSettleAsked = moving ? setTimeout(go, 160) : requestAnimationFrame(go);
}
// the render options for settling: { accKey, moving } on screen, { exportFull } for an export, nothing off Rendered
function f3dSettleOpts(l, id, key, forExport, shading) {
  if (l.scene.look !== 'rendered' || shading === 'wire') return {};
  if (forExport) return { exportFull: true };
  return { accKey: id + '|' + key, moving: f3dMoving(id, key) };
}
// (asked about this picture's own key: a frame drawn otherwise since (Wireframe, another look, the renderer off) is done)
const f3dSettled = (l, forExport, so) => { if (forExport || !so || !so.accKey) return true; if (so.moving) return false; const st = TGRender.settleOf(so.accKey); return !st || st.done; };
function f3dImage(l, k, forExport) {
  let pw = l.w * k, ph = l.h * k;
  const cap = 4096 / Math.max(pw, ph, 1);
  if (cap < 1) { pw *= cap; ph *= cap; }
  pw = Math.max(1, Math.round(pw)); ph = Math.max(1, Math.round(ph));
  const editing = !forExport && F3D && F3D.id === l.id;
  const key = [pw, ph, f3dSceneKey(l.scene), editing ? f3dStateKey(l) : ''].join('|');
  const id = l.id + ':' + pw + 'x' + ph, e = f3dCache.get(id);
  if (e && e.key === key && e.done) return e.cv;
  const so = f3dSettleOpts(l, id, key, forExport, editing ? F3D.shading : '');
  const gcv = TGGL3D.render(l.scene, editing ? f3dViewState(l) : (f3dPlug('camera', l) || l.scene.camera), pw, ph, { ...(editing ? { selected: F3D.sel, active: F3D.active, editing: true, scale: dpr, backdrop: F3D_BACKDROP, ...f3dEditOpts() } : { scale: k / Math.max(view.z, 1e-6) }), ...so });
  const done = f3dSettled(l, forExport, so);
  if (!gcv) return null;
  const cv2 = e && e.cv && e.cv.width === pw && e.cv.height === ph ? e.cv : document.createElement('canvas');
  cv2.width = pw; cv2.height = ph;
  const g = cv2.getContext('2d');
  g.clearRect(0, 0, pw, ph); g.drawImage(gcv, 0, 0);
  f3dCache.delete(id); f3dCache.set(id, { key, cv: cv2, done });
  if (!done) f3dSettleSoon(so.moving);
  if (f3dCache.size > 64) f3dCache.delete(f3dCache.keys().next().value);
  return cv2;
}
function f3dPaint(c, l, forExport, k, shadowOn) {
  if (!forExport && F3D && F3D.id === l.id) f3dWake();      // (a paint of the frame worked in: its view follows at once)
  if (!forExport && F3D && F3D.id === l.id && F3D.fit) { f3dFullDraw(l); return false; }      // (full screen: the viewport over the canvas draws it)
  const src = f3dImage(l, Math.max(k, 1), forExport);
  if (src) {
    if (shadowOn) shadowOn();
    c.translate(l.x + l.w / 2, l.y + l.h / 2);
    c.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
    c.drawImage(src, -l.w / 2, -l.h / 2, l.w, l.h);
  } else if (!forExport) {
    const px = dprOf(c) / k;
    c.fillStyle = 'rgba(13,153,255,0.06)'; c.fillRect(l.x, l.y, l.w, l.h);
    c.font = `${12 * px}px Inter, system-ui, sans-serif`; c.fillStyle = '#0d99ff';
    c.fillText('3D needs WebGL 2', l.x + 6 * px, l.y + 16 * px);
  }
  if (!forExport && F3D && F3D.id === l.id) return false;
  return false;
}

/* ---------------- working inside a frame ---------------- */
let F3D = null;
// the frame being worked inside, or the 3D mode's stand-in for its scene (m3dHost, app-mode3d.js: F3D.id === M3D_ID)
const f3dLayer = () => F3D && (F3D.id === M3D_ID ? m3dHost() : layerById(F3D.id));
function f3dEnter(l) {
  if (!l || l.kind !== 'frame3d' || l.locked) return;
  const host = l.id === M3D_ID;      // (the 3D mode's scene: full window, nothing to leave to)
  if (!host && !f3dUpright(l)) { toast('Reset the frame’s turn and distortion to work inside it'); return; }
  if (!TGGL3D.available()) { toast('A 3D frame ' + GL_OFF, 7000); return; }
  if (F3D) f3dLeave();
  if (!host) { setTool('move'); selectLayer(l.id); }
  const el = document.createElement('div');
  el.className = 'f3d-edit';
  el.setAttribute('aria-label', host ? '3D view' : '3D frame: ' + l.name);
  Object.assign(el.style, { position: 'absolute', zIndex: 5, outline: '1px solid #0d99ff', cursor: 'default', touchAction: 'none' });
  const tag = document.createElement('div'), chip = document.createElement('button'), text = document.createElement('span');
  Object.assign(tag.style, { position: 'absolute', zIndex: 5, display: 'flex', alignItems: 'center', gap: '6px', font: '11px Inter, system-ui, sans-serif', color: '#0d99ff', whiteSpace: 'nowrap', pointerEvents: 'none' });
  chip.type = 'button'; chip.className = 'f3d-keys';
  Object.assign(chip.style, { pointerEvents: 'auto', font: 'inherit', padding: '0 6px', height: '16px', borderRadius: '8px', border: '0', cursor: 'pointer' });
  chip.addEventListener('pointerdown', e => e.stopPropagation());
  chip.addEventListener('click', e => { e.stopPropagation(); TGCam3D.toggleKeyMode(); });
  const fit = document.createElement('button');
  fit.type = 'button'; fit.className = 'f3d-fit';
  Object.assign(fit.style, { position: 'absolute', zIndex: 5, width: '18px', height: '18px', padding: '0', display: 'grid', placeItems: 'center', borderRadius: '4px', border: '0', cursor: 'pointer' });
  fit.addEventListener('pointerdown', e => e.stopPropagation());
  fit.addEventListener('click', e => { e.stopPropagation(); f3dFitToggle(); });
  tag.append(chip, text);
  const vp = document.createElement('canvas');      // the full-screen viewport (shown only while fitted)
  Object.assign(vp.style, { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none', display: 'none', zIndex: -1 });      // (under every plugin overlay)
  el.append(vp);
  cv.parentElement.append(el, tag, fit);
  el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); if (F3D && F3D.noMenu) { F3D.noMenu = false; return; } if (F3D && !F3D.modal) f3dMenu(e.clientX, e.clientY); });
  el.addEventListener('dblclick', e => e.stopPropagation());
  // Space held or the Hand tool: a press on the frame pans the design, as anywhere else on the canvas (the middle button
  // stays the 3D orbit). Registered before the camera's own listeners, so they never see it.
  el.addEventListener('pointerdown', e => {
    if (!F3D || host || F3D.modal || e.button !== 0 || !(spaceDown || tool === 'hand')) return;
    e.stopImmediatePropagation(); e.preventDefault();
    f3dToDesign(e, PointerEvent, { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, button: e.button, buttons: e.buttons, pressure: e.pressure });
  }, true);
  F3D = { id: l.id, el, tag, chip, fitBtn: fit, text, vp, vpKey: '', sel: new Set(), active: null, modal: null, last: [0, 0], place: '', fit: host ? { mode: true } : null };
  if (host) { tag.style.display = 'none'; fit.style.display = 'none'; el.style.outline = 'none'; }      // (no frame label, full-screen icon or outline)
  f3dPlace();
  const cam = TGCam3D.create({ ...f3dViewState(l), w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) });
  F3D.cam = cam;
  F3D.nav = TGCam3D.attach(el, cam, {
    onChange: f3dCamChanged,
    bounds: () => { const L = f3dLayer(); return L && TGGL3D.bounds(L.scene.objects); },
    selected: () => { const L = f3dLayer(); return L && TGGL3D.bounds(L.scene.objects.filter(o => F3D.sel.has(o.id))); },
    selectionCentre: () => f3dCentre(),
    onKey: f3dKey, onKeyUp: f3dModalKeyUp, onPointer: f3dPointer, busy: () => !!(F3D && F3D.modal), onLeave: () => { if (!host) f3dLeave(); }, onKeyMode: () => f3dTag(),
    passWheel: host ? null : e => f3dToDesign(e, WheelEvent, { deltaX: e.deltaX, deltaY: e.deltaY, deltaZ: e.deltaZ, deltaMode: e.deltaMode }),
    lockKeys: host,      // (the 3D mode: keys always go to the 3D view, Ctrl Space does nothing)
    passKey: host ? m3dPassKey : null,      // (… except the app's own: Ctrl O, Ctrl E, Ctrl P …)
  });
  el.focus({ preventScroll: true });
  for (const p of f3dPlugins()) if (p.enter) p.enter(l);
  f3dTag();
  f3dLoop();
  draw();
}
function f3dLeave() {
  if (!F3D) return;
  const f = F3D;
  if (f.modal) f3dModalEnd(false);
  const plugs = f.id === M3D_ID ? F3D_PLUGINS.filter(p => !p.frameOnly) : F3D_PLUGINS;
  F3D = null;
  if (f.fit && !f.fit.mode) f3dFitRestore(f.fit);
  f3dToolsShown(true);
  f.nav.detach(); f.el.remove(); f.tag.remove(); f.fitBtn.remove();
  cancelAnimationFrame(f.raf); clearTimeout(f.slowT);
  for (const p of plugs) if (p.leave) p.leave(f);
  for (const k of [...f3dCache.keys()]) if (k.startsWith(f.id + ':')) f3dCache.delete(k);
  draw();
}
function f3dPlace() {
  const l = f3dLayer();
  if (!l) return;
  let x, y, w, h;
  if (F3D.fit) { const F = f3dFullBox(); x = cv.offsetLeft + F.x; y = cv.offsetTop + F.y; w = F.w; h = F.h; }
  else { const b = boxOf(l); x = cv.offsetLeft + view.x + b.x * view.z; y = cv.offsetTop + view.y + b.y * view.z; w = b.w * view.z; h = b.h * view.z; }
  f3dZoomSync(l);
  const key = [x, y, w, h, F3D.fit ? 1 : 0].map(v => Math.round(v * 10)).join(',');
  if (key === F3D.place) return f3dTagPlace();
  F3D.place = key; F3D.movedAt = performance.now();
  Object.assign(F3D.el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  f3dTagPlace();
  F3D.vp.style.display = F3D.fit ? '' : 'none';
  f3dToolsShown(!F3D.fit);
  F3D.vpKey = '';
  if (F3D.fit) draw();
}
// the label and the full-screen icon: above the frame; at full screen inside the viewport, under the 3D header and right
// of its tool shelf (app-frame3d-ui.js) when they show, as Blender's view name
function f3dTagPlace() {
  const r = F3D.el.style, x = parseFloat(r.left) || 0, y = parseFloat(r.top) || 0, w = parseFloat(r.width) || 0;
  let tx = x, ty = y - 20, fx = x + w - 18, fy = y - 21;
  if (F3D.fit) {
    const u = F3D.ui, shown = n => n && n.style.display !== 'none' && n.offsetWidth;
    tx = x + (u && shown(u.shelf) ? u.shelf.offsetLeft + u.shelf.offsetWidth + 10 : 10);
    ty = y + (u && shown(u.hdr) ? u.hdr.offsetTop + u.hdr.offsetHeight + 8 : 8);
    fy = y + (u && shown(u.hdr) ? u.hdr.offsetTop + (u.hdr.offsetHeight - 18) / 2 : 8);
    fx = x + w - 18 - (u && shown(u.nav) ? 14 : 10);
  }
  const key = [tx, ty, fx, fy].map(Math.round).join(',');
  if (key === F3D.tagAt) return;
  F3D.tagAt = key;
  Object.assign(F3D.tag.style, { left: tx + 'px', top: ty + 'px' });
  Object.assign(F3D.fitBtn.style, { left: fx + 'px', top: fy + 'px' });
}
// Typegen's own floating tools step aside at full screen: the frame's tool shelf takes their place
function f3dToolsShown(on) { const tb = $('#toolbar'); if (tb) tb.style.visibility = on ? '' : 'hidden'; }
/* ----- fit to view, locked ----- */
// The full-screen icon above the frame's top-right corner, or the right-click menu: the 3D viewport fills the whole free
// canvas edge to edge (under the rulers, from the left dock column to the right one, down to the status bar), as Blender's
// viewport fills its area. Typegen's floating tools step aside for the frame's own shelf. The frame's shot covers the
// viewport (a shot of another shape runs past two edges), and the design view is zoomed so the frame sits exactly under it
// and stays there while locked: a window resize, a panel opened or closed, the frame moved or resized, or a pan / zoom of
// the design snaps back. Looking through the camera, the view is zoomed by cam.zoom (the lens untouched) to match.
// Unlocking or leaving the frame puts the view back where it was. No undo step: only the view changes.
// the free canvas area, in canvas px
function f3dFullBox() {
  const ins = insets(), rl = designing() && ui.rulers ? RULER : 0, x = ins.l - 12 + rl, y = TOP_H + rl;
  return { x, y, w: Math.max(1, cw - (ins.r - 12) - x), h: Math.max(1, chh - STATUS_H - y) };
}
// the shot's rectangle in the viewport's px (the whole viewport while not full screen)
function f3dShot() {
  const l = f3dLayer();
  if (!F3D || !F3D.fit || !l) return { x: 0, y: 0, w: F3D ? F3D.el.clientWidth : 1, h: F3D ? F3D.el.clientHeight : 1 };
  if (F3D.fit.mode) {      // the 3D mode: no frame box; through the camera, its frame at the shot's shape, fitted with a margin
    const W = F3D.el.clientWidth || 1, H = F3D.el.clientHeight || 1;
    if (!l.scene.inCam) return { x: 0, y: 0, w: W, h: H };
    const a = l.scene.shot ? l.scene.shot.w / l.scene.shot.h : W / H, k = 0.9 * Math.min(W / a, H), w = k * a, h = k;
    return { x: (W - w) / 2, y: (H - h) / 2, w, h };
  }
  const F = f3dFullBox(), b = boxOf(l);
  return { x: view.x + b.x * view.z - F.x, y: view.y + b.y * view.z - F.y, w: b.w * view.z, h: b.h * view.z };
}
// looking through the camera at full screen, the view is zoomed so the shot matches its rectangle
function f3dZoomSync(l) {
  const cam = F3D.cam;
  if (!cam) return;
  let z = 1;
  if (F3D.fit && l.scene.inCam) { const s = f3dShot(); z = Math.max(s.w, s.h) / Math.max(cam.w, cam.h, 1); }
  if (!(z > 0) || Math.abs(z - (cam.zoom || 1)) < 1e-6) return;
  cam.zoom = z; TGCam3D.update(cam); F3D.vpKey = ''; draw();
  for (const p of f3dPlugins()) if (p.tag) p.tag();      // (what is drawn over the view, the handles first: through the camera they stayed where they were before it)
}
function f3dFitView(l) {
  const b = boxOf(l), F = f3dFullBox();
  const z = clamp(Math.max(F.w / Math.max(b.w, 1e-6), F.h / Math.max(b.h, 1e-6)), zoomMin(), zoomMax());      // (covers the viewport)
  return { z, x: F.x + F.w / 2 - (b.x + b.w / 2) * z, y: F.y + F.h / 2 - (b.y + b.h / 2) * z };
}
// the full-screen viewport: the scene at the viewport's size, the shot's rectangle marked
function f3dFullDraw(l) {
  const vp = F3D.vp, W = F3D.el.clientWidth, H = F3D.el.clientHeight, d = dpr || 1;
  if (!W || !H) return;
  let pw = W * d, ph = H * d;
  const cap = 4096 / Math.max(pw, ph, 1);
  if (cap < 1) { pw *= cap; ph *= cap; }
  pw = Math.max(1, Math.round(pw)); ph = Math.max(1, Math.round(ph));
  const s = f3dShot(), cam = { ...f3dViewState(l), zoom: F3D.cam.zoom || 1 }, opts = { selected: F3D.sel, active: F3D.active, editing: true, scale: pw / W, backdrop: F3D_BACKDROP, ...f3dEditOpts() };
  const key = [pw, ph, f3dSceneKey(l.scene), f3dStateKey(l), JSON.stringify(cam), [s.x, s.y, s.w, s.h].map(v => Math.round(v)).join(',')].join('|');
  if (key === F3D.vpKey) return;
  F3D.vpKey = key;
  const so = f3dSettleOpts(l, 'vp:' + l.id, key, false, opts.shading);
  const gcv = TGGL3D.render(l.scene, cam, pw, ph, { ...opts, ...so });
  if (!f3dSettled(l, false, so)) { F3D.vpKey = ''; f3dSettleSoon(so.moving, () => { const fl = f3dLayer(); if (F3D && fl) f3dFullDraw(fl); }); }
  if (vp.width !== pw || vp.height !== ph) { vp.width = pw; vp.height = ph; }
  const g = vp.getContext('2d'), k = pw / W, rx = s.x * k, ry = s.y * k, rw = s.w * k, rh = s.h * k;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pw, ph);
  if (!gcv) return;
  g.drawImage(gcv, 0, 0);
  const outside = () => { g.beginPath(); g.rect(0, 0, pw, ph); g.rect(rx + rw, ry, -rw, rh); };      // (the viewport less the shot, by winding)
  if (!opts.backdrop) { g.save(); g.globalCompositeOperation = 'destination-over'; g.fillStyle = F3D_BACKDROP; outside(); g.fill(); g.restore(); }      // (a see-through shot shows the design under it only)
  if (l.scene.inCam) {      // Blender's passepartout and camera frame
    g.fillStyle = 'rgba(0,0,0,0.5)'; outside(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.9)'; g.lineWidth = Math.max(1, k);
    g.strokeRect(Math.round(rx) - 0.5 * g.lineWidth, Math.round(ry) - 0.5 * g.lineWidth, Math.round(rw) + g.lineWidth, Math.round(rh) + g.lineWidth);
  }
}
function f3dFitApply() {
  const l = f3dLayer();
  if (!l || F3D.fit && F3D.fit.mode) return false;      // (the 3D mode leaves the design's view alone)
  const v = f3dFitView(l);
  if (Math.abs(v.z - view.z) <= 1e-9 * v.z && Math.abs(v.x - view.x) < 0.01 && Math.abs(v.y - view.y) < 0.01) return false;
  view.z = v.z; view.x = v.x; view.y = v.y; view.user = true;
  syncZoom();
  return true;
}
function f3dFitRestore(prev) {
  Object.assign(view, prev);
  syncZoom(); draw();
}
function f3dFitToggle(on = !(F3D && F3D.fit)) {
  if (!F3D || !!F3D.fit === on || F3D.fit && F3D.fit.mode) return;      // (the 3D mode is always full window)
  if (on) { F3D.fit = { x: view.x, y: view.y, z: view.z, user: view.user }; f3dFitApply(); }
  else { const prev = F3D.fit; F3D.fit = null; f3dFitRestore(prev); }
  f3dPlace(); f3dTag(); draw();
}
function f3dLoop() {
  if (!F3D) return;
  const l = f3dLayer();
  if (F3D.id === M3D_ID) {      // the 3D mode: open while the mode is; the view is drawn by draw() (m3dDraw), as a frame's is
    if (font.mode !== '3d') return f3dLeave();
    f3dPlace();
    return f3dLoopNext();
  }
  if (!l || !designing() || !l.visible || l.locked || !f3dUpright(l)) return f3dLeave();
  if (F3D.fit && !drag && f3dFitApply()) draw();
  f3dPlace();
  f3dLoopNext();
}
// The loop keeps the view where its frame is, every frame while something moves. A second after the last move, paint or
// input it looks only four times a second (it read the page's layout 60 times a second for as long as the view was open);
// a paint, a press, a key, the wheel or a window resize puts it back to every frame at once (f3dWake).
function f3dLoopNext() {
  const f = F3D;
  if (performance.now() - (f.movedAt || 0) < 1000) { f.raf = requestAnimationFrame(f3dLoop); return; }
  f.slowT = setTimeout(() => { f.slowT = 0; if (F3D === f) f.raf = requestAnimationFrame(f3dLoop); }, 250);
}
function f3dWake() {
  if (!F3D) return;
  F3D.movedAt = performance.now();
  if (F3D.slowT) { clearTimeout(F3D.slowT); F3D.slowT = 0; F3D.raf = requestAnimationFrame(f3dLoop); }
}
// (a panel sliding open, a bar showing or hiding: the canvas moves with no input; its size and any transition wake it too)
for (const ev of ['pointerdown', 'keydown', 'wheel', 'resize', 'transitionrun', 'transitionend']) addEventListener(ev, f3dWake, { capture: true, passive: true });
if (typeof ResizeObserver === 'function') new ResizeObserver(() => f3dWake()).observe(document.getElementById('canvasWrap') || document.body);
let f3dSaveT = 0;
function f3dCamChanged(cam) {
  const l = f3dLayer();
  if (!l) return;
  f3dPlug('camLock', cam);
  f3dViewMoved(l, { target: cam.target.slice(), rot: cam.rot.slice(), dist: cam.dist, ortho: cam.ortho, lens: cam.lens, ...(cam.axis ? { axis: cam.axis } : {}) }, cam);
  clearTimeout(f3dSaveT); f3dSaveT = setTimeout(scheduleSave, 400);
  f3dTag();
  draw();
}
function f3dHint(msg = `Nothing selected: click ${F3D && F3D.me ? 'a point, an edge or a face' : 'an object'}, or A for all`) {
  if (!F3D) return;
  F3D.text.textContent = F3D.hint = msg; statusSoon();      // (the 3D mode shows no line over the frame: its status bar says it)
  clearTimeout(F3D.hintT); F3D.hintT = setTimeout(f3dTag, 2500);
}
function f3dTag() {
  if (F3D) clearTimeout(F3D.hintT);
  if (!F3D) return;
  F3D.hint = '';
  const m = F3D.modal, l = f3dLayer();
  const view3 = l && l.scene.inCam ? 'Camera' : F3D.cam.axis ? F3D.cam.axis[0].toUpperCase() + F3D.cam.axis.slice(1) : 'User', persp = F3D.cam.ortho ? 'Orthographic' : 'Perspective';
  const n3 = l ? l.scene.objects.length : 0;
  let s = `${view3} ${persp} · ${n3 + ' object' + (n3 === 1 ? '' : 's')}`;
  if (F3D.sel.size) s += ` · ${F3D.sel.size} selected`;
  if (m) s = f3dModalText(m);
  F3D.text.textContent = s; if (F3D.id === M3D_ID) statusSoon();
  const on3d = TGCam3D.keyMode() === '3d';
  F3D.chip.textContent = on3d ? '3D keys' : 'Design keys';
  F3D.chip.title = (on3d ? 'Keys go to the 3D frame' : 'Keys go to the design') + ' — Ctrl Space or click to switch';
  F3D.chip.setAttribute('aria-pressed', on3d ? 'true' : 'false');
  Object.assign(F3D.chip.style, { background: on3d ? 'var(--accent-fill)' : 'var(--panel-2)', color: on3d ? '#ffffff' : '#e6e6e6' });      // (flat, as Design's chips)
  const fit = !!F3D.fit;
  // four corners pointing out (full screen) / in (back to the design); the lit icon is the lock
  const ico = fit ? 'M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4' : 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4';
  F3D.fitBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${ico}"/></svg>`;
  F3D.fitBtn.title = fit ? 'Full screen, locked: click to go back' : 'Full screen: fit the frame to the view and lock it there';
  F3D.fitBtn.setAttribute('aria-pressed', fit ? 'true' : 'false');
  Object.assign(F3D.fitBtn.style, { background: fit ? 'var(--accent-fill)' : 'var(--panel-2)', color: fit ? '#ffffff' : '#e6e6e6' });
  F3D.el.style.outline = F3D.id === M3D_ID ? 'none' : on3d ? '1px solid #0d99ff' : '1px dashed #8a8a8a';
  for (const p of f3dPlugins()) if (p.tag) p.tag();
}
const f3dSelObjs = () => { const l = f3dLayer(); return l ? l.scene.objects.filter(o => F3D.sel.has(o.id)) : []; };
function f3dCentre() {
  const os = f3dSelObjs();
  if (!os.length) return null;
  const c = [0, 0, 0];
  for (const o of os) for (let k = 0; k < 3; k++) c[k] += o.pos[k] / os.length;
  return c;
}
function f3dChanged(save = true) { f3dTag(); draw(); if (save) { scheduleSave(); renderLayers(); } f3dSideSync(); }

/* ----- selecting ----- */
function f3dPointer(type, e, xy) {
  if (!F3D) return false;
  if (F3D.modal) {
    if (type === 'move') { f3dModalMouse(xy, e); return true; }
    if (type === 'down' && e.button === 0) { f3dModalEnd(true); return true; }
    if (type === 'down' && e.button === 2) { f3dModalEnd(false); return true; }
    return type !== 'up' || e.button !== 1;
  }
  F3D.last = xy;
  if (f3dPlug('pointer', type, e, xy)) return true;
  if (f3dPointerMore(type, e, xy)) return true;
  if (type !== 'down' || e.button !== 0 || e.altKey) return false;
  const l = f3dLayer(), hit = TGGL3D.pick(l.scene, TGCam3D.rayAt(F3D.cam, xy[0], xy[1]));
  if (e.shiftKey) {
    if (hit && F3D.sel.has(hit) && F3D.active === hit) { F3D.sel.delete(hit); F3D.active = null; }
    else if (hit) { F3D.sel.add(hit); F3D.active = hit; }
  } else { F3D.sel = new Set(hit ? [hit] : []); F3D.active = hit; }
  F3D.el.focus({ preventScroll: true });
  f3dChanged(false);
  return true;
}

/* ----- keys ----- */
function f3dKey(e) {
  if (!F3D) return false;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (F3D.modal) return f3dModalKey(e);
  // no numpad (a laptop): Alt and the top row do what it does. Alt + Shift for Ctrl, the view from the other side, as the browser
  // keeps Ctrl 1 to 9 for its tabs. (1 2 3 alone are Edit Mode's)
  if (e.altKey && /^Digit\d$|^Period$/.test(e.code)) { f3dKeyAs(e.code === 'Period' ? 'NumpadDecimal' : 'Numpad' + e.code.slice(5), { key: e.code === 'Period' ? '.' : e.code.slice(5), ctrlKey: e.ctrlKey || e.shiftKey, altKey: e.ctrlKey }); return true; }
  if (f3dPlug('key', e)) return true;
  if (f3dKeyMore(e)) return true;
  if (ctrl && k === 'z') { f3dHistory(e.shiftKey ? redo : undo); return true; }
  if (ctrl && k === 'y') { f3dHistory(redo); return true; }
  if (ctrl && k === 's') { saveProject(); return true; }
  if (ctrl) return false;
  if (e.shiftKey && k === 'a') { f3dAddMenu(); return true; }
  if (e.shiftKey && k === 'd') { if (f3dDuplicate()) f3dModalStart('move', true); return true; }
  if (e.altKey && k === 'a') { F3D.sel.clear(); F3D.active = null; f3dChanged(false); return true; }
  if (e.shiftKey || e.altKey) return false;
  if (k === 'a') { const l = f3dLayer(); F3D.sel = new Set(l.scene.objects.map(o => o.id)); if (!F3D.active && l.scene.objects.length) F3D.active = l.scene.objects[l.scene.objects.length - 1].id; f3dChanged(false); return true; }
  if (k === 'g') { f3dModalStart('move'); return true; }
  if (k === 'r') { f3dModalStart('rotate'); return true; }
  if (k === 's') { f3dModalStart('scale'); return true; }
  if (k === 'x' || e.key === 'Delete') { f3dDelete(); return true; }
  return false;
}
function f3dHistory(fn) {
  if (stepsLate) { stepQueue.push(() => (F3D ? f3dHistory(fn) : fn())); return; }      // (a photo still coming in: its step first, stepLate)
  const l = f3dLayer(), camNow = l && JSON.parse(JSON.stringify(l.scene.camera));
  fn();
  const nl = f3dLayer();
  if (!nl) return f3dLeave();
  if (camNow) nl.scene.camera = camNow;
  // selected after it: what came back, else what still stands, else what was in hand before the object that went was made
  const ids = new Set(nl.scene.objects.map(o => o.id)), had = new Set(l ? l.scene.objects.map(o => o.id) : []), back = [...ids].filter(id => !had.has(id)), left = a => a.filter(id => ids.has(id)), were = F3D.sel.size;
  F3D.sel = new Set(back.length ? back : left([...F3D.sel]));
  if (!F3D.sel.size && were) F3D.sel = new Set(left(F3D.from || []));
  if (!F3D.sel.has(F3D.active)) F3D.active = [...F3D.sel].pop() || null;
  f3dChanged(false);
}
// Undo and Redo from anywhere else (the Edit menu, Ctrl P, the History window) while working in a scene go the same way: the
// view did not hear of them, and Edit Mode went on, its keys dead, over an object that was no mesh any more
{ let on = false;
  const wrap = fn => function () { if (!F3D || on) return fn(); on = true; try { return f3dHistory(fn); } finally { on = false; } };
  undo = wrap(undo); redo = wrap(redo); }

/* ----- adding, duplicating, deleting ----- */
// a name nothing in the scene has, numbered as Blender does: Cube, Cube.001, Cube.002 (used: the names taken, added to)
const f3dNames = l => new Set(l.scene.objects.map(o => o.name));
function f3dName(name, used) {
  const base = name.replace(/\.\d{3}$/, '');
  let out = used.has(name) ? null : name;
  for (let n = 1; !out; n++) { const t = base + '.' + String(n).padStart(3, '0'); if (!used.has(t)) out = t; }
  used.add(out);
  return out;
}
function f3dAddMenu(x, y) {
  if (!F3D) return;
  const r = F3D.el.getBoundingClientRect();
  if (x == null) { x = r.left + F3D.last[0]; y = r.top + F3D.last[1]; }
  openPop([...TGGL3D.SHAPES.map(type => ({ label: TGGL3D.SHAPE_NAMES[type], run: () => f3dAdd(type) })), 'sep', ...f3dAddMore(x, y)], x, y);
}
// a new object that would sit wholly inside another (at the 3D cursor, in the cube a scene starts with) cannot be seen: it goes
// beside that one, along X
function f3dInSight(o, objs) {
  for (let n = 0; n < 50; n++) {
    const b = TGGL3D.bounds([o]), hid = b && objs.find(x => { const c = !x.hidden && (x.alpha ?? 1) === 1 && TGGL3D.bounds([x]); return c && [0, 1, 2].every(k => b[0][k] >= c[0][k] - 1e-4 && b[1][k] <= c[1][k] + 1e-4); });
    if (!hid) return;
    const c = TGGL3D.bounds([hid]);
    o.pos[0] = +(o.pos[0] + c[1][0] - b[0][0] + 0.5).toFixed(3);
  }
}
function f3dAdd(type) {
  const l = f3dLayer();
  if (!l) return;
  checkpoint();
  const L = f3dLayer(), o = f3dShape(type, f3dCursor());
  o.name = f3dName(o.name, f3dNames(L));
  F3D.from = [...F3D.sel];
  f3dInSight(o, L.scene.objects);
  L.scene.objects.push(o);
  for (const p of f3dPlugins()) if (p.added) p.added(o);
  F3D.sel = new Set([o.id]); F3D.active = o.id;
  f3dChanged();
  F3D.el.focus({ preventScroll: true });
}
function f3dDuplicate() {
  const os = f3dSelObjs();
  if (!os.length) { f3dHint(); return false; }
  checkpoint();
  const L = f3dLayer(), used = f3dNames(L), copies = f3dSelObjs().map(o => ({ ...JSON.parse(JSON.stringify(o)), id: f3dId(), name: f3dName(o.name, used) }));
  F3D.from = [...F3D.sel];
  L.scene.objects.push(...copies);
  F3D.sel = new Set(copies.map(o => o.id)); F3D.active = copies[copies.length - 1].id;
  f3dChanged();
  return true;
}
function f3dDelete() {
  if (!f3dSelObjs().length) return f3dHint();
  checkpoint();
  const L = f3dLayer();
  L.scene.objects = L.scene.objects.filter(o => !F3D.sel.has(o.id));
  F3D.sel.clear(); F3D.active = null;
  f3dChanged();
}
// the plugins' right-click rows used less often, folded into one row each (app-ui.js popFold)
const F3D_FOLDS = [[/^(Join|Apply|Set Origin|Convert to Mesh|Shadeless|Unlink)/, 'Object'], [/^(Gizmo|Pivot point|Box select|Menus and tools)/, 'Viewport']];
const f3dFolded = list => list.map(it => { if (!it || it === 'sep' || it.fold || it.inline) return it; const f = F3D_FOLDS.find(([re]) => re.test(it.label || '')); return f ? { ...it, fold: f[1] } : it; });
function f3dMenu(x, y) {
  if (f3dPlug('ctxMenu', x, y)) return;      // (a plugin's own menu: Edit Mode's)
  const has = f3dSelObjs().length > 0;
  openPop([
    { label: 'Add', kbd: 'Shift A', more: true, run: () => f3dAddMenu(x, y) },
    'sep',
    { label: 'Move', inline: 'Transform', kbd: 'G', disabled: !has, run: () => f3dModalStart('move') },
    { label: 'Rotate', inline: 'Transform', kbd: 'R', disabled: !has, run: () => f3dModalStart('rotate') },
    { label: 'Scale', inline: 'Transform', kbd: 'S', disabled: !has, run: () => f3dModalStart('scale') },
    { label: 'Duplicate', inline: 'Edit', kbd: 'Shift D', disabled: !has, run: () => { if (f3dDuplicate()) f3dModalStart('move', true); } },
    { label: 'Delete', inline: 'Edit', kbd: 'X', danger: true, disabled: !has, run: f3dDelete },
    'sep',
    { label: 'Colour…', disabled: !has, run: () => f3dColour() },
    ...f3dMenuMore(),
    ...f3dFolded(f3dPlugAll('menu')),      // (the plugins' rows, the rarer ones folded: f3dFolded)
    { label: 'Export scene as .glb…', run: f3dExportGLB },
    { label: 'Frame all', inline: 'View', kbd: 'Home', run: () => F3D.nav.frame(TGGL3D.bounds(f3dLayer().scene.objects)) },
    ...(F3D.id === M3D_ID ? [] : [{ label: 'Full screen (locked)', inline: 'View', short: 'Full screen', checked: !!F3D.fit, run: () => f3dFitToggle() }]),      // (the 3D mode: always full window)
    ...(F3D.id === M3D_ID ? [] : [{ label: 'Leave 3D frame', kbd: 'Esc', run: f3dLeave }]),      // (… with nothing to leave to)
  ], x, y);
}
function f3dColour() {
  const os = f3dSelObjs();
  if (!os.length) return;
  const input = document.createElement('input');
  input.type = 'color'; input.value = os[os.length - 1].color;
  let started = false;
  input.addEventListener('input', () => {
    if (!started) { checkpoint(); started = true; }
    for (const o of f3dSelObjs()) o.color = input.value;
    f3dChanged(false);
  });
  input.addEventListener('change', () => { scheduleSave(); renderLayers(); });
  input.click();
}

// an event the open frame hands to the design canvas (a design scroll or pan that crosses the frame), as if aimed at it
let f3dPassing = false;
function f3dToDesign(e, Kind, more) {
  f3dPassing = true;
  try { cv.dispatchEvent(new Kind(e.type, { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, ...more })); }
  finally { f3dPassing = false; }
}
document.addEventListener('pointerdown', e => { if (F3D && F3D.id !== M3D_ID && e.target === cv && !f3dPassing) f3dLeave(); }, true);      // a click on the design canvas outside the frame closes it; panels, tools and menus keep it open (in Design keys)
window.addEventListener('keydown', e => {
  if (F3D || e.key !== 'Enter' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || !designing()) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open]') || (e.target.closest && kbdNav(e))) return;      // (a question's own button, a control in focus)
  const l = selMedia();
  if (l && l.kind === 'frame3d' && !tfActive(l)) { e.preventDefault(); f3dEnter(l); }
});
