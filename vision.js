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
  // (SAM 2.1 small where there is a graphics card: the reading takes about half a second there but ten on the processor, so
  // without one it is `lite`, SlimSAM: smaller and rougher)
  selectEmbed: { id: 'onnx-community/sam2.1-hiera-small-ONNX', rev: 'a7df49d8de14b9d2e4504d1687b0d568f905fd8d', licence: 'Apache-2.0', sizeMB: 91, dtype: { webgpu: { vision_encoder: 'fp16', prompt_encoder_mask_decoder: 'q8' }, wasm: 'fp32' },
    lite: { id: 'Xenova/slimsam-77-uniform', rev: '5850ab45f587c112167512ffef949107115e26a0', licence: 'Apache-2.0', sizeMB: 15 } },
  selectMask: { id: 'onnx-community/sam2.1-hiera-small-ONNX', rev: 'a7df49d8de14b9d2e4504d1687b0d568f905fd8d', licence: 'Apache-2.0', sizeMB: 0.1, dtype: { webgpu: { vision_encoder: 'fp16', prompt_encoder_mask_decoder: 'q8' }, wasm: 'fp32' } },
  selectAll: { id: 'onnx-community/sam2.1-hiera-small-ONNX', rev: 'a7df49d8de14b9d2e4504d1687b0d568f905fd8d', licence: 'Apache-2.0', sizeMB: 0.1, dtype: { webgpu: { vision_encoder: 'fp16', prompt_encoder_mask_decoder: 'q8' }, wasm: 'fp32' } },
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
// a mask with its area and bounds (pixels)
function found(m) {
  let area = 0, b = [m.w, m.h, 0, 0];
  for (let i = 0; i < m.data.length; i++) if (m.data[i]) { const x = i % m.w, y = (i / m.w) | 0; area++; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x >= b[2]) b[2] = x + 1; if (y >= b[3]) b[3] = y + 1; }
  return { w: m.w, h: m.h, data: m.data, area, box: b };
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
  selectAll: ({ embed }) => [0.25, 0.75].map(x => found(stubSelect({ embed, points: [{ x, y: 0.5, on: true }] }))),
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

