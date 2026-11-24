/* Typegen solid meshes from 2D outlines (TGMesh3D): fill, extrude, offset and round bevel, as Blender's 2D curve and text objects do.
   No DOM. Test: node --test _test/mesh3d.test.js */
(() => {

/* ---------------- rings ---------------- */
function signedArea(r) {
  let a = 0;
  for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}
function cleanRing(r) {
  const out = [];
  for (const p of r) {
    const x = +p[0], y = +p[1];
    if (!isFinite(x) || !isFinite(y)) continue;
    const q = out[out.length - 1];
    if (!q || q[0] !== x || q[1] !== y) out.push([x, y]);
  }
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  return out.length >= 3 && signedArea(out) !== 0 ? out : null;
}
function onSegment(p, a, b, eps) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= eps;
}
function pointIn(p, r) {
  let c = false;
  for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
    const a = r[j], b = r[i];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) c = !c;
  }
  return c;
}
function ringInside(a, b, eps) {
  let yes = 0, no = 0;
  for (const p of a) {
    let edge = false;
    for (let i = 0, n = b.length, j = n - 1; i < n && !edge; j = i++) edge = onSegment(p, b[j], b[i], eps);
    if (edge) continue;
    if (pointIn(p, b)) yes++; else no++;
    if (yes + no >= 3) break;
  }
  return yes > no;
}
function nest(polygons) {
  const rings = [];
  for (const r of polygons || []) { const c = cleanRing(r); if (c) rings.push(c); }
  let size = 0;
  for (const r of rings) for (const p of r) size = Math.max(size, Math.abs(p[0]), Math.abs(p[1]));
  const eps = (size || 1) * 1e-9, area = rings.map(r => Math.abs(signedArea(r)));
  const depth = rings.map(() => 0), parent = rings.map(() => -1);
  // (a ring inside another lies inside its box: the boxes are compared first, or every letter of a long text was tested
  // point by point against every other)
  const box = rings.map(r => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of r) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return [x0, y0, x1, y1]; });
  rings.forEach((a, i) => rings.forEach((b, j) => {
    if (i === j || area[j] < area[i]) return;
    const A = box[i], B = box[j];
    if (A[0] < B[0] - eps || A[1] < B[1] - eps || A[2] > B[2] + eps || A[3] > B[3] + eps || !ringInside(a, b, eps)) return;
    depth[i]++;
    if (parent[i] < 0 || area[j] < area[parent[i]]) parent[i] = j;
  }));
  const groups = [], groupOf = new Map();
  rings.forEach((r, i) => {
    if (depth[i] % 2) return;
    if (signedArea(r) < 0) r.reverse();
    groupOf.set(i, groups.length);
    groups.push({ outer: r, holes: [] });
  });
  rings.forEach((r, i) => {
    if (!(depth[i] % 2) || !groupOf.has(parent[i])) return;
    if (signedArea(r) > 0) r.reverse();
    groups[groupOf.get(parent[i])].holes.push(r);
  });
  return groups;
}

