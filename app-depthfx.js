// Typegen app: what the Layer Style window's Depth Map does to layers (spec docs/superpowers/specs/2026-11-23-layer-style-depth-design.md).
// Shares one scope with the other app files (classic scripts, loaded after app-vision.js and before app-fx.js).
//   Plane Projection: a text or picture layer laid on a flat surface of a photo stays attached to it (l.plane).

/* ---------------- plane projection ---------------- */
// l.plane = { layer: the photo's id, plane: { a, b, c } (its depth plane, in the photo's own 0..1 frame), occlude: hide where
// the photo is nearer }, d0: the plane's depth (disparity) where it was put }. The layer's box centre is its place on the
// surface: every time it draws, its four corners (l.warp) are worked out from the plane there. Its size on the surface is
// its box's size where it was put (d0), so typing and resizing grow it and moving it further away makes it smaller, the
// way a real sign on that wall would look. A turn or slant of its own (or a Distort / Perspective / Warp) detaches it, keeping the corners it has.
const planePic = l => {
  const id = l && l.plane && l.plane.layer;
  return (id && font.design.layers.find(x => x.id === id && x.kind === 'media')) || null;
};
function planeDetach(l) { if (l) delete l.plane; }
// -> true when it set l.warp
function planeSync(l) {
  if (!l.plane) return false;
  if (l.rot || l.skx || l.sky || l.mesh) { planeDetach(l); return false; }      // (turned or warped by hand: no longer on the surface)
  const pic = planePic(l);
  if (!pic) { if (!font.design.layers.some(x => x.id === l.plane.layer)) planeDetach(l); return false; }      // (the photo is gone)
  if (!pic.visible || !pic.w || !pic.h) return false;
  const b = boxOf(l);
  if (!b || !(b.w > 0) || !(b.h > 0)) return false;
  const c = picPoint(pic, b.x + b.w / 2, b.y + b.h / 2, true);
  if (!c) return false;
  const d = TGVisionMath.planeDepthAt(l.plane.plane, c.u, c.v);
  if (!(d > 1e-6)) return false;                                 // (at or past the surface's horizon: left as it was)
  if (!(l.plane.d0 > 1e-6)) l.plane.d0 = d;
  const k = d / l.plane.d0;                                      // (further away: smaller)
  const q = TGVisionMath.planeQuad(l.plane.plane, c.u, c.v, k * b.w / pic.w, k * b.h / pic.w, 1, pic.h / pic.w);
  if (!q) return false;
  const Q = q.map(([qu, qv]) => picToDesign(pic, qu, qv));
  const base = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
  const w = Q.flatMap((p, i) => [p[0] - base[i][0], p[1] - base[i][1]]);
  if (!w.every(Number.isFinite)) return false;
  l.warp = w;
  return true;
}

