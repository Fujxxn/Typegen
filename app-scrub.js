/* Typegen app: scrubbable values. Drag a setting's name (or icon) or its value left / right to change it, in every
   panel: Shift moves 10x faster, Alt 10x finer. The pointer is locked while dragging, so a long drag never runs into the
   screen edge. Click a value to type it; double-click its name to put it back to
   what it starts as (where that is known: input.resetTo; else that types it too). Works on any range or number input in a labelled row, including rows
   built later (one delegated listener).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- scrubbing values ---------------- */
// what can be grabbed: a row's name / icon / value, the X Y W H letters, the brush size icon
const SCRUB_GRIP = '.rt-sl > span, #tfBar .tb-num > span, .row > span:not(.spacer), .row > .row-ico, .row > output, .ly-prow > .ly-ico, .ly-prow > output, .vfield > input[type="range"], .vfield > input[data-scrub-number], .fxdlg-pane .vfield > output, .ly-num > span, .pc-body .gn-row > span, .gn-body .gn-row > span, .gn-body .gn-row > output, #bbSize > .bb-ico, #bbSize > output, #wordChip label > .row-ico, #wordChip label > .sr';
const SCRUB_BOX = '.rt-sl, #tfBar .tb-num, .row, .ly-prow, .ly-num, .pc-body .gn-row, .gn-body .gn-row, #bbSize, #wordChip label';
const scrubInput = grip => { const box = grip.closest(SCRUB_BOX); const i = box && box.querySelector('input[type="range"], input[type="number"]'); return i && !i.disabled ? i : null; };
const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
let scrub = null, scrubClick = null;

document.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const grip = e.target.closest(SCRUB_GRIP);
  if (!grip || grip.matches('.fxdlg-pane .vfield > input[type="range"]')) return;      // (the Layer Style window shows real sliders: they drag as sliders)
  const input = scrubInput(grip);
  if (!input) return;
  e.preventDefault();                   // (no text selection, no label click toggling a box)
  const range = input.type === 'range', min = input.min === '' ? -Infinity : +input.min, max = input.max === '' ? Infinity : +input.max;
  const step = +input.step || 1;
  // a range covers its whole span in 220 px of drag; a number field moves one step per 2 px
  const perPx = range && !input.dataset.scrubStep ? (max - min) / 220 : step / 2;
  scrub = { input, grip, v0: +input.value, v: +input.value, acc: 0, min, max, step, perPx, moved: false, sx: e.clientX };
  grip.classList.add('scrubbing');
  document.body.classList.add('scrubbing');
  try { grip.requestPointerLock?.()?.catch(() => {}); } catch (er) { /* not allowed here: plain drag */ }
}, true);
document.addEventListener('pointermove', e => {
  if (!scrub) return;
  const dx = document.pointerLockElement ? e.movementX : e.clientX - scrub.sx - scrub.acc;
  if (!scrub.moved && Math.abs(scrub.acc + dx) < 2) { scrub.acc += dx; return; }
  scrub.moved = true;
  scrub.acc += dx;
  const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
  scrub.v = clamp(scrub.v + dx * scrub.perPx * k, scrub.min, scrub.max);
  const snapped = clamp(Math.round(scrub.v / scrub.step) * scrub.step, scrub.min, scrub.max), dec = (String(scrub.step).split('.')[1] || '').length;
  if (!Number.isFinite(snapped)) return;
  const val = String(+snapped.toFixed(dec));
  if (scrub.input.value !== val) { scrub.input.value = val; fire(scrub.input, 'input'); }
}, true);
function endScrub() {
  if (!scrub) return;
  const s = scrub;
  scrub = null;
  s.grip.classList.remove('scrubbing');
  document.body.classList.remove('scrubbing');
  if (document.pointerLockElement) document.exitPointerLock();
  if (s.moved) fire(s.input, 'change');      // (also when it was dragged back to where it was: what began with the drag ends with it)
  scrubClick = !s.moved && onValue(s) ? s : null;
}
// pressed on the value itself, the small box: not on the name, which the unseen slider of a row in a window lies over too
function onValue(s) {
  if (s.grip.matches('output, .rt-sl > span:last-child')) return true;      // (.rt-sl: the sliders of a step's bar, mask painting and Select and mask)
  const out = s.grip.matches('.vfield > input') && s.grip.parentElement.querySelector('output');
  if (!out) return s.grip.matches('input[data-scrub-number]');
  return s.sx >= out.getBoundingClientRect().left;
}
// a real slider dragged away and back: the browser says nothing at the end, so its undo step stayed open for whatever came next
let slid = null;
document.addEventListener('pointerdown', e => { slid = e.target.matches?.('input[type="range"]') && !scrub ? { el: e.target, v0: e.target.value, live: false } : null; }, true);
document.addEventListener('input', e => { if (slid && e.target === slid.el) slid.live = true; }, true);
document.addEventListener('pointerup', () => { const s = slid; slid = null; if (s && s.live) setTimeout(() => { if (s.el.value === s.v0) fire(s.el, 'change'); }); }, true);
document.addEventListener('pointerup', endScrub, true);
document.addEventListener('pointercancel', endScrub, true);
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement && !scrub) document.exitPointerLock(); });      // (granted only after a quick click was over: the pointer would stay caught)