/* ----- select: SAM 2.1. selectEmbed reads the picture once (about half a second); selectMask is quick for every click ----- */
// selectEmbed → { w, h, ... } (the picture's size as the model saw it, at most 1024 on the long side, and what selectMask
// needs). selectMask({ embed, points: [{ x, y, on }], box: [x0, y0, x1, y1], whole }) (0..1 picture coordinates) → the
// best of the model's three masks { w, h, data, score, soft } at that size. soft: the model's own values ({ w, h, data }, about 256
// on the long side, > 0 inside): what the edge is settled from at the picture's size (pixedge.js).
// The reading runs on the graphics card, the masks on the processor: there (WebGPU) the mask part answers for another place
// than the point asked (SAM 2.1 as SlimSAM), and on the processor it takes about 0.15 s in its worker.
RUNS.selectEmbed = async (source, { onProgress, signal }) => {
  const m = await lib(), row = MODELS.selectEmbed, prog = progressOver(onProgress), split = dev => (dev === 'webgpu' ? { vision_encoder: 'webgpu', prompt_encoder_mask_decoder: 'wasm' } : dev);
  const make = async (dev, dtype) => {
    if (dev === 'webgpu') {
      const gpu = await navigator.gpu.requestAdapter();
      if (gpu && gpu.features.has('shader-f16')) return {
        two: true,
        model: await m.Sam2Model.from_pretrained(row.id, { revision: row.rev, device: split(dev), dtype, progress_callback: prog }),
        processor: await m.AutoProcessor.from_pretrained(row.id, { revision: row.rev, progress_callback: prog }),
      };
    }
    const lite = row.lite;
    return {
      model: await m.SamModel.from_pretrained(lite.id, { revision: lite.rev, device: split(dev), dtype: 'fp32', progress_callback: prog }),
      processor: await m.AutoProcessor.from_pretrained(lite.id, { revision: lite.rev, progress_callback: prog }),
    };
  };
  const c = shrink(source, 1024), image = m.RawImage.fromCanvas(c);
  return onDevice('selectEmbed', make, async k => {
    aborted(signal);
    const inputs = await k.processor(image);
    const emb = await k.model.get_image_embeddings(inputs);
    return { w: c.width, h: c.height, inputs, emb, k };
  });
};
// what the model answers for these points and box (a box: SAM 2.1 only): its masks as { soft, score, box (0..1), area }
async function samMasks(m, embed, pts, box) {
  const { k, inputs, emb } = embed, [rh, rw] = inputs.reshaped_input_sizes[0], pd = inputs.pixel_values.dims, n = pts.length, ask = { ...emb };
  if (n) {
    ask.input_points = new m.Tensor('float32', Float32Array.from(pts.flatMap(p => [p.x * rw, p.y * rh])), [1, 1, n, 2]);
    ask.input_labels = new m.Tensor('int64', BigInt64Array.from(pts.map(p => BigInt(p.on ? 1 : 0))), [1, 1, n]);
  }
  if (box) ask.input_boxes = new m.Tensor('float32', Float32Array.from([box[0] * rw, box[1] * rh, box[2] * rw, box[3] * rh]), [1, 1, 4]);
  const out = await k.model(ask), t = out.pred_masks, [, , C, LH, LW] = t.dims, w = Math.max(1, Math.round(LW * rw / pd[3])), h = Math.max(1, Math.round(LH * rh / pd[2])), list = [];
  for (let c = 0; c < C; c++) {
    const data = new Float32Array(w * h), off = c * LH * LW, b = [w, h, 0, 0];
    let area = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = data[y * w + x] = t.data[off + y * LW + x];
      if (v > 0) { area++; if (x < b[0]) b[0] = x; if (x >= b[2]) b[2] = x + 1; if (y < b[1]) b[1] = y; if (y >= b[3]) b[3] = y + 1; }
    }
    list.push({ soft: { w, h, data }, score: +out.iou_scores.data[c], area, box: [b[0] / w, b[1] / h, b[2] / w, b[3] / h] });
  }
  return list;
}
// how much of two answers is the same (0..1)
function samSame(a, b) {
  const p = a.soft.data, q = b.soft.data;
  let i = 0, u = 0;
  for (let n = 0; n < p.length; n++) { const x = p[n] > 0, y = q[n] > 0; if (x && y) i++; if (x || y) u++; }
  return u ? i / u : 0;
}
// how well a mask fills a box: overlap of the mask's bounds with the box over their union (0..1)
function boxFit(mk, box) {
  const a = mk.box, ix = Math.max(0, Math.min(a[2], box[2]) - Math.max(a[0], box[0])), iy = Math.max(0, Math.min(a[3], box[3]) - Math.max(a[1], box[1]));
  const inter = ix * iy, uni = (a[2] - a[0]) * (a[3] - a[1]) + (box[2] - box[0]) * (box[3] - box[1]) - inter;
  return mk.area && uni > 0 ? inter / uni : 0;
}
// asked again with the box of an answer: a surer, cleaner one, if it is still about the same thing
async function samAgain(m, embed, pts, a) {
  const b = samTop(await samMasks(m, embed, pts, a.box));
  return { b, same: samSame(a, b) };
}
const samTop = list => list.reduce((a, b) => (b.score > a.score ? b : a));
const samBackdrop = a => a.area > a.soft.w * a.soft.h * 0.8 || [a.box[0] < 0.01, a.box[1] < 0.01, a.box[2] > 0.99, a.box[3] > 0.99].filter(Boolean).length > 2;
// SAM 2.1's answer. whole: one press on a thing of parts (a grip of a gun, a wheel of a car) means all of it: the larger of
// the model's answers is taken when, asked again about it, the model is sure of it and answers the same
async function samBest(m, embed, points, box, whole) {
  const list = await samMasks(m, embed, points, box), top = samTop(list);
  if (!top.area) return top;
  if (whole && !box && points.length === 1 && points[0].on && !samBackdrop(top)) for (const a of [...list].sort((p, q) => q.area - p.area)) {
    if (a.area < top.area * 1.15 || samBackdrop(a)) continue;
    const { b, same } = await samAgain(m, embed, points, a);
    if (b.score > 0.9 && same > 0.89) return b;
  }
  const { b, same } = await samAgain(m, embed, points, top);
  return b.score > top.score - 0.05 && same > 0.6 ? b : top;
}
RUNS.selectMask = async ({ embed, points = [], box, whole }) => {
  const m = await lib(), { w, h } = embed;
  if (!points.length && !box) return { w, h, data: new Uint8ClampedArray(w * h) };
  let best = null;
  if (embed.k.two) best = await samBest(m, embed, points, box, whole);
  else if (!box) best = samTop(await samMasks(m, embed, points));
  else {      // (SlimSAM's export takes points only: a box is asked as a few points inside it, and the mask that best fills it wins)
    const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, bw = box[2] - box[0], bh = box[3] - box[1];
    const tries = [[cx, cy], bw >= bh ? [box[0] + bw * 0.3, cy] : [cx, box[1] + bh * 0.3], bw >= bh ? [box[0] + bw * 0.7, cy] : [cx, box[1] + bh * 0.7]];
    let bestS = -1;
    for (const [x, y] of tries) for (const mk of await samMasks(m, embed, [...points, { x, y, on: true }])) {
      const s = boxFit(mk, box) * (0.5 + 0.5 * mk.score);
      if (s > bestS) { bestS = s; best = mk; }
    }
  }
  const soft = best.soft;
  if (box) {      // (nothing outside the box)
    const pad = 0.02, X0 = (box[0] - pad) * soft.w, X1 = (box[2] + pad) * soft.w, Y0 = (box[1] - pad) * soft.h, Y1 = (box[3] + pad) * soft.h;
    for (let y = 0; y < soft.h; y++) for (let x = 0; x < soft.w; x++) if (x + 1 <= X0 || x >= X1 || y + 1 <= Y0 || y >= Y1) soft.data[y * soft.w + x] = Math.min(soft.data[y * soft.w + x], -10);
  }
  const L = TGPixEdge.stretch(soft, w, h), data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = L[i] > 0 ? 255 : 0;
  return { w, h, data, score: best.score, soft };
};

