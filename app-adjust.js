/* Typegen app: adjustment layers (design mode): a layer that changes the colours of everything below it, and nothing on
   the layers themselves. The same fifteen adjustments as Photoshop's panel, by the same names (adjust.js, TGAdjust).
   An adjustment layer is a drawing layer with no drawing and `l.adjust = { type, ...settings }`, so every layer operation
   works on it; it always has a layer mask to paint where it works (app-layermask.js). Clipped, it changes only the layer
   it is clipped to; in a group whose blend is not Pass Through, only the group; on an artboard, only that artboard.
   Drawn by adjustPaint (drawItems, app-design.js): the graphics card on screen (adjust-gpu.js), the processor for exports.
   Its settings are in Properties. Drawing with one selected goes on a drawing layer above it.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js adjust */
'use strict';
// (saved as an ink layer with `adjust`; a kind of its own to the registry, app-kinds.js)
defineKind('adjust', { noun: 'Adjustment layer', base: 'Adjustment', letter: 'L', box: false, read: KINDS.ink.read, write: KINDS.ink.write, copy: KINDS.ink.copy });

/* ---------------- drawing one ---------------- */
// the colours of canvas c so far, through the adjustment, put back over themselves (never past what is there)
function adjustPaint(c, l, forExport) {
  const src = c.canvas, blend = l.blend && l.blend !== 'source-over' ? l.blend : '', mask = maskOn(l);
  if (!src.width || !src.height) return;
  const cpu = adj => {
    const d = c.getImageData(0, 0, src.width, src.height);
    if (adj) TGAdjust.apply(adj, d.data);
    for (let i = 3, p = d.data; i < p.length; i += 4) p[i] = 255;
    const o = document.createElement('canvas'); o.width = src.width; o.height = src.height;
    o.getContext('2d').putImageData(d, 0, 0);
    return o;
  };
  const run = adj => (!forExport && TGAdjustGpu.run(src, adj)) || cpu(adj);
  let out;
  try {
    if (!blend && !mask) out = run(l.adjust);
    else {
      const t = scratchFor(c, 3);
      t.setTransform(1, 0, 0, 1, 0, 0);
      const own = blendOwn(l);
      if (blend) { t.drawImage(run(null), 0, 0); if (!own) t.globalCompositeOperation = blend; }
      if (own) blendPaint(t, own, S => { S.setTransform(1, 0, 0, 1, 0, 0); S.drawImage(run(l.adjust), 0, 0); }, { forExport });
      else t.drawImage(run(l.adjust), 0, 0);
      if (mask) { t.globalCompositeOperation = 'destination-in'; t.drawImage(maskCanvas(c, l, forExport), 0, 0); }
      out = t.canvas;
    }
  } catch (e) { return; }      // (a canvas that cannot be read back: drawn unadjusted)
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0); c.filter = 'none'; c.shadowColor = 'transparent';
  c.globalCompositeOperation = 'source-atop'; c.globalAlpha *= l.opacity;
  c.drawImage(out, 0, 0);
  c.restore();
}

/* ---------------- making one ---------------- */
const ADJ_ICON = '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 010 11z" fill="currentColor"/>';
// Photoshop's order in its menu, with its gaps
const ADJ_ORDER = ['brightnessContrast', 'levels', 'curves', 'exposure', null, 'vibrance', 'hueSaturation', 'colorBalance', 'blackAndWhite', 'photoFilter', 'channelMixer', null, 'invert', 'posterization', 'thresholdClassEvent', 'gradientMapClass', 'selectiveColor'];
defineLook('workOnly', { raster: 'keep', clean: v => (v === true ? true : undefined) });      // (the work below it, not the paper: drawTop, app-design.js)
function newAdjust(type) {
  const adj = TGAdjust.create(type);
  if (!adj) return;
  checkpoint();
  const names = new Set(font.design.layers.map(l => l.name)), base = TGAdjust.TYPES[type].name;
  let n = 1;
  while (names.has(base + ' ' + n)) n++;
  const l = { ...newInkLayer(base + ' ' + n), adjust: adj, userMask: lmNew('reveal'), workOnly: true }, cur = currentLayer();
  if (cur.board) l.board = cur.board;
  if (cur.clip && cur.adjust) l.clip = true;
  insertLayer(l);
  font.design.active = l.id; designSel = null;
  togglePanel('props', true);
  renderLayers(); draw(); scheduleSave();
  return l;
}
const adjustMenuItems = () => ADJ_ORDER.map(t => (t ? { label: TGAdjust.TYPES[t].name + '…', run: () => newAdjust(t) } : 'sep'));
// a drawing tool with an adjustment layer in hand: the ink goes on a drawing layer above it
function inkOffAdjust() {
  const l = designInk();
  if (!l.adjust) return;
  const ls = font.design.layers, i = ls.indexOf(l), next = ls[i + 1];
  let up = next && isInk(next) && next.visible && !next.locked && next.group === l.group ? next : null;
  if (!up) { inkCheckpoint(); up = newInkLayer(layerName('ink')); if (l.group) up.group = l.group; if (l.board) up.board = l.board; ls.splice(i + 1, 0, up); toast('Drawing on a new layer above ' + l.name); }
  font.design.active = up.id; designSel = null;
  renderLayers(); scheduleSave();
}