/* ---------------- behind subject ---------------- */
// l.behind = { layer: the photo's id, near, far, feather (0..1 of its depth: 1 = nearest), on }: the layer is left out wherever
// the photo below is within that depth band, so text goes behind a person or a thing in front. Cut from the layer's own
// paint, before its Layer Style, so a shadow or glow follows only the letters still seen. No copy of the photo is made.
const BEHIND_DEF = { near: 1, far: 0.5, feather: 0.05 };
// the photo it hides behind: its own, else the nearest visible picture below it
function behindPic(l) {
  const ls = font.design.layers, id = l && l.behind && l.behind.layer;
  if (id) return ls.find(x => x.id === id && x.kind === 'media') || null;
  for (let i = ls.indexOf(l) - 1; i >= 0; i--) if (ls[i].kind === 'media' && ls[i].visible) return ls[i];
  return null;
}
// switch it on (or make it) on the nearest picture below; -> l.behind, or null with no picture below
function behindAdd(l) {
  if (l.behind && !behindPic(l)) { const below = fxPicBelow(l); if (below) l.behind.layer = below.id; }      // (its photo is gone: the one below now)
  if (l.behind) { l.behind.on = true; return l.behind; }
  const pic = behindPic(l);
  if (!pic) return null;
  l.behind = { layer: pic.id, ...BEHIND_DEF, on: true };
  return l.behind;
}
// the band as a mask in the photo's own frame (255 = left out), kept per photo and band
const behindKept = new Map();            // pic id + band -> { f, canvas }
function behindMask(pic, bh) {
  const f = depthReady(pic) ? depthFull(pic.media.id) : (depthOf(pic.media.id).then(m => { if (m) draw(); }), null);
  if (!f) return null;
  const band = { near: bh.near, far: bh.far, feather: bh.feather }, key = pic.id + ':' + JSON.stringify(band), kept = behindKept.get(key);
  if (kept && kept.f === f) return kept.canvas;
  if (behindKept.size >= 8) behindKept.delete(behindKept.keys().next().value);
  const k = Math.min(1, MASK_MAX / Math.max(f.w, f.h)), d = k < 1 ? TGDepth.resize(f, Math.max(1, Math.round(f.w * k)), Math.max(1, Math.round(f.h * k))) : f;
  const a = TGDepth.mask(d, band), c = document.createElement('canvas'); c.width = d.w; c.height = d.h;
  const g = c.getContext('2d'), im = g.createImageData(d.w, d.h);
  for (let i = 0; i < a.length; i++) im.data[i * 4 + 3] = a[i];
  g.putImageData(im, 0, 0);
  behindKept.set(key, { f, canvas: c });
  return c;
}
// leave out of g (in design units) a mask drawn over the picture's own frame (its turn, slant and flips)
function picMaskCut(g, pic, mask) {
  g.save();
  if (tfOn(pic)) { const [cx, cy] = tfCentre(pic), m = tfMat(pic); g.translate(cx, cy); g.transform(m[0], m[1], m[2], m[3], 0, 0); g.translate(-cx, -cy); }
  g.translate(pic.x + pic.w / 2, pic.y + pic.h / 2);
  g.scale(pic.flipX ? -1 : 1, pic.flipY ? -1 : 1);
  g.globalCompositeOperation = 'destination-out';
  g.imageSmoothingEnabled = true;
  g.drawImage(mask, -pic.w / 2, -pic.h / 2, pic.w, pic.h);
  g.restore();
}
// paint l through its band: paint() draws it plain onto a scratch canvas with c's transform, the band is cut, the rest goes on c.
// -> what paint() returned, or undefined when nothing is cut (the caller then paints as usual)
let behindBusy = null;
let behindScratch = document.createElement('canvas'), behindSmall = document.createElement('canvas');      // (let: app-smart.js)
function behindPaint(c, l, paint, forExport) {
  const bh = l.behind;
  if (!bh || !bh.on || behindBusy === l) return undefined;
  const pic = behindPic(l);
  if (!pic || !pic.visible || pic === l) return undefined;
  const mask = behindMask(pic, bh);
  if (!mask) return undefined;
  const W = c.canvas.width, H = c.canvas.height, sc = forExport ? document.createElement('canvas') : W * H <= 4096 ? behindSmall : behindScratch;
  if (sc.width !== W || sc.height !== H) { sc.width = W; sc.height = H; }
  const g = sc.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  g.setTransform(c.getTransform());
  behindBusy = l;
  let r;
  try { r = paint(g); } finally { behindBusy = null; }
  picMaskCut(g, pic, mask);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(sc, 0, 0); c.restore();
  return r === undefined ? false : r;
}

/* ---------------- the Layer Style window: Depth Map and Picture ---------------- */
// Called by fxRender (app-fx.js) with its cat(id, name, open, shown) and row(label, o) helpers. Depth Map shows for a photo and
// for any layer with a picture below it; its NAME opens the main settings (Nearest / Farthest / Soft edge: on a photo its own
// depth band, on anything else its Behind Subject band), its caret folds it. Picture shows for photos.
const fxPicBelow = l => { const ls = font.design.layers; for (let i = ls.indexOf(l) - 1; i >= 0; i--) if (ls[i].kind === 'media') return ls[i]; return null; };
// the photo whose depth the Depth Map pane works with
const fxDepthSrc = l => (depthIsPic(l) ? l : behindPic(l) || fxPicBelow(l));
const dfBtn = (label, run, title) => { const b = fxEl('button', { type: 'button', className: 'fxdlg-act', textContent: label, title: title || label }); b.onclick = run; return b; };
const dfCheck = (label, get, set, title) => {
  const c = fxEl('input', { type: 'checkbox', checked: !!get(), title: title || label });
  c.onchange = () => { fxTouch(); set(c.checked); fxRender(); draw(); };
  return pRow('', title || label, fxEl('label', { className: 'fxdlg-chk' }, c, ' ' + label));
};
const dfNote = text => fxEl('p', { className: 'fxdlg-note', textContent: text });
// Light from Picture has nothing to set: its pane says what it does here, or what it still needs
const fxLightNote = l => dfNote(!fxPicBelow(l) ? 'No picture is below this layer: its light has nowhere to come from.'
  : !pictureLightBelow(l) ? `“${fxPicBelow(l).name}” below has no light yet: select it and turn on Relight (Layer Style › Depth Map).`
    : 'This layer’s material and drop shadow take the light of the picture below.' + ((l.material && l.material.type && l.material.type !== 'none') || layerShadow(l).on ? '' : ' It has neither yet: add one here.'));
