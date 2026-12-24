/* Typegen app: smart objects (design mode). A layer (kind 'smart', a box layer) that shows a whole design of its own; its
   copies share it, and follow when it is edited or replaced. l.smart = { id: shared by the copies, v: the version of its
   contents, w, h: their page }.
   A version never changes: it is a record `smart:<v>` in the media store ({ json: { name, w, h, design } }, TGSmart.cleanRec),
   read once into SMART. Editing makes a new version and gives it to every copy. So undo steps and the autosave hold an id, not
   the contents; a smart object can hold others but never itself; and project files carry the versions in use beside the
   pictures ('smart-store').
   Drawn from a picture of the page (smartPic), made at the size it is seen at, kept per version until what it shows arrives
   (pictures, fonts) or it moves (a GIF): made before the layers are painted (smartWarm), because drawing a design draws through
   the same scratch canvases. The page is the contents' first artboard.
   Edit contents (smartEdit): font.design becomes the contents, its own undo history, a bar with Done and Cancel; the outer one
   waits in SMARTS. Done is one undo step outside. What saves the project (projectText, app.js) saves the outer one, with the
   contents as they stand.
   A smart object of a Photoshop file stays the picture Photoshop stored until its contents are edited or replaced; then it, and
   every layer of the same source, becomes one of these (smartPsdTarget): place and bend from what Photoshop knows.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Spec: docs/superpowers/specs/2026-11-25-smart-objects-design.md. Maths: smart.js. Checks: node --test _test/smart.test.js,
   node _test/regress/ui.js smart, node _test/measure/psd.js --live */
'use strict';

/* ---------------- versions ---------------- */
// v -> { status: 'loading' | 'ready' | 'lost', rec: { name, w, h, design (as saved) }, json, d: the design read (made when first
// drawn), page, pics: scale -> { cv, sig, t } }
const SMART = new Map();
const SMART_DEEP = 8;                   // smart objects inside smart objects
const SMART_PX = { side: 8192, area: 16e6, export: 100e6, keep: 160e6 };
let smartDepth = 0, smartTick = 0, smartPaint = 0, smartInkRev = 0, smartInkKey = '';
// (drawings inside follow the project's brushes, font style and locks: pictures of them are made again when those change)
function smartInk() { smartInkRev++; designCache = new WeakMap(); }
function smartInkCheck() {
  const k = JSON.stringify([font.brushes, font.style, font.locks, font.unlocked]);
  if (k !== smartInkKey) { if (smartInkKey) { smartInkRev++; for (const e of SMART.values()) if (e.d) for (const l of e.d.layers) designCache.delete(l); } smartInkKey = k; }
}
// a paint begins: what was found out during the last one (how far each version has arrived, a GIF's frame) counts no more
function smartBegin() { if (!smartDepth) { smartPaint++; smartInkCheck(); } }
function smartOf(v) {
  let e = SMART.get(v);
  if (!e) { SMART.set(v, e = { status: 'loading', pics: new Map() }); smartLoad(v, e); }
  return e;
}
async function smartLoad(v, e) {
  const rec = await mediaGet('smart:' + v).catch(() => null);
  if (SMART.get(v) !== e || e.status === 'ready') return;
  smartSet(e, rec && rec.json, v);
  draw(); layersSoon();
}
// (v given: it comes from the store or a file. Its design is read at once, so one that cannot be is lost here, not while something
// is drawn; and one that holds itself, through others, in a file made by hand is lost too)
function smartSet(e, json, v) {
  let rec = null, d = null;
  try { rec = TGSmart.cleanRec(typeof json === 'string' ? JSON.parse(json) : null); if (rec && v) { d = cleanDesign(JSON.parse(JSON.stringify(rec.design))); if (smartHolds(d, v)) rec = null; } } catch (err) { rec = null; }
  Object.assign(e, rec ? { status: 'ready', rec, json, d, page: d ? TGSmart.page(d) || [0, 0, rec.w, rec.h] : null } : { status: 'lost', rec: null, d: null });
  e.pics.clear(); e.sigAt = -1;
}
function smartHolds(d, v, seen = new Set()) {
  for (const r of TGSmart.refs(d)) {
    if (r === v) return true;
    if (seen.has(r)) continue;
    seen.add(r);
    const e = SMART.get(r);
    if (e && e.status === 'ready' && smartHolds(e.rec.design, v, seen)) return true;
  }
  return false;
}
// a new version, or (the same v) a working one written again
function smartPut(rec, v = layerId('v')) {
  const json = JSON.stringify(rec), e = SMART.get(v) || { pics: new Map() };
  SMART.set(v, e); smartSet(e, json);
  e.kept = mediaPut('smart:' + v, { json, from: 'smart', t: Date.now() }).catch(() => toast('This smart object is shown but not kept for next time: browser storage is full or turned off', 7000));
  return v;
}
// the design of a version, read (checked) once
function smartDesign(e) {
  if (!e.d) { e.d = cleanDesign(JSON.parse(JSON.stringify(e.rec.design))); e.page = TGSmart.page(e.d) || [0, 0, e.rec.w, e.rec.h]; }
  return e.d;
}
// f() with another design as the one the app works on: only to draw or read it, never across an await
const smartRoom = [];                   // the scratch canvases of each depth (a style, a warp or a cut is half done on the outer ones)
function smartWith(d, f) {
  const was = { design: font.design, drag, fxNoFx, fxScope, fxFillFull, fxPassAt, lmInside, designSel, MS, grpSel, LM, warpTex, warpOut, fxScratch, fxTightCv, behindScratch, behindSmall };
  const mine = smartRoom[smartDepth] || (smartRoom[smartDepth] = Array.from({ length: 6 }, () => document.createElement('canvas')));
  font.design = d; drag = null; fxNoFx = false; fxScope = null; fxFillFull = null; fxPassAt = null; lmInside = null; designSel = null; MS = new Set(); grpSel = null; LM = null;
  [warpTex, warpOut, fxScratch, fxTightCv, behindScratch, behindSmall] = mine;
  smartDepth++;
  try { return f(); } finally {
    smartDepth--; font.design = was.design;
    ({ drag, fxNoFx, fxScope, fxFillFull, fxPassAt, lmInside, designSel, MS, grpSel, LM, warpTex, warpOut, fxScratch, fxTightCv, behindScratch, behindSmall } = was);
  }
}
// what its picture depends on besides its text: pictures, fonts, masks and the contents of others, as they arrive
function smartSig(e) {
  if (smartDepth >= SMART_DEEP) return 'deep';
  if (e.sigAt === smartPaint && !e.moves) return e.sig;
  const d = smartDesign(e), out = [smartInkRev];
  smartWith(d, () => {
    for (const o of [...d.layers, ...(d.groups || [])]) {
      for (const op of (o.userMask && o.userMask.ops) || []) for (const id of [op.id, op.in && op.in.id]) if (id) out.push(SELMAP.has(id) ? 1 : 0);
      if (!o.kind || !o.visible) continue;
      out.push(...kindHook(o, 'fxKey'));
      if (o.mask || o.behind || o.plane || o.relight) out.push(typeof depthReady === 'function' && depthIsPic(o) && depthReady(o) ? 'd' : '');
      const m = matOn(o) && matImage(o), g = growResult(o);
      if (matOn(o)) out.push(m ? tokenOf(m.canvas) : 'm');
      if (g) out.push(g.key || 'g');
      if (o.fx && (o.fx.stack || []).some(t => t && t.type === 'depth3d')) out.push(LMOD.depth3d.key(o));
    }
  });
  e.sigAt = smartPaint;
  return (e.sig = out.join());
}
// the scale its picture is made at: the page's own pixels, or a step of √2 from there, so a zoom does not make it at every step
const smartScale = s => Z100 * Math.pow(2, Math.ceil(Math.log2(Math.max(s, 1e-4) / Z100) * 2 - 1e-6) / 2);
// the page at about `s` px per unit -> { cv, moving } or null (not read yet, or nothing to show)
function smartPic(v, s, forExport) {
  const e = smartOf(v);
  if (e.status !== 'ready' || smartDepth >= SMART_DEEP) return null;
  smartDesign(e);
  const [x, y, w, h] = e.page, most = forExport ? SMART_PX.export : SMART_PX.area;
  s = Math.min(smartScale(s), SMART_PX.side * (forExport ? 2 : 1) / Math.max(w, h), Math.sqrt(most / (w * h)));
  const key = s.toPrecision(6), sig = smartSig(e), had = e.pics.get(key);
  if (had && (had.moving ? had.at === smartPaint && had.sig === sig : had.sig === sig)) { had.t = ++smartTick; return had; }
  const c = had ? had.cv : document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext('2d'), kx = c.width / w, ky = c.height / h;
  let moving = false;
  smartWith(e.d, () => {
    g.setTransform(kx, 0, 0, ky, -x * kx, -y * ky);
    if (e.d.bg && e.d.bg !== 'transparent' && e.rec.bg) { g.fillStyle = e.d.bg; g.fillRect(x, y, w, h); }
    smartWarmLayers(kx, true);
    moving = drawItems(g, layerTree(), { forExport: true, vr: null, opaque: false });
  });
  const p = { cv: c, sig, moving, at: smartPaint, t: ++smartTick, s };      // (a moving one counts for one paint)
  e.pics.set(key, p);
  smartTrim();
  return p;
}
function smartTrim() {
  const all = [];
  let px = 0;
  for (const e of SMART.values()) for (const [k, p] of e.pics) { all.push([p.t, e, k, p.cv.width * p.cv.height]); px += p.cv.width * p.cv.height; }
  if (px <= SMART_PX.keep) return;
  all.sort((a, b) => a[0] - b[0]);
  for (const [t, e, k, n] of all) { if (px <= SMART_PX.keep * 0.8 || t === smartTick) break; e.pics.delete(k); px -= n; }
}
const smartK = (l, k) => k * Math.max(l.w / l.smart.w, l.h / l.smart.h);
// the pictures of the smart objects in view, made before anything is painted
function smartWarmLayers(k, forExport, vr = null) { for (const l of font.design.layers) if (l.kind === 'smart' && l.visible && (!vr || layerInView(l, vr))) smartPic(l.smart.v, smartK(l, k), forExport); }
{
  const draw0 = drawDesignLayers;
  drawDesignLayers = function (c, forExport) {
    smartBegin();
    if (font.design.layers.some(l => l.kind === 'smart')) { const t = c.getTransform(); smartWarmLayers(Math.hypot(t.a, t.b) || 1, forExport, forExport ? null : visibleRect(c)); }
    return draw0.apply(this, arguments);
  };
  const pic0 = layersPicture;
  layersPicture = function () { smartBegin(); return pic0.apply(this, arguments); };
}

