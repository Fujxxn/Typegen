// seethru.js: backdrop estimate and see-through cover, on made-up photos of known glass on known backdrops
const test = require('node:test'), assert = require('node:assert');
const S = require('../seethru.js');

// a photo: backdrop fn(x, y) -> [r, g, b], with things laid over it: { inside(x, y), F: [r, g, b], a }
function photo(w, h, back, things, noise = 0, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5) * 2;
  const px = new Uint8ClampedArray(w * h * 4), truth = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, B = back(x, y);
    let c = B.slice(), a = 0;
    for (const t of things) if (t.inside(x, y)) { c = c.map((v, k) => t.a * t.F[k] + (1 - t.a) * v); a = 1 - (1 - a) * (1 - t.a); }
    for (let k = 0; k < 3; k++) px[i + k] = c[k] + noise * rnd();
    px[i + 3] = 255; truth[y * w + x] = a;
  }
  return { px, truth, w, h };
}
const disc = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const box = (x0, y0, x1, y1) => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
const alphaAt = (out, w, x, y) => out[(y * w + x) * 4 + 3] / 255;

test('plain white: the backdrop goes, a grey glass film stays at its own cover', () => {
  const p = photo(200, 150, () => [245, 245, 245], [{ inside: disc(100, 75, 40), F: [20, 30, 30], a: 0.25 }], 2);
  const an = S.backdrop(p.px, p.w, p.h);
  const out = S.apply(p.px, p.w, p.h, an);
  assert.ok(alphaAt(out, p.w, 10, 10) === 0, 'corner backdrop gone');
  assert.ok(alphaAt(out, p.w, 190, 140) === 0, 'other corner gone');
  const a = alphaAt(out, p.w, 100, 75);
  assert.ok(a > 0.15 && a < 0.35, 'glass cover near 0.25: ' + a);
  const i = (75 * p.w + 100) * 4;
  assert.ok(out[i] < 90, 'the film is dark: ' + out[i]);
});

test('a gradient backdrop is followed, so its far side does not show as cover', () => {
  const back = (x, y) => [120 + x * 0.5, 140 + y * 0.4, 200 - x * 0.2];
  const p = photo(240, 160, back, [{ inside: box(90, 50, 150, 110), F: [255, 255, 255], a: 0.4 }], 1.5);
  const an = S.backdrop(p.px, p.w, p.h);
  const out = S.apply(p.px, p.w, p.h, an);
  for (const [x, y] of [[5, 5], [234, 5], [5, 154], [234, 154], [120, 20], [40, 80]]) assert.equal(alphaAt(out, p.w, x, y), 0, `backdrop at ${x},${y}`);
  const a = alphaAt(out, p.w, 120, 80);
  assert.ok(a > 0.3 && a < 0.5, 'white highlight cover near 0.4: ' + a);
  // laid back over its own backdrop, the result gives the photo again
  const i = (80 * p.w + 120) * 4, B = back(120, 80);
  for (let k = 0; k < 3; k++) {
    const again = out[i + 3] / 255 * out[i + k] + (1 - out[i + 3] / 255) * B[k];
    assert.ok(Math.abs(again - p.px[i + k]) < 8, `channel ${k}: ${again} vs ${p.px[i + k]}`);
  }
});

test('glass enclosed by dark edges: its clear middle is not taken for backdrop, a solid label stays solid', () => {
  const p = photo(200, 200, () => [235, 235, 230], [
    { inside: (x, y) => disc(100, 100, 60)(x, y) && !disc(100, 100, 54)(x, y), F: [40, 50, 45], a: 0.85 },      // the rim
    { inside: disc(100, 100, 54), F: [60, 90, 70], a: 0.12 },                                                      // the clear body, tinted
    { inside: box(80, 110, 120, 130), F: [200, 30, 30], a: 1 },                                                    // a label
  ], 2);
  const an = S.backdrop(p.px, p.w, p.h);
  const out = S.apply(p.px, p.w, p.h, an);
  assert.equal(alphaAt(out, p.w, 15, 15), 0);
  const body = alphaAt(out, p.w, 100, 80);
  assert.ok(body > 0.04 && body < 0.25, 'tinted body is faint but there: ' + body);
  assert.ok(alphaAt(out, p.w, 100, 120) > 0.8, 'label nearly solid (a saturated red on a light backdrop is explained by 87 % cover)');
  assert.ok(alphaAt(S.apply(p.px, p.w, p.h, an, { solid: 0.1 }), p.w, 100, 120) > 0.97, 'and solid with a little Solid');
  assert.ok(alphaAt(out, p.w, 100, 43) > 0.6, 'rim strong');
});

test('the thing touching the picture edge does not bend the backdrop', () => {
  const p = photo(200, 150, () => [250, 250, 250], [{ inside: box(60, 90, 140, 150), F: [30, 30, 30], a: 0.5 }], 1);
  const an = S.backdrop(p.px, p.w, p.h);
  const out = S.apply(p.px, p.w, p.h, an);
  assert.equal(alphaAt(out, p.w, 20, 140), 0, 'backdrop beside it on the bottom edge');
  const a = alphaAt(out, p.w, 100, 140);
  assert.ok(a > 0.4 && a < 0.6, 'cover near 0.5 at the edge: ' + a);
});

test('solid pulls faint parts up; tol drops faint parts', () => {
  const p = photo(120, 120, () => [240, 240, 240], [{ inside: disc(60, 60, 30), F: [0, 0, 0], a: 0.1 }]);
  const an = S.backdrop(p.px, p.w, p.h);
  const base = alphaAt(S.apply(p.px, p.w, p.h, an), p.w, 60, 60);
  assert.ok(alphaAt(S.apply(p.px, p.w, p.h, an, { solid: 0.5 }), p.w, 60, 60) > base * 2, 'solid raises it');
  assert.equal(alphaAt(S.apply(p.px, p.w, p.h, an, { tol: 40 }), p.w, 60, 60), 0, 'tol above it removes it');
});
