// Typegen app: what the Layer Style window's Depth Map does to layers (spec docs/superpowers/specs/2026-11-23-layer-style-depth-design.md).
// Shares one scope with the other app files (classic scripts, loaded after app-vision.js and before app-fx.js).
//   Plane Projection: a text or picture layer laid on a flat surface of a photo stays attached to it (l.plane).

/* ---------------- plane projection ---------------- */
// l.plane = { layer: the photo's id, plane: { a, b, c } (its depth plane, in the photo's own 0..1 frame), occlude: hide where
// the photo is nearer }, d0: the plane's depth (disparity) where it was put }. The layer's box centre is its place on the
// surface: every time it draws, its four corners (l.warp) are worked out from the plane there. Its size on the surface is
// its box's size where it was put (d0), so typing and resizing grow it and moving it further away makes it smaller, the
// way a real sign on that wall would look. A turn or slant of its own (or a Distort / Perspective / Warp) detaches it, keeping the corners it has.
const planePic = l => {
  const id = l && l.plane && l.plane.layer;
  return (id && font.design.layers.find(x => x.id === id && x.kind === 'media')) || null;
};
function planeDetach(l) { if (l) delete l.plane; }
// -> true when it set l.warp
function planeSync(l) {
  if (!l.plane) return false;
  if (l.rot || l.skx || l.sky || l.mesh) { planeDetach(l); return false; }      // (turned or warped by hand: no longer on the surface)
  const pic = planePic(l);
  if (!pic) { if (!font.design.layers.some(x => x.id === l.plane.layer)) planeDetach(l); return false; }      // (the photo is gone)
  if (!pic.visible || !pic.w || !pic.h) return false;
  const b = boxOf(l);
  if (!b || !(b.w > 0) || !(b.h > 0)) return false;
  const c = picPoint(pic, b.x + b.w / 2, b.y + b.h / 2, true);
  if (!c) return false;
  const d = TGVisionMath.planeDepthAt(l.plane.plane, c.u, c.v);
  if (!(d > 1e-6)) return false;                                 // (at or past the surface's horizon: left as it was)
  if (!(l.plane.d0 > 1e-6)) l.plane.d0 = d;
  const k = d / l.plane.d0;                                      // (further away: smaller)
  const q = TGVisionMath.planeQuad(l.plane.plane, c.u, c.v, k * b.w / pic.w, k * b.h / pic.w, 1, pic.h / pic.w);
  if (!q) return false;
  const Q = q.map(([qu, qv]) => picToDesign(pic, qu, qv));
  const base = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
  const w = Q.flatMap((p, i) => [p[0] - base[i][0], p[1] - base[i][1]]);
  if (!w.every(Number.isFinite)) return false;
  l.warp = w;
  return true;
}
