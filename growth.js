/* Typegen growth: parts grown from a letter's skeleton (blades, thorns, bones, ribs, rim cord, holes). Pure maths, no DOM.
   1. skeleton(): the letter's mask is thinned to its centre lines and traced into a graph of branches and joints, each
      point knowing how far it is from the edge; the edge itself is traced into loops with outward normals.
   2. parts (later): each part grows from that graph as Typegen vector paths with a height profile.
   Coordinates here are pixels of the mask (x right, y down, a pixel's centre at +0.5); callers convert to units. */
(() => {
'use strict';

const N8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];     // E SE S SW W NW N NE (ring order)

/* ---------------- distance to the edge ---------------- */
// 1-D squared distance transform of f (Felzenszwalb & Huttenlocher), n samples, into d
function edt1(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s;
    while ((s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])) <= z[k]) k--;
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
// px from each inside pixel's centre to the nearest outside pixel's centre (outside the raster counts as outside); 0 outside
function distanceField(alpha, w, h) {
  const W = w + 2, H = h + 2, INF = 1e20, g = new Float64Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 127) g[(y + 1) * W + x + 1] = INF;
  const m = Math.max(W, H), f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = g[y * W + x];
    edt1(f, H, d, v, z);
    for (let y = 0; y < H; y++) g[y * W + x] = d[y];
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = g[y * W + x];
    edt1(f, W, d, v, z);
    for (let x = 0; x < W; x++) g[y * W + x] = d[x];
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(g[(y + 1) * W + x + 1]);
  return out;
}

/* ---------------- thinning ---------------- */
// Zhang–Suen on a padded copy (1 = ink), then staircase pixels removed so every line pixel has two neighbours
function thin(alpha, w, h) {
  const W = w + 2, H = h + 2, b = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 127) b[(y + 1) * W + x + 1] = 1;
  const nb = i => [b[i - W], b[i - W + 1], b[i + 1], b[i + W + 1], b[i + W], b[i + W - 1], b[i - 1], b[i - W - 1]];     // P2..P9
  const del = [];
  for (let changed = true; changed;) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (!b[i]) continue;
        const p = nb(i);
        let B = 0, A = 0;
        for (let k = 0; k < 8; k++) { B += p[k]; if (!p[k] && p[(k + 1) & 7]) A++; }
        if (B < 2 || B > 6 || A !== 1) continue;
        if (pass === 0 ? (p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) : (p[0] * p[2] * p[6] || p[0] * p[4] * p[6])) continue;
        del.push(i);
      }
      for (const i of del) b[i] = 0;
      if (del.length) changed = true;
    }
  }
  // staircase: a pixel with two orthogonal neighbours at a right angle (N+E, E+S, S+W, W+N), whose neighbours stay joined without it
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (!b[i]) continue;
    const n = b[i - W], e = b[i + 1], s = b[i + W], wv = b[i - 1];
    const ne = b[i - W + 1], se = b[i + W + 1], sw = b[i + W - 1], nw = b[i - W - 1];
    if ((n && e && !s && !wv && !sw) || (e && s && !n && !wv && !nw) || (s && wv && !n && !e && !ne) || (wv && n && !e && !s && !se)) b[i] = 0;
  }
  return { b, W, H };
}

