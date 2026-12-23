/* Typegen app: Lock transparent pixels (Photoshop's alpha lock, `l.lockAlpha`, saved) and Photoshop's Alt + click
   between two rows of Layers for a clipping mask (design mode).
   With a layer's transparent pixels locked, what is painted on it keeps to what is already there:
   - a picture: the Paint bucket, the Gradient tool (classic) and the Clone stamp / Healing / Spot healing keep each
     pixel's see-through-ness (alphaKeep); the Eraser does not rub it away;
   - a drawing, a text, a shape (one colour each, so painting "inside" them needs a layer of its own): a brush stroke goes
     onto a drawing layer clipped to it, made once, right above it (alInkFor); the Gradient tool makes a gradient fill
     layer clipped to it (app-gradtool.js).
   Where: a button on every Layers row (a checkerboard, beside the clip button; lit while on), the lock row at the top
   of Layers, the row's and the canvas's right-click menus, Layer menu › Lock transparent
   pixels, the key / (Photoshop's).
   Clipping: the clip button on every row, both right-click menus (clipToggle); Alt over the line between two rows lights
   it, a click clips the upper layer to the lower (again: releases), as Ctrl Alt G does.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js alphalock */
'use strict';

defineLook('lockAlpha', { raster: 'keep', clean: flag });
const alphaLocked = l => !!(l && l.lockAlpha && designing());
// a picture's own see-through-ness put back: g a context W x H, a0 the RGBA it had before
function alphaKeep(g, W, H, a0) {
  const im = g.getImageData(0, 0, W, H), d = im.data;
  for (let i = 3; i < d.length; i += 4) d[i] = a0[i];
  g.putImageData(im, 0, 0);
}
function alphaLockSel() {
  if (!designing()) return;
  const ls = typeof selLayers === 'function' ? selLayers() : [currentLayer()], on = !ls.every(l => l.lockAlpha);
  checkpoint();
  for (const l of ls) if (on) l.lockAlpha = true; else delete l.lockAlpha;
  renderLayers(); draw(); scheduleSave();
  toast(on ? `Transparent pixels locked: painting keeps inside “${ls[0].name}”${ls.length > 1 ? ' and the rest' : ''}` : 'Transparent pixels unlocked');
}

/* ----- Layers: the lock row at the top, the row's half lock ----- */
// its icon: Photoshop's checkerboard of transparency (nothing like a padlock)
Object.assign(PI, { lockalpha: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><rect x="2.5" y="2.5" width="5.5" height="5.5" style="fill:currentColor;stroke:none"/><rect x="8" y="8" width="5.5" height="5.5" style="fill:currentColor;stroke:none"/><rect x="8" y="2.5" width="5.5" height="5.5" style="fill:currentColor;stroke:none;opacity:.22"/><rect x="2.5" y="8" width="5.5" height="5.5" style="fill:currentColor;stroke:none;opacity:.22"/>' });
{
  const top0 = renderLyTop;
  renderLyTop = function () {
    const r = top0.apply(this, arguments), l = currentLayer();
    if (l && designing()) lyTop.append(pToggle('lockalpha', 'Lock transparent pixels (/): painting keeps inside what is there', () => !!l.lockAlpha, v => { if (v) l.lockAlpha = true; else delete l.lockAlpha; }, l.locked || !!l.adjust));
    return r;
  };
}

/* ----- a drawing, text or shape with its pixels locked: strokes on a drawing layer clipped to it ----- */
const AL_INK_TOOLS = ['brush', 'line', 'pen', 'shape', 'sweep', 'paint'];
function alInkFor() {
  if (!designing() || !AL_INK_TOOLS.includes(tool) || (typeof vecInk === 'function' && vecInk())) return false;
  const ls = font.design.layers, base = designSel ? layerById(designSel) : ls.find(x => x.id === font.design.active);
  if (!base || !base.lockAlpha || base.locked || !base.visible || base.adjust || (base.kind === 'media' && MEDIA.get(base.media.id)?.type === 'image')) return false;      // (a picture's pixels are painted by its own tools)
  const i = ls.indexOf(base), next = ls[i + 1];
  let up = next && next.kind === 'ink' && !next.adjust && next.clip && next.visible && !next.locked && next.group === base.group ? next : null;
  if (!up) {
    checkpoint();
    up = newInkLayer(layerName('ink'));
    up.clip = true;
    if (base.group) up.group = base.group;
    if (base.board) up.board = base.board;
    const was = base.kind === 'ink' ? base.color || '#111111' : base.color, c = (typeof recentColours !== 'undefined' ? recentColours : []).find(x => x && x !== was) || (was === '#e01e5a' ? '#0d99ff' : '#e01e5a');
    up.color = c;
    ls.splice(i + 1, 0, up);
    toast(`Painting inside “${base.name}”: on a layer clipped to it (its transparent pixels are locked)`);
  }
  font.design.active = up.id; designSel = null;
  renderLayers(); scheduleSave();
  return true;
}
{
  const ink0 = inkForDrawing;
  inkForDrawing = function () { if (alInkFor()) return; return ink0.apply(this, arguments); };
}

/* ----- a picture's retouching keeps its see-through-ness; the Eraser leaves it ----- */
{
  const start0 = rtStart, keep0 = rtKeep;
  rtStart = function (l, mode) {
    if (mode === 'rub' && alphaLocked(l)) { toast(`“${l.name}” has its transparent pixels locked: unlock them (/) to erase`); return; }
    return start0.apply(this, arguments);
  };
  rtKeep = function (st, canvas) {
    if (alphaLocked(st.layer) && !['crop', 'scale'].includes(st.mode) && st.img && canvas.width === st.W && canvas.height === st.H) {
      const o = rtCanvas(st.W, st.H), og = rtCtx(o);
      og.drawImage(st.img, 0, 0, st.W, st.H);
      alphaKeep(rtCtx(canvas), st.W, st.H, og.getImageData(0, 0, st.W, st.H).data);
    }
    return keep0.apply(this, arguments);
  };
}

/* ----- Alt + click on the line between two rows: a clipping mask ----- */
const AL_EDGE = 5;      // px either side of the line
function alClipLine(e) {
  if (!designing() || !e.altKey) return null;
  const rows = [...lyList.querySelectorAll('.ly-row[data-id]')].filter(r => r.offsetParent);
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i].getBoundingClientRect(), b = rows[i + 1].getBoundingClientRect(), y = (a.bottom + b.top) / 2;
    if (Math.abs(e.clientY - y) <= AL_EDGE && e.clientX >= a.left && e.clientX <= a.right) {
      const up = layerById(rows[i].dataset.id), lo = layerById(rows[i + 1].dataset.id);
      if (up && lo && layerIndex(up.id) === layerIndex(lo.id) + 1) return { row: rows[i], up };
    }
  }
  return null;
}
let alLit = null;
function alLight(hit) {
  const row = hit && hit.row;
  if (alLit === row) return;
  if (alLit) alLit.classList.remove('clip-line');
  alLit = row || null;
  if (alLit) alLit.classList.add('clip-line');
  lyList.classList.toggle('clip-hover', !!alLit);
}
lyList.addEventListener('pointermove', e => alLight(alClipLine(e)));
lyList.addEventListener('pointerleave', () => alLight(null));
addEventListener('keyup', e => { if (e.key === 'Alt') alLight(null); });
lyList.addEventListener('pointerdown', e => {
  if (e.button) return;
  const hit = alClipLine(e);
  if (!hit) return;
  e.preventDefault(); e.stopPropagation();
  const l = hit.up;
  checkpoint();
  if (l.clip) delete l.clip; else l.clip = true;
  clipSaid();
  toast(l.clip ? `“${l.name}” clipped to the layer below` : `“${l.name}” released from its clipping mask`);
  if (l.clip) clipSaid(l);
  alLight(null);
  renderLayers(); draw(); scheduleSave();
}, true);
lyList.addEventListener('click', e => { if (e.altKey && alLit === null && alClipLine(e)) { e.preventDefault(); e.stopPropagation(); } }, true);

