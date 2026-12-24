/* Typegen app: the Gradient tool's settings, set before dragging, as Photoshop's (design mode).
   - The options bar (#gradToolBar, while the tool is in hand): the gradient (a click opens the Gradient Editor, the caret
     its presets), Live or Classic, the five styles, mode, opacity, reverse.
   - The Gradient Editor (#gradDlg, a glass window): presets (built in and saved), a name and
     New (saves a preset), Smooth, the bar with opacity stops over it and colour stops under it (click to add one, drag it,
     drag it off to delete it, double-click a colour stop for its colour), the midpoints of the stop in hand, the stop's
     own fields. OK keeps, Cancel / Esc puts back.
   What a drag does with them (gradDown… in app-vector.js): the selected shape's fill; a new gradient fill layer (Live;
   its opacity and mode the layer's); a still picture's pixels (Classic: a new picture file, inside a pixel selection,
   keeping its transparent pixels when they are locked); a fill layer clipped to a layer whose transparent pixels are
   locked (app-alphalock.js).
   Settings and saved presets are kept in this browser (localStorage typegen.gradient.v1).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js gradtool */
'use strict';

/* ---------------- the settings ---------------- */
const GRAD_KEY = 'typegen.gradient.v1';
// built-in presets: [name, colour stops [at, hex | 'fg'], opacity stops [at, opacity]]; 'fg' is the current colour
const GT_PRESETS = [
  ['Foreground to Background', [[0, 'fg'], [1, '#ffffff']]],
  ['Foreground to Transparent', [[0, 'fg'], [1, 'fg']], [[0, 1], [1, 0]]],
  ['Black, White', [[0, '#000000'], [1, '#ffffff']]],
  ['Spectrum', [[0, '#ff0000'], [0.17, '#ffff00'], [0.33, '#00ff00'], [0.5, '#00ffff'], [0.67, '#0000ff'], [0.83, '#ff00ff'], [1, '#ff0000']]],
  ['Chrome', [[0, '#294e74'], [0.45, '#ffffff'], [0.5, '#36230f'], [0.62, '#b8822e'], [1, '#ffffff']]],
  ['Copper', [[0, '#974a1d'], [0.4, '#fbd8c5'], [0.75, '#6c2e15'], [1, '#f2c7a7']]],
  ['Gold', [[0, '#8a6e2f'], [0.3, '#f3e28c'], [0.55, '#b88a2d'], [0.8, '#fff3b0'], [1, '#7a5a1c']]],
  ['Violet, Orange', [[0, '#290a59'], [1, '#ff7c00']]],
  ['Blue, Red, Yellow', [[0, '#0a00b2'], [0.5, '#ff0000'], [1, '#fffc00']]],
  ['Sunset', [[0, '#3a1c71'], [0.5, '#d76d77'], [1, '#ffaf7b']]],
  ['Neon', [[0, '#00f0ff'], [0.5, '#7a00ff'], [1, '#ff00c8']]],
  ['White to Transparent', [[0, '#ffffff'], [1, '#ffffff']], [[0, 1], [1, 0]]],
];
const GT_STYLES = [['linear', 'Linear'], ['radial', 'Radial'], ['angle', 'Angle'], ['reflected', 'Reflected'], ['diamond', 'Diamond']];
const gtFg = () => (typeof recentColours !== 'undefined' && recentColours[0]) || (font.design && font.design.swatches && font.design.swatches[0]) || '#111111';
const gtR = v => Math.round(v * 1000) / 1000;
// one preset as stops: { name, c: [{ at, color, mid }], a: [{ at, opacity, mid }] } (mid: between the stop before and this)
function gtFromPreset(pr) {
  const fg = gtFg();
  return { name: pr[0], c: pr[1].map(([at, h]) => ({ at, color: h === 'fg' ? fg : h, mid: 0.5 })), a: (pr[2] || [[0, 1], [1, 1]]).map(([at, o]) => ({ at, opacity: o, mid: 0.5 })) };
}
function gtCleanStops(list, val) {
  const out = (Array.isArray(list) ? list : []).filter(s => s && Number.isFinite(+s.at) && val(s) !== undefined).slice(0, 32).map(s => ({ at: gtR(clamp(+s.at, 0, 1)), mid: gtR(clamp(Number.isFinite(+s.mid) ? +s.mid : 0.5, 0.05, 0.95)), ...val(s) }));
  return out.sort((a, b) => a.at - b.at);
}
const gtCleanC = l => gtCleanStops(l, s => (isHex(s.color) ? { color: s.color.toLowerCase() } : undefined));
const gtCleanA = l => gtCleanStops(l, s => (Number.isFinite(+s.opacity) ? { opacity: gtR(clamp(+s.opacity, 0, 1)) } : undefined));
const GRAD = { ...gtFromPreset(GT_PRESETS[0]), smooth: true, style: 'linear', mode: 'source-over', opacity: 1, reverse: false, classic: false, saved: [] };
try {
  const s = JSON.parse(localStorage.getItem(GRAD_KEY)) || {};
  const c = gtCleanC(s.c), a = gtCleanA(s.a);
  if (c.length >= 2 && a.length >= 1) Object.assign(GRAD, { c, a, name: typeof s.name === 'string' ? s.name.slice(0, 60) : 'Custom' });
  for (const k of ['smooth', 'reverse', 'classic']) if (typeof s[k] === 'boolean') GRAD[k] = s[k];
  if (GT_STYLES.some(x => x[0] === s.style)) GRAD.style = s.style;
  if (BLEND_IDS.includes(s.mode)) GRAD.mode = s.mode;
  if (Number.isFinite(+s.opacity)) GRAD.opacity = clamp(+s.opacity, 0.01, 1);
  if (Array.isArray(s.saved)) GRAD.saved = s.saved.slice(0, 60).map(p => ({ name: String(p.name || 'Custom').slice(0, 60), c: gtCleanC(p.c), a: gtCleanA(p.a) })).filter(p => p.c.length >= 2 && p.a.length);
} catch (e) { /* storage off, or not ours */ }
function gradSave() { try { localStorage.setItem(GRAD_KEY, JSON.stringify(GRAD)); } catch (e) { /* storage off */ } }
function gradSet(o) { Object.assign(GRAD, o); gradSave(); syncGradBar(); if (gtDlg && gtDlg.classList.contains('show')) gtRender(); }

