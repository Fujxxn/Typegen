/* Typegen: geometry nodes. Blender's Geometry Nodes that mean something on a flat drawing (curves, points, instances,
   2D shape operations), as brush nodes with plain names. Each hint ends with the Blender node it comes from.
   Not part of brushes.js on purpose: brushes.js is lock-hashed, so these nodes are plugged into every engine at run time
   instead (Locks' wire(): the live engine, frozen ones, forks, and the picture worker's copies). install(engine) only
   ADDS node types the engine does not have, so every existing brush and every locked look stays exactly as it was, and a
   graph that uses a geometry node draws the same on any engine. Nothing is baked: the nodes run again on every draw from
   the stroke as drawn (non-destructive); taking a node out gives the old drawing back.
   Data (the engine's own): a line is { pts: [[x, y]...], pr: [pressure...] }, a lone point also has dir: [ux, uy];
   a shape is { contours, blobs, caps, holes, rims }, a contour [['M', x, y], ['L', x, y] | ['Q'..] | ['C'..]...],
   clockwise = ink. Sizes are in stroke widths (w), as in the engine's own nodes. The engine runs a brush on one stroke at
   a time, so "all together" means all the lines that stroke has become (after Dash, Parallel, Points along...).
   Test: node --test _test/geonodes.test.js */
