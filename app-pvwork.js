/* Typegen app: picture jobs off the page. The Switcher previews and the hold-B brush pictures are small drawings made
   with the real engine; some take a second (Ribcage, Marble). Here their engine work runs in a worker, so the page
   never stops for it. Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).

   How a job goes (pvOffload): the job's own function is the one that has always drawn the picture (sigilPreviewD,
   brushThumb, a card's preview). It is run three times, and only the engine call inside it changes (engineDraw's tap,
   pvTap in app-pointer.js):
     1. asked: the engine call is caught and what it was about to draw is taken as the job (strokes, brushes, options),
        nothing is drawn and nothing is kept;
     2. the worker draws it - with its own copies of the engines, built from the same source text, each stroke routed to
        its engine by the same lock code (locks.js) - and sends the outlines back;
     3. answered: the function runs again and the engine call hands it the worker's outlines, so it paints and stores
        the picture itself, under its own key, exactly as when it draws on the page.
   If the page has moved on meanwhile (another growth, guides, brush graph, lock), step 3 is skipped and nothing is kept.
   What the worker is given, so that it cannot differ from the page: the engine and helper source text (live, frozen and
   forks), their seed data, the lock entries of the job's strokes, the processor nodes on its brushes. Seeds it dealt are
   noted on the page's engines afterwards (the Seed library's count of what was dealt stays whole). A worker is made from a Blob of text the page
   already holds, because a page opened from file:// may not start one from a file.
   Stays on the page, as before: the wing / ironwork / circuit pictures and the plain nibs (all quick), any job whose engine is not loaded yet, and everything when there is no worker or it fails.
   Switches (no UI): localStorage['typegen.pv.worker'] = 'off', or ?pvwork=off | on in the address; off under ?regress. */
'use strict';

/* ---------------- the worker's side (this function's text is the worker) ---------------- */
function pvWorkerBody() {
  self.window = self;
  self.fetch = null;                                          // (the worker's Locks must never reach the disk mirror)
  self.document = { createElement: t => { if (t !== 'canvas') throw new Error('no ' + t + ' in the worker'); return new OffscreenCanvas(1, 1); } };
  const ev = (0, eval), wfont = { locks: Object.create(null) };
  let UI = null, toDw = null, brainOf = null, liveBrain = null;
  function init(m) {
    for (const k in m.data) self[k] = m.data[k];
    self.TGHelpers = ev('(' + m.helpers + ')');
    self.TGBrush = ev('(' + m.brush + ')');
    if (m.ribgpu) { try { ev('(' + m.ribgpu + ')()'); self.TGRibGpu.setMode(m.ribMode); self.TGRibGpu.warm(); } catch (e) { self.TGRibGpu = undefined; } }
    if (m.fast) { try { self.TGEngineFast = ev('(' + m.fast + ')')(); } catch (e) { self.TGEngineFast = undefined; } }
    if (m.geonodes) { try { self.TGGeoNodes = ev('(' + m.geonodes + ')')(); } catch (e) { self.TGGeoNodes = undefined; } }
    if (m.wild) { try { self.TGWild = ev('(' + m.wild + ')')(); } catch (e) { self.TGWild = undefined; } }
    if (m.tatreez) { try { self.TGTatreez = ev('(' + m.tatreez + ')')(); } catch (e) { self.TGTatreez = undefined; } }
    if (m.art) { try { self.TGArtBrush = ev('(' + m.art + ')')(); } catch (e) { self.TGArtBrush = undefined; } }
    if (m.ribwork) { try { self.TGRibwork = ev('(' + m.ribwork + ')')(); } catch (e) { self.TGRibwork = undefined; } }
    self.TGLocks = ev('(' + m.locks + ')');
    self.Locks = self.TGLocks();
    self.Locks.setDisk(null);
    self.Locks.attach(() => wfont, { ribDefault: m.ribDefault });
    self.BR = self.Locks.live();
    UI = { ironParams: ev('(' + m.ironParams + ')'), circuitParams: ev('(' + m.circuitParams + ')') };
    ev('var C_TEXT = Symbol("text"), f3 = ' + m.f3 + ';\n' + m.toD);      // (C_TEXT: where toD keeps an outline's text, app.js)
    toDw = self.toD;
    // the Snap brain: made from the trained data as the page makes its own (brainFrom, app-pointer.js), per data snapshot
    ev('var frozenBrains = new WeakMap(); ' + m.brainFrom);
    brainOf = self.brainFrom;
    liveBrain = brainOf({ SNAP_BRAIN_TRAINED: self.SNAP_BRAIN_TRAINED || undefined });
  }
  function job(m) {
    const L = self.Locks, BRw = self.BR;
    for (const s of m.sources) L.hold(s.engine, s.e, s.dataId, s.json);
    wfont.locks = Object.assign(Object.create(null), m.locks);
    BRw.clearProcessors();
    for (const id in m.proc) BRw.setProcessor(id, m.proc[id]);
    const input = Object.assign({}, m.input, { brain: m.brain ? liveBrain : null, ui: UI, plain: () => { throw new Error('a plain stroke'); } });
    input.strokes.forEach((st, i) => { if (L.keyOf(st, input.brushes) !== m.keys[i]) throw new Error('lock key differs'); });
    const used = [BRw];
    for (const k in m.locks) { const e = L.engineFor(m.locks[k].engine, m.locks[k].data); if (!e) throw new Error('engine not built: ' + m.locks[k].engine); if (!used.includes(e)) used.push(e); }
    L.warnings.clear();
    for (const e of used) if (e.seedUse) e.seedUse(true);
    const res = L.draw(input, { brain: brainOf });
    if (L.warnings.size) throw new Error('drawn live in the worker: ' + [...L.warnings].join(', '));
    // seeds dealt, by the engine that dealt them (null: the live one)
    const dealt = [];
    used.forEach((e, i) => { if (!e.seedUse) return; const u = e.seedUse(true); if (Object.keys(u).length) { const l = i ? Object.values(m.locks).find(x => L.engineFor(x.engine, x.data) === e) : null; dealt.push([l ? l.engine : null, l ? l.data : null, u]); } });
    // text: the outlines as the path text the page would make of them (only when nothing is cut out of them)
    if (m.text && !res.cuts.length) return { d: toDw(res.pieces.flatMap(q => q.contours)), dealt };
    return { res: Object.assign({}, res), dealt };
  }
  self.onmessage = e => {
    const m = e.data;
    try {
      if (m.t === 'init') { init(m); self.postMessage({ t: 'ready' }); }
      else if (m.t === 'job') self.postMessage(Object.assign({ t: 'done', id: m.id }, job(m)));
      else if (m.t === 'info') self.postMessage({ t: 'info', id: m.id, rib: self.TGRibGpu ? self.TGRibGpu.info() : null, builds: self.Locks.builds() });
    } catch (err) { self.postMessage({ t: m.t === 'init' ? 'initfail' : 'fail', id: m.id, err: String(err && err.message || err) }); }
  };
}

