/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): live link. An object made with Shift A > From layer keeps
   its source layer (o.src.layer) and the scale it was made at (o.src.k); when that layer's shape changes, the object is
   traced and extruded again (same depth, bevel, place and material). No undo step of its own: undoing the layer's edit
   undoes it. Right-click > Unlink from layer stops it. Shares one scope with the other app files (classic scripts). */

const F3D_LINK_SKIP = new Set(['name', 'visible', 'locked', 'opacity', 'blend', 'clip', 'fx', 'x', 'y', 'rot', 'skx', 'sky', 'warp', 'mesh', 'board', 'autoName', 'color', 'shadow', 'outline', 'adj', 'material']);
function f3dLayerKey(l) { return JSON.stringify(l, (k, v) => (k && (k[0] === '_' || F3D_LINK_SKIP.has(k)) ? undefined : v instanceof Set ? [...v] : v)); }
// a layer's outline as rings in the frame's units: centred on its middle, y up, scaled by k (2 / its height when made)
function f3dTraceLayer(src, k) {
  const b = ownBounds(src);
  if (!b) return null;
  const ppu = Math.min(200, 1600 / Math.max(b[2] - b[0] + 0.4, b[3] - b[1] + 0.4)), m = layerMask(src, b, 0.2, ppu, false);
  let paths = TGGrowth.outline(m.alpha, m.w, m.h, { x0: m.x0, y0: m.y0, ppu: m.ppu });
  if (src.kind === 'text') paths = paths.map(p => growMapPath(src, p));
  const rings = TGMesh3D.flattenPaths(paths, 0.5 / ppu);
  if (!rings.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const kk = k || 2 / Math.max(y1 - y0, 1e-6), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { rings: rings.map(r => r.map(([x, y]) => [+((x - cx) * kk).toFixed(4), +(-(y - cy) * kk).toFixed(4)])), k: kk };
}
function f3dLinkSync() {
  if (!(designing() || in3d()) || (typeof drag !== 'undefined' && drag)) return;
  let changed = false;
  // every frame's objects, and the 3D mode's scene (font.scene3d, app-mode3d.js)
  const lists = font.design.layers.filter(l => l.kind === 'frame3d').map(l => l.scene.objects).concat(font.scene3d ? [font.scene3d.objects] : []);
  for (const objs of lists) {
    for (const o of objs) {
      const s = o.src;
      if (!s || !s.layer) continue;
      const src = layerById(s.layer);
      if (!src) continue;
      const key = f3dLayerKey(src);
      if (key === s.key) continue;
      if (!s.key) { s.key = key; continue; }
      const t = f3dTraceLayer(src, s.k);
      s.key = key;
      if (!t) continue;
      s.rings = t.rings;
      o.mesh = f3dExtrudeMesh(s);
      changed = true;
    }
  }
  if (changed) { draw(); scheduleSave(); renderLayers(); if (F3D) f3dSideSync(); }
}
setInterval(f3dLinkSync, 400);

F3D_PLUGINS.push({
  clean(raw, out) {
    const objs = Array.isArray(raw.objects) ? raw.objects : [];
    for (const o of out.objects) {
      if (!o.src) continue;
      const r = objs.find(x => x && x.id === o.id), rs = r && r.src;
      if (!rs || typeof rs.layer !== 'string' || !/^[\w-]{1,40}$/.test(rs.layer)) continue;
      o.src.layer = rs.layer;
      if (typeof rs.key === 'string' && rs.key.length < 4e6) o.src.key = rs.key;
      if (Number.isFinite(+rs.k) && +rs.k > 0) o.src.k = +rs.k;
    }
  },
  menu() {
    const l = f3dLayer(), a = l && l.scene.objects.find(o => o.id === F3D.active);
    if (!a || !a.src || !a.src.layer) return [];
    const src = layerById(a.src.layer);
    return [{ label: `Unlink from “${src ? src.name : 'layer'}”`, run: () => { checkpoint(); const o = f3dLayer().scene.objects.find(x => x.id === a.id); if (o && o.src) { delete o.src.layer; delete o.src.key; delete o.src.k; } f3dChanged(); } }];
  },
});
