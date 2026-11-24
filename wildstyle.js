/* TGWild: wildstyle graffiti pieces, built from parts that each do one job.

   A piece is made in three steps, each swappable on its own:

     1. build(text, opts)   runs the PIPELINE of geometry stages. Each stage reads the piece made so far and adds its
                            own part (plain polygons and lines in em units: cap height 1, y down). Stages:
                              skeleton  letters as stroke lines (GLYPHS), leaned, overlapped, bounced
                              blades    every stroke segment becomes a shard: tapered, a belly, slashed or pointed ends,
                                        joints overlapping, barbs on some free ends
                              flares    long spikes out of the first and last letters, arrows off the top
                              slabs     long thin bars behind the letters, some stepped
                              extrude   the 3D block: side faces swept along one direction, each tagged bottom / side
                              hatch     barcode line clusters on the block's faces
                              cuts      thin cut lines inside the shards
                              halo      the ring above the piece
                              swoosh    two tapered ground strokes under it
                            Turn one off with opts.off = ['halo', …]; set its numbers with opts[stage] = { … };
                            add or replace one with TGWild.stage(name, fn, { after }).
     2. paint(piece, palette) turns the piece into draw ops through the PASSES (rim, sides, hatch, faces, cuts, halo,
                            swoosh). A palette (PALETTES: ink, acid, chrome — the three treatments of the reference) gives
                            each role its colour; a role left out is not drawn.
     3. draw(ctx, ops, m) / svg(ops, opts) put the ops on a 2D canvas or into an SVG string.

   No DOM. Seeded: the same text, seed and options always give the same piece. Test: node --test _test/wildstyle.test.js */
