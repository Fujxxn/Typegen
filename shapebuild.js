/* TGShapeBuild: the maths of the Shape Builder (Illustrator's Shift M tool): overlapping shapes cut one another into faces,
   and any set of faces is given back as one outline, its curves still curves.
     build(shapes, opts)  shapes: [{ parts: [{ op, subs: [{ closed, pts: [[inx, iny, x, y, outx, outy], ...] }] }], fill }] in units
                          (TGVec's parts: add / subtract / intersect / exclude, even-odd inside a part; fill: false for a line,
                          which only cuts). Open subpaths cut too. -> A = { faces: [{ area, box, at, in, rings }] }
                          (at: a point inside it; in: the shapes that cover it; rings: its outline and holes as flat x, y lists)
     faceAt(A, x, y)      the face under a point, or -1
     facesIn(A, box)      the faces a box [x0, y0, x1, y1] touches
     covered(A, s)        the faces shape s covers
     outline(A, ids)      the faces put together: [{ closed: true, pts }] in units (holes are subpaths of their own: even-odd)
     nonzero(subs)        a path filled by the nonzero rule as one even-odd outline (its overlapping pieces joined)
   How: every curve is cut into short straight pieces (each remembers its curve and where along it), the pieces cut one another
   (ends closer than eps are one point, so shared edges and earlier results line up), loose ends are trimmed, and the faces are
   the cycles of the half-edges round each point. An outline is traced along the edges with a chosen face on one side only,
   and runs along one curve are made one curve again (that curve cut at its two ends).
   No DOM. Test: node --test _test/shapebuild.test.js */
