/* Typegen app: the Colours window of design mode. A colour area (saturation across, brightness up), a hue strip, a hex
   field and H S B / R G B numbers for what it colours (the selected layer's fill, its outline or its shadow, or the
   canvas background, each an icon), a pipette for any pixel on screen, pictures to pick colours from (this session only;
   the picture button opens and closes them, and each shows its own main colours), the document's swatches (kept with
   the project) and one row of the colours used lately. Click a swatch to use it, + keeps the
   current colour, right-click a swatch to remove it.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- colours ---------------- */
const DEFAULT_SWATCHES = ['#111111', '#ffffff', '#e01e5a', '#0d99ff', '#ffd400'];
const COLOUR_TARGETS = [
  ['fill', 'Fill', '<rect x="3" y="3" width="10" height="10" rx="2" fill="currentColor"/>'],
  ['outline', 'Outline', '<rect x="3.5" y="3.5" width="9" height="9" rx="2" stroke-width="1.8"/>'],
  ['shadow', 'Shadow', '<rect x="2.5" y="2.5" width="8" height="8" rx="1.5" fill="currentColor"/><path d="M13.5 6v7.5H6"/>'],
  ['bg', 'Background', '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M3 3h5v5H3zM8 8h5v5H8z" fill="currentColor" stroke="none" opacity=".55"/>'],
];
const RECENT_MAX = 8;      // one row; a colour close to the newest one takes its place (a slow drag leaves one, not a trail)
let colourTarget = 'fill';
const recentColours = [];
const swatchesOf = () => font.design.swatches || DEFAULT_SWATCHES;
// a swatch's own name, given by right-click (design.swatchNames: hex → name, saved); '': none
const swatchName = hex => (font.design.swatchNames || {})[hex] || '';

/* ----- colour maths, and what the area is showing ----- */
let colHSV = { h: 0, s: 0, v: 0 };      // kept apart from the hex, so the hue survives grey and black
let colPicking = false;                 // a drag in the area, the strip or a picture: the window is not rebuilt under it
const colImgs = [];                     // pictures to pick colours from: { name, cv } (a canvas no larger than 1400 px)
let colImgAt = 0, colImgOpen = false;      // (the pictures show only while the picture button is on)
const hsvToRgb = (h, s, v) => [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); });
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  const h = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: mx ? d / mx : 0, v: mx };
}
const rgbToHex = (r, g, b) => '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
const hexToRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hsvHex = () => rgbToHex(...hsvToRgb(colHSV.h, colHSV.s, colHSV.v));
// the area follows a colour set elsewhere (a swatch, the hex field, another layer); grey and black keep the hue they had
function hsvFollow(hex) {
  if (!isHex(hex) || hsvHex() === hex.toLowerCase()) return;
  const n = rgbToHsv(...hexToRgb(hex));
  colHSV = { h: n.s && n.v ? n.h : colHSV.h, s: n.v ? n.s : colHSV.s, v: n.v };
}
const COL_ICONS = {
  pipette: '<svg viewBox="0 0 16 16"><path d="M9.2 4.2l2.6 2.6M10.2 2.8a1.9 1.9 0 013 3l-1.6 1.6-2.9-2.9zM9.4 6.6l-5.6 5.6-.6 1.6 1.6-.6 5.6-5.6"/></svg>',
  image: '<svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="10" rx="1.5"/><circle cx="6" cy="6.4" r="1"/><path d="M3 11.6l3.2-3 2.2 2 2.1-1.9 2.6 2.7"/></svg>',
  add: '<svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>',
  prev: '<svg viewBox="0 0 16 16"><path d="M10 3L5 8l5 5"/></svg>', next: '<svg viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg>', close: '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
};
// a picture's main colours: counted in coarse boxes on a small copy, the fullest first, each well apart from the ones before
function imagePalette(cv, n = 7) {      // (seven and the + make one row of eight)
  const k = Math.min(1, 64 / Math.max(cv.width, cv.height)), w = Math.max(1, Math.round(cv.width * k)), h = Math.max(1, Math.round(cv.height * k));
  const t = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = t.getContext('2d');
  x.drawImage(cv, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, boxes = new Map();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const key = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4;
    let b = boxes.get(key);
    if (!b) boxes.set(key, b = [0, 0, 0, 0]);
    b[0]++; b[1] += d[i]; b[2] += d[i + 1]; b[3] += d[i + 2];
  }
  const list = [...boxes.values()].sort((a, b) => b[0] - a[0]).map(b => [1, 2, 3].map(j => Math.round(b[j] / b[0]))), out = [];
  for (let apart = 96; out.length < n && apart >= 24; apart /= 2)
    for (const c of list) { if (out.length >= n) break; if (out.every(o => Math.abs(o[0] - c[0]) + Math.abs(o[1] - c[1]) + Math.abs(o[2] - c[2]) >= apart)) out.push(c); }
  return out.map(c => rgbToHex(...c));
}
// pictures chosen with the picture button: each is drawn once on a canvas, and a press reads the pixel under it
async function addColourImages(files) {
  for (const f of files) {
    try {
      const bmp = await createImageBitmap(f), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
      const cv = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bmp.width * k)), height: Math.max(1, Math.round(bmp.height * k)) });
      cv.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, cv.width, cv.height);
      colImgs.push({ name: f.name, cv, pal: imagePalette(cv) });
      colImgAt = colImgs.length - 1; colImgOpen = true;
    } catch (e) { toast('Could not open ' + f.name); }
  }
  renderColours();
}