/* ---------------- the page's side ---------------- */
const PVW_TAP = { tapped: true };                             // thrown by the tap to stop a job's function where it draws
let pvwState = (() => {                                       // 'new' | 'on' | 'dead' | 'off'
  try {
    const q = /[?&]pvwork=(on|off)\b/.exec(location.search || '');
    if (q) return q[1] === 'off' ? 'off' : 'new';
    let ls = null;
    try { ls = localStorage.getItem('typegen.pv.worker'); } catch (e) { /* no storage */ }
    if (ls === 'off') return 'off';
    if (/regress/.test(location.search || '')) return 'off';
  } catch (e) { /* as new */ }
  return typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && typeof Blob === 'function' ? 'new' : 'off';
})();
let pvwWorker = null, pvwSeq = 0, pvwScratchCvs = null;
const pvwWait = new Map(), pvwFlying = new Map(), pvwSentE = new Set(), pvwSentD = new Set();
const pvwStats = { worker: 0, page: 0, stale: 0, failed: 0, why: '', jobs: [] };      // (jobs: the last few the worker drew, for the checks)
const pvwScratch = like => { const c = pvwScratchCvs || (pvwScratchCvs = document.createElement('canvas')); if (like && (c.width !== like.width || c.height !== like.height)) { c.width = like.width; c.height = like.height; } return c; };

