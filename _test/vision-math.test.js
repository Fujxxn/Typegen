// vision-math.js: masks (combine, grow, feather, holes), normals from depth, the photo's light, flat surfaces (no model)
const test = require('node:test'), assert = require('node:assert');
const M = require('../vision-math.js');
const mk = (w, h, f) => { const data = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = f(x, y) ? 255 : 0; return { w, h, data }; };
const count = m => m.data.reduce((s, v) => s + (v >= 128 ? 1 : 0), 0);
const depth = (w, h, f) => { const data = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = f(x / (w - 1), y / (h - 1)); return { w, h, data }; };

test('combine: add, subtract, intersect; other sizes are resized', () => {
  const left = mk(8, 8, x => x < 4), right = mk(8, 8, x => x >= 4);
  assert.equal(count(M.combine(left, right, 'add')), 64);
  assert.equal(count(M.combine(left, left, 'subtract')), 0);
  assert.equal(count(M.combine(left, right, 'intersect')), 0);
  const big = mk(16, 16, x => x >= 8), out = M.combine(left, big, 'add');
  assert.equal(out.w, 8); assert.equal(count(out), 64);
});

test('grow and shrink by distance', () => {
  const dot = mk(16, 16, (x, y) => x === 8 && y === 8);
  const g = count(M.grow(dot, 2));
  assert.ok(g >= 11 && g <= 15, 'radius-2 disc ' + g);
  const block = mk(9, 9, (x, y) => x >= 3 && x <= 5 && y >= 3 && y <= 5);
  const s = M.grow(block, -1);
  assert.equal(count(s), 1); assert.equal(s.data[4 * 9 + 4], 255);
});

test('feather makes a ramp; fillHoles; invert; bbox', () => {
  const edge = mk(32, 4, x => x >= 16), f = M.feather(edge, 4), row = [...f.data.slice(32, 64)];
  for (let i = 1; i < 32; i++) assert.ok(row[i] >= row[i - 1], 'not monotonic at ' + i);
  assert.ok(row[10] > 0 && row[10] < 128 && row[21] > 128 && row[21] < 255, 'no ramp ' + row.join(','));
  const ring = mk(9, 9, (x, y) => { const r = Math.hypot(x - 4, y - 4); return r >= 2.5 && r <= 4; });
  assert.equal(M.fillHoles(ring).data[4 * 9 + 4], 255);
  assert.equal(M.invert(mk(2, 1, x => x === 0)).data[1], 255);
  assert.equal(M.bbox(mk(4, 4, () => false)), null);
  assert.deepEqual(M.bbox(mk(8, 8, (x, y) => x >= 2 && x <= 4 && y === 6)), { x0: 2, y0: 6, x1: 4, y1: 6 });
});

test('normals: flat faces the viewer; nearer on the right faces left', () => {
  const flat = M.normals(depth(16, 16, () => 0.5));
  assert.ok(Math.abs(flat.data[(8 * 16 + 8) * 3 + 2] - 1) < 1e-6);
  const ramp = M.normals(depth(16, 16, u => u));
  assert.ok(ramp.data[(8 * 16 + 8) * 3] < -0.1, 'x ' + ramp.data[(8 * 16 + 8) * 3]);
});

// a sphere's depth (1 = nearest) and its shading under a light: the light estimate must find that light again
function sphere(n) { return depth(n, n, (u, v) => { const x = (u - 0.5) / 0.45, y = (v - 0.5) / 0.45, r2 = x * x + y * y; return r2 < 1 ? 0.5 + 0.45 * Math.sqrt(1 - r2) : 0.5; }); }

