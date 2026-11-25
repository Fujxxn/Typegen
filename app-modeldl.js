'use strict';
/* Typegen: the model card. What is happening to a picture model (vision.js, TGVision.jobs) is shown at the foot of the canvas,
   in every mode: being downloaded (how much of it, how fast, or for how long nothing has come), starting, ready, or failed:
   why, that what had come was deleted, and Restart download. A model that is already here shows only if it is slow to start.
   Check: node _test/regress/ui.js modeldl */

/* ---------------- the model card ---------------- */
const mdlEl = document.createElement('div');
mdlEl.id = 'modelCard'; mdlEl.hidden = true;
mdlEl.setAttribute('role', 'status');
document.body.append(mdlEl);
const MDL_QUIET = 4000, MDL_SLOW = 1500;      // (ms with no data before that is said; ms of starting before a stored model shows)
const mdlReady = new Map();                   // task -> { name, until }: just got here
const mdlRows = new Map();                    // task -> its row, kept so the bar moves and its buttons stay under the pointer
const mdlSeen = new Map();                    // task -> its name, while it is being got
let mdlTimer = 0, mdlSaid = '';
const mdlMB = n => (n / 1e6 < 10 ? (n / 1e6).toFixed(1) : String(Math.round(n / 1e6)));
// what to say of a job: { head, side, line, bar (0..1, null: none), bad }
function mdlWords(j, now = Date.now()) {
  if (j.stage === 'failed') return { head: j.name + ' model: download failed', side: '', line: (j.why ? j.why[0].toUpperCase() + j.why.slice(1) + '. ' : '') + 'What had come was deleted.', bar: null, bad: true };
  const gone = Math.floor((now - j.since) / 1000);
  if (j.stage === 'start') return { head: j.name + ' model', side: '', line: 'Starting it' + (gone > 2 ? ', ' + gone + ' s' : '') + (j.fetched ? '. It is stored: next time there is no download' : ''), bar: 1 };
  const still = Math.floor((now - j.at) / 1000), left = j.rate > 1000 ? Math.ceil((j.total - j.got) / j.rate) : 0;
  const line = now - j.at > MDL_QUIET ? 'Nothing has come for ' + still + ' s: waiting for the connection' : !j.got ? 'Connecting' : mdlMB(j.rate) + ' MB/s' + (left ? ', ' + (left > 90 ? Math.round(left / 60) + ' min' : left + ' s') + ' left' : '');
  return { head: 'Downloading the ' + j.name + ' model', side: mdlMB(j.got) + ' of ' + mdlMB(j.total) + ' MB, ' + Math.floor(j.got / Math.max(1, j.total) * 100) + '%', line, bar: j.got / Math.max(1, j.total) };
}
function mdlRow(task) {
  let r = mdlRows.get(task);
  if (r) return r;
  const el = mk('div', { className: 'mc-row' }), head = mk('b'), side = mk('span', { className: 'mc-side' }), bar = mk('div', { className: 'mc-bar' }, mk('i')), line = mk('div', { className: 'mc-line' });
  const again = mk('button', { type: 'button', className: 'mc-again', textContent: 'Restart download', title: 'Download the model again from the start' }), x = mk('button', { type: 'button', className: 'mc-x', textContent: '×', title: 'Close' });
  x.setAttribute('aria-label', 'Close');
  again.onclick = () => mdlRestart(task);
  x.onclick = () => { const j = TGVision.jobs.get(task); if (j) j.show = false; mdlSync(); };
  el.append(mk('div', { className: 'mc-head' }, head, side, x), bar, line, again);
  mdlRows.set(task, (r = { el, head, side, bar, line, again, x }));
  return r;
}
async function mdlRestart(task) {
  if (!await TGVision.restart(task)) return;
  if (task !== 'selectEmbed') return;
  POBBAD.clear();
  if (designing() && tool === 'osel' && pobAt) pobSeek(pobAt);      // (the picture under the pointer is read now)
}
function mdlSync() {
  const now = Date.now(), rows = [];
  for (const [task, j] of TGVision.jobs) {
    if (j.stage !== 'failed' && j.fetched) mdlSeen.set(task, j.name); else mdlSeen.delete(task);
    if (j.show && (j.stage !== 'start' || j.fetched || now - j.since > MDL_SLOW)) rows.push([task, mdlWords(j, now), j]);
  }
  for (const [task, name] of mdlSeen) if (!TGVision.jobs.has(task)) { mdlSeen.delete(task); mdlReady.set(task, { name, until: now + 2500 }); }
  for (const [task, r] of mdlReady) if (now > r.until || TGVision.jobs.has(task)) mdlReady.delete(task); else rows.push([task, { head: r.name + ' model is ready', side: '', line: '', bar: 1, ok: true }, null]);
  for (const [task, w] of rows) {
    const r = mdlRow(task);
    r.el.classList.toggle('bad', !!w.bad); r.el.classList.toggle('ok', !!w.ok);
    r.head.textContent = w.head; r.side.textContent = w.side; r.line.textContent = w.line; r.line.hidden = !w.line;
    r.bar.hidden = w.bar === null; r.bar.firstChild.style.width = (w.bar || 0) * 100 + '%';
    r.again.hidden = r.x.hidden = !w.bad;
  }
  const want = rows.map(([task]) => mdlRows.get(task).el);
  if (want.length !== mdlEl.children.length || want.some((e, i) => mdlEl.children[i] !== e)) mdlEl.replaceChildren(...want);
  mdlEl.hidden = !rows.length;
  if (rows.length) { const b = cv.getBoundingClientRect(); mdlEl.style.left = Math.round(b.left + b.width / 2) + 'px'; mdlEl.style.bottom = Math.round(Math.max(12, innerHeight - b.bottom + 44)) + 'px'; }
  const say = rows.map(([, w]) => w.head).join('. ');
  if (say !== mdlSaid) { mdlSaid = say; if (say) announce(say); }
  if (designing() && typeof POB !== 'undefined' && tool === 'osel' && POB && !POB.embed) { pselBar(); pobCue(); }      // (its own words: Getting the model, Starting, Reading)
  const on = TGVision.jobs.size > 0 || mdlReady.size > 0;
  if (on && !mdlTimer) mdlTimer = setInterval(mdlSync, 500); else if (!on && mdlTimer) { clearInterval(mdlTimer); mdlTimer = 0; }
}
TGVision.onDownload(mdlSync);