// a value in its box looks like something to type in, so one click types, in every window (at the click, its default stopped:
// the row is a label, which would take the focus to the slider)
document.addEventListener('click', e => {
  const s = scrubClick;
  scrubClick = null;
  if (!s || !s.grip.contains(e.target)) return;
  e.preventDefault();
  scrubEdit(s.input, s.grip);
}, true);
// how many times the setting's own value the box beside it shows: 100 for a share written as a percentage (0.4 as 40%), so
// that what is typed means what is shown. Told by the two together; a value at 0 by its small steps
function scrubShown(input, out) {
  const t = out.tagName === 'OUTPUT' ? out.textContent.trim() : '', v = +input.value;
  if (!/^-?[\d.]+\s*%$/.test(t)) return 1;
  return (v ? Math.abs(parseFloat(t) - v * 100) <= 0.51 && Math.abs(v) !== parseFloat(t) : +input.step < 1 && +input.max <= 10) ? 100 : 1;
}
function scrubEdit(input, grip, firstKey) {
  const out = input.closest(SCRUB_BOX).querySelector('output') || grip;
  const r = out.getBoundingClientRect(), ed = document.createElement('input');
  const own = input.typedAs;            // (a slider whose place is not its value, the brush size: { get, set } in the unit shown)
  const scale = +input.dataset.scrubScale || scrubShown(input, out);
  ed.className = 'scrub-edit'; ed.value = String(own ? own.get() : scale === 1 ? +input.value : +(input.value * scale).toFixed(2)); ed.inputMode = 'decimal';
  ed.setAttribute('aria-label', input.getAttribute('aria-label') || input.title || 'Value');
  const width = Math.max(72, r.width + 16);
  Object.assign(ed.style, { left: clamp(r.right - width, 0, Math.max(0, innerWidth - width)) + 'px', top: (r.top + r.height / 2 - 12) + 'px', width: width + 'px', boxSizing: 'border-box' });
  (input.closest('dialog[open]') || document.body).append(ed);      // (over a dialog, which the page's own things lie under)
  const was = ed.value;
  ed.focus(); ed.select();
  if (firstKey !== undefined) ed.value = firstKey;
  let done = false;
  const finish = keep => {
    if (done) return;
    done = true;
    const m = /^([-+]?(?:\d+[.,]?\d*|[.,]\d+)(?:e[-+]?\d+)?)\s*[^\d.,\s]*$/i.exec(ed.value.trim()), v = m ? Number(m[1].replace(',', '.')) / scale : NaN;      // (50%, 12 px, 12,5: the unit the field itself shows may be typed)
    const same = ed.value === was;
    ed.remove();
    if (!keep || same || !Number.isFinite(v)) return;
    if (own) return own.set(v);
    if (input.dataset.scrubMost && input.max !== '' && v > +input.max) input.max = input.dataset.scrubMost;      // (typed past the slider's end: the slider grows)
    input.value = String(clamp(v, input.min === '' ? -Infinity : +input.min, input.max === '' ? Infinity : +input.max));
    fire(input, 'input'); fire(input, 'change');
  };
  ed.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Tab') { finish(true); input.focus({ preventScroll: true }); return; }      // (on to the next control from the setting itself)
    if (ev.key !== 'Enter' && ev.key !== 'Escape') return;
    ev.preventDefault();
    finish(ev.key === 'Enter');
    input.focus({ preventScroll: true });
  });
  ed.addEventListener('blur', () => finish(true));
}
// pressed twice on a setting's name (the word in its row, or left of the box in the same field)
function scrubReset(e) {
  const row = e.target.closest(SCRUB_BOX), ico = e.target.closest('.ly-ico, .tb-num > span, .bb-pop .row > span, .gn-row > span'), field = e.target.closest('.vfield'), out = field && field.querySelector('output');
  if (!row || !(ico || (out && !field.closest('.fxdlg-pane') && e.clientX >= field.getBoundingClientRect().left && e.clientX < out.getBoundingClientRect().left))) return false;
  const input = scrubInput(row.firstElementChild || row), to = input && input.resetTo && input.resetTo();
  if (typeof to !== 'number' || !Number.isFinite(to)) return false;
  if (+input.value !== to) { input.value = String(to); fire(input, 'input'); fire(input, 'change'); }
  return true;
}
document.addEventListener('dblclick', e => {
  if (scrubReset(e)) return e.preventDefault();
  const grip = e.target.closest(SCRUB_GRIP), input = grip && scrubInput(grip);
  if (input && (input.type === 'range' || input.hasAttribute('data-scrub-number'))) scrubEdit(input, grip);
}, true);
document.addEventListener('keydown', e => {
  const input = e.target;
  if (!input.matches?.('.vfield > input[data-scrub-number]')) return;
  const typing = !e.ctrlKey && !e.metaKey && !e.altKey && /^[0-9.+-]$/.test(e.key);
  if (!typing && e.key !== 'Enter' && e.key !== 'F2') return;
  e.preventDefault(); e.stopPropagation(); scrubEdit(input, input, typing ? e.key : undefined);
}, true);