/* ----- one click away: a clip and a lock button on every row, rows in both right-click menus ----- */
function clipToggle(l) {
  if (!l || layerIndex(l.id) <= 0) return toast('The bottom layer has nothing below it to clip to');
  checkpoint();
  if (l.clip) delete l.clip; else l.clip = true;
  clipSaid();
  toast(l.clip ? `“${l.name}” clipped to the layer below` : `“${l.name}” released from its clipping mask`);
  if (l.clip) clipSaid(l);
  renderLayers(); draw(); scheduleSave();
}
function alphaToggle(l) {
  if (!l || l.locked || l.adjust) return;
  checkpoint();
  if (l.lockAlpha) delete l.lockAlpha; else l.lockAlpha = true;
  toast(l.lockAlpha ? `Transparent pixels locked: painting keeps inside “${l.name}”` : 'Transparent pixels unlocked');
  renderLayers(); draw(); scheduleSave();
}
// the two rows a right-click menu gets for layer l
const clipAlphaItems = l => (l && designing() ? [
  { svg: `<svg viewBox="0 0 16 16">${LY_ICONS.clip}</svg>`, label: l.clip ? 'Release clipping mask' : 'Clip to layer below', kbd: 'Ctrl Alt G', checked: !!l.clip, disabled: layerIndex(l.id) <= 0, preview: () => { const i = layerIndex(l.id); return [font.design.layers[i - 1].id, l.id]; }, run: () => clipToggle(l) },
  { svg: `<svg viewBox="0 0 16 16">${PI.lockalpha}</svg>`, label: 'Lock transparent pixels', kbd: '/', checked: !!l.lockAlpha, disabled: l.locked || !!l.adjust, run: () => alphaToggle(l) },
] : []);
{
  const row0 = layerRow;
  layerRow = function (l) {
    const row = row0.apply(this, arguments);
    if (!designing() || l.adjust) return row;
    const at = row.querySelector('.ly-lock');
    const btn = (cls, svg, title, on, off, run) => {
      const b = mk('button', { type: 'button', className: 'ly-btn ly-act ly-quick ' + cls + (on ? ' on' : ''), innerHTML: `<svg viewBox="0 0 16 16">${svg}</svg>`, title, disabled: !!off });
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.onclick = ev => { ev.stopPropagation(); const t = layerById(l.id); if (t) run(t); };
      return b;
    };
    const clip = btn('ly-qclip', LY_ICONS.clip, l.clip ? 'Clipped to the layer below: click to release (Ctrl Alt G, or Alt + click between rows)' : 'Clip to the layer below: shows only inside it (Ctrl Alt G, or Alt + click between rows)', l.clip, font.design.layers[0] === l, clipToggle);
    const lock = btn('ly-qalpha', PI.lockalpha, l.lockAlpha ? 'Transparent pixels locked: click to unlock (/)' : 'Lock transparent pixels: painting keeps inside what is there (/)', l.lockAlpha, l.locked, alphaToggle);
    if (at) at.before(clip, lock); else row.append(clip, lock);
    return row;
  };
}

/* ----- the key: / (Photoshop's Lock transparent pixels) ----- */
addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || !designing() || textEd) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || document.querySelector('dialog[open]') || (typeof F3D !== 'undefined' && F3D) || (typeof RT !== 'undefined' && RT)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  alphaLockSel();
}, true);
