/* The chrome vortex (a 3D frame plugin; spec docs/superpowers/specs/2026-12-02-rendered-look-design.md §5): File › New
   chrome vortex makes a Rendered 3D frame in the Dark studio filled by vortex.js (blades, ribs, thorns, the neon sigil).
   Its parts are ordinary mesh objects tagged o.vortex (their part's key), so they can be moved, turned, recoloured or
   deleted like any other; the frame keeps scene.vortex (the settings). A project saves the settings and, for each part,
   what was changed from the piece the settings give (edits by key: transform, colour, material, deleted), never the
   meshes; reading rebuilds them. Properties › Vortex changes the settings (rebuilt, edits kept by key, objects added by hand
   kept); Detach makes the parts plain meshes (then saved whole). */

const VX_MAT = { chrome: { color: '#34373f', metal: 1, rough: 0.08 }, rib: { color: '#3a3d45', metal: 1, rough: 0.05 }, neon: { color: '#000000', metal: 0, rough: 0.3, emissive: '#ff1a1a', emitStrength: 12 },
  bright: { color: '#bfc3ca', metal: 1, rough: 0.05 }, dark: { color: '#1e2026', metal: 1, rough: 0.06 }, iris: { color: '#34373f', metal: 1, rough: 0.07, film: { nm: 480, ior: 1.45 } }, gold: { color: '#e6bf6b', metal: 1, rough: 0.18 } };
