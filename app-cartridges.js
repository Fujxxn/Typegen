/* Typegen app: File › Restore snapshot as a rack of cartridges: each snapshot in the plastic of the mode it was taken in, with
   its own picture, the time large on its label. A click (or arrows and Enter) restores it, × or Del takes one away. Shares one
   scope with the other app files (see app.js). It stands in for the plain menu (essSnapMenu, app-essentials.js) and reads and
   restores the same records; a record gets `pic`, a small picture, when it is taken (cartKeep), one from before is drawn from
   what it holds (cartDraw). Edit › Preferences › Skins › Snapshot rack; off under ?regress.
   Check: node _test/regress/ui.js cartridges */
'use strict';

const CART_PLASTIC = { design: 'blue', font: 'orange', lettering: 'violet', '3d': 'smoke' }, CART_NAMES = { design: 'Design', font: 'Font', lettering: 'Lettering', '3d': '3D' };
let cartEl = null, cartShown = [];
/* ----- the pictures ----- */
const cartShrink = src => {                          // (on white, as the canvas shows it; small: 25 of them are kept)
  const W = 288, H = 208, c = skEl('canvas', { width: W, height: H }), g = c.getContext('2d'), k = Math.min((W - 20) / src.width, (H - 20) / src.height, 3);
  g.fillStyle = '#f4f3f5'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
  g.drawImage(src, (W - src.width * k) / 2, (H - src.height * k) / 2, src.width * k, src.height * k);
  return c;
};
// the newest record gets the picture of what it holds: what is on the canvas now
async function cartKeep(id) {
  const src = dvPicture();
  if (!src) return;
  const pic = cartShrink(src).toDataURL('image/webp', 0.8);
  await essSnapTx('readwrite', s => { const q = s.get(id); q.onsuccess = () => { if (q.result) s.put({ ...q.result, pic }); }; });
}
{
  const snap0 = essSnapshot;
  essSnapshot = async function (kind) {
    if (!SK.carts) return snap0.apply(this, arguments);
    const was = await essSnapNewest(), out = await snap0.apply(this, arguments), id = await essSnapNewest();
    if (id != null && id !== was) await cartKeep(id).catch(() => {});
    return out;
  };
}
// one from before there were pictures: its design drawn small (nothing of it is opened)
function cartDraw(sn) {
  if (sn.mode !== 'design' || !designing()) return null;
  try { const f = deserialize(sn.data); return f.design && f.design.layers.length <= 60 ? smartWith(f.design, () => dvPicture(true)) : null; } catch (e) { return null; }
}
const cartWhat = sn => {                             // what is in it, counted
  try {
    const o = JSON.parse(sn.data), n = ((o.design || {}).layers || []).length, g = Object.values(o.glyphs || {}).filter(x => (x.cells || []).length || (x.strokes || []).length || (x.paths || []).length).length;
    return sn.mode === 'font' ? dvMany(g, 'glyph') : sn.mode === 'lettering' ? '“' + String((o.piece || {}).text || '').slice(0, 12) + '”' : sn.mode === '3d' ? dvMany(((o.scene3d || {}).objects || []).length, 'object') : dvMany(n, 'layer');
  } catch (e) { return ''; }
};

