/* Rendered Volumes (a Volume with a Render card after it, app-rendermod.js; the typeface's with render: 'rendered'): every one on the design is put into one shared 3D
   scene (RVS) and drawn by render3d.js as Blender's EEVEE draws a view, so a chrome letter reflects the letters and layers
   beside it. Each layer's pass hands in its solid; the scene is drawn once at the start of a paint from the solids seen
   in the paint before, and each layer takes back only its own pixels (cut by object id), so the stack after the Volume
   and the layer order are untouched. A scene still settling (or just changed) asks for the next paint. Off the design
   (the typeface's Volume: glyph editor, preview strip, Lettering's word) a solid is drawn alone, 4 samples.
   Space: design units, x right, y up, z toward the viewer; the world fixed to the screen (its +Z is toward the viewer, as
   the chrome vortex study looked down on its piece). Spec: docs/superpowers/specs/2026-12-02-rendered-look-design.md §4. */

const RVS = { scene: new Map(), next: null, out: new Map(), sceneSig: '', drawnSig: '', want: false, asked: 0, n: 0, done: true, gen: 0, last: { sig: '', t: 0 }, alone: 0 };
const RV_BAKE = new Map();
let RV_BAKE_N = 0;
// the design's world and render settings for Rendered Volumes (font.design.world / .render, saved in the project)
// (drawing reads a default without storing it; editing (rvWorldEdit) stores the design's own, so a project changes only when the world is changed)
const RV_WORLD0 = TGRender.cleanWorld({ preset: 'dark' });
// (RV_OVERRIDE: a world and render settings for pictures made aside, the Chrome studio's thumbnails)
let RV_OVERRIDE = null;
const rvWorld = () => (RV_OVERRIDE && RV_OVERRIDE.world) || font.design.world || RV_WORLD0;
const rvWorldEdit = () => { const d = font.design; if (!d.world) d.world = TGRender.cleanWorld({ preset: 'dark' }); return d.world; };
// (sizes here are design units: AO and ray thickness reach as far as a letter's bevel, not 0.2 of one)
const rvRender = () => { const r = TGRender.cleanRender((RV_OVERRIDE && RV_OVERRIDE.render) || font.design.render); return { ...r, ao: { ...r.ao, distance: Math.max(r.ao.distance, 2) }, rt: { ...r.rt, thickness: Math.max(r.rt.thickness, 6) } }; };

