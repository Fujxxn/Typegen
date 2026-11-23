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

/* ---------------- behind subject ---------------- */
// l.behind = { layer: the photo's id, near, far, feather (0..1 of its depth: 1 = nearest), on }: the layer is left out wherever
// the photo below is within that depth band, so text goes behind a person or a thing in front. Cut from the layer's own
// paint, before its Layer Style, so a shadow or glow follows only the letters still seen. No copy of the photo is made.
const BEHIND_DEF = { near: 1, far: 0.5, feather: 0.05 };
// the photo it hides behind: its own, else the nearest visible picture below it
function behindPic(l) {
  const ls = font.design.layers, id = l && l.behind && l.behind.layer;
  if (id) return ls.find(x => x.id === id && x.kind === 'media') || null;
  for (let i = ls.indexOf(l) - 1; i >= 0; i--) if (ls[i].kind === 'media' && ls[i].visible) return ls[i];
  return null;
}
// switch it on (or make it) on the nearest picture below; -> l.behind, or null with no picture below
function behindAdd(l) {
  if (l.behind) { l.behind.on = true; return l.behind; }
  const pic = behindPic(l);
  if (!pic) return null;
  l.behind = { layer: pic.id, ...BEHIND_DEF, on: true };
  return l.behind;
}
// the band as a mask in the photo's own frame (255 = left out), kept per photo and band
const behindKept = new Map();            // pic id + band -> { f, canvas }
function behindMask(pic, bh) {
  const f = depthReady(pic) ? depthFull(pic.media.id) : (depthOf(pic.media.id).then(m => { if (m) draw(); }), null);
  if (!f) return null;
  const band = { near: bh.near, far: bh.far, feather: bh.feather }, key = pic.id + ':' + JSON.stringify(band), kept = behindKept.get(key);
  if (kept && kept.f === f) return kept.canvas;
  if (behindKept.size >= 8) behindKept.delete(behindKept.keys().next().value);
  const k = Math.min(1, MASK_MAX / Math.max(f.w, f.h)), d = k < 1 ? TGDepth.resize(f, Math.max(1, Math.round(f.w * k)), Math.max(1, Math.round(f.h * k))) : f;
  const a = TGDepth.mask(d, band), c = document.createElement('canvas'); c.width = d.w; c.height = d.h;
  const g = c.getContext('2d'), im = g.createImageData(d.w, d.h);
  for (let i = 0; i < a.length; i++) im.data[i * 4 + 3] = a[i];
  g.putImageData(im, 0, 0);
  behindKept.set(key, { f, canvas: c });
  return c;
}
// leave out of g (in design units) a mask drawn over the picture's own frame (its turn, slant and flips)
function picMaskCut(g, pic, mask) {
  g.save();
  if (tfOn(pic)) { const [cx, cy] = tfCentre(pic), m = tfMat(pic); g.translate(cx, cy); g.transform(m[0], m[1], m[2], m[3], 0, 0); g.translate(-cx, -cy); }
  g.translate(pic.x + pic.w / 2, pic.y + pic.h / 2);
  g.scale(pic.flipX ? -1 : 1, pic.flipY ? -1 : 1);
  g.globalCompositeOperation = 'destination-out';
  g.imageSmoothingEnabled = true;
  g.drawImage(mask, -pic.w / 2, -pic.h / 2, pic.w, pic.h);
  g.restore();
}
// paint l through its band: paint() draws it plain onto a scratch canvas with c's transform, the band is cut, the rest goes on c.
// -> what paint() returned, or undefined when nothing is cut (the caller then paints as usual)
let behindBusy = null;
const behindScratch = document.createElement('canvas');
function behindPaint(c, l, paint) {
  const bh = l.behind;
  if (!bh || !bh.on || behindBusy === l) return undefined;
  const pic = behindPic(l);
  if (!pic || !pic.visible || pic === l) return undefined;
  const mask = behindMask(pic, bh);
  if (!mask) return undefined;
  const W = c.canvas.width, H = c.canvas.height, sc = W * H > 4e6 ? document.createElement('canvas') : behindScratch;      // (an export gets its own)
  if (sc.width !== W || sc.height !== H) { sc.width = W; sc.height = H; }
  const g = sc.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  g.setTransform(c.getTransform());
  behindBusy = l;
  let r;
  try { r = paint(g); } finally { behindBusy = null; }
  picMaskCut(g, pic, mask);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(sc, 0, 0); c.restore();
  return r === undefined ? false : r;
}
