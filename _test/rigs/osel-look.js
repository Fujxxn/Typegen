// Object selection look rig: run in the app page opened as index.html?regress=1&vision=model. await oselRig(url) puts that
// picture in a new design, takes Object selection and reads the picture with the real model; oselAt(u, v) rests the pointer
// on a place (0..1) and returns what was lit and whether the place is in it (a mask that does not hold its own point is a
// model fault: the mask part must not run on WebGPU); oselAll() turns Show all objects on and returns what was found.
window.oselRig = async url => {
  const T = window.typegen;
  T.setMode('design'); await new Promise(r => setTimeout(r, 300));
  font.design = newDesign(); designSel = null; CUE.on = true; POB = null;
  const b = await (await fetch(url)).blob();
  await T.addMediaFiles([new File([b], 'picture.' + b.type.split('/')[1], { type: b.type })], [0, 0]);
  const l = currentLayer();
  for (let i = 0; i < 50 && (MEDIA.get(l.media.id) || {}).status !== 'ready'; i++) await new Promise(r => setTimeout(r, 100));
  const im = MEDIA.get(l.media.id).img, k = (im.naturalHeight || im.height) / (im.naturalWidth || im.width);
  l.x = 0; l.y = 0; l.w = 26; l.h = 26 * k; view.x = 90; view.y = 120; view.z = Math.min(24, 440 / l.h); T.refresh(); setTool('osel');
  const t0 = performance.now();
  await pobLoad({ x: 13, y: 13 * k });
  return { read: Math.round(performance.now() - t0), size: [im.naturalWidth, im.naturalHeight] };
};
window.oselEv = (t, x, y, m) => { const r = cv.getBoundingClientRect(); cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: (t === 'pointermove' && !PSD) || t === 'pointerup' ? 0 : 1, clientX: r.left + view.x + x * view.z, clientY: r.top + view.y + y * view.z, ...m })); };
window.oselAt = async (u, v, m) => {
  const l = currentLayer(), x = l.w * u, y = l.h * v, t0 = performance.now();
  POB.hover = null;
  oselEv('pointermove', x, y, m);
  for (let i = 0; i < 100 && !POB.hover; i++) await new Promise(r => setTimeout(r, 30));
  cueChip();
  const h = POB.hover;
  return h && h.a ? { ms: Math.round(performance.now() - t0), box: h.px.map((q, i) => +(q / (i % 2 ? h.a.h : h.a.w)).toFixed(2)), holds: pobOn(h, u, v), chip: cueChipEl.textContent } : h;
};
window.oselAll = async () => {
  const t0 = performance.now();
  let most = 0, last = t0;
  if (!pselUi.objAll) pobAllToggle();
  while (POB && !POB.embed.all && pselUi.objAll && performance.now() - t0 < 25000) { await new Promise(r => setTimeout(r, 16)); most = Math.max(most, performance.now() - last); last = performance.now(); }
  return { ms: Math.round(performance.now() - t0), longest: Math.round(most), p: POB.scan && POB.scan.p, found: POB.embed.all && POB.embed.all.list.map(o => (o.area / o.a.w / o.a.h * 100).toFixed(1) + '% ' + o.px.map((q, i) => (q / (i % 2 ? o.a.h : o.a.w)).toFixed(2))) };
};