test('estimateLight finds the light that shaded a sphere', () => {
  const d = sphere(64), n = M.normals(d, 4), L = M.lightDir(0.8, 0.6);
  const lum = M.shadeLambert(n, L, 0.1);
  const inside = mk(64, 64, (x, y) => Math.hypot(x / 63 - 0.5, y / 63 - 0.5) < 0.4);
  const e = M.estimateLight(n, lum, inside);
  const da = Math.abs(Math.atan2(Math.sin(e.angle - 0.8), Math.cos(e.angle - 0.8)));
  assert.ok(da < 0.1, 'angle ' + e.angle);
  assert.ok(Math.abs(e.height - 0.6) < 0.15, 'height ' + e.height);
  assert.ok(e.fit > 0.9, 'fit ' + e.fit);
});

test('fitPlane finds a plane and leaves out a near blob; a sphere is not flat', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const d = depth(96, 72, (u, v) => Math.hypot(u - 0.85, v - 0.5) < 0.1 ? 0.97 : 0.3 * u + 0.5 * v + 0.1 + (rnd() - 0.5) * 0.004);
  const p = M.fitPlane(d, 0.4, 0.5);
  assert.ok(p && Math.abs(p.a - 0.3) < 0.05 && Math.abs(p.b - 0.5) < 0.05, 'plane ' + JSON.stringify(p && { a: p.a, b: p.b }));
  assert.ok(p.confidence > 0.7, 'confidence ' + p.confidence);
  assert.equal(p.region.data[Math.round(0.5 * 71) * 96 + Math.round(0.85 * 95)], 0, 'the blob is in the region');
  assert.equal(p.region.data[Math.round(0.5 * 71) * 96 + Math.round(0.4 * 95)], 255, 'the click is not in the region');
  const s = M.fitPlane(sphere(64), 0.5, 0.5);
  assert.ok(!s || s.confidence < 0.5, 'a sphere looked flat ' + (s && s.confidence));
  assert.ok(Math.abs(M.planeDepthAt(p, 0.2, 0.4) - (0.3 * 0.2 + 0.5 * 0.4 + 0.1)) < 0.03);
});

test('fitPlane: a grainy flat surface (a photo\'s depth) still fits; a smooth curve still does not', () => {
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grainy = depth(128, 96, (u, v) => 0.2 * u + 0.6 * v + 0.1 + (rnd() - 0.5) * 0.04);
  const p = M.fitPlane(grainy, 0.3, 0.4);
  assert.ok(p && p.confidence > 0.6, 'grainy wall confidence ' + (p && p.confidence));
  assert.ok(Math.abs(p.b - 0.6) < 0.08, 'grainy wall slope ' + p.b);
  const s = M.fitPlane(depth(64, 48, (u, v) => { const r = Math.hypot(u - 0.5, v - 0.5) / 0.45; return r < 1 ? 0.3 + 0.7 * Math.sqrt(1 - r * r) : 0.1; }), 0.5, 0.5);
  assert.ok(!s || s.confidence < 0.5, 'a smooth dome looked flat ' + (s && s.confidence));
});

test('planeQuad: a rectangle that reaches past the horizon is null; fitPlane on a 1-pixel picture is null', () => {
  assert.equal(M.planeQuad({ a: 0, b: 0.6, c: -0.25 }, 0.5, 0.95, 0.3, 3), null, 'a long rectangle on a floor reaching behind the viewer');
  assert.ok(M.planeQuad({ a: 0, b: 0.6, c: -0.25 }, 0.5, 0.9, 0.1, 0.05), 'a small one well below the horizon should fit');
  assert.equal(M.fitPlane(depth(1, 40, () => 0.5), 0, 0.5), null);
  assert.equal(M.fitPlane(depth(40, 1, () => 0.5), 0.5, 0), null);
});