// the settings as a paint (paint.js): both stop lists made one; withOpacity: the tool's opacity in the stops
// (a shape's fill; a fill layer and a picture take it as their own opacity instead)
function gradSettingsPaint(withOpacity, g = GRAD) {
  const o = withOpacity ? GRAD.opacity : 1;
  return TGPaint.fromPs({ stops: g.c.map(s => ({ at: s.at, mid: s.mid, color: hexToRgb(s.color) })), alpha: g.a.map(s => ({ at: s.at, mid: s.mid, opacity: s.opacity * o })), method: (g.smooth !== undefined ? g.smooth : GRAD.smooth) ? 'smooth' : 'linear', reverse: g === GRAD && GRAD.reverse, style: GRAD.style }, 1, 1);
}
// a CSS picture of a gradient (left to right), over a checkerboard for its see-through parts
function gtCss(g = GRAD) {
  const p = gradSettingsPaint(false, g), st = TGPaint.list(p).map(([k, c]) => `${c} ${Math.round(k * 1000) / 10}%`).join(', ');
  return `linear-gradient(90deg, ${st}), repeating-conic-gradient(#bbb 0 25%, #fff 0 50%) 0 0 / 8px 8px`;
}

/* ---------------- what a drag does ---------------- */
// the target of a new line, before the shapes: a still picture (Classic), or a layer with its transparent pixels locked
function gradTarget() {
  if (!designing()) return null;
  const cur = currentLayer();
  if (!cur || cur.locked || !cur.visible || cur.adjust || ['vec', 'shape'].includes(cur.kind)) return null;
  const still = cur.kind === 'media' && MEDIA.get(cur.media.id)?.type === 'image' && !warpOf(cur) && !meshOf(cur);
  if (GRAD.classic && still) return { part: 'pic', l: cur };
  if (cur.lockAlpha) return { part: 'clip', l: cur };
  return null;
}
// a gradient fill layer from `from` to `to` (canvas units), above the current layer; base: clipped to it
function gradFillLayer(from, to, base) {
  if (base) selectLayer(base.id);
  const l = newFillLayer('gradient', from);
  if (!l) return null;
  l.paint = TGPaint.clean({ ...gradSettingsPaint(false), from: gradFrac(l, ...from), to: gradFrac(l, ...to) });
  if (GRAD.opacity < 1) l.opacity = GRAD.opacity;
  if (GRAD.mode !== 'source-over') l.blend = GRAD.mode;
  // (the base's new colour: right on it, under what is already painted on it)
  if (base) { l.clip = true; if (base.group) l.group = base.group; const ls = font.design.layers; ls.splice(ls.indexOf(l), 1); ls.splice(ls.indexOf(base) + 1, 0, l); renderLayers(); draw(); }
  gradStop = 0;
  return l;
}
// the canvas's units -> a picture's own pixels (W x H)
function gtPicMatrix(l, W, H) {
  const F = picFrame(l), toW = (x, y) => [(x - view.x) / view.z, (y - view.y) / view.z], o = toW(...F.o), ex = F.ex.map(v => v / view.z / W), ey = F.ey.map(v => v / view.z / H), det = ex[0] * ey[1] - ex[1] * ey[0];
  if (Math.abs(det) < 1e-12) return null;
  return [ey[1] / det, -ex[1] / det, -ey[0] / det, ex[0] / det, (ey[0] * o[1] - ey[1] * o[0]) / det, (ex[1] * o[0] - ex[0] * o[1]) / det];
}
let gradJob = Promise.resolve();
function gradPicture(l, from, to) {
  const run = async () => {
    const cur0 = cv.style.cursor; cv.style.cursor = 'progress';
    try { await gradPictureRun(l, from, to); } catch (e) { toast('Could not paint the gradient: ' + (e && e.message || e)); } finally { if (cv.style.cursor === 'progress') cv.style.cursor = cur0; }
  };
  return (gradJob = gradJob.then(run));
}
async function gradPictureRun(l, from, to) {
  if (!font.design.layers.includes(l)) return;
  const P = rtPicture(l);
  if (!P) return;
  const { W, H } = P, c = rtCanvas(W, H), g = rtCtx(c);
  g.drawImage(P.img, 0, 0, W, H);
  const locked = typeof alphaLocked === 'function' && alphaLocked(l), a0 = locked ? g.getImageData(0, 0, W, H).data : null;
  const pnt = TGPaint.clean({ ...gradSettingsPaint(false), from: gradFrac(l, ...from), to: gradFrac(l, ...to) });
  const t = rtCanvas(W, H), tg = rtCtx(t), fill = TGPaint.style(tg, pnt, { x: 0, y: 0, w: W, h: H });
  if (!fill) return;
  tg.fillStyle = fill; tg.fillRect(0, 0, W, H);
  const sel = typeof pselNow === 'function' ? pselNow() : null;
  if (sel) {                             // only inside the selection (app-select.js)
    const M = gtPicMatrix(l, W, H);
    if (!M) return;
    const m = rtCanvas(W, H), mg = rtCtx(m), im = mg.createImageData(W, H);
    im.data.set(bucketSel(sel, W, H, M)); mg.putImageData(im, 0, 0);
    tg.globalCompositeOperation = 'destination-in'; tg.drawImage(m, 0, 0); tg.globalCompositeOperation = 'source-over';
  }
  if (TGBlend.isOwn(GRAD.mode)) {        // (not a canvas's own: blend.js)
    const im = tg.getImageData(0, 0, W, H);
    for (let i = 3; i < im.data.length; i += 4) im.data[i] = Math.round(im.data[i] * GRAD.opacity);
    TGBlend.top(im.data, g.getImageData(0, 0, W, H).data, W, H, GRAD.mode);
    tg.putImageData(im, 0, 0);
    g.globalCompositeOperation = locked ? 'source-atop' : 'source-over';
  } else { g.globalCompositeOperation = locked && GRAD.mode === 'source-over' ? 'source-atop' : GRAD.mode; g.globalAlpha = GRAD.opacity; }
  g.drawImage(t, 0, 0);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  if (a0) alphaKeep(g, W, H, a0);
  await picKeep(l, c, 'gradient');
}

