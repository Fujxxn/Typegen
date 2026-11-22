/* Typegen vision engine (TGVision): runs every picture model in the browser — depth, select object, background removal,
   erase — through one loader. transformers.js (onnxruntime-web inside) is loaded on first use from jsDelivr, pinned; each
   model's files are kept in IndexedDB 'typegen-models', which works in the browser and in the desktop program's file://
   page alike, so after the first download it works offline. The graphics card (WebGPU) when there is one, else the
   processor (WASM).
   TGVision.run(task, input, { onProgress, signal }) → Promise. The maths that turns results into masks, normals and planes
   is in vision-math.js; depth's own maths stays in depth.js; the app side is app-vision.js / app-depth.js.
   Test modes: ?vision=stub (fixed outputs, no download), ?vision=fail (every run fails), ?vision=model (the real models in
   a test page). ?depth= is the same flag under its old name. Under ?regress with no flag the models are off.
   Loads in Node too (model table, modes and stubs): _test/vision.test.js.
*/
(function () {
'use strict';

const LIB_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
const query = typeof location !== 'undefined' ? String(location.search || '') : '';
const wanted = (/[?&](?:vision|depth)=(stub(?:-[\w-]+)?|fail|model)\b/.exec(query) || [])[1];
const MODE = wanted ? wanted.replace(/-.*/, '') : (/[?&]regress\b/.test(query) ? 'off' : 'model');
const STUB = wanted && wanted.startsWith('stub-') ? wanted.slice(5) : '';      // (a stub variant: ?vision=stub-plane …)

/* ---------------- the model table ---------------- */
// One row per task. sizeMB is what the first use downloads (shown in its tooltip). The model runs are filled in where
// each feature is built; a task without one fails in model mode with a plain message.
// Each model is pinned to one commit of its repository (rev), so a change upstream can never change what runs here.
const MODELS = {
  depth: { id: 'onnx-community/depth-anything-v2-small', rev: '4472b7362082ad9968fee890ca0f1e5aca36b93d', licence: 'Apache-2.0', sizeMB: 25, dtype: { webgpu: 'fp16', wasm: 'q8' } },
  selectEmbed: { id: 'Xenova/slimsam-77-uniform', rev: '5850ab45f587c112167512ffef949107115e26a0', licence: 'Apache-2.0', sizeMB: 15, dtype: { webgpu: 'fp32', wasm: 'fp32' } },
  selectMask: { id: 'Xenova/slimsam-77-uniform', rev: '5850ab45f587c112167512ffef949107115e26a0', licence: 'Apache-2.0', sizeMB: 0.1, dtype: { webgpu: 'fp32', wasm: 'fp32' } },
  // (BiRefNet lite at 512²: the 1024² export fails on WebGPU here and runs out of memory on WASM; on the processor, in the
  // runtime's worker; its mask is brought up to the picture's size along the photo's own edges by the app)
  cutout: { id: 'studioludens/birefnet-lite-512', rev: '962e67969ec6acec9c19fab76acee4f5e22e990c', licence: 'MIT', sizeMB: 98, dtype: { webgpu: 'fp16', wasm: 'fp16' }, gpu: false },
  // (LaMa has no transformers.js config: its one file is run by onnxruntime-web itself, on the processor, in its worker)
  erase: { id: 'Carve/LaMa-ONNX', rev: 'c3c0c9e468934d62e79c329e35d82dd09ff8c444', file: 'lama_fp32.onnx', licence: 'Apache-2.0', sizeMB: 208, dtype: { webgpu: 'fp32', wasm: 'fp32' }, gpu: false },
};
const RUNS = {};               // task → async (input, ctx) → output, with the real model (registered below and by later work)

/* ---------------- the model's files, in IndexedDB ---------------- */
let modelDbP = null;
function modelDb() {
  return modelDbP || (modelDbP = new Promise((res, rej) => {
    const r = indexedDB.open('typegen-models', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
function modelStore(mode, fn) {
  return modelDb().then(db => new Promise((res, rej) => {
    const t = db.transaction('files', mode), req = fn(t.objectStore('files'));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
  }));
}
const keyOf = req => typeof req === 'string' ? req : req.url;
const cache = {                // what transformers.js wants of a custom cache: match and put
  async match(req) {
    const rec = await modelStore('readonly', s => s.get(keyOf(req))).catch(() => null);
    return rec ? new Response(rec.body, { headers: { 'content-type': rec.type || 'application/octet-stream', 'content-length': String(rec.body.byteLength) } }) : undefined;
  },
  async put(req, resp) {
    const body = resp instanceof ArrayBuffer ? resp : await resp.arrayBuffer();      // (raw bytes too: no extra copy of a large file)
    await modelStore('readwrite', s => s.put({ body, type: resp.headers.get('content-type') || '' }, keyOf(req))).catch(() => {});
  },
};

/* ---------------- loading ---------------- */
let libP = null, gpuP = null;
// the library, set up once to keep its files in IndexedDB
function lib() {
  return libP || (libP = import(LIB_URL).then(m => {
    const env = m.env;
    env.allowLocalModels = false;
    env.useBrowserCache = false;
    env.useCustomCache = true;
    env.customCache = cache;
    env.backends.onnx.wasm.proxy = true;          // (models on the processor run in a worker: the page keeps drawing)
    return m;
  }).catch(err => { libP = null; throw err; }));
}
// is there a graphics card the models can use
function hasGpu() {
  return gpuP || (gpuP = (async () => { try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (err) { return false; } })());
}
const device = {};             // task → 'webgpu' | 'wasm' once loaded
// one progress figure over every file a load fetches (each file reports its own)
function progressOver(onProgress) {
  const files = {};
  return e => {
    if (!onProgress || e.status !== 'progress' || !e.file) return;
    files[e.file] = { loaded: e.loaded || 0, total: e.total || 0 };
    let a = 0, b = 0;
    for (const k in files) { a += files[k].loaded; b += files[k].total; }
    if (b) onProgress(Math.min(0.99, a / b));
  };
}
// load something once per task, on the graphics card when it can, else on the processor; make(device, dtype) loads it
const loads = {}, noGpu = {};             // noGpu: tasks whose model failed while running on the graphics card
function loadOnce(task, make) {
  if (loads[task]) return loads[task];
  const p = (async () => {
    const row = MODELS[task], gpu = row.gpu !== false && !noGpu[task] && await hasGpu();
    if (gpu) {
      try { const r = await make('webgpu', row.dtype.webgpu); device[task] = 'webgpu'; return r; }
      catch (err) { /* (a graphics card that cannot run it: the processor can) */ }
    }
    const r = await make('wasm', row.dtype.wasm); device[task] = 'wasm'; return r;
  })();
  loads[task] = p;
  p.catch(() => { if (loads[task] === p) delete loads[task]; });    // (a failed download is tried again next time)
  return p;
}
// run a loaded model; when the run itself fails on the graphics card (a model can load there and still not run, e.g.
// out of memory), load it again on the processor and run once more
async function onDevice(task, make, exec) {
  try { return await exec(await loadOnce(task, make)); }
  catch (err) {
    if (device[task] !== 'webgpu' || (err && err.name === 'AbortError')) throw err;
    noGpu[task] = true; delete loads[task]; delete device[task];
    return exec(await loadOnce(task, make));
  }
}
const aborted = signal => { if (signal && signal.aborted) { const e = new Error('vision: cancelled'); e.name = 'AbortError'; throw e; } };

/* ---------------- stubs (tests) ---------------- */
const sizeOf = s => s ? [s.naturalWidth || s.videoWidth || s.width || 0, s.naturalHeight || s.videoHeight || s.height || 0] : [0, 0];
function stubDepth() {
  const w = 64, h = 48, data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / (w - 1), v = y / (h - 1);
    let d = v;                                                            // default: near at the bottom (also a plane)
    if (STUB === 'plane') d = 0.2 + 0.6 * v;
    if (STUB === 'plane-blob') d = Math.hypot(u - 0.75, v - 0.5) < 0.12 ? 0.98 : 0.2 + 0.6 * v;
    if (STUB === 'sphere') { const r = Math.hypot(u - 0.5, v - 0.5) / 0.45; d = r < 1 ? 0.3 + 0.7 * Math.sqrt(1 - r * r) : 0.1 + 0.2 * Math.sin(u * 40) * Math.cos(v * 37); }
    data[y * w + x] = d;
  }
  return { w, h, data };
}
function stubCutout() {
  const w = 64, h = 48, data = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x + 0.5 - w / 2) / (0.3 * w), dy = (y + 0.5 - h / 2) / (0.35 * h);
    data[y * w + x] = dx * dx + dy * dy <= 1 ? 255 : 0;
  }
  return { w, h, data };
}
function stubSelect({ embed, points = [], box }) {
  const w = 128, h = Math.max(1, Math.round(128 * embed.h / embed.w)), data = new Uint8ClampedArray(w * h), r = 0.15 * w;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5, py = y + 0.5;
    let on = !!box && points.length === 0 && px >= box[0] * w && px <= box[2] * w && py >= box[1] * h && py <= box[3] * h;
    for (const p of points) if (p.on && Math.hypot(px - p.x * w, py - p.y * h) <= r) on = true;
    for (const p of points) if (!p.on && Math.hypot(px - p.x * w, py - p.y * h) <= r) on = false;
    data[y * w + x] = on ? 255 : 0;
  }
  return { w, h, data };
}
function stubErase({ image, mask }) {
  const n = image.width * image.height, src = image.data, out = new Uint8ClampedArray(src);
  const sum = [0, 0, 0, 0]; let cnt = 0;
  for (let i = 0; i < n; i++) if (mask[i] < 128) { for (let k = 0; k < 4; k++) sum[k] += src[i * 4 + k]; cnt++; }
  const mean = sum.map(v => cnt ? Math.round(v / cnt) : 0);
  for (let i = 0; i < n; i++) if (mask[i] >= 128) for (let k = 0; k < 4; k++) out[i * 4 + k] = mean[k];
  return typeof ImageData !== 'undefined' ? new ImageData(out, image.width, image.height) : { data: out, width: image.width, height: image.height };
}
const STUBS = {
  depth: stubDepth,
  cutout: stubCutout,
  selectEmbed: s => { const [w, h] = sizeOf(s); return { w: w || 1, h: h || 1, stub: true }; },
  selectMask: stubSelect,
  erase: stubErase,
};
// a stub takes 300 ms, like a model would, and can be cancelled meanwhile (it stops at once)
async function stubRun(task, input, { onProgress, signal } = {}) {
  if (onProgress) onProgress(0.1);
  await new Promise((res, rej) => {
    const t = setTimeout(res, 300);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('vision: cancelled'), { name: 'AbortError' })); }, { once: true });
  });
  aborted(signal);
  return STUBS[task](input);
}