'use strict';
function TGGeoNodesFactory() {
  const num = (def, min, max, step) => ({ def, min, max, step });
  const opt = (def, options) => ({ def, options });
  const RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lens = pts => { const l = [0]; for (let i = 1; i < pts.length; i++) l.push(l[i - 1] + dist(pts[i], pts[i - 1])); return l; };
  const isLine = q => !!q && !!q.pts && q.pts.length >= 2;
  const copy = q => { const r = { ...q, pts: q.pts.map(c => c.slice()), pr: q.pr.slice() }; if (q.dir) r.dir = q.dir.slice(); return r; };
  const pt = (x, y, pr, ux, uy) => ({ pts: [[x, y]], pr: [pr], dir: [ux, uy] });
  const closed = (q, w) => isLine(q) && q.pts.length > 2 && dist(q.pts[0], q.pts[q.pts.length - 1]) < Math.max(1e-4, 0.05 * w);
  const blender = n => ' (Blender: ' + n + ')';
  function rng(seed) {                                   // mulberry32: the same seed, the same numbers
    let a = (Math.floor(Math.abs(seed) * 9973) ^ 0x9e3779b9) >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // a smooth 2D noise in [-1, 1], the same everywhere on the page (letters side by side wobble as one)
  function noise2(x, y, s) {
    const h = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = h(i, j) + (h(i + 1, j) - h(i, j)) * u, b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * u;
    return a + (b - a) * v;
  }
  const fbm = (x, y, s, oct) => { let t = 0, amp = 1, f = 1, n = 0; for (let o = 0; o < oct; o++) { t += noise2(x * f, y * f, s + o * 13) * amp; n += amp; amp *= 0.5; f *= 2; } return t / n; };

  // a line as n evenly spaced dots along its length (Blender's Resample: corners are not kept)
  function evenly(q, n) {
    n = Math.max(2, Math.round(n));
    const L = lens(q.pts), total = L[L.length - 1], pts = [], pr = [];
    if (!(total > 1e-9)) return { pts: [q.pts[0].slice(), q.pts[q.pts.length - 1].slice()], pr: [q.pr[0], q.pr[q.pr.length - 1]] };
    let i = 1;
    for (let k = 0; k < n; k++) {
      const d = total * k / (n - 1);
      while (i < L.length - 1 && L[i] < d) i++;
      const t = L[i] > L[i - 1] ? clamp((d - L[i - 1]) / (L[i] - L[i - 1]), 0, 1) : 0, a = q.pts[i - 1], b = q.pts[i];
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      pr.push(q.pr[i - 1] + (q.pr[i] - q.pr[i - 1]) * t);
    }
    return { pts, pr };
  }
  const bySpacing = (q, gap) => evenly(q, Math.min(4000, Math.ceil(lens(q.pts).pop() / Math.max(gap, 1e-4)) + 1));
  function box(list) {                                   // [cx, cy, x0, y0, x1, y1] of some points
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of list) { x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]); }
    return [(x0 + x1) / 2, (y0 + y1) / 2, x0, y0, x1, y1];
  }
  // move / turn / grow a line about a point (a lone point's direction turns with it); kx, ky -1 = mirrored
  function moved(q, o, dx, dy, ang, k, kx = 1, ky = 1) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const f = ([x, y]) => { const px = (x - o[0]) * k * kx, py = (y - o[1]) * k * ky; return [o[0] + px * c - py * s + dx, o[1] + px * s + py * c + dy]; };
    const r = { ...q, pts: q.pts.map(f), pr: q.pr.slice() };
    if (q.dir) { const ux = q.dir[0] * kx, uy = q.dir[1] * ky; r.dir = [ux * c - uy * s, ux * s + uy * c]; }
    return r;
  }
  function hull(P) {                                     // convex hull (monotone chain), an open ring
    const p = P.map(c => c.slice()).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const c of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], c) <= 0) lo.pop(); lo.push(c); }
    for (let i = p.length - 1; i >= 0; i--) { const c = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], c) <= 0) up.pop(); up.push(c); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  const ring = (P, pr) => ({ pts: P.map(c => c.slice()).concat([P[0].slice()]), pr: P.map(() => pr).concat([pr]) });
  const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const area = P => { let a = 0; for (let i = 0, n = P.length; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  // a polygon as an engine contour: clockwise adds ink; hole = true makes it anticlockwise, so it opens a hole in its
  // own piece (non-zero fill) without cutting other strokes
  const contour = (P, hole) => { if ((area(P) < 0) !== !!hole) P = P.slice().reverse(); return P.map((c, k) => [k ? 'L' : 'M', c[0], c[1]]); };
  function flat(c) {                                     // an engine contour as a polygon (curves cut into short pieces)
    const out = [];
    let cur = [0, 0];
    for (const s of c) {
      if (s[0] === 'M' || s[0] === 'L') { cur = [s[1], s[2]]; out.push(cur); }
      else if (s[0] === 'Q') { for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push([u * u * cur[0] + 2 * u * t * s[1] + t * t * s[3], u * u * cur[1] + 2 * u * t * s[2] + t * t * s[4]]); } cur = [s[3], s[4]]; }
      else if (s[0] === 'C') { for (let k = 1; k <= 10; k++) { const t = k / 10, u = 1 - t; out.push([u * u * u * cur[0] + 3 * u * u * t * s[1] + 3 * u * t * t * s[3] + t * t * t * s[5], u * u * u * cur[1] + 3 * u * u * t * s[2] + 3 * u * t * t * s[4] + t * t * t * s[6]]); } cur = [s[5], s[6]]; }
    }
    if (out.length > 1 && dist(out[0], out[out.length - 1]) < 1e-9) out.pop();
    return out;
  }
  function loopEven(P, gap, most) {                      // a closed polygon re-spaced evenly (at most `most` corners)
    const q = evenly({ pts: P.concat([P[0]]), pr: P.map(() => 1).concat([1]) }, clamp(Math.ceil(lens(P.concat([P[0]])).pop() / Math.max(gap, 1e-4)), 3, most) + 1);
    q.pts.pop();
    return q.pts;
  }
  // shape effects work on the ink that is already contours; metaball / melt ink (blobs, caps) and rims pass through
  const shapeFx = f => (s, p, w, seed) => {
    // a hole: an anticlockwise piece lying inside a clockwise one (a lone anticlockwise piece is still ink)
    const polys = s.contours.map(c => ({ P: flat(c) })).filter(o => o.P.length >= 3);
    for (const o of polys) o.a = area(o.P);
    for (const o of polys) o.hole = o.a < 0 && polys.some(u => u.a > 0 && u.a > -o.a && inside(u.P, o.P[0][0], o.P[0][1]));
    const r = f(polys, p, w, seed);
    return { contours: r, blobs: s.blobs || [], caps: s.caps || [], holes: s.holes || [], rims: s.rims || [] };
  };
  const eachLine = f => (paths, p, w, seed) => paths.flatMap((q, i) => isLine(q) ? f(q, p, w, seed, i) : [q]);

  // ----- shapes put on points (Blender: Instance on Points with a curve primitive) -----
  // A lone point gets one shape; a line gets one every `spacing` stroke widths. Size follows pen pressure; each shape is
  // a closed line, so any "Draw the line" node draws it (Round line, Sharp line, Fill inside...).
  function onPoints(make) {
    return (paths, p, w) => {
      const out = [];
      const put = (x, y, pr, ux, uy) => {
        const r = Math.max(0.004, w / 2 * p.size * pr), a = p.turn === 'upright' ? 0 : Math.atan2(uy, ux), c = Math.cos(a), s = Math.sin(a);
        for (const P of make(r, p)) out.push({ pts: P.map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]), pr: P.map(() => pr) });
      };
      for (const q of paths) {
        if (!isLine(q)) { const d = q.dir || [1, 0]; put(q.pts[0][0], q.pts[0][1], q.pr[0], d[0], d[1]); continue; }
        const e = bySpacing(q, Math.max(0.05, p.spacing * w));
        e.pts.forEach((c, i) => { const a = e.pts[Math.max(0, i - 1)], b = e.pts[Math.min(e.pts.length - 1, i + 1)], l = dist(a, b) || 1; put(c[0], c[1], e.pr[i], (b[0] - a[0]) / l, (b[1] - a[1]) / l); });
      }
      return out;
    };
  }
  const closeRing = P => P.concat([P[0].slice()]);
  const ON = { size: num(1.5, 0.1, 10, 0.05), spacing: num(4, 0.5, 30, 0.1), turn: opt('with line', ['with line', 'upright']) };

  const DEFS = {
    /* ----- Bend & tidy: line in, line out ----- */
    geoEven: {
      name: 'Even spacing', in: 'path', out: 'path', hint: 'Spread the dots of the line out evenly, by a gap or by a number' + blender('Resample Curve'),
      params: { by: opt('gap', ['gap', 'number']), gap: num(0.5, 0.05, 4, 0.05), number: num(12, 2, 200, 1) },
      fn: eachLine((q, p, w) => [p.by === 'number' ? evenly(q, p.number) : bySpacing(q, Math.max(0.01, p.gap * w))]),
    },
    geoMore: {
      name: 'More points', in: 'path', out: 'path', hint: 'Extra dots between the dots the line already has; its shape stays the same' + blender('Subdivide Curve'),
      params: { cuts: num(1, 1, 8, 1) },
      fn: eachLine((q, p) => {
        const pts = [q.pts[0].slice()], pr = [q.pr[0]];
        for (let i = 1; i < q.pts.length; i++) for (let k = 1; k <= p.cuts + 1; k++) {
          const t = k / (p.cuts + 1), a = q.pts[i - 1], b = q.pts[i];
          pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); pr.push(q.pr[i - 1] + (q.pr[i] - q.pr[i - 1]) * t);
        }
        return [{ pts, pr }];
      }),
    },
    geoRound: {
      name: 'Round corners', in: 'path', out: 'path', hint: 'Sharp corners become smooth round bends. Works best after Simplify' + blender('Fillet Curve'),
      params: { radius: num(1, 0.05, 8, 0.05), bend: num(20, 0, 170, 5), steps: num(6, 1, 16, 1) },
      fn: eachLine((q, p, w) => {
        const cyc = closed(q, w), P = cyc ? q.pts.slice(0, -1) : q.pts, R = cyc ? q.pr.slice(0, -1) : q.pr, m = P.length;
        if (m < 3) return [q];
        const pts = [], pr = [];
        for (let i = 0; i < m; i++) {
          const a = P[(i - 1 + m) % m], c = P[i], b = P[(i + 1) % m], la = dist(a, c), lb = dist(b, c);
          if ((!cyc && (i === 0 || i === m - 1)) || !la || !lb) { pts.push(c.slice()); pr.push(R[i]); continue; }
          const ua = [(a[0] - c[0]) / la, (a[1] - c[1]) / la], ub = [(b[0] - c[0]) / lb, (b[1] - c[1]) / lb];
          const th = Math.acos(clamp(ua[0] * ub[0] + ua[1] * ub[1], -1, 1));   // the angle inside the corner
          if (Math.PI - th < p.bend * RAD || th < 1e-3) { pts.push(c.slice()); pr.push(R[i]); continue; }
          const t = Math.min(p.radius * w / Math.tan(th / 2), la / 2, lb / 2);
          const s0 = [c[0] + ua[0] * t, c[1] + ua[1] * t], s1 = [c[0] + ub[0] * t, c[1] + ub[1] * t];
          for (let k = 0; k <= p.steps; k++) {              // a round bend from s0 to s1, the corner as its handle
            const u = k / p.steps, v = 1 - u;
            pts.push([v * v * s0[0] + 2 * v * u * c[0] + u * u * s1[0], v * v * s0[1] + 2 * v * u * c[1] + u * u * s1[1]]); pr.push(R[i]);
          }
        }
        if (cyc) { pts.push(pts[0].slice()); pr.push(pr[0]); }
        return [{ pts, pr }];
      }),
    },
    geoFlip: {
      name: 'Flip direction', in: 'path', out: 'path', hint: 'The line runs the other way: its start becomes its end, so tapers and tips swap ends' + blender('Reverse Curve'),
      params: {},
      fn: eachLine(q => [{ pts: q.pts.map(c => c.slice()).reverse(), pr: q.pr.slice().reverse() }]),
    },
    geoClose: {
      name: 'Close the loop', in: 'path', out: 'path', hint: 'Join the end of the line back to its start' + blender('Set Spline Cyclic'),
      params: {},
      fn: eachLine((q, p, w) => [closed(q, w) ? copy(q) : { pts: q.pts.map(c => c.slice()).concat([q.pts[0].slice()]), pr: q.pr.concat([q.pr[0]]) }]),
    },
    geoMove: {
      name: 'Move, turn, grow', in: 'path', out: 'path', hint: 'Slide, spin or resize the lines, around each line\'s middle or all together' + blender('Transform Geometry'),
      params: { x: num(0, -20, 20, 0.05), y: num(0, -20, 20, 0.05), turn: num(0, -180, 180, 1), size: num(1, 0.05, 5, 0.05), around: opt('each line', ['each line', 'all together']) },
      fn: (paths, p, w) => {
        const all = box(paths.flatMap(q => q.pts));
        return paths.map(q => moved(q, p.around === 'all together' ? all : box(q.pts), p.x * w, p.y * w, p.turn * RAD, p.size));
      },
    },
    geoMirror: {
      name: 'Mirror copy', in: 'path', out: 'path', hint: 'Add a flipped copy, like a reflection in a mirror' + blender('Transform Geometry, scale -1'),
      params: { flip: opt('left-right', ['left-right', 'up-down', 'both']), gap: num(0, -20, 20, 0.05), keep: opt('both', ['both', 'only the copy']), around: opt('all together', ['all together', 'each line']) },
      fn: (paths, p, w) => {
        const all = box(paths.flatMap(q => q.pts)), kx = p.flip === 'up-down' ? 1 : -1, ky = p.flip === 'left-right' ? 1 : -1;
        const copies = paths.map(q => {
          const b = p.around === 'each line' ? box(q.pts) : all;
          const o = [kx < 0 ? b[4] + p.gap * w / 2 : b[0], ky < 0 ? b[5] + p.gap * w / 2 : b[1]];   // the mirror sits on the right / bottom edge
          return moved(q, o, 0, 0, 0, 1, kx, ky);
        });
        return p.keep === 'both' ? paths.concat(copies) : copies;
      },
    },
    geoCopies: {
      name: 'Copies', in: 'path', out: 'path', hint: 'A row of copies, each one shifted, turned and resized a bit more than the one before' + blender('Duplicate Elements + Transform'),
      params: { count: num(3, 1, 30, 1), x: num(1, -20, 20, 0.05), y: num(0, -20, 20, 0.05), turn: num(0, -90, 90, 1), size: num(1, 0.5, 1.5, 0.01), thin: num(1, 0.3, 1.5, 0.01) },
      fn: (paths, p, w) => {
        const out = paths.slice(), o = box(paths.flatMap(q => q.pts));
        for (let k = 1; k <= p.count; k++) for (const q of paths) {
          const r = moved(q, o, p.x * w * k, p.y * w * k, p.turn * RAD * k, Math.pow(p.size, k));
          r.pr = r.pr.map(v => v * Math.pow(p.thin, k));
          out.push(r);
        }
        return out;
      },
    },
    geoNoise: {
      name: 'Noise wobble', in: 'path', out: 'path', hint: 'Push the line around with soft cloudy noise; lines lying close together bend the same way' + blender('Set Position + Noise Texture'),
      params: { strength: num(0.6, 0, 6, 0.05), size: num(3, 0.2, 20, 0.1), detail: num(2, 1, 6, 1), pattern: num(0, 0, 99, 1) },
      fn: (paths, p, w) => paths.map(q0 => {
        const q = isLine(q0) ? bySpacing(q0, Math.max(0.02, Math.min(p.size, 1) * w * 0.25)) : copy(q0), k = 1 / Math.max(0.01, p.size * w), A = p.strength * w;
        const r = { ...q, pts: q.pts.map(([x, y]) => [x + A * fbm(x * k, y * k, p.pattern, p.detail), y + A * fbm(x * k + 41.3, y * k - 17.9, p.pattern, p.detail)]) };
        if (q0.dir) r.dir = q0.dir.slice();
        return r;
      }),
    },
    geoBlur: {
      name: 'Soften bends', in: 'path', out: 'path', hint: 'Every dot moves a little toward its neighbours, again and again, so kinks melt away; the ends stay put' + blender('Blur Attribute'),
      params: { times: num(4, 1, 40, 1) },
      fn: eachLine((q, p, w) => {
        const cyc = closed(q, w), n = q.pts.length, m = cyc ? n - 1 : n;
        let P = q.pts.slice(0, m).map(c => c.slice());
        for (let k = 0; k < p.times; k++) P = P.map((c, i) => {
          if (!cyc && (i === 0 || i === m - 1)) return c;
          const a = P[(i - 1 + m) % m], b = P[(i + 1) % m];
          return [(a[0] + 2 * c[0] + b[0]) / 4, (a[1] + 2 * c[1] + b[1]) / 4];
        });
        if (cyc) P.push(P[0].slice());
        return [{ pts: P, pr: q.pr.slice() }];
      }),
    },
    geoThick: {
      name: 'Thick to thin', in: 'path', out: 'path', hint: 'Set how thick the line is at its start, middle and end' + blender('Set Curve Radius + Spline Parameter'),
      params: { start: num(1, 0, 3, 0.05), middle: num(1, 0, 3, 0.05), end: num(0.2, 0, 3, 0.05) },
      fn: eachLine((q, p) => {
        const L = lens(q.pts), T = L[L.length - 1] || 1;
        // a smooth curve through the three values (start at 0, middle at 1/2, end at 1), times the pen's own pressure
        const at = t => Math.max(0, p.start * (1 - t) * (1 - 2 * t) + 4 * p.middle * t * (1 - t) + p.end * t * (2 * t - 1));
        return [{ pts: q.pts.map(c => c.slice()), pr: q.pr.map((v, i) => v * at(L[i] / T)) }];
      }),
    },
    geoGlue: {
      name: 'Glue close points', in: 'path', out: 'path', hint: 'Dots closer than the gap become one dot, and line ends that nearly touch are stuck together' + blender('Merge by Distance'),
      params: { gap: num(0.3, 0, 4, 0.05) },
      fn: (paths, p, w) => {
        const g = p.gap * w;
        const out = paths.map(q => {
          if (!isLine(q)) return copy(q);
          const pts = [q.pts[0].slice()], pr = [q.pr[0]], n = q.pts.length;
          for (let i = 1; i < n - 1; i++) if (dist(q.pts[i], pts[pts.length - 1]) >= g) { pts.push(q.pts[i].slice()); pr.push(q.pr[i]); }
          pts.push(q.pts[n - 1].slice()); pr.push(q.pr[n - 1]);
          return { pts, pr };
        });
        const ends = [];
        for (const q of out) if (isLine(q)) ends.push(q.pts[0], q.pts[q.pts.length - 1]);
        const done = new Set();
        for (const a of ends) {
          if (done.has(a)) continue;
          const group = ends.filter(b => !done.has(b) && dist(a, b) < g);
          if (group.length < 2) continue;
          const c = [group.reduce((s, b) => s + b[0], 0) / group.length, group.reduce((s, b) => s + b[1], 0) / group.length];
          for (const b of group) { b[0] = c[0]; b[1] = c[1]; done.add(b); }
        }
        return out;
      },
    },
    geoBetween: {
      name: 'In-between lines', in: 'path', out: 'path', hint: 'New lines that slowly turn one line into the next. Feed it two or more lines (e.g. the stroke and a Parallel copy)' + blender('Interpolate Curves'),
      params: { count: num(3, 1, 20, 1) },
      fn: (paths, p) => {
        const L = paths.filter(isLine), out = paths.slice();
        for (let i = 0; i + 1 < L.length; i++) {
          const n = Math.max(L[i].pts.length, L[i + 1].pts.length, 16), a = evenly(L[i], n), b = evenly(L[i + 1], n);
          for (let k = 1; k <= p.count; k++) {
            const t = k / (p.count + 1);
            out.push({ pts: a.pts.map((c, j) => [c[0] + (b.pts[j][0] - c[0]) * t, c[1] + (b.pts[j][1] - c[1]) * t]), pr: a.pr.map((v, j) => v + (b.pr[j] - v) * t) });
          }
        }
        return out;
      },
    },
    geoStraight: {
      name: 'Straight line', in: 'path', out: 'path', hint: 'Swap the line for a ruler-straight one from its start to its end' + blender('Curve Line'),
      params: {},
      fn: eachLine(q => {
        const e = evenly(q, Math.max(2, q.pts.length)), a = q.pts[0], b = q.pts[q.pts.length - 1], n = e.pts.length;
        return [{ pts: e.pts.map((c, i) => [a[0] + (b[0] - a[0]) * i / (n - 1), a[1] + (b[1] - a[1]) * i / (n - 1)]), pr: e.pr }];
      }),
    },
    geoCurve: {
      name: 'Simple curve', in: 'path', out: 'path', hint: 'Swap the line for one clean bend through its start, its middle and its end' + blender('Quadratic Bézier'),
      params: { bend: num(1, -2, 3, 0.05) },
      fn: eachLine((q, p) => {
        const n = Math.max(24, q.pts.length), e = evenly(q, n), a = q.pts[0], b = q.pts[q.pts.length - 1], m = evenly(q, 3).pts[1];
        const o = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], mid = [o[0] + (m[0] - o[0]) * p.bend, o[1] + (m[1] - o[1]) * p.bend];
        const c = [2 * mid[0] - o[0], 2 * mid[1] - o[1]], pts = [];       // the handle that puts the curve's middle on `mid`
        for (let k = 0; k < n; k++) { const t = k / (n - 1), u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); }
        return [{ pts, pr: e.pr }];
      }),
    },
    geoHull: {
      name: 'Rubber band', in: 'path', out: 'path', hint: 'A loop pulled tight round the outside of the line, like a rubber band' + blender('Convex Hull'),
      params: { around: opt('each line', ['each line', 'all together']) },
      fn: (paths, p) => {
        const one = list => { const P = hull(list.flatMap(q => q.pts)); return P.length >= 3 ? [ring(P, list.reduce((s, q) => s + q.pr.reduce((a, b) => a + b, 0) / q.pr.length, 0) / list.length)] : list; };
        return p.around === 'all together' ? (paths.length ? one(paths) : []) : paths.flatMap(q => one([q]));
      },
    },
    geoBox: {
      name: 'Box around', in: 'path', out: 'path', hint: 'The smallest upright box the line fits in' + blender('Bounding Box'),
      params: { margin: num(0, 0, 6, 0.05), around: opt('each line', ['each line', 'all together']) },
      fn: (paths, p, w) => {
        const one = list => {
          const b = box(list.flatMap(q => q.pts)), m = p.margin * w;
          return [ring([[b[2] - m, b[3] - m], [b[4] + m, b[3] - m], [b[4] + m, b[5] + m], [b[2] - m, b[5] + m]], 1)];
        };
        return p.around === 'all together' ? (paths.length ? one(paths) : []) : paths.flatMap(q => one([q]));
      },
    },
    geoRemove: {
      name: 'Remove some', in: 'path', out: 'path', hint: 'Take away some lines or dots by chance, or the short little lines' + blender('Delete Geometry'),
      params: { what: opt('lines', ['lines', 'dots', 'short lines']), chance: num(0.3, 0, 1, 0.05), shorter: num(2, 0, 30, 0.1) },
      fn: (paths, p, w, seed) => {
        const R = rng(seed + 7);
        if (p.what === 'short lines') return paths.filter(q => !isLine(q) || lens(q.pts).pop() >= p.shorter * w);
        if (p.what === 'lines') return paths.filter(() => R() >= p.chance);
        const out = [];                                   // dots taken out of a line leave the line in pieces
        for (const q of paths) {
          let cur = null;
          q.pts.forEach((c, i) => {
            if (R() < p.chance) { cur = null; return; }
            if (!cur) out.push(cur = { pts: [], pr: [] });
            cur.pts.push(c.slice()); cur.pr.push(q.pr[i]);
            if (q.dir && q.pts.length === 1) cur.dir = q.dir.slice();
          });
        }
        return out;
      },
    },

    /* ----- Make points: line in, points out ----- */
    geoDots: {
      name: 'Dots by number', in: 'path', out: 'path', hint: 'Put a set number of dots on each line, evenly spread' + blender('Curve to Points'),
      params: { number: num(8, 1, 200, 1) },
      fn: eachLine((q, p) => {
        const n = Math.round(p.number), e = evenly(q, Math.max(2, n)), out = [];
        const take = n === 1 ? [evenly(q, 3).pts[1]] : e.pts;
        take.forEach((c, i) => {
          const j = n === 1 ? 1 : i, src = n === 1 ? evenly(q, 3) : e, a = src.pts[Math.max(0, j - 1)], b = src.pts[Math.min(src.pts.length - 1, j + 1)], l = dist(a, b) || 1;
          out.push(pt(c[0], c[1], src.pr[j], (b[0] - a[0]) / l, (b[1] - a[1]) / l));
        });
        return out;
      }),
    },
    geoSprinkle: {
      name: 'Sprinkle inside', in: 'path', out: 'path', hint: 'Scatter dots inside the shape the line goes round, never too close to each other' + blender('Distribute Points on Faces, Poisson Disk'),
      params: { gap: num(1, 0.2, 8, 0.05), most: num(80, 1, 600, 1), inside: opt('the line', ['the line', 'rubber band']) },
      fn: (paths, p, w, seed) => {
        const R = rng(seed + 3), out = [], g = Math.max(0.01, p.gap * w);
        for (const q of paths) {
          if (!isLine(q)) continue;
          const P = p.inside === 'rubber band' ? hull(q.pts) : q.pts;
          if (P.length < 3) continue;
          const b = box(P), cells = new Map(), key = (x, y) => Math.floor(x / g) + ',' + Math.floor(y / g), kept = [];
          const free = (x, y) => { const i = Math.floor(x / g), j = Math.floor(y / g); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const c of cells.get((i + di) + ',' + (j + dj)) || []) if (dist(c, [x, y]) < g) return false; return true; };
          for (let t = 0; t < p.most * 40 && kept.length < p.most; t++) {
            const x = b[2] + R() * (b[4] - b[2]), y = b[3] + R() * (b[5] - b[3]);
            if (!inside(P, x, y) || !free(x, y)) continue;
            const c = [x, y], k = key(x, y);
            kept.push(c);
            if (!cells.has(k)) cells.set(k, []);
            cells.get(k).push(c);
          }
          for (const c of kept) { const a = R() * Math.PI * 2; out.push(pt(c[0], c[1], 1, Math.cos(a), Math.sin(a))); }
        }
        return out;
      },
    },
    geoGrid: {
      name: 'Grid of dots', in: 'path', out: 'path', hint: 'Dots in neat rows and columns inside the shape the line goes round' + blender('Grid + Mesh to Points'),
      params: { gap: num(1, 0.2, 8, 0.05), turn: num(0, 0, 90, 1), keep: opt('inside', ['inside', 'whole box']) },
      fn: (paths, p, w) => {
        const out = [], g = Math.max(0.02, p.gap * w), a = p.turn * RAD, c = Math.cos(a), s = Math.sin(a);
        for (const q of paths) {
          if (!isLine(q) || q.pts.length < 3) continue;
          const b = box(q.pts), r = Math.hypot(b[4] - b[2], b[5] - b[3]) / 2, n = Math.min(120, Math.ceil(r / g));
          for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
            const x = b[0] + i * g * c - j * g * s, y = b[1] + i * g * s + j * g * c;
            if (x < b[2] || x > b[4] || y < b[3] || y > b[5]) continue;
            if (p.keep === 'inside' && !inside(q.pts, x, y)) continue;
            out.push(pt(x, y, 1, c, s));
          }
        }
        return out;
      },
    },
    geoConnect: {
      name: 'Connect the dots', in: 'path', out: 'path', hint: 'Join loose dots into one line: to the nearest dot each time, in the order they were made, or left to right' + blender('Points to Curves'),
      params: { order: opt('nearest', ['nearest', 'as made', 'left to right']), loop: opt('open', ['open', 'closed']) },
      fn: (paths, p) => {
        const dots = paths.filter(q => !isLine(q)), lines = paths.filter(isLine);
        if (dots.length < 2) return paths;
        let list = dots.map(q => ({ c: q.pts[0], pr: q.pr[0] }));
        if (p.order === 'left to right') list.sort((a, b) => a.c[0] - b.c[0] || a.c[1] - b.c[1]);
        else if (p.order === 'nearest') {
          const left = list.slice(1), path = [list[0]];
          while (left.length) {
            const last = path[path.length - 1].c;
            let bi = 0;
            for (let i = 1; i < left.length; i++) if (dist(left[i].c, last) < dist(left[bi].c, last)) bi = i;
            path.push(left.splice(bi, 1)[0]);
          }
          list = path;
        }
        if (p.loop === 'closed') list.push(list[0]);
        return lines.concat([{ pts: list.map(o => o.c.slice()), pr: list.map(o => o.pr) }]);
      },
    },

    /* ----- Shapes on points: a shape on every dot (a closed line, drawn by any "Draw the line" node) ----- */
    geoCircle: {
      name: 'Circle on dots', in: 'path', out: 'path', hint: 'A ring on every dot; few sides make a triangle, square, hexagon...' + blender('Curve Circle, Instance on Points'),
      params: { ...ON, sides: num(32, 3, 64, 1) },
      fn: onPoints((r, p) => { const n = Math.round(p.sides), P = []; for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + k / n * Math.PI * 2; P.push([Math.cos(a) * r, Math.sin(a) * r]); } return [closeRing(P)]; }),
    },
    geoStar: {
      name: 'Star on dots', in: 'path', out: 'path', hint: 'A star on every dot' + blender('Star, Instance on Points'),
      params: { ...ON, points: num(5, 3, 24, 1), inner: num(0.45, 0.05, 1, 0.01), twist: num(0, -45, 45, 1) },
      fn: onPoints((r, p) => {
        const n = Math.round(p.points), P = [];
        for (let k = 0; k < 2 * n; k++) { const a = -Math.PI / 2 + k / (2 * n) * Math.PI * 2 + (k % 2 ? p.twist * RAD : 0), rr = k % 2 ? r * p.inner : r; P.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
        return [closeRing(P)];
      }),
    },
    geoSpiral: {
      name: 'Spiral on dots', in: 'path', out: 'path', hint: 'A curl like a snail shell on every dot' + blender('Curve Spiral, Instance on Points'),
      params: { ...ON, turns: num(3, 0.5, 10, 0.5), inner: num(0.1, 0, 1, 0.05), way: opt('clockwise', ['clockwise', 'anticlockwise']) },
      fn: onPoints((r, p) => {
        const n = Math.max(12, Math.round(p.turns * 32)), sg = p.way === 'clockwise' ? 1 : -1, P = [];
        for (let k = 0; k <= n; k++) { const t = k / n, a = sg * t * p.turns * Math.PI * 2, rr = r * (p.inner + (1 - p.inner) * t); P.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
        return [P];
      }),
    },
    geoArc: {
      name: 'Arc on dots', in: 'path', out: 'path', hint: 'A piece of a circle on every dot, open like a smile' + blender('Arc, Instance on Points'),
      params: { ...ON, sweep: num(180, 10, 350, 5) },
      fn: onPoints((r, p) => {
        const n = Math.max(6, Math.round(p.sweep / 8)), s = p.sweep * RAD, P = [];
        for (let k = 0; k <= n; k++) { const a = Math.PI / 2 - s / 2 + s * k / n; P.push([Math.cos(a) * r, Math.sin(a) * r]); }
        return [P];
      }),
    },
    geoQuad: {
      name: 'Four sides on dots', in: 'path', out: 'path', hint: 'A box, a slanted box, a trapezoid or a kite on every dot' + blender('Quadrilateral, Instance on Points'),
      params: { ...ON, kind: opt('box', ['box', 'slanted', 'trapezoid', 'kite']), wide: num(1.6, 0.1, 6, 0.05), tall: num(1, 0.1, 6, 0.05) },
      fn: onPoints((r, p) => {
        const W = r * p.wide, H = r * p.tall;
        const P = p.kind === 'slanted' ? [[-W + H * 0.6, -H], [W + H * 0.6, -H], [W - H * 0.6, H], [-W - H * 0.6, H]]
          : p.kind === 'trapezoid' ? [[-W * 0.55, -H], [W * 0.55, -H], [W, H], [-W, H]]
          : p.kind === 'kite' ? [[0, -H * 1.4], [W * 0.7, -H * 0.2], [0, H], [-W * 0.7, -H * 0.2]]
          : [[-W, -H], [W, -H], [W, H], [-W, H]];
        return [closeRing(P)];
      }),
    },

    /* ----- Draw the line: line in, shape out ----- */
    geoFill: {
      name: 'Fill inside', in: 'path', out: 'shape', hint: 'Paint the inside of the shape each line goes round (an open line is closed with a straight edge)' + blender('Fill Curve'),
      params: { holes: opt('loops inside loops', ['loops inside loops', 'all solid']) },
      fn: (paths, p) => {
        const polys = paths.filter(q => isLine(q) && q.pts.length >= 3).map(q => { const P = q.pts.map(c => c.slice()); if (dist(P[0], P[P.length - 1]) < 1e-9) P.pop(); return P; }).filter(P => P.length >= 3 && Math.abs(area(P)) > 1e-9);
        const contours = polys.map(P => {
          const depth = p.holes === 'all solid' ? 0 : polys.filter(Q => Q !== P && Math.abs(area(Q)) > Math.abs(area(P)) && inside(Q, P[0][0], P[0][1])).length;
          return contour(P, depth % 2 === 1);
        });
        return { contours, blobs: [] };
      },
    },

    /* ----- Shape effects: shape in, shape out ----- */
    geoSofter: {
      name: 'Softer shape', in: 'shape', out: 'shape', hint: 'Cut every corner off again and again until the shape is soft and round' + blender('Subdivision Surface'),
      params: { times: num(2, 1, 5, 1) },
      fn: shapeFx((polys, p) => polys.map(({ P, hole }) => {
        let Q = P.length > 400 ? loopEven(P, lens(P.concat([P[0]])).pop() / 400, 400) : P;
        for (let k = 0; k < p.times && Q.length < 4000; k++) {      // Chaikin: each edge keeps its middle half
          const R = [];
          for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; R.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]); }
          Q = R;
        }
        return contour(Q, hole);
      })),
    },
    geoShapeMove: {
      name: 'Move shape', in: 'shape', out: 'shape', hint: 'Slide, spin or resize the drawn ink, around each piece\'s middle or all together' + blender('Transform Geometry'),
      params: { x: num(0, -20, 20, 0.05), y: num(0, -20, 20, 0.05), turn: num(0, -180, 180, 1), size: num(1, 0.05, 5, 0.05), around: opt('all together', ['all together', 'each piece']) },
      fn: shapeFx((polys, p, w) => {
        const all = box(polys.flatMap(o => o.P));
        return polys.map(({ P, hole }) => contour(moved({ pts: P, pr: [] }, p.around === 'each piece' ? box(P) : all, p.x * w, p.y * w, p.turn * RAD, p.size).pts, hole));
      }),
    },
    geoShrink: {
      name: 'Shrink each piece', in: 'shape', out: 'shape', hint: 'Every separate bit of ink gets smaller (or bigger) around its own middle' + blender('Scale Elements'),
      params: { size: num(0.8, 0.05, 2, 0.01) },
      fn: shapeFx((polys, p) => polys.map(({ P, hole }) => contour(moved({ pts: P, pr: [] }, box(P), 0, 0, 0, p.size).pts, hole))),
    },
    geoShapeNoise: {
      name: 'Wobbly edge', in: 'shape', out: 'shape', hint: 'Push the edge of the ink in and out with soft cloudy noise' + blender('Set Position + Noise Texture'),
      params: { strength: num(0.3, 0, 4, 0.05), size: num(1.5, 0.2, 20, 0.1), detail: num(2, 1, 6, 1), pattern: num(0, 0, 99, 1) },
      fn: shapeFx((polys, p, w) => {
        const k = 1 / Math.max(0.01, p.size * w), A = p.strength * w;
        return polys.map(({ P, hole }) => contour(loopEven(P, Math.max(0.01, Math.min(p.size, 1) * w * 0.2), 3000).map(([x, y]) => [x + A * fbm(x * k, y * k, p.pattern, p.detail), y + A * fbm(x * k + 41.3, y * k - 17.9, p.pattern, p.detail)]), hole));
      }),
    },
    geoShapeHull: {
      name: 'Rubber band shape', in: 'shape', out: 'shape', hint: 'Fill a loop pulled tight round the outside of the ink: no dents, no holes' + blender('Convex Hull'),
      params: { around: opt('all together', ['all together', 'each piece']) },
      fn: shapeFx((polys, p) => {
        const solid = polys.filter(o => !o.hole);
        if (p.around === 'each piece') return solid.map(o => contour(hull(o.P)));
        const P = hull(solid.flatMap(o => o.P));
        return P.length >= 3 ? [contour(P)] : [];
      }),
    },
    geoBlock: {
      name: 'Block shadow', in: 'shape', out: 'shape', hint: 'Pull the ink out sideways into a solid block, like 3D letters seen from an angle' + blender('Extrude Mesh'),
      params: { depth: num(1.5, 0, 12, 0.05), angle: num(45, 0, 360, 5) },
      fn: shapeFx((polys, p, w) => {
        const dx = Math.cos(p.angle * RAD) * p.depth * w, dy = Math.sin(p.angle * RAD) * p.depth * w, out = [];
        for (const { P, hole } of polys) {
          if (hole) { out.push(contour(P, true)); continue; }
          out.push(contour(P), contour(P.map(c => [c[0] + dx, c[1] + dy])));
          // the sides: every edge swept along the push (the polygon, its copy and these quads are exactly the swept shape)
          for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if (dist(a, b) > 1e-9) out.push(contour([a, b, [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy]])); }
        }
        return out;
      }),
    },
    geoTriangles: {
      name: 'Triangles', in: 'shape', out: 'shape', hint: 'Cut the ink into flat triangles with thin gaps between them, like a low-poly picture' + blender('Triangulate'),
      params: { gap: num(0.15, 0, 0.6, 0.01), detail: num(1.5, 0.2, 8, 0.1) },
      fn: shapeFx((polys, p, w) => {
        const out = [];
        for (const { P, hole } of polys) {
          if (hole) { out.push(contour(P, true)); continue; }
          const Q = loopEven(P, Math.max(0.01, p.detail * w), 300);
          const tris = earCut(Q);
          if (!tris) { out.push(contour(P)); continue; }
          for (const t of tris) {
            const c = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3], k = 1 - p.gap;
            out.push(contour(t.map(v => [c[0] + (v[0] - c[0]) * k, c[1] + (v[1] - c[1]) * k])));
          }
        }
        return out;
      }),
    },
  };

  // ear clipping on a simple polygon; null when it gets stuck (a polygon that crosses itself)
  function earCut(P0) {
    let P = area(P0) > 0 ? P0.slice() : P0.slice().reverse();          // work clockwise-on-screen (positive area)
    const tris = [], cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const inTri = (x, a, b, c) => cross(a, b, x) >= 0 && cross(b, c, x) >= 0 && cross(c, a, x) >= 0;
    let guard = P.length * P.length + 10;
    while (P.length > 3 && guard-- > 0) {
      let cut = false;
      for (let i = 0; i < P.length; i++) {
        const a = P[(i - 1 + P.length) % P.length], b = P[i], c = P[(i + 1) % P.length];
        if (cross(a, b, c) <= 1e-12) continue;           // not a convex corner
        let ear = true;
        for (const x of P) if (x !== a && x !== b && x !== c && inTri(x, a, b, c)) { ear = false; break; }
        if (!ear) continue;
        tris.push([a, b, c]); P.splice(i, 1); cut = true; break;
      }
      if (!cut) return null;
    }
    if (P.length === 3) tris.push(P);
    return tris;
  }

  // Where each node shows in the node editor's Add menu (groups the engine has are added to; new ones are made)
  const MENU = [
    ['Bend & tidy', ['geoEven', 'geoMore', 'geoRound', 'geoBlur', 'geoStraight', 'geoCurve', 'geoFlip', 'geoClose', 'geoThick', 'geoNoise', 'geoGlue', 'geoMove', 'geoMirror', 'geoCopies', 'geoBetween', 'geoHull', 'geoBox', 'geoRemove']],
    ['Make points', ['geoDots', 'geoSprinkle', 'geoGrid', 'geoConnect']],
    ['Shapes on dots', ['geoCircle', 'geoStar', 'geoSpiral', 'geoArc', 'geoQuad']],
    ['Draw the line', ['geoFill']],
    ['Shape effects', ['geoSofter', 'geoShapeMove', 'geoShrink', 'geoShapeNoise', 'geoShapeHull', 'geoBlock', 'geoTriangles']],
  ];

  // Plug the nodes into an engine (a TGBrush instance). Only node types the engine lacks are added: a type it already
  // has is its own and is never replaced. Safe to call more than once.
  function install(e) {
    if (!e || !e.NODE_DEFS || e.__geoNodes) return e;
    for (const k in DEFS) if (!Object.prototype.hasOwnProperty.call(e.NODE_DEFS, k)) e.NODE_DEFS[k] = DEFS[k];
    if (Array.isArray(e.NODE_MENU)) for (const [g, types] of MENU) {
      let row = e.NODE_MENU.find(r => r[0] === g);
      if (!row) e.NODE_MENU.push(row = [g, []]);
      for (const t of types) if (!row[1].includes(t) && e.NODE_DEFS[t] === DEFS[t]) row[1].push(t);
    }
    try { Object.defineProperty(e, '__geoNodes', { value: true }); } catch (x) { /* a frozen engine object: harmless, install stays idempotent by the checks above */ }
    return e;
  }
  return { DEFS, MENU, install };
}
if (typeof window !== 'undefined') window.TGGeoNodes = TGGeoNodesFactory();
if (typeof module !== 'undefined' && module.exports) module.exports = TGGeoNodesFactory;
