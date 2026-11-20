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

/* ----- the selected layer's properties: colour, blend, clipping, effects, adjustments, transform; the canvas ----- */
// Built again with the rows (renderLayers). A slider or colour drag makes one undo step at its start and saves at its end.
const lyProps = $('#lyProps');
const lyOpen = { fx: false, adj: false, tf: true, canvas: false };       // which sections are unfolded (this session)
let propGesture = false;
const propStart = () => { if (!propGesture) { propGesture = true; checkpoint(); } };
const propEnd = () => { propGesture = false; scheduleSave(); layersSoon(); };
const propDone = () => { draw(); scheduleSave(); renderLayers(); };
function mk(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }
const pRow = (label, ...controls) => mk('div', { className: 'row' }, mk('span', { textContent: label }), ...controls);
function pSlider(label, min, max, step, get, set, fmt = v => String(v)) {
  const input = mk('input', { type: 'range', min, max, step, value: get() }), out = mk('output', { textContent: fmt(get()) });
  input.addEventListener('input', () => { propStart(); set(+input.value); out.textContent = fmt(+input.value); draw(); });
  input.addEventListener('change', propEnd);
  return pRow(label, input, out);
}
function pColor(get, set, title) {
  const input = mk('input', { type: 'color', value: get(), title: title || 'Colour' });
  input.addEventListener('input', () => { propStart(); set(input.value); draw(); });
  input.addEventListener('change', propEnd);
  return input;
}
// undoable: false for view settings (rulers, snapping), which are not part of the drawing
function pCheck(label, get, set, disabled, title, undoable = true) {
  const input = mk('input', { type: 'checkbox', checked: get(), disabled: !!disabled });
  input.addEventListener('change', () => { if (undoable) checkpoint(); set(input.checked); propDone(); });
  return mk('label', { className: 'row check', title: title || '' }, input, mk('span', { textContent: label }));
}
function pSelect(label, opts, get, set) {
  const sel = mk('select', {}, ...opts.map(([v, t]) => mk('option', { value: v, textContent: t })));
  sel.value = get();
  sel.addEventListener('change', () => { checkpoint(); set(sel.value); propDone(); });
  return pRow(label, sel);
}
function pNum(label, get, set) {
  const input = mk('input', { type: 'number', step: 1, value: get() });
  input.addEventListener('change', () => { const v = +input.value; if (!Number.isFinite(v)) return renderLayers(); checkpoint(); set(v); propDone(); });
  input.addEventListener('keydown', ev => { if (ev.key === 'Enter') input.blur(); });
  return mk('label', { className: 'ly-num' }, mk('span', { textContent: label }), input);
}
const pBtn = (text, title, run) => mk('button', { className: 'ly-pbtn', textContent: text, title, onclick: run });
function pSection(key, title, rows) {
  const d = mk('details', { className: 'ly-sec', open: lyOpen[key] }, mk('summary', { textContent: title }), ...rows.filter(Boolean));
  d.addEventListener('toggle', () => { lyOpen[key] = d.open; });
  return d;
}
// the layer's effect object, created from its defaults the first time it is set
const fxOf = (l, key, def) => (l[key] = { ...def, ...l[key] });
const pxOf = v => Math.round(v * Z100) + ' px';

