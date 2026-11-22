/* Typegen depth engine (TGDepth): how near each part of a picture is. The model (Depth Anything V2 Small, run in the
   browser by transformers.js) gives a small map; the maths here brings it up to the picture's size with edges that
   follow the picture, turns a depth range into a mask, and packs maps into 16 bits for storing.
   A DepthMap is { w, h, data: Float32Array }, 0..1, 1 = nearest. No UI: the app side is app-depth.js.
   Loads in Node too (the maths only): _test/depth.test.js.
*/
(function () {
'use strict';

/* ---------------- depth maths ---------------- */
// raw model output → 0..1 (min → 0, max → 1); a flat map has no depth to tell, so it is all 0.5
function normalize(raw, w, h) {
  const n = w * h, data = new Float32Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const v = +raw[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo;
  if (!(span > 1e-12)) data.fill(0.5);
  else for (let i = 0; i < n; i++) data[i] = (raw[i] - lo) / span;
  return { w, h, data };
}

// Joint bilateral upsample (Kopf et al. 2007): each output pixel mixes the 4×4 nearest map samples, weighted by how
// close they are (a tent) and by how alike the picture's colour is there and at the sample (a Gaussian on the mean
// channel difference). A map edge then lands on the picture's edge instead of being smeared across it.
// guide: { data: RGBA Uint8ClampedArray, w, h } (any size; sampled at the output's size). Over 4 MP the work is done at
// half size and stretched (the edge stays within a pixel or two, and a phone photo takes well under a second).
const RANGE = (() => { const t = new Float32Array(256), s = 0.1 * 255; for (let d = 0; d < 256; d++) t[d] = Math.exp(-(d * d) / (2 * s * s)); return t; })();
function upsample(map, guide, W, H) {
  if (W * H > 4e6) { const half = upsample(map, guide, Math.ceil(W / 2), Math.ceil(H / 2)); return resize(half, W, H); }
  const { w, h, data: src } = map, g = guide.data, gw = guide.w, gh = guide.h;
  // the picture's colour at each map sample: the mean over the block of picture that sample stands for
  const lr = new Float32Array(w * h), lg = new Float32Array(w * h), lb = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * gh / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * gh / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * gw / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * gw / w));
      let r = 0, gg = 0, b = 0, c = 0;
      const sy = Math.max(1, (y1 - y0) >> 2), sx = Math.max(1, (x1 - x0) >> 2);      // (a sparse grid of the block is plenty)
      for (let yy = y0; yy < y1; yy += sy) for (let xx = x0; xx < x1; xx += sx) { const k = (yy * gw + xx) * 4; r += g[k]; gg += g[k + 1]; b += g[k + 2]; c++; }
      const i = y * w + x; lr[i] = r / c; lg[i] = gg / c; lb[i] = b / c;
    }
  }
  const out = new Float32Array(W * H), sxk = w / W, syk = h / H;
  const xi = new Int32Array(4), wx = new Float32Array(4);
  for (let Y = 0; Y < H; Y++) {
    const fy = (Y + 0.5) * syk - 0.5, by = Math.floor(fy) - 1, gy = Math.min(gh - 1, Math.floor((Y + 0.5) * gh / H));
    for (let X = 0; X < W; X++) {
      const fx = (X + 0.5) * sxk - 0.5, bx = Math.floor(fx) - 1, gx = Math.min(gw - 1, Math.floor((X + 0.5) * gw / W));
      const k = (gy * gw + gx) * 4, r = g[k], gg = g[k + 1], b = g[k + 2];
      for (let j = 0; j < 4; j++) { const sx = bx + j; xi[j] = sx < 0 ? 0 : sx >= w ? w - 1 : sx; const d = Math.abs(sx - fx); wx[j] = d < 2 ? 1 - d / 2 : 0; }
      let num = 0, den = 0;
      for (let jy = 0; jy < 4; jy++) {
        const sy = by + jy, dy = Math.abs(sy - fy), wy = dy < 2 ? 1 - dy / 2 : 0;
        if (!wy) continue;
        const row = (sy < 0 ? 0 : sy >= h ? h - 1 : sy) * w;
        for (let jx = 0; jx < 4; jx++) {
          const ws = wx[jx] * wy;
          if (!ws) continue;
          const i = row + xi[jx];
          const cd = (Math.abs(r - lr[i]) + Math.abs(gg - lg[i]) + Math.abs(b - lb[i])) / 3;
          const wt = ws * RANGE[cd > 255 ? 255 : cd | 0];
          num += wt * src[i]; den += wt;
        }
      }
      out[Y * W + X] = den > 1e-9 ? num / den : src[Math.min(h - 1, Math.max(0, Math.round(fy))) * w + Math.min(w - 1, Math.max(0, Math.round(fx)))];
    }
  }
  return { w: W, h: H, data: out };
}
// plain bilinear resize of a map
function resize(map, W, H) {
  const { w, h, data: src } = map, out = new Float32Array(W * H);
  for (let Y = 0; Y < H; Y++) {
    const fy = Math.min(h - 1, Math.max(0, (Y + 0.5) * h / H - 0.5)), y0 = Math.floor(fy), y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
    for (let X = 0; X < W; X++) {
      const fx = Math.min(w - 1, Math.max(0, (X + 0.5) * w / W - 0.5)), x0 = Math.floor(fx), x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
      const a = src[y0 * w + x0] + (src[y0 * w + x1] - src[y0 * w + x0]) * tx, b = src[y1 * w + x0] + (src[y1 * w + x1] - src[y1 * w + x0]) * tx;
      out[Y * W + X] = a + (b - a) * ty;
    }
  }
  return { w: W, h: H, data: out };
}

