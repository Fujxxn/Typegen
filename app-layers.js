/* Typegen app: the Layers panel of design mode: every layer top first, with show / hide, lock, play / pause, rename,
   drag to reorder, opacity, new / duplicate / delete. Y (or F7) opens it; only design mode shows it.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- layers panel ---------------- */
const LY_ICONS = {
  eye: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  eyeOff: '<path d="M2 2l12 12M6.6 3.7A6.6 6.6 0 018 3.5c4.1 0 6.5 4.5 6.5 4.5a11 11 0 01-1.9 2.4M10 12.2a6 6 0 01-2 .3C3.9 12.5 1.5 8 1.5 8a11 11 0 012.6-3"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/>',
  unlock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 014.8-1"/>',
  play: '<path d="M5 3.5l7.5 4.5L5 12.5z"/>',
  pause: '<path d="M5 3.5v9M11 3.5v9"/>',
};
const lyIcon = n => `<svg viewBox="0 0 16 16">${LY_ICONS[n]}</svg>`;
const lyList = $('#layerList');
let lyTimer = 0, lyOpacityGesture = false;

function layersSoon() { clearTimeout(lyTimer); lyTimer = setTimeout(renderLayers, 120); }

// a small picture of the layer: its media frame, or its ink fitted in
function layerThumb(l) {
  const c = document.createElement('canvas'), W = 34, H = 24, d = window.devicePixelRatio || 1;
  c.width = W * d; c.height = H * d; c.className = 'ly-thumb';
  const g = c.getContext('2d');
  g.scale(d, d);
  let bx;
  if (l.kind === 'media') bx = [l.x, l.y, l.x + l.w, l.y + l.h];
  else {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const ct of layerPath(l).cs) for (const s of ct) for (let i = 1; i + 1 < s.length; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); y0 = Math.min(y0, s[i + 1]); y1 = Math.max(y1, s[i + 1]); }
    if (x0 > x1) return c;
    bx = [x0, y0, x1, y1];
  }
  const w = Math.max(bx[2] - bx[0], 0.01), h = Math.max(bx[3] - bx[1], 0.01), k = Math.min((W - 4) / w, (H - 4) / h);
  g.translate((W - w * k) / 2 - bx[0] * k, (H - h * k) / 2 - bx[1] * k);
  g.scale(k, k);
  if (l.kind === 'media') { const src = mediaFrame(l); if (src) g.drawImage(src, l.x, l.y, l.w, l.h); }
  else { g.fillStyle = l.color || '#111111'; g.fill(layerPath(l).p, 'nonzero'); }
  return c;
}

