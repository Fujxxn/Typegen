const test = require('node:test'), assert = require('node:assert');
const M = require('../material.js');
const W = 200, H = 120;
// a thin bar (16 px, rows 12..27) and a thick bar (60 px, rows 50..109), with a margin left and right
const bars = () => { const a = new Uint8ClampedArray(W * H); for (let y = 0; y < H; y++) for (let x = 10; x < W - 10; x++) if ((y >= 12 && y < 28) || (y >= 50 && y < 110)) a[y * W + x] = 255; return a; };
const mat = (type, extra) => ({ type, depth: 0.6, light: -0.8, ...M.PRESETS[type], ...extra });
const at = (x, y) => y * W + x;

test('fractured rock preserves holes, responds to seed and keeps alpha when chips are off', () => {
  const a = bars();
  for (let y = 70; y < 88; y++) for (let x = 74; x < 113; x++) a[at(x, y)] = 0;
  const settings = { type: 'rock', chips: 0, rockSeed: 23 };
  const base = M.shade(a, W, H, 30, settings);
  assert.deepEqual(M.shade(a, W, H, 30, settings), base);
  assert.notDeepEqual(M.shade(a, W, H, 30, { ...settings, rockSeed: 7201 }), base);
  assert.notDeepEqual(M.shade(a, W, H, 30, { ...settings, fissures: 0 }), base);
  assert.notDeepEqual(M.shade(a, W, H, 30, { ...settings, grit: 0 }), base);
  assert.notDeepEqual(M.shade(a, W, H, 30, { ...settings, depth: 0 }), base);
  // Without chips nothing of the ink is lost; the raised face may show past its up-left edge (it is seen shifted
  // up and left by its height), but a hole stays a hole. Chips cut into the ink.
  const chipped = M.shade(a, W, H, 30, { ...settings, chips: 2 });
  let cut = 0, open = 0;
  for (let i = 0; i < a.length; i++) {
    const p = i * 4 + 3;
    assert.ok(base[p] >= a[i]);
    cut += chipped[p] < a[i];
  }
  for (let y = 70; y < 88; y++) for (let x = 74; x < 113; x++) open += base[at(x, y) * 4 + 3] === 0;
  assert.ok(open > 18 * 39 * 0.4, 'the hole stays open');
  assert.ok(cut > 0);
});

test('fractured rock handles empty, fully opaque and tiny rasters', () => {
  assert.deepEqual(M.shade(new Uint8ClampedArray(1), 1, 1, 30, { type: 'rock' }), new Uint8ClampedArray(4));
  const a = new Uint8ClampedArray([255]);
  const px = M.shade(a, 1, 1, 30, { type: 'rock', scale: 1e100, chips: 0 });
  assert.ok(px[0] > 0);
  assert.equal(px[3], 255);
});

test('rock depth exposes a side face even with cracks, grit and edge chips off', () => {
  const w = 160, h = 160, alpha = new Uint8ClampedArray(w * h);
  for (let y = 20; y < 140; y++) alpha.fill(255, y * w + 20, y * w + 140);
  const rock = { type: 'rock', fissures: 0, grit: 0, chips: 0, light: -2.25 };
  const flat = M.shade(alpha, w, h, 30, { ...rock, depth: 0 });
  const solid = M.shade(alpha, w, h, 30, { ...rock, depth: 0.92 });
  const mean = (image, top, bottom) => {
    let sum = 0;
    for (let y = top; y < bottom; y++) for (let x = 36; x < 122; x++) sum += image[(y * w + x) * 4];
    return sum / ((bottom - top) * 86);
  };
  assert.ok(Math.abs(mean(solid, 50, 95) - mean(flat, 50, 95)) < 8);
  assert.ok(mean(solid, 128, 138) < mean(flat, 128, 138) * 0.82);
});

