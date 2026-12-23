/* TGLiveShape: the geometry of live shape layers (design mode). Pure maths, no DOM: the app side is app-shapes.js.
   Test: node --test _test/liveshape.test.js

   A shape is a box { cx, cy, w, h } (centre and half sizes) and its settings { n, v, hole, notch, tail }:
     n      sides / points, 3..12
     v      corners, -1.3..1: below 0 rounder (-1 = fully round: a square becomes a circle, a rectangle a pill;
            -1.3 = an oval), above 0 spikier (the middle of each side is pulled in: a star)
     hole   0..0.92: a hole of the outline's own shape, scaled about the centre (a ring, a frame)
     notch  0..0.9: a V cut into the left and right sides, as deep as notch × half the height (a banner)
     tail   null or [fx, fy]: a tail's tip, from the centre in half sizes (a speech bubble)
     edge   'none' | 'wave' | 'zigzag' | 'scallop': the outline itself made wavy; ea 0..1 how deep, ec 3..80 how many
   One dot steers it all (app-shapes.js): it sits on the outline at the top-right corner. */
function TGLiveShapeFactory() {
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const angOf = (p, c) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
  const cr = (ax, ay, bx, by) => ax * by - ay * bx;

  const DEFAULT = { n: 4, v: 0, hole: 0, notch: 0, tail: null, edge: 'none', ea: 0.4, ec: 12 };
  const EDGES = ['none', 'wave', 'zigzag', 'scallop'];
  // the stops a drag clicks into, and their names
  const STOPS = { v: [-1.3, -1, -0.5, -0.25, 0, 0.38, 0.6], hole: [0.35, 0.6, 0.8], notch: [0.2, 0.4, 0.6] };
  const V_NAMES = { '-1.3': 'oval', '-1': 'round', '-0.5': 'soft', '-0.25': 'rounded', '0': 'sharp', '0.38': 'star', '0.6': 'sparkle' };
  function snap(v, list, tol) { let best = null, bd = tol; for (const s of list) { const d = Math.abs(v - s); if (d <= bd) { bd = d; best = s; } } return best === null ? { v, hit: false } : { v: best, hit: true }; }

  function clean(s) {
    s = s && typeof s === 'object' ? s : {};
    const num = (x, d) => Number.isFinite(+x) ? +x : d;
    const t = Array.isArray(s.tail) && s.tail.length === 2 && s.tail.every(Number.isFinite) ? [clamp(s.tail[0], -20, 20), clamp(s.tail[1], -20, 20)] : null;
    return { n: clamp(Math.round(num(s.n, 4)), 3, 12), v: clamp(num(s.v, 0), -1.3, 1), hole: clamp(num(s.hole, 0), 0, 0.92), notch: clamp(num(s.notch, 0), 0, 0.9), tail: t,
      edge: EDGES.includes(s.edge) ? s.edge : 'none', ea: clamp(num(s.ea, 0.4), 0, 1), ec: clamp(Math.round(num(s.ec, 12)), 3, 80) };
  }

  // the corners of the plain polygon (star: with the pulled-in middles), stretched to fill the box; [x, y, isCorner]
  function basePoly(b, s) {
    const n = s.n, sp = s.v > 0 ? 0.85 * s.v : 0, a0 = (n % 2) ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / n, pts = [];
    for (let k = 0; k < n; k++) {
      const a = a0 + k * TAU / n; pts.push([Math.cos(a), Math.sin(a), 1]);
      if (sp > 0) { const m = a + Math.PI / n, r = Math.cos(Math.PI / n) * (1 - sp); pts.push([Math.cos(m) * r, Math.sin(m) * r, 0]); }
    }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    return pts.map(p => [b.cx + (p[0] - (x0 + x1) / 2) / ((x1 - x0) / 2) * b.w, b.cy + (p[1] - (y0 + y1) / 2) / ((y1 - y0) / 2) * b.h, p[2]]);
  }
  // every corner rounded by a true circular arc, f of the way to the shorter neighbouring side's middle
  function fillet(P, f) {
    if (f <= 0) return P.map(p => [p[0], p[1]]);
    const out = [], N = P.length;
    for (let i = 0; i < N; i++) {
      const A = P[(i - 1 + N) % N], B = P[i], C = P[(i + 1) % N];
      const l1 = dist(A, B), l2 = dist(C, B);
      if (l1 < 1e-12 || l2 < 1e-12) { out.push([B[0], B[1]]); continue; }
      const u1 = [(A[0] - B[0]) / l1, (A[1] - B[1]) / l1], u2 = [(C[0] - B[0]) / l2, (C[1] - B[1]) / l2];
      const th = Math.acos(clamp(u1[0] * u2[0] + u1[1] * u2[1], -1, 1));
      if (th > Math.PI - 1e-3) { out.push([B[0], B[1]]); continue; }
      const d = f * Math.min(l1, l2) / 2, bl = Math.hypot(u1[0] + u2[0], u1[1] + u2[1]), bis = [(u1[0] + u2[0]) / bl, (u1[1] + u2[1]) / bl];
      const cd = d / Math.cos(th / 2), C0 = [B[0] + bis[0] * cd, B[1] + bis[1] * cd], r = d * Math.tan(th / 2);
      const T1 = [B[0] + u1[0] * d, B[1] + u1[1] * d], T2 = [B[0] + u2[0] * d, B[1] + u2[1] * d];
      const a1 = angOf(T1, C0), da = angDiff(angOf(T2, C0), a1), st = Math.max(2, Math.ceil(Math.abs(da) / (Math.PI / 18)));
      for (let j = 0; j <= st; j++) { const a = a1 + da * j / st; out.push([C0[0] + r * Math.cos(a), C0[1] + r * Math.sin(a)]); }
    }
    return out;
  }
  // how far from c, along the angle, the outline is (its farthest crossing)
  function rayHit(poly, c, ang) {
    const dx = Math.cos(ang), dy = Math.sin(ang); let best = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], den = cr(dx, dy, ex, ey);
      if (Math.abs(den) < 1e-12) continue;
      const wx = a[0] - c[0], wy = a[1] - c[1], t = cr(wx, wy, ex, ey) / den, u = cr(wx, wy, dx, dy) / den;
      if (u >= 0 && u <= 1 && t > 0) best = Math.max(best, t);
    }
    return best;
  }
  function densify(P, step) {
    const out = [];
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], k = Math.max(1, Math.ceil(dist(a, b) / step)); for (let j = 0; j < k; j++) out.push([lerp(a[0], b[0], j / k), lerp(a[1], b[1], j / k)]); }
    return out;
  }
  // the outline made wavy: each point pushed along its outward normal by the edge's pattern, count whole periods round
  function edgeFx(P, b, s) {
    if (s.edge === 'none' || s.ea <= 0) return P;
    let L = 0; for (let i = 0; i < P.length; i++) L += dist(P[i], P[(i + 1) % P.length]);
    P = densify(P, Math.min(L / (s.ec * 16), Math.min(b.w, b.h) / 24));
    const N = P.length, cum = [0];
    for (let i = 0; i < N; i++) cum.push(cum[i] + dist(P[i], P[(i + 1) % N]));
    const amp = s.ea * 0.16 * Math.min(b.w, b.h), out = [];
    let area = 0; for (let i = 0; i < N; i++) { const a = P[i], q = P[(i + 1) % N]; area += a[0] * q[1] - q[0] * a[1]; }
    const sg = area > 0 ? 1 : -1;      // (which side is out)
    for (let i = 0; i < N; i++) {
      const a = P[(i - 1 + N) % N], q = P[(i + 1) % N], tx = q[0] - a[0], ty = q[1] - a[1], tl = Math.hypot(tx, ty) || 1;
      const nx = ty / tl * sg, ny = -tx / tl * sg, ph = cum[i] / cum[N] * s.ec, f = ph - Math.floor(ph);
      const k = s.edge === 'wave' ? Math.sin(TAU * ph) : s.edge === 'zigzag' ? 2 * Math.abs(2 * f - 1) - 1 : 2 * Math.sin(Math.PI * f) - 1;
      out.push([P[i][0] + nx * amp * k, P[i][1] + ny * amp * k]);
    }
    return out;
  }
  const tipOf = (b, s) => s.tail ? [b.cx + s.tail[0] * b.w, b.cy + s.tail[1] * b.h] : null;
  function outside(body, c, tip) { return dist(tip, c) >= rayHit(body, c, angOf(tip, c)) * 1.04 + 1e-9; }
  // the outline opened at the point facing the tip, a stretch bw long either side cut out, the tip put in its place
  function spliceTail(poly, c, tip, bw) {
    if (!outside(poly, c, tip)) return poly;
    const ang = angOf(tip, c);
    let bi = 0, bd = 1e9;
    poly.forEach((p, i) => { const d = Math.abs(angDiff(angOf(p, c), ang)); if (d < bd) { bd = d; bi = i; } });
    const N = poly.length;
    let i1 = bi, acc = 0; while (acc < bw) { const j = (i1 - 1 + N) % N; acc += dist(poly[i1], poly[j]); i1 = j; if (i1 === bi) break; }
    let i2 = bi; acc = 0; while (acc < bw) { const j = (i2 + 1) % N; acc += dist(poly[i2], poly[j]); i2 = j; if (i2 === bi) break; }
    const out = []; for (let i = i2; ; i = (i + 1) % N) { out.push(poly[i]); if (i === i1) break; }
    out.push(tip);
    return out;
  }
  // { outer, inner (null: no hole), body (the outline without its tail), sharp (corners and straight sides only) }
  function contours(b, s) {
    s = clean(s);
    const c = [b.cx, b.cy], w = Math.max(b.w, 1e-9), h = Math.max(b.h, 1e-9), base = basePoly({ ...b, w, h }, s);
    let poly = fillet(base, s.v < 0 ? Math.min(1, -s.v) : 0);
    if (s.v < -1) {                     // past fully round: on to the ellipse
      const t = clamp((-s.v - 1) / 0.3, 0, 1), out = [];
      for (let k = 0; k < 240; k++) { const a = k * TAU / 240, r = rayHit(poly, c, a), re = 1 / Math.hypot(Math.cos(a) / w, Math.sin(a) / h), rr = lerp(r, re, t); out.push([b.cx + Math.cos(a) * rr, b.cy + Math.sin(a) * rr]); }
      poly = out;
    }
    poly = densify(poly, Math.min(w, h) / 24);
    if (s.notch > 0) poly = poly.map(([x, y]) => { const dx = x - b.cx, dy = y - b.cy, k = Math.max(0, 1 - Math.abs(dy) / h) * Math.pow(Math.min(1, Math.abs(dx) / w), 6); return [x - Math.sign(dx) * s.notch * h * k, y]; });
    poly = edgeFx(poly, { ...b, w, h }, s);
    const body = poly;
    const inner = s.hole > 0 ? body.map(([x, y]) => [b.cx + (x - b.cx) * s.hole, b.cy + (y - b.cy) * s.hole]) : null;
    const outer = s.tail ? spliceTail(body, c, tipOf(b, s), 0.2 * Math.min(w, h)) : body;
    return { outer, inner, body, sharp: s.v >= 0 && (s.edge === 'none' || s.ea <= 0) && !s.notch };
  }
  // a contour (many close points) as few points with handles, [inx, iny, x, y, outx, outy] each: corners and straight sides
  // as they are, curves as cubics no further than about a thousandth of its size from it. For making it a path to edit: a plain
  // rectangle came out with a hundred points
  function handles(P, sharp) {      // (sharp: contours says so, nothing in it is a curve)
    const N0 = P.length, dir = (a, b) => { const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, turn = (u, v) => Math.atan2(cr(u[0], u[1], v[0], v[1]), u[0] * v[0] + u[1] * v[1]);
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const size = Math.max(x1 - x0, y1 - y0), tol = size / 1200;
    P = P.filter((p, i) => dist(p, P[(i + N0 - 1) % N0]) > size * 1e-6);
    P = P.filter((p, i) => Math.abs(turn(dir(P[(i + P.length - 1) % P.length], p), dir(p, P[(i + 1) % P.length]))) > 1e-4);      // (the points along a straight side)
    const n = P.length;
    if (n < 3 || sharp) return P.map(p => [p[0], p[1], p[0], p[1], p[0], p[1]]);
    const at = i => P[((i % n) + n) % n], sides = P.map((p, i) => dir(p, at(i + 1))), len = P.map((p, i) => dist(p, at(i + 1))), side = i => sides[((i % n) + n) % n], ln = i => len[((i % n) + n) % n];
    const hard = P.map((p, i) => Math.abs(turn(side(i - 1), side(i))) > 0.5);
    // a side is straight between two corners, or when it is much longer than the steps of the curve it runs into
    const flat = P.map((p, i) => { const a = hard[i], b = hard[(i + 1) % n]; return (a && b) || ((a || ln(i) > 1.8 * ln(i - 1)) && (b || ln(i) > 1.8 * ln(i + 1))); });
    const stop = P.map((p, i) => hard[i] || flat[i] !== flat[(i + n - 1) % n] || (flat[i] && flat[(i + n - 1) % n]));
    const upright = new Map();
    if (!stop.some(Boolean)) for (const k of [0, 1]) for (const s of [1, -1]) { let b = 0; for (let i = 1; i < n; i++) if (s * P[i][k] > s * P[b][k] + 1e-9) b = i; stop[b] = true; upright.set(b, k); }      // (round all the way: its four outermost points, where it runs straight up or across)
    const out = new Map(), put = i => { const k = ((i % n) + n) % n; if (!out.has(k)) out.set(k, [...P[k], ...P[k], ...P[k]]); return out.get(k); };
    const bend = (i, j) => { const u = side(i), a = -turn(u, side(j)) * ln(i) / (ln(i) + ln(j)), c = Math.cos(a), s = Math.sin(a); return [u[0] * c - u[1] * s, u[0] * s + u[1] * c]; };      // (the way on at the end of a curve, from its last two steps)
    const mid = i => { const a = ln(i - 1), b = ln(i), u = side(i - 1), v = side(i), k = upright.get(i % n); if (k !== undefined) return k ? [Math.sign(u[0] + v[0]), 0] : [0, Math.sign(u[1] + v[1])]; return dir([0, 0], [u[0] * b + v[0] * a, u[1] * b + v[1] * a]); };
    const fit = (a, b, t1, t2, deep) => {
      const p0 = at(a), p3 = at(b), u = [0];
      for (let i = a; i < b; i++) u.push(u[u.length - 1] + ln(i));
      for (let i = 0; i < u.length; i++) u[i] /= u[b - a] || 1;
      let h1, h2, worst = 1e9, split;
      // a round or oval corner: its handles are known (they run to where the two sides would meet)
      const den = cr(t1[0], t1[1], t2[0], t2[1]), phi = Math.abs(turn(t1, t2));
      if (phi > 0.05 && phi < 2) {
        const dx = p3[0] - p0[0], dy = p3[1] - p0[1], k = 4 / 3 * Math.tan(phi / 4) / Math.tan(phi / 2), a1 = cr(dx, dy, t2[0], t2[1]) / den, a2 = cr(t1[0], t1[1], dx, dy) / den;
        if (a1 > 0 && a2 > 0) {
          h1 = a1 * k; h2 = a2 * k;
          const B = [p0, [p0[0] + t1[0] * h1, p0[1] + t1[1] * h1], [p3[0] - t2[0] * h2, p3[1] - t2[1] * h2], p3], C = Array.from({ length: 49 }, (q, i) => { const t = i / 48, s = 1 - t; return [0, 1].map(c => s * s * s * B[0][c] + 3 * s * s * t * B[1][c] + 3 * s * t * t * B[2][c] + t * t * t * B[3][c]); });
          worst = 0;
          for (let i = a + 1; i < b; i++) { const p = at(i); let d = 1e9; for (let j = 0; j < 48; j++) { const q = C[j], ex = C[j + 1][0] - q[0], ey = C[j + 1][1] - q[1], t = clamp(((p[0] - q[0]) * ex + (p[1] - q[1]) * ey) / (ex * ex + ey * ey || 1), 0, 1); d = Math.min(d, Math.hypot(p[0] - q[0] - t * ex, p[1] - q[1] - t * ey)); } worst = Math.max(worst, d); }
        }
      }
      for (let go = 0; go < 24 && worst > tol; go++) {
        let c00 = 0, c01 = 0, c11 = 0, q0 = 0, q1 = 0;
        for (let i = 0; i < u.length; i++) {
          const t = u[i], s = 1 - t, b1 = 3 * t * s * s, b2 = 3 * t * t * s, b3 = t * t * t + b2, b0 = 1 - b3, p = at(a + i), dx = p[0] - p0[0] * b0 - p3[0] * b3, dy = p[1] - p0[1] * b0 - p3[1] * b3;
          c00 += b1 * b1; c11 += b2 * b2; c01 -= b1 * b2 * (t1[0] * t2[0] + t1[1] * t2[1]); q0 += b1 * (dx * t1[0] + dy * t1[1]); q1 -= b2 * (dx * t2[0] + dy * t2[1]);
        }
        const det = c00 * c11 - c01 * c01, chord = dist(p0, p3);
        h1 = det > 1e-12 ? (q0 * c11 - q1 * c01) / det : chord / 3; h2 = det > 1e-12 ? (c00 * q1 - c01 * q0) / det : chord / 3;
        if (!(h1 > chord * 0.01 && h2 > chord * 0.01 && h1 < chord * 2 && h2 < chord * 2)) h1 = h2 = chord / 3;
        const B = [p0, [p0[0] + t1[0] * h1, p0[1] + t1[1] * h1], [p3[0] - t2[0] * h2, p3[1] - t2[1] * h2], p3];
        worst = 0; split = a + ((b - a) >> 1);
        for (let i = 1; i < u.length - 1; i++) {
          const t = u[i], s = 1 - t, p = at(a + i), q = k => s * s * s * B[0][k] + 3 * s * s * t * B[1][k] + 3 * s * t * t * B[2][k] + t * t * t * B[3][k], d = k => 3 * s * s * (B[1][k] - B[0][k]) + 6 * s * t * (B[2][k] - B[1][k]) + 3 * t * t * (B[3][k] - B[2][k]);
          const ex = q(0) - p[0], ey = q(1) - p[1], e = Math.hypot(ex, ey), vx = d(0), vy = d(1), vv = vx * vx + vy * vy;
          if (e > worst) { worst = e; split = a + i; }
          if (vv > 1e-18) u[i] = clamp(t - (ex * vx + ey * vy) / vv, 0, 1);
        }
      }
      if (worst > tol && b - a > 2 && deep < 9) { const t = mid(split); fit(a, split, t1, t, deep + 1); fit(split, b, t, t2, deep + 1); return; }
      const A = put(a), Z = put(b);
      A[4] = p0[0] + t1[0] * h1; A[5] = p0[1] + t1[1] * h1; Z[0] = p3[0] - t2[0] * h2; Z[1] = p3[1] - t2[1] * h2;
    };
    const first = stop.indexOf(true);
    for (let a = first; a < first + n;) {
      let b = a + 1;
      while (!stop[b % n]) b++;
      if (flat[a % n] || b - a < 2) { put(a); put(b); }
      else if (b - a === 2 && hard[a % n] && hard[b % n]) { put(a); put(a + 1); put(b); }      // (a blunt corner between two sharp ones)
      else fit(a, b, hard[a % n] ? bend(a, a + 1) : flat[(a + n - 1) % n] ? side(a - 1) : mid(a), hard[b % n] ? bend(b - 1, b - 2) : flat[b % n] ? side(b) : mid(b), 0);
      a = b;
    }
    return [...out.keys()].sort((a, b) => a - b).map(k => out.get(k));
  }
  // the dot: on the outline at the top-right corner; u points out from the centre through it
  function dot(b, s, cs) {
    s = clean(s); cs = cs || contours(b, s);
    const c = [b.cx, b.cy];
    let cv = null, bs = -1e9;
    for (const p of basePoly({ ...b, w: Math.max(b.w, 1e-9), h: Math.max(b.h, 1e-9) }, s)) if (p[2]) { const sc = (p[0] - b.cx) / Math.max(b.w, 1e-9) - (p[1] - b.cy) / Math.max(b.h, 1e-9); if (sc > bs) { bs = sc; cv = p; } }
    const a = angOf(cv, c), u = [Math.cos(a), Math.sin(a)], r = rayHit(cs.body, c, a);
    return { at: [b.cx + u[0] * r, b.cy + u[1] * r], u, r };
  }
  const tailOutside = (b, s, tip) => outside(contours(b, { ...clean(s), tail: null }).body, [b.cx, b.cy], tip);

  const PN = { 3: 'Triangle', 5: 'Pentagon', 6: 'Hexagon', 7: 'Heptagon', 8: 'Octagon' };
  function name(b, s) {
    s = clean(s);
    const sq = Math.abs(b.w - b.h) <= 0.005 * Math.max(b.w, b.h), pn = s.n === 4 ? (sq ? 'Square' : 'Rectangle') : (PN[s.n] || s.n + '-sided shape');
    let n, round = false;
    if (s.v <= -1.29) { n = sq ? 'Circle' : 'Oval'; round = true; }
    else if (s.v <= -0.99) { n = s.n === 4 ? (sq ? 'Circle' : 'Pill') : 'Soft ' + pn.toLowerCase(); round = true; }
    else if (s.v < -0.01) { n = 'Rounded ' + pn.toLowerCase(); round = true; }
    else if (s.v <= 0.01) n = pn;
    else if (s.n >= 10 && s.v < 0.3) n = 'Badge burst';
    else if (s.v >= 0.55) n = s.n === 4 ? 'Sparkle' : s.n + '-point sparkle';
    else n = s.n + '-point star';
    if (s.edge !== 'none' && s.ea > 0) n = (n === 'Circle' || n === 'Oval') ? { wave: 'Wavy circle', zigzag: 'Seal', scallop: 'Flower' }[s.edge] : { wave: 'Wavy ', zigzag: 'Zigzag ', scallop: 'Scalloped ' }[s.edge] + n.toLowerCase();
    if (s.notch > 0) n = (s.n === 4 && s.v <= 0.01) ? (round ? 'Rounded banner' : 'Banner') : 'Notched ' + n.toLowerCase();
    if (s.hole > 0) n = (n === 'Circle' || n === 'Oval') ? (s.hole >= 0.75 ? 'Thin ring' : s.hole <= 0.4 ? 'Thick ring' : 'Ring') : n + ' frame';
    if (s.tail) n = (round || s.n === 4) && !s.hole ? 'Speech bubble' : n + ' with a tail';
    return n;
  }
  // SVG path data of the contours (fill-rule evenodd)
  const fx = v => Math.round(v * 1000) / 1000;
  const svgPath = cs => [cs.outer, cs.inner].filter(Boolean).map(c => 'M' + c.map(p => fx(p[0]) + ' ' + fx(p[1])).join('L') + 'Z').join('');

  // ready-made starts: a name and the settings (the box and colour stay)
  const PRESETS = [
    ['Square', { n: 4, v: 0 }], ['Rounded', { n: 4, v: -0.25 }], ['Circle', { n: 4, v: -1.3 }], ['Triangle', { n: 3, v: -0.08 }],
    ['Hexagon', { n: 6, v: 0 }], ['Star', { n: 5, v: 0.38 }], ['Sparkle', { n: 4, v: 0.6 }], ['Burst', { n: 12, v: 0.2 }],
    ['Flower', { n: 4, v: -1.3, edge: 'scallop', ea: 0.55, ec: 8 }], ['Wavy', { n: 4, v: -1.3, edge: 'wave', ea: 0.35, ec: 10 }],
    ['Seal', { n: 4, v: -1.3, edge: 'zigzag', ea: 0.3, ec: 24 }], ['Wavy box', { n: 4, v: -0.2, edge: 'wave', ea: 0.3, ec: 16 }],
    ['Bubble', { n: 4, v: -0.5, tail: [-0.45, 1.5] }], ['Ring', { n: 4, v: -1.3, hole: 0.6 }], ['Frame', { n: 4, v: 0, hole: 0.75 }], ['Banner', { n: 4, v: 0, notch: 0.4 }],
  ];
  return { DEFAULT, PRESETS, EDGES, STOPS, V_NAMES, snap, clean, contours, handles, dot, tailOutside, name, svgPath, rayHit, angDiff };
}
const TGLiveShape = TGLiveShapeFactory();
if (typeof module !== 'undefined') module.exports = TGLiveShape;