/* ---------------- running ---------------- */
async function run(task, input, ctx = {}) {
  if (!MODELS[task]) throw new Error('vision: no task ' + task);
  if (typeof window !== 'undefined') window.__visionCalls = (window.__visionCalls || 0) + 1;      // (counted for the UI scenes)
  aborted(ctx.signal);
  if (MODE === 'off') throw new Error('vision: off in test mode');
  if (MODE === 'fail') throw new Error('vision: stub failure');
  if (MODE === 'stub') return stubRun(task, input, ctx);
  if (!RUNS[task]) throw new Error('vision: ' + task + ' is not available yet');
  const out = await RUNS[task](input, ctx);
  aborted(ctx.signal);
  if (ctx.onProgress) ctx.onProgress(1);
  return out;
}
// a picture as a canvas no larger than max on its long side (the models look at small copies)
function shrink(source, max) {
  const [sw, sh] = sizeOf(source), k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c;
}

/* ----- depth: Depth Anything V2 Small → raw output (larger = nearer), at the model's size ----- */
RUNS.depth = async (source, { onProgress, signal }) => {
  const m = await lib(), row = MODELS.depth;
  const pipe = await loadOnce('depth', (dev, dtype) => m.pipeline('depth-estimation', row.id, { revision: row.rev, device: dev, dtype, progress_callback: progressOver(onProgress) }));
  aborted(signal);
  const out = await pipe(m.RawImage.fromCanvas(shrink(source, 1024)));     // (the model looks at ~518 px: a smaller copy is plenty and quicker)
  const t = out.predicted_depth, dims = t.dims;
  return { w: dims[dims.length - 1], h: dims[dims.length - 2], data: t.data };
};

