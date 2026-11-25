// vision.js: the shared picture-model engine (TGVision) — model table, test modes and the stub outputs the UI scenes rely on
const test = require('node:test'), assert = require('node:assert');
const path = require('node:path');
const FILE = path.join(__dirname, '..', 'vision.js');
function load(search) {                  // a fresh copy of vision.js as if the page's address had this query
  delete require.cache[require.resolve(FILE)];
  global.location = { search };
  try { return require(FILE); } finally { delete global.location; }
}

test('model table: four tasks, commercial-use licences only', () => {
  const V = load('');
  for (const t of ['depth', 'selectEmbed', 'selectMask', 'selectAll', 'cutout', 'erase']) assert.ok(V.MODELS[t], 'no model row for ' + t);
  for (const k in V.MODELS) {
    assert.ok(['Apache-2.0', 'MIT'].includes(V.MODELS[k].licence), k + ' licence ' + V.MODELS[k].licence);
    assert.ok(!/rmbg/i.test(V.MODELS[k].id), k + ' uses RMBG');
    assert.ok(V.MODELS[k].sizeMB > 0, k + ' has no download size');
    assert.match(String(V.MODELS[k].rev), /^[0-9a-f]{40}$/, k + ' is not pinned to a commit');
  }
});

test('modes: ?vision= wins, ?depth= is an alias, ?regress alone turns models off', () => {
  assert.equal(load('?vision=stub').mode, 'stub');
  assert.equal(load('?depth=stub').mode, 'stub');
  assert.equal(load('?regress&depth=fail').mode, 'fail');
  assert.equal(load('?regress').mode, 'off');
  assert.equal(load('').mode, 'model');
  assert.equal(load('?vision=stub-plane-blob').stub, 'plane-blob', 'a stub variant with a dash in its name');
  assert.equal(load('?vision=stub-plane-blob').mode, 'stub');
});

test('off and fail modes reject', async () => {
  await assert.rejects(load('?regress').run('depth', {}), /off/);
  await assert.rejects(load('?vision=fail').run('cutout', {}), /fail/);
});

test('stub cutout: an ellipse in the middle', async () => {
  const m = await load('?vision=stub').run('cutout', { width: 640, height: 480 });
  assert.equal(m.w, 64); assert.equal(m.h, 48);
  assert.equal(m.data[24 * 64 + 32], 255);
  assert.equal(m.data[0], 0);
});

test('stub depth: near at the bottom', async () => {
  const m = await load('?vision=stub').run('depth', {});
  assert.equal(m.w, 64); assert.equal(m.h, 48);
  assert.ok(m.data[0] < m.data[47 * 64]);
});

test('stub select: discs round on points, holes round off points, a box alone fills the box', async () => {
  const V = load('?vision=stub');
  const embed = await V.run('selectEmbed', { width: 100, height: 50 });
  const on = await V.run('selectMask', { embed, points: [{ x: 0.5, y: 0.5, on: true }] });
  assert.equal(on.w, 128); assert.equal(on.h, 64);
  assert.equal(on.data[32 * 128 + 64], 255);
  assert.equal(on.data[0], 0);
  const hole = await V.run('selectMask', { embed, points: [{ x: 0.5, y: 0.5, on: true }, { x: 0.5, y: 0.5, on: false }] });
  assert.equal(hole.data[32 * 128 + 64], 0);
  const box = await V.run('selectMask', { embed, points: [], box: [0, 0, 0.25, 0.5] });
  assert.equal(box.data[10 * 128 + 10], 255);
  assert.equal(box.data[50 * 128 + 100], 0);
});

test('stub select all: two objects with their area and bounds', async () => {
  const V = load('?vision=stub'), embed = await V.run('selectEmbed', { width: 100, height: 50 }), all = await V.run('selectAll', { embed });
  assert.equal(all.length, 2);
  for (const [i, x] of [[0, 32], [1, 96]]) {
    const o = all[i];
    assert.equal(o.area, o.data.reduce((s, v) => s + (v ? 1 : 0), 0));
    assert.ok(Math.abs((o.box[0] + o.box[2]) / 2 - x) <= 1 && o.box[2] - o.box[0] > 30, o.box.join());
  }
});

test('stub erase: the masked part takes the mean colour of the rest', async () => {
  const W = 512, data = new Uint8ClampedArray(W * W * 4), mask = new Uint8ClampedArray(W * W);
  for (let i = 0; i < W * W; i++) { const left = (i % W) < W / 2; data[i * 4] = left ? 200 : 100; data[i * 4 + 3] = 255; }
  for (let y = 200; y < 300; y++) for (let x = 200; x < 300; x++) mask[y * W + x] = 255;
  const out = await load('?vision=stub').run('erase', { image: { data, width: W, height: W }, mask });
  const r = out.data[(250 * W + 250) * 4];
  assert.ok(Math.abs(r - 150) <= 2, 'masked pixel ' + r);
  assert.equal(out.data[(10 * W + 10) * 4], 200, 'an unmasked pixel changed');
});

test('a cancelled stub run rejects with AbortError and reports progress before', async () => {
  const V = load('?vision=stub'), ac = new AbortController(), seen = [];
  const p = V.run('cutout', {}, { signal: ac.signal, onProgress: v => seen.push(v) });
  setTimeout(() => ac.abort(), 120);
  await assert.rejects(p, e => e.name === 'AbortError');
  assert.ok(seen.length > 0, 'no progress before the cancel');
});
