/* Typegen app: Blender's Array, Mirror and Solidify as modifiers in a layer's Effects stack (app-stack.js, Add modifier ›
   Generate), outside 3D frames: each works on everything above it in the stack, as Blender's work on the mesh above
   them, and the ones below get its result (a Volume below an Array extrudes the whole row). Settings use Blender's names:
   Array (count, relative offset in sizes of the shape, constant offset in px at 100 %), Mirror (X / Y; the line through
   the middle of the shape, Blender's origin, or along an edge), Solidify (thickness in px at 100 %, offset: -1 inward,
   0 centred, 1 outward; the shape becomes a wall of that thickness along its edge, the outside part coloured as the
   nearest edge). Data: a stack entry { type, on, v } (cleanStackList in app.js). Shares one scope with the other app
   files: classic scripts, loaded in order by index.html (see app.js). */

/* ---------------- the three modifiers ---------------- */
const lmB = v => !!v, lmN = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const lmV2 = (v, d, lo, hi) => (Array.isArray(v) && v.length === 2 ? v.map((x, i) => lmN(x, d[i], lo, hi)) : d.slice());
const LMOD = {
  array: {
    name: 'Array', icon: '<rect x="1.5" y="5" width="4" height="6" rx=".8"/><rect x="6" y="5" width="4" height="6" rx=".8"/><rect x="10.5" y="5" width="4" height="6" rx=".8"/>',
    clean: v => (v = v || {}, { count: Math.round(lmN(v.count, 2, 1, 100)), use_relative_offset: v.use_relative_offset === undefined ? true : lmB(v.use_relative_offset),
      relative_offset_displace: lmV2(v.relative_offset_displace, [1, 0], -20, 20), use_constant_offset: lmB(v.use_constant_offset),
      constant_offset_displace: lmV2(v.constant_offset_displace, [30, 0], -5000, 5000) }),
  },
  mirror: {
    name: 'Mirror', icon: '<path d="M8 1.5v13" stroke-dasharray="1.6 1.4"/><path d="M6 4 2 8l4 4zM10 4l4 4-4 4z"/>',
    // line: 'centre' / 'start' / 'end' of the shape, 'board' the middle of its artboard, 'line' a line drawn on the canvas
    // (at: [x of the upright line, y of the level line] in design units)
    clean: v => (v = v || {}, { use_axis: Array.isArray(v.use_axis) && v.use_axis.length === 2 ? v.use_axis.map(lmB) : [true, false],
      line: ['centre', 'start', 'end', 'board', 'line'].includes(v.line) ? v.line : 'centre',
      at: Array.isArray(v.at) && v.at.length === 2 ? v.at.map(x => (Number.isFinite(+x) && x !== null ? +x : null)) : [null, null] }),
  },
  solidify: {
    name: 'Solidify', icon: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><rect x="5.5" y="5.5" width="5" height="5" rx="1"/>',
    clean: v => (v = v || {}, { thickness: lmN(v.thickness, 8, 0.25, 2000), offset: lmN(v.offset, -1, -1, 1) }),
  },
  graphite: {
    name: 'Graphite Grain',
    words: 'pencil charcoal paper texture noise faded fade grainy sketch tooth smudge',
    icon: '<path d="M2 12l10-10 2 2L4 14H2zM6 12h1m2 0h1m2 0h1M8 14h1m2 0h1"/>',
    // look: a ready-made set (GRAPHITE_LOOKS) or 'custom' once a setting is moved. Sizes in px at 100 %.
    clean: (v = {}) => {
      const d = GRAPHITE_LOOKS.reference, n = (k, lo, hi) => lmN(v?.[k], d[k], lo, hi);
      return { look: GRAPHITE_LOOKS[v?.look] || v?.look === 'custom' ? v.look : 'reference',
        tone: n('tone', 0, 1), fade: n('fade', 0, 1), weight: n('weight', 0.5, 60), line: n('line', 0, 1), lineSize: n('lineSize', 0.3, 20), vein: n('vein', 0, 1), veinSize: n('veinSize', 1, 60), grain: n('grain', 0, 1), size: n('size', 0.3, 12),
        smudge: n('smudge', 0, 1), smudgeSize: n('smudgeSize', 4, 400), streak: n('streak', 0, 1), angle: n('angle', -90, 90),
        edge: n('edge', 0, 1), seed: Math.round(lmN(v?.seed, 23, 0, 9999)) };
    },
    reach: () => 0,
    pass(data, w, h, v, k) {
      return { canvas: stkFrom(lmGraphite(data, w, h, v, k / Z100), w, h), ox: 0, oy: 0 };
    },
    rows(v, { live, redo }) {
      const pct = x => Math.round(x * 100) + '%', px = x => (+x).toFixed(1) + ' px';
      const set = (key, x) => { v[key] = x; v.look = 'custom'; live(); };
      const row = (icon, title, key, lo, hi, step, fmt) => pSlider(icon, title, lo, hi, step, () => v[key], x => set(key, x), fmt);
      return [
        pSelect('stipple', 'Look: a ready-made pencil; moving any setting makes it your own',
          [...Object.entries(GRAPHITE_LOOKS).map(([id, l]) => [id, l.name]), ['custom', 'Custom']], () => v.look,
          x => { const l = GRAPHITE_LOOKS[x]; if (l) { for (const key in l) if (key !== 'name') v[key] = l[key]; } v.look = x; fxRev++; redo(); }),
        row('opacity', 'Tone: how dark the graphite is where it is heaviest', 'tone', 0, 1, 0.01, pct),
        row('opacity', 'Fade: how much lighter thin strands, tips and edges are', 'fade', 0, 1, 0.01, pct),
        row('size', 'Weight: how thick the ink must be to carry the full tone', 'weight', 0.5, 60, 0.5, px),
        row('stroke', 'Edge line: wide parts drawn darker along their edges, lighter inside', 'line', 0, 1, 0.01, pct),
        row('size', 'Edge line width', 'lineSize', 0.3, 20, 0.1, px),
        row('stroke', 'Veins: dark strands drawn down the middle of wide parts, the webbing between them paler', 'vein', 0, 1, 0.01, pct),
        row('size', 'Vein spacing: how wide a part must be to split into veins', 'veinSize', 1, 60, 0.5, px),
        row('stipple', 'Grain: how much paper shows through the graphite', 'grain', 0, 1, 0.01, pct),
        row('size', 'Grain size: the paper tooth', 'size', 0.3, 12, 0.1, px),
        row('stipple', 'Smudge: uneven, rubbed patches of tone', 'smudge', 0, 1, 0.01, pct),
        row('size', 'Smudge size', 'smudgeSize', 4, 400, 1, x => Math.round(x) + ' px'),
        row('stipple', 'Streaks: the grain drawn out in one direction, like pencil strokes', 'streak', 0, 1, 0.01, pct),
        row('turns', 'Streak angle', 'angle', -90, 90, 1, x => Math.round(x) + '°'),
        row('stipple', 'Edge wear: ragged, broken edges', 'edge', 0, 1, 0.01, pct),
        row('stipple', 'Seed: another sheet of paper', 'seed', 0, 9999, 1, x => String(Math.round(x))),
      ];
    },
  },
};
const lmodOf = type => (Object.prototype.hasOwnProperty.call(LMOD, type) ? LMOD[type] : null);
const lmodNew = type => ({ type, on: true, v: LMOD[type].clean() });

