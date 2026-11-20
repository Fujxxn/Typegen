// Shape forge core: the model, its geometry, a rasterizer and the overlap score.
// Used by the reference test scripts in training-data/shapes (rasterizer and overlap score).
//
// A document is a stack of layers drawn in order. Each layer ADDS ink or CUTS it away.
//   shape   - closed ring of sharp tips. Every edge is a cubic whose two handles are stored RELATIVE to the edge
//             (b = sideways bulge, s = how far along), so moving a tip keeps each edge's curve.
//             b1 = b2 gives an arc; opposite signs give an S.
//   ellipse - centre, radii, rotation (a circle is rx = ry).
// Symmetry is per document (mirror about a vertical axis and/or N-fold turn about a centre); each layer can opt out.
(function (root) {
  const TAU = Math.PI * 2;

  const newEdge = (b = 0) => ({ b1: b, b2: b, s1: 1 / 3, s2: 1 / 3 });

  // edge i of a shape: from node i to node i+1, as four cubic points
  function edgeCubic(A, B, e) {
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1e-9;
    const nx = -dy / L, ny = dx / L;   // left normal (on screen, y down: points to the right of travel... sign only matters consistently)
    return [
      [A.x, A.y],
      [A.x + dx * e.s1 + nx * e.b1 * L, A.y + dy * e.s1 + ny * e.b1 * L],
      [B.x - dx * e.s2 + nx * e.b2 * L, B.y - dy * e.s2 + ny * e.b2 * L],
      [B.x, B.y],
    ];
  }
  function cubicAt(c, t) {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, f = t * t * t;
    return [a * c[0][0] + b * c[1][0] + d * c[2][0] + f * c[3][0], a * c[0][1] + b * c[1][1] + d * c[2][1] + f * c[3][1]];
  }
  function flattenCubic(c, out, scale) {
    const len = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) + Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1]) + Math.hypot(c[3][0] - c[2][0], c[3][1] - c[2][1]);
    const n = Math.max(6, Math.min(160, Math.ceil(len * scale / 4)));
    for (let i = 0; i < n; i++) out.push(cubicAt(c, i / n));
  }

  // tips as drawn: a tip on the mirror axis stays on it
  const tipsOf = (L, doc) => L.nodes.map(n => (n.axis && doc && doc.sym && doc.sym.mirror) ? { ...n, x: doc.sym.cx ?? doc.w / 2 } : n);

  // The ring as segments: a cubic per edge, plus a round end where a tip is capped (n.cap = width of the blunt end).
  // A capped tip keeps its edges' shape; their ends just stop short of the point, and a half circle joins them.
  function ringSegs(L, doc) {
    const T = tipsOf(L, doc), N = T.length, raw = T.map((A, i) => edgeCubic(A, T[(i + 1) % N], L.edges[i]));
    const ends = T.map((P, i) => {
      const r = (P.cap || 0) / 2;
      if (r <= 0) return null;
      const cin = raw[(i - 1 + N) % N], cout = raw[i];
      let ix = P.x - cin[2][0], iy = P.y - cin[2][1], ox = cout[1][0] - P.x, oy = cout[1][1] - P.y;
      const li = Math.hypot(ix, iy) || 1, lo = Math.hypot(ox, oy) || 1; ix /= li; iy /= li; ox /= lo; oy /= lo;
      let bx = ix - ox, by = iy - oy; const lb = Math.hypot(bx, by);
      if (lb < 1e-6) { bx = -iy; by = ix; } else { bx /= lb; by /= lb; }   // out of the tip
      const vx = -by, vy = bx, sgn = ((cin[2][0] - P.x) * vx + (cin[2][1] - P.y) * vy) >= 0 ? 1 : -1;
      const cx = P.x - bx * r, cy = P.y - by * r;
      return { c: [cx, cy], r, a: { x: cx + vx * sgn * r, y: cy + vy * sgn * r }, b: { x: cx - vx * sgn * r, y: cy - vy * sgn * r }, apex: Math.atan2(by, bx) };
    });
    const segs = [];
    for (let i = 0; i < N; i++) {
      const e0 = ends[i], e1 = ends[(i + 1) % N];
      const A = e0 ? e0.b : T[i], B = e1 ? e1.a : T[(i + 1) % N];
      segs.push({ t: 'c', p: edgeCubic(A, B, L.edges[i]) });
      if (e1) {
        const a0 = Math.atan2(e1.a.y - e1.c[1], e1.a.x - e1.c[0]);
        let d = e1.apex - a0; while (d > Math.PI) d -= TAU; while (d <= -Math.PI) d += TAU;
        segs.push({ t: 'a', c: e1.c, r: e1.r, a0, sweep: 2 * d });
      }
    }
    return segs;
  }

  // one layer as polygons in its own coordinates (before symmetry)
  function layerPolys(L, scale = 1, doc) {
    if (L.kind === 'ellipse') {
      const n = Math.max(24, Math.min(360, Math.ceil(Math.max(L.rx, L.ry) * scale * 0.8))), pts = [];
      const c = Math.cos(L.rot || 0), s = Math.sin(L.rot || 0);
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU, x = Math.cos(t) * L.rx, y = Math.sin(t) * L.ry;
        pts.push([L.cx + x * c - y * s, L.cy + x * s + y * c]);
      }
      return [pts];
    }
    if (L.nodes.length < 2) return [];
    const pts = [];
    for (const g of ringSegs(L, doc)) {
      if (g.t === 'c') flattenCubic(g.p, pts, scale);
      else { const n = Math.max(4, Math.ceil(g.r * scale)); for (let k = 0; k < n; k++) { const a = g.a0 + g.sweep * k / n; pts.push([g.c[0] + Math.cos(a) * g.r, g.c[1] + Math.sin(a) * g.r]); } }
    }
    return [pts];
  }

  // split edge i at t (exact, de Casteljau): a new tip appears on the curve and the outline does not move
  function splitEdge(L, i, t = 0.5) {
    const N = L.nodes.length, A = L.nodes[i], B = L.nodes[(i + 1) % N], c = edgeCubic(A, B, L.edges[i]);
    const lerp = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const p01 = lerp(c[0], c[1]), p12 = lerp(c[1], c[2]), p23 = lerp(c[2], c[3]), p012 = lerp(p01, p12), p123 = lerp(p12, p23), m = lerp(p012, p123);
    const rel = (P, Q, c1, c2) => {
      const dx = Q[0] - P[0], dy = Q[1] - P[1], L2 = dx * dx + dy * dy || 1e-9, l = Math.sqrt(L2), nx = -dy / l, ny = dx / l;
      return { s1: ((c1[0] - P[0]) * dx + (c1[1] - P[1]) * dy) / L2, b1: ((c1[0] - P[0]) * nx + (c1[1] - P[1]) * ny) / l,
               s2: ((Q[0] - c2[0]) * dx + (Q[1] - c2[1]) * dy) / L2, b2: ((c2[0] - Q[0]) * nx + (c2[1] - Q[1]) * ny) / l };
    };
    L.nodes.splice(i + 1, 0, { x: m[0], y: m[1] });
    L.edges.splice(i, 1, rel(c[0], m, p01, p012), rel(m, c[3], p123, p23));
    return i + 1;
  }

  // symmetry copies as point transforms
  function symTransforms(doc, L) {
    const S = doc.sym || {};
    if (L.nosym) return [p => p];
    const n = Math.max(1, S.radial | 0 || 1), cx = S.cx ?? doc.w / 2, cy = S.cy ?? doc.h / 2, out = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU, c = Math.cos(a), s = Math.sin(a);
      const rot = p => { const x = p[0] - cx, y = p[1] - cy; return [cx + x * c - y * s, cy + x * s + y * c]; };
      out.push(rot);
      if (S.mirror) out.push(p => rot([2 * cx - p[0], p[1]]));
    }
    return out;
  }

  const area = pts => { let a = 0; for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

  // every polygon a layer contributes, symmetry applied, each turned the same way so copies union under nonzero
  function layerWorld(doc, L, scale = 1) {
    const out = [];
    for (const poly of layerPolys(L, scale, doc)) for (const T of symTransforms(doc, L)) {
      let q = poly.map(T);
      if (area(q) < 0) q = q.reverse();
      out.push(q);
    }
    return out;
  }

  // ---------- rasterizer (nonzero, pixel centres) ----------
  // polys in doc units, drawn into a W x H grid with doc->grid factor k
  function fillPolys(mask, W, H, polys, k, value) {
    const edges = [];
    let y0 = H, y1 = 0;
    for (const P of polys) for (let i = 0, n = P.length; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n];
      const ay = a[1] * k, by = b[1] * k;
      if (ay === by) continue;
      const dir = ay < by ? 1 : -1, top = Math.min(ay, by), bot = Math.max(ay, by);
      const ax = a[0] * k, bx = b[0] * k;
      edges.push([top, bot, ax, ay, (bx - ax) / (by - ay), dir]);
      y0 = Math.min(y0, top); y1 = Math.max(y1, bot);
    }
    const ys = Math.max(0, Math.ceil(y0 - 0.5)), ye = Math.min(H - 1, Math.floor(y1 - 0.5));
    const xs = [];
    for (let y = ys; y <= ye; y++) {
      const sy = y + 0.5;
      xs.length = 0;
      for (const e of edges) if (sy >= e[0] && sy < e[1]) xs.push([e[2] + (sy - e[3]) * e[4], e[5]]);
      if (xs.length < 2) continue;
      xs.sort((p, q) => p[0] - q[0]);
      let w = 0;
      for (let i = 0; i < xs.length - 1; i++) {
        w += xs[i][1];
        if (w !== 0) {
          const xa = Math.max(0, Math.ceil(xs[i][0] - 0.5)), xb = Math.min(W - 1, Math.floor(xs[i + 1][0] - 0.5));
          const row = y * W;
          for (let x = xa; x <= xb; x++) mask[row + x] = value;
        }
      }
    }
  }

  // the document as a 0/1 mask, W x H pixels covering doc.w x doc.h
  function rasterize(doc, W, H) {
    const k = W / doc.w, mask = new Uint8Array(W * H);
    for (const L of doc.layers) {
      if (L.hidden) continue;
      fillPolys(mask, W, H, layerWorld(doc, L, k), k, L.mode === 'cut' ? 0 : 1);
    }
    return mask;
  }

  function iou(a, b) {
    let i = 0, u = 0;
    for (let p = 0; p < a.length; p++) { const x = a[p], y = b[p]; i += x & y; u += x | y; }
    return u ? i / u : 1;
  }

  // ---------- SVG ----------
  const f2 = v => Math.round(v * 100) / 100;
  function layerD(doc, L) {
    // exact curves, not the flattened polygon
    const parts = [];
    for (const T of symTransforms(doc, L)) {
      if (L.kind === 'ellipse') {
        // four-arc approximation through the transform: sample as cubic quarter arcs
        const k = 0.5522847498, c = Math.cos(L.rot || 0), s = Math.sin(L.rot || 0);
        const P = (x, y) => T([L.cx + x * c - y * s, L.cy + x * s + y * c]);
        const q = [[1, 0], [0, 1], [-1, 0], [0, -1]];
        let d = '';
        for (let i = 0; i < 4; i++) {
          const [ax, ay] = q[i], [bx, by] = q[(i + 1) % 4];
          const p0 = P(ax * L.rx, ay * L.ry), c1 = P((ax - ay * k) * L.rx, (ay + ax * k) * L.ry), c2 = P((bx + by * k) * L.rx, (by - bx * k) * L.ry), p3 = P(bx * L.rx, by * L.ry);
          if (!i) d += `M${f2(p0[0])} ${f2(p0[1])}`;
          d += `C${f2(c1[0])} ${f2(c1[1])} ${f2(c2[0])} ${f2(c2[1])} ${f2(p3[0])} ${f2(p3[1])}`;
        }
        parts.push(d + 'Z');
      } else {
        if (L.nodes.length < 2) continue;
        let d = '';
        for (const g of ringSegs(L, doc)) {
          if (g.t === 'c') {
            const c = g.p.map(T);
            if (!d) d += `M${f2(c[0][0])} ${f2(c[0][1])}`;
            d += `C${f2(c[1][0])} ${f2(c[1][1])} ${f2(c[2][0])} ${f2(c[2][1])} ${f2(c[3][0])} ${f2(c[3][1])}`;
          } else {   // the round end, as short cubic-free line runs through the arc (exact enough at any size, survives mirroring)
            const n = 12;
            for (let k = 1; k <= n; k++) { const a = g.a0 + g.sweep * k / n, p = T([g.c[0] + Math.cos(a) * g.r, g.c[1] + Math.sin(a) * g.r]); d += `L${f2(p[0])} ${f2(p[1])}`; }
          }
        }
        parts.push(d + 'Z');
      }
    }
    return parts;
  }
  function toSVG(doc, ink = '#000') {
    // each copy is its own <path> so mirrored copies (opposite winding) never cancel; cuts become masks over what came before
    let body = '', defs = '', m = 0;
    for (const L of doc.layers) {
      if (L.hidden) continue;
      const paths = layerD(doc, L).map(d => `<path d="${d}"/>`).join('');
      if (L.mode === 'cut') {
        const id = 'cut' + (m++);
        defs += `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${doc.w}" height="${doc.h}"><rect width="${doc.w}" height="${doc.h}" fill="#fff"/><g fill="#000">${paths}</g></mask>`;
        body = `<g mask="url(#${id})">${body}</g>`;
      } else body += `<g fill="${ink}">${paths}</g>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${doc.w} ${doc.h}" width="${doc.w}" height="${doc.h}"><defs>${defs}</defs>${body}</svg>`;
  }

  // ---------- blade from a hand-drawn line ----------
  // Fits one cubic to the drawn spine (ends fixed) and gives it a body: two edges, one either side of the spine,
  // each bulging `width` (share of the length) away from it - a crescent / lens with a sharp tip at both ends.
  function bladeFromStroke(pts, width = 0.08, lean = 0) {
    const A = { x: pts[0][0], y: pts[0][1] }, B = { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] };
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L;
    // chord-length parameter, least-squares sideways offsets of the two inner controls
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const tot = cum[cum.length - 1] || 1;
    let a11 = 0, a12 = 0, a22 = 0, r1 = 0, r2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const t = cum[i] / tot, u = 1 - t, B1 = 3 * u * u * t, B2 = 3 * u * t * t;
      const off = ((pts[i][0] - A.x) * nx + (pts[i][1] - A.y) * ny) / L;
      a11 += B1 * B1; a12 += B1 * B2; a22 += B2 * B2; r1 += B1 * off; r2 += B2 * off;
    }
    const det = a11 * a22 - a12 * a12;
    const b1 = det ? (r1 * a22 - r2 * a12) / det : 0, b2 = det ? (a11 * r2 - a12 * r1) / det : 0;
    const w1 = width * (1 + lean), w2 = width * (1 - lean);
    // ring: A -> B along one side, B -> A back along the other (the return edge runs reversed, so its normal flips)
    return {
      kind: 'shape', mode: 'add',
      nodes: [A, B],
      edges: [
        { b1: b1 + w1, b2: b2 + w2, s1: 1 / 3, s2: 1 / 3 },
        { b1: -(b2 - w2), b2: -(b1 - w1), s1: 1 / 3, s2: 1 / 3 },
      ],
    };
  }

  const api = { splitEdge, ringSegs, tipsOf, newEdge, edgeCubic, cubicAt, layerPolys, layerWorld, symTransforms, rasterize, fillPolys, iou, toSVG, layerD, bladeFromStroke, area };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SC = api;
})(typeof window !== 'undefined' ? window : globalThis);
