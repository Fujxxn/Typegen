/* Typegen app: the brush's shape nodes as modifiers. Every brush node that takes a shape and gives a shape (Dot matrix,
   Compress, and the shape effects of geonodes.js and wildstyle.js: Softer shape, Wobbly edge, Block shadow, Triangles…)
   can go into any layer's Effects stack (Properties › Effects › Add modifier › Brush nodes), so a text, a picture, a
   shape or a drawing made with any brush can be put through them, any number of times, in any order with the other
   modifiers. The Processor (the Layer Style window's Brush group) only reaches the brush in hand; these work on the layer.
   How: the pixels above the modifier are traced to an outline (TGGrowth.outline), the node's own function is run on it
   with the live engine (BR.NODE_DEFS[type].fn, the same code the brush runs), and the result is filled again: with the
   layer's own pixels where it had any, its average colour elsewhere (dots past the edge, a block shadow).
   Each is an LMOD entry (app-layermods.js) of type 'node-<node type>' with its own clean / reach / pass / rows, so
   app.js, app-stack.js and app-fx.js need nothing. Data: { type, on, v: { size, seed, p: the node's params } }; size is
   the node's "stroke width" in px at 100 % (a node's settings are measured in stroke widths).
   Line nodes (line in) are not here: a layer's pixels have no pen line to give them; they stay in the Processor.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js procmods */

