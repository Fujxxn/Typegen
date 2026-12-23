/* ============================================================
   Brush locks: snapshots, hashing and engine instances.
   Loaded after brushes.js and helpers.js, before app.js.
     Locks.hash(str)        -> 16 lowercase hex chars (see below)
     Locks.takeSnapshot()   -> { engine: { id, src }, helpers: { src }, data: { id, json } }
     Locks.build(spec)      -> an engine instance built from frozen source (its own closure state)
     Locks.live()           -> the page's own engine (current TGBrush, live helpers, reads its data from window)
   A frozen engine reads its seed data from the snapshot (h.data); the live one reads window, as before.

   Lock table (Task 9). font.locks = { [lockKey]: { engine: <engine id>, data: <data id> } }; a missing key = unlocked.
     Locks.attach(getFont, { ribDefault })  app.js calls it once: getFont() returns the font in use (it is replaced on
                            load / undo), ribDefault is app.js's default ui.ribStyle (for ribcage strokes with no sty).
     Locks.keyOf(st, brushes, ribDefault?) -> lock key of a stroke ('<brushId>', '<id>|<sigil style>', '<id>|<rib style>'),
                            null for a stroke without a brush. A ribcage stroke with no sty keys by its brush's ribs node
                            `style` param (what draws); ribDefault (then attach's, then 'claws') only if that is unset.
     Locks.allKeys(brushes) -> every key the brushes can produce (a brush with a flow node: blade, precise and every
                            SIGIL_STYLES style; with a ribs node: claws, bands, spines, mixed; else its id).
     Locks.current()        -> the current snapshot (takeSnapshot, taken once per page load)
     Locks.lockAll(font)    -> locks every key of allKeys(font.brushes) missing from font.locks to the current snapshot
                            (creates font.locks if absent: the migration of a project saved before locks). Only adds.
                            Returns the number of keys added. Safe to call often (app.js: afterLoad and serialize).
     Locks.lock(key) / unlock(key) / differs(key)  on the attached font. differs: locked to another snapshot than current.
     Locks.put(snap) -> Promise<bool>  stores a snapshot (takeSnapshot shape) in memory and in IndexedDB
     Locks.get(id)   -> Promise<{ engine: { src, helpersSrc } | null, data: json | null }>  read from IndexedDB only
     Locks.engineFor(engineId, dataId) -> engine | null   built from a stored snapshot held in memory, cached by id pair;
                            null when the source is not in memory (yet) or the build throws.
     Locks.preload(font) -> Promise  loads from IndexedDB into memory every snapshot font.locks uses (startup is never
                            blocked on it: until it resolves, engineFor returns null for those ids)
     Locks.embed(font)   -> { engines: { [id]: src }, helpers: { [id]: helpersSrc }, data: { [id]: json } } for ids in use
     Locks.importEmbedded(o) -> Promise<bool>  takes a project object's engines / helpers / data, checks each id against
                            its hash (a mismatch is skipped), keeps them in memory at once and writes them to IndexedDB
                            (an engine already here, in memory or IndexedDB, is never replaced)
     Locks.cleanLocks(v, applied) -> a lock table read from a file, with every key and id checked, then applyForks(table, applied)
     Locks.cleanTable(v)    -> the same check with no forks applied (what the disk mirror posts: the table as it draws)
     Locks.cleanApplied(v)  -> font.forksApplied read from a file ({ [lockKey]: fork id }, checked)
     Locks.draw(input, { brain(data) }) -> drawGlyph output, each stroke drawn by its own engine (Task 10; see draw below)
     Locks.warnings         -> Set of lock keys drawn live because their frozen engine is missing or failed (padlock warning)
     Locks.dataOf(dataId)   -> the parsed data snapshot (cached), null if not in memory
     Locks.band(spec, v)    -> a raw param kept inside the safety band around its node range (see band below)
     Locks.builds()         -> how many engine instances were built from source;  Locks.pending() -> a preload is running
     Locks.attach(.., { onLoaded })  onLoaded() runs when a preload brought snapshots in (or a stroke drew live meanwhile)
   Locks.onChange(fn) -> off()  fn() runs (once per turn) when diskStatus changes or Locks.warnings gains / loses a key (padlock UI, Task 13)
   Locks.forked(key) -> bool  the key is locked to a private fork copy;  Locks.unlockedList(font) -> [key]  keys the user unlocked
     (font.unlocked: lockAll never locks them again, so an unlock survives autosave, undo and a project file; lock() takes a key out)
   Locks.unknownEmbedded(o) -> Promise<[id]>  engine ids a project file embeds that are not known here (memory, IndexedDB, engines/):
     the app asks before trusting them; Locks.importEmbedded(o, { skip: ids }) leaves those out
     Locks._setLiveForTest(engine | null)  test only: swap the live engine
     Locks.storage() -> Promise<'ok' | 'unavailable'>;  Locks.wipe() -> Promise  (tests: delete the database and memory)
   Forks (Task 12): engines/forks.js = window.TG_FORKS = { '<lockKey>': { from: <snapshot id>, to: 'fork-<name>' } }, made by
     `python autoupdate.py --fork <lockKey>`. Locks.applyForks(table, applied) (run by cleanLocks on every load and by lockAll)
     sets table[key].engine = to where it is === from (data id kept), ONCE per fork: font.forksApplied = { [key]: to } records it
     (grow-only, saved like font.unlocked) and a key already recorded with that `to` is skipped. lock(key) / unlock(key) record
     the key's current fork too, so a key the user locked or unlocked on purpose is never moved back onto that fork; a later
     --fork makes a new `to`, which applies once. The mirror sends forksApplied too (engines/forks-applied.json), so --fork and
     the rig's --as-locked can tell whether a key is really on its fork. A fork id matches /^fork-[a-z0-9-]{1,59}$/; its file
     engines/<id>.js is real code, window.TGEngines['<id>'] = { id, engine: function (h) {...}, helpers: function () {...} },
     taken by preload with src = engine.toString() (no hash) and never POSTed to the disk endpoint. differs(key) is true for a
     forked key (it is not the current engine). embed() carries a fork under its fork id; importEmbedded stores a fork under its
     fork id but never over one already here (memory, engines/ or IndexedDB), and never replaces a 16-hex engine already here.
   Disk mirror (Task 11; autoupdate.py serves it on http://127.0.0.1:47321, see its header for the files):
     Locks.syncToDisk() -> Promise<bool>  posts the lock table as it draws (no forks applied) and font.forksApplied (POST /locks)
                            and every engine / data snapshot in use that the disk lacks (GET /have, POST /engine). Fire-and-
                            forget: called after lock / unlock / lockAll changes, when a preload starts and again when it brought
                            anything in; never throws, never blocks drawing; runs one at a time.
     Locks.diskStatus       'synced' | 'not synced to disk'  (the last sync worked / anything else, Python not running included)
     Locks.setDisk(url|null) point the mirror elsewhere (tests) or switch it off. A page opened with ?regress has it off.
   preload looks for each missing snapshot in engines/<id>.js (engines/<dataId>.data.js) with a <script> tag first, then
   IndexedDB (one load per id, however many keys use it). The page's own current snapshot is taken from memory when a lock
   names it. What a file gives is checked against its hash like an embedded one; a mismatch is ignored.
   IndexedDB: database 'typegen-engines' (version 1), object stores 'engines' (engine id -> { src, helpersSrc }) and
   'data' (data id -> json string). Engine source and helpers source are kept together under the engine id, which
   hashes both. If IndexedDB is unavailable every write resolves false and every read empty; memory still works.
   ============================================================ */