// Esc in a number of the options bar or the Colours window (or an object's name) puts back what stood there and leaves it, as it does in every window: these are plain
// number fields that act while they are typed in, and Esc kept half a number (typing 1200 over 60 left 12)
// a click into one takes the whole number, as a click on a value in a window does: 30 typed over 0 gave 300. (A second click sets the caret)
let numPress = null;
document.addEventListener('pointerdown', e => { const i = e.target.closest?.('#optBar .tb-num')?.querySelector('input'); numPress = i && document.activeElement !== i ? i : null; }, true);
document.addEventListener('click', e => { if (numPress && document.activeElement === numPress && (e.target === numPress)) numPress.select(); }, true);
let typedFrom = null;
const typedNumber = e => (e.target.matches?.('#optBar input[type="number"], .col-nums input, .col-hex, .f3p-name') ? e.target : null);
document.addEventListener('focusin', e => { const el = typedNumber(e); typedFrom = el && { el, v: el.value }; }, true);
document.addEventListener('change', e => { if (typedFrom && typedFrom.el === e.target) typedFrom.v = e.target.value; }, true);      // (an arrow key's step is kept)
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !typedNumber(e) || !typedFrom || typedFrom.el !== e.target) return;
  e.preventDefault(); e.stopPropagation();
  const { el, v } = typedFrom;
  if (el.value !== v) { el.value = v; fire(el, 'input'); }
  el.blur();
}, true);

