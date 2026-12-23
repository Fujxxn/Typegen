/* Typegen app: a file being written (PNG, JPEG, WebP, SVG, PDF, Copy picture / Copy as SVG, Print).
   A file's materials are shaded at its own size (matAt, app-design.js): seconds a layer. They are shaded in workers built from
   TGMaterialFactory's source while the page goes on; a card at the foot of the canvas says how far it is, and Esc or a click on it
   stops it. One file at a time. The pixels are those of shading on the page: the same code on the same numbers.
   How: an exporter is a generator run by expRun. What it draws it yields as a function that can be run again (() => canvas): run
   once, it notes the materials it lacked (matShade); those are shaded, and it is run again until none is missing. It may also yield
   a promise. Nothing to wait for: all of it runs at once, in the same turn, as it always did.
   The file is the design as it was when the export was asked for: the first time the page is let go a copy is kept (expSnap), drawn
   from if the design has been changed since (the design itself otherwise).
   Shares one scope with the other app files (see app.js). Check: node _test/regress/ui.js export-later */
'use strict';

/* ---------------- a file being written ---------------- */
let EXP = null;                         // the one under way: { need, more, over, of, done, px, made, stk, snap, stop, … }
let expInside = false;                  // the next expRun is a part of the one under way (JPEG, Copy and Print are made from the PNG)
let expEnding = false;                  // its own download and message, not some other file's (app-essentials.js essGrab)
const EXP_STOP = new Error('Export cancelled');
let expLater = !/[?&]regress/.test(location.search);      // (tests draw on the page, in one turn, except the scene for this)
const EXP_SAY = 500, EXP_SLICE = 150;   // ms before the card shows; ms of drawing before the page gets a turn

async function expRun(make) {
  if (EXP && !expInside) return void toast('Still exporting the last file: wait for it, or press Esc to stop it');
  const inner = expInside && EXP, job = inner || { need: [], more: false, over: 0, of: 0, done: 0, px: new Map(), made: new Map(), stk: new Map(), snap: null, stop: false, later: expLater, t0: performance.now(), at: 0, draws: false, rasters: null };
  expInside = false;
  if (!inner) {
    EXP = job;
    job.draw = async paint => { const d = expTry(job, paint), v = d.wait ? await d.wait : d.v; if (job.stop) throw EXP_STOP; return v; };
    job.steps = async it => { let r = it.next(); while (!r.done) r = it.next(await job.draw(r.value)); return r.value; };
    job.stopped = new Promise((_, no) => { job.halt = () => { job.stop = true; no(EXP_STOP); }; });
    job.stopped.catch(() => {});
    job.timer = setTimeout(() => expCard(job), EXP_SAY);
  }
  try {
    const it = make(job);
    if (!it || typeof it.next !== 'function') return await Promise.race([it, job.stopped]);      // (an async function: it draws through job.draw)
    for (let r = it.next(); !r.done;) {
      let out, bad = null;
      try {
        if (typeof r.value === 'function') { const d = expTry(job, r.value); out = d.wait ? await d.wait : d.v; } else out = await expWait(job, r.value);
      } catch (err) { bad = err; }
      if (job.stop) throw EXP_STOP;
      if (bad) r = it.throw(bad); else { r = it.next(out); if (r.done) return r.value; }
    }
  } catch (err) {
    if (err !== EXP_STOP || inner) throw err;
    toast('Export cancelled');
  } finally {
    if (!inner) { clearTimeout(job.timer); EXP = null; expCard(null); if (job.stop) matPoolStop(); }
  }
}
// a promise: at once when it is already kept (the pictures are all there), else the page goes on meanwhile
async function expWait(job, p) {
  let v, bad, got = false;
  Promise.resolve(p).then(x => { v = x; got = true; }, e => { bad = e; got = true; });
  for (let i = 0; i < 6 && !got; i++) await null;
  if (!got) { expSnap(job); v = await Promise.race([p, job.stopped]); }
  if (bad) throw bad;
  return v;
}
// something drawn: { v } when it could be drawn whole at once, { wait } while the page gets turns
function expTry(job, paint) {
  if (!expLater) return { v: paint() };
  if (!job.at && !expHeavy() && performance.now() - job.t0 < EXP_SLICE) { const v = expDraw(job, paint); if (!job.need.length && !job.more) return { v }; }
  return { wait: expRounds(job, paint) };
}
async function expRounds(job, paint) {
  expSnap(job);
  if (!job.at && !job.need.length) expCard(job);      // (slow to draw: said before it starts)
  for (let n = 0; ; n++) {
    if (job.need.length) await expShade(job);
    await expBreath();
    if (job.stop) throw EXP_STOP;
    const v = expDraw(job, paint, n > 400);           // (never round and round: after so many, on the page)
    if (!job.need.length && !job.more) { job.rasters = null; return v; }
  }
}
// one go at it: from the design, or from the copy when the design is not what it was
function expDraw(job, paint, whole) {
  job.need = []; job.more = false; job.over = 0; job.t = performance.now(); job.draws = !whole; job.nth = 0; job.spent = 0;
  try { return expEdited(job) ? expOld(job, paint) : paint(); } finally { job.draws = false; }
}
// what is slow to draw at a file's size (its materials come through matShade)
const expHeavy = () => designing() && (font.design.layers.length > 300 || font.design.layers.some(l => l.visible && (matOn(l) || fxWants(l) || l.kind === 'frame3d' || l.kind === 'smart')));
// the page paints and takes input (a hidden window has no frames: the timer)
const expBreath = () => new Promise(r => { const t = setTimeout(r, 200); requestAnimationFrame(() => { setTimeout(() => { clearTimeout(t); r(); }, 0); }); });