function TGWildFactory() {
  'use strict';

  /* ---------------- small maths ---------------- */
  // Random numbers are keyed, never one long stream (the Ribwork rule): random(seed, index, channel) is a fixed value for
  // that item and that feature, so adding a feature, a branch or a letter never moves anything else. Each stage gets its
  // own seed; item(r, …keys) gives one item (a letter, a segment, a bar) its own short stream for its own features;
  // coherent(seed, u, channel) drifts slowly from item to item (letter size and bounce).
  const random = (seed, index, channel) => {
    let h = (seed | 0) ^ Math.imul(index + 29, 0x45d9f3b) ^ Math.imul(channel + 13, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const ease = t => t * t * (3 - 2 * t);
  const coherent = (seed, u, channel) => { const i = Math.floor(u); return random(seed, i, channel) + (random(seed, i + 1, channel) - random(seed, i, channel)) * ease(u - i); };
  const rng = seed => { let k = 0; const r = () => random(seed, k++, 7); r.seed = seed >>> 0; return r; };
  const item = (r, ...keys) => { let h = r.seed; for (const k of keys) h = Math.imul(h ^ (typeof k === 'number' ? k + 0x9e37 : hash(String(k))), 0x01000193) >>> 0; return rng(h); };
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
  const len = a => Math.hypot(a[0], a[1]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const range = (r, lo, hi) => lo + (hi - lo) * r();
  const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const boundsOf = (polys, b = [Infinity, Infinity, -Infinity, -Infinity]) => {
    for (const p of polys) for (const q of p) { if (q[0] < b[0]) b[0] = q[0]; if (q[1] < b[1]) b[1] = q[1]; if (q[0] > b[2]) b[2] = q[0]; if (q[1] > b[3]) b[3] = q[1]; }
    return b;
  };

  /* ---------------- letters as stroke lines ---------------- */
  // Each glyph: polylines in a box 0..w wide, 0 (top) .. 1 (baseline). Angular on purpose: the blades make the style.
  const O = [[[0.35, 0], [0, 0.45], [0.3, 1], [0.72, 0.55], [0.35, 0]]];
  const P = [[[0, 1], [0, 0], [0.6, 0.06], [0.55, 0.48], [0, 0.55]]];
  const GLYPHS = {
    A: [[[0, 1], [0.38, 0], [0.76, 1]], [[0.12, 0.62], [0.66, 0.56]]],
    B: [[[0, 1], [0, 0], [0.55, 0.06], [0.45, 0.46], [0, 0.5]], [[0.1, 0.5], [0.66, 0.58], [0.56, 0.96], [0, 1]]],
    C: [[[0.68, 0.08], [0.2, 0], [0, 0.5], [0.2, 1], [0.7, 0.9]]],
    D: [[[0, 1], [0, 0], [0.5, 0.08], [0.72, 0.5], [0.5, 0.94], [0, 1]]],
    E: [[[0.7, 0], [0, 0], [0, 1], [0.72, 1]], [[0, 0.5], [0.55, 0.48]]],
    F: [[[0.7, 0], [0, 0], [0, 1]], [[0, 0.5], [0.55, 0.48]]],
    G: [[[0.68, 0.08], [0.2, 0], [0, 0.5], [0.2, 1], [0.7, 0.9], [0.7, 0.55], [0.38, 0.55]]],
    H: [[[0, 0], [0, 1]], [[0.7, 0], [0.7, 1]], [[0, 0.52], [0.7, 0.46]]],
    I: [[[0.15, 0], [0.15, 1]]],
    J: [[[0.7, 0], [0.7, 0.8], [0.45, 1], [0.05, 0.85]]],
    K: [[[0, 0], [0, 1]], [[0.72, 0], [0.05, 0.55]], [[0.25, 0.42], [0.75, 1]]],
    L: [[[0, 0], [0, 1], [0.68, 1]]],
    M: [[[0, 1], [0.08, 0], [0.42, 0.6], [0.76, 0], [0.84, 1]]],
    N: [[[0, 1], [0.04, 0], [0.66, 1], [0.7, 0]]],
    O,
    P,
    Q: [...O, [[0.4, 0.7], [0.85, 1.05]]],
    R: [...P, [[0.25, 0.52], [0.72, 1]]],
    S: [[[0.7, 0.05], [0.15, 0], [0.05, 0.38], [0.65, 0.58], [0.55, 1], [0, 0.92]]],
    T: [[[0, 0], [0.76, 0]], [[0.38, 0], [0.38, 1]]],
    U: [[[0, 0], [0.05, 0.85], [0.35, 1], [0.68, 0.85], [0.72, 0]]],
    V: [[[0, 0], [0.36, 1], [0.72, 0]]],
    W: [[[0, 0], [0.18, 1], [0.42, 0.4], [0.66, 1], [0.84, 0]]],
    X: [[[0, 0], [0.72, 1]], [[0.72, 0], [0, 1]]],
    Y: [[[0, 0], [0.36, 0.5], [0.72, 0]], [[0.36, 0.5], [0.36, 1]]],
    Z: [[[0, 0], [0.72, 0], [0, 1], [0.74, 1]]],
    0: O,
    1: [[[0.05, 0.2], [0.35, 0], [0.35, 1]]],
    2: [[[0.05, 0.15], [0.4, 0], [0.7, 0.25], [0, 1], [0.72, 1]]],
    3: [[[0, 0], [0.68, 0.05], [0.3, 0.48], [0.7, 0.7], [0.45, 1], [0, 0.92]]],
    4: [[[0.55, 1], [0.55, 0], [0, 0.7], [0.75, 0.7]]],
    5: [[[0.7, 0], [0.05, 0], [0, 0.45], [0.6, 0.5], [0.62, 0.92], [0, 1]]],
    6: [[[0.65, 0], [0.1, 0.35], [0.05, 1], [0.65, 0.95], [0.6, 0.5], [0.05, 0.55]]],
    7: [[[0, 0], [0.72, 0], [0.25, 1]]],
    8: [[[0.35, 0.5], [0.05, 0.2], [0.35, 0], [0.65, 0.2], [0.35, 0.5], [0.7, 0.78], [0.35, 1], [0, 0.78], [0.35, 0.5]]],
    9: [[[0.65, 0.45], [0.05, 0.45], [0.1, 0], [0.65, 0.05], [0.6, 1]]],
  };
  const glyphWidth = g => g.reduce((m, l) => Math.max(m, ...l.map(p => p[0])), 0.3);

  /* ---------------- stages: each adds one part of the piece ---------------- */
  const STAGES = {};

  // A letter's stroke lines relaxed toward the measured edge directions (dirs, degrees, y down, mod 180): every segment
  // turns about its middle toward the nearest direction, while each point is held to where it started by a spring.
  // k 0..1: how far the turn wins over the spring. Points that start at the same place move as one (joints stay joined,
  // loops stay closed), so the letter keeps its topology and stays readable.
  function relax(lines, dirs, k, iters = 40) {
    const L = lines.map(l => l.map(p => p.slice())), P0 = lines.map(l => l.map(p => p.slice()));
    const key = p => p[0].toFixed(5) + ',' + p[1].toFixed(5), groups = new Map();
    L.forEach((l, a) => l.forEach((p, i) => { const g = key(P0[a][i]); if (!groups.has(g)) groups.set(g, []); groups.get(g).push([a, i]); }));
    for (let it = 0; it < iters; it++) {
      const acc = L.map(l => l.map(() => [0, 0, 0]));
      L.forEach((l, a) => { for (let i = 0; i < l.length - 1; i++) {
        const P = l[i], Q = l[i + 1], m = lerp(P, Q, 0.5), ang = Math.atan2(Q[1] - P[1], Q[0] - P[0]) * 180 / Math.PI;
        let best = 0, bd = 1e9;
        for (const d of dirs) { const t = ((d - ang) % 180 + 270) % 180 - 90; if (Math.abs(t) < bd) { bd = Math.abs(t); best = t; } }
        const th = best * Math.PI / 180 * 0.5, c = Math.cos(th), s = Math.sin(th);
        for (const [j, X] of [[i, P], [i + 1, Q]]) { const v = sub(X, m), nx = m[0] + v[0] * c - v[1] * s, ny = m[1] + v[0] * s + v[1] * c; acc[a][j][0] += nx - X[0]; acc[a][j][1] += ny - X[1]; acc[a][j][2]++; }
      } });
      for (const members of groups.values()) {      // one move per joint: the mean pull of its segments, then the spring
        let dx = 0, dy = 0, n = 0;
        for (const [a, i] of members) { const c = acc[a][i]; if (c[2]) { dx += c[0] / c[2]; dy += c[1] / c[2]; n++; } }
        const [a0, i0] = members[0], p = L[a0][i0], o = P0[a0][i0];
        const nxp = p[0] + (n ? k * dx / n : 0) + (o[0] - p[0]) * (1 - k) * 0.5, nyp = p[1] + (n ? k * dy / n : 0) + (o[1] - p[1]) * (1 - k) * 0.5;
        for (const [a, i] of members) { L[a][i][0] = nxp; L[a][i][1] = nyp; }
      }
    }
    return L;
  }

  // skeleton: letters placed, leaned (shear), squeezed together, bounced up and down, and (fit > 0) relaxed toward the
  // reference's edge directions. piece.letters = [{ ch, lines }]
  STAGES.skeleton = (pc, o, r) => {
    const { lean = 0.2, overlap = 0.2, bounce = 0.08, stretch = 1.5, space = 0.45, fit = 0, dirs = [0, 20, 155] } = o;      // (lean, overlap, stretch: fitted to the reference; fit: off, it scored worse at every strength)
    let x = 0;
    pc.letters = [];
    let li = 0;
    for (const ch of pc.text.toUpperCase()) {
      if (ch === ' ') { x += space; continue; }
      const g = GLYPHS[ch];
      if (!g) continue;
      const u = li++ / 1.7, dy = (coherent(r.seed, u, 1) * 2 - 1) * bounce, sc = 0.92 + coherent(r.seed, u, 2) * 0.18, w = glyphWidth(g) * stretch;
      let lines = g.map(line => line.map(([gx, gy]) => {
        const yy = (gy - 0.5) * sc + 0.5 + dy;
        return [x + gx * stretch * sc + (1 - yy) * lean, yy];
      }));
      if (fit > 0) lines = relax(lines, dirs, Math.min(0.95, fit));
      pc.letters.push({ ch, lines, x0: x, x1: x + w });
      x += w * (1 - overlap);
    }
  };

  // One shard along P→Q. ends: { kind: 'point' | 'slash' | 'join', ext } at start (a) and end (b).
  function shard(P, Q, hs, he, a, b, belly, r) {
    const u = unit(sub(Q, P)), n = [-u[1], u[0]];
    const end = (C, h, e, dir) => {       // dir -1: the start (points back along u), +1: the end
      const back = mul(u, dir);
      if (e.kind === 'point') {
        const bias = range(r, -0.8, 0.8);
        return { L: add(C, mul(n, h)), R: sub(C, mul(n, h)), tip: add(add(C, mul(back, e.ext)), mul(n, h * bias)) };
      }
      const k = e.kind === 'slash' ? e.ext : h * 0.6, s = r() < 0.5 ? 1 : -1;      // a knife cut: one side runs further
      return { L: add(add(C, mul(n, h)), mul(back, s > 0 ? k : k * 0.15)), R: add(sub(C, mul(n, h)), mul(back, s > 0 ? k * 0.15 : k)) };
    }
    const A = end(P, hs, a, -1), B = end(Q, he, b, 1);
    // A belly bows one side out in a smooth curve (a quadratic through the far point), like a scimitar's edge.
    const bow = (from, to, sgn) => {
      const pts = [], swell = (Math.max(hs, he) * belly.k - (hs + he) / 2) * 2, c = add(lerp(from, to, belly.t), mul(n, sgn * swell));
      for (let i = 1; i < 10; i++) { const t = i / 10; pts.push([(1 - t) * (1 - t) * from[0] + 2 * (1 - t) * t * c[0] + t * t * to[0], (1 - t) * (1 - t) * from[1] + 2 * (1 - t) * t * c[1] + t * t * to[1]]); }
      return pts;
    };
    const poly = [A.L];
    if (belly && belly.side > 0) poly.push(...bow(A.L, B.L, 1));
    poly.push(B.L); if (B.tip) poly.push(B.tip); poly.push(B.R);
    if (belly && belly.side < 0) poly.push(...bow(B.R, A.R, -1));
    poly.push(A.R); if (A.tip) poly.push(A.tip);
    return { poly, P, Q, u, n, hs, he };
  }

  // blades: every segment of every stroke line becomes a shard. piece.blades = [{ poly, P, Q, u, n, hs, he, free }]
  STAGES.blades = (pc, o, rs) => {
    const { width = 0.42, taper = 0.5, spike = [0.14, 0.5], joint = 0.5, belly = 0.7, barbs = 0.22, dirs = [0, 20, 155], pull = 0.4 } = o;      // (width, pull: fitted; dirs: the reference's measured edge directions)
    pc.blades = []; pc.barbs = [];
    pc.letters.forEach((L, li) => L.lines.forEach((line, ln) => { for (let i = 0; i < line.length - 1; i++) {
      const r = item(rs, li, ln, i), first = i === 0, last = i === line.length - 2;
      let P = line[i], Q = line[i + 1];
      if (pull) {      // turned about its middle toward the nearest measured direction (degrees, y down; mod 180)
        const m = lerp(P, Q, 0.5), half = len(sub(Q, P)) / 2, a = Math.atan2(Q[1] - P[1], Q[0] - P[0]) * 180 / Math.PI;
        let best = 0, bd = 1e9;
        for (const d of dirs) { const k = ((d - a) % 180 + 270) % 180 - 90; if (Math.abs(k) < bd) { bd = Math.abs(k); best = k; } }
        const t = (a + best * pull) * Math.PI / 180, v = [Math.cos(t) * half, Math.sin(t) * half];
        P = sub(m, v); Q = add(m, v);
      }
      const W = width * range(r, 0.75, 1.25) * Math.min(1.15, 0.6 + len(sub(Q, P)) * 0.6);
      const hs = W / 2 * (first ? range(r, 1 - taper, 1) : 1), he = W / 2 * (last ? range(r, 1 - taper, 1) : range(r, 0.8, 1.05));
      const free = e => ({ kind: r() < 0.6 ? 'point' : 'slash', ext: range(r, spike[0], spike[1]) });
      const join = h => ({ kind: 'slash', ext: h * joint * 2 });
      const b = shard(P, Q, hs, he, first ? free() : join(hs), last ? free() : join(he), r() < belly ? { t: range(r, 0.3, 0.7), k: range(r, 1.2, 1.7), side: r() < 0.5 ? 1 : -1 } : null, r);
      b.free = [first, last];
      pc.blades.push(b);
      for (const [isFree, C, dir, h] of [[first, P, -1, hs], [last, Q, 1, he]]) {      // a barb: a small hook out of one side, pointing back
        if (!isFree || r() > barbs) continue;
        const s = r() < 0.5 ? 1 : -1, base = sub(C, mul(b.u, dir * h * 1.6)), side = mul(b.n, s * h);
        pc.barbs.push([add(base, mul(side, 0.5)), add(add(base, mul(side, 2.2)), mul(b.u, -dir * h * 2.6)), add(add(base, mul(side, 0.5)), mul(b.u, dir * h * 2.2))]);
      }
    } }));
  };

  // lobes: half-round plates hung under a few shards that reach the baseline. piece.lobes = [poly]
  STAGES.lobes = (pc, o, rs) => {
    const { count = 3, size = [0.15, 0.24] } = o;
    pc.lobes = [];
    const low = (pc.blades || []).map(b => ({ b, p: b.poly.reduce((m, q) => (q[1] > m[1] ? q : m)) })).filter(x => x.p[1] > 0.8).sort((x, y) => x.p[0] - y.p[0]);
    if (!low.length) return;
    const used = new Set();
    for (let i = 0; i < count; i++) {
      const r = item(rs, i), pick = low[Math.min(low.length - 1, Math.floor((i + range(r, 0.1, 0.9)) / count * low.length))];
      if (used.has(pick)) continue;
      used.add(pick);
      const R = range(r, size[0], size[1]), tilt = range(r, -0.35, -0.1), c = [pick.p[0] - R * range(r, 0.2, 0.8), pick.p[1] - R * range(r, 0.15, 0.4)], poly = [];
      for (let k = 0; k <= 16; k++) { const a = tilt + Math.PI * k / 16; poly.push([c[0] + Math.cos(a) * R * 1.15, c[1] + Math.sin(a) * R]); }      // the round underside, closed by its slanted chord
      pc.lobes.push(poly);
    }
  };

  // flares: long spikes from the outer letters (left and right), arrows off the top. piece.flares = [poly]
  STAGES.flares = (pc, o, rs) => {
    const { reach = [0.9, 1.6], arrows = 2, thick = 0.06, twins = 0.8, rise = [0.35, 0.6] } = o;      // rise: the right spike's climb, dy per dx (fitted: 20-31 degrees, as the reference)
    pc.flares = [];
    if (!pc.blades || !pc.blades.length) return;
    const pts = pc.blades.flatMap(b => b.poly), b = boundsOf([pts]);
    const near = (fx, fy) => pts.reduce((m, p) => (Math.hypot(p[0] - fx, (p[1] - fy) * 2) < Math.hypot(m[0] - fx, (m[1] - fy) * 2) ? p : m), pts[0]);
    const spear = (from, dir, L, h) => {      // a long thin shard from a root on the piece to a far point
      const u = unit(dir), n = [-u[1], u[0]], root = sub(from, mul(u, h * 3));
      return [add(root, mul(n, h)), add(add(from, mul(u, L * 0.55)), mul(n, h * 0.7)), add(from, mul(u, L)), sub(add(from, mul(u, L * 0.4)), mul(n, h * 0.8)), sub(root, mul(n, h))];
    };
    let r = item(rs, 'sides');
    const left = near(b[0], b[1] + (b[3] - b[1]) * range(r, 0.3, 0.6)), right = near(b[2], b[1] + (b[3] - b[1]) * range(r, 0.2, 0.5));
    for (const [from, dir] of [[left, [-1, range(r, -0.2, 0.08)]], [right, [1, range(r, -rise[1], -rise[0])]]]) {
      const L = range(r, reach[0], reach[1]);
      pc.flares.push(spear(from, dir, L, thick));
      if (r() < twins) { const u = unit(dir), off = mul([-u[1], u[0]], thick * range(r, 2.6, 3.6) * (r() < 0.5 ? 1 : -1)); pc.flares.push(spear(add(from, off), dir, L * range(r, 0.55, 0.8), thick * 0.7)); }      // a twin needle beside it
    }
    r = item(rs, 'low');
    if (r() < 0.7) pc.flares.push(spear(near(b[0] + 0.2, b[3]), [-1, range(r, 0, 0.12)], range(r, 0.4, 0.8), thick * 0.7));      // a low one on the left
    for (let i = 0; i < arrows; i++) {
      r = item(rs, 'arrow', i);
      const top = near(b[0] + (b[2] - b[0]) * range(r, 0.2, 0.8), b[1]);
      pc.flares.push(spear(top, [range(r, 0.6, 1.4), -1], range(r, 0.25, 0.55), thick * 0.8));
    }
  };

  // slabs: long thin bars behind the letters, leaned like them; some with a step. piece.slabs = [poly]
  STAGES.slabs = (pc, o, rs) => {
    const { count = 13, height = [0.025, 0.065], lean = 0.42 } = o;      // (count: fitted)
    pc.slabs = [];
    const all = [...(pc.blades || []).map(b => b.poly)], b = boundsOf(all.length ? all : [[[0, 0], [1, 1]]]);
    for (let i = 0; i < count; i++) {
      const r = item(rs, i), y = range(r, 0.12, 0.92), h = range(r, height[0], height[1]), x0 = range(r, b[0] - 0.35, b[2] - 0.8), x1 = Math.min(b[2] - 0.15, x0 + range(r, 0.45, 1.3));
      const sh = yy => (1 - yy) * lean * 0.35;
      const poly = [[x0 + sh(y), y], [x1 + sh(y), y], [x1 + sh(y + h) - h * 0.6, y + h], [x0 + sh(y + h), y + h]];
      if (r() < 0.6) poly.push([x0 + sh(y + h / 2) - h * range(r, 3, 7), y + h * range(r, 0.3, 0.7)]);      // the outer end runs to a point
      if (r() < 0.45) {      // a step: the bar's end drops to a thinner bar
        const sx = x0 + (x1 - x0) * range(r, 0.55, 0.85), h2 = h * range(r, 0.35, 0.6);
        poly.splice(1, 2, [sx + sh(y), y], [sx + sh(y) + h * 0.3, y + h - h2], [x1 + sh(y), y + h - h2], [x1 + sh(y + h), y + h]);
      }
      pc.slabs.push(poly);
    }
  };

  // extrude: the 3D block. For every face polygon, the edges facing the sweep direction get a side face (a quad from the
  // edge to the edge moved by d); a copy of the polygon moved by d closes the back. piece.extrude = { d, groups: { slab, body } }
  // each group: { caps: [poly], sides: [{ quad, face: 'bottom' | 'side' }], items: per polygon, in order: { cap, sides } }
  STAGES.extrude = (pc, o) => {
    const { angle = 108, depth = 0.18 } = o;      // degrees, 90 = straight down; depth in em (fitted)
    const a = angle * Math.PI / 180, d = [Math.cos(a) * depth, Math.sin(a) * depth];
    const group = polys => {
      const g = { caps: [], sides: [], items: [] };
      for (const p of polys) {
        const it = { cap: p.map(q => add(q, d)), sides: [] };
        g.items.push(it);
        if (p.length < 3) continue;
        const ccw = area(p) > 0;
        g.caps.push(it.cap);
        for (let i = 0; i < p.length; i++) {
          const A = p[i], B = p[(i + 1) % p.length], e = sub(B, A);
          let nrm = ccw ? [e[1], -e[0]] : [-e[1], e[0]];      // the outward normal (y down)
          if (nrm[0] * d[0] + nrm[1] * d[1] <= 1e-9) continue;
          nrm = unit(nrm);
          const sd = { quad: [A, B, add(B, d), add(A, d)], face: Math.abs(nrm[1]) >= Math.abs(nrm[0]) ? 'bottom' : 'side', i, n: p.length };
          g.sides.push(sd); it.sides.push(sd);
        }
      }
      return g;
    };
    pc.extrude = { d, groups: { slab: group(pc.slabs || []), body: group(faces(pc)) } };
  };

  // hatch: barcode clusters of thin lines across some side faces. piece.hatch = [{ clip: quad, segs: [[p, q]] }]
  STAGES.hatch = (pc, o, rs) => {
    const { clusters = 18, lines = [8, 22] } = o;
    pc.hatch = [];
    const sides = pc.extrude ? [...pc.extrude.groups.body.sides, ...pc.extrude.groups.slab.sides].filter(s => len(sub(s.quad[1], s.quad[0])) > 0.08) : [];
    if (!sides.length) return;
    const d = pc.extrude.d;
    for (let i = 0; i < clusters; i++) {
      const r = item(rs, i), s = sides[Math.floor(r() * sides.length)], [A, B] = s.quad, e = sub(B, A), L = len(e), n = Math.round(range(r, lines[0], lines[1]));
      let t = range(r, 0.05, 0.7);
      const segs = [];
      for (let j = 0; j < n && t < 1; j++) {
        const p = lerp(A, B, t), k = range(r, 0.85, 1);
        segs.push([p, add(p, mul(d, k))]);
        t += range(r, 0.005, 0.013) / L;
      }
      pc.hatch.push({ clip: s.quad, segs });
    }
  };

  // cuts: thin lines inside some shards, along their length, off-centre. piece.cuts = [{ clip: poly, segs }]
  STAGES.cuts = (pc, o, rs) => {
    const { chance = 0.45 } = o;
    pc.cuts = [];
    for (const [bi, b] of (pc.blades || []).entries()) {
      const r = item(rs, bi);
      if (r() > chance) continue;
      const s = r() < 0.5 ? 1 : -1, off = mul(b.n, s * Math.min(b.hs, b.he) * range(r, 0.25, 0.6));
      const t0 = range(r, 0.05, 0.35), t1 = range(r, 0.55, 0.95);
      pc.cuts.push({ clip: b.poly, segs: [[add(lerp(b.P, b.Q, t0), off), add(lerp(b.P, b.Q, t1), mul(off, 0.6))]] });
    }
  };

  // halo: a ring floating over the piece. piece.halo = { cx, cy, rx, ry, rot }
  STAGES.halo = (pc, o, r) => {
    const { size = 0.2 } = o, b = boundsOf(faces(pc));
    if (!isFinite(b[0])) return;
    pc.halo = { cx: b[0] + (b[2] - b[0]) * range(r, 0.38, 0.55), cy: b[1] - size * 0.2, rx: size, ry: size * 0.32, rot: range(r, -0.15, 0.05) };
  };

  // swoosh: two tapered ground strokes under the piece. piece.swoosh = [poly]
  STAGES.swoosh = (pc, o, r) => {
    const { thick = 0.075 } = o, b = boundsOf(faces(pc));
    if (!isFinite(b[0])) return;
    const W = b[2] - b[0], y = b[3] + 0.05;
    const stroke = (x0, y0, x1, y1, h) => {      // fat at the start, a point at the end, sagging slightly
      const m = [(x0 + x1) / 2, (y0 + y1) / 2 + h * 2.2], pts = [];
      for (let i = 0; i <= 24; i++) { const t = i / 24, q = [(1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * m[0] + t * t * x1, (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * m[1] + t * t * y1]; pts.push([q, h * (1 - Math.pow(t, 1.6) * 0.96)]); }
      const up = [], dn = [];
      for (let i = 0; i < pts.length; i++) { const q = pts[i][0], nb = pts[Math.min(i + 1, pts.length - 1)][0], pb = pts[Math.max(i - 1, 0)][0], u = unit(sub(nb, pb)), n = [-u[1], u[0]]; up.push(add(q, mul(n, pts[i][1]))); dn.push(sub(q, mul(n, pts[i][1]))); }
      const u0 = unit(sub(pts[1][0], pts[0][0])), head = [];      // a round head at the fat start
      for (let k = 1; k < 10; k++) { const a = Math.PI * 1.5 - Math.PI * k / 10, ca = Math.cos(a), sa = Math.sin(a); head.push(add(pts[0][0], mul([u0[0] * ca - u0[1] * sa, u0[1] * ca + u0[0] * sa], h))); }
      return [...up, ...dn.reverse(), ...head];
    };
    pc.swoosh = [
      stroke(b[0] + W * range(r, 0.22, 0.3), y + 0.02, b[0] + W * range(r, 0.55, 0.62), y - 0.04, thick),
      stroke(b[0] + W * range(r, 0.4, 0.46), y + 0.2, b[0] + W * range(r, 0.72, 0.8), y + 0.18, thick),
    ];
  };

  // The front faces of the letters, back to front: lobes, shards, barbs and flares.
  const faces = pc => [...(pc.lobes || []), ...(pc.blades || []).map(b => b.poly), ...(pc.barbs || []), ...(pc.flares || [])];

  const PIPELINE = ['skeleton', 'blades', 'lobes', 'flares', 'slabs', 'extrude', 'hatch', 'cuts', 'halo', 'swoosh'];

  // Add or replace a stage. fn(piece, opts, rng). after: the stage it runs after (a new one); none: at the end.
  function stage(name, fn, { after } = {}) {
    STAGES[name] = fn;
    if (!PIPELINE.includes(name)) { const i = after ? PIPELINE.indexOf(after) : -1; PIPELINE.splice(i < 0 ? PIPELINE.length : i + 1, 0, name); }
  }

  // Build a piece. opts: { seed, off: [stage…], <stage>: { … } }. Each stage draws from its own seeded stream, so turning
  // one stage off or changing its numbers leaves the others exactly as they were.
  function build(text, opts = {}) {
    const seed = opts.seed == null ? 1 : opts.seed, off = new Set(opts.off || []);
    const pc = { text: String(text || ''), seed };
    for (const name of PIPELINE) if (!off.has(name) && STAGES[name]) STAGES[name](pc, opts[name] || {}, rng(hash(name + ':' + seed)));
    pc.bounds = boundsOf([...faces(pc), ...(pc.slabs || []), ...(pc.extrude ? [...pc.extrude.groups.body.caps, ...pc.extrude.groups.slab.caps] : []), ...(pc.swoosh || [])]);
    if (pc.halo) { const h = pc.halo; pc.bounds = boundsOf([[[h.cx - h.rx, h.cy - h.ry], [h.cx + h.rx, h.cy + h.ry]]], pc.bounds); }
    if (!isFinite(pc.bounds[0])) pc.bounds = [0, 0, 1, 1];
    return pc;
  }

  /* ---------------- palettes: one colour per role ---------------- */
  // fill / slab: a colour, or { grad: [top, bottom], angle } (degrees, 90 = top to bottom). Roles: fill, slab, edge (line
  // round each face), bottom / side (block faces), sideEdge, hatch, cut, rim (a band round the whole silhouette) with
  // rimLine (a line round that band), halo, swoosh. All widths in em. A role left out is not drawn.
  const PALETTES = {
    ink: { fill: '#000000', slab: '#000000', edge: '#ffffff', edgeW: 0.009, shapeRim: '#ffffff', shapeRimW: 0.016, shapeLine: '#000000', shapeLineW: 0.005, bottom: '#ffffff', side: '#c8c8c8', sideEdge: '#000000', sideEdgeW: 0.004, hatch: '#000000', hatchW: 0.003, cut: '#ffffff', cutW: 0.006, rim: '#ffffff', rimW: 0.02, rimLine: '#000000', rimLineW: 0.005, halo: '#000000', haloW: 0.014 },
    acid: { fill: { grad: ['#14f0f0', '#c8ff3c'], angle: 80 }, slab: { grad: ['#14f0f0', '#c8ff3c'], angle: 80 }, bottom: '#1e2a66', side: '#9aa6ea', hatch: '#1e2a66', hatchW: 0.004, cut: '#000000', cutW: 0.011, halo: '#000000', haloW: 0.02, swoosh: '#000000' },
    chrome: { fill: '#ffffff', slab: '#ffffff', edge: '#000000', edgeW: 0.007, bottom: '#000000', side: '#5a5a5a', sideEdge: '#000000', sideEdgeW: 0.004, hatch: '#ffffff', hatchW: 0.003, cut: '#000000', cutW: 0.004, halo: '#000000', haloW: 0.014 },
  };

  /* ---------------- passes: piece + palette → draw ops ---------------- */
  // Ops: { t: 'fill', polys, paint } · { t: 'stroke', polys, w, color } (closed, mitred) · { t: 'lines', segs, w, color, clip }
  //      · { t: 'ring', cx, cy, rx, ry, rot, w, color }. paint: a colour or { grad, from, to } in em.
  const PASSES = {
    swoosh: (pc, pal, out) => { if (pc.swoosh && pal.swoosh) out.push({ t: 'fill', polys: pc.swoosh, paint: pal.swoosh }); },
    rim: (pc, pal, out) => {
      if (!pal.rim && !pal.rimLine) return;
      const sil = silhouette(pc), rw = pal.rim ? pal.rimW || 0.03 : 0, lw = pal.rimLine ? pal.rimLineW || 0.005 : 0;
      if (lw) out.push({ t: 'stroke', polys: sil, w: 2 * (rw + lw), color: pal.rimLine, miter: 1.6 });
      if (rw) { out.push({ t: 'stroke', polys: sil, w: 2 * rw, color: pal.rim, miter: 1.6 }); out.push({ t: 'fill', polys: sil, paint: pal.rim }); }
    },
    slab: (pc, pal, out) => group(pc, pal, out, 'slab', pc.slabs || [], pal.slab),
    body: (pc, pal, out) => group(pc, pal, out, 'body', faces(pc), pal.fill),
    cuts: (pc, pal, out) => { if (pal.cut) for (const c of pc.cuts || []) out.push({ t: 'lines', segs: c.segs, w: pal.cutW || 0.006, color: pal.cut, clip: c.clip }); },
    halo: (pc, pal, out) => { if (pc.halo && pal.halo) out.push({ t: 'ring', ...pc.halo, w: pal.haloW || 0.01, color: pal.halo }); },
  };
  const PASS_ORDER = ['swoosh', 'rim', 'slab', 'body', 'cuts', 'halo'];

  // One depth group (the bars behind, or the letters), stacked one shape at a time: its block (back cap, side faces,
  // their hatch), then its front face. A later shard's block covers the face of an earlier one, so block faces show
  // between overlapping shards, as in a painted piece.
  function group(pc, pal, out, key, polys, paint) {
    if (!polys.length) return;
    const g = pc.extrude && pc.extrude.groups[key], fill = paint && gradIn(paint, pc.bounds);
    const hatchOf = new Map();
    for (const h of pc.hatch || []) hatchOf.set(h.clip, h);
    // pc.plane: every face on one front plane, so all the blocks go behind all the faces (blocks first, then faces each
    // with its edge, so a face parts from those painted before it); otherwise each shard is stacked with its own block
    const block = it => {
        if (pal.bottom) out.push({ t: 'fill', polys: [it.cap], paint: pal.bottom });
        for (const face of ['bottom', 'side']) { const qs = it.sides.filter(s => s.face === face).map(s => s.quad); if (qs.length && pal[face]) out.push({ t: 'fill', polys: qs, paint: pal[face] }); }
        if (pal.sideEdge && it.sides.length) out.push({ t: 'lines', segs: blockLines(it.sides), w: pal.sideEdgeW || 0.004, color: pal.sideEdge });
        if (pal.hatch) for (const s of it.sides) { const h = hatchOf.get(s.quad); if (h) out.push({ t: 'lines', segs: h.segs, w: pal.hatchW || 0.003, color: pal.hatch, clip: h.clip }); }
    };
    const face = p => {
      if (fill) out.push({ t: 'fill', polys: [p], paint: fill });
      if (pal.edge) out.push({ t: 'stroke', polys: [p], w: pal.edgeW || 0.006, color: pal.edge, miter: 3 });
    };
    if (pc.plane) {
      polys.forEach((p, i) => { const it = g && g.items[i]; if (it) block(it); });
      // shards that only touch (pieces of one shape drawn side by side) are one shape: their edges first, then their
      // fills, so no white line runs between them; a shard that really overlaps the ones before it is parted by its edge
      // carves (pc.carves: { poly, after }): white blades cut into the shards drawn before them, at their place in the order
      const carves = (key === 'body' && pc.carves) || [], carveCol = pal.carve || '#ffffff';
      let ci = 0;
      const cutUpTo = last => { const cs = []; while (ci < carves.length && carves[ci].after <= last) cs.push(carves[ci++].poly); if (cs.length) out.push({ t: 'fill', polys: cs, paint: carveCol }); };
      cutUpTo(-1);
      for (const grp of weldGroups(polys)) {
        // every shape its own outline (pal.shapeRim: a band, then a thin line outside it), under its own fill and over the
        // shapes drawn before it, so shapes in front cover the outlines of the ones behind (the reference's ink look)
        if (pal.shapeRim) {
          const gp = grp.map(i => polys[i]), bw = pal.shapeRimW || 0.016, lw = pal.shapeLineW || 0;
          if (lw && pal.shapeLine) out.push({ t: 'stroke', polys: gp, w: 2 * (bw + lw), color: pal.shapeLine, miter: 2 });
          out.push({ t: 'stroke', polys: gp, w: 2 * bw, color: pal.shapeRim, miter: 2 });
        }
        if (pal.edge) for (const i of grp) out.push({ t: 'stroke', polys: [polys[i]], w: pal.edgeW || 0.006, color: pal.edge, miter: 3 });
        if (fill) for (const i of grp) out.push({ t: 'fill', polys: [polys[i]], paint: fill });
        cutUpTo(grp[grp.length - 1]);
      }
      cutUpTo(Infinity);
    }
    else polys.forEach((p, i) => { const it = g && g.items[i]; if (it) block(it); face(p); });
  }
  // The lines that draw a block: each side face's back edge, and an upright edge only where the run of side faces
  // starts or stops (a curve's many small faces read as one smooth face).
  function blockLines(sides) {
    const on = new Set(sides.map(s => s.i)), segs = [];
    for (const s of sides) {
      const [A, B, B2, A2] = s.quad;
      segs.push([A2, B2]);
      if (!on.has((s.i - 1 + s.n) % s.n)) segs.push([A, A2]);
      if (!on.has((s.i + 1) % s.n)) segs.push([B, B2]);
    }
    return segs;
  }
  // Shapes built from several strokes in a row, as groups of indices in painting order: a shard joins the shape being built
  // (the strokes just before it) when it touches any of them side by side, so a shape built from several strokes in a row
  // is one shape (one outline, no lines inside), and a shape drawn later is parted from older ones.
  function weldGroups(polys) {
    const n = polys.length, H = polys.map(P => hull(P)), A = H.map(h => Math.abs(area(h))), B = H.map(h => boundsOf([h])), eps = 0.002;
    const touches = (i, j) => {      // side by side: the hulls meet, but share under an eighth of the smaller one
      const a = B[i], b = B[j];
      if (!A[i] || !A[j] || a[0] > b[2] + eps || b[0] > a[2] + eps || a[1] > b[3] + eps || b[1] > a[3] + eps) return false;
      if (clipTo(grow(H[i], eps), H[j]).length < 3) return false;
      const share = clipTo(H[i], H[j]);
      return (share.length >= 3 ? Math.abs(area(share)) : 0) < Math.min(A[i], A[j]) / 8;
    };
    const groups = [];
    for (let i = 0; i < n; i++) {
      const g = groups[groups.length - 1];
      if (g && g.some(j => touches(j, i))) g.push(i); else groups.push([i]);      // (it joins the shape being built when it touches any of it)
    }
    return groups;
  }
  // A palette gradient laid across the piece's bounds.
  function gradIn(paint, b) {
    if (!paint || typeof paint === 'string') return paint;
    const a = (paint.angle == null ? 90 : paint.angle) * Math.PI / 180, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const r = Math.abs(Math.cos(a)) * (b[2] - b[0]) / 2 + Math.abs(Math.sin(a)) * (b[3] - b[1]) / 2;
    return { grad: paint.grad, from: [cx - Math.cos(a) * r, cy - Math.sin(a) * r], to: [cx + Math.cos(a) * r, cy + Math.sin(a) * r] };
  }
  // Everything that makes the piece's outer shape: faces, bars and the whole block.
  function silhouette(pc) {
    const out = [...faces(pc), ...(pc.slabs || [])];
    if (pc.extrude) for (const g of Object.values(pc.extrude.groups)) out.push(...g.caps, ...g.sides.map(s => s.quad));
    return out;
  }

  function paint(pc, palette = 'ink', { passes = PASS_ORDER } = {}) {
    const pal = typeof palette === 'string' ? PALETTES[palette] || PALETTES.ink : palette, out = [];
    for (const p of passes) if (PASSES[p]) PASSES[p](pc, pal, out);
    return out;
  }

  /* ---------------- output: canvas and SVG ---------------- */
  const tracePolys = (c, polys) => { for (const p of polys) { c.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]); c.closePath(); } };
  // Draw ops on a 2D context. m: { s (units per em), x, y } — where em (0, 0) lands, in the context's own units.
  function draw(c, ops, m = {}) {
    const s = m.s || 100, ox = m.x || 0, oy = m.y || 0;
    c.save(); c.translate(ox, oy); c.scale(s, s);
    c.lineJoin = 'miter'; c.miterLimit = 6; c.lineCap = 'butt';
    for (const o of ops) {
      if (o.t === 'fill' || o.t === 'stroke') {
        c.beginPath(); tracePolys(c, o.polys);
        if (o.t === 'fill') {
          let st = o.paint;
          if (st && st.grad) { const g = c.createLinearGradient(st.from[0], st.from[1], st.to[0], st.to[1]); st.grad.forEach((col, i) => g.addColorStop(i / (st.grad.length - 1), col)); st = g; }
          c.fillStyle = st; c.fill('nonzero');
        } else { c.lineWidth = o.w; c.strokeStyle = o.color; c.miterLimit = o.miter || 6; c.stroke(); c.miterLimit = 6; }
      } else if (o.t === 'lines') {
        c.save();
        if (o.clip) { c.beginPath(); tracePolys(c, [o.clip]); c.clip(); }
        c.beginPath(); for (const [p, q] of o.segs) { c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); }
        c.lineWidth = o.w; c.strokeStyle = o.color; c.stroke();
        c.restore();
      } else if (o.t === 'ring') {
        c.beginPath(); c.ellipse(o.cx, o.cy, o.rx, o.ry, o.rot || 0, 0, Math.PI * 2);
        c.lineWidth = o.w; c.strokeStyle = o.color; c.stroke();
      }
    }
    c.restore();
  }

  const f = v => +v.toFixed(4);
  const dOf = polys => polys.map(p => 'M' + p.map(q => f(q[0]) + ' ' + f(q[1])).join('L') + 'Z').join('');
  // The ops as an SVG document, in em units scaled by s, with pad em of room.
  function svg(ops, { bounds = [0, 0, 1, 1], s = 200, pad = 0.1, background = null } = {}) {
    const [x0, y0, x1, y1] = [bounds[0] - pad, bounds[1] - pad, bounds[2] + pad, bounds[3] + pad], defs = [], body = [];
    let id = 0;
    for (const o of ops) {
      if (o.t === 'fill') {
        let fill = o.paint;
        if (fill && fill.grad) { const g = 'g' + id++; defs.push(`<linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="${f(fill.from[0])}" y1="${f(fill.from[1])}" x2="${f(fill.to[0])}" y2="${f(fill.to[1])}">${fill.grad.map((col, i) => `<stop offset="${f(i / (fill.grad.length - 1))}" stop-color="${col}"/>`).join('')}</linearGradient>`); fill = `url(#${g})`; }
        body.push(`<path d="${dOf(o.polys)}" fill="${fill}"/>`);
      } else if (o.t === 'stroke') body.push(`<path d="${dOf(o.polys)}" fill="none" stroke="${o.color}" stroke-width="${f(o.w)}" stroke-linejoin="miter" stroke-miterlimit="${o.miter || 6}"/>`);
      else if (o.t === 'lines') {
        let clip = '';
        if (o.clip) { const k = 'c' + id++; defs.push(`<clipPath id="${k}"><path d="${dOf([o.clip])}"/></clipPath>`); clip = ` clip-path="url(#${k})"`; }
        body.push(`<path d="${o.segs.map(([p, q]) => `M${f(p[0])} ${f(p[1])}L${f(q[0])} ${f(q[1])}`).join('')}" stroke="${o.color}" stroke-width="${f(o.w)}"${clip}/>`);
      } else if (o.t === 'ring') body.push(`<ellipse cx="${f(o.cx)}" cy="${f(o.cy)}" rx="${f(o.rx)}" ry="${f(o.ry)}" transform="rotate(${f((o.rot || 0) * 180 / Math.PI)} ${f(o.cx)} ${f(o.cy)})" fill="none" stroke="${o.color}" stroke-width="${f(o.w)}"/>`);
    }
    const w = x1 - x0, h = y1 - y0;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * s)}" height="${Math.round(h * s)}" viewBox="${f(x0)} ${f(y0)} ${f(w)} ${f(h)}">`
      + (defs.length ? `<defs>${defs.join('')}</defs>` : '') + (background ? `<rect x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(h)}" fill="${background}"/>` : '') + body.join('') + '</svg>';
  }


  /* ---------------- brush nodes: the Wildstyle brush ---------------- */
  // The same shard and block, as brush nodes for Typegen's engine (plugged in by install(engine), like geonodes.js:
  // brushes.js is lock-hashed, so these only ADD node types an engine lacks and every locked look stays as it was).
  // The engine runs a brush on one stroke at a time and draws its shape in one colour: a line is { pts, pr }, a shape
  // { contours, blobs }, a contour [['M', x, y], ['L', x, y]...], clockwise = ink. Sizes are in stroke widths (w).
  //   Wildstyle shards (path → shape): every straight run of the line (put Simplify before it) becomes a shard: a belly
  //     bowed out on one side, free ends run to a point or cut like a knife, joints overlapped, now and then a hook.
  //   Wildstyle block (shape → shape): the 3D block under the shards, swept along one direction; outlined (the faces'
  //     edges as thin lines, white inside: the ink treatment) or solid, with barcode hatching on its faces.
  const nnum = (def, min, max, step) => ({ def, min, max, step }), nopt = (def, options) => ({ def, options });
  const cw = P => (area(P) > 0 ? P : P.slice().reverse());      // clockwise on the page (y down, positive area): ink
  const toContour = P => P.map((c, k) => [k ? 'L' : 'M', c[0], c[1]]);
  const flatContour = c => { const out = []; let cur = [0, 0];
    for (const g of c) {
      if (g[0] === 'M' || g[0] === 'L') { cur = [g[1], g[2]]; out.push(cur); }
      else if (g[0] === 'Q') { for (let k = 1; k <= 6; k++) { const t = k / 6, u = 1 - t; out.push([u * u * cur[0] + 2 * u * t * g[1] + t * t * g[3], u * u * cur[1] + 2 * u * t * g[2] + t * t * g[4]]); } cur = [g[3], g[4]]; }
      else if (g[0] === 'C') { for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push([u * u * u * cur[0] + 3 * u * u * t * g[1] + 3 * u * t * t * g[3] + t * t * t * g[5], u * u * u * cur[1] + 3 * u * u * t * g[2] + 3 * u * t * t * g[4] + t * t * t * g[6]]); } cur = [g[5], g[6]]; }
    }
    if (out.length > 1 && len(sub(out[0], out[out.length - 1])) < 1e-9) out.pop();
    return out; };
  const bar = (a, b, t) => { const u = unit(sub(b, a)), n = mul([-u[1], u[0]], t / 2), e = mul(u, t / 2); return [sub(sub(a, e), n), add(sub(b, mul(e, -1)), mul(n, -1)), add(add(b, e), n), add(sub(a, e), n)]; };      // a line as a thin box, square ends
  const seedOf = (seed, i) => (Math.floor(Math.abs(+seed || 0) * 9973) ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;

  // The reference's shard, measured (_test/measure/wild_shards.py over references/wildstyle/: 123 shards, medians): its
  // width along its length, fat end (0) to thin end (1), as a share of its widest. Widest about a fifth of the way in,
  // a knife-cut fat end at two thirds of that, a steady taper to a quarter at the thin end, then the needle.
  const WEDGE = [0.633, 0.896, 0.917, 0.897, 0.885, 0.849, 0.774, 0.709, 0.618, 0.508, 0.39, 0.262];
  const wedgeAt = t => { const x = Math.max(0, Math.min(WEDGE.length - 1, t * WEDGE.length - 0.5)), i = Math.floor(x), f = x - i; return WEDGE[i] + ((WEDGE[Math.min(i + 1, WEDGE.length - 1)] - WEDGE[i]) * f); };
  // A wedge shard from P (fat end) to Q (thin end). h: half its widest; side -1..1: how the width is shared between the
  // two sides (0 even; ±1 one side straight, all the width on the other); cut: the fat end cut on a slope (in widths);
  // tip: a needle past Q.
  // prof: the width along it, t 0..1 → share of h (default: the measured wedge; the Wildstyle brush passes the pen's
  // pressure when it changes along the run).
  function wedge(P, Q, h, side, cut, tip, prof) {
    const v = sub(Q, P), L = len(v), u = unit(v), n = [-u[1], u[0]], left = [], right = [], N = 16, at = prof || wedgeAt;
    for (let k = 0; k <= N; k++) {
      const t = k / N, c = add(P, mul(u, L * t)), hw = h * at(t) * (k === 0 && !prof ? 0.92 : 1);
      left.push(add(c, mul(n, hw * (1 + side))));
      right.push(sub(c, mul(n, hw * (1 - side))));
    }
    if (cut) { const k = h * cut; left[0] = sub(left[0], mul(u, k > 0 ? k : 0)); right[0] = sub(right[0], mul(u, k < 0 ? -k : 0)); }      // the knife cut: one corner of the fat end runs further back
    const mid = mul(add(left[N], right[N]), 0.5), out = [...left];
    if (tip > 0) out.push(add(mid, mul(u, tip)));
    return out.concat(right.reverse());
  }

  // A blade along the drawn path: the run resampled evenly by length and smoothed (passes: how much; the ends stay where
  // they were drawn), its half-width the measured wedge along its length (a mouse) or the pen's smoothed pressure (a pen,
  // pen: true), h at its widest; a needle of length tip past its end, along the path's last direction. A straight run
  // gives a straight wedge, a curved one a curved blade (a scythe, a C-hook): the shard is what the hand drew.
  function blade(run, prs, h, passes, tip, pen) {
    const cum = [0];
    for (let k = 1; k < run.length; k++) cum.push(cum[k - 1] + len(sub(run[k], run[k - 1])));
    const L = cum[cum.length - 1];
    if (L < 1e-9) return null;
    const M = Math.max(8, Math.min(96, Math.round(L / Math.max(1e-6, h * 0.5))));
    let pts = [], ps = [];
    for (let m = 0, j = 0; m <= M; m++) {      // evenly along it
      const at = L * m / M;
      while (j < run.length - 2 && cum[j + 1] < at) j++;
      const f = cum[j + 1] > cum[j] ? (at - cum[j]) / (cum[j + 1] - cum[j]) : 0;
      pts.push(lerp(run[j], run[j + 1], Math.max(0, Math.min(1, f)))); ps.push(prs[j] + (prs[j + 1] - prs[j]) * Math.max(0, Math.min(1, f)));
    }
    for (let k = 0; k < passes; k++) {      // smoothed: a shaky hand gives a clean edge
      pts = pts.map((c, i) => (i === 0 || i === M ? c : mul(add(add(pts[i - 1], mul(c, 2)), pts[i + 1]), 0.25)));
      ps = ps.map((v, i) => (i === 0 || i === M ? v : (ps[i - 1] + 2 * v + ps[i + 1]) / 4));
    }
    const top = Math.max(...ps) || 1, hw = pts.map((_, m) => h * (pen ? ps[m] / top : wedgeAt(m / M)));
    const left = [], right = [];
    pts.forEach((c, m) => {
      const a = pts[Math.max(0, m - 1)], b = pts[Math.min(M, m + 1)], u = unit(sub(b, a)), n = [-u[1], u[0]];
      left.push(add(c, mul(n, hw[m]))); right.push(sub(c, mul(n, hw[m])));
    });
    const end = unit(sub(pts[M], pts[Math.max(0, M - 2)])), mid = mul(add(left[M], right[M]), 0.5);
    return tip > 0 ? left.concat([add(mid, mul(end, tip))], right.reverse()) : left.concat(right.reverse());
  }
  // A shard along the pen's own path: at each point its half-width (hw[k]), across the path's direction there.
  function ribbon(pts, hw) {
    const left = [], right = [];
    pts.forEach((c, k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], u = unit(sub(b, a)), n = [-u[1], u[0]];
      left.push(add(c, mul(n, hw[k]))); right.push(sub(c, mul(n, hw[k])));
    });
    return left.concat(right.reverse());
  }
  // ----- parting lines: a thin white line where a later shard lies over an earlier one -----
  const hull = pts => {      // convex hull (monotone chain), positive area
    const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = P.length - 1; i >= 0; i--) { const q = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    const h = lo.slice(0, -1).concat(up.slice(0, -1));
    return area(h) > 0 ? h : h.reverse();
  };
  // a convex polygon (positive area) pushed out by g along every edge (mitred, capped at 3 g)
  const grow = (H, g) => H.map((c, i) => {
    const a = H[(i - 1 + H.length) % H.length], b = H[(i + 1) % H.length], e1 = unit(sub(c, a)), e2 = unit(sub(b, c));
    const n1 = [e1[1], -e1[0]], n2 = [e2[1], -e2[0]], m = unit(add(n1, n2)), k = Math.min(3, 1 / Math.max(0.2, m[0] * n1[0] + m[1] * n1[1]));
    return add(c, mul(m, g * k));
  });
  // Sutherland-Hodgman: the part of polygon S inside the convex polygon C (positive area)
  const clipTo = (S, C) => {
    let out = S;
    for (let i = 0; i < C.length && out.length; i++) {
      const a = C[i], b = C[(i + 1) % C.length], side = q => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]), inp = out;
      out = [];
      for (let j = 0; j < inp.length; j++) {
        const p0 = inp[j], p1 = inp[(j + 1) % inp.length], s0 = side(p0), s1 = side(p1);
        if (s0 >= 0) out.push(p0);
        if ((s0 >= 0) !== (s1 >= 0)) { const t = s0 / (s0 - s1); out.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]); }
      }
    }
    return out;
  };
  const ccwContour = P => toContour(area(P) > 0 ? P.slice().reverse() : P);
  // The parting line of shard B over the shards before it (A...), as contours: over each A, the band round B is opened
  // (anticlockwise: it takes A's ink away under non-zero fill) and B's own part there put back, so only the band is
  // white, only where it lies on A, never on bare paper. A shard drawn later over the line covers it again.
  function parting(B, before, g) {
    const out = [], HB = hull(B), GB = grow(HB, g);
    for (const A of before) {
      const HA = hull(A), band = clipTo(GB, HA);
      if (band.length < 3 || Math.abs(area(band)) < g * g * 0.5) continue;
      const cut = ccwContour(band); cut.part = true; out.push(cut);      // (tagged: the block leaves parting pieces alone)
      const back = clipTo(HB, HA);
      if (back.length >= 3) { const c = toContour(cw(back)); c.part = true; out.push(c); }
    }
    return out;
  }

  // Where a pen's line turns sharply (over 55 degrees within about two stroke widths): indices, ends included. A curve
  // that bends slowly is never cut, so a curved blade drawn with a pen stays one shard.
  function sharpTurns(pts, w) {
    const keep = [0], reach = w * 2;
    const back = i => { let j = i; while (j > 0 && len(sub(pts[i], pts[j])) < reach) j--; return j; };
    const ahead = i => { let j = i; while (j < pts.length - 1 && len(sub(pts[j], pts[i])) < reach) j++; return j; };
    let last = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = sub(pts[i], pts[back(i)]), b = sub(pts[ahead(i)], pts[i]);
      if (len(a) < 1e-9 || len(b) < 1e-9) continue;
      const turn = Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (len(a) * len(b))))) * 180 / Math.PI;
      if (turn > 55 && len(sub(pts[i], pts[last])) > reach) { keep.push(i); last = i; }
    }
    keep.push(pts.length - 1);
    return keep;
  }
  // The corners of a line (Ramer-Douglas-Peucker): indices of the points kept.
  function corners(pts, tol) {
    const keep = new Set([0, pts.length - 1]), st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(), A = pts[a], B = pts[b], d = sub(B, A), L = len(d) || 1e-9;
      let far = -1, fd = tol;
      for (let i = a + 1; i < b; i++) { const e = len(d) < 1e-9 ? len(sub(pts[i], A)) : Math.abs(d[0] * (pts[i][1] - A[1]) - d[1] * (pts[i][0] - A[0])) / L; if (e > fd) { fd = e; far = i; } }      // (a closed loop: from its start point)
      if (far > 0) { keep.add(far); st.push([a, far], [far, b]); }
    }
    return [...keep].sort((x, y) => x - y);
  }

  const NODE_DEFS = {
    wildShards: {
      name: 'Wildstyle shards', in: 'path', out: 'shape',
      hint: 'Every straight run of the line becomes a wildstyle shard. Wedge (the reference\'s measured shard): fat where the run starts, cut like a knife, widest a fifth of the way in, tapering to a needle where it ends; one side straighter than the other. Bar: an even blade with a bowed belly (put Simplify before it)',
      params: { shape: nopt('wedge', ['wedge', 'bar']), detail: nnum(1.4, 0, 5, 0.1), part: nnum(0.15, 0, 1, 0.01), lop: nnum(0, 0, 1, 0.05), cut: nnum(0, 0, 1, 0.05), width: nnum(1.6, 0.3, 5, 0.05), spikes: nnum(2.2, 0, 8, 0.1), belly: nnum(0.7, 0, 1, 0.05), barbs: nnum(0.22, 0, 1, 0.05) },
      fn: (paths, p, w, seed) => {
        const contours = [];
        paths.forEach((q, li) => {
          const faces = [];      // this stroke's shards so far (a later one parts from them)
          if (!q || !q.pts || q.pts.length < 2) return;
          // the straight runs between the line's corners (detail 0: every point is a corner)
          const pen = !!(q.pr && q.pr.length > 2 && Math.max(...q.pr) > Math.min(...q.pr) * 1.15);      // a pen: the pressure changes along it
          const idx = p.shape !== 'bar' ? sharpTurns(q.pts, w) : p.detail > 0 ? corners(q.pts, p.detail * w * 0.4) : q.pts.map((_, i) => i), pts = idx.map(i => q.pts[i]), n = pts.length;      // (a line is cut only where it turns sharply: a curve stays one blade; the bar cuts straight runs)
          for (let i = 0; i < n - 1; i++) {
            const P = pts[i], Q = pts[i + 1];
            if (len(sub(Q, P)) < 1e-6) continue;
            const r = rng(seedOf(seed, li * 4099 + i)), first = i === 0, last = i === n - 2;
            // the pen along the run: its pressure at each point, placed by how far along the run it is
            const along = [], d = sub(Q, P), L2 = d[0] * d[0] + d[1] * d[1];
            for (let j = idx[i]; j <= idx[i + 1]; j++) along.push([Math.max(0, Math.min(1, ((q.pts[j][0] - P[0]) * d[0] + (q.pts[j][1] - P[1]) * d[1]) / L2)), Math.max(0, (q.pr && q.pr[j]) || 1)]);
            const prMax = Math.max(...along.map(a => a[1])), prMin = Math.min(...along.map(a => a[1]));
            const felt = along.length >= 3 && prMax > prMin * 1.15;      // the pressure changes along the run: the shard follows it
            const prof = felt ? (t => { let k = 0; while (k < along.length - 2 && along[k + 1][0] < t) k++; const [t0, v0] = along[k], [t1, v1] = along[k + 1]; return (t1 > t0 ? v0 + (v1 - v0) * Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : v1) / prMax; }) : null;
            const pr = felt ? prMax : (((q.pr && q.pr[idx[i]]) || 1) + ((q.pr && q.pr[idx[i + 1]]) || 1)) / 2;
            const h = w / 2 * p.width * Math.max(0.3, pr || 1), hs = h * (first ? range(r, 0.55, 1) : 1), he = h * (last ? range(r, 0.55, 1) : range(r, 0.85, 1.05));
            const free = () => ({ kind: r() < 0.6 ? 'point' : 'slash', ext: w * p.spikes * range(r, 0.5, 1.2) });
            const join = hh => ({ kind: 'slash', ext: hh * 1.0 });
            if (p.shape !== 'bar') {      // the wedge: fat at the run's start, a needle at its end (one per run; hooks below)
              const sideK = (r() * 2 - 1) * (p.lop || 0), cut = (r() * 2 - 1) * (p.cut || 0), tipL = last ? w * p.spikes * range(r, 0.3, 0.8) : h * 0.6;
              const run = q.pts.slice(idx[i], idx[i + 1] + 1), runPr = run.map((_, k) => Math.max(0, (q.pr && q.pr[idx[i] + k]) || 1));
              const poly = blade(run, runPr, h, felt ? Math.round(p.detail * 0.7) : Math.round(p.detail * 3), felt ? 0 : tipL, felt);      // (the blade along what was drawn; a pen's line is trusted more: barely smoothed, so its corners stay sharp)
              if (!poly) continue;
              const u = unit(sub(run[Math.min(run.length - 1, 3)], run[0]));
              if (p.part > 0 && faces.length) contours.push(...parting(poly, faces, p.part * w));      // (the line first: B's face goes over it below)
              contours.push(toContour(cw(poly)));
              faces.push(poly);
              if (first && r() < p.barbs) { const sd = r() < 0.5 ? 1 : -1, nn = [-u[1], u[0]], base = add(P, mul(u, h * 0.8)), side = mul(nn, sd * h);
                contours.push(toContour(cw([add(base, mul(side, 0.5)), add(add(base, mul(side, 2.0)), mul(u, -h * 2.2)), add(add(base, mul(side, 0.5)), mul(u, h * 1.6))]))); }
              continue;
            }
            const bl = r() < p.belly ? { t: range(r, 0.3, 0.7), k: range(r, 1.2, 1.7), side: r() < 0.5 ? 1 : -1 } : null;
            const b = shard(P, Q, hs, he, first ? free() : join(hs), last ? free() : join(he), bl, r);
            contours.push(toContour(cw(b.poly)));
            for (const [isFree, C, dir, hh] of [[first, P, -1, hs], [last, Q, 1, he]]) {      // a hook out of one side, pointing back
              if (!isFree || r() > p.barbs) continue;
              const sd = r() < 0.5 ? 1 : -1, base = sub(C, mul(b.u, dir * hh * 1.6)), side = mul(b.n, sd * hh);
              contours.push(toContour(cw([add(base, mul(side, 0.5)), add(add(base, mul(side, 2.2)), mul(b.u, -dir * hh * 2.6)), add(add(base, mul(side, 0.5)), mul(b.u, dir * hh * 2.2))])));
            }
          }
        });
        return { contours, blobs: [] };
      },
    },
    wildBlock: {
      name: 'Wildstyle block', in: 'shape', out: 'shape',
      hint: 'The 3D block under the shards, pushed out along one direction: outlined (only its edges, white inside) or solid, with barcode hatching on its faces',
      params: { depth: nnum(2, 0, 8, 0.05), angle: nnum(78, 0, 360, 5),      // (angle: the reference's block, measured: nearly straight down)
                faces: nopt('outlined', ['outlined', 'solid']), line: nnum(0.1, 0.02, 0.6, 0.01), hatch: nnum(0.35, 0, 1, 0.05) },
      fn: (s, p, w, seed) => {
        const a = p.angle * Math.PI / 180, d = [Math.cos(a) * p.depth * w, Math.sin(a) * p.depth * w], t = Math.max(0.001, p.line * w);
        const front = (s.contours || []).filter(c => !c.part).map(flatContour).filter(P => P.length >= 3 && area(P) > 0);      // the ink pieces (holes pass through)
        const out = [];
        front.forEach((P, pi) => {
          const sides = [];
          for (let i = 0; i < P.length; i++) {
            const A = P[i], B = P[(i + 1) % P.length], e = sub(B, A), nrm = [e[1], -e[0]];      // outward on a clockwise piece (y down)
            if (nrm[0] * d[0] + nrm[1] * d[1] > 1e-12 && len(e) > 1e-9) sides.push({ i, A, B });
          }
          if (p.faces === 'solid') { for (const f of sides) out.push(toContour(cw([f.A, f.B, add(f.B, d), add(f.A, d)]))); }
          else {
            const on = new Set(sides.map(f => f.i));
            for (const f of sides) {
              out.push(toContour(cw(bar(add(f.A, d), add(f.B, d), t))));                                    // the back edge
              if (!on.has((f.i - 1 + P.length) % P.length)) out.push(toContour(cw(bar(f.A, add(f.A, d), t))));      // an upright where the run starts
              if (!on.has((f.i + 1) % P.length)) out.push(toContour(cw(bar(f.B, add(f.B, d), t))));                // and where it stops
            }
          }
          const r = rng(seedOf(seed, 7919 + pi));
          for (const f of sides) {                                                                           // barcode hatching
            const L = len(sub(f.B, f.A));
            if (L < w * 0.8 || r() > p.hatch) continue;
            let u = range(r, 0.1, 0.6);
            for (let k = 0, n = Math.round(range(r, 5, 14)); k < n && u < 0.95; k++) {
              const c = lerp(f.A, f.B, u);
              out.push(toContour(cw(bar(c, add(c, mul(d, range(r, 0.8, 1))), t * 0.6))));
              u += range(r, 0.09, 0.22) * w / L;
            }
          }
        });
        return { ...s, contours: out.concat(s.contours || []) };      // (the block first, the shards over it)
      },
    },
  };
  const NODE_MENU = [['Draw the line', ['wildShards']], ['Shape effects', ['wildBlock']]];
  // Plug the nodes into an engine (a TGBrush instance): only types it lacks are added. Safe to call more than once.
  function install(e) {
    if (!e || !e.NODE_DEFS || e.__wildNodes) return e;
    for (const k in NODE_DEFS) if (!Object.prototype.hasOwnProperty.call(e.NODE_DEFS, k)) e.NODE_DEFS[k] = NODE_DEFS[k];
    if (Array.isArray(e.NODE_MENU)) for (const [g, types] of NODE_MENU) {
      let row = e.NODE_MENU.find(x => x[0] === g);
      if (!row) e.NODE_MENU.push(row = [g, []]);
      for (const ty of types) if (!row[1].includes(ty) && e.NODE_DEFS[ty] === NODE_DEFS[ty]) row[1].push(ty);
    }
    try { Object.defineProperty(e, '__wildNodes', { value: true }); } catch (x) { /* a frozen engine object */ }
    return e;
  }
  // The Wildstyle preset: the line simplified into straight runs, each run a shard, the block under them.
  const BN = (id, type, x, y, params) => ({ id, type, x, y, params: params || {} }), BL = (from, to) => ({ from, to });
  const BRUSHES = [{
    id: 'wildstyle', name: 'Wildstyle',
    note: 'Wildstyle graffiti: draw each letter as a few straight bars; every bar becomes a shard with a pointed or knife-cut end, and the block is pushed out under them. Wildstyle shards: detail (how straight the runs are), width (with a pen, the pressure shapes each shard), spikes (how far a free end runs out), belly, hooks. Wildstyle block: depth, angle, outlined or solid, hatching.',
    nodes: [BN('n1', 'stroke', 20, 110), BN('n3', 'wildShards', 240, 90), BN('n4', 'wildBlock', 460, 90), BN('n5', 'output', 680, 110)],
    links: [BL('n1', 'n3'), BL('n3', 'n4'), BL('n4', 'n5')],
  }];

  return { rng, build, paint, draw, svg, stage, STAGES, PIPELINE, PASSES, PASS_ORDER, PALETTES, GLYPHS, faces, silhouette, NODE_DEFS, NODE_MENU, install, BRUSHES };
}
if (typeof window !== 'undefined') window.TGWild = TGWildFactory();
if (typeof module === 'object' && module.exports) { module.exports = TGWildFactory(); module.exports.factory = TGWildFactory; }
