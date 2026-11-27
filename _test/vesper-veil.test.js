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

test('a stroke is a tapering strand with thorns, drawn the same twice', () => {
  const a = line(0, 0, 24, 0, 7);
  const once = draw([a]);
  assert.deepEqual(once, draw([a]));
  const cs = once.flatMap(p => p.contours);
  assert.ok(cs.every(c => c.every(s => s.slice(1).every(Number.isFinite))));
  // the strand at its middle, nothing at its needle ends' sides, thorns standing off it
  assert.ok(ink(once, 12, 0));
  assert.ok(!ink(once, 0.2, 0.06) && !ink(once, 23.8, 0.06));
  const ys = cs.flatMap(c => pts(c).map(p => Math.abs(p[1])));
  assert.ok(Math.max(...ys) > 0.15 && Math.max(...ys) < 1.5, 'thorns: ' + Math.max(...ys));
});

test('two strokes running side by side stay apart', () => {
  const a = line(0, 0, 14, 0, 7), b = line(0, 0.5, 14, 0.5, 19);
  const both = draw([a, b]);
  let open = 0, all = 0;
  for (let x = 3; x <= 11; x += 0.05) { all++; if (!ink(both, x, 0.25)) open++; }
  assert.ok(open > all * 0.6, 'open between them: ' + open + ' of ' + all);
});

test('strokes that converge are webbed in the angle between them, with a window', () => {
  const a = line(0, 0, 12, 0, 7), b = line(0, 3, 9, 0.1, 19);
  const apart = [...draw([a]), ...draw([b])], together = draw([a, b]);
  let added = 0, open = 0;
  for (let x = 4; x <= 8.8; x += 0.05) for (let y = 0.1; y < 0.1 + (9 - x) / 3; y += 0.05) {
    if (ink(together, x, y) && !ink(apart, x, y)) added++;
  }
  assert.ok(added > 30, 'web: ' + added);
  assert.ok(together.some(p => p.contours.some(c => { const q = pts(c); let ar = 0; for (let i = 0; i < q.length; i++) { const [x0, y0] = q[i], [x1, y1] = q[(i + 1) % q.length]; ar += x0 * y1 - x1 * y0; } return ar < 0; })), 'a window');
});

test('a distant stroke leaves a stroke as it was', () => {
  const a = line(0, 0, 11, 0, 7);
  const alone = draw([a]).find(p => p.order === 0);
  assert.deepEqual(draw([a, line(0, 9, 11, 9, 19)]).find(p => p.order === 0), alone);
});

test('a crossing stroke is webbed into the strand where they cross', () => {
  const a = line(0, 0, 20, 0, 7), b = line(10, -3, 10, 3, 19);
  const apart = [...draw([a]), ...draw([b])], together = draw([a, b]);
  const near = [];
  for (let dx = -0.6; dx <= 0.6; dx += 0.05) for (const dy of [-0.2, 0.2, -0.3, 0.3]) near.push([10 + dx, dy]);
  assert.ok(near.some(([x, y]) => ink(together, x, y) && !ink(apart, x, y)));
});

test('settings change the drawing, deterministically', () => {
  const curved = { ...line(0, 0, 22, 0, 27), pts: Array.from({ length: 121 }, (_, i) => { const t = i / 120; return [22 * t, 2.4 * Math.sin(t * 7)]; }).flat() };
  const withParam = (k, v) => {
    const preset = JSON.parse(JSON.stringify(brush));
    preset.nodes.find(n => n.type === 'thornlace').params[k] = v;
    return draw([curved], [preset]);
  };
  for (const [k, a, b] of [['flow', 0, 1], ['weight', 0.6, 1.6], ['reach', 0.5, 2], ['thorns', 0, 2], ['taper', 0, 1]]) {
    assert.notDeepEqual(withParam(k, a), withParam(k, b), k);
    assert.deepEqual(withParam(k, b), withParam(k, b), k);
  }
});
