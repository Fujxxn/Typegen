/* Typegen app: Photoshop files (.psd, .psb) opened as designs. File › Open takes one as a new design, Place and a drop put it
   in the design as one group. Each layer comes in as the picture Photoshop stored for it (the stored look), with its place,
   group, blend, opacity, fill, clipping, mask, Layer Style and artboard as Typegen's own; adjustments and solid fills are
   live. What Photoshop knows about a text, a shape or a smart object (the live data) waits in the media store (`psd:<id>`),
   named by the layer's look l.psd = { type, id, media }: it holds while the layer still shows that picture (media), so
   moving, styling or masking keeps it and retouching drops it. Make editable (right-click, double-click) turns a text of one
   style, its font installed, into a text layer.
   psd.js reads, psd-map.js says what goes where, psd-draw.js draws what has no pixels; they run in workers (psdWorkers).
   Nothing changes until all of it is in; a cancelled or failed import deletes every record it stored. What imports store is
   marked `from: 'psd'`, and psdCleanup deletes marked records nothing names any more after a week.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Spec: docs/superpowers/specs/2026-11-24-psd-led-design.md. Checks: node _test/regress/ui.js psd, node _test/measure/psd.js */
'use strict';

const isPsdFile = f => /\.(psd|psb)$/i.test(f && f.name || '');
defineLook('psd', { plain: true, clean: v => (isObj(v) && ['text', 'smart', 'shape'].includes(v.type) && LAYER_ID.test(v.id || '') && LAYER_ID.test(v.media || '') ? { type: v.type, id: v.id, media: v.media } : undefined) });
// a design saved on 25 November 2026 holds modes Typegen had not got yet as the nearest one, with Photoshop's key beside it
const PS_NEAR = { lbrn: 'multiply', lddg: 'screen', vLit: 'hard-light', lLit: 'hard-light', pLit: 'overlay', hMix: 'hard-light', dkCl: 'darken', lgCl: 'lighten', fsub: 'difference', fdiv: 'color-dodge', diss: 'source-over' };
function psBlendNow(o, raw) { if (PS_NEAR[raw.psBlend] && PS_NEAR[raw.psBlend] === (o.blend || 'source-over')) o.blend = TGPsdMap.BLEND[raw.psBlend][0]; }
{ const was = layerIn; layerIn = function (l) { const o = was.apply(this, arguments); if (o && l && typeof l.psBlend === 'string') psBlendNow(o, l); return o; }; }

