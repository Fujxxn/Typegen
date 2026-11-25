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

// downloading: a stand-in for the store and the network
function withNet(V, reply) {
  const files = new Map(), asked = [];
  Object.assign(V.cache, { has: async u => files.has(u), keep: async (u, body) => { files.set(u, body.byteLength); }, clear: async b => { for (const k of [...files.keys()]) if (k.startsWith(b)) files.delete(k); } });
  const was = global.fetch;
  global.fetch = async (url, o) => { asked.push(url); return reply(url, o.signal); };
  return { files, asked, done: () => { global.fetch = was; } };
}
const body = (chunks, then) => new Response(new ReadableStream({ async start(c) { for (const n of chunks) c.enqueue(new Uint8Array(n)); if (then) await then(c); else c.close(); } }));
const ROW = { id: 'Xenova/slimsam-77-uniform', rev: 'r' }, sizeOfFile = (V, url) => V.FILES[ROW.id].wasm[url.split('/resolve/r/')[1]] || 10;

test('every model that is run has its files listed, with their sizes', () => {
  const V = load('');
  for (const t of ['depth', 'selectEmbed', 'cutout', 'erase']) for (const row of [V.MODELS[t], V.MODELS[t].lite].filter(Boolean)) {
    const by = V.FILES[row.id];
    assert.ok(by, t + ': no files of ' + row.id);
    for (const d in by) assert.ok(Object.entries(by[d]).some(([f, n]) => /onnx/.test(f) && n > 1e6), row.id + ' ' + d);
  }
});
test('a model is fetched once, its job says how much has come, and goes when it is in use', async () => {
  const V = load(''), net = withNet(V, url => body([sizeOfFile(V, url)])), said = [];
  V.onDownload(() => said.push((V.jobs.get('selectEmbed') || {}).stage));
  try {
    await V.getModel('selectEmbed', ROW, 'wasm');
    const j = V.jobs.get('selectEmbed');
    assert.equal(net.files.size, 4); assert.equal(j.stage, 'start'); assert.equal(j.total, 23276014 + 16557892); assert.ok(j.got >= j.total && j.fetched);
    assert.equal(said[0], 'download'); assert.ok(V.loading('selectEmbed'));
    await V.getModel('selectEmbed', ROW, 'wasm');
    assert.equal(net.asked.length, 4); assert.equal(V.jobs.get('selectEmbed').fetched, false);
    await V.loadOnce('selectEmbed', async () => 1);
    await new Promise(r => setTimeout(r));
    assert.equal(V.jobs.size, 0); assert.equal(V.loading('selectEmbed'), null);
  } finally { net.done(); }
});
for (const [what, reply, why] of [
  ['stops coming', (V, url, sig) => body([1000], () => new Promise((res, rej) => sig.addEventListener('abort', () => rej(new Error('aborted'))))), /no data for/],
  ['is dropped', () => body([1000], async c => c.error(new TypeError('network error'))), /connection was lost/],
  ['ends early', () => body([1000]), /only 0 of/],
  ['is refused', () => new Response('', { status: 503 }), /answered 503/],
]) test('a file that ' + what + ': the model is deleted, not asked for again until Restart, then fetched anew', async () => {
  const V = load(''), other = 'https://huggingface.co/else/resolve/r/x';
  let bad = true;
  const net = withNet(V, (url, sig) => (bad && /decoder/.test(url) ? reply(V, url, sig) : body([sizeOfFile(V, url)])));
  net.files.set(other, 1); V.stall = 60;
  try {
    await assert.rejects(V.loadOnce('selectEmbed', dev => V.getModel('selectEmbed', ROW, dev)), e => e.name === 'DownloadError' && why.test(e.message));
    assert.deepEqual([...net.files.keys()], [other], 'left behind');
    const j = V.jobs.get('selectEmbed');
    assert.ok(j.stage === 'failed' && why.test(j.why) && j.show);
    assert.equal(V.loading('selectEmbed'), null);
    const n = net.asked.length;
    j.show = false;
    await assert.rejects(V.run('selectEmbed', {}, { quiet: true }), e => e.name === 'DownloadError');
    assert.equal(j.show, false, 'a hover brings the closed card back');
    await assert.rejects(V.run('selectEmbed', {}), e => e.name === 'DownloadError');
    assert.ok(j.show && net.asked.length === n, 'asked again by itself');
    assert.equal(await V.restart('selectEmbed'), false, 'still failing');
    bad = false;
    assert.equal(await V.restart('selectEmbed'), true);
    assert.equal(net.files.size, 5); assert.equal(V.jobs.size, 0);
  } finally { net.done(); }
});
