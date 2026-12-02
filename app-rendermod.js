/* Typegen app: Render, a modifier in the Effects stack (app-stack.js) that draws the solid of the Volume above it with
   physically based surfaces (render3d.js through the shared scene of app-volrender.js): metals, emission, reflections of
   the other rendered layers. It needs a Volume above it: a Volume card starts a 3D run (the Volume, the 3D modifiers after
   it, MOD3D_TYPES, then an optional Render card), handed to Volume's pass as one look by fxLists (app-fx.js). A Render or a
   3D modifier outside a run draws nothing and its settings say so, with Add Volume above.
   Data: { type: 'render', on, v: { surface, tint?, rough? } } (cleanStackList in app.js). Old files: a Volume with
   render: 'rendered' is split into Volume (Pieces: Whole) + Render on load (rmSplit), so it looks the same.
   The typeface's own Volume (font.volume) keeps its Rendered setting on the Volume itself.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js). */

/* ---------------- the 3D run ---------------- */
const MOD3D_TYPES = new Set();      // (the 3D modifiers: app-mods3d.js adds theirs)
const RM_ICON = '<circle cx="8" cy="8" r="5.2"/><path d="M5 6.2a3.4 3.4 0 0 1 3-1.8"/>';
const VOL_PIECES = ['stroke', 'part', 'whole'];
// a layer Volume card's settings: TGVolume's, without the rendered ones (those are the Render card's), with its Pieces
function volCardClean(v) {
  const o = v && typeof v === 'object' ? { ...v } : {};
  delete o.render; delete o.surface; delete o.tint; delete o.rough;
  return { ...TGVolume.clean(o), pieces: VOL_PIECES.includes(o.pieces) ? o.pieces : 'whole' };
}
function rmClean(v) {
  const o = v && typeof v === 'object' ? v : {}, out = { surface: VOL_SURFACES[o.surface] ? o.surface : 'chrome' };
  if (isHex(o.tint)) out.tint = o.tint.toLowerCase();
  if (o.rough != null && o.rough !== '' && Number.isFinite(+o.rough)) out.rough = Math.max(0, Math.min(1, +o.rough));
  return out;
}
// an old Volume card -> [Volume] or [Volume, Render] (a rendered one: its surface moves to the Render card)
function rmSplit(s) {
  const v = s && s.v && typeof s.v === 'object' ? s.v : {}, vol = { type: 'volume', on: s.on !== false, v: volCardClean(v) };
  return v.render === 'rendered' ? [vol, { type: 'render', on: true, v: rmClean(v) }] : [vol];
}
// from a Volume at index i: the 3D modifiers right after it, then a Render card if next; end: the first index after the run
function volRun(st, i) {
  let j = i + 1;
  const mods = [];
  while (j < st.length && st[j] && MOD3D_TYPES.has(st[j].type)) { if (st[j].on !== false) mods.push(st[j]); j++; }
  let render = null;
  if (j < st.length && st[j] && st[j].type === 'render') { if (st[j].on !== false) render = st[j]; j++; }
  return { vol: st[i], mods, render, end: j };
}
// the passes of a layer's stack: a Volume and its run are one look ({ type: 'volume', on, v, at, run }); a Render or a 3D
// modifier outside a run, or a run under a Volume turned off, draws nothing
function fxStackLists(l) {
  const st = layerFx(l).stack, out = [];
  for (let i = 0; i < st.length; i++) {
    const s = st[i];
    if (!s || s.on === false) continue;
    if (s.type === 'volume') {
      const r = volRun(st, i);
      out.push([{ type: 'volume', on: true, v: r.render ? { ...s.v, ...r.render.v, render: 'rendered' } : s.v, at: i, run: { mods: r.mods, render: r.render } }]);
      i = r.end - 1;
      continue;
    }
    if (s.type === 'render' || MOD3D_TYPES.has(s.type)) continue;
    out.push([s]);
  }
  return out;
}
// the Volume settings with its Render's, as the rendered scene draws them, for the Volume at index i (null: not rendered)
function volRenderAt(st, i) {
  const s = st && st[i];
  if (!s || s.type !== 'volume' || s.on === false) return null;
  const r = volRun(st, i).render;
  return r ? { ...s.v, ...r.v, render: 'rendered' } : null;
}
// a layer's first rendered Volume, merged (null: none)
function volRendered(l) {
  const st = l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : [];
  for (let i = 0; i < st.length; i++) { const v = volRenderAt(st, i); if (v) return v; }
  return null;
}
// is the card at index i inside a run (a Volume above it, only 3D modifiers between)?
function inRun(st, i) {
  for (let j = i - 1; j >= 0; j--) {
    const s = st[j];
    if (s && s.type === 'volume') return volRun(st, j).end > i;
    if (!s || !MOD3D_TYPES.has(s.type)) return false;
  }
  return false;
}
// a card with no Volume above: what it says and the button that mends it (one undo step)
function rmNeedsVolume(l, s, what) {
  const st = stkOf(l), i = st.indexOf(s);
  return [mk('div', { className: 'r3-label', textContent: 'Needs a Volume above: ' + what + ' works on the solid a Volume makes' }),
    r3Chips([['Add Volume above', 'Insert a Volume right above this card', false, () => { checkpoint(); stkMake(l).splice(i, 0, stkNew('volume', l)); stkChanged(); stkClose(); renderProps(); draw(); }]])];
}

/* ---------------- the Render card's controls ---------------- */
function rmRows(l, s) {
  s.v = rmClean(s.v);
  const st = stkOf(l), i = st.indexOf(s);
  if (!inRun(st, i)) {
    // (a second Render right after one in use: the run has its Render already)
    if (i > 0 && st[i - 1] && st[i - 1].type === 'render' && inRun(st, i - 1)) return [mk('div', { className: 'r3-label', textContent: 'Not used: this Volume already has a Render above this one (one Render per Volume)' })];
    return rmNeedsVolume(l, s, 'Render');
  }
  const v = s.v, redo = () => { stkChanged(); stkFill(); };
  const rows = volRenderRows(v, checkpoint, redo);
  rows.push(pRow('colour', 'Base colour: tints a metal, sets an emissive colour (off: the surface’s own)',
    pToggle('fx', 'Own base colour', () => !!v.tint, x => { v.tint = x ? (VOL_SURFACES[v.surface] || {}).color || '#cccccc' : undefined; if (!x) delete v.tint; fxRev++; redo(); }),
    ...(v.tint ? [pColor(() => v.tint, x => { v.tint = x; fxRev++; }, 'Base colour')] : [])),
  pSlider('f3drough', 'Gloss: 100 % a mirror (roughness 0), less is brushed or satin', 0, 100, 1, () => Math.round((1 - (v.rough ?? (VOL_SURFACES[v.surface] || {}).rough ?? 0.1)) * 100), x => { v.rough = Math.max(0, Math.min(1, 1 - x / 100)); fxRev++; }, x => x + '%'));
  if (typeof csOpen === 'function') rows.push(r3Chips([['Open the 3D Render panel', 'A wide panel for this layer: material, lighting, output', false, () => csOpen('look')]]));
  return rows;
}