/* ---------------- the options bar ---------------- */
const gradToolBar = mk('div', { id: 'gradToolBar', hidden: true });
$('#optBar').append(gradToolBar);
const GT_STYLE_CSS = {
  linear: 'linear-gradient(90deg, #fff, #000)',
  radial: 'radial-gradient(circle, #fff, #000 72%)',
  angle: 'conic-gradient(from 90deg, #fff, #000)',
  reflected: 'linear-gradient(90deg, #000, #fff 50%, #000)',
  diamond: 'conic-gradient(from 45deg, #fff 0 0) center / 0 0 no-repeat, linear-gradient(45deg, #000 0 25%, transparent 25% 75%, #000 75%), linear-gradient(-45deg, #000 0 25%, transparent 25% 75%, #000 75%), radial-gradient(#fff, #777)',
};
function syncGradBar() {
  const on = designing() && tool === 'gradient';
  gradToolBar.hidden = !on;
  if (!on || (gradToolBar.contains(document.activeElement) && document.activeElement.matches('input, select'))) return;
  const swatch = mk('button', { type: 'button', className: 'gt-swatch', title: `${GRAD.name}: click to edit the gradient (Gradient Editor)` });
  swatch.style.background = gtCss();
  swatch.onclick = () => gradEditor();
  const caret = mk('button', { type: 'button', className: 'gt-caret', title: 'Presets', innerHTML: '<svg viewBox="0 0 16 16"><path d="M4.5 6.5L8 10l3.5-3.5"/></svg>' });
  caret.onclick = () => { const r = caret.getBoundingClientRect(); gtPresetPop(r.left, r.bottom + 4); };
  const kind = mk('select', { title: 'Live: a gradient fill layer you can change later · Classic: painted into a picture\'s pixels' },
    mk('option', { value: 'live', textContent: 'Live' }), mk('option', { value: 'classic', textContent: 'Classic' }));
  kind.value = GRAD.classic ? 'classic' : 'live'; kind.setAttribute('aria-label', 'Gradient kind');
  kind.addEventListener('change', () => gradSet({ classic: kind.value === 'classic' }));
  const styles = GT_STYLES.map(([v, t]) => { const b = mk('button', { type: 'button', className: 'gt-style' + (GRAD.style === v ? ' on' : ''), title: t + ' gradient' }); b.style.background = GT_STYLE_CSS[v]; b.setAttribute('aria-label', t + ' gradient'); b.setAttribute('aria-pressed', GRAD.style === v ? 'true' : 'false'); b.onclick = () => gradSet({ style: v }); return b; });
  const mode = mk('select', { title: 'Mode' }, ...BLENDS.map(o => (o ? mk('option', { value: o[0], textContent: o[1] }) : mk('hr', {}))));
  mode.value = GRAD.mode; mode.setAttribute('aria-label', 'Mode');
  mode.addEventListener('change', () => gradSet({ mode: mode.value }));
  const op = mk('input', { type: 'number', step: 1, min: 1, max: 100, value: Math.round(GRAD.opacity * 100), title: 'Opacity (%)' });
  op.setAttribute('aria-label', 'Opacity');
  op.addEventListener('change', () => { const v = Math.round(op.valueAsNumber); if (Number.isFinite(v)) gradSet({ opacity: clamp(v, 1, 100) / 100 }); op.value = Math.round(GRAD.opacity * 100); });
  op.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') op.blur(); });
  const rev = mk('button', { type: 'button', className: 'ly-tog' + (GRAD.reverse ? ' on' : ''), title: 'Reverse', innerHTML: '<svg viewBox="0 0 16 16"><path d="M2.5 5.5h10l-2.5-2.5M13.5 10.5h-10l2.5 2.5"/></svg>' });
  rev.setAttribute('aria-label', 'Reverse'); rev.setAttribute('aria-pressed', GRAD.reverse ? 'true' : 'false');
  rev.onclick = () => gradSet({ reverse: !GRAD.reverse });
  gradToolBar.replaceChildren(mk('span', { className: 'gt-pick' }, swatch, caret), kind, mk('span', { className: 'gt-styles' }, ...styles), mode, mk('label', { className: 'tb-num', title: 'Opacity (%)' }, tbWord('◐', 'Opacity'), op), rev);
}
// (another tool taken: the editor closes with what was set, as its bar goes. It kept the app's keys to itself, so nothing but
// a click back in it could close it)
{ const opt0 = syncOptBar; syncOptBar = function () { if (tool !== 'gradient' && gtDlg && gtDlg.classList.contains('show')) gtClose(true); syncGradBar(); return opt0.apply(this, arguments); }; }
// Esc with the focus on the canvas or a bar closes it too (with a menu open it is the menu's)
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !gtDlg || !gtDlg.classList.contains('show') || gtDlg.contains(e.target) || !pop.hidden || drag || document.querySelector('dialog[open]:not(#gradDlg)')) return;
  e.preventDefault(); e.stopImmediatePropagation(); gtClose(false);
}, true);
// the presets as a small menu of swatches under the bar
function gtPresetPop(x, y) {
  const all = [...GT_PRESETS.map(gtFromPreset), ...GRAD.saved];
  const pop = mk('div', { className: 'gt-pop' });
  for (const p of all) { const b = mk('button', { type: 'button', title: p.name }); b.style.background = gtCss(p); b.onclick = () => { gtUse(p); close(); }; pop.append(b); }
  const close = () => { pop.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); };
  const away = e => { if (!pop.contains(e.target)) close(); }, esc = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.body.append(pop);
  pop.style.left = Math.min(x, innerWidth - pop.offsetWidth - 8) + 'px'; pop.style.top = y + 'px';
  setTimeout(() => { addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true); }, 0);
}
function gtUse(p) { gtSel = { row: 'c', i: 0 }; gradSet({ name: p.name, c: p.c.map(s => ({ ...s })), a: p.a.map(s => ({ ...s })) }); }