// a depth band → alpha: 255 between near and far (either way round), fading to 0 over `feather` outside it
function mask(map, { near = 1, far = 0.5, feather = 0 } = {}) {
  const lo = Math.min(near, far), hi = Math.max(near, far), f = Math.max(0, feather), d = map.data, a = new Uint8ClampedArray(d.length);
  for (let i = 0; i < d.length; i++) {
    const v = d[i];
    if (v >= lo && v <= hi) a[i] = 255;
    else if (f > 0) { const dist = v < lo ? lo - v : v - hi; if (dist < f) a[i] = (1 - dist / f) * 255; }
  }
  return a;
}

/* ----- 16-bit storage ----- */
function pack(map) { const d = map.data, q = new Uint16Array(d.length); for (let i = 0; i < d.length; i++) q[i] = Math.round(Math.min(1, Math.max(0, d[i])) * 65535); return { w: map.w, h: map.h, data: q }; }
function unpack(rec) { const q = rec.data, d = new Float32Array(q.length); for (let i = 0; i < q.length; i++) d[i] = q[i] / 65535; return { w: rec.w, h: rec.h, data: d }; }
// into a PNG's pixels (for project files): high byte in red (and blue, so the picture reads as a depth map), low byte in green
function toPng16(map) {
  const q = pack(map).data, rgba = new Uint8ClampedArray(q.length * 4);
  for (let i = 0; i < q.length; i++) { const v = q[i], k = i * 4; rgba[k] = rgba[k + 2] = v >> 8; rgba[k + 1] = v & 255; rgba[k + 3] = 255; }
  return { w: map.w, h: map.h, rgba };
}
function fromPng16(rgba, w, h) { const q = new Uint16Array(w * h); for (let i = 0; i < q.length; i++) q[i] = (rgba[i * 4] << 8) | rgba[i * 4 + 1]; return unpack({ w, h, data: q }); }

/* ---------------- model ---------------- */
// Depth Anything V2 Small through transformers.js, loaded on first use from jsDelivr (pinned). The graphics card
// (WebGPU, fp16) when there is one, else the processor (WASM, 8-bit). The model's files (~25 MB) are kept in IndexedDB
// 'typegen-models', which works in the browser and in the desktop program's file:// page alike, so after the first
// download it works offline. Test flags: ?depth=stub (a fixed gradient, near at the bottom), ?depth=fail (always fails);
// under ?regress without ?depth= the model is off.
const LIB_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
const MODEL = 'onnx-community/depth-anything-v2-small';
const query = typeof location !== 'undefined' ? String(location.search || '') : '';
const wanted = (/[?&]depth=(stub|fail|model)\b/.exec(query) || [])[1];
const MODE = wanted || (/[?&]regress\b/.test(query) ? 'off' : 'model');      // (?regress&depth=model: the real model in a test page)

/* ----- the model's files, in IndexedDB ----- */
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
const idbCache = {           // what transformers.js wants of a custom cache: match and put
  async match(req) {
    const rec = await modelStore('readonly', s => s.get(keyOf(req))).catch(() => null);
    return rec ? new Response(rec.body, { headers: { 'content-type': rec.type || 'application/octet-stream', 'content-length': String(rec.body.byteLength) } }) : undefined;
  },
  async put(req, resp) {
    const body = await resp.arrayBuffer();
    await modelStore('readwrite', s => s.put({ body, type: resp.headers.get('content-type') || '' }, keyOf(req))).catch(() => {});
  },
};

