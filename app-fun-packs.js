/* Typegen app: packs and sticker sheets (the switch 'packs', app-fun.js). The Seed library's brushes are booster packs in their
   own foil, its designs stickers on their sheets, those the deck has dealt with a gold edge; Tatreez's threads are skeins with
   their paper bands and its bars a strip of cloth; a Wildstyle piece has a sheet of slaps over its settings: its own word in the
   three colourways and in three other variations, a press takes one. The first two are all in fun.css. Shares one scope with the
   other app files (see app.js). Check: node _test/regress/ui.js fun-packs */
'use strict';

/* ---------------- Wildstyle: the sheet of slaps ---------------- */
const SLAP = { kept: new Map(), queue: [], t: 0 };
const slapSeed = (seed, i) => 1 + (seed * 7 + i * 7919) % 99999;      // (the same three others each time, until one is taken)
function slapDraw(w, W, H) {
  const l = { id: 'fun-slap', kind: 'wild', x: 0, y: 0, w: 1, h: 1, wild: wildClean(w) }, b = wildPiece(l).piece.bounds, k = Math.min(3 * W / (b[2] - b[0]), 3 * H / (b[3] - b[1]));
  l.w = (b[2] - b[0]) * k; l.h = (b[3] - b[1]) * k;
  const c = wildImage(l, 1), d = 2;
  WILD_KEPT.delete(l.id);
  return skSticker(c, Math.round(W * d), Math.round(H * d), 'slap' + w.seed + w.palette, { m: 2.5 * d, fit: 5 * d, plain: true });
}
function slapNext() {
  SLAP.t = 0;
  const j = SLAP.queue.shift();
  if (!j) return;
  if (drag) SLAP.queue.unshift(j);
  else if (j.el.isConnected) {
    let c = SLAP.kept.get(j.key);
    if (!c) { try { c = slapDraw(j.w, 90, 46); } catch (e) { c = null; } if (c) { SLAP.kept.set(j.key, c); if (SLAP.kept.size > 40) SLAP.kept.delete(SLAP.kept.keys().next().value); } }
    if (c) slapPut(j.el, c);
  }
  if (SLAP.queue.length) SLAP.t = setTimeout(slapNext, 30);
}
function slapPut(el, src) { const c = skEl('canvas', { width: src.width, height: src.height }); c.getContext('2d').drawImage(src, 0, 0); el.replaceChildren(c); }
function slapSheet(l) {
  const box = skEl('div', { className: 'fn-slaps' }), now = l.wild, id = l.id;
  const one = (patch, title, on) => {
    const w = wildClean({ ...now, ...patch }), key = JSON.stringify(w), b = skEl('button', { type: 'button', title, className: on ? 'on' : '' });
    b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.style.setProperty('--r', (skRand(key)() * 7 - 3.5).toFixed(1) + 'deg');
    b.onclick = () => { skSound('peel'); wildSet(id, patch); };
    const kept = SLAP.kept.get(key);
    if (kept) slapPut(b, kept); else SLAP.queue.push({ el: b, w, key });
    box.append(b);
  };
  SLAP.queue.length = 0;
  for (const [k, name] of WILD_COLOURS) one({ palette: k }, name, now.palette === k);
  for (let i = 1; i < 4; i++) one({ seed: slapSeed(now.seed, i) }, 'Variation ' + i + ': the same word put together another way', false);
  if (SLAP.queue.length && !SLAP.t) SLAP.t = setTimeout(slapNext, 60);
  return box;
}
{
  const rows0 = sectionRows;
  sectionRows = function (key, l) { const r = rows0.apply(this, arguments); return key === 'wild' && skOn('packs') && Array.isArray(r) ? [r[0], slapSheet(l), ...r.slice(1)] : r; };
}
FUN_ON.packs = () => { SLAP.queue.length = 0; if (designing()) renderProps(); };