/* ---------------- ear clipping with holes ---------------- */
function cut(px, py, loops, out) {
  const N = [], P = [], X = [];
  const node = (pi, prev) => {
    const k = X.length;
    X.push(pi);
    if (prev < 0) { N.push(k); P.push(k); } else { N.push(N[prev]); P.push(prev); P[N[prev]] = k; N[prev] = k; }
    return k;
  };
  let size = 0;
  for (const l of loops) for (const i of l) size = Math.max(size, Math.abs(px[i]), Math.abs(py[i]));
  const eps = (size || 1) * (size || 1) * 1e-14;
  const cross = (a, b, c) => (px[X[b]] - px[X[a]]) * (py[X[c]] - py[X[a]]) - (py[X[b]] - py[X[a]]) * (px[X[c]] - px[X[a]]);
  const crossP = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const same = (a, b) => X[a] === X[b] || (px[X[a]] === px[X[b]] && py[X[a]] === py[X[b]]);
  const list = l => { let k = -1, first = -1; for (const i of l) { k = node(i, k); if (first < 0) first = k; } return first; };

  let start = list(loops[0]);
  const holes = loops.slice(1).map(l => {
    let first = list(l), m = first, k = first;
    do { if (px[X[k]] > px[X[m]] || (px[X[k]] === px[X[m]] && py[X[k]] < py[X[m]])) m = k; k = N[k]; } while (k !== first);
    return m;
  }).sort((a, b) => px[X[b]] - px[X[a]]);

  const inCone = (k, mx, my) => {
    const a = P[k], c = N[k], ax = px[X[a]], ay = py[X[a]], bx = px[X[k]], by = py[X[k]], cx = px[X[c]], cy = py[X[c]];
    const l1 = crossP(ax, ay, bx, by, mx, my) >= 0, l2 = crossP(bx, by, cx, cy, mx, my) >= 0;
    return crossP(ax, ay, bx, by, cx, cy) >= 0 ? l1 && l2 : l1 || l2;
  };
  const inTri = (ax, ay, bx, by, cx, cy, x, y) =>
    crossP(ax, ay, bx, by, x, y) >= -eps && crossP(bx, by, cx, cy, x, y) >= -eps && crossP(cx, cy, ax, ay, x, y) >= -eps;

  for (const m of holes) {
    const mx = px[X[m]], my = py[X[m]];
    let best = Infinity, hit = -1, k = start;
    do {
      const a = k, b = N[k], ay = py[X[a]], by = py[X[b]];
      if ((ay <= my && by >= my) || (by <= my && ay >= my)) {
        let x;
        if (ay === by) x = Math.min(Math.max(mx, Math.min(px[X[a]], px[X[b]])), Math.max(px[X[a]], px[X[b]]));
        else x = px[X[a]] + (my - ay) * (px[X[b]] - px[X[a]]) / (by - ay);
        if (x >= mx && x < best) {
          best = x;
          if (x === px[X[a]] && ay === my) hit = a;
          else if (x === px[X[b]] && by === my) hit = b;
          else hit = px[X[a]] > px[X[b]] ? a : b;
        }
      }
      k = N[k];
    } while (k !== start);
    if (hit < 0) continue;
    const ix = best, iy = my, hx = px[X[hit]], hy = py[X[hit]];
    if (!(hx === ix && hy === iy)) {
      let bestAng = Infinity, bestD = Infinity, cand = hit;
      k = start;
      do {
        const x = px[X[k]], y = py[X[k]];
        if (k !== hit && x >= mx && cross(P[k], k, N[k]) <= eps && (x !== hx || y !== hy) &&
          (inTri(mx, my, ix, iy, hx, hy, x, y) || inTri(mx, my, hx, hy, ix, iy, x, y))) {
          const ang = Math.abs(Math.atan2(y - my, x - mx)), d = (x - mx) ** 2 + (y - my) ** 2;
          if (ang < bestAng - 1e-12 || (Math.abs(ang - bestAng) <= 1e-12 && d < bestD)) { bestAng = ang; bestD = d; cand = k; }
        }
        k = N[k];
      } while (k !== start);
      hit = cand;
    }
    let pick = hit;
    k = start;
    do { if (same(k, hit) && inCone(k, mx, my)) { pick = k; break; } k = N[k]; } while (k !== start);
    const p2 = node(X[pick], -1), m2 = node(X[m], -1);
    const pn = N[pick], mp = P[m];
    N[pick] = m; P[m] = pick;
    N[mp] = m2; P[m2] = mp;
    N[m2] = p2; P[p2] = m2;
    N[p2] = pn; P[pn] = p2;
  }

  let count = 0, k = start;
  do { count++; k = N[k]; } while (k !== start);
  const ear = b => {
    const a = P[b], c = N[b];
    if (cross(a, b, c) <= eps) return false;
    const ax = px[X[a]], ay = py[X[a]], bx = px[X[b]], by = py[X[b]], cx = px[X[c]], cy = py[X[c]];
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    for (let q = N[c]; q !== a; q = N[q]) {
      const x = px[X[q]], y = py[X[q]];
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      if (same(q, a) || same(q, b) || same(q, c)) continue;
      if (cross(P[q], q, N[q]) > eps) continue;
      if (inTri(ax, ay, bx, by, cx, cy, x, y)) return false;
    }
    return true;
  };
  const clip = b => { out.push(X[P[b]], X[b], X[N[b]]); N[P[b]] = N[b]; P[N[b]] = P[b]; count--; return N[b]; };
  let b = start, miss = 0;
  while (count > 3) {
    if (ear(b)) { b = clip(b); miss = 0; continue; }
    b = N[b];
    if (++miss < count) continue;
    let flat = -1, most = -1, mostC = -Infinity;
    k = b;
    do {
      const c = cross(P[k], k, N[k]);
      if (flat < 0 && Math.abs(c) <= eps) flat = k;
      if (c > mostC) { mostC = c; most = k; }
      k = N[k];
    } while (k !== b);
    b = clip(flat >= 0 ? flat : most);
    miss = 0;
  }
  if (count === 3) out.push(X[P[b]], X[b], X[N[b]]);
}
function fillGroups(groups, ringPts) {
  const px = [], py = [], idx = [];
  let r = 0;
  for (const g of groups) {
    const loops = [];
    for (let h = 0; h <= g.holes.length; h++, r++) {
      const l = [];
      for (const p of ringPts[r]) { l.push(px.length); px.push(p[0]); py.push(p[1]); }
      loops.push(l);
    }
    cut(px, py, loops, idx);
  }
  return { px, py, idx };
}
function ringsOf(groups) {
  const out = [];
  for (const g of groups) { out.push(g.outer); for (const h of g.holes) out.push(h); }
  return out;
}
function triangulate(polygons) {
  const groups = nest(polygons), { px, py, idx } = fillGroups(groups, ringsOf(groups));
  const pos2 = new Float32Array(px.length * 2);
  for (let i = 0; i < px.length; i++) { pos2[2 * i] = px[i]; pos2[2 * i + 1] = py[i]; }
  return { pos2, idx: Uint32Array.from(idx) };
}