/* ---------------- brush nodes as modifiers ---------------- */
const PM_PRE = 'node-', PM_SKIP = new Set(['outline', 'geoSofter', 'geoTriangles']);      // (Outline draws its pen line in the brush's own last step, not in the node; Softer shape and Triangles are part of Smooth and Facets: old cards load as those, lmodLegacy)
const PM_HIDE = new Set(['geoShapeNoise', 'geoShapeMove']);      // (Wobbly edge: Displace does it; Move shape: moving the layer does it. Out of the Add menu; an old file's card still draws)
const PM_ICONS = {
  dots: '<circle cx="4" cy="4" r="1.6"/><circle cx="8" cy="4" r="1.3"/><circle cx="12" cy="4" r=".9"/><circle cx="4" cy="8" r="1.6"/><circle cx="8" cy="8" r="1.3"/><circle cx="12" cy="8" r=".9"/><circle cx="4" cy="12" r="1.6"/><circle cx="8" cy="12" r="1.3"/><circle cx="12" cy="12" r=".9"/>',
  compress: '<path d="M2.5 13.5v-4h3v-3h3v-3h5v10z"/>',
  any: '<circle cx="4" cy="8" r="1.6"/><circle cx="12" cy="8" r="1.6"/><path d="M5.6 8h4.8"/><rect x="1.5" y="3.5" width="13" height="9" rx="2"/>',
};
const pmTypes = [];                     // the modifier types made here, in the Add menu's order
const pmTitle = k => k.charAt(0).toUpperCase() + k.slice(1).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
function pmCleanParams(def, p) {
  const out = {};
  for (const k in def.params) {
    const d = def.params[k], x = p && p[k];
    out[k] = d.options ? (d.options.includes(x) ? x : d.def) : Number.isFinite(+x) && x !== null && x !== '' ? Math.max(d.min, Math.min(d.max, +x)) : d.def;
  }
  return out;
}
const PM_TRACE_MOST = 1.5e6;            // (pixels traced at most: a bigger crop is traced coarser)
function pmPass(def, data, w, h, v, k) {
  // the shape: what is there, and its colour
  const step = Math.max(1, Math.ceil(Math.sqrt(w * h / PM_TRACE_MOST))), tw = Math.ceil(w / step), th = Math.ceil(h / step), alpha = new Uint8ClampedArray(tw * th);
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = data[i + 3];
    if (!a) continue;
    const j = ((y / step) | 0) * tw + ((x / step) | 0);
    if (a > alpha[j]) alpha[j] = a;
    r += data[i] * a; g += data[i + 1] * a; b += data[i + 2] * a; n += a;
  }
  if (!n) return null;
  // (the outline runs where the cover crosses half, evened out, as a Volume's: along the pixels' own steps a slanted edge
  // came out as teeth, and a Wildstyle block hatched every one of them, other ones at every zoom)
  const tr = TGVolume.trace(alpha, tw, th, 1e5);
  if (!tr) return null;
  const q = step / k, paths = tr.even.map(r => ({ closed: true, nodes: TGVolume.thin(r, 0.1).map(([x, y]) => ({ x: x * q, y: y * q, ix: x * q, iy: y * q, ox: x * q, oy: y * q, c: true })) })).filter(p => p.nodes.length >= 3);
  if (!paths.length) return null;
  const cs = [];
  vectorContours({ paths, cells: new Set(), strokes: [] }, cs);
  // the node, as the brush runs it
  let res;
  try { res = def.fn({ contours: cs, blobs: [], caps: [], holes: [], rims: [] }, v.p, v.size / Z100, v.seed); } catch (e) { console.warn('brush node as a modifier failed:', def.name, e); return null; }
  if (!res) return null;
  const ink = (res.contours || []).slice();      // (liquid caps and blobs come from line nodes: a traced shape has none to pass on)
  const ok = ink.filter(c => c.every(s => s.every((q, i) => i === 0 || Number.isFinite(q))));
  // filled again: the layer's own pixels where it had any, its colour elsewhere
  const pad = Math.ceil(pmReach(v) * k), c = stkCanvas(w + 2 * pad, h + 2 * pad), cg = c.getContext('2d');
  cg.setTransform(k, 0, 0, k, pad, pad);
  cg.fillStyle = 'rgb(' + [r, g, b].map(q => Math.round(q / n)).join(',') + ')';
  if (ok.length) cg.fill(new Path2D(toD(ok)), 'nonzero');
  cg.setTransform(1, 0, 0, 1, 0, 0);
  cg.globalCompositeOperation = 'source-atop';
  cg.drawImage(stkFrom(data, w, h), pad, pad);
  return { canvas: c, ox: pad, oy: pad };
}
// how far a node may draw past the shape (units): a few stroke widths (dots past the edge, a block shadow, a wobble)
const pmReach = v => v.size / Z100 * 3 + 0.5;
function pmRows(def, v, kit) {
  const rows = [
    pSlider('width', 'Size: what the node counts as one stroke width (px at 100 %); its other settings are measured in it', 2, 300, 1, () => v.size, x => { v.size = Math.round(x); kit.live(); }, x => Math.round(x) + ' px'),
  ];
  for (const key in def.params) {
    const d = def.params[key], title = pmTitle(key);
    if (d.options) rows.push(pSelect('', title, d.options.map(o => [o, pmTitle(String(o))]), () => v.p[key], x => { v.p[key] = x; fxRev++; kit.redo(); }));
    else rows.push(pSlider('', title, d.min, d.max, d.step || 0.01, () => v.p[key], x => { v.p[key] = +x; kit.live(); }, x => String(Math.round(x * 1000) / 1000)));
  }
  rows.push(pSlider('', 'Seed: another roll of the node\'s dice', 1, 999, 1, () => v.seed, x => { v.seed = Math.round(x); kit.live(); }, x => String(Math.round(x))));
  return rows;
}
/* ----- Compress: the picture as a low-quality JPEG ----- */
// Compress's extra settings on the layer (the brush node can't hold them: brushes.js is lock-hashed): the result, or the
// layer as it is (Shape: Keep), saved as a JPEG of that quality (TGJpeg: 8 × 8 blocks, colour at half size, ringing).
// q 0 = off; px = one picture pixel in px at 100 %; matte = what see-through parts are flattened on; gens = saved again.
const PM_JPEG = [['off', 'Off', 0, 1, 1], ['slight', 'Slightly compressed', 55, 1, 1], ['low', 'Low quality', 18, 1.5, 2], ['awful', 'Very low', 8, 2, 3]];      // (id, name, quality, pixel, saves)
const pmJpegClean = (v, o) => Object.assign(o, {
  q: Math.round(lmN(v.q, 0, 0, 100)), jpx: lmN(v.jpx, 1, 1, 16), gens: Math.round(lmN(v.gens, 1, 1, 8)),
  matte: ['white', 'black', 'own'].includes(v.matte) ? v.matte : 'white', keep: !!v.keep,
});
function pmJpegPass(def, data, w, h, v, k) {
  if (!v.q) return pmPass(def, data, w, h, v, k);
  let c, ox, oy;
  if (v.keep) {      // the layer's own pixels, with room for the blocks that cross its edge
    const pad = Math.ceil(pmJpegReach(v) * k);
    c = stkCanvas(w + 2 * pad, h + 2 * pad); c.getContext('2d').drawImage(stkFrom(data, w, h), pad, pad); ox = oy = pad;
  } else {
    const r = pmPass(def, data, w, h, v, k);
    if (!r) return null;
    ({ canvas: c, ox, oy } = r);
  }
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height;
  const px = Math.max(1, v.jpx * k / Z100), d = g.getImageData(0, 0, W, H).data;
  g.putImageData(new ImageData(TGJpeg.degrade(d, W, H, { q: v.q, px, matte: v.matte, gens: v.gens }), W, H), 0, 0);
  return { canvas: c, ox, oy };
}
const pmJpegReach = v => v.q ? v.jpx * 8 / Z100 : 0;      // (a block that holds the edge rings to its far side)
function pmJpegRows(v, kit) {
  const preset = () => (PM_JPEG.find(p => p[2] === v.q && (!v.q || (p[3] === v.jpx && p[4] === v.gens))) || ['custom'])[0];
  const rows = [pSelect('', 'JPEG: the result saved as a low-quality picture (blocks, colour bleed, ringing round edges)',
    PM_JPEG.map(p => [p[0], p[1]]).concat(preset() === 'custom' ? [['custom', 'Custom']] : []), preset,
    x => { const p = PM_JPEG.find(q => q[0] === x); if (p) [v.q, v.jpx, v.gens] = p.slice(2); fxRev++; kit.redo(); })];
  if (!v.q) return rows;
  rows.push(
    pSlider('', 'Quality: as in Save for Web, 100 best, 1 worst', 1, 100, 1, () => v.q, x => { v.q = Math.round(x); kit.live(); }, x => String(Math.round(x))),
    pSlider('', 'Pixel: one picture pixel, px at 100 % (bigger: a smaller picture blown up, softer and blockier)', 1, 16, 0.5, () => v.jpx, x => { v.jpx = +x; kit.live(); }, x => (Math.round(x * 10) / 10) + ' px'),
    pSlider('', 'Saved again: times the picture was re-saved', 1, 8, 1, () => v.gens, x => { v.gens = Math.round(x); kit.live(); }, x => '× ' + Math.round(x)),
    pSelect('', 'Matte: what see-through parts are flattened on (JPEG has no transparency)', [['white', 'White'], ['black', 'Black'], ['own', 'Own colour']], () => v.matte, x => { v.matte = x; fxRev++; kit.redo(); }),
    pSelect('', 'Shape: the Compress reshaping first, or the layer as it is', [['reshape', 'Reshape'], ['keep', 'Keep shape']], () => v.keep ? 'keep' : 'reshape', x => { v.keep = x === 'keep'; fxRev++; kit.redo(); }),
  );
  return rows;
}