// Graphite Grain's ready-made looks (the first is the default: matched to references/vesper/vesper-veil-ref.png)
const GRAPHITE_LOOKS = {
  reference: { name: 'Graphite study', tone: 1, fade: 0.6, weight: 11, line: 0.4, lineSize: 3, vein: 0.85, veinSize: 6, grain: 0.42, size: 1.5, smudge: 0.5, smudgeSize: 34, streak: 0.3, angle: -38, edge: 0.2 },
  soft: { name: 'Soft 2B', vein: 0.3, veinSize: 7, line: 0.2, lineSize: 3, tone: 0.97, fade: 0.42, weight: 5, grain: 0.42, size: 1.4, smudge: 0.55, smudgeSize: 60, streak: 0.12, angle: -38, edge: 0.25 },
  hard: { name: 'Hard H', vein: 0.5, veinSize: 4, line: 0.55, lineSize: 1.5, tone: 0.72, fade: 0.72, weight: 9, grain: 0.75, size: 0.9, smudge: 0.2, smudgeSize: 35, streak: 0.55, angle: -30, edge: 0.5 },
  charcoal: { name: 'Charcoal', vein: 0.15, veinSize: 8, line: 0.1, lineSize: 3, tone: 1, fade: 0.3, weight: 4, grain: 0.8, size: 2.2, smudge: 0.6, smudgeSize: 30, streak: 0.15, angle: -45, edge: 0.7 },
  faint: { name: 'Faint sketch', vein: 0.5, veinSize: 5, line: 0.5, lineSize: 1.5, tone: 0.6, fade: 0.8, weight: 10, grain: 0.7, size: 1, smudge: 0.3, smudgeSize: 50, streak: 0.4, angle: -35, edge: 0.55 },
};

