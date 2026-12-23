/* TGPaint: what fills a shape besides one colour. A paint is
     { kind: 'none' }
     { kind: 'gradient', style: linear | radial | angle | reflected | diamond, from: [u, v], to: [u, v] (fractions of the
       box), stops: [[at 0..1, '#rrggbb', opacity 0..1, midpoint to the next 0..1]], smooth?: true }
     { kind: 'pattern', pattern: a name (Layer Style's) or 'media:<id>', scale, angle, x, y (units),
       color, back: a built-in pattern's marks and what is behind them ('none': see-through); left out: its own greys }
   and undefined for the layer's colour.
     clean(p)                       every value checked, or undefined
     make(style)                    a new gradient
     ramp(p, n)                     n + 1 colours along it (RGBA bytes): midpoints, opacities and Photoshop's Smooth included
     style(g, p, box, tile)         what g.fillStyle should be over box { x, y, w, h }; tile(name, p) -> a canvas for a pattern
     css(p)                         a CSS background for swatches
     svg(p, box, id)                an SVG gradient definition, or null (it has no such)
     fromPs(g, w, h)                Photoshop's angle, scale, offset and stops over a box w × h -> a paint
   No DOM but what style is given. Test: node --test _test/paint.test.js */
function TGPaintFactory() {
  'use strict';
  const STYLES = ['linear', 'radial', 'angle', 'reflected', 'diamond'];
  const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null ? Math.min(hi, Math.max(lo, +v)) : d), r5 = v => Math.round(v * 1e5) / 1e5;
  const isHex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v), hexOf = c => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join(''), rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const pt = (p, d) => (Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(+v)) ? p.map(v => r5(num(v, -50, 50, 0))) : d);
  // how far a Smooth gradient has faded out, in 20 steps from its solid end to its clear one (measured on a file Photoshop made)
  const FADE = [0, 0.062, 0.133, 0.21, 0.289, 0.366, 0.442, 0.513, 0.58, 0.642, 0.698, 0.748, 0.798, 0.844, 0.884, 0.919, 0.949, 0.972, 0.992, 0.999, 1];
  const fade = t => { const i = Math.min(19, Math.floor(t * 20)); return FADE[i] + (FADE[i + 1] - FADE[i]) * (t * 20 - i); };
  function clean(p) {
    if (!p || typeof p !== 'object') return undefined;
    if (p.kind === 'none') return { kind: 'none' };
    if (p.kind === 'pattern') return { kind: 'pattern', pattern: typeof p.pattern === 'string' && /^(media:)?[\w-]{1,60}$/.test(p.pattern) ? p.pattern : 'grid', scale: num(p.scale, 0.01, 50, 1), angle: num(p.angle, -360, 360, 0), x: num(p.x, -1e4, 1e4, 0), y: num(p.y, -1e4, 1e4, 0),
      ...(isHex(p.color) ? { color: p.color.toLowerCase() } : {}), ...(isHex(p.back) ? { back: p.back.toLowerCase() } : p.back === 'none' ? { back: 'none' } : {}) };
    if (p.kind !== 'gradient') return undefined;
    const stops = (Array.isArray(p.stops) ? p.stops : []).filter(s => Array.isArray(s) && isHex(s[1])).slice(0, 32).map(s => [r5(num(s[0], 0, 1, 0)), s[1].toLowerCase(), r5(num(s[2], 0, 1, 1)), r5(num(s[3], 0.01, 0.99, 0.5))]).sort((a, b) => a[0] - b[0]);
    while (stops.length < 2) stops.push([stops.length, stops.length ? stops[0][1] : '#000000', 1, 0.5]);
    return { kind: 'gradient', style: STYLES.includes(p.style) ? p.style : 'linear', from: pt(p.from, [0.5, 0]), to: pt(p.to, [0.5, 1]), stops, ...(p.smooth === true ? { smooth: true } : {}) };
  }
  const make = (style = 'linear', a = '#000000', b = '#ffffff') => clean({ kind: 'gradient', style, ...(style === 'linear' ? {} : { from: [0.5, 0.5], to: [1, 0.5] }), stops: [[0, a], [1, b]] });
  // the colour at t: [r, g, b, a 0..1]
  function at(p, t) {
    const s = p.stops;
    if (t <= s[0][0]) return [...rgbOf(s[0][1]), s[0][2]];
    for (let i = 1; i < s.length; i++) if (t <= s[i][0]) {
      const a = s[i - 1], b = s[i], d = b[0] - a[0], m = a[3] === undefined ? 0.5 : a[3];
      let f = d > 0 ? (t - a[0]) / d : 1;
      f = f < m ? f / m * 0.5 : 0.5 + (f - m) / (1 - m) * 0.5;
      const A = rgbOf(a[1]), B = rgbOf(b[1]), fa = p.smooth && a[2] !== b[2] ? (a[2] > b[2] ? fade(f) : 1 - fade(1 - f)) : f;
      return [...A.map((v, k) => v + (B[k] - v) * f), a[2] + (b[2] - a[2]) * fa];
    }
    const e = s[s.length - 1];
    return [...rgbOf(e[1]), e[2]];
  }
  function ramp(p, n = 256) {
    const out = new Uint8ClampedArray((n + 1) * 4);
    for (let i = 0; i <= n; i++) { const c = at(p, i / n); out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = c[3] * 255; }
    return out;
  }
  // the places a straight blend between would show: the stops, their midpoints, and steps where it bends (Smooth, see-through)
  function knots(p) {
    const s = p.stops, out = new Set([0, 1]);
    for (let i = 0; i < s.length; i++) {
      out.add(s[i][0]);
      const b = s[i + 1];
      if (!b) break;
      const d = b[0] - s[i][0], bends = p.smooth && s[i][2] !== b[2];
      if (Math.abs(s[i][3] - 0.5) > 1e-4) out.add(s[i][0] + d * s[i][3]);
      if (bends) for (let k = 1; k < 20; k++) out.add(s[i][0] + d * k / 20);
    }
    return [...out].sort((x, y) => x - y);
  }
  const rgba = c => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${r5(c[3])})`;
  // [where, colour], with both colours where two stops share a place
  function list(p, flip) {
    const out = [];
    for (const k of knots(p)) {
      const same = p.stops.filter(s => Math.abs(s[0] - k) < 1e-6);
      if (same.length > 1 && k > 0) out.push([k, rgba([...rgbOf(same[0][1]), same[0][2]])]);
      out.push([k, rgba(same.length > 1 ? [...rgbOf(same[same.length - 1][1]), same[same.length - 1][2]] : at(p, k))]);
    }
    return flip ? out.map(([k, c]) => [1 - k, c]).reverse() : out;
  }
  const ends = (p, b) => [b.x + p.from[0] * b.w, b.y + p.from[1] * b.h, b.x + p.to[0] * b.w, b.y + p.to[1] * b.h];
  function style(g, p, b, tile) {
    if (!p) return null;
    if (p.kind === 'pattern') {
      const c = tile && tile(p.pattern, p);
      if (!c) return null;
      const f = g.createPattern(c, 'repeat'), k = p.scale / 30;      // (a tile's pixel is a document pixel)
      if (f && f.setTransform) f.setTransform(new DOMMatrix().translate(b.x + p.x, b.y + p.y).rotate(p.angle).scale(k, k));
      return f;
    }
    if (p.kind !== 'gradient') return null;
    const [x0, y0, x1, y1] = ends(p, b), r = Math.hypot(x1 - x0, y1 - y0) || 1e-6;
    let f;
    if (Math.hypot(x1 - x0, y1 - y0) < 1e-6) return rgba(at(p, 1));      // (both ends in one place: its last colour, as Photoshop’s)
    if (p.style === 'radial') f = g.createRadialGradient(x0, y0, 0, x0, y0, r);
    else if (p.style === 'angle' && g.createConicGradient) f = g.createConicGradient(Math.atan2(y1 - y0, x1 - x0), x0, y0);
    else if (p.style === 'reflected') f = g.createLinearGradient(2 * x0 - x1, 2 * y0 - y1, x1, y1);
    else if (p.style === 'diamond' && typeof document !== 'undefined') return diamond(g, p, x0, y0, x1, y1, b);
    else f = g.createLinearGradient(x0, y0, x1, y1);
    if (p.style === 'reflected') { const L = list(p); for (const [k, c] of L.slice().reverse()) f.addColorStop(0.5 - k / 2, c); for (const [k, c] of L) f.addColorStop(0.5 + k / 2, c); }
    else for (const [k, c] of list(p, p.style === 'angle')) f.addColorStop(Math.min(1, Math.max(0, k)), c);      // (Photoshop turns it the other way)
    return f;
  }
  let diaCv = null, diaKey = '';
  // a square tile big enough for the whole box (and what a stroke reaches past it)
  function diamond(g, p, x0, y0, x1, y1, b) {
    const r = Math.hypot(x1 - x0, y1 - y0), far = Math.max(...[[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(q => Math.hypot(q[0] - x0, q[1] - y0))) * 1.25 + r * 0.25, M = Math.pow(2, Math.ceil(Math.log2(Math.max(1.02, Math.min(256, far / r))))), N = 1024, key = JSON.stringify([p.stops, p.smooth, M]);
    if (key !== diaKey) {
      diaCv = document.createElement('canvas'); diaCv.width = diaCv.height = N; diaKey = key;
      const c = diaCv.getContext('2d'), im = c.createImageData(N, N), R = ramp(p, 1024), unit = N / 2 / M;
      for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) { const t = Math.min(1, (Math.abs(x + 0.5 - N / 2) + Math.abs(y + 0.5 - N / 2)) / unit), k = Math.round(t * 1024) * 4; for (let j = 0; j < 4; j++) im.data[i + j] = R[k + j]; }
      c.putImageData(im, 0, 0);
    }
    const f = g.createPattern(diaCv, 'no-repeat'), k = r / (N / 2 / M);
    f.setTransform(new DOMMatrix().translate(x0, y0).rotate(Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI).scale(k, k).translate(-N / 2, -N / 2));
    return f;
  }
  function css(p) {
    if (!p) return '';
    if (p.kind !== 'gradient') return 'none';
    return `linear-gradient(90deg, ${list(p).map(([k, c]) => c + ' ' + r5(k * 100) + '%').join(', ')})`;
  }
  function svg(p, b, id) {
    if (!p || p.kind !== 'gradient' || !['linear', 'radial', 'reflected'].includes(p.style)) return null;
    let [x0, y0, x1, y1] = ends(p, b), L = list(p);
    if (p.style === 'reflected') { L = [...L.slice().reverse().map(([k, c]) => [0.5 - k / 2, c]), ...L.map(([k, c]) => [0.5 + k / 2, c])]; x0 = 2 * x0 - x1; y0 = 2 * y0 - y1; }
    const st = L.map(([k, c]) => { const m = /rgba\((\d+),(\d+),(\d+),([\d.]+)\)/.exec(c); return `<stop offset="${r5(k)}" stop-color="${hexOf([+m[1], +m[2], +m[3]])}"${+m[4] < 1 ? ` stop-opacity="${m[4]}"` : ''}/>`; }).join('');
    return p.style === 'radial' ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${r5(x0)}" cy="${r5(y0)}" r="${r5(Math.hypot(x1 - x0, y1 - y0))}">${st}</radialGradient>`
      : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${r5(x0)}" y1="${r5(y0)}" x2="${r5(x1)}" y2="${r5(y1)}">${st}</linearGradient>`;
  }
  function fromPs(g, w, h) {
    const a = (g.angle || 0) * Math.PI / 180, co = Math.cos(a), si = -Math.sin(a), s = Math.max(0.01, g.scale || 1), cx = w / 2 + (g.x || 0) * w, cy = h / 2 + (g.y || 0) * h, half = (Math.abs(w * co) + Math.abs(h * si)) * s / 2 || 1;
    const F = (x, y) => [x / w, y / h], from = g.style === 'linear' || !STYLES.includes(g.style) ? F(cx - co * half, cy - si * half) : F(cx, cy), to = F(cx + co * half, cy + si * half);
    // colours and opacities have stops of their own in Photoshop: one list, where either has one
    const cs = (g.stops && g.stops.length ? g.stops : [{ at: 0, mid: 0.5, color: [0, 0, 0] }, { at: 1, mid: 0.5, color: [255, 255, 255] }]).slice().sort((x, y) => x.at - y.at), al = (g.alpha && g.alpha.length ? g.alpha : [{ at: 0, mid: 0.5, opacity: 1 }]).slice().sort((x, y) => x.at - y.at);
    const val = (L, t, get) => { if (t <= L[0].at) return get(L[0]); for (let i = 1; i < L.length; i++) if (t <= L[i].at) { const d = L[i].at - L[i - 1].at, m = Math.min(0.99, Math.max(0.01, L[i].mid === undefined ? 0.5 : L[i].mid)); let f = d > 0 ? (t - L[i - 1].at) / d : 1; f = f < m ? f / m * 0.5 : 0.5 + (f - m) / (1 - m) * 0.5; const A = get(L[i - 1]), B = get(L[i]); return A.map((v, k) => v + (B[k] - v) * f); } return get(L[L.length - 1]); };
    const mids = L => L.flatMap((x, i) => (i && Math.abs((x.mid === undefined ? 0.5 : x.mid) - 0.5) > 1e-3 ? [L[i - 1].at + (x.at - L[i - 1].at) * x.mid] : []));
    const places = [...new Set([...cs.map(x => x.at), ...al.map(x => x.at), ...mids(cs), ...mids(al)].map(v => r5(Math.min(1, Math.max(0, v)))))].sort((x, y) => x - y);
    let stops = (places.length ? places : [0, 1]).map(t => [t, hexOf(val(cs, t, x => x.color)), r5(val(al, t, x => [x.opacity])[0]), 0.5]);
    if (g.reverse) stops = stops.map(x => [r5(1 - x[0]), x[1], x[2], 0.5]).reverse();
    return clean({ kind: 'gradient', style: g.style, from, to, stops, smooth: g.method === 'smooth' });
  }
  const api = { STYLES, clean, make, at, ramp, list, ends, style, css, svg, fromPs };
  return api;
}
const TGPaint = TGPaintFactory();
if (typeof module !== 'undefined' && module.exports) module.exports = TGPaint;
