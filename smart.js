/* TGSmart: smart objects without a page: where one is placed, how it bends, how new contents fit.
     clean(s)                 a smart object's reference from a file: { id, v, w, h } (id: shared by its copies; v: the version of
                              its contents; w, h: their page, units), or null
     cleanRec(r)              a version's record: { name, w, h, design } with design a plain object, or null
     place(quad)              four corners (x, y × 4: top left, top right, bottom right, bottom left of the contents) ->
                              { x, y, w, h, rot?, flipX?, warp? }: the box a layer has to show them there (turned if it can
                              be, else by its four corners)
     mesh(m, w, h, mirror)    Photoshop's 4 × 4 grid (x[16], y[16] over w × h) -> l.mesh (32 offsets in box fractions), or
                              null when it bends nothing
     fit(b, from, to)         the box b that showed a page `from` -> the box for a page `to`: the same scale, the same middle,
                              its distorted corners scaled with it
     refs(design)             the versions a design's layers name
     page(design)             [x, y, w, h] of a design's page: its first artboard
   No DOM. Test: node --test _test/smart.test.js */
(function (root) {
  'use strict';
  const ID = /^[\w-]{1,40}$/, num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d), r6 = v => Math.round(v * 1e6) / 1e6;
  function clean(s) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !ID.test(s.id) || typeof s.v !== 'string' || !ID.test(s.v)) return null;
    return { id: s.id, v: s.v, w: num(s.w, 1e-3, 1e5, 10), h: num(s.h, 1e-3, 1e5, 10) };
  }
  function cleanRec(r) {
    if (!r || typeof r !== 'object' || !r.design || typeof r.design !== 'object' || Array.isArray(r.design)) return null;
    return { name: typeof r.name === 'string' ? r.name.slice(0, 40) : 'Contents', w: num(r.w, 1e-3, 1e5, 10), h: num(r.h, 1e-3, 1e5, 10), design: r.design };
  }
  function place(q) {
    let P = [[q[0], q[1]], [q[2], q[3]], [q[4], q[5]], [q[6], q[7]]];
    const cross = p => (p[1][0] - p[0][0]) * (p[3][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[3][0] - p[0][0]);
    const out = {};
    if (cross(P) < 0) { P = [P[1], P[0], P[3], P[2]]; out.flipX = true; }
    const u = [P[1][0] - P[0][0], P[1][1] - P[0][1]], v = [P[3][0] - P[0][0], P[3][1] - P[0][1]], w = Math.hypot(...u), h = Math.hypot(...v), size = Math.max(w, h, 1e-9);
    const par = Math.hypot(P[0][0] + P[2][0] - P[1][0] - P[3][0], P[0][1] + P[2][1] - P[1][1] - P[3][1]) < size * 1e-4, square = Math.abs(u[0] * v[0] + u[1] * v[1]) < w * h * 1e-4;
    if (par && square && w > 0 && h > 0) {
      const cx = (P[0][0] + P[2][0]) / 2, cy = (P[0][1] + P[2][1]) / 2, rot = ((Math.atan2(u[1], u[0]) * 180 / Math.PI) % 360 + 360) % 360;
      Object.assign(out, { x: r6(cx - w / 2), y: r6(cy - h / 2), w: r6(w), h: r6(h) });
      if (rot > 1e-4 && rot < 360 - 1e-4) out.rot = r6(rot);
      return out;
    }
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), W = Math.max(1e-3, Math.max(...xs) - x), H = Math.max(1e-3, Math.max(...ys) - y), C = [[x, y], [x + W, y], [x + W, y + H], [x, y + H]];
    return Object.assign(out, { x: r6(x), y: r6(y), w: r6(W), h: r6(H), warp: P.flatMap((p, i) => [r6(p[0] - C[i][0]), r6(p[1] - C[i][1])]) });
  }
  function mesh(m, w, h, mirror) {
    if (!m || !Array.isArray(m.x) || !Array.isArray(m.y) || m.x.length !== 16 || m.y.length !== 16 || !(w > 0) || !(h > 0)) return null;
    const out = [];
    let most = 0;
    for (let k = 0; k < 16; k++) {
      const c = k % 4, r = k >> 2, s = mirror ? r * 4 + 3 - c : k, dx = (m.x[s] - w * (s % 4) / 3) / w, dy = (m.y[s] - h * r / 3) / h;
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
      most = Math.max(most, Math.abs(dx) * w, Math.abs(dy) * h);
      out.push(r6(mirror ? -dx : dx), r6(dy));
    }
    return most > 0.5 ? out : null;
  }
  function fit(b, from, to) {
    const kx = to.w / from.w, ky = to.h / from.h, w = b.w * kx, h = b.h * ky, out = { x: r6(b.x + (b.w - w) / 2), y: r6(b.y + (b.h - h) / 2), w: r6(w), h: r6(h) };
    if (b.warp) out.warp = b.warp.map((v, i) => r6(v * (i % 2 ? ky : kx)));
    return out;
  }
  const refs = d => [...new Set(((d && Array.isArray(d.layers)) ? d.layers : []).filter(l => l && l.kind === 'smart' && l.smart && typeof l.smart.v === 'string').map(l => l.smart.v))];
  function page(d) {
    const b = d && Array.isArray(d.boards) && d.boards[0];
    return b && b.w > 0 && b.h > 0 ? [+b.x || 0, +b.y || 0, +b.w, +b.h] : null;
  }
  const api = { clean, cleanRec, place, mesh, fit, refs, page };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TGSmart = api;
})(typeof window !== 'undefined' ? window : this);
