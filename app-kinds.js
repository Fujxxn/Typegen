/* Typegen app: the registries of layer kinds and layer looks (design mode), as app-modes.js is for modes.

   KINDS. Each kind of layer (ink, text, media, shape, wild, frame3d) says in one place what it is and how it is read,
   saved, copied, painted and shown, as named hooks, instead of `if (l.kind === 'text') … else if …` spread over the app
   files, where a new kind silently ran another kind's code. defineKind(id, hooks) adds hooks from any file; each kind's own
   file holds most of its. kindHook(l, name, …) calls the layer's. A hook in KIND_HOOKS is required (missing: kindsCheck()
   at boot names it, and calling it throws) or has a fallback. `value: true` hooks are values, not functions.
   An adjustment layer is saved as an ink layer with `adjust` (app-adjust.js); to the registry it is a kind of its own, so
   "a drawing to draw on" is isInk(l) alone. A layer of a kind this version does not know (a newer project) is kept as it
   came (kind 'unknown', its JSON in l.raw), drawn as nothing, and saved back unchanged.
   Groups are not a kind; they share looks (mask, blend, opacity).

   LOOKS. Each property a layer may carry besides its kind's own fields (colour, blend, styles, masks, growth, depth …) is
   one defineLook(key, spec): how it is checked on load, what Rasterize does with it, whether a plain drawing can hold it.
   Saving, loading, duplicating, pasting, rasterizing and merging all read the table, so a new look needs one entry.

   A new kind: defineKind('<id>', { …every required hook… }); a new look: defineLook('<key>', { … }); then
   `node _test/regress/ui.js kinds`. Loaded just before app.js (it needs nothing at load), so every app file can call both.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Spec: docs/superpowers/specs/2026-11-24-psd-led-design.md */
'use strict';

