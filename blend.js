/* TGBlend: the blend modes a canvas does not have (Photoshop's Dissolve, Linear Burn, Darker Color, Linear Dodge, Lighter
   Color, Vivid, Linear and Pin Light, Hard Mix, Subtract, Divide) and Fill's own way in the eight modes that have one.
   The maths of one pixel is TGLayerFx.blendPx; here it is for whole pictures:
     OWN                     modes drawn by this module
     FILL8                   modes where Fill changes the colour laid on, not how much of it shows
     NEAREST[mode]           the canvas / CSS mode nearest to an own one (SVG)
     near(mode, s, fill)     a colour channel as Fill leaves it, in a mode of FILL8 (0..1)
     px(mode, b, s, fill)    one pixel, 0..1 rgb
     top(src, back, w, h, mode, fill, at)   src (RGBA, straight, changed in place): its colours blended with what is under it
                             (back, the same size), its see-through-ness kept: drawn over back the plain way, it is the
                             blended picture. at: [a, b, c, d, e, f], picture px -> document px (Dissolve's grain holds to those)
   No DOM. The graphics card's copy: blend-gpu.js. Test: node --test _test/blend.test.js */
(function (root) {
  'use strict';
  const FX = typeof require === 'function' && typeof module !== 'undefined' ? require('./layerfx.js') : TGLayerFx;      // (a top-level const of layerfx.js)
  const OWN = ['dissolve', 'linear-burn', 'darker-color', 'linear-dodge', 'lighter-color', 'vivid-light', 'linear-light', 'pin-light', 'hard-mix', 'subtract', 'divide'];
  const FILL8 = ['color-burn', 'linear-burn', 'color-dodge', 'linear-dodge', 'vivid-light', 'linear-light', 'hard-mix', 'difference'];
  const NEAREST = { dissolve: 'source-over', 'linear-burn': 'multiply', 'darker-color': 'darken', 'linear-dodge': 'plus-lighter', 'lighter-color': 'lighten', 'vivid-light': 'hard-light', 'linear-light': 'hard-light', 'pin-light': 'hard-light', 'hard-mix': 'hard-light', subtract: 'difference', divide: 'color-dodge' };
  const own = new Set(OWN), fill8 = new Set(FILL8);
  // (a colour faded to the one that changes nothing in that mode: white, black or middle grey)
  function near(mode, s, f) {
    if (f >= 1) return s;
    if (mode === 'color-burn' || mode === 'linear-burn') return 1 - (1 - s) * f;
    if (mode === 'color-dodge' || mode === 'linear-dodge' || mode === 'difference') return s * f;
    if (mode === 'vivid-light' || mode === 'linear-light') return 0.5 + (s - 0.5) * f;
    return s;
  }
  const hardMix = (b, s, f) => (f >= 1 ? (b + s >= 0.9999 ? 1 : 0) : Math.min(1, Math.max(0, (b - f * (1 - s)) / (1 - f))));
  function px(mode, b, s, fill = 1) {
    if (mode === 'hard-mix') return [0, 1, 2].map(i => hardMix(b[i], s[i], fill));
    return FX.blendPx(mode, b, fill8.has(mode) && fill < 1 ? s.map(v => near(mode, v, fill)) : s);
  }
  // Dissolve's grain: 0..1 for a document pixel, always the same one
  const grain = FX.grain;
  function top(src, back, w, h, mode, fill = 1, at = [1, 0, 0, 1, 0, 0]) {
    const n = w * h * 4;
    if (mode === 'dissolve') {
      for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
        const a = src[i];
        if (a > 0 && a < 255) src[i] = grain(Math.floor(at[0] * (x + 0.5) + at[2] * (y + 0.5) + at[4]), Math.floor(at[1] * (x + 0.5) + at[3] * (y + 0.5) + at[5])) < a / 255 ? 255 : 0;
      }
      return src;
    }
    const whole = !FX.SEP[mode] && mode !== 'hard-mix';
    // (a channel at a time: every pair of values once)
    let tab = null;
    if (!whole) {
      const f = mode === 'hard-mix' ? (b, s) => hardMix(b, s, fill) : (b, s) => FX.SEP[mode](b, fill8.has(mode) ? near(mode, s, fill) : s);
      tab = new Uint8Array(65536);
      for (let b = 0; b < 256; b++) for (let s = 0; s < 256; s++) tab[b << 8 | s] = Math.round(Math.min(1, Math.max(0, f(b / 255, s / 255))) * 255);
    }
    for (let i = 0; i < n; i += 4) {
      const ab = back[i + 3];
      if (!src[i + 3] || !ab) continue;
      if (tab) {
        for (let j = 0; j < 3; j++) { const s = src[i + j], v = tab[back[i + j] << 8 | s]; src[i + j] = ab === 255 ? v : Math.round(s + (v - s) * ab / 255); }
      } else {
        const r = FX.blendPx(mode, [back[i] / 255, back[i + 1] / 255, back[i + 2] / 255], [src[i] / 255, src[i + 1] / 255, src[i + 2] / 255]);
        for (let j = 0; j < 3; j++) { const s = src[i + j]; src[i + j] = Math.round(s + (r[j] * 255 - s) * ab / 255); }
      }
    }
    return src;
  }
  const api = { OWN, FILL8, NEAREST, isOwn: m => own.has(m), hasFill: m => fill8.has(m), near, px, top, grain };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TGBlend = api;
})(typeof window !== 'undefined' ? window : this);