/* ----- cutout: BiRefNet lite → the subject's alpha { w, h, data: Uint8ClampedArray } at the model's size (512²) ----- */
// The model's session is run directly: the library would turn the input into fp16 for an fp16 model whose input is fp32.
RUNS.cutout = async (source, { onProgress, signal }) => {
  const m = await lib(), row = MODELS.cutout, prog = progressOver(onProgress);
  const make = async (dev, dtype) => ({
    model: await m.AutoModel.from_pretrained(row.id, { revision: row.rev, device: dev, dtype, progress_callback: prog }),
    processor: await m.AutoProcessor.from_pretrained(row.id, { revision: row.rev, progress_callback: prog }),
  });
  const image = m.RawImage.fromCanvas(shrink(source, 1024));
  const t = await onDevice('cutout', make, async ({ model, processor }) => {
    aborted(signal);
    const { pixel_values } = await processor(image);
    const sess = model.sessions.model;
    const o = await sess.run({ [sess.inputNames[0]]: new m.Tensor('float32', pixel_values.data, pixel_values.dims).ort_tensor });
    const r = o[sess.outputNames[0]];
    return { dims: r.dims, data: r.getData ? await r.getData() : r.data };
  });
  const dims = t.dims, w = dims[dims.length - 1], h = dims[dims.length - 2];
  const raw = t.data, data = new Uint8ClampedArray(w * h);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < data.length; i++) { const v = raw[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const squash = lo < 0 || hi > 1;                       // (logits: through a sigmoid; already 0..1: as it is)
  for (let i = 0; i < data.length; i++) { const v = raw[i]; data[i] = 255 * (squash ? 1 / (1 + Math.exp(-v)) : v); }
  return { w, h, data };
};

/* ----- select: SlimSAM. selectEmbed reads the picture once (about a second); selectMask is quick for every click ----- */
// selectEmbed → { w, h, ... } (the picture's size as the model saw it, at most 1024 on the long side, and what selectMask
// needs). selectMask({ embed, points: [{ x, y, on }], box: [x0, y0, x1, y1] }) (0..1 picture coordinates) → the best of
// the model's three masks { w, h, data } at that size.
RUNS.selectEmbed = async (source, { onProgress, signal }) => {
  const m = await lib(), row = MODELS.selectEmbed, prog = progressOver(onProgress);
  const make = async (dev, dtype) => ({
    model: await m.SamModel.from_pretrained(row.id, { revision: row.rev, device: dev, dtype, progress_callback: prog }),
    processor: await m.AutoProcessor.from_pretrained(row.id, { revision: row.rev, progress_callback: prog }),
  });
  const c = shrink(source, 1024), image = m.RawImage.fromCanvas(c);
  return onDevice('selectEmbed', make, async k => {
    aborted(signal);
    const inputs = await k.processor(image);
    const emb = await k.model.get_image_embeddings(inputs);
    return { w: c.width, h: c.height, inputs, emb, k };
  });
};
// This SAM export takes points only (no box input, and its prompt encoder ignores SAM's box-corner labels). A box is
// therefore asked as a few points inside it (with the user's own points), the mask that best fills the box wins, and it
// is clipped to the box.
async function samMasks(m, embed, pts) {
  const { k, inputs, emb } = embed, [rh, rw] = inputs.reshaped_input_sizes[0], n = pts.length;
  const out = await k.model({ ...emb,
    input_points: new m.Tensor('float32', Float32Array.from(pts.flatMap(p => [p.x * rw, p.y * rh])), [1, 1, n, 2]),
    input_labels: new m.Tensor('int64', BigInt64Array.from(pts.map(p => BigInt(p.on ? 1 : 0))), [1, 1, n]) });
  const masks = await k.processor.post_process_masks(out.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes);
  const t = masks[0], H = t.dims[t.dims.length - 2], W = t.dims[t.dims.length - 1], scores = out.iou_scores.data, list = [];
  for (let j = 0; j < scores.length; j++) {
    const data = new Uint8ClampedArray(W * H), off = j * W * H;
    for (let i = 0; i < data.length; i++) data[i] = t.data[off + i] ? 255 : 0;
    list.push({ w: W, h: H, data, score: scores[j] });
  }
  return list;
}
// how well a mask fills a box: overlap of the mask's bounds with the box over their union (0..1)
function boxFit(mk, box) {
  let x0 = mk.w, y0 = mk.h, x1 = -1, y1 = -1;
  for (let y = 0; y < mk.h; y++) for (let x = 0; x < mk.w; x++) if (mk.data[y * mk.w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return 0;
  const a = [x0 / mk.w, y0 / mk.h, (x1 + 1) / mk.w, (y1 + 1) / mk.h];
  const ix = Math.max(0, Math.min(a[2], box[2]) - Math.max(a[0], box[0])), iy = Math.max(0, Math.min(a[3], box[3]) - Math.max(a[1], box[1]));
  const inter = ix * iy, uni = (a[2] - a[0]) * (a[3] - a[1]) + (box[2] - box[0]) * (box[3] - box[1]) - inter;
  return uni > 0 ? inter / uni : 0;
}
RUNS.selectMask = async ({ embed, points = [], box }) => {
  const m = await lib(), { w, h } = embed;
  if (!points.length && !box) return { w, h, data: new Uint8ClampedArray(w * h) };
  if (!box) {
    const list = await samMasks(m, embed, points);
    return list.reduce((a, b) => (b.score > a.score ? b : a));
  }
  const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, bw = box[2] - box[0], bh = box[3] - box[1];
  const tries = [[cx, cy], bw >= bh ? [box[0] + bw * 0.3, cy] : [cx, box[1] + bh * 0.3], bw >= bh ? [box[0] + bw * 0.7, cy] : [cx, box[1] + bh * 0.7]];
  let best = null, bestS = -1;
  for (const [x, y] of tries) for (const mk of await samMasks(m, embed, [...points, { x, y, on: true }])) {
    const s = boxFit(mk, box) * (0.5 + 0.5 * mk.score);
    if (s > bestS) { bestS = s; best = mk; }
  }
  const pad = 0.02, X0 = Math.floor((box[0] - pad) * best.w), X1 = Math.ceil((box[2] + pad) * best.w), Y0 = Math.floor((box[1] - pad) * best.h), Y1 = Math.ceil((box[3] + pad) * best.h);
  for (let y = 0; y < best.h; y++) for (let x = 0; x < best.w; x++) if (x < X0 || x > X1 || y < Y0 || y > Y1) best.data[y * best.w + x] = 0;
  return { w: best.w, h: best.h, data: best.data };
};

/* ----- erase: LaMa → the 512 × 512 picture with the masked part filled in from its surroundings ----- */
const ORT_DIR = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
let ortP = null;
function ort() {
  return ortP || (ortP = import(ORT_DIR + 'ort.wasm.min.mjs').then(o => { o.env.wasm.wasmPaths = ORT_DIR; o.env.wasm.proxy = true; return o; })
    .catch(err => { ortP = null; throw err; }));
}
// one model file, from IndexedDB when it is there, else downloaded (with progress) and kept
async function modelFile(url, onProgress, minBytes = 1e6) {
  const hit = await cache.match(url);
  if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); if (b.length >= minBytes) return b; }      // (a cut-short copy is fetched again)
  const r = await fetch(url);
  if (!r.ok) throw new Error('vision: could not download the model (' + r.status + ')');
  // read straight into one buffer when the size is known (no second copy of a 200 MB file while it arrives)
  const total = +r.headers.get('content-length') || 0, reader = r.body.getReader(), parts = [];
  let buf = total ? new Uint8Array(total) : null, got = 0, shown = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (buf && got + value.length <= buf.length) buf.set(value, got); else parts.push(value);
    got += value.length;
    const p = total ? Math.min(0.99, got / total) : 0;
    if (onProgress && p - shown >= 0.01) { shown = p; onProgress(p); }      // (each whole per cent once)
  }
  if (!buf || parts.length || got !== buf.length) {      // (no size given, or not the size given: put the pieces together)
    const all = new Uint8Array(got);
    let o = 0;
    if (buf) { const head = Math.min(buf.length, got - parts.reduce((s, p) => s + p.length, 0)); all.set(buf.subarray(0, head)); o = head; }
    for (const p of parts) { all.set(p, o); o += p.length; }
    buf = all;
  }
  // kept in the background, not waited for (storing a file this size can take long); one copy, because the runtime
  // hands the buffer itself to its worker
  if (got >= minBytes) cache.put(url, buf.slice().buffer).catch(() => {});
  return buf;
}
RUNS.erase = async ({ image, mask }, { onProgress, signal }) => {
  const o = await ort(), row = MODELS.erase, url = 'https://huggingface.co/' + row.id + '/resolve/' + row.rev + '/' + row.file;
  const sess = await loadOnce('erase', async () => o.InferenceSession.create(await modelFile(url, onProgress), { executionProviders: ['wasm'] }));
  aborted(signal);
  const N = 512 * 512, src = image.data, img = new Float32Array(3 * N), mk = new Float32Array(N);
  for (let i = 0; i < N; i++) { img[i] = src[i * 4] / 255; img[N + i] = src[i * 4 + 1] / 255; img[2 * N + i] = src[i * 4 + 2] / 255; mk[i] = mask[i] >= 128 ? 1 : 0; }
  const names = sess.inputNames, mName = names.find(n => /mask/i.test(n)) || names[1], iName = names.find(n => n !== mName) || names[0];
  const out = (await sess.run({ [iName]: new o.Tensor('float32', img, [1, 3, 512, 512]), [mName]: new o.Tensor('float32', mk, [1, 1, 512, 512]) }))[sess.outputNames[0]];
  const d = out.data;
  let hi = 0;
  for (let i = 0; i < d.length; i += 101) if (d[i] > hi) hi = d[i];
  const k = hi > 1.5 ? 1 : 255, px = new Uint8ClampedArray(N * 4);      // (the output is 0..255 or 0..1, depending on the export)
  for (let i = 0; i < N; i++) { px[i * 4] = d[i] * k; px[i * 4 + 1] = d[N + i] * k; px[i * 4 + 2] = d[2 * N + i] * k; px[i * 4 + 3] = src[i * 4 + 3]; }
  return typeof ImageData !== 'undefined' ? new ImageData(px, 512, 512) : { data: px, width: 512, height: 512 };
};

const ready = task => MODE === 'stub' || !!device[task];
const backend = task => MODE === 'model' ? (device[task] || 'model') : MODE;

const TGVision = { run, ready, backend, lib, loadOnce, progressOver, shrink, aborted, cache, MODELS, RUNS, get mode() { return MODE; }, get stub() { return STUB; } };
if (typeof module !== 'undefined') module.exports = TGVision; else window.TGVision = TGVision;
})();
