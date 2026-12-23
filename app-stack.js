/* Typegen app: the modifier stack (Blender's), in Properties › Effects. A layer's effects as cards, first applied at the
   top: Typegen's own effects and the Layer Style window's styles first (fixed, edited in that window), then the stack:
   any Layer Style effect, Colour & blur, Material or Growth, any number of times, in any order, each drawn over the
   result of the ones above it (a stroke over a stroke is a second outline; a Material after a Stroke shades the stroked
   shape; Growth grows from everything above it). Data: l.fx.stack (cleanStackList in app.js; Typegen's own effects keep
   their settings under a / m / g); drawing: fxLists in app-fx.js gives the renderer one pass per modifier, and
   stkLookPass here draws the passes of Typegen's own effects.
   - Add modifier: a wide menu of every effect in columns by kind, each with its icon, searchable (Blender's Add Modifier).
   - A card's name opens its controls in a small window beside Properties; Esc, a click elsewhere, the card again or ×
     closes it. Drag a card's grip to reorder; right-click: duplicate, move, remove.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js). */

/* ---------------- the modifier stack ---------------- */
const STK_ICONS = {
  stack: '<rect x="3" y="2.5" width="10" height="3" rx="1"/><rect x="3" y="6.5" width="10" height="3" rx="1"/><rect x="3" y="10.5" width="10" height="3" rx="1"/>',
  stroke: '<rect x="2.5" y="2.5" width="11" height="11" rx="2.5"/><rect x="5.5" y="5.5" width="5" height="5" rx="1"/>',
  bevel: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><rect x="5.5" y="5.5" width="5" height="5"/><path d="M2.5 2.5l3 3M13.5 2.5l-3 3M2.5 13.5l3-3M13.5 13.5l-3-3"/>',
  dropShadow: '<rect x="2.5" y="2.5" width="8" height="8" rx="1.5"/><path d="M12.8 5.5v7.3H5.5" stroke-width="2.2" opacity=".5"/>',
  innerShadow: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M4.8 11V4.8H11" stroke-width="2" opacity=".5"/>',
  outerGlow: '<rect x="5" y="5" width="6" height="6" rx="1"/><circle cx="8" cy="8" r="6.2" stroke-dasharray="1.4 1.6"/>',
  innerGlow: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><circle cx="8" cy="8" r="2.6" stroke-dasharray="1.2 1.3"/>',
  satin: '<path d="M2.5 6c2-2 4 2 6 0s3-2 5 0M2.5 10.5c2-2 4 2 6 0s3-2 5 0"/>',
  colorOverlay: '<rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".45"/>',
  gradientOverlay: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5 2.5v11" stroke-width="1.8" opacity=".85"/><path d="M8 2.5v11" opacity=".55"/><path d="M11 2.5v11" stroke-width=".8" opacity=".3"/>',
  patternOverlay: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M6 2.5v11M10 2.5v11M2.5 6h11M2.5 10h11" opacity=".6"/>',
  brush: '<path d="M10.5 2.5l3 3-6 6-3-3z"/><path d="M4.5 8.5c-2 0-2 3-2 5 2 0 5 0 5-2"/>',
};
Object.assign(PI, { stack: STK_ICONS.stack });
LY_SECTIONS.push(['stack', 'Effects: a stack of modifiers, first applied at the top; each draws over the result of the ones above it']);
// the Add Modifier menu's columns: [title, entries]; an entry is a Layer Style type, one of Typegen's own effects as a
// modifier (adj, material, growth), 'item:<PROC_ITEMS key>' (once per layer, edited in the Layer Style window) or 'brush'
// (the brush in hand's Processor nodes)
const STK_SHELVES = [
  ['Edges & depth', ['stroke', 'bevel']],
  ['Shadows', ['dropShadow', 'innerShadow']],
  ['Glow & sheen', ['outerGlow', 'innerGlow', 'satin']],
  ['Fills', ['colorOverlay', 'gradientOverlay', 'patternOverlay']],
  ['Generate', ['array', 'mirror', 'screw', 'solidify', 'facets', 'smooth', 'wireframe']],
  ['Deform', ['displace', 'wave', 'simpledeform', 'cast', 'warp', 'explode', 'fractalGlass']],
  ['3D', TGDeform3D.TYPES],      // (on a Volume's pieces: app-mods3d.js)
  ['Surface', ['material', 'grain', 'ascii', 'growth', 'volume', 'render', 'depth3d']],
  ['Colour & light', ['adj', 'item:lightFrom', 'item:bg']],
  ['Brush', ['brush']],
];
const STK_LOOK_NAMES = { adj: 'Colour & blur', material: 'Material', growth: 'Growth', volume: 'Volume', render: 'Render', array3d: 'Array 3D', deform3d: 'Simple Deform 3D', path3d: 'Follow path', displace3d: 'Displace 3D', random3d: 'Randomize' };
const STK_LOOK_ICONS = { adj: 'adj', material: 'material', growth: 'grow' };
const stkSvg = k => `<svg viewBox="0 0 16 16">${(k === 'volume' && VOL_ICON) || (k === 'render' && RM_ICON) || (typeof M3_ICONS !== 'undefined' && M3_ICONS[k]) || (lmodOf(k) && lmodOf(k).icon) || STK_ICONS[k] || PI[STK_LOOK_ICONS[k] || k] || PI.fx}</svg>`;
const stkKind = l => !!(l && l.kind);      // (every layer: drawing, text, picture, shape, wildstyle, 3D frame; all paint through fxPaint)
const stkOf = l => layerFx(l).stack;
function stkMake(l) { if (!l.fx || !l.fx.stack) { l.fx = layerFx(l); } return l.fx.stack; }
// one more would be lost when the project is read back (undo, open): said, and not added
const stkFull = (l, n = 1) => stkOf(l).length + n > STACK_MAX && (toast(`A layer holds at most ${STACK_MAX} modifiers: rasterize it, or take some off`, 5000), true);
const stkChanged = () => { fxRev++; propDone(); };
const stkTypeName = type => FX_NAMES[type] || STK_LOOK_NAMES[type] || (lmodOf(type) && lmodOf(type).name) || type;      // (Array, Mirror, Solidify: app-layermods.js)
const stkNew = (type, l) => (lmodOf(type) ? lmodNew(type) : type === 'adj' ? { type, on: true, a: { ...ADJ_DEF, saturate: 120 } }
  : type === 'material' ? { type, on: true, m: { ...LT.newMaterial(), ...TGMaterial.PRESETS.chrome, type: 'chrome' } }
    : type === 'growth' ? { type, on: true, g: TGGrowth.newGrowth('bone') } : type === 'volume' ? { type, on: true, v: l && l.kind === 'ink' ? { ...volCardClean({ depth: 4, bevel: 1 }), pieces: 'stroke' } : { ...volCardClean(), pieces: l ? 'part' : 'whole' } } : type === 'render' ? { type, on: true, v: rmClean({ face: !!l && l.kind !== 'ink' && l.kind !== 'text' ? true : false }) } : TGDeform3D.TYPES.includes(type) ? { type, on: true, v: TGDeform3D.clean(type, type === 'path3d' ? { layer: m3PathFor(l) } : {}) } : TGLayerFx.make(type));