test('rock keeps a narrow stroke lit beside a wide shape on the same layer', () => {
  const w = 340, h = 250, alpha = new Uint8ClampedArray(w * h);
  for (let y = 14; y < 28; y++) alpha.fill(255, y * w + 20, y * w + 310);
  for (let y = 50; y < 225; y++) alpha.fill(255, y * w + 25, y * w + 306);
  const rock = { type: 'rock', fissures: 0, grit: 0, chips: 0, light: -2.25 };
  const flat = M.shade(alpha, w, h, 30, { ...rock, depth: 0 });
  const solid = M.shade(alpha, w, h, 30, { ...rock, depth: 0.92 });
  const mean = (image, top, bottom) => {
    let sum = 0;
    for (let y = top; y < bottom; y++) for (let x = 40; x < 290; x++) sum += image[(y * w + x) * 4];
    return sum / ((bottom - top) * 250);
  };
  assert.ok(mean(solid, 16, 25) > mean(flat, 16, 25) * 0.90, 'the thin stroke should keep a lit front');
  assert.ok(mean(solid, 205, 221) < mean(flat, 205, 221) * 0.80, 'the wide shape should keep a shaded side');
});

test('domes fully, by local thickness', () => {
  const h = M.heightField(bars(), W, H);
  const c = h[at(100, 80)], in10 = h[at(100, 60)], thin = h[at(100, 20)];
  assert.ok(c > 24 && c < 36, 'thick centre ' + c);
  assert.ok(c - in10 > 0.1 * c, 'no plateau: ' + c + ' vs ' + in10);
  assert.ok(h[at(100, 70)] < c && h[at(100, 70)] > in10, 'still rising 20 px in');
  assert.ok(thin > 6 && thin < 10, 'thin centre ' + thin);
});
test('zero outside', () => {
  const a = bars(), h = M.heightField(a, W, H);
  assert.equal(h[at(100, 2)], 0); assert.equal(h[at(2, 80)], 0);
});
test('alpha preserved for chrome and plastic', () => {
  const a = bars();
  for (const t of ['chrome', 'plastic']) { const o = M.shade(a, W, H, 30, mat(t)); for (let i = 0; i < a.length; i++) if (o[i * 4 + 3] !== a[i]) assert.fail(t + ' alpha at ' + i); }
});
test('chrome has range', () => {
  const o = M.shade(bars(), W, H, 30, mat('chrome'));
  let lo = 255, hi = 0;
  for (let y = 50; y < 110; y++) { const i = at(100, y) * 4, l = 0.3 * o[i] + 0.59 * o[i + 1] + 0.11 * o[i + 2]; lo = Math.min(lo, l); hi = Math.max(hi, l); }
  assert.ok(hi - lo > 150, `range ${lo}..${hi}`);
});
test('plastic keeps hue', () => {
  const a = bars(), o = M.shade(a, W, H, 30, mat('plastic', { tint: '#ff0000' }));
  let r = 0, g = 0; for (let i = 0; i < a.length; i++) if (a[i]) { r += o[i * 4]; g += o[i * 4 + 1]; }
  assert.ok(r > 2 * g, `r ${r} g ${g}`);
});
test('liquid pools', () => {
  const a = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) for (let x = 10; x < W - 10; x++) if ((y >= 40 && y < 56) || (y >= 62 && y < 78)) a[y * W + x] = 255;
  const o = M.shade(a, W, H, 30, mat('liquid'));
  assert.ok(o[at(100, 59) * 4 + 3] > 128, 'gap alpha ' + o[at(100, 59) * 4 + 3]);
  assert.equal(o[at(100, 5) * 4 + 3], 0);
});
test('none is flat ink', () => {
  const a = bars(), o = M.shade(a, W, H, 30, mat('none'));
  const i = at(100, 80) * 4; assert.deepEqual([o[i], o[i + 1], o[i + 2], o[i + 3]], [17, 17, 17, 255]);
});
test('speed', () => {
  const w = 1200, h = 400, a = new Uint8ClampedArray(w * h);
  for (let y = 60; y < 340; y++) for (let x = 40; x < w - 40; x++) if (((x >> 6) & 1) || (y > 150 && y < 200)) a[y * w + x] = 255;
  const t0 = performance.now(); M.shade(a, w, h, 30, mat('chrome')); const dt = performance.now() - t0;
  assert.ok(dt < 1500, dt + ' ms');
});
test('roughness blurs the reflection', () => {
  const a = bars(), span = o => { let lo = 255, hi = 0; for (let y = 55; y < 105; y++) { const l = o[at(100, y) * 4 + 1]; lo = Math.min(lo, l); hi = Math.max(hi, l); } return hi - lo; };
  const sharp = span(M.shade(a, W, H, 30, mat('chrome'))), dull = span(M.shade(a, W, H, 30, mat('chrome', { rough: 0.9 })));
  assert.ok(dull < sharp * 0.6, `sharp ${sharp} dull ${dull}`);
});
test('metal tints its reflection', () => {
  const a = bars(), ratio = o => { let r = 0, b = 0; for (let i = 0; i < a.length; i++) if (a[i]) { r += o[i * 4]; b += o[i * 4 + 2]; } return r / b; };
  const gold = ratio(M.shade(a, W, H, 30, mat('chrome', { tint: '#ffb020' })));
  assert.ok(gold > 1.6, 'gold r/b ' + gold);
});
test('polycarbon is see-through, deeper where thick, keeps hue', () => {
  const a = bars(), o = M.shade(a, W, H, 30, mat('polycarbon', { tint: '#ff6000' }));
  const al = (x, y) => o[at(x, y) * 4 + 3];
  assert.ok(al(100, 20) < 230 && al(100, 20) > 100, 'thin alpha ' + al(100, 20));
  assert.ok(al(100, 80) > al(100, 20) - 10, 'thick ' + al(100, 80) + ' thin ' + al(100, 20));
  assert.equal(al(100, 5), 0);
  const i = at(100, 85) * 4; assert.ok(o[i] > 1.5 * o[i + 2], `r ${o[i]} b ${o[i + 2]}`);
});
test('light height: unset is the old 50 degrees exactly; a higher light brightens the flat top', () => {
  const a = bars(), base = M.shade(a, W, H, 30, mat('plastic')), same = M.shade(a, W, H, 30, mat('plastic', { lightH: 50 * Math.PI / 180 }));
  for (let i = 0; i < base.length; i++) if (base[i] !== same[i]) assert.fail('50 degrees differs from unset at ' + i);
  const lum = o => { const i = at(100, 80) * 4; return o[i] + o[i + 1] + o[i + 2]; };
  const high = M.shade(a, W, H, 30, mat('plastic', { lightH: 80 * Math.PI / 180 })), low = M.shade(a, W, H, 30, mat('plastic', { lightH: 20 * Math.PI / 180 }));
  assert.ok(lum(high) > lum(low) + 10, 'top face: high ' + lum(high) + ' low ' + lum(low));
});