// every shape-in, shape-out node the live engine has (its own, and those geonodes.js / wildstyle.js plugged in)
function pmInstall() {
  const defs = BR.NODE_DEFS, order = [];
  for (const [, types] of BR.NODE_MENU || []) for (const t of types) order.push(t);
  for (const t of Object.keys(defs)) if (!order.includes(t)) order.push(t);
  for (const t of order) {
    const def = defs[t], id = PM_PRE + t;
    if (!def || def.in !== 'shape' || def.out !== 'shape' || PM_SKIP.has(t) || typeof def.fn !== 'function' || LMOD[id]) continue;
    LMOD[id] = {
      name: def.name, node: t, words: 'brush node processor ' + (def.hint || '').toLowerCase(), icon: PM_ICONS[t] || PM_ICONS.any,
      clean: v => (v = v || {}, { size: lmN(v.size, 30, 2, 1000), seed: Math.round(lmN(v.seed, 1, 1, 9999)), p: pmCleanParams(def, v.p) }),
      reach: v => pmReach(v),
      pass: (data, w, h, v, k) => pmPass(def, data, w, h, v, k),
      rows: (v, kit) => pmRows(def, v, kit),
    };
    if (t === 'compress') {
      const m = LMOD[id], clean = m.clean, rows = m.rows;
      Object.assign(m, {
        clean: v => pmJpegClean(v || {}, clean(v)),
        reach: v => Math.max(pmReach(v), pmJpegReach(v)),
        pass: (data, w, h, v, k) => pmJpegPass(def, data, w, h, v, k),
        rows: (v, kit) => rows(v, kit).concat(pmJpegRows(v, kit)),
      });
    }
    if (!PM_HIDE.has(t)) pmTypes.push(id);
    if (typeof THUMB_TIPS !== 'undefined' && !THUMB_TIPS[id]) THUMB_TIPS[id] = def.hint || def.name;      // (the line under its moving preview in the Add menu: app-stack-thumbs.js)
  }
  // their own column in the Add modifier menu, before the Processor's own tile
  const at = STK_SHELVES.findIndex(s => s[0] === 'Brush nodes');
  if (at >= 0) STK_SHELVES[at][1] = pmTypes.slice();
  else if (pmTypes.length) STK_SHELVES.splice(Math.max(0, STK_SHELVES.findIndex(s => s[0] === 'Brush')), 0, ['Brush nodes', pmTypes.slice()]);
}
pmInstall();
