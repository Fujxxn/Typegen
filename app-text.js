/* Typegen app: text layers on the design canvas. The Text tool (T) places a text layer where you click and edits it in
   place; a double-click on text with the Move tool edits it too. Font (system fonts or the font you are designing),
   size, weight, italic, letter spacing, line height, alignment and colour are set in the options bar and in Properties.
   Text takes every layer look (blend, clipping, shadow, outline, adjustments, materials) like ink.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- text layers ---------------- */
// A text layer: { kind: 'text', text, family, size, weight, italic, tracking (em), leading (x size), align, color, x, y }
// A text BOX also has bw, its width: lines wrap inside it and its height follows the text. Made by dragging with the Text
// tool (a click still makes plain text, one line per Enter); a corner dragged with the Move tool changes bw, and the text
// flows again (plain text is scaled by its corners instead).
// Dynamic text: a box with fit on (and bh, its height) works its size out from the box, so the text always fills it: type
// more and the letters shrink, drag a corner and they grow or shrink with the box. Switched in Properties > Type.
// in canvas units (size 2.4 = 72 px at 100%); x, y is the top-left of its box. Lines are drawn at TS times their size
// and scaled down, so small text stays crisp at any zoom.
const TEXT_FONTS = [
  ['Inter, system-ui, sans-serif', 'Inter'], ['Arial, Helvetica, sans-serif', 'Arial'], ['"Helvetica Neue", Helvetica, Arial, sans-serif', 'Helvetica'],
  ['"Segoe UI", system-ui, sans-serif', 'Segoe UI'], ['Verdana, sans-serif', 'Verdana'], ['"Trebuchet MS", sans-serif', 'Trebuchet'],
  ['Georgia, serif', 'Georgia'], ['"Times New Roman", Times, serif', 'Times'], ['"Courier New", monospace', 'Courier'],
  ['Impact, "Arial Narrow", sans-serif', 'Impact'], ['own', 'This font (the one you are designing)'],
];
const TEXT_WEIGHTS = [[100, 'Thin'], [300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [900, 'Black']];
const TEXT_DEF = { family: 'Inter, system-ui, sans-serif', size: 2.4, weight: 600, italic: false, tracking: 0, leading: 1.2, align: 'left', color: '#111111' };
const TS = 64;
const newTextLayer = (text, x, y) => ({ id: layerId('T'), kind: 'text', name: 'Text', autoName: true, visible: true, locked: false, opacity: 1, text, ...TEXT_DEF, x, y });

// the font you are designing, as a web font ("This font"): built from the glyphs when a text layer asks for it
let ownFace = null, ownBuilding = false, ownToken = 0;
function ensureOwnFont() {
  if (ownBuilding || (ownFace && !ownFontDirty)) return;
  ownBuilding = true;
  setTimeout(async () => {
    try {
      const { otf, count } = buildOpenType();
      if (!count) throw new Error('no glyphs');
      const face = new FontFace('TG Own', otf.toArrayBuffer());
      await face.load();
      if (ownFace) document.fonts.delete(ownFace);
      document.fonts.add(face);
      ownFace = face; ownFontDirty = false; ownToken++;
    } catch (e) { ownFontDirty = false; ownToken++; }
    ownBuilding = false;
    draw(); layersSoon();
  }, 300);
}
const familyCss = l => l.family === 'own' ? '"TG Own", Inter, sans-serif' : l.family;
const textFont = (l, px) => `${l.italic ? 'italic ' : ''}${l.weight} ${px}px ${familyCss(l)}`;

const textMeasure = document.createElement('canvas').getContext('2d');
const textCache = new WeakMap();
// lines, each with its width and x offset (alignment), the box size and the line height, in units
// The lines of a text layer at one size: wrapped inside its box when it has one (bw), else one line per Enter.
function textLines(l, size) {
  const g = textMeasure;
  g.font = textFont(l, size * TS);
  g.letterSpacing = (l.tracking * size * TS) + 'px';
  const wide = t => g.measureText(t).width / TS;
  let lines;
  if (l.bw) {                           // a box: each paragraph wrapped at word ends (a word longer than the box is cut by letters)
    lines = [];
    for (const para of String(l.text || '').split('\n')) {
      let cur = '';
      for (const word of para.split(/(?<= )/)) {
        if (cur && wide((cur + word).trimEnd()) > l.bw) { lines.push(cur.trimEnd()); cur = ''; }
        if (wide(word.trimEnd()) > l.bw) { for (const ch of word) { if (cur && wide(cur + ch) > l.bw) { lines.push(cur); cur = ''; } cur += ch; } }
        else cur += word;
      }
      lines.push(cur.trimEnd());
    }
    lines = lines.map(t => ({ t, w: wide(t) }));
  } else lines = String(l.text || '').split('\n').map(t => ({ t, w: wide(t) }));
  const lh = size * l.leading;
  return { lines, lh, h: Math.max(lh, lines.length * lh), widest: Math.max(0, ...lines.map(x => x.w)) };
}
// Dynamic text (fit): the largest size at which the text, wrapped, still fits inside its box (bw x bh). No word is cut
// to make it fit: a size is only good when every word fits the box's width whole.
function fitSize(l) {
  const words = String(l.text || '').split(/\s+/).filter(Boolean);
  if (!words.length) return l.size;
  const fits = size => {
    const g = textMeasure;
    g.font = textFont(l, size * TS); g.letterSpacing = (l.tracking * size * TS) + 'px';
    if (words.some(w => g.measureText(w).width / TS > l.bw)) return false;
    return textLines(l, size).h <= l.bh + 1e-6;
  };
  let lo = 0.02, hi = Math.max(l.bh, 0.05);      // (a line is never taller than the box)
  for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  return Math.floor(lo * 1000) / 1000;      // (rounded down: never a hair too big for the box)
}
// lines, each with its width and x offset (alignment), the box size and the line height, in units
function textLayout(l) {
  if (l.family === 'own') ensureOwnFont();
  const fit = !!(l.fit && l.bw && l.bh);
  const key = [l.text, l.family, fit ? 'fit' : l.size, l.weight, l.italic, l.tracking, l.leading, l.align, ownToken, l.bw || 0, fit ? l.bh : 0].join('|');
  let e = textCache.get(l);
  if (e && e.key === key) return e;
  if (fit) l.size = fitSize(l);         // (the size is worked out, not set: everything that reads l.size sees the fitted one)
  const { lines, lh, h: th, widest } = textLines(l, l.size);
  const w = l.bw || Math.max(l.size * 0.3, widest), h = fit ? l.bh : th;
  const top = fit ? (l.bh - th) / 2 : 0;      // (fitted text sits in the middle of its box, top to bottom)
  for (const ln of lines) ln.x = l.align === 'center' ? (w - ln.w) / 2 : l.align === 'right' ? w - ln.w : 0;
  e = { key, lines, w, h, lh, top };
  textCache.set(l, e);
  return e;
}
// every line through how(text, x, y) on c (in units), with the font set: fillText / strokeText
function textPaint(c, l, how) {
  const lay = textLayout(l);
  c.save();
  c.translate(l.x, l.y);
  c.scale(1 / TS, 1 / TS);
  c.font = textFont(l, l.size * TS);
  c.letterSpacing = (l.tracking * l.size * TS) + 'px';
  c.textBaseline = 'top'; c.textAlign = 'left';
  lay.lines.forEach((ln, i) => how(ln.t, ln.x * TS, (lay.top + i * lay.lh + (lay.lh - l.size) / 2) * TS));
  c.restore();
}
function textAt(p) {
  const ls = font.design.layers;
  for (let i = ls.length - 1; i >= 0; i--) {
    const l = ls[i];
    if (l.kind !== 'text' || !l.visible) continue;
    const lay = textLayout(l);
    if (p.x >= l.x && p.x <= l.x + lay.w && p.y >= l.y && p.y <= l.y + lay.h) return l;
  }
  return null;
}

/* ----- typing on the canvas ----- */
let textEd = null;                      // { l, ta, isNew, before }: the text layer being typed in
function textDown(p) {
  const hit = textAt(p);
  if (textEd && hit !== textEd.l) { commitText(); if (!hit) return; }
  if (hit) {
    if (hit.locked) return toast(`“${hit.name}” is locked: unlock it in Layers to edit it`);
    designSel = hit.id; renderLayers();
    return editText(hit, false);
  }
  // a click makes plain text there; a drag makes a text box of that width (a dashed outline follows the drag)
  const r = cv.getBoundingClientRect(), z = view.z, sx = r.left + view.x + p.x * z, sy = r.top + view.y + p.y * z;
  const ghost = Object.assign(document.createElement('div'), { className: 'text-drag' });
  let box = null;
  const move = ev => {
    if (!box && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
    if (!box) document.body.append(ghost);
    box = { x: Math.min(sx, ev.clientX), y: Math.min(sy, ev.clientY), w: Math.abs(ev.clientX - sx), h: Math.abs(ev.clientY - sy) };
    Object.assign(ghost.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
  };
  const up = ev => {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    ghost.remove();
    if (ev.type === 'pointercancel') return;
    checkpoint();
    const l = box && box.w > 12 ? Object.assign(newTextLayer('', (box.x - r.left - view.x) / z, (box.y - r.top - view.y) / z), { bw: box.w / z, bh: Math.max(box.h / z, TEXT_DEF.size * TEXT_DEF.leading) })
      : newTextLayer('', p.x, p.y - TEXT_DEF.size * TEXT_DEF.leading / 2);
    insertLayer(l);
    designSel = l.id;
    renderLayers();
    editText(l, true);
  };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}
function editText(l, isNew) {
  if (textEd && textEd.l === l) return;
  commitText();
  if (!isNew) checkpoint();             // one undo step for the whole edit
  const ta = document.createElement('textarea');
  ta.className = 'text-edit'; ta.value = l.text; ta.spellcheck = false; ta.setAttribute('aria-label', 'Text');
  document.body.append(ta);
  l._editing = true;
  textEd = { l, ta, isNew, before: l.text };
  ta.addEventListener('input', () => { l.text = ta.value; placeTextEditor(); draw(); });
  ta.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey))) { ev.preventDefault(); commitText(); }
  });
  ta.addEventListener('blur', () => setTimeout(() => { if (textEd && textEd.ta === ta && document.activeElement !== ta) commitText(); }, 0));
  placeTextEditor();
  draw();
  setTimeout(() => { ta.focus(); if (!isNew) ta.select(); });
}
// the editor sits exactly over the layer, in its font at the current zoom (drawDesignOverlay calls this every paint)
function placeTextEditor() {
  if (!textEd) return;
  const { l, ta } = textEd, lay = textLayout(l), z = view.z, r = cv.getBoundingClientRect();
  Object.assign(ta.style, {
    left: (r.left + view.x + l.x * z) + 'px', top: (r.top + view.y + l.y * z) + 'px',
    width: (l.bw ? l.bw * z : Math.max(lay.w * z + l.size * z, 48)) + 'px', height: (lay.h * z + 6) + 'px',
    whiteSpace: l.bw ? 'pre-wrap' : 'pre', overflowWrap: l.bw ? 'anywhere' : 'normal',
    // (turned or slanted text is typed in at its own angle, about the same centre)
    transformOrigin: (lay.w * z / 2) + 'px ' + (lay.h * z / 2) + 'px', transform: tfOn(l) ? 'matrix(' + tfMat(l).join(',') + ',0,0)' : 'none',
    font: textFont(l, l.size * z), letterSpacing: (l.tracking * l.size * z) + 'px', lineHeight: (lay.lh * z) + 'px',
    color: l.color || '#111111', textAlign: l.align,
  });
}
function commitText() {
  if (!textEd) return;
  const { l, ta, isNew, before } = textEd;
  textEd = null;
  delete l._editing;
  ta.remove();
  if (!String(l.text).trim()) {         // nothing typed: no layer (and no history step for it)
    const i = layerIndex(l.id);
    if (i >= 0) font.design.layers.splice(i, 1);
    if (designSel === l.id) designSel = null;
    hist.pop(); syncUndo();
  } else {
    if (!isNew && l.text === before) { hist.pop(); syncUndo(); }
    if (l.autoName) l.name = String(l.text).split('\n')[0].slice(0, 30) || 'Text';
  }
  renderLayers(); draw(); scheduleSave();
}