/* ----- a solid in the scene ----- */
// The solid as TGVolume.render draws it (turned, its depth set, put in perspective), baked to points centred on the crop:
// x right, y up, z toward the viewer, in crop pixels; normals turned (not bent by the perspective). Kept per mesh and settings.
// (size: a text's font size in pixels, as volPass gives TGVolume.render: it sets the perspective's distance there too; slot: the
// layer's Volume, so a solid baked again replaces its own on the card instead of piling up)
const RV_SLOT = new Map();
function rvBake(m, v, w, h, size = 0, slot = '') {
  const key = [m.pos.length, m.idx.length, w, h, size, v.depth, v.bevel, v.round, v.tilt, v.turn, v.spin, v.persp].join(',');
  const kept = RV_BAKE.get(m);
  if (kept && kept.key === key) return kept.b;
  const o = TGVolume.clean(v), S = size > 0 ? Math.max(size, Math.max(w, h) * 0.5) : Math.max(w, h), cx = w / 2, cy = -h / 2, dist = S * (0.6 + 12 * Math.pow(1 - o.persp / 100, 2.2));
  let dz = 0, front = m.front;
  if (m.tr && m.zs) { const d = TGVolume.dims(m.tr, o, m.size); if (Math.abs(d.bev - m.bev) < 1e-6 && (d.ext > 0) === (m.ext > 0)) { dz = d.ext - m.ext; front = Math.max(d.D / 2, 1e-3); } }
  const turn = TGVolume.orient(o), a = turn(1, 0, 0), b = turn(0, 1, 0), c = turn(0, 0, 1), N = m.pos.length / 3, P = m.pos, Q = m.nrm;
  const pos = new Float32Array(N * 3), nrm = new Float32Array(N * 3), uv = new Float32Array(N * 2), box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < N; i++) {
    const x = P[i * 3] - cx, y = P[i * 3 + 1] - cy, z = P[i * 3 + 2] + (dz && m.zs ? m.zs[i] * dz : 0);
    const X = a[0] * x + b[0] * y + c[0] * z, Y = a[1] * x + b[1] * y + c[1] * z, Z = a[2] * x + b[2] * y + c[2] * z;
    const s = dist / Math.max(dist * 0.2, dist - (Z - front));
    const lx = X * s, ly = Y * s, lz = Z * s;
    pos[i * 3] = lx; pos[i * 3 + 1] = ly; pos[i * 3 + 2] = lz;
    const nx = Q[i * 3], ny = Q[i * 3 + 1], nz = Q[i * 3 + 2];
    nrm[i * 3] = a[0] * nx + b[0] * ny + c[0] * nz; nrm[i * 3 + 1] = a[1] * nx + b[1] * ny + c[1] * nz; nrm[i * 3 + 2] = a[2] * nx + b[2] * ny + c[2] * nz;
    if (m.ownUV) { uv[i * 2] = m.uv[i * 2]; uv[i * 2 + 1] = 1 - m.uv[i * 2 + 1]; }      // (pieces moved apart: their own place in the picture, app-pieces.js)
    else { uv[i * 2] = P[i * 3] / w; uv[i * 2 + 1] = 1 + P[i * 3 + 1] / h; }      // (gl3d.js uploads pictures flipped: v counts from the bottom)
    if (lx < box[0]) box[0] = lx; if (ly < box[1]) box[1] = ly; if (lz < box[2]) box[2] = lz; if (lx > box[3]) box[3] = lx; if (ly > box[4]) box[4] = ly; if (lz > box[5]) box[5] = lz;
  }
  const bk = { pos, nrm, uv, idx: m.idx, box, key: 'rvb:' + (++RV_BAKE_N) };      // (its own key: baked once, never changed)
  if (slot) { const old = RV_SLOT.get(slot); if (old && old !== bk.key) TGGL3D.dropMesh(old); RV_SLOT.set(slot, bk.key); }
  RV_BAKE.set(m, { key, b: bk });
  if (RV_BAKE.size > 64) RV_BAKE.delete(RV_BAKE.keys().next().value);
  return bk;
}
// the object for render3d.js: the baked solid placed at (cx, cy) design units, q design units per crop pixel; its surface
function rvObject(id, bk, cx, cy, q, v, face) {
  const S = VOL_SURFACES[v.surface] || VOL_SURFACES.chrome, o = { id, type: 'mesh', pos: [cx, cy, 0], rot: [0, 0, 0, 1], scale: [q, q, q], mesh: bk, smooth: true, metal: S.metal, rough: S.rough, color: S.color || '#ffffff' };
  if (S.useFace) { o.image = { canvas: face }; o.color = '#ffffff'; }
  if (S.glow) { o.emissive = '#ffffff'; o.emitStrength = S.glow; o.maps = { emit: { canvas: face } }; o.color = '#000000'; }
  if (v.tint) { if (S.glow) o.emissive = v.tint; else { delete o.image; o.color = v.tint; } }      // (a colour of its own: the metal's tint, the glow's colour)
  if (v.rough != null) o.rough = v.rough;
  return o;
}
// the face's picture per slot, made again only when it changes; the one it replaces is let go on the card
const RV_FACE = new Map();
const rvFace = (data, w, h, slot = '') => {
  const sig = w + 'x' + h + '|' + stkSig(data), kept = slot && RV_FACE.get(slot);
  if (kept && kept.sig === sig) return kept.c;
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  if (slot) { if (kept) TGGL3D.dropTexture(kept.c); RV_FACE.set(slot, { sig, c }); }
  return c;
};