/* ---------------- the graph ---------------- */
function skeleton(alpha, w, h) {
  const dist = distanceField(alpha, w, h);
  const edge = edgeLoops(alpha, w, h);
  const { b, W, H } = thin(alpha, w, h);
  const deg = i => { let c = 0; for (const [dx, dy] of N8) c += b[i + dy * W + dx]; return c; };
  const R = i => { const x = (i % W) - 1, y = ((i / W) | 0) - 1; return x >= 0 && y >= 0 && x < w && y < h ? dist[y * w + x] : 0; };
  const P = i => ({ x: (i % W) - 1 + 0.5, y: ((i / W) | 0) - 1 + 0.5, r: R(i) });
  // joint clusters: 8-adjacent pixels with three or more neighbours are one joint
  const jointOf = new Int32Array(W * H).fill(-1), joints = [];
  for (let i = 0; i < b.length; i++) {
    if (!b[i] || jointOf[i] >= 0 || deg(i) < 3) continue;
    const id = joints.length, px = [i]; jointOf[i] = id;
    for (let k = 0; k < px.length; k++) for (const [dx, dy] of N8) {
      const j = px[k] + dy * W + dx;
      if (b[j] && jointOf[j] < 0 && deg(j) >= 3) { jointOf[j] = id; px.push(j); }
    }
    let sx = 0, sy = 0, r = 0;
    for (const j of px) { const p = P(j); sx += p.x; sy += p.y; r = Math.max(r, p.r); }
    joints.push({ x: sx / px.length, y: sy / px.length, r, px });
  }
  // branches: walks from a joint or an end along two-neighbour pixels
  const seen = new Uint8Array(W * H), branches = [];
  const walk = (start, first, a) => {
    const pts = [], idx = [];
    let prev = start, cur = first;
    for (;;) {
      if (jointOf[cur] >= 0) return { idx, b: jointOf[cur], a };
      seen[cur] = 1; idx.push(cur);
      let next = -1;
      for (const [dx, dy] of N8) {
        const j = cur + dy * W + dx;
        if (!b[j] || j === prev || seen[j] && jointOf[j] < 0) continue;
        if (jointOf[j] >= 0 && a >= 0 && jointOf[j] === a && idx.length < 2) continue;     // (don't step straight back into the joint we left)
        next = j; if (jointOf[j] >= 0) break;
      }
      if (next < 0) return { idx, b: -1, a };
      prev = cur; cur = next;
    }
  };
  joints.forEach((jt, id) => {
    for (const p of jt.px) for (const [dx, dy] of N8) {
      const j = p + dy * W + dx;
      if (!b[j] || jointOf[j] >= 0 || seen[j]) continue;
      const r = walk(p, j, id);
      branches.push({ idx: r.idx, a: id, b: r.b, loop: false });
    }
  });
  for (let i = 0; i < b.length; i++) {          // free ends not reached from a joint (a lone stroke)
    if (!b[i] || seen[i] || jointOf[i] >= 0 || deg(i) !== 1) continue;
    let first = -1;
    for (const [dx, dy] of N8) if (b[i + dy * W + dx]) first = i + dy * W + dx;
    seen[i] = 1;
    const r = walk(i, first, -1);
    branches.push({ idx: [i, ...r.idx], a: -1, b: r.b, loop: false });
  }
  for (let i = 0; i < b.length; i++) {          // loops with no joint (an O)
    if (!b[i] || seen[i] || jointOf[i] >= 0) continue;
    let first = -1;
    for (const [dx, dy] of N8) if (b[i + dy * W + dx]) { first = i + dy * W + dx; break; }
    seen[i] = 1;
    const r = walk(i, first, -1);
    branches.push({ idx: [i, ...r.idx], a: -1, b: -1, loop: true });
  }
  let g = { branches: branches.map(br => ({ pts: br.idx.map(P), loop: br.loop, a: br.a, b: br.b })), joints: joints.map(j => ({ x: j.x, y: j.y, r: j.r })) };
  g = prune(g);
  for (const br of g.branches) br.pts = smoothPts(br.pts, br.loop);
  const ends = [];
  for (const br of g.branches) {
    if (br.loop) continue;
    if (br.a < 0) ends.push(br.pts[0]);
    if (br.b < 0) ends.push(br.pts[br.pts.length - 1]);
  }
  return { branches: g.branches, joints: g.joints, ends, edge, dist, w, h };
}

