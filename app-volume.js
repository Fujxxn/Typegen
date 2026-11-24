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
// the traced and extruded mesh, kept by the shape and the settings that change it (a turn or a light reuses it)
const VOL_MESH = new Map();
function volMesh(data, w, h, v, size) {
  const key = stkSig(data) + '|' + w + 'x' + h + '|' + v.depth + '|' + v.bevel + '|' + v.round + '|' + Math.round(size) + (fxLive.on ? '|q' : '');
  if (VOL_MESH.has(key)) { const m = VOL_MESH.get(key); VOL_MESH.delete(key); VOL_MESH.set(key, m); return m; }
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  const m = TGVolume.mesh(alpha, w, h, v, fxLive.on ? 320 : 900, size);
  VOL_MESH.set(key, m);
  while (VOL_MESH.size > 6) VOL_MESH.delete(VOL_MESH.keys().next().value);
  return m;
}
// one pass (stkLookPass): RGBA crop -> { canvas, ox, oy }, or null (nothing to extrude, or no WebGL2: the layer as it was)
// (the typeface's: 100 % is its em at this zoom; VOL_UNIT: device px per unit when the run is drawn without a scale, as
// Lettering's PNG draws the word's own picture)
let VOL_UNIT = 1;
function volPass(data, w, h, s, k, l) {
  // (a text layer's: 100 % is its font size, so a long word and a short one, or one repeated by an Array, are as deep)
  const size = l === FX_TYPEFACE ? volEm() * k * VOL_UNIT : l && l.kind === 'text' && +l.size > 0 ? +l.size * k : 0, v = TGVolume.clean(s.v), m = volMesh(data, w, h, v, size);
  if (!m) return null;
  // (a Material as the next modifier shades the solid's real surface: its normals are drawn too and handed on as geo)
  const st = l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : [], at = st.indexOf(s), next = at >= 0 ? st.slice(at + 1).find(x => x && x.on !== false) : null;
  const r = TGVolume.render(m, data, w, h, v, 8192, size, !!next && next.type === 'material');
  if (!r) return null;
  if (r.k === 1) return { canvas: r.canvas, ox: r.ox, oy: r.oy, geo: r.geo };
  const big = cv0 => { if (!cv0) return null; const c = stkCanvas(cv0.width / r.k, cv0.height / r.k); c.getContext('2d').drawImage(cv0, 0, 0, c.width, c.height); return c; };      // (drawn smaller than asked: stretched back)
  return { canvas: big(r.canvas), ox: r.ox / r.k, oy: r.oy / r.k, geo: big(r.geo) };
}
// how far it reaches past the shape (units): turned and seen in perspective, a deep shape grows past its own box, by
// about its depth (a share of its larger side) and a little more for the perspective
function volReach(s, l) {
  if (l === FX_TYPEFACE) { const v = TGVolume.clean(s.v); return volEm() * (0.05 + v.depth / 100 * 0.6 + v.persp / 100 * 0.1); }
  let b = null; try { b = l && (l.kind === 'ink' || l.kind === 'text') ? ownBounds(l) : (l && l.w ? [0, 0, l.w, l.h] : null); } catch (e) { /* no bounds: a guess */ }
  const v = TGVolume.clean(s.v), S = b ? Math.max(b[2] - b[0], b[3] - b[1]) : 10, D = l && l.kind === 'text' && +l.size > 0 ? +l.size : S;      // (text: depth in its font size)
  return S * (0.06 + v.persp / 100 * 0.15) + D * v.depth / 100 * 0.75;
}
// ready-made looks: a click sets the angles and depth
const VOL_LOOKS = [
  ['Front', { tilt: 0, turn: 0, persp: 0 }],
  ['Three quarter', { tilt: 18, turn: -24, persp: 35 }],
  ['From below', { tilt: -28, turn: 16, persp: 45 }],
  ['Side on', { tilt: 6, turn: -58, persp: 30 }],
  ['Deep block', { depth: 60, bevel: 2, round: 1, tilt: 22, turn: -30, persp: 50 }],
  ['Soft pillow', { depth: 14, bevel: 7, round: 6, tilt: 12, turn: -14, persp: 25 }],
];
// the controls of a Volume's settings v; touch: before a click changes it (an undo step, or the Layer Style window's
// own), redo: after it (the controls drawn again)
function volRows(v, touch = checkpoint, redo = () => { stkChanged(); stkFill(); }, undoable = true) {
  const live = () => { fxRev++; };
  const sl = (icon, title, key, lo, hi, unit) => pSlider(icon, title, lo, hi, 1, () => Math.round(v[key]), x => { v[key] = x; live(); }, x => x + unit);
  const looks = mk('div', { className: 'ly-tools vol-looks' });
  for (const [name, set] of VOL_LOOKS) looks.append(mk('button', { type: 'button', className: 'ly-chip', textContent: name, title: 'Look: ' + name, onclick: () => { touch(); Object.assign(v, set); fxRev++; redo(); draw(); } }));
  return [looks,
    sl('size', 'Depth: how deep the shape goes, in % of its larger side', 'depth', 0, 200, '%'),
    sl('width', 'Bevel: the rounded edge, in % of its larger side', 'bevel', 0, 30, '%'),
    sl('leading', 'Bevel steps: how round the edge is (0: a flat chamfer)', 'round', 0, 8, ''),
    sl('turns', 'Tilt (X): turned about the across axis, top away or toward you', 'tilt', -180, 180, '°'),
    sl('turns', 'Turn (Y): turned about the up axis, left or right side toward you', 'turn', -180, 180, '°'),
    sl('turns', 'Spin (Z): turned in the page, about the axis toward you', 'spin', -180, 180, '°'),
    sl('size', 'Perspective: 0 is flat (orthographic), more is a closer camera', 'persp', 0, 100, '%'),
    sl('turns', 'Light angle (as Photoshop\'s: 135° is from the top left)', 'light', -180, 180, '°'),
    sl('leading', 'Light height: 90° straight on, lower rakes across the sides', 'height', 0, 90, '°'),
    sl('opacity', 'Shine: the highlight on the bevel and sides', 'shine', 0, 100, '%'),
    pRow('colour', 'Side colour (off: the face\'s own colour, shaded by the light)',
      pToggle('fx', 'Own side colour: off uses the face\'s own colour, shaded by the light', () => !!v.side, x => { if (!undoable) touch(); v.side = x ? '#3a3a3a' : ''; fxRev++; redo(); }, false, undoable),
      ...(v.side ? [pColor(() => v.side, x => { v.side = x; live(); }, 'Side colour')] : [])),
  ];
}
const volStackRows = (l, s) => { s.v = TGVolume.clean(s.v); return volRows(s.v); };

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