/* ----- the window ----- */
// a shape's own gradient and stroke are what Fill and Outline mean for it: a colour picked goes to the gradient's stop in hand
// (it took the whole gradient away) and to the stroke that shows (it put a second line round it, a Layer Style stroke)
const colStop = l => (['vec', 'shape'].includes(l.kind) && l.paint && l.paint.kind === 'gradient' ? clamp(gradStop, 0, l.paint.stops.length - 1) : -1);
const colPat = l => ['vec', 'shape'].includes(l.kind) && !!l.paint && l.paint.kind === 'pattern' && patOwn(l.paint.pattern);      // (a pattern of the app's: the colour of its marks)
const colStroke = l => ['vec', 'shape'].includes(l.kind) && !!(l.stroke && l.stroke.on && !l.stroke.paint);
// what a fill colour goes to: all that is selected and has one (not a locked layer), the one in hand first
const colFills = l => [l, ...(msIds().length ? msLayers() : []).filter(o => o !== l && !o.locked)].filter(o => kindHook(o, 'fill') && !o.adjust);
// what the current target is now, and whether it can be coloured
function colourNow() {
  const l = currentLayer();
  if (colourTarget === 'bg') { const b = font.design.bg || '#ffffff'; return { ok: true, hex: b === 'transparent' ? '#ffffff' : b }; }
  if (colourTarget === 'fill' && tool === 'bucket') return { ok: true, hex: BUCKET.color };      // (with the Paint bucket in hand: its colour, app-bucket.js)
  if (colourTarget === 'fill' && colStop(l) >= 0) return { ok: true, hex: l.paint.stops[colStop(l)][1], note: 'Colour of the gradient’s stop in hand' };
  if (colourTarget === 'fill' && colPat(l)) return { ok: true, hex: patColors(l.paint)[0], note: 'Colour of the pattern (its background: Properties)' };
  if (colourTarget === 'outline' && colStroke(l)) return { ok: true, hex: l.stroke.color, note: 'The shape’s own stroke' };
  if (colourTarget === 'fill' && !kindHook(l, 'fill') && colFills(l).length) return { ok: true, hex: colFills(l)[0].color || '#111111', note: 'Colour of the other layers selected' };
  if (colourTarget === 'fill') return kindHook(l, 'fill') ? { ok: true, hex: l.color || '#111111' } : { ok: false, why: l.kind === 'media' ? 'Pictures have no fill colour' : `${kindHook(l, 'noun')}: it has no single fill colour` };
  if (colourTarget === 'outline') return l.kind === 'media' ? { ok: false, why: 'Pictures have no outline' } : { ok: true, hex: layerOutline(l).color };
  return { ok: true, hex: layerShadow(l).color };
}
// live: true while the picker is dragged (one undo step for the whole drag, taken at its start)
function applyColour(hex, live) {
  const now = colourNow();
  if (!now.ok) return toast(now.why);
  if (colourTarget === 'fill' && tool === 'bucket') { bucketSet({ color: hex }); if (!live) { useRecent(hex); renderColours(); } return; }
  if (live) propStart(); else checkpoint();
  const l = currentLayer();
  if (colourTarget === 'bg') font.design.bg = hex;
  else if (colourTarget === 'fill' && colStop(l) >= 0) { const at = colStop(l), v = { ...l.paint, stops: l.paint.stops.map((s, i) => (i === at ? Object.assign([...s], { 1: hex }) : s)) }; for (const o of vecAll(l)) o.paint = TGPaint.clean(v); }
  else if (colourTarget === 'fill' && colPat(l)) { for (const o of colFills(l)) if (colPat(o)) o.paint = TGPaint.clean({ ...o.paint, color: hex }); else { o.color = hex; delete o.paint; } }
  else if (colourTarget === 'outline' && colStroke(l)) { for (const o of vecAll(l)) if (o === l || colStroke(o)) o.stroke = { ...o.stroke, color: hex }; }
  else if (colourTarget === 'fill') { for (const o of colFills(l)) { if (o !== l && colPat(o)) { o.paint = TGPaint.clean({ ...o.paint, color: hex }); continue; } o.color = hex; if (o.paint) delete o.paint; } if (l.kind === 'vec') vecLast = hex; }
  else if (colourTarget === 'outline') { const s = fxFirst(l, 'stroke', 'layer', { color: OUTLINE_DEF.color, size: OUTLINE_DEF.width, position: 'outside' }); s.color = hex; s.on = true; }
  else { const s = fxFirst(l, 'dropShadow', 'layer', { color: SHADOW_DEF.color, opacity: SHADOW_DEF.opacity, blend: 'normal', size: SHADOW_DEF.blur }); if (!s.distance) fxSetShadowXY(s, SHADOW_DEF.x, SHADOW_DEF.y); s.color = hex; s.on = true; }
  draw();
  if (!live) { useRecent(hex); scheduleSave(); renderLayers(); }
}
// the eyedropper, from the Colours window or the I key: the colour goes where that window's would (its Fill, Outline…)
function colourPick() {
  if (!window.EyeDropper) return toast('This browser has no eyedropper. In Colours, the picture button picks from a picture');
  const now = colourNow();
  if (!now.ok) return toast(now.why);
  new EyeDropper().open().then(r => { const h = String(r.sRGBHex).toLowerCase(); if (isHex(h)) { applyColour(h); renderColours(); } }).catch(() => {});
}
function useRecent(hex) {
  if (!isHex(hex)) return;
  const i = recentColours.indexOf(hex);
  if (i >= 0) recentColours.splice(i, 1);
  else if (recentColours.length) { const a = hexToRgb(hex), b = hexToRgb(recentColours[0]); if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 40) recentColours.shift(); }
  recentColours.unshift(hex);
  recentColours.length = Math.min(recentColours.length, RECENT_MAX);
}
function renderColours() {
  const box = $('#colourBody');
  if (!box || !designing() || !layout.colours.open || colPicking) return;
  const now = colourNow(), mk3 = (tag, props) => Object.assign(document.createElement(tag), props);
  const seg = mk3('div', { className: 'pf-seg col-targets', role: 'radiogroup' });
  for (const [k, name, icon] of COLOUR_TARGETS) {
    const b = mk3('button', { type: 'button', innerHTML: '<svg viewBox="0 0 16 16">' + icon + '</svg>', className: k === colourTarget ? 'on' : '', title: name });
    if (k === colourTarget) b.append(mk3('span', { textContent: name }));      // (which colour is being picked, in words)
    b.onclick = () => { colourTarget = k; renderColours(); };
    seg.append(b);
  }
  hsvFollow(now.hex);
  const ico = (name, title) => mk3('button', { type: 'button', className: 'icon-btn', title, innerHTML: COL_ICONS[name] });
  const knob = () => mk3('div', { className: 'col-knob' });
  const area = mk3('div', { className: 'col-area', tabIndex: 0, title: 'Saturation and brightness' }), hue = mk3('div', { className: 'col-hue', tabIndex: 0, title: 'Hue' });
  area.setAttribute('role', 'slider'); hue.setAttribute('role', 'slider');
  hue.setAttribute('aria-valuemin', 0); hue.setAttribute('aria-valuemax', 360);
  const ak = knob(), hk = knob(), cur = mk3('div', { className: 'col-cur' });
  area.append(ak); hue.append(hk);
  const hex = mk3('input', { type: 'text', className: 'col-hex', maxLength: 7, spellcheck: false, disabled: !now.ok, title: 'Hex colour' });
  hex.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') hex.blur(); });
  hex.addEventListener('change', () => { let v = hex.value.trim(); if (!v.startsWith('#')) v = '#' + v; if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + [...v.slice(1)].map(c => c + c).join(''); if (isHex(v)) { applyColour(v.toLowerCase()); renderColours(); } else hex.value = (now.hex || '').toUpperCase(); });
  // the six numbers: hue 0-360, saturation and brightness 0-100, red green blue 0-255
  const nums = mk3('div', { className: 'col-nums' }), field = {};
  for (const [k, name, max] of [['h', 'Hue', 360], ['s', 'Saturation', 100], ['v', 'Brightness', 100], ['r', 'Red', 255], ['g', 'Green', 255], ['b', 'Blue', 255]]) {
    const inp = field[k] = mk3('input', { type: 'number', min: 0, max, step: 1, disabled: !now.ok, title: name });
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); });
    inp.addEventListener('change', () => {
      if (inp.value === '') return renderColours();      // (emptied, or not a number: as it was)
      const val = k2 => clamp(Math.round(+field[k2].value || 0), 0, +field[k2].max);
      let hx;
      if ('hsv'.includes(k)) { colHSV = { h: Math.min(359.99, val('h')), s: val('s') / 100, v: val('v') / 100 }; hx = hsvHex(); }
      else { hx = rgbToHex(val('r'), val('g'), val('b')); hsvFollow(hx); }
      applyColour(hx); renderColours();
    });
    const lab = mk3('label', { title: name });
    lab.append(mk3('span', { textContent: k === 'v' ? 'B' : k.toUpperCase() }), inp); nums.append(lab);
  }
  // everything that shows the colour, put in step without rebuilding the window (a drag keeps its pointer)
  const show = c => {
    const { h, s, v } = colHSV, rgb = hexToRgb(c);
    area.style.setProperty('--hue', 'hsl(' + h + ' 100% 50%)');
    ak.style.left = s * 100 + '%'; ak.style.top = (1 - v) * 100 + '%'; ak.style.background = c;
    hk.style.left = h / 360 * 100 + '%'; hk.style.background = 'hsl(' + h + ' 100% 50%)';
    cur.style.background = c; hex.value = now.ok ? c.toUpperCase() : '';
    field.h.value = Math.round(h) % 360; field.s.value = Math.round(s * 100); field.v.value = Math.round(v * 100);
    field.r.value = rgb[0]; field.g.value = rgb[1]; field.b.value = rgb[2];
    hue.setAttribute('aria-valuenow', Math.round(h));
    area.setAttribute('aria-valuetext', 'Saturation ' + Math.round(s * 100) + '%, brightness ' + Math.round(v * 100) + '%');
  };
  const live = () => { const c = hsvHex(); applyColour(c, true); show(c); };
  // a press or a drag on el: at(x, y) with both from 0 to 1; one undo step for the whole drag
  const drag = (el, at) => {
    el.onpointerdown = e => {
      if (e.button || !now.ok) return;
      e.preventDefault(); if (el.tabIndex >= 0) el.focus(); el.setPointerCapture(e.pointerId); colPicking = true;
      const move = ev => { const r = el.getBoundingClientRect(); at(clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)); };
      el.onpointermove = move;
      el.onpointerup = el.onpointercancel = () => { el.onpointermove = el.onpointerup = el.onpointercancel = null; colPicking = false; propEnd(); useRecent(colourNow().hex); renderLayers(); renderColours(); };
      move(e);
    };
  };
  drag(area, (x, y) => { colHSV.s = x; colHSV.v = 1 - y; live(); });
  drag(hue, x => { colHSV.h = Math.min(359.99, x * 360); live(); });
  // arrows move the knob by 1 (Shift: by 10); one undo step for as long as the keys are held
  const keys = (el, step) => {
    let held = false;
    const end = () => { if (!held) return; held = false; colPicking = false; propEnd(); useRecent(colourNow().hex); };
    el.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!d || !now.ok) return;
      e.preventDefault(); e.stopPropagation(); held = colPicking = true;
      step(d[0] * (e.shiftKey ? 10 : 1), d[1] * (e.shiftKey ? 10 : 1)); live();
    });
    el.addEventListener('keyup', e => { if (e.key.startsWith('Arrow')) end(); });
    el.addEventListener('blur', end);
  };
  keys(area, (dx, dy) => { colHSV.s = clamp(colHSV.s + dx / 100, 0, 1); colHSV.v = clamp(colHSV.v + dy / 100, 0, 1); });
  keys(hue, (dx, dy) => { colHSV.h = clamp(colHSV.h + dx + dy, 0, 359.99); });
  show(now.hex || '#111111');
  const tools = [];
  if (window.EyeDropper) {      // any pixel on screen (Edge, Chrome and the desktop program have it)
    const b = ico('pipette', 'Pick a colour from anywhere on screen (I)'); b.disabled = !now.ok;
    b.onclick = colourPick;
    tools.push(b);
  }
  const openFiles = () => { const f = mk3('input', { type: 'file', accept: 'image/*', multiple: true }); f.onchange = () => addColourImages([...f.files]); f.click(); };
  const addImg = ico('image', 'Pictures to pick colours from');      // (the first press asks for pictures; after that it shows and hides them)
  addImg.classList.toggle('on', colImgOpen && colImgs.length > 0);
  addImg.onclick = () => { if (!colImgs.length) return openFiles(); colImgOpen = !colImgOpen; renderColours(); };
  tools.push(addImg);
  // the picture in front: press or drag on it to take the colour under the pointer
  let imgBox = null, im = null;
  if (colImgs.length && colImgOpen) {
    colImgAt = clamp(colImgAt, 0, colImgs.length - 1);
    im = colImgs[colImgAt];
    const bar = mk3('div', { className: 'col-img-bar' }), more = ico('add', 'Add more pictures');
    more.onclick = openFiles; bar.append(more);
    im.cv.title = now.ok ? 'Press or drag to pick a colour' : now.why;
    drag(im.cv, (x, y) => {
      const p = im.cv.getContext('2d').getImageData(Math.min(im.cv.width - 1, Math.floor(x * im.cv.width)), Math.min(im.cv.height - 1, Math.floor(y * im.cv.height)), 1, 1).data;
      if (!p[3]) return;      // (an empty pixel has no colour)
      const c = rgbToHex(p[0], p[1], p[2]); hsvFollow(c); applyColour(c, true); show(c);
    });
    const go = d => () => { colImgAt = (colImgAt + d + colImgs.length) % colImgs.length; renderColours(); };
    if (colImgs.length > 1) { const a = ico('prev', 'Previous picture'), b = ico('next', 'Next picture'); a.onclick = go(-1); b.onclick = go(1); bar.append(a, b); }
    const x = ico('close', 'Remove this picture'); x.onclick = () => { colImgs.splice(colImgAt, 1); if (!colImgs.length) colImgOpen = false; renderColours(); };
    bar.append(x);
    imgBox = mk3('div', { className: 'col-img' }); imgBox.append(im.cv, bar);
  }
  const recentNow = recentColours.slice(0, RECENT_MAX);
  const sw = (list, removable) => {
    const grid = mk3('div', { className: 'col-grid' });
    list.forEach((c, i) => {
      const b = mk3('button', { type: 'button', className: 'col-sw' + (c === now.hex ? ' on' : ''), title: c.toUpperCase() + (removable && swatchName(c) ? ' · ' + swatchName(c) : '') + (removable ? ' (right-click: name or remove it)' : list === recentNow ? ' (used lately)' : '') });
      b.style.background = c;
      b.onclick = () => { applyColour(c); renderColours(); };
      // (it was gone at the right-click, with nothing said; and a brand's colours want names)
      if (removable) b.oncontextmenu = e => {
        e.preventDefault(); e.stopPropagation();
        openPop([
          { label: swatchName(c) ? 'Rename…' : 'Name this colour…', run: () => askText({ text: 'A name for ' + c.toUpperCase(), value: swatchName(c), blank: true, note: 'Up to 30 letters; empty takes the name off' }, v => {
            if (v === swatchName(c)) return;
            checkpoint(); const n = { ...font.design.swatchNames }; if (v) n[c] = v.slice(0, 30); else delete n[c];
            if (!font.design.swatches) font.design.swatches = swatchesOf().slice();
            if (Object.keys(n).length) font.design.swatchNames = n; else delete font.design.swatchNames;
            scheduleSave(); renderColours(); }) },
          { label: 'Copy ' + c.toUpperCase(), run: () => { navigator.clipboard?.writeText(c.toUpperCase()).then(() => toast('Copied ' + c.toUpperCase()), () => {}); } },
          { label: 'Remove from swatches', run: () => { checkpoint(); const s = swatchesOf().slice(); s.splice(i, 1); font.design.swatches = s; scheduleSave(); renderColours(); toast(`Removed ${swatchName(c) || c.toUpperCase()} (Ctrl Z brings it back)`); } },
        ], e.clientX, e.clientY);
      };
      grid.append(b);
    });
    if (removable) {
      const add = mk3('button', { type: 'button', className: 'col-sw col-add', title: 'Keep the current colour as a swatch', textContent: '+' });
      add.onclick = () => { if (!now.hex) return; checkpoint(); font.design.swatches = [...swatchesOf().filter(x => x !== now.hex), now.hex]; scheduleSave(); renderColours(); };
      grid.append(add);
    }
    return grid;
  };
  // the picture's main colours, under it: press one to use it, + keeps them all as swatches
  let pal = null;
  if (im && im.pal.length) {
    pal = sw(im.pal, false); pal.classList.add('col-pal');
    const keep = mk3('button', { type: 'button', className: 'col-sw col-add', title: "Keep the picture's colours as swatches", textContent: '+' });
    keep.onclick = () => { checkpoint(); font.design.swatches = [...swatchesOf().filter(c => !im.pal.includes(c)), ...im.pal].slice(-96); scheduleSave(); renderColours(); };
    pal.append(keep);
  }
  const recent = recentColours.length ? sw(recentNow, false) : null;
  if (recent) recent.classList.add('col-recent');
  const l = currentLayer();
  box.classList.toggle('col-off', !now.ok);
  // (built anew at every pick: it stays where it was scrolled to; again once whoever dresses it is done, before it is painted)
  const at = box.scrollTop; queueMicrotask(() => { if (at && box.scrollTop !== at) box.scrollTop = at; });
  box.replaceChildren(seg, ...(now.ok && !now.note ? [] : [mk3('div', { className: 'col-why', textContent: now.why || now.note })]), area, hue, mk3('div', { className: 'col-now' }), nums, ...(imgBox ? [imgBox] : []), ...(pal ? [pal] : []), sw(swatchesOf(), true), ...(recent ? [recent] : []));
  box.querySelector('.col-now').append(cur, hex, ...tools);
  if (colourTarget === 'bg') {            // the canvas can also have no background at all (a checkerboard on screen, empty in the PNG)
    const clear = font.design.bg === 'transparent';
    const b = mk3('button', { type: 'button', className: 'ly-tog col-clear' + (clear ? ' on' : ''), textContent: 'Transparent', title: 'Transparent background (a checkerboard on screen; the PNG export leaves it empty)' });
    b.setAttribute('aria-pressed', clear ? 'true' : 'false');
    b.onclick = () => { checkpoint(); font.design.bg = clear ? '#ffffff' : 'transparent'; draw(); scheduleSave(); renderColours(); };
    box.querySelector('.col-now').append(b);
  }      // (what is coloured is the highlighted layer: no need to name it again)
  if (typeof measureFit === 'function') measureFit('colours');      // (its height follows its content: recent colours add a row)
}