const plen = pts => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return s; };
const SPUR = 1.6;        // a branch with a free end shorter than SPUR × its joint's radius is noise (a corner, a serif, a bump)
const MIN_LEN = 3;       // px: shorter lone branches (a dot) are dropped
// prune spurs, then join branches through joints left with two branches; repeated until nothing changes
function prune(g) {
  let { branches, joints } = g;
  const jp = j => ({ x: joints[j].x, y: joints[j].y, r: joints[j].r });
  for (let changed = true; changed;) {
    changed = false;
    const degree = joints.map(() => 0);
    for (const br of branches) { if (br.a >= 0) degree[br.a]++; if (br.b >= 0) degree[br.b]++; }
    // spurs: one end free, the other on a joint that keeps at least two other branches
    const spur = branches.find(br => !br.loop && (br.a < 0) !== (br.b < 0) && degree[br.a < 0 ? br.b : br.a] >= 3
      && plen(br.pts) + 1 < SPUR * joints[br.a < 0 ? br.b : br.a].r);
    if (spur) { branches = branches.filter(br => br !== spur); changed = true; continue; }
    // a joint with exactly two branches is no joint: join them through it
    const j = degree.findIndex(d => d === 2);
    if (j >= 0) {
      const two = branches.filter(br => br.a === j || br.b === j);
      if (two.length === 2 && two[0] !== two[1]) {
        const [p, q] = two;
        const pp = p.b === j ? p.pts : p.pts.slice().reverse(), pa = p.b === j ? p.a : p.b;
        const qq = q.a === j ? q.pts : q.pts.slice().reverse(), qb = q.a === j ? q.b : q.a;
        const joined = { pts: [...pp, jp(j), ...qq], a: pa, b: qb, loop: false };
        if (pa === j && qb === j) { joined.a = joined.b = -1; joined.loop = true; }      // (both ends on this joint: a closed loop)
        branches = branches.filter(br => br !== p && br !== q).concat(joined);
      } else if (two.length === 1) {                                                      // a loop through the joint, nothing else on it
        const [p] = two; p.a = p.b = -1; p.loop = true;
      }
      joints = joints.map((jt, k) => (k === j ? { ...jt, gone: true } : jt));
      for (const br of branches) { if (br.a === j) br.a = -1; if (br.b === j) br.b = -1; }
      changed = true; continue;
    }
    // a joint with one branch left: that branch's end is free
    const one = degree.findIndex((d, k) => d === 1 && !joints[k].gone);
    if (one >= 0) {
      for (const br of branches) {
        if (br.a === one) { br.pts = [jp(one), ...br.pts]; br.a = -1; }
        if (br.b === one) { br.pts = [...br.pts, jp(one)]; br.b = -1; }
      }
      joints = joints.map((jt, k) => (k === one ? { ...jt, gone: true } : jt));
      changed = true;
    }
  }
  // drop dots, renumber the joints that are left
  branches = branches.filter(br => plen(br.pts) >= MIN_LEN || br.a >= 0 || br.b >= 0);
  const keep = [], map = new Map();
  const degree = joints.map(() => 0);
  for (const br of branches) { if (br.a >= 0) degree[br.a]++; if (br.b >= 0) degree[br.b]++; }
  joints.forEach((jt, k) => { if (!jt.gone && degree[k] >= 3) { map.set(k, keep.length); keep.push({ x: jt.x, y: jt.y, r: jt.r }); } });
  for (const br of branches) { br.a = map.has(br.a) ? map.get(br.a) : -1; br.b = map.has(br.b) ? map.get(br.b) : -1; }
  return { branches, joints: keep };
}
// a light moving average: takes the pixel staircase out of a centre line, ends kept
function smoothPts(pts, loop) {
  if (pts.length < 5) return pts;
  const n = pts.length, at = i => pts[loop ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  return pts.map((p, i) => {
    if (!loop && (i === 0 || i === n - 1)) return p;
    let x = 0, y = 0;
    for (let k = -2; k <= 2; k++) { x += at(i + k).x; y += at(i + k).y; }
    return { x: x / 5, y: y / 5, r: p.r };
  });
}

/* ---------------- the edge ---------------- */
// marching squares at the half level over the pixel centres; loops with outward normals; a loop inside an odd number
// of others is a hole (a counter)
function edgeLoops(alpha, w, h) {
  const v = (x, y) => (x >= 0 && y >= 0 && x < w && y < h && alpha[y * w + x] > 127 ? 1 : 0);
  const key = (x, y) => x * 2 + ',' + y * 2;
  const next = new Map();            // directed segments, ink on the left: start key -> [end point, end key]
  // cell (x, y) spans pixel centres x..x+1, y..y+1 (in pixel-centre coordinates, +0.5 later)
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = v(x, y), bb = v(x + 1, y), c = v(x + 1, y + 1), d = v(x, y + 1);
    const T = [x + 0.5, y], Rt = [x + 1, y + 0.5], B = [x + 0.5, y + 1], L = [x, y + 0.5];
    const segs = [];
    switch (a | bb << 1 | c << 2 | d << 3) {
      case 1: segs.push([L, T]); break;            case 2: segs.push([T, Rt]); break;
      case 3: segs.push([L, Rt]); break;           case 4: segs.push([Rt, B]); break;
      case 5: segs.push([L, B], [Rt, T]); break;   case 6: segs.push([T, B]); break;
      case 7: segs.push([L, B]); break;            case 8: segs.push([B, L]); break;
      case 9: segs.push([B, T]); break;            case 10: segs.push([T, L], [B, Rt]); break;
      case 11: segs.push([B, Rt]); break;          case 12: segs.push([Rt, L]); break;
      case 13: segs.push([Rt, T]); break;          case 14: segs.push([T, L]); break;
    }
    for (const [p, q] of segs) next.set(key(p[0], p[1]), [q, key(q[0], q[1]), p]);
  }
  const loops = [];
  for (const k0 of next.keys()) {
    if (!next.has(k0)) continue;
    const pts = [];
    let k = k0;
    while (next.has(k)) { const [q, kq, p] = next.get(k); next.delete(k); pts.push({ x: p[0] + 0.5, y: p[1] + 0.5 }); k = kq; }
    if (pts.length >= 3) loops.push(pts);
  }
  const inPoly = (poly, x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], bq = poly[j];
      if ((a.y > y) !== (bq.y > y) && x < (bq.x - a.x) * (y - a.y) / (bq.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  return loops.map((pts, i) => {
    let depth = 0;
    loops.forEach((q, j) => { if (j !== i && inPoly(q, pts[0].x, pts[0].y)) depth++; });
    const n = pts.length;
    const out = pts.map((p, k) => {
      const a = pts[(k - 2 + n) % n], c = pts[(k + 2) % n];
      let tx = c.x - a.x, ty = c.y - a.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      let nx = ty, ny = -tx;                                           // one side ...
      const sx = Math.floor(p.x + 1.5 * nx), sy = Math.floor(p.y + 1.5 * ny);
      if (v(sx, sy)) { nx = -nx; ny = -ny; }                           // ... flipped if it lands in the ink
      return { x: p.x, y: p.y, nx, ny };
    });
    return { pts: out, hole: depth % 2 === 1 };
  });
}

const TGGrowth = { distanceField, skeleton };
if (typeof module !== 'undefined') module.exports = TGGrowth; else window.TGGrowth = TGGrowth;
})();