test('planeQuad: frontal plane gives a rectangle; a floor receding upward narrows at the top', () => {
  const q = M.planeQuad({ a: 0, b: 0, c: 0.5 }, 0.5, 0.5, 0.4, 0.2);
  const [tl, tr, br, bl] = q;
  assert.ok(Math.abs(tr[0] - tl[0] - 0.4) < 1e-6 && Math.abs(bl[1] - tl[1] - 0.2) < 1e-6, JSON.stringify(q));
  assert.ok(Math.abs(tl[1] - tr[1]) < 1e-9 && Math.abs(tl[0] - bl[0]) < 1e-9);
  const f = M.planeQuad({ a: 0, b: 0.6, c: 0.2 }, 0.5, 0.6, 0.3, 0.15);
  const top = f[1][0] - f[0][0], bottom = f[2][0] - f[3][0];
  assert.ok(top < bottom - 1e-3, 'top ' + top + ' bottom ' + bottom);
  const cx = f.reduce((s, p) => s + p[0], 0) / 4;
  assert.ok(Math.abs(cx - 0.5) < 0.01, 'not centred ' + cx);
});

// Relight: a depth model's grain must not turn into speckled light, and a raised block casts its shadow away from the light
test('relightShade: grain stays out of the light, a block casts a shadow', () => {
  const w = 200, h = 150, data = new Float32Array(w * h);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const block = x >= 80 && x < 120 && y >= 55 && y < 95 ? 0.5 : 0;       // (a raised square in the middle)
    data[y * w + x] = 0.3 + block + (rnd() - 0.5) * 0.02;                   // (+ the model's grain)
  }
  const prep = M.relightPrep({ w, h, data });
  const F = M.relightShade(prep, { type: 'sun', angle: Math.PI, height: 0.5, strength: 1, ambient: 0.3, shadows: 1, softness: 0.3, relief: 2, detail: 0.25 });
  const at = (x, y) => F[(y * w + x) * 3];
  // flat floor far from the block: even light (the grain was ±1 % of depth)
  let s = 0, s2 = 0, n = 0;
  for (let y = 10; y < 40; y++) for (let x = 10; x < 60; x++) { const v = at(x, y); s += v; s2 += v * v; n++; }
  const sd = Math.sqrt(s2 / n - (s / n) ** 2);
  assert.ok(sd < 0.01, 'the floor is speckled: sd ' + sd);
  // light from the left (angle π): the floor just right of the block is in its shadow, the floor left of it is lit
  assert.ok(at(135, 75) < at(65, 75) - 0.1, 'no cast shadow right of the block: ' + at(135, 75) + ' vs ' + at(65, 75));
  // the block's lit (left) face is brighter than its shadowed (right) face
  assert.ok(at(81, 75) > at(118, 75), 'the block is not lit from the left');
});

