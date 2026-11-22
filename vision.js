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
const wanted = (/[?&](?:vision|depth)=(stub(?:-\w+)?|fail|model)\b/.exec(query) || [])[1];
const MODE = wanted ? wanted.replace(/-.*/, '') : (/[?&]regress\b/.test(query) ? 'off' : 'model');
const STUB = wanted && wanted.startsWith('stub-') ? wanted.slice(5) : '';      // (a stub variant: ?vision=stub-plane …)

/* ---------------- the model table ---------------- */
// One row per task. sizeMB is what the first use downloads (shown in its tooltip). The model runs are filled in where
// each feature is built; a task without one fails in model mode with a plain message.
const MODELS = {
  depth: { id: 'onnx-community/depth-anything-v2-small', licence: 'Apache-2.0', sizeMB: 25, dtype: { webgpu: 'fp16', wasm: 'q8' } },
  selectEmbed: { id: 'Xenova/slimsam-77-uniform', licence: 'Apache-2.0', sizeMB: 15, dtype: { webgpu: 'fp32', wasm: 'fp32' } },
  selectMask: { id: 'Xenova/slimsam-77-uniform', licence: 'Apache-2.0', sizeMB: 0.1, dtype: { webgpu: 'fp32', wasm: 'fp32' } },
  // (BiRefNet lite at 512²: the 1024² export fails on WebGPU here and runs out of memory on WASM; on the processor, in the
  // runtime's worker; its mask is brought up to the picture's size along the photo's own edges by the app)
  cutout: { id: 'studioludens/birefnet-lite-512', licence: 'MIT', sizeMB: 98, dtype: { webgpu: 'fp16', wasm: 'fp16' }, gpu: false },
  erase: { id: 'Carve/LaMa-ONNX', licence: 'Apache-2.0', sizeMB: 200, dtype: { webgpu: 'fp32', wasm: 'fp32' }, worker: true },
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
    const body = await resp.arrayBuffer();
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
  const pipe = await loadOnce('depth', (dev, dtype) => m.pipeline('depth-estimation', row.id, { device: dev, dtype, progress_callback: progressOver(onProgress) }));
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
    model: await m.AutoModel.from_pretrained(row.id, { device: dev, dtype, progress_callback: prog }),
    processor: await m.AutoProcessor.from_pretrained(row.id, { progress_callback: prog }),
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

const ready = task => MODE === 'stub' || !!device[task];
const backend = task => MODE === 'model' ? (device[task] || 'model') : MODE;

const TGVision = { run, ready, backend, lib, loadOnce, progressOver, shrink, aborted, cache, MODELS, RUNS, get mode() { return MODE; }, get stub() { return STUB; } };
if (typeof module !== 'undefined') module.exports = TGVision; else window.TGVision = TGVision;
})();
