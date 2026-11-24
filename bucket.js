/* TGBucket: the Paint bucket's pixel maths, as Photoshop's: which pixels are like the one pressed (within a tolerance,
   joined to it or anywhere), and putting a colour in their place with an anti-aliased edge. No DOM.
   Colours are compared with see-through-ness taken in (premultiplied), so every clear pixel is the same colour.
   Test: node --test _test/bucket.test.js */
(() => {
'use strict';

// how far pixel i is from the seed colour S (premultiplied [r, g, b, a]): the largest difference of any channel, 0-255
function apart(d, i, S) {
  const a = d[i + 3], k = a / 255;
  return Math.max(Math.abs(d[i] * k - S[0]), Math.abs(d[i + 1] * k - S[1]), Math.abs(d[i + 2] * k - S[2]), Math.abs(a - S[3]));
}
const premult = (d, i) => { const k = d[i + 3] / 255; return [d[i] * k, d[i + 1] * k, d[i + 2] * k, d[i + 3]]; };

// the pixels a press at (x, y) fills: { mask: 1 where filled, n, box: [x0, y0, x1, y1], seed, open: it reaches the picture's
// edge }. tol 0-255; contiguous: only those joined to the press (up, down, left, right)
function flood(d, w, h, x, y, { tol = 32, contiguous = true } = {}) {
  const mask = new Uint8Array(w * h), box = [w, h, 0, 0];
  if (x < 0 || y < 0 || x >= w || y >= h) return null;
  const S = premult(d, (y * w + x) * 4), like = p => apart(d, p * 4, S) <= tol;
  let n = 0;
  if (!contiguous) {
    for (let p = 0; p < w * h; p++) if (like(p)) {
      mask[p] = 1; n++;
      const px = p % w, py = (p / w) | 0;
      if (px < box[0]) box[0] = px; if (px >= box[2]) box[2] = px + 1; if (py < box[1]) box[1] = py; if (py >= box[3]) box[3] = py + 1;
    }
  } else {
    const stack = [y * w + x];           // (a pixel of a run still to fill; the whole run is filled when it comes up)
    while (stack.length) {
      const p = stack.pop();
      if (mask[p]) continue;
      const py = (p / w) | 0, r0 = py * w, r1 = r0 + w;
      let a = p, b = p;
      while (a > r0 && !mask[a - 1] && like(a - 1)) a--;
      while (b + 1 < r1 && !mask[b + 1] && like(b + 1)) b++;
      for (let q = a; q <= b; q++) mask[q] = 1;
      n += b - a + 1;
      if (a - r0 < box[0]) box[0] = a - r0; if (b - r0 >= box[2]) box[2] = b - r0 + 1; if (py < box[1]) box[1] = py; if (py >= box[3]) box[3] = py + 1;
      for (const off of [-w, w]) {
        const row = py + (off < 0 ? -1 : 1);
        if (row < 0 || row >= h) continue;
        let on = false;
        for (let q = a + off; q <= b + off; q++) {
          const ok = !mask[q] && like(q);
          if (ok && !on) stack.push(q);
          on = ok;
        }
      }
    }
  }
  return { mask, n, box, seed: S, w, h, open: box[0] === 0 || box[1] === 0 || box[2] === w || box[3] === h };
}

// how much of the fill each pixel takes, 0-255: whole inside, and (anti-alias) on the two pixels round it as much as the
// seed colour is still mixed in there: a pixel half way from the paper to the line's colour takes half
function cover(d, r, antialias = true) {
  const { mask, w, h, seed, box } = r, out = new Uint8Array(w * h);
  for (let p = 0; p < mask.length; p++) if (mask[p]) out[p] = 255;
  if (!antialias) return out;
  const R = 2, x0 = Math.max(0, box[0] - R), y0 = Math.max(0, box[1] - R), x1 = Math.min(w, box[2] + R), y1 = Math.min(h, box[3] + R);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const p = y * w + x;
    if (mask[p]) continue;
    let near = false, most = 0;
    for (let j = -R; j <= R && !near; j++) for (let i = -R; i <= R; i++) {
      const X = x + i, Y = y + j;
      if (X >= 0 && Y >= 0 && X < w && Y < h && Math.abs(i) + Math.abs(j) <= R && mask[Y * w + X]) { near = true; break; }
    }
    if (!near) continue;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const X = x + i, Y = y + j;
      if (X >= 0 && Y >= 0 && X < w && Y < h) most = Math.max(most, apart(d, (Y * w + X) * 4, seed));
    }
    if (most > 0) out[p] = Math.round(255 * Math.max(0, 1 - apart(d, p * 4, seed) / most));
  }
  return out;
}

// the colour [r, g, b] put into d (changed in place): the seed colour taken out of each pixel by its cover and the new one
// put in, so a line's edge keeps the line's colour and loses the paper's. seed: d's own (premultiplied) at the press
function paint(d, cov, seed, rgb) {
  for (let p = 0, i = 0; p < cov.length; p++, i += 4) {
    const c = cov[p];
    if (!c) continue;
    if (c === 255) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255; continue; }
    const t = c / 255, P = premult(d, i), q = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) q[k] = Math.max(0, Math.min(255, P[k] + t * ((k < 3 ? rgb[k] : 255) - seed[k])));
    const a = q[3];
    for (let k = 0; k < 3; k++) d[i + k] = a ? Math.min(255, Math.round(q[k] * 255 / a)) : 0;
    d[i + 3] = Math.round(a);
  }
}

// the mask grown by r pixels (round), inside the picture
function grow(mask, w, h, r) {
  if (r <= 0) return mask.slice();
  const out = mask.slice(), R = Math.ceil(r), off = [];
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if ((i || j) && i * i + j * j <= r * r + 0.01) off.push([i, j]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (!mask[p] || (x > 0 && x < w - 1 && y > 0 && y < h - 1 && mask[p - 1] && mask[p + 1] && mask[p - w] && mask[p + w])) continue;      // (only its rim grows)
    for (const [i, j] of off) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < w && Y < h) out[Y * w + X] = 1; }
  }
  return out;
}
// some places just outside the mask, spread along its whole rim: [[x, y]…], about n
function rim(mask, w, h, n) {
  const all = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    if (!mask[p] && (mask[p - 1] || mask[p + 1] || mask[p - w] || mask[p + w])) all.push([x, y]);
  }
  const step = Math.max(1, all.length / n), out = [];
  for (let i = 0; i < all.length; i += step) out.push(all[Math.floor(i)]);
  return out;
}

const TGBucket = { flood, cover, paint, grow, rim, apart };
if (typeof module !== 'undefined') module.exports = TGBucket; else window.TGBucket = TGBucket;
})();