/* ---------------- the kind ---------------- */
const smartCopies = l => font.design.layers.filter(x => x.kind === 'smart' && x.smart.id === l.smart.id).length;
defineKind('smart', { noun: 'Smart object', base: 'Smart object', letter: 'O', box: true,
  read(l, { num }) {
    const s = TGSmart.clean(l.smart);
    return s && { smart: s, x: num(l.x, 0), y: num(l.y, 0), w: Math.max(0.01, num(l.w, 10)), h: Math.max(0.01, num(l.h, 10)) };
  },
  write: l => ({ smart: l.smart, x: l.x, y: l.y, w: l.w, h: l.h }),
  copy: l => ({ smart: { ...l.smart } }),
  paint(l, c, { forExport, k, sh, shadowOn }) {
    const p = smartPic(l.smart.v, smartK(l, k), forExport);
    if (p) {
      if (sh.on) shadowOn();
      c.translate(l.x + l.w / 2, l.y + l.h / 2);
      c.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
      const q = c.imageSmoothingQuality; c.imageSmoothingQuality = 'high';
      c.drawImage(p.cv, -l.w / 2, -l.h / 2, l.w, l.h);
      c.imageSmoothingQuality = q;
      return p.moving;
    }
    if (!forExport) {
      const lost = smartOf(l.smart.v).status === 'lost', px = dprOf(c) / k;
      c.filter = 'none'; c.setLineDash([4 * px, 4 * px]); c.lineWidth = px; c.strokeStyle = lost ? '#f24822' : '#0d99ff';
      c.strokeRect(l.x, l.y, l.w, l.h); c.setLineDash([]);
      c.font = `${12 * px}px Inter, system-ui, sans-serif`; c.fillStyle = c.strokeStyle;
      c.fillText((lost ? 'Missing: ' : 'Loading ') + l.name, l.x + 6 * px, l.y + 16 * px);
    }
    return false;
  },
  texture(l, k, forExport) { const p = smartPic(l.smart.v, smartK(l, k), forExport); return p ? { tex: p.cv, moving: p.moving } : null; },
  thumb(l, g, k) { const p = smartPic(l.smart.v, smartK(l, k), false); if (p) g.drawImage(p.cv, l.x, l.y, l.w, l.h); return p && !smartWaits(l.smart.v) ? 'ok' : 'missing'; },      // ('missing': painted again when a picture in it has arrived; its row stayed white)
  fxKey: l => { const e = smartOf(l.smart.v); return [l.smart.v, e.status === 'ready' ? smartSig(e) : e.status]; },
  count: 'smart object',
  title: l => 'Smart object: ' + l.name,
  status: l => { const n = smartCopies(l); return l.name + (n > 1 ? ` · smart object, ${n} copies share it` : ' · smart object'); },
  menu: (l, sub) => (l.locked ? [] : [{ label: 'Edit contents', kbd: 'Enter', run: () => smartEdit(l) }, { label: 'Replace contents…', run: () => smartPick(l) }, { label: 'Smart object', more: true, run: sub(smartMenuItems(l)) }]),
  rasterName: () => 'Smart object',
});
// (a corner mark on its thumbnail in Layers, as Photoshop's)
{
  const thumb0 = layerThumb;
  layerThumb = function (l) {
    const c = thumb0.apply(this, arguments);
    if (l.kind === 'smart') {
      const mark = () => { const g = c.getContext('2d'), d = window.devicePixelRatio || 1; g.setTransform(d, 0, 0, d, 0, 0); const x = c.width / d - 10, y = c.height / d - 10; g.fillStyle = '#fff'; g.fillRect(x, y, 10, 10); g.strokeStyle = '#222'; g.lineWidth = 1; g.strokeRect(x + 1.5, y + 1.5, 7, 7); g.fillStyle = '#222'; g.fillRect(x + 5, y + 5, 4, 4); };
      if (c._paint) { const p = c._paint; c._paint = () => { p(); mark(); }; } else mark();
    }
    return c;
  };
}

