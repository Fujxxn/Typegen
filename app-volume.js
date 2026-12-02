/* Typegen app: Volume, a modifier in the Effects stack (app-stack.js) that gives a drawing or text layer real depth,
   outside 3D frames: everything above it in the stack is traced, extruded with a round bevel (Blender's text / curve
   extrude, mesh3d.js) and turned in 3D (volume.js). The front keeps the layer's own pixels (a brush's grain, a font's
   colours); sides and bevel take the side colour (the face's own, darker, by default), lit by the modifier's light.
   Modifiers after it work on the solid shape (a Drop Shadow under it, a Material over it).
   The typeface has one too (font.volume = { on, v }): every glyph wherever it is drawn as type (the glyph editor, the
   preview strip, Lettering's word and its PNG, text set in this font) goes through typefaceFxPaint, after the typeface's
   Layer Style; its depth is measured in the em (ascent + descent), so a glyph alone and a whole word match. Its controls
   are in the Layer Style window opened on the typeface (F in Font or Lettering mode), under 3D.
   Data: a stack entry { type: 'volume', on, v: TGVolume.clean(...) } (cleanStackList in app.js); font.volume (app.js).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js). */

/* ---------------- the Volume modifier ---------------- */
const VOL_ICON = '<path d="M3 5.5l5-3 5 3v5l-5 3-5-3z"/><path d="M3 5.5l5 3 5-3M8 8.5v5"/>';
// The mesh is kept in two parts (TGVolume.trace / solid). The traced outline is kept by the picture alone, so a bevel or
// depth being changed never traces it again; the solid by the outline and what the bevel comes to in px (its width, its
// steps, whether a straight wall is left between the two bevels). The depth is not in the key: the solid is drawn at
// whatever depth is asked (TGVolume.render moves its front and back apart), so a depth, a turn or a light builds nothing.
const VOL_MESH = new Map(), VOL_TRACE = new Map();
const volKept = (map, key, make, most) => {
  if (map.has(key)) { const v = map.get(key); map.delete(key); map.set(key, v); return v; }
  const v = make();
  map.set(key, v);
  while (map.size > most) map.delete(map.keys().next().value);
  return v;
};
// How many solids are kept: two for each Volume in the design (its quick one while a value is dragged and its full one)
// and a few to spare. A fixed six made a design of seven Volume layers trace, extrude and upload every one of them again
// on each paint, each pushing out the next. Counted again only when the design changes (fxRev).
let volCount = { rev: -1, n: 6 };
function volMost() {
  if (volCount.rev === fxRev) return volCount.n;
  let c = font.volume && font.volume.on ? 1 : 0;
  if (font.design) for (const l of font.design.layers) {
    const st = l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : null;
    if (st) for (const x of st) if (x && x.type === 'volume') c++;
  }
  volCount = { rev: fxRev, n: Math.min(96, 2 * c + 4) };
  TGVolume.keep(c + 2);
  return volCount.n;
}
function volMesh(data, w, h, v, size, sig = stkSig(data)) {
  const most = fxLive.on ? 320 : 900, tk = sig + '|' + w + 'x' + h + '|' + most;
  const tr = volKept(VOL_TRACE, tk, () => {
    const alpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    return TGVolume.trace(alpha, w, h, most);
  }, volMost());
  if (!tr) return null;
  const d = TGVolume.dims(tr, v, size);
  return volKept(VOL_MESH, [tk, d.bev, d.steps, d.ext > 0 ? 1 : 0, size].join('|'), () => TGVolume.solid(tr, v, size), volMost());
}
// one pass (stkLookPass): RGBA crop -> { canvas, ox, oy }, or null (nothing to extrude, or no WebGL2: the layer as it was)
// (the typeface's: 100 % is its em at this zoom; VOL_UNIT: device px per unit when the run is drawn without a scale, as
// Lettering's PNG draws the word's own picture)
let VOL_UNIT = 1;
function volPass(data, w, h, s, k, l, forExport = false) {
  // (a text layer's: 100 % is its font size, so a long word and a short one, or one repeated by an Array, are as deep)
  const size = l === FX_TYPEFACE ? volEm() * k * VOL_UNIT : l && l.kind === 'text' && +l.size > 0 ? +l.size * k : 0, v = TGVolume.clean(s.v), sig = stkSig(data);
  // (Pieces: By stroke / By part, a solid each, placed and merged: app-pieces.js; Whole: one solid, as always)
  const pc = l && l !== FX_TYPEFACE && l.id && s.v && ((s.v.pieces && s.v.pieces !== 'whole') || (s.run && s.run.mods && s.run.mods.length)) && typeof pcBuild === 'function' ? pcBuild(l, s, data, w, h, k, v, size) : null;
  const m = pc || volMesh(data, w, h, v, size, sig);
  if (!m) return null;
  if (v.render === 'rendered' && typeof rvPixels === 'function') { const rv = rvPixels(l, s, m, data, w, h, k, v, size, forExport); if (rv) return rv; }      // (Rendered: the shared scene, app-volrender.js)
  // (a Material as the next modifier shades the solid's real surface: its normals are drawn too and handed on as geo)
  const st = l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : [], at = s.at != null ? s.at : st.indexOf(s), end = s.at != null && typeof volRun === 'function' ? volRun(st, s.at).end : at + 1, next = at >= 0 ? st.slice(end).find(x => x && x.on !== false) : null;
  const r = TGVolume.render(m, data, w, h, v, 8192, size, !!next && next.type === 'material', sig);      // (the front picture kept on the card by its content)
  if (!r) return null;
  if (r.k === 1) return { canvas: r.canvas, ox: r.ox, oy: r.oy, geo: r.geo };
  const big = cv0 => { if (!cv0) return null; const c = stkCanvas(cv0.width / r.k, cv0.height / r.k); c.getContext('2d').drawImage(cv0, 0, 0, c.width, c.height); return c; };      // (drawn smaller than asked: stretched back)
  return { canvas: big(r.canvas), ox: r.ox / r.k, oy: r.oy / r.k, geo: big(r.geo) };
}
// how far it reaches past the shape (units): turned and seen in perspective, a deep shape grows past its own box, by
// about its depth (a share of its larger side) and a little more for the perspective
function volReach(s, l) {
  if (l === FX_TYPEFACE) { const v = TGVolume.clean(s.v); return volEm() * (0.05 + v.depth / 100 * 0.6 + v.persp / 100 * 0.1); }
  let b = null; try { b = l && l.kind ? ownBounds(l) : null; } catch (e) { /* no bounds: a guess */ }
  const v = TGVolume.clean(s.v), S = b ? Math.max(b[2] - b[0], b[3] - b[1]) : 10, D = l && l.kind === 'text' && +l.size > 0 ? +l.size : S;      // (text: depth in its font size)
  // (turned in the page, or far round: the box's own corners swing past it, a long word spun upright by half its length)
  let over = 0;
  if (b && TGVolume.orient) {
    const w = b[2] - b[0], h = b[3] - b[1], turn = TGVolume.orient(v);
    for (const [x, y] of [[w / 2, h / 2], [-w / 2, h / 2]]) { const q = turn(x, y, 0); over = Math.max(over, Math.abs(q[0]) - w / 2, Math.abs(q[1]) - h / 2); }
  }
  return S * (0.06 + v.persp / 100 * 0.15) + D * v.depth / 100 * 0.75 + over;
}
// ready-made looks: a click sets the angles and depth
// Rendered surfaces (render3d.js's materials for a Rendered Volume; app-volrender.js): useFace takes the layer's own colours
const VOL_SURFACES = {
  chrome: { name: 'Polished metal', color: '#bfc3ca', metal: 1, rough: 0.05 }, darkchrome: { name: 'Dark metal', color: '#34373f', metal: 1, rough: 0.08 },      // (Chrome: a bright mirror; Dark chrome: the vortex study's)
  silver: { name: 'Silver', color: '#c9cbcf', metal: 1, rough: 0.15 }, gold: { name: 'Gold', color: '#e6bf6b', metal: 1, rough: 0.18 },
  neon: { name: 'Emissive', color: '#000000', metal: 0, rough: 0.3, glow: 4, useFace: true }, plastic: { name: 'Gloss plastic', metal: 0, rough: 0.12, useFace: true },
  paint: { name: 'Satin', metal: 0, rough: 0.45, useFace: true },
};
// Looks for a Rendered Volume: a surface with the room (world preset), tone and glow that suit it
const VOL_STYLES = [
  ['Dark metal', { surface: 'darkchrome', world: 'dark', look: 'punchy', glow: 0.05 }], ['Polished silver', { surface: 'silver', world: 'studio', look: 'base', glow: 0 }],
  ['Gold', { surface: 'gold', world: 'studio', look: 'punchy', glow: 0.04 }], ['Emissive', { surface: 'neon', world: 'neon', look: 'punchy', glow: 0.15 }],
  ['Spectral reflection', { surface: 'silver', world: 'prism', look: 'high', glow: 0.06 }], ['Gloss plastic', { surface: 'plastic', world: 'overcast', look: 'base', glow: 0 }],
  ['Satin', { surface: 'paint', world: 'overcast', look: 'base', glow: 0 }],
];
const VOL_LOOKS = [
  ['Front', { tilt: 0, turn: 0, persp: 0 }],
  ['Three quarter', { tilt: 18, turn: -24, persp: 35 }],
  ['From below', { tilt: -28, turn: 16, persp: 45 }],
  ['Side on', { tilt: 6, turn: -58, persp: 30 }],
  ['Deep block', { depth: 60, bevel: 2, round: 1, tilt: 22, turn: -30, persp: 50 }],
  ['Soft pillow', { depth: 14, bevel: 7, round: 6, tilt: 12, turn: -14, persp: 25 }],
];
// the rendered look's controls on settings v (a Render card's, or the typeface's rendered Volume): looks, surface swatches,
// the shared Lighting and Output groups
function volRenderRows(v, touch = checkpoint, redo = () => { stkChanged(); stkFill(); }) {
  const rows = [];
  if (typeof r3WorldRows !== 'function' || typeof rvWorldEdit !== 'function') return rows;
  const rend = () => { const d = font.design; if (!d.render) d.render = TGRender.cleanRender(null); return d.render; };
  const W0 = font.design.world || (typeof rvWorld === 'function' ? rvWorld() : null);
  // looks: a surface with the room and tone that suit it (the room and tone are shared by every Rendered layer)
  rows.push(mk('div', { className: 'r3-label', textContent: 'Look' }), r3Chips(VOL_STYLES.map(([name, st]) => [name, name + ': ' + VOL_SURFACES[st.surface].name + ' in ' + TGRender.PRESET_NAMES[st.world] + ' (the environment and tone are shared by all rendered layers)',
    v.surface === st.surface && W0 && W0.preset === st.world, () => {
      touch(); v.surface = st.surface;
      const w = rvWorldEdit(), keep = w.hdri; Object.assign(w, JSON.parse(JSON.stringify(TGRender.WORLDS[st.world])), { hdri: keep });
      font.design.render = TGRender.cleanRender({ ...rend(), look: st.look, bloom: { ...rend().bloom, on: st.glow > 0, intensity: st.glow || rend().bloom.intensity } });
      fxRev++; redo(); draw();
    }])));
  // the surface on its own: a swatch each, the one in use ringed
  rows.push(mk('div', { className: 'r3-label', textContent: 'Surface: ' + (VOL_SURFACES[v.surface] || VOL_SURFACES.chrome).name }),
    mk('div', { className: 'r3-swatches' }, ...Object.entries(VOL_SURFACES).map(([k, m]) => mk('button', { type: 'button', className: 'r3-sw' + (v.surface === k ? ' on' : ''), title: 'Surface: ' + m.name + (m.useFace ? ' (in the layer’s own colours)' : ''),
      style: 'background:' + (m.useFace ? 'conic-gradient(#e33,#fc3,#3c6,#39f,#c3f,#e33)' : 'radial-gradient(circle at 35% 30%, #fff 0, ' + m.color + ' 45%, #000 100%)'),
      onclick: () => { touch(); v.surface = k; fxRev++; redo(); draw(); } }))));
  rows.push(r3Group('vol-world', 'Lighting', 'Environment and area lights shared by every rendered layer', () => r3WorldRows(rvWorldEdit, touch, redo)),
    r3Group('vol-picture', 'Output', 'Tone mapping, exposure, bloom, reflections, ambient occlusion, depth of field, samples', () => r3RenderRows(rend, touch, redo)));
  return rows;
}
// the controls of a Volume's settings v; touch: before a click changes it (an undo step, or the Layer Style window's
// own), redo: after it (the controls drawn again); card: { l, s } for a layer's Volume card (its rendered look is the Render
// card after it: rendered tells the light rows; without card: the typeface's Volume, with its own Rendered switch)
function volRows(v, touch = checkpoint, redo = () => { stkChanged(); stkFill(); }, undoable = true, card = null) {
  const live = () => { fxRev++; };
  const sl = (icon, title, key, lo, hi, unit) => pSlider(icon, title, lo, hi, 1, () => Math.round(v[key]), x => { v[key] = x; live(); }, x => x + unit);
  const rows = [];
  let rendered;
  if (card) {
    const st = stkOf(card.l), i = st.indexOf(card.s), run = i >= 0 ? volRun(st, i) : null;
    rendered = !!(run && run.render);
    if (run && !st.slice(i + 1, run.end).some(x => x.type === 'render'))
      rows.push(r3Chips([['Add Render below', 'A Render modifier after this Volume: physically based surfaces (metals, emission), reflections of the other rendered layers', false, () => {
        checkpoint(); stkMake(card.l).splice(run.end, 0, { type: 'render', on: true, v: rmClean({ surface: 'chrome' }) }); stkChanged(); renderProps(); draw(); }]]));
  } else {
    // Rendered (app-volrender.js): drawn as Blender's EEVEE draws it, with a surface; the Volume's light is then the sun
    rendered = v.render === 'rendered';
    const flip = x => { touch(); if (x) { v.render = 'rendered'; v.surface = v.surface || 'chrome'; } else { delete v.render; delete v.surface; } fxRev++; redo(); draw(); };
    const rsw = mk('button', { type: 'button', className: 'r3-switch' + (rendered ? ' on' : ''), title: 'Rendered: physically based surfaces, reflections, emission', onclick: () => flip(!rendered) },
      mk('span', { className: 'r3-knob' }), mk('span', { textContent: rendered ? 'Rendered (PBR)' : 'Rendered (PBR): metals, emission, reflections' }));
    rsw.setAttribute('role', 'switch'); rsw.setAttribute('aria-checked', rendered ? 'true' : 'false');
    rows.push(rsw);
    if (rendered) rows.push(...volRenderRows(v, touch, redo), mk('div', { className: 'r3-label', textContent: 'Angle' }));
  }
  const looks = mk('div', { className: 'r3-chips vol-looks' });      // (the angle it is seen from)
  for (const [name, set] of VOL_LOOKS) looks.append(mk('button', { type: 'button', className: 'r3-chip', textContent: name, title: 'Angle: ' + name, onclick: () => { touch(); Object.assign(v, set); fxRev++; redo(); draw(); } }));
  return [...rows, looks,
    sl('size', 'Depth: how deep the shape goes, in % of its larger side', 'depth', 0, 200, '%'),
    sl('width', 'Bevel: the rounded edge, in % of its larger side', 'bevel', 0, 30, '%'),
    sl('leading', 'Bevel steps: how round the edge is (0: a flat chamfer)', 'round', 0, 8, ''),
    sl('turns', 'Tilt (X): turned about the across axis, top away or toward you', 'tilt', -180, 180, '°'),
    sl('turns', 'Turn (Y): turned about the up axis, left or right side toward you', 'turn', -180, 180, '°'),
    sl('turns', 'Spin (Z): turned in the page, about the axis toward you', 'spin', -180, 180, '°'),
    sl('size', 'Perspective: 0 is flat (orthographic), more is a closer camera', 'persp', 0, 100, '%'),
    sl('turns', (rendered ? 'Sun' : 'Light') + ' angle (as Photoshop\'s: 135° is from the top left)', 'light', -180, 180, '°'),
    sl('leading', (rendered ? 'Sun' : 'Light') + ' height: 90° straight on, lower rakes across the sides', 'height', 0, 90, '°'),
    ...(rendered ? [] : [sl('opacity', 'Shine: the highlight on the bevel and sides', 'shine', 0, 100, '%')]),      // (Rendered: the surface's roughness is its shine)
    pRow('colour', 'Side colour (off: the face\'s own colour, shaded by the light)',
      pToggle('fx', 'Own side colour: off uses the face\'s own colour, shaded by the light', () => !!v.side, x => { if (!undoable) touch(); v.side = x ? '#3a3a3a' : ''; fxRev++; redo(); }, false, undoable),
      ...(v.side ? [pColor(() => v.side, x => { v.side = x; live(); }, 'Side colour')] : [])),
  ];
}
const volStackRows = (l, s) => { s.v = volCardClean(s.v); return [...pcRows(l, s), ...volRows(s.v, checkpoint, () => { stkChanged(); stkFill(); }, true, { l, s })]; };