/* ---------------- the workers ---------------- */
// Several, each with every n-th layer: reading and packing pictures is what takes the time. Each opens the file itself and
// makes the same plan (ids come from a base they share).
function psdWorkerMain(G) {
  G.onmessage = async e => {
    const { file, o, k, n } = e.data, post = (m, t) => G.postMessage(m, t || []);
    try {
      const doc = await G.TGPsd.open(G.TGPsd.source(file)), z = o.z;
      let seq = 0;
      const at = o.at ? { ox: o.at[0] - doc.w / z / 2, oy: o.at[1] - doc.h / z / 2 } : {};
      const plan = await G.TGPsdMap.plan(doc, { ...o, ...at, id: p => p + o.base + (seq++).toString(36), colour: G.TGPsd.colour });
      const rec = x => ({ ...x, L: undefined });
      if (k === 0) {
        const links = {};
        for (const i of plan.items) if (i.live && i.live.type === 'smart') { const s = doc.links.get(i.live.data.id); if (s && !s.outside) links[s.id] = { at: s.at, size: s.size, name: s.name, type: s.type }; }
        post({ plan: { ...plan, items: plan.items.map(rec), groups: plan.groups.map(rec) }, doc: { w: doc.w, h: doc.h, ox: at.ox || 0, oy: at.oy || 0, links } });
      }
      const mask = async (L, key, painted) => {
        const m = await doc.maskPixels(L, { painted });
        if (!m || !m.w || !m.h) return;
        const d = m.data === undefined ? new Uint8Array(0) : new Uint8Array(m.data);
        if (m.outside) for (let i = 0; i < d.length; i++) d[i] = 255 - d[i];      // (outside shows: what it hides)
        post({ mask: key, l: m.l, t: m.t, w: m.w, h: m.h, dw: m.dw, dh: m.dh, data: d.buffer }, [d.buffer]);
      };
      const png = async p => { const c = new OffscreenCanvas(p.w, p.h); c.getContext('2d').putImageData(new ImageData(p.rgba, p.w, p.h), 0, 0); return c.convertToBlob({ type: 'image/png' }); };
      const jobs = [...plan.items.map((it, i) => ({ it, i })), ...plan.groups.map((it, i) => ({ it, g: i }))];
      for (let j = k; j < jobs.length; j += n) {
        const { it, i, g } = jobs[j];
        try {
          const key = g === undefined ? 'i' + i : 'g' + g;
          if (it.L && it.mask && it.mask.any) await mask(it.L, key, it.mask.painted).catch(err => post({ maskFail: key, says: String(err && err.message || err) }));
          if (it.draw === 'stored' || it.draw === 'composite') {
            const p = it.draw === 'stored' ? await doc.pixels(it.L) : { l: 0, t: 0, ...(await doc.composite(16384)) };
            if (p) { const b = await png(p); post({ i, blob: b, pw: p.w, ph: p.h, scale: p.scale > 1 ? p.scale : 0 }); } else post({ i, blob: null });
          } else if (it.draw) {
            const p = it.draw.shape ? await G.TGPsdDraw.shape(it.draw.shape, doc) : await G.TGPsdDraw.fill(it.draw.fill, it.draw.rect, doc);
            if (p) post({ i, blob: await p.canvas.convertToBlob({ type: 'image/png' }), pw: p.w, ph: p.h, at: [p.l, p.t, p.w, p.h] }); else post({ i, blob: null });
          }
        } catch (err) { post({ i, g, fail: String(err && err.message || err) }); }
        post({ step: 1, of: jobs.length });
      }
      post({ done: true });
    } catch (err) { post({ error: String(err && err.message || err) }); }
  };
}
function psdWorkers(file, o, n, on) {
  const src = `${TGVecFactory}\n${TGPaintFactory}\nself.TGVec = TGVecFactory(); self.TGPaint = TGPaintFactory();\n${TGPsdFactory}\n${TGPsdMapFactory}\n${TGPsdDrawFactory}\nself.TGPsd = TGPsdFactory(); self.TGPsdMap = TGPsdMapFactory(); self.TGPsdDraw = TGPsdDrawFactory();\n(${psdWorkerMain})(self);`;
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), ws = [];
  for (let k = 0; k < n; k++) {
    const w = new Worker(url);
    w.onmessage = e => on(e.data);
    w.onerror = e => on({ error: e.message || 'the reader stopped' });
    w.postMessage({ file, o, k, n });
    ws.push(w);
  }
  return { n, stop() { ws.forEach(w => w.terminate()); URL.revokeObjectURL(url); } };
}