/* ---------------- what a layer's contents are ---------------- */
// A target: a source and everything needed to give it new contents. { id: the smart id they will have, name, from: { w, h }: the
// page the layers show now, has(l), make(l, v, to): the layer with contents v of page `to`, lost: what will be lost, rec: async }
function smartTarget(l) {
  if (!l) return null;
  if (l.kind === 'smart') {
    const id = l.smart.id;
    return { id, name: l.name, from: { w: l.smart.w, h: l.smart.h }, lost: '', has: x => x.kind === 'smart' && x.smart.id === id,
      make(x, v, to) {
        const n = { ...x, smart: { id, v, w: to.w, h: to.h } };
        if (Math.abs(to.w - x.smart.w) > 1e-6 || Math.abs(to.h - x.smart.h) > 1e-6) { Object.assign(n, TGSmart.fit(x, { w: x.smart.w, h: x.smart.h }, to)); lmCarry(x, n); }
        return n;
      },
      rec: async () => { const e = smartOf(l.smart.v); for (let i = 0; e.status === 'loading' && i < 200; i++) await new Promise(r => setTimeout(r, 25)); if (e.status !== 'ready') throw new Error('its contents are not in this browser any more'); return e.rec; } };
  }
  return null;
}
// a smart object Photoshop stored as a picture (app-psd.js), and every layer of the same source
async function smartPsdTarget(l) {
  const ls = font.design.layers.filter(x => psdLive(x) && x.psd.type === 'smart');
  for (const x of ls) await psdLiveOf(x.psd.id);
  const of = x => (psdLive(x) && x.psd.type === 'smart' ? PSD_LIVE.get(x.psd.id) : null), V = of(l);
  if (!V || !V.data || !Array.isArray(V.data.quad) || V.data.quad.length !== 8 || !V.data.quad.every(Number.isFinite) || !(V.data.w > 0) || !(V.data.h > 0)) return null;
  const key = V.src && V.src.key, id = layerId('o'), has = x => { const v = of(x); return !!v && (x === l || x.id === l.id || (!!key && v.src && v.src.key === key)) && v.data && Array.isArray(v.data.quad) && v.data.quad.length === 8 && v.data.w > 0; };
  const filters = ls.filter(has).reduce((n, x) => n + ((of(x).data.filters | 0) ? 1 : 0), 0), bent = ls.filter(has).some(x => x.mask || x.relight || x.warp || x.mesh);
  return { id, name: (V.src && V.src.name || l.name).replace(/\.\w{2,4}$/, '').slice(0, 40), from: { w: V.data.w / Z100, h: V.data.h / Z100 }, has, src: V.src, psd: true,
    lost: [filters && (filters === 1 ? 'its smart filters' : `the smart filters of ${filters} layers`), bent && 'what was done to its picture here (mask, distortion, relight)'].filter(Boolean).join(' and '),
    make(x, v, to, from = { w: V.data.w / Z100, h: V.data.h / Z100 }) {
      const live = of(x), D = live.data, n = { id: x.id, kind: 'smart', name: x.name, visible: x.visible, locked: x.locked, opacity: x.opacity, smart: { id, v, w: to.w, h: to.h } };
      // Photoshop's corners (document px) -> units, then as the picture was moved, sized, mirrored and turned here since
      const sx = x.w / live.w, sy = x.h / live.h, q = [];
      for (let i = 0; i < 4; i++) {
        let px = x.x + (D.quad[i * 2] - D.l) / Z100 * sx, py = x.y + (D.quad[i * 2 + 1] - D.t) / Z100 * sy;
        if (x.flipX) px = 2 * x.x + x.w - px;
        if (x.flipY) py = 2 * x.y + x.h - py;
        q.push(...tfPoint(x, px, py));
      }
      const b = TGSmart.place(q), mesh = TGSmart.mesh(D.mesh, D.w, D.h, b.flipX);
      for (const k of LOOK_KEYS) if (x[k] !== undefined && !['psd', 'rot', 'skx', 'sky', 'warp', 'mesh', 'flipX', 'flipY', 'mask', 'relight', 'seeThru', 'plane', 'behind', 'userMask', 'color'].includes(k)) n[k] = x[k] && typeof x[k] === 'object' ? JSON.parse(JSON.stringify(x[k])) : x[k];
      for (const k of ['group', 'gHid', 'board']) if (x[k] !== undefined) n[k] = x[k];
      Object.assign(n, b);
      if (mesh) n.mesh = mesh;
      if (Math.abs(to.w - from.w) > 1e-6 || Math.abs(to.h - from.h) > 1e-6) Object.assign(n, TGSmart.fit(n, from, to));
      if (x.userMask) lmCarry(x, n);
      return n;
    },
    rec: () => smartFromFile(V.src) };
}
// contents from the file a Photoshop smart object holds
async function smartFromFile(src) {
  const rec = src && await mediaGet(src.key).catch(() => null);
  if (!rec || !rec.blob) throw new Error('the file it holds is not in this browser any more');
  const head = new Uint8Array(await rec.blob.slice(0, 5).arrayBuffer()), says = String.fromCharCode(...head), name = src.name || 'Contents';
  if (says.startsWith('%PDF') || /^PDF/.test(src.type || '')) throw new Error('it holds a PDF, which cannot be opened here: Replace contents works');
  if (says.startsWith('8BPS')) return smartFromPsd(new File([rec.blob], /\.ps[db]$/i.test(name) ? name : name + '.psb'));
  return smartFromPicture(new File([rec.blob], name, { type: rec.blob.type || mimeOf(name, '') }));
}
const smartDesignOf = (name, w, h, layers, more = {}) => ({ name, w, h, design: { layers, boards: [{ id: layerId('B'), name, x: 0, y: 0, w, h }], bg: 'transparent', active: null, ...more } });
// a picture file -> contents: a page of its size with the picture on it
async function smartFromPicture(file) {
  const kind = mediaKindOf(file);
  if (!kind) throw new Error('it is not a picture that can be opened here');
  const f = await TGIos.prepare(file), e = await decodeMedia(f, kind, f.name), id = layerId('m'), w = e.pw / Z100, h = e.ph / Z100, name = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Picture';
  Object.assign(e, { status: 'ready', blob: f });
  MEDIA.set(id, e);
  await mediaPut(id, { blob: f, name: f.name, kind });
  const r = smartDesignOf(name, w, h, []);
  r.design.layers = [{ id: layerId('M'), kind: 'media', name, visible: true, locked: false, opacity: 1, paused: false, media: { id, type: e.type, name: f.name.slice(0, 40), pw: e.pw, ph: e.ph }, x: 0, y: 0, w, h, board: r.design.boards[0].id, pin: true }];
  return r;
}
// a Photoshop file -> contents: its layers
async function smartFromPsd(file) {
  let out = null;
  const ok = await psdImport(file, { into: d => { const p = TGSmart.page(d), name = file.name.replace(/\.(psd|psb)$/i, '').slice(0, 40); out = { name, w: p ? p[2] : 10, h: p ? p[3] : 10, design: JSON.parse(JSON.stringify(designOut(d))) }; out.design.bg = 'transparent'; } });
  if (!ok || !out) throw new Error('cancelled');
  return out;
}

