// TGVolume (volume.js): a traced shape extruded with a bevel; settings cleaned. Run: node --test _test/volume.test.js
const test = require('node:test'), assert = require('node:assert');
global.TGGrowth = require('../growth.js');
global.TGMesh3D = require('../mesh3d.js');
const V = require('../volume.js');

// a 60 x 40 ring (a square with a hole) on a 100 x 80 crop
function ring() {
  const w = 100, h = 80, a = new Uint8ClampedArray(w * h);
  for (let y = 20; y < 60; y++) for (let x = 20; x < 80; x++) if (!(x >= 40 && x < 60 && y >= 30 && y < 50)) a[y * w + x] = 255;
  return { a, w, h };
}
test('clean keeps settings in range and fills defaults', () => {
  assert.deepStrictEqual(V.clean(), V.clean(V.DEF));
  const c = V.clean({ depth: 999, tilt: -500, round: 2.6, side: '#ABCDEF', shine: 'x' });
  assert.strictEqual(c.depth, 200); assert.strictEqual(c.tilt, -180); assert.strictEqual(c.round, 3); assert.strictEqual(c.side, '#abcdef'); assert.strictEqual(c.shine, V.DEF.shine);
  assert.strictEqual(V.clean({ side: 'red' }).side, '');
});
test('orient: spin, tilt, turn are right-handed turns about z, x, y (x right, y up, z toward you)', () => {
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  assert.ok(near(V.orient({ spin: 90, tilt: 0, turn: 0 })(1, 0, 0), [0, 1, 0]));
  assert.ok(near(V.orient({ spin: 0, tilt: 90, turn: 0 })(0, 1, 0), [0, 0, 1]));
  assert.ok(near(V.orient({ spin: 0, tilt: 0, turn: 90 })(0, 0, 1), [1, 0, 0]));
});
test('mesh: extruded to the asked depth, the front face on the crop, the hole kept', () => {
  const { a, w, h } = ring(), m = V.mesh(a, w, h, { depth: 20, bevel: 3, round: 2 });
  assert.ok(m && m.idx.length > 0 && m.idx.length % 3 === 0);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < m.pos.length; i += 3) { x0 = Math.min(x0, m.pos[i]); x1 = Math.max(x1, m.pos[i]); y0 = Math.min(y0, m.pos[i + 1]); y1 = Math.max(y1, m.pos[i + 1]); z0 = Math.min(z0, m.pos[i + 2]); z1 = Math.max(z1, m.pos[i + 2]); }
  const D = 0.2 * 80;      // (100 % is the smaller side when the larger is under 12 times it)
  assert.ok(Math.abs(z1 - z0 - D) < 0.01, 'depth ' + (z1 - z0));
  assert.ok(Math.abs(m.front - D / 2) < 1e-6);
  assert.ok(x0 <= 20.5 && x0 > 20 - 3.5 && x1 >= 79.5 && x1 < 80 + 3.5, 'x ' + x0 + '..' + x1);      // (the bevel grows outward, as Blender's text bevel: by at most the bevel)
  assert.ok(-y1 <= 20.5 && -y1 > 20 - 3.5 && -y0 >= 59.5 && -y0 < 60 + 3.5, 'y ' + y0 + '..' + y1);      // (y up)
  // a side vertex on the hole (its corners at x = 40, y = 30 .. 50; the bevel narrows it a little)
  let hole = false;
  for (let i = 0; i < m.pos.length; i += 3) if (Math.abs(m.pos[i] - 40) < 4 && -m.pos[i + 1] > 28 && -m.pos[i + 1] < 52 && Math.abs(m.nrm[i + 2]) < 0.5) hole = true;
  assert.ok(hole, 'the hole has walls');
});
test('mesh: nothing drawn gives null; no bevel gives flat sides', () => {
  assert.strictEqual(V.mesh(new Uint8ClampedArray(100), 10, 10, {}), null);
  const { a, w, h } = ring(), m = V.mesh(a, w, h, { depth: 10, bevel: 0 });
  for (let i = 2; i < m.nrm.length; i += 3) assert.ok(Math.abs(m.nrm[i]) < 1e-3 || Math.abs(Math.abs(m.nrm[i]) - 1) < 1e-3);
});
test('mesh: a big crop is traced on fewer pixels but keeps its size', () => {
  const w = 2000, h = 1000, a = new Uint8ClampedArray(w * h);
  for (let y = 200; y < 800; y++) for (let x = 300; x < 1700; x++) a[y * w + x] = 255;
  const m = V.mesh(a, w, h, { depth: 10, bevel: 1 }, 400);
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < m.pos.length; i += 3) { x0 = Math.min(x0, m.pos[i]); x1 = Math.max(x1, m.pos[i]); }
  assert.ok(x0 <= 302 && x0 > 300 - 14 && x1 >= 1698 && x1 < 1700 + 14, x0 + '..' + x1);      // (grown by the bevel, 10 px here)
});

test('clean keeps render and surface; drops unknowns; old settings stay as they were', () => {
  const V = require('../volume.js');
  const a = V.clean({ render: 'rendered', surface: 'gold' });
  assert.equal(a.render, 'rendered'); assert.equal(a.surface, 'gold');
  assert.equal(V.clean({ render: 'rendered' }).surface, 'chrome');
  const b = V.clean({ render: 'cycles', surface: 'cheese' });
  assert.ok(!('render' in b) && !('surface' in b), JSON.stringify(b));
  const old = V.clean({ depth: 30 });
  assert.ok(!('render' in old) && !('surface' in old), 'an old Volume gains no keys');
  assert.deepEqual(V.SURFACES, ['chrome', 'darkchrome', 'silver', 'gold', 'neon', 'plastic', 'paint']);
});

test('mesh has uv matching the position formula', () => {
  const { a, w, h } = ring(), m = V.mesh(a, w, h, { depth: 30, bevel: 4, round: 2 });
  assert.ok(m.uv && m.uv.length === m.pos.length / 3 * 2, 'no uv per vertex');
  for (let i = 0; i < m.pos.length / 3; i++) {
    assert.ok(Math.abs(m.uv[2 * i] - m.pos[3 * i] / w) < 1e-6, 'u at ' + i);
    assert.ok(Math.abs(m.uv[2 * i + 1] + m.pos[3 * i + 1] / h) < 1e-6, 'v at ' + i);
  }
});