// Graphite on paper, on the alpha only (colour and the layer underneath stay as they are):
//   tone follows how thick the ink is there (a distance transform): thin strands, tips and edges carry less graphite;
//   the paper's tooth breaks it up, more where it is light (graphite catches only the tops of the tooth);
//   smudges vary the tone in broad patches, streaks draw the tooth out in one direction, edge wear frays the outline.
let LM_GN = null;
function lmGraphite(data, w, h, v, scale) {
  const N = w * h, out = new Uint8ClampedArray(data);
  if (!LM_GN) {      // one tile of value noise, 256 x 256, sampled with offsets per seed and layer of noise
    LM_GN = new Float32Array(65536);
    let x = 2463534242;
    for (let i = 0; i < 65536; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; LM_GN[i] = (x >>> 0) / 4294967296; }
  }
  const T = LM_GN, sm = t => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = sm(x - ix), fy = sm(y - iy), a = ix & 255, b = (ix + 1) & 255, c = (iy & 255) << 8, d = ((iy + 1) & 255) << 8;
    const p = T[c + a] + (T[c + b] - T[c + a]) * fx, q = T[d + a] + (T[d + b] - T[d + a]) * fx;
    return p + (q - p) * fy;
  };
  // inside distance in device px (two-pass chamfer, 1 / 1.414), from the half-covered edge
  const D = new Float32Array(N), BIG = 1e9;
  for (let i = 0; i < N; i++) D[i] = data[i * 4 + 3] >= 128 ? BIG : 0;
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    if (!D[i]) continue;
    let d = D[i];
    d = x > 0 ? Math.min(d, D[i - 1] + 1) : Math.min(d, 1);
    if (y > 0) { d = Math.min(d, D[i - w] + 1); if (x > 0) d = Math.min(d, D[i - w - 1] + 1.414); if (x < w - 1) d = Math.min(d, D[i - w + 1] + 1.414); } else d = Math.min(d, 1);
    D[i] = d;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1, i = y * w + x; x >= 0; x--, i--) {
    if (!D[i]) continue;
    let d = D[i];
    d = x < w - 1 ? Math.min(d, D[i + 1] + 1) : Math.min(d, 1);
    if (y < h - 1) { d = Math.min(d, D[i + w] + 1); if (x < w - 1) d = Math.min(d, D[i + w + 1] + 1.414); if (x > 0) d = Math.min(d, D[i + w - 1] + 1.414); } else d = Math.min(d, 1);
    D[i] = d;
  }
  // the ink's local width: the deepest inside distance within `weight` round each pixel (a square max filter, two passes)
  const s = Math.max(0.05, scale), full = Math.max(0.5, v.weight * s), R = Math.min(24, Math.ceil(full / 2)), M = new Float32Array(N), M2 = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    if (!data[i * 4 + 3]) continue;
    let m = 0;
    for (let k = Math.max(0, x - R), e = Math.min(w - 1, x + R); k <= e; k++) if (D[y * w + k] > m) m = D[y * w + k];
    M[i] = m;
  }
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    if (!data[i * 4 + 3]) continue;
    let m = 0;
    for (let k = Math.max(0, y - R), e = Math.min(h - 1, y + R); k <= e; k++) if (M[k * w + x] > m) m = M[k * w + x];
    M2[i] = m;
  }
  const lineW = Math.max(0.5, v.lineSize * s), line = v.line;
  // veins: where the inside distance stands above its neighbourhood's mean, the ink's centre lines (round its windows they
  // make a web of strands, as the reference's masses read); the mean is a box over vein spacing (an integral image)
  const vein = v.vein, VR = Math.max(1, Math.round(v.veinSize * s)), V = vein ? new Float32Array(N) : null;
  if (vein) {
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += D[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
      if (D[i] < 1.5) continue;
      const x0 = Math.max(0, x - VR), x1 = Math.min(w, x + VR + 1), y0 = Math.max(0, y - VR), y1 = Math.min(h, y + VR + 1);
      const mean = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const r = (D[i] - mean) / VR, z = Math.min(1, Math.max(0, (r - 0.12) / 0.25));      // (a ridge stands about VR / 2 above)
      V[i] = z * z * (3 - 2 * z);
    }
    // a vein is a band, not a hairline: spread over half the spacing (box blur, two passes) and lifted back to full
    const B = Math.max(1, Math.round(VR / 2)), T2 = new Float32Array(N);
    for (let y = 0; y < h; y++) { let acc = 0; for (let x = -B; x < w; x++) { if (x + B < w) acc += V[y * w + x + B]; if (x - B - 1 >= 0) acc -= V[y * w + x - B - 1]; if (x >= 0) T2[y * w + x] = acc / (2 * B + 1); } }
    for (let x = 0; x < w; x++) { let acc = 0; for (let y = -B; y < h; y++) { if (y + B < h) acc += T2[(y + B) * w + x]; if (y - B - 1 >= 0) acc -= T2[(y - B - 1) * w + x]; if (y >= 0) V[y * w + x] = Math.min(1, 2.6 * acc / (2 * B + 1)); } }
  }
  const tooth = Math.max(0.35, v.size * s), blot = Math.max(2, v.smudgeSize * s);
  const sx = (v.seed * 37) % 256, sy = (v.seed * 91) % 256, ang = v.angle * Math.PI / 180, ca = Math.cos(ang), sa = Math.sin(ang);
const fade = v.fade, tone = v.tone, grain = v.grain, smudge = v.smudge, streak = v.streak, edge = v.edge, wear = 1.6 * s;
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    const a0 = data[i * 4 + 3];
    if (!a0) continue;
    // how wide the ink is here (0 a hairline, 1 `weight` across): thin strands and tips carry less graphite
    const th = Math.min(1, (M2[i] + 0.5) * 2 / full);
    let t = tone * (1 - fade * Math.pow(1 - th, 1.4));
    // the edge line: inside a wide part, past `lineSize` from its edge, the tone eases off
    if (line || vein) {
      // inside a wide part the tone eases off past `lineSize` from the edge (and further with veins: the webbing is pale)...
      const z = Math.min(1, Math.max(0, (D[i] - 1.5 * lineW) / (3 * lineW))), zz = z * z * (3 - 2 * z);      // (only wide parts: a strand stays solid)
      const pale = Math.min(0.85, line + 0.45 * vein) * zz;
      // ...except along its veins, which stay dark
      t *= 1 - pale * (vein ? 1 - vein * V[i] : 1);
    }
    if (smudge) {
      const m = 0.65 * noise(x / blot + sx, y / blot + sy) + 0.35 * noise(x / (blot * 0.37) + sy, y / (blot * 0.37) + sx);
      t *= 1 - smudge * 0.8 * Math.max(0, m - 0.3) / 0.7;
    }
    let n = 0.62 * noise(x / tooth + sx + 40, y / tooth + sy + 40) + 0.38 * noise(x / (tooth * 0.5) + sx + 90, y / (tooth * 0.5) + sy + 90);
    if (streak) {
      const u = (x * ca + y * sa) / (tooth * 7), q = (-x * sa + y * ca) / (tooth * 0.9);
      n += streak * (noise(u + sx + 150, q + sy + 150) - n) * 0.75;
    }
    // graphite catches on the tooth: a heavy tone fills it nearly solid, a light one only its tops
    n = Math.min(1, Math.max(0, (n - 0.5) * 1.45 + 0.5));
    let dep = t * (1 - grain * Math.pow(n, 0.5 + 2.4 * t));
    if (edge && D[i] < 3 * wear) {
      const r = noise(x / (tooth * 2.5) + sx + 200, y / (tooth * 2.5) + sy + 200);
      dep *= Math.min(1, Math.max(0, (D[i] + 0.5 - edge * 2.2 * wear * r) / wear));
    }
    out[i * 4 + 3] = a0 * Math.max(0, Math.min(1, dep));
  }
  return out;
}

