/* Typegen app: indicators that say where you are in the work. The status bar (Photoshop's, at the foot of the canvas):
   mode, tool, what is selected, layer count, the pointer position, zoom and undo steps. Count badges on window headers
   and tabs (layers, glyphs drawn, swatches, Processor items, brush nodes). The shortcut key on every tool.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- indicators ---------------- */
// the number a window shows beside its name ('' for none)
function panelBadge(id) {
  try {
    switch (id) {
      case 'layers': return designing() ? String(font.design.layers.length) : '';
      case 'glyphs': { let n = 0; for (const cp of tiles.keys()) if (font.glyphs[cp] && !isEmpty(font.glyphs[cp])) n++; return n + '/' + tiles.size; }
      case 'colours': return designing() ? String(swatchesOf().length) : '';
      case 'props': { if (!designing()) return ''; const l = currentLayer(), n = PROC_ITEMS.filter(it => (!it.only || it.only(l)) && it.has(l)).length; return n ? String(n) : ''; }
      case 'brush': { const b = font.brushes.find(x => x.id === brushId()); return b ? String(b.nodes.length) : ''; }
      case 'processor': { const id2 = brushId(), n = id2 ? BR.processorOf(id2).length : 0; return n ? String(n) : ''; }
      default: return '';
    }
  } catch (e) { return ''; }
}
const BADGE_TIPS = { layers: 'layers', glyphs: 'glyphs drawn of all', colours: 'swatches', props: 'Processor items on this layer', brush: 'nodes in the brush in hand', processor: 'temporary nodes on the brush' };
function syncBadges() {
  for (const id of PANEL_IDS) {
    const el = panelEl(id);
    if (el.hidden) continue;
    const n = panelBadge(id), head = el.querySelector(':scope > .panel-head'), title = head && head.querySelector('.p-title');
    if (!title) continue;
    let b = head.querySelector(':scope > .p-count');
    if (!n) { if (b) b.remove(); continue; }
    if (!b) { b = document.createElement('span'); b.className = 'p-count'; title.after(b); }
    if (b.textContent !== n) b.textContent = n;
    b.title = n + ' ' + (BADGE_TIPS[id] || '');
    for (const t of head.querySelectorAll('.p-tab')) {      // counts on tabs too
      const tn = panelBadge(t.dataset.tabId);
      let i = t.querySelector('.p-tab-n');
      if (!tn) { if (i) i.remove(); continue; }
      if (!i) { i = document.createElement('span'); i.className = 'p-tab-n'; t.append(i); }
      if (i.textContent !== tn) i.textContent = tn;
    }
  }
}

/* ----- the status bar ----- */
const statusEl = document.createElement('div');
statusEl.id = 'statusBar'; statusEl.className = 'ui'; statusEl.setAttribute('role', 'group'); statusEl.setAttribute('aria-label', 'Status');
statusEl.innerHTML = '<span class="sb-mode"></span><span class="sb-tool"></span><span class="sb-sel"></span><span class="sb-count sb-wide"></span><span class="sb-spacer"></span><span class="sb-pos sb-wide"></span><span class="sb-zoom"></span><span class="sb-hist sb-wide"></span>';
document.body.append(statusEl);
const sbPart = c => statusEl.querySelector('.sb-' + c);
const setPart = (c, text, title) => { const e = sbPart(c); if (e.textContent !== text) e.textContent = text; e.title = title || ''; e.hidden = !text; };
let statusAt = 0, statusTimer = 0;
// at most ten times a second, and once more when things settle
function statusSoon() {
  const now = performance.now();
  clearTimeout(statusTimer);
  if (now - statusAt > 100) { statusAt = now; syncStatus(); syncBadges(); }
  statusTimer = setTimeout(() => { statusAt = performance.now(); syncStatus(); syncBadges(); }, 160);
}
function syncStatus() {
  const mode = designing() ? 'Design' : lettering() ? 'Lettering' : 'Font';
  setPart('mode', mode);
  const ti = TOOL_INFO[tool];
  setPart('tool', ti ? ti[0].split(' — ')[0] + '  ' + ti[1] : '', 'Tool in hand and its key');
  let sel = '', count = '';
  if (designing()) {
    const ls = font.design.layers, l = currentLayer(), i = ls.indexOf(l) + 1;
    if (l.kind === 'ink') sel = `${l.name} · ${l.strokes.length + l.paths.length} stroke${l.strokes.length + l.paths.length === 1 ? '' : 's'}`;
    else if (l.kind === 'text') sel = `“${String(l.text).split('\n')[0].slice(0, 24)}” · ${Math.round(l.size * Z100)} px`;
    else sel = `${l.name} · ${Math.round(l.w * Z100)} × ${Math.round(l.h * Z100)} px`;
    sel += `  (${i} of ${ls.length})`;
    const k = { ink: 0, text: 0, media: 0 };
    for (const x of ls) k[x.kind]++;
    count = [k.ink && k.ink + ' drawing', k.text && k.text + ' text', k.media && k.media + ' media'].filter(Boolean).join(' · ');
  } else if (lettering()) {
    const p = piece();
    sel = p.text ? `“${p.text}” · ${p.letters.length} letter${p.letters.length === 1 ? '' : 's'}` : 'No word yet';
  } else {
    const g = font.glyphs[curCp];
    sel = `${String.fromCodePoint(curCp)}  ${cpLabel(curCp)} · ${g ? g.adv : 8} wide · ${g ? g.strokes.length + g.paths.length : 0} strokes`;
    count = panelBadge('glyphs') + ' glyphs';
  }
  setPart('sel', sel, 'What is selected');
  setPart('count', count, designing() ? 'Layers on the canvas' : 'Glyphs drawn of all');
  let pos = '';
  if (mouseAt) {
    const ux = (mouseAt[0] - view.x) / view.z, uy = (mouseAt[1] - view.y) / view.z;
    pos = designing() ? `x ${Math.round(ux * Z100)}  y ${Math.round(uy * Z100)}` : `x ${ux.toFixed(1)}  y ${uy.toFixed(1)}`;
  }
  setPart('pos', pos, designing() ? 'Pointer position (px at 100%)' : 'Pointer position (grid cells)');
  const zp = view.z / 30 * 100;          // (from the view itself: the zoom button's text is set later in the same paint)
  setPart('zoom', (Math.abs(zp - Math.round(zp)) < 0.05 ? Math.round(zp) : zp.toFixed(1)) + '%', 'Zoom');
  setPart('hist', hist.length ? '↶ ' + hist.length : '', hist.length + ' undo step' + (hist.length === 1 ? '' : 's') + (fut.length ? ' · ' + fut.length + ' to redo' : ''));
}