function fxDepthRows(cat, row, sh, l) {
  const isPic = depthIsPic(l);
  if (!isPic && !fxPicBelow(l)) return;
  const dp = (key, kind = 'dpane') => () => { fxWin.shown = { kind, key }; fxTouch(); fxRender(); draw(); };
  cat('depthmap', 'Depth Map', dp(null, 'depth'), sh.kind === 'depth');
  // one switch for all of them on this layer: off keeps every setting but draws none (Relight, Plane Projection, Behind
  // Subject, Light from Picture, hiding behind nearer things); on brings them back as they were
  const allOn = !l.depthOff;
  row('Depth effects', { word: 'depthoff', check: allOn, on: false, shown: false, show: () => { fxTouch(); if (l.depthOff) delete l.depthOff; else l.depthOff = true; fxRender(); draw(); },
    toggle: v => { if (v) delete l.depthOff; else l.depthOff = true; } }).title = allOn ? 'Depth effects are on for this layer: untick to turn them all off (their settings are kept)' : 'Depth effects are off for this layer: tick to turn them back on';
  if (l.depthOff) return;      // (off: their rows wait until it is on again)
  const above = !isPic || !!fxPicBelow(l);           // (a text, a drawing, or a picture with a photo below it)
  if (isPic) {
    const on = !!(l.relight && l.relight.on);
    row('Relight', { word: 'relight', check: on, on, shown: sh.kind === 'dpane' && sh.key === 'relight', show: dp('relight'),
      toggle: v => { if (!l.relight) l.relight = { ...RELIGHT_DEF, on: v }; else l.relight.on = v; fxWin.shown = { kind: 'dpane', key: 'relight' }; } });
    row('3D Model', { word: 'dmesh', shown: sh.kind === 'dpane' && sh.key === 'dmesh', show: dp('dmesh') });      // (app-depthmesh.js)
  }
  if (isPic && !above) {
    row('Plane Projection', { word: 'plane', shown: sh.kind === 'dpane' && sh.key === 'plane', show: dp('plane') });
    return;
  }
  row('Plane Projection', { word: 'plane', check: !!l.plane, on: !!l.plane, shown: sh.kind === 'dpane' && sh.key === 'plane', show: dp('plane'),
    toggle: v => { if (!v) planeDetach(l); fxWin.shown = { kind: 'dpane', key: 'plane' }; } });
  const bon = !!(l.behind && l.behind.on);
  const bshow = isPic ? { kind: 'dpane', key: 'behind' } : { kind: 'depth' };      // (a picture's own band is the header's: its Behind Subject has a pane of its own)
  row('Behind Subject', { word: 'behind', check: bon, on: bon, shown: isPic && sh.kind === 'dpane' && sh.key === 'behind', show: () => { fxWin.shown = bshow; fxTouch(); fxRender(); draw(); },
    toggle: v => { if (v) behindAdd(l); else if (l.behind) l.behind.on = false; fxWin.shown = bshow; } });
  const it = PROC_ITEMS.find(x => x.key === 'lightFrom');
  if (it && (!it.only || it.only(l))) {
    const lon = it.has(l) && it.on(l);
    row('Light from Picture', { word: 'lightFrom', check: lon, on: lon, shown: sh.kind === 'item' && sh.key === 'lightFrom',
      toggle: v => { if (!it.has(l)) it.add(l); else it.set(l, v); fxWin.scope = 'layer'; fxWin.shown = { kind: 'item', key: 'lightFrom' }; },
      show: () => { if (!it.has(l)) it.add(l); fxWin.scope = 'layer'; fxWin.shown = { kind: 'item', key: 'lightFrom' }; fxTouch(); fxRender(); draw(); } });
  }
}
// the Picture category: the photo's own tools (what is not depth): every PIC_ROWS row (select object, remove background, erase, retouch, detect again), its mask
function fxPicRows(cat, row, sh, l) {
  if (!depthIsPic(l)) return;
  cat('picture', 'Picture', () => { fxWin.shown = { kind: 'picture' }; fxTouch(); fxRender(); draw(); }, sh.kind === 'picture');
  for (const { row: mkRow } of PIC_ROWS) {
    const it = mkRow(l, 0, 0);
    if (!it) continue;
    // (each is its own undo step: the window closes, keeping what it changed, and the tool runs as from the old menu)
    const r = row(it.label.replace(/…$/, ''), { word: 'pic', show: () => fxPicRun(it, r) });
    r.title = it.hint || it.label;
  }
  if (l.mask && l.mask.parts.length) row('Mask', { word: 'mask', check: true, on: true, shown: sh.kind === 'dpane' && sh.key === 'mask', show: () => { fxWin.shown = { kind: 'dpane', key: 'mask' }; fxRender(); },
    toggle: () => { delete l.mask; fxWin.shown = { kind: 'blend' }; } });
}
const fxPicRun = (it, from) => { const b = from.getBoundingClientRect(); fxStepRun(() => it.run(b.right + 4, b.top), false); };
// its own pane, what the Picture button opens: the same tools with what each one does (it opened on Depth Map, with Remove
// background and Select object under the end of the list)
function fxPicPane(pane, l) {
  pane.append(fxEl('h4', { textContent: 'Picture' }));
  for (const { row } of PIC_ROWS) {
    const it = row(l, 0, 0);
    if (!it) continue;
    const b = dfBtn(it.label, () => fxPicRun(it, b), it.label);
    pane.append(b, dfNote(it.hint || ''));
  }
  pane.append(dfNote('Relight, 3D Model and Plane Projection are under Depth Map, on the left.'));
}
// the panes
function fxDepthPane(pane, l, sh) {
  if (sh.kind === 'dpane' && sh.key === 'relight') return fxRelightPane(pane, l);
  if (sh.kind === 'dpane' && sh.key === 'plane') return fxPlanePane(pane, l);
  if (sh.kind === 'dpane' && sh.key === 'dmesh') return fxDmeshPane(pane, l, sh);
  if (sh.kind === 'dpane' && sh.key === 'behind' && !fxPicBelow(l)) { pane.append(dfNote('Put this picture above a photo to hide it behind the photo’s subject.')); return; }
  if (sh.kind === 'dpane' && sh.key === 'mask') return fxMaskPane(pane, l);
  const behindMode = !depthIsPic(l) || (sh.kind === 'dpane' && sh.key === 'behind');      // (a picture above a photo: its own band is the header's, Behind Subject its own pane)
  pane.append(fxEl('h4', { textContent: sh.kind === 'dpane' && sh.key === 'behind' ? 'Behind Subject' : 'Depth Map' }));
  const src = behindMode ? behindPic(l) || fxPicBelow(l) : l;
  if (!src) { pane.append(dfNote('Put a photo below this layer to use its depth.')); return; }
  if (!depthReady(src)) {
    const e = DEPTH.get(src.media.id);
    if (e && e.status === 'busy') {
      pane.append(dfWatch(src.media.id, dfNote(dfFinding(e)), dfFinding), dfBtn('Cancel detection', () => depthCancel(src)));
    } else {
      const tried = fxWin.tried || (fxWin.tried = new Map()), id = src.media.id;      // (media id -> 'on' while a detection asked for here starts, 'done' after)
      const go = inRender => { tried.set(id, 'on'); detectDepth(src).finally(() => { tried.set(id, 'done'); if (fxWin) fxRender(); }); if (!inRender) fxRender(); };
      if (!tried.has(id) && !sh.idle) go(true);    // (asked for, by the category's name: start at once, once; opened by the Picture button: wait for Find depth)
      if (tried.get(id) === 'on') { pane.append(dfWatch(id, dfNote(dfFinding()), dfFinding)); return; }
      pane.append(dfNote(e && e.error ? 'Depth detection failed: ' + e.error : 'Find what is near and far in the photo' + (e && e.stopped ? ' (cancelled)' : '') + '.'),
        dfBtn(e && e.error ? 'Try again' : 'Find depth', go, 'Find what is near and far (the first time downloads a ' + TGVision.MODELS.depth.sizeMB + ' MB model)'));
    }
    return;
  }
  const isPic = !behindMode;
  // the band edited: the photo's own depth part, or this layer's Behind Subject (made on the first move)
  const band = () => (isPic ? l.mask && l.mask.parts.find(p => p.kind === 'depth') : l.behind) || null;
  const make = () => { if (isPic) { if (!band()) maskAddPart(l, { ...DEPTH_PART_DEF }); } else behindAdd(l); fxRev++; return band(); };
  const def = isPic ? DEPTH_PART_DEF : BEHIND_DEF;
  const slider = (title, k, max) => pSlider('', title, 0, max, 1, () => Math.round((band() ? band()[k] : def[k]) * 100), v => { make()[k] = v / 100; fxRev++; }, v => v + '%');
  pane.append(dfNote(isPic ? 'Keep only the part of the photo between these depths (100% is nearest).' : 'Hide this layer where the photo is between these depths, in front of it (100% is nearest).'),
    slider('Nearest', 'near', 100), slider('Farthest', 'far', 100), slider('Soft edge', 'feather', 50));
  if (!isPic) {
    const pics = font.design.layers.slice(0, font.design.layers.indexOf(l)).filter(x => x.kind === 'media').reverse();
    if (pics.length > 1) pane.append(pSelect('', 'Picture', pics.map(p => [p.id, p.name]), () => (behindPic(l) || pics[0]).id, v => { make().layer = v; fxRev++; }));
  }
  if (isPic) fxDepthEndings(pane, l);
  pane.append(dfCheck('Show depth map', () => !!src._depthView, v => { if (v) src._depthView = true; else delete src._depthView; }, 'View only: light is near, dark is far. Never exported'),
    pRow('', 'Detect again', dfBtn('Detect again', () => detectAgain(src).then(() => { if (fxWin) fxRender(); }), 'Work the depth out afresh, e.g. after an erase')),
    dfNote(DEPTH.get(src.media.id)?.source === 'iphone' ? 'Depth: from the iPhone Portrait photo' : 'Depth: worked out from the picture'));
}
// while a photo's depth is being found only its line changes: the window made again four times a second swapped its buttons
// under the pointer, and a press on Cancel or OK was lost. Once that is over (or it starts), the pane is made again
function dfWatch(id, note, text) {
  const sh = fxWin.shown, was = (DEPTH.get(id) || {}).status;
  const tick = () => {
    if (!fxWin || fxWin.shown !== sh || !note.isConnected) return;
    const e = DEPTH.get(id);
    if ((e || {}).status !== was) return fxRender();
    note.textContent = text(e); setTimeout(tick, 250);
  };
  setTimeout(tick, 250);
  return note;
}
const dfFinding = e => 'Finding what is near and far… ' + (e && e.status === 'busy' ? Math.round((e.p || 0) * 100) + '%' : 'starting');
function fxRelightPane(pane, l) {
  pane.append(fxEl('h4', { textContent: 'Relight' }));
  if (!depthReady(l)) {                    // (the light reads the photo's shape from its depth: worked out first, as asked for)
    const id = l.media.id, tried = fxWin.tried || (fxWin.tried = new Map());      // (asked for once: one that failed was started again without end)
    const go = () => { tried.set(id, 'on'); detectDepth(l).finally(() => { tried.set(id, 'done'); if (fxWin) fxRender(); }); };
    if (!tried.has(id) && (DEPTH.get(id) || {}).status !== 'busy') go();
    const e = DEPTH.get(id), first = x => dfFinding(x).replace('far…', 'far first…');
    if ((e && e.status === 'busy') || tried.get(id) === 'on') { pane.append(dfWatch(id, dfNote(first(e)), first)); if (e && e.status === 'busy') pane.append(dfBtn('Cancel detection', () => depthCancel(l))); return; }
    pane.append(dfNote(e && e.error ? 'Depth detection failed: ' + e.error : 'The light needs to know what is near and far in the photo' + (e && e.stopped ? ' (cancelled)' : '') + '.'),
      dfBtn(e && e.error ? 'Try again' : 'Find depth', () => { go(); fxRender(); }));
    return;
  }
  const r = () => l.relight, make = () => { if (!l.relight) l.relight = { ...RELIGHT_DEF, on: false }; return l.relight; };
  const sl = (title, k, min, max, fmt, toV, fromV) => pSlider('', title, min, max, 1, () => toV(r() ? relightOf(l)[k] : RELIGHT_DEF[k]), v => { make()[k] = fromV(v); }, fmt);
  const deg = v => v + '°', rad = v => v * Math.PI / 180, toDeg = v => Math.round(v * 180 / Math.PI), pct = v => v + '%';
  const type = r() ? r().type : 'sun';
  const find = async () => {
    const f = await findLight(l);
    if (!f) return;
    fxTouch(); const rr = make(); rr.found = f; rr.angle = f.angle; rr.height = f.height; fxRender(); draw(); announce('Light found');
  };
  pane.append(...[dfCheck('Light on', () => !!(r() && r().on), v => { make().on = v; }),
    pSelect('', 'Light', [['sun', 'Sun: far away, one direction'], ['point', 'Point light: drag its handle on the canvas']], () => type, v => { make().type = v; fxRender(); }),
    type === 'sun' ? sl('Direction', 'angle', -180, 180, deg, toDeg, rad) : null,
    sl('Height', 'height', 5, 90, deg, toDeg, rad),
    sl('Strength', 'strength', 0, 200, pct, v => Math.round(v * 100), v => v / 100),
    sl('Ambient', 'ambient', 0, 100, pct, v => Math.round(v * 100), v => v / 100),
    sl('Shadows', 'shadows', 0, 100, pct, v => Math.round(v * 100), v => v / 100),
    sl('Shadow softness', 'softness', 0, 100, pct, v => Math.round(v * 100), v => v / 100),
    sl('Relief', 'relief', 25, 600, pct, v => Math.round(v * 100), v => v / 100),
    sl('Detail', 'detail', 0, 100, pct, v => Math.round(v * 100), v => v / 100),
    sl('Remove old light: how much of the photo’s own light is taken out before the new one goes on', 'delight', 0, 100, pct, v => Math.round(v * 100), v => v / 100),
    pRow('', 'Light colour', pColor(() => (r() ? relightOf(l).colour : RELIGHT_DEF.colour), v => { make().colour = v; }, 'Light colour')),
    pRow('', 'Find light from the photo', dfBtn('Find light from the photo', find, 'Work out where the photo’s own light comes from and set the light there'))].filter(Boolean));
}
function fxPlanePane(pane, l) {
  pane.append(fxEl('h4', { textContent: 'Plane Projection' }));
  if (depthIsPic(l) && !fxPicBelow(l)) {
    const t = textAbove(l);
    pane.append(dfNote('Click a wall, a floor or a sign in this photo: ' + (t ? '“' + t.name + '”' : 'a new text') + ' lies on it in perspective and stays on it.'),
      pRow('', 'Click a surface', dfBtn('Click a surface…', () => fxStepRun(() => surfaceStart(l, t)))));
    return;
  }
  if (l.plane) {
    pane.append(dfNote('On a surface of “' + ((planePic(l) || {}).name || 'the photo') + '”: typing, resizing and moving keep it there.'),
      dfCheck('Hide behind nearer things', () => !!l.plane.occlude, v => { l.plane.occlude = v; }, 'Leave it out where the photo is nearer than the surface (a pole, a person in front)'),
      pRow('', 'Click a surface again', dfBtn('Click a surface again…', () => fxStepRun(() => surfaceStart(planePic(l), l)))),
      pRow('', 'Take it off the surface', dfBtn('Take off the surface', () => { fxTouch(); planeDetach(l); fxRender(); draw(); }, 'Keep its corners as a plain distortion')));
  } else {
    pane.append(dfNote('Click a wall, a floor or a sign in the photo below: this layer lies on it in perspective and stays on it.'),
      pRow('', 'Click a surface', dfBtn('Click a surface…', () => fxStepRun(() => surfaceStart(fxPicBelow(l), l)))));
  }
}
function fxMaskPane(pane, l) {
  pane.append(fxEl('h4', { textContent: 'Mask' }));
  const m = l.mask;
  if (!m || !m.parts.length) { pane.append(dfNote('No mask.')); return; }
  m.parts.forEach((p, i) => pane.append(i ? pSelect('', MASK_NAMES[p.kind] || p.kind, [['add', 'Add'], ['subtract', 'Subtract'], ['intersect', 'Intersect']], () => p.op || 'add', v => { p.op = v; fxRev++; })
    : dfNote((MASK_NAMES[p.kind] || p.kind) + ': the first part')));
  const sl = (title, k) => pSlider('', title, k === 'grow' ? -50 : 0, 50, 1, () => l.mask[k], v => { l.mask[k] = v; fxRev++; }, v => v + ' px');
  pane.append(sl('Grow', 'grow'), sl('Soft edge', 'feather'),
    dfCheck('Invert mask', () => !!l.mask.invert, v => { l.mask.invert = v; }),
    pRow('', 'Clear mask', dfBtn('Clear mask', () => { fxTouch(); delete l.mask; fxWin.shown = { kind: 'blend' }; fxRender(); draw(); }, 'Show the whole picture again')));
}