// a picture in it, or in a smart object it holds, is still on its way
const smartWaits = v => { const e = SMART.get(v), d = e && e.status === 'ready' ? smartDesign(e) : null; return !d || [...smartAll(d).values()].includes(null) || mediaIds(d).some(id => !MEDIA.has(id) || MEDIA.get(id).status === 'loading'); };

/* ---------------- giving contents ---------------- */
const smartApply = (layers, T, v, to, from) => layers.map(l => (T.has(l) ? T.make(l, v, to, from) : l));
// rec as the new contents of T's layers: one undo step
function smartGive(T, rec, from) {
  const v = smartPut(rec), was = font.design.layers.filter(T.has).length;
  checkpoint();
  font.design.layers = smartApply(font.design.layers, T, v, { w: rec.w, h: rec.h }, from);
  maskVer++; fxRev++;
  renderLayers(); draw(); scheduleSave(); syncStatus(); syncOptBar();
  return was;
}
const smartSays = err => { if (!/^cancelled$/.test(err && err.message)) toast(`This cannot be opened: ${String(err && err.message || err).replace(/^PSD: /, '')}`, 6000); };
const smartLoss = async (T, what) => !T.lost || await askDialog({ text: `${what}? Until now this showed the picture Photoshop stored; ${T.lost} will be lost.`, yes: what, no: 'Keep it as it is', focus: 'yes' });
let smartBusy = false;
async function smartOnce(f) { if (smartBusy || PSD_JOB) { toast('A file is being opened already'); return null; } smartBusy = true; try { return await f(); } catch (err) { smartSays(err); return null; } finally { smartBusy = false; } }
const smartFind = async l => smartTarget(l) || await smartPsdTarget(l);
// Replace contents: with a picture or a Photoshop file
const smartIn = Object.assign(document.createElement('input'), { type: 'file', hidden: true, id: 'smartIn', accept: 'image/*,.svg,.heic,.heif,.dng,.tif,.tiff,.psd,.psb' });
document.body.append(smartIn);
let smartFor = null;
smartIn.addEventListener('change', () => { const f = smartIn.files[0], l = smartFor && layerById(smartFor); smartIn.value = ''; if (f && l) smartReplace(l, f); });
function smartPick(l) { smartFor = l.id; smartIn.click(); }
function smartReplace(l, file) {
  return smartOnce(async () => {
    const T = await smartFind(l);
    if (!T) return null;
    if (!await smartLoss(T, 'Replace contents')) return null;
    const rec = isPsdFile(file) ? await smartFromPsd(file) : await smartFromPicture(file);
    if (!font.design.layers.some(T.has)) return null;      // (undone or another project meanwhile)
    const n = smartGive(T, rec);
    const off = Math.abs(rec.w / rec.h - T.from.w / T.from.h) > 0.01 * T.from.w / T.from.h;
    toast((n > 1 ? `${n} copies show the new contents` : 'Contents replaced') + (off ? ': they have another shape, kept at the same scale' : ''), off ? 6000 : 3000);
    return rec;
  });
}
// Replace contents with the layers copied last (Ctrl C)
function smartReplaceClip(l) {
  const j = layersClip && clipOurs && !layerClip ? layersClip.json : layerClip && clipOurs ? JSON.stringify(layersOut([layerClip.layer ? (typeof layerClip.layer === 'string' ? JSON.parse(layerClip.layer) : layerClip.layer) : layerClip], [])) : null;
  if (!j) return toast('Copy layers first (Ctrl C)');
  return smartOnce(async () => {
    const T = await smartFind(l);
    if (!T || !await smartLoss(T, 'Replace contents')) return null;
    const o = JSON.parse(j), d = cleanDesign({ layers: o.layers.map(x => ({ ...x, group: x.group && o.groups.some(g => g.id === x.group) ? x.group : undefined })), groups: o.groups, boards: [], bg: 'transparent', light: font.design.light }), rec = smartRec('Contents', d);
    if (!rec) throw new Error('what was copied shows nothing');
    const n = smartGive(T, rec);
    toast(n > 1 ? `${n} copies show the new contents` : 'Contents replaced');
    return rec;
  });
}
// a design's layers as contents: the page is what they cover. null: nothing
function smartRec(name, d) {
  const b = smartWith(d, () => { const p = layersPicture(d.layers.filter(l => l.visible).map(l => l.id)); return p && [p.x, p.y, p.w, p.h]; });
  if (!b) return null;
  const px = v => Math.round(v * Z100) / Z100, x = Math.floor(b[0] * Z100 + 1e-6) / Z100, y = Math.floor(b[1] * Z100 + 1e-6) / Z100, w = Math.max(px(b[0] + b[2] - x), 1 / Z100), h = Math.max(px(b[1] + b[3] - y), 1 / Z100), bid = layerId('B');
  d.boards = [{ id: bid, name, x, y, w, h, locked: false }];
  for (const l of d.layers) { l.board = bid; l.pin = true; }
  return { name, w, h, design: JSON.parse(JSON.stringify(smartWith(d, () => designOut(d)))), at: [x, y] };
}

