/* Typegen app: Rasterize, as Photoshop's Layer › Rasterize, for everything in design mode (and a glyph, the lettering word
   or the 3D scene into it).
   Layer (named for its kind: Type, Shape, Drawing, 3D frame, Video…): the layer becomes a picture where it stands; its Layer
   Style, layer mask, opacity, blend and clipping stay live, as Photoshop keeps them. A layer with modifiers (Effects stack)
   takes everything with it, they work in order on what is above them. Layer Style: styles and modifiers become pixels too
   (the layer mask stays). All Layers, and Group / Layers / Artboard to one picture. An adjustment layer: it and what it
   changes, as one picture. Strokes selected in a drawing: those strokes as a picture of their own.
   The Eraser and the Crop tool pressed on a layer that is not pixels ask to rasterize it first (rasterPress).
   One undo step each. What a layer looks like comes from layersPicture (app-groups.js).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js raster */
'use strict';

/* ---------------- what can be rasterized, and what it is called ---------------- */
const rasterStack = l => !!(l.fx && l.fx.stack && l.fx.stack.length);
const rasterStyled = l => !!(fxOn(l) || (l.adj && !l.adj.off) || rasterStack(l) || (l.fill != null && l.fill < 1));
// pixels already, and nothing but Layer Style and a layer mask on them
const rasterPlain = l => l.kind === 'media' && l.media.type === 'image' && !l.mask && !l.relight && !l.behind && !l.plane && !tfOn(l) && !warpOf(l) && !meshOf(l) && !(l.material && l.material.type !== 'none') && !l.growth;
const rasterOk = l => !!l && !l.adjust && l.kind !== 'unknown' && !(l.kind === 'ink' && isEmpty(l)) && !rasterPlain(l);
const rasterStyleOk = l => !!l && !l.adjust && l.kind !== 'unknown' && !(l.kind === 'ink' && isEmpty(l)) && rasterStyled(l);
const rasterName = l => kindHook(l, 'rasterName');

/* ---------------- one layer's picture ---------------- */
// what stays a live setting of the picture. all: styles and modifiers go into the pixels
// (which looks: the table, app-kinds.js; the artboard goes with them)
const rasterKeeps = all => ['board', ...lookKeys('keep', ...(all ? [] : ['live']))];
function rasterPic(l, all) {
  const off = rasterKeeps(all).filter(k => !['board', 'clip', 'group'].includes(k)), was = {}, o0 = l.opacity, v0 = l.visible, gs = groupChain(l).filter(g => !g.visible), had = off.filter(k => k in l);
  for (const k of had) { was[k] = l[k]; delete l[k]; }
  l.opacity = 1; l.visible = true;
  for (const g of gs) g.visible = true;
  try { return layersPicture([l.id], { flat: true, uncut: true }); }
  finally { Object.assign(l, was); l.opacity = o0; l.visible = v0; for (const g of gs) g.visible = false; }
}
let rasterBusy = false;
// the layers made pictures, in place, one undo step. opts: style (Layer Style too), step: false = no undo step of its own.
// -> the new picture layers, or null
async function rasterizeLayers(ls, opts = {}) {
  if (rasterBusy) return null;
  ls = ls.filter(l => l && !l.adjust);
  if (typeof textEd !== 'undefined' && textEd && ls.includes(textEd.l)) commitText();
  if (ls.some(l => l.locked)) toast('Locked layers stay as they are');
  const todo = ls.filter(l => !l.locked && (opts.style ? rasterStyleOk(l) || rasterOk(l) : rasterOk(l)));
  if (!todo.length) { if (!ls.some(l => l.locked)) toast('Nothing to rasterize: those are pixels already, or empty'); return null; }
  rasterBusy = true;
  if (todo.length > 3) toast(`Rasterizing ${todo.length} layers…`, 20000);
  try {
    const got = [];
    for (const l of todo) {
      const all = !!opts.style || rasterStack(l), pic = rasterPic(l, all);
      if (!pic) continue;
      const put = await pictureLayer(pic, l.name || rasterName(l));
      Object.assign(put, { visible: l.visible, opacity: l.opacity });
      for (const k of rasterKeeps(all)) if (l[k] !== undefined && k !== 'userMask') put[k] = l[k] && typeof l[k] === 'object' ? JSON.parse(JSON.stringify(l[k])) : l[k];
      got.push([l, put]);
    }
    if (!got.length) { toast('Nothing to rasterize: it shows nothing'); return null; }
    if (!got.every(([l]) => font.design.layers.includes(l))) return null;      // (undone, or another project, meanwhile)
    if (opts.step !== false) checkpoint();
    const d = font.design, cur = currentLayer(), many = msIds(), to = new Map(got.map(([l, p]) => [l.id, p.id]));
    for (const [l, put] of got) {
      lmCarry(l, put);                  // (its layer mask, in the picture's frame: app-layermask.js)
      d.layers[d.layers.indexOf(l)] = put;
    }
    for (const x of d.layers) for (const k of ['plane', 'behind']) if (x[k] && to.has(x[k].layer)) x[k].layer = to.get(x[k].layer);      // (laid on it, or behind it: on the picture now)
    rasterDone(cur, many, to);
    toast(got.length === 1 ? `“${got[0][1].name}” is a picture now` : `${got.length} layers are pictures now`);
    return got.map(g => g[1]);
  } catch (e) { toast('Could not rasterize it: ' + (e && e.message || e)); return null; } finally { rasterBusy = false; }
}
// a canvas keeps a drawing layer to draw on, and the selection follows
function rasterDone(cur, many, to) {
  const d = font.design;
  if (!d.layers.some(l => isInk(l))) {
    const below = layerById(to.get(d.active)) || d.layers[d.layers.length - 1];
    d.layers.splice(d.layers.indexOf(below) + 1, 0, { ...newInkLayer(layerName('ink')), ...(below.board ? { board: below.board } : {}), ...(below.group ? { group: below.group } : {}) });
  }
  if (!layerById(d.active) || layerById(d.active).kind !== 'ink') d.active = d.layers.filter(l => isInk(l)).pop().id;
  if (designSel && !layerById(designSel)) designSel = null;
  groupsTogether();
  const id = x => to.get(x) || x;
  if (many.length > 1) { if (many.some(x => isBox(layerById(id(x)) || {}))) moveToolFor(); msSet(many.map(id)); }
  else if (cur && to.has(cur.id)) { if (tool !== 'crop' && !RT_TOOLS[tool] && tool !== 'bucket') moveToolFor(); selectLayer(id(cur.id)); }
  renderLayers(); draw(); scheduleSave();
}