// Vesper Veil is drawn in graphite: the first Vesper Veil stroke on a design layer gives the layer a Graphite Grain
// modifier (its own settings, editable in Properties › Effects). Taken off, it stays off: only the first stroke adds it.
function veilGrainFor(st) {
  if (!designing() || !st || !st.brush) return;
  const veil = id => { const b = font.brushes.find(x => x.id === id); return !!b && b.nodes.some(n => n.type === 'thornlace'); };
  const l = G();
  const at = l && l.strokes ? l.strokes.indexOf(st) : -1;      // (pieces split off it at its corners come after it)
  if (at < 0 || !veil(st.brush) || l.strokes.slice(0, at).some(x => veil(x.brush))) return;
  const stack = stkMake(l);
  if (!stack.some(s => s.type === 'graphite')) { stack.push(lmodNew('graphite')); fxRev++; }
}

/* ----- shared ----- */
// the layer's own axes on the device (unit vectors): x along its width, y along its height, so a turned layer's copies
// and folds follow it, as Blender's work in the object's own space
// (a box layer's own turn / slant, tfMat, is drawn inside the layer: it is added to the view's)
function lmAxes(t, l) {
  const n = (x, y) => { const q = Math.hypot(x, y) || 1; return [x / q, y / q]; };
  const A = t ? [t.a, t.b, t.c, t.d] : [1, 0, 0, 1], m = l && isBox(l) && tfOn(l) ? tfMat(l) : [1, 0, 0, 1];
  return [n(A[0] * m[0] + A[2] * m[1], A[1] * m[0] + A[3] * m[1]), n(A[0] * m[2] + A[2] * m[3], A[1] * m[2] + A[3] * m[3])];
}
// the extent of the visible pixels of an RGBA crop along each axis: [[lo, hi] along x, [lo, hi] along y], or null
function lmExtent(data, w, h, ax) {
  const e = [[Infinity, -Infinity], [Infinity, -Infinity]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] <= 8) continue;
    for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) for (let i = 0; i < 2; i++) { const u = cx * ax[i][0] + cy * ax[i][1]; if (u < e[i][0]) e[i][0] = u; if (u > e[i][1]) e[i][1] = u; }
  }
  return e[0][0] <= e[0][1] ? e : null;
}
const LM_MOST = 36e6;      // (device pixels a pass may make)
// how far a modifier reaches past what it is given (units), from the layer's own size
function lmodReach(s, l) {
  let b = null; try { b = l && l.kind ? ownBounds(l) : null; } catch (e) { /* a guess */ }
  const ok = b && b.every(Number.isFinite), W = ok ? b[2] - b[0] : 10, H = ok ? b[3] - b[1] : 10, v = LMOD[s.type].clean(s.v);      // (a text layer not laid out yet has no size: a guess)
  if (LMOD[s.type].reach) return LMOD[s.type].reach(v, W, H);      // (the modifiers of app-layermods-blender.js)
  if (s.type === 'array') {
    const n = v.count - 1, r = v.use_relative_offset ? v.relative_offset_displace : [0, 0], c = v.use_constant_offset ? v.constant_offset_displace.map(p => p / Z100) : [0, 0];
    return n * Math.max(Math.abs(r[0] * W + c[0]), Math.abs(r[1] * H + c[1]));
  }
  if (s.type === 'mirror') {
    const at = lmMirrorAt(v, l);
    if (at && l) {      // (a fold on a line of the design: the copy lands as far past it as the shape is short of it)
      const q = quadBounds(l);
      return Math.max(...[0, 1].map(i => (v.use_axis[i] && at[i] !== null ? Math.abs(2 * at[i] - q[i] - q[i + 2]) : 0)));
    }
    return (v.line === 'centre' ? 0.5 : 1) * Math.max(W, H);
  }
  return v.thickness / Z100 * (1 + v.offset) / 2 + 0.2;
}

// the part of a layer's reach that is its Array / Mirror / Solidify modifiers (fxBoundsOf leaves it out)
const lmodStackReach = l => (l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack.reduce((r, s) => r + (s && s.on !== false && lmodOf(s.type) ? lmodReach(s, l) : 0), 0) : 0);

