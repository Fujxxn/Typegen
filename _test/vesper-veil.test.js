// Vesper Veil (thornlace node): lace masses with windows, corridors that web neighbouring strokes, determinism.
// node --test _test/vesper-veil.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const window = {};
const scope = vm.createContext({ window });
for (const file of ['helpers.js', 'brushes.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), scope);
}
const engine = window.TGBrush(window.TGHelpers());
const brush = engine.defaultBrushes().find(b => b.id === 'thornlace');
const line = (x0, y0, x1, y1, seed, w = 0.4) => ({
  brush: brush.id, w, seed,
  pts: Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  }).flat(),
});
const draw = (strokes, brushes = [brush]) => engine.drawGlyph({ strokes, brushes, ui: {} }).pieces;

// on-curve points of a contour (M / L / Q: the last two numbers)
const pts = c => c.map(s => [s[s.length - 2], s[s.length - 1]]);
const area = c => { const p = pts(c); let a = 0; for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; a += x0 * y1 - x1 * y0; } return a / 2; };
// nonzero winding over every contour
function ink(pieces, x, y) {
  let winding = 0;
  for (const { contours } of pieces) for (const c of contours) {
    const p = pts(c);
    for (let i = 0; i < p.length; i++) {
      const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
      if ((ay > y) === (by > y)) continue;
      if (x < ax + (bx - ax) * (y - ay) / (by - ay)) winding += by > ay ? 1 : -1;
    }
  }
  return winding !== 0;
}

test('a long stroke grows lace masses pierced by windows, and draws the same twice', () => {
  const a = line(0, 0, 24, 0, 7);
  const once = draw([a]);
  assert.deepEqual(once, draw([a]));
  const cs = once.flatMap(p => p.contours);
  assert.ok(cs.length > 3);
  assert.ok(cs.every(c => c.every(s => s.slice(1).every(Number.isFinite))));
  assert.ok(cs.filter(c => area(c) < 0).length >= 3, 'windows');
  // reaches well past the spine (masses, thorns, blades) but not beyond a few stroke widths
  const ys = cs.flatMap(c => pts(c).map(p => p[1]));
  assert.ok(Math.max(...ys.map(Math.abs)) > 0.5 && Math.max(...ys.map(Math.abs)) < 4);
});

test('two strokes running side by side are webbed together, with windows in the web', () => {
  const a = line(0, 0, 14, 0, 7), b = line(0, 0.5, 14, 0.5, 19);
  const solo = [...draw([a]), ...draw([b])], together = draw([a, b]);
  // coverage of the gap between the two spines: more ink than the two strokes drawn apart, but not all of it
  let alone = 0, webbed = 0, all = 0;
  for (let x = 3; x <= 11; x += 0.05) for (let y = 0.1; y <= 0.4; y += 0.05) {
    all++;
    if (ink(solo, x, y)) alone++;
    if (ink(together, x, y)) webbed++;
  }
  assert.ok(webbed > alone * 1.15 && webbed > all * 0.4, 'web between them: ' + webbed + ' of ' + all + ' (apart ' + alone + ')');
  const open = all - webbed;
  assert.ok(open > 0, 'a window in the web');
});

test('a distant stroke leaves a stroke as it was', () => {
  const a = line(0, 0, 11, 0, 7);
  const alone = draw([a]).find(p => p.order === 0);
  assert.deepEqual(draw([a, line(0, 9, 11, 9, 19)]).find(p => p.order === 0), alone);
});

test('a crossing stroke is webbed into the spine where they cross', () => {
  const a = line(0, 0, 20, 0, 7), b = line(10, -3, 10, 3, 19);
  const apart = [...draw([a]), ...draw([b])], together = draw([a, b]);
  const near = [];
  for (let dx = -0.5; dx <= 0.5; dx += 0.05) for (const dy of [-0.18, 0.18]) near.push([10 + dx, dy]);
  assert.ok(near.some(([x, y]) => ink(together, x, y) && !ink(apart, x, y)));
});

test('settings change the drawing, deterministically', () => {
  const curved = { ...line(0, 0, 22, 0, 27), pts: Array.from({ length: 121 }, (_, i) => { const t = i / 120; return [22 * t, 2.4 * Math.sin(t * 7)]; }).flat() };
  const withParam = (k, v) => {
    const preset = JSON.parse(JSON.stringify(brush));
    preset.nodes.find(n => n.type === 'thornlace').params[k] = v;
    return draw([curved], [preset]);
  };
  for (const [k, a, b] of [['flow', 0, 1], ['lace', 0, 1], ['reach', 0.5, 2], ['thorns', 0, 2]]) {
    assert.notDeepEqual(withParam(k, a), withParam(k, b), k);
    assert.deepEqual(withParam(k, b), withParam(k, b), k);
  }
});

test('the Seed library shows every cluster card', () => {
  const lib = engine.SEED_LIBS.find(l => l.id === 'vesper.clusters');
  const cards = lib.get();
  assert.equal(cards.length, 10);
  for (const c of cards) assert.ok(c.loops.length >= 1 && c.loops.every(l => l.p.length >= 8 && l.p.every(Number.isFinite)), c.id);
  assert.ok(cards.filter(c => c.loops.length >= 2).length >= 7, 'most cards show their windows');
});
