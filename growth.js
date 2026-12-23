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
// (THIN: for the eight neighbours as bits, P2 first: 1 the pixel goes in the first pass, 2 in the second)
const THIN = Uint8Array.from({ length: 256 }, (_, c) => {
  const p = k => (c >> (k & 7)) & 1;
  let B = 0, A = 0;
  for (let k = 0; k < 8; k++) { B += p(k); if (!p(k) && p(k + 1)) A++; }
  if (B < 2 || B > 6 || A !== 1) return 0;
  return (p(0) && p(2) && p(4) || p(2) && p(4) && p(6) ? 0 : 1) | (p(0) && p(2) && p(6) || p(0) && p(4) && p(6) ? 0 : 2);
});
function thin(alpha, w, h) {
  const W = w + 2, H = h + 2, b = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 127) b[(y + 1) * W + x + 1] = 1;
  // only a pixel with an empty neighbour can go, so each pass looks at the rim left by the one before (all of a broad shape
  // read again on every pass took seconds)
  const code = i => b[i - W] | b[i - W + 1] << 1 | b[i + 1] << 2 | b[i + W + 1] << 3 | b[i + W] << 4 | b[i + W - 1] << 5 | b[i - 1] << 6 | b[i - W - 1] << 7;     // P2..P9
  const near = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1], on = new Uint8Array(W * H);      // (on: already in the rim)
  let rim = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (b[i] && code(i) !== 255) { rim.push(i); on[i] = 1; } }
  const del = [];
  for (let changed = true; changed;) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (const i of rim) if (THIN[code(i)] & (1 << pass)) del.push(i);
      if (!del.length) continue;
      changed = true;
      for (const i of del) b[i] = 0;
      rim = rim.filter(i => b[i]);
      for (const i of del) for (const o of near) if (b[i + o] && !on[i + o]) { on[i + o] = 1; rim.push(i + o); }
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
    if (first < 0) continue;      // (a dot of one pixel: no line. Walked from, it ran to the picture's corner: a bone right across the drawing)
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

