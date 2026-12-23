/* Typegen app: brush locks UI, Edit > Preferences, the node editor and processor panels.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ----- brush locks: Edit > Preferences > Brush locks (locks.js) ----- */
// There is no lock control on the main screen: the switches live in the Preferences window (below), one row per lock key.
// Locks.onChange (a lock change from anywhere, the disk status, the warnings) repaints the open window, so nothing polls.
const LOCKABLE = k => /^[\w.|-]{1,80}$/.test(k);
const lockHas = k => !!font.locks && Object.prototype.hasOwnProperty.call(font.locks, k);
const lockKeysOf = b => b ? Locks.allKeys([b]).filter(LOCKABLE) : [];
function lockRepaint() {
  try { nodeUI.thumbs(); } catch (e) { /* (the node editor is not built yet) */ }      // node cards: pictured by the brush's engine, which a lock change / preload may have changed
  prefsRender();
  lockWarnCheck();
}
// A small in-app question: resolves true for `yes`, false for `no` or Esc. `focus`: which button has the keyboard ('yes' | 'no');
// `primary`: which one is drawn in the accent colour.
function askDialog({ text, yes, no, focus = 'no', primary = 'yes' }) {
  return new Promise(res => {
    const d = document.createElement('dialog');
    d.className = 'ask';
    d.innerHTML = '<form method="dialog"><p></p><div class="dlg-actions"><button value="no"></button><button value="yes"></button></div></form>';
    d.querySelector('p').textContent = text;
    const bn = d.querySelector('button[value=no]'), by = d.querySelector('button[value=yes]');
    bn.textContent = no; by.textContent = yes;
    (primary === 'no' ? bn : by).classList.add('primary');
    d.addEventListener('close', () => { const ok = d.returnValue === 'yes'; d.remove(); res(ok); });
    document.body.append(d);
    d.showModal();
    (focus === 'yes' ? by : bn).focus();
  });
}
// One line asked for, in the app's own window (the browser's prompt() looks foreign and stops the page). then(text) is called
// with what was typed, trimmed, once it is good; Esc or Cancel: not at all. o: text (the question), value (in the field,
// selected), unit (a word after it), note (what is allowed, under it), ok (the button's name), check(text) -> what is
// wrong with it, said in the note's place while the window stays, or '' when it is good; blank: an empty answer counts too.
function askText(o, then) {
  const d = document.createElement('dialog'), id = 'ask' + Date.now();
  d.className = 'ask ask-text';
  d.setAttribute('aria-labelledby', id);
  d.innerHTML = `<form method="dialog"><label for="${id}-f" id="${id}"></label><div class="ask-line"><input id="${id}-f" type="text" autocomplete="off" spellcheck="false" aria-describedby="${id}-n"><span></span></div><p id="${id}-n" class="ask-note" aria-live="polite"></p><div class="dlg-actions"><button type="button" data-no>Cancel</button><button class="primary"></button></div></form>`;
  const f = d.querySelector('input'), note = d.querySelector('.ask-note'), say = bad => { note.textContent = bad || o.note || ''; note.classList.toggle('bad', !!bad); if (bad) f.setAttribute('aria-invalid', 'true'); else f.removeAttribute('aria-invalid'); };
  d.querySelector('label').textContent = o.text;
  d.querySelector('.ask-line span').textContent = o.unit || '';
  d.querySelector('.primary').textContent = o.ok || 'OK';
  f.value = o.value === undefined ? '' : String(o.value);
  say('');
  const gone = () => { d.close(); d.remove(); };      // (at once: what the answer does may ask again)
  f.addEventListener('input', () => say(''));
  d.querySelector('[data-no]').onclick = gone;
  d.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const v = f.value.trim(), bad = o.check && (v || o.blank) ? o.check(v) : '';
    if (!v && !o.blank) return gone();      // (nothing typed: nothing asked for)
    if (bad) { say(bad); f.select(); return; }
    gone();
    then(v);
  });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  f.focus(); f.select();
}
let lockBusy = false;
// Click: all locked -> unlock them all after ONE confirm; otherwise lock whatever is live, to the code in use now (no confirm).
async function lockToggle(keys, name) {
  if (lockBusy) return false;
  lockBusy = true;
  try {
    keys = keys.filter(LOCKABLE);
    if (keys.length && keys.every(lockHas)) {
      const ok = await askDialog({ text: name + ' will switch to the latest brush code. It may look different. Continue?', yes: 'Use updated code', no: 'Keep locked', focus: 'no', primary: 'yes' });
      if (!ok) return false;
      checkpoint();
      for (const k of keys) Locks.unlock(k);
    } else {
      checkpoint();
      for (const k of keys) if (!lockHas(k)) Locks.lock(k);
    }
    lockChanged();
    return true;
  } finally { lockBusy = false; }
}
// Pictures drawn with the old locks (the catalogue thumbnails, the Switcher's samples) are made again.
function lockSamplesClear() {
  sigilSamples.clear(); ribSamples.clear();
  for (const t of brushThumbs.values()) t.sig = null;
}
function lockRefreshHud() {
  if (brushHud) { const body = $('#brushHud .bh-body'), top = body ? body.scrollTop : 0; catRender(); if (body) body.scrollTop = top; brushThumbWarm(brushHud.all); }
  if (wingHud) { wingHud._warmed = false; wingHudDraw(); }
}
function lockChanged() {
  lockSamplesClear();
  fontChanged();                          // every glyph drawn again with the new locks, and saved
  lockRepaint();
  lockRefreshHud();
}
Locks.onChange(lockRepaint);