/* ---------------- its settings, in Properties ---------------- */
const adjUi = { ch: 'rgb', range: 'mi', sel: 'reds', mix: 'r', pt: -1 };      // what part of it is shown (this session)
const adjSeg = (opts, get, set) => mk('div', { className: 'adj-seg' }, ...opts.map(([v, name]) => { const b = mk('button', { type: 'button', textContent: name, className: get() === v ? 'on' : '' }); b.setAttribute('aria-pressed', get() === v ? 'true' : 'false'); b.onclick = () => { set(v); renderProps(); }; return b; }));
function adjProps(l) {
  const a = l.adjust, T = TGAdjust.TYPES[a.type], rows = [];
  const live = k => layerById(l.id) && layerById(l.id).adjust;
  const slider = ([k, name, lo, hi, d, unit], o) => {
    const fine = hi - lo <= 12, step = fine ? 0.01 : 1;
    return pSlider('', name, lo, hi, step, () => o[k], v => { o[k] = v; }, v => (fine ? Math.round(v * 100) / 100 : Math.round(v)) + unit, d);      // (d: where a double-click on its name puts it back)
  };
  const flag = ([k, name]) => { const i = mk('input', { type: 'checkbox', checked: !!a[k] }); i.onchange = () => { checkpoint(); a[k] = i.checked; propDone(); }; return mk('label', { className: 'adj-flag' }, i, mk('span', { textContent: name })); };
  const color = ([k, name]) => pRow('', name, pColor(() => a[k], v => { a[k] = v; }, name));
  const CH = [['rgb', 'RGB'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']];
  if (a.type === 'levels') rows.push(adjSeg(CH, () => adjUi.ch, v => { adjUi.ch = v; }), ...T.set.map(s => slider(s, a.ch[adjUi.ch])));
  else if (a.type === 'curves') rows.push(adjSeg(CH, () => adjUi.ch, v => { adjUi.ch = v; adjUi.pt = -1; }), adjCurve(l));
  else if (a.type === 'colorBalance') rows.push(adjSeg([['sh', 'Shadows'], ['mi', 'Midtones'], ['hi', 'Highlights']], () => adjUi.range, v => { adjUi.range = v; }), ...T.set.filter(s => s[0].startsWith(adjUi.range)).map(s => slider([s[0], s[1].split(': ')[1].replace(/^./, c => c.toUpperCase()), ...s.slice(2)], a)));
  else if (a.type === 'channelMixer') rows.push(...(a.monochrome ? [] : [adjSeg([['r', 'Red'], ['g', 'Green'], ['b', 'Blue']], () => adjUi.mix, v => { adjUi.mix = v; })]), ...T.set.filter(s => s[0][0] === (a.monochrome ? 'r' : adjUi.mix)).map(s => slider([s[0], s[1].split(': ')[1].replace(/^./, c => c.toUpperCase()), ...s.slice(2)], a)));
  else if (a.type === 'selectiveColor') {
    const opts = ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas', 'whites', 'neutrals', 'blacks'].map(v => [v, v[0].toUpperCase() + v.slice(1)]), sel = mk('select', { title: 'Colours' }, ...opts.map(([v, t]) => mk('option', { value: v, textContent: t })));
    sel.value = adjUi.sel; sel.setAttribute('aria-label', 'Colours'); sel.onchange = () => { adjUi.sel = sel.value; renderProps(); };
    rows.push(pRow('', 'Colours', sel), ...T.set.filter(s => s[0].slice(0, -1) === adjUi.sel).map(s => slider([s[0], s[1].split(': ')[1].replace(/^./, c => c.toUpperCase()), ...s.slice(2)], a)));
  } else rows.push(...T.set.map(s => slider(s, a)));
  for (const c of T.colors || []) if (c[0] !== 'tint' || a.useTint) rows.push(color(c));
  for (const f of T.flags || []) rows.push(flag(f));
  // (on no artboard: the paper round the work as well, or the work alone; one answer for the canvas, as they all lie on one paper)
  const paper = paperAdjusts(layerTree());
  if (paper.includes(l)) {
    const i = mk('input', { type: 'checkbox', checked: !paper.every(o => o.workOnly) });
    i.onchange = () => { checkpoint(); for (const o of paperAdjusts(layerTree())) if (i.checked) delete o.workOnly; else o.workOnly = true; propDone(); };
    rows.push(mk('label', { className: 'adj-flag', title: 'The canvas colour too, on screen and in exports. Off: only what is drawn below it' }, i, mk('span', { textContent: 'Change the paper too' })));
  }
  const reset = mk('button', { type: 'button', className: 'ly-pbtn', textContent: 'Reset', title: 'Back to its first settings' });
  reset.onclick = () => { const was = TGAdjust.create(a.type); if (JSON.stringify(was) === JSON.stringify(layerById(l.id).adjust)) return; checkpoint(); layerById(l.id).adjust = was; adjUi.pt = -1; propDone(); };
  // (B with an adjustment in hand draws on a new layer: that its mask is what a brush is for was nowhere to be read)
  const part = mk('button', { type: 'button', className: 'ly-pbtn', textContent: 'Paint its mask', title: 'Brush over the parts of the picture it should leave as they were' });
  part.onclick = () => { const o = layerById(l.id); if (!o.userMask) lmAdd(o, 'reveal'); else lmStart(o); };
  rows.push(mk('div', { className: 'ly-pbtns' }, part, reset));
  return mk('section', { className: 'ly-sec2 adj-sec' }, mk('div', { className: 'adj-head', innerHTML: lmSvg(ADJ_ICON) }, mk('span', { textContent: T.name })), mk('div', { className: 'ly-pbody' }, ...rows));
}
// the curve: click adds a point, drag moves one, dragged off the box (or Delete) takes it away
function adjCurve(l) {
  const S = 196, d = window.devicePixelRatio || 1, c = mk('canvas', { className: 'adj-curve', tabIndex: 0, title: 'Click to add a point, drag to move one, drag it out to remove it. Arrow keys move the point picked' });
  c.width = c.height = S * d; c.setAttribute('aria-label', 'Curve');
  const pts = () => layerById(l.id).adjust.ch[adjUi.ch], col = { rgb: '#fff', r: '#ff6b6b', g: '#5bd67a', b: '#6ba8ff' }[adjUi.ch];
  // the point picked, in numbers, as Photoshop's Input and Output: both can be typed
  const say = mk('span', { className: 'adj-hint' }), num = (name, k) => {
    const i = mk('input', { type: 'number', min: 0, max: 255, title: name + ' of the point picked, 0 to 255' }); i.setAttribute('aria-label', name);
    i.onchange = () => {
      const P = pts().map(p => p.slice()), n = adjUi.pt, v = Math.round(+i.value);
      if (i.value === '' || !P[n] || !Number.isFinite(v)) return paint();
      P[n][k] = k ? clamp(v, 0, 255) : clamp(v, n ? P[n - 1][0] + 1 : 0, n < P.length - 1 ? P[n + 1][0] - 1 : 255);
      if (P[n][k] !== pts()[n][k]) { checkpoint(); put(P); scheduleSave(); } else paint();
    };
    i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); else if (e.key === 'Escape') { e.stopPropagation(); paint(); i.blur(); } });
    return i;
  };
  const inp = num('Input', 0), outp = num('Output', 1), io = [mk('label', {}, 'Input', inp), mk('label', {}, 'Output', outp)];
  const paint = () => {
    const on = pts()[adjUi.pt];
    for (const e of io) e.hidden = !on;
    say.hidden = !!on; say.textContent = pts().length > 2 ? 'Click a point to set it in numbers' : 'Click the line to add a point';
    if (on) { inp.value = on[0]; outp.value = on[1]; }
    const g = c.getContext('2d'), P = pts(), f = TGAdjust.curveFn(P, (layerById(l.id) || l).adjust.spline === 'natural'), X = v => v / 255 * S, Y = v => S - v / 255 * S;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, S, S);
    g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1; g.beginPath();
    for (let i = 1; i < 4; i++) { g.moveTo(i * S / 4, 0); g.lineTo(i * S / 4, S); g.moveTo(0, i * S / 4); g.lineTo(S, i * S / 4); }
    g.moveTo(0, S); g.lineTo(S, 0); g.stroke();
    g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath();
    for (let i = 0; i <= S; i++) { const y = S - f(i / S) * S; if (i) g.lineTo(i, y); else g.moveTo(i, y); }
    g.stroke();
    P.forEach((p, i) => { g.beginPath(); g.rect(X(p[0]) - 3, Y(p[1]) - 3, 6, 6); g.fillStyle = i === adjUi.pt ? col : '#222'; g.fill(); g.strokeStyle = col; g.stroke(); });
  };
  const put = P => { layerById(l.id).adjust.ch[adjUi.ch] = P; paint(); draw(); };
  c.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault(); c.focus(); c.setPointerCapture(e.pointerId);
    const r = c.getBoundingClientRect(), at = ev => [Math.round(clamp((ev.clientX - r.left) / r.width * 255, 0, 255)), Math.round(clamp(255 - (ev.clientY - r.top) / r.height * 255, 0, 255))];
    const a = at(e), P0 = pts().map(p => p.slice()), was = pts();
    let i = P0.findIndex(p => Math.hypot(p[0] - a[0], p[1] - a[1]) < 12);
    if (i < 0 && P0.length >= 14) return;
    propStart();
    if (i < 0) { P0.push(a); P0.sort((p, q) => p[0] - q[0]); i = P0.indexOf(a); put(P0.filter((p, k) => !k || p[0] > P0[k - 1][0])); i = pts().findIndex(p => p[0] === a[0]); }
    adjUi.pt = i; paint();
    const base = pts().map(p => p.slice()), end = i === 0 || i === base.length - 1;
    const move = ev => {
      const q = at(ev), out = !end && (ev.clientX < r.left - 24 || ev.clientX > r.right + 24 || ev.clientY < r.top - 24 || ev.clientY > r.bottom + 24), P = base.map(p => p.slice());
      if (out) { P.splice(i, 1); adjUi.pt = -1; } else { adjUi.pt = i; P[i] = [clamp(q[0], i ? P[i - 1][0] + 1 : 0, i < P.length - 1 ? P[i + 1][0] - 1 : 255), q[1]]; }
      put(P);
    };
    // (Esc in the middle of a drag: the curve as it was before the press)
    const esc = ev => { if (ev.key !== 'Escape') return; ev.preventDefault(); ev.stopImmediatePropagation(); adjUi.pt = -1; put(was); up(); };
    const up = () => { removeEventListener('keydown', esc, true); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); propEnd(); };
    addEventListener('keydown', esc, true);
    c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  });
  c.addEventListener('keydown', e => {
    const P = pts().map(p => p.slice()), i = adjUi.pt, m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (i < 0 || !P[i]) return;
    if (m) { e.preventDefault(); e.stopPropagation(); const k = e.shiftKey ? 10 : 1; checkpoint(); P[i] = [clamp(P[i][0] + m[0] * k, i ? P[i - 1][0] + 1 : 0, i < P.length - 1 ? P[i + 1][0] - 1 : 255), clamp(P[i][1] + m[1] * k, 0, 255)]; put(P); scheduleSave(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && i > 0 && i < P.length - 1) { e.preventDefault(); e.stopPropagation(); checkpoint(); P.splice(i, 1); adjUi.pt = -1; put(P); scheduleSave(); }
  });
  paint();
  return mk('div', { className: 'adj-curves' }, c, mk('div', { className: 'adj-io' }, say, ...io));
}
