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
// The model (Depth Anything V2 Small) is run by the shared engine, TGVision (vision.js): it loads the library, keeps the
// model's files in IndexedDB and holds the test modes (?depth=stub / fail / model, also as ?vision=). This only turns its
// raw output into a DepthMap. In Node (the maths tests) there is no engine.
const V = () => (typeof TGVision !== 'undefined' ? TGVision : null);

// source: an <img>, canvas, ImageBitmap or video frame → a DepthMap at the model's size (about 518 px on the long side)
async function estimate(source, { onProgress, signal } = {}) {
  if (typeof window !== 'undefined') window.__depthCalls = (window.__depthCalls || 0) + 1;      // (counted for the UI scene)
  const v = V();
  if (!v) throw new Error('depth: no vision engine');
  try {
    const out = await v.run('depth', source, { onProgress, signal });
    return normalize(out.data, out.w, out.h);      // (the model gives larger = nearer already)
  } catch (err) {
    if (err && err.name !== 'AbortError' && err.message) err.message = err.message.replace(/^vision:/, 'depth:');
    throw err;
  }
}
const backend = () => (V() ? V().backend('depth') : 'off');

const TGDepth = { normalize, upsample, resize, mask, pack, unpack, toPng16, fromPng16, estimate, backend, get ready() { return !!(V() && V().ready('depth')); } };
if (typeof module !== 'undefined') module.exports = TGDepth; else window.TGDepth = TGDepth;
})();
