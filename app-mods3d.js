/* Typegen app: the 3D modifiers in the Effects stack (Add modifier › 3D): Array 3D, Simple Deform 3D, Follow path,
   Displace 3D, Randomize (TGDeform3D, deform3d.js). They work inside a Volume's 3D run (app-rendermod.js) on its pieces
   (app-pieces.js: pcBuild hands them over in the run's space, crop pixels, y up), in stack order, before the pieces are
   merged and drawn (flat, or through a Render card). Outside a run (no Volume above, or a flat modifier between) they draw
   nothing and their settings say so, with Add Volume above. Each step's result is kept by what it was given and its
   settings, so a change to one recomputes only it and those after it.
   Data: { type, on, v: TGDeform3D.clean(type, v) } (cleanStackList in app.js). Follow path's path: v.layer (a drawing
   layer's id; '' = this layer) and v.index (its stroke). Array 3D's pivot: v.pivot = [x, y] design units, or 'center'.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js). */

for (const t of TGDeform3D.TYPES) MOD3D_TYPES.add(t);
const M3_NAMES = { array3d: 'Array 3D', deform3d: 'Simple Deform 3D', path3d: 'Follow path', displace3d: 'Displace 3D', random3d: 'Randomize' };
const M3_ICONS = {
  array3d: '<rect x="2" y="5" width="4" height="6" rx="1"/><rect x="6.5" y="4" width="4" height="7" rx="1" transform="rotate(12 8.5 7.5)"/><rect x="11" y="3" width="3" height="8" rx="1" transform="rotate(24 12.5 7)"/>',
  deform3d: '<path d="M3 3c4 2 6 8 10 10"/><path d="M5 2.5l1.5 3M9 5l-1 3.2M11.5 9.5l-3 .8"/>',
  path3d: '<path d="M2 13C5 13 5 3 9 3s4 6 5 6"/><rect x="6.5" y="1.5" width="4" height="3" rx="1"/>',
  displace3d: '<path d="M2 10c1.5-3 2.5 2 4-1s2.5 3 4 0 2-4 4-2"/><path d="M2 13h12"/>',
  random3d: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><circle cx="5.5" cy="5.5" r=".8"/><circle cx="10.5" cy="10.5" r=".8"/><circle cx="8" cy="8" r=".8"/>',
};
const M3_TIPS = {
  array3d: 'Copies of every piece, each turned, moved and scaled in 3D from the one before',
  deform3d: 'Twist, bend or taper the pieces in 3D, along each one or as one',
  path3d: 'Lay the pieces along a stroke: they bend with it and can rise or twist along it',
  displace3d: 'Push the surface in and out by smooth noise',
  random3d: 'Give every piece its own depth, tilt, turn, spin and size, kept as you draw',
};

