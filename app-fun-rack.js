/* Typegen app: Material as chips hung on a rack (the switch 'rack', app-fun.js) and Edit › History as a tape (the switch 'tape').
   A chip is the material itself, shaded by TGMaterial on a hang tag instead of the small S: one at a time while nothing else
   goes on, kept for the session. The pointer is their lamp: a sheen follows it over all of them, and the chip under it is shaded
   again with its light where the pointer is. The tape: every step a ticket, the reels turn as it is wound; a click on a ticket, a
   drag or the wheel on the reels and the arrow keys go there at once. Shares one scope with the other app files (see app.js).
   Check: node _test/regress/ui.js fun-rack,fun-tape */
'use strict';

/* ---------------- Material: chips on a rack ---------------- */
const RACK = { pics: new Map(), jobs: 0, raf: 0, ev: null, hot: null, S: 96, turns: 16 };
// a hang tag in a material, light: its turn in sixteenths (null: the material's own) → data URL
function rackChip(type, turn = null) {
  const key = type + '|' + turn;
  if (RACK.pics.has(key)) return RACK.pics.get(key);
  const S = RACK.S, c = skEl('canvas', { width: S, height: S }), g = c.getContext('2d', { willReadFrequently: true });
  const wide = { pencil: 0.86, acrylic: 0.84, balloon: 0.86, gel: 0.92 }[type] || 1, tag = () => { g.beginPath(); g.roundRect(9, 13, 78, 70, 13); g.moveTo(54.5, 25); g.arc(48, 25, 6.5, 0, 7, true); };
  g.setTransform(wide, 0, 0, wide, S * (1 - wide) / 2, S * (1 - wide) / 2); tag(); g.fill('evenodd'); g.setTransform(1, 0, 0, 1, 0, 0);
  const src = g.getImageData(0, 0, S, S).data, a = new Uint8ClampedArray(S * S);
  for (let i = 0; i < a.length; i++) a[i] = src[i * 4 + 3];
  const m = { ...LT.newMaterial(), ...(TGMaterial.PRESETS[type] || {}), type };
  if (turn !== null) m.light = turn / RACK.turns * Math.PI * 2 - Math.PI;
  const px = TGMaterial.shade(a, S, S, S * 0.34, m);
  if (type === 'none') for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 215;
  g.clearRect(0, 0, S, S); g.putImageData(new ImageData(px, S, S), 0, 0);
  // what is clear or black hangs on a card it shows against
  const card = { liquid: '#5d7f92', tar: '#c4ccd1', charcoal: '#c4ccd1' }[type];
  if (card) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = card; tag(); g.fill('evenodd'); g.globalCompositeOperation = 'source-over'; }
  const u = c.toDataURL();
  RACK.pics.set(key, u);
  return u;
}
const rackBtns = () => $$('#matSeg button');
function rackHang(b, turn = null) { const im = b.querySelector('.mat-thumb'); if (!im) return; const u = rackChip(b.dataset.mat, turn); if (im.src !== u) im.src = u; im.classList.add('fn-tag'); }
function rackFill() {
  if (!skOn('rack') || RACK.jobs || $('#p-material').hidden) return;
  const next = () => {
    const b = skOn('rack') && !$('#p-material').hidden && rackBtns().find(b => b.querySelector('.mat-thumb:not(.fn-tag)'));
    if (!b) { RACK.jobs = 0; return; }
    if (!drag) rackHang(b);
    RACK.jobs = (window.requestIdleCallback || setTimeout)(next, { timeout: 400 });
  };
  RACK.jobs = 1; next();
}
// the pointer as a lamp
function rackLight() {
  RACK.raf = 0;
  const e = RACK.ev;
  if (!e || drag) return;
  let hot = null;
  for (const b of rackBtns()) {
    const im = b.querySelector('.mat-thumb'); if (!im) continue;
    const r = im.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    b.style.setProperty('--px', (50 + x / r.width * 60).toFixed(0) + '%'); b.style.setProperty('--py', (50 + y / r.height * 60).toFixed(0) + '%');
    b.style.setProperty('--lit', Math.max(0, 1 - Math.hypot(x, y) / 190).toFixed(2));
    if (b.contains(e.target)) hot = [b, x, y];
  }
  if (RACK.hot && (!hot || RACK.hot !== hot[0])) { rackHang(RACK.hot); RACK.hot = null; }
  if (hot && hot[0].dataset.mat !== 'none' && hot[0].querySelector('.fn-tag') && Math.hypot(hot[1], hot[2]) > 4) {
    RACK.hot = hot[0];
    rackHang(hot[0], ((Math.round((Math.atan2(-hot[2], hot[1]) + Math.PI) / (2 * Math.PI) * RACK.turns) % RACK.turns) + RACK.turns) % RACK.turns);
  }
}
{
  const sync0 = syncMaterial, seg = $('#matSeg');
  syncMaterial = function () { const r = sync0.apply(this, arguments); rackFill(); return r; };
  seg.addEventListener('pointermove', e => { if (!skOn('rack') || skStill()) return; RACK.ev = e; RACK.raf = RACK.raf || requestAnimationFrame(rackLight); });
  seg.addEventListener('pointerleave', () => { RACK.ev = null; for (const b of rackBtns()) b.style.removeProperty('--lit'); if (RACK.hot) { rackHang(RACK.hot); RACK.hot = null; } });
  seg.addEventListener('click', e => { if (skOn('rack') && e.target.closest('button')) skSound('click'); });
}
FUN_ON.rack = on => {
  if (on) return rackFill();
  for (const b of rackBtns()) { const im = b.querySelector('.mat-thumb'); if (im) { im.classList.remove('fn-tag'); im.src = materialThumb(b.dataset.mat); } for (const v of ['--px', '--py', '--lit']) b.style.removeProperty(v); }
};

