/* Typegen app: Glyphs as a sticker album and Preview's empty slots (the switch 'album', app-fun.js). A letter that is drawn is a
   die-cut sticker in its slot, one that is not is an empty slot with its letter printed in it, so what is still to draw is seen
   at a glance; each set counts itself, and a set just finished gets its rosette. In Preview a letter not drawn yet is a slot
   too, and a press on any letter goes to it. Shares one scope with the other app files (see app.js).
   Check: node _test/regress/ui.js fun-album */
'use strict';

/* ---------------- Glyphs: the album ---------------- */
const ALBUM_INKS = ['#e0182c', '#1557e6', '#12912a', '#c8328f', '#6b2ad0', '#d1560f', '#0b7f86'];      // (each dark enough on the white edge of its sticker)
const ALBUM_HEAVY = 60000;                           // a letter of more path data than this keeps its plain picture: a white edge round it costs too much
const ALBUM = { wait: false, had: new Map(), said: new Set(), list: null };
// the square round a letter's own ink, so it fills its slot (the plain tile keeps the whole line's height, and a letter is half of
// it); nothing smaller than most of a capital: a full stop stays a full stop
function albumBox(d) {
  const s = font.style, tan = slantTan(), n = d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < n.length; i += 2) { const y = +n[i + 1], x = +n[i] * s.width - tan * y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const side = Math.max(x1 - x0, y1 - y0, font.metrics.cap * 0.8);
  return [(x0 + x1 - side) / 2, (y0 + y1 - side) / 2, side];
}
const albumInk = cp => ALBUM_INKS[Math.floor(skRand('g' + cp)() * ALBUM_INKS.length)];
function albumTile(cp) {
  const el = tiles.get(cp);
  if (!el) return;
  const svg = el.querySelector('svg'), was = el.classList.contains('fn-in');
  el.classList.toggle('fn-in', !!svg); el.classList.toggle('fn-slot', !svg);
  if (svg) {
    const p = svg.querySelector('path'), d = p.getAttribute('d');
    svg.style.setProperty('--ink', albumInk(cp)); el.style.setProperty('--r', (skRand('r' + cp)() * 9 - 4.5).toFixed(1) + 'deg');
    if (d.length < ALBUM_HEAVY) {
      const [x, y, w] = albumBox(d), g = w * 0.07;
      svg.setAttribute('viewBox', `${x - g * 1.5} ${y - g * 1.5} ${w + g * 3} ${w + g * 3}`);
      const edge = (cls, by, w2) => { const e = p.cloneNode(); e.setAttribute('class', cls); e.setAttribute('stroke-width', w2.toFixed(3)); e.setAttribute('transform', `translate(0 ${by.toFixed(3)}) ${p.getAttribute('transform')}`); return e; };
      p.before(edge('fn-shade', g * 0.55, g * 2.3), edge('fn-edge', 0, g * 2));
      p.setAttribute('class', 'fn-print');
    }
    if (!was && ALBUM.list === $('#glyphList').firstChild && !skStill()) { el.classList.remove('fn-slap'); void el.offsetWidth; el.classList.add('fn-slap'); }
  }
  if (!ALBUM.wait) { ALBUM.wait = true; setTimeout(albumCount, 0); }
}
// how much of each set is there: figures and a row of lamps beside its name
function albumCount() {
  ALBUM.wait = false;
  if (!skOn('album')) return;
  const list = $('#glyphList'), fresh = ALBUM.list !== list.firstChild;      // (built anew: another font, an undo: nothing was finished just now)
  if (fresh) { ALBUM.list = list.firstChild; ALBUM.had.clear(); }
  for (const t of list.querySelectorAll('.set-title')) {
    const all = t.nextElementSibling.children, n = [...all].filter(b => b.classList.contains('fn-in')).length, full = n > 0 && n === all.length, was = ALBUM.had.get(t);
    ALBUM.had.set(t, n);
    let c = t.querySelector('.fn-count');
    if (!c) { c = skEl('span', { className: 'fn-count' }); t.append(c); }
    if (was !== n || !c.firstChild) c.innerHTML = `<i style="--k:${n / all.length}"></i><b>${n}</b><small>/${all.length}</small>`;
    t.classList.toggle('fn-full', full);
    if (full && was === n - 1 && !ALBUM.said.has(t.title) && t.title !== 'Custom') { ALBUM.said.add(t.title); albumDone(t); }
  }
}
// a set just finished: its rosette, slapped on, with its letters round it; seen for a moment, in nobody's way
function albumDone(t) {
  if (drag) return void setTimeout(() => albumDone(t), 120);
  const word = t.querySelector('.g-short').textContent, panel = $('#p-glyphs'), r = panel.hidden || !panel.offsetWidth ? cv.getBoundingClientRect() : panel.getBoundingClientRect(), view = panel.hidden ? r.top + 160 : t.getBoundingClientRect().bottom + 84;
  const pts = (n, a, b) => Array.from({ length: n * 2 }, (_, i) => { const q = i / n * Math.PI, d = i % 2 ? a : b; return `${(110 + Math.cos(q) * d).toFixed(1)} ${(110 + Math.sin(q) * d).toFixed(1)}`; }).join('L');
  const a = skTypeFit(word.replace('–', '-'), { h: 40, k: 0.95, r: 8, gap: 9, x: 0, y: 0 }, 104), b = skTypeFit('COMPLETE', { h: 11, k: 0.8, r: 2.5, gap: 4, x: 0, y: 0 }, 96);
  const cps = [...t.nextElementSibling.querySelectorAll('svg')], bits = Array.from({ length: Math.min(12, cps.length) }, (_, i) => cps[Math.floor(i * cps.length / 12)]).filter(Boolean);
  const e = touchPut('fn-rosette', `<svg viewBox="0 0 220 220" width="150" height="150"><path d="M${pts(18, 88, 104)}Z" fill="#fff" stroke="#fff" stroke-width="9" stroke-linejoin="round"/><path d="M${pts(18, 88, 104)}Z" fill="#ffc21a"/><circle cx="110" cy="110" r="78" fill="#b8101f"/><circle cx="110" cy="110" r="71" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.500"/><path d="${a.d}" transform="translate(${110 - a.w / 2} 76)" fill="none" stroke="#fff" stroke-width="7"/><path d="${b.d}" transform="translate(${110 - b.w / 2} 134)" fill="none" stroke="#ffe08a" stroke-width="2.600"/><path d="M38 60A88 88 0 01110 24" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="5" stroke-linecap="round"/></svg>`, 2200, e => { e.style.left = clamp(r.left + r.width / 2, 90, innerWidth - 90) + 'px'; e.style.top = clamp(view, 100, innerHeight - 100) + 'px'; });
  bits.forEach((s, i) => { const c = skEl('i', { className: 'fn-bit' }), q = i / bits.length * 6.283 + 0.3; c.style.cssText = `--x:${(Math.cos(q) * Math.min(104, parseFloat(e.style.left) - 22)).toFixed(0)}px;--y:${(Math.sin(q) * 96).toFixed(0)}px;--r:${(i * 67) % 50 - 25}deg`; c.append(s.cloneNode(true)); e.prepend(c); });
  announce(t.title + ' complete');
  skSound('stamp');
}
{
  const tile0 = updateTile;
  updateTile = function (cp) { const r = tile0.apply(this, arguments); if (skOn('album')) albumTile(cp); return r; };
}
FUN_ON.album = on => {
  ALBUM.list = null; ALBUM.had.clear();
  if (!on) { for (const el of tiles.values()) { el.classList.remove('fn-in', 'fn-slot', 'fn-slap'); el.style.removeProperty('--r'); } $$('#glyphList .fn-count').forEach(e => e.remove()); $$('#glyphList .fn-full').forEach(e => e.classList.remove('fn-full')); $('#pvCanvas').removeAttribute('title'); const n = $('#fnPv'); if (n) n.remove(); }
  for (const cp of tiles.keys()) updateTile(cp);
  drawPreview();
};