/* ---------------- the kind registry ---------------- */
const KINDS = Object.create(null);      // (no prototype: a file's kind may be any word)
const KIND_HOOKS = {
  // what it is
  noun: { value: true, required: true, about: 'what it is called in a sentence: "Text layer"' },
  base: { value: true, required: true, about: 'the name a layer of it gets when a file gives none' },
  letter: { value: true, required: true, about: 'the first letter of its ids' },
  box: { value: true, required: true, about: 'true: placed by a box (x, y, w, h or a text layout), so every box-layer feature works on it' },
  // data (app.js serialize / cleanDesign, app-design.js duplicateLayer)
  read: { required: true, about: '(l, { num, txt }) → its own fields from a file, every value checked, or null (not a layer)' },
  write: { required: true, about: '(l) → its own fields for a file, in a fixed order (undo compares the text)' },
  copy: { fallback: () => ({}), about: '(l) → the fields a copy must not share with the original' },
  // painting (app-design.js paintLayer, paintWarped; app-layers.js; app-fx.js)
  paint: { required: true, about: '(l, c, o) → paint it on c in units, upright; true while it moves. o: { forExport, k: device px per unit, noLayerFx, sh, shadowOn, shadowOff }' },
  texture: { fallback: () => undefined, about: '(l, k, forExport) → its box as a picture for a warp: { tex, moving }, null: not ready; undefined: paintWarped paints it upright itself' },
  thumb: { fallback: () => 'ok', about: '(l, g, k, d) → paint it upright in the Layers row (g in units, k px per unit, d px ratio); returns what the row keeps as its thumbnail\'s state' },
  fxKey: { fallback: () => [], about: '(l) → what its picture depends on besides its JSON (late pictures, fonts), for kept style results' },
  pad: { fallback: () => 0, about: '(l, bb) → units its own painting reaches past its bounds bb' },
  // what the interface says and offers (app-layers.js, app-status.js, app-design.js, app-colours.js, app-bucket.js, app-raster.js)
  title: { fallback: l => kindHook(l, 'noun'), about: '(l) → its tooltip in Layers' },
  count: { value: true, required: true, about: 'the word the status bar counts it by' },
  status: { fallback: l => l.name, about: '(l) → what the status bar says when it is selected' },
  menu: { fallback: () => [], about: '(l, sub) → its own rows in the right-click menu' },
  fill: { value: true, fallback: false, about: 'true: l.color paints it (Colours window, Paint bucket)' },
  rasterName: { fallback: l => kindHook(l, 'noun'), about: '(l) → what Rasterize calls it' },
  // its size and its outline
  grow: { fallback: (l, k, s) => { if (s.w != null) l.w = s.w * k; if (s.h != null) l.h = s.h * k; }, about: '(l, k, s) → k times the size it had in s = { w, h, size, bw, bh, units }' },
  svgPath: { fallback: () => null, about: '(l) → { d (a getter: made when read), rule } when it can be one SVG path as it is, else null' },
  // its shape, for what works on shapes: Growth, Material, masks of it (app-growth.js, app-design.js)
  shapeKey: { about: '(l) → a string that changes when its shape does. A kind with one can be grown and shaded' },
  shapeFill: { about: '(l, g) → fill its shape on g (units, the fill style set)' },
  shapeBox: { fallback: l => (l.w ? [0, 0, l.w, l.h] : null), about: '(l) → [x0, y0, x1, y1] of its own shape, before its turn and warp, or null' },
};
function defineKind(id, hooks) {
  const k = KINDS[id] || (KINDS[id] = { id });
  for (const h of Object.keys(hooks)) {
    if (!KIND_HOOKS[h]) throw new Error(`defineKind('${id}'): unknown hook "${h}" (add it to KIND_HOOKS, app-kinds.js)`);
    k[h] = hooks[h];
  }
  return k;
}
const kindId = l => (l.kind === 'ink' && l.adjust ? 'adjust' : l.kind);
function kindOf(l) {
  const k = KINDS[kindId(l)];
  if (!k) throw new Error(`No layer kind "${l.kind}" in KINDS (app-kinds.js)`);
  return k;
}
const kindHas = (l, name) => kindOf(l)[name] !== undefined;
// a value hook's value, or a function hook called with the layer first
function kindHook(l, name, ...args) {
  const spec = KIND_HOOKS[name];
  if (!spec) throw new Error(`kindHook: unknown hook "${name}"`);
  const k = kindOf(l), h = k[name] === undefined ? spec.fallback : k[name];
  if (h === undefined) { if (!spec.required) return undefined; throw new Error(`Layer kind "${k.id}" has no "${name}" hook (${spec.about}; app-kinds.js)`); }
  return spec.value ? h : h(l, ...args);
}
function kindsMissing() {
  const out = [];
  for (const id of Object.keys(KINDS)) for (const [h, spec] of Object.entries(KIND_HOOKS)) if (spec.required && (spec.value ? KINDS[id][h] === undefined : typeof KINDS[id][h] !== 'function')) out.push(id + '.' + h);
  return out;
}
// run at boot (app-boot.js): a half-made kind is caught before anything falls through
function kindsCheck() {
  const miss = kindsMissing();
  if (miss.length) { console.error('Typegen layer kinds miss hooks:', miss.join(', ')); throw new Error('Layer kinds miss hooks: ' + miss.join(', ')); }
}
// a drawing that can be drawn on (not an adjustment layer)
const isInk = l => !!l && l.kind === 'ink' && !l.adjust;