/* ----- where an Array's copies are, for selecting: the outline round them all and clicks on any copy (app-pick.js) ----- */
// the step between copies in design units, as the Array last drew it (by layer and settings); until it has drawn, a guess
// from the layer's box
const LM_STEPS = new Map();
function lmStepPut(l, v, st) {
  LM_STEPS.set(l.id + '|' + JSON.stringify(v), st);
  while (LM_STEPS.size > 200) LM_STEPS.delete(LM_STEPS.keys().next().value);
}
function lmStepOf(l, v) {
  const kept = LM_STEPS.get(l.id + '|' + JSON.stringify(v));
  if (kept) return kept;
  let b = null; try { b = layerBox(l); } catch (e) { /* none yet */ }
  const W = b ? b[2] - b[0] : 0, H = b ? b[3] - b[1] : 0;
  const d = [0, 1].map(i => (v.use_relative_offset ? v.relative_offset_displace[i] * (i ? H : W) : 0) + (v.use_constant_offset ? v.constant_offset_displace[i] / Z100 : 0));
  const a = (+l.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [c * d[0] - s * d[1], s * d[0] + c * d[1]];
}
// every copy's offset from the layer (design units), [0, 0] first; Arrays one after another multiply (at most 400)
function lmodCopies(l) {
  let offs = [[0, 0]];
  const st = l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : null;
  if (!st) return offs;
  for (const s of st) {
    if (!s || s.on === false || s.type !== 'array') continue;
    const v = LMOD.array.clean(s.v), d = lmStepOf(l, v), next = [];
    for (const o of offs) for (let i = 0; i < v.count && next.length < 400; i++) next.push([o[0] + d[0] * i, o[1] + d[1] * i]);
    offs = next;
  }
  return offs;
}
// the box round every copy (units), or the layer's own box
function lmodBox(l) {
  const b = layerBox(l);
  if (!b) return null;
  const offs = lmodCopies(l);
  if (offs.length < 2) return b;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [dx, dy] of offs) { x0 = Math.min(x0, b[0] + dx); y0 = Math.min(y0, b[1] + dy); x1 = Math.max(x1, b[2] + dx); y1 = Math.max(y1, b[3] + dy); }
  return [x0, y0, x1, y1];
}
// the selected layer with an Array: an outline round all its copies (the layer's own box keeps its handles)
function lmodDrawSel() {
  const l = typeof selMedia === 'function' ? selMedia() : null;
  if (!l || !l.visible || lmodCopies(l).length < 2) return;
  const b = lmodBox(l);
  if (!b) return;
  const x0 = Math.round(view.x + b[0] * view.z) + 0.5, y0 = Math.round(view.y + b[1] * view.z) + 0.5;
  const x1 = Math.round(view.x + b[2] * view.z) + 0.5, y1 = Math.round(view.y + b[3] * view.z) + 0.5;
  ctx.save(); ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  if (typeof tfActive === 'function' && tfActive(l) && tfModeOf(l) === 'free') {      // Free transform (Ctrl T): handles on the whole row's corners too
    ctx.fillStyle = '#fff';
    for (const [x, y] of lmodCorners(l)) { ctx.fillRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); ctx.strokeRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); }
  }
  ctx.restore();
}