/* ---------------- the commands ---------------- */
const rasterSel = style => rasterizeLayers(selLayers(), { style });
function rasterAll() {
  const ls = font.design.layers.filter(l => !l.locked && rasterOk(l));
  return ls.length ? rasterizeLayers(ls) : toast('Every layer is pixels already');
}
// several layers (a group, the selection, an artboard) as one picture
function rasterOne(ls, name) {
  ls = ls.filter(l => l.visible);
  return ls.length ? mergeLayers(ls, name, true) : toast('Nothing visible to rasterize');
}
const rasterBoard = b => { adoptLayers(); return rasterOne(font.design.layers.filter(l => l.board === b.id), b.name); };
// an adjustment layer with what it changes: its clip group, its group, or everything seen below it on the same artboard
function rasterAdjust(l) {
  const all = font.design.layers, i = all.indexOf(l);
  let ls;
  if (l.clip) { let j = i - 1; while (j > 0 && all[j].clip) j--; ls = all.slice(Math.max(0, j), i + 1); }
  else {
    const g = groupChain(l).filter(x => x.blend)[0];      // (the nearest group that is not Pass Through: it stops there)
    ls = all.slice(0, i + 1).filter(x => x.board === l.board && (!g || groupChain(x).includes(g)));
    for (let k = i + 1; k < all.length && all[k].clip; k++) ls.push(all[k]);
  }
  return rasterOne(ls, l.name);
}
// the strokes selected in a drawing: a picture of their own, right above
async function rasterStrokes() {
  const q = strokeSelNow();
  if (!q || q.l.locked) return null;
  if (!strokeSeparate()) return null;
  return rasterizeLayers([designInk()], { step: false });
}
// why a layer has nothing to rasterize
const rasterWhy = (ls, style) => (ls.every(l => l.locked) ? (ls.length > 1 ? 'The layers are locked' : `“${ls[0].name}” is locked`) : style ? 'There is no Layer Style on it' : ls.every(l => l.kind === 'ink' && isEmpty(l)) ? 'There is nothing drawn yet' : 'It is a picture already');
// the Rasterize rows: Photoshop's submenu. on: the layer they are for (one pressed that is not the selected one: it is taken in
// hand when a row is picked, not when the menu is only looked at)
function rasterMenu(on = null) {
  if (on && on !== currentLayer() && !on.adjust) return [
    { label: rasterName(on), disabled: on.locked || !rasterOk(on), why: rasterWhy([on]), run: () => { selectLayer(on.id); rasterSel(false); } },
    { label: 'Layer Style', disabled: on.locked || !rasterStyleOk(on), why: rasterWhy([on], true), run: () => { selectLayer(on.id); rasterSel(true); } },
    'sep',
    boardOf(on) && { label: `Artboard “${boardOf(on).name}” to one picture`, run: () => rasterBoard(boardOf(on)) },
    { label: 'All layers', run: rasterAll },
  ].filter(Boolean);
  const g = currentGroup(), ls = selLayers(), l = currentLayer(), many = ls.length > 1 || !!g, free = ls.filter(x => !x.locked), b = boardOf(l) || (typeof selBoard === 'function' && selBoard());
  if (!many && l.adjust) return [{ label: 'Adjustment and what it changes', run: () => rasterAdjust(l) }, { label: 'All layers', run: rasterAll }];
  return [
    { label: many ? (g ? 'Layers of the group' : `${ls.length} layers`) : rasterName(l), disabled: !free.some(rasterOk), why: rasterWhy(ls), run: () => rasterSel(false) },
    { label: 'Layer Style', disabled: !free.some(rasterStyleOk), why: rasterWhy(ls, true), run: () => rasterSel(true) },
    many && { label: g ? 'Group to one picture' : 'To one picture', run: () => rasterOne(ls, g ? g.name : undefined) },
    !many && typeof strokeSelCount === 'function' && strokeSelCount() > 0 && { label: strokeSelCount() === 1 ? 'Stroke' : `${strokeSelCount()} strokes`, run: rasterStrokes },
    'sep',
    b && { label: `Artboard “${b.name}” to one picture`, run: () => rasterBoard(b) },
    { label: 'All layers', disabled: !font.design.layers.some(x => !x.locked && rasterOk(x)), why: 'Every layer is a picture already, empty or locked', run: rasterAll },
  ].filter(Boolean);
}
const rasterRow = () => ({ label: 'Rasterize', more: true, run: Object.assign(() => { const x = cmdAt[0], y = cmdAt[1]; setTimeout(() => openPop(rasterMenu(), x, y, false, 'rasterSub'), 0); }, { items: rasterMenu() }) });