/* ---------------- the typeface's Volume ---------------- */
const volEm = () => Math.max(1, font.metrics.ascent + font.metrics.descent);
const fontVolOn = () => !!(font.volume && font.volume.on !== false);
// its pass, for fxLists' typeface scope: after the typeface's Layer Style, on what it gives
const fxTypefaceVol = l => ((l === FX_TYPEFACE || (l.kind === 'text' && l.family === 'own')) && fontVolOn() ? [[{ type: 'volume', on: true, v: font.volume.v }]] : []);
const fxTypefaceAny = l => fxTypefaceOf(l).length > 0 || fxTypefaceVol(l).length > 0;
function volCleanFont(o) { return o && typeof o === 'object' ? { on: o.on !== false, v: TGVolume.clean(o.v) } : null; }
// the Layer Style window on the typeface: a 3D group with Volume (cat / row as fxRender makes them)
function volFxRow(cat, row, sh) {
  const on = fontVolOn();
  cat('volume3d', '3D');
  row('Volume', { word: 'volume', check: on, on, shown: sh.kind === 'volume',
    toggle: x => { if (!font.volume) font.volume = { on: true, v: TGVolume.clean() }; else font.volume.on = x; fxRev++; fxWin.shown = { kind: 'volume' }; },
    show: () => { if (!font.volume) { fxTouch(); font.volume = { on: true, v: TGVolume.clean() }; fxRev++; } fxWin.shown = { kind: 'volume' }; fxRender(); draw(); },
    menu: () => (font.volume ? [{ label: 'Remove Volume', run: () => { fxTouch(); delete font.volume; fxRev++; fxWin.shown = null; fxRender(); draw(); } }] : []) });
}
function volFxPane(pane) {
  if (!font.volume) return;
  pane.append(mk('h4', { textContent: 'Volume' }), ...volRows(font.volume.v, () => fxTouch(), () => fxRender(), false));
}