/* ----- Growth surfaces: part heights and creases, Gel (glow), Bone, stipple ----- */
const crypto = require('node:crypto');
const ringBar = () => { const W2 = 140, H2 = 90, a = new Uint8ClampedArray(W2 * H2); for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { const r = Math.hypot(x - 70, y - 45); if (Math.abs(r - 30) <= 9 || (y > 40 && y < 50 && x > 20 && x < 120)) a[y * W2 + x] = 255; } return a; };
const sha = px => crypto.createHash('sha1').update(Buffer.from(px)).digest('hex').slice(0, 16);
// recorded from material.js before the Growth surfaces were added (liquid left out: it became clear water on purpose)
const GOLDEN = { chrome: 'e3e12871173382ce', plastic: 'a65b716f4f434195', polycarbon: '3763574137564f41', pencil: '3ab5d5505fd1eb44' };
test('no extra, no stipple: every existing material renders as before', () => {
  for (const t of Object.keys(GOLDEN)) assert.equal(sha(M.shade(ringBar(), 140, 90, 20, { ...M.PRESETS[t], type: t })), GOLDEN[t], t);
});
// two tubes crossing at right angles in 120 x 120; the mask is their union
const crossMask = () => { const a = new Uint8ClampedArray(120 * 120); for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) if (Math.abs(y - 60) <= 12 || Math.abs(x - 60) <= 12) a[y * 120 + x] = 255; return a; };
const crossOps = () => [{ kind: 'bone', profile: { type: 'tube', h: 12, w: 24, along: [0, 60, 120, 60] } }, { kind: 'bone', profile: { type: 'tube', h: 12, w: 24, along: [60, 0, 60, 120] } }];
test('crossing parts leave a crease along the seam', () => {
  const H2 = M.heightWithParts(crossMask(), 120, 120, 20, crossOps());
  // on the diagonal through the crossing the two tubes are equally high: a valley there, compared with just off it
  const seam = H2[(60 + 8) * 120 + 60 + 8], off = H2[(60 + 8) * 120 + 60 + 2];
  assert.ok(seam < off - 0.5, `${seam} vs ${off}`);
});
test('part heights stay inside the ink', () => {
  const m = crossMask(), H2 = M.heightWithParts(m, 120, 120, 20, crossOps());
  for (let i = 0; i < m.length; i++) if (!m[i]) assert.equal(H2[i], 0);
});
test('gel glows outside the shape, in its own colour', () => {
  const a = new Uint8ClampedArray(120 * 80); for (let y = 30; y < 50; y++) for (let x = 30; x < 90; x++) a[y * 120 + x] = 255;
  const px = M.shade(a, 120, 80, 20, { ...M.PRESETS.gel, type: 'gel', glow: 0.6 }), o = (52 * 120 + 60) * 4;
  assert.ok(px[o + 3] > 0 && px[o + 1] > px[o], 'green glow just under the bar');
  assert.equal(px[(2 * 120 + 2) * 4 + 3], 0, 'nothing far away');
});
test('stipple gives only ink or nothing, more ink in shadow', () => {
  const px = M.shade(ringBar(), 140, 90, 20, { ...M.PRESETS.bone, type: 'bone', stipple: { on: true, dot: 0.6, contrast: 1 } });
  let ok = true; for (let i = 3; i < px.length; i += 4) if (px[i] !== 0 && px[i] !== 255) ok = false;
  assert.ok(ok);
  const lit = M.shade(ringBar(), 140, 90, 20, { ...M.PRESETS.bone, type: 'bone' });
  // (bone is pale: compare its darkest quarter with its brightest quarter, not fixed levels)
  const Ls = []; for (let i = 0; i < lit.length; i += 4) if (lit[i + 3] >= 128) Ls.push(lit[i]);
  Ls.sort((a, b) => a - b);
  const q1 = Ls[Ls.length >> 2], q3 = Ls[(Ls.length * 3) >> 2];
  let darkInk = 0, darkN = 0, brightInk = 0, brightN = 0;
  for (let i = 0; i < px.length; i += 4) { if (lit[i + 3] < 128) continue; const L = lit[i]; if (L <= q1) { darkN++; darkInk += px[i + 3] > 0; } else if (L >= q3) { brightN++; brightInk += px[i + 3] > 0; } }
  assert.ok(darkN && brightN && darkInk / darkN > brightInk / brightN + 0.2, `${darkInk}/${darkN} ${brightInk}/${brightN}`);
});
test('gel and bone follow the light height', () => {
  for (const t of ['gel', 'bone']) {
    const lo = M.shade(bars(), W, H, 30, mat(t, { lightH: 20 * Math.PI / 180 })), hi = M.shade(bars(), W, H, 30, mat(t, { lightH: 80 * Math.PI / 180 }));
    assert.notEqual(sha(lo), sha(hi), t);
  }
});
test('padFor: 1.2 for the old materials, more for glow and reach', () => {
  assert.equal(M.padFor({ type: 'chrome' }, 0), 1.2);
  assert.ok(M.padFor({ type: 'gel', glow: 0.6 }, 0) > 1.2);
  assert.ok(M.padFor({ type: 'chrome' }, 3) >= 3);
});