function renderLayers() {
  clearTimeout(lyTimer);
  if (!designing() || !layout.layers.open || drag) return;
  const cur = currentLayer(), ls = font.design.layers;
  const rows = [];
  for (let i = ls.length - 1; i >= 0; i--) {
    const l = ls[i], row = document.createElement('div');
    row.className = 'ly-row' + (l === cur ? ' on' : '') + (l.visible ? '' : ' off') + (l.kind === 'ink' && l.id === font.design.active && l !== cur ? ' ink-active' : '');
    row.dataset.id = l.id;
    row.draggable = true;
    const eye = document.createElement('button');
    eye.className = 'ly-btn'; eye.innerHTML = lyIcon(l.visible ? 'eye' : 'eyeOff'); eye.title = l.visible ? 'Hide' : 'Show';
    eye.onclick = ev => { ev.stopPropagation(); setLayer(l.id, { visible: !l.visible }); };
    const name = document.createElement('span');
    name.className = 'ly-name'; name.textContent = l.name;
    name.title = (l.kind === 'ink' ? 'Drawing layer' : { image: 'Picture', anim: 'Animation', video: 'Video' }[l.media.type] + ': ' + l.media.name) + ' (double-click to rename)';
    name.ondblclick = ev => { ev.stopPropagation(); renameLayer(l, name); };
    row.append(eye, layerThumb(l), name);
    if (l.kind === 'media' && l.media.type !== 'image') {
      const play = document.createElement('button');
      play.className = 'ly-btn'; play.innerHTML = lyIcon(l.paused ? 'play' : 'pause'); play.title = l.paused ? 'Play' : 'Pause';
      play.onclick = ev => { ev.stopPropagation(); setLayer(l.id, { paused: !l.paused }, false); };
      row.append(play);
    }
    const lock = document.createElement('button');
    lock.className = 'ly-btn' + (l.locked ? ' locked' : ''); lock.innerHTML = lyIcon(l.locked ? 'lock' : 'unlock'); lock.title = l.locked ? 'Unlock' : 'Lock';
    lock.onclick = ev => { ev.stopPropagation(); setLayer(l.id, { locked: !l.locked }); };
    row.append(lock);
    row.onclick = () => { if (l.kind === 'media' && tool !== 'move') setTool('move'); selectLayer(l.id); };
    row.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/x-typegen-layer', l.id); ev.dataTransfer.effectAllowed = 'move'; row.classList.add('dragging'); });
    row.addEventListener('dragend', () => row.classList.remove('dragging'));
    row.addEventListener('dragover', ev => {
      if (![...ev.dataTransfer.types].includes('text/x-typegen-layer')) return;
      ev.preventDefault();
      const r = row.getBoundingClientRect(), above = ev.clientY < r.top + r.height / 2;
      row.classList.toggle('drop-above', above); row.classList.toggle('drop-below', !above);
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-above', 'drop-below'));
    row.addEventListener('drop', ev => {
      const id = ev.dataTransfer.getData('text/x-typegen-layer');
      if (!id) return;
      ev.preventDefault(); ev.stopPropagation();
      const r = row.getBoundingClientRect(), above = ev.clientY < r.top + r.height / 2;
      const from = layerIndex(id);
      let to = layerIndex(l.id) + (above ? 1 : 0);      // (higher in the panel = higher in the stack)
      if (from < to) to--;
      moveLayer(id, to);
    });
    rows.push(row);
  }
  lyList.replaceChildren(...rows);
  $('#lyOpacity').value = Math.round(cur.opacity * 100);
  $('#lyOpacityOut').textContent = Math.round(cur.opacity * 100) + '%';
  const i = layerIndex(cur.id);
  $('#lyUp').disabled = i >= ls.length - 1;
  $('#lyDown').disabled = i <= 0;
  renderProps();
}

function renameLayer(l, el) {
  const input = document.createElement('input');
  input.className = 'ly-rename'; input.value = l.name; input.maxLength = 40;
  el.replaceWith(input);
  input.focus(); input.select();
  let done = false;
  const finish = keep => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    if (keep && v && v !== l.name) setLayer(l.id, { name: v }); else renderLayers();
  };
  input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') finish(true); if (ev.key === 'Escape') finish(false); });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', ev => ev.stopPropagation());
}

$('#lyAdd').onclick = addInkLayer;
$('#lyPlace').onclick = () => $('#mediaIn').click();
$('#lyUp').onclick = () => { const l = currentLayer(); moveLayer(l.id, layerIndex(l.id) + 1); };
$('#lyDown').onclick = () => { const l = currentLayer(); moveLayer(l.id, layerIndex(l.id) - 1); };
$('#lyDup').onclick = () => duplicateLayer(currentLayer().id);
$('#lyDel').onclick = () => deleteLayer(currentLayer().id);
$('#lyOpacity').addEventListener('input', e => {
  const l = currentLayer();
  if (!lyOpacityGesture) { lyOpacityGesture = true; checkpoint(); }      // one undo step per drag of the slider
  l.opacity = +e.target.value / 100;
  $('#lyOpacityOut').textContent = e.target.value + '%';
  draw();
});
$('#lyOpacity').addEventListener('change', () => { lyOpacityGesture = false; scheduleSave(); });