/* ---------------- making one ---------------- */
function smartMake(ls = selLayers()) {
  if (!designing()) return null;
  ls = font.design.layers.filter(l => ls.includes(l));
  if (!ls.length) return null;
  if (ls.some(l => l.locked)) { toast('Unlock the layers first'); return null; }
  const only = ls.length === 1 ? ls[0] : null;
  if (ls.every(l => l.adjust || !l.visible)) { toast('There is nothing to show in it: a smart object needs a layer that is seen'); return null; }
  commitText(); finishPen();
  const ids = new Set(ls.map(l => l.id)), gs = groupList().filter(g => { const k = groupLayers(g.id); return k.length && k.every(l => ids.has(l.id)); }), top = ls[ls.length - 1], chain = groupChain(top).filter(g => !gs.includes(g)), cur = currentGroup();
  // one layer alone: its blend, opacity, fill, clipping stay outside, as Photoshop keeps them
  const OUT = ['blend', 'clip', 'fill', 'fillPs'], d = cleanDesign({ layers: JSON.parse(JSON.stringify(ls.map(layerOut))).map(l => { if (!gs.some(g => g.id === l.group)) delete l.group; delete l.board; if (only) { l.opacity = 1; l.visible = true; for (const k of OUT) delete l[k]; } return l; }), groups: JSON.parse(JSON.stringify(gs)).map(g => { if (!gs.some(x => x.id === g.parent)) delete g.parent; return g; }), boards: [], bg: 'transparent', light: font.design.light });
  for (let i = 0; i < ls.length; i++) if (ls[i].group && gs.some(g => g.id === ls[i].group)) { const x = d.layers.find(y => y.id === ls[i].id); if (x) x.group = ls[i].group; }
  if (d.layers[0] && d.layers[0].clip) delete d.layers[0].clip;
  const rec = smartRec((cur && gs.includes(cur) ? cur.name : top.name || 'Contents').slice(0, 40), d);
  if (!rec) { toast('There is nothing to show in it'); return null; }
  const [x, y] = rec.at; delete rec.at;
  const v = smartPut(rec), l = { id: layerId('O'), kind: 'smart', name: rec.name, visible: true, locked: false, opacity: only ? only.opacity : 1, smart: { id: layerId('o'), v, w: rec.w, h: rec.h }, x, y, w: rec.w, h: rec.h };
  if (only) for (const k of OUT) if (only[k] !== undefined) l[k] = only[k];
  if (top.board) l.board = top.board;
  if (top.pin) l.pin = true;
  if (chain[0]) l.group = chain[0].id;
  checkpoint();
  const all = font.design.layers, at = all.indexOf(top);
  all.splice(at + 1, 0, l);
  for (const q of all) for (const k of ['plane', 'behind', 'occlude']) if (q[k] && ids.has(q[k].layer)) q[k] = { ...q[k], layer: l.id };
  font.design.layers = all.filter(q => !ids.has(q.id));
  font.design.groups = groupList().filter(g => !gs.includes(g));
  if (!font.design.layers.some(q => q.kind === 'ink' && !q.adjust)) { const n = newInkLayer('Layer 1'); font.design.layers.push(n); }
  if (!font.design.layers.some(q => q.id === font.design.active && q.kind === 'ink')) font.design.active = font.design.layers.filter(q => q.kind === 'ink').pop().id;
  grpSel = null; MS = new Set();
  groupsTogether();
  selectLayer(l.id); renderLayers(); draw(); scheduleSave();
  toast('A smart object now: double-click edits what is in it');
  return l;
}
// New smart object via copy: one with contents of its own from here on
async function smartVia(l) {
  const T = await smartFind(l);
  if (!T) return null;
  if (l.kind !== 'smart') { const ok = await smartOnce(async () => { if (!await smartLoss(T, 'Make it editable')) return null; const rec = await T.rec(); smartGive(T, rec, { w: rec.w, h: rec.h }); return true; }); if (!ok) return null; l = layerById(l.id); }
  duplicateLayer(l.id);
  const n = currentLayer();
  if (n.kind === 'smart' && n.id !== l.id) { n.smart = { ...n.smart, id: layerId('o') }; scheduleSave(); syncStatus(); toast('A copy with contents of its own'); return n; }
  return null;
}
// its layers back in the design, in a group
async function smartOpenUp(l) {
  if (l.kind !== 'smart' || l.locked) return null;
  const e = smartOf(l.smart.v);
  if (e.status !== 'ready') return toast('Its contents are not in this browser any more');
  const k = l.w / l.smart.w, bent = tfOn(l) || warpOf(l) || meshOf(l) || l.flipX || l.flipY || Math.abs(k / (l.h / l.smart.h) - 1) > 0.01, looks = l.fx || l.userMask || l.adj || l.shadow || l.outline;
  if ((bent || looks) && !await askDialog({ text: `Convert to layers? ${[bent && 'Its turn, stretch or distortion', looks && 'its styles and mask'].filter(Boolean).join(' and ').replace(/^./, c => c.toUpperCase())} cannot go with them.`, yes: 'Convert', no: 'Keep it', focus: 'no' })) return null;
  if (!font.design.layers.includes(l)) return null;
  const d = cleanDesign(JSON.parse(JSON.stringify(e.rec.design))), page = TGSmart.page(d) || [0, 0, e.rec.w, e.rec.h], s = Math.sqrt(k * (l.h / l.smart.h));
  const light = JSON.stringify(d.light || null) !== JSON.stringify(font.design.light || null) ? TGLayerFx.cleanLight(d.light || {}) : null;      // (lit by its own light: those angles stay)
  if (light) for (const q of d.layers) for (const list of ['element', 'layer', 'stack']) for (const t of (q.fx && q.fx[list]) || []) if (t && t.global) { t.global = false; t.angle = light.angle; if (t.altitude !== undefined && light.altitude !== undefined) t.altitude = light.altitude; }
  if (Math.abs(s - 1) > 1e-4) smartWith(d, () => scaleDesign(s));
  const real = d.layers.filter(q => q.kind !== 'ink' || q.adjust || !isEmpty(q)), o = layersOut(real, d.groups || []), names = real.map(q => [q.name, q.group]), dx = l.x + l.w / 2 - (page[0] + page[2] / 2) * s, dy = l.y + l.h / 2 - (page[1] + page[3] / 2) * s;
  if (!real.length) return toast('There is nothing in it');
  checkpoint();
  const g = { id: layerId('G'), name: l.name, visible: l.visible, opacity: l.opacity, open: true, ...(l.group ? { parent: l.group } : {}), ...(l.blend ? { blend: l.blend } : {}) }, at = font.design.layers.indexOf(l), was = new Set(font.design.layers.map(q => q.id)), gwas = new Map((d.groups || []).map(q => [q.id, q.name]));
  font.design.groups = [...groupList(), g];
  layersIn(o, at + 1, g.id, 0);
  const put = font.design.layers.filter(q => !was.has(q.id));
  put.forEach((q, i) => { q.name = names[i] ? names[i][0] : q.name; delete q.board; delete q.pin; if (l.board) q.board = l.board; if (isBox(q)) { q.x += dx; q.y += dy; } else if (!isEmpty(q)) shiftGlyph(q, dx, dy); else lmShift(q, dx, dy); });
  font.design.layers = font.design.layers.filter(q => q !== l);
  groupsTogether();
  selectGroup(g.id); renderLayers(); draw(); scheduleSave();
  toast(`${put.length} layers, in a group`);
  return g;
}
// its contents as a file: the one it came with, else its picture
async function smartExport(l) {
  const v = psdLive(l) && await psdLiveOf(l.psd.id), src = v && v.src;
  if (src) { const r = await mediaGet(src.key).catch(() => null); if (r && r.blob) return download(await r.blob.arrayBuffer(), src.name || 'contents', r.blob.type || 'application/octet-stream'); }
  if (l.kind !== 'smart') return toast('Its file is not in this browser any more');
  const e = smartOf(l.smart.v), p = e.status === 'ready' && smartPic(l.smart.v, Z100, true);
  if (!p) return toast('Its contents are not ready');
  const ls = smartDesign(e).layers.filter(q => q.visible && (q.kind !== 'ink' || !isEmpty(q))), one = ls.length === 1 && ls[0].kind === 'media' && MEDIA.get(ls[0].media.id);
  if (one && one.blob) return download(await one.blob.arrayBuffer(), ls[0].media.name, one.blob.type);
  p.cv.toBlob(async b => { if (b) download(await b.arrayBuffer(), fileWords(l.name, 'contents') + '.png', 'image/png'); }, 'image/png');
}
const smartCan = l => !!l && (l.kind === 'smart' || (psdLive(l) && l.psd.type === 'smart'));
function smartMenuItems(l = currentLayer()) {
  const s = smartCan(l), one = l && l.kind === 'smart', lock = !l || l.locked;
  const why = lock ? (l ? `“${l.name}” is locked` : 'Select a layer first') : 'Select a smart object first, or make one of this layer';      // (why a row is grey)
  return [
    { label: 'Convert to smart object', disabled: lock, why, run: () => smartMake() },
    { label: 'New smart object via copy', disabled: !s || lock, why, run: () => smartVia(l) }, 'sep',
    { label: 'Edit contents', kbd: 'Enter', disabled: !s || lock, why, run: () => smartEdit(l) },
    { label: 'Replace contents…', disabled: !s || lock, why, run: () => smartPick(l) },
    { label: 'Replace contents with what was copied', disabled: !s || lock || !(layersClip || layerClip), why: s && !lock ? 'Copy the layers to put in it first (Ctrl C)' : why, run: () => smartReplaceClip(l) },
    { label: 'Export contents…', disabled: !s, why, run: () => smartExport(l) }, 'sep',
    { label: 'Convert to layers', disabled: !one || lock, why, run: () => smartOpenUp(l) },
  ];
}
{
  const items0 = layerMenuItems;
  layerMenuItems = function () {
    const out = items0.apply(this, arguments), i = out.findIndex(it => it && /^Group layers/.test(it.label || ''));
    if (!out.length) return out;
    out.splice(i < 0 ? out.length : i, 0, { label: 'Smart object', more: true, run: Object.assign(() => { const x = cmdAt[0], y = cmdAt[1]; setTimeout(() => openPop(smartMenuItems(), x, y, false, 'layerSub'), 0); }, { items: smartMenuItems() }) }, 'sep');      // (items: it opens under the pointer, as the rows round it; this and Rasterize alone waited for a click)
    return out;
  };
}

