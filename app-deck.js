/* Typegen app: the Command deck (F4, Window › Command deck, the mark at the left of the menu bar): the app's places on a
   tilted board of tiles, each with a live figure, and an orange diamond where something wants attention (work not saved to a
   file, an autosave that fails, a text's font that is not installed). A click, or arrows and Enter, goes there; F4 or Esc
   leaves. Shares one scope with the other app files (see app.js).
   DECK_TILES: a tile is { id, at: [x, y, w, h] on the board, cut (its outline), hue, label, bar, say() → { num, note, alert,
   on }, art (its faint picture), paint(el) (pictures of the work, put in after the board is up), go() }. A new place is a row
   there. Off under ?regress (deckShow() in a scene). Check: node _test/regress/ui.js deck */
'use strict';

/* ---------------- the places ---------------- */
const DECK = { el: null, at: '', raf: 0, menu: !skRegress || skAsked, back: null };
const DECK_W = 1216, DECK_H = 500;
const deckText = () => font.design.layers.filter(l => l.kind === 'text');
// a text layer whose installed font is not on this computer (known once the list has been read: app-fonts.js)
const deckLost = () => (sysFonts.seen ? deckText().find(l => /^sys:/.test(l.family || '') && !sysFonts.fams.has(l.family.slice(4))) : null);
const deckMode = m => () => (font.mode === m ? undefined : setMode(m));
const deckAgo = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const hexAt = (x, y, r) => 'M' + [0, 1, 2, 3, 4, 5].map(i => `${(x + Math.cos((i * 60 - 90) * Math.PI / 180) * r).toFixed(1)} ${(y + Math.sin((i * 60 - 90) * Math.PI / 180) * r).toFixed(1)}`).join('L') + 'Z';
const deckHexes = (x, y, r, n, cols) => Array.from({ length: n }, (_, i) => { const row = Math.floor(i / cols), c = i % cols; return hexAt(x + c * r * 1.86 + (row % 2) * r * 0.93, y + row * r * 1.62, r); });
const DECK_TILES = [
  { id: 'project', at: [70, 14, 270, 152], cut: 'tl58', pale: true, label: () => (font.name || '').trim() || 'Untitled', bar: 'Save project',
    say: () => (saveFailed ? { note: 'Not kept in this browser: save a file', alert: 'the work is not being kept in this browser' } : essDirty ? { note: 'Changes not in a file yet', alert: 'changes not saved to a file' } : { note: 'No unsaved changes' }), go: () => saveProject() },
  { id: 'design', at: [354, 14, 250, 152], cut: 'br14', hue: 'blue', label: 'Design', bar: 'Endless canvas', tag: 'Layers', say: () => ({ num: String(font.design.layers.length), on: designing() }), go: deckMode('design'),
    art: '<path d="M24 100C44 34 68 128 92 78S124 40 142 60" stroke-width="7"/><circle cx="24" cy="100" r="8" fill="currentColor"/><rect x="134" y="52" width="16" height="16"/>' },
  { id: 'layers', at: [618, 0, 200, 420], cut: 'bar', hue: 'lime', label: 'Layers', bar: 'Stack and settings', say: () => ({ num: String(font.design.layers.length), note: font.design.layers.filter(l => !l.visible).length ? font.design.layers.filter(l => !l.visible).length + ' hidden' : '' }),
    go: () => { if (!designing()) setMode('design'); togglePanel('layers', true); }, paint: deckLayers },
  { id: 'boards', at: [832, 34, 180, 164], cut: 'bl16', hue: 'amber', top: true, label: 'Artboards', bar: 'Pages to export', say: () => ({ num: String((font.design.boards || []).length) }),
    go: () => { if (!designing()) setMode('design'); const bs = font.design.boards || []; if (!bs.length) return setTool('board'); zoomToBox([Math.min(...bs.map(b => b.x)), Math.min(...bs.map(b => b.y)), Math.max(...bs.map(b => b.x + b.w)), Math.max(...bs.map(b => b.y + b.h))]); draw(); }, paint: deckBoards },
  { id: 'brushes', at: [1026, 84, 190, 114], cut: 'tr62', hue: 'amber', label: 'Brushes', bar: 'Pick a brush', say: () => ({ note: (font.brushes.find(b => b.id === brushId()) || {}).name || '' , num: String(font.brushes.length) }), go: () => { if (in3d()) setMode('design'); setTool('brush'); brushHudOpen(true); },
    art: '<path d="M16 70C40 18 58 84 84 34" stroke-width="9" stroke-linecap="round"/><path d="M12 82l12-3-7-8z" fill="currentColor"/>' },
  { id: 'font', at: [0, 180, 200, 190], cut: 'bl62', label: 'Font', bar: 'Glyph by glyph', rule: 'lime', say: () => ({ num: deckGlyphs().join('/'), on: inFont() }), go: deckMode('font'), paint: deckLetters },
  { id: 'lettering', at: [214, 180, 170, 190], cut: 'br14', hue: 'amber', label: 'Lettering', bar: 'One word', say: () => ({ note: (font.piece.text || '').slice(0, 12), on: lettering() }), go: deckMode('lettering'),
    art: '<path d="M26 96V34h44M26 64h34M92 34v62h40" stroke-width="10"/><path d="M18 112h128M18 22h128" stroke-dasharray="4 5" stroke-width="2"/>' },
  { id: '3d', at: [398, 180, 206, 190], cut: 'bl62b', hue: 'lime', label: '3D', bar: 'Full-window view', say: () => ({ num: String(((font.scene3d && font.scene3d.objects) || []).length || ''), on: in3d() }), go: deckMode('3d'),
    art: '<path d="M96 18l46 24v52l-46 24-46-24V42z M50 42l46 24 46-24M96 66v52" stroke-width="5"/><path d="M96 18l46 24-46 24-46-24z" fill="currentColor" fill-opacity=".5"/>' },
  { id: 'export', at: [832, 212, 384, 208], cut: 'br78', hue: 'blue', short: true, big: true, label: 'Export', bar: 'Files for the world', tag: 'File kinds', say: () => ({ num: String(deckKinds().length) }), go: () => (SK.drive ? dvRackOpen() : exportMenu($('#exportBtn'))),
    art: () => deckKinds().map((k, i) => { const x = 176 + (i % 3) * 62 + (Math.floor(i / 3) % 2) * 31, y = 76 + Math.floor(i / 3) * 54, t = skTypeFit(k, { h: 11, k: 0.7, r: 2, gap: 3.4, x: 0, y: 0 }, 38); return `<path d="${hexAt(x, y, 33)}" fill="currentColor" fill-opacity=".34" stroke="none"/><path transform="translate(${(x - t.w / 2).toFixed(1)} ${y - 5.5})" d="${t.d}" stroke="#c9ccd3" stroke-width="1.700"/>`; }).join('') + '<path d="M66 40v62M38 78l28 28 28-28M26 124h80" stroke-width="10"/>' },
  { id: 'text', at: [62, 384, 158, 96], cut: 'tl12', hue: 'blue', label: 'Text', bar: 'Set type', say: () => { const n = deckLost(); return { num: String(deckText().length), alert: n ? `the font ${n.family.slice(4)} is not installed` : '' }; },
    go: () => { if (!designing()) setMode('design'); const l = deckLost() || deckText()[deckText().length - 1]; if (l) { selectLayer(l.id); zoomToBox(layerBox(l)); draw(); } else setTool('text'); }, art: '<path d="M14 24h52M40 24v46M28 70h24" stroke-width="8"/>' },
  { id: 'snaps', at: [234, 384, 150, 96], cut: 'br14', hue: 'lime', label: 'Snapshots', bar: 'Go back in time', say: () => ({ num: DECK.snaps ? String(DECK.snaps.length) : '', note: DECK.snaps && DECK.snaps[0] ? deckAgo(DECK.snaps[0].t) : '' }), go: () => (DECK.snaps && DECK.snaps.length ? essSnapMenu(innerWidth / 2 - 160, 120) : essSnapshot('manual')) },
  { id: 'prefs', at: [398, 384, 206, 96], cut: 'br40', label: 'Preferences', bar: 'Skins, locks, colour', rule: 'amber', say: () => ({}), go: () => openPrefs('skins'),
    art: '<g transform="translate(177 32) scale(.72)"><circle r="17" stroke-width="7"/><path d="M0-30v10M0 20v10M-30 0h10M20 0h10M-21-21l7 7M14 14l7 7M-21 21l7-7M14-14l7-7" stroke-width="8"/></g>' },
];
function deckGlyphs() { const n = Object.keys(font.glyphs); return [n.filter(cp => !isEmpty(font.glyphs[cp])).length, Math.max(n.length, tiles.size)]; }
const deckKinds = () => { try { return dvSorted().sticks.map(s => s.kind); } catch (e) { return []; } };