/* ---------------- offset and bevel profile ---------------- */
function miters(r) {
  const n = r.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = r[(i - 1 + n) % n], p = r[i], b = r[(i + 1) % n];
    let ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
    const lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
    ux /= lu; uy /= lu; vx /= lv; vy /= lv;
    let mx = uy + vy, my = -ux - vx;
    const lm = Math.hypot(mx, my);
    if (lm < 1e-9) { out.push([uy, -ux]); continue; }
    mx /= lm; my /= lm;
    const c = Math.max(mx * uy - my * ux, 1e-3);
    out.push([mx / c, my / c]);
  }
  return out;
}
function profile(ext, depth, res, off) {
  if (!(depth > 0)) return ext > 0 ? [{ r: off, z: -ext }, { r: off, z: ext }] : [];
  const steps = Math.max(0, Math.round(res)) + 1, rows = [];
  for (let j = 0; j <= steps; j++) {
    const a = j / steps * Math.PI / 2;
    rows.push({ r: off + depth * Math.sin(a), z: -(ext + depth * Math.cos(a)) });
  }
  for (let j = steps; j >= 0; j--) {
    if (j === steps && ext === 0) continue;
    const a = j / steps * Math.PI / 2;
    rows.push({ r: off + depth * Math.sin(a), z: ext + depth * Math.cos(a) });
  }
  return rows;
}