/* ---------------- parts ---------------- */
// one seeded stream of 0..1 (mulberry32): the same seed always grows the same parts
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const lerp = (a, b, t) => a + (b - a) * t;
const norm = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
// the stroke's half width near an edge point: the largest distance-to-edge met walking inward
function radiusAt(g, x, y, nx, ny) {
  let best = 1;
  for (let k = 1; k <= 60; k++) {
    const px = Math.floor(x - nx * k), py = Math.floor(y - ny * k);
    if (px < 0 || py < 0 || px >= g.w || py >= g.h) break;
    const d = g.dist[py * g.w + px];
    if (d < best - 1) break;
    best = Math.max(best, d);
  }
  return best;
}
// cubic handles through points (Catmull-Rom); corners keep their handles on the node
function toNodes(pts) {
  const n = pts.length;
  return pts.map((p, i) => {
    if (p.c) return { x: p.x, y: p.y, ix: p.x, iy: p.y, ox: p.x, oy: p.y, c: true };
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const tx = (b.x - a.x) / 6, ty = (b.y - a.y) / 6;
    return { x: p.x, y: p.y, ix: p.x - tx, iy: p.y - ty, ox: p.x + tx, oy: p.y + ty, c: false };
  });
}
// a tapered spike from root along angle a0, bending by `bend` radians over its length; width w at the root
function spike(rx, ry, a0, len, w, taper, bend) {
  const N = 7, spine = [];
  let x = rx, y = ry;
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = a0 + bend * t;
    if (i) { x += Math.cos(a) * len / N; y += Math.sin(a) * len / N; }
    spine.push({ x, y, a, half: (w / 2) * Math.pow(1 - t, taper) });
  }
  const left = [], right = [];
  for (let i = 0; i < N; i++) {
    const s = spine[i], px = -Math.sin(s.a), py = Math.cos(s.a);
    left.push({ x: s.x + px * s.half, y: s.y + py * s.half, c: i === 0 });
    right.push({ x: s.x - px * s.half, y: s.y - py * s.half, c: i === 0 });
  }
  const tip = spine[N];
  return { path: { closed: true, nodes: toNodes([...left, { x: tip.x, y: tip.y, c: true }, ...right.reverse()]) }, tip };
}
// edge points spaced `step(p)` apart along every loop (holes too unless outerOnly), with jitter 0..1 of a step
function edgeStops(g, step, rnd, jitter, outerOnly) {
  const out = [];
  for (const e of g.edge) {
    if (outerOnly && e.hole) continue;
    const pts = e.pts, n = pts.length;
    let acc = rnd() * step(pts[0]), i = 0, travelled = 0, total = 0;
    for (let k = 0; k < n; k++) total += Math.hypot(pts[(k + 1) % n].x - pts[k].x, pts[(k + 1) % n].y - pts[k].y);
    while (travelled < total && i < n * 2) {
      const p = pts[i % n], q = pts[(i + 1) % n], l = Math.hypot(q.x - p.x, q.y - p.y);
      if (acc <= l) {
        const t = l ? acc / l : 0, s = { x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t), nx: p.nx, ny: p.ny, tx: q.x - p.x, ty: q.y - p.y };
        out.push(s);
        acc += step(s) * (1 + (rnd() - 0.5) * jitter);
      }
      acc -= l; travelled += l; i++;
      if (acc < 0) acc = 0;
    }
  }
  return out;
}
const parts = {
  // Blades: long tapered blades leaving the edge, leaning with the sweep; longest where the stroke runs with it
  blades(g, s, rnd) {
    const out = [], sv = [Math.cos(s.sweep), Math.sin(s.sweep)];
    let rSum = 0, rN = 0;
    for (const br of g.branches) for (const p of br.pts) { rSum += p.r; rN++; }
    if (!rN) for (const d of g.dist) rSum = Math.max(rSum, d);      // (a disc: its centre line is a dot)
    const rMean = rSum / (rN || 1);
    for (let layer = 0; layer < Math.max(1, s.layers | 0); layer++) {
      const scale = Math.pow(0.62, layer);
      const stops = edgeStops(g, () => (6 * rMean) / Math.max(0.05, s.count), rnd, 0.8, true);
      for (const p of stops) {
        const r = radiusAt(g, p.x, p.y, p.nx, p.ny);
        let [tx, ty] = norm(p.tx, p.ty);
        if (tx * sv[0] + ty * sv[1] < 0) { tx = -tx; ty = -ty; }               // the edge's way that runs with the sweep
        const [bx, by] = norm(p.nx * 0.6 + tx * 0.8, p.ny * 0.6 + ty * 0.8);
        const facing = p.nx * sv[0] + p.ny * sv[1];
        if (s.sweepAmt > 0.5 && facing < -0.2) continue;                        // (a strong sweep only grows from edges that face it)
        const [dx, dy] = norm(lerp(bx, sv[0], s.sweepAmt), lerp(by, sv[1], s.sweepAmt));
        const align = Math.max(0, bx * sv[0] + by * sv[1]);
        const len = s.length * r * scale * (0.6 + 0.8 * align) * (0.75 + 0.5 * rnd());
        const sink = 0.6 * r, rx = p.x - p.nx * sink, ry = p.y - p.ny * sink;
        const turn = Math.sign(dx * sv[1] - dy * sv[0]) || 1;
        const bend = -turn * s.curve * (0.6 + 0.8 * rnd());
        const { path, tip } = spike(rx, ry, Math.atan2(dy, dx), len + sink, 1.6 * r * (0.8 + 0.4 * scale), s.taper, bend);
        out.push({ kind: 'blade', path, profile: { type: 'blade', h: 0.9 * r, w: 1.6 * r, along: [rx, ry, tip.x, tip.y] } });
      }
    }
    return out;
  },
  // Thorns: short spikes all round the edge (counters too), pointing out, curled by hook
  thorns(g, s, rnd) {
    const out = [];
    const stops = edgeStops(g, p => Math.max(3, s.spacing * radiusAt(g, p.x, p.y, p.nx, p.ny)), rnd, s.jitter, false);
    for (const p of stops) {
      const r = radiusAt(g, p.x, p.y, p.nx, p.ny);
      const a0 = Math.atan2(p.ny, p.nx) + (rnd() - 0.5) * 0.6 * s.jitter;
      const sink = 0.3 * r, rx = p.x - p.nx * sink, ry = p.y - p.ny * sink;
      const len = s.length * r * (0.7 + 0.6 * rnd()) + sink;
      const bend = (rnd() < 0.5 ? -1 : 1) * s.hook * 1.2;
      const { path, tip } = spike(rx, ry, a0, len, 0.6 * r, s.taper, bend);
      out.push({ kind: 'thorn', path, profile: { type: 'knob', h: 0.7 * r, w: 0.6 * r, along: [rx, ry, tip.x, tip.y] } });
    }
    return out;
  },
  // Bones: each centre line straightened into a few rods that run past the joints, knuckles at the ends
  bones(g, s, rnd) {
    const out = [];
    for (const br of g.branches) {
      const pts = br.loop ? [...br.pts, br.pts[0]] : br.pts;
      if (pts.length < 2) continue;
      const rMean = pts.reduce((a, p) => a + p.r, 0) / pts.length;
      const tol = rMean * (0.15 + 1.1 * s.straight);
      const keep = br.loop ? (k => [...k, k[0]])(simplifyLoop(br.pts, tol)) : simplify(pts, tol);      // (a loop closes back on its first point)
      for (let i = 0; i + 1 < keep.length; i++) {
        const a = keep[i], b = keep[i + 1], [dx, dy] = norm(b.x - a.x, b.y - a.y);
        const r = (a.r + b.r) / 2 || rMean;
        const over = s.overshoot * r * (0.6 + 0.8 * rnd());
        const ax = a.x - dx * over, ay = a.y - dy * over, bx = b.x + dx * over, by = b.y + dy * over;
        const hw = Math.max(1, s.thickness * r);
        out.push({ kind: 'bone', path: rod(ax, ay, bx, by, hw, 1 + s.knuckle * 0.8), profile: { type: 'tube', h: hw, w: 2 * hw, along: [ax, ay, bx, by] } });
      }
    }
    return out;
  },
  // Ribs: short tapered stubs across each bone, both sides, at regular steps
  ribs(g, s, rnd, bones) {
    const out = [];
    for (const b of bones) {
      const [ax, ay, bx, by] = b.profile.along, L = Math.hypot(bx - ax, by - ay), hw = b.profile.w / 2;
      const r = hw / 0.32, step = Math.max(3, s.spacing * r), a = Math.atan2(by - ay, bx - ax);
      for (let d = step * (0.5 + 0.5 * rnd()); d < L - step * 0.3; d += step * (0.85 + 0.3 * rnd())) {
        const cx = ax + (bx - ax) * d / L, cy = ay + (by - ay) * d / L;
        for (const side of [-1, 1]) {
          const ang = a + side * (Math.PI / 2) + (rnd() - 0.5) * 0.3, len = s.length * r * (0.7 + 0.5 * rnd());
          const { path, tip } = spike(cx, cy, ang, len, Math.max(1, s.thickness * r * 2), 0.7, side * 0.15);
          out.push({ kind: 'rib', path, profile: { type: 'ridge', h: s.thickness * r * 1.2, w: s.thickness * r * 2, along: [cx, cy, tip.x, tip.y] } });
        }
      }
    }
    return out;
  },
  // Rim cord: a band along every edge loop, lying just inside the edge, its width wobbling
  rim(g, s, rnd) {
    const out = [];
    for (const e of g.edge) {
      const pts = e.pts.filter((_, i) => i % 3 === 0);
      if (pts.length < 6) continue;
      const ph = rnd() * 6.28, f = 2 + Math.floor(rnd() * 4);
      const outer = [], inner = [], line = [];
      let wSum = 0;
      pts.forEach((p, i) => {
        const r = radiusAt(g, p.x, p.y, p.nx, p.ny), t = i / pts.length;
        const wv = Math.min(r * 0.95, s.width * r * (1 + s.lump * 0.5 * Math.sin(ph + t * f * 6.28) + s.lump * 0.3 * (rnd() - 0.5)));
        outer.push({ x: p.x - p.nx * 0.3, y: p.y - p.ny * 0.3, c: false });
        inner.push({ x: p.x - p.nx * wv, y: p.y - p.ny * wv, c: false });
        line.push(p.x - p.nx * wv / 2, p.y - p.ny * wv / 2);
        wSum += wv;
      });
      // one closed path: round the outside, across, back round the inside (a band; the seam has no width)
      outer.push({ ...outer[0], c: true }); outer[0].c = true;
      inner.push({ ...inner[0], c: true }); inner[0].c = true;
      const w = wSum / pts.length;
      out.push({ kind: 'rim', path: { closed: true, nodes: toNodes([...outer, ...inner.reverse()]) }, profile: { type: 'tube', h: 0.6 * w, w, line } });
    }
    return out;
  },
  // Holes: ragged tears in the skin, where it is furthest from any bone and from the rim
  holes(g, s, rnd, bones, rimW) {
    const out = [], segs = bones.map(b => b.profile);
    const dBone = (x, y) => {
      let best = Infinity;
      for (const b of segs) {
        const [ax, ay, bx, by] = b.along, L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2));
        best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) - b.w / 2);
      }
      return best;
    };
    const step = 5, taken = [];      // (candidates every 5 px; few tears, not a sieve)
    for (let y = 1; y < g.h; y += step) for (let x = 1; x < g.w; x += step) {
      const px = x + (rnd() - 0.5) * step, py = y + (rnd() - 0.5) * step, ix = Math.floor(px), iy = Math.floor(py);
      if (ix < 0 || iy < 0 || ix >= g.w || iy >= g.h) continue;
      const de = g.dist[iy * g.w + ix];
      if (de <= 0) continue;
      const free = Math.min(de - rimW(ix, iy), dBone(px, py));
      if (free < 2.5 || rnd() > s.amount * 0.12) continue;
      const hr = Math.max(1, (free - 1) * (0.4 + 0.6 * s.size));
      if (taken.some(t => Math.hypot(t.x - px, t.y - py) < t.r + hr + 2)) continue;
      taken.push({ x: px, y: py, r: hr });
      const pts = [], N = 8, ph = rnd() * 6.28;
      for (let k = 0; k < N; k++) {
        const a = ph + k * 6.28 / N, rr = hr * (1 - s.rag * 0.45 * rnd());
        pts.push({ x: px + Math.cos(a) * rr, y: py + Math.sin(a) * rr, c: false });
      }
      out.push({ kind: 'hole', path: { closed: true, cut: true, nodes: toNodes(pts) }, profile: { type: 'hole', h: 0, w: 2 * hr, along: [px, py, px, py] } });
    }
    return out;
  },
};
// Douglas–Peucker on centre-line points (keeps their r)
// a closed loop (last point not repeated): split at the point farthest from the first, each half simplified on its own
// (Douglas–Peucker measures against the line between the ends, which has no length when they meet)
function simplifyLoop(pts, tol) {
  let far = 0, fd = -1;
  pts.forEach((p, i) => { const d = (p.x - pts[0].x) ** 2 + (p.y - pts[0].y) ** 2; if (d > fd) { fd = d; far = i; } });
  return [...simplify(pts.slice(0, far + 1), tol).slice(0, -1), ...simplify([...pts.slice(far), pts[0]], tol).slice(0, -1)];
}
function simplify(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [i, j] = st.pop(), a = pts[i], b = pts[j], L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let far = -1, fd = tol;
    for (let k = i + 1; k < j; k++) { const d = Math.abs((b.x - a.x) * (a.y - pts[k].y) - (a.x - pts[k].x) * (b.y - a.y)) / L; if (d > fd) { fd = d; far = k; } }
    if (far >= 0) { keep[far] = 1; st.push([i, far], [far, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}
// a rod from a to b, half width hw, with knuckles (rounded ends knob× wider)
function rod(ax, ay, bx, by, hw, knob) {
  const [dx, dy] = norm(bx - ax, by - ay), px = -dy, py = dx, k = hw * knob;
  const P = (x, y, c) => ({ x, y, c });
  return { closed: true, nodes: toNodes([
    P(ax + px * hw, ay + py * hw, true), P(bx + px * hw, by + py * hw, true),
    P(bx + px * k + dx * k * 0.6, by + py * k + dy * k * 0.6, false), P(bx + dx * k * 1.2, by + dy * k * 1.2, false), P(bx - px * k + dx * k * 0.6, by - py * k + dy * k * 0.6, false),
    P(bx - px * hw, by - py * hw, true), P(ax - px * hw, ay - py * hw, true),
    P(ax - px * k - dx * k * 0.6, ay - py * k - dy * k * 0.6, false), P(ax - dx * k * 1.2, ay - dy * k * 1.2, false), P(ax + px * k - dx * k * 0.6, ay + py * k - dy * k * 0.6, false),
  ]) };
}

/* ---------------- grow: the whole set, in layer units ---------------- */
const PART_ORDER = ['rim', 'bones', 'ribs', 'blades', 'thorns', 'holes'];
const DEFAULTS = {
  blades: { on: false, count: 1, length: 2.5, taper: 1.4, curve: 0.3, sweep: -70 * Math.PI / 180, sweepAmt: 0.6, layers: 1 },
  thorns: { on: false, spacing: 1.6, length: 0.7, taper: 1.3, hook: 0.3, jitter: 0.5 },
  bones: { on: false, thickness: 0.32, straight: 0.6, overshoot: 0.5, knuckle: 0.5 },
  ribs: { on: false, spacing: 0.9, length: 0.9, thickness: 0.12 },
  rim: { on: false, width: 0.35, lump: 0.4 },
  holes: { on: false, amount: 0.55, size: 0.7, rag: 0.5 },
  detail: { on: false, pits: 0.5, wrinkles: 0.4, scratches: 0.2 },
};
const preset = over => { const p = {}; for (const k in DEFAULTS) p[k] = { ...DEFAULTS[k], ...(over[k] || {}) }; return p; };
const PRESETS = {
  bone: preset({ rim: { on: true, width: 0.3 }, bones: { on: true, thickness: 0.36, overshoot: 0.8 }, ribs: { on: true, spacing: 0.7, length: 1.1, thickness: 0.16 }, thorns: { on: true, spacing: 0.9, length: 0.45, hook: 0.3 }, holes: { on: true, amount: 0.3, size: 1, rag: 0.7 }, detail: { on: true } }),
  gelBlades: preset({ blades: { on: true, count: 1.6, length: 3.2, taper: 1.1, curve: 0.45, sweepAmt: 0.55, layers: 3 } }),
};
const PRESET_MATERIAL = {
  bone: { type: 'bone', depth: 0.85, stipple: { on: true, dot: 0.4, contrast: 1.2 } },
  gelBlades: { type: 'gel', tint: '#1ed82a', glow: 0.5 },
};
function newGrowth(name, seed) {
  return { preset: name, seed: seed === undefined ? (Math.random() * 1e9) | 0 : seed, off: false, parts: JSON.parse(JSON.stringify(PRESETS[name] || PRESETS.bone)) };
}
function grow(alpha, w, h, place, growth) {
  const g = skeleton(alpha, w, h), ps = (growth && growth.parts) || {}, seed = (growth && growth.seed) | 0;
  const on = k => ps[k] && ps[k].on, set = k => ({ ...DEFAULTS[k], ...ps[k] });
  const got = {};
  const rimW = on('rim') ? (x, y) => set('rim').width * g.dist[y * w + x] * 1.4 : () => 0;
  PART_ORDER.forEach((k, idx) => {
    if (!on(k) || (!g.branches.length && k !== 'thorns' && k !== 'blades')) { got[k] = []; return; }      // (a disc has no centre line, but an edge: it grew nothing at all)
    const rnd = rng(seed * 31 + idx + 1);
    if (k === 'ribs') got[k] = parts.ribs(g, set(k), rnd, got.bones.length ? got.bones : parts.bones(g, set('bones'), rng(seed * 31 + 2)));
    else if (k === 'holes') got[k] = parts.holes(g, set(k), rnd, got.bones.length ? got.bones : parts.bones(g, set('bones'), rng(seed * 31 + 2)), rimW);
    else got[k] = parts[k](g, set(k), rnd);
  });
  const all = PART_ORDER.flatMap(k => got[k]);
  // pixels -> layer units
  const { x0, y0, ppu } = place, X = x => x0 + x / ppu, Y = y => y0 + y / ppu;
  const unitProfile = pr => {
    const o = { ...pr, h: pr.h / ppu, w: pr.w / ppu };
    if (pr.along) o.along = [X(pr.along[0]), Y(pr.along[1]), X(pr.along[2]), Y(pr.along[3])];
    if (pr.line) o.line = pr.line.map((v, i) => (i % 2 ? Y(v) : X(v)));
    return o;
  };
  const paths = all.map(p => ({
    ...p.path,
    nodes: p.path.nodes.map(n => ({ x: X(n.x), y: Y(n.y), ix: X(n.ix), iy: Y(n.iy), ox: X(n.ox), oy: Y(n.oy), c: n.c })),
    grow: { kind: p.kind, profile: unitProfile(p.profile) },
  }));
  // how far parts reach past the mask's own box, in units
  let mx0 = Infinity, my0 = Infinity, mx1 = -Infinity, my1 = -Infinity, reach = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 127) { mx0 = Math.min(mx0, x); mx1 = Math.max(mx1, x + 1); my0 = Math.min(my0, y); my1 = Math.max(my1, y + 1); }
  for (const p of all) for (const n of p.path.nodes) reach = Math.max(reach, mx0 - n.x, n.x - mx1, my0 - n.y, n.y - my1);
  return { paths, heightOps: all.map(p => ({ kind: p.kind, profile: p.profile })), reach: Math.max(0, reach) / ppu };
}

// A mask's own outline as Typegen paths in units (Bake turns a text layer's letters into these): every edge loop,
// simplified, sharp where it turns hard, smooth elsewhere. Counters come out as loops of their own; the ink's
// nesting rule makes them holes.
function outline(alpha, w, h, place) {
  const { x0, y0, ppu } = place, out = [];
  for (const e of edgeLoops(alpha, w, h)) {
    const pts = e.pts.map(p => ({ x: p.x, y: p.y, r: 0 }));
    if (pts.length < 6) continue;
    const keep = simplifyLoop(pts, 0.6);
    if (keep.length < 3) continue;
    const n = keep.length;
    const marked = keep.map((p, i) => {
      const a = keep[(i - 1 + n) % n], b = keep[(i + 1) % n];
      const [ax, ay] = norm(p.x - a.x, p.y - a.y), [bx, by] = norm(b.x - p.x, b.y - p.y);
      return { x: x0 + p.x / ppu, y: y0 + p.y / ppu, c: ax * bx + ay * by < 0.55 };      // (a turn of more than ~57 degrees is a corner)
    });
    out.push({ closed: true, nodes: toNodes(marked) });
  }
  return out;
}

const TGGrowth = { distanceField, skeleton, rng, parts, grow, newGrowth, outline, PRESETS, PRESET_MATERIAL, DEFAULTS };
if (typeof module !== 'undefined') module.exports = TGGrowth; else window.TGGrowth = TGGrowth;
})();