/* ----- the run's steps ----- */
// a Follow path's path in the run's space (crop px, y up), or null (its layer gone, hidden, empty or not a drawing)
function m3Path(l, v, toCrop) {
  const pl = v.layer ? font.design.layers.find(x => String(x.id) === v.layer) : l;
  if (!pl || pl.kind !== 'ink' || pl.visible === false || pl.gHid || !Array.isArray(pl.strokes)) return null;
  const st = pl.strokes[Math.max(0, Math.min(pl.strokes.length - 1, v.index | 0))];
  if (!st || !st.pts || st.pts.length < 4) return null;
  const [A, B, C, D, E, F] = toCrop, out = [];
  for (let i = 0; i + 1 < st.pts.length; i += 2) { const x = st.pts[i], y = st.pts[i + 1]; out.push([A * x + C * y + E, -(B * x + D * y + F)]); }
  return out;
}
// the drawings a Follow path can read: those with a stroke, and the one it reads now; a new one on a layer with no stroke of its
// own (a text, a picture) starts with the nearest drawing below it, else above
const m3Inks = (l, now) => font.design.layers.filter(x => x !== l && x.kind === 'ink' && !x.adjust && ((x.strokes || []).length || String(x.id) === now));
function m3PathFor(l) {
  if (!l || l.kind === 'ink') return '';
  const ls = font.design.layers, at = ls.indexOf(l), near = m3Inks(l).filter(x => x.visible !== false).sort((a, b) => (ls.indexOf(a) > at) - (ls.indexOf(b) > at) || Math.abs(ls.indexOf(a) - at) - Math.abs(ls.indexOf(b) - at))[0];
  return near ? String(near.id) : '';
}
// what the path a Follow path reads looks like now, for the layer's picture key (its layer moved, changed, hidden or gone)
function m3PathKey(l, v) {
  const pl = v.layer ? font.design.layers.find(x => String(x.id) === v.layer) : l;
  if (!pl || pl.kind !== 'ink' || pl.visible === false || pl.gHid || !Array.isArray(pl.strokes) || !pl.strokes.length) return 'path:none';
  const st = pl.strokes[Math.max(0, Math.min(pl.strokes.length - 1, v.index | 0))];
  return 'path:' + (st && st.pts ? st.pts.join(',') : 'none');
}
const M3_STEP = new Map();
// the pieces through the run's 3D modifiers; w, h: the crop; fr: pcFrame. Returns { pieces, pathBox }
// (px: device px per px of the design. The cards' distances are in px at 100 %; taken as pixels of the zoom at hand, copies
// 100 px apart at 100 % stood half as far apart at 200 %, and in a file at twice the size)
const M3_PX = { array3d: ['offset'], path3d: ['z0', 'z1'], displace3d: ['strength', 'size'], random3d: ['z'] };
function m3Scaled(type, v, px) {
  if (px === 1 || !M3_PX[type]) return v;
  const o = { ...v };
  for (const k of M3_PX[type]) o[k] = Array.isArray(v[k]) ? v[k].map(x => x * px) : v[k] * px;
  return o;
}
function m3Apply(l, placed, mods, fr, w, h, baseKey, px = 1) {
  let pieces = placed, key = baseKey, pathBox = null;
  mods.forEach((s, i) => {
    const v = m3Scaled(s.type, TGDeform3D.clean(s.type, s.v), px), path = s.type === 'path3d' ? m3Path(l, v, fr.toCrop) : null;
    if (path) { pathBox = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of path) { pathBox[0] = Math.min(pathBox[0], x); pathBox[1] = Math.min(pathBox[1], y); pathBox[2] = Math.max(pathBox[2], x); pathBox[3] = Math.max(pathBox[3], y); } }
    const [A, B, C, D, E, F] = fr.toCrop, pv = Array.isArray(v.pivot) ? [A * v.pivot[0] + C * v.pivot[1] + E, -(B * v.pivot[0] + D * v.pivot[1] + F), 0] : [w / 2, -h / 2, 0];
    key = key + '|' + JSON.stringify(v) + (path ? JSON.stringify(path) : '') + pv.map(x => x.toFixed(2)).join(',');
    const id = l.id + '|' + i, kept = M3_STEP.get(id);
    if (kept && kept.key === key) { pieces = kept.out; return; }
    pieces = TGDeform3D.apply(s.type, v, pieces, { center: pv, path });
    M3_STEP.set(id, { key, out: pieces });
    if (M3_STEP.size > 64) M3_STEP.delete(M3_STEP.keys().next().value);
  });
  return { pieces, pathBox };
}

