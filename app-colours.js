/* Typegen app: the Colours window of design mode. A colour picker and a hex field for what it colours (the selected
   layer's fill, its outline or its shadow, or the canvas background), the document's swatches (kept with the project)
   and the colours used lately. Click a swatch to use it, + keeps the current colour, right-click a swatch to remove it.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- colours ---------------- */
const DEFAULT_SWATCHES = ['#111111', '#ffffff', '#8a8f98', '#e01e5a', '#ff7262', '#f5a623', '#ffd400', '#1abc9c', '#2eb67d', '#0d99ff', '#5b5bf0', '#a259ff', '#ff6bd6', '#6d4c41', '#203040', '#fff8ee'];
const COLOUR_TARGETS = [['fill', 'Fill'], ['outline', 'Outline'], ['shadow', 'Shadow'], ['bg', 'Background']];
let colourTarget = 'fill';
const recentColours = [];
const swatchesOf = () => font.design.swatches || DEFAULT_SWATCHES;

// what the current target is now, and whether it can be coloured
function colourNow() {
  const l = currentLayer();
  if (colourTarget === 'bg') { const b = font.design.bg || '#ffffff'; return { ok: true, hex: b === 'transparent' ? '#ffffff' : b }; }
  if (colourTarget === 'fill') return l.kind === 'media' ? { ok: false, why: 'Pictures have no fill colour' } : { ok: true, hex: l.color || '#111111' };
  if (colourTarget === 'outline') return l.kind === 'media' ? { ok: false, why: 'Pictures have no outline' } : { ok: true, hex: (l.outline && l.outline.color) || OUTLINE_DEF.color };
  return { ok: true, hex: (l.shadow && l.shadow.color) || SHADOW_DEF.color };
}
// live: true while the picker is dragged (one undo step for the whole drag, taken at its start)
function applyColour(hex, live) {
  const now = colourNow();
  if (!now.ok) return toast(now.why);
  if (live) propStart(); else checkpoint();
  const l = currentLayer();
  if (colourTarget === 'bg') font.design.bg = hex;
  else if (colourTarget === 'fill') l.color = hex;
  else if (colourTarget === 'outline') { l.outline = { ...OUTLINE_DEF, ...l.outline, color: hex, on: true }; }
  else l.shadow = { ...SHADOW_DEF, ...l.shadow, color: hex, on: true };
  draw();
  if (!live) { useRecent(hex); scheduleSave(); renderLayers(); }
}
function useRecent(hex) {
  const i = recentColours.indexOf(hex);
  if (i >= 0) recentColours.splice(i, 1);
  recentColours.unshift(hex);
  recentColours.length = Math.min(recentColours.length, 12);
}
function renderColours() {
  const box = $('#colourBody');
  if (!box || !designing() || !layout.colours.open) return;
  const now = colourNow(), mk3 = (tag, props) => Object.assign(document.createElement(tag), props);
  const seg = mk3('div', { className: 'pf-seg col-targets', role: 'radiogroup' });
  for (const [k, name] of COLOUR_TARGETS) {
    const b = mk3('button', { type: 'button', textContent: name, className: k === colourTarget ? 'on' : '', title: 'Colour the ' + name.toLowerCase() });
    b.onclick = () => { colourTarget = k; renderColours(); };
    seg.append(b);
  }
  const pick = mk3('input', { type: 'color', value: now.hex || '#111111', className: 'col-pick', disabled: !now.ok, title: now.ok ? 'Pick a colour' : now.why });
  pick.addEventListener('input', () => { applyColour(pick.value, true); hex.value = pick.value; });
  pick.addEventListener('change', () => { propEnd(); useRecent(pick.value); renderLayers(); renderColours(); });
  const hex = mk3('input', { type: 'text', value: (now.hex || '').toUpperCase(), className: 'col-hex', maxLength: 7, spellcheck: false, disabled: !now.ok, title: 'Hex colour' });
  hex.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') hex.blur(); });
  hex.addEventListener('change', () => { let v = hex.value.trim(); if (!v.startsWith('#')) v = '#' + v; if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + [...v.slice(1)].map(c => c + c).join(''); if (isHex(v)) { applyColour(v.toLowerCase()); renderColours(); } else hex.value = (now.hex || '').toUpperCase(); });
  const sw = (list, removable) => {
    const grid = mk3('div', { className: 'col-grid' });
    list.forEach((c, i) => {
      const b = mk3('button', { type: 'button', className: 'col-sw' + (c === now.hex ? ' on' : ''), title: c.toUpperCase() + (removable ? ' (right-click to remove)' : '') });
      b.style.background = c;
      b.onclick = () => { applyColour(c); renderColours(); };
      if (removable) b.oncontextmenu = e => { e.preventDefault(); checkpoint(); const s = swatchesOf().slice(); s.splice(i, 1); font.design.swatches = s; scheduleSave(); renderColours(); };
      grid.append(b);
    });
    if (removable) {
      const add = mk3('button', { type: 'button', className: 'col-sw col-add', title: 'Keep the current colour as a swatch', textContent: '+' });
      add.onclick = () => { if (!now.hex) return; checkpoint(); font.design.swatches = [...swatchesOf().filter(x => x !== now.hex), now.hex]; scheduleSave(); renderColours(); };
      grid.append(add);
    }
    return grid;
  };
  const title = t => mk3('div', { className: 'col-title', textContent: t });
  const l = currentLayer();
  box.replaceChildren(seg, mk3('div', { className: 'col-now' }), sw(swatchesOf(), true), ...(recentColours.length ? [title('Recent'), sw(recentColours, false)] : []));
  box.querySelector('.col-now').append(pick, hex);
  if (colourTarget === 'bg') {            // the canvas can also have no background at all (a checkerboard on screen, empty in the PNG)
    const clear = font.design.bg === 'transparent';
    const b = mk3('button', { type: 'button', className: 'ly-tog col-clear' + (clear ? ' on' : ''), textContent: 'Transparent', title: 'Transparent background (a checkerboard on screen; the PNG export leaves it empty)' });
    b.setAttribute('aria-pressed', clear ? 'true' : 'false');
    b.onclick = () => { checkpoint(); font.design.bg = clear ? '#ffffff' : 'transparent'; draw(); scheduleSave(); renderColours(); };
    box.querySelector('.col-now').append(b);
  }      // (what is coloured is the highlighted layer: no need to name it again)
  if (typeof measureFit === 'function') measureFit('colours');      // (its height follows its content: recent colours add a row)
}