/* ----- drawing the scene and cutting it ----- */
// a camera looking straight down -Z at the box [x0, y0, x1, y1] (design units, y up), drawn w x h pixels
function rvCamera(x0, y0, x1, y1, z0, z1, w, h) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 2, hh = (y1 - y0) / 2, zc = z1 + 10, n = 1, f = zc - z0 + 10;
  const view = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -cx, -cy, -zc, 1]), proj = new Float64Array(16);
  proj[0] = 1 / hw; proj[5] = 1 / hh; proj[10] = -2 / (f - n); proj[14] = -(f + n) / (f - n); proj[15] = 1;
  const vp = new Float64Array(16);
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { let s = 0; for (let k = 0; k < 4; k++) s += proj[k * 4 + b] * view[a * 4 + k]; vp[a * 4 + b] = s; }
  return { view, proj, viewProj: vp, ortho: true, dist: zc, lens: 50, w, h };
}
// the box an object covers (design units, y up)
const rvBox = o => { const b = o.mesh.box, q = o.scale[0]; return [o.pos[0] + b[0] * q, o.pos[1] + b[1] * q, b[2] * q, o.pos[0] + b[3] * q, o.pos[1] + b[4] * q, b[5] * q]; };
// Draws objs (the scene) through the box at k pixels per design unit; returns Map id -> { canvas, box } of each object's
// own pixels. opts: { accKey, moving, exportFull, samples }
let RV_DRAWN = 0;
const RV_DRAWS = () => RV_DRAWN;
function rvDraw(objs, box, k, opts) {
  RV_DRAWN++;
  const pad = 2 / k, x0 = box[0] - pad, y0 = box[1] - pad, x1 = box[3] + pad, y1 = box[4] + pad;
  k = Math.min(k, 4096 / Math.max(x1 - x0, 1e-9), 4096 / Math.max(y1 - y0, 1e-9));      // (past 4096 px drawn smaller, at its true scale: the cuts say so)
  const W = Math.max(1, Math.round((x1 - x0) * k)), H = Math.max(1, Math.round((y1 - y0) * k));
  const z0 = Math.min(...objs.map(o => rvBox(o)[2])), z1 = Math.max(...objs.map(o => rvBox(o)[5]));
  const cam = rvCamera(x0, y0, x1, y1, z0, z1, W, H), first = objs[0] && objs[0].v ? objs[0].v : null;
  const la = (first ? first.light : 135) * Math.PI / 180, le = (first ? first.height : 45) * Math.PI / 180;      // (x right, y up: 135 points to the top left, as Photoshop's light)
  const render = opts.samples ? { ...rvRender(), samples: opts.samples } : rvRender();
  const scene = { objects: objs, background: null, look: 'rendered', world: rvWorld(), render,
    light: { type: 'sun', strength: 1, azimuth: la / Math.PI * 180, elevation: le / Math.PI * 180 } };      // (the Volume's light angle, Photoshop's way: 135 from the top left, as the sun)
  const gcv = TGGL3D.render(scene, null, W, H, { camObj: cam, accKey: opts.accKey, moving: opts.moving, exportFull: opts.exportFull, keepExport: true });
  if (!gcv) return null;
  const gl = TGGL3D.glContext(), out = new Map();
  for (const o of objs) {
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!TGRender.presentOnly(o.id)) continue;
    const b = rvBox(o), px0 = Math.max(0, Math.floor((b[0] - x0) * k) - 2), py0 = Math.max(0, Math.floor((y1 - b[4]) * k) - 2);
    const pw = Math.min(W - px0, Math.ceil((b[3] - b[0]) * k) + 4), ph = Math.min(H - py0, Math.ceil((b[4] - b[1]) * k) + 4);
    if (pw < 1 || ph < 1) continue;
    const c = document.createElement('canvas'); c.width = pw; c.height = ph;
    c.getContext('2d').drawImage(gcv, px0, py0, pw, ph, 0, 0, pw, ph);
    out.set(o.id, { canvas: c, x: x0 + px0 / k, y: y1 - py0 / k, k });      // (x, y: the cut's top left in design units, y up)
  }
  if (opts.exportFull) TGRender.exportDone(gl);
  return out;
}