function pvwDead(why) {
  pvwState = 'dead'; pvwStats.why = why;
  try { if (pvwWorker) pvwWorker.terminate(); } catch (e) { /* gone */ }
  pvwWorker = null;
  for (const w of pvwWait.values()) w.no(new Error(why));
  pvwWait.clear();
  try { console.warn('pictures: the worker is off for this session (' + why + '); they are drawn on the page'); } catch (e) { /* no console */ }
}
function pvwStart() {
  if (pvwState !== 'new') return;
  try {
    const url = URL.createObjectURL(new Blob(['(' + pvWorkerBody.toString() + ')();'], { type: 'text/javascript' }));
    pvwWorker = new Worker(url);
    pvwWorker.onmessage = e => {
      const m = e.data;
      if (m.t === 'initfail') { pvwDead('could not start: ' + m.err); return; }
      const w = pvwWait.get(m.id);
      if (!w) return;
      pvwWait.delete(m.id);
      if (m.t === 'fail') w.no(new Error(m.err)); else w.ok(m);
    };
    pvwWorker.onerror = e => { try { e.preventDefault(); } catch (x) { /* fine */ } pvwDead('worker error: ' + (e && e.message || '')); };
    const data = {};
    for (const k of Locks.DATA_KEYS) data[k] = window[k] === undefined ? null : window[k];
    const rib = window.TGRibGpu && typeof window.TGRibGpu.make === 'function' ? window.TGRibGpu : null;
    pvwWorker.postMessage({ t: 'init', data, helpers: window.TGHelpers.toString(), brush: window.TGBrush.toString(), locks: window.TGLocks.toString(),
      fast: typeof TGEngineFastFactory === 'function' ? TGEngineFastFactory.toString() : '',
      geonodes: typeof TGGeoNodesFactory === 'function' ? TGGeoNodesFactory.toString() : '',
      wild: typeof TGWildFactory === 'function' ? TGWildFactory.toString() : '',
      tatreez: typeof TGTatreezFactory === 'function' ? TGTatreezFactory.toString() : '',
      art: typeof TGArtBrushFactory === 'function' ? TGArtBrushFactory.toString() : '',
      ribwork: typeof TGRibworkFactory === 'function' ? TGRibworkFactory.toString() : '',
      ribgpu: rib ? rib.make.toString() : '', ribMode: rib ? rib.mode() : 'off', ribDefault: RIB_KEY_DEFAULT,
      ironParams: ironParams.toString(), circuitParams: circuitParams.toString(), f3: f3.toString(), toD: toD.toString(), brainFrom: brainFrom.toString() });
    pvwState = 'on';
  } catch (e) { pvwDead('could not start: ' + (e && e.message || e)); }
}
const pvwAsk = msg => new Promise((ok, no) => { const id = ++pvwSeq; pvwWait.set(id, { ok, no }); try { pvwWorker.postMessage(Object.assign(msg, { id })); } catch (e) { pvwWait.delete(id); no(e); } });