// Relight on a test room: a far wall (0.2), a box in front of it (0.8), a 2 px post, a small bump on the box and the same
// bump on the wall, and a depth model's grain over it all. Light factors are read in linear light.
const relightRoom = () => {
  const w = 384, h = 256, data = new Float32Array(w * h);
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let d = 0.2;
    if (x >= 150 && x < 230 && y >= 75 && y < 180) d = 0.8;
    if (x >= 300 && x < 302 && y >= 50 && y < 200) d = 0.8;
    d += 0.05 * Math.exp(-((x - 190) ** 2 + (y - 100) ** 2) / 98) + 0.05 * Math.exp(-((x - 60) ** 2 + (y - 215) ** 2) / 98);
    data[y * w + x] = d + (rnd() - 0.5) * 0.01;
  }
  return { w, h, data };
};
const RL = { type: 'sun', angle: Math.PI, height: 50 * Math.PI / 180, strength: 0.8, colour: [1, 1, 1], ambient: 0.3, shadows: 0, softness: 0.4, relief: 2, detail: 0.25 };
const lin = v => Math.pow(v, 2.2);
test('relight: no band of light or dark beside a thing in front of a wall', () => {
  const dm = relightRoom(), prep = M.relightPrep(dm), F = M.relightShade(prep, RL), at = x => lin(F[(140 * dm.w + x) * 3]);
  const wall = at(40), box = at(215);
  for (let x = 90; x < 148; x++) assert.ok(Math.abs(at(x) / wall - 1) < 0.03, 'the wall ' + (150 - x) + ' px from the box is lit ' + (at(x) / wall).toFixed(2) + ' times the open wall');
  for (let x = 152; x < 228; x++) assert.ok(Math.abs(at(x) / box - 1) < 0.03, 'the box ' + (x - 150) + ' px from its edge is lit ' + (at(x) / box).toFixed(2) + ' times its middle');
  let worst = 0; for (let x = 232; x < 290; x++) worst = Math.max(worst, prep.ao[140 * dm.w + x] * 9);
  assert.ok(worst < 0.05, 'the wall takes contact shadow from a box far in front of it: ' + worst);
});
test('relight: a wall facing the camera dims as the light sinks, and does not care which side it comes from', () => {
  const dm = relightRoom(), prep = M.relightPrep(dm), f = r => lin(M.relightShade(prep, { ...RL, shadows: 1, ...r })[(20 * dm.w + 30) * 3]);
  const low = f({ height: 20 * Math.PI / 180 }), mid = f({}), high = f({ height: 80 * Math.PI / 180 });
  assert.ok(Math.abs(mid - 1) < 0.03, 'under the light at 50 degrees the wall is not as the photo has it: ' + mid);
  assert.ok(low < mid - 0.15 && high > mid + 0.08, 'the wall does not follow the height of the light: ' + [low, mid, high].map(v => v.toFixed(2)));
  for (const a of [0, 1.5, -1.5]) assert.ok(Math.abs(f({ angle: a }) - mid) < 0.02, 'the wall changes as the light turns: ' + f({ angle: a }));
});
test('relight: a coloured light tints what it lights and leaves the shadows neutral', () => {
  const dm = relightRoom(), prep = M.relightPrep(dm), F = M.relightShade(prep, { ...RL, shadows: 1, colour: [1, 0.6, 0.3] }), rgb = x => [0, 1, 2].map(c => lin(F[(140 * dm.w + x) * 3 + c]));
  const lit = rgb(40), shade = rgb(236);
  assert.ok(lit[1] / lit[0] < 0.9 && lit[2] / lit[0] < 0.8, 'the lit wall is not tinted: ' + lit);
  assert.ok(Math.abs(shade[1] / shade[0] - 1) < 0.01 && Math.abs(shade[2] / shade[0] - 1) < 0.01, 'the shadow is tinted: ' + shade);
  assert.ok(shade[0] < lit[0] - 0.2, 'no shadow right of the box');
});
test('relight: a thin thing keeps its height; the hardest shadow has a hard edge and softness widens it', () => {
  const dm = relightRoom(), prep = M.relightPrep(dm), w = dm.w, wallH = prep.d[120 * w + 280], boxH = prep.d[160 * w + 200];
  assert.ok((Math.max(prep.d[120 * w + 300], prep.d[120 * w + 301]) - wallH) / (boxH - wallH) > 0.9, 'the 2 px post lost height in the cleaning');
  const edge = soft => {
    const F = M.relightShade(prep, { ...RL, shadows: 1, softness: soft }), v = x => lin(F[(140 * w + x) * 3]), lit = v(290);
    let end = 231; while (end < 289 && v(end) < lit * 0.75) end++;
    const mid = v(Math.round((231 + end) / 2)); let a = end, b = end;
    while (a > 231 && (v(a) - mid) / (lit - mid) > 0.1) a--;
    while (b < 289 && (v(b) - mid) / (lit - mid) < 0.9) b++;
    return b - a;
  };
  assert.ok(edge(0) <= 2, 'at no softness the edge of the shadow is ' + edge(0) + ' px wide');
  assert.ok(edge(1) >= edge(0) + 4, 'softness does not widen the edge: ' + edge(0) + ' -> ' + edge(1));
});
test('relight: the map is disparity: the same bump is more relief on the far wall than on the near box', () => {
  const dm = relightRoom(), prep = M.relightPrep(dm), F = M.relightShade(prep, RL), w = dm.w;
  const swing = (cx, cy) => { let mn = 9, mx = 0; for (let x = cx - 16; x <= cx + 16; x++) { const v = lin(F[(cy * w + x) * 3]); mn = Math.min(mn, v); mx = Math.max(mx, v); } return mx - mn; };
  assert.ok(swing(60, 215) > swing(190, 100) * 1.1, 'far ' + swing(60, 215).toFixed(3) + ' against near ' + swing(190, 100).toFixed(3));
  const c = 1 / (M.RELIGHT_FAR - 1), hgt = M.relightHeight(Float32Array.from([1, 0.5, 0]), 3, 1);
  assert.ok(Math.abs(hgt[0] - 1) < 1e-6 && Math.abs((hgt[0] - hgt[2]) - (1 + c) * Math.log((1 + c) / c)) < 1e-5, 'height is not (1 + c) ln(map + c): ' + [...hgt]);
});
test('relight: the own light of the photo is found and can be taken out', () => {
  // a grey ball lit from the left in the photo, relit from the right
  const W = 300, H = 220, data = new Float32Array(W * H), lum = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x - 150) / 90, v = (y - 110) / 90, r2 = u * u + v * v, i = y * W + x;
    if (r2 < 1) { const z = Math.sqrt(1 - r2); data[i] = 0.3 + 0.6 * z; lum[i] = 0.5 * (0.25 + 0.75 * Math.max(0, -0.77 * u + 0.64 * z)); } else { data[i] = 0.2; lum[i] = 0.4; }
  }
  const P = M.relightPrep({ w: W, h: H, data }, { lum });
  assert.ok(P.own && Math.abs(Math.abs(P.own.angle) - Math.PI) < 0.3 && P.own.share > 0.1, 'the light from the left was not found: ' + JSON.stringify(P.own && { angle: P.own.angle, share: P.own.share }));
  assert.strictEqual(M.relightPrep({ w: W, h: H, data }).own, null);      // (no brightness given: nothing to take out)
  const side = F => { let a = 0, b = 0; for (let y = 95; y < 125; y++) for (let x = 0; x < 22; x++) { a += lum[y * W + 90 + x] * lin(F[(y * W + 90 + x) * 3]); b += lum[y * W + 188 + x] * lin(F[(y * W + 188 + x) * 3]); } return a / b; };
  const r = { ...RL, angle: 0, height: 0.7, strength: 1 };
  const kept = side(M.relightShade(P, { ...r, delight: 0 })), out = side(M.relightShade(P, { ...r, delight: 1 }));
  assert.ok(out < kept * 0.7 && out < 0.6, 'the old lit side is still as bright: ' + kept.toFixed(2) + ' with the old light, ' + out.toFixed(2) + ' with it out');
});
test('bandSmooth: smooth inside a surface, no pull across a step, contact only from what stands a little above', () => {
  const w = 200, h = 120, v = new Float32Array(w * h);
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // left: floor 0.2; middle: a step up to 0.8; right: a low kerb 0.3 on the floor
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = (x < 80 ? 0.2 : x < 130 ? 0.8 : x < 170 ? 0.2 : 0.3) + (rnd() - 0.5) * 0.01;
  const r = M.bandSmooth(v, w, h, 0.04, 3, true), at = (a, x) => a[60 * w + x];
  for (const x of [40, 77, 79, 80, 82, 110, 128, 150]) assert.ok(Math.abs(at(r.mean, x) - (x < 80 ? 0.2 : x < 130 ? 0.8 : 0.2)) < 0.003, 'x ' + x + ' was pulled to ' + at(r.mean, x));
  assert.ok(at(r.contact, 75) < 0.005, 'the floor beside the tall step takes contact shadow: ' + at(r.contact, 75));
  assert.ok(at(r.contact, 168) > 0.008 && at(r.contact, 168) > 5 * at(r.contact, 75), 'the floor at the foot of the low kerb takes none: ' + at(r.contact, 168));
});
