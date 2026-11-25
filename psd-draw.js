/* TGPsdDraw: pictures of the Photoshop layers that store no pixels: fills (solid, gradient, pattern) and vector shapes (fill,
   stroke, paths added, taken away, crossed). Works in a worker (OffscreenCanvas); everything in document px.
     gradientPx(g, w, h)               -> RGBA of a gradient over w × h (no DOM)
     fill(paint, [x, y, w, h], doc)    -> { l, t, w, h, canvas }
     shape({ fill, stroke, path, rect }, doc) -> { l, t, w, h, canvas }, or null when nothing would show
   Test: node --test _test/psd-draw.test.js (gradients), node _test/regress/ui.js psd (shapes) */
function TGPsdDrawFactory() {
  'use strict';
  const MAX_SIDE = 16384;
  const canvas = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
  const css = c => `rgb(${c.map(v => Math.round(v)).join(',')})`;

  /* ---------------- gradients ---------------- */
  // 1025 RGBA entries from 0 to 1. A stop's midpoint is where the colour before it and its own meet half way
  // how far a Smooth gradient has faded out, in 20 steps from its solid end to its clear one (measured on a file Photoshop made)
  const FADE = [0, 0.062, 0.133, 0.21, 0.289, 0.366, 0.442, 0.513, 0.58, 0.642, 0.698, 0.748, 0.798, 0.844, 0.884, 0.919, 0.949, 0.972, 0.992, 0.999, 1];
  const fade = t => { const i = Math.min(19, Math.floor(t * 20)); return FADE[i] + (FADE[i + 1] - FADE[i]) * (t * 20 - i); };
  function ramp(g) {
    const st = (g.stops.length ? g.stops : [{ at: 0, mid: 0.5, color: [0, 0, 0] }, { at: 1, mid: 0.5, color: [255, 255, 255] }]).slice().sort((a, b) => a.at - b.at), al = (g.alpha && g.alpha.length ? g.alpha : [{ at: 0, mid: 0.5, opacity: 1 }]).slice().sort((a, b) => a.at - b.at);
    const out = new Uint8ClampedArray(1025 * 4);
    const at = (list, t, get, fades) => {
      if (t <= list[0].at) return get(list[0]);
      for (let i = 1; i < list.length; i++) if (t <= list[i].at) {
        const a = list[i - 1], b = list[i], d = b.at - a.at;
        let f = d > 0 ? (t - a.at) / d : 1;
        const m = Math.min(0.99, Math.max(0.01, b.mid === undefined ? 0.5 : b.mid));
        f = f < m ? f / m * 0.5 : 0.5 + (f - m) / (1 - m) * 0.5;
        const p = get(a), q = get(b);
        if (fades) f = p[0] > q[0] ? fade(f) : 1 - fade(1 - f);
        return p.map((v, k) => v + (q[k] - v) * f);
      }
      return get(list[list.length - 1]);
    };
    for (let i = 0; i <= 1024; i++) {
      const t = g.reverse ? 1 - i / 1024 : i / 1024, c = at(st, t, s => s.color), o = at(al, t, s => [s.opacity], g.method === 'smooth')[0];
      out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = o * 255;
    }
    return out;
  }
  function gradientPx(g, w, h) {
    const R = ramp(g), out = new Uint8ClampedArray(w * h * 4), a = g.angle * Math.PI / 180, co = Math.cos(a), si = -Math.sin(a), s = Math.max(0.01, g.scale || 1), cx = w / 2 + (g.x || 0) * w, cy = h / 2 + (g.y || 0) * h;
    // Photoshop’s line runs through the middle and ends where its perpendiculars meet the corners
    const len = (Math.abs(w * co) + Math.abs(h * si)) * s || 1, half = len / 2;
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = (dx * co + dy * si), v = (-dx * si + dy * co);
      let t;
      if (g.style === 'radial') t = Math.hypot(dx, dy) / half;
      else if (g.style === 'angle') { t = Math.atan2(-v, u) / (2 * Math.PI); if (t < 0) t += 1; }
      else if (g.style === 'reflected') t = Math.abs(u) / half;
      else if (g.style === 'diamond') t = (Math.abs(u) + Math.abs(v)) / half;
      else t = u / len + 0.5;
      const i = (t <= 0 ? 0 : t >= 1 ? 1024 : Math.round(t * 1024)) * 4;
      out[o] = R[i]; out[o + 1] = R[i + 1]; out[o + 2] = R[i + 2]; out[o + 3] = R[i + 3];
    }
    return out;
  }

  /* ---------------- a fill on a canvas ---------------- */
  // p over the box x, y, w, h (document px) onto g, whose origin is at l, t
  async function paintOn(g, p, box, l, t, doc) {
    const [x, y, w, h] = box.map(Math.round);
    if (!p || w <= 0 || h <= 0) return;
    if (p.kind === 'solid') { g.fillStyle = css(p.color); g.fillRect(x - l, y - t, w, h); return; }
    if (p.kind === 'gradient') {
      // (a big one is worked out smaller: a gradient has no detail to lose)
      const k = Math.min(1, 2048 / Math.max(w, h)), gw = Math.max(1, Math.round(w * k)), gh = Math.max(1, Math.round(h * k)), c = canvas(gw, gh);
      c.getContext('2d').putImageData(new ImageData(gradientPx(p, gw, gh), gw, gh), 0, 0);
      g.imageSmoothingQuality = 'high'; g.drawImage(c, x - l, y - t, w, h);
      return;
    }
    const pt = doc.pattern ? await doc.pattern(p.id).catch(() => null) : null;
    if (!pt) { g.fillStyle = '#808080'; g.fillRect(x - l, y - t, w, h); return; }
    let c = canvas(pt.w, pt.h);
    c.getContext('2d').putImageData(new ImageData(pt.rgba, pt.w, pt.h), 0, 0);
    // (a tile drawn smaller is made smaller first: a pattern fill only picks points)
    const s = p.scale || 1, sw = Math.max(1, Math.round(pt.w * s)), sh = Math.max(1, Math.round(pt.h * s));
    while (s < 1 && (c.width > sw || c.height > sh)) {
      const n = canvas(Math.max(sw, Math.ceil(c.width / 2)), Math.max(sh, Math.ceil(c.height / 2))), ng = n.getContext('2d');
      ng.imageSmoothingQuality = 'high'; ng.drawImage(c, 0, 0, n.width, n.height); c = n;
    }
    g.save();
    g.beginPath(); g.rect(x - l, y - t, w, h); g.clip();
    const pat = g.createPattern(c, 'repeat');
    if (pat.setTransform) pat.setTransform(new DOMMatrix().translate((p.align ? 0 : x) + (p.x || 0) - l, (p.align ? 0 : y) + (p.y || 0) - t).rotate(-(p.angle || 0)).scale(pt.w * s / c.width, pt.h * s / c.height));
    g.fillStyle = pat; g.fillRect(x - l, y - t, w, h);
    g.restore();
  }
  async function fill(p, rect, doc) {
    const [x, y, w, h] = rect.map(Math.round), c = canvas(Math.min(MAX_SIDE, Math.max(1, w)), Math.min(MAX_SIDE, Math.max(1, h)));
    await paintOn(c.getContext('2d'), p, [x, y, c.width, c.height], x, y, doc);
    return { l: x, t: y, w: c.width, h: c.height, canvas: c };
  }

  /* ---------------- shapes ---------------- */
  const trace = (P, s, l, t) => {
    const p = s.pts, n = p.length;
    P.moveTo(p[0][2] - l, p[0][3] - t);
    for (let i = 1; i < n; i++) P.bezierCurveTo(p[i - 1][4] - l, p[i - 1][5] - t, p[i][0] - l, p[i][1] - t, p[i][2] - l, p[i][3] - t);
    if (s.closed) { if (n > 1) P.bezierCurveTo(p[n - 1][4] - l, p[n - 1][5] - t, p[0][0] - l, p[0][1] - t, p[0][2] - l, p[0][3] - t); P.closePath(); }
  };
  // the parts of a path: subpaths that follow on from the one before are one part with it
  function parts(path) {
    const out = [];
    for (const s of path.subpaths) if (s.same && out.length) out[out.length - 1].subs.push(s); else out.push({ op: s.op, subs: [s] });
    return out;
  }
  function boundsOf(path) {
    let b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const s of path.subpaths) for (const k of s.pts) for (let i = 0; i < 6; i += 2) b = [Math.min(b[0], k[i]), Math.min(b[1], k[i + 1]), Math.max(b[2], k[i]), Math.max(b[3], k[i + 1])];
    return b;
  }
  // the area a path covers, as an alpha canvas w × h with its corner at l, t
  function area(path, l, t, w, h) {
    const c = canvas(w, h), g = c.getContext('2d'), ps = parts(path);
    g.fillStyle = '#000';
    if (path.whole || path.invert || (ps[0] && ps[0].op === 'subtract')) g.fillRect(0, 0, w, h);
    for (const p of ps) {
      const P = new Path2D();
      for (const s of p.subs) if (s.closed || s.pts.length > 2) trace(P, s, l, t);
      g.globalCompositeOperation = path.invert ? 'destination-out' : { subtract: 'destination-out', intersect: 'destination-in', exclude: 'xor' }[p.op] || 'source-over';
      g.fill(P, 'evenodd');
    }
    return c;
  }
  async function shape({ fill: f, stroke, path, rect }, doc) {
    if (!path || path.disabled || !path.subpaths.length) return null;
    const on = stroke && stroke.on && stroke.width > 0 && stroke.paint, reach = on ? stroke.width * (stroke.align === 'outside' ? 1 : stroke.align === 'center' ? 0.5 : 0) * (stroke.join === 'miter' ? 2 : 1) + 1 : 1;
    let b = boundsOf(path);
    if (path.whole || path.invert || path.subpaths[0].op === 'subtract') b = rect ? [rect[0], rect[1], rect[0] + rect[2], rect[1] + rect[3]] : [0, 0, doc.w, doc.h];
    // (no larger than the document with some room: a shape may run far past it)
    const l = Math.floor(Math.max(b[0] - reach, -doc.w)), t = Math.floor(Math.max(b[1] - reach, -doc.h)), w = Math.ceil(Math.min(b[2] + reach, 2 * doc.w)) - l, h = Math.ceil(Math.min(b[3] + reach, 2 * doc.h)) - t;
    if (w <= 0 || h <= 0 || w > MAX_SIDE || h > MAX_SIDE) return null;
    const out = canvas(w, h), g = out.getContext('2d'), A = area(path, l, t, w, h);
    if (f && (!stroke || stroke.fill !== false)) {
      await paintOn(g, f, [b[0], b[1], Math.max(1, b[2] - b[0]), Math.max(1, b[3] - b[1])], l, t, doc);
      if (f.kind !== 'solid' || true) { g.globalCompositeOperation = 'destination-in'; g.drawImage(A, 0, 0); g.globalCompositeOperation = 'source-over'; }
    }
    if (on) {
      const s = canvas(w, h), q = s.getContext('2d'), P = new Path2D();
      for (const x of path.subpaths) trace(P, x, l, t);
      q.lineWidth = stroke.width * (stroke.align === 'center' ? 1 : 2); q.lineCap = stroke.cap; q.lineJoin = stroke.join; q.miterLimit = Math.max(1, stroke.miter || 10);
      if (stroke.dash.length) { q.setLineDash(stroke.dash.map(d => d * stroke.width)); q.lineDashOffset = stroke.dashOffset * stroke.width; }
      q.stroke(P);
      if (stroke.align !== 'center') { q.globalCompositeOperation = stroke.align === 'inside' ? 'destination-in' : 'destination-out'; q.drawImage(A, 0, 0); }
      const c = canvas(w, h), cg = c.getContext('2d');
      await paintOn(cg, stroke.paint, [l, t, w, h], l, t, doc);
      cg.globalCompositeOperation = 'destination-in'; cg.drawImage(s, 0, 0);
      g.globalAlpha = stroke.opacity === undefined ? 1 : stroke.opacity; g.drawImage(c, 0, 0); g.globalAlpha = 1;
    }
    return { l, t, w, h, canvas: out };
  }

  return { ramp, gradientPx, fill, shape, area, parts, boundsOf };
}
const TGPsdDraw = TGPsdDrawFactory();
if (typeof module !== 'undefined' && module.exports) module.exports = TGPsdDraw;