/* ---------------- tools that need pixels ask first ---------------- */
let rasterAsking = false;
async function rasterAsk(l, what) {
  if (rasterAsking) return null;
  rasterAsking = true;
  try {
    const ok = await askDialog({ text: `${what} needs “${l.name || rasterName(l)}” as pixels. Rasterize it? Undo brings it back.`, yes: 'Rasterize', no: 'Cancel', focus: 'yes', primary: 'yes' });
    if (!ok || !font.design.layers.includes(l)) return null;
    const r = await rasterizeLayers([l]);
    return r && r[0];
  } finally { rasterAsking = false; }
}
const rasterNeeds = l => !!l && !l.locked && (isBox(l) && l.kind !== 'media' || (l.kind === 'media' && MEDIA.get(l.media.id)?.type !== 'image'));
// the Eraser or the Crop tool pressed on text, a shape, a 3D frame, a video… true: the press is taken by the question.
// (the Eraser on a drawing or a picture under it, when the layer above is not the selected one: as before)
function rasterPress(e) {
  if (!designing() || (!RT_TOOLS[tool] && tool !== 'crop') || e.target !== cv || e.button !== 0 || spaceDown || zoomKey || RT) return false;
  if ((typeof ERASE !== 'undefined' && ERASE) || (typeof SEL !== 'undefined' && SEL) || (typeof LM !== 'undefined' && LM)) return false;
  const p = gpos(e), stack = pickStack(p), top = stack[0];
  if (!rasterNeeds(top) || !pickHits(top, p)) return false;
  if (tool !== 'eraser' ? stack.some(x => rtToolPic(x)) : top !== selMedia() && stack.some(x => !x.locked && (x.kind === 'ink' || rtToolPic(x)))) return false;
  rasterAsk(top, RT_NAMES[RT_TOOLS[tool] || 'crop']).then(nl => { if (!nl) return; selectLayer(nl.id); if (tool === 'crop') cropToolStart(nl); });
  return true;
}

/* ---------------- a glyph, the word or the 3D scene as a picture in the design ---------------- */
async function rasterToDesign() {
  const was = font.mode;
  let blob, name;
  if (was === 'font') {
    const g = G();
    if (isEmpty(g)) return toast('Draw the glyph first');
    const t = { ...newInkLayer('Glyph ' + String.fromCodePoint(curCp)), adv: g.adv, cells: new Set(g.cells), strokes: JSON.parse(JSON.stringify(g.strokes)), paths: JSON.parse(JSON.stringify(g.paths)) };
    setMode('design');
    checkpoint();
    insertLayer(t); placeInSight([t]); selectLayer(t.id);
    return rasterizeLayers([t], { step: false });
  }
  try {
    if (was === 'lettering') { const c = letteringPNG(2); if (!c) return toast('Draw something first'); blob = await new Promise(r => c.toBlob(r, 'image/png')); name = (font.piece.text || '').trim().slice(0, 40) || 'Lettering'; }
    else { blob = await modeHook('picture', 2); name = '3D scene'; }
  } catch (e) { return toast(String(e && e.message || e)); }
  if (!blob) return;
  const img = await createImageBitmap(blob), c = rtCanvas(img.width, img.height);
  c.getContext('2d').drawImage(img, 0, 0);
  if (!designing()) setMode('design');
  const w = img.width / (Z100 * 2), h = img.height / (Z100 * 2), at = viewMid();
  const put = await pictureLayer({ canvas: c, x: at[0] - w / 2, y: at[1] - h / 2, w, h }, name);
  checkpoint();
  insertLayer(put); placeInSight([put]); moveToolFor(); selectLayer(put.id);
  renderLayers(); draw(); scheduleSave();
  toast(`“${name}” is a picture in the design`);
  return put;
}