/* ----- Free transform on the whole row: a corner of the outline round every copy scales the layer about the opposite one ----- */
// The layer's own handles stay on its own box (the first copy); these sit on the row's corners, and win where both meet.
// Scaling the layer scales its copies' steps with it (relative offsets are in sizes of the shape), so the row keeps its
// shape; the opposite corner of the row stays put. One undo step.
const lmodCorners = l => { const b = lmodBox(l); return b ? [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => [view.x + x * view.z, view.y + y * view.z]) : []; };
let lmScale = null;                      // the drag: { l, A (fixed corner, units), C0 (dragged corner, units), size, x, y, w, h, bw, bh }
function lmScaleAt(e) {
  if (!designing() || tool !== 'move' || e.button !== 0) return null;
  const l = selMedia();
  if (!l || l.locked || !l.visible || !tfActive(l) || tfModeOf(l) !== 'free' || lmodCopies(l).length < 2) return null;
  const r = cv.getBoundingClientRect(), q = [e.clientX - r.left, e.clientY - r.top];
  const i = lmodCorners(l).findIndex(([x, y]) => Math.abs(q[0] - x) <= HANDLE + 3 && Math.abs(q[1] - y) <= HANDLE + 3);
  return i < 0 ? null : { l, i };
}
cv.addEventListener('pointerdown', e => {
  const hit = lmScaleAt(e);
  if (!hit) return;
  e.preventDefault(); e.stopPropagation();
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* a synthetic pointer */ }
  const { l, i } = hit, b = lmodBox(l), P = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
  checkpoint();
  lmScale = { l, A: P[(i + 2) % 4], C0: P[i], size: l.size, x: l.x, y: l.y, w: l.w, h: l.h, bw: l.bw, bh: l.bh };
}, true);
addEventListener('pointermove', e => {
  if (!lmScale) { const h = e.target === cv && lmScaleAt({ ...e, button: 0, clientX: e.clientX, clientY: e.clientY }); if (h) cv.style.cursor = h.i % 2 ? 'nesw-resize' : 'nwse-resize'; return; }
  e.stopPropagation();
  const g = lmScale, l = g.l, r = cv.getBoundingClientRect(), u = [(e.clientX - r.left - view.x) / view.z, (e.clientY - r.top - view.y) / view.z];
  const d = [g.C0[0] - g.A[0], g.C0[1] - g.A[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1;
  const f = Math.max(0.05, ((u[0] - g.A[0]) * d[0] + (u[1] - g.A[1]) * d[1]) / L2);      // (along the diagonal: the row keeps its proportions)
  kindHook(l, 'grow', f, g);
  l.x = g.A[0] + (g.x - g.A[0]) * f; l.y = g.A[1] + (g.y - g.A[1]) * f;
  fxRev++; draw();
}, true);
addEventListener('pointerup', e => {
  if (!lmScale) return;
  e.stopPropagation();
  lmScale = null;
  scheduleSave(); if (typeof renderProps === 'function') renderProps(); draw();
}, true);

/* ----- Array: copies stepped by the shape's size and / or a distance, along the layer's axes; the first copy in front ----- */
function lmArray(data, w, h, v, k, t, l) {
  const ax = lmAxes(t, l), e = lmExtent(data, w, h, ax);
  if (!e || v.count < 2) return null;
  const d = [0, 1].map(i => (v.use_relative_offset ? v.relative_offset_displace[i] * (e[i][1] - e[i][0]) : 0) + (v.use_constant_offset ? v.constant_offset_displace[i] / Z100 * k : 0));
  const st = [ax[0][0] * d[0] + ax[1][0] * d[1], ax[0][1] * d[0] + ax[1][1] * d[1]];
  if (l && k > 0) lmStepPut(l, v, [st[0] / k, st[1] / k]);      // (the step in design units: selecting and clicking the copies, lmodCopies)
  let n = v.count;
  const size = m => [Math.ceil(w + Math.abs(st[0]) * (m - 1)), Math.ceil(h + Math.abs(st[1]) * (m - 1))];
  while (n > 2 && size(n)[0] * size(n)[1] > LM_MOST) n--;
  const [W, H] = size(n), ox = st[0] < 0 ? -st[0] * (n - 1) : 0, oy = st[1] < 0 ? -st[1] * (n - 1) : 0;
  const c = stkCanvas(W, H), g = c.getContext('2d'), src = stkFrom(data, w, h);
  for (let i = n - 1; i >= 0; i--) g.drawImage(src, ox + st[0] * i, oy + st[1] * i);
  return { canvas: c, ox, oy };
}

/* ----- Mirror: a flipped copy across the layer's X, then Y; the fold through the middle of the shape or along an edge ----- */
// A fold may also be on a line of the design: the middle of the layer's artboard ('board'), or a line drawn on the canvas
// ('line'). Those lines are upright and level in the design, not in the layer's own turn. -> [x, y] in design units (null:
// no line that way), or null when the fold is the shape's own
function lmMirrorAt(v, l) {
  if (v.line === 'line') return v.at;
  if (v.line !== 'board') return null;
  const b = l && typeof boardOf === 'function' ? boardOf(l) : null;
  return b ? [b.x + b.w / 2, b.y + b.h / 2] : null;
}
function lmMirror(data, w, h, v, t, l) {
  let ax = lmAxes(t, l), e = lmExtent(data, w, h, ax);
  if (!e || (!v.use_axis[0] && !v.use_axis[1])) return null;
  // (a line of the design: where it is in this pass's pixels, fxPassAt: fxPaint says where the pixels it hands on are)
  const at = lmMirrorAt(v, l), F = at && typeof fxPassAt !== 'undefined' ? fxPassAt : null;
  let lines = null;
  if (F) {
    const T = F.t, dev = (x, y) => [((T.a * x + T.c * y + T.e) - F.R[0]) * F.s - (F.x0 - F.ox), ((T.b * x + T.d * y + T.f) - F.R[1]) * F.s - (F.y0 - F.oy)];
    const n = (x, y) => { const q = Math.hypot(x, y) || 1; return [x / q, y / q]; };
    ax = [n(T.a, T.b), n(T.c, T.d)];
    e = lmExtent(data, w, h, ax);
    lines = [0, 1].map(i => { if (at[i] === null) return null; const p = dev(i ? 0 : at[0], i ? at[1] : 0); return p[0] * ax[i][0] + p[1] * ax[i][1]; });
  }
  let cur = stkFrom(data, w, h), ox = 0, oy = 0;
  for (const i of [0, 1]) {
    if (!v.use_axis[i] || (lines && lines[i] === null)) continue;
    const [nx, ny] = ax[i], [lo, hi] = e[i], L = lines ? lines[i] + ox * nx + oy * ny : v.line === 'start' ? lo : v.line === 'end' ? hi : (lo + hi) / 2;
    if (lines && Math.abs(2 * L - lo - hi) * Math.max(cur.width, cur.height) > LM_MOST) continue;      // (a line too far off for the copy to be made)
    const M = [1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, 2 * L * nx, 2 * L * ny];
    const cw = cur.width, ch = cur.height, pts = [[0, 0], [cw, 0], [0, ch], [cw, ch]];
    const xs = [], ys = [];
    for (const [x, y] of pts) { xs.push(x, M[0] * x + M[2] * y + M[4]); ys.push(y, M[1] * x + M[3] * y + M[5]); }
    const sx = -Math.floor(Math.min(...xs)), sy = -Math.floor(Math.min(...ys));
    const c = stkCanvas(Math.ceil(Math.max(...xs)) + sx, Math.ceil(Math.max(...ys)) + sy), g = c.getContext('2d');
    g.drawImage(cur, sx, sy);
    g.setTransform(M[0], M[1], M[2], M[3], M[4] + sx, M[5] + sy);
    g.drawImage(cur, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    ox += sx; oy += sy;
    for (const j of [0, 1]) { const sh = sx * ax[j][0] + sy * ax[j][1]; e[j][0] += sh; e[j][1] += sh; }      // (the shape moved with the canvas)
    if (i === 0) { const [a, b] = [e[0][0], e[0][1]]; e[0] = [Math.min(a, 2 * (L + sx * nx + sy * ny) - b), Math.max(b, 2 * (L + sx * nx + sy * ny) - a)]; }
    cur = c;
  }
  return { canvas: cur, ox, oy };
}

/* ----- Solidify: the shape as a wall along its edge, t thick, from -1 (all inside) to 1 (all outside) ----- */
// exact distance to the nearest site (Felzenszwalb's lower envelope, rows then columns), with the nearest site's index
function lmEdt(site, W, H) {
  const INF = 1e20, N = Math.max(W, H), f = new Float64Array(N), d = new Float64Array(N), arg = new Int32Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  const d2 = new Float64Array(W * H), col = new Int32Array(W * H), near = new Int32Array(W * H);
  const line = n => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      if (f[q] >= INF) continue;
      if (f[v[0]] >= INF) { v[0] = q; continue; }
      let s;
      while (true) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k]) { v[k] = q; z[k + 1] = INF; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    if (f[v[0]] >= INF) { for (let q = 0; q < n; q++) { d[q] = INF; arg[q] = -1; } return; }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; arg[q] = p; }
  };
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = site[y * W + x] ? 0 : INF;
    line(H);
    for (let y = 0; y < H; y++) { d2[y * W + x] = d[y]; col[y * W + x] = arg[y]; }
  }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = d2[y * W + x];
    line(W);
    for (let x = 0; x < W; x++) { const i = y * W + x, ax = arg[x]; out[i] = Math.sqrt(d[x]); near[i] = ax < 0 || col[y * W + ax] < 0 ? -1 : col[y * W + ax] * W + ax; }
  }
  return { d: out, near };
}
function lmSolidify(data, w, h, v, k) {
  const t = v.thickness / Z100 * k, tOut = t * (1 + v.offset) / 2, tIn = t * (1 - v.offset) / 2, p = Math.ceil(tOut) + 2, W = w + 2 * p, H = h + 2 * p;
  if (W * H > LM_MOST) return null;
  const src = new Uint8ClampedArray(W * H * 4), inside = new Uint8Array(W * H), outside = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) src.set(data.subarray(y * w * 4, (y + 1) * w * 4), ((y + p) * W + p) * 4);
  let any = false;
  for (let i = 0; i < W * H; i++) { const a = src[i * 4 + 3] >= 128; inside[i] = a ? 1 : 0; outside[i] = a ? 0 : 1; any = any || a; }
  if (!any) return null;
  const toIn = lmEdt(inside, W, H), toOut = lmEdt(outside, W, H), out = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    if (inside[i]) {
      const cov = Math.max(0, Math.min(1, tIn - toOut.d[i] + 1));
      out[i * 4] = src[i * 4]; out[i * 4 + 1] = src[i * 4 + 1]; out[i * 4 + 2] = src[i * 4 + 2]; out[i * 4 + 3] = src[i * 4 + 3] * cov;
    } else {
      const cov = Math.max(0, Math.min(1, tOut - toIn.d[i] + 1)), j = toIn.near[i];
      const band = j >= 0 ? 255 * cov : 0, a = Math.max(band, tIn > 0.5 ? src[i * 4 + 3] : 0);      // (an inward wall keeps the shape's soft outer edge)
      if (a <= 0) continue;
      const c = band >= src[i * 4 + 3] && j >= 0 ? j : i;
      out[i * 4] = src[c * 4]; out[i * 4 + 1] = src[c * 4 + 1]; out[i * 4 + 2] = src[c * 4 + 2]; out[i * 4 + 3] = a;
    }
  }
  const c = stkCanvas(W, H);
  c.getContext('2d').putImageData(new ImageData(out, W, H), 0, 0);
  return { canvas: c, ox: p, oy: p };
}