/* ----- Preferences (Edit > Preferences…, Ctrl K): a modal window with a page list; one page so far, Brush locks ----- */
// A row per lock key of every brush (styled brushes, Cyber sigil and Ribcage, get one row per style under the brush's name), then
// a row for each key that is locked / unlocked / warned but belongs to no brush any more (a retired style a stroke still uses).
// The state reads Locked / Unlocked / Private copy (a fork) / Missing (the frozen code could not be loaded) / Update available.
function prefsGroups() {
  const groups = [], seen = new Set();
  const styleName = k => {
    const s = k.split('|')[1] || '';
    if (s === 'precise') return 'Blaydz · Precise';
    const hit = SIGIL_STYLE_LIST.find(x => x[0] === s) || (s === 'ribwork' ? [s, 'Ribwork'] : ['claws', 'spines', 'mixed'].includes(s) ? [s, 'Ribwork (old ' + { claws: 'Claw', spines: 'Ribbed', mixed: 'Mixed' }[s] + ' strokes)'] : null) || RIB_STYLES.find(x => x[0] === s);
    return hit ? hit[1] : s.charAt(0).toUpperCase() + s.slice(1);
  };
  for (const b of font.brushes) {
    const keys = lockKeysOf(b).filter(k => !seen.has(k));
    if (!keys.length) continue;
    keys.forEach(k => seen.add(k));
    const styled = keys.some(k => k.includes('|'));
    groups.push({ head: styled ? b.name : '', rows: keys.map(k => ({ key: k, label: styled ? styleName(k) : b.name })) });
  }
  const extra = [...new Set([...Object.keys(font.locks || {}), ...Locks.unlockedList(font), ...Locks.warnings])].filter(k => LOCKABLE(k) && !seen.has(k));
  if (extra.length) groups.push({ head: 'Other (no brush of this name now)', rows: extra.map(k => {
    const b = font.brushes.find(x => x.id === k.split('|')[0]);
    return { key: k, label: b && k.includes('|') ? b.name + ' · ' + styleName(k) : b ? b.name : k };
  }) });
  return groups;
}
function prefsState(k) {
  if (!lockHas(k)) return 'Unlocked';
  if (Locks.warnings.has(k)) return 'Missing';
  if (Locks.forked(k)) return 'Private copy';
  if (Locks.differs(k)) return 'Update available';
  return 'Locked';
}
const PREFS_TIPS = {
  'Locked': 'Draws with the brush code it was saved with.',
  'Unlocked': 'Draws with the latest brush code.',
  'Private copy': 'Locked to a private copy of the brush code (a fork).',
  'Missing': 'The locked code could not be loaded here, so this draws with the current code.',
  'Update available': 'Locked, and newer brush code is waiting. Switch it off and on to lock to the newer code.',
};
// The page scales to thousands of brushes: a search box, a filter (All / Unlocked / Private copy / Needs attention), styled
// brushes folded into one summary row each (open one to see its styles; a search or a filter opens them for you), bulk
// buttons that act on what is shown, and a list that only builds the rows on screen (every row is PF_ROW px tall).
const PF_ROW = 32, PF_EXTRA = 8;
const pf = { q: '', filter: 'all', open: new Set(), items: [], shown: [], total: 0, locked: 0 };
const PF_FILTERS = {
  all: () => true,
  unlocked: st => st === 'Unlocked',
  fork: st => st === 'Private copy',
  attention: st => st === 'Missing' || st === 'Update available',
};
// Every visible line, top to bottom: { kind: 'group', head, keys, shownKeys, n, m } or { kind: 'row', key, label, st, group }.
function prefsItems() {
  const q = pf.q.trim().toLowerCase(), want = PF_FILTERS[pf.filter] || PF_FILTERS.all, items = [], shown = [];
  let total = 0, locked = 0;
  for (const g of prefsGroups()) {
    const rows = g.rows.map(r => ({ ...r, st: prefsState(r.key) }));
    total += rows.length; locked += rows.filter(r => r.st !== 'Unlocked').length;
    const headHit = !!g.head && !!q && g.head.toLowerCase().includes(q);
    const hits = rows.filter(r => want(r.st) && (!q || headHit || r.label.toLowerCase().includes(q)));
    if (!hits.length) continue;
    shown.push(...hits.map(r => r.key));
    if (!g.head) { for (const r of hits) items.push({ kind: 'row', key: r.key, label: r.label, st: r.st, group: '' }); continue; }
    const n = rows.filter(r => r.st !== 'Unlocked').length;
    const open = pf.open.has(g.head) || !!q || pf.filter !== 'all';
    items.push({ kind: 'group', head: g.head, keys: rows.map(r => r.key), shownKeys: hits.map(r => r.key), n, m: rows.length, open,
      attention: rows.some(r => r.st === 'Missing' || r.st === 'Update available'), forks: rows.filter(r => r.st === 'Private copy').length });
    if (open) for (const r of hits) items.push({ kind: 'row', key: r.key, label: r.label, st: r.st, group: g.head });
  }
  Object.assign(pf, { items, shown, total, locked });
}
function prefsSwitch(on, label, mixed) {
  const sw = document.createElement('button');
  sw.className = 'lock-switch'; sw.type = 'button'; sw.setAttribute('role', 'switch');
  sw.setAttribute('aria-checked', mixed ? 'mixed' : on ? 'true' : 'false'); sw.setAttribute('aria-label', label + ' lock');
  return sw;
}
const PF_ICONS = {
  'Locked': '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/>',
  'Unlocked': '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 014.8-1"/>',
  'Private copy': '<circle cx="4" cy="3.5" r="1.5"/><circle cx="12" cy="3.5" r="1.5"/><circle cx="8" cy="12.5" r="1.5"/><path d="M4 5v1.5a2 2 0 002 2h4a2 2 0 002-2V5M8 8.5V11"/>',
  'Missing': '<path d="M8 2.5l6 10.5H2z"/><path d="M8 6.5v3M8 11.3h.01" stroke-width="1.6"/>',
  'Update available': '<path d="M8 2.5l6 10.5H2z"/><path d="M8 6.5v3M8 11.3h.01" stroke-width="1.6"/>',
  disk: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.5"/><path d="M5 3.5v3h6v-3M5 12.5v-3h6v3"/>',
};
function prefsLine(it, i) {
  const row = document.createElement('div'), nm = document.createElement('span'), s = document.createElement('span');
  row.style.top = (i * PF_ROW) + 'px';
  if (it.kind === 'group') {
    const all = it.n === it.m, none = it.n === 0;
    row.className = 'lock-grow' + (it.open ? ' open' : ''); row.dataset.group = it.head;
    const caret = document.createElement('button');
    caret.type = 'button'; caret.className = 'lock-caret'; caret.setAttribute('aria-expanded', it.open ? 'true' : 'false'); caret.setAttribute('aria-label', (it.open ? 'Close ' : 'Open ') + it.head);
    caret.onclick = () => { if (pf.open.has(it.head)) pf.open.delete(it.head); else pf.open.add(it.head); prefsRender(); };
    nm.className = 'lock-name'; nm.textContent = it.head;
    nm.onclick = caret.onclick;
    s.className = 'lock-state';
    s.dataset.short = it.n + '/' + it.m + (it.forks ? ' ·' + it.forks : '');        // shown (CSS): a count and an icon; the words stay for screen readers
    s.innerHTML = `<svg viewBox="0 0 16 16">${PF_ICONS[it.attention ? 'Missing' : 'Locked']}</svg><span class="sr"></span>`;
    s.lastChild.textContent = it.n + ' of ' + it.m + ' locked' + (it.forks ? ' · ' + it.forks + ' private' : '') + (it.attention ? ' · ⚠' : '');
    s.title = s.lastChild.textContent;
    const sw = prefsSwitch(all, it.head, !all && !none);
    sw.title = all ? 'Unlock every style of ' + it.head : 'Lock every style of ' + it.head;
    sw.onclick = () => lockToggle(it.keys, it.head);
    row.append(caret, nm, s, sw);
    return row;
  }
  const on = it.st !== 'Unlocked';
  row.className = 'lock-row' + (it.group ? ' child' : ''); row.dataset.key = it.key; row.dataset.state = it.st;
  if (it.group) row.dataset.group = it.group;
  nm.className = 'lock-name'; nm.textContent = it.label; nm.title = it.label;
  s.className = 'lock-state'; s.title = it.st + ': ' + PREFS_TIPS[it.st];
  s.innerHTML = `<svg viewBox="0 0 16 16">${PF_ICONS[it.st] || PF_ICONS.Locked}</svg><span class="sr"></span>`;     // an icon; the word, hidden, for screen readers
  s.lastChild.textContent = it.st;
  const sw = prefsSwitch(on, it.label);
  sw.title = PREFS_TIPS[it.st];
  sw.onclick = () => lockToggle([it.key], it.label);
  row.append(nm, s, sw);
  return row;
}
// Builds only the lines in (and a little around) the scrolled window.
function prefsPaint() {
  const box = $('#pfRows'), space = box.querySelector('.pf-space');
  space.style.height = (pf.items.length * PF_ROW) + 'px';
  const first = Math.max(0, Math.floor(box.scrollTop / PF_ROW) - PF_EXTRA);
  const last = Math.min(pf.items.length, Math.ceil((box.scrollTop + box.clientHeight) / PF_ROW) + PF_EXTRA);
  const was = document.activeElement && document.activeElement.closest && document.activeElement.closest('#pfRows [data-key], #pfRows [data-group]');
  const wasSel = was && (was.dataset.key ? '[data-key="' + CSS.escape(was.dataset.key) + '"]' : '.lock-grow[data-group="' + CSS.escape(was.dataset.group) + '"]');
  const wasBtn = was && document.activeElement.classList.contains('lock-caret') ? '.lock-caret' : '.lock-switch';
  space.replaceChildren(...pf.items.slice(first, last).map((it, j) => prefsLine(it, first + j)));
  if (wasSel) space.querySelector(wasSel + ' ' + wasBtn)?.focus({ preventScroll: true });
}
function prefsRender() {
  const d = $('#prefsDlg');
  if (!d || !d.open) return;
  prefsItems();
  prefsPaint();
  const unl = pf.shown.filter(k => !lockHas(k)).length, lk = pf.shown.length - unl;
  $('#pfLockAll').disabled = !unl;
  $('#pfUnlockShown').disabled = !lk;
  const cnt = $('#pfCount'), words = (pf.shown.length === pf.total ? pf.total + ' brushes and styles' : 'Showing ' + pf.shown.length + ' of ' + pf.total) + ' · ' + pf.locked + ' locked';
  cnt.dataset.short = (pf.shown.length === pf.total ? '' : pf.shown.length + '/') + pf.total + ' · ' + pf.locked;      // shown: counts and a lock icon
  cnt.innerHTML = `<svg viewBox="0 0 16 16">${PF_ICONS.Locked}</svg><span class="sr"></span>`; cnt.lastChild.textContent = words; cnt.title = words;
  const dk = $('#pfDisk');
  // (kept in this browser is the ordinary case where the watcher is not running: said plainly, not as a fault)
  const saved = Locks.diskStatus === 'synced', said = saved ? 'Also saved to disk' : 'Kept in this browser';
  dk.removeAttribute('data-short'); dk.title = said + (saved ? ': the brush code your locks use is copied to the engines folder' : ': started with Typegen.bat, the brush code your locks use is also copied to the engines folder'); dk.classList.toggle('ok', Locks.diskStatus === 'synced');
  dk.innerHTML = `<svg viewBox="0 0 16 16">${PF_ICONS.disk}</svg><span class="sr"></span>`; dk.lastChild.textContent = said;
  $('#pfRows').classList.toggle('empty', !pf.items.length);
}
function prefsLockAll() {
  const todo = pf.shown.filter(k => !lockHas(k));
  if (!todo.length) return;
  checkpoint();
  for (const k of todo) Locks.lock(k);
  lockChanged();
}
async function prefsUnlockShown() {
  const todo = pf.shown.filter(k => LOCKABLE(k) && lockHas(k));
  if (!todo.length || lockBusy) return;
  lockBusy = true;
  try {
    const one = todo.length === 1;
    const ok = await askDialog({ text: 'Unlock ' + todo.length + (one ? ' brush' : ' brushes and styles') + '? ' + (one ? 'It' : 'They') + ' will switch to the latest brush code and may look different.', yes: 'Unlock ' + todo.length, no: 'Keep locked', focus: 'no', primary: 'yes' });
    if (!ok) return;
    checkpoint();
    for (const k of todo) Locks.unlock(k);
    lockChanged();
  } finally { lockBusy = false; }
}
/* ----- Interface: labels as names (the default), icons and names, or icons only ----- */
// Every button and setting that has an icon keeps its name in the page (data-label, or a hidden .sr span): the body class
// picks what shows (styles.css, "labels"). Kept in this browser.
const LABELS_KEY = 'typegen.labels.v1';
let labelsMode = 'words';
try { const v = localStorage.getItem(LABELS_KEY); if (['words', 'both', 'icons'].includes(v)) labelsMode = v; } catch (e) { /* storage off */ }
function setLabels(mode, keep = true) {
  labelsMode = mode;
  for (const m of ['words', 'both', 'icons']) document.body.classList.toggle('lbl-' + m, m === mode);
  if (keep) { try { localStorage.setItem(LABELS_KEY, mode); } catch (e) { /* storage off */ } }
  $$('#pfLabels button').forEach(b => { const on = b.dataset.labels === mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
  if (keep) { barState = ''; syncBar(); draw(); renderLayers(); applyPanels(); }      // (a change, not the load: the strip, the frame label and the panels follow)
}
setLabels(labelsMode, false);
$$('#pfLabels button').forEach(b => { b.onclick = () => setLabels(b.dataset.labels); });
// Density: Compact (the default, Photoshop's sizes) or Comfortable (what is inside the windows drawn 12% larger;
// styles.css, "density"). Kept in this browser.
const DENSITY_KEY = 'typegen.density.v1';
let densityMode = 'compact';
try { if (localStorage.getItem(DENSITY_KEY) === 'comfy') densityMode = 'comfy'; } catch (e) { /* storage off */ }
function setDensity(mode, keep = true) {
  densityMode = mode;
  document.body.classList.toggle('dens-comfy', mode === 'comfy');
  $$('#pfDensity button').forEach(b => { const on = b.dataset.density === mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
  if (keep) { try { localStorage.setItem(DENSITY_KEY, mode); } catch (e) { /* storage off */ } applyPanels(); }
}
setDensity(densityMode, false);
$$('#pfDensity button').forEach(b => { b.onclick = () => setDensity(b.dataset.density); });
$$('#prefsDlg .pf-nav button').forEach(b => { b.onclick = () => openPrefs(b.dataset.page); });

function openPrefs(page = 'locks') {
  const d = $('#prefsDlg');
  closePop();
  $$('#prefsDlg .pf-nav button').forEach(b => b.classList.toggle('on', b.dataset.page === page));
  $$('#prefsDlg .pf-page').forEach(p => { p.hidden = p.dataset.page !== page; });
  $('#pfCount').style.visibility = page === 'locks' ? '' : 'hidden';      // (how many brushes are locked: said on that page, not under Skins or Colour)
  if (!d.open) d.showModal();
  $('#prefsDlg .pf-nav button.on')?.focus();      // (the page asked for, not the first in the list)
  if (page === 'skins') skinsSync();
  if (page === 'brain') brainRender();      // (Brush AI: what the Snap brush learned; it used to be a window of its own)
  prefsRender();
}
$('#pfRows').addEventListener('scroll', () => { if (pf.items.length) prefsPaint(); }, { passive: true });
// Skins: the Text window's (app-typeholo.js) and the Switcher's (app-switchskin.js), both loaded later
const skinsSync = () => { const s = $('#pfArcade'); if (s && typeof swSkinOn === 'boolean') s.setAttribute('aria-checked', swSkinOn ? 'true' : 'false'); const b = $('#pfCyber'); if (b && typeof holoSkin === 'string') b.setAttribute('aria-checked', holoSkin === 'cyber' ? 'true' : 'false'); };
$('#pfCyber').onclick = () => { setSkin(holoSkin === 'cyber' ? 'glass' : 'cyber'); skinsSync(); };
$('#pfArcade').onclick = () => { setSwitchSkin(!swSkinOn); skinsSync(); };
$('#pfSearch').addEventListener('input', e => { pf.q = e.target.value; $('#pfRows').scrollTop = 0; prefsRender(); });
$$('#pfFilter button').forEach(b => { b.onclick = () => { pf.filter = b.dataset.filter; $$('#pfFilter button').forEach(x => x.classList.toggle('on', x === b)); $('#pfRows').scrollTop = 0; prefsRender(); }; });
$('#pfUnlockShown').onclick = prefsUnlockShown;
$('#pfLockAll').onclick = prefsLockAll;
$('#pfClose').onclick = () => $('#prefsDlg').close();
$('#prefsDlg').addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  const s = $('#pfSearch');
  if (document.activeElement === s && s.value) { s.value = ''; pf.q = ''; prefsRender(); return; }      // (Esc in a filled search box clears it first)
  $('#prefsDlg').close();
});
$('#prefsDlg').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });      // (a click on the dimmed backdrop)