// (a Volume on a drawing: By stroke, its depth and bevel thin, since they are measured in the drawing's larger side: each stroke a blade, not a slab)
// a modifier's name: its type, numbered when the stack holds more than one of it
function stkName(l, s) {
  const same = stkOf(l).filter(x => x.type === s.type);
  return stkTypeName(s.type) + (same.length > 1 ? ' ' + (same.indexOf(s) + 1) : '');
}
// the colour a card shows beside its name
function stkSwatch(l, s) {
  if (s.type === 'material') return s.m && s.m.tint;
  if (s.type === 'grain') return s.v.colorA;
  if (s.type === 'growth') return s.color || l.color || '#111111';
  if (s.type === 'adj' || s.type === 'volume' || s.type === 'render' || MOD3D_TYPES.has(s.type) || lmodOf(s.type)) return null;
  const g = (s.fill === 'gradient' || s.type === 'gradientOverlay' || (s.gradient && s.type !== 'stroke')) && s.gradient;
  if (g) return `linear-gradient(90deg, ${g.stops.map(([p, c]) => c + ' ' + Math.round(p * 100) + '%').join(', ')})`;
  return s.color || s.hiColor || null;
}

function stackRows(l) {
  const rows = [], f = layerFx(l);
  // before the stack: Typegen's own effects and the Layer Style window's styles (edited in that window)
  for (const it of PROC_ITEMS) if ((!it.only || it.only(l)) && it.has(l))
    rows.push(stkCard(l, { icon: it.icon, name: it.name, on: it.on(l), title: it.name + ': applied before the stack; click to edit it in the Layer Style window',
      toggle: v => { checkpoint(); it.set(l, v); stkChanged(); }, open: () => stkWindow(l, { kind: 'item', key: it.key }) }));
  const ps = [...f.element, ...f.layer];
  if (ps.length) rows.push(stkCard(l, { icon: 'fx', name: 'Layer Style', note: ps.length + '', on: ps.some(s => s.on !== false),
    title: 'Layer Style: ' + ps.map(s => FX_NAMES[s.type]).join(', ') + '. Applied before the stack; click to open the Layer Style window',
    open: () => stkWindow(l, null) }));
  if (rows.length && f.stack.length) rows.push(mk('div', { className: 'stk-sep' }));
  f.stack.forEach((s, i) => rows.push(stkCard(l, { s, i, icon: s.type, name: stkName(l, s), on: s.on !== false, swatch: stkSwatch(l, s),
    title: stkName(l, s) + ': click for its settings, drag the grip to reorder, right-click for more',
    toggle: v => { checkpoint(); s.on = v; stkChanged(); }, open: () => stkShow(l, i) })));
  const add = mk('button', { type: 'button', className: 'stk-add', title: 'Add a modifier: every effect, by kind (most can be added any number of times)', innerHTML: `<svg viewBox="0 0 16 16">${PI.plus}</svg><span>Add modifier</span>` });
  add.onclick = () => (stkLibEl ? stkLibClose() : stkLibOpen(l));
  rows.push(add);
  return rows;
}
function stkCard(l, o) {
  const mod = o.s != null;
  const c = mk('div', { className: 'stk-card' + (mod ? ' stk-mod' : ' stk-fixed') + (o.on ? '' : ' off') + (mod && stkOpen && stkOpen.i === o.i ? ' open' : ''), title: o.title });
  if (mod) {
    c.dataset.i = o.i;
    const grip = mk('span', { className: 'stk-grip', title: 'Drag to reorder' });
    grip.onpointerdown = e => stkDrag(e, l, o.i, c);
    c.append(grip);
  }
  const eye = mk('button', { type: 'button', className: 'stk-eye', title: (o.on ? 'Hide ' : 'Show ') + o.name, innerHTML: `<svg viewBox="0 0 16 16">${o.on ? LY_ICONS.eye : LY_ICONS.eyeOff}</svg>`, disabled: !o.toggle });
  eye.setAttribute('aria-pressed', o.on ? 'true' : 'false');
  if (o.toggle) eye.onclick = () => o.toggle(!o.on);
  const name = mk('button', { type: 'button', className: 'stk-name', innerHTML: stkSvg(o.icon) });
  name.append(mk('span', { className: 'stk-label', textContent: o.name }));
  if (o.note) name.append(mk('span', { className: 'stk-note', textContent: o.note }));
  if (o.swatch) { const sw = mk('span', { className: 'stk-sw' }); sw.style.background = o.swatch; name.append(sw); }
  name.onclick = o.open;
  c.append(eye, name);
  if (mod) {
    const x = mk('button', { type: 'button', className: 'stk-x', title: 'Remove ' + o.name, innerHTML: `<svg viewBox="0 0 16 16">${PI.remove}</svg>` });
    x.onclick = () => stkRemove(l, o.i);
    c.append(x);
    c.oncontextmenu = e => { e.preventDefault(); openPop(stkMenu(l, o.i), e.clientX, e.clientY, false, 'stkMenu'); };
    name.onkeydown = e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); stkMove(l, o.i, o.i + (e.key === 'ArrowUp' ? -1 : 1), true); } else if (e.key === 'Delete') { e.preventDefault(); stkRemove(l, o.i); } };
  }
  return c;
}
function stkMenu(l, i) {
  const n = stkOf(l).length;
  return [{ label: 'Duplicate', run: () => { if (stkFull(l)) return; checkpoint(); const a = stkMake(l); a.splice(i + 1, 0, JSON.parse(JSON.stringify(a[i]))); stkChanged(); } },
    { label: 'Move up', kbd: 'Alt ↑', disabled: i === 0, run: () => stkMove(l, i, i - 1) },
    { label: 'Move down', kbd: 'Alt ↓', disabled: i >= n - 1, run: () => stkMove(l, i, i + 1) },
    'sep', { label: 'Remove', kbd: 'Del', run: () => stkRemove(l, i) }];
}
function stkMove(l, from, to, focus) {
  const a = stkMake(l);
  if (to < 0 || to >= a.length || to === from) return;
  checkpoint();
  const [s] = a.splice(from, 1); a.splice(to, 0, s);
  if (stkOpen && stkOpen.l === l) stkOpen.i = a.indexOf(stkOpen.s);
  stkChanged();
  if (focus) { const b = lyProps.querySelector(`.stk-card[data-i="${to}"] .stk-name`); if (b) b.focus(); }
}
function stkRemove(l, i) {
  checkpoint();
  const a = stkMake(l), [s] = a.splice(i, 1);
  if (stkOpen && stkOpen.s === s) stkClose();
  else if (stkOpen && stkOpen.l === l) stkOpen.i = a.indexOf(stkOpen.s);
  stkChanged();
}
// drag a card by its grip: a line shows where it lands
function stkDrag(e, l, from, card) {
  e.preventDefault();
  const list = card.parentElement, cards = [...list.querySelectorAll('.stk-mod')];
  let to = from;
  card.classList.add('dragging');
  const move = m => {
    to = cards.length;
    for (let k = 0; k < cards.length; k++) { const r = cards[k].getBoundingClientRect(); if (m.clientY < r.top + r.height / 2) { to = k; break; } }
    cards.forEach((c, k) => { c.classList.toggle('drop-above', k === to && to !== from && to !== from + 1); c.classList.toggle('drop-below', k === cards.length - 1 && to === cards.length && from !== cards.length - 1); });
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    cards.forEach(c => c.classList.remove('drop-above', 'drop-below', 'dragging'));
    stkMove(l, from, to > from ? to - 1 : to);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
// the Layer Style window, on one of the effects applied before the stack (its window, unchanged)
function stkWindow(l, shown) {
  stkClose(); stkLibClose();
  openFx({ kind: 'layer', layer: l });
  if (shown && fxWin) { fxWin.shown = shown; fxRender(); }
}

/* ----- Typegen's own effects as modifiers: Colour & blur, Material, Growth, each over the result above it ----- */
// how far a modifier reaches past what it is given (units): blur spreads, a gel's glow, grown parts (a generous guess)
function stkLookReach(s, l) {
  if (s.type === 'adj') return Math.max(0, (s.a && s.a.blur) || 0) * 3;
  if (s.type === 'material') return Math.max(0, TGMaterial.padFor(s.m || {}, 0) - 1.2);
  if (s.type === 'volume') return Math.max(volReach(s, l), typeof pcReach === 'function' ? pcReach(l) : 0);      // (pieces moved past the layer by its 3D modifiers or their own Depth / Size: app-pieces.js)
  if (s.type === 'render' || MOD3D_TYPES.has(s.type)) return 0;
  if (lmodOf(s.type)) return lmodReach(s, l);
  return Math.max(3, STK_GROWN.get(String(l && l.id)) || 0);
}
// Material and Growth are slow: kept by what they were given (settings, size, zoom and a sample of the pixels), so a
// moved layer, a redraw or a drag does not work them out again
const STK_MEMO = new Map();
function stkSig(data) {
  let x = 2166136261 ^ data.length;
  const step = Math.max(1, (data.length / 8192) | 0) | 1;
  for (let i = 0; i < data.length; i += step) { x ^= data[i]; x = Math.imul(x, 16777619); }
  return (x >>> 0).toString(36);
}
function stkMemo(key, make) {
  if (STK_MEMO.has(key)) { const v = STK_MEMO.get(key); STK_MEMO.delete(key); STK_MEMO.set(key, v); return v; }
  const v = make();
  STK_MEMO.set(key, v);
  while (STK_MEMO.size > 12) STK_MEMO.delete(STK_MEMO.keys().next().value);
  return v;
}
const stkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const stkFrom = (data, w, h) => { const c = stkCanvas(w, h); c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0); return c; };
// one modifier pass over an RGBA crop (k: device px per unit) -> { canvas, ox, oy } (where the crop's corner landed), or null;
// later: true for a quick Material shown while the real one is worked out in the background (stkMatLater)
function stkLookPass(data, w, h, s, k, l, forExport, t, geo) {
  if (s.type === 'adj') {
    const a = { ...ADJ_DEF, ...s.a }, f = filterOf({ adj: a }, k);
    if (f === 'none') return null;
    const pad = Math.ceil(Math.max(0, a.blur) * k * 3), c = stkCanvas(w + 2 * pad, h + 2 * pad);
    const g = c.getContext('2d');
    g.filter = f; g.drawImage(stkFrom(data, w, h), pad, pad);
    return { canvas: c, ox: pad, oy: pad };
  }
  if (s.type === 'volume') return volPass(data, w, h, s, k, l, forExport);
  if (s.type === 'render' || MOD3D_TYPES.has(s.type)) return null;      // (inside a run they are Volume's pass: fxStackLists)
  if (s.type === 'grain' && lmGrainIsPlainGraphite(s.v)) {
    return stkLookPass(data, w, h, { type: 'material', m: lmGrainGraphiteMaterial(s.v) }, k, l, forExport, t, geo);
  }
  if (lmodOf(s.type)) return lmodPass(data, w, h, s, k, t, l);
  if (s.type !== 'material' && s.type !== 'growth') return null;
  // (a Material right after a Volume shades its real surface: the normals it drew, the same size as its picture)
  const nrm = s.type === 'material' && geo && geo.width === w && geo.height === h ? geo.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data : null;
  const key = JSON.stringify(s) + '|' + w + 'x' + h + '|' + k.toFixed(3) + '|' + stkSig(data) + (nrm ? '|n' + stkSig(nrm) : '') + (s.type === 'growth' ? '|' + (l.color || '') + (fxLive.on ? '|quick' : '') : '');
  if (s.type === 'material' && !nrm && !forExport && !fxLive.on && !STK_MEMO.has(key) && w * h > 0.15e6) {
    const r = stkMatLater(key, data, w, h, s.m, k);
    if (r) return r;
  }
  if (s.type === 'material' && EXP && EXP.draws && w * h > 0.15e6 && !STK_MEMO.has(key)) {      // (a file's: shaded in a worker, kept till the file is done: app-export.js)
    let r = EXP.stk.get(key);
    if (!r && !matShadeFull() && (r = stkMaterial(data, w, h, s.m, k, undefined, nrm))) EXP.stk.set(key, r);
    return r || null;
  }
  return stkMemo(key, () => (s.type === 'material' ? stkMaterial(data, w, h, s.m, k, undefined, nrm) : stkGrowth(data, w, h, s, k, l)));
}
// Material: everything above it is the shape it shades (its colours give way to the material's). Split in three so the
// shading itself can run in the worker: stkMatPlan (the mask, worked out at most 90 px a unit and 2 MP, then stretched),
// TGMaterial.shade, stkMatPut (the shaded pixels as a canvas of the crop's size plus the material's reach)
function stkMatPlan(data, w, h, m, k, most = 2e6, nrm) {
  const pad = Math.ceil(TGMaterial.padFor(m, 0) * k), W = w + 2 * pad, H = h + 2 * pad;
  const q = Math.min(1, 90 / k, Math.sqrt(most / (W * H))), sw = Math.max(1, Math.round(W * q)), sh = Math.max(1, Math.round(H * q));
  const small = stkCanvas(sw, sh), g = small.getContext('2d', { willReadFrequently: true });
  g.drawImage(stkFrom(data, w, h), pad * q, pad * q, w * q, h * q);
  const src = g.getImageData(0, 0, sw, sh).data, alpha = new Uint8ClampedArray(sw * sh);
  for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3];
  let normals = null;
  if (nrm) {      // (the given normals, on the same grid as the alpha)
    const nc = stkCanvas(sw, sh), ng = nc.getContext('2d', { willReadFrequently: true });
    ng.drawImage(stkFrom(nrm, w, h), pad * q, pad * q, w * q, h * q);
    normals = ng.getImageData(0, 0, sw, sh).data;
  }
  return { pad, W, H, q, sw, sh, alpha, k: k * q, small, normals };
}
function stkMatPut(p, px) {
  const small = p.small || stkCanvas(p.sw, p.sh);
  small.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer, px.byteOffset, p.sw * p.sh * 4), p.sw, p.sh), 0, 0);
  if (p.q === 1) return { canvas: small, ox: p.pad, oy: p.pad };
  const c = stkCanvas(p.W, p.H), cg = c.getContext('2d');
  cg.imageSmoothingEnabled = true; cg.drawImage(small, 0, 0, p.W, p.H);
  return { canvas: c, ox: p.pad, oy: p.pad };
}
function stkMaterial(data, w, h, m, k, most, nrm) {
  const p = stkMatPlan(data, w, h, m, k, most, nrm);
  const px = matShade(p.alpha, p.sw, p.sh, p.k, m, p.normals ? { normals: p.normals } : undefined);
  return px && stkMatPut(p, px);      // (null: a file's, still being shaded)
}
// a big Material on screen: shaded in a worker (built from TGMaterialFactory's source); meanwhile a quick one on a few
// pixels is shown. When the worker is done the result is kept (STK_MEMO) and the canvas painted again. null: no worker
// (tests run on the page: ?regress), shade here
let stkMatWorker, stkMatSeq = 0;
const STK_MAT_FLYING = new Map();      // key -> seq
function stkMatLater(key, data, w, h, m, k) {
  if (stkMatWorker === undefined) {
    stkMatWorker = null;
    if (!/[?&]regress/.test(location.search) || /[?&]matworker=on/.test(location.search)) {
      try {
        const src = `const M = (${TGMaterialFactory})();\nonmessage = e => { const j = e.data; let px = null; try { px = M.shade(j.alpha, j.sw, j.sh, j.k, j.m); } catch (er) { /* shaded on the page instead */ } postMessage({ seq: j.seq, px }, px ? [px.buffer] : []); };`;
        stkMatWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        stkMatWorker.onerror = () => { stkMatWorker = null; STK_MAT_FLYING.clear(); drawSoon(); };
      } catch (e) { stkMatWorker = null; }
    }
  }
  if (!stkMatWorker) return null;
  if (!STK_MAT_FLYING.has(key)) {
    const p = stkMatPlan(data, w, h, m, k), seq = ++stkMatSeq;
    p.small = null;
    STK_MAT_FLYING.set(key, seq);
    while (STK_MAT_FLYING.size > 4) STK_MAT_FLYING.delete(STK_MAT_FLYING.keys().next().value);      // (dropped: an old value no longer on show)
    const done = e => {
      if (e.data.seq !== seq) return;
      stkMatWorker.removeEventListener('message', done);
      if (STK_MAT_FLYING.get(key) !== seq) return;
      STK_MAT_FLYING.delete(key);
      if (!e.data.px) { stkMemo(key, () => stkMaterial(data, w, h, m, k)); return drawSoon(); }      // (the worker failed: shaded here, never the quick picture left on show)
      stkMemo(key, () => stkMatPut(p, e.data.px));
      drawSoon();
    };
    stkMatWorker.addEventListener('message', done);
    stkMatWorker.postMessage({ seq, alpha: p.alpha, sw: p.sw, sh: p.sh, k: p.k, m: JSON.parse(JSON.stringify(m)) }, [p.alpha.buffer]);
  }
  return { ...stkMaterial(data, w, h, m, k, 0.06e6), later: true };
}
// Growth: parts grown from the skeleton of everything above it, in the modifier's colour (the layer's by default); holes
// are cut out of it
const STK_GROWN = new Map();      // layer id -> how far its Growth's parts last reached past it (units): files leave room for them (lmodRoom)
// The skeleton is read off a picture of the layer painted for it, the same at every zoom and in a file: read off the pixels
// of the zoom at hand, a hair's difference in them grew other bones and thorns, so a zoom step or an export changed the
// drawing. After other modifiers (and Layer Style) those are run on that picture too. null: the pixels are read.
function stkGrowMask(l, s) {
  const at = fxPassAt, t = at && at.t, stack = l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : [], i = stack.indexOf(s);
  if (!at || !at.plain || !l || !l.kind || t.b || t.c || t.a <= 0 || Math.abs(t.a - t.d) > 1e-6 * t.a) return null;
  const b = isBox(l) ? quadBounds(l) : l.kind === 'ink' ? inkBounds(l) : null;
  if (!b || !b.every(Number.isFinite)) return null;
  if (!at.first && i < 0) return null;
  const before = at.first ? [] : stack.slice(0, i).filter(x => x.type !== 'material');      // (a Material colours the shape it is given: slow, and nothing grows on it)
  const room = at.first ? 0 : before.reduce((r, x) => r + (x.on !== false && x.type !== 'render' && !MOD3D_TYPES.has(x.type) ? fxListReach([x], l) : 0), 0) + (TGLayerFx.reach(layerFx(l).element) + TGLayerFx.reach(layerFx(l).layer)) * 2;
  const pad = 0.3 + room, x = b[0] - pad, y = b[1] - pad, W = b[2] - b[0] + 2 * pad, H = b[3] - b[1] + 2 * pad;
  const ppu = Math.min(60, (fxLive.on ? GROW_PX_QUICK : GROW_PX) / Math.max(W, H)), w = Math.max(1, Math.ceil(W * ppu)), h = Math.max(1, Math.ceil(H * ppu));
  const g = stkCanvas(w, h).getContext('2d', { willReadFrequently: true });
  g.setTransform(ppu, 0, 0, ppu, -x * ppu, -y * ppu);
  if (at.first) at.plain(g, { x: t.e + x * t.a, y: t.f + y * t.a, s: ppu / t.a });
  else {
    const fx = l.fx;
    l.fx = { ...fx, stack: before };
    try { fxPaint(g, l, true, at.scopes, at.plain, 1, at.fill); } finally { l.fx = fx; fxPassAt = at; }
  }
  const d = g.getImageData(0, 0, w, h).data, alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
  // (where the crop's corner is, in units: the parts are drawn from it)
  return { alpha, w, h, place: { x0: x - ((at.R[0] + (at.x0 - at.ox) / at.s) - t.e) / t.a, y0: y - ((at.R[1] + (at.y0 - at.oy) / at.s) - t.f) / t.a, ppu } };
}
function stkGrowth(data, w, h, s, k, l) {
  const pad = Math.ceil(Math.max(w, h) * 0.25 + 4), W = w + 2 * pad, H = h + 2 * pad;
  // (read at a fixed size in layer units, at most GROW_PX px and 60 px a unit, as the layer's own Growth: the same parts at any
  // zoom; GROW_PX_QUICK while a value is dragged)
  const q = Math.min((fxLive.on ? GROW_PX_QUICK : GROW_PX) / Math.max(W, H), 60 / k), mw = Math.max(1, Math.round(W * q)), mh = Math.max(1, Math.round(H * q));
  const src = stkFrom(data, w, h), own = stkGrowMask(l, s);
  let r;
  if (own) r = TGGrowth.grow(own.alpha, own.w, own.h, { ...own.place, x0: own.place.x0 + pad / k, y0: own.place.y0 + pad / k }, s.g);
  else {
    const mc = stkCanvas(mw, mh), mg = mc.getContext('2d', { willReadFrequently: true });
    mg.drawImage(src, pad * q, pad * q, w * q, h * q);
    const md = mg.getImageData(0, 0, mw, mh).data, alpha = new Uint8ClampedArray(mw * mh);
    for (let i = 0; i < alpha.length; i++) alpha[i] = md[i * 4 + 3];
    r = TGGrowth.grow(alpha, mw, mh, { x0: 0, y0: 0, ppu: q * k }, s.g);      // (parts in layer units from the canvas's corner)
  }
  STK_GROWN.set(String(l && l.id), r.reach);
  const more = Math.min(Math.max(W, H), Math.max(0, Math.ceil(r.reach * k + 2) - pad));      // (long parts on a broad shape reach past that room: more of it, or they end in a straight cut)
  const c = stkCanvas(W + 2 * more, H + 2 * more), g = c.getContext('2d');
  g.drawImage(src, pad + more, pad + more);
  if (r.paths.length) {
    const p = growPack('', '', r, false);
    g.save(); g.translate(more, more); g.scale(k, k);
    if (p.cut) { g.globalCompositeOperation = 'destination-out'; g.fill(p.cut, 'nonzero'); g.globalCompositeOperation = 'source-over'; }
    g.fillStyle = s.color || l.color || '#111111'; g.fill(p.add, 'nonzero');
    g.restore();
  }
  return { canvas: c, ox: pad + more, oy: pad + more };
}
// their controls: the same rows as the Layer Style window's, on the modifier's own settings (a stand-in layer whose
// adj / material / growth are the modifier's); Bake and the Material window are for a layer's own effect only
function stkLookRows(l, s) {
  if (s.type === 'volume') return volStackRows(l, s);
  if (s.type === 'render') return rmRows(l, s);
  if (MOD3D_TYPES.has(s.type)) return m3Rows(l, s);
  if (lmodOf(s.type)) return lmodRows(l, s);
  const proxy = { kind: l.kind, id: l.id, color: l.color,
    get adj() { return s.a; }, set adj(v) { if (s.type === 'adj') s.a = v; },
    get material() { return s.type === 'material' ? s.m : undefined; }, set material(v) { if (s.type === 'material') s.m = v; },
    get growth() { return s.type === 'growth' ? s.g : undefined; }, set growth(v) { if (s.type === 'growth') s.g = v; } };
  const rows = procSettings(s.type, proxy);
  if (s.type === 'growth') rows.unshift(pRow('colour', 'Colour: of the grown parts', pColor(() => s.color || l.color || '#111111', v => { s.color = v; fxRev++; }, 'Colour of the grown parts')));
  for (const r of rows) for (const b of r.querySelectorAll('button')) if (/^(Bake|More material)/.test(b.title) || (s.type === 'material' && b.title === 'Graphite')) b.remove();
  return rows.filter(r => !(r.classList.contains('ly-tools') && !r.children.length));
}