function renderProps() {
  const l = currentLayer(), ink = l.kind === 'ink', out = [];
  out.push(mk('div', { className: 'ly-phead', textContent: (ink ? 'Drawing layer' : { image: 'Picture', anim: 'Animation', video: 'Video' }[l.media.type]) + ' · ' + l.name }));
  if (ink) out.push(pRow('Colour', pColor(() => l.color || '#111111', v => { l.color = v; }, 'Ink colour of this layer')));
  out.push(pSelect('Blend', BLENDS, () => l.blend || 'source-over', v => { if (v === 'source-over') delete l.blend; else l.blend = v; }));
  out.push(pCheck('Clip to the layer below', () => !!l.clip, v => { if (v) l.clip = true; else delete l.clip; }, layerIndex(l.id) === 0,
    'Show this layer only inside the layer below it (put a picture, GIF or video inside your lettering)'));
  if (!ink) {
    const m = l.media;
    out.push(pSection('tf', 'Transform', [
      mk('div', { className: 'ly-grid' },
        pNum('X', () => Math.round(l.x * Z100), v => { l.x = v / Z100; }), pNum('Y', () => Math.round(l.y * Z100), v => { l.y = v / Z100; }),
        pNum('W', () => Math.round(l.w * Z100), v => { const w = Math.max(1, v) / Z100; if (ui.keepAspect !== false) l.h *= w / l.w; l.w = w; }),
        pNum('H', () => Math.round(l.h * Z100), v => { const h = Math.max(1, v) / Z100; if (ui.keepAspect !== false) l.w *= h / l.h; l.h = h; })),
      pCheck('Keep proportions', () => ui.keepAspect !== false, v => { ui.keepAspect = v; }, false, '', false),
      mk('div', { className: 'ly-pbtns' },
        pBtn('Flip ↔', 'Flip horizontally', () => { checkpoint(); if (l.flipX) delete l.flipX; else l.flipX = true; propDone(); }),
        pBtn('Flip ↕', 'Flip vertically', () => { checkpoint(); if (l.flipY) delete l.flipY; else l.flipY = true; propDone(); }),
        pBtn('1:1', `Actual size: ${m.pw} × ${m.ph} px`, () => { checkpoint(); const cx = l.x + l.w / 2, cy = l.y + l.h / 2; l.w = m.pw / Z100; l.h = m.ph / Z100; l.x = cx - l.w / 2; l.y = cy - l.h / 2; propDone(); })),
    ]));
  }
  const sh = layerShadow(l), ol = layerOutline(l);
  out.push(pSection('fx', 'Effects', [
    pCheck('Drop shadow', () => sh.on, v => { fxOf(l, 'shadow', SHADOW_DEF).on = v; }),
    sh.on && pRow('Colour', pColor(() => sh.color, v => { fxOf(l, 'shadow', SHADOW_DEF).color = v; }, 'Shadow colour')),
    sh.on && pSlider('Opacity', 0, 100, 1, () => Math.round(sh.opacity * 100), v => { fxOf(l, 'shadow', SHADOW_DEF).opacity = v / 100; }, v => v + '%'),
    sh.on && pSlider('Blur', 0, 3, 0.02, () => sh.blur, v => { fxOf(l, 'shadow', SHADOW_DEF).blur = v; }, pxOf),
    sh.on && pSlider('Offset X', -2, 2, 0.02, () => sh.x, v => { fxOf(l, 'shadow', SHADOW_DEF).x = v; }, pxOf),
    sh.on && pSlider('Offset Y', -2, 2, 0.02, () => sh.y, v => { fxOf(l, 'shadow', SHADOW_DEF).y = v; }, pxOf),
    ink && pCheck('Outline', () => ol.on, v => { fxOf(l, 'outline', OUTLINE_DEF).on = v; }),
    ink && ol.on && pRow('Colour', pColor(() => ol.color, v => { fxOf(l, 'outline', OUTLINE_DEF).color = v; }, 'Outline colour')),
    ink && ol.on && pSlider('Width', 0.02, 2, 0.02, () => ol.width, v => { fxOf(l, 'outline', OUTLINE_DEF).width = v; }, pxOf),
  ]));
  const a = layerAdj(l), adj = (k, label, min, max, step, fmt) => pSlider(label, min, max, step, () => a[k], v => { fxOf(l, 'adj', ADJ_DEF)[k] = v; }, fmt);
  out.push(pSection('adj', 'Adjust', [
    adj('brightness', 'Brightness', 0, 200, 1, v => v + '%'),
    adj('contrast', 'Contrast', 0, 200, 1, v => v + '%'),
    adj('saturate', 'Saturation', 0, 200, 1, v => v + '%'),
    adj('hue', 'Hue', -180, 180, 1, v => v + '°'),
    adj('blur', 'Blur', 0, 2, 0.02, pxOf),
    adj('grayscale', 'Greyscale', 0, 100, 1, v => v + '%'),
    adj('invert', 'Invert', 0, 100, 1, v => v + '%'),
    mk('div', { className: 'ly-pbtns' }, pBtn('Reset', 'Back to no adjustment', () => { if (!l.adj) return; checkpoint(); delete l.adj; propDone(); })),
  ]));
  const bg = font.design.bg || '#ffffff', clear = bg === 'transparent';
  out.push(pSection('canvas', 'Canvas', [
    pRow('Background', pColor(() => clear ? '#ffffff' : bg, v => { font.design.bg = v; }, 'Canvas background (exported with the PNG)')),
    pCheck('Transparent background', () => clear, v => { font.design.bg = v ? 'transparent' : '#ffffff'; }, false, 'A checkerboard on screen; the PNG export leaves it empty'),
    pCheck('Rulers', () => !!ui.rulers, v => setDesignUI({ rulers: v }), false, 'Shift R', false),
    pCheck('Snap to layers', () => ui.snap !== false, v => setDesignUI({ snap: v }), false, 'Pictures snap to other layers and the origin while dragged (hold Alt to drag freely)', false),
  ]));
  lyProps.replaceChildren(...out);
}
