/* TGVec: vector shapes: rectangles with real corner radii, ellipses, lines and free paths, in a box { x, y, w, h }.
     v = { t: 'rect', r: [tl, tr, br, bl] (units) } | { t: 'ellipse' } | { t: 'line', a: 0 | 1 (which diagonal) } |
         { t: 'path', subs: [{ op: add | subtract | intersect | exclude, closed, pts: [[inx, iny, x, y, outx, outy], ...] }] }
         (points in fractions of the box; a subpath with same: true is one part with the one before: even-odd)
     clean(v)            every value checked
     parts(v, b)         [{ op, subs: [{ closed, pts (units) }] }] in drawing order
     d(part)             its SVG path
     toPath(v, b)        the same shape as a path
     fromUnits(subs)     subpaths in units -> { box, v }
     bounds(subs)        [x0, y0, x1, y1] of subpaths in units (exact: the curves' own extremes)
     fromPs(path, origin, z, ox, oy)   Photoshop's path (document px) -> { box, v }, as a rectangle or an ellipse when it is
                         one, or null
     nodes(v, b) / fromNodes(paths)     the points as the Pen's outlines ({ closed, cut, nodes: [{ x, y, ix, iy, ox, oy, c }] }) and back
     radius(r, b)        the radii as they fit the box
   No DOM. Test: node --test _test/vecshape.test.js */