/* ---------------- value fields: every slider row in a window ---------------- */
// A row that holds a slider (<label class="row"> name, range input, output) is drawn as one value field, Photoshop's:
// the name as plain text, then a small dark box with the value. Drag the name or the box (Shift fast,
// Alt fine), double-click to type, arrow keys in focus. Nothing about the row's parts changes for the app: the same
// input and output, in the same order, now inside a .vfield; the name is drawn from data-name (no extra words in
// the page, so "Icons only" stays icons) and the unseen input lies over name and box. Rows made later (wing, circuit,
// processor) are picked up as they appear.
// The name drawn beside a box: the real words, never clipped ones (no 'Opac', 'Contr'), and never one word for several
// settings (three rows called 'Scatter' said nothing). A long name takes a whole row; short ones fit side by side.
const TINY = { 'floor shadow': 'Shadow', 'strands': 'Strand', 'thin film thickness': 'Thin film', 'thin film index of refraction': 'Film index', 'offset x': 'X', 'offset y': 'Y', 'corner radius': 'Radius', 'cell size': 'Cell', 'halo width': 'Halo', 'pencil line': 'Line',
  'trace width': 'Trace', 'pad size': 'Pad', 'letter spacing': 'Spacing', 'line height': 'Leading', 'saturate': 'Saturation', 'bloom radius': 'Radius', 'highlights in': 'Highlights in', 'shadows out': 'Shadows out', 'highlights out': 'Highlights out' };
const tinyName = name => { const k = String(name || '').trim(); return TINY[k.toLowerCase()] || (k.length <= 10 ? k : k.split(' of ')[0]); };
const vfSync = field => {
  const i = field.querySelector('input[type="range"]');
  if (!i) return;
  const min = +i.min || 0, max = i.max === '' ? 100 : +i.max;
  field.style.setProperty('--p', clamp((+i.value - min) / ((max - min) || 1) * 100, 0, 100) + '%');
};
const vfWatch = new MutationObserver(list => { for (const m of list) { const f = (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest('.vfield'); if (f) vfSync(f); } });      // (the app wrote a new value into the output)
function fieldify(row) {
  if (row.classList.contains('vf')) return;
  const input = row.querySelector(':scope > input[type="range"]');
  if (!input) return;
  let out = row.querySelector(':scope > output');
  const src = row.querySelector(':scope > .sr') || [...row.children].find(c => c.tagName === 'SPAN' && !c.classList.contains('row-ico') && c.textContent.trim());
  const field = document.createElement('div');
  field.className = 'vfield';
  const full = (src ? src.textContent : input.getAttribute('aria-label') || row.title || '').trim();
  field.dataset.name = tinyName(full);
  field.toggleAttribute('data-long', field.dataset.name.length > 8);
  if (!field.title && !row.title) field.title = full;
  input.before(field);
  if (!out) { out = document.createElement('output'); out.textContent = input.value; input.addEventListener('input', () => { out.textContent = input.value; }); }
  field.append(input, out);
  if (src) src.classList.add('vf-src');
  row.classList.add('vf');
  input.addEventListener('input', () => vfSync(field));
  field.addEventListener('pointerenter', () => vfSync(field));
  vfWatch.observe(out, { childList: true, characterData: true, subtree: true });
  vfSync(field);
}
const fieldifyIn = root => { if (root.nodeType !== 1) return; if (root.matches('.panel .row')) fieldify(root); for (const r of root.querySelectorAll('.row')) if (r.closest('.panel')) fieldify(r); };
fieldifyIn(document.body);
new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) { fieldifyIn(n); const r = n.parentElement && n.parentElement.closest('.panel .row'); if (r) fieldify(r); } }).observe(document.body, { childList: true, subtree: true });