// colour schemes: what each of vortex.js's materials becomes (the Chrome studio's Make page); none: as built
const VX_SCHEMES = {
  dark: { chrome: 'chrome', rib: 'rib', bright: 'chrome', iris: 'chrome', gold: 'chrome', dark: 'dark' },
  bright: { chrome: 'bright', rib: 'bright', dark: 'bright', iris: 'bright', gold: 'bright' },
  iris: { chrome: 'iris', rib: 'iris', bright: 'iris', dark: 'iris', gold: 'iris' },
  gold: { chrome: 'gold', rib: 'dark', bright: 'gold', iris: 'gold', dark: 'dark' },
  candy: { chrome: 'bright', rib: 'bright', dark: 'bright', iris: 'bright', gold: 'bright' },
};
// a part's material: a name (VX_MAT), or color:#hex (glossy), metal:#hex (coloured metal), neon:#hex (glowing), through the scheme
function vxMat(mat, scheme, i, key = '') {
  const sc = VX_SCHEMES[scheme];
  if (sc && sc[mat]) mat = sc[mat];
  if (scheme === 'candy' && /^(color|metal):/.test(mat)) mat = 'color:' + ['#ff4f7a', '#7dff4a', '#3d6bff', '#ffd23f'][i % 4];
  const m = /^(color|metal|neon):(#[0-9a-f]{6})$/i.exec(mat);
  if (m) return m[1] === 'color' ? { color: m[2], metal: 0, rough: 0.12 } : m[1] === 'metal' ? { color: m[2], metal: 1, rough: 0.1 } : { color: '#000000', metal: 0, rough: 0.3, emissive: m[2], emitStrength: 6 };
  const out = VX_MAT[mat] || VX_MAT.chrome;
  if (out.film && key) { let h = 2166136261; for (let k = 0; k < key.length; k++) h = Math.imul(h ^ key.charCodeAt(k), 16777619); return { ...out, film: { ...out.film, nm: 260 + ((h >>> 0) % 460) } }; }      // (thin-film: each part its own thickness, so the colours shift across the piece)
  return out;
}
const VX_BUILT = new Map();
// the piece the settings give, as frame objects (kept for the last few settings: a reload or an undo builds nothing)
const vxLayerOf = k => { const m = /^L(\d+)/.exec(k); return m ? +m[1] : 0; };
function vxBase(v) {
  const key = JSON.stringify(TGVortex.clean(v));
  if (VX_BUILT.has(key)) { const b = VX_BUILT.get(key); VX_BUILT.delete(key); VX_BUILT.set(key, b); return b; }
  const b = TGVortex.build(v).map(p => ({ id: 'vx-' + p.key.replace(/\./g, '_'), type: 'mesh', name: p.key, vortex: p.key, pos: p.pos.slice(), rot: p.rot.slice(), scale: p.scale.slice(), smooth: true, mesh: vxJsonSafe(p.mesh), ...vxMat(p.mat, v.scheme, vxLayerOf(p.key), p.key.split('.')[0]) }));
  VX_BUILT.set(key, b);
  while (VX_BUILT.size > 4) VX_BUILT.delete(VX_BUILT.keys().next().value);
  return b;
}
// a part's mesh copied as JSON (Shift D, Ctrl C, a frame duplicated) gives plain arrays, not { 0: … } objects, and no key: the
// copy is a mesh of its own from then on
function vxJsonSafe(m) { if (m && !m.toJSON) Object.defineProperty(m, 'toJSON', { value() { return { pos: Array.from(this.pos), nrm: Array.from(this.nrm), idx: Array.from(this.idx) }; } }); return m; }
// a tagged object is still its part only with the part's own id and mesh and nothing changed outside VX_FIELDS; anything else
// (a duplicate, a mesh changed in Edit Mode, a modifier, a new name, pictures) is saved whole, as any object
const VX_KEEP = new Set(['id', 'type', 'name', 'vortex', 'mesh', 'smooth']);
function vxIsPart(o, base) {
  if (!base || o.id !== base.id || !o.mesh || o.mesh.key !== base.mesh.key || o.name !== base.name || !!o.smooth !== !!base.smooth) return false;
  for (const k of Object.keys(o)) if (!VX_KEEP.has(k) && !VX_FIELDS.includes(k)) return false;
  return true;
}
const vxBaseMap = scene => new Map(vxBase(vxFrom(scene)).map(o => [o.vortex, o]));
const vxWhole = o => { const { vortex, ...x } = o; return JSON.parse(JSON.stringify(x)); };      // (saved as any mesh object: plain arrays)
const VX_FIELDS =['pos', 'rot', 'scale', 'color', 'metal', 'rough', 'emissive', 'emitStrength', 'alpha', 'film', 'dispersion', 'hidden'];
const vxSame = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// the parts as the settings give them, with the edits by key: changed fields replaced, deleted ones left out
function vxParts(vx) {
  const ed = vx.edits || {};
  return vxBase(vx).filter(o => !(ed[o.vortex] && ed[o.vortex].deleted)).map(o => {
    const e = ed[o.vortex], x = { ...o, pos: o.pos.slice(), rot: o.rot.slice(), scale: o.scale.slice() };
    if (e) for (const k of VX_FIELDS) if (k in e) { if (e[k] === null) delete x[k]; else x[k] = JSON.parse(JSON.stringify(e[k])); }
    return x;
  });
}
// the settings the parts in the scene were built from (scene._vxFrom, never saved; the settings themselves when it is missing)
const vxFrom = scene => scene._vxFrom || TGVortex.clean(scene.vortex);
// what differs from the piece those settings give: { [key]: { field: value | null (taken off), deleted } }
function vxEdits(scene) {
  const base = vxBaseMap(scene), now = new Map(scene.objects.filter(o => o.vortex && vxIsPart(o, base.get(o.vortex))).map(o => [o.vortex, o])), edits = {};
  for (const [k, b] of base) {
    const o = now.get(k);
    if (!o) { edits[k] = { deleted: true }; continue; }
    const e = {};
    for (const f of VX_FIELDS) if (!vxSame(o[f], b[f])) e[f] = o[f] === undefined ? null : JSON.parse(JSON.stringify(o[f]));
    if (Object.keys(e).length) edits[k] = e;
  }
  return edits;
}
const vxClean = v => { const c = TGVortex.clean(v), ed = v && v.edits && typeof v.edits === 'object' ? v.edits : {}, out = {};
  for (const [k, e] of Object.entries(ed).slice(0, 4000)) if (/^(b\d+(\.(rib|t\d+))?|sigil\.[a-z]+\d+|L\d+b\d+m?(\.(rib|t\d+))?|center)$/.test(k) && e && typeof e === 'object') {
    const x = {}; if (e.deleted) x.deleted = true;
    for (const f of VX_FIELDS) if (f in e) x[f] = e[f] === null ? null : JSON.parse(JSON.stringify(e[f]));
    out[k] = x;
  }
  return { ...c, edits: out }; };
// the frame's scene as saved: the parts left out, their edits kept (app-frame3d.js's write)
function vxSaved(scene) {
  if (!scene || !scene.vortex) return scene;
  const { _vxFrom, ...rest } = scene, base = vxBaseMap(scene);
  // (the settings the parts match, not ones still waiting to be built; objects no longer their part saved whole)
  return { ...rest, vortex: { ...vxFrom(scene), edits: vxEdits(scene) }, objects: scene.objects.filter(o => !o.vortex || !vxIsPart(o, base.get(o.vortex))).map(o => (o.vortex ? vxWhole(o) : o)) };
}
// a copy (duplicate, paste): the saved form, its parts built again (a JSON copy would turn the meshes' typed arrays into objects)
function vxCopy(scene) {
  const c = JSON.parse(JSON.stringify(vxSaved(scene)));
  c.objects = [...vxParts(c.vortex), ...c.objects]; c._vxFrom = TGVortex.clean(c.vortex);
  return c;
}
// the settings changed (Properties, a new seed): the parts built again, each keeping its edits; objects added by hand stay
function vxRebuild(scene) {
  const base = vxBaseMap(scene), keep = scene.objects.filter(o => !o.vortex || !vxIsPart(o, base.get(o.vortex))).map(o => (o.vortex ? vxWhole(o) : o)), edits = vxEdits(scene);
  scene.vortex = { ...TGVortex.clean(scene.vortex), edits };
  scene.objects = [...vxParts(scene.vortex), ...keep];
  scene._vxFrom = TGVortex.clean(scene.vortex);
}
function vxNew() {
  if (!designing()) return;
  newFrame3d();
  const l = F3D ? f3dLayer() : font.design.layers.find(x => x.id === font.design.active);
  if (!l || l.kind !== 'frame3d') return;
  const q = TGCam3D.math.qLookAlong([0.05, 0.12, -1], [0, 1, 0]);
  l.name = 'Spiral array';
  l.scene.look = 'rendered';
  l.scene.world = TGRender.cleanWorld({ preset: 'dark' });
  l.scene.render = TGRender.cleanRender({ look: 'punchy' });
  l.scene.camera = { target: [0.3, -0.6, 0], rot: q, dist: 15, ortho: false, lens: 40 };
  l.scene.inCam = true; l.scene.camLock = true;
  l.scene.vortex = { ...TGVortex.clean(null), edits: {} };
  l.scene.objects = vxParts(l.scene.vortex); l.scene._vxFrom = TGVortex.clean(l.scene.vortex);
  if (F3D) { F3D.sel = new Set(); F3D.active = null; }
  f3dCache.clear(); f3dChanged(); renderLayers(); renderProps();
}
function vxDetach(l) {
  if (!l || !l.scene.vortex) return;
  checkpoint();
  for (const o of l.scene.objects) { delete o.vortex; if (o.mesh && o.mesh.pos && ArrayBuffer.isView(o.mesh.pos)) o.mesh = { pos: Array.from(o.mesh.pos), nrm: Array.from(o.mesh.nrm), idx: Array.from(o.mesh.idx) }; }      // (plain meshes, saved whole)
  delete l.scene.vortex; delete l.scene._vxFrom;
  f3dCache.clear(); f3dChanged(); renderProps();
}
let vxTimer = 0;
const vxSoon = l => { clearTimeout(vxTimer); vxTimer = setTimeout(() => { vxRebuild(l.scene); f3dCache.clear(); f3dChanged(false); }, 120); };      // (sliders stay smooth: one build after they rest)

F3D_PLUGINS.push({
  // reading a project (or an undo step): the parts built again from the settings and their edits
  clean(raw, out) {
    if (!raw.vortex || typeof raw.vortex !== 'object') return;
    out.vortex = vxClean(raw.vortex);
    const tagged = new Set((raw.objects || []).filter(o => o && o.vortex).map(o => o.id));
    out.objects = [...vxParts(out.vortex), ...out.objects.filter(o => !tagged.has(o.id))];      // (a part saved whole, no longer tagged, stays)
    out._vxFrom = TGVortex.clean(out.vortex);
  },
  props(l, K) {
    const L = () => (l.id === M3D_ID ? m3dHost() : layerById(l.id) || l), vx = () => L().scene.vortex;
    if (!vx()) return [];
    const D = TGVortex.DEF, scaleOf = k => vx()[k][1] / D[k][1], setScale = (k, f) => { vx()[k] = [D[k][0] * f, D[k][1] * f]; vxSoon(L()); };
    const rows = () => [
      K.mk('div', { className: 'ly-pair' }, pSlider('f3dturn', 'Seed: another arrangement', 0, 9999, 1, () => vx().seed, x => { vx().seed = x; vxSoon(L()); }, x => String(Math.round(x))),
        pAction('f3dlight', 'New seed', () => { checkpoint(); vx().seed = Math.floor(Math.random() * 10000); vxRebuild(L().scene); f3dCache.clear(); f3dChanged(); renderProps(); })),
      K.mk('div', { className: 'ly-pair' }, pSlider('f3dstrength', 'Count', 1, 300, 1, () => vx().count, x => { vx().count = x; vxSoon(L()); }, x => String(Math.round(x))),
        pSlider('size', 'Length', 0.2, 3, 0.05, () => scaleOf('length'), x => setScale('length', x), x => (+x).toFixed(2) + '×')),
      K.mk('div', { className: 'ly-pair' }, pSlider('size', 'Width', 0.2, 3, 0.05, () => scaleOf('width'), x => setScale('width', x), x => (+x).toFixed(2) + '×'),
        pSlider('f3dturn', 'Curl', 0, 2, 0.05, () => scaleOf('curl'), x => setScale('curl', x), x => (+x).toFixed(2) + '×')),
      K.mk('div', { className: 'ly-pair' }, pSlider('f3dheight', 'Radial spread', 0.2, 3, 0.05, () => scaleOf('spread'), x => setScale('spread', x), x => (+x).toFixed(2) + '×'),
        pSlider('f3dsoft', 'Spikes per profile (max)', 0, 8, 1, () => vx().thorns[1], x => { vx().thorns = [Math.min(vx().thorns[0], x), x]; vxSoon(L()); }, x => String(Math.round(x)))),
      K.strip(pToggle('f3dmetal', 'Inset rib: a raised step along each profile', () => vx().rib, x => { vx().rib = x; vxRebuild(L().scene); f3dCache.clear(); f3dChanged(); }),
        pToggle('f3dsun', 'Emissive emblem', () => vx().sigil, x => { vx().sigil = x; vxRebuild(L().scene); f3dCache.clear(); f3dChanged(); }),
        pAction('f3dx', 'Detach: the parts become plain objects (saved whole)', () => vxDetach(L()))),
    ];
    return [K.sec('f3d-vortex', 'Array: profiles, emblem, seed', 'f3dview', rows)];
  },
});