/* ---------------- importing ---------------- */
let PSD_JOB = null, PSD_REPORT = null, psdSeq = 0;      // (PSD_JOB: the import in hand)
const psdNum = (v, d) => (Number.isFinite(+v) ? +v : d);
// file: a .psd or .psb. place: into the design as one group, at: [x, y] its middle (units). -> the report, or null
// into(design, report): the design it makes is given there instead of opened (a smart object's contents: app-smart.js)
async function psdImport(file, { place = false, at = null, into = null } = {}) {
  if (PSD_JOB) { toast('A Photoshop file is being opened already'); return null; }
  if (!place && !into && essDirty && !/[?&]regress/.test(location.search) && !await askDialog({ text: `Open “${file.name}” as a new design? The one that is open has changes that are not saved to a file (Undo brings it back).`, yes: 'Open', no: 'Keep working', focus: 'yes' })) return null;
  if (!place && !into) smartDoneAll();
  if (!designing()) setMode('design');
  const t0 = Date.now(), base = t0.toString(36) + (psdSeq++).toString(36), name = file.name.replace(/\.(psd|psb)$/i, '').slice(0, 40), keys = [], opens = projectOpens;
  const job = PSD_JOB = { name: file.name, cancel: null, keys, stop: null }, put = (id, rec) => { keys.push(id); return mediaPut(id, { ...rec, from: 'psd', t: t0 }); };
  let plan = null, doc = null, steps = 0, of = 1, left = 0, ws = null, kept = Promise.resolve();
  const pics = [], masks = new Map(), fails = [], lost = new Map();
  let committed = false;
  const alive = () => { if (job.cancelled) throw Object.assign(new Error('cancelled'), { cancelled: true }); if (projectOpens !== opens) throw new Error('another project was opened meanwhile'); };
  psdCard(0);
  try {
    await new Promise((res, rej) => {
      job.cancel = () => { job.cancelled = true; rej(Object.assign(new Error('cancelled'), { cancelled: true })); };
      left = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1, Math.ceil(file.size / 4e6)));
      const keep = f => { kept = kept.then(f); kept.catch(rej); };
      ws = psdWorkers(file, { z: Z100, place, at: place ? at || viewMid() : null, name, base }, left, m => {
        if (PSD_JOB !== job) return;
        if (m.error) return rej(new Error(m.error));
        if (m.plan) { plan = m.plan; doc = m.doc; }
        else if (m.mask) { const id = 'p' + base + m.mask; masks.set(m.mask, { id, l: m.l, t: m.t, w: m.dw, h: m.dh }); const data = new Uint8Array(m.data); SELMAP.set(id, { w: m.w, h: m.h, data: new Uint8ClampedArray(m.data) }); keep(() => put('sel:' + id, { w: m.w, h: m.h, data })); }
        else if (m.maskFail) lost.set(m.maskFail, m.says);
        else if (m.fail) fails.push(m);
        else if (m.blob) { const id = 'm' + base + m.i.toString(36); pics[m.i] = { id, pw: m.pw, ph: m.ph, at: m.at, scale: m.scale }; keep(() => put(id, { blob: new File([m.blob], 'layer.png', { type: 'image/png' }), name: 'layer.png', kind: 'image' })); }
        if (m.step) { steps += m.step; of = m.of; psdCard(steps / of * 0.95); }
        if (m.done && --left === 0) res();
      });
      job.stop = ws.stop;
    });
    await kept;
    alive();
    // the files of smart objects: copied as they are, one each
    const srcOf = new Map();
    for (const id in doc.links) { const s = doc.links[id], key = 's' + base + srcOf.size.toString(36); await put(key, { blob: new File([file.slice(s.at, s.at + s.size)], s.name || 'smart object', { type: psdType(s) }), name: String(s.name || 'smart object').slice(0, 40), kind: 'file' }); srcOf.set(id, { key, name: s.name, type: s.type }); alive(); }
    alive();
    const report = plan.report.slice(), raw = [];
    for (const m of fails) report.push({ layer: m.g === undefined ? (plan.items[m.i] || {}).out?.name : (plan.groups[m.g] || {}).name, says: 'its pixels could not be read (' + m.fail.replace(/^PSD: /, '') + ')' });
    for (const [k, why] of lost) report.push({ layer: k[0] === 'g' ? (plan.groups[+k.slice(1)] || {}).name : (plan.items[+k.slice(1)] || {}).out?.name, says: 'its mask could not be read (' + why.replace(/^PSD: /, '') + ')' });
    let live = 0, stored = 0;
    for (let i = 0; i < plan.items.length; i++) {
      const it = plan.items[i], out = it.out, p = pics[i];
      if (out.kind === 'media') {
        if (!p) { if (it.draw && !fails.some(f => f.i === i)) report.push({ layer: out.name, says: 'shows nothing' }); Object.assign(out, { kind: 'ink', cells: [], strokes: [], paths: [] }); delete out.fx; }
        else {
          if (p.at) Object.assign(out, { x: p.at[0] / Z100 + doc.ox, y: p.at[1] / Z100 + doc.oy, w: p.at[2] / Z100, h: p.at[3] / Z100 });
          if (p.scale) report.push({ layer: out.name, says: `is larger than a picture can be here: made ${p.scale} times smaller` });
          out.media = { id: p.id, type: 'image', name: out.name.slice(0, 36) + '.png', pw: p.pw, ph: p.ph };
          stored++;
        }
      }
      if (it.live && p) {
        const id = 'v' + base + i.toString(36), data = { ...it.live };
        if (data.type === 'smart' && srcOf.has(data.data.id)) data.src = srcOf.get(data.data.id);
        await put('psd:' + id, { json: JSON.stringify({ ...data, x: out.x, y: out.y, w: out.w, h: out.h }) });
        out.psd = { type: data.type, id, media: p.id };
        live++;
      }
      const um = lost.has('i' + i) ? null : psdMask(it.mask, masks.get('i' + i), out, doc);
      if (um) out.userMask = um;
      raw.push(out);
    }
    const groups = plan.groups.map((g, i) => {
      const o = { id: g.id, name: g.name, visible: g.visible, opacity: g.opacity, open: g.open, ...(g.parent ? { parent: g.parent } : {}), ...(g.blend ? { blend: g.blend } : {}) };
      const um = g.cut ? { on: true, density: 1, feather: 0, base: 'reveal', ops: [{ k: 'a', v: 1, o: 1, only: true, p: [g.cut[0], g.cut[1], g.cut[0] + g.cut[2], g.cut[1], g.cut[0] + g.cut[2], g.cut[1] + g.cut[3], g.cut[0], g.cut[1] + g.cut[3]] }] } : lost.has('g' + i) ? null : psdMask(g.mask, masks.get('g' + i), null, doc);
      if (um) o.userMask = um;
      return o;
    });
    const clean = cleanDesign({ layers: raw, groups, boards: plan.boards, guides: plan.guides, active: null });
    if (into) { alive(); committed = true; psdCard(1); PSD_REPORT = { name: file.name, layers: raw.length, stored, live, ms: Date.now() - t0, rows: report }; into(clean, report); return PSD_REPORT; }
    // what is in hand is finished first: a step of its own undo would take this one's place
    for (let n = 0; psdBusy(); n++) { if (!n) psdCard(0.97, 'Finish what you are doing to see it'); await new Promise(r => setTimeout(r, 150)); alive(); }
    commitText(); finishPen();
    if (F3D) f3dLeave();
    if (LM) lmEnd();
    if (!designing()) setMode('design');
    alive();
    committed = true;      // (from here on nothing that was stored is deleted: the design shows it)
    checkpoint();
    if (place) {
      const spare = raw.some(l => l.kind === 'ink' && !l.adjust) ? null : clean.layers[clean.layers.length - 1];      // (cleanDesign keeps a drawing layer to draw on: this design has one)
      const ls = clean.layers.filter(l => l !== spare || l.group), at2 = layerIndex(currentLayer().id);
      font.design.layers.splice(at2 + 1, 0, ...ls);
      font.design.groups = [...groupList(), ...(clean.groups || [])];
      placeInSight(ls, groupById(groups[0].id));      // (over a picture that would hide it: app-pick.js)
      selectGroup(groups[0].id);
    } else {
      font.design = Object.assign(newDesign(), { layers: clean.layers, groups: clean.groups || [], boards: clean.boards || [], guides: clean.guides || [], active: clean.active });
      designSel = null; boardSel = null; MS = new Set(); grpSel = null;
      const top = clean.layers.slice().reverse().find(l => isBox(l) && l.visible && !l.locked);
      if (top) selectLayer(top.id);
    }
    maskVer++;
    psdCard(1);
    renderLayers(); draw(); scheduleSave(); syncStatus();
    if (!place && typeof fitView === 'function') fitView();
    draw();
    const notes = report.length;
    PSD_REPORT = { name: file.name, layers: raw.length, stored, live, ms: Date.now() - t0, rows: report };
    toast(`${place ? 'Placed' : 'Opened'} “${file.name}”: ${raw.length} layers${notes ? `, ${notes} note${notes === 1 ? '' : 's'} (Help › Photoshop file report)` : ''}`, 7000);
    return PSD_REPORT;
  } catch (err) {
    if (job.stop) job.stop();
    if (committed) { toast(`“${file.name}” was opened, but not all of it could be shown: ${String(err && err.message || err)}`, 8000); console.warn('psd import', err); return null; }
    await kept.catch(() => {});
    for (const m of masks.values()) SELMAP.delete(m.id);
    for (const k of keys) await mediaStore('readwrite', s => s.delete(k)).catch(() => {});
    const full = /quota|space/i.test((err && (err.name + err.message)) || '');
    toast(err && err.cancelled ? `“${file.name}” was not opened` : full ? `There is not enough room in this browser’s storage for “${file.name}”` : `“${file.name}” could not be opened: ${String(err && err.message || err).replace(/^PSD: /, '')}`, 8000);
    if (err && !err.cancelled) console.warn('psd import', err);
    return null;
  } finally { if (job.stop) job.stop(); if (PSD_JOB === job) PSD_JOB = null; psdCard(null); }
}
const psdType = s => ({ 'png ': 'image/png', JPEG: 'image/jpeg', 'jpg ': 'image/jpeg', '8BPB': 'image/vnd.adobe.photoshop', '8BPS': 'image/vnd.adobe.photoshop', 'GIFf': 'image/gif', 'svg ': 'image/svg+xml' }[s.type] || '');
// a mask as Typegen's own: m = what the plan says, px = its stored pixels (document px), out = the layer it is on (null: a group)
function psdMask(m, px, out, doc) {
  if (!m) return null;
  const um = { on: !m.off, density: m.density, feather: m.feather, base: m.outside ? 'reveal' : 'hide', ops: [] };
  if (px) {
    const x = px.l / Z100 + doc.ox, y = px.t / Z100 + doc.oy, w = px.w / Z100, h = px.h / Z100, box = out && out.kind !== 'ink';
    // (a box layer's mask is in fractions of its box: app-layermask.js lmFrame)
    const F = (a, b) => (box ? [(a - out.x) / out.w, (b - out.y) / out.h] : [a, b]);
    if (!box || (out.w && out.h)) um.ops.push({ k: 'm', v: m.outside ? 0 : 1, o: 1, id: px.id, p: [...F(x, y), ...F(x + w, y), ...F(x, y + h)] });
  }
  return um.ops.length || um.base === 'hide' || m.all ? um : null;
}
// something with an undo step of its own is in hand: a window, a drag, a retouch, a selection or a transform step
const psdBusy = () => !!(fxWin || drag || RT || SEL || ERASE || SURF || PSM || PCR || PST || MT || document.querySelector('dialog[open]'));
/* ----- the card while one is read ----- */
let psdCardEl = null;
function psdCard(f, says) {
  if (f === null) { if (psdCardEl) psdCardEl.remove(); psdCardEl = null; return; }
  if (!psdCardEl) {
    psdCardEl = document.createElement('div');
    psdCardEl.id = 'psdCard'; psdCardEl.setAttribute('role', 'status');
    psdCardEl.innerHTML = '<div class="pc-name"></div><div class="pc-bar"><i></i></div><button type="button" class="pc-x">Cancel</button>';
    psdCardEl.querySelector('.pc-name').textContent = PSD_JOB ? PSD_JOB.name : '';
    psdCardEl.querySelector('.pc-x').onclick = () => { if (PSD_JOB && PSD_JOB.cancel) PSD_JOB.cancel(); };
    document.body.append(psdCardEl);
  }
  if (says) psdCardEl.querySelector('.pc-name').textContent = says;
  psdCardEl.querySelector('i').style.width = Math.round(f * 100) + '%';
}
// what came in differently, and why
function psdReport() {
  const R = PSD_REPORT;
  if (!R) return toast('No Photoshop file was opened yet');
  const d = document.createElement('dialog'), count = new Map();
  for (const r of R.rows) { const k = r.says, e = count.get(k) || { says: k, layers: [] }; if (r.layer) e.layers.push(r.layer); count.set(k, e); }
  d.className = 'ask psd-report';
  d.innerHTML = '<form method="dialog"><p></p><ul></ul><div class="dlg-actions"><button value="ok" class="primary">Close</button></div></form>';
  d.querySelector('p').textContent = `${R.name}: ${R.layers} layers, ${R.stored} with the picture Photoshop stored, ${R.live} with live data`;
  const ul = d.querySelector('ul');
  if (!R.rows.length) ul.append(Object.assign(document.createElement('li'), { textContent: 'Nothing differs that Typegen knows of.' }));
  for (const e of count.values()) ul.append(Object.assign(document.createElement('li'), { textContent: e.layers.length ? `${e.layers.slice(0, 3).map(n => '“' + n + '”').join(', ')}${e.layers.length > 3 ? ` and ${e.layers.length - 3} more` : ''}: ${e.says}` : e.says }));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

const psdIn = Object.assign(document.createElement('input'), { type: 'file', accept: '.psd,.psb', hidden: true, id: 'psdIn' });
document.body.append(psdIn);
psdIn.addEventListener('change', () => { const f = psdIn.files[0]; psdIn.value = ''; if (f) psdImport(f); });
function psdPick() { psdIn.click(); }

/* ---------------- live data ---------------- */
const PSD_LIVE = new Map();             // id -> what Photoshop knows about a layer (parsed), or null
// the layer still shows the picture Photoshop stored for it
const psdLive = l => !!(l && l.psd && l.kind === 'media' && l.media.id === l.psd.media);
async function psdLiveOf(id) {
  if (!PSD_LIVE.has(id)) { const rec = await mediaGet('psd:' + id).catch(() => null); let v = null; try { v = rec && rec.json ? JSON.parse(rec.json) : null; } catch (e) { /* not readable */ } PSD_LIVE.set(id, v); }
  return PSD_LIVE.get(id);
}
// project files carry it, and the files of smart objects, beside the pictures
{
  const prep = mediaPrepareEmbed, emb = mediaEmbed, lives = d => d.layers.filter(psdLive).map(l => l.psd.id);
  mediaPrepareEmbed = async function (design = font.design) { await prep.call(this, design); for (const id of lives(design)) { const v = await psdLiveOf(id); if (v && v.src) await mediaReady(v.src.key); } };
  mediaEmbed = function (design) {
    const o = emb.apply(this, arguments), live = {}, more = {};
    for (const id of lives(design)) { const v = PSD_LIVE.get(id); if (!v) continue; live[id] = v; if (v.src && mediaUrl(v.src.key)) more[v.src.key] = { url: mediaUrl(v.src.key), name: v.src.name || 'smart object', ...(mediaPack ? { type: mediaPack.get(v.src.key).type } : {}) }; }
    if (!Object.keys(live).length) return o;
    return { ...(o || {}), ...more, 'psd-store': { url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', name: 'psd', live } };
  };
}
// after an open: what a project carries (asked by mediaImport)
async function psdImportLive(live) {
  for (const id in live) if (LAYER_ID.test(id) && isObj(live[id]) && isObj(live[id].data)) { await mediaPut('psd:' + id, { json: JSON.stringify(live[id]), from: 'psd', t: Date.now() }); PSD_LIVE.delete(id); }
}

/* ----- Make editable ----- */
// an installed face by its PostScript name -> { family, style, weight, italic }
function psdFont(ps) {
  const key = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [fam, faces] of sysFonts.fams) for (const f of faces) if (f.p && f.p === ps) return { family: 'sys:' + fam, style: f.s, weight: f.w, italic: !!f.i };
  for (const [fam, faces] of sysFonts.fams) for (const f of faces) if (key(fam + f.s) === key(ps) || (/^(regular|roman|book)$/i.test(f.s) && key(fam) === key(ps))) return { family: 'sys:' + fam, style: f.s, weight: f.w, italic: !!f.i };
  return null;
}
// why a text cannot become a text layer here yet, or ''
function psdTextNo(t) {
  if (t.warp) return 'its letters are warped';
  if (t.vertical) return 'it is set vertically';
  if (t.runs.length !== 1) return t.runs.length ? 'it mixes styles' : 'it has no letters';
  const r = t.runs[0];
  if (r.script || r.baseline || Math.abs(r.sx - 1) > 0.001 || Math.abs(r.sy - 1) > 0.001) return 'its letters are stretched or shifted';
  if (Math.abs(t.m[1]) > 1e-4 || Math.abs(t.m[2]) > 1e-4) return 'it is turned';
  if (!psdFont(r.font)) return `its font “${r.font}” is not installed`;
  const P = t.paragraphs || [];
  if (P.some(p => p.align !== P[0].align || p.first !== P[0].first || p.start !== P[0].start || p.end !== P[0].end || p.before !== P[0].before || p.after !== P[0].after)) return 'its paragraphs are set differently';
  return '';
}
async function psdEdit(l, ask = true) {
  if (!psdLive(l) || l.locked) return false;
  const v = await psdLiveOf(l.psd.id);
  if (!v) { toast('What Photoshop knew about this layer is not in this browser any more'); return false; }
  if (v.type === 'smart') return smartEdit(l);
  if (v.type !== 'text') { toast('Photoshop shapes cannot be edited here yet: this is its picture'); return false; }
  const t = v.data, no = !isObj(t) || !Array.isArray(t.runs) || !Array.isArray(t.m) ? 'what Photoshop knew about it cannot be read' : l.w && l.h && v.w && v.h && Math.abs((l.w / v.w) / (l.h / v.h) - 1) > 0.01 ? 'it was stretched' : psdTextNo(t);
  if (no) { toast(`This text stays a picture for now: ${no}`, 5000); return false; }
  const r = t.runs[0], changes = [r.bold && 'faux bold', r.italic && 'faux italic', r.underline && 'the underline', r.strike && 'the strikethrough', r.caps === 'small' && 'small capitals', r.stroke && 'its outline', r.kern && 'hand kerning', (l.flipX || l.flipY) && 'its flip', (l.warp || l.mesh) && 'its distortion', l.mask && 'its picture mask', t.paragraphs[0] && (t.paragraphs[0].first || t.paragraphs[0].start || t.paragraphs[0].end) && 'the indents'].filter(Boolean);
  if (ask && changes.length && !await askDialog({ text: `Make this text editable? ${changes.join(', ').replace(/^./, c => c.toUpperCase())} will be lost.`, yes: 'Make editable', no: 'Keep the picture', focus: 'yes' })) return false;
  if (!font.design.layers.includes(l) || !psdLive(l)) return false;
  const F = psdFont(r.font), k = t.m[3], sx = l.w / v.w, size = r.size * k / Z100 * sx, words = r.caps === 'all' ? t.text.toUpperCase() : t.text, par = t.paragraphs[0] || { align: 'left' };
  const ox = l.x + (t.m[4] / Z100 - (t.l / Z100)) * sx, oy = l.y + (t.m[5] / Z100 - (t.t / Z100)) * sx;
  const nl = { ...newTextLayer(words.replace(/\r\n?|\u0003/g, '\n'), 0, 0), family: F.family, style: F.style, weight: [100, 200, 300, 400, 500, 600, 700, 800, 900].includes(F.weight) ? F.weight : 400, italic: F.italic, size, color: TGPsdMap.hex(r.color), tracking: r.tracking / 1000, leading: r.leading ? r.leading / r.size : 1.2, align: par.align, autoName: false, name: l.name };
  if (t.box) { nl.bw = Math.max(0.2, (t.box[2] - t.box[0]) * t.m[0] / Z100 * sx); nl.bh = Math.max(0.2, (t.box[3] - t.box[1]) * k / Z100 * sx); nl.pv = 1; }
  for (const key of LOOK_KEYS) if (l[key] !== undefined && !['psd', 'color', 'warp', 'mesh', 'mask', 'flipX', 'flipY'].includes(key)) nl[key] = l[key] && typeof l[key] === 'object' ? JSON.parse(JSON.stringify(l[key])) : l[key];
  Object.assign(nl, { visible: l.visible, opacity: l.opacity });
  if (l.board) nl.board = l.board;
  // the first line's baseline where Photoshop has it
  const face = (sysFonts.fams.get(F.family.slice(4)) || []).find(f => f.s === F.style);
  if (face) await loadSysFace(face);
  const lay = textLayout(nl), ln = lay.lines && lay.lines[0], lh = (ln && ln.lh) || lay.lh || size, base = (lay.top || 0) + ((ln && ln.y) || 0) + (lh - size) / 2 + size * 0.8;
  if (t.box) { nl.x = ox + t.box[0] * t.m[0] / Z100 * sx; nl.y = oy + t.box[1] * k / Z100 * sx; }
  else { nl.x = ox - (par.align === 'center' ? lay.w / 2 : par.align === 'right' ? lay.w : 0); nl.y = oy - base; }
  // (turned about the middle of its own box, not of the picture's: moved so the letters stay where they are)
  if (tfOn(nl)) { const m = tfMat(nl), a = tfCentre(l), b = tfCentre(nl), dx = b[0] - a[0], dy = b[1] - a[1]; nl.x += m[0] * dx + m[2] * dy - dx; nl.y += m[1] * dx + m[3] * dy - dy; }
  checkpoint();
  const i = font.design.layers.indexOf(l);
  lmCarry(l, nl);
  font.design.layers[i] = nl;
  for (const x of font.design.layers) for (const key of ['plane', 'behind']) if (x[key] && x[key].layer === l.id) x[key].layer = nl.id;
  selectLayer(nl.id); renderLayers(); draw(); scheduleSave();
  toast(`“${nl.name}” can be edited now`);
  return true;
}
const psdMenu = l => (psdLive(l) && !l.locked && l.psd.type === 'smart' ? [{ label: 'Edit contents', kbd: 'Enter', run: () => smartEdit(l) }, { label: 'Replace contents…', run: () => smartPick(l) }] : psdLive(l) && !l.locked ? [{ label: l.psd.type === 'text' ? 'Make editable text' : 'Shape (a picture for now)', run: () => psdEdit(l) }] : []);
{ const menu = KINDS.media.menu; defineKind('media', { menu: (l, sub) => [...menu(l, sub), ...psdMenu(l)] }); }
// a double-click on a text Photoshop stored (app-finish.js). true: taken
function psdDouble(p) {
  const l = pickStack(p)[0];
  if (!psdLive(l) || l.psd.type !== 'text' || l.locked) return false;
  psdEdit(l).then(ok => { const n = ok && selMedia(); if (n && n.kind === 'text') { setTool('text'); editText(n, false, p); } });
  return true;
}

/* ---------------- what imports leave behind ---------------- */
// records marked by an import, older than a week, that nothing names: not the project (or its autosave), not a snapshot.
// Only ever marked ones. -> how many were deleted
// (another window of this browser may have a design open that is saved nowhere yet: its own lock says so)
if (navigator.locks) navigator.locks.request('typegen-window', { mode: 'shared' }, () => new Promise(() => {})).catch(() => {});
const psdAlone = async () => { try { return navigator.locks ? (await navigator.locks.query()).held.filter(k => k.name === 'typegen-window').length <= 1 : false; } catch (e) { return false; } };
async function psdCleanup(days = 7) {
  if (!await psdAlone() || saveHold) return 0;      // (saveHold: the last work is not in yet)
  const named = [serialize(), projectText(), ...SMARTS.map(s => JSON.stringify(designOut(s.design))), ...SMARTS.flatMap(s => [...s.hist, ...s.fut]), localStorage.getItem(LS_KEY) || ''];
  for (const s of await essSnapList().catch(() => [null])) { if (!s) return 0; named.push(typeof s.data === 'string' ? s.data : ''); }      // (snapshots not readable: nothing is deleted)
  if (layerClip) named.push(layerClip.layer);
  if (layersClip) named.push(layersClip.json);
  for (const h of [...hist, ...fut]) named.push(h);
  const says = id => named.some(t => t.includes('"' + id + '"') || t.includes('"media:' + id + '"')), keys = (await mediaStore('readonly', s => s.getAllKeys())) || [], old = [];
  // (the contents of smart objects in use name pictures, and other smart objects, of their own)
  { const left = new Set(keys.filter(k => String(k).startsWith('smart:'))); for (let more = true; more;) { more = false; for (const k of left) if (says(String(k).slice(6))) { left.delete(k); more = true; const r = await mediaGet(k).catch(() => null); if (r && r.json) named.push(r.json); } } }
  for (const k of keys) { const r = await mediaGet(k).catch(() => null); if (r && (r.from === 'psd' || r.from === 'smart') && Date.now() - r.t > days * 864e5 && !says(String(k).replace(/^(sel|psd|depth|cut|smart):/, ''))) old.push(k); }
  // (the file of a smart object is named by its live data)
  const liveKeys = keys.filter(k => String(k).startsWith('psd:') && !old.includes(k));
  for (const k of liveKeys) { const r = await mediaGet(k).catch(() => null); if (r && r.json) named.push(r.json); }
  const gone = old.filter(k => !says(String(k).replace(/^(sel|psd|depth|cut|smart):/, '')));
  for (const k of gone) await mediaStore('readwrite', s => s.delete(k)).catch(() => {});
  return gone.length;
}
if (!/[?&]regress/.test(location.search)) setTimeout(() => { if (!PSD_JOB && !mediaComing) psdCleanup().catch(() => {}); }, 30000);