/* ----- the cards' controls ----- */
let M3_PIVOT = null;      // { l, s }: the next press on the canvas sets the Array's pivot (closing its card drops it: Esc and another layer close the card)
{ const close0 = stkClose; stkClose = function () { M3_PIVOT = null; return close0.apply(this, arguments); }; }
function m3Rows(l, s) {
  const st = stkOf(l), i = st.indexOf(s), name = M3_NAMES[s.type];
  if (!inRun(st, i)) return rmNeedsVolume(l, s, name);
  s.v = TGDeform3D.clean(s.type, s.v);
  const v = s.v, live = () => { fxRev++; }, redo = () => { stkChanged(); stkFill(); };
  const sl = (icon, title, key, lo, hi, unit, step = 1) => pSlider(icon, title, lo, hi, step, () => +v[key], x => { v[key] = x; live(); }, x => Math.round(x * 100) / 100 + unit);
  const sl3 = (title, key, k, lo, hi, unit) => pSlider('turns', title, lo, hi, 1, () => +v[key][k], x => { v[key][k] = x; live(); }, x => Math.round(x) + unit);
  const sel = (title, key, opts) => pSelect('split', title, opts, () => v[key], x => { v[key] = x; live(); stkFill(); });
  const rows = [];
  if (s.type === 'array3d') {
    rows.push(sl('size', 'Count: how many copies of the pieces', 'count', 1, 200, ''),
      sl3('Offset X: each copy moved right (px)', 'offset', 0, -10000, 10000, 'px'), sl3('Offset Y: each copy moved up (px)', 'offset', 1, -10000, 10000, 'px'), sl3('Offset Z: each copy moved toward you (px)', 'offset', 2, -10000, 10000, 'px'),
      sl3('Rotation X: each copy turned about the across axis', 'rot', 0, -360, 360, '°'), sl3('Rotation Y: each copy turned about the up axis', 'rot', 1, -360, 360, '°'), sl3('Rotation Z: each copy turned in the page', 'rot', 2, -360, 360, '°'),
      sl('size', 'Scale: each copy sized from the one before (%)', 'scale', 1, 1000, '%'),
      r3Chips([['Set pivot on canvas', 'Click on the canvas: the copies turn about that point', M3_PIVOT && M3_PIVOT.s === s, () => { M3_PIVOT = M3_PIVOT && M3_PIVOT.s === s ? null : { l, s }; stkFill(); }],
        ['Centre', 'The copies turn about the middle of the layer', v.pivot === 'center', () => { checkpoint(); v.pivot = 'center'; live(); redo(); draw(); }]]));
  } else if (s.type === 'deform3d') {
    rows.push(sel('Method: twist about the axis, bend round it, or taper along it', 'deform_method', [['twist', 'Twist'], ['bend', 'Bend'], ['taper', 'Taper']]),
      v.deform_method === 'taper' ? sl('size', 'Factor: how much the far end narrows (1: to a point)', 'factor', -10, 10, '', 0.01) : sl('turns', 'Angle: the turn from one end to the other', 'angle', -3600, 3600, '°'),
      sel('Axis: each piece’s own length, or the layer’s X, Y or Z', 'axis', [['piece', 'Each piece'], ['x', 'X'], ['y', 'Y'], ['z', 'Z']]),
      sel('Scope: each piece by itself, or all as one', 'scope', [['piece', 'Per piece'], ['whole', 'Whole']]));
  } else if (s.type === 'path3d') {
    const own = l.kind === 'ink', inks = m3Inks(l, v.layer), gone = v.layer && !font.design.layers.some(x => String(x.id) === v.layer);
    rows.push(sel('Path: a drawing whose stroke the pieces follow (this layer: its own stroke)', 'layer', [...(own ? [['', 'This layer']] : v.layer ? [] : [['', 'None']]), ...(gone ? [[v.layer, 'Deleted layer']] : []), ...inks.map(x => [String(x.id), x.name || String(x.id)])]),
      sl('size', 'Stroke: which stroke of that drawing (0: the first)', 'index', 0, 999, ''));
    const pl = v.layer ? font.design.layers.find(x => String(x.id) === v.layer) : l;
    if (!pl || pl.kind !== 'ink' || pl.visible === false || pl.gHid || !pl.strokes || !pl.strokes.length) rows.push(mk('div', { className: 'r3-label', textContent: 'Path missing: ' + (inks.length || own ? 'the pieces are left as they are. Pick a drawing above' : 'draw a stroke on a layer of its own, then pick it here') }));
    rows.push(sel('Fit: stretched over the whole path, or kept at their own length', 'fit', [['stretch', 'Stretch'], ['keep', 'Keep length']]),
      sl('size', 'Depth at start (px)', 'z0', -10000, 10000, 'px'), sl('size', 'Depth at end (px)', 'z1', -10000, 10000, 'px'), sl('turns', 'Twist: along the path', 'twist', -3600, 3600, '°'));
  } else if (s.type === 'displace3d') {
    rows.push(sl('size', 'Strength: how far the surface is pushed (px)', 'strength', -10000, 10000, 'px'), sl('size', 'Size: the size of the bumps (px)', 'size', 0.1, 100000, 'px'), sl('size', 'Seed', 'seed', 0, 99999, ''));
  } else if (s.type === 'random3d') {
    rows.push(sl('size', 'Seed: another set of draws', 'seed', 0, 99999, ''), sl('size', 'Depth ±: each piece moved toward or away from you (px)', 'z', 0, 100000, 'px'),
      sl('turns', 'Tilt ±', 'tilt', 0, 180, '°'), sl('turns', 'Turn ±', 'turn', 0, 180, '°'), sl('turns', 'Spin ±', 'spin', 0, 180, '°'), sl('size', 'Size ± (%)', 'size', 0, 99, '%'));
  }
  return rows;
}
// the Array's pivot: one press on the canvas while Set pivot on canvas is on (one undo step)
window.addEventListener('pointerdown', e => {
  if (!M3_PIVOT || e.target !== cv || e.button !== 0) return;
  e.stopPropagation(); e.preventDefault();
  const r = cv.getBoundingClientRect(), x = (e.clientX - r.left - view.x) / view.z, y = (e.clientY - r.top - view.y) / view.z, s = M3_PIVOT.s;
  M3_PIVOT = null;
  checkpoint(); s.v.pivot = [x, y]; fxRev++; draw(); stkFill();
}, true);