// (A named factory, so its source text can be handed to the picture worker - app-pvwork.js - which makes its own Locks
//  from it and routes each stroke to its engine with this same code. The page's Locks is made once, at the end.)
window.TGLocks = function () {
  'use strict';

  /* hash: cyrb53's mixing, with the full 64 bits kept (cyrb53 itself keeps 53).
     Input: the string's UTF-16 code units (str.charCodeAt(i)), no UTF-8 encoding. All arithmetic is 32-bit
     (Math.imul = low 32 bits of the product; >>> is the unsigned shift; ^ is xor on 32 bits).
       h1 = 0xdeadbeef, h2 = 0x41c6ce57
       for each code unit c:  h1 = imul(h1 ^ c, 2654435761);  h2 = imul(h2 ^ c, 1597334677)
       h1 = imul(h1 ^ (h1 >>> 16), 2246822507);  h1 ^= imul(h2 ^ (h2 >>> 13), 3266489909)
       h2 = imul(h2 ^ (h2 >>> 16), 2246822507);  h2 ^= imul(h1 ^ (h1 >>> 13), 3266489909)
       out = hex8(h2 >>> 0) + hex8(h1 >>> 0)      (each zero-padded to 8 lowercase hex digits; h2 first)
     The h2 line uses the h1 just computed on the line above. Pinned values are in _test/locks.test.js. */
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
    h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
    h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    const hex8 = v => (v >>> 0).toString(16).padStart(8, '0');
    return hex8(h2) + hex8(h1);
  }

  // The data the engine reads from window (brushes.js: DATA.<name>), in this order. SNAP_BRAIN_TRAINED is not read by
  // the engine itself (app.js hands the brain in through drawGlyph) but is kept with the snapshot for Snap locks.
  const DATA_KEYS = ['OUTLINE_SEEDS', 'RIB_SEEDS', 'SNAP_BRAIN_TRAINED', 'SIGIL_SEEDS'];

  function takeSnapshot() {
    const src = window.TGBrush.toString(), hsrc = window.TGHelpers.toString();
    const d = {};
    for (const k of DATA_KEYS) d[k] = window[k] === undefined ? null : window[k];
    const json = JSON.stringify(d);
    return { engine: { id: hash(src + hsrc), src }, helpers: { src: hsrc }, data: { id: hash(json), json } };
  }

  // build({ engineSrc, helpersSrc, data }) with data the parsed object; also takes a takeSnapshot() result as is.
  let BUILDS = 0;                     // engine instances built from source (Locks.builds(): the perf check counts them)
  // Ribcage on the graphics card (rib-gpu.js): every engine that has the setter gets the field provider, the live one
  // and frozen ones alike. An engine from before the setter has none and draws on the CPU as it always did.
  // Geometry nodes (geonodes.js) and the Wildstyle brush's nodes (wildstyle.js) are plugged into every engine here too: they only add node types an engine lacks, so
  // what an engine already draws never changes.
  // Faster engine parts (engine-fast.js): the heavy functions of an engine - this page's own, a frozen copy, a fork - hand
  // their work to one shared kit as the engine is built. Its stored source, its id and what it draws stay as they are.
  const fastOf = () => (typeof window !== 'undefined' && window.TGEngineFast) || null;
  const makeEngine = (src, helpers, data) => {
    const F = fastOf();
    if (F) try { return F.wire(new Function('return ' + F.patch(src))()({ ...helpers, data, fast: F.kit })); } catch (x) { console.warn('locks: engine-fast left out', x); }
    return new Function('return ' + src)()({ ...helpers, data });
  };
  const wire = e => {
    try { if (e && e.setRibField && typeof window !== 'undefined' && window.TGRibGpu) e.setRibField(window.TGRibGpu.field); } catch (x) { /* stays on the CPU */ }
    try { if (e && typeof window !== 'undefined' && window.TGGeoNodes) window.TGGeoNodes.install(e); } catch (x) { /* the engine's own nodes still draw */ }
    try { if (e && typeof window !== 'undefined' && window.TGWild) window.TGWild.install(e); } catch (x) { /* the Wildstyle brush's nodes (wildstyle.js) are missing: it draws nothing */ }
    try { if (e && typeof window !== 'undefined' && window.TGTatreez) window.TGTatreez.install(e); } catch (x) { /* the Tatreez brush's node (tatreez.js) is missing: it draws nothing */ }
    try { if (e && typeof window !== 'undefined' && window.TGArtBrush) window.TGArtBrush.install(e); } catch (x) { /* Shape along stroke (artbrush.js) is missing: a brush using it draws nothing */ }
    // Ribwork (ribwork.js) adds its node and routes Ribcage's Loop strokes (any style but Bands) through it, in every
    // engine, frozen ones too: the user chose to have old Ribcage strokes redraw as Ribwork.
    try { if (e && typeof window !== 'undefined' && window.TGRibwork) window.TGRibwork.install(e); } catch (x) { /* Ribcage keeps its old look */ }
    return e;
  };
  function build(spec) {
    if (spec && spec.engine) spec = { engineSrc: spec.engine.src, helpersSrc: spec.helpers.src, data: spec.data ? JSON.parse(spec.data.json) : null };
    BUILDS++;
    const helpers = new Function('return ' + spec.helpersSrc)()();
    return wire(makeEngine(spec.engineSrc, helpers, spec.data || null));
  }

  let LIVE = null, LIVE_TEST = null;
  function live() {
    return LIVE_TEST || LIVE || (LIVE = wire(fastOf() ? makeEngine(window.TGBrush.toString(), window.TGHelpers(), undefined) : window.TGBrush(window.TGHelpers())));
  }
  // test only (rig locks mode): draw with `e` as the live engine; null puts the page's own back
  function _setLiveForTest(e) { LIVE_TEST = e || null; }

  /* ---------- lock keys ---------- */
  const RIB_STYLES = ['claws', 'bands', 'spines', 'mixed', 'ribwork'];
  let getFont = () => null, RIB_DEFAULT = 'claws', ON_LOADED = null;
  function attach(fn, opts) {
    getFont = typeof fn === 'function' ? fn : () => fn;
    if (opts && RIB_STYLES.includes(opts.ribDefault)) RIB_DEFAULT = opts.ribDefault;
    if (opts && typeof opts.onLoaded === 'function') ON_LOADED = opts.onLoaded;
  }
  const hasNode = (b, type) => !!(b && Array.isArray(b.nodes) && b.nodes.some(n => n && n.type === type));
  function keyOf(st, brushes, ribDefault) {
    if (!st || typeof st.brush !== 'string' || !st.brush) return null;
    const id = st.brush, b = (brushes || []).find(x => x && x.id === id);
    if (hasNode(b, 'flow')) {
      const o = live().parseSigilSty(st.sty);
      return id + '|' + (o ? o.style : st.pc ? 'precise' : 'blade');
    }
    if (hasNode(b, 'ribs')) {
      // with no sty the stroke draws in its brush's Rib sweep style (the ribs node's `style` param), so it keys by that
      const s = typeof st.sty === 'string' ? st.sty.split('|')[0] : '';
      if (RIB_STYLES.includes(s)) return id + '|' + s;
      const rn = b.nodes.find(n => n && n.type === 'ribs'), ns = rn && rn.params && rn.params.style;
      return id + '|' + (RIB_STYLES.includes(ns) ? ns : RIB_STYLES.includes(ribDefault) ? ribDefault : RIB_DEFAULT);
    }
    return id;
  }
  function allKeys(brushes) {
    const out = [];
    for (const b of brushes || []) {
      if (!b || typeof b.id !== 'string') continue;
      if (hasNode(b, 'flow')) out.push(b.id + '|blade', b.id + '|precise', ...Object.keys(live().SIGIL_STYLES).map(s => b.id + '|' + s));
      else if (hasNode(b, 'ribs')) out.push(...RIB_STYLES.map(s => b.id + '|' + s));
      else out.push(b.id);
    }
    return out;
  }
  // A lock key is KEY_RE: brush ids (sanitizeBrush keeps any text) outside it are never locked - lock and lockAll skip
  // them and cleanLocks drops them, so such a brush always draws live. Lock tables have no prototype ('__proto__',
  // 'constructor' are plain keys) and are read through own().
  const ID_RE = /^[0-9a-f]{16}$/, KEY_RE = /^[\w.|-]{1,80}$/;
  // Forks (Task 12): a lock's engine id is a 16-hex snapshot id, or a fork id (engines/fork-<name>.js, edited by hand / by
  // Claude: real code, no hash). Data ids are always 16-hex.
  const FORK_RE = /^fork-[a-z0-9-]{1,59}$/;
  const engOk = e => typeof e === 'string' && (ID_RE.test(e) || FORK_RE.test(e));
  const own = (o, k) => o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
  // cleanTable: the table as it is (no forks applied); cleanLocks: a table read from a file, with engines/forks.js applied
  function cleanTable(v) {
    const o = Object.create(null);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return o;
    for (const k of Object.keys(v)) {
      const l = v[k];
      if (KEY_RE.test(k) && l && engOk(l.engine) && ID_RE.test(l.data)) o[k] = { engine: l.engine, data: l.data };
    }
    return o;
  }
  function cleanLocks(v, applied) { return applyForks(cleanTable(v), applied); }
  // font.forksApplied: { [lockKey]: fork id } - the fork each key has already had (applied, or passed over by a lock / unlock).
  // Grow-only, a table without a prototype like font.locks.
  function cleanApplied(v) {
    const o = Object.create(null);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return o;
    for (const k of Object.keys(v)) if (KEY_RE.test(k) && typeof v[k] === 'string' && FORK_RE.test(v[k])) o[k] = v[k];
    return o;
  }
  const appliedOf = font => {
    const a = font.forksApplied;
    if (a && typeof a === 'object' && !Array.isArray(a) && Object.getPrototypeOf(a) === null) return a;
    return (font.forksApplied = cleanApplied(a));
  };
  const forkOf = k => {         // the well formed engines/forks.js entry for key k, or null
    const F = typeof window !== 'undefined' ? window.TG_FORKS : null, f = F && typeof F === 'object' ? own(F, k) : null;
    return f && typeof f === 'object' && ID_RE.test(f.from) && FORK_RE.test(f.to) ? f : null;
  };
  // an explicit lock / unlock: the key's current fork counts as had, so it never moves the key again
  const passFork = (font, key) => { const f = forkOf(key); if (f) appliedOf(font)[key] = f.to; };
  /* applyForks(table, applied): engines/forks.js (window.TG_FORKS = { '<lockKey>': { from, to } }, written by `autoupdate.py
     --fork`) moves a key's lock from the snapshot `from` to the fork `to`, only where table[key].engine === from (the data id is
     kept), and only once: `applied` (font.forksApplied) gets { [key]: to } when it moves, and a key already recorded with that
     `to` is skipped, so a key re-locked (or unlocked) on purpose is never put back on the fork. A later --fork has a new `to`,
     which applies once. Run on every load (cleanLocks) and by lockAll. With no `applied` nothing is recorded or skipped. */
  function applyForks(table, applied) {
    const F = typeof window !== 'undefined' ? window.TG_FORKS : null;
    if (!table || !F || typeof F !== 'object') return table;
    for (const k of Object.keys(F)) {
      const f = forkOf(k), l = own(table, k);
      if (!l || !f || l.engine !== f.from || (applied && own(applied, k) === f.to)) continue;
      table[k] = { engine: f.to, data: l.data };
      if (applied) applied[k] = f.to;
    }
    return table;
  }

  /* ---------- snapshot store: memory (sync) + IndexedDB (async) ---------- */
  const SRC = new Map(), DATA = new Map(), ENGINES = new Map();      // engine id -> { src, helpersSrc }; data id -> json; 'e|d' -> engine
  let CUR = null;
  const current = () => CUR || (CUR = takeSnapshot());
  const remember = snap => {
    SRC.set(snap.engine.id, { src: snap.engine.src, helpersSrc: snap.helpers.src });
    if (snap.data) DATA.set(snap.data.id, snap.data.json);
  };

  const DB_NAME = 'typegen-engines';
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(res => {
      try {
        const rq = indexedDB.open(DB_NAME, 1);
        rq.onupgradeneeded = () => { const d = rq.result; for (const s of ['engines', 'data']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => res(null);
        rq.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
    return dbp;
  }
  const storage = () => db().then(d => d ? 'ok' : 'unavailable');
  // one request in its own transaction; resolves the request's result once the transaction completes (null on failure)
  const tx = (store, mode, fn) => db().then(d => d && new Promise(res => {
    try {
      const t = d.transaction(store, mode), r = fn(t.objectStore(store));
      t.oncomplete = () => res(mode === 'readwrite' ? true : r.result);
      t.onerror = t.onabort = () => res(null);
    } catch (e) { res(null); }
  }));
  function put(snap) {
    remember(snap);
    const e = { src: snap.engine.src, helpersSrc: snap.helpers.src };
    return Promise.all([tx('engines', 'readwrite', s => s.put(e, snap.engine.id)), snap.data ? tx('data', 'readwrite', s => s.put(snap.data.json, snap.data.id)) : true])
      .then(r => r.every(Boolean));
  }
  function get(id) {
    return Promise.all([tx('engines', 'readonly', s => s.get(id)), tx('data', 'readonly', s => s.get(id))])
      .then(([e, d]) => ({ engine: e && typeof e.src === 'string' ? e : null, data: typeof d === 'string' ? d : null }));
  }
  const FAILED = new Map();          // 'e|d' -> the source and data a build failed on (not retried until either changes)
  function engineFor(engineId, dataId) {
    const k = engineId + '|' + dataId;
    if (ENGINES.has(k)) return ENGINES.get(k);
    const e = SRC.get(engineId), d = DATA.get(dataId);
    if (!e || d === undefined) return null;
    const f = FAILED.get(k);
    if (f && f.e === e && f.d === d) return null;
    let eng = null;
    try { eng = build({ engineSrc: e.src, helpersSrc: e.helpersSrc, data: JSON.parse(d) }); } catch (err) { eng = null; }
    if (eng) { ENGINES.set(k, eng); FAILED.delete(k); } else FAILED.set(k, { e, d });      // (a failed build is retried only once its source or data is replaced)
    return eng;
  }
  // Locks.warnings is cleared when a project is opened (app.js afterLoad), never by preload itself.
  // While a preload is pending, a stroke whose engine is not in memory yet draws live without a warning (fellBack is
  // noted); once every pending preload is done, ON_LOADED (attach's onLoaded: app.js clears its caches and redraws) runs
  // if anything arrived or anything drew live meanwhile. Only keys still missing after that go to Locks.warnings.
  let PENDING = 0, loadedSome = false, fellBack = false;
  // engines/<id>.js and engines/<dataId>.data.js (written by autoupdate.py): loaded with a <script> tag, checked against the hash
  const hasDom = () => typeof document !== 'undefined' && !!document.head;
  const fromText = f => typeof f === 'function' ? Function.prototype.toString.call(f) : f;       // (a file may hold src as code)
  function diskScript(url, take) {
    if (!hasDom()) return Promise.resolve();
    return new Promise(res => {
      const s = document.createElement('script');
      s.async = true;
      s.onload = () => { try { take(); } catch (e) { /* a bad file is ignored */ } s.remove(); res(); };
      s.onerror = () => { s.remove(); res(); };
      s.src = url;
      document.head.appendChild(s);
    });
  }
  function takeDiskEngine(id) {
    const o = window.TGEngines && Object.prototype.hasOwnProperty.call(window.TGEngines, id) ? window.TGEngines[id] : null;
    if (FORK_RE.test(id)) {
      // a fork file holds real code: { id, engine: function (h) {...}, helpers: function () {...} }; its source is what
      // toString gives back. No hash: the file is edited by hand, and it is loaded by name.
      const fs = o && fromText(o.engine), fh = o && fromText(o.helpers);
      if (typeof fs !== 'string' || typeof fh !== 'string') { if (o) console.warn('locks: engines/' + id + '.js skipped (not a fork file)'); return; }
      SRC.set(id, { src: fs, helpersSrc: fh });       // (replaces any earlier copy: a fork edit reloads the page anyway)
      ENGINES.forEach((e, k) => { if (k.startsWith(id + '|')) ENGINES.delete(k); });
      FAILED.forEach((e, k) => { if (k.startsWith(id + '|')) FAILED.delete(k); });
      loadedSome = true;
      return;
    }
    const src = o && fromText(o.src), hsrc = o && fromText(o.helpersSrc);
    if (typeof src !== 'string' || typeof hsrc !== 'string' || hash(src + hsrc) !== id) { if (o) console.warn('locks: engines/' + id + '.js skipped (does not match its id)'); return; }
    if (!SRC.has(id)) { SRC.set(id, { src, helpersSrc: hsrc }); loadedSome = true; }
  }
  function takeDiskData(id) {
    const o = window.TGEngineData && Object.prototype.hasOwnProperty.call(window.TGEngineData, id) ? window.TGEngineData[id] : null;
    const json = o && typeof o === 'object' ? JSON.stringify(o) : typeof o === 'string' ? o : null;
    if (json === null || hash(json) !== id) { if (o) console.warn('locks: engines/' + id + '.data.js skipped (does not match its id)'); return; }
    if (!DATA.has(id)) { DATA.set(id, json); loadedSome = true; }
  }
  const engineLoad = id => FORK_RE.test(id)
    // (a fork that is not on disk may be one a project file brought, kept in IndexedDB under its fork id)
    ? diskScript('engines/' + id + '.js?v=' + (window.TYPEGEN_BUILD || ''), () => takeDiskEngine(id)).then(() => { if (!SRC.has(id)) takeDiskEngine(id); }).then(() => SRC.has(id) ? null : get(id)).then(r => { if (r && r.engine && !SRC.has(id)) { SRC.set(id, r.engine); loadedSome = true; } })
    : diskScript('engines/' + id + '.js', () => takeDiskEngine(id)).then(() => SRC.has(id) ? null : get(id)).then(r => { if (r && r.engine && !SRC.has(id)) { SRC.set(id, r.engine); loadedSome = true; } });
  const dataLoad = id => diskScript('engines/' + id + '.data.js', () => takeDiskData(id)).then(() => DATA.has(id) ? null : get(id)).then(r => { if (r && r.data !== null && !DATA.has(id)) { DATA.set(id, r.data); loadedSome = true; } });
  function preload(font) {
    const locks = font && font.locks || {}, want = [], asked = new Set();
    // the page's own snapshot, when a lock names it: from memory (IndexedDB and disk may not have it yet; embed needs it too)
    const c = current();
    for (const k in locks) if (locks[k].engine === c.engine.id || locks[k].data === c.data.id) { remember(c); break; }
    for (const k in locks) {
      const l = locks[k];
      // one script load and hash per engine / data id, however many keys use it
      if (!SRC.has(l.engine) && !asked.has('e|' + l.engine)) { asked.add('e|' + l.engine); want.push(engineLoad(l.engine)); }
      if (!DATA.has(l.data) && !asked.has('d|' + l.data)) { asked.add('d|' + l.data); want.push(dataLoad(l.data)); }
    }
    syncToDisk();
    if (!want.length) return Promise.resolve();
    PENDING++;
    return Promise.all(want).then(() => {
      if (--PENDING) return;
      // a warned key whose engine now resolves is cleared; the rest stay (the redraw adds back any still drawn live)
      const f = getFont();
      let cleared = false;
      for (const k of [...warnings]) { const l = f && own(f.locks, k); if (!l || engineFor(l.engine, l.data)) { unwarn(k); cleared = true; } }
      const redraw = loadedSome || fellBack || cleared;
      if (loadedSome) syncToDisk();       // (the sync started above ran before these were in memory, so it could not post them)
      loadedSome = fellBack = false;
      if (redraw && ON_LOADED) try { ON_LOADED(); } catch (e) { console.warn('locks: redraw after preload failed', e); }
    });
  }

  /* ---------- drawing: each stroke with the engine its lock key resolves to (Task 10) ----------
     Locks.draw(input, opt) -> the drawGlyph output (see the plug comment above drawGlyph in brushes.js) for input.strokes.
       Each stroke's key (keyOf) -> font.locks[key] -> engineFor(engine, data); no lock -> live(). The strokes are grouped
       by engine and each engine's drawGlyph is called once with ALL the strokes and its own `mine` (and input.mine[i]
       === false stays not drawn), the same quick, and brain: input.brain for live; for a frozen engine opt.brain(data)
       with the engine's own data snapshot (only when input.brain is set: a call without a brain stays without one).
       The pieces are merged by drawing order (stable), the cuts put together; one engine in use = its output as is.
       Fallback (never lose a drawing): engineFor null or a frozen drawGlyph throwing -> those strokes are drawn by live
       and their key goes to Locks.warnings (not while a preload is pending, see above). Live throwing throws.
       Per engine, the brushes are read against that engine's NODE_DEFS (brushFor): a node type it does not have is
       left out, its wires bridged, and a param of the wrong type dropped (paramsOf gives the default); params are never
       clamped to the node's range (they are stored raw), only kept inside the safety band (band, below). The Processor stack (kept on live) is copied to each frozen engine before it draws
       (setProcessor); a stacked node type the engine lacks is skipped by it, and the key goes to warnings.
       With several engines a frozen one gets a drag of its own (a view of input.drag): what an engine keeps on the drag
       (iron's layout, d.ironKeep) stays with that engine.
       Each engine gets input.ui with ironParams / circuitParams read by its own paramsOf (uiFor; the rest of ui as given).
       The result carries a non-enumerable carveInk: the drawing engine's own when one engine drew, else the live one's. */
  const warnings = new Set();
  const LISTEN = [];
  let notifyQueued = false;
  function onChange(fn) { if (typeof fn !== 'function') return () => {}; LISTEN.push(fn); return () => { const i = LISTEN.indexOf(fn); if (i >= 0) LISTEN.splice(i, 1); }; }
  function changed() {            // listeners run once per turn, however many keys changed in it
    if (notifyQueued) return;
    notifyQueued = true;
    Promise.resolve().then(() => { notifyQueued = false; for (const f of LISTEN.slice()) try { f(); } catch (e) { console.warn('locks: a change listener failed', e); } });
  }
  const warn = k => { if (!warnings.has(k)) { warnings.add(k); changed(); } };
  const unwarn = k => { if (warnings.delete(k)) changed(); };
  const PARSED = new Map();          // data id -> parsed snapshot data
  function dataOf(id) {
    if (PARSED.has(id)) return PARSED.get(id);
    const j = DATA.get(id);
    if (j === undefined) return null;
    let d = null; try { d = JSON.parse(j); } catch (e) { d = null; }
    PARSED.set(id, d);
    return d;
  }
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  /* Safety band: params are kept raw (not clamped to the node's range), but never wildly outside it - a hand-edited file
     with e.g. iron pitch 0 or a count of 1e9 would hang a draw loop. band(spec, v) -> v moved into the band, where
     (min, max) is the node's range: min > 0: [min / 4, max * 4]; else [min - (max - min), max + (max - min)].
     A param with no finite range is left as it is. (The Ribcage preset's line 0.0065, min 0.01, is inside.)
     Applied on load (app.js rawBrush) and at draw time per engine (brushFor, so ui.ironParams / circuitParams, which
     read the brush drawGlyph is given, see banded values too). */
  function bandOf(d) {
    if (!d || !finite(d.min) || !finite(d.max)) return null;
    if (d.min > 0) return [d.min / 4, d.max * 4];
    const s = d.max - d.min;
    return [d.min - s, d.max + s];
  }
  function band(d, v) { const b = bandOf(d); return b && finite(v) ? Math.min(b[1], Math.max(b[0], v)) : v; }
  // b as engine e can draw it: b itself when every node and param fits e's NODE_DEFS, else a fixed copy
  function brushFor(e, b, odd) {
    const D = e.NODE_DEFS, has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k), defOf = t => has(D, t) ? D[t] : null;
    if (!b || !Array.isArray(b.nodes)) return b;
    const okParam = (d, v) => v === undefined || (d.kind === 'shape' ? v === null || (typeof window !== 'undefined' && window.TGArtBrush ? !!window.TGArtBrush.cleanShape(v) : Array.isArray(v)) : d.options ? d.options.includes(v) : finite(v) && band(d, v) === v);      // (kind shape: a saved outline, artbrush.js)
    const fits = n => { const d = n && defOf(n.type); if (!d) return false; for (const k in d.params) if (n.params && !okParam(d.params[k], n.params[k])) return false; return true; };
    if (b.nodes.every(fits)) return b;
    const gone = new Set(), nodes = [];
    for (const n of b.nodes) {
      const d = n && defOf(n.type);
      if (!d) { if (n) gone.add(n.id); odd.add(b.id); continue; }
      const params = {};
      for (const k in n.params || {}) {
        const pd = has(d.params, k) ? d.params[k] : null, v = n.params[k];
        if (!pd || okParam(pd, v)) params[k] = v;
        else if (!pd.options && finite(v)) params[k] = band(pd, v);      // (out of the safety band: moved to its edge)
      }
      nodes.push({ ...n, params });
    }
    // a node left out is bridged: what fed it feeds what it fed (through a chain of left-out nodes too)
    const all = (b.links || []).filter(Boolean), links = all.filter(l => !gone.has(l.from) && !gone.has(l.to));
    for (const l of all) {
      if (gone.has(l.from) || !gone.has(l.to)) continue;
      const seen = new Set(), todo = [l.to];
      while (todo.length) {
        const id = todo.pop();
        if (seen.has(id)) continue;
        seen.add(id);
        for (const x of all) if (x.from === id) {
          if (gone.has(x.to)) todo.push(x.to);
          else if (x.to !== l.from && !links.some(y => y.from === l.from && y.to === x.to)) links.push({ from: l.from, to: x.to });
        }
      }
    }
    return { ...b, nodes, links };
  }
  function draw(input, opt) {
    const L = live(), strokes = input.strokes || [], brushes = input.brushes || [], font = getFont(), locks = font && font.locks;
    const groups = new Map();       // engine -> { eng, data, idx: [stroke index], keys: Set }
    const groupOf = (eng, data) => { let g = groups.get(eng); if (!g) groups.set(eng, g = { eng, data, idx: [], keys: new Set() }); return g; };
    for (let i = 0; i < strokes.length; i++) {
      const k = keyOf(strokes[i], brushes), l = k ? own(locks, k) : undefined;
      let eng = null;
      if (l) {
        eng = engineFor(l.engine, l.data);
        if (!eng) { if (PENDING) fellBack = true; else warn(k); }
      }
      const g = groupOf(eng || L, eng ? l.data : null);
      g.idx.push(i);
      if (k) g.keys.add(k);
    }
    if (!groups.size) groupOf(L, null);
    const many = groups.size > 1;
    const call = g => {
      const eng = g.eng, odd = new Set(), mine = strokes.map(() => false);
      for (const i of g.idx) mine[i] = !(input.mine && input.mine[i] === false);
      const bs = brushes.map(b => brushFor(eng, b, odd));
      if (eng !== L) {
        for (const b of brushes) {
          if (!b || typeof b.id !== 'string') continue;
          const list = L.processorOf(b.id), fit = list.filter(p => eng.procSlot(p.type));
          if (fit.length < list.length) odd.add(b.id);
          eng.setProcessor(b.id, fit);
        }
      }
      // (only a frozen engine that lacks a node type warns: when the live engine meets an unknown node, the node editor's greyed node already says so)
      if (eng !== L && odd.size) for (const k of g.keys) if (odd.has(k.split('|')[0])) warn(k);
      const brain = input.brain ? (eng === L ? input.brain : opt && opt.brain ? opt.brain(dataOf(g.data)) : null) : null;
      let drag = input.drag || null;
      if (many && drag && eng !== L) {
        const views = DRAGS.get(drag) || new Map();
        DRAGS.set(drag, views);
        if (!views.has(eng)) views.set(eng, Object.create(drag, { ironKeep: { value: undefined, writable: true, enumerable: true, configurable: true } }));
        drag = views.get(eng);
      }
      const go = () => eng.drawGlyph({ ...input, strokes, mine, brushes: bs, brain, drag, ui: uiFor(eng, input.ui) });
      return input.sample && eng.seedQuiet ? eng.seedQuiet(go) : go();      // (a preview deals nothing: the Seed library counts what was drawn)
    };
    const res = [], by = [];       // by[i]: the engine that made res[i]
    for (const g of [...groups.values()]) {
      if (g.eng === L) continue;
      try {
        const r = call(g);
        if (!okResult(r)) throw new Error('malformed drawGlyph result');
        res.push(r); by.push(g.eng);
      }
      catch (err) {
        console.warn('locks: a frozen engine failed, drawn live', [...g.keys], err);
        for (const k of g.keys) warn(k);
        const lg = groups.get(L) || groupOf(L, null);
        lg.idx.push(...g.idx);
        for (const k of g.keys) lg.keys.add(k);
      }
    }
    const lg = groups.get(L);
    if (lg) { res.push(call(lg)); by.push(L); }
    // the carve to apply the cuts with (app.js stackInk): the drawing engine's own when one engine drew the glyph, the live
    // one when several did (limitation: the cuts of a glyph drawn by several engines are applied by the live carveInk)
    const carve = by.length === 1 && typeof by[0].carveInk === 'function' ? by[0].carveInk : L.carveInk;
    const withCarve = r => Object.defineProperty({ ...r }, 'carveInk', { value: carve, enumerable: false });
    if (res.length === 1) return withCarve(res[0]);
    const pieces = [];
    res.forEach(r => r.pieces.forEach(p => pieces.push(p)));
    const sorted = pieces.map((p, i) => [p, i]).sort((a, b) => a[0].order - b[0].order || a[1] - b[1]).map(x => x[0]);
    return withCarve({ pieces: sorted, cuts: res.flatMap(r => r.cuts), drilled: res.some(r => r.drilled) });
  }
  // input.ui as engine e should see it: what app.js passes, with ironParams / circuitParams read by e's own paramsOf /
  // ironNode / circuitNode (a node param the brush leaves unset takes e's default, not the live engine's)
  function uiFor(e, ui) {
    if (!ui || typeof ui !== 'object' || typeof e.paramsOf !== 'function') return ui;
    const v = { ...ui };
    if (typeof e.ironNode === 'function') v.ironParams = b => e.paramsOf(e.ironNode(b));
    if (typeof e.circuitNode === 'function') v.circuitParams = b => e.paramsOf(e.circuitNode(b));
    return v;
  }
  // a frozen engine's output is checked before it is merged (a malformed one falls back to live, with a warning)
  const okResult = r => !!r && Array.isArray(r.pieces) && r.pieces.every(p => p && Array.isArray(p.contours) && typeof p.order === 'number')
    && Array.isArray(r.cuts) && r.cuts.every(c => c && Array.isArray(c.cut));
  const DRAGS = new WeakMap();       // input.drag -> Map(frozen engine -> its view of the drag)

  /* ---------- the lock table ---------- */
  let stored = false;                 // the current snapshot has been written to IndexedDB in this page load
  const storeCurrent = () => { const c = current(); remember(c); if (!stored) { stored = true; put(c).then(ok => { if (!ok) stored = false; }); } };
  // font.locks as a table without a prototype (made, or converted from a plain object, in place on the font)
  const tableOf = font => {
    const t = font.locks;
    if (t && typeof t === 'object' && !Array.isArray(t) && Object.getPrototypeOf(t) === null) return t;
    return (font.locks = t && typeof t === 'object' && !Array.isArray(t) ? Object.assign(Object.create(null), t) : Object.create(null));
  };
  function lockAll(font) {
    if (!font) return 0;
    const t = tableOf(font);
    let n = 0, c = null;
    for (const k of allKeys(font.brushes)) {
      if (t[k] || !KEY_RE.test(k) || own(font.unlocked, k)) continue;      // (a key the user unlocked stays live)
      c = c || current();
      t[k] = { engine: c.engine.id, data: c.data.id };
      n++;
    }
    applyForks(t, appliedOf(font));
    if (n) { storeCurrent(); syncToDisk(); }
    return n;
  }
  function lock(key) {
    const font = getFont();
    if (!font || !KEY_RE.test(key)) return;
    const c = current();
    tableOf(font)[key] = { engine: c.engine.id, data: c.data.id };
    passFork(font, key);               // (locked on purpose: the key's fork, if any, never moves it again)
    if (font.unlocked) delete font.unlocked[key];
    unwarn(key);
    storeCurrent();
    syncToDisk();
    changed();
  }
  // font.unlocked: the keys the user unlocked on purpose. lockAll locks every key it has not seen, so without this an unlocked
  // key would be locked again by the next autosave. A table without a prototype, like font.locks.
  function cleanUnlocked(v) {
    const o = Object.create(null), ks = Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v) : [];
    for (const k of ks) if (typeof k === 'string' && KEY_RE.test(k)) o[k] = 1;
    return o;
  }
  const unlockedList = font => font && font.unlocked ? Object.keys(font.unlocked) : [];
  function unlock(key) {
    const font = getFont();
    if (!font || !KEY_RE.test(key)) return;
    if (font.locks) delete tableOf(font)[key];
    const u = font.unlocked;
    if (!(u && typeof u === 'object' && !Array.isArray(u) && Object.getPrototypeOf(u) === null)) font.unlocked = cleanUnlocked(u);
    font.unlocked[key] = 1;
    passFork(font, key);
    unwarn(key);
    syncToDisk();
    changed();
  }
  const forked = key => { const font = getFont(), l = font && own(font.locks, key); return !!l && FORK_RE.test(l.engine); };
  function differs(key) {
    const font = getFont(), l = font && own(font.locks, key);
    if (!l) return false;
    const c = current();
    return l.engine !== c.engine.id || l.data !== c.data.id;
  }

  /* ---------- disk mirror (autoupdate.py's endpoint) ---------- */
  let DISK_BASE = typeof location !== 'undefined' && /regress/.test(location.search || '') ? null : 'http://127.0.0.1:47321';
  let DISK = 'not synced to disk', SYNCING = null, SYNC_AGAIN = false;
  const setStatus = v => { if (DISK !== v) { DISK = v; changed(); } };
  function setDisk(url) { DISK_BASE = url || null; setStatus('not synced to disk'); }
  // every request has a 5 s limit (a hung port must not leave a sync stuck) and carries engines/token.js's token
  function tfetch(url, o) {
    o = { ...o };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) o.signal = AbortSignal.timeout(5000);
    else if (typeof AbortController !== 'undefined') { const c = new AbortController(); o.signal = c.signal; setTimeout(() => c.abort(), 5000); }
    return fetch(url, o);
  }
  // (re)load engines/token.js, cache-busted: the watcher may have restarted with a new token
  function reloadToken() {
    if (!hasDom()) return Promise.resolve();
    return new Promise(res => {
      const s = document.createElement('script');
      s.onload = s.onerror = () => { s.remove(); res(); };
      s.src = 'engines/token.js?t=' + Date.now();
      document.head.appendChild(s);
    });
  }
  async function authed(url, o) {
    const go = () => tfetch(url, { ...o, headers: { ...(o && o.headers), 'X-Typegen-Token': String(window.TG_TOKEN || '') } });
    let r = await go();
    if (r.status === 403) { await reloadToken(); r = await go(); }       // once
    return r;
  }
  async function mirror() {
    const base = DISK_BASE;
    if (!base || typeof fetch !== 'function') return false;
    const post = async (path, body) => {
      const r = await authed(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(path + ' ' + r.status);
    };
    const pong = await tfetch(base + '/ping');
    if (!pong.ok || (await pong.text()).trim() !== 'ok') return false;
    // the table as it draws: no forks applied here (applying them would show a key on its fork that was re-locked off it)
    const font = getFont(), locks = cleanTable(font && font.locks), applied = cleanApplied(font && font.forksApplied), engines = new Set(), datas = new Set();
    for (const k in locks) { engines.add(locks[k].engine); datas.add(locks[k].data); }
    const hr = await authed(base + '/have');
    if (!hr.ok) throw new Error('/have ' + hr.status);
    const hv = await hr.json();
    let all = true;
    for (const id of engines) {
      if (FORK_RE.test(id) || hv.engines.includes(id)) continue;      // (a fork is already on disk, it is a file there; the server takes 16-hex ids only)
      const e = SRC.get(id);
      if (e) await post('/engine', { id, src: e.src, helpersSrc: e.helpersSrc }); else all = false;
    }
    for (const id of datas) {
      if (hv.data.includes(id)) continue;
      const j = DATA.get(id);
      if (j !== undefined) await post('/engine', { dataId: id, json: j }); else all = false;
    }
    await post('/locks', { locks, forksApplied: applied });
    return all;
  }
  // One sync at a time; a request made while one runs makes it run once more. Never rejects.
  // (diskStatus changes only when a sync result is known, so the padlock tooltip does not flicker to 'not synced' as each one starts)
  function syncToDisk() {
    if (SYNCING) { SYNC_AGAIN = true; return SYNCING; }
    SYNCING = mirror().catch(() => false).then(ok => {
      SYNCING = null;
      if (SYNC_AGAIN) { SYNC_AGAIN = false; return syncToDisk(); }
      setStatus(ok ? 'synced' : 'not synced to disk');
      return ok;
    });
    return SYNCING;
  }

  /* ---------- project files ---------- */
  function embed(font) {
    const o = { engines: {}, helpers: {}, data: {} }, locks = font && font.locks || {};
    for (const k in locks) {
      const l = locks[k], e = SRC.get(l.engine), d = DATA.get(l.data);
      if (e) { o.engines[l.engine] = e.src; o.helpers[l.engine] = e.helpersSrc; } else console.warn('locks: engine ' + l.engine + ' (' + k + ') not available to embed');
      if (d !== undefined) o.data[l.data] = d; else console.warn('locks: data ' + l.data + ' (' + k + ') not available to embed');
    }
    return o;
  }
  // the fork `id` as stored here, or null: memory first, then engines/ on disk, then IndexedDB (found there, it is also put in memory)
  function localFork(id) {
    if (SRC.has(id)) return Promise.resolve(SRC.get(id));
    return diskScript('engines/' + id + '.js?v=' + (window.TYPEGEN_BUILD || ''), () => takeDiskEngine(id))
      .then(() => SRC.has(id) ? null : get(id)).then(r => {
        if (SRC.has(id)) return SRC.get(id);
        if (r && r.engine) { SRC.set(id, r.engine); loadedSome = true; return r.engine; }
        return null;
      });
  }
  // opt.skip: engine ids the user declined (a project's own brush code they do not trust): not stored. A fork id is stored under
  // its fork id, but never over one already loaded from engines/ (the file on disk wins).
  function importEmbedded(o, opt) {
    const jobs = [], E = o && o.engines, H = o && o.helpers || {}, D = o && o.data, skip = new Set(opt && opt.skip || []);
    if (E && typeof E === 'object') for (const id in E) {
      const src = E[id], hsrc = H[id];
      if (skip.has(id)) continue;
      if (FORK_RE.test(id)) {
        if (typeof src !== 'string' || typeof hsrc !== 'string') { console.warn('locks: embedded fork engine ' + id + ' skipped (not source text)'); continue; }
        // never over a fork that is already here (memory, engines/ on disk or IndexedDB): the local one wins, a different file is only warned about
        jobs.push(localFork(id).then(local => {
          if (local) { if (local.src !== src || local.helpersSrc !== hsrc) console.warn('locks: embedded fork ' + id + ' differs from the fork already stored here; the stored one is used'); return true; }
          SRC.set(id, { src, helpersSrc: hsrc });
          loadedSome = true;
          return tx('engines', 'readwrite', s => s.put({ src, helpersSrc: hsrc }, id));
        }));
        continue;
      }
      if (typeof src !== 'string' || typeof hsrc !== 'string' || hash(src + hsrc) !== id) { console.warn('locks: embedded engine ' + id + ' skipped (does not match its id)'); continue; }
      // never over a 16-hex engine already here (memory or IndexedDB), the same rule as forks: the local copy is kept
      if (SRC.has(id)) continue;
      SRC.set(id, { src, helpersSrc: hsrc });        // (in memory at once, so drawing can use it while IndexedDB answers)
      jobs.push(get(id).then(r => {
        if (r && r.engine) { SRC.set(id, r.engine); return true; }
        return tx('engines', 'readwrite', s => s.put({ src, helpersSrc: hsrc }, id));
      }));
    }
    if (D && typeof D === 'object') for (const id in D) {
      const json = D[id];
      if (typeof json !== 'string' || hash(json) !== id) { console.warn('locks: embedded data ' + id + ' skipped (does not match its id)'); continue; }
      DATA.set(id, json);
      jobs.push(tx('data', 'readwrite', s => s.put(json, id)));
    }
    return Promise.all(jobs).then(r => r.every(Boolean));
  }
  // The engine ids an opened project file embeds that this browser does not know: not in memory, not in engines/ on disk, not in
  // IndexedDB. Ids that fail the hash check are not listed (importEmbedded drops them anyway). The app asks about these first.
  function unknownEmbedded(o) {
    const E = o && o.engines, H = o && o.helpers || {}, out = [];
    if (!E || typeof E !== 'object') return Promise.resolve(out);
    const jobs = [];
    for (const id in E) {
      const src = E[id], hsrc = H[id], fork = FORK_RE.test(id);
      if (typeof src !== 'string' || typeof hsrc !== 'string' || (!fork && (!ID_RE.test(id) || hash(src + hsrc) !== id))) continue;
      // 16-hex: known once its source is here (the id is its hash). A fork id is known only if the stored fork has the SAME source;
      // a stored fork with different code is unknown (the question is asked), and if accepted the stored one still wins (importEmbedded).
      if (!fork) {
        if (SRC.has(id)) continue;
        jobs.push(diskScript('engines/' + id + '.js', () => takeDiskEngine(id)).then(() => SRC.has(id) ? null : get(id)).then(r => { if (!SRC.has(id) && !(r && r.engine)) out.push(id); }));
      } else jobs.push(localFork(id).then(local => { if (!local || local.src !== src || local.helpersSrc !== hsrc) out.push(id); }));
    }
    return Promise.all(jobs).then(() => out);
  }
  function wipe() {
    SRC.clear(); DATA.clear(); ENGINES.clear(); FAILED.clear(); PARSED.clear(); warnings.clear(); stored = false;
    return (dbp || Promise.resolve(null)).then(d => {
      if (d) d.close();
      dbp = null;
      return new Promise(res => { try { const rq = indexedDB.deleteDatabase(DB_NAME); rq.onsuccess = rq.onerror = rq.onblocked = () => res(); } catch (e) { res(); } });
    });
  }

  // The picture worker: source(engineId, dataId) is what is in memory for a lock's engine and data, or null (not loaded
  // yet); hold(...) puts the same into another Locks' memory (the worker's), with no IndexedDB write and no disk sync.
  const source = (engineId, dataId) => { const e = SRC.get(engineId), d = DATA.get(dataId); return e && d !== undefined ? { src: e.src, helpersSrc: e.helpersSrc, data: d } : null; };
  const hold = (engineId, e, dataId, json) => { if (e && !SRC.has(engineId)) SRC.set(engineId, { src: e.src, helpersSrc: e.helpersSrc }); if (typeof json === 'string' && !DATA.has(dataId)) DATA.set(dataId, json); };
  const api = { source, hold, hash, takeSnapshot, build, live, DATA_KEYS, RIB_STYLES, attach, keyOf, allKeys, cleanLocks, cleanTable, cleanApplied, applyForks, current, lockAll, lock, unlock, differs,
    put, get, engineFor, preload, embed, importEmbedded, unknownEmbedded, storage, wipe, onChange, forked, cleanUnlocked, unlockedList,
    draw, dataOf, brushFor, band, warnings, builds: () => BUILDS, pending: () => PENDING > 0, _setLiveForTest,
    syncToDisk, setDisk };
  Object.defineProperty(api, 'diskStatus', { get: () => DISK, enumerable: true });
  return api;
};
window.Locks = window.TGLocks();