/* ---------------- editing contents ---------------- */
// The outer designs waiting, outermost first: { design, hist, fut, view, sel, T, v0: a version for the autosave, rec0, text0, from }
const SMARTS = [];
function smartClear() {
  commitText(); finishPen();
  rtOthersOff();
  if (RT) rtEnd();
  PSM = PCR = PST = null; MT = null;
  if (F3D) f3dLeave();
  if (LM) lmEnd();
  designSel = null; boardSel = null; MS = new Set(); grpSel = null; sel = null; drag = null;
}
function smartSync() {
  fxRev++; maskVer++;
  Locks.lockAll(font); Locks.preload(font);
  setTool('move'); syncUndo(); syncBoardBar(); syncOptBar(); renderLayers(); syncStatus(); smartBar(); draw();
}
function smartEdit(l) {
  if (!designing() || !smartCan(l)) return Promise.resolve(false);
  if (l.locked) { toast('This layer is locked'); return Promise.resolve(false); }
  if (smartHold || PSD_JOB) { toast('Wait until what is coming in is there'); return Promise.resolve(false); }
  if (smartSaving) { toast('Wait until the project is saved'); return Promise.resolve(false); }
  if (SMARTS.length >= SMART_DEEP) { toast('Smart objects can be nested eight deep'); return Promise.resolve(false); }
  if (psdBusy()) { toast('Finish what you are doing first'); return Promise.resolve(false); }
  return smartOnce(async () => {
    const T = await smartFind(l), opens = projectOpens;
    if (!T || !await smartLoss(T, 'Edit contents')) return false;
    const rec = await T.rec();
    if (opens !== projectOpens || psdBusy() || smartHold || smartSaving) { if (psdBusy()) toast('Finish what you are doing first'); return false; }
    if (!font.design.layers.some(T.has)) return false;
    const d = cleanDesign(JSON.parse(JSON.stringify(rec.design)));
    if (!TGSmart.page(d)) d.boards = [{ id: layerId('B'), name: rec.name, x: 0, y: 0, w: rec.w, h: rec.h, locked: false }];
    smartClear();
    SMARTS.push({ design: font.design, hist: hist.slice(), fut: fut.slice(), view: { x: view.x, y: view.y, z: view.z, user: view.user }, sel: l.id, T, name: rec.name || T.name, v0: layerId('v'), from: { w: rec.w, h: rec.h }, text0: '' });
    font.design = d;
    hist.length = 0; fut.length = 0;
    SMARTS[SMARTS.length - 1].text0 = smartText();
    const top = d.layers.slice().reverse().find(q => isBox(q) && q.visible && !q.locked);
    if (top) selectLayer(top.id);
    smartSync();
    $('#toast').hidden = true;      // (what was said about the layer outside: 'double-click edits what is in it')
    fitView(); draw(); scheduleSave();
    return true;
  });
}
// (what is shown: which layer is current, a selection, a folded group or a guide is no edit)
const smartText = () => { const d = designOut(font.design); return JSON.stringify([d.layers, (d.groups || []).map(g => ({ ...g, open: undefined })), d.boards || [], d.light || null]); };
// the contents as they stand, as a version's record
function smartNow(s) {
  const p = TGSmart.page(font.design), d = JSON.parse(JSON.stringify(designOut(font.design)));
  delete d.pxsel;
  if (!p) { const r = smartRec(s.name, cleanDesign(JSON.parse(JSON.stringify(d)))); if (r) { delete r.at; return { ...r, name: s.name }; } d.boards = [{ id: layerId('B'), name: s.name, x: 0, y: 0, w: s.from.w, h: s.from.h }]; return { name: s.name, ...s.from, design: d }; }      // (its artboard deleted: what there is)
  return { name: s.name, w: p[2], h: p[3], design: d };
}
// out again. keep: the contents as they stand become a new version and every copy shows it (one undo step outside)
function smartDone(keep = true) {
  const s = SMARTS[SMARTS.length - 1];
  if (!s) return false;
  if (fxWin) closeFx(true);
  smartClear();
  const rec = keep && smartText() !== s.text0 ? smartNow(s) : null;
  SMARTS.pop();
  font.design = s.design;
  hist.length = 0; hist.push(...s.hist); fut.length = 0; fut.push(...s.fut);
  Object.assign(view, s.view); syncZoom();
  let n = 0;
  if (rec && font.design.layers.some(s.T.has)) n = smartGive(s.T, rec, s.from);
  if (layerById(s.sel)) selectLayer(s.sel);
  smartSync(); mediaPlaySync(); scheduleSave();      // (a video stopped in the contents plays on when that is cancelled)
  if (n) toast(n > 1 ? `${n} copies follow` : 'Contents updated');
  return true;
}
function smartDoneAll() { while (SMARTS.length) smartDone(true); }
// what is coming in or being written: pictures being read (they land in the design that is open), a project being saved
let smartHold = 0, smartSaving = 0;
// what is in hand finished first (rubbed or stamped work is kept, as when another tool is taken), then out. -> whether it is out
async function smartFinish() {
  if (!SMARTS.length) return false;
  if (smartHold || PSD_JOB) { toast('Wait until what is coming in is there'); return false; }
  if (RT) { const st = RT; rubLeave(st); for (let i = 0; RT === st && i < 400; i++) await new Promise(r => setTimeout(r, 25)); if (RT === st) return false; }
  if (psdBusy() && !fxWin) { toast('Finish what you are doing first'); return false; }
  return smartDone(true);
}
async function smartCancel() {
  const s = SMARTS[SMARTS.length - 1];
  if (!s) return;
  if (smartText() !== s.text0 && !await askDialog({ text: `Leave “${s.name}” without its changes?`, yes: 'Leave', no: 'Stay', focus: 'no' })) return;
  if (SMARTS[SMARTS.length - 1] === s) smartDone(false);
}
// the whole project while one is open: the outermost design, with the contents as they stand at every level. temp: for the
// autosave, the same working version each time
projectText = function (embed, temp) {
  if (!SMARTS.length) return serialize(embed);
  const now = font.design;
  try {
    for (let i = SMARTS.length - 1; i >= 0; i--) {
      const s = SMARTS[i];
      if (smartText() === s.text0) { font.design = s.design; continue; }
      // (written once per state: the autosave's working version, or one of its own for a snapshot or a file)
      const text = smartText() + (temp ? '' : 'f'), kept = s[temp ? 'auto' : 'file'], rec = kept && kept.text === text ? kept.rec : smartNow(s), v = kept && kept.text === text ? kept.v : smartPut(rec, temp ? s.v0 : layerId('v'));
      s[temp ? 'auto' : 'file'] = { text, rec, v };
      font.design = { ...s.design, layers: s.design.layers.some(s.T.has) ? smartApply(s.design.layers, s.T, v, { w: rec.w, h: rec.h }, s.from) : s.design.layers };
    }
    return serialize(embed);
  } finally { font.design = now; }
};
/* ----- the bar ----- */
const smartBarEl = document.createElement('div');
smartBarEl.className = 'iso-bar smart-bar'; smartBarEl.hidden = true; smartBarEl.setAttribute('role', 'navigation'); smartBarEl.setAttribute('aria-label', 'Editing a smart object');
document.body.append(smartBarEl);
function smartBar() {
  if (!SMARTS.length || !designing()) { smartBarEl.hidden = true; smartBarEl.dataset.k = ''; return; }
  const r = cv.getBoundingClientRect(), ins = insets(), rule = 20;
  smartBarEl.style.left = Math.round(r.left + (ins.l + rule + r.width - ins.r) / 2) + 'px'; smartBarEl.style.top = Math.round(r.top + ins.t + rule + 8) + 'px';
  const key = SMARTS.map(s => s.v0).join();
  if (smartBarEl.dataset.k === key && !smartBarEl.hidden) return;
  smartBarEl.dataset.k = key; smartBarEl.hidden = false;
  const span = (t, cls) => mk('span', { textContent: t, className: cls || '' }), bt = (t, title, run, cls) => mk('button', { type: 'button', textContent: t, title, className: cls || '', onclick: run });
  smartBarEl.replaceChildren(span((font.name || '').trim() || 'Untitled', 'sm-out'), ...SMARTS.flatMap((s, i) => [span('›', 'sm-sep'), span(s.name, i === SMARTS.length - 1 ? 'sm-now' : 'sm-out')]), bt('Cancel', 'Leave without the changes', smartCancel), bt('Done', 'Every copy shows it (Ctrl S)', smartFinish, 'on'));
}
{
  const overlay0 = drawDesignOverlay;
  drawDesignOverlay = function () { const r = overlay0.apply(this, arguments); if (SMARTS.length || !smartBarEl.hidden) smartBar(); return r; };
  const mode0 = setMode;
  setMode = function (mode) {
    if (SMARTS.length && mode !== 'design' && mode !== font.mode) { if (RT) { smartFinish().then(ok => { if (ok) setMode(mode); }); return; } smartDoneAll(); }
    return mode0.apply(this, arguments);
  };
  const file0 = projectFile;
  projectFile = async function () {
    while (SMARTS.length) { for (let i = 0; smartHold && i < 400; i++) await new Promise(r => setTimeout(r, 25)); if (RT) { if (!await smartFinish()) break; } else smartDone(true); }
    smartSaving++;
    try { return await file0.apply(this, arguments); } finally { smartSaving--; }
  };
  // pictures on their way: they go in when they are read, where they were dropped
  const held = f => async function () { smartHold++; try { return await f.apply(this, arguments); } finally { setTimeout(() => { smartHold--; }, 0); } };
  addMediaFiles = held(addMediaFiles); pictureLayer = held(pictureLayer);
}
window.addEventListener('keydown', e => {
  const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"], dialog');
  if (SMARTS.length && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's' && !document.querySelector('dialog[open]')) { e.preventDefault(); e.stopImmediatePropagation(); smartFinish(); return; }
  if (typing || F3D || (e.target.closest && kbdNav(e)) || e.key !== 'Enter' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || !designing() || psdBusy() || LM) return;
  const l = selMedia();
  if (l && l.kind === 'smart' && !tfActive(l) && tool === 'move' && !document.querySelector('#pop:not([hidden])')) { e.preventDefault(); smartEdit(l); }
}, true);
// a double-click on one (app-finish.js). true: taken
function smartDouble(p) {
  // (between what is drawn in it too, its letters say, over whatever is below: as a text is)
  const top = pickStack(p)[0], ls = font.design.layers, l = ls.slice(top ? ls.indexOf(top) : 0).reverse().find(x => x === top || (x.kind === 'smart' && x.visible && inOutline(x, p.x, p.y)));
  if (!l || !smartCan(l) || l.locked) return false;
  smartEdit(l);
  return true;
}