function TGVecFactory() {
  'use strict';
  const K = 0.5522847498, OPS = ['add', 'subtract', 'intersect', 'exclude'];
  const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null ? Math.min(hi, Math.max(lo, +v)) : d), r6 = v => Math.round(v * 1e6) / 1e6;
  function clean(v) {
    v = v && typeof v === 'object' ? v : {};
    if (v.t === 'ellipse') return { t: 'ellipse' };
    if (v.t === 'line') return { t: 'line', a: v.a ? 1 : 0 };
    if (v.t === 'path') {
      const subs = (Array.isArray(v.subs) ? v.subs : []).slice(0, 2000).filter(s => s && Array.isArray(s.pts)).map(s => ({ op: OPS.includes(s.op) ? s.op : 'add', closed: s.closed !== false, ...(s.same === true ? { same: true } : {}), pts: s.pts.slice(0, 20000).filter(p => Array.isArray(p) && p.length === 6 && p.every(x => Number.isFinite(+x))).map(p => p.map(x => num(x, -1e4, 1e4, 0))) })).filter(s => s.pts.length >= 2);
      if (subs.length) return { t: 'path', subs };
    }
    const r = Array.isArray(v.r) ? v.r : [v.r, v.r, v.r, v.r];
    return { t: 'rect', r: [0, 1, 2, 3].map(i => num(r[i], 0, 1e5, 0)) };
  }
  // radii that do not fit are all brought down together, as in CSS and Photoshop
  function radius(r, b) {
    const k = Math.min(1, b.w / ((r[0] + r[1]) || 1e-9), b.w / ((r[2] + r[3]) || 1e-9), b.h / ((r[0] + r[3]) || 1e-9), b.h / ((r[1] + r[2]) || 1e-9));
    return r.map(x => x * k);
  }
  const pt = (x, y, ix = x, iy = y, ox = x, oy = y) => [ix, iy, x, y, ox, oy];
  function rect(b, r) {
    const { x, y, w, h } = b, [a, c, d, e] = radius(r, b), X = x + w, Y = y + h, out = [], k = 1 - K;
    const corner = (R, p, q, ha, hb) => { if (R <= 1e-9) out.push(pt(...p)); else out.push(pt(p[0], p[1], p[0], p[1], ha[0], ha[1]), pt(q[0], q[1], hb[0], hb[1], q[0], q[1])); };
    corner(a, a > 1e-9 ? [x, y + a] : [x, y], [x + a, y], [x, y + a * k], [x + a * k, y]);
    corner(c, c > 1e-9 ? [X - c, y] : [X, y], [X, y + c], [X - c * k, y], [X, y + c * k]);
    corner(d, d > 1e-9 ? [X, Y - d] : [X, Y], [X - d, Y], [X, Y - d * k], [X - d * k, Y]);
    corner(e, e > 1e-9 ? [x + e, Y] : [x, Y], [x, Y - e], [x + e * k, Y], [x, Y - e * k]);
    return out;
  }
  function ellipse(b) {
    const { x, y, w, h } = b, cx = x + w / 2, cy = y + h / 2, dx = w / 2 * K, dy = h / 2 * K;
    return [pt(cx, y, cx - dx, y, cx + dx, y), pt(x + w, cy, x + w, cy - dy, x + w, cy + dy), pt(cx, y + h, cx + dx, y + h, cx - dx, y + h), pt(x, cy, x, cy + dy, x, cy - dy)];
  }
  function subsOf(v, b) {
    if (v.t === 'ellipse') return [{ op: 'add', closed: true, pts: ellipse(b) }];
    if (v.t === 'line') return [{ op: 'add', closed: false, pts: v.a ? [pt(b.x, b.y + b.h), pt(b.x + b.w, b.y)] : [pt(b.x, b.y), pt(b.x + b.w, b.y + b.h)] }];
    if (v.t === 'path') return v.subs.map(s => ({ ...s, pts: s.pts.map(p => p.map((q, i) => (i % 2 ? b.y + q * b.h : b.x + q * b.w))) }));
    return [{ op: 'add', closed: true, pts: rect(b, v.r || [0, 0, 0, 0]) }];
  }
  function parts(v, b) {
    const out = [];
    for (const s of subsOf(v, b)) if (s.same && out.length) out[out.length - 1].subs.push(s); else out.push({ op: s.op, subs: [s] });
    return out;
  }
  const n4 = v => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
  function d(part) {
    let s = '';
    for (const u of part.subs) {
      const p = u.pts, n = p.length, seg = (a, b) => (a[4] === a[2] && a[5] === a[3] && b[0] === b[2] && b[1] === b[3] ? `L${n4(b[2])} ${n4(b[3])}` : `C${n4(a[4])} ${n4(a[5])} ${n4(b[0])} ${n4(b[1])} ${n4(b[2])} ${n4(b[3])}`);
      s += `M${n4(p[0][2])} ${n4(p[0][3])}`;
      for (let i = 1; i < n; i++) s += seg(p[i - 1], p[i]);
      if (u.closed) s += seg(p[n - 1], p[0]) + 'Z';
    }
    return s;
  }
  function bounds(subs) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    const cub = (a, b, c, e, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * e; };
    for (const s of subs) {
      const p = s.pts, n = p.length;
      for (let i = 0; i < n; i++) {
        add(p[i][2], p[i][3]);
        if (i === n - 1 && !s.closed) break;
        const a = p[i], b = p[(i + 1) % n];
        for (const k of [0, 1]) {
          const A = a[2 + k], B = a[4 + k], C = b[k], E = b[2 + k], q = -A + 3 * B - 3 * C + E, r = 2 * (A - 2 * B + C), w = B - A, ts = [];
          if (Math.abs(q) < 1e-12) { if (Math.abs(r) > 1e-12) ts.push(-w / r); } else { const D = r * r - 4 * q * w; if (D >= 0) ts.push((-r + Math.sqrt(D)) / (2 * q), (-r - Math.sqrt(D)) / (2 * q)); }
          for (const t of ts) if (t > 0 && t < 1) add(cub(a[2], a[4], b[0], b[2], t), cub(a[3], a[5], b[1], b[3], t));
        }
      }
    }
    return x0 <= x1 ? [x0, y0, x1, y1] : null;
  }
  function fromUnits(subs) {
    const b = bounds(subs);
    if (!b) return null;
    const box = { x: b[0], y: b[1], w: Math.max(1e-3, b[2] - b[0]), h: Math.max(1e-3, b[3] - b[1]) };
    return { box, v: clean({ t: 'path', subs: subs.map(s => ({ ...s, pts: s.pts.map(p => p.map((q, i) => r6(i % 2 ? (q - box.y) / box.h : (q - box.x) / box.w))) })) }) };
  }
  const toPath = (v, b) => (v.t === 'path' ? v : clean({ t: 'path', subs: subsOf(v, b).map(s => ({ ...s, pts: s.pts.map(p => p.map((q, i) => r6(i % 2 ? (q - b.y) / (b.h || 1e-9) : (q - b.x) / (b.w || 1e-9)))) })) }));
  const near = (A, B, e) => A.length === B.length && A.every((p, i) => p.every((q, k) => Math.abs(q - B[i][k]) <= e));
  // the same points, starting anywhere and running either way
  function sameShape(P, Q, e) {
    const n = P.length;
    if (n !== Q.length) return false;
    const R = P.map(p => [p[4], p[5], p[2], p[3], p[0], p[1]]).reverse();
    for (const S of [P, R]) for (let i = 0; i < n; i++) if (near([...S.slice(i), ...S.slice(0, i)], Q, e)) return true;
    return false;
  }
  function fromPs(path, origin, z, ox, oy) {
    if (!path || !path.subpaths || !path.subpaths.length) return null;
    const subs = path.subpaths.filter(s => s.pts.length >= 2).map(s => ({ op: OPS.includes(s.op) ? s.op : 'add', closed: s.closed, ...(s.same ? { same: true } : {}), pts: s.pts.map(p => p.map((q, i) => q / z + (i % 2 ? oy : ox))) }));
    if (!subs.length) return null;
    const bb = bounds(subs), box = bb && { x: r6(bb[0]), y: r6(bb[1]), w: Math.max(1e-3, r6(bb[2] - bb[0])), h: Math.max(1e-3, r6(bb[3] - bb[1])) };
    if (!box) return null;
    if (subs.length === 1 && subs[0].op === 'add' && subs[0].closed) {
      const o = origin && origin.length === 1 ? origin[0] : null, e = 0.06 / z * 10, P = subs[0].pts;
      // what Photoshop says it was drawn as, if the points still are that
      if (o && (o.type === 1 || o.type === 2)) { const r = (o.radii || [0, 0, 0, 0]).map(v => Math.max(0, v / z)); for (const q of [r, [0, 0, 0, 0]]) { const R = radius(q, box); if (sameShape(dedupe(P), dedupe(rect(box, R)), e)) return { box, v: clean({ t: 'rect', r: R.map(r6) }) }; } }
      if (P.length === 4 && sameShape(P, rect(box, [0, 0, 0, 0]), e)) return { box, v: clean({ t: 'rect', r: [0, 0, 0, 0] }) };
      if (P.length === 4 && sameShape(P, ellipse(box), e * 2)) return { box, v: { t: 'ellipse' } };
    }
    const u = fromUnits(subs);
    return u && { box: u.box, v: u.v };
  }
  // (a fully round side leaves two points in one place: one)
  function dedupe(P) {
    const out = [];
    for (const p of P) { const q = out[out.length - 1]; if (q && Math.hypot(p[2] - q[2], p[3] - q[3]) < 1e-3) { out[out.length - 1] = [q[0], q[1], q[2], q[3], p[4], p[5]]; } else out.push(p); }
    const a = out[0], z = out[out.length - 1];
    if (out.length > 2 && Math.hypot(a[2] - z[2], a[3] - z[3]) < 1e-3) { out[0] = [z[0], z[1], a[2], a[3], a[4], a[5]]; out.pop(); }
    return out;
  }
  const nodesOf = subs => subs.map(s => ({ closed: s.closed, op: s.op, ...(s.same ? { same: true } : {}), nodes: s.pts.map(p => ({ x: p[2], y: p[3], ix: p[0], iy: p[1], ox: p[4], oy: p[5], c: Math.abs((p[2] - p[0]) * (p[5] - p[3]) - (p[3] - p[1]) * (p[4] - p[2])) > 1e-3 || (p[0] === p[2] && p[1] === p[3]) || (p[4] === p[2] && p[5] === p[3]) })) }));
  const nodes = (v, b) => nodesOf(subsOf(v, b));
  // how far a mitred corner’s tip reaches, in half stroke widths (1: none past the stroke); limit: the miter limit
  function miter(subs, limit) {
    let most = 1;
    for (const s of subs) {
      const p = s.pts, n = p.length, dir = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y); return l > 1e-9 ? [x / l, y / l] : null; };
      for (let i = 0; i < n; i++) {
        if (!s.closed && (i === 0 || i === n - 1)) continue;
        const q = p[i], a = p[(i + n - 1) % n], b = p[(i + 1) % n], at = [q[2], q[3]], u = dir([q[0], q[1]], at) || dir([a[4], a[5]], at) || dir([a[2], a[3]], at), v = dir(at, [q[4], q[5]]) || dir(at, [b[0], b[1]]) || dir(at, [b[2], b[3]]);
        if (!u || !v) continue;
        const half = Math.acos(Math.min(1, Math.max(-1, -(u[0] * v[0] + u[1] * v[1])))) / 2, r = 1 / Math.max(1e-6, Math.sin(half));
        if (r <= limit && r > most) most = r;
      }
    }
    return most;
  }
  const fromNodes = paths => fromUnits(paths.filter(p => p.nodes.length >= 2).map(p => ({ op: p.op || 'add', closed: p.closed !== false, ...(p.same ? { same: true } : {}), pts: p.nodes.map(n => [n.ix, n.iy, n.x, n.y, n.ox, n.oy]) })));
  const api = { OPS, clean, parts, d, toPath, fromUnits, bounds, fromPs, nodes, nodesOf, fromNodes, miter, radius, rect, ellipse };
  return api;
}
const TGVec = TGVecFactory();
if (typeof module !== 'undefined' && module.exports) module.exports = TGVec;