/* ----- pictures of the work on the tiles ----- */
const deckInk = (w, h) => { const d = Math.min(2, (devicePixelRatio || 1) * 1.2), c = skEl('canvas', { width: Math.ceil(w * d), height: Math.ceil(h * d) }); c.style.width = w + 'px'; c.style.height = h + 'px'; return [c, d]; };
// the layers, top first, in a lattice of diamonds, and the one in hand large in its frame
function deckLayers(box) {
  const ls = font.design.layers.filter(l => l.visible && !l.adjust && (isBox(l) || !isEmpty(l))).slice(-8).reverse(), S = 46;
  const at = [[22, 0], [47, 25], [72, 0], [97, 25], [122, 0], [22, 50], [72, 50], [122, 50]], pic = (l, w, h) => { const [c, d] = deckInk(w, h); try { paintThumb(c, l, {}, w, h, d); } catch (e) { /* not ready to be drawn */ } return c; };
  at.forEach(([x, y], i) => { const n = skEl('i', { className: 'dk-dia' }); n.style.left = 11 + x + 'px'; n.style.top = 54 + y + 'px'; if (ls[i]) { n.append(pic(ls[i], S, S)); n.classList.add('has'); } box.append(n); });
  const cur = currentLayer(), f = skEl('i', { className: 'dk-frame' });
  if (cur && !cur.adjust && (isBox(cur) || !isEmpty(cur))) f.append(pic(cur, 150, 118));
  f.append(skEl('b', { textContent: (cur && cur.name || '').slice(0, 24) }));
  box.append(f);
}
function deckBoards(box) {                           // the artboards as they lie on the canvas
  const bs = font.design.boards || [], W = 150, H = 74;
  if (!bs.length) return box.append(skEl('i', { className: 'dk-art' }, '<svg viewBox="0 0 180 164"><path d="M58 40v78h62V40zM46 52h86M46 106h86M70 28v102M108 28v102" stroke-width="4"/></svg>'));
  const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)), k = Math.min(W / (Math.max(...bs.map(b => b.x + b.w)) - x0), H / (Math.max(...bs.map(b => b.y + b.h)) - y0));
  const svg = bs.slice(0, 60).map(b => `<rect x="${((b.x - x0) * k).toFixed(1)}" y="${((b.y - y0) * k).toFixed(1)}" width="${Math.max(2, b.w * k - 2).toFixed(1)}" height="${Math.max(2, b.h * k - 2).toFixed(1)}" fill="currentColor" fill-opacity=".55" stroke-width="1.200"/>`).join('');
  box.append(skEl('i', { className: 'dk-map' }, `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${svg}</svg>`));
}
function deckLetters(box) {                          // letters of the font in hexagons
  const has = Object.keys(font.glyphs).map(Number).filter(cp => !isEmpty(font.glyphs[cp])), cps = [...new Set([curCp, ...has])].filter(cp => has.includes(cp)).slice(0, 8), W = 176, H = 100, r = 24, k = r * 1.4 / rows();
  const H8 = deckHexes(30, 27, r, 8, 4).slice(0, 7), svg = H8.map((d, i) => {
    const [x, y] = [30 + (i % 4) * r * 1.86 + (Math.floor(i / 4) % 2) * r * 0.93, 27 + Math.floor(i / 4) * r * 1.62], cp = cps[i], g = cp != null && font.glyphs[cp];
    return `<path d="${d}" fill="currentColor" fill-opacity="${g ? 0.42 : 0.2}" stroke="none"/>` + (g ? `<path transform="translate(${(x - g.adv * font.style.width * k / 2).toFixed(2)} ${(y - rows() * k / 2 + font.metrics.ascent * k).toFixed(2)}) scale(${k.toFixed(4)}) ${svgGlyphTf()}" d="${gpath(cp).d}" fill="#d9dbe1" fill-rule="nonzero" stroke="none"/>` : '');
  }).join('');
  box.append(skEl('i', { className: 'dk-hexes' }, `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${svg}</svg>`));
}