/* ---------------- project files ---------------- */
// the versions a design uses, and theirs: v -> entry
function smartAll(d, out = new Map()) {
  for (const v of TGSmart.refs(d)) if (!out.has(v)) { const e = SMART.get(v); if (e && e.status === 'ready') { out.set(v, e); smartAll(smartDesign(e), out); } else out.set(v, null); }
  return out;
}
async function smartReadAll(d, done = new Set()) {
  for (const v of TGSmart.refs(d)) {
    if (done.has(v)) continue;
    done.add(v);
    const e = smartOf(v);
    for (let i = 0; e.status === 'loading' && i < 400; i++) await new Promise(r => setTimeout(r, 25));
    if (e.status === 'ready') await smartReadAll(smartDesign(e), done);
  }
}
document.addEventListener('DOMContentLoaded', () => {
  const prep0 = mediaPrepareEmbed, emb0 = mediaEmbed, ids0 = mediaIds;
  mediaPrepareEmbed = async function (design = font.design) {
    await prep0.call(this, design);
    await smartReadAll(design);
    for (const e of smartAll(design).values()) if (e) await prep0.call(this, smartDesign(e));
  };
  mediaIds = function (design = font.design) { const out = new Set(ids0(design)); for (const e of smartAll(design).values()) if (e) for (const id of ids0(smartDesign(e))) out.add(id); return [...out]; };
  mediaEmbed = function (design) {
    const all = [...smartAll(design)].filter(x => x[1]);
    if (!all.length) return emb0.call(this, design);
    const parts = [emb0.call(this, design), ...all.map(([, e]) => smartWith(smartDesign(e), () => emb0.call(this, smartDesign(e))))], o = {}, smart = {};
    for (const p of parts) for (const k in p || {}) { const had = o[k]; o[k] = had ? { ...had, ...p[k] } : p[k]; for (const m of ['sel', 'live']) if (had && had[m] && p[k][m]) o[k][m] = { ...had[m], ...p[k][m] }; }
    for (const [v, e] of all) smart[v] = JSON.parse(e.json);
    o['smart-store'] = { url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', name: 'smart objects', smart };
    return o;
  };
});
// after an open: what a project carries (asked by mediaImport)
async function smartImport(map) {
  const recs = {}, to = new Map();
  for (const v in map) { const rec = /^[\w-]{1,40}$/.test(v) && TGSmart.cleanRec(map[v]); if (rec) recs[v] = rec; }
  // one that is here already under that name with other contents (a file made by hand): the file's gets a name of its own
  for (const v in recs) { const had = await mediaGet('smart:' + v).catch(() => null); if (had && typeof had.json === 'string' && had.json !== JSON.stringify(recs[v])) to.set(v, layerId('v')); else if (had) recs[v].had = true; }
  const name = l => { if (l && l.kind === 'smart' && l.smart && to.has(l.smart.v)) l.smart = { ...l.smart, v: to.get(l.smart.v) }; };
  if (to.size) { for (const v in recs) for (const l of Array.isArray(recs[v].design.layers) ? recs[v].design.layers : []) name(l); for (const l of font.design.layers) name(l); }
  for (const v in recs) {
    const { had, ...rec } = recs[v], id = to.get(v) || v;
    if (!had) await mediaPut('smart:' + id, { json: JSON.stringify(rec), from: 'smart', t: Date.now() }).catch(() => {});
    const e = SMART.get(id);
    if (!e || e.status !== 'ready') { const n = { pics: new Map(), status: 'loading' }; SMART.set(id, n); smartSet(n, JSON.stringify(rec), id); }
  }
  draw(); layersSoon();
}