/* ----- Liquid (clear water), Gel (jelly), Acrylic ----- */
test('liquid is clear water: see-through inside, dark at its edge; gel is nearly solid', () => {
  const a = bars(), tint = { tint: '#1ed82a' }, water = M.shade(a, W, H, 30, mat('liquid', tint)), gel = M.shade(a, W, H, 30, mat('gel', tint));
  const al = (o, x, y) => o[at(x, y) * 4 + 3];
  assert.ok(al(water, 100, 80) < 120, 'water middle alpha ' + al(water, 100, 80));
  assert.ok(al(gel, 100, 80) > 200, 'gel middle alpha ' + al(gel, 100, 80));
  const lum = (o, x, y) => { const i = at(x, y) * 4; return o[i] + o[i + 1] + o[i + 2]; };
  assert.ok(lum(water, 100, 49) < 200 && al(water, 100, 49) > 120, 'water edge dark ' + lum(water, 100, 49) + ' alpha ' + al(water, 100, 49));
});
test('acrylic: pale see-through face, walls past the ink away from the light, keeps hue', () => {
  const a = bars(), o = M.shade(a, W, H, 30, mat('acrylic', { tint: '#86e01a', light: -Math.PI / 2 }));   // light from above: walls go down
  const al = (x, y) => o[at(x, y) * 4 + 3];
  assert.ok(al(100, 80) > 40 && al(100, 80) < 160, 'face alpha ' + al(100, 80));
  assert.ok(al(100, 112) > 120, 'wall under the thick bar ' + al(100, 112));
  assert.equal(al(100, 8), 0, 'nothing above (toward the light)');
  const i = at(100, 112) * 4; assert.ok(o[i + 1] > o[i] && o[i + 1] > 1.5 * o[i + 2], 'green wall ' + [o[i], o[i + 1], o[i + 2]]);
  assert.ok(M.padFor({ type: 'acrylic' }, 0) >= 1.2);
});
test('gel and bone keep their part heights (a non-water material must not rebuild the plain height map)', () => {
  const plain = M.shade(crossMask(), 120, 120, 20, { ...M.PRESETS.gel, type: 'gel' }), parts = M.shade(crossMask(), 120, 120, 20, { ...M.PRESETS.gel, type: 'gel' }, { heightOps: crossOps() });
  assert.notEqual(sha(plain), sha(parts));
});
test('liquid: an offset map for the backdrop, pointing inward (a lens); none at distortion 0', () => {
  const a = bars(), o = M.shade(a, W, H, 30, mat('liquid')), r = o.refract;
  assert.ok(r && r.w === W && r.h === H, 'refract map');
  assert.ok(r.dy[at(100, 60) ] > 0.5 && r.dy[at(100, 100)] < -0.5, 'toward the middle: ' + r.dy[at(100, 60)] + ' ' + r.dy[at(100, 100)]);
  assert.equal(M.shade(a, W, H, 30, mat('liquid', { refract: 0 })).refract, undefined);
  const src = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { src[i * 4] = (i % W) & 255; src[i * 4 + 3] = 255; }
  const bent = M.refractOver(src, r);
  assert.equal(bent[at(100, 5) * 4 + 3], 0, 'nothing outside the water');
  assert.ok(bent[at(100, 80) * 4 + 3] > 200, 'inside: the backdrop');
});
test('thin film tints only a little, and only with the toggle', () => {
  const a = bars(), off = M.shade(a, W, H, 30, mat('liquid')), on = M.shade(a, W, H, 30, mat('liquid', { film: true }));
  assert.notEqual(sha(off), sha(on));
  let most = 0; for (let i = 0; i < W * H; i++) if (off[i * 4 + 3]) for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs(on[i * 4 + c] - off[i * 4 + c]));
  assert.ok(most < 70, 'subtle: largest change ' + most);
});
test('liquid: no dark blot where one letter\'s own strokes meet (only joins between separate pieces mirror the dark room)', () => {
  const a = new Uint8ClampedArray(W * H);      // a V: two strokes of one piece meeting at a sharp inner corner
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = Math.min(Math.abs((x - 100) - (y - 100) * 0.6), Math.abs((x - 100) + (y - 100) * 0.6)); if (d < 9 && y > 15 && y < 105) a[y * W + x] = 255; }
  const o = M.shade(a, W, H, 30, mat('liquid', { refract: 0 }));
  let dark = 0; for (let y = 60; y < 100; y++) for (let x = 85; x < 116; x++) { const i = (y * W + x) * 4; if (o[i + 3] > 200 && o[i] + o[i + 1] + o[i + 2] < 150) dark++; }
  assert.ok(dark < 25, 'dark pixels in the crotch: ' + dark);
});
test('real materials: each renders inside the ink, keeps its colour, and has a texture', () => {
  const a = bars();
  for (const t of Object.keys(M.REAL)) {
    const o = M.shade(a, W, H, 30, mat(t));
    for (let i = 0; i < a.length; i++) {
      if (!a[i]) assert.equal(o[i * 4 + 3], 0, t + ' paints outside the ink');
      else if (t !== 'jade') assert.equal(o[i * 4 + 3], a[i], t + ' alpha');
    }
    // texture: neighbouring pixels along the thick bar's flat-lit middle row differ (a plain dome would be smooth)
    let rough = 0; for (let x = 30; x < 170; x++) rough += Math.abs(o[at(x, 80) * 4 + 1] - o[at(x + 1, 80) * 4 + 1]);
    assert.ok(rough > 20, t + ' texture ' + rough);
    const red = M.shade(a, W, H, 30, mat(t, { tint: '#d01010' }));
    let r = 0, g = 0; for (let i = 0; i < a.length; i++) if (a[i]) { r += red[i * 4]; g += red[i * 4 + 1]; }
    assert.ok(r > 1.3 * g, `${t} keeps a red tint: r ${r} g ${g}`);
  }
});
test('real materials: texture scale changes the pattern; same input same picture', () => {
  const a = bars(), s = x => sha(M.shade(a, W, H, 30, mat('marble', { scale: x })));
  assert.equal(s(0.5), s(0.5));
  assert.notEqual(s(0.2), s(0.8));
});
test('acrylic and gel tint what is behind them: white turns the colour, black stays black', () => {
  const a = bars();
  for (const [t, tint] of [['acrylic', '#86e01a'], ['gel', '#ff3d6e']]) {
    const o = M.shade(a, W, H, 30, mat(t, { tint })), r = o.refract;
    assert.ok(r && r.mul, t + ': transmission map');
    const src = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const v = (i % W) < 100 ? 255 : 0; src[i * 4] = src[i * 4 + 1] = src[i * 4 + 2] = v; src[i * 4 + 3] = 255; }
    const out = M.refractOver(src, r), w = at(60, 80) * 4, k = at(150, 80) * 4;
    const hex = tint.match(/\w\w/g).map(h => parseInt(h, 16)), top = hex.indexOf(Math.max(...hex)), low = hex.indexOf(Math.min(...hex));
    assert.ok(out[w + top] > out[w + low] + 60, t + ': white behind takes the colour ' + [out[w], out[w + 1], out[w + 2]]);
    assert.ok(out[k] + out[k + 1] + out[k + 2] < 40, t + ': black behind stays black');
  }
});