/* ---------------- the board, drawn ---------------- */
// a tile's outline: its corners cut or rounded
function deckPath(cut, w, h) {
  const n = +(cut.match(/\d+/) || [0])[0], c = 7;
  if (/^tl5/.test(cut)) return `M0 ${n}Q2 ${n * 0.5} ${n * 0.72} 0H${w}V${h}H0Z`;
  if (/^tl/.test(cut)) return `M${n} 0H${w}V${h}H0V${n}Z`;
  if (/^br[1-4]/.test(cut)) return `M0 0H${w - c * 3}l${c} ${c * 0.6}H${w}V${h - n}L${w - n} ${h}H0Z`;
  if (/^br/.test(cut)) return `M0 0H${w - 90}l6 5H${w}V${h - n}Q${w} ${h} ${w - n} ${h}H0Z`;
  if (/^tr/.test(cut)) return `M0 0H${w - n}Q${w} 0 ${w} ${n}V${h}H0Z`;
  if (/^bl1/.test(cut)) return `M0 0H${w}V${h}H${n}L0 ${h - n}Z`;
  if (/^bl/.test(cut)) return `M0 0H${w - 26}l6 5H${w}V${h}H${n}Q0 ${h} 0 ${h - n}Z`;
  return `M4 12H${w - 4}V${h - 26}L${w - 34} ${h}H0V${h - 34}L4 ${h - 40}Z`;
}
function deckTile(t) {
  const [x, y, w, h] = t.at, s = t.say(), label = typeof t.label === 'function' ? t.label() : t.label, art = typeof t.art === 'function' ? t.art() : t.art, d = deckPath(t.cut, w, h);
  const b = skEl('button', { type: 'button', className: 'dk' + (t.pale ? ' pale' : '') + (t.big ? ' big' : '') + (s.on ? ' here' : '') + (t.short ? ' short' : '') + (t.id === 'layers' ? ' tall' : '') });
  b.dataset.tile = t.id; b.dataset.hue = t.hue || '';
  b.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;clip-path:none`;
  b.setAttribute('aria-label', [label + (t.pale ? ', ' + t.bar : ''), s.num ? s.num + ' ' + (t.id === 'font' ? 'glyphs drawn' : t.id === 'export' ? 'kinds of file' : t.id === 'design' || t.id === 'layers' ? 'layers' : t.id === '3d' ? 'objects' : '') : '', s.note, s.on && 'you are here', s.alert && 'needs attention: ' + s.alert].filter(Boolean).join(', ').replace(/ ,/g, ','));
  b.title = s.alert ? s.alert[0].toUpperCase() + s.alert.slice(1) : '';
  const barW = t.short ? 148 : w, bh = t.big ? 24 : 21, slope = t.hue && !t.short ? `M0 ${h - bh - 2}H${w}V${h}H0Z` : '';
  b.innerHTML = `<svg class="dk-shape" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path class="dk-glow" d="${d}"/><path class="dk-rim" d="${d}"/><path class="dk-face" d="${d}"/>
      <clipPath id="dkc-${t.id}"><path d="${d}"/></clipPath><g clip-path="url(#dkc-${t.id})">${t.pale ? `<path class="dk-hatch" d="${Array.from({ length: 60 }, (_, i) => `M${i * 7 - 40} ${h - 44}l-26 30`).join('')}"/>` : `<path class="dk-lines" d="${Array.from({ length: 5 }, (_, i) => `M${w * 0.5} ${h * 0.42 + i * 6}h${w * (0.42 - (i % 3) * 0.06)}`).join('')}M${w * 0.78} 0v${h}"/>`}
      ${t.top ? `<rect class="dk-bar" width="${w}" height="5"/>` : ''}${slope ? `<path class="dk-bar" d="${slope}"/>${t.id === 'design' ? `<path d="M${w - 40} ${h - 23}h40v23h-40z" fill="#1c1e22"/><path class="dk-bar" d="M${w - 34} ${h - 21}h34v4h-34zM${w - 34} ${h - 13}h34v4h-34zM${w - 34} ${h - 5}h26v4h-26z"/>` : `<path d="M${w - 22} ${h}l22-19v6l-15 13z" fill="#1c1e22"/>`}` : t.short ? `<rect class="dk-bar" x="16" y="${h - 36}" width="${barW}" height="${bh}"/>` : ''}<path class="dk-on" d="${d}"/></g></svg>
    ${art ? `<i class="dk-art"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${art}</svg></i>` : ''}<i class="dk-pics"></i>
    ${t.tag ? `<em>${t.tag}</em>` : ''}<span class="dk-num">${skEsc(s.num || '')}</span><span class="dk-note">${skEsc(s.note || '')}</span>
    <span class="dk-label">${skEsc(label)}</span>${t.rule ? `<i class="dk-rule" data-hue="${t.rule}"></i>` : ''}<span class="dk-sub">${skEsc(t.bar)}</span><i class="dk-alert"${s.alert ? '' : ' hidden'}></i>
    <i class="dk-tick" aria-hidden="true"></i>`;
  b.onclick = () => { deckHide(); t.go(); };
  return b;
}
// the desk the board lies on: traces, crosses and marks printed on pale metal
function deckDesk() {
  const R = skRand('desk'), W = 2200, H = 1300;
  let tr = '', cr = '', dots = '';
  for (let k = 0; k < 20; k++) {                     // bundles of traces: along, a slope, along again
    let x = R() * W, y = R() * H; const n = 2 + Math.floor(R() * 5), a = 60 + R() * 260, s = 30 + R() * 90, up = R() < 0.5 ? -1 : 1, b = 80 + R() * 300, turn = R() < 0.4;
    for (let i = 0; i < n; i++) { const o = i * 8; tr += turn ? `M${x + o} ${y}v${a}l${up * s} ${s}v${b}` : `M${x} ${y + o}h${a - i * 3}l${s} ${up * s}h${b}`; if (R() < 0.5) dots += `M${turn ? x + o : x} ${turn ? y : y + o}h.1`; }
  }
  for (let k = 0; k < 60; k++) { const x = R() * W, y = R() * H; cr += `M${x - 6} ${y}h12M${x} ${y - 6}v12`; }
  const T = skType('TYPEGEN', { h: 92, k: 1.5, r: 22, gap: 34, x: 160, y: 120 });
  return `<svg class="dk-desk" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${T.d}" class="dk-word"/><path d="${tr}" class="dk-tr"/><path d="${dots}" class="dk-dots"/><path d="${cr}" class="dk-cr"/>
    <g class="dk-kit"><path d="M1530 90h330l40 40v170l-30 30h-340l-26-30V120z"/><path d="M130 930h420l34 34v190H96V964z"/><path d="M1240 1010h560v170h-600v-130z"/><circle cx="1960" cy="560" r="96"/></g>
    <g class="dk-ring"><circle cx="1960" cy="560" r="124"/><circle cx="1960" cy="560" r="108" stroke-dasharray="150 40"/><circle cx="1960" cy="560" r="70"/><circle cx="1960" cy="560" r="44" class="dk-knob"/></g>
    <g class="dk-keys">${Array.from({ length: 48 }, (_, i) => `<rect x="${1262 + (i % 12) * 43}" y="${1036 + Math.floor(i / 12) * 32}" width="37" height="26" rx="4"/>`).join('')}</g>
    <path class="dk-hz" d="${Array.from({ length: 12 }, (_, i) => `M${150 + i * 20} 1090l34-70h10l-34 70z`).join('')}"/></svg>`;
}

/* ---------------- opening, moving, leaving ---------------- */
// the parts that never change, made once (in a quiet moment after the start, so the first press is as quick as the next)
function deckBuild() {
  if (DECK.el) return;
  DECK.el = skEl('dialog', { id: 'deck' });
  DECK.el.setAttribute('aria-label', 'Command deck'); DECK.el.setAttribute('aria-modal', 'true');
  document.body.append(DECK.el);
  DECK.el.innerHTML = `<div class="dk-room"><div class="dk-plane">${deckDesk()}<div class="dk-board"></div></div></div>
    <button type="button" class="dk-back" title="Back to the work (Esc)"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M16 4L7 12l9 8" stroke-width="3.500" stroke-linejoin="miter"/></svg><span>Back</span></button>
    <button type="button" class="dk-back dk-find" title="Search every command (Ctrl P)"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="10" cy="10" r="6" stroke-width="3"/><path d="M15 15l6 6" stroke-width="3"/></svg><span>Search</span></button>
    <p class="dk-help"><kbd>←</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd> to look round <kbd>Enter</kbd> to go <kbd>F4</kbd> to leave</p>`;
  DECK.el.querySelector('.dk-back').onclick = () => deckHide();
  DECK.el.querySelector('.dk-find').onclick = () => { deckHide(); cmdOpen(); };
  DECK.el.addEventListener('keydown', e => {
    if (e.key !== 'F4') e.stopPropagation();
    if ((e.ctrlKey || e.metaKey) && /^[a-z]$/i.test(e.key)) { e.preventDefault(); if (e.key.toLowerCase() === 'p') { deckHide(); cmdOpen(); } return; }
    if (e.key === 'Escape') { e.preventDefault(); return deckHide(); }
    if (e.key === 'Tab') { const all = [...DECK.el.querySelectorAll('button')], i = all.indexOf(document.activeElement); e.preventDefault(); return all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus(); }
    skArrows(DECK.el, e);
  });
  DECK.el.addEventListener('click', e => { if (!e.target.closest('button')) deckHide(); });      // (the desk beside the board)
  DECK.el.addEventListener('pointermove', deckLean);
}
if (DECK.menu) setTimeout(() => (window.requestIdleCallback || setTimeout)(() => deckBuild()), 2500);
function deckShow() {
  if (DECK.el && DECK.el.open) return deckHide();
  if (document.querySelector('dialog[open]') || EXP && drag) return;
  closePop(); if (typeof cmdClose === 'function' && !cmdBox.hidden) cmdClose();
  if (typeof SeedLib !== 'undefined') SeedLib.close();      // (it lies over the board, and a press on it took the board's keys: Esc no longer closed it)
  DECK.back = document.activeElement;
  deckBuild();
  deckFill();
  DECK.el.show();                      // (not showModal: making the whole page inert takes the browser longer than all of this. The open dialog owns the keys as every other one does, and Tab stays in it)
  deckFit();
  (DECK.el.querySelector(`[data-tile="${DECK.at || (designing() ? 'design' : font.mode)}"]`) || DECK.el.querySelector('.dk')).focus();
}
// Esc from outside it closes the board too (the focus is on nothing once a label or a picture has been pressed)
addEventListener('keydown', e => { if (e.key !== 'Escape' || !DECK.el || !DECK.el.open || DECK.el.contains(e.target)) return; e.preventDefault(); e.stopImmediatePropagation(); deckHide(); }, true);
function deckHide() {
  if (!DECK.el || !DECK.el.open) return;
  DECK.at = document.activeElement?.dataset?.tile || DECK.at;
  DECK.el.close();
  if (DECK.back && DECK.back.isConnected && DECK.back !== document.body) DECK.back.focus({ preventScroll: true }); else document.activeElement?.blur?.();
}
function deckFill() {
  const board = DECK.el.querySelector('.dk-board'), els = DECK_TILES.map(deckTile), n = hist.length, most = 80;
  board.replaceChildren(...els, skEl('div', { className: 'dk-strip' }, `<b style="width:${(8 + 92 * n / most).toFixed(1)}%"></b><span>${dvMany(n, 'step')} to undo${fut.length ? ', ' + fut.length + ' to redo' : ''}</span>`));
  const later = () => {                              // (pictures and what has to be read: once the board is up)
    if (!DECK.el.open || !els[0].isConnected) return;
    DECK_TILES.forEach((t, i) => { if (t.paint) try { t.paint(els[i].querySelector('.dk-pics')); } catch (e) { /* the tile goes without */ } });
    Promise.all([essSnapTx('readonly', s => s.count()), essSnapTx('readonly', s => s.openCursor(null, 'prev'))]).then(([n, c]) => { const l = DECK.snaps = c ? [{ t: c.value.t }] : []; l.length = n;      // (how many, and the last one: not all of them read)
      const i = DECK_TILES.findIndex(t => t.id === 'snaps'), s = DECK_TILES[i].say(), e = els[i]; e.querySelector('.dk-num').textContent = s.num; e.querySelector('.dk-note').textContent = s.note; e.setAttribute('aria-label', `Snapshots, ${s.num} kept${s.note ? ', last ' + s.note : ''}`); }).catch(() => {});
  };
  if (skStill()) setTimeout(later, 0); else requestAnimationFrame(() => setTimeout(later, 0));
}
// the board as large as the window allows (zoom, not a scale: its letters stay sharp)
function deckFit() { if (DECK.el && DECK.el.open) DECK.el.querySelector('.dk-plane').style.zoom = clamp(Math.min(innerWidth * 0.9 / DECK_W, innerHeight * 0.74 / DECK_H), 0.45, 1.6).toFixed(3); }
addEventListener('resize', deckFit);
// it leans a little to the pointer
function deckLean(e) {
  if (skStill() || DECK.raf) return;
  const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
  DECK.raf = requestAnimationFrame(() => { DECK.raf = 0; const s = DECK.el.querySelector('.dk-plane').style; s.setProperty('--lx', (x * 5).toFixed(2) + 'deg'); s.setProperty('--ly', (-y * 4).toFixed(2) + 'deg'); });
}
// (capture on the window: from a field and from the 3D view too)
addEventListener('keydown', e => {
  if (e.key !== 'F4' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !DECK.menu || drag) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!e.repeat) deckShow();
}, true);
{
  const win0 = windowMenuItems;
  windowMenuItems = function () { return DECK.menu ? [{ label: 'Command deck', kbd: 'F4', run: () => deckShow() }, 'sep', ...win0()] : win0(); };
  if (DECK.menu) {                                   // the mark in the menu bar opens it too
    const m = $('#menuBar .mb-logo'); m.removeAttribute('aria-hidden'); m.setAttribute('role', 'button'); m.tabIndex = 0; m.title = 'Command deck (F4)'; m.setAttribute('aria-label', 'Command deck'); m.classList.add('dk-open');
    m.onclick = () => deckShow(); m.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); deckShow(); } });
  }
}