/* ----- the rack ----- */
const cartDay = t => { const d = new Date(t), n = new Date(), days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { ...(d.getFullYear() === n.getFullYear() ? {} : { year: 'numeric' }), month: 'short', day: 'numeric' }); };
const cartTime = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
async function cartOpen() {
  let list = [];
  try { list = await essSnapList(); } catch (err) { return toast('Snapshots are unavailable: storage is off'); }
  if (!list.length) return toast('No snapshots yet: File › Take snapshot (Ctrl Alt S)');
  if (document.querySelector('dialog[open]')) return;
  closePop();
  if (!cartEl) {
    cartEl = skEl('dialog', { id: 'cartRack' });
    cartEl.setAttribute('aria-label', 'Restore snapshot');
    document.body.append(cartEl);
    cartEl.addEventListener('click', e => { if (e.target === cartEl) cartEl.close(); });
    cartEl.addEventListener('keydown', e => {
      e.stopPropagation();
      const b = e.target.closest('.ct-go');
      if ((e.key === 'Delete' || e.key === 'Backspace') && b) { e.preventDefault(); return cartDrop(+b.dataset.id); }
      skArrows(cartEl, e);
    });
  }
  const back = document.activeElement;
  cartEl.onclose = () => { if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true }); };
  cartFill(list);
  cartEl.showModal();
  cartEl.querySelector('.ct-go').focus();
}
function cartFill(list) {
  cartShown = list;
  const T = skType('SNAPSHOTS', { h: 17, k: 1.2, r: 5, gap: 8, x: 2, y: 3 });
  cartEl.innerHTML = `<header><svg width="${Math.ceil(T.w + 6)}" height="24" aria-hidden="true"><path d="${T.d}" fill="none" stroke="#fff" stroke-width="2.200"/></svg><p>Pick one to go back to it. Undo brings back what you have now.</p><button type="button" class="dv-x" data-do="close" title="Close (Esc)" aria-label="Close"><svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></header>
    <div class="ct-shelf">${list.map(sn => { const auto = sn.kind === 'auto', mode = CART_NAMES[sn.mode] || 'Project'; return `<div class="ct" data-id="${sn.id}"><div class="ct-out">${skCart({ plastic: CART_PLASTIC[sn.mode] || 'smoke', seed: sn.id + sn.name, label: cartTime(sn.t), sub: mode, foot: auto ? 'AUTO' : 'TYPEGEN' })}<span class="ct-pic">${sn.pic ? `<img alt="" src="${skEsc(sn.pic)}">` : ''}</span></div>
      <button type="button" class="ct-go" data-id="${sn.id}" title="${skEsc(sn.name)}" aria-label="${skEsc(`${cartDay(sn.t)} ${cartTime(sn.t)}, ${sn.name}, ${mode}${auto ? ', automatic' : ''}`)}"></button><div class="ct-bay" aria-hidden="true"></div>
      <p><b dir="auto">${skEsc(sn.name)}</b><span class="ct-what">${cartDay(sn.t)}${auto ? ', automatic' : ''}</span></p><button type="button" class="ct-x" data-noarrow data-del="${sn.id}" title="Delete this snapshot (Del)" aria-label="Delete the snapshot of ${cartDay(sn.t)} ${cartTime(sn.t)}"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>`; }).join('')}</div>
    <footer><button type="button" data-do="take" title="Ctrl Alt S">Take a snapshot now</button><button type="button" data-do="all">Delete all…</button></footer>`;
  for (const b of cartEl.querySelectorAll('button')) b.onclick = async () => {
    if (b.dataset.do === 'close') return cartEl.close();
    if (b.dataset.do === 'take') { await essSnapshot('manual'); const l = await essSnapList(); if (cartEl.open) { cartFill(l); cartEl.querySelector('.ct-go')?.focus(); } return; }
    if (b.dataset.do === 'all') { if (!await askDialog({ text: 'Delete every snapshot? This cannot be undone.', yes: 'Delete all', no: 'Keep them' })) return; await essSnapTx('readwrite', s => s.clear()); cartEl.close(); return toast('Snapshots deleted'); }
    if (b.dataset.del) return cartDrop(+b.dataset.del);
    const sn = cartShown.find(x => x.id === +b.dataset.id);
    cartEl.close();
    try { openProject(sn.data, {}); toast('Snapshot restored (Undo brings the previous state back)'); skSound('click'); } catch (err) { toast('That snapshot could not be read'); }
  };
  // what each holds, and the pictures of older ones: one at a time once the rack is up
  const left = [...list], next = () => {
    const sn = left.shift(), el = sn && cartEl.open && cartShown === list && cartEl.querySelector(`.ct[data-id="${sn.id}"]`);
    if (!el) return;
    const w = cartWhat(sn); if (w) el.querySelector('.ct-what').textContent += ' · ' + w;
    if (!sn.pic) { const src = cartDraw(sn), c = src ? cartShrink(src) : skSticker(null, 288, 208, sn.name, { plain: true }); el.querySelector('.ct-pic').replaceChildren(c); }
    setTimeout(next, 0);
  };
  setTimeout(next, 30);
}
async function cartDrop(id) {
  const at = cartShown.findIndex(x => x.id === id), sn = cartShown[at];
  if (!sn || !await askDialog({ text: `Delete the snapshot of ${cartDay(sn.t).toLowerCase()} ${cartTime(sn.t)}? This cannot be undone.`, yes: 'Delete', no: 'Keep it' })) return;
  await essSnapTx('readwrite', s => s.delete(id));
  const l = cartShown.filter(x => x.id !== id);
  if (!l.length) { cartEl.close(); return toast('No snapshots left'); }
  cartFill(l); cartEl.querySelectorAll('.ct-go')[Math.min(at, l.length - 1)].focus();
}
{
  const menu0 = essSnapMenu;
  essSnapMenu = function (x, y) { return SK.carts ? cartOpen() : menu0(x, y); };
}