/* ---------------- the stack's hooks (app-stack.js, app-fx.js, app.js) ---------------- */
function lmodPass(data, w, h, s, k, t, l) {
  const v = LMOD[s.type].clean(s.v);
  if (LMOD[s.type].pass) {      // (the modifiers of app-layermods-blender.js: kept by what they were given, as Solidify)
    const ax = lmAxes(t, l).flat().map(x => x.toFixed(3)).join(',');
    return stkMemo(s.type + '|' + JSON.stringify(v) + '|' + w + 'x' + h + '|' + k.toFixed(3) + '|' + ax + '|' + (LMOD[s.type].key ? LMOD[s.type].key(l) + (fxLive.on ? 'q' : '') + '|' : '') + stkSig(data), () => LMOD[s.type].pass(data, w, h, v, k, t, l));
  }
  if (s.type === 'array') return lmArray(data, w, h, v, k, t, l);
  if (s.type === 'mirror') return lmMirror(data, w, h, v, t, l);
  return stkMemo('solidify|' + JSON.stringify(v) + '|' + w + 'x' + h + '|' + k.toFixed(3) + '|' + stkSig(data), () => lmSolidify(data, w, h, v, k));
}
// the card's controls
function lmodRows(l, s) {
  s.v = LMOD[s.type].clean(s.v);
  const v = s.v, live = () => { fxRev++; }, redo = () => { stkChanged(); stkFill(); };
  const tog = (icon, title, get, set) => pToggle(icon, title, get, x => { set(x); fxRev++; redo(); });
  const XY = ['X: across', 'Y: down'];
  if (LMOD[s.type].rows) return LMOD[s.type].rows(v, { live, redo, tog });
  if (s.type === 'array') return [
    pSlider('leading', 'Count: how many copies, the shape included', 1, 50, 1, () => v.count, x => { v.count = Math.round(x); live(); }, x => String(Math.round(x))),
    pRow('size', 'Relative offset: each copy steps by the shape\'s own size',
      tog('size', 'Relative offset: steps in sizes of the shape', () => v.use_relative_offset, x => { v.use_relative_offset = x; })),
    ...(v.use_relative_offset ? [0, 1].map(i => pSlider('size', 'Relative offset ' + XY[i] + ' (sizes of the shape)', -3, 3, 0.05, () => v.relative_offset_displace[i], x => { v.relative_offset_displace[i] = x; live(); }, x => (+x).toFixed(2) + '×')) : []),
    pRow('width', 'Constant offset: each copy steps by a distance',
      tog('width', 'Constant offset: steps by a distance (px at 100 %)', () => v.use_constant_offset, x => { v.use_constant_offset = x; })),
    ...(v.use_constant_offset ? [0, 1].map(i => pSlider('width', 'Constant offset ' + XY[i] + ' (px at 100 %)', -500, 500, 1, () => v.constant_offset_displace[i], x => { v.constant_offset_displace[i] = x; live(); }, x => Math.round(x) + ' px')) : []),
  ];
  if (s.type === 'mirror') return [
    pRow('turns', 'Mirror across: X makes a flipped copy beside it, Y one below or above',
      tog('turns', 'Mirror across X (left and right)', () => v.use_axis[0], x => { v.use_axis[0] = x; }),
      tog('turns', 'Mirror across Y (up and down)', () => v.use_axis[1], x => { v.use_axis[1] = x; })),
    pSelect('width', 'Mirror line: where the shape is folded over', [['centre', 'Middle of the shape'], ['start', 'Left / top edge'], ['end', 'Right / bottom edge'], ['board', 'Middle of the artboard'], ['line', 'A line I draw']], () => v.line,
      x => { v.line = x; fxRev++; if (x === 'line' && v.at[0] === null && v.at[1] === null) lmLineStart(l, s); else redo(); }),
    ...(v.line === 'line' ? [pRow('turns', 'Mirror line: drag a vertical or horizontal line on the canvas', pAction('turns', 'Draw the mirror line: drag up or down for a vertical line, across for a horizontal one', () => lmLineStart(l, s)))] : []),
    ...(v.line === 'board' && !boardOf(l) ? [pRow('turns', 'This layer is on no artboard: it is folded over its own middle', mk('span', { className: 'ly-note', textContent: 'Not on an artboard' }))] : []),
  ];
  return [
    pSlider('width', 'Thickness: how thick the wall is (px at 100 %)', 1, 200, 1, () => v.thickness, x => { v.thickness = x; live(); }, x => Math.round(x) + ' px'),
    pSlider('size', 'Offset: -1 the wall inside the edge, 0 centred on it, 1 outside', -1, 1, 0.05, () => v.offset, x => { v.offset = x; live(); }, x => (+x).toFixed(2)),
  ];
}