/* ----- the options bar while the Text tool is in hand or a text layer is selected ----- */
// Edits the selected text layer, or the settings the next new text starts with.
const textBar = document.createElement('div');
textBar.id = 'textBar'; textBar.hidden = true;
$('#optBar').append(textBar);
function textTarget() { const l = designing() && selMedia(); return l && l.kind === 'text' ? l : null; }
function setText(props) {
  const l = textTarget();
  if (l) { checkpoint(); Object.assign(l, props); if (textEd && textEd.l === l) placeTextEditor(); draw(); renderLayers(); scheduleSave(); }
  else Object.assign(TEXT_DEF, props);
  syncTextBar();
}
function syncTextBar() {
  const l = textTarget(), on = designing() && (tool === 'text' || !!l);
  textBar.hidden = !on;
  if (!on) return;
  const t = l || TEXT_DEF, mk2 = (tag, props) => Object.assign(document.createElement(tag), props);
  const fam = mk2('select', { title: 'Font' });
  for (const [v, n] of TEXT_FONTS) fam.append(mk2('option', { value: v, textContent: n === TEXT_FONTS[TEXT_FONTS.length - 1][1] ? (font.name || 'This font') + ' (yours)' : n }));
  fam.value = t.family; fam.onchange = () => setText({ family: fam.value });
  const wt = mk2('select', { title: 'Weight' });
  for (const [v, n] of TEXT_WEIGHTS) wt.append(mk2('option', { value: v, textContent: n }));
  wt.value = t.weight; wt.onchange = () => setText({ weight: +wt.value });
  const size = mk2('input', { type: 'number', min: 4, max: 2000, step: 1, value: Math.round(t.size * Z100), title: 'Size (px)' });
  size.onchange = () => { const v = +size.value; if (v > 0) setText({ size: v / Z100 }); };
  const sizeBox = mk2('label', { className: 'tb-num', title: 'Size (px)' }); sizeBox.append(mk2('span', { textContent: 'Size' }), size);
  const it = mk2('button', { className: 'tb-tog' + (t.italic ? ' on' : ''), textContent: 'I', title: 'Italic' }); it.style.fontStyle = 'italic';
  it.onclick = () => setText({ italic: !t.italic });
  const al = ['left', 'center', 'right'].map(a => {
    const b = mk2('button', { className: 'tb-tog' + (t.align === a ? ' on' : ''), title: 'Align ' + a, innerHTML: `<svg viewBox="0 0 16 16"><path d="${a === 'left' ? 'M2.5 4h11M2.5 8h7M2.5 12h9' : a === 'center' ? 'M2.5 4h11M4.5 8h7M3.5 12h9' : 'M2.5 4h11M6.5 8h7M4.5 12h9'}"/></svg>` });
    b.onclick = () => setText({ align: a });
    return b;
  });
  const col = mk2('input', { type: 'color', value: t.color || '#111111', title: 'Text colour' });
  col.addEventListener('input', () => { const tl = textTarget(); if (tl) { propStart(); tl.color = col.value; draw(); } else TEXT_DEF.color = col.value; });
  col.addEventListener('change', () => { propEnd(); renderLayers(); });
  textBar.replaceChildren(fam, wt, sizeBox, it, ...al, col);
}
