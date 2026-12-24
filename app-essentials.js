/* Typegen app: essentials. Twenty everyday things every editor has, gathered in one file:
   1  unsaved-changes dot in the window title          11 full screen (F11)
   2  leave-page warning while unsaved (browser only)   12 take a snapshot (Ctrl Alt S)
   3  Save project as… (Ctrl Shift S)                   13 restore a snapshot…
   4  Open project (Ctrl O)                             14 automatic backup every 5 minutes (last 5 kept)
   5  New design canvas (Ctrl Alt N)                    15 undo history list: jump back several steps
   6  quick export (Ctrl E)                             16 Go to character… (Ctrl G, font mode)
   7  export JPEG                                       17 Duplicate glyph to another character… (font mode)
   8  export WebP                                       18 Centre glyph in its width (font mode)
   9  copy picture to clipboard (Ctrl Shift C)          19 glyph sheet PNG: every drawn glyph on one page
   10 print…                                            20 project statistics
   Shares one scope with the other app files (classic scripts). Loaded after the other app parts, before app-boot.js:
   it wraps checkpoint / undo / redo / download / toast, which are plain function declarations in earlier files.
   The menus read essentialsMenu(name) (app-ui.js menuItems). */

/* ----- unsaved changes: the title dot and the leave-page warning ----- */
let essDirty = false, essChanges = 0;
const ESS_TITLE = document.title || 'Typegen';
function essSetDirty(on) {
  if (on) essChanges++;
  essDirty = on;
  document.title = (on ? '• ' : '') + ((font && font.name && font.name.trim()) || 'Untitled') + ' — ' + ESS_TITLE;
}
{
  const cp0 = checkpoint, un0 = undo, re0 = redo;
  checkpoint = function () { const r = cp0.apply(this, arguments); essSetDirty(true); return r; };
  undo = function () { const had = hist.length; const r = un0.apply(this, arguments); if (had) essSetDirty(true); return r; };
  redo = function () { const had = fut.length; const r = re0.apply(this, arguments); if (had) essSetDirty(true); return r; };
}
const essIsDesktop = /Electron/i.test(navigator.userAgent);
window.addEventListener('beforeunload', e => {
  if (!essDirty || essIsDesktop || /[?&]regress/.test(location.search)) return;      // (Electron would block the close with no question)
  e.preventDefault(); e.returnValue = '';
});

/* ----- downloads: project saves clear the dot; a picture can be caught instead of saved ----- */
let essGrab = null;                    // { resolve, reject } while a picture is being caught for copy / print / JPEG
let essCaught = false;                 // one was: the export's own message, which comes after it, names a file nobody gets
{
  const dl0 = download, toast0 = toast;
  download = function (data, filename, type) {
    if (essGrab && expEnding && type === 'image/png' && data instanceof Blob) { const g = essGrab; essGrab = null; essCaught = true; g.resolve(data); return; }
    return dl0.call(this, data, filename, type);
  };
  toast = function (msg) {
    if (essCaught && expEnding && /^Exported/.test(msg)) { essCaught = false; return; }
    if (essGrab && expEnding && /before exporting|^(Not|Could not) export/.test(msg)) { const g = essGrab; essGrab = null; g.reject(new Error(msg)); return; }      // (no file is coming: said once, and the next real export is not caught)
    return toast0.apply(this, arguments);
  };
}
// The picture this mode exports, as a PNG blob (Print, Copy picture, JPEG / WebP): each mode's `picture` hook
// (app-modes.js). Font mode gives the glyph sheet, Design and Lettering their PNG export at 2x, 3D its own (app-mode3d.js).
const essCanvasBlob = (c, empty) => c ? new Promise(r => c.toBlob(r, 'image/png')) : Promise.reject(new Error(empty));
function essGrabPNG(scale) {      // exportPNG's download caught as a blob
  return new Promise((resolve, reject) => {
    const mine = essGrab = { resolve, reject }; essCaught = false;
    const none = err => { if (essGrab === mine) { essGrab = null; reject(err || new Error('Nothing to export')); } };
    expInside = !!EXP;                  // (the PNG is a step of this file: app-export.js)
    Promise.resolve(exportPNG(scale)).then(() => none(), none);
  });
}
defineMode('font', { picture: () => essCanvasBlob(essGlyphSheet(), 'Draw at least one glyph first'), quickExport: () => exportFont() });
defineMode('design', { picture: scale => essGrabPNG(boardToExport() ? 1 : scale), quickExport: () => exportPNG(boardToExport() ? 1 : 2) });      // (an artboard: at its own pixel size)
defineMode('lettering', { picture: scale => essGrabPNG(scale), quickExport: () => exportPNG(2) });
function* essPictureSteps(scale = 2) {
  if (designing() && (yield mediaAllReady()) < 0) throw new Error('Some pictures are still loading: try again in a moment');      // (none left out of the picture)
  return yield modeHook('picture', scale);
}
function essPicture(scale) { return expRun(() => essPictureSteps(scale)); }
const essBlobImage = blob => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(blob); });