/* ----- click steps started from the window ----- */
// Select object, Erase and Click a surface need the canvas, and each is its own undo step: the window closes (keeping what it
// changed: OK), the step runs, and when it ends the window opens again on the same pane.
const fxWide = () => { if (fxWin) fxWin.wide = true; };
async function fxStepRun(start, comeBack = true) {
  const w = fxWin, back = w && w.target.layer ? { id: w.target.layer.id, kind: w.target.kind, shown: w.shown, scope: w.scope } : null;
  if (w) closeFx(true);
  try { await start(); } catch (e) { /* the step says why itself */ }
  if (!back || !comeBack) return;
  const again = () => {
    if (SEL || ERASE || SURF) { setTimeout(again, 60); return; }
    const l = font.design.layers.find(x => x.id === back.id);
    if (fxWin || !l) return;
    openFx({ kind: back.kind, layer: l });
    fxWin.scope = back.scope;
    if (back.shown && (back.shown.kind === 'depth' || back.shown.kind === 'dpane')) fxWin.shown = back.shown;
    fxRender();
  };
  again();
}
// the endings for the photo's depth band: a cut-out copy above, or the nearest text above put behind the subject
function fxDepthEndings(pane, l) {
  const t = textAbove(l), band = () => ({ ...DEPTH_PART_DEF, ...((l.mask && l.mask.parts.find(p => p.kind === 'depth')) || {}), kind: 'depth' });
  pane.append(pRow('', 'Cut out the near part', dfBtn('Cut out to a new layer', () => {
    fxWide(); const c = maskEnding(l, band(), 'layer'); if (c) { fxWin.target = { ...fxWin.target, layer: c }; fxWin.shown = { kind: 'depth' }; } fxRender(); draw();
  }, 'A copy right above that keeps only this depth band: put text between the two and it goes behind the subject')));
  pane.append(pRow('', 'Put text behind', dfBtn(t ? 'Put “' + t.name + '” behind the subject' : 'Put text behind the subject', () => {
    if (!t) { toast('No text above this picture: add one first'); return; }
    fxWide();
    const b = band(); delete b.op;
    t.behind = { layer: l.id, near: b.near, far: b.far, feather: b.feather, on: true };
    fxWin.target = { ...fxWin.target, layer: t }; fxWin.scope = 'layer'; fxWin.shown = { kind: 'depth' };
    designSel = t.id; fxRev++; fxRender(); draw(); renderLayers();
    announce('“' + t.name + '” is behind the subject: its sliders are here');
  }, 'The nearest text above hides where the photo is within this depth band (its own sliders: Behind Subject)')));
}