/* ---------------- the Gradient Editor ---------------- */
let gtFocus = null, gtDlg = null, gtWas = null, gtSel = { row: 'c', i: 0 };      // gtSel: the stop in hand (row 'c' colour, 'a' opacity)
const gtVal = (L, t, get) => {               // a list's value at t, its midpoints too (paint.js's fromPs)
  if (t <= L[0].at) return get(L[0]);
  for (let i = 1; i < L.length; i++) if (t <= L[i].at) { const d = L[i].at - L[i - 1].at, m = L[i].mid; let f = d > 0 ? (t - L[i - 1].at) / d : 1; f = f < m ? f / m * 0.5 : 0.5 + (f - m) / (1 - m) * 0.5; const A = get(L[i - 1]), B = get(L[i]); return A.map((v, k) => v + (B[k] - v) * f); }
  return get(L[L.length - 1]);
};
function gradEditor() {
  if (!gtDlg) gtBuild();
  gtWas = JSON.parse(JSON.stringify({ name: GRAD.name, c: GRAD.c, a: GRAD.a, smooth: GRAD.smooth }));
  gtSel = { row: 'c', i: 0 };
  const had = document.activeElement;
  if (!gtDlg.open) gtDlg.show();
  gtDlg.classList.add('show');
  if (!gtDlg.style.left) { const r = gradToolBar.getBoundingClientRect(); gtDlg.style.left = Math.max(8, Math.round(r.left)) + 'px'; gtDlg.style.top = Math.round(r.bottom + 8) + 'px'; }
  gtRender();
  gtFocus.opened(had);
}
function gtClose(ok) {
  if (!gtDlg || !gtDlg.classList.contains('show')) return;
  if (!ok && gtWas) Object.assign(GRAD, gtWas);
  gtDlg.classList.remove('show');
  if (gtDlg.open) gtDlg.close();
  gradSave(); syncGradBar();
}
function gtBuild() {
  gtDlg = mk('dialog', { id: 'gradDlg' });      // (a dialog that is open: the app's keys leave it alone)
  gtDlg.setAttribute('aria-label', 'Gradient Editor');
  gtDlg.innerHTML = `<div class="gt-hd"><span>Gradient Editor</span><button type="button" class="gt-x" title="Cancel (Esc)">×</button></div>
    <div class="gt-presets"></div>
    <div class="gt-name"><input type="text" maxlength="60" aria-label="Name" title="Name"><button type="button" class="gt-new" title="Save these stops as a new preset">New</button></div>
    <label class="gt-smooth" title="Smooth: eases between the stops, as Photoshop's Smoothness 100 %"><input type="checkbox"> Smooth</label>
    <div class="gt-edit"><div class="gt-row gt-arow" title="Opacity stops: click to add one, drag it, drag it off to delete it"></div><div class="gt-bar"></div><div class="gt-row gt-crow" title="Colour stops: click to add one, drag it, drag it off to delete it, double-click for its colour"></div></div>
    <div class="gt-stop"></div>
    <div class="gt-foot"><button type="button" class="gt-cancel">Cancel</button><button type="button" class="gt-ok">OK</button></div>`;
  document.body.append(gtDlg);
  gtFocus = dialogKeys(gtDlg);          // (app-ui.js)
  const q = s => gtDlg.querySelector(s);
  q('.gt-x').onclick = () => gtClose(false);
  q('.gt-cancel').onclick = () => gtClose(false);
  q('.gt-ok').onclick = () => gtClose(true);
  q('.gt-name input').addEventListener('input', e => { GRAD.name = e.target.value || 'Custom'; });
  q('.gt-new').onclick = () => { GRAD.saved.push({ name: GRAD.name || 'Custom', c: GRAD.c.map(s => ({ ...s })), a: GRAD.a.map(s => ({ ...s })) }); gradSave(); gtRender(); toast(`Preset “${GRAD.name}” saved`); };
  q('.gt-smooth input').onchange = e => { GRAD.smooth = e.target.checked; gtRender(); syncGradBar(); };
  gtDlg.addEventListener('keydown', e => {
    if (e.target.matches('input[type=text], input[type=number]') && e.key !== 'Escape' && e.key !== 'Enter') { e.stopPropagation(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gtClose(false); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (e.target.matches('input')) { e.target.blur(); gtDlg.focus(); } else if (e.target.matches('button')) e.target.click(); else gtClose(true); }      // (a button in focus is what Enter presses: on Cancel it kept the changes)
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !e.target.matches('input')) { e.preventDefault(); e.stopPropagation(); gtDelete(); }
    else e.stopPropagation();
  });
  // dragged by its heading
  q('.gt-hd').addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const r = gtDlg.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = ev => { gtDlg.style.left = clamp(ev.clientX - dx, 0, innerWidth - 60) + 'px'; gtDlg.style.top = clamp(ev.clientY - dy, 0, innerHeight - 30) + 'px'; };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
    e.preventDefault();
  });
  for (const row of ['a', 'c']) gtRowEvents(q(row === 'a' ? '.gt-arow' : '.gt-crow'), row);
}
const gtList = row => (row === 'c' ? GRAD.c : GRAD.a);
function gtChanged() { gradSave(); gtRender(); syncGradBar(); }
function gtDelete() {
  const L = gtList(gtSel.row);
  if (gtSel.mid || L.length <= (gtSel.row === 'c' ? 2 : 1)) return;
  L.splice(gtSel.i, 1);
  gtSel.i = clamp(gtSel.i, 0, L.length - 1);
  GRAD.name = 'Custom'; gtChanged();
}
// a press on a row: a stop picked or a new one, then dragged (off the row: deleted); a midpoint diamond moved
function gtRowEvents(el, row) {
  el.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(), t = clamp((e.clientX - r.left) / r.width, 0, 1), L = gtList(row);
    const midEl = e.target.closest('.gt-mid');
    if (midEl) {                         // a midpoint: between stop i-1 and i
      const i = +midEl.dataset.i;
      gtSel = { row, i, mid: true }; gtRender();
      const move = ev => { const u = clamp((ev.clientX - r.left) / r.width, 0, 1), a = L[i - 1].at, b = L[i].at; if (b - a > 1e-4) L[i].mid = gtR(clamp((u - a) / (b - a), 0.05, 0.95)); GRAD.name = 'Custom'; gtChanged(); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
      return;
    }
    const st = e.target.closest('.gt-mark');
    let s;
    if (st) s = L[+st.dataset.i];
    else {                               // a new stop with the value already there
      s = row === 'c' ? { at: gtR(t), mid: 0.5, color: rgbToHex(...gtVal(GRAD.c, t, x => hexToRgb(x.color)).map(Math.round)) } : { at: gtR(t), mid: 0.5, opacity: gtR(gtVal(GRAD.a, t, x => [x.opacity])[0]) };
      L.push(s); L.sort((a, b) => a.at - b.at); GRAD.name = 'Custom';
    }
    gtSel = { row, i: L.indexOf(s) }; gtChanged();
    const x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
      moved = true;
      const off = Math.abs(ev.clientY - (r.top + r.height / 2)) > 28 && L.length > (row === 'c' ? 2 : 1);
      const i = L.indexOf(s);
      if (off && i >= 0) L.splice(i, 1);
      else if (!off) { if (i < 0) L.push(s); s.at = gtR(clamp((ev.clientX - r.left) / r.width, 0, 1)); L.sort((a, b) => a.at - b.at); }
      gtSel = { row, i: Math.max(0, L.indexOf(s)) };
      GRAD.name = 'Custom'; gtChanged();
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
  if (row === 'c') el.addEventListener('dblclick', e => { const st = e.target.closest('.gt-mark'); if (st) gtPickColour(GRAD.c[+st.dataset.i]); });
}
function gtPickColour(s) {
  const inp = mk('input', { type: 'color', value: s.color });
  inp.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0';
  inp.addEventListener('input', () => { s.color = inp.value; GRAD.name = 'Custom'; gtChanged(); });
  inp.addEventListener('change', () => { if (typeof useRecent === 'function') useRecent(inp.value); inp.remove(); });
  document.body.append(inp);
  inp.click();
}
function gtRender() {
  if (!gtDlg) return;
  const q = s => gtDlg.querySelector(s);
  // presets
  const pre = q('.gt-presets'), all = [...GT_PRESETS.map(p => ({ ...gtFromPreset(p), own: false })), ...GRAD.saved.map((p, i) => ({ ...p, own: true, k: i }))];
  pre.replaceChildren(...all.map(p => {
    const b = mk('button', { type: 'button', title: p.name + (p.own ? ' (right-click to delete)' : '') });
    b.style.background = gtCss(p);
    b.onclick = () => gtUse(p);
    if (p.own) b.oncontextmenu = e => { e.preventDefault(); openPop([{ label: 'Delete “' + p.name + '”', run: () => { GRAD.saved.splice(p.k, 1); gradSave(); gtRender(); } }], e.clientX, e.clientY, false, 'gtPreset'); };      // (asked by the menu: the press alone deleted it, for good)
    return b;
  }));
  const nm = q('.gt-name input');
  if (document.activeElement !== nm) nm.value = GRAD.name;
  q('.gt-smooth input').checked = GRAD.smooth;
  q('.gt-bar').style.background = gtCss();
  // the stops
  for (const row of ['a', 'c']) {
    const el = q(row === 'a' ? '.gt-arow' : '.gt-crow'), L = gtList(row), kids = [];
    L.forEach((s, i) => {
      const m = mk('span', { className: 'gt-mark' + (gtSel.row === row && gtSel.i === i && !gtSel.mid ? ' on' : ''), title: row === 'c' ? `Colour stop ${s.color}, ${Math.round(s.at * 100)}%` : `Opacity stop ${Math.round(s.opacity * 100)}%, ${Math.round(s.at * 100)}%` });
      m.dataset.i = i; m.style.left = s.at * 100 + '%';
      m.style.setProperty('--c', row === 'c' ? s.color : `rgb(${Math.round(255 * (1 - s.opacity))},${Math.round(255 * (1 - s.opacity))},${Math.round(255 * (1 - s.opacity))})`);
      kids.push(m);
    });
    // the midpoints beside the stop in hand
    if (gtSel.row === row) for (const i of [gtSel.i, gtSel.i + 1]) if (i >= 1 && i < L.length) {
      const d = mk('span', { className: 'gt-mid' + (gtSel.mid && gtSel.i === i ? ' on' : ''), title: `Midpoint ${Math.round(L[i].mid * 100)}%` });
      d.dataset.i = i; d.style.left = (L[i - 1].at + (L[i].at - L[i - 1].at) * L[i].mid) * 100 + '%';
      kids.push(d);
    }
    el.replaceChildren(...kids);
  }
  // the fields of the stop in hand
  const L = gtList(gtSel.row), s = L[clamp(gtSel.i, 0, L.length - 1)], box = q('.gt-stop');
  if (box.contains(document.activeElement) && document.activeElement.matches('input')) return;
  const num = (label, get, set, title) => {
    const inp = mk('input', { type: 'number', min: 0, max: 100, step: 1, value: Math.round(get()), title });
    inp.setAttribute('aria-label', title);
    inp.addEventListener('change', () => { const v = inp.valueAsNumber; if (Number.isFinite(v)) { set(clamp(v, 0, 100)); GRAD.name = 'Custom'; } gtChanged(); });
    return mk('label', { title }, mk('span', { textContent: label }), inp, mk('i', { textContent: '%' }));
  };
  const least = L.length <= (gtSel.row === 'c' ? 2 : 1);
  const del = mk('button', { type: 'button', textContent: 'Delete', title: gtSel.mid ? 'A midpoint goes with its stops' : least ? 'A gradient keeps ' + (gtSel.row === 'c' ? 'two colours' : 'one opacity') + ': click under or over the bar to add a stop' : 'Delete the stop (Del)', disabled: !!gtSel.mid || least });
  del.onclick = gtDelete;
  if (gtSel.mid) box.replaceChildren(num('Midpoint', () => s.mid * 100, v => { s.mid = clamp(v, 5, 95) / 100; }, 'Where between the two stops their blend is half way'));
  else if (gtSel.row === 'c') {
    const col = mk('button', { type: 'button', className: 'gt-col', title: 'Colour of the stop: click to change' });
    col.style.background = s.color; col.onclick = () => gtPickColour(s);
    box.replaceChildren(mk('label', {}, mk('span', { textContent: 'Colour' }), col), num('Location', () => s.at * 100, v => { s.at = gtR(v / 100); GRAD.c.sort((a, b) => a.at - b.at); gtSel.i = GRAD.c.indexOf(s); }, 'Location of the colour stop'), del);
  } else box.replaceChildren(num('Opacity', () => s.opacity * 100, v => { s.opacity = gtR(v / 100); }, 'Opacity of the stop'), num('Location', () => s.at * 100, v => { s.at = gtR(v / 100); GRAD.a.sort((a, b) => a.at - b.at); gtSel.i = GRAD.a.indexOf(s); }, 'Location of the opacity stop'), del);
}