/* ----- 3 Save as ----- */
function essSaveAs() {
  const bare = v => v.replace(/\.typegen(\.json)?$/i, '').replace(/[\\/:*?"<>|]+/g, '').trim();
  askText({ text: 'Save project as', value: fileBase(), ok: 'Save', note: 'A file name, without  \\ / : * ? " < > |', check: v => (bare(v) ? '' : 'A file name needs a letter or a number') }, v => saveProject(bare(v)));      // (its ending: which form the project takes)
}

/* ----- 6-8 exports ----- */
function essQuickExport() { return modeHook('quickExport'); }      // Ctrl E: each mode's `quickExport` hook
function essExportAs(type, ext) { return expRun(function* () {
  try {
    const bd = designing() && boardToExport(), name = (bd ? boardFileName(bd) : fileBase()) + '.' + ext;      // (an artboard's file has its name, as its PNG)
    const white = designing() && font.design.bg && font.design.bg !== 'transparent' ? font.design.bg : '#ffffff', img = yield essBlobImage(yield* essPictureSteps(2));
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    if (type === 'image/jpeg') { g.fillStyle = white; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, 0, 0);
    URL.revokeObjectURL(img.src);
    const b = yield expBlob(c, type, 0.92);
    if (!b) return toast('Could not export: a picture on the canvas blocks it');
    if (b.type !== type) return toast(`This browser cannot write ${ext.toUpperCase()} files`);
    const pb = bd && boardPrint(bd);      // (an artboard with a print size: its dpi in the JFIF header, app-boards.js)
    if (pb && type === 'image/jpeg') return download(new Blob([TGPrintMeta.jpegDpi(new Uint8Array(yield b.arrayBuffer()), pb.dpi)], { type }), name, type), toast(`Exported ${c.width} × ${c.height} px at ${pb.dpi} dpi to ${name}`);
    download(b, name, type);
    toast(`Exported ${c.width} × ${c.height} px to ${name}`);
  } catch (err) { toast(err && err.message || 'Draw something before exporting'); }
}); }

/* ----- 9 copy picture, 10 print ----- */
// why there is no picture, in the words of what was asked for: it is an export's message (essGrabPNG)
const essWhy = (err, verb, ing) => ((err && err.message) || '').replace(/ before exporting$/, ' before ' + ing).replace(/^(Could not|Nothing to) export/, '$1 ' + verb);
function essCopyPicture() { return expRun(function* () {
  try {
    const blob = yield* essPictureSteps(2);
    yield navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Picture copied to the clipboard');
  } catch (err) { const why = essWhy(err, 'copy', 'copying'); toast(!why ? 'Could not copy the picture' : /^(Draw|Nothing|Could not copy)/.test(why) ? why : 'Could not copy: ' + why); }
}); }
function essPrint() { return expRun(function* () {
  try {
    const blob = yield* essPictureSteps(2), url = URL.createObjectURL(blob), dpi = TGPrintMeta.pngReadDpi(new Uint8Array(yield blob.arrayBuffer()));      // (dpi: an artboard with a print size comes out that size on paper)
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.append(f);
    const d = f.contentDocument;
    d.open(); d.write(`<!doctype html><title>${fileBase()}</title><style>@page{margin:12mm}html,body{margin:0}img{display:block;max-width:100%;max-height:100vh;object-fit:contain;margin:auto}</style><img>`); d.close();
    const img = d.querySelector('img');
    img.onload = () => {
      if (dpi) img.style.width = +(img.naturalWidth / dpi * 25.4).toFixed(2) + 'mm';
      f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 1000);
    };
    img.src = url;
  } catch (err) { toast(essWhy(err, 'print', 'printing') || 'Nothing to print'); }
}); }

/* ----- 11 full screen ----- */
function essFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => toast('Full screen is not allowed here'));
}