/* ----- the passes ----- */
// a Volume pass with render 'rendered' (volPass): m the solid, data its face (crop w x h), k crop pixels per unit
function rvPixels(l, s, m, data, w, h, k, v, size, forExport) {
  if (!TGRender.available(TGGL3D.glContext())) return null;
  const at = typeof fxPassAt !== 'undefined' ? fxPassAt : null;
  const onDesign = l && l !== FX_TYPEFACE && l.id && designing() && at && Math.abs(at.t.b) < 1e-9 && Math.abs(at.t.c) < 1e-9;
  if (!onDesign) return rvAlone(m, v, data, w, h, size);
  // where the crop's middle is on the design: crop pixel -> device pixel (fxPaint's box R at scale s) -> design unit
  const { t, R, s: sc, x0, y0, ox, oy } = at, dx = R[0] + (x0 - ox + w / 2) / sc, dy = R[1] + (y0 - oy + h / 2) / sc;
  if (!forExport) {      // (what the screen shows, in design units, y up, half as much again round it: the scene is drawn for that only)
    const vw = (typeof cv !== 'undefined' && cv.width) || 2000, vh = (typeof cv !== 'undefined' && cv.height) || 1500, X0 = -t.e / t.a, Y0 = -t.f / t.d, X1 = (vw - t.e) / t.a, Y1 = (vh - t.f) / t.d, mx = (X1 - X0) / 2, my = (Y1 - Y0) / 2;
    RVS.view = [X0 - mx, -(Y1 + my), X1 + mx, -(Y0 - my)]; RVS.k = t.a * sc;
  }
  const ux = (dx - t.e) / t.a, uy = (dy - t.f) / t.d, q = 1 / (sc * t.a);
  const id = l.id + '#' + (s.at != null ? s.at : l.fx.stack.indexOf(s)), o = rvObject(id, rvBake(m, v, w, h, size, id), ux, -uy, q, v, rvFace(data, w, h, id));
  o.v = v; o.sig = [id, gl3dMeshSig(o.mesh), JSON.stringify(v), ux.toFixed(3), uy.toFixed(3), q.toFixed(5), stkSig(data)].join('|');
  const cut = forExport ? rvExportCut(o, t.a * sc) : rvScreenCut(o);
  if (!cut) return null;
  // back in the crop's pixels: the cut's top left relative to the crop's own (design units -> crop pixels)
  const cropX0 = ux - w / 2 * q, cropY0 = uy - h / 2 * q, scale = 1 / (q * cut.k);
  let canvas = cut.canvas;
  if (Math.abs(scale - 1) > 1e-3) { const c = stkCanvas(Math.max(1, Math.round(canvas.width * scale)), Math.max(1, Math.round(canvas.height * scale))); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); canvas = c; }
  return { canvas, ox: (cropX0 - cut.x) / q, oy: (cropY0 - (-cut.y)) / q };
}
const gl3dMeshSig = bk => bk.pos.length + ':' + bk.idx.length + ':' + bk.box.map(v => v.toFixed(2)).join(',');
// on screen: from the last drawing of the shared scene if it has this object as it is now; else the scene drawn at once
function rvScreenCut(o) {
  if (RVS.next) RVS.next.set(o.id, o);
  const kept = RVS.out.get(o.id);
  if (kept && kept.sig === o.sig) return kept;
  const objs = new Map(RVS.scene); objs.set(o.id, o);
  if (RVS.next) for (const [k, x] of RVS.next) objs.set(k, x);
  rvDrawScene([...objs.values()], { moving: true });
  return RVS.out.get(o.id) || null;
}
// draws the scene on screen (at the view's zoom) and keeps each object's cut with its signature
const rvInView = o => { const V = RVS.view, b = rvBox(o); return !V || (b[3] >= V[0] && b[0] <= V[2] && b[4] >= V[1] && b[1] <= V[3]); };
function rvDrawScene(objs, opts) {
  objs = objs.filter(o => o && o.mesh && rvInView(o));      // (off the screen: out of the scene, as Blender's screen tracing sees only the view)
  if (!objs.length) { RVS.done = true; return; }
  const B = objs.map(rvBox), V = RVS.view;
  let box = [Math.min(...B.map(b => b[0])), Math.min(...B.map(b => b[1])), 0, Math.max(...B.map(b => b[3])), Math.max(...B.map(b => b[4])), 0];
  if (V) box = [Math.max(box[0], V[0]), Math.max(box[1], V[1]), 0, Math.min(box[3], V[2]), Math.min(box[4], V[3]), 0];
  const k = RVS.k || 1 / objs[0].scale[0], cuts = rvDraw(objs, box, k, opts);
  if (!cuts) { RVS.done = true; RVS.want = false; return; }
  for (const o of objs) { const c = cuts.get(o.id); if (c) RVS.out.set(o.id, { ...c, sig: o.sig }); }
  const st = TGRender.settle();
  RVS.n = st ? st.n : 1; RVS.done = !!(st && st.done); RVS.gen++;
}
// exports: the scene as last seen on screen with this object as the export has it, all samples, at the export's scale
// (one drawing per export: the first Rendered layer an export meets draws the whole scene at the export's scale, the rest
// take their cuts from it; a screen paint ends it. rvExportBegin / rvExportEnd make it explicit)
let RV_EXP = null;
function rvExportBegin() { RV_EXP = { k: null, cuts: null }; }
function rvExportEnd() { RV_EXP = null; }
function rvExportCut(o, k) {
  const objs = new Map(RVS.scene); objs.set(o.id, o);
  const list = [...objs.values()].filter(x => x && x.mesh), sig = rvSig(new Map(list.map(x => [x.id, x]))).length + ':' + list.length;
  if (RV_EXP && RV_EXP.cuts && Math.abs(RV_EXP.k - k) < 1e-9 && RV_EXP.cuts.has(o.id)) return RV_EXP.cuts.get(o.id);
  const B = list.map(rvBox), box = [Math.min(...B.map(b => b[0])), Math.min(...B.map(b => b[1])), 0, Math.max(...B.map(b => b[3])), Math.max(...B.map(b => b[4])), 0];
  const cuts = rvDraw(list, box, k, { exportFull: true });
  RV_EXP = { k, cuts, sig, keep: !!RV_EXP };
  return cuts && cuts.get(o.id);
}
// off the design (the typeface's Volume, a glyph tile): the solid alone, at its own pixels, 4 samples
function rvAlone(m, v, data, w, h, size) {
  const o = rvObject('alone', rvBake(m, v, w, h, size, 'alone'), 0, 0, 1, v, rvFace(data, w, h, 'alone'));
  o.v = v;
  const b = rvBox(o), cuts = rvDraw([o], b, 1, { exportFull: true, samples: 4 });
  RVS.alone = 4;
  const c = cuts && cuts.get('alone');
  if (!c) return null;
  return { canvas: c.canvas, ox: (-w / 2 - c.x), oy: (-h / 2 + c.y) };
}

