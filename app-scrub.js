/* Typegen app: scrubbable values. Drag a setting's name (or icon) or its value left / right to change it, in every
   panel: Shift moves 10x faster, Alt 10x finer. The pointer is locked while dragging, so a long drag never runs into the
   screen edge. Double-click a value to type it. Works on any range or number input in a labelled row, including rows
   built later (one delegated listener).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- scrubbing values ---------------- */
// what can be grabbed: a row's name / icon / value, the X Y W H letters, the brush size icon
const SCRUB_GRIP = '.row > span:not(.spacer), .row > .row-ico, .row > output, .ly-prow > .ly-ico, .ly-prow > output, .vfield > input[type="range"], .ly-num > span, #bbSize > .bb-ico, #bbSize > output, #wordChip label > .row-ico, #wordChip label > .sr';
const SCRUB_BOX = '.row, .ly-prow, .ly-num, #bbSize, #wordChip label';
const scrubInput = grip => { const box = grip.closest(SCRUB_BOX); const i = box && box.querySelector('input[type="range"], input[type="number"]'); return i && !i.disabled ? i : null; };
const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
let scrub = null;

document.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const grip = e.target.closest(SCRUB_GRIP);
  if (!grip) return;
  const input = scrubInput(grip);
  if (!input) return;
  e.preventDefault();                   // (no text selection, no label click toggling a box)
  const range = input.type === 'range', min = input.min === '' ? -Infinity : +input.min, max = input.max === '' ? Infinity : +input.max;
  const step = +input.step || 1;
  // a range covers its whole span in 220 px of drag; a number field moves one step per 2 px
  const perPx = range ? (max - min) / 220 : step / 2;
  scrub = { input, grip, v0: +input.value, v: +input.value, acc: 0, min, max, step, perPx, moved: false, sx: e.clientX };
  grip.classList.add('scrubbing');
  document.body.classList.add('scrubbing');
  try { grip.requestPointerLock?.(); } catch (er) { /* not allowed here: plain drag */ }
}, true);
document.addEventListener('pointermove', e => {
  if (!scrub) return;
  const dx = document.pointerLockElement ? e.movementX : e.clientX - scrub.sx - scrub.acc;
  if (!scrub.moved && Math.abs(scrub.acc + dx) < 2) { scrub.acc += dx; return; }
  scrub.moved = true;
  scrub.acc += dx;
  const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
  scrub.v = clamp(scrub.v + dx * scrub.perPx * k, scrub.min, scrub.max);
  const snapped = Math.round(scrub.v / scrub.step) * scrub.step, dec = (String(scrub.step).split('.')[1] || '').length;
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
  if (s.moved && +s.input.value !== s.v0) fire(s.input, 'change');
}
document.addEventListener('pointerup', endScrub, true);
document.addEventListener('pointercancel', endScrub, true);
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && scrub && !scrub.moved) { /* released before moving: a click */ } });

// double-click a value (or a name) to type it
document.addEventListener('dblclick', e => {
  const grip = e.target.closest(SCRUB_GRIP);
  if (!grip) return;
  const input = scrubInput(grip);
  if (!input || input.type !== 'range') return;      // (a number field is typed into already)
  const out = grip.closest(SCRUB_BOX).querySelector('output') || grip;
  const r = out.getBoundingClientRect(), ed = document.createElement('input');
  ed.className = 'scrub-edit'; ed.value = input.value; ed.inputMode = 'decimal';
  Object.assign(ed.style, { left: r.left + 'px', top: (r.top + r.height / 2 - 12) + 'px', width: Math.max(56, r.width + 16) + 'px' });
  document.body.append(ed);
  ed.focus(); ed.select();
  let done = false;
  const finish = keep => {
    if (done) return;
    done = true;
    const v = parseFloat(ed.value);
    ed.remove();
    if (!keep || !Number.isFinite(v)) return;
    input.value = String(clamp(v, +input.min, +input.max));
    fire(input, 'input'); fire(input, 'change');
  };
  ed.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') finish(true); if (ev.key === 'Escape') finish(false); });
  ed.addEventListener('blur', () => finish(true));
}, true);