/* ----- the selected layer's properties: icon tabs (layer, effects, adjust, transform, canvas), icon rows ----- */
// Built again with the rows (renderLayers). Every label is an icon with its word as the tooltip; every switch is an
// icon toggle. A slider or colour drag makes one undo step at its start and saves at its end.
const lyProps = $('#lyProps');
const PI = {                            // property icons, 16 x 16, drawn like the toolbar's
  look: '<circle cx="6" cy="8" r="4"/><circle cx="10" cy="8" r="4"/>',
  fx: '<path d="M8 2l1.3 3.7L13 7l-3.7 1.3L8 12l-1.3-3.7L3 7l3.7-1.3z"/>',
  adj: '<path d="M2.5 5h11M2.5 11h11"/><circle cx="6" cy="5" r="1.7" fill="var(--panel)"/><circle cx="10.5" cy="11" r="1.7" fill="var(--panel)"/>',
  tf: '<path d="M8 2v12M2 8h12M6.3 3.7L8 2l1.7 1.7M6.3 12.3L8 14l1.7-1.7M3.7 6.3L2 8l1.7 1.7M12.3 6.3L14 8l-1.7 1.7"/>',
  canvas: '<path d="M5 2v12M11 2v12M2 5h12M2 11h12"/>',
  colour: '<path d="M8 2.2c2.4 3 4 5.1 4 7.1a4 4 0 01-8 0c0-2 1.6-4.1 4-7.1z"/>',
  blend: '<circle cx="6" cy="8" r="4"/><circle cx="10" cy="8" r="4"/>',
  clip: '<path d="M5 2.5v5.5a2 2 0 002 2h5.5"/><path d="M10 7.5l2.5 2.5-2.5 2.5"/>',
  shadow: '<rect x="2.5" y="2.5" width="8" height="8" rx="1.5"/><path d="M13 5.5v7a.5.5 0 01-.5.5h-7" stroke-width="2.2" opacity=".5"/>',
  outline: '<rect x="4" y="4" width="8" height="8" rx="2"/><rect x="1.5" y="1.5" width="13" height="13" rx="3.5" stroke-dasharray="2 1.6"/>',
  opacity: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 010 11z" fill="currentColor" stroke="none"/>',
  blur: '<circle cx="8" cy="8" r="2" fill="currentColor"/><circle cx="8" cy="8" r="4.3" opacity=".55"/><circle cx="8" cy="8" r="6.3" opacity=".25"/>',
  offx: '<path d="M2.5 8h11M10.5 5l3 3-3 3"/>',
  offy: '<path d="M8 2.5v11M5 10.5l3 3 3-3"/>',
  width: '<path d="M3 4h10" stroke-width="1"/><path d="M3 8h10" stroke-width="2"/><path d="M3 12.3h10" stroke-width="3"/>',
  brightness: '<circle cx="8" cy="8" r="2.7"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/>',
  contrast: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 000 11z" fill="currentColor" stroke="none"/>',
  saturate: '<path d="M8 2.2c2.4 3 4 5.1 4 7.1a4 4 0 01-8 0c0-2 1.6-4.1 4-7.1z"/><path d="M4 9.3h8a4 4 0 01-8 0z" fill="currentColor" stroke="none"/>',
  hue: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5V8l4.2 3.6M8 8l-4.6 3"/>',
  grayscale: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 010 11z" fill="currentColor" opacity=".45" stroke="none"/>',
  invert: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M3 13L13 3v10z" fill="currentColor" stroke="none"/>',
  reset: '<path d="M3 8a5 5 0 105-5H5.5"/><path d="M7 1.5L5.2 3 7 4.5"/>',
  link: '<path d="M6.5 9.5l3-3"/><path d="M7 4.8l1-1a2.5 2.5 0 013.5 3.5l-1 1M9 11.2l-1 1a2.5 2.5 0 01-3.5-3.5l1-1"/>',
  flipx: '<path d="M8 2v12" stroke-dasharray="1.5 1.5"/><path d="M6 4L2.5 11.5H6zM10 4l3.5 7.5H10z"/>',
  flipy: '<path d="M2 8h12" stroke-dasharray="1.5 1.5"/><path d="M4 6l7.5-3.5V6zM4 10l7.5 3.5V10z"/>',
  actual: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5.8 6.2v4.3M10.2 6.2v4.3M8 7.3h.01M8 9.6h.01" stroke-width="1.6"/>',
  bg: '<path d="M3 8.5L7.5 4l5 5L8 13.5z"/><path d="M6 2.5L7.5 4"/><path d="M13.5 10.6c.8 1.2.8 2.2 0 2.5-.8-.3-.8-1.3 0-2.5z" fill="currentColor"/>',
  clear: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><path d="M2.5 2.5h3.7v3.7H2.5zM9.8 2.5h3.7v3.7H9.8zM6.2 6.2h3.6v3.6H6.2zM2.5 9.8h3.7v3.7H2.5zM9.8 9.8h3.7v3.7H9.8z" fill="currentColor" stroke="none" opacity=".55"/>',
  rulers: '<path d="M2 11.5L11.5 2 14 4.5 4.5 14z"/><path d="M5.2 8.3l1.3 1.3M7.2 6.3l1.3 1.3M9.2 4.3l1.3 1.3"/>',
  snap: '<path d="M4 2.5v5.5a4 4 0 008 0V2.5"/><path d="M4 5h2.4M9.6 5H12M6.4 2.5v5.5a1.6 1.6 0 003.2 0V2.5"/>',
};
const shortName = t => t.split(/[:(]/)[0].trim().replace(/^(Shadow|Outline) (?=\S)/, '').replace(/^./, c => c.toUpperCase());      // 'Shadow offset X' -> 'Offset X' (inside its group)
const pIcon = (name, title) => { const e = mk('span', { className: 'ly-ico', title, innerHTML: `<svg viewBox="0 0 16 16">${PI[name]}</svg>` }); e.dataset.label = shortName(title); return e; };
const LY_TABS = [['look', 'Layer: colour, blend, clipping'], ['fx', 'Effects: shadow, outline'], ['adj', 'Adjust: brightness, contrast, colour, blur'], ['tf', 'Transform: position, size, flip'], ['canvas', 'Canvas: background, rulers, snapping']];
let lyTab = 'look';
let propGesture = false;
const propStart = () => { if (!propGesture) { propGesture = true; checkpoint(); } };
const propEnd = () => { propGesture = false; scheduleSave(); layersSoon(); };
const propDone = () => { draw(); scheduleSave(); renderLayers(); };
function mk(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }
const pRow = (icon, title, ...controls) => mk('div', { className: 'ly-prow' }, pIcon(icon, title), ...controls);
function pSlider(icon, title, min, max, step, get, set, fmt = v => String(v)) {
  const input = mk('input', { type: 'range', min, max, step, value: get(), title }), out = mk('output', { textContent: fmt(get()) });
  input.setAttribute('aria-label', title);
  input.addEventListener('input', () => { propStart(); set(+input.value); out.textContent = fmt(+input.value); draw(); });
  input.addEventListener('change', propEnd);
  return pRow(icon, title, input, out);
}
function pColor(get, set, title) {
  const input = mk('input', { type: 'color', value: get(), title });
  input.setAttribute('aria-label', title);
  input.addEventListener('input', () => { propStart(); set(input.value); draw(); });
  input.addEventListener('change', propEnd);
  return input;
}
// an icon switch. undoable: false for view settings (rulers, snapping), which are not part of the drawing
function pToggle(icon, title, get, set, disabled, undoable = true) {
  const b = mk('button', { className: 'ly-tog' + (get() ? ' on' : ''), title, disabled: !!disabled, innerHTML: `<svg viewBox="0 0 16 16">${PI[icon]}</svg>` });
  b.dataset.label = shortName(title);
  b.setAttribute('aria-label', title); b.setAttribute('aria-pressed', get() ? 'true' : 'false');
  b.onclick = () => { if (undoable) checkpoint(); set(!get()); propDone(); };
  return b;
}
const pAction = (icon, title, run) => { const b = mk('button', { className: 'ly-tog', title, innerHTML: `<svg viewBox="0 0 16 16">${PI[icon]}</svg>`, onclick: run }); b.setAttribute('aria-label', title); b.dataset.label = shortName(title); return b; };
function pSelect(icon, title, opts, get, set) {
  const sel = mk('select', { title }, ...opts.map(([v, t]) => mk('option', { value: v, textContent: t })));
  sel.value = get(); sel.setAttribute('aria-label', title);
  sel.addEventListener('change', () => { checkpoint(); set(sel.value); propDone(); });
  return pRow(icon, title, sel);
}
function pNum(label, title, get, set) {
  const input = mk('input', { type: 'number', step: 1, value: get(), title });
  input.setAttribute('aria-label', title);
  input.addEventListener('change', () => { const v = +input.value; if (!Number.isFinite(v)) return renderLayers(); checkpoint(); set(v); propDone(); });
  input.addEventListener('keydown', ev => { if (ev.key === 'Enter') input.blur(); });
  return mk('label', { className: 'ly-num' }, mk('span', { textContent: label }), input);
}
const tools = (...b) => mk('div', { className: 'ly-tools' }, ...b.filter(Boolean));
// the layer's effect object, created from its defaults the first time it is set
const fxOf = (l, key, def) => (l[key] = { ...def, ...l[key] });
const pxOf = v => Math.round(v * Z100) + 'px';
const pct = v => v + '%';

function renderProps() {
  const l = currentLayer(), ink = l.kind === 'ink';
  const tabs = LY_TABS.filter(([k]) => k !== 'tf' || !ink);
  if (!tabs.some(([k]) => k === lyTab)) lyTab = 'look';
  const strip = mk('div', { className: 'ly-tabs', role: 'tablist' }, ...tabs.map(([k, title]) => {
    const b = mk('button', { className: 'ly-tab' + (k === lyTab ? ' on' : ''), title, innerHTML: `<svg viewBox="0 0 16 16">${PI[k]}</svg>` });
    b.dataset.tab = k; b.dataset.label = shortName(title); b.setAttribute('role', 'tab'); b.setAttribute('aria-label', title); b.setAttribute('aria-selected', k === lyTab ? 'true' : 'false');
    b.onclick = () => { lyTab = k; renderProps(); };
    return b;
  }));
  const body = [];
  if (lyTab === 'look') {
    if (ink) body.push(pRow('colour', 'Ink colour', pColor(() => l.color || '#111111', v => { l.color = v; }, 'Ink colour')));
    body.push(pSelect('blend', 'Blend mode', BLENDS, () => l.blend || 'source-over', v => { if (v === 'source-over') delete l.blend; else l.blend = v; }));
    body.push(tools(pToggle('clip', 'Clip to the layer below: show only inside it (a picture, GIF or video inside your lettering)', () => !!l.clip, v => { if (v) l.clip = true; else delete l.clip; }, layerIndex(l.id) === 0)));
  } else if (lyTab === 'fx') {
    const sh = layerShadow(l), ol = layerOutline(l), S = () => fxOf(l, 'shadow', SHADOW_DEF), O = () => fxOf(l, 'outline', OUTLINE_DEF);
    body.push(tools(pToggle('shadow', 'Drop shadow', () => sh.on, v => { S().on = v; }), ink && pToggle('outline', 'Outline', () => ol.on, v => { O().on = v; })));
    if (sh.on) body.push(mk('div', { className: 'ly-group', title: 'Drop shadow' },
      pRow('colour', 'Shadow colour', pColor(() => sh.color, v => { S().color = v; }, 'Shadow colour')),
      pSlider('opacity', 'Shadow opacity', 0, 100, 1, () => Math.round(sh.opacity * 100), v => { S().opacity = v / 100; }, pct),
      pSlider('blur', 'Shadow blur', 0, 3, 0.02, () => sh.blur, v => { S().blur = v; }, pxOf),
      pSlider('offx', 'Shadow offset X', -2, 2, 0.02, () => sh.x, v => { S().x = v; }, pxOf),
      pSlider('offy', 'Shadow offset Y', -2, 2, 0.02, () => sh.y, v => { S().y = v; }, pxOf)));
    if (ink && ol.on) body.push(mk('div', { className: 'ly-group', title: 'Outline' },
      pRow('colour', 'Outline colour', pColor(() => ol.color, v => { O().color = v; }, 'Outline colour')),
      pSlider('width', 'Outline width', 0.02, 2, 0.02, () => ol.width, v => { O().width = v; }, pxOf)));
  } else if (lyTab === 'adj') {
    const a = layerAdj(l), adj = (k, title, min, max, step, fmt) => pSlider(k, title, min, max, step, () => a[k], v => { fxOf(l, 'adj', ADJ_DEF)[k] = v; }, fmt);
    body.push(tools(pAction('reset', 'Reset adjustments', () => { if (!l.adj) return; checkpoint(); delete l.adj; propDone(); })));
    body.push(adj('brightness', 'Brightness', 0, 200, 1, pct), adj('contrast', 'Contrast', 0, 200, 1, pct), adj('saturate', 'Saturation', 0, 200, 1, pct),
      adj('hue', 'Hue', -180, 180, 1, v => v + '°'), adj('blur', 'Blur', 0, 2, 0.02, pxOf), adj('grayscale', 'Greyscale', 0, 100, 1, pct), adj('invert', 'Invert', 0, 100, 1, pct));
  } else if (lyTab === 'tf') {
    const m = l.media;
    body.push(mk('div', { className: 'ly-grid' },
      pNum('X', 'X position (px)', () => Math.round(l.x * Z100), v => { l.x = v / Z100; }), pNum('Y', 'Y position (px)', () => Math.round(l.y * Z100), v => { l.y = v / Z100; }),
      pNum('W', 'Width (px)', () => Math.round(l.w * Z100), v => { const w = Math.max(1, v) / Z100; if (ui.keepAspect !== false) l.h *= w / l.w; l.w = w; }),
      pNum('H', 'Height (px)', () => Math.round(l.h * Z100), v => { const h = Math.max(1, v) / Z100; if (ui.keepAspect !== false) l.w *= h / l.h; l.h = h; })));
    body.push(tools(
      pToggle('link', 'Keep proportions', () => ui.keepAspect !== false, v => { ui.keepAspect = v; }, false, false),
      pToggle('flipx', 'Flip horizontally', () => !!l.flipX, v => { if (v) l.flipX = true; else delete l.flipX; }),
      pToggle('flipy', 'Flip vertically', () => !!l.flipY, v => { if (v) l.flipY = true; else delete l.flipY; }),
      pAction('actual', `Actual size: ${m.pw} × ${m.ph} px`, () => { checkpoint(); const cx = l.x + l.w / 2, cy = l.y + l.h / 2; l.w = m.pw / Z100; l.h = m.ph / Z100; l.x = cx - l.w / 2; l.y = cy - l.h / 2; propDone(); })));
  } else {
    const bg = font.design.bg || '#ffffff', clear = bg === 'transparent';
    body.push(pRow('bg', 'Canvas background (exported with the PNG)', pColor(() => clear ? '#ffffff' : bg, v => { font.design.bg = v; }, 'Canvas background')));
    body.push(tools(
      pToggle('clear', 'Transparent background (a checkerboard on screen; the PNG export leaves it empty)', () => clear, v => { font.design.bg = v ? 'transparent' : '#ffffff'; }),
      pToggle('rulers', 'Rulers (Shift R)', () => !!ui.rulers, v => setDesignUI({ rulers: v }), false, false),
      pToggle('snap', 'Snap to layers (hold Alt while dragging to move freely)', () => ui.snap !== false, v => setDesignUI({ snap: v }), false, false)));
  }
  lyProps.replaceChildren(strip, mk('div', { className: 'ly-pbody' }, ...body));
}