/* ----- 12-14 snapshots (IndexedDB typegen-snapshots): manual ones kept up to 20, automatic ones up to 5 ----- */
const ESS_SNAP_MAX = { manual: 20, auto: 5 };
let essDB = null;
function essSnapDB() {
  if (essDB) return essDB;
  essDB = new Promise((res, rej) => {
    const q = indexedDB.open('typegen-snapshots', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('snaps', { keyPath: 'id', autoIncrement: true });
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
  return essDB;
}
async function essSnapTx(mode, fn) {
  const db = await essSnapDB();
  return new Promise((res, rej) => { const t = db.transaction('snaps', mode), s = t.objectStore('snaps'); const out = fn(s); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); });
}
const essSnapList = () => essSnapTx('readonly', s => s.getAll()).then(a => (a || []).sort((x, y) => y.t - x.t));
// the one taken last, by its id, or how many there are: without reading them all (25 projects can be hundreds of megabytes)
const essSnapNewest = () => essSnapTx('readonly', s => s.openKeyCursor(null, 'prev')).then(c => (c ? c.key : null), () => null);
async function essSnapshot(kind = 'manual', quiet = false) {
  try {
    const data = projectText();
    const list = await essSnapList();
    if (kind === 'auto' && list.find(x => x.kind === 'auto')?.data === data) return;      // nothing changed since the last backup
    await essSnapTx('readwrite', s => s.add({ t: Date.now(), kind, mode: font.mode, name: (font.name || '').trim() || 'Untitled', data }));
    const old = (await essSnapList()).filter(x => x.kind === kind).slice(ESS_SNAP_MAX[kind]);
    if (old.length) await essSnapTx('readwrite', s => old.forEach(x => s.delete(x.id)));
    if (!quiet) toast('Snapshot taken');
  } catch (err) { if (!quiet) toast('Could not take a snapshot: storage is unavailable'); }
}
async function essSnapMenu(x, y) {
  let list = [];
  try { list = await essSnapList(); } catch (err) { return toast('Snapshots are unavailable: storage is off'); }
  if (!list.length) return toast('No snapshots yet: File › Take snapshot (Ctrl Alt S)');
  const when = t => new Date(t).toLocaleString(undefined, { ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }), month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  openPop([
    ...list.map(sn => ({ label: `${when(sn.t)}  ·  ${sn.name}  ·  ${sn.mode}${sn.kind === 'auto' ? '  (auto)' : ''}`, run: () => {
      try { openProject(sn.data, {}); toast('Snapshot restored (Undo brings the previous state back)'); } catch (err) { toast('That snapshot could not be read'); }
    } })),
    'sep',
    { label: 'Delete all snapshots', run: async () => { if (!await askDialog({ text: 'Delete every snapshot? This cannot be undone.', yes: 'Delete all', no: 'Keep them' })) return; await essSnapTx('readwrite', s => s.clear()); toast('Snapshots deleted'); } },
  ], x, y);
}
// the work another window kept, before this one's takes its place: one snapshot for each 5 minutes of it, always the last it
// had (they are automatic ones, of which 5 stay)
let essOther = null;                    // { t, id: a promise of the snapshot's }
async function essKeepOther(data) {
  if (!essOther || performance.now() - essOther.t > 5 * 60e3) essOther = { t: performance.now(), id: Promise.resolve() };
  const o = essOther;
  o.id = o.id.then(async id => {
    try {
      const f = deserialize(data);
      return await essSnapTx('readwrite', s => s.put({ ...(id ? { id } : {}), t: Date.now(), kind: 'auto', mode: f.mode, name: ((f.name || '').trim() || 'Untitled') + ' (other window)', data }));
    } catch (err) { return id; /* no snapshots here */ }
  });
}
// the work kept from last time cannot be read: a new project would be written over it at once, so it goes to the snapshots
// first, as it is; where that fails nothing is kept over it
function essKeepUnread(data) {
  saveHold = true;
  essSnapTx('readwrite', s => s.add({ t: Date.now(), kind: 'manual', mode: 'as it was', name: 'Work that could not be opened', data })).then(() => {
    saveHold = false; if (savePending) scheduleSave();
    toast('Your last work could not be opened. It is kept as it was in File › Restore snapshot', 9000);
  }, () => toast('Your last work could not be opened. It is left as it is, so new work is not kept here: use File › Save project', 9000));
}
/* ----- work too big for localStorage ----- */
// It holds some 5 million characters; a design with one scanned model passes that, and then nothing done after was there at the
// next start. Such work is kept in the pictures' store instead, with a mark in localStorage that it is the latest (BIG_KEY: taken
// away when the work fits again).
const BIG_KEY = LS_KEY + '.big', BIG_ID = 'work:big', BIG = { on: false, next: null, why: null, busy: false, kept: null, other: null };      // (other: the other window's work being read, bigOther)
const bigThere = () => { try { return (BIG.on = !!localStorage.getItem(BIG_KEY)); } catch (e) { return false; } };
function bigSave(text, why) {
  BIG.next = text; BIG.why = why;
  if (BIG.busy) return;
  BIG.busy = true;
  (async () => {
    try {
      if (BIG.other) { await BIG.other; keepOther(); }
      while (typeof BIG.next === 'string') {
        const t = BIG.next;
        BIG.next = null;
        if (BIG.on && BIG.kept === t) continue;
        await mediaStore('readwrite', s => { const r = s.put({ work: t, t: Date.now() }, BIG_ID); if (s.transaction.commit) s.transaction.commit(); return r; });
        if (BIG.next === false) { await mediaStore('readwrite', s => s.delete(BIG_ID)); break; }      // (it fits localStorage again meanwhile)
        const mark = String(Date.now());
        try { localStorage.setItem(BIG_KEY, mark); } catch (e) {      // (no room for even that: what is there is older than what was just kept. Still none: it is put back, never lost for a mark that is not there)
          const old = localStorage.getItem(LS_KEY);
          localStorage.removeItem(LS_KEY);
          try { localStorage.setItem(BIG_KEY, mark); } catch (err) { if (old !== null) localStorage.setItem(LS_KEY, old); throw err; }
        }
        BIG.on = true; BIG.kept = t; saveFailed = false;
      }
    } catch (e) { saveNot(BIG.why); }
    BIG.next = null; BIG.busy = false;
  })();
}
// the work is in localStorage again
function bigOver() {
  if (BIG.busy) BIG.next = false;
  if (!BIG.on) return;
  BIG.on = false; BIG.kept = null;
  try { localStorage.removeItem(BIG_KEY); } catch (e) { /* storage off */ }
  Promise.resolve(BIG.other).then(() => { keepOther(); if (!BIG.on && !BIG.busy) return mediaStore('readwrite', s => s.delete(BIG_ID)); }).catch(() => {});
}
// for a reload that must lose nothing: true when t is kept, null while it is being stored, false when it cannot be
function bigNow(t, why) {
  if (BIG.on && BIG.kept === t) return true;
  if (saveFailed && !BIG.busy) { bigSave(t, why); return false; }
  bigSave(t, why);
  return null;
}
// at the start: the older work of localStorage is on show, nothing is saved over either until the last one is in
async function bigOpen() {
  saveHold = true;
  const end = appWait('Opening your last work…');
  let rec = null;
  try {
    rec = await mediaStore('readonly', s => s.get(BIG_ID));
    if (!rec || typeof rec.work !== 'string') throw new Error('not there');
    font = deserialize(rec.work); BIG.kept = rec.work;
    hist.length = 0; fut.length = 0; curCp = 65; designSel = null;
    setTool(designing() ? 'move' : 'pen');
    afterLoad();
  } catch (e) {
    end();
    if (rec && rec.work) return essKeepUnread(rec.work);      // (as unreadable work in localStorage)
    toast('Your last work could not be read from this browser. An older copy may be in File › Restore snapshot', 9000);
  }
  end();
  saveHold = false;
  if (savePending) scheduleSave();
}
// everything done is kept, or nothing more can be: for the desktop program, which asks before it closes or reloads (desktop/main.js)
window.typegenSettle = async () => {
  const till = performance.now() + 4000;
  if (savePending && !drag && !saveRisk()) saveWork();
  while ((BIG.busy || mediaComes.size) && performance.now() < till) await new Promise(r => setTimeout(r, 30));
  if (savePending && !saveRisk()) saveWork();      // (a picture that was still being stored: in now)
  while (BIG.busy && performance.now() < till) await new Promise(r => setTimeout(r, 30));
};
// another window kept its work there, or no longer does
function bigOther(on) {
  BIG.on = on; BIG.kept = null;
  if (!on) return;
  const p = BIG.other = mediaStore('readonly', s => s.get(BIG_ID)).then(r => { if (r && typeof r.work === 'string') otherWork = r.work; }).catch(() => {}).then(() => { if (BIG.other === p) BIG.other = null; });
}
let essBackedAt = 0;
setInterval(() => { if (essChanges !== essBackedAt && !/[?&]regress/.test(location.search)) { essBackedAt = essChanges; essSnapshot('auto', true); } }, 5 * 60e3);

/* ----- 15 undo history ----- */
// What a step did, told by the two states it lies between (what serialize kept): nothing is noted while working. a, b: before
// and after, parsed. → 'Moved “Square”', 'Drew on “Layer 1”', 'Drew “A”'…
const STEP_WORDS = [      // the first of these that changed names the step
  [['userMask'], 'Mask of'], [['fx', 'shadow', 'outline', 'material', 'growth', 'adj', 'relight', 'plane', 'behind', 'depthOff'], 'Effects of'], [['text'], 'Typed in'], [['spans', 'family', 'style', 'weight', 'italic', 'size', 'tracking', 'leading', 'align', 'dir', 'fit'], 'Type of'],
  [['adjust'], 'Settings of'], [['media', 'smart'], 'Contents of'], [['shape', 'vec', 'wild', 'scene', 'tzLook', 'tzThreads'], 'Changed'], [['w', 'h', 'bw', 'bh'], 'Resized'], [['rot', 'skx', 'sky', 'warp', 'mesh', 'flipX', 'flipY'], 'Transformed'],
  [['color', 'paint', 'fill'], 'Coloured'], [['stroke'], 'Stroke of'], [['x', 'y'], 'Moved'], [['opacity'], 'Opacity of'], [['blend'], 'Blend mode of'], [['clip'], 'Clipping of'], [['group'], 'Grouped'], [['name'], 'Renamed']];
function essStepName(a, b) {
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y), q = l => `“${l.name || 'Layer'}”`, some = (word, ls) => (ls.length === 1 ? `${word} ${q(ls[0])}` : `${word} ${ls.length} layers`);
  const A = (a.design && a.design.layers) || [], B = (b.design && b.design.layers) || [], was = new Map(A.map(l => [l.id, l])), now = new Map(B.map(l => [l.id, l]));
  const more = B.filter(l => !was.has(l.id)), less = A.filter(l => !now.has(l.id));
  if (more.length && !less.length) return more.some(l => (l.strokes || []).length) && more.length === 1 ? some('Drew on', more) : some('New', more);
  if (less.length && !more.length) return some('Deleted', less);
  if (more.length) return some('Changed', more);
  const word = (x, y) => {
    const n = l => (l.strokes || []).length + (l.paths || []).length;
    if (!same([x.strokes, x.paths], [y.strokes, y.paths])) return n(y) > n(x) ? 'Drew on' : n(y) < n(x) ? 'Erased on' : 'Changed';
    if (x.visible !== y.visible) return y.visible ? 'Showed' : 'Hid';
    if (x.locked !== y.locked) return y.locked ? 'Locked' : 'Unlocked';
    const w = STEP_WORDS.find(([keys]) => keys.some(k => !same(x[k], y[k])));
    return w ? w[1] : 'Changed';
  };
  const ch = B.filter(l => !same(was.get(l.id), l));
  if (ch.length) { const ws = new Set(ch.map(l => word(was.get(l.id), l))); return some(ws.size === 1 ? [...ws][0] : 'Changed', ch); }
  const D = a.design || {}, E = b.design || {}, nb = d => (d.boards || []).length;
  if (nb(D) !== nb(E)) return nb(E) > nb(D) ? 'New artboard' : 'Deleted an artboard';
  for (const [k, t] of [['boards', 'Artboard'], ['groups', 'Layer groups'], ['guides', 'Guides'], ['bg', 'Background'], ['swatches', 'Swatches'], ['swatchNames', 'Name of a swatch'], ['world', '3D light']]) if (!same(D[k], E[k])) return t;
  if (!same(A.map(l => l.id), B.map(l => l.id))) return 'Order of layers';
  const cps = [...new Set([...Object.keys(a.glyphs || {}), ...Object.keys(b.glyphs || {})])].filter(c => !same((a.glyphs || {})[c], (b.glyphs || {})[c]));
  if (cps.length === 1) {
    const x = (a.glyphs || {})[cps[0]] || {}, y = (b.glyphs || {})[cps[0]] || {}, n = g => (g.strokes || []).length + (g.paths || []).length + (g.cells || []).length, t = '“' + (y.label || x.label || String.fromCodePoint(+cps[0])) + '”';
    return (n(y) > n(x) ? 'Drew ' : n(y) < n(x) ? 'Erased ' : 'Changed ') + t;
  }
  if (cps.length) return `Changed ${cps.length} glyphs`;
  if (!same(a.piece, b.piece)) {         // the word: what was typed, which letter was drawn, its material (five steps called Lettering said nothing)
    const x = a.piece || {}, y = b.piece || {}, n = L => (L ? (L.strokes || []).length + (L.paths || []).length : 0), Lx = x.letters || [], Ly = y.letters || [];
    if (x.text !== y.text) return y.text ? `Typed “${String(y.text).slice(0, 24)}”` : 'Cleared the word';
    const i = Ly.findIndex((L, k) => n(L) !== n(Lx[k])); if (i >= 0) return `${n(Ly[i]) > n(Lx[i]) ? 'Drew' : 'Erased'} “${Ly[i].ch}”`;
    if (!same(x.material, y.material)) return 'Material of the word';
    const mv = Ly.filter((L, k) => Lx[k] && !same([L.x, L.y, L.rot, L.sx, L.sy, L.kern], [Lx[k].x, Lx[k].y, Lx[k].rot, Lx[k].sx, Lx[k].sy, Lx[k].kern])); if (mv.length && x.spacing === y.spacing) return mv.length === 1 ? `Moved “${mv[0].ch}”` : 'Moved letters';
    return x.spacing !== y.spacing ? 'Spacing of the word' : x.family !== y.family ? 'Guide font' : 'Lettering';
  }
  for (const [k, t] of [['scene3d', '3D scene'], ['style', 'Typeface style'], ['metrics', 'Font lines'], ['brushes', 'Brush'], ['name', 'Project name'], ['fx', 'Typeface effects'], ['volume', 'Typeface effects']]) if (!same(a[k], b[k])) return t;
  return 'Change';
}
// the names of the steps back from now (list: states, the nearest first; the first is now), or forward; of big work as many as
// are read in a moment, the rest 'Change'
function essStepNames(list, back) {
  const out = []; let room = 3e7, a = null;
  for (let i = 0; i < list.length; i++) {
    room -= list[i].length;
    let s = null; try { s = room > 0 ? JSON.parse(list[i]) : null; } catch (e) { /* no name for it */ }
    if (i) out.push(a && s ? (back ? essStepName(s, a) : essStepName(a, s)) : 'Change');
    a = s;
  }
  return out;
}
function essHistoryMenu(x, y) {
  if (!hist.length && !fut.length) return toast('Nothing in the history yet');
  const items = [], here = serialize(), on = essStepNames([here, ...fut.slice(-15).reverse()], false), off = essStepNames([here, ...hist.slice(-30).reverse()], true);
  // (each by what it did, with how far a click on it goes: 'Undo 2 steps' said nothing about where that was)
  for (let i = Math.min(fut.length, 15); i >= 1; i--) items.push({ label: on[i - 1], kbd: `redo ${i}`, run: () => { for (let k = 0; k < i; k++) redo(); } });
  items.push({ label: 'Now', checked: true, disabled: true, run: () => {} });
  for (let i = 1; i <= Math.min(hist.length, 30); i++) items.push({ label: off[i - 1], kbd: `undo ${i}`, run: () => { for (let k = 0; k < i; k++) undo(); } });
  if (hist.length > 30) items.push({ label: `Back to the oldest step (${hist.length})`, run: () => { for (let k = hist.length; k > 0; k--) undo(); } });
  openPop(items, x, y);
}

/* ----- 16-18 font mode glyph tools ----- */
function essParseChar(v) {
  v = (v || '').trim();
  const hex = v.match(/^(?:u\+|0x|\\u)?([0-9a-f]{4,6})$/i);
  if (hex && v.length >= 4) return parseInt(hex[1], 16);
  return v ? v.codePointAt(0) : null;
}
function essEnsureGlyph(cp) {
  if (font.glyphs[cp]) return false;
  font.glyphs[cp] = newGlyph(cp);
  buildGlyphPanel();
  return true;
}
function essGoTo() {
  if (!inFont()) return toast('Go to character works in font mode');
  askText({ text: 'Go to character', ok: 'Go', note: 'Type it, or its code, e.g. U+00E9', check: essCharBad }, v => {
    const cp = essParseChar(v);
    if (essEnsureGlyph(cp)) scheduleSave();
    selectGlyph(cp);
  });
}
const essCharBad = v => { const cp = essParseChar(v); return cp >= 32 && cp <= 0x10ffff ? '' : 'That is not a character that can be drawn'; };      // (control characters: the loader keeps none)
function essDuplicateGlyph() {
  if (!inFont()) return;
  const g = G();
  if (isEmpty(g)) return toast('This glyph is empty');
  askText({ text: `Copy “${tileName(curCp)}” to which character?`, ok: 'Copy', note: 'Type it, or its code, e.g. U+00E9', check: v => essCharBad(v) || (essParseChar(v) === curCp ? 'That is the character it is copied from' : '') }, v => {
    const cp = essParseChar(v), full = font.glyphs[cp] && !isEmpty(font.glyphs[cp]);
    if (!full) return essCopyGlyph(g, cp);
    askDialog({ text: `“${String.fromCodePoint(cp)}” already has a drawing. Replace it?`, yes: 'Replace', no: 'Keep it' }).then(ok => { if (ok) essCopyGlyph(g, cp); });
  });
}
function essCopyGlyph(g, cp) {
  checkpoint();
  const label = font.glyphs[cp]?.label;
  font.glyphs[cp] = { adv: g.adv, cells: new Set(g.cells), strokes: JSON.parse(JSON.stringify(g.strokes)), paths: JSON.parse(JSON.stringify(g.paths)), ...(label ? { label } : {}) };
  buildGlyphPanel();
  selectGlyph(cp);
  fontChanged();
  toast(`Copied to "${String.fromCodePoint(cp)}"`);
}
function essCentreGlyph() {
  if (!inFont()) return;
  const g = G(), ink = glyphInkBox(), b = ink ? { x0: ink[0], x1: ink[2] } : glyphInkBounds(g);      // (as drawn)
  if (!b) return toast('This glyph is empty');
  const dc = Math.round((g.adv - (b.x1 - b.x0)) / 2 - b.x0);
  if (!dc) return toast('Already centred');
  finishPen(); sel = null;
  checkpoint();
  shiftGlyph(g, dc, 0);
  syncGlyphUI(); glyphChanged();
}

/* ----- 19 glyph sheet ----- */
function essGlyphSheet() {
  const cps = Object.keys(font.glyphs).map(Number).filter(cp => cp !== 32 && !isEmpty(font.glyphs[cp])).sort((a, b) => a - b);
  if (!cps.length) return null;
  const m = font.metrics, s = font.style, tan = slantTan(), ppu = 8, pad = 14, lab = 16, most = rows() * 1.5;
  // a cell takes in the ink of every glyph, not its box alone (a swash was cut off at the cell's edge)
  const b = [0, -m.ascent, Math.max(...cps.map(cp => font.glyphs[cp].adv)) * s.width, m.descent];
  for (const cp of cps) svgGlyphBox(b, cp, 0, 0);
  b[0] = Math.max(b[0], -most); b[1] = Math.max(b[1], -m.ascent - most); b[2] = Math.min(b[2], most * 3); b[3] = Math.min(b[3], m.descent + most);
  const cellW = Math.ceil((b[2] - b[0]) * ppu) + pad * 2, base = pad - b[1] * ppu;
  const cellH = Math.ceil((b[3] - b[1]) * ppu) + pad * 2 + lab, cols = Math.min(cps.length, Math.max(4, Math.floor(1600 / cellW))), head = 48;
  const c = document.createElement('canvas');
  const g = c.getContext('2d'), title = (font.name || 'Untitled').trim(), titleFont = '600 20px system-ui, sans-serif';
  g.font = titleFont;
  c.width = Math.max(cols * cellW, Math.ceil(Math.min(1600, g.measureText(title).width)) + pad * 2); c.height = head + Math.ceil(cps.length / cols) * cellH;      // (the name is not cut off when there are few glyphs)
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#111'; g.font = titleFont; g.fillText(title, pad, 30);
  g.fillStyle = '#888'; g.font = '12px system-ui, sans-serif'; g.fillText(`${cps.length} glyph${cps.length > 1 ? 's' : ''}`, pad, 44);
  cps.forEach((cp, i) => {
    const x = (i % cols) * cellW, y = head + Math.floor(i / cols) * cellH;
    g.strokeStyle = '#e6e6e6'; g.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
    g.strokeStyle = '#f0c0c0'; g.beginPath(); g.moveTo(x + 4, Math.round(y + base) + 0.5); g.lineTo(x + cellW - 4, Math.round(y + base) + 0.5); g.stroke();
    g.save();
    g.translate(x + pad - b[0] * ppu, y + base);
    g.scale(ppu, ppu); g.transform(s.width, 0, -tan, 1, 0, 0);
    g.fillStyle = '#111'; g.fill(gpath(cp).p, 'nonzero');
    g.restore();
    g.fillStyle = '#777'; g.font = '11px system-ui, sans-serif';
    g.fillText(`${tileName(cp)}  ${cpLabel(cp)}`, x + 6, y + cellH - 6);
  });
  return c;
}
function essExportSheet() {
  const c = essGlyphSheet();
  if (!c) return toast('Draw at least one glyph first');
  c.toBlob(b => { download(b, fileBase() + '-glyphs.png', 'image/png'); toast(`Exported ${c.width} × ${c.height} px to ${fileBase()}-glyphs.png`); }, 'image/png');
}

/* ----- 20 project statistics ----- */
function essStats() {
  const kb = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  const gs = Object.values(font.glyphs).filter(g => !isEmpty(g));
  const strokes = gs.reduce((n, g) => n + g.strokes.length + g.paths.length, 0);
  const ls = font.design.layers || [];
  const lines = [
    `Project: ${(font.name || 'Untitled').trim()}`,
    `Font: ${gs.length} drawn glyph${gs.length === 1 ? '' : 's'}, ${strokes} strokes and outlines`,
    `Design: ${ls.length} layers (${ls.filter(l => l.kind === 'ink').length} ink, ${ls.filter(l => l.kind === 'media').length} pictures, ${ls.filter(l => l.kind === 'text').length} text), ${(font.design.boards || []).length} artboards`,
    `Lettering: ${font.piece.text ? '“' + font.piece.text + '”' : 'no word yet'}`,
    `Brushes: ${font.brushes.length}`,
    `Undo steps: ${hist.length} back, ${fut.length} forward`,
    `Size: ${kb(serialize().length)}`,
    essDirty ? 'Changed since the last project save' : 'No changes since the last project save',
  ];
  const d = document.createElement('dialog');
  d.className = 'ask psd-report';
  d.innerHTML = '<form method="dialog"><p>Project statistics</p><ul></ul><div class="dlg-actions"><button class="primary">Close</button></div></form>';
  for (const t of lines) d.querySelector('ul').append(Object.assign(document.createElement('li'), { textContent: t }));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

/* ----- Scale design: every layer, artboard and guide made bigger or smaller together ----- */
// For a design whose parts came out far too big (a 3D frame made while zoomed far out gives the photo dropped on it
// that size, and Fit then zooms out so far that every new box is as big): one undo step, about the origin, then Fit.
// The percent offered first puts the first stretched picture back to its own pixel size.
function essScaleSuggest() {
  for (const l of font.design.layers) {
    if (l.kind !== 'media' || l.media.type !== 'image' || !(l.w > 0)) continue;
    const k = l.media.pw / Z100 / l.w;
    if (Math.abs(k - 1) > 0.02) return k;
  }
  return 0.5;
}
const essPct = k => +(k * 100).toPrecision(4);
function essScaleDesign() {
  if (!designing()) return;
  const num = v => parseFloat(v.replace(',', '.').replace('%', ''));
  askText({ text: 'Scale the whole design to what percent? Every layer, artboard and guide goes with it.', value: essPct(essScaleSuggest()), unit: '%', ok: 'Scale', note: essScaleSuggest() !== 0.5 ? 'This size puts your picture back to its real pixel size' : '50 halves it, 200 doubles it',
    check: v => (num(v) > 0 ? '' : 'Type a percent above 0, e.g. 50') }, v => {
    const pct = num(v);
    if (pct === 100) return;            // (the size it has)
    checkpoint();
    scaleDesign(pct / 100);
    fitView(); draw(); layersSoon(); scheduleSave();
    toast(`Design scaled to ${essPct(pct / 100)}%`);
  });
}
// k times the size, about the origin: places, sizes, stroke widths, text sizes and spacing in units, warps, layout grids
// (kept to six figures however small it gets: to a thousandth of a unit, a design scaled to 1 % and back lost its thin lines)
function scaleDesign(k) {
  const d = font.design, r3 = v => +(v * k).toPrecision(6), at = (x, y) => [x * k, y * k];
  for (const b of d.boards || []) {
    Object.assign(b, { x: r3(b.x), y: r3(b.y), w: clamp(r3(b.w), 1 / Z100, 4000), h: clamp(r3(b.h), 1 / Z100, 4000) });
    const L = b.layout;
    if (L) { L.colGut = r3(L.colGut); L.rowGut = r3(L.rowGut); L.m = L.m.map(r3); if (L.base) { L.base = r3(L.base); L.baseOff = r3(L.baseOff || 0); } }
  }
  for (const g of d.guides || []) g.at = r3(g.at);
  for (const l of d.layers) {
    if (l.kind === 'ink') {
      const tw = typeof tzOn === 'function' && tzOn(l) ? tzGrid(l) : 0, tw2 = tw ? tzR6(tw * k) : 0;      // (a Tatreez piece: its grid scaled, each stitch kept in its cell: app-tatreez.js)
      l.strokes = l.strokes.map(st => (tw2 > 0 && tzIs(st) ? tzScaled(st, tw, tw2) : { ...st, pts: st.pts.map(r3), ...(st.w != null ? { w: r3(st.w) } : {}) }));
      l.paths = l.paths.map(pt => ({ ...pt,
        ...(pt.seed ? { seed: at(pt.seed[0], pt.seed[1]) } : {}),
        ...(pt.paint ? { paint: pt.paint.map(st => ({ ...st, pts: st.pts.map(q => at(q[0], q[1])), ...(st.w != null ? { w: r3(st.w) } : {}) })) } : {}),
        ...(pt.grow ? { grow: growTagMap(pt.grow, at) } : {}),
        nodes: pt.nodes.map(n => ({ ...n, x: r3(n.x), y: r3(n.y), ix: r3(n.ix), iy: r3(n.iy), ox: r3(n.ox), oy: r3(n.oy) })) }));
      delete l._tc;
      designCache.delete(l);
      continue;
    }
    if (!isBox(l)) continue;
    l.x = r3(l.x); l.y = r3(l.y);
    if (l.kind === 'text') {
      l.size = Math.round(l.size * k * 10000) / 10000;
      if (l.bw) l.bw = r3(l.bw);
      if (l.bh) l.bh = r3(l.bh);
      for (const key of TEXT_UNITS) if (l[key] != null && Number.isFinite(+l[key])) l[key] = r3(+l[key]);
    } else { l.w = r3(l.w); l.h = r3(l.h); }
    if (warpOf(l)) l.warp = l.warp.map(r3);      // (distort corners are kept in units)
  }
}

/* ----- the menus: app-ui.js menuItems() splices these in ----- */
function essentialsMenu(name) {
  const font_ = inFont();
  const at = () => { const r = $('#menuBar [data-menu="' + name + '"]')?.getBoundingClientRect(); return r ? [r.left + 40, r.bottom + 40] : [200, 120]; };
  return {
    fileSave: [
      { label: 'Save project as…', kbd: 'Ctrl Shift S', run: essSaveAs },
      { label: 'Take snapshot', fold: 'Snapshots', kbd: 'Ctrl Alt S', run: () => essSnapshot('manual') },
      { label: 'Restore snapshot…', fold: 'Snapshots', run: () => setTimeout(() => essSnapMenu(...at()), 0) },
    ],
    fileExport: [
      !font_ && { label: 'Export JPEG', fold: 'More formats', run: () => essExportAs('image/jpeg', 'jpg') },
      !font_ && { label: 'Export WebP', fold: 'More formats', run: () => essExportAs('image/webp', 'webp') },
      font_ && { label: 'Export glyph sheet (PNG)', fold: 'More formats', run: essExportSheet },
      { label: 'Copy picture', inline: 'Picture', short: 'Copy', kbd: 'Ctrl Shift C', run: essCopyPicture },
      { label: 'Print…', inline: 'Picture', short: 'Print…', run: essPrint },
    ],
    edit: [
      { label: 'History…', disabled: !hist.length && !fut.length, run: () => setTimeout(() => essHistoryMenu(...at()), 0) },
      designing() && { label: 'Scale design…', run: essScaleDesign },
      font_ && { label: 'Clear glyph', kbd: 'Del', disabled: isEmpty(G()), run: () => runAct('clear') },
      font_ && 'sep',
      font_ && { label: 'Go to character…', kbd: 'Ctrl G', run: essGoTo },
      font_ && { label: 'Next empty glyph', kbd: 'Shift .', run: nextEmptyGlyph },
      font_ && { label: 'Duplicate glyph to…', disabled: isEmpty(G()), run: essDuplicateGlyph },
      font_ && { label: 'Centre glyph in its width', disabled: isEmpty(G()), run: essCentreGlyph },
    ],
    view: [
      { label: 'Full screen', inline: 'Screen', short: 'Full screen', kbd: 'F11', checked: !!document.fullscreenElement, run: essFullscreen },
    ],
    help: [
      { label: 'Project statistics', run: essStats },
      { label: 'Photoshop file report…', disabled: !PSD_REPORT, run: psdReport },
    ],
  }[name]?.filter(Boolean) || [];
}

/* ----- keys (capture: before app-ui.js reads Ctrl S as a plain save) ----- */
window.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (e.key === 'F11') { e.preventDefault(); return essFullscreen(); }
  if (!mod) return;
  if (document.querySelector('dialog[open]')) return;
  const inField = e.target.matches?.('input, select, textarea, [contenteditable="true"]');      // (the project's own keys work from a field too, e.g. the word of Lettering: no field has a use for them)
  const run = f => { e.preventDefault(); e.stopImmediatePropagation(); if (typeof closeMenu === 'function') closeMenu(); f(); };
  if (k === 's' && e.shiftKey && !e.altKey) return run(essSaveAs);
  if (k === 's' && e.altKey) return run(() => essSnapshot('manual'));
  if (k === 'o' && !e.shiftKey && !e.altKey) return run(() => $('#fileIn').click());
  if (k === 'n' && e.altKey) return run(newDesignCanvas);
  if (k === 'e' && !e.shiftKey && !e.altKey && !(designing() && (msIds().length > 1 || currentGroup()))) return run(essQuickExport);      // (several layers or a group selected: Ctrl E merges them, app-groups.js)
  if (inField) return;
  if (k === 'c' && e.shiftKey && !e.altKey) return run(essCopyPicture);
  if (k === 'g' && !e.shiftKey && !e.altKey && inFont()) return run(essGoTo);
}, true);