function TGShapeBuildFactory() {
  'use strict';
  const cub = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
  function split(P, t) {
    const l = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], [a, b, c, d] = P;
    const ab = l(a, b), bc = l(b, c), cd = l(c, d), abc = l(ab, bc), bcd = l(bc, cd), m = l(abc, bcd);
    return [[a, ab, abc, m], [m, bcd, cd, d]];
  }
  // the piece of a cubic from t0 to t1 (either way round)
  function piece(P, t0, t1) {
    if (t0 > t1) return piece(P, t1, t0).slice().reverse();      // (a copy: the whole of a curve is the curve itself, and turned round in its place it bent the wrong way the next time)
    if (t1 < 1e-12) return [P[0], P[0], P[0], P[0]];
    let Q = t1 < 1 ? split(P, t1)[0] : P;
    if (t0 > 0) Q = split(Q, t0 / t1)[1];
    return Q;
  }
  const isLine = (a, b) => a[4] === a[2] && a[5] === a[3] && b[0] === b[2] && b[1] === b[3];

  function build(shapes, opts = {}) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of shapes) for (const p of s.parts) for (const u of p.subs) for (const q of u.pts) for (let i = 0; i < 6; i += 2) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); }
    const D = Math.max(x1 - x0, y1 - y0, 1e-9), tol = D * (opts.tol || 4e-5), eps = D * (opts.eps || 1.2e-4);
    // the curves and their straight pieces
    const curves = [], segs = [], rings = shapes.map(s => s.parts.map(() => []));
    shapes.forEach((s, si) => s.parts.forEach((p, pi) => p.subs.forEach(u => {
      const n = u.pts.length, ring = [];
      for (let i = 0; i < (u.closed ? n : n - 1); i++) {
        const a = u.pts[i], b = u.pts[(i + 1) % n], P = [[a[2], a[3]], [a[4], a[5]], [b[0], b[1]], [b[2], b[3]]], line = isLine(a, b);
        if (line && a[2] === b[2] && a[3] === b[3]) continue;
        const cid = curves.length;
        curves.push({ P, line });
        const L = Math.max(Math.hypot(P[0][0] - 2 * P[1][0] + P[2][0], P[0][1] - 2 * P[1][1] + P[2][1]), Math.hypot(P[1][0] - 2 * P[2][0] + P[3][0], P[1][1] - 2 * P[2][1] + P[3][1]));
        const N = line ? 1 : Math.min(256, Math.max(2, Math.ceil(Math.sqrt(0.75 * L / tol))));
        let px = P[0][0], py = P[0][1];
        if (!ring.length) ring.push(px, py);
        for (let k = 1; k <= N; k++) {
          const t = k / N, qx = k === N ? P[3][0] : cub(P[0][0], P[1][0], P[2][0], P[3][0], t), qy = k === N ? P[3][1] : cub(P[0][1], P[1][1], P[2][1], P[3][1], t);
          segs.push({ ax: px, ay: py, bx: qx, by: qy, cid, t0: (k - 1) / N, t1: t, sp: [] });
          ring.push(qx, qy);
          px = qx; py = qy;
        }
      }
      if (u.closed && ring.length >= 6) rings[si][pi].push(ring);
    })));
    // points: closer than eps are one
    const vx = [], vy = [], grid = new Map(), cell = eps;
    function vid(x, y) {
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = grid.get((gx + i) + ',' + (gy + j)); if (l) for (const v of l) if (Math.hypot(vx[v] - x, vy[v] - y) <= eps) return v; }
      const v = vx.length; vx.push(x); vy.push(y);
      const k = gx + ',' + gy; (grid.get(k) || grid.set(k, []).get(k)).push(v);
      return v;
    }
    for (const s of segs) { s.va = vid(s.ax, s.ay); s.vb = vid(s.bx, s.by); }
    // the pieces cut one another (a sweep along x)
    const order = segs.map((s, i) => i).sort((i, j) => Math.min(segs[i].ax, segs[i].bx) - Math.min(segs[j].ax, segs[j].bx));
    const near = (s, x, y) => { const dx = s.bx - s.ax, dy = s.by - s.ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / l2)) : 0; return [Math.hypot(s.ax + t * dx - x, s.ay + t * dy - y), t]; };
    const offLine = (s, x, y) => { const dx = s.bx - s.ax, dy = s.by - s.ay, l = Math.hypot(dx, dy) || 1; return Math.abs((x - s.ax) * dy - (y - s.ay) * dx) / l; };
    function touch(A, B, x, y, v) {        // an end of A lies on B: B is cut there
      if (v === B.va || v === B.vb) return;
      const [d, t] = near(B, x, y);
      if (d <= eps && t > 0 && t < 1) B.sp.push([t, v]);
    }
    const active = [];
    for (const i of order) {
      const A = segs[i], ax0 = Math.min(A.ax, A.bx);
      for (let k = active.length - 1; k >= 0; k--) if (Math.max(segs[active[k]].ax, segs[active[k]].bx) < ax0 - eps) active.splice(k, 1);
      const ay0 = Math.min(A.ay, A.by) - eps, ay1 = Math.max(A.ay, A.by) + eps;
      for (const j of active) {
        const B = segs[j];
        if (Math.max(B.ay, B.by) < ay0 || Math.min(B.ay, B.by) > ay1) continue;
        touch(A, B, A.ax, A.ay, A.va); touch(A, B, A.bx, A.by, A.vb); touch(B, A, B.ax, B.ay, B.va); touch(B, A, B.bx, B.by, B.vb);
        if ((offLine(B, A.ax, A.ay) <= eps && offLine(B, A.bx, A.by) <= eps) || (offLine(A, B.ax, B.ay) <= eps && offLine(A, B.bx, B.by) <= eps)) continue;      // (one along the other: their ends cut them)
        const dax = A.bx - A.ax, day = A.by - A.ay, dbx = B.bx - B.ax, dby = B.by - B.ay, den = dax * dby - day * dbx;
        if (Math.abs(den) < 1e-300) continue;
        const ex = B.ax - A.ax, ey = B.ay - A.ay, sa = (ex * dby - ey * dbx) / den, sb = (ex * day - ey * dax) / den;
        if (sa <= 0 || sa >= 1 || sb <= 0 || sb >= 1) continue;
        const x = A.ax + sa * dax, y = A.ay + sa * day;
        if ([[A.ax, A.ay], [A.bx, A.by], [B.ax, B.ay], [B.bx, B.by]].some(q => Math.hypot(q[0] - x, q[1] - y) <= eps)) continue;
        const v = vid(x, y);
        A.sp.push([sa, v]); B.sp.push([sb, v]);
      }
      active.push(i);
    }
    // edges, one per pair of points
    const edges = [], ekey = new Map();
    for (const s of segs) {
      const sp = [[0, s.va], ...s.sp.sort((a, b) => a[0] - b[0]), [1, s.vb]];
      for (let k = 1; k < sp.length; k++) {
        const [ta, u] = sp[k - 1], [tb, v] = sp[k];
        if (u === v) continue;
        const key = u < v ? u + ',' + v : v + ',' + u;
        if (ekey.has(key)) continue;
        ekey.set(key, edges.length);
        edges.push({ u, v, cid: s.cid, ta: s.t0 + ta * (s.t1 - s.t0), tb: s.t0 + tb * (s.t1 - s.t0), live: true });
      }
    }
    // loose ends trimmed
    const deg = new Int32Array(vx.length), at = vx.map(() => []);
    edges.forEach((e, i) => { deg[e.u]++; deg[e.v]++; at[e.u].push(i); at[e.v].push(i); });
    const loose = [];
    deg.forEach((d, v) => { if (d === 1) loose.push(v); });
    while (loose.length) {
      const v = loose.pop();
      for (const i of at[v]) { const e = edges[i]; if (!e.live) continue; e.live = false; deg[e.u]--; deg[e.v]--; const w = e.u === v ? e.v : e.u; if (deg[w] === 1) loose.push(w); }
    }
    // half-edges: 2i runs u -> v, 2i + 1 back; round each point by angle
    const H = edges.length * 2, from = h => (h & 1 ? edges[h >> 1].v : edges[h >> 1].u), to = h => (h & 1 ? edges[h >> 1].u : edges[h >> 1].v);
    const out = vx.map(() => []), pos = new Int32Array(H);
    edges.forEach((e, i) => { if (e.live) { out[e.u].push(2 * i); out[e.v].push(2 * i + 1); } });
    out.forEach((l, v) => { l.sort((a, b) => Math.atan2(vy[to(a)] - vy[v], vx[to(a)] - vx[v]) - Math.atan2(vy[to(b)] - vy[v], vx[to(b)] - vx[v])); l.forEach((h, k) => { pos[h] = k; }); });
    const next = h => { const v = to(h), l = out[v]; return l[(pos[h ^ 1] - 1 + l.length) % l.length]; };
    // which pieces hang together (a hole is another piece inside a face)
    const comp = vx.map((v, i) => i), root = v => { while (comp[v] !== v) v = comp[v] = comp[comp[v]]; return v; };
    edges.forEach(e => { if (e.live) comp[root(e.u)] = root(e.v); });
    const cyc = new Int32Array(H).fill(-1), cycles = [];
    for (let h = 0; h < H; h++) {
      if (!edges[h >> 1].live || cyc[h] >= 0) continue;
      const c = { hs: [], area: 0, ring: [] };
      let g = h;
      do { cyc[g] = cycles.length; c.hs.push(g); const a = from(g), b = to(g); c.area += vx[a] * vy[b] - vx[b] * vy[a]; c.ring.push(vx[a], vy[a]); g = next(g); } while (g !== h && c.hs.length <= H);
      c.area /= 2; c.comp = root(from(h)); c.box = ringBox(c.ring);
      cycles.push(c);
    }
    const faces = [], hf = new Int32Array(H).fill(-1);
    cycles.forEach(c => { if (c.area > 0) { c.face = faces.length; faces.push({ area: c.area, box: c.box, rings: [c.ring], cycles: [c] }); } });
    for (const c of cycles) {
      if (c.area > 0) continue;
      const x = c.ring[0], y = c.ring[1];
      let best = null;
      for (const d of cycles) if (d.area > 0 && d.comp !== c.comp && (!best || d.area < best.area) && inBox(d.box, x, y) && inRing(d.ring, x, y)) best = d;
      c.face = best ? best.face : -1;
      if (best) { const f = faces[best.face]; f.rings.push(c.ring); f.cycles.push(c); f.area += c.area; }
    }
    cycles.forEach(c => { for (const h of c.hs) hf[h] = c.face; });
    for (const f of faces) {
      f.at = inside(f.rings);
      f.in = shapes.map((s, si) => (s.fill !== false && covers(s, rings[si], f.at[0], f.at[1]) ? si : -1)).filter(i => i >= 0);
      delete f.cycles;
    }
    return { faces, curves, edges, hf, vx, vy, out, pos, to, eps };
  }
  function ringBox(r) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
    return [x0, y0, x1, y1];
  }
  const inBox = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  function inRing(r, x, y) {
    let c = false;
    for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) { const yi = r[i + 1], yj = r[j + 1]; if ((yi > y) !== (yj > y) && x < r[j] + (y - yj) / (yi - yj) * (r[i] - r[j])) c = !c; }
    return c;
  }
  const inRings = (rs, x, y) => rs.reduce((c, r) => (inRing(r, x, y) ? !c : c), false);
  // a shape's own inside, as it is painted: each part even-odd, then put together by its op
  function covers(s, rs, x, y) {
    let c = s.parts[0] && s.parts[0].op === 'subtract';
    s.parts.forEach((p, i) => { const k = inRings(rs[i], x, y); c = p.op === 'subtract' ? c && !k : p.op === 'intersect' ? c && k : p.op === 'exclude' ? c !== k : c || k; });
    return c;
  }
  // a point well inside a face: the middle of the widest span along a few lines across it
  function inside(rs) {
    const b = ringBox(rs[0]);
    let best = null;
    for (const f of [0.5, 0.31, 0.69, 0.17, 0.83, 0.43, 0.57, 0.07, 0.93, 0.24, 0.76]) {
      const y = b[1] + (b[3] - b[1]) * (f + 1.3e-7), xs = [];
      for (const r of rs) for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) { const yi = r[i + 1], yj = r[j + 1]; if ((yi > y) !== (yj > y)) xs.push(r[j] + (y - yj) / (yi - yj) * (r[i] - r[j])); }
      xs.sort((a, c) => a - c);
      for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best[2]) best = [(xs[i] + xs[i + 1]) / 2, y, xs[i + 1] - xs[i]];
    }
    return best ? [best[0], best[1]] : [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  }
  function faceAt(A, x, y) {
    let best = -1;
    A.faces.forEach((f, i) => { if (inBox(f.box, x, y) && inRings(f.rings, x, y) && (best < 0 || f.area < A.faces[best].area)) best = i; });
    return best;
  }
  function facesIn(A, b) {
    const [x0, y0, x1, y1] = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
    return A.faces.map((f, i) => {
      if (f.box[0] > x1 || f.box[2] < x0 || f.box[1] > y1 || f.box[3] < y0) return -1;
      if (f.at[0] >= x0 && f.at[0] <= x1 && f.at[1] >= y0 && f.at[1] <= y1) return i;
      for (const r of f.rings) for (let k = 0; k < r.length; k += 2) if (r[k] >= x0 && r[k] <= x1 && r[k + 1] >= y0 && r[k + 1] <= y1) return i;
      return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].some(q => inRings(f.rings, q[0], q[1])) ? i : -1;
    }).filter(i => i >= 0);
  }
  const covered = (A, s) => A.faces.map((f, i) => (f.in.includes(s) ? i : -1)).filter(i => i >= 0);
  function outline(A, ids) {
    const S = new Set(ids), { edges, hf, out, pos, to, vx, vy, curves } = A, H = edges.length * 2;
    const edge = h => edges[h >> 1].live && S.has(hf[h]) && !S.has(hf[h ^ 1]), used = new Uint8Array(H), subs = [];
    for (let h0 = 0; h0 < H; h0++) {
      if (used[h0] || !edge(h0)) continue;
      const loop = [];
      let h = h0;
      do {
        used[h] = 1; loop.push(h);
        const v = to(h), l = out[v], k = pos[h ^ 1];
        let g = -1;
        for (let j = 1; j <= l.length; j++) { const o = l[(k - j + l.length) % l.length]; if (edge(o)) { g = o; break; } }
        if (g < 0) break;
        h = g;
      } while (h !== h0 && loop.length <= H);
      if (loop.length >= 2) subs.push(rebuild(loop));
    }
    return subs.filter(Boolean);
    // runs along one curve made one curve again
    function rebuild(loop) {
      const info = h => { const e = edges[h >> 1]; return h & 1 ? { cid: e.cid, t0: e.tb, t1: e.ta, a: e.v, b: e.u } : { cid: e.cid, t0: e.ta, t1: e.tb, a: e.u, b: e.v }; };
      const I = loop.map(info), n = I.length, joins = (p, q) => p.cid === q.cid && Math.abs(p.t1 - q.t0) < 1e-9;
      let s = I.findIndex((q, i) => !joins(I[(i - 1 + n) % n], q));
      const runs = [];
      if (s < 0) { const m = n >> 1; runs.push([I[0], I[m - 1]], [I[m], I[n - 1]]); } else {
        let r = null;
        for (let k = 0; k < n; k++) { const q = I[(s + k) % n]; if (r && joins(r[1], q)) r[1] = q; else runs.push(r = [q, q]); }
      }
      const pts = runs.map(([a, b]) => {
        const c = curves[a.cid], A0 = [vx[a.a], vy[a.a]], B0 = [vx[b.b], vy[b.b]];
        if (c.line) return { a: A0, b: B0, h1: A0, h2: B0, line: true };
        const Q = piece(c.P, a.t0, b.t1);
        return { a: A0, b: B0, h1: [Q[1][0] + A0[0] - Q[0][0], Q[1][1] + A0[1] - Q[0][1]], h2: [Q[2][0] + B0[0] - Q[3][0], Q[2][1] + B0[1] - Q[3][1]], line: false };
      });
      // straight runs in one line are one
      for (let k = 0; k < pts.length && pts.length > 2; k++) {
        const p = pts[(k - 1 + pts.length) % pts.length], q = pts[k];
        if (p.line && q.line && Math.abs((q.a[0] - p.a[0]) * (q.b[1] - q.a[1]) - (q.a[1] - p.a[1]) * (q.b[0] - q.a[0])) <= A.eps * Math.hypot(q.b[0] - p.a[0], q.b[1] - p.a[1]) && (q.a[0] - p.a[0]) * (q.b[0] - q.a[0]) + (q.a[1] - p.a[1]) * (q.b[1] - q.a[1]) > 0) { p.b = q.b; p.h2 = q.b; pts.splice(k, 1); k--; }
      }
      if (pts.length < 2 && pts.every(p => p.line)) return null;
      return { closed: true, pts: pts.map((q, k) => { const p = pts[(k - 1 + pts.length) % pts.length]; return [p.h2[0], p.h2[1], q.a[0], q.a[1], q.h1[0], q.h1[1]]; }) };
    }
  }
  // The subpaths of one filled path under SVG's nonzero rule as one clean even-odd outline, their overlaps joined: a brush's
  // letters are dozens of pieces lying over one another, and even-odd cuts a hole where two of them meet. The same list
  // back when even-odd shows the same already (counters, separate parts): its points stay as they are
  function nonzero(subs) {
    const S = subs.filter(s => s.pts.length > 1).map(s => ({ ...s, closed: true })), A = S.length ? build([{ parts: [{ op: 'add', subs: S }], fill: true }]) : null;
    if (!A || !A.faces.length) return subs;
    const polys = S.map(s => s.pts.flatMap((a, i) => {
      const b = s.pts[(i + 1) % s.pts.length], out = [];
      if (isLine(a, b)) return [[a[2], a[3]]];
      for (let k = 0; k < 24; k++) out.push([cub(a[2], a[4], b[0], b[2], k / 24), cub(a[3], a[5], b[1], b[3], k / 24)]);
      return out;
    }));
    const boxes = polys.map(r => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]));
    const winding = (x, y) => polys.reduce((w, r, i) => {
      if (!inBox(boxes[i], x, y)) return w;
      for (let k = 0, j = r.length - 1; k < r.length; j = k++) {
        const a = r[j], b = r[k];
        if ((a[1] <= y) !== (b[1] <= y) && a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]) > x) w += b[1] > a[1] ? 1 : -1;
      }
      return w;
    }, 0);
    const W = A.faces.map(f => winding(f.at[0], f.at[1]));
    if (W.every(w => !w || w % 2)) return subs;
    const got = outline(A, W.map((w, i) => (w ? i : -1)).filter(i => i >= 0));
    return got.length ? got : subs;
  }
  return { build, faceAt, facesIn, covered, outline, piece, inRings, nonzero };
}
const TGShapeBuild = TGShapeBuildFactory();
if (typeof module !== 'undefined' && module.exports) module.exports = TGShapeBuild;