/* ---------------- History: a tape ---------------- */
const TAPE = { el: null, n: 0, slow: 0, back: null };
const tapeAt = () => TAPE.n - fut.length;            // which state is on show (0: the oldest kept)
function tapeReel(x, id) {
  const teeth = Array.from({ length: 6 }, (_, i) => `<path d="M-2.200-13h4.400v6h-4.400z" transform="rotate(${i * 60})"/>`).join('');
  return `<g transform="translate(${x} 66)"><circle class="ht-pack" data-reel="${id}" r="20"/><g class="ht-reel"><circle r="14" fill="#f2f0f5"/><circle r="8" fill="#17151a"/><g fill="#17151a">${teeth}</g><circle cy="-10.500" r="1.200" fill="#c8102a"/></g></g>`;
}
function tapeOpen(x, y) {
  tapeClose(); closePop();
  const here = serialize(), at = hist.length, on = essStepNames([here, ...fut.slice().reverse()], false), off = essStepNames([here, ...hist.slice().reverse()], true);
  TAPE.n = hist.length + fut.length;
  const name = i => (i > at ? on[i - at - 1] : i ? off[at - i] : 'The oldest step kept'), title = skType('HISTORY', { h: 14, k: 1.25, r: 3.5, gap: 6, x: 14, y: 12 });
  const el = TAPE.el = skEl('div', { id: 'histTape' }, `<div class="ht-deck">
      <svg viewBox="0 0 300 112" aria-hidden="true"><path d="${title.d}" fill="none" stroke="currentColor" stroke-width="2"/><rect x="66" y="49" width="168" height="34" rx="17" fill="#0b0a0d"/>${tapeReel(92, 'a')}${tapeReel(208, 'b')}<path d="M92 98H208" stroke="#4a2c1d" stroke-width="3"/><rect x="128" y="53" width="44" height="26" rx="2" fill="#0b0a0d" stroke="#fff" stroke-opacity=".3"/><circle cx="12" cy="101" r="3.500" class="ht-screw"/><circle cx="288" cy="101" r="3.500" class="ht-screw"/></svg><b class="ht-num"></b></div>
    <div class="ht-list" role="listbox" tabindex="0" aria-label="History, newest first">${Array.from({ length: TAPE.n + 1 }, (_, k) => { const i = TAPE.n - k; return `<div role="option" id="ht${i}" data-i="${i}"><small>${i}</small><span>${skEsc(name(i))}</span></div>`; }).join('')}</div>
    <p><kbd>↑</kbd><kbd>↓</kbd> or drag the reels <kbd>Enter</kbd> stay here</p>`);
  el.append(skEl('button', { type: 'button', className: 'icon-btn ht-x', title: 'Close' }, '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>'));
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'History');
  if (SK.panels !== 'drive') el.dataset.plastic = SK.panels === 'deck' ? 'smoke' : 'blue';
  document.body.append(el);
  const b = el.getBoundingClientRect();
  el.style.left = clamp(x, 8, innerWidth - b.width - 8) + 'px'; el.style.top = clamp(y, BAR_H + 4, Math.max(BAR_H + 4, innerHeight - b.height - 8)) + 'px';
  TAPE.back = document.activeElement;
  const list = el.querySelector('.ht-list'), deck = el.querySelector('.ht-deck');
  el.querySelector('.ht-x').onclick = () => tapeClose(true);
  list.onclick = e => { const r = e.target.closest('[data-i]'); if (r) tapeGo(+r.dataset.i); };
  // the reels: a drag to the left winds on to newer steps, to the right back, a step every 12 px
  deck.onpointerdown = e => {
    if (e.button) return;
    e.preventDefault(); list.focus(); deck.setPointerCapture(e.pointerId);
    const x0 = e.clientX, from = tapeAt(); let to = from;
    deck.onpointermove = v => { to = clamp(from + Math.round((x0 - v.clientX) / 12), 0, TAPE.n); clearTimeout(TAPE.wait); if (TAPE.slow < 90) tapeGo(to); else TAPE.wait = setTimeout(() => tapeGo(to), 140); };
    deck.onpointerup = deck.onpointercancel = () => { deck.onpointermove = deck.onpointerup = deck.onpointercancel = null; clearTimeout(TAPE.wait); tapeGo(to); };
  };
  deck.addEventListener('wheel', e => { e.preventDefault(); tapeGo(tapeAt() + (e.deltaY > 0 ? -1 : 1)); }, { passive: false });
  // (a click with the mouse leaves no focus behind, and the next arrow moved the layer on the canvas, which threw away what could be
  // redone: while the tape is open the keys are its own)
  el.addEventListener('focusout', () => setTimeout(() => { if (TAPE.el === el && (!document.activeElement || document.activeElement === document.body)) list.focus({ preventScroll: true }); }));
  addEventListener('pointerdown', tapeAway, true); keyOwner = tapeKey;
  tapeShow(); list.focus({ preventScroll: true });
}
// the keys while it is open. Shortcuts and F keys go on (Ctrl Z winds it); nothing else does: a letter is no tool, and Del or / went
// to the layer behind and threw away what could be redone
function tapeKey(e) {
  const k = e.key, at = document.activeElement;
  if (at && at !== document.body && !TAPE.el.contains(at)) return false;      // (the search or another window opened over it)
  if (e.ctrlKey || e.metaKey || e.altKey || k === 'Tab' || /^(Control|Shift|Alt|Meta|F\d+)$/.test(k)) return false;
  const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10, Home: 1e6, End: -1e6 }[k], button = /^(Enter| )$/.test(k) && e.target.closest?.('#histTape button');
  if (button) return true;               // (its own press)
  e.preventDefault();
  if (k === 'Escape' || k === 'Enter') tapeClose(true); else if (d) tapeGo(tapeAt() + d);
  return true;
}
const tapeAway = e => { if (TAPE.el && !TAPE.el.contains(e.target)) tapeClose(); };
function tapeClose(back) {
  if (!TAPE.el) return;
  clearTimeout(TAPE.wait); removeEventListener('pointerdown', tapeAway, true); keyOwner = null;
  TAPE.el.remove(); TAPE.el = null;
  if (back && TAPE.back && TAPE.back.isConnected && TAPE.back !== document.body) TAPE.back.focus({ preventScroll: true });
}
function tapeGo(i) {
  if (stepsLate || !TAPE.el) return;
  const low = tapeAt() - hist.length, was = tapeAt(), t = performance.now(), one = Math.max(1, Math.abs(i - was));
  i = clamp(i, low, TAPE.n);
  TAPE.busy = true; TOUCH.at = 0;
  try { for (let k = 0; k < 400 && tapeAt() !== i; k++) { const n = fut.length; (tapeAt() > i ? undo : redo)(); TOUCH.at = 0; if (fut.length === n) break; } } finally { TAPE.busy = false; }      // (TOUCH: the count of quick undos keeps out of it, app-touches.js)
  TAPE.slow = (performance.now() - t) / one;
  if (tapeAt() !== was) { skSound('tick'); tapeShow(); }
}
function tapeShow() {
  const el = TAPE.el; if (!el) return;
  const at = tapeAt(), list = el.querySelector('.ht-list'), k = TAPE.n ? at / TAPE.n : 0;
  for (const r of list.children) { const i = +r.dataset.i; r.setAttribute('aria-selected', i === at ? 'true' : 'false'); r.classList.toggle('ahead', i > at); }
  const row = el.querySelector('#ht' + at);
  list.setAttribute('aria-activedescendant', 'ht' + at);
  if (row) list.scrollTop = row.offsetTop - list.clientHeight / 2 + row.offsetHeight / 2;
  el.querySelector('.ht-num').textContent = `${at}/${TAPE.n}`;
  el.style.setProperty('--turn', at * -47 + 'deg');
  el.querySelector('[data-reel="a"]').setAttribute('r', (16 + 9 * Math.sqrt(k)).toFixed(1)); el.querySelector('[data-reel="b"]').setAttribute('r', (16 + 9 * Math.sqrt(1 - k)).toFixed(1));
}
{
  const menu0 = essHistoryMenu, un0 = undo, re0 = redo, ck0 = checkpoint;
  essHistoryMenu = function (x, y) { return skOn('tape') && (hist.length || fut.length) ? tapeOpen(x, y) : menu0.apply(this, arguments); };
  // Ctrl Z and Ctrl Y while it is open wind it too; a new step (something is changed) ends it
  undo = function () { const r = un0.apply(this, arguments); if (TAPE.el && !TAPE.busy) tapeShow(); return r; };
  redo = function () { const r = re0.apply(this, arguments); if (TAPE.el && !TAPE.busy) tapeShow(); return r; };
  checkpoint = function () { tapeClose(); return ck0.apply(this, arguments); };
}
FUN_ON.tape = on => { if (!on) tapeClose(); };