// The first time a lock key is warned (its frozen code is missing, so it draws with the current code): one toast a session.
let lockWarnShown = false;
function lockWarnCheck() {
  if (lockWarnShown || !Locks.warnings.size) return;
  lockWarnShown = true;
  toast('Some locked brushes are drawing with the current code. See Edit › Preferences › Brush locks.', 7000);
}

/* ----- brush node editor (nodes-ui.js) ----- */

// The node editor's live sample: the same strokes drawn again every time the editor opens or is resized, so the last
// few are kept, keyed by the strokes, the brush's graph and the engine its lock draws with (a change to any of them
// draws it afresh). A sample drawn while a lock's engine is still loading is not kept.
const sampleKept = new Map();
function sampleInkKept(strokes, b) {
  const who = pvWho(strokes[0] || { brush: b.id }, b), c = Locks.current();
  const key = who && JSON.stringify([strokes, b.nodes, b.links, who, c.engine.id, c.data.id, font.metrics, snapBrain.on]);
  if (key && sampleKept.has(key)) { const v = sampleKept.get(key); sampleKept.delete(key); sampleKept.set(key, v); return v; }
  const out = previewInk(strokes, [b]);
  if (key && pvDrewTrue(b, strokes[0] || { brush: b.id })) { sampleKept.set(key, out); if (sampleKept.size > 24) sampleKept.delete(sampleKept.keys().next().value); }
  return out;
}
const nodeUI = TGNodeUI({
  BR, openPop, toast, toD, checkpoint,
  brushes: () => font.brushes,
  current: () => brushId(),
  basic: () => (NIBS.find(n => n[0] === ui.nib) || NIBS[1])[1].split(' — ')[0],
  preset: id => BR.defaultBrushes().concat(wildBrushes(), tzBrushes()).find(b => b.id === id) || null,
  select: id => { ui.nib = id ? 'brush:' + id : 'ink'; if (tool !== 'line') setTool('brush'); syncFine(); draw(); },      // (draw: the options bar went on naming the brush before)
  thickness: () => ui.brushW,
  // the editor's live sample: drawn like a letter (drawGlyph, by the engine the brush's lock key resolves to)
  // the engine that draws this brush in the style now selected (its lock key -> Locks -> frozen / fork / live); the node cards' thumbnails use it
  engineOf: b => {
    if (!b) return Locks.live();
    const has = t => Array.isArray(b.nodes) && b.nodes.some(n => n && n.type === t);
    const key = Locks.keyOf({ brush: b.id, sty: has('flow') ? sigilSty() : has('ribs') ? ribSty() : '', pc: has('flow') && preciseOn() ? 1 : 0 }, [b], ui.ribStyle);
    const l = key && font.locks && Object.prototype.hasOwnProperty.call(font.locks, key) ? font.locks[key] : null;
    return (l && Locks.engineFor(l.engine, l.data)) || Locks.live();
  },
  sampleInk: (strokes, id) => { const b = font.brushes.find(x => x.id === id); return b ? sampleInkKept(strokes, b) : []; },
  changed: () => { cache.clear(); draw(); drawPreview(); scheduleSave(); },   // live, while a slider moves
  commit: () => fontChanged(),                                                // settled: refresh every glyph tile
  save: scheduleSave,
});
// Processor: temporary nodes stacked on the brush in hand, for this workspace only (see processor.js).
const processor = TGProcessor({
  BR, toast, checkpoint, host: Object.assign(document.createElement('div'), { className: 'proc-host' }),      // (shown in the Layer Style window's Brush group)
  brushes: () => font.brushes,
  current: () => brushId(),
  changed: () => { cache.clear(); draw(); drawPreview(); nodeUI.preview(); },   // live, while a slider moves; nothing to save
  commit: () => { fontChanged(); nodeUI.refresh(); },
});
procSync = processor.sync;
