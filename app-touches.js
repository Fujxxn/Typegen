/* Typegen app: playful touches: small things that answer an ordinary action, each over in less than 400 ms of movement, none
   of them in the way of a press or a key (they take no pointer) and none keeping anything waiting. Shares one scope with the
   other app files (see app.js).
     peel    a picture dragged in or placed is stuck down like a sticker, where it lands
     slot    a snapshot drops into its slot like a cartridge
     stamp   a layer that is locked gets a stamp on its row
     combo   several undos in a row are counted beside the status bar
     tag     a saved project's size on a price tag
   Each has its switch in Edit › Preferences › Skins, Playful touches over all of them (skOn, app-skins.js); reduced motion: they
   show without moving, the sticker and the stamp not at all. Check: node _test/regress/ui.js touches */
'use strict';

const TOUCH = { n: 0, at: 0, combo: null };
// shown for a while, then gone: an element of its own, seen by nothing but the eye
function touchPut(cls, html, ms, place) {
  const e = skEl('div', { className: 'tp ' + cls }, html);
  e.setAttribute('aria-hidden', 'true');
  document.body.append(e);
  if (place) place(e);
  setTimeout(() => e.remove(), ms);
  return e;
}
/* ----- a picture is stuck down ----- */
function touchPeel(l) {
  if (!skOn('peel') || skStill()) return;
  const m = MEDIA.get(l.media && l.media.id), b = layerBox(l), r = cv.getBoundingClientRect();
  if (!m || !m.img || !b) return;
  const x = r.left + view.x + b[0] * view.z, y = r.top + view.y + b[1] * view.z, w = (b[2] - b[0]) * view.z, h = (b[3] - b[1]) * view.z;
  if (w < 24 || h < 24) return;
  const k = Math.min(1, 700 / Math.max(w, h)), src = skEl('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
  src.getContext('2d').drawImage(m.img, 0, 0, src.width, src.height);
  const pad = Math.round(Math.max(src.width, src.height) * 0.07), c = dvSticker(src, src.width + 2 * pad, src.height + 2 * pad, 'peel', { m: pad * 0.55, fit: pad, plain: true });
  // (the corner is folded only where there is one: a cut-out just settles)
  let square = false;
  try { square = src.getContext('2d').getImageData(Math.floor(src.width * 0.97), Math.floor(src.height * 0.97), 1, 1).data[3] > 200; } catch (err) { /* cannot be read */ }
  const e = touchPut('tp-peel' + (square ? ' square' : ''), '', 400, e => { e.style.cssText = `left:${x - pad / k}px;top:${y - pad / k}px;width:${w + 2 * pad / k}px;height:${h + 2 * pad / k}px`; });
  e.append(c, ...(square ? [skEl('i', {})] : []));
  skSound('peel');
}
{
  const add0 = addMediaFiles;
  addMediaFiles = async function () {
    if (!skOn('peel')) return add0.apply(this, arguments);
    const was = new Set(font.design.layers), out = await add0.apply(this, arguments);
    try { font.design.layers.filter(l => l.kind === 'media' && !was.has(l)).slice(0, 4).forEach(touchPeel); } catch (e) { /* the picture is there all the same */ }
    return out;
  };
}
/* ----- a snapshot into its slot ----- */
function touchSlot() {
  if (!skOn('slot')) return;
  const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), n = skTypeFit(t, { h: 15, k: 0.62, r: 3, gap: 4, x: 22, y: 34 }, 60), P = DV_PLASTIC[['red', 'blue', 'green', 'yellow', 'violet'][Math.floor(Date.now() / 1000) % 5]];
  touchPut('tp-slot', `<span class="tp-way"><svg class="tp-cart" viewBox="0 0 104 92" width="104" height="92"><defs><linearGradient id="tpc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P[1]}"/><stop offset=".1" stop-color="${P[0]}"/><stop offset=".2" stop-color="${P[1]}"/><stop offset=".75" stop-color="${P[2]}"/><stop offset="1" stop-color="${P[4]}"/></linearGradient></defs>
      <path d="M6 10Q6 2 14 2H90Q98 2 98 10V74H90V90H14V74H6Z" fill="url(#tpc)" stroke="${P[4]}"/><path d="M8 11Q8 4 15 4H89Q96 4 96 11" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.500"/><path d="M34 8h36M34 12h36" stroke="#000" stroke-opacity=".35" stroke-width="2"/>
      <rect x="14" y="20" width="76" height="46" rx="3" fill="#0e0c11" stroke="#fff" stroke-opacity=".5"/><path d="${n.d}" fill="none" stroke="#fff" stroke-width="2"/><path d="${skBars(t, 22, 54, 40, 7)}" fill="#fff"/><path d="M20 78v12M28 78v12M36 78v12M44 78v12M52 78v12M60 78v12M68 78v12M76 78v12M84 78v12" stroke="#e8c56a" stroke-width="4"/></svg></span><b></b>`, 1300, skFoot);
  setTimeout(() => skSound('click'), 210);
}
{
  const snap0 = essSnapshot;
  essSnapshot = async function (kind = 'manual', quiet = false) {
    if (kind !== 'manual' || quiet || !skOn('slot')) return snap0.apply(this, arguments);
    const n = await essSnapList().then(l => (l[0] || {}).id, () => 0), out = await snap0.apply(this, arguments);
    essSnapList().then(l => { if (l[0] && l[0].id !== n) touchSlot(); }, () => {});      // (only when it was really kept)
    return out;
  };
}
/* ----- a layer is locked ----- */
function touchStamp(ids) {
  if (!skOn('stamp') || skStill()) return;
  for (const id of ids.slice(0, 12)) {
    const l = layerById(id), row = l && rowOf.get(l), n = row && row.isConnected && row.querySelector('.ly-name');
    if (!n) continue;
    const r = n.getBoundingClientRect(), list = lyList.getBoundingClientRect();
    if (r.top < list.top - 4 || r.bottom > list.bottom + 4) continue;
    const t = skType('LOCKED', { h: 9, k: 0.8, r: 2, gap: 3, x: 6, y: 5 });
    touchPut('tp-stamp', `<svg viewBox="0 0 ${(t.w + 12).toFixed(1)} 19" height="19" width="${(t.w + 12).toFixed(1)}"><rect x="1" y="1" width="${(t.w + 10).toFixed(1)}" height="17" rx="2.500" fill="none" stroke-width="1.700"/><path d="${t.d}" fill="none" stroke-width="1.700"/></svg>`, 900, e => { e.style.left = Math.min(r.right, list.right - 26) - 74 + 'px'; e.style.top = r.top + r.height / 2 - 10 + 'px'; });
  }
  skSound('stamp');
}
{
  const set0 = setLayer;
  setLayer = function (id, props) {
    const l = layerById(id), was = l && l.locked, r = set0.apply(this, arguments);
    if (props && props.locked === true && l && !was) touchStamp(msIds().includes(id) ? msIds() : [id]);
    return r;
  };
}
/* ----- undo, undo, undo ----- */
function touchCombo() {
  const now = performance.now();
  TOUCH.n = now - TOUCH.at < 900 ? TOUCH.n + 1 : 1; TOUCH.at = now;
  if (!skOn('combo') || TOUCH.n < 3) return;
  if (!TOUCH.combo || !TOUCH.combo.isConnected) { TOUCH.combo = skEl('div', { className: 'tp tp-combo' }); TOUCH.combo.setAttribute('aria-hidden', 'true'); document.body.append(TOUCH.combo); }
  const e = TOUCH.combo, t = skType('×' + TOUCH.n, { h: 22, k: 0.72, r: 5, gap: 6, x: 3, y: 3 }), b = cv.getBoundingClientRect(), edge = $('#statusBar').getBoundingClientRect();
  e.innerHTML = `<span>Undo</span><svg width="${Math.ceil(t.w + 6)}" height="28"><path d="${t.d}" fill="none"/></svg><i style="width:${Math.min(100, hist.length / (hist.length + TOUCH.n) * 100).toFixed(0)}%"></i>`;
  e.style.right = Math.round(innerWidth - (edge.width ? edge.right : b.right) + 12) + 'px'; e.style.bottom = Math.round(innerHeight - (edge.width ? edge.top : b.bottom) + 10) + 'px';
  e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit');
  clearTimeout(TOUCH.off); TOUCH.off = setTimeout(() => e.remove(), 1000);
  skSound('tick');
}
{
  const un0 = undo;
  undo = function () { const had = hist.length, r = un0.apply(this, arguments); if (had && hist.length < had) try { touchCombo(); } catch (e) { /* only the count */ } return r; };
}
/* ----- what a saved project weighs ----- */
function touchTag(size, name) {
  if (!skOn('tag') || !/\.typegen(\.json)?$/i.test(name)) return;
  touchPut('tp-tag', dvTag(skSize(size), name), 1900, skFoot);
  skSound('stamp');
}