/* ----- the design as it was when the export was asked for ----- */
const expClone = v => {
  if (Array.isArray(v)) return v.map(expClone);
  if (v instanceof Set) return new Set(v);
  if (!v || typeof v !== 'object' || (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)) return v;
  const o = {}; for (const k in v) o[k] = expClone(v[k]);
  return o;
};
function expSnap(job) {
  if (job.snap || !expLater) return;
  const live = font.design, d = expClone(live), keep = [];
  // (what is worked out per layer goes with it: a drawing's ink, grown parts, which come a moment after they are asked for)
  live.layers.forEach((l, i) => { for (const m of [() => designCache, () => growCache]) { const e = m().get(l); if (e) keep.push([m, d.layers[i], { ...e }]); } });
  const word = expClone(font.piece);
  font.piece.letters.forEach((l, i) => { const e = lcache.get(l); if (e) keep.push([() => lcache, word.letters[i], { ...e }]); });
  job.snap = { live, d, keep, word, grown: pieceGr, mode: font.mode, rev: fxRev, text: expText(live), old: false };
}
const expText = d => JSON.stringify([designOut(d), pieceOut()]);
function expEdited(job) {
  const s = job.snap;
  if (!s || s.old) return !!s;
  if (font.design !== s.live || font.mode !== s.mode || drag) return (s.old = true);
  if (fxRev === s.rev) return false;
  if (expText(s.live) !== s.text) return (s.old = true);
  s.rev = fxRev;
  return false;
}
function expOld(job, paint) {
  const s = job.snap, f = font, mode = f.mode, word = f.piece, grown = pieceGr;
  for (const [m, l, e] of s.keep) m().set(l, e);      // (undo and a changed brush drop every layer's ink)
  f.mode = s.mode; f.piece = s.word; pieceGr = s.grown;
  try { return smartWith(s.d, paint); } finally { f.mode = mode; f.piece = word; pieceGr = grown; groupBoardReset(); }
}
// an artboard or a layer of the design being drawn (the copy has its own)
const expBoard = b => boardById(b.id) || b;