// What an engine call would draw, as a job for the worker; null when it has to be drawn on the page.
function pvwJob(input, text) {
  if (!input || input.drag || !Array.isArray(input.strokes) || !input.strokes.length) return null;
  if (input.brain && input.brain !== snapBrain) return null;      // (the Snap brain is the trained data, which the worker has; any other is not known there)
  if (input.mine && input.mine.some(v => v !== true)) return null;
  const brushes = input.brushes || [], locks = {}, keys = [], proc = {}, own = {};
  for (const st of input.strokes) {
    const b = typeof st.brush === 'string' ? brushes.find(x => x && x.id === st.brush) : null;
    if (!b || BR.wingNode(b)) return null;
    const k = Locks.keyOf(st, brushes), l = k && font.locks && Object.prototype.hasOwnProperty.call(font.locks, k) ? font.locks[k] : null;
    keys.push(k);
    if (l) { if (!Locks.source(l.engine, l.data)) return null; locks[k] = { engine: l.engine, data: l.data }; }
  }
  for (const b of brushes) if (b && typeof b.id === 'string') { const p = BR.processorOf(b.id); if (p.length) proc[b.id] = p; }
  for (const k in input) if (k !== 'ui' && k !== 'plain' && k !== 'brain') own[k] = input[k];
  let sig;
  try { sig = JSON.stringify([own, locks, proc, keys, !!text, !!input.brain]); } catch (e) { return null; }
  return { sig, input: own, locks, proc, keys, text: !!text, brain: !!input.brain };
}
function pvwRun(job) {
  let p = pvwFlying.get(job.sig);
  if (p) return p;
  pvwStart();
  if (pvwState !== 'on') return Promise.reject(new Error('no worker'));
  const sources = [];
  for (const k in job.locks) {
    const l = job.locks[k], needE = !pvwSentE.has(l.engine), needD = !pvwSentD.has(l.data);
    if (!needE && !needD) continue;
    const s = Locks.source(l.engine, l.data);
    sources.push({ engine: l.engine, e: needE ? { src: s.src, helpersSrc: s.helpersSrc } : null, dataId: l.data, json: needD ? s.data : null });
    pvwSentE.add(l.engine); pvwSentD.add(l.data);
  }
  p = pvwAsk({ t: 'job', input: job.input, locks: job.locks, proc: job.proc, keys: job.keys, text: job.text, brain: job.brain, sources });
  pvwFlying.set(job.sig, p);
  const done = () => { if (pvwFlying.get(job.sig) === p) pvwFlying.delete(job.sig); };
  p.then(done, done);
  return p;
}
// The worker's answer as the engine call's own result. Text: one stand-in outline whose path text is the worker's.
function pvwResult(m, job) {
  for (const [eid, did, use] of m.dealt || []) {
    const e = eid ? Locks.engineFor(eid, did) : BR;
    if (e && e.noteDealt) for (const name in use) for (const i of use[name]) e.noteDealt(name, i);
  }
  if (typeof m.d === 'string') return { pieces: m.d ? [{ order: 0, contours: [[[m.d.slice(0, -1)]]] }] : [], cuts: [], drilled: false };
  // the engine that cuts (stackInk): its own when one engine drew the picture, the live one when several did (as Locks.draw)
  const ids = new Set(job.keys.map(k => (job.locks[k] ? job.locks[k].engine + '|' + job.locks[k].data : '')));
  let carve = BR.carveInk;
  if (ids.size === 1 && [...ids][0]) { const l = job.locks[job.keys[0]], e = Locks.engineFor(l.engine, l.data); if (e && typeof e.carveInk === 'function') carve = e.carveInk; }
  return Object.defineProperty(Object.assign({}, m.res), 'carveInk', { value: carve, enumerable: false });
}
// fn(real): a picture job that draws through the engine once. real = false: it may not touch anything on screen (it
// is given a scratch canvas by its caller). opt.text: the job only ever turns its outlines into path text (toD).
// Resolves { ms, drawn }: the time the page itself spent, and whether the picture was made.
async function pvOffload(fn, opt) {
  const text = !!(opt && opt.text);
  let ms = 0;
  const timed = f => { const t0 = performance.now(); try { return f(); } finally { ms += performance.now() - t0; } };
  const onPage = () => { pvwStats.page++; timed(() => fn(true)); return { ms, drawn: true }; };
  if (pvwState === 'off' || pvwState === 'dead') return onPage();
  for (let i = 0; i < 60 && Locks.pending && Locks.pending(); i++) await new Promise(r => setTimeout(r, 100));      // (engines still loading: wait, as a picture drawn now would not be kept)
  // what it would draw (nothing drawn, nothing remembered: a failed drawing leaves an empty one in the cards' memories)
  const ask = () => {
    const s0 = new Set(sigilSamples.keys()), r0 = new Set(ribSamples.keys());
    let cap = null, called = false;
    pvTap = input => { called = true; cap = input; throw PVW_TAP; };
    try { fn(false); } catch (e) { /* stopped at the engine call */ } finally { pvTap = null; }
    if (called) { for (const k of [...sigilSamples.keys()]) if (!s0.has(k)) sigilSamples.delete(k); for (const k of [...ribSamples.keys()]) if (!r0.has(k)) ribSamples.delete(k); }
    return called ? pvwJob(cap, text) : undefined;
  };
  const job = timed(ask);
  if (job === undefined) { timed(() => fn(true)); return { ms, drawn: true }; }      // it had the picture already
  if (!job) return onPage();
  let m;
  try { m = await pvwRun(job); } catch (e) { pvwStats.failed++; if (!pvwStats.why) pvwStats.why = String(e && e.message || e); return onPage(); }
  // the page may have moved on while the worker drew: only an answer to what would be drawn now is used
  const now = timed(ask);
  if (!now || now.sig !== job.sig) { pvwStats.stale++; return { ms, drawn: false }; }
  // (any other engine call the function makes - a picture drawn in several goes - is drawn here, as it always was)
  pvTap = input => { const j = pvwJob(input, text); return j && j.sig === job.sig ? pvwResult(m, job) : Locks.draw(input, { brain: brainFrom }); };
  try { timed(() => fn(true)); } finally { pvTap = null; }
  pvwStats.worker++;
  { const s = job.input.strokes[0]; pvwStats.jobs.push(s.brush + (s.sty ? '|' + s.sty : '') + (s.pc ? '|pc' : '')); if (pvwStats.jobs.length > 40) pvwStats.jobs.shift(); }
  return { ms, drawn: true };
}
// for the checks: what the worker did
const pvwInfo = () => Object.assign({ state: pvwState }, pvwStats);
const pvwWorkerInfo = () => (pvwState === 'on' ? pvwAsk({ t: 'info' }) : Promise.resolve(null));