/* ----- a modifier's controls: a small window beside Properties ----- */
let stkOpen = null;                      // { l, i, s }
const stkPop = mk('div', { className: 'stk-pop', hidden: true });
stkPop.setAttribute('role', 'dialog');
document.body.append(stkPop);
function stkShow(l, i) {
  if (stkOpen && stkOpen.l === l && stkOpen.i === i) return stkClose();
  stkLibClose();
  lmGrainCanvasEnd();
  stkOpen = { l, i, s: stkOf(l)[i] };
  stkFill();
  renderProps();
  if (kbdMode()) stkPop.querySelector('.stk-pop-body :is(input, select, button):not(:disabled)')?.focus();      // (opened from the keyboard: on to its settings; Esc comes back to the card)
}
// a 3D modifier in a browser without WebGL 2 draws nothing: its card, the typeface's Volume pane and the 3D Render panel say why
const stkGlOff = type => (!['volume', 'render', 'depth3d', ...TGDeform3D.TYPES].includes(type) || TGGL3D.available() ? null
  : mk('p', { className: 'fxdlg-note stk-gl-off', textContent: stkTypeName(type) + ' ' + GL_OFF + '. The layer is drawn flat until then; its settings are kept.' }));
function stkFill() {
  if (!stkOpen) return;
  const { l, s } = stkOpen, on = s.on !== false;
  const grain = s.type === 'grain';
  stkPop.classList.toggle('grain-pop', grain);
  const head = mk('div', { className: 'stk-pop-head', innerHTML: stkSvg(s.type) });
  head.append(mk('b', { textContent: stkName(l, s) }));
  const eye = mk('button', { type: 'button', className: 'stk-eye', title: on ? 'Hide it' : 'Show it', innerHTML: `<svg viewBox="0 0 16 16">${on ? LY_ICONS.eye : LY_ICONS.eyeOff}</svg>` });
  eye.onclick = () => { checkpoint(); s.on = !on; stkChanged(); };
  const x = mk('button', { type: 'button', className: 'stk-x', title: 'Close (Esc)', innerHTML: `<svg viewBox="0 0 16 16">${PI.remove}</svg>` });
  x.onclick = stkClose;
  head.append(eye, x);
  stkPopDrag(head);
  const body = mk('div', { className: 'stk-pop-body' + (STACK_LOOKS[s.type] ? ' stk-look' : '') });
  withModifierFields(() => withStart(s, () => stkNew(s.type, l), () => {
    const off = stkGlOff(s.type);
    if (off) body.append(off);
    if (STACK_LOOKS[s.type]) body.append(...stkLookRows(l, s));
    else body.append(...fxRows(s, FX_FIELDS[s.type]));
    if (s.type === 'bevel') for (const sub of ['contour', 'texture']) {
      const make = () => (sub === 'contour' ? { curve: 'cone', range: 0.5 } : { pattern: 'noise', scale: 1, depth: 1, invert: false });
      body.append(pToggle('fx', sub === 'contour' ? 'Contour' : 'Texture', () => !!s[sub], v => { s[sub] = v ? make() : null; fxRev++; }));
      if (s[sub]) body.append(...fxRows(s[sub], FX_FIELDS[sub], s));
    }
  }), () => holdTo(s, cleanStackList([JSON.parse(JSON.stringify(s))])[0]));
  const top = stkPop.querySelector('.stk-pop-body'), scroll = top ? top.scrollTop : 0;
  const active = document.activeElement;
  const label = (grain || s.type === 'fractalGlass' || kbdMode()) && top?.contains(active) && active.getAttribute('aria-label');
  stkPop.replaceChildren(head, body);
  body.scrollTop = scroll;
  stkPop.hidden = false;
  if (label) {
    const match = [...body.querySelectorAll('[aria-label]')].find(el => el.getAttribute('aria-label') === label);
    match?.focus({ preventScroll: true });
  }
  stkPlace();
}
// beside the Properties panel, level with the card (where it was dragged to, once moved)
function stkPlace() {
  if (stkPop.hidden || stkPop.dataset.moved) return;
  const card = lyProps.querySelector('.stk-card.open') || lyProps, r = card.getBoundingClientRect(), p = lyProps.getBoundingClientRect();
  stkPop.style.maxHeight = innerHeight - TOP_H - STATUS_H - 8 + 'px';      // (a long card scrolls between the bars, not over them)
  const w = stkPop.offsetWidth, h = stkPop.offsetHeight;
  let x = p.left - w - 8;
  if (x < 8) x = Math.min(p.right + 8, innerWidth - w - 8);
  const y = clamp(r.top - 6, TOP_H + 4, Math.max(TOP_H + 4, innerHeight - STATUS_H - h - 4));      // (above the status bar)
  // beside the panel it may lie over the very layer it changes, or over the Text window: then left of the Text window, or at
  // the left of the canvas, whichever covers least (the first of equals). Chosen as it opens: it does not hop while a value is dragged
  if (stkOpen && designing() && !drag) {
    if (stkOpen.x === undefined) {
      const c = cv.getBoundingClientRect(), b = layerBox(stkOpen.l), t = holo.hidden ? null : holo.getBoundingClientRect();
      const cut = (at, L, T, R, B) => Math.max(0, Math.min(at + w, R) - Math.max(at, L)) * Math.max(0, Math.min(y + h, B) - Math.max(y, T));
      const cost = at => (b ? cut(at, c.left + view.x + b[0] * view.z, c.top + view.y + b[1] * view.z, c.left + view.x + b[2] * view.z, c.top + view.y + b[3] * view.z) : 0) + (t ? cut(at, t.left, t.top, t.right, t.bottom) : 0);
      const places = [x, ...(t && t.left - w - 8 > c.left + insets().l ? [t.left - w - 8] : []), c.left + insets().l + 66];
      stkOpen.x = places.reduce((best, at) => (cost(at) < cost(best) - 1 ? at : best));
    }
    x = stkOpen.x;
  }
  stkPop.style.left = Math.max(8, x) + 'px';
  stkPop.style.top = y + 'px';
}
function stkPopDrag(head) {
  head.onpointerdown = e => {
    if (e.target.closest('button')) return;
    const r = stkPop.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    head.onpointermove = m => { stkPop.dataset.moved = '1'; stkPop.style.left = clamp(m.clientX - dx, 0, innerWidth - 80) + 'px'; stkPop.style.top = clamp(m.clientY - dy, 0, innerHeight - 40) + 'px'; };
    head.onpointerup = () => { head.onpointermove = head.onpointerup = null; };
  };
}
function stkClose() {
  if (!stkOpen) return;
  const from = kbdMode() && stkPop.contains(document.activeElement) ? stkOpen.i : -1;
  stkOpen = null;
  lmGrainCanvasEnd();
  stkPop.hidden = true; delete stkPop.dataset.moved;
  if (designing()) renderProps();
  if (from >= 0) lyProps.querySelectorAll('.stk-card.stk-mod .stk-name')[from]?.focus();
}
// after Properties is drawn again (an undo, another layer): the window follows its modifier, or closes
function stkSync() {
  if (!stkOpen) return;
  const l = designing() ? currentLayer() : null, a = l ? stkOf(l) : [];
  if (!l || l.id !== stkOpen.l.id) return stkClose();
  if (!a.includes(stkOpen.s)) {
    const s = a[stkOpen.i];
    if (!s || s.type !== stkOpen.s.type) return stkClose();
    if (lmGrainCanvasActive(stkOpen.s)) Object.assign(GRAIN_CANVAS, { layer: l, card: s, line: null });
    Object.assign(stkOpen, { l, s });
    stkFill();
  } else if (stkOpen.l !== l) stkOpen.l = l;
  stkPlace();
}
// a select, a switch or a picked look changed what the controls show: draw them again (sliders redraw the canvas themselves)
stkPop.addEventListener('change', e => { if (e.target.matches('select, input[type=checkbox]')) setTimeout(stkFill); });
stkPop.addEventListener('click', e => { if (e.target.closest('.stk-pop-body button')) setTimeout(stkFill); });