/* ---------------- extrude ---------------- */
function extrude(polygons, opts) {
  const o = Object.assign({ extrude: 0.1, bevelDepth: 0, bevelResolution: 4, offset: 0 }, opts || {});
  const ext = Math.max(0, +o.extrude || 0), depth = Math.max(0, +o.bevelDepth || 0), off = +o.offset || 0;
  const groups = nest(polygons), rings = ringsOf(groups), mit = rings.map(miters);
  const rows = profile(ext, depth, o.bevelResolution, off);
  const at = (ri, i, r) => [rings[ri][i][0] + mit[ri][i][0] * r, rings[ri][i][1] + mit[ri][i][1] * r];
  const pos = [], nrm = [], idx = [];
  const capPts = rings.map((ring, ri) => ring.map((_, i) => at(ri, i, off)));
  const fill = fillGroups(groups, capPts);
  const cap = (z, nz) => {
    const base = pos.length / 3;
    for (let i = 0; i < fill.px.length; i++) { pos.push(fill.px[i], fill.py[i], z); nrm.push(0, 0, nz); }
    for (let t = 0; t < fill.idx.length; t += 3) {
      if (nz > 0) idx.push(base + fill.idx[t], base + fill.idx[t + 1], base + fill.idx[t + 2]);
      else idx.push(base + fill.idx[t], base + fill.idx[t + 2], base + fill.idx[t + 1]);
    }
  };
  if (!rows.length) { cap(0, 1); return pack(pos, nrm, idx); }

  /* ----- sides: a quad grid per ring, shaded smooth like Blender ----- */
  const R = rows.length;
  // (normals: false - the caller shades the sides itself, volume.js: the smooth normals, most of the time an extrusion
  // takes, are not worked out; the sides' normals are left 0)
  if (o.normals === false) rings.forEach((ring, ri) => {
    const n = ring.length, base = pos.length / 3;
    for (let i = 0; i < n; i++) for (let k = 0; k < R; k++) { const r = rows[k].r; pos.push(ring[i][0] + mit[ri][i][0] * r, ring[i][1] + mit[ri][i][1] * r, rows[k].z); nrm.push(0, 0, 0); }
    for (let i = 0; i < n; i++) { const a = base + i * R, b = base + ((i + 1) % n) * R; for (let k = 0; k < R - 1; k++) idx.push(a + k, b + k, b + k + 1, a + k, b + k + 1, a + k + 1); }
  });
  else rings.forEach((ring, ri) => {
    const n = ring.length, base = pos.length / 3, P = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < R; k++) { const q = at(ri, i, rows[k].r); P.push([q[0], q[1], rows[k].z]); }
    const id = (i, k) => (i % n) * R + k, acc = P.map(() => [0, 0, 0]);
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const ang = (u, v) => { const lu = Math.hypot(...u), lv = Math.hypot(...v); return lu && lv ? Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv)))) : 0; };
    for (let i = 0; i < n; i++) for (let k = 0; k < R - 1; k++) {
      const q = [id(i, k), id(i + 1, k), id(i + 1, k + 1), id(i, k + 1)], v = q.map(j => P[j]);
      const f = crs(sub(v[2], v[0]), sub(v[3], v[1])), lf = Math.hypot(...f);
      if (lf > 0) for (let c = 0; c < 4; c++) {
        const w = ang(sub(v[(c + 1) % 4], v[c]), sub(v[(c + 3) % 4], v[c])) / lf, a = acc[q[c]];
        a[0] += f[0] * w; a[1] += f[1] * w; a[2] += f[2] * w;
      }
      idx.push(base + q[0], base + q[1], base + q[2], base + q[0], base + q[2], base + q[3]);
    }
    P.forEach((p, j) => {
      const a = acc[j], l = Math.hypot(...a) || 1;
      pos.push(p[0], p[1], p[2]);
      nrm.push(a[0] / l, a[1] / l, a[2] / l);
    });
  });

  /* ----- caps ----- */
  cap(rows[0].z, -1);
  cap(rows[R - 1].z, 1);
  return Object.assign(pack(pos, nrm, idx), { rings, rows });      // (rings, rows: how the sides were laid out, ring after ring, vertex i * rows + k; for callers that shade the sides themselves, volume.js)
}
function pack(pos, nrm, idx) {
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx) };
}

/* ---------------- Typegen paths to rings ---------------- */
function flattenPaths(paths, tol) {
  const t = tol > 0 ? tol : 0.25, out = [];
  const bez = (ring, x0, y0, x1, y1, x2, y2, x3, y3, d) => {
    const dx = x3 - x0, dy = y3 - y0, L = Math.hypot(dx, dy);
    const dist = (x, y) => L ? Math.abs((x - x0) * dy - (y - y0) * dx) / L : Math.hypot(x - x0, y - y0);
    if (d >= 16 || Math.max(dist(x1, y1), dist(x2, y2)) <= t) { ring.push([x3, y3]); return; }
    const ax = (x0 + x1) / 2, ay = (y0 + y1) / 2, bx = (x1 + x2) / 2, by = (y1 + y2) / 2, cx = (x2 + x3) / 2, cy = (y2 + y3) / 2;
    const ex = (ax + bx) / 2, ey = (ay + by) / 2, fx = (bx + cx) / 2, fy = (by + cy) / 2, mx = (ex + fx) / 2, my = (ey + fy) / 2;
    bez(ring, x0, y0, ax, ay, ex, ey, mx, my, d + 1);
    bez(ring, mx, my, fx, fy, cx, cy, x3, y3, d + 1);
  };
  for (const path of paths || []) {
    const nodes = path && path.nodes;
    if (!path.closed || !nodes || nodes.length < 2) continue;
    const ring = [], n = nodes.length;
    for (let i = 0; i < n; i++) {
      const a = nodes[i], b = nodes[(i + 1) % n];
      const ox = a.ox ?? a.x, oy = a.oy ?? a.y, ix = b.ix ?? b.x, iy = b.iy ?? b.y;
      if (i === 0) ring.push([a.x, a.y]);
      bez(ring, a.x, a.y, ox, oy, ix, iy, b.x, b.y, 0);
    }
    const c = cleanRing(ring);
    if (c) out.push(c);
  }
  return out;
}

const TGMesh3D = { extrude, triangulate, flattenPaths };
if (typeof module !== 'undefined') module.exports = TGMesh3D; else window.TGMesh3D = TGMesh3D;
})();