/* ----- Mirror's own line: drawn on the canvas, shown while its layer is selected ----- */
// lmLineStart puts the canvas in a step: the next drag draws the line (mostly up and down: an upright line, the layer
// mirrored left and right; mostly across: a level one, mirrored up and down). Esc or a right-click leaves the step.
let LM_LINE = null;      // { l, s, a: start point, b: where the pointer is } while the step is on
function lmLineStart(l, s) {
  LM_LINE = { l, s, a: null, b: null };
  cv.style.cursor = 'crosshair';
  toast('Drag a line on the canvas: up and down to mirror left and right, across to mirror up and down', 5000);
  draw();
}
function lmLineEnd() { LM_LINE = null; cv.style.cursor = ''; draw(); }
addEventListener('keydown', e => { if (LM_LINE && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); lmLineEnd(); } }, true);
// the canvas's pointerdown (app-pointer.js): true when the step took it
function lmLineDown(p, e) {
  if (!LM_LINE) return false;
  if (e.button !== 0) { lmLineEnd(); return true; }
  e.preventDefault();
  const st = LM_LINE;
  st.a = { x: p.x, y: p.y }; st.b = st.a;
  const snapV = q => (typeof snapPoint === 'function' ? snapPoint(q) : q);
  const move = ev => { st.b = gpos(ev); draw(); };
  const up = ev => {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    const b = gpos(ev), dx = Math.abs(b.x - st.a.x), dy = Math.abs(b.y - st.a.y);
    if (ev.type === 'pointercancel' || Math.max(dx, dy) * view.z < 6) return lmLineEnd();
    const l = layerById(st.l.id), s = l && l.fx && l.fx.stack && l.fx.stack.find(x => x === st.s || (x.type === 'mirror' && x.id && x.id === st.s.id));
    if (l && s) {
      checkpoint();
      const v = s.v = LMOD.mirror.clean(s.v), upright = dy >= dx, c = snapV({ x: (st.a.x + b.x) / 2, y: (st.a.y + b.y) / 2 });
      v.line = 'line';
      if (upright) { v.at[0] = c.x; v.use_axis[0] = true; } else { v.at[1] = c.y; v.use_axis[1] = true; }
      fxRev++; stkChanged(); if (typeof stkFill === 'function') stkFill(); scheduleSave();
    }
    lmLineEnd();
  };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  return true;
}
// drawn over the design (drawDesignOverlay): the line being dragged, and the selected layer's mirror lines, dashed
function lmMirrorOverlay() {
  const lines = [];
  if (LM_LINE && LM_LINE.a) {
    const { a, b } = LM_LINE, upright = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);
    lines.push(upright ? { x: (a.x + b.x) / 2 } : { y: (a.y + b.y) / 2 });
  }
  const l = designSel && layerById(designSel);
  if (l && l.fx && Array.isArray(l.fx.stack)) for (const s of l.fx.stack) {
    if (!s || s.type !== 'mirror' || s.on === false) continue;
    const v = LMOD.mirror.clean(s.v), at = lmMirrorAt(v, l);
    if (!at) continue;
    if (v.use_axis[0] && at[0] !== null) lines.push({ x: at[0] });
    if (v.use_axis[1] && at[1] !== null) lines.push({ y: at[1] });
  }
  if (!lines.length) return;
  const W = cw, H = chh;      // (the overlay is drawn in CSS px, as the guides are)
  ctx.save();
  ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--accent') || '#4a8cff'; ctx.lineWidth = 1; ctx.setLineDash([6, 4]);
  ctx.beginPath();
  for (const g of lines) {
    if (g.x !== undefined) { const x = Math.round(view.x + g.x * view.z) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    else { const y = Math.round(view.y + g.y * view.z) + 0.5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
  }
  ctx.stroke(); ctx.restore();
}