// selectAll({ embed }) → every object in the picture: [{ w, h, data, area, box: [x0, y0, x1, y1] }] (pixels of w × h). The
// model is asked at a grid of points, many at a time; of its answers the sure, steady ones are kept (score and stability as
// SAM's own automatic masks), once each, without what is only the background or a part of a thing already kept.
const ALL_GRID = 14, ALL_GRID2 = 10, ALL_BATCH = 4, ALL_SIDE = 640, ALL_MOST = 60;
RUNS.selectAll = async ({ embed }, { onProgress, signal }) => {
  const m = await lib(), { k, inputs, emb } = embed, [rh, rw] = inputs.reshaped_input_sizes[0], pd = inputs.pixel_values.dims, long = Math.max(rw, rh), grid = k.two ? ALL_GRID2 : ALL_GRID, batch = k.two ? 1 : ALL_BATCH;      // (SAM 2.1's export takes one place at a time)
  const nx = Math.max(3, Math.round(grid * rw / long)), ny = Math.max(3, Math.round(grid * rh / long)), pts = [];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) pts.push([(x + 0.5) / nx * rw, (y + 0.5) / ny * rh, (x % 3) + (y % 3) * 3]);
  pts.sort((a, b) => a[2] - b[2]);      // (all over the picture first, then the places between)
  const sure = [], covered = p => sure.some(s => s.on[Math.min(s.h - 1, (p[1] / rh * s.h) | 0) * s.w + Math.min(s.w - 1, (p[0] / rw * s.w) | 0)]);      // (a point in a thing already found for sure is not asked)
  const got = [];
  for (let i = 0; i < pts.length;) {
    aborted(signal);
    const part = [];
    for (; i < pts.length && part.length < batch; i++) if (!covered(pts[i])) part.push(pts[i].slice(0, 2));
    const n = part.length;
    if (!n) break;
    const out = await k.model({ ...emb, input_points: new m.Tensor('float32', Float32Array.from(part.flat()), [1, n, 1, 2]), input_labels: new m.Tensor('int64', new BigInt64Array(n).fill(1n), [1, n, 1]) });
    const t = out.pred_masks, [, P, C, LH, LW] = t.dims, sc = out.iou_scores.data, w = Math.max(1, Math.round(LW * rw / pd[3])), h = Math.max(1, Math.round(LH * rh / pd[2]));
    for (let p = 0; p < P; p++) for (let c = 0; c < C; c++) {
      const score = +sc[p * C + c], off = (p * C + c) * LH * LW;
      if (score < 0.75) continue;
      let hi = 0, lo = 0, area = 0, sides = 0;
      const on = new Uint8Array(w * h), logit = new Float32Array(w * h), edge = [0, 0, 0, 0];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = t.data[off + y * LW + x];
        logit[y * w + x] = v;
        if (v > 1) hi++;
        if (v > -1) lo++;
        if (v > 0) { on[y * w + x] = 1; area++; if (x === 0) edge[0]++; if (x === w - 1) edge[1]++; if (y === 0) edge[2]++; if (y === h - 1) edge[3]++; }
      }
      if (area < w * h * 0.0012 || hi / Math.max(1, lo) < 0.8) continue;
      for (let q = 0; q < 4; q++) if (edge[q] > (q < 2 ? h : w) * 0.5) sides++;
      if (sides >= 3 || (sides >= 2 && area > w * h * 0.45) || area > w * h * 0.8) { if (score > 0.92) sure.push({ w, h, on }); continue; }      // (the background: no thing, and not asked about again)
      got.push({ w, h, on, logit, area, score });
      if (score > 0.92 && hi / lo > 0.9 && area < w * h * 0.6) sure.push({ w, h, on });
    }
    if (onProgress) onProgress(Math.min(0.99, i / pts.length));
    await new Promise(r => setTimeout(r));
  }
  got.sort((a, b) => b.score - a.score);
  const inter = (a, b) => { let n = 0; for (let i = 0; i < a.on.length; i++) n += a.on[i] & b.on[i]; return n; }, keep = [], whole = [];
  for (const a of got) if (!keep.some(b => { const n = inter(a, b); return n / (a.area + b.area - n) > 0.6; })) keep.push(a);
  keep.sort((a, b) => b.area - a.area);
  for (const a of keep) if (!whole.some(b => b.area < b.w * b.h * 0.5 && inter(a, b) > a.area * 0.85)) whole.push(a);      // (a part of a thing is that thing)
  return whole.slice(0, ALL_MOST).map(a => {      // (edges from the model's own soft values, so they are smooth at a larger size)
    const W = Math.round(ALL_SIDE * a.w / Math.max(a.w, a.h)), H = Math.round(ALL_SIDE * a.h / Math.max(a.w, a.h)), data = new Uint8ClampedArray(W * H), L = a.logit;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(a.w - 1, (x + 0.5) * a.w / W - 0.5)), fy = Math.max(0, Math.min(a.h - 1, (y + 0.5) * a.h / H - 0.5));
      const ix = fx | 0, iy = fy | 0, jx = Math.min(a.w - 1, ix + 1), jy = Math.min(a.h - 1, iy + 1), tx = fx - ix, ty = fy - iy;
      if ((L[iy * a.w + ix] * (1 - tx) + L[iy * a.w + jx] * tx) * (1 - ty) + (L[jy * a.w + ix] * (1 - tx) + L[jy * a.w + jx] * tx) * ty > 0) data[y * W + x] = 255;
    }
    return Object.assign(found({ w: W, h: H, data }), { soft: { w: a.w, h: a.h, data: L } });
  }).filter(o => o.area);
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