/* ---------------- the look registry ---------------- */
// LOOKS[key] = { clean(v, l, n) → the value checked, or undefined (n: number in a range, else a default; l: the layer as it
// was in the file, for keys that replace older ones), raster: 'keep' (Rasterize leaves it a live setting of the picture) |
// 'live' (that too, unless Layer Style is rasterized as well) | 'bake' (into the pixels, the default), plain: whether a
// layer carrying it may still be merged as a plain drawing (a value, or v => bool; default false) }
// The order of the calls is the order they are checked and saved in.
const LOOKS = Object.create(null), LOOK_KEYS = [];
const LOOK_SPEC = ['clean', 'raster', 'plain'];
function defineLook(key, spec) {
  for (const k of Object.keys(spec)) if (!LOOK_SPEC.includes(k)) throw new Error(`defineLook('${key}'): unknown "${k}" (${LOOK_SPEC.join(', ')}; app-kinds.js)`);
  if (spec.raster && !['keep', 'live', 'bake'].includes(spec.raster)) throw new Error(`defineLook('${key}'): raster is keep, live or bake`);
  if (!LOOKS[key]) LOOK_KEYS.push(key);
  LOOKS[key] = { raster: 'bake', plain: false, ...spec };
}
const lookNum = (v, lo, hi, d) => (Number.isFinite(+v) ? clamp(+v, lo, hi) : d);
// a layer's looks read from a file onto out: unknown keys dropped, every value checked
function cleanLook(l, out) {
  for (const k of LOOK_KEYS) { const f = LOOKS[k].clean, v = f ? f(l[k], l, lookNum) : undefined; if (v !== undefined) out[k] = v; }
}
// the looks Rasterize treats so; with several: those of any
const lookKeys = (...how) => LOOK_KEYS.filter(k => how.includes(LOOKS[k].raster));
// nothing on l that a plain drawing could not hold
const lookPlain = l => LOOK_KEYS.every(k => l[k] === undefined || l[k] === null || l[k] === false || (typeof LOOKS[k].plain === 'function' ? LOOKS[k].plain(l[k], l) : LOOKS[k].plain));
// the looks of l that a copy must not share: changing one never changes the other
function lookCopy(l, to) { for (const k of LOOK_KEYS) if (l[k] && typeof l[k] === 'object') to[k] = JSON.parse(JSON.stringify(l[k])); }

/* ----- a kind this version does not know (a project from a newer one) ----- */
// its JSON waits in l.raw and is saved back as it came, with the name, place in the stack, visibility and lock it has now;
// empty ink, so code that asks any layer for its drawing finds none. Nothing is drawn.
defineKind('unknown', { noun: 'Unknown layer', base: 'Layer', letter: 'U', box: false,
  read: l => ({ raw: l, cells: new Set(), strokes: [], paths: [] }),
  write: l => { const { id, kind, name, visible, locked, opacity, group, gHid, board, ...own } = l.raw; return own; },
  copy: l => ({ raw: JSON.parse(JSON.stringify(l.raw)), cells: new Set(), strokes: [], paths: [] }) });
// the kind a layer in a file is read as. No kind, or none by that name in the days before kinds: a drawing
const kindIn = l => (typeof l.kind !== 'string' || !l.kind ? 'ink' : KINDS[l.kind] && l.kind !== 'adjust' && l.kind !== 'unknown' ? l.kind : 'unknown');

/* ----- a layer read from a file, and as it is saved ----- */
function layerIn(l, num, txt) {
  const kind = kindIn(l), own = KINDS[kind].read(l, { num, txt });
  if (!own) return null;
  const k = KINDS[kind], out = { kind, ...own, id: typeof l.id === 'string' && /^[\w-]{1,40}$/.test(l.id) ? l.id : layerId(k.letter),
    name: txt(l.name, own.media ? own.media.name : k.base), visible: l.visible !== false, locked: !!l.locked, opacity: clamp(num(l.opacity, 1), 0, 1) };
  if (kind !== 'unknown') cleanLook(l, out);
  if (kind === 'ink' && l.adjust) { const a = TGAdjust.clean(l.adjust); if (a) out.adjust = a; }      // an adjustment layer (app-adjust.js)
  return out;
}
function layerOut(l) {
  const o = { id: l.id, kind: l.kind === 'unknown' ? l.raw.kind : l.kind, name: l.name, visible: l.visible, locked: l.locked, opacity: l.opacity, ...kindHook(l, 'write') };
  if (l.kind === 'unknown') { for (const k of ['group', 'gHid', 'board']) if (l[k] !== undefined) o[k] = l[k]; return o; }
  for (const k of LOOK_KEYS) if (l[k] !== undefined) o[k] = l[k];
  if (l.board) o.board = l.board;       // (the artboard it is on)
  return o;
}