/* ---------------- Preview: empty slots, and how many letters of the text are there ---------------- */
// (drawPreview's last line asks for it: a resize and the text field call that function directly)
function albumPreview() {
  if (!skOn('album') || !pvAt || !$('.pv-scroll').clientWidth) return;
  const { items, k, pad, lh, size } = pvAt, base = pad + font.metrics.ascent * k, w = 4.5 * k, h = font.metrics.cap * k;
  if (size >= 18) {
    pctx.save(); pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pctx.textAlign = 'center'; pctx.textBaseline = 'alphabetic'; pctx.font = `400 ${Math.max(9, Math.min(w * 1.25, h * 0.62)).toFixed(1)}px Inter, "Segoe UI", system-ui, sans-serif`;
    for (const it of items) if (!it.has && !isPUA(it.cp)) { const y = base + it.line * lh; pctx.fillStyle = 'rgba(255,255,255,0.07)'; pctx.fillRect(it.x + 0.5 * k, y - h, w, h); pctx.fillStyle = 'rgba(255,255,255,0.7)'; pctx.fillText(String.fromCodePoint(it.cp), it.x + 0.5 * k + w / 2, y - h * 0.3); }
    pctx.restore();
  }
  const all = new Set(items.map(it => it.cp)), there = new Set(items.filter(it => it.has).map(it => it.cp)).size;
  let n = $('#fnPv');
  if (!n) { n = skEl('div', { id: 'fnPv' }); $('.pv-scroll').append(n); }
  const say = !all.size ? '' : there === all.size ? 'All of it is drawn' : `${there} of ${all.size} letters drawn`;
  if (n._say !== say) { n._say = say; n.hidden = !say; n.classList.toggle('fn-full', there === all.size); n.innerHTML = `<i style="--k:${there / (all.size || 1)}"></i><span>${say}</span>`; }      // (written only when it changed: a stroke asks for this often)
  if (!pv.title) pv.title = 'Click a letter to draw it';
}
// the letter under a press, null between them
function albumHit(e) {
  if (!pvAt) return null;
  const r = pv.getBoundingClientRect(), x = e.clientX - r.left, line = Math.floor((e.clientY - r.top - pvAt.pad) / pvAt.lh), row = pvAt.items.filter(it => it.line === line && it.x <= x);
  const it = row[row.length - 1];
  return it && x < it.x + Math.max(6 * pvAt.k, ((font.glyphs[it.cp] || {}).adv || 5) * font.style.width * pvAt.k) ? it : null;
}
{
  pv.addEventListener('pointermove', e => { if (skOn('album')) pv.style.cursor = albumHit(e) ? 'pointer' : ''; });
  pv.addEventListener('click', e => { const it = skOn('album') && inFont() && albumHit(e); if (it && tiles.has(it.cp)) selectGlyph(it.cp); });
}
