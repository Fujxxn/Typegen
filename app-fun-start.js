/* Typegen app: how to begin, on an empty canvas (the switch 'start', app-fun.js): stickers lying where the work will be, each a
   button that does the first thing (take the brush, set type, place a picture, draw a shape; in Lettering a word to start from;
   in an empty 3D scene the first object). Only the stickers take a press: round them the canvas works as always. They are gone
   with the first tool, stroke, layer or word, and come back only when the canvas is empty again with the Move tool in hand.
   The first-run message says the same in words, so where they show it stays away. Shares one scope with the other app files
   (see app.js). Check: node _test/regress/ui.js fun-start */
'use strict';

const START = { el: null, mode: '', key: '' };
// the drawings, 120 x 96: a white die-cut edge is drawn round the picture's own outline
const startCut = (shape, art) => `<svg viewBox="-6 -6 132 108" aria-hidden="true"><g class="fs-under">${shape}</g><g class="fs-edge">${shape}</g>${art}</svg>`;
const startWord = (w, c, k = 1) => { const t = skTypeFit(w, { h: 42, k: 0.9 * k, r: 9, gap: 11, x: 0, y: 0 }, 100), at = `translate(${(60 - t.w / 2).toFixed(1)} 28)`; return startCut(`<path d="${t.d}" transform="${at}" fill="none" stroke-width="14"/>`, `<path d="${t.d}" transform="${at}" fill="none" stroke="${c}" stroke-width="12"/><path d="${t.d}" transform="${at} translate(-1.500 -2)" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2.500"/>`); };
const START_ART = {
  brush: () => { const d = 'M12 66C22 22 44 12 48 38S30 78 52 72S74 18 88 28S74 66 84 70S102 60 108 46'; return startCut(`<path d="${d}" fill="none" stroke-width="15"/>`, `<defs><linearGradient id="fsb" x2="1" y2=".6"><stop stop-color="#ff7a1a"/><stop offset=".5" stop-color="#e01e5a"/><stop offset="1" stop-color="#6b2ad0"/></linearGradient></defs><path d="${d}" fill="none" stroke="url(#fsb)" stroke-width="15"/><path d="M14 58C24 24 42 16 45 34" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3"/>`); },
  text: () => { const f = '<path d="M8 20H54V34H46V31H38V76H43V84H19V76H24V31H16V34H8Z"/><path d="M62 84V76H67V34H62V26H78V44Q84 38 93 38Q110 38 110 60Q110 85 91 85Q83 85 78 79V84ZM78 60Q78 74 87 74Q97 74 97 61Q97 49 88 49Q78 49 78 60Z" fill-rule="evenodd"/>'; return startCut(f, `<g fill="#1557e6">${f}</g><path d="M11 23H51M27 34V73M70 30V74" stroke="#9cc3ff" stroke-width="2.500" fill="none"/>`); },
  picture: () => startCut('<rect x="10" y="10" width="100" height="78" rx="4"/>', '<g><rect x="10" y="10" width="100" height="78" rx="4" fill="#fff"/><rect x="16" y="16" width="88" height="58" fill="#8fd0ff"/><circle cx="82" cy="33" r="10" fill="#ffd400"/><path d="M16 74V58L38 36L58 60L70 50L104 74Z" fill="#13a35a"/><path d="M38 36L30 44L38 47L44 43Z" fill="#fff"/><path d="M110 70V84Q110 88 106 88H88Z" fill="#c9c7d1"/><path d="M88 88L92 72L110 70Z" fill="#fff" stroke="#b1aeba"/></g>'),
  shape: () => { const p = Array.from({ length: 20 }, (_, i) => { const a = i / 20 * 6.2832, r = i % 2 ? 41 : 31; return `${(60 + Math.cos(a) * r).toFixed(1)} ${(49 + Math.sin(a) * r).toFixed(1)}`; }).join('L'), s = `<path d="M${p}Z" stroke-linejoin="round"/>`; return startCut(s, `<path d="M${p}Z" fill="#ffc21a" stroke="#ffc21a" stroke-width="5" stroke-linejoin="round"/><circle cx="60" cy="49" r="13" fill="#e01e5a"/><path d="M34 36Q42 22 58 19" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="4"/>`); },
  cube: () => { const s = '<path d="M60 8L104 30V72L60 94L16 72V30Z" stroke-linejoin="round"/>'; return startCut(s, '<path d="M60 8L104 30L60 52L16 30Z" fill="#c4ee5a"/><path d="M16 30L60 52V94L16 72Z" fill="#5f8d12"/><path d="M104 30L60 52V94L104 72Z" fill="#8fc71c"/><path d="M60 12L96 30" stroke="#fff" stroke-opacity=".7" stroke-width="3"/>'); },
};
const startType = w => () => { const i = $('#wordIn'); i.value = w; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); };
const START_SETS = {      // [the picture, its name, its key, what it does]
  design: [['brush', 'Draw', 'B', () => setTool('brush')], ['text', 'Set type', 'T', () => setTool('text')], ['picture', 'Place a picture', '', () => $('#mediaIn').click()], ['shape', 'Add a shape', 'U', () => setTool('shapes')]],
  lettering: [['=HELLO', 'Start with Hello', '', startType('Hello')], ['=MOON', 'Start with Moon', '', startType('Moon')], ['=ACID', 'Start with Acid', '', startType('Acid')]],
  '3d': [['cube', 'Add an object', 'Shift A', () => document.querySelector('.f3d-bar, #optBar') && startAdd()]],
};
function startAdd() { const b = [...document.querySelectorAll('#optBar button')].find(x => x.textContent.trim().startsWith('Add')); if (b) b.click(); }
const START_FOOT = { design: 'or drop a picture anywhere', lettering: 'or type your own at the top left', '3d': 'the scene is empty' };
// whether the canvas on show has nothing on it yet and nothing has been begun
function startWant() {
  if (!skOn('start') || !booted || drag) return '';
  if (designing()) return tool === 'move' && designEmpty() && !(typeof SMARTS !== 'undefined' && SMARTS.length) ? 'design' : '';
  if (lettering()) return !(piece().text || '').trim() ? 'lettering' : '';
  if (in3d()) return m3dOn() && F3D.cam && font.scene3d && !font.scene3d.objects.length ? '3d' : '';
  return '';
}
function startSync() {
  const m = startWant();
  if (!m) { if (START.el) { START.el.remove(); START.el = null; START.mode = ''; } return; }
  if (START.mode !== m) {
    if (START.el) START.el.remove();
    const el = START.el = skEl('div', { id: 'fnStart' }), row = skEl('div', { className: 'fs-row' });
    el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Ways to begin');
    START_SETS[m].forEach(([art, name, kbd, go], i) => {
      const inks = ['#e0182c', '#1557e6', '#12912a'], b = skEl('button', { type: 'button', title: name + (kbd ? ` (${kbd})` : '') }, `${art[0] === '=' ? startWord(art.slice(1), inks[i]) : START_ART[art]()}<span>${m === 'lettering' ? '' : skEsc(name)}${kbd ? `<kbd>${kbd}</kbd>` : ''}</span>`);
      b.style.setProperty('--r', [-5, 3, -2.5, 6][i] + 'deg');
      b.onclick = () => { skSound('peel'); go(); startSync(); };
      row.append(b);
    });
    el.append(row, skEl('p', {}, `<span>${START_FOOT[m]}</span><span><kbd>Ctrl</kbd><kbd>P</kbd> finds any command</span><span><kbd>?</kbd> every shortcut</span>`));
    document.body.append(el); START.mode = m; START.key = '';
  }
  // in the middle of the canvas that is free, over the line Lettering paints there
  const r = cv.getBoundingClientRect(), s = insets(), key = [r.left, r.top, r.width, r.height, s.l, s.r].join();
  if (key === START.key) return;
  START.key = key;
  const w = r.width - s.l - s.r;
  START.el.style.left = r.left + s.l + w / 2 + 'px'; START.el.style.top = r.top + r.height * (m === 'lettering' ? 0.3 : 0.47) + 'px';
  START.el.style.setProperty('--k', clamp(w / 760, 0.55, 1).toFixed(3));
}
{
  const draw0 = draw, tool0 = setTool;
  draw = function () { const r = draw0.apply(this, arguments); startSync(); return r; };
  setTool = function () { const r = tool0.apply(this, arguments); if (booted) startSync(); return r; };
  // the first press on the work itself: out of the way before it draws anything
  cv.addEventListener('pointerdown', () => { if (START.el) { START.el.remove(); START.el = null; START.mode = ''; } }, true);
}
// asked by the first-run message (firstTip, app-boot.js): shown here, it need not be said
function startSays() { startSync(); if (START.el && firstTipOn()) $('#toast').hidden = true; return !!START.el; }
FUN_ON.start = () => startSync();