test('given normals (a Volume\'s surface) are shaded in place of the height field\'s', () => {
  // a 60 x 60 square; its given normals face left (toward a light from the left: -x) or right, tipped toward the viewer
  const w = 80, h = 80, a = new Uint8ClampedArray(w * h);
  for (let y = 10; y < 70; y++) for (let x = 10; x < 70; x++) a[y * w + x] = 255;
  const facing = nx => { const n = new Uint8ClampedArray(w * h * 4), z = Math.sqrt(1 - nx * nx); for (let i = 0; i < w * h; i++) if (a[i]) { n[i * 4] = Math.round((nx + 1) * 127.5); n[i * 4 + 1] = 128; n[i * 4 + 2] = Math.round((z + 1) * 127.5); n[i * 4 + 3] = 255; } return n; };
  const lum = out => { let s = 0; for (let y = 30; y < 50; y++) for (let x = 30; x < 50; x++) { const o = (y * w + x) * 4; s += out[o] + out[o + 1] + out[o + 2]; } return s; };
  for (const type of ['plastic', 'gold', 'rock']) {
    const m = { ...mat(type), light: Math.PI, lightH: 30 * Math.PI / 180 };      // (light from the left, low)
    const left = M.shade(a, w, h, 30, m, { normals: facing(-0.8) }), right = M.shade(a, w, h, 30, m, { normals: facing(0.8) }), none = M.shade(a, w, h, 30, m);
    assert.ok(lum(left) > lum(right) * 1.15, `${type}: a face turned toward the light is not brighter: ${lum(left)} vs ${lum(right)}`);
    assert.notDeepStrictEqual(Array.from(left.slice(0, 4 * w * h)), Array.from(none), `${type}: the given normals were not used`);
  }
  // a wrong-sized array is ignored: the same as none
  const m = mat('plastic');
  assert.deepStrictEqual(Array.from(M.shade(a, w, h, 30, m, { normals: new Uint8ClampedArray(8) })), Array.from(M.shade(a, w, h, 30, m)));
});