/* ----- a paint ----- */
// before the layers are painted: the scene seen in the paint before, drawn (a sample more, or again after a change)
function rvBegin() {
  RVS.next = new Map();
  if (RV_EXP && !RV_EXP.keep) RV_EXP = null;      // (a screen paint: an export's drawing is over)
  if (!RVS.want || !RVS.scene.size) return;
  RVS.want = false;
  const sig = rvSig(RVS.scene), now = performance.now(), moving = sig !== RVS.last.sig && now - RVS.last.t < 150;
  if (sig !== RVS.last.sig) RVS.last = { sig, t: now };
  rvDrawScene([...RVS.scene.values()], { accKey: 'rvs|' + sig, moving });
  RVS.drawnSig = sig; RVS.moving = moving;
}
const rvSig = scene => [...scene.values()].map(o => o.sig).sort().join('||') + '|' + JSON.stringify(font.design.world || null) + JSON.stringify(font.design.render || null);
// after: the solids seen are the scene now (a layer gone, hidden or no longer Rendered leaves it); not settled, or changed
// since it was drawn: the next paint draws it again
function rvEnd() {
  const seen = RVS.next; RVS.next = null;
  if (!seen) return;
  if (seen.size) for (const [k, o] of seen) RVS.scene.set(k, o);
  for (const k of [...RVS.scene.keys()]) {
    const [lid, at] = k.split('#'), l = designing() && font.design.layers.find(x => String(x.id) === lid);
    if (!l || l.visible === false || l.gHid || !volRenderAt(l.fx && l.fx.stack, +at)) { RVS.scene.delete(k); RVS.out.delete(k); RVS.gen++; }      // (gen: kept pictures of rendered layers are stale, so one coming back re-enters the scene; its Volume with a Render card after it: app-rendermod.js)
  }
  for (const [k, o] of [...RVS.scene]) if (!rvInView(o)) { RVS.scene.delete(k); RVS.out.delete(k); }      // (scrolled off the screen: out of the scene)
  if (!RVS.scene.size) { RVS.done = true; return; }
  const sig = rvSig(RVS.scene);
  if (sig !== RVS.drawnSig || !RVS.done) {
    RVS.want = true;
    if (!RVS.asked) RVS.asked = RVS.moving ? setTimeout(rvAgain, 160) : requestAnimationFrame(rvAgain);
  }
}
function rvAgain() { RVS.asked = 0; draw(); }
// what the Layer Style cache keys take in: a layer with a Rendered Volume changes as the scene settles
const rvKeyOf = l => (volRendered(l) ? 'rv' + RVS.gen : '');
{
  const draw0 = draw;
  draw = function () { rvBegin(); try { return draw0.apply(this, arguments); } finally { rvEnd(); } };
}
// for tests and the Properties panel
const rvState = () => ({ objects: RVS.scene.size, n: RVS.n, done: RVS.done, want: RVS.want, gen: RVS.gen });
const rvCutOf = lid => { for (const [k, v] of RVS.out) if (k.split('#')[0] === String(lid)) return v; return null; };
const rvAloneSamples = () => RVS.alone;