/* ----- loading and running ----- */
let pipeP = null, lib = null, progressTo = null, device = '';
const loaded = {};           // file → { loaded, total }: one progress figure over every file
function onLoadProgress(e) {
  if (e.status !== 'progress' || !e.file) return;
  loaded[e.file] = { loaded: e.loaded || 0, total: e.total || 0 };
  let a = 0, b = 0;
  for (const k in loaded) { a += loaded[k].loaded; b += loaded[k].total; }
  if (progressTo && b) progressTo(Math.min(0.99, a / b));
}
function loadPipe() {
  if (pipeP) return pipeP;
  pipeP = (async () => {
    lib = await import(LIB_URL);
    const env = lib.env;
    env.allowLocalModels = false;
    env.useBrowserCache = false;
    env.useCustomCache = true;
    env.customCache = idbCache;
    let gpu = false;
    try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (err) { gpu = false; }
    try { if (localStorage.getItem('typegen.depth.device') === 'wasm') gpu = false; } catch (err) { /* storage unavailable */ }      // (to try the processor path on a machine with a graphics card)
    // On the processor the model runs in a worker (onnxruntime's proxy), so a pass of several seconds never freezes the
    // canvas; where a worker cannot start, it runs on the page.
    const onCpu = async () => {
      device = 'wasm';
      env.backends.onnx.wasm.proxy = true;
      try { return await lib.pipeline('depth-estimation', MODEL, { device, dtype: 'q8', progress_callback: onLoadProgress }); }
      catch (err) { env.backends.onnx.wasm.proxy = false; return lib.pipeline('depth-estimation', MODEL, { device, dtype: 'q8', progress_callback: onLoadProgress }); }
    };
    if (!gpu) return onCpu();
    device = 'webgpu';
    try { return await lib.pipeline('depth-estimation', MODEL, { device, dtype: 'fp16', progress_callback: onLoadProgress }); }
    catch (err) { return onCpu(); }      // (a graphics card that cannot run it: the processor can)
  })();
  pipeP.catch(() => { pipeP = null; });  // (a failed download is tried again next time)
  return pipeP;
}
const aborted = signal => { if (signal && signal.aborted) { const e = new Error('depth: cancelled'); e.name = 'AbortError'; throw e; } };

// source: an <img>, canvas, ImageBitmap or video frame → a DepthMap at the model's size (about 518 px on the long side)
async function estimate(source, { onProgress, signal } = {}) {
  if (typeof window !== 'undefined') window.__depthCalls = (window.__depthCalls || 0) + 1;      // (counted for the UI scene)
  aborted(signal);
  if (MODE === 'off') throw new Error('depth: off in test mode');
  if (MODE === 'fail') throw new Error('depth: stub failure');
  if (MODE === 'stub') {
    await new Promise(r => setTimeout(r, 300));      // (long enough to press Cancel)
    aborted(signal);
    const w = 64, h = 48, data = new Float32Array(w * h);
    for (let y = 0; y < h; y++) data.fill(y / (h - 1), y * w, (y + 1) * w);
    if (onProgress) onProgress(1);
    return { w, h, data };
  }
  progressTo = onProgress || null;
  try {
    const pipe = await loadPipe();
    aborted(signal);
    const sw = source.naturalWidth || source.videoWidth || source.width, sh = source.naturalHeight || source.videoHeight || source.height;
    const k = Math.min(1, 1024 / Math.max(sw, sh));       // (the model looks at ~518 px: a smaller copy is plenty and quicker to read)
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    const out = await pipe(lib.RawImage.fromCanvas(c));
    aborted(signal);
    const t = out.predicted_depth, dims = t.dims, h = dims[dims.length - 2], w = dims[dims.length - 1];
    if (onProgress) onProgress(1);
    return normalize(t.data, w, h);      // (the model gives larger = nearer already)
  } finally { progressTo = null; }
}
const backend = () => MODE === 'model' ? (device || 'model') : MODE;

const TGDepth = { normalize, upsample, resize, mask, pack, unpack, toPng16, fromPng16, estimate, backend, get ready() { return MODE === 'stub' || !!(pipeP && device); } };
if (typeof module !== 'undefined') module.exports = TGDepth; else window.TGDepth = TGDepth;
})();