/* ----- Add modifier: a wide menu, one column per kind (Blender's Add Modifier) ----- */
let stkLibEl = null;
function stkLibOpen(l) {
  stkClose();
  const q = mk('input', { type: 'search', className: 'stk-lib-q', placeholder: 'Search…', spellcheck: false, title: 'Find an effect by name or by what it does' });
  q.setAttribute('aria-label', 'Search effects');
  const cols = mk('div', { className: 'stk-cols' });
  for (const [title, entries] of STK_SHELVES) {
    const tiles = [];
    for (const id of entries) {
      let name, icon, words, run, have = false, tip;
      if (id === 'brush') {
        const b = brushId() && font.brushes.find(x => x.id === brushId());
        name = 'Brush nodes'; icon = 'brush'; words = FX_WORDS.brush; tip = 'The brush in hand\'s Processor nodes' + (b ? ' (' + b.name + ')' : '') + ', in the Layer Style window';
        run = () => { stkLibClose(); openFx({ kind: 'brush' }); };
      } else if (id.startsWith('item:')) {
        const it = PROC_ITEMS.find(x => x.key === id.slice(5));
        if (!it || (it.only && !it.only(l)) || (it.key === 'lightFrom' && !it.has(l) && !fxPicBelow(l))) continue;      // (light from a picture: only with one below, as in the window)
        have = it.has(l); name = it.name; icon = it.icon; words = FX_WORDS[it.key];
        tip = it.name + (have ? ': already on this layer, click to edit it' : '') + ' (one per layer, applied before the stack; edited in the Layer Style window)';
        run = () => { stkLibClose(); if (!it.has(l)) { checkpoint(); it.add(l); stkChanged(); } stkWindow(l, { kind: 'item', key: it.key }); };
      } else {
        name = stkTypeName(id); icon = id; words = FX_WORDS[id] || (lmodOf(id) && lmodOf(id).words); tip = name + ': added to the bottom of the stack, over everything above it';
        run = () => { stkLibClose(); if (stkFull(l)) return; checkpoint(); stkMake(l).push(stkNew(id, l)); stkChanged(); stkShow(l, stkOf(l).length - 1); };
      }
      const t = mk('button', { type: 'button', className: 'stk-tile' + (have ? ' have' : ''), title: tip, innerHTML: stkSvg(icon) });
      t.append(mk('span', { textContent: name }));
      t.dataset.q = (name + ' ' + (words || '') + ' ' + title).toLowerCase();
      t.dataset.id = id;      // (its moving preview: app-stack-thumbs.js)
      t.onclick = run;
      tiles.push(t);
    }
    if (tiles.length) cols.append(mk('section', { className: 'stk-shelf' }, mk('h5', { textContent: title }), mk('div', { className: 'stk-tiles' }, ...tiles)));
  }
  const filter = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const sh of cols.children) {
      let any = false;
      for (const t of sh.querySelectorAll('.stk-tile')) { t.hidden = !words.every(w => t.dataset.q.includes(w)); any = any || !t.hidden; }
      sh.hidden = !any;
    }
  };
  const visible = () => [...cols.children].filter(c => !c.hidden).map(c => [...c.querySelectorAll('.stk-tile')].filter(t => !t.hidden));
  q.oninput = filter;
  q.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); const t = visible().flat()[0]; if (t) t.click(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); const t = visible().flat()[0]; if (t) t.focus(); }
  };
  stkLibEl = mk('div', { className: 'stk-pop stk-lib' }, mk('div', { className: 'stk-pop-head' }, mk('b', { textContent: 'Add modifier' }), q), cols);
  stkLibEl.setAttribute('role', 'dialog'); stkLibEl.setAttribute('aria-label', 'Add modifier');
  stkLibEl.addEventListener('keydown', e => {       // arrows: up and down a column, left and right across them
    const vs = visible();
    let ci = -1, ri = -1;
    vs.forEach((col, c) => { const r = col.indexOf(document.activeElement); if (r >= 0) { ci = c; ri = r; } });
    if (ci < 0) return;
    let t = null;
    if (e.key === 'ArrowDown') t = vs[ci][ri + 1] || (vs[ci + 1] && vs[ci + 1][0]);
    else if (e.key === 'ArrowUp') { t = vs[ci][ri - 1]; if (!t && ri === 0) { e.preventDefault(); q.focus(); return; } }
    else if (e.key === 'ArrowRight') t = vs[ci + 1] && vs[ci + 1][Math.min(ri, vs[ci + 1].length - 1)];
    else if (e.key === 'ArrowLeft') t = vs[ci - 1] && vs[ci - 1][Math.min(ri, vs[ci - 1].length - 1)];
    else return;
    e.preventDefault();
    if (t) t.focus();
  });
  document.body.append(stkLibEl);
  stkLibPlace();
  q.focus();
}
// beside Properties, its bottom level with the Add button (it opens up and to the left, as Blender's opens from its button)
function stkLibPlace() {
  if (!stkLibEl) return;
  const btn = lyProps.querySelector('.stk-add') || lyProps, r = btn.getBoundingClientRect(), p = lyProps.getBoundingClientRect(), w = stkLibEl.offsetWidth, h = stkLibEl.offsetHeight;
  let x = p.left - w - 8;
  if (x < 8) x = Math.max(8, innerWidth - w - 8);
  stkLibEl.style.left = x + 'px';
  stkLibEl.style.top = clamp(r.bottom - h, 8, Math.max(8, innerHeight - h - 8)) + 'px';
}
function stkLibClose() { if (stkLibEl) { stkLibEl.remove(); stkLibEl = null; } }

// closing: Esc, or a press anywhere else (not on a card, which opens or closes its own window, and not in a menu)
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !(stkOpen || stkLibEl)) return;
  if (e.target.matches?.('.scrub-edit') || e.target === cmdIn) return;      // (its own Esc: a value being typed, the command palette open over a card)
  if (e.target.closest && e.target.closest('.stk-pop') && e.target.matches('input[type=search]') && e.target.value) return;      // (Esc clears the search first)
  e.preventDefault(); e.stopPropagation();
  if (stkLibEl) stkLibClose();
  else if (lmGrainCanvasActive() && lmGrainCanvasEnd()) stkFill();
  else stkClose();
}, true);
addEventListener('pointerdown', e => {
  if (!(stkOpen || stkLibEl) || !e.target.closest) return;
  if (e.target === cv && lmGrainCanvasActive()) return;
  if (e.target.closest('.stk-pop, .stk-card .stk-name, .stk-add, .con-card, .scrub-edit, #pop, .menu')) return;
  stkLibClose(); stkClose();
}, true);
addEventListener('resize', () => { if (stkOpen) delete stkOpen.x; stkLibPlace(); stkPlace(); });