/* ----- materials ----- */
// TGMaterial.shade for a file: its pixels, or null when they are yet to be shaded (the caller leaves it out; it is drawn again)
function matShade(alpha, w, h, ppu, m, extra) {
  if (!EXP || !EXP.draws) return TGMaterial.shade(alpha, w, h, ppu, m, extra);
  const key = [w, h, ppu, expHash(alpha), JSON.stringify(m), extra ? JSON.stringify({ ...extra, normals: extra.normals && expHash(extra.normals) }) : ''].join('|'), px = EXP.px.get(key);
  if (px) { EXP.px.delete(key); return px; }          // (kept by the caller as its picture)
  if (!EXP.need.some(q => q.key === key)) EXP.need.push({ key, alpha, w, h, ppu, m: expClone(m), extra });
  return null;
}
// no more now: what is noted keeps the workers busy, and getting each one ready takes a moment too
function matShadeFull() {
  if (!EXP || !EXP.draws || !EXP.need.length || performance.now() - EXP.t < EXP_SLICE) return false;
  EXP.over++;
  return (EXP.more = true);
}
function expHash(a) {
  let x = 2166136261, y = 5381;
  for (let i = 0; i < a.length; i++) { x = Math.imul(x ^ a[i], 16777619); y = (Math.imul(y, 33) + a[i]) | 0; }
  return (x >>> 0).toString(36) + (y >>> 0).toString(36);
}
let MAT_POOL = null;                    // idle and busy workers; null: none made yet, []: this browser makes none
function matPool() {
  if (MAT_POOL) return MAT_POOL;
  MAT_POOL = [];
  try {
    const src = `const M = (${TGMaterialFactory})();\nonmessage = e => { const j = e.data; let px = null; try { px = M.shade(j.alpha, j.w, j.h, j.ppu, j.m, j.extra); } catch (er) { /* on the page instead */ } const r = px && px.refract; postMessage({ px, refract: r || null }, px ? [px.buffer] : []); };`;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    for (let i = 0; i < clamp((navigator.hardwareConcurrency || 2) - 1, 1, 3); i++) MAT_POOL.push(new Worker(url));
  } catch (e) { MAT_POOL.forEach(w => w.terminate()); MAT_POOL = []; }
  return MAT_POOL;
}
function matPoolStop() { if (MAT_POOL) MAT_POOL.forEach(w => w.terminate()); MAT_POOL = null; }
async function expShade(job) {
  const todo = job.need.splice(0), left = [];
  job.of = job.done + todo.length + job.over;
  const put = (q, px) => { job.px.set(q.key, px); job.done++; expCard(job, true); };
  expCard(job, true);
  const one = (w, q) => new Promise(ok => {
    w.onmessage = e => { const { px, refract } = e.data; if (px) { if (refract) px.refract = refract; put(q, px); } else left.push(q); ok(true); };
    w.onerror = e => { e.preventDefault && e.preventDefault(); left.push(q); ok(false); };
    try { w.postMessage({ alpha: q.alpha, w: q.w, h: q.h, ppu: q.ppu, m: q.m, extra: q.extra }); } catch (err) { left.push(q); ok(true); }
  });
  const pool = matPool();
  await Promise.race([Promise.all(pool.map(async w => { while (todo.length && !job.stop) if (!await one(w, todo.shift())) break; })), job.stopped]);
  left.push(...todo);
  if (left.length && pool.length) matPoolStop();
  for (const q of left) {                             // (no worker, or it failed: here, the card painted first)
    expCard(job); await expBreath();
    if (job.stop) throw EXP_STOP;
    put(q, TGMaterial.shade(q.alpha, q.w, q.h, q.ppu, q.m, q.extra));
  }
}
// an SVG's or a PDF's pictures, one after another (svgRaster, app-svg.js): those made are kept, and after a while of them the
// page gets a turn. n-th of this drawing: always the same one, the design does not change under it
function expRaster(make, tiny) {
  if (!EXP || !EXP.draws) return make();
  const job = EXP, n = job.nth++, had = job.rasters || (job.rasters = []);
  if (n in had) return had[n];
  if (job.need.length || job.more) { if (job.spent <= EXP_SLICE) tiny(); return ''; }      // (only to see what else it lacks)
  if (job.spent > EXP_SLICE) { job.more = true; return ''; }
  const t = performance.now(), v = make();
  job.spent += performance.now() - t;
  if (job.need.length || job.more) return '';
  return (had[n] = v);
}

/* ----- how it ends ----- */
function expSay(msg, ms) { expEnding = true; try { return toast(msg, ms); } finally { expEnding = false; } }
function expSave(data, name, type) { expEnding = true; try { return download(data, name, type); } finally { expEnding = false; } }
const expBlob = (c, type = 'image/png', q) => new Promise(r => c.toBlob(r, type, q));
// all of a generator's drawings at once, on the page
function expNow(it) { let r = it.next(); while (!r.done) r = it.next(r.value()); return r.value; }

/* ----- the card ----- */
const expEl = document.createElement('button');
expEl.id = 'exportCard'; expEl.type = 'button'; expEl.hidden = true; expEl.title = 'Click to stop the export (Esc)';
{ const s = document.createElement('span'), k = document.createElement('kbd'); k.textContent = 'Esc to cancel'; s.setAttribute('role', 'status'); expEl.append(s, k); }
document.body.append(expEl);
expEl.onclick = () => { if (EXP) EXP.halt(); };
// job: shown for it (soon: only once its half second is over); null: gone
function expCard(job, soon) {
  if (!job) { expEl.hidden = true; return; }
  if (job !== EXP || job.stop || (soon && !job.at)) return;
  job.at = job.at || performance.now();
  expEl.firstChild.textContent = job.of > job.done ? `Exporting… ${job.done + 1} of ${job.of}` : 'Exporting…';
  if (!expEl.hidden) return;
  const b = cv.getBoundingClientRect();
  expEl.style.left = Math.round(b.left + b.width / 2) + 'px'; expEl.style.bottom = Math.round(Math.max(12, innerHeight - b.bottom + 44)) + 'px';
  expEl.hidden = false;
}
// (before the tools' own Esc; one being typed in or dragged with keeps its own)
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || expEl.hidden || !EXP || drag || (e.target && e.target.matches && e.target.matches('textarea, select, input:not([type=range]):not([type=checkbox]):not([type=color])')) || (e.target && e.target.isContentEditable)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  EXP.halt();
}, true);
